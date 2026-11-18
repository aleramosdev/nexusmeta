import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { exec, query } from '../../BD/connection.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../middlewares/http.middleware.js';
import { cryptoService } from '../services/security/cryptoService.js';
import { isSafePublicHttpUrl } from '../services/security/urlSafety.js';
import { tenantService } from '../services/tenantService.js';
import { clearInstanceAuthState } from '../services/whatsapp/mysqlAuthState.js';
import { sendQueue } from '../services/whatsapp/sendQueue.js';
import { sessionManager } from '../services/whatsapp/sessionManager.js';

export const createInstanceSchema = z.object({
  name: z.string().max(80).optional(),
  role: z.enum(['PRIMARY', 'WORKER']).optional().default('WORKER'),
});

export const sendTestSchema = z.object({
  to: z.string().trim().min(1, 'Informe o destino (número ou JID do grupo) e a mensagem.').max(140),
  text: z.string().trim().min(1, 'Informe o destino (número ou JID do grupo) e a mensagem.').max(6000),
});

class InstancesController {
  public async list(req: Request, res: Response): Promise<void> {
    const instances = await sessionManager.listTenantInstances(req.effectiveTenantId!);
    res.json({ success: true, instances });
  }

  public async create(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const body = req.body as z.infer<typeof createInstanceSchema>;
    const name = String(body.name || '').trim() || `Chip ${Math.floor(10 + Math.random() * 90)}`;
    const role = body.role === 'PRIMARY' ? 'PRIMARY' : 'WORKER';

    if (req.user!.role !== 'SUPER_ADMIN') {
      const data = await tenantService.getById(tenantId);
      const currentChips = await query<any>(`SELECT COUNT(*) AS cnt FROM whatsapp_instances WHERE tenant_id = ?`, [
        tenantId,
      ]);
      const count = Number(currentChips[0]?.cnt || 0);
      const maxChips = data?.plan?.maxChips || 1;
      if (count >= maxChips) {
        throw new ForbiddenError(
          `Seu plano atual permite no máximo ${maxChips} chip(s). Faça upgrade para adicionar mais chips.`
        );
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
  }

  public async update(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(`SELECT id FROM whatsapp_instances WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      tenantId,
    ]);
    if (!rows.length) {
      throw new NotFoundError('Chip não encontrado.');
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
    const rt = await sessionManager.getRuntimeState(String(req.params.id));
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

      // Atualiza cadência de fila imediatamente em runtime
      sendQueue.setInstancePacing(rt.id, rt.minDelayMs, rt.maxDelayMs);
    }
    res.json({ success: true });
  }

  public async restart(req: Request, res: Response): Promise<void> {
    const rows = await query<any>(`SELECT id FROM whatsapp_instances WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      req.effectiveTenantId,
    ]);
    if (!rows.length) {
      throw new NotFoundError('Chip não encontrado.');
    }
    await sessionManager.disconnectInstance(String(req.params.id)).catch(() => {});
    sessionManager.connectInstance(String(req.params.id), { forceFresh: false }).catch(() => {});
    res.json({ success: true, message: 'Reiniciando sessão do chip preservando pareamento...' });
  }

  public async sendTest(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(`SELECT id, name FROM whatsapp_instances WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      tenantId,
    ]);
    if (!rows.length) {
      throw new NotFoundError('Chip não encontrado.');
    }
    const { to, text } = req.body as z.infer<typeof sendTestSchema>;
    const targetJid = to.includes('@') ? to : `${to.replace(/\D/g, '')}@s.whatsapp.net`;
    const rt = await sessionManager.getRuntimeState(String(req.params.id));
    if (!rt?.sock || rt.status !== 'connected') {
      throw new ValidationError('Este chip precisa estar Conectado para enviar testes.');
    }
    await sendQueue.sendHumanizedText(rt.id, rt.sock, targetJid, text, { simulateTyping: true });
    await exec(`UPDATE whatsapp_instances SET daily_sent_count = daily_sent_count + 1 WHERE id = ?`, [rt.id]).catch(
      () => {}
    );
    res.json({ success: true, to: targetJid, chipName: rows[0].name });
  }

  public async connect(req: Request, res: Response): Promise<void> {
    const rows = await query<any>(`SELECT id FROM whatsapp_instances WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      req.effectiveTenantId,
    ]);
    if (!rows.length) {
      throw new NotFoundError('Chip não encontrado.');
    }
    const forceFresh = req.body?.forceFresh !== undefined ? Boolean(req.body.forceFresh) : true;
    sessionManager.connectInstance(String(req.params.id), { forceFresh }).catch(() => {});
    res.json({ success: true, message: 'Inicializando conexão limpa do chip...' });
  }

  public async pairingCode(req: Request, res: Response): Promise<void> {
    const rows = await query<any>(`SELECT id FROM whatsapp_instances WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      req.effectiveTenantId,
    ]);
    if (!rows.length) {
      throw new NotFoundError('Chip não encontrado.');
    }
    const pairingCode = await sessionManager.requestPairingCode(
      String(req.params.id),
      String(req.body?.phoneNumber || '')
    );
    res.json({ success: true, pairingCode });
  }

  public async disconnect(req: Request, res: Response): Promise<void> {
    const rows = await query<any>(`SELECT id FROM whatsapp_instances WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      req.effectiveTenantId,
    ]);
    if (!rows.length) {
      throw new NotFoundError('Chip não encontrado.');
    }
    await sessionManager.disconnectInstance(String(req.params.id));
    res.json({ success: true });
  }

  public async syncGroups(req: Request, res: Response): Promise<void> {
    const rows = await query<any>(`SELECT id FROM whatsapp_instances WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      req.effectiveTenantId,
    ]);
    if (!rows.length) {
      throw new NotFoundError('Chip não encontrado.');
    }
    try {
      const count = await sessionManager.syncGroupsForInstance(String(req.params.id));
      res.json({ success: true, count });
    } catch (err: any) {
      throw new ValidationError(err?.message || 'Erro ao sincronizar grupos do chip.');
    }
  }

  public async autoPromote(req: Request, res: Response): Promise<void> {
    const rows = await query<any>(`SELECT id FROM whatsapp_instances WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      req.effectiveTenantId,
    ]);
    if (!rows.length) {
      throw new NotFoundError('Chip não encontrado.');
    }
    const groupJids = Array.isArray(req.body?.groupJids) ? req.body.groupJids : undefined;
    try {
      const summary = await sessionManager.syncSecondaryChipToGroups({
        tenantId: req.effectiveTenantId!,
        workerInstanceId: String(req.params.id),
        groupJids,
      });
      res.json({ success: true, summary });
    } catch (err: any) {
      throw new ValidationError(err?.message || 'Erro ao promover chip.');
    }
  }

  public async remove(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const instanceId = String(req.params.id);
    const rows = await query<any>(`SELECT id FROM whatsapp_instances WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      instanceId,
      tenantId,
    ]);
    if (!rows.length) {
      throw new NotFoundError('Chip não encontrado.');
    }
    await sessionManager.disconnectInstance(instanceId).catch(() => {});
    await clearInstanceAuthState(instanceId);
    await exec(`DELETE FROM whatsapp_instances WHERE id = ? AND tenant_id = ?`, [instanceId, tenantId]);
    res.json({ success: true });
  }

  public async getGatewayConfig(req: Request, res: Response): Promise<void> {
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
  }

  public async createGatewayWebhook(req: Request, res: Response): Promise<void> {
    if (req.isImpersonating) {
      throw new ForbiddenError('Modo Admin: não é permitido gerenciar APIs/webhooks privados do usuário.');
    }
    const id = uuidv4();
    const { name, url, secret, events } = req.body || {};
    const cleanUrl = String(url || '').trim();
    if (!cleanUrl || !isSafePublicHttpUrl(cleanUrl)) {
      throw new ValidationError('URL pública HTTP/HTTPS válida obrigatória (endereços internos bloqueados).');
    }
    const encryptedSecret = secret ? cryptoService.encrypt(String(secret).trim()) : null;
    await exec(
      `INSERT INTO webhooks (id, tenant_id, name, url, secret, events_json, is_active) VALUES (?, ?, ?, ?, ?, ?, TRUE)`,
      [id, req.effectiveTenantId, name || 'Webhook OpenWA', cleanUrl, encryptedSecret, JSON.stringify(events || ['*'])]
    );
    res.json({ success: true, id });
  }

  public async deleteGatewayWebhook(req: Request, res: Response): Promise<void> {
    if (req.isImpersonating) {
      throw new ForbiddenError('Modo Admin: não é permitido gerenciar APIs/webhooks privados do usuário.');
    }
    await exec(`DELETE FROM webhooks WHERE id = ? AND tenant_id = ?`, [req.params.id, req.effectiveTenantId]);
    res.json({ success: true });
  }

  public async createGatewayApiKey(req: Request, res: Response): Promise<void> {
    if (req.isImpersonating) {
      throw new ForbiddenError('Modo Admin: não é permitido criar ou ver chaves de API do usuário.');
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
  }

  public async deleteGatewayApiKey(req: Request, res: Response): Promise<void> {
    if (req.isImpersonating) {
      throw new ForbiddenError('Modo Admin: não é permitido remover chaves de API do usuário.');
    }
    await exec(`DELETE FROM api_keys WHERE id = ? AND tenant_id = ?`, [req.params.id, req.effectiveTenantId]);
    res.json({ success: true });
  }

  public async getCirculationStatus(req: Request, res: Response): Promise<void> {
    const snapshot = await sessionManager.getCirculationSnapshot(req.effectiveTenantId!);
    res.json({ success: true, ...snapshot });
  }

  public async updateCirculationConfig(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const config = sessionManager.setCirculationConfig(tenantId, req.body || {});
    const rows = await query<any>(`SELECT global_settings_json FROM tenants WHERE id = ? LIMIT 1`, [tenantId]).catch(
      () => []
    );
    let existing: Record<string, any> = {};
    try {
      existing = rows[0]?.global_settings_json ? JSON.parse(rows[0].global_settings_json) : {};
    } catch {}
    existing.multiChipCirculation = config;
    await exec(`UPDATE tenants SET global_settings_json = ? WHERE id = ?`, [JSON.stringify(existing), tenantId]);
    res.json({ success: true, config });
  }

  public async simulateCirculation(req: Request, res: Response): Promise<void> {
    const steps = Number(req.body?.steps || 12);
    const result = await sessionManager.simulateCirculation(req.effectiveTenantId!, steps);
    res.json({ success: true, ...result });
  }

  public async updateBotProfilePicture(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const instanceId = String(req.params.id);
    const rows = await query<any>(`SELECT id, name FROM whatsapp_instances WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      instanceId,
      tenantId,
    ]);
    if (!rows.length) {
      throw new NotFoundError('Chip não encontrado.');
    }
    const rawBase64 = String(req.body?.imageBase64 || '').trim();
    if (!rawBase64) {
      throw new ValidationError('Envie a imagem em Base64 para atualizar a foto do chip.');
    }
    const rt = await sessionManager.getRuntimeState(instanceId);
    if (!rt?.sock || rt.status !== 'connected') {
      throw new ValidationError('O chip precisa estar conectado para trocar a foto de perfil.');
    }
    const cleanB64 = rawBase64.replace(/^data:image\/[^;]+;base64,/i, '');
    const imgBuf = await sharp(Buffer.from(cleanB64, 'base64'))
      .rotate()
      .resize(640, 640, { fit: 'cover' })
      .jpeg({ quality: 88 })
      .toBuffer();

    const botJid = rt.sock.user?.id || `${rt.userPhone || ''}@s.whatsapp.net`;
    await rt.sock.updateProfilePicture(botJid, imgBuf);
    res.json({ success: true, instanceId });
  }
}

export const instancesController = new InstancesController();
