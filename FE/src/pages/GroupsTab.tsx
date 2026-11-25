import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard, AnimatedDialog } from '@/components/animate-ui/components/AnimatedPrimitives';
import { GradientText } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { SectionGuideBanner } from '@/components/SectionGuideBanner';
import { formatLiveClockInTimezone, NIGHT_TIMEZONE_OPTIONS } from '@/constants/timezones';
import {
  GroupAdvancedModal,
  type GroupSectionId,
  type RevokeReportState,
} from '@/components/modals/GroupAdvancedModal';
import { CommunityAdvancedModal } from '@/components/modals/CommunityAdvancedModal';
import { AiConfigAdvisorModal, type AiAdvisorTarget } from '@/components/modals/AiConfigAdvisorModal';
import { CommunitiesTreeView } from '@/components/groups/CommunitiesTreeView';
import { GroupCardsGrid } from '@/components/groups/GroupCardsGrid';
import { BulkActionBar } from '@/components/groups/BulkActionBar';
import { GroupIdentityStudioModal } from '@/components/groups/GroupIdentityStudioModal';
import { SecurityAndReportsPanel } from '@/components/groups/SecurityAndReportsPanel';
import type {
  AppTab,
  Community,
  DeepNavigationTarget,
  GroupCategory,
  SavedGroupPreset,
  UpcomingGroupEvent,
  WhatsAppGroup,
  WhatsAppInstance,
} from '@/types';

function formatMinutesUntil(mins: number): string {
  if (mins <= 1) return 'agora';
  if (mins < 60) return `em ${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `em ${h}h ${m}m` : `em ${h}h`;
}

type GroupsSubTab = 'COMMUNITIES' | 'ADMIN' | 'LINKS' | 'MEMBER' | 'SECURITY';

export function GroupsTab({
  onNavigate,
  initialTarget,
  onConsumeTarget,
}: {
  onNavigate?: (tab: AppTab, target?: DeepNavigationTarget) => void;
  initialTarget?: DeepNavigationTarget | null;
  onConsumeTarget?: () => void;
}) {
  const { groupsSyncedTick, tenant, refreshSession } = useAuth();
  const [communities, setCommunities] = useState<Community[]>([]);
  const [groups, setGroups] = useState<WhatsAppGroup[]>([]);
  const [instances, setInstances] = useState<WhatsAppInstance[]>([]);
  const [presets, setPresets] = useState<SavedGroupPreset[]>([]);

  const [botTimezone, setBotTimezone] = useState<string>(
    (tenant?.globalSettings as any)?.defaultTimezone || 'America/Sao_Paulo'
  );
  const [liveClock, setLiveClock] = useState<string>(() =>
    formatLiveClockInTimezone((tenant?.globalSettings as any)?.defaultTimezone || 'America/Sao_Paulo')
  );
  const [savingTz, setSavingTz] = useState(false);

  useEffect(() => {
    const tz = (tenant?.globalSettings as any)?.defaultTimezone;
    if (tz) setBotTimezone(tz);
  }, [(tenant?.globalSettings as any)?.defaultTimezone]);

  useEffect(() => {
    setLiveClock(formatLiveClockInTimezone(botTimezone));
    const timer = setInterval(() => {
      setLiveClock(formatLiveClockInTimezone(botTimezone));
    }, 1000);
    return () => clearInterval(timer);
  }, [botTimezone]);

  const handleTimezoneChange = async (nextTz: string) => {
    setBotTimezone(nextTz);
    setSavingTz(true);
    try {
      await apiFetch('/api/groups/global-settings', {
        method: 'PATCH',
        body: JSON.stringify({ defaultTimezone: nextTz }),
      });
      await refreshSession?.();
      setFeedback({
        type: 'ok',
        text: `Fuso horário oficial do bot sincronizado para ${nextTz} (${formatLiveClockInTimezone(nextTz)}).`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao salvar fuso horário do bot.' });
    } finally {
      setSavingTz(false);
    }
  };

  const [subTab, setSubTab] = useState<GroupsSubTab>('ADMIN');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [busyGroupId, setBusyGroupId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Modais
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [groupInitialSection, setGroupInitialSection] = useState<GroupSectionId | undefined>(undefined);

  const [commModalOpen, setCommModalOpen] = useState(false);
  const [commModalMode, setCommModalMode] = useState<'create' | 'edit'>('edit');
  const [activeCommunityId, setActiveCommunityId] = useState<string | null>(null);

  const [studioGroup, setStudioGroup] = useState<WhatsAppGroup | null>(null);
  const [advisorTarget, setAdvisorTarget] = useState<AiAdvisorTarget | null>(null);
  const [revokeReport, setRevokeReport] = useState<RevokeReportState | null>(null);
  const [upcomingEvents, setUpcomingEvents] = useState<UpcomingGroupEvent[]>([]);
  const [showAgenda, setShowAgenda] = useState(false);

  const loadData = async () => {
    try {
      const [cRes, gRes, iRes, eRes, pRes] = await Promise.all([
        apiFetch<{ communities: Community[] }>('/api/groups/communities'),
        apiFetch<{ groups: WhatsAppGroup[] }>('/api/groups'),
        apiFetch<{ instances: WhatsAppInstance[] }>('/api/instances'),
        apiFetch<{ events: UpcomingGroupEvent[] }>('/api/groups/upcoming-events').catch(() => ({ events: [] })),
        apiFetch<{ presets: SavedGroupPreset[] }>('/api/groups/presets').catch(() => ({ presets: [] })),
      ]);
      setCommunities(cRes.communities || []);
      setGroups(gRes.groups || []);
      setInstances(iRes.instances || []);
      setUpcomingEvents(eRes.events || []);
      setPresets(pRes.presets || []);
    } catch {
      // Silencia falha transitória
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [groupsSyncedTick]);

  // Navegação profunda
  useEffect(() => {
    if (!initialTarget || loading) return;
    let handled = false;
    if (initialTarget.filter) {
      const f = initialTarget.filter.toUpperCase();
      if (f === 'COMMUNITIES' || f === 'ADMIN' || f === 'LINKS' || f === 'MEMBER' || f === 'SECURITY') {
        setSubTab(f as GroupsSubTab);
        handled = true;
      }
    }
    if (initialTarget.openGroupId && groups.some((g) => g.id === initialTarget.openGroupId)) {
      setActiveGroupId(initialTarget.openGroupId);
      setGroupInitialSection((initialTarget.subTab as GroupSectionId) || 'ops');
      setGroupModalOpen(true);
      handled = true;
    } else if (
      initialTarget.openCommunityId &&
      communities.some((c) => c.id === initialTarget.openCommunityId)
    ) {
      setCommModalMode('edit');
      setActiveCommunityId(initialTarget.openCommunityId);
      setCommModalOpen(true);
      handled = true;
    }
    if (handled || Object.keys(initialTarget).length > 0) {
      onConsumeTarget?.();
    }
  }, [initialTarget, loading, groups.length, communities.length]);

  const handleSyncAll = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        chipsSynced: number;
        totalGroups: number;
        addedGroups?: number;
        updatedGroups?: number;
        removedGroups?: number;
        removedCommunities?: number;
        rateLimited?: boolean;
        warning?: string;
      }>('/api/groups/sync-all', {
        method: 'POST',
      });
      await loadData();
      if (res.rateLimited && res.warning) {
        setFeedback({ type: 'err', text: res.warning });
      } else {
        const details: string[] = [];
        if (res.addedGroups && res.addedGroups > 0) details.push(`+${res.addedGroups} novo(s)`);
        if (res.removedGroups && res.removedGroups > 0) details.push(`-${res.removedGroups} removido(s)`);
        if (res.removedCommunities && res.removedCommunities > 0) {
          details.push(`-${res.removedCommunities} comunidade(s) encerrada(s)`);
        }
        const suffix = details.length > 0 ? ` (${details.join(', ')})` : '';
        setFeedback({
          type: 'ok',
          text: `Sincronização concluída: ${res.totalGroups} grupo(s) ativo(s)${suffix} em ${res.chipsSynced} chip(s).`,
        });
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao sincronizar com o WhatsApp.' });
    } finally {
      setSyncing(false);
    }
  };

  const handleOpenMiniApp = async (g: WhatsAppGroup) => {
    setBusyGroupId(g.id);
    setFeedback(null);
    const popup = window.open('about:blank', '_blank');
    if (popup) popup.opener = null;
    try {
      const res = await apiFetch<{ url: string; expiresInSeconds: number }>('/api/miniapp/issue-for-group', {
        method: 'POST',
        body: JSON.stringify({ groupId: g.id, role: 'ADMIN', expiresInSeconds: 3600 }),
      });
      if (popup && !popup.closed) {
        popup.location.href = res.url;
      } else {
        window.open(res.url, '_blank', 'noopener,noreferrer');
      }
      navigator.clipboard?.writeText(res.url).catch(() => {});
      setFeedback({
        type: 'ok',
        text: `Mini-App Admin aberto para "${g.name}" (link válido por ${Math.round((res.expiresInSeconds || 3600) / 60)} min também copiado).`,
      });
    } catch (err: any) {
      popup?.close();
      setFeedback({ type: 'err', text: err?.message || 'Erro ao gerar link do Mini-App Admin.' });
    } finally {
      setBusyGroupId(null);
    }
  };

  const handleToggleGroupBot = async (g: WhatsAppGroup) => {
    setBusyGroupId(g.id);
    try {
      const nextState = !g.config.botEnabled;
      await apiFetch(`/api/groups/${g.id}/bot-toggle`, {
        method: 'POST',
        body: JSON.stringify({ botEnabled: nextState }),
      });
      setGroups((prev) =>
        prev.map((item) =>
          item.id === g.id ? { ...item, config: { ...item.config, botEnabled: nextState } } : item
        )
      );
      setFeedback({
        type: 'ok',
        text: nextState
          ? `Bot REATIVADO no grupo "${g.name}".`
          : `Bot PAUSADO no grupo "${g.name}" (nenhuma mensagem ou comando automático será disparado nele).`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao alternar status do bot.' });
    } finally {
      setBusyGroupId(null);
    }
  };

  const handleChangeGroupCategory = async (g: WhatsAppGroup, nextCategory: GroupCategory) => {
    setBusyGroupId(g.id);
    try {
      await apiFetch(`/api/groups/${g.id}/classification`, {
        method: 'PATCH',
        body: JSON.stringify({ groupCategory: nextCategory, customTags: g.customTags || [] }),
      });
      setGroups((prev) =>
        prev.map((item) =>
          item.id === g.id
            ? {
                ...item,
                groupCategory: nextCategory,
                config: { ...item.config, groupCategory: nextCategory, groupCategoryManual: true },
              }
            : item
        )
      );
      setFeedback({ type: 'ok', text: `Categoria de "${g.name}" atualizada com sucesso!` });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao atualizar categoria do grupo.' });
    } finally {
      setBusyGroupId(null);
    }
  };

  const handleBulkAction = async (
    action: 'enable_bot' | 'disable_bot' | 'set_category' | 'apply_preset',
    extra?: { groupCategory?: GroupCategory; presetId?: string }
  ) => {
    if (selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await apiFetch<{ updatedCount: number }>('/api/groups/bulk-action', {
        method: 'POST',
        body: JSON.stringify({
          groupIds: selectedIds,
          action,
          ...(extra || {}),
        }),
      });
      await loadData();
      setSelectedIds([]);
      setFeedback({
        type: 'ok',
        text: `Ação em massa aplicada com sucesso em ${res.updatedCount} grupo(s)!`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao executar ação em massa.' });
    } finally {
      setBulkBusy(false);
    }
  };

  const openGroupAdvanced = (groupId: string, section?: GroupSectionId) => {
    setActiveGroupId(groupId);
    setGroupInitialSection(section || 'ops');
    setGroupModalOpen(true);
  };

  const openEditCommunity = (communityId: string) => {
    setCommModalMode('edit');
    setActiveCommunityId(communityId);
    setCommModalOpen(true);
  };

  const openCreateCommunity = () => {
    setCommModalMode('create');
    setActiveCommunityId(null);
    setCommModalOpen(true);
  };

  const isAdminOrOwner = (g: WhatsAppGroup) => Boolean(g.botIsAdmin || g.botRole === 'OWNER');
  const getCategory = (g: WhatsAppGroup): GroupCategory =>
    (g.groupCategory || g.config.groupCategory || (isAdminOrOwner(g) ? 'admin_managed' : 'member_only')) as GroupCategory;

  const linksGroups = useMemo(() => groups.filter((g) => getCategory(g) === 'links_promo'), [groups]);
  const adminManagedGroups = useMemo(
    () => groups.filter((g) => isAdminOrOwner(g) && getCategory(g) !== 'links_promo'),
    [groups]
  );
  const memberOnlyGroups = useMemo(
    () => groups.filter((g) => !isAdminOrOwner(g) && getCategory(g) !== 'links_promo'),
    [groups]
  );

  const query = search.trim().toLowerCase();
  const matchSearch = (g: WhatsAppGroup) =>
    !query ||
    g.name.toLowerCase().includes(query) ||
    g.groupJid.toLowerCase().includes(query) ||
    (g.communityName || '').toLowerCase().includes(query);

  const filteredCommunities = useMemo(() => {
    if (!query) return communities;
    return communities.filter(
      (c) =>
        c.name.toLowerCase().includes(query) ||
        (c.waParentJid || '').toLowerCase().includes(query) ||
        (c.adminGroupName || '').toLowerCase().includes(query)
    );
  }, [communities, query]);

  const currentTabGroups = useMemo(() => {
    if (subTab === 'ADMIN') return adminManagedGroups.filter(matchSearch);
    if (subTab === 'LINKS') return linksGroups.filter(matchSearch);
    if (subTab === 'MEMBER') return memberOnlyGroups.filter(matchSearch);
    return groups.filter(matchSearch);
  }, [subTab, adminManagedGroups, linksGroups, memberOnlyGroups, groups, query]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const modalGroupList = currentTabGroups.length > 0 ? currentTabGroups : groups;
  const cardBg = 'bg-[var(--surface)] border-[var(--border)]';

  return (
    <div className="space-y-5">
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">
            <GradientText text="04 · Comunidades & Grupos" />
          </h2>
          <p className="text-xs text-[var(--muted)] mt-1">
            Organização clara em 5 abas: Comunidades em árvore, Grupos Admin, Links/Divulgação, Apenas Participo e Segurança Global (Kill Switch + Denúncias).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs">
            <AnimatedIconsax name="clock" size={15} className="text-[var(--accent)] shrink-0" />
            <span className="font-mono font-bold text-emerald-400 shrink-0">{liveClock}</span>
            <select
              aria-label="Fuso horário oficial do bot"
              value={botTimezone}
              disabled={savingTz}
              onChange={(e) => handleTimezoneChange(e.target.value)}
              className="bg-transparent text-xs text-[var(--foreground)] font-semibold focus:outline-none cursor-pointer max-w-[200px] truncate"
            >
              {NIGHT_TIMEZONE_OPTIONS.map((tz) => (
                <option key={tz.value} value={tz.value} className="bg-[var(--surface)] text-[var(--foreground)]">
                  {tz.label}
                </option>
              ))}
            </select>
          </div>
          {onNavigate && (
            <RippleButton variant="secondary" onClick={() => onNavigate('mcp_setup')}>
              <AnimatedIconsax name="flash" size={15} />
              <span>Auto-Setup MCP</span>
            </RippleButton>
          )}
          <RippleButton variant="secondary" onClick={handleSyncAll} disabled={syncing}>
            <AnimatedIconsax name="refresh" size={15} spinning={syncing} />
            <span>{syncing ? 'Sincronizando...' : 'Sincronizar WhatsApp'}</span>
          </RippleButton>
          <RippleButton onClick={openCreateCommunity}>
            <AnimatedIconsax name="add" size={15} />
            <span>Nova Comunidade</span>
          </RippleButton>
        </div>
      </div>

      <SectionGuideBanner
        title="Painel Organizado por Função + Controle Instantâneo de Segurança"
        summary="Cada grupo agora possui botão liga/desliga direto no card (!bot off/on), classificação inteligente (Admin, Links/Divulgação, Participante), ações em massa e Estúdio de Capa/Descrição IA."
        faqCategory="grupos-comunidades"
        icon="people"
        onNavigate={onNavigate}
        steps={[
          {
            title: '04.1 · Comunidades em Árvore',
            detail: 'Expanda qualquer comunidade para ver o Canal de Avisos, Grupo Staff e Subgrupos vinculados, além de copiar configurações entre comunidades.',
          },
          {
            title: '04.2 & 04.3 · Admin vs. Links/Divulgação',
            detail: 'Seus grupos onde o bot modera ficam separados dos grupos de divulgação/links. Use os checkboxes para pausar, classificar ou aplicar presets em lote.',
          },
          {
            title: '04.5 · Segurança & Kill Switch',
            detail: 'Controle o botão de pânico global (!panico / !botgeral off), resolva denúncias (!reportar) e gerencie Multi-Donos e Inbox.',
          },
        ]}
        zeroTokenTips={[
          'Use o comando !menu dentro do grupo: membros veem o menu de usuário e admins veem o Mini-App administrativo separado.',
          'Gere descrições locais 0-tokens ou salve Presets reutilizáveis ao copiar configurações entre grupos.',
        ]}
      />

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
          }`}
        >
          <div className="flex items-center gap-2">
            <AnimatedIconsax name={feedback.type === 'ok' ? 'tickCircle' : 'warning'} size={16} />
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[11px] opacity-70 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* 5 ABAS PRINCIPAIS SEPARADAS E NUMERADAS */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {(
          [
            {
              id: 'COMMUNITIES' as const,
              step: '04.1',
              title: 'Comunidades',
              count: communities.length,
              hint: 'Visão em árvore + subgrupos',
              accent: 'text-teal-400',
              ring: 'ring-teal-500 border-teal-500/60',
            },
            {
              id: 'ADMIN' as const,
              step: '04.2',
              title: 'Grupos Admin',
              count: adminManagedGroups.length,
              hint: 'Onde gerencio e modero',
              accent: 'text-emerald-400',
              ring: 'ring-emerald-500 border-emerald-500/60',
            },
            {
              id: 'LINKS' as const,
              step: '04.3',
              title: 'Links & Divulgação',
              count: linksGroups.length,
              hint: 'Grupos de promo e links',
              accent: 'text-violet-400',
              ring: 'ring-violet-500 border-violet-500/60',
            },
            {
              id: 'MEMBER' as const,
              step: '04.4',
              title: 'Apenas Participo',
              count: memberOnlyGroups.length,
              hint: 'Sem permissão de Admin',
              accent: 'text-amber-400',
              ring: 'ring-amber-500 border-amber-500/60',
            },
            {
              id: 'SECURITY' as const,
              step: '04.5',
              title: 'Segurança & Inbox',
              count: null,
              hint: 'Kill Switch, Denúncias, PV',
              accent: 'text-rose-400',
              ring: 'ring-rose-500 border-rose-500/60',
            },
          ] as const
        ).map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSubTab(tab.id);
                setSelectedIds([]);
              }}
              className={`text-left p-3.5 rounded-2xl border transition cursor-pointer ${
                active
                  ? `bg-[var(--surface)] ring-1 ${tab.ring}`
                  : 'bg-[var(--surface)] border-[var(--border)] hover:border-[var(--accent)]/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono font-bold text-[var(--muted)]">{tab.step}</span>
                {tab.count !== null && (
                  <span className={`text-lg font-black leading-none ${tab.accent}`}>{tab.count}</span>
                )}
              </div>
              <div className="text-xs font-bold text-[var(--foreground)] mt-1 truncate">{tab.title}</div>
              <div className="text-[10px] text-[var(--muted)] mt-0.5 truncate">{tab.hint}</div>
            </button>
          );
        })}
      </div>

      {/* BARRA DE BUSCA + AGENDA COMPACTA */}
      {subTab !== 'SECURITY' && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none">
              <AnimatedIconsax name="search" size={15} />
            </span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome do grupo, comunidade ou JID..."
              className="nwa-input !pl-9 text-xs"
            />
          </div>

          <div className="flex items-center gap-2">
            {subTab !== 'COMMUNITIES' && currentTabGroups.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setSelectedIds((prev) =>
                    prev.length === currentTabGroups.length ? [] : currentTabGroups.map((g) => g.id)
                  )
                }
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--surface)] border border-[var(--border)] text-[var(--foreground)] hover:border-[var(--accent)]/50 cursor-pointer"
              >
                {selectedIds.length === currentTabGroups.length ? 'Desmarcar Todos' : 'Selecionar Todos'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAgenda((v) => !v)}
              className="px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer flex items-center gap-1.5"
            >
              <AnimatedIconsax name="calendar" size={14} className="text-[var(--accent)]" />
              <span>Agenda ({upcomingEvents.length})</span>
            </button>
          </div>
        </div>
      )}

      {/* AGENDA EXPANSÍVEL */}
      {showAgenda && subTab !== 'SECURITY' && (
        <AnimatedCard className={`${cardBg} p-4 space-y-2.5`}>
          <div className="text-xs font-bold text-[var(--foreground)]">
            Próximos Eventos Automáticos ({upcomingEvents.length})
          </div>
          {upcomingEvents.length === 0 ? (
            <div className="text-xs text-[var(--muted)]">
              Nenhum evento agendado no momento (Modo Noturno, Apresentações ou Mensagens Programadas).
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
              {upcomingEvents.slice(0, 6).map((ev) => {
                const matched = groups.find((g) => g.groupJid === ev.groupJid);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => matched && openGroupAdvanced(matched.id)}
                    className="text-left p-2.5 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] hover:border-[var(--accent)]/50 cursor-pointer text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[var(--foreground)] truncate">{ev.title}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--accent)]/15 text-[var(--accent)] shrink-0">
                        {formatMinutesUntil(ev.minutesUntil)}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--muted)] truncate mt-0.5">{ev.groupName}</div>
                  </button>
                );
              })}
            </div>
          )}
        </AnimatedCard>
      )}

      {/* BARRA DE AÇÕES EM MASSA */}
      {subTab !== 'COMMUNITIES' && subTab !== 'SECURITY' && (
        <BulkActionBar
          selectedCount={selectedIds.length}
          presets={presets}
          busy={bulkBusy}
          onEnableBot={() => handleBulkAction('enable_bot')}
          onDisableBot={() => handleBulkAction('disable_bot')}
          onSetCategory={(cat) => handleBulkAction('set_category', { groupCategory: cat })}
          onApplyPreset={(presetId) => handleBulkAction('apply_preset', { presetId })}
          onClear={() => setSelectedIds([])}
        />
      )}

      {/* CONTEÚDO DA ABA SELECIONADA */}
      {subTab === 'SECURITY' ? (
        <SecurityAndReportsPanel onFeedback={(fb) => setFeedback(fb)} />
      ) : subTab === 'COMMUNITIES' ? (
        <CommunitiesTreeView
          communities={filteredCommunities}
          groups={groups}
          onEditCommunity={openEditCommunity}
          onOpenCommunityAdvisor={(comm) => setAdvisorTarget({ type: 'community', community: comm })}
          onOpenGroupAdvanced={(id) => openGroupAdvanced(id)}
          onOpenStudio={(g) => setStudioGroup(g)}
          onToggleGroupBot={handleToggleGroupBot}
        />
      ) : loading ? (
        <AnimatedCard className={`${cardBg} p-10 text-center text-xs text-[var(--muted)]`}>
          Carregando grupos sincronizados...
        </AnimatedCard>
      ) : currentTabGroups.length === 0 ? (
        <AnimatedCard className={`${cardBg} p-10 text-center space-y-3`}>
          <div className="font-bold text-sm text-[var(--foreground)]">
            {subTab === 'LINKS'
              ? 'Nenhum grupo classificado como Links & Divulgação ainda'
              : subTab === 'MEMBER'
              ? 'Nenhum grupo na aba Apenas Participo'
              : 'Nenhum grupo encontrado para este filtro'}
          </div>
          <p className="text-xs text-[var(--muted)] max-w-lg mx-auto">
            {subTab === 'LINKS'
              ? 'Grupos com "links", "divulgação", "parcerias" no nome são detectados automaticamente — ou você pode alterar a categoria de qualquer grupo pelo seletor direto no card.'
              : 'Conecte um chip em 02 · Chips WhatsApp e clique em "Sincronizar WhatsApp".'}
          </p>
        </AnimatedCard>
      ) : (
        <div className="space-y-3">
          {subTab === 'LINKS' && (
            <div className="p-3.5 rounded-2xl bg-violet-500/10 border border-violet-500/30 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="text-violet-200">
                <strong>Central de Grupos de Links &amp; Divulgação:</strong> Grupos ideais para rotacionar suas ofertas e divulgações automáticas.
              </div>
              {onNavigate && (
                <RippleButton type="button" variant="secondary" onClick={() => onNavigate('posts')}>
                  <AnimatedIconsax name="send" size={14} />
                  <span>Abrir 07 · Central de Postagens</span>
                </RippleButton>
              )}
            </div>
          )}
          {subTab === 'MEMBER' && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
              <strong>Grupos onde você é Apenas Participante:</strong> O bot não executa moderação (ban/apagar) sem permissão de Admin. Se algum destes grupos for de divulgação, mude a categoria no card para <em>Links &amp; Divulgação</em> para usá-lo na Central de Postagens.
            </div>
          )}

          <GroupCardsGrid
            groups={currentTabGroups}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
            onToggleBot={handleToggleGroupBot}
            onChangeCategory={handleChangeGroupCategory}
            onOpenAdvisor={(g) => setAdvisorTarget({ type: 'group', group: g })}
            onOpenAdvanced={(id) => openGroupAdvanced(id)}
            onOpenStudio={(g) => setStudioGroup(g)}
            onOpenMiniApp={handleOpenMiniApp}
            onNavigatePosts={onNavigate ? () => onNavigate('posts') : undefined}
            busyGroupId={busyGroupId}
          />
        </div>
      )}

      {/* MODAIS */}
      <GroupIdentityStudioModal
        group={studioGroup}
        onClose={() => setStudioGroup(null)}
        onUpdated={loadData}
        onFeedback={(fb) => setFeedback(fb)}
      />

      <GroupAdvancedModal
        open={groupModalOpen}
        groups={modalGroupList}
        allGroups={groups}
        activeGroupId={activeGroupId}
        communities={communities}
        instances={instances}
        initialSection={groupInitialSection}
        onSelectGroupId={(id) => setActiveGroupId(id)}
        onClose={() => {
          setGroupModalOpen(false);
          setActiveGroupId(null);
        }}
        onSaved={loadData}
        onRevokeReport={(report) => setRevokeReport(report)}
        onOpenAiAdvisor={(group) => setAdvisorTarget({ type: 'group', group })}
      />

      <CommunityAdvancedModal
        open={commModalOpen}
        mode={commModalMode}
        communities={communities}
        activeCommunityId={activeCommunityId}
        groups={groups}
        onSelectCommunityId={(id) => setActiveCommunityId(id)}
        onClose={() => {
          setCommModalOpen(false);
          setActiveCommunityId(null);
        }}
        onSaved={loadData}
        onRevokeReport={(report) => setRevokeReport(report)}
        onOpenAiAdvisor={(community) => setAdvisorTarget({ type: 'community', community })}
      />

      <AiConfigAdvisorModal
        open={Boolean(advisorTarget)}
        target={advisorTarget}
        onClose={() => setAdvisorTarget(null)}
        onApplied={async (message) => {
          await loadData();
          if (message) setFeedback({ type: 'ok', text: message });
        }}
      />

      <AnimatedDialog
        open={Boolean(revokeReport)}
        onClose={() => setRevokeReport(null)}
        title="Links de Convite Atualizados"
        subtitle="Os links anteriores foram invalidados e substituídos no WhatsApp."
        icon="link"
        size="lg"
        footer={
          <RippleButton type="button" onClick={() => setRevokeReport(null)}>
            <span>Fechar</span>
          </RippleButton>
        }
      >
        {revokeReport && (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
              <span>
                Total: <strong>{revokeReport.total}</strong> • Sucesso:{' '}
                <strong className="text-emerald-400">{revokeReport.succeeded}</strong> • Falha:{' '}
                <strong className="text-rose-400">{revokeReport.failed}</strong>
              </span>
              {revokeReport.results.some((r) => r.ok && r.inviteUrl) && (
                <button
                  type="button"
                  onClick={() => {
                    const text = revokeReport.results
                      .filter((r) => r.ok && r.inviteUrl)
                      .map((r) => `${r.name}: ${r.inviteUrl}`)
                      .join('\n');
                    navigator.clipboard?.writeText(text).catch(() => {});
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[var(--accent)]/15 text-[var(--accent)] font-semibold cursor-pointer"
                >
                  Copiar Todos os Links
                </button>
              )}
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {revokeReport.results.map((item) => (
                <div
                  key={item.groupId}
                  className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[var(--foreground)] truncate">{item.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        item.ok ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'
                      }`}
                    >
                      {item.ok ? 'Resetado' : 'Falhou'}
                    </span>
                  </div>
                  {item.inviteUrl ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-[var(--accent)] truncate">{item.inviteUrl}</span>
                      <button
                        type="button"
                        onClick={() => navigator.clipboard?.writeText(item.inviteUrl!).catch(() => {})}
                        className="px-2 py-0.5 rounded border border-[var(--border)] text-[10px] font-semibold shrink-0 cursor-pointer"
                      >
                        Copiar
                      </button>
                    </div>
                  ) : (
                    item.error && <div className="text-[11px] text-rose-400 break-words">{item.error}</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </AnimatedDialog>
    </div>
  );
}
