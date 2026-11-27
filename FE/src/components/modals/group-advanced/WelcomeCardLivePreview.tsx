import { useState } from 'react';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { apiFetch } from '@/services/api';
import type { GroupConfig } from '@/types';

const THEME_PALETTES: Record<
  'emerald' | 'cyber' | 'gold' | 'arcane' | 'minimal',
  { bg: string; accent: string; badge: string; label: string }
> = {
  emerald: {
    bg: 'from-emerald-950 via-slate-950 to-black',
    accent: 'border-emerald-500/60',
    badge: 'text-emerald-300',
    label: 'Esmeralda Oficial',
  },
  cyber: {
    bg: 'from-indigo-950 via-slate-950 to-black',
    accent: 'border-sky-400/60',
    badge: 'text-sky-300',
    label: 'Cyber Neon',
  },
  gold: {
    bg: 'from-amber-950 via-stone-950 to-black',
    accent: 'border-amber-400/60',
    badge: 'text-amber-300',
    label: 'Ouro VIP',
  },
  arcane: {
    bg: 'from-purple-950 via-violet-950 to-black',
    accent: 'border-purple-400/60',
    badge: 'text-purple-200',
    label: 'Arcano / Místico Violeta',
  },
  minimal: {
    bg: 'from-zinc-900 via-zinc-950 to-black',
    accent: 'border-zinc-400/50',
    badge: 'text-zinc-200',
    label: 'Minimalista Editorial',
  },
};

export function WelcomeCardLivePreview({
  groupId,
  groupName,
  participantsCount,
  draftConfig,
  onChange,
}: {
  groupId?: string;
  groupName: string;
  participantsCount: number;
  draftConfig: GroupConfig;
  onChange: (updater: (prev: GroupConfig) => GroupConfig) => void;
}) {
  const [previewMode, setPreviewMode] = useState<'welcome' | 'presentation' | 'goodbye'>('welcome');
  const [serverPreviewUrl, setServerPreviewUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const wc = draftConfig.welcomeCard || {
    enabled: false,
    goodbyeEnabled: false,
    presentationCardEnabled: true,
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

  const handleGenerateRealPreview = async (modeOverride?: 'welcome' | 'presentation' | 'goodbye') => {
    if (!groupId) return;
    const targetMode = modeOverride || previewMode;
    setPreviewMode(targetMode);
    setLoadingPreview(true);
    setPreviewError(null);
    try {
      const res = await apiFetch<{ success: boolean; dataUrl: string }>(
        `/api/groups/${encodeURIComponent(groupId)}/welcome-card-preview`,
        {
          method: 'POST',
          body: JSON.stringify({
            mode: targetMode,
            theme: wc.theme || 'emerald',
            titleText: wc.titleText || '',
            subtitleText: wc.subtitleText || '',
            goodbyeText: wc.goodbyeText || '',
            customBgUrl: wc.customBgUrl || null,
            memberName: 'Mariana Silva',
          }),
        }
      );
      if (res?.dataUrl) setServerPreviewUrl(res.dataUrl);
    } catch (err: any) {
      setPreviewError(err?.message || 'Não foi possível renderizar a prévia PNG.');
    } finally {
      setLoadingPreview(false);
    }
  };

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-secondary)]/50 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
            <AnimatedIconsax name="gallery" size={16} className="text-[var(--accent)]" />
            <span>Cartões Visuais HD — Boas-Vindas, Apresentação &amp; Saída</span>
          </h4>
          <p className="text-xs text-[var(--muted)]">
            Renderização HD 1200×520 com foto real do membro, foto do grupo e tipografia anti-quadrados.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)] cursor-pointer">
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
            <span>Cartão Entrada</span>
          </label>
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)] cursor-pointer">
            <input
              type="checkbox"
              checked={wc.presentationCardEnabled !== false}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  welcomeCard: { ...wc, presentationCardEnabled: e.target.checked },
                }))
              }
            />
            <span>Ficha de Apresentação</span>
          </label>
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)] cursor-pointer">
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
            <span>Cartão Saída</span>
          </label>
        </div>
      </div>

      {/* Controles de Prévia Real do Servidor */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 gap-1 text-xs">
          {(
            [
              { id: 'welcome', label: 'Entrada' },
              { id: 'presentation', label: 'Ficha Aprovada' },
              { id: 'goodbye', label: 'Despedida' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setPreviewMode(tab.id);
                if (serverPreviewUrl && groupId) void handleGenerateRealPreview(tab.id);
              }}
              className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                previewMode === tab.id
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--muted)] hover:text-[var(--foreground)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {groupId && (
          <RippleButton
            type="button"
            size="sm"
            variant="secondary"
            disabled={loadingPreview}
            onClick={() => void handleGenerateRealPreview()}
          >
            <AnimatedIconsax name="eye" size={14} />
            <span>{loadingPreview ? 'Renderizando PNG...' : 'Gerar Prévia Real (PNG)'}</span>
          </RippleButton>
        )}
      </div>

      {previewError && (
        <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
          {previewError}
        </div>
      )}

      {/* Prévia Real PNG ou Mockup Instantâneo */}
      {serverPreviewUrl ? (
        <div className="rounded-2xl overflow-hidden border border-[var(--border)] bg-black/40">
          <img
            src={serverPreviewUrl}
            alt="Prévia real renderizada pelo servidor"
            className="w-full h-auto block"
          />
        </div>
      ) : (
        <div
          className={`rounded-2xl border-2 ${palette.accent} bg-gradient-to-br ${palette.bg} p-5 flex items-center gap-4 text-white overflow-hidden`}
        >
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-black/50 border-2 border-current flex items-center justify-center text-xl font-black shrink-0">
            <span className={palette.badge}>MS</span>
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className={`text-xs font-extrabold uppercase tracking-wider truncate ${palette.badge}`}>
              {previewMode === 'presentation'
                ? `FICHA OFICIAL • ${(groupName || 'COMUNIDADE').toUpperCase()}`
                : (groupName || 'COMUNIDADE NEXUSWA').toUpperCase()}
            </div>
            <div className="text-base sm:text-lg font-black leading-snug truncate">
              {previewMode === 'presentation'
                ? 'Mariana Silva'
                : previewMode === 'goodbye'
                  ? 'Até breve, Mariana Silva'
                  : formatSample(wc.titleText || 'BEM-VINDO(A) AO GRUPO!')}
            </div>
            <div className="text-xs sm:text-sm text-zinc-300 line-clamp-2">
              {previewMode === 'presentation'
                ? 'Olá pessoal! Me chamo Mariana, tenho 28 anos, moro em Niterói - RJ e entrei para trocar conhecimento.'
                : previewMode === 'goodbye'
                  ? formatSample(wc.goodbyeText || '{nome} saiu de {grupo}.')
                  : formatSample(wc.subtitleText || '{nome} entrou em {grupo}')}
            </div>
            <div className="pt-1 flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-lg bg-white/10 border border-white/20 text-xs font-bold">
                MEMBRO #{Math.max(12, participantsCount || 48)}
              </span>
              <span className="text-[11px] text-zinc-400">
                Clique em &ldquo;Gerar Prévia Real (PNG)&rdquo; para conferir o arquivo exato do WhatsApp.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Campos de Edição */}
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
            <option value="preset_audio">Áudio PTT Nativo (OGG Opus)</option>
            <option value="tts">Voz Humana Narrada em Áudio PTT (Gemini Live / TTS)</option>
            <option value="auto">Automático (Áudio PTT + Fallback Texto)</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[var(--foreground)] mb-1">Título de Entrada</label>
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

        <div>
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

        <div>
          <label className="block text-xs font-semibold text-[var(--foreground)] mb-1">
            Imagem de Fundo Personalizada (URL HTTPS opcional)
          </label>
          <input
            type="url"
            value={wc.customBgUrl || ''}
            onChange={(e) =>
              onChange((p) => ({
                ...p,
                welcomeCard: { ...wc, customBgUrl: e.target.value.trim() || null },
              }))
            }
            className="nwa-input text-xs"
            placeholder="https://... (deixe vazio para fundo editorial do tema)"
          />
        </div>
      </div>
    </div>
  );
}
