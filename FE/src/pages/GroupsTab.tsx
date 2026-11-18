import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard, AnimatedDialog } from '@/components/animate-ui/components/AnimatedPrimitives';
import { GradientText } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { SectionGuideBanner } from '@/components/SectionGuideBanner';
import { GlobalOwnerAntiPvPanel } from '@/components/GlobalOwnerAntiPvPanel';
import { PanelInboxPanel } from '@/components/PanelInboxPanel';
import { formatLiveClockInTimezone, NIGHT_TIMEZONE_OPTIONS } from '@/constants/timezones';
import {
  GroupAdvancedModal,
  type GroupSectionId,
  type RevokeReportState,
} from '@/components/modals/GroupAdvancedModal';
import { CommunityAdvancedModal } from '@/components/modals/CommunityAdvancedModal';
import { AiConfigAdvisorModal, type AiAdvisorTarget } from '@/components/modals/AiConfigAdvisorModal';
import type {
  AppTab,
  Community,
  DeepNavigationTarget,
  GroupConfig,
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

type GroupsFilter = 'ALL' | 'COMMUNITIES' | 'ADMIN' | 'MEMBER';

function countActiveFeatures(cfg: GroupConfig): number {
  let count = 0;
  if (cfg.botEnabled) count++;
  if (cfg.presentationEnabled) count++;
  if (cfg.nightModeEnabled) count++;
  if (cfg.aiEnabled) count++;
  if (cfg.antiLinkMode !== 'off') count++;
  if (cfg.antiFloodEnabled) count++;
  if (cfg.antiRaidEnabled) count++;
  if (cfg.blockInternationalNumbers) count++;
  if (cfg.enforceGlobalBlacklist) count++;
  if (cfg.x9?.enabled) count++;
  if (cfg.leveling?.enabled) count++;
  if (cfg.economy?.enabled) count++;
  if (cfg.fun?.enabled) count++;
  if (cfg.groupRental?.enabled) count++;
  return count;
}

function getGroupKindBadge(g: WhatsAppGroup, adminGroupJids: Set<string>): { label: string; cls: string } {
  if (g.isCommunity) {
    return { label: 'Comunidade Pai', cls: 'bg-teal-500/15 text-teal-400 border-teal-500/30' };
  }
  if (g.isCommunityAnnounce) {
    return { label: 'Avisos', cls: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30' };
  }
  if (adminGroupJids.has(g.groupJid)) {
    return { label: 'Grupo Staff', cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30' };
  }
  if (g.communityId) {
    return { label: 'Subgrupo', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' };
  }
  return { label: 'Avulso', cls: 'bg-[var(--surface-tertiary)] text-[var(--muted)] border-[var(--border)]' };
}

function getRoleBadge(g: WhatsAppGroup): { label: string; cls: string } {
  if (g.botRole === 'OWNER') {
    return { label: 'Dono / SuperAdmin', cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30' };
  }
  if (g.botIsAdmin) {
    return { label: 'Sou Admin', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' };
  }
  return { label: 'Sou Usuário', cls: 'bg-[var(--surface-tertiary)] text-[var(--muted)] border-[var(--border)]' };
}

export function GroupsTab({
  onNavigate,
  initialTarget,
  onConsumeTarget,
}: {
  onNavigate?: (tab: AppTab, target?: DeepNavigationTarget) => void;
  initialTarget?: DeepNavigationTarget | null;
  onConsumeTarget?: () => void;
}) {
  const { groupsSyncedTick, tenant, refreshMe } = useAuth();
  const [communities, setCommunities] = useState<Community[]>([]);
  const [groups, setGroups] = useState<WhatsAppGroup[]>([]);
  const [instances, setInstances] = useState<WhatsAppInstance[]>([]);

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
      await refreshMe?.();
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

  const [filter, setFilter] = useState<GroupsFilter>('ADMIN');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Estado dos Modais Avançados (Comunidade & Grupo)
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [groupInitialSection, setGroupInitialSection] = useState<GroupSectionId | undefined>(undefined);

  const [commModalOpen, setCommModalOpen] = useState(false);
  const [commModalMode, setCommModalMode] = useState<'create' | 'edit'>('edit');
  const [activeCommunityId, setActiveCommunityId] = useState<string | null>(null);

  const [advisorTarget, setAdvisorTarget] = useState<AiAdvisorTarget | null>(null);
  const [revokeReport, setRevokeReport] = useState<RevokeReportState | null>(null);
  const [upcomingEvents, setUpcomingEvents] = useState<UpcomingGroupEvent[]>([]);
  const [showAgenda, setShowAgenda] = useState(true);

  const loadData = async () => {
    try {
      const [cRes, gRes, iRes, eRes] = await Promise.all([
        apiFetch<{ communities: Community[] }>('/api/groups/communities'),
        apiFetch<{ groups: WhatsAppGroup[] }>('/api/groups'),
        apiFetch<{ instances: WhatsAppInstance[] }>('/api/instances'),
        apiFetch<{ events: UpcomingGroupEvent[] }>('/api/groups/upcoming-events').catch(() => ({ events: [] })),
      ]);
      setCommunities(cRes.communities || []);
      setGroups(gRes.groups || []);
      setInstances(iRes.instances || []);
      setUpcomingEvents(eRes.events || []);
    } catch {
      // Silencia falha transitória; mensagem aparece apenas em ações explícitas
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [groupsSyncedTick]);

  // Processa navegação profunda vinda do Dashboard / Visão Geral
  useEffect(() => {
    if (!initialTarget || loading) return;
    let handled = false;

    if (initialTarget.filter) {
      const f = initialTarget.filter.toUpperCase();
      if (f === 'ALL' || f === 'COMMUNITIES' || f === 'ADMIN' || f === 'MEMBER') {
        setFilter(f as GroupsFilter);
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
      const res = await apiFetch<{ chipsSynced: number; totalGroups: number }>('/api/groups/sync-all', {
        method: 'POST',
      });
      await loadData();
      setFeedback({
        type: 'ok',
        text: `Sincronização concluída: ${res.totalGroups} grupo(s)/comunidade(s) atualizados em ${res.chipsSynced} chip(s).`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao sincronizar com o WhatsApp.' });
    } finally {
      setSyncing(false);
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

  const adminGroupJids = useMemo(
    () => new Set(communities.map((c) => c.adminGroupJid).filter(Boolean) as string[]),
    [communities]
  );

  const isAdminOrOwner = (g: WhatsAppGroup) => Boolean(g.botIsAdmin || g.botRole === 'OWNER');
  const adminGroups = useMemo(() => groups.filter(isAdminOrOwner), [groups]);
  const memberOnlyGroups = useMemo(() => groups.filter((g) => !isAdminOrOwner(g)), [groups]);

  const query = search.trim().toLowerCase();

  const filteredCommunities = useMemo(() => {
    if (!query) return communities;
    return communities.filter(
      (c) =>
        c.name.toLowerCase().includes(query) ||
        (c.waParentJid || '').toLowerCase().includes(query) ||
        (c.adminGroupName || '').toLowerCase().includes(query)
    );
  }, [communities, query]);

  const filteredGroups = useMemo(() => {
    return groups.filter((g) => {
      if (filter === 'ADMIN' && !isAdminOrOwner(g)) return false;
      if (filter === 'MEMBER' && isAdminOrOwner(g)) return false;
      if (filter === 'COMMUNITIES' && !g.communityId && !g.isCommunity) return false;
      if (!query) return true;
      return (
        g.name.toLowerCase().includes(query) ||
        g.groupJid.toLowerCase().includes(query) ||
        (g.communityName || '').toLowerCase().includes(query)
      );
    });
  }, [groups, filter, query]);

  const modalGroupList = filteredGroups.length > 0 ? filteredGroups : groups;
  const cardBg = 'bg-[var(--surface)] border-[var(--border)]';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">
            <GradientText text="Comunidades & Grupos" />
          </h2>
          <p className="text-xs text-[var(--muted)] mt-1">
            Visão limpa de todas as comunidades e grupos sincronizados. Todas as ações e proteções ficam dentro de Configurações Avançadas.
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
              className="bg-transparent text-xs text-[var(--foreground)] font-semibold focus:outline-none cursor-pointer max-w-[230px] truncate"
              title="Escolha o fuso horário oficial de sincronização do bot (Brasil ou Personalizado)"
            >
              {NIGHT_TIMEZONE_OPTIONS.map((tz) => (
                <option key={tz.value} value={tz.value} className="bg-[var(--surface)] text-[var(--foreground)]">
                  {tz.label}
                </option>
              ))}
            </select>
          </div>
          <RippleButton variant="secondary" onClick={handleSyncAll} disabled={syncing}>
            <AnimatedIconsax name="refresh" size={16} spinning={syncing} />
            <span>{syncing ? 'Sincronizando...' : 'Sincronizar do WhatsApp'}</span>
          </RippleButton>
          <RippleButton onClick={openCreateCommunity}>
            <AnimatedIconsax name="add" size={16} />
            <span>Nova Comunidade</span>
          </RippleButton>
        </div>
      </div>

      <SectionGuideBanner
        title="Guia Completo: Comunidades, Grupos, Estúdio 0-Tokens e Navegação Segura"
        summary="A tela inicial fica intencionalmente limpa para impedir cliques acidentais. Abra Configurações Avançadas em qualquer comunidade ou grupo para acessar todos os controles com navegação por setas e trava automática."
        faqCategory="grupos-comunidades"
        icon="people"
        onNavigate={onNavigate}
        steps={[
          {
            title: '1. Sincronize & Filtre seus Grupos',
            detail: 'Clique em "Sincronizar do WhatsApp" no topo ou filtre pelos 4 cartões (Comunidades, Total, Sou Admin, Sou Usuário).',
          },
          {
            title: '2. Abra Configurações Avançadas ou Consultor IA',
            detail: 'Dentro de Configurações Avançadas existem 7 seções completas, incluindo Estúdio de Apresentações, Rotação de Links e Regras PT-BR.',
          },
          {
            title: '3. Navegue por Setas sem Perder Edições',
            detail: 'As setas Anterior / Próximo no topo do modal possuem trava de salvamento: salve antes de avançar para o grupo seguinte.',
          },
        ]}
        options={[
          {
            term: 'Consultor IA por Grupo/Comunidade',
            explanation: 'Analisa descrição e contexto escolhendo tom (Animador, Sério, Criativo, Brincalhão) em modo Instantâneo (0 Tokens) ou IA Profunda.',
          },
          {
            term: 'Histórico Recente Nativo (Sem PV)',
            explanation: 'O envio de histórico no privado foi aposentado definitivamente. Ative o Histórico Recente Nativo direto no grupo do WhatsApp.',
          },
        ]}
        zeroTokenTips={[
          'No Estúdio de Apresentações, escolha "Determinístico 0 Tokens" ou "Híbrido Econômico" para validar apresentações PT-BR sem gastar API.',
          'Programe a Rotação Automática de Links (ex: 72h) e use "Formatar Regras Local (0 Tokens)" dentro do modal avançado.',
        ]}
        mistakesToAvoid={[
          'Tentar usar !ban, !reset ou moderação em grupos onde o chip aparece como "Sou Usuário" (promova o chip a Admin no WhatsApp e resincronize).',
        ]}
      />

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
          }`}
        >
          <AnimatedIconsax name={feedback.type === 'ok' ? 'tickCircle' : 'warning'} size={16} />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* 4 Cartões de Resumo Clicáveis */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <AnimatedCard
          onClick={() => setFilter('COMMUNITIES')}
          className={`${cardBg} p-4 cursor-pointer transition ${
            filter === 'COMMUNITIES' ? 'ring-1 ring-[var(--accent)] border-[var(--accent)]/60' : ''
          }`}
        >
          <div className="flex items-center justify-between text-[var(--muted)] text-xs">
            <span>Comunidades</span>
            <AnimatedIconsax name="people" size={16} className="text-[var(--accent)]" />
          </div>
          <div className="text-2xl font-bold mt-1 text-[var(--foreground)]">{communities.length}</div>
          <div className="text-[11px] text-[var(--muted)] mt-0.5">Gerenciadas no workspace</div>
        </AnimatedCard>

        <AnimatedCard
          onClick={() => setFilter('ALL')}
          className={`${cardBg} p-4 cursor-pointer transition ${
            filter === 'ALL' ? 'ring-1 ring-[var(--accent)] border-[var(--accent)]/60' : ''
          }`}
        >
          <div className="flex items-center justify-between text-[var(--muted)] text-xs">
            <span>Total de Grupos</span>
            <AnimatedIconsax name="message2" size={16} className="text-cyan-400" />
          </div>
          <div className="text-2xl font-bold mt-1 text-[var(--foreground)]">{groups.length}</div>
          <div className="text-[11px] text-[var(--muted)] mt-0.5">Sincronizados dos chips</div>
        </AnimatedCard>

        <AnimatedCard
          onClick={() => setFilter('ADMIN')}
          className={`${cardBg} p-4 cursor-pointer transition ${
            filter === 'ADMIN' ? 'ring-1 ring-emerald-500 border-emerald-500/60' : ''
          }`}
        >
          <div className="flex items-center justify-between text-[var(--muted)] text-xs">
            <span>Sou Admin</span>
            <AnimatedIconsax name="shieldTick" size={16} className="text-emerald-400" />
          </div>
          <div className="text-2xl font-bold mt-1 text-emerald-400">{adminGroups.length}</div>
          <div className="text-[11px] text-[var(--muted)] mt-0.5">Comandos &amp; moderação ativos</div>
        </AnimatedCard>

        <AnimatedCard
          onClick={() => setFilter('MEMBER')}
          className={`${cardBg} p-4 cursor-pointer transition ${
            filter === 'MEMBER' ? 'ring-1 ring-amber-500 border-amber-500/60' : ''
          }`}
        >
          <div className="flex items-center justify-between text-[var(--muted)] text-xs">
            <span>Sou Usuário</span>
            <AnimatedIconsax name="userTick" size={16} className="text-amber-400" />
          </div>
          <div className="text-2xl font-bold mt-1 text-amber-400">{memberOnlyGroups.length}</div>
          <div className="text-[11px] text-[var(--muted)] mt-0.5">Apenas participação</div>
        </AnimatedCard>
      </div>

      {/* Barra de Busca e Filtro */}
      <AnimatedCard className={`${cardBg} p-3.5 flex flex-wrap items-center justify-between gap-3`}>
        <div className="relative flex-1 min-w-[220px]">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none">
            <AnimatedIconsax name="search" size={15} />
          </span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar comunidade, grupo ou JID..."
            className="nwa-input !pl-9 text-xs"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['ADMIN', `Sou Admin / Dono (${adminGroups.length})`],
              ['MEMBER', `Somente Usuário (${memberOnlyGroups.length})`],
              ['COMMUNITIES', `Comunidades (${communities.length})`],
              ['ALL', `Todos (${groups.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                filter === id
                  ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                  : 'bg-[var(--surface-secondary)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--foreground)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </AnimatedCard>

      {/* AGENDA DE PRÓXIMOS EVENTOS AUTOMÁTICOS */}
      <AnimatedCard className={`${cardBg} p-4 space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AnimatedIconsax name="calendar" size={18} className="text-[var(--accent)]" />
            <div>
              <h3 className="text-xs font-bold text-[var(--foreground)]">
                Agenda de Próximos Eventos ({upcomingEvents.length})
              </h3>
              <p className="text-[11px] text-[var(--muted)]">
                Previsão em tempo real do Modo Noturno (por fuso IANA), prazos de apresentação e envios agendados.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowAgenda((prev) => !prev)}
            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[var(--surface-secondary)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer flex items-center gap-1"
          >
            <span>{showAgenda ? 'Ocultar Agenda' : 'Ver Agenda'}</span>
            <AnimatedIconsax
              name="arrowDown"
              size={13}
              className={`transition-transform ${showAgenda ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {showAgenda && (
          upcomingEvents.length === 0 ? (
            <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] text-[11px] text-[var(--muted)]">
              Nenhum evento programado no momento. Ative o Modo Noturno, Apresentação Obrigatória ou crie Mensagens Agendadas em Configurações Avançadas.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {upcomingEvents.slice(0, 9).map((ev) => {
                const matched = groups.find((g) => g.groupJid === ev.groupJid);
                const sectionTarget: GroupSectionId =
                  ev.eventType === 'night_close' || ev.eventType === 'night_open'
                    ? 'night'
                    : ev.eventType === 'presentation_expire'
                    ? 'intro'
                    : 'engagement';
                const sevStyle =
                  ev.severity === 'action'
                    ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                    : ev.severity === 'warn'
                    ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                    : 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30';
                const iconName =
                  ev.eventType === 'night_close'
                    ? 'moon'
                    : ev.eventType === 'night_open'
                    ? 'sun'
                    : ev.eventType === 'presentation_expire'
                    ? 'userTick'
                    : 'clock';
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => matched && openGroupAdvanced(matched.id, sectionTarget)}
                    disabled={!matched}
                    className="text-left p-3 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] hover:border-[var(--accent)]/50 transition cursor-pointer disabled:opacity-60 disabled:cursor-default space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--foreground)] truncate">
                        <AnimatedIconsax name={iconName} size={14} className="text-[var(--accent)] shrink-0" />
                        <span className="truncate">{ev.title}</span>
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${sevStyle}`}>
                        {formatMinutesUntil(ev.minutesUntil)}
                      </span>
                    </div>
                    <div className="text-[11px] font-semibold text-[var(--foreground)]/90 truncate">
                      {ev.groupName}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--muted)]">
                      <span className="truncate">{ev.subtitle}</span>
                      <span className="font-mono shrink-0">{ev.timezone}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )
        )}
      </AnimatedCard>

      {/* SEÇÃO 1: COMUNIDADES */}
      {(filter === 'ALL' || filter === 'COMMUNITIES') && filteredCommunities.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
              <AnimatedIconsax name="people" size={17} className="text-[var(--accent)]" />
              <span>Comunidades ({filteredCommunities.length})</span>
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredCommunities.map((c) => (
              <AnimatedCard
                key={c.id}
                className={`${cardBg} p-4 flex flex-col justify-between gap-4`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="font-bold text-sm text-[var(--foreground)] truncate">{c.name}</h4>
                      <div className="text-[11px] font-mono text-[var(--muted)] truncate mt-0.5">
                        {c.waParentJid || 'Comunidade do Workspace'}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30 shrink-0">
                      {c.groupsCount} grupo(s)
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 font-semibold">
                      {c.adminGroupsCount || 0} Admin
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[var(--surface-secondary)] border border-[var(--border)] text-[var(--muted)]">
                      {c.totalParticipants || 0} participações
                    </span>
                  </div>

                  <div className="text-[11px] text-[var(--muted)] truncate">
                    Grupo Staff:{' '}
                    <strong className="text-[var(--foreground)]">
                      {c.adminGroupName || 'Não definido'}
                    </strong>
                  </div>
                </div>

                <div className="pt-2 border-t border-[var(--separator)] grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <RippleButton
                    type="button"
                    variant="secondary"
                    className="w-full justify-center"
                    onClick={() => setAdvisorTarget({ type: 'community', community: c })}
                  >
                    <AnimatedIconsax name="magic" size={15} />
                    <span>Sugestão IA</span>
                  </RippleButton>
                  <RippleButton
                    type="button"
                    className="w-full justify-center"
                    onClick={() => openEditCommunity(c.id)}
                  >
                    <AnimatedIconsax name="setting" size={15} />
                    <span>Configurações Avançadas</span>
                  </RippleButton>
                </div>
              </AnimatedCard>
            ))}
          </div>
        </section>
      )}

      {/* SEÇÃO 2: GRUPOS SINCRONIZADOS */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
            <AnimatedIconsax name="message2" size={17} className="text-cyan-400" />
            <span>
              {filter === 'ADMIN'
                ? `Grupos onde Sou Admin / Dono (${filteredGroups.length})`
                : filter === 'MEMBER'
                  ? `Grupos onde Sou Somente Usuário (${filteredGroups.length})`
                  : filter === 'COMMUNITIES'
                    ? `Grupos de Comunidades (${filteredGroups.length})`
                    : `Todos os Grupos (${filteredGroups.length})`}
            </span>
          </h3>
        </div>

        {loading ? (
          <AnimatedCard className={`${cardBg} p-10 text-center text-xs text-[var(--muted)]`}>
            Carregando comunidades e grupos sincronizados...
          </AnimatedCard>
        ) : filteredGroups.length === 0 ? (
          <AnimatedCard className={`${cardBg} p-10 text-center space-y-3`}>
            <div className="font-bold text-sm text-[var(--foreground)]">
              Nenhum grupo encontrado para este filtro
            </div>
            <div className="text-xs text-[var(--muted)]">
              {groups.length === 0
                ? 'Conecte um chip em Chips WhatsApp e clique em "Sincronizar do WhatsApp".'
                : 'Tente limpar a busca ou selecionar "Todos".'}
            </div>
            {groups.length === 0 && onNavigate && (
              <div className="pt-1 flex justify-center">
                <RippleButton type="button" onClick={() => onNavigate('multichip')}>
                  <AnimatedIconsax name="mobileProg" size={15} />
                  <span>Conectar Chip Agora</span>
                </RippleButton>
              </div>
            )}
          </AnimatedCard>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredGroups.map((g) => {
              const kind = getGroupKindBadge(g, adminGroupJids);
              const role = getRoleBadge(g);
              const activeFeatures = countActiveFeatures(g.config);
              return (
                <AnimatedCard
                  key={g.id}
                  className={`${cardBg} p-4 flex flex-col justify-between gap-4`}
                >
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="font-bold text-sm text-[var(--foreground)] truncate">{g.name}</h4>
                        <div className="text-[11px] font-mono text-[var(--muted)] truncate mt-0.5">
                          {g.groupJid}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                          g.config.botEnabled
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            : 'bg-[var(--surface-tertiary)] text-[var(--muted)] border-[var(--border)]'
                        }`}
                      >
                        {g.config.botEnabled ? 'Bot Ativo' : 'Bot Pausado'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${role.cls}`}>
                        {role.label}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${kind.cls}`}>
                        {kind.label}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border inline-flex items-center gap-1 ${
                          g.isLocked
                            ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                            : 'bg-[var(--surface-secondary)] text-[var(--muted)] border-[var(--border)]'
                        }`}
                      >
                        <AnimatedIconsax name={g.isLocked ? 'lock' : 'unlock'} size={11} />
                        <span>{g.isLocked ? 'Fechado' : 'Aberto'}</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
                      <span>{g.participantsCount} participantes</span>
                      <span>{activeFeatures} módulo(s) ativo(s)</span>
                    </div>

                    {g.communityName && (
                      <div className="text-[11px] text-[var(--accent)] truncate">
                        Comunidade: <strong>{g.communityName}</strong>
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-[var(--separator)] grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <RippleButton
                      type="button"
                      variant="secondary"
                      className="w-full justify-center"
                      onClick={() => setAdvisorTarget({ type: 'group', group: g })}
                    >
                      <AnimatedIconsax name="magic" size={15} />
                      <span>Sugestão IA</span>
                    </RippleButton>
                    <RippleButton
                      type="button"
                      variant="secondary"
                      className="w-full justify-center"
                      onClick={() => openGroupAdvanced(g.id)}
                    >
                      <AnimatedIconsax name="setting" size={15} />
                      <span>Configurações Avançadas</span>
                    </RippleButton>
                  </div>
                </AnimatedCard>
              );
            })}
          </div>
        )}
      </section>

      {/* 04.4 MULTI-DONOS & ANTI-PV GLOBAL */}
      <section className="space-y-4">
        <GlobalOwnerAntiPvPanel />
      </section>

      {/* 04.5 CAIXA DE ENTRADA DO BOT (DM / PV & RESPOSTAS) */}
      <section className="space-y-4">
        <PanelInboxPanel />
      </section>

      {/* MODAL AVANÇADO DO GRUPO COM SETAS E TRAVA DE SALVAMENTO */}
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

      {/* MODAL AVANÇADO DA COMUNIDADE COM SETAS E TRAVA DE SALVAMENTO */}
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

      {/* CONSULTOR IA DE CONFIGURAÇÃO POR TOM */}
      <AiConfigAdvisorModal
        open={Boolean(advisorTarget)}
        target={advisorTarget}
        onClose={() => setAdvisorTarget(null)}
        onApplied={async (message) => {
          await loadData();
          if (message) setFeedback({ type: 'ok', text: message });
        }}
      />

      {/* DIALOG RESULTADO DE RESET DE LINKS */}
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
