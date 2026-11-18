import type { Request, Response } from 'express';
import { z } from 'zod';
import { NotFoundError, ValidationError } from '../middlewares/http.middleware.js';
import { groupsRepository } from '../repositories/groupsRepository.js';
import { logService } from '../services/audit/logService.js';
import { tenantService } from '../services/tenantService.js';
import { getGroupRecord, notifyCommunityStaff, renderGroupTemplate } from '../services/whatsapp/groupHelper.js';
import { sendQueue } from '../services/whatsapp/sendQueue.js';
import { sessionManager } from '../services/whatsapp/sessionManager.js';

export const extendPresentationBodySchema = z.object({
  minutes: z.coerce.number().optional().default(60),
});

export const rejectPresentationBodySchema = z.object({
  reason: z.string().max(400).optional(),
  kickMember: z.boolean().optional().default(false),
  sendGroupNotice: z.boolean().optional().default(true),
});

export const holdPresentationBodySchema = z.object({
  reason: z.string().max(300).optional(),
  holdHours: z.coerce.number().min(0).max(720).nullable().optional(),
});

export const forwardPresentationAdminsSchema = z.object({
  note: z.string().max(500).optional(),
});

class PresentationsController {
  public async list(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const status = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';
    const groupJid = typeof req.query.groupJid === 'string' ? req.query.groupJid.trim() : '';
    const communityId = typeof req.query.communityId === 'string' ? req.query.communityId.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const rows = await groupsRepository.listPresentations({
      tenantId,
      status: status || undefined,
      groupJid: groupJid || undefined,
      communityId: communityId || undefined,
      search: search || undefined,
    });
    res.json({
      success: true,
      members: rows.map((r) => ({
        id: r.id,
        tenantId: r.tenant_id,
        communityId: r.community_id,
        communityName: r.community_name || null,
        groupJid: r.group_jid,
        groupName: r.group_name || r.group_jid,
        memberJid: r.member_jid,
        memberPhone: r.member_phone,
        memberName: r.member_name || r.member_phone || 'Membro',
        presentationStatus: r.presentation_status,
        joinedAt: r.joined_at,
        deadlineAt: r.deadline_at,
        pvWarningSentAt: r.pv_warning_sent_at,
        midwayReminderSentAt: r.midway_reminder_sent_at,
        approvedAt: r.approved_at,
        approvedBy: r.approved_by,
        presentationText: r.presentation_text,
        lastPresentationText: r.last_presentation_text || r.presentation_text || null,
        holdReason: r.hold_reason || null,
        holdUntil: r.hold_until || null,
        forwardedToAdminsAt: r.forwarded_to_admins_at || null,
        reviewNote: r.review_note || null,
        reviewedByUserId: r.reviewed_by_user_id || null,
        reviewedAt: r.reviewed_at || null,
        warnsCount: Number(r.warns_count || 0),
      })),
    });
  }

  public async approve(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const m = await groupsRepository.findMemberById(req.params.id, tenantId);
    if (!m) {
      throw new NotFoundError('Registro de membro não encontrado.');
    }

    await groupsRepository.approvePresentation(m.id, `Painel (${req.user!.username})`, req.user!.userId);

    const group = await getGroupRecord(tenantId, m.group_jid);
    const resolved = sessionManager.resolveSocketForGroup(tenantId, m.group_jid, group?.assignedInstanceId);
    if (resolved && group) {
      const mentionTag = `@${m.member_jid.split('@')[0].split(':')[0]}`;
      const txt = renderGroupTemplate(group.config.templates.presentationApproved, {
        mentionTag,
        name: m.member_name || 'Membro',
        groupName: group.name,
        communityName: group.communityName || group.name,
      });
      if (txt.trim()) {
        await sendQueue
          .sendHumanizedText(resolved.instanceId, resolved.sock, m.group_jid, txt, {
            mentions: [m.member_jid],
            simulateTyping: false,
          })
          .catch(() => {});
      }
    }

    await logService.record({
      tenantId,
      category: 'presentation',
      severity: 'action',
      groupJid: m.group_jid,
      groupName: group?.name || m.group_jid,
      actorName: req.user!.username,
      targetJid: m.member_jid,
      targetName: m.member_name,
      title: `Apresentação aprovada manualmente via Painel: ${m.member_name || m.member_jid}`,
      actionTaken: 'presentation_approved_panel',
    });

    res.json({ success: true });
  }

  public async exempt(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const m = await groupsRepository.findMemberById(req.params.id, tenantId);
    if (!m) {
      throw new NotFoundError('Registro não encontrado.');
    }

    await groupsRepository.exemptPresentation(m.id, `Isento por ${req.user!.username}`);

    await logService.record({
      tenantId,
      category: 'presentation',
      severity: 'info',
      groupJid: m.group_jid,
      actorName: req.user!.username,
      targetJid: m.member_jid,
      targetName: m.member_name,
      title: `Membro isento de apresentação: ${m.member_name || m.member_jid}`,
      actionTaken: 'presentation_exempt_panel',
    });

    res.json({ success: true });
  }

  public async extend(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const body = req.body as z.infer<typeof extendPresentationBodySchema>;
    const extraMinutes = Math.max(15, Math.min(4320, Number(body.minutes || 60)));

    const m = await groupsRepository.findMemberById(req.params.id, tenantId);
    if (!m) {
      throw new NotFoundError('Registro não encontrado.');
    }

    await groupsRepository.extendPresentationDeadline(m.id, m.deadline_at, extraMinutes);

    await logService.record({
      tenantId,
      category: 'presentation',
      severity: 'info',
      groupJid: m.group_jid,
      actorName: req.user!.username,
      targetJid: m.member_jid,
      targetName: m.member_name,
      title: `Prazo de apresentação prorrogado em +${extraMinutes} min para ${m.member_name || m.member_jid}`,
      actionTaken: 'presentation_extended',
      details: { extraMinutes },
    });

    res.json({ success: true });
  }

  public async kick(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const m = await groupsRepository.findMemberById(req.params.id, tenantId);
    if (!m) {
      throw new NotFoundError('Registro não encontrado.');
    }
    const group = await getGroupRecord(tenantId, m.group_jid);
    const resolved = sessionManager.resolveSocketForGroup(tenantId, m.group_jid, group?.assignedInstanceId);

    if (!resolved) {
      throw new ValidationError('Nenhum chip WhatsApp conectado para remover o usuário.');
    }

    await resolved.sock.groupParticipantsUpdate(m.group_jid, [m.member_jid], 'remove');
    await groupsRepository.markPresentationRemoved(m.id);

    await logService.record({
      tenantId,
      instanceId: resolved.instanceId,
      category: 'presentation',
      severity: 'action',
      groupJid: m.group_jid,
      groupName: group?.name || m.group_jid,
      actorName: req.user!.username,
      targetJid: m.member_jid,
      targetName: m.member_name,
      title: `Membro removido manualmente por falta de apresentação: ${m.member_name || m.member_jid}`,
      actionTaken: 'presentation_kicked_panel',
    });

    res.json({ success: true });
  }

  public async reject(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const body = (req.body || {}) as z.infer<typeof rejectPresentationBodySchema>;
    const kickMember = Boolean(body.kickMember);
    const sendGroupNotice = body.sendGroupNotice !== false;
    const reason = body.reason ? String(body.reason).trim() : '';

    const m = await groupsRepository.findMemberById(req.params.id, tenantId);
    if (!m) {
      throw new NotFoundError('Registro de membro não encontrado.');
    }
    const nextStatus = kickMember ? 'EXPIRED_REMOVED' : 'REJECTED';

    await groupsRepository.rejectPresentation({
      memberId: m.id,
      nextStatus,
      reason: reason || null,
      reviewedByUserId: req.user!.userId,
    });

    const group = await getGroupRecord(tenantId, m.group_jid);
    const resolved = sessionManager.resolveSocketForGroup(tenantId, m.group_jid, group?.assignedInstanceId);
    let kicked = false;

    if (resolved && kickMember) {
      try {
        await resolved.sock.groupParticipantsUpdate(m.group_jid, [m.member_jid], 'remove');
        kicked = true;
      } catch {}
    } else if (resolved && sendGroupNotice) {
      const mentionTag = `@${m.member_jid.split('@')[0].split(':')[0]}`;
      const notice =
        `[APRESENTAÇÃO REVISADA] ${mentionTag}, sua apresentação anterior precisa ser complementada para liberação no grupo *${group?.name || 'Grupo'}*.` +
        (reason ? `\nObservação: ${reason}` : '\nPor favor, envie uma nova apresentação completa.');
      await sendQueue
        .sendHumanizedText(resolved.instanceId, resolved.sock, m.group_jid, notice, {
          mentions: [m.member_jid],
          simulateTyping: false,
        })
        .catch(() => {});
    }

    await logService.record({
      tenantId,
      instanceId: resolved?.instanceId || null,
      category: 'presentation',
      severity: kickMember ? 'warn' : 'action',
      groupJid: m.group_jid,
      groupName: group?.name || m.group_jid,
      actorName: req.user!.username,
      targetJid: m.member_jid,
      targetName: m.member_name,
      title: kickMember
        ? `Apresentação rejeitada e membro removido: ${m.member_name || m.member_jid}`
        : `Apresentação rejeitada (solicitado reenvio): ${m.member_name || m.member_jid}`,
      actionTaken: kickMember ? 'presentation_rejected_kicked' : 'presentation_rejected_retry',
      details: { reason, kickMember, kicked },
    });

    res.json({ success: true, status: nextStatus, kicked });
  }

  public async hold(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const body = (req.body || {}) as z.infer<typeof holdPresentationBodySchema>;
    const reason = body.reason ? String(body.reason).trim() : 'Em espera para validação manual dos admins';
    const holdHours = body.holdHours !== null && body.holdHours !== undefined ? Number(body.holdHours) : null;
    const holdUntil = holdHours && holdHours > 0 ? new Date(Date.now() + holdHours * 3600_000) : null;

    const m = await groupsRepository.findMemberById(req.params.id, tenantId);
    if (!m) {
      throw new NotFoundError('Registro não encontrado.');
    }

    await groupsRepository.holdPresentation({
      memberId: m.id,
      reason,
      holdUntil,
      reviewedByUserId: req.user!.userId,
    });

    await logService.record({
      tenantId,
      category: 'presentation',
      severity: 'info',
      groupJid: m.group_jid,
      actorName: req.user!.username,
      targetJid: m.member_jid,
      targetName: m.member_name,
      title: `Apresentação colocada em espera (ON_HOLD): ${m.member_name || m.member_jid}`,
      actionTaken: 'presentation_on_hold',
      details: { reason, holdHours, holdUntil },
    });

    res.json({ success: true, status: 'ON_HOLD', holdReason: reason, holdUntil });
  }

  public async forwardToAdmins(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const body = (req.body || {}) as z.infer<typeof forwardPresentationAdminsSchema>;
    const note = body.note ? String(body.note).trim() : '';

    const m = await groupsRepository.findMemberById(req.params.id, tenantId);
    if (!m) {
      throw new NotFoundError('Registro não encontrado.');
    }

    await groupsRepository.markPresentationForwarded(m.id, note || null);

    const group = await getGroupRecord(tenantId, m.group_jid);
    const resolved = sessionManager.resolveSocketForGroup(tenantId, m.group_jid, group?.assignedInstanceId);
    const tenantData = await tenantService.getById(tenantId).catch(() => null);
    const globalAdminGroupJid = tenantData?.tenant.globalSettings.globalAdminGroupJid || null;
    const excerpt = String(m.last_presentation_text || m.presentation_text || '(nenhuma mensagem de apresentação capturada ainda)');

    let deliveredViaWhatsapp = false;
    if (resolved && group && (group.adminGroupJid || globalAdminGroupJid)) {
      await notifyCommunityStaff({
        tenantId,
        instanceId: resolved.instanceId,
        sock: resolved.sock,
        group,
        globalAdminGroupJid,
        text:
          `[APRESENTAÇÃO -> ADMINS]\n` +
          `Grupo: *${group.name}*\n` +
          `Membro: ${m.member_name || 'Sem nome'} (${m.member_phone || m.member_jid})\n` +
          `Status atual: ${m.presentation_status}\n` +
          `Texto capturado: "${excerpt.slice(0, 400)}"` +
          (note ? `\nObservação da moderação (${req.user!.username}): ${note}` : ''),
      });
      deliveredViaWhatsapp = true;
    }

    await logService.record({
      tenantId,
      instanceId: resolved?.instanceId || null,
      category: 'presentation',
      severity: 'info',
      groupJid: m.group_jid,
      groupName: group?.name || m.group_jid,
      actorName: req.user!.username,
      targetJid: m.member_jid,
      targetName: m.member_name,
      title: `Apresentação encaminhada para Administradores: ${m.member_name || m.member_jid}`,
      actionTaken: 'presentation_forwarded_admins',
      details: { deliveredViaWhatsapp, note },
    });

    res.json({ success: true, deliveredViaWhatsapp });
  }
}

export const presentationsController = new PresentationsController();
