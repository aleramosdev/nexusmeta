import { useMemo, useState } from 'react';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import type { Community, WhatsAppGroup } from '@/types';

export type CopySectionId = 'ops' | 'intro' | 'night' | 'shield' | 'ai' | 'templates' | 'modules';

const COPY_SECTIONS: Array<{ id: CopySectionId; label: string }> = [
  { id: 'ops', label: 'Operação & Links' },
  { id: 'intro', label: 'Apresentação' },
  { id: 'night', label: 'Modo Noturno' },
  { id: 'shield', label: 'Blindagem Total' },
  { id: 'ai', label: 'IA & Mídia' },
  { id: 'templates', label: 'Templates' },
  { id: 'modules', label: 'X9, Gold & Jogos' },
];

const ALL_SECTION_IDS: CopySectionId[] = COPY_SECTIONS.map((s) => s.id);

interface GroupCopyPanelProps {
  kind: 'group';
  activeItem: WhatsAppGroup;
  allItems: WhatsAppGroup[];
  onSaved: () => Promise<void> | void;
  onFeedback: (fb: { type: 'ok' | 'err'; text: string }) => void;
  onClose: () => void;
}

interface CommunityCopyPanelProps {
  kind: 'community';
  activeItem: Community;
  allItems: Community[];
  onSaved: () => Promise<void> | void;
  onFeedback: (fb: { type: 'ok' | 'err'; text: string }) => void;
  onClose: () => void;
}

type ConfigCopyPanelProps = GroupCopyPanelProps | CommunityCopyPanelProps;

export function ConfigCopyPanel(props: ConfigCopyPanelProps) {
  const { kind, activeItem, allItems, onSaved, onFeedback, onClose } = props;

  const otherItems = useMemo(
    () => allItems.filter((item) => item.id !== activeItem.id),
    [allItems, activeItem.id]
  );

  const [direction, setDirection] = useState<'import' | 'replicate'>('import');
  const [sourceId, setSourceId] = useState<string>(() => otherItems[0]?.id || '');
  const [targetIds, setTargetIds] = useState<string[]>([]);
  const [targetFilter, setTargetFilter] = useState('');
  const [sections, setSections] = useState<CopySectionId[]>([...ALL_SECTION_IDS]);

  // Opções específicas de grupo / comunidade
  const [copyAdminOverride, setCopyAdminOverride] = useState(true);
  const [copyIdentity, setCopyIdentity] = useState(true);
  const [copyGroupsConfig, setCopyGroupsConfig] = useState(true);
  const [onlyAdminGroups, setOnlyAdminGroups] = useState(false);

  const [busy, setBusy] = useState(false);

  const filteredTargets = useMemo(() => {
    const q = targetFilter.trim().toLowerCase();
    if (!q) return otherItems;
    return otherItems.filter((item) => item.name.toLowerCase().includes(q));
  }, [otherItems, targetFilter]);

  const toggleSection = (id: CopySectionId) => {
    setSections((prev) => (prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]));
  };

  const toggleTarget = (id: string) => {
    setTargetIds((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]));
  };

  const selectAllFiltered = () => {
    const ids = filteredTargets.map((t) => t.id);
    setTargetIds((prev) => Array.from(new Set([...prev, ...ids])));
  };

  const selectOnlyAdminGroups = () => {
    if (kind !== 'group') return;
    const ids = (filteredTargets as WhatsAppGroup[])
      .filter((g) => g.botIsAdmin)
      .map((g) => g.id);
    setTargetIds(ids);
  };

  const handleApply = async () => {
    const effectiveSourceId = direction === 'import' ? sourceId : activeItem.id;
    const effectiveTargets = direction === 'import' ? [activeItem.id] : targetIds;

    if (!effectiveSourceId) {
      onFeedback({ type: 'err', text: 'Selecione a origem para copiar as configurações.' });
      return;
    }
    if (effectiveTargets.length === 0) {
      onFeedback({ type: 'err', text: 'Selecione ao menos um destino para aplicar.' });
      return;
    }
    if ((kind === 'group' || copyGroupsConfig) && sections.length === 0) {
      onFeedback({ type: 'err', text: 'Selecione ao menos uma seção de configuração.' });
      return;
    }

    setBusy(true);
    try {
      if (kind === 'group') {
        const res = await apiFetch<{
          updatedCount: number;
          sourceGroupName: string;
        }>('/api/groups/copy-config', {
          method: 'POST',
          body: JSON.stringify({
            sourceGroupId: effectiveSourceId,
            targetGroupIds: effectiveTargets,
            sections,
            copyAdminOverride,
          }),
        });
        await onSaved();
        onFeedback({
          type: 'ok',
          text:
            direction === 'import'
              ? `Configurações de "${res.sourceGroupName}" importadas para "${activeItem.name}" (${sections.length} seção(ões)).`
              : `Configurações de "${res.sourceGroupName}" replicadas para ${res.updatedCount} grupo(s)!`,
        });
      } else {
        const res = await apiFetch<{
          sourceCommunityName: string;
          updatedCommunitiesCount: number;
          updatedGroupsCount: number;
          skippedNoSourceGroups?: boolean;
        }>('/api/groups/communities/copy-config', {
          method: 'POST',
          body: JSON.stringify({
            sourceCommunityId: effectiveSourceId,
            targetCommunityIds: effectiveTargets,
            copyIdentity,
            copyGroupsConfig,
            onlyAdminGroups,
            sections,
          }),
        });
        await onSaved();
        onFeedback({
          type: 'ok',
          text:
            direction === 'import'
              ? `Configurações de "${res.sourceCommunityName}" importadas para "${activeItem.name}" (${res.updatedGroupsCount} grupo(s) atualizado(s)).`
              : `Configurações de "${res.sourceCommunityName}" aplicadas em ${res.updatedCommunitiesCount} comunidade(s) (${res.updatedGroupsCount} grupo(s)).`,
        });
      }
      onClose();
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao copiar configurações.' });
    } finally {
      setBusy(false);
    }
  };

  if (otherItems.length === 0) {
    return (
      <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] text-xs text-[var(--muted)] flex items-center justify-between gap-2">
        <span>
          {kind === 'group'
            ? 'Você precisa de pelo menos 2 grupos sincronizados para copiar configurações entre eles.'
            : 'Você precisa de pelo menos 2 comunidades para copiar configurações entre elas.'}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="px-2.5 py-1 rounded-lg border border-[var(--border)] text-[11px] hover:bg-[var(--surface)] cursor-pointer"
        >
          Fechar
        </button>
      </div>
    );
  }

  return (
    <div className="p-3.5 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/5 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AnimatedIconsax name="copy" size={16} className="text-[var(--accent)]" />
          <span className="font-bold text-[var(--foreground)]">
            {kind === 'group'
              ? 'Copiar Configurações entre Grupos'
              : 'Copiar Configurações entre Comunidades'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDirection('import')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition ${
              direction === 'import'
                ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)]'
            }`}
          >
            {kind === 'group' ? 'Importar para este Grupo' : 'Importar para esta Comunidade'}
          </button>
          <button
            type="button"
            onClick={() => setDirection('replicate')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition ${
              direction === 'replicate'
                ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)]'
            }`}
          >
            Replicar para outros ({targetIds.length})
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-1 rounded-lg text-[11px] text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
            title="Fechar painel de cópia"
          >
            ✕
          </button>
        </div>
      </div>

      {direction === 'import' ? (
        <div className="space-y-1.5">
          <label className="block text-[11px] font-semibold text-[var(--muted)]">
            {kind === 'group'
              ? `Copiar configurações DE qual grupo PARA "${activeItem.name}"?`
              : `Copiar configurações DE qual comunidade PARA "${activeItem.name}"?`}
          </label>
          <select
            value={sourceId}
            onChange={(e) => setSourceId(e.target.value)}
            className="nwa-input text-xs"
          >
            {otherItems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
                {kind === 'group'
                  ? (item as WhatsAppGroup).botIsAdmin
                    ? ' (Admin)'
                    : ' (Usuário)'
                  : ` (${(item as Community).groupsCount || 0} grupos)`}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[var(--muted)]">
              Enviar configurações de <strong className="text-[var(--foreground)]">{activeItem.name}</strong> para:
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={selectAllFiltered}
                className="px-2 py-0.5 rounded-md border border-[var(--border)] bg-[var(--surface)] text-[10px] font-semibold hover:border-[var(--accent)] cursor-pointer"
              >
                Selecionar visíveis
              </button>
              {kind === 'group' && (
                <button
                  type="button"
                  onClick={selectOnlyAdminGroups}
                  className="px-2 py-0.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 text-[10px] font-semibold cursor-pointer"
                >
                  Apenas onde sou Admin
                </button>
              )}
              {targetIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setTargetIds([])}
                  className="px-2 py-0.5 rounded-md border border-[var(--border)] text-[10px] text-[var(--muted)] cursor-pointer"
                >
                  Limpar
                </button>
              )}
            </div>
          </div>

          <input
            type="text"
            value={targetFilter}
            onChange={(e) => setTargetFilter(e.target.value)}
            placeholder={kind === 'group' ? 'Filtrar grupos de destino...' : 'Filtrar comunidades de destino...'}
            className="nwa-input text-xs py-1.5"
          />

          <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
            {filteredTargets.map((item) => {
              const checked = targetIds.includes(item.id);
              return (
                <label
                  key={item.id}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer transition ${
                    checked
                      ? 'bg-[var(--accent)]/15 border-[var(--accent)]/50 text-[var(--foreground)]'
                      : 'bg-[var(--surface)] border-[var(--border)] text-[var(--muted)]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleTarget(item.id)}
                    className="accent-[var(--accent)]"
                  />
                  <span className="truncate flex-1">{item.name}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {kind === 'community' && (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
            <input
              type="checkbox"
              checked={copyIdentity}
              onChange={(e) => setCopyIdentity(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>Copiar Descrição, Grupo Staff &amp; Template Veterano</span>
          </label>
          <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
            <input
              type="checkbox"
              checked={copyGroupsConfig}
              onChange={(e) => setCopyGroupsConfig(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>Copiar Configurações dos Grupos</span>
          </label>
          {copyGroupsConfig && (
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer text-[var(--muted)]">
              <input
                type="checkbox"
                checked={onlyAdminGroups}
                onChange={(e) => setOnlyAdminGroups(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span>Somente grupos onde sou Admin</span>
            </label>
          )}
        </div>
      )}

      {(kind === 'group' || copyGroupsConfig) && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[var(--muted)]">Seções para copiar:</span>
            <button
              type="button"
              onClick={() =>
                setSections((prev) => (prev.length === ALL_SECTION_IDS.length ? [] : [...ALL_SECTION_IDS]))
              }
              className="text-[10px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
            >
              {sections.length === ALL_SECTION_IDS.length ? 'Desmarcar todas' : 'Marcar todas'}
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {COPY_SECTIONS.map((sec) => {
              const active = sections.includes(sec.id);
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => toggleSection(sec.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition ${
                    active
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40'
                      : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)]'
                  }`}
                >
                  {active ? '✓ ' : ''}
                  {sec.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {kind === 'group' && (
        <label className="flex items-center gap-1.5 text-[11px] text-[var(--muted)] cursor-pointer">
          <input
            type="checkbox"
            checked={copyAdminOverride}
            onChange={(e) => setCopyAdminOverride(e.target.checked)}
            className="accent-[var(--accent)]"
          />
          <span>Copiar também o Grupo de Staff Override (se configurado)</span>
        </label>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <RippleButton type="button" variant="secondary" onClick={onClose} disabled={busy}>
          Cancelar
        </RippleButton>
        <RippleButton type="button" onClick={handleApply} disabled={busy}>
          <AnimatedIconsax name="copy" size={14} />
          <span>
            {busy
              ? 'Copiando...'
              : direction === 'import'
                ? 'Importar Configurações Agora'
                : `Aplicar em ${targetIds.length} Destino(s)`}
          </span>
        </RippleButton>
      </div>
    </div>
  );
}
