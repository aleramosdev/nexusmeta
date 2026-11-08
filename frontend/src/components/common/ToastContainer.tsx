import React from 'react';
import { useApp } from '../../context/AppContext';
import { CheckCircle2, AlertTriangle, AlertCircle, Info, X } from 'lucide-react';

export const ToastContainer: React.FC = () => {
  const { toasts, removeToast } = useApp();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
    >
      {toasts.map((t) => {
        let iconColor = 'text-emerald-600 dark:text-emerald-400';
        let Icon = CheckCircle2;

        if (t.type === 'error') {
          Icon = AlertCircle;
          iconColor = 'text-rose-600 dark:text-rose-400';
        } else if (t.type === 'warn') {
          Icon = AlertTriangle;
          iconColor = 'text-amber-600 dark:text-amber-400';
        } else if (t.type === 'info') {
          Icon = Info;
          iconColor = 'text-cyan-600 dark:text-cyan-400';
        }

        return (
          <div
            key={t.id}
            role="status"
            className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-black/[0.08] dark:border-white/[0.1] bg-white/92 dark:bg-[#161820]/92 p-3.5 shadow-[0_8px_30px_rgba(0,0,0,0.12)] backdrop-blur-2xl transition-all duration-200 animate-in fade-in slide-in-from-bottom-2"
          >
            <Icon className={`h-4.5 w-4.5 shrink-0 ${iconColor} mt-0.5`} />
            <div className="flex-1 min-w-0 pr-1">
              <h5 className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-tight">
                {t.title}
              </h5>
              <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                {t.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => removeToast(t.id)}
              className="p-1 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
              aria-label="Dispensar notificação"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
