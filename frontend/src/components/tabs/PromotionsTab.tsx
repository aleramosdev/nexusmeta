import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { api } from '../../services/api';
import { StepGuide } from '../common/StepGuide';
import type { PromotionItem } from '../../types';
import {
  HeroCard,
  HeroCardHeader,
  HeroCardTitle,
  HeroCardDescription,
  HeroCardContent,
  HeroCardFooter,
  HeroButton,
  HeroChip,
} from '../ui';
import {
  DirectSend,
  AddCircle,
  MagicStar,
  Trash,
  Edit2,
  Copy,
  ExportSquare,
  TickCircle,
  CloseCircle,
  Calendar as IconsaxCalendar,
} from 'iconsax-react';
import {
  Layers,
  CheckCircle2,
  ListPlus,
  Calendar,
  Users,
  Sparkles,
  X,
  Link2,
  FileText,
  Tag,
} from 'lucide-react';
import { SwarmPredictorModal } from '../swarm/SwarmPredictorModal';

interface ExtractedItem {
  title: string;
  link: string;
  niche: string;
  description: string;
  customTemplate: string;
  variations: string[];
}

export const PromotionsTab: React.FC = () => {
  const { promotions, refreshAll, addToast, showConfirm } = useApp();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPromo, setEditingPromo] = useState<PromotionItem | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isGenerating, setIsGenerating] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Bulk Import with AI state
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);
  const [extractedItems, setExtractedItems] = useState<ExtractedItem[]>([]);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);

  // MiroFish Swarm Modal State
  const [isSwarmModalOpen, setIsSwarmModalOpen] = useState(false);
  const [swarmInitialMessage, setSwarmInitialMessage] = useState('');
  const [swarmNiche, setSwarmNiche] = useState('');

  // Form State
  const [title, setTitle] = useState('');
  const [link, setLink] = useState('');
  const [niche, setNiche] = useState('');
  const [description, setDescription] = useState('');
  const [customTemplate, setCustomTemplate] = useState('');

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isModalOpen) setIsModalOpen(false);
        if (isBulkModalOpen) setIsBulkModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isModalOpen, isBulkModalOpen]);

  const openCreateModal = () => {
    setEditingPromo(null);
    setTitle('');
    setLink('');
    setNiche('');
    setDescription('');
    setCustomTemplate('');
    setIsModalOpen(true);
  };

  const openEditModal = (p: PromotionItem) => {
    setEditingPromo(p);
    setTitle(p.title);
    setLink(p.link);
    setNiche(p.niche);
    setDescription(p.description);
    setCustomTemplate(p.customTemplate || '');
    setIsModalOpen(true);
  };

  const handleCopyLink = (pId: string, url: string) => {
    navigator.clipboard.writeText(url);
    setCopiedId(pId);
    setTimeout(() => setCopiedId(null), 2000);
    addToast({ type: 'info', title: 'Copiado', message: 'Link copiado para a área de transferência.' });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !link) {
      addToast({ type: 'error', title: 'Campos Obrigatórios', message: 'Preencha título e link.' });
      return;
    }

    setIsSaving(true);
    try {
      if (editingPromo) {
        await api.updatePromotion(editingPromo.id, {
          title,
          link,
          niche,
          description,
          customTemplate,
        });
        addToast({ type: 'success', title: 'Atualizado', message: `Conteúdo "${title}" atualizado.` });
      } else {
        await api.createPromotion({
          title,
          link,
          niche: niche || 'Geral',
          description,
          customTemplate,
          enabled: true,
        });
        addToast({ type: 'success', title: 'Cadastrado', message: `Conteúdo "${title}" criado com sucesso.` });
      }
      setIsModalOpen(false);
      await refreshAll();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Salvar', message: err.message });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = (id: string, itemTitle: string) => {
    showConfirm({
      title: 'Excluir Conteúdo',
      message: `Tem certeza que deseja excluir "${itemTitle}"? As variações geradas também serão removidas.`,
      isDanger: true,
      confirmLabel: 'Excluir',
      onConfirm: async () => {
        try {
          await api.deletePromotion(id);
          addToast({ type: 'info', title: 'Excluído', message: 'Conteúdo removido com sucesso.' });
          await refreshAll();
        } catch (err: any) {
          addToast({ type: 'error', title: 'Erro', message: err.message });
        }
      },
    });
  };

  const handleGenerateVariations = async (id: string, promoTitle: string) => {
    setIsGenerating(id);
    try {
      addToast({
        type: 'info',
        title: 'Gerando com IA',
        message: `Criando 6 novas variações semânticas para "${promoTitle}"...`,
      });
      const res = await api.generateVariations(id);
      if (res.success) {
        addToast({
          type: 'success',
          title: 'Variações Geradas',
          message: `${res.variations.length} copys persuasivas geradas e salvas com sucesso!`,
        });
        await refreshAll();
      }
    } catch (err: any) {
      addToast({ type: 'error', title: 'Falha na Geração', message: err.message });
    } finally {
      setIsGenerating(null);
    }
  };

  const handleAnalyzeBulkText = async () => {
    if (!bulkText.trim()) return;
    setIsBulkProcessing(true);
    try {
      addToast({
        type: 'info',
        title: 'Estudo Semântico por IA',
        message: 'A IA está lendo o texto, extraindo os links e redigindo as copys...',
      });
      const res = await api.bulkImportWithAI(bulkText);
      if (res.success && res.items && res.items.length > 0) {
        setExtractedItems(res.items);
        setSelectedIndices(res.items.map((_, i) => i));
        addToast({
          type: 'success',
          title: 'Extração Concluída',
          message: `${res.items.length} conteúdo(s) identificado(s) com copywriting completo.`,
        });
      } else {
        addToast({
          type: 'warn',
          title: 'Nenhum Link Encontrado',
          message: 'A IA não identificou URLs válidas no texto colado. Verifique e tente novamente.',
        });
      }
    } catch (err: any) {
      addToast({ type: 'error', title: 'Falha na Análise', message: err.message });
    } finally {
      setIsBulkProcessing(false);
    }
  };

  const handleCommitBulkImport = async () => {
    const toImport = extractedItems.filter((_, idx) => selectedIndices.includes(idx));
    if (toImport.length === 0) return;

    setIsBulkProcessing(true);
    try {
      const res = await api.commitBulkImport(toImport);
      if (res.success) {
        addToast({
          type: 'success',
          title: 'Importação Concluída',
          message: `${res.count} novo(s) conteúdo(s) cadastrado(s) com sucesso!`,
        });
        setIsBulkModalOpen(false);
        setBulkText('');
        setExtractedItems([]);
        setSelectedIndices([]);
        await refreshAll();
      }
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro na Importação', message: err.message });
    } finally {
      setIsBulkProcessing(false);
    }
  };

  const toggleSelectIndex = (idx: number) => {
    setSelectedIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  return (
    <div className="space-y-6">
      {/* Header com Botões de Ação */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
            <span>Conteúdos &amp; Campanhas</span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08] text-slate-600 dark:text-slate-300 tabular-nums">
              {promotions.length} {promotions.length === 1 ? 'campanha' : 'campanhas'}
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Links, nichos e rotação de copys persuasivas geradas por inteligência artificial.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <HeroButton
            variant="secondary"
            size="md"
            onClick={() => {
              setSwarmInitialMessage('');
              setSwarmNiche('Geral');
              setIsSwarmModalOpen(true);
            }}
            className="gap-2 text-[var(--accent)] border-[var(--accent)]/30 hover:bg-[var(--accent)]/10"
          >
            <Users className="h-4 w-4" />
            <span>Simulador de Enxame (MiroFish)</span>
          </HeroButton>

          <HeroButton
            variant="secondary"
            size="md"
            onClick={() => {
              setBulkText('');
              setExtractedItems([]);
              setSelectedIndices([]);
              setIsBulkModalOpen(true);
            }}
            className="gap-2"
          >
            <MagicStar size="16" variant="Bulk" className="iconsax-animated text-purple-600 dark:text-purple-400" />
            <span>Importar em Lote com IA</span>
          </HeroButton>

          <HeroButton
            variant="primary"
            size="md"
            onClick={openCreateModal}
            className="gap-2 shadow-sm"
          >
            <AddCircle size="16" variant="Bulk" className="iconsax-animated" />
            <span>Cadastrar Manual</span>
          </HeroButton>
        </div>
      </div>

      {/* Grid de Cards de Alta Densidade com Design Apple */}
      {promotions.length === 0 ? (
        <HeroCard className="py-16 text-center">
          <div className="flex h-14 w-14 mx-auto items-center justify-center rounded-2xl bg-purple-500/10 text-purple-600 dark:text-purple-400 mb-3">
            <DirectSend size="28" variant="Bulk" className="iconsax-animated" />
          </div>
          <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
            Nenhum Conteúdo Cadastrado
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            Cadastre seus links ou use a Importação em Lote com IA para colar mensagens prontas e deixar a IA redigir tudo.
          </p>
          <div className="mt-5 flex justify-center gap-2.5">
            <HeroButton
              variant="secondary"
              size="md"
              onClick={() => setIsBulkModalOpen(true)}
              className="gap-2"
            >
              <MagicStar size="16" variant="Bulk" className="iconsax-animated text-purple-600 dark:text-purple-400" />
              <span>Importar com IA</span>
            </HeroButton>
            <HeroButton
              variant="primary"
              size="md"
              onClick={openCreateModal}
              className="gap-2"
            >
              <AddCircle size="16" variant="Bulk" className="iconsax-animated" />
              <span>Cadastro Manual</span>
            </HeroButton>
          </div>
        </HeroCard>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {promotions.map((p) => {
            const hasVariations = p.variations && p.variations.length > 0;
            const isGen = isGenerating === p.id;
            const isCopied = copiedId === p.id;

            return (
              <HeroCard key={p.id} className="flex flex-col justify-between">
                <HeroCardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <HeroChip variant="primary" size="sm">
                      {p.niche || 'Geral'}
                    </HeroChip>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleCopyLink(p.id, p.link)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                        title="Copiar Link"
                      >
                        {isCopied ? <TickCircle size="15" variant="Bulk" className="text-emerald-500 iconsax-animated" /> : <Copy size="15" className="iconsax-animated" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditModal(p)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                        title="Editar"
                      >
                        <Edit2 size="15" variant="Bulk" className="iconsax-animated" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(p.id, p.title)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        title="Excluir"
                      >
                        <Trash size="15" variant="Bulk" className="iconsax-animated" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-1">
                    <HeroCardTitle className="text-sm font-semibold truncate">
                      {p.title}
                    </HeroCardTitle>
                    <a
                      href={p.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-cyan-600 dark:text-cyan-400 hover:underline truncate"
                    >
                      <span className="truncate">{p.link}</span>
                      <ExportSquare size="12" className="shrink-0" />
                    </a>
                  </div>
                </HeroCardHeader>

                <HeroCardContent className="space-y-3">
                  {p.description && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {p.description}
                    </p>
                  )}

                  <div className="flex items-center justify-between border-t border-black/[0.05] dark:border-white/[0.06] pt-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-medium">
                      {hasVariations ? `${p.variations!.length} variações ativas` : 'Copy única'}
                    </span>
                    <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                      {p.stats?.postsCount || 0} envios
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <HeroButton
                      variant="secondary"
                      size="sm"
                      onClick={() => handleGenerateVariations(p.id, p.title)}
                      isLoading={isGen}
                      className="gap-1.5 text-purple-700 dark:text-purple-300 hover:bg-purple-500/10 cursor-pointer"
                    >
                      <MagicStar size="14" variant="Bulk" className="text-purple-600 dark:text-purple-400 iconsax-animated" />
                      <span>{isGen ? 'Gerando...' : 'Copys (IA)'}</span>
                    </HeroButton>

                    <HeroButton
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        const sampleMsg = p.variations?.[0] || p.customTemplate || `*${p.title}*\n${p.description || ''}\n${p.link}`;
                        setSwarmInitialMessage(sampleMsg);
                        setSwarmNiche(p.niche || 'Geral');
                        setIsSwarmModalOpen(true);
                      }}
                      className="gap-1.5 text-[var(--accent)] hover:bg-[var(--accent)]/10 cursor-pointer"
                    >
                      <Users className="h-3.5 w-3.5" />
                      <span>Prever Enxame</span>
                    </HeroButton>
                  </div>
                </HeroCardContent>
              </HeroCard>
            );
          })}
        </div>
      )}

      {/* Modal de Importação em Lote com IA no Estilo Apple Sheet */}
      {isBulkModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setIsBulkModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#161820] p-6 shadow-2xl backdrop-blur-2xl max-h-[85vh] flex flex-col animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="bulk-import-title"
          >
            <div className="flex items-center justify-between pb-3.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-400">
                  <MagicStar size="20" variant="Bulk" className="iconsax-animated" />
                </div>
                <div>
                  <h3 id="bulk-import-title" className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                    Importação em Lote com IA
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Cole conversas ou notas com links. A IA extrairá e redigirá copys automaticamente.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBulkModalOpen(false)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                aria-label="Fechar"
              >
                <CloseCircle size="18" variant="Bulk" className="iconsax-animated" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4 space-y-3.5 pr-1 text-xs">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Texto bruto, mensagens ou listas de links:
                </label>
                <textarea
                  rows={5}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder="Cole aqui conversas do WhatsApp com links, notas ou lista de URLs..."
                  disabled={isBulkProcessing}
                  className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-black/[0.02] dark:bg-white/[0.03] p-3 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none font-mono"
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-[11px] text-slate-400">
                  Suporta WhatsApp, Hotmart, Kiwify, Shopee, Telegram e links normais.
                </span>

                <HeroButton
                  variant="primary"
                  size="sm"
                  onClick={handleAnalyzeBulkText}
                  isLoading={isBulkProcessing}
                  disabled={!bulkText.trim()}
                  className="gap-2 cursor-pointer"
                >
                  <MagicStar size="14" variant="Bulk" className="iconsax-animated" />
                  <span>{isBulkProcessing ? 'Analisando com IA...' : 'Extrair Links com IA'}</span>
                </HeroButton>
              </div>

              {extractedItems.length > 0 && (
                <div className="mt-4 pt-4 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2.5">
                  <div className="flex items-center justify-between font-semibold">
                    <span className="text-slate-800 dark:text-slate-200">
                      Conteúdos Identificados ({extractedItems.length})
                    </span>
                    <span className="text-slate-500 font-normal">
                      {selectedIndices.length} de {extractedItems.length} selecionados
                    </span>
                  </div>

                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {extractedItems.map((item, idx) => {
                      const isSelected = selectedIndices.includes(idx);
                      return (
                        <div
                          key={idx}
                          onClick={() => toggleSelectIndex(idx)}
                          className={`p-3 rounded-xl border transition-all cursor-pointer ${
                            isSelected
                              ? 'border-[var(--accent)]/40 bg-[var(--accent)]/[0.05]'
                              : 'border-black/[0.06] dark:border-white/[0.08] bg-black/[0.01] dark:bg-white/[0.02] opacity-60'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)]/15 text-[10px] font-bold text-[var(--accent)]">
                                {idx + 1}
                              </span>
                              <div className="min-w-0">
                                <h5 className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {item.title}
                                </h5>
                                <p className="font-mono text-[10px] text-cyan-600 dark:text-cyan-400 truncate">
                                  {item.link}
                                </p>
                              </div>
                            </div>
                            <HeroChip variant="neutral" size="sm">
                              {item.niche}
                            </HeroChip>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="pt-3.5 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between shrink-0">
              <HeroButton
                variant="secondary"
                size="md"
                onClick={() => setIsBulkModalOpen(false)}
                className="flex items-center gap-1.5"
              >
                <X className="h-4 w-4" />
                <span>Fechar</span>
              </HeroButton>

              {extractedItems.length > 0 && (
                <HeroButton
                  variant="primary"
                  size="md"
                  onClick={handleCommitBulkImport}
                  isLoading={isBulkProcessing}
                  disabled={selectedIndices.length === 0}
                  className="gap-2"
                >
                  <ListPlus className="h-4 w-4" />
                  <span>Salvar {selectedIndices.length} Conteúdo(s)</span>
                </HeroButton>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Criação / Edição Manual */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="relative w-full max-w-md rounded-2xl border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#161820] p-6 shadow-2xl backdrop-blur-2xl animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="promo-modal-title"
          >
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="absolute top-4 right-4 p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              aria-label="Fechar"
            >
              <CloseCircle size="18" variant="Bulk" className="iconsax-animated" />
            </button>

            <h3 id="promo-modal-title" className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <DirectSend size="18" variant="Bulk" className="iconsax-animated text-[var(--accent)]" />
              <span>{editingPromo ? 'Editar Conteúdo' : 'Cadastrar Novo Conteúdo'}</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Informe o link e nicho para orientar os envios inteligentes.
            </p>

            <form onSubmit={handleSave} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>Título da Comunidade ou Campanha *</span>
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Comunidade VIP de Ofertas"
                  className="w-full h-9 rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#14161d] px-3 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                  <Link2 className="h-3.5 w-3.5 text-sky-500" />
                  <span>Link de Convite ou URL *</span>
                </label>
                <input
                  type="url"
                  required
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  placeholder="https://chat.whatsapp.com/..."
                  className="w-full h-9 rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#14161d] px-3 font-mono text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                  <Tag className="h-3.5 w-3.5 text-amber-500" />
                  <span>Nicho / Categoria</span>
                </label>
                <input
                  type="text"
                  value={niche}
                  onChange={(e) => setNiche(e.target.value)}
                  placeholder="Ex: Renda Extra, Tecnologia, Vendas..."
                  className="w-full h-9 rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#14161d] px-3 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-purple-500" />
                  <span>Descrição (Opcional - ajuda a IA)</span>
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Resuma a proposta da comunidade..."
                  className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#14161d] p-2.5 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <HeroButton
                  variant="secondary"
                  size="md"
                  onClick={() => setIsModalOpen(false)}
                  className="flex items-center gap-1.5"
                >
                  <X className="h-4 w-4" />
                  <span>Cancelar</span>
                </HeroButton>
                <HeroButton
                  variant="primary"
                  size="md"
                  type="submit"
                  isLoading={isSaving}
                  className="flex items-center gap-1.5"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{isSaving ? 'Salvando...' : 'Salvar Conteúdo'}</span>
                </HeroButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Guia Didático */}
      <StepGuide
        title="Módulo 'O Que Divulgar' & Importação com IA"
        subtitle="Cadastre seus links ou cole textos longos para a IA redigir as copys"
        steps={[
          {
            number: 1,
            title: 'Multi-Links em Textos Livres',
            description: 'Cole notas, mensagens ou listas completas. A IA detecta e separa cada link automaticamente.',
          },
          {
            number: 2,
            title: 'Estudo Semântico por IA',
            description: 'A IA identifica o nicho da oferta e gera 6 variações anti-ban persuasivas.',
          },
          {
            number: 3,
            title: 'Rotação Inteligente',
            description: 'Cada disparo seleciona uma variação diferente para nunca saturar o padrão de mensagens do chip.',
          },
        ]}
      />
      {/* Modal MiroFish Swarm Intelligence */}
      <SwarmPredictorModal
        isOpen={isSwarmModalOpen}
        onClose={() => setIsSwarmModalOpen(false)}
        initialMessage={swarmInitialMessage}
        niche={swarmNiche}
        onApplyImprovedMessage={(improved) => {
          // Se estiver criando ou editando, aplica a copy melhorada
          setCustomTemplate(improved);
        }}
      />
    </div>
  );
};
