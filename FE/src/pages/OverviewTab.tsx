import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api';
import {
  AnimatedProgress,
  HeroSurfaceCard,
  PageHeader,
} from '@/components/animate-ui/components/AnimatedPrimitives';
import { CountingNumber } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax, type IconsaxName } from '@/components/icons/AnimatedIconsax';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { NumberPopIn, TextStatesSwap } from '@/components/transitions/TransitionsKit';
import { PanelInboxPanel } from '@/components/PanelInboxPanel';
import { ExecutiveAnalyticsPanel } from '@/components/overview/ExecutiveAnalyticsPanel';
import {
  MotionStaggerGrid,
  MotionStaggerItem,
  SPRING_GENTLE,
  SPRING_SNAPPY,
} from '@/components/motion/MotionPrimitives';
import type { AppTab, DeepNavigationTarget, OverviewSummary } from '@/types';

interface PdfSourceSummaryItem {
  id: string;
  sourceKind: 'direct_pdf' | 'directory_page';
  indexedCount: number;
  pendingFoldersCount?: number;
  indexingJob?: { running?: boolean; percent?: number } | null;
}

type LiveCenterTab = 'feed' | 'inbox' | 'pending';

export function OverviewTab({
  onNavigate,
  onOpenOnboarding,
  onOpenSecurityModal,
}: {
  onNavigate: (tab: AppTab, target?: DeepNavigationTarget) => void;
  onOpenOnboarding?: () => void;
  onOpenSecurityModal?: () => void;
}) {
  const {
    tenant,
    realtimeLogs,
    sseStatus,
    reviewsTick,
    workflowsTick,
    groupsSyncedTick,
    webhooksTick,
  } = useAuth();
  const [summary, setSummary] = useState<OverviewSummary | null>(null);
  const [pdfSources, setPdfSources] = useState<PdfSourceSummaryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [liveTab, setLiveTab] = useState<LiveCenterTab>('feed');
  const [miniAppBusyId, setMiniAppBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ovRes, pdfRes] = await Promise.all([
        apiFetch<{ overview: OverviewSummary }>('/api/overview'),
        apiFetch<{ sources: PdfSourceSummaryItem[] }>('/api/engagement/pdf-sources').catch(() => ({ sources: [] })),
      ]);
      setSummary(ovRes.overview);
      setPdfSources(pdfRes.sources || []);
    } catch (err: any) {
      setError(err?.message || 'Erro ao carregar telemetria do workspace.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData, tenant?.id, reviewsTick, workflowsTick, groupsSyncedTick, webhooksTick]);

  const combinedLogs = useMemo(
    () =>
      [...realtimeLogs, ...(summary?.recentLogs || [])]
        .filter((item, idx, self) => self.findIndex((t) => t.id === item.id) === idx)
        .slice(0, 14),
    [realtimeLogs, summary?.recentLogs]
  );

  const go = (tab: AppTab, target?: DeepNavigationTarget) => {
    if (target?.openSecurityModal && onOpenSecurityModal) {
      onOpenSecurityModal();
      return;
    }
    onNavigate(tab, target);
  };

  const handleOpenGroupMiniApp = async (groupId: string) => {
    if (miniAppBusyId) return;
    setMiniAppBusyId(groupId);
    const popup = window.open('about:blank', '_blank');
    if (popup) popup.opener = null;
    try {
      const res = await apiFetch<{ url: string }>('/api/miniapp/issue-for-group', {
        method: 'POST',
        body: JSON.stringify({ groupId, role: 'ADMIN', expiresInSeconds: 3600 }),
      });
      if (popup && !popup.closed) popup.location.href = res.url;
      else window.open(res.url, '_blank', 'noopener,noreferrer');
    } catch {
      popup?.close();
    } finally {
      setMiniAppBusyId(null);
    }
  };

  const chipsUsed = summary?.planUsage.chips.used ?? 0;
  const chipsConn = summary?.planUsage.chips.connected ?? 0;
  const chipsMax = summary?.planUsage.chips.max ?? 1;

  const grpUsed = summary?.planUsage.groups.used ?? 0;
  const grpAdmin = summary?.planUsage.groups.admin ?? 0;
  const grpLocked = summary?.planUsage.groups.locked ?? 0;
  const grpMax = summary?.planUsage.groups.max ?? 5;

  const commUsed = summary?.planUsage.communities.used ?? 0;
  const commStaff = summary?.planUsage.communities.withStaff ?? 0;
  const commMax = summary?.planUsage.communities.max ?? 1;

  const aiUsed = summary?.planUsage.ai.used ?? 0;
  const aiLimit = summary?.planUsage.ai.limit ?? 500;
  const aiByok = summary?.planUsage.ai.byokConfigured ?? false;

  const pres = summary?.presentations || {
    pending: 0,
    approved: 0,
    exempt: 0,
    removed: 0,
    warned: 0,
    pendingPreview: [],
  };
  const mod = summary?.moderation || {
    totalHashes: 0,
    approvedHashes: 0,
    blockedHashes: 0,
    pendingReviews: 0,
    totalCacheHits: 0,
    tokensSaved: 0,
    universalBlacklistCount: 0,
    universalWhitelistCount: 0,
    activeMutes: 0,
    activeStrikes: 0,
    recentEvents: [],
  };
  const pb = summary?.groupsSummary.protectionsBreakdown;
  const sec = summary?.securityAndApi;

  const totalIndexedPdfs = useMemo(
    () => pdfSources.reduce((acc, s) => acc + (s.sourceKind === 'direct_pdf' ? 1 : Number(s.indexedCount || 0)), 0),
    [pdfSources]
  );
  const anyPdfIndexing = useMemo(() => pdfSources.some((s) => Boolean(s.indexingJob?.running)), [pdfSources]);

  // Workspace Health Score (0-100)
  const healthScore = useMemo(() => {
    if (!summary) return 0;
    let score = 20; // base workspace active
    if (chipsConn > 0) score += 30;
    if (sec?.aiReady || aiByok) score += 20;
    if (grpUsed > 0) score += 15;
    if (totalIndexedPdfs > 0 || (pb?.antiLinkEnabled ?? 0) > 0 || (pb?.botEnabled ?? 0) > 0) score += 15;
    if (mod.pendingReviews > 5) score -= 5;
    return Math.max(0, Math.min(100, score));
  }, [summary, chipsConn, sec?.aiReady, aiByok, grpUsed, totalIndexedPdfs, pb, mod.pendingReviews]);

  const ringCircumference = 2 * Math.PI * 24;
  const healthColor =
    healthScore >= 80 ? 'text-emerald-400' : healthScore >= 50 ? 'text-amber-400' : 'text-rose-400';

  const protectionTiles: Array<{
    label: string;
    count: number;
    icon: IconsaxName;
    tab: AppTab;
    target?: DeepNavigationTarget;
  }> = [
    { label: 'Bot Ativo', count: pb?.botEnabled ?? 0, icon: 'tickCircle', tab: 'groups', target: { filter: 'ADMIN' } },
    { label: 'Anti-Link', count: pb?.antiLinkEnabled ?? 0, icon: 'link', tab: 'groups', target: { filter: 'ADMIN' } },
    { label: 'Anti-Flood', count: pb?.antiFloodEnabled ?? 0, icon: 'flash', tab: 'reviews', target: { subTab: 'shields' } },
    { label: 'Anti-Raid', count: pb?.antiRaidEnabled ?? 0, icon: 'shieldSecurity', tab: 'reviews', target: { subTab: 'shields' } },
    { label: 'Apresentação', count: pb?.presentationEnabled ?? 0, icon: 'userTick', tab: 'reviews', target: { subTab: 'presentations' } },
    { label: 'Noturno', count: pb?.nightModeEnabled ?? 0, icon: 'moon', tab: 'groups', target: { filter: 'ADMIN' } },
    { label: 'IA Ativa', count: pb?.aiEnabled ?? 0, icon: 'magic', tab: 'ai' },
    { label: 'Modo X9', count: pb?.x9Enabled ?? 0, icon: 'eye', tab: 'groups', target: { filter: 'ADMIN' } },
  ];

  const heroKpis: Array<{
    id: string;
    label: string;
    value: React.ReactNode;
    suffix?: string;
    sub: string;
    icon: IconsaxName;
    accent: string;
    badge?: string;
    tab: AppTab;
    target?: DeepNavigationTarget;
  }> = [
    {
      id: 'chips',
      label: 'Chips Online',
      value: <CountingNumber number={chipsConn} />,
      suffix: `/ ${chipsUsed}`,
      sub: `Plano permite até ${chipsMax} aparelho(s)`,
      icon: 'mobileProg',
      accent: chipsConn > 0 ? 'text-emerald-400' : 'text-rose-400',
      badge: chipsConn > 0 ? 'Conectado' : 'Offline',
      tab: 'multichip',
      target: { subTab: 'fleet' },
    },
    {
      id: 'groups',
      label: 'Grupos & Membros',
      value: <NumberPopIn value={grpUsed} />,
      suffix: `${commUsed} com.`,
      sub: `Admin em ${grpAdmin} · ${(summary?.groupsSummary.totalParticipants || 0).toLocaleString('pt-BR')} membros`,
      icon: 'people',
      accent: 'text-sky-400',
      tab: 'groups',
    },
    {
      id: 'pdfs',
      label: 'Acervo PDFs & Estudos',
      value: <NumberPopIn value={totalIndexedPdfs.toLocaleString('pt-BR')} />,
      suffix: `${pdfSources.length} fonte(s)`,
      sub: anyPdfIndexing
        ? 'Indexação profunda ativa em segundo plano...'
        : 'Pronto para !pdf, Mini-App e busca natural',
      icon: 'book',
      accent: 'text-violet-400',
      badge: anyPdfIndexing ? 'Indexando' : undefined,
      tab: 'library_studies',
    },
    {
      id: 'shield',
      label: 'Economia & Blindagem',
      value: <NumberPopIn value={Number(mod.tokensSaved).toLocaleString('pt-BR')} />,
      suffix: 'tokens',
      sub: `${mod.pendingReviews} rev. · ${pres.pending} apres. · ${mod.activeMutes + mod.activeStrikes} penal.`,
      icon: 'shieldSecurity',
      accent: mod.pendingReviews > 0 || pres.pending > 0 ? 'text-amber-400' : 'text-[var(--accent)]',
      badge: mod.pendingReviews + pres.pending > 0 ? `${mod.pendingReviews + pres.pending} pend.` : 'Protegido',
      tab: 'reviews',
      target: { subTab: pres.pending > 0 ? 'presentations' : 'reviews' },
    },
  ];

  const totalPendingCount = pres.pending + mod.pendingReviews;

  return (
    <div className="space-y-6">
      <PageHeader
        title="01 · Central de Comando NexusWA"
        description="Telemetria ao vivo, saúde da operação, acervo de PDFs, Mini-Apps dos grupos e caixa de entrada em um só lugar."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <RippleButton size="sm" variant="secondary" onClick={() => go('library_studies')}>
              <AnimatedIconsax name="book" size={14} />
              <span>PDFs &amp; Estudos</span>
            </RippleButton>
            {onOpenOnboarding && (
              <RippleButton size="sm" variant="secondary" onClick={onOpenOnboarding}>
                <AnimatedIconsax name="flash" size={14} />
                <span>Guia Rápido</span>
              </RippleButton>
            )}
            <RippleButton size="sm" variant="primary" onClick={() => void loadData()} disabled={loading}>
              <AnimatedIconsax name="refresh" size={14} spinning={loading} />
              <TextStatesSwap text={loading ? 'Sincronizando...' : 'Atualizar'} />
            </RippleButton>
          </div>
        }
      />

      {error && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300 flex items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <AnimatedIconsax name="warning" size={16} className="shrink-0" />
            <span>{error}</span>
          </span>
          <RippleButton size="sm" variant="secondary" onClick={() => void loadData()}>
            Tentar novamente
          </RippleButton>
        </motion.div>
      )}

      {/* HERO HEALTH COMMAND STRIP */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRING_GENTLE}
        className="relative overflow-hidden rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 shadow-[0_2px_10px_rgba(0,0,0,0.08)]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[var(--accent)]/8 blur-3xl"
        />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-center gap-4 min-w-0">
            {/* Animated Framer Motion Radial Health Ring */}
            <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
              <svg className="w-16 h-16 -rotate-90" viewBox="0 0 60 60">
                <circle
                  cx="30"
                  cy="30"
                  r="24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="4.5"
                  className="text-[var(--surface-secondary)]"
                />
                <motion.circle
                  cx="30"
                  cy="30"
                  r="24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  initial={{ strokeDashoffset: ringCircumference }}
                  animate={{ strokeDashoffset: ringCircumference * (1 - healthScore / 100) }}
                  transition={{ type: 'spring', stiffness: 120, damping: 22 }}
                  className={healthColor}
                />
              </svg>
              <span className={`absolute text-sm font-extrabold tabular-nums ${healthColor}`}>
                {healthScore}%
              </span>
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm sm:text-base font-bold text-[var(--foreground)] truncate">
                  {tenant?.customBrandName || tenant?.name || 'Workspace NexusWA'}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                    sseStatus === 'connected'
                      ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-400'
                      : 'bg-amber-500/12 border-amber-500/35 text-amber-400'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      sseStatus === 'connected' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400 animate-pulse'
                    }`}
                  />
                  {sseStatus === 'connected' ? 'Stream Ao Vivo' : 'Sincronizando Stream'}
                </span>
                {summary?.planUsage.planName && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--surface-secondary)] border border-[var(--border)] text-[var(--muted)]">
                    Plano {summary.planUsage.planName}
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                {chipsConn > 0
                  ? `${chipsConn} chip(s) operando em ${grpUsed} grupo(s) com ${totalIndexedPdfs.toLocaleString('pt-BR')} PDF(s) prontos e IA ${sec?.aiReady || aiByok ? 'ativa' : 'pendente'}.`
                  : 'Conecte seu primeiro chip WhatsApp na aba 02 para iniciar as automações, Mini-Apps e entrega de PDFs.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => go('multichip')}
              className="px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] hover:border-[var(--accent)]/45 text-xs font-semibold text-[var(--foreground)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <AnimatedIconsax name="mobileProg" size={14} className="text-emerald-400" />
              <span>Chips ({chipsConn})</span>
            </button>
            <button
              type="button"
              onClick={() => go('ai')}
              className="px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] hover:border-[var(--accent)]/45 text-xs font-semibold text-[var(--foreground)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <AnimatedIconsax name="magic" size={14} className="text-cyan-400" />
              <span>IA ({aiByok ? 'BYOK' : `${aiUsed}/${aiLimit}`})</span>
            </button>
            <button
              type="button"
              onClick={() => go('groups')}
              className="px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] hover:border-[var(--accent)]/45 text-xs font-semibold text-[var(--foreground)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <AnimatedIconsax name="people" size={14} className="text-sky-400" />
              <span>Grupos ({grpUsed})</span>
            </button>
          </div>
        </div>

        {/* Actionable Alerts (only when present) */}
        {summary && summary.alerts.length > 0 && (
          <div className="mt-4 pt-3.5 border-t border-[var(--border)] grid grid-cols-1 md:grid-cols-2 gap-2">
            {summary.alerts.slice(0, 4).map((al) => {
              const sevStyles =
                al.severity === 'critical'
                  ? 'bg-rose-500/10 border-rose-500/35 text-rose-300'
                  : al.severity === 'warn'
                    ? 'bg-amber-500/10 border-amber-500/35 text-amber-300'
                    : 'bg-sky-500/10 border-sky-500/30 text-sky-300';
              return (
                <button
                  key={al.id}
                  type="button"
                  onClick={() => go(al.tab, { subTab: al.subTab, openSecurityModal: al.openSecurityModal })}
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-left cursor-pointer hover:brightness-110 transition ${sevStyles}`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AnimatedIconsax name={al.severity === 'info' ? 'notification' : 'warning'} size={15} className="shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--foreground)] truncate">{al.title}</div>
                      <div className="text-[11px] text-[var(--muted)] truncate">{al.description}</div>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--foreground)] shrink-0">
                    {al.actionLabel}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </motion.div>

      {/* 4 HERO KPI CARDS WITH FRAMER MOTION STAGGER */}
      <MotionStaggerGrid className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {heroKpis.map((kpi) => (
          <MotionStaggerItem key={kpi.id}>
            <motion.button
              type="button"
              whileHover={{ y: -2, transition: SPRING_SNAPPY }}
              whileTap={{ scale: 0.985, transition: SPRING_SNAPPY }}
              onClick={() => go(kpi.tab, kpi.target)}
              className="w-full h-full text-left p-5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)]/50 shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition-colors cursor-pointer group flex flex-col justify-between gap-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div
                  className={`w-9 h-9 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${kpi.accent}`}
                >
                  <AnimatedIconsax name={kpi.icon} size={18} variant="Bulk" />
                </div>
                {kpi.badge && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--surface-secondary)] border border-[var(--border)] text-[var(--foreground)] shrink-0">
                    {kpi.badge}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--muted)]">{kpi.label}</div>
                <div className="text-2xl font-extrabold tracking-tight text-[var(--foreground)] flex items-baseline gap-1.5 mt-1 tabular-nums">
                  <span>{kpi.value}</span>
                  {kpi.suffix && <span className="text-xs font-semibold text-[var(--muted)]">{kpi.suffix}</span>}
                </div>
                <div className="text-[11px] text-[var(--muted)] mt-1 truncate">{kpi.sub}</div>
              </div>
            </motion.button>
          </MotionStaggerItem>
        ))}
      </MotionStaggerGrid>

      {/* BENTO ROW 1: ANALYTICS DECK (8) + FLEET & PLAN QUOTAS (4) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <ExecutiveAnalyticsPanel className="xl:col-span-8" />

        <HeroSurfaceCard
          className="xl:col-span-4"
          title="Frota WhatsApp & Quotas"
          description="Status dos aparelhos e limites do plano"
          icon="mobileProg"
          headerAction={
            <button
              type="button"
              onClick={() => go('multichip')}
              className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer shrink-0"
            >
              Gerenciar
            </button>
          }
        >
          <div className="flex-1 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              {/* Instances */}
              {(summary?.instances || []).length === 0 ? (
                <button
                  type="button"
                  onClick={() => go('multichip')}
                  className="w-full p-4 rounded-xl border border-dashed border-[var(--border)] hover:border-[var(--accent)]/50 text-center text-xs text-[var(--muted)] cursor-pointer transition"
                >
                  Nenhum chip conectado ainda. Clique para escanear QR Code.
                </button>
              ) : (
                <div className="space-y-2">
                  {summary?.instances.slice(0, 3).map((inst) => (
                    <button
                      key={inst.id}
                      type="button"
                      onClick={() => go('multichip', { subTab: 'fleet' })}
                      className="w-full text-left p-2.5 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] hover:border-[var(--accent)]/40 cursor-pointer space-y-1.5 transition"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              inst.status === 'connected'
                                ? 'bg-emerald-400'
                                : inst.status === 'connecting' || inst.status === 'qr_ready'
                                  ? 'bg-amber-400 animate-pulse'
                                  : 'bg-rose-500'
                            }`}
                          />
                          <span className="text-xs font-bold text-[var(--foreground)] truncate">{inst.name}</span>
                        </div>
                        <span className="text-[10px] font-mono text-[var(--muted)] shrink-0">
                          {inst.dailySentCount}/{inst.dailyLimit}
                        </span>
                      </div>
                      <AnimatedProgress value={inst.dailySentCount} max={Math.max(1, inst.dailyLimit)} />
                    </button>
                  ))}
                </div>
              )}

              {/* Compact Plan Quotas */}
              {summary && (
                <div className="pt-3 border-t border-[var(--border)] space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                      Quotas do Plano
                    </span>
                    <button
                      type="button"
                      onClick={() => go('billing')}
                      className="text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      Ver Plano
                    </button>
                  </div>
                  <div className="space-y-2">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[var(--muted)]">Grupos</span>
                        <span className="font-mono font-semibold text-[var(--foreground)]">
                          {grpUsed}/{grpMax} ({grpLocked} fech.)
                        </span>
                      </div>
                      <AnimatedProgress value={grpUsed} max={grpMax} />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[var(--muted)]">Comunidades</span>
                        <span className="font-mono font-semibold text-[var(--foreground)]">
                          {commUsed}/{commMax} ({commStaff} staff)
                        </span>
                      </div>
                      <AnimatedProgress value={commUsed} max={commMax} />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[var(--muted)]">Operações IA (Mês)</span>
                        <span className="font-mono font-semibold text-[var(--foreground)]">
                          {aiUsed}/{aiLimit}
                        </span>
                      </div>
                      <AnimatedProgress value={aiUsed} max={aiLimit} />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Security & Engine Readiness Footer Strip */}
            <div className="pt-3 border-t border-[var(--border)] grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => go('overview', { openSecurityModal: true })}
                className="p-2.5 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] hover:border-[var(--accent)]/40 text-left cursor-pointer transition"
              >
                <div className="text-[10px] text-[var(--muted)] font-medium">Segurança 2FA</div>
                <div className={`text-xs font-bold mt-0.5 ${sec?.twoFactorEnabled ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {sec?.twoFactorEnabled ? 'Protegida' : 'Desativada'}
                </div>
              </button>
              <button
                type="button"
                onClick={() => go('integrations')}
                className="p-2.5 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] hover:border-[var(--accent)]/40 text-left cursor-pointer transition"
              >
                <div className="text-[10px] text-[var(--muted)] font-medium">API &amp; OAuth</div>
                <div className="text-xs font-bold text-[var(--foreground)] mt-0.5 tabular-nums">
                  {sec?.apiKeysCount ?? 0} keys · {sec?.oauthClientsCount ?? 0} apps
                </div>
              </button>
            </div>
          </div>
        </HeroSurfaceCard>
      </div>

      {/* BENTO ROW 2: TOP GROUPS WITH 1-CLICK MINI-APP (7) + UNIFIED LIVE CENTER (5) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <HeroSurfaceCard
          className="xl:col-span-7"
          title="Grupos Principais & Cobertura de Blindagem"
          description="Abra o Mini-App Web ou a configuração avançada de qualquer grupo em 1 toque"
          icon="shieldTick"
          headerAction={
            <button
              type="button"
              onClick={() => go('groups')}
              className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer shrink-0"
            >
              Ver Todos ({grpUsed})
            </button>
          }
        >
          <div className="space-y-4">
            {/* Compact Shield Coverage */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {protectionTiles.map((tile) => (
                <motion.button
                  key={tile.label}
                  type="button"
                  whileHover={{ y: -2, transition: SPRING_SNAPPY }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => go(tile.tab, tile.target)}
                  className="p-2.5 rounded-xl bg-[var(--surface-secondary)]/55 border border-[var(--border)] hover:border-[var(--accent)]/45 text-left cursor-pointer flex items-center justify-between gap-2 transition-colors"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <AnimatedIconsax name={tile.icon} size={13} className="text-[var(--accent)] shrink-0" />
                    <span className="text-[11px] font-medium text-[var(--muted)] truncate">{tile.label}</span>
                  </span>
                  <span className="text-xs font-bold font-mono text-[var(--foreground)]">{tile.count}</span>
                </motion.button>
              ))}
            </div>

            {/* Top Groups with direct Mini-App & Advanced actions */}
            <div className="space-y-2">
              {(summary?.groupsSummary.topGroups || []).length === 0 ? (
                <div className="p-6 rounded-xl bg-[var(--surface-secondary)]/40 border border-dashed border-[var(--border)] text-center text-xs text-[var(--muted)]">
                  Nenhum grupo sincronizado ainda. Vá em <strong>04 · Grupos</strong> para sincronizar.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {summary?.groupsSummary.topGroups.slice(0, 6).map((g) => (
                    <div
                      key={g.id}
                      className="p-3 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] hover:border-[var(--accent)]/40 transition-colors flex flex-col justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[var(--foreground)] truncate">{g.name}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                              g.botIsAdmin
                                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                : 'bg-[var(--surface)] text-[var(--muted)] border border-[var(--border)]'
                            }`}
                          >
                            {g.botIsAdmin ? 'Admin' : 'Membro'}
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--muted)] truncate mt-0.5">
                          {g.communityName || 'Avulso'} · {g.participantsCount} membros
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={miniAppBusyId === g.id}
                          onClick={() => void handleOpenGroupMiniApp(g.id)}
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--accent)]/12 border border-[var(--accent)]/35 hover:bg-[var(--accent)]/20 text-[var(--accent)] text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
                        >
                          <AnimatedIconsax name="mobile" size={12} spinning={miniAppBusyId === g.id} />
                          <span>Mini-App</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => go('groups', { openGroupId: g.id })}
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)]/40 text-[var(--foreground)] text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
                        >
                          <AnimatedIconsax name="setting" size={12} />
                          <span>Configurar</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </HeroSurfaceCard>

        {/* Unified Live Center (Feed Ao Vivo | Caixa PV | Pendências) */}
        <HeroSurfaceCard
          className="xl:col-span-5"
          title="Central ao Vivo"
          description="Eventos em tempo real, privado e triagem rápida"
          icon="activity"
          headerAction={
            <div className="inline-flex items-center p-0.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] gap-0.5">
              {(
                [
                  { id: 'feed', label: 'Feed', icon: 'flash' },
                  { id: 'inbox', label: 'PV', icon: 'message' },
                  { id: 'pending', label: 'Triagem', icon: 'userTick', count: totalPendingCount },
                ] as Array<{ id: LiveCenterTab; label: string; icon: IconsaxName; count?: number }>
              ).map((tab) => {
                const active = liveTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setLiveTab(tab.id)}
                    className={`relative px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      active ? 'text-[var(--foreground)]' : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="overview-live-tab"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 rounded-lg bg-[var(--surface)] border border-[var(--border)] shadow-xs"
                      />
                    )}
                    <AnimatedIconsax
                      name={tab.icon}
                      size={12}
                      className={active ? 'relative z-10 text-[var(--accent)]' : 'relative z-10'}
                    />
                    <span className="relative z-10">{tab.label}</span>
                    {tab.count && tab.count > 0 ? (
                      <span className="relative z-10 px-1 rounded-full bg-amber-500/20 text-amber-400 text-[9px]">
                        {tab.count}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          }
        >
          <AnimatePresence mode="wait">
            {liveTab === 'feed' && (
              <motion.div
                key="feed"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={SPRING_SNAPPY}
                className="flex-1 flex flex-col justify-between gap-3"
              >
                {combinedLogs.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[var(--muted)]">
                    Aguardando eventos ao vivo do bot...
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-[360px] overflow-y-auto pr-1">
                    {combinedLogs.map((log) => (
                      <button
                        key={log.id}
                        type="button"
                        onClick={() => go('logs')}
                        className="w-full text-left p-2.5 rounded-xl bg-[var(--surface-secondary)]/55 border border-[var(--border)] hover:border-[var(--accent)]/40 transition flex items-start justify-between gap-2.5 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[var(--foreground)] line-clamp-1">
                            {log.title}
                          </div>
                          <div className="text-[10px] text-[var(--muted)] truncate mt-0.5">
                            {log.groupName || 'Workspace'} · {log.actorName || 'Sistema'}
                          </div>
                        </div>
                        <span className="text-[10px] font-mono text-[var(--muted)] shrink-0">
                          {new Date(log.createdAt).toLocaleTimeString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => go('logs')}
                    className="text-[11px] font-bold text-[var(--accent)] hover:underline cursor-pointer inline-flex items-center gap-1"
                  >
                    <span>Ver Auditoria Completa</span>
                    <AnimatedIconsax name="arrowRight" size={12} />
                  </button>
                </div>
              </motion.div>
            )}

            {liveTab === 'inbox' && (
              <motion.div
                key="inbox"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={SPRING_SNAPPY}
              >
                <PanelInboxPanel compact embedded />
              </motion.div>
            )}

            {liveTab === 'pending' && (
              <motion.div
                key="pending"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={SPRING_SNAPPY}
                className="space-y-3"
              >
                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => go('reviews', { subTab: 'presentations', filter: 'PENDING' })}
                    className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 font-bold text-center cursor-pointer"
                  >
                    {pres.pending} Pendentes
                  </button>
                  <button
                    type="button"
                    onClick={() => go('reviews', { subTab: 'presentations', filter: 'APPROVED' })}
                    className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-bold text-center cursor-pointer"
                  >
                    {pres.approved} Aprovados
                  </button>
                  <button
                    type="button"
                    onClick={() => go('reviews', { subTab: 'reviews' })}
                    className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 font-bold text-center cursor-pointer"
                  >
                    {mod.pendingReviews} Revisões
                  </button>
                </div>

                {pres.pendingPreview.length === 0 ? (
                  <div className="p-6 rounded-xl bg-[var(--surface-secondary)]/45 border border-[var(--border)] text-center text-xs text-[var(--muted)]">
                    Tudo limpo! Nenhuma apresentação pendente aguardando revisão.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
                    {pres.pendingPreview.map((pm) => (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() =>
                          pm.groupId
                            ? go('groups', { openGroupId: pm.groupId, subTab: 'intro' })
                            : go('reviews', { subTab: 'presentations', filter: 'PENDING' })
                        }
                        className="w-full text-left p-2.5 rounded-xl bg-[var(--surface-secondary)]/55 border border-[var(--border)] hover:border-[var(--accent)]/40 cursor-pointer flex items-center justify-between gap-2 transition"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[var(--foreground)] truncate">
                            {pm.memberName || pm.memberPhone || 'Novo membro'}
                          </div>
                          <div className="text-[10px] text-[var(--muted)] truncate">{pm.groupName}</div>
                        </div>
                        {pm.deadlineAt && (
                          <span className="text-[10px] font-mono text-amber-400 shrink-0">
                            {new Date(pm.deadlineAt).toLocaleTimeString('pt-BR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}

                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => go('reviews', { subTab: 'presentations' })}
                    className="text-[11px] font-bold text-[var(--accent)] hover:underline cursor-pointer inline-flex items-center gap-1"
                  >
                    <span>Abrir Fila de Triagem</span>
                    <AnimatedIconsax name="arrowRight" size={12} />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </HeroSurfaceCard>
      </div>
    </div>
  );
}
