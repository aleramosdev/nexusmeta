import type { Request, Response } from 'express';
import { ForbiddenError, NotFoundError, UnauthorizedError, ValidationError } from '../middlewares/http.middleware.js';
import { auditRepository } from '../repositories/auditRepository.js';
import { communityEngagementRepository } from '../repositories/communityEngagementRepository.js';
import { groupsRepository } from '../repositories/groupsRepository.js';
import { reportsRepository } from '../repositories/reportsRepository.js';
import { STICKER_MODEL_CATALOG } from '../services/ai/aiAvatarService.js';
import { logService } from '../services/audit/logService.js';
import {
  miniAppTokenService,
  sanitizeMiniAppTokenInput,
  type MiniAppSessionClaims,
} from '../services/security/miniAppTokenService.js';
import { botSafetyGuardService } from '../services/whatsapp/botSafetyGuardService.js';
import {
  getGroupRecord,
  mergeGroupConfig,
  persistGroupInviteLink,
  renderGroupTemplate,
  rotateGroupInviteLink,
} from '../services/whatsapp/groupHelper.js';
import { renderMiniAppErrorHtml, renderMiniAppPageHtml } from '../services/whatsapp/miniAppHtmlRenderer.js';
import { moderationEngine } from '../services/whatsapp/moderationEngine.js';
import { reportsService } from '../services/whatsapp/reportsService.js';
import { sendQueue } from '../services/whatsapp/sendQueue.js';
import { sessionManager } from '../services/whatsapp/sessionManager.js';
import { studyDebateService } from '../services/whatsapp/studyDebateService.js';
import { trustScoreService } from '../services/whatsapp/trustScoreService.js';

const ANTILINK_LABELS: Record<string, string> = {
  off: 'Desligado',
  whatsapp_groups_only: 'Só Grupos WA',
  block_all: 'Bloquear Tudo',
};

const AI_MODE_LABELS: Record<string, string> = {
  mention_or_reply: 'Menção / Resposta',
  keywords: 'Palavras-chave',
  active_debate: 'Debate Ativo',
};

function extractMiniAppClaims(req: Request): MiniAppSessionClaims {
  const headerToken = String(req.headers['x-miniapp-token'] || '').trim();
  const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  const bodyToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  const raw = sanitizeMiniAppTokenInput(headerToken || bodyToken || queryToken);
  if (!raw) {
    throw new UnauthorizedError('Token do Mini-App ausente.');
  }
  return miniAppTokenService.verifyMiniAppToken(raw);
}

function getRequestBaseUrl(req: Request): string {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const proto = forwardedProto || req.protocol || 'https';
  const host = req.get('host');
  return host ? `${proto}://${host}` : '';
}

class MiniAppController {
  public async renderMiniAppMissingTokenPage(_req: Request, res: Response): Promise<void> {
    res
      .status(400)
      .setHeader('Content-Type', 'text/html; charset=utf-8')
      .setHeader('Cache-Control', 'no-store')
      .send(
        renderMiniAppErrorHtml({
          title: 'Acesso via Link Seguro',
          message: 'O Mini-App Web precisa de um link temporário gerado especificamente para o seu grupo.',
          hint: 'No WhatsApp do grupo, envie !miniapp (ou !menuadmin → opção 7), ou abra em 1 clique pelo botão "Mini-App" no card do grupo no Painel Web NexusWA.',
        })
      );
  }

  public async renderMiniAppPage(req: Request, res: Response): Promise<void> {
    const token = sanitizeMiniAppTokenInput(req.params.token || '');
    let claims: MiniAppSessionClaims;
    try {
      claims = miniAppTokenService.verifyMiniAppToken(token);
    } catch (err: any) {
      res
        .status(401)
        .setHeader('Content-Type', 'text/html; charset=utf-8')
        .setHeader('Cache-Control', 'no-store')
        .send(
          renderMiniAppErrorHtml({
            title: 'Link do Mini-App Expirado ou Inválido',
            message:
              err?.message ||
              'Este acesso temporário não é mais válido ou expirou por segurança.',
            hint: 'Envie !miniapp ou !menuadmin no grupo do WhatsApp (ou clique em "Mini-App" no card do grupo no Painel Web) para gerar um novo link na hora.',
          })
        );
      return;
    }

    const html = renderMiniAppPageHtml(token, claims);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.send(html);
  }

  public async issueForGroup(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const groupId = String(req.body?.groupId || '').trim();
    const role: 'ADMIN' | 'MEMBER' = req.body?.role === 'MEMBER' ? 'MEMBER' : 'ADMIN';
    const expiresInSeconds = req.body?.expiresInSeconds ? Number(req.body.expiresInSeconds) : 3600;

    const row = await groupsRepository.findGroupById(tenantId, groupId);
    if (!row) {
      throw new NotFoundError('Grupo não encontrado.');
    }

    const isOwner = req.user?.role === 'SUPER_ADMIN' || req.user?.role === 'TENANT_OWNER';
    const issued = miniAppTokenService.issueMiniAppToken({
      tenantId,
      groupId: row.id,
      groupJid: row.group_jid,
      groupName: row.name,
      senderJid: `panel:${req.user?.userId || 'admin'}`,
      senderName: req.user?.username || 'Administrador',
      role,
      isOwner: role === 'ADMIN' ? isOwner : false,
      expiresInSeconds,
      baseUrlOverride: getRequestBaseUrl(req),
    });

    await logService
      .record({
        tenantId,
        category: 'group_ops',
        severity: 'info',
        groupJid: row.group_jid,
        groupName: row.name,
        actorName: req.user?.username || 'admin',
        title: `Link do Mini-App (${role}) gerado pelo Painel Web para "${row.name}"`,
        actionTaken: 'miniapp_issued_panel',
      })
      .catch(() => {});

    res.json({
      success: true,
      url: issued.url,
      token: issued.token,
      role,
      groupId: row.id,
      groupName: row.name,
      expiresInSeconds: issued.expiresInSeconds,
    });
  }

  public async getSession(req: Request, res: Response): Promise<void> {
    const claims = extractMiniAppClaims(req);
    const row = await groupsRepository.findGroupById(claims.tenantId, claims.groupId);
    if (!row) throw new NotFoundError('Grupo não encontrado.');

    let cfgRaw: any = {};
    try {
      cfgRaw = JSON.parse(row.config_json || '{}');
    } catch {}
    const config = mergeGroupConfig(cfgRaw);

    if (claims.role === 'ADMIN') {
      const [openReports, killState, pendingRows, activeMutes, logsResult, activeStudyRow] = await Promise.all([
        reportsRepository
          .listReports({ tenantId: claims.tenantId, groupJid: row.group_jid, status: 'OPEN', limit: 25 })
          .catch(() => []),
        botSafetyGuardService.getKillSwitchState(claims.tenantId).catch(() => ({ active: false })),
        groupsRepository
          .listPresentations({ tenantId: claims.tenantId, groupJid: row.group_jid })
          .catch(() => []),
        moderationEngine.listMutedUsers(claims.tenantId, row.group_jid).catch(() => []),
        auditRepository
          .queryAuditLogs({ tenantId: claims.tenantId, groupJid: row.group_jid, limit: 12 })
          .catch(() => ({ rows: [], total: 0 })),
        communityEngagementRepository
          .findActiveStudy(claims.tenantId, row.group_jid)
          .catch(() => null),
      ]);

      const pendingPresentations = (Array.isArray(pendingRows) ? pendingRows : [])
        .filter((p: any) => p.presentation_status === 'PENDING' || p.presentation_status === 'ON_HOLD')
        .slice(0, 25)
        .map((p: any) => ({
          id: p.id,
          memberJid: p.member_jid,
          memberPhone: p.member_phone || '',
          memberName: p.member_name || p.member_phone || 'Membro',
          presentationStatus: p.presentation_status,
          deadlineAt: p.deadline_at || null,
          lastPresentationText: p.last_presentation_text || p.presentation_text || '',
        }));

      const recentLogs = (Array.isArray(logsResult?.rows) ? logsResult.rows : []).map((l: any) => ({
        id: l.id,
        category: l.category,
        severity: l.severity,
        actorName: l.actor_name || 'Sistema',
        title: l.title || l.action_taken || 'Evento',
        actionTaken: l.action_taken || '',
        createdAt: l.created_at,
      }));

      res.json({
        success: true,
        role: 'ADMIN',
        isOwner: claims.isOwner,
        expiresAt: claims.exp ? new Date(claims.exp * 1000).toISOString() : null,
        globalKillSwitchActive: Boolean(killState.active),
        group: {
          id: row.id,
          groupJid: row.group_jid,
          name: row.name,
          description: row.description || '',
          participantsCount: Number(row.participants_count || 0),
          adminsCount: Number(row.admins_count || 0),
          botIsAdmin: Boolean(row.bot_is_admin),
          isLocked: Boolean(row.is_locked),
          inviteUrl: row.invite_url || null,
          groupCategory: row.group_category || config.groupCategory || 'admin_managed',
          config: {
            botEnabled: config.botEnabled,
            aiEnabled: config.aiEnabled,
            aiTriggerMode: config.aiTriggerMode || 'mention_or_reply',
            nightModeEnabled: config.nightModeEnabled,
            nightCloseTime: config.nightCloseTime || '22:00',
            nightOpenTime: config.nightOpenTime || '07:00',
            antiLinkMode: config.antiLinkMode,
            antiFloodEnabled: config.antiFloodEnabled,
            antiRaidEnabled: config.antiRaidEnabled,
            presentationEnabled: config.presentationEnabled,
            entryCaptcha: config.entryCaptcha,
            antiScam: config.antiScam,
            x9: config.x9,
            autoSticker: config.autoSticker,
            nexusMind: config.nexusMind,
            studies: config.studies,
            pdfAssistant: config.pdfAssistant,
            topicRedirect: config.topicRedirect,
            emojiGold: config.economy?.emojiGold,
            emojiGoldActive: Boolean(
              config.economy?.enabled &&
                config.economy?.modules?.emojiGold !== false &&
                config.economy?.emojiGold?.enabled !== false
            ),
          },
        },
        activeStudy: activeStudyRow
          ? { id: activeStudyRow.id, title: activeStudyRow.title, theme: activeStudyRow.theme }
          : null,
        openReports,
        pendingPresentations,
        activeMutes,
        recentLogs,
      });
      return;
    }

    const [stats, trustScore] = await Promise.all([
      groupsRepository.getMemberProfileStats(claims.tenantId, row.group_jid, claims.senderJid),
      trustScoreService.getTrustScore(claims.tenantId, row.group_jid, claims.senderJid),
    ]);
    const badge = trustScoreService.getTrustBadge(trustScore);

    res.json({
      success: true,
      role: 'MEMBER',
      expiresAt: claims.exp ? new Date(claims.exp * 1000).toISOString() : null,
      group: {
        id: row.id,
        name: row.name,
        description: row.description || '',
      },
      member: {
        name: claims.senderName,
        messageCount: stats.messageCount,
        warnsCount: stats.warnsCount,
        presentationStatus: stats.presentationStatus,
        trustScore,
        trustBadge: `${badge.emoji} ${badge.label}`,
      },
      stickerModels: STICKER_MODEL_CATALOG.map((m) => ({
        id: m.id,
        label: m.label,
        shortTag: m.shortTag,
        aliases: m.aliases,
      })),
    });
  }

  public async executeAdminAction(req: Request, res: Response): Promise<void> {
    const claims = extractMiniAppClaims(req);
    if (claims.role !== 'ADMIN') {
      throw new ForbiddenError('Ação exclusiva para administradores do grupo.');
    }

    const row = await groupsRepository.findGroupById(claims.tenantId, claims.groupId);
    if (!row) throw new NotFoundError('Grupo não encontrado.');
    let cfgRaw: any = {};
    try {
      cfgRaw = JSON.parse(row.config_json || '{}');
    } catch {}
    const cfg = mergeGroupConfig(cfgRaw);
    const action = String(req.body?.action || '');

    let message = 'Ação executada com sucesso.';
    let extraResponse: Record<string, any> = {};

    const saveConfig = async () => {
      await groupsRepository.updateGroupConfigJson(claims.tenantId, row.id, JSON.stringify(cfg));
    };

    if (action === 'open_group' || action === 'close_group') {
      const conn = sessionManager.resolveSocketForGroup(claims.tenantId, row.group_jid, row.assigned_instance_id);
      if (!conn) throw new ValidationError('Nenhum chip conectado no momento.');
      const setting = action === 'close_group' ? 'announcement' : 'not_announcement';
      await conn.sock.groupSettingUpdate(row.group_jid, setting);
      await groupsRepository.updateGroupLockState(
        row.id,
        action === 'close_group' ? 'closed' : 'open',
        action === 'close_group'
      );
      message = action === 'close_group' ? 'Grupo fechado apenas para admins.' : 'Grupo aberto para todos os membros.';
    } else if (action === 'toggle_bot') {
      cfg.botEnabled = req.body?.value !== undefined ? Boolean(req.body.value) : !cfg.botEnabled;
      await saveConfig();
      message = cfg.botEnabled ? 'Bot ativado neste grupo.' : 'Bot pausado neste grupo.';
    } else if (action === 'toggle_ai') {
      cfg.aiEnabled = req.body?.value !== undefined ? Boolean(req.body.value) : !cfg.aiEnabled;
      await saveConfig();
      message = `Inteligência Artificial ${cfg.aiEnabled ? 'ativada' : 'desativada'} neste grupo.`;
    } else if (action === 'set_ai_mode') {
      const nextMode = String(req.body?.mode || '').trim();
      if (!['mention_or_reply', 'keywords', 'active_debate'].includes(nextMode)) {
        throw new ValidationError('Modo de gatilho de IA inválido.');
      }
      cfg.aiTriggerMode = nextMode as typeof cfg.aiTriggerMode;
      if (!cfg.aiEnabled) cfg.aiEnabled = true;
      await saveConfig();
      message = `Modo da IA definido para: ${AI_MODE_LABELS[nextMode] || nextMode}.`;
    } else if (action === 'toggle_night') {
      cfg.nightModeEnabled = req.body?.value !== undefined ? Boolean(req.body.value) : !cfg.nightModeEnabled;
      await saveConfig();
      message = `Modo Noturno ${cfg.nightModeEnabled ? 'ativado' : 'desativado'} (${cfg.nightCloseTime} → ${cfg.nightOpenTime}).`;
    } else if (action === 'cycle_antilink') {
      const seq: Array<typeof cfg.antiLinkMode> = ['off', 'whatsapp_groups_only', 'block_all'];
      cfg.antiLinkMode = seq[(seq.indexOf(cfg.antiLinkMode) + 1) % seq.length];
      await saveConfig();
      message = `Anti-Link alterado para: ${ANTILINK_LABELS[cfg.antiLinkMode] || cfg.antiLinkMode}.`;
    } else if (action === 'set_antilink') {
      const nextMode = String(req.body?.mode || '').trim();
      if (!['off', 'whatsapp_groups_only', 'block_all'].includes(nextMode)) {
        throw new ValidationError('Modo de Anti-Link inválido.');
      }
      cfg.antiLinkMode = nextMode as typeof cfg.antiLinkMode;
      await saveConfig();
      message = `Anti-Link definido para: ${ANTILINK_LABELS[nextMode] || nextMode}.`;
    } else if (action === 'toggle_antiflood') {
      cfg.antiFloodEnabled = req.body?.value !== undefined ? Boolean(req.body.value) : !cfg.antiFloodEnabled;
      await saveConfig();
      message = `Anti-Flood ${cfg.antiFloodEnabled ? 'ativado' : 'desativado'}.`;
    } else if (action === 'toggle_antiraid') {
      cfg.antiRaidEnabled = req.body?.value !== undefined ? Boolean(req.body.value) : !cfg.antiRaidEnabled;
      await saveConfig();
      message = `Anti-Raid ${cfg.antiRaidEnabled ? 'ativado' : 'desativado'}.`;
    } else if (action === 'toggle_captcha') {
      cfg.entryCaptcha = {
        ...(cfg.entryCaptcha || { enabled: false, mode: 'math', timeoutSeconds: 180, actionOnFail: 'warn_only' }),
        enabled: req.body?.value !== undefined ? Boolean(req.body.value) : !cfg.entryCaptcha?.enabled,
      };
      await saveConfig();
      message = `Captcha Anti-Bot ${cfg.entryCaptcha.enabled ? 'ativado' : 'desativado'}.`;
    } else if (action === 'toggle_antiscam') {
      cfg.antiScam = {
        ...(cfg.antiScam || { enabled: false, minTrustScoreForLinks: 45, blockShorteners: true, penalty: 'delete_warn' }),
        enabled: req.body?.value !== undefined ? Boolean(req.body.value) : !cfg.antiScam?.enabled,
      };
      await saveConfig();
      message = `Anti-Scam ${cfg.antiScam.enabled ? 'ativado' : 'desativado'}.`;
    } else if (action === 'toggle_x9') {
      cfg.x9 = {
        ...(cfg.x9 || { enabled: false, notifyTarget: 'group', trackEdits: true, trackDeletes: true, trackGroupChanges: true }),
        enabled: req.body?.value !== undefined ? Boolean(req.body.value) : !cfg.x9?.enabled,
      };
      await saveConfig();
      message = `Modo X9 ${cfg.x9.enabled ? 'ativado' : 'desativado'}.`;
    } else if (action === 'toggle_presentation') {
      cfg.presentationEnabled = req.body?.value !== undefined ? Boolean(req.body.value) : !cfg.presentationEnabled;
      await saveConfig();
      message = `Apresentação obrigatória ${cfg.presentationEnabled ? 'ativada' : 'desativada'}.`;
    } else if (action === 'toggle_autosticker') {
      cfg.autoSticker = {
        ...(cfg.autoSticker || { enabled: false, allowVideo: true, packName: 'NexusWA', authorName: 'Bot', stickerCommandsEnabled: true }),
        enabled: req.body?.value !== undefined ? Boolean(req.body.value) : !cfg.autoSticker?.enabled,
      };
      await saveConfig();
      message = `Auto-Figurinha ${cfg.autoSticker.enabled ? 'ativada' : 'desativada'}.`;
    } else if (action === 'toggle_nexusmind') {
      const currentEnabled = cfg.nexusMind?.enabled !== false;
      const nextEnabled = req.body?.value !== undefined ? Boolean(req.body.value) : !currentEnabled;
      cfg.nexusMind = {
        ...(cfg.nexusMind || {
          enabled: true,
          learnFromMessages: true,
          rememberPeople: true,
          adminCrossGroupMemory: true,
          autoCaptureMoments: true,
          autoCreateMemes: true,
          organicMomentCooldownMinutes: 180,
          useInternalBrainFallback: true,
          allowAdminToolCalling: true,
        }),
        enabled: nextEnabled,
      };
      await saveConfig();
      message = `Memória Viva (NexusMind) ${nextEnabled ? 'ativada' : 'desativada'} neste grupo.`;
    } else if (action === 'toggle_studies') {
      const nextEnabled = req.body?.value !== undefined ? Boolean(req.body.value) : !cfg.studies?.enabled;
      cfg.studies = { ...cfg.studies!, enabled: nextEnabled };
      await saveConfig();
      message = `Estudos & Debates Guiados ${nextEnabled ? 'ativados' : 'desativados'} neste grupo.`;
    } else if (action === 'publish_study') {
      const conn = sessionManager.resolveSocketForGroup(claims.tenantId, row.group_jid, row.assigned_instance_id);
      if (!conn?.sock) throw new ValidationError('Nenhum chip conectado no momento.');
      const group = await getGroupRecord(claims.tenantId, row.group_jid);
      if (!group) throw new NotFoundError('Grupo não encontrado.');
      const pub = await studyDebateService.publishStudyForGroup({
        tenantId: claims.tenantId,
        instanceId: conn.instanceId,
        sock: conn.sock,
        group,
        actorName: claims.senderName,
      });
      message = `Estudo "${pub.title}" publicado no grupo!`;
    } else if (action === 'conclude_study') {
      const conn = sessionManager.resolveSocketForGroup(claims.tenantId, row.group_jid, row.assigned_instance_id);
      if (!conn?.sock) throw new ValidationError('Nenhum chip conectado no momento.');
      const group = await getGroupRecord(claims.tenantId, row.group_jid);
      if (!group) throw new NotFoundError('Grupo não encontrado.');
      const done = await studyDebateService.concludeActiveStudy({
        tenantId: claims.tenantId,
        instanceId: conn.instanceId,
        sock: conn.sock,
        group,
      });
      if (!done.concluded) throw new NotFoundError('Não há estudo ativo em andamento neste grupo.');
      message = 'Estudo encerrado e síntese final publicada no grupo!';
    } else if (action === 'toggle_emojigold') {
      const cur = Boolean(
        cfg.economy?.enabled &&
          cfg.economy?.modules?.emojiGold !== false &&
          cfg.economy?.emojiGold?.enabled !== false
      );
      const nextEnabled = req.body?.value !== undefined ? Boolean(req.body.value) : !cur;
      cfg.economy = {
        ...cfg.economy,
        enabled: nextEnabled ? true : cfg.economy.enabled,
        modules: { ...cfg.economy.modules, emojiGold: nextEnabled },
        emojiGold: { ...(cfg.economy.emojiGold || {}), enabled: nextEnabled },
      };
      await saveConfig();
      message = `Chuva Automática de Emoji Gold ${nextEnabled ? 'ativada' : 'desativada'} neste grupo.`;
    } else if (action === 'toggle_pdf_assistant') {
      const cur = cfg.pdfAssistant?.enabled !== false;
      const nextEnabled = req.body?.value !== undefined ? Boolean(req.body.value) : !cur;
      cfg.pdfAssistant = { ...cfg.pdfAssistant!, enabled: nextEnabled };
      await saveConfig();
      message = `Buscador Automático de PDFs ${nextEnabled ? 'ativado' : 'desativado'} neste grupo.`;
    } else if (action === 'toggle_topic_redirect') {
      const nextEnabled = req.body?.value !== undefined ? Boolean(req.body.value) : !cfg.topicRedirect?.enabled;
      cfg.topicRedirect = { ...cfg.topicRedirect!, enabled: nextEnabled };
      await saveConfig();
      message = `Direcionamento Educado (Guardião de Tópico) ${nextEnabled ? 'ativado' : 'desativado'}.`;
    } else if (action === 'trigger_global_panic') {
      if (!claims.isOwner) throw new ForbiddenError('Apenas o Dono pode acionar o Pânico Geral.');
      const nextActive = Boolean(req.body?.value);
      await botSafetyGuardService.setGlobalKillSwitch({
        tenantId: claims.tenantId,
        active: nextActive,
        actorName: claims.senderName,
        reason: req.body?.reason || 'Acionado via Mini-App Web Admin',
        channel: 'whatsapp',
      });
      message = nextActive ? 'Kill Switch Global ATIVADO!' : 'Kill Switch Global DESATIVADO!';
    } else if (action === 'resolve_report' || action === 'dismiss_report') {
      const code = String(req.body?.reportCode || '').trim();
      if (!code) throw new ValidationError('Informe o código do ticket.');
      const nextStatus = action === 'dismiss_report' ? 'DISMISSED' : 'RESOLVED';
      const resolved = await reportsService.resolveReport({
        tenantId: claims.tenantId,
        codeOrId: code,
        status: nextStatus,
        resolvedBy: claims.senderName,
      });
      if (!resolved) throw new NotFoundError('Denúncia não encontrada.');
      message =
        nextStatus === 'DISMISSED'
          ? `Denúncia ${resolved.ticketCode} descartada.`
          : `Denúncia ${resolved.ticketCode} marcada como resolvida.`;
    } else if (action === 'approve_presentation') {
      const memberId = String(req.body?.memberId || '').trim();
      if (!memberId) throw new ValidationError('Informe o membro a aprovar.');
      const member = await groupsRepository.findMemberById(memberId, claims.tenantId);
      if (!member || member.group_jid !== row.group_jid) {
        throw new NotFoundError('Apresentação não encontrada neste grupo.');
      }
      await groupsRepository.approvePresentation(member.id, `Mini-App (${claims.senderName})`, claims.senderJid);
      const group = await getGroupRecord(claims.tenantId, row.group_jid).catch(() => null);
      const resolved = sessionManager.resolveSocketForGroup(claims.tenantId, row.group_jid, row.assigned_instance_id);
      if (resolved && group) {
        const mentionTag = `@${String(member.member_jid || '').split('@')[0].split(':')[0]}`;
        const txt = renderGroupTemplate(group.config.templates.presentationApproved, {
          mentionTag,
          name: member.member_name || 'Membro',
          groupName: group.name,
          communityName: group.communityName || group.name,
        });
        if (txt.trim()) {
          await sendQueue
            .sendHumanizedText(resolved.instanceId, resolved.sock, row.group_jid, txt, {
              mentions: [member.member_jid],
              simulateTyping: false,
            })
            .catch(() => {});
        }
      }
      message = `Apresentação de ${member.member_name || member.member_phone || 'membro'} aprovada!`;
    } else if (action === 'exempt_presentation') {
      const memberId = String(req.body?.memberId || '').trim();
      if (!memberId) throw new ValidationError('Informe o membro a isentar.');
      const member = await groupsRepository.findMemberById(memberId, claims.tenantId);
      if (!member || member.group_jid !== row.group_jid) {
        throw new NotFoundError('Registro de membro não encontrado neste grupo.');
      }
      await groupsRepository.exemptPresentation(member.id, `Isento via Mini-App (${claims.senderName})`);
      message = `${member.member_name || member.member_phone || 'Membro'} foi isento de apresentação.`;
    } else if (action === 'extend_presentation') {
      const memberId = String(req.body?.memberId || '').trim();
      const extraMinutes = Math.max(15, Math.min(4320, Number(req.body?.minutes || 60)));
      if (!memberId) throw new ValidationError('Informe o membro para prorrogar prazo.');
      const member = await groupsRepository.findMemberById(memberId, claims.tenantId);
      if (!member || member.group_jid !== row.group_jid) {
        throw new NotFoundError('Registro de membro não encontrado neste grupo.');
      }
      await groupsRepository.extendPresentationDeadline(member.id, member.deadline_at, extraMinutes);
      message = `Prazo de ${member.member_name || 'membro'} prorrogado em +${extraMinutes} min.`;
    } else if (action === 'unmute_member') {
      const muteId = String(req.body?.muteId || '').trim();
      const memberJid = String(req.body?.memberJid || '').trim();
      if (!muteId && !memberJid) {
        throw new ValidationError('Informe o membro mutado para desmutar.');
      }
      if (muteId) {
        await moderationEngine.unmuteById(claims.tenantId, muteId);
      } else {
        await moderationEngine.unmuteUser(claims.tenantId, row.group_jid, memberJid);
      }
      message = 'Membro desmutado com sucesso.';
    } else if (action === 'send_announcement') {
      const text = String(req.body?.text || '').trim();
      if (text.length < 2) throw new ValidationError('Digite uma mensagem de aviso válida.');
      const conn = sessionManager.resolveSocketForGroup(claims.tenantId, row.group_jid, row.assigned_instance_id);
      if (!conn) throw new ValidationError('Nenhum chip conectado no momento.');

      let mentions: string[] | undefined;
      if (req.body?.mentionAll && typeof conn.sock?.groupMetadata === 'function') {
        const meta = await conn.sock.groupMetadata(row.group_jid).catch(() => null);
        if (meta && Array.isArray(meta.participants)) {
          mentions = meta.participants.map((p: any) => p.id).filter(Boolean);
        }
      }
      await sendQueue.sendHumanizedText(conn.instanceId, conn.sock, row.group_jid, `📢 *Aviso da Administração*\n\n${text}`, {
        mentions,
        simulateTyping: false,
      });
      message = mentions?.length
        ? `Aviso enviado no grupo mencionando ${mentions.length} participantes!`
        : 'Aviso enviado imediatamente no grupo!';
    } else if (action === 'update_description') {
      const description = String(req.body?.description ?? '').trim();
      const conn = sessionManager.resolveSocketForGroup(claims.tenantId, row.group_jid, row.assigned_instance_id);
      if (conn?.sock && typeof conn.sock.groupUpdateDescription === 'function' && row.bot_is_admin) {
        await conn.sock.groupUpdateDescription(row.group_jid, description);
      }
      await groupsRepository.updateGroupDescription(row.id, description);
      message =
        conn && row.bot_is_admin
          ? 'Descrição atualizada no WhatsApp e salva no sistema!'
          : 'Descrição salva no sistema (promova o bot a admin com chip online para sincronizar no WhatsApp).';
    } else if (action === 'get_invite_link') {
      if (!row.bot_is_admin) throw new ValidationError('O bot precisa ser administrador do grupo para consultar o link.');
      const conn = sessionManager.resolveSocketForGroup(claims.tenantId, row.group_jid, row.assigned_instance_id);
      if (!conn?.sock || typeof conn.sock.groupInviteCode !== 'function') {
        throw new ValidationError('Nenhum chip conectado no momento.');
      }
      const code = await conn.sock.groupInviteCode(row.group_jid);
      const inviteUrl = code ? `https://chat.whatsapp.com/${code}` : null;
      if (inviteUrl) {
        await persistGroupInviteLink({
          tenantId: claims.tenantId,
          groupJid: row.group_jid,
          inviteCode: String(code),
          inviteUrl,
          reason: `Consultado via Mini-App (${claims.senderName})`,
        });
      }
      extraResponse = { inviteUrl };
      message = inviteUrl ? 'Link oficial do grupo carregado!' : 'Não foi possível obter o link de convite.';
    } else if (action === 'rotate_invite_link') {
      if (!row.bot_is_admin) throw new ValidationError('O bot precisa ser administrador do grupo para redefinir o link.');
      const conn = sessionManager.resolveSocketForGroup(claims.tenantId, row.group_jid, row.assigned_instance_id);
      if (!conn) throw new ValidationError('Nenhum chip conectado no momento.');
      const rotated = await rotateGroupInviteLink({
        tenantId: claims.tenantId,
        instanceId: conn.instanceId,
        sock: conn.sock,
        groupJid: row.group_jid,
        groupName: row.name,
        reason: `Redefinido via Mini-App Admin (${claims.senderName})`,
        notifyStaff: false,
      });
      if (!rotated.ok) {
        throw new ValidationError(rotated.error || 'Falha ao gerar novo link de convite.');
      }
      extraResponse = { inviteUrl: rotated.inviteUrl };
      message = 'Novo link gerado! O convite anterior foi invalidado.';
    }

    await logService
      .record({
        tenantId: claims.tenantId,
        category: 'group_ops',
        severity: 'action',
        groupJid: row.group_jid,
        groupName: row.name,
        actorJid: claims.senderJid,
        actorName: claims.senderName,
        title: `Mini-App Admin executou "${action}" em "${row.name}"`,
        actionTaken: `miniapp_${action}`,
      })
      .catch(() => {});

    res.json({ success: true, message, ...extraResponse });
  }

  public async executeMemberAction(req: Request, res: Response): Promise<void> {
    const claims = extractMiniAppClaims(req);
    const row = await groupsRepository.findGroupById(claims.tenantId, claims.groupId);
    if (!row) throw new NotFoundError('Grupo não encontrado.');

    if (req.body?.action === 'submit_report') {
      const report = await reportsRepository.createReport({
        tenantId: claims.tenantId,
        groupJid: row.group_jid,
        groupName: row.name,
        reporterJid: claims.senderJid,
        reporterName: claims.senderName,
        reason: String(req.body.reason || '').trim(),
      });
      res.json({
        success: true,
        ticketCode: report.ticketCode,
        message: `Denúncia registrada (${report.ticketCode}) e enviada à equipe do grupo.`,
      });
      return;
    }

    throw new ValidationError('Ação de membro não suportada.');
  }
}

export const miniAppController = new MiniAppController();
