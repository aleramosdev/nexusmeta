import React, { useState } from 'react';
import {
  Users,
  ShieldAlert,
  Zap,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  X,
  Copy,
  Check,
  RefreshCw,
  Lightbulb,
  ArrowRight,
  TrendingUp,
} from 'lucide-react';
import { api } from '../../services/api';
import { useApp } from '../../context/AppContext';
import { HeroButton, HeroAlert, HeroChip } from '../ui';
import type { SwarmPredictionResult, SwarmAgent } from '../../types';

interface SwarmPredictorModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMessage?: string;
  niche?: string;
  onApplyImprovedMessage?: (improvedMessage: string) => void;
}

export const SwarmPredictorModal: React.FC<SwarmPredictorModalProps> = ({
  isOpen,
  onClose,
  initialMessage = '',
  niche = 'Marketing e Vendas no WhatsApp',
  onApplyImprovedMessage,
}) => {
  const { addToast } = useApp();
  const [message, setMessage] = useState(initialMessage);
  const [targetType, setTargetType] = useState<'whatsapp_group' | 'instagram' | 'facebook'>('whatsapp_group');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SwarmPredictionResult | null>(null);
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleSimulate = async () => {
    if (!message.trim()) {
      setError('Por favor, informe uma mensagem ou copy para o enxame avaliar.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.predictSwarm({
        message: message.trim(),
        niche,
        targetType,
      });
      if (res.success && res.prediction) {
        setResult(res.prediction);
        addToast({
          type: 'success',
          title: 'Simulação MiroFish Concluída',
          message: 'O enxame de agentes finalizou a previsão coletiva com sucesso.',
        });
      } else {
        setError('Não foi possível obter resposta do motor de enxame.');
      }
    } catch (err: any) {
      setError(err.message || 'Falha ao processar a simulação do enxame.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyImproved = () => {
    if (result?.suggestedImprovement) {
      navigator.clipboard.writeText(result.suggestedImprovement);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
      addToast({
        type: 'info',
        title: 'Copiado',
        message: 'Versão otimizada pelo enxame copiada!',
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-3xl border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#141620] shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-black/[0.06] dark:border-white/[0.08] bg-black/[0.01] dark:bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--accent)]/15 border border-[var(--accent)]/30 text-[var(--accent)] shadow-xs">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold tracking-tight">
                  MiroFish Swarm Predictor
                </h2>
                <HeroChip variant="primary" size="sm">
                  IA de Enxame Coletivo
                </HeroChip>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Simula um ecossistema com múltiplos agentes psicológicos para prever bans, conversões e objeções antes do envio real.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Conteúdo com Scroll */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <HeroAlert variant="danger" title="Aviso do Enxame">
              {error}
            </HeroAlert>
          )}

          {/* Área de Entrada */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Mensagem / Copy em Teste:
              </label>
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setTargetType('whatsapp_group')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    targetType === 'whatsapp_group'
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                      : 'bg-black/[0.04] dark:bg-white/[0.05] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() => setTargetType('instagram')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    targetType === 'instagram'
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                      : 'bg-black/[0.04] dark:bg-white/[0.05] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Instagram
                </button>
                <button
                  type="button"
                  onClick={() => setTargetType('facebook')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    targetType === 'facebook'
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                      : 'bg-black/[0.04] dark:bg-white/[0.05] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Facebook
                </button>
              </div>
            </div>

            <textarea
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Cole aqui o texto da campanha, link ou anúncio que deseja que o enxame analise e preveja..."
              disabled={loading}
              className="w-full p-3.5 rounded-2xl border border-black/[0.1] dark:border-white/[0.12] bg-black/[0.02] dark:bg-white/[0.02] text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40 resize-none"
            />

            <div className="flex justify-end">
              <HeroButton
                variant="primary"
                size="md"
                onClick={handleSimulate}
                isLoading={loading}
                className="gap-2 font-bold"
              >
                <Sparkles className="h-4 w-4" />
                <span>Simular Enxame MiroFish</span>
              </HeroButton>
            </div>
          </div>

          {/* Resultados da Predição */}
          {result && (
            <div className="space-y-6 pt-4 border-t border-black/[0.06] dark:border-white/[0.08] animate-in fade-in duration-300">
              {/* Painel de Métricas Preditivas */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {/* Score de Conversão */}
                <div className="p-4 rounded-2xl border border-emerald-500/20 bg-emerald-500/10 flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider block">
                      Potencial de Conversão
                    </span>
                    <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono">
                      {result.conversionScore}%
                    </span>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Probabilidade estimada de cliques
                    </p>
                  </div>
                  <TrendingUp className="h-8 w-8 text-emerald-500/60" />
                </div>

                {/* Score de Risco de Ban */}
                <div className={`p-4 rounded-2xl border flex items-center justify-between ${
                  result.banRiskScore > 35
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                    : 'border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                }`}>
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider block">
                      Risco de Banimento / Report
                    </span>
                    <span className="text-2xl font-black font-mono">
                      {result.banRiskScore}%
                    </span>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {result.banRiskScore <= 20 ? 'Zona Segura • Risco Baixo' : result.banRiskScore <= 40 ? 'Zona Moderada' : 'Atenção • Gatilhos Agressivos'}
                    </p>
                  </div>
                  <ShieldAlert className="h-8 w-8 opacity-60" />
                </div>

                {/* Score de Engajamento */}
                <div className="p-4 rounded-2xl border border-sky-500/20 bg-sky-500/10 flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 uppercase tracking-wider block">
                      Engajamento Social
                    </span>
                    <span className="text-2xl font-black text-sky-600 dark:text-sky-400 font-mono">
                      {result.engagementScore}%
                    </span>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Capacidade de gerar conversa
                    </p>
                  </div>
                  <Zap className="h-8 w-8 text-sky-500/60" />
                </div>
              </div>

              {/* Sabedoria do Enxame (Swarm Wisdom) */}
              <div className="p-4 rounded-2xl border border-[var(--accent)]/30 bg-[var(--accent)]/10 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--accent)]">
                  <Lightbulb className="h-4 w-4" />
                  <span>Consenso da Multidão (Swarm Wisdom):</span>
                </div>
                <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed font-medium">
                  "{result.consensusSummary}"
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 italic">
                  💡 {result.swarmWisdom}
                </p>
              </div>

              {/* Feed dos Agentes do Enxame */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                  Reações Individuais dos Agentes do Enxame:
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {result.agents.map((agent: SwarmAgent) => (
                    <div
                      key={agent.id}
                      className="p-3.5 rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.02] space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-xl">{agent.avatar}</span>
                          <div>
                            <span className="font-bold block text-slate-800 dark:text-slate-200">
                              {agent.name}
                            </span>
                            <span className="text-[10px] text-slate-400 block">
                              {agent.role}
                            </span>
                          </div>
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          agent.sentiment === 'positive'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : agent.sentiment === 'critical' || agent.sentiment === 'negative'
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            : 'bg-slate-500/15 text-slate-600 dark:text-slate-400'
                        }`}>
                          {agent.sentiment === 'positive' ? 'Aprovado' : agent.sentiment === 'critical' ? 'Alerta' : agent.sentiment === 'negative' ? 'Rejeitado' : 'Neutro'}
                        </span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-300 italic text-[11px] bg-white/60 dark:bg-black/30 p-2.5 rounded-xl border border-black/[0.04] dark:border-white/[0.04]">
                        "{agent.reaction}"
                      </p>
                      <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1">
                        <span>Denunciaria: <strong>{agent.wouldReport ? 'Sim ⚠️' : 'Não ✅'}</strong></span>
                        <span>Clicaria no link: <strong>{agent.wouldClick ? 'Sim 🔥' : 'Não'}</strong></span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Objeções Críticas Levantadas */}
              {result.criticalObjections && result.criticalObjections.length > 0 && (
                <div className="p-4 rounded-2xl border border-black/[0.08] dark:border-white/[0.1] bg-black/[0.01] dark:bg-white/[0.02] space-y-2">
                  <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                    <span>Objeções Críticas Mapeadas pelo Enxame:</span>
                  </h4>
                  <ul className="space-y-1.5">
                    {result.criticalObjections.map((obj, i) => (
                      <li key={i} className="text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2">
                        <span className="text-amber-500 shrink-0 font-bold">&bull;</span>
                        <span>{obj}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Versão Aprimorada Sugerida pelo Enxame */}
              <div className="p-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    <span>Copy Otimizada Sugerida pelo Enxame (Risco Zero de Ban):</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyImproved}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-500 transition-colors flex items-center gap-1 cursor-pointer"
                    >
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copied ? 'Copiado!' : 'Copiar'}</span>
                    </button>
                    {onApplyImprovedMessage && (
                      <button
                        type="button"
                        onClick={() => {
                          onApplyImprovedMessage(result.suggestedImprovement);
                          onClose();
                          addToast({
                            type: 'success',
                            title: 'Copy Aplicada',
                            message: 'A versão otimizada pelo enxame foi transferida para a sua campanha!',
                          });
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-medium hover:opacity-90 transition-opacity flex items-center gap-1 cursor-pointer"
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                        <span>Aplicar na Campanha</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-white dark:bg-[#141620] border border-emerald-500/20 text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                  {result.suggestedImprovement}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
