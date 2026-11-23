import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard, AnimatedSheet, AnimatedSwitch, AnimatedTabs } from '@/components/animate-ui/components/AnimatedPrimitives';
import { GradientText } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { SectionGuideBanner } from '@/components/SectionGuideBanner';
import { AuthenticatedMediaPreview } from '@/components/posts/AuthenticatedMediaPreview';
import { GroupPromoGeneratorModal } from '@/components/posts/GroupPromoGeneratorModal';
import { GrowthPostsPanel } from '@/components/posts/GrowthPostsPanel';
import { PostAnalyticsAndLogsPanel } from '@/components/posts/PostAnalyticsAndLogsPanel';
import { PostListSettingsModal } from '@/components/posts/PostListSettingsModal';
import { PostWhatsappPreview } from '@/components/posts/PostWhatsappPreview';
import type {
  Community,
  PostAiAnalysis,
  PostAnalytics,
  PostContentType,
  PostDispatchLog,
  PostExecutionResult,
  PostExtraMediaItem,
  PostItemAiMode,
  PostLinkItem,
  PostList,
  PostListItem,
  PostMediaAsset,
  PostMentionMode,
  PostTone,
  UpcomingPostSlot,
  WhatsAppGroup,
  WhatsAppInstance,
} from '@/types';

const CONTENT_TYPES: Array<{ id: PostContentType; label: string; hint: string }> = [
  { id: 'text', label: 'Texto', hint: 'Texto rico com variáveis' },
  { id: 'link', label: 'Link / Oferta', hint: 'Link com UTM e CTA' },
  { id: 'image', label: 'Imagem', hint: 'Só imagem ou + legenda' },
  { id: 'video', label: 'Vídeo', hint: 'MP4 + legenda opcional' },
  { id: 'document', label: 'PDF / Arquivo', hint: 'Catálogo ou e-book' },
  { id: 'audio', label: 'Áudio', hint: 'MP3 / OGG + texto' },
  { id: 'sticker', label: 'Figurinha', hint: 'Convertido p/ WebP 512x512' },
  { id: 'poll', label: 'Enquete', hint: 'Votação nativa no grupo' },
];

const QUICK_VARIABLES = [
  '{saudacao}',
  '{grupo}',
  '{comunidade}',
  '{total_membros}',
  '{link_grupo}',
  '{data}',
  '{hora}',
  '{dia_semana}',
  '{mes_atual}',
];

interface PostTemplatePreset {
  id: string;
  name: string;
  category: string;
  contentType: PostContentType;
  description: string;
  title: string;
  textBody: string;
  links: PostLinkItem[];
  pollOptions?: string[];
  aiMode: PostItemAiMode;
  mentionModeOverride?: 'inherit' | PostMentionMode;
  autoDeleteAfterMinutesOverride?: number | null;
  spintaxEnabled: boolean;
}

const WEEKDAY_NAMES_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const LIST_STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  active: { label: 'Ativa', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35' },
  paused: { label: 'Pausada', cls: 'bg-amber-500/15 text-amber-400 border-amber-500/35' },
  draft: { label: 'Rascunho', cls: 'bg-slate-500/15 text-slate-300 border-slate-500/35' },
  completed: { label: 'Concluída', cls: 'bg-sky-500/15 text-sky-400 border-sky-500/35' },
  archived: { label: 'Arquivada', cls: 'bg-zinc-500/15 text-zinc-400 border-zinc-500/35' },
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao ler arquivo selecionado.'));
    reader.readAsDataURL(file);
  });
}

export function PostsTab() {
  const [subTab, setSubTab] = useState<'lists' | 'studio' | 'schedule' | 'analytics' | 'growth'>('lists');
  const [loading, setLoading] = useState(true);
  const [lists, setLists] = useState<PostList[]>([]);
  const [groups, setGroups] = useState<WhatsAppGroup[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [instances, setInstances] = useState<WhatsAppInstance[]>([]);
  const [mediaAssets, setMediaAssets] = useState<PostMediaAsset[]>([]);
  const [upcoming, setUpcoming] = useState<UpcomingPostSlot[]>([]);
  const [logs, setLogs] = useState<PostDispatchLog[]>([]);
  const [analytics, setAnalytics] = useState<PostAnalytics | null>(null);

  const [selectedListId, setSelectedListId] = useState<string>('');
  const [items, setItems] = useState<PostListItem[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  const [listModalOpen, setListModalOpen] = useState(false);
  const [editingList, setEditingList] = useState<PostList | null>(null);
  const [savingList, setSavingList] = useState(false);

  const [runResultModal, setRunResultModal] = useState<PostExecutionResult | null>(null);
  const [runningListId, setRunningListId] = useState<string | null>(null);
  const [retryingLogId, setRetryingLogId] = useState<string | null>(null);
  const [mediaLibraryOpen, setMediaLibraryOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templatesCatalog, setTemplatesCatalog] = useState<PostTemplatePreset[]>([]);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [promoModalOpen, setPromoModalOpen] = useState(false);
  const [communityLinksModalOpen, setCommunityLinksModalOpen] = useState(false);
  const [fetchingCommunityLinks, setFetchingCommunityLinks] = useState(false);
  const [communityLinksResult, setCommunityLinksResult] = useState<{
    communities: Array<{
      id: string;
      name: string;
      inviteUrl: string | null;
      groupName: string | null;
      groupJid: string | null;
      groupsCount: number;
      totalParticipants: number;
      source: 'cached' | 'live' | 'missing';
      error?: string;
    }>;
    linksText: string;
    urlsOnlyText: string;
    totalCommunities: number;
    totalFound: number;
    newlyFetched: number;
    rateLimited: boolean;
  } | null>(null);
  const [bulkRawText, setBulkRawText] = useState('');
  const [bulkUseAi, setBulkUseAi] = useState(true);
  const [bulkAppendUtm, setBulkAppendUtm] = useState(true);
  const [bulkImporting, setBulkImporting] = useState(false);
  const [targetSummary, setTargetSummary] = useState<{
    groupsCount: number;
    estimatedReachMembers: number;
    adminGroupsCount: number;
  } | null>(null);

  // Estado do Compositor (Item atual no Estúdio)
  const [fTitle, setFTitle] = useState('Nova Postagem');
  const [fEnabled, setFEnabled] = useState(true);
  const [fContentType, setFContentType] = useState<PostContentType>('text');
  const [fTextBody, setFTextBody] = useState('');
  const [fLinks, setFLinks] = useState<PostLinkItem[]>([]);
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUtm, setNewLinkUtm] = useState(false);

  const [fMediaAssetId, setFMediaAssetId] = useState<string | null>(null);
  const [fMediaUrl, setFMediaUrl] = useState('');
  const [fMediaFilename, setFMediaFilename] = useState('');
  const [fExtraMedia, setFExtraMedia] = useState<PostExtraMediaItem[]>([]);
  const [fPollOptions, setFPollOptions] = useState<string[]>(['Sim, quero!', 'Talvez depois']);
  const [fPollSelectableCount, setFPollSelectableCount] = useState(1);

  const [fMentionModeOverride, setFMentionModeOverride] = useState<'inherit' | PostMentionMode>('inherit');
  const [fAutoDeleteOverride, setFAutoDeleteOverride] = useState<string>('');
  const [fSpintaxEnabled, setFSpintaxEnabled] = useState(true);
  const [fAiMode, setFAiMode] = useState<PostItemAiMode>('inherit');
  const [fAiTone, setFAiTone] = useState<PostTone | ''>('');
  const [fPreserveLinks, setFPreserveLinks] = useState(true);
  const [fBriefing, setFBriefing] = useState('');
  const [fAnalysis, setFAnalysis] = useState<PostAiAnalysis | null>(null);

  const [savingItem, setSavingItem] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [generatedVariants, setGeneratedVariants] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showMsg = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 5500);
  };

  const selectedList = useMemo(() => lists.find((l) => l.id === selectedListId) || null, [lists, selectedListId]);

  const loadBaseData = useCallback(async () => {
    setLoading(true);
    try {
      const [listsRes, grpRes, instRes, mediaRes, upRes, logsRes, anaRes, tplRes] = await Promise.all([
        apiFetch<{ lists: PostList[] }>('/api/posts/lists'),
        apiFetch<{ groups: WhatsAppGroup[]; communities: Community[] }>('/api/groups').catch(() => ({
          groups: [],
          communities: [],
        })),
        apiFetch<{ instances: WhatsAppInstance[] }>('/api/instances').catch(() => ({ instances: [] })),
        apiFetch<{ assets: PostMediaAsset[] }>('/api/posts/media').catch(() => ({ assets: [] })),
        apiFetch<{ slots: UpcomingPostSlot[] }>('/api/posts/upcoming').catch(() => ({ slots: [] })),
        apiFetch<{ logs: PostDispatchLog[] }>('/api/posts/logs?limit=80').catch(() => ({ logs: [] })),
        apiFetch<{ analytics: PostAnalytics }>('/api/posts/analytics').catch(() => ({ analytics: null })),
        apiFetch<{ templates: PostTemplatePreset[] }>('/api/posts/templates').catch(() => ({ templates: [] })),
      ]);

      const fetchedLists = Array.isArray(listsRes.lists) ? listsRes.lists : [];
      setLists(fetchedLists);
      setGroups(Array.isArray(grpRes.groups) ? grpRes.groups : []);
      setCommunities(Array.isArray(grpRes.communities) ? grpRes.communities : []);
      setInstances(Array.isArray(instRes.instances) ? instRes.instances : []);
      setMediaAssets(Array.isArray(mediaRes.assets) ? mediaRes.assets : []);
      setUpcoming(Array.isArray(upRes.slots) ? upRes.slots : []);
      setLogs(Array.isArray(logsRes.logs) ? logsRes.logs : []);
      setAnalytics(anaRes.analytics || null);
      setTemplatesCatalog(Array.isArray(tplRes.templates) ? tplRes.templates : []);

      setSelectedListId((prev) => {
        if (prev && fetchedLists.some((l) => l.id === prev)) return prev;
        return fetchedLists[0]?.id || '';
      });
    } catch (err: any) {
      showMsg('err', err.message || 'Erro ao carregar Central de Postagens.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadListItems = useCallback(async (listId: string) => {
    if (!listId) {
      setItems([]);
      setTargetSummary(null);
      return;
    }
    try {
      const res = await apiFetch<{
        list: PostList;
        items: PostListItem[];
        targetSummary?: { groupsCount: number; estimatedReachMembers: number; adminGroupsCount: number };
      }>(`/api/posts/lists/${listId}`);
      const loadedItems = Array.isArray(res.items) ? res.items : [];
      setItems(loadedItems);
      setTargetSummary(res.targetSummary || null);
      setSelectedItemId((prev) => (prev && loadedItems.some((i) => i.id === prev) ? prev : loadedItems[0]?.id || null));
    } catch {}
  }, []);

  useEffect(() => {
    loadBaseData();
  }, [loadBaseData]);

  useEffect(() => {
    if (selectedListId) {
      loadListItems(selectedListId);
    }
  }, [selectedListId, loadListItems]);

  const hydrateComposerFromItem = useCallback((item: PostListItem | null) => {
    setGeneratedVariants([]);
    if (!item) {
      setFTitle('Nova Postagem');
      setFEnabled(true);
      setFContentType('text');
      setFTextBody('');
      setFLinks([]);
      setFMediaAssetId(null);
      setFMediaUrl('');
      setFMediaFilename('');
      setFExtraMedia([]);
      setFPollOptions(['Sim, quero!', 'Talvez depois']);
      setFPollSelectableCount(1);
      setFMentionModeOverride('inherit');
      setFAutoDeleteOverride('');
      setFSpintaxEnabled(true);
      setFAiMode('inherit');
      setFAiTone('');
      setFPreserveLinks(true);
      setFBriefing('');
      setFAnalysis(null);
      return;
    }
    setFTitle(item.title);
    setFEnabled(item.isEnabled);
    setFContentType(item.contentType);
    setFTextBody(item.textBody || '');
    setFLinks(Array.isArray(item.links) ? item.links : []);
    setFMediaAssetId(item.mediaAssetId || null);
    setFMediaUrl(item.mediaUrl || '');
    setFMediaFilename(item.mediaFilename || '');
    setFExtraMedia(Array.isArray(item.extraMedia) ? item.extraMedia : []);
    setFPollOptions(item.pollOptions?.length >= 2 ? item.pollOptions : ['Opção 1', 'Opção 2']);
    setFPollSelectableCount(item.pollSelectableCount || 1);
    setFMentionModeOverride(item.mentionModeOverride || 'inherit');
    setFAutoDeleteOverride(
      item.autoDeleteAfterMinutesOverride !== null && item.autoDeleteAfterMinutesOverride !== undefined
        ? String(item.autoDeleteAfterMinutesOverride)
        : ''
    );
    setFSpintaxEnabled(item.spintaxEnabled !== false);
    setFAiMode(item.aiMode || 'inherit');
    setFAiTone(item.aiToneOverride || '');
    setFPreserveLinks(item.aiPreserveLinks !== false);
    setFBriefing(item.aiBriefing || '');
    setFAnalysis(item.aiAnalysis || null);
  }, []);

  useEffect(() => {
    const found = items.find((i) => i.id === selectedItemId) || null;
    hydrateComposerFromItem(found);
  }, [selectedItemId, items, hydrateComposerFromItem]);

  const handleSaveList = async (payload: Record<string, any>) => {
    setSavingList(true);
    try {
      if (editingList) {
        await apiFetch(`/api/posts/lists/${editingList.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        showMsg('ok', 'Lista atualizada com sucesso!');
      } else {
        const res = await apiFetch<{ list: PostList }>('/api/posts/lists', { method: 'POST', body: JSON.stringify(payload) });
        setSelectedListId(res.list.id);
        setSubTab('studio');
        showMsg('ok', 'Lista criada! Agora adicione as postagens da sua fila.');
      }
      setListModalOpen(false);
      await loadBaseData();
    } catch (err: any) {
      showMsg('err', err.message || 'Erro ao salvar lista.');
    } finally {
      setSavingList(false);
    }
  };

  const handleToggleListStatus = async (list: PostList) => {
    const nextStatus = list.status === 'active' ? 'paused' : 'active';
    try {
      await apiFetch(`/api/posts/lists/${list.id}`, { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) });
      await loadBaseData();
      showMsg('ok', `Lista "${list.name}" ${nextStatus === 'active' ? 'ativada' : 'pausada'}.`);
    } catch (err: any) {
      showMsg('err', err.message || 'Erro ao alterar status.');
    }
  };

  const handleCloneList = async (list: PostList) => {
    try {
      const res = await apiFetch<{ list: PostList }>(`/api/posts/lists/${list.id}/clone`, { method: 'POST' });
      await loadBaseData();
      setSelectedListId(res.list.id);
      showMsg('ok', `Lista "${list.name}" clonada com todas as postagens.`);
    } catch (err: any) {
      showMsg('err', err.message || 'Erro ao clonar lista.');
    }
  };

  const handleDeleteList = async (list: PostList) => {
    try {
      await apiFetch(`/api/posts/lists/${list.id}`, { method: 'DELETE' });
      if (selectedListId === list.id) setSelectedListId('');
      await loadBaseData();
      showMsg('ok', `Lista "${list.name}" removida.`);
    } catch (err: any) {
      showMsg('err', err.message || 'Erro ao excluir lista.');
    }
  };

  const handleRunList = async (list: PostList, dryRun: boolean, specificItemId?: string) => {
    setRunningListId(list.id);
    try {
      const res = await apiFetch<{ result: PostExecutionResult }>(`/api/posts/lists/${list.id}/run-now`, {
        method: 'POST',
        timeoutMs: 60000,
        body: JSON.stringify({ dryRun, specificItemId }),
      });
      setRunResultModal(res.result);
      await loadBaseData();
      if (selectedListId === list.id) await loadListItems(list.id);
    } catch (err: any) {
      showMsg('err', err.message || 'Erro ao executar lista.');
    } finally {
      setRunningListId(null);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, appendToCarousel = false) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingMedia(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const requestedMediaType =
        !appendToCarousel && fContentType === 'sticker'
          ? 'sticker'
          : file.type.startsWith('video/')
          ? 'video'
          : file.type.startsWith('audio/')
          ? 'audio'
          : file.type.startsWith('image/')
          ? 'image'
          : 'document';

      const res = await apiFetch<{ asset: PostMediaAsset }>('/api/posts/media', {
        method: 'POST',
        timeoutMs: 45000,
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type,
          dataBase64: dataUrl,
          requestedMediaType,
        }),
      });
      if (appendToCarousel) {
        const emType: 'image' | 'video' | 'document' =
          res.asset.mediaType === 'video' ? 'video' : res.asset.mediaType === 'document' ? 'document' : 'image';
        setFExtraMedia((prev) => [
          ...prev.slice(0, 5),
          { mediaAssetId: res.asset.id, mediaType: emType, fileName: res.asset.fileName, caption: '' },
        ]);
      } else {
        setFMediaAssetId(res.asset.id);
        setFMediaUrl('');
        setFMediaFilename(res.asset.fileName);
        if (fContentType === 'text' || fContentType === 'link') {
          setFContentType(res.asset.mediaType);
        }
      }
      setMediaAssets((prev) => [res.asset, ...prev.filter((a) => a.id !== res.asset.id)]);
      const savedPct =
        res.asset.originalSizeBytes > res.asset.sizeBytes
          ? ` (otimizada ${Math.round((1 - res.asset.sizeBytes / res.asset.originalSizeBytes) * 100)}%)`
          : '';
      showMsg('ok', `Mídia "${res.asset.fileName}" salva no MySQL${savedPct}.`);
    } catch (err: any) {
      showMsg('err', err.message || 'Falha ao enviar arquivo.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleBulkImport = async () => {
    if (!selectedListId || !bulkRawText.trim()) return;
    setBulkImporting(true);
    try {
      const res = await apiFetch<{ importedCount: number }>(`/api/posts/lists/${selectedListId}/bulk-import`, {
        method: 'POST',
        timeoutMs: 60000,
        body: JSON.stringify({
          rawBlock: bulkRawText,
          useAi: bulkUseAi,
          tone: selectedList?.aiTone || 'vendas',
          appendUtm: bulkAppendUtm,
        }),
      });
      setBulkImportOpen(false);
      setBulkRawText('');
      await loadListItems(selectedListId);
      await loadBaseData();
      showMsg('ok', `${res.importedCount} postagem(ns) importada(s) para a fila da lista!`);
    } catch (err: any) {
      showMsg('err', err.message || 'Falha ao importar lote.');
    } finally {
      setBulkImporting(false);
    }
  };

  const applyTemplatePreset = (tpl: PostTemplatePreset) => {
    setSelectedItemId(null);
    setFTitle(tpl.title);
    setFEnabled(true);
    setFContentType(tpl.contentType);
    setFTextBody(tpl.textBody);
    setFLinks(tpl.links || []);
    setFMediaAssetId(null);
    setFMediaUrl('');
    setFMediaFilename('');
    setFExtraMedia([]);
    if (tpl.pollOptions?.length) setFPollOptions(tpl.pollOptions);
    setFAiMode(tpl.aiMode);
    setFMentionModeOverride(tpl.mentionModeOverride || 'inherit');
    setFAutoDeleteOverride(
      tpl.autoDeleteAfterMinutesOverride !== null && tpl.autoDeleteAfterMinutesOverride !== undefined
        ? String(tpl.autoDeleteAfterMinutesOverride)
        : ''
    );
    setFSpintaxEnabled(tpl.spintaxEnabled);
    setFAnalysis(null);
    setTemplatesOpen(false);
    showMsg('ok', `Template "${tpl.name}" carregado no editor! Ajuste e salve na lista.`);
  };

  const handleAddLink = () => {
    const url = newLinkUrl.trim();
    if (!/^https?:\/\//i.test(url)) {
      showMsg('err', 'Informe uma URL começando com https:// ou http://');
      return;
    }
    setFLinks((prev) => [...prev, { url, label: newLinkLabel.trim() || undefined, appendUtm: newLinkUtm }]);
    setNewLinkUrl('');
    setNewLinkLabel('');
  };

  const handleSaveItem = async (createAsNew = false) => {
    if (!selectedListId) {
      showMsg('err', 'Crie ou selecione uma Lista de Postagem primeiro.');
      return;
    }
    setSavingItem(true);
    try {
      const payload = {
        title: fTitle.trim() || 'Postagem',
        isEnabled: fEnabled,
        contentType: fContentType,
        textBody: fTextBody,
        links: fLinks,
        mediaAssetId: fMediaAssetId,
        mediaUrl: fMediaUrl.trim() || null,
        mediaFilename: fMediaFilename.trim() || null,
        extraMedia: fExtraMedia,
        pollOptions: fContentType === 'poll' ? fPollOptions.filter((o) => o.trim()) : [],
        pollSelectableCount: fPollSelectableCount,
        mentionModeOverride: fMentionModeOverride,
        autoDeleteAfterMinutesOverride: fAutoDeleteOverride.trim() === '' ? null : Number(fAutoDeleteOverride || 0),
        spintaxEnabled: fSpintaxEnabled,
        aiMode: fAiMode,
        aiToneOverride: fAiTone || null,
        aiPreserveLinks: fPreserveLinks,
        aiBriefing: fBriefing.trim() || null,
        aiAnalysis: fAnalysis,
      };

      if (!createAsNew && selectedItemId) {
        await apiFetch(`/api/posts/lists/${selectedListId}/items/${selectedItemId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showMsg('ok', 'Postagem atualizada na lista!');
      } else {
        const res = await apiFetch<{ item: PostListItem }>(`/api/posts/lists/${selectedListId}/items`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSelectedItemId(res.item.id);
        showMsg('ok', 'Nova postagem adicionada à fila da lista!');
      }
      await loadListItems(selectedListId);
      await loadBaseData();
    } catch (err: any) {
      showMsg('err', err.message || 'Erro ao salvar postagem.');
    } finally {
      setSavingItem(false);
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!selectedListId) return;
    try {
      await apiFetch(`/api/posts/lists/${selectedListId}/items/${itemId}`, { method: 'DELETE' });
      if (selectedItemId === itemId) setSelectedItemId(null);
      await loadListItems(selectedListId);
      await loadBaseData();
      showMsg('ok', 'Postagem removida da lista.');
    } catch (err: any) {
      showMsg('err', err.message || 'Erro ao remover item.');
    }
  };

  const handleMoveItem = async (index: number, dir: -1 | 1) => {
    if (!selectedListId) return;
    const nextIdx = index + dir;
    if (nextIdx < 0 || nextIdx >= items.length) return;
    const reordered = [...items];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(nextIdx, 0, moved);
    setItems(reordered);
    try {
      await apiFetch(`/api/posts/lists/${selectedListId}/items/reorder`, {
        method: 'PUT',
        body: JSON.stringify({ orderedIds: reordered.map((i) => i.id) }),
      });
    } catch {}
  };

  const handleAnalyzeWithAi = async () => {
    setAnalyzingAi(true);
    try {
      const res = await apiFetch<{ analysis: PostAiAnalysis }>('/api/posts/ai/analyze', {
        method: 'POST',
        timeoutMs: 45000,
        body: JSON.stringify({
          listId: selectedListId || undefined,
          itemId: selectedItemId || undefined,
          title: fTitle,
          contentType: fContentType,
          textBody: fTextBody,
          links: fLinks,
          mediaAssetId: fMediaAssetId,
          mediaUrl: fMediaUrl.trim() || null,
          tone: fAiTone || selectedList?.aiTone || 'vendas',
        }),
      });
      setFAnalysis(res.analysis);
      showMsg('ok', `Auditoria IA concluída: nota ${res.analysis.overallScore}/100 (texto original intacto).`);
    } catch (err: any) {
      showMsg('err', err.message || 'Falha na análise IA.');
    } finally {
      setAnalyzingAi(false);
    }
  };

  const handleGenerateWithAi = async () => {
    setGeneratingAi(true);
    try {
      const res = await apiFetch<{
        generated: {
          title: string;
          textBody: string;
          variants: string[];
          modelUsed: string | null;
          generationMode: string;
        };
      }>('/api/posts/ai/generate', {
        method: 'POST',
        timeoutMs: 45000,
        body: JSON.stringify({
          briefing: fBriefing || fTitle || 'Criar postagem persuasiva para grupos WhatsApp',
          currentText: fTextBody,
          links: fLinks,
          tone: fAiTone || selectedList?.aiTone || 'vendas',
          preserveLinks: fPreserveLinks,
          mediaAssetId: fMediaAssetId,
          mediaUrl: fMediaUrl.trim() || null,
          generateVariantsCount: 2,
        }),
      });
      setFTextBody(res.generated.textBody);
      if (res.generated.title && fTitle === 'Nova Postagem') {
        setFTitle(res.generated.title);
      }
      setGeneratedVariants(res.generated.variants || []);
      showMsg('ok', `Texto gerado (${res.generated.modelUsed || 'Assistente Padrão'}) mantendo seus links intactos!`);
    } catch (err: any) {
      showMsg('err', err.message || 'Erro ao gerar texto com IA.');
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleFilterLogs = async (filters: { listId?: string; status?: string }) => {
    const qs = new URLSearchParams({ limit: '100' });
    if (filters.listId) qs.set('listId', filters.listId);
    if (filters.status && filters.status !== 'all') qs.set('status', filters.status);
    try {
      const res = await apiFetch<{ logs: PostDispatchLog[] }>(`/api/posts/logs?${qs.toString()}`);
      setLogs(res.logs || []);
    } catch {}
  };

  const handleRetryLog = async (logId: string) => {
    setRetryingLogId(logId);
    try {
      const res = await apiFetch<{ step: { status: string; errorMessage?: string | null } }>(
        `/api/posts/logs/${logId}/retry`,
        { method: 'POST', timeoutMs: 45000 }
      );
      showMsg(
        res.step.status === 'sent' ? 'ok' : 'err',
        res.step.status === 'sent' ? 'Postagem reenviada com sucesso!' : res.step.errorMessage || 'Falha no reenvio.'
      );
      await loadBaseData();
    } catch (err: any) {
      showMsg('err', err.message || 'Erro ao reenviar postagem.');
    } finally {
      setRetryingLogId(null);
    }
  };

  const effectiveAiMode = fAiMode === 'inherit' ? selectedList?.defaultAiMode || 'none' : fAiMode;
  const effectiveMentionMode: PostMentionMode =
    fMentionModeOverride === 'inherit' ? selectedList?.mentionMode || 'none' : fMentionModeOverride;
  const effectiveAutoDeleteMins =
    fAutoDeleteOverride.trim() !== ''
      ? Math.max(0, Number(fAutoDeleteOverride || 0))
      : selectedList?.autoDeleteAfterMinutes || 0;
  const connectedChipsCount = instances.filter((i) => i.status === 'connected').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <GradientText text="Central de Postagens Automáticas & Estúdio IA" />
          </h1>
          <p className="text-sm text-[var(--muted)]">
            Crie listas de publicação recorrente para os grupos selecionados, com rotação Multi-Chip e controle total entre Envio Puro, Auditoria ou Copiloto IA.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RippleButton variant="secondary" onClick={loadBaseData}>
            <AnimatedIconsax name="refresh" size={16} spinning={loading} />
            <span>Atualizar</span>
          </RippleButton>
          <RippleButton
            variant="secondary"
            disabled={fetchingCommunityLinks}
            onClick={async () => {
              setFetchingCommunityLinks(true);
              setCommunityLinksModalOpen(true);
              try {
                const res = await apiFetch<NonNullable<typeof communityLinksResult>>(
                  '/api/posts/community-links/fetch',
                  { method: 'POST' }
                );
                setCommunityLinksResult(res);
                showMsg(
                  res.rateLimited ? 'err' : 'ok',
                  res.rateLimited
                    ? `Obtidos ${res.totalFound}/${res.totalCommunities} links (pausado por limite temporário do WhatsApp).`
                    : `${res.totalFound} de ${res.totalCommunities} comunidade(s) com link pronto${res.newlyFetched > 0 ? ` (${res.newlyFetched} novo(s) ao vivo)` : ''}.`
                );
              } catch (err: any) {
                showMsg('err', err?.message || 'Erro ao buscar links das comunidades.');
              } finally {
                setFetchingCommunityLinks(false);
              }
            }}
          >
            <AnimatedIconsax name="link" size={16} spinning={fetchingCommunityLinks} />
            <span>{fetchingCommunityLinks ? 'Buscando Links...' : 'Pegar Links das Comunidades'}</span>
          </RippleButton>
          <RippleButton
            variant="primary"
            onClick={() => {
              setEditingList(null);
              setListModalOpen(true);
            }}
          >
            <AnimatedIconsax name="add" size={16} />
            <span>Nova Lista de Postagem</span>
          </RippleButton>
        </div>
      </div>

      <SectionGuideBanner
        title="Como funciona o Studio de Postagens Automáticas?"
        summary="Monte Listas de Postagem (Playlists) vinculadas aos grupos desejados. O motor dispara no horário ou intervalo escolhido rotacionando seus chips conectados, e você decide se a IA apenas analisa ou cria o copy."
        faqCategory="posts"
        steps={[
          {
            title: '1. Crie uma Lista & Escolha os Grupos',
            detail: 'Defina grupos específicos, uma Comunidade inteira ou todos os grupos ativos, mais horários fixos ou intervalo recorrente.',
          },
          {
            title: '2. Adicione Postagens (Texto, Link, Mídia ou Enquete)',
            detail: 'Quer mandar só imagem, só link, só PDF ou texto completo? Escolha no formato do item e envie arquivos persistidos no MySQL.',
          },
          {
            title: '3. Controle da IA & Circulação Multi-Chip',
            detail: 'Use "Envio Puro" para não alterar nada, "Auditoria IA" para pontuar clareza/links/imagem via Visão, ou "Copiloto IA" para gerar variações anti-spam.',
          },
        ]}
      />

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-400'
              : 'bg-rose-500/12 border-rose-500/35 text-rose-400'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer font-bold">
            ×
          </button>
        </div>
      )}

      <AnimatedTabs
        value={subTab}
        onChange={setSubTab}
        tabs={[
          { id: 'lists', label: `Listas (${lists.length})`, icon: 'send' },
          { id: 'studio', label: `Estúdio & IA (${items.length})`, icon: 'magic' },
          { id: 'schedule', label: `Agenda (${upcoming.length})`, icon: 'calendar' },
          { id: 'analytics', label: 'Relatórios & Logs', icon: 'chart' },
          { id: 'growth', label: 'Cliques, Cloner & Status', icon: 'link' },
        ]}
      />

      {/* SUB-ABA 1: LISTAS & PLAYLISTS */}
      {subTab === 'lists' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <AnimatedCard className="p-4">
              <div className="text-[11px] text-[var(--muted)]">Listas Ativas</div>
              <div className="text-2xl font-bold text-[var(--foreground)] mt-1">
                {lists.filter((l) => l.status === 'active').length} / {lists.length}
              </div>
              <div className="text-[10px] text-[var(--muted)] mt-1">Playlists agendadas no servidor</div>
            </AnimatedCard>
            <AnimatedCard className="p-4">
              <div className="text-[11px] text-[var(--muted)]">Chips Conectados (Multi-Chip)</div>
              <div className="text-2xl font-bold text-emerald-400 mt-1">{connectedChipsCount}</div>
              <div className="text-[10px] text-[var(--muted)] mt-1">Rotação anti-agarramento disponível</div>
            </AnimatedCard>
            <AnimatedCard className="p-4">
              <div className="text-[11px] text-[var(--muted)]">Grupos Sincronizados</div>
              <div className="text-2xl font-bold text-sky-400 mt-1">{groups.length}</div>
              <div className="text-[10px] text-[var(--muted)] mt-1">Em {communities.length} comunidade(s)</div>
            </AnimatedCard>
            <AnimatedCard className="p-4">
              <div className="text-[11px] text-[var(--muted)]">Envios Acumulados (14d)</div>
              <div className="text-2xl font-bold text-[var(--accent)] mt-1">{analytics?.totalSent ?? 0}</div>
              <div className="text-[10px] text-[var(--muted)] mt-1">Taxa de sucesso: {analytics?.successRate ?? 100}%</div>
            </AnimatedCard>
          </div>

          {lists.length === 0 ? (
            <AnimatedCard className="p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)] flex items-center justify-center mx-auto">
                <AnimatedIconsax name="send" size={24} />
              </div>
              <h3 className="text-base font-bold text-[var(--foreground)]">Crie sua primeira Lista de Postagens</h3>
              <p className="text-xs text-[var(--muted)] max-w-md mx-auto">
                Monte uma fila de ofertas, avisos, imagens ou links, escolha os grupos de destino e deixe o sistema publicar no piloto automático circulando entre seus chips.
              </p>
              <div className="pt-2">
                <RippleButton
                  variant="primary"
                  onClick={() => {
                    setEditingList(null);
                    setListModalOpen(true);
                  }}
                >
                  <AnimatedIconsax name="add" size={16} />
                  <span>Criar Primeira Lista</span>
                </RippleButton>
              </div>
            </AnimatedCard>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {lists.map((list) => {
                const st = LIST_STATUS_BADGE[list.status] || LIST_STATUS_BADGE.active;
                const targetsLabel =
                  list.targetScope === 'all_bot_groups'
                    ? 'Todos os grupos ativos'
                    : list.targetScope === 'community'
                    ? `Comunidade (${communities.find((c) => c.id === list.targetCommunityId)?.name || 'Vinculada'})`
                    : `${list.targetGroupJids.length} grupo(s) selecionado(s)`;

                return (
                  <AnimatedCard key={list.id} className="p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${st.cls}`}>{st.label}</span>
                            <span className="px-2 py-0.5 rounded bg-[var(--surface-secondary)] border border-[var(--border)] text-[10px] text-[var(--muted)] uppercase">
                              {list.category}
                            </span>
                            <span className="text-[10px] font-mono text-[var(--muted)]">
                              Posição {Math.min((list.currentItemIndex || 0) + 1, Math.max(1, list.enabledItemsCount || 1))}/
                              {list.enabledItemsCount || 0}
                            </span>
                          </div>
                          <h3 className="text-base font-bold text-[var(--foreground)] mt-1.5 truncate">{list.name}</h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleListStatus(list)}
                          className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] hover:border-[var(--accent)]/40 cursor-pointer shrink-0"
                        >
                          {list.status === 'active' ? 'Pausar' : 'Ativar'}
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] p-3 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)]">
                        <div>
                          <div className="text-[var(--muted)]">Destinos</div>
                          <div className="font-semibold text-[var(--foreground)] truncate">{targetsLabel}</div>
                        </div>
                        <div>
                          <div className="text-[var(--muted)]">Agenda</div>
                          <div className="font-semibold text-[var(--foreground)] truncate">
                            {list.scheduleMode === 'manual_only'
                              ? 'Somente Manual'
                              : list.scheduleMode === 'interval'
                              ? `A cada ${list.intervalMinutes} min`
                              : list.scheduleTimes.join(', ')}
                          </div>
                        </div>
                        <div>
                          <div className="text-[var(--muted)]">Política IA & Chips</div>
                          <div className="font-semibold text-[var(--foreground)] truncate">
                            {list.defaultAiMode === 'none' ? 'Puro' : list.defaultAiMode === 'audit_only' ? 'Auditoria' : 'Copiloto IA'} ·{' '}
                            {list.chipStrategy === 'tenant_circulation' ? 'Circulação' : list.chipStrategy === 'pinned_instance' ? 'Fixo' : 'Revez.'}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--muted)]">
                        <span>Itens ativos: <strong>{list.enabledItemsCount ?? 0}</strong></span>
                        <span>Enviadas: <strong className="text-emerald-400">{list.totalMessagesSent}</strong></span>
                        {list.totalFailures > 0 && (
                          <span>Falhas: <strong className="text-rose-400">{list.totalFailures}</strong></span>
                        )}
                        {list.cleanupPreviousPost && <span className="text-amber-400">• Auto-limpeza ativa</span>}
                        {list.pinMessage && <span className="text-sky-400">• Fixar mensagem</span>}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--separator)]">
                      <RippleButton
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          setSelectedListId(list.id);
                          setSubTab('studio');
                        }}
                      >
                        <AnimatedIconsax name="magic" size={14} />
                        <span>Abrir Estúdio & Itens</span>
                      </RippleButton>
                      <RippleButton
                        size="sm"
                        variant="secondary"
                        disabled={runningListId === list.id}
                        onClick={() => handleRunList(list, true)}
                      >
                        <span>Simular (Dry-Run)</span>
                      </RippleButton>
                      <RippleButton
                        size="sm"
                        variant="secondary"
                        disabled={runningListId === list.id}
                        onClick={() => handleRunList(list, false)}
                      >
                        <AnimatedIconsax name="send" size={14} spinning={runningListId === list.id} />
                        <span>Postar Agora</span>
                      </RippleButton>
                      <RippleButton
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditingList(list);
                          setListModalOpen(true);
                        }}
                      >
                        <AnimatedIconsax name="setting" size={14} />
                      </RippleButton>
                      <RippleButton size="sm" variant="ghost" onClick={() => handleCloneList(list)} title="Clonar lista">
                        <AnimatedIconsax name="copy" size={14} />
                      </RippleButton>
                      <RippleButton size="sm" variant="danger" onClick={() => handleDeleteList(list)} title="Excluir lista">
                        <AnimatedIconsax name="trash" size={14} />
                      </RippleButton>
                    </div>
                  </AnimatedCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-ABA 2: ESTÚDIO & COMPOSITOR IA */}
      {subTab === 'studio' && (
        <div className="space-y-4">
          <AnimatedCard className="p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[var(--muted)]">Lista Ativa:</span>
              <select
                value={selectedListId}
                onChange={(e) => setSelectedListId(e.target.value)}
                className="nwa-input nwa-select w-64 font-semibold"
              >
                {lists.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.enabledItemsCount ?? 0} itens)
                  </option>
                ))}
                {lists.length === 0 && <option value="">Nenhuma lista criada</option>}
              </select>
              {selectedList && (
                <RippleButton
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setEditingList(selectedList);
                    setListModalOpen(true);
                  }}
                >
                  <AnimatedIconsax name="setting" size={14} />
                  <span>Config. Grupos & Horários</span>
                </RippleButton>
              )}
            </div>
            {selectedList && (
              <div className="flex flex-wrap items-center gap-2">
                {targetSummary && (
                  <span className="px-2.5 py-1 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] text-[11px] text-[var(--muted)]">
                    Alcance: <strong className="text-[var(--foreground)]">{targetSummary.estimatedReachMembers}</strong> membro(s) em{' '}
                    <strong className="text-[var(--foreground)]">{targetSummary.groupsCount}</strong> grupo(s) ({targetSummary.adminGroupsCount} admin)
                  </span>
                )}
                <RippleButton size="sm" variant="primary" onClick={() => setPromoModalOpen(true)}>
                  <AnimatedIconsax name="share" size={14} />
                  <span>Divulgar Meus Grupos &amp; Comunidades (IA)</span>
                </RippleButton>
                <RippleButton
                  size="sm"
                  variant="secondary"
                  disabled={fetchingCommunityLinks}
                  onClick={async () => {
                    setFetchingCommunityLinks(true);
                    setCommunityLinksModalOpen(true);
                    try {
                      const res = await apiFetch<NonNullable<typeof communityLinksResult>>(
                        '/api/posts/community-links/fetch',
                        { method: 'POST' }
                      );
                      setCommunityLinksResult(res);
                    } catch (err: any) {
                      showMsg('err', err?.message || 'Erro ao buscar links das comunidades.');
                    } finally {
                      setFetchingCommunityLinks(false);
                    }
                  }}
                >
                  <AnimatedIconsax name="link" size={14} spinning={fetchingCommunityLinks} />
                  <span>Pegar Links das Comunidades</span>
                </RippleButton>
                <RippleButton size="sm" variant="secondary" onClick={() => setTemplatesOpen(true)}>
                  <AnimatedIconsax name="note" size={14} />
                  <span>Templates ({templatesCatalog.length})</span>
                </RippleButton>
                <RippleButton size="sm" variant="secondary" onClick={() => setBulkImportOpen(true)}>
                  <AnimatedIconsax name="flash" size={14} />
                  <span>Importar / Lote IA</span>
                </RippleButton>
                <RippleButton
                  size="sm"
                  variant="secondary"
                  disabled={!selectedItemId || runningListId === selectedList.id}
                  onClick={() => handleRunList(selectedList, false, selectedItemId || undefined)}
                >
                  <AnimatedIconsax name="send" size={14} />
                  <span>Publicar Este Item Agora</span>
                </RippleButton>
              </div>
            )}
          </AnimatedCard>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* Coluna 1: Fila de Itens */}
            <AnimatedCard className="xl:col-span-3 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-[var(--foreground)]">Itens na Lista ({items.length})</h3>
                <RippleButton
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    setSelectedItemId(null);
                    hydrateComposerFromItem(null);
                  }}
                >
                  + Novo Post
                </RippleButton>
              </div>

              <div className="space-y-2 max-h-[620px] overflow-y-auto pr-1">
                {items.map((item, idx) => {
                  const active = item.id === selectedItemId;
                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedItemId(item.id)}
                      className={`p-2.5 rounded-xl border cursor-pointer transition space-y-1.5 ${
                        active
                          ? 'bg-[var(--accent)]/12 border-[var(--accent)]/45'
                          : 'bg-[var(--surface-secondary)]/50 border-[var(--border)] hover:bg-[var(--surface-secondary)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-mono text-[var(--muted)]">#{idx + 1}</span>
                            <span className="px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[9px] font-bold uppercase text-[var(--muted)]">
                              {item.contentType}
                            </span>
                            {!item.isEnabled && (
                              <span className="text-[9px] font-bold text-amber-400">PAUSADO</span>
                            )}
                          </div>
                          <div className="text-xs font-semibold text-[var(--foreground)] truncate mt-0.5">
                            {item.title}
                          </div>
                        </div>
                        {item.aiScore !== null && item.aiScore !== undefined && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-400 shrink-0">
                            IA {item.aiScore}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-[var(--muted)]" onClick={(e) => e.stopPropagation()}>
                        <span>{item.sendCount} envio(s)</span>
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => handleMoveItem(idx, -1)} className="px-1 hover:text-[var(--foreground)] cursor-pointer">
                            ↑
                          </button>
                          <button type="button" onClick={() => handleMoveItem(idx, 1)} className="px-1 hover:text-[var(--foreground)] cursor-pointer">
                            ↓
                          </button>
                          <button type="button" onClick={() => handleDeleteItem(item.id)} className="px-1 text-rose-400 hover:underline cursor-pointer">
                            Excluir
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {items.length === 0 && (
                  <div className="text-xs text-[var(--muted)] py-8 text-center">
                    Nenhum item nesta lista. Preencha o editor ao lado e clique em <strong>Adicionar Post na Lista</strong>.
                  </div>
                )}
              </div>
            </AnimatedCard>

            {/* Coluna 2: Editor Rico + Controle IA */}
            <AnimatedCard className="xl:col-span-5 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  value={fTitle}
                  onChange={(e) => setFTitle(e.target.value)}
                  placeholder="Título interno do post..."
                  className="nwa-input flex-1 font-semibold"
                />
                <AnimatedSwitch checked={fEnabled} onCheckedChange={setFEnabled} label="Ativo" />
              </div>

              {/* Formato */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-[var(--muted)]">Formato do Conteúdo</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {CONTENT_TYPES.map((ct) => (
                    <button
                      key={ct.id}
                      type="button"
                      title={ct.hint}
                      onClick={() => setFContentType(ct.id)}
                      className={`px-2 py-2 rounded-lg border text-left transition cursor-pointer ${
                        fContentType === ct.id
                          ? 'bg-[var(--accent)]/15 border-[var(--accent)]/50 text-[var(--foreground)]'
                          : 'bg-[var(--surface-secondary)]/50 border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)]'
                      }`}
                    >
                      <div className="text-[11px] font-bold truncate">{ct.label}</div>
                      <div className="text-[9px] opacity-75 truncate">{ct.hint}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Controle de IA do Item */}
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[var(--foreground)]">Atuação da Inteligência Artificial neste Post</span>
                  <AnimatedSwitch checked={fPreserveLinks} onCheckedChange={setFPreserveLinks} label="Preservar 100% os links" />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {[
                    { id: 'inherit', label: 'Herdar Lista' },
                    { id: 'none', label: 'Envio Puro (Sem IA)' },
                    { id: 'audit_only', label: 'Só Analisar IA' },
                    { id: 'copilot_rewrite', label: 'Copiloto IA' },
                  ].map((modeOpt) => (
                    <button
                      key={modeOpt.id}
                      type="button"
                      onClick={() => setFAiMode(modeOpt.id as PostItemAiMode)}
                      className={`px-2 py-1.5 rounded-lg text-[10px] font-semibold border cursor-pointer ${
                        fAiMode === modeOpt.id
                          ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                          : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)]'
                      }`}
                    >
                      {modeOpt.label}
                    </button>
                  ))}
                </div>

                {/* Assistente Copiloto */}
                <div className="space-y-2 pt-1">
                  <div className="flex gap-2">
                    <input
                      value={fBriefing}
                      onChange={(e) => setFBriefing(e.target.value)}
                      placeholder="Briefing p/ IA (ex: Oferta 40% hoje, ou peça para ler a imagem anexada)..."
                      className="nwa-input flex-1"
                    />
                    <select
                      value={fAiTone}
                      onChange={(e) => setFAiTone(e.target.value as PostTone | '')}
                      className="nwa-input nwa-select w-36"
                    >
                      <option value="">Tom da Lista</option>
                      <option value="vendas">Vendas</option>
                      <option value="urgencia">Urgência</option>
                      <option value="informativo">Informativo</option>
                      <option value="animador">Animador</option>
                      <option value="executivo">Executivo</option>
                      <option value="educativo">Educativo</option>
                    </select>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <RippleButton size="sm" variant="secondary" disabled={generatingAi} onClick={handleGenerateWithAi}>
                      <AnimatedIconsax name="magic" size={14} spinning={generatingAi} />
                      <span>{generatingAi ? 'Gerando...' : 'Criar / Melhorar Texto com IA'}</span>
                    </RippleButton>
                    <RippleButton size="sm" variant="secondary" disabled={analyzingAi} onClick={handleAnalyzeWithAi}>
                      <AnimatedIconsax name="search" size={14} spinning={analyzingAi} />
                      <span>{analyzingAi ? 'Analisando...' : 'Auditar Texto + Imagem'}</span>
                    </RippleButton>
                  </div>
                  {generatedVariants.length > 0 && (
                    <div className="space-y-1 pt-1">
                      <div className="text-[10px] font-semibold text-[var(--accent)]">Variações geradas pela IA (clique para usar):</div>
                      {generatedVariants.map((v, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => setFTextBody(v)}
                          className="w-full text-left p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)]/40 text-[11px] text-[var(--muted)] hover:text-[var(--foreground)] line-clamp-2 cursor-pointer"
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Texto / Legenda / Pergunta Enquete */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold text-[var(--muted)]">
                    {fContentType === 'poll'
                      ? 'Pergunta da Enquete'
                      : fContentType === 'sticker'
                      ? 'Observação interna (Stickers não levam legenda)'
                      : 'Texto / Legenda (deixe em branco se quiser enviar SOMENTE mídia/link)'}
                  </label>
                  <div className="flex flex-wrap gap-1">
                    {[
                      { label: '*B*', snippet: '*texto*', title: 'Negrito WhatsApp' },
                      { label: '_I_', snippet: '_texto_', title: 'Itálico WhatsApp' },
                      { label: '~S~', snippet: '~texto~', title: 'Tachado WhatsApp' },
                      { label: 'Spintax', snippet: '{Olá pessoal|Oi galera|Passando por aqui}', title: 'Variação Spintax 0-tokens' },
                    ].map((fmt) => (
                      <button
                        key={fmt.label}
                        type="button"
                        title={fmt.title}
                        onClick={() => setFTextBody((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${fmt.snippet}`)}
                        className="px-1.5 py-0.5 rounded bg-[var(--accent)]/12 border border-[var(--accent)]/30 text-[10px] font-bold text-[var(--accent)] hover:bg-[var(--accent)]/20 cursor-pointer"
                      >
                        {fmt.label}
                      </button>
                    ))}
                    {QUICK_VARIABLES.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setFTextBody((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${v}`)}
                        className="px-1.5 py-0.5 rounded bg-[var(--surface-secondary)] border border-[var(--border)] text-[10px] font-mono text-[var(--muted)] hover:text-[var(--accent)] cursor-pointer"
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  rows={5}
                  value={fTextBody}
                  onChange={(e) => setFTextBody(e.target.value)}
                  placeholder="Digite sua postagem usando *negrito*, _itálico_ ou cole seu link diretamente..."
                  className="nwa-input"
                />
              </div>

              {/* Opções de Enquete */}
              {fContentType === 'poll' && (
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold">Opções da Enquete</span>
                    <button
                      type="button"
                      onClick={() => setFPollOptions((p) => [...p, `Opção ${p.length + 1}`])}
                      className="text-[11px] text-[var(--accent)] font-semibold cursor-pointer"
                    >
                      + Opção
                    </button>
                  </div>
                  {fPollOptions.map((opt, idx) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        value={opt}
                        onChange={(e) =>
                          setFPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                        }
                        className="nwa-input flex-1"
                        placeholder={`Opção ${idx + 1}`}
                      />
                      {fPollOptions.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setFPollOptions((prev) => prev.filter((_, i) => i !== idx))}
                          className="px-2 text-rose-400 cursor-pointer"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Gerenciador de Links */}
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[var(--foreground)]">Links Estruturados & Rastreamento UTM ({fLinks.length})</span>
                </div>
                {fLinks.map((lnk, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px]">
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--foreground)] truncate">{lnk.label || 'Link'}</div>
                      <div className="text-sky-400 truncate text-[10px]">{lnk.url}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {lnk.appendUtm && <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[9px] font-bold">+UTM</span>}
                      <button
                        type="button"
                        onClick={() => setFLinks((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-rose-400 font-bold cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    value={newLinkLabel}
                    onChange={(e) => setNewLinkLabel(e.target.value)}
                    placeholder="Rótulo (ex: Comprar)"
                    className="nwa-input"
                  />
                  <input
                    value={newLinkUrl}
                    onChange={(e) => setNewLinkUrl(e.target.value)}
                    placeholder="https://seusite.com/oferta"
                    className="nwa-input sm:col-span-2"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <AnimatedSwitch checked={newLinkUtm} onCheckedChange={setNewLinkUtm} label="Anexar UTM automático por grupo" />
                  <RippleButton size="sm" variant="secondary" onClick={handleAddLink}>
                    <AnimatedIconsax name="link" size={13} />
                    <span>Anexar Link</span>
                  </RippleButton>
                </div>
              </div>

              {/* Mídia (Upload MySQL + Sharp OU URL pública) */}
              {fContentType !== 'poll' && (
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[var(--foreground)]">Imagem, Vídeo, Áudio, Documento ou Sticker</span>
                    <div className="flex items-center gap-2">
                      <label className="px-2.5 py-1.5 rounded-lg bg-[var(--accent)]/15 border border-[var(--accent)]/35 text-[11px] font-semibold text-[var(--accent)] cursor-pointer hover:bg-[var(--accent)]/25">
                        {uploadingMedia ? 'Enviando...' : 'Subir Arquivo (MySQL)'}
                        <input type="file" className="hidden" onChange={handleFileUpload} disabled={uploadingMedia} />
                      </label>
                      <RippleButton size="sm" variant="secondary" onClick={() => setMediaLibraryOpen(true)}>
                        Acervo ({mediaAssets.length})
                      </RippleButton>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={fMediaUrl}
                      onChange={(e) => {
                        setFMediaUrl(e.target.value);
                        if (e.target.value.trim()) setFMediaAssetId(null);
                      }}
                      placeholder="Ou cole uma URL pública (https://...)"
                      className="nwa-input flex-1"
                    />
                    {(fMediaAssetId || fMediaUrl) && (
                      <RippleButton
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setFMediaAssetId(null);
                          setFMediaUrl('');
                          setFMediaFilename('');
                        }}
                      >
                        Remover Mídia
                      </RippleButton>
                    )}
                  </div>
                  {fMediaAssetId && (
                    <div className="text-[11px] text-emerald-400 font-medium">
                      ✓ Arquivo salvo no MySQL: {fMediaFilename || fMediaAssetId}
                    </div>
                  )}

                  {/* Álbum / Carrossel Multi-Mídia */}
                  <div className="pt-2 border-t border-[var(--separator)] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold text-[var(--muted)]">
                        Álbum / Mídias Extras em Sequência ({fExtraMedia.length}/6)
                      </span>
                      <label className="px-2 py-1 rounded-md bg-[var(--surface)] border border-[var(--border)] text-[10px] font-semibold text-[var(--foreground)] cursor-pointer hover:border-[var(--accent)]/40">
                        + Foto / Vídeo Extra
                        <input
                          type="file"
                          className="hidden"
                          onChange={(e) => handleFileUpload(e, true)}
                          disabled={uploadingMedia || fExtraMedia.length >= 6}
                        />
                      </label>
                    </div>
                    {fExtraMedia.length > 0 && (
                      <div className="space-y-1.5">
                        {fExtraMedia.map((em, i) => (
                          <div key={i} className="flex items-center gap-2 p-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[10px]">
                            <span className="font-mono text-[var(--muted)]">#{i + 2}</span>
                            <span className="truncate flex-1 font-medium">{em.fileName || em.mediaUrl || em.mediaType}</span>
                            <input
                              value={em.caption || ''}
                              onChange={(e) =>
                                setFExtraMedia((prev) => prev.map((x, xi) => (xi === i ? { ...x, caption: e.target.value } : x)))
                              }
                              placeholder="Legenda opcional..."
                              className="nwa-input !py-1 !px-2 w-36 text-[10px]"
                            />
                            <button
                              type="button"
                              onClick={() => setFExtraMedia((prev) => prev.filter((_, xi) => xi !== i))}
                              className="text-rose-400 font-bold px-1 cursor-pointer"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Opções Avançadas do Item (Spintax, Menções & TTL) */}
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                <div>
                  <label className="block text-[10px] font-semibold text-[var(--muted)] mb-1">Menção neste Post</label>
                  <select
                    value={fMentionModeOverride}
                    onChange={(e) => setFMentionModeOverride(e.target.value as 'inherit' | PostMentionMode)}
                    className="nwa-input nwa-select"
                  >
                    <option value="inherit">Herdar da Lista</option>
                    <option value="none">Sem menções</option>
                    <option value="admins">Notificar Admins</option>
                    <option value="all_silent">Todos Silencioso</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-[var(--muted)] mb-1">Auto-apagar (min)</label>
                  <input
                    type="number"
                    min={0}
                    max={10080}
                    value={fAutoDeleteOverride}
                    onChange={(e) => setFAutoDeleteOverride(e.target.value)}
                    placeholder="Herdar"
                    className="nwa-input"
                  />
                </div>
                <div className="pb-1">
                  <AnimatedSwitch checked={fSpintaxEnabled} onCheckedChange={setFSpintaxEnabled} label="Spintax 0-token" />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--separator)]">
                {selectedItemId && (
                  <RippleButton size="sm" variant="secondary" disabled={savingItem} onClick={() => handleSaveItem(true)}>
                    Salvar como Novo Item
                  </RippleButton>
                )}
                <RippleButton size="sm" variant="primary" disabled={savingItem} onClick={() => handleSaveItem(false)}>
                  <AnimatedIconsax name="tickCircle" size={15} />
                  <span>{savingItem ? 'Salvando...' : selectedItemId ? 'Salvar Alterações' : 'Adicionar Post na Lista'}</span>
                </RippleButton>
              </div>
            </AnimatedCard>

            {/* Coluna 3: Preview WhatsApp + Análise IA */}
            <div className="xl:col-span-4">
              <PostWhatsappPreview
                title={fTitle}
                contentType={fContentType}
                textBody={fTextBody}
                links={fLinks}
                mediaAssetId={fMediaAssetId}
                mediaUrl={fMediaUrl.trim() || null}
                mediaFilename={fMediaFilename}
                extraMedia={fExtraMedia}
                pollOptions={fPollOptions}
                effectiveAiMode={effectiveAiMode}
                effectiveMentionMode={effectiveMentionMode}
                autoDeleteMinutes={effectiveAutoDeleteMins}
                spintaxEnabled={fSpintaxEnabled}
                groupSampleName={
                  selectedList?.targetGroupJids?.[0]
                    ? groups.find((g) => g.groupJid === selectedList.targetGroupJids[0])?.name || 'Grupo Selecionado'
                    : groups[0]?.name || 'Grupo VIP'
                }
                analysis={fAnalysis}
                analyzing={analyzingAi}
                onRunAnalyze={handleAnalyzeWithAi}
                onApplySuggestedRewrite={(suggested) => setFTextBody(suggested)}
              />
            </div>
          </div>
        </div>
      )}

      {/* SUB-ABA 3: AGENDA & PRÓXIMOS DISPAROS */}
      {subTab === 'schedule' && (
        <div className="space-y-4">
          {/* Grade Semanal Visual (Dom a Sáb) */}
          <AnimatedCard className="p-4 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-[var(--foreground)]">Calendário Semanal das Listas Ativas</h3>
              <p className="text-xs text-[var(--muted)]">Visão rápida de quais campanhas publicam em cada dia da semana.</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {WEEKDAY_NAMES_SHORT.map((dayName, dayIdx) => {
                const dayLists = lists.filter(
                  (l) => l.status === 'active' && l.scheduleMode !== 'manual_only' && l.weekdays.includes(dayIdx)
                );
                return (
                  <div
                    key={dayName}
                    className="p-2.5 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-2 min-h-[110px]"
                  >
                    <div className="flex items-center justify-between border-b border-[var(--separator)] pb-1">
                      <span className="text-xs font-bold text-[var(--foreground)]">{dayName}</span>
                      <span className="text-[10px] font-mono text-[var(--accent)]">{dayLists.length}</span>
                    </div>
                    <div className="space-y-1">
                      {dayLists.map((dl) => (
                        <div
                          key={dl.id}
                          onClick={() => {
                            setSelectedListId(dl.id);
                            setSubTab('studio');
                          }}
                          className="p-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)]/40 cursor-pointer"
                        >
                          <div className="text-[10px] font-semibold truncate text-[var(--foreground)]">{dl.name}</div>
                          <div className="text-[9px] font-mono text-[var(--muted)] truncate">
                            {dl.scheduleMode === 'interval' ? `cada ${dl.intervalMinutes}m` : dl.scheduleTimes.join(', ')}
                          </div>
                        </div>
                      ))}
                      {dayLists.length === 0 && <div className="text-[10px] text-[var(--muted)] italic">Livre</div>}
                    </div>
                  </div>
                );
              })}
            </div>
          </AnimatedCard>

          <AnimatedCard className="p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[var(--foreground)]">Cronograma Automático dos Próximos Disparos</h3>
              <p className="text-xs text-[var(--muted)]">
                Previsão em tempo real das listas ativas que possuem grupos elegíveis e itens prontos na fila.
              </p>
            </div>
            {upcoming.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--muted)]">
                Nenhum disparo agendado pendente. Ative uma Lista com programação por horários fixos ou intervalo e adicione itens.
              </div>
            ) : (
              <div className="divide-y divide-[var(--separator)]">
                {upcoming.map((slot) => (
                  <div key={`${slot.listId}-${slot.scheduledForIso}`} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-[var(--accent)]/15 border border-[var(--accent)]/35 text-[11px] font-mono font-bold text-[var(--accent)]">
                          em {slot.minutesUntil} min
                        </span>
                        <span className="text-sm font-bold text-[var(--foreground)]">{slot.listName}</span>
                        <span className="text-[11px] text-[var(--muted)]">({slot.timezone})</span>
                      </div>
                      <div className="text-xs text-[var(--muted)]">
                        Próximo item da fila: <strong className="text-[var(--foreground)]">{slot.nextItemTitle || '—'}</strong> ({slot.nextItemContentType || 'text'}) ·{' '}
                        <strong>{slot.targetGroupsCount}</strong> grupo(s) · Chips: <strong>{slot.chipStrategy}</strong>
                      </div>
                    </div>
                    <div className="text-xs font-mono text-[var(--muted)]">
                      {new Date(slot.scheduledForIso).toLocaleString('pt-BR')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </AnimatedCard>
        </div>
      )}

      {/* SUB-ABA 4: TELEMETRIA & LOGS */}
      {subTab === 'analytics' && (
        <PostAnalyticsAndLogsPanel
          analytics={analytics}
          logs={logs}
          lists={lists}
          retryingId={retryingLogId}
          onFilterLogs={handleFilterLogs}
          onRetryLog={handleRetryLog}
        />
      )}

      {/* SUB-ABA 5: POSTAGENS V2 — RASTREADOR /r/:code, A/B, CLONER DE OFERTAS & STATUS WA */}
      {subTab === 'growth' && <GrowthPostsPanel groups={groups} />}

      {/* Modal Criar/Editar Lista */}
      <PostListSettingsModal
        open={listModalOpen}
        onClose={() => setListModalOpen(false)}
        editingList={editingList}
        groups={groups}
        communities={communities}
        instances={instances}
        saving={savingList}
        onSave={handleSaveList}
      />

      {/* Modal Biblioteca de Mídia */}
      <AnimatedSheet
        open={mediaLibraryOpen}
        onClose={() => setMediaLibraryOpen(false)}
        title="Biblioteca de Mídias (Persistência MySQL)"
        subtitle="Selecione uma imagem, vídeo, áudio ou documento já enviado neste workspace."
        icon="folderAdd"
        size="xl"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {mediaAssets.map((asset) => (
            <div key={asset.id} className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] space-y-2">
              <AuthenticatedMediaPreview
                mediaAssetId={asset.id}
                mediaFilename={asset.fileName}
                contentType={asset.mediaType}
              />
              <div className="text-xs font-semibold truncate">{asset.fileName}</div>
              <div className="text-[10px] text-[var(--muted)]">
                {asset.mediaType} · {Math.round(asset.sizeBytes / 1024)} KB
              </div>
              <div className="flex gap-2">
                <RippleButton
                  size="sm"
                  variant="primary"
                  className="flex-1"
                  onClick={() => {
                    setFMediaAssetId(asset.id);
                    setFMediaUrl('');
                    setFMediaFilename(asset.fileName);
                    if (fContentType === 'text' || fContentType === 'link') setFContentType(asset.mediaType);
                    setMediaLibraryOpen(false);
                  }}
                >
                  Usar no Post
                </RippleButton>
                <RippleButton
                  size="sm"
                  variant="danger"
                  onClick={async () => {
                    await apiFetch(`/api/posts/media/${asset.id}`, { method: 'DELETE' });
                    setMediaAssets((prev) => prev.filter((a) => a.id !== asset.id));
                  }}
                >
                  <AnimatedIconsax name="trash" size={13} />
                </RippleButton>
              </div>
            </div>
          ))}
          {mediaAssets.length === 0 && (
            <div className="col-span-3 py-8 text-center text-xs text-[var(--muted)]">
              Nenhuma mídia enviada ainda.
            </div>
          )}
        </div>
      </AnimatedSheet>

      {/* Modal Resultado de Execução / Simulação */}
      <AnimatedSheet
        open={Boolean(runResultModal)}
        onClose={() => setRunResultModal(null)}
        title={
          runResultModal
            ? `${runResultModal.dryRun ? 'Simulação (Dry-Run)' : 'Resultado do Disparo'} · ${runResultModal.listName}`
            : ''
        }
        subtitle={
          runResultModal
            ? `${runResultModal.itemsSelectedCount} item(ns) · ${runResultModal.groupsTargetCount} grupo(s) · ${runResultModal.sentCount} enviada(s) · ${runResultModal.failedCount} falha(s)`
            : ''
        }
        icon="flash"
        size="xl"
      >
        {runResultModal && (
          <div className="space-y-3">
            {runResultModal.steps.map((step, idx) => (
              <div key={idx} className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[var(--foreground)]">
                    {step.itemTitle} → {step.groupName}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--surface)] border border-[var(--border)]">
                    {step.status.toUpperCase()} · Chip: {step.instanceName || '—'} · Delay: {Math.round(step.pacingDelayMs / 1000)}s
                  </span>
                </div>
                {step.renderedText && (
                  <div className="text-[11px] text-[var(--muted)] whitespace-pre-wrap bg-[var(--surface)] p-2 rounded-lg border border-[var(--border)]">
                    {step.renderedText}
                  </div>
                )}
                {step.errorMessage && <div className="text-[11px] text-rose-400">{step.errorMessage}</div>}
              </div>
            ))}
          </div>
        )}
      </AnimatedSheet>

      {/* Modal Templates Prontos (1 Clique) */}
      <AnimatedSheet
        open={templatesOpen}
        onClose={() => setTemplatesOpen(false)}
        title="Biblioteca de Templates Prontos"
        subtitle="Carregue estruturas testadas com Spintax, UTM, Menção Silenciosa, TTL Auto-Destrutivo ou Modo Puro."
        icon="note"
        size="xl"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {templatesCatalog.map((tpl) => (
            <div key={tpl.id} className="p-4 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex flex-col justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--foreground)]">{tpl.name}</span>
                  <span className="px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[9px] uppercase font-bold text-[var(--accent)]">
                    {tpl.contentType}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--muted)]">{tpl.description}</p>
                {tpl.textBody && (
                  <pre className="p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[10px] whitespace-pre-wrap font-sans max-h-24 overflow-hidden">
                    {tpl.textBody}
                  </pre>
                )}
              </div>
              <RippleButton size="sm" variant="primary" onClick={() => applyTemplatePreset(tpl)}>
                Carregar no Editor
              </RippleButton>
            </div>
          ))}
        </div>
      </AnimatedSheet>

      {/* Modal Importar / Gerar Lote com IA */}
      <AnimatedSheet
        open={bulkImportOpen}
        onClose={() => setBulkImportOpen(false)}
        title="Importador & Gerador em Lote para Playlist"
        subtitle="Cole vários links, ofertas ou tópicos separados por linha em branco ou '---' para preencher a lista de uma só vez."
        icon="flash"
        size="lg"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <RippleButton variant="secondary" onClick={() => setBulkImportOpen(false)}>
              Cancelar
            </RippleButton>
            <RippleButton variant="primary" disabled={bulkImporting || !bulkRawText.trim()} onClick={handleBulkImport}>
              <AnimatedIconsax name="flash" size={15} spinning={bulkImporting} />
              <span>{bulkImporting ? 'Importando...' : 'Importar Postagens na Lista'}</span>
            </RippleButton>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[var(--muted)]">
              Cole seus blocos de ofertas / links (separe com <code>---</code> ou linha em branco):
            </label>
            <textarea
              rows={8}
              value={bulkRawText}
              onChange={(e) => setBulkRawText(e.target.value)}
              placeholder={`Fone Bluetooth Pro 50% OFF https://loja.com/fone\n---\nSmartwatch AMOLED frete grátis https://loja.com/relogio\n---\nCupom VIPHOJE 20% na loja toda https://loja.com`}
              className="nwa-input"
            />
          </div>
          <div className="space-y-2">
            <AnimatedSwitch
              checked={bulkUseAi}
              onCheckedChange={setBulkUseAi}
              label="Deixar a IA transformar cada tópico em postagem persuasiva (preservando os links)"
              description="Desative se quiser importar exatamente o texto colado em Modo Direto."
            />
            <AnimatedSwitch
              checked={bulkAppendUtm}
              onCheckedChange={setBulkAppendUtm}
              label="Adicionar parâmetros UTM automáticos por grupo nos links"
            />
          </div>
        </div>
      </AnimatedSheet>

      <GroupPromoGeneratorModal
        open={promoModalOpen}
        activeList={selectedList || null}
        onClose={() => setPromoModalOpen(false)}
        onGenerated={async (res) => {
          setItems(res.items || []);
          if (res.items?.length) {
            setSelectedItemId(res.items[0].id);
            hydrateComposerFromItem(res.items[0]);
          }
          await loadBaseData();
        }}
        onFeedback={(fb) => showMsg(fb.type, fb.text)}
      />

      {/* Modal: Pegar Todos os Links das Comunidades */}
      <AnimatedSheet
        open={communityLinksModalOpen}
        onClose={() => setCommunityLinksModalOpen(false)}
        title="Links de Todas as Comunidades"
        subtitle="Busca em cache e consulta ao vivo no WhatsApp (com cadência anti-rate-limit) para reunir todos os links de convite das suas comunidades."
        icon="link"
        size="xl"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <div className="flex flex-wrap items-center gap-2">
              <RippleButton
                variant="secondary"
                disabled={fetchingCommunityLinks}
                onClick={async () => {
                  setFetchingCommunityLinks(true);
                  try {
                    const res = await apiFetch<NonNullable<typeof communityLinksResult>>(
                      '/api/posts/community-links/fetch',
                      { method: 'POST' }
                    );
                    setCommunityLinksResult(res);
                    showMsg(
                      res.rateLimited ? 'err' : 'ok',
                      `${res.totalFound} de ${res.totalCommunities} comunidade(s) com link pronto.`
                    );
                  } catch (err: any) {
                    showMsg('err', err?.message || 'Erro ao atualizar links das comunidades.');
                  } finally {
                    setFetchingCommunityLinks(false);
                  }
                }}
              >
                <AnimatedIconsax name="refresh" size={14} spinning={fetchingCommunityLinks} />
                <span>{fetchingCommunityLinks ? 'Buscando...' : 'Atualizar Links'}</span>
              </RippleButton>
              {selectedList && (
                <RippleButton
                  variant="primary"
                  disabled={!communityLinksResult?.totalFound}
                  onClick={() => {
                    setCommunityLinksModalOpen(false);
                    setPromoModalOpen(true);
                  }}
                >
                  <AnimatedIconsax name="share" size={14} />
                  <span>Divulgar na Lista ({selectedList.name})</span>
                </RippleButton>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <RippleButton
                variant="secondary"
                disabled={!communityLinksResult?.urlsOnlyText}
                onClick={async () => {
                  if (!communityLinksResult?.urlsOnlyText) return;
                  await navigator.clipboard?.writeText(communityLinksResult.urlsOnlyText);
                  showMsg('ok', `${communityLinksResult.totalFound} link(s) copiado(s) (somente URLs)!`);
                }}
              >
                <AnimatedIconsax name="copy" size={14} />
                <span>Copiar Só os Links</span>
              </RippleButton>
              <RippleButton
                variant="primary"
                disabled={!communityLinksResult?.linksText}
                onClick={async () => {
                  if (!communityLinksResult?.linksText) return;
                  await navigator.clipboard?.writeText(communityLinksResult.linksText);
                  showMsg('ok', `${communityLinksResult.totalFound} comunidade(s) copiada(s) com nome + link!`);
                }}
              >
                <AnimatedIconsax name="copy" size={14} />
                <span>Copiar Todos (Nome + Link)</span>
              </RippleButton>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          {fetchingCommunityLinks && !communityLinksResult ? (
            <div className="p-8 text-center text-xs text-[var(--muted)]">
              Consultando comunidades e links de convite no WhatsApp...
            </div>
          ) : !communityLinksResult ? (
            <div className="p-8 text-center text-xs text-[var(--muted)]">
              Clique em &quot;Atualizar Links&quot; para buscar os links das suas comunidades.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2">
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                  <div className="text-[11px] text-[var(--muted)]">Comunidades</div>
                  <div className="text-lg font-extrabold text-[var(--foreground)]">
                    {communityLinksResult.totalCommunities}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                  <div className="text-[11px] text-emerald-300">Links Prontos</div>
                  <div className="text-lg font-extrabold text-emerald-400">
                    {communityLinksResult.totalFound}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                  <div className="text-[11px] text-[var(--muted)]">Obtidos Agora</div>
                  <div className="text-lg font-extrabold text-[var(--accent)]">
                    {communityLinksResult.newlyFetched}
                  </div>
                </div>
              </div>

              {communityLinksResult.rateLimited && (
                <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs text-amber-300">
                  O WhatsApp aplicou limite temporário (rate-overlimit) em parte das consultas. Os links já obtidos foram salvos; aguarde ~1 minuto e clique em &quot;Atualizar Links&quot; para pegar os restantes.
                </div>
              )}

              {communityLinksResult.communities.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--muted)] border border-dashed border-[var(--border)] rounded-xl">
                  Nenhuma comunidade sincronizada ainda. Sincronize seus grupos na aba Comunidades &amp; Grupos primeiro.
                </div>
              ) : (
                <div className="max-h-96 overflow-y-auto space-y-2 pr-1">
                  {communityLinksResult.communities.map((comm) => (
                    <div
                      key={comm.id}
                      className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-[var(--foreground)] truncate">{comm.name}</span>
                          <span className="px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[10px] text-[var(--muted)]">
                            {comm.groupsCount} grupo(s) • {comm.totalParticipants} membros
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              comm.source === 'live'
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : comm.source === 'cached'
                                  ? 'bg-sky-500/15 text-sky-400'
                                  : 'bg-rose-500/15 text-rose-400'
                            }`}
                          >
                            {comm.source === 'live' ? 'Ao Vivo' : comm.source === 'cached' ? 'Salvo' : 'Sem Link'}
                          </span>
                        </div>
                        {comm.inviteUrl ? (
                          <div className="text-[11px] font-mono text-[var(--accent)] truncate">{comm.inviteUrl}</div>
                        ) : (
                          <div className="text-[11px] text-rose-400">{comm.error || 'Link indisponível'}</div>
                        )}
                      </div>
                      {comm.inviteUrl && (
                        <RippleButton
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            await navigator.clipboard?.writeText(comm.inviteUrl!);
                            showMsg('ok', `Link de "${comm.name}" copiado!`);
                          }}
                        >
                          <AnimatedIconsax name="copy" size={13} />
                          <span>Copiar</span>
                        </RippleButton>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </AnimatedSheet>
    </div>
  );
}
