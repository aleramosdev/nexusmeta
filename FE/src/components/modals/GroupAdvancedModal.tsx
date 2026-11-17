import { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch, downloadAuthenticatedFile } from '@/services/api';
import { LiquidButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import {
  AnimatedSheet,
  AnimatedSwitch,
} from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax, type IconsaxName } from '@/components/icons/AnimatedIconsax';
import { ErrorShakeBox } from '@/components/transitions/TransitionsKit';
import { ConfigCopyPanel } from '@/components/modals/ConfigCopyPanel';
import { GroupModulesPanel } from '@/components/GroupModulesPanel';
import {
  GroupExtrasAutomationPanel,
  GroupGreetingFields,
  GroupMutesAndLevelingPanel,
  GroupShieldPanel,
} from '@/components/GroupSubpanels';
import { isSnapshotDirty, stableSerialize } from '@/utils/dirtyState';
import { NIGHT_TIMEZONE_OPTIONS } from '@/constants/timezones';
import type { Community, GroupConfig, GroupTemplates, TenantCommand, WhatsAppGroup, WhatsAppInstance } from '@/types';

export type GroupSectionId =
  | 'ops'
  | 'intro'
  | 'requests'
  | 'night'
  | 'shield'
  | 'ai'
  | 'rules'
  | 'engagement'
  | 'modules';

const GROUP_SECTIONS: Array<{ id: GroupSectionId; label: string; icon: IconsaxName }> = [
  { id: 'ops', label: 'Operação & WhatsApp', icon: 'setting' },
  { id: 'intro', label: 'Estúdio Apresentações', icon: 'userTick' },
  { id: 'requests', label: 'Entradas & Nativo', icon: 'people' },
  { id: 'night', label: 'Modo Noturno', icon: 'clock' },
  { id: 'shield', label: 'Blindagem Total', icon: 'shieldSecurity' },
  { id: 'ai', label: 'IA & Automações', icon: 'magic' },
  { id: 'rules', label: 'Regras PT-BR', icon: 'document' },
  { id: 'engagement', label: 'Strikes, Mutes & Agenda', icon: 'activity' },
  { id: 'modules', label: 'X9, Gold, Jogos & Aluguel', icon: 'game' },
];

export interface RevokeReportState {
  total: number;
  succeeded: number;
  failed: number;
  results: Array<{
    groupId: string;
    groupJid: string;
    name: string;
    ok: boolean;
    inviteUrl?: string;
    error?: string;
  }>;
}

interface GroupAdvancedModalProps {
  open: boolean;
  groups: WhatsAppGroup[];
  allGroups?: WhatsAppGroup[];
  activeGroupId: string | null;
  communities: Community[];
  instances: WhatsAppInstance[];
  initialSection?: GroupSectionId;
  onSelectGroupId: (groupId: string) => void;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  onRevokeReport?: (report: RevokeReportState) => void;
  onOpenAiAdvisor?: (group: WhatsAppGroup) => void;
}

export function GroupAdvancedModal({
  open,
  groups,
  allGroups,
  activeGroupId,
  communities,
  instances,
  initialSection,
  onSelectGroupId,
  onClose,
  onSaved,
  onRevokeReport,
  onOpenAiAdvisor,
}: GroupAdvancedModalProps) {
  const currentIndex = useMemo(
    () => (activeGroupId ? groups.findIndex((g) => g.id === activeGroupId) : -1),
    [groups, activeGroupId]
  );
  const activeGroup = currentIndex >= 0 ? groups[currentIndex] : null;

  const [section, setSection] = useState<GroupSectionId>('ops');
  const [draftConfig, setDraftConfig] = useState<GroupConfig | null>(null);
  const [draftCommunityId, setDraftCommunityId] = useState('');
  const [draftInstanceId, setDraftInstanceId] = useState('');
  const [draftAdminOverride, setDraftAdminOverride] = useState('');
  const [initialSnapshot, setInitialSnapshot] = useState('');

  const [saving, setSaving] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [confirmRevokeInline, setConfirmRevokeInline] = useState(false);
  const [showCopyPanel, setShowCopyPanel] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const forceServerSyncRef = useRef(false);

  // Guard de alterações não salvas para navegação por setas / fechamento
  const [saveGuardBlocked, setSaveGuardBlocked] = useState(false);
  const [saveGuardShakeKey, setSaveGuardShakeKey] = useState(0);
  const [pendingTargetId, setPendingTargetId] = useState<string | null>(null);

  // Regras PT-BR
  const [rulesDraft, setRulesDraft] = useState('');
  const [rulesStyle, setRulesStyle] = useState('Profissional, acolhedor, organizado e firme');
  const [generatedRules, setGeneratedRules] = useState('');
  const [generatingRules, setGeneratingRules] = useState(false);

  // Entradas & Histórico
  const [joinRequests, setJoinRequests] = useState<Array<{ jid: string; request_method?: string }>>([]);
  const [recentMessages, setRecentMessages] = useState<
    Array<{ id: string; sender_name: string; message_text: string; created_at: string }>
  >([]);
  const [loadingRequests, setLoadingRequests] = useState(false);

  // Strikes, Agendamentos & Engajamento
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

  // Per-group Granular Commands & Template Preview
  const [workspaceCommands, setWorkspaceCommands] = useState<TenantCommand[]>([]);
  const [cmdSearch, setCmdSearch] = useState('');
  const [selectedGroupTplKey, setSelectedGroupTplKey] = useState<keyof GroupTemplates>('welcomeNew');

  // Sincroniza rascunho quando o grupo selecionado ou abertura do modal mudar
  useEffect(() => {
    if (!open || !activeGroup) return;
    const clonedConfig = JSON.parse(JSON.stringify(activeGroup.config)) as GroupConfig;
    const commId = activeGroup.communityId || '';
    const instId = activeGroup.assignedInstanceId || '';
    const adminOv = activeGroup.adminGroupJidOverride || '';

    setDraftConfig(clonedConfig);
    setDraftCommunityId(commId);
    setDraftInstanceId(instId);
    setDraftAdminOverride(adminOv);
    setInitialSnapshot(
      stableSerialize({
        communityId: commId,
        assignedInstanceId: instId,
        adminGroupJidOverride: adminOv,
        config: clonedConfig,
      })
    );

    setRulesDraft(activeGroup.description || '');
    setGeneratedRules('');
    setJoinRequests([]);
    setRecentMessages([]);
    setStrikesList([]);
    setGroupSchedules([]);
    setTopActiveMembers([]);
    setInactiveMembers([]);
    setSaveGuardBlocked(false);
    setPendingTargetId(null);
    setConfirmRevokeInline(false);
    setFeedback(null);
  }, [open, activeGroup?.id]);

  useEffect(() => {
    if (open && initialSection) {
      setSection(initialSection);
    } else if (open) {
      setSection('ops');
    }
  }, [open, initialSection]);

  const isDirty = useMemo(() => {
    if (!open || !activeGroup || !draftConfig || !initialSnapshot) return false;
    return isSnapshotDirty(initialSnapshot, {
      communityId: draftCommunityId,
      assignedInstanceId: draftInstanceId,
      adminGroupJidOverride: draftAdminOverride,
      config: draftConfig,
    });
  }, [open, activeGroup, draftConfig, draftCommunityId, draftInstanceId, draftAdminOverride, initialSnapshot]);

  const activeGroupServerSig = useMemo(() => {
    if (!activeGroup) return '';
    return stableSerialize({
      communityId: activeGroup.communityId || '',
      assignedInstanceId: activeGroup.assignedInstanceId || '',
      adminGroupJidOverride: activeGroup.adminGroupJidOverride || '',
      config: activeGroup.config,
    });
  }, [activeGroup]);

  useEffect(() => {
    if (!open || !activeGroup || !activeGroupServerSig) return;
    if (!forceServerSyncRef.current && isDirty) return;
    if (activeGroupServerSig === initialSnapshot && !forceServerSyncRef.current) return;

    forceServerSyncRef.current = false;
    const clonedConfig = JSON.parse(JSON.stringify(activeGroup.config)) as GroupConfig;
    setDraftConfig(clonedConfig);
    setDraftCommunityId(activeGroup.communityId || '');
    setDraftInstanceId(activeGroup.assignedInstanceId || '');
    setDraftAdminOverride(activeGroup.adminGroupJidOverride || '');
    setInitialSnapshot(activeGroupServerSig);
  }, [open, activeGroup?.id, activeGroupServerSig, isDirty, initialSnapshot]);

  useEffect(() => {
    if (!isDirty && saveGuardBlocked) {
      setSaveGuardBlocked(false);
      setPendingTargetId(null);
    }
  }, [isDirty, saveGuardBlocked]);

  const loadGroupRequestsAndHistory = async (groupId: string) => {
    setLoadingRequests(true);
    try {
      const [reqRes, msgRes] = await Promise.all([
        apiFetch<{ requests: Array<{ jid: string; request_method?: string }> }>(
          `/api/groups/${groupId}/join-requests`
        ).catch(() => ({ requests: [] })),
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

  useEffect(() => {
    if (!open || !activeGroup) return;
    if (section === 'requests') loadGroupRequestsAndHistory(activeGroup.id);
    if (section === 'engagement') loadGroupExtras(activeGroup);
    if (section === 'ops' && workspaceCommands.length === 0) {
      apiFetch<{ commands: TenantCommand[] }>('/api/commands')
        .then((res) => setWorkspaceCommands(res.commands || []))
        .catch(() => {});
    }
  }, [open, activeGroup?.id, section]);

  const triggerSaveGuard = (targetId: string | null) => {
    setPendingTargetId(targetId);
    setSaveGuardBlocked(true);
    setSaveGuardShakeKey((k) => k + 1);
  };

  const handleSave = async (nextGroupIdAfterSave?: string | null): Promise<boolean> => {
    if (!activeGroup || !draftConfig) return false;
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
      const updatedSnapshot = stableSerialize({
        communityId: draftCommunityId,
        assignedInstanceId: draftInstanceId,
        adminGroupJidOverride: draftAdminOverride,
        config: draftConfig,
      });
      setInitialSnapshot(updatedSnapshot);
      setSaveGuardBlocked(false);
      setPendingTargetId(null);
      await onSaved();
      if (nextGroupIdAfterSave) {
        onSelectGroupId(nextGroupIdAfterSave);
      } else {
        setFeedback({ type: 'ok', text: `Configurações de "${activeGroup.name}" salvas com sucesso.` });
      }
      return true;
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao salvar configurações do grupo.' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const canGoPrev = currentIndex > 0;
  const canGoNext = currentIndex >= 0 && currentIndex < groups.length - 1;
  const prevGroup = canGoPrev ? groups[currentIndex - 1] : null;
  const nextGroup = canGoNext ? groups[currentIndex + 1] : null;

  const attemptNavigateToGroup = (targetId: string) => {
    if (!targetId || targetId === activeGroup?.id) return;
    if (isDirty) {
      triggerSaveGuard(targetId);
      return;
    }
    onSelectGroupId(targetId);
  };

  const handleBeforeClose = () => {
    if (isDirty) {
      triggerSaveGuard(null);
      return false;
    }
    return true;
  };

  const handleManualLockToggle = async (action: 'open' | 'close') => {
    if (!activeGroup) return;
    setActionBusy(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/groups/${activeGroup.id}/setting`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      await onSaved();
      setFeedback({
        type: 'ok',
        text: `Chat de "${activeGroup.name}" ${action === 'close' ? 'fechado (somente admins)' : 'aberto para todos'} no WhatsApp.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao alterar cadeado do grupo.' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleRevokeGroupLink = async () => {
    if (!activeGroup) return;
    setActionBusy(true);
    setFeedback(null);
    try {
      const res = await apiFetch<RevokeReportState>('/api/groups/bulk-revoke-links', {
        method: 'POST',
        body: JSON.stringify({
          allAdminGroups: false,
          groupIds: [activeGroup.id],
          communityIds: [],
        }),
      });
      setConfirmRevokeInline(false);
      onRevokeReport?.(res);
      setFeedback({
        type: res.succeeded > 0 ? 'ok' : 'err',
        text:
          res.succeeded > 0
            ? `Novo link de convite gerado para "${activeGroup.name}". Link anterior invalidado.`
            : res.results?.[0]?.error || 'Falha ao resetar link de convite.',
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao resetar link deste grupo.' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleStandardizeRules = async (applyToWhatsApp: boolean, mode: 'local' | 'ai' = 'ai') => {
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
          mode,
        }),
      });
      setGeneratedRules(res.standardizedText);
      if (applyToWhatsApp) {
        await onSaved();
        setFeedback({ type: 'ok', text: 'Descrição oficial em PT-BR aplicada no WhatsApp.' });
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao padronizar regras.' });
    } finally {
      setGeneratingRules(false);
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

  const roleBadge = activeGroup
    ? activeGroup.botRole === 'OWNER'
      ? { label: 'Dono / SuperAdmin', cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30' }
      : activeGroup.botIsAdmin
        ? { label: 'Sou Admin', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' }
        : { label: 'Sou Usuário', cls: 'bg-[var(--surface-tertiary)] text-[var(--muted)] border-[var(--border)]' }
    : null;

  const pendingTargetGroup = pendingTargetId ? groups.find((g) => g.id === pendingTargetId) : null;

  return (
    <AnimatedSheet
      open={Boolean(open && activeGroup && draftConfig)}
      onClose={onClose}
      onBeforeClose={handleBeforeClose}
      title={activeGroup ? `Configurações Avançadas — ${activeGroup.name}` : 'Configurações Avançadas'}
      subtitle={
        activeGroup
          ? `${activeGroup.groupJid} · ${activeGroup.participantsCount} participantes`
          : undefined
      }
      icon="setting"
      badge={
        <div className="flex flex-wrap items-center gap-1.5">
          {roleBadge && (
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${roleBadge.cls}`}>
              {roleBadge.label}
            </span>
          )}
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
              isDirty
                ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
            }`}
          >
            {isDirty ? 'Alterações não salvas' : 'Salvo'}
          </span>
        </div>
      }
      size="3xl"
      noBodyPadding
      headerExtra={
        activeGroup ? (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--surface-secondary)]/75 border border-[var(--border)] rounded-xl px-2.5 py-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!canGoPrev || saving}
                  onClick={() => prevGroup && attemptNavigateToGroup(prevGroup.id)}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed hover:border-[var(--accent)] cursor-pointer transition"
                  title={prevGroup ? `Ir para ${prevGroup.name}` : 'Primeiro grupo'}
                >
                  <AnimatedIconsax name="arrowLeft" size={14} />
                  <span>Anterior</span>
                </button>
                <span className="text-[11px] font-mono text-[var(--muted)] px-2">
                  Grupo <strong className="text-[var(--foreground)]">{currentIndex + 1}</strong> de{' '}
                  <strong className="text-[var(--foreground)]">{groups.length}</strong>
                </span>
                <button
                  type="button"
                  disabled={!canGoNext || saving}
                  onClick={() => nextGroup && attemptNavigateToGroup(nextGroup.id)}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed hover:border-[var(--accent)] cursor-pointer transition"
                  title={nextGroup ? `Ir para ${nextGroup.name}` : 'Último grupo'}
                >
                  <span>Próximo</span>
                  <AnimatedIconsax name="arrowRight" size={14} />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px] justify-end">
                <select
                  aria-label="Selecionar grupo para editar"
                  value={activeGroup.id}
                  onChange={(e) => attemptNavigateToGroup(e.target.value)}
                  className="nwa-input nwa-select !py-1.5 text-xs flex-1 min-w-[180px] max-w-sm"
                >
                  {groups.map((g, idx) => (
                    <option key={g.id} value={g.id}>
                      {idx + 1}. {g.name} ({g.botIsAdmin ? 'Admin' : 'Usuário'})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setShowCopyPanel((prev) => !prev)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 transition ${
                    showCopyPanel
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] hover:border-[var(--accent)]'
                  }`}
                  title="Copiar configurações de outro grupo ou replicar este grupo para outros"
                >
                  <AnimatedIconsax name="copy" size={14} />
                  <span>Copiar Config.</span>
                </button>
                {onOpenAiAdvisor && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isDirty) {
                        triggerSaveGuard(null);
                        return;
                      }
                      onClose();
                      onOpenAiAdvisor(activeGroup);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/12 text-[var(--accent)] text-xs font-semibold flex items-center gap-1.5 hover:bg-[var(--accent)]/20 cursor-pointer shrink-0 transition"
                    title="Analisar este grupo com Inteligência Artificial e sugerir configuração por tom"
                  >
                    <AnimatedIconsax name="magic" size={14} />
                    <span>Sugestão IA</span>
                  </button>
                )}
              </div>
            </div>

            {showCopyPanel && (
              <ConfigCopyPanel
                kind="group"
                activeItem={activeGroup}
                allItems={allGroups && allGroups.length > 0 ? allGroups : groups}
                onSaved={async () => {
                  forceServerSyncRef.current = true;
                  await onSaved();
                }}
                onFeedback={setFeedback}
                onClose={() => setShowCopyPanel(false)}
              />
            )}

            {saveGuardBlocked && (
              <ErrorShakeBox shakeKey={saveGuardShakeKey} hasError>
                <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs flex flex-wrap items-center justify-between gap-2 text-amber-300">
                  <div className="flex items-center gap-2 min-w-0">
                    <AnimatedIconsax name="warning" size={16} />
                    <span className="min-w-0">
                      Existem alterações não salvas em <strong>{activeGroup.name}</strong>. Salve antes de{' '}
                      {pendingTargetGroup ? `ir para "${pendingTargetGroup.name}"` : 'fechar'}.
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {pendingTargetGroup ? (
                      <RippleButton
                        className="px-2.5 py-1"
                        disabled={saving}
                        onClick={() => handleSave(pendingTargetGroup.id)}
                      >
                        <AnimatedIconsax name="tickCircle" size={14} />
                        <span>{saving ? 'Salvando...' : `Salvar e Ir para "${pendingTargetGroup.name}"`}</span>
                      </RippleButton>
                    ) : (
                      <RippleButton
                        className="px-2.5 py-1"
                        disabled={saving}
                        onClick={async () => {
                          const ok = await handleSave(null);
                          if (ok) onClose();
                        }}
                      >
                        <AnimatedIconsax name="tickCircle" size={14} />
                        <span>{saving ? 'Salvando...' : 'Salvar e Fechar'}</span>
                      </RippleButton>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSaveGuardBlocked(false);
                        if (pendingTargetGroup) {
                          onSelectGroupId(pendingTargetGroup.id);
                        } else {
                          onClose();
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-300 font-semibold hover:bg-rose-500/20 cursor-pointer"
                    >
                      Descartar
                    </button>
                  </div>
                </div>
              </ErrorShakeBox>
            )}
          </div>
        ) : undefined
      }
      footer={
        activeGroup && draftConfig ? (
          <>
            <div className="flex items-center gap-2">
              <RippleButton
                type="button"
                variant="secondary"
                disabled={!canGoPrev || saving}
                onClick={() => prevGroup && attemptNavigateToGroup(prevGroup.id)}
              >
                <AnimatedIconsax name="arrowLeft" size={14} />
                <span>Anterior</span>
              </RippleButton>
              <span className="hidden sm:inline text-[11px] text-[var(--muted)]">
                {isDirty ? 'Modificações pendentes de salvamento' : 'Alterações sincronizadas'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <RippleButton
                type="button"
                variant="secondary"
                onClick={() => {
                  if (isDirty) {
                    triggerSaveGuard(null);
                    return;
                  }
                  onClose();
                }}
              >
                <span>Fechar</span>
              </RippleButton>
              <RippleButton type="button" onClick={() => handleSave(null)} disabled={saving}>
                <AnimatedIconsax name="tickCircle" size={15} />
                <span>{saving ? 'Salvando...' : 'Salvar Alterações'}</span>
              </RippleButton>
              {nextGroup && (
                <LiquidButton
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave(nextGroup.id)}
                >
                  <span>{isDirty ? 'Salvar e Próximo' : 'Próximo Grupo'}</span>
                  <AnimatedIconsax name="arrowRight" size={14} />
                </LiquidButton>
              )}
            </div>
          </>
        ) : undefined
      }
    >
      {activeGroup && draftConfig && (
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Sidebar esquerda de categorias (horizontal em mobile) */}
          <aside className="md:w-60 lg:w-64 shrink-0 border-b md:border-b-0 md:border-r border-[var(--separator)] bg-[var(--surface-secondary)]/35 p-2.5 md:p-3 overflow-x-auto md:overflow-y-auto">
            <nav className="flex md:flex-col gap-1 min-w-max md:min-w-0">
              {GROUP_SECTIONS.map((item) => {
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left whitespace-nowrap cursor-pointer transition ${
                      active
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-sm font-semibold'
                        : 'text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-secondary)]'
                    }`}
                  >
                    <AnimatedIconsax name={item.icon} size={15} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Painel rolável à direita */}
          <div className="flex-1 min-w-0 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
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

            {/* SEÇÃO 1: OPERAÇÃO & WHATSAPP */}
            {section === 'ops' && (
              <div className="space-y-4 text-xs">
                <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-3">
                  <div className="text-xs font-bold text-[var(--foreground)]">Chaves Mestras de Operação</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <AnimatedSwitch
                      checked={draftConfig.botEnabled}
                      onCheckedChange={(v) => setDraftConfig({ ...draftConfig, botEnabled: v })}
                      label="Bot Ativo neste Grupo"
                    />
                    <AnimatedSwitch
                      checked={draftConfig.commandsEnabled}
                      onCheckedChange={(v) => setDraftConfig({ ...draftConfig, commandsEnabled: v })}
                      label="Responder Comandos (! /)"
                    />
                    <AnimatedSwitch
                      checked={draftConfig.deleteCommandMessages}
                      onCheckedChange={(v) => setDraftConfig({ ...draftConfig, deleteCommandMessages: v })}
                      label="Apagar comando do membro após uso"
                    />
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-3">
                  <div className="text-xs font-bold text-[var(--foreground)]">Vínculo de Comunidade, Chip e Staff</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[var(--muted)] mb-1">Comunidade Vinculada</label>
                      <select
                        value={draftCommunityId}
                        onChange={(e) => setDraftCommunityId(e.target.value)}
                        className="nwa-input nwa-select"
                      >
                        <option value="">Sem Comunidade (Grupo Avulso)</option>
                        {communities.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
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
                    <div>
                      <label className="block text-[var(--muted)] mb-1">Staff Override (Alertas)</label>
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
                </div>

                {/* Ações Imediatas do WhatsApp (movidas para cá, removidas da tela inicial) */}
                <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-[var(--foreground)]">
                        Ações Diretas no WhatsApp
                      </div>
                      <div className="text-[11px] text-[var(--muted)]">
                        Estado atual do chat:{' '}
                        <strong className={activeGroup.isLocked ? 'text-amber-400' : 'text-emerald-400'}>
                          {activeGroup.isLocked ? 'Fechado (Somente Admins)' : 'Aberto para Todos'}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {!activeGroup.botIsAdmin ? (
                    <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-300">
                      O chip conectado não é administrador deste grupo. Promova o número do bot a Admin no WhatsApp para habilitar Fechar/Abrir Chat e Reset de Link.
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <RippleButton
                        type="button"
                        variant="secondary"
                        disabled={actionBusy}
                        onClick={() => handleManualLockToggle(activeGroup.isLocked ? 'open' : 'close')}
                      >
                        <AnimatedIconsax name={activeGroup.isLocked ? 'unlock' : 'lock'} size={15} />
                        <span>
                          {activeGroup.isLocked ? 'Abrir Chat Agora (Todos falam)' : 'Fechar Chat Agora (Só Admins)'}
                        </span>
                      </RippleButton>

                      {!confirmRevokeInline ? (
                        <RippleButton
                          type="button"
                          variant="danger"
                          disabled={actionBusy}
                          onClick={() => setConfirmRevokeInline(true)}
                        >
                          <AnimatedIconsax name="link" size={15} />
                          <span>Resetar Link de Convite</span>
                        </RippleButton>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10">
                          <span className="text-[11px] text-rose-300 font-semibold px-1.5">
                            Invalidar link atual?
                          </span>
                          <RippleButton
                            type="button"
                            variant="danger"
                            className="px-2.5 py-1"
                            disabled={actionBusy}
                            onClick={handleRevokeGroupLink}
                          >
                            <span>{actionBusy ? 'Resetando...' : 'Confirmar Reset'}</span>
                          </RippleButton>
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeInline(false)}
                            className="px-2 py-1 text-[11px] text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Rotação Automática & Anti-Vazamento de Links (0 Tokens) */}
                  <div className="pt-3 mt-3 border-t border-[var(--border)] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-[var(--foreground)]">
                          Rotação Automática &amp; Anti-Vazamento de Link (0 Tokens)
                        </div>
                        <div className="text-[11px] text-[var(--muted)]">
                          Invalida e gera novo convite automaticamente por agenda ou quando o link vazar sem usar IA.
                        </div>
                      </div>
                      {activeGroup.inviteUrl && (
                        <a
                          href={activeGroup.inviteUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-mono text-[var(--accent)] hover:underline break-all"
                        >
                          {activeGroup.inviteUrl}
                        </a>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Frequência de Rotação Programada</label>
                        <select
                          value={Number(draftConfig.inviteAutoRotateHours || 0)}
                          onChange={(e) =>
                            setDraftConfig({
                              ...draftConfig,
                              inviteAutoRotateHours: Number(e.target.value) || 0,
                            })
                          }
                          className="nwa-input nwa-select"
                        >
                          <option value={0}>Desativada (Somente Manual)</option>
                          <option value={12}>A cada 12 horas</option>
                          <option value={24}>A cada 24 horas (Diária)</option>
                          <option value={72}>A cada 72 horas (3 dias)</option>
                          <option value={168}>Semanal (168 horas)</option>
                        </select>
                      </div>
                      <div className="pt-3 sm:pt-4">
                        <AnimatedSwitch
                          checked={draftConfig.inviteAutoRevokeOnLeak !== false}
                          onCheckedChange={(v) =>
                            setDraftConfig({ ...draftConfig, inviteAutoRevokeOnLeak: v })
                          }
                          label="Revogar automaticamente se vazar no grupo / anti-raid"
                        />
                      </div>
                    </div>

                    {(activeGroup.inviteRotatedAt || activeGroup.inviteNextRotateAt) && (
                      <div className="flex flex-wrap gap-3 text-[11px] text-[var(--muted)] font-mono">
                        {activeGroup.inviteRotatedAt && (
                          <span>Último reset: {new Date(activeGroup.inviteRotatedAt).toLocaleString('pt-BR')}</span>
                        )}
                        {activeGroup.inviteNextRotateAt && (
                          <span>Próximo reset: {new Date(activeGroup.inviteNextRotateAt).toLocaleString('pt-BR')}</span>
                        )}
                        {activeGroup.inviteLastReason && <span>Motivo: {activeGroup.inviteLastReason}</span>}
                      </div>
                    )}
                  </div>
                </div>

                {/* Comandos Granulares por Grupo (Sobrescrever / Desativar) */}
                {draftConfig.commandsEnabled && (
                  <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-[var(--foreground)] flex items-center gap-1.5">
                          <AnimatedIconsax name="code" size={14} className="text-[var(--accent)]" />
                          <span>Controle Granular de Comandos neste Grupo</span>
                        </div>
                        <div className="text-[11px] text-[var(--muted)]">
                          Desative comandos individuais apenas para "{activeGroup.name}" ou force permissão exclusiva neste grupo ({(draftConfig.disabledCommandKeys || []).length} desativado(s)).
                        </div>
                      </div>
                      <input
                        type="text"
                        value={cmdSearch}
                        onChange={(e) => setCmdSearch(e.target.value)}
                        placeholder="Filtrar comando (!slot, !banir...)"
                        className="nwa-input max-w-[220px]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
                      {workspaceCommands
                        .filter(
                          (c) =>
                            c.isEnabled &&
                            (!cmdSearch.trim() ||
                              c.triggerName.toLowerCase().includes(cmdSearch.toLowerCase()) ||
                              c.commandKey.toLowerCase().includes(cmdSearch.toLowerCase()))
                        )
                        .map((c) => {
                          const disabledSet = new Set(draftConfig.disabledCommandKeys || []);
                          const isEnabledHere = !disabledSet.has(c.commandKey);
                          const ov = draftConfig.commandOverrides?.[c.commandKey];
                          const effPerm = ov?.permission || c.permission;

                          return (
                            <div
                              key={c.id}
                              className="p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-mono font-bold text-[11px] text-[var(--accent)] truncate">
                                  {c.prefix}{c.triggerName}
                                </div>
                                <div className="text-[10px] text-[var(--muted)] truncate">{c.category}</div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <select
                                  value={effPerm}
                                  onChange={(e) => {
                                    const nextPerm = e.target.value as 'ALL' | 'ADMINS' | 'OWNER';
                                    const nextMap = { ...(draftConfig.commandOverrides || {}) };
                                    nextMap[c.commandKey] = { ...(nextMap[c.commandKey] || {}), permission: nextPerm };
                                    setDraftConfig({ ...draftConfig, commandOverrides: nextMap });
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-[var(--field-background)] border border-[var(--border)] text-[10px]"
                                  title="Permissão neste grupo"
                                >
                                  <option value="ALL">Todos</option>
                                  <option value="ADMINS">Admin</option>
                                  <option value="OWNER">Dono</option>
                                </select>
                                <AnimatedSwitch
                                  checked={isEnabledHere}
                                  onCheckedChange={(v) => {
                                    const nextSet = new Set(draftConfig.disabledCommandKeys || []);
                                    if (v) nextSet.delete(c.commandKey);
                                    else nextSet.add(c.commandKey);
                                    setDraftConfig({ ...draftConfig, disabledCommandKeys: Array.from(nextSet) });
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* SEÇÃO 2: APRESENTAÇÃO & SAUDAÇÃO */}
            {section === 'intro' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <AnimatedSwitch
                    checked={draftConfig.presentationEnabled}
                    onCheckedChange={(v) => setDraftConfig({ ...draftConfig, presentationEnabled: v })}
                    label="Exigir apresentação neste grupo"
                  />
                  <AnimatedSwitch
                    checked={draftConfig.exemptVeteransFromCommunity}
                    onCheckedChange={(v) =>
                      setDraftConfig({ ...draftConfig, exemptVeteransFromCommunity: v })
                    }
                    label="Dispensar veteranos já aprovados na comunidade"
                  />
                  <AnimatedSwitch
                    checked={draftConfig.pvWarningEnabled}
                    onCheckedChange={(v) => setDraftConfig({ ...draftConfig, pvWarningEnabled: v })}
                    label="Enviar lembrete no PV antes do prazo"
                  />
                  <AnimatedSwitch
                    checked={draftConfig.reactOnApproved !== false}
                    onCheckedChange={(v) => setDraftConfig({ ...draftConfig, reactOnApproved: v })}
                    label="Reagir com ícone na mensagem aprovada"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="block text-[var(--muted)] mb-1">Modo de Avaliação</label>
                    <select
                      value={draftConfig.presentationEvalMode || 'deterministic_zero_token'}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          presentationEvalMode: e.target.value as GroupConfig['presentationEvalMode'],
                        })
                      }
                      className="nwa-input nwa-select"
                    >
                      <option value="deterministic_zero_token">Local PT-BR (0 Tokens)</option>
                      <option value="hybrid_economic">Híbrido Econômico (Local + IA)</option>
                      <option value="human_review_only">Somente Admins (Fila Humana)</option>
                      <option value="full_ai">IA Completa (Usa Cota)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[var(--muted)] mb-1">Ação ao Expirar Prazo</label>
                    <select
                      value={draftConfig.presentationActionOnExpire || 'notify_admins'}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          presentationActionOnExpire: e.target.value as GroupConfig['presentationActionOnExpire'],
                        })
                      }
                      className="nwa-input nwa-select"
                    >
                      <option value="kick">Expulsar Automaticamente</option>
                      <option value="on_hold">Mover p/ Espera Humana (ON_HOLD)</option>
                      <option value="notify_admins">Manter e Alertar Admins</option>
                      <option value="warn_only">Apenas Avisar no Grupo</option>
                    </select>
                  </div>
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
                    <label className="block text-[var(--muted)] mb-1">Aviso PV (min antes)</label>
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-[var(--muted)] mb-1">
                      Campos Obrigatórios (separados por vírgula)
                    </label>
                    <input
                      type="text"
                      value={(draftConfig.requireIntroFields || []).join(', ')}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          requireIntroFields: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      placeholder="Ex: nome, idade, cidade, objetivo"
                      className="nwa-input"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--muted)] mb-1">
                      Critério / Instrução de Apresentação
                    </label>
                    <input
                      type="text"
                      value={draftConfig.introCriteriaPrompt || ''}
                      onChange={(e) =>
                        setDraftConfig({ ...draftConfig, introCriteriaPrompt: e.target.value })
                      }
                      placeholder="Ex: Informar nome, cidade e o que busca na comunidade"
                      className="nwa-input"
                    />
                  </div>
                </div>

                <GroupGreetingFields draftConfig={draftConfig} setDraftConfig={setDraftConfig} />

                {/* Templates Individuais deste Grupo com Prévia ao Vivo */}
                <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-[var(--foreground)] flex items-center gap-2">
                      <AnimatedIconsax name="document" size={16} className="text-[var(--accent)]" />
                      <span>Templates de Mensagens deste Grupo (Prévia ao Vivo)</span>
                    </div>
                    <select
                      value={selectedGroupTplKey}
                      onChange={(e) => setSelectedGroupTplKey(e.target.value as any)}
                      className="nwa-input nwa-select max-w-[260px]"
                    >
                      <option value="welcomeNew">Boas-vindas (Novo Membro)</option>
                      <option value="welcomeVeteran">Boas-vindas (Veterano)</option>
                      <option value="pvWarningBeforeKick">Aviso no Privado (PV)</option>
                      <option value="midwayReminder">Lembrete Intermediário</option>
                      <option value="presentationApproved">Apresentação Aprovada</option>
                      <option value="presentationRemoved">Remoção por Prazo</option>
                      <option value="nightClosedMessage">Fechamento Noturno</option>
                      <option value="nightOpenedMessage">Reabertura Noturna</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1">
                      {['{mencao}', '{nome}', '{grupo}', '{comunidade}', '{minutos}', '{regras}'].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => {
                            const cur = String((draftConfig.templates as any)?.[selectedGroupTplKey] || '');
                            setDraftConfig({
                              ...draftConfig,
                              templates: {
                                ...draftConfig.templates,
                                [selectedGroupTplKey]: `${cur}${cur ? ' ' : ''}${v}`,
                              },
                            });
                          }}
                          className="px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] font-mono text-[10px] text-[var(--accent)] cursor-pointer"
                        >
                          +{v}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const fallbackDefaults: Record<string, string> = {
                          welcomeNew: 'Olá {mencao}! Seja bem-vindo(a) ao *{grupo}*!\nApresente-se em até {minutos} minutos.',
                          welcomeVeteran: 'Olá {mencao}, bem-vindo(a) ao grupo *{grupo}* ({comunidade})!',
                          pvWarningBeforeKick: 'Olá {nome}, conclua sua apresentação em *{grupo}* em até {minutos} min.',
                          midwayReminder: 'Lembrete para {mencao}: envie sua apresentação neste grupo.',
                          presentationApproved: 'Apresentação de {mencao} aprovada! Aproveite *{grupo}*.',
                          presentationRemoved: '{mencao} foi removido(a) por falta de apresentação.',
                          nightClosedMessage: 'Grupo *{grupo}* fechado para o modo noturno.',
                          nightOpenedMessage: 'Grupo *{grupo}* reaberto para mensagens!',
                        };
                        setDraftConfig({
                          ...draftConfig,
                          templates: {
                            ...draftConfig.templates,
                            [selectedGroupTplKey]: fallbackDefaults[selectedGroupTplKey] || '',
                          },
                        });
                      }}
                      className="text-[11px] text-[var(--muted)] hover:text-[var(--foreground)] flex items-center gap-1 cursor-pointer"
                    >
                      <AnimatedIconsax name="refresh" size={12} />
                      <span>Restaurar este template</span>
                    </button>
                  </div>

                  <textarea
                    rows={3}
                    value={String((draftConfig.templates as any)?.[selectedGroupTplKey] || '')}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        templates: {
                          ...draftConfig.templates,
                          [selectedGroupTplKey]: e.target.value,
                        },
                      })
                    }
                    className="nwa-input"
                  />

                  <div className="p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px] text-[var(--foreground)] whitespace-pre-wrap">
                    {String((draftConfig.templates as any)?.[selectedGroupTplKey] || '')
                      .replace(/\{mencao\}/gi, '@MembroNovo')
                      .replace(/\{nome\}/gi, 'Membro Novo')
                      .replace(/\{grupo\}/gi, activeGroup.name)
                      .replace(/\{comunidade\}/gi, activeGroup.communityName || 'Comunidade')
                      .replace(/\{minutos\}/gi, String(draftConfig.presentationMinutes || 120))
                      .replace(/\{regras\}/gi, 'Leia a descrição oficial')}
                  </div>
                </div>
              </div>
            )}

            {/* SEÇÃO 3: ENTRADAS & HISTÓRICO NATIVO */}
            {section === 'requests' && (
              <div className="space-y-4 text-xs">
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-3">
                  <AnimatedIconsax name="message2" size={18} className="text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--foreground)]">
                      Histórico Nativo do WhatsApp Ativado (0 Tokens • Sem Envio no Privado)
                    </div>
                    <div className="text-[11px] text-[var(--muted)] leading-relaxed">
                      O envio de histórico no privado (PV) foi removido definitivamente para economizar banda, zerar riscos de bloqueio e evitar mensagens indesejadas. Novos integrantes visualizam o histórico pelo compartilhamento nativo do próprio WhatsApp no grupo.
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <AnimatedSwitch
                    checked={Boolean(draftConfig.autoApproveJoinRequests)}
                    onCheckedChange={(v) =>
                      setDraftConfig({ ...draftConfig, autoApproveJoinRequests: v })
                    }
                    label="Aprovar solicitações de entrada automaticamente"
                  />
                  <RippleButton
                    type="button"
                    variant="secondary"
                    onClick={() => loadGroupRequestsAndHistory(activeGroup.id)}
                    disabled={loadingRequests}
                  >
                    <AnimatedIconsax name="refresh" size={14} spinning={loadingRequests} />
                    <span>Atualizar Pendentes</span>
                  </RippleButton>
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
                        <div
                          key={r.jid}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)]"
                        >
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
                  <div className="font-bold">Memória Recente do Grupo ({recentMessages.length} mensagens para !resumir)</div>
                  <div className="space-y-1 max-h-44 overflow-y-auto">
                    {recentMessages.slice(-10).map((m) => (
                      <div key={m.id} className="text-[11px] text-[var(--muted)]">
                        <strong className="text-[var(--foreground)]">{m.sender_name}:</strong> {m.message_text}
                      </div>
                    ))}
                    {recentMessages.length === 0 && (
                      <div className="text-[var(--muted)]">
                        Mensagens enviadas após a conexão ficam armazenadas apenas para resumos sob demanda (!resumir).
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* SEÇÃO 4: MODO NOTURNO */}
            {section === 'night' && (
              <div className="space-y-4 text-xs">
                <AnimatedSwitch
                  checked={draftConfig.nightModeEnabled}
                  onCheckedChange={(v) => setDraftConfig({ ...draftConfig, nightModeEnabled: v })}
                  label="Ativar Modo Noturno Automático por Fuso Horário"
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                  <div>
                    <label className="block text-[var(--muted)] mb-1">Fuso Horário Regional (IANA)</label>
                    <select
                      value={draftConfig.nightTimezone || 'America/Sao_Paulo'}
                      onChange={(e) => setDraftConfig({ ...draftConfig, nightTimezone: e.target.value })}
                      className="nwa-input"
                    >
                      {NIGHT_TIMEZONE_OPTIONS.map((tz) => (
                        <option key={tz.value} value={tz.value}>
                          {tz.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* SEÇÃO 5: BLINDAGEM TOTAL */}
            {section === 'shield' && (
              <GroupShieldPanel draftConfig={draftConfig} setDraftConfig={setDraftConfig} />
            )}

            {/* SEÇÃO 6: IA & AUTOMAÇÕES */}
            {section === 'ai' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <AnimatedSwitch
                    checked={draftConfig.aiEnabled}
                    onCheckedChange={(v) => setDraftConfig({ ...draftConfig, aiEnabled: v })}
                    label="Habilitar IA neste grupo"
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
                    placeholder="Ex: Aqui a IA foca em boas-vindas e avisos da comunidade."
                    className="nwa-input"
                  />
                </div>
                <GroupExtrasAutomationPanel
                  groupJid={activeGroup.groupJid}
                  draftConfig={draftConfig}
                  setDraftConfig={setDraftConfig}
                />
              </div>
            )}

            {/* SEÇÃO 7: REGRAS PT-BR */}
            {section === 'rules' && (
              <div className="space-y-3 text-xs">
                <div className="text-[var(--muted)]">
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
                  <RippleButton
                    type="button"
                    variant="secondary"
                    onClick={() => handleStandardizeRules(false, 'local')}
                    disabled={generatingRules}
                  >
                    <AnimatedIconsax name="document" size={16} />
                    <span>Formatar Local (0 Tokens)</span>
                  </RippleButton>
                  <RippleButton
                    type="button"
                    variant="secondary"
                    onClick={() => handleStandardizeRules(false, 'ai')}
                    disabled={generatingRules}
                  >
                    <AnimatedIconsax name="magic" size={16} />
                    <span>{generatingRules ? 'Gerando...' : 'Gerar Prévia IA PT-BR'}</span>
                  </RippleButton>
                  <LiquidButton
                    type="button"
                    onClick={() => handleStandardizeRules(true, 'ai')}
                    disabled={generatingRules}
                  >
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

            {/* SEÇÃO 8: STRIKES, MUTES & AGENDA */}
            {section === 'engagement' && (
              <div className="space-y-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                  <div>
                    <div className="font-bold text-[var(--foreground)]">Gestão Avançada, Strikes & Auditoria</div>
                    <div className="text-[11px] text-[var(--muted)]">
                      Exporte a lista de membros deste grupo em CSV ou acompanhe advertências, agendamentos e participação.
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <RippleButton
                      type="button"
                      variant="secondary"
                      onClick={() => loadGroupExtras(activeGroup)}
                      disabled={loadingExtras}
                    >
                      <span>{loadingExtras ? 'Atualizando...' : 'Atualizar Painel'}</span>
                    </RippleButton>
                    <RippleButton type="button" onClick={handleExportGroupMembersCsv}>
                      <AnimatedIconsax name="document" size={14} />
                      <span>Exportar Membros CSV</span>
                    </RippleButton>
                  </div>
                </div>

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
                            className="px-2.5 py-1 rounded-lg border border-emerald-500/30 text-[10px] font-semibold text-emerald-400 hover:bg-emerald-500/10 shrink-0 cursor-pointer"
                          >
                            Zerar Strikes
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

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
                      className="nwa-input nwa-select"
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
                              onClick={() =>
                                setSchedWeekdays((prev) =>
                                  prev.includes(wd.d) ? prev.filter((x) => x !== wd.d) : [...prev, wd.d].sort()
                                )
                              }
                              className={`px-2 py-1 rounded-md text-[10px] font-bold border cursor-pointer ${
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
                              className="px-2 py-1 rounded border border-[var(--border)] text-[10px] font-semibold text-[var(--foreground)] cursor-pointer"
                            >
                              {sch.isActive ? 'Pausar' : 'Ativar'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSchedule(sch.id)}
                              className="px-2 py-1 rounded border border-rose-500/30 text-[10px] font-semibold text-rose-400 cursor-pointer"
                            >
                              Excluir
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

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

                <GroupMutesAndLevelingPanel
                  groupJid={activeGroup.groupJid}
                  draftConfig={draftConfig}
                  setDraftConfig={setDraftConfig}
                  onSyncInactivityDays={(days) => {
                    setInactiveDays(days);
                    loadGroupExtras(activeGroup, days);
                  }}
                />
              </div>
            )}

            {/* SEÇÃO 9: MÓDULOS EXTRAS */}
            {section === 'modules' && (
              <GroupModulesPanel
                groupJid={activeGroup.groupJid}
                draftConfig={draftConfig}
                setDraftConfig={setDraftConfig}
              />
            )}
          </div>
        </div>
      )}
    </AnimatedSheet>
  );
}
