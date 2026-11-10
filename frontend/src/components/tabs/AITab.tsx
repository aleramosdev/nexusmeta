import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { api } from '../../services/api';
import { StepGuide } from '../common/StepGuide';
import { HeroCard } from '../ui/HeroCard';
import { HeroBadge } from '../ui/HeroBadge';
import { HeroButton } from '../ui/HeroButton';
import { HeroSegmentedControl } from '../ui/HeroSegmentedControl';
import type { AIProviderId } from '../../types';
import { Bot, Key, Sparkles, CheckCircle2, Play, Cpu, ShieldCheck, ExternalLink, RefreshCw, BrainCircuit } from 'lucide-react';
import { MediaHashManager } from '../ai/MediaHashManager';

const PROVIDER_MODELS: Record<AIProviderId, { id: string; name: string; isRecommended?: boolean }[]> = {
  gemini: [
    { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash (Pago)', isRecommended: true },
    { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash Lite (Gratis)' },
    { id: 'gemini-3.1-pro', name: 'Gemini 3.1 Pro' },
    { id: 'gemini-3.1-ultra', name: 'Gemini 3.1 Ultra' },
    { id: 'gemini-4-pro', name: 'Gemini 4 Pro' },
    { id: 'gemini-4-ultra', name: 'Gemini 4 Ultra' },
  ],
  openai: [
    { id: 'gpt-4o-mini', name: 'GPT-4o mini (Recomendado - Rapido e Economico)', isRecommended: true },
    { id: 'gpt-4o', name: 'GPT-4o (Flagship Omnimodal)' },
    { id: 'o3-mini', name: 'o3-mini (Raciocinio Rapido)' },
    { id: 'o1', name: 'o1 (Raciocinio Profundo)' },
  ],
  anthropic: [
    { id: 'claude-3-7-sonnet-20250219', name: 'Claude 3.7 Sonnet (Recomendado - Hibrido)', isRecommended: true },
    { id: 'claude-3-5-sonnet-20241022', name: 'Claude 3.5 Sonnet' },
    { id: 'claude-3-5-haiku-20241022', name: 'Claude 3.5 Haiku (Ultra Rapido)' },
  ],
  deepseek: [
    { id: 'deepseek-chat', name: 'DeepSeek V3 (Chat - Recomendado)', isRecommended: true },
    { id: 'deepseek-reasoner', name: 'DeepSeek R1 (Reasoner)' },
  ],
  groq: [
    { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B (Recomendado - LPU)', isRecommended: true },
    { id: 'llama-3.1-8b-instant', name: 'Llama 3.1 8B Instant (Ultra Veloz)' },
    { id: 'mixtral-8x7b-32768', name: 'Mixtral 8x7B (32k Tokens)' },
  ],
  custom: [
    { id: 'llama3:latest', name: 'Llama 3 Local (Ollama)' },
    { id: 'mistral:latest', name: 'Mistral Local' },
  ],
};

export const AITab: React.FC = () => {
  const { config, refreshAll, addToast } = useApp();
  const [activeProvider, setActiveProvider] = useState<AIProviderId>(
    config?.ai?.activeProvider || 'gemini'
  );
  const [apiKey, setApiKey] = useState(
    config?.ai?.providers?.[activeProvider]?.apiKey || ''
  );
  const [model, setModel] = useState(
    config?.ai?.providers?.[activeProvider]?.model || 'gemini-3.8-flash'
  );
  const [reasoningEffort, setReasoningEffort] = useState<'low' | 'medium' | 'high'>(
    (config?.ai?.providers?.[activeProvider]?.reasoningEffort as 'low' | 'medium' | 'high') || 'medium'
  );
  const [customModel, setCustomModel] = useState(false);
  const [testPrompt, setTestPrompt] = useState(
    'Crie uma mensagem amigavel e profissional para WhatsApp convidando para uma comunidade de networking.'
  );
  const [testResponse, setTestResponse] = useState('');
  const [isTesting, setIsTesting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  React.useEffect(() => {
    if (config?.ai) {
      const prov = config.ai.activeProvider || 'gemini';
      setActiveProvider(prov);
      const pConf = config.ai.providers?.[prov];
      setApiKey(pConf?.apiKey || '');
      setModel(pConf?.model || (prov === 'gemini' ? 'gemini-3.8-flash' : 'gpt-4o-mini'));
      setReasoningEffort((pConf?.reasoningEffort as 'low' | 'medium' | 'high') || 'medium');
    }
  }, [config]);

  const providers: {
    id: AIProviderId;
    name: string;
    badge: string;
    signupUrl: string;
    variant: 'success' | 'info' | 'warning' | 'primary' | 'neutral';
  }[] = [
    {
      id: 'gemini',
      name: 'Google Gemini',
      badge: 'Flash 3.8 / 3.5 Lite / Pro / Ultra',
      signupUrl: 'https://aistudio.google.com/app/apikey',
      variant: 'success',
    },
    {
      id: 'openai',
      name: 'OpenAI ChatGPT',
      badge: 'Comercial Pago',
      signupUrl: 'https://platform.openai.com/api-keys',
      variant: 'info',
    },
    {
      id: 'anthropic',
      name: 'Anthropic Claude',
      badge: 'Comercial Pago',
      signupUrl: 'https://console.anthropic.com/settings/keys',
      variant: 'warning',
    },
    {
      id: 'deepseek',
      name: 'DeepSeek AI',
      badge: 'Baixo Custo',
      signupUrl: 'https://platform.deepseek.com/api_keys',
      variant: 'primary',
    },
    {
      id: 'groq',
      name: 'Groq Cloud (LLaMA)',
      badge: 'Gratuito Ultra Veloz',
      signupUrl: 'https://console.groq.com/keys',
      variant: 'neutral',
    },
  ];

  const handleSelectProvider = (pid: AIProviderId) => {
    setActiveProvider(pid);
    const pConf = config?.ai?.providers?.[pid];
    setApiKey(pConf?.apiKey || '');
    const availableModels = PROVIDER_MODELS[pid] || [];
    const recommended = availableModels.find((m) => m.isRecommended)?.id || availableModels[0]?.id || '';
    setModel(pConf?.model && availableModels.some((m) => m.id === pConf.model) ? pConf.model : recommended);
    setReasoningEffort((pConf?.reasoningEffort as 'low' | 'medium' | 'high') || 'medium');
    setCustomModel(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      let currentConfig = config;
      if (!currentConfig) {
        const res: any = await api.getConfig().catch(() => null);
        currentConfig = res?.config || res;
      }
      const isPaid = model === 'gemini-3.8-flash' || model.includes('pro') || model.includes('ultra');
      const updated = {
        ...currentConfig,
        ai: {
          ...currentConfig?.ai,
          activeProvider,
          providers: {
            ...currentConfig?.ai?.providers,
            [activeProvider]: {
              ...currentConfig?.ai?.providers?.[activeProvider],
              apiKey,
              model,
              planType: isPaid ? 'paid' : 'free',
              reasoningEffort,
            },
          },
        },
      };
      await api.saveConfig(updated as any);
      addToast({
        type: 'success',
        title: 'IA Atualizada',
        message: `Provedor ${activeProvider} configurado com ${model} (Raciocinio ${reasoningEffort.toUpperCase()}).`,
      });
      await refreshAll();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Salvar', message: err.message });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTest = async () => {
    setIsTesting(true);
    setTestResponse('');
    try {
      addToast({
        type: 'info',
        title: 'Testando IA',
        message: `Enviando requisicao com ${model} (Raciocinio ${reasoningEffort.toUpperCase()})...`,
      });
      const res = await api.testAI({
        providerId: activeProvider,
        model,
        apiKey,
        prompt: testPrompt,
        reasoningEffort,
      } as any);
      if (res.success) {
        setTestResponse(res.result || res.message || 'OK');
        addToast({ type: 'success', title: 'Sucesso', message: 'Resposta da IA recebida com exito.' });
      }
    } catch (err: any) {
      addToast({ type: 'error', title: 'Falha no Teste', message: err.message });
    } finally {
      setIsTesting(false);
    }
  };

  const currentModels = PROVIDER_MODELS[activeProvider] || [];

  return (
    <div className="space-y-6 animate-fade-in text-slate-900 dark:text-slate-100">
      <StepGuide
        title="Configuracao dos Provedores & Modelos Oficiais de IA"
        description="Escolha seu motor de IA favorito para governar a auditoria semantica de regras, classificacao de nichos e geracao de copys no WhatsApp."
        steps={[
          {
            title: 'Google Gemini (Flash, Pro & Ultra)',
            description: 'Modelos oficiais: Gemini 3.8 Flash (Pago), Gemini 3.5 Flash Lite (Gratis), Gemini 3.1 Pro/Ultra e Gemini 4 Pro/Ultra.',
          },
          {
            title: 'Raciocinio Adaptativo (Baixo, Medio e Alto)',
            description: 'Calibre o nivel de pensamento logico (Thinking Budget) para obter o melhor equilibrio entre latencia e profundidade analitica.',
          },
          {
            title: 'Playground em Tempo Real',
            description: 'Teste a conexao, o tempo de resposta e o nivel de raciocinio antes de iniciar os disparos nos grupos.',
          },
        ]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Painel de Configuracao do Provedor (7 colunas) */}
        <div className="lg:col-span-7">
          <HeroCard className="p-5 sm:p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-black/5 dark:border-white/5 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  <Cpu className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">Provedor Ativo de Inteligencia Artificial</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Escolha o motor de inferencia utilizado pelo sistema</p>
                </div>
              </div>
            </div>

            {/* Selecao dos Provedores */}
            <div className="space-y-3">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Selecione o Provedor
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                {providers.map((p) => {
                  const isSel = activeProvider === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleSelectProvider(p.id)}
                      className={`flex flex-col items-start p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                        isSel
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/40 shadow-sm'
                          : 'border-black/5 dark:border-white/10 bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300 hover:border-black/15 dark:hover:border-white/20'
                      }`}
                    >
                      <strong className="text-xs font-semibold leading-tight text-slate-900 dark:text-white">{p.name}</strong>
                      <div className="mt-2">
                        <HeroBadge variant={p.variant} size="sm">
                          {p.badge}
                        </HeroBadge>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Formulario de Configuracao do Modelo e Chave */}
            <form onSubmit={handleSave} className="space-y-4 pt-2">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Key className="h-3.5 w-3.5 text-slate-400" />
                    <span>Chave de API (API Key)</span>
                  </label>
                  {providers.find((p) => p.id === activeProvider)?.signupUrl && (
                    <a
                      href={providers.find((p) => p.id === activeProvider)!.signupUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 font-medium"
                    >
                      <span>Obter chave gratuita</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="Insira sua chave de API (ex: AIzaSy... ou sk-...)"
                  className="w-full rounded-xl border border-black/10 dark:border-white/10 bg-slate-100 dark:bg-slate-900 p-2.5 font-mono text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition-all"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Modelo Oficial Validado
                  </label>
                  <button
                    type="button"
                    onClick={() => setCustomModel(!customModel)}
                    className="text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white underline cursor-pointer"
                  >
                    {customModel ? 'Usar Lista Oficial' : 'Digitar Modelo Personalizado'}
                  </button>
                </div>

                {customModel ? (
                  <input
                    type="text"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="Ex: gemini-3.8-flash ou gemini-3.5-flash-lite"
                    className="w-full rounded-xl border border-black/10 dark:border-white/10 bg-slate-100 dark:bg-slate-900 p-2.5 font-mono text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition-all"
                  />
                ) : (
                  <select
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="w-full rounded-xl border border-black/10 dark:border-white/10 bg-slate-100 dark:bg-slate-900 p-2.5 text-xs text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition-all cursor-pointer"
                  >
                    {currentModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Seletor de Nivel de Raciocinio (Thinking / Reasoning Effort) */}
              <div className="space-y-2 pt-2 border-t border-black/5 dark:border-white/5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <BrainCircuit className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Nivel de Raciocinio (Thinking / Reasoning)</span>
                  </label>
                  <HeroBadge
                    variant={reasoningEffort === 'high' ? 'primary' : reasoningEffort === 'medium' ? 'success' : 'neutral'}
                    size="sm"
                  >
                    {reasoningEffort === 'high' ? 'Alto (16k tokens)' : reasoningEffort === 'medium' ? 'Medio (4k tokens)' : 'Baixo (1k tokens)'}
                  </HeroBadge>
                </div>

                <HeroSegmentedControl
                  value={reasoningEffort}
                  onChange={(val) => setReasoningEffort(val as 'low' | 'medium' | 'high')}
                  options={[
                    { id: 'low', label: 'Baixo' },
                    { id: 'medium', label: 'Medio' },
                    { id: 'high', label: 'Alto' },
                  ]}
                />

                <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-900/60 border border-black/5 dark:border-white/5 text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  {reasoningEffort === 'low' && (
                    <span><strong>Raciocinio Baixo:</strong> Inferencia ultra-rapida e menor consumo de tokens. Ideal para triagem rapida de mensagens simples.</span>
                  )}
                  {reasoningEffort === 'medium' && (
                    <span><strong>Raciocinio Medio:</strong> Equilibrio recomendado entre profundidade analitica e latencia para conformidade geral.</span>
                  )}
                  {reasoningEffort === 'high' && (
                    <span><strong>Raciocinio Alto:</strong> Maxima deducao logica e analise minuciosa de regras contra banimentos e violacoes.</span>
                  )}
                </div>
              </div>

              <div className="pt-2">
                <HeroButton
                  type="submit"
                  variant="primary"
                  className="w-full"
                  loading={isSaving}
                >
                  Salvar Configuracao da IA
                </HeroButton>
              </div>
            </form>
          </HeroCard>
        </div>

        {/* Playground de Teste (5 colunas) */}
        <div className="lg:col-span-5">
          <HeroCard className="p-5 sm:p-6 space-y-5 flex flex-col justify-between h-full">
            <div className="space-y-4">
              <div className="flex items-center gap-3 border-b border-black/5 dark:border-white/5 pb-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">Playground em Tempo Real</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Verifique a resposta e a velocidade do modelo</p>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Prompt de Teste para o Modelo
                  </label>
                  <textarea
                    rows={4}
                    value={testPrompt}
                    onChange={(e) => setTestPrompt(e.target.value)}
                    className="w-full rounded-xl border border-black/10 dark:border-white/10 bg-slate-100 dark:bg-slate-900 p-3 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-purple-500 focus:outline-none focus:ring-2 focus:ring-purple-500/20 transition-all resize-none"
                  />
                </div>

                <HeroButton
                  type="button"
                  variant="secondary"
                  className="w-full"
                  onClick={handleTest}
                  loading={isTesting}
                  icon={Sparkles}
                >
                  Executar Teste ({reasoningEffort.toUpperCase()})
                </HeroButton>

                {testResponse && (
                  <div className="rounded-2xl border border-black/5 dark:border-white/10 bg-slate-100/70 dark:bg-slate-900/70 p-4 space-y-2 animate-fade-in">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-purple-600 dark:text-purple-400 uppercase tracking-wider font-mono">
                        Resposta ({model} &middot; Raciocinio {reasoningEffort})
                      </span>
                      <HeroBadge variant="success" size="sm">200 OK</HeroBadge>
                    </div>
                    <p className="text-slate-800 dark:text-slate-200 text-xs leading-relaxed whitespace-pre-wrap font-mono">
                      {testResponse}
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-100 dark:bg-slate-900/50 border border-black/5 dark:border-white/5 text-[11px] text-slate-500 dark:text-slate-400">
              A auditoria semantica por IA garante que o bot post apenas em grupos compativeis, protegendo a reputacao do chip.
            </div>
          </HeroCard>
        </div>
      </div>

      {/* Banco de Hashes & Economia de Tokens */}
      <MediaHashManager />
    </div>
  );
};
