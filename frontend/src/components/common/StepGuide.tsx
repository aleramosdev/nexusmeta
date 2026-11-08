import React, { useState } from 'react';
import { InfoCircle, ArrowDown2, TickCircle } from 'iconsax-react';

export interface StepGuideProps {
  title: string;
  subtitle?: string;
  description?: string;
  steps: {
    number?: number;
    title: string;
    description: string;
  }[];
  tip?: string;
  defaultOpen?: boolean;
}

export const StepGuide: React.FC<StepGuideProps> = ({
  title,
  subtitle,
  description,
  steps,
  tip,
  defaultOpen = false,
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const displaySubtitle = subtitle || description;

  return (
    <div className="mb-6 rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.02] backdrop-blur-md transition-all duration-200">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center justify-between p-3.5 sm:p-4 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.02] rounded-2xl transition-colors cursor-pointer"
        aria-expanded={isOpen}
      >
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/12 text-[var(--accent)]">
            <InfoCircle size="18" variant="Bulk" className="iconsax-animated" />
          </div>
          <div>
            <h4 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 leading-tight">
              {title}
            </h4>
            {displaySubtitle && (
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                {displaySubtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent)] shrink-0 ml-2">
          <span className="hidden sm:inline">{isOpen ? 'Ocultar orientações' : 'Como usar esta tela'}</span>
          <ArrowDown2 size="14" className={`transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {isOpen && (
        <div className="border-t border-black/[0.05] dark:border-white/[0.06] p-4 sm:p-5 pt-3 animate-in fade-in duration-200">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
            {steps.map((s, idx) => (
              <div
                key={s.number ?? idx}
                className="flex flex-col gap-1.5 rounded-xl border border-black/[0.05] dark:border-white/[0.06] bg-white dark:bg-[#14161d] p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
              >
                <div className="flex items-center gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)]/15 text-[10px] font-bold text-[var(--accent)]">
                    {s.number ?? idx + 1}
                  </span>
                  <strong className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {s.title}
                  </strong>
                </div>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {s.description}
                </p>
              </div>
            ))}
          </div>

          {tip && (
            <div className="mt-3.5 flex items-start gap-2.5 rounded-xl border border-[var(--accent)]/20 bg-[var(--accent)]/[0.06] p-3 text-xs text-slate-800 dark:text-slate-200">
              <TickCircle size="16" variant="Bulk" className="shrink-0 text-[var(--accent)] mt-0.5 iconsax-animated" />
              <span className="leading-relaxed">{tip}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
