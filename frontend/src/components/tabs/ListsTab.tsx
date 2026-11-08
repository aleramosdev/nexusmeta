import React, { useState, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { api } from '../../services/api';
import { StepGuide } from '../common/StepGuide';
import { AIGenerateListsModal } from './AIGenerateListsModal';
import type { GroupScheduleList } from '../../types';
import {
  CalendarRange,
  Plus,
  Clock,
  Users,
  Trash2,
  Edit3,
  X,
  Search,
  Sparkles,
  CheckCircle2,
  Filter,
} from 'lucide-react';

export const ListsTab: React.FC = () => {
  const { lists, targets, refreshAll, addToast, showConfirm } = useApp();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isAIGenerateOpen, setIsAIGenerateOpen] = useState(false);
  const [editingList, setEditingList] = useState<GroupScheduleList | null>(null);

  // Form State
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [scheduleType, setScheduleType] = useState<'all_days' | 'weekdays' | 'weekends'>('weekdays');
  const [startHour, setStartHour] = useState(9);
  const [endHour, setEndHour] = useState(19);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [groupSearch, setGroupSearch] = useState('');
  const [adminOnlyFilter, setAdminOnlyFilter] = useState(false);

  const filteredTargets = useMemo(() => {
    return targets.filter((t) => {
      const matchesSearch = t.name.toLowerCase().includes(groupSearch.toLowerCase());
      const matchesAdmin = adminOnlyFilter ? Boolean(t.iAmAdmin || t.isOwner) : true;
      return matchesSearch && matchesAdmin;
    });
  }, [targets, groupSearch, adminOnlyFilter]);

  const openCreate = () => {
    setEditingList(null);
    setName('');
    setDescription('');
    setScheduleType('weekdays');
    setStartHour(9);
    setEndHour(19);
    setSelectedGroupIds([]);
    setGroupSearch('');
    setAdminOnlyFilter(false);
    setIsModalOpen(true);
  };

  const openEdit = (l: GroupScheduleList) => {
    setEditingList(l);
    setName(l.name);
    setDescription(l.description);
    setScheduleType(l.scheduleType as any);
    setStartHour(l.timeWindow?.startHour ?? 9);
    setEndHour(l.timeWindow?.endHour ?? 19);
    setSelectedGroupIds(l.groupIds || []);
    setGroupSearch('');
    setAdminOnlyFilter(false);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    try {
      if (editingList) {
        await api.updateList(editingList.id, {
          name: name.trim(),
          description: description.trim(),
          scheduleType,
          timeWindow: { startHour, endHour },
          groupIds: selectedGroupIds,
        });
        addToast({ type: 'success', title: 'Atualizada', message: `Lista "${name}" atualizada com sucesso.` });
      } else {
        await api.createList({
          name: name.trim(),
          description: description.trim(),
          scheduleType,
          enabled: true,
          timeWindow: { startHour, endHour },
          groupIds: selectedGroupIds,
        });
        addToast({ type: 'success', title: 'Criada', message: `Lista "${name}" criada com ${selectedGroupIds.length} grupos.` });
      }
      setIsModalOpen(false);
      await refreshAll();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro', message: err.message });
    }
  };

  const handleDelete = (id: string, lName: string) => {
    showConfirm({
      title: 'Excluir Lista',
      message: `Tem certeza que deseja excluir "${lName}"?`,
      isDanger: true,
      confirmLabel: 'Excluir',
      onConfirm: async () => {
        try {
          await api.deleteList(id);
          addToast({ type: 'info', title: 'Excluida', message: `Lista "${lName}" removida.` });
          await refreshAll();
        } catch (err: any) {
          addToast({ type: 'error', title: 'Erro', message: err.message });
        }
      },
    });
  };

  return (
    <div className="space-y-6">
      {/* Guia Didatico */}
      <StepGuide
        title="Listas de Comunidades & Janelas de Postagem por Nicho"
        subtitle="Agrupe comunidades por interesse ou deixe a Inteligencia Artificial criar e agendar tudo para voce"
        steps={[
          {
            number: 1,
            title: 'Escolha Automatica ou Manual',
            description: 'Clique em "Gerar Listas e Janelas por IA" para agrupar por nicho ou crie manualmente selecionando os grupos.',
          },
          {
            number: 2,
            title: 'Defina a Janela de Horario',
            description: 'Configure os dias e horarios seguros (ex: comercial 9h as 18h) para evitar reclamacoes e banimentos.',
          },
          {
            number: 3,
            title: 'Execucao Segura com Anti-Ban',
            description: 'O disparador consulta essas listas para postar apenas dentro das janelas permitidas de cada nicho.',
          },
        ]}
        tip="Dica de Ouro: Grupos de networking reagem melhor durante a semana em horario comercial. Grupos abertos e de links performam bem aos finais de semana."
      />

      {/* Cabecalho de Acoes */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <CalendarRange className="h-5 w-5 text-purple-600 dark:text-purple-400" />
            <span>Listas de Grupos e Janelas de Postagem ({lists.length})</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Controle dias, nichos e faixas de horario permitidos para cada comunidade
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setIsAIGenerateOpen(true)}
            className="flex items-center gap-2 rounded-2xl bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/40 text-purple-700 dark:text-purple-300 px-4 py-2.5 text-xs font-bold transition-all shadow-xs cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
            <span>Gerar Listas e Janelas por IA</span>
            <span className="rounded-full bg-purple-500/25 px-1.5 py-0.2 text-[9px] font-bold">
              Automatico
            </span>
          </button>

          <button
            type="button"
            onClick={openCreate}
            className="flex items-center gap-2 rounded-2xl bg-purple-600 hover:bg-purple-500 active:bg-purple-700 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-all cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Criar Lista Manualmente</span>
          </button>
        </div>
      </div>

      {/* Grid de Listas Existentes */}
      {lists.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 dark:border-slate-800 p-12 text-center bg-white dark:bg-slate-900/40">
          <CalendarRange className="h-12 w-12 text-purple-400 mx-auto mb-3 opacity-60" />
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
            Nenhuma lista de agendamento criada ainda
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1 mb-5">
            Organize seus grupos em listas especializadas por nicho ou utilize a Inteligencia Artificial para classificar todas as comunidades automaticamente.
          </p>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setIsAIGenerateOpen(true)}
              className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs shadow-sm cursor-pointer inline-flex items-center gap-1.5"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Gerar Listas por IA</span>
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-xs cursor-pointer inline-flex items-center gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Criar Manualmente</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {lists.map((l) => (
            <div
              key={l.id}
              className="flex flex-col justify-between rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-5 backdrop-blur-xl shadow-xs dark:shadow-xl hover:border-slate-300 dark:hover:border-slate-700 transition-all"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between">
                  <span className="rounded-md bg-purple-500/15 px-2.5 py-1 text-[10px] font-bold text-purple-700 dark:text-purple-300 border border-purple-500/30 capitalize">
                    {l.scheduleType.replace('_', ' ')}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(l)}
                      className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      title="Editar Lista"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(l.id, l.name)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-500/10 transition-colors cursor-pointer"
                      title="Excluir Lista"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">{l.name}</h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mt-1">
                    {l.description || 'Sem descricao.'}
                  </p>
                </div>

                <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300 border-t border-slate-200 dark:border-slate-800/80 pt-3">
                  <span className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
                    <span>
                      {l.timeWindow ? `${l.timeWindow.startHour}h as ${l.timeWindow.endHour}h` : 'Horario Livre'}
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5 font-semibold text-purple-600 dark:text-purple-300">
                    <Users className="h-3.5 w-3.5" />
                    <span>{l.groupIds?.length || 0} comunidades</span>
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Manual de Criacao / Edicao de Lista */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in overflow-y-auto">
          <div className="relative w-full max-w-xl rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/95 p-6 shadow-2xl backdrop-blur-2xl my-8">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>

            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {editingList ? 'Editar Lista de Agendamento' : 'Criar Nova Lista Manualmente'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Personalize o nome, dias da semana, horario de disparo e selecione os grupos manualmente
            </p>

            <form onSubmit={handleSave} className="mt-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nome da Lista *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Nicho Vendas - Horario Comercial"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Descricao e Objetivo
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex: Comunidades voltadas para divulgacao de produtos no horario comercial..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Dias de Execucao
                  </label>
                  <select
                    value={scheduleType}
                    onChange={(e) => setScheduleType(e.target.value as any)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-purple-500"
                  >
                    <option value="all_days">Todos os Dias (Seg a Dom)</option>
                    <option value="weekdays">Dias Uteis (Seg a Sex)</option>
                    <option value="weekends">Finais de Semana (Sab e Dom)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Janela de Horario Permitido
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={startHour}
                      onChange={(e) => setStartHour(Number(e.target.value))}
                      className="w-16 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2 text-center text-slate-900 dark:text-slate-100"
                    />
                    <span className="text-slate-500">as</span>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={endHour}
                      onChange={(e) => setEndHour(Number(e.target.value))}
                      className="w-16 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2 text-center text-slate-900 dark:text-slate-100"
                    />
                    <span className="text-slate-500">h</span>
                  </div>
                </div>
              </div>

              {/* Seletor Manual de Grupos */}
              <div className="pt-2">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block">
                    Vincular Grupos ({selectedGroupIds.length} selecionados)
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const allFilteredIds = filteredTargets.map((t) => t.id);
                        const union = Array.from(new Set([...selectedGroupIds, ...allFilteredIds]));
                        setSelectedGroupIds(union);
                      }}
                      className="text-[11px] text-purple-600 dark:text-purple-400 hover:underline font-semibold cursor-pointer"
                    >
                      Selecionar Todos
                    </button>
                    <span className="text-slate-400">&bull;</span>
                    <button
                      type="button"
                      onClick={() => setSelectedGroupIds([])}
                      className="text-[11px] text-slate-500 hover:underline cursor-pointer"
                    >
                      Limpar
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 mb-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={groupSearch}
                      onChange={(e) => setGroupSearch(e.target.value)}
                      placeholder="Pesquisar comunidade por nome..."
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs text-slate-800 dark:text-slate-200"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setAdminOnlyFilter(!adminOnlyFilter)}
                    className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold transition-colors cursor-pointer ${
                      adminOnlyFilter
                        ? 'border-emerald-500 bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    Apenas Sou Admin
                  </button>
                </div>

                <div className="max-h-52 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 p-2 space-y-1">
                  {filteredTargets.length === 0 ? (
                    <p className="text-center py-6 text-slate-400 text-xs">
                      Nenhum grupo localizado com este filtro.
                    </p>
                  ) : (
                    filteredTargets.map((t) => {
                      const isSelected = selectedGroupIds.includes(t.id);
                      return (
                        <label
                          key={t.id}
                          className={`flex items-center justify-between p-2 rounded-xl cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-purple-500/10 border border-purple-500/30 text-purple-900 dark:text-purple-200'
                              : 'hover:bg-slate-200/60 dark:hover:bg-slate-900 border border-transparent text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <div className="flex items-center gap-2 truncate pr-2">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => {
                                if (isSelected) {
                                  setSelectedGroupIds(selectedGroupIds.filter((id) => id !== t.id));
                                } else {
                                  setSelectedGroupIds([...selectedGroupIds, t.id]);
                                }
                              }}
                              className="h-3.5 w-3.5 rounded border-slate-300 text-purple-600 focus:ring-purple-500 cursor-pointer"
                            />
                            <span className="truncate text-xs font-medium">{t.name}</span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0 text-[10px] text-slate-500 dark:text-slate-400">
                            {t.iAmAdmin && (
                              <span className="rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.2 border border-emerald-500/30">
                                Admin
                              </span>
                            )}
                            <span>{t.participantsCount || 0} membros</span>
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-purple-600 hover:bg-purple-500 px-5 py-2 font-bold text-white shadow-sm transition-all cursor-pointer"
                >
                  {editingList ? 'Salvar Alteracoes' : 'Criar Lista'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Inteligente de Geracao por IA */}
      <AIGenerateListsModal
        isOpen={isAIGenerateOpen}
        onClose={() => setIsAIGenerateOpen(false)}
        onSuccess={refreshAll}
        targets={targets}
      />
    </div>
  );
};
