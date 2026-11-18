import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';

export function GlobalOwnerAntiPvPanel() {
  const { tenant, refreshSession } = useAuth();
  const gs = tenant?.globalSettings;

  const [antiPvMode, setAntiPvMode] = useState<string>(gs?.antiPvMode || 'off');
  const [friendlyMsg, setFriendlyMsg] = useState<string>(gs?.antiPvFriendlyMessage || '');
  const [ownersRaw, setOwnersRaw] = useState<string>(
    Array.isArray(gs?.ownerJids) ? gs!.ownerJids.join(', ') : ''
  );
  const [globalCd, setGlobalCd] = useState<number>(
    Number(gs?.cooldownsConfig?.globalSeconds || 0)
  );
  const [ownerOnlyMsg, setOwnerOnlyMsg] = useState<string>(
    gs?.customBotTexts?.ownerOnly || ''
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setAntiPvMode(gs?.antiPvMode || 'off');
    setFriendlyMsg(gs?.antiPvFriendlyMessage || '');
    setOwnersRaw(Array.isArray(gs?.ownerJids) ? gs!.ownerJids.join(', ') : '');
    setGlobalCd(Number(gs?.cooldownsConfig?.globalSeconds || 0));
    setOwnerOnlyMsg(gs?.customBotTexts?.ownerOnly || '');
  }, [gs]);

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const ownerJids = ownersRaw
        .split(/[,;\n]+/)
        .map((s) => s.replace(/\D/g, '').trim())
        .filter((s) => s.length >= 8);

      await apiFetch('/api/groups/global-settings', {
        method: 'PATCH',
        body: JSON.stringify({
          antiPvMode,
          antiPvFriendlyMessage: friendlyMsg.trim(),
          ownerJids,
          cooldownsConfig: {
            ...(gs?.cooldownsConfig || {}),
            globalSeconds: Math.max(0, Number(globalCd) || 0),
          },
          customBotTexts: {
            ...(gs?.customBotTexts || {}),
            ownerOnly: ownerOnlyMsg.trim(),
          },
        }),
      });
      await refreshSession();
      setFeedback({ type: 'ok', text: 'Regras globais de Multi-Donos, Anti-PV e Cooldown salvas com sucesso.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao salvar configurações globais.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-500/12 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <AnimatedIconsax name="crown" size={18} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[var(--foreground)]">
              04.4 · Multi-Donos do Bot, Proteção Anti-PV & Cooldown Global
            </h3>
            <p className="text-xs text-[var(--muted)]">
              Defina os números autorizados como Donos do Bot (comandos exclusivos e isenção do Anti-PV) e como o bot responde no privado.
            </p>
          </div>
        </div>
        <RippleButton size="sm" disabled={saving} onPress={handleSave}>
          {saving ? 'Salvando...' : 'Salvar Regras Globais'}
        </RippleButton>
      </div>

      {feedback && (
        <div
          className={`px-3 py-2 rounded-xl text-xs font-medium border ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-semibold text-[var(--foreground)] mb-1">
            Modo Anti-PV (Mensagens no Privado)
          </label>
          <select
            value={antiPvMode}
            onChange={(e) => setAntiPvMode(e.target.value)}
            className="nwa-input nwa-select text-xs"
          >
            <option value="off">Desligado (Apenas salva na Caixa de Entrada)</option>
            <option value="friendly_reply">Responder Educadamente + Mandar p/ Grupo</option>
            <option value="warn_and_block">Avisar e Bloquear no WhatsApp Automaticamente</option>
            <option value="block">Bloquear Silenciosamente</option>
            <option value="silent">Apenas Ignorar / Registrar</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[var(--foreground)] mb-1">
            Números Multi-Donos (DDI+DDD+Num, separados por vírgula)
          </label>
          <input
            type="text"
            value={ownersRaw}
            onChange={(e) => setOwnersRaw(e.target.value)}
            placeholder="5511999990001, 5521988880002"
            className="nwa-input text-xs font-mono"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-[var(--foreground)] mb-1">
            Cooldown Global Padrão (segundos)
          </label>
          <input
            type="number"
            min={0}
            max={600}
            value={globalCd}
            onChange={(e) => setGlobalCd(Math.max(0, Number(e.target.value) || 0))}
            className="nwa-input text-xs"
          />
        </div>

        <div className="md:col-span-2">
          <label className="block text-xs font-semibold text-[var(--foreground)] mb-1">
            Mensagem Personalizada do Anti-PV (quando "Responder Educadamente")
          </label>
          <input
            type="text"
            value={friendlyMsg}
            onChange={(e) => setFriendlyMsg(e.target.value)}
            placeholder="Olá! Este bot atende exclusivamente nos grupos oficiais."
            className="nwa-input text-xs"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-[var(--foreground)] mb-1">
            Aviso Customizado p/ Comando Só-Dono
          </label>
          <input
            type="text"
            value={ownerOnlyMsg}
            onChange={(e) => setOwnerOnlyMsg(e.target.value)}
            placeholder="👑 Apenas o Dono do Bot pode usar {comando}."
            className="nwa-input text-xs"
          />
        </div>
      </div>
    </div>
  );
}
