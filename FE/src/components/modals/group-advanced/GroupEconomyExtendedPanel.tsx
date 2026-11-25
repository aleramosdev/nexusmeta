import { useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import type { GroupConfig } from '@/types';

interface AutoEventStateItem {
  eventKey: string;
  lastTriggeredAt: string | null;
  dailyDate: string | null;
  dailyCount: number;
  humanMsgsSinceLast: number;
  recentItems: string[];
}

export function GroupEconomyExtendedPanel({
  groupId,
  draftConfig,
  onChange,
  onFeedback,
}: {
  groupId?: string;
  draftConfig: GroupConfig;
  onChange: (updater: (prev: GroupConfig) => GroupConfig) => void;
  onFeedback?: (fb: { type: 'ok' | 'err'; text: string }) => void;
}) {
  const eco = draftConfig.economy!;
  const [egState, setEgState] = useState<AutoEventStateItem | null>(null);
  const [egBusy, setEgBusy] = useState(false);

  const loadCadenceState = async () => {
    if (!groupId) return;
    try {
      const res = await apiFetch<{ states?: AutoEventStateItem[] }>(`/api/engagement/auto-events/${groupId}`);
      const hit = (res.states || []).find((s) => s.eventKey === 'emoji_gold') || null;
      setEgState(hit);
    } catch {}
  };

  useEffect(() => {
    loadCadenceState();
  }, [groupId]);

  const handleTriggerEmojiGoldNow = async () => {
    if (!groupId) return;
    setEgBusy(true);
    try {
      const res = await apiFetch<{ emoji: string; baseReward: number }>(`/api/engagement/emoji-gold/${groupId}/trigger`, {
        method: 'POST',
      });
      onFeedback?.({
        type: 'ok',
        text: `Desafio Emoji Gold (${res.emoji}) disparado no grupo com prêmio base de ${res.baseReward}!`,
      });
      await loadCadenceState();
    } catch (err: any) {
      onFeedback?.({ type: 'err', text: err?.message || 'Erro ao disparar Emoji Gold agora.' });
    } finally {
      setEgBusy(false);
    }
  };

  const handleResetCadence = async () => {
    if (!groupId) return;
    setEgBusy(true);
    try {
      await apiFetch(`/api/engagement/auto-events/${groupId}/reset-counters`, {
        method: 'POST',
        body: JSON.stringify({ eventKey: 'emoji_gold' }),
      });
      onFeedback?.({ type: 'ok', text: 'Contadores diários e janela do Emoji Gold zerados com sucesso.' });
      await loadCadenceState();
    } catch (err: any) {
      onFeedback?.({ type: 'err', text: err?.message || 'Erro ao zerar contadores.' });
    } finally {
      setEgBusy(false);
    }
  };

  const box = eco?.mysteryBoxes || {
    enabled: true,
    minBet: eco?.minBet || 10,
    maxBet: eco?.maxBet || 500,
    maxBombs: 5,
    minPrize: 10,
    diamondMultiplier: 3,
  };
  const eg = {
    enabled: eco?.modules?.emojiGold !== false && eco?.emojiGold?.enabled !== false,
    goldPerHit: eco?.emojiGold?.goldPerHit ?? 100,
    intervalMinutes: eco?.emojiGold?.intervalMinutes ?? 180,
    maxPerDay: eco?.emojiGold?.maxPerDay ?? 3,
    minHumanMessagesBetween: eco?.emojiGold?.minHumanMessagesBetween ?? 15,
    allowedWindowStart: eco?.emojiGold?.allowedWindowStart || '09:00',
    allowedWindowEnd: eco?.emojiGold?.allowedWindowEnd || '22:00',
    pauseWhenGroupLocked: eco?.emojiGold?.pauseWhenGroupLocked !== false,
    timeoutMinutes: eco?.emojiGold?.timeoutMinutes ?? 45,
    avoidRepeatLastN: eco?.emojiGold?.avoidRepeatLastN ?? 20,
    comboEnabled: eco?.emojiGold?.comboEnabled !== false,
    achievementsEnabled: eco?.emojiGold?.achievementsEnabled !== false,
  };
  const rain = {
    enabled: eco?.modules?.rain !== false && eco?.rainControl?.enabled !== false,
    adminOnly: Boolean(eco?.rainControl?.adminOnly),
    cooldownMinutes: eco?.rainControl?.cooldownMinutes ?? 30,
    minAmount: eco?.rainControl?.minAmount ?? 20,
    maxAmount: eco?.rainControl?.maxAmount ?? 5000,
  };
  const cd = draftConfig.cooldownsConfig || { globalSeconds: 0, byCategory: {}, byCommand: {} };
  const texts = draftConfig.customBotTexts || {};

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-secondary)]/50 p-4 space-y-5">
      <div>
        <h4 className="text-sm font-bold text-[var(--foreground)]">
          Cadência &amp; Anti-Repetição — Emoji Gold, Chuva de Gold, Caixa Misteriosa &amp; Cooldowns
        </h4>
        <p className="text-xs text-[var(--muted)]">
          Evite spam repetitivo definindo intervalo mínimo, limite diário, janela de horário e mínimo de mensagens humanas entre eventos automáticos.
        </p>
      </div>

      {!eco?.enabled && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-amber-200">
            <strong>Economia Gold está desativada neste grupo.</strong> Para Emoji Gold e <code>!chuva</code> funcionarem, ative a Economia Gold (e clique em Salvar).
          </div>
          <RippleButton
            type="button"
            className="text-xs"
            onClick={() =>
              onChange((p) => ({
                ...p,
                economy: { ...p.economy!, enabled: true },
              }))
            }
          >
            <span>Ativar Economia Gold</span>
          </RippleButton>
        </div>
      )}

      {/* Desafio Emoji Gold (Controle Completo Anti-Repetição) */}
      <div className="rounded-xl border border-[var(--accent)]/35 bg-[var(--surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold text-[var(--foreground)]">
              Desafio Emoji Gold Automático (!emojigold)
            </span>
            <p className="text-[11px] text-[var(--muted)]">
              Estado persistido no banco (não dispara rajada após reinícios e exige movimento real no chat). Atalhos WhatsApp:{' '}
              <code>!emojigold status</code> · <code>!emojigold off/on</code> · <code>!emojigold config 180 3 15</code>.
            </p>
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={eg.enabled}
              onChange={(e) => {
                const nextOn = e.target.checked;
                onChange((p) => ({
                  ...p,
                  economy: {
                    ...p.economy!,
                    enabled: nextOn ? true : p.economy!.enabled,
                    modules: { ...p.economy!.modules, emojiGold: nextOn },
                    emojiGold: { ...eg, enabled: nextOn },
                  },
                }));
              }}
            />
            <span>Automático Ativo</span>
          </label>
        </div>

        {groupId && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] text-[11px]">
            <div className="text-[var(--muted)] flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                Disparos hoje:{' '}
                <strong className="text-[var(--foreground)]">
                  {egState?.dailyCount ?? 0}
                  {eg.maxPerDay > 0 ? `/${eg.maxPerDay}` : ' (livre)'}
                </strong>
              </span>
              <span>
                Msgs humanas acumuladas:{' '}
                <strong className="text-[var(--foreground)]">
                  {egState?.humanMsgsSinceLast ?? 0}/{eg.minHumanMessagesBetween}
                </strong>
              </span>
              {egState?.lastTriggeredAt && (
                <span>
                  Último disparo:{' '}
                  <strong className="text-[var(--foreground)]">
                    {new Date(egState.lastTriggeredAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  </strong>
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <RippleButton
                type="button"
                variant="secondary"
                disabled={egBusy}
                onClick={handleResetCadence}
                className="text-[11px] px-2.5 py-1"
              >
                <span>Zerar Contadores</span>
              </RippleButton>
              <RippleButton
                type="button"
                disabled={egBusy}
                onClick={handleTriggerEmojiGoldNow}
                className="text-[11px] px-2.5 py-1"
              >
                <AnimatedIconsax name="flash" size={13} />
                <span>{egBusy ? '...' : 'Disparar Agora'}</span>
              </RippleButton>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Gold por Acerto</label>
            <input
              type="number"
              min={10}
              max={50000}
              value={eg.goldPerHit}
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
            <label className="block text-[11px] text-[var(--muted)] mb-1">Intervalo Mín. (min)</label>
            <input
              type="number"
              min={15}
              max={1440}
              value={eg.intervalMinutes}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  economy: { ...p.economy!, emojiGold: { ...eg, intervalMinutes: Math.max(15, Number(e.target.value) || 180) } },
                }))
              }
              className="nwa-input text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Máx. por Dia (0=livre)</label>
            <input
              type="number"
              min={0}
              max={48}
              value={eg.maxPerDay}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  economy: { ...p.economy!, emojiGold: { ...eg, maxPerDay: Math.max(0, Number(e.target.value) || 0) } },
                }))
              }
              className="nwa-input text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Mín. Msgs Humanas</label>
            <input
              type="number"
              min={0}
              max={500}
              value={eg.minHumanMessagesBetween}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  economy: {
                    ...p.economy!,
                    emojiGold: { ...eg, minHumanMessagesBetween: Math.max(0, Number(e.target.value) || 0) },
                  },
                }))
              }
              className="nwa-input text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Horário Início</label>
            <input
              type="time"
              value={eg.allowedWindowStart}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  economy: { ...p.economy!, emojiGold: { ...eg, allowedWindowStart: e.target.value || '09:00' } },
                }))
              }
              className="nwa-input text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Horário Fim</label>
            <input
              type="time"
              value={eg.allowedWindowEnd}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  economy: { ...p.economy!, emojiGold: { ...eg, allowedWindowEnd: e.target.value || '22:00' } },
                }))
              }
              className="nwa-input text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Expiração (min)</label>
            <input
              type="number"
              min={5}
              max={240}
              value={eg.timeoutMinutes}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  economy: { ...p.economy!, emojiGold: { ...eg, timeoutMinutes: Math.max(5, Number(e.target.value) || 45) } },
                }))
              }
              className="nwa-input text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Não Repetir Últimos</label>
            <input
              type="number"
              min={3}
              max={40}
              value={eg.avoidRepeatLastN}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  economy: { ...p.economy!, emojiGold: { ...eg, avoidRepeatLastN: Math.max(3, Number(e.target.value) || 20) } },
                }))
              }
              className="nwa-input text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={eg.pauseWhenGroupLocked}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  economy: { ...p.economy!, emojiGold: { ...eg, pauseWhenGroupLocked: e.target.checked } },
                }))
              }
            />
            <span>Pausar quando grupo fechado/noturno</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={eg.comboEnabled}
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
              checked={eg.achievementsEnabled}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  economy: { ...p.economy!, emojiGold: { ...eg, achievementsEnabled: e.target.checked } },
                }))
              }
            />
            <span>Conquistas &amp; Ranking</span>
          </label>
        </div>
      </div>

      {/* Chuva de Gold (!chuva) + Caixa Misteriosa (!caixa) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--foreground)]">Chuva de Gold (!chuva)</span>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={rain.enabled}
                onChange={(e) => {
                  const nextOn = e.target.checked;
                  onChange((p) => ({
                    ...p,
                    economy: {
                      ...p.economy!,
                      modules: { ...p.economy!.modules, rain: nextOn },
                      rainControl: { ...rain, enabled: nextOn },
                    },
                  }));
                }}
              />
              <span>Ativa</span>
            </label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] text-[var(--muted)] mb-1">Cooldown (min)</label>
              <input
                type="number"
                min={0}
                max={1440}
                value={rain.cooldownMinutes}
                onChange={(e) =>
                  onChange((p) => ({
                    ...p,
                    economy: { ...p.economy!, rainControl: { ...rain, cooldownMinutes: Math.max(0, Number(e.target.value) || 0) } },
                  }))
                }
                className="nwa-input text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--muted)] mb-1">Valor Mín.</label>
              <input
                type="number"
                min={10}
                max={10000}
                value={rain.minAmount}
                onChange={(e) =>
                  onChange((p) => ({
                    ...p,
                    economy: { ...p.economy!, rainControl: { ...rain, minAmount: Math.max(10, Number(e.target.value) || 20) } },
                  }))
                }
                className="nwa-input text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--muted)] mb-1">Valor Máx.</label>
              <input
                type="number"
                min={20}
                max={100000}
                value={rain.maxAmount}
                onChange={(e) =>
                  onChange((p) => ({
                    ...p,
                    economy: { ...p.economy!, rainControl: { ...rain, maxAmount: Math.max(20, Number(e.target.value) || 5000) } },
                  }))
                }
                className="nwa-input text-xs"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={rain.adminOnly}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  economy: { ...p.economy!, rainControl: { ...rain, adminOnly: e.target.checked } },
                }))
              }
            />
            <span>Restringir !chuva apenas para Administradores</span>
          </label>
        </div>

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
      </div>

      {/* Cooldowns & Textos do Bot */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 space-y-3">
        <div className="text-xs font-bold text-[var(--foreground)]">
          Cooldowns &amp; Textos Personalizados de Sistema neste Grupo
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
