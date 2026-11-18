import type { Request, Response } from 'express';
import { toModerationHashDto } from '../dto/groupsInstances.dto.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../middlewares/http.middleware.js';
import { moderationRepository } from '../repositories/moderationRepository.js';
import { logService } from '../services/audit/logService.js';
import { universalHashService } from '../services/security/universalHashService.js';
import { getGroupRecord } from '../services/whatsapp/groupHelper.js';
import { moderationEngine } from '../services/whatsapp/moderationEngine.js';
import { sendQueue } from '../services/whatsapp/sendQueue.js';
import { sessionManager } from '../services/whatsapp/sessionManager.js';

class ModerationController {
  public async getStats(req: Request, res: Response): Promise<void> {
    const stats = await universalHashService.getStats(req.effectiveTenantId);
    res.json({ success: true, stats });
  }

  public async listReviews(req: Request, res: Response): Promise<void> {
    const status = String(req.query.status || 'PENDING').toUpperCase();
    const rows = await moderationRepository.listReviews(req.effectiveTenantId!, status);
    res.json({
      success: true,
      reviews: rows.map((r) => ({
        id: r.id,
        ticketCode: r.ticket_code,
        tenantId: r.tenant_id,
        instanceId: r.instance_id,
        groupJid: r.group_jid,
        groupName: r.group_name,
        senderJid: r.sender_jid,
        senderName: r.sender_name,
        senderPhone: r.sender_phone,
        mediaType: r.media_type,
        sha256Hash: r.sha256_hash,
        perceptualHash: r.perceptual_hash,
        contentExcerpt: r.content_excerpt,
        mediaPreviewB64: r.media_preview_b64,
        botReason: r.bot_reason,
        aiConfidence: Number(r.ai_confidence || 0),
        status: r.status,
        decidedBy: r.decided_by,
        decidedVia: r.decided_via,
        decisionNotes: r.decision_notes,
        decidedAt: r.decided_at,
        createdAt: r.created_at,
      })),
    });
  }

  public async decideReview(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const decision = String(req.body?.decision || '').toUpperCase();
    if (!['APPROVED', 'BLOCKED_MEDIA', 'BLOCKED_AND_KICKED', 'DISMISSED'].includes(decision)) {
      throw new ValidationError('Decisão inválida.');
    }

    const updated = await universalHashService.resolveReviewTicket({
      codeOrId: String(req.params.id),
      tenantId,
      decision: decision as any,
      decidedBy: req.user!.username,
      decidedVia: 'panel',
      notes: req.body?.notes ? String(req.body.notes) : undefined,
    });

    if (decision === 'BLOCKED_MEDIA' || decision === 'BLOCKED_AND_KICKED') {
      const group = await getGroupRecord(tenantId, updated.group_jid);
      const resolved = sessionManager.resolveSocketForGroup(
        tenantId,
        updated.group_jid,
        group?.assignedInstanceId || updated.instance_id
      );
      if (resolved) {
        if (updated.message_key_json) {
          try {
            const key = JSON.parse(updated.message_key_json);
            await resolved.sock.sendMessage(updated.group_jid, { delete: key }).catch(() => {});
          } catch {}
        }
        if (decision === 'BLOCKED_AND_KICKED' && updated.sender_jid) {
          await moderationEngine.kickMemberSafely(resolved.sock, updated.group_jid, updated.sender_jid);
          await sendQueue
            .sendHumanizedText(
              resolved.instanceId,
              resolved.sock,
              updated.group_jid,
              `[REVISÃO STAFF] Conteúdo bloqueado e usuário *${updated.sender_name || updated.sender_phone}* removido após verificação dos administradores (${updated.ticket_code}).`
            )
            .catch(() => {});
        }
      }
    }

    res.json({ success: true, ticket: updated });
  }

  public async listHashes(req: Request, res: Response): Promise<void> {
    const verdict = typeof req.query.verdict === 'string' && req.query.verdict !== 'ALL' ? req.query.verdict : undefined;
    const mediaType =
      typeof req.query.mediaType === 'string' && req.query.mediaType !== 'ALL' ? req.query.mediaType : undefined;
    const hashes = await moderationRepository.listUniversalHashes({ verdict, mediaType });
    res.json({ success: true, hashes: hashes.map(toModerationHashDto) });
  }

  public async updateHashVerdict(req: Request, res: Response): Promise<void> {
    const verdict = String(req.body?.verdict || '').toUpperCase();
    if (!['APPROVED', 'BLOCKED', 'PENDING_REVIEW'].includes(verdict)) {
      throw new ValidationError('Veredito inválido.');
    }
    const existing = await moderationRepository.findUniversalHashOwner(String(req.params.id));
    if (!existing) throw new NotFoundError('Hash não encontrado.');
    if (req.user!.role !== 'SUPER_ADMIN' && existing.source_tenant_id !== req.effectiveTenantId) {
      throw new ForbiddenError('Apenas o administrador geral ou o workspace de origem pode alterar veredito global já consolidado.');
    }
    await moderationRepository.updateUniversalHashVerdict({
      id: String(req.params.id),
      verdict,
      riskCategory: req.body?.riskCategory ? String(req.body.riskCategory) : null,
      reviewedBy: req.user!.username,
    });
    res.json({ success: true });
  }

  public async deleteHash(req: Request, res: Response): Promise<void> {
    const existing = await moderationRepository.findUniversalHashOwner(String(req.params.id));
    if (!existing) throw new NotFoundError('Hash não encontrado.');
    if (req.user!.role !== 'SUPER_ADMIN' && existing.source_tenant_id !== req.effectiveTenantId) {
      throw new ForbiddenError('Sem permissão para remover hashes globais de outros clientes.');
    }
    await moderationRepository.deleteUniversalHash(String(req.params.id));
    res.json({ success: true });
  }

  public async listUniversalList(req: Request, res: Response): Promise<void> {
    const listType =
      req.query.listType === 'BLACKLIST' || req.query.listType === 'WHITELIST' ? req.query.listType : undefined;
    const entries = await universalHashService.listUniversalLists(listType);
    res.json({ success: true, entries });
  }

  public async addUniversalList(req: Request, res: Response): Promise<void> {
    const { listType, matchType, patternValue, reason, severity } = req.body || {};
    if (
      !['BLACKLIST', 'WHITELIST'].includes(String(listType)) ||
      !['PHONE', 'DDI', 'DDD', 'DOMAIN', 'REGEX', 'KEYWORD'].includes(String(matchType))
    ) {
      throw new ValidationError('Tipo de lista ou regra inválido.');
    }
    const id = await universalHashService.addUniversalListEntry({
      listType,
      matchType,
      patternValue: String(patternValue || ''),
      reason: reason ? String(reason) : undefined,
      severity: severity || 'medium',
      addedByTenantId: req.effectiveTenantId,
      addedByUser: req.user!.username,
    });
    await logService.record({
      tenantId: req.effectiveTenantId!,
      category: 'blacklist',
      severity: listType === 'BLACKLIST' ? 'action' : 'info',
      actorName: req.user!.username,
      targetName: String(patternValue),
      title: `Regra adicionada na Base Universal (${listType} / ${matchType}): ${patternValue}`,
      actionTaken: `universal_${String(listType).toLowerCase()}_add`,
    });
    res.json({ success: true, id });
  }

  public async deleteUniversalList(req: Request, res: Response): Promise<void> {
    const existing = await moderationRepository.findUniversalListRuleOwner(String(req.params.id));
    if (!existing) throw new NotFoundError('Regra universal não encontrada.');
    if (req.user!.role !== 'SUPER_ADMIN' && existing.added_by_tenant_id !== req.effectiveTenantId) {
      throw new ForbiddenError('Você só pode excluir regras da Base Universal cadastradas pelo seu próprio workspace.');
    }
    await moderationRepository.deleteUniversalListRule(String(req.params.id));
    res.json({ success: true });
  }

  public async listMutes(req: Request, res: Response): Promise<void> {
    const mutes = await moderationEngine.listAllTenantMutes(req.effectiveTenantId!);
    res.json({ success: true, mutes });
  }

  public async createMute(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const { groupJid, memberJid, minutes, reason } = req.body || {};
    if (!groupJid || !memberJid) {
      throw new ValidationError('Informe grupo e membro para silenciar.');
    }
    const cleanTarget = String(memberJid).trim();
    const normalizedJid = cleanTarget.includes('@') ? cleanTarget : `${cleanTarget.replace(/\D/g, '')}@s.whatsapp.net`;
    const mins = minutes === null || minutes === 0 ? null : Math.max(1, Number(minutes || 15));
    await moderationEngine.muteUser(
      tenantId,
      String(groupJid),
      normalizedJid,
      mins,
      reason ? String(reason) : 'Mutado via Controle de Moderação',
      req.user!.username
    );
    await logService.record({
      tenantId,
      category: 'moderation',
      severity: 'action',
      groupJid: String(groupJid),
      actorName: req.user!.username,
      targetJid: normalizedJid,
      title: `Membro silenciado por ${mins ? `${mins} min` : 'tempo indeterminado'}`,
      actionTaken: 'manual_mute',
    });
    res.json({ success: true });
  }

  public async deleteMute(req: Request, res: Response): Promise<void> {
    await moderationEngine.unmuteById(req.effectiveTenantId!, String(req.params.id));
    res.json({ success: true });
  }

  public async listStrikes(req: Request, res: Response): Promise<void> {
    const rows = await moderationRepository.listTenantStrikes(req.effectiveTenantId!);
    const strikes = rows.map((r: any) => {
      let maxStrikes = 3;
      try {
        const cfg = typeof r.config_json === 'string' ? JSON.parse(r.config_json) : r.config_json;
        if (cfg?.maxStrikesBeforeKick) maxStrikes = Number(cfg.maxStrikesBeforeKick);
      } catch {}
      return {
        id: r.id,
        groupId: r.group_id,
        groupJid: r.group_jid,
        groupName: r.group_name || r.group_jid,
        memberJid: r.member_jid,
        memberPhone: r.member_phone,
        memberName: r.member_name,
        warnsCount: Number(r.warns_count || 0),
        maxStrikes,
        lastWarnAt: r.last_warn_at,
      };
    });
    res.json({ success: true, strikes });
  }

  public async resetStrike(req: Request, res: Response): Promise<void> {
    await moderationRepository.resetMemberStrikes(String(req.params.memberId), req.effectiveTenantId!);
    res.json({ success: true });
  }

  public async listEvents(req: Request, res: Response): Promise<void> {
    const summary = await moderationRepository.listModerationEventsSummary(req.effectiveTenantId!);
    res.json({ success: true, ...summary });
  }
}

export const moderationController = new ModerationController();
