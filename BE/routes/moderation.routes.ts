import { Router } from 'express';
import { universalExec, universalQuery } from '../../BD/connection.js';
import { requireActiveSubscription, requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { logService } from '../services/audit/logService.js';
import { universalHashService } from '../services/security/universalHashService.js';
import { getGroupRecord } from '../services/whatsapp/groupHelper.js';
import { moderationEngine } from '../services/whatsapp/moderationEngine.js';
import { sendQueue } from '../services/whatsapp/sendQueue.js';
import { sessionManager } from '../services/whatsapp/sessionManager.js';

const router = Router();
router.use(requireAuth);

// --- Estatisticas gerais do Banco Universal e Fila Manual ---
router.get('/stats', async (req, res) => {
  try {
    const stats = await universalHashService.getStats(req.effectiveTenantId);
    res.json({ success: true, stats });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

// --- Fila de Revisao Manual Humana (#16) ---
router.get('/reviews', async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const status = String(req.query.status || 'PENDING').toUpperCase();
    const isAll = status === 'ALL';
    const rows = isAll
      ? await universalQuery<any>(
          `SELECT * FROM universal_review_queue WHERE tenant_id = ? ORDER BY FIELD(status, 'PENDING', 'BLOCKED_AND_KICKED', 'BLOCKED_MEDIA', 'APPROVED', 'DISMISSED'), created_at DESC LIMIT 150`,
          [tenantId]
        )
      : await universalQuery<any>(
          `SELECT * FROM universal_review_queue WHERE tenant_id = ? AND status = ? ORDER BY created_at DESC LIMIT 150`,
          [tenantId, status]
        );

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
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/reviews/:id/decide', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const decision = String(req.body?.decision || '').toUpperCase();
    if (!['APPROVED', 'BLOCKED_MEDIA', 'BLOCKED_AND_KICKED', 'DISMISSED'].includes(decision)) {
      res.status(400).json({ success: false, error: 'Decisão inválida.' });
      return;
    }

    const updated = await universalHashService.resolveReviewTicket({
      codeOrId: req.params.id,
      tenantId,
      decision: decision as any,
      decidedBy: req.user!.username,
      decidedVia: 'panel',
      notes: req.body?.notes ? String(req.body.notes) : undefined,
    });

    // Se admin decidiu bloquear ou remover, tenta apagar a mensagem e remover membro caso conectado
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
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message });
  }
});

// --- Banco Universal de Hashes de Figurinhas / Midias (#15) ---
router.get('/hashes', async (req, res) => {
  try {
    const verdict = typeof req.query.verdict === 'string' && req.query.verdict !== 'ALL' ? req.query.verdict : '';
    const mediaType =
      typeof req.query.mediaType === 'string' && req.query.mediaType !== 'ALL' ? req.query.mediaType : '';
    const where: string[] = [];
    const params: any[] = [];
    if (verdict) {
      where.push('verdict = ?');
      params.push(verdict);
    }
    if (mediaType) {
      where.push('media_type = ?');
      params.push(mediaType);
    }
    const sqlWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await universalQuery<any>(
      `SELECT id, sha256_hash, perceptual_hash, media_type, verdict, risk_category, confidence,
              ai_summary, sample_preview, hit_count, tokens_saved_estimate, reviewed_by, reviewed_at, created_at
       FROM universal_media_hashes ${sqlWhere}
       ORDER BY hit_count DESC, updated_at DESC LIMIT 200`,
      params
    );
    res.json({ success: true, hashes: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.patch('/hashes/:id', requireActiveSubscription, async (req, res) => {
  try {
    const verdict = String(req.body?.verdict || '').toUpperCase();
    if (!['APPROVED', 'BLOCKED', 'PENDING_REVIEW'].includes(verdict)) {
      res.status(400).json({ success: false, error: 'Veredito inválido.' });
      return;
    }
    const existing = await universalQuery<any>(`SELECT source_tenant_id FROM universal_media_hashes WHERE id = ? LIMIT 1`, [
      req.params.id,
    ]);
    if (!existing.length) {
      res.status(404).json({ success: false, error: 'Hash não encontrado.' });
      return;
    }
    if (req.user!.role !== 'SUPER_ADMIN' && existing[0].source_tenant_id !== req.effectiveTenantId) {
      res.status(403).json({
        success: false,
        error: 'Apenas o administrador geral ou o workspace de origem pode alterar veredito global já consolidado.',
      });
      return;
    }
    await universalExec(
      `UPDATE universal_media_hashes
       SET verdict = ?, risk_category = COALESCE(?, risk_category), reviewed_by = ?, reviewed_at = NOW()
       WHERE id = ?`,
      [verdict, req.body?.riskCategory || null, req.user!.username, req.params.id]
    );
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.delete('/hashes/:id', requireRole('SUPER_ADMIN', 'TENANT_OWNER'), async (req, res) => {
  try {
    const existing = await universalQuery<any>(`SELECT source_tenant_id FROM universal_media_hashes WHERE id = ? LIMIT 1`, [
      req.params.id,
    ]);
    if (!existing.length) {
      res.status(404).json({ success: false, error: 'Hash não encontrado.' });
      return;
    }
    if (req.user!.role !== 'SUPER_ADMIN' && existing[0].source_tenant_id !== req.effectiveTenantId) {
      res.status(403).json({ success: false, error: 'Sem permissão para remover hashes globais de outros clientes.' });
      return;
    }
    await universalExec(`DELETE FROM universal_media_hashes WHERE id = ?`, [req.params.id]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

// --- Base Universal de Lista Negra e Lista Branca (#7 + #15) ---
router.get('/universal-list', async (req, res) => {
  try {
    const listType =
      req.query.listType === 'BLACKLIST' || req.query.listType === 'WHITELIST' ? req.query.listType : undefined;
    const entries = await universalHashService.listUniversalLists(listType);
    res.json({ success: true, entries });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/universal-list', requireActiveSubscription, async (req, res) => {
  try {
    const { listType, matchType, patternValue, reason, severity } = req.body || {};
    if (!['BLACKLIST', 'WHITELIST'].includes(String(listType)) || !['PHONE', 'DDI', 'DOMAIN', 'REGEX', 'KEYWORD'].includes(String(matchType))) {
      res.status(400).json({ success: false, error: 'Tipo de lista ou regra inválido.' });
      return;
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
      actionTaken: `universal_${listType.toLowerCase()}_add`,
    });

    res.json({ success: true, id });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message });
  }
});

router.delete('/universal-list/:id', requireActiveSubscription, async (req, res) => {
  try {
    const rows = await universalQuery<any>(`SELECT added_by_tenant_id FROM universal_list_entries WHERE id = ? LIMIT 1`, [
      req.params.id,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Regra universal não encontrada.' });
      return;
    }
    if (req.user!.role !== 'SUPER_ADMIN' && rows[0].added_by_tenant_id !== req.effectiveTenantId) {
      res.status(403).json({
        success: false,
        error: 'Você só pode excluir regras da Base Universal cadastradas pelo seu próprio workspace.',
      });
      return;
    }
    await universalExec(`DELETE FROM universal_list_entries WHERE id = ?`, [req.params.id]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

export default router;
