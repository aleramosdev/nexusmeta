import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { api } from '../../services/api';
import { StepGuide } from '../common/StepGuide';
import type { WhatsAppGroupTarget } from '../../types';
import {
  HeroCard,
  HeroCardHeader,
  HeroCardTitle,
  HeroCardDescription,
  HeroCardContent,
  HeroButton,
  HeroChip,
  HeroSegmentedControl,
} from '../ui';
import {
  People,
  SearchNormal1,
  MagicStar,
  ShieldTick,
  TickCircle,
  Danger,
  SecuritySafe,
  CloseCircle,
  Crown,
  Refresh,
  ArrowRight2,
} from 'iconsax-react';
import {
  Layers,
  Megaphone,
  Users,
} from 'lucide-react';

export const GroupsTab: React.FC = () => {
  const { targets, refreshTargets, addToast, setActiveTab } = useApp();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'admin' | 'approved' | 'restricted'>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isAuditing, setIsAuditing] = useState(false);
  const [inspectGroup, setInspectGroup] = useState<WhatsAppGroupTarget | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && inspectGroup) {
        setInspectGroup(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [inspectGroup]);

  const filteredGroups = useMemo(() => {
    return targets.filter((t) => {
      const matchSearch =
        !search ||
        t.name.toLowerCase().includes(search.toLowerCase()) ||
        t.id.toLowerCase().includes(search.toLowerCase());
      if (!matchSearch) return false;

      if (filter === 'approved') return t.aiClassification?.canPost === true;
      if (filter === 'restricted') return t.isReadOnly || t.aiClassification?.canPost === false;
      if (filter === 'admin') return t.iAmAdmin || t.isOwner;

      return true;
    });
  }, [targets, search, filter]);

  const counts = useMemo(() => {
    return {
      all: targets.length,
      admin: targets.filter((t) => t.iAmAdmin || t.isOwner).length,
      approved: targets.filter((t) => t.aiClassification?.canPost === true).length,
      restricted: targets.filter((t) => t.isReadOnly || t.aiClassification?.canPost === false).length,
    };
  }, [targets]);

  const handleToggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(new Set(filteredGroups.map((g) => g.id)));
    } else {
      setSelectedIds(new Set());
    }
  };

  const handleToggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleClassifyAll = async () => {
    setIsAuditing(true);
    try {
      addToast({
        type: 'info',
        title: 'Auditoria Iniciada',
        message: 'A IA está analisando as regras e títulos de cada grupo...',
      });
      await api.classifyAllTargets();
      await refreshTargets();
      addToast({
        type: 'success',
        title: 'Auditoria Concluída',
        message: 'Todos os grupos foram classificados com sucesso pela IA.',
      });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro na Auditoria', message: err.message });
    } finally {
      setIsAuditing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header com Totais & Botão de Auditoria */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
            <span>Grupos &amp; Alvos de Divulgação</span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08] text-slate-600 dark:text-slate-300 tabular-nums">
              {targets.length} {targets.length === 1 ? 'grupo' : 'grupos'}
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Auditoria semântica de regras por IA para prevenção contra banimentos.
          </p>
        </div>

        <HeroButton
          variant="primary"
          size="md"
          onClick={handleClassifyAll}
          isLoading={isAuditing}
          className="gap-2 shrink-0 shadow-sm cursor-pointer"
        >
          <MagicStar size="16" variant="Bulk" className={`iconsax-animated ${isAuditing ? 'animate-spin' : ''}`} />
          <span>{isAuditing ? 'Auditando com IA...' : 'Classificar com IA'}</span>
        </HeroButton>
      </div>

      {/* Barra de Filtros & Busca no Estilo macOS Toolbar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Apple Segmented Control para Filtros */}
        <HeroSegmentedControl
          value={filter}
          onChange={(val) => setFilter(val as any)}
          options={[
            { id: 'all', label: 'Todos', count: counts.all },
            { id: 'admin', label: 'Minhas Comunidades', count: counts.admin, icon: ShieldTick },
            { id: 'approved', label: 'Aprovados', count: counts.approved, icon: TickCircle },
            { id: 'restricted', label: 'Restritos', count: counts.restricted, icon: SecuritySafe },
          ]}
        />

        {/* Input de Busca */}
        <div className="relative w-full md:w-72">
          <SearchNormal1 size="14" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 iconsax-animated" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar nome do grupo ou ID..."
            className="w-full h-9 rounded-xl border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#14161d] pl-9 pr-8 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              aria-label="Limpar busca"
            >
              <CloseCircle size="14" variant="Bulk" className="iconsax-animated" />
            </button>
          )}
        </div>
      </div>

      {/* Tabela de Grupos com Design Apple */}
      <div className="overflow-hidden rounded-2xl border border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#14161d] shadow-[0_1px_3px_rgba(0,0,0,0.04),0_6px_18px_rgba(0,0,0,0.02)] dark:shadow-none">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[680px]">
            <thead>
              <tr className="border-b border-black/[0.06] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.02] text-slate-500 dark:text-slate-400 select-none">
                <th className="p-3.5 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={
                      filteredGroups.length > 0 &&
                      filteredGroups.every((g) => selectedIds.has(g.id))
                    }
                    onChange={(e) => handleToggleSelectAll(e.target.checked)}
                    className="rounded border-black/20 dark:border-white/20 text-[var(--accent)] focus:ring-0 cursor-pointer"
                    aria-label="Selecionar todos os grupos visíveis"
                  />
                </th>
                <th className="p-3.5 font-semibold text-slate-700 dark:text-slate-300">Grupo</th>
                <th className="p-3.5 font-semibold text-slate-700 dark:text-slate-300">Papel</th>
                <th className="p-3.5 font-semibold text-slate-700 dark:text-slate-300">Membros</th>
                <th className="p-3.5 font-semibold text-slate-700 dark:text-slate-300">Auditoria IA</th>
                <th className="p-3.5 font-semibold text-slate-700 dark:text-slate-300 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06] text-slate-600 dark:text-slate-300">
              {targets.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-14 text-center">
                    <div className="max-w-md mx-auto space-y-3">
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 mx-auto">
                        <People size="28" variant="Bulk" className="iconsax-animated" />
                      </div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                        Nenhum grupo sincronizado ainda
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        Seus grupos e comunidades só aparecerão aqui após você conectar seu aparelho WhatsApp. A sincronização é feita em tempo real automaticamente.
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('whatsapp')}
                        className="py-2.5 px-4 rounded-xl bg-[var(--accent)] hover:opacity-90 text-[var(--accent-foreground)] font-bold text-xs inline-flex items-center gap-2 cursor-pointer shadow-xs transition-all mt-1"
                      >
                        <span>Conectar WhatsApp & Sincronizar Grupos</span>
                        <ArrowRight2 size="14" variant="Linear" />
                      </button>
                    </div>
                  </td>
                </tr>
              ) : filteredGroups.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <People size="32" variant="Bulk" className="mx-auto mb-2 text-slate-300 dark:text-slate-600 iconsax-animated" />
                    <p className="text-xs font-medium">Nenhum grupo encontrado com os filtros atuais.</p>
                  </td>
                </tr>
              ) : (
                filteredGroups.map((g) => {
                  const isSelected = selectedIds.has(g.id);
                  const isApto = g.aiClassification?.canPost;
                  const isReadOnly = g.isReadOnly;

                  return (
                    <tr
                      key={g.id}
                      className={`hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors ${
                        isSelected ? 'bg-[var(--accent)]/[0.06]' : ''
                      }`}
                    >
                      <td className="p-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelectOne(g.id)}
                          className="rounded border-black/20 dark:border-white/20 text-[var(--accent)] focus:ring-0 cursor-pointer"
                          aria-label={`Selecionar ${g.name}`}
                        />
                      </td>

                      <td className="p-3.5 max-w-sm">
                        <div className="flex flex-col">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              onClick={() => setInspectGroup(g)}
                              className="font-semibold text-slate-900 dark:text-slate-100 hover:text-[var(--accent)] cursor-pointer"
                            >
                              {g.name}
                            </span>
                            {g.isCommunityAnnounce ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-500 border border-amber-500/20" title="Canal oficial de avisos da Comunidade">
                                <Megaphone className="h-2.5 w-2.5" /> Canal de Avisos
                              </span>
                            ) : g.isCommunity ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-purple-500/10 px-2 py-0.5 text-[10px] font-medium text-purple-400 border border-purple-500/20" title="Comunidade raiz">
                                <Users className="h-2.5 w-2.5" /> Comunidade
                              </span>
                            ) : g.linkedParent ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-blue-500/10 px-2 py-0.5 text-[10px] font-medium text-blue-400 border border-blue-500/20" title="Subgrupo de Comunidade">
                                Subgrupo
                              </span>
                            ) : null}
                          </div>
                          {g.description ? (
                            <span className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">
                              {g.description}
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400 font-mono mt-0.5">
                              ID: {g.id.split('@')[0]}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="p-3.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {g.isOwner ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/25 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                              <Crown size="11" variant="Bulk" className="iconsax-animated" />
                              <span>Dono</span>
                            </span>
                          ) : g.iAmAdmin ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                              <ShieldTick size="11" variant="Bulk" className="iconsax-animated" />
                              <span>Admin</span>
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">Membro</span>
                          )}

                          {(g.iAmAdmin || g.isOwner) && (
                            <span
                              className={`rounded-full px-1.5 py-0.2 text-[9px] font-semibold ${
                                g.isBotActive !== false
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-black/[0.05] dark:bg-white/[0.06] text-slate-400'
                              }`}
                            >
                              {g.isBotActive !== false ? 'Bot ON' : 'Bot OFF'}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="p-3.5 font-mono text-slate-700 dark:text-slate-300 tabular-nums font-medium">
                        {g.participantsCount || '-'}
                      </td>

                      <td className="p-3.5">
                        {isReadOnly ? (
                          <HeroChip variant="danger" size="sm">
                            <SecuritySafe size="12" variant="Bulk" className="iconsax-animated" />
                            <span>Apenas Admins</span>
                          </HeroChip>
                        ) : g.aiClassification ? (
                          isApto ? (
                            <HeroChip variant="success" size="sm">
                              <TickCircle size="12" variant="Bulk" className="iconsax-animated" />
                              <span>Apto para Postar</span>
                            </HeroChip>
                          ) : (
                            <HeroChip variant="warning" size="sm">
                              <Danger size="12" variant="Bulk" className="iconsax-animated" />
                              <span>Restrito por Regras</span>
                            </HeroChip>
                          )
                        ) : (
                          <span className="text-slate-400 text-[11px]">Não auditado</span>
                        )}
                      </td>

                      <td className="p-3.5 text-right">
                        <HeroButton
                          variant="secondary"
                          size="sm"
                          onClick={() => setInspectGroup(g)}
                        >
                          Ver regras
                        </HeroButton>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Barra Flutuante de Seleção em Lote (Estilo Apple Action Dock) */}
      {selectedIds.size > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 px-4 py-2.5 rounded-2xl border border-black/10 dark:border-white/15 bg-white/95 dark:bg-[#181a24]/95 shadow-2xl backdrop-blur-2xl animate-in fade-in slide-in-from-bottom-4 text-xs">
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            {selectedIds.size} {selectedIds.size === 1 ? 'grupo selecionado' : 'grupos selecionados'}
          </span>

          <div className="h-4 w-px bg-black/10 dark:bg-white/10" />

          <HeroButton
            variant="ghost"
            size="sm"
            onClick={() => setSelectedIds(new Set())}
          >
            Desmarcar todos
          </HeroButton>
        </div>
      )}

      {/* Modal / Sheet de Inspeção do Grupo no Estilo macOS Dialog */}
      {inspectGroup && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setInspectGroup(null)}
        >
          <div
            className="relative w-full max-w-lg rounded-2xl border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#161820] p-6 shadow-2xl backdrop-blur-2xl animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="group-inspect-title"
          >
            <button
              type="button"
              onClick={() => setInspectGroup(null)}
              className="absolute top-4 right-4 p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              aria-label="Fechar"
            >
              <CloseCircle size="18" variant="Bulk" className="iconsax-animated" />
            </button>

            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
                <People size="20" variant="Bulk" className="iconsax-animated" />
              </div>
              <div className="pr-6">
                <h3 id="group-inspect-title" className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {inspectGroup.name}
                </h3>
                <span className="font-mono text-[11px] text-slate-400">
                  {inspectGroup.id} &bull; {inspectGroup.participantsCount || 0} membros
                </span>
              </div>
            </div>

            <div className="mt-5 space-y-3.5 text-xs">
              <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03] p-3.5 space-y-1">
                <strong className="block text-slate-800 dark:text-slate-200 font-semibold">
                  Descrição &amp; Regras Oficiais do Grupo
                </strong>
                <p className="text-slate-600 dark:text-slate-400 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
                  {inspectGroup.description || 'Nenhuma descrição fornecida pelo grupo.'}
                </p>
              </div>

              {inspectGroup.aiClassification && (
                <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03] p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <strong className="text-slate-800 dark:text-slate-200 font-semibold">
                      Parecer Semântico da Inteligência Artificial
                    </strong>
                    <HeroChip
                      variant={inspectGroup.aiClassification.canPost ? 'success' : 'warning'}
                      size="sm"
                    >
                      {inspectGroup.aiClassification.canPost ? 'Permite Divulgação' : 'Restrito'}
                    </HeroChip>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    {inspectGroup.aiClassification.reason}
                  </p>
                </div>
              )}
            </div>

            <div className="mt-6 flex justify-end">
              <HeroButton
                variant="secondary"
                size="md"
                onClick={() => setInspectGroup(null)}
              >
                Fechar
              </HeroButton>
            </div>
          </div>
        </div>
      )}

      {/* Guia Didático */}
      <StepGuide
        title="Entenda o Catálogo e a Auditoria Semântica de Grupos"
        subtitle="Como a Inteligência Artificial classifica onde é seguro postar sem tomar ban"
        steps={[
          {
            number: 1,
            title: 'Sincronização de Grupos',
            description: 'Todos os grupos do seu WhatsApp aparecem aqui automaticamente com contagem de membros.',
          },
          {
            number: 2,
            title: 'Auditoria de Regras por IA',
            description: 'A IA lê a descrição e regras do grupo para decidir se links são permitidos e qual nicho aceito.',
          },
          {
            number: 3,
            title: 'Filtro Anti-Spam',
            description: 'Grupos restritos (fechados para admins ou proibição de links) são ignorados para proteger seu chip.',
          },
        ]}
        tip="Identificação de Administração: Os grupos onde você é Dono ou Admin possuem badges dourados e verdes destacados."
      />
    </div>
  );
};
