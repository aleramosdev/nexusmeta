import { useState } from 'react';
import { AnimatedIconsax, type IconsaxName } from '@/components/icons/AnimatedIconsax';
import type { AppTab, DeepNavigationTarget } from '@/types';

export interface SectionGuideStep {
  title: string;
  detail: string;
}

export interface SectionGuideOption {
  term: string;
  explanation: string;
}

interface SectionGuideBannerProps {
  title: string;
  summary: string;
  faqCategory: string;
  badge?: string;
  icon?: IconsaxName;
  steps?: SectionGuideStep[];
  options?: SectionGuideOption[];
  zeroTokenTips?: string[];
  mistakesToAvoid?: string[];
  onNavigate?: (tab: AppTab, target?: DeepNavigationTarget) => void;
  defaultOpen?: boolean;
}

export function SectionGuideBanner({
  title,
  summary,
  faqCategory,
  badge = 'Guia Operacional Detalhado',
  icon = 'document',
  steps = [],
  options = [],
  zeroTokenTips = [],
  mistakesToAvoid = [],
  onNavigate,
  defaultOpen = false,
}: SectionGuideBannerProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="rounded-2xl border border-sky-500/30 bg-sky-500/[0.06] overflow-hidden transition-all">
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex-1 min-w-[240px] flex items-start gap-3 text-left cursor-pointer"
        >
          <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0 mt-0.5">
            <AnimatedIconsax name={icon} size={18} />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--foreground)] flex items-center gap-2 flex-wrap">
              <span>{title}</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30">
                {badge}
              </span>
            </div>
            <p className="text-[11px] text-[var(--muted)] mt-0.5 leading-relaxed">{summary}</p>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('faq', { faqCategory })}
              className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-[var(--surface)] border border-[var(--border)] hover:border-sky-500/50 text-[var(--foreground)] flex items-center gap-1.5 transition cursor-pointer"
            >
              <AnimatedIconsax name="document" size={14} className="text-sky-400" />
              <span>Abrir Tutorial Completo no FAQ</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-sky-400 hover:bg-sky-500/10 flex items-center gap-1 transition cursor-pointer"
          >
            <span>{open ? 'Recolher' : 'Ver Passo a Passo'}</span>
            <span className={`inline-flex transition-transform ${open ? 'rotate-180' : ''}`}>
              <AnimatedIconsax name="arrowDown" size={14} />
            </span>
          </button>
        </div>
      </div>

      {open && (
        <div className="px-4 pb-4 pt-3 border-t border-sky-500/20 space-y-4">
          {steps.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                Passo a Passo Recomendado
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {steps.map((s, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-1"
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-sky-500/20 text-sky-300 text-[10px] font-bold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span className="text-xs font-bold text-[var(--foreground)]">{s.title}</span>
                    </div>
                    <p className="text-[11px] text-[var(--muted)] leading-relaxed">{s.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {options.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                Dicionário de Opções desta Tela
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {options.map((opt, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-xl bg-[var(--surface)]/85 border border-[var(--border)] text-[11px]"
                  >
                    <span className="font-bold text-[var(--foreground)]">{opt.term}: </span>
                    <span className="text-[var(--muted)] leading-relaxed">{opt.explanation}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(zeroTokenTips.length > 0 || mistakesToAvoid.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {zeroTokenTips.length > 0 && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-400">
                    <AnimatedIconsax name="flash" size={15} />
                    <span>Como Economizar Tokens (Modo 0-Tokens)</span>
                  </div>
                  <ul className="space-y-1 text-[11px] text-[var(--foreground)]/85 list-disc list-inside">
                    {zeroTokenTips.map((tip, i) => (
                      <li key={i} className="leading-relaxed">
                        {tip}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {mistakesToAvoid.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-400">
                    <AnimatedIconsax name="warning" size={15} />
                    <span>Erros Comuns para Evitar</span>
                  </div>
                  <ul className="space-y-1 text-[11px] text-[var(--foreground)]/85 list-disc list-inside">
                    {mistakesToAvoid.map((err, i) => (
                      <li key={i} className="leading-relaxed">
                        {err}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
