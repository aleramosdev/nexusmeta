import { v4 as uuidv4 } from 'uuid';
import { aiRepository } from '../../repositories/aiRepository.js';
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
      await aiRepository.insertUsageEvent({
        id: uuidv4(),
        tenantId: params.tenantId,
        feature: params.feature,
        provider: params.provider ? params.provider.slice(0, 40) : null,
        routeId: params.routeId || null,
        modelUsed: params.modelUsed.slice(0, 160),
        keySource: params.keySource,
        groupJid: params.groupJid || null,
        promptChars: Math.max(0, Math.round(params.promptChars)),
        replyChars: Math.max(0, Math.round(params.replyChars)),
        estimatedTokens: est.totalTokens,
        estimatedCostUsd: est.costUsd,
        savedByCache: 0,
        tokensSavedEstimate: 0,
      });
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
      await aiRepository.insertUsageEvent({
        id: uuidv4(),
        tenantId: params.tenantId,
        feature: params.feature,
        provider: (params.provider || 'zero_token_fastpath').slice(0, 40),
        routeId: null,
        modelUsed: (params.modelUsed || 'local-0-token').slice(0, 160),
        keySource: 'tenant_byok',
        groupJid: params.groupJid || null,
        promptChars: 0,
        replyChars: 0,
        estimatedTokens: 0,
        estimatedCostUsd: 0,
        savedByCache: 1,
        tokensSavedEstimate: saved,
      });
    } catch {
      // Silencioso para nunca impactar o fluxo principal
    }
  }

  public async getTenantBreakdown(tenantId: string, periodDays = 30): Promise<AiUsageBreakdown> {
    const safeDays = Math.max(1, Math.min(90, Math.round(periodDays)));
    const rows = await aiRepository.listUsageEventsSince(tenantId, safeDays).catch(() => []);

    const featureMap = new Map<string, { calls: number; tokens: number; costUsd: number; savedCalls: number; savedTokens: number }>();
    const modelMap = new Map<string, { calls: number; tokens: number; costUsd: number }>();
    const dailyMap = new Map<string, { calls: number; tokens: number }>();
    const cutoffDailyMs = Date.now() - 14 * 86_400_000;

    for (const r of rows) {
      const feature = String(r.feature || 'chat_grupo');
      const model = String(r.model_used || 'gemini-2.5-flash');
      const isSaved = Number(r.saved_by_cache || 0) === 1;
      const tokens = Number(r.estimated_tokens || 0);
      const costUsd = Number(r.estimated_cost_usd || 0);
      const savedTokens = Number(r.tokens_saved_estimate || 0);

      const fEntry = featureMap.get(feature) || { calls: 0, tokens: 0, costUsd: 0, savedCalls: 0, savedTokens: 0 };
      if (isSaved) {
        fEntry.savedCalls += 1;
        fEntry.savedTokens += savedTokens;
      } else {
        fEntry.calls += 1;
        fEntry.tokens += tokens;
        fEntry.costUsd += costUsd;

        const mEntry = modelMap.get(model) || { calls: 0, tokens: 0, costUsd: 0 };
        mEntry.calls += 1;
        mEntry.tokens += tokens;
        mEntry.costUsd += costUsd;
        modelMap.set(model, mEntry);

        const ts = r.created_at ? new Date(r.created_at).getTime() : 0;
        if (ts >= cutoffDailyMs) {
          const dayStr = new Date(ts).toISOString().slice(0, 10);
          const dEntry = dailyMap.get(dayStr) || { calls: 0, tokens: 0 };
          dEntry.calls += 1;
          dEntry.tokens += tokens;
          dailyMap.set(dayStr, dEntry);
        }
      }
      featureMap.set(feature, fEntry);
    }

    const byFeature = Array.from(featureMap.entries())
      .map(([feature, s]) => ({
        feature,
        calls: s.calls,
        estimatedTokens: s.tokens,
        estimatedCostUsd: Number(s.costUsd.toFixed(5)),
      }))
      .sort((a, b) => b.estimatedTokens - a.estimatedTokens);

    const byModel = Array.from(modelMap.entries())
      .map(([model, s]) => ({
        model,
        calls: s.calls,
        estimatedTokens: s.tokens,
        estimatedCostUsd: Number(s.costUsd.toFixed(5)),
      }))
      .sort((a, b) => b.calls - a.calls);

    const totalCalls = byFeature.reduce((acc, f) => acc + f.calls, 0);
    const totalEstimatedTokens = byFeature.reduce((acc, f) => acc + f.estimatedTokens, 0);
    const totalEstimatedCostUsd = Number(byFeature.reduce((acc, f) => acc + f.estimatedCostUsd, 0).toFixed(5));
    const callsSavedTotal = Array.from(featureMap.values()).reduce((acc, r) => acc + r.savedCalls, 0);
    const tokensSavedTotal = Array.from(featureMap.values()).reduce((acc, r) => acc + r.savedTokens, 0);

    return {
      periodDays: safeDays,
      totalCalls,
      totalEstimatedTokens,
      totalEstimatedCostUsd,
      callsSavedTotal,
      tokensSavedTotal,
      byFeature,
      byModel,
      dailySeries: Array.from(dailyMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, s]) => ({ date, calls: s.calls, estimatedTokens: s.tokens })),
    };
  }
}

export const aiUsageService = new AiUsageService();
