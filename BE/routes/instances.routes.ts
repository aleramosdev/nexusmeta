import crypto from 'node:crypto';
import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../BD/connection.js';
import {
  requireActiveSubscription,
  requireAuth,
  requireRole,
} from '../middlewares/auth.middleware.js';
import { tenantService } from '../services/tenantService.js';
import { cryptoService } from '../services/security/cryptoService.js';
import { isSafePublicHttpUrl } from '../services/security/urlSafety.js';
import { clearInstanceAuthState } from '../services/whatsapp/mysqlAuthState.js';
import { sendQueue } from '../services/whatsapp/sendQueue.js';
import { sessionManager } from '../services/whatsapp/sessionManager.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  try {
    const instances = await sessionManager.listTenantInstances(req.effectiveTenantId!);
    res.json({ success: true, instances });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/', requireActiveSubscription, requireRole('SUPER_ADMIN', 'TENANT_OWNER'), async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const name = String(req.body?.name || '').trim() || `Chip ${Math.floor(10 + Math.random() * 90)}`;
    const role = req.body?.role === 'PRIMARY' ? 'PRIMARY' : 'WORKER';

    if (req.user!.role!== 'SUPER_ADMIN') {
      const data = await tenantService.getById(tenantId);
      const currentChips = await query<any>(`SELECT COUNT(*) AS cnt FROM whatsapp_instances WHERE tenant_id = ?`, [tenantId]);
      const count = Number(currentChips[0]?.cnt || 0);
      const maxChips = data?.plan?.maxChips || 1;
      if (count >= maxChips) {
        res.status(403).json({
          success: false,
          error: `Seu plano atual permite no máximo ${maxChips} chip(s). Faça upgrade para adicionar mais chips.`,
        });
        return;
      }
    }

    if (role === 'PRIMARY') {
      await exec(`UPDATE whatsapp_instances SET role = 'WORKER' WHERE tenant_id = ?`, [tenantId]);
    }

    const id = uuidv4();
    await exec(
      `INSERT INTO whatsapp_instances (id, tenant_id, name, role, status) VALUES (?, ?, ?, ?, 'disconnected')`,
      [id, tenantId, name, role]
    );

    const rt = await sessionManager.getRuntimeState(id);
    res.json({ success: true, instance: rt ? sessionManager.getPublicStatus(rt) : { id, name, role } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.patch('/:id', requireActiveSubscription, requireRole('SUPER_ADMIN', 'TENANT_OWNER'), async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(`SELECT id FROM whatsapp_instances WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      tenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Chip não encontrado.' });
      return;
    }

    const {
      name,
      role,
      dailyLimit,
      minDelayMs,
      maxDelayMs,
      autoSyncOnConnect,
      autoFailover,
      warmupEnabled,
      failoverPriority,
      notes,
    } = req.body || {};
    if (role === 'PRIMARY') {
      await exec(`UPDATE whatsapp_instances SET role = 'WORKER' WHERE tenant_id = ?`, [tenantId]);
    }
    const existingRow = await query<any>(`SELECT warmup_started_at FROM whatsapp_instances WHERE id = ? LIMIT 1`, [
      req.params.id,
    ]);
    const shouldStartWarmup = warmupEnabled === true && !existingRow[0]?.warmup_started_at;
    await exec(
      `UPDATE whatsapp_instances
       SET name = COALESCE(?, name),
           role = COALESCE(?, role),
           daily_limit = COALESCE(?, daily_limit),
           min_delay_ms = COALESCE(?, min_delay_ms),
           max_delay_ms = COALESCE(?, max_delay_ms),
           auto_sync_on_connect = COALESCE(?, auto_sync_on_connect),
           auto_failover = COALESCE(?, auto_failover),
           warmup_enabled = COALESCE(?, warmup_enabled),
           warmup_started_at = ${shouldStartWarmup ? 'NOW()' : 'warmup_started_at'},
           failover_priority = COALESCE(?, failover_priority),
           notes = COALESCE(?, notes)
       WHERE id = ? AND tenant_id = ?`,
      [
        name ?? null,
        role ?? null,
        dailyLimit !== undefined ? Math.max(10, Number(dailyLimit)) : null,
        minDelayMs !== undefined ? Math.max(500, Number(minDelayMs)) : null,
        maxDelayMs !== undefined ? Math.max(800, Number(maxDelayMs)) : null,
        autoSyncOnConnect !== undefined ? Boolean(autoSyncOnConnect) : null,
        autoFailover !== undefined ? Boolean(autoFailover) : null,
        warmupEnabled !== undefined ? Boolean(warmupEnabled) : null,
        failoverPriority !== undefined ? Math.max(1, Math.min(99, Number(failoverPriority))) : null,
        notes !== undefined ? String(notes) : null,
        req.params.id,
        tenantId,
      ]
    );
    const rt = await sessionManager.getRuntimeState(req.params.id);
    if (rt) {
      if (name) rt.name = name;
      if (role) rt.role = role;
      if (dailyLimit !== undefined) rt.dailyLimit = Math.max(10, Number(dailyLimit));
      if (minDelayMs !== undefined) rt.minDelayMs = Math.max(500, Number(minDelayMs));
      if (maxDelayMs !== undefined) rt.maxDelayMs = Math.max(800, Number(maxDelayMs));
      if (autoSyncOnConnect !== undefined) rt.autoSyncOnConnect = Boolean(autoSyncOnConnect);
      if (autoFailover !== undefined) rt.autoFailover = Boolean(autoFailover);
      if (warmupEnabled !== undefined) {
        rt.warmupEnabled = Boolean(warmupEnabled);
        if (shouldStartWarmup) rt.warmupStartedAt = new Date().toISOString();
      }
      if (failoverPriority !== undefined) rt.failoverPriority = Math.max(1, Math.min(99, Number(failoverPriority)));
      if (notes !== undefined) rt.notes = String(notes);
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/:id/restart', requireActiveSubscription, async (req, res) => {
  try {
    const rows = await query<any>(`SELECT id FROM whatsapp_instances WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      req.effectiveTenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Chip não encontrado.' });
      return;
    }
    await sessionManager.disconnectInstance(req.params.id).catch(() => {});
    sessionManager.connectInstance(req.params.id, { forceFresh: false }).catch(() => {});
    res.json({ success: true, message: 'Reiniciando sessão do chip preservando pareamento...' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/:id/send-test', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(`SELECT id, name FROM whatsapp_instances WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      tenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Chip não encontrado.' });
      return;
    }
    const to = String(req.body?.to || '').trim();
    const text = String(req.body?.text || '').trim();
    if (!to || !text) {
      res.status(400).json({ success: false, error: 'Informe o destino (número ou JID do grupo) e a mensagem.' });
      return;
    }
    const targetJid = to.includes('@') ? to : `${to.replace(/\D/g, '')}@s.whatsapp.net`;
    const rt = await sessionManager.getRuntimeState(req.params.id);
    if (!rt?.sock || rt.status !== 'connected') {
      res.status(400).json({ success: false, error: 'Este chip precisa estar Conectado para enviar testes.' });
      return;
    }
    await sendQueue.sendHumanizedText(rt.id, rt.sock, targetJid, text, { simulateTyping: true });
    await exec(`UPDATE whatsapp_instances SET daily_sent_count = daily_sent_count + 1 WHERE id = ?`, [rt.id]).catch(
      () => {}
    );
    res.json({ success: true, to: targetJid, chipName: rows[0].name });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/:id/connect', requireActiveSubscription, async (req, res) => {
  try {
    const rows = await query<any>(`SELECT id FROM whatsapp_instances WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      req.effectiveTenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Chip não encontrado.' });
      return;
    }
    const forceFresh = req.body?.forceFresh!== undefined ? Boolean(req.body.forceFresh) : true;
    sessionManager.connectInstance(req.params.id, { forceFresh }).catch(() => {});
    res.json({ success: true, message: 'Inicializando conexão limpa do chip...' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/:id/pairing-code', requireActiveSubscription, async (req, res) => {
  try {
    const rows = await query<any>(`SELECT id FROM whatsapp_instances WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      req.effectiveTenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Chip não encontrado.' });
      return;
    }
    const pairingCode = await sessionManager.requestPairingCode(req.params.id, String(req.body?.phoneNumber || ''));
    res.json({ success: true, pairingCode });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/:id/disconnect', async (req, res) => {
  try {
    const rows = await query<any>(`SELECT id FROM whatsapp_instances WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      req.effectiveTenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Chip não encontrado.' });
      return;
    }
    await sessionManager.disconnectInstance(req.params.id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/:id/sync-groups', requireActiveSubscription, async (req, res) => {
  try {
    const rows = await query<any>(`SELECT id FROM whatsapp_instances WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      req.effectiveTenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Chip não encontrado.' });
      return;
    }
    const count = await sessionManager.syncGroupsForInstance(req.params.id);
    res.json({ success: true, count });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message });
  }
});

router.post('/:id/auto-promote', requireActiveSubscription, async (req, res) => {
  try {
    const rows = await query<any>(`SELECT id FROM whatsapp_instances WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      req.effectiveTenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Chip não encontrado.' });
      return;
    }
    const groupJids = Array.isArray(req.body?.groupJids) ? req.body.groupJids : undefined;
    const summary = await sessionManager.syncSecondaryChipToGroups({
      tenantId: req.effectiveTenantId!,
      workerInstanceId: req.params.id,
      groupJids,
    });
    res.json({ success: true, summary });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message });
  }
});

router.delete('/:id', requireRole('SUPER_ADMIN', 'TENANT_OWNER'), async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    await sessionManager.disconnectInstance(req.params.id).catch(() => {});
    await clearInstanceAuthState(req.params.id);
    await exec(`DELETE FROM whatsapp_instances WHERE id = ? AND tenant_id = ?`, [req.params.id, tenantId]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

// --- Webhooks & OpenWA API Keys ---
router.get('/gateway/config', async (req, res) => {
  try {
    if (req.isImpersonating) {
      res.json({
        success: true,
        apiAccessRestricted: true,
        webhooks: [],
        apiKeys: [],
      });
      return;
    }
    const webhooks = await query<any>(`SELECT * FROM webhooks WHERE tenant_id = ? ORDER BY created_at DESC`, [
      req.effectiveTenantId,
    ]);
    const apiKeys = await query<any>(
      `SELECT id, name, key_prefix, is_active, last_used_at, created_at FROM api_keys WHERE tenant_id = ? ORDER BY created_at DESC`,
      [req.effectiveTenantId]
    );
    res.json({
      success: true,
      apiAccessRestricted: false,
      webhooks: webhooks.map((w) => ({
        id: w.id,
        name: w.name,
        url: w.url,
        events: JSON.parse(w.events_json || '[]'),
        isActive: Boolean(w.is_active),
        createdAt: w.created_at,
      })),
      apiKeys: apiKeys.map((k) => ({
        id: k.id,
        name: k.name,
        keyPrefix: k.key_prefix,
        isActive: Boolean(k.is_active),
        lastUsedAt: k.last_used_at,
        createdAt: k.created_at,
      })),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/gateway/webhooks', requireActiveSubscription, requireRole('SUPER_ADMIN', 'TENANT_OWNER'), async (req, res) => {
  try {
    if (req.isImpersonating) {
      res.status(403).json({ success: false, error: 'Modo Admin: não é permitido gerenciar APIs/webhooks privados do usuário.' });
      return;
    }
    const id = uuidv4();
    const { name, url, secret, events } = req.body || {};
    const cleanUrl = String(url || '').trim();
    if (!cleanUrl || !isSafePublicHttpUrl(cleanUrl)) {
      res.status(400).json({ success: false, error: 'URL pública HTTP/HTTPS válida obrigatória (endereços internos bloqueados).' });
      return;
    }
    const encryptedSecret = secret ? cryptoService.encrypt(String(secret).trim()) : null;
    await exec(
      `INSERT INTO webhooks (id, tenant_id, name, url, secret, events_json, is_active) VALUES (?, ?, ?, ?, ?, ?, TRUE)`,
      [id, req.effectiveTenantId, name || 'Webhook OpenWA', cleanUrl, encryptedSecret, JSON.stringify(events || ['*'])]
    );
    res.json({ success: true, id });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.delete('/gateway/webhooks/:id', requireRole('SUPER_ADMIN', 'TENANT_OWNER'), async (req, res) => {
  try {
    if (req.isImpersonating) {
      res.status(403).json({ success: false, error: 'Modo Admin: não é permitido gerenciar APIs/webhooks privados do usuário.' });
      return;
    }
    await exec(`DELETE FROM webhooks WHERE id = ? AND tenant_id = ?`, [req.params.id, req.effectiveTenantId]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/gateway/api-keys', requireRole('SUPER_ADMIN', 'TENANT_OWNER'), async (req, res) => {
  try {
    if (req.isImpersonating) {
      res.status(403).json({ success: false, error: 'Modo Admin: não é permitido criar ou ver chaves de API do usuário.' });
      return;
    }
    const rawKey = `nxw_${crypto.randomBytes(24).toString('hex')}`;
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
    const keyPrefix = `${rawKey.slice(0, 12)}...`;
    const id = uuidv4();
    await exec(
      `INSERT INTO api_keys (id, tenant_id, name, key_hash, key_prefix, is_active) VALUES (?, ?, ?, ?, ?, TRUE)`,
      [id, req.effectiveTenantId, req.body?.name || 'Chave Gateway REST', keyHash, keyPrefix]
    );
    res.json({ success: true, id, rawKey, keyPrefix });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.delete('/gateway/api-keys/:id', requireRole('SUPER_ADMIN', 'TENANT_OWNER'), async (req, res) => {
  try {
    if (req.isImpersonating) {
      res.status(403).json({ success: false, error: 'Modo Admin: não é permitido remover chaves de API do usuário.' });
      return;
    }
    await exec(`DELETE FROM api_keys WHERE id = ? AND tenant_id = ?`, [req.params.id, req.effectiveTenantId]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

export default router;
