import { useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedSheet, AnimatedSwitch } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax, type IconsaxName } from '@/components/icons/AnimatedIconsax';
import { NIGHT_TIMEZONE_OPTIONS } from '@/constants/timezones';
import type {
  AdvisorTone,
  AiConfigRecommendation,
  Community,
  ConfigSnapshotSummary,
  WhatsAppGroup,
} from '@/types';

export type AiAdvisorTarget =
  | { type: 'group'; group: WhatsAppGroup }
  | { type: 'community'; community: Community };

const TONE_OPTIONS: Array<{
  id: AdvisorTone;
  label: string;
  tagline: string;
  icon: IconsaxName;
}> = [
  {
    id: 'animador',
    label: 'Animador',
    tagline: 'Energia alta, boas-vindas vibrantes e engajamento social',
    icon: 'flash',
  },
  {
    id: 'criativo',
    label: 'Criativo',
    tagline: 'Persona original, respostas marcantes e dinâmicas leves',
    icon: 'magic',
  },
  {
    id: 'serio',
    label: 'Sério / Executivo',
    tagline: 'Postura objetiva, anti-spam rígido e foco em normas',
    icon: 'shieldTick',
  },
  {
    id: 'brincalhao',
    label: 'Brincalhão',
    tagline: 'Humor leve, jogos de chat, figurinhas e clima descontraído',
    icon: 'game',
  },
  {
    id: 'acolhedor',
    label: 'Acolhedor',
    tagline: 'Recepção empática, triagem gentil e mediação equilibrada',
    icon: 'heart',
  },
  {
    id: 'vendas',
    label: 'Vendas & Ofertas',
    tagline: 'Atendimento ágil, anticoncorrência e histórico na entrada',
    icon: 'shop',
  },
  {
    id: 'educativo',
    label: 'Educativo',
    tagline: 'Respostas didáticas, debates organizados e foco no tema',
    icon: 'note',
  },
];

interface SectionSelection {
  aiPersona: boolean;
  presentation: boolean;
  security: boolean;
  nightMode: boolean;
  socialModules: boolean;
  templates: boolean;
}

const DEFAULT_SECTIONS: SectionSelection = {
  aiPersona: true,
  presentation: true,
  security: true,
  nightMode: true,
  socialModules: true,
  templates: true,
};

function buildFilteredPatch(
  rec: AiConfigRecommendation,
  sections: SectionSelection,
  editedPersona: string,
  editedWelcome: string,
  editedTimezone: string
): Record<string, any> {
  const p = rec.configPatch;
  const patch: Record<string, any> = {
    botEnabled: p.botEnabled,
    commandsEnabled: p.commandsEnabled,
    deleteCommandMessages: p.deleteCommandMessages,
  };

  if (sections.aiPersona) {
    patch.aiEnabled = p.aiEnabled;
    patch.aiTriggerMode = p.aiTriggerMode;
    patch.aiKeywords = p.aiKeywords;
    patch.aiCooldownSeconds = p.aiCooldownSeconds;
    patch.aiCustomGroupPersona = editedPersona.trim() || p.aiCustomGroupPersona;
  }

  if (sections.presentation) {
    patch.welcomeBannerEnabled = p.welcomeBannerEnabled;
    patch.presentationEnabled = p.presentationEnabled;
    patch.presentationMinutes = p.presentationMinutes;
    patch.presentationActionOnExpire = p.presentationActionOnExpire;
    patch.pvWarningEnabled = p.pvWarningEnabled;
    patch.pvWarningMinutesBefore = p.pvWarningMinutesBefore;
    patch.midwayReminderEnabled = p.midwayReminderEnabled;
    patch.exemptVeteransFromCommunity = p.exemptVeteransFromCommunity;
    patch.requireIntroFields = p.requireIntroFields;
    patch.welcomeRequiredFields = p.welcomeRequiredFields;
    patch.introCriteriaPrompt = p.introCriteriaPrompt;
    patch.autoApproveJoinRequests = p.autoApproveJoinRequests;
    patch.autoSendHistoryOnJoin = false;
  }

  if (sections.security) {
    patch.antiLinkMode = p.antiLinkMode;
    patch.antiLinkPenalty = p.antiLinkPenalty;
    patch.antiFloodEnabled = p.antiFloodEnabled;
    patch.antiFloodMaxMessages = p.antiFloodMaxMessages;
    patch.antiFloodWindowSeconds = p.antiFloodWindowSeconds;
    patch.antiToxicEnabled = p.antiToxicEnabled;
    patch.strikesEnabled = p.strikesEnabled;
    patch.maxStrikesBeforeKick = p.maxStrikesBeforeKick;
    patch.antiRaidEnabled = p.antiRaidEnabled;
    patch.enforceGlobalBlacklist = p.enforceGlobalBlacklist;
  }

  if (sections.nightMode) {
    patch.nightModeEnabled = p.nightModeEnabled;
    patch.nightCloseTime = p.nightCloseTime;
    patch.nightOpenTime = p.nightOpenTime;
    patch.nightTimezone = editedTimezone || p.nightTimezone || 'America/Sao_Paulo';
  }

  if (sections.socialModules) {
    patch.x9 = p.x9;
    patch.greeting = p.greeting;
    patch.autoSticker = p.autoSticker;
    patch.leveling = p.leveling;
    patch.economy = p.economy;
    patch.fun = p.fun;
  }

  if (sections.templates) {
    patch.templates = {
      ...p.templates,
      welcomeNew: editedWelcome.trim() || p.templates.welcomeNew,
    };
  }

  return patch;
}

export function AiConfigAdvisorModal({
  open,
  target,
  onClose,
  onApplied,
}: {
  open: boolean;
  target: AiAdvisorTarget | null;
  onClose: () => void;
  onApplied: (message?: string) => Promise<void> | void;
}) {
  const [tone, setTone] = useState<AdvisorTone>('acolhedor');
  const [customInstructions, setCustomInstructions] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recommendation, setRecommendation] = useState<AiConfigRecommendation | null>(null);
  const [sections, setSections] = useState<SectionSelection>(DEFAULT_SECTIONS);
  const [onlyAdminGroups, setOnlyAdminGroups] = useState(true);
  const [applyCommDescription, setApplyCommDescription] = useState(true);
  const [editedPersona, setEditedPersona] = useState('');
  const [editedWelcome, setEditedWelcome] = useState('');
  const [editedTimezone, setEditedTimezone] = useState('America/Sao_Paulo');
  const [snapshots, setSnapshots] = useState<ConfigSnapshotSummary[]>([]);
  const [loadingSnapshots, setLoadingSnapshots] = useState(false);
  const [confirmRollbackId, setConfirmRollbackId] = useState<string | null>(null);
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [showDiffs, setShowDiffs] = useState(true);

  const targetName =
    target?.type === 'group' ? target.group.name : target?.type === 'community' ? target.community.name : '';
  const targetId =
    target?.type === 'group' ? target.group.id : target?.type === 'community' ? target.community.id : '';

  const loadSnapshots = async () => {
    if (!target || !targetId) return;
    setLoadingSnapshots(true);
    try {
      const res = await apiFetch<{ snapshots: ConfigSnapshotSummary[] }>(
        `/api/ai/config-snapshots?targetType=${target.type}&targetId=${encodeURIComponent(targetId)}`
      );
      setSnapshots(res.snapshots || []);
    } catch {
      setSnapshots([]);
    } finally {
      setLoadingSnapshots(false);
    }
  };

  useEffect(() => {
    if (!open || !target) return;
    setRecommendation(null);
    setErrorMsg(null);
    setStatusNote(null);
    setConfirmRollbackId(null);
    setSections(DEFAULT_SECTIONS);
    setOnlyAdminGroups(true);
    setApplyCommDescription(true);
    setEditedPersona('');
    setEditedWelcome('');
    setEditedTimezone('America/Sao_Paulo');
    void loadSnapshots();
  }, [open, target?.type, targetId]);

  const handleAnalyze = async () => {
    if (!target) return;
    setAnalyzing(true);
    setErrorMsg(null);
    setStatusNote(null);
    try {
      const res = await apiFetch<{ recommendation: AiConfigRecommendation }>('/api/ai/recommend-config', {
        method: 'POST',
        body: JSON.stringify({
          targetType: target.type,
          targetId,
          tone,
          customInstructions: customInstructions.trim() || undefined,
        }),
      });
      setRecommendation(res.recommendation);
      setEditedPersona(res.recommendation.configPatch.aiCustomGroupPersona || '');
      setEditedWelcome(res.recommendation.configPatch.templates.welcomeNew || '');
      setEditedTimezone(res.recommendation.configPatch.nightTimezone || 'America/Sao_Paulo');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao analisar com Inteligência Artificial.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleApply = async () => {
    if (!target || !recommendation) return;
    const anySelected = Object.values(sections).some(Boolean);
    if (!anySelected) {
      setErrorMsg('Selecione pelo menos um bloco de configuração para aplicar.');
      return;
    }
    setApplying(true);
    setErrorMsg(null);
    try {
      const patch = buildFilteredPatch(recommendation, sections, editedPersona, editedWelcome, editedTimezone);
      const res = await apiFetch<{ updatedCount: number; targetName: string; snapshotId?: string }>(
        '/api/ai/apply-recommended-config',
        {
          method: 'POST',
          body: JSON.stringify({
            targetType: target.type,
            targetId,
            toneLabel: recommendation.toneLabel,
            configPatch: patch,
            onlyAdminGroups,
            communityDescription:
              target.type === 'community' && applyCommDescription
                ? recommendation.communitySummarySuggestion || undefined
                : undefined,
          }),
        }
      );
      const msg =
        target.type === 'community'
          ? `Configuração IA (${recommendation.toneLabel}) aplicada a ${res.updatedCount} grupo(s) da comunidade "${res.targetName}" com snapshot salvo para rollback.`
          : `Configuração IA (${recommendation.toneLabel}) aplicada ao grupo "${res.targetName}" com snapshot salvo para rollback.`;
      await onApplied(msg);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao aplicar configuração recomendada.');
    } finally {
      setApplying(false);
    }
  };

  const handleRollback = async (snapshotId: string) => {
    setRollingBackId(snapshotId);
    setErrorMsg(null);
    setStatusNote(null);
    try {
      const res = await apiFetch<{ restoredCount: number; targetName: string }>(
        `/api/ai/config-snapshots/${encodeURIComponent(snapshotId)}/rollback`,
        { method: 'POST' }
      );
      setConfirmRollbackId(null);
      await loadSnapshots();
      const msg = `Rollback concluído para "${res.targetName}" (${res.restoredCount} grupo(s) restaurado(s) para o estado anterior).`;
      setStatusNote(msg);
      await onApplied(msg);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao executar rollback do snapshot.');
    } finally {
      setRollingBackId(null);
    }
  };

  if (!target) return null;

  return (
    <AnimatedSheet
      open={open}
      onClose={() => !analyzing && !applying && onClose()}
      title={`Consultor IA — ${targetName}`}
      subtitle={
        target.type === 'community'
          ? `Analisa a comunidade (${target.community.groupsCount} grupo(s)) e gera configuração sob medida por tom.`
          : `Analisa nome, regras e histórico deste grupo (${target.group.participantsCount} membros) e sugere ajustes completos.`
      }
      icon="magic"
      size="2xl"
      footer={
        <>
          <span className="text-[11px] text-[var(--muted)]">
            {recommendation
              ? `Modo: ${recommendation.generationMode === 'ai_gemini' ? 'Gemini AI Contextual' : 'Análise Estrutural Local'}`
              : 'Escolha um tom abaixo para iniciar a análise inteligente'}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <RippleButton type="button" variant="secondary" disabled={analyzing || applying} onClick={onClose}>
              <span>Fechar</span>
            </RippleButton>
            {recommendation && (
              <RippleButton type="button" disabled={analyzing || applying} onClick={handleApply}>
                <AnimatedIconsax name="tickCircle" size={16} />
                <span>
                  {applying
                    ? 'Aplicando...'
                    : target.type === 'community'
                    ? 'Aplicar aos Grupos da Comunidade'
                    : 'Aplicar ao Grupo'}
                </span>
              </RippleButton>
            )}
          </div>
        </>
      }
    >
      <div className="space-y-5 text-xs">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-center gap-2">
            <AnimatedIconsax name="warning" size={16} className="shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {statusNote && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center gap-2">
            <AnimatedIconsax name="tickCircle" size={16} className="shrink-0" />
            <span>{statusNote}</span>
          </div>
        )}

        {/* PASSO 1: ESCOLHA DO TOM DE PERSONALIZAÇÃO */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-sm text-[var(--foreground)] flex items-center gap-2">
              <AnimatedIconsax name="cpuCharge" size={16} className="text-[var(--accent)]" />
              <span>1. Escolha o Tom de Personalização</span>
            </div>
            <span className="text-[11px] text-[var(--muted)]">
              Alvo: <strong>{target.type === 'community' ? 'Comunidade Completa' : 'Grupo Individual'}</strong>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {TONE_OPTIONS.map((opt) => {
              const selected = tone === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTone(opt.id)}
                  className={`text-left p-3 rounded-xl border transition cursor-pointer flex flex-col gap-1.5 ${
                    selected
                      ? 'bg-[var(--accent)]/12 border-[var(--accent)] text-[var(--foreground)] shadow-sm'
                      : 'bg-[var(--surface-secondary)]/60 border-[var(--border)] text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--foreground)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-xs text-[var(--foreground)] flex items-center gap-1.5">
                      <AnimatedIconsax
                        name={opt.icon}
                        size={15}
                        className={selected ? 'text-[var(--accent)]' : 'text-[var(--muted)]'}
                      />
                      <span>{opt.label}</span>
                    </span>
                    {selected && (
                      <span className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] leading-snug text-[var(--muted)]">{opt.tagline}</p>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-8">
              <label className="block text-[var(--muted)] mb-1">
                Instruções ou Foco Adicional para a IA (opcional)
              </label>
              <input
                type="text"
                value={customInstructions}
                onChange={(e) => setCustomInstructions(e.target.value)}
                placeholder="Ex: Grupo VIP de tecnologia, ativar modo noturno às 22h, cobrar apresentação curta..."
                className="nwa-input"
              />
            </div>
            <div className="sm:col-span-4">
              <RippleButton
                type="button"
                className="w-full justify-center py-2.5"
                disabled={analyzing || applying}
                onClick={handleAnalyze}
              >
                <AnimatedIconsax name={analyzing ? 'refresh' : 'magic'} size={16} />
                <span>{analyzing ? 'Analisando contexto...' : recommendation ? 'Regerar com IA' : 'Analisar e Sugerir'}</span>
              </RippleButton>
            </div>
          </div>
        </div>

        {/* PASSO 2: PRÉVIA DA RECOMENDAÇÃO GERADA */}
        {recommendation && (
          <div className="space-y-4 pt-3 border-t border-[var(--separator)]">
            <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/80 border border-[var(--border)] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30">
                    Perfil Detectado: {recommendation.detectedCategory}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      recommendation.generationMode === 'ai_gemini'
                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                    }`}
                  >
                    {recommendation.generationMode === 'ai_gemini'
                      ? 'Gerado com Gemini AI'
                      : 'Modo Heurístico Local'}
                  </span>
                </div>
                <div className="text-[11px] text-[var(--muted)]">
                  {recommendation.analyzedSignals.participantsCount} participações •{' '}
                  {recommendation.analyzedSignals.linkedGroupsCount} grupo(s) •{' '}
                  {recommendation.analyzedSignals.recentMessagesCount} msg(s) analisada(s)
                </div>
              </div>

              <p className="text-xs text-[var(--foreground)] leading-relaxed">
                {recommendation.analysisSummary}
              </p>

              <ul className="grid grid-cols-1 md:grid-cols-2 gap-1.5 pt-1">
                {recommendation.highlights.map((h, i) => (
                  <li key={i} className="text-[11px] text-[var(--muted)] flex items-start gap-1.5">
                    <AnimatedIconsax name="tickCircle" size={14} className="text-emerald-400 shrink-0 mt-0.5" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* BLOCOS SELECIONÁVEIS PARA APLICAR */}
            <div className="space-y-2.5">
              <div className="font-bold text-sm text-[var(--foreground)]">
                2. O que deseja aplicar? (marque ou desmarque blocos)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-1">
                  <AnimatedSwitch
                    checked={sections.aiPersona}
                    onCheckedChange={(v) => setSections({ ...sections, aiPersona: v })}
                    label="Persona & Gatilho IA"
                    description={`Gatilho: ${recommendation.configPatch.aiTriggerMode} • Cooldown ${recommendation.configPatch.aiCooldownSeconds}s`}
                  />
                </div>
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-1">
                  <AnimatedSwitch
                    checked={sections.presentation}
                    onCheckedChange={(v) => setSections({ ...sections, presentation: v })}
                    label="Apresentação & Entrada"
                    description={
                      recommendation.configPatch.presentationEnabled
                        ? `Ativa (${recommendation.configPatch.presentationMinutes} min, ${recommendation.configPatch.presentationActionOnExpire})`
                        : 'Sem exigência de apresentação'
                    }
                  />
                </div>
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-1">
                  <AnimatedSwitch
                    checked={sections.security}
                    onCheckedChange={(v) => setSections({ ...sections, security: v })}
                    label="Blindagem & Anti-Spam"
                    description={`Link: ${recommendation.configPatch.antiLinkMode} • Flood máx: ${recommendation.configPatch.antiFloodMaxMessages}`}
                  />
                </div>
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-1">
                  <AnimatedSwitch
                    checked={sections.nightMode}
                    onCheckedChange={(v) => setSections({ ...sections, nightMode: v })}
                    label="Modo Noturno Automático"
                    description={
                      recommendation.configPatch.nightModeEnabled
                        ? `Fecha ${recommendation.configPatch.nightCloseTime} • Abre ${recommendation.configPatch.nightOpenTime}`
                        : 'Desativado neste perfil'
                    }
                  />
                </div>
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-1">
                  <AnimatedSwitch
                    checked={sections.socialModules}
                    onCheckedChange={(v) => setSections({ ...sections, socialModules: v })}
                    label="Módulos & Engajamento"
                    description={[
                      recommendation.configPatch.leveling.enabled && 'XP/Rank',
                      recommendation.configPatch.economy.enabled && 'Economia',
                      recommendation.configPatch.fun.enabled && 'Jogos',
                      recommendation.configPatch.greeting.enabled && 'Saudação',
                      recommendation.configPatch.x9.enabled && 'X9',
                    ]
                      .filter(Boolean)
                      .join(' + ') || 'Somente moderação essencial'}
                  />
                </div>
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-1">
                  <AnimatedSwitch
                    checked={sections.templates}
                    onCheckedChange={(v) => setSections({ ...sections, templates: v })}
                    label="Templates em PT-BR"
                    description="Boas-vindas, avisos PV, aprovação e horários no tom escolhido"
                  />
                </div>
              </div>
            </div>

            {/* EDIÇÃO RÁPIDA DE PERSONA, BOAS-VINDAS E FUSO HORÁRIO ANTES DE APLICAR */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[var(--muted)] mb-1">
                  Persona Sugerida da IA (editável antes de salvar)
                </label>
                <textarea
                  rows={4}
                  value={editedPersona}
                  onChange={(e) => setEditedPersona(e.target.value)}
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">
                  Mensagem de Boas-Vindas Sugerida (variáveis: {'{grupo}'}, {'{mencao}'}, {'{prazo}'})
                </label>
                <textarea
                  rows={4}
                  value={editedWelcome}
                  onChange={(e) => setEditedWelcome(e.target.value)}
                  className="nwa-input"
                />
              </div>
            </div>

            {sections.nightMode && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)]">
                <div>
                  <label className="block text-[var(--muted)] mb-1">
                    Fuso Horário do Modo Noturno
                  </label>
                  <select
                    value={editedTimezone}
                    onChange={(e) => setEditedTimezone(e.target.value)}
                    className="nwa-input"
                  >
                    {NIGHT_TIMEZONE_OPTIONS.map((tz) => (
                      <option key={tz.value} value={tz.value}>
                        {tz.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center text-[11px] text-[var(--muted)]">
                  Os horários ({recommendation.configPatch.nightCloseTime} até{' '}
                  {recommendation.configPatch.nightOpenTime}) serão avaliados neste fuso IANA e aparecerão na Agenda de Próximos Eventos.
                </div>
              </div>
            )}

            {/* COMPARATIVO ANTES -> DEPOIS (DIFF PREVIEW) */}
            {Array.isArray(recommendation.currentDiffs) && recommendation.currentDiffs.length > 0 && (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)]/40 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowDiffs((prev) => !prev)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-[var(--surface-secondary)]/70 transition cursor-pointer"
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-[var(--foreground)]">
                    <AnimatedIconsax name="code" size={15} className="text-[var(--accent)]" />
                    <span>Comparativo Antes vs Depois ({recommendation.currentDiffs.length} alteração(ões))</span>
                  </div>
                  <AnimatedIconsax
                    name="arrowDown"
                    size={14}
                    className={`text-[var(--muted)] transition-transform ${showDiffs ? 'rotate-180' : ''}`}
                  />
                </button>
                {showDiffs && (
                  <div className="border-t border-[var(--separator)] divide-y divide-[var(--separator)] max-h-56 overflow-y-auto">
                    {recommendation.currentDiffs.map((diff) => (
                      <div
                        key={diff.field}
                        className="px-3.5 py-2 grid grid-cols-1 md:grid-cols-12 gap-2 items-start text-[11px]"
                      >
                        <div className="md:col-span-4 font-semibold text-[var(--foreground)]">{diff.label}</div>
                        <div className="md:col-span-4 text-rose-400 break-words bg-rose-500/8 px-2 py-0.5 rounded">
                          Antes: {diff.beforeValue}
                        </div>
                        <div className="md:col-span-4 text-emerald-400 break-words bg-emerald-500/8 px-2 py-0.5 rounded">
                          Depois: {diff.afterValue}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {target.type === 'community' && (
              <div className="p-3.5 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] flex flex-wrap items-center justify-between gap-4">
                <AnimatedSwitch
                  checked={onlyAdminGroups}
                  onCheckedChange={setOnlyAdminGroups}
                  label="Aplicar somente aos grupos da comunidade onde o Bot é Admin"
                />
                {recommendation.communitySummarySuggestion && (
                  <AnimatedSwitch
                    checked={applyCommDescription}
                    onCheckedChange={setApplyCommDescription}
                    label="Atualizar descrição da comunidade"
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* HISTÓRICO & ROLLBACK (DESFAZER ALTERAÇÕES ANTERIORES) */}
        <div className="space-y-2.5 pt-3 border-t border-[var(--separator)]">
          <div className="flex items-center justify-between gap-2">
            <div className="font-bold text-xs text-[var(--foreground)] flex items-center gap-2">
              <AnimatedIconsax name="clock" size={15} className="text-amber-400" />
              <span>Histórico de Alterações IA &amp; Rollback ({snapshots.length})</span>
            </div>
            {loadingSnapshots && <span className="text-[11px] text-[var(--muted)]">Carregando histórico...</span>}
          </div>

          {snapshots.length === 0 ? (
            <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/40 border border-[var(--border)] text-[11px] text-[var(--muted)]">
              Nenhum snapshot salvo ainda para este alvo. Cada aplicação recomendada cria automaticamente um ponto de restauração antes de alterar as configurações.
            </div>
          ) : (
            <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
              {snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="p-3 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[var(--foreground)]">
                        {snap.toneLabel ? `Tom: ${snap.toneLabel}` : snap.reason}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--accent)]/15 text-[var(--accent)]">
                        {snap.affectedCount} grupo(s) • {snap.appliedKeys.length} seção(ões)
                      </span>
                      {snap.rolledBackAt && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-400">
                          Restaurado por {snap.rolledBackBy || 'admin'}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[var(--muted)]">
                      Por {snap.actorName} em {new Date(snap.createdAt).toLocaleString('pt-BR')}
                    </div>
                  </div>

                  {!snap.rolledBackAt && (
                    <div className="flex items-center gap-2 shrink-0">
                      {confirmRollbackId === snap.id ? (
                        <>
                          <RippleButton
                            type="button"
                            variant="danger"
                            disabled={rollingBackId === snap.id}
                            onClick={() => handleRollback(snap.id)}
                          >
                            <span>{rollingBackId === snap.id ? 'Restaurando...' : 'Confirmar Rollback'}</span>
                          </RippleButton>
                          <RippleButton
                            type="button"
                            variant="secondary"
                            disabled={rollingBackId === snap.id}
                            onClick={() => setConfirmRollbackId(null)}
                          >
                            <span>Cancelar</span>
                          </RippleButton>
                        </>
                      ) : (
                        <RippleButton
                          type="button"
                          variant="secondary"
                          onClick={() => setConfirmRollbackId(snap.id)}
                        >
                          <AnimatedIconsax name="refresh" size={14} />
                          <span>Desfazer Alteração</span>
                        </RippleButton>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AnimatedSheet>
  );
}
