import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../../services/api';
import { HeroCard } from '../ui/HeroCard';
import { HeroBadge } from '../ui/HeroBadge';
import { HeroButton } from '../ui/HeroButton';
import type { AbandonedFunnelStats } from '../../types';
import {
  DollarSign,
  Send,
  CheckCircle2,
  Clock,
  RefreshCw,
  TrendingUp,
  MessageCircle,
  Sparkles,
} from 'lucide-react';

export const AbandonedCheckoutCard: React.FC = () => {
  const [stats, setStats] = useState<AbandonedFunnelStats | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isTriggering, setIsTriggering] = useState(false);
  const [lastCheckMessage, setLastCheckMessage] = useState<string | null>(null);

  const fetchStats = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.getAbandonedFunnelStats();
      if (res.success && res.stats) {
        setStats(res.stats);
      }
    } catch (err) {
      console.error('Erro ao carregar estatísticas do funil:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  const handleTriggerCheck = async () => {
    setIsTriggering(true);
    setLastCheckMessage(null);
    try {
      const res = await api.triggerAbandonedFunnelCheck();
      if (res.success) {
        setLastCheckMessage(
          res.sent > 0
            ? `${res.sent} lembrete(s) amigável(is) enviado(s) via WhatsApp com sucesso!`
            : 'Varredura concluída. Nenhum checkout pendente precisando de lembrete no momento.'
        );
        fetchStats();
      }
    } catch (err: any) {
      console.error('Erro ao acionar verificação de checkout abandonado:', err);
      setLastCheckMessage('Falha ao executar varredura.');
    } finally {
      setIsTriggering(false);
    }
  };

  const formattedAmount = (stats?.recoveredAmount || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });

  return (
    <HeroCard className="p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-black/5 dark:border-white/5 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shadow-sm">
            <DollarSign className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Funil de Recuperação de PIX e Checkouts
              </h3>
              <HeroBadge variant="success" size="sm" icon={MessageCircle}>
                WhatsApp 15m
              </HeroBadge>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Dispara lembrete cordial com código PIX e suporte após 15 minutos de abandono.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <HeroButton
            variant="secondary"
            size="sm"
            icon={RefreshCw}
            loading={isLoading}
            onClick={fetchStats}
          >
            Atualizar
          </HeroButton>
          <HeroButton
            variant="primary"
            size="sm"
            icon={Send}
            loading={isTriggering}
            onClick={handleTriggerCheck}
          >
            Verificar Agora
          </HeroButton>
        </div>
      </div>

      {/* Grid de Métricas */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-black/5 dark:border-white/5">
          <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 text-xs mb-1 font-medium">
            <Clock className="h-3.5 w-3.5 text-amber-500" />
            Pendentes Atuais
          </div>
          <div className="text-xl font-bold text-slate-900 dark:text-white font-mono">
            {stats?.totalPending ?? 0}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-indigo-500/5 border border-indigo-500/20">
          <div className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 text-xs mb-1 font-medium">
            <Send className="h-3.5 w-3.5" />
            Lembretes Enviados
          </div>
          <div className="text-xl font-bold text-indigo-600 dark:text-indigo-400 font-mono">
            {stats?.remindersSent ?? 0}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-emerald-500/5 border border-emerald-500/20">
          <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 text-xs mb-1 font-medium">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Vendas Recuperadas
          </div>
          <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 font-mono">
            {stats?.recoveredCount ?? 0}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-purple-500/5 border border-purple-500/20">
          <div className="flex items-center gap-1.5 text-purple-600 dark:text-purple-400 text-xs mb-1 font-medium">
            <TrendingUp className="h-3.5 w-3.5" />
            Valor Recuperado
          </div>
          <div className="text-xl font-bold text-purple-600 dark:text-purple-400 font-mono">
            {formattedAmount}
          </div>
        </div>
      </div>

      {lastCheckMessage && (
        <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-300 flex items-center gap-2 border border-black/5 dark:border-white/5 animate-fade-in">
          <Sparkles className="h-4 w-4 text-emerald-500 shrink-0" />
          <span>{lastCheckMessage}</span>
        </div>
      )}
    </HeroCard>
  );
};
