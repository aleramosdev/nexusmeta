import { useEffect, useState } from 'react';
import { Button } from '@heroui/react';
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
import { SectionGuideBanner } from '@/components/SectionGuideBanner';
import type { AppTab, DeepNavigationTarget, OverviewSummary } from '@/types';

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
    reviewsTick,
    workflowsTick,
    groupsSyncedTick,
    webhooksTick,
  } = useAuth();
  const [summary, setSummary] = useState<OverviewSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ overview: OverviewSummary }>('/api/overview');
      setSummary(res.overview);
    } catch (err: any) {
      setError(err?.message || 'Erro ao carregar telemetria do workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [tenant?.id, reviewsTick, workflowsTick, groupsSyncedTick, webhooksTick]);

  const combinedLogs = [...realtimeLogs, ...(summary?.recentLogs || [])]
    .filter((item, idx, self) => self.findIndex((t) => t.id === item.id) === idx)
    .slice(0, 12);

  const go = (tab: AppTab, target?: DeepNavigationTarget) => {
    if (target?.openSecurityModal && onOpenSecurityModal) {
      onOpenSecurityModal();
      return;
    }
    onNavigate(tab, target);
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
  const bl = summary?.blacklist || {
    localPhones: 0,
    localDdis: 0,
    localWhitelist: 0,
    localTotal: 0,
    universalBlacklist: 0,
    universalWhitelist: 0,
  };
  const auto = summary?.automation;
  const sec = summary?.securityAndApi;
  const pb = summary?.groupsSummary.protectionsBreakdown;

  const setupIncomplete =
    chipsConn === 0 || !sec?.aiReady || grpUsed === 0 || !tenant?.globalSettings?.onboarding?.completedAt;

  const kpiCards: Array<{
    label: string;
    value: React.ReactNode;
    suffix?: string;
    hint: string;
    icon: IconsaxName;
    tab: AppTab;
    target?: DeepNavigationTarget;
    tone?: string;
  }> = [
    {
      label: '01 · Chips Online',
      value: <CountingNumber number={chipsConn} />,
      suffix: `/ ${chipsUsed}`,
      hint: `Limite do plano: ${chipsMax} chip(s) · Clique p/ gerenciar`,
      icon: 'mobileProg',
      tab: 'multichip',
      target: { subTab: 'fleet' },
    },
    {
      label: '02 · Grupos & Comunidades',
      value: <NumberPopIn value={grpUsed} />,
      suffix: `(${commUsed} com.)`,
      hint: `Admin em ${grpAdmin} • ${summary?.groupsSummary.totalParticipants || 0} membros`,
      icon: 'people',
      tab: 'groups',
    },
    {
      label: '03 · Apresentações Pendentes',
      value: <NumberPopIn value={pres.pending} />,
      hint: `${pres.approved} aprovados • ${pres.exempt} isentos • ${pres.warned} avisados`,
      icon: 'userTick',
      tab: 'reviews',
      target: { subTab: 'presentations', filter: 'PENDING' },
      tone: pres.pending > 0 ? 'text-amber-400' : undefined,
    },
    {
      label: '04 · Economia Banco Universal',
      value: <NumberPopIn value={Number(mod.tokensSaved).toLocaleString('pt-BR')} />,
      suffix: 'tokens',
      hint: `${mod.totalCacheHits} reuso(s) em 0ms (${mod.totalHashes} hashes)`,
      icon: 'flash',
      tab: 'reviews',
      target: { subTab: 'hashes' },
    },
    {
      label: '05 · Fila Revisão Manual (REV)',
      value: <NumberPopIn value={mod.pendingReviews} />,
      hint: `${mod.approvedHashes} hashes livres • ${mod.blockedHashes} bloqueados`,
      icon: 'shieldSecurity',
      tab: 'reviews',
      target: { subTab: 'reviews' },
      tone: mod.pendingReviews > 0 ? 'text-rose-400' : undefined,
    },
    {
      label: '06 · Mutes & Strikes Ativos',
      value: <NumberPopIn value={mod.activeMutes + mod.activeStrikes} />,
      suffix: `(${mod.activeMutes}M / ${mod.activeStrikes}S)`,
      hint: 'Advertências e silenciamentos em vigor · Ver tabela',
      icon: 'warning',
      tab: 'reviews',
      target: { subTab: 'penalties' },
    },
    {
      label: '07 · Listas Bloqueio, DDD & DDI',
      value: <NumberPopIn value={bl.localTotal + bl.universalBlacklist} />,
      hint: `${bl.localPhones} locais • ${bl.localDdis} DDIs • ${bl.universalBlacklist} universais`,
      icon: 'shieldCross',
      tab: 'reviews',
      target: { subTab: 'lists' },
    },
    {
      label: '08 · Integrações & Fluxos',
      value: <NumberPopIn value={auto?.workflowsActive ?? 0} />,
      suffix: `/ ${auto?.workflowsTotal ?? 0} fluxos`,
      hint: `${auto?.outboundWebhooksActive ?? 0} webhooks saída • ${auto?.scheduledMessagesActive ?? 0} agendas`,
      icon: 'cpu',
      tab: 'integrations',
      target: { subTab: 'workflows' },
    },
  ];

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
    { label: 'Modo Noturno', count: pb?.nightModeEnabled ?? 0, icon: 'moon', tab: 'groups', target: { filter: 'ADMIN' } },
    { label: 'IA nos Grupos', count: pb?.aiEnabled ?? 0, icon: 'magic', tab: 'ai' },
    { label: 'PDFs & Estudos', count: grpAdmin, icon: 'book', tab: 'library_studies' },
    { label: 'Bloqueio DDI', count: pb?.blockInternational ?? 0, icon: 'global', tab: 'reviews', target: { subTab: 'lists' } },
    { label: 'Blacklist Univ.', count: pb?.enforceBlacklist ?? 0, icon: 'shieldCross', tab: 'reviews', target: { subTab: 'lists' } },
    { label: 'Modo X9', count: pb?.x9Enabled ?? 0, icon: 'eye', tab: 'groups', target: { filter: 'ADMIN' } },
    { label: 'Economia Gold', count: pb?.economyEnabled ?? 0, icon: 'coin', tab: 'groups', target: { filter: 'ADMIN' } },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="01 · Centro de Controle & Telemetria Total"
        description="01.1 · Visão unificada de todo o sistema. Clique em qualquer cartão, alerta, chip, comunidade, grupo ou log para abrir exatamente a sessão correspondente."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {onOpenOnboarding && (
              <RippleButton variant="secondary" onClick={onOpenOnboarding}>
                <AnimatedIconsax name="magic" size={15} />
                <span>Configuração Guiada</span>
              </RippleButton>
            )}
            <Button
              size="sm"
              variant="secondary"
              onPress={loadData}
              className="m-btn rounded-[10px] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-secondary)] text-xs font-medium"
            >
              <AnimatedIconsax name="refresh" size={15} spinning={loading} />
              <TextStatesSwap text={loading ? 'Sincronizando...' : 'Atualizar Tudo'} />
            </Button>
          </div>
        }
      />

      <SectionGuideBanner
        title="01 · Começando no NexusWA (Passo 1 de 4)"
        summary="Acompanhe aqui se seus chips estão online, aprove apresentações pendentes e responda mensagens recebidas no privado ou nos grupos."
        faqCategory="Primeiros Passos"
        icon="cpuSetting"
        steps={[
          { title: '1. Conecte um Chip (Aba 02)', detail: 'Escaneie o QR Code ou código de pareamento para ativar o robô.' },
          { title: '2. Sincronize Grupos (Aba 04)', detail: 'Importe suas comunidades e ligue Apresentação ou Blindagem.' },
          { title: '3. Ative Automações', detail: 'Use Modo Fácil para ajustes rápidos ou Modo Avançado para n8n e Webhooks.' },
        ]}
        onNavigate={go}
      />

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400 flex items-center justify-between gap-3">
          <span>{error}</span>
          <Button size="sm" variant="secondary" onPress={loadData}>
            Tentar novamente
          </Button>
        </div>
      )}

      {/* BANNER ASSISTENTE DE CONFIGURAÇÃO SE INCOMPLETO */}
      {summary && setupIncomplete && onOpenOnboarding && (
        <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--accent)]/40 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent)]/15 border border-[var(--accent)]/30 flex items-center justify-center text-[var(--accent)] shrink-0">
              <AnimatedIconsax name="cpuSetting" size={20} variant="Bulk" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="text-sm font-bold text-[var(--foreground)]">
                Complete a Configuração Assistida em Ordem Sequencial
              </div>
              <div className="text-xs text-[var(--muted)] flex flex-wrap items-center gap-3">
                <span className={chipsConn > 0 ? 'text-emerald-400 font-semibold' : ''}>
                  {chipsConn > 0 ? 'OK' : 'Pendente'} · 02 Chip WhatsApp
                </span>
                <span className={sec?.aiReady ? 'text-emerald-400 font-semibold' : ''}>
                  {sec?.aiReady ? 'OK' : 'Pendente'} · 03 Agente IA
                </span>
                <span className={grpUsed > 0 ? 'text-emerald-400 font-semibold' : ''}>
                  {grpUsed > 0 ? 'OK' : 'Pendente'} · 04 Comunidades &amp; Grupos
                </span>
              </div>
            </div>
          </div>
          <RippleButton onClick={onOpenOnboarding}>
            <AnimatedIconsax name="arrowRight" size={15} />
            <span>Abrir Assistente Passo a Passo</span>
          </RippleButton>
        </div>
      )}

      {/* PILHA DE ALERTAS ACIONÁVEIS */}
      {summary && summary.alerts.length > 0 && (
        <div className="space-y-2">
          {summary.alerts.map((al) => {
            const sevStyles =
              al.severity === 'critical'
                ? 'bg-rose-500/10 border-rose-500/40 text-rose-300'
                : al.severity === 'warn'
                  ? 'bg-amber-500/10 border-amber-500/40 text-amber-300'
                  : 'bg-cyan-500/10 border-cyan-500/35 text-cyan-300';
            return (
              <div
                key={al.id}
                onClick={() =>
                  go(al.tab, {
                    subTab: al.subTab,
                    openSecurityModal: al.openSecurityModal,
                  })
                }
                className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:brightness-110 transition ${sevStyles}`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <AnimatedIconsax
                    name={al.severity === 'info' ? 'notification' : 'warning'}
                    size={18}
                    className="shrink-0 mt-0.5"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--foreground)]">{al.title}</div>
                    <div className="text-[11px] text-[var(--muted)]">{al.description}</div>
                  </div>
                </div>
                <span className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px] font-semibold text-[var(--foreground)] shrink-0 inline-flex items-center gap-1.5">
                  <span>{al.actionLabel}</span>
                  <AnimatedIconsax name="arrowRight" size={12} />
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* CONSUMO DO PLANO & QUOTAS CLICÁVEIS */}
      {summary && (
        <HeroSurfaceCard
          title={`Consumo do Plano: ${summary.planUsage.planName} (${summary.planUsage.subscriptionStatus})`}
          description={
            summary.planUsage.trialDaysLeft !== null && summary.planUsage.subscriptionStatus === 'TRIAL'
              ? `Teste gratuito expira em ${summary.planUsage.trialDaysLeft} dia(s)`
              : `${summary.billingSummary.paymentsCount} pagamento(s) • R$ ${summary.billingSummary.totalApprovedBrl
                  .toFixed(2)
                  .replace('.', ',')} faturado`
          }
          icon="wallet"
          headerAction={
            <button
              type="button"
              onClick={() => go('billing')}
              className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer inline-flex items-center gap-1 shrink-0"
            >
              <span>Gerenciar Assinatura &amp; Faturas</span>
              <AnimatedIconsax name="arrowRight" size={13} />
            </button>
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <button
              type="button"
              onClick={() => go('multichip')}
              className="text-left p-3 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] hover:border-[var(--accent)]/40 cursor-pointer space-y-2 transition"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">Chips WhatsApp</span>
                <span className="font-mono text-[var(--accent)]">
                  {chipsUsed} / {chipsMax}
                </span>
              </div>
              <AnimatedProgress value={chipsUsed} max={chipsMax} />
              <div className="text-[11px] text-[var(--muted)]">{chipsConn} conectado(s) online</div>
            </button>

            <button
              type="button"
              onClick={() => go('groups')}
              className="text-left p-3 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] hover:border-[var(--accent)]/40 cursor-pointer space-y-2 transition"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">Grupos Gerenciados</span>
                <span className="font-mono text-[var(--accent)]">
                  {grpUsed} / {grpMax}
                </span>
              </div>
              <AnimatedProgress value={grpUsed} max={grpMax} />
              <div className="text-[11px] text-[var(--muted)]">
                {grpAdmin} admin • {grpLocked} fechado(s)
              </div>
            </button>

            <button
              type="button"
              onClick={() => go('groups', { filter: 'COMMUNITIES' })}
              className="text-left p-3 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] hover:border-[var(--accent)]/40 cursor-pointer space-y-2 transition"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">Comunidades</span>
                <span className="font-mono text-[var(--accent)]">
                  {commUsed} / {commMax}
                </span>
              </div>
              <AnimatedProgress value={commUsed} max={commMax} />
              <div className="text-[11px] text-[var(--muted)]">{commStaff} com Grupo Staff vinculado</div>
            </button>

            <button
              type="button"
              onClick={() => go('ai')}
              className="text-left p-3 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] hover:border-[var(--accent)]/40 cursor-pointer space-y-2 transition"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">Operações IA (Mês)</span>
                <span className="font-mono text-[var(--accent)]">
                  {aiUsed} / {aiLimit}
                </span>
              </div>
              <AnimatedProgress value={aiUsed} max={aiLimit} />
              <div className="text-[11px] text-[var(--muted)]">
                {aiByok ? 'BYOK Própria Ativa' : 'Usando cota/chave global'} ·{' '}
                {summary.planUsage.ai.vaultProvidersCount} no cofre
              </div>
            </button>
          </div>
        </HeroSurfaceCard>
      )}

      {/* 8 CARTÕES DE KPI CLICÁVEIS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {kpiCards.map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => go(kpi.tab, kpi.target)}
            className="m-card-link text-left p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)]/45 hover:bg-[var(--surface-secondary)]/35 cursor-pointer group transition"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[var(--muted)]">{kpi.label}</span>
              <div className="w-7 h-7 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-center text-[var(--muted)] group-hover:text-[var(--accent)] transition-colors">
                <AnimatedIconsax name={kpi.icon} size={15} />
              </div>
            </div>
            <div
              className={`text-2xl font-bold tracking-tight mt-2.5 flex items-baseline gap-1.5 ${
                kpi.tone || 'text-[var(--foreground)]'
              }`}
            >
              {kpi.value}
              {kpi.suffix && <span className="text-xs font-medium text-[var(--muted)]">{kpi.suffix}</span>}
            </div>
            <div className="text-[11px] text-[var(--muted)] mt-1 truncate">{kpi.hint}</div>
          </button>
        ))}
      </div>

      {/* FROTA DE CHIPS + MATRIZ DE PROTEÇÕES E GRUPOS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Esquerda: Frota Multi-Chip */}
        <HeroSurfaceCard
          className="lg:col-span-5"
          title={`Frota Multi-Chip (${summary?.instances.length ?? 0})`}
          icon="mobileProg"
          headerAction={
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => go('multichip', { subTab: 'explorer' })}
                className="text-[11px] text-[var(--muted)] hover:text-[var(--accent)] cursor-pointer"
              >
                API Explorer
              </button>
              <button
                type="button"
                onClick={() => go('multichip', { subTab: 'fleet' })}
                className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
              >
                Gerenciar Frota
              </button>
            </div>
          }
        >

          <div className="space-y-2.5">
            {(summary?.instances || []).length === 0 ? (
              <button
                type="button"
                onClick={() => go('multichip')}
                className="w-full p-5 rounded-xl border border-dashed border-[var(--border)] text-center text-xs text-[var(--muted)] hover:border-[var(--accent)]/50 cursor-pointer"
              >
                Nenhum chip cadastrado ainda. Clique aqui para adicionar seu primeiro aparelho WhatsApp.
              </button>
            ) : (
              summary?.instances.map((inst) => (
                <button
                  key={inst.id}
                  type="button"
                  onClick={() => go('multichip', { subTab: 'fleet' })}
                  className="w-full text-left p-3 rounded-xl bg-[var(--surface-secondary)]/55 border border-[var(--border)] hover:border-[var(--accent)]/40 cursor-pointer space-y-2 transition"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          inst.status === 'connected'
                            ? 'bg-emerald-400'
                            : inst.status === 'connecting' || inst.status === 'qr_ready'
                              ? 'bg-amber-400 animate-pulse'
                              : 'bg-rose-500'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--foreground)] truncate">
                          {inst.name}{' '}
                          <span className="text-[10px] font-mono text-[var(--muted)]">({inst.role})</span>
                        </div>
                        <div className="text-[11px] text-[var(--muted)] truncate">
                          {inst.userPhone ? `+${inst.userPhone}` : inst.error || 'Aguardando leitura QR'}
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-[var(--muted)] shrink-0">
                      {inst.dailySentCount}/{inst.dailyLimit} msgs
                    </span>
                  </div>
                  <AnimatedProgress value={inst.dailySentCount} max={Math.max(1, inst.dailyLimit)} />
                </button>
              ))
            )}
          </div>
        </HeroSurfaceCard>

        {/* Direita: Matriz de Proteções + Top Grupos Clicáveis */}
        <HeroSurfaceCard
          className="lg:col-span-7"
          title="Cobertura de Proteções & Grupos Principais"
          icon="shieldTick"
          headerAction={
            <button
              type="button"
              onClick={() => go('groups')}
              className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer shrink-0"
            >
              Ver Todos os Grupos
            </button>
          }
        >
          <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {protectionTiles.map((tile) => (
              <button
                key={tile.label}
                type="button"
                onClick={() => go(tile.tab, tile.target)}
                className="p-2.5 rounded-xl bg-[var(--surface-secondary)]/55 border border-[var(--border)] hover:border-[var(--accent)]/40 text-left cursor-pointer transition flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <AnimatedIconsax name={tile.icon} size={13} className="text-[var(--accent)] shrink-0" />
                  <span className="text-[11px] font-medium text-[var(--muted)] truncate">{tile.label}</span>
                </div>
                <span className="text-xs font-bold font-mono text-[var(--foreground)]">{tile.count}</span>
              </button>
            ))}
          </div>

          <div className="space-y-1.5 pt-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              Acesso Direto à Configuração Avançada de Grupos
            </div>
            {(summary?.groupsSummary.topGroups || []).length === 0 ? (
              <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/40 border border-[var(--border)] text-xs text-[var(--muted)]">
                Nenhum grupo sincronizado ainda.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {summary?.groupsSummary.topGroups.slice(0, 6).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => go('groups', { openGroupId: g.id })}
                    className="p-2.5 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] hover:border-[var(--accent)]/45 text-left cursor-pointer transition flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--foreground)] truncate">{g.name}</div>
                      <div className="text-[10px] text-[var(--muted)] truncate">
                        {g.communityName || 'Avulso'} • {g.participantsCount} membros •{' '}
                        {g.botIsAdmin ? 'Admin' : 'Usuário'}
                      </div>
                    </div>
                    <AnimatedIconsax name="setting" size={14} className="text-[var(--muted)] shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
          </div>
        </HeroSurfaceCard>
      </div>

      {/* 3 COLUNAS OPERACIONAIS: COMUNIDADES | APRESENTAÇÕES | AUTOMAÇÕES, SEGURANÇA & APIS */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Comunidades */}
        <HeroSurfaceCard
          title={`Comunidades (${summary?.communities.length ?? 0})`}
          icon="people"
          headerAction={
            <button
              type="button"
              onClick={() => go('groups', { filter: 'COMMUNITIES' })}
              className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer shrink-0"
            >
              Abrir Lista
            </button>
          }
        >
          {(summary?.communities || []).length === 0 ? (
            <button
              type="button"
              onClick={() => go('groups', { filter: 'COMMUNITIES' })}
              className="w-full p-4 rounded-xl border border-dashed border-[var(--border)] text-xs text-[var(--muted)] hover:border-[var(--accent)]/40 cursor-pointer"
            >
              Nenhuma comunidade criada ainda. Clique para criar ou sincronizar.
            </button>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {summary?.communities.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => go('groups', { openCommunityId: c.id })}
                  className="w-full text-left p-2.5 rounded-xl bg-[var(--surface-secondary)]/55 border border-[var(--border)] hover:border-[var(--accent)]/40 cursor-pointer flex items-center justify-between gap-2 transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--foreground)] truncate">{c.name}</div>
                    <div className="text-[10px] text-[var(--muted)] truncate">
                      {c.groupsCount} grupo(s) • Staff: {c.adminGroupName || 'Não definido'}
                    </div>
                  </div>
                  <AnimatedIconsax name="arrowRight" size={14} className="text-[var(--muted)] shrink-0" />
                </button>
              ))}
            </div>
          )}
        </HeroSurfaceCard>

        {/* Apresentações Pendentes */}
        <HeroSurfaceCard
          title={`Apresentações (${pres.pending} pendentes)`}
          icon="userTick"
          headerAction={
            <button
              type="button"
              onClick={() => go('reviews', { subTab: 'presentations', filter: 'PENDING' })}
              className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer shrink-0"
            >
              Gerenciar Fila
            </button>
          }
        >
          <div className="space-y-3">

          <div className="grid grid-cols-3 gap-1.5 text-[10px]">
            <button
              type="button"
              onClick={() => go('reviews', { subTab: 'presentations', filter: 'PENDING' })}
              className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-300 font-bold text-center cursor-pointer"
            >
              {pres.pending} Pendentes
            </button>
            <button
              type="button"
              onClick={() => go('reviews', { subTab: 'presentations', filter: 'APPROVED' })}
              className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 font-bold text-center cursor-pointer"
            >
              {pres.approved} Aprovados
            </button>
            <button
              type="button"
              onClick={() => go('reviews', { subTab: 'presentations', filter: 'EXEMPT' })}
              className="p-2 rounded-lg bg-cyan-500/10 border border-cyan-500/25 text-cyan-300 font-bold text-center cursor-pointer"
            >
              {pres.exempt} Veteranos
            </button>
          </div>

          {pres.pendingPreview.length === 0 ? (
            <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/40 border border-[var(--border)] text-xs text-[var(--muted)]">
              Nenhum membro aguardando apresentação no momento.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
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
          </div>
        </HeroSurfaceCard>

        {/* Automações, Segurança & APIs */}
        <HeroSurfaceCard
          title="Automações, Segurança & APIs"
          icon="cpu"
          headerAction={
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => go('commands', { subTab: 'modules' })}
                className="text-xs font-semibold text-emerald-400 hover:underline cursor-pointer"
              >
                Central Modular
              </button>
              <button
                type="button"
                onClick={() => go('commands')}
                className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
              >
                Comandos
              </button>
            </div>
          }
        >
          <div className="space-y-3">

          <div className="grid grid-cols-2 gap-2 text-xs">
            <button
              type="button"
              onClick={() => go('commands')}
              className="p-2.5 rounded-xl bg-[var(--surface-secondary)]/55 border border-[var(--border)] hover:border-[var(--accent)]/40 text-left cursor-pointer transition"
            >
              <div className="text-[10px] text-[var(--muted)]">Comandos Ativos</div>
              <div className="text-sm font-bold text-[var(--foreground)] mt-0.5">
                {auto?.commandsEnabled ?? 0} / {auto?.commandsTotal ?? 0}
              </div>
              <div className="text-[10px] text-[var(--muted)]">{auto?.commandsCustom ?? 0} personalizados</div>
            </button>

            <button
              type="button"
              onClick={() => go('workflows')}
              className="p-2.5 rounded-xl bg-[var(--surface-secondary)]/55 border border-[var(--border)] hover:border-[var(--accent)]/40 text-left cursor-pointer transition"
            >
              <div className="text-[10px] text-[var(--muted)]">Automações n8n</div>
              <div className="text-sm font-bold text-[var(--foreground)] mt-0.5">
                {auto?.workflowsExecutions ?? 0} exec.
              </div>
              <div className="text-[10px] text-[var(--muted)]">
                {auto?.workflowErrors7d ?? 0} erro(s) nos últimos 7d
              </div>
            </button>

            <button
              type="button"
              onClick={() => go('webhooks', { subTab: 'outbound' })}
              className="p-2.5 rounded-xl bg-[var(--surface-secondary)]/55 border border-[var(--border)] hover:border-[var(--accent)]/40 text-left cursor-pointer transition"
            >
              <div className="text-[10px] text-[var(--muted)]">Webhooks &amp; Triggers</div>
              <div className="text-sm font-bold text-[var(--foreground)] mt-0.5">
                {(auto?.outboundWebhooksActive ?? 0) + (auto?.inboundWebhooksActive ?? 0)} ativos
              </div>
              <div className="text-[10px] text-[var(--muted)]">
                {auto?.inboundWebhookHits ?? 0} hits recebidos
              </div>
            </button>

            <button
              type="button"
              onClick={() => go('webhooks', { subTab: 'api_keys' })}
              className="p-2.5 rounded-xl bg-[var(--surface-secondary)]/55 border border-[var(--border)] hover:border-[var(--accent)]/40 text-left cursor-pointer transition"
            >
              <div className="text-[10px] text-[var(--muted)]">Gateway API Keys</div>
              <div className="text-sm font-bold text-[var(--foreground)] mt-0.5">
                {sec?.apiKeysCount ?? 0} chaves
              </div>
              <div className="text-[10px] text-[var(--muted)]">{sec?.oauthClientsCount ?? 0} apps OAuth</div>
            </button>
          </div>

          <button
            type="button"
            onClick={() => (onOpenSecurityModal ? onOpenSecurityModal() : go('overview', { openSecurityModal: true }))}
            className="w-full p-3 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)] hover:border-[var(--accent)]/45 text-left cursor-pointer flex items-center justify-between gap-2 transition"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AnimatedIconsax
                name="shieldSecurity"
                size={16}
                className={sec?.twoFactorEnabled ? 'text-emerald-400 shrink-0' : 'text-amber-400 shrink-0'}
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--foreground)] truncate">
                  2FA {sec?.twoFactorEnabled ? `Ativo (${sec.twoFactorMethod.toUpperCase()})` : 'Desativado'} ·{' '}
                  {sec?.activeSessionsCount ?? 0} sessões
                </div>
                <div className="text-[10px] text-[var(--muted)] truncate">
                  Alertas WhatsApp: {sec?.alertsEnabled && sec?.alertWhatsappPhone ? sec.alertWhatsappPhone : 'Pendente'}
                </div>
              </div>
            </div>
            <AnimatedIconsax name="setting" size={14} className="text-[var(--muted)] shrink-0" />
          </button>

          {(auto?.scheduledPreview || []).length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Mensagens Agendadas ({auto?.scheduledMessagesActive}/{auto?.scheduledMessagesTotal})
              </div>
              {auto?.scheduledPreview.slice(0, 3).map((sch) => (
                <button
                  key={sch.id}
                  type="button"
                  onClick={() =>
                    sch.groupId
                      ? go('groups', { openGroupId: sch.groupId, subTab: 'engagement' })
                      : go('groups')
                  }
                  className="w-full text-left px-2.5 py-1.5 rounded-lg bg-[var(--surface-secondary)]/45 border border-[var(--border)] hover:border-[var(--accent)]/40 text-[11px] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="truncate font-medium">
                    [{sch.scheduleTime}] {sch.title} · {sch.groupName}
                  </span>
                  <AnimatedIconsax name="clock" size={12} className="text-[var(--muted)] shrink-0" />
                </button>
              ))}
            </div>
          )}
          </div>
        </HeroSurfaceCard>
      </div>

      {/* LOGS RECENTES AO VIVO CLICÁVEIS */}
      <HeroSurfaceCard
        title="Auditoria em Tempo Real (Raio-X do Sistema)"
        icon="activity"
        headerAction={
          <button
            type="button"
            onClick={() => go('logs')}
            className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer shrink-0"
          >
            Ver Todos em Raio-X
          </button>
        }
      >

        <div className="divide-y divide-[var(--separator)] max-h-80 overflow-y-auto pr-1">
          {combinedLogs.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--muted)]">
              Nenhum evento registrado ainda para este workspace.
            </div>
          ) : (
            combinedLogs.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => go('logs', { subTab: l.category })}
                className="w-full text-left py-2.5 px-2 rounded-lg hover:bg-[var(--surface-secondary)]/50 flex items-center justify-between gap-3 text-xs cursor-pointer transition"
              >
                <div className="min-w-0">
                  <div className="text-[var(--foreground)] font-medium truncate">{l.title}</div>
                  <div className="text-[11px] text-[var(--muted)] truncate mt-0.5">
                    <span className="font-mono">{l.category}</span>
                    {l.groupName ? ` · ${l.groupName}` : ''}
                    {l.actionTaken ? ` · Ação: ${l.actionTaken}` : ''}
                  </div>
                </div>
                <span className="text-[11px] font-mono text-[var(--muted)] shrink-0">
                  {new Date(l.createdAt).toLocaleTimeString('pt-BR')}
                </span>
              </button>
            ))
          )}
        </div>
      </HeroSurfaceCard>

      {/* 01.8 ANALYTICS EXECUTIVO & HEATMAP 24x7 */}
      <ExecutiveAnalyticsPanel />

      {/* 01.9 CAIXA DE ENTRADA DO BOT (PV & RESPOSTAS) */}
      <PanelInboxPanel compact />
    </div>
  );
}
