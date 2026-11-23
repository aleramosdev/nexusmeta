import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI } from '@google/genai';
import OpenAI, { toFile } from 'openai';
import { v4 as uuidv4 } from 'uuid';
import { aiRepository } from '../../repositories/aiRepository.js';
import { resilientFetch } from '../../shared/resilience/httpResilience.js';
import type {
  AiCatalogModel,
  AiModality,
  AiModalityScope,
  AiProviderId,
  AiTier,
  TenantAiRoute,
} from '../../types/index.js';
import { ValidationError } from '../../middlewares/http.middleware.js';
import { cryptoService } from '../security/cryptoService.js';
import { isSafePublicHttpUrl } from '../security/urlSafety.js';
import { tenantService } from '../tenantService.js';
import {
  AI_PROVIDER_CATALOG,
  classifyNonChatModel,
  CURATED_AI_MODELS,
  getProviderInfo,
  inferModalitiesForModel,
  inferTierForModel,
  isDeprecatedGeminiModel,
} from './aiProviderCatalog.js';

export interface AiToolDef {
  name: string;
  description: string;
  parameters: Record<string, any>;
}

export interface AiExecutionInput {
  tenantId: string;
  prompt: string;
  systemInstruction?: string;
  temperature?: number;
  maxOutputTokens?: number;
  requireJson?: boolean;
  requireModality?: 'text' | 'vision' | 'audio' | 'json';
  imagePart?: { mimeType: string; base64: string };
  audioPart?: { mimeType: string; buffer: Buffer };
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  tools?: AiToolDef[];
  onToolCall?: (name: string, args: Record<string, any>) => Promise<Record<string, any>>;
  preferredRouteId?: string | null;
}

export interface AiExecutionOutput {
  text: string;
  provider: AiProviderId;
  modelUsed: string;
  routeId: string | null;
  isFreeTier: boolean;
  keySource: 'tenant_byok' | 'platform_global';
  latencyMs: number;
  toolsTriggered: string[];
}

interface ResolvedCandidate {
  id: string | null;
  priorityOrder: number;
  provider: AiProviderId;
  modelId: string;
  tier: AiTier;
  modalityScope: AiModalityScope;
  customBaseUrl: string | null;
  apiKey: string;
  keySource: 'tenant_byok' | 'platform_global';
}

const VALID_PROVIDERS = new Set<AiProviderId>([
  'gemini',
  'groq',
  'openrouter',
  'mistral',
  'openai',
  'anthropic',
  'deepseek',
  'custom',
]);
const VALID_MODALITY_SCOPES = new Set<AiModalityScope>(['all', 'text', 'vision', 'audio', 'json']);

export const GEMINI_STABLE_FALLBACK_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3-flash-preview',
  'gemini-flash-latest',
  'gemma-4-31b-it',
  'gemma-3-27b-it',
] as const;

export function rankGeminiChatModel(modelId: string): number {
  const id = String(modelId || '').toLowerCase().trim();
  if (id === 'gemini-3.8-flash') return 120;
  if (id === 'gemini-3.5-flash-lite') return 115;
  if (id === 'gemini-3.5-flash') return 110;
  if (id === 'gemini-3-flash-preview') return 105;
  if (id === 'gemini-flash-latest') return 100;
  if (/^gemini-3\.\d+-flash/.test(id)) return 95;
  if (/^gemini-3-flash/.test(id)) return 92;
  if (/^gemini-4/.test(id) && !id.includes('hydrogen')) return 88;
  if (id === 'gemini-flash-lite-latest') return 82;
  if (id === 'gemma-4-31b-it') return 78;
  if (id === 'gemma-3-27b-it') return 75;
  if (/^gemma-[34]/.test(id)) return 72;
  if (id.includes('flash') && !isDeprecatedGeminiModel(id)) return 70;
  if (id.includes('pro') && !isDeprecatedGeminiModel(id)) return 60;
  if (id.startsWith('gemma')) return 55;
  if (isDeprecatedGeminiModel(id)) return 5;
  return 40;
}

export function isIncompatibleModelArgError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  return (
    msg.includes('multiturn chat is not enabled') ||
    msg.includes('image input modality is not enabled') ||
    msg.includes('modality is not enabled') ||
    msg.includes('no longer available') ||
    msg.includes('is not found for api version')
  );
}

export function isTransientCapacityError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  const status = Number((err as any)?.status || (err as any)?.code || 0);
  if (status === 503 || status === 429 || status === 502 || status === 504) return true;
  return (
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('429') ||
    msg.includes('temporarily unavailable') ||
    msg.includes('try again later') ||
    msg.includes('timeout')
  );
}

export function isAuthOrInvalidKeyError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  const status = Number((err as any)?.status || (err as any)?.code || 0);
  if (status === 401 || status === 403) return true;
  return (
    msg.includes('api_key_invalid') ||
    msg.includes('api key not valid') ||
    msg.includes('invalid api key') ||
    msg.includes('incorrect api key') ||
    msg.includes('unauthorized') ||
    msg.includes('permission_denied') ||
    msg.includes('401') ||
    msg.includes('403')
  );
}

export function formatFriendlyAiError(err: unknown, provider: AiProviderId, modelId: string): string {
  const raw = String((err as any)?.message || err || 'Falha ao conectar com provedor.').trim();
  if (isAuthOrInvalidKeyError(err)) {
    return `Chave de API inválida ou sem permissão em "${provider}". Verifique a chave no cofre de credenciais.`;
  }
  if (isTransientCapacityError(err)) {
    return `O modelo "${modelId}" (${provider}) está com pico temporário de demanda (503/429). O roteador alternará automaticamente para rotas de fallback estáveis.`;
  }
  const lower = raw.toLowerCase();
  if (lower.includes('multiturn chat is not enabled') || lower.includes('modality is not enabled')) {
    return `O modelo "${modelId}" (${provider}) não suporta chat ou imagem (ex: modelo TTS/áudio). Troque por "gemini-3.8-flash" ou clique em Auto-Corrigir Fila.`;
  }
  if (lower.includes('404') || lower.includes('not found') || lower.includes('does not exist') || lower.includes('no longer available')) {
    return `Modelo "${modelId}" foi descontinuado ou não existe em "${provider}". Use "gemini-3.8-flash" ou "gemini-3.5-flash-lite".`;
  }
  try {
    const parsed = JSON.parse(raw);
    const innerMsg = parsed?.error?.message || parsed?.message;
    if (innerMsg) return `${provider}/${modelId}: ${String(innerMsg).slice(0, 220)}`;
  } catch {}
  return raw.slice(0, 260);
}

function resolveDefaultSdkConstructor<T>(mod: T): T {
  return ((mod as any)?.default ?? mod) as T;
}

class AiRouterService {
  private readonly memoryCooldown = new Map<string, number>();
  private readonly liveGeminiModelsCache = new Map<string, { models: string[]; expiresAt: number }>();

  private cooldownKey(tenantId: string, provider: string, modelId: string, routeId?: string | null): string {
    return routeId ? `route:${routeId}` : `mem:${tenantId}:${provider}:${modelId}`;
  }

  public isRouteInCooldown(key: string): boolean {
    const until = this.memoryCooldown.get(key) || 0;
    if (until > Date.now()) return true;
    if (until > 0) this.memoryCooldown.delete(key);
    return false;
  }

  public clearCooldownsForTenant(tenantId: string): void {
    for (const key of this.memoryCooldown.keys()) {
      if (key.startsWith(`mem:${tenantId}:`) || key.startsWith('route:')) {
        this.memoryCooldown.delete(key);
      }
    }
  }

  /**
   * Consulta ao vivo os modelos chat-compatíveis disponíveis para uma chave Gemini específica
   * (com cache de 10 minutos por hash da chave), filtrando TTS/Imagem/Embedding/Vídeo.
   */
  public async fetchLiveGeminiChatModels(apiKey: string, forceRefresh = false): Promise<string[]> {
    const keyHash = cryptoService.sha256(apiKey).slice(0, 16);
    const cached = this.liveGeminiModelsCache.get(keyHash);
    if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
      return cached.models;
    }

    try {
      const res = await resilientFetch(
        'ai-discover-gemini',
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
        {},
        { timeoutMs: 7000, retries: 1 }
      );
      if (res.ok) {
        const json: any = await res.json().catch(() => ({}));
        const found: string[] = [];
        for (const m of json?.models || []) {
          const rawId = String(m.name || '').replace(/^models\//, '').trim();
          if (!rawId) continue;
          const methods: string[] = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
          if (methods.length > 0 && !methods.includes('generateContent')) continue;
          if (classifyNonChatModel('gemini', rawId).isNonChat) continue;
          if (isDeprecatedGeminiModel(rawId)) continue;
          found.push(rawId);
        }
        const ranked = Array.from(new Set(found)).sort((a, b) => rankGeminiChatModel(b) - rankGeminiChatModel(a));
        if (ranked.length > 0) {
          this.liveGeminiModelsCache.set(keyHash, {
            models: ranked,
            expiresAt: Date.now() + 10 * 60_000,
          });
          return ranked;
        }
      }
    } catch {
      // Fallback para lista curada 2026
    }
    return [...GEMINI_STABLE_FALLBACK_MODELS];
  }

  private validateProviderAndBaseUrl(provider: AiProviderId, customBaseUrl?: string | null): string | null {
    if (!VALID_PROVIDERS.has(provider)) {
      throw new ValidationError(`Provedor de IA não suportado: ${provider}`);
    }
    const trimmed = customBaseUrl ? String(customBaseUrl).trim().replace(/\/+$/, '') : '';
    if (provider === 'custom') {
      if (!trimmed || !isSafePublicHttpUrl(trimmed)) {
        throw new ValidationError(
          'Provedor customizado exige URL HTTPS/HTTP pública válida (IPs locais, loopback e metadados privados são bloqueados).'
        );
      }
      return trimmed;
    }
    if (trimmed) {
      if (!isSafePublicHttpUrl(trimmed)) {
        throw new ValidationError(
          'Base URL customizada bloqueada pela política anti-SSRF. Utilize endpoint público HTTPS válido.'
        );
      }
      return trimmed;
    }
    return getProviderInfo(provider)?.defaultBaseUrl || null;
  }

  public async listRoutes(tenantId: string): Promise<TenantAiRoute[]> {
    const rows = await aiRepository.listRoutesWithCredentials(tenantId).catch(() => []);

    return rows.map((r) => ({
      id: r.id,
      tenantId: r.tenant_id,
      priorityOrder: Number(r.priority_order || 1),
      label: r.label || null,
      provider: (r.provider || 'gemini') as AiProviderId,
      credentialId: r.credential_id || null,
      credentialLabel: r.credential_label || null,
      credentialKeyPreview: r.credential_key_preview || null,
      modelId: String(r.model_id || 'gemini-3-flash-preview'),
      tier: (r.tier === 'paid' ? 'paid' : 'free') as AiTier,
      modalityScope: (VALID_MODALITY_SCOPES.has(r.modality_scope) ? r.modality_scope : 'all') as AiModalityScope,
      customBaseUrl: r.custom_base_url || null,
      isEnabled: Boolean(r.is_enabled),
      cooldownUntil: r.cooldown_until ? new Date(r.cooldown_until).toISOString() : null,
      lastError: r.last_error || null,
      lastLatencyMs: r.last_latency_ms !== null && r.last_latency_ms !== undefined ? Number(r.last_latency_ms) : null,
      totalRequests: Number(r.total_requests || 0),
      totalFailures: Number(r.total_failures || 0),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  /**
   * Salva cadeia ilimitada de rotas de fallback em ordem estrita de prioridade (1..N).
   */
  public async replaceRoutes(
    tenantId: string,
    rawRoutes: Array<{
      id?: string;
      provider: string;
      credentialId?: string | null;
      modelId: string;
      tier?: AiTier;
      modalityScope?: AiModalityScope;
      customBaseUrl?: string | null;
      isEnabled?: boolean;
    }>
  ): Promise<TenantAiRoute[]> {
    const normalized: Array<{
      id: string;
      priorityOrder: number;
      provider: AiProviderId;
      credentialId: string | null;
      modelId: string;
      tier: AiTier;
      modalityScope: AiModalityScope;
      customBaseUrl: string | null;
      isEnabled: boolean;
    }> = [];

    for (let idx = 0; idx < rawRoutes.length; idx++) {
      const item = rawRoutes[idx];
      const provider = String(item.provider || '').trim().toLowerCase() as AiProviderId;
      const modelId = String(item.modelId || '').trim().slice(0, 160);
      if (!modelId) {
        throw new ValidationError(`Informe o ID do modelo na rota #${idx + 1}.`);
      }
      const checkedBaseUrl = this.validateProviderAndBaseUrl(provider, item.customBaseUrl);
      const storedCustomBaseUrl =
        provider === 'custom' || (item.customBaseUrl && item.customBaseUrl.trim()) ? checkedBaseUrl : null;
      const tier: AiTier = item.tier === 'paid' || item.tier === 'free' ? item.tier : inferTierForModel(provider, modelId);
      const modalityScope: AiModalityScope = VALID_MODALITY_SCOPES.has(item.modalityScope as AiModalityScope)
        ? (item.modalityScope as AiModalityScope)
        : 'all';

      let verifiedCredId: string | null = null;
      if (item.credentialId) {
        verifiedCredId = await aiRepository
          .findCredentialIdForTenant(String(item.credentialId), tenantId)
          .catch(() => null);
      }

      normalized.push({
        id: item.id && String(item.id).length >= 8 ? String(item.id) : uuidv4(),
        priorityOrder: idx + 1,
        provider,
        credentialId: verifiedCredId,
        modelId,
        tier,
        modalityScope,
        customBaseUrl: storedCustomBaseUrl,
        isEnabled: item.isEnabled !== false,
      });
    }

    await aiRepository.replaceTenantRoutes(tenantId, normalized);
    for (const r of normalized) {
      this.memoryCooldown.delete(`route:${r.id}`);
    }

    return await this.listRoutes(tenantId);
  }

  private async resolveApiKeyForRoute(
    tenantId: string,
    provider: AiProviderId,
    credentialId?: string | null
  ): Promise<{ apiKey: string | null; keySource: 'tenant_byok' | 'platform_global' }> {
    if (credentialId) {
      const enc = await aiRepository.findEncryptedKeyById(credentialId, tenantId).catch(() => null);
      if (enc) {
        const dec = cryptoService.decrypt(enc);
        if (dec) return { apiKey: dec, keySource: 'tenant_byok' };
      }
    }

    const byProvEnc = await aiRepository.findLatestEncryptedKeyByProvider(tenantId, provider).catch(() => null);
    if (byProvEnc) {
      const dec = cryptoService.decrypt(byProvEnc);
      if (dec) return { apiKey: dec, keySource: 'tenant_byok' };
    }

    if (provider === 'gemini') {
      const legacy = await tenantService.resolveGeminiKey(tenantId);
      if (legacy.apiKey) {
        return { apiKey: legacy.apiKey, keySource: legacy.source };
      }
    }

    return { apiKey: null, keySource: 'tenant_byok' };
  }

  private routeMatchesModality(route: ResolvedCandidate, required: 'text' | 'vision' | 'audio' | 'json'): boolean {
    if (route.modalityScope !== 'all' && route.modalityScope !== required) {
      return false;
    }
    const nonChat = classifyNonChatModel(route.provider, route.modelId);
    if (nonChat.isNonChat) {
      // Modelos TTS/imagem/embedding/video nunca servem para chat, visao ou JSON
      return false;
    }
    const caps = inferModalitiesForModel(route.provider, route.modelId);
    if (caps.length === 0) return false;
    if (required === 'vision') return caps.includes('vision');
    if (required === 'audio') return caps.includes('audio');
    // Modelos exclusivamente Whisper STT nao servem para chat/texto/json
    if (caps.length === 1 && caps[0] === 'audio') return false;
    return true;
  }

  private async buildExecutionCandidates(
    tenantId: string,
    requiredModality: 'text' | 'vision' | 'audio' | 'json',
    preferredRouteId?: string | null
  ): Promise<ResolvedCandidate[]> {
    const dbRoutes = await aiRepository.listEnabledRoutes(tenantId).catch(() => []);

    const nowMs = Date.now();
    const candidates: ResolvedCandidate[] = [];

    if (dbRoutes.length > 0) {
      const ordered = preferredRouteId
        ? [
            ...dbRoutes.filter((r) => r.id === preferredRouteId),
            ...dbRoutes.filter((r) => r.id !== preferredRouteId),
          ]
        : dbRoutes;

      for (const row of ordered) {
        const provider = String(row.provider || 'gemini') as AiProviderId;
        if (!VALID_PROVIDERS.has(provider)) continue;

        const dbCooldownMs = row.cooldown_until ? new Date(row.cooldown_until).getTime() : 0;
        const memKey = this.cooldownKey(tenantId, provider, row.model_id, row.id);
        if (dbCooldownMs > nowMs || this.isRouteInCooldown(memKey)) {
          continue;
        }

        const keyInfo = await this.resolveApiKeyForRoute(tenantId, provider, row.credential_id);
        if (!keyInfo.apiKey) continue;

        const cand: ResolvedCandidate = {
          id: row.id,
          priorityOrder: Number(row.priority_order || 1),
          provider,
          modelId: String(row.model_id),
          tier: row.tier === 'paid' ? 'paid' : 'free',
          modalityScope: (row.modality_scope || 'all') as AiModalityScope,
          customBaseUrl: row.custom_base_url || null,
          apiKey: keyInfo.apiKey,
          keySource: keyInfo.keySource,
        };

        if (this.routeMatchesModality(cand, requiredModality)) {
          candidates.push(cand);
        }
      }

      // Se todas estavam em cooldown temporario, tenta fallback nas rotas habilitadas compativeis para nao deixar usuario na mao
      if (candidates.length === 0) {
        for (const row of ordered) {
          const provider = String(row.provider || 'gemini') as AiProviderId;
          if (!VALID_PROVIDERS.has(provider)) continue;
          const keyInfo = await this.resolveApiKeyForRoute(tenantId, provider, row.credential_id);
          if (!keyInfo.apiKey) continue;
          const cand: ResolvedCandidate = {
            id: row.id,
            priorityOrder: Number(row.priority_order || 1),
            provider,
            modelId: String(row.model_id),
            tier: row.tier === 'paid' ? 'paid' : 'free',
            modalityScope: (row.modality_scope || 'all') as AiModalityScope,
            customBaseUrl: row.custom_base_url || null,
            apiKey: keyInfo.apiKey,
            keySource: keyInfo.keySource,
          };
          if (this.routeMatchesModality(cand, requiredModality)) {
            candidates.push(cand);
          }
        }
      }
    }

    // Fallback retrocompativel caso usuario ainda nao tenha montado rotas na nova tabela
    if (candidates.length === 0 && requiredModality !== 'audio') {
      const geminiKey = await tenantService.resolveGeminiKey(tenantId);
      if (geminiKey.apiKey) {
        const defaultGeminiModels = [...GEMINI_STABLE_FALLBACK_MODELS];
        defaultGeminiModels.forEach((modelId, idx) => {
          candidates.push({
            id: null,
            priorityOrder: idx + 1,
            provider: 'gemini',
            modelId,
            tier: 'free',
            modalityScope: 'all',
            customBaseUrl: null,
            apiKey: geminiKey.apiKey!,
            keySource: geminiKey.source,
          });
        });
      }
    }

    return candidates;
  }

  private async markRouteSuccess(routeId: string | null, latencyMs: number): Promise<void> {
    if (!routeId) return;
    this.memoryCooldown.delete(`route:${routeId}`);
    await aiRepository.markRouteSuccess(routeId, latencyMs).catch(() => {});
  }

  private async markRouteFailure(
    tenantId: string,
    cand: ResolvedCandidate,
    err: unknown
  ): Promise<void> {
    const msg = String((err as any)?.message || err || 'Erro na chamada de IA').slice(0, 480);
    const lower = msg.toLowerCase();
    const isNotFound = lower.includes('404') || lower.includes('not found') || lower.includes('does not exist') || lower.includes('no longer available');
    const isIncompatible = isIncompatibleModelArgError(err);
    const isAuth = isAuthOrInvalidKeyError(err);
    const isTransient = isTransientCapacityError(err);
    const cooldownSec = isNotFound || isIncompatible ? 1800 : isAuth ? 900 : isTransient ? 45 : 180;

    const memKey = this.cooldownKey(tenantId, cand.provider, cand.modelId, cand.id);
    this.memoryCooldown.set(memKey, Date.now() + cooldownSec * 1000);

    if (cand.id) {
      await aiRepository.markRouteFailure(cand.id, cooldownSec, msg).catch(() => {});
    }
  }

  private async runWithTimeout<T>(promise: Promise<T>, ms = 16000): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<T>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error(`Timeout após ${Math.round(ms / 1000)}s`)), ms);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async executeGeminiCandidate(
    cand: ResolvedCandidate,
    input: AiExecutionInput
  ): Promise<{ text: string; toolsTriggered: string[] }> {
    const ai = new GoogleGenAI({ apiKey: cand.apiKey });
    const toolsTriggered: string[] = [];
    const isGemma = cand.modelId.toLowerCase().includes('gemma');

    const buildRequest = (degradedMode: boolean) => {
      const effectivePrompt =
        degradedMode && input.systemInstruction
          ? `${input.systemInstruction}\n\n---\n${input.prompt}`
          : input.prompt;

      const userParts: any[] = [];
      if (input.imagePart) {
        userParts.push({ inlineData: { mimeType: input.imagePart.mimeType, data: input.imagePart.base64 } });
      }
      if (input.audioPart) {
        userParts.push({
          inlineData: { mimeType: input.audioPart.mimeType, data: input.audioPart.buffer.toString('base64') },
        });
      }
      userParts.push({ text: effectivePrompt });

      const contents: any = input.history?.length
        ? [
            ...input.history.map((m) => ({
              role: m.role,
              parts: [{ text: m.text }],
            })),
            { role: 'user', parts: userParts },
          ]
        : input.imagePart || input.audioPart
        ? userParts
        : effectivePrompt;

      const config: Record<string, any> = {
        temperature: input.temperature ?? 0.35,
      };
      if (!degradedMode && input.systemInstruction) config.systemInstruction = input.systemInstruction;
      if (input.maxOutputTokens) config.maxOutputTokens = input.maxOutputTokens;
      if (!degradedMode && input.requireJson) config.responseMimeType = 'application/json';
      if (!degradedMode && input.tools && input.tools.length > 0) {
        config.tools = [{ functionDeclarations: input.tools }];
      }
      return { contents, config };
    };

    const initial = buildRequest(isGemma);
    let contents = initial.contents;
    let config = initial.config;
    let response: any;

    try {
      response = await this.runWithTimeout(
        ai.models.generateContent({
          model: cand.modelId,
          contents,
          config,
        }),
        16000
      );
    } catch (err: any) {
      const msg = String(err?.message || '').toLowerCase();
      const isFeatureUnsupported =
        !isGemma &&
        (msg.includes('developer instruction') ||
          msg.includes('function calling') ||
          msg.includes('tool use') ||
          msg.includes('json mode') ||
          msg.includes('response_mime_type'));
      if (isFeatureUnsupported) {
        const degraded = buildRequest(true);
        contents = degraded.contents;
        config = degraded.config;
        response = await this.runWithTimeout(
          ai.models.generateContent({
            model: cand.modelId,
            contents,
            config,
          }),
          16000
        );
      } else {
        throw err;
      }
    }

    if (
      Array.isArray(response?.functionCalls) &&
      response.functionCalls.length > 0 &&
      input.onToolCall &&
      Array.isArray(contents)
    ) {
      let round = 0;
      while (response.functionCalls && response.functionCalls.length > 0 && round < 2) {
        round++;
        const modelParts = response.candidates?.[0]?.content?.parts || [];
        contents.push({ role: 'model', parts: modelParts });
        const toolResponses: any[] = [];

        for (const call of response.functionCalls) {
          const fnName = call.name || '';
          toolsTriggered.push(fnName);
          const resultObj = await input.onToolCall(fnName, (call.args || {}) as Record<string, any>);
          toolResponses.push({
            functionResponse: {
              name: fnName,
              response: resultObj,
            },
          });
        }
        contents.push({ role: 'user', parts: toolResponses });
        response = await this.runWithTimeout(
          ai.models.generateContent({
            model: cand.modelId,
            contents,
            config,
          }),
          16000
        );
      }
    }

    const finalText = String(response?.text || '').trim();
    if (!finalText && toolsTriggered.length === 0) {
      const hasInlineAudioOrImg = Boolean(
        response?.candidates?.[0]?.content?.parts?.some?.((p: any) => p?.inlineData)
      );
      if (hasInlineAudioOrImg) {
        throw new Error(
          `Modelo "${cand.modelId}" retornou mídia binária (TTS/Imagem) sem texto — incompatível com chat.`
        );
      }
    }

    return {
      text: finalText,
      toolsTriggered,
    };
  }

  private async executeOpenAiCompatibleCandidate(
    cand: ResolvedCandidate,
    input: AiExecutionInput
  ): Promise<{ text: string; toolsTriggered: string[] }> {
    const OpenAICtor = resolveDefaultSdkConstructor(OpenAI);
    const baseURL = this.validateProviderAndBaseUrl(cand.provider, cand.customBaseUrl);
    if (!baseURL) {
      throw new Error(`Endpoint base ausente para provedor ${cand.provider}`);
    }

    const defaultHeaders: Record<string, string> = {};
    if (cand.provider === 'openrouter') {
      defaultHeaders['HTTP-Referer'] = 'https://nexuswa.local';
      defaultHeaders['X-Title'] = 'NexusWA Bot';
    }

    const client = new OpenAICtor({
      apiKey: cand.apiKey,
      baseURL,
      defaultHeaders,
      timeout: 15000,
      maxRetries: 0,
    });

    const messages: any[] = [];
    if (input.systemInstruction) {
      messages.push({ role: 'system', content: input.systemInstruction });
    }
    if (input.history?.length) {
      for (const h of input.history) {
        messages.push({ role: h.role === 'model' ? 'assistant' : 'user', content: h.text });
      }
    }

    if (input.imagePart) {
      messages.push({
        role: 'user',
        content: [
          { type: 'text', text: input.prompt },
          {
            type: 'image_url',
            image_url: { url: `data:${input.imagePart.mimeType};base64,${input.imagePart.base64}` },
          },
        ],
      });
    } else {
      messages.push({ role: 'user', content: input.prompt });
    }

    const toolsTriggered: string[] = [];
    const reqBase: any = {
      model: cand.modelId,
      messages,
      temperature: input.temperature ?? 0.35,
      ...(input.maxOutputTokens ? { max_tokens: input.maxOutputTokens } : {}),
      ...(input.requireJson ? { response_format: { type: 'json_object' } } : {}),
    };

    const hasTools = Boolean(input.tools?.length && input.onToolCall);
    if (hasTools) {
      reqBase.tools = input.tools!.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      }));
    }

    let completion: any;
    try {
      completion = await this.runWithTimeout(client.chat.completions.create(reqBase), 16000);
    } catch (err: any) {
      // Alguns modelos gratuitos no OpenRouter/Groq nao aceitam tools ou response_format json_object
      const msg = String(err?.message || '').toLowerCase();
      if (hasTools && (msg.includes('tool') || msg.includes('function') || msg.includes('400'))) {
        delete reqBase.tools;
        completion = await this.runWithTimeout(client.chat.completions.create(reqBase), 16000);
      } else if (input.requireJson && (msg.includes('response_format') || msg.includes('json_object'))) {
        delete reqBase.response_format;
        completion = await this.runWithTimeout(client.chat.completions.create(reqBase), 16000);
      } else {
        throw err;
      }
    }

    let assistantMsg = completion?.choices?.[0]?.message;
    let round = 0;
    while (
      Array.isArray(assistantMsg?.tool_calls) &&
      assistantMsg.tool_calls.length > 0 &&
      input.onToolCall &&
      round < 2
    ) {
      round++;
      messages.push(assistantMsg);
      for (const tc of assistantMsg.tool_calls) {
        const fnName = tc.function?.name || '';
        let args: Record<string, any> = {};
        try {
          args = JSON.parse(tc.function?.arguments || '{}');
        } catch {}
        toolsTriggered.push(fnName);
        const toolResult = await input.onToolCall(fnName, args);
        messages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify(toolResult),
        });
      }
      const nextComp = await this.runWithTimeout(
        client.chat.completions.create({
          model: cand.modelId,
          messages,
          temperature: input.temperature ?? 0.35,
        }),
        16000
      );
      assistantMsg = nextComp?.choices?.[0]?.message;
    }

    return {
      text: String(assistantMsg?.content || '').trim(),
      toolsTriggered,
    };
  }

  private async executeAnthropicCandidate(
    cand: ResolvedCandidate,
    input: AiExecutionInput
  ): Promise<{ text: string; toolsTriggered: string[] }> {
    const AnthropicCtor = resolveDefaultSdkConstructor(Anthropic);
    const client = new AnthropicCtor({ apiKey: cand.apiKey, timeout: 16000, maxRetries: 0 });

    const messages: any[] = [];
    if (input.history?.length) {
      for (const h of input.history) {
        messages.push({ role: h.role === 'model' ? 'assistant' : 'user', content: h.text });
      }
    }

    if (input.imagePart) {
      const supportedImgType = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(input.imagePart.mimeType)
        ? input.imagePart.mimeType
        : 'image/jpeg';
      messages.push({
        role: 'user',
        content: [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: supportedImgType as any,
              data: input.imagePart.base64,
            },
          },
          { type: 'text', text: input.prompt },
        ],
      });
    } else {
      messages.push({ role: 'user', content: input.prompt });
    }

    const res: any = await this.runWithTimeout(
      client.messages.create({
        model: cand.modelId,
        max_tokens: input.maxOutputTokens || 1024,
        ...(input.systemInstruction ? { system: input.systemInstruction } : {}),
        messages,
      }),
      16000
    );

    const textParts = Array.isArray(res?.content)
      ? res.content.filter((b: any) => b.type === 'text').map((b: any) => String(b.text || ''))
      : [];
    return {
      text: textParts.join('\n').trim(),
      toolsTriggered: [],
    };
  }

  /**
   * Executa a geracao percorrendo todas as rotas compativeis com failover automatico ilimitado.
   */
  public async executeGeneration(input: AiExecutionInput): Promise<AiExecutionOutput> {
    const requiredModality: 'text' | 'vision' | 'audio' | 'json' =
      input.audioPart
        ? 'audio'
        : input.imagePart
        ? 'vision'
        : input.requireModality || (input.requireJson ? 'json' : 'text');

    const candidates = await this.buildExecutionCandidates(
      input.tenantId,
      requiredModality,
      input.preferredRouteId
    );
    if (candidates.length === 0) {
      throw new Error(
        `Nenhuma rota de IA ativa ou chave configurada compatível com a modalidade "${requiredModality}".`
      );
    }

    let lastError: unknown;
    const triedGeminiPairs = new Set<string>();
    const failedGeminiKeys = new Map<string, ResolvedCandidate>();

    for (const cand of candidates) {
      if (cand.provider === 'gemini') {
        triedGeminiPairs.add(`${cand.apiKey.slice(-8)}:${cand.modelId}`);
      }
      const started = Date.now();
      try {
        const res =
          cand.provider === 'gemini'
            ? await this.executeGeminiCandidate(cand, input)
            : cand.provider === 'anthropic'
            ? await this.executeAnthropicCandidate(cand, input)
            : await this.executeOpenAiCompatibleCandidate(cand, input);

        const latencyMs = Math.max(1, Date.now() - started);
        await this.markRouteSuccess(cand.id, latencyMs);

        return {
          text: res.text,
          provider: cand.provider,
          modelUsed: cand.modelId,
          routeId: cand.id,
          isFreeTier: cand.tier === 'free',
          keySource: cand.keySource,
          latencyMs,
          toolsTriggered: res.toolsTriggered,
        };
      } catch (err: any) {
        lastError = err;
        console.warn(`[AiRouter] Falha na rota ${cand.provider}/${cand.modelId}:`, err?.message || err);
        await this.markRouteFailure(input.tenantId, cand, err);

        // Registra chave Gemini valida que falhou por 503/404/400 para descoberta dinamica de modelos vivos
        if (cand.provider === 'gemini' && !isAuthOrInvalidKeyError(err)) {
          failedGeminiKeys.set(cand.apiKey.slice(-8), cand);
        }
      }
    }

    // Rede de seguranca dinamica: consulta modelos reais ativos na chave Gemini (cache 10 min)
    // + fallback 2026 atualizado (gemini-3.8-flash, gemini-3.5-flash-lite, gemma-4-31b-it, etc.)
    const geminiEmergencyFallbacks: ResolvedCandidate[] = [];
    for (const [keySuffix, baseCand] of failedGeminiKeys.entries()) {
      const liveModels = await this.fetchLiveGeminiChatModels(baseCand.apiKey).catch(() => [
        ...GEMINI_STABLE_FALLBACK_MODELS,
      ]);
      const combined = Array.from(new Set([...liveModels, ...GEMINI_STABLE_FALLBACK_MODELS]));
      for (const altModel of combined) {
        const pairKey = `${keySuffix}:${altModel}`;
        if (triedGeminiPairs.has(pairKey)) continue;
        if (this.isRouteInCooldown(this.cooldownKey(input.tenantId, 'gemini', altModel, null))) continue;
        const altCand: ResolvedCandidate = {
          ...baseCand,
          id: null,
          modelId: altModel,
          tier: inferTierForModel('gemini', altModel),
          modalityScope: 'all',
        };
        if (!this.routeMatchesModality(altCand, requiredModality)) continue;
        triedGeminiPairs.add(pairKey);
        geminiEmergencyFallbacks.push(altCand);
      }
    }

    for (const fallbackCand of geminiEmergencyFallbacks.slice(0, 6)) {
      const started = Date.now();
      try {
        const res = await this.executeGeminiCandidate(fallbackCand, input);
        const latencyMs = Math.max(1, Date.now() - started);
        return {
          text: res.text,
          provider: fallbackCand.provider,
          modelUsed: fallbackCand.modelId,
          routeId: null,
          isFreeTier: fallbackCand.tier === 'free',
          keySource: fallbackCand.keySource,
          latencyMs,
          toolsTriggered: res.toolsTriggered,
        };
      } catch (err: any) {
        lastError = err;
        await this.markRouteFailure(input.tenantId, fallbackCand, err);
        console.warn(
          `[AiRouter] Fallback automático ${fallbackCand.provider}/${fallbackCand.modelId} falhou:`,
          err?.message || err
        );
      }
    }

    throw lastError instanceof Error ? lastError : new Error('Todas as rotas de IA falharam.');
  }

  /**
   * Camada 3 Audio STT: Tenta transcrever PTT APENAS usando rotas Whisper gratuitas configuradas.
   * Nunca aciona rotas pagas automaticamente.
   */
  public async transcribeAudioWithFreeRoute(params: {
    tenantId: string;
    audioBuffer: Buffer;
    mimeType: string;
  }): Promise<{ text: string; provider: AiProviderId; modelUsed: string } | null> {
    if (!params.audioBuffer || params.audioBuffer.length < 64) return null;

    const dbRoutes = await aiRepository.listEnabledAudioRoutes(params.tenantId).catch(() => []);

    const OpenAICtor = resolveDefaultSdkConstructor(OpenAI);

    for (const r of dbRoutes) {
      const provider = String(r.provider || 'groq') as AiProviderId;
      const memKey = this.cooldownKey(params.tenantId, provider, r.model_id, r.id);
      if (this.isRouteInCooldown(memKey)) continue;

      const keyInfo = await this.resolveApiKeyForRoute(params.tenantId, provider, r.credential_id);
      if (!keyInfo.apiKey) continue;

      const baseURL = this.validateProviderAndBaseUrl(provider, r.custom_base_url);
      if (!baseURL || provider === 'gemini' || provider === 'anthropic') continue;

      try {
        const client = new OpenAICtor({ apiKey: keyInfo.apiKey, baseURL, timeout: 15000, maxRetries: 0 });
        const ext = params.mimeType.includes('mp4') ? 'm4a' : params.mimeType.includes('mp3') ? 'mp3' : 'ogg';
        const upload = await toFile(params.audioBuffer, `audio.${ext}`, { type: params.mimeType });
        const tr: any = await this.runWithTimeout(
          client.audio.transcriptions.create({
            file: upload,
            model: String(r.model_id || 'whisper-large-v3-turbo'),
            language: 'pt',
          }),
          15000
        );
        const txt = String(tr?.text || '').trim();
        if (txt) {
          await this.markRouteSuccess(r.id, 300);
          return { text: txt, provider, modelUsed: String(r.model_id) };
        }
      } catch (err: any) {
        await this.markRouteFailure(
          params.tenantId,
          {
            id: r.id,
            priorityOrder: Number(r.priority_order || 1),
            provider,
            modelId: String(r.model_id),
            tier: 'free',
            modalityScope: 'audio',
            customBaseUrl: r.custom_base_url || null,
            apiKey: keyInfo.apiKey,
            keySource: keyInfo.keySource,
          },
          err
        );
      }
    }

    return null;
  }

  /**
   * Consulta API /models oficial do provedor para retornar modelos ativos na chave do cliente.
   */
  public async discoverProviderModels(params: {
    tenantId: string;
    provider: AiProviderId;
    credentialId?: string | null;
    apiKey?: string | null;
    customBaseUrl?: string | null;
  }): Promise<{ models: AiCatalogModel[]; liveCount: number; source: 'live_api' | 'catalog_fallback' }> {
    const provider = String(params.provider || '').toLowerCase() as AiProviderId;
    const baseUrl = this.validateProviderAndBaseUrl(provider, params.customBaseUrl);
    const catalogOnly = CURATED_AI_MODELS.filter((m) => m.provider === provider);

    let apiKey = params.apiKey ? String(params.apiKey).trim() : null;
    if (!apiKey) {
      const resolved = await this.resolveApiKeyForRoute(params.tenantId, provider, params.credentialId);
      apiKey = resolved.apiKey;
    }
    if (!apiKey) {
      return { models: catalogOnly, liveCount: 0, source: 'catalog_fallback' };
    }

    try {
      const discovered: AiCatalogModel[] = [];

      if (provider === 'gemini') {
        const res = await resilientFetch(
          'ai-discover-gemini',
          `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
          {},
          { timeoutMs: 8000, retries: 1 }
        );
        if (res.ok) {
          const json: any = await res.json();
          for (const m of json?.models || []) {
            const rawId = String(m.name || '').replace(/^models\//, '').trim();
            if (!rawId) continue;
            const methods: string[] = Array.isArray(m.supportedGenerationMethods)
              ? m.supportedGenerationMethods
              : [];
            if (methods.length > 0 && !methods.includes('generateContent')) continue;
            if (classifyNonChatModel('gemini', rawId).isNonChat) continue;
            if (isDeprecatedGeminiModel(rawId)) continue;
            discovered.push({
              provider: 'gemini',
              modelId: rawId,
              label: String(m.displayName || rawId),
              tier: inferTierForModel('gemini', rawId),
              modalities: inferModalitiesForModel('gemini', rawId),
              contextWindow: Number(m.inputTokenLimit || 0) || undefined,
              notes: m.description ? String(m.description).slice(0, 140) : undefined,
            });
          }
          discovered.sort((a, b) => rankGeminiChatModel(b.modelId) - rankGeminiChatModel(a.modelId));
        }
      } else if (provider === 'anthropic') {
        const res = await resilientFetch(
          'ai-discover-anthropic',
          `https://api.anthropic.com/v1/models`,
          {
            headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
          },
          { timeoutMs: 8000, retries: 1 }
        );
        if (res.ok) {
          const json: any = await res.json();
          for (const m of json?.data || []) {
            const id = String(m.id || '').trim();
            if (!id) continue;
            discovered.push({
              provider: 'anthropic',
              modelId: id,
              label: String(m.display_name || id),
              tier: 'paid',
              modalities: inferModalitiesForModel('anthropic', id),
            });
          }
        }
      } else if (baseUrl) {
        const res = await resilientFetch(
          `ai-discover-${provider}`,
          `${baseUrl}/models`,
          {
            headers: { Authorization: `Bearer ${apiKey}` },
          },
          { timeoutMs: 8000, retries: 1 }
        );
        if (res.ok) {
          const json: any = await res.json();
          const list = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];
          for (const m of list.slice(0, 200)) {
            const id = String(m.id || '').trim();
            if (!id) continue;
            if (classifyNonChatModel(provider, id).isNonChat) continue;
            discovered.push({
              provider,
              modelId: id,
              label: String(m.name || id),
              tier: inferTierForModel(provider, id, m?.pricing?.prompt),
              modalities: inferModalitiesForModel(provider, id) as AiModality[],
              contextWindow: Number(m.context_length || 0) || undefined,
            });
          }
        }
      }

      if (discovered.length > 0) {
        // Mescla modelos curados no topo seguidos pelos extras descobertos ao vivo
        const seen = new Set(discovered.map((d) => d.modelId));
        const merged = [...discovered, ...catalogOnly.filter((c) => !seen.has(c.modelId))];
        return { models: merged, liveCount: discovered.length, source: 'live_api' };
      }
    } catch {
      // Silencioso: cai no catalogo curado
    }

    return { models: catalogOnly, liveCount: 0, source: 'catalog_fallback' };
  }

  private async validateKeyViaModelsEndpoint(params: {
    provider: AiProviderId;
    apiKey: string;
    baseUrl: string | null;
  }): Promise<{ valid: boolean; modelsCount: number; statusCode?: number; errorText?: string }> {
    try {
      if (params.provider === 'gemini') {
        const res = await resilientFetch(
          'ai-key-check-gemini',
          `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(params.apiKey)}`,
          {},
          { timeoutMs: 8000, retries: 1 }
        );
        if (res.ok) {
          const json: any = await res.json().catch(() => ({}));
          const count = Array.isArray(json?.models) ? json.models.length : 0;
          return { valid: count > 0, modelsCount: count, statusCode: res.status };
        }
        const errText = await res.text().catch(() => '');
        return { valid: false, modelsCount: 0, statusCode: res.status, errorText: errText };
      }
      if (params.provider === 'anthropic') {
        const res = await resilientFetch(
          'ai-key-check-anthropic',
          'https://api.anthropic.com/v1/models',
          { headers: { 'x-api-key': params.apiKey, 'anthropic-version': '2023-06-01' } },
          { timeoutMs: 8000, retries: 1 }
        );
        if (res.ok) {
          const json: any = await res.json().catch(() => ({}));
          return { valid: true, modelsCount: Array.isArray(json?.data) ? json.data.length : 1, statusCode: res.status };
        }
        return { valid: false, modelsCount: 0, statusCode: res.status };
      }
      if (params.baseUrl) {
        const res = await resilientFetch(
          `ai-key-check-${params.provider}`,
          `${params.baseUrl}/models`,
          { headers: { Authorization: `Bearer ${params.apiKey}` } },
          { timeoutMs: 8000, retries: 1 }
        );
        if (res.ok) {
          const json: any = await res.json().catch(() => ({}));
          const list = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];
          return { valid: true, modelsCount: list.length || 1, statusCode: res.status };
        }
        return { valid: false, modelsCount: 0, statusCode: res.status };
      }
      return { valid: false, modelsCount: 0 };
    } catch {
      return { valid: false, modelsCount: 0 };
    }
  }

  public async testRoute(params: {
    tenantId: string;
    provider: AiProviderId;
    modelId: string;
    credentialId?: string | null;
    customBaseUrl?: string | null;
  }): Promise<{
    ok: boolean;
    latencyMs: number;
    reply?: string;
    error?: string;
    fallbackModelUsed?: string;
    degradedWarning?: boolean;
  }> {
    const provider = String(params.provider || 'gemini').toLowerCase() as AiProviderId;
    const baseUrl = this.validateProviderAndBaseUrl(provider, params.customBaseUrl);
    const keyInfo = await this.resolveApiKeyForRoute(params.tenantId, provider, params.credentialId);
    if (!keyInfo.apiKey) {
      return {
        ok: false,
        latencyMs: 0,
        error: `Nenhuma chave ativa encontrada no cofre para "${provider}".`,
      };
    }

    const cand: ResolvedCandidate = {
      id: null,
      priorityOrder: 1,
      provider,
      modelId: params.modelId,
      tier: inferTierForModel(provider, params.modelId),
      modalityScope: 'all',
      customBaseUrl: baseUrl,
      apiKey: keyInfo.apiKey,
      keySource: keyInfo.keySource,
    };

    const started = Date.now();

    // Bloqueia modelos especializados (TTS, Imagem, Video, Embedding) que quebram o chat real
    const nonChatCheck = classifyNonChatModel(provider, cand.modelId);
    if (nonChatCheck.isNonChat) {
      return {
        ok: false,
        latencyMs: Math.max(1, Date.now() - started),
        error: nonChatCheck.reason || `Modelo "${cand.modelId}" não é compatível com chat de texto.`,
      };
    }

    try {
      if (cand.modelId.toLowerCase().includes('whisper')) {
        // Valida credencial via /models para modelos STT
        const check = await this.validateKeyViaModelsEndpoint({
          provider,
          apiKey: keyInfo.apiKey,
          baseUrl,
        });
        return {
          ok: check.valid,
          latencyMs: Math.max(1, Date.now() - started),
          reply: check.valid ? `Chave STT validada com sucesso (${check.modelsCount} modelos disponíveis).` : undefined,
          error: check.valid ? undefined : `Chave STT inválida ou sem acesso ao provedor "${provider}".`,
        };
      }

      const input: AiExecutionInput = {
        tenantId: params.tenantId,
        prompt: 'Responda apenas OK.',
        temperature: 0,
        maxOutputTokens: 16,
      };
      const out =
        cand.provider === 'gemini'
          ? await this.executeGeminiCandidate(cand, input)
          : cand.provider === 'anthropic'
          ? await this.executeAnthropicCandidate(cand, input)
          : await this.executeOpenAiCompatibleCandidate(cand, input);
      if (!out.text) {
        return {
          ok: false,
          latencyMs: Math.max(1, Date.now() - started),
          error: `Modelo "${cand.modelId}" respondeu sem texto (incompatível com chat). Troque por um modelo de chat ativo.`,
        };
      }
      return {
        ok: true,
        latencyMs: Math.max(1, Date.now() - started),
        reply: out.text,
      };
    } catch (err: any) {
      const transient = isTransientCapacityError(err);
      const lowerMsg = String(err?.message || '').toLowerCase();
      const notFound =
        lowerMsg.includes('404') ||
        lowerMsg.includes('not found') ||
        lowerMsg.includes('no longer available');

      // Se o modelo Gemini solicitado estiver em pico temporario (503/429) ou descontinuado (404),
      // consulta ao vivo /v1beta/models para esta chave e testa os modelos ativos reais
      if (cand.provider === 'gemini' && (transient || notFound) && !isAuthOrInvalidKeyError(err)) {
        const liveList = await this.fetchLiveGeminiChatModels(keyInfo.apiKey, true).catch(() => [
          ...GEMINI_STABLE_FALLBACK_MODELS,
        ]);
        const altModels = Array.from(new Set([...liveList, ...GEMINI_STABLE_FALLBACK_MODELS]))
          .filter((m) => m !== cand.modelId)
          .slice(0, 5);

        for (const altModel of altModels) {
          try {
            const altOut = await this.executeGeminiCandidate(
              { ...cand, modelId: altModel },
              {
                tenantId: params.tenantId,
                prompt: 'Responda apenas OK.',
                temperature: 0,
                maxOutputTokens: 16,
              }
            );
            if (!altOut.text) continue;
            return {
              ok: true,
              latencyMs: Math.max(1, Date.now() - started),
              fallbackModelUsed: altModel,
              degradedWarning: true,
              reply: `Chave válida! "${cand.modelId}" ${
                notFound ? 'foi descontinuado (404)' : 'está em pico temporário (503/429)'
              } — modelo ativo "${altModel}" respondeu "${altOut.text}"! Recomendado trocar esta rota para "${altModel}".`,
            };
          } catch (altErr: any) {
            if (isAuthOrInvalidKeyError(altErr)) {
              return {
                ok: false,
                latencyMs: Math.max(1, Date.now() - started),
                error: formatFriendlyAiError(altErr, provider, altModel),
              };
            }
          }
        }
      }

      // Se houve pico de demanda global (503/429) em qualquer provedor, valida a autenticidade da chave via /models
      if (transient && !isAuthOrInvalidKeyError(err)) {
        const keyCheck = await this.validateKeyViaModelsEndpoint({
          provider,
          apiKey: keyInfo.apiKey,
          baseUrl,
        });
        if (keyCheck.valid) {
          return {
            ok: true,
            latencyMs: Math.max(1, Date.now() - started),
            degradedWarning: true,
            reply: `Chave ${provider.toUpperCase()} autenticada (${keyCheck.modelsCount} modelos)! "${cand.modelId}" está com pico temporário de demanda (503/429) — clique em "Auto-Corrigir Fila" para priorizar os modelos mais disponíveis agora.`,
          };
        }
        if (keyCheck.statusCode === 400 || keyCheck.statusCode === 401 || keyCheck.statusCode === 403) {
          return {
            ok: false,
            latencyMs: Math.max(1, Date.now() - started),
            error: `Chave de API inválida ou sem permissão em "${provider}" (HTTP ${keyCheck.statusCode}).`,
          };
        }
      }

      return {
        ok: false,
        latencyMs: Math.max(1, Date.now() - started),
        error: formatFriendlyAiError(err, provider, cand.modelId),
      };
    }
  }

  /**
   * Auto-Reparo Inteligente de Rotas Multi-IA:
   * Remove modelos quebrados (-tts, 404 descontinuados, imagem), descobre os modelos vivos
   * de cada provedor com chave ativa no cofre, valida saúde e monta uma fila P1..PN pronta para uso.
   */
  public async autoRepairRoutes(tenantId: string): Promise<{
    routes: TenantAiRoute[];
    verifiedWorking: string[];
    removedBroken: string[];
    summary: string;
  }> {
    const existing = await this.listRoutes(tenantId);
    const removedBroken: string[] = [];
    for (const r of existing) {
      if (
        classifyNonChatModel(r.provider, r.modelId).isNonChat ||
        (r.provider === 'gemini' && isDeprecatedGeminiModel(r.modelId))
      ) {
        removedBroken.push(`${r.provider}/${r.modelId}`);
      }
    }

    const planned: Array<{
      provider: AiProviderId;
      credentialId: string | null;
      modelId: string;
      tier: AiTier;
      modalityScope: AiModalityScope;
      customBaseUrl: string | null;
      isEnabled: boolean;
    }> = [];
    const seen = new Set<string>();
    const verifiedWorking: string[] = [];

    const pushUnique = (item: (typeof planned)[number]) => {
      const k = `${item.provider}:${item.modelId}`;
      if (seen.has(k)) return;
      seen.add(k);
      planned.push(item);
    };

    // 1. Verifica chave Gemini (BYOK / Cofre) e descobre modelos chat vivos reais
    const geminiKey = await this.resolveApiKeyForRoute(tenantId, 'gemini', null);
    if (geminiKey.apiKey) {
      const liveModels = await this.fetchLiveGeminiChatModels(geminiKey.apiKey, true);
      const candidatesToPick = Array.from(new Set([...liveModels, ...GEMINI_STABLE_FALLBACK_MODELS]))
        .filter((m) => !classifyNonChatModel('gemini', m).isNonChat && !isDeprecatedGeminiModel(m))
        .slice(0, 6);

      // Testa rapidamente até encontrar 2 modelos respondendo 200 OK agora para colocar no topo (P1/P2)
      const healthyFirst: string[] = [];
      const fallbackRest: string[] = [];
      for (const modelId of candidatesToPick) {
        if (healthyFirst.length >= 2) {
          fallbackRest.push(modelId);
          continue;
        }
        try {
          const out = await this.executeGeminiCandidate(
            {
              id: null,
              priorityOrder: 1,
              provider: 'gemini',
              modelId,
              tier: inferTierForModel('gemini', modelId),
              modalityScope: 'all',
              customBaseUrl: null,
              apiKey: geminiKey.apiKey,
              keySource: geminiKey.keySource,
            },
            {
              tenantId,
              prompt: 'Responda apenas OK.',
              temperature: 0,
              maxOutputTokens: 12,
            }
          );
          if (out.text) {
            healthyFirst.push(modelId);
            verifiedWorking.push(`gemini/${modelId}`);
          } else {
            fallbackRest.push(modelId);
          }
        } catch {
          fallbackRest.push(modelId);
        }
      }

      const orderedGemini = [...healthyFirst, ...fallbackRest].slice(0, 4);
      for (const modelId of orderedGemini) {
        pushUnique({
          provider: 'gemini',
          credentialId: null,
          modelId,
          tier: inferTierForModel('gemini', modelId),
          modalityScope: 'all',
          customBaseUrl: null,
          isEnabled: true,
        });
      }
    }

    // 2. Verifica outros provedores gratuitos/pagos com chave ativa no cofre (Groq, OpenRouter, Mistral, OpenAI, Anthropic, DeepSeek)
    const providerDefaults: Array<{
      provider: AiProviderId;
      models: Array<{ modelId: string; scope: AiModalityScope }>;
    }> = [
      {
        provider: 'groq',
        models: [
          { modelId: 'llama-3.3-70b-versatile', scope: 'all' },
          { modelId: 'llama-3.1-8b-instant', scope: 'all' },
          { modelId: 'whisper-large-v3-turbo', scope: 'audio' },
        ],
      },
      {
        provider: 'openrouter',
        models: [
          { modelId: 'openrouter/free', scope: 'all' },
          { modelId: 'google/gemma-4-31b-it:free', scope: 'all' },
        ],
      },
      {
        provider: 'mistral',
        models: [{ modelId: 'mistral-small-latest', scope: 'all' }],
      },
      {
        provider: 'openai',
        models: [{ modelId: 'gpt-4.1-mini', scope: 'all' }],
      },
      {
        provider: 'anthropic',
        models: [{ modelId: 'claude-sonnet-5-5', scope: 'all' }],
      },
      {
        provider: 'deepseek',
        models: [{ modelId: 'deepseek-flash', scope: 'all' }],
      },
    ];

    for (const group of providerDefaults) {
      const keyInfo = await this.resolveApiKeyForRoute(tenantId, group.provider, null);
      if (!keyInfo.apiKey) continue;
      for (const m of group.models) {
        pushUnique({
          provider: group.provider,
          credentialId: null,
          modelId: m.modelId,
          tier: inferTierForModel(group.provider, m.modelId),
          modalityScope: m.scope,
          customBaseUrl: null,
          isEnabled: true,
        });
      }
    }

    if (planned.length === 0) {
      throw new ValidationError(
        'Nenhuma chave de API ativa encontrada no cofre. Adicione primeiro sua chave Google Gemini, Groq ou OpenRouter.'
      );
    }

    this.clearCooldownsForTenant(tenantId);
    const saved = await this.replaceRoutes(tenantId, planned);

    const summary = [
      `Fila auto-corrigida com ${saved.length} rota(s) saudáveis`,
      verifiedWorking.length > 0 ? `verificadas ao vivo: ${verifiedWorking.join(', ')}` : null,
      removedBroken.length > 0 ? `removidos modelos incompatíveis/404: ${removedBroken.join(', ')}` : null,
    ]
      .filter(Boolean)
      .join(' • ');

    return { routes: saved, verifiedWorking, removedBroken, summary };
  }
}

export const aiRouterService = new AiRouterService();
export { AI_PROVIDER_CATALOG, CURATED_AI_MODELS };
