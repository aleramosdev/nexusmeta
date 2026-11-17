import { useEffect, useMemo, useState } from 'react';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedSheet, AnimatedSwitch } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { NIGHT_TIMEZONE_OPTIONS } from '@/constants/timezones';
import type {
  Community,
  PostAiMode,
  PostChipStrategy,
  PostList,
  PostListStatus,
  PostMentionMode,
  PostRotationMode,
  PostScheduleMode,
  PostTargetScope,
  PostTone,
  WhatsAppGroup,
  WhatsAppInstance,
} from '@/types';

const WEEKDAY_LABELS = [
  { id: 0, label: 'Dom' },
  { id: 1, label: 'Seg' },
  { id: 2, label: 'Ter' },
  { id: 3, label: 'Qua' },
  { id: 4, label: 'Qui' },
  { id: 5, label: 'Sex' },
  { id: 6, label: 'Sáb' },
];

export function PostListSettingsModal({
  open,
  onClose,
  editingList,
  groups,
  communities,
  instances,
  saving,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  editingList: PostList | null;
  groups: WhatsAppGroup[];
  communities: Community[];
  instances: WhatsAppInstance[];
  saving: boolean;
  onSave: (payload: Record<string, any>) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('ofertas');
  const [status, setStatus] = useState<PostListStatus>('active');

  const [targetScope, setTargetScope] = useState<PostTargetScope>('selected_groups');
  const [targetCommunityId, setTargetCommunityId] = useState<string>('');
  const [targetGroupJids, setTargetGroupJids] = useState<string[]>([]);
  const [groupSearch, setGroupSearch] = useState('');

  const [rotationMode, setRotationMode] = useState<PostRotationMode>('sequential');
  const [loopEnabled, setLoopEnabled] = useState(true);
  const [itemsPerRun, setItemsPerRun] = useState(1);

  const [scheduleMode, setScheduleMode] = useState<PostScheduleMode>('fixed_times');
  const [scheduleTimes, setScheduleTimes] = useState<string[]>(['09:00', '15:00']);
  const [newTimeInput, setNewTimeInput] = useState('12:00');
  const [intervalMinutes, setIntervalMinutes] = useState(180);
  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [timezone, setTimezone] = useState('America/Sao_Paulo');
  const [activeWindowStart, setActiveWindowStart] = useState('08:00');
  const [activeWindowEnd, setActiveWindowEnd] = useState('22:00');

  const [chipStrategy, setChipStrategy] = useState<PostChipStrategy>('tenant_circulation');
  const [pinnedInstanceId, setPinnedInstanceId] = useState('');
  const [delayMin, setDelayMin] = useState(8);
  const [delayMax, setDelayMax] = useState(24);
  const [simulateTyping, setSimulateTyping] = useState(true);
  const [cleanupPreviousPost, setCleanupPreviousPost] = useState(false);
  const [pinMessage, setPinMessage] = useState(false);
  const [pinDurationHours, setPinDurationHours] = useState(24);
  const [mentionMode, setMentionMode] = useState<PostMentionMode>('none');
  const [autoDeleteAfterMinutes, setAutoDeleteAfterMinutes] = useState(0);

  const [defaultAiMode, setDefaultAiMode] = useState<PostAiMode>('none');
  const [aiTone, setAiTone] = useState<PostTone>('vendas');
  const [aiPerGroupVariation, setAiPerGroupVariation] = useState(false);
  const [aiCustomBriefing, setAiCustomBriefing] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    if (editingList) {
      setName(editingList.name);
      setDescription(editingList.description || '');
      setCategory(editingList.category || 'ofertas');
      setStatus(editingList.status);
      setTargetScope(editingList.targetScope);
      setTargetCommunityId(editingList.targetCommunityId || '');
      setTargetGroupJids(editingList.targetGroupJids || []);
      setRotationMode(editingList.rotationMode);
      setLoopEnabled(editingList.loopEnabled);
      setItemsPerRun(editingList.itemsPerRun || 1);
      setScheduleMode(editingList.scheduleMode);
      setScheduleTimes(editingList.scheduleTimes?.length ? editingList.scheduleTimes : ['09:00']);
      setIntervalMinutes(editingList.intervalMinutes || 180);
      setWeekdays(editingList.weekdays?.length ? editingList.weekdays : [0, 1, 2, 3, 4, 5, 6]);
      setTimezone(editingList.timezone || 'America/Sao_Paulo');
      setActiveWindowStart(editingList.activeWindowStart || '08:00');
      setActiveWindowEnd(editingList.activeWindowEnd || '22:00');
      setChipStrategy(editingList.chipStrategy || 'tenant_circulation');
      setPinnedInstanceId(editingList.pinnedInstanceId || '');
      setDelayMin(editingList.interGroupDelayMinSec ?? 8);
      setDelayMax(editingList.interGroupDelayMaxSec ?? 24);
      setSimulateTyping(editingList.simulateTyping);
      setCleanupPreviousPost(editingList.cleanupPreviousPost);
      setPinMessage(editingList.pinMessage);
      setPinDurationHours(editingList.pinDurationHours || 24);
      setMentionMode(editingList.mentionMode || 'none');
      setAutoDeleteAfterMinutes(editingList.autoDeleteAfterMinutes || 0);
      setDefaultAiMode(editingList.defaultAiMode || 'none');
      setAiTone(editingList.aiTone || 'vendas');
      setAiPerGroupVariation(editingList.aiPerGroupVariation);
      setAiCustomBriefing(editingList.aiCustomBriefing || '');
    } else {
      setName('');
      setDescription('');
      setCategory('ofertas');
      setStatus('active');
      setTargetScope('selected_groups');
      setTargetCommunityId(communities[0]?.id || '');
      setTargetGroupJids([]);
      setRotationMode('sequential');
      setLoopEnabled(true);
      setItemsPerRun(1);
      setScheduleMode('fixed_times');
      setScheduleTimes(['09:00', '15:00', '20:00']);
      setIntervalMinutes(180);
      setWeekdays([0, 1, 2, 3, 4, 5, 6]);
      setTimezone('America/Sao_Paulo');
      setActiveWindowStart('08:00');
      setActiveWindowEnd('22:00');
      setChipStrategy('tenant_circulation');
      setPinnedInstanceId('');
      setDelayMin(8);
      setDelayMax(24);
      setSimulateTyping(true);
      setCleanupPreviousPost(false);
      setPinMessage(false);
      setPinDurationHours(24);
      setMentionMode('none');
      setAutoDeleteAfterMinutes(0);
      setDefaultAiMode('none');
      setAiTone('vendas');
      setAiPerGroupVariation(false);
      setAiCustomBriefing('');
    }
  }, [open, editingList, communities]);

  const filteredGroups = useMemo(() => {
    const q = groupSearch.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        (g.communityName || '').toLowerCase().includes(q) ||
        g.groupJid.toLowerCase().includes(q)
    );
  }, [groups, groupSearch]);

  const toggleGroupJid = (jid: string) => {
    setTargetGroupJids((prev) => (prev.includes(jid) ? prev.filter((x) => x !== jid) : [...prev, jid]));
  };

  const toggleWeekday = (d: number) => {
    setWeekdays((prev) =>
      prev.includes(d) ? (prev.length > 1 ? prev.filter((x) => x !== d) : prev) : [...prev, d].sort()
    );
  };

  const addScheduleTime = () => {
    if (!/^\d{2}:\d{2}$/.test(newTimeInput)) return;
    setScheduleTimes((prev) => (prev.includes(newTimeInput) ? prev : [...prev, newTimeInput].sort()));
  };

  const handleSubmit = async () => {
    if (!name.trim()) {
      setFormError('Dê um nome para a lista de postagens.');
      return;
    }
    if (targetScope === 'selected_groups' && targetGroupJids.length === 0) {
      setFormError('Selecione ao menos 1 grupo de destino (ou escolha Comunidade / Todos os Grupos).');
      return;
    }
    if (targetScope === 'community' && !targetCommunityId) {
      setFormError('Escolha qual Comunidade receberá as postagens.');
      return;
    }
    setFormError(null);
    await onSave({
      name: name.trim(),
      description: description.trim() || null,
      category,
      status,
      targetScope,
      targetCommunityId: targetScope === 'community' ? targetCommunityId : null,
      targetGroupJids,
      rotationMode,
      loopEnabled,
      itemsPerRun,
      scheduleMode,
      scheduleTimes,
      intervalMinutes,
      weekdays,
      timezone,
      activeWindowStart,
      activeWindowEnd,
      chipStrategy,
      pinnedInstanceId: chipStrategy === 'pinned_instance' ? pinnedInstanceId || null : null,
      interGroupDelayMinSec: delayMin,
      interGroupDelayMaxSec: Math.max(delayMin, delayMax),
      simulateTyping,
      cleanupPreviousPost,
      pinMessage,
      pinDurationHours,
      mentionMode,
      autoDeleteAfterMinutes,
      defaultAiMode,
      aiTone,
      aiPerGroupVariation,
      aiCustomBriefing: aiCustomBriefing.trim() || null,
    });
  };

  return (
    <AnimatedSheet
      open={open}
      onClose={onClose}
      size="2xl"
      icon="send"
      title={editingList ? `Configurar Lista: ${editingList.name}` : 'Nova Lista de Postagem Automática'}
      subtitle="Defina os grupos de destino, programação da fila/playlist, estratégia Multi-Chip anti-ban e como a IA deve atuar."
      footer={
        <div className="flex items-center justify-between gap-3 w-full">
          <div className="text-xs text-rose-400 font-medium">{formError || ''}</div>
          <div className="flex items-center gap-2">
            <RippleButton variant="secondary" onClick={onClose}>
              Cancelar
            </RippleButton>
            <RippleButton variant="primary" disabled={saving} onClick={handleSubmit}>
              <AnimatedIconsax name="tickCircle" size={16} />
              <span>{saving ? 'Salvando...' : editingList ? 'Salvar Lista' : 'Criar Lista de Postagens'}</span>
            </RippleButton>
          </div>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Identificação */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">Nome da Lista / Campanha *</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Ofertas Diárias VIP · Lista Manhã/Noite"
              className="nwa-input"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">Categoria</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="nwa-input nwa-select">
              <option value="ofertas">Ofertas & Vendas</option>
              <option value="conteudo">Conteúdo & Valor</option>
              <option value="avisos">Avisos & Regras</option>
              <option value="engajamento">Engajamento & Enquetes</option>
              <option value="geral">Geral</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">Status Inicial</label>
            <select value={status} onChange={(e) => setStatus(e.target.value as PostListStatus)} className="nwa-input nwa-select">
              <option value="active">Ativa (Postando)</option>
              <option value="paused">Pausada</option>
              <option value="draft">Rascunho</option>
            </select>
          </div>
        </div>

        {/* Destinos */}
        <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-[var(--foreground)]">1. Grupos de Destino</h3>
              <p className="text-[11px] text-[var(--muted)]">Escolha grupos individuais, uma Comunidade ou todos os grupos ativos.</p>
            </div>
            <div className="flex gap-1.5">
              {[
                { id: 'selected_groups', label: 'Selecionar Grupos' },
                { id: 'community', label: 'Comunidade Inteira' },
                { id: 'all_bot_groups', label: 'Todos os Grupos Ativos' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTargetScope(opt.id as PostTargetScope)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                    targetScope === opt.id
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                      : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {targetScope === 'community' && (
            <select
              value={targetCommunityId}
              onChange={(e) => setTargetCommunityId(e.target.value)}
              className="nwa-input nwa-select"
            >
              <option value="">Selecione uma Comunidade...</option>
              {communities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.groupsCount} grupos)
                </option>
              ))}
            </select>
          )}

          {targetScope === 'selected_groups' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  value={groupSearch}
                  onChange={(e) => setGroupSearch(e.target.value)}
                  placeholder="Buscar grupo ou comunidade..."
                  className="nwa-input max-w-xs"
                />
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="font-semibold text-[var(--accent)]">{targetGroupJids.length} grupo(s) selecionado(s)</span>
                  <button
                    type="button"
                    onClick={() => setTargetGroupJids(groups.map((g) => g.groupJid))}
                    className="text-sky-400 hover:underline cursor-pointer"
                  >
                    Marcar todos
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetGroupJids([])}
                    className="text-[var(--muted)] hover:underline cursor-pointer"
                  >
                    Limpar
                  </button>
                </div>
              </div>
              <div className="max-h-48 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
                {filteredGroups.map((g) => {
                  const checked = targetGroupJids.includes(g.groupJid);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => toggleGroupJid(g.groupJid)}
                      className={`p-2 rounded-lg border text-left flex items-center justify-between gap-2 cursor-pointer transition ${
                        checked
                          ? 'bg-[var(--accent)]/12 border-[var(--accent)]/45 text-[var(--foreground)]'
                          : 'bg-[var(--surface)] border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{g.name}</div>
                        <div className="text-[10px] opacity-80 truncate">
                          {g.communityName || 'Avulso'} · {g.participantsCount} membros
                        </div>
                      </div>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                          checked ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'bg-[var(--surface-secondary)]'
                        }`}
                      >
                        {checked ? '✓ Alvo' : '+'}
                      </span>
                    </button>
                  );
                })}
                {filteredGroups.length === 0 && (
                  <div className="col-span-2 text-xs text-[var(--muted)] py-4 text-center">
                    Nenhum grupo sincronizado encontrado.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Playlist & Programação */}
        <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] space-y-4">
          <h3 className="text-xs font-bold text-[var(--foreground)]">2. Dinâmica da Playlist & Agenda</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">Ordem de Disparo da Lista</label>
              <select
                value={rotationMode}
                onChange={(e) => setRotationMode(e.target.value as PostRotationMode)}
                className="nwa-input nwa-select"
              >
                <option value="sequential">Sequencial (Item 1 → 2 → 3...)</option>
                <option value="random_shuffle">Aleatório (Sortear item da lista)</option>
                <option value="single_pass">Ciclo Único (Encerrar ao concluir)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">Modo de Agendamento</label>
              <select
                value={scheduleMode}
                onChange={(e) => setScheduleMode(e.target.value as PostScheduleMode)}
                className="nwa-input nwa-select"
              >
                <option value="fixed_times">Horários Fixos no Dia</option>
                <option value="interval">A cada X Minutos / Horas</option>
                <option value="manual_only">Somente Disparo Manual</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">Fuso Horário</label>
              <select value={timezone} onChange={(e) => setTimezone(e.target.value)} className="nwa-input nwa-select">
                {NIGHT_TIMEZONE_OPTIONS.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {scheduleMode === 'fixed_times' && (
            <div className="space-y-2">
              <label className="block text-[11px] font-semibold text-[var(--muted)]">Horários diários de publicação</label>
              <div className="flex flex-wrap items-center gap-2">
                {scheduleTimes.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent)]/15 border border-[var(--accent)]/35 text-xs font-mono font-bold text-[var(--accent)]"
                  >
                    {t}
                    <button
                      type="button"
                      onClick={() => setScheduleTimes((prev) => (prev.length > 1 ? prev.filter((x) => x !== t) : prev))}
                      className="hover:text-rose-400 cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                ))}
                <input
                  type="time"
                  value={newTimeInput}
                  onChange={(e) => setNewTimeInput(e.target.value)}
                  className="nwa-input w-28"
                />
                <RippleButton size="sm" variant="secondary" onClick={addScheduleTime}>
                  + Horário
                </RippleButton>
              </div>
            </div>
          )}

          {scheduleMode === 'interval' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">Repetir a cada (minutos)</label>
                <input
                  type="number"
                  min={5}
                  max={10080}
                  value={intervalMinutes}
                  onChange={(e) => setIntervalMinutes(Number(e.target.value || 180))}
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">Janela Ativa — Início</label>
                <input
                  type="time"
                  value={activeWindowStart}
                  onChange={(e) => setActiveWindowStart(e.target.value)}
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">Janela Ativa — Fim</label>
                <input
                  type="time"
                  value={activeWindowEnd}
                  onChange={(e) => setActiveWindowEnd(e.target.value)}
                  className="nwa-input"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_LABELS.map((d) => {
                const on = weekdays.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => toggleWeekday(d.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                      on
                        ? 'bg-[var(--accent)]/15 text-[var(--accent)] border-[var(--accent)]/40'
                        : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)]'
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
            <AnimatedSwitch
              checked={loopEnabled}
              onCheckedChange={setLoopEnabled}
              label="Repetir Playlist em Loop Contínuo"
            />
          </div>
        </div>

        {/* Multi-Chip & Anti-Ban + IA Default */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] space-y-3">
            <h3 className="text-xs font-bold text-[var(--foreground)]">3. Multi-Chip & Proteção Anti-Ban</h3>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">Seleção de Chip WhatsApp</label>
              <select
                value={chipStrategy}
                onChange={(e) => setChipStrategy(e.target.value as PostChipStrategy)}
                className="nwa-input nwa-select"
              >
                <option value="tenant_circulation">Circulação Multi-Chip Dinâmica (Recomendado)</option>
                <option value="round_robin_list">Revezamento Fixo por Grupo na Lista</option>
                <option value="pinned_instance">Fixar em um Chip Específico</option>
              </select>
            </div>
            {chipStrategy === 'pinned_instance' && (
              <select
                value={pinnedInstanceId}
                onChange={(e) => setPinnedInstanceId(e.target.value)}
                className="nwa-input nwa-select"
              >
                <option value="">Selecione o chip...</option>
                {instances.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.name} ({inst.status})
                  </option>
                ))}
              </select>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">Pausa mín. entre grupos (s)</label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={delayMin}
                  onChange={(e) => setDelayMin(Number(e.target.value || 8))}
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">Pausa máx. entre grupos (s)</label>
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={delayMax}
                  onChange={(e) => setDelayMax(Number(e.target.value || 24))}
                  className="nwa-input"
                />
              </div>
            </div>
            <div className="space-y-2 pt-1">
              <AnimatedSwitch checked={simulateTyping} onCheckedChange={setSimulateTyping} label="Simular digitação humana antes de postar" />
              <AnimatedSwitch
                checked={cleanupPreviousPost}
                onCheckedChange={setCleanupPreviousPost}
                label="Auto-limpeza: apagar post anterior da lista antes de enviar o novo"
              />
              <AnimatedSwitch checked={pinMessage} onCheckedChange={setPinMessage} label="Tentar fixar postagem no grupo (quando chip for Admin)" />
              {pinMessage && (
                <select
                  value={pinDurationHours}
                  onChange={(e) => setPinDurationHours(Number(e.target.value || 24))}
                  className="nwa-input nwa-select"
                >
                  <option value={24}>Fixar por 24 horas</option>
                  <option value={168}>Fixar por 7 dias</option>
                  <option value={720}>Fixar por 30 dias</option>
                </select>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="block text-[10px] font-semibold text-[var(--muted)] mb-1">Notificação / Menções</label>
                  <select
                    value={mentionMode}
                    onChange={(e) => setMentionMode(e.target.value as PostMentionMode)}
                    className="nwa-input nwa-select"
                  >
                    <option value="none">Sem menções</option>
                    <option value="admins">Mencionar apenas Admins</option>
                    <option value="all_silent">Menção Silenciosa Todos (@ghost)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-[var(--muted)] mb-1">Auto-expirar (apagar após min)</label>
                  <input
                    type="number"
                    min={0}
                    max={10080}
                    value={autoDeleteAfterMinutes}
                    onChange={(e) => setAutoDeleteAfterMinutes(Number(e.target.value || 0))}
                    placeholder="0 = não expirar"
                    className="nwa-input"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] space-y-3">
            <h3 className="text-xs font-bold text-[var(--foreground)]">4. Política Padrão da IA nesta Lista</h3>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">Como a IA atua nas postagens?</label>
              <select
                value={defaultAiMode}
                onChange={(e) => setDefaultAiMode(e.target.value as PostAiMode)}
                className="nwa-input nwa-select"
              >
                <option value="none">Envio Puro (Zero alteração — manda só o texto/imagem/link exato)</option>
                <option value="audit_only">Auditoria IA (Só analisa e pontua sem alterar seu post)</option>
                <option value="copilot_rewrite">Copiloto IA (Pode criar e variar texto mantendo links intactos)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">Tom padrão</label>
              <select value={aiTone} onChange={(e) => setAiTone(e.target.value as PostTone)} className="nwa-input nwa-select">
                <option value="vendas">Vendas & Conversão</option>
                <option value="urgencia">Oferta Relâmpago & Urgência</option>
                <option value="informativo">Informativo & Claro</option>
                <option value="animador">Animador & Engajado</option>
                <option value="executivo">Sério & Executivo</option>
                <option value="educativo">Educativo & Valor</option>
                <option value="descontraido">Descontraído & Natural</option>
              </select>
            </div>
            <AnimatedSwitch
              checked={aiPerGroupVariation}
              onCheckedChange={setAiPerGroupVariation}
              label="Variar abertura/chamada entre grupos (anti-spam)"
              description="Quando Copiloto IA estiver ativo, cria micro-variações preservando 100% os links."
            />
            <div>
              <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">Diretriz fixa da campanha (opcional)</label>
              <textarea
                rows={2}
                value={aiCustomBriefing}
                onChange={(e) => setAiCustomBriefing(e.target.value)}
                placeholder="Ex: Público de dropshipping; evite gírias excessivas e destaque garantia de 7 dias."
                className="nwa-input"
              />
            </div>
          </div>
        </div>
      </div>
    </AnimatedSheet>
  );
}
