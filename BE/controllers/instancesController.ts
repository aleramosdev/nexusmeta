import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { ForbiddenError, NotFoundError, ValidationError } from '../middlewares/http.middleware.js';
import { auditRepository } from '../repositories/auditRepository.js';
import { instancesRepository } from '../repositories/instancesRepository.js';
import { tenantRepository } from '../repositories/tenantRepository.js';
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
      const count = await instancesRepository.countByTenant(tenantId);
      const maxChips = data?.plan?.maxChips || 1;
      if (count >= maxChips) {
        throw new ForbiddenError(
          `Seu plano atual permite no máximo ${maxChips} chip(s). Faça upgrade para adicionar mais chips.`
        );
      }
    }

    if (role === 'PRIMARY') {
      await instancesRepository.setAllWorkersForTenant(tenantId);
    }

    const id = uuidv4();
    await instancesRepository.createInstance({ id, tenantId, name, role });

    const rt = await sessionManager.getRuntimeState(id);
    res.json({ success: true, instance: rt ? sessionManager.getPublicStatus(rt) : { id, name, role } });
  }

  public async update(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const found = await instancesRepository.findIdForTenant(String(req.params.id), tenantId);
    if (!found) {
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
    const existingWarmupStartedAt = await instancesRepository.findWarmupStartedAt(String(req.params.id));
    const shouldStartWarmup = warmupEnabled === true && !existingWarmupStartedAt;
    await instancesRepository.updateInstanceFields({
      id: String(req.params.id),
      tenantId,
      name: name ?? null,
      role: role ?? null,
      dailyLimit: dailyLimit !== undefined ? Math.max(10, Number(dailyLimit)) : null,
      minDelayMs: minDelayMs !== undefined ? Math.max(500, Number(minDelayMs)) : null,
      maxDelayMs: maxDelayMs !== undefined ? Math.max(800, Number(maxDelayMs)) : null,
      autoSyncOnConnect: autoSyncOnConnect !== undefined ? Boolean(autoSyncOnConnect) : null,
      autoFailover: autoFailover !== undefined ? Boolean(autoFailover) : null,
      warmupEnabled: warmupEnabled !== undefined ? Boolean(warmupEnabled) : null,
      shouldStartWarmup,
      failoverPriority: failoverPriority !== undefined ? Math.max(1, Math.min(99, Number(failoverPriority))) : null,
      notes: notes !== undefined ? String(notes) : null,
    });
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
    const found = await instancesRepository.findIdForTenant(String(req.params.id), req.effectiveTenantId!);
    if (!found) {
      throw new NotFoundError('Chip não encontrado.');
    }
    await sessionManager.disconnectInstance(String(req.params.id)).catch(() => {});
    sessionManager.connectInstance(String(req.params.id), { forceFresh: false }).catch(() => {});
    res.json({ success: true, message: 'Reiniciando sessão do chip preservando pareamento...' });
  }

  public async sendTest(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const found = await instancesRepository.findIdForTenant(String(req.params.id), tenantId);
    if (!found) {
      throw new NotFoundError('Chip não encontrado.');
    }
    const { to, text } = req.body as z.infer<typeof sendTestSchema>;
    const targetJid = to.includes('@') ? to : `${to.replace(/\D/g, '')}@s.whatsapp.net`;
    const rt = await sessionManager.getRuntimeState(String(req.params.id));
    if (!rt?.sock || rt.status !== 'connected') {
      throw new ValidationError('Este chip precisa estar Conectado para enviar testes.');
    }
    await sendQueue.sendHumanizedText(rt.id, rt.sock, targetJid, text, { simulateTyping: true });
    await instancesRepository.incrementDailySentCount(rt.id).catch(() => {});
    res.json({ success: true, to: targetJid, chipName: found.name });
  }

  public async connect(req: Request, res: Response): Promise<void> {
    const found = await instancesRepository.findIdForTenant(String(req.params.id), req.effectiveTenantId!);
    if (!found) {
      throw new NotFoundError('Chip não encontrado.');
    }
    const forceFresh = req.body?.forceFresh !== undefined ? Boolean(req.body.forceFresh) : true;
    sessionManager.connectInstance(String(req.params.id), { forceFresh }).catch(() => {});
    res.json({ success: true, message: 'Inicializando conexão limpa do chip...' });
  }

  public async pairingCode(req: Request, res: Response): Promise<void> {
    const found = await instancesRepository.findIdForTenant(String(req.params.id), req.effectiveTenantId!);
    if (!found) {
      throw new NotFoundError('Chip não encontrado.');
    }
    const pairingCode = await sessionManager.requestPairingCode(
      String(req.params.id),
      String(req.body?.phoneNumber || '')
    );
    res.json({ success: true, pairingCode });
  }

  public async disconnect(req: Request, res: Response): Promise<void> {
    const found = await instancesRepository.findIdForTenant(String(req.params.id), req.effectiveTenantId!);
    if (!found) {
      throw new NotFoundError('Chip não encontrado.');
    }
    await sessionManager.disconnectInstance(String(req.params.id));
    res.json({ success: true });
  }

  public async syncGroups(req: Request, res: Response): Promise<void> {
    const found = await instancesRepository.findIdForTenant(String(req.params.id), req.effectiveTenantId!);
    if (!found) {
      throw new NotFoundError('Chip não encontrado.');
    }
    try {
      const report = await sessionManager.syncGroupsWithReport(String(req.params.id));
      res.json({ success: true, count: report.totalGroups, ...report });
    } catch (err: any) {
      throw new ValidationError(err?.message || 'Erro ao sincronizar grupos do chip.');
    }
  }

  public async autoPromote(req: Request, res: Response): Promise<void> {
    const found = await instancesRepository.findIdForTenant(String(req.params.id), req.effectiveTenantId!);
    if (!found) {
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
    const found = await instancesRepository.findIdForTenant(instanceId, tenantId);
    if (!found) {
      throw new NotFoundError('Chip não encontrado.');
    }
    await sessionManager.disconnectInstance(instanceId).catch(() => {});
    await clearInstanceAuthState(instanceId);
    await instancesRepository.deleteById(instanceId, tenantId);
    await sessionManager.cleanupDeletedInstanceGroups(tenantId, instanceId).catch(() => {});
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
    const webhooks = await auditRepository.listWebhooks(req.effectiveTenantId!);
    const apiKeys = await auditRepository.listApiKeys(req.effectiveTenantId!);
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
    await auditRepository.createWebhook({
      id,
      tenantId: req.effectiveTenantId!,
      name: name || 'Webhook OpenWA',
      url: cleanUrl,
      secret: encryptedSecret,
      headersJson: '{}',
      eventsJson: JSON.stringify(events || ['*']),
      retryCount: 3,
    });
    res.json({ success: true, id });
  }

  public async deleteGatewayWebhook(req: Request, res: Response): Promise<void> {
    if (req.isImpersonating) {
      throw new ForbiddenError('Modo Admin: não é permitido gerenciar APIs/webhooks privados do usuário.');
    }
    await auditRepository.deleteWebhook(req.params.id, req.effectiveTenantId!);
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
    await auditRepository.createApiKey({
      id,
      tenantId: req.effectiveTenantId!,
      name: req.body?.name || 'Chave Gateway REST',
      keyHash,
      keyPrefix,
    });
    res.json({ success: true, id, rawKey, keyPrefix });
  }

  public async deleteGatewayApiKey(req: Request, res: Response): Promise<void> {
    if (req.isImpersonating) {
      throw new ForbiddenError('Modo Admin: não é permitido remover chaves de API do usuário.');
    }
    await auditRepository.deleteApiKey(req.params.id, req.effectiveTenantId!);
    res.json({ success: true });
  }

  public async getCirculationStatus(req: Request, res: Response): Promise<void> {
    const snapshot = await sessionManager.getCirculationSnapshot(req.effectiveTenantId!);
    res.json({ success: true, ...snapshot });
  }

  public async updateCirculationConfig(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const config = sessionManager.setCirculationConfig(tenantId, req.body || {});
    const gsJson = await tenantRepository.getGlobalSettingsJson(tenantId).catch(() => null);
    let existing: Record<string, any> = {};
    try {
      existing = gsJson ? JSON.parse(gsJson) : {};
    } catch {}
    existing.multiChipCirculation = config;
    await tenantRepository.updateGlobalSettingsJson(tenantId, JSON.stringify(existing));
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
    const found = await instancesRepository.findIdForTenant(instanceId, tenantId);
    if (!found) {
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
