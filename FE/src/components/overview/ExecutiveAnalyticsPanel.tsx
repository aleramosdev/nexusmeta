import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { HeroSurfaceCard } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';

interface ExecutiveDashboardData {
  periodDays: number;
  totals: {
    messages: number;
    joins: number;
    leaves: number;
    netGrowth: number;
    churnRatePct: number;
    moderationActions: number;
    commandsExecuted: number;
    aiReplies: number;
    trackedClicks: number;
    trackedUniqueClicks: number;
    vipActiveMembers: number;
    vipEstimatedMrr: number;
    nexusMindMemories: number;
    nexusMindMoments: number;
  };
  bestPostingHours: Array<{ hour: number; label: string; volume: number }>;
  heatmap: Array<{ weekday: number; label: string; hours: number[] }>;
  topGroups: Array<{
    groupJid: string;
    groupName: string;
    messages: number;
    joins: number;
    leaves: number;
    moderation: number;
  }>;
}

export function ExecutiveAnalyticsPanel() {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [data, setData] = useState<ExecutiveDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [sendingDigest, setSendingDigest] = useState(false);
  const [digestMsg, setDigestMsg] = useState<string | null>(null);

  const loadAnalytics = useCallback(async (period: number) => {
    setLoading(true);
    try {
      const res = await apiFetch<{ dashboard: ExecutiveDashboardData }>(
        `/api/analytics/executive?days=${period}`
      );
      setData(res.dashboard || null);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics(days);
  }, [days, loadAnalytics]);

  const handleSendDigest = async () => {
    setSendingDigest(true);
    setDigestMsg(null);
    try {
      const res = await apiFetch<{ sent: boolean; text: string }>('/api/analytics/weekly-digest/send', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setDigestMsg(
        res.sent
          ? 'Relatório Semanal enviado no Grupo da Staff no WhatsApp!'
          : 'Relatório gerado (configure o Grupo da Staff em Configurações Globais para envio automático).'
      );
    } catch (err: any) {
      setDigestMsg(err?.message || 'Erro ao enviar relatório semanal.');
    } finally {
      setSendingDigest(false);
    }
  };

  const maxHeat = Math.max(
    1,
    ...(data?.heatmap || []).flatMap((r) => r.hours)
  );

  return (
    <HeroSurfaceCard
      title="Analytics Executivo, Heatmap 24×7 & Melhores Horários de Engajamento"
      icon="chart"
      headerAction={
        <div className="flex flex-wrap items-center gap-2">
          {([7, 30, 90] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                days === d
                  ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--accent)]'
                  : 'bg-[var(--surface-secondary)] border-[var(--border)] text-[var(--muted)]'
              }`}
            >
              {d}d
            </button>
          ))}
          <RippleButton size="sm" variant="secondary" disabled={sendingDigest} onClick={handleSendDigest}>
            <AnimatedIconsax name="send" size={13} />
            <span>{sendingDigest ? 'Enviando...' : 'Relatório Semanal Staff'}</span>
          </RippleButton>
        </div>
      }
    >
      <div className="space-y-4 text-xs">
        {digestMsg && (
          <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
            {digestMsg}
          </div>
        )}

        {loading && !data ? (
          <div className="py-8 text-center text-[var(--muted)]">Carregando analytics executivo...</div>
        ) : data ? (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                <div className="text-[10px] text-[var(--muted)]">Mensagens ({days}d)</div>
                <div className="text-lg font-extrabold text-[var(--foreground)]">
                  {data.totals.messages.toLocaleString('pt-BR')}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                <div className="text-[10px] text-[var(--muted)]">Entradas / Saídas</div>
                <div className="text-lg font-extrabold text-emerald-400">
                  +{data.totals.joins} <span className="text-rose-400 text-xs">-{data.totals.leaves}</span>
                </div>
                <div className="text-[10px] text-[var(--muted)]">Churn: {data.totals.churnRatePct}%</div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                <div className="text-[10px] text-[var(--muted)]">Cliques Rastreados</div>
                <div className="text-lg font-extrabold text-sky-400">{data.totals.trackedClicks}</div>
                <div className="text-[10px] text-[var(--muted)]">{data.totals.trackedUniqueClicks} únicos</div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                <div className="text-[10px] text-[var(--muted)]">Clube VIP MRR</div>
                <div className="text-lg font-extrabold text-[var(--accent)]">
                  R$ {data.totals.vipEstimatedMrr.toFixed(0)}
                </div>
                <div className="text-[10px] text-[var(--muted)]">{data.totals.vipActiveMembers} ativo(s)</div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                <div className="text-[10px] text-[var(--muted)]">NexusMind Memórias</div>
                <div className="text-lg font-extrabold text-violet-400">{data.totals.nexusMindMemories}</div>
                <div className="text-[10px] text-[var(--muted)]">{data.totals.nexusMindMoments} momentos</div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                <div className="text-[10px] text-[var(--muted)]">Melhores Horários</div>
                <div className="text-sm font-extrabold text-amber-400 mt-1">
                  {data.bestPostingHours.length > 0
                    ? data.bestPostingHours.map((h) => h.label).join(' · ')
                    : 'Aguardando dados'}
                </div>
              </div>
            </div>

            {/* Heatmap 7x24 */}
            <div className="space-y-2 overflow-x-auto">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[var(--foreground)]">
                  Mapa de Calor de Engajamento (Dia da Semana × Hora 00h–23h)
                </span>
                <span className="text-[10px] text-[var(--muted)]">Mais brilhante = maior movimento</span>
              </div>
              <div className="min-w-[580px] space-y-1">
                <div className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-1 text-[9px] text-[var(--muted)] text-center font-mono">
                  <span />
                  {Array.from({ length: 24 }, (_, h) => (
                    <span key={h}>{String(h).padStart(2, '0')}</span>
                  ))}
                </div>
                {data.heatmap.map((row) => (
                  <div key={row.weekday} className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-1 items-center">
                    <span className="text-[10px] font-bold text-[var(--muted)]">{row.label}</span>
                    {row.hours.map((val, hr) => {
                      const ratio = val / maxHeat;
                      const bg =
                        val === 0
                          ? 'bg-[var(--surface-secondary)]'
                          : ratio > 0.7
                          ? 'bg-emerald-400'
                          : ratio > 0.4
                          ? 'bg-emerald-500/70'
                          : ratio > 0.15
                          ? 'bg-emerald-500/40'
                          : 'bg-emerald-500/20';
                      return (
                        <div
                          key={hr}
                          title={`${row.label} ${String(hr).padStart(2, '0')}h: ${val} interações`}
                          className={`h-4 rounded-[4px] border border-[var(--border)]/40 ${bg}`}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            {/* Top Grupos */}
            {data.topGroups.length > 0 && (
              <div className="pt-2 border-t border-[var(--border)]">
                <div className="font-bold text-[var(--foreground)] mb-2">Ranking de Engajamento por Grupo</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {data.topGroups.slice(0, 6).map((g) => (
                    <div
                      key={g.groupJid}
                      className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-between gap-2"
                    >
                      <span className="font-semibold truncate">{g.groupName}</span>
                      <span className="font-mono text-[11px] text-emerald-400 shrink-0">
                        {g.messages} msgs (+{g.joins}/-{g.leaves})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : null}
      </div>
    </HeroSurfaceCard>
  );
}
