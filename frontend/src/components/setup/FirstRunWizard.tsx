import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { useTheme } from '../../context/ThemeContext';
import { api } from '../../services/api';
import type { AIProviderId, AppConfig, GroupSecurityConfig } from '../../types';
import {
  Sparkles,
  ShieldCheck,
  Moon,
  Send,
  Terminal,
  Bot,
  CheckCircle2,
  Sliders,
  Play,
  RotateCcw,
  Check,
  ChevronRight,
  Info,
  Clock,
  Key,
  ShieldAlert,
  ArrowRight,
  Eye,
  EyeOff,
  Zap,
  Sun,
  Laptop,
} from 'lucide-react';

interface FirstRunWizardProps {
  onComplete: () => Promise<void>;
  onSkip?: () => Promise<void>;
}

export const FirstRunWizard: React.FC<FirstRunWizardProps> = ({ onComplete, onSkip }) => {
  const { config, groupSecurityConfig, addToast } = useApp();
  const { theme, setTheme } = useTheme();

  // Loading states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAiOptimizing, setIsAiOptimizing] = useState(false);
  const [aiInsight, setAiInsight] = useState<string | null>(null);

  // --- CARD 1: Inteligencia Artificial ---
  const [aiEnabled, setAiEnabled] = useState(true);
  const [activeProvider, setActiveProvider] = useState<AIProviderId>(
    config?.ai?.activeProvider || 'gemini'
  );
  const [apiKey, setApiKey] = useState(
    config?.ai?.providers?.[config?.ai?.activeProvider || 'gemini']?.apiKey || ''
  );
  const [model, setModel] = useState(
    config?.ai?.providers?.[config?.ai?.activeProvider || 'gemini']?.model || 'gemini-3.8-flash'
  );
  const [showApiKey, setShowApiKey] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<{ success: boolean; message: string } | null>(null);

  // --- CARD 2: Moderacao de Grupos & Defesa ---
  const [groupModEnabled, setGroupModEnabled] = useState(
    groupSecurityConfig?.enabled ?? true
  );
  const [antiLink, setAntiLink] = useState(
    groupSecurityConfig?.antiLink?.enabled ?? true
  );
  const [antiCrash, setAntiCrash] = useState(
    groupSecurityConfig?.antiCrash?.enabled ?? true
  );
  const [antiCrashLength, setAntiCrashLength] = useState(
    groupSecurityConfig?.antiCrash?.maxMessageLength || 3500
  );
  const [botDefense, setBotDefense] = useState(
    groupSecurityConfig?.botDefense?.enabled ?? true
  );
  const [antiRaid, setAntiRaid] = useState(
    groupSecurityConfig?.botDefense?.antiRaid ?? true
  );
  const [autoRevokeLink, setAutoRevokeLink] = useState(
    groupSecurityConfig?.botDefense?.autoRevokeInviteLinkOnRaid ?? true
  );
  const [antiIntl, setAntiIntl] = useState(
    groupSecurityConfig?.antiInternational?.enabled ?? true
  );
  const [intlAction, setIntlAction] = useState<'alert_only' | 'kick'>(
    groupSecurityConfig?.antiInternational?.action || 'alert_only'
  );
  const [blacklistEnabled, setBlacklistEnabled] = useState(
    groupSecurityConfig?.blacklist?.enabled ?? true
  );
  const [badWordsEnabled, setBadWordsEnabled] = useState(
    groupSecurityConfig?.badWords?.enabled ?? false
  );

  // --- CARD 3: Modo Noturno & Horario de Funcionamento ---
  const [nightModeEnabled, setNightModeEnabled] = useState(
    groupSecurityConfig?.nightMode?.enabled ?? false
  );
  const [closeHour, setCloseHour] = useState(
    groupSecurityConfig?.nightMode?.closeHour ?? 22
  );
  const [closeMinute, setCloseMinute] = useState(
    groupSecurityConfig?.nightMode?.closeMinute ?? 0
  );
  const [openHour, setOpenHour] = useState(
    groupSecurityConfig?.nightMode?.openHour ?? 8
  );
  const [openMinute, setOpenMinute] = useState(
    groupSecurityConfig?.nightMode?.openMinute ?? 0
  );
  const [nightAnnouncements, setNightAnnouncements] = useState(
    groupSecurityConfig?.nightMode?.sendAnnouncements ?? true
  );
  const [closeMessage, setCloseMessage] = useState(
    groupSecurityConfig?.nightMode?.closeMessage ||
      'Aviso aos membros: O grupo {grupo} esta temporariamente fechado para mensagens. Desejamos uma excelente noite e descanso a todos! Amanha retornaremos com nossas atividades normalmente.'
  );
  const [openMessage, setOpenMessage] = useState(
    groupSecurityConfig?.nightMode?.openMessage ||
      'Bom dia a todos! O grupo {grupo} esta aberto. O envio de mensagens esta liberado para conversas e interacoes. Respeitem as regras e tenham um excelente dia!'
  );

  // --- CARD 4: Divulgacao & Anti-Ban ---
  const [promoEngineEnabled, setPromoEngineEnabled] = useState(true);
  const [dryRun, setDryRun] = useState(config?.safety?.dryRun ?? true);
  const [skipWithoutRules, setSkipWithoutRules] = useState(
    config?.safety?.skipGroupsWithoutRules ?? false
  );
  const [minDelay, setMinDelay] = useState(config?.safety?.minDelaySeconds || 120);
  const [maxDelay, setMaxDelay] = useState(config?.safety?.maxDelaySeconds || 300);

  // --- CARD 5: Comandos & Boas-Vindas ---
  const [adminCommandsEnabled, setAdminCommandsEnabled] = useState(
    groupSecurityConfig?.adminCommands?.enabled ?? true
  );
  const [welcomeEnabled, setWelcomeEnabled] = useState(
    groupSecurityConfig?.welcome?.enabled ?? false
  );
  const [welcomeMessage, setWelcomeMessage] = useState(
    groupSecurityConfig?.welcome?.message ||
      'Ola {nome}! Seja muito bem-vindo(a) ao grupo {grupo}. Leia a descricao para conhecer as regras e aproveite o espaco.'
  );
  const [farewellEnabled, setFarewellEnabled] = useState(
    groupSecurityConfig?.farewell?.enabled ?? false
  );
  const [farewellMessage, setFarewellMessage] = useState(
    groupSecurityConfig?.farewell?.message || '{nome} saiu do grupo.'
  );

  // Atualiza credenciais quando o provedor muda
  useEffect(() => {
    if (config?.ai?.providers?.[activeProvider]) {
      const p = config.ai.providers[activeProvider];
      setApiKey(p.apiKey || '');
      setModel(p.model || 'gemini-3.6-flash');
    }
  }, [activeProvider, config]);

  // Calibracao Inteligente com IA
  const handleAiOptimize = async () => {
    setIsAiOptimizing(true);
    setAiInsight(null);
    try {
      addToast({
        type: 'info',
        title: 'Calibrando com Inteligencia Artificial',
        message: 'A IA esta calculando as melhores praticas, mensagens e limites de protecao...',
      });

      const enabledFeatures = {
        ai: aiEnabled,
        groupSecurity: groupModEnabled,
        antiLink,
        antiCrash,
        botDefense,
        antiInternational: antiIntl,
        nightMode: nightModeEnabled,
        welcome: welcomeEnabled,
        farewell: farewellEnabled,
        dryRun,
      };

      const res = await api.optimizeSetupWithAI(enabledFeatures);
      if (res.success && res.optimized) {
        const opt = res.optimized;
        if (opt.nightModeCloseMessage) setCloseMessage(opt.nightModeCloseMessage);
        if (opt.nightModeOpenMessage) setOpenMessage(opt.nightModeOpenMessage);
        if (opt.welcomeMessage) setWelcomeMessage(opt.welcomeMessage);
        if (opt.farewellMessage) setFarewellMessage(opt.farewellMessage);
        if (opt.recommendedDelays) {
          setMinDelay(opt.recommendedDelays.minDelaySeconds || 120);
          setMaxDelay(opt.recommendedDelays.maxDelaySeconds || 300);
        }
        if (opt.recommendedAntiCrashLength) {
          setAntiCrashLength(opt.recommendedAntiCrashLength);
        }
        if (opt.explanation) {
          setAiInsight(opt.explanation);
        }

        addToast({
          type: 'success',
          title: 'Sistema Otimizado com Sucesso',
          message: 'As mensagens e parametros de seguranca foram calibrados pela IA sem emojis e com maxima protecao.',
        });
      }
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Falha na Otimizacao com IA',
        message: err.message || 'Nao foi possivel contatar o motor de IA.',
      });
    } finally {
      setIsAiOptimizing(false);
    }
  };

  // Teste rapido de conexao com a IA selecionada
  const handleTestAiConnection = async () => {
    setAiTesting(true);
    setAiTestResult(null);
    try {
      const res = await api.testAI('Responda apenas OK');
      if (res.success) {
        setAiTestResult({
          success: true,
          message: `Conexao com ${activeProvider} (${model}) confirmada com sucesso!`,
        });
      } else {
        setAiTestResult({
          success: false,
          message: res.result || 'Falha ao conectar com o modelo.',
        });
      }
    } catch (err: any) {
      setAiTestResult({
        success: false,
        message: err.message || 'Erro ao conectar.',
      });
    } finally {
      setAiTesting(false);
    }
  };

  // Salvar tudo e concluir
  const handleSaveAndComplete = async () => {
    setIsSubmitting(true);
    try {
      const appConfigPayload: Partial<AppConfig> = {
        ai: {
          activeProvider,
          providers: {
            ...(config?.ai?.providers || {}),
            [activeProvider]: {
              apiKey,
              model,
              planType: 'paid',
            },
          } as any,
        },
        safety: {
          ...(config?.safety || ({} as any)),
          dryRun,
          skipGroupsWithoutRules: skipWithoutRules,
          minDelaySeconds: minDelay,
          maxDelaySeconds: maxDelay,
        },
      };

      const groupSecurityPayload: Partial<GroupSecurityConfig> = {
        enabled: groupModEnabled,
        antiLink: {
          enabled: antiLink,
          blockWhatsappLinks: true,
          blockTelegramLinks: true,
          blockAllLinks: false,
          action: 'delete_and_warn',
          maxWarningsBeforeKick: 3,
        },
        antiCrash: {
          enabled: antiCrash,
          maxMessageLength: antiCrashLength,
          action: 'delete_and_kick',
        },
        botDefense: {
          enabled: botDefense,
          antiRaid,
          kickVirtualVoip: false,
          maxJoinsWindowSeconds: 20,
          maxJoinsThreshold: 4,
          autoRevokeInviteLinkOnRaid: autoRevokeLink,
        },
        antiInternational: {
          enabled: antiIntl,
          allowedCountryCodes: ['55'],
          action: intlAction,
          customAlertMessage: 'Aviso de Seguranca: Numero com DDI internacional ingressou no grupo.',
        },
        blacklist: {
          enabled: blacklistEnabled,
          blockedNumbers: groupSecurityConfig?.blacklist?.blockedNumbers || [],
          action: 'kick_only',
        },
        badWords: {
          enabled: badWordsEnabled,
          words: groupSecurityConfig?.badWords?.words || ['pix falso', 'hack', 'conteudo adulto', 'renda urgente'],
          action: 'delete_and_warn',
        },
        nightMode: {
          enabled: nightModeEnabled,
          closeHour,
          closeMinute,
          openHour,
          openMinute,
          sendAnnouncements: nightAnnouncements,
          closeMessage,
          openMessage,
          managedGroupIds: groupSecurityConfig?.nightMode?.managedGroupIds || [],
        },
        adminCommands: {
          enabled: adminCommandsEnabled,
          prefix: '!',
        },
        welcome: {
          enabled: welcomeEnabled,
          message: welcomeMessage,
        },
        farewell: {
          enabled: farewellEnabled,
          message: farewellMessage,
        },
      };

      await api.completeSetup({
        appConfig: appConfigPayload,
        groupSecurityConfig: groupSecurityPayload,
      });

      addToast({
        type: 'success',
        title: 'Configuracao Concluida',
        message: 'O sistema foi configurado com sucesso e esta pronto para operacao.',
      });

      await onComplete();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Erro ao Salvar',
        message: err.message || 'Nao foi possivel salvar as configuracoes.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Componente Switch reutilizavel
  const ToggleSwitch: React.FC<{
    checked: boolean;
    onChange: (val: boolean) => void;
    label?: string;
    description?: string;
    disabled?: boolean;
  }> = ({ checked, onChange, label, description, disabled = false }) => (
    <div className="flex items-center justify-between gap-4 py-2">
      {label && (
        <div className="flex-1">
          <span className="text-sm font-semibold text-slate-200 block">{label}</span>
          {description && <span className="text-xs text-slate-400 block mt-0.5">{description}</span>}
        </div>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-emerald-500/50 ${
          disabled ? 'opacity-40 cursor-not-allowed bg-slate-300 dark:bg-slate-800' : checked ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-800'
        }`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-10 px-4 sm:px-6 lg:px-8 transition-colors duration-200">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Top Header Card */}
        <div className="relative overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-gradient-to-b dark:from-slate-900 dark:to-slate-950 p-6 sm:p-8 shadow-xl dark:shadow-2xl">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs font-semibold tracking-wide uppercase">
                <Sparkles className="w-3.5 h-3.5" />
                Assistente de Primeiro Acesso
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                Configuracao Inicial do Sistema
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
                Ative ou desative os modulos de protecao, moderacao e automacao atraves das chaves abaixo.
                Se mantiver a Inteligencia Artificial ativa, ela calibra todos os parametros de seguranca de forma ideal.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
              {/* Seletor de Tema */}
              <div className="flex items-center justify-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/80 p-1">
                <button
                  type="button"
                  onClick={() => setTheme('light')}
                  className={`flex h-8 w-8 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                    theme === 'light'
                      ? 'bg-white text-amber-600 shadow-sm border border-slate-200/80'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                  title="Modo Claro"
                >
                  <Sun className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setTheme('dark')}
                  className={`flex h-8 w-8 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                    theme === 'dark'
                      ? 'bg-slate-800 text-cyan-300 shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                  title="Modo Escuro"
                >
                  <Moon className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setTheme('system')}
                  className={`flex h-8 w-8 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                    theme === 'system'
                      ? 'bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-sm border border-slate-200/80 dark:border-transparent'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                  title="Automatico (Sistema)"
                >
                  <Laptop className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleAiOptimize}
                disabled={isAiOptimizing}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-semibold text-sm hover:from-emerald-500 hover:to-teal-500 transition-all shadow-lg shadow-emerald-950/50 disabled:opacity-50 cursor-pointer"
              >
                <Zap className={`w-4 h-4 ${isAiOptimizing ? 'animate-spin' : ''}`} />
                {isAiOptimizing ? 'Calibrando com IA...' : 'Calibrar Tudo com IA'}
              </button>
            </div>
          </div>

          {/* AI Insight Box if available */}
          {aiInsight && (
            <div className="mt-6 rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-4 text-xs text-emerald-300 flex items-start gap-3">
              <Info className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
              <div>
                <strong className="block text-emerald-200 font-semibold mb-1">
                  Parecer do Consultor de Inteligencia Artificial:
                </strong>
                <p className="leading-relaxed">{aiInsight}</p>
              </div>
            </div>
          )}
        </div>

        {/* CARD 1: Inteligencia Artificial */}
        <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-6 sm:p-7 shadow-lg space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-800/80">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">Inteligencia Artificial &amp; Motor Cognitivo</h2>
                <p className="text-xs text-slate-400">
                  Responsavel por auditoria de regras de compliance, deteccao de restricoes e copywriting.
                </p>
              </div>
            </div>
            <ToggleSwitch
              checked={aiEnabled}
              onChange={setAiEnabled}
            />
          </div>

          {aiEnabled ? (
            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Provedor de IA
                  </label>
                  <select
                    value={activeProvider}
                    onChange={(e) => setActiveProvider(e.target.value as AIProviderId)}
                    className="w-full rounded-2xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-200 focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="gemini">Google Gemini (Recomendado - 3.6 Flash)</option>
                    <option value="openai">OpenAI ChatGPT (GPT-4o mini)</option>
                    <option value="anthropic">Anthropic Claude (Claude 3.7 Sonnet)</option>
                    <option value="deepseek">DeepSeek AI (DeepSeek-V3)</option>
                    <option value="groq">Groq Cloud (LLaMA 3.3 70B)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Modelo de Inferencia
                  </label>
                  <select
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="w-full rounded-2xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-200 focus:border-emerald-500 focus:outline-none"
                  >
                    {activeProvider === 'gemini' && (
                      <>
                        <option value="gemini-3.8-flash">Gemini 3.8 Flash (Pago - Recomendado)</option>
                        <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (Gratis - AI Studio)</option>
                        <option value="gemini-3.1-pro">Gemini 3.1 Pro (Raciocinio Avancado)</option>
                        <option value="gemini-3.1-ultra">Gemini 3.1 Ultra (Capacidade Maxima)</option>
                        <option value="gemini-4-pro">Gemini 4 Pro (Nova Geracao)</option>
                        <option value="gemini-4-ultra">Gemini 4 Ultra (Flagship Supremo)</option>
                      </>
                    )}
                    {activeProvider === 'openai' && (
                      <>
                        <option value="gpt-4o-mini">GPT-4o mini (Recomendado)</option>
                        <option value="gpt-4o">GPT-4o Flagship</option>
                        <option value="o3-mini">o3-mini</option>
                      </>
                    )}
                    {activeProvider === 'anthropic' && (
                      <>
                        <option value="claude-3-7-sonnet-20250219">Claude 3.7 Sonnet (Recomendado)</option>
                        <option value="claude-3-5-sonnet-20241022">Claude 3.5 Sonnet</option>
                        <option value="claude-3-5-haiku-20241022">Claude 3.5 Haiku</option>
                      </>
                    )}
                    {activeProvider === 'deepseek' && (
                      <>
                        <option value="deepseek-chat">DeepSeek-V3 (Recomendado)</option>
                        <option value="deepseek-reasoner">DeepSeek-R1 (Reasoner)</option>
                      </>
                    )}
                    {activeProvider === 'groq' && (
                      <>
                        <option value="llama-3.3-70b-versatile">Llama 3.3 70B (Recomendado)</option>
                        <option value="llama-3.1-8b-instant">Llama 3.1 8B Instant</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Chave de API (Token Secreto)
                </label>
                <div className="relative">
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="Cole sua API Key aqui..."
                    className="w-full rounded-2xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-200 focus:border-emerald-500 focus:outline-none pr-24"
                  />
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setShowApiKey(!showApiKey)}
                      className="p-1.5 text-slate-400 hover:text-slate-200"
                    >
                      {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={handleTestAiConnection}
                      disabled={aiTesting}
                      className="px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 font-medium transition-colors"
                    >
                      {aiTesting ? '...' : 'Testar'}
                    </button>
                  </div>
                </div>
              </div>

              {aiTestResult && (
                <div
                  className={`p-3 rounded-2xl border text-xs flex items-center gap-2 ${
                    aiTestResult.success
                      ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-300'
                      : 'bg-rose-950/20 border-rose-500/30 text-rose-300'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{aiTestResult.message}</span>
                </div>
              )}

              <div className="p-3.5 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 text-xs text-emerald-400/90 leading-relaxed">
                <strong>Vantagem Ativa:</strong> Com a IA ligada, as outras secoes do sistema (regras de postagem, moderacao, horario noturno e boas-vindas) sao calibradas com garantia de zero emojis e maxima protecao de conta.
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400">
              Chave de IA desativada. O sistema funcionara em modo manual sem analise cognitiva de regras de grupos.
            </div>
          )}
        </div>

        {/* CARD 2: Moderacao de Grupos & Seguranca Defensiva */}
        <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-6 sm:p-7 shadow-lg space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-800/80">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-blue-500/10 border border-blue-500/30 text-blue-400">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">Moderacao de Grupos &amp; Seguranca Defensiva</h2>
                <p className="text-xs text-slate-400">
                  Proteja os grupos onde voce e administrador contra travas, invasoes em massa, spam e golpes.
                </p>
              </div>
            </div>
            <ToggleSwitch
              checked={groupModEnabled}
              onChange={setGroupModEnabled}
            />
          </div>

          {groupModEnabled ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              {/* Anti-Link */}
              <div className="p-4 rounded-2xl border border-slate-800/90 bg-slate-950/60 flex flex-col justify-between gap-3">
                <ToggleSwitch
                  checked={antiLink}
                  onChange={setAntiLink}
                  label="Bloqueio Anti-Link"
                  description="Apaga automaticamente links de outros grupos ou canais enviados por participantes."
                />
              </div>

              {/* Anti-Crash */}
              <div className="p-4 rounded-2xl border border-slate-800/90 bg-slate-950/60 flex flex-col justify-between gap-3">
                <ToggleSwitch
                  checked={antiCrash}
                  onChange={setAntiCrash}
                  label="Protecao Anti-Crash / Trava-Zap"
                  description={`Expulsa membros que enviarem textos com mais de ${antiCrashLength} caracteres maliciosos.`}
                />
              </div>

              {/* Bot Defense & Anti-Raid */}
              <div className="p-4 rounded-2xl border border-slate-800/90 bg-slate-950/60 flex flex-col justify-between gap-3">
                <ToggleSwitch
                  checked={botDefense}
                  onChange={setBotDefense}
                  label="Defesa Anti-Raid &amp; Anti-Bot"
                  description="Detecta entradas massivas de perfis fakes e protege a integridade do grupo."
                />
                {botDefense && (
                  <div className="pt-2 border-t border-slate-850 flex items-center justify-between text-xs text-slate-300">
                    <span>Revogar link de convite em ataque:</span>
                    <input
                      type="checkbox"
                      checked={autoRevokeLink}
                      onChange={(e) => setAutoRevokeLink(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-700 bg-slate-800 text-emerald-500 cursor-pointer"
                    />
                  </div>
                )}
              </div>

              {/* DDI Internacional */}
              <div className="p-4 rounded-2xl border border-slate-800/90 bg-slate-950/60 flex flex-col justify-between gap-3">
                <ToggleSwitch
                  checked={antiIntl}
                  onChange={setAntiIntl}
                  label="Filtro de DDI Internacional"
                  description="Monitora a entrada de numeros estrangeiros fora do Brasil (+55) para prevencao de golpes."
                />
                {antiIntl && (
                  <div className="pt-2 border-t border-slate-850 flex items-center justify-between text-xs text-slate-300">
                    <span>Acao ao detectar:</span>
                    <select
                      value={intlAction}
                      onChange={(e) => setIntlAction(e.target.value as any)}
                      className="rounded-xl border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-slate-200"
                    >
                      <option value="alert_only">Alertar no Grupo</option>
                      <option value="kick">Expulsar Automaticamente</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Lista Negra */}
              <div className="p-4 rounded-2xl border border-slate-800/90 bg-slate-950/60 flex flex-col justify-between gap-3">
                <ToggleSwitch
                  checked={blacklistEnabled}
                  onChange={setBlacklistEnabled}
                  label="Lista Negra Automatica"
                  description="Bloqueia instantaneamente qualquer numero ja banido ou cadastrado na lista negra."
                />
              </div>

              {/* Palavras Proibidas */}
              <div className="p-4 rounded-2xl border border-slate-800/90 bg-slate-950/60 flex flex-col justify-between gap-3">
                <ToggleSwitch
                  checked={badWordsEnabled}
                  onChange={setBadWordsEnabled}
                  label="Filtro Anti-Golpes &amp; Palavroes"
                  description="Apaga mensagens contendo termos de estelionato (ex: pix falso, renda facil, hack)."
                />
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400">
              Moderacao desativada. O bot nao realizara acoes defensivas nem apagara mensagens em seus grupos.
            </div>
          )}
        </div>

        {/* CARD 3: Modo Noturno & Horario de Funcionamento */}
        <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-6 sm:p-7 shadow-lg space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-800/80">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 text-indigo-400">
                <Moon className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">Modo Noturno &amp; Horario de Funcionamento</h2>
                <p className="text-xs text-slate-400">
                  Feche o grupo automaticamente a noite para evitar bagunca e reabra de manha com mensagem de bom dia.
                </p>
              </div>
            </div>
            <ToggleSwitch
              checked={nightModeEnabled}
              onChange={setNightModeEnabled}
            />
          </div>

          {nightModeEnabled ? (
            <div className="space-y-4 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl border border-slate-800 bg-slate-950/60 space-y-2">
                  <label className="block text-xs font-semibold text-slate-300">
                    Horario de Fechamento (Silenciar Grupo)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={closeHour}
                      onChange={(e) => setCloseHour(Number(e.target.value))}
                      className="w-16 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-center text-sm text-slate-200"
                    />
                    <span className="text-slate-500">:</span>
                    <input
                      type="number"
                      min={0}
                      max={59}
                      value={closeMinute}
                      onChange={(e) => setCloseMinute(Number(e.target.value))}
                      className="w-16 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-center text-sm text-slate-200"
                    />
                    <span className="text-xs text-slate-400 ml-2">Horario de Brasilia</span>
                  </div>
                </div>

                <div className="p-4 rounded-2xl border border-slate-800 bg-slate-950/60 space-y-2">
                  <label className="block text-xs font-semibold text-slate-300">
                    Horario de Reabertura (Liberar Mensagens)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={openHour}
                      onChange={(e) => setOpenHour(Number(e.target.value))}
                      className="w-16 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-center text-sm text-slate-200"
                    />
                    <span className="text-slate-500">:</span>
                    <input
                      type="number"
                      min={0}
                      max={59}
                      value={openMinute}
                      onChange={(e) => setOpenMinute(Number(e.target.value))}
                      className="w-16 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-center text-sm text-slate-200"
                    />
                    <span className="text-xs text-slate-400 ml-2">Horario de Brasilia</span>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-2xl border border-slate-800 bg-slate-950/60">
                <ToggleSwitch
                  checked={nightAnnouncements}
                  onChange={setNightAnnouncements}
                  label="Enviar Comunicado Oficial nos Grupos"
                  description="Envia aviso educado antes de trancar e logo apos abrir o grupo."
                />
              </div>

              {nightAnnouncements && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Mensagem de Fechamento Noturno
                    </label>
                    <textarea
                      rows={3}
                      value={closeMessage}
                      onChange={(e) => setCloseMessage(e.target.value)}
                      className="w-full rounded-2xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Mensagem de Abertura Matutina
                    </label>
                    <textarea
                      rows={3}
                      value={openMessage}
                      onChange={(e) => setOpenMessage(e.target.value)}
                      className="w-full rounded-2xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400">
              Modo noturno desativado. Os grupos ficarao abertos de forma ininterrupta.
            </div>
          )}
        </div>

        {/* CARD 4: Divulgacao, Delays & Anti-Ban */}
        <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-6 sm:p-7 shadow-lg space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-800/80">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
                <Send className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">Divulgacao Inteligente &amp; Protecao Anti-Ban</h2>
                <p className="text-xs text-slate-400">
                  Parametros que garantem que sua conta de WhatsApp nunca sofra bloqueios ou denuncias por spam.
                </p>
              </div>
            </div>
            <ToggleSwitch
              checked={promoEngineEnabled}
              onChange={setPromoEngineEnabled}
            />
          </div>

          {promoEngineEnabled ? (
            <div className="space-y-4 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl border border-slate-800 bg-slate-950/60">
                  <ToggleSwitch
                    checked={dryRun}
                    onChange={setDryRun}
                    label="Modo Simulacao Segura (Dry Run)"
                    description="Executa toda a analise de regras e fila sem disparar mensagem real no WhatsApp."
                  />
                </div>

                <div className="p-4 rounded-2xl border border-slate-800 bg-slate-950/60">
                  <ToggleSwitch
                    checked={skipWithoutRules}
                    onChange={setSkipWithoutRules}
                    label="Pular Grupos Sem Regras Claras"
                    description="Evita enviar mensagens em grupos que nao possuem descricao explicita."
                  />
                </div>
              </div>

              <div className="p-4 rounded-2xl border border-slate-800 bg-slate-950/60 space-y-3">
                <label className="block text-xs font-semibold text-slate-300">
                  Intervalo Humanizado entre Mensagens (Segundos)
                </label>
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
                  <div className="flex items-center gap-2">
                    <span>Minimo:</span>
                    <input
                      type="number"
                      min={30}
                      max={600}
                      value={minDelay}
                      onChange={(e) => setMinDelay(Number(e.target.value))}
                      className="w-20 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-center text-sm text-slate-200"
                    />
                    <span>segundos</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span>Maximo:</span>
                    <input
                      type="number"
                      min={60}
                      max={1200}
                      value={maxDelay}
                      onChange={(e) => setMaxDelay(Number(e.target.value))}
                      className="w-20 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-center text-sm text-slate-200"
                    />
                    <span>segundos</span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  Recomendacao de seguranca da Meta: intervalos entre 120s e 300s simulam comportamento humano com precisao.
                </p>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400">
              Motor de divulgacao desativado. O sistema atuara exclusivamente como bot administrativo.
            </div>
          )}
        </div>

        {/* CARD 5: Comandos de Administracao & Boas-Vindas */}
        <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-6 sm:p-7 shadow-lg space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-800/80">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-purple-500/10 border border-purple-500/30 text-purple-400">
                <Terminal className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">Comandos no Chat &amp; Interacoes</h2>
                <p className="text-xs text-slate-400">
                  Controle seu bot enviando comandos diretamente no chat dos grupos ou recepcao automatica.
                </p>
              </div>
            </div>
            <ToggleSwitch
              checked={adminCommandsEnabled}
              onChange={setAdminCommandsEnabled}
            />
          </div>

          <div className="space-y-4 pt-1">
            <div className="p-4 rounded-2xl border border-slate-800 bg-slate-950/60">
              <ToggleSwitch
                checked={adminCommandsEnabled}
                onChange={setAdminCommandsEnabled}
                label="Comandos de Administracao no Chat"
                description="Permite usar !fechar, !abrir, !aviso, !regras, !ban e !warn nos grupos administrados."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl border border-slate-800 bg-slate-950/60 space-y-2">
                <ToggleSwitch
                  checked={welcomeEnabled}
                  onChange={setWelcomeEnabled}
                  label="Mensagem de Boas-Vindas"
                  description="Recepcione novos membros no momento da entrada."
                />
                {welcomeEnabled && (
                  <textarea
                    rows={2}
                    value={welcomeMessage}
                    onChange={(e) => setWelcomeMessage(e.target.value)}
                    className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200 focus:border-purple-500 focus:outline-none mt-2"
                  />
                )}
              </div>

              <div className="p-4 rounded-2xl border border-slate-800 bg-slate-950/60 space-y-2">
                <ToggleSwitch
                  checked={farewellEnabled}
                  onChange={setFarewellEnabled}
                  label="Mensagem de Despedida"
                  description="Notifique saidas de participantes."
                />
                {farewellEnabled && (
                  <textarea
                    rows={2}
                    value={farewellMessage}
                    onChange={(e) => setFarewellMessage(e.target.value)}
                    className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200 focus:border-purple-500 focus:outline-none mt-2"
                  />
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Actions Card */}
        <div className="rounded-3xl border border-slate-800 bg-gradient-to-r from-slate-900 via-slate-900 to-slate-950 p-6 shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-xs text-slate-400">
            Voce podera alterar qualquer uma dessas opcoes a qualquer momento na aba{' '}
            <strong className="text-slate-200">Configuracoes</strong> ou no modulo de administracao.
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            {onSkip && (
              <button
                type="button"
                onClick={onSkip}
                disabled={isSubmitting}
                className="flex-1 sm:flex-none px-5 py-3 rounded-2xl border border-slate-800 bg-slate-950 hover:bg-slate-800 text-slate-300 font-semibold text-sm transition-colors cursor-pointer"
              >
                Pular
              </button>
            )}

            <button
              type="button"
              onClick={handleSaveAndComplete}
              disabled={isSubmitting}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition-all shadow-xl shadow-emerald-950/60 disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? (
                'Salvando...'
              ) : (
                <>
                  <span>Concluir e Ingressar no Painel</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
