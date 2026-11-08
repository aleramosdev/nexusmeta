import React, { useState, useEffect } from 'react';
import { Shield, Cookie, X, Check, Sliders, Lock } from 'lucide-react';

interface CookiePreferences {
  essential: boolean;
  preferences: boolean;
  analytics: boolean;
  answeredAt: string;
}

interface CookieConsentBannerProps {
  onOpenLegalModal: (tab?: string) => void;
}

export const CookieConsentBanner: React.FC<CookieConsentBannerProps> = ({ onOpenLegalModal }) => {
  const [isVisible, setIsVisible] = useState(false);
  const [showPreferences, setShowPreferences] = useState(false);
  const [prefAnalytics, setPrefAnalytics] = useState(false);
  const [prefPreferences, setPrefPreferences] = useState(true);

  useEffect(() => {
    const saved = localStorage.getItem('bot_cookie_consent');
    if (!saved) {
      // Pequeno atraso para aparicao suave
      const timer = setTimeout(() => setIsVisible(true), 1200);
      return () => clearTimeout(timer);
    }
  }, []);

  const saveConsent = (prefs: CookiePreferences) => {
    localStorage.setItem('bot_cookie_consent', JSON.stringify(prefs));
    setIsVisible(false);
    setShowPreferences(false);
  };

  const handleAcceptAll = () => {
    saveConsent({
      essential: true,
      preferences: true,
      analytics: true,
      answeredAt: new Date().toISOString(),
    });
  };

  const handleAcceptEssentialOnly = () => {
    saveConsent({
      essential: true,
      preferences: false,
      analytics: false,
      answeredAt: new Date().toISOString(),
    });
  };

  const handleSaveCustom = () => {
    saveConsent({
      essential: true,
      preferences: prefPreferences,
      analytics: prefAnalytics,
      answeredAt: new Date().toISOString(),
    });
  };

  if (!isVisible) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 md:left-6 md:right-auto md:max-w-xl z-50 animate-fadeIn">
      <div className="rounded-3xl border border-slate-700/80 bg-slate-900/95 p-5 shadow-2xl backdrop-blur-2xl text-slate-200">
        {!showPreferences ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                <Cookie className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <span>Privacidade &amp; Cookies em Conformidade com a LGPD</span>
                </h4>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Utilizamos cookies e armazenamento local exclusivamente para manter sua sessao de autenticacao segura, proteger contra ataques e memorizar suas preferencias de navegacao. Nao utilizamos scripts de rastreamento invasivo ou venda de dados para terceiros.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => onOpenLegalModal('privacy')}
                className="text-[11px] text-cyan-400 hover:text-cyan-300 underline underline-offset-2"
              >
                Ler Politica de Privacidade
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowPreferences(true)}
                  className="rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 transition-colors"
                >
                  Personalizar
                </button>
                <button
                  type="button"
                  onClick={handleAcceptEssentialOnly}
                  className="rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 transition-colors"
                >
                  Apenas Essenciais
                </button>
                <button
                  type="button"
                  onClick={handleAcceptAll}
                  className="rounded-xl bg-cyan-600 hover:bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-white shadow-lg shadow-cyan-900/30 transition-colors"
                >
                  Aceitar Todos
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <Sliders className="h-4 w-4 text-cyan-400" />
                <h4 className="text-xs font-bold text-slate-100">Personalizar Preferencias de Cookies</h4>
              </div>
              <button
                type="button"
                onClick={() => setShowPreferences(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between rounded-xl bg-slate-950/60 p-3 border border-slate-800">
                <div className="space-y-0.5">
                  <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                    <Lock className="h-3 w-3 text-emerald-400" />
                    <span>Cookies Estritamente Necessarios (Obrigatorios)</span>
                  </span>
                  <p className="text-[11px] text-slate-400">
                    Sessao autenticada, tokens JWT anti-CSRF e seguranca contra invasao. Nao podem ser desligados.
                  </p>
                </div>
                <span className="rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold px-2 py-0.5">
                  Sempre Ativos
                </span>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-slate-950/60 p-3 border border-slate-800">
                <div className="space-y-0.5">
                  <span className="font-semibold text-slate-200">Preferencias de Interface</span>
                  <p className="text-[11px] text-slate-400">
                    Memorizacao de tema claro/escuro e filtros selecionados nas tabelas.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={prefPreferences}
                  onChange={(e) => setPrefPreferences(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-700 bg-slate-800 text-cyan-500 focus:ring-0 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between rounded-xl bg-slate-950/60 p-3 border border-slate-800">
                <div className="space-y-0.5">
                  <span className="font-semibold text-slate-200">Metricas de Desempenho Local</span>
                  <p className="text-[11px] text-slate-400">
                    Contadores de tempo de resposta da API armazenados unicamente no seu navegador.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={prefAnalytics}
                  onChange={(e) => setPrefAnalytics(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-700 bg-slate-800 text-cyan-500 focus:ring-0 cursor-pointer"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowPreferences(false)}
                className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-300"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={handleSaveCustom}
                className="rounded-xl bg-cyan-600 hover:bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-white"
              >
                Salvar Minhas Escolhas
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
