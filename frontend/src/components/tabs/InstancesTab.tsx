import React, { useState, useEffect } from 'react';
import {
  Smartphone,
  Plus,
  Flame,
  CheckCircle2,
  XCircle,
  AlertCircle,
  RefreshCw,
  Server,
  Trash2,
  Edit2,
  Clock,
  Play,
  Pause,
  X,
  Send,
  Sliders,
  ShieldCheck,
  QrCode,
  Power,
  Zap,
  MessageSquare,
} from 'lucide-react';
import { api } from '../../services/api';
import type { WhatsAppInstance, ChipWarmingSchedule, NetworkProxy, WarmupEngineStats } from '../../types';
import { StepGuide } from '../common/StepGuide';
import { useApp } from '../../context/AppContext';

export const InstancesTab: React.FC = () => {
  const { addToast, showConfirm } = useApp();
  const [instances, setInstances] = useState<WhatsAppInstance[]>([]);
  const [warmingSchedules, setWarmingSchedules] = useState<ChipWarmingSchedule[]>([]);
  const [proxies, setProxies] = useState<NetworkProxy[]>([]);
  const [warmupStats, setWarmupStats] = useState<WarmupEngineStats | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isTriggeringWarmup, setIsTriggeringWarmup] = useState(false);

  // Modal Instance State
  const [isInstanceModalOpen, setIsInstanceModalOpen] = useState(false);
  const [instName, setInstName] = useState('');
  const [instProxyId, setInstProxyId] = useState<string>('');
  const [instMaxDaily, setInstMaxDaily] = useState<number>(100);
  const [isSubmittingInst, setIsSubmittingInst] = useState(false);

  // Modal Warming State
  const [isWarmingModalOpen, setIsWarmingModalOpen] = useState(false);
  const [warmName, setWarmName] = useState('');
  const [warmSourceId, setWarmSourceId] = useState('');
  const [warmTargetId, setWarmTargetId] = useState('');
  const [warmMinMin, setWarmMinMin] = useState(15);
  const [warmMaxMin, setWarmMaxMin] = useState(45);
  const [warmMessages, setWarmMessages] = useState(
    'Ola, tudo bem?\nBom dia! Como estao as coisas por ai?\nOpa, conseguiu ver aquele arquivo?\nBeleza, combinado entao!\nValeu pela ajuda, ate mais!'
  );
  const [isSubmittingWarm, setIsSubmittingWarm] = useState(false);

  // Pairing Modal State
  const [pairingInstance, setPairingInstance] = useState<WhatsAppInstance | null>(null);
  const [pairingSession, setPairingSession] = useState<any>(null);
  const [isPairingLoading, setIsPairingLoading] = useState(false);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [instData, warmData, proxData, warmEngineRes] = await Promise.all([
        api.getInstances(),
        api.getWarmingSchedules(),
        api.getProxies(),
        api.getWarmupEngineStatus().catch(() => ({ success: false, stats: null })),
      ]);
      setInstances(instData);
      setWarmingSchedules(warmData);
      setProxies(proxData);
      if (warmEngineRes?.success && warmEngineRes.stats) {
        setWarmupStats(warmEngineRes.stats);
      }
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Carregar', message: err.message });
    } finally {
      setIsLoading(false);
    }
  };

  const handleTriggerWarmupCycle = async () => {
    setIsTriggeringWarmup(true);
    try {
      const res = await api.triggerWarmupCycle();
      if (res.success && res.executed) {
        addToast({
          type: 'success',
          title: 'Ciclo Disparado',
          message: 'Mensagem de aquecimento enviada entre chips com delay de digitação.',
        });
        fetchData();
      } else {
        addToast({
          type: 'info',
          title: 'Ciclo em Espera',
          message: res.reason || 'Nenhum agendamento ativo pronto para envio agora.',
        });
      }
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro no Aquecimento', message: err.message });
    } finally {
      setIsTriggeringWarmup(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Polling de pareamento da instância selecionada
  useEffect(() => {
    if (!pairingInstance) return;

    let isMounted = true;
    const interval = setInterval(async () => {
      try {
        const res = await api.getInstanceSession(pairingInstance.id);
        if (!isMounted) return;
        if (res && res.session) {
          setPairingSession(res.session);
          if (res.session.status === 'connected') {
            addToast({
              type: 'success',
              title: 'Chip Conectado!',
              message: `A instância "${pairingInstance.name}" foi autenticada com sucesso no WhatsApp.`,
            });
            fetchData();
            setTimeout(() => {
              if (isMounted) setPairingInstance(null);
            }, 1500);
          }
        }
      } catch (err) {
        // silencioso no polling
      }
    }, 2000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [pairingInstance]);

  const handleStartPairing = async (inst: WhatsAppInstance) => {
    setPairingInstance(inst);
    setPairingSession(null);
    setIsPairingLoading(true);
    try {
      await api.connectInstanceSession(inst.id);
      const res = await api.getInstanceSession(inst.id);
      if (res?.session) {
        setPairingSession(res.session);
      }
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Falha ao Iniciar Pareamento',
        message: err.message || 'Não foi possível inicializar a sessão do chip.',
      });
    } finally {
      setIsPairingLoading(false);
    }
  };

  const handleDisconnectInstance = (inst: WhatsAppInstance) => {
    showConfirm({
      title: 'Desconectar Chip',
      message: `Deseja desconectar a sessão do WhatsApp para "${inst.name}"? O chip ficará offline até ser reconectado.`,
      confirmLabel: 'Desconectar',
      isDanger: true,
      onConfirm: async () => {
        try {
          await api.disconnectInstanceSession(inst.id);
          addToast({
            type: 'info',
            title: 'Chip Desconectado',
            message: `A sessão da instância "${inst.name}" foi finalizada.`,
          });
          fetchData();
        } catch (err: any) {
          addToast({ type: 'error', title: 'Erro ao Desconectar', message: err.message });
        }
      },
    });
  };

  const handleCreateInstance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!instName.trim()) {
      addToast({ type: 'warn', title: 'Campo Obrigatorio', message: 'Informe o nome da instancia.' });
      return;
    }

    setIsSubmittingInst(true);
    try {
      await api.createInstance({
        name: instName.trim(),
        proxyId: instProxyId || undefined,
        maxDailyMessages: Number(instMaxDaily) || 100,
      });
      addToast({ type: 'success', title: 'Instancia Cadastrada', message: 'Novo chip adicionado ao pool.' });
      setIsInstanceModalOpen(false);
      setInstName('');
      setInstProxyId('');
      fetchData();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Criar', message: err.message });
    } finally {
      setIsSubmittingInst(false);
    }
  };

  const handleDeleteInstance = (id: string, name: string) => {
    showConfirm({
      title: 'Excluir Instancia',
      message: `Tem certeza que deseja remover "${name}" do pool? Os dados de sessao e aquecimento serao desconectados.`,
      confirmLabel: 'Excluir Instancia',
      isDanger: true,
      onConfirm: async () => {
        try {
          await api.deleteInstance(id);
          addToast({ type: 'success', title: 'Instancia Removida', message: 'Chip excluido do pool.' });
          fetchData();
        } catch (err: any) {
          addToast({ type: 'error', title: 'Erro ao Excluir', message: err.message });
        }
      },
    });
  };

  const handleCreateWarming = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!warmName.trim() || !warmSourceId || !warmTargetId) {
      addToast({ type: 'warn', title: 'Campos Obrigatorios', message: 'Selecione o Chip Remetente e o Chip Destinatario.' });
      return;
    }
    if (warmSourceId === warmTargetId) {
      addToast({ type: 'warn', title: 'Chips Duplicados', message: 'O remetente e o destinatario devem ser chips diferentes.' });
      return;
    }

    const pool = warmMessages
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    if (pool.length === 0) {
      addToast({ type: 'warn', title: 'Mensagens Vazias', message: 'Insira ao menos uma mensagem para o aquecimento.' });
      return;
    }

    setIsSubmittingWarm(true);
    try {
      await api.createWarmingSchedule({
        name: warmName.trim(),
        sourceInstanceId: warmSourceId,
        targetInstanceId: warmTargetId,
        intervalMinutesMin: Number(warmMinMin),
        intervalMinutesMax: Number(warmMaxMin),
        messagesPool: pool,
      });
      addToast({ type: 'success', title: 'Aquecimento Programado', message: 'Rotina de troca de mensagens ativada com sucesso.' });
      setIsWarmingModalOpen(false);
      setWarmName('');
      fetchData();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Criar Aquecimento', message: err.message });
    } finally {
      setIsSubmittingWarm(false);
    }
  };

  const handleToggleWarming = async (id: string, current: boolean) => {
    try {
      await api.toggleWarmingSchedule(id, !current);
      addToast({
        type: 'info',
        title: !current ? 'Aquecimento Ativado' : 'Aquecimento Pausado',
        message: !current ? 'A rotina de troca continuara no intervalo configurado.' : 'Envios entre chips pausados temporariamente.',
      });
      fetchData();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Alternar', message: err.message });
    }
  };

  const handleDeleteWarming = (id: string, name: string) => {
    showConfirm({
      title: 'Excluir Rotina de Aquecimento',
      message: `Deseja encerrar o agendamento de aquecimento "${name}"?`,
      confirmLabel: 'Excluir Rotina',
      isDanger: true,
      onConfirm: async () => {
        try {
          await api.deleteWarmingSchedule(id);
          addToast({ type: 'success', title: 'Rotina Excluida', message: 'Agendamento removido.' });
          fetchData();
        } catch (err: any) {
          addToast({ type: 'error', title: 'Erro ao Excluir', message: err.message });
        }
      },
    });
  };

  const connectedCount = instances.filter((i) => i.status === 'connected').length;
  const totalDailySent = instances.reduce((acc, i) => acc + (i.dailyMessagesSent || 0), 0);

  return (
    <div className="space-y-6 animate-fade-in text-slate-100">
      <StepGuide
        title="Pool de Multi-Chips & Aquecimento Automatizado (Chip Warming)"
        subtitle="Distribua a carga de disparos entre varios numeros e construa reputacao com conversas simuladas"
        steps={[
          {
            number: 1,
            title: 'Cadastre seus Chips no Pool',
            description: 'Cadastre quantos numeros desejar. Defina o limite de envios diarios por chip (ex: 80 msgs) para evitar denuncias.',
          },
          {
            number: 2,
            title: 'Associe Proxies Dedicados',
            description: 'Conecte cada chip a um proxy residencial diferente para que cada aparelho aparente estar em uma regiao distinta.',
          },
          {
            number: 3,
            title: 'Ative o Aquecimento (Chip Warming)',
            description: 'O sistema faz seus chips conversarem entre si com frases naturais ao longo do dia, aquecendo chips novos contra ban instantaneo.',
          },
        ]}
        tip="Regra de Ouro: Chips novos (menos de 30 dias) devem passar por aquecimento de 7 a 14 dias antes de disparar em grupos publicos."
      />

      {/* Bento Grid de Resumo */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total de Chips</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
              <Smartphone className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">{instances.length}</span>
            <span className="text-xs text-slate-500">cadastros no pool</span>
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Chips Conectados</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400">{connectedCount}</span>
            <span className="text-xs text-slate-500">prontos para envio</span>
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Envios Hoje no Pool</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400">
              <Send className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-purple-600 dark:text-purple-400">{totalDailySent}</span>
            <span className="text-xs text-slate-500">mensagens entregues</span>
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Rotinas de Aquecimento</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <Flame className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-amber-600 dark:text-amber-400">{warmingSchedules.length}</span>
            <span className="text-xs text-slate-500">schedules ativos</span>
          </div>
        </div>
      </div>

      {/* SECAO 1: LISTAGEM DE INSTANCIAS / POOL */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-emerald-500" />
              <span>Pool de Chips & Numeros</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Numeros gerenciados para envio com controle de volume e proxy individual
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={fetchData}
              disabled={isLoading}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>

            <button
              type="button"
              onClick={() => setIsInstanceModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Adicionar Chip ao Pool</span>
            </button>
          </div>
        </div>

        {instances.length === 0 && !isLoading ? (
          <div className="rounded-3xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900/40 p-8 text-center space-y-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nenhum chip adicional cadastrado no pool. O sistema esta operando com a conexao principal da aba WhatsApp.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {instances.map((inst) => {
              const usagePercent = Math.min(100, Math.round((inst.dailyMessagesSent / inst.maxDailyMessages) * 100));
              return (
                <div
                  key={inst.id}
                  className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-5 shadow-xs space-y-4"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                        <Smartphone className="h-5 w-5" />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">{inst.name}</h4>
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {inst.phoneNumber || 'Aguardando pareamento'}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                        inst.status === 'connected'
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          inst.status === 'connected' ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                        }`}
                      />
                      <span>{inst.status === 'connected' ? 'Conectado' : 'Offline'}</span>
                    </span>
                  </div>

                  {/* Informações de Cota e Proxy */}
                  <div className="rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Proxy Associado:</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {inst.proxyName || 'IP Direto (Sem Proxy)'}
                      </span>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="text-slate-500 dark:text-slate-400">Limite Diario:</span>
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-200">
                          {inst.dailyMessagesSent} / {inst.maxDailyMessages} msgs
                        </span>
                      </div>
                      <div className="w-full bg-slate-200 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
                        <div
                          className={`h-1.5 rounded-full transition-all ${
                            usagePercent > 80 ? 'bg-rose-500' : usagePercent > 50 ? 'bg-amber-500' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${usagePercent}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                    {inst.status === 'connected' ? (
                      <button
                        type="button"
                        onClick={() => handleDisconnectInstance(inst)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors cursor-pointer"
                        title="Desconectar sessão WhatsApp deste chip"
                      >
                        <Power className="h-3.5 w-3.5" />
                        <span>Desconectar</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleStartPairing(inst)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                        title="Abrir QR Code para parear WhatsApp deste chip"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        <span>Conectar QR Code</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleDeleteInstance(inst.id, inst.name)}
                      className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                      title="Excluir chip do pool"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SECAO 2: AGENDAMENTOS DE AQUECIMENTO (CHIP WARMING) */}
      <div className="space-y-4 pt-6 border-t border-slate-200 dark:border-slate-800">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Flame className="h-4 w-4 text-amber-500" />
              <span>Rotinas de Aquecimento (Chip Warming)</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Troca cruzada de mensagens amigaveis entre chips para consolidar score de seguranca
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTriggerWarmupCycle}
              disabled={isTriggeringWarmup}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
            >
              <Zap className="h-4 w-4" />
              <span>{isTriggeringWarmup ? 'Disparando...' : 'Disparar Ciclo Agora'}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsWarmingModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold shadow-md shadow-amber-600/20 transition-all cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Nova Rotina de Aquecimento</span>
            </button>
          </div>
        </div>

        {/* Métricas do Motor de Aquecimento */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 text-xs mb-1 font-medium">
              <Flame className="h-3.5 w-3.5 text-amber-500" />
              Motor P2P
            </div>
            <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              Ativo (A cada 2m)
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-amber-500/5 border border-amber-500/20">
            <div className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400 text-xs mb-1 font-medium">
              <Zap className="h-3.5 w-3.5" />
              Trocas Hoje
            </div>
            <div className="text-xl font-bold text-amber-600 dark:text-amber-400 font-mono">
              {warmupStats?.todayExchanges ?? 0}
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-indigo-500/5 border border-indigo-500/20">
            <div className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 text-xs mb-1 font-medium">
              <Send className="h-3.5 w-3.5" />
              Total de Mensagens
            </div>
            <div className="text-xl font-bold text-indigo-600 dark:text-indigo-400 font-mono">
              {warmupStats?.totalExchangesAllTime ?? 0}
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-emerald-500/5 border border-emerald-500/20">
            <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 text-xs mb-1 font-medium">
              <ShieldCheck className="h-3.5 w-3.5" />
              Rotinas Ativas
            </div>
            <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 font-mono">
              {warmupStats?.activeSchedules ?? warmingSchedules.filter((w) => w.isActive).length}
            </div>
          </div>
        </div>

        {warmingSchedules.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900/40 p-8 text-center space-y-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nenhuma rotina de aquecimento ativa. Crie um agendamento para simular conversas entre dois chips do pool.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {warmingSchedules.map((warm) => (
              <div
                key={warm.id}
                className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-5 shadow-xs space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                      <Flame className="h-4 w-4" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">{warm.name}</h4>
                      <span className="text-[11px] text-slate-500">
                        Intervalo: {warm.intervalMinutesMin}m a {warm.intervalMinutesMax}m
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleWarming(warm.id, warm.isActive)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border flex items-center gap-1 cursor-pointer transition-colors ${
                      warm.isActive
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {warm.isActive ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                    <span>{warm.isActive ? 'Ativo' : 'Pausado'}</span>
                  </button>
                </div>

                <div className="rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Origem:</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {warm.sourceInstanceName || 'Instancia Origem'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Destino:</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {warm.targetInstanceName || 'Instancia Destino'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Banco de Frases:</span>
                    <span className="font-mono text-slate-600 dark:text-slate-300">{warm.messagesPool.length} variacoes</span>
                  </div>
                  {warm.lastSentAt && (
                    <div className="flex items-center justify-between pt-1 border-t border-slate-200 dark:border-slate-800 text-[11px]">
                      <span className="text-slate-500">Ultimo disparo:</span>
                      <span className="text-slate-600 dark:text-slate-400">
                        {new Date(warm.lastSentAt).toLocaleTimeString('pt-BR')}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => handleDeleteWarming(warm.id, warm.name)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                    title="Excluir rotina"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* LOGS DE TROCA DE MENSAGENS P2P */}
        {warmupStats?.recentLogs && warmupStats.recentLogs.length > 0 && (
          <div className="space-y-3 pt-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 font-mono flex items-center gap-1.5">
              <MessageSquare className="h-3.5 w-3.5 text-amber-500" />
              <span>Últimos Diálogos P2P Orgânicos Gravados</span>
            </h4>
            <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 uppercase tracking-wider text-[10px] font-mono border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3">De (Remetente)</th>
                    <th className="py-2.5 px-3">Para (Destino)</th>
                    <th className="py-2.5 px-3">Digitando</th>
                    <th className="py-2.5 px-3">Mensagem Enviada</th>
                    <th className="py-2.5 px-3 text-right">Horário</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-sans">
                  {warmupStats.recentLogs.slice(0, 10).map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300">
                        {log.sourceName || (log.sourcePhone ? `+${log.sourcePhone}` : log.sourceInstanceId.slice(0, 8))}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-amber-600 dark:text-amber-400">
                        {log.targetName || (log.targetPhone ? `+${log.targetPhone}` : log.targetInstanceId.slice(0, 8))}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-400 font-mono">
                        {log.delaySeconds}s delay
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 italic max-w-xs truncate">
                        "{log.message}"
                      </td>
                      <td className="py-2.5 px-3 text-right text-[11px] text-slate-400 font-mono">
                        {new Date(log.createdAt).toLocaleTimeString('pt-BR')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* MODAL: NOVO CHIP NO POOL */}
      {isInstanceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-fade-in">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/95 p-6 shadow-2xl backdrop-blur-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-emerald-500" />
                <span>Cadastrar Chip no Pool</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsInstanceModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateInstance} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nome da Instancia / Chip
                </label>
                <input
                  type="text"
                  required
                  value={instName}
                  onChange={(e) => setInstName(e.target.value)}
                  placeholder="Ex: Chip Operacional SP #02"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Proxy Residencial Dedicado
                </label>
                <select
                  value={instProxyId}
                  onChange={(e) => setInstProxyId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none cursor-pointer"
                >
                  <option value="">Sem proxy (IP padrao do servidor)</option>
                  {proxies.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.protocol.toUpperCase()} - {p.host})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Limite Maximo de Envios por Dia
                </label>
                <input
                  type="number"
                  required
                  min={10}
                  max={500}
                  value={instMaxDaily}
                  onChange={(e) => setInstMaxDaily(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-emerald-500 focus:outline-none font-mono"
                />
                <span className="block text-[11px] text-slate-500 mt-1">
                  Recomendado para chips novos: 50 a 80 disparos diarios.
                </span>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsInstanceModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingInst}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                >
                  {isSubmittingInst ? 'Salvando...' : 'Cadastrar Chip'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: NOVA ROTINA DE AQUECIMENTO */}
      {isWarmingModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-fade-in">
          <div className="w-full max-w-lg rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/95 p-6 shadow-2xl backdrop-blur-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Flame className="h-4 w-4 text-amber-500" />
                <span>Nova Rotina de Aquecimento (Chip Warming)</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsWarmingModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateWarming} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nome da Rotina
                </label>
                <input
                  type="text"
                  required
                  value={warmName}
                  onChange={(e) => setWarmName(e.target.value)}
                  placeholder="Ex: Aquecimento Chip A com Chip B"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Chip Remetente
                  </label>
                  <select
                    value={warmSourceId}
                    onChange={(e) => setWarmSourceId(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none cursor-pointer"
                  >
                    <option value="">Selecione o chip</option>
                    {instances.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Chip Destinatario
                  </label>
                  <select
                    value={warmTargetId}
                    onChange={(e) => setWarmTargetId(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none cursor-pointer"
                  >
                    <option value="">Selecione o chip</option>
                    {instances.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Intervalo Minimo (Minutos)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={120}
                    value={warmMinMin}
                    onChange={(e) => setWarmMinMin(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Intervalo Maximo (Minutos)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={240}
                    value={warmMaxMin}
                    onChange={(e) => setWarmMaxMin(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Banco de Mensagens (Uma por linha)
                </label>
                <textarea
                  rows={4}
                  value={warmMessages}
                  onChange={(e) => setWarmMessages(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 font-sans"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsWarmingModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingWarm}
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold"
                >
                  {isSubmittingWarm ? 'Criando...' : 'Iniciar Aquecimento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: PAREAMENTO DE WHATSAPP / QR CODE DO CHIP */}
      {pairingInstance && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <QrCode className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Conectar Chip: {pairingInstance.name}
                  </h3>
                  <p className="text-xs text-slate-500">Escaneie o QR Code no seu WhatsApp</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPairingInstance(null)}
                className="p-1 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-col items-center justify-center py-4 space-y-4">
              {isPairingLoading || (!pairingSession?.qrCodeDataUrl && pairingSession?.status !== 'connected') ? (
                <div className="flex flex-col items-center justify-center space-y-3 py-10">
                  <RefreshCw className="h-8 w-8 text-emerald-500 animate-spin" />
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Inicializando sessão Baileys e gerando QR Code seguro...
                  </p>
                  <p className="text-[11px] text-slate-400">Aguarde alguns segundos</p>
                </div>
              ) : pairingSession?.status === 'connected' ? (
                <div className="flex flex-col items-center justify-center space-y-3 py-6">
                  <div className="h-16 w-16 rounded-full bg-emerald-500/20 text-emerald-500 flex items-center justify-center">
                    <CheckCircle2 className="h-10 w-10" />
                  </div>
                  <h4 className="text-base font-bold text-slate-900 dark:text-white">Chip Conectado com Sucesso!</h4>
                  <p className="text-xs text-slate-500 text-center">
                    A sessão está ativa e pronta para envios no pool.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col items-center space-y-4">
                  <div className="p-3 bg-white rounded-2xl shadow-lg border border-slate-200">
                    <img
                      src={pairingSession.qrCodeDataUrl}
                      alt="WhatsApp QR Code"
                      className="w-64 h-64 rounded-xl object-contain"
                    />
                  </div>

                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 p-3 w-full text-xs text-slate-600 dark:text-slate-300 space-y-1">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">Como conectar:</p>
                    <p>1. Abra o WhatsApp no aparelho deste chip.</p>
                    <p>2. Toque em <strong>Configurações &gt; Aparelhos Conectados</strong>.</p>
                    <p>3. Toque em <strong>Conectar um Aparelho</strong> e aponte para o QR Code acima.</p>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => handleStartPairing(pairingInstance)}
                disabled={isPairingLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isPairingLoading ? 'animate-spin' : ''}`} />
                <span>Gerar Novo QR Code</span>
              </button>

              <button
                type="button"
                onClick={() => setPairingInstance(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold hover:opacity-90 cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
