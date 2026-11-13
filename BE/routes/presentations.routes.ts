import { Router } from 'express';
import { exec, query } from '../../BD/connection.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { logService } from '../services/audit/logService.js';
import { getGroupRecord, renderGroupTemplate } from '../services/whatsapp/groupHelper.js';
import { sendQueue } from '../services/whatsapp/sendQueue.js';
import { sessionManager } from '../services/whatsapp/sessionManager.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const groupJid = typeof req.query.groupJid === 'string' ? req.query.groupJid.trim() : '';

    let sql = `
      SELECT cm.*, wg.name AS group_name, c.name AS community_name
      FROM community_members cm
      LEFT JOIN whatsapp_groups wg ON wg.tenant_id = cm.tenant_id AND wg.group_jid = cm.group_jid
      LEFT JOIN communities c ON c.id = cm.community_id
      WHERE cm.tenant_id = ?
    `;
    const params: any[] = [tenantId];

    if (status && status!== 'ALL') {
      sql += ` AND cm.presentation_status = ?`;
      params.push(status);
    }
    if (groupJid) {
      sql += ` AND cm.group_jid = ?`;
      params.push(groupJid);
    }

    sql += ` ORDER BY FIELD(cm.presentation_status, 'PENDING', 'EXPIRED_WARNED', 'APPROVED', 'EXEMPT', 'EXPIRED_REMOVED'), cm.joined_at DESC LIMIT 300`;

    const rows = await query<any>(sql, params);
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
        warnsCount: Number(r.warns_count || 0),
      })),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/:id/approve', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(
      `SELECT * FROM community_members WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [req.params.id, tenantId]
    );
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Registro de membro não encontrado.' });
      return;
    }
    const m = rows[0];

    await exec(
      `UPDATE community_members
       SET presentation_status = 'APPROVED', approved_at = NOW(), approved_by = ?
       WHERE id = ?`,
      [`Painel (${req.user!.username})`, m.id]
    );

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
        await sendQueue.sendHumanizedText(resolved.instanceId, resolved.sock, m.group_jid, txt, {
          mentions: [m.member_jid],
          simulateTyping: false,
        }).catch(() => {});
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
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/:id/exempt', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(
      `SELECT * FROM community_members WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [req.params.id, tenantId]
    );
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Registro não encontrado.' });
      return;
    }
    const m = rows[0];

    await exec(
      `UPDATE community_members SET presentation_status = 'EXEMPT', approved_at = NOW(), approved_by = ? WHERE id = ?`,
      [`Isento por ${req.user!.username}`, m.id]
    );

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
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/:id/extend', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const extraMinutes = Math.max(15, Math.min(4320, Number(req.body?.minutes || 60)));

    const rows = await query<any>(
      `SELECT * FROM community_members WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [req.params.id, tenantId]
    );
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Registro não encontrado.' });
      return;
    }
    const m = rows[0];

    await exec(
      `UPDATE community_members
       SET deadline_at = DATE_ADD(GREATEST(NOW(), COALESCE(deadline_at, NOW())), INTERVAL ? MINUTE),
           presentation_status = 'PENDING'
       WHERE id = ?`,
      [extraMinutes, m.id]
    );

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
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/:id/kick', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(
      `SELECT * FROM community_members WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [req.params.id, tenantId]
    );
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Registro não encontrado.' });
      return;
    }
    const m = rows[0];
    const group = await getGroupRecord(tenantId, m.group_jid);
    const resolved = sessionManager.resolveSocketForGroup(tenantId, m.group_jid, group?.assignedInstanceId);

    if (!resolved) {
      res.status(400).json({ success: false, error: 'Nenhum chip WhatsApp conectado para remover o usuário.' });
      return;
    }

    await resolved.sock.groupParticipantsUpdate(m.group_jid, [m.member_jid], 'remove');
    await exec(`UPDATE community_members SET presentation_status = 'EXPIRED_REMOVED' WHERE id = ?`, [m.id]);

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
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Erro ao remover participante.' });
  }
});

export default router;
