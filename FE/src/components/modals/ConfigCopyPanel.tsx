import { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import type { Community, SavedGroupPreset, WhatsAppGroup } from '@/types';

export type CopySectionId =
  | 'ops'
  | 'intro'
  | 'night'
  | 'shield'
  | 'ai'
  | 'templates'
  | 'modules'
  | 'miniapp'
  | 'stickers'
  | 'captcha_scam'
  | 'description_rules';

const COPY_SECTIONS: Array<{ id: CopySectionId; label: string }> = [
  { id: 'ops', label: 'Operação, Links & Categoria' },
  { id: 'intro', label: 'Apresentação' },
  { id: 'night', label: 'Modo Noturno' },
  { id: 'shield', label: 'Blindagem Total' },
  { id: 'ai', label: 'IA & Persona Dual' },
  { id: 'templates', label: 'Templates' },
  { id: 'modules', label: 'X9, Gold, Estudos, PDFs & Tópico' },
  { id: 'miniapp', label: 'Mini-App !menu' },
  { id: 'stickers', label: 'Modelos Figurinha' },
  { id: 'captcha_scam', label: 'Captcha & Anti-Scam' },
  { id: 'description_rules', label: 'Descrição & Regras (adaptada)' },
];

const DEFAULT_SECTION_IDS: CopySectionId[] = [
  'ops',
  'intro',
  'night',
  'shield',
  'ai',
  'templates',
  'modules',
  'miniapp',
  'stickers',
  'captcha_scam',
];

interface DiffPreviewTarget {
  targetGroupId: string;
  targetGroupName: string;
  changesCount: number;
  diffs: Array<{
    section: string;
    sectionLabel: string;
    field: string;
    beforePreview: string;
    afterPreview: string;
  }>;
}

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
  const [sections, setSections] = useState<CopySectionId[]>([...DEFAULT_SECTION_IDS]);

  // Opções específicas
  const [copyAdminOverride, setCopyAdminOverride] = useState(true);
  const [copyIdentity, setCopyIdentity] = useState(true);
  const [copyGroupsConfig, setCopyGroupsConfig] = useState(true);
  const [onlyAdminGroups, setOnlyAdminGroups] = useState(false);

  // Preview Diff & Presets Reutilizáveis
  const [diffPreviews, setDiffPreviews] = useState<DiffPreviewTarget[] | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [presets, setPresets] = useState<SavedGroupPreset[]>([]);
  const [presetName, setPresetName] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);

  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (kind === 'group') {
      apiFetch<{ presets: SavedGroupPreset[] }>('/api/groups/presets')
        .then((res) => setPresets(res.presets || []))
        .catch(() => {});
    }
  }, [kind]);

  const filteredTargets = useMemo(() => {
    const q = targetFilter.trim().toLowerCase();
    if (!q) return otherItems;
    return otherItems.filter((item) => item.name.toLowerCase().includes(q));
  }, [otherItems, targetFilter]);

  const toggleSection = (id: CopySectionId) => {
    setDiffPreviews(null);
    setSections((prev) => (prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]));
  };

  const toggleTarget = (id: string) => {
    setDiffPreviews(null);
    setTargetIds((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]));
  };

  const selectAllFiltered = () => {
    const ids = filteredTargets.map((t) => t.id);
    setTargetIds((prev) => Array.from(new Set([...prev, ...ids])));
  };

  const selectOnlyAdminGroups = () => {
    if (kind !== 'group') return;
    const ids = (filteredTargets as WhatsAppGroup[]).filter((g) => g.botIsAdmin).map((g) => g.id);
    setTargetIds(ids);
  };

  const selectOnlyLinksGroups = () => {
    if (kind !== 'group') return;
    const ids = (filteredTargets as WhatsAppGroup[])
      .filter((g) => (g.groupCategory || g.config?.groupCategory) === 'links_promo')
      .map((g) => g.id);
    setTargetIds(ids);
  };

  const handlePreviewDiff = async () => {
    if (kind !== 'group') return;
    const effectiveSourceId = direction === 'import' ? sourceId : activeItem.id;
    const effectiveTargets = direction === 'import' ? [activeItem.id] : targetIds;
    if (!effectiveSourceId || effectiveTargets.length === 0 || sections.length === 0) {
      onFeedback({ type: 'err', text: 'Selecione origem, destino(s) e ao menos uma seção para visualizar o diff.' });
      return;
    }
    setPreviewBusy(true);
    try {
      const res = await apiFetch<{ previews: DiffPreviewTarget[] }>('/api/groups/copy-config/preview', {
        method: 'POST',
        body: JSON.stringify({
          sourceGroupId: effectiveSourceId,
          targetGroupIds: effectiveTargets,
          sections,
        }),
      });
      setDiffPreviews(res.previews || []);
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao gerar preview de diferenças.' });
    } finally {
      setPreviewBusy(false);
    }
  };

  const handleSavePreset = async () => {
    if (kind !== 'group') return;
    const cleanName = presetName.trim();
    if (cleanName.length < 2) {
      onFeedback({ type: 'err', text: 'Informe um nome com ao menos 2 caracteres para o Preset.' });
      return;
    }
    setSavingPreset(true);
    try {
      const res = await apiFetch<{ presets: SavedGroupPreset[] }>('/api/groups/presets', {
        method: 'POST',
        body: JSON.stringify({
          name: cleanName,
          sourceGroupId: activeItem.id,
          sections,
        }),
      });
      setPresets(res.presets || []);
      setPresetName('');
      onFeedback({ type: 'ok', text: `Preset "${cleanName}" salvo! Agora você pode reutilizá-lo em massa.` });
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao salvar preset.' });
    } finally {
      setSavingPreset(false);
    }
  };

  const handleApplyPresetToCurrent = async (preset: SavedGroupPreset) => {
    setBusy(true);
    try {
      await apiFetch('/api/groups/bulk-action', {
        method: 'POST',
        body: JSON.stringify({
          groupIds: [activeItem.id],
          action: 'apply_preset',
          presetId: preset.id,
        }),
      });
      await onSaved();
      onFeedback({ type: 'ok', text: `Preset "${preset.name}" aplicado em "${activeItem.name}"!` });
      onClose();
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao aplicar preset.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePreset = async (presetId: string) => {
    try {
      const res = await apiFetch<{ presets: SavedGroupPreset[] }>(`/api/groups/presets/${presetId}`, {
        method: 'DELETE',
      });
      setPresets(res.presets || []);
    } catch {}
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
        const res = await apiFetch<{ updatedCount: number; sourceGroupName: string }>('/api/groups/copy-config', {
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
    <div className="p-4 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/5 space-y-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AnimatedIconsax name="copy" size={16} className="text-[var(--accent)]" />
          <span className="font-bold text-[var(--foreground)]">
            {kind === 'group'
              ? 'Copiar Configurações v2 (Diff Preview + Presets)'
              : 'Copiar Configurações entre Comunidades'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setDirection('import');
              setDiffPreviews(null);
            }}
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
            onClick={() => {
              setDirection('replicate');
              setDiffPreviews(null);
            }}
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
          >
            ✕
          </button>
        </div>
      </div>

      {/* Presets salvos (apenas para Grupo) */}
      {kind === 'group' && (
        <div className="p-2.5 rounded-xl bg-[var(--surface)]/80 border border-[var(--border)] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[var(--foreground)]">
              Presets Reutilizáveis ({presets.length})
            </span>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Nome do preset (ex: Padrão VIP)"
                className="px-2 py-1 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] text-[11px] text-[var(--foreground)] w-44"
              />
              <button
                type="button"
                disabled={savingPreset}
                onClick={handleSavePreset}
                className="px-2.5 py-1 rounded-lg bg-[var(--accent)]/15 border border-[var(--accent)]/40 text-[var(--accent)] text-[10px] font-bold cursor-pointer"
              >
                {savingPreset ? 'Salvando...' : '+ Salvar este Grupo como Preset'}
              </button>
            </div>
          </div>
          {presets.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {presets.map((p) => (
                <div
                  key={p.id}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] text-[11px]"
                >
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleApplyPresetToCurrent(p)}
                    className="font-semibold text-[var(--foreground)] hover:text-[var(--accent)] cursor-pointer"
                    title={`Aplicar "${p.name}" neste grupo`}
                  >
                    Aplicar: {p.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePreset(p.id)}
                    className="text-[10px] text-rose-400 hover:text-rose-300 cursor-pointer"
                    title="Remover preset"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {direction === 'import' ? (
        <div className="space-y-1.5">
          <label className="block text-[11px] font-semibold text-[var(--muted)]">
            {kind === 'group'
              ? `Copiar configurações DE qual grupo PARA "${activeItem.name}"?`
              : `Copiar configurações DE qual comunidade PARA "${activeItem.name}"?`}
          </label>
          <select
            value={sourceId}
            onChange={(e) => {
              setSourceId(e.target.value);
              setDiffPreviews(null);
            }}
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
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={selectAllFiltered}
                className="px-2 py-0.5 rounded-md border border-[var(--border)] bg-[var(--surface)] text-[10px] font-semibold hover:border-[var(--accent)] cursor-pointer"
              >
                Visíveis
              </button>
              {kind === 'group' && (
                <>
                  <button
                    type="button"
                    onClick={selectOnlyAdminGroups}
                    className="px-2 py-0.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 text-[10px] font-semibold cursor-pointer"
                  >
                    Apenas Admin
                  </button>
                  <button
                    type="button"
                    onClick={selectOnlyLinksGroups}
                    className="px-2 py-0.5 rounded-md border border-violet-500/30 bg-violet-500/10 text-violet-400 text-[10px] font-semibold cursor-pointer"
                  >
                    Apenas Links
                  </button>
                </>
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
            <span className="text-[11px] font-semibold text-[var(--muted)]">
              Seções para copiar ({sections.length}/{COPY_SECTIONS.length}):
            </span>
            <button
              type="button"
              onClick={() =>
                setSections((prev) =>
                  prev.length === COPY_SECTIONS.length ? [] : COPY_SECTIONS.map((s) => s.id)
                )
              }
              className="text-[10px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
            >
              {sections.length === COPY_SECTIONS.length ? 'Desmarcar todas' : 'Marcar todas'}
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
          <span>Copiar também o Grupo Staff dedicado (override de alertas)</span>
        </label>
      )}

      {/* PREVIEW DE DIFERENÇAS (BEFORE -> AFTER) */}
      {diffPreviews && (
        <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-2 max-h-56 overflow-y-auto">
          <div className="font-bold text-[11px] text-[var(--foreground)]">
            Preview de Alterações antes de Aplicar:
          </div>
          {diffPreviews.map((p) => (
            <div key={p.targetGroupId} className="space-y-1">
              <div className="text-[11px] font-bold text-[var(--accent)]">
                {p.targetGroupName} — {p.changesCount} campo(s) alterado(s)
              </div>
              {p.diffs.length === 0 ? (
                <div className="text-[10px] text-[var(--muted)]">Nenhuma diferença nas seções marcadas.</div>
              ) : (
                <div className="space-y-1">
                  {p.diffs.slice(0, 12).map((d, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-1.5 text-[10px] px-2 py-1 rounded bg-[var(--surface-secondary)]/70"
                    >
                      <span className="col-span-4 font-mono font-semibold text-[var(--foreground)] truncate">
                        {d.field}
                      </span>
                      <span className="col-span-4 text-rose-400 truncate">{d.beforePreview}</span>
                      <span className="col-span-4 text-emerald-400 truncate">→ {d.afterPreview}</span>
                    </div>
                  ))}
                  {p.diffs.length > 12 && (
                    <div className="text-[10px] text-[var(--muted)]">
                      ... e mais {p.diffs.length - 12} campo(s).
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        {kind === 'group' && (
          <RippleButton type="button" variant="secondary" disabled={previewBusy} onClick={handlePreviewDiff}>
            <AnimatedIconsax name="eye" size={14} spinning={previewBusy} />
            <span>{previewBusy ? 'Comparando...' : 'Ver Preview (Diff)'}</span>
          </RippleButton>
        )}
        <RippleButton type="button" disabled={busy} onClick={handleApply}>
          <AnimatedIconsax name="copy" size={14} spinning={busy} />
          <span>
            {busy
              ? 'Copiando...'
              : direction === 'import'
              ? 'Confirmar Importação'
              : `Aplicar em ${targetIds.length} Destino(s)`}
          </span>
        </RippleButton>
      </div>
    </div>
  );
}
