import type { GroupConfig } from '@/types';

const THEME_PALETTES: Record<
  'emerald' | 'cyber' | 'gold' | 'minimal',
  { bg: string; accent: string; badge: string; label: string }
> = {
  emerald: { bg: 'from-emerald-950 via-slate-950 to-black', accent: 'border-emerald-500/60', badge: 'text-emerald-300', label: 'Esmeralda Oficial' },
  cyber: { bg: 'from-indigo-950 via-slate-950 to-black', accent: 'border-sky-400/60', badge: 'text-sky-300', label: 'Cyber Neon' },
  gold: { bg: 'from-amber-950 via-stone-950 to-black', accent: 'border-amber-400/60', badge: 'text-amber-300', label: 'Ouro VIP' },
  minimal: { bg: 'from-zinc-900 via-zinc-950 to-black', accent: 'border-zinc-400/50', badge: 'text-zinc-200', label: 'Minimalista' },
};

export function WelcomeCardLivePreview({
  groupName,
  participantsCount,
  draftConfig,
  onChange,
}: {
  groupName: string;
  participantsCount: number;
  draftConfig: GroupConfig;
  onChange: (updater: (prev: GroupConfig) => GroupConfig) => void;
}) {
  const wc = draftConfig.welcomeCard || {
    enabled: false,
    goodbyeEnabled: false,
    theme: 'emerald' as const,
    customBgUrl: null,
    titleText: 'Bem-vindo(a) ao {grupo}!',
    subtitleText: '{nome} entrou no grupo ({total_membros} membros)',
    goodbyeText: '{nome} saiu de {grupo}. Até breve!',
    autoDeleteSeconds: 0,
  };

  const gr = draftConfig.greeting || {
    enabled: false,
    sendAudio: false,
    voiceStyle: 'auto' as const,
    cooldownMinutes: 30,
    morningMessage: 'Bom dia, {mencao}!',
    afternoonMessage: 'Boa tarde, {mencao}!',
    nightMessage: 'Boa noite, {mencao}!',
  };

  const palette = THEME_PALETTES[wc.theme || 'emerald'] || THEME_PALETTES.emerald;

  const formatSample = (txt: string) =>
    (txt || '')
      .replace(/\{nome\}|\{mencao\}/gi, 'Mariana Silva')
      .replace(/\{grupo\}/gi, groupName || 'Comunidade NexusWA')
      .replace(/\{total_membros\}/gi, String(Math.max(12, participantsCount || 48)));

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-secondary)]/50 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-[var(--foreground)]">
            Editor Visual Ao Vivo — Cartão de Boas-Vindas & Saída
          </h4>
          <p className="text-xs text-[var(--muted)]">
            Visualize exatamente como o cartão PNG será enviado no WhatsApp e configure a Saudação em Áudio PTT.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--foreground)] cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(wc.enabled)}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  welcomeCard: { ...wc, enabled: e.target.checked },
                }))
              }
            />
            <span>Boas-vindas Imagem</span>
          </label>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--foreground)] cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(wc.goodbyeEnabled)}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  welcomeCard: { ...wc, goodbyeEnabled: e.target.checked },
                }))
              }
            />
            <span>Despedida Imagem</span>
          </label>
        </div>
      </div>

      {/* Preview Visual Ao Vivo */}
      <div
        className={`rounded-2xl border-2 ${palette.accent} bg-gradient-to-br ${palette.bg} p-5 flex items-center gap-4 text-white overflow-hidden`}
      >
        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-black/50 border-2 border-current flex items-center justify-center text-xl font-black shrink-0">
          <span className={palette.badge}>MS</span>
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className={`text-xs font-extrabold uppercase tracking-wider truncate ${palette.badge}`}>
            {(groupName || 'COMUNIDADE NEXUSWA').toUpperCase()}
          </div>
          <div className="text-base sm:text-lg font-black leading-snug truncate">
            {formatSample(wc.titleText || 'BEM-VINDO(A) AO GRUPO!')}
          </div>
          <div className="text-xs sm:text-sm text-zinc-300 truncate">
            {formatSample(wc.subtitleText || '{nome} entrou em {grupo}')}
          </div>
          <div className="pt-1 flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-lg bg-white/10 border border-white/20 text-xs font-bold">
              MEMBRO #{Math.max(12, participantsCount || 48)}
            </span>
            {wc.goodbyeEnabled && (
              <span className="text-xs text-zinc-400 truncate">
                Saída: {formatSample(wc.goodbyeText)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Campos de Edicao */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-[var(--foreground)] mb-1">Tema Visual do Cartão</label>
          <select
            value={wc.theme || 'emerald'}
            onChange={(e) =>
              onChange((p) => ({
                ...p,
                welcomeCard: { ...wc, theme: e.target.value as any },
              }))
            }
            className="nwa-input nwa-select text-xs"
          >
            {Object.entries(THEME_PALETTES).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[var(--foreground)] mb-1">
            Modo da Saudação Automática (Bom dia / Tarde / Noite)
          </label>
          <div className="flex items-center gap-2">
            <select
              value={gr.sendAudio ? gr.voiceStyle || 'auto' : 'text_only'}
              onChange={(e) => {
                const v = e.target.value;
                onChange((p) => ({
                  ...p,
                  greeting: {
                    ...gr,
                    sendAudio: v !== 'text_only',
                    voiceStyle: v === 'text_only' ? gr.voiceStyle || 'auto' : (v as any),
                  },
                }));
              }}
              className="nwa-input nwa-select text-xs"
            >
              <option value="text_only">Texto Personalizado</option>
              <option value="preset_audio">Áudio PTT Nativo (MP3 ESDEATH)</option>
              <option value="tts">Voz Narrada em Áudio PTT (TTS)</option>
              <option value="auto">Automático (Áudio MP3 + Fallback Texto)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[var(--foreground)] mb-1">Título do Cartão</label>
          <input
            type="text"
            value={wc.titleText || ''}
            onChange={(e) =>
              onChange((p) => ({ ...p, welcomeCard: { ...wc, titleText: e.target.value } }))
            }
            className="nwa-input text-xs"
            placeholder="Bem-vindo(a) ao {grupo}!"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-[var(--foreground)] mb-1">Subtítulo de Entrada</label>
          <input
            type="text"
            value={wc.subtitleText || ''}
            onChange={(e) =>
              onChange((p) => ({ ...p, welcomeCard: { ...wc, subtitleText: e.target.value } }))
            }
            className="nwa-input text-xs"
            placeholder="{nome} entrou em {grupo}"
          />
        </div>

        <div className="md:col-span-2">
          <label className="block text-xs font-semibold text-[var(--foreground)] mb-1">Texto de Despedida</label>
          <input
            type="text"
            value={wc.goodbyeText || ''}
            onChange={(e) =>
              onChange((p) => ({ ...p, welcomeCard: { ...wc, goodbyeText: e.target.value } }))
            }
            className="nwa-input text-xs"
            placeholder="{nome} saiu de {grupo}."
          />
        </div>
      </div>
    </div>
  );
}
