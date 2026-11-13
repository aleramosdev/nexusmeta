import crypto from 'node:crypto';
import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../BD/connection.js';
import { requireActiveSubscription, requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { blockImpersonationForSecrets, gatewayRateLimiter, validateUuidParam } from '../middlewares/security.middleware.js';
import { logService } from '../services/audit/logService.js';
import { WEBHOOK_EVENT_CATALOG, webhookDispatcher } from '../services/audit/webhookDispatcher.js';
import { workflowEngine } from '../services/automation/workflowEngine.js';
import { cryptoService } from '../services/security/cryptoService.js';
import { isSafePublicHttpUrl } from '../services/security/urlSafety.js';
import { tenantService } from '../services/tenantService.js';
import { sendQueue } from '../services/whatsapp/sendQueue.js';
import { sessionManager } from '../services/whatsapp/sessionManager.js';

const router = Router();

// --- Receptor Publico de Inbound Webhooks (sem JWT; autenticado por endpointKey + secret) ---
router.post('/in/:endpointKey', gatewayRateLimiter, async (req, res) => {
  try {
    const endpointKey = String(req.params.endpointKey || '').trim();
    const rows = await query<any>(
      `SELECT * FROM inbound_webhooks WHERE endpoint_key = ? AND is_active = TRUE LIMIT 1`,
      [endpointKey]
    );
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Inbound webhook não encontrado ou inativo.' });
      return;
    }
    const inHook = rows[0];

    const op = await tenantService.isOperational(inHook.tenant_id);
    if (!op.allowed) {
      res.status(402).json({ success: false, error: op.reason || 'Assinatura inativa.' });
      return;
    }

    const providedSecret = String(
      req.headers['x-webhook-secret'] ||
        req.headers.authorization?.replace(/^Bearer\s+/i, '') ||
        req.query.secret ||
        ''
    ).trim();
    const expectedHash = inHook.secret_hash;
    const providedHash = cryptoService.sha256(providedSecret);
    if (!providedSecret || !cryptoService.timingSafeEqualHex(providedHash, expectedHash)) {
      res.status(401).json({ success: false, error: 'Secret do Inbound Webhook inválido.' });
      return;
    }

    await exec(`UPDATE inbound_webhooks SET hit_count = hit_count + 1, last_hit_at = NOW() WHERE id = ?`, [
      inHook.id,
    ]).catch(() => {});

    const payload = req.body && typeof req.body === 'object' ? req.body : {};

    if (inHook.target_action === 'send_message' && (inHook.target_group_jid || payload.to)) {
      const targetJid = String(payload.to || inHook.target_group_jid);
      const formattedJid = targetJid.includes('@') ? targetJid : `${targetJid.replace(/\D/g, '')}@s.whatsapp.net`;
      const text = String(payload.text || payload.message || '').trim();
      if (text) {
        const resolved = sessionManager.resolveSocketForGroup(inHook.tenant_id, formattedJid);
        if (resolved) {
          await sendQueue.sendHumanizedText(resolved.instanceId, resolved.sock, formattedJid, text, {
            simulateTyping: true,
          });
        }
      }
    } else if (inHook.target_action === 'broadcast_admins') {
      const tenantData = await tenantService.getById(inHook.tenant_id);
      const staffJid = tenantData?.tenant.globalSettings.globalAdminGroupJid || inHook.target_group_jid;
      const text = String(payload.text || payload.message || JSON.stringify(payload)).trim();
      if (staffJid && text) {
        const resolved = sessionManager.resolveSocketForGroup(inHook.tenant_id, staffJid);
        if (resolved) {
          await sendQueue.sendHumanizedText(resolved.instanceId, resolved.sock, staffJid, text, {
            simulateTyping: true,
          });
        }
      }
    }

    // Dispara workflow vinculado ou todos workflows com trigger.webhook_inbound
    if (inHook.target_workflow_id) {
      const wfRows = await query<any>(
        `SELECT * FROM automation_workflows WHERE id = ? AND tenant_id = ? AND is_active = TRUE LIMIT 1`,
        [inHook.target_workflow_id, inHook.tenant_id]
      );
      if (wfRows.length) {
        workflowEngine.executeWorkflow(wfRows[0], { ...payload, inboundWebhook: inHook.name }).catch(() => {});
      }
    } else {
      workflowEngine
        .triggerEvent(inHook.tenant_id, 'trigger.webhook_inbound', {
          ...payload,
          inboundWebhook: inHook.name,
          groupJid: payload.groupJid || inHook.target_group_jid || null,
        })
        .catch(() => {});
    }

    await logService.record({
      tenantId: inHook.tenant_id,
      category: 'webhook',
      severity: 'info',
      actorName: `Inbound Webhook (${inHook.name})`,
      title: `Webhook de entrada "${inHook.name}" acionado`,
      actionTaken: `inbound_${inHook.target_action}`,
      details: { endpointKey, payloadPreview: JSON.stringify(payload).slice(0, 300) },
    });

    res.json({ success: true, received: true, action: inHook.target_action });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

// --- Rotas Autenticadas do Painel ---
router.use(requireAuth);

const OUTBOUND_WEBHOOK_TEMPLATES = [
  {
    id: 'tpl-out-n8n-external',
    platform: 'n8n Externo / Make / Zapier',
    name: 'Integração Completa (Todos Eventos)',
    description: 'Envia todos os eventos do WhatsApp (mensagens, entradas, banimentos e revisões) para um Webhook externo do n8n, Make ou Zapier.',
    howToSetup: 'No n8n/Make, crie um nó Webhook de entrada, copie a URL gerada lá e cole aqui abaixo.',
    defaultName: 'Conector n8n / Make Global',
    urlPlaceholder: 'https://seu-n8n.com/webhook/nexuswa-eventos',
    events: ['*'],
    retryCount: 3,
    headers: { 'Content-Type': 'application/json', 'X-Source': 'NexusWA' },
  },
  {
    id: 'tpl-out-crm-leads',
    platform: 'RD Station / HubSpot / Pipedrive',
    name: 'Captura Automática de Novos Membros (CRM)',
    description: 'Sempre que alguém entrar em um grupo ou solicitar aprovação, envia o nome e telefone para cadastrar o lead no CRM.',
    howToSetup: 'Cole o endpoint de leads do seu CRM ou integrador (Pluga/Make). Os eventos de entrada já ficam pré-marcados.',
    defaultName: 'CRM Novos Membros',
    urlPlaceholder: 'https://api.seucrm.com/webhooks/leads',
    events: ['member.joined', 'group.join_request'],
    retryCount: 4,
    headers: { 'Content-Type': 'application/json' },
  },
  {
    id: 'tpl-out-security-discord',
    platform: 'Discord / Slack / Painel Staff',
    name: 'Central de Alertas de Segurança & Revisões REV',
    description: 'Notifica imediatamente quando uma figurinha/link gerar dúvida (REV-XXXX) ou quando alguém cair na Blacklist Universal.',
    howToSetup: 'Ideal para equipes de moderação acompanharem alertas críticos fora do WhatsApp.',
    defaultName: 'Alerta Segurança & Revisões',
    urlPlaceholder: 'https://seu-painel.com/api/security-alerts',
    events: ['moderation.review_created', 'moderation.review_decided', 'blacklist.blocked', 'moderation.action'],
    retryCount: 5,
    headers: { 'Content-Type': 'application/json' },
  },
  {
    id: 'tpl-out-chip-health',
    platform: 'Monitoramento / Uptime',
    name: 'Monitor de Saúde Multi-Chip & Comandos',
    description: 'Envia evento quando qualquer chip mudar de status (conectado/desconectado) ou quando comandos de staff forem acionados.',
    howToSetup: 'Use para disparar SMS/e-mail caso um chip desconecte durante a madrugada.',
    defaultName: 'Alerta Saúde dos Chips',
    urlPlaceholder: 'https://seu-monitor.com/whatsapp-status',
    events: ['instance.status_changed', 'command.executed'],
    retryCount: 3,
    headers: { 'Content-Type': 'application/json' },
  },
  {
    id: 'tpl-out-erp-sheets',
    platform: 'Google Sheets / Banco de Dados',
    name: 'Planilha de Auditoria de Mensagens e Ações',
    description: 'Envia todas as mensagens processadas e moderações aplicadas para alimentar relatórios no Google Sheets ou BI.',
    howToSetup: 'Publique um Google Apps Script como Web App e cole a URL gerada aqui.',
    defaultName: 'Planilha Google Sheets Log',
    urlPlaceholder: 'https://script.google.com/macros/s/SEU-ID/exec',
    events: ['message.received', 'moderation.action', 'member.joined'],
    retryCount: 2,
    headers: { 'Content-Type': 'application/json' },
  },
];

const INBOUND_WEBHOOK_TEMPLATES = [
  {
    id: 'tpl-in-hotmart',
    platform: 'Hotmart / Kiwify / Eduzz',
    name: 'Compra Aprovada -> Fluxo de Boas-Vindas VIP',
    description: 'Gera uma URL única para colar no Checkout. Quando o cliente pagar, dispara o workflow ou envia o acesso VIP no WhatsApp.',
    targetAction: 'trigger_workflow' as const,
    samplePayload: { senderPhone: '5511999998888', senderName: 'Maria Silva', product: 'Comunidade VIP', status: 'APPROVED' },
  },
  {
    id: 'tpl-in-erp-charge',
    platform: 'Asaas / Mercado Pago / ERP',
    name: 'Aviso de Cobrança ou PIX Pendente no PV',
    description: 'Permite que seu financeiro faça um POST com {"to":"5511...","text":"Seu boleto venceu"} e o bot envia humanizado.',
    targetAction: 'send_message' as const,
    samplePayload: { to: '5511999998888', text: 'Olá Maria! Sua fatura no valor de R$ 39,90 está disponível.' },
  },
  {
    id: 'tpl-in-site-alert',
    platform: 'Site / Loja Virtual / Formulário',
    name: 'Notificar Grupo da Equipe (Staff) sobre Novo Pedido',
    description: 'Toda vez que alguém preencher um formulário no seu site, o NexusWA publica o aviso direto no grupo interno dos administradores.',
    targetAction: 'broadcast_admins' as const,
    samplePayload: { text: 'Novo orçamento recebido no site: João Pedro (11) 98888-7777 - Plano Pro.' },
  },
  {
    id: 'tpl-in-typeform-lead',
    platform: 'Typeform / Tally / Elementor',
    name: 'Boas-Vindas Instantânea Pós-Formulário',
    description: 'Ao enviar formulário de inscrição, dispara mensagem no WhatsApp do lead confirmando o recebimento.',
    targetAction: 'send_message' as const,
    samplePayload: { to: '5521988887777', text: 'Recebemos seu cadastro com sucesso! Em instantes enviaremos os próximos passos.' },
  },
];

router.get('/catalog', (_req, res) => {
  res.json({
    success: true,
    events: WEBHOOK_EVENT_CATALOG,
    outboundTemplates: OUTBOUND_WEBHOOK_TEMPLATES,
    inboundTemplates: INBOUND_WEBHOOK_TEMPLATES,
  });
});

router.get('/gateway-keys', async (req, res) => {
  try {
    if (req.isImpersonating) {
      res.json({ success: true, apiAccessRestricted: true, keys: [] });
      return;
    }
    const rows = await query<any>(
      `SELECT id, name, key_prefix, is_active, last_used_at, created_at FROM api_keys WHERE tenant_id = ? ORDER BY created_at DESC`,
      [req.effectiveTenantId]
    );
    res.json({
      success: true,
      apiAccessRestricted: false,
      keys: rows.map((k) => ({
        id: k.id,
        name: k.name,
        prefix: k.key_prefix,
        isActive: Boolean(k.is_active),
        lastUsedAt: k.last_used_at,
        createdAt: k.created_at,
      })),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/gateway-keys', blockImpersonationForSecrets, requireRole('SUPER_ADMIN', 'TENANT_OWNER'), async (req, res) => {
  try {
    const id = uuidv4();
    const name = String(req.body?.name || 'API Gateway Key').trim();
    const rawKey = `nwa_live_${crypto.randomBytes(24).toString('hex')}`;
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
    const keyPrefix = rawKey.slice(0, 14);
    await exec(
      `INSERT INTO api_keys (id, tenant_id, name, key_hash, key_prefix, is_active) VALUES (?, ?, ?, ?, ?, TRUE)`,
      [id, req.effectiveTenantId, name, keyHash, keyPrefix]
    );
    res.json({ success: true, id, rawKey, prefix: keyPrefix });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.delete(
  '/gateway-keys/:id',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  async (req, res) => {
    try {
      await exec(`DELETE FROM api_keys WHERE id = ? AND tenant_id = ?`, [req.params.id, req.effectiveTenantId]);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  }
);

router.get('/outbound', async (req, res) => {
  try {
    if (req.isImpersonating) {
      res.json({ success: true, apiAccessRestricted: true, webhooks: [] });
      return;
    }
    const rows = await query<any>(`SELECT * FROM webhooks WHERE tenant_id = ? ORDER BY created_at DESC`, [
      req.effectiveTenantId,
    ]);
    res.json({
      success: true,
      apiAccessRestricted: false,
      webhooks: rows.map((w) => ({
        id: w.id,
        name: w.name,
        url: w.url,
        hasSecret: Boolean(w.secret),
        headers: (() => {
          try {
            return JSON.parse(w.headers_json || '{}');
          } catch {
            return {};
          }
        })(),
        events: (() => {
          try {
            return JSON.parse(w.events_json || '["*"]');
          } catch {
            return ['*'];
          }
        })(),
        retryCount: Number(w.retry_count || 3),
        failureCount: Number(w.failure_count || 0),
        lastStatusCode: w.last_status_code,
        lastDeliveryAt: w.last_delivery_at,
        isActive: Boolean(w.is_active),
        createdAt: w.created_at,
      })),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/outbound', blockImpersonationForSecrets, requireRole('SUPER_ADMIN', 'TENANT_OWNER'), async (req, res) => {
  try {
    const b = req.body || {};
    const url = String(b.url || '').trim();
    if (!url || !isSafePublicHttpUrl(url)) {
      res.status(400).json({ success: false, error: 'Informe uma URL pública HTTP/HTTPS válida (endereços locais ou privados são bloqueados).' });
      return;
    }
    const id = uuidv4();
    const plainSecret = b.secret ? String(b.secret).trim() : cryptoService.generateToken('whsec', 16);
    const encSecret = cryptoService.encrypt(plainSecret);
    const events = Array.isArray(b.events) && b.events.length ? b.events : ['*'];
    const headersJson = JSON.stringify(b.headers && typeof b.headers === 'object' ? b.headers : {});

    await exec(
      `INSERT INTO webhooks (id, tenant_id, name, url, secret, headers_json, events_json, retry_count, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE)`,
      [
        id,
        req.effectiveTenantId,
        String(b.name || 'Webhook NexusWA').trim(),
        url,
        encSecret,
        headersJson,
        JSON.stringify(events),
        Math.min(3, Math.max(1, Number(b.retryCount || 3))),
      ]
    );

    res.json({ success: true, id, secretPreview: plainSecret });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.patch(
  '/outbound/:id',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  async (req, res) => {
    try {
      const tenantId = req.effectiveTenantId!;
      const rows = await query<any>(`SELECT * FROM webhooks WHERE id = ? AND tenant_id = ? LIMIT 1`, [
        req.params.id,
        tenantId,
      ]);
      if (!rows.length) {
        res.status(404).json({ success: false, error: 'Webhook não encontrado.' });
        return;
      }
      const cur = rows[0];
      const b = req.body || {};
      const nextUrl = b.url !== undefined ? String(b.url).trim() : cur.url;
      if (b.url !== undefined && !isSafePublicHttpUrl(nextUrl)) {
        res.status(400).json({ success: false, error: 'Informe uma URL pública HTTP/HTTPS válida (endereços locais ou privados são bloqueados).' });
        return;
      }
      const nextSecret =
        b.secret !== undefined
          ? String(b.secret).trim()
            ? cryptoService.encrypt(String(b.secret).trim())
            : null
          : cur.secret;

      await exec(
        `UPDATE webhooks
         SET name = ?, url = ?, secret = ?, headers_json = ?, events_json = ?, retry_count = ?, is_active = ?
         WHERE id = ? AND tenant_id = ?`,
        [
          b.name !== undefined ? String(b.name).trim() : cur.name,
          nextUrl,
          nextSecret,
          b.headers !== undefined ? JSON.stringify(b.headers || {}) : cur.headers_json,
          Array.isArray(b.events) ? JSON.stringify(b.events) : cur.events_json,
          b.retryCount !== undefined ? Math.min(3, Math.max(1, Number(b.retryCount))) : cur.retry_count,
          b.isActive !== undefined ? Boolean(b.isActive) : Boolean(cur.is_active),
          req.params.id,
          tenantId,
        ]
      );
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  }
);

router.post(
  '/outbound/:id/test',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireActiveSubscription,
  async (req, res) => {
    try {
      const rows = await query<any>(`SELECT * FROM webhooks WHERE id = ? AND tenant_id = ? LIMIT 1`, [
        req.params.id,
        req.effectiveTenantId,
      ]);
      if (!rows.length) {
        res.status(404).json({ success: false, error: 'Webhook não encontrado.' });
        return;
      }
      const result = await webhookDispatcher.deliverToHook(
        rows[0],
        'webhook.test_ping',
        {
          message: 'Ping de teste enviado pelo Hub de Webhooks NexusWA',
          tester: req.user!.username,
        },
        1
      );
      res.json({ success: true, result });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  }
);

router.delete(
  '/outbound/:id',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  async (req, res) => {
    try {
      await exec(`DELETE FROM webhooks WHERE id = ? AND tenant_id = ?`, [req.params.id, req.effectiveTenantId]);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  }
);

// --- Historico de Entregas e Replay ---
router.get('/deliveries', async (req, res) => {
  try {
    if (req.isImpersonating) {
      res.json({ success: true, apiAccessRestricted: true, deliveries: [] });
      return;
    }
    const rows = await query<any>(
      `SELECT d.*, w.name AS webhook_name, w.url AS webhook_url
       FROM webhook_deliveries d
       LEFT JOIN webhooks w ON w.id = d.webhook_id
       WHERE d.tenant_id = ?
       ORDER BY d.created_at DESC
       LIMIT 100`,
      [req.effectiveTenantId]
    );
    res.json({ success: true, apiAccessRestricted: false, deliveries: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/deliveries/:id/replay', blockImpersonationForSecrets, validateUuidParam('id'), async (req, res) => {
  try {
    const dRows = await query<any>(`SELECT * FROM webhook_deliveries WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      req.effectiveTenantId,
    ]);
    if (!dRows.length) {
      res.status(404).json({ success: false, error: 'Entrega não encontrada.' });
      return;
    }
    const hRows = await query<any>(`SELECT * FROM webhooks WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      dRows[0].webhook_id,
      req.effectiveTenantId,
    ]);
    if (!hRows.length) {
      res.status(404).json({ success: false, error: 'Webhook de origem não existe mais.' });
      return;
    }
    let parsedPayload: any = {};
    try {
      parsedPayload = JSON.parse(dRows[0].payload_json || '{}')?.data || {};
    } catch {}
    const result = await webhookDispatcher.deliverToHook(hRows[0], dRows[0].event_name, parsedPayload, 1);
    res.json({ success: true, result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

// --- Inbound Webhooks CRUD ---
router.get('/inbound', async (req, res) => {
  try {
    if (req.isImpersonating) {
      res.json({ success: true, apiAccessRestricted: true, inbound: [] });
      return;
    }
    const rows = await query<any>(`SELECT * FROM inbound_webhooks WHERE tenant_id = ? ORDER BY created_at DESC`, [
      req.effectiveTenantId,
    ]);
    res.json({
      success: true,
      apiAccessRestricted: false,
      inbound: rows.map((r) => ({
        id: r.id,
        name: r.name,
        endpointKey: r.endpoint_key,
        targetAction: r.target_action,
        targetWorkflowId: r.target_workflow_id,
        targetGroupJid: r.target_group_jid,
        isActive: Boolean(r.is_active),
        hitCount: Number(r.hit_count || 0),
        lastHitAt: r.last_hit_at,
        createdAt: r.created_at,
      })),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/inbound', blockImpersonationForSecrets, requireRole('SUPER_ADMIN', 'TENANT_OWNER'), async (req, res) => {
  try {
    const b = req.body || {};
    const id = uuidv4();
    const endpointKey = `in_${crypto.randomBytes(10).toString('hex')}`;
    const rawSecret = cryptoService.generateToken('insec', 20);
    const secretHash = cryptoService.sha256(rawSecret);

    await exec(
      `INSERT INTO inbound_webhooks (
        id, tenant_id, name, endpoint_key, secret_hash, target_action, target_workflow_id, target_group_jid, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE)`,
      [
        id,
        req.effectiveTenantId,
        String(b.name || 'Gatilho Externo').trim(),
        endpointKey,
        secretHash,
        ['trigger_workflow', 'send_message', 'broadcast_admins'].includes(String(b.targetAction))
          ? String(b.targetAction)
          : 'trigger_workflow',
        b.targetWorkflowId || null,
        b.targetGroupJid || null,
      ]
    );

    res.json({
      success: true,
      id,
      endpointKey,
      rawSecret,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.delete(
  '/inbound/:id',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  async (req, res) => {
    try {
      await exec(`DELETE FROM inbound_webhooks WHERE id = ? AND tenant_id = ?`, [req.params.id, req.effectiveTenantId]);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  }
);

export default router;
