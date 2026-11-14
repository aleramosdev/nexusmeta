import { useEffect, useState } from 'react';
import { Button, Chip } from '@heroui/react';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { HeroSurfaceCard } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { apiFetch, downloadAuthenticatedFile } from '@/services/api';
import type { BlacklistEntry, Community, PresentationMember, WhatsAppGroup } from '@/types';

export interface UniversalListRuleItem {
  id: string;
  list_type: 'BLACKLIST' | 'WHITELIST';
  match_type: 'PHONE' | 'DDI' | 'DDD' | 'DOMAIN' | 'REGEX' | 'KEYWORD';
  pattern_value: string;
  reason: string | null;
  severity: 'low' | 'medium' | 'high';
  added_by_user: string | null;
  hit_count: number;
  created_at: string;
}

const PRES_STATUS_FILTERS: Array<{ id: string; label: string }> = [
  { id: 'PENDING', label: 'Pendentes' },
  { id: 'ON_HOLD', label: 'Em Espera' },
  { id: 'REJECTED', label: 'Rejeitados' },
  { id: 'APPROVED', label: 'Aprovados' },
  { id: 'EXEMPT', label: 'Veteranos' },
  { id: 'EXPIRED', label: 'Expirados' },
  { id: 'ALL', label: 'Todos' },
];

const LOCAL_ENTRY_CATEGORIES: Array<{
  type: BlacklistEntry['entryType'];
  label: string;
  placeholder: string;
  hint: string;
  badgeColor: 'success' | 'danger' | 'warning';
}> = [
  {
    type: 'WHITELIST_EXCEPTION',
    label: 'Whitelist VIP (Prioridade)',
    placeholder: '5511999998888',
    hint: 'Sempre liberado (sobrescreve Blacklist, DDD e DDI)',
    badgeColor: 'success',
  },
  {
    type: 'PHONE',
    label: 'Blacklist Número',
    placeholder: '5511988887777',
    hint: 'Número completo com DDI + DDD',
    badgeColor: 'danger',
  },
  {
    type: 'DDD_BLOCK',
    label: 'Bloqueio DDD Brasil',
    placeholder: '11 (somente 2 dígitos)',
    hint: 'Bloqueia apenas números +55 com este DDD',
    badgeColor: 'warning',
  },
  {
    type: 'DDI_BLOCK',
    label: 'Bloqueio DDI Internacional',
    placeholder: '1, 44, 351 (sem +)',
    hint: 'Bloqueia todo o código de país DDI selecionado',
    badgeColor: 'warning',
  },
];

function presStatusColor(status: PresentationMember['presentationStatus']): 'warning' | 'success' | 'danger' | 'accent' | 'default' {
  if (status === 'APPROVED') return 'success';
  if (status === 'EXEMPT') return 'accent';
  if (status === 'ON_HOLD') return 'warning';
  if (status === 'REJECTED' || status === 'EXPIRED_REMOVED') return 'danger';
  return 'default';
}

function presStatusLabel(status: PresentationMember['presentationStatus']): string {
  switch (status) {
    case 'PENDING':
      return 'Pendente';
    case 'ON_HOLD':
      return 'Em Espera Humana';
    case 'REJECTED':
      return 'Rejeitada (Aguardando Reenvio)';
    case 'APPROVED':
      return 'Aprovada';
    case 'EXEMPT':
      return 'Veterano Isento';
    case 'EXPIRED_REMOVED':
      return 'Removido por Prazo';
    case 'EXPIRED_WARNED':
      return 'Expirado (Avisado)';
    default:
      return status;
  }
}

/**
 * Painel completo de Apresentações integrado ao Controle de Moderação.
 */
export function ModerationPresentationsPanel({
  communities,
  groups,
  initialFilter,
  onFeedback,
  onStatsRefresh,
}: {
  communities: Community[];
  groups: WhatsAppGroup[];
  initialFilter?: string;
  onFeedback: (fb: { type: 'ok' | 'err'; text: string }) => void;
  onStatsRefresh: () => Promise<void>;
}) {
  const [statusFilter, setStatusFilter] = useState(initialFilter || 'PENDING');
  const [communityFilter, setCommunityFilter] = useState('');
  const [groupFilter, setGroupFilter] = useState('');
  const [search, setSearch] = useState('');
  const [members, setMembers] = useState<PresentationMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [confirmKickId, setConfirmKickId] = useState<string | null>(null);

  useEffect(() => {
    if (initialFilter) {
      setStatusFilter(initialFilter);
    }
  }, [initialFilter]);

  const loadMembers = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set('status', statusFilter);
      if (communityFilter) qs.set('communityId', communityFilter);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiFetch<{ members: PresentationMember[] }>(`/api/presentations?${qs.toString()}`);
      setMembers(res.members || []);
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao carregar apresentações.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMembers();
  }, [statusFilter, communityFilter]);

  const runAction = async (
    id: string,
    endpoint: 'approve' | 'reject' | 'hold' | 'forward-admins' | 'exempt' | 'extend',
    body: Record<string, any> = {},
    successText: string
  ) => {
    setBusyId(id);
    try {
      await apiFetch(`/api/presentations/${id}/${endpoint}`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setConfirmKickId(null);
      onFeedback({ type: 'ok', text: successText });
      await Promise.all([loadMembers(), onStatsRefresh()]);
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao executar ação de apresentação.' });
    } finally {
      setBusyId(null);
    }
  };

  const visibleMembers = members.filter((m) => (!groupFilter ? true : m.groupJid === groupFilter));

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {PRES_STATUS_FILTERS.map((st) => (
            <Button
              key={st.id}
              size="sm"
              variant={statusFilter === st.id ? 'primary' : 'secondary'}
              onPress={() => setStatusFilter(st.id)}
            >
              {st.label}
            </Button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
          <select
            value={communityFilter}
            onChange={(e) => setCommunityFilter(e.target.value)}
            className="nwa-input nwa-select"
          >
            <option value="">Todas as Comunidades</option>
            {communities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            className="nwa-input nwa-select"
          >
            <option value="">Todos os Grupos</option>
            {groups.map((g) => (
              <option key={g.id} value={g.groupJid}>
                {g.name}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar nome, número ou texto..."
            className="nwa-input"
          />

          <RippleButton type="button" variant="secondary" onClick={loadMembers} disabled={loading}>
            <AnimatedIconsax name="refresh" size={14} spinning={loading} />
            <span>{loading ? 'Filtrando...' : 'Atualizar / Filtrar'}</span>
          </RippleButton>
        </div>
      </div>

      {visibleMembers.length === 0 ? (
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-10 text-center text-xs text-[var(--muted)]">
          Nenhum membro encontrado nesta fila de apresentações com os filtros atuais.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visibleMembers.map((m) => {
            const noteVal = noteById[m.id] || '';
            const capturedText = m.lastPresentationText || m.presentationText;
            const isBusy = busyId === m.id;
            return (
              <div
                key={m.id}
                className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-[var(--foreground)] truncate">
                      {m.memberName || 'Membro sem nome'}
                    </div>
                    <div className="text-[11px] font-mono text-[var(--muted)]">
                      {m.memberPhone || m.memberJid}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Chip size="sm" variant="soft" color={presStatusColor(m.presentationStatus)}>
                      {presStatusLabel(m.presentationStatus)}
                    </Chip>
                    {m.warnsCount > 0 && (
                      <Chip size="sm" variant="soft" color="warning">
                        {m.warnsCount} strike(s)
                      </Chip>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--muted)]">
                  <span>
                    Grupo: <strong className="text-[var(--foreground)]">{m.groupName}</strong>
                  </span>
                  {m.communityName && (
                    <span>
                      Comunidade: <strong className="text-[var(--foreground)]">{m.communityName}</strong>
                    </span>
                  )}
                  <span>Entrada: {new Date(m.joinedAt).toLocaleString('pt-BR')}</span>
                  {m.deadlineAt && (
                    <span className="text-amber-400">
                      Prazo: {new Date(m.deadlineAt).toLocaleString('pt-BR')}
                    </span>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] space-y-1">
                  <div className="text-[10px] font-bold uppercase text-[var(--muted)]">
                    Texto Capturado no Grupo
                  </div>
                  {capturedText ? (
                    <div className="text-xs text-[var(--foreground)] whitespace-pre-wrap break-words">
                      {capturedText}
                    </div>
                  ) : (
                    <div className="text-[11px] italic text-[var(--muted)]">
                      Nenhuma mensagem de apresentação capturada ainda (ou membro acabou de entrar).
                    </div>
                  )}
                </div>

                {(m.reviewNote || m.forwardedToAdminsAt) && (
                  <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3 py-2 space-y-0.5">
                    {m.reviewNote && <div>Observação / Motivo: {m.reviewNote}</div>}
                    {m.forwardedToAdminsAt && (
                      <div className="text-[10px] text-amber-400/90">
                        Encaminhado aos administradores em{' '}
                        {new Date(m.forwardedToAdminsAt).toLocaleString('pt-BR')}
                      </div>
                    )}
                  </div>
                )}

                <input
                  type="text"
                  value={noteVal}
                  onChange={(e) => setNoteById((prev) => ({ ...prev, [m.id]: e.target.value }))}
                  placeholder="Motivo para rejeição, nota de espera ou recado aos administradores (opcional)..."
                  className="nwa-input"
                />

                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[var(--border)]">
                  <Button
                    size="sm"
                    variant="primary"
                    isDisabled={isBusy}
                    onPress={() =>
                      runAction(m.id, 'approve', { note: noteVal || undefined }, 'Apresentação aprovada!')
                    }
                  >
                    <AnimatedIconsax name="tickCircle" size={14} />
                    <span>Aceitar</span>
                  </Button>

                  <Button
                    size="sm"
                    variant="secondary"
                    isDisabled={isBusy}
                    onPress={() =>
                      runAction(
                        m.id,
                        'reject',
                        { kickMember: false, reason: noteVal || undefined },
                        'Apresentação rejeitada e membro convidado a reenviar no grupo.'
                      )
                    }
                  >
                    <AnimatedIconsax name="close" size={14} />
                    <span>Rejeitar (Avisar)</span>
                  </Button>

                  <Button
                    size="sm"
                    variant="secondary"
                    isDisabled={isBusy}
                    onPress={() =>
                      runAction(
                        m.id,
                        'hold',
                        { note: noteVal || undefined },
                        'Apresentação movida para Espera Humana (ON_HOLD).'
                      )
                    }
                  >
                    <AnimatedIconsax name="clock" size={14} />
                    <span>Colocar em Espera</span>
                  </Button>

                  <Button
                    size="sm"
                    variant="secondary"
                    isDisabled={isBusy}
                    onPress={() =>
                      runAction(
                        m.id,
                        'forward-admins',
                        { note: noteVal || undefined },
                        'Caso encaminhado para o grupo dos administradores!'
                      )
                    }
                  >
                    <AnimatedIconsax name="send" size={14} />
                    <span>Enviar p/ Admins</span>
                  </Button>

                  <Button
                    size="sm"
                    variant="secondary"
                    isDisabled={isBusy}
                    onPress={() =>
                      runAction(m.id, 'exempt', {}, 'Membro marcado como Veterano Isento.')
                    }
                  >
                    <span>Isentar</span>
                  </Button>

                  <Button
                    size="sm"
                    variant="secondary"
                    isDisabled={isBusy}
                    onPress={() =>
                      runAction(m.id, 'extend', { minutes: 60 }, 'Prazo prorrogado em +60 minutos.')
                    }
                  >
                    <span>+60m</span>
                  </Button>

                  {confirmKickId !== m.id ? (
                    <Button
                      size="sm"
                      variant="danger"
                      isDisabled={isBusy}
                      onPress={() => setConfirmKickId(m.id)}
                    >
                      <span>Rejeitar &amp; Remover</span>
                    </Button>
                  ) : (
                    <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-rose-500/15 border border-rose-500/35">
                      <span className="text-[11px] text-rose-300 font-bold">Confirmar remoção?</span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          runAction(
                            m.id,
                            'reject',
                            { kickMember: true, reason: noteVal || undefined },
                            'Apresentação rejeitada e membro removido do grupo.'
                          )
                        }
                        className="px-2 py-0.5 rounded bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                      >
                        Sim, Remover
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmKickId(null)}
                        className="text-[11px] text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Painel Unificado de Lista Negra, Whitelist VIP, Bloqueio por DDD e Bloqueio por DDI (Local + Universal).
 */
export function ModerationListsPanel({
  communities,
  groups,
  onFeedback,
  onStatsRefresh,
}: {
  communities: Community[];
  groups: WhatsAppGroup[];
  onFeedback: (fb: { type: 'ok' | 'err'; text: string }) => void;
  onStatsRefresh: () => Promise<void>;
}) {
  const [scopeTab, setScopeTab] = useState<'local' | 'universal'>('local');
  const [entries, setEntries] = useState<BlacklistEntry[]>([]);
  const [universalEntries, setUniversalEntries] = useState<UniversalListRuleItem[]>([]);
  const [search, setSearch] = useState('');

  // Form Local (Workspace)
  const [entryType, setEntryType] = useState<BlacklistEntry['entryType']>('PHONE');
  const [scope, setScope] = useState<'GLOBAL' | 'COMMUNITY' | 'GROUP'>('GLOBAL');
  const [targetScopeId, setTargetScopeId] = useState('');
  const [phoneOrDdi, setPhoneOrDdi] = useState('');
  const [reason, setReason] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteLocalId, setConfirmDeleteLocalId] = useState<string | null>(null);

  // Form Rede Universal
  const [univListType, setUnivListType] = useState<'BLACKLIST' | 'WHITELIST'>('BLACKLIST');
  const [univMatchType, setUnivMatchType] = useState<UniversalListRuleItem['match_type']>('PHONE');
  const [univPattern, setUnivPattern] = useState('');
  const [univSeverity, setUnivSeverity] = useState<'low' | 'medium' | 'high'>('high');
  const [univReason, setUnivReason] = useState('');
  const [confirmDeleteUnivId, setConfirmDeleteUnivId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadLists = async () => {
    try {
      const [bRes, uRes] = await Promise.all([
        apiFetch<{ entries: BlacklistEntry[] }>('/api/blacklist'),
        apiFetch<{ entries: UniversalListRuleItem[] }>('/api/moderation/universal-list'),
      ]);
      setEntries(bRes.entries || []);
      setUniversalEntries(uRes.entries || []);
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao carregar listas de proteção.' });
    }
  };

  useEffect(() => {
    void loadLists();
  }, []);

  const handleSaveLocal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneOrDdi.trim()) return;
    setBusy(true);
    try {
      if (editingId) {
        await apiFetch(`/api/blacklist/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            scope,
            targetScopeId: scope === 'GLOBAL' ? null : targetScopeId || null,
            entryType,
            phoneOrDdi: phoneOrDdi.trim(),
            reason: reason.trim() || undefined,
          }),
        });
        setEditingId(null);
        onFeedback({ type: 'ok', text: 'Regra local atualizada com sucesso.' });
      } else {
        await apiFetch('/api/blacklist', {
          method: 'POST',
          body: JSON.stringify({
            scope,
            targetScopeId: scope === 'GLOBAL' ? null : targetScopeId || null,
            entryType,
            phoneOrDdi: phoneOrDdi.trim(),
            reason: reason.trim() || undefined,
          }),
        });
        onFeedback({ type: 'ok', text: 'Regra adicionada e aplicada com sucesso.' });
      }
      setPhoneOrDdi('');
      setReason('');
      await Promise.all([loadLists(), onStatsRefresh()]);
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao salvar regra local.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteLocal = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/blacklist/${id}`, { method: 'DELETE' });
      setConfirmDeleteLocalId(null);
      onFeedback({ type: 'ok', text: 'Regra removida da lista local.' });
      await Promise.all([loadLists(), onStatsRefresh()]);
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao remover regra.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveUniversal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!univPattern.trim()) return;
    setBusy(true);
    try {
      await apiFetch('/api/moderation/universal-list', {
        method: 'POST',
        body: JSON.stringify({
          listType: univListType,
          matchType: univMatchType,
          patternValue: univPattern.trim(),
          severity: univSeverity,
          reason: univReason.trim() || undefined,
        }),
      });
      setUnivPattern('');
      setUnivReason('');
      onFeedback({ type: 'ok', text: `Regra adicionada à Rede Universal (${univListType} / ${univMatchType}).` });
      await Promise.all([loadLists(), onStatsRefresh()]);
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao adicionar regra universal.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteUniversal = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/moderation/universal-list/${id}`, { method: 'DELETE' });
      setConfirmDeleteUnivId(null);
      onFeedback({ type: 'ok', text: 'Regra universal removida.' });
      await Promise.all([loadLists(), onStatsRefresh()]);
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao remover regra universal.' });
    } finally {
      setBusy(false);
    }
  };

  const activeCategoryMeta =
    LOCAL_ENTRY_CATEGORIES.find((c) => c.type === entryType) || LOCAL_ENTRY_CATEGORIES[1];

  const filteredLocal = entries.filter((item) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      String(item.phoneOrDdi || '').toLowerCase().includes(q) ||
      String(item.reason || '').toLowerCase().includes(q) ||
      String(item.entryType || '').toLowerCase().includes(q)
    );
  });

  const filteredUniversal = universalEntries.filter((u) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      String(u.pattern_value || '').toLowerCase().includes(q) ||
      String(u.reason || '').toLowerCase().includes(q) ||
      String(u.match_type || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)]">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={scopeTab === 'local' ? 'primary' : 'secondary'}
            onPress={() => setScopeTab('local')}
          >
            <AnimatedIconsax name="shieldSecurity" size={14} />
            <span>Escopo Local / Workspace ({entries.length})</span>
          </Button>
          <Button
            size="sm"
            variant={scopeTab === 'universal' ? 'primary' : 'secondary'}
            onPress={() => setScopeTab('universal')}
          >
            <AnimatedIconsax name="global" size={14} />
            <span>Rede Universal Compartilhada ({universalEntries.length})</span>
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar DDD, DDI, número ou motivo..."
            className="nwa-input min-w-[220px]"
          />
          <RippleButton
            type="button"
            variant="secondary"
            onClick={() => downloadAuthenticatedFile('/api/blacklist/export.csv', 'nexuswa_blacklist_whitelist.csv')}
          >
            <AnimatedIconsax name="download" size={14} />
            <span>Exportar CSV</span>
          </RippleButton>
        </div>
      </div>

      {scopeTab === 'local' ? (
        <div className="space-y-4">
          <HeroSurfaceCard
            title={editingId ? 'Editar Regra Local' : 'Nova Regra Local (VIP, Número, DDD Brasil ou DDI País)'}
            description="Ordem rígida de validação (0 tokens): 1) Whitelist VIP sempre libera > 2) Número/LID bloqueado > 3) DDD Brasil (2 dígitos) > 4) DDI País > 5) Base Universal."
            icon="shieldCross"
          >
            <form onSubmit={handleSaveLocal} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                {LOCAL_ENTRY_CATEGORIES.map((cat) => (
                  <button
                    key={cat.type}
                    type="button"
                    onClick={() => setEntryType(cat.type)}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      entryType === cat.type
                        ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--foreground)] font-bold'
                        : 'bg-[var(--surface-secondary)]/60 border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    <div>{cat.label}</div>
                    <div className="text-[10px] font-normal opacity-80 mt-0.5">{cat.hint}</div>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <select
                  value={scope}
                  onChange={(e) => {
                    setScope(e.target.value as any);
                    setTargetScopeId('');
                  }}
                  className="nwa-input nwa-select"
                >
                  <option value="GLOBAL">Workspace Inteiro (Global)</option>
                  <option value="COMMUNITY">Somente 1 Comunidade</option>
                  <option value="GROUP">Somente 1 Grupo</option>
                </select>

                {scope === 'COMMUNITY' && (
                  <select
                    value={targetScopeId}
                    onChange={(e) => setTargetScopeId(e.target.value)}
                    className="nwa-input nwa-select"
                  >
                    <option value="">Escolha a comunidade...</option>
                    {communities.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}

                {scope === 'GROUP' && (
                  <select
                    value={targetScopeId}
                    onChange={(e) => setTargetScopeId(e.target.value)}
                    className="nwa-input nwa-select"
                  >
                    <option value="">Escolha o grupo...</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.groupJid}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                )}

                <input
                  type="text"
                  value={phoneOrDdi}
                  onChange={(e) => setPhoneOrDdi(e.target.value)}
                  placeholder={activeCategoryMeta.placeholder}
                  className="nwa-input font-mono"
                />

                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Motivo (ex: Spam recorrente, VIP convidado...)"
                  className={`nwa-input ${scope === 'GLOBAL' ? 'sm:col-span-2' : ''}`}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <RippleButton type="submit" disabled={busy || !phoneOrDdi.trim()}>
                  <AnimatedIconsax name={editingId ? 'tickCircle' : 'add'} size={15} />
                  <span>{editingId ? 'Salvar Alteração' : `Adicionar em ${activeCategoryMeta.label}`}</span>
                </RippleButton>
                {editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setPhoneOrDdi('');
                      setReason('');
                    }}
                    className="text-xs text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                  >
                    Cancelar Edição
                  </button>
                )}
              </div>
            </form>
          </HeroSurfaceCard>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {LOCAL_ENTRY_CATEGORIES.map((cat) => {
              const items = filteredLocal.filter((e) => e.entryType === cat.type);
              return (
                <HeroSurfaceCard
                  key={cat.type}
                  title={`${cat.label} (${items.length})`}
                  description={cat.hint}
                  icon={cat.type === 'WHITELIST_EXCEPTION' ? 'tickCircle' : 'shieldCross'}
                >
                  {items.length === 0 ? (
                    <div className="text-xs text-[var(--muted)] py-4 text-center">
                      Nenhum registro nesta categoria.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1 text-xs">
                      {items.map((item) => (
                        <div
                          key={item.id}
                          className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Chip size="sm" variant="soft" color={cat.badgeColor}>
                                {item.entryType === 'DDD_BLOCK'
                                  ? `DDD ${item.dddCode || item.phoneOrDdi}`
                                  : item.entryType === 'DDI_BLOCK'
                                  ? `DDI +${item.phoneOrDdi}`
                                  : item.phoneOrDdi}
                              </Chip>
                              <Chip size="sm" variant="soft" color="default">
                                {item.scope}
                              </Chip>
                            </div>
                            {item.reason && (
                              <div className="text-[11px] text-[var(--muted)] truncate">{item.reason}</div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(item.id);
                                setEntryType(item.entryType);
                                setScope(item.scope);
                                setTargetScopeId(item.targetScopeId || '');
                                setPhoneOrDdi(item.phoneOrDdi);
                                setReason(item.reason || '');
                              }}
                              className="px-2 py-1 rounded-lg border border-[var(--border)] text-[11px] text-[var(--foreground)] cursor-pointer"
                            >
                              Editar
                            </button>

                            {confirmDeleteLocalId !== item.id ? (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteLocalId(item.id)}
                                className="px-2 py-1 rounded-lg border border-rose-500/30 text-[11px] text-rose-400 cursor-pointer"
                              >
                                Excluir
                              </button>
                            ) : (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleDeleteLocal(item.id)}
                                  className="px-2 py-1 rounded bg-rose-500 text-white text-[10px] font-bold cursor-pointer"
                                >
                                  Confirmar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteLocalId(null)}
                                  className="text-[10px] text-[var(--muted)] cursor-pointer"
                                >
                                  Não
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </HeroSurfaceCard>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <HeroSurfaceCard
            title="Adicionar Regra na Rede Universal (Anti-Golpe Compartilhado)"
            description="Números, DDDs, DDIs, domínios ou palavras-chave da Rede Universal valem em 0ms antes de qualquer custo com IA. Whitelist sempre prevalece sobre Blacklist."
            icon="global"
          >
            <form onSubmit={handleSaveUniversal} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs">
              <select
                value={univListType}
                onChange={(e) => setUnivListType(e.target.value as any)}
                className="nwa-input nwa-select"
              >
                <option value="BLACKLIST">BLACKLIST Universal</option>
                <option value="WHITELIST">WHITELIST Universal</option>
              </select>

              <select
                value={univMatchType}
                onChange={(e) => setUnivMatchType(e.target.value as any)}
                className="nwa-input nwa-select"
              >
                <option value="PHONE">Telefone Completo</option>
                <option value="DDD">DDD Brasil (2 dígitos)</option>
                <option value="DDI">DDI Internacional (+País)</option>
                <option value="DOMAIN">Domínio Suspeito</option>
                <option value="KEYWORD">Palavra / Frase Exata</option>
                <option value="REGEX">Regex / Padrão</option>
              </select>

              <input
                type="text"
                value={univPattern}
                onChange={(e) => setUnivPattern(e.target.value)}
                placeholder={
                  univMatchType === 'DDD'
                    ? 'Ex: 11'
                    : univMatchType === 'DDI'
                    ? 'Ex: 91'
                    : univMatchType === 'DOMAIN'
                    ? 'Ex: bit.ly ou pix-falso.com'
                    : 'Padrão a monitorar...'
                }
                className="nwa-input font-mono"
              />

              <select
                value={univSeverity}
                onChange={(e) => setUnivSeverity(e.target.value as any)}
                className="nwa-input nwa-select"
              >
                <option value="high">Severidade Alta</option>
                <option value="medium">Severidade Média</option>
                <option value="low">Severidade Baixa</option>
              </select>

              <RippleButton type="submit" disabled={busy || !univPattern.trim()}>
                <AnimatedIconsax name="add" size={14} />
                <span>Adicionar Universal</span>
              </RippleButton>

              <input
                type="text"
                value={univReason}
                onChange={(e) => setUnivReason(e.target.value)}
                placeholder="Descrição / Justificativa desta regra universal (opcional)..."
                className="nwa-input sm:col-span-5"
              />
            </form>
          </HeroSurfaceCard>

          <HeroSurfaceCard
            title={`Regras Universais Catalogadas (${filteredUniversal.length})`}
            description="Compartilhadas com proteção determinística imediata."
            icon="shieldTick"
          >
            {filteredUniversal.length === 0 ? (
              <div className="text-xs text-[var(--muted)] py-6 text-center">
                Nenhuma regra universal cadastrada para este filtro.
              </div>
            ) : (
              <div className="space-y-2 max-h-[460px] overflow-y-auto text-xs">
                {filteredUniversal.map((u) => (
                  <div
                    key={u.id}
                    className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Chip
                          size="sm"
                          variant="soft"
                          color={u.list_type === 'WHITELIST' ? 'success' : 'danger'}
                        >
                          {u.list_type}
                        </Chip>
                        <Chip size="sm" variant="soft" color="default">
                          {u.match_type}
                        </Chip>
                        <span className="font-mono font-bold text-[var(--foreground)]">
                          {u.pattern_value}
                        </span>
                        <span className="text-[10px] text-emerald-400">({u.hit_count} hits)</span>
                      </div>
                      {u.reason && <div className="text-[11px] text-[var(--muted)]">{u.reason}</div>}
                    </div>

                    {confirmDeleteUnivId !== u.id ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteUnivId(u.id)}
                        className="px-2.5 py-1 rounded-lg border border-rose-500/30 text-[11px] text-rose-400 cursor-pointer"
                      >
                        Remover
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteUniversal(u.id)}
                          className="px-2.5 py-1 rounded bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteUnivId(null)}
                          className="text-[11px] text-[var(--muted)] cursor-pointer"
                        >
                          Não
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </HeroSurfaceCard>
        </div>
      )}
    </div>
  );
}
