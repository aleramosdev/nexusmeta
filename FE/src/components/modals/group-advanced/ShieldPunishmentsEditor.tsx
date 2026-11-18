import type { GroupConfig, ProtectionPenalty } from '@/types';

const PROTECTION_RULES: Array<{ key: string; label: string }> = [
  { key: 'antiLinkMode', label: 'Anti-Link / Convites' },
  { key: 'antiFloodEnabled', label: 'Anti-Flood (Rajadas)' },
  { key: 'antiRepeatSpam', label: 'Anti-Spam Repetitivo' },
  { key: 'antiToxicEnabled', label: 'Anti-Palavrão / Tóxicos' },
  { key: 'antiPayment', label: 'Anti-Pagamento / PIX Indevido' },
  { key: 'antiCatalog', label: 'Anti-Catálogo / Produto' },
  { key: 'antiInteractive', label: 'Anti-Botões / Mensagem Interativa' },
  { key: 'antiPoll', label: 'Anti-Enquete' },
  { key: 'antiEvent', label: 'Anti-Evento' },
  { key: 'antiChannel', label: 'Anti-Canal WhatsApp' },
  { key: 'antiStatus', label: 'Anti-Menção de Status' },
  { key: 'antiGiantSticker', label: 'Anti-Figurinha Gigante' },
  { key: 'antiLottieSticker', label: 'Anti-Figurinha Animada Oficial' },
  { key: 'antiViewOnceSticker', label: 'Anti-Figurinha Vis. Única' },
  { key: 'blockFrequentForwards', label: 'Anti-Encaminhamento Frequente' },
  { key: 'blockHiddenMentions', label: 'Anti-Marcação Fantasma' },
  { key: 'blockImage', label: 'Bloquear Imagens' },
  { key: 'blockAudio', label: 'Bloquear Áudios' },
  { key: 'blockVideo', label: 'Bloquear Vídeos' },
  { key: 'blockSticker', label: 'Bloquear Figurinhas' },
  { key: 'blockDocumentApk', label: 'Bloquear APK / Executáveis' },
];

const PENALTY_OPTIONS: Array<{ value: '' | ProtectionPenalty; label: string }> = [
  { value: '', label: 'Usar Punição Padrão do Grupo' },
  { value: 'delete', label: 'Apagar Silenciosamente' },
  { value: 'warn', label: 'Apenas Avisar' },
  { value: 'delete_warn', label: 'Apagar + Avisar' },
  { value: 'strike', label: 'Aplicar Advertência (Strike)' },
  { value: 'mute', label: 'Silenciar Temporariamente (Mute)' },
  { value: 'kick', label: 'Banir / Expulsar Imediatamente' },
];

export function ShieldPunishmentsEditor({
  draftConfig,
  onChange,
}: {
  draftConfig: GroupConfig;
  onChange: (updater: (prev: GroupConfig) => GroupConfig) => void;
}) {
  const punishments = draftConfig.extraProtections?.punishments || {};

  const applyPreset = (preset: 'max' | 'light') => {
    onChange((prev) => {
      const nextMap: Record<string, ProtectionPenalty> = {};
      for (const r of PROTECTION_RULES) {
        nextMap[r.key] =
          preset === 'max'
            ? r.key === 'antiPayment' || r.key === 'blockDocumentApk'
              ? 'kick'
              : 'strike'
            : 'delete_warn';
      }
      return {
        ...prev,
        extraProtections: {
          ...(prev.extraProtections || ({} as any)),
          punishments: nextMap,
        },
      };
    });
  };

  const setRulePenalty = (ruleKey: string, val: string) => {
    onChange((prev) => {
      const current = { ...(prev.extraProtections?.punishments || {}) };
      if (!val) {
        delete current[ruleKey];
      } else {
        current[ruleKey] = val as ProtectionPenalty;
      }
      return {
        ...prev,
        extraProtections: {
          ...(prev.extraProtections || ({} as any)),
          punishments: current,
        },
      };
    });
  };

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-secondary)]/50 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-[var(--foreground)]">
            Punição Individual por Regra de Blindagem
          </h4>
          <p className="text-xs text-[var(--muted)]">
            Defina uma reação exata para cada filtro ativo (ex: apenas apagar para figurinhas e expulsar para links/APKs).
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => applyPreset('light')}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-[var(--border)] bg-[var(--surface)] hover:border-emerald-500/50 text-[var(--foreground)] cursor-pointer"
          >
            Preset Leve (Apagar + Avisar)
          </button>
          <button
            type="button"
            onClick={() => applyPreset('max')}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-rose-500/40 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 cursor-pointer"
          >
            Preset Anti-Spam Máximo
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {PROTECTION_RULES.map((rule) => (
          <div
            key={rule.key}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 space-y-1.5"
          >
            <div className="text-xs font-semibold text-[var(--foreground)] truncate">{rule.label}</div>
            <select
              value={punishments[rule.key] || ''}
              onChange={(e) => setRulePenalty(rule.key, e.target.value)}
              className="nwa-input nwa-select text-xs py-1.5"
            >
              {PENALTY_OPTIONS.map((opt) => (
                <option key={opt.value || 'default'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
    </div>
  );
}
