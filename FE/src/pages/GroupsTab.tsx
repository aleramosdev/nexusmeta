import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, downloadAuthenticatedFile } from '@/services/api';
import { FlipButton, IconButton, LiquidButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import {
  AnimatedAccordion,
  AnimatedCard,
  AnimatedDialog,
  AnimatedSheet,
  AnimatedSwitch,
  AnimatedTabs,
} from '@/components/animate-ui/components/AnimatedPrimitives';
import { GradientText } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { GuideBanner } from '@/components/HelpGuide';
import type { AppTab, Community, GroupConfig, WhatsAppGroup, WhatsAppInstance } from '@/types';

type GroupsViewMode = 'admin_panel' | 'catalog' | 'communities';
type GroupSubTab = 'intro' | 'night' | 'shield' | 'ai' | 'rules' | 'requests' | 'engagement';
type RoleFilter = 'ALL' | 'ADMIN' | 'MEMBER' | 'COMMUNITIES';

function getGroupKindLabel(g: WhatsAppGroup, adminGroupJids: Set<string>): { label: string; tone: string } {
  if (g.isCommunity) return { label: 'Comunidade Pai', tone: 'bg-violet-500/15 text-violet-400 border-violet-500/30' };
  if (g.isCommunityAnnounce) return { label: 'Grupo de Avisos', tone: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30' };
  if (adminGroupJids.has(g.groupJid)) return { label: 'Grupo de Staff', tone: 'bg-amber-500/15 text-amber-400 border-amber-500/30' };
  if (g.communityId) return { label: 'Subgrupo', tone: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' };
  return { label: 'Grupo Avulso', tone: 'bg-[var(--surface-tertiary)] text-[var(--muted)] border-[var(--border)]' };
}

function getRoleBadge(g: WhatsAppGroup): { label: string; cls: string } {
  if (g.botRole === 'OWNER') {
    return { label: 'Dono / SuperAdmin', cls: 'bg-amber-500/15 text-amber-400 border border-amber-500/30' };
  }
  if (g.botIsAdmin) {
    return { label: 'Sou Admin', cls: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' };
  }
  return { label: 'Sou Usuário', cls: 'bg-[var(--surface-tertiary)] text-[var(--muted)] border border-[var(--border)]' };
}

export function GroupsTab({ onNavigate }: { onNavigate?: (tab: AppTab) => void }) {
  const { groupsSyncedTick } = useAuth();
  const [communities, setCommunities] = useState<Community[]>([]);
  const [groups, setGroups] = useState<WhatsAppGroup[]>([]);
  const [instances, setInstances] = useState<WhatsAppInstance[]>([]);

  const [viewMode, setViewMode] = useState<GroupsViewMode>('admin_panel');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
  const [search, setSearch] = useState('');
  const [expandedSets, setExpandedSets] = useState<Record<string, boolean>>({});
  const [syncing, setSyncing] = useState(false);

  // Community Manager state
  const [commName, setCommName] = useState('');
  const [commAdminJid, setCommAdminJid] = useState('');
  const [commSelectedGroups, setCommSelectedGroups] = useState<string[]>([]);
  const [editingCommId, setEditingCommId] = useState<string | null>(null);

  // Granular Modal Editor state
  const [activeGroup, setActiveGroup] = useState<WhatsAppGroup | null>(null);
  const [draftConfig, setDraftConfig] = useState<GroupConfig | null>(null);
  const [draftCommunityId, setDraftCommunityId] = useState('');
  const [draftInstanceId, setDraftInstanceId] = useState('');
  const [draftAdminOverride, setDraftAdminOverride] = useState('');
  const [groupSubTab, setGroupSubTab] = useState<GroupSubTab>('intro');

  const [rulesDraft, setRulesDraft] = useState('');
  const [rulesStyle, setRulesStyle] = useState('Profissional, acolhedor, organizado e firme');
  const [generatedRules, setGeneratedRules] = useState('');
  const [generatingRules, setGeneratingRules] = useState(false);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [joinRequests, setJoinRequests] = useState<Array<{ jid: string; request_method?: string }>>([]);
  const [recentMessages, setRecentMessages] = useState<Array<{ id: string; sender_name: string; message_text: string; created_at: string }>>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);

  // Seleção em lote e Reset de Links de Convite
  const [selectedCommunityIds, setSelectedCommunityIds] = useState<string[]>([]);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [revokingLinks, setRevokingLinks] = useState(false);
  const [revokeReport, setRevokeReport] = useState<{
    total: number;
    succeeded: number;
    failed: number;
    results: Array<{ groupId: string; groupJid: string; name: string; ok: boolean; inviteUrl?: string; error?: string }>;
  } | null>(null);

  const cardBg = 'bg-[var(--surface)] border-[var(--border)]';

  const loadData = async () => {
    try {
      const [cRes, gRes, iRes] = await Promise.all([
        apiFetch<{ communities: Community[] }>('/api/groups/communities'),
        apiFetch<{ groups: WhatsAppGroup[] }>('/api/groups'),
        apiFetch<{ instances: WhatsAppInstance[] }>('/api/instances'),
      ]);
      const comms = cRes.communities || [];
      setCommunities(comms);
      setGroups(gRes.groups || []);
      setInstances(iRes.instances || []);
      setExpandedSets((prev) => {
        if (Object.keys(prev).length > 0) return prev;
        const init: Record<string, boolean> = { STANDALONE: true };
        comms.forEach((c) => {
          init[c.id] = true;
        });
        return init;
      });
    } catch {}
  };

  useEffect(() => {
    loadData();
  }, [groupsSyncedTick]);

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

  const quickUpdateConfig = async (group: WhatsAppGroup, patch: Partial<GroupConfig>) => {
    const merged: GroupConfig = { ...group.config, ...patch };
    setGroups((prev) => prev.map((g) => (g.id === group.id ? { ...g, config: merged } : g)));
    try {
      await apiFetch(`/api/groups/${group.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ config: patch }),
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao atualizar configuração.' });
      await loadData();
    }
  };

  const handleBulkCommunityPatch = async (communityId: string, patch: Partial<GroupConfig>, label: string) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ updatedCount: number }>(`/api/groups/communities/${communityId}/bulk-config`, {
        method: 'POST',
        body: JSON.stringify({ config: patch, onlyAdminGroups: true }),
      });
      await loadData();
      setFeedback({
        type: 'ok',
        text: `${label} aplicado a ${res.updatedCount} grupo(s) administrado(s) desta comunidade.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message });
    }
  };

  const handleCommunityStaffChange = async (comm: Community, adminGroupJid: string) => {
    const staffGrp = groups.find((g) => g.groupJid === adminGroupJid);
    try {
      await apiFetch(`/api/groups/communities/${comm.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          adminGroupJid: adminGroupJid || null,
          adminGroupName: staffGrp?.name || null,
        }),
      });
      await loadData();
      setFeedback({
        type: 'ok',
        text: `Grupo de Admins de "${comm.name}" definido para "${staffGrp?.name || 'Nenhum'}".`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message });
    }
  };

  const toggleCommunitySelection = (communityId: string) => {
    setSelectedCommunityIds((prev) =>
      prev.includes(communityId) ? prev.filter((id) => id !== communityId) : [...prev, communityId]
    );
  };

  const toggleGroupSelection = (groupId: string) => {
    setSelectedGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  const handleBulkRevokeLinks = async (opts?: {
    groupIds?: string[];
    communityIds?: string[];
    allAdminGroups?: boolean;
    confirmLabel?: string;
  }) => {
    const allAdminGroups = Boolean(opts?.allAdminGroups);
    const targetGroups = opts?.groupIds ?? selectedGroupIds;
    const targetComms = opts?.communityIds ?? selectedCommunityIds;

    if (!allAdminGroups && targetGroups.length === 0 && targetComms.length === 0) {
      setFeedback({
        type: 'err',
        text: 'Selecione ao menos uma comunidade ou grupo para resetar os links.',
      });
      return;
    }

    const confirmMsg = allAdminGroups
      ? 'Tem certeza que deseja resetar os links de TODOS os grupos e comunidades onde o bot é administrador? Os links antigos deixarão de funcionar imediatamente.'
      : opts?.confirmLabel ||
        `Resetar o link de convite de ${targetComms.length} comunidade(s) e ${targetGroups.length} grupo(s) selecionado(s)? Os links antigos serão invalidados.`;

    if (!confirm(confirmMsg)) return;

    setRevokingLinks(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        total: number;
        succeeded: number;
        failed: number;
        results: Array<{ groupId: string; groupJid: string; name: string; ok: boolean; inviteUrl?: string; error?: string }>;
      }>('/api/groups/bulk-revoke-links', {
        method: 'POST',
        body: JSON.stringify({
          allAdminGroups,
          groupIds: allAdminGroups ? [] : targetGroups,
          communityIds: allAdminGroups ? [] : targetComms,
        }),
      });
      setRevokeReport({
        total: res.total,
        succeeded: res.succeeded,
        failed: res.failed,
        results: res.results || [],
      });
      setFeedback({
        type: res.failed > 0 && res.succeeded === 0 ? 'err' : 'ok',
        text: `Reset de links concluído: ${res.succeeded} de ${res.total} grupo(s) atualizados com novo convite.`,
      });
      if (!opts?.groupIds && !opts?.communityIds && !allAdminGroups) {
        setSelectedGroupIds([]);
        setSelectedCommunityIds([]);
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao resetar links selecionados.' });
    } finally {
      setRevokingLinks(false);
    }
  };

  const openGroupEditor = (g: WhatsAppGroup) => {
    setActiveGroup(g);
    setDraftConfig(JSON.parse(JSON.stringify(g.config)));
    setDraftCommunityId(g.communityId || '');
    setDraftInstanceId(g.assignedInstanceId || '');
    setDraftAdminOverride(g.adminGroupJidOverride || '');
    setRulesDraft(g.description || '');
    setGeneratedRules('');
    setJoinRequests([]);
    setRecentMessages([]);
    setGroupSubTab('intro');
  };

  const loadGroupRequestsAndHistory = async (groupId: string) => {
    setLoadingRequests(true);
    try {
      const [reqRes, msgRes] = await Promise.all([
        apiFetch<{ requests: Array<{ jid: string; request_method?: string }> }>(`/api/groups/${groupId}/join-requests`).catch(() => ({
          requests: [],
        })),
        apiFetch<{ messages: Array<{ id: string; sender_name: string; message_text: string; created_at: string }> }>(
          `/api/groups/${groupId}/recent-messages`
        ).catch(() => ({ messages: [] })),
      ]);
      setJoinRequests(reqRes.requests || []);
      setRecentMessages(msgRes.messages || []);
    } finally {
      setLoadingRequests(false);
    }
  };

  // --- Strikes, Agendamentos, Engajamento & Exportação CSV ---
  const [loadingExtras, setLoadingExtras] = useState(false);
  const [strikesList, setStrikesList] = useState<Array<any>>([]);
  const [groupSchedules, setGroupSchedules] = useState<Array<any>>([]);
  const [topActiveMembers, setTopActiveMembers] = useState<Array<any>>([]);
  const [inactiveMembers, setInactiveMembers] = useState<Array<any>>([]);
  const [inactiveDays, setInactiveDays] = useState(15);
  const [schedTitle, setSchedTitle] = useState('');
  const [schedType, setSchedType] = useState<'text' | 'poll'>('text');
  const [schedText, setSchedText] = useState('');
  const [schedTime, setSchedTime] = useState('09:00');
  const [schedWeekdays, setSchedWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [schedPollOptions, setSchedPollOptions] = useState('Sim, confirmo!\nTalvez depois\nNão poderei');
  const [savingSched, setSavingSched] = useState(false);

  const loadGroupExtras = async (group: WhatsAppGroup, daysParam = inactiveDays) => {
    setLoadingExtras(true);
    try {
      const [strRes, schRes, engRes] = await Promise.all([
        apiFetch<{ strikes: any[] }>(`/api/groups/${group.id}/strikes`).catch(() => ({ strikes: [] })),
        apiFetch<{ schedules: any[] }>('/api/groups/scheduled-messages').catch(() => ({ schedules: [] })),
        apiFetch<{ topActive: any[]; inactiveMembers: any[] }>(
          `/api/groups/${group.id}/engagement?inactiveDays=${daysParam}`
        ).catch(() => ({ topActive: [], inactiveMembers: [] })),
      ]);
      setStrikesList(strRes.strikes || []);
      setGroupSchedules((schRes.schedules || []).filter((s: any) => s.groupJid === group.groupJid));
      setTopActiveMembers(engRes.topActive || []);
      setInactiveMembers(engRes.inactiveMembers || []);
    } finally {
      setLoadingExtras(false);
    }
  };

  const handleResetMemberStrike = async (memberId: string) => {
    if (!activeGroup) return;
    try {
      await apiFetch(`/api/groups/${activeGroup.id}/strikes/${memberId}/reset`, { method: 'POST' });
      await loadGroupExtras(activeGroup);
      setFeedback({ type: 'ok', text: 'Strikes do membro zerados com sucesso!' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao zerar strikes.' });
    }
  };

  const handleToggleWeekday = (day: number) => {
    setSchedWeekdays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()));
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !schedText.trim()) return;
    setSavingSched(true);
    setFeedback(null);
    try {
      const pollOptions =
        schedType === 'poll'
          ? schedPollOptions
              .split('\n')
              .map((o) => o.trim())
              .filter(Boolean)
          : [];
      await apiFetch('/api/groups/scheduled-messages', {
        method: 'POST',
        body: JSON.stringify({
          groupJid: activeGroup.groupJid,
          title: schedTitle.trim() || (schedType === 'poll' ? 'Enquete Programada' : 'Aviso Programado'),
          messageType: schedType,
          messageText: schedText.trim(),
          pollOptions,
          scheduleTime: schedTime,
          weekdays: schedWeekdays.length > 0 ? schedWeekdays : [1, 2, 3, 4, 5],
        }),
      });
      setSchedTitle('');
      setSchedText('');
      await loadGroupExtras(activeGroup);
      setFeedback({ type: 'ok', text: 'Agendamento recorrente criado para este grupo!' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao criar agendamento.' });
    } finally {
      setSavingSched(false);
    }
  };

  const handleToggleSchedule = async (schedId: string, currentActive: boolean) => {
    if (!activeGroup) return;
    try {
      await apiFetch(`/api/groups/scheduled-messages/${schedId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !currentActive }),
      });
      await loadGroupExtras(activeGroup);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao atualizar agendamento.' });
    }
  };

  const handleDeleteSchedule = async (schedId: string) => {
    if (!activeGroup) return;
    try {
      await apiFetch(`/api/groups/scheduled-messages/${schedId}`, { method: 'DELETE' });
      await loadGroupExtras(activeGroup);
      setFeedback({ type: 'ok', text: 'Agendamento removido.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao excluir agendamento.' });
    }
  };

  const handleExportGroupMembersCsv = async () => {
    if (!activeGroup) return;
    try {
      const safeName = (activeGroup.name || activeGroup.groupJid || 'grupo').replace(/[^a-z0-9_-]/gi, '_');
      await downloadAuthenticatedFile(`/api/groups/${activeGroup.id}/members/export.csv`, `membros-${safeName}.csv`);
      setFeedback({ type: 'ok', text: 'Planilha CSV de membros baixada com sucesso!' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao exportar membros em CSV.' });
    }
  };

  const handleJoinRequestAction = async (participantJids: string[], action: 'approve' | 'reject') => {
    if (!activeGroup) return;
    try {
      await apiFetch(`/api/groups/${activeGroup.id}/join-requests/action`, {
        method: 'POST',
        body: JSON.stringify({ participantJids, action }),
      });
      await loadGroupRequestsAndHistory(activeGroup.id);
      setFeedback({
        type: 'ok',
        text: `${participantJids.length} solicitação(ões) ${action === 'approve' ? 'aprovada(s)' : 'rejeitada(s)'}!`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao processar solicitação.' });
    }
  };

  const handleSaveGroupConfig = async () => {
    if (!activeGroup || !draftConfig) return;
    setSaving(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/groups/${activeGroup.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          communityId: draftCommunityId || null,
          assignedInstanceId: draftInstanceId || null,
          adminGroupJidOverride: draftAdminOverride || null,
          config: draftConfig,
        }),
      });
      await loadData();
      setActiveGroup(null);
      setFeedback({ type: 'ok', text: `Regras completas de "${activeGroup.name}" salvas.` });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message });
    } finally {
      setSaving(false);
    }
  };

  const handleManualSetting = async (groupId: string, action: 'open' | 'close') => {
    setFeedback(null);
    try {
      await apiFetch(`/api/groups/${groupId}/setting`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      await loadData();
      setFeedback({
        type: 'ok',
        text: `Grupo ${action === 'close' ? 'fechado (somente admins)' : 'aberto para todos'} no WhatsApp.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message });
    }
  };

  const handleSaveCommunity = async () => {
    if (!commName.trim()) return;
    setFeedback(null);
    const adminGrp = groups.find((g) => g.groupJid === commAdminJid);
    try {
      if (editingCommId) {
        await apiFetch(`/api/groups/communities/${editingCommId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: commName,
            adminGroupJid: commAdminJid || null,
            adminGroupName: adminGrp?.name || null,
            groupIds: commSelectedGroups,
          }),
        });
      } else {
        await apiFetch('/api/groups/communities', {
          method: 'POST',
          body: JSON.stringify({
            name: commName,
            adminGroupJid: commAdminJid || null,
            adminGroupName: adminGrp?.name || null,
            groupIds: commSelectedGroups,
          }),
        });
      }
      setCommName('');
      setCommAdminJid('');
      setCommSelectedGroups([]);
      setEditingCommId(null);
      await loadData();
      setFeedback({ type: 'ok', text: 'Comunidade e Grupo de Admins salvos com sucesso.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message });
    }
  };

  const handleStandardizeRules = async (applyToWhatsApp: boolean) => {
    if (!activeGroup) return;
    setGeneratingRules(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ standardizedText: string }>(`/api/groups/${activeGroup.id}/standardize-rules`, {
        method: 'POST',
        body: JSON.stringify({
          rawDraft: rulesDraft,
          style: rulesStyle,
          applyToWhatsApp,
        }),
      });
      setGeneratedRules(res.standardizedText);
      if (applyToWhatsApp) {
        setFeedback({ type: 'ok', text: 'Descrição oficial em PT-BR aplicada no WhatsApp.' });
        await loadData();
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message });
    } finally {
      setGeneratingRules(false);
    }
  };

  const adminGroupJids = new Set(communities.map((c) => c.adminGroupJid).filter(Boolean) as string[]);
  const adminGroups = groups.filter((g) => g.botIsAdmin);
  const memberOnlyGroups = groups.filter((g) => !g.botIsAdmin);

  const matchesSearch = (g: WhatsAppGroup) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      g.name.toLowerCase().includes(q) ||
      g.groupJid.toLowerCase().includes(q) ||
      (g.communityName || '').toLowerCase().includes(q)
    );
  };

  const matchesRole = (g: WhatsAppGroup) => {
    if (roleFilter === 'ADMIN') return g.botIsAdmin;
    if (roleFilter === 'MEMBER') return !g.botIsAdmin;
    if (roleFilter === 'COMMUNITIES') return Boolean(g.isCommunity || g.isCommunityAnnounce || g.communityId);
    return true;
  };

  const filteredCatalog = groups.filter((g) => matchesSearch(g) && matchesRole(g));
  const filteredAdminGroups = adminGroups.filter(matchesSearch);

  const toggleExpand = (key: string) => {
    setExpandedSets((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleAllSets = (open: boolean) => {
    const next: Record<string, boolean> = { STANDALONE: open };
    communities.forEach((c) => {
      next[c.id] = open;
    });
    setExpandedSets(next);
  };

  return (
    <div className="space-y-6">
      {/* Header + Sync + Shortcut */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <GradientText text="Comunidades, Grupos & Controle de Moderação" />
          </h1>
          <p className="text-sm text-[var(--muted)]">
            Sincronização automática ao conectar no WhatsApp, tabela expansível por conjunto e chaves rápidas de controle.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {onNavigate && (
            <RippleButton variant="secondary" onClick={() => onNavigate('commands')}>
              <AnimatedIconsax name="setting" size={16} />
              <span>Comandos WhatsApp</span>
            </RippleButton>
          )}
          <RippleButton onClick={handleSyncAll} disabled={syncing}>
            <AnimatedIconsax name="refresh" size={16} spinning={syncing} />
            <span>{syncing ? 'Sincronizando...' : 'Sincronizar do WhatsApp'}</span>
          </RippleButton>
        </div>
      </div>

      <GuideBanner
        title="Como configurar seus Grupos e Comunidades passo a passo"
        summary="Aqui ficam todos os grupos e comunidades encontrados no(s) seu(s) chip(s). Você vê em quais você é Administrador (onde o bot pode moderar e enviar avisos) e pode ligar cada proteção sem complicação."
        steps={[
          {
            title: '1. Clique em "Sincronizar do WhatsApp"',
            detail:
              'Sempre que entrar em um novo grupo ou criar uma comunidade no celular, clique no botão azul ali em cima para puxar tudo automaticamente.',
          },
          {
            title: '2. Use as Chaves Rápidas ou Abra Detalhes',
            detail:
              'Na visão "Grupos que Administro", você liga direto: Apresentação, Expulsão por Não Se Apresentar, Fechamento Noturno e Conversa IA. Clique em Configurar para abrir as opções completas.',
          },
          {
            title: '3. Ative Entradas & Histórico Automático',
            detail:
              'Dentro das configurações de qualquer grupo, na aba "Entradas & Histórico", ligue o envio automático das últimas mensagens para o recém-chegado nunca ficar perdido.',
          },
        ]}
        options={[
          {
            term: 'Bot Ativo vs IA Conversa no Grupo',
            explanation:
              '"Bot Ativo" mantém proteções (anti-link, apresentação, comandos) funcionando. "IA Conversa" permite que o robô bata papo ou tire dúvidas naturalmente no chat.',
          },
          {
            term: 'Histórico Automático ao Entrar',
            explanation:
              'Envia automaticamente no privado do novato as últimas X mensagens guardadas do grupo assim que ele entra ou tem o pedido aprovado.',
          },
          {
            term: 'Modo Noturno (Fechar Grupo)',
            explanation:
              'Fecha e abre o grupo automaticamente nos horários definidos para descansar à noite (ex: fecha 22h e reabre 07h).',
          },
          {
            term: 'Quarentena / Revisão Staff',
            explanation:
              'Envia mídias ou figurinhas duvidosas para os admins decidirem antes de expor ou punir o membro.',
          },
        ]}
        tip="Lembre-se: para expulsar infratores, apagar mensagens ou fechar o grupo, o chip do bot conectado precisa estar marcado como Administrador lá dentro do WhatsApp."
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)]">
          <div className="text-xs text-[var(--muted)]">Comunidades Sincronizadas</div>
          <div className="text-2xl font-extrabold mt-1 text-[var(--foreground)]">{communities.length}</div>
        </div>
        <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)]">
          <div className="text-xs text-[var(--muted)]">Total de Grupos</div>
          <div className="text-2xl font-extrabold mt-1 text-[var(--foreground)]">{groups.length}</div>
        </div>
        <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)]">
          <div className="text-xs text-[var(--muted)]">Grupos que Administro</div>
          <div className="text-2xl font-extrabold mt-1 text-emerald-400">{adminGroups.length}</div>
        </div>
        <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)]">
          <div className="text-xs text-[var(--muted)]">Apenas Participo (Usuário)</div>
          <div className="text-2xl font-extrabold mt-1 text-[var(--muted)]">{memberOnlyGroups.length}</div>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
          }`}
        >
          <AnimatedIconsax name={feedback.type === 'ok' ? 'tickCircle' : 'warning'} size={18} />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Main View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AnimatedTabs
          value={viewMode}
          onChange={setViewMode}
          tabs={[
            { id: 'admin_panel', label: `Grupos que Administro (${adminGroups.length})`, icon: 'shieldTick' },
            { id: 'catalog', label: `Todos Grupos & Comunidades (${groups.length})`, icon: 'people' },
            { id: 'communities', label: 'Gerenciar Comunidades & Staff', icon: 'folderAdd' },
          ]}
        />

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar grupo, comunidade ou JID..."
          className="nwa-input max-w-xs"
        />
      </div>

      {/* Barra de Seleção & Reset de Links de Convite em Lote */}
      {groups.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <AnimatedIconsax name="link" size={16} className="text-[var(--accent)] shrink-0" />
            <span className="font-semibold text-[var(--foreground)]">Reset de Links de Convite:</span>
            <span className="text-[var(--muted)]">
              {selectedCommunityIds.length > 0 || selectedGroupIds.length > 0
                ? `${selectedCommunityIds.length} comunidade(s) e ${selectedGroupIds.length} grupo(s) selecionado(s)`
                : 'Marque comunidades/grupos abaixo ou resete todos onde é administrador (WhatsApp: !reset e !reset_todos)'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {adminGroups.length > 0 && (
              <RippleButton
                variant="secondary"
                className="px-2.5 py-1.5"
                onClick={() => {
                  const allSelected =
                    adminGroups.every((g) => selectedGroupIds.includes(g.id)) &&
                    communities.every((c) => selectedCommunityIds.includes(c.id));
                  if (allSelected) {
                    setSelectedGroupIds([]);
                    setSelectedCommunityIds([]);
                  } else {
                    setSelectedGroupIds(adminGroups.map((g) => g.id));
                    setSelectedCommunityIds(communities.map((c) => c.id));
                  }
                }}
              >
                <span>
                  {adminGroups.every((g) => selectedGroupIds.includes(g.id)) &&
                  communities.every((c) => selectedCommunityIds.includes(c.id))
                    ? 'Desmarcar Todos'
                    : 'Selecionar Tudo (Admin)'}
                </span>
              </RippleButton>
            )}
            {(selectedCommunityIds.length > 0 || selectedGroupIds.length > 0) && (
              <>
                <RippleButton
                  variant="secondary"
                  className="px-2.5 py-1.5"
                  onClick={() => {
                    setSelectedCommunityIds([]);
                    setSelectedGroupIds([]);
                  }}
                >
                  <span>Limpar</span>
                </RippleButton>
                <RippleButton
                  onClick={() => handleBulkRevokeLinks()}
                  disabled={revokingLinks}
                  className="px-3 py-1.5"
                >
                  <AnimatedIconsax name="refresh" size={14} spinning={revokingLinks} />
                  <span>
                    {revokingLinks
                      ? 'Resetando...'
                      : `Resetar Selecionados (${selectedCommunityIds.length + selectedGroupIds.length})`}
                  </span>
                </RippleButton>
              </>
            )}
            {adminGroups.length > 0 && (
              <RippleButton
                variant="danger"
                className="px-3 py-1.5"
                onClick={() => handleBulkRevokeLinks({ allAdminGroups: true })}
                disabled={revokingLinks}
              >
                <AnimatedIconsax name="shieldSecurity" size={14} />
                <span>{revokingLinks ? 'Resetando...' : `Resetar Todos Admin (${adminGroups.length})`}</span>
              </RippleButton>
            )}
          </div>
        </div>
      )}

      {/* VIEW 1: GRUPOS QUE ADMINISTRO (Chaves Seletoras Rápidas por Comunidade & Grupo) */}
      {viewMode === 'admin_panel' && (
        <div className="space-y-5">
          {filteredAdminGroups.length === 0 ? (
            <AnimatedCard className={`p-10 text-center ${cardBg} space-y-2`}>
              <div className="font-bold text-sm text-[var(--foreground)]">
                Nenhum grupo onde o chip conectado seja administrador encontrado
              </div>
              <div className="text-xs text-[var(--muted)]">
                Conecte um chip WhatsApp em Chips & OpenWA e clique em "Sincronizar do WhatsApp".
              </div>
            </AnimatedCard>
          ) : (
            [
              ...communities.map((c) => ({
                key: c.id,
                community: c,
                items: filteredAdminGroups.filter((g) => g.communityId === c.id),
              })),
              {
                key: 'STANDALONE',
                community: null,
                items: filteredAdminGroups.filter((g) => !g.communityId),
              },
            ]
              .filter((bucket) => bucket.items.length > 0)
              .map((bucket) => (
                <AnimatedCard key={bucket.key} className={`${cardBg} p-0 overflow-hidden`}>
                  {/* Community Header / Quick Bulk Switches */}
                  <div className="p-4 bg-[var(--surface-secondary)]/80 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        {bucket.community && (
                          <input
                            type="checkbox"
                            checked={selectedCommunityIds.includes(bucket.community.id)}
                            onChange={() => toggleCommunitySelection(bucket.community!.id)}
                            title="Selecionar esta comunidade para reset de links"
                            className="w-4 h-4 rounded accent-[var(--accent)] cursor-pointer shrink-0"
                          />
                        )}
                        <AnimatedIconsax name="people" size={18} className="text-[var(--accent)]" />
                        <span className="font-bold text-sm text-[var(--foreground)]">
                          {bucket.community ? bucket.community.name : 'Grupos Avulsos Administrados'}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400">
                          {bucket.items.length} grupo(s) admin
                        </span>
                      </div>
                      {bucket.community && (
                        <div className="text-[11px] text-[var(--muted)] mt-0.5">
                          Grupo de Staff/Admins desta comunidade:{' '}
                          <strong className="text-[var(--foreground)]">
                            {bucket.community.adminGroupName || 'Não definido'}
                          </strong>
                        </div>
                      )}
                    </div>

                    {bucket.community && (
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <select
                          value={bucket.community.adminGroupJid || ''}
                          onChange={(e) => handleCommunityStaffChange(bucket.community!, e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                          title="Selecionar grupo da administração para receber alertas desta comunidade"
                        >
                          <option value="">Selecionar Grupo Staff...</option>
                          {groups.map((grp) => (
                            <option key={grp.id} value={grp.groupJid}>
                              Staff: {grp.name}
                            </option>
                          ))}
                        </select>
                        <RippleButton
                          variant="secondary"
                          className="px-2.5 py-1.5"
                          onClick={() =>
                            handleBulkCommunityPatch(
                              bucket.community!.id,
                              { aiEnabled: !bucket.items.every((i) => i.config.aiEnabled) },
                              'Gege IA na comunidade'
                            )
                          }
                        >
                          <span>
                            {bucket.items.every((i) => i.config.aiEnabled) ? 'Desligar Gege IA Aqui' : 'Ligar Gege IA na Comunidade'}
                          </span>
                        </RippleButton>
                        <RippleButton
                          variant="secondary"
                          className="px-2.5 py-1.5"
                          disabled={revokingLinks}
                          onClick={() =>
                            handleBulkRevokeLinks({
                              communityIds: [bucket.community!.id],
                              confirmLabel: `Resetar os links de convite de todos os grupos administrados da comunidade "${bucket.community!.name}"?`,
                            })
                          }
                        >
                          <AnimatedIconsax name="link" size={14} />
                          <span>Resetar Links da Comunidade</span>
                        </RippleButton>
                      </div>
                    )}
                  </div>

                  {/* Admin Group Cards with Selector Switches */}
                  <div className="divide-y divide-[var(--separator)]">
                    {bucket.items.map((g) => {
                      const kickEnabled = g.config.presentationActionOnExpire === 'kick';
                      const kind = getGroupKindLabel(g, adminGroupJids);
                      return (
                        <div key={g.id} className="p-4 space-y-3 hover:bg-[var(--surface-secondary)]/30 transition-colors">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={selectedGroupIds.includes(g.id)}
                                  onChange={() => toggleGroupSelection(g.id)}
                                  title="Selecionar este grupo para reset de link em lote"
                                  className="w-4 h-4 rounded accent-[var(--accent)] cursor-pointer shrink-0"
                                />
                                <span className="font-bold text-sm text-[var(--foreground)]">{g.name}</span>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${kind.tone}`}>
                                  {kind.label}
                                </span>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-400">
                                  {g.botRole === 'OWNER' ? 'Dono' : 'Admin'}
                                </span>
                                {g.isLocked && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-400">
                                    Chat Fechado
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[var(--muted)] mt-0.5">
                                {g.participantsCount} membros • Noturno: {g.config.nightCloseTime}–{g.config.nightOpenTime}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <FlipButton
                                onClick={() => handleManualSetting(g.id, g.isLocked ? 'open' : 'close')}
                                front={
                                  <span className="inline-flex items-center gap-1 text-xs">
                                    <AnimatedIconsax name={g.isLocked ? 'unlock' : 'lock'} size={14} />
                                    <span>{g.isLocked ? 'Abrir Chat' : 'Fechar Chat'}</span>
                                  </span>
                                }
                                back={<span>{g.isLocked ? 'Liberar Agora' : 'Trancar Agora'}</span>}
                              />
                              <RippleButton
                                variant="secondary"
                                className="px-2.5 py-1.5"
                                disabled={revokingLinks}
                                onClick={() =>
                                  handleBulkRevokeLinks({
                                    groupIds: [g.id],
                                    confirmLabel: `Resetar o link de convite de "${g.name}"?`,
                                  })
                                }
                              >
                                <AnimatedIconsax name="link" size={14} />
                                <span>Resetar Link</span>
                              </RippleButton>
                              <RippleButton variant="secondary" className="px-3 py-1.5" onClick={() => openGroupEditor(g)}>
                                <AnimatedIconsax name="setting" size={14} />
                                <span>Avançado & Regras</span>
                              </RippleButton>
                            </div>
                          </div>

                          {/* Direct Selector Switches */}
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 pt-1">
                            <div className="p-2.5 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] flex flex-col gap-1.5">
                              <AnimatedSwitch
                                checked={g.config.botEnabled}
                                onCheckedChange={(v) => quickUpdateConfig(g, { botEnabled: v })}
                                label="Bot Ativo"
                              />
                              <span className="text-[10px] text-[var(--muted)]">Opera moderação e respostas</span>
                            </div>

                            <div className="p-2.5 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] flex flex-col gap-1.5">
                              <AnimatedSwitch
                                checked={g.config.presentationEnabled}
                                onCheckedChange={(v) => quickUpdateConfig(g, { presentationEnabled: v })}
                                label="Apresentação"
                              />
                              <select
                                value={g.config.presentationMinutes}
                                onChange={(e) =>
                                  quickUpdateConfig(g, { presentationMinutes: Number(e.target.value) })
                                }
                                className="px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[10px] text-[var(--foreground)]"
                              >
                                <option value={30}>Prazo: 30 min</option>
                                <option value={60}>Prazo: 1 hora</option>
                                <option value={120}>Prazo: 2 horas</option>
                                <option value={240}>Prazo: 4 horas</option>
                                <option value={720}>Prazo: 12 horas</option>
                              </select>
                            </div>

                            <div className="p-2.5 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] flex flex-col gap-1.5">
                              <AnimatedSwitch
                                checked={kickEnabled}
                                onCheckedChange={(v) =>
                                  quickUpdateConfig(g, {
                                    presentationActionOnExpire: v ? 'kick' : 'notify_admins',
                                  })
                                }
                                label="Expulsão s/ Apres."
                              />
                              <span className="text-[10px] text-[var(--muted)]">
                                {kickEnabled ? 'Remove após expirar' : 'Só avisa Staff'}
                              </span>
                            </div>

                            <div className="p-2.5 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] flex flex-col gap-1.5">
                              <AnimatedSwitch
                                checked={g.config.nightModeEnabled}
                                onCheckedChange={(v) => quickUpdateConfig(g, { nightModeEnabled: v })}
                                label="Fechamento Autom."
                              />
                              <span className="text-[10px] text-[var(--muted)]">
                                Fecha {g.config.nightCloseTime} / Abre {g.config.nightOpenTime}
                              </span>
                            </div>

                            <div className="p-2.5 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] flex flex-col gap-1.5">
                              <AnimatedSwitch
                                checked={g.config.aiEnabled}
                                onCheckedChange={(v) => quickUpdateConfig(g, { aiEnabled: v })}
                                label="Gege IA Conversa"
                              />
                              <select
                                value={g.config.aiTriggerMode}
                                onChange={(e) =>
                                  quickUpdateConfig(g, { aiTriggerMode: e.target.value as any })
                                }
                                className="px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[10px] text-[var(--foreground)]"
                              >
                                <option value="mention_or_reply">@Menção / Resposta</option>
                                <option value="active_debate">Debate Ativo</option>
                                <option value="keywords">Palavras-chave</option>
                              </select>
                            </div>
                          </div>

                          {/* Outras Opcoes Rapidas */}
                          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                            <AnimatedSwitch
                              checked={g.config.blockInternationalNumbers}
                              onCheckedChange={(v) => quickUpdateConfig(g, { blockInternationalNumbers: v })}
                              label="Bloquear DDI Internacional"
                            />
                            <AnimatedSwitch
                              checked={g.config.enforceGlobalBlacklist}
                              onCheckedChange={(v) => quickUpdateConfig(g, { enforceGlobalBlacklist: v })}
                              label="Lista Negra Global"
                            />
                            <AnimatedSwitch
                              checked={g.config.antiLinkMode !== 'off'}
                              onCheckedChange={(v) =>
                                quickUpdateConfig(g, {
                                  antiLinkMode: v ? 'whatsapp_groups_only' : 'off',
                                })
                              }
                              label="Anti-Link"
                            />
                            <AnimatedSwitch
                              checked={g.config.antiFloodEnabled}
                              onCheckedChange={(v) => quickUpdateConfig(g, { antiFloodEnabled: v })}
                              label="Anti-Flood"
                            />
                            <AnimatedSwitch
                              checked={g.config.antiRaidEnabled}
                              onCheckedChange={(v) => quickUpdateConfig(g, { antiRaidEnabled: v })}
                              label="Anti-Raid"
                            />
                            <AnimatedSwitch
                              checked={g.config.commandsEnabled}
                              onCheckedChange={(v) => quickUpdateConfig(g, { commandsEnabled: v })}
                              label="Comandos (!)"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </AnimatedCard>
              ))
          )}
        </div>
      )}

      {/* VIEW 2: TABELA EXPANSIVEL DE TODOS OS GRUPOS & COMUNIDADES */}
      {viewMode === 'catalog' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['ALL', `Todos (${groups.length})`],
                  ['ADMIN', `Sou Admin (${adminGroups.length})`],
                  ['MEMBER', `Sou Usuário (${memberOnlyGroups.length})`],
                  ['COMMUNITIES', 'Comunidades & Subgrupos'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRoleFilter(id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    roleFilter === id
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                      : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <RippleButton variant="secondary" className="px-3 py-1.5" onClick={() => toggleAllSets(true)}>
                <span>Expandir Todos</span>
              </RippleButton>
              <RippleButton variant="secondary" className="px-3 py-1.5" onClick={() => toggleAllSets(false)}>
                <span>Recolher Todos</span>
              </RippleButton>
            </div>
          </div>

          <AnimatedCard className={`${cardBg} p-0 overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--surface-secondary)] text-[var(--muted)] uppercase border-b border-[var(--border)]">
                  <tr>
                    <th className="p-3.5">Conjunto / Grupo & JID</th>
                    <th className="p-3.5">Tipo</th>
                    <th className="p-3.5">Meu Cargo</th>
                    <th className="p-3.5">Participantes & Chat</th>
                    <th className="p-3.5">Chips Conectados</th>
                    <th className="p-3.5">Automações Ativas</th>
                    <th className="p-3.5 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--separator)]">
                  {[
                    ...communities.map((c) => ({
                      key: c.id,
                      title: c.name,
                      subtitle: c.waParentJid || 'Comunidade gerenciada',
                      staffName: c.adminGroupName,
                      isStandalone: false,
                      items: filteredCatalog.filter((g) => g.communityId === c.id),
                    })),
                    {
                      key: 'STANDALONE',
                      title: 'Grupos Avulsos (Sem Comunidade)',
                      subtitle: 'Grupos independentes sincronizados',
                      staffName: null,
                      isStandalone: true,
                      items: filteredCatalog.filter((g) => !g.communityId),
                    },
                  ]
                    .filter((set) => set.items.length > 0)
                    .map((set) => {
                      const isExpanded = expandedSets[set.key] !== false;
                      const setAdmins = set.items.filter((i) => i.botIsAdmin).length;
                      const setMembers = set.items.length - setAdmins;
                      const totalM = set.items.reduce((acc, cur) => acc + cur.participantsCount, 0);

                      return (
                        <FragmentSetRows
                          key={set.key}
                          setKey={set.key}
                          communityId={set.isStandalone ? null : set.key}
                          isCommunitySelected={!set.isStandalone && selectedCommunityIds.includes(set.key)}
                          onToggleSelectCommunity={() => toggleCommunitySelection(set.key)}
                          selectedGroupIds={selectedGroupIds}
                          onToggleSelectGroup={toggleGroupSelection}
                          title={set.title}
                          subtitle={set.subtitle}
                          staffName={set.staffName}
                          totalGroups={set.items.length}
                          adminCount={setAdmins}
                          memberCount={setMembers}
                          totalParticipants={totalM}
                          isExpanded={isExpanded}
                          onToggle={() => toggleExpand(set.key)}
                          items={set.items}
                          adminGroupJids={adminGroupJids}
                          onEdit={openGroupEditor}
                          onToggleLock={handleManualSetting}
                          onRevokeGroup={(g) =>
                            handleBulkRevokeLinks({
                              groupIds: [g.id],
                              confirmLabel: `Resetar o link de convite de "${g.name}"?`,
                            })
                          }
                        />
                      );
                    })}

                  {filteredCatalog.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-[var(--muted)]">
                        Nenhum grupo ou comunidade encontrado para este filtro.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </AnimatedCard>
        </div>
      )}

      {/* VIEW 3: GERENCIADOR DE COMUNIDADES */}
      {viewMode === 'communities' && (
        <AnimatedAccordion
          title={editingCommId ? 'Editando Comunidade Selecionada' : 'Criar / Editar Comunidade & Grupo de Admins'}
          icon="folderAdd"
          defaultOpen
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[var(--muted)] mb-1">Nome da Comunidade</label>
              <input
                type="text"
                value={commName}
                onChange={(e) => setCommName(e.target.value)}
                placeholder="Ex: Comunidade Principal"
                className="nwa-input"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--muted)] mb-1">Grupo de Admins / Staff desta Comunidade</label>
              <select
                value={commAdminJid}
                onChange={(e) => setCommAdminJid(e.target.value)}
                className="nwa-input nwa-select"
              >
                <option value="">Nenhum grupo de Staff selecionado</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.groupJid}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {groups.length > 0 && (
            <div>
              <label className="block text-xs text-[var(--muted)] mb-1.5">Vincular grupos a esta comunidade:</label>
              <div className="flex flex-wrap gap-2 max-h-44 overflow-y-auto p-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                {groups.map((g) => {
                  const checked = commSelectedGroups.includes(g.id);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() =>
                        setCommSelectedGroups((prev) =>
                          checked ? prev.filter((x) => x !== g.id) : [...prev, g.id]
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition ${
                        checked
                          ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400'
                          : 'bg-[var(--field-background)] border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)]'
                      }`}
                    >
                      {g.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex gap-2">
            <RippleButton onClick={handleSaveCommunity}>
              <AnimatedIconsax name="tickCircle" size={16} />
              <span>{editingCommId ? 'Salvar Comunidade' : 'Criar Comunidade'}</span>
            </RippleButton>
            {editingCommId && (
              <RippleButton
                variant="secondary"
                onClick={() => {
                  setEditingCommId(null);
                  setCommName('');
                  setCommAdminJid('');
                  setCommSelectedGroups([]);
                }}
              >
                <span>Cancelar</span>
              </RippleButton>
            )}
          </div>

          {communities.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
              {communities.map((c) => (
                <div
                  key={c.id}
                  className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={selectedCommunityIds.includes(c.id)}
                        onChange={() => toggleCommunitySelection(c.id)}
                        title="Selecionar comunidade para reset de link"
                        className="w-4 h-4 rounded accent-[var(--accent)] cursor-pointer shrink-0"
                      />
                      <div className="font-bold text-sm truncate">{c.name}</div>
                    </div>
                    <div className="text-[11px] text-[var(--accent)] mt-0.5">
                      Staff: {c.adminGroupName || 'Não definido'}
                    </div>
                    <div className="text-[11px] text-[var(--muted)]">
                      {c.groupsCount} grupo(s) • {c.adminGroupsCount || 0} admin • {c.totalParticipants || 0} membros
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-1 gap-2">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCommId(c.id);
                          setCommName(c.name);
                          setCommAdminJid(c.adminGroupJid || '');
                          setCommSelectedGroups(groups.filter((g) => g.communityId === c.id).map((g) => g.id));
                        }}
                        className="text-xs text-emerald-400 font-semibold hover:underline cursor-pointer"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleBulkRevokeLinks({
                            communityIds: [c.id],
                            confirmLabel: `Resetar links dos grupos administrados da comunidade "${c.name}"?`,
                          })
                        }
                        className="text-xs text-[var(--accent)] font-semibold hover:underline cursor-pointer"
                      >
                        Resetar Links
                      </button>
                    </div>
                    <IconButton
                      icon="trash"
                      tone="rose"
                      onClick={async () => {
                        if (!confirm(`Excluir comunidade "${c.name}"?`)) return;
                        await apiFetch(`/api/groups/communities/${c.id}`, { method: 'DELETE' });
                        await loadData();
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </AnimatedAccordion>
      )}

      {/* MODAL EDITOR AVANCADO DO GRUPO */}
      <AnimatedSheet
        open={Boolean(activeGroup && draftConfig)}
        onClose={() => setActiveGroup(null)}
        title={activeGroup ? `Configuração Avançada — ${activeGroup.name}` : ''}
        subtitle={activeGroup?.groupJid}
        size="xl"
        footer={
          activeGroup ? (
            <>
              {activeGroup.botIsAdmin && (
                <RippleButton
                  variant="secondary"
                  disabled={revokingLinks}
                  onClick={() =>
                    handleBulkRevokeLinks({
                      groupIds: [activeGroup.id],
                      confirmLabel: `Resetar o link de convite de "${activeGroup.name}" agora?`,
                    })
                  }
                >
                  <AnimatedIconsax name="link" size={15} />
                  <span>{revokingLinks ? 'Resetando...' : 'Resetar Link deste Grupo'}</span>
                </RippleButton>
              )}
              <RippleButton variant="secondary" onClick={() => setActiveGroup(null)}>
                <span>Fechar</span>
              </RippleButton>
              <RippleButton onClick={handleSaveGroupConfig} disabled={saving}>
                <AnimatedIconsax name="tickCircle" size={16} />
                <span>{saving ? 'Salvando...' : 'Salvar Regras do Grupo'}</span>
              </RippleButton>
            </>
          ) : undefined
        }
      >
        {activeGroup && draftConfig && (
          <div className="space-y-4 min-w-0">
            {feedback && (
              <div
                className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                  feedback.type === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                }`}
              >
                <AnimatedIconsax name={feedback.type === 'ok' ? 'tickCircle' : 'warning'} size={16} />
                <span className="min-w-0 break-words">{feedback.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="min-w-0">
                <label className="block text-[var(--muted)] mb-1">Comunidade</label>
                <select
                  value={draftCommunityId}
                  onChange={(e) => setDraftCommunityId(e.target.value)}
                  className="nwa-input nwa-select"
                >
                  <option value="">Sem Comunidade</option>
                  {communities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-[var(--muted)] mb-1">Chip Titular</label>
                <select
                  value={draftInstanceId}
                  onChange={(e) => setDraftInstanceId(e.target.value)}
                  className="nwa-input nwa-select"
                >
                  <option value="">Automático (Principal/Failover)</option>
                  {instances.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.role})
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-[var(--muted)] mb-1">Staff Override</label>
                <select
                  value={draftAdminOverride}
                  onChange={(e) => setDraftAdminOverride(e.target.value)}
                  className="nwa-input nwa-select"
                >
                  <option value="">Usar o da Comunidade</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.groupJid}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <AnimatedTabs
              value={groupSubTab}
              wrap
              className="w-full"
              onChange={(tabVal) => {
                setGroupSubTab(tabVal);
                if (tabVal === 'requests' && activeGroup) {
                  loadGroupRequestsAndHistory(activeGroup.id);
                } else if (tabVal === 'engagement' && activeGroup) {
                  loadGroupExtras(activeGroup);
                }
              }}
              tabs={[
                { id: 'intro', label: 'Apresentação', icon: 'userTick' },
                { id: 'requests', label: 'Entradas & Histórico', icon: 'people' },
                { id: 'night', label: 'Noturno', icon: 'clock' },
                { id: 'shield', label: 'Blindagem', icon: 'shieldSecurity' },
                { id: 'ai', label: 'Agente IA', icon: 'magic' },
                { id: 'rules', label: 'Regras PT-BR', icon: 'document' },
                { id: 'engagement', label: 'Strikes & Ranking', icon: 'activity' },
              ]}
            />

            {groupSubTab === 'requests' && (
              <div className="space-y-4 pt-1 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <AnimatedSwitch
                    checked={Boolean(draftConfig.autoApproveJoinRequests)}
                    onCheckedChange={(v) =>
                      setDraftConfig({ ...draftConfig, autoApproveJoinRequests: v })
                    }
                    label="Aprovar solicitações de entrada automaticamente"
                  />
                  <AnimatedSwitch
                    checked={draftConfig.autoSendHistoryOnJoin !== false}
                    onCheckedChange={(v) =>
                      setDraftConfig({ ...draftConfig, autoSendHistoryOnJoin: v })
                    }
                    label="Enviar histórico recente do grupo ao entrar/aprovar"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <div>
                    <label className="block text-[var(--muted)] mb-1">Qtd. de mensagens no histórico enviado</label>
                    <input
                      type="number"
                      min={3}
                      max={50}
                      value={draftConfig.historyMessagesCount || 25}
                      onChange={(e) =>
                        setDraftConfig({ ...draftConfig, historyMessagesCount: Number(e.target.value) })
                      }
                      className="nwa-input"
                    />
                  </div>
                  <div className="pt-4">
                    <RippleButton
                      variant="secondary"
                      onClick={() => activeGroup && loadGroupRequestsAndHistory(activeGroup.id)}
                      disabled={loadingRequests}
                    >
                      <AnimatedIconsax name="refresh" size={14} spinning={loadingRequests} />
                      <span>Atualizar Pendentes & Histórico</span>
                    </RippleButton>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">Solicitações Aguardando Aprovação ({joinRequests.length})</span>
                    {joinRequests.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleJoinRequestAction(joinRequests.map((r) => r.jid), 'approve')}
                        className="text-emerald-400 font-semibold hover:underline cursor-pointer"
                      >
                        Aprovar Todas ({joinRequests.length})
                      </button>
                    )}
                  </div>
                  {joinRequests.length === 0 ? (
                    <div className="text-[var(--muted)]">Nenhuma solicitação pendente neste grupo no momento.</div>
                  ) : (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {joinRequests.map((r) => (
                        <div key={r.jid} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)]">
                          <span className="font-mono">{r.jid.split('@')[0]}</span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleJoinRequestAction([r.jid], 'approve')}
                              className="px-2 py-1 rounded bg-emerald-500/20 text-emerald-300 font-semibold cursor-pointer"
                            >
                              Aceitar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleJoinRequestAction([r.jid], 'reject')}
                              className="px-2 py-1 rounded bg-rose-500/20 text-rose-300 font-semibold cursor-pointer"
                            >
                              Recusar
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] space-y-2">
                  <div className="font-bold">Buffer Recente do Grupo ({recentMessages.length} mensagens)</div>
                  <div className="space-y-1 max-h-44 overflow-y-auto">
                    {recentMessages.slice(-10).map((m) => (
                      <div key={m.id} className="text-[11px] text-[var(--muted)]">
                        <strong className="text-[var(--foreground)]">{m.sender_name}:</strong> {m.message_text}
                      </div>
                    ))}
                    {recentMessages.length === 0 && (
                      <div className="text-[var(--muted)]">Mensagens enviadas após a conexão aparecem aqui para envio automático aos recém-chegados.</div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {groupSubTab === 'intro' && (
              <div className="space-y-4 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <AnimatedSwitch
                    checked={draftConfig.presentationEnabled}
                    onCheckedChange={(v) => setDraftConfig({ ...draftConfig, presentationEnabled: v })}
                    label="Exigir apresentação neste grupo"
                  />
                  <AnimatedSwitch
                    checked={draftConfig.presentationActionOnExpire === 'kick'}
                    onCheckedChange={(v) =>
                      setDraftConfig({
                        ...draftConfig,
                        presentationActionOnExpire: v ? 'kick' : 'notify_admins',
                      })
                    }
                    label="Expulsar automaticamente ao expirar"
                  />
                  <AnimatedSwitch
                    checked={draftConfig.exemptVeteransFromCommunity}
                    onCheckedChange={(v) =>
                      setDraftConfig({ ...draftConfig, exemptVeteransFromCommunity: v })
                    }
                    label="Dispensar veteranos da comunidade"
                  />
                  <AnimatedSwitch
                    checked={draftConfig.pvWarningEnabled}
                    onCheckedChange={(v) => setDraftConfig({ ...draftConfig, pvWarningEnabled: v })}
                    label="Enviar aviso no PV antes da remoção"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-[var(--muted)] mb-1">Prazo (minutos)</label>
                    <input
                      type="number"
                      min={5}
                      value={draftConfig.presentationMinutes}
                      onChange={(e) =>
                        setDraftConfig({ ...draftConfig, presentationMinutes: Number(e.target.value) })
                      }
                      className="nwa-input"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--muted)] mb-1">Aviso PV (minutos antes)</label>
                    <input
                      type="number"
                      min={5}
                      value={draftConfig.pvWarningMinutesBefore}
                      onChange={(e) =>
                        setDraftConfig({ ...draftConfig, pvWarningMinutesBefore: Number(e.target.value) })
                      }
                      className="nwa-input"
                    />
                  </div>
                </div>
              </div>
            )}

            {groupSubTab === 'night' && (
              <div className="space-y-4 pt-1">
                <AnimatedSwitch
                  checked={draftConfig.nightModeEnabled}
                  onCheckedChange={(v) => setDraftConfig({ ...draftConfig, nightModeEnabled: v })}
                  label="Ativar Modo Noturno Automático (Horário de Brasília)"
                />
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-[var(--muted)] mb-1">Horário de Fechamento</label>
                    <input
                      type="time"
                      value={draftConfig.nightCloseTime}
                      onChange={(e) => setDraftConfig({ ...draftConfig, nightCloseTime: e.target.value })}
                      className="nwa-input"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--muted)] mb-1">Horário de Abertura</label>
                    <input
                      type="time"
                      value={draftConfig.nightOpenTime}
                      onChange={(e) => setDraftConfig({ ...draftConfig, nightOpenTime: e.target.value })}
                      className="nwa-input"
                    />
                  </div>
                </div>
              </div>
            )}

            {groupSubTab === 'shield' && (
              <div className="space-y-4 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-[var(--muted)] mb-1">Política Anti-Link</label>
                    <select
                      value={draftConfig.antiLinkMode}
                      onChange={(e) => setDraftConfig({ ...draftConfig, antiLinkMode: e.target.value as any })}
                      className="nwa-input nwa-select"
                    >
                      <option value="off">Desativado</option>
                      <option value="whatsapp_groups_only">Só Links de WhatsApp</option>
                      <option value="whitelist_only">Apenas Whitelist</option>
                      <option value="block_all">Bloquear Todos Links</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[var(--muted)] mb-1">Punição Anti-Link</label>
                    <select
                      value={draftConfig.antiLinkPenalty}
                      onChange={(e) => setDraftConfig({ ...draftConfig, antiLinkPenalty: e.target.value as any })}
                      className="nwa-input nwa-select"
                    >
                      <option value="delete_warn">Apagar + Avisar</option>
                      <option value="strike">Apagar + Strike</option>
                      <option value="kick">Apagar + Remover</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[var(--muted)] mb-1">Máx. Strikes p/ Ban</label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={draftConfig.maxStrikesBeforeKick}
                      onChange={(e) =>
                        setDraftConfig({ ...draftConfig, maxStrikesBeforeKick: Number(e.target.value) })
                      }
                      className="nwa-input"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {[
                    { key: 'antiFloodEnabled', label: 'Anti-Flood / Spam' },
                    { key: 'antiStickerFloodEnabled', label: 'Anti-Flood Figurinhas' },
                    { key: 'blockFrequentForwards', label: 'Anti-Encaminhamento' },
                    { key: 'blockHiddenMentions', label: 'Anti-Marcação Fantasma' },
                    { key: 'antiToxicEnabled', label: 'Filtro Palavras Proibidas' },
                    { key: 'antiRaidEnabled', label: 'Escudo Anti-Raid' },
                    { key: 'blockInternationalNumbers', label: 'Barrar DDI Internacional' },
                    { key: 'enforceGlobalBlacklist', label: 'Lista Negra Universal + Global' },
                    { key: 'aiAnalyzeStickersAndImages', label: 'Auditar Figurinhas/Imagens (Hash Universal)' },
                    { key: 'aiAnalyzeAudio', label: 'Transcrever & Auditar Áudios (PTT IA)' },
                    { key: 'quarantineUncertainMedia', label: 'Escalar Dúvidas p/ Revisão Admins' },
                    { key: 'commandsEnabled', label: 'Comandos WhatsApp' },
                    { key: 'deleteCommandMessages', label: 'Apagar Mensagem de Comando' },
                  ].map((item) => (
                    <AnimatedSwitch
                      key={item.key}
                      checked={Boolean((draftConfig as any)[item.key])}
                      onCheckedChange={(v) =>
                        setDraftConfig({ ...draftConfig, [item.key]: v } as GroupConfig)
                      }
                      label={item.label}
                    />
                  ))}
                </div>
              </div>
            )}

            {groupSubTab === 'ai' && (
              <div className="space-y-4 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <AnimatedSwitch
                    checked={draftConfig.aiEnabled}
                    onCheckedChange={(v) => setDraftConfig({ ...draftConfig, aiEnabled: v })}
                    label="Habilitar Gege IA neste grupo"
                  />
                  <AnimatedSwitch
                    checked={draftConfig.aiAdminAlertOnForbidden !== false}
                    onCheckedChange={(v) =>
                      setDraftConfig({ ...draftConfig, aiAdminAlertOnForbidden: v })
                    }
                    label="Alertar Staff em pedidos práticos proibidos"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-[var(--muted)] mb-1">Modo de Acionamento</label>
                    <select
                      value={draftConfig.aiTriggerMode}
                      onChange={(e) =>
                        setDraftConfig({ ...draftConfig, aiTriggerMode: e.target.value as any })
                      }
                      className="nwa-input nwa-select"
                    >
                      <option value="mention_or_reply">Ao mencionar @Bot ou responder msg</option>
                      <option value="keywords">Palavras-chave + @Menção</option>
                      <option value="active_debate">Debate Ativo (perguntas/tópicos)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[var(--muted)] mb-1">Palavras-chave (vírgula)</label>
                    <input
                      type="text"
                      value={(draftConfig.aiKeywords || []).join(', ')}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          aiKeywords: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      className="nwa-input"
                    />
                  </div>
                </div>
                <div className="text-xs">
                  <label className="block text-[var(--muted)] mb-1">Persona Exclusiva deste Grupo (opcional)</label>
                  <textarea
                    rows={2}
                    value={draftConfig.aiCustomGroupPersona || ''}
                    onChange={(e) => setDraftConfig({ ...draftConfig, aiCustomGroupPersona: e.target.value })}
                    placeholder="Ex: Aqui o Gege foca em boas-vindas e avisos da comunidade."
                    className="nwa-input"
                  />
                </div>
              </div>
            )}

            {groupSubTab === 'rules' && (
              <div className="space-y-3 pt-1">
                <div className="text-xs text-[var(--muted)]">
                  Gere automaticamente uma descrição oficial e organizada 100% em Português do Brasil (sem emojis) e aplique direto no WhatsApp.
                </div>
                <textarea
                  rows={4}
                  value={rulesDraft}
                  onChange={(e) => setRulesDraft(e.target.value)}
                  placeholder="Digite os tópicos e regras desejadas para este grupo..."
                  className="nwa-input"
                />
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={rulesStyle}
                    onChange={(e) => setRulesStyle(e.target.value)}
                    className="nwa-input flex-1 min-w-[180px]"
                  />
                  <RippleButton variant="secondary" onClick={() => handleStandardizeRules(false)} disabled={generatingRules}>
                    <AnimatedIconsax name="magic" size={16} />
                    <span>{generatingRules ? 'Gerando...' : 'Gerar Prévia PT-BR'}</span>
                  </RippleButton>
                  <LiquidButton onClick={() => handleStandardizeRules(true)} disabled={generatingRules}>
                    <span>Aplicar no WhatsApp</span>
                  </LiquidButton>
                </div>
                {generatedRules && (
                  <pre className="p-3.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)] whitespace-pre-wrap break-words max-h-64 overflow-y-auto font-sans">
                    {generatedRules}
                  </pre>
                )}
              </div>
            )}

            {groupSubTab === 'engagement' && (
              <div className="space-y-5 pt-1 text-xs">
                {/* Exportação CSV + Atualização */}
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                  <div>
                    <div className="font-bold text-[var(--foreground)]">Gestão Avançada, Strikes & Auditoria</div>
                    <div className="text-[11px] text-[var(--muted)]">
                      Exporte a lista de membros deste grupo em CSV ou acompanhe advertências, agendamentos e participação.
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <RippleButton variant="secondary" onClick={() => loadGroupExtras(activeGroup)} disabled={loadingExtras}>
                      <span>{loadingExtras ? 'Atualizando...' : 'Atualizar Painel'}</span>
                    </RippleButton>
                    <RippleButton onClick={handleExportGroupMembersCsv}>
                      <AnimatedIconsax name="document" size={14} />
                      <span>Exportar Membros CSV</span>
                    </RippleButton>
                  </div>
                </div>

                {/* Strikes Progressivos Ativos */}
                <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[var(--foreground)]">
                      Strikes Ativos ({strikesList.length})
                    </span>
                    <span className="text-[11px] text-[var(--muted)]">
                      Expiram automaticamente após {draftConfig.strikeExpirationDays ?? 14} dia(s) sem infração
                    </span>
                  </div>
                  {strikesList.length === 0 ? (
                    <p className="text-[11px] text-[var(--muted)] italic">
                      Nenhum membro com advertências ativas neste grupo no momento.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                      {strikesList.map((st: any) => (
                        <div
                          key={st.id}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[var(--field-background)] border border-[var(--border)]"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--foreground)] truncate">
                              {st.member_name || st.member_phone || st.member_jid}
                            </div>
                            <div className="text-[10px] text-[var(--muted)]">
                              Strikes: {st.warns_count}/{draftConfig.maxStrikesBeforeKick ?? 3} • Último:{' '}
                              {st.last_warn_at ? new Date(st.last_warn_at).toLocaleString('pt-BR') : '-'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleResetMemberStrike(st.id)}
                            className="px-2.5 py-1 rounded-lg border border-emerald-500/30 text-[10px] font-semibold text-emerald-400 hover:bg-emerald-500/10 shrink-0"
                          >
                            Zerar Strikes
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Mensagens Programadas & Enquetes Recorrentes */}
                <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] space-y-3">
                  <div className="font-bold text-[var(--foreground)]">
                    Mensagens Programadas & Enquetes Recorrentes ({groupSchedules.length})
                  </div>
                  <form onSubmit={handleCreateSchedule} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <input
                      type="text"
                      value={schedTitle}
                      onChange={(e) => setSchedTitle(e.target.value)}
                      placeholder="Título curto (ex: Bom dia + Enquete)"
                      className="nwa-input sm:col-span-2"
                    />
                    <select
                      value={schedType}
                      onChange={(e) => setSchedType(e.target.value as 'text' | 'poll')}
                      className="nwa-input"
                    >
                      <option value="text">Mensagem de Texto</option>
                      <option value="poll">Enquete Nativa (Votação)</option>
                    </select>
                    <input
                      type="time"
                      value={schedTime}
                      onChange={(e) => setSchedTime(e.target.value)}
                      className="nwa-input"
                    />
                    <textarea
                      rows={2}
                      value={schedText}
                      onChange={(e) => setSchedText(e.target.value)}
                      placeholder={
                        schedType === 'poll'
                          ? 'Pergunta da enquete enviada no grupo...'
                          : 'Texto da mensagem programada enviada no grupo...'
                      }
                      className="nwa-input sm:col-span-4"
                    />
                    {schedType === 'poll' && (
                      <textarea
                        rows={3}
                        value={schedPollOptions}
                        onChange={(e) => setSchedPollOptions(e.target.value)}
                        placeholder="Uma opção por linha (mínimo 2 opções)"
                        className="nwa-input sm:col-span-4"
                      />
                    )}
                    <div className="sm:col-span-4 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1">
                        {[
                          { d: 0, l: 'Dom' },
                          { d: 1, l: 'Seg' },
                          { d: 2, l: 'Ter' },
                          { d: 3, l: 'Qua' },
                          { d: 4, l: 'Qui' },
                          { d: 5, l: 'Sex' },
                          { d: 6, l: 'Sáb' },
                        ].map((wd) => {
                          const active = schedWeekdays.includes(wd.d);
                          return (
                            <button
                              key={wd.d}
                              type="button"
                              onClick={() => handleToggleWeekday(wd.d)}
                              className={`px-2 py-1 rounded-md text-[10px] font-bold border ${
                                active
                                  ? 'bg-[var(--accent)]/20 border-[var(--accent)] text-[var(--accent)]'
                                  : 'bg-[var(--field-background)] border-[var(--border)] text-[var(--muted)]'
                              }`}
                            >
                              {wd.l}
                            </button>
                          );
                        })}
                      </div>
                      <RippleButton type="submit" disabled={savingSched || !schedText.trim()}>
                        <span>{savingSched ? 'Agendando...' : 'Criar Agendamento'}</span>
                      </RippleButton>
                    </div>
                  </form>

                  {groupSchedules.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-[var(--border)]">
                      {groupSchedules.map((sch: any) => (
                        <div
                          key={sch.id}
                          className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-[var(--field-background)] border border-[var(--border)]"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--foreground)]">
                              [{sch.scheduleTime}] {sch.title} ({sch.messageType === 'poll' ? 'Enquete' : 'Texto'})
                            </div>
                            <div className="text-[10px] text-[var(--muted)] truncate max-w-md">{sch.messageText}</div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleToggleSchedule(sch.id, sch.isActive)}
                              className="px-2 py-1 rounded border border-[var(--border)] text-[10px] font-semibold text-[var(--foreground)]"
                            >
                              {sch.isActive ? 'Pausar' : 'Ativar'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSchedule(sch.id)}
                              className="px-2 py-1 rounded border border-rose-500/30 text-[10px] font-semibold text-rose-400"
                            >
                              Excluir
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Ranking de Engajamento & Membros Fantasmas */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] space-y-2">
                    <div className="font-bold text-[var(--foreground)]">
                      Ranking Mais Ativos ({topActiveMembers.length})
                    </div>
                    {topActiveMembers.length === 0 ? (
                      <p className="text-[11px] text-[var(--muted)] italic">Sem mensagens contabilizadas ainda.</p>
                    ) : (
                      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                        {topActiveMembers.map((m: any, idx: number) => (
                          <div
                            key={m.member_jid}
                            className="flex items-center justify-between p-2 rounded-lg bg-[var(--field-background)] border border-[var(--border)]"
                          >
                            <span className="font-semibold text-[var(--foreground)] truncate">
                              #{idx + 1} {m.member_name || m.member_jid}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--accent)]/15 text-[var(--accent)]">
                              {m.message_count} msgs
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[var(--foreground)]">
                        Membros Inativos / Fantasmas ({inactiveMembers.length})
                      </span>
                      <select
                        value={inactiveDays}
                        onChange={(e) => {
                          const d = Number(e.target.value);
                          setInactiveDays(d);
                          loadGroupExtras(activeGroup, d);
                        }}
                        className="px-2 py-1 rounded bg-[var(--field-background)] border border-[var(--border)] text-[10px]"
                      >
                        <option value={7}>&gt; 7 dias</option>
                        <option value={15}>&gt; 15 dias</option>
                        <option value={30}>&gt; 30 dias</option>
                        <option value={60}>&gt; 60 dias</option>
                      </select>
                    </div>
                    {inactiveMembers.length === 0 ? (
                      <p className="text-[11px] text-[var(--muted)] italic">
                        Nenhum membro inativo há mais de {inactiveDays} dias encontrado.
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                        {inactiveMembers.map((m: any) => (
                          <div
                            key={m.member_jid}
                            className="flex items-center justify-between p-2 rounded-lg bg-[var(--field-background)] border border-[var(--border)]"
                          >
                            <span className="font-semibold text-[var(--foreground)] truncate">
                              {m.member_name || m.member_jid}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-400">
                              {m.days_inactive}d sem falar
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </AnimatedSheet>

      {/* DIALOG RESULTADO DE RESET DE LINKS EM LOTE */}
      <AnimatedDialog
        open={Boolean(revokeReport)}
        onClose={() => setRevokeReport(null)}
        title="Links de Convite Atualizados"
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

            <div className="flex justify-end pt-2 border-t border-[var(--separator)]">
              <RippleButton onClick={() => setRevokeReport(null)}>
                <span>Fechar</span>
              </RippleButton>
            </div>
          </div>
        )}
      </AnimatedDialog>
    </div>
  );
}

function FragmentSetRows({
  communityId,
  isCommunitySelected,
  onToggleSelectCommunity,
  selectedGroupIds,
  onToggleSelectGroup,
  title,
  subtitle,
  staffName,
  totalGroups,
  adminCount,
  memberCount,
  totalParticipants,
  isExpanded,
  onToggle,
  items,
  adminGroupJids,
  onEdit,
  onToggleLock,
  onRevokeGroup,
}: {
  setKey: string;
  communityId: string | null;
  isCommunitySelected: boolean;
  onToggleSelectCommunity: () => void;
  selectedGroupIds: string[];
  onToggleSelectGroup: (id: string) => void;
  title: string;
  subtitle: string;
  staffName: string | null;
  totalGroups: number;
  adminCount: number;
  memberCount: number;
  totalParticipants: number;
  isExpanded: boolean;
  onToggle: () => void;
  items: WhatsAppGroup[];
  adminGroupJids: Set<string>;
  onEdit: (g: WhatsAppGroup) => void;
  onToggleLock: (id: string, action: 'open' | 'close') => void;
  onRevokeGroup: (g: WhatsAppGroup) => void;
}) {
  return (
    <>
      <tr
        onClick={onToggle}
        className="bg-[var(--surface-secondary)]/85 hover:bg-[var(--surface-secondary)] cursor-pointer select-none"
      >
        <td colSpan={7} className="p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {communityId && (
                <input
                  type="checkbox"
                  checked={isCommunitySelected}
                  onChange={onToggleSelectCommunity}
                  onClick={(e) => e.stopPropagation()}
                  title="Selecionar toda a comunidade para reset de link"
                  className="w-4 h-4 rounded accent-[var(--accent)] cursor-pointer shrink-0"
                />
              )}
              <span
                className={`w-6 h-6 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center transition-transform ${
                  isExpanded ? 'rotate-0' : '-rotate-90'
                }`}
              >
                <AnimatedIconsax name="arrowDown" size={14} />
              </span>
              <div>
                <div className="font-bold text-sm text-[var(--foreground)]">{title}</div>
                <div className="text-[11px] text-[var(--muted)] font-mono">
                  {subtitle}
                  {staffName ? ` • Staff: ${staffName}` : ''}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] font-semibold">
                {totalGroups} grupo(s)
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 font-semibold">
                {adminCount} Admin
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)]">
                {memberCount} Usuário
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)]">
                {totalParticipants} participações
              </span>
            </div>
          </div>
        </td>
      </tr>

      {isExpanded &&
        items.map((g) => {
          const kind = getGroupKindLabel(g, adminGroupJids);
          const roleBadge = getRoleBadge(g);
          const chips = g.participatingInstances || [];
          return (
            <tr key={g.id} className="hover:bg-[var(--surface-secondary)]/35 transition-colors">
              <td className="p-3.5 pl-10">
                <div className="flex items-start gap-2.5">
                  {g.botIsAdmin && (
                    <input
                      type="checkbox"
                      checked={selectedGroupIds.includes(g.id)}
                      onChange={() => onToggleSelectGroup(g.id)}
                      title="Selecionar grupo para reset de link"
                      className="w-4 h-4 mt-0.5 rounded accent-[var(--accent)] cursor-pointer shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--foreground)]">{g.name}</div>
                    <div className="text-[11px] text-[var(--muted)] font-mono">{g.groupJid}</div>
                    {g.syncedAt && (
                      <div className="text-[10px] text-[var(--muted)] mt-0.5">
                        Sincronizado: {new Date(g.syncedAt).toLocaleString('pt-BR')}
                      </div>
                    )}
                  </div>
                </div>
              </td>
              <td className="p-3.5">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${kind.tone}`}>
                  {kind.label}
                </span>
              </td>
              <td className="p-3.5">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${roleBadge.cls}`}>
                  {roleBadge.label}
                </span>
              </td>
              <td className="p-3.5">
                <div className="font-semibold text-[var(--foreground)]">
                  {g.participantsCount} membro(s)
                </div>
                <div className="text-[11px] text-[var(--muted)]">
                  {g.adminsCount || 0} admin(s) •{' '}
                  <span className={g.isLocked ? 'text-amber-400 font-semibold' : 'text-emerald-400'}>
                    {g.isLocked ? 'Fechado' : 'Aberto'}
                  </span>
                </div>
              </td>
              <td className="p-3.5">
                <div className="flex flex-wrap gap-1">
                  {chips.length > 0 ? (
                    chips.map((c) => (
                      <span
                        key={c.instanceId}
                        className="px-2 py-0.5 rounded-md bg-[var(--surface-secondary)] border border-[var(--border)] text-[10px]"
                      >
                        {c.instanceName} ({c.isAdmin ? 'Admin' : 'Membro'})
                      </span>
                    ))
                  ) : (
                    <span className="text-[var(--muted)]">Chip vinculado</span>
                  )}
                </div>
              </td>
              <td className="p-3.5">
                <div className="flex flex-wrap gap-1">
                  {g.config.presentationEnabled && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 text-[10px]">
                      Apres. {g.config.presentationMinutes}m
                    </span>
                  )}
                  {g.config.presentationActionOnExpire === 'kick' && g.config.presentationEnabled && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400 text-[10px]">
                      Expulsão
                    </span>
                  )}
                  {g.config.nightModeEnabled && (
                    <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-400 text-[10px]">
                      Noturno {g.config.nightCloseTime}
                    </span>
                  )}
                  {g.config.aiEnabled && (
                    <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-400 text-[10px]">
                      Gege IA
                    </span>
                  )}
                  {g.config.blockInternationalNumbers && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400 text-[10px]">
                      DDI
                    </span>
                  )}
                </div>
              </td>
              <td className="p-3.5">
                <div className="flex justify-end gap-1.5">
                  {g.botIsAdmin && (
                    <>
                      <IconButton
                        icon="link"
                        title="Resetar Link de Convite"
                        onClick={() => onRevokeGroup(g)}
                      />
                      <IconButton
                        icon={g.isLocked ? 'unlock' : 'lock'}
                        tone="amber"
                        title={g.isLocked ? 'Abrir Chat Agora' : 'Fechar Chat Agora'}
                        onClick={() => onToggleLock(g.id, g.isLocked ? 'open' : 'close')}
                      />
                    </>
                  )}
                  <RippleButton variant="secondary" className="px-2.5 py-1" onClick={() => onEdit(g)}>
                    <span>Configurar</span>
                  </RippleButton>
                </div>
              </td>
            </tr>
          );
        })}
    </>
  );
}
