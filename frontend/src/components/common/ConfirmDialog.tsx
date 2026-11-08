import React, { useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { AlertTriangle, AlertCircle, X, CheckCircle2, Trash2 } from 'lucide-react';
import { HeroButton } from '../ui';

export const ConfirmDialog: React.FC = () => {
  const { confirmDialog, closeConfirm } = useApp();

  useEffect(() => {
    if (!confirmDialog.isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmDialog.onCancel) confirmDialog.onCancel();
        closeConfirm();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmDialog, closeConfirm]);

  if (!confirmDialog.isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-md animate-in fade-in duration-200"
      onClick={() => {
        if (confirmDialog.onCancel) confirmDialog.onCancel();
        closeConfirm();
      }}
    >
      <div
        className="relative w-full max-w-md rounded-2xl border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#161820] p-6 shadow-2xl backdrop-blur-2xl animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
      >
        <button
          type="button"
          onClick={() => {
            if (confirmDialog.onCancel) confirmDialog.onCancel();
            closeConfirm();
          }}
          className="absolute top-4 right-4 p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
          aria-label="Fechar"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-start gap-4">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              confirmDialog.isDanger
                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
            }`}
          >
            {confirmDialog.isDanger ? (
              <AlertCircle className="h-5 w-5" />
            ) : (
              <AlertTriangle className="h-5 w-5" />
            )}
          </div>
          <div className="flex-1 pr-6">
            <h3
              id="confirm-dialog-title"
              className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {confirmDialog.title}
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {confirmDialog.message}
            </p>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <HeroButton
            variant="secondary"
            size="md"
            onClick={() => {
              if (confirmDialog.onCancel) confirmDialog.onCancel();
              closeConfirm();
            }}
            className="gap-1.5"
          >
            <X className="h-3.5 w-3.5" />
            <span>{confirmDialog.cancelLabel || 'Cancelar'}</span>
          </HeroButton>

          <HeroButton
            variant={confirmDialog.isDanger ? 'danger' : 'primary'}
            size="md"
            onClick={() => {
              confirmDialog.onConfirm();
              closeConfirm();
            }}
            className="gap-1.5"
          >
            {confirmDialog.isDanger ? (
              <Trash2 className="h-3.5 w-3.5" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            <span>{confirmDialog.confirmLabel || 'Confirmar'}</span>
          </HeroButton>
        </div>
      </div>
    </div>
  );
};
