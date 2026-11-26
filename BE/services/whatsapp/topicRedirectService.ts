import { communityEngagementRepository } from '../../repositories/communityEngagementRepository.js';
import { groupsRepository } from '../../repositories/groupsRepository.js';
import { aiRouterService } from '../ai/aiRouterService.js';
import { logService } from '../audit/logService.js';
import { botSafetyGuardService } from './botSafetyGuardService.js';
import { formatMentionTag, type GroupRecord, notifyStaffMovement } from './groupHelper.js';
import { moderationEngine } from './moderationEngine.js';
import { sendQueue } from './sendQueue.js';

interface MatchedRedirectTarget {
  topicLabel: string;
  targetGroupJid?: string | null;
  targetGroupName: string;
  targetInviteUrl?: string | null;
  customHint?: string;
}

class TopicRedirectService {
  private normalize(raw: string): string {
    return String(raw || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private async resolveTargetInviteUrl(
    tenantId: string,
    sock: any,
    targetGroupId?: string | null,
    targetGroupJid?: string | null,
    fallbackInviteUrl?: string | null
  ): Promise<string | null> {
    if (fallbackInviteUrl && /^https?:\/\//i.test(fallbackInviteUrl)) return fallbackInviteUrl;
    let resolvedJid = targetGroupJid || null;
    if (targetGroupId) {
      const row = await groupsRepository.findGroupById(tenantId, targetGroupId).catch(() => null);
      if (row?.invite_url) return String(row.invite_url);
      if (row?.group_jid && !resolvedJid) resolvedJid = String(row.group_jid);
    }
    if (resolvedJid) {
      const all = await groupsRepository.listGroups(tenantId).catch(() => []);
      const hit = all.find((g: any) => g.group_jid === resolvedJid);
      if (hit?.invite_url) return String(hit.invite_url);
      if (typeof sock?.groupInviteCode === 'function') {
        try {
          const code = await sock.groupInviteCode(resolvedJid);
          if (code && typeof code === 'string') {
            return `https://chat.whatsapp.com/${code}`;
          }
        } catch {
          // Bot pode não ser admin do grupo destino — silencioso
        }
      }
    }
    return null;
  }

  private matchesKeyword(normText: string, rawKeyword: string): boolean {
    const nk = this.normalize(rawKeyword);
    if (nk.length < 2) return false;
    if (nk.length <= 4 && !nk.includes(' ')) {
      const escaped = nk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(normText);
    }
    return normText.includes(nk);
  }

  private async detectOffTopicMatch(params: {
    tenantId: string;
    sock: any;
    group: GroupRecord;
    text: string;
  }): Promise<MatchedRedirectTarget | null> {
    const { tenantId, sock, group, text } = params;
    const cfg = group.config.topicRedirect;
    if (!cfg?.enabled) return null;

    const normText = this.normalize(text);
    const rules = Array.isArray(cfg.rules) ? cfg.rules : [];

    // Camada 0 (0 tokens): regras explícitas configuradas no grupo
    for (const rule of rules) {
      const keywords = Array.isArray(rule.keywords) ? rule.keywords : [];
      const hit = keywords.some((kw) => this.matchesKeyword(normText, kw));
      if (hit) {
        const inviteUrl = await this.resolveTargetInviteUrl(
          tenantId,
          sock,
          rule.targetGroupId,
          rule.targetGroupJid,
          rule.targetInviteUrl
        );
        return {
          topicLabel: rule.topicLabel || 'assunto de outro grupo',
          targetGroupJid: rule.targetGroupJid || null,
          targetGroupName: rule.targetGroupName || 'grupo específico',
          targetInviteUrl: inviteUrl,
          customHint: rule.customHint,
        };
      }
    }

    // Camada 1 (IA leve opcional): compara com tema permitido do grupo + grupos irmãos da comunidade
    if (cfg.useAiClassifier && text.trim().length >= 30 && cfg.allowedTopicSummary?.trim()) {
      let siblings: Array<{ id: string; group_jid: string; name: string; description?: string; invite_url?: string }> = [];
      if (group.communityId) {
        const commGroups = await groupsRepository.listCommunityGroupsFull(tenantId, group.communityId).catch(() => []);
        siblings = commGroups.filter((g: any) => g.group_jid !== group.groupJid).slice(0, 12);
      }
      if (!siblings.length && !rules.length) return null;

      const optionsText = [
        ...rules.map((r) => `- Tópico "${r.topicLabel}" -> Grupo "${r.targetGroupName}"`),
        ...siblings.map(
          (s) => `- Grupo "${s.name}" (${s.group_jid}): ${String(s.description || '').slice(0, 110)}`
        ),
      ].join('\n');

      try {
        const aiRes = await aiRouterService.executeGeneration({
          tenantId,
          prompt: [
            `Grupo atual: "${group.name}".`,
            `Tema permitido neste grupo: ${cfg.allowedTopicSummary}`,
            `Outros grupos disponíveis na comunidade:\n${optionsText}`,
            `Mensagem enviada pelo membro: "${text.slice(0, 500)}"`,
            `Responda APENAS JSON válido: {"wrongPlace":boolean,"confidence":0..1,"topicLabel":"...","targetGroupName":"..."}`,
            `Seja conservador: marque wrongPlace=true SOMENTE se a mensagem claramente pertencer a outro grupo específico (confidence >= 0.80). Conversas casuais ou cumprimentos são wrongPlace=false.`,
          ].join('\n\n'),
          requireJson: true,
          temperature: 0.15,
          maxOutputTokens: 600,
        });
        const match = String(aiRes.text || '').match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[0]);
          if (parsed?.wrongPlace === true && Number(parsed?.confidence || 0) >= 0.8 && parsed?.targetGroupName) {
            const targetName = String(parsed.targetGroupName).trim();
            const sibling = siblings.find((s) => this.normalize(s.name).includes(this.normalize(targetName)));
            const resolvedUrl = await this.resolveTargetInviteUrl(
              tenantId,
              sock,
              sibling?.id || null,
              sibling?.group_jid || null,
              sibling?.invite_url || null
            );
            return {
              topicLabel: String(parsed.topicLabel || 'tema de outro grupo').trim(),
              targetGroupJid: sibling?.group_jid || null,
              targetGroupName: sibling?.name || targetName,
              targetInviteUrl: resolvedUrl,
            };
          }
        }
      } catch {
        // Silencioso em falha de IA — nunca atrapalha o chat
      }
    }

    return null;
  }

  public async evaluateAndHandle(params: {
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
  }): Promise<{ handled: boolean; strikeApplied: boolean }> {
    const { tenantId, instanceId, sock, group, globalAdminGroupJid, msg, senderJid, senderName, text, isAdmin } = params;
    if (isAdmin) return { handled: false, strikeApplied: false };
    const cfg = group.config.topicRedirect;
    if (!cfg?.enabled) return { handled: false, strikeApplied: false };
    if (await botSafetyGuardService.isGloballyPaused(tenantId)) return { handled: false, strikeApplied: false };

    const clean = String(text || '').trim();
    if (clean.length < 12 || /^[!/\.#]/.test(clean)) return { handled: false, strikeApplied: false };

    const matched = await this.detectOffTopicMatch({ tenantId, sock, group, text: clean });
    if (!matched) return { handled: false, strikeApplied: false };

    const freeWarnings = Math.max(1, Math.min(10, Number(cfg.freeWarningsBeforeStrike ?? 2)));
    const windowHours = Math.max(1, Math.min(168, Number(cfg.persistenceWindowHours ?? 24)));
    const priorCount = await communityEngagementRepository
      .countRecentTopicWarnings(tenantId, group.groupJid, senderJid, windowHours)
      .catch(() => 0);

    const nextCount = priorCount + 1;
    const shouldStrikeNow = priorCount >= freeWarnings;
    const mentionTag = formatMentionTag(senderJid);
    const linkLine = matched.targetInviteUrl ? `\n🔗 Acesse aqui: ${matched.targetInviteUrl}` : '';

    await communityEngagementRepository
      .recordTopicRedirectIncident({
        tenantId,
        groupJid: group.groupJid,
        memberJid: senderJid,
        memberName: senderName,
        detectedTopic: matched.topicLabel,
        targetGroupJid: matched.targetGroupJid,
        targetGroupName: matched.targetGroupName,
        warningCount: nextCount,
        strikeApplied: shouldStrikeNow,
        messageExcerpt: clean.slice(0, 320),
      })
      .catch(() => {});

    // FASE 1: Orientação educada SEM strike!
    if (!shouldStrikeNow) {
      if (cfg.deleteOnFriendlyWarning) {
        await moderationEngine.deleteMessageSafely(sock, group.groupJid, msg).catch(() => {});
      }

      const remainingBeforeStrike = freeWarnings - nextCount;
      const hintExtra = matched.customHint ? `\n💡 ${matched.customHint}` : '';
      const friendlyMsg =
        remainingBeforeStrike > 0
          ? `Oi ${mentionTag}! Tudo bem? 😊\n` +
            `Vi que você mandou uma mensagem sobre *${matched.topicLabel}* por aqui, mas este grupo (*${group.name}*) é focado em outro tema${
              cfg.allowedTopicSummary ? ` (*${cfg.allowedTopicSummary.slice(0, 120)}*)` : ''
            }.\n\n` +
            `👉 O lugar certinho para isso é o grupo *${matched.targetGroupName}*!${linkLine}${hintExtra}\n\n` +
            `_Fica tranquilo(a), isso é só uma orientação amigável (sem advertência). Pode postar lá que o pessoal vai ver muito melhor!_`
          : `Oi ${mentionTag}! Passando novamente para te ajudar 🙂\n` +
            `Este assunto (*${matched.topicLabel}*) pertence ao grupo *${matched.targetGroupName}*.${linkLine}${hintExtra}\n\n` +
            `⚠️ _Essa é a última orientação amigável sem advertência nas próximas ${windowHours}h — se continuar postando fora do lugar certo aqui, o sistema passará a aplicar strike automático, combinado?_`;

      await sendQueue.sendHumanizedText(instanceId, sock, group.groupJid, friendlyMsg, {
        mentions: [senderJid],
        quoted: cfg.deleteOnFriendlyWarning ? undefined : msg,
        simulateTyping: true,
        tenantId,
      });

      await logService
        .record({
          tenantId,
          instanceId,
          category: 'moderation',
          severity: 'info',
          groupJid: group.groupJid,
          groupName: group.name,
          targetJid: senderJid,
          targetName: senderName,
          title: `Direcionamento educado (${nextCount}/${freeWarnings} sem strike) para "${matched.targetGroupName}"`,
          actionTaken: 'topic_redirect_friendly',
          details: { topic: matched.topicLabel, targetGroup: matched.targetGroupName, priorCount },
        })
        .catch(() => {});

      return { handled: true, strikeApplied: false };
    }

    // FASE 2: Persistiu após orientações educadas → aplica Strike oficial!
    const reason = `Persistiu postando conteúdo fora do tema (${matched.topicLabel}) em "${group.name}" após ${freeWarnings} orientação(ões) amigáveis. Local correto: "${matched.targetGroupName}".`;
    await moderationEngine.applyExternalViolation({
      tenantId,
      instanceId,
      sock,
      group,
      globalAdminGroupJid,
      msg,
      senderJid,
      senderName,
      text: clean,
      reason,
      penalty: cfg.strikePenaltyOnPersist || 'strike',
    });

    await notifyStaffMovement({
      tenantId,
      instanceId,
      sock,
      group,
      globalAdminGroupJid,
      category: 'moderation_delete',
      actionTitle: 'Strike por Persistência Fora do Tópico',
      actorName: 'Guardião de Tópico',
      targetName: senderName,
      targetJid: senderJid,
      details: `${senderName} persistiu (${nextCount}ª ocorrência em ${windowHours}h) postando "${matched.topicLabel}" no lugar errado após orientações amigáveis.`,
      excerpt: clean.slice(0, 200),
    }).catch(() => {});

    return { handled: true, strikeApplied: true };
  }
}

export const topicRedirectService = new TopicRedirectService();
