import { useState } from 'react';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import type { GroupCategory, SavedGroupPreset } from '@/types';

interface BulkActionBarProps {
  selectedCount: number;
  presets: SavedGroupPreset[];
  busy: boolean;
  onEnableBot: () => void;
  onDisableBot: () => void;
  onSetCategory: (category: GroupCategory) => void;
  onApplyPreset: (presetId: string) => void;
  onClear: () => void;
}

export function BulkActionBar({
  selectedCount,
  presets,
  busy,
  onEnableBot,
  onDisableBot,
  onSetCategory,
  onApplyPreset,
  onClear,
}: BulkActionBarProps) {
  const [chosenCategory, setChosenCategory] = useState<GroupCategory>('links_promo');
  const [chosenPresetId, setChosenPresetId] = useState<string>('');

  if (selectedCount === 0) return null;

  return (
    <div className="sticky top-[70px] z-10 p-3 rounded-2xl bg-[var(--surface)] border-2 border-[var(--accent)]/60 shadow-xl flex flex-wrap items-center justify-between gap-2.5 text-xs">
      <div className="flex items-center gap-2">
        <span className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] font-black">
          {selectedCount}
        </span>
        <span className="font-bold text-[var(--foreground)]">grupo(s) selecionado(s)</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <RippleButton type="button" variant="secondary" disabled={busy} onClick={onEnableBot}>
          <AnimatedIconsax name="tickCircle" size={14} />
          <span>Ativar Bot</span>
        </RippleButton>
        <RippleButton type="button" variant="secondary" disabled={busy} onClick={onDisableBot}>
          <AnimatedIconsax name="warning" size={14} />
          <span>Pausar Bot</span>
        </RippleButton>

        <div className="flex items-center gap-1 bg-[var(--surface-secondary)] border border-[var(--border)] rounded-xl p-1">
          <select
            value={chosenCategory}
            onChange={(e) => setChosenCategory(e.target.value as GroupCategory)}
            className="bg-transparent text-[11px] font-semibold px-1.5 text-[var(--foreground)] focus:outline-none"
          >
            <option value="admin_managed" className="bg-[var(--surface)]">Admin Gerenciado</option>
            <option value="links_promo" className="bg-[var(--surface)]">Links &amp; Divulgação</option>
            <option value="community_hub" className="bg-[var(--surface)]">Comunidade</option>
            <option value="staff_ops" className="bg-[var(--surface)]">Staff</option>
            <option value="vip_paid" className="bg-[var(--surface)]">VIP / Alugado</option>
            <option value="member_only" className="bg-[var(--surface)]">Apenas Participo</option>
          </select>
          <button
            type="button"
            disabled={busy}
            onClick={() => onSetCategory(chosenCategory)}
            className="px-2 py-1 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] text-[11px] font-bold cursor-pointer"
          >
            Classificar
          </button>
        </div>

        {presets.length > 0 && (
          <div className="flex items-center gap-1 bg-[var(--surface-secondary)] border border-[var(--border)] rounded-xl p-1">
            <select
              value={chosenPresetId || presets[0]?.id || ''}
              onChange={(e) => setChosenPresetId(e.target.value)}
              className="bg-transparent text-[11px] font-semibold px-1.5 text-[var(--foreground)] focus:outline-none max-w-[160px]"
            >
              {presets.map((p) => (
                <option key={p.id} value={p.id} className="bg-[var(--surface)]">
                  Preset: {p.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={() => onApplyPreset(chosenPresetId || presets[0].id)}
              className="px-2 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold cursor-pointer"
            >
              Aplicar
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onClear}
          className="px-2.5 py-1.5 rounded-xl border border-[var(--border)] text-[11px] text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
        >
          Limpar
        </button>
      </div>
    </div>
  );
}
