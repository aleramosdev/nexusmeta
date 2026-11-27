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
import { botSafetyGuardService } from '../whatsapp/botSafetyGuardService.js';
import { mergeGroupConfig } from '../whatsapp/groupHelper.js';
import {
  AI_PROVIDER_CATALOG,
  classifyNonChatModel,
  CURATED_AI_MODELS,
  getProviderInfo,
  inferModalitiesForModel,
  inferTierForModel,
  isDeprecatedGeminiModel,
  isHighQuotaFreeModel,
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
  taskTier?: 'chat' | 'background_light';
  fastProbe?: boolean;
  timeoutMs?: number;
}

export interface AiDiagnosticsReport {
  checkedAt: string;
  killSwitchActive: boolean;
  killSwitchReason: string | null;
  vaultKeys: Array<{
    id: string;
    provider: AiProviderId;
    label: string;
    keyPreview: string;
    decryptedOk: boolean;
    liveCheckOk: boolean;
    modelsCount: number;
    error?: string;
  }>;
  routes: Array<{
    id: string;
    priorityOrder: number;
    provider: AiProviderId;
    modelId: string;
    isEnabled: boolean;
    ok: boolean;
    degradedWarning?: boolean;
    latencyMs: number;
    reply?: string;
    error?: string;
    finishReason?: string;
    fallbackModelUsed?: string;
  }>;
  groups: {
    totalGroups: number;
    botEnabledCount: number;
    aiEnabledCount: number;
    byTriggerMode: Record<string, number>;
  };
  healthyRoutesCount: number;
  blockers: string[];
  summary: string;
}

/**
 * Normaliza histórico de conversas de grupo garantindo alternância estrita user -> model -> user,
 * removendo turnos vazios e mesclando mensagens consecutivas do mesmo papel (evita HTTP 400 na Anthropic, Gemma e Gemini).
 */
export function normalizeConversationHistory(
  history?: Array<{ role: 'user' | 'model'; text: string }>
): Array<{ role: 'user' | 'model'; text: string }> {
  if (!Array.isArray(history) || history.length === 0) return [];
  const merged: Array<{ role: 'user' | 'model'; text: string }> = [];
  for (const item of history) {
    const text = String(item?.text || '').trim();
    if (!text) continue;
    const role: 'user' | 'model' = item.role === 'model' ? 'model' : 'user';
    if (merged.length === 0 && role === 'model') {
      // Muitos provedores rejeitam histórico começando com assistant/model
      continue;
    }
    const prev = merged[merged.length - 1];
    if (prev && prev.role === role) {
      prev.text = `${prev.text}\n${text}`;
    } else {
      merged.push({ role, text });
    }
  }
  return merged;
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
  'gemini-3.5-flash-lite',
  'gemma-4-31b-it',
  'gemma-4-26b-a4b-it',
  'gemma-3-27b-it',
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-flash-latest',
] as const;

export function rankGeminiChatModel(modelId: string): number {
  const id = String(modelId || '').toLowerCase().trim();
  if (id === 'gemini-3.5-flash-lite') return 125;
  if (id === 'gemini-4-hydrogen') return 120;
  if (id === 'gemini-3.8-flash') return 115;
  if (id === 'gemma-4-31b-it') return 112;
  if (id === 'gemma-4-26b-a4b-it') return 110;
  if (id === 'gemini-3.1-flash-lite') return 106;
  if (id === 'gemini-flash-latest') return 102;
  if (id === 'gemma-3-27b-it') return 98;
  if (/^gemini-4/.test(id)) return 94;
  if (/^gemini-3\.\d+-flash/.test(id)) return 90;
  if (/^gemini-3-flash/.test(id)) return 86;
  if (id === 'gemini-flash-lite-latest') return 84;
  if (/^gemma-[34]/.test(id)) return 80;
  if (id.includes('flash') && !isDeprecatedGeminiModel(id)) return 70;
  if (id.includes('pro') && !isDeprecatedGeminiModel(id)) return 60;
  if (id.startsWith('gemma')) return 55;
  if (isDeprecatedGeminiModel(id)) return 5;
  return 40;
}

export interface ParsedGeminiRateLimit {
  kind: 'rpd_exhausted' | 'rpm_limit' | 'overloaded_503' | 'auth' | 'not_found' | 'incompatible' | 'other';
  cooldownSeconds: number;
  retryDelaySeconds: number | null;
  quotaMetric?: string;
  quotaId?: string;
  quotaLimit?: number;
  resetAtIso?: string;
}

/**
 * Calcula quantos segundos faltam até a meia-noite Pacific Time (America/Los_Angeles),
 * horário oficial em que o Google AI Studio reseta todas as cotas diárias (RPD).
 */
export function secondsUntilPacificMidnight(now = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(now);
    const h = Number(parts.find((p) => p.type === 'hour')?.value || 0) % 24;
    const m = Number(parts.find((p) => p.type === 'minute')?.value || 0);
    const s = Number(parts.find((p) => p.type === 'second')?.value || 0);
    const elapsedSec = h * 3600 + m * 60 + s;
    return Math.max(120, 86_400 - elapsedSec + 120);
  } catch {
    return 6 * 3600;
  }
}

/**
 * Interpreta respostas de erro oficiais da Gemini API (google.rpc.QuotaFailure + google.rpc.RetryInfo)
 * separando RPD (cota diária esgotada -> cooldown longo até o reset) de RPM/TPM (cooldown curto) e 503.
 */
export function parseGeminiRateLimitError(err: unknown): ParsedGeminiRateLimit {
  const raw = String((err as any)?.message || err || '');
  const lower = raw.toLowerCase();
  const status = Number((err as any)?.status || (err as any)?.code || 0);

  if (isAuthOrInvalidKeyError(err)) {
    return { kind: 'auth', cooldownSeconds: 900, retryDelaySeconds: null };
  }
  if (
    lower.includes('404') ||
    lower.includes('not found') ||
    lower.includes('does not exist') ||
    lower.includes('no longer available')
  ) {
    return { kind: 'not_found', cooldownSeconds: 1800, retryDelaySeconds: null };
  }
  if (isIncompatibleModelArgError(err)) {
    return { kind: 'incompatible', cooldownSeconds: 1800, retryDelaySeconds: null };
  }

  let retryDelaySeconds: number | null = null;
  let quotaMetric: string | undefined;
  let quotaId: string | undefined;
  let quotaLimit: number | undefined;

  // Tenta extrair JSON estruturado de RPC embutido na mensagem
  const jsonStart = raw.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(raw.slice(jsonStart));
      const details: any[] = Array.isArray(parsed?.error?.details) ? parsed.error.details : [];
      for (const d of details) {
        if (typeof d?.retryDelay === 'string') {
          const m = d.retryDelay.match(/(\d+(?:\.\d+)?)\s*s/i);
          if (m?.[1]) retryDelaySeconds = Math.ceil(Number(m[1]));
        }
        if (Array.isArray(d?.violations)) {
          for (const v of d.violations) {
            if (v?.quotaMetric) quotaMetric = String(v.quotaMetric);
            if (v?.quotaId) quotaId = String(v.quotaId);
            if (v?.quotaValue !== undefined) quotaLimit = Number(v.quotaValue) || undefined;
          }
        }
      }
    } catch {}
  }

  if (retryDelaySeconds === null) {
    const delayMatch = raw.match(/retryDelay["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)s/i);
    if (delayMatch?.[1]) retryDelaySeconds = Math.ceil(Number(delayMatch[1]));
  }
  if (quotaLimit === undefined) {
    const limMatch = raw.match(/limit:\s*(\d+)/i);
    if (limMatch?.[1]) quotaLimit = Number(limMatch[1]);
  }

  const is429 =
    status === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('quota exceeded') ||
    lower.includes('"code":429');

  if (is429) {
    const isDailyRpd =
      (quotaId && /perday|daily|rpd/i.test(quotaId)) ||
      lower.includes('requests per day') ||
      lower.includes('perdayperproject') ||
      (retryDelaySeconds !== null && retryDelaySeconds > 300);

    if (isDailyRpd) {
      const untilMidnightPt = secondsUntilPacificMidnight();
      const cooldownSeconds = Math.max(
        1800,
        Math.min(18 * 3600, retryDelaySeconds && retryDelaySeconds > 300 ? retryDelaySeconds : untilMidnightPt)
      );
      return {
        kind: 'rpd_exhausted',
        cooldownSeconds,
        retryDelaySeconds,
        quotaMetric,
        quotaId,
        quotaLimit,
        resetAtIso: new Date(Date.now() + cooldownSeconds * 1000).toISOString(),
      };
    }

    const jitter = Math.floor(Math.random() * 12);
    const cooldownSeconds = Math.max(65, Math.min(300, (retryDelaySeconds || 60) + jitter));
    return {
      kind: 'rpm_limit',
      cooldownSeconds,
      retryDelaySeconds,
      quotaMetric,
      quotaId,
      quotaLimit,
      resetAtIso: new Date(Date.now() + cooldownSeconds * 1000).toISOString(),
    };
  }

  if (
    status === 503 ||
    status === 502 ||
    status === 504 ||
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('timeout')
  ) {
    return {
      kind: 'overloaded_503',
      cooldownSeconds: 45,
      retryDelaySeconds: 45,
      resetAtIso: new Date(Date.now() + 45_000).toISOString(),
    };
  }

  return { kind: 'other', cooldownSeconds: 180, retryDelaySeconds: null };
}

export function mergeContinuationText(initialText: string, continuationText: string): string {
  const base = String(initialText || '').trimEnd();
  const extra = String(continuationText || '').trimStart();
  if (!base) return extra;
  if (!extra) return base;

  // Remove eventual sobreposição caso o modelo repita as últimas palavras ao continuar
  const maxOverlap = Math.min(base.length, extra.length, 160);
  for (let len = maxOverlap; len >= 12; len--) {
    if (base.slice(-len).toLowerCase() === extra.slice(0, len).toLowerCase()) {
      return `${base}${extra.slice(len)}`.trim();
    }
  }

  // Se o texto anterior terminou no meio de uma palavra/letra sem espaço e a continuação inicia com letra minúscula ou pontuação
  const lastChar = base.slice(-1);
  const firstChar = extra.charAt(0);
  if (/^[,.;:!?)\]}]/.test(firstChar)) {
    return `${base}${extra}`.trim();
  }
  if (/[a-zà-ÿ0-9]$/i.test(lastChar) && /^[a-zà-ÿ]/i.test(firstChar)) {
    // Heurística segura: palavras cortadas tendem a continuar sem espaço se o final não for palavra completa curta óbvia;
    // na dúvida entre palavras portuguesas, separa com espaço apenas se o último fragmento já tiver espaço ou pontuação antes.
    const needsSpace = !/[-–—/(\[]$/.test(lastChar);
    return needsSpace ? `${base} ${extra}`.trim() : `${base}${extra}`.trim();
  }
  return `${base}${/\n$/.test(base) ? '' : ' '}${extra}`.trim();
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
  private readonly memoryCooldownMeta = new Map<
    string,
    {
      tenantId: string;
      until: number;
      kind: ParsedGeminiRateLimit['kind'];
      provider: AiProviderId;
      modelId: string;
      keySuffix: string;
      quotaLimit?: number;
      reason: string;
    }
  >();
  private readonly liveGeminiModelsCache = new Map<string, { models: string[]; expiresAt: number }>();

  private cooldownKey(
    tenantId: string,
    provider: string,
    modelId: string,
    routeId?: string | null,
    keySuffix?: string
  ): string {
    if (routeId) return `route:${routeId}`;
    return keySuffix ? `mem:${tenantId}:${provider}:${keySuffix}:${modelId}` : `mem:${tenantId}:${provider}:${modelId}`;
  }

  public isRouteInCooldown(key: string): boolean {
    const until = this.memoryCooldown.get(key) || 0;
    if (until > Date.now()) return true;
    if (until > 0) {
      this.memoryCooldown.delete(key);
      this.memoryCooldownMeta.delete(key);
    }
    return false;
  }

  private isHardQuotaCooldown(key: string): boolean {
    const meta = this.memoryCooldownMeta.get(key);
    if (!meta || meta.until <= Date.now()) return false;
    return meta.kind === 'rpd_exhausted' || meta.kind === 'auth' || meta.kind === 'not_found' || meta.kind === 'incompatible';
  }

  public clearCooldownsForTenant(tenantId: string): void {
    for (const [key, meta] of Array.from(this.memoryCooldownMeta.entries())) {
      if (meta.tenantId === tenantId || key.startsWith(`mem:${tenantId}:`)) {
        this.memoryCooldown.delete(key);
        this.memoryCooldownMeta.delete(key);
      }
    }
    for (const key of Array.from(this.memoryCooldown.keys())) {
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
    preferredRouteId?: string | null,
    taskTier: 'chat' | 'background_light' = 'chat'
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

        const keyInfo = await this.resolveApiKeyForRoute(tenantId, provider, row.credential_id);
        if (!keyInfo.apiKey) continue;

        const dbCooldownMs = row.cooldown_until ? new Date(row.cooldown_until).getTime() : 0;
        const memKey = this.cooldownKey(tenantId, provider, row.model_id, row.id);
        const modelKey = this.cooldownKey(tenantId, provider, row.model_id, null, keyInfo.apiKey.slice(-8));
        if (dbCooldownMs > nowMs || this.isRouteInCooldown(memKey) || this.isRouteInCooldown(modelKey)) {
          continue;
        }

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

      // Se todas estavam em cooldown CURTO (503/timeout), tenta fallback; NUNCA fura cooldown de cota diária RPD (429 PerDay) ou Auth/404!
      if (candidates.length === 0) {
        for (const row of ordered) {
          const provider = String(row.provider || 'gemini') as AiProviderId;
          if (!VALID_PROVIDERS.has(provider)) continue;
          const keyInfo = await this.resolveApiKeyForRoute(tenantId, provider, row.credential_id);
          if (!keyInfo.apiKey) continue;
          const memKey = this.cooldownKey(tenantId, provider, row.model_id, row.id);
          const modelKey = this.cooldownKey(tenantId, provider, row.model_id, null, keyInfo.apiKey.slice(-8));
          const dbErr = String(row.last_error || '').toLowerCase();
          const dbCooldownMs = row.cooldown_until ? new Date(row.cooldown_until).getTime() : 0;
          const dbLooksHardRpd =
            dbCooldownMs > nowMs + 5 * 60_000 &&
            (dbErr.includes('requests per day') || dbErr.includes('perday') || dbErr.includes('rpd'));
          if (this.isHardQuotaCooldown(memKey) || this.isHardQuotaCooldown(modelKey) || dbLooksHardRpd) {
            continue;
          }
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

    // Para tarefas leves/background (apresentação, diretor de arte, regras), prioriza modelos de alta cota gratuita
    // preservando os 20 RPD de gemini-3.8-flash / gemini-4-hydrogen para o chat principal!
    if (taskTier === 'background_light' && candidates.length > 1) {
      candidates.sort((a, b) => {
        const aHigh = isHighQuotaFreeModel(a.provider, a.modelId) ? 0 : 1;
        const bHigh = isHighQuotaFreeModel(b.provider, b.modelId) ? 0 : 1;
        if (aHigh !== bHigh) return aHigh - bHigh;
        return a.priorityOrder - b.priorityOrder;
      });
    }

    // Fallback retrocompatível caso usuário ainda não tenha rotas ou todas estejam com cota diária esgotada
    if (candidates.length === 0 && requiredModality !== 'audio') {
      const geminiKey = await tenantService.resolveGeminiKey(tenantId);
      if (geminiKey.apiKey) {
        const keySuffix = geminiKey.apiKey.slice(-8);
        const defaultGeminiModels = [...GEMINI_STABLE_FALLBACK_MODELS];
        defaultGeminiModels.forEach((modelId, idx) => {
          const mKey = this.cooldownKey(tenantId, 'gemini', modelId, null, keySuffix);
          if (this.isHardQuotaCooldown(mKey)) return;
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
    this.memoryCooldownMeta.delete(`route:${routeId}`);
    await aiRepository.markRouteSuccess(routeId, latencyMs).catch(() => {});
  }

  private async markRouteFailure(
    tenantId: string,
    cand: ResolvedCandidate,
    err: unknown
  ): Promise<ParsedGeminiRateLimit> {
    const rawMsg = String((err as any)?.message || err || 'Erro na chamada de IA');
    const parsed = parseGeminiRateLimitError(err);
    const cooldownSec = parsed.cooldownSeconds;
    const until = Date.now() + cooldownSec * 1000;
    const keySuffix = cand.apiKey.slice(-8);

    const summaryMsg =
      parsed.kind === 'rpd_exhausted'
        ? `[RPD Diário Esgotado${parsed.quotaLimit ? ` (${parsed.quotaLimit}/dia)` : ''}] Cooldown até ${new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(until))} BRT (reset 00h PT). ${rawMsg.slice(0, 260)}`
        : parsed.kind === 'rpm_limit'
          ? `[RPM/TPM 429] Aguardando ${cooldownSec}s. ${rawMsg.slice(0, 300)}`
          : rawMsg.slice(0, 480);

    const memKey = this.cooldownKey(tenantId, cand.provider, cand.modelId, cand.id);
    const modelKey = this.cooldownKey(tenantId, cand.provider, cand.modelId, null, keySuffix);
    const metaPayload = {
      tenantId,
      until,
      kind: parsed.kind,
      provider: cand.provider,
      modelId: cand.modelId,
      keySuffix,
      quotaLimit: parsed.quotaLimit,
      reason: summaryMsg,
    };

    this.memoryCooldown.set(memKey, until);
    this.memoryCooldownMeta.set(memKey, metaPayload);
    this.memoryCooldown.set(modelKey, until);
    this.memoryCooldownMeta.set(modelKey, metaPayload);

    if (cand.id) {
      await aiRepository.markRouteFailure(cand.id, cooldownSec, summaryMsg).catch(() => {});
    }
    return parsed;
  }

  private async runWithTimeout<T>(promise: Promise<T>, ms = 26_000): Promise<T> {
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

  private isTruncatedFinishReason(reason?: string): boolean {
    const norm = String(reason || '').trim().toUpperCase();
    return norm === 'MAX_TOKENS' || norm === 'LENGTH';
  }

  private async executeGeminiCandidate(
    cand: ResolvedCandidate,
    input: AiExecutionInput
  ): Promise<{ text: string; toolsTriggered: string[]; finishReason?: string; thoughtsTokens?: number }> {
    const ai = new GoogleGenAI({ apiKey: cand.apiKey });
    const toolsTriggered: string[] = [];
    const modelLower = cand.modelId.toLowerCase();
    const isGemma = modelLower.includes('gemma');
    const defaultTimeout = input.fastProbe ? 12_000 : 26_000;
    const timeoutMs = Math.max(3000, Math.min(45_000, Number(input.timeoutMs || defaultTimeout)));
    const normHistory = normalizeConversationHistory(input.history);

    const buildRequest = (opts: {
      degradedMode: boolean;
      disableThinking?: boolean;
      overrideMaxOutputTokens?: number;
    }) => {
      const effectivePrompt =
        opts.degradedMode && input.systemInstruction
          ? `${input.systemInstruction}\n\n---\n${input.prompt}`
          : input.prompt;

      // Garante alternância estrita user -> model -> user e SEMPRE Array (corrige function calling na 1ª mensagem!)
      const historyContents: Array<{ role: 'user' | 'model'; parts: any[] }> = [];
      let trailingUserPrefix = '';
      for (let i = 0; i < normHistory.length; i++) {
        const turn = normHistory[i];
        const isLast = i === normHistory.length - 1;
        if (isLast && turn.role === 'user') {
          trailingUserPrefix = `${turn.text}\n`;
        } else {
          historyContents.push({ role: turn.role, parts: [{ text: turn.text }] });
        }
      }

      const userParts: any[] = [];
      if (input.imagePart) {
        userParts.push({ inlineData: { mimeType: input.imagePart.mimeType, data: input.imagePart.base64 } });
      }
      if (input.audioPart) {
        userParts.push({
          inlineData: { mimeType: input.audioPart.mimeType, data: input.audioPart.buffer.toString('base64') },
        });
      }
      userParts.push({ text: `${trailingUserPrefix}${effectivePrompt}` });

      const contents: Array<{ role: 'user' | 'model'; parts: any[] }> = [
        ...historyContents,
        { role: 'user', parts: userParts },
      ];

      const config: Record<string, any> = {
        temperature: input.temperature ?? 0.35,
      };
      if (!opts.degradedMode && input.systemInstruction) config.systemInstruction = input.systemInstruction;

      // Proteção anti-armadilha de Thinking Tokens:
      // Modelos Gemini 2.5 / 3.x / 4 consomem thinking tokens dentro de maxOutputTokens!
      // Alocamos folga generosa para evitar respostas cortadas no meio da frase.
      if (opts.overrideMaxOutputTokens) {
        config.maxOutputTokens = Math.min(8192, opts.overrideMaxOutputTokens);
      } else if (input.fastProbe) {
        config.maxOutputTokens = Math.max(256, input.maxOutputTokens || 256);
      } else if (input.maxOutputTokens) {
        config.maxOutputTokens = !isGemma
          ? Math.min(8192, Math.max(2048, input.maxOutputTokens * 2))
          : Math.min(8192, Math.max(1024, input.maxOutputTokens));
      } else {
        config.maxOutputTokens = 4096;
      }

      if (opts.disableThinking && !isGemma && !modelLower.includes('gemini-4')) {
        config.thinkingConfig = { thinkingBudget: 0 };
      }

      if (!opts.degradedMode && input.requireJson) config.responseMimeType = 'application/json';
      if (!opts.degradedMode && input.tools && input.tools.length > 0) {
        config.tools = [{ functionDeclarations: input.tools }];
      }
      return { contents, config };
    };

    const initial = buildRequest({
      degradedMode: isGemma,
      disableThinking: Boolean(input.fastProbe && !isGemma),
    });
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
        timeoutMs
      );
    } catch (err: any) {
      const msg = String(err?.message || '').toLowerCase();
      const isThinkingUnsupported =
        Boolean(config.thinkingConfig) &&
        (msg.includes('thinking') || msg.includes('unknown name') || msg.includes('invalid json payload') || msg.includes('budget'));
      const isFeatureUnsupported =
        !isGemma &&
        (msg.includes('developer instruction') ||
          msg.includes('function calling') ||
          msg.includes('tool use') ||
          msg.includes('json mode') ||
          msg.includes('response_mime_type'));

      if (isThinkingUnsupported) {
        const retryReq = buildRequest({
          degradedMode: isGemma,
          disableThinking: false,
          overrideMaxOutputTokens: Math.max(1024, input.maxOutputTokens || 1024),
        });
        contents = retryReq.contents;
        config = retryReq.config;
        response = await this.runWithTimeout(
          ai.models.generateContent({
            model: cand.modelId,
            contents,
            config,
          }),
          timeoutMs
        );
      } else if (isFeatureUnsupported) {
        const degraded = buildRequest({ degradedMode: true, disableThinking: false });
        contents = degraded.contents;
        config = degraded.config;
        response = await this.runWithTimeout(
          ai.models.generateContent({
            model: cand.modelId,
            contents,
            config,
          }),
          timeoutMs
        );
      } else {
        throw err;
      }
    }

    if (
      Array.isArray(response?.functionCalls) &&
      response.functionCalls.length > 0 &&
      input.onToolCall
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
          timeoutMs
        );
      }
    }

    const extractVisibleText = (resp: any): string => {
      const direct = String(resp?.text || '').trim();
      if (direct) return direct;
      const parts = resp?.candidates?.[0]?.content?.parts;
      if (Array.isArray(parts)) {
        const visible = parts
          .filter((p: any) => typeof p?.text === 'string' && !p?.thought)
          .map((p: any) => p.text)
          .join('')
          .trim();
        if (visible) return visible;
      }
      return '';
    };

    let finalText = extractVisibleText(response);
    let finishReason = String(response?.candidates?.[0]?.finishReason || '').trim() || undefined;
    let thoughtsTokens = Number(response?.usageMetadata?.thoughtsTokenCount || 0) || undefined;

    // Auto-recuperação 1: todos os tokens foram consumidos por thinking (finishReason=MAX_TOKENS e texto vazio)
    if (!finalText && toolsTriggered.length === 0 && this.isTruncatedFinishReason(finishReason)) {
      const boostedReq = buildRequest({
        degradedMode: isGemma,
        disableThinking: false,
        overrideMaxOutputTokens: Math.min(8192, Math.max(4096, (input.maxOutputTokens || 1024) * 4)),
      });
      const retryResp: any = await this.runWithTimeout(
        ai.models.generateContent({
          model: cand.modelId,
          contents: boostedReq.contents,
          config: boostedReq.config,
        }),
        timeoutMs
      );
      finalText = extractVisibleText(retryResp);
      finishReason = String(retryResp?.candidates?.[0]?.finishReason || '').trim() || finishReason;
      thoughtsTokens = Number(retryResp?.usageMetadata?.thoughtsTokenCount || 0) || thoughtsTokens;
      response = retryResp;
    }

    // Auto-recuperação 2 (anti-corte no meio da frase): resposta veio cortada por MAX_TOKENS
    if (finalText && !input.fastProbe && this.isTruncatedFinishReason(finishReason)) {
      if (input.requireJson) {
        try {
          const retryJsonReq = buildRequest({
            degradedMode: isGemma,
            disableThinking: false,
            overrideMaxOutputTokens: 8192,
          });
          const retryJsonResp: any = await this.runWithTimeout(
            ai.models.generateContent({
              model: cand.modelId,
              contents: retryJsonReq.contents,
              config: retryJsonReq.config,
            }),
            timeoutMs
          );
          const fullJsonText = extractVisibleText(retryJsonResp);
          if (fullJsonText) {
            finalText = fullJsonText;
            finishReason = String(retryJsonResp?.candidates?.[0]?.finishReason || '').trim() || finishReason;
            response = retryJsonResp;
          }
        } catch {}
      } else {
        const contContents = [...contents];
        for (let contRound = 0; contRound < 2 && this.isTruncatedFinishReason(finishReason); contRound++) {
          try {
            contContents.push({ role: 'model', parts: [{ text: finalText }] });
            contContents.push({
              role: 'user',
              parts: [
                {
                  text: 'Continue exatamente de onde você parou, sem repetir o texto anterior, finalizando a resposta de forma natural e completa.',
                },
              ],
            });
            const contConfig: Record<string, any> = {
              ...config,
              maxOutputTokens: 4096,
            };
            delete contConfig.tools;
            const contResp: any = await this.runWithTimeout(
              ai.models.generateContent({
                model: cand.modelId,
                contents: contContents,
                config: contConfig,
              }),
              timeoutMs
            );
            const extraText = extractVisibleText(contResp);
            const nextReason = String(contResp?.candidates?.[0]?.finishReason || '').trim() || undefined;
            if (!extraText) break;
            finalText = mergeContinuationText(finalText, extraText);
            finishReason = nextReason;
            response = contResp;
            // Atualiza o último turno de modelo no array de continuação para evitar duplicar em caso de 2ª rodada
            contContents.length = contents.length;
          } catch {
            break;
          }
        }
      }
    }

    if (!finalText && toolsTriggered.length === 0) {
      const hasInlineAudioOrImg = Boolean(
        response?.candidates?.[0]?.content?.parts?.some?.((p: any) => p?.inlineData)
      );
      if (hasInlineAudioOrImg) {
        throw new Error(
          `Modelo "${cand.modelId}" retornou mídia binária (TTS/Imagem) sem texto — incompatível com chat.`
        );
      }
      throw new Error(
        `Modelo "${cand.modelId}" retornou resposta vazia (finishReason=${finishReason || 'UNKNOWN'}${
          thoughtsTokens ? `, thinkingTokens=${thoughtsTokens}` : ''
        }).`
      );
    }

    return {
      text: finalText,
      toolsTriggered,
      finishReason,
      thoughtsTokens,
    };
  }

  private async executeOpenAiCompatibleCandidate(
    cand: ResolvedCandidate,
    input: AiExecutionInput
  ): Promise<{ text: string; toolsTriggered: string[]; finishReason?: string }> {
    const OpenAICtor = resolveDefaultSdkConstructor(OpenAI);
    const baseURL = this.validateProviderAndBaseUrl(cand.provider, cand.customBaseUrl);
    if (!baseURL) {
      throw new Error(`Endpoint base ausente para provedor ${cand.provider}`);
    }
    const defaultTimeout = input.fastProbe ? 12_000 : 26_000;
    const timeoutMs = Math.max(3000, Math.min(45_000, Number(input.timeoutMs || defaultTimeout)));

    const defaultHeaders: Record<string, string> = {};
    if (cand.provider === 'openrouter') {
      defaultHeaders['HTTP-Referer'] = 'https://nexuswa.local';
      defaultHeaders['X-Title'] = 'NexusWA Bot';
    }

    const client = new OpenAICtor({
      apiKey: cand.apiKey,
      baseURL,
      defaultHeaders,
      timeout: Math.max(2500, timeoutMs - 500),
      maxRetries: 0,
    });

    const messages: any[] = [];
    if (input.systemInstruction) {
      messages.push({ role: 'system', content: input.systemInstruction });
    }
    const normHistory = normalizeConversationHistory(input.history);
    let trailingUserPrefix = '';
    for (let i = 0; i < normHistory.length; i++) {
      const h = normHistory[i];
      if (i === normHistory.length - 1 && h.role === 'user') {
        trailingUserPrefix = `${h.text}\n`;
      } else {
        messages.push({ role: h.role === 'model' ? 'assistant' : 'user', content: h.text });
      }
    }

    const combinedUserPrompt = `${trailingUserPrefix}${input.prompt}`;
    if (input.imagePart) {
      messages.push({
        role: 'user',
        content: [
          { type: 'text', text: combinedUserPrompt },
          {
            type: 'image_url',
            image_url: { url: `data:${input.imagePart.mimeType};base64,${input.imagePart.base64}` },
          },
        ],
      });
    } else {
      messages.push({ role: 'user', content: combinedUserPrompt });
    }

    const toolsTriggered: string[] = [];
    const effectiveMaxTokens = input.fastProbe
      ? Math.max(128, input.maxOutputTokens || 256)
      : input.maxOutputTokens
      ? Math.min(8192, Math.max(1536, input.maxOutputTokens))
      : 2048;

    const reqBase: any = {
      model: cand.modelId,
      messages,
      temperature: input.temperature ?? 0.35,
      max_tokens: effectiveMaxTokens,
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
      completion = await this.runWithTimeout(client.chat.completions.create(reqBase), timeoutMs);
    } catch (err: any) {
      // Alguns modelos gratuitos no OpenRouter/Groq nao aceitam tools, response_format json_object ou max_tokens elevado
      const msg = String(err?.message || '').toLowerCase();
      if (hasTools && (msg.includes('tool') || msg.includes('function') || msg.includes('400'))) {
        delete reqBase.tools;
        completion = await this.runWithTimeout(client.chat.completions.create(reqBase), timeoutMs);
      } else if (input.requireJson && (msg.includes('response_format') || msg.includes('json_object'))) {
        delete reqBase.response_format;
        completion = await this.runWithTimeout(client.chat.completions.create(reqBase), timeoutMs);
      } else if (msg.includes('max_tokens') || msg.includes('max_completion_tokens')) {
        delete reqBase.max_tokens;
        completion = await this.runWithTimeout(client.chat.completions.create(reqBase), timeoutMs);
      } else {
        throw err;
      }
    }

    let assistantMsg = completion?.choices?.[0]?.message;
    let finishReason = String(completion?.choices?.[0]?.finish_reason || '').trim() || undefined;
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
          max_tokens: effectiveMaxTokens,
        }),
        timeoutMs
      );
      assistantMsg = nextComp?.choices?.[0]?.message;
      finishReason = String(nextComp?.choices?.[0]?.finish_reason || '').trim() || finishReason;
    }

    let finalText = String(assistantMsg?.content || '').trim();

    // Auto-continuação anti-corte quando OpenAI/Groq/OpenRouter/DeepSeek/Mistral encerram com finish_reason="length"
    if (finalText && !input.fastProbe && this.isTruncatedFinishReason(finishReason)) {
      if (input.requireJson) {
        try {
          const retryComp = await this.runWithTimeout(
            client.chat.completions.create({
              model: cand.modelId,
              messages,
              temperature: input.temperature ?? 0.35,
              max_tokens: 4096,
              ...(reqBase.response_format ? { response_format: reqBase.response_format } : {}),
            }),
            timeoutMs
          );
          const fullJson = String(retryComp?.choices?.[0]?.message?.content || '').trim();
          if (fullJson) {
            finalText = fullJson;
            finishReason = String(retryComp?.choices?.[0]?.finish_reason || '').trim() || finishReason;
          }
        } catch {}
      } else {
        for (let contRound = 0; contRound < 2 && this.isTruncatedFinishReason(finishReason); contRound++) {
          try {
            const contMessages = [
              ...messages,
              { role: 'assistant', content: finalText },
              {
                role: 'user',
                content:
                  'Continue exatamente de onde você parou, sem repetir o texto anterior, finalizando a resposta de forma natural e completa.',
              },
            ];
            const contComp = await this.runWithTimeout(
              client.chat.completions.create({
                model: cand.modelId,
                messages: contMessages,
                temperature: input.temperature ?? 0.35,
                max_tokens: 2048,
              }),
              timeoutMs
            );
            const extraText = String(contComp?.choices?.[0]?.message?.content || '').trim();
            const nextReason = String(contComp?.choices?.[0]?.finish_reason || '').trim() || undefined;
            if (!extraText) break;
            finalText = mergeContinuationText(finalText, extraText);
            finishReason = nextReason;
          } catch {
            break;
          }
        }
      }
    }

    if (!finalText && toolsTriggered.length === 0) {
      throw new Error(`Modelo "${cand.provider}/${cand.modelId}" retornou resposta vazia (finishReason=${finishReason || 'UNKNOWN'}).`);
    }

    return {
      text: finalText,
      toolsTriggered,
      finishReason,
    };
  }

  private async executeAnthropicCandidate(
    cand: ResolvedCandidate,
    input: AiExecutionInput
  ): Promise<{ text: string; toolsTriggered: string[]; finishReason?: string }> {
    const AnthropicCtor = resolveDefaultSdkConstructor(Anthropic);
    const defaultTimeout = input.fastProbe ? 12_000 : 26_000;
    const timeoutMs = Math.max(3000, Math.min(45_000, Number(input.timeoutMs || defaultTimeout)));
    const client = new AnthropicCtor({ apiKey: cand.apiKey, timeout: timeoutMs, maxRetries: 0 });

    const messages: any[] = [];
    const normHistory = normalizeConversationHistory(input.history);
    let trailingUserPrefix = '';
    for (let i = 0; i < normHistory.length; i++) {
      const h = normHistory[i];
      if (i === normHistory.length - 1 && h.role === 'user') {
        trailingUserPrefix = `${h.text}\n`;
      } else {
        messages.push({ role: h.role === 'model' ? 'assistant' : 'user', content: h.text });
      }
    }

    const combinedUserPrompt = `${trailingUserPrefix}${input.prompt}`;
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
          { type: 'text', text: combinedUserPrompt },
        ],
      });
    } else {
      messages.push({ role: 'user', content: combinedUserPrompt });
    }

    const effectiveMaxTokens = input.fastProbe
      ? Math.max(256, input.maxOutputTokens || 256)
      : Math.min(8192, Math.max(2048, input.maxOutputTokens || 4096));

    const res: any = await this.runWithTimeout(
      client.messages.create({
        model: cand.modelId,
        max_tokens: effectiveMaxTokens,
        ...(input.systemInstruction ? { system: input.systemInstruction } : {}),
        messages,
      }),
      timeoutMs
    );

    const extractAnthropicText = (r: any): string =>
      Array.isArray(r?.content)
        ? r.content
            .filter((b: any) => b.type === 'text')
            .map((b: any) => String(b.text || ''))
            .join('\n')
            .trim()
        : '';

    let finalText = extractAnthropicText(res);
    let finishReason = String(res?.stop_reason || '').trim() || undefined;

    if (finalText && !input.fastProbe && this.isTruncatedFinishReason(finishReason)) {
      if (input.requireJson) {
        try {
          const retryRes: any = await this.runWithTimeout(
            client.messages.create({
              model: cand.modelId,
              max_tokens: 6144,
              ...(input.systemInstruction ? { system: input.systemInstruction } : {}),
              messages,
            }),
            timeoutMs
          );
          const fullJson = extractAnthropicText(retryRes);
          if (fullJson) {
            finalText = fullJson;
            finishReason = String(retryRes?.stop_reason || '').trim() || finishReason;
          }
        } catch {}
      } else {
        for (let contRound = 0; contRound < 2 && this.isTruncatedFinishReason(finishReason); contRound++) {
          try {
            const contMessages = [
              ...messages,
              { role: 'assistant', content: finalText },
              {
                role: 'user',
                content:
                  'Continue exatamente de onde você parou, sem repetir o texto anterior, finalizando a resposta de forma natural e completa.',
              },
            ];
            const contRes: any = await this.runWithTimeout(
              client.messages.create({
                model: cand.modelId,
                max_tokens: 3072,
                ...(input.systemInstruction ? { system: input.systemInstruction } : {}),
                messages: contMessages,
              }),
              timeoutMs
            );
            const extraText = extractAnthropicText(contRes);
            const nextReason = String(contRes?.stop_reason || '').trim() || undefined;
            if (!extraText) break;
            finalText = mergeContinuationText(finalText, extraText);
            finishReason = nextReason;
          } catch {
            break;
          }
        }
      }
    }

    if (!finalText) {
      throw new Error(`Modelo "anthropic/${cand.modelId}" retornou resposta vazia (stop_reason=${finishReason || 'UNKNOWN'}).`);
    }
    return {
      text: finalText,
      toolsTriggered: [],
      finishReason,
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
      input.preferredRouteId,
      input.taskTier || 'chat'
    );
    const activeVaultRows = await aiRepository.listActiveCredentials(input.tenantId).catch(() => []);
    if (candidates.length === 0 && activeVaultRows.length === 0) {
      throw new Error(
        `Nenhuma rota de IA ativa ou chave configurada compatível com a modalidade "${requiredModality}".`
      );
    }

    let lastError: unknown;
    const triedPairs = new Set<string>();
    const failedGeminiKeys = new Map<string, ResolvedCandidate>();

    for (const cand of candidates) {
      const pairKey = `${cand.provider}:${cand.apiKey.slice(-8)}:${cand.modelId}`;
      if (triedPairs.has(pairKey)) continue;
      triedPairs.add(pairKey);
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
        const parsedFail = await this.markRouteFailure(input.tenantId, cand, err);
        console.warn(
          `[AiRouter] Falha na rota ${cand.provider}/${cand.modelId} (${parsedFail.kind}, cooldown=${parsedFail.cooldownSeconds}s):`,
          String(err?.message || err).slice(0, 220)
        );

        // Registra chave Gemini válida que falhou por 429/503/404 para tentar modelos com cota independente (ex: Gemma 4 / Flash-Lite)
        if (cand.provider === 'gemini' && parsedFail.kind !== 'auth') {
          failedGeminiKeys.set(cand.apiKey.slice(-8), cand);
        }
      }
    }

    // Rede de segurança 1: outros modelos com cota RPD independente na(s) mesma(s) chave(s) Gemini (Flash-Lite, Gemma 4 31B, Gemma 4 26B MoE, Gemma 3)
    const emergencyFallbacks: ResolvedCandidate[] = [];
    for (const [keySuffix, baseCand] of failedGeminiKeys.entries()) {
      const liveModels = await this.fetchLiveGeminiChatModels(baseCand.apiKey).catch(() => [
        ...GEMINI_STABLE_FALLBACK_MODELS,
      ]);
      const combined = Array.from(new Set([...GEMINI_STABLE_FALLBACK_MODELS, ...liveModels]));
      for (const altModel of combined) {
        const pairKey = `gemini:${keySuffix}:${altModel}`;
        if (triedPairs.has(pairKey)) continue;
        if (this.isRouteInCooldown(this.cooldownKey(input.tenantId, 'gemini', altModel, null, keySuffix))) continue;
        const altCand: ResolvedCandidate = {
          ...baseCand,
          id: null,
          modelId: altModel,
          tier: inferTierForModel('gemini', altModel),
          modalityScope: 'all',
        };
        if (!this.routeMatchesModality(altCand, requiredModality)) continue;
        triedPairs.add(pairKey);
        emergencyFallbacks.push(altCand);
      }
    }

    // Rede de segurança 2 (Multi-Chave / Multi-Projeto Real + Cross-Provider Vault):
    // Percorre TODAS as chaves ativas no Cofre (incluindo múltiplas chaves Gemini de projetos GCP distintos, Groq, OpenRouter, Mistral, OpenAI, Anthropic, DeepSeek!)
    const crossProviderDefaults: Array<{ provider: AiProviderId; models: string[] }> = [
      { provider: 'groq', models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'] },
      { provider: 'openrouter', models: ['openrouter/free', 'google/gemma-4-31b-it:free'] },
      { provider: 'mistral', models: ['mistral-small-latest'] },
      { provider: 'gemini', models: [...GEMINI_STABLE_FALLBACK_MODELS] },
      { provider: 'openai', models: ['gpt-4.1-mini', 'gpt-4o-mini'] },
      { provider: 'anthropic', models: ['claude-sonnet-4-5', 'claude-haiku-4-5'] },
      { provider: 'deepseek', models: ['deepseek-chat'] },
    ];
    const activeByProvList = new Map<AiProviderId, string[]>();
    for (const row of activeVaultRows) {
      const prov = String(row.provider || '').toLowerCase() as AiProviderId;
      if (!VALID_PROVIDERS.has(prov)) continue;
      const dec = cryptoService.decrypt(row.encrypted_key);
      if (!dec) continue;
      const list = activeByProvList.get(prov) || [];
      if (!list.includes(dec)) list.push(dec);
      activeByProvList.set(prov, list);
    }
    for (const entry of crossProviderDefaults) {
      const keysForProv = activeByProvList.get(entry.provider) || [];
      for (const apiKey of keysForProv) {
        const keySuffix = apiKey.slice(-8);
        for (const altModel of entry.models) {
          const pairKey = `${entry.provider}:${keySuffix}:${altModel}`;
          if (triedPairs.has(pairKey)) continue;
          if (this.isRouteInCooldown(this.cooldownKey(input.tenantId, entry.provider, altModel, null, keySuffix))) {
            continue;
          }
          const altCand: ResolvedCandidate = {
            id: null,
            priorityOrder: 99,
            provider: entry.provider,
            modelId: altModel,
            tier: inferTierForModel(entry.provider, altModel),
            modalityScope: 'all',
            customBaseUrl: getProviderInfo(entry.provider)?.defaultBaseUrl || null,
            apiKey,
            keySource: 'tenant_byok',
          };
          if (!this.routeMatchesModality(altCand, requiredModality)) continue;
          triedPairs.add(pairKey);
          emergencyFallbacks.push(altCand);
        }
      }
    }

    for (const fallbackCand of emergencyFallbacks.slice(0, 8)) {
      const started = Date.now();
      try {
        const res =
          fallbackCand.provider === 'gemini'
            ? await this.executeGeminiCandidate(fallbackCand, input)
            : fallbackCand.provider === 'anthropic'
            ? await this.executeAnthropicCandidate(fallbackCand, input)
            : await this.executeOpenAiCompatibleCandidate(fallbackCand, input);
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
    timeoutMs?: number;
  }): Promise<{
    ok: boolean;
    latencyMs: number;
    reply?: string;
    error?: string;
    finishReason?: string;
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
    const probeTimeoutMs = Math.max(4000, Math.min(15_000, Number(params.timeoutMs || 8500)));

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
        maxOutputTokens: 256,
        fastProbe: true,
        timeoutMs: probeTimeoutMs,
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
          finishReason: out.finishReason,
          error: `Modelo "${cand.modelId}" respondeu sem texto (finishReason=${out.finishReason || 'UNKNOWN'}). Troque por um modelo de chat ativo.`,
        };
      }
      return {
        ok: true,
        latencyMs: Math.max(1, Date.now() - started),
        reply: out.text,
        finishReason: out.finishReason,
      };
    } catch (err: any) {
      const transient = isTransientCapacityError(err);
      const lowerMsg = String(err?.message || '').toLowerCase();
      const notFound =
        lowerMsg.includes('404') ||
        lowerMsg.includes('not found') ||
        lowerMsg.includes('no longer available');

      // Se o modelo Gemini solicitado estiver em pico temporario (503/429) ou descontinuado (404),
      // consulta ao vivo /v1beta/models para esta chave e testa 4 modelos ativos EM PARALELO (<6s)!
      if (cand.provider === 'gemini' && (transient || notFound) && !isAuthOrInvalidKeyError(err)) {
        const liveList = await this.fetchLiveGeminiChatModels(keyInfo.apiKey, true).catch(() => [
          ...GEMINI_STABLE_FALLBACK_MODELS,
        ]);
        const altModels = Array.from(new Set([...liveList, ...GEMINI_STABLE_FALLBACK_MODELS]))
          .filter((m) => m !== cand.modelId)
          .slice(0, 4);

        const settled = await Promise.allSettled(
          altModels.map(async (altModel) => {
            const altOut = await this.executeGeminiCandidate(
              { ...cand, modelId: altModel },
              {
                tenantId: params.tenantId,
                prompt: 'Responda apenas OK.',
                temperature: 0,
                maxOutputTokens: 256,
                fastProbe: true,
                timeoutMs: 6000,
              }
            );
            return { altModel, text: altOut.text, finishReason: altOut.finishReason };
          })
        );

        for (const s of settled) {
          if (s.status === 'fulfilled' && s.value.text) {
            return {
              ok: true,
              latencyMs: Math.max(1, Date.now() - started),
              fallbackModelUsed: s.value.altModel,
              finishReason: s.value.finishReason,
              degradedWarning: true,
              reply: `Chave válida! "${cand.modelId}" ${
                notFound ? 'foi descontinuado (404)' : 'está em pico temporário (503/429)'
              } — modelo ativo "${s.value.altModel}" respondeu "${s.value.text}"! Recomendado trocar esta rota para "${s.value.altModel}".`,
            };
          }
        }
        for (const s of settled) {
          if (s.status === 'rejected' && isAuthOrInvalidKeyError(s.reason)) {
            return {
              ok: false,
              latencyMs: Math.max(1, Date.now() - started),
              error: formatFriendlyAiError(s.reason, provider, cand.modelId),
            };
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
   * Auto-Reparo Inteligente PARALELO de Rotas Multi-IA (<4s):
   * Remove modelos quebrados (-tts, 404 descontinuados, imagem), descobre os modelos vivos
   * de TODOS os provedores com chave ativa no cofre, valida saúde em paralelo (thinking-safe)
   * e monta uma fila P1..PN pronta para uso imediato.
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

    // 1. Verifica chave Gemini (BYOK / Cofre) e testa até 6 candidatos EM PARALELO (<6s)
    const geminiKey = await this.resolveApiKeyForRoute(tenantId, 'gemini', null);
    const geminiProbes: Promise<Array<{ modelId: string; ok: boolean; latencyMs: number }>> = geminiKey.apiKey
      ? (async () => {
          const liveModels = await this.fetchLiveGeminiChatModels(geminiKey.apiKey!, true);
          const candidatesToPick = Array.from(new Set([...liveModels, ...GEMINI_STABLE_FALLBACK_MODELS]))
            .filter((m) => !classifyNonChatModel('gemini', m).isNonChat && !isDeprecatedGeminiModel(m))
            .slice(0, 6);

          const results = await Promise.all(
            candidatesToPick.map(async (modelId) => {
              const t0 = Date.now();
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
                    apiKey: geminiKey.apiKey!,
                    keySource: geminiKey.keySource,
                  },
                  {
                    tenantId,
                    prompt: 'Responda apenas OK.',
                    temperature: 0,
                    maxOutputTokens: 256,
                    fastProbe: true,
                    timeoutMs: 6500,
                  }
                );
                return { modelId, ok: Boolean(out.text), latencyMs: Date.now() - t0 };
              } catch {
                return { modelId, ok: false, latencyMs: Date.now() - t0 };
              }
            })
          );
          return results;
        })()
      : Promise.resolve([]);

    // 2. Em paralelo, verifica e testa outros provedores ativos no Cofre (Groq, OpenRouter, Mistral, OpenAI, Anthropic, DeepSeek)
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
        models: [
          { modelId: 'gpt-4.1-mini', scope: 'all' },
          { modelId: 'gpt-4o-mini', scope: 'all' },
        ],
      },
      {
        provider: 'anthropic',
        models: [
          { modelId: 'claude-sonnet-4-5', scope: 'all' },
          { modelId: 'claude-haiku-4-5', scope: 'all' },
        ],
      },
      {
        provider: 'deepseek',
        models: [{ modelId: 'deepseek-chat', scope: 'all' }],
      },
    ];

    const otherProbes = Promise.all(
      providerDefaults.map(async (group) => {
        const keyInfo = await this.resolveApiKeyForRoute(tenantId, group.provider, null);
        if (!keyInfo.apiKey) return null;
        const primaryChat = group.models.find((m) => m.scope !== 'audio');
        let primaryOk = false;
        let latencyMs = 9999;
        if (primaryChat) {
          const t0 = Date.now();
          try {
            const cand: ResolvedCandidate = {
              id: null,
              priorityOrder: 1,
              provider: group.provider,
              modelId: primaryChat.modelId,
              tier: inferTierForModel(group.provider, primaryChat.modelId),
              modalityScope: 'all',
              customBaseUrl: getProviderInfo(group.provider)?.defaultBaseUrl || null,
              apiKey: keyInfo.apiKey,
              keySource: keyInfo.keySource,
            };
            const probeInput: AiExecutionInput = {
              tenantId,
              prompt: 'Responda apenas OK.',
              temperature: 0,
              maxOutputTokens: 256,
              fastProbe: true,
              timeoutMs: 6500,
            };
            const out =
              group.provider === 'anthropic'
                ? await this.executeAnthropicCandidate(cand, probeInput)
                : await this.executeOpenAiCompatibleCandidate(cand, probeInput);
            primaryOk = Boolean(out.text);
            latencyMs = Date.now() - t0;
          } catch {
            primaryOk = false;
          }
        }
        return { group, primaryOk, latencyMs };
      })
    );

    const [geminiResults, otherResults] = await Promise.all([geminiProbes, otherProbes]);

    // Ordena modelos Gemini: saudáveis primeiro (menor latência), depois reservas
    const healthyGemini = geminiResults
      .filter((r) => r.ok)
      .sort((a, b) => a.latencyMs - b.latencyMs);
    const fallbackGemini = geminiResults.filter((r) => !r.ok);

    // Coloca primeiro os provedores saudáveis (Gemini + outros com primaryOk), ordenados por free tier primeiro
    for (const g of healthyGemini.slice(0, 3)) {
      verifiedWorking.push(`gemini/${g.modelId}`);
      pushUnique({
        provider: 'gemini',
        credentialId: null,
        modelId: g.modelId,
        tier: inferTierForModel('gemini', g.modelId),
        modalityScope: 'all',
        customBaseUrl: null,
        isEnabled: true,
      });
    }

    const activeOthers = otherResults.filter((x): x is NonNullable<typeof x> => Boolean(x));
    for (const item of activeOthers.filter((x) => x.primaryOk)) {
      const firstChat = item.group.models.find((m) => m.scope !== 'audio');
      if (firstChat) verifiedWorking.push(`${item.group.provider}/${firstChat.modelId}`);
      for (const m of item.group.models) {
        pushUnique({
          provider: item.group.provider,
          credentialId: null,
          modelId: m.modelId,
          tier: inferTierForModel(item.group.provider, m.modelId),
          modalityScope: m.scope,
          customBaseUrl: null,
          isEnabled: true,
        });
      }
    }

    // Completa com backups Gemini caso poucos tenham respondido no pico
    for (const g of [...healthyGemini.slice(3), ...fallbackGemini].slice(0, Math.max(0, 4 - healthyGemini.length))) {
      pushUnique({
        provider: 'gemini',
        credentialId: null,
        modelId: g.modelId,
        tier: inferTierForModel('gemini', g.modelId),
        modalityScope: 'all',
        customBaseUrl: null,
        isEnabled: true,
      });
    }

    // Adiciona demais provedores presentes no cofre como backup final
    for (const item of activeOthers.filter((x) => !x.primaryOk)) {
      for (const m of item.group.models) {
        pushUnique({
          provider: item.group.provider,
          credentialId: null,
          modelId: m.modelId,
          tier: inferTierForModel(item.group.provider, m.modelId),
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

  /**
   * Raio-X Completo de IA (Diagnóstico em paralelo <7s):
   * Inspeciona Kill Switch Global, cada chave do Cofre, cada rota P1..PN e prontidão dos grupos.
   */
  public async runFullDiagnostics(tenantId: string): Promise<AiDiagnosticsReport> {
    const [killState, credRows, routes, groupRows, legacyGemini] = await Promise.all([
      botSafetyGuardService.getKillSwitchState(tenantId, true).catch(() => ({
        active: false,
        activatedAt: null,
        activatedBy: null,
        reason: null,
        channel: null,
      })),
      aiRepository.listActiveCredentials(tenantId).catch(() => []),
      this.listRoutes(tenantId).catch(() => []),
      aiRepository.listGroupAiSummary(tenantId).catch(() => []),
      tenantService.resolveGeminiKey(tenantId).catch(() => ({ apiKey: null, source: 'none' as const, error: undefined })),
    ]);

    // 1. Valida cada chave do cofre em paralelo
    const vaultChecks = await Promise.all(
      credRows.map(async (row) => {
        const provider = (String(row.provider || 'gemini').toLowerCase() as AiProviderId);
        const decrypted = cryptoService.decrypt(row.encrypted_key);
        if (!decrypted) {
          return {
            id: row.id,
            provider,
            label: row.label || provider.toUpperCase(),
            keyPreview: row.key_preview || '••••',
            decryptedOk: false,
            liveCheckOk: false,
            modelsCount: 0,
            error: 'Falha ao descriptografar chave (verifique ENCRYPTION_KEY).',
          };
        }
        const baseUrl = getProviderInfo(provider)?.defaultBaseUrl || null;
        const check = await this.validateKeyViaModelsEndpoint({
          provider,
          apiKey: decrypted,
          baseUrl,
        });
        return {
          id: row.id,
          provider,
          label: row.label || provider.toUpperCase(),
          keyPreview: row.key_preview || cryptoService.maskKey(decrypted),
          decryptedOk: true,
          liveCheckOk: check.valid,
          modelsCount: check.modelsCount,
          error: check.valid
            ? undefined
            : check.statusCode
            ? `API ${provider.toUpperCase()} retornou HTTP ${check.statusCode}.`
            : `Não foi possível validar chave na API ${provider.toUpperCase()}.`,
        };
      })
    );

    // Se existe chave Gemini na coluna legada/global e não listada no cofre
    if (legacyGemini.apiKey && !vaultChecks.some((v) => v.provider === 'gemini')) {
      const check = await this.validateKeyViaModelsEndpoint({
        provider: 'gemini',
        apiKey: legacyGemini.apiKey,
        baseUrl: getProviderInfo('gemini')?.defaultBaseUrl || null,
      });
      vaultChecks.unshift({
        id: 'legacy-gemini',
        provider: 'gemini',
        label: legacyGemini.source === 'platform_global' ? 'Chave Global da Plataforma' : 'Chave Principal Gemini',
        keyPreview: cryptoService.maskKey(legacyGemini.apiKey),
        decryptedOk: true,
        liveCheckOk: check.valid,
        modelsCount: check.modelsCount,
        error: check.valid ? undefined : `Chave Gemini retornou HTTP ${check.statusCode || 'erro'}.`,
      });
    }

    // 2. Testa TODAS as rotas configuradas em paralelo (ou a rota padrão Gemini se lista estiver vazia)
    const routeChecks = await Promise.all(
      routes.map(async (r) => {
        if (!r.isEnabled) {
          return {
            id: r.id,
            priorityOrder: r.priorityOrder,
            provider: r.provider,
            modelId: r.modelId,
            isEnabled: false,
            ok: false,
            latencyMs: 0,
            error: 'Rota pausada manualmente.',
          };
        }
        const ping = await this.testRoute({
          tenantId,
          provider: r.provider,
          modelId: r.modelId,
          credentialId: r.credentialId,
          customBaseUrl: r.customBaseUrl,
          timeoutMs: 6500,
        });
        return {
          id: r.id,
          priorityOrder: r.priorityOrder,
          provider: r.provider,
          modelId: r.modelId,
          isEnabled: true,
          ok: ping.ok,
          degradedWarning: ping.degradedWarning,
          latencyMs: ping.latencyMs,
          reply: ping.reply,
          error: ping.error,
          finishReason: ping.finishReason,
          fallbackModelUsed: ping.fallbackModelUsed,
        };
      })
    );

    // 3. Prontidão dos grupos no WhatsApp
    let botEnabledCount = 0;
    let aiEnabledCount = 0;
    const byTriggerMode: Record<string, number> = {};
    for (const g of groupRows) {
      let raw: any = {};
      try {
        raw = g.config_json ? JSON.parse(g.config_json) : {};
      } catch {}
      const cfg = mergeGroupConfig(raw);
      if (cfg.botEnabled) botEnabledCount++;
      if (cfg.botEnabled && cfg.aiEnabled) {
        aiEnabledCount++;
        const mode = cfg.aiTriggerMode || 'mention_or_reply';
        byTriggerMode[mode] = (byTriggerMode[mode] || 0) + 1;
      }
    }

    const healthyRoutesCount = routeChecks.filter((r) => r.isEnabled && r.ok).length;
    const blockers: string[] = [];

    if (killState.active) {
      blockers.push(
        `BOTÃO DE PÂNICO GLOBAL ATIVO (${killState.reason || 'pausa de emergência'}): todas as respostas da IA no WhatsApp estão bloqueadas até você clicar em "Retomar Bot Agora".`
      );
    }
    if (vaultChecks.length === 0) {
      blockers.push('Nenhuma chave de API ativa encontrada no Cofre. Adicione sua chave Google Gemini, Groq ou OpenRouter.');
    } else if (!vaultChecks.some((v) => v.liveCheckOk)) {
      blockers.push('Nenhuma chave no Cofre passou na verificação ao vivo (/models). Verifique se a chave é válida.');
    }
    if (routes.length > 0 && healthyRoutesCount === 0) {
      blockers.push(
        'Nenhuma rota P1..PN da sua fila respondeu com sucesso. Clique em "Auto-Corrigir Fila (Modelos Ativos)" para trocar por modelos ativos.'
      );
    }
    if (groupRows.length > 0 && aiEnabledCount === 0) {
      blockers.push(
        `Nenhum dos ${groupRows.length} grupo(s) sincronizados está com a IA ligada (aiEnabled=true). Ative a IA no grupo em "04 · Comunidades & Grupos" ou envie "!ia ligar" no grupo.`
      );
    }

    const summary =
      blockers.length === 0
        ? `Tudo saudável! ${healthyRoutesCount || vaultChecks.filter((v) => v.liveCheckOk).length} rota(s)/chave(s) respondendo ao vivo e ${aiEnabledCount} grupo(s) prontos para IA.`
        : `Encontrados ${blockers.length} bloqueio(s) impedindo a IA de operar normalmente.`;

    return {
      checkedAt: new Date().toISOString(),
      killSwitchActive: Boolean(killState.active),
      killSwitchReason: killState.reason || null,
      vaultKeys: vaultChecks,
      routes: routeChecks,
      groups: {
        totalGroups: groupRows.length,
        botEnabledCount,
        aiEnabledCount,
        byTriggerMode,
      },
      healthyRoutesCount,
      blockers,
      summary,
    };
  }

  /**
   * Panorama ao vivo de Cotas & Rate Limits (0 tokens gastos!):
   * Informa quais rotas estão saudáveis, em cooldown RPM (1 min) ou com RPD diário esgotado (reset 00:00 PT),
   * conta chaves por provedor e dá recomendações práticas baseadas em aistudio.google.com/docs/rate-limits.
   */
  public async getQuotaHealthSnapshot(tenantId: string): Promise<{
    checkedAt: string;
    nextDailyResetUtc: string;
    nextDailyResetBrt: string;
    secondsUntilDailyReset: number;
    vaultByProvider: Record<string, number>;
    routes: Array<{
      id: string;
      priorityOrder: number;
      provider: AiProviderId;
      modelId: string;
      isEnabled: boolean;
      highQuotaFree: boolean;
      status: 'healthy' | 'rpd_exhausted' | 'rpm_limit' | 'overloaded_503' | 'cooldown' | 'disabled';
      cooldownUntil: string | null;
      lastError: string | null;
      totalRequests: number;
      totalFailures: number;
    }>;
    activeCooldowns: Array<{
      provider: AiProviderId;
      modelId: string;
      kind: string;
      untilIso: string;
      quotaLimit?: number;
      reason: string;
    }>;
    recommendations: string[];
  }> {
    const [routes, creds] = await Promise.all([
      this.listRoutes(tenantId).catch(() => []),
      aiRepository.listActiveCredentials(tenantId).catch(() => []),
    ]);

    const vaultByProvider: Record<string, number> = {};
    for (const c of creds) {
      const p = String(c.provider || 'gemini').toLowerCase();
      vaultByProvider[p] = (vaultByProvider[p] || 0) + 1;
    }

    const nowMs = Date.now();
    const secReset = secondsUntilPacificMidnight();
    const nextResetDate = new Date(nowMs + secReset * 1000);
    const nextDailyResetBrt = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(nextResetDate);

    const routeStates = routes.map((r) => {
      if (!r.isEnabled) {
        return {
          id: r.id,
          priorityOrder: r.priorityOrder,
          provider: r.provider,
          modelId: r.modelId,
          isEnabled: false,
          highQuotaFree: isHighQuotaFreeModel(r.provider, r.modelId),
          status: 'disabled' as const,
          cooldownUntil: null,
          lastError: r.lastError,
          totalRequests: r.totalRequests,
          totalFailures: r.totalFailures,
        };
      }
      const memMeta = this.memoryCooldownMeta.get(`route:${r.id}`);
      const dbUntilMs = r.cooldownUntil ? new Date(r.cooldownUntil).getTime() : 0;
      const errLower = String(r.lastError || '').toLowerCase();
      let status: 'healthy' | 'rpd_exhausted' | 'rpm_limit' | 'overloaded_503' | 'cooldown' = 'healthy';
      let cooldownUntil = r.cooldownUntil;

      if (memMeta && memMeta.until > nowMs) {
        cooldownUntil = new Date(memMeta.until).toISOString();
        status =
          memMeta.kind === 'rpd_exhausted'
            ? 'rpd_exhausted'
            : memMeta.kind === 'rpm_limit'
              ? 'rpm_limit'
              : memMeta.kind === 'overloaded_503'
                ? 'overloaded_503'
                : 'cooldown';
      } else if (dbUntilMs > nowMs) {
        status =
          errLower.includes('rpd') || errLower.includes('perday') || errLower.includes('requests per day')
            ? 'rpd_exhausted'
            : errLower.includes('429') || errLower.includes('rpm')
              ? 'rpm_limit'
              : errLower.includes('503')
                ? 'overloaded_503'
                : 'cooldown';
      }

      return {
        id: r.id,
        priorityOrder: r.priorityOrder,
        provider: r.provider,
        modelId: r.modelId,
        isEnabled: true,
        highQuotaFree: isHighQuotaFreeModel(r.provider, r.modelId),
        status,
        cooldownUntil: status === 'healthy' ? null : cooldownUntil,
        lastError: r.lastError,
        totalRequests: r.totalRequests,
        totalFailures: r.totalFailures,
      };
    });

    const activeCooldowns = Array.from(this.memoryCooldownMeta.values())
      .filter((m) => m.tenantId === tenantId && m.until > nowMs)
      .map((m) => ({
        provider: m.provider,
        modelId: m.modelId,
        kind: m.kind,
        untilIso: new Date(m.until).toISOString(),
        quotaLimit: m.quotaLimit,
        reason: m.reason,
      }));

    const recommendations: string[] = [];
    const hasRpdExhausted = routeStates.some((r) => r.status === 'rpd_exhausted');
    const hasHighQuotaBackup = routeStates.some((r) => r.isEnabled && r.highQuotaFree);
    const hasAlternativeFreeProvider = Boolean(vaultByProvider.groq || vaultByProvider.openrouter || vaultByProvider.mistral);

    if (hasRpdExhausted) {
      recommendations.push(
        `Um ou mais modelos atingiram a cota diária Free Tier (reset às ${nextDailyResetBrt} BRT / 00h PT). O roteador pausou automaticamente essas rotas até o reset para evitar tempestades de erro 429.`
      );
    }
    if (!hasHighQuotaBackup) {
      recommendations.push(
        'Adicione "gemini-3.5-flash-lite", "gemma-4-31b-it" ou "gemma-4-26b-a4b-it" na sua fila P1..PN (ou clique em Auto-Corrigir Fila) — eles têm cota diária gratuita muito maior na mesma chave Gemini.'
      );
    }
    if (!hasAlternativeFreeProvider) {
      recommendations.push(
        'Cadastre uma chave gratuita da Groq (console.groq.com) ou OpenRouter (:free) no Cofre como backup automático anti-429 com 0 custo.'
      );
    }
    recommendations.push(
      'Regra oficial do Google AI Studio: limites (RPM/RPD) são por Projeto GCP, não por chave API. Use projetos GCP distintos (gerenciáveis pelo MCP Google AI Studio) ou ative Billing Tier 1 para multiplicar sua cota.'
    );

    return {
      checkedAt: new Date().toISOString(),
      nextDailyResetUtc: nextResetDate.toISOString(),
      nextDailyResetBrt,
      secondsUntilDailyReset: secReset,
      vaultByProvider,
      routes: routeStates,
      activeCooldowns,
      recommendations,
    };
  }
}

export const aiRouterService = new AiRouterService();
export { AI_PROVIDER_CATALOG, CURATED_AI_MODELS };
