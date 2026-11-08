import React, { useState } from 'react';
import { api } from '../../services/api';
import type { GroupScheduleList, WhatsAppGroupTarget } from '../../types';
import {
  Sparkles,
  CalendarRange,
  Clock,
  Users,
  CheckCircle2,
  AlertCircle,
  X,
  Sliders,
  ShieldCheck,
  Zap,
} from 'lucide-react';

interface AIGenerateListsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  targets: WhatsAppGroupTarget[];
}

export const AIGenerateListsModal: React.FC<AIGenerateListsModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  targets,
}) => {
  const [maxPerList, setMaxPerList] = useState(25);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [generatedLists, setGeneratedLists] = useState<GroupScheduleList[] | null>(null);
  const [insights, setInsights] = useState<{
    totalGroupsAnalyzed: number;
    classifiedNiches: Record<string, number>;
    summary: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleGenerate = async () => {
    setIsGenerating(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await api.autoGenerateLists(maxPerList, false);
      if (res.success) {
        setGeneratedLists(res.lists);
        setInsights(res.insights);
      } else {
        setErrorMsg('Nao foi possivel gerar as listas automotivas.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Falha ao processar classificacao por IA.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleApplyAll = async () => {
    if (!generatedLists || generatedLists.length === 0) return;
    setIsApplying(true);
    setErrorMsg(null);
    try {
      const res = await api.autoGenerateLists(maxPerList, true);
      if (res.success) {
        setSuccessMsg(`${res.lists.length} listas inteligentes foram criadas e gravadas com sucesso no sistema.`);
        setTimeout(() => {
          onSuccess();
          onClose();
        }, 1500);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao gravar listas inteligentes.');
    } finally {
      setIsApplying(false);
    }
  };

  const getNicheLabel = (key: string): string => {
    switch (key) {
      case 'divulgacao_links':
        return 'Divulgacao de Links & Aberto';
      case 'comercial_vendas':
        return 'Vendas & Catalogo';
      case 'networking_negocios':
        return 'Networking & Negocios';
      case 'cursos_educacao':
        return 'Cursos & Educacao';
      case 'espiritual_oraculos':
        return 'Espiritualidade & Oraculos';
      default:
        return 'Comunidades Gerais';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in overflow-y-auto">
      <div className="relative w-full max-w-3xl rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/95 p-6 shadow-2xl backdrop-blur-2xl my-8">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Cabecalho */}
        <div className="flex items-center gap-3 border-b border-slate-200 dark:border-slate-800/80 pb-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-purple-500/10 border border-purple-500/30 text-purple-600 dark:text-purple-400 shadow-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span>Segmentacao Inteligente de Grupos &amp; Janelas por IA</span>
              <span className="rounded-full bg-purple-500/15 border border-purple-500/30 px-2 py-0.5 text-[10px] font-semibold text-purple-700 dark:text-purple-300">
                Automatico
              </span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              A IA agrupa suas comunidades por nicho e define as janelas de horario de maior engajamento com protecao anti-ban
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-4 p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="mt-4 p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 text-xs flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Parametros de Geracao */}
        <div className="mt-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
                Tamanho Maximo por Lista
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Distribui comunidades em lotes balanceados para rotatividade segura (recomendado: 20 a 30)
              </span>
            </div>

            <div className="flex items-center gap-2">
              {[15, 20, 25, 30].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setMaxPerList(val)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                    maxPerList === val
                      ? 'border-purple-500 bg-purple-500/20 text-purple-700 dark:text-purple-300'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                  }`}
                >
                  {val} grupos
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isGenerating || targets.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs px-4 py-2 shadow-sm transition-all cursor-pointer disabled:opacity-50"
            >
              {isGenerating ? (
                <span>Analisando {targets.length} comunidades com IA...</span>
              ) : (
                <>
                  <Zap className="h-3.5 w-3.5" />
                  <span>Analisar Nichos e Propor Listas</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Resumo e Insights */}
        {insights && (
          <div className="mt-5 space-y-3 animate-in fade-in">
            <div className="flex items-center justify-between text-xs border-b border-slate-200 dark:border-slate-800 pb-2">
              <span className="font-bold text-slate-800 dark:text-slate-200">
                Distribuicao Semantica por Nicho
              </span>
              <span className="text-purple-600 dark:text-purple-400 font-semibold">
                {insights.totalGroupsAnalyzed} grupos analisados
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {Object.entries(insights.classifiedNiches).map(([key, count]) => (
                <div
                  key={key}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-2.5"
                >
                  <span className="block text-[10px] text-slate-500 dark:text-slate-400 uppercase font-semibold">
                    {getNicheLabel(key)}
                  </span>
                  <span className="text-sm font-bold text-slate-800 dark:text-slate-200">
                    {count} comunidades
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Previa das Listas Geradas */}
        {generatedLists && generatedLists.length > 0 && (
          <div className="mt-5 space-y-3 animate-in fade-in max-h-72 overflow-y-auto pr-1">
            <div className="flex items-center justify-between text-xs sticky top-0 bg-white dark:bg-slate-900 py-1 z-10">
              <span className="font-bold text-slate-800 dark:text-slate-200">
                Previa das Listas Prontas ({generatedLists.length})
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Horarios e dias pre-configurados pela IA
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {generatedLists.map((l) => (
                <div
                  key={l.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-3.5 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <strong className="font-bold text-slate-900 dark:text-slate-100">
                      {l.name}
                    </strong>
                    <span className="rounded-md bg-purple-500/15 border border-purple-500/30 text-purple-700 dark:text-purple-300 text-[10px] font-semibold px-2 py-0.5 whitespace-nowrap">
                      {l.scheduleType === 'weekdays' ? 'Dias Uteis' : 'Todos os Dias'}
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">
                    {l.description}
                  </p>

                  <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800/80 pt-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="flex items-center gap-1 font-medium">
                      <Clock className="h-3 w-3 text-cyan-600 dark:text-cyan-400" />
                      <span>{l.timeWindow?.startHour}h as {l.timeWindow?.endHour}h</span>
                    </span>
                    <span className="flex items-center gap-1 font-semibold text-purple-600 dark:text-purple-400">
                      <Users className="h-3 w-3" />
                      <span>{l.groupIds.length} grupos</span>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Rodape de Acoes */}
        <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Respeita intervalos anti-ban e regras de cada nicho.</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Fechar
            </button>

            {generatedLists && generatedLists.length > 0 && (
              <button
                type="button"
                onClick={handleApplyAll}
                disabled={isApplying}
                className="rounded-xl bg-purple-600 hover:bg-purple-500 active:bg-purple-700 text-white text-xs font-bold px-5 py-2 shadow-sm transition-all cursor-pointer flex items-center gap-1.5"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{isApplying ? 'Gravando no Sistema...' : 'Salvar Todas as Listas da IA'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
