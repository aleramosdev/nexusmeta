import { groupsRepository } from '../../repositories/groupsRepository.js';
import { moderationRepository } from '../../repositories/moderationRepository.js';
import { ADMIN_CROSS_GROUP_SCOPE, nexusMindRepository } from '../../repositories/nexusMindRepository.js';
import { vipClubRepository } from '../../repositories/vipClubRepository.js';
import { fridayEngine } from '../ai/fridayEngine.js';
import {
  formatGroupMemoryDto,
  formatGroupMomentDto,
  formatPersonProfileDto,
  nexusMindService,
} from '../ai/nexusMindService.js';
import { formatVipPlanDto, normalizePhoneDigits } from '../billing/vipClubService.js';
import { logService } from '../audit/logService.js';
import { webhookDispatcher } from '../audit/webhookDispatcher.js';
import { workflowEngine } from '../automation/workflowEngine.js';
import { isSafeRegexPattern } from '../security/urlSafety.js';
import { universalHashService } from '../security/universalHashService.js';
import { tenantService } from '../tenantService.js';
import { blacklistService } from './blacklistService.js';
import { botSafetyGuardService } from './botSafetyGuardService.js';
import { commandService, type TenantCommand } from './commandService.js';
import { economyService, JOB_ROLES } from './economyService.js';
import { groupModulesCommandHandler } from './groupModulesCommandHandler.js';
import { interactiveMenuService } from './interactiveMenuService.js';
import { getRankForLevel, levelingService } from './levelingService.js';
import { mediaStickerToolsService } from './mediaStickerToolsService.js';
import { pdfFinderService } from './pdfFinderService.js';
import { reportsService } from './reportsService.js';
import { studyDebateService } from './studyDebateService.js';
import { trustScoreService } from './trustScoreService.js';
import { communityEngagementRepository } from '../../repositories/communityEngagementRepository.js';
import {
  type BulkRevokeTarget,
  formatMinutesHuman,
  type GroupRecord,
  isSenderGroupAdmin,
  notifyCommunityStaff,
  notifyStaffMovement,
  persistGroupInviteLink,
  renderGroupTemplate,
  revokeInviteLinksBatch,
} from './groupHelper.js';
import { env } from '../../config/env.js';
import { formatNowInTimezone } from '../../utils/timezone.js';
import { cleanJidDigits, jidResolver } from './jidResolver.js';
import { moderationEngine } from './moderationEngine.js';
import { sendQueue } from './sendQueue.js';

export interface CommandContext {
  tenantId: string;
  instanceId: string;
  sock: any;
  group: GroupRecord;
  globalAdminGroupJid?: string | null;
  msg: any;
  senderJid: string;
  senderName: string;
  text: string;
  isAdmin: boolean;
  isOwner?: boolean;
  resolveSocket?: (
    groupJid: string,
    preferredInstanceId?: string | null
  ) => { instanceId: string; sock: any } | null;
}

class CommandRouter {
  private readonly cooldownMap = new Map<string, number>();
  private readonly recentCmdExecMap = new Map<string, number>();

  private static readonly NON_EDITABLE_BROADCAST_CMDS = new Set([
    'todos',
    'staff',
    'sorteio',
    'sortear',
    'perguntar',
    'resumir',
    'panico',
    'anunciar',
    'memegrupo',
    'figia',
    'sticker',
  ]);

  public async tryHandle(ctx: CommandContext): Promise<boolean> {
    if (!ctx.group.config.commandsEnabled) {
      return false;
    }
    if (ctx.group.config.adminOnlyCommands && !ctx.isAdmin) {
      return false;
    }

    const rawTrimmed = (ctx.text || '').trim();
    if (!rawTrimmed) return false;

    const withoutLeadingMention = rawTrimmed.replace(/^@\S+\s+/, '').trim();
    const hadLeadingMention = withoutLeadingMention !== rawTrimmed;
    const trimmed = withoutLeadingMention || rawTrimmed;

    const stripAccents = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const menuTriggerWords = new Set(['comandos', 'comando', 'menu', 'ajuda', 'lista', 'opcoes', 'help', 'cmds']);
    const legacyCommandKeyMap: Record<string, string> = {
      ban: 'ban',
      kick: 'kick',
      warn: 'warn',
      strike: 'warn',
      unwarn: 'unwarn',
      warns: 'warns',
      strikes: 'warns',
      blacklist: 'blacklist',
      bl: 'blacklist',
      unblacklist: 'unblacklist',
      unbl: 'unblacklist',
      whitelist: 'whitelist',
      wl: 'whitelist',
      status: 'status',
      staff: 'staff',
      ping: 'ping',
      online: 'ping',
      bot: 'bot',
      pausarbot: 'bot',
      desativarbot: 'bot',
      ativarbot: 'bot',
      religarbot: 'bot',
      panico: 'panico',
      botgeral: 'panico',
      desativargeral: 'panico',
      retomargeral: 'panico',
      desativarpanico: 'panico',
      menuadmin: 'menuadmin',
      miniapp: 'menuadmin',
      painel: 'menuadmin',
      estudo: 'estudo',
      estudos: 'estudo',
      debate: 'estudo',
      pdf: 'pdf',
      buscarpdf: 'pdf',
      apostila: 'pdf',
      livro: 'pdf',
      ytmp3: 'play',
      ytmp4: 'play',
      reportar: 'reportar',
      denunciar: 'reportar',
      resolver: 'resolver',
      figia: 'figia',
      figmodelo: 'figia',
      menu: 'menu',
      help: 'menu',
      cmds: 'menu',
      del: 'apagar',
      delete: 'apagar',
      lock: 'fechar',
      unlock: 'abrir',
      all: 'todos',
      ask: 'perguntar',
      resumo: 'resumir',
      testaria: 'ia',
      testia: 'ia',
      diagnosticoia: 'ia',
      reset: 'revogarlink',
      novolink: 'revogarlink',
      revogarlink: 'revogarlink',
      reset_todos: 'resettodos',
      resettodos: 'resettodos',
      resetartodos: 'resettodos',
      resetar_todos: 'resettodos',
    };

    const allCommands = await commandService.listCommands(ctx.tenantId);
    const firstChar = trimmed.charAt(0);
    const isPrefixChar = ['!', '/', '.', '#'].includes(firstChar);

    let matched: TenantCommand | undefined;
    let typedCmd = '';
    let args: string[] = [];

    if (isPrefixChar) {
      const withoutPrefix = trimmed.slice(1).trim();
      if (withoutPrefix) {
        const parts = withoutPrefix.split(/\s+/);
        typedCmd = parts[0].toLowerCase().replace(/[.,!?;:]+$/g, '');
        const normalizedCmd = stripAccents(typedCmd);
        args = parts.slice(1);
        matched = allCommands.find(
          (c) =>
            c.isEnabled &&
            (c.triggerMode || 'PREFIX') === 'PREFIX' &&
            c.prefix === firstChar &&
            (c.triggerName === typedCmd ||
              stripAccents(c.triggerName) === normalizedCmd ||
              c.aliases.some((a) => a === typedCmd || stripAccents(a) === normalizedCmd))
        );
        if (!matched && menuTriggerWords.has(normalizedCmd)) {
          matched = allCommands.find((c) => c.isEnabled && c.commandKey === 'menu');
        }
        if (!matched && legacyCommandKeyMap[normalizedCmd]) {
          const mappedKey = legacyCommandKeyMap[normalizedCmd];
          matched = allCommands.find((c) => c.isEnabled && c.commandKey === mappedKey);
        }
      }
    }

    if (!matched && hadLeadingMention) {
      const mentionParts = trimmed.split(/\s+/);
      const firstWordNorm = stripAccents(mentionParts[0].replace(/^[!/\.#]+|[.,!?;:]+$/g, ''));
      if (menuTriggerWords.has(firstWordNorm)) {
        matched = allCommands.find((c) => c.isEnabled && c.commandKey === 'menu');
        typedCmd = firstWordNorm;
        args = mentionParts.slice(1);
      }
    }

    if (!matched) {
      const lower = trimmed.toLowerCase();
      for (const c of allCommands) {
        if (!c.isEnabled) continue;
        if (c.triggerMode === 'KEYWORD') {
          const triggers = [c.triggerName, ...c.aliases].filter(Boolean);
          const hit = triggers.find((kw) => lower === kw || lower.includes(kw));
          if (hit) {
            matched = c;
            typedCmd = hit;
            args = trimmed.split(/\s+/).slice(1);
            break;
          }
        } else if (c.triggerMode === 'REGEX') {
          if (!isSafeRegexPattern(c.triggerName)) continue;
          try {
            const re = new RegExp(c.triggerName, 'i');
            if (re.test(trimmed)) {
              matched = c;
              typedCmd = c.triggerName;
              args = trimmed.split(/\s+/).slice(1);
              break;
            }
          } catch {}
        }
      }
    }

    if (!matched) return false;

    const tenantBundle = await tenantService.getById(ctx.tenantId).catch(() => null);
    const tenantDisabledMods = new Set<string>(tenantBundle?.tenant?.globalSettings?.disabledModuleIds || []);
    const groupDisabledMods = new Set<string>(ctx.group.config.disabledModules || []);
    const disabledKeys = new Set<string>(ctx.group.config.disabledCommandKeys || []);
    const cmdModKey = matched.moduleKey || 'core';

    if (cmdModKey !== 'core' && (tenantDisabledMods.has(cmdModKey) || groupDisabledMods.has(cmdModKey))) {
      return false;
    }
    if (disabledKeys.has(matched.commandKey) || disabledKeys.has(matched.id)) {
      return false;
    }

    const override = ctx.group.config.commandOverrides?.[matched.commandKey];
    if (override?.enabled === false) {
      return false;
    }

    const effectiveCmd: TenantCommand = override
      ? {
          ...matched,
          permission: override.permission || matched.permission,
          cooldownSeconds: override.cooldownSeconds ?? matched.cooldownSeconds,
          customReply: override.customReply !== undefined ? override.customReply : matched.customReply,
          deleteTriggerMsg: override.deleteTriggerMsg ?? matched.deleteTriggerMsg,
        }
      : matched;

    const senderDigits = cleanJidDigits(ctx.senderJid);
    const configuredOwners = Array.isArray(tenantBundle?.tenant?.globalSettings?.ownerJids)
      ? tenantBundle!.tenant.globalSettings.ownerJids
      : [];
    const ownerPool = [
      ...configuredOwners,
      ...(tenantBundle?.tenant?.alertWhatsappPhone ? [tenantBundle.tenant.alertWhatsappPhone] : []),
    ]
      .map((o) => cleanJidDigits(String(o || '')))
      .filter(Boolean);
    const isMultiOwner = Boolean(
      ctx.isOwner ||
        (senderDigits && ownerPool.includes(senderDigits)) ||
        (ctx.sock?.user?.id && cleanJidDigits(String(ctx.sock.user.id)) === senderDigits)
    );
    const effectiveIsAdmin = Boolean(ctx.isAdmin || isMultiOwner);

    const resolveCustomBotText = (key: string, fallback: string, vars: Record<string, string | number> = {}) => {
      const tpl =
        ctx.group.config.customBotTexts?.[key] ||
        tenantBundle?.tenant?.globalSettings?.customBotTexts?.[key] ||
        fallback;
      let out = tpl;
      for (const [k, v] of Object.entries(vars)) {
        out = out.replace(new RegExp(`\\{${k}\\}`, 'gi'), String(v));
      }
      return out;
    };

    if (effectiveCmd.permission === 'OWNER') {
      const allowedOwner = isMultiOwner || (ownerPool.length === 0 && ctx.isAdmin);
      if (!allowedOwner) {
        commandService.recordUsage(ctx.tenantId, effectiveCmd.id, 'denied');
        await sendQueue.sendHumanizedText(
          ctx.instanceId,
          ctx.sock,
          ctx.group.groupJid,
          resolveCustomBotText(
            'ownerOnly',
            `👑 Comando *${effectiveCmd.prefix}${typedCmd}* exclusivo para o Dono do Bot.`,
            { comando: `${effectiveCmd.prefix}${typedCmd}`, grupo: ctx.group.name }
          ),
          { quoted: ctx.msg, simulateTyping: true, readKey: ctx.msg.key, tenantId: ctx.tenantId }
        );
        return true;
      }
    } else if (effectiveCmd.permission !== 'ALL' && !effectiveIsAdmin && typedCmd !== 'miniapp') {
      commandService.recordUsage(ctx.tenantId, effectiveCmd.id, 'denied');
      await sendQueue.sendHumanizedText(
        ctx.instanceId,
        ctx.sock,
        ctx.group.groupJid,
        resolveCustomBotText(
          'adminOnly',
          `[FECHADO] Comando *${effectiveCmd.prefix}${typedCmd}* exclusivo para administradores do grupo.`,
          { comando: `${effectiveCmd.prefix}${typedCmd}`, grupo: ctx.group.name }
        ),
        { quoted: ctx.msg, simulateTyping: true, readKey: ctx.msg.key }
      );
      return true;
    }

    if (effectiveCmd.requiresBotAdmin && !ctx.group.botIsAdmin) {
      await sendQueue.sendHumanizedText(
        ctx.instanceId,
        ctx.sock,
        ctx.group.groupJid,
        resolveCustomBotText(
          'botNotAdmin',
          `[AVISO] O comando *${effectiveCmd.prefix}${typedCmd}* exige que o bot seja administrador deste grupo.`,
          { comando: `${effectiveCmd.prefix}${typedCmd}`, grupo: ctx.group.name }
        ),
        { quoted: ctx.msg, simulateTyping: true, readKey: ctx.msg.key }
      );
      return true;
    }

    const groupCd = ctx.group.config.cooldownsConfig;
    const globalCd = tenantBundle?.tenant?.globalSettings?.cooldownsConfig;
    const resolvedCooldownSec =
      override?.cooldownSeconds ??
      groupCd?.byCommand?.[effectiveCmd.commandKey] ??
      groupCd?.byCategory?.[effectiveCmd.category] ??
      groupCd?.globalSeconds ??
      globalCd?.byCommand?.[effectiveCmd.commandKey] ??
      globalCd?.byCategory?.[effectiveCmd.category] ??
      globalCd?.globalSeconds ??
      effectiveCmd.cooldownSeconds ??
      0;

    if (resolvedCooldownSec > 0 && !effectiveIsAdmin) {
      const cdKey = `${ctx.tenantId}:${ctx.group.groupJid}:${effectiveCmd.id}:${ctx.senderJid}`;
      const prevAt = this.cooldownMap.get(cdKey) || 0;
      const elapsedSec = Math.floor((Date.now() - prevAt) / 1000);
      if (elapsedSec < resolvedCooldownSec) {
        const waitSec = resolvedCooldownSec - elapsedSec;
        await sendQueue.sendHumanizedText(
          ctx.instanceId,
          ctx.sock,
          ctx.group.groupJid,
          resolveCustomBotText(
            'cooldownWait',
            `[PRAZO] Aguarde mais ${waitSec}s para usar *${effectiveCmd.prefix}${typedCmd}* novamente.`,
            { comando: `${effectiveCmd.prefix}${typedCmd}`, segundos: waitSec, grupo: ctx.group.name }
          ),
          { quoted: ctx.msg, simulateTyping: true, readKey: ctx.msg.key, tenantId: ctx.tenantId }
        );
        return true;
      }
      this.cooldownMap.set(cdKey, Date.now());
    }

    // Debounce anti-duplicidade: bloqueia eco exato (mesmo msg.key.id) e double-tap idêntico (<700ms)
    const msgId = String(ctx.msg?.key?.id || '').trim();
    const nowMs = Date.now();
    if (msgId) {
      const msgDedupKey = `id:${ctx.tenantId}:${ctx.group.groupJid}:${msgId}`;
      const seenMsgAt = this.recentCmdExecMap.get(msgDedupKey) || 0;
      if (nowMs - seenMsgAt < 60_000) {
        return true;
      }
      this.recentCmdExecMap.set(msgDedupKey, nowMs);
    }
    const tapDedupKey = `tap:${ctx.tenantId}:${ctx.group.groupJid}:${senderDigits || ctx.senderJid}:${String(ctx.text || '').trim().toLowerCase().slice(0, 80)}`;
    const lastTapMs = this.recentCmdExecMap.get(tapDedupKey) || 0;
    if (nowMs - lastTapMs < 700) {
      return true;
    }
    this.recentCmdExecMap.set(tapDedupKey, nowMs);
    if (this.recentCmdExecMap.size > 4000) this.recentCmdExecMap.clear();

    try {
      const visibleCommands = allCommands.filter((c) => {
        if (!c.isEnabled) return false;
        const mKey = c.moduleKey || 'core';
        if (mKey !== 'core' && (tenantDisabledMods.has(mKey) || groupDisabledMods.has(mKey))) return false;
        if (disabledKeys.has(c.commandKey) || disabledKeys.has(c.id)) return false;
        if (ctx.group.config.commandOverrides?.[c.commandKey]?.enabled === false) return false;
        return true;
      });
      await this.executeCommand(
        { ...ctx, isAdmin: effectiveIsAdmin, isOwner: isMultiOwner },
        effectiveCmd,
        args,
        visibleCommands,
        typedCmd
      );
      commandService.recordUsage(ctx.tenantId, effectiveCmd.id, 'exec');
      if (
        (ctx.group.config.deleteCommandMessages || effectiveCmd.deleteTriggerMsg) &&
        effectiveCmd.commandKey !== 'apagar'
      ) {
        await moderationEngine.deleteMessageSafely(ctx.sock, ctx.group.groupJid, ctx.msg);
      }
      await logService.record({
        tenantId: ctx.tenantId,
        instanceId: ctx.instanceId,
        category: 'command',
        severity: 'info',
        groupJid: ctx.group.groupJid,
        groupName: ctx.group.name,
        actorJid: ctx.senderJid,
        actorName: ctx.senderName,
        title: `Comando ${effectiveCmd.prefix}${typedCmd} executado por ${ctx.senderName}`,
        actionTaken: `cmd_${effectiveCmd.commandKey}`,
        details: { command: trimmed, commandKey: effectiveCmd.commandKey, args },
      });

      webhookDispatcher
        .dispatch(ctx.tenantId, 'message.command', {
          groupJid: ctx.group.groupJid,
          groupName: ctx.group.name,
          senderJid: ctx.senderJid,
          senderName: ctx.senderName,
          commandKey: effectiveCmd.commandKey,
          trigger: `${effectiveCmd.prefix}${typedCmd}`,
          args,
        })
        .catch(() => {});

      workflowEngine
        .triggerEvent(ctx.tenantId, 'trigger.command', {
          instanceId: ctx.instanceId,
          groupJid: ctx.group.groupJid,
          groupName: ctx.group.name,
          senderJid: ctx.senderJid,
          senderName: ctx.senderName,
          commandKey: effectiveCmd.commandKey,
          text: trimmed,
          argsText: args.join(' '),
        })
        .catch(() => {});
    } catch (err: any) {
      await sendQueue.sendHumanizedText(
        ctx.instanceId,
        ctx.sock,
        ctx.group.groupJid,
        `[ERRO] Erro ao executar *${effectiveCmd.prefix}${typedCmd}*: ${err?.message || 'falha desconhecida'}`,
        { quoted: ctx.msg, simulateTyping: true, readKey: ctx.msg.key }
      );
    }

    return true;
  }

  private extractTargetJid(ctx: CommandContext, args: string[]): string | null {
    const contextInfo = ctx.msg.message?.extendedTextMessage?.contextInfo;
    if (contextInfo?.mentionedJid && contextInfo.mentionedJid.length > 0) {
      return contextInfo.mentionedJid[0];
    }
    if (contextInfo?.participant) {
      return contextInfo.participant;
    }
    const numArg = args.find((a) => /\d{8,15}/.test(a.replace(/\D/g, '')));
    if (numArg) {
      const digits = numArg.replace(/\D/g, '');
      return `${digits}@s.whatsapp.net`;
    }
    return null;
  }

  private async saveConfig(ctx: CommandContext): Promise<void> {
    await groupsRepository.updateGroupConfigByJid(
      ctx.tenantId,
      ctx.group.groupJid,
      JSON.stringify(ctx.group.config)
    );
  }

  private async executeCommand(
    ctx: CommandContext,
    matched: TenantCommand,
    args: string[],
    allCommands: TenantCommand[],
    typedCmd = ''
  ): Promise<void> {
    const cmd = matched.commandKey;
    const canEditInPlaceByDefault =
      !CommandRouter.NON_EDITABLE_BROADCAST_CMDS.has(cmd) && matched.autoDeleteReplySec <= 0;

    const reply = async (
      text: string,
      mentions?: string[],
      replyOpts?: {
        bypassKillSwitch?: boolean;
        splitLongMessages?: boolean;
        simulateTyping?: boolean;
        editInPlace?: boolean;
      }
    ) => {
      const useEditInPlace =
        (replyOpts?.editInPlace ?? canEditInPlaceByDefault) &&
        !replyOpts?.bypassKillSwitch &&
        typeof sendQueue.editOrSendText === 'function';

      let sent: any = null;
      if (useEditInPlace) {
        sent = await sendQueue.editOrSendText(ctx.instanceId, ctx.sock, ctx.group.groupJid, text, {
          reuseChatAnchor: true,
          trackAsChatAnchor: true,
          mentions,
          quoted: ctx.msg,
          tenantId: ctx.tenantId,
          bypassKillSwitch: replyOpts?.bypassKillSwitch,
        });
      } else {
        sent = await sendQueue.sendHumanizedText(ctx.instanceId, ctx.sock, ctx.group.groupJid, text, {
          quoted: ctx.msg,
          mentions,
          simulateTyping: replyOpts?.simulateTyping ?? !replyOpts?.bypassKillSwitch,
          splitLongMessages: replyOpts?.splitLongMessages,
          readKey: ctx.msg.key,
          tenantId: ctx.tenantId,
          bypassKillSwitch: replyOpts?.bypassKillSwitch,
        });
      }
      if (matched.autoDeleteReplySec > 0 && sent?.key) {
        setTimeout(async () => {
          if (await botSafetyGuardService.isGloballyPaused(ctx.tenantId).catch(() => false)) return;
          ctx.sock.sendMessage(ctx.group.groupJid, { delete: sent.key }).catch(() => {});
        }, matched.autoDeleteReplySec * 1000);
      }
      return sent;
    };

    const argsJoined = args.join(' ').trim();
    const senderDigits = cleanJidDigits(ctx.senderJid);

    if (cmd === 'CUSTOM_TEXT') {
      const rendered = renderGroupTemplate(matched.customReply || '', {
        mentionTag: `@${senderDigits}`,
        name: ctx.senderName,
        phone: senderDigits,
        args: argsJoined,
        groupName: ctx.group.name,
        communityName: ctx.group.communityName || ctx.group.name,
      });
      if (rendered.trim()) {
        await reply(rendered, [ctx.senderJid]);
      }
      return;
    }

    const customReplyIfSet = matched.customReply?.trim()
      ? renderGroupTemplate(matched.customReply, {
          mentionTag: `@${senderDigits}`,
          name: ctx.senderName,
          phone: senderDigits,
          args: argsJoined,
          groupName: ctx.group.name,
          communityName: ctx.group.communityName || ctx.group.name,
        })
      : null;
    const withCustomReply = (defaultText: string): string =>
      customReplyIfSet
        ? /\{padrao\}/i.test(customReplyIfSet)
          ? customReplyIfSet.replace(/\{padrao\}/gi, defaultText)
          : customReplyIfSet
        : defaultText;

    switch (cmd) {
      case 'estudo': {
        const sub = String(args[0] || '').toLowerCase();
        if (sub === 'historico' || sub === 'lista') {
          const hist = await communityEngagementRepository.listStudyHistory(ctx.tenantId, ctx.group.groupJid, 8);
          if (!hist.length) {
            await reply('📚 Ainda não há estudos publicados neste grupo. Um admin pode iniciar com `!estudo novo`.');
            return;
          }
          const lines = hist.map(
            (h, i) =>
              `${i + 1}. *${h.title}* (${h.status === 'ACTIVE' ? '🟢 Ativo' : '✅ Concluído'})`
          );
          await reply(`📚 *HISTÓRICO DE ESTUDOS — ${ctx.group.name}*\n\n${lines.join('\n')}`);
          return;
        }
        if (sub === 'encerrar' || sub === 'fechar' || sub === 'concluir') {
          if (!ctx.isAdmin && !ctx.isOwner) {
            await reply('🔒 Apenas administradores podem encerrar o estudo ativo.');
            return;
          }
          const res = await studyDebateService.concludeActiveStudy({
            tenantId: ctx.tenantId,
            instanceId: ctx.instanceId,
            sock: ctx.sock,
            group: ctx.group,
          });
          if (!res.concluded) {
            await reply('ℹ️ Não há nenhum estudo ativo aberto neste momento.');
          }
          return;
        }
        if (sub === 'novo' || sub === 'gerar' || sub === 'criar' || (argsJoined && (ctx.isAdmin || ctx.isOwner))) {
          if (!ctx.isAdmin && !ctx.isOwner) {
            await reply('🔒 Apenas administradores podem publicar um novo estudo. Digite `!estudo` para ver o debate atual.');
            return;
          }
          const overrideTheme = ['novo', 'gerar', 'criar'].includes(sub) ? args.slice(1).join(' ').trim() : argsJoined;
          const prepSent = await reply(
            '📚 Preparando um novo estudo temático e perguntas para o debate... aguarde alguns segundos!',
            undefined,
            { simulateTyping: false, splitLongMessages: false }
          );
          await studyDebateService.publishStudyForGroup({
            tenantId: ctx.tenantId,
            instanceId: ctx.instanceId,
            sock: ctx.sock,
            group: ctx.group,
            overrideTheme: overrideTheme || undefined,
            actorName: ctx.senderName,
            editMessageKey: prepSent?.key,
          });
          return;
        }
        const active = await communityEngagementRepository.findActiveStudy(ctx.tenantId, ctx.group.groupJid);
        if (!active) {
          await reply(
            ctx.isAdmin || ctx.isOwner
              ? '📚 Nenhum estudo ativo no momento. Envie `!estudo novo` (ou `!estudo novo <tema>`) para publicar agora!'
              : '📚 Nenhum estudo ativo no momento. Aguarde a próxima rodada de debate da administração!'
          );
          return;
        }
        let qs: string[] = [];
        try {
          qs = JSON.parse(active.questions_json || '[]');
        } catch {}
        await reply(
          studyDebateService.formatStudyMessage({
            title: active.title,
            body: active.content_text,
            questions: qs,
            theme: active.theme,
          })
        );
        return;
      }

      case 'pdf': {
        if (!argsJoined) {
          await reply(
            '📄 *Buscador Automático de PDFs*\n' +
              'Uso: `!pdf <nome do livro, apostila ou tema>`\n' +
              '_Também funciona naturalmente no chat quando alguém pergunta "alguém tem o PDF de ...?"_'
          );
          return;
        }
        await pdfFinderService.handleGroupPdfRequest({
          tenantId: ctx.tenantId,
          instanceId: ctx.instanceId,
          sock: ctx.sock,
          group: ctx.group,
          msg: ctx.msg,
          senderJid: ctx.senderJid,
          senderName: ctx.senderName,
          query: argsJoined,
          isCommand: true,
        });
        return;
      }

      case 'menuadmin': {
        const menuCtx = {
          tenantId: ctx.tenantId,
          instanceId: ctx.instanceId,
          sock: ctx.sock,
          group: ctx.group,
          msg: ctx.msg,
          senderJid: ctx.senderJid,
          senderName: ctx.senderName,
          isAdmin: ctx.isAdmin,
          isOwner: Boolean(ctx.isOwner),
        };
        const wantsDirectWeb =
          typedCmd === 'miniapp' ||
          typedCmd === 'painel' ||
          args.some((a) => ['web', 'link', 'app', 'abrir', 'painel'].includes(a.toLowerCase()));
        if (wantsDirectWeb) {
          const webLinkMsg =
            ctx.isAdmin || ctx.isOwner
              ? interactiveMenuService.buildAdminWebLinkMessage(menuCtx)
              : interactiveMenuService.buildMemberWebLinkMessage(menuCtx);
          await reply(webLinkMsg, undefined, { editInPlace: true });
          return;
        }
        await interactiveMenuService.openInteractiveMenu(menuCtx, ctx.isAdmin || ctx.isOwner ? 'ADMIN' : 'MEMBER');
        return;
      }

      case 'menu':
      case 'comandos':
      case 'ajuda': {
        if (customReplyIfSet) {
          await reply(customReplyIfSet);
          return;
        }
        const wantsClassicList =
          typedCmd === 'comandos' ||
          typedCmd === 'comando' ||
          typedCmd === 'lista' ||
          typedCmd === 'cmds' ||
          args.some((a) => ['lista', 'todos', 'completo', 'all'].includes(a.toLowerCase()));
        if (!wantsClassicList && ctx.group.config.miniApp?.enabled !== false) {
          const forceRole = args.some((a) => ['membro', 'usuario', 'user'].includes(a.toLowerCase()))
            ? 'MEMBER'
            : undefined;
          await interactiveMenuService.openInteractiveMenu(
            {
              tenantId: ctx.tenantId,
              instanceId: ctx.instanceId,
              sock: ctx.sock,
              group: ctx.group,
              msg: ctx.msg,
              senderJid: ctx.senderJid,
              senderName: ctx.senderName,
              isAdmin: ctx.isAdmin,
              isOwner: Boolean(ctx.isOwner),
            },
            forceRole
          );
          return;
        }
        const enabled = allCommands.filter((c) => c.isEnabled);
        if (enabled.length === 0) {
          await reply(`[BOT] Nenhum comando ativo configurado no momento para *${ctx.group.name}*.`);
          return;
        }
        const categoryTitles: Record<string, string> = {
          geral: 'Gerais & Central',
          grupo: 'Grupo & Equipe',
          moderacao: 'Moderação & Mutes',
          seguranca: 'Blindagem & Listas',
          automacao: 'IA & Apresentação',
          utilidades: 'Notas & Status AFK',
          jogos: 'Jogos & Arcade HTML5',
          diversao: 'Diversão & Social',
          economia: 'Economia Gold & Loja',
          cassino: 'Cassino & Apostas',
          rpg: 'RPG, Fazenda & Arena',
          personalizado: 'Personalizados',
        };
        const categoryOrder = [
          'geral',
          'grupo',
          'moderacao',
          'seguranca',
          'automacao',
          'utilidades',
          'jogos',
          'diversao',
          'economia',
          'cassino',
          'rpg',
          'personalizado',
        ];
        const grouped = new Map<string, TenantCommand[]>();
        for (const c of enabled) {
          const cat = c.category || 'geral';
          if (!grouped.has(cat)) grouped.set(cat, []);
          grouped.get(cat)!.push(c);
        }
        const orderedCategories = [
          ...categoryOrder.filter((k) => grouped.has(k)),
          ...Array.from(grouped.keys()).filter((k) => !categoryOrder.includes(k)),
        ];
        const sections = orderedCategories.map((cat) => {
          const cmds = grouped.get(cat)!;
          const title = categoryTitles[cat] || cat.toUpperCase();
          const lines = cmds.map((c) => {
            const trigger = c.triggerMode === 'PREFIX' ? `${c.prefix}${c.triggerName}` : c.triggerName;
            const permBadge = c.permission === 'ALL' ? '' : ' _(Admin)_';
            return `• \`${trigger}\`${permBadge} — ${c.description}`;
          });
          return `*${title} (${cmds.length}):*\n${lines.join('\n')}`;
        });
        const fullCommandsText =
          `[BOT] *CENTRAL DE COMANDOS — ${ctx.group.name}*\n` +
          `Total de *${enabled.length}* comandos ativos:\n\n` +
          sections.join('\n\n') +
          `\n\n_Dica: use !comandos, !menu ou !miniapp a qualquer momento. Comandos com (Admin) são exclusivos da administração._`;
        await reply(fullCommandsText, undefined, {
          editInPlace: true,
          splitLongMessages: false,
          simulateTyping: false,
        });
        return;
      }

      case 'regras': {
        await reply(
          withCustomReply(
            `[REGRAS] *REGRAS OFICIAIS — ${ctx.group.name}*\n\n${ctx.group.description || 'Nenhuma descrição cadastrada neste grupo ainda.'}`
          )
        );
        return;
      }

      case 'status': {
        const c = ctx.group.config;
        const ep = c.extraProtections;
        const tzClock = formatNowInTimezone(c.nightTimezone || 'America/Sao_Paulo');
        await reply(
          withCustomReply(
            `[STATUS] *STATUS & DIAGNÓSTICO — ${ctx.group.name}*\n` +
              `• Comunidade: ${ctx.group.communityName || 'Avulso'}\n` +
              `• Bot Admin no Grupo: *${ctx.group.botIsAdmin ? 'SIM' : 'NÃO'}*\n` +
              `• Fuso Horário: *${tzClock.timezone}* (${tzClock.timeHHMM})\n` +
              `• IA Conversacional: ${c.aiEnabled ? '[OK] Ativa' : '[DESATIVADO]'} (${c.aiTriggerMode})\n` +
              `• Apresentação: ${c.presentationEnabled ? `[OK] Ativa (${formatMinutesHuman(c.presentationMinutes)}, ação: ${c.presentationActionOnExpire})` : '[DESATIVADO]'}\n` +
              `• Modo Noturno: ${c.nightModeEnabled ? `[OK] ${c.nightCloseTime} → ${c.nightOpenTime}` : '[DESATIVADO]'}\n` +
              `• Anti-Link: ${c.antiLinkMode} (${c.antiLinkPenalty})\n` +
              `• Anti-Flood: ${c.antiFloodEnabled ? `[OK] ${c.antiFloodMaxMessages} msgs/${c.antiFloodWindowSeconds}s` : '[DESATIVADO]'}\n` +
              `• Anti-Spam Repetitivo: ${ep?.antiRepeatSpam ? `[OK] ${ep.repeatMaxCount}x em ${ep.repeatWindowSeconds}s` : '[DESATIVADO]'}\n` +
              `• Anti-Raid: ${c.antiRaidEnabled ? '[OK] Ativo' : '[DESATIVADO]'} | DDI Ext: ${c.blockInternationalNumbers ? '[OK]' : '[OFF]'}\n` +
              `• Strikes p/ Ban: ${c.strikesEnabled ? `${c.maxStrikesBeforeKick} advertências` : 'Desligado'}\n` +
              `• Alertas Staff: ${c.staffNotifications?.enabled !== false ? 'ON' : 'OFF'} | Módulos: X9=${c.x9?.enabled ? 'ON' : 'OFF'} | XP=${c.leveling?.enabled ? 'ON' : 'OFF'} | Gold=${c.economy?.enabled ? 'ON' : 'OFF'} | Jogos=${c.fun?.enabled ? 'ON' : 'OFF'}`
          )
        );
        return;
      }

      case 'painel': {
        const c = ctx.group.config;
        const panelUrl = env.publicAppUrl ? env.publicAppUrl.replace(/\/$/, '') : 'Painel Web NexusWA';
        const enabledModules: string[] = [];
        if (c.aiEnabled) enabledModules.push('IA');
        if (c.nightModeEnabled) enabledModules.push('Noturno');
        if (c.economy?.enabled) enabledModules.push('Gold');
        if (c.leveling?.enabled) enabledModules.push('XP');
        if (c.fun?.enabled) enabledModules.push('Jogos');
        if (c.x9?.enabled) enabledModules.push('X9');
        if (c.autoSticker?.enabled) enabledModules.push('Auto-Fig');
        if (c.autoDownload?.enabled) enabledModules.push('Auto-Download');
        await reply(
          withCustomReply(
            `🖥️ *PAINEL DE CONTROLE NEXUSWA — ${ctx.group.name}*\n\n` +
              `🌐 *Acesso Web:* ${panelUrl}\n` +
              `⚡ *Bot Admin:* ${ctx.group.botIsAdmin ? 'SIM' : 'NÃO'} | *Ativos:* ${enabledModules.join(', ') || 'Básico'}\n\n` +
              `*Atalhos Rápidos no Grupo:*\n` +
              `• \`!ativacoes\` — Ligar/desligar 40 módulos numerados\n` +
              `• \`!status\` — Saúde detalhada da blindagem\n` +
              `• \`!diagnostico\` — Verificar chip, fuso e proteções\n` +
              `• \`!aluguel\` / \`!renovar\` — Mensalidade e PIX automático\n` +
              `• \`!comandos\` — Lista completa de comandos`
          )
        );
        return;
      }

      case 'bot': {
        const sub = (args[0] || '').toLowerCase();
        const isTriggerOff = ['pausarbot', 'desativarbot'].includes(typedCmd);
        const isTriggerOn = ['ativarbot', 'religarbot'].includes(typedCmd);
        const wantOff = isTriggerOff || ['off', 'desligar', 'desativar', 'pausar', 'parar', '0'].includes(sub);
        const wantOn = isTriggerOn || ['on', 'ligar', 'ativar', 'religar', 'retomar', '1'].includes(sub);

        if (!wantOff && !wantOn) {
          const globalPaused = await botSafetyGuardService.isGloballyPaused(ctx.tenantId);
          await reply(
            `🤖 *CONTROLE DO BOT — ${ctx.group.name}*\n` +
              `• Status neste grupo: *${ctx.group.config.botEnabled ? '🟢 ATIVO' : '🔴 PAUSADO'}*\n` +
              `• Status Global (todos os grupos): *${globalPaused ? '🚨 PÂNICO ATIVO' : '🟢 NORMAL'}*\n\n` +
              `_Use \`!bot off\` para desativar somente neste grupo ou \`!bot on\` para religar._`
          );
          return;
        }

        ctx.group.config.botEnabled = wantOn;
        await this.saveConfig(ctx);
        await logService.record({
          tenantId: ctx.tenantId,
          instanceId: ctx.instanceId,
          category: 'security',
          severity: wantOn ? 'action' : 'warn',
          groupJid: ctx.group.groupJid,
          groupName: ctx.group.name,
          actorJid: ctx.senderJid,
          actorName: ctx.senderName,
          title: wantOn
            ? `Bot REATIVADO neste grupo por ${ctx.senderName}`
            : `Bot DESATIVADO neste grupo por ${ctx.senderName}`,
          actionTaken: wantOn ? 'group_bot_enabled' : 'group_bot_disabled',
        });
        await reply(
          wantOn
            ? `▶️ *Bot REATIVADO em ${ctx.group.name}!* Moderação, comandos e IA voltaram a operar.`
            : `⏸️ *Bot DESATIVADO em ${ctx.group.name}.* Nenhuma automação rodará aqui até um administrador enviar \`!bot on\`.`
        );
        return;
      }

      case 'panico': {
        const sub = (args[0] || '').toLowerCase();
        const isTriggerOn = ['retomargeral', 'desativarpanico'].includes(typedCmd);
        const isTriggerOff = ['panico', 'desativargeral'].includes(typedCmd) && !['on', 'ligar', 'retomar', 'desativar', 'off'].includes(sub);
        const turnGlobalPauseOff =
          isTriggerOn ||
          (typedCmd === 'botgeral' && ['on', 'ligar', 'ativar', 'retomar', '1'].includes(sub)) ||
          (typedCmd === 'panico' && ['off', 'desativar', 'cancelar', 'fim'].includes(sub));
        const turnGlobalPauseOn =
          isTriggerOff ||
          ['off', 'desligar', 'desativar', 'pausar', 'ativar', 'on'].includes(sub);

        if (sub === 'status' || (!turnGlobalPauseOff && !turnGlobalPauseOn)) {
          const st = await botSafetyGuardService.getKillSwitchState(ctx.tenantId, true);
          await reply(
            st.active
              ? `🚨 *KILL SWITCH GLOBAL ATIVO*\n• Acionado por: ${st.activatedBy || 'Dono'}\n• Motivo: ${st.reason || '-'}\n• Use \`!botgeral on\` para religar o bot em todos os grupos.`
              : `🟢 *Bot operando normalmente em todos os grupos.*\nUse \`!panico [motivo]\` ou \`!botgeral off\` para pausar tudo imediatamente.`,
            undefined,
            { bypassKillSwitch: true }
          );
          return;
        }

        if (turnGlobalPauseOff) {
          await botSafetyGuardService.setGlobalKillSwitch({
            tenantId: ctx.tenantId,
            active: false,
            actorName: ctx.senderName,
            reason: 'Retomado via WhatsApp',
            channel: 'whatsapp',
          });
          await reply(
            '✅ *KILL SWITCH GLOBAL DESATIVADO!* O bot voltou a operar normalmente em todos os grupos.',
            undefined,
            { bypassKillSwitch: true }
          );
          return;
        }

        if (turnGlobalPauseOn) {
          const reason = args.filter((a) => !['off', 'on', 'ativar', 'desligar'].includes(a.toLowerCase())).join(' ').trim();
          await botSafetyGuardService.setGlobalKillSwitch({
            tenantId: ctx.tenantId,
            active: true,
            actorName: ctx.senderName,
            reason: reason || 'Botão de pânico acionado pelo Dono no WhatsApp',
            channel: 'whatsapp',
          });
          await reply(
            '🚨 *KILL SWITCH GLOBAL ATIVADO!* O bot foi imediatamente silenciado em *TODOS os subsistemas* (Grupos, PV/Anti-PV, Ligações, Boas-Vindas, Aprovações, Postagens, Chuva Gold, Workflows, Clube VIP, Omnichannel e Fila de Envio).\n\n' +
              'Para religar quando estiver seguro, envie `!botgeral on` (ou `!desativarpanico`) ou desative no Painel Web.',
            undefined,
            { bypassKillSwitch: true }
          );
          return;
        }
        return;
      }

      case 'reportar': {
        const ci = ctx.msg.message?.extendedTextMessage?.contextInfo;
        const reportedJid = ci?.participant || this.extractTargetJid(ctx, args);
        const qMsg = ci?.quotedMessage;
        const excerpt =
          qMsg?.conversation ||
          qMsg?.extendedTextMessage?.text ||
          qMsg?.imageMessage?.caption ||
          qMsg?.videoMessage?.caption ||
          null;
        const reason = argsJoined || (excerpt ? 'Conteúdo inadequado reportado por membro' : '');
        if (!reason && !excerpt) {
          await reply('🚨 Para denunciar, responda a mensagem suspeita com `!reportar motivo` ou digite `!reportar @membro motivo`.');
          return;
        }
        const report = await reportsService.submitReport({
          tenantId: ctx.tenantId,
          instanceId: ctx.instanceId,
          sock: ctx.sock,
          group: ctx.group,
          globalAdminGroupJid: ctx.globalAdminGroupJid,
          reporterJid: ctx.senderJid,
          reporterName: ctx.senderName,
          reportedJid: reportedJid || null,
          reportedName: reportedJid ? `@${cleanJidDigits(reportedJid)}` : null,
          reason: reason || 'Denúncia de mensagem',
          messageExcerpt: excerpt,
        });
        await reply(
          `✅ Denúncia registrada com o protocolo *${report.ticketCode}*. A administração do grupo já foi notificada.`
        );
        return;
      }

      case 'resolver': {
        const codeArg = args.find((a) => /^REP-[A-Z0-9]+$/i.test(a.trim())) || args[0];
        if (!codeArg) {
          await reply('Informe o protocolo: `!resolver REP-XXXX [descartar]`');
          return;
        }
        const dismiss = args.some((a) => ['descartar', 'ignorar', 'dismiss'].includes(a.toLowerCase()));
        const note = args.slice(1).filter((a) => !['descartar', 'ignorar', 'dismiss'].includes(a.toLowerCase())).join(' ').trim();
        const updated = await reportsService.resolveReport({
          tenantId: ctx.tenantId,
          codeOrId: codeArg.toUpperCase(),
          status: dismiss ? 'DISMISSED' : 'RESOLVED',
          resolvedBy: ctx.senderName,
          resolutionNote: note || null,
        });
        if (!updated) {
          await reply(`⚠️ Protocolo *${codeArg}* não encontrado neste workspace.`);
          return;
        }
        await reply(
          `✅ Denúncia *${updated.ticketCode}* marcada como *${updated.status === 'DISMISSED' ? 'DESCARTADA' : 'RESOLVIDA'}* por ${ctx.senderName}.`
        );
        return;
      }

      case 'vip': {
        const phone = normalizePhoneDigits(cleanJidDigits(ctx.senderJid));
        const activeSub = phone ? await vipClubRepository.findActiveByPhone(ctx.tenantId, phone).catch(() => null) : null;
        if (typedCmd === 'meuvip' || (activeSub && !argsJoined)) {
          if (!activeSub) {
            await reply('🌟 Você ainda não possui uma assinatura VIP ativa. Digite `!vip` para ver os planos disponíveis!');
            return;
          }
          const expStr = activeSub.expires_at ? new Date(activeSub.expires_at).toLocaleDateString('pt-BR') : 'Ativo';
          await reply(
            `🌟 *SEU ACESSO VIP*\n• Plano: *${activeSub.plan_name || 'Clube VIP'}*\n• Status: *ATIVO*\n• Válido até: *${expStr}*`
          );
          return;
        }
        const plans = (await vipClubRepository.listPlans(ctx.tenantId).catch(() => []))
          .filter((p) => Boolean(p.is_active))
          .map(formatVipPlanDto);
        if (plans.length === 0) {
          await reply('🌟 Nenhum plano do Clube VIP está ativo no momento. Peça a um administrador para configurar no painel!');
          return;
        }
        const lines = plans.map(
          (p, i) =>
            `${i + 1}. *${p.name}* — *R$ ${p.price.toFixed(2).replace('.', ',')}* (${p.durationDays} dias)\n   🔗 Assinar via PIX: ${p.checkoutUrl}`
        );
        await reply(`🌟 *CLUBE VIP — PLANOS DISPONÍVEIS*\n\n${lines.join('\n\n')}\n\n_Após o PIX, a entrada é liberada automaticamente no WhatsApp!_`);
        return;
      }

      case 'memorias': {
        if (argsJoined && (ctx.isAdmin || Boolean(ctx.isOwner) || typedCmd === 'lembrar')) {
          const key = argsJoined
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '_')
            .slice(0, 60);
          await nexusMindRepository.upsertGroupMemory({
            tenantId: ctx.tenantId,
            groupJid: ctx.group.groupJid,
            memoryType: 'fact',
            contentKey: key || `fato_${Date.now()}`,
            contentValue: argsJoined,
            sourceMemberName: ctx.senderName,
            isPinned: ctx.isAdmin || Boolean(ctx.isOwner),
          });
          await reply(
            `🧠 *Memória gravada EXCLUSIVAMENTE para ${ctx.group.name}:*\n"${argsJoined}"\n_Agora a NexusMind e as IAs conectadas sempre lembrarão disso neste grupo!_`
          );
          return;
        }
        const mems = (await nexusMindRepository.listGroupMemories(ctx.tenantId, ctx.group.groupJid, 10)).map(
          formatGroupMemoryDto
        );
        if (mems.length === 0) {
          await reply(
            `🧠 A NexusMind ainda está aprendendo sobre *${ctx.group.name}*!\nUse \`!lembrar [fato ou piada interna]\` para ensinar algo agora.`
          );
          return;
        }
        const lines = mems.map((m, i) => `${i + 1}. [${m.memoryType}] ${m.contentValue}`);
        await reply(
          `🧠 *MEMÓRIA INDIVIDUAL DE ${ctx.group.name.toUpperCase()}*\n_(Isolada deste grupo)_\n\n${lines.join('\n')}\n\n_Dica: use \`!lembrar <fato>\` para ensinar mais!_`
        );
        return;
      }

      case 'momento': {
        const ci = ctx.msg.message?.extendedTextMessage?.contextInfo;
        const qMsg = ci?.quotedMessage;
        const quotedText =
          qMsg?.conversation ||
          qMsg?.extendedTextMessage?.text ||
          qMsg?.imageMessage?.caption ||
          '';
        const textToSave = (quotedText || argsJoined || '').trim();
        if (textToSave && (quotedText || argsJoined)) {
          const authorJid = ci?.participant || ctx.senderJid;
          const authorName = quotedText && ci?.participant ? `@${cleanJidDigits(ci.participant)}` : ctx.senderName;
          const saved = await nexusMindRepository.createGroupMoment({
            tenantId: ctx.tenantId,
            groupJid: ctx.group.groupJid,
            groupName: ctx.group.name,
            momentType: 'quote',
            title: `Momento em ${ctx.group.name}`,
            quoteText: textToSave,
            authorJid,
            authorName,
            memeTopText: `${authorName.toUpperCase()} DISSE:`,
            memeBottomText: textToSave.slice(0, 90).toUpperCase(),
          });
          await reply(
            `🏆 *MOMENTO ETERNIZADO NO HALL DA FAMA!*\n"${saved.quote_text}" — _${saved.author_name}_\n\nUse \`!memegrupo\` para transformar os momentos em figurinha!`
          );
          return;
        }
        const moments = (await nexusMindRepository.listGroupMoments(ctx.tenantId, ctx.group.groupJid, 8)).map(
          formatGroupMomentDto
        );
        if (moments.length === 0) {
          await reply('🏆 Nenhum momento salvo ainda neste grupo! Responda uma frase épica com `!momento` para eternizá-la.');
          return;
        }
        const list = moments.map((m, i) => `${i + 1}. "${m.quoteText.slice(0, 120)}" — _${m.authorName}_`);
        await reply(`🏆 *HALL DA FAMA — ${ctx.group.name.toUpperCase()}*\n\n${list.join('\n\n')}`);
        return;
      }

      case 'memegrupo': {
        const meme = await nexusMindService.generateGroupMeme({
          tenantId: ctx.tenantId,
          groupJid: ctx.group.groupJid,
          groupName: ctx.group.name,
          topic: argsJoined || undefined,
          authorName: ctx.senderName,
          renderSticker: true,
        });
        if (meme.stickerBuffer) {
          const webp = mediaStickerToolsService.injectWebpExif(meme.stickerBuffer, {
            packName: `${ctx.group.name} · NexusMind`,
            authorName: 'NexusMind Memes',
          });
          await sendQueue.enqueue(ctx.instanceId, () =>
            ctx.sock.sendMessage(ctx.group.groupJid, { sticker: webp }, { quoted: ctx.msg })
          );
        }
        await reply(meme.caption);
        return;
      }

      case 'perfilia': {
        const phone = cleanJidDigits(ctx.senderJid);
        const localRow = await nexusMindRepository
          .findPersonProfile(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, phone)
          .catch(() => null);
        const adminRow =
          ctx.isAdmin || ctx.isOwner
            ? await nexusMindRepository
                .findPersonProfile(ctx.tenantId, ADMIN_CROSS_GROUP_SCOPE, ctx.senderJid, phone)
                .catch(() => null)
            : null;
        const p = localRow ? formatPersonProfileDto(localRow) : null;
        const adm = adminRow ? formatPersonProfileDto(adminRow) : null;
        const lines = [
          `🧠 *O QUE A NEXUSMIND SABE SOBRE VOCÊ EM ${ctx.group.name.toUpperCase()}*`,
          `• Nome: *${p?.displayName || ctx.senderName}*`,
          `• Interações aqui: *${p?.interactionsCount || 0}* · Humor: *${p?.humorAffinity ?? 50}/100*`,
          p?.interests?.length ? `• Interesses notados: ${p.interests.join(', ')}` : '',
          p?.traits?.length ? `• Estilo: ${p.traits.join(', ')}` : '',
          p?.facts?.length ? `• Fatos lembrados: ${p.facts.slice(-4).join(' | ')}` : '',
          adm
            ? `\n👑 *Identidade Cross-Group de Admin Reconhecida:*\n• Interações totais como Staff: *${adm.interactionsCount}*\n• Grupos conhecidos: ${adm.facts.slice(-4).join(' • ')}`
            : '',
        ].filter(Boolean);
        await reply(lines.join('\n'));
        return;
      }

      case 'fechar': {
        await ctx.sock.groupSettingUpdate(ctx.group.groupJid, 'announcement');
        await reply(customReplyIfSet || '[FECHADO] Grupo fechado apenas para administradores.');
        await notifyStaffMovement({
          tenantId: ctx.tenantId,
          instanceId: ctx.instanceId,
          sock: ctx.sock,
          group: ctx.group,
          globalAdminGroupJid: ctx.globalAdminGroupJid,
          category: 'admin_action',
          actionTitle: 'Grupo Fechado via Comando',
          actorName: ctx.senderName,
          actorJid: ctx.senderJid,
          details: 'Chat alterado para somente administradores (!fechar).',
        }).catch(() => {});
        return;
      }

      case 'abrir': {
        await ctx.sock.groupSettingUpdate(ctx.group.groupJid, 'not_announcement');
        await reply(customReplyIfSet || '[ABERTO] Grupo aberto para mensagens de todos os membros.');
        await notifyStaffMovement({
          tenantId: ctx.tenantId,
          instanceId: ctx.instanceId,
          sock: ctx.sock,
          group: ctx.group,
          globalAdminGroupJid: ctx.globalAdminGroupJid,
          category: 'admin_action',
          actionTitle: 'Grupo Reaberto via Comando',
          actorName: ctx.senderName,
          actorJid: ctx.senderJid,
          details: 'Chat liberado para todos os membros (!abrir).',
        }).catch(() => {});
        return;
      }

      case 'ban':
      case 'kick': {
        const target = this.extractTargetJid(ctx, args);
        if (!target) {
          await reply('Marque um usuário (`@membro`) ou responda a mensagem dele.');
          return;
        }
        const addToBl =
          cmd === 'ban' &&
          args.some((a) => ['ln', 'listanegra', 'bl', 'blacklist'].includes(a.toLowerCase()));
        await moderationEngine.kickMemberSafely(ctx.sock, ctx.group.groupJid, target);
        if (addToBl) {
          const resolved = await jidResolver.resolve(ctx.tenantId, target);
          await blacklistService.addEntry({
            tenantId: ctx.tenantId,
            scope: 'GLOBAL',
            entryType: 'PHONE',
            phoneOrDdi: resolved.phoneNumber || cleanJidDigits(target),
            lid: resolved.lid,
            reason: `Banido via comando !banir por ${ctx.senderName}`,
            addedBy: ctx.senderName,
          });
        }
        await reply(`[OK] Membro removido${addToBl ? ' e adicionado à Lista Negra Global' : ''}.`);
        await notifyStaffMovement({
          tenantId: ctx.tenantId,
          instanceId: ctx.instanceId,
          sock: ctx.sock,
          group: ctx.group,
          globalAdminGroupJid: ctx.globalAdminGroupJid,
          category: 'admin_action',
          actionTitle: addToBl ? 'Membro Banido + Lista Negra' : 'Membro Removido via Comando',
          actorName: ctx.senderName,
          actorJid: ctx.senderJid,
          targetJid: target,
          details: addToBl
            ? 'Removido do grupo e adicionado à Lista Negra Global.'
            : 'Removido do grupo por comando administrativo.',
        }).catch(() => {});
        return;
      }

      case 'blacklist':
      case 'bl': {
        const target = this.extractTargetJid(ctx, args);
        const raw = target ? (await jidResolver.resolve(ctx.tenantId, target)).phoneNumber || cleanJidDigits(target) : (args[0] || '').replace(/\D/g, '');
        if (!raw) {
          await reply('Informe o número (ex: `!listanegra 5511999998888`) ou marque o usuário.');
          return;
        }
        await blacklistService.addEntry({
          tenantId: ctx.tenantId,
          scope: 'GLOBAL',
          entryType: 'PHONE',
          phoneOrDdi: raw,
          lid: target && target.includes('@lid') ? target.split(':')[0] : null,
          reason: args.slice(1).join(' ') || `Adicionado por ${ctx.senderName}`,
          addedBy: ctx.senderName,
        });
        if (target) {
          await moderationEngine.kickMemberSafely(ctx.sock, ctx.group.groupJid, target);
        }
        await reply(`[BLOQUEADO] Número *${raw}* adicionado à Lista Negra Global!`);
        await notifyStaffMovement({
          tenantId: ctx.tenantId,
          instanceId: ctx.instanceId,
          sock: ctx.sock,
          group: ctx.group,
          globalAdminGroupJid: ctx.globalAdminGroupJid,
          category: 'admin_action',
          actionTitle: 'Adicionado à Lista Negra Global',
          actorName: ctx.senderName,
          actorJid: ctx.senderJid,
          targetName: raw,
          targetJid: target || null,
          details: args.slice(1).join(' ') || 'Bloqueado globalmente via comando.',
        }).catch(() => {});
        return;
      }

      case 'unblacklist':
      case 'unbl': {
        const digits = (args[0] || '').replace(/\D/g, '');
        if (!digits) {
          await reply('Informe o número para remover da lista negra: `!removerlista 5511999998888`');
          return;
        }
        await moderationRepository.deletePhoneBlacklistEntry(ctx.tenantId, digits);
        await reply(`[OK] Número *${digits}* removido da Lista Negra.`);
        return;
      }

      case 'whitelist':
      case 'wl': {
        const target = this.extractTargetJid(ctx, args);
        const digits = target
          ? (await jidResolver.resolve(ctx.tenantId, target)).phoneNumber || cleanJidDigits(target)
          : (args[0] || '').replace(/\D/g, '');
        if (!digits) {
          await reply('Informe o número internacional ou comum para liberar: `!listabranca 14155551234`');
          return;
        }
        await blacklistService.addEntry({
          tenantId: ctx.tenantId,
          scope: 'GLOBAL',
          entryType: 'WHITELIST_EXCEPTION',
          phoneOrDdi: digits,
          reason: `Liberado na Lista Branca por ${ctx.senderName}`,
          addedBy: ctx.senderName,
        });
        await reply(`[OK] Número *${digits}* autorizado na Lista Branca de exceções!`);
        return;
      }

      case 'warn': {
        const target = this.extractTargetJid(ctx, args);
        if (!target) {
          await reply('Marque ou responda a mensagem do membro para aplicar advertência.');
          return;
        }
        const count = await moderationEngine.incrementStrike(ctx.tenantId, ctx.group, target, cleanJidDigits(target));
        const max = ctx.group.config.maxStrikesBeforeKick || 3;
        if (count >= max) {
          await moderationEngine.kickMemberSafely(ctx.sock, ctx.group.groupJid, target);
          await reply(`[DESATIVADO] Membro atingiu *${count}/${max}* advertências e foi removido!`);
        } else {
          await reply(`[AVISO] Advertência aplicada: *${count}/${max}*`, [target]);
        }
        await notifyStaffMovement({
          tenantId: ctx.tenantId,
          instanceId: ctx.instanceId,
          sock: ctx.sock,
          group: ctx.group,
          globalAdminGroupJid: ctx.globalAdminGroupJid,
          category: 'admin_action',
          actionTitle: count >= max ? 'Advertência Máxima — Membro Removido' : 'Advertência Aplicada via Comando',
          actorName: ctx.senderName,
          actorJid: ctx.senderJid,
          targetJid: target,
          details: `Total de advertências: ${count}/${max}${count >= max ? ' (removido automaticamente)' : ''}.`,
        }).catch(() => {});
        return;
      }

      case 'unwarn': {
        const target = this.extractTargetJid(ctx, args);
        if (!target) {
          await reply('Marque ou responda o membro.');
          return;
        }
        const clearAll =
          ['limparfaltas', 'zerarfaltas', 'perdoartudo', 'zeraradvertencias'].includes(typedCmd) ||
          args.some((a) => ['tudo', 'all', 'zerar', 'limpar'].includes(a.toLowerCase()));
        if (clearAll) {
          await groupsRepository.zeroMemberWarns(ctx.tenantId, ctx.group.groupJid, target);
          await reply('[OK] Todas as advertências do membro foram zeradas.');
        } else {
          await groupsRepository.decrementMemberWarns(ctx.tenantId, ctx.group.groupJid, target);
          await reply('[OK] 1 advertência removida do membro.');
        }
        return;
      }

      case 'warns': {
        const target = this.extractTargetJid(ctx, args) || ctx.senderJid;
        const count = await groupsRepository.getMemberWarnsCount(ctx.tenantId, ctx.group.groupJid, target);
        await reply(`[INFO] Advertências registradas: *${count}/${ctx.group.config.maxStrikesBeforeKick || 3}*`);
        return;
      }

      case 'aprovar':
      case 'isentar': {
        const revArg = args.find((a) => /^REV-[A-Z0-9]+$/i.test(a.trim()));
        if (revArg && cmd === 'aprovar') {
          const resolvedTicket = await universalHashService.resolveReviewTicket({
            codeOrId: revArg.toUpperCase(),
            tenantId: ctx.tenantId,
            decision: 'APPROVED',
            decidedBy: ctx.senderName,
            decidedVia: 'whatsapp_cmd',
            notes: `Aprovado via comando ${matched.prefix}${matched.triggerName}`,
          });
          await reply(
            `[OK] Ticket *${resolvedTicket.ticket_code}* marcado como *APROVADO* no Banco Universal. O mesmo conteúdo será liberado automaticamente sem custo de tokens para todos.`
          );
          return;
        }

        const target = this.extractTargetJid(ctx, args);
        if (!target) {
          await reply('Marque o membro, responda a mensagem dele ou informe o código `REV-XXXX`.');
          return;
        }
        const status = cmd === 'isentar' ? 'EXEMPT' : 'APPROVED';
        await groupsRepository.setMemberPresentationStatus(
          ctx.tenantId,
          ctx.group.groupJid,
          target,
          status,
          ctx.senderName
        );
        await reply(`[OK] Apresentação marcada como *${status === 'EXEMPT' ? 'ISENTA' : 'APROVADA'}* com sucesso!`);
        return;
      }

      case 'bloquear': {
        const revArg = args.find((a) => /^REV-[A-Z0-9]+$/i.test(a.trim()));
        if (!revArg) {
          await reply('Informe o código do ticket de revisão: `!bloquear REV-XXXX [ban]`');
          return;
        }
        const shouldKick = args.some((a) => ['ban', 'expulsar', 'kick'].includes(a.toLowerCase()));
        const resolvedTicket = await universalHashService.resolveReviewTicket({
          codeOrId: revArg.toUpperCase(),
          tenantId: ctx.tenantId,
          decision: shouldKick ? 'BLOCKED_AND_KICKED' : 'BLOCKED_MEDIA',
          decidedBy: ctx.senderName,
          decidedVia: 'whatsapp_cmd',
          notes: `Bloqueado via comando WhatsApp (${shouldKick ? 'com expulsão' : 'somente mídia'})`,
        });

        if (resolvedTicket.message_key_json && resolvedTicket.group_jid) {
          try {
            const msgKey = JSON.parse(resolvedTicket.message_key_json);
            await ctx.sock.sendMessage(resolvedTicket.group_jid, { delete: msgKey }).catch(() => {});
          } catch {}
        }
        if (shouldKick && resolvedTicket.group_jid && resolvedTicket.sender_jid) {
          await moderationEngine.kickMemberSafely(ctx.sock, resolvedTicket.group_jid, resolvedTicket.sender_jid);
        }

        await reply(
          `[BLOQUEADO] Ticket *${resolvedTicket.ticket_code}* marcado como *PROIBIDO* no Banco Universal!${shouldKick ? ' Autor removido e incluído na Lista Negra Universal.' : ' Qualquer reenvio desta mídia será bloqueado em 0ms sem gastar tokens.'}`
        );
        return;
      }

      case 'pendentes': {
        const rows = await groupsRepository.listPendingMemberDeadlines(ctx.tenantId, ctx.group.groupJid, 25);
        if (!rows.length) {
          await reply('[OK] Nenhuma apresentação pendente neste grupo no momento!');
          return;
        }
        const list = rows
          .map((r, idx) => {
            const minsLeft = r.deadline_at ? Math.max(0, Math.round((new Date(r.deadline_at).getTime() - Date.now()) / 60000)) : 0;
            return `${idx + 1}. ${r.member_name || r.member_phone || cleanJidDigits(r.member_jid)} — resta ${formatMinutesHuman(minsLeft)}`;
          })
          .join('\n');
        await reply(`[PRAZO] *Apresentações Pendentes (${rows.length}):*\n\n${list}`);
        return;
      }

      case 'promover':
      case 'rebaixar': {
        const target = this.extractTargetJid(ctx, args);
        if (!target) {
          await reply('Marque o membro para alterar o cargo.');
          return;
        }
        await ctx.sock.groupParticipantsUpdate(ctx.group.groupJid, [target], cmd === 'promover' ? 'promote' : 'demote');
        await reply(cmd === 'promover' ? '[ADMIN] Membro promovido a administrador.' : '[REBAIXADO] Privilégios de administrador removidos.');
        return;
      }

      case 'ia': {
        const raw = (args[0] || '').toLowerCase();
        const isDirectTestCmd = ['testaria', 'testia', 'diagnosticoia'].includes(typedCmd);
        const isSubTest = ['testar', 'teste', 'ping', 'diagnostico', 'status'].includes(raw);

        if (isDirectTestCmd || isSubTest) {
          const question = isDirectTestCmd
            ? argsJoined || 'Olá! Faça uma apresentação rápida em 1 frase confirmando que você está online neste grupo.'
            : args.slice(1).join(' ').trim() ||
              'Olá! Faça uma apresentação rápida em 1 frase confirmando que você está online neste grupo.';
          const t0 = Date.now();
          const res = await fridayEngine.processConversation({
            tenantId: ctx.tenantId,
            instanceId: ctx.instanceId,
            group: ctx.group,
            groupJid: ctx.group.groupJid,
            senderJid: ctx.senderJid,
            senderName: ctx.senderName,
            messageText: question,
            senderRole: ctx.isOwner ? 'OWNER' : 'ADMIN',
          });
          const elapsed = res.latencyMs || Math.max(1, Date.now() - t0);
          if (res.replyText) {
            const metaTag = res.usedFallbackBrain
              ? `Cérebro Interno NexusMind · ${elapsed}ms`
              : `${res.providerUsed || 'ia'}/${res.modelUsed || 'auto'} · ${elapsed}ms`;
            await reply(
              `${res.replyText}\n\n_✅ Diagnóstico IA: ${metaTag} | IA no grupo: ${ctx.group.config.aiEnabled ? 'LIGADA' : 'DESLIGADA'}_`
            );
          } else {
            await reply(
              `⚠️ A IA não retornou resposta (${elapsed}ms). Abra *03 · IA → 03.5 · Chaves API* no painel e clique em *Executar Raio-X Completo* ou *Auto-Corrigir Fila*.`
            );
          }
          return;
        }

        const turnOn = ['ligar', 'ativar', 'sim', 'on'].includes(raw);
        const turnOff = ['desligar', 'desativar', 'nao', 'não', 'off'].includes(raw);
        if (!turnOn && !turnOff) {
          await reply('Use `!ia ligar`, `!ia desligar` ou `!testaria [pergunta]` para testar a IA ao vivo.');
          return;
        }
        ctx.group.config.aiEnabled = turnOn;
        await this.saveConfig(ctx);
        await reply(`[IA] Inteligência Artificial neste grupo: *${turnOn ? 'ATIVADA' : 'DESATIVADA'}*.`);
        return;
      }

      case 'noturno': {
        const raw = (args[0] || '').toLowerCase();
        const turnOn = ['ligar', 'ativar', 'sim', 'on'].includes(raw);
        const turnOff = ['desligar', 'desativar', 'nao', 'não', 'off'].includes(raw);
        if (!turnOn && !turnOff) {
          await reply('Use `!noturno ligar [23:00] [07:00]` ou `!noturno desligar`.');
          return;
        }
        ctx.group.config.nightModeEnabled = turnOn;
        if (args[1] && /^\d{2}:\d{2}$/.test(args[1])) ctx.group.config.nightCloseTime = args[1];
        if (args[2] && /^\d{2}:\d{2}$/.test(args[2])) ctx.group.config.nightOpenTime = args[2];
        await this.saveConfig(ctx);
        await reply(
          `[MODO NOTURNO] Modo Noturno *${turnOn ? 'ATIVADO' : 'DESATIVADO'}* (${ctx.group.config.nightCloseTime} → ${ctx.group.config.nightOpenTime}).`
        );
        return;
      }

      case 'apresentacao': {
        const raw = (args[0] || '').toLowerCase();
        const turnOn = ['ligar', 'ativar', 'sim', 'on'].includes(raw);
        const turnOff = ['desligar', 'desativar', 'nao', 'não', 'off'].includes(raw);
        if (!turnOn && !turnOff) {
          await reply('Use `!apresentacao ligar [minutos]` ou `!apresentacao desligar`.');
          return;
        }
        ctx.group.config.presentationEnabled = turnOn;
        if (args[1] && !isNaN(Number(args[1]))) {
          ctx.group.config.presentationMinutes = Math.max(5, Number(args[1]));
        }
        await this.saveConfig(ctx);
        await reply(
          `[APRESENTACAO] Apresentação obrigatória *${turnOn ? 'ATIVADA' : 'DESATIVADA'}* (Prazo: ${formatMinutesHuman(ctx.group.config.presentationMinutes)}).`
        );
        return;
      }

      case 'antilink': {
        const mode = (args[0] || '').toLowerCase();
        const map: Record<string, any> = {
          desligado: 'off',
          off: 'off',
          grupos: 'whatsapp_groups_only',
          liberados: 'whitelist_only',
          whitelist: 'whitelist_only',
          tudo: 'block_all',
        };
        if (!map[mode]) {
          await reply('Opções: `!antilink desligado`, `!antilink grupos`, `!antilink liberados`, `!antilink tudo`');
          return;
        }
        ctx.group.config.antiLinkMode = map[mode];
        await this.saveConfig(ctx);
        await reply(`[ANTI-LINK] Anti-Link atualizado para: *${mode}*.`);
        return;
      }

      case 'internacional': {
        const raw = (args[0] || '').toLowerCase();
        const turnOn = ['ligar', 'ativar', 'sim', 'on'].includes(raw);
        const turnOff = ['desligar', 'desativar', 'nao', 'não', 'off'].includes(raw);
        if (!turnOn && !turnOff) {
          await reply('Use `!internacional ligar` ou `!internacional desligar`.');
          return;
        }
        ctx.group.config.blockInternationalNumbers = turnOn;
        await this.saveConfig(ctx);
        await reply(`[DDI] Bloqueio de números internacionais (não +55): *${turnOn ? 'ATIVADO' : 'DESATIVADO'}*.`);
        return;
      }

      case 'antiflood': {
        const raw = (args[0] || '').toLowerCase();
        const turnOn = ['ligar', 'ativar', 'sim', 'on'].includes(raw);
        const turnOff = ['desligar', 'desativar', 'nao', 'não', 'off'].includes(raw);
        if (!turnOn && !turnOff) {
          await reply('Use `!antiflood ligar` ou `!antiflood desligar`.');
          return;
        }
        ctx.group.config.antiFloodEnabled = turnOn;
        await this.saveConfig(ctx);
        await reply(`[ANTI-FLOOD] Proteção contra rajada de mensagens: *${turnOn ? 'ATIVADA' : 'DESATIVADA'}*.`);
        return;
      }

      case 'staff': {
        const msgText = args.join(' ').trim();
        if (!msgText) {
          await reply('Informe a mensagem para a administração: `!equipe Precisamos de suporte aqui`');
          return;
        }
        const ok = await notifyCommunityStaff({
          tenantId: ctx.tenantId,
          instanceId: ctx.instanceId,
          sock: ctx.sock,
          group: ctx.group,
          globalAdminGroupJid: ctx.globalAdminGroupJid,
          text: `[CHAMADO] *CHAMADO DE ADMINISTRAÇÃO*\nGrupo: *${ctx.group.name}*\nSolicitante: ${ctx.senderName}\nMensagem: ${msgText}`,
        });
        await reply(ok ? '[OK] Alerta enviado para o Grupo da Administração desta comunidade.' : '[AVISO] Nenhum Grupo de Admins vinculado a esta comunidade ainda.');
        return;
      }

      case 'apagar':
      case 'del': {
        const quotedId = ctx.msg.message?.extendedTextMessage?.contextInfo?.stanzaId;
        const quotedParticipant = ctx.msg.message?.extendedTextMessage?.contextInfo?.participant;
        if (!quotedId) {
          await reply('Responda à mensagem que deseja apagar com `!apagar`.');
          return;
        }
        await ctx.sock.sendMessage(ctx.group.groupJid, {
          delete: {
            remoteJid: ctx.group.groupJid,
            fromMe: false,
            id: quotedId,
            participant: quotedParticipant,
          },
        });
        await moderationEngine.deleteMessageSafely(ctx.sock, ctx.group.groupJid, ctx.msg);
        return;
      }

      case 'resumir': {
        const rows = await groupsRepository.listRecentMessages(ctx.tenantId, ctx.group.groupJid, 30);
        if (!rows.length) {
          await reply('[INFO] Ainda não há mensagens suficientes registradas neste grupo para resumir.');
          return;
        }
        const convo = rows
          .reverse()
          .map((r) => `${r.sender_name || 'Membro'}: ${String(r.message_text || '').slice(0, 220)}`)
          .join('\n');
        const cacheFingerprint = `${ctx.group.groupJid}:${rows.length}:${convo.slice(-180)}`;
        try {
          const summary = await fridayEngine.runCustomPrompt({
            tenantId: ctx.tenantId,
            prompt: `Resuma em tópicos objetivos e curtos os principais assuntos discutidos recentemente no grupo "${ctx.group.name}":\n\n${convo}`,
            systemInstruction:
              'Você é um assistente de comunidade no WhatsApp. Escreva em Português do Brasil, claro, objetivo e sem emojis.',
            cacheKey: `resumo:${cacheFingerprint}`,
            cacheTtlSeconds: 600,
          });
          await reply(`[RESUMO] *Resumo recente — ${ctx.group.name}*\n\n${summary || 'Não foi possível resumir agora.'}`);
        } catch (err: any) {
          const fallbackPreview = rows
            .slice(-5)
            .map((r) => `• *${r.sender_name || 'Membro'}*: ${String(r.message_text || '').slice(0, 120)}`)
            .join('\n');
          await reply(
            `[RESUMO RÁPIDO — ${ctx.group.name}]\nAs rotas externas de IA estão temporariamente indisponíveis (${String(err?.message || 'erro').slice(0, 90)}). Últimas interações:\n\n${fallbackPreview}`
          );
        }
        return;
      }

      case 'todos': {
        const meta = await ctx.sock.groupMetadata(ctx.group.groupJid).catch(() => null);
        const participants: any[] = meta?.participants || [];
        const mentions = participants.map((p) => p.id).filter(Boolean);
        const customText = argsJoined || 'Atenção pessoal, recado importante da administração!';
        const tags = mentions.map((j) => `@${cleanJidDigits(j)}`).join(' ');
        await reply(`[AVISO] *${customText}*\n\n${tags}`, mentions);
        return;
      }

      case 'perguntar': {
        if (!argsJoined) {
          await reply('Escreva sua pergunta após o comando: `!perguntar Qual é o tema deste grupo?`');
          return;
        }
        try {
          const aiReply = await fridayEngine.runCustomPrompt({
            tenantId: ctx.tenantId,
            prompt: `Grupo: ${ctx.group.name}\nPergunta de ${ctx.senderName}: ${argsJoined}`,
            systemInstruction: `Você está respondendo no grupo de WhatsApp "${ctx.group.name}". Seja claro, natural, amigável, em Português do Brasil e sem emojis.`,
            fallbackGroupContext: {
              groupJid: ctx.group.groupJid,
              groupName: ctx.group.name,
              senderJid: ctx.senderJid,
              senderName: ctx.senderName,
              isSenderAdmin: ctx.isAdmin || Boolean(ctx.isOwner),
              messageText: argsJoined,
            },
          });
          await reply(aiReply || 'Não consegui gerar uma resposta no momento.');
        } catch (err: any) {
          await reply(
            `⚠️ Não consegui consultar a IA agora (${String(err?.message || 'rotas indisponíveis').slice(0, 140)}). Admins: rode *!testaria* ou use *Auto-Corrigir Fila* no painel.`
          );
        }
        return;
      }

      case 'infogrupo': {
        const meta = await ctx.sock.groupMetadata(ctx.group.groupJid).catch(() => null);
        const parts: any[] = meta?.participants || [];
        const adminsCount = parts.filter((p) => p.admin === 'admin' || p.admin === 'superadmin').length;
        const total = parts.length || ctx.group.participantsCount || 0;
        await reply(
          `[INFO] *INFORMAÇÕES DO GRUPO*\n` +
            `• Nome: *${ctx.group.name}*\n` +
            `• Comunidade: ${ctx.group.communityName || 'Avulso'}\n` +
            `• Participantes: *${total}* (${adminsCount} administradores)\n` +
            `• IA Conversacional: ${ctx.group.config.aiEnabled ? 'Ativa' : 'Desativada'}\n` +
            `• Apresentação obrigatória: ${ctx.group.config.presentationEnabled ? 'Ativa' : 'Desativada'}`
        );
        return;
      }

      case 'meuperfil': {
        const targetJid = this.extractTargetJid(ctx, args) || ctx.senderJid;
        const targetLabel = targetJid === ctx.senderJid ? ctx.senderName : `@${cleanJidDigits(targetJid)}`;
        const [stats, trustScore] = await Promise.all([
          groupsRepository.getMemberProfileStats(ctx.tenantId, ctx.group.groupJid, targetJid),
          trustScoreService.getTrustScore(ctx.tenantId, ctx.group.groupJid, targetJid),
        ]);
        const trustBadge = trustScoreService.getTrustBadge(trustScore);
        const pres = stats.presentationStatus;
        const warns = stats.warnsCount;
        const msgs = stats.messageCount;

        let extraSections = '';
        if (ctx.group.config.leveling?.enabled) {
          const prof = await levelingService.getProfile(ctx.tenantId, ctx.group.groupJid, targetJid);
          extraSections +=
            `\n\n[LEVELING] *XP & Patente:*\n` +
            `• Nível: *${prof.level}* (${prof.rank.emoji} ${prof.rank.name})\n` +
            `• XP: *${prof.xp}/${prof.nextXp}* | Hoje: ${prof.dailyMessages} msgs`;
        }
        if (ctx.group.config.economy?.enabled) {
          const eco = await economyService.getOrCreateUser(
            ctx.tenantId,
            ctx.group.groupJid,
            targetJid,
            targetLabel,
            ctx.group.config.economy.maxEnergy
          );
          const role = JOB_ROLES[eco.job_role_index] || JOB_ROLES[0];
          extraSections +=
            `\n\n[ECONOMIA] *${ctx.group.config.economy.currencyName}:*\n` +
            `• Carteira: *${eco.wallet}* | Banco: *${eco.bank}*\n` +
            `• Cargo: ${role.emoji} *${role.nome}* | ELO Arena: *${eco.elo}* (${eco.wins}V/${eco.losses}D)`;
        }

        await reply(
          `[PERFIL] *Perfil em ${ctx.group.name}*\n` +
            `• Membro: *${targetLabel}*\n` +
            `• Cargo no Grupo: ${ctx.isAdmin && targetJid === ctx.senderJid ? 'Administrador' : 'Membro'}\n` +
            `• Mensagens registradas: *${msgs}*\n` +
            `• Advertências: *${warns}/${ctx.group.config.maxStrikesBeforeKick || 3}*\n` +
            `• Trust Score: *${trustScore}/100* (${trustBadge.emoji} ${trustBadge.label})\n` +
            `• Apresentação: ${pres}` +
            extraSections,
          targetJid !== ctx.senderJid ? [targetJid] : undefined
        );
        return;
      }

      case 'ranking': {
        const modeArg = (args[0] || '').toLowerCase();
        if (modeArg === 'gold' || modeArg === 'rico' || modeArg === 'economia') {
          if (!ctx.group.config.economy?.enabled) {
            await reply('[INFO] Modo Gold está desativado neste grupo (`!ativacoes gold`).');
            return;
          }
          const richRows = await economyService.getRichRanking(ctx.tenantId, ctx.group.groupJid, 10);
          if (!richRows.length) {
            await reply('[INFO] Ninguém tem saldo registrado ainda neste grupo.');
            return;
          }
          const lines = richRows.map(
            (r, i) => `${i + 1}. *${r.member_name || cleanJidDigits(r.member_jid)}* — ${r.total} ${ctx.group.config.economy.currencyName}`
          );
          await reply(`[RANKING] *Ranking de Riqueza — ${ctx.group.name}*\n\n${lines.join('\n')}`);
          return;
        }

        if (modeArg === 'xp' || modeArg === 'nivel' || modeArg === 'diario' || modeArg === 'semanal') {
          if (!ctx.group.config.leveling?.enabled) {
            await reply('[INFO] Leveling está desativado neste grupo (`!ativacoes leveling`).');
            return;
          }
          const mode = modeArg === 'diario' ? 'daily' : modeArg === 'semanal' ? 'weekly' : 'total';
          const lvlRows = await levelingService.getRanking(ctx.tenantId, ctx.group.groupJid, mode, 10);
          if (!lvlRows.length) {
            await reply('[INFO] Ainda não há dados de Leveling XP neste grupo.');
            return;
          }
          const lines = lvlRows.map((r, i) => {
            const rank = getRankForLevel(r.level);
            return `${i + 1}. ${rank.emoji} *${r.memberName}* — Nv.${r.level} (${r.messages} msgs)`;
          });
          await reply(`[RANKING] *Ranking de XP (${mode.toUpperCase()}) — ${ctx.group.name}*\n\n${lines.join('\n')}`);
          return;
        }

        const rows = await groupsRepository.listTopEngagementMembers(ctx.tenantId, ctx.group.groupJid, 10);
        if (!rows.length) {
          await reply('[INFO] Ainda não há histórico suficiente para montar o ranking deste grupo.');
          return;
        }
        const list = rows
          .map((r, i) => `${i + 1}. *${r.member_name || cleanJidDigits(r.member_jid)}* — ${Number(r.message_count || 0)} msgs`)
          .join('\n');
        await reply(
          `[RANKING] *Membros mais ativos — ${ctx.group.name}*\n\n${list}` +
            `\n\n_Dica: use \`!ranking xp\`, \`!ranking diario\`, \`!ranking semanal\` ou \`!ranking gold\`._`
        );
        return;
      }

      case 'linkgrupo': {
        if (typeof ctx.sock?.groupInviteCode !== 'function') {
          await reply('[AVISO] Recurso de link indisponível nesta conexão.');
          return;
        }
        try {
          const code = await ctx.sock.groupInviteCode(ctx.group.groupJid);
          const inviteUrl = `https://chat.whatsapp.com/${code}`;
          await persistGroupInviteLink({
            tenantId: ctx.tenantId,
            groupJid: ctx.group.groupJid,
            inviteCode: code ? String(code) : null,
            inviteUrl,
            reason: 'Sincronizado via !linkgrupo (0 tokens)',
            autoRotateHours: Number(ctx.group.config.inviteAutoRotateHours || 0),
          });
          await reply(`[LINK] *Link de convite — ${ctx.group.name}:*\n${inviteUrl}`);
        } catch {
          await reply('[AVISO] Não foi possível obter o link. Verifique se o bot é administrador do grupo.');
        }
        return;
      }

      case 'revogarlink': {
        const res = await revokeInviteLinksBatch({
          targets: [
            {
              id: ctx.group.id,
              groupJid: ctx.group.groupJid,
              name: ctx.group.name,
              assignedInstanceId: ctx.group.assignedInstanceId,
              botIsAdmin: ctx.group.botIsAdmin,
            },
          ],
          resolveSocket:
            ctx.resolveSocket || (() => ({ instanceId: ctx.instanceId, sock: ctx.sock })),
          delayMs: 0,
          tenantId: ctx.tenantId,
          reason: 'Revogação manual via !revogarlink (0 tokens)',
        });
        const item = res[0];
        if (item?.ok) {
          await reply(
            `[OK] Link anterior revogado! *Novo link oficial — ${ctx.group.name}:*\n${item.inviteUrl || '(link atualizado)'}`
          );
        } else {
          await reply(
            `[AVISO] Não foi possível revogar o link: ${item?.error || 'verifique se o bot é administrador do grupo.'}`
          );
        }
        return;
      }

      case 'resettodos': {
        const resolveSock =
          ctx.resolveSocket || (() => ({ instanceId: ctx.instanceId, sock: ctx.sock }));
        const rows = await groupsRepository.listBotAdminGroups(ctx.tenantId);

        const candidatesMap = new Map<string, BulkRevokeTarget>();
        for (const r of rows) {
          candidatesMap.set(r.group_jid, {
            id: r.id,
            groupJid: r.group_jid,
            name: r.name,
            assignedInstanceId: r.assigned_instance_id || null,
            botIsAdmin: Boolean(r.bot_is_admin),
          });
        }
        if (ctx.group.botIsAdmin && !candidatesMap.has(ctx.group.groupJid)) {
          candidatesMap.set(ctx.group.groupJid, {
            id: ctx.group.id,
            groupJid: ctx.group.groupJid,
            name: ctx.group.name,
            assignedInstanceId: ctx.group.assignedInstanceId || null,
            botIsAdmin: true,
          });
        }

        // Garante que somente grupos onde TANTO o bot QUANTO o autor sao admins sejam resetados
        const authorizedTargets: BulkRevokeTarget[] = [];
        for (const target of candidatesMap.values()) {
          if (target.groupJid === ctx.group.groupJid) {
            if (ctx.isAdmin) authorizedTargets.push(target);
            continue;
          }
          const conn = resolveSock(target.groupJid, target.assignedInstanceId);
          if (!conn?.sock) continue;
          const senderIsAdminHere = await isSenderGroupAdmin(
            ctx.tenantId,
            conn.sock,
            target.groupJid,
            ctx.senderJid
          );
          if (senderIsAdminHere) {
            authorizedTargets.push(target);
          }
        }

        if (authorizedTargets.length === 0) {
          await reply(
            '[AVISO] Nenhum grupo ou comunidade encontrado onde você e o bot sejam administradores.'
          );
          return;
        }

        const results = await revokeInviteLinksBatch({
          targets: authorizedTargets,
          resolveSocket: resolveSock,
          delayMs: authorizedTargets.length > 1 ? 100 : 0,
          tenantId: ctx.tenantId,
          reason: 'Reset em lote via !resettodos (0 tokens)',
        });

        const okCount = results.filter((r) => r.ok).length;
        const lines = results.map((r) =>
          r.ok
            ? `• *${r.name}*: ${r.inviteUrl || 'Link atualizado'}`
            : `• *${r.name}*: [FALHA] ${r.error || 'erro desconhecido'}`
        );

        await sendQueue.sendHumanizedText(
          ctx.instanceId,
          ctx.sock,
          ctx.group.groupJid,
          `[OK] *Links redefinidos em ${okCount}/${results.length} grupo(s) administrado(s):*\n\n${lines.join('\n')}`,
          { quoted: ctx.msg, simulateTyping: true, readKey: ctx.msg.key, splitLongMessages: true }
        );
        return;
      }

      case 'ping': {
        const t0 = ctx.msg.messageTimestamp ? Number(ctx.msg.messageTimestamp) * 1000 : Date.now();
        const lat = Math.max(12, Math.abs(Date.now() - t0));
        await reply(withCustomReply(`[ONLINE] Bot ativo em *${ctx.group.name}*. Tempo de resposta aproximado: ${lat}ms.`));
        return;
      }

      default: {
        await groupModulesCommandHandler.executeByKey(ctx, cmd, args, customReplyIfSet, false);
        return;
      }
    }
  }
}

export const commandRouter = new CommandRouter();
