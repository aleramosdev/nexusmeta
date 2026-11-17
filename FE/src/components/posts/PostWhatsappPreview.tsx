import React from 'react';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { AuthenticatedMediaPreview } from '@/components/posts/AuthenticatedMediaPreview';
import type {
  PostAiAnalysis,
  PostContentType,
  PostExtraMediaItem,
  PostItemAiMode,
  PostLinkItem,
  PostMentionMode,
} from '@/types';

function renderWhatsAppFormattedLine(line: string, keyPrefix: string): React.ReactNode[] {
  const tokens = line.split(/(\*[^*]+\*|_[^_]+_|https?:\/\/[^\s]+)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return (
        <strong key={`${keyPrefix}-${i}`} className="font-bold">
          {tok.slice(1, -1)}
        </strong>
      );
    }
    if (tok.startsWith('_') && tok.endsWith('_') && tok.length > 2) {
      return (
        <em key={`${keyPrefix}-${i}`} className="italic">
          {tok.slice(1, -1)}
        </em>
      );
    }
    if (/^https?:\/\//i.test(tok)) {
      return (
        <span key={`${keyPrefix}-${i}`} className="text-sky-400 underline break-all">
          {tok}
        </span>
      );
    }
    return <React.Fragment key={`${keyPrefix}-${i}`}>{tok}</React.Fragment>;
  });
}

function resolveSpintaxSample(input: string, enabled = true): string {
  if (!enabled || !input) return String(input || '');
  return String(input).replace(/\{([^{}]*\|[^{}]*)\}/g, (_m, inner: string) => {
    const first = inner.split('|').map((s) => s.trim()).filter(Boolean)[0];
    return first || '';
  });
}

function buildPreviewText(rawText: string, links: PostLinkItem[], groupSampleName: string, spintaxEnabled = true): string {
  const now = new Date();
  const h = now.getHours();
  const greeting = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const monthPt = new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(now);
  let out = resolveSpintaxSample(rawText, spintaxEnabled)
    .replace(/\{grupo\}/gi, groupSampleName)
    .replace(/\{comunidade\}/gi, 'Comunidade VIP')
    .replace(/\{data\}/gi, now.toLocaleDateString('pt-BR'))
    .replace(/\{hora\}/gi, now.toTimeString().slice(0, 5))
    .replace(/\{dia_semana\}/gi, 'hoje')
    .replace(/\{saudacao\}/gi, greeting)
    .replace(/\{total_membros\}/gi, '142')
    .replace(/\{link_grupo\}/gi, 'https://chat.whatsapp.com/Exemplo')
    .replace(/\{mes_atual\}/gi, monthPt);

  for (const link of links) {
    if (link.url?.trim() && !out.includes(link.url.trim())) {
      const line = link.label?.trim() ? `*${link.label.trim()}:* ${link.url.trim()}` : link.url.trim();
      out = out.trim() ? `${out.trim()}\n\n${line}` : line;
    }
  }
  return out.trim();
}

export function PostWhatsappPreview({
  title,
  contentType,
  textBody,
  links,
  mediaAssetId,
  mediaUrl,
  mediaFilename,
  extraMedia = [],
  pollOptions,
  effectiveAiMode,
  effectiveMentionMode = 'none',
  autoDeleteMinutes = 0,
  spintaxEnabled = true,
  groupSampleName = 'Grupo VIP Exemplo',
  chipLabel = 'Chip Sorteado (Multi-Chip)',
  analysis,
  analyzing,
  onRunAnalyze,
  onApplySuggestedRewrite,
}: {
  title: string;
  contentType: PostContentType;
  textBody: string;
  links: PostLinkItem[];
  mediaAssetId?: string | null;
  mediaUrl?: string | null;
  mediaFilename?: string | null;
  extraMedia?: PostExtraMediaItem[];
  pollOptions: string[];
  effectiveAiMode: Exclude<PostItemAiMode, 'inherit'>;
  effectiveMentionMode?: PostMentionMode;
  autoDeleteMinutes?: number;
  spintaxEnabled?: boolean;
  groupSampleName?: string;
  chipLabel?: string;
  analysis?: PostAiAnalysis | null;
  analyzing?: boolean;
  onRunAnalyze?: () => void;
  onApplySuggestedRewrite?: (suggested: string) => void;
}) {
  const finalPreviewText = buildPreviewText(textBody, links, groupSampleName, spintaxEnabled);
  const hasSpintaxBlocks = spintaxEnabled && /\{[^{}]*\|[^{}]*\}/.test(textBody || '');
  const firstUrl = links.find((l) => l.url?.trim())?.url?.trim() || finalPreviewText.match(/https?:\/\/[^\s]+/i)?.[0] || null;

  const aiBadge =
    effectiveAiMode === 'none'
      ? { label: 'Envio Puro (Zero alteração IA)', cls: 'bg-slate-500/15 text-slate-300 border-slate-500/30' }
      : effectiveAiMode === 'audit_only'
      ? { label: 'Auditoria IA (Análise sem alterar)', cls: 'bg-sky-500/15 text-sky-400 border-sky-500/30' }
      : { label: 'Copiloto IA (Ativo / Variação)', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' };

  return (
    <div className="space-y-4">
      {/* Simulador de Bolha WhatsApp */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        <div className="px-4 py-2.5 bg-[var(--surface-secondary)] border-b border-[var(--border)] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[var(--foreground)] truncate">{groupSampleName}</div>
            <div className="text-[10px] text-[var(--muted)] truncate">Enviado por: {chipLabel}</div>
          </div>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${aiBadge.cls}`}>
            {aiBadge.label}
          </span>
        </div>

        <div className="p-4 bg-gradient-to-b from-emerald-950/30 via-[var(--background)] to-[var(--surface-secondary)]/40">
          <div className="ml-auto max-w-[92%] rounded-2xl rounded-tr-sm bg-emerald-900/35 border border-emerald-500/25 p-3 space-y-2 shadow-sm">
            {(mediaAssetId || mediaUrl) && (
              <AuthenticatedMediaPreview
                mediaAssetId={mediaAssetId}
                mediaUrl={mediaUrl}
                mediaFilename={mediaFilename}
                contentType={contentType}
              />
            )}

            {firstUrl && (contentType === 'link' || contentType === 'text') && (
              <div className="rounded-lg bg-black/25 border-l-4 border-emerald-400 px-2.5 py-2 text-[11px]">
                <div className="font-semibold text-[var(--foreground)] truncate">
                  {links.find((l) => l.url?.trim() === firstUrl)?.label || 'Link anexado na postagem'}
                </div>
                <div className="text-sky-400 truncate text-[10px]">{firstUrl}</div>
              </div>
            )}

            {contentType === 'poll' ? (
              <div className="space-y-2">
                <div className="text-xs font-bold text-[var(--foreground)]">
                  {finalPreviewText || title || 'Pergunta da enquete'}
                </div>
                <div className="space-y-1">
                  {pollOptions.filter((o) => o.trim()).length > 0 ? (
                    pollOptions
                      .filter((o) => o.trim())
                      .map((opt, idx) => (
                        <div
                          key={idx}
                          className="px-2.5 py-1.5 rounded-lg bg-black/20 border border-white/10 text-[11px] flex items-center gap-2 text-[var(--foreground)]"
                        >
                          <span className="w-3.5 h-3.5 rounded-full border border-emerald-400/60 shrink-0" />
                          <span className="truncate">{opt}</span>
                        </div>
                      ))
                  ) : (
                    <div className="text-[11px] text-[var(--muted)] italic">Adicione ao menos 2 opções...</div>
                  )}
                </div>
              </div>
            ) : finalPreviewText ? (
              <div className="text-xs leading-relaxed text-[var(--foreground)] whitespace-pre-wrap break-words space-y-0.5">
                {finalPreviewText.split('\n').map((line, idx) => (
                  <div key={idx}>{line ? renderWhatsAppFormattedLine(line, `p-${idx}`) : <br />}</div>
                ))}
              </div>
            ) : !(mediaAssetId || mediaUrl) ? (
              <div className="text-xs text-[var(--muted)] italic">
                Escreva um texto, adicione links ou anexe uma imagem/mídia ao lado...
              </div>
            ) : (
              <div className="text-[10px] text-[var(--muted)] italic">
                Sem legenda — será enviado somente a mídia acima (Modo Puro).
              </div>
            )}

            <div className="flex items-center justify-between gap-2 text-[10px] text-emerald-300/75 pt-1">
              <div className="flex flex-wrap gap-1.5">
                {effectiveMentionMode === 'admins' && <span className="px-1.5 py-0.5 rounded bg-black/25">@admins</span>}
                {effectiveMentionMode === 'all_silent' && <span className="px-1.5 py-0.5 rounded bg-black/25">@todos silencioso</span>}
                {autoDeleteMinutes > 0 && <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">Auto-apaga {autoDeleteMinutes}m</span>}
                {hasSpintaxBlocks && <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">Spintax 0-token</span>}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <span>{new Date().toTimeString().slice(0, 5)}</span>
                <span>✓✓</span>
              </div>
            </div>
          </div>

          {extraMedia.length > 0 && (
            <div className="ml-auto max-w-[92%] mt-2 grid grid-cols-3 gap-1.5">
              {extraMedia.map((em, i) => (
                <div key={i} className="rounded-xl bg-emerald-900/25 border border-emerald-500/20 p-1.5 space-y-1">
                  <AuthenticatedMediaPreview
                    mediaAssetId={em.mediaAssetId}
                    mediaUrl={em.mediaUrl}
                    mediaFilename={em.fileName}
                    contentType={em.mediaType}
                    className="!max-h-20"
                  />
                  <div className="text-[9px] text-[var(--muted)] truncate">
                    #{i + 2} {em.caption || em.fileName || em.mediaType}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between text-[10px] text-[var(--muted)] mt-2 px-1">
            <span>{finalPreviewText.length} caracteres</span>
            <span className={finalPreviewText.length > 700 ? 'text-amber-400 font-semibold' : ''}>
              {finalPreviewText.length > 700 ? 'Atenção: pode mostrar "Ler mais" no WhatsApp' : 'Tamanho ideal p/ leitura direta'}
            </span>
          </div>
        </div>
      </div>

      {/* Painel de Análise / Diagnóstico IA */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AnimatedIconsax name="magic" size={16} className="text-[var(--accent)]" />
            <span className="text-xs font-bold text-[var(--foreground)]">Auditoria & Análise IA</span>
          </div>
          {onRunAnalyze && (
            <RippleButton size="sm" variant="secondary" disabled={analyzing} onClick={onRunAnalyze}>
              <AnimatedIconsax name="refresh" size={13} spinning={analyzing} />
              <span>{analyzing ? 'Analisando...' : 'Analisar Post'}</span>
            </RippleButton>
          )}
        </div>

        {analysis ? (
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-2 text-center">
              {[
                { label: 'Nota Geral', val: analysis.overallScore },
                { label: 'Clareza', val: analysis.clarityScore },
                { label: 'Engajar', val: analysis.engagementScore },
                { label: 'Anti-Spam', val: analysis.antiSpamScore },
              ].map((m) => (
                <div key={m.label} className="p-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                  <div
                    className={`text-sm font-bold ${
                      m.val >= 80 ? 'text-emerald-400' : m.val >= 60 ? 'text-amber-400' : 'text-rose-400'
                    }`}
                  >
                    {m.val}
                  </div>
                  <div className="text-[10px] text-[var(--muted)]">{m.label}</div>
                </div>
              ))}
            </div>

            {analysis.imageSummary && (
              <div className="p-2.5 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)] text-[11px]">
                <span className="font-semibold text-[var(--accent)]">Visão Computacional (Imagem): </span>
                <span className="text-[var(--foreground)]">{analysis.imageSummary}</span>
              </div>
            )}

            {analysis.targetEngagementNote && (
              <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/25 text-[11px] text-sky-300">
                {analysis.targetEngagementNote}
              </div>
            )}

            {analysis.warnings.length > 0 && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1">
                <div className="text-[11px] font-bold text-amber-400">Alertas de Links & Entregabilidade</div>
                {analysis.warnings.map((w, i) => (
                  <div key={i} className="text-[11px] text-[var(--foreground)]">
                    • {w}
                  </div>
                ))}
              </div>
            )}

            {analysis.strengths.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-emerald-400">Pontos Fortes</div>
                {analysis.strengths.map((s, i) => (
                  <div key={i} className="text-[11px] text-[var(--muted)]">
                    • {s}
                  </div>
                ))}
              </div>
            )}

            {analysis.improvements.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-sky-400">Recomendações</div>
                {analysis.improvements.map((imp, i) => (
                  <div key={i} className="text-[11px] text-[var(--muted)]">
                    • {imp}
                  </div>
                ))}
              </div>
            )}

            {analysis.bestPostingWindows?.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[10px] text-[var(--muted)]">Horários ideais:</span>
                {analysis.bestPostingWindows.map((win) => (
                  <span
                    key={win}
                    className="px-2 py-0.5 rounded-md bg-[var(--surface-secondary)] border border-[var(--border)] text-[10px] font-mono text-[var(--foreground)]"
                  >
                    {win}
                  </span>
                ))}
              </div>
            )}

            {analysis.suggestedRewrite && onApplySuggestedRewrite && (
              <div className="p-2.5 rounded-xl bg-[var(--accent)]/8 border border-[var(--accent)]/30 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[var(--accent)]">Sugestão Opcional da IA</span>
                  <RippleButton
                    size="sm"
                    variant="primary"
                    onClick={() => onApplySuggestedRewrite(analysis.suggestedRewrite!)}
                  >
                    Aplicar no Editor
                  </RippleButton>
                </div>
                <div className="text-[11px] text-[var(--foreground)] whitespace-pre-wrap max-h-28 overflow-y-auto">
                  {analysis.suggestedRewrite}
                </div>
              </div>
            )}

            <div className="text-[10px] text-[var(--muted)] flex items-center justify-between">
              <span>Motor: {analysis.modelUsed || 'Diagnóstico Heurístico'}</span>
              <span>{new Date(analysis.analyzedAt).toLocaleString('pt-BR')}</span>
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-[var(--muted)]">
            Clique em <strong>Analisar Post</strong> para a IA avaliar clareza, engajamento, segurança anti-spam, leitura visual da imagem e compatibilidade dos links com o Anti-Link dos grupos selecionados — sem modificar seu conteúdo original.
          </p>
        )}
      </div>
    </div>
  );
}
