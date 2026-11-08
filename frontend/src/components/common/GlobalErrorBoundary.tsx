import React, { Component, ErrorInfo, ReactNode } from 'react';
import { Danger, Refresh, ShieldTick } from 'iconsax-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class GlobalErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error caught by GlobalErrorBoundary:', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleReset = () => {
    localStorage.removeItem('bot_active_tab');
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full flex items-center justify-center p-4 bg-slate-50 dark:bg-[#090a0f] text-slate-900 dark:text-slate-100">
          <div className="w-full max-w-md rounded-2xl border border-black/[0.08] dark:border-white/[0.1] bg-white/95 dark:bg-[#141620]/95 p-6 sm:p-8 shadow-2xl backdrop-blur-2xl text-center space-y-4">
            <div className="flex h-12 w-12 mx-auto items-center justify-center rounded-2xl bg-rose-500/15 text-rose-500 border border-rose-500/25">
              <Danger size="26" variant="Bulk" className="iconsax-animated" />
            </div>

            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Recuperação Automática do Painel
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Uma inconsistência visual foi contida com segurança para proteger seus dados.
              </p>
            </div>

            {this.state.error?.message && (
              <div className="p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.05] dark:border-white/[0.06] text-[11px] font-mono text-slate-600 dark:text-slate-400 text-left overflow-x-auto max-h-24">
                {this.state.error.message}
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={this.handleReload}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs py-2.5 px-4 shadow-sm transition-all cursor-pointer"
              >
                <Refresh size="14" variant="Bulk" className="iconsax-animated" />
                <span>Recarregar Painel</span>
              </button>

              <button
                type="button"
                onClick={this.handleReset}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-black/[0.08] dark:border-white/[0.1] bg-black/[0.04] dark:bg-white/[0.06] text-slate-700 dark:text-slate-300 font-medium text-xs py-2.5 px-4 transition-all cursor-pointer"
              >
                <ShieldTick size="14" variant="Bulk" className="iconsax-animated" />
                <span>Restaurar Início</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
