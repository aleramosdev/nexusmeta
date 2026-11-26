import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard, PageHeader } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { SectionGuideBanner } from '@/components/SectionGuideBanner';
import type { AppTab, DeepNavigationTarget, WhatsAppGroup } from '@/types';

interface PdfIndexJobStatus {
  sourceId: string;
  running: boolean;
  scannedFolders: number;
  pendingFolders: number;
  indexedCount: number;
  percent: number;
  startedAt: string;
  updatedAt: string;
  finishedAt: string | null;
  lastError?: string | null;
}

interface PdfSourceItem {
  id: string;
  scopeType: 'GLOBAL' | 'COMMUNITY' | 'GROUP';
  scopeId: string | null;
  title: string;
  url: string;
  sourceKind: 'direct_pdf' | 'directory_page';
  tags: string[];
  indexedCount: number;
  scannedFoldersCount?: number;
  pendingFoldersCount?: number;
  isGoogleDrive?: boolean;
  indexingJob?: PdfIndexJobStatus | null;
  lastIndexedAt: string | null;
  isActive: boolean;
}

interface CatalogPdfItem {
  title: string;
  url: string;
  folderPath?: string;
  fileId?: string;
}

interface StudyItem {
  id: string;
  title: string;
  theme: string;
  questions: string[];
  participants: Array<{ name: string; excerpt: string }>;
  status: 'ACTIVE' | 'CONCLUDED';
  botRepliesCount: number;
  summaryText: string | null;
  startedAt: string;
}

interface SearchMatchItem {
  title: string;
  url: string;
  sourceLabel: string;
  origin: 'preset' | 'web';
}

export function LibraryStudiesTab({
  onNavigate,
  initialTarget,
  onConsumeTarget,
}: {
  onNavigate?: (tab: AppTab, target?: DeepNavigationTarget) => void;
  initialTarget?: DeepNavigationTarget | null;
  onConsumeTarget?: () => void;
}) {
  const [subTab, setSubTab] = useState<'pdfs' | 'studies'>('pdfs');
  const [groups, setGroups] = useState<WhatsAppGroup[]>([]);
  const [pdfSources, setPdfSources] = useState<PdfSourceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Novo acervo PDF
  const [newTitle, setNewTitle] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newKind, setNewKind] = useState<'direct_pdf' | 'directory_page'>('directory_page');
  const [newScope, setNewScope] = useState<'GLOBAL' | 'GROUP'>('GLOBAL');
  const [newGroupJid, setNewGroupJid] = useState('');
  const [newTags, setNewTags] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);

  // Teste ao vivo de busca de PDF
  const [testQuery, setTestQuery] = useState('');
  const [testGroupId, setTestGroupId] = useState('');
  const [testAllowWeb, setTestAllowWeb] = useState(true);
  const [testResult, setTestResult] = useState<{
    presetMatches: SearchMatchItem[];
    webMatches: SearchMatchItem[];
  } | null>(null);

  // Estudos por grupo
  const [selectedStudyGroupId, setSelectedStudyGroupId] = useState('');
  const [activeStudy, setActiveStudy] = useState<StudyItem | null>(null);
  const [studyHistory, setStudyHistory] = useState<StudyItem[]>([]);
  const [studyOverrideTheme, setStudyOverrideTheme] = useState('');
  const [studyBusy, setStudyBusy] = useState(false);

  // Explorador do Catálogo de PDFs + Envio em 1 clique no WhatsApp
  const [sendTargetGroupId, setSendTargetGroupId] = useState('');
  const [sendingUrl, setSendingUrl] = useState<string | null>(null);
  const [explorerSource, setExplorerSource] = useState<PdfSourceItem | null>(null);
  const [explorerQuery, setExplorerQuery] = useState('');
  const [explorerPage, setExplorerPage] = useState(1);
  const [explorerTotal, setExplorerTotal] = useState(0);
  const [explorerTotalPages, setExplorerTotalPages] = useState(1);
  const [explorerItems, setExplorerItems] = useState<CatalogPdfItem[]>([]);
  const [explorerLoading, setExplorerLoading] = useState(false);

  const isDriveFolderUrl = /drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?(?:mobile\/)?folders\/|(?:embeddedfolderview|folderview)\?)/i.test(
    newUrl
  );

  const adminGroups = useMemo(() => groups.filter((g) => g.botIsAdmin || g.botRole === 'OWNER'), [groups]);
  const selectedStudyGroup = useMemo(
    () => groups.find((g) => g.id === selectedStudyGroupId) || adminGroups[0] || groups[0] || null,
    [groups, adminGroups, selectedStudyGroupId]
  );

  const loadBase = async () => {
    setLoading(true);
    try {
      const [gRes, pRes] = await Promise.all([
        apiFetch<{ groups: WhatsAppGroup[] }>('/api/groups').catch(() => ({ groups: [] })),
        apiFetch<{ sources: PdfSourceItem[] }>('/api/engagement/pdf-sources').catch(() => ({ sources: [] })),
      ]);
      const grpList = gRes.groups || [];
      setGroups(grpList);
      setPdfSources(pRes.sources || []);
      if (!selectedStudyGroupId && grpList.length > 0) {
        const preferred = grpList.find((g) => g.botIsAdmin) || grpList[0];
        setSelectedStudyGroupId(preferred.id);
      }
      if (!newGroupJid && grpList.length > 0) {
        setNewGroupJid(grpList[0].groupJid);
      }
      if (!sendTargetGroupId && grpList.length > 0) {
        const preferred = grpList.find((g) => g.botIsAdmin) || grpList[0];
        setSendTargetGroupId(preferred.id);
      }
    } finally {
      setLoading(false);
    }
  };

  const hasRunningIndexJob = useMemo(
    () => pdfSources.some((s) => Boolean(s.indexingJob?.running)),
    [pdfSources]
  );

  // Auto-polling suave a cada 4s enquanto alguma biblioteca gigante está indexando em segundo plano
  useEffect(() => {
    if (!hasRunningIndexJob) return;
    const timer = window.setInterval(async () => {
      try {
        const pRes = await apiFetch<{ sources: PdfSourceItem[] }>('/api/engagement/pdf-sources');
        setPdfSources(pRes.sources || []);
      } catch {}
    }, 4000);
    return () => window.clearInterval(timer);
  }, [hasRunningIndexJob]);

  const loadCatalogPage = useCallback(async (sourceId: string, q: string, page: number) => {
    setExplorerLoading(true);
    try {
      const qs = new URLSearchParams({ q, page: String(page), limit: '24' });
      const res = await apiFetch<{
        items: CatalogPdfItem[];
        total: number;
        page: number;
        totalPages: number;
      }>(`/api/engagement/pdf-sources/${sourceId}/items?${qs.toString()}`);
      setExplorerItems(res.items || []);
      setExplorerTotal(res.total || 0);
      setExplorerPage(res.page || 1);
      setExplorerTotalPages(res.totalPages || 1);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao carregar catálogo de PDFs.' });
    } finally {
      setExplorerLoading(false);
    }
  }, []);

  const handleOpenExplorer = (src: PdfSourceItem) => {
    setExplorerSource(src);
    setExplorerQuery('');
    setExplorerPage(1);
    void loadCatalogPage(src.id, '', 1);
  };

  const handleContinueIndexing = async (id: string) => {
    setPdfBusy(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/engagement/pdf-sources/${id}/continue`, { method: 'POST' });
      setFeedback({
        type: 'ok',
        text: 'Indexação profunda em segundo plano iniciada! A barra de progresso vai atualizar automaticamente.',
      });
      await loadBase();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao retomar indexação profunda.' });
    } finally {
      setPdfBusy(false);
    }
  };

  const handleSendPdfToWhatsApp = async (item: { url: string; title: string; sourceLabel?: string }) => {
    const targetId = testGroupId || sendTargetGroupId || selectedStudyGroup?.id || groups[0]?.id;
    if (!targetId) {
      setFeedback({ type: 'err', text: 'Selecione um grupo para enviar este PDF no WhatsApp.' });
      return;
    }
    setSendingUrl(item.url);
    setFeedback(null);
    try {
      const res = await apiFetch<{ message?: string }>('/api/engagement/pdf-sources/send-to-group', {
        method: 'POST',
        body: JSON.stringify({
          groupId: targetId,
          url: item.url,
          title: item.title,
          sourceLabel: item.sourceLabel || explorerSource?.title || 'Biblioteca NexusWA',
        }),
      });
      setFeedback({ type: 'ok', text: res.message || `PDF "${item.title}" enviado no WhatsApp!` });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Não foi possível enviar o PDF no grupo.' });
    } finally {
      setSendingUrl(null);
    }
  };

  const loadStudiesForGroup = async (groupId: string) => {
    if (!groupId) return;
    try {
      const res = await apiFetch<{ active: StudyItem | null; history: StudyItem[] }>(`/api/engagement/studies/${groupId}`);
      setActiveStudy(res.active || null);
      setStudyHistory(res.history || []);
    } catch {
      setActiveStudy(null);
      setStudyHistory([]);
    }
  };

  useEffect(() => {
    void loadBase();
  }, []);

  useEffect(() => {
    if (selectedStudyGroup?.id) {
      void loadStudiesForGroup(selectedStudyGroup.id);
    }
  }, [selectedStudyGroup?.id]);

  useEffect(() => {
    if (!initialTarget) return;
    if (initialTarget.subTab === 'studies' || initialTarget.subTab === 'pdfs') {
      setSubTab(initialTarget.subTab);
    }
    if (initialTarget.openGroupId) {
      setSelectedStudyGroupId(initialTarget.openGroupId);
      setSubTab('studies');
    }
    onConsumeTarget?.();
  }, [initialTarget, onConsumeTarget]);

  const totalIndexedPdfs = useMemo(
    () => pdfSources.reduce((acc, s) => acc + (s.sourceKind === 'direct_pdf' ? 1 : Number(s.indexedCount || 0)), 0),
    [pdfSources]
  );

  const handleAddPdfSource = async () => {
    if (!newTitle.trim() || !newUrl.trim()) {
      setFeedback({ type: 'err', text: 'Informe o nome da biblioteca/PDF e o link público (Google Drive ou URL direta).' });
      return;
    }
    setPdfBusy(true);
    setFeedback(null);
    try {
      const tags = newTags
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await apiFetch<{
        indexedCount?: number;
        scannedFoldersCount?: number;
        pendingFoldersCount?: number;
        sourceKind?: 'direct_pdf' | 'directory_page';
      }>('/api/engagement/pdf-sources', {
        method: 'POST',
        body: JSON.stringify({
          scopeType: newScope,
          scopeId: newScope === 'GROUP' ? newGroupJid || null : null,
          title: newTitle.trim(),
          url: newUrl.trim(),
          sourceKind: isDriveFolderUrl ? 'directory_page' : newKind,
          tags,
        }),
      });
      setNewTitle('');
      setNewUrl('');
      setNewTags('');
      const folderInfo =
        res.scannedFoldersCount && res.scannedFoldersCount > 0
          ? ` em ${res.scannedFoldersCount} pasta(s)${
              res.pendingFoldersCount ? ` (+${res.pendingFoldersCount} subpastas prontas sob demanda)` : ''
            }`
          : '';
      setFeedback({
        type: 'ok',
        text:
          (res.sourceKind || newKind) === 'directory_page'
            ? `Biblioteca salva com sucesso! ${res.indexedCount || 0} PDF(s) indexados${folderInfo}.`
            : 'PDF direto adicionado ao acervo com sucesso!',
      });
      await loadBase();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Não foi possível cadastrar este link de PDF.' });
    } finally {
      setPdfBusy(false);
    }
  };

  const handleReindex = async (id: string) => {
    setPdfBusy(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        indexedCount?: number;
        scannedFoldersCount?: number;
        pendingFoldersCount?: number;
      }>(`/api/engagement/pdf-sources/${id}/reindex`, { method: 'POST' });
      const folderInfo =
        res.scannedFoldersCount && res.scannedFoldersCount > 0
          ? ` em ${res.scannedFoldersCount} pasta(s)${
              res.pendingFoldersCount ? ` (+${res.pendingFoldersCount} sob demanda)` : ''
            }`
          : '';
      setFeedback({
        type: 'ok',
        text: `Biblioteca reindexada! ${res.indexedCount || 0} PDF(s) prontos para envio${folderInfo}.`,
      });
      await loadBase();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao reindexar biblioteca.' });
    } finally {
      setPdfBusy(false);
    }
  };

  const handleDeletePdfSource = async (id: string) => {
    setPdfBusy(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/engagement/pdf-sources/${id}`, { method: 'DELETE' });
      setFeedback({ type: 'ok', text: 'Fonte removida do acervo de PDFs.' });
      await loadBase();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao remover fonte.' });
    } finally {
      setPdfBusy(false);
    }
  };

  const handleTestSearch = async () => {
    if (!testQuery.trim()) return;
    setPdfBusy(true);
    setTestResult(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{ presetMatches: SearchMatchItem[]; webMatches: SearchMatchItem[] }>(
        '/api/engagement/pdf-sources/test-search',
        {
          method: 'POST',
          body: JSON.stringify({
            groupId: testGroupId || undefined,
            query: testQuery.trim(),
            allowWebSearch: testAllowWeb,
          }),
        }
      );
      setTestResult({
        presetMatches: res.presetMatches || [],
        webMatches: res.webMatches || [],
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Falha ao testar busca de PDF.' });
    } finally {
      setPdfBusy(false);
    }
  };

  const handlePublishStudy = async () => {
    if (!selectedStudyGroup) return;
    setStudyBusy(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ title: string }>(`/api/engagement/studies/${selectedStudyGroup.id}/publish`, {
        method: 'POST',
        body: JSON.stringify({ overrideTheme: studyOverrideTheme.trim() || undefined }),
      });
      setStudyOverrideTheme('');
      setFeedback({
        type: 'ok',
        text: `Estudo "${res.title}" publicado agora no grupo "${selectedStudyGroup.name}"!`,
      });
      await loadStudiesForGroup(selectedStudyGroup.id);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao publicar estudo no WhatsApp.' });
    } finally {
      setStudyBusy(false);
    }
  };

  const handleConcludeStudy = async () => {
    if (!selectedStudyGroup) return;
    setStudyBusy(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/engagement/studies/${selectedStudyGroup.id}/conclude`, { method: 'POST' });
      setFeedback({
        type: 'ok',
        text: `Estudo encerrado com síntese final enviada no grupo "${selectedStudyGroup.name}".`,
      });
      await loadStudiesForGroup(selectedStudyGroup.id);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao encerrar estudo ativo.' });
    } finally {
      setStudyBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="05 · Biblioteca de PDFs & Estudos Interativos"
        description="Central única para cadastrar suas bibliotecas/pastas do Google Drive (com subpastas e atalhos), testar buscas de PDFs e publicar debates guiados nos grupos."
      />

      <SectionGuideBanner
        title="Como funciona esta central (sem complicação)"
        summary="Cadastre aqui uma vez suas pastas do Google Drive ou links diretos de PDFs — eles ficam disponíveis para todos os grupos (ou para um grupo específico). No WhatsApp, basta digitar !pdf nome do livro, perguntar naturalmente 'alguém tem o PDF de...?' ou tocar no botão 'Buscar PDF' dentro do !menu."
        faqCategory="estudos-pdfs"
        icon="book"
        onNavigate={onNavigate}
        steps={[
          {
            title: '1. Cole sua Biblioteca do Google Drive',
            detail: 'Pastas com centenas de subpastas e atalhos são indexadas recursivamente e exploradas sob demanda.',
          },
          {
            title: '2. Teste a Busca em Tempo Real',
            detail: 'Use o Testador de Busca ao lado para ver exatamente quais livros o bot encontra no acervo e na internet.',
          },
          {
            title: '3. Publique Estudos & Debates',
            detail: 'Na aba Estudos & Debates, lance estudos com perguntas provocativas e deixe a IA mediar as respostas.',
          },
        ]}
      />

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-300'
          }`}
        >
          <AnimatedIconsax name={feedback.type === 'ok' ? 'tickCircle' : 'warning'} size={15} />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* KPIs rápidos + Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('pdfs')}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-2 ${
              subTab === 'pdfs'
                ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--foreground)]'
            }`}
          >
            <AnimatedIconsax name="folderOpen" size={15} />
            <span>Biblioteca de PDFs ({pdfSources.length} fontes · {totalIndexedPdfs} PDFs)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('studies')}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-2 ${
              subTab === 'studies'
                ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--foreground)]'
            }`}
          >
            <AnimatedIconsax name="book" size={15} />
            <span>Estudos &amp; Debates nos Grupos</span>
          </button>
        </div>
      </div>

      {subTab === 'pdfs' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Coluna Esquerda: Cadastro + Lista */}
          <div className="xl:col-span-7 space-y-5">
            <AnimatedCard className="p-5 bg-[var(--surface)] border border-[var(--border)] space-y-4">
              <div className="flex items-center gap-2">
                <AnimatedIconsax name="folderAdd" size={18} className="text-sky-400" />
                <div>
                  <h3 className="text-sm font-bold text-[var(--foreground)]">Adicionar Pasta Google Drive ou Link de PDF</h3>
                  <p className="text-xs text-[var(--muted)]">
                    Suporta pastas do Google Drive com subpastas e atalhos, arquivos PDF individuais ou páginas de biblioteca.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-[var(--muted)] mb-1">Nome do Acervo ou Livro</label>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Ex: Biblioteca Principal Google Drive"
                    className="nwa-input text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[var(--muted)] mb-1">Link (Google Drive ou URL .pdf)</label>
                  <input
                    type="text"
                    value={newUrl}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewUrl(val);
                      if (/drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?(?:mobile\/)?folders\/|(?:embeddedfolderview|folderview)\?)/i.test(val)) {
                        setNewKind('directory_page');
                      }
                    }}
                    placeholder="https://drive.google.com/drive/folders/..."
                    className="nwa-input text-xs"
                  />
                </div>
              </div>

              {isDriveFolderUrl && (
                <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/30 text-[11px] text-sky-300 flex items-center gap-2">
                  <AnimatedIconsax name="folderOpen" size={15} className="text-sky-400 shrink-0" />
                  <span>
                    Pasta/Biblioteca do Google Drive detectada! Subpastas e atalhos serão indexados recursivamente (e subpastas adicionais serão exploradas sob demanda nas buscas).
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-[var(--muted)] mb-1">Tipo do Link</label>
                  <select
                    value={newKind}
                    onChange={(e) => setNewKind(e.target.value as any)}
                    className="nwa-input text-xs"
                  >
                    <option value="directory_page">Pasta Google Drive / Biblioteca</option>
                    <option value="direct_pdf">Arquivo PDF Único Direto</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[var(--muted)] mb-1">Disponível para</label>
                  <select
                    value={newScope}
                    onChange={(e) => setNewScope(e.target.value as any)}
                    className="nwa-input text-xs"
                  >
                    <option value="GLOBAL">Todos os grupos (Global)</option>
                    <option value="GROUP">Somente 1 grupo específico</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[var(--muted)] mb-1">Palavras-chave (opcional)</label>
                  <input
                    type="text"
                    value={newTags}
                    onChange={(e) => setNewTags(e.target.value)}
                    placeholder="Ex: tarot, historia, apostilas"
                    className="nwa-input text-xs"
                  />
                </div>
              </div>

              {newScope === 'GROUP' && (
                <div className="text-xs">
                  <label className="block font-semibold text-[var(--muted)] mb-1">Grupo Exclusivo</label>
                  <select
                    value={newGroupJid}
                    onChange={(e) => setNewGroupJid(e.target.value)}
                    className="nwa-input text-xs"
                  >
                    {groups.map((g) => (
                      <option key={g.id} value={g.groupJid}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex justify-end">
                <RippleButton type="button" disabled={pdfBusy} onClick={handleAddPdfSource}>
                  <AnimatedIconsax name="add" size={15} spinning={pdfBusy} />
                  <span>{pdfBusy ? 'Indexando acervo...' : 'Salvar e Indexar no Acervo'}</span>
                </RippleButton>
              </div>
            </AnimatedCard>

            {/* Lista de Fontes Cadastradas */}
            <AnimatedCard className="p-5 bg-[var(--surface)] border border-[var(--border)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
                  <AnimatedIconsax name="document" size={16} className="text-[var(--accent)]" />
                  <span>Acervos e Links Cadastrados ({pdfSources.length})</span>
                </h3>
                <button
                  type="button"
                  onClick={() => void loadBase()}
                  className="text-xs text-[var(--muted)] hover:text-[var(--foreground)] inline-flex items-center gap-1 cursor-pointer"
                >
                  <AnimatedIconsax name="refresh" size={13} />
                  <span>Atualizar</span>
                </button>
              </div>

              {loading ? (
                <div className="py-8 text-center text-xs text-[var(--muted)]">Carregando bibliotecas...</div>
              ) : pdfSources.length === 0 ? (
                <div className="p-6 rounded-xl bg-[var(--surface-secondary)]/50 border border-dashed border-[var(--border)] text-center space-y-1">
                  <div className="text-xs font-bold text-[var(--foreground)]">Nenhum acervo cadastrado ainda</div>
                  <div className="text-[11px] text-[var(--muted)]">
                    Adicione uma pasta do Google Drive ou PDF direto acima. Enquanto estiver vazio, o bot busca automaticamente na internet aberta.
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {pdfSources.map((src) => {
                    const job = src.indexingJob;
                    const isRunning = Boolean(job?.running);
                    const totalFoldersEst = Math.max(
                      1,
                      Number(job?.scannedFolders ?? src.scannedFoldersCount ?? 0) +
                        Number(job?.pendingFolders ?? src.pendingFoldersCount ?? 0)
                    );
                    const pct = isRunning
                      ? Math.max(5, Math.min(99, job?.percent || 0))
                      : src.pendingFoldersCount
                        ? Math.round((Number(src.scannedFoldersCount || 0) / totalFoldersEst) * 100)
                        : 100;
                    return (
                      <div
                        key={src.id}
                        className="p-3.5 rounded-xl bg-[var(--surface-secondary)]/55 border border-[var(--border)] space-y-2.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="font-bold text-[var(--foreground)] flex items-center gap-1.5 flex-wrap">
                              <AnimatedIconsax
                                name={src.sourceKind === 'directory_page' ? 'folderOpen' : 'document'}
                                size={14}
                                className="text-sky-400 shrink-0"
                              />
                              <span className="truncate">{src.title}</span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30">
                                {src.scopeType === 'GLOBAL' ? 'Global' : 'Grupo'}
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                {src.sourceKind === 'directory_page'
                                  ? `${job?.indexedCount ?? src.indexedCount} PDFs${
                                      (job?.scannedFolders ?? src.scannedFoldersCount)
                                        ? ` · ${job?.scannedFolders ?? src.scannedFoldersCount} pastas`
                                        : ''
                                    }${
                                      (job?.pendingFolders ?? src.pendingFoldersCount)
                                        ? ` (+${job?.pendingFolders ?? src.pendingFoldersCount} pendentes)`
                                        : ' · 100%'
                                    }`
                                  : 'PDF Direto'}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-[var(--muted)] truncate">{src.url}</div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {src.sourceKind === 'directory_page' && src.indexedCount > 0 && (
                              <button
                                type="button"
                                onClick={() => handleOpenExplorer(src)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold hover:bg-emerald-500/25 cursor-pointer inline-flex items-center gap-1"
                              >
                                <AnimatedIconsax name="book" size={12} />
                                <span>Explorar</span>
                              </button>
                            )}
                            {src.sourceKind === 'directory_page' && Number(src.pendingFoldersCount || 0) > 0 && !isRunning && (
                              <button
                                type="button"
                                disabled={pdfBusy}
                                onClick={() => handleContinueIndexing(src.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-bold hover:bg-amber-500/25 cursor-pointer inline-flex items-center gap-1"
                              >
                                <AnimatedIconsax name="flash" size={12} />
                                <span>Continuar</span>
                              </button>
                            )}
                            {src.sourceKind === 'directory_page' && (
                              <button
                                type="button"
                                disabled={pdfBusy || isRunning}
                                onClick={() => handleReindex(src.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[11px] font-bold hover:bg-sky-500/25 cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                              >
                                <AnimatedIconsax name="refresh" size={12} spinning={pdfBusy || isRunning} />
                                <span>{isRunning ? 'Indexando...' : 'Reindexar'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={pdfBusy}
                              onClick={() => handleDeletePdfSource(src.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-400 text-[11px] font-bold hover:bg-rose-500/25 cursor-pointer inline-flex items-center gap-1"
                            >
                              <AnimatedIconsax name="trash" size={12} />
                              <span>Remover</span>
                            </button>
                          </div>
                        </div>
                        {src.sourceKind === 'directory_page' && (isRunning || Number(src.pendingFoldersCount || 0) > 0) && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[10px] text-[var(--muted)]">
                              <span className="inline-flex items-center gap-1.5">
                                {isRunning && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />}
                                {isRunning
                                  ? 'Varredura profunda automática rodando em segundo plano...'
                                  : 'Acervo parcialmente indexado — clique em Continuar para concluir 100% das subpastas.'}
                              </span>
                              <span className="font-bold text-[var(--foreground)]">{pct}%</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-[var(--surface)] overflow-hidden">
                              <motion.div
                                initial={{ width: 0 }}
                                animate={{ width: `${pct}%` }}
                                transition={{ type: 'spring', stiffness: 180, damping: 26 }}
                                className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </AnimatedCard>
          </div>

          {/* Coluna Direita: Testador Ao Vivo + Guia WhatsApp */}
          <div className="xl:col-span-5 space-y-5">
            <AnimatedCard className="p-5 bg-[var(--surface)] border border-[var(--border)] space-y-4">
              <div className="flex items-center gap-2">
                <AnimatedIconsax name="search" size={18} className="text-emerald-400" />
                <div>
                  <h3 className="text-sm font-bold text-[var(--foreground)]">Testar Busca de PDF Agora</h3>
                  <p className="text-xs text-[var(--muted)]">
                    Simula exatamente o que o bot encontra quando um membro pede um PDF no WhatsApp.
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 text-xs">
                <input
                  type="text"
                  value={testQuery}
                  onChange={(e) => setTestQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleTestSearch();
                  }}
                  placeholder="Digite um livro ou tema (ex: Magia das Ervas, Tarot...)"
                  className="nwa-input text-xs"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <select
                    value={testGroupId}
                    onChange={(e) => setTestGroupId(e.target.value)}
                    className="nwa-input text-xs flex-1 min-w-[160px]"
                  >
                    <option value="">Acervo Global (todos os grupos)</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        Grupo: {g.name}
                      </option>
                    ))}
                  </select>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] text-[var(--muted)]">
                    <input
                      type="checkbox"
                      checked={testAllowWeb}
                      onChange={(e) => setTestAllowWeb(e.target.checked)}
                    />
                    <span>Incluir Web</span>
                  </label>
                </div>
                <RippleButton type="button" disabled={pdfBusy || !testQuery.trim()} onClick={handleTestSearch} className="w-full justify-center">
                  <AnimatedIconsax name="search" size={15} spinning={pdfBusy} />
                  <span>{pdfBusy ? 'Buscando nos acervos...' : 'Testar Busca'}</span>
                </RippleButton>
              </div>

              {testResult && (
                <div className="space-y-2.5 pt-2 border-t border-[var(--border)] text-xs">
                  <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
                    <span>
                      Acervo próprio: <strong className="text-emerald-400">{testResult.presetMatches.length}</strong>
                    </span>
                    <span>
                      Internet aberta: <strong className="text-sky-400">{testResult.webMatches.length}</strong>
                    </span>
                  </div>
                  {[...testResult.presetMatches, ...testResult.webMatches].length === 0 ? (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px]">
                      Nenhum PDF encontrado para &ldquo;{testQuery}&rdquo;. Tente outro termo ou clique em Reindexar no seu acervo.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                      {[...testResult.presetMatches, ...testResult.webMatches].slice(0, 8).map((m, idx) => (
                        <div
                          key={`${m.url}-${idx}`}
                          className="p-2.5 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-1.5"
                        >
                          <div className="font-bold text-[var(--foreground)] text-[11px] leading-snug">{m.title}</div>
                          <div className="text-[10px] text-[var(--muted)] flex items-center justify-between gap-2">
                            <span className="truncate">{m.sourceLabel}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded font-bold shrink-0 ${
                                m.origin === 'preset'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-sky-500/15 text-sky-300'
                              }`}
                            >
                              {m.origin === 'preset' ? 'Acervo' : 'Web'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 pt-0.5">
                            <button
                              type="button"
                              disabled={sendingUrl === m.url || groups.length === 0}
                              onClick={() => void handleSendPdfToWhatsApp(m)}
                              className="px-2 py-1 rounded-lg bg-[var(--accent)]/15 border border-[var(--accent)]/35 text-[var(--accent)] text-[10px] font-bold hover:bg-[var(--accent)]/25 cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              <AnimatedIconsax name="send" size={11} spinning={sendingUrl === m.url} />
                              <span>{sendingUrl === m.url ? 'Enviando...' : 'Enviar no WhatsApp'}</span>
                            </button>
                            <a
                              href={m.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)] text-[10px] font-semibold inline-flex items-center gap-1"
                            >
                              <AnimatedIconsax name="link" size={11} />
                              <span>Abrir</span>
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </AnimatedCard>

            <AnimatedCard className="p-5 bg-[var(--surface)] border border-[var(--border)] space-y-2.5 text-xs">
              <div className="font-bold text-[var(--foreground)] flex items-center gap-2">
                <AnimatedIconsax name="message" size={16} className="text-[var(--accent)]" />
                <span>Como os membros pedem PDFs no WhatsApp</span>
              </div>
              <ul className="space-y-1.5 text-[11px] text-[var(--muted)] leading-relaxed">
                <li>
                  • <strong>Comando direto:</strong> <code className="px-1 py-0.5 rounded bg-[var(--surface-secondary)] text-[var(--foreground)]">!pdf nome do livro</code>
                </li>
                <li>
                  • <strong>Botão clicável:</strong> no <code className="px-1 py-0.5 rounded bg-[var(--surface-secondary)] text-[var(--foreground)]">!menu</code> → <strong>PDFs, Estudos &amp; Músicas</strong> → <strong>Buscar PDF</strong>.
                </li>
                <li>
                  • <strong>Conversa natural:</strong> basta perguntar <em>&ldquo;alguém tem o PDF de...?&rdquo;</em> que o bot procura, baixa e envia o documento PDF direto no grupo.
                </li>
              </ul>
            </AnimatedCard>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-7 space-y-5">
            <AnimatedCard className="p-5 bg-[var(--surface)] border border-[var(--border)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AnimatedIconsax name="book" size={18} className="text-emerald-400" />
                  <div>
                    <h3 className="text-sm font-bold text-[var(--foreground)]">Estudos &amp; Debates Guiados (!estudo)</h3>
                    <p className="text-xs text-[var(--muted)]">
                      Selecione um grupo para publicar um estudo novo com perguntas provocativas ou encerrar o debate ativo.
                    </p>
                  </div>
                </div>
                {selectedStudyGroup && onNavigate && (
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate('groups', { openGroupId: selectedStudyGroup.id, subTab: 'ai_studies' })
                    }
                    className="px-3 py-1.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-xs font-semibold text-[var(--foreground)] hover:border-[var(--accent)] cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <AnimatedIconsax name="setting" size={13} />
                    <span>Configurar Agenda &amp; Bônus</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-[var(--muted)] mb-1">Grupo Alvo</label>
                  <select
                    value={selectedStudyGroup?.id || ''}
                    onChange={(e) => setSelectedStudyGroupId(e.target.value)}
                    className="nwa-input text-xs"
                  >
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} {g.config.studies?.enabled ? '(Agendado)' : '(Manual)'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[var(--muted)] mb-1">Tema Pontual (opcional)</label>
                  <input
                    type="text"
                    value={studyOverrideTheme}
                    onChange={(e) => setStudyOverrideTheme(e.target.value)}
                    placeholder="Deixe vazio para usar o tema automático do grupo"
                    className="nwa-input text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <RippleButton
                  type="button"
                  disabled={studyBusy || !selectedStudyGroup}
                  onClick={handlePublishStudy}
                >
                  <AnimatedIconsax name="magic" size={15} spinning={studyBusy} />
                  <span>{studyBusy ? 'Gerando & Publicando...' : 'Publicar Estudo Agora no Grupo'}</span>
                </RippleButton>
                {activeStudy && (
                  <RippleButton
                    type="button"
                    variant="secondary"
                    disabled={studyBusy}
                    onClick={handleConcludeStudy}
                  >
                    <AnimatedIconsax name="tickCircle" size={15} />
                    <span>Encerrar &amp; Enviar Síntese Final</span>
                  </RippleButton>
                )}
              </div>

              {activeStudy ? (
                <div className="p-4 rounded-xl bg-emerald-500/8 border border-emerald-500/35 space-y-2 text-xs">
                  <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                    <AnimatedIconsax name="tickCircle" size={15} className="text-emerald-400" />
                    <span>Estudo Ativo: {activeStudy.title}</span>
                  </div>
                  <div className="text-[11px] text-[var(--muted)]">
                    Tema: <strong>{activeStudy.theme}</strong> · {activeStudy.participants.length} participação(ões) ·{' '}
                    {activeStudy.botRepliesCount} interações da IA
                  </div>
                  {activeStudy.questions.length > 0 && (
                    <ul className="space-y-1 text-[11px] text-[var(--foreground)] pt-1">
                      {activeStudy.questions.map((q, idx) => (
                        <li key={idx}>
                          {idx + 1}. {q}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] text-xs text-[var(--muted)]">
                  Nenhum estudo ativo neste grupo no momento. Clique em <strong>Publicar Estudo Agora</strong> ou use{' '}
                  <code>!estudo novo [tema]</code> direto no WhatsApp.
                </div>
              )}
            </AnimatedCard>
          </div>

          <div className="xl:col-span-5 space-y-5">
            <AnimatedCard className="p-5 bg-[var(--surface)] border border-[var(--border)] space-y-3">
              <div className="font-bold text-sm text-[var(--foreground)] flex items-center gap-2">
                <AnimatedIconsax name="clock" size={16} className="text-[var(--accent)]" />
                <span>Histórico Anti-Repetição ({studyHistory.length})</span>
              </div>
              {studyHistory.length === 0 ? (
                <div className="text-xs text-[var(--muted)]">
                  Os últimos estudos publicados aparecem aqui para a IA nunca repetir temas ou títulos.
                </div>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {studyHistory.map((st) => (
                    <div
                      key={st.id}
                      className="p-3 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] text-xs space-y-1"
                    >
                      <div className="font-bold text-[var(--foreground)]">{st.title}</div>
                      <div className="text-[10px] text-[var(--muted)]">
                        {st.theme} · {st.participants.length} participações ·{' '}
                        {st.status === 'ACTIVE' ? 'Ativo' : 'Encerrado'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </AnimatedCard>
          </div>
        </div>
      )}

      {/* Modal Explorador Completo do Catálogo de PDFs */}
      <AnimatePresence>
        {explorerSource && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setExplorerSource(null)}
            className="fixed inset-0 z-[85] bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
          >
            <motion.div
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-4xl max-h-[88dvh] flex flex-col rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-2xl overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-[var(--border)] bg-[var(--surface-secondary)]/70 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <AnimatedIconsax name="folderOpen" size={18} className="text-sky-400 shrink-0" />
                    <h3 className="text-sm font-bold text-[var(--foreground)] truncate">
                      Catálogo: {explorerSource.title}
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                      {explorerTotal} PDF(s)
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--muted)] mt-0.5 truncate">
                    Busque qualquer título e envie direto no grupo do WhatsApp em 1 clique.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setExplorerSource(null)}
                  aria-label="Fechar explorador"
                  className="w-8 h-8 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)] flex items-center justify-center cursor-pointer shrink-0"
                >
                  <AnimatedIconsax name="close" size={16} />
                </button>
              </div>

              <div className="px-5 py-3 border-b border-[var(--border)] grid grid-cols-1 md:grid-cols-12 gap-2.5 text-xs bg-[var(--surface)]">
                <div className="md:col-span-6 flex gap-2">
                  <input
                    type="text"
                    value={explorerQuery}
                    onChange={(e) => setExplorerQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void loadCatalogPage(explorerSource.id, explorerQuery, 1);
                    }}
                    placeholder="Filtrar livros/apostilas neste acervo (aceita erros de digitação)..."
                    className="nwa-input text-xs flex-1"
                  />
                  <RippleButton
                    type="button"
                    size="sm"
                    disabled={explorerLoading}
                    onClick={() => void loadCatalogPage(explorerSource.id, explorerQuery, 1)}
                  >
                    <AnimatedIconsax name="search" size={14} spinning={explorerLoading} />
                    <span>Filtrar</span>
                  </RippleButton>
                </div>
                <div className="md:col-span-6 flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-[var(--muted)] shrink-0">Enviar para:</span>
                  <select
                    value={sendTargetGroupId}
                    onChange={(e) => setSendTargetGroupId(e.target.value)}
                    className="nwa-input text-xs flex-1"
                  >
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-5">
                {explorerLoading ? (
                  <div className="py-12 text-center text-xs text-[var(--muted)]">Carregando itens do acervo...</div>
                ) : explorerItems.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[var(--muted)]">
                    Nenhum PDF encontrado com este filtro.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {explorerItems.map((it, idx) => (
                      <div
                        key={`${it.fileId || it.url}-${idx}`}
                        className="p-3 rounded-xl bg-[var(--surface-secondary)]/55 border border-[var(--border)] flex flex-col justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--foreground)] line-clamp-2 leading-snug">
                            {it.title}
                          </div>
                          {it.folderPath && (
                            <div className="text-[10px] text-[var(--muted)] truncate mt-0.5">{it.folderPath}</div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            disabled={sendingUrl === it.url || !sendTargetGroupId}
                            onClick={() =>
                              void handleSendPdfToWhatsApp({
                                url: it.url,
                                title: it.title,
                                sourceLabel: it.folderPath
                                  ? `${explorerSource.title} › ${it.folderPath}`
                                  : explorerSource.title,
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-[var(--accent)]/15 border border-[var(--accent)]/35 text-[var(--accent)] text-[11px] font-bold hover:bg-[var(--accent)]/25 cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <AnimatedIconsax name="send" size={12} spinning={sendingUrl === it.url} />
                            <span>{sendingUrl === it.url ? 'Enviando...' : 'Enviar no WhatsApp'}</span>
                          </button>
                          <a
                            href={it.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)] text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <AnimatedIconsax name="link" size={12} />
                            <span>Abrir</span>
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="px-5 py-3 border-t border-[var(--border)] bg-[var(--surface-secondary)]/60 flex items-center justify-between text-xs">
                <span className="text-[var(--muted)]">
                  Página <strong className="text-[var(--foreground)]">{explorerPage}</strong> de{' '}
                  <strong className="text-[var(--foreground)]">{explorerTotalPages}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={explorerLoading || explorerPage <= 1}
                    onClick={() => void loadCatalogPage(explorerSource.id, explorerQuery, explorerPage - 1)}
                    className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--foreground)] font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    Anterior
                  </button>
                  <button
                    type="button"
                    disabled={explorerLoading || explorerPage >= explorerTotalPages}
                    onClick={() => void loadCatalogPage(explorerSource.id, explorerQuery, explorerPage + 1)}
                    className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--foreground)] font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    Próxima
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
