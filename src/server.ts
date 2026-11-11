import express, { Request, Response } from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { storage, DEFAULT_GROUP_SECURITY_CONFIG } from './services/storage.js';
import { AI_PROVIDERS } from './services/ai/providers.js';
import { aiAnalyzer } from './services/ai/analyzer.js';
import { whatsapp } from './services/whatsapp.js';
import { automation } from './services/automation.js';
import type { WhatsAppGroupTarget } from './types/index.js';
import authRouter from './modules/auth/auth.routes.js';
import userRouter from './modules/users/user.routes.js';
import auditRouter from './modules/audit/audit.routes.js';
import { apiGatewayRouter } from './modules/apiGateway/router.js';
import { ProxyManagerService } from './services/proxyManager.js';
import { InstancePoolService } from './services/instancePool.js';
import { whatsappSessionManager } from './services/whatsappSessionManager.js';
import { AlertNotificationService } from './services/alertNotification.js';
import { ApiKeyService } from './services/apiKeyService.js';
import { BlacklistManager } from './services/blacklistManager.js';
import { securityHeaders, intrusionDetection, blockSensitiveFiles } from './middlewares/security.js';
import { apiLimiter } from './middlewares/rateLimiter.js';
import { requireAuth, requireAuthWithBillingAccess } from './middlewares/auth.js';
import { whatsappCloudService } from './services/whatsappCloud.service.js';
import { emailProvidersService } from './services/emailProviders.service.js';
import { twilioService } from './services/twilio.service.js';
import { notificationService } from './services/notification.service.js';
import { metaSocialService } from './services/metaSocial.service.js';
import { mercadopagoService } from './services/mercadopago.service.js';
import { unifiedPaymentService } from './services/unifiedPayment.service.js';
import { abandonedCheckoutService } from './services/abandonedCheckout.service.js';
import { chipWarmupEngine } from './services/chipWarmupEngine.service.js';
import { mediaHashService } from './services/mediaHash.service.js';
import { mirofishSwarmService } from './services/mirofishSwarm.service.js';
import { isDbConnected, query as dbQuery } from './database/connection.js';
import crypto from 'node:crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function createServer() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(blockSensitiveFiles);
  const allowedOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.use(cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : false,
    credentials: true,
  }));
  app.use(express.json({
    limit: '10mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  }));
  app.use(express.urlencoded({ extended: false }));
  app.use(securityHeaders);
  app.use(intrusionDetection);
  app.use('/api', apiLimiter);

  // --- Healthcheck Público para Google Cloud Run / Load Balancer ---
  app.get('/api/health', async (_req: Request, res: Response) => {
    let mysqlHealthy = false;
    try {
      await dbQuery('SELECT 1');
      mysqlHealthy = true;
    } catch {
      mysqlHealthy = false;
    }
    const waStatus = whatsapp.getStatus();
    res.status(200).json({
      success: true,
      status: 'ok',
      service: 'botwhatsapp-meta-saas',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      dependencies: {
        mysql: mysqlHealthy ? 'ok' : 'degraded',
        whatsapp: waStatus.status,
      },
    });
  });

  const publicDir = path.resolve(__dirname, '../public');
  app.use(express.static(publicDir));

  // --- API Gateway Nativa (OpenAPI / Swagger / Inbound Webhooks) ---
  app.use('/api/v1', apiGatewayRouter);

  // --- Rotas de Autenticacao e Gerenciamento de Usuarios ---
  app.use('/api/auth', authRouter);
  app.use('/api/users', userRouter);
  app.use('/api/security/audit-logs', auditRouter);

  // --- Webhooks Oficiais de Notificacoes Externas (Meta WhatsApp Cloud & Twilio SMS) ---
  app.get('/api/whatsapp-cloud/webhook', (req: Request, res: Response) => {
    const mode = req.query['hub.mode'] as string;
    const token = req.query['hub.verify_token'] as string;
    const challenge = req.query['hub.challenge'] as string;

    const verified = whatsappCloudService.verifyWebhook(mode, token, challenge);
    if (verified) {
      return res.status(200).send(verified);
    }
    return res.status(403).send('Forbidden');
  });

  app.post('/api/whatsapp-cloud/webhook', async (req: any, res: Response) => {
    const sig = req.headers['x-hub-signature-256'] as string | undefined;
    const rawBody = req.rawBody || JSON.stringify(req.body || {});
    if (!whatsappCloudService.verifyWebhookSignature(rawBody, sig)) {
      return res.status(401).json({ error: 'Assinatura X-Hub-Signature-256 invalida.' });
    }
    whatsappCloudService.handleWebhookPayload(req.body);

    // Processa eventos de comentarios do Instagram & Facebook Page (Comment-to-DM Engine v27.0)
    try {
      const entries = Array.isArray(req.body?.entry) ? req.body.entry : [];
      for (const entry of entries) {
        const changes = Array.isArray(entry?.changes) ? entry.changes : [];
        for (const ch of changes) {
          if (ch.field === 'comments' && ch.value?.text) {
            await metaSocialService.processCommentEvent({
              platform: 'instagram',
              commentId: ch.value.id,
              postId: ch.value.media?.id,
              username: ch.value.from?.username || 'seguidor_ig',
              commentText: ch.value.text,
            });
          } else if (ch.field === 'feed' && ch.value?.item === 'comment' && ch.value?.message) {
            await metaSocialService.processCommentEvent({
              platform: 'facebook',
              commentId: ch.value.comment_id,
              postId: ch.value.post_id,
              username: ch.value.from?.name || 'seguidor_fb',
              commentText: ch.value.message,
            });
          }
        }
      }
    } catch (e: any) {
      console.warn('[Meta Comment-to-DM Webhook]', e?.message);
    }

    res.status(200).json({ status: 'ok' });
  });

  // Callback OAuth 2.0 Oficial do Botao "Continuar com o Facebook" (Graph API v27.0)
  app.get('/api/meta-social/oauth/callback', async (req: Request, res: Response) => {
    const code = req.query.code as string | undefined;
    const errorMsg = (req.query.error_description as string) || (req.query.error as string);
    const originUrl = `${req.protocol}://${req.get('host')}`;

    if (errorMsg || !code) {
      return res.status(400).send(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Conexão Meta</title></head>
        <body style="font-family:-apple-system,sans-serif;background:#090c12;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;">
          <div style="background:#111827;padding:32px;border-radius:20px;border:1px solid #374151;max-width:420px;text-align:center;">
            <h2 style="margin-top:0;color:#f87171;">Autorização Cancelada</h2>
            <p style="font-size:14px;color:#9ca3af;">${escapeHtml(errorMsg || 'Código de autorização OAuth não recebido.')}</p>
            <button onclick="window.close()" style="margin-top:16px;background:#2563eb;color:#fff;border:none;padding:10px 20px;border-radius:10px;cursor:pointer;font-weight:600;">Fechar Janela</button>
          </div>
        </body></html>`);
    }

    try {
      const result = await metaSocialService.handleOAuthCodeCallback(code, originUrl);
      return res.status(200).send(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Meta Conectada!</title></head>
        <body style="font-family:-apple-system,sans-serif;background:#090c12;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;">
          <div style="background:#111827;padding:32px;border-radius:20px;border:1px solid #10b981;max-width:420px;text-align:center;">
            <h2 style="margin-top:0;color:#34d399;">Conectado com Sucesso!</h2>
            <p style="font-size:14px;color:#d1d5db;">${result.discoveredAccounts.length} página(s)/Instagram descoberto(s) e vinculado(s) via Graph API v27.0.</p>
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'META_OAUTH_SUCCESS', accountsCount: ${result.discoveredAccounts.length} }, '*');
                setTimeout(() => window.close(), 1200);
              }
            </script>
          </div>
        </body></html>`);
    } catch (err: any) {
      return res.status(400).send(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Erro OAuth Meta</title></head>
        <body style="font-family:-apple-system,sans-serif;background:#090c12;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;">
          <div style="background:#111827;padding:32px;border-radius:20px;border:1px solid #ef4444;max-width:420px;text-align:center;">
            <h2 style="margin-top:0;color:#f87171;">Falha na Troca de Token</h2>
            <p style="font-size:13px;color:#9ca3af;">${escapeHtml(err?.message || 'Erro desconhecido')}</p>
            <button onclick="window.close()" style="margin-top:16px;background:#2563eb;color:#fff;border:none;padding:10px 20px;border-radius:10px;cursor:pointer;font-weight:600;">Fechar Janela</button>
          </div>
        </body></html>`);
    }
  });

  app.post('/api/twilio/webhook', (req: Request, res: Response) => {
    const signature = req.headers['x-twilio-signature'] as string | undefined;
    const webhookUrl = process.env.TWILIO_WEBHOOK_URL || `${req.protocol}://${req.get('host')}${req.originalUrl}`;
    if (!twilioService.verifyWebhookSignature(webhookUrl, req.body || {}, signature)) {
      return res.status(401).json({ error: 'Assinatura do webhook Twilio invalida.' });
    }
    const { MessageSid, MessageStatus, To } = req.body || {};
    console.log(`[Twilio Webhook Callback] SMS SID: ${MessageSid} para ${To}, status: ${MessageStatus}`);
    res.type('text/xml').send('<Response></Response>');
  });

  // --- Protecao de Endpoints com Sessao Criptografada Obrigatoria ---
  app.use('/api/config', requireAuth);
  app.use('/api/promotions', requireAuth);
  app.use('/api/targets', requireAuth);
  app.use('/api/target-lists', requireAuth);
  app.use('/api/lists', requireAuth);
  app.use('/api/queue', requireAuth);
  app.use('/api/history', requireAuth);
  app.use('/api/analytics', requireAuth);
  app.use('/api/notifications', requireAuth);
  app.use('/api/automation', requireAuth);
  app.use('/api/whatsapp', requireAuth);
  app.use('/api/group-admin', requireAuth);
  app.use('/api/ai', requireAuth);
  app.use('/api/setup', requireAuth);
  app.use('/api/proxies', requireAuth);
  app.use('/api/instances', requireAuth);
  app.use('/api/system-notifications', requireAuth);
  app.use('/api/api-keys', requireAuth);
  app.use('/api/scheduler', requireAuth);
  app.use('/api/backup', requireAuth);
  app.use('/api/meta-social', requireAuth);
  app.use('/api/whatsapp-cloud/compliance', requireAuth);
  app.use('/api/swarm', requireAuth);
  app.use('/api/media-hashes', requireAuth);


  // --- Rotas do Assistente de Primeiro Acesso (Setup Wizard) ---
  app.post('/api/setup/ai-optimize', async (req, res) => {
    try {
      const { enabledFeatures } = req.body;
      const result = await aiAnalyzer.optimizeSystemSetup({ enabledFeatures: enabledFeatures || {} });
      res.json({ success: true, optimized: result });
    } catch (err: any) {
      console.error('[Setup AI Optimize Error]', err);
      res.status(500).json({ success: false, error: err.message || 'Falha ao calibrar com IA.' });
    }
  });

  app.post('/api/setup/complete', async (req, res) => {
    try {
      const { appConfig, groupSecurityConfig } = req.body;
      let updatedCfg;
      if (appConfig) {
        updatedCfg = storage.updateConfig({
          ...appConfig,
          systemSetupCompleted: true,
        });
      } else {
        updatedCfg = storage.updateConfig({ systemSetupCompleted: true });
      }

      let updatedSec;
      if (groupSecurityConfig) {
        const currentSec = storage.getGroupSecurityConfig();
        updatedSec = {
          ...currentSec,
          ...groupSecurityConfig,
        };
        storage.saveGroupSecurityConfig(updatedSec);
      } else {
        updatedSec = storage.getGroupSecurityConfig();
      }

      res.json({
        success: true,
        message: 'Configuracao inicial concluida com sucesso.',
        config: updatedCfg,
        groupSecurityConfig: updatedSec,
      });
    } catch (err: any) {
      console.error('[Setup Complete Error]', err);
      res.status(500).json({ success: false, error: err.message || 'Falha ao salvar configuracao inicial.' });
    }
  });

  app.post('/api/setup/reset', (req, res) => {
    try {
      const updated = storage.updateConfig({ systemSetupCompleted: false });
      res.json({ success: true, message: 'Assistente de configuracao reiniciado.', config: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // --- Rotas de Configuração Geral (Multi-Tenancy & Isolamento Seguro) ---
  app.get('/api/config', (req, res) => {
    let config = storage.getConfig(req.tenantUserId);
    if (req.isThirdPartyTenant) {
      config = storage.maskSensitiveConfig(config);
    }
    res.json({ success: true, config, ...config });
  });

  app.post('/api/config', (req, res) => {
    try {
      const payload = req.body?.config || req.body;
      const updated = storage.updateConfig(payload, req.tenantUserId);
      let responseConfig = updated;
      if (req.isThirdPartyTenant) {
        responseConfig = storage.maskSensitiveConfig(updated);
      }
      res.json({ success: true, config: responseConfig, ...responseConfig });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  // --- Rotas de Provedores de IA ---
  app.get('/api/ai/providers', (req, res) => {
    res.json(AI_PROVIDERS);
  });

  app.post('/api/ai/test', async (req, res) => {
    try {
      const config = storage.getConfig(req.tenantUserId);
      const targetProvider = (req.body.providerId || req.body.provider || config.ai.activeProvider || 'gemini') as any;
      const provConfig = (config.ai.providers as any)[targetProvider] || {};
      const targetApiKey = req.body.apiKey || provConfig.apiKey;
      const targetModel = req.body.model || provConfig.customModel || provConfig.model;
      const targetBaseURL = req.body.baseURL || provConfig.baseURL;
      const targetPlanType = req.body.planType || provConfig.planType;
      const targetReasoningEffort = req.body.reasoningEffort || provConfig.reasoningEffort;

      const prompt = req.body.prompt;
      if (prompt && typeof prompt === 'string' && prompt.trim().length > 0) {
        const text = await aiAnalyzer.generateRawText(prompt.trim(), {
          provider: targetProvider,
          model: targetModel,
          apiKey: targetApiKey,
          reasoningEffort: targetReasoningEffort,
        });
        return res.json({ success: true, result: text, message: 'Resposta gerada com sucesso pela IA.' });
      }

      const result = await aiAnalyzer.testProviderConnection(targetProvider, targetApiKey, targetModel, targetBaseURL, targetPlanType);
      res.json({
        ...result,
        result: result.message,
      });
    } catch (err: any) {
      console.error('[AI Test Error]', err);
      res.status(500).json({ success: false, message: err.message || 'Falha ao processar teste com a IA.', error: err.message });
    }
  });

  // Auditoria Semantica e de Seguranca Aprofundada em Todos os Grupos Cadastrados
  app.get('/api/ai/deep-audit-groups', async (req, res) => {
    try {
      const targets = storage.getTargets(req.tenantUserId);
      const report = await aiAnalyzer.deepAuditAllGroups(targets);
      res.json({ success: true, report });
    } catch (err: any) {
      console.error('[Deep Audit Error]', err);
      res.status(500).json({ success: false, error: err.message || 'Falha ao executar auditoria minuciosa dos grupos.' });
    }
  });

  // Segmentacao e Criacao Automatica de Listas e Janelas de Horarios por IA
  app.post('/api/ai/auto-generate-lists', async (req, res) => {
    try {
      const targets = storage.getTargets(req.tenantUserId);
      const { maxGroupsPerList, applyDirectly } = req.body;
      const result = await aiAnalyzer.autoGenerateNicheLists(targets, { maxGroupsPerList });
      if (applyDirectly && result.lists.length > 0) {
        storage.saveScheduleLists(result.lists, req.tenantUserId);
      }
      res.json({ ...result, applied: Boolean(applyDirectly) });
    } catch (err: any) {
      console.error('[AI Auto-Generate Lists Error]', err);
      res.status(500).json({ success: false, error: err.message || 'Falha ao gerar listas por IA.' });
    }
  });

  // --- Rotas de Conformidade Jurídica, Transparência & LGPD ---
  const COMPLIANCE_INFO = {
    companyName: process.env.COMPANY_NAME || 'BotWhatsApp Meta SaaS & Automacao',
    cnpj: process.env.COMPANY_DOCUMENT || 'Plataforma Oficial Registrada',
    address: process.env.COMPANY_ADDRESS || 'Operacao Cloud Brasil (Google Cloud SouthAmerica-East1)',
    dpoEmail: process.env.DPO_EMAIL || 'ale.ramos.oliveira@hotmail.com',
    dpoName: process.env.DPO_NAME || 'Alexandre Ramos Oliveira (Encarregado LGPD)',
    privacyPolicyVersion: '3.0 (Producao Oficial)',
    termsVersion: '3.0',
    refundWindowDays: 7,
    dataMinimizationPolicy: 'O sistema coleta e processa estritamente os identificadores de telefonia e mensagens necessarios para o funcionamento das rotinas de publicacao e seguranca, sem comercializacao ou repasse a terceiros.',
    wcagLevel: 'WCAG 2.1 Nivel AA',
    copyrightNotice: 'Copyright 2026 BotWhatsApp. Todos os direitos reservados.',
  };

  app.get('/api/compliance/info', (req, res) => {
    res.json({ success: true, compliance: COMPLIANCE_INFO });
  });

  app.post('/api/compliance/lgpd-request', async (req, res) => {
    try {
      const { name, email, phone, requestType, message } = req.body;
      if (!name || !email || !requestType) {
        return res.status(400).json({ success: false, error: 'Nome, E-mail e Tipo de Solicitacao sao obrigatorios.' });
      }

      const protocol = 'LGPD-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).substring(2, 6).toUpperCase();
      const lgpdFilePath = path.resolve(process.cwd(), 'data/lgpd_requests.json');
      if (!fs.existsSync(path.dirname(lgpdFilePath))) {
        fs.mkdirSync(path.dirname(lgpdFilePath), { recursive: true });
      }
      let requests: any[] = [];
      if (fs.existsSync(lgpdFilePath)) {
        try {
          requests = JSON.parse(fs.readFileSync(lgpdFilePath, 'utf-8'));
        } catch (e) {
          requests = [];
        }
      }

      const newRequest = {
        protocol,
        name: String(name).trim(),
        email: String(email).trim().toLowerCase(),
        phone: String(phone || '').replace(/\D/g, ''),
        requestType, // 'confirmacao' | 'acesso' | 'correcao' | 'eliminacao' | 'revogacao'
        message: String(message || '').trim(),
        status: 'recebido',
        receivedAt: new Date().toISOString(),
      };

      requests.unshift(newRequest);
      try {
        const dir = path.dirname(lgpdFilePath);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(lgpdFilePath, JSON.stringify(requests, null, 2), 'utf-8');
      } catch (fsErr) {
        console.warn('[LGPD File Write Warning]', fsErr);
      }

      if (isDbConnected()) {
        try {
          await dbQuery(
            `INSERT INTO lgpd_requests_log (id, protocol, name, email, phone, request_type, message, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'recebido')`,
            [
              crypto.randomUUID(),
              newRequest.protocol,
              newRequest.name,
              newRequest.email,
              newRequest.phone || null,
              newRequest.requestType,
              newRequest.message || null,
            ]
          );
        } catch (dbErr) {
          console.warn('[LGPD MySQL Write Warning]', dbErr);
        }
      }

      storage.addNotification(
        'verification',
        'Nova Solicitacao LGPD',
        `Titular ${name} enviou solicitacao (${requestType}). Protocolo: ${protocol}.`
      );

      res.status(201).json({
        success: true,
        protocol,
        message: 'Sua solicitacao de titular de dados sob a LGPD foi registrada com sucesso.',
        request: newRequest,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // --- Rotas de Promoções / O Que Divulgar ---
  app.get('/api/promotions', (req, res) => {
    const list = storage.getPromotions(req.tenantUserId);
    res.json({ success: true, promotions: list });
  });

  app.post('/api/promotions', (req, res) => {
    const { title, link, niche, description, customTemplate } = req.body;
    if (!title || !link) {
      return res.status(400).json({ success: false, error: 'Titulo e Link sao obrigatorios.' });
    }
    const item = storage.addPromotion({
      title,
      link,
      niche: niche || 'Geral',
      description: description || '',
      customTemplate: customTemplate || '',
      enabled: true,
    }, req.tenantUserId);
    res.status(201).json({ success: true, promotion: item, ...item });
  });

  app.put('/api/promotions/:id', (req, res) => {
    const updated = storage.updatePromotion(req.params.id, req.body, req.tenantUserId);
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Conteudo de divulgacao nao encontrado.' });
    }
    res.json({ success: true, promotion: updated, ...updated });
  });

  app.delete('/api/promotions/:id', (req, res) => {
    const deleted = storage.deletePromotion(req.params.id, req.tenantUserId);
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Conteudo de divulgacao nao encontrado.' });
    }
    res.json({ success: true, message: 'Conteudo removido.' });
  });

  // Geração de Copywriting Profissional com IA para WhatsApp
  app.post('/api/promotions/generate-copy', async (req, res) => {
    try {
      const { title, link, niche, description, tone } = req.body;
      if (!title || !link) {
        return res.status(400).json({ error: 'Titulo e Link sao obrigatorios.' });
      }
      const result = await aiAnalyzer.generateProfessionalCopy({
        title,
        link,
        niche: niche || 'Geral',
        description: description || '',
        tone: tone || 'persuasive',
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      console.error('Erro ao gerar copy profissional:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Extracao, estudo e configuracao automatica de multiplos links e textos com IA
  app.post('/api/promotions/ai-auto-extract', async (req, res) => {
    try {
      const { rawText, autoSave } = req.body;
      if (!rawText || typeof rawText !== 'string' || rawText.trim().length === 0) {
        return res.status(400).json({ error: 'O texto com os links e conteudos e obrigatorio.' });
      }

      const extractedItems = await aiAnalyzer.analyzeAndExtractPromotions(rawText);

      if (autoSave && extractedItems.length > 0) {
        const savedItems = extractedItems.map((item) => {
          return storage.addPromotion({
            title: item.title,
            link: item.link,
            niche: item.niche,
            description: item.description,
            customTemplate: item.customTemplate,
            variations: item.variations,
            enabled: true,
          }, req.tenantUserId);
        });
        return res.json({ success: true, count: savedItems.length, items: savedItems, autoSaved: true });
      }

      res.json({ success: true, count: extractedItems.length, items: extractedItems, autoSaved: false });
    } catch (err: any) {
      console.error('Erro ao extrair e configurar promocoes com IA:', err);
      res.status(500).json({ error: err.message || 'Erro ao processar e extrair promocoes com IA.' });
    }
  });

  // --- Rotas de Grupos de Destino (WhatsApp & Manuais) ---
  app.get('/api/targets', (req, res) => {
    const list = storage.getTargets(req.tenantUserId);
    res.json({ success: true, targets: list });
  });

  app.post(['/api/targets/sync', '/api/whatsapp/sync-groups', '/api/whatsapp/sync'], async (req, res) => {
    try {
      const result = await whatsapp.syncAllGroupsToTargets();
      res.json({ success: true, count: result.count, groups: result.groups, targets: result.groups });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/targets/classify', '/api/targets/classify-all'], async (req, res) => {
    try {
      const result = await automation.classifyAllTargets();
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.get('/api/targets/classify/status', (req, res) => {
    res.json(automation.getClassificationProgress());
  });

  app.post('/api/targets/classify/stop', (req, res) => {
    automation.stopClassification();
    res.json({ success: true });
  });

  // --- Rotas de Listas de Grupos & Regras de Agendamento ---
  app.get(['/api/lists', '/api/target-lists'], (req, res) => {
    const lists = storage.getScheduleLists(req.tenantUserId);
    res.json({ success: true, lists });
  });

  app.post(['/api/lists', '/api/target-lists'], (req, res) => {
    const { name, description, scheduleType, customDays, timeWindow, sendTimeStart, sendTimeEnd, daysOfWeek, groupIds } = req.body;
    if (!name) {
      return res.status(400).json({ success: false, error: 'Nome da lista e obrigatorio.' });
    }
    const newList = storage.addScheduleList({
      name,
      description: description || '',
      enabled: true,
      scheduleType: scheduleType || 'all_days',
      customDays: customDays || daysOfWeek || [],
      timeWindow: timeWindow || {
        startHour: sendTimeStart ? parseInt(sendTimeStart.split(':')[0], 10) : 8,
        endHour: sendTimeEnd ? parseInt(sendTimeEnd.split(':')[0], 10) : 22,
      },
      groupIds: groupIds || [],
    }, req.tenantUserId);
    res.status(201).json({ success: true, list: newList, ...newList });
  });

  app.put(['/api/lists/:id', '/api/target-lists/:id'], (req, res) => {
    const updated = storage.updateScheduleList(req.params.id, req.body, req.tenantUserId);
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Lista nao encontrada.' });
    }
    res.json({ success: true, list: updated, ...updated });
  });

  app.delete(['/api/lists/:id', '/api/target-lists/:id'], (req, res) => {
    const deleted = storage.deleteScheduleList(req.params.id, req.tenantUserId);
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Lista nao encontrada.' });
    }
    res.json({ success: true });
  });

  app.post(['/api/lists/:id/assign', '/api/target-lists/:id/assign'], (req, res) => {
    const { groupIds } = req.body;
    if (!groupIds || !Array.isArray(groupIds)) {
      return res.status(400).json({ success: false, error: 'Array groupIds e obrigatorio.' });
    }
    const success = storage.assignGroupsToList(req.params.id, groupIds, req.tenantUserId);
    res.json({ success });
  });

  app.post(['/api/lists/:id/remove', '/api/target-lists/:id/remove'], (req, res) => {
    const { groupIds } = req.body;
    if (!groupIds || !Array.isArray(groupIds)) {
      return res.status(400).json({ success: false, error: 'Array groupIds e obrigatorio.' });
    }
    const success = storage.removeGroupsFromList(req.params.id, groupIds, req.tenantUserId);
    res.json({ success });
  });

  // IA estuda todos os grupos e cria listas de agendamento automáticas
  app.post('/api/lists/auto-generate', async (req, res) => {
    try {
      const targets = storage.getTargets();
      if (targets.length === 0) {
        return res.status(400).json({ error: 'Nenhum grupo encontrado para a IA estudar e organizar.' });
      }

      console.log(`[IA Scheduler] Iniciando estudo semantico e organizacao de ${targets.length} grupos...`);
      const generatedLists = await aiAnalyzer.generateScheduleListsWithAI(targets);

      // Salva as novas listas geradas pela IA no storage
      storage.saveScheduleLists(generatedLists);

      // Atualiza os assignedListIds nos targets
      const updatedTargets = targets.map((t) => {
        const assigned = generatedLists.filter((l) => l.groupIds.includes(t.id)).map((l) => l.id);
        return { ...t, assignedListIds: assigned };
      });
      storage.saveTargets(updatedTargets);

      storage.addNotification(
        'system',
        'Listas e Agendamentos Gerados por IA',
        `A IA estudou os grupos e estruturou ${generatedLists.length} listas temporais inteligentes com sucesso.`,
        { count: generatedLists.length }
      );

      res.json({ success: true, count: generatedLists.length, lists: generatedLists });
    } catch (err: any) {
      console.error('[IA Scheduler] Erro ao gerar listas por IA:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Importação e estudo em lote de links de convite
  app.post('/api/targets/import-links', async (req, res) => {
    try {
      const { links, autoJoin } = req.body;
      if (!links || !Array.isArray(links) || links.length === 0) {
        return res.status(400).json({ error: 'Array de links e obrigatorio.' });
      }

      const results: any[] = [];
      const currentTargets = storage.getTargets();
      const promotions = storage.getPromotions();

      console.log(`[Import Links] Iniciando importacao e estudo de ${links.length} links...`);

      for (const rawUrl of links) {
        const link = String(rawUrl).trim();
        if (!link) continue;

        let groupId = '';
        let groupName = '';
        let groupDescription = '';
        let participantsCount = 0;
        let ownerPhone: string | null = null;
        let isReadOnly = false;
        let joinSuccess = false;

        const cleanMatch = link.match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/);
        const inviteCode = cleanMatch ? cleanMatch[1] : link;

        // Tenta obter metadados direto do WhatsApp Baileys
        try {
          if (whatsapp.getStatus().status === 'connected') {
            const inviteInfo = await whatsapp.getInviteInfo(link);
            if (inviteInfo) {
              const rawId = String(inviteInfo.id || '');
              groupId = rawId ? (rawId.endsWith('@g.us') ? rawId : `${rawId}@g.us`) : `manual_${inviteCode}`;
              groupName = inviteInfo.subject || `Grupo (${inviteCode.substring(0, 6)}...)`;
              groupDescription = inviteInfo.desc || '';
              participantsCount = inviteInfo.size || 0;
              ownerPhone = inviteInfo.owner ? inviteInfo.owner.split('@')[0] : null;
              isReadOnly = Boolean(inviteInfo.announce);

              if (autoJoin) {
                try {
                  await whatsapp.acceptInvite(link);
                  joinSuccess = true;
                } catch (joinErr: any) {
                  console.warn(`[AutoJoin] Nao foi possivel entrar no grupo ${inviteCode}:`, joinErr.message);
                }
              }
            }
          }
        } catch (inviteErr: any) {
          console.warn(`[InviteInfo] Falha ao consultar link ${link}:`, inviteErr.message);
        }

        // Se o WhatsApp não estiver conectado ou falhou consulta
        if (!groupId) {
          groupId = `manual_${inviteCode}`;
          groupName = `Grupo (${inviteCode.substring(0, 8)})`;
        }

        // Análise com IA para verificar conformidade com o nicho dos links cadastrados
        let aiClassification: any = undefined;
        if (groupDescription && promotions.length > 0) {
          try {
            const analysis = await aiAnalyzer.analyzeGroupAndMatchPromotion({
              groupName,
              groupDescription,
              promotions,
            });
            aiClassification = {
              canPost: analysis.canPost,
              reason: analysis.reason,
              matchedPromotionId: analysis.matchedPromotionId,
            };
          } catch (aiErr) {
            console.warn('Erro na analise inicial de link importado:', aiErr);
          }
        }

        // Adiciona ou atualiza no catálogo
        const existingIdx = currentTargets.findIndex(
          (t) => t.id === groupId || (t.manualLink && t.manualLink.includes(inviteCode))
        );

        const targetObj: WhatsAppGroupTarget = {
          id: groupId,
          name: groupName,
          description: groupDescription,
          isReadOnly,
          participantsCount,
          ownerPhone,
          source: 'manual_link',
          manualLink: link,
          assignedListIds: existingIdx !== -1 ? currentTargets[existingIdx].assignedListIds : [],
          aiClassification: aiClassification || (existingIdx !== -1 ? currentTargets[existingIdx].aiClassification : undefined),
        };

        if (existingIdx !== -1) {
          currentTargets[existingIdx] = { ...currentTargets[existingIdx], ...targetObj };
        } else {
          currentTargets.push(targetObj);
        }

        results.push({
          link,
          id: groupId,
          name: groupName,
          participantsCount,
          isReadOnly,
          joinSuccess,
          aiClassification,
        });

        await new Promise((r) => setTimeout(r, 350));
      }

      storage.saveTargets(currentTargets);

      storage.addNotification(
        'info',
        'Importacao de Links Concluida',
        `${results.length} links de grupos estudados e cadastrados no sistema.`,
        { count: results.length }
      );

      res.json({ success: true, count: results.length, results });
    } catch (err: any) {
      console.error('[Import Links] Erro:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/targets', '/api/targets/manual'], (req, res) => {
    const { name, link, manualLink, description } = req.body;
    const finalLink = link || manualLink;
    if (!name || !finalLink) {
      return res.status(400).json({ success: false, error: 'Nome do grupo e Link de convite sao obrigatorios.' });
    }
    const target = storage.addManualTarget(name, finalLink, description);
    res.status(201).json({ success: true, target, ...target });
  });

  app.put('/api/targets/:id', (req, res) => {
    const updated = storage.updateTarget(req.params.id, req.body);
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Grupo nao encontrado no catalogo.' });
    }
    res.json({ success: true, target: updated, ...updated });
  });

  app.delete('/api/targets/:id', (req, res) => {
    const deleted = storage.deleteTarget(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Grupo nao encontrado no catalogo.' });
    }
    res.json({ success: true });
  });

  // --- Rotas da Fila de Publicação ---
  app.get('/api/queue', (req, res) => {
    const queue = storage.getQueue(req.tenantUserId);
    res.json({ success: true, queue });
  });

  app.post('/api/queue/build', async (req, res) => {
    try {
      const { selectedGroupIds, listId } = req.body;
      const queue = await automation.buildQueue(selectedGroupIds, listId);
      res.json({ success: true, count: queue.length, queue });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/queue/start', '/api/automation/start'], async (req, res) => {
    try {
      const { ignoreScheduleLimits } = req.body || {};
      const userId = req.tenantUserId || (req.user as any)?.id;
      await automation.startQueue({ ignoreScheduleLimits: ignoreScheduleLimits ?? true, userId });
      res.json({ success: true, message: 'Fila de publicacoes iniciada.' });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/queue/pause', '/api/automation/pause'], (req, res) => {
    automation.pause();
    res.json({ success: true });
  });

  app.post(['/api/queue/resume', '/api/automation/resume'], (req, res) => {
    automation.resume();
    res.json({ success: true });
  });

  app.post(['/api/queue/stop', '/api/automation/stop'], (req, res) => {
    automation.stop();
    res.json({ success: true });
  });

  app.delete('/api/queue/:id', (req, res) => {
    const deleted = storage.deleteQueueItem(req.params.id, req.tenantUserId);
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Item nao encontrado na fila.' });
    }
    res.json({ success: true });
  });

  app.delete('/api/queue', (req, res) => {
    storage.clearQueue(req.tenantUserId);
    res.json({ success: true });
  });

  // --- Rotas do WhatsApp ---
  app.get('/api/whatsapp/status', (req, res) => {
    res.json(whatsapp.getStatus());
  });

  app.post('/api/whatsapp/connect', async (req, res) => {
    try {
      // Se não for explicitamente falso, inicializa limpo para garantir a emissão imediata do QR Code
      const forceFresh = req.body?.forceFresh !== undefined ? Boolean(req.body.forceFresh) : true;
      console.log(`[WhatsApp] Recebida solicitação de conexão (forceFresh=${forceFresh})`);
      whatsapp.connect({ forceFresh }).catch((err) => console.error('Erro na conexao WhatsApp:', err));
      res.json({ success: true, message: 'Inicializando conexao limpa...' });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/whatsapp/pairing-code', async (req, res) => {
    try {
      const { phoneNumber } = req.body;
      if (!phoneNumber) {
        return res.status(400).json({ success: false, error: 'Número de telefone é obrigatório.' });
      }
      const code = await whatsapp.getPairingCode(phoneNumber);
      res.json({ success: true, pairingCode: code });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/whatsapp/disconnect', async (req, res) => {
    try {
      await whatsapp.disconnect();
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/whatsapp/groups', async (req, res) => {
    try {
      const groups = await whatsapp.getGroups();
      res.json(groups);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // --- Rotas de Automação & Progresso ---
  app.get('/api/automation/status', (req, res) => {
    res.json(automation.getProgress());
  });

  // --- Histórico ---
  app.get('/api/history', (req, res) => {
    const history = storage.getHistory(req.tenantUserId);
    const todayCount = storage.getPostsCountToday(req.tenantUserId);
    res.json({
      success: true,
      todayCount,
      totalCount: history.length,
      history,
    });
  });

  app.delete('/api/history', (req, res) => {
    storage.saveHistory([], req.tenantUserId);
    res.json({ success: true });
  });

  // --- Rotas de Notificacoes do Sistema ---
  app.get('/api/notifications', (req, res) => {
    const list = storage.getNotifications();
    const unreadCount = list.filter((n) => !n.read).length;
    res.json({
      success: true,
      notifications: list,
      unreadCount,
    });
  });

  app.post('/api/notifications/:id/read', (req, res) => {
    storage.markNotificationAsRead(req.params.id);
    res.json({ success: true });
  });

  app.post('/api/notifications/read-all', (req, res) => {
    storage.markAllNotificationsAsRead();
    res.json({ success: true });
  });

  app.delete('/api/notifications/:id', (req, res) => {
    storage.deleteNotification(req.params.id);
    res.json({ success: true });
  });

  app.delete('/api/notifications', (req, res) => {
    storage.clearNotifications();
    res.json({ success: true });
  });

  // --- Rotas de Canais Oficiais de Notificacao (WhatsApp Cloud, Microsoft/Google SMTP, Twilio SMS) ---
  app.get('/api/notifications/channels-status', (_req: Request, res: Response) => {
    try {
      const status = notificationService.getChannelsStatus();
      res.json({ success: true, channels: status });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/notifications/test-channel', async (req: Request, res: Response) => {
    try {
      const { channel, testRecipient } = req.body || {};
      if (!channel) {
        return res.status(400).json({ success: false, error: 'Parametro channel e obrigatorio.' });
      }
      const result = await notificationService.testChannel(channel, testRecipient);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // --- Rotas de Pagamento e Assinaturas (Mercado Pago PIX) ---
  app.post('/api/payments/pix', requireAuthWithBillingAccess, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      if (!user) {
        return res.status(401).json({ error: 'Autenticação necessária.' });
      }

      const { planName, planValue } = req.body || {};
      const pix = await mercadopagoService.createPixPayment(
        {
          id: user.id,
          name: user.name || user.username,
          email: user.email,
          phone: user.phone,
        },
        {
          name: planName || 'Licença Oficial NexusMeta AI Admin',
          value: planValue ? Number(planValue) : 97.00,
        }
      );

      res.status(201).json({ success: true, ...pix });
    } catch (err: any) {
      console.error('[Payments API] Erro ao criar PIX:', err);
      res.status(400).json({ success: false, error: err.message || 'Falha ao gerar cobrança PIX.' });
    }
  });

  // --- Sessão Universal de Pagamentos (PIX, Débito, Crédito 1x ou Assinatura Recorrente) ---
  app.post('/api/payments/checkout-session', requireAuthWithBillingAccess, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      if (!user) {
        return res.status(401).json({ error: 'Autenticação necessária.' });
      }

      const { planName, planValue, method, billingMode, provider } = req.body || {};
      const originUrl = (req.headers.origin as string) || `${req.protocol}://${req.get('host')}`;

      const session = await unifiedPaymentService.createPaymentSession({
        userId: user.id,
        userName: user.name || user.username,
        userEmail: user.email,
        userPhone: user.phone,
        planName: planName || 'Licença Oficial NexusMeta AI Admin',
        planValue: planValue ? Number(planValue) : 97.00,
        method: method || 'pix',
        billingMode: billingMode || 'single_month',
        provider: provider || 'mercadopago',
        originUrl,
      });

      res.status(201).json({ success: true, session });
    } catch (err: any) {
      console.error('[Payments Checkout Session Error]', err);
      res.status(400).json({ success: false, error: err.message || 'Falha ao criar sessão de pagamento.' });
    }
  });

  // Webhook PayPal
  app.post('/api/payments/paypal/webhook', async (req: Request, res: Response) => {
    try {
      const eventType = req.body?.event_type;
      const resource = req.body?.resource;
      const resourceId = resource?.id;

      if (resourceId && (eventType === 'CHECKOUT.ORDER.APPROVED' || eventType === 'PAYMENT.CAPTURE.COMPLETED' || eventType === 'BILLING.SUBSCRIPTION.ACTIVATED')) {
        await unifiedPaymentService.confirmPaymentSuccess(resourceId, 'paypal');
      }
      res.status(200).json({ received: true });
    } catch (err: any) {
      console.error('[PayPal Webhook Error]', err);
      res.status(200).json({ received: true });
    }
  });

  // Webhook Stripe
  app.post('/api/payments/stripe/webhook', async (req: Request, res: Response) => {
    try {
      const eventType = req.body?.type;
      const session = req.body?.data?.object;
      const sessionId = session?.id;

      if (sessionId && (eventType === 'checkout.session.completed' || eventType === 'invoice.payment_succeeded')) {
        await unifiedPaymentService.confirmPaymentSuccess(sessionId, 'stripe');
      }
      res.status(200).json({ received: true });
    } catch (err: any) {
      console.error('[Stripe Webhook Error]', err);
      res.status(200).json({ received: true });
    }
  });

  // --- Funil de Recuperação de PIX e Checkouts Abandonados ---
  app.get('/api/payments/abandoned/stats', requireAuth, async (_req: Request, res: Response) => {
    try {
      const stats = await abandonedCheckoutService.getFunnelStats();
      res.json({ success: true, stats });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/payments/abandoned/check', requireAuth, async (_req: Request, res: Response) => {
    try {
      const result = await abandonedCheckoutService.processAbandonedCheckouts();
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/payments/status/:paymentId', requireAuthWithBillingAccess, async (req: Request, res: Response) => {
    try {
      const paymentId = req.params.paymentId;
      if (!paymentId) {
        return res.status(400).json({ error: 'ID do pagamento obrigatório.' });
      }
      const requester = req.user as any;
      if (requester?.role !== 'superadmin' && requester?.role !== 'superhiperadmin') {
        const ownerRows: any[] = await dbQuery(
          `SELECT user_id FROM payments WHERE external_payment_id = ? LIMIT 1`,
          [paymentId]
        );
        if (!ownerRows[0] || ownerRows[0].user_id !== requester?.id) {
          return res.status(403).json({ error: 'Pagamento não pertence à conta autenticada.' });
        }
      }
      const status = await mercadopagoService.getPaymentStatus(paymentId);
      res.json({ success: true, ...status });
    } catch (err: any) {
      console.error('[Payments API] Erro ao consultar pagamento:', err);
      res.status(400).json({ success: false, error: err.message || 'Falha ao consultar status do pagamento.' });
    }
  });

  app.get('/api/payments/my-status', requireAuthWithBillingAccess, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      if (!user) {
        return res.status(401).json({ error: 'Autenticação necessária.' });
      }

      const rows: any[] = await dbQuery(
        `SELECT id, username, email, phone, name, role, is_active, billing_status, payment_due_day,
                plan_name, plan_value, is_trial, trial_ends_at
         FROM users WHERE id = ? LIMIT 1`,
        [user.id]
      );
      const dbUser = rows[0] || user;

      // Busca último pagamento PIX pendente
      const paymentRows: any[] = await dbQuery(
        `SELECT external_payment_id AS paymentId, status, qr_code AS qrCode,
                qr_code_base64 AS qrCodeBase64, amount, created_at
         FROM payments
         WHERE user_id = ?
         ORDER BY created_at DESC LIMIT 1`,
        [user.id]
      );
      const latestPayment = paymentRows[0] || null;

      const today = new Date();
      const currentDay = today.getDate();
      const dueDay = Number(dbUser.payment_due_day) || 10;
      const dueDate = new Date(today.getFullYear(), today.getMonth(), dueDay, 23, 59, 59);
      const diffTime = dueDate.getTime() - today.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      const overdueDays = Math.max(0, Math.floor((today.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24)));

      res.json({
        success: true,
        user: {
          id: dbUser.id,
          name: dbUser.name,
          username: dbUser.username,
          phone: dbUser.phone,
          role: dbUser.role,
          isActive: Boolean(dbUser.is_active),
          billingStatus: dbUser.billing_status || 'active',
          paymentDueDay: dueDay,
          planName: dbUser.plan_name || 'Plano Profissional',
          planValue: Number(dbUser.plan_value) || 97.00,
          isTrial: Boolean(dbUser.is_trial),
          trialEndsAt: dbUser.trial_ends_at,
          diffDays,
          overdueDays: diffDays < 0 ? overdueDays : 0,
          isOverdue: diffDays < 0,
        },
        latestPayment,
      });
    } catch (err: any) {
      console.error('[Payments API] Erro ao obter status:', err);
      res.status(500).json({ success: false, error: err.message || 'Falha ao buscar status de faturamento.' });
    }
  });

  app.post('/api/payments/webhook', async (req: Request, res: Response) => {
    try {
      if (!mercadopagoService.verifyWebhookSignature(req.body, req.query, req.headers)) {
        return res.status(401).json({ received: false, error: 'Assinatura do webhook Mercado Pago invalida.' });
      }
      const result = await mercadopagoService.processWebhook(req.body, req.query);
      res.status(200).json({ received: true, ...result });
    } catch (err: any) {
      console.error('[Payments Webhook] Erro:', err);
      res.status(500).json({ received: false, error: 'Falha ao processar notificacao de pagamento.' });
    }
  });

  // --- Rotas MiroFish Swarm Intelligence (Inteligência de Enxame Preditiva) ---
  app.post('/api/swarm/predict', async (req: Request, res: Response) => {
    try {
      const { message, niche, targetType } = req.body || {};
      if (!message || typeof message !== 'string' || message.trim().length === 0) {
        return res.status(400).json({ error: 'A mensagem ou texto para simulação do enxame é obrigatória.' });
      }

      const prediction = await mirofishSwarmService.predict({
        message,
        niche,
        targetType,
      });

      res.json({ success: true, prediction });
    } catch (err: any) {
      console.error('[MiroFish Swarm API] Erro:', err);
      res.status(500).json({ success: false, error: err.message || 'Falha ao processar simulação do enxame.' });
    }
  });

  app.get('/api/swarm/history', (req: Request, res: Response) => {
    try {
      const history = storage.getSwarmPredictions(req.tenantUserId);
      res.json({ success: true, history });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // --- Rotas de Analytics e Metricas de Performance ---
  app.get('/api/analytics', (req, res) => {
    try {
      const metrics = storage.getPerformanceMetrics();
      res.json({ success: true, metrics });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // --- Rotas do Agendador Automatico (Scheduler) ---
  app.post('/api/scheduler/check', async (req, res) => {
    try {
      const result = await automation.checkAutoSchedule();
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/scheduler/toggle', (req, res) => {
    try {
      const config = storage.getConfig();
      const current = !!config.safety.autoSchedule?.enabled;
      const updated = storage.updateConfig({
        safety: {
          ...config.safety,
          autoSchedule: {
            enabled: !current,
            checkIntervalMinutes: config.safety.autoSchedule?.checkIntervalMinutes || 2,
            autoStartQueue: config.safety.autoSchedule?.autoStartQueue ?? true,
          },
        },
      });
      res.json({ success: true, enabled: updated.safety.autoSchedule?.enabled });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // --- Backup e Exportacao de Dados ---
  app.get('/api/backup/export', (req, res) => {
    try {
      const backupData = {
        exportedAt: new Date().toISOString(),
        config: storage.getConfig(),
        promotions: storage.getPromotions(),
        targets: storage.getTargets(),
        scheduleLists: storage.getScheduleLists(),
        history: storage.getHistory(),
      };
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename=backup-whatsapp-bot-${new Date().toISOString().slice(0, 10)}.json`);
      res.json(backupData);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // --- Rotas de Defesa & Gestão de Grupos (Bot de Administração) ---
  app.get(['/api/group-admin/settings', '/api/group-admin/config'], (req, res) => {
    try {
      const config = storage.getGroupSecurityConfig(req.tenantUserId);
      res.json({ success: true, config });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/group-admin/settings', '/api/group-admin/config'], (req, res) => {
    try {
      const current = storage.getGroupSecurityConfig(req.tenantUserId);
      const updated = { ...current, ...req.body };
      storage.saveGroupSecurityConfig(updated, req.tenantUserId);
      res.json({ success: true, config: updated });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.get('/api/group-admin/events', (req, res) => {
    try {
      const events = storage.getGroupSecurityEvents((req as any).tenantUserId);
      res.json({ success: true, events });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/group-admin/events', (req, res) => {
    try {
      storage.clearGroupSecurityEvents((req as any).tenantUserId);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get(['/api/group-admin/groups', '/api/group-admin/admin-groups'], (req, res) => {
    try {
      const targets = storage.getTargets();
      const waStatus = whatsapp.getStatus();
      const myPhone = waStatus.userPhone ? waStatus.userPhone.replace(/\D/g, '') : '';
      const myLid = (whatsapp.getUserLid ? whatsapp.getUserLid() : '') || (waStatus.userLid || '');

      const adminGroups = targets.filter((t) => {
        if (t.iAmAdmin) return true;
        const isOwner = Boolean(
          t.ownerPhone && (
            (myPhone && (t.ownerPhone === myPhone || t.ownerPhone.includes(myPhone))) ||
            (myLid && (t.ownerPhone === myLid || t.ownerPhone.includes(myLid)))
          )
        );
        const isAdmin = (t.admins || []).some((a) => {
          const aPhone = (a.phone || '').replace(/\D/g, '');
          const aId = (a.id || '').replace(/\D/g, '');
          return (
            (myPhone && (aPhone.includes(myPhone) || aId.includes(myPhone))) ||
            (myLid && (aPhone.includes(myLid) || aId.includes(myLid)))
          );
        });
        return isOwner || isAdmin;
      });

      const config = storage.getGroupSecurityConfig();
      const groupsWithStatus = adminGroups.map((g) => ({
        ...g,
        isBotActive: storage.isGroupBotActive(g.id),
      }));

      const totalActive = groupsWithStatus.filter((g) => g.isBotActive).length;

      res.json({
        success: true,
        totalAdminGroups: adminGroups.length,
        totalActive,
        activeGroupIds: config.activeGroupIds || [],
        groups: groupsWithStatus,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/group-admin/groups/toggle', '/api/group-admin/active-groups/toggle'], (req, res) => {
    try {
      const { groupId, active } = req.body;
      if (!groupId) {
        return res.status(400).json({ success: false, error: 'groupId e obrigatorio' });
      }

      const config = storage.getGroupSecurityConfig((req as any).tenantUserId);
      const targets = storage.getTargets((req as any).tenantUserId);
      const adminGroupIds = targets.filter((t) => t.iAmAdmin || t.isOwner).map((t) => t.id);

      let activeIds = Array.isArray(config.activeGroupIds) ? [...config.activeGroupIds] : [...adminGroupIds];

      if (active) {
        if (!activeIds.includes(groupId)) {
          activeIds.push(groupId);
        }
      } else {
        activeIds = activeIds.filter((id) => id !== groupId);
      }

      config.activeGroupIds = activeIds;
      storage.saveGroupSecurityConfig(config, (req as any).tenantUserId);

      const target = targets.find((t) => t.id === groupId);
      const isNowActive = activeIds.includes(groupId);

      res.json({
        success: true,
        groupId,
        groupName: target?.name || groupId,
        isBotActive: isNowActive,
        activeGroupIds: activeIds,
        totalActive: activeIds.length,
        totalAdmin: adminGroupIds.length,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/group-admin/groups/batch-toggle', '/api/group-admin/active-groups/batch'], (req, res) => {
    try {
      const { action } = req.body; // 'enable_all' | 'disable_all'
      const config = storage.getGroupSecurityConfig((req as any).tenantUserId);
      const targets = storage.getTargets((req as any).tenantUserId);
      const adminGroupIds = targets.filter((t) => t.iAmAdmin || t.isOwner).map((t) => t.id);

      let activeIds: string[] = [];
      if (action === 'enable_all') {
        activeIds = adminGroupIds.length > 0 ? [...adminGroupIds] : targets.map((t) => t.id);
      } else if (action === 'disable_all') {
        activeIds = [];
      } else {
        return res.status(400).json({ success: false, error: 'Acao invalida. Use enable_all ou disable_all.' });
      }

      config.activeGroupIds = activeIds;
      storage.saveGroupSecurityConfig(config, (req as any).tenantUserId);

      res.json({
        success: true,
        action,
        totalActive: activeIds.length,
        totalAdmin: adminGroupIds.length,
        activeGroupIds: activeIds,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // --- Pedidos de Entrada Pendentes (Join Requests / Aprovacao de Novos Membros) ---
  app.get('/api/group-admin/join-requests', async (req, res) => {
    try {
      const requests = await whatsapp.getPendingJoinRequestsList();
      res.json({ success: true, count: requests.length, requests });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/group-admin/join-requests/sync', async (req, res) => {
    try {
      const result = await whatsapp.processAllPendingJoinRequests();
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/group-admin/join-requests/approve', async (req, res) => {
    try {
      const { groupId, participantJid } = req.body;
      if (!groupId || !participantJid) {
        return res.status(400).json({ success: false, error: 'groupId e participantJid sao obrigatorios' });
      }
      await whatsapp.approveJoinRequest(groupId, participantJid);
      res.json({ success: true, message: 'Solicitacao aprovada com sucesso.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/group-admin/join-requests/reject', async (req, res) => {
    try {
      const { groupId, participantJid } = req.body;
      if (!groupId || !participantJid) {
        return res.status(400).json({ success: false, error: 'groupId e participantJid sao obrigatorios' });
      }
      await whatsapp.rejectJoinRequest(groupId, participantJid);
      res.json({ success: true, message: 'Solicitacao recusada com sucesso.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // --- Apresentação Obrigatória de Membros (Prazo 24h & Auto-Kick) ---
  app.get('/api/group-admin/presentations', (req, res) => {
    try {
      const list = storage.getPendingPresentations(req.tenantUserId);
      res.json({
        success: true,
        count: list.length,
        presentations: list,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/group-admin/presentations/:id/mark-presented', (req, res) => {
    try {
      const { id } = req.params;
      const list = storage.getPendingPresentations(req.tenantUserId);
      const item = list.find((p) => p.id === id);
      if (!item) {
        return res.status(404).json({ success: false, error: 'Apresentação não encontrada.' });
      }
      item.presented = true;
      item.presentedAt = new Date().toISOString();
      storage.savePendingPresentations(list, req.tenantUserId);

      storage.addGroupSecurityEvent({
        groupId: item.groupId,
        groupName: item.groupName,
        participantId: item.participantJid,
        participantPhone: item.phone,
        action: 'presentation_done',
        flag: 'presentation_completed',
        details: 'Apresentação confirmada manualmente pelo administrador.',
        automatedActionTaken: 'Validado manualmente',
      });

      res.json({ success: true, item });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/group-admin/presentations/:id/kick-now', async (req, res) => {
    try {
      const { id } = req.params;
      const list = storage.getPendingPresentations(req.tenantUserId);
      const item = list.find((p) => p.id === id);
      if (!item) {
        return res.status(404).json({ success: false, error: 'Apresentação não encontrada.' });
      }

      await whatsapp.removeParticipant(item.groupId, item.participantJid);
      item.removed = true;
      item.removedAt = new Date().toISOString();
      storage.savePendingPresentations(list, req.tenantUserId);

      storage.addGroupSecurityEvent({
        groupId: item.groupId,
        groupName: item.groupName,
        participantId: item.participantJid,
        participantPhone: item.phone,
        action: 'presentation_kick',
        flag: 'presentation_timeout',
        details: 'Membro expulso manualmente na lista de apresentações pendentes.',
        automatedActionTaken: 'Expulso pelo administrador',
      });

      res.json({ success: true, message: `Membro +${item.phone} expulso com sucesso.` });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/group-admin/presentations/:id', (req, res) => {
    try {
      const { id } = req.params;
      storage.deletePendingPresentation(id, req.tenantUserId);
      res.json({ success: true, message: 'Registro de apresentação removido.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/group-admin/presentation/ai-generate', '/api/ai/generate-presentation-copy'], async (req, res) => {
    try {
      const { tone, instructions, currentTemplate, groupName, deadlineHours } = req.body;
      const hours = deadlineHours || 24;

      const prompt = `Você é um especialista sênior em moderação, engajamento e gestão de comunidades de WhatsApp.
Sua tarefa é criar ou aprimorar um TEXTO DE BOAS-VINDAS E APRESENTAÇÃO OBRIGATÓRIA PARA NOVOS MEMBROS do grupo de WhatsApp "${groupName || 'Comunidade'}".

INSTRUÇÕES E DIRETRIZES FUNDAMENTAIS:
1. O texto deve ser acolhedor, transparente, organizado com formatação do WhatsApp (negrito *, emojis elegantes, tópicos com travessão ou ícones).
2. O texto DEVE conter as seguintes variáveis exatamente como escritas para substituição no sistema:
   - @{membro} (para marcar o novo membro)
   - {grupo} (nome do grupo)
   - {prazo} (horas de prazo limite)
3. O texto DEVE solicitar expressamente que o novo membro envie os seguintes dados:
   - Nome completo ou como prefere ser chamado
   - Foto (foto pessoal ou imagem representativa/avatar)
   - Idade
   - Cidade e Estado
   - Vertente / O que estuda ou segue (linha espiritual, filosófica ou foco de interesse)
   - Confirmação de que leu e concorda com as Regras do Grupo
4. O texto DEVE avisar com clareza e firmeza cordial que o membro tem exatamente {prazo} horas para realizar sua apresentação, e que se não se apresentar dentro de {prazo} horas, o sistema de moderação automática efetuará a sua remoção do grupo para proteger a segurança de todos.
5. Tom desejado: ${tone || 'Acolhedor, seguro e profissional'}.
${instructions ? `6. Instruções adicionais do administrador: ${instructions}` : ''}
${currentTemplate ? `7. Texto atual que deve ser melhorado/incrementado:
"""
${currentTemplate}
"""` : ''}

RETORNE APENAS O TEXTO FINAL DA MENSAGEM DO WHATSAPP, PRONTO PARA COPIAR E COLAR. Não inclua introduções, explicações ou aspas extras.`;

      let generatedText = '';
      try {
        generatedText = await aiAnalyzer.generateRawText(prompt);
      } catch (aiErr: any) {
        console.warn('[AI Presentation Copy] Falha no provedor de IA ativo, gerando fallback de alta qualidade:', aiErr?.message);
        generatedText = `👋 Olá @{membro}, seja muito bem-vindo(a) ao grupo *{grupo}*!\n\n📌 *APRESENTAÇÃO OBRIGATÓRIA DE NOVO MEMBRO*\nPara mantermos nossa comunidade segura, acolhedora e organizada, solicitamos que faça sua apresentação enviando:\n\n👤 *Nome:* (como gosta de ser chamado)\n📸 *Foto:* (uma foto sua ou avatar representativo)\n🎂 *Idade:*\n📍 *Cidade e Estado:*\n🔮 *Vertente / O que você estuda ou segue:*\n📖 *Confirmação de leitura das Regras do Grupo*\n\n⏳ *ATENÇÃO AO PRAZO:* Você tem até *{prazo} horas* para realizar sua apresentação aqui no grupo.\n⚠️ *Caso não se apresente dentro de {prazo}h, o sistema de moderação automática efetuará a sua remoção.*\n\nFique à vontade e participe com respeito! ✨`;
      }

      generatedText = generatedText.trim().replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/i, '').trim();

      res.json({
        success: true,
        generatedText,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // --- Atendimento Conversacional Humanizado por IA (com Desvio Seguro e Chamada de Admins) ---
  app.get('/api/group-admin/humanized-chat', (req, res) => {
    try {
      const cfg = storage.getGroupSecurityConfig();
      const chatCfg = cfg.humanizedChat || DEFAULT_GROUP_SECURITY_CONFIG.humanizedChat;
      res.json({ success: true, config: chatCfg });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/group-admin/humanized-chat', (req, res) => {
    try {
      const current = storage.getGroupSecurityConfig();
      const updated = {
        ...current,
        humanizedChat: {
          ...(current.humanizedChat || DEFAULT_GROUP_SECURITY_CONFIG.humanizedChat),
          ...req.body,
        },
      };
      storage.saveGroupSecurityConfig(updated);
      res.json({ success: true, message: 'Configurações de atendimento humanizado salvas com sucesso.', config: updated.humanizedChat });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/group-admin/humanized-chat/simulate', async (req, res) => {
    try {
      const { message, groupName, customConfig } = req.body;
      if (!message) {
        return res.status(400).json({ success: false, error: 'Mensagem de teste obrigatória.' });
      }
      const current = storage.getGroupSecurityConfig();
      const activeChatCfg = customConfig || current.humanizedChat || DEFAULT_GROUP_SECURITY_CONFIG.humanizedChat;

      const sensitiveKeywords = activeChatCfg.deflectionRules?.sensitiveKeywords || [
        'ritual de destruição', 'ritual de destruicao', 'destruir inimigo', 'magia de destruição',
        'feitiço de destruição', 'fazer o mal', 'matar com magia', 'amarracao forte', 'vingança espiritual'
      ];
      const hasSensitiveKeyword = sensitiveKeywords.some((kw: string) => message.toLowerCase().includes(kw.toLowerCase().trim()));

      const result = await aiAnalyzer.generateHumanizedReply({
        messageText: message,
        senderName: 'Membro Teste',
        senderPhone: '5511999998888',
        groupName: groupName || 'Comunidade WhatsApp',
        chatConfig: activeChatCfg,
        isSensitiveDetected: hasSensitiveKeyword,
      });

      let simulatedMentions: string[] = [];
      let finalReply = result.replyText;
      if (hasSensitiveKeyword && activeChatCfg.deflectionRules?.tagAdminsOnDeflection) {
        simulatedMentions = ['@admin_moderador', '@admin_criador'];
        finalReply += `\n\n📌 Marcando a moderação pra te dar uma força: ${simulatedMentions.join(' ')}`;
      }

      res.json({
        success: true,
        reply: finalReply,
        isSensitive: hasSensitiveKeyword,
        simulatedMentions,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // --- Blacklist / Gestao de Lista Negra Inteligente ---
  app.get('/api/group-admin/blacklist', (req, res) => {
    try {
      const entries = BlacklistManager.getAllEntries();
      const cfg = storage.getGroupSecurityConfig();
      res.json({
        success: true,
        total: entries.length,
        entries,
        blockedNumbers: cfg.blacklist?.blockedNumbers || [],
        enableThreatIntelFeeds: cfg.blacklist?.enableThreatIntelFeeds ?? true,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/group-admin/blacklist', async (req, res) => {
    try {
      const { pattern, phone, name, profilePictureUrl, reason, threatLevel, source, notes, evidenceDetails, type } = req.body;
      const targetPattern = pattern || phone;
      if (!targetPattern) return res.status(400).json({ success: false, error: 'Padrao ou telefone e obrigatorio' });

      // Tenta buscar avatar real do WhatsApp caso nao fornecido
      let finalAvatar = profilePictureUrl;
      if (!finalAvatar) {
        try {
          finalAvatar = (await whatsapp.getProfilePictureUrl(targetPattern)) || undefined;
        } catch {}
      }

      const reportedBy = (req as any).user?.username || 'admin';

      const entry = BlacklistManager.addEntry({
        pattern: targetPattern,
        phone: targetPattern,
        name,
        profilePictureUrl: finalAvatar,
        type,
        reason: reason || 'Bloqueio manual de seguranca',
        threatLevel: threatLevel || 'high',
        source: source || 'manual',
        notes,
        evidenceDetails: evidenceDetails || notes,
        reportedBy,
      });

      storage.addBlacklistNumber(targetPattern);

      // Dispara varredura e expulsão imediata dos grupos onde o bot é admin
      whatsapp.enforceBlacklistNow(targetPattern).catch((e) => {
        console.warn('[Blacklist] Falha na expulsão ativa imediata:', e?.message || e);
      });

      res.json({
        success: true,
        message: 'Entrada cadastrada com sucesso na Lista Negra Global e aplicada aos grupos.',
        entry,
        total: BlacklistManager.getAllEntries().length,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/group-admin/blacklist/scan', async (_req, res) => {
    try {
      const result = await whatsapp.enforceBlacklistNow();
      res.json({
        success: true,
        message: `Varredura concluída: ${result.checked} participantes verificados, ${result.kicked} membros bloqueados expulsos.`,
        kicked: result.kicked,
        checked: result.checked,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.delete(['/api/group-admin/blacklist/:id', '/api/group-admin/blacklist/:phone'], (req, res) => {
    try {
      const idOrPhone = req.params.id || req.params.phone;
      BlacklistManager.removeEntry(idOrPhone);
      const blocked = storage.removeBlacklistNumber(idOrPhone);
      res.json({
        success: true,
        message: 'Entrada removida da Lista Negra com sucesso.',
        blockedNumbers: blocked,
        total: BlacklistManager.getAllEntries().length,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/group-admin/blacklist/import', (req, res) => {
    try {
      const { rawText, defaultReason } = req.body;
      if (!rawText || typeof rawText !== 'string') {
        return res.status(400).json({ success: false, error: 'Texto para importacao e obrigatorio' });
      }
      const reportedBy = (req as any).user?.username || 'admin';
      const result = BlacklistManager.importBulk(rawText, defaultReason || 'Importacao em lote manual', 'manual', reportedBy);
      res.json({
        success: true,
        message: `${result.added} novos numeros/prefixos importados com sucesso.`,
        added: result.added,
        total: result.total,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/group-admin/blacklist/export', (req, res) => {
    try {
      const format = (req.query.format as string) === 'csv' ? 'csv' : 'json';
      const output = BlacklistManager.exportList(format);
      if (format === 'csv') {
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename="blacklist_database.csv"');
        return res.send(output);
      }
      res.setHeader('Content-Type', 'application/json');
      res.send(output);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/group-admin/blacklist/sync-feeds', (req, res) => {
    try {
      const synced = BlacklistManager.syncCuratedFeeds();
      res.json({
        success: true,
        message: `Sincronizacao de feeds concluida: ${synced} registros atualizados.`,
        synced,
        total: BlacklistManager.getAllEntries().length,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // --- Aplicacao de Presets Inteligentes de Configuracao ---
  app.post('/api/group-admin/preset/apply', (req, res) => {
    try {
      const { preset } = req.body; // 'recommended' | 'strict' | 'relaxed'
      const current = storage.getGroupSecurityConfig();

      let updatedConfig = { ...current };

      if (preset === 'recommended') {
        updatedConfig = {
          ...updatedConfig,
          mode: 'recommended',
          suppressSyncNotifications: true,
          antiInternational: {
            ...updatedConfig.antiInternational,
            enabled: true,
            allowedCountryCodes: ['55'],
            allowIfAddedByAdmin: true,
            action: 'alert_only',
          },
          blacklist: {
            ...updatedConfig.blacklist,
            enabled: true,
            enableThreatIntelFeeds: true,
            action: 'kick_only',
          },
          botDefense: {
            ...updatedConfig.botDefense,
            enabled: true,
            antiRaid: true,
            kickVirtualVoip: false,
            maxJoinsWindowSeconds: 20,
            maxJoinsThreshold: 4,
            autoRevokeInviteLinkOnRaid: true,
          },
          antiLink: {
            ...updatedConfig.antiLink,
            enabled: true,
            blockWhatsappLinks: false,
            blockTelegramLinks: false,
            blockAllLinks: false,
            allowLinksInLinkGroups: true,
            checkMaliciousOnly: true,
            action: 'delete_and_warn',
            maxWarningsBeforeKick: 3,
          },
          mediaPolicy: {
            enabled: true,
            allowImages: true,
            allowVideos: true,
            allowAudios: true,
            allowStickers: true,
            allowDocuments: true,
            blockStickerFlood: true,
            action: 'delete_only',
          },
          visionDefense: {
            ...updatedConfig.visionDefense,
            enabled: true,
            strictness: 'safe',
            blockQrCodePix: true,
            blockPhishingBanners: true,
            blockAdultContent: true,
            action: 'delete_and_warn',
          },
          antiCrash: {
            enabled: true,
            maxMessageLength: 3500,
            action: 'delete_and_kick',
          },
          antiSpam: {
            enabled: false,
            maxMessagesPerWindow: 5,
            windowSeconds: 10,
            blockDuplicateMessages: true,
            action: 'delete_and_warn',
          },
          badWords: {
            ...updatedConfig.badWords,
            enabled: true,
            words: ['pix falso', 'hack', 'conteudo adulto', 'renda urgente'],
            action: 'delete_and_warn',
          },
        };
      } else if (preset === 'strict') {
        updatedConfig = {
          ...updatedConfig,
          mode: 'strict',
          suppressSyncNotifications: true,
          antiInternational: {
            ...updatedConfig.antiInternational,
            enabled: true,
            allowedCountryCodes: ['55'],
            allowIfAddedByAdmin: true,
            action: 'kick',
          },
          blacklist: {
            ...updatedConfig.blacklist,
            enabled: true,
            enableThreatIntelFeeds: true,
            action: 'kick_only',
          },
          botDefense: {
            ...updatedConfig.botDefense,
            enabled: true,
            antiRaid: true,
            kickVirtualVoip: true,
            maxJoinsWindowSeconds: 15,
            maxJoinsThreshold: 3,
            autoRevokeInviteLinkOnRaid: true,
          },
          antiLink: {
            ...updatedConfig.antiLink,
            enabled: true,
            blockWhatsappLinks: true,
            blockTelegramLinks: true,
            blockAllLinks: true,
            allowLinksInLinkGroups: false,
            checkMaliciousOnly: false,
            action: 'delete_and_kick',
            maxWarningsBeforeKick: 1,
          },
          mediaPolicy: {
            enabled: true,
            allowImages: false,
            allowVideos: false,
            allowAudios: false,
            allowStickers: false,
            allowDocuments: false,
            blockStickerFlood: true,
            action: 'delete_and_warn',
          },
          visionDefense: {
            ...updatedConfig.visionDefense,
            enabled: true,
            strictness: 'strict',
            blockQrCodePix: true,
            blockPhishingBanners: true,
            blockAdultContent: true,
            action: 'delete_and_kick',
          },
          antiCrash: {
            enabled: true,
            maxMessageLength: 2000,
            action: 'delete_and_kick',
          },
          antiSpam: {
            enabled: true,
            maxMessagesPerWindow: 3,
            windowSeconds: 10,
            blockDuplicateMessages: true,
            action: 'delete_and_warn',
          },
          badWords: {
            ...updatedConfig.badWords,
            enabled: true,
            words: ['pix falso', 'hack', 'conteudo adulto', 'renda urgente', '100% garantido'],
            action: 'delete_and_warn',
          },
        };
      }

      storage.saveGroupSecurityConfig(updatedConfig);
      res.json({
        success: true,
        message: `Modo "${preset}" aplicado com sucesso em todas as politicas.`,
        config: updatedConfig,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/group-admin/action/kick', async (req, res) => {
    try {
      const { groupId, participantPhone, groupName } = req.body;
      if (!groupId || !participantPhone) {
        return res.status(400).json({ success: false, error: 'groupId e participantPhone sao obrigatorios' });
      }
      const participantJid = participantPhone.includes('@') ? participantPhone : `${participantPhone.replace(/\D/g, '')}@s.whatsapp.net`;
      await whatsapp.removeParticipant(groupId, participantJid);

      storage.addGroupSecurityEvent({
        groupId,
        groupName: groupName || 'Grupo',
        participantId: participantJid,
        participantPhone: participantPhone.replace(/\D/g, ''),
        action: 'remove',
        details: 'Participante expulso manualmente pelo painel de controle.',
        automatedActionTaken: 'Expulso pelo Administrador',
      });

      res.json({ success: true });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/group-admin/action/revoke-link', async (req, res) => {
    try {
      const { groupId, groupName } = req.body;
      if (!groupId) {
        return res.status(400).json({ success: false, error: 'groupId e obrigatorio' });
      }
      const newCode = await whatsapp.revokeInviteLink(groupId);

      storage.addGroupSecurityEvent({
        groupId,
        groupName: groupName || 'Grupo',
        participantId: '',
        participantPhone: '',
        action: 'link_revoked',
        details: 'Link de convite do grupo revogado manualmente pelo administrador.',
        automatedActionTaken: 'Novo link gerado com sucesso',
      });

      res.json({ success: true, newCode, newInviteUrl: `https://chat.whatsapp.com/${newCode}` });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/group-admin/action/mute-group', async (req, res) => {
    try {
      const { groupId, mute, groupName } = req.body;
      if (!groupId || typeof mute !== 'boolean') {
        return res.status(400).json({ success: false, error: 'groupId e mute (boolean) sao obrigatorios' });
      }

      const secCfg = storage.getGroupSecurityConfig();
      const gName = groupName || 'Grupo';

      if (mute) {
        // Envia mensagem de fechamento ANTES de travar o grupo
        if (secCfg.nightMode?.sendAnnouncements !== false) {
          const closeMsg = (secCfg.nightMode?.closeMessage || 'Aviso aos membros: O grupo {grupo} esta temporariamente fechado para mensagens. Desejamos uma excelente noite e descanso a todos! Amanha retornaremos com nossas atividades normalmente.')
            .replace(/\{grupo\}/g, gName);
          try {
            await whatsapp.sendGroupMessage(groupId, closeMsg);
          } catch (e: any) {
            console.error('[MuteGroup] Falha ao enviar mensagem de fechamento:', e.message);
          }
        }
        await whatsapp.setGroupAnnounce(groupId, true);
      } else {
        // Abre o grupo primeiro para permitir o fluxo, em seguida envia a saudacao
        await whatsapp.setGroupAnnounce(groupId, false);
        if (secCfg.nightMode?.sendAnnouncements !== false) {
          const openMsg = (secCfg.nightMode?.openMessage || 'Bom dia a todos! O grupo {grupo} esta aberto. O envio de mensagens esta liberado para conversas e interacoes. Respeitem as regras e tenham um excelente dia!')
            .replace(/\{grupo\}/g, gName);
          try {
            await whatsapp.sendGroupMessage(groupId, openMsg);
          } catch (e: any) {
            console.error('[MuteGroup] Falha ao enviar mensagem de abertura:', e.message);
          }
        }
      }

      // Atualiza o target no storage
      const targets = storage.getTargets();
      const target = targets.find((t) => t.id === groupId);
      if (target) {
        target.isReadOnly = mute;
        storage.saveTargets(targets);
      }

      storage.addGroupSecurityEvent({
        groupId,
        groupName: gName,
        participantId: '',
        participantPhone: '',
        action: mute ? 'group_closed' : 'group_opened',
        flag: 'admin_command',
        details: mute ? 'Grupo silenciado pelo painel de controle com aviso aos membros.' : 'Grupo aberto para todos pelo painel com mensagem de recepcao.',
        automatedActionTaken: mute ? 'Grupo fechado com aviso' : 'Grupo aberto com saudacao',
      });

      res.json({ success: true, isMuted: mute });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  // --- Trancamento / Abertura em Lote (Batch Mute/Unmute / Toggle All Announce) ---
  app.post(['/api/group-admin/action/batch-mute', '/api/group-admin/action/toggle-all-announce'], async (req, res) => {
    try {
      const isMute = typeof req.body.mute === 'boolean'
        ? req.body.mute
        : typeof req.body.announce === 'boolean'
        ? req.body.announce
        : typeof req.body.lock === 'boolean'
        ? req.body.lock
        : null;

      if (isMute === null) {
        return res.status(400).json({ success: false, error: 'Campo mute/announce (boolean) e obrigatorio' });
      }
      const mute = isMute;
      const { groupIds } = req.body;

      const targets = storage.getTargets();
      const adminTargets = targets.filter(t => t.iAmAdmin || t.isOwner);
      const targetIds = Array.isArray(groupIds) && groupIds.length > 0
        ? groupIds
        : adminTargets.map(t => t.id);

      const secCfg = storage.getGroupSecurityConfig();
      let affectedCount = 0;

      for (const gid of targetIds) {
        const target = targets.find(t => t.id === gid);
        if (!target) continue;
        const gName = target.name || 'Grupo';

        try {
          if (mute) {
            if (secCfg.nightMode?.sendAnnouncements !== false) {
              const closeMsg = (secCfg.nightMode?.closeMessage || 'Aviso aos membros: O grupo {grupo} esta temporariamente fechado para mensagens. Desejamos uma excelente noite e descanso a todos! Amanha retornaremos com nossas atividades normalmente.')
                .replace(/\{grupo\}/g, gName);
              await whatsapp.sendGroupMessage(gid, closeMsg).catch(() => {});
            }
            await whatsapp.setGroupAnnounce(gid, true);
          } else {
            await whatsapp.setGroupAnnounce(gid, false);
            if (secCfg.nightMode?.sendAnnouncements !== false) {
              const openMsg = (secCfg.nightMode?.openMessage || 'Bom dia a todos! O grupo {grupo} esta aberto. O envio de mensagens esta liberado para conversas e interacoes. Respeitem as regras e tenham um excelente dia!')
                .replace(/\{grupo\}/g, gName);
              await whatsapp.sendGroupMessage(gid, openMsg).catch(() => {});
            }
          }
          target.isReadOnly = mute;
          affectedCount++;

          storage.addGroupSecurityEvent({
            groupId: gid,
            groupName: gName,
            participantId: '',
            participantPhone: '',
            action: mute ? 'group_closed' : 'group_opened',
            flag: 'admin_command',
            details: mute ? 'Grupo silenciado em acao em lote.' : 'Grupo reaberto em acao em lote.',
            automatedActionTaken: mute ? 'Grupo fechado para membros' : 'Grupo liberado para mensagens',
          });
        } catch (e: any) {
          console.warn(`[BatchMute] Erro ao alterar grupo ${gName}:`, e.message);
        }
      }

      storage.saveTargets(targets);
      res.json({ success: true, mute, affectedCount });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // --- Revogacao em Lote de Links de Convite ---
  app.post('/api/group-admin/action/batch-revoke-links', async (req, res) => {
    try {
      const { groupIds } = req.body;
      const targets = storage.getTargets();
      const adminTargets = targets.filter(t => t.iAmAdmin || t.isOwner);
      const targetIds = Array.isArray(groupIds) && groupIds.length > 0
        ? groupIds
        : adminTargets.map(t => t.id);

      let revokedCount = 0;
      const results: { groupId: string; groupName: string; newInviteUrl: string }[] = [];

      for (const gid of targetIds) {
        const target = targets.find(t => t.id === gid);
        if (!target) continue;
        const gName = target.name || 'Grupo';

        try {
          const newCode = await whatsapp.revokeInviteLink(gid);
          const newInviteUrl = `https://chat.whatsapp.com/${newCode}`;
          target.manualLink = newInviteUrl;
          revokedCount++;
          results.push({ groupId: gid, groupName: gName, newInviteUrl });

          storage.addGroupSecurityEvent({
            groupId: gid,
            groupName: gName,
            participantId: '',
            participantPhone: '',
            action: 'link_revoked',
            flag: 'admin_command',
            details: 'Link de convite renovado em lote pelo painel de controle.',
            automatedActionTaken: `Novo link gerado: ${newInviteUrl}`,
          });
        } catch (e: any) {
          console.warn(`[BatchRevoke] Erro ao revogar link de ${gName}:`, e.message);
        }
      }

      storage.saveTargets(targets);
      res.json({ success: true, revokedCount, results });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // --- Atualizacao & Padronizacao de Descricao de Grupo com IA ---
  app.get('/api/group-admin/groups/:groupId/description', async (req, res) => {
    try {
      const { groupId } = req.params;
      const targets = storage.getTargets();
      const target = targets.find(t => t.id === groupId);
      let description = target?.description || '';

      if (whatsapp.getStatus().status === 'connected') {
        try {
          const meta = await whatsapp.getGroupMetadata(groupId);
          if (meta && typeof meta.desc === 'string') {
            description = meta.desc;
          }
        } catch (e) {}
      }

      res.json({ success: true, groupId, description, groupName: target?.name || 'Grupo' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/group-admin/groups/:groupId/ai-standardize-description', async (req, res) => {
    try {
      const { groupId } = req.params;
      const { category, tone, customRules, includePresentationRule, includePublicationLimit, maxPublications } = req.body;
      const targets = storage.getTargets();
      const target = targets.find(t => t.id === groupId);
      const groupName = target?.name || req.body.groupName || 'Comunidade';
      const currentDesc = target?.description || req.body.currentDescription || '';

      const description = await aiAnalyzer.standardizeGroupDescription({
        groupName,
        currentDescription: currentDesc,
        category,
        tone,
        customRules,
        includePresentationRule,
        includePublicationLimit,
        maxPublications,
      });

      res.json({ success: true, groupId, groupName, description });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/group-admin/groups/:groupId/description', async (req, res) => {
    try {
      const { groupId } = req.params;
      const { description } = req.body;
      if (typeof description !== 'string') {
        return res.status(400).json({ success: false, error: 'Campo description (string) e obrigatorio' });
      }

      await whatsapp.updateGroupDescription(groupId, description);

      const targets = storage.getTargets();
      const target = targets.find(t => t.id === groupId);
      const groupName = target?.name || 'Grupo';

      storage.addGroupSecurityEvent({
        groupId,
        groupName,
        participantId: '',
        participantPhone: '',
        action: 'description_updated',
        flag: 'normal',
        details: 'Descricao e regras da comunidade atualizadas pelo painel de controle.',
        automatedActionTaken: 'Descricao do grupo atualizada no WhatsApp',
      });

      res.json({ success: true, groupId, description });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/group-admin/action/warn', async (req, res) => {
    try {
      const { groupId, participantPhone, reason, groupName } = req.body;
      if (!groupId || !participantPhone) {
        return res.status(400).json({ success: false, error: 'groupId e participantPhone sao obrigatorios' });
      }

      const cleanPhone = participantPhone.replace(/\D/g, '');
      const cleanReason = reason || 'Infracao as regras da comunidade';
      const result = storage.addMemberWarning(groupId, cleanPhone, cleanReason);

      let actionTaken = `Advertencia ${result.warnCount}/3 aplicada`;

      if (result.maxReached) {
        try {
          const participantJid = participantPhone.includes('@') ? participantPhone : `${cleanPhone}@s.whatsapp.net`;
          await whatsapp.removeParticipant(groupId, participantJid);
          actionTaken = 'Limite de advertencias atingido (3/3). Membro expulso automaticamente.';
        } catch (kErr: any) {
          actionTaken = `Advertencia 3/3 registrada. Falha ao expulsar: ${kErr.message}`;
        }
      }

      storage.addGroupSecurityEvent({
        groupId,
        groupName: groupName || 'Grupo',
        participantId: `${cleanPhone}@s.whatsapp.net`,
        participantPhone: cleanPhone,
        action: result.maxReached ? 'remove' : 'warn',
        flag: 'admin_command',
        details: `Advertencia aplicada (${result.warnCount}/3): ${cleanReason}`,
        automatedActionTaken: actionTaken,
      });

      res.json({ success: true, ...result, actionTaken });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/group-admin/action/reset-warns', (req, res) => {
    try {
      const { groupId, participantPhone } = req.body;
      if (!groupId) {
        return res.status(400).json({ success: false, error: 'groupId e obrigatorio' });
      }
      storage.resetMemberWarnings(groupId, participantPhone);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/group-admin/groups/:id/contacts.csv', async (req, res) => {
    try {
      const groupId = req.params.id;
      const targets = storage.getTargets();
      const target = targets.find((t) => t.id === groupId);
      const groupName = target?.name || 'Grupo';

      let participantsList: Array<{ id: string; admin?: string | null }> = [];

      try {
        const metadata = await whatsapp.getGroupMetadata(groupId);
        if (metadata && Array.isArray(metadata.participants)) {
          participantsList = metadata.participants;
        }
      } catch (metaErr) {
        console.warn(`[CSV Export] Nao foi possivel buscar metadados em tempo real de ${groupId}, usando cache.`);
        if (target?.admins) {
          participantsList = target.admins.map((a) => ({ id: a.id || `${a.phone}@s.whatsapp.net`, admin: 'admin' }));
        }
      }

      const rows: string[] = ['Telefone,Cargo,Identificador WhatsApp,Comunidade'];
      for (const p of participantsList) {
        const phone = p.id.split('@')[0].replace(/\D/g, '');
        const role = p.admin === 'superadmin' ? 'Dono/Criador' : p.admin === 'admin' ? 'Administrador' : 'Membro';
        rows.push(`+${phone},${role},${p.id},"${groupName.replace(/"/g, '""')}"`);
      }

      const csvContent = rows.join('\r\n');
      const safeFilename = `contatos_${groupName.replace(/[^a-zA-Z0-9_-]/g, '_')}_${new Date().toISOString().slice(0, 10)}.csv`;

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      res.send('\uFEFF' + csvContent); // BOM UTF-8 para Excel abrir acentos perfeitamente
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ROTA DE TESTE E SIMULACAO DE DEFESA
  app.post('/api/group-admin/test/simulate-event', (req, res) => {
    try {
      const { type, groupId, groupName, phone } = req.body;
      const secConfig = storage.getGroupSecurityConfig();
      const gId = groupId || '120363000000000000@g.us';
      const gName = groupName || 'Comunidade Oficial de Teste';
      const simPhone = (phone ? phone.replace(/\D/g, '') : '') || (type === 'international' ? '14155550199' : '5511988887777');

      let event: any = null;

      if (type === 'international') {
        const actionTaken = secConfig.antiInternational.action === 'kick'
          ? 'Expulso automaticamente por DDI estrangeiro (+1) nao autorizado'
          : 'Alerta de DDI estrangeiro (+1) emitido para moderadores';

        event = storage.addGroupSecurityEvent({
          groupId: gId,
          groupName: gName,
          participantId: `${simPhone}@s.whatsapp.net`,
          participantPhone: simPhone,
          action: secConfig.antiInternational.action === 'kick' ? 'remove' : 'join',
          flag: 'international',
          details: `Simulacao: Numero estrangeiro (+${simPhone}) ingressou na comunidade.`,
          automatedActionTaken: actionTaken,
        });

        storage.addNotification(
          'verification',
          `Teste Anti-Internacional: ${gName}`,
          `Simulacao de entrada internacional (+${simPhone}). Acao executada: ${actionTaken}.`,
          { groupId: gId, phone: simPhone, simulation: true }
        );
      } else if (type === 'blacklist') {
        const actionTaken = secConfig.blacklist.action === 'kick_only'
          ? 'Expulso imediatamente por constar na Lista Negra'
          : 'Alerta de Lista Negra emitido';

        event = storage.addGroupSecurityEvent({
          groupId: gId,
          groupName: gName,
          participantId: `${simPhone}@s.whatsapp.net`,
          participantPhone: simPhone,
          action: 'remove',
          flag: 'blacklist',
          details: `Simulacao: Numero marcado na Lista Negra (+${simPhone}) tentou ingressar.`,
          automatedActionTaken: actionTaken,
        });

        storage.addNotification(
          'verification',
          `Teste Lista Negra: ${gName}`,
          `Simulacao de bloqueio de invasor listado (+${simPhone}). Acao executada: ${actionTaken}.`,
          { groupId: gId, phone: simPhone, simulation: true }
        );
      } else if (type === 'raid') {
        const actionTaken = secConfig.botDefense.autoRevokeInviteLinkOnRaid
          ? 'Ataque em massa neutralizado: Link de convite do grupo revogado e novo link gerado'
          : 'Ataque em massa detectado: Alerta sonoro emitido para administradores';

        event = storage.addGroupSecurityEvent({
          groupId: gId,
          groupName: gName,
          participantId: 'multi_bot_wave',
          participantPhone: 'multiplos',
          action: 'link_revoked',
          flag: 'bot_detected',
          details: 'Simulacao: Onda de 8 ingressos em menos de 3 segundos (Ataque Raid Neutralizado).',
          automatedActionTaken: actionTaken,
        });

        storage.addNotification(
          'verification',
          `Alerta Anti-Raid: ${gName}`,
          `Simulacao de ataque em massa neutralizada com sucesso. Acao: ${actionTaken}.`,
          { groupId: gId, simulation: true }
        );
      } else if (type === 'anti_link') {
        const actionTaken = secConfig.antiLink.action === 'delete_and_kick'
          ? 'Mensagem apagada e remetente expulso imediatamente'
          : secConfig.antiLink.action === 'delete_and_warn'
          ? 'Mensagem com link apagada e advertencia 1/3 aplicada'
          : 'Mensagem com link apagada';

        event = storage.addGroupSecurityEvent({
          groupId: gId,
          groupName: gName,
          participantId: `${simPhone}@s.whatsapp.net`,
          participantPhone: simPhone,
          action: secConfig.antiLink.action === 'delete_and_kick' ? 'remove' : 'msg_deleted',
          flag: 'anti_link',
          details: 'Simulacao: Link de convite nao autorizado detectado na mensagem do membro.',
          automatedActionTaken: actionTaken,
        });

        storage.addNotification(
          'verification',
          `Teste Anti-Link: ${gName}`,
          `Simulacao de envio de link proibido (+${simPhone}). Acao executada: ${actionTaken}.`,
          { groupId: gId, phone: simPhone, simulation: true }
        );
      } else if (type === 'anti_trava') {
        const actionTaken = secConfig.antiCrash.action === 'delete_and_kick'
          ? 'Trava/Payload apagado e invasor expulso imediatamente'
          : 'Mensagem com padrao de travamento apagada e advertencia aplicada';

        event = storage.addGroupSecurityEvent({
          groupId: gId,
          groupName: gName,
          participantId: `${simPhone}@s.whatsapp.net`,
          participantPhone: simPhone,
          action: 'remove',
          flag: 'anti_crash',
          details: 'Simulacao: Tentativa de envio de trava-zap (4.200 caracteres com flood de mencoes).',
          automatedActionTaken: actionTaken,
        });

        storage.addNotification(
          'verification',
          `Teste Anti-Trava: ${gName}`,
          `Simulacao de ataque de travamento neutralizado (+${simPhone}). Acao executada: ${actionTaken}.`,
          { groupId: gId, phone: simPhone, simulation: true }
        );
      } else if (type === 'bad_words') {
        const actionTaken = secConfig.badWords.action === 'delete_and_warn'
          ? 'Termo proibido apagado e advertencia 1/3 aplicada ao participante'
          : 'Mensagem com termo ofensivo ou golpe apagada';

        event = storage.addGroupSecurityEvent({
          groupId: gId,
          groupName: gName,
          participantId: `${simPhone}@s.whatsapp.net`,
          participantPhone: simPhone,
          action: 'msg_deleted',
          flag: 'bad_words',
          details: 'Simulacao: Mensagem com palavra restrita ou promessa fraudulenta detectada.',
          automatedActionTaken: actionTaken,
        });

        storage.addNotification(
          'verification',
          `Teste Palavra Proibida: ${gName}`,
          `Simulacao de deteccao de termo proibido (+${simPhone}). Acao executada: ${actionTaken}.`,
          { groupId: gId, phone: simPhone, simulation: true }
        );
      } else {
        event = storage.addGroupSecurityEvent({
          groupId: gId,
          groupName: gName,
          participantId: `${simPhone}@s.whatsapp.net`,
          participantPhone: simPhone,
          action: 'join',
          flag: 'normal',
          details: 'Simulacao: Ingresso regular de novo membro na comunidade.',
          automatedActionTaken: 'Boas-vindas enviadas e membro registrado',
        });
      }

      res.json({ success: true, event });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================================================
  // ROTAS: BANCO DE HASHES DE MÍDIAS (ZERO TOKEN AI SAVER) & MODERAÇÃO
  // ==========================================================================
  app.get('/api/media-hashes/stats', async (_req, res) => {
    try {
      const stats = await mediaHashService.getStats();
      res.json({ success: true, stats });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/media-hashes', async (req, res) => {
    try {
      const { verdict, mediaType, limit, search } = req.query;
      const hashes = await mediaHashService.listHashes({
        verdict: verdict as string,
        mediaType: mediaType as string,
        limit: limit ? Number(limit) : 50,
        search: search as string,
      });
      res.json({ success: true, hashes });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/media-hashes', async (req, res) => {
    try {
      const { hash, mediaType, verdict, category, reason, groupId, senderPhone } = req.body;
      if (!hash || !mediaType || !verdict) {
        return res.status(400).json({ success: false, error: 'hash, mediaType e verdict são obrigatórios.' });
      }
      const record = await mediaHashService.registerHash({
        hash,
        mediaType,
        verdict,
        category,
        reason,
        groupId,
        senderPhone,
      });
      res.json({ success: true, record });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.put('/api/media-hashes/:hash/verdict', async (req, res) => {
    try {
      const { verdict, reason } = req.body;
      if (!verdict) {
        return res.status(400).json({ success: false, error: 'O novo verdict é obrigatório.' });
      }
      const ok = await mediaHashService.updateVerdict(req.params.hash, verdict, reason);
      res.json({ success: ok });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================================================
  // ROTAS: GESTOR DE PROXIES RESIDENCIAIS / MOVEIS
  // ==========================================================================
  app.get('/api/proxies', async (req, res) => {
    try {
      const proxies = await ProxyManagerService.listProxies();
      res.json(proxies);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha ao listar proxies.' });
    }
  });

  app.post('/api/proxies', async (req, res) => {
    try {
      const proxy = await ProxyManagerService.createProxy(req.body);
      res.json(proxy);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha ao cadastrar proxy.' });
    }
  });

  app.put('/api/proxies/:id', async (req, res) => {
    try {
      const proxy = await ProxyManagerService.updateProxy(req.params.id, req.body);
      if (!proxy) {
        res.status(404).json({ error: 'Proxy nao encontrado.' });
        return;
      }
      res.json(proxy);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha ao atualizar proxy.' });
    }
  });

  app.delete('/api/proxies/:id', async (req, res) => {
    try {
      const ok = await ProxyManagerService.deleteProxy(req.params.id);
      res.json({ success: ok });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha ao remover proxy.' });
    }
  });

  app.post('/api/proxies/:id/test', async (req, res) => {
    try {
      const testResult = await ProxyManagerService.testProxy(req.params.id);
      res.json(testResult);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha no teste de proxy.' });
    }
  });

  // ==========================================================================
  // ROTAS: MULTI-INSTANCIAS / POOL DE CHIPS & CHIP WARMING
  // ==========================================================================
  app.get('/api/instances', async (req, res) => {
    try {
      const instances = await InstancePoolService.listInstances();
      res.json(instances);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha ao listar instâncias.' });
    }
  });

  app.post('/api/instances', async (req, res) => {
    try {
      const instance = await InstancePoolService.createInstance(req.body);
      res.json(instance);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha ao criar instancia.' });
    }
  });

  app.get('/api/instances/:id/session', async (req, res) => {
    try {
      res.json({ success: true, session: whatsappSessionManager.getStatus(req.params.id) });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message || 'Falha ao consultar sessão.' });
    }
  });

  app.post('/api/instances/:id/session/connect', async (req, res) => {
    try {
      const session = await whatsappSessionManager.connect(req.params.id);
      res.status(202).json({ success: true, session });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message || 'Falha ao conectar sessão.' });
    }
  });

  app.post('/api/instances/:id/session/disconnect', async (req, res) => {
    try {
      await whatsappSessionManager.disconnect(req.params.id);
      res.json({ success: true, session: whatsappSessionManager.getStatus(req.params.id) });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message || 'Falha ao desconectar sessão.' });
    }
  });

  app.put('/api/instances/:id', async (req, res) => {
    try {
      const instance = await InstancePoolService.updateInstance(req.params.id, req.body);
      if (!instance) {
        res.status(404).json({ error: 'Instancia nao encontrada.' });
        return;
      }
      res.json(instance);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha ao atualizar instancia.' });
    }
  });

  app.delete('/api/instances/:id', async (req, res) => {
    try {
      const ok = await InstancePoolService.deleteInstance(req.params.id);
      res.json({ success: ok });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha ao excluir instancia.' });
    }
  });

  app.get('/api/instances/warming/schedules', async (req, res) => {
    try {
      const schedules = await InstancePoolService.listWarmingSchedules();
      res.json(schedules);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha ao listar aquecimentos.' });
    }
  });

  app.post('/api/instances/warming/schedules', async (req, res) => {
    try {
      const schedule = await InstancePoolService.createWarmingSchedule(req.body);
      res.json(schedule);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha ao criar agendamento de aquecimento.' });
    }
  });

  app.put('/api/instances/warming/schedules/:id/toggle', async (req, res) => {
    try {
      await InstancePoolService.toggleWarmingSchedule(req.params.id, req.body.active);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha ao alternar aquecimento.' });
    }
  });

  app.delete('/api/instances/warming/schedules/:id', async (req, res) => {
    try {
      const ok = await InstancePoolService.deleteWarmingSchedule(req.params.id);
      res.json({ success: ok });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha ao excluir aquecimento.' });
    }
  });

  // --- Rotas Operacionais do Motor de Aquecimento Orgânico P2P ---
  app.get('/api/instances/warming/status', async (_req, res) => {
    try {
      const stats = await chipWarmupEngine.getWarmupEngineStats();
      res.json({ success: true, stats });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/instances/warming/trigger', async (_req, res) => {
    try {
      const result = await chipWarmupEngine.runNextScheduledWarmup();
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/instances/warming/test-exchange', async (req, res) => {
    try {
      const { sourceInstanceId, targetInstanceId, message } = req.body || {};
      if (!sourceInstanceId || !targetInstanceId) {
        return res.status(400).json({ success: false, error: 'sourceInstanceId e targetInstanceId são obrigatórios.' });
      }
      const result = await chipWarmupEngine.sendWarmupMessage({
        sourceInstanceId,
        targetInstanceId,
        message: message || 'Fala meu amigo! Teste de aquecimento orgânico P2P do sistema.',
      });
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================================================
  // ROTAS: NOTIFICACOES E ALERTAS (TELEGRAM & DISCORD)
  // ==========================================================================
  app.get('/api/system-notifications', async (req, res) => {
    try {
      const config = await AlertNotificationService.getConfig();
      res.json(config);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha ao obter notificacoes.' });
    }
  });

  app.put('/api/system-notifications', async (req, res) => {
    try {
      const updated = await AlertNotificationService.updateConfig(req.body);
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha ao salvar notificacoes.' });
    }
  });

  app.post('/api/system-notifications/test', async (req, res) => {
    try {
      const result = await AlertNotificationService.sendTest(req.body.channel || 'all');
      res.json({ success: true, results: result });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha ao disparar teste de notificacao.' });
    }
  });

  // ==========================================================================
  // ROTAS: GESTAO DE CHAVES DE API (INBOUND WEBHOOKS)
  // ==========================================================================
  app.get('/api/api-keys', async (req, res) => {
    try {
      const keys = await ApiKeyService.listKeys();
      res.json(keys);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha ao listar chaves de API.' });
    }
  });

  app.post('/api/api-keys', async (req, res) => {
    try {
      const { name, permissions, rateLimitPerMinute } = req.body;
      if (!name || typeof name !== 'string') {
        res.status(400).json({ error: 'Nome descritivo da chave e obrigatorio.' });
        return;
      }
      const newKey = await ApiKeyService.createKey(name, permissions, rateLimitPerMinute);
      res.json(newKey);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha ao gerar chave de API.' });
    }
  });

  app.put('/api/api-keys/:id/toggle', async (req, res) => {
    try {
      await ApiKeyService.toggleKey(req.params.id, req.body.active);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha ao alternar chave de API.' });
    }
  });

  app.delete('/api/api-keys/:id', async (req, res) => {
    try {
      const ok = await ApiKeyService.deleteKey(req.params.id);
      res.json({ success: ok });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Falha ao revogar chave de API.' });
    }
  });

  // ==========================================================================
  // ROTAS: META SOCIAL STUDIO & AUTO-POSTER SAAS (INTEGRACAO SYSTEM TO BOT)
  // ==========================================================================
  app.get('/api/meta-social/status', (_req, res) => {
    try {
      res.json({ success: true, ...metaSocialService.getStatus() });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/meta-social/settings', (req, res) => {
    try {
      const status = metaSocialService.updateSettings(req.body || {});
      res.json({ success: true, ...status });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/meta-social/brands', (req, res) => {
    try {
      const brand = metaSocialService.saveBrand(req.body || {});
      res.json({ success: true, brand, status: metaSocialService.getStatus() });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/meta-social/brands/:id', (req, res) => {
    try {
      const ok = metaSocialService.deleteBrand(req.params.id);
      res.json({ success: ok, status: metaSocialService.getStatus() });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/meta-social/discover', async (req, res) => {
    try {
      const accounts = await metaSocialService.discoverAccounts(req.body?.userToken);
      res.json({ success: true, count: accounts.length, accounts });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/meta-social/connect-account', (req, res) => {
    try {
      const status = metaSocialService.connectDiscoveredAccount(req.body || {});
      res.json({ success: true, message: 'Conta vinculada em 1 clique com sucesso!', ...status });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/meta-social/test-connections', async (req, res) => {
    try {
      const results = await metaSocialService.testConnections(req.body?.brandId);
      res.json({ success: true, results });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/meta-social/generate-draft', async (req, res) => {
    try {
      const draft = await metaSocialService.generateMultiNetworkDraft(req.body || {});
      res.json({ success: true, draft });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/meta-social/publish', async (req, res) => {
    try {
      const publication = await metaSocialService.publishMultiNetwork(req.body || {});
      res.json({ success: true, publication, status: metaSocialService.getStatus() });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  // --- OAuth 2.0 Oficial Facebook Login for Business & Long-Lived Token Exchange (v27.0) ---
  app.post('/api/meta-social/oauth/config', (req, res) => {
    try {
      const status = metaSocialService.saveOAuthConfig(req.body || {});
      res.json({ success: true, ...status });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.get('/api/meta-social/oauth/url', (req, res) => {
    try {
      const origin = (req.query.origin as string) || `${req.protocol}://${req.get('host')}`;
      const data = metaSocialService.buildOAuthDialogUrl(origin);
      res.json({ success: true, ...data });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/meta-social/oauth/exchange-token', async (req, res) => {
    try {
      const result = await metaSocialService.exchangeAndInspectToken(req.body?.token);
      res.json({ success: true, ...result, status: metaSocialService.getStatus() });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  // --- Automação de Comentários & Direct (Comment-to-DM Engine v27.0) ---
  app.post('/api/meta-social/comment-rules', (req, res) => {
    try {
      const rule = metaSocialService.saveCommentRule(req.body || {});
      res.json({ success: true, rule, status: metaSocialService.getStatus() });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.put('/api/meta-social/comment-rules/:id/toggle', (req, res) => {
    try {
      const rule = metaSocialService.toggleCommentRule(req.params.id, Boolean(req.body?.enabled));
      if (!rule) return res.status(404).json({ success: false, error: 'Regra nao encontrada.' });
      res.json({ success: true, rule, status: metaSocialService.getStatus() });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/meta-social/comment-rules/:id', (req, res) => {
    try {
      const ok = metaSocialService.deleteCommentRule(req.params.id);
      res.json({ success: ok, status: metaSocialService.getStatus() });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/meta-social/comment-rules/simulate', async (req, res) => {
    try {
      const result = await metaSocialService.processCommentEvent(req.body || {});
      res.json({ success: true, ...result, status: metaSocialService.getStatus() });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  // ==========================================================================
  // ROTAS: CONFORMIDADE OFICIAL META WHATSAPP CLOUD API (24H, TEMPLATES, OPT-OUT)
  // ==========================================================================
  app.get('/api/whatsapp-cloud/compliance', (_req, res) => {
    res.json({ success: true, compliance: whatsappCloudService.getComplianceStatus() });
  });

  app.post('/api/whatsapp-cloud/compliance', (req, res) => {
    try {
      const compliance = whatsappCloudService.updateComplianceConfig(req.body || {});
      res.json({ success: true, compliance });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/whatsapp-cloud/compliance/send-template', async (req, res) => {
    try {
      const { toPhone, templateName, languageCode, components } = req.body || {};
      if (!toPhone) {
        return res.status(400).json({ success: false, error: 'O numero de destino (toPhone) e obrigatorio.' });
      }
      const result = await whatsappCloudService.sendTemplateMessage(toPhone, templateName || 'hello_world', languageCode || 'pt_BR', components || []);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/whatsapp-cloud/compliance/send-interactive', async (req, res) => {
    try {
      const { toPhone, bodyText, buttons, footerText } = req.body || {};
      if (!toPhone || !bodyText || !Array.isArray(buttons)) {
        return res.status(400).json({ success: false, error: 'toPhone, bodyText e buttons sao obrigatorios.' });
      }
      const result = await whatsappCloudService.sendInteractiveButtons(toPhone, bodyText, buttons, footerText);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Garante que qualquer rota /api/* inexistente retorne JSON 404 padronizado
  app.all('/api/*', (req, res) => {
    res.status(404).json({
      success: false,
      error: `Endpoint da API nao encontrado: ${req.method} ${req.path}`,
    });
  });

  app.get('*', (req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  // Middleware Global de Tratamento de Erros e Supressao de Stack Traces
  app.use((err: any, req: Request, res: Response, next: express.NextFunction) => {
    console.error('[Unhandled Server Error]', err?.message || err);
    if (res.headersSent) {
      return next(err);
    }
    res.status(err?.status || 500).json({
      success: false,
      error: process.env.NODE_ENV === 'production'
        ? 'Ocorreu um erro interno no processamento. Nossa equipe de seguranca foi notificada.'
        : (err?.message || 'Erro interno no servidor.'),
    });
  });

  return app;
}
