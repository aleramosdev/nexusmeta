import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../BD/connection.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { fridayEngine } from '../services/ai/fridayEngine.js';
import { buildCsvDocument } from '../services/audit/csvHelper.js';
import { logService } from '../services/audit/logService.js';
import { tenantService } from '../services/tenantService.js';
import { type BulkRevokeTarget, mergeGroupConfig, revokeInviteLinksBatch } from '../services/whatsapp/groupHelper.js';
import { sendQueue } from '../services/whatsapp/sendQueue.js';
import { sessionManager } from '../services/whatsapp/sessionManager.js';

const router = Router();
router.use(requireAuth);

// --- Comunidades (Multi-Comunidades com Grupo de Admins Individual) ---
router.get('/communities', async (req, res) => {
  try {
    const rows = await query<any>(
      `SELECT c.*,
        (SELECT COUNT(*) FROM whatsapp_groups wg WHERE wg.community_id = c.id) AS groups_count,
        (SELECT COUNT(*) FROM whatsapp_groups wg WHERE wg.community_id = c.id AND wg.bot_is_admin = TRUE) AS admin_groups_count,
        (SELECT COALESCE(SUM(wg.participants_count), 0) FROM whatsapp_groups wg WHERE wg.community_id = c.id) AS total_participants
       FROM communities c
       WHERE c.tenant_id = ?
       ORDER BY c.created_at DESC`,
      [req.effectiveTenantId]
    );
    res.json({
      success: true,
      communities: rows.map((r) => {
        const groupsCount = Number(r.groups_count || 0);
        const adminGroupsCount = Number(r.admin_groups_count || 0);
        return {
          id: r.id,
          tenantId: r.tenant_id,
          waParentJid: r.wa_parent_jid || null,
          name: r.name,
          description: r.description || '',
          adminGroupJid: r.admin_group_jid || null,
          adminGroupName: r.admin_group_name || null,
          groupsCount,
          adminGroupsCount,
          memberGroupsCount: Math.max(0, groupsCount - adminGroupsCount),
          totalParticipants: Number(r.total_participants || 0),
          createdAt: r.created_at,
        };
      }),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/sync-all', requireActiveSubscription, async (req, res) => {
  try {
    const summary = await sessionManager.syncTenantConnectedInstances(req.effectiveTenantId!);
    res.json({ success: true, ...summary });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message });
  }
});

router.post('/bulk-revoke-links', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const allAdminGroups = Boolean(req.body?.allAdminGroups);
    const groupIds: string[] = Array.isArray(req.body?.groupIds)
      ? Array.from(new Set(req.body.groupIds.map((x: any) => String(x || '').trim()).filter(Boolean)))
      : [];
    const communityIds: string[] = Array.isArray(req.body?.communityIds)
      ? Array.from(new Set(req.body.communityIds.map((x: any) => String(x || '').trim()).filter(Boolean)))
      : [];

    if (!allAdminGroups && groupIds.length === 0 && communityIds.length === 0) {
      res.status(400).json({
        success: false,
        error: 'Selecione ao menos uma comunidade, um grupo ou escolha todos onde é administrador.',
      });
      return;
    }

    let rows: any[] = [];
    if (allAdminGroups) {
      rows = await query<any>(
        `SELECT id, group_jid, name, assigned_instance_id, bot_is_admin
         FROM whatsapp_groups
         WHERE tenant_id = ? AND bot_is_admin = TRUE
         ORDER BY name ASC`,
        [tenantId]
      );
    } else {
      const clauses: string[] = [];
      const params: any[] = [tenantId];
      if (groupIds.length > 0) {
        clauses.push(`id IN (${groupIds.map(() => '?').join(',')})`);
        params.push(...groupIds);
      }
      if (communityIds.length > 0) {
        clauses.push(`(community_id IN (${communityIds.map(() => '?').join(',')}) AND bot_is_admin = TRUE)`);
        params.push(...communityIds);
      }
      rows = await query<any>(
        `SELECT id, group_jid, name, assigned_instance_id, bot_is_admin
         FROM whatsapp_groups
         WHERE tenant_id = ? AND (${clauses.join(' OR ')})
         ORDER BY name ASC`,
        params
      );
    }

    if (rows.length === 0) {
      res.status(404).json({
        success: false,
        error: 'Nenhum grupo elegível encontrado para redefinir o link.',
      });
      return;
    }

    const targets: BulkRevokeTarget[] = rows.map((r) => ({
      id: r.id,
      groupJid: r.group_jid,
      name: r.name,
      assignedInstanceId: r.assigned_instance_id || null,
      botIsAdmin: Boolean(r.bot_is_admin),
    }));

    const results = await revokeInviteLinksBatch({
      targets,
      resolveSocket: (groupJid, preferredInstanceId) =>
        sessionManager.resolveSocketForGroup(tenantId, groupJid, preferredInstanceId),
      delayMs: targets.length > 1 ? 150 : 0,
    });

    const succeeded = results.filter((r) => r.ok).length;
    const failed = results.length - succeeded;

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'action',
      actorName: req.user!.username,
      title: `Links redefinidos em lote: ${succeeded}/${results.length} grupo(s)/comunidade(s)`,
      actionTaken: 'bulk_revoke_invite_links',
      details: { allAdminGroups, groupIds, communityIds, total: results.length, succeeded, failed },
    });

    res.json({
      success: true,
      total: results.length,
      succeeded,
      failed,
      results,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/communities/:id/bulk-config', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const patch = req.body?.config || {};
    const onlyAdminGroups = req.body?.onlyAdminGroups !== false;
    const rows = await query<any>(
      `SELECT id, config_json FROM whatsapp_groups
       WHERE tenant_id = ? AND community_id = ? ${onlyAdminGroups ? 'AND bot_is_admin = TRUE' : ''}`,
      [tenantId, req.params.id]
    );

    for (const r of rows) {
      let currentCfg: any = {};
      try {
        currentCfg = JSON.parse(r.config_json || '{}');
      } catch {}
      const nextCfg = mergeGroupConfig({ ...currentCfg, ...patch });
      await exec(`UPDATE whatsapp_groups SET config_json = ? WHERE id = ? AND tenant_id = ?`, [
        JSON.stringify(nextCfg),
        r.id,
        tenantId,
      ]);
    }

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'action',
      actorName: req.user!.username,
      title: `Configuração em massa aplicada a ${rows.length} grupo(s) da comunidade`,
      actionTaken: 'community_bulk_config',
      details: { communityId: req.params.id, patch, updatedCount: rows.length },
    });

    res.json({ success: true, updatedCount: rows.length });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/communities', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const name = String(req.body?.name || '').trim();
    if (!name) {
      res.status(400).json({ success: false, error: 'Nome da comunidade é obrigatório.' });
      return;
    }

    if (req.user!.role!== 'SUPER_ADMIN') {
      const data = await tenantService.getById(tenantId);
      const cntRows = await query<any>(`SELECT COUNT(*) AS cnt FROM communities WHERE tenant_id = ?`, [tenantId]);
      const maxComm = data?.plan?.maxCommunities || 2;
      if (Number(cntRows[0]?.cnt || 0) >= maxComm) {
        res.status(403).json({
          success: false,
          error: `Seu plano permite no máximo ${maxComm} comunidade(s).`,
        });
        return;
      }
    }

    const id = uuidv4();
    const { description, adminGroupJid, adminGroupName } = req.body || {};
    await exec(
      `INSERT INTO communities (id, tenant_id, name, description, admin_group_jid, admin_group_name)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, tenantId, name, description || null, adminGroupJid || null, adminGroupName || null]
    );

    if (Array.isArray(req.body?.groupIds) && req.body.groupIds.length > 0) {
      for (const gid of req.body.groupIds) {
        await exec(`UPDATE whatsapp_groups SET community_id = ? WHERE id = ? AND tenant_id = ?`, [id, gid, tenantId]);
      }
    }

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'action',
      actorName: req.user!.username,
      title: `Comunidade "${name}" criada`,
      actionTaken: 'community_created',
      details: { adminGroupJid, adminGroupName },
    });

    res.json({ success: true, id });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.patch('/communities/:id', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const { name, description, adminGroupJid, adminGroupName, groupIds } = req.body || {};
    await exec(
      `UPDATE communities
       SET name = COALESCE(?, name),
           description = COALESCE(?, description),
           admin_group_jid = ?,
           admin_group_name = ?
       WHERE id = ? AND tenant_id = ?`,
      [name ?? null, description ?? null, adminGroupJid ?? null, adminGroupName ?? null, req.params.id, tenantId]
    );

    if (Array.isArray(groupIds)) {
      await exec(`UPDATE whatsapp_groups SET community_id = NULL WHERE community_id = ? AND tenant_id = ?`, [
        req.params.id,
        tenantId,
      ]);
      for (const gid of groupIds) {
        await exec(`UPDATE whatsapp_groups SET community_id = ? WHERE id = ? AND tenant_id = ?`, [
          req.params.id,
          gid,
          tenantId,
        ]);
      }
    }

    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.delete('/communities/:id', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    await exec(`UPDATE whatsapp_groups SET community_id = NULL WHERE community_id = ? AND tenant_id = ?`, [
      req.params.id,
      tenantId,
    ]);
    await exec(`DELETE FROM communities WHERE id = ? AND tenant_id = ?`, [req.params.id, tenantId]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

// --- Configuracoes Globais de Templates & Staff Fallback ---
router.patch('/global-settings', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const data = await tenantService.getById(tenantId);
    if (!data) {
      res.status(404).json({ success: false, error: 'Tenant não encontrado.' });
      return;
    }
    const merged = {
      ...data.tenant.globalSettings,
      ...(req.body || {}),
      defaultTemplates: {
        ...data.tenant.globalSettings.defaultTemplates,
        ...(req.body?.defaultTemplates || {}),
      },
    };
    await exec(`UPDATE tenants SET global_settings_json = ? WHERE id = ?`, [JSON.stringify(merged), tenantId]);
    res.json({ success: true, globalSettings: merged });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

// --- Grupos Individuais ---
router.get('/', async (req, res) => {
  try {
    const rows = await query<any>(
      `SELECT g.*, c.name AS community_name, c.admin_group_jid AS community_admin_group_jid
       FROM whatsapp_groups g
       LEFT JOIN communities c ON g.community_id = c.id
       WHERE g.tenant_id = ?
       ORDER BY g.bot_is_admin DESC, g.name ASC`,
      [req.effectiveTenantId]
    );
    const groups = rows.map((r) => {
      let cfg: any = {};
      let participatingInstances: any[] = [];
      try {
        cfg = JSON.parse(r.config_json || '{}');
      } catch {}
      try {
        participatingInstances = JSON.parse(r.participating_instances_json || '[]');
      } catch {}
      return {
        id: r.id,
        tenantId: r.tenant_id,
        groupJid: r.group_jid,
        communityId: r.community_id || null,
        communityName: r.community_name || null,
        waParentJid: r.wa_parent_jid || null,
        isCommunity: Boolean(r.is_community),
        isCommunityAnnounce: Boolean(r.is_community_announce),
        adminGroupJidOverride: r.admin_group_jid_override || null,
        effectiveAdminGroupJid: r.admin_group_jid_override || r.community_admin_group_jid || null,
        name: r.name,
        description: r.description || '',
        participantsCount: Number(r.participants_count || 0),
        adminsCount: Number(r.admins_count || 0),
        assignedInstanceId: r.assigned_instance_id || null,
        botIsAdmin: Boolean(r.bot_is_admin),
        botRole: r.bot_role || (r.bot_is_admin ? 'ADMIN' : 'MEMBER'),
        isLocked: Boolean(r.is_locked),
        participatingInstances: Array.isArray(participatingInstances) ? participatingInstances : [],
        syncedAt: r.synced_at ? new Date(r.synced_at).toISOString() : null,
        lastNightState: r.last_night_state || null,
        config: mergeGroupConfig(cfg),
        updatedAt: r.updated_at,
      };
    });
    res.json({ success: true, groups });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.patch('/:id', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(`SELECT * FROM whatsapp_groups WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      tenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Grupo não encontrado.' });
      return;
    }

    const row = rows[0];
    let currentCfg: any = {};
    try {
      currentCfg = JSON.parse(row.config_json || '{}');
    } catch {}

    const nextCfg = req.body?.config
      ? mergeGroupConfig({
          ...currentCfg,
          ...req.body.config,
          templates: {
            ...(currentCfg.templates || {}),
            ...(req.body.config.templates || {}),
          },
        })
      : mergeGroupConfig(currentCfg);

    const communityId = req.body?.communityId!== undefined ? req.body.communityId || null : row.community_id;
    const assignedInstanceId =
      req.body?.assignedInstanceId!== undefined ? req.body.assignedInstanceId || null : row.assigned_instance_id;
    const adminGroupJidOverride =
      req.body?.adminGroupJidOverride!== undefined
        ? req.body.adminGroupJidOverride || null
        : row.admin_group_jid_override;

    await exec(
      `UPDATE whatsapp_groups
       SET community_id = ?,
           assigned_instance_id = ?,
           admin_group_jid_override = ?,
           config_json = ?
       WHERE id = ? AND tenant_id = ?`,
      [communityId, assignedInstanceId, adminGroupJidOverride, JSON.stringify(nextCfg), req.params.id, tenantId]
    );

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'info',
      groupJid: row.group_jid,
      groupName: row.name,
      actorName: req.user!.username,
      title: `Configurações atualizadas para o grupo "${row.name}"`,
      actionTaken: 'group_config_updated',
      details: {
        presentationEnabled: nextCfg.presentationEnabled,
        presentationMinutes: nextCfg.presentationMinutes,
        nightModeEnabled: nextCfg.nightModeEnabled,
        antiLinkMode: nextCfg.antiLinkMode,
        aiEnabled: nextCfg.aiEnabled,
      },
    });

    res.json({ success: true, config: nextCfg });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/:id/setting', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(`SELECT * FROM whatsapp_groups WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      tenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Grupo não encontrado.' });
      return;
    }
    const row = rows[0];
    const action = req.body?.action === 'close' ? 'announcement' : 'not_announcement';
    const conn = sessionManager.resolveSocketForGroup(tenantId, row.group_jid, row.assigned_instance_id);
    if (!conn) {
      res.status(400).json({ success: false, error: 'Nenhum chip conectado para gerenciar este grupo.' });
      return;
    }

    await conn.sock.groupSettingUpdate(row.group_jid, action);
    const notice =
      action === 'announcement'
        ? '[FECHADO] Grupo fechado manualmente via Painel Administrativo.'
        : '[ABERTO] Grupo reaberto manualmente via Painel Administrativo.';
    await sendQueue.sendHumanizedText(conn.instanceId, conn.sock, row.group_jid, notice, { simulateTyping: false });
    await exec(`UPDATE whatsapp_groups SET last_night_state = ?, is_locked = ? WHERE id = ?`, [
      action === 'announcement' ? 'closed' : 'open',
      action === 'announcement',
      row.id,
    ]);

    await logService.record({
      tenantId,
      instanceId: conn.instanceId,
      category: 'group_schedule',
      severity: 'action',
      groupJid: row.group_jid,
      groupName: row.name,
      actorName: req.user!.username,
      title: `Grupo "${row.name}" ${action === 'announcement' ? 'fechado' : 'aberto'} manualmente`,
      actionTaken: action === 'announcement' ? 'manual_close' : 'manual_open',
    });

    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/:id/standardize-rules', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(`SELECT * FROM whatsapp_groups WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      tenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Grupo não encontrado.' });
      return;
    }
    const row = rows[0];
    let cfg: any = {};
    try {
      cfg = JSON.parse(row.config_json || '{}');
    } catch {}

    const result = await fridayEngine.standardizeGroupRules({
      tenantId,
      groupName: row.name,
      rawDraft: String(req.body?.rawDraft || row.description || ''),
      style: String(req.body?.style || 'Profissional, claro, acolhedor e firme'),
      presentationMinutes: Number(cfg.presentationMinutes || 120),
    });

    if (req.body?.applyToWhatsApp) {
      const conn = sessionManager.resolveSocketForGroup(tenantId, row.group_jid, row.assigned_instance_id);
      if (!conn) {
        res.status(400).json({ success: false, error: 'Chip desconectado; regras geradas mas não aplicadas no WhatsApp.' });
        return;
      }
      await conn.sock.groupUpdateDescription(row.group_jid, result.standardizedText);
      await exec(`UPDATE whatsapp_groups SET description = ? WHERE id = ?`, [result.standardizedText, row.id]);
      await logService.record({
        tenantId,
        instanceId: conn.instanceId,
        category: 'ai_decision',
        severity: 'action',
        groupJid: row.group_jid,
        groupName: row.name,
        actorName: req.user!.username,
        title: `Descrição e Regras padronizadas (PT-BR) aplicadas em "${row.name}"`,
        actionTaken: 'rules_standardized_applied',
        details: { text: result.standardizedText },
      });
    }

    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.get('/:id/join-requests', async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(`SELECT * FROM whatsapp_groups WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      tenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Grupo não encontrado.' });
      return;
    }
    const row = rows[0];
    const conn = sessionManager.resolveSocketForGroup(tenantId, row.group_jid, row.assigned_instance_id);
    if (!conn) {
      res.status(400).json({ success: false, error: 'Nenhum chip conectado no momento para listar solicitações.' });
      return;
    }
    const requests = await (conn.sock as any).groupRequestParticipantsList(row.group_jid).catch(() => []);
    res.json({ success: true, requests: Array.isArray(requests) ? requests : [] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/:id/join-requests/action', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const participantJids: string[] = Array.isArray(req.body?.participantJids) ? req.body.participantJids : [];
    const action = req.body?.action === 'reject' ? 'reject' : 'approve';
    if (!participantJids.length) {
      res.status(400).json({ success: false, error: 'Selecione ao menos um participante.' });
      return;
    }

    const rows = await query<any>(`SELECT * FROM whatsapp_groups WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      tenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Grupo não encontrado.' });
      return;
    }
    const row = rows[0];
    let cfg: any = {};
    try {
      cfg = mergeGroupConfig(JSON.parse(row.config_json || '{}'));
    } catch {
      cfg = mergeGroupConfig({});
    }

    const conn = sessionManager.resolveSocketForGroup(tenantId, row.group_jid, row.assigned_instance_id);
    if (!conn) {
      res.status(400).json({ success: false, error: 'Nenhum chip conectado para executar esta ação.' });
      return;
    }

    const result = await (conn.sock as any).groupRequestParticipantsUpdate(row.group_jid, participantJids, action);
    if (action === 'approve' && cfg.autoSendHistoryOnJoin) {
      for (const jid of participantJids) {
        sessionManager
          .sendRecentGroupHistoryToMember({
            tenantId,
            instanceId: conn.instanceId,
            groupJid: row.group_jid,
            targetJid: jid,
            limit: cfg.historyMessagesCount || 12,
          })
          .catch(() => {});
      }
    }

    await logService.record({
      tenantId,
      instanceId: conn.instanceId,
      category: 'presentation',
      severity: 'action',
      groupJid: row.group_jid,
      groupName: row.name,
      actorName: req.user!.username,
      title: `${participantJids.length} solicitação(ões) de entrada ${action === 'approve' ? 'aprovada(s)' : 'rejeitada(s)'} em "${row.name}"`,
      actionTaken: `join_requests_${action}`,
    });

    res.json({ success: true, result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.get('/:id/recent-messages', async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(`SELECT group_jid FROM whatsapp_groups WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      tenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Grupo não encontrado.' });
      return;
    }
    const limit = Math.max(1, Math.min(50, Number(req.query.limit || 25)));
    const msgs = await query<any>(
      `SELECT id, sender_jid, sender_name, message_text, message_type, created_at
       FROM group_recent_messages
       WHERE tenant_id = ? AND group_jid = ?
       ORDER BY created_at DESC LIMIT ?`,
      [tenantId, rows[0].group_jid, limit]
    );
    res.json({ success: true, messages: msgs.reverse() });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/:id/send-history', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const targetJid = String(req.body?.targetJid || '').trim();
    const limit = Number(req.body?.limit || 12);
    const rows = await query<any>(`SELECT * FROM whatsapp_groups WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      tenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Grupo não encontrado.' });
      return;
    }
    const row = rows[0];
    const conn = sessionManager.resolveSocketForGroup(tenantId, row.group_jid, row.assigned_instance_id);
    if (!conn) {
      res.status(400).json({ success: false, error: 'Chip desconectado.' });
      return;
    }
    const sentCount = await sessionManager.sendRecentGroupHistoryToMember({
      tenantId,
      instanceId: conn.instanceId,
      groupJid: row.group_jid,
      targetJid: targetJid || row.group_jid,
      memberName: String(req.body?.memberName || 'Membro'),
      limit,
    });
    res.json({ success: true, sentCount });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

// --- Mensagens Programadas e Enquetes Recorrentes ---
router.get('/scheduled-messages', async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(
      `SELECT sm.*, g.name AS group_name
       FROM scheduled_messages sm
       LEFT JOIN whatsapp_groups g ON g.tenant_id = sm.tenant_id AND g.group_jid = sm.group_jid
       WHERE sm.tenant_id = ?
       ORDER BY sm.schedule_time ASC, sm.created_at DESC`,
      [tenantId]
    );
    res.json({
      success: true,
      schedules: rows.map((r) => {
        let pollOptions: string[] = [];
        let weekdays: number[] = [];
        try {
          pollOptions = JSON.parse(r.poll_options_json || '[]');
        } catch {}
        try {
          weekdays = JSON.parse(r.weekdays_json || '[]');
        } catch {}
        return {
          id: r.id,
          tenantId: r.tenant_id,
          instanceId: r.instance_id || null,
          groupJid: r.group_jid,
          groupName: r.group_name || r.group_jid,
          title: r.title,
          messageType: r.message_type,
          messageText: r.message_text,
          pollOptions,
          pollSelectableCount: Number(r.poll_selectable_count || 1),
          scheduleTime: r.schedule_time,
          weekdays,
          timezone: r.timezone || 'America/Sao_Paulo',
          isActive: Boolean(r.is_active),
          lastSentAt: r.last_sent_at,
        };
      }),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/scheduled-messages', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const b = req.body || {};
    const groupJid = String(b.groupJid || '').trim();
    const title = String(b.title || '').trim() || 'Agendamento';
    const messageType = b.messageType === 'poll' ? 'poll' : 'text';
    const messageText = String(b.messageText || '').trim();
    const scheduleTime = /^\d{2}:\d{2}$/.test(String(b.scheduleTime || '')) ? String(b.scheduleTime) : '09:00';
    const weekdays = Array.isArray(b.weekdays) && b.weekdays.length > 0 ? b.weekdays.map(Number) : [1, 2, 3, 4, 5];
    const pollOptions = Array.isArray(b.pollOptions)
      ? b.pollOptions.map((o: any) => String(o).trim()).filter(Boolean)
      : [];

    if (!groupJid || !messageText) {
      res.status(400).json({ success: false, error: 'Selecione o grupo e preencha a mensagem ou pergunta da enquete.' });
      return;
    }
    if (messageType === 'poll' && pollOptions.length < 2) {
      res.status(400).json({ success: false, error: 'Enquetes precisam de pelo menos 2 opções.' });
      return;
    }

    const id = uuidv4();
    await exec(
      `INSERT INTO scheduled_messages (
        id, tenant_id, instance_id, group_jid, title, message_type, message_text,
        poll_options_json, poll_selectable_count, schedule_time, weekdays_json, timezone, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE)`,
      [
        id,
        tenantId,
        b.instanceId || null,
        groupJid,
        title.slice(0, 150),
        messageType,
        messageText,
        JSON.stringify(pollOptions),
        Math.max(1, Number(b.pollSelectableCount || 1)),
        scheduleTime,
        JSON.stringify(weekdays),
        String(b.timezone || 'America/Sao_Paulo'),
      ]
    );
    res.json({ success: true, id });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.patch('/scheduled-messages/:schedId', requireActiveSubscription, async (req, res) => {
  try {
    const isActive = req.body?.isActive;
    await exec(`UPDATE scheduled_messages SET is_active = ? WHERE id = ? AND tenant_id = ?`, [
      Boolean(isActive),
      req.params.schedId,
      req.effectiveTenantId!,
    ]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.delete('/scheduled-messages/:schedId', requireActiveSubscription, async (req, res) => {
  try {
    await exec(`DELETE FROM scheduled_messages WHERE id = ? AND tenant_id = ?`, [
      req.params.schedId,
      req.effectiveTenantId!,
    ]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

// --- Strikes Progressivos (Listagem & Reset) ---
router.get('/:id/strikes', async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const gRows = await query<any>(`SELECT group_jid, name FROM whatsapp_groups WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      tenantId,
    ]);
    if (!gRows.length) {
      res.status(404).json({ success: false, error: 'Grupo não encontrado.' });
      return;
    }
    const members = await query<any>(
      `SELECT id, member_jid, member_phone, member_name, warns_count, last_warn_at
       FROM community_members
       WHERE tenant_id = ? AND group_jid = ? AND warns_count > 0
       ORDER BY warns_count DESC, last_warn_at DESC LIMIT 100`,
      [tenantId, gRows[0].group_jid]
    );
    res.json({ success: true, strikes: members });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/:id/strikes/:memberId/reset', requireActiveSubscription, async (req, res) => {
  try {
    await exec(
      `UPDATE community_members SET warns_count = 0, last_warn_at = NULL WHERE id = ? AND tenant_id = ?`,
      [req.params.memberId, req.effectiveTenantId!]
    );
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

// --- Ranking de Engajamento & Detecção de Membros Inativos ---
router.get('/:id/engagement', async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const inactiveDays = Math.max(1, Math.min(365, Number(req.query.inactiveDays || 15)));
    const gRows = await query<any>(`SELECT group_jid, name FROM whatsapp_groups WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      tenantId,
    ]);
    if (!gRows.length) {
      res.status(404).json({ success: false, error: 'Grupo não encontrado.' });
      return;
    }
    const groupJid = gRows[0].group_jid;

    const topActive = await query<any>(
      `SELECT member_jid, member_name, message_count, last_message_at
       FROM member_engagement
       WHERE tenant_id = ? AND group_jid = ?
       ORDER BY message_count DESC, last_message_at DESC
       LIMIT 25`,
      [tenantId, groupJid]
    );

    const inactiveMembers = await query<any>(
      `SELECT member_jid, member_name, message_count, last_message_at,
              TIMESTAMPDIFF(DAY, last_message_at, NOW()) AS days_inactive
       FROM member_engagement
       WHERE tenant_id = ? AND group_jid = ? AND last_message_at < DATE_SUB(NOW(), INTERVAL ? DAY)
       ORDER BY last_message_at ASC
       LIMIT 50`,
      [tenantId, groupJid, inactiveDays]
    );

    res.json({ success: true, topActive, inactiveMembers, inactiveDays });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

// --- Exportacao CSV de Membros do Grupo ---
router.get('/:id/members/export.csv', async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const gRows = await query<any>(`SELECT group_jid, name FROM whatsapp_groups WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      tenantId,
    ]);
    if (!gRows.length) {
      res.status(404).json({ success: false, error: 'Grupo não encontrado.' });
      return;
    }
    const members = await query<any>(
      `SELECT m.member_name, m.member_phone, m.member_jid, m.presentation_status, m.warns_count, m.joined_at,
              COALESCE(e.message_count, 0) AS message_count, e.last_message_at
       FROM community_members m
       LEFT JOIN member_engagement e ON e.tenant_id = m.tenant_id AND e.group_jid = m.group_jid AND e.member_jid = m.member_jid
       WHERE m.tenant_id = ? AND m.group_jid = ?
       ORDER BY m.joined_at DESC LIMIT 1000`,
      [tenantId, gRows[0].group_jid]
    );

    const csv = buildCsvDocument(
      ['Nome', 'Telefone', 'JID', 'Status Apresentação', 'Strikes', 'Mensagens', 'Última Interação', 'Entrada'],
      members.map((m) => [
        m.member_name || '',
        m.member_phone || '',
        m.member_jid,
        m.presentation_status,
        m.warns_count || 0,
        m.message_count || 0,
        m.last_message_at ? new Date(m.last_message_at).toLocaleString('pt-BR') : '-',
        m.joined_at ? new Date(m.joined_at).toLocaleString('pt-BR') : '-',
      ])
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="membros_${req.params.id.slice(0, 8)}.csv"`);
    res.send(csv);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

export default router;
