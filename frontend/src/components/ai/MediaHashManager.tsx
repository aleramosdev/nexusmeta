import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../../services/api';
import { HeroCard } from '../ui/HeroCard';
import { HeroBadge } from '../ui/HeroBadge';
import { HeroButton } from '../ui/HeroButton';
import type { MediaHashRecord, MediaHashStats } from '../../types';
import {
  Database,
  Sparkles,
  ShieldCheck,
  Ban,
  Search,
  RefreshCw,
  Image as ImageIcon,
  CheckCircle2,
  AlertTriangle,
  FileCode,
  Zap,
} from 'lucide-react';

export const MediaHashManager: React.FC = () => {
  const [stats, setStats] = useState<MediaHashStats | null>(null);
  const [hashes, setHashes] = useState<MediaHashRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [mediaTypeFilter, setMediaTypeFilter] = useState<string>('');
  const [verdictFilter, setVerdictFilter] = useState<string>('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const fetchStats = useCallback(async () => {
    try {
      const res = await api.getMediaHashStats();
      if (res.success && res.stats) {
        setStats(res.stats);
      }
    } catch (err) {
      console.error('Erro ao carregar estatísticas de hashes:', err);
    }
  }, []);

  const fetchHashes = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.getMediaHashes({
        search: search.trim() || undefined,
        mediaType: mediaTypeFilter || undefined,
        verdict: verdictFilter || undefined,
        limit: 50,
      });
      if (res.success) {
        setHashes(res.hashes || []);
      }
    } catch (err) {
      console.error('Erro ao carregar hashes de mídias:', err);
    } finally {
      setIsLoading(false);
    }
  }, [search, mediaTypeFilter, verdictFilter]);

  useEffect(() => {
    fetchStats();
    fetchHashes();
  }, [fetchStats, fetchHashes]);

  const handleUpdateVerdict = async (hash: string, newVerdict: 'safe' | 'prohibited') => {
    setActionLoading(hash);
    try {
      const res = await api.updateMediaHashVerdict(
        hash,
        newVerdict,
        newVerdict === 'prohibited' ? 'Marcado manualmente como proibido pelo administrador' : 'Aprovado manualmente pelo administrador'
      );
      if (res.success) {
        setHashes((prev) =>
          prev.map((item) => (item.hash === hash ? { ...item, verdict: newVerdict } : item))
        );
        fetchStats();
      }
    } catch (err) {
      console.error('Erro ao atualizar veredito do hash:', err);
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <HeroCard className="p-5 sm:p-6 space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-black/5 dark:border-white/5 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 shadow-sm">
            <Database className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Banco de Hashes de Mídias (Zero Gasto de Tokens)
              </h3>
              <HeroBadge variant="purple" size="sm">
                Perceptual & SHA-256
              </HeroBadge>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Figurinhas, memes e imagens repetidas são checados no banco antes da IA, poupando 100% de tokens e respondendo em &lt; 1ms.
            </p>
          </div>
        </div>

        <HeroButton
          variant="secondary"
          size="sm"
          icon={RefreshCw}
          loading={isLoading}
          onClick={() => {
            fetchStats();
            fetchHashes();
          }}
        >
          Atualizar Hashes
        </HeroButton>
      </div>

      {/* Métricas e Economia */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-black/5 dark:border-white/5">
          <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 text-xs mb-1 font-medium">
            <FileCode className="h-4 w-4 text-indigo-500" />
            Total de Hashes
          </div>
          <div className="text-xl font-bold text-slate-900 dark:text-white font-mono">
            {stats?.totalHashes ?? 0}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-emerald-500/5 border border-emerald-500/20">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 text-xs mb-1 font-medium">
            <Zap className="h-4 w-4" />
            Economia de Chamadas (Hits)
          </div>
          <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 font-mono">
            {stats?.totalHits ?? 0}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-purple-500/5 border border-purple-500/20">
          <div className="flex items-center gap-2 text-purple-600 dark:text-purple-400 text-xs mb-1 font-medium">
            <Sparkles className="h-4 w-4" />
            Tokens Poupados (Est.)
          </div>
          <div className="text-xl font-bold text-purple-600 dark:text-purple-400 font-mono">
            {(stats?.tokensSavedEstimate ?? 0).toLocaleString()}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-rose-500/5 border border-rose-500/20">
          <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 text-xs mb-1 font-medium">
            <Ban className="h-4 w-4" />
            Mídias Bloqueadas
          </div>
          <div className="text-xl font-bold text-rose-600 dark:text-rose-400 font-mono">
            {stats?.prohibitedCount ?? 0}
          </div>
        </div>
      </div>

      {/* Barra de Filtros */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar por hash, motivo ou categoria..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={mediaTypeFilter}
            onChange={(e) => setMediaTypeFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option value="">Todos os Tipos</option>
            <option value="sticker">Figurinha</option>
            <option value="image">Imagem</option>
            <option value="video">Vídeo</option>
            <option value="audio">Áudio</option>
          </select>

          <select
            value={verdictFilter}
            onChange={(e) => setVerdictFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option value="">Todos os Vereditos</option>
            <option value="safe">Liberadas (Safe)</option>
            <option value="prohibited">Bloqueadas (Prohibited)</option>
            <option value="suspicious">Suspeitas (Suspicious)</option>
          </select>
        </div>
      </div>

      {/* Lista de Hashes */}
      <div className="overflow-x-auto rounded-xl border border-black/5 dark:border-white/5">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-100/70 dark:bg-slate-900/70 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px] font-mono">
            <tr>
              <th className="py-2.5 px-3">Tipo</th>
              <th className="py-2.5 px-3">Hash (SHA-256)</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3">Hits (Reuso)</th>
              <th className="py-2.5 px-3">Motivo / Categoria</th>
              <th className="py-2.5 px-3 text-right">Ação Rápida</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/5 dark:divide-white/5 font-sans">
            {hashes.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center py-8 text-slate-400">
                  {isLoading ? 'Carregando hashes...' : 'Nenhum hash registrado ainda. Ao receber mensagens com imagens ou figurinhas, o bot os registrará automaticamente.'}
                </td>
              </tr>
            ) : (
              hashes.map((item) => (
                <tr key={item.hash} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="py-3 px-3">
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-300 capitalize">
                      <ImageIcon className="h-3 w-3 text-slate-400" />
                      {item.media_type}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    <span title={item.hash}>
                      {item.hash.substring(0, 10)}...{item.hash.substring(item.hash.length - 8)}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    {item.verdict === 'safe' && (
                      <HeroBadge variant="success" size="sm" icon={ShieldCheck}>
                        Liberada
                      </HeroBadge>
                    )}
                    {item.verdict === 'prohibited' && (
                      <HeroBadge variant="danger" size="sm" icon={Ban}>
                        Bloqueada
                      </HeroBadge>
                    )}
                    {item.verdict === 'suspicious' && (
                      <HeroBadge variant="warning" size="sm" icon={AlertTriangle}>
                        Suspeita
                      </HeroBadge>
                    )}
                  </td>
                  <td className="py-3 px-3 font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                    {item.hit_count} hits
                  </td>
                  <td className="py-3 px-3 text-slate-500 dark:text-slate-400 text-xs">
                    <div className="font-medium text-slate-700 dark:text-slate-200">
                      {item.category || 'Geral'}
                    </div>
                    {item.reason && (
                      <div className="text-[11px] text-slate-400 truncate max-w-xs" title={item.reason}>
                        {item.reason}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      {item.verdict !== 'prohibited' ? (
                        <button
                          type="button"
                          onClick={() => handleUpdateVerdict(item.hash, 'prohibited')}
                          disabled={actionLoading === item.hash}
                          className="px-2 py-1 rounded-lg text-[11px] font-medium bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 dark:text-rose-400 transition-colors inline-flex items-center gap-1"
                        >
                          <Ban className="h-3 w-3" />
                          Bloquear
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleUpdateVerdict(item.hash, 'safe')}
                          disabled={actionLoading === item.hash}
                          className="px-2 py-1 rounded-lg text-[11px] font-medium bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-400 transition-colors inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          Liberar
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </HeroCard>
  );
};
