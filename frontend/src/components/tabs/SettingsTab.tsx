import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { api } from '../../services/api';
import { StepGuide } from '../common/StepGuide';
import { HeroCard, HeroButton, HeroBadge, HeroSwitch, HeroSegmentedControl } from '../ui';
import type { AppConfig, AIProviderId } from '../../types';
import {
  Setting2,
  ShieldTick,
  Clock,
  MagicStar,
  Mobile,
  Global,
  NotificationBing,
  SecuritySafe,
  TickCircle,
  Danger,
  Refresh,
  Flash,
  InfoCircle,
  ExportSquare,
  Key,
  SliderHorizontal,
} from 'iconsax-react';
import {
  SmartphoneAnimated,
  ShieldCheckAnimated,
  CpuAnimated,
  KeyAnimated,
  SparklesAnimated,
} from '../icons/animated/index.js';
import {
  ChevronDown,
  ChevronUp,
  Lock,
  CheckCircle2,
  X,
  KeyRound,
  ShieldCheck,
} from 'lucide-react';

export const SettingsTab: React.FC = () => {
  const { config, refreshAll, addToast, waStatus, setActiveTab } = useApp();

  // Active Category Filter
  const [activeCategory, setActiveCategory] = useState<'all' | 'antiban' | 'ai' | 'connection' | 'security'>('all');

  // Card 1: Conexao & Sessao
  const [suppressSyncNotifications, setSuppressSyncNotifications] = useState(true);
  const [autoReconnect, setAutoReconnect] = useState(true);
  const [reconnectInterval, setReconnectInterval] = useState(10);

  // Card 2: Motor Anti-Ban
  const [dryRun, setDryRun] = useState(config?.safety?.dryRun ?? true);
  const [minDelay, setMinDelay] = useState(config?.safety?.minDelaySeconds ?? 45);
  const [maxDelay, setMaxDelay] = useState(config?.safety?.maxDelaySeconds ?? 90);
  const [intraDelay, setIntraDelay] = useState(config?.safety?.intraGroupDelaySeconds ?? 6);
  const [cooldownDays, setCooldownDays] = useState(config?.safety?.cooldownDaysPerGroup ?? 3);
  const [maxPostsPerDay, setMaxPostsPerDay] = useState(config?.safety?.maxPostsPerDay ?? 50);
  const [skipWithoutRules, setSkipWithoutRules] = useState(config?.safety?.skipGroupsWithoutRules ?? false);

  // Card 3: Provedores de IA
  const [activeProvider, setActiveProvider] = useState<AIProviderId>(config?.ai?.activeProvider || 'gemini');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [selectedModel, setSelectedModel] = useState('');
  const [isTestingAI, setIsTestingAI] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<{ success: boolean; message: string } | null>(null);

  // Card 8: Troca de Senha & Seguranca
  const [showPasswordChangeModal, setShowPasswordChangeModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{ success: boolean; message: string } | null>(null);

  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (config) {
      setDryRun(config.safety?.dryRun ?? true);
      setMinDelay(config.safety?.minDelaySeconds ?? 45);
      setMaxDelay(config.safety?.maxDelaySeconds ?? 90);
      setIntraDelay(config.safety?.intraGroupDelaySeconds ?? 6);
      setCooldownDays(config.safety?.cooldownDaysPerGroup ?? 3);
      setMaxPostsPerDay(config.safety?.maxPostsPerDay ?? 50);
      setSkipWithoutRules(config.safety?.skipGroupsWithoutRules ?? false);

      if (config.ai) {
        setActiveProvider(config.ai.activeProvider || 'gemini');
        const prov = (config.ai.providers as any)?.[config.ai.activeProvider || 'gemini'];
        if (prov) {
          setApiKeyInput(prov.apiKey || '');
          setSelectedModel(prov.model || '');
        }
      }
    }
  }, [config]);

  const handleProviderSelect = (providerId: AIProviderId) => {
    setActiveProvider(providerId);
    setAiTestResult(null);
    if (config?.ai?.providers) {
      const prov = (config.ai.providers as any)[providerId];
      if (prov) {
        setApiKeyInput(prov.apiKey || '');
        setSelectedModel(prov.model || '');
      } else {
        setApiKeyInput('');
        setSelectedModel('');
      }
    }
  };

  const handleTestAI = async () => {
    setIsTestingAI(true);
    setAiTestResult(null);
    try {
      const res = await api.testAIProvider({
        providerId: activeProvider,
        apiKey: apiKeyInput.trim(),
        model: selectedModel || undefined,
      });
      setAiTestResult({
        success: Boolean(res.success),
        message: res.message || (res.success ? 'Conexao com a IA estabelecida com sucesso.' : 'Falha na conexao.'),
      });
    } catch (err: any) {
      setAiTestResult({
        success: false,
        message: err.message || 'Erro ao validar conexao com o provedor de IA.',
      });
    } finally {
      setIsTestingAI(false);
    }
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      let currentConfig = config;
      if (!currentConfig) {
        const res: any = await api.getConfig().catch(() => null);
        currentConfig = res?.config || res;
      }

      const updatedProviders = { ...(currentConfig?.ai?.providers || {}) };
      if (updatedProviders[activeProvider]) {
        updatedProviders[activeProvider] = {
          ...updatedProviders[activeProvider],
          apiKey: apiKeyInput.trim(),
          model: selectedModel || updatedProviders[activeProvider].model,
        };
      }

      const updatedConfig: Partial<AppConfig> = {
        ...currentConfig,
        ai: {
          activeProvider,
          providers: updatedProviders as any,
        },
        safety: {
          ...currentConfig?.safety,
          dryRun,
          minDelaySeconds: minDelay,
          maxDelaySeconds: maxDelay,
          intraGroupDelaySeconds: intraDelay,
          cooldownDaysPerGroup: cooldownDays,
          maxPostsPerDay,
          skipGroupsWithoutRules: skipWithoutRules,
        },
      };

      await api.saveConfig(updatedConfig as any);

      // Salva configuracao de supressao de notificacoes na defesa
      try {
        const secRes = await api.getGroupSecuritySettings();
        if (secRes.config) {
          await api.saveGroupSecuritySettings({
            ...secRes.config,
            suppressSyncNotifications,
          });
        }
      } catch (secErr) {
        // ignore
      }

      addToast({
        type: 'success',
        title: 'Configuracoes Salvas',
        message: 'Todas as diretrizes e parametros foram atualizados com sucesso.',
      });
      await refreshAll();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Salvar', message: err.message });
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 6) {
      setPasswordFeedback({ success: false, message: 'A nova senha deve possuir no minimo 6 caracteres.' });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordFeedback({ success: false, message: 'A confirmacao de senha nao coincide.' });
      return;
    }

    setIsChangingPassword(true);
    setPasswordFeedback(null);
    try {
      await api.changePassword({
        currentPassword: currentPassword || undefined,
        newPassword,
      });
      setPasswordFeedback({ success: true, message: 'Senha atualizada com sucesso. Utilize a nova credencial nos proximos acessos.' });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => {
        setShowPasswordChangeModal(false);
        setPasswordFeedback(null);
      }, 2000);
    } catch (err: any) {
      setPasswordFeedback({ success: false, message: err.message || 'Falha ao atualizar senha.' });
    } finally {
      setIsChangingPassword(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Guia Didatico de Abertura */}
      <StepGuide
        title="Central de Configuracao Minuciosa &amp; Passo a Passo Didatico"
        subtitle="Aprenda e configure cada engrenagem da plataforma com explicacoes claras para usuarios leigos e avancados"
        steps={[
          {
            number: 1,
            title: 'Entenda os Cards',
            description:
              'Cada card representa um pilar do sistema: Conexao, Anti-Ban, Inteligencia Artificial, Comunidades e Seguranca.',
          },
          {
            number: 2,
            title: 'Ajuste com Seguranca',
            description:
              'Leia as explicacoes de "Por que fazer" e "O que evitar" antes de alterar os limites de envio e intervalos.',
          },
          {
            number: 3,
            title: 'Grave suas Preferencias',
            description:
              'Clique em "Salvar Todas as Configuracoes" para aplicar as novas regras imediatamente ao motor de execucao.',
          },
        ]}
        tip="Seguranca em Primeiro Lugar: Nunca diminua o intervalo minimo de envio para menos de 45 segundos para evitar deteccao pelo WhatsApp."
      />

      {/* Barra de Filtros e Acao Global */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <HeroSegmentedControl
          options={[
            { id: 'all', label: 'Todos os Cards' },
            { id: 'antiban', label: 'Motor Anti-Ban' },
            { id: 'ai', label: 'Inteligencia Artificial' },
            { id: 'connection', label: 'Conexao & Sessao' },
            { id: 'security', label: 'Seguranca & 2FA' },
          ]}
          value={activeCategory}
          onChange={(cat) => setActiveCategory(cat as any)}
        />

        <HeroButton
          variant="primary"
          onClick={handleSaveAll}
          loading={isSaving}
          className="bg-[var(--accent)] hover:opacity-90 text-[var(--accent-foreground)] cursor-pointer shadow-xs gap-2"
        >
          <TickCircle size="16" variant="Bulk" className="iconsax-animated" />
          <span>Salvar Todas as Configurações</span>
        </HeroButton>
      </div>

      {/* GRID DE CARDS MINUCIOSOS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-7">
        {/* CARD 1: CONEXAO E SESSAO WHATSAPP */}
        {(activeCategory === 'all' || activeCategory === 'connection') && (
          <HeroCard className="space-y-5 p-6 sm:p-7">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30">
                  <SmartphoneAnimated size={22} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    Card 1: Conexão &amp; Sessão WhatsApp
                  </h3>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Estabilidade de rede, reconexão e silenciamento de alertas
                  </p>
                </div>
              </div>

              <HeroBadge
                variant={waStatus?.status === 'connected' ? 'success' : 'neutral'}
                size="sm"
              >
                {waStatus?.status === 'connected' ? 'Online' : 'Desconectado'}
              </HeroBadge>
            </div>

            {/* Didatica para leigos */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-2 text-xs">
              <strong className="text-[var(--text-primary)] block text-[11px] uppercase tracking-wider font-semibold">
                Como Funciona na Prática:
              </strong>
              <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                A conexão utiliza a tecnologia oficial Baileys. O seu aparelho funciona como servidor de envio. Mantenha o celular conectado a uma rede Wi-Fi estável e com bateria carregada para evitar quedas.
              </p>
            </div>

            {/* Controles do Card 1 */}
            <div className="space-y-3.5 text-xs">
              <div className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] p-3.5 bg-[var(--bg-canvas)]">
                <div>
                  <strong className="block text-[var(--text-primary)] font-medium">
                    Silenciar Notificações de Sincronização no Celular
                  </strong>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    Evita que o WhatsApp fique enviando notificações repetitivas de sincronização em segundo plano no aparelho.
                  </span>
                </div>
                <HeroSwitch
                  checked={suppressSyncNotifications}
                  onChange={setSuppressSyncNotifications}
                />
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] p-3.5 bg-[var(--bg-canvas)]">
                <div>
                  <strong className="block text-[var(--text-primary)] font-medium">
                    Reconexão Automática Imediata
                  </strong>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    Restabelece a sessão de forma autônoma caso o Wi-Fi oscile.
                  </span>
                </div>
                <HeroSwitch
                  checked={autoReconnect}
                  onChange={setAutoReconnect}
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Aparelho Conectado: <strong className="text-[var(--text-primary)]">{waStatus?.userPhone || 'Nenhum'}</strong>
                </span>
                <HeroButton
                  variant="ghost"
                  size="sm"
                  onClick={() => setActiveTab('whatsapp')}
                  className="text-[var(--accent)] font-semibold cursor-pointer"
                >
                  Abrir QR Code &rarr;
                </HeroButton>
              </div>
            </div>
          </HeroCard>
        )}

        {/* CARD 2: MOTOR ANTI-BAN & TEMPORIZACAO HUMANA */}
        {(activeCategory === 'all' || activeCategory === 'antiban') && (
          <HeroCard className="space-y-5 p-6 sm:p-7">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30">
                  <ShieldCheckAnimated size={22} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    Card 2: Motor Anti-Ban &amp; Temporização Humana
                  </h3>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Comportamento estocástico e proteção ativa contra banimentos
                  </p>
                </div>
              </div>

              <HeroBadge variant="primary" size="sm">
                Anti-Ban Ativo
              </HeroBadge>
            </div>

            {/* Didatica para leigos */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-2 text-xs">
              <strong className="text-[var(--text-primary)] block text-[11px] uppercase tracking-wider font-semibold">
                Como Funciona o Anti-Ban:
              </strong>
              <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                O algoritmo do WhatsApp monitora padrões de tempo fixos. Disparar sempre a cada 10 segundos exatos acende alertas de robô. Nosso sistema escolhe um tempo aleatório entre o Mínimo e o Máximo a cada postagem, simulando digitação humana real.
              </p>
            </div>

            {/* Controles do Card 2 */}
            <div className="space-y-3.5 text-xs">
              <div className="flex items-center justify-between rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5">
                <div>
                  <strong className="block text-amber-900 dark:text-amber-200 font-bold">
                    Modo Simulação (Dry Run)
                  </strong>
                  <span className="text-[11px] text-amber-700 dark:text-amber-300">
                    Executa regras e gera logs sem disparar mensagens reais no WhatsApp. Excelente para testar novas campanhas.
                  </span>
                </div>
                <HeroSwitch
                  checked={dryRun}
                  onChange={setDryRun}
                />
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div className="rounded-2xl border border-[var(--border-subtle)] p-3.5 bg-[var(--bg-canvas)]">
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                    Intervalo Mínimo (segundos)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={300}
                    value={minDelay}
                    onChange={(e) => setMinDelay(Number(e.target.value))}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-[var(--text-primary)] font-mono font-bold focus:outline-none focus:border-[var(--accent)]"
                  />
                  <span className="text-[10px] text-[var(--text-tertiary)] mt-1 block">Recomendado: 45s</span>
                </div>

                <div className="rounded-2xl border border-[var(--border-subtle)] p-3.5 bg-[var(--bg-canvas)]">
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                    Intervalo Máximo (segundos)
                  </label>
                  <input
                    type="number"
                    min={30}
                    max={600}
                    value={maxDelay}
                    onChange={(e) => setMaxDelay(Number(e.target.value))}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-[var(--text-primary)] font-mono font-bold focus:outline-none focus:border-[var(--accent)]"
                  />
                  <span className="text-[10px] text-[var(--text-tertiary)] mt-1 block">Recomendado: 90s</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div className="rounded-2xl border border-[var(--border-subtle)] p-3.5 bg-[var(--bg-canvas)]">
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                    Dias de Cooldown por Grupo
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={cooldownDays}
                    onChange={(e) => setCooldownDays(Number(e.target.value))}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-[var(--text-primary)] font-mono font-bold focus:outline-none focus:border-[var(--accent)]"
                  />
                  <span className="text-[10px] text-[var(--text-tertiary)] mt-1 block">Espera antes de repetir postagem</span>
                </div>

                <div className="rounded-2xl border border-[var(--border-subtle)] p-3.5 bg-[var(--bg-canvas)]">
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                    Limite Diário de Postagens
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={500}
                    value={maxPostsPerDay}
                    onChange={(e) => setMaxPostsPerDay(Number(e.target.value))}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-[var(--text-primary)] font-mono font-bold focus:outline-none focus:border-[var(--accent)]"
                  />
                  <span className="text-[10px] text-[var(--text-tertiary)] mt-1 block">Teto de segurança por aparelho</span>
                </div>
              </div>
            </div>
          </HeroCard>
        )}

        {/* CARD 3: PROVEDORES DE INTELIGENCIA ARTIFICIAL */}
        {(activeCategory === 'all' || activeCategory === 'ai') && (
          <HeroCard className="space-y-5 p-6 sm:p-7">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30">
                  <CpuAnimated size={22} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    Card 3: Provedores de Inteligência Artificial
                  </h3>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Análise semântica de regras, criação de copys e auditoria
                  </p>
                </div>
              </div>

              <HeroBadge variant="primary" size="sm" className="capitalize">
                {activeProvider}
              </HeroBadge>
            </div>

            {/* Didatica para leigos */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-2 text-xs">
              <strong className="text-[var(--text-primary)] block text-[11px] uppercase tracking-wider font-semibold">
                Como a IA Protege Sua Operação:
              </strong>
              <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                A IA lê o título e a descrição de cada comunidade antes de qualquer publicação. Se as regras do grupo proibirem links de vendas ou afiliados, a IA cancela o disparo automaticamente para evitar expulsões.
              </p>
            </div>

            {/* Seletor de Provedor */}
            <div className="space-y-3.5 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1.5">
                  Provedor de IA Ativo
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'gemini', label: 'Google Gemini' },
                    { id: 'openai', label: 'OpenAI GPT' },
                    { id: 'groq', label: 'Groq Llama' },
                    { id: 'anthropic', label: 'Claude Anthropic' },
                    { id: 'deepseek', label: 'DeepSeek' },
                    { id: 'custom', label: 'Ollama Local' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleProviderSelect(p.id as any)}
                      className={`p-2 rounded-xl text-[11px] font-semibold border transition-all text-center cursor-pointer ${
                        activeProvider === p.id
                          ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-medium)]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                  Chave de API do Provedor ({activeProvider.toUpperCase()})
                </label>
                <input
                  type="text"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="Insira sua chave de API (ex: AIza... ou sk-...)"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)]"
                />
                <span className="text-[10px] text-[var(--text-tertiary)] mt-1 block">
                  Segurança: Chaves de outros administradores são mascaradas automaticamente para privacidade.
                </span>
              </div>

              <div className="flex items-center justify-between pt-1">
                <HeroButton
                  variant="outline"
                  size="sm"
                  onClick={handleTestAI}
                  loading={isTestingAI}
                  className="border-[var(--accent)]/40 text-[var(--accent)] bg-[var(--accent)]/10 hover:bg-[var(--accent)]/20 cursor-pointer"
                >
                  <Flash size="15" variant="Bulk" className="iconsax-animated" />
                  <span>Testar Conexão com a IA</span>
                </HeroButton>

                <HeroButton
                  variant="ghost"
                  size="sm"
                  onClick={() => setActiveTab('ai')}
                  className="text-[var(--accent)] font-semibold cursor-pointer"
                >
                  Laboratório IA &rarr;
                </HeroButton>
              </div>

              {aiTestResult && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                    aiTestResult.success
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {aiTestResult.success ? (
                    <TickCircle size="16" variant="Bulk" className="shrink-0 text-emerald-500 iconsax-animated" />
                  ) : (
                    <Danger size="16" variant="Bulk" className="shrink-0 text-rose-500 iconsax-animated" />
                  )}
                  <span>{aiTestResult.message}</span>
                </div>
              )}
            </div>
          </HeroCard>
        )}

        {/* CARD 8: SEGURANCA DE ACESSO, SENHAS & 2FA */}
        {(activeCategory === 'all' || activeCategory === 'security') && (
          <HeroCard className="space-y-5 p-6 sm:p-7">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                  <KeyAnimated size={22} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    Card 8: Segurança de Acesso &amp; Verificação em 2 Etapas (2FA)
                  </h3>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Criptografia de senhas, proteção contra força bruta e token 2FA
                  </p>
                </div>
              </div>

              <HeroBadge variant="danger" size="sm">
                2FA Ativo
              </HeroBadge>
            </div>

            {/* Didatica para leigos */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-2 text-xs">
              <strong className="text-[var(--text-primary)] block text-[11px] uppercase tracking-wider font-semibold">
                Política de Segurança Rigorosa:
              </strong>
              <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                Todas as senhas são criptografadas com Bcrypt de 12 iterações. Ao criar novos usuários, a senha inicial é provisória e enviada diretamente para o WhatsApp da pessoa, sem jamais ser exposta na tela. O sistema exige a troca de senha no primeiro acesso e valida o código 2FA de 6 dígitos.
              </p>
            </div>

            {/* Acoes de Seguranca */}
            <div className="space-y-3.5 text-xs">
              <div className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] p-3.5 bg-[var(--bg-canvas)]">
                <div>
                  <strong className="block text-[var(--text-primary)] font-medium">
                    Proteção em 2 Etapas (2FA por WhatsApp)
                  </strong>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    Exige confirmação de código de 6 dígitos enviado para o WhatsApp cadastrado a cada novo login.
                  </span>
                </div>
                <HeroBadge variant="success" size="sm">
                  Obrigatório
                </HeroBadge>
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] p-3.5 bg-[var(--bg-canvas)]">
                <div>
                  <strong className="block text-[var(--text-primary)] font-medium">
                    Bloqueio Automático de Força Bruta
                  </strong>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    Após 5 tentativas de login incorretas, a conta é congelada temporariamente por 15 minutos.
                  </span>
                </div>
                <HeroBadge variant="success" size="sm">
                  Ativado
                </HeroBadge>
              </div>

              <div className="flex items-center justify-between pt-1">
                <HeroButton
                  variant="outline"
                  size="sm"
                  onClick={() => setShowPasswordChangeModal(true)}
                  className="border-rose-500/40 text-rose-600 dark:text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 font-semibold cursor-pointer"
                >
                  <Key size="15" variant="Bulk" className="iconsax-animated" />
                  <span>Trocar Minha Senha de Acesso</span>
                </HeroButton>

                <HeroButton
                  variant="ghost"
                  size="sm"
                  onClick={() => setActiveTab('users')}
                  className="text-rose-600 dark:text-rose-400 font-semibold cursor-pointer"
                >
                  Gerenciar Usuários &rarr;
                </HeroButton>
              </div>
            </div>
          </HeroCard>
        )}
      </div>

      {/* Modal de Troca de Senha Segura */}
      {showPasswordChangeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-md animate-in fade-in">
          <div className="relative w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-6 shadow-2xl backdrop-blur-2xl">
            <h3 className="text-base font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Key size="20" variant="Bulk" className="iconsax-animated text-rose-500" />
              <span>Troca de Senha de Acesso</span>
            </h3>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              A nova senha deve ter no mínimo 6 caracteres e será criptografada com salt rounds 12.
            </p>

            {passwordFeedback && (
              <div
                className={`mt-4 p-3 rounded-xl border text-xs flex items-center gap-2 ${
                  passwordFeedback.success
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                }`}
              >
                {passwordFeedback.success ? (
                  <TickCircle size="16" variant="Bulk" className="shrink-0 text-emerald-500 iconsax-animated" />
                ) : (
                  <Danger size="16" variant="Bulk" className="shrink-0 text-rose-500 iconsax-animated" />
                )}
                <span>{passwordFeedback.message}</span>
              </div>
            )}

            <form onSubmit={handleChangePasswordSubmit} className="mt-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1.5 flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
                  <span>Senha Atual (opcional se primeiro acesso)</span>
                </label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Digite sua senha atual"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[var(--text-primary)] focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1.5 flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-rose-500" />
                  <span>Nova Senha (mínimo 6 caracteres) *</span>
                </label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Defina uma senha forte"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[var(--text-primary)] focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1.5 flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-rose-500" />
                  <span>Confirmar Nova Senha *</span>
                </label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repita a nova senha"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[var(--text-primary)] focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-[var(--border-subtle)]">
                <HeroButton
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowPasswordChangeModal(false)}
                  className="flex items-center gap-1.5"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Cancelar</span>
                </HeroButton>
                <HeroButton
                  type="submit"
                  variant="danger"
                  size="sm"
                  loading={isChangingPassword}
                  className="flex items-center gap-1.5"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Definir Nova Senha</span>
                </HeroButton>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
