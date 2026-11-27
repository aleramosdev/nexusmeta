import { useCallback, useEffect, useState } from 'react';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { apiFetch } from '@/services/api';

interface QuotaHealthSnapshot {
  checkedAt: string;
  nextDailyResetBrt: string;
  secondsUntilDailyReset: number;
  vaultByProvider: Record<string, number>;
  routes: Array<{
    id: string;
    priorityOrder: number;
    provider: string;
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
    provider: string;
    modelId: string;
    kind: string;
    untilIso: string;
    quotaLimit?: number;
    reason: string;
  }>;
  recommendations: string[];
}

export function AiQuotaHealthCard() {
  const [quota, setQuota] = useState<QuotaHealthSnapshot | null>(null);
  const [loading, setLoading] = useState(false);

  const loadQuota = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ quota: QuotaHealthSnapshot }>('/api/ai/quota-health');
      if (res?.quota) setQuota(res.quota);
    } catch {
      // silencioso
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQuota();
  }, [loadQuota]);

  const statusMeta = (status: QuotaHealthSnapshot['routes'][number]['status']) => {
    switch (status) {
      case 'healthy':
        return { label: 'Saudável', cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30' };
      case 'rpd_exhausted':
        return { label: 'Cota Diária Esgotada (RPD)', cls: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/35' };
      case 'rpm_limit':
        return { label: 'Cooldown RPM (1 min)', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35' };
      case 'overloaded_503':
        return { label: 'Pico 503 Temporário', cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35' };
      case 'disabled':
        return { label: 'Pausada', cls: 'bg-zinc-500/15 text-[var(--muted)] border-[var(--border)]' };
      default:
        return { label: 'Cooldown', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35' };
    }
  };

  return (
    <AnimatedCard className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-sm font-bold text-[var(--foreground)]">
            <AnimatedIconsax name="shieldTick" size={18} className="text-[var(--accent)]" />
            <span>Saúde de Cotas &amp; Proteção Anti-Rate Limit (429 RPM/RPD)</span>
          </div>
          <p className="text-xs text-[var(--muted)]">
            Monitoramento com 0 tokens: pausa rotas RPD esgotadas até o reset oficial (00h PT) e direciona tarefas leves para modelos de alta cota.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="https://aistudio.google.com/rate-limit"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] text-xs font-semibold text-[var(--foreground)] hover:border-[var(--accent)] transition-colors"
          >
            <AnimatedIconsax name="link" size={14} />
            <span>Ver Cotas no AI Studio</span>
          </a>
          <RippleButton type="button" size="sm" variant="secondary" disabled={loading} onClick={() => void loadQuota()}>
            <AnimatedIconsax name="refresh" size={14} />
            <span>{loading ? 'Atualizando...' : 'Atualizar'}</span>
          </RippleButton>
        </div>
      </div>

      {quota && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)]">
              <div className="text-[11px] text-[var(--muted)]">Próximo Reset Diário Gemini (00h PT)</div>
              <div className="text-sm font-bold text-[var(--foreground)] mt-0.5">{quota.nextDailyResetBrt} BRT</div>
            </div>
            <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)]">
              <div className="text-[11px] text-[var(--muted)]">Rotas Saudáveis / Total</div>
              <div className="text-sm font-bold text-emerald-500 dark:text-emerald-300 mt-0.5">
                {quota.routes.filter((r) => r.status === 'healthy').length} / {quota.routes.filter((r) => r.isEnabled).length} ativas
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)]">
              <div className="text-[11px] text-[var(--muted)]">Chaves no Cofre (Multi-Provedor)</div>
              <div className="text-sm font-bold text-[var(--foreground)] mt-0.5 truncate">
                {Object.entries(quota.vaultByProvider)
                  .map(([p, n]) => `${p.toUpperCase()}: ${n}`)
                  .join(' • ') || 'Nenhuma chave ativa'}
              </div>
            </div>
          </div>

          {quota.routes.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
              {quota.routes.map((r) => {
                const st = statusMeta(r.status);
                return (
                  <div
                    key={r.id}
                    className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[var(--foreground)] truncate flex items-center gap-1.5">
                        <span>
                          P{r.priorityOrder} · {r.provider}/{r.modelId}
                        </span>
                        {r.highQuotaFree && (
                          <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 whitespace-nowrap">
                            Alta Cota
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[var(--muted)] mt-0.5">
                        {r.totalRequests} reqs • {r.totalFailures} falhas
                        {r.cooldownUntil
                          ? ` • volta ${new Date(r.cooldownUntil).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
                          : ''}
                      </div>
                    </div>
                    <span className={`px-2 py-1 rounded-lg border text-[10px] font-bold whitespace-nowrap ${st.cls}`}>
                      {st.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {quota.recommendations.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1.5 text-xs">
              <div className="font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                <AnimatedIconsax name="warning" size={14} />
                <span>Como evitar Limite de Taxa (429) no Google AI Studio</span>
              </div>
              <ul className="space-y-1 text-[var(--foreground)]/90 list-disc pl-4">
                {quota.recommendations.map((rec, i) => (
                  <li key={i}>{rec}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </AnimatedCard>
  );
}
