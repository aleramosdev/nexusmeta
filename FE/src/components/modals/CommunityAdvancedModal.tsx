import { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '@/services/api';
import { LiquidButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import {
  AnimatedSheet,
  AnimatedTabs,
} from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { ErrorShakeBox } from '@/components/transitions/TransitionsKit';
import { ConfigCopyPanel } from '@/components/modals/ConfigCopyPanel';
import { isSnapshotDirty, stableSerialize } from '@/utils/dirtyState';
import type { RevokeReportState } from '@/components/modals/GroupAdvancedModal';
import type { Community, GroupConfig, WhatsAppGroup } from '@/types';

type CommunityModalTab = 'identity' | 'groups' | 'bulk';

interface CommunityAdvancedModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  communities: Community[];
  activeCommunityId: string | null;
  groups: WhatsAppGroup[];
  onSelectCommunityId: (communityId: string) => void;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  onRevokeReport?: (report: RevokeReportState) => void;
  onOpenAiAdvisor?: (community: Community) => void;
}

export function CommunityAdvancedModal({
  open,
  mode,
  communities,
  activeCommunityId,
  groups,
  onSelectCommunityId,
  onClose,
  onSaved,
  onRevokeReport,
  onOpenAiAdvisor,
}: CommunityAdvancedModalProps) {
  const isCreate = mode === 'create';
  const currentIndex = useMemo(
    () => (!isCreate && activeCommunityId ? communities.findIndex((c) => c.id === activeCommunityId) : -1),
    [isCreate, communities, activeCommunityId]
  );
  const activeComm = !isCreate && currentIndex >= 0 ? communities[currentIndex] : null;

  const [tab, setTab] = useState<CommunityModalTab>('identity');
  const [name, setName] = useState('');
  const [adminGroupJid, setAdminGroupJid] = useState('');
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [groupFilterText, setGroupFilterText] = useState('');
  const [initialSnapshot, setInitialSnapshot] = useState('');

  const [saving, setSaving] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [showCopyPanel, setShowCopyPanel] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const forceServerSyncRef = useRef(false);

  const [saveGuardBlocked, setSaveGuardBlocked] = useState(false);
  const [saveGuardShakeKey, setSaveGuardShakeKey] = useState(0);
  const [pendingTargetId, setPendingTargetId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab('identity');
    setGroupFilterText('');
    setConfirmDelete(false);
    setConfirmRevoke(false);
    setShowCopyPanel(false);
    setSaveGuardBlocked(false);
    setPendingTargetId(null);
    setFeedback(null);

    if (isCreate) {
      setName('');
      setAdminGroupJid('');
      setSelectedGroupIds([]);
      setInitialSnapshot(stableSerialize({ name: '', adminGroupJid: '', groupIds: [] }));
      return;
    }

    if (activeComm) {
      const assignedIds = groups
        .filter((g) => g.communityId === activeComm.id)
        .map((g) => g.id)
        .sort();
      setName(activeComm.name || '');
      setAdminGroupJid(activeComm.adminGroupJid || '');
      setSelectedGroupIds(assignedIds);
      setInitialSnapshot(
        stableSerialize({
          name: activeComm.name || '',
          adminGroupJid: activeComm.adminGroupJid || '',
          groupIds: assignedIds,
        })
      );
    }
  }, [open, isCreate, activeComm?.id]);

  const isDirty = useMemo(() => {
    if (!open || !initialSnapshot) return false;
    return isSnapshotDirty(initialSnapshot, {
      name,
      adminGroupJid,
      groupIds: [...selectedGroupIds].sort(),
    });
  }, [open, initialSnapshot, name, adminGroupJid, selectedGroupIds]);

  const activeCommServerSig = useMemo(() => {
    if (isCreate || !activeComm) return '';
    const assignedIds = groups
      .filter((g) => g.communityId === activeComm.id)
      .map((g) => g.id)
      .sort();
    return stableSerialize({
      name: activeComm.name || '',
      adminGroupJid: activeComm.adminGroupJid || '',
      groupIds: assignedIds,
    });
  }, [isCreate, activeComm, groups]);

  useEffect(() => {
    if (!open || isCreate || !activeComm || !activeCommServerSig) return;
    if (!forceServerSyncRef.current && isDirty) return;
    if (activeCommServerSig === initialSnapshot && !forceServerSyncRef.current) return;

    forceServerSyncRef.current = false;
    const assignedIds = groups
      .filter((g) => g.communityId === activeComm.id)
      .map((g) => g.id)
      .sort();
    setName(activeComm.name || '');
    setAdminGroupJid(activeComm.adminGroupJid || '');
    setSelectedGroupIds(assignedIds);
    setInitialSnapshot(activeCommServerSig);
  }, [open, isCreate, activeComm?.id, activeCommServerSig, isDirty, initialSnapshot, groups]);

  useEffect(() => {
    if (!isDirty && saveGuardBlocked) {
      setSaveGuardBlocked(false);
      setPendingTargetId(null);
    }
  }, [isDirty, saveGuardBlocked]);

  const linkedGroups = useMemo(() => {
    if (!activeComm) return [];
    return groups.filter((g) => g.communityId === activeComm.id);
  }, [groups, activeComm]);

  const adminLinkedGroups = useMemo(() => linkedGroups.filter((g) => g.botIsAdmin), [linkedGroups]);

  const filteredPickGroups = useMemo(() => {
    const q = groupFilterText.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(
      (g) => g.name.toLowerCase().includes(q) || g.groupJid.toLowerCase().includes(q)
    );
  }, [groups, groupFilterText]);

  const triggerSaveGuard = (targetId: string | null) => {
    setPendingTargetId(targetId);
    setSaveGuardBlocked(true);
    setSaveGuardShakeKey((k) => k + 1);
  };

  const handleSave = async (nextCommIdAfterSave?: string | null): Promise<boolean> => {
    if (!name.trim()) {
      setTab('identity');
      setFeedback({ type: 'err', text: 'Informe o nome da comunidade antes de salvar.' });
      return false;
    }
    setSaving(true);
    setFeedback(null);
    const adminGrp = groups.find((g) => g.groupJid === adminGroupJid);
    try {
      const payload = {
        name: name.trim(),
        adminGroupJid: adminGroupJid || null,
        adminGroupName: adminGrp?.name || null,
        groupIds: selectedGroupIds,
      };
      if (isCreate) {
        await apiFetch('/api/groups/communities', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        await onSaved();
        onClose();
        return true;
      }

      if (!activeComm) return false;
      await apiFetch(`/api/groups/communities/${activeComm.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setInitialSnapshot(
        stableSerialize({
          name: name.trim(),
          adminGroupJid,
          groupIds: [...selectedGroupIds].sort(),
        })
      );
      setSaveGuardBlocked(false);
      setPendingTargetId(null);
      await onSaved();
      if (nextCommIdAfterSave) {
        onSelectCommunityId(nextCommIdAfterSave);
      } else {
        setFeedback({ type: 'ok', text: `Comunidade "${name.trim()}" salva com sucesso.` });
      }
      return true;
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao salvar comunidade.' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const canGoPrev = !isCreate && currentIndex > 0;
  const canGoNext = !isCreate && currentIndex >= 0 && currentIndex < communities.length - 1;
  const prevComm = canGoPrev ? communities[currentIndex - 1] : null;
  const nextComm = canGoNext ? communities[currentIndex + 1] : null;

  const attemptNavigate = (targetId: string) => {
    if (!targetId || targetId === activeComm?.id) return;
    if (isDirty) {
      triggerSaveGuard(targetId);
      return;
    }
    onSelectCommunityId(targetId);
  };

  const handleBeforeClose = () => {
    if (isDirty) {
      triggerSaveGuard(null);
      return false;
    }
    return true;
  };

  const handleBulkCommunityPatch = async (patch: Partial<GroupConfig>, label: string) => {
    if (!activeComm) return;
    setBulkBusy(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ updatedCount: number }>(`/api/groups/communities/${activeComm.id}/bulk-config`, {
        method: 'POST',
        body: JSON.stringify({ config: patch, onlyAdminGroups: true }),
      });
      await onSaved();
      setFeedback({
        type: 'ok',
        text: `${label} aplicado a ${res.updatedCount} grupo(s) administrado(s) desta comunidade.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao aplicar configuração em massa.' });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkRevokeCommunityLinks = async () => {
    if (!activeComm) return;
    setBulkBusy(true);
    setFeedback(null);
    try {
      const res = await apiFetch<RevokeReportState>('/api/groups/bulk-revoke-links', {
        method: 'POST',
        body: JSON.stringify({
          allAdminGroups: false,
          groupIds: [],
          communityIds: [activeComm.id],
        }),
      });
      setConfirmRevoke(false);
      onRevokeReport?.(res);
      setFeedback({
        type: res.failed > 0 && res.succeeded === 0 ? 'err' : 'ok',
        text: `Reset de links concluído: ${res.succeeded} de ${res.total} grupo(s) atualizados com novo convite.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao resetar links da comunidade.' });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleDeleteCommunity = async () => {
    if (!activeComm) return;
    setBulkBusy(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/groups/communities/${activeComm.id}`, { method: 'DELETE' });
      await onSaved();
      onClose();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao excluir comunidade.' });
    } finally {
      setBulkBusy(false);
    }
  };

  const pendingTargetComm = pendingTargetId ? communities.find((c) => c.id === pendingTargetId) : null;
  const allAiEnabled = adminLinkedGroups.length > 0 && adminLinkedGroups.every((g) => g.config.aiEnabled);
  const allShieldEnabled =
    adminLinkedGroups.length > 0 && adminLinkedGroups.every((g) => g.config.antiLinkMode !== 'off');

  const tabs: Array<{ id: CommunityModalTab; label: string; icon: 'people' | 'folderAdd' | 'shieldSecurity' }> = isCreate
    ? [
        { id: 'identity', label: '1. Identidade & Staff', icon: 'people' },
        { id: 'groups', label: `2. Vincular Grupos (${selectedGroupIds.length})`, icon: 'folderAdd' },
      ]
    : [
        { id: 'identity', label: 'Identidade & Staff', icon: 'people' },
        { id: 'groups', label: `Grupos (${selectedGroupIds.length})`, icon: 'folderAdd' },
        { id: 'bulk', label: 'Blindagem & Ações em Massa', icon: 'shieldSecurity' },
      ];

  return (
    <AnimatedSheet
      open={open && (isCreate || Boolean(activeComm))}
      onClose={onClose}
      onBeforeClose={handleBeforeClose}
      title={isCreate ? 'Criar Nova Comunidade' : `Comunidade — ${activeComm?.name || ''}`}
      subtitle={
        isCreate
          ? 'Agrupe subgrupos para compartilhar Grupo de Staff, lista de veteranos e blindagem em lote.'
          : activeComm?.waParentJid || 'Comunidade gerenciada no workspace'
      }
      icon="people"
      badge={
        !isCreate ? (
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
              isDirty
                ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
            }`}
          >
            {isDirty ? 'Alterações não salvas' : 'Salvo'}
          </span>
        ) : undefined
      }
      size="2xl"
      headerExtra={
        <div className="space-y-2.5">
          {!isCreate && activeComm && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--surface-secondary)]/75 border border-[var(--border)] rounded-xl px-2.5 py-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!canGoPrev || saving}
                  onClick={() => prevComm && attemptNavigate(prevComm.id)}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed hover:border-[var(--accent)] cursor-pointer transition"
                >
                  <AnimatedIconsax name="arrowLeft" size={14} />
                  <span>Anterior</span>
                </button>
                <span className="text-[11px] font-mono text-[var(--muted)] px-2">
                  Comunidade <strong className="text-[var(--foreground)]">{currentIndex + 1}</strong> de{' '}
                  <strong className="text-[var(--foreground)]">{communities.length}</strong>
                </span>
                <button
                  type="button"
                  disabled={!canGoNext || saving}
                  onClick={() => nextComm && attemptNavigate(nextComm.id)}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed hover:border-[var(--accent)] cursor-pointer transition"
                >
                  <span>Próximo</span>
                  <AnimatedIconsax name="arrowRight" size={14} />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px] justify-end">
                <select
                  aria-label="Selecionar comunidade para editar"
                  value={activeComm.id}
                  onChange={(e) => attemptNavigate(e.target.value)}
                  className="nwa-input nwa-select !py-1.5 text-xs flex-1 min-w-[180px] max-w-xs"
                >
                  {communities.map((c, idx) => (
                    <option key={c.id} value={c.id}>
                      {idx + 1}. {c.name} ({c.groupsCount} grupos)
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
                  title="Copiar configurações de outra comunidade ou replicar esta para outras"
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
                      onOpenAiAdvisor(activeComm);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/12 text-[var(--accent)] text-xs font-semibold flex items-center gap-1.5 hover:bg-[var(--accent)]/20 cursor-pointer shrink-0 transition"
                    title="Analisar esta comunidade com Inteligência Artificial e sugerir configuração em lote"
                  >
                    <AnimatedIconsax name="magic" size={14} />
                    <span>Sugestão IA</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {!isCreate && activeComm && showCopyPanel && (
            <ConfigCopyPanel
              kind="community"
              activeItem={activeComm}
              allItems={communities}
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
                    Você alterou <strong>{activeComm?.name || 'a nova comunidade'}</strong> sem salvar. Salve antes de{' '}
                    {pendingTargetComm ? `avançar para "${pendingTargetComm.name}"` : 'fechar'}.
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {pendingTargetComm ? (
                    <RippleButton
                      className="px-2.5 py-1"
                      disabled={saving}
                      onClick={() => handleSave(pendingTargetComm.id)}
                    >
                      <AnimatedIconsax name="tickCircle" size={14} />
                      <span>{saving ? 'Salvando...' : `Salvar e Ir para "${pendingTargetComm.name}"`}</span>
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
                      if (pendingTargetComm) {
                        onSelectCommunityId(pendingTargetComm.id);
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

          <AnimatedTabs value={tab} onChange={setTab} tabs={tabs} />
        </div>
      }
      footer={
        <>
          <div className="flex items-center gap-2">
            {!isCreate && (
              <RippleButton
                type="button"
                variant="secondary"
                disabled={!canGoPrev || saving}
                onClick={() => prevComm && attemptNavigate(prevComm.id)}
              >
                <AnimatedIconsax name="arrowLeft" size={14} />
                <span>Anterior</span>
              </RippleButton>
            )}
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
              <span>{saving ? 'Salvando...' : isCreate ? 'Criar Comunidade' : 'Salvar Alterações'}</span>
            </RippleButton>
            {!isCreate && nextComm && (
              <LiquidButton type="button" disabled={saving} onClick={() => handleSave(nextComm.id)}>
                <span>{isDirty ? 'Salvar e Próxima' : 'Próxima Comunidade'}</span>
                <AnimatedIconsax name="arrowRight" size={14} />
              </LiquidButton>
            )}
          </div>
        </>
      }
    >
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

      {/* ABA 1: IDENTIDADE & STAFF */}
      {tab === 'identity' && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[var(--muted)] mb-1">Nome da Comunidade *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Clube VIP, Rede de Vendas"
                className="nwa-input"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Grupo de Staff / Administração (Alertas)</label>
              <select
                value={adminGroupJid}
                onChange={(e) => setAdminGroupJid(e.target.value)}
                className="nwa-input nwa-select"
              >
                <option value="">Sem grupo de admins definido</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.groupJid}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!isCreate && activeComm && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                <div className="text-[11px] text-[var(--muted)]">Grupos Vinculados</div>
                <div className="text-base font-bold mt-0.5 text-[var(--foreground)]">{selectedGroupIds.length}</div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                <div className="text-[11px] text-[var(--muted)]">Sou Admin</div>
                <div className="text-base font-bold mt-0.5 text-emerald-400">{adminLinkedGroups.length}</div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                <div className="text-[11px] text-[var(--muted)]">Participações</div>
                <div className="text-base font-bold mt-0.5 text-[var(--foreground)]">
                  {activeComm.totalParticipants || 0}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                <div className="text-[11px] text-[var(--muted)]">Grupo Staff</div>
                <div className="text-xs font-semibold mt-1 text-[var(--accent)] truncate">
                  {groups.find((g) => g.groupJid === adminGroupJid)?.name || 'Não definido'}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ABA 2: GRUPOS VINCULADOS */}
      {tab === 'groups' && (
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <input
                type="text"
                value={groupFilterText}
                onChange={(e) => setGroupFilterText(e.target.value)}
                placeholder="Filtrar grupos pelo nome ou JID..."
                className="nwa-input"
              />
            </div>
            <div className="flex items-center gap-2">
              <RippleButton
                type="button"
                variant="secondary"
                className="px-2.5 py-1.5"
                onClick={() =>
                  setSelectedGroupIds(groups.filter((g) => g.botIsAdmin).map((g) => g.id).sort())
                }
              >
                <span>Selecionar Admin</span>
              </RippleButton>
              <RippleButton
                type="button"
                variant="secondary"
                className="px-2.5 py-1.5"
                onClick={() => setSelectedGroupIds([])}
              >
                <span>Limpar ({selectedGroupIds.length})</span>
              </RippleButton>
            </div>
          </div>

          {filteredPickGroups.length === 0 ? (
            <div className="p-6 text-center rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-[var(--muted)]">
              Nenhum grupo encontrado com este filtro. Sincronize seu chip primeiro se necessário.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-80 overflow-y-auto pr-1">
              {filteredPickGroups.map((g) => {
                const checked = selectedGroupIds.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() =>
                      setSelectedGroupIds((prev) =>
                        checked ? prev.filter((x) => x !== g.id) : [...prev, g.id].sort()
                      )
                    }
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                      checked
                        ? 'bg-emerald-500/15 border-emerald-500/50 text-[var(--foreground)]'
                        : 'bg-[var(--surface-secondary)]/50 border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{g.name}</div>
                      <div className="text-[10px] opacity-80 truncate">
                        {g.botIsAdmin ? 'Sou Admin' : 'Sou Usuário'} · {g.participantsCount} membros
                        {g.communityName && g.communityId !== activeComm?.id
                          ? ` · Atual: ${g.communityName}`
                          : ''}
                      </div>
                    </div>
                    <AnimatedIconsax
                      name={checked ? 'tickCircle' : 'add'}
                      size={16}
                      className={checked ? 'text-emerald-400 shrink-0' : 'text-[var(--muted)] shrink-0'}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ABA 3: BLINDAGEM & AÇÕES EM MASSA */}
      {!isCreate && activeComm && tab === 'bulk' && (
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-3">
            <div>
              <div className="font-bold text-[var(--foreground)]">Aplicação em Massa nos Subgrupos Admin</div>
              <div className="text-[11px] text-[var(--muted)]">
                Aplica imediatamente nos {adminLinkedGroups.length} grupo(s) vinculados onde o chip é administrador.
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <RippleButton
                type="button"
                variant="secondary"
                disabled={bulkBusy || adminLinkedGroups.length === 0}
                onClick={() =>
                  handleBulkCommunityPatch(
                    { aiEnabled: !allAiEnabled },
                    'Configuração de IA na comunidade'
                  )
                }
              >
                <AnimatedIconsax name="magic" size={15} />
                <span>{allAiEnabled ? 'Desligar IA na Comunidade' : 'Ativar IA em Toda Comunidade'}</span>
              </RippleButton>

              <RippleButton
                type="button"
                variant="secondary"
                disabled={bulkBusy || adminLinkedGroups.length === 0}
                onClick={() =>
                  handleBulkCommunityPatch(
                    {
                      antiLinkMode: allShieldEnabled ? 'off' : 'whatsapp_groups_only',
                      antiFloodEnabled: !allShieldEnabled,
                      antiRaidEnabled: !allShieldEnabled,
                    },
                    'Blindagem padrão na comunidade'
                  )
                }
              >
                <AnimatedIconsax name="shieldSecurity" size={15} />
                <span>
                  {allShieldEnabled ? 'Desativar Blindagem na Comunidade' : 'Aplicar Blindagem Padrão em Todos'}
                </span>
              </RippleButton>

              <RippleButton
                type="button"
                variant="secondary"
                disabled={bulkBusy || adminLinkedGroups.length === 0}
                onClick={() =>
                  handleBulkCommunityPatch(
                    {
                      presentationEnabled: true,
                      presentationEvalMode: 'deterministic_zero_token',
                    },
                    'Apresentações automáticas (0 tokens)'
                  )
                }
              >
                <AnimatedIconsax name="userTick" size={15} />
                <span>Apresentações 0 Tokens em Todos</span>
              </RippleButton>

              <RippleButton
                type="button"
                variant="secondary"
                disabled={bulkBusy || adminLinkedGroups.length === 0}
                onClick={() =>
                  handleBulkCommunityPatch(
                    {
                      aiAnalyzeAudio: true,
                      audioSecurityMode: 'smart_free',
                      inviteAutoRotateHours: 72,
                      inviteAutoRevokeOnLeak: true,
                    },
                    'Áudio Inteligente + Rotação 72h de Links'
                  )
                }
              >
                <AnimatedIconsax name="flash" size={15} />
                <span>Áudio Gratuito + Rotação Links 72h</span>
              </RippleButton>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-3">
            <div>
              <div className="font-bold text-[var(--foreground)]">Reset de Links de Convite da Comunidade</div>
              <div className="text-[11px] text-[var(--muted)]">
                Revoga e gera novos links de convite para todos os subgrupos administrados desta comunidade.
              </div>
            </div>
            {!confirmRevoke ? (
              <RippleButton
                type="button"
                variant="secondary"
                disabled={bulkBusy || adminLinkedGroups.length === 0}
                onClick={() => setConfirmRevoke(true)}
              >
                <AnimatedIconsax name="link" size={15} />
                <span>Resetar Links dos Subgrupos ({adminLinkedGroups.length})</span>
              </RippleButton>
            ) : (
              <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30">
                <span className="text-amber-300 font-semibold">
                  Todos os links atuais dos {adminLinkedGroups.length} grupo(s) deixarão de funcionar. Confirmar?
                </span>
                <RippleButton
                  type="button"
                  disabled={bulkBusy}
                  onClick={handleBulkRevokeCommunityLinks}
                >
                  <span>{bulkBusy ? 'Resetando...' : 'Confirmar Reset'}</span>
                </RippleButton>
                <button
                  type="button"
                  onClick={() => setConfirmRevoke(false)}
                  className="px-2.5 py-1 text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>

          <div className="p-4 rounded-xl bg-rose-500/5 border border-rose-500/25 space-y-3">
            <div>
              <div className="font-bold text-rose-400">Zona de Perigo — Excluir Comunidade</div>
              <div className="text-[11px] text-[var(--muted)]">
                Remove o agrupamento e libera os subgrupos para ficarem avulsos no workspace. Não apaga grupos do WhatsApp.
              </div>
            </div>
            {!confirmDelete ? (
              <RippleButton
                type="button"
                variant="danger"
                disabled={bulkBusy}
                onClick={() => setConfirmDelete(true)}
              >
                <AnimatedIconsax name="trash" size={15} />
                <span>Excluir Comunidade</span>
              </RippleButton>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-rose-300 font-semibold">
                  Excluir "{activeComm.name}" permanentemente?
                </span>
                <RippleButton
                  type="button"
                  variant="danger"
                  disabled={bulkBusy}
                  onClick={handleDeleteCommunity}
                >
                  <span>{bulkBusy ? 'Excluindo...' : 'Sim, Excluir Comunidade'}</span>
                </RippleButton>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2.5 py-1 text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </AnimatedSheet>
  );
}
