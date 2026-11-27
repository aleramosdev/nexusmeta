import type { Request, Response } from 'express';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { ForbiddenError, NotFoundError, ValidationError } from '../middlewares/http.middleware.js';
import { aiRepository } from '../repositories/aiRepository.js';
import { instancesRepository } from '../repositories/instancesRepository.js';
import { tenantRepository } from '../repositories/tenantRepository.js';
import { AI_PROVIDER_CATALOG, CURATED_AI_MODELS, aiRouterService } from '../services/ai/aiRouterService.js';
import {
  type AiAvatarBackground,
  type AiAvatarFraming,
  type AiAvatarLighting,
  type AiImageEngine,
  type AiStickerGenerationMode,
  type AiVisualStyle,
  AVATAR_BACKGROUND_PROMPTS,
  AVATAR_FRAMING_PROMPTS,
  AVATAR_LIGHTING_PROMPTS,
  computeBufferSha256Base64,
  enhanceAvatarDescriptionPt,
  generateAiAvatarImage,
  generateExpressionStickerPack,
  generateSingleCustomSticker,
  parseAiCustomization,
  STICKER_MODEL_CATALOG,
  type StickerExpression,
  VISUAL_STYLE_PROMPTS,
} from '../services/ai/aiAvatarService.js';
import { aiUsageService } from '../services/ai/aiUsageService.js';
import { ADVISOR_TONES, configAdvisorService, isAdvisorTone } from '../services/ai/configAdvisorService.js';
import { fridayEngine } from '../services/ai/fridayEngine.js';
import { knowledgeService } from '../services/ai/knowledgeService.js';
import { voiceTtsService } from '../services/ai/voiceTtsService.js';
import { logService } from '../services/audit/logService.js';
import { cryptoService } from '../services/security/cryptoService.js';
import { tenantService } from '../services/tenantService.js';
import { automationExtrasService } from '../services/whatsapp/automationExtrasService.js';
import { getGroupRecord } from '../services/whatsapp/groupHelper.js';
import { mediaStickerToolsService } from '../services/whatsapp/mediaStickerToolsService.js';
import { sendQueue } from '../services/whatsapp/sendQueue.js';
import { sessionManager } from '../services/whatsapp/sessionManager.js';
import type { StickerModelStyle } from '../types/index.js';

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
    const gsJson = await tenantRepository.getGlobalSettingsJson(tenantId).catch(() => null);
    const current = parseAiCustomization(gsJson);
    const aiName = String(req.body?.aiName || data?.tenant.aiName || 'IA').trim();
    const appearanceDescription = String(req.body?.appearanceDescription || '').trim();
    const imageEngine = (req.body?.imageEngine || current.imageEngine || 'auto_best') as AiImageEngine;
    const visualStyle = (req.body?.visualStyle || current.visualStyle || 'realistic_photo') as AiVisualStyle;
    const framing = (req.body?.framing || current.avatarFraming || 'bust') as AiAvatarFraming;
    const lighting = (req.body?.lighting || current.avatarLighting || 'studio_soft') as AiAvatarLighting;
    const background = (req.body?.background || current.avatarBackground || 'studio_clean') as AiAvatarBackground;
    const negativePrompt =
      req.body?.negativePrompt !== undefined
        ? String(req.body.negativePrompt || '').trim()
        : current.avatarNegativePrompt || '';
    const useAvatarReference = Boolean(req.body?.useAvatarReference);
    const referenceImageDataUrl = useAvatarReference
      ? String(req.body?.referenceImageDataUrl || current.avatarDataUrl || '') || null
      : null;

    if (!appearanceDescription) {
      throw new ValidationError('Descreva a aparência da Inteligência Artificial para gerar a imagem.');
    }

    let generated;
    try {
      generated = await generateAiAvatarImage(tenantId, aiName, appearanceDescription, {
        imageEngine,
        visualStyle,
        framing,
        lighting,
        background,
        negativePrompt,
        referenceImageDataUrl,
        allowVectorFallback: false,
      });
    } catch (err: any) {
      res.status(422).json({
        success: false,
        error: err?.message || 'Não foi possível gerar a imagem com IA no momento.',
      });
      return;
    }

    let existingSettings: Record<string, any> = {};
    try {
      existingSettings = gsJson ? JSON.parse(gsJson) : {};
    } catch {}
    const historyEntry = {
      id: uuidv4(),
      dataUrl: generated.dataUrl,
      styleUsed: generated.styleUsed,
      modelUsed: generated.modelUsed,
      source: generated.source,
      promptUsed: generated.promptUsed,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [historyEntry, ...(current.avatarHistory || [])].slice(0, 6);
    const merged = {
      ...existingSettings,
      aiCustomization: {
        ...current,
        avatarDataUrl: generated.dataUrl,
        avatarHistory: nextHistory,
        appearanceDescription,
        imageEngine,
        visualStyle,
        avatarFraming: framing,
        avatarLighting: lighting,
        avatarBackground: background,
        avatarNegativePrompt: negativePrompt,
        useAvatarReference,
      },
    };
    await tenantRepository.updateGlobalSettingsJson(tenantId, JSON.stringify(merged));
    res.json({
      success: true,
      avatarDataUrl: generated.dataUrl,
      avatarHistory: nextHistory,
      source: generated.source,
      modelUsed: generated.modelUsed,
      styleUsed: generated.styleUsed,
      promptUsed: generated.promptUsed,
    });
  }

  public async enhanceAvatarDescription(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const data = await tenantService.getById(tenantId);
    const aiName = String(req.body?.aiName || data?.tenant.aiName || 'IA').trim();
    const aiRoleTitle = String(req.body?.aiRoleTitle || data?.tenant.aiRoleTitle || '').trim();
    const currentDescription = String(req.body?.appearanceDescription || '').trim();
    const visualStyle = (req.body?.visualStyle || 'realistic_photo') as AiVisualStyle;

    const enhanced = await enhanceAvatarDescriptionPt({
      tenantId,
      currentDescription,
      aiName,
      aiRoleTitle,
      visualStyle,
    });
    res.json({ success: true, enhancedDescription: enhanced });
  }

  public async applyAvatarToWhatsApp(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const gsJson = await tenantRepository.getGlobalSettingsJson(tenantId).catch(() => null);
    const current = parseAiCustomization(gsJson);
    const rawDataUrl = String(req.body?.avatarDataUrl || current.avatarDataUrl || '').trim();
    if (!rawDataUrl.startsWith('data:image/')) {
      throw new ValidationError('Gere ou anexe uma foto de perfil da IA antes de aplicar no WhatsApp.');
    }
    const cleanB64 = rawDataUrl.replace(/^data:image\/[^;]+;base64,/i, '');
    const imgBuf = await sharp(Buffer.from(cleanB64, 'base64'))
      .rotate()
      .resize(640, 640, { fit: 'cover' })
      .jpeg({ quality: 90 })
      .toBuffer();

    const instances = await instancesRepository.listByTenant(tenantId);
    const targetId = String(req.body?.instanceId || '').trim();
    const targetList = targetId ? instances.filter((i: any) => i.id === targetId) : instances;
    const updatedNames: string[] = [];

    for (const inst of targetList) {
      const rt = await sessionManager.getRuntimeState(inst.id).catch(() => null);
      if (rt?.sock && rt.status === 'connected') {
        const botJid = rt.sock.user?.id || `${rt.userPhone || ''}@s.whatsapp.net`;
        await rt.sock.updateProfilePicture(botJid, imgBuf);
        updatedNames.push(inst.name || inst.id);
      }
    }

    if (updatedNames.length === 0) {
      throw new ValidationError('Nenhum chip WhatsApp conectado encontrado para aplicar a foto de perfil.');
    }

    await logService.record({
      tenantId,
      category: 'ai_decision',
      severity: 'action',
      actorName: req.user?.username || 'Painel',
      title: `Foto de perfil da IA aplicada no WhatsApp (${updatedNames.join(', ')})`,
      actionTaken: 'ai_avatar_applied_whatsapp',
    });

    res.json({ success: true, updatedInstances: updatedNames });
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
    const layoutStyle = (req.body?.layoutStyle || current.stickerLayoutStyle || 'die_cut_clean') as StickerModelStyle;
    const packName = String(req.body?.packName || current.stickerPackName || `${aiName} Studio`).trim();
    const authorName = String(req.body?.authorName || current.stickerAuthorName || aiName).trim();

    const { stickerPack: rawPack, visualAnalysis } = await generateExpressionStickerPack(
      avatarDataUrl,
      aiName,
      appearanceDescription,
      {
        tenantId,
        stickerMode,
        layoutStyle,
      }
    );

    // Injeta EXIF Pack/Autor em cada figurinha do pack e calcula SHA-256 exato
    const stickerPack = rawPack.map((item) => {
      const b64 = item.dataUrl.split(',')[1] || '';
      if (!b64) return item;
      const exifBuf = mediaStickerToolsService.injectWebpExif(Buffer.from(b64, 'base64'), {
        packName,
        authorName,
      });
      return {
        ...item,
        stickerSha256: computeBufferSha256Base64(exifBuf),
        dataUrl: `data:image/webp;base64,${exifBuf.toString('base64')}`,
      };
    });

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
        stickerLayoutStyle: layoutStyle,
        stickerPackName: packName,
        stickerAuthorName: authorName,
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
    const layoutStyle = (req.body?.layoutStyle || current.stickerLayoutStyle || 'die_cut_clean') as StickerModelStyle;
    const packName = String(req.body?.packName || current.stickerPackName || `${aiName} Studio`).trim();
    const authorName = String(req.body?.authorName || current.stickerAuthorName || aiName).trim();
    const audioMode = (req.body?.audioMode || 'none') as 'none' | 'tts' | 'upload';
    const audioFilter = String(req.body?.audioFilter || 'normal');
    const audioText = String(req.body?.audioText || '').trim();

    let attachedAudioBuffer: Buffer | null = null;
    let attachedAudioMime = 'audio/mpeg';
    let attachedDurationSec = 0;
    let attachedAudioDataUrl: string | undefined;

    if (audioMode === 'tts') {
      const speechText = audioText || customTag;
      if (!speechText) {
        throw new ValidationError('Digite o texto falado para gerar o áudio da figurinha.');
      }
      const tts = await voiceTtsService.synthesizeSpeech({
        tenantId,
        text: speechText,
        provider: 'auto_natural',
        voiceName: typeof req.body?.voiceName === 'string' ? req.body.voiceName : 'Aoede',
        voiceFilter: audioFilter,
      });
      attachedAudioBuffer = tts.audioBuffer;
      attachedAudioMime = tts.mimeType;
      attachedDurationSec = tts.seconds;
      attachedAudioDataUrl = `data:${attachedAudioMime};base64,${attachedAudioBuffer.toString('base64')}`;
    } else if (audioMode === 'upload' && typeof req.body?.audioDataUrl === 'string' && req.body.audioDataUrl.includes('base64,')) {
      const rawB64 = req.body.audioDataUrl.split('base64,')[1] || '';
      const rawBuf = Buffer.from(rawB64, 'base64');
      if (rawBuf.length < 256) {
        throw new ValidationError('Arquivo de áudio inválido ou muito curto.');
      }
      const norm = await mediaStickerToolsService.normalizeAudioForStickerLink(rawBuf, audioFilter);
      attachedAudioBuffer = norm.buffer;
      attachedAudioMime = norm.mimetype;
      attachedDurationSec = norm.durationSec;
      attachedAudioDataUrl = `data:${attachedAudioMime};base64,${attachedAudioBuffer.toString('base64')}`;
    }

    const rawSticker = await generateSingleCustomSticker({
      tenantId,
      avatarDataUrl,
      aiName,
      appearanceDescription,
      expression,
      customTag,
      stickerMode,
      layoutStyle,
      audioDataUrl: attachedAudioDataUrl,
      audioMimetype: attachedAudioMime,
      audioText: audioText || customTag,
      audioFilter,
      audioDurationSec: attachedDurationSec,
    });

    const rawWebpB64 = rawSticker.dataUrl.split(',')[1] || '';
    const exifWebp = mediaStickerToolsService.injectWebpExif(Buffer.from(rawWebpB64, 'base64'), {
      packName,
      authorName,
    });
    const sha256 = computeBufferSha256Base64(exifWebp);
    const sticker = {
      ...rawSticker,
      stickerSha256: sha256,
      dataUrl: `data:image/webp;base64,${exifWebp.toString('base64')}`,
    };

    // Se possui áudio acoplado, registra no banco global de Figurinhas Falantes (toca em qualquer grupo!)
    if (attachedAudioBuffer) {
      await automationExtrasService.registerStickerAudioLink({
        tenantId,
        groupJid: '*',
        sha256,
        title: customTag.slice(0, 80),
        transcript: audioText || customTag,
        audioBuffer: attachedAudioBuffer,
        audioMimetype: attachedAudioMime,
        durationSec: attachedDurationSec,
        voiceFilter: audioFilter,
        createdBy: req.user?.username || 'Estúdio IA',
      });
    }

    const nextPack = [sticker, ...(current.stickerPack || [])].slice(0, 24);
    let existingSettings: Record<string, any> = {};
    try {
      existingSettings = gsJson ? JSON.parse(gsJson) : {};
    } catch {}
    const merged = {
      ...existingSettings,
      aiCustomization: {
        ...current,
        ...(avatarDataUrl ? { avatarDataUrl } : {}),
        stickerLayoutStyle: layoutStyle,
        stickerPackName: packName,
        stickerAuthorName: authorName,
        useStickers: true,
        stickerPack: nextPack,
      },
    };
    await tenantRepository.updateGlobalSettingsJson(tenantId, JSON.stringify(merged));
    res.json({ success: true, sticker, stickerPack: nextPack });
  }

  public async deleteCustomSticker(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const stickerId = String(req.params.id || '').trim();
    const gsJson = await tenantRepository.getGlobalSettingsJson(tenantId).catch(() => null);
    const current = parseAiCustomization(gsJson);
    const target = (current.stickerPack || []).find((s) => s.id === stickerId);
    const nextPack = (current.stickerPack || []).filter((s) => s.id !== stickerId);

    if (target?.stickerSha256) {
      await automationExtrasService.deleteStickerAudioLink(tenantId, '*', target.stickerSha256).catch(() => {});
    }

    let existingSettings: Record<string, any> = {};
    try {
      existingSettings = gsJson ? JSON.parse(gsJson) : {};
    } catch {}
    const merged = {
      ...existingSettings,
      aiCustomization: {
        ...current,
        stickerPack: nextPack,
      },
    };
    await tenantRepository.updateGlobalSettingsJson(tenantId, JSON.stringify(merged));
    res.json({ success: true, stickerPack: nextPack });
  }

  public async sendStudioStickerToGroup(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const { groupJid, stickerId, includeAudio = true } = req.body || {};
    const gsJson = await tenantRepository.getGlobalSettingsJson(tenantId).catch(() => null);
    const current = parseAiCustomization(gsJson);
    const sticker = (current.stickerPack || []).find((s) => s.id === stickerId);
    if (!sticker) {
      throw new NotFoundError('Figurinha não encontrada no pack da IA.');
    }
    const group = await getGroupRecord(tenantId, groupJid);
    if (!group) {
      throw new NotFoundError('Grupo não encontrado.');
    }
    const conn = await sessionManager.resolveSocketForGroup(tenantId, groupJid, group.assignedInstanceId);
    if (!conn?.sock) {
      throw new ValidationError('Nenhum chip WhatsApp conectado para enviar a figurinha neste grupo.');
    }

    const webpB64 = sticker.dataUrl.split(',')[1] || '';
    const webpBuf = Buffer.from(webpB64, 'base64');
    const sent = await sendQueue.enqueue(conn.instanceId, () =>
      conn.sock.sendMessage(groupJid, { sticker: webpBuf })
    );

    let audioSent = false;
    if (includeAudio && sticker.audioDataUrl && sticker.audioDataUrl.includes('base64,')) {
      const audBuf = Buffer.from(sticker.audioDataUrl.split('base64,')[1] || '', 'base64');
      if (audBuf.length > 200) {
        await sendQueue.sendVoiceNotePtt(conn.instanceId, conn.sock, groupJid, audBuf, {
          mimetype: sticker.audioMimetype || 'audio/ogg; codecs=opus',
          seconds: sticker.audioDurationSec || undefined,
          quoted: sent,
          tenantId,
        });
        audioSent = true;
      }
    }

    res.json({ success: true, audioSent });
  }

  public async listAudioStickers(req: Request, res: Response): Promise<void> {
    const items = await automationExtrasService.listStickerAudioLinks(req.effectiveTenantId!);
    res.json({ success: true, items });
  }

  public async deleteAudioSticker(req: Request, res: Response): Promise<void> {
    const ok = await automationExtrasService.deleteStickerAudioLinkById(req.effectiveTenantId!, String(req.params.id));
    res.json({ success: ok });
  }

  public listStickerModels(_req: Request, res: Response): void {
    res.json({
      success: true,
      models: STICKER_MODEL_CATALOG,
      visualStyles: Object.entries(VISUAL_STYLE_PROMPTS).map(([id, spec]) => ({
        id,
        label: spec.label,
        shortDesc: spec.shortDesc,
        photographic: spec.photographic,
      })),
      framings: Object.entries(AVATAR_FRAMING_PROMPTS).map(([id, spec]) => ({ id, label: spec.label })),
      lightings: Object.entries(AVATAR_LIGHTING_PROMPTS).map(([id, spec]) => ({ id, label: spec.label })),
      backgrounds: Object.entries(AVATAR_BACKGROUND_PROMPTS).map(([id, spec]) => ({ id, label: spec.label })),
    });
  }

  public async getQuotaHealth(req: Request, res: Response): Promise<void> {
    const snapshot = await aiRouterService.getQuotaHealthSnapshot(req.effectiveTenantId!);
    res.json({ success: true, quota: snapshot });
  }
}

export const aiController = new AiController();
