import { useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedSwitch } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import type { GroupConfig, ProtectionPenalty, WhatsAppGroup } from '@/types';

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
  lastIndexedAt: string | null;
  isActive: boolean;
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

interface TopicIncidentItem {
  id: string;
  memberJid: string;
  memberName: string;
  detectedTopic: string;
  targetGroupName: string;
  warningCount: number;
  strikeApplied: boolean;
  messageExcerpt: string;
  createdAt: string;
}

export function GroupStudiesPdfRedirectPanel({
  activeGroup,
  allGroups,
  draftConfig,
  onChange,
  onFeedback,
}: {
  activeGroup: WhatsAppGroup;
  allGroups: WhatsAppGroup[];
  draftConfig: GroupConfig;
  onChange: (updater: (prev: GroupConfig) => GroupConfig) => void;
  onFeedback: (fb: { type: 'ok' | 'err'; text: string }) => void;
}) {
  const studies = {
    enabled: Boolean(draftConfig.studies?.enabled),
    theme: draftConfig.studies?.theme || '',
    style: draftConfig.studies?.style || ('acolhedor_profundo' as const),
    scheduleMode: draftConfig.studies?.scheduleMode || ('manual' as const),
    postTime: draftConfig.studies?.postTime || '19:00',
    intervalHours: draftConfig.studies?.intervalHours ?? 24,
    minHumanMessagesBetween: draftConfig.studies?.minHumanMessagesBetween ?? 10,
    questionsCount: draftConfig.studies?.questionsCount ?? 3,
    analyzeMemberReplies: draftConfig.studies?.analyzeMemberReplies !== false,
    replyCooldownSeconds: draftConfig.studies?.replyCooldownSeconds ?? 30,
    maxBotRepliesPerStudy: draftConfig.studies?.maxBotRepliesPerStudy ?? 12,
    autoConcludeHours: draftConfig.studies?.autoConcludeHours ?? 8,
    rewardGold: draftConfig.studies?.rewardGold ?? 50,
    rewardXp: draftConfig.studies?.rewardXp ?? 35,
  };

  const pdfCfg = {
    enabled: draftConfig.pdfAssistant?.enabled !== false,
    autoDetectInChat: draftConfig.pdfAssistant?.autoDetectInChat !== false,
    allowWebSearch: draftConfig.pdfAssistant?.allowWebSearch !== false,
    maxFileSizeMb: draftConfig.pdfAssistant?.maxFileSizeMb ?? 25,
    cooldownSeconds: draftConfig.pdfAssistant?.cooldownSeconds ?? 25,
  };

  const redirectCfg = {
    enabled: Boolean(draftConfig.topicRedirect?.enabled),
    allowedTopicSummary: draftConfig.topicRedirect?.allowedTopicSummary || '',
    freeWarningsBeforeStrike: draftConfig.topicRedirect?.freeWarningsBeforeStrike ?? 2,
    persistenceWindowHours: draftConfig.topicRedirect?.persistenceWindowHours ?? 24,
    deleteOnFriendlyWarning: Boolean(draftConfig.topicRedirect?.deleteOnFriendlyWarning),
    strikePenaltyOnPersist: (draftConfig.topicRedirect?.strikePenaltyOnPersist || 'strike') as ProtectionPenalty,
    useAiClassifier: draftConfig.topicRedirect?.useAiClassifier !== false,
    rules: Array.isArray(draftConfig.topicRedirect?.rules) ? draftConfig.topicRedirect!.rules : [],
  };

  // Live backend states
  const [activeStudy, setActiveStudy] = useState<StudyItem | null>(null);
  const [studyHistory, setStudyHistory] = useState<StudyItem[]>([]);
  const [studyBusy, setStudyBusy] = useState(false);
  const [studyOverrideTheme, setStudyOverrideTheme] = useState('');

  const [pdfSources, setPdfSources] = useState<PdfSourceItem[]>([]);
  const [newPdfTitle, setNewPdfTitle] = useState('');
  const [newPdfUrl, setNewPdfUrl] = useState('');
  const [newPdfKind, setNewPdfKind] = useState<'direct_pdf' | 'directory_page'>('direct_pdf');
  const [newPdfScope, setNewPdfScope] = useState<'GLOBAL' | 'GROUP'>('GLOBAL');
  const [newPdfTags, setNewPdfTags] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfTestQuery, setPdfTestQuery] = useState('');
  const [pdfTestResult, setPdfTestResult] = useState<{
    preset: number;
    web: number;
    topTitle?: string;
    topItems?: Array<{ title: string; sourceLabel: string; origin: string }>;
  } | null>(null);

  const isDriveFolderInput = /drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?(?:mobile\/)?folders\/|(?:embeddedfolderview|folderview)\?)/i.test(
    newPdfUrl
  );

  const [newRuleTopic, setNewRuleTopic] = useState('');
  const [newRuleKeywords, setNewRuleKeywords] = useState('');
  const [newRuleTargetGroupId, setNewRuleTargetGroupId] = useState('');
  const [newRuleCustomHint, setNewRuleCustomHint] = useState('');
  const [incidents, setIncidents] = useState<TopicIncidentItem[]>([]);

  const loadEngagementData = async () => {
    try {
      const [stRes, pdfRes, incRes] = await Promise.all([
        apiFetch<{ active: StudyItem | null; history: StudyItem[] }>(`/api/engagement/studies/${activeGroup.id}`).catch(() => ({
          active: null,
          history: [],
        })),
        apiFetch<{ sources: PdfSourceItem[] }>('/api/engagement/pdf-sources').catch(() => ({ sources: [] })),
        apiFetch<{ incidents: TopicIncidentItem[] }>(`/api/engagement/topic-redirects/${activeGroup.id}`).catch(() => ({
          incidents: [],
        })),
      ]);
      setActiveStudy(stRes.active || null);
      setStudyHistory(stRes.history || []);
      setPdfSources(pdfRes.sources || []);
      setIncidents(incRes.incidents || []);
    } catch {}
  };

  useEffect(() => {
    loadEngagementData();
  }, [activeGroup.id]);

  const handlePublishStudyNow = async () => {
    setStudyBusy(true);
    try {
      const res = await apiFetch<{ title: string }>(`/api/engagement/studies/${activeGroup.id}/publish`, {
        method: 'POST',
        body: JSON.stringify({ overrideTheme: studyOverrideTheme.trim() || undefined }),
      });
      setStudyOverrideTheme('');
      onFeedback({ type: 'ok', text: `Estudo "${res.title}" publicado no grupo com perguntas para debate!` });
      await loadEngagementData();
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao publicar estudo no WhatsApp.' });
    } finally {
      setStudyBusy(false);
    }
  };

  const handleConcludeStudy = async () => {
    setStudyBusy(true);
    try {
      await apiFetch(`/api/engagement/studies/${activeGroup.id}/conclude`, { method: 'POST' });
      onFeedback({ type: 'ok', text: 'Estudo encerrado e síntese final publicada no grupo!' });
      await loadEngagementData();
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao encerrar estudo ativo.' });
    } finally {
      setStudyBusy(false);
    }
  };

  const handleAddPdfSource = async () => {
    if (!newPdfTitle.trim() || !newPdfUrl.trim()) {
      onFeedback({ type: 'err', text: 'Informe o título e a URL do PDF ou acervo.' });
      return;
    }
    setPdfBusy(true);
    try {
      const tags = newPdfTags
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
          scopeType: newPdfScope,
          scopeId: newPdfScope === 'GROUP' ? activeGroup.groupJid : null,
          title: newPdfTitle.trim(),
          url: newPdfUrl.trim(),
          sourceKind: isDriveFolderInput ? 'directory_page' : newPdfKind,
          tags,
        }),
      });
      setNewPdfTitle('');
      setNewPdfUrl('');
      setNewPdfTags('');
      const effectiveKind = res.sourceKind || (isDriveFolderInput ? 'directory_page' : newPdfKind);
      const folderDetail =
        res.scannedFoldersCount && res.scannedFoldersCount > 0
          ? ` em ${res.scannedFoldersCount} pasta(s)${
              res.pendingFoldersCount ? ` (+${res.pendingFoldersCount} subpastas prontas sob demanda)` : ''
            }`
          : '';
      onFeedback({
        type: 'ok',
        text:
          effectiveKind === 'directory_page'
            ? `Acervo cadastrado! ${res.indexedCount || 0} PDF(s) indexados${folderDetail}.`
            : 'Link pré-gravado de PDF adicionado ao acervo!',
      });
      await loadEngagementData();
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao cadastrar link de PDF.' });
    } finally {
      setPdfBusy(false);
    }
  };

  const handleDeletePdfSource = async (id: string) => {
    setPdfBusy(true);
    try {
      await apiFetch(`/api/engagement/pdf-sources/${id}`, { method: 'DELETE' });
      await loadEngagementData();
      onFeedback({ type: 'ok', text: 'Link de PDF removido.' });
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao remover link de PDF.' });
    } finally {
      setPdfBusy(false);
    }
  };

  const handleReindexPdfSource = async (id: string) => {
    setPdfBusy(true);
    try {
      const res = await apiFetch<{
        indexedCount?: number;
        scannedFoldersCount?: number;
        pendingFoldersCount?: number;
      }>(`/api/engagement/pdf-sources/${id}/reindex`, {
        method: 'POST',
      });
      await loadEngagementData();
      const folderDetail =
        res.scannedFoldersCount && res.scannedFoldersCount > 0
          ? ` em ${res.scannedFoldersCount} pasta(s)${
              res.pendingFoldersCount ? ` (+${res.pendingFoldersCount} sob demanda)` : ''
            }`
          : '';
      onFeedback({
        type: 'ok',
        text: `Acervo reindexado! ${res.indexedCount || 0} PDF(s) prontos para busca${folderDetail}.`,
      });
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao reindexar acervo de PDF.' });
    } finally {
      setPdfBusy(false);
    }
  };

  const handleClearMemberIncidents = async (memberJid: string, memberName: string) => {
    try {
      await apiFetch(
        `/api/engagement/topic-redirects/${activeGroup.id}/${encodeURIComponent(memberJid)}`,
        { method: 'DELETE' }
      );
      await loadEngagementData();
      onFeedback({ type: 'ok', text: `Histórico de avisos de ${memberName} zerado.` });
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao limpar histórico de redirecionamento.' });
    }
  };

  const handleTestPdfSearch = async () => {
    if (!pdfTestQuery.trim()) return;
    setPdfBusy(true);
    setPdfTestResult(null);
    try {
      const res = await apiFetch<{ presetMatches: any[]; webMatches: any[] }>('/api/engagement/pdf-sources/test-search', {
        method: 'POST',
        body: JSON.stringify({
          groupId: activeGroup.id,
          query: pdfTestQuery.trim(),
          allowWebSearch: pdfCfg.allowWebSearch,
        }),
      });
      const combined = [...(res.presetMatches || []), ...(res.webMatches || [])];
      const top = combined[0];
      setPdfTestResult({
        preset: res.presetMatches?.length || 0,
        web: res.webMatches?.length || 0,
        topTitle: top?.title,
        topItems: combined.slice(0, 3).map((item) => ({
          title: String(item.title || ''),
          sourceLabel: String(item.sourceLabel || ''),
          origin: String(item.origin || 'preset'),
        })),
      });
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Falha ao testar busca de PDF.' });
    } finally {
      setPdfBusy(false);
    }
  };

  const handleAddRedirectRule = () => {
    const kwList = newRuleKeywords
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const targetGroup = allGroups.find((g) => g.id === newRuleTargetGroupId);
    if (!newRuleTopic.trim() || kwList.length === 0 || !targetGroup) {
      onFeedback({ type: 'err', text: 'Preencha o assunto, ao menos 1 palavra-chave e escolha o grupo destino.' });
      return;
    }
    const nextRule = {
      id: `rule_${Date.now()}`,
      topicLabel: newRuleTopic.trim(),
      keywords: kwList,
      targetGroupId: targetGroup.id,
      targetGroupJid: targetGroup.groupJid,
      targetGroupName: targetGroup.name,
      targetInviteUrl: targetGroup.inviteUrl || null,
      customHint: newRuleCustomHint.trim() || undefined,
    };
    onChange((p) => ({
      ...p,
      topicRedirect: {
        ...redirectCfg,
        enabled: true,
        rules: [...redirectCfg.rules, nextRule],
      },
    }));
    setNewRuleTopic('');
    setNewRuleKeywords('');
    setNewRuleTargetGroupId('');
    setNewRuleCustomHint('');
    onFeedback({ type: 'ok', text: 'Regra de direcionamento adicionada (clique em Salvar Configurações para aplicar).' });
  };

  const siblingGroups = allGroups.filter((g) => g.id !== activeGroup.id);

  return (
    <div className="space-y-5">
      {/* 1. ESTUDOS INTERATIVOS & DEBATES GUIADOS */}
      <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
              <AnimatedIconsax name="book" size={16} className="text-emerald-400" />
              <span>Estudos Interativos &amp; Debates Guiados (!estudo)</span>
            </h4>
            <p className="text-xs text-[var(--muted)]">
              O bot cria estudos do tema do grupo/comunidade, lança perguntas provocativas, analisa as respostas dos membros e entrega síntese final.
            </p>
          </div>
          <AnimatedSwitch
            checked={studies.enabled}
            onCheckedChange={(v) => onChange((p) => ({ ...p, studies: { ...studies, enabled: v } }))}
            label="Ativar Estudos"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">
              Tema do Grupo / Comunidade (vazio = detecta automático pelo nome e descrição)
            </label>
            <input
              type="text"
              value={studies.theme}
              onChange={(e) => onChange((p) => ({ ...p, studies: { ...studies, theme: e.target.value } }))}
              placeholder="Ex: Bruxaria Hoodoo, História das Tradições, Marketing..."
              className="nwa-input text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">Estilo do Estudo</label>
            <select
              value={studies.style}
              onChange={(e) => onChange((p) => ({ ...p, studies: { ...studies, style: e.target.value as any } }))}
              className="nwa-input text-xs"
            >
              <option value="acolhedor_profundo">Acolhedor &amp; Profundo</option>
              <option value="academico_pratico">Didático &amp; Prático</option>
              <option value="debate_provocativo">Debate Provocativo (2 pontos de vista)</option>
              <option value="quiz_interativo">Estudo + Quiz Interativo</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Agendamento</label>
            <select
              value={studies.scheduleMode}
              onChange={(e) => onChange((p) => ({ ...p, studies: { ...studies, scheduleMode: e.target.value as any } }))}
              className="nwa-input text-xs"
            >
              <option value="manual">Manual (!estudo novo)</option>
              <option value="daily">Diário (horário fixo)</option>
              <option value="weekdays">Seg–Sex (horário fixo)</option>
              <option value="interval_hours">A cada X horas</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Horário / Intervalo (h)</label>
            {studies.scheduleMode === 'interval_hours' ? (
              <input
                type="number"
                min={2}
                max={168}
                value={studies.intervalHours}
                onChange={(e) =>
                  onChange((p) => ({ ...p, studies: { ...studies, intervalHours: Math.max(2, Number(e.target.value) || 24) } }))
                }
                className="nwa-input text-xs"
              />
            ) : (
              <input
                type="time"
                value={studies.postTime}
                onChange={(e) => onChange((p) => ({ ...p, studies: { ...studies, postTime: e.target.value || '19:00' } }))}
                className="nwa-input text-xs"
              />
            )}
          </div>
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Perguntas (1–3)</label>
            <input
              type="number"
              min={1}
              max={3}
              value={studies.questionsCount}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  studies: { ...studies, questionsCount: Math.max(1, Math.min(3, Number(e.target.value) || 3)) },
                }))
              }
              className="nwa-input text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Bônus Gold / XP</label>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="number"
                min={0}
                max={5000}
                title="Gold por participação"
                value={studies.rewardGold}
                onChange={(e) =>
                  onChange((p) => ({ ...p, studies: { ...studies, rewardGold: Math.max(0, Number(e.target.value) || 0) } }))
                }
                className="nwa-input text-xs"
              />
              <input
                type="number"
                min={0}
                max={5000}
                title="XP por participação"
                value={studies.rewardXp}
                onChange={(e) =>
                  onChange((p) => ({ ...p, studies: { ...studies, rewardXp: Math.max(0, Number(e.target.value) || 0) } }))
                }
                className="nwa-input text-xs"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Encerrar &amp; Sintetizar após (h)</label>
            <input
              type="number"
              min={1}
              max={72}
              value={studies.autoConcludeHours}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  studies: { ...studies, autoConcludeHours: Math.max(1, Math.min(72, Number(e.target.value) || 8)) },
                }))
              }
              className="nwa-input text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Mín. Msgs Humanas (auto)</label>
            <input
              type="number"
              min={0}
              max={500}
              value={studies.minHumanMessagesBetween}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  studies: { ...studies, minHumanMessagesBetween: Math.max(0, Number(e.target.value) || 0) },
                }))
              }
              className="nwa-input text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Máx. Respostas Bot/Estudo</label>
            <input
              type="number"
              min={1}
              max={40}
              value={studies.maxBotRepliesPerStudy}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  studies: { ...studies, maxBotRepliesPerStudy: Math.max(1, Math.min(40, Number(e.target.value) || 12)) },
                }))
              }
              className="nwa-input text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={studies.analyzeMemberReplies}
              onChange={(e) => onChange((p) => ({ ...p, studies: { ...studies, analyzeMemberReplies: e.target.checked } }))}
            />
            <span>Analisar e responder automaticamente as contribuições dos membros</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border)]">
          <input
            type="text"
            value={studyOverrideTheme}
            onChange={(e) => setStudyOverrideTheme(e.target.value)}
            placeholder="Tema pontual opcional para publicar agora..."
            className="nwa-input text-xs flex-1 min-w-[200px]"
          />
          <RippleButton type="button" disabled={studyBusy} onClick={handlePublishStudyNow} className="text-xs">
            <AnimatedIconsax name="magic" size={14} />
            <span>{studyBusy ? 'Gerando...' : 'Publicar Estudo Agora'}</span>
          </RippleButton>
          {activeStudy && (
            <RippleButton type="button" variant="secondary" disabled={studyBusy} onClick={handleConcludeStudy} className="text-xs">
              <span>Encerrar &amp; Sintetizar Ativo</span>
            </RippleButton>
          )}
        </div>

        {activeStudy && (
          <div className="p-3 rounded-xl bg-[var(--surface)] border border-emerald-500/30 text-xs space-y-1">
            <div className="font-bold text-emerald-400 flex items-center gap-1.5">
              <AnimatedIconsax name="tickCircle" size={14} className="text-emerald-400" />
              <span>
                Estudo Ativo: {activeStudy.title} ({activeStudy.participants.length} participação(ões))
              </span>
            </div>
            <div className="text-[var(--muted)]">{activeStudy.questions.join(' • ')}</div>
          </div>
        )}
        {studyHistory.length > 0 && !activeStudy && (
          <div className="text-[11px] text-[var(--muted)]">
            Último estudo publicado: <strong>{studyHistory[0].title}</strong> ({studyHistory.length} no histórico anti-repetição).
          </div>
        )}
      </div>

      {/* 2. BUSCADOR AUTOMÁTICO DE PDFs (ACERVO PRÉ-GRAVADO + INTERNET) */}
      <div className="rounded-2xl border border-sky-500/30 bg-sky-500/5 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
              <AnimatedIconsax name="document" size={16} className="text-sky-400" />
              <span>Buscador Automático de PDFs (!pdf e detecção natural no chat)</span>
            </h4>
            <p className="text-xs text-[var(--muted)]">
              Busca primeiro nos seus links pré-gravados (PDFs diretos, pastas/bibliotecas do Google Drive com subpastas e atalhos ou páginas de acervo). Se não achar, pesquisa na internet, baixa e envia o arquivo PDF!
            </p>
          </div>
          <AnimatedSwitch
            checked={pdfCfg.enabled}
            onCheckedChange={(v) => onChange((p) => ({ ...p, pdfAssistant: { ...pdfCfg, enabled: v } }))}
            label="Ativar Buscador PDF"
          />
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={pdfCfg.autoDetectInChat}
              onChange={(e) => onChange((p) => ({ ...p, pdfAssistant: { ...pdfCfg, autoDetectInChat: e.target.checked } }))}
            />
            <span>Responder automaticamente quando perguntarem &ldquo;alguém tem o PDF de...?&rdquo;</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={pdfCfg.allowWebSearch}
              onChange={(e) => onChange((p) => ({ ...p, pdfAssistant: { ...pdfCfg, allowWebSearch: e.target.checked } }))}
            />
            <span>Buscar na internet inteira se não achar nos links pré-gravados</span>
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span className="text-[var(--muted)]">Tam. máx (MB):</span>
            <input
              type="number"
              min={2}
              max={50}
              value={pdfCfg.maxFileSizeMb}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  pdfAssistant: { ...pdfCfg, maxFileSizeMb: Math.max(2, Math.min(50, Number(e.target.value) || 25)) },
                }))
              }
              className="nwa-input text-xs w-16"
            />
          </label>
        </div>

        {/* Adicionar Novo Link Pré-Gravado */}
        <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-2.5">
          <div className="text-xs font-bold text-[var(--foreground)]">Adicionar Link Pré-Gravado ao Acervo de PDFs</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <input
              type="text"
              value={newPdfTitle}
              onChange={(e) => setNewPdfTitle(e.target.value)}
              placeholder="Título do PDF ou nome do acervo (ex: Manual de Ervas)"
              className="nwa-input text-xs"
            />
            <input
              type="text"
              value={newPdfUrl}
              onChange={(e) => {
                const val = e.target.value;
                setNewPdfUrl(val);
                if (
                  /drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?(?:mobile\/)?folders\/|(?:embeddedfolderview|folderview)\?)/i.test(
                    val
                  )
                ) {
                  setNewPdfKind('directory_page');
                }
              }}
              placeholder="https://... (PDF direto, Pasta/Biblioteca Google Drive com atalhos ou página)"
              className="nwa-input text-xs"
            />
          </div>
          {isDriveFolderInput && (
            <div className="flex items-center gap-1.5 text-[11px] text-sky-300 bg-sky-500/10 border border-sky-500/25 rounded-lg px-2.5 py-1.5">
              <AnimatedIconsax name="folderOpen" size={14} className="text-sky-400" />
              <span>
                Pasta/Biblioteca do Google Drive detectada! Subpastas e atalhos para outras pastas serão indexados recursivamente (e subpastas extras são exploradas sob demanda nas buscas).
              </span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              value={newPdfKind}
              onChange={(e) => setNewPdfKind(e.target.value as any)}
              className="nwa-input text-xs"
            >
              <option value="direct_pdf">Arquivo PDF Direto / Link Único do Drive</option>
              <option value="directory_page">Pasta Google Drive (subpastas e atalhos) / Biblioteca</option>
            </select>
            <select
              value={newPdfScope}
              onChange={(e) => setNewPdfScope(e.target.value as any)}
              className="nwa-input text-xs"
            >
              <option value="GLOBAL">Global (todos os grupos)</option>
              <option value="GROUP">Exclusivo deste grupo</option>
            </select>
            <input
              type="text"
              value={newPdfTags}
              onChange={(e) => setNewPdfTags(e.target.value)}
              placeholder="Palavras-chave separadas por vírgula"
              className="nwa-input text-xs"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <RippleButton type="button" disabled={pdfBusy} onClick={handleAddPdfSource} className="text-xs">
              <AnimatedIconsax name="add" size={14} />
              <span>Salvar no Acervo</span>
            </RippleButton>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={pdfTestQuery}
                onChange={(e) => setPdfTestQuery(e.target.value)}
                placeholder="Testar busca de PDF..."
                className="nwa-input text-xs w-44"
              />
              <RippleButton type="button" variant="secondary" disabled={pdfBusy} onClick={handleTestPdfSearch} className="text-xs">
                <span>Testar</span>
              </RippleButton>
            </div>
          </div>
          {pdfTestResult && (
            <div className="space-y-1 text-[11px] text-emerald-300 bg-emerald-500/8 border border-emerald-500/25 rounded-lg p-2.5">
              <div>
                Resultado do teste: <strong>{pdfTestResult.preset}</strong> no acervo · <strong>{pdfTestResult.web}</strong> na internet
              </div>
              {pdfTestResult.topItems && pdfTestResult.topItems.length > 0 && (
                <div className="space-y-0.5 text-[10px] text-[var(--foreground)]">
                  {pdfTestResult.topItems.map((it, idx) => (
                    <div key={idx} className="truncate">
                      • <strong>{it.title}</strong> <span className="text-[var(--muted)]">({it.sourceLabel})</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Lista de Links Pré-Gravados */}
        {pdfSources.length > 0 && (
          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
            {pdfSources.map((src) => (
              <div
                key={src.id}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-[var(--foreground)] flex items-center gap-1.5 truncate">
                    <AnimatedIconsax
                      name={src.sourceKind === 'directory_page' ? 'folderOpen' : 'document'}
                      size={14}
                      className="text-sky-400 shrink-0"
                    />
                    <span className="truncate">{src.title}</span>
                    <span className="text-[10px] font-normal text-sky-400 shrink-0">
                      ({src.scopeType === 'GLOBAL' ? 'Global' : 'Grupo'} ·{' '}
                      {src.sourceKind === 'directory_page'
                        ? `${src.indexedCount} PDFs${
                            src.scannedFoldersCount ? ` · ${src.scannedFoldersCount} pastas` : ''
                          }${src.pendingFoldersCount ? ` (+${src.pendingFoldersCount} sob demanda)` : ''}`
                        : 'PDF direto'}
                      )
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-[var(--muted)] truncate">{src.url}</div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {src.sourceKind === 'directory_page' && (
                    <button
                      type="button"
                      disabled={pdfBusy}
                      onClick={() => handleReindexPdfSource(src.id)}
                      className="px-2 py-1 rounded-lg bg-sky-500/15 text-sky-300 text-[11px] font-bold cursor-pointer"
                    >
                      Reindexar
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={pdfBusy}
                    onClick={() => handleDeletePdfSource(src.id)}
                    className="px-2 py-1 rounded-lg bg-rose-500/15 text-rose-400 text-[11px] font-bold cursor-pointer"
                  >
                    Remover
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. GUARDIÃO DE TÓPICO & DIRECIONAMENTO EDUCADO */}
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
              <AnimatedIconsax name="compass" size={16} className="text-amber-400" />
              <span>Guardião de Tópico &amp; Direcionamento Educado (Sem Strike na 1ª Vez)</span>
            </h4>
            <p className="text-xs text-[var(--muted)]">
              Se alguém postar assunto de outro grupo aqui, o bot conversa educadamente e manda o link do local certo sem dar strike. Só aplica strike se persistir!
            </p>
          </div>
          <AnimatedSwitch
            checked={redirectCfg.enabled}
            onCheckedChange={(v) => onChange((p) => ({ ...p, topicRedirect: { ...redirectCfg, enabled: v } }))}
            label="Ativar Guardião"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">
              Qual é o assunto permitido neste grupo?
            </label>
            <input
              type="text"
              value={redirectCfg.allowedTopicSummary}
              onChange={(e) =>
                onChange((p) => ({ ...p, topicRedirect: { ...redirectCfg, allowedTopicSummary: e.target.value } }))
              }
              placeholder="Ex: Apenas estudos teóricos, debates históricos e dúvidas conceituais"
              className="nwa-input text-xs"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] text-[var(--muted)] mb-1">Avisos s/ Strike</label>
              <input
                type="number"
                min={1}
                max={10}
                value={redirectCfg.freeWarningsBeforeStrike}
                onChange={(e) =>
                  onChange((p) => ({
                    ...p,
                    topicRedirect: {
                      ...redirectCfg,
                      freeWarningsBeforeStrike: Math.max(1, Math.min(10, Number(e.target.value) || 2)),
                    },
                  }))
                }
                className="nwa-input text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--muted)] mb-1">Janela (horas)</label>
              <input
                type="number"
                min={1}
                max={168}
                value={redirectCfg.persistenceWindowHours}
                onChange={(e) =>
                  onChange((p) => ({
                    ...p,
                    topicRedirect: {
                      ...redirectCfg,
                      persistenceWindowHours: Math.max(1, Math.min(168, Number(e.target.value) || 24)),
                    },
                  }))
                }
                className="nwa-input text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--muted)] mb-1">Se Persistir</label>
              <select
                value={redirectCfg.strikePenaltyOnPersist}
                onChange={(e) =>
                  onChange((p) => ({
                    ...p,
                    topicRedirect: { ...redirectCfg, strikePenaltyOnPersist: e.target.value as ProtectionPenalty },
                  }))
                }
                className="nwa-input text-xs"
              >
                <option value="strike">Aplicar Strike</option>
                <option value="mute">Mutar Membro</option>
                <option value="delete_warn">Apagar + Aviso</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={redirectCfg.deleteOnFriendlyWarning}
              onChange={(e) =>
                onChange((p) => ({ ...p, topicRedirect: { ...redirectCfg, deleteOnFriendlyWarning: e.target.checked } }))
              }
            />
            <span>Apagar a mensagem já na orientação amigável (mantendo 0 strikes)</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={redirectCfg.useAiClassifier}
              onChange={(e) =>
                onChange((p) => ({ ...p, topicRedirect: { ...redirectCfg, useAiClassifier: e.target.checked } }))
              }
            />
            <span>Usar IA para detectar postagens fora do tema entre grupos da comunidade</span>
          </label>
        </div>

        {/* Nova Regra de Direcionamento */}
        <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-2">
          <div className="text-xs font-bold text-[var(--foreground)]">Regras Rápidas de Redirecionamento (0 Tokens)</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <input
              type="text"
              value={newRuleTopic}
              onChange={(e) => setNewRuleTopic(e.target.value)}
              placeholder="Assunto (ex: Vendas e Divulgação)"
              className="nwa-input text-xs"
            />
            <input
              type="text"
              value={newRuleKeywords}
              onChange={(e) => setNewRuleKeywords(e.target.value)}
              placeholder="Palavras-chave (ex: vendo, promoção, cupom, divulgo)"
              className="nwa-input text-xs"
            />
            <select
              value={newRuleTargetGroupId}
              onChange={(e) => setNewRuleTargetGroupId(e.target.value)}
              className="nwa-input text-xs"
            >
              <option value="">Selecione o grupo correto de destino...</option>
              {siblingGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newRuleCustomHint}
              onChange={(e) => setNewRuleCustomHint(e.target.value)}
              placeholder="Dica amigável opcional (ex: lá você pode divulgar todo dia)"
              className="nwa-input text-xs"
            />
          </div>
          <RippleButton type="button" variant="secondary" onClick={handleAddRedirectRule} className="text-xs">
            <AnimatedIconsax name="add" size={14} />
            <span>Adicionar Regra de Direcionamento</span>
          </RippleButton>

          {redirectCfg.rules.length > 0 && (
            <div className="space-y-1.5 pt-2">
              {redirectCfg.rules.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] text-xs"
                >
                  <div className="min-w-0">
                    <strong>{r.topicLabel}</strong> → <span className="text-amber-300">{r.targetGroupName}</span>
                    <div className="text-[11px] text-[var(--muted)] truncate">Gatilhos: {r.keywords.join(', ')}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onChange((p) => ({
                        ...p,
                        topicRedirect: {
                          ...redirectCfg,
                          rules: redirectCfg.rules.filter((x) => x.id !== r.id),
                        },
                      }))
                    }
                    className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-400 text-[11px] font-bold cursor-pointer"
                  >
                    Excluir
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {incidents.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-[var(--border)]">
            <div className="text-[11px] text-[var(--muted)]">
              Últimas orientações registradas neste grupo: <strong>{incidents.length}</strong> (
              {incidents.filter((i) => i.strikeApplied).length} escalaram para strike).
            </div>
            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
              {incidents.slice(0, 10).map((inc) => (
                <div
                  key={inc.id}
                  className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px]"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-[var(--foreground)]">{inc.memberName}</span>{' '}
                    <span
                      className={`px-1.5 py-0.5 rounded font-semibold text-[10px] ${
                        inc.strikeApplied ? 'bg-rose-500/15 text-rose-300' : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {inc.strikeApplied ? `Strike (${inc.warningCount}ª)` : `Orientação ${inc.warningCount}`}
                    </span>{' '}
                    <span className="text-[var(--muted)]">→ {inc.targetGroupName}</span>
                    {inc.messageExcerpt && (
                      <div className="text-[10px] text-[var(--muted)] truncate">&ldquo;{inc.messageExcerpt}&rdquo;</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleClearMemberIncidents(inc.memberJid, inc.memberName)}
                    className="px-2 py-0.5 rounded bg-[var(--surface-secondary)] text-[var(--muted)] hover:text-[var(--foreground)] text-[10px] font-semibold shrink-0 cursor-pointer"
                  >
                    Zerar
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
