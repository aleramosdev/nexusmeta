import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { HeroSurfaceCard } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { SPRING_SNAPPY } from '@/components/motion/MotionPrimitives';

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

type AnalyticsView = 'hourly' | 'heatmap' | 'ranking';

export function ExecutiveAnalyticsPanel({ className }: { className?: string }) {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [view, setView] = useState<AnalyticsView>('hourly');
  const [data, setData] = useState<ExecutiveDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [sendingDigest, setSendingDigest] = useState(false);
  const [digestMsg, setDigestMsg] = useState<string | null>(null);
  const [hoveredCell, setHoveredCell] = useState<{ label: string; hour: number; val: number } | null>(null);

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

  const hourlyBars = useMemo(() => {
    const totals = new Array<number>(24).fill(0);
    for (const row of data?.heatmap || []) {
      for (let h = 0; h < 24; h++) {
        totals[h] += Number(row.hours?.[h] || 0);
      }
    }
    const maxVal = Math.max(1, ...totals);
    return totals.map((val, hour) => ({
      hour,
      label: `${String(hour).padStart(2, '0')}h`,
      val,
      pct: Math.max(val > 0 ? 10 : 4, Math.round((val / maxVal) * 100)),
    }));
  }, [data?.heatmap]);

  const maxHeat = useMemo(() => Math.max(1, ...(data?.heatmap || []).flatMap((r) => r.hours)), [data?.heatmap]);
  const maxGroupMsgs = useMemo(
    () => Math.max(1, ...(data?.topGroups || []).map((g) => g.messages)),
    [data?.topGroups]
  );

  return (
    <HeroSurfaceCard
      className={className}
      title="Analytics Executivo & Termômetro de Engajamento"
      description="Volume por hora, mapa de calor 7×24 e grupos mais ativos em tempo real"
      icon="chart"
      headerAction={
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-0.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
            {([7, 30, 90] as const).map((d) => {
              const active = days === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  className={`relative px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                    active ? 'text-[var(--accent)]' : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="analytics-period-pill"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 rounded-lg bg-[var(--surface)] border border-[var(--accent)]/40 shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{d}d</span>
                </button>
              );
            })}
          </div>
          <RippleButton size="sm" variant="secondary" disabled={sendingDigest} onClick={handleSendDigest}>
            <AnimatedIconsax name="send" size={13} />
            <span className="hidden sm:inline">{sendingDigest ? 'Enviando...' : 'Relatório Staff'}</span>
          </RippleButton>
        </div>
      }
    >
      <div className="space-y-4 text-xs">
        {digestMsg && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300"
          >
            {digestMsg}
          </motion.div>
        )}

        {loading && !data ? (
          <div className="py-12 text-center text-[var(--muted)] flex flex-col items-center gap-2">
            <AnimatedIconsax name="refresh" size={20} spinning className="text-[var(--accent)]" />
            <span>Carregando telemetria executiva...</span>
          </div>
        ) : data ? (
          <>
            {/* Spacious Telemetry Grid (3 cols x 2 rows — zero squishing at 1280px!) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)]">
                <div className="text-[10px] font-medium text-[var(--muted)]">Mensagens ({days}d)</div>
                <div className="text-base font-extrabold text-[var(--foreground)] mt-0.5 tabular-nums">
                  {data.totals.messages.toLocaleString('pt-BR')}
                </div>
                <div className="text-[10px] text-[var(--muted)]">{data.totals.commandsExecuted} cmds</div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)]">
                <div className="text-[10px] font-medium text-[var(--muted)]">Crescimento</div>
                <div className="text-base font-extrabold text-emerald-400 mt-0.5 tabular-nums">
                  +{data.totals.joins}{' '}
                  <span className="text-rose-400 text-[11px] font-bold">-{data.totals.leaves}</span>
                </div>
                <div className="text-[10px] text-[var(--muted)]">Churn {data.totals.churnRatePct}%</div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)]">
                <div className="text-[10px] font-medium text-[var(--muted)]">Respostas IA</div>
                <div className="text-base font-extrabold text-cyan-400 mt-0.5 tabular-nums">
                  {data.totals.aiReplies.toLocaleString('pt-BR')}
                </div>
                <div className="text-[10px] text-[var(--muted)]">{data.totals.moderationActions} mod.</div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)]">
                <div className="text-[10px] font-medium text-[var(--muted)]">Memória Viva</div>
                <div className="text-base font-extrabold text-violet-400 mt-0.5 tabular-nums">
                  {data.totals.nexusMindMemories}
                </div>
                <div className="text-[10px] text-[var(--muted)]">{data.totals.nexusMindMoments} momentos</div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)]">
                <div className="text-[10px] font-medium text-[var(--muted)]">Clube VIP MRR</div>
                <div className="text-base font-extrabold text-[var(--accent)] mt-0.5 tabular-nums">
                  R$ {data.totals.vipEstimatedMrr.toFixed(0)}
                </div>
                <div className="text-[10px] text-[var(--muted)]">{data.totals.vipActiveMembers} ativo(s)</div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)]">
                <div className="text-[10px] font-medium text-[var(--muted)]">Horários Pico</div>
                <div className="text-xs font-extrabold text-amber-400 mt-1 truncate">
                  {data.bestPostingHours.length > 0
                    ? data.bestPostingHours.slice(0, 3).map((h) => h.label).join(' · ')
                    : 'Aguardando'}
                </div>
                <div className="text-[10px] text-[var(--muted)]">{data.totals.trackedClicks} cliques</div>
              </div>
            </div>

            {/* Interactive View Switcher with Framer Motion layoutId */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="inline-flex items-center p-1 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] gap-1 max-w-full overflow-x-auto">
                {(
                  [
                    { id: 'hourly', label: 'Atividade 24h', icon: 'activity' },
                    { id: 'heatmap', label: 'Heatmap 7×24', icon: 'calendar' },
                    { id: 'ranking', label: 'Top Grupos', icon: 'crown' },
                  ] as const
                ).map((t) => {
                  const active = view === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setView(t.id)}
                      className={`relative px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        active ? 'text-[var(--foreground)]' : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="analytics-view-tab"
                          transition={SPRING_SNAPPY}
                          className="absolute inset-0 rounded-lg bg-[var(--surface)] border border-[var(--border)] shadow-xs"
                        />
                      )}
                      <AnimatedIconsax name={t.icon} size={13} className={active ? 'relative z-10 text-[var(--accent)]' : 'relative z-10'} />
                      <span className="relative z-10">{t.label}</span>
                    </button>
                  );
                })}
              </div>
              {hoveredCell && view === 'heatmap' && (
                <span className="text-[11px] font-semibold text-[var(--accent)]">
                  {hoveredCell.label} às {String(hoveredCell.hour).padStart(2, '0')}h: {hoveredCell.val} interações
                </span>
              )}
            </div>

            <AnimatePresence mode="wait">
              {view === 'hourly' && (
                <motion.div
                  key="hourly"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={SPRING_SNAPPY}
                  className="p-4 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-[var(--foreground)]">Distribuição Horária de Interações (00h–23h)</span>
                    <span className="text-[var(--muted)] shrink-0">Últimos {days} dias</span>
                  </div>
                  <div className="relative">
                    {hourlyBars.every((b) => b.val === 0) && (
                      <div className="pointer-events-none absolute inset-x-0 top-6 flex justify-center">
                        <span className="px-3 py-1 rounded-full bg-[var(--surface)]/90 border border-[var(--border)] text-[11px] text-[var(--muted)]">
                          Aguardando interações nos grupos para traçar os picos horários
                        </span>
                      </div>
                    )}
                    <div className="flex items-end gap-1 sm:gap-1.5 pt-2">
                      {hourlyBars.map((bar, idx) => (
                        <div key={bar.hour} className="flex-1 min-w-0 flex flex-col items-center gap-1.5 group">
                          <div className="w-full h-28 flex items-end justify-center">
                            <motion.div
                              initial={{ scaleY: 0 }}
                              animate={{ scaleY: 1 }}
                              transition={{ type: 'spring', stiffness: 260, damping: 24, delay: idx * 0.012 }}
                              style={{ height: `${bar.pct}%`, transformOrigin: 'bottom center' }}
                              title={`${bar.label}: ${bar.val} interações`}
                              className={`w-full max-w-[18px] rounded-t-md transition-colors ${
                                bar.val > 0
                                  ? 'bg-gradient-to-t from-[var(--accent)]/60 to-[var(--accent)] group-hover:brightness-125'
                                  : 'bg-[var(--border)]/70'
                              }`}
                            />
                          </div>
                          <span className="text-[9px] font-mono text-[var(--muted)] leading-none">
                            {bar.hour % 3 === 0 ? String(bar.hour).padStart(2, '0') : '\u00A0'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </motion.div>
              )}

              {view === 'heatmap' && (
                <motion.div
                  key="heatmap"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={SPRING_SNAPPY}
                  className="space-y-2 overflow-x-auto p-3.5 rounded-xl bg-[var(--surface-secondary)]/45 border border-[var(--border)]"
                >
                  <div className="min-w-[540px] space-y-1">
                    <div className="grid grid-cols-[42px_repeat(24,minmax(0,1fr))] gap-1 text-[9px] text-[var(--muted)] text-center font-mono">
                      <span />
                      {Array.from({ length: 24 }, (_, h) => (
                        <span key={h}>{String(h).padStart(2, '0')}</span>
                      ))}
                    </div>
                    {data.heatmap.map((row) => (
                      <div key={row.weekday} className="grid grid-cols-[42px_repeat(24,minmax(0,1fr))] gap-1 items-center">
                        <span className="text-[10px] font-bold text-[var(--muted)]">{row.label}</span>
                        {row.hours.map((val, hr) => {
                          const ratio = val / maxHeat;
                          const bg =
                            val === 0
                              ? 'bg-[var(--surface)]'
                              : ratio > 0.7
                                ? 'bg-emerald-400'
                                : ratio > 0.4
                                  ? 'bg-emerald-500/75'
                                  : ratio > 0.15
                                    ? 'bg-emerald-500/45'
                                    : 'bg-emerald-500/20';
                          return (
                            <motion.div
                              key={hr}
                              whileHover={{ scale: 1.25, zIndex: 10 }}
                              onMouseEnter={() => setHoveredCell({ label: row.label, hour: hr, val })}
                              onMouseLeave={() => setHoveredCell(null)}
                              title={`${row.label} ${String(hr).padStart(2, '0')}h: ${val} interações`}
                              className={`h-4 rounded-[4px] border border-[var(--border)]/40 cursor-crosshair ${bg}`}
                            />
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}

              {view === 'ranking' && (
                <motion.div
                  key="ranking"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={SPRING_SNAPPY}
                  className="space-y-2"
                >
                  {data.topGroups.length === 0 ? (
                    <div className="p-6 rounded-xl bg-[var(--surface-secondary)]/45 border border-[var(--border)] text-center text-[var(--muted)]">
                      Nenhuma interação registrada nos últimos {days} dias ainda.
                    </div>
                  ) : (
                    data.topGroups.slice(0, 6).map((g, idx) => {
                      const barPct = Math.max(6, Math.round((g.messages / maxGroupMsgs) * 100));
                      return (
                        <div
                          key={g.groupJid}
                          className="p-3 rounded-xl bg-[var(--surface-secondary)]/55 border border-[var(--border)] space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-5 h-5 rounded-md bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30 text-[10px] font-bold flex items-center justify-center shrink-0">
                                {idx + 1}
                              </span>
                              <span className="font-semibold text-[var(--foreground)] truncate">{g.groupName}</span>
                            </div>
                            <span className="font-mono text-[11px] text-emerald-400 shrink-0">
                              {g.messages.toLocaleString('pt-BR')} msgs (+{g.joins}/-{g.leaves})
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[var(--surface)] overflow-hidden">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${barPct}%` }}
                              transition={{ type: 'spring', stiffness: 240, damping: 28, delay: idx * 0.04 }}
                              className="h-full rounded-full bg-[var(--accent)]"
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </>
        ) : null}
      </div>
    </HeroSurfaceCard>
  );
}
