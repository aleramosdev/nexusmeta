import type { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { ForbiddenError, NotFoundError, ValidationError } from '../middlewares/http.middleware.js';
import { aiRepository } from '../repositories/aiRepository.js';
import { tenantRepository } from '../repositories/tenantRepository.js';
import { AI_PROVIDER_CATALOG, CURATED_AI_MODELS, aiRouterService } from '../services/ai/aiRouterService.js';
import {
  type AiImageEngine,
  type AiStickerGenerationMode,
  type AiVisualStyle,
  generateAiAvatarImage,
  generateExpressionStickerPack,
  generateSingleCustomSticker,
  parseAiCustomization,
  STICKER_MODEL_CATALOG,
  type StickerExpression,
} from '../services/ai/aiAvatarService.js';
import { aiUsageService } from '../services/ai/aiUsageService.js';
import { ADVISOR_TONES, configAdvisorService, isAdvisorTone } from '../services/ai/configAdvisorService.js';
import { fridayEngine } from '../services/ai/fridayEngine.js';
import { knowledgeService } from '../services/ai/knowledgeService.js';
import { logService } from '../services/audit/logService.js';
import { cryptoService } from '../services/security/cryptoService.js';
import { tenantService } from '../services/tenantService.js';
import { getGroupRecord } from '../services/whatsapp/groupHelper.js';

export const playgroundBodySchema = z.object({
  message: z.string().trim().min(1, 'Digite uma mensagem para testar a IA.').max(6000),
  groupJid: z.string().trim().max(160).optional().default('playground@g.us'),
  isPendingPresentation: z.boolean().optional().default(false),
  overrideGroupPersona: z.string().max(1200).optional(),
  senderRole: z.enum(['OWNER', 'ADMIN', 'MEMBER', 'NEWCOMER']).optional(),
});

export const knowledgeBodySchema = z.object({
  title: z.string().trim().min(1, 'Informe título e conteúdo (mínimo 10 caracteres) para o documento RAG.').max(200),
  content: z
    .string()
    .trim()
    .min(10, 'Informe título e conteúdo (mínimo 10 caracteres) para o documento RAG.')
    .max(50000),
  groupJid: z.string().trim().max(160).nullable().optional(),
  isActive: z.boolean().optional(),
});

export const recommendConfigBodySchema = z.object({
  targetType: z.enum(['group', 'community'], {
    message: 'Informe targetType válido: "group" ou "community".',
  }),
  targetId: z.string().trim().min(1, 'Informe o identificador do grupo ou comunidade.').max(120),
  tone: z.string().trim().min(1, 'Selecione um tom de personalização válido.'),
  customInstructions: z.string().max(600).optional(),
  mode: z.enum(['instant', 'deep_ai']).optional(),
});

const aiProviderEnum = z.enum([
  'gemini',
  'groq',
  'openrouter',
  'mistral',
  'openai',
  'anthropic',
  'deepseek',
  'custom',
]);

export const discoverModelsBodySchema = z.object({
  provider: aiProviderEnum,
  credentialId: z.string().trim().max(80).nullable().optional(),
  apiKey: z.string().trim().max(300).optional(),
  customBaseUrl: z.string().trim().max(300).nullable().optional(),
});

export const replaceAiRoutesBodySchema = z.object({
  routes: z
    .array(
      z.object({
        id: z.string().trim().max(80).optional(),
        provider: aiProviderEnum,
        credentialId: z.string().trim().max(80).nullable().optional(),
        modelId: z.string().trim().min(1, 'Informe o identificador do modelo.').max(160),
        tier: z.enum(['free', 'paid']).optional(),
        modalityScope: z.enum(['all', 'text', 'vision', 'audio', 'json']).optional(),
        customBaseUrl: z.string().trim().max(300).nullable().optional(),
        isEnabled: z.boolean().optional(),
      })
    )
    .max(30),
});

export const testAiRouteBodySchema = z.object({
  provider: aiProviderEnum,
  modelId: z.string().trim().min(1, 'Informe o modelo para testar.').max(160),
  credentialId: z.string().trim().max(80).nullable().optional(),
  customBaseUrl: z.string().trim().max(300).nullable().optional(),
});

export const applyRecommendedConfigBodySchema = z.object({
  targetType: z.enum(['group', 'community'], {
    message: 'Informe targetType válido: "group" ou "community".',
  }),
  targetId: z.string().trim().min(1, 'Informe o identificador do grupo ou comunidade.').max(120),
  configPatch: z.record(z.string(), z.unknown()),
  onlyAdminGroups: z.boolean().optional(),
  toneLabel: z.string().max(80).optional(),
  communityDescription: z.string().optional(),
});

class AiController {
  public async getConfig(req: Request, res: Response): Promise<void> {
    const data = await tenantService.getById(req.effectiveTenantId!);
    if (!data) {
      throw new NotFoundError('Conta não encontrada.');
    }
    const keyStatus = await tenantService.resolveGeminiKey(req.effectiveTenantId!);
    const rawKey = data.tenant.geminiApiKey || '';
    const isRestricted = Boolean(req.isImpersonating);
    const maskedKey = isRestricted
      ? data.tenant.hasCustomGeminiKey
        ? 'OCULTA (Modo Administrador)'
        : ''
      : rawKey.length > 8
      ? `${rawKey.slice(0, 6)}...${rawKey.slice(-4)}`
      : '';

    const gsJson = await tenantRepository.getGlobalSettingsJson(req.effectiveTenantId!).catch(() => null);
    const aiCustomization = parseAiCustomization(gsJson);

    res.json({
      success: true,
      config: {
        hasCustomGeminiKey: data.tenant.hasCustomGeminiKey,
        maskedGeminiKey: maskedKey,
        apiAccessRestricted: isRestricted,
        activeKeySource: keyStatus.source,
        keyError: keyStatus.error || null,
        allowGlobalAiKey: Boolean(data.plan?.allowGlobalAiKey),
        aiMonthlyLimit: data.plan?.aiMonthlyLimit || 500,
        aiUsageCount: data.tenant.aiUsageCount,
        aiUsageMonth: data.tenant.aiUsageMonth,
        aiName: data.tenant.aiName,
        aiRoleTitle: data.tenant.aiRoleTitle,
        aiTemperature: data.tenant.aiTemperature,
        aiAutoAnalyzeMedia: data.tenant.aiAutoAnalyzeMedia,
        aiSystemPrompt: data.tenant.aiSystemPrompt,
        aiKnowledgeBase: data.tenant.aiKnowledgeBase,
        aiPersonality: data.tenant.aiPersonality,
        aiSplitMessages: data.tenant.aiSplitMessages,
        aiTypingSimulation: data.tenant.aiTypingSimulation,
        aiCustomization,
      },
    });
  }

  public async updateConfig(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const {
      geminiApiKey,
      aiName,
      aiRoleTitle,
      aiTemperature,
      aiAutoAnalyzeMedia,
      aiSystemPrompt,
      aiKnowledgeBase,
      aiPersonality,
      aiSplitMessages,
      aiTypingSimulation,
      aiCustomization,
    } = req.body || {};

    if (geminiApiKey !== undefined) {
      if (req.isImpersonating) {
        throw new ForbiddenError(
          'Por privacidade, o administrador não tem permissão para visualizar ou alterar chaves de API do cliente.'
        );
      }
      const rawVal = geminiApiKey === null || String(geminiApiKey).trim() === '' ? null : String(geminiApiKey).trim();
      const encrypted = rawVal ? cryptoService.encrypt(rawVal) : null;
      const persistedKey = await aiRepository.saveGeminiCredentialTransaction({
        tenantId,
        newCredId: uuidv4(),
        rawVal,
        encryptedKey: encrypted,
        keyHash: rawVal ? cryptoService.sha256(rawVal) : null,
        keyPreview: rawVal ? cryptoService.maskKey(rawVal) : null,
      });
      if (rawVal && (!persistedKey || cryptoService.decrypt(persistedKey) !== rawVal)) {
        throw new Error('Falha ao confirmar gravação da chave API no banco de dados.');
      }
    }

    const tempNum = aiTemperature !== undefined ? Math.min(1.5, Math.max(0.0, Number(aiTemperature))) : null;

    await aiRepository.updateTenantAiFields({
      tenantId,
      aiName: aiName !== undefined ? String(aiName).trim().slice(0, 50) || 'Gege' : null,
      aiRoleTitle: aiRoleTitle !== undefined ? String(aiRoleTitle).trim().slice(0, 110) || 'seu moderador destemido' : null,
      aiTemperature: tempNum !== null && !Number.isNaN(tempNum) ? tempNum : null,
      aiAutoAnalyzeMedia: aiAutoAnalyzeMedia !== undefined ? Boolean(aiAutoAnalyzeMedia) : null,
      aiSystemPrompt: aiSystemPrompt !== undefined ? String(aiSystemPrompt) : null,
      aiKnowledgeBase: aiKnowledgeBase !== undefined ? String(aiKnowledgeBase) : null,
      aiPersonality: aiPersonality !== undefined ? String(aiPersonality) : null,
      aiSplitMessages: aiSplitMessages !== undefined ? Boolean(aiSplitMessages) : null,
      aiTypingSimulation: aiTypingSimulation !== undefined ? Boolean(aiTypingSimulation) : null,
    });

    if (aiCustomization && typeof aiCustomization === 'object') {
      const gsJson = await tenantRepository.getGlobalSettingsJson(tenantId).catch(() => null);
      let existingSettings: Record<string, any> = {};
      try {
        existingSettings = gsJson ? JSON.parse(gsJson) : {};
      } catch {}
      const merged = {
        ...existingSettings,
        aiCustomization: {
          ...(existingSettings.aiCustomization || {}),
          ...aiCustomization,
        },
      };
      await tenantRepository.updateGlobalSettingsJson(tenantId, JSON.stringify(merged));
    }

    const updated = await tenantService.getById(tenantId);

    await logService.record({
      tenantId,
      category: 'ai_decision',
      severity: 'info',
      actorName: req.user!.username,
      title: `Configurações da IA ${updated?.tenant.aiName || 'IA'} atualizadas${
        geminiApiKey !== undefined ? ' (chave API criptografada e salva)' : ''
      }`,
      actionTaken: 'ai_config_updated',
    });

    res.json({
      success: true,
      verifiedSaved: Boolean(geminiApiKey && String(geminiApiKey).trim()),
      hasCustomGeminiKey: Boolean(updated?.tenant.hasCustomGeminiKey),
      maskedGeminiKey: updated?.tenant.geminiApiKey ? cryptoService.maskKey(updated.tenant.geminiApiKey) : '',
      aiName: updated?.tenant.aiName || 'Gege',
    });
  }

  public async runPlayground(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const { message, groupJid, isPendingPresentation, overrideGroupPersona, senderRole } = req.body as z.infer<
      typeof playgroundBodySchema
    >;

    const group = groupJid !== 'playground@g.us' ? await getGroupRecord(tenantId, groupJid) : null;

    const result = await fridayEngine.processConversation({
      tenantId,
      instanceId: 'playground',
      group,
      groupJid,
      senderJid: `playground_${req.user!.userId}@s.whatsapp.net`,
      senderName: req.user!.username || 'Administrador (Teste)',
      messageText: message,
      isPendingPresentation,
      isPlayground: true,
      overrideGroupPersona: overrideGroupPersona?.trim() ? overrideGroupPersona.trim() : undefined,
      senderRole: senderRole || (isPendingPresentation ? 'NEWCOMER' : 'ADMIN'),
    });

    res.json({ success: true, result });
  }

  public async clearMemory(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    await Promise.all([
      aiRepository.clearChatMemory(tenantId, req.params.groupJid),
      aiRepository.clearChatMemory(tenantId, `playground:${req.params.groupJid}`),
    ]);
    res.json({ success: true });
  }

  public async getMemoryStats(req: Request, res: Response): Promise<void> {
    const rows = await aiRepository.getMemoryStats(req.effectiveTenantId!);
    res.json({ success: true, stats: rows });
  }

  public async getUsageBreakdown(req: Request, res: Response): Promise<void> {
    const rawDays = Number(req.query.days || 30);
    const days = Number.isFinite(rawDays) ? Math.min(90, Math.max(1, Math.round(rawDays))) : 30;
    const breakdown = await aiUsageService.getTenantBreakdown(req.effectiveTenantId!, days);
    res.json({ success: true, breakdown });
  }

  public async listKnowledge(req: Request, res: Response): Promise<void> {
    const docs = await knowledgeService.listDocs(req.effectiveTenantId!);
    res.json({ success: true, docs });
  }

  public async createKnowledge(req: Request, res: Response): Promise<void> {
    const { title, content, groupJid, isActive } = req.body as z.infer<typeof knowledgeBodySchema>;
    const doc = await knowledgeService.createDoc({
      tenantId: req.effectiveTenantId!,
      groupJid: groupJid || null,
      title,
      content,
      isActive: isActive !== false,
    });
    res.json({ success: true, doc });
  }

  public async updateKnowledge(req: Request, res: Response): Promise<void> {
    await knowledgeService.updateDoc(req.effectiveTenantId!, String(req.params.id), req.body || {});
    res.json({ success: true });
  }

  public async deleteKnowledge(req: Request, res: Response): Promise<void> {
    await knowledgeService.deleteDoc(req.effectiveTenantId!, String(req.params.id));
    res.json({ success: true });
  }

  public listAdvisorTones(_req: Request, res: Response): void {
    res.json({
      success: true,
      tones: Object.values(ADVISOR_TONES).map((t) => ({
        id: t.tone,
        label: t.label,
        aiTriggerMode: t.aiTriggerMode,
      })),
    });
  }

  public async recommendConfig(req: Request, res: Response): Promise<void> {
    const { targetType, targetId, tone, customInstructions, mode } = req.body as z.infer<
      typeof recommendConfigBodySchema
    >;
    if (!isAdvisorTone(tone)) {
      throw new ValidationError('Selecione um tom de personalização válido.');
    }

    const recommendation = await configAdvisorService.recommendConfig({
      tenantId: req.effectiveTenantId!,
      targetType,
      targetId,
      tone,
      customInstructions: customInstructions?.trim().slice(0, 600) || undefined,
      mode,
    });
    res.json({ success: true, recommendation });
  }

  public async applyRecommendedConfig(req: Request, res: Response): Promise<void> {
    const { targetType, targetId, configPatch, onlyAdminGroups, toneLabel, communityDescription } = req.body as z.infer<
      typeof applyRecommendedConfigBodySchema
    >;

    const result = await configAdvisorService.applyRecommendation({
      tenantId: req.effectiveTenantId!,
      actorName: req.user!.username,
      targetType,
      targetId,
      toneLabel,
      configPatch,
      onlyAdminGroups: onlyAdminGroups !== false,
      communityDescription,
    });
    res.json({ success: true, ...result });
  }

  public async listConfigSnapshots(req: Request, res: Response): Promise<void> {
    const rawType = typeof req.query.targetType === 'string' ? req.query.targetType.trim() : undefined;
    const targetType = rawType === 'group' || rawType === 'community' ? rawType : undefined;
    const targetId = typeof req.query.targetId === 'string' && req.query.targetId.trim()
      ? req.query.targetId.trim()
      : undefined;

    const snapshots = await configAdvisorService.listSnapshots(req.effectiveTenantId!, targetType, targetId);
    res.json({ success: true, snapshots });
  }

  public async rollbackConfigSnapshot(req: Request, res: Response): Promise<void> {
    const result = await configAdvisorService.rollbackSnapshot({
      tenantId: req.effectiveTenantId!,
      actorName: req.user!.username,
      snapshotId: String(req.params.id),
    });
    res.json({ success: true, ...result });
  }

  public async getCatalog(req: Request, res: Response): Promise<void> {
    const tierFilter = req.query.tier === 'free' || req.query.tier === 'paid' ? req.query.tier : undefined;
    const providerFilter =
      typeof req.query.provider === 'string' && req.query.provider.trim()
        ? req.query.provider.trim().toLowerCase()
        : undefined;

    const models = CURATED_AI_MODELS.filter((m) => {
      if (tierFilter && m.tier !== tierFilter) return false;
      if (providerFilter && m.provider !== providerFilter) return false;
      return true;
    });

    res.json({
      success: true,
      providers: AI_PROVIDER_CATALOG,
      models,
    });
  }

  public async discoverModels(req: Request, res: Response): Promise<void> {
    const body = req.body as z.infer<typeof discoverModelsBodySchema>;
    if (req.isImpersonating && (body.credentialId || !body.apiKey)) {
      throw new ForbiddenError('Uso de credenciais armazenadas bloqueado durante suporte (impersonação).');
    }
    const result = await aiRouterService.discoverProviderModels({
      tenantId: req.effectiveTenantId!,
      provider: body.provider,
      credentialId: body.credentialId || null,
      apiKey: body.apiKey || null,
      customBaseUrl: body.customBaseUrl || null,
    });
    res.json({ success: true, ...result });
  }

  public async listRoutes(req: Request, res: Response): Promise<void> {
    const routes = await aiRouterService.listRoutes(req.effectiveTenantId!);
    res.json({ success: true, routes });
  }

  public async replaceRoutes(req: Request, res: Response): Promise<void> {
    const body = req.body as z.infer<typeof replaceAiRoutesBodySchema>;
    const routes = await aiRouterService.replaceRoutes(req.effectiveTenantId!, body.routes);
    await logService.record({
      tenantId: req.effectiveTenantId!,
      category: 'security',
      severity: 'info',
      actorName: req.user?.username || 'Painel',
      title: `Fila Multi-IA atualizada (${routes.length} rota(s))`,
      actionTaken: 'ai_routes_updated',
      details: {
        providers: routes.map((r) => `${r.priorityOrder}:${r.provider}/${r.modelId}`),
      },
    });
    res.json({ success: true, routes });
  }

  public async testRoute(req: Request, res: Response): Promise<void> {
    if (req.isImpersonating) {
      throw new ForbiddenError('Teste direto usando chaves do cliente bloqueado durante suporte (impersonação).');
    }
    const body = req.body as z.infer<typeof testAiRouteBodySchema>;
    const result = await aiRouterService.testRoute({
      tenantId: req.effectiveTenantId!,
      provider: body.provider,
      modelId: body.modelId,
      credentialId: body.credentialId || null,
      customBaseUrl: body.customBaseUrl || null,
    });
    res.json({ success: true, ...result });
  }

  public async autoRepairRoutes(req: Request, res: Response): Promise<void> {
    if (req.isImpersonating) {
      throw new ForbiddenError('Auto-reparo usando chaves do cliente bloqueado durante suporte (impersonação).');
    }
    const result = await aiRouterService.autoRepairRoutes(req.effectiveTenantId!);
    await logService.record({
      tenantId: req.effectiveTenantId!,
      category: 'security',
      severity: 'action',
      actorName: req.user?.username || 'Painel',
      title: result.summary,
      actionTaken: 'ai_routes_auto_repaired',
      details: {
        verifiedWorking: result.verifiedWorking,
        removedBroken: result.removedBroken,
        routesCount: result.routes.length,
      },
    });
    res.json({ success: true, ...result });
  }

  public async runDiagnostics(req: Request, res: Response): Promise<void> {
    if (req.isImpersonating) {
      throw new ForbiddenError('Diagnóstico usando chaves do cliente bloqueado durante suporte (impersonação).');
    }
    const diagnostics = await aiRouterService.runFullDiagnostics(req.effectiveTenantId!);
    res.json({ success: true, diagnostics });
  }

  public async generateAvatar(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const data = await tenantService.getById(tenantId);
    const aiName = String(req.body?.aiName || data?.tenant.aiName || 'IA').trim();
    const appearanceDescription = String(req.body?.appearanceDescription || '').trim();
    const imageEngine = (req.body?.imageEngine || 'auto_best') as AiImageEngine;
    const visualStyle = (req.body?.visualStyle || 'realistic_photo') as AiVisualStyle;
    if (!appearanceDescription) {
      throw new ValidationError('Descreva a aparência da Inteligência Artificial para gerar a imagem.');
    }

    const generated = await generateAiAvatarImage(tenantId, aiName, appearanceDescription, {
      imageEngine,
      visualStyle,
    });
    const gsJson = await tenantRepository.getGlobalSettingsJson(tenantId).catch(() => null);
    let existingSettings: Record<string, any> = {};
    try {
      existingSettings = gsJson ? JSON.parse(gsJson) : {};
    } catch {}
    const merged = {
      ...existingSettings,
      aiCustomization: {
        ...parseAiCustomization(gsJson),
        avatarDataUrl: generated.dataUrl,
        appearanceDescription,
        imageEngine,
        visualStyle,
      },
    };
    await tenantRepository.updateGlobalSettingsJson(tenantId, JSON.stringify(merged));
    res.json({
      success: true,
      avatarDataUrl: generated.dataUrl,
      source: generated.source,
      modelUsed: generated.modelUsed,
      styleUsed: generated.styleUsed,
    });
  }

  public async generateStickers(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const data = await tenantService.getById(tenantId);
    const gsJson = await tenantRepository.getGlobalSettingsJson(tenantId).catch(() => null);
    const current = parseAiCustomization(gsJson);
    const aiName = String(req.body?.aiName || data?.tenant.aiName || 'IA').trim();
    const avatarDataUrl = req.body?.avatarDataUrl ? String(req.body.avatarDataUrl) : current.avatarDataUrl;
    const appearanceDescription = String(
      req.body?.appearanceDescription || current.appearanceDescription || ''
    ).trim();
    const stickerMode = (req.body?.stickerMode || current.stickerMode || 'photo_badge_studio') as AiStickerGenerationMode;

    const { stickerPack, visualAnalysis } = await generateExpressionStickerPack(
      avatarDataUrl,
      aiName,
      appearanceDescription,
      {
        tenantId,
        stickerMode,
      }
    );
    let existingSettings: Record<string, any> = {};
    try {
      existingSettings = gsJson ? JSON.parse(gsJson) : {};
    } catch {}
    const merged = {
      ...existingSettings,
      aiCustomization: {
        ...current,
        ...(avatarDataUrl ? { avatarDataUrl } : {}),
        ...(appearanceDescription ? { appearanceDescription } : {}),
        stickerMode,
        visualAnalysis,
        useStickers: true,
        stickerPack,
      },
    };
    await tenantRepository.updateGlobalSettingsJson(tenantId, JSON.stringify(merged));
    res.json({ success: true, stickerPack, visualAnalysis });
  }

  public async generateCustomSticker(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const data = await tenantService.getById(tenantId);
    const gsJson = await tenantRepository.getGlobalSettingsJson(tenantId).catch(() => null);
    const current = parseAiCustomization(gsJson);
    const aiName = String(req.body?.aiName || data?.tenant.aiName || 'IA').trim();
    const avatarDataUrl = req.body?.avatarDataUrl ? String(req.body.avatarDataUrl) : current.avatarDataUrl;
    const appearanceDescription = String(
      req.body?.appearanceDescription || current.appearanceDescription || ''
    ).trim();
    const expression = (req.body?.expression || 'top') as StickerExpression;
    const customTag = String(req.body?.customTag || 'TOP!').trim();
    const stickerMode = (req.body?.stickerMode || current.stickerMode || 'photo_badge_studio') as AiStickerGenerationMode;

    const sticker = await generateSingleCustomSticker({
      tenantId,
      avatarDataUrl,
      aiName,
      appearanceDescription,
      expression,
      customTag,
      stickerMode,
    });

    const nextPack = [sticker, ...(current.stickerPack || [])].slice(0, 16);
    let existingSettings: Record<string, any> = {};
    try {
      existingSettings = gsJson ? JSON.parse(gsJson) : {};
    } catch {}
    const merged = {
      ...existingSettings,
      aiCustomization: {
        ...current,
        ...(avatarDataUrl ? { avatarDataUrl } : {}),
        useStickers: true,
        stickerPack: nextPack,
      },
    };
    await tenantRepository.updateGlobalSettingsJson(tenantId, JSON.stringify(merged));
    res.json({ success: true, sticker, stickerPack: nextPack });
  }

  public listStickerModels(_req: Request, res: Response): void {
    res.json({
      success: true,
      models: STICKER_MODEL_CATALOG,
    });
  }
}

export const aiController = new AiController();
