import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI } from '@google/genai';
import OpenAI, { toFile } from 'openai';
import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../../BD/connection.js';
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
    const rows = await query<any>(
      `SELECT r.*, c.label AS credential_label, c.key_preview AS credential_key_preview
       FROM tenant_ai_routes r
       LEFT JOIN tenant_api_credentials c ON c.id = r.credential_id AND c.tenant_id = r.tenant_id
       WHERE r.tenant_id = ?
       ORDER BY r.priority_order ASC, r.created_at ASC`,
      [tenantId]
    ).catch(() => []);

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
        const credRows = await query<any>(
          `SELECT id FROM tenant_api_credentials WHERE id = ? AND tenant_id = ? LIMIT 1`,
          [String(item.credentialId), tenantId]
        ).catch(() => []);
        if (credRows.length > 0) {
          verifiedCredId = credRows[0].id;
        }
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

    await exec(`DELETE FROM tenant_ai_routes WHERE tenant_id = ?`, [tenantId]);
    for (const r of normalized) {
      await exec(
        `INSERT INTO tenant_ai_routes (
          id, tenant_id, priority_order, provider, credential_id, model_id,
          tier, modality_scope, custom_base_url, is_enabled
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          r.id,
          tenantId,
          r.priorityOrder,
          r.provider,
          r.credentialId,
          r.modelId,
          r.tier,
          r.modalityScope,
          r.customBaseUrl,
          r.isEnabled ? 1 : 0,
        ]
      );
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
      const rows = await query<any>(
        `SELECT encrypted_key FROM tenant_api_credentials WHERE id = ? AND tenant_id = ? AND is_active = TRUE LIMIT 1`,
        [credentialId, tenantId]
      ).catch(() => []);
      if (rows.length && rows[0].encrypted_key) {
        const dec = cryptoService.decrypt(rows[0].encrypted_key);
        if (dec) return { apiKey: dec, keySource: 'tenant_byok' };
      }
    }

    const byProvider = await query<any>(
      `SELECT encrypted_key FROM tenant_api_credentials
       WHERE tenant_id = ? AND provider = ? AND is_active = TRUE
       ORDER BY updated_at DESC LIMIT 1`,
      [tenantId, provider]
    ).catch(() => []);
    if (byProvider.length && byProvider[0].encrypted_key) {
      const dec = cryptoService.decrypt(byProvider[0].encrypted_key);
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
    const dbRoutes = await query<any>(
      `SELECT * FROM tenant_ai_routes
       WHERE tenant_id = ? AND is_enabled = TRUE
       ORDER BY priority_order ASC, created_at ASC`,
      [tenantId]
    ).catch(() => []);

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
        const defaultGeminiModels = ['gemini-3-flash-preview', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'];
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
    await exec(
      `UPDATE tenant_ai_routes SET cooldown_until = NULL, last_error = NULL, last_latency_ms = ? WHERE id = ?`,
      [Math.max(1, Math.round(latencyMs)), routeId]
    ).catch(() => {});
  }

  private async markRouteFailure(
    tenantId: string,
    cand: ResolvedCandidate,
    err: unknown
  ): Promise<void> {
    const msg = String((err as any)?.message || err || 'Erro na chamada de IA').slice(0, 480);
    const lower = msg.toLowerCase();
    const isNotFound = lower.includes('404') || lower.includes('not found') || lower.includes('does not exist');
    const isAuth = lower.includes('401') || lower.includes('403') || lower.includes('invalid api key');
    const cooldownSec = isNotFound ? 600 : isAuth ? 900 : 180;

    const memKey = this.cooldownKey(tenantId, cand.provider, cand.modelId, cand.id);
    this.memoryCooldown.set(memKey, Date.now() + cooldownSec * 1000);

    if (cand.id) {
      await exec(
        `UPDATE tenant_ai_routes
         SET cooldown_until = DATE_ADD(NOW(), INTERVAL ? SECOND),
             last_error = ?
         WHERE id = ?`,
        [cooldownSec, msg, cand.id]
      ).catch(() => {});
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
    for (const cand of candidates) {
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

    const dbRoutes = await query<any>(
      `SELECT * FROM tenant_ai_routes
       WHERE tenant_id = ? AND is_enabled = TRUE
         AND (tier = 'free' OR provider = 'groq')
         AND (modality_scope = 'audio' OR LOWER(model_id) LIKE '%whisper%')
       ORDER BY priority_order ASC`,
      [params.tenantId]
    ).catch(() => []);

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

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const discovered: AiCatalogModel[] = [];

      if (provider === 'gemini') {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
          { signal: controller.signal }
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
        const res = await fetch(`https://api.anthropic.com/v1/models`, {
          headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
          signal: controller.signal,
        });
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
        const res = await fetch(`${baseUrl}/models`, {
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: controller.signal,
        });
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
    } finally {
      clearTimeout(timer);
    }

    return { models: catalogOnly, liveCount: 0, source: 'catalog_fallback' };
  }

  public async testRoute(params: {
    tenantId: string;
    provider: AiProviderId;
    modelId: string;
    credentialId?: string | null;
    customBaseUrl?: string | null;
  }): Promise<{ ok: boolean; latencyMs: number; reply?: string; error?: string }> {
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
        const disc = await this.discoverProviderModels({
          tenantId: params.tenantId,
          provider,
          credentialId: params.credentialId,
          apiKey: keyInfo.apiKey,
          customBaseUrl: baseUrl,
        });
        return {
          ok: disc.source === 'live_api',
          latencyMs: Math.max(1, Date.now() - started),
          reply: disc.source === 'live_api' ? 'Chave STT validada com sucesso.' : 'Catálogo validado localmente.',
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
      return {
        ok: false,
        latencyMs: Math.max(1, Date.now() - started),
        error: err?.message || 'Falha ao conectar com provedor.',
      };
    }
  }
}

export const aiRouterService = new AiRouterService();
export { AI_PROVIDER_CATALOG, CURATED_AI_MODELS };
