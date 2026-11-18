import type { GroupConfig } from '@/types';

export function GroupEconomyExtendedPanel({
  draftConfig,
  onChange,
}: {
  draftConfig: GroupConfig;
  onChange: (updater: (prev: GroupConfig) => GroupConfig) => void;
}) {
  const eco = draftConfig.economy!;
  const box = eco?.mysteryBoxes || {
    enabled: true,
    minBet: eco?.minBet || 10,
    maxBet: eco?.maxBet || 500,
    maxBombs: 5,
    minPrize: 10,
    diamondMultiplier: 3,
  };
  const eg = eco?.emojiGold || {
    enabled: true,
    goldPerHit: 100,
    intervalMinutes: 60,
    comboEnabled: true,
    achievementsEnabled: true,
  };
  const cd = draftConfig.cooldownsConfig || { globalSeconds: 0, byCategory: {}, byCommand: {} };
  const texts = draftConfig.customBotTexts || {};

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-secondary)]/50 p-4 space-y-5">
      <div>
        <h4 className="text-sm font-bold text-[var(--foreground)]">
          Ajustes Finos — Caixa Misteriosa, Emoji Gold, Cooldowns & Textos do Bot
        </h4>
        <p className="text-xs text-[var(--muted)]">
          Personalize regras matemáticas de recompensas, frequência do Desafio Emoji Gold, intervalo anti-spam por comando e frases do bot neste grupo.
        </p>
      </div>

      {/* Caixa Misteriosa + Emoji Gold */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--foreground)]">Caixa Misteriosa (!caixa)</span>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={box.enabled !== false}
                onChange={(e) =>
                  onChange((p) => ({
                    ...p,
                    economy: { ...p.economy!, mysteryBoxes: { ...box, enabled: e.target.checked } },
                  }))
                }
              />
              <span>Ativa</span>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-[var(--muted)] mb-1">Máx. Bombas (1-5)</label>
              <input
                type="number"
                min={1}
                max={5}
                value={box.maxBombs ?? 5}
                onChange={(e) =>
                  onChange((p) => ({
                    ...p,
                    economy: { ...p.economy!, mysteryBoxes: { ...box, maxBombs: Number(e.target.value) || 5 } },
                  }))
                }
                className="nwa-input text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--muted)] mb-1">Mult. Diamante (x)</label>
              <input
                type="number"
                min={1.5}
                max={20}
                step="0.5"
                value={box.diamondMultiplier ?? 3}
                onChange={(e) =>
                  onChange((p) => ({
                    ...p,
                    economy: { ...p.economy!, mysteryBoxes: { ...box, diamondMultiplier: Number(e.target.value) || 3 } },
                  }))
                }
                className="nwa-input text-xs"
              />
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--foreground)]">Desafio Emoji Gold (!emojigold)</span>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={eg.enabled !== false}
                onChange={(e) =>
                  onChange((p) => ({
                    ...p,
                    economy: { ...p.economy!, emojiGold: { ...eg, enabled: e.target.checked } },
                  }))
                }
              />
              <span>Automático</span>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-[var(--muted)] mb-1">Gold por Acerto</label>
              <input
                type="number"
                min={10}
                max={50000}
                value={eg.goldPerHit ?? 100}
                onChange={(e) =>
                  onChange((p) => ({
                    ...p,
                    economy: { ...p.economy!, emojiGold: { ...eg, goldPerHit: Number(e.target.value) || 100 } },
                  }))
                }
                className="nwa-input text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--muted)] mb-1">Intervalo (min)</label>
              <input
                type="number"
                min={15}
                max={1440}
                value={eg.intervalMinutes ?? 60}
                onChange={(e) =>
                  onChange((p) => ({
                    ...p,
                    economy: { ...p.economy!, emojiGold: { ...eg, intervalMinutes: Number(e.target.value) || 60 } },
                  }))
                }
                className="nwa-input text-xs"
              />
            </div>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={eg.comboEnabled !== false}
                onChange={(e) =>
                  onChange((p) => ({
                    ...p,
                    economy: { ...p.economy!, emojiGold: { ...eg, comboEnabled: e.target.checked } },
                  }))
                }
              />
              <span>Multiplicador Combo</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={eg.achievementsEnabled !== false}
                onChange={(e) =>
                  onChange((p) => ({
                    ...p,
                    economy: { ...p.economy!, emojiGold: { ...eg, achievementsEnabled: e.target.checked } },
                  }))
                }
              />
              <span>Conquistas & Ranking</span>
            </label>
          </div>
        </div>
      </div>

      {/* Cooldowns & Textos do Bot */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 space-y-3">
        <div className="text-xs font-bold text-[var(--foreground)]">
          Cooldowns & Textos Personalizados de Sistema neste Grupo
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-[var(--muted)] mb-1">Cooldown Global Comandos (seg)</label>
            <input
              type="number"
              min={0}
              max={600}
              value={cd.globalSeconds ?? 0}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  cooldownsConfig: { ...cd, globalSeconds: Math.max(0, Number(e.target.value) || 0) },
                }))
              }
              className="nwa-input text-xs"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--muted)] mb-1">Texto quando falta Admin ({'{comando}'})</label>
            <input
              type="text"
              value={texts.adminOnly || ''}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  customBotTexts: { ...texts, adminOnly: e.target.value },
                }))
              }
              placeholder="[FECHADO] Comando exclusivo para admins."
              className="nwa-input text-xs"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--muted)] mb-1">Texto de Cooldown ({'{segundos}'})</label>
            <input
              type="text"
              value={texts.cooldownWait || ''}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  customBotTexts: { ...texts, cooldownWait: e.target.value },
                }))
              }
              placeholder="Aguarde {segundos}s para usar novamente."
              className="nwa-input text-xs"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
