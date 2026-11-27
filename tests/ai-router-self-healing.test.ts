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
  mergeContinuationText,
  normalizeConversationHistory,
  rankGeminiChatModel,
} from '../BE/services/ai/aiRouterService.js';
import { aiRepository } from '../BE/repositories/aiRepository.js';
import { tenantService } from '../BE/services/tenantService.js';
import { fridayEngine } from '../BE/services/ai/fridayEngine.js';
import { nexusMindService } from '../BE/services/ai/nexusMindService.js';
import { botSafetyGuardService } from '../BE/services/whatsapp/botSafetyGuardService.js';
import { detectBotMentionOrReply } from '../BE/services/whatsapp/sessionManager.js';
import { createDefaultGroupConfig } from '../BE/config/defaults.js';
import { GoogleGenAI } from '@google/genai';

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
    expect(GEMINI_STABLE_FALLBACK_MODELS[0]).toBe('gemini-3.5-flash-lite');
    expect(rankGeminiChatModel('gemini-3.5-flash-lite')).toBeGreaterThan(rankGeminiChatModel('gemma-4-31b-it'));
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
    expect(ids[0]).toBe('gemini-3.5-flash-lite');
    expect(ids[1]).toBe('gemini-3.8-flash');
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
    expect(reply.usedFallbackBrain).toBe(true);
  });

  it('normalizeConversationHistory garante alternância user/model mesclando turnos consecutivos', () => {
    const normalized = normalizeConversationHistory([
      { role: 'model', text: 'Oi inicial órfão' },
      { role: 'user', text: '[João]: Oi' },
      { role: 'user', text: '[Maria]: Tudo bem?' },
      { role: 'user', text: '   ' },
      { role: 'model', text: 'Tudo ótimo pessoal!' },
      { role: 'model', text: 'Como posso ajudar?' },
      { role: 'user', text: '[Pedro]: Quais as regras?' },
    ]);

    expect(normalized).toEqual([
      { role: 'user', text: '[João]: Oi\n[Maria]: Tudo bem?' },
      { role: 'model', text: 'Tudo ótimo pessoal!\nComo posso ajudar?' },
      { role: 'user', text: '[Pedro]: Quais as regras?' },
    ]);
  });

  it('executeGeminiCandidate recupera automaticamente quando Thinking Tokens esgotam MAX_TOKENS e suporta tool calling na 1ª mensagem', async () => {
    let callsCount = 0;
    const seenArgs: any[] = [];
    const origModelsGetter = Object.getOwnPropertyDescriptor(GoogleGenAI.prototype, 'models');
    const mockGenerateContent = vi.fn().mockImplementation(async (req: any) => {
      callsCount++;
      seenArgs.push(req);
      // 1ª chamada: simula modelo Gemini 3 gastando todos os tokens pensando (finishReason=MAX_TOKENS e texto vazio)
      if (callsCount === 1) {
        return {
          text: '',
          candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: 'pensando...', thought: true }] } }],
          usageMetadata: { thoughtsTokenCount: 256 },
        };
      }
      // 2ª chamada (auto-recovery com maxOutputTokens >= 2048): retorna resposta real!
      return {
        text: 'OK',
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'OK' }] } }],
      };
    });

    // Intercepta executeGeminiCandidate via spy na instância do SDK
    vi.spyOn(aiRepository, 'findEncryptedKeyById').mockResolvedValue(null);
    vi.spyOn(aiRepository, 'findLatestEncryptedKeyByProvider').mockResolvedValue('AIzaThinkRecoveryTestKey123456');

    const origGenProto = (GoogleGenAI.prototype as any).generateContent;
    // Usa mock direto no construtor via vi.spyOn em ai.models? Vamos injetar via prototype hook seguro:
    const spyCtor = vi.spyOn(aiRouterService as any, 'runWithTimeout').mockImplementation(async (p: any) => p);
    // Para testar sem rede real, substituímos globalThis.fetch interceptando chamadas da GoogleGenAI REST API
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url: any, init: any) => {
      callsCount++;
      const parsedBody = init?.body ? JSON.parse(String(init.body)) : {};
      seenArgs.push(parsedBody);
      if (callsCount === 1) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: 'MAX_TOKENS',
                content: { role: 'model', parts: [{ text: 'raciocínio interno', thought: true }] },
              },
            ],
            usageMetadata: { thoughtsTokenCount: 256 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: 'STOP',
              content: { role: 'model', parts: [{ text: 'OK' }] },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const probe = await aiRouterService.testRoute({
      tenantId: 'tenant-ai-heal',
      provider: 'gemini',
      modelId: 'gemini-3.8-flash',
    });

    expect(probe.ok).toBe(true);
    expect(probe.reply).toBe('OK');
    expect(callsCount).toBe(2);
    // Garante que contents foi sempre enviado como array estruturado (não string) e 2ª tentativa elevou maxOutputTokens
    expect(Array.isArray(seenArgs[0]?.contents)).toBe(true);
    expect(seenArgs[1]?.generationConfig?.maxOutputTokens).toBeGreaterThanOrEqual(2048);

    fetchSpy.mockRestore();
    spyCtor.mockRestore();
    void origModelsGetter;
    void origGenProto;
    void mockGenerateContent;
  });

  it('executeGeneration aciona failover cross-provider usando outra chave ativa do Cofre (Groq) quando Gemini cai', async () => {
    vi.spyOn(aiRepository, 'listEnabledRoutes').mockResolvedValue([
      {
        id: 'rt-gem',
        priority_order: 1,
        provider: 'gemini',
        credential_id: null,
        model_id: 'gemini-3.8-flash',
        tier: 'free',
        modality_scope: 'all',
        custom_base_url: null,
        cooldown_until: null,
      },
    ]);
    vi.spyOn(aiRepository, 'findLatestEncryptedKeyByProvider').mockResolvedValue('AIzaGemDownKey12345678');
    vi.spyOn(aiRepository, 'listActiveCredentials').mockResolvedValue([
      {
        id: 'cred-groq',
        provider: 'groq',
        label: 'Groq Backup',
        key_preview: 'gsk_...1234',
        encrypted_key: 'gsk_test_groq_backup_key_123456',
        is_active: 1,
      },
    ]);
    vi.spyOn(aiRepository, 'markRouteFailure').mockResolvedValue();
    vi.spyOn(aiRepository, 'markRouteSuccess').mockResolvedValue();
    vi.spyOn(aiRouterService, 'fetchLiveGeminiChatModels').mockResolvedValue(['gemini-3.8-flash']);

    vi.spyOn(aiRouterService as any, 'executeGeminiCandidate').mockRejectedValue(
      new Error('{"error":{"code":503,"message":"high demand","status":"UNAVAILABLE"}}')
    );
    const openAiSpy = vi.spyOn(aiRouterService as any, 'executeOpenAiCompatibleCandidate').mockResolvedValue({
      text: 'Respondido via failover cross-provider Groq!',
      toolsTriggered: [],
    });

    const out = await aiRouterService.executeGeneration({
      tenantId: 'tenant-ai-heal',
      prompt: 'Teste de failover cross-provider',
      requireModality: 'text',
    });

    expect(out.provider).toBe('groq');
    expect(out.text).toContain('Groq');
    expect(openAiSpy).toHaveBeenCalled();
  });

  it('runFullDiagnostics reporta Kill Switch ativo, chaves do cofre, rotas em paralelo e prontidão dos grupos', async () => {
    vi.spyOn(botSafetyGuardService, 'getKillSwitchState').mockResolvedValue({
      active: true,
      activatedAt: new Date().toISOString(),
      activatedBy: 'Dono',
      reason: 'Teste de emergência',
      channel: 'panel',
    });
    vi.spyOn(aiRepository, 'listActiveCredentials').mockResolvedValue([
      {
        id: 'c1',
        provider: 'gemini',
        label: 'Gemini Principal',
        key_preview: 'AIza...9999',
        encrypted_key: 'AIzaDiagValidKey123456789',
        is_active: 1,
      },
    ]);
    vi.spyOn(aiRouterService, 'listRoutes').mockResolvedValue([
      {
        id: 'r1',
        tenantId: 'tenant-ai-heal',
        priorityOrder: 1,
        label: null,
        provider: 'gemini',
        credentialId: null,
        modelId: 'gemini-3.8-flash',
        tier: 'free',
        modalityScope: 'all',
        customBaseUrl: null,
        isEnabled: true,
        cooldownUntil: null,
        lastError: null,
        lastLatencyMs: 620,
        totalRequests: 5,
        totalFailures: 0,
      },
    ]);
    vi.spyOn(aiRepository, 'listGroupAiSummary').mockResolvedValue([
      {
        group_jid: '1203630001@g.us',
        name: 'Grupo VIP',
        config_json: JSON.stringify({ botEnabled: true, aiEnabled: true, aiTriggerMode: 'mention_or_reply' }),
        bot_is_admin: 1,
      },
    ]);
    vi.spyOn(tenantService, 'resolveGeminiKey').mockResolvedValue({
      apiKey: 'AIzaDiagValidKey123456789',
      source: 'tenant_byok',
    });
    vi.spyOn(aiRouterService as any, 'validateKeyViaModelsEndpoint').mockResolvedValue({
      valid: true,
      modelsCount: 12,
      statusCode: 200,
    });
    vi.spyOn(aiRouterService, 'testRoute').mockResolvedValue({
      ok: true,
      latencyMs: 540,
      reply: 'OK',
      finishReason: 'STOP',
    });

    const diag = await aiRouterService.runFullDiagnostics('tenant-ai-heal');
    expect(diag.killSwitchActive).toBe(true);
    expect(diag.healthyRoutesCount).toBe(1);
    expect(diag.groups.aiEnabledCount).toBe(1);
    expect(diag.blockers.some((b) => b.includes('BOTÃO DE PÂNICO'))).toBe(true);
  });

  it('detectBotMentionOrReply reconhece chamada direta pelo nome da IA mesmo sem @', async () => {
    const direct1 = await detectBotMentionOrReply({
      tenantId: 'tenant-ai-heal',
      text: 'Gege, quais são as regras do grupo?',
      contextInfo: null,
      mentionedJids: [],
      botPhone: '5511999990000',
      aiName: 'Gege',
    });
    const direct2 = await detectBotMentionOrReply({
      tenantId: 'tenant-ai-heal',
      text: 'Oi Gege! Me ajuda aqui',
      contextInfo: null,
      mentionedJids: [],
      botPhone: '5511999990000',
      aiName: 'Gege',
    });
    const unrelated = await detectBotMentionOrReply({
      tenantId: 'tenant-ai-heal',
      text: 'Bom dia galera, tudo certo?',
      contextInfo: null,
      mentionedJids: [],
      botPhone: '5511999990000',
      aiName: 'Gege',
    });

    expect(direct1.isMentioned).toBe(true);
    expect(direct2.isMentioned).toBe(true);
    expect(unrelated.isMentioned).toBe(false);
  });

  it('mergeContinuationText e auto-continuação anti-corte completam respostas quando finishReason=MAX_TOKENS', async () => {
    expect(
      mergeContinuationText(
        'A filosofia hermética baseia-se em sete princípios fundamentais',
        'sete princípios fundamentais que explicam o universo de forma integrada.'
      )
    ).toBe('A filosofia hermética baseia-se em sete princípios fundamentais que explicam o universo de forma integrada.');

    expect(
      mergeContinuationText('Primeira parte da explicação', ', concluindo a frase completa.')
    ).toBe('Primeira parte da explicação, concluindo a frase completa.');

    let fetchCalls = 0;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      fetchCalls++;
      if (fetchCalls === 1) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: 'MAX_TOKENS',
                content: {
                  role: 'model',
                  parts: [{ text: 'O estudo da simbologia antiga mostra como cada cultura' }],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                role: 'model',
                parts: [{ text: 'preservou ensinamentos filosóficos através dos séculos.' }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const out = await (aiRouterService as any).executeGeminiCandidate(
      {
        id: 'rt-cont',
        priorityOrder: 1,
        provider: 'gemini',
        modelId: 'gemini-3.8-flash',
        tier: 'free',
        modalityScope: 'all',
        customBaseUrl: null,
        apiKey: 'AIzaContinuationTestKey123456',
        keySource: 'tenant_byok',
      },
      {
        tenantId: 'tenant-ai-heal',
        prompt: 'Explique a simbologia antiga.',
        maxOutputTokens: 600,
      }
    );

    expect(fetchCalls).toBe(2);
    expect(out.finishReason).toBe('STOP');
    expect(out.text).toBe(
      'O estudo da simbologia antiga mostra como cada cultura preservou ensinamentos filosóficos através dos séculos.'
    );
    fetchSpy.mockRestore();
  });
});
