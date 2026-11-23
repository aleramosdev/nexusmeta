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
  CURATED_AI_MODELS,
  getProviderInfo,
  inferModalitiesForModel,
  inferTierForModel,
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
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-3-flash-preview',
] as const;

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
  if (lower.includes('404') || lower.includes('not found') || lower.includes('does not exist')) {
    return `Modelo "${modelId}" não foi encontrado ou foi descontinuado em "${provider}". Selecione um modelo estável (ex: gemini-2.5-flash).`;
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
    const caps = inferModalitiesForModel(route.provider, route.modelId);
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
    const isNotFound = lower.includes('404') || lower.includes('not found') || lower.includes('does not exist');
    const isAuth = isAuthOrInvalidKeyError(err);
    const isTransient = isTransientCapacityError(err);
    const cooldownSec = isNotFound ? 600 : isAuth ? 900 : isTransient ? 45 : 180;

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

    const userParts: any[] = [];
    if (input.imagePart) {
      userParts.push({ inlineData: { mimeType: input.imagePart.mimeType, data: input.imagePart.base64 } });
    }
    if (input.audioPart) {
      userParts.push({
        inlineData: { mimeType: input.audioPart.mimeType, data: input.audioPart.buffer.toString('base64') },
      });
    }
    userParts.push({ text: input.prompt });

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
      : input.prompt;

    const config: Record<string, any> = {
      temperature: input.temperature ?? 0.35,
    };
    if (input.systemInstruction) config.systemInstruction = input.systemInstruction;
    if (input.maxOutputTokens) config.maxOutputTokens = input.maxOutputTokens;
    if (input.requireJson) config.responseMimeType = 'application/json';
    if (input.tools && input.tools.length > 0) {
      config.tools = [{ functionDeclarations: input.tools }];
    }

    let response = await this.runWithTimeout(
      ai.models.generateContent({
        model: cand.modelId,
        contents,
        config,
      }),
      16000
    );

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

    return {
      text: String(response?.text || '').trim(),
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
    const geminiEmergencyFallbacks: ResolvedCandidate[] = [];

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

        // Se uma rota Gemini sofreu pico temporario (503/429) ou modelo descontinuado (404),
        // agenda modelos Gemini estaveis com a mesma chave como rede de seguranca
        if (cand.provider === 'gemini' && !isAuthOrInvalidKeyError(err)) {
          for (const altModel of GEMINI_STABLE_FALLBACK_MODELS) {
            const pairKey = `${cand.apiKey.slice(-8)}:${altModel}`;
            if (triedGeminiPairs.has(pairKey)) continue;
            triedGeminiPairs.add(pairKey);
            geminiEmergencyFallbacks.push({
              ...cand,
              id: null,
              modelId: altModel,
              tier: 'free',
            });
          }
        }
      }
    }

    // Rede de seguranca automatica: tenta modelos Gemini estaveis antes de desistir
    for (const fallbackCand of geminiEmergencyFallbacks.slice(0, 3)) {
      const started = Date.now();
      try {
        const res = await this.executeGeminiCandidate(fallbackCand, input);
        const latencyMs = Math.max(1, Date.now() - started);
        return {
          text: res.text,
          provider: fallbackCand.provider,
          modelUsed: fallbackCand.modelId,
          routeId: null,
          isFreeTier: true,
          keySource: fallbackCand.keySource,
          latencyMs,
          toolsTriggered: res.toolsTriggered,
        };
      } catch (err: any) {
        lastError = err;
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
            if (!rawId || rawId.includes('embedding') || rawId.includes('aqa')) continue;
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
      return {
        ok: true,
        latencyMs: Math.max(1, Date.now() - started),
        reply: out.text || 'OK',
      };
    } catch (err: any) {
      const transient = isTransientCapacityError(err);
      const notFound = String(err?.message || '').toLowerCase().includes('404') || String(err?.message || '').toLowerCase().includes('not found');

      // Se o modelo Gemini solicitado estiver em pico temporario (503/429) ou indisponivel,
      // testa automaticamente modelos Gemini estaveis com a mesma chave e valida /v1beta/models
      if (cand.provider === 'gemini' && (transient || notFound) && !isAuthOrInvalidKeyError(err)) {
        const altModels = GEMINI_STABLE_FALLBACK_MODELS.filter((m) => m !== cand.modelId);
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
            return {
              ok: true,
              latencyMs: Math.max(1, Date.now() - started),
              fallbackModelUsed: altModel,
              degradedWarning: true,
              reply: `Chave válida! "${cand.modelId}" está em pico temporário (${transient ? '503/429' : '404'}) — fallback automático respondeu "${altOut.text || 'OK'}" via ${altModel}.`,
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
            reply: `Chave ${provider.toUpperCase()} autenticada (${keyCheck.modelsCount} modelos)! "${cand.modelId}" está com pico temporário de demanda (503/429) — sua chave está válida e o fallback automático assume quando necessário.`,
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
}

export const aiRouterService = new AiRouterService();
export { AI_PROVIDER_CATALOG, CURATED_AI_MODELS };
