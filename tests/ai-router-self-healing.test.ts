import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  classifyNonChatModel,
  CURATED_AI_MODELS,
  inferModalitiesForModel,
  isDeprecatedGeminiModel,
} from '../BE/services/ai/aiProviderCatalog.js';
import {
  aiRouterService,
  GEMINI_STABLE_FALLBACK_MODELS,
  rankGeminiChatModel,
} from '../BE/services/ai/aiRouterService.js';
import { aiRepository } from '../BE/repositories/aiRepository.js';
import { tenantService } from '../BE/services/tenantService.js';
import { fridayEngine } from '../BE/services/ai/fridayEngine.js';
import { nexusMindService } from '../BE/services/ai/nexusMindService.js';
import { createDefaultGroupConfig } from '../BE/config/defaults.js';

describe('AI Router Self-Healing 2026: Filtro TTS/404, Descoberta Dinâmica e Fallback NexusMind', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    aiRouterService.clearCooldownsForTenant('tenant-ai-heal');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('classifica e bloqueia modelos TTS, Imagen, Veo e Embeddings no catálogo e nas modalidades', () => {
    expect(classifyNonChatModel('gemini', 'gemini-3.8-flash-tts').isNonChat).toBe(true);
    expect(classifyNonChatModel('gemini', 'gemini-3.8-flash-lite-tts').isNonChat).toBe(true);
    expect(classifyNonChatModel('gemini', 'imagen-4.0-generate-001').isNonChat).toBe(true);
    expect(classifyNonChatModel('gemini', 'text-embedding-004').isNonChat).toBe(true);
    expect(classifyNonChatModel('gemini', 'gemini-3.8-flash').isNonChat).toBe(false);
    expect(classifyNonChatModel('gemini', 'gemini-3.5-flash-lite').isNonChat).toBe(false);
    expect(classifyNonChatModel('gemini', 'gemma-4-31b-it').isNonChat).toBe(false);

    // TTS jamais pode ter modalidade 'text' ou 'vision'
    expect(inferModalitiesForModel('gemini', 'gemini-3.8-flash-tts')).toEqual(['audio']);
    expect(inferModalitiesForModel('gemini', 'imagen-4.0-generate-001')).toEqual([]);
    expect(inferModalitiesForModel('gemini', 'gemma-4-31b-it')).toEqual(['text', 'vision', 'json']);

    // Modelos 2.x descontinuados identificados corretamente e fora do catálogo curado gratuito
    expect(isDeprecatedGeminiModel('gemini-2.5-flash')).toBe(true);
    expect(isDeprecatedGeminiModel('gemini-2.0-flash')).toBe(true);
    expect(isDeprecatedGeminiModel('gemini-3.8-flash')).toBe(false);
    expect(CURATED_AI_MODELS.some((m) => m.modelId === 'gemini-2.5-flash')).toBe(false);
    expect(CURATED_AI_MODELS.some((m) => m.modelId === 'gemini-3.8-flash')).toBe(true);
    expect(GEMINI_STABLE_FALLBACK_MODELS[0]).toBe('gemini-3.8-flash');
    expect(rankGeminiChatModel('gemini-3.8-flash')).toBeGreaterThan(rankGeminiChatModel('gemma-4-31b-it'));
  });

  it('testRoute rejeita imediatamente gemini-3.8-flash-tts em vez de mentir OK', async () => {
    vi.spyOn(aiRepository, 'findEncryptedKeyById').mockResolvedValue(null);
    vi.spyOn(aiRepository, 'findLatestEncryptedKeyByProvider').mockResolvedValue('AIzaFakeKeyForTest123456789');

    const res = await aiRouterService.testRoute({
      tenantId: 'tenant-ai-heal',
      provider: 'gemini',
      modelId: 'gemini-3.8-flash-tts',
    });

    expect(res.ok).toBe(false);
    expect(res.error).toContain('TTS');
    expect(res.error).toContain('gemini-3.8-flash');
  });

  it('discoverProviderModels filtra TTS/Imagem/404 retornados por /v1beta/models e ordena chat models no topo', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          models: [
            { name: 'models/gemini-3.8-flash-tts', displayName: 'TTS', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.5-flash', displayName: 'Old 2.5', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/imagen-4.0-generate-001', displayName: 'Imagen', supportedGenerationMethods: ['predict'] },
            { name: 'models/gemma-4-31b-it', displayName: 'Gemma 4', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3.8-flash', displayName: 'Gemini 3.8 Flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3.5-flash-lite', displayName: 'Gemini 3.5 Lite', supportedGenerationMethods: ['generateContent'] },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const disc = await aiRouterService.discoverProviderModels({
      tenantId: 'tenant-ai-heal',
      provider: 'gemini',
      apiKey: 'AIzaDiscoverTestKey123456',
    });

    expect(disc.source).toBe('live_api');
    const ids = disc.models.map((m) => m.modelId);
    expect(ids[0]).toBe('gemini-3.8-flash');
    expect(ids[1]).toBe('gemini-3.5-flash-lite');
    expect(ids).toContain('gemma-4-31b-it');
    expect(ids).not.toContain('gemini-3.8-flash-tts');
    expect(ids).not.toContain('gemini-2.5-flash');
    expect(ids).not.toContain('imagen-4.0-generate-001');

    fetchSpy.mockRestore();
  });

  it('executeGeneration ignora rotas TTS configuradas, descobre modelo vivo após 503 e responde sem falhar', async () => {
    vi.spyOn(aiRepository, 'listEnabledRoutes').mockResolvedValue([
      {
        id: 'rt-1',
        priority_order: 1,
        provider: 'gemini',
        credential_id: null,
        model_id: 'gemini-4-hydrogen',
        tier: 'free',
        modality_scope: 'all',
        custom_base_url: null,
        cooldown_until: null,
      },
      {
        id: 'rt-2',
        priority_order: 2,
        provider: 'gemini',
        credential_id: null,
        model_id: 'gemini-3.8-flash-tts',
        tier: 'free',
        modality_scope: 'all',
        custom_base_url: null,
        cooldown_until: null,
      },
    ]);
    vi.spyOn(aiRepository, 'findLatestEncryptedKeyByProvider').mockResolvedValue('AIzaLiveFailoverKey987654');
    vi.spyOn(aiRepository, 'markRouteFailure').mockResolvedValue();
    vi.spyOn(aiRepository, 'markRouteSuccess').mockResolvedValue();

    vi.spyOn(aiRouterService, 'fetchLiveGeminiChatModels').mockResolvedValue([
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
    ]);

    const execSpy = vi
      .spyOn(aiRouterService as any, 'executeGeminiCandidate')
      .mockImplementation(async (cand: any) => {
        if (cand.modelId === 'gemini-4-hydrogen') {
          throw new Error('{"error":{"code":503,"message":"high demand","status":"UNAVAILABLE"}}');
        }
        if (cand.modelId === 'gemini-3.8-flash-tts') {
          throw new Error('TTS model should have been skipped!');
        }
        if (cand.modelId === 'gemini-3.8-flash') {
          return { text: 'Resposta ao vivo via Gemini 3.8 Flash!', toolsTriggered: [] };
        }
        throw new Error('Unexpected model');
      });

    const out = await aiRouterService.executeGeneration({
      tenantId: 'tenant-ai-heal',
      prompt: 'Olá!',
      requireModality: 'text',
    });

    expect(out.modelUsed).toBe('gemini-3.8-flash');
    expect(out.text).toContain('Gemini 3.8 Flash');
    // Garante que gemini-3.8-flash-tts NUNCA foi chamado para chat
    expect(execSpy.mock.calls.some(([c]: any) => c.modelId === 'gemini-3.8-flash-tts')).toBe(false);
  });

  it('fridayEngine.processConversation aciona fallback NexusMind interno quando todas as rotas externas caem', async () => {
    vi.spyOn(tenantService, 'getById').mockResolvedValue({
      tenant: {
        id: 'tenant-ai-heal',
        aiName: 'Gege',
        aiRoleTitle: 'seu moderador destemido',
        aiTemperature: 0.7,
        aiSystemPrompt: 'Você é o Gege.',
        aiKnowledgeBase: '',
        aiPersonality: 'culto_e_natural',
      } as any,
      plan: null,
    });
    vi.spyOn(aiRouterService, 'listRoutes').mockResolvedValue([
      {
        id: 'rt-1',
        tenantId: 'tenant-ai-heal',
        priorityOrder: 1,
        label: null,
        provider: 'gemini',
        credentialId: null,
        modelId: 'gemini-4-hydrogen',
        tier: 'free',
        modalityScope: 'all',
        customBaseUrl: null,
        isEnabled: true,
        cooldownUntil: null,
        lastError: null,
        lastLatencyMs: null,
        totalRequests: 0,
        totalFailures: 0,
      },
    ]);
    vi.spyOn(tenantService, 'resolveGeminiKey').mockResolvedValue({
      apiKey: 'AIzaTestFallbackKey123456',
      source: 'tenant_byok',
    });
    vi.spyOn(aiRepository, 'listRecentChatMemory').mockResolvedValue([]);
    vi.spyOn(aiRouterService, 'executeGeneration').mockRejectedValue(
      new Error('{"error":{"code":503,"message":"high demand","status":"UNAVAILABLE"}}')
    );
    vi.spyOn(nexusMindService, 'buildMemoryContextForPrompt').mockResolvedValue(null as any);
    vi.spyOn(nexusMindService, 'generateInternalBrainReply').mockResolvedValue({
      replyText: 'Salve! Estou respondendo pelo meu cérebro interno NexusMind enquanto a API externa normaliza.',
      usedMemoriesCount: 2,
      source: 'nexusmind_internal',
    });

    const cfg = createDefaultGroupConfig();
    cfg.nexusMind!.useInternalBrainFallback = true;

    const reply = await fridayEngine.processConversation({
      tenantId: 'tenant-ai-heal',
      instanceId: 'inst-1',
      group: {
        id: 'grp-1',
        tenantId: 'tenant-ai-heal',
        groupJid: '120363111111@g.us',
        communityId: null,
        communityName: null,
        adminGroupJid: null,
        name: 'Grupo Teste',
        description: '',
        participantsCount: 10,
        assignedInstanceId: 'inst-1',
        botIsAdmin: true,
        config: cfg,
        lastNightState: null,
      },
      groupJid: '120363111111@g.us',
      senderJid: '5511999998888@s.whatsapp.net',
      senderName: 'Alessandro',
      messageText: 'Gege, você tá online?',
      senderRole: 'OWNER',
    });

    expect(reply.replyText).toContain('NexusMind');
    expect(reply.toolsTriggered).toContain('nexusmind_failover_brain');
  });
});
