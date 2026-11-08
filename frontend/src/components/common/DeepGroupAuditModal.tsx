import React, { useState, useEffect, useMemo } from 'react';
import { api } from '../../services/api';
import type { DeepGroupAuditReport, GroupAuditItem } from '../../types';
import {
  Sparkles,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Search,
  Filter,
  RefreshCw,
  X,
  Lock,
  Radio,
  FileText,
  Sliders,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

interface DeepGroupAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyRecommendedPolicy?: () => void;
}

export const DeepGroupAuditModal: React.FC<DeepGroupAuditModalProps> = ({
  isOpen,
  onClose,
  onApplyRecommendedPolicy,
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [report, setReport] = useState<DeepGroupAuditReport | null>(null);
  const [search, setSearch] = useState('');
  const [filterRisk, setFilterRisk] = useState<'all' | 'high' | 'medium' | 'low'>('all');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && !report) {
      runAudit();
    }
  }, [isOpen]);

  const runAudit = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.getDeepGroupAudit();
      if (res.success && res.report) {
        setReport(res.report);
      } else {
        setErrorMsg('Nao foi possivel carregar o relatorio de auditoria.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Falha ao executar auditoria por IA.');
    } finally {
      setIsLoading(false);
    }
  };

  const filteredGroups = useMemo(() => {
    if (!report?.groups) return [];
    return report.groups.filter((g) => {
      const matchSearch =
        !search ||
        g.groupName.toLowerCase().includes(search.toLowerCase()) ||
        g.rulesSummary.toLowerCase().includes(search.toLowerCase());
      if (!matchSearch) return false;

      if (filterRisk === 'high') return g.riskLevel === 'high';
      if (filterRisk === 'medium') return g.riskLevel === 'medium';
      if (filterRisk === 'low') return g.riskLevel === 'low';

      return true;
    });
  }, [report, search, filterRisk]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-5xl max-h-[90vh] flex flex-col rounded-3xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden text-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 p-5 bg-slate-950/50">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                <span>Auditoria Minuciosa de Grupos por Inteligencia Artificial</span>
                <span className="rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 text-[10px] font-bold px-2 py-0.5">
                  Analise Profunda
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Auditoria semantica de descricoes, regras de banimento, vulnerabilidades e recomendacao de politicas
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={runAudit}
              disabled={isLoading}
              className="rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-cyan-400 ${isLoading ? 'animate-spin' : ''}`} />
              <span>{isLoading ? 'Auditando...' : 'Reavaliar Grupos'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs text-slate-300">
          {errorMsg && (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {isLoading ? (
            <div className="p-12 text-center space-y-3">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-3xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 animate-spin">
                <RefreshCw className="h-6 w-6" />
              </div>
              <h4 className="text-sm font-bold text-slate-200">A Inteligencia Artificial esta auditando seus grupos...</h4>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Examinando descricoes, identificando nichos, analisando regras de banimento e gerando recomendacoes de protecao.
              </p>
            </div>
          ) : report ? (
            <>
              {/* Executive Summary & Score Banner */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 flex flex-col justify-between">
                  <span className="text-[11px] text-slate-400 font-medium">Pontuacao Geral de Saude</span>
                  <div className="flex items-baseline gap-2 pt-2">
                    <span className="text-3xl font-black text-emerald-400 font-mono">
                      {report.overallHealthScore}
                    </span>
                    <span className="text-xs text-slate-400">/ 100</span>
                  </div>
                  <span className="text-[10px] text-emerald-400/80 pt-1">Comunidades protegidas</span>
                </div>

                <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 flex flex-col justify-between">
                  <span className="text-[11px] text-slate-400 font-medium">Total de Grupos Auditados</span>
                  <div className="text-2xl font-black text-slate-100 pt-2 font-mono">
                    {report.totalGroups}
                  </div>
                  <span className="text-[10px] text-slate-400 pt-1">100% analisados a fundo</span>
                </div>

                <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 flex flex-col justify-between">
                  <span className="text-[11px] text-slate-400 font-medium">Seguros para Divulgacao</span>
                  <div className="text-2xl font-black text-cyan-400 pt-2 font-mono">
                    {report.safeForPostingCount}
                  </div>
                  <span className="text-[10px] text-cyan-400/80 pt-1">Grupos abertos de links/vendas</span>
                </div>

                <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 flex flex-col justify-between">
                  <span className="text-[11px] text-slate-400 font-medium">Sob Minha Administracao</span>
                  <div className="text-2xl font-black text-indigo-400 pt-2 font-mono">
                    {report.adminControlledCount}
                  </div>
                  <span className="text-[10px] text-indigo-400/80 pt-1">Prontos para blindagem total</span>
                </div>
              </div>

              {/* Resumo Executivo da IA */}
              <div className="p-4 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-200">
                <strong className="block text-xs font-bold text-cyan-100 mb-1 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
                  <span>Parecer Tecnico da IA sobre suas Comunidades:</span>
                </strong>
                <p className="text-xs leading-relaxed text-slate-300">
                  {report.executiveSummary}
                </p>
              </div>

              {/* Filtros e Busca */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                <div className="relative w-full sm:w-72">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar por grupo ou regra..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <span className="text-xs text-slate-400 font-medium">Filtrar Risco:</span>
                  <select
                    value={filterRisk}
                    onChange={(e: any) => setFilterRisk(e.target.value)}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200"
                  >
                    <option value="all">Todos os Riscos ({report.groups.length})</option>
                    <option value="low">Risco Baixo</option>
                    <option value="medium">Risco Moderado</option>
                    <option value="high">Risco Alto</option>
                  </select>
                </div>
              </div>

              {/* Cards de Grupos Auditados */}
              <div className="space-y-3">
                {filteredGroups.length === 0 ? (
                  <div className="p-8 text-center text-slate-400">
                    Nenhum grupo encontrado com os filtros selecionados.
                  </div>
                ) : (
                  filteredGroups.map((g) => (
                    <div
                      key={g.groupId}
                      className="p-4 rounded-2xl border border-slate-800 bg-slate-950/60 space-y-3 hover:border-slate-700 transition-colors"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
                        <div>
                          <strong className="text-sm font-bold text-slate-100">{g.groupName}</strong>
                          <span className="block text-[10px] text-slate-500 font-mono">{g.groupId}</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {/* Badge Categoria */}
                          <span className="rounded-full bg-slate-800 border border-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                            {g.category === 'divulgacao_links' && 'Divulgacao de Links'}
                            {g.category === 'comercial_vendas' && 'Comercial & Vendas'}
                            {g.category === 'espiritual_oraculos' && 'Espiritualidade & Oraculos'}
                            {g.category === 'educacional_aulas' && 'Cursos & Aulas'}
                            {g.category === 'grupo_fechado' && 'Grupo Fechado / Avisos'}
                            {g.category === 'comunidade_geral' && 'Comunidade Geral'}
                          </span>

                          {/* Badge Seguranca de Postagem */}
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                              g.postingSafety === 'safe'
                                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                                : g.postingSafety === 'caution'
                                ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                                : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                            }`}
                          >
                            {g.postingSafety === 'safe' && 'Seguro para Postar'}
                            {g.postingSafety === 'caution' && 'Postar com Cautela'}
                            {g.postingSafety === 'restricted' && 'Nao Postar (Risco Ban)'}
                          </span>

                          {/* Badge Nivel de Risco */}
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                              g.riskLevel === 'low'
                                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                                : g.riskLevel === 'medium'
                                ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                                : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                            }`}
                          >
                            Risco {g.riskLevel === 'low' ? 'Baixo' : g.riskLevel === 'medium' ? 'Moderado' : 'Alto'}
                          </span>
                        </div>
                      </div>

                      {/* Regras e Analise */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                        <div className="space-y-1">
                          <span className="text-slate-400 font-semibold block">Regras Detectadas pela IA:</span>
                          <p className="text-slate-300">{g.rulesSummary}</p>
                        </div>

                        <div className="space-y-1">
                          <span className="text-slate-400 font-semibold block">Vulnerabilidades Identificadas:</span>
                          <ul className="list-disc pl-4 space-y-0.5 text-rose-300/90">
                            {g.vulnerabilitiesFound.map((v, i) => (
                              <li key={i}>{v}</li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      {/* Acoes Recomendadas */}
                      <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 space-y-1 text-[11px]">
                        <span className="text-cyan-400 font-semibold block">Recomendacoes de Seguranca:</span>
                        <div className="flex flex-wrap gap-1.5">
                          {g.recommendedActions.map((act, i) => (
                            <span key={i} className="inline-flex items-center gap-1 text-slate-300 bg-slate-800 px-2 py-0.5 rounded-md">
                              <CheckCircle2 className="h-3 w-3 text-cyan-400" />
                              <span>{act}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="border-t border-slate-800 p-4 bg-slate-950/70 flex justify-between items-center text-xs">
          <span className="text-slate-400">Auditoria Continua por IA - Google Gemini &amp; Heuristica Semantica</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2 font-semibold text-slate-200 transition-colors"
          >
            Fechar Relatorio
          </button>
        </div>
      </div>
    </div>
  );
};
