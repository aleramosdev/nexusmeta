import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { api } from '../../services/api';
import { StepGuide } from '../common/StepGuide';
import {
  HeroCard,
  HeroCardHeader,
  HeroCardTitle,
  HeroCardDescription,
  HeroCardContent,
  HeroButton,
  HeroChip,
  HeroAlert,
} from '../ui';
import {
  TaskSquare,
  Play,
  Pause,
  Stop,
  Refresh,
  Clock,
  ShieldTick,
  TickCircle,
  Danger,
  CloseCircle,
  Flash,
} from 'iconsax-react';
import {
  Layers,
  Terminal,
} from 'lucide-react';

export const QueueTab: React.FC = () => {
  const { queue, queueProgress, config, refreshQueue, addToast, showConfirm } = useApp();
  const [isStarting, setIsStarting] = useState(false);
  const [isBuilding, setIsBuilding] = useState(false);

  const isRunning = queueProgress?.status === 'running';
  const isPaused = queueProgress?.status === 'paused';

  const totalItems = queueProgress?.totalQueue ?? queue.length;
  const processedItems = queueProgress?.processedCount ?? 0;
  const progressPercent = totalItems > 0 ? Math.min(100, Math.round((processedItems / totalItems) * 100)) : 0;

  const handleStartQueue = async () => {
    setIsStarting(true);
    try {
      await api.startQueue({ ignoreScheduleLimits: true });
      addToast({
        type: 'success',
        title: 'Fila Iniciada',
        message: 'Motor de postagens em processamento contínuo com intervalos anti-ban.',
      });
      await refreshQueue();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Falha ao Iniciar', message: err.message });
    } finally {
      setIsStarting(false);
    }
  };

  const handlePauseQueue = async () => {
    try {
      await api.pauseQueue();
      addToast({ type: 'info', title: 'Fila Pausada', message: 'Envios pausados temporariamente.' });
      await refreshQueue();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro', message: err.message });
    }
  };

  const handleStopQueue = async () => {
    showConfirm({
      title: 'Parar Fila de Postagens',
      message: 'Deseja interromper o ciclo atual de postagens? O progresso não enviado permanecerá na fila.',
      isDanger: true,
      confirmLabel: 'Parar Fila',
      onConfirm: async () => {
        try {
          await api.stopQueue();
          addToast({ type: 'info', title: 'Fila Interrompida', message: 'A fila foi interrompida com segurança.' });
          await refreshQueue();
        } catch (err: any) {
          addToast({ type: 'error', title: 'Erro', message: err.message });
        }
      },
    });
  };

  const handleResetQueue = async () => {
    try {
      await api.resetQueue();
      addToast({ type: 'info', title: 'Fila Resetada', message: 'Itens retornados ao estado pendente.' });
      await refreshQueue();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro', message: err.message });
    }
  };

  const handleBuildQueue = async () => {
    setIsBuilding(true);
    try {
      await api.buildQueue();
      addToast({
        type: 'success',
        title: 'Fila Montada',
        message: 'Fila montada com sucesso baseada nos grupos aprovados e conteúdos ativos.',
      });
      await refreshQueue();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Falha ao Montar', message: err.message });
    } finally {
      setIsBuilding(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header com Control Bar no Estilo Apple Player */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
            <span>Fila &amp; Execução Anti-Ban</span>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                isRunning
                  ? 'border-cyan-500/25 bg-cyan-500/10 text-cyan-800 dark:text-cyan-300'
                  : isPaused
                  ? 'border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                  : 'border-black/[0.06] dark:border-white/[0.08] bg-black/[0.03] dark:bg-white/[0.05] text-slate-600 dark:text-slate-400'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isRunning
                    ? 'bg-cyan-500 animate-pulse'
                    : isPaused
                    ? 'bg-amber-500'
                    : 'bg-slate-400'
                }`}
              />
              {isRunning ? 'Em Execução' : isPaused ? 'Pausada' : 'Em Repouso'}
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Delays humanizados (45s a 90s) &bull; Rotação de 6 copys sem repetição.
          </p>
        </div>

        {/* Toolbar de Controles */}
        <div className="flex flex-wrap items-center gap-2">
          {!isRunning ? (
            <HeroButton
              variant="primary"
              size="md"
              onClick={handleStartQueue}
              isLoading={isStarting}
              className="gap-2 shadow-sm cursor-pointer"
            >
              <Play size="16" variant="Bulk" className="iconsax-animated" />
              <span>{isStarting ? 'Iniciando...' : 'Iniciar Fila'}</span>
            </HeroButton>
          ) : (
            <HeroButton
              variant="secondary"
              size="md"
              onClick={handlePauseQueue}
              className="gap-2 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 cursor-pointer"
            >
              <Pause size="16" variant="Bulk" className="iconsax-animated" />
              <span>Pausar</span>
            </HeroButton>
          )}

          <HeroButton
            variant="secondary"
            size="md"
            onClick={handleStopQueue}
            className="gap-2 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
          >
            <Stop size="16" variant="Bulk" className="iconsax-animated" />
            <span>Parar</span>
          </HeroButton>

          <HeroButton
            variant="secondary"
            size="md"
            onClick={handleResetQueue}
            className="gap-2 cursor-pointer"
            title="Resetar itens rejeitados de volta para pendente"
          >
            <Refresh size="15" variant="Bulk" className="iconsax-animated" />
            <span>Resetar</span>
          </HeroButton>

          <HeroButton
            variant="outline"
            size="md"
            onClick={handleBuildQueue}
            isLoading={isBuilding}
            className="gap-2 cursor-pointer"
          >
            <TaskSquare size="16" variant="Bulk" className="iconsax-animated" />
            <span>{isBuilding ? 'Montando...' : 'Remontar Fila'}</span>
          </HeroButton>
        </div>
      </div>

      {/* Grid de Progresso & Métricas */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 text-xs">
        <HeroCard>
          <HeroCardHeader className="pb-1">
            <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">Total na Fila</span>
          </HeroCardHeader>
          <HeroCardContent>
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {totalItems}
            </span>
          </HeroCardContent>
        </HeroCard>

        <HeroCard>
          <HeroCardHeader className="pb-1">
            <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">Processados</span>
          </HeroCardHeader>
          <HeroCardContent>
            <span className="text-2xl font-bold tracking-tight text-cyan-600 dark:text-cyan-400 tabular-nums">
              {processedItems}
            </span>
          </HeroCardContent>
        </HeroCard>

        <HeroCard>
          <HeroCardHeader className="pb-1">
            <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">Postados com Sucesso</span>
          </HeroCardHeader>
          <HeroCardContent>
            <span className="text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400 tabular-nums">
              {queueProgress?.approvedCount ?? 0}
            </span>
          </HeroCardContent>
        </HeroCard>

        <HeroCard>
          <HeroCardHeader className="pb-1">
            <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">Rejeitados por Regra</span>
          </HeroCardHeader>
          <HeroCardContent>
            <span className="text-2xl font-bold tracking-tight text-rose-600 dark:text-rose-400 tabular-nums">
              {queueProgress?.rejectedCount ?? 0}
            </span>
          </HeroCardContent>
        </HeroCard>
      </div>

      {/* Barra de Progresso Global Apple */}
      {totalItems > 0 && (
        <HeroCard>
          <HeroCardContent className="py-4">
            <div className="flex items-center justify-between text-xs mb-1.5 font-medium">
              <span className="text-slate-700 dark:text-slate-300">
                Progresso Geral da Fila ({processedItems} de {totalItems})
              </span>
              <span className="font-mono text-[var(--accent)] font-semibold">{progressPercent}%</span>
            </div>
            <div className="w-full bg-black/[0.06] dark:bg-white/[0.08] h-2 rounded-full overflow-hidden">
              <div
                className="bg-[var(--accent)] h-full rounded-full transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </HeroCardContent>
        </HeroCard>
      )}

      {/* Terminal de Logs em Tempo Real com Design macOS Console */}
      <HeroCard className="overflow-hidden">
        <HeroCardHeader className="border-b border-black/[0.05] dark:border-white/[0.06] pb-3 bg-black/[0.02] dark:bg-white/[0.02]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-black/[0.05] dark:bg-white/[0.08] text-slate-700 dark:text-slate-300">
                <Terminal className="h-4 w-4" />
              </div>
              <HeroCardTitle className="text-xs sm:text-sm font-semibold">
                Console de Execução Anti-Ban em Tempo Real
              </HeroCardTitle>
            </div>
            <span className="text-[10px] text-slate-400 font-mono">Anti-Ban v2.0 &bull; Signal</span>
          </div>
        </HeroCardHeader>

        <HeroCardContent className="pt-3 font-mono text-xs">
          <div className="h-48 overflow-y-auto space-y-1.5 pr-2 select-text">
            {!queueProgress?.logs || queueProgress.logs.length === 0 ? (
              <p className="text-slate-400 dark:text-slate-500 py-6 text-center text-xs">
                Aguardando início da fila. Os eventos de postagem, pausas e confirmações aparecerão aqui.
              </p>
            ) : (
              queueProgress.logs.slice(-30).map((log) => {
                let color = 'text-slate-700 dark:text-slate-300';
                if (log.level === 'error') color = 'text-rose-600 dark:text-rose-400';
                if (log.level === 'warn') color = 'text-amber-600 dark:text-amber-400';
                if (log.level === 'success') color = 'text-emerald-600 dark:text-emerald-400';

                return (
                  <div key={log.id} className="flex items-start gap-2.5">
                    <span className="text-slate-400 text-[10px] shrink-0 font-medium">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                    <span className={`text-[11px] leading-relaxed ${color}`}>
                      {log.message}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </HeroCardContent>
      </HeroCard>

      {/* Guia Didático */}
      <StepGuide
        title="Como Funciona a Fila com Proteção Anti-Ban"
        subtitle="Entenda o mecanismo de envio humanizado e pausas de segurança"
        steps={[
          {
            number: 1,
            title: 'Montagem Automática',
            description:
              'A fila cruza cada grupo apto com seus conteúdos e escolhe a melhor variação sem repetição.',
          },
          {
            number: 2,
            title: 'Intervalos Dinâmicos',
            description:
              'Entre uma postagem e outra há uma pausa aleatória (ex: 45 a 90 segundos) para simular digitação humana.',
          },
          {
            number: 3,
            title: 'Modo Simulação',
            description:
              'Se o Modo Simulação estiver ativado nas configurações, o bot faz todo o processo sem enviar a mensagem real.',
          },
        ]}
        tip="Segurança em Primeiro Lugar: Nunca diminua os intervalos abaixo de 30 segundos para evitar bloqueios temporários da Meta."
      />
    </div>
  );
};
