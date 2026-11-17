import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../../BD/connection.js';
import type { AiUsageBreakdown } from '../../types/index.js';

export type AiUsageFeature =
  | 'chat_grupo'
  | 'config_advisor'
  | 'moderacao'
  | 'playground'
  | 'conhecimento'
  | 'regras_grupo'
  | 'workflow'
  | 'apresentacao'
  | 'resumo'
  | 'postagem_ia'
  | 'audio_stt';

const MODEL_PRICING_PER_1M: Record<string, { input: number; output: number }> = {
  // Gemini Free Tier / Pay-as-you-go
  'gemini-3-flash-preview': { input: 0.15, output: 0.6 },
  'gemini-3.8-flash': { input: 0.15, output: 0.6 },
  'gemini-3.5-flash-lite': { input: 0.075, output: 0.3 },
  'gemini-2.5-flash': { input: 0.15, output: 0.6 },
  'gemini-2.5-flash-lite': { input: 0.075, output: 0.3 },
  'gemini-2.5-pro': { input: 1.25, output: 5.0 },
  // Groq / OpenRouter Free Tier -> custo zero
  'llama-3.1-8b-instant': { input: 0, output: 0 },
  'llama-3.3-70b-versatile': { input: 0, output: 0 },
  'qwen/qwen3.8-27b': { input: 0, output: 0 },
  'whisper-large-v3-turbo': { input: 0, output: 0 },
  'whisper-large-v3': { input: 0, output: 0 },
  'openrouter/free': { input: 0, output: 0 },
  // OpenAI Pagos
  'gpt-4.1-mini': { input: 0.4, output: 1.6 },
  'gpt-4.1': { input: 2.0, output: 8.0 },
  'gpt-4o': { input: 2.5, output: 10.0 },
  // Anthropic Pagos
  'claude-haiku-5-5': { input: 0.8, output: 4.0 },
  'claude-sonnet-5-5': { input: 3.0, output: 15.0 },
  'claude-opus-5-5': { input: 15.0, output: 75.0 },
  // DeepSeek / Mistral
  'deepseek-flash': { input: 0.14, output: 0.28 },
  'deepseek-v4-pro': { input: 0.27, output: 1.1 },
  'mistral-small-latest': { input: 0.1, output: 0.3 },
  'mistral-large-latest': { input: 2.0, output: 6.0 },
};

export function estimateTokensAndCost(params: {
  modelUsed: string;
  promptChars: number;
  replyChars: number;
  isFreeTier?: boolean;
}): { inputTokens: number; outputTokens: number; totalTokens: number; costUsd: number } {
  const inputTokens = Math.max(1, Math.ceil(Math.max(0, params.promptChars) / 4));
  const outputTokens = Math.max(1, Math.ceil(Math.max(0, params.replyChars) / 4));
  const totalTokens = inputTokens + outputTokens;
  if (params.isFreeTier || params.modelUsed.endsWith(':free')) {
    return { inputTokens, outputTokens, totalTokens, costUsd: 0 };
  }
  const pricing = MODEL_PRICING_PER_1M[params.modelUsed] || { input: 0.15, output: 0.6 };
  const costUsd = Number(
    ((inputTokens / 1_000_000) * pricing.input + (outputTokens / 1_000_000) * pricing.output).toFixed(6)
  );
  return { inputTokens, outputTokens, totalTokens, costUsd };
}

class AiUsageService {
  public async recordEvent(params: {
    tenantId: string;
    feature: AiUsageFeature;
    modelUsed: string;
    provider?: string;
    routeId?: string | null;
    isFreeTier?: boolean;
    keySource: 'tenant_byok' | 'platform_global';
    groupJid?: string | null;
    promptChars: number;
    replyChars: number;
  }): Promise<void> {
    const est = estimateTokensAndCost({
      modelUsed: params.modelUsed,
      promptChars: params.promptChars,
      replyChars: params.replyChars,
      isFreeTier: params.isFreeTier,
    });
    try {
      await exec(
        `INSERT INTO ai_usage_events (
          id, tenant_id, feature, provider, route_id, model_used, key_source, group_jid,
          prompt_chars, reply_chars, estimated_tokens, estimated_cost_usd, saved_by_cache, tokens_saved_estimate
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`,
        [
          uuidv4(),
          params.tenantId,
          params.feature,
          params.provider ? params.provider.slice(0, 40) : null,
          params.routeId || null,
          params.modelUsed.slice(0, 160),
          params.keySource,
          params.groupJid || null,
          Math.max(0, Math.round(params.promptChars)),
          Math.max(0, Math.round(params.replyChars)),
          est.totalTokens,
          est.costUsd,
        ]
      );
    } catch {
      // Telemetria nunca bloqueia fluxo principal ou falha em testes sem banco real
    }
  }

  public async recordSavedEvent(params: {
    tenantId: string;
    feature: AiUsageFeature;
    tokensSavedEstimate: number;
    modelUsed?: string;
    provider?: string;
    groupJid?: string | null;
  }): Promise<void> {
    const saved = Math.max(50, Math.round(params.tokensSavedEstimate || 0));
    try {
      await exec(
        `INSERT INTO ai_usage_events (
          id, tenant_id, feature, provider, model_used, key_source, group_jid,
          prompt_chars, reply_chars, estimated_tokens, estimated_cost_usd, saved_by_cache, tokens_saved_estimate
        ) VALUES (?, ?, ?, ?, ?, 'tenant_byok', ?, 0, 0, 0, 0, 1, ?)`,
        [
          uuidv4(),
          params.tenantId,
          params.feature,
          (params.provider || 'zero_token_fastpath').slice(0, 40),
          (params.modelUsed || 'local-0-token').slice(0, 160),
          params.groupJid || null,
          saved,
        ]
      );
    } catch {
      // Silencioso para nunca impactar o fluxo principal
    }
  }

  public async getTenantBreakdown(tenantId: string, periodDays = 30): Promise<AiUsageBreakdown> {
    const safeDays = Math.max(1, Math.min(90, Math.round(periodDays)));

    const [byFeatureRows, byModelRows, dailyRows] = await Promise.all([
      query<any>(
        `SELECT feature,
                SUM(CASE WHEN saved_by_cache = 0 OR saved_by_cache IS NULL THEN 1 ELSE 0 END) AS calls,
                COALESCE(SUM(CASE WHEN saved_by_cache = 0 OR saved_by_cache IS NULL THEN estimated_tokens ELSE 0 END), 0) AS tokens,
                COALESCE(SUM(CASE WHEN saved_by_cache = 0 OR saved_by_cache IS NULL THEN estimated_cost_usd ELSE 0 END), 0) AS cost_usd,
                COALESCE(SUM(CASE WHEN saved_by_cache = 1 THEN 1 ELSE 0 END), 0) AS saved_calls,
                COALESCE(SUM(tokens_saved_estimate), 0) AS saved_tokens
         FROM ai_usage_events
         WHERE tenant_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
         GROUP BY feature
         ORDER BY tokens DESC`,
        [tenantId, safeDays]
      ).catch(() => []),
      query<any>(
        `SELECT model_used AS model, COUNT(*) AS calls,
                COALESCE(SUM(estimated_tokens), 0) AS tokens,
                COALESCE(SUM(estimated_cost_usd), 0) AS cost_usd
         FROM ai_usage_events
         WHERE tenant_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
           AND (saved_by_cache = 0 OR saved_by_cache IS NULL)
         GROUP BY model_used
         ORDER BY calls DESC`,
        [tenantId, safeDays]
      ).catch(() => []),
      query<any>(
        `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day_date,
                SUM(CASE WHEN saved_by_cache = 0 OR saved_by_cache IS NULL THEN 1 ELSE 0 END) AS calls,
                COALESCE(SUM(estimated_tokens), 0) AS tokens
         FROM ai_usage_events
         WHERE tenant_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 14 DAY)
         GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d')
         ORDER BY day_date ASC`,
        [tenantId]
      ).catch(() => []),
    ]);

    const byFeature = byFeatureRows.map((r: any) => ({
      feature: String(r.feature || 'chat_grupo'),
      calls: Number(r.calls || 0),
      estimatedTokens: Number(r.tokens || 0),
      estimatedCostUsd: Number(Number(r.cost_usd || 0).toFixed(5)),
    }));

    const byModel = byModelRows.map((r: any) => ({
      model: String(r.model || 'gemini-2.5-flash'),
      calls: Number(r.calls || 0),
      estimatedTokens: Number(r.tokens || 0),
      estimatedCostUsd: Number(Number(r.cost_usd || 0).toFixed(5)),
    }));

    const totalCalls = byFeature.reduce((acc, f) => acc + f.calls, 0);
    const totalEstimatedTokens = byFeature.reduce((acc, f) => acc + f.estimatedTokens, 0);
    const totalEstimatedCostUsd = Number(
      byFeature.reduce((acc, f) => acc + f.estimatedCostUsd, 0).toFixed(5)
    );
    const callsSavedTotal = byFeatureRows.reduce((acc: number, r: any) => acc + Number(r.saved_calls || 0), 0);
    const tokensSavedTotal = byFeatureRows.reduce((acc: number, r: any) => acc + Number(r.saved_tokens || 0), 0);

    return {
      periodDays: safeDays,
      totalCalls,
      totalEstimatedTokens,
      totalEstimatedCostUsd,
      callsSavedTotal,
      tokensSavedTotal,
      byFeature,
      byModel,
      dailySeries: dailyRows.map((d: any) => ({
        date: String(d.day_date),
        calls: Number(d.calls || 0),
        estimatedTokens: Number(d.tokens || 0),
      })),
    };
  }
}

export const aiUsageService = new AiUsageService();
