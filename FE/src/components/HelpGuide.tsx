import React, { useState } from 'react';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';

export interface GuideStep {
  title: string;
  detail: string;
}

export interface GuideOptionDoc {
  term: string;
  explanation: string;
}

interface GuideBannerProps {
  title: string;
  summary: string;
  steps?: GuideStep[];
  options?: GuideOptionDoc[];
  tip?: string;
  defaultOpen?: boolean;
}

export function GuideBanner({
  title,
  summary,
  steps = [],
  options = [],
  tip,
  defaultOpen = false,
}: GuideBannerProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="rounded-2xl border border-sky-500/30 bg-sky-500/[0.06] overflow-hidden transition-all">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-sky-500/[0.06] transition"
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0 mt-0.5">
            <AnimatedIconsax name="magic" size={18} />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--foreground)] flex items-center gap-2 flex-wrap">
              <span>{title}</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30">
                Guia Explicativo
              </span>
            </div>
            <p className="text-[11px] text-[var(--muted)] mt-0.5 leading-relaxed">{summary}</p>
          </div>
        </div>
        <span className="text-[11px] font-semibold text-sky-400 shrink-0 flex items-center gap-1">
          <span>{open ? 'Ocultar guia' : 'Ver passo a passo'}</span>
          <span className={`inline-flex transition-transform ${open ? 'rotate-180' : ''}`}>
            <AnimatedIconsax name="arrowDown" size={14} />
          </span>
        </span>
      </button>

      {open && (
        <div className="px-4 pb-4 pt-2 border-t border-sky-500/20 space-y-4">
          {steps.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                O que você deve fazer (Passo a Passo)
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
                Significado de cada função e opção desta página
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {options.map((opt, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-xl bg-[var(--surface)]/80 border border-[var(--border)] text-[11px]"
                  >
                    <span className="font-bold text-[var(--foreground)]">{opt.term}: </span>
                    <span className="text-[var(--muted)] leading-relaxed">{opt.explanation}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tip && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-[11px] text-amber-200/90">
              <AnimatedIconsax name="magic" size={16} className="text-amber-400 shrink-0 mt-0.5" />
              <div>
                <strong className="text-amber-300">Dica importante: </strong>
                {tip}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function FieldHelp({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">{children}</p>;
}
