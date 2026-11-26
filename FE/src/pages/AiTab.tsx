import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api';
import { LiquidButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard, AnimatedSwitch } from '@/components/animate-ui/components/AnimatedPrimitives';
import { GradientText, TypingText } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { SectionGuideBanner } from '@/components/SectionGuideBanner';
import { AiRouterPanel } from '@/components/AiRouterPanel';
import { NexusMindBrainPanel } from '@/components/ai/NexusMindBrainPanel';
import type {
  AiUsageBreakdown,
  AppTab,
  DeepNavigationTarget,
  EmergencyKillSwitchState,
  WhatsAppGroup,
} from '@/types';

type AiSectionTab = 'identidade' | 'personalidade' | 'conhecimento' | 'playground' | 'chaves' | 'nexusmind';

const FEATURE_LABELS: Record<string, string> = {
  chat_grupo: 'Respostas nos Grupos',
  config_advisor: 'Consultor IA de Configs',
  moderacao: 'Moderação Visual / Conteúdo',
  apresentacao: 'Apresentações de Membros',
  resumo: 'Resumos (!resumir)',
  audio_stt: 'Transcrição Áudio (Whisper)',
  playground: 'Testes no Playground',
  regras_grupo: 'Padronização de Regras',
  conhecimento: 'Base de Conhecimento',
  workflow: 'Nós de Workflow n8n',
};

export function AiTab({
  onNavigate,
}: {
  onNavigate?: (tab: AppTab, target?: DeepNavigationTarget) => void;
} = {}) {
  const { refreshSession, isImpersonating } = useAuth();
  const [activeSubTab, setActiveSubTab] = useState<AiSectionTab>('identidade');
  const [groups, setGroups] = useState<WhatsAppGroup[]>([]);

  const [hasCustomKey, setHasCustomKey] = useState(false);
  const [maskedKey, setMaskedKey] = useState('');
  const [apiAccessRestricted, setApiAccessRestricted] = useState(false);
  const [activeKeySource, setActiveKeySource] = useState('');
  const [keyError, setKeyError] = useState<string | null>(null);
  const [aiUsageCount, setAiUsageCount] = useState(0);
  const [aiMonthlyLimit, setAiMonthlyLimit] = useState(500);

  const [newGeminiKey, setNewGeminiKey] = useState('');
  const [aiName, setAiName] = useState('Gege');
  const [aiRoleTitle, setAiRoleTitle] = useState('Assistente Inteligente');
  const [aiTemperature, setAiTemperature] = useState(0.6);
  const [aiAutoAnalyzeMedia, setAiAutoAnalyzeMedia] = useState(true);
  const [systemPrompt, setSystemPrompt] = useState('');
  const [knowledgeBase, setKnowledgeBase] = useState('');
  const [personality, setPersonality] = useState('culto_e_natural');
  const [splitMessages, setSplitMessages] = useState(true);
  const [typingSim, setTypingSim] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generatingAvatar, setGeneratingAvatar] = useState(false);
  const [generatingStickers, setGeneratingStickers] = useState(false);
  const [generatingCustomSticker, setGeneratingCustomSticker] = useState(false);
  const [customStickerExpression, setCustomStickerExpression] = useState<string>('top');
  const [customStickerTag, setCustomStickerTag] = useState<string>('APROVADO!');
  const [aiCustomization, setAiCustomization] = useState<{
    avatarDataUrl: string;
    appearanceDescription: string;
    imageEngine?: string;
    visualStyle?: string;
    stickerMode?: string;
    visualAnalysis?: {
      characterSummaryPt: string;
      detectedStyle: string;
      dominantColors?: { primary: string; secondary: string; accent: string };
      analyzedFromImage?: boolean;
    } | null;
    emojiLevel: 'none' | 'moderate' | 'expressive';
    useStickers: boolean;
    stickerPack: Array<{ id: string; expression: string; label: string; tag?: string; dataUrl: string }>;
    responseLength: 'short' | 'balanced' | 'detailed';
    speechStyle: 'formal' | 'natural_br' | 'internet_slang' | 'technical' | 'playful_sarcastic';
    greetingMessage: string;
    signature: string;
    forbiddenTopics: string;
    catchphrases: string;
    customExamples: string;
    humorLevel: number;
    empathyLevel: number;
  }>({
    avatarDataUrl: '',
    appearanceDescription: '',
    imageEngine: 'auto_best',
    visualStyle: 'realistic_photo',
    stickerMode: 'photo_badge_studio',
    visualAnalysis: null,
    emojiLevel: 'moderate',
    useStickers: false,
    stickerPack: [],
    responseLength: 'balanced',
    speechStyle: 'natural_br',
    greetingMessage: '',
    signature: '',
    forbiddenTopics: '',
    catchphrases: '',
    customExamples: '',
    humorLevel: 40,
    empathyLevel: 75,
  });
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [vaultCredentials, setVaultCredentials] = useState<
    Array<{ id: string; provider: string; label: string; keyPreview: string; isActive: boolean }>
  >([]);
  const [vaultProvider, setVaultProvider] = useState('openai');
  const [vaultLabel, setVaultLabel] = useState('Chave Secundária');
  const [vaultKey, setVaultKey] = useState('');

  const [playGroupJid, setPlayGroupJid] = useState('playground@g.us');
  const [playPending, setPlayPending] = useState(false);
  const [playRole, setPlayRole] = useState<'ADMIN' | 'MEMBER' | 'OWNER' | 'NEWCOMER'>('ADMIN');
  const [playPersonaOverride, setPlayPersonaOverride] = useState('');
  const [playInput, setPlayInput] = useState('');
  const [playHistory, setPlayHistory] = useState<
    Array<{
      role: 'user' | 'bot';
      text: string;
      alert?: string;
      approved?: string;
      meta?: string;
      isFallback?: boolean;
    }>
  >([]);
  const [playLoading, setPlayLoading] = useState(false);
  const [killSwitchState, setKillSwitchState] = useState<EmergencyKillSwitchState>({
    active: false,
    activatedAt: null,
    activatedBy: null,
    reason: null,
    channel: null,
  });
  const [resumingKillSwitch, setResumingKillSwitch] = useState(false);

  const [usageBreakdown, setUsageBreakdown] = useState<AiUsageBreakdown | null>(null);
  const [usageDays, setUsageDays] = useState(30);
  const [stickerModels, setStickerModels] = useState<
    Array<{
      id: string;
      label: string;
      shortTag: string;
      category: 'local_free' | 'ai_generative';
      description: string;
      aliases: string[];
      accentColor: string;
    }>
  >([]);

  interface RagDocItem {
    id: string;
    groupJid: string | null;
    title: string;
    content: string;
    charCount: number;
    isActive: boolean;
    updatedAt: string;
  }

  const [ragDocs, setRagDocs] = useState<RagDocItem[]>([]);
  const [ragTitle, setRagTitle] = useState('');
  const [ragContent, setRagContent] = useState('');
  const [ragGroupJid, setRagGroupJid] = useState('');
  const [ragSaving, setRagSaving] = useState(false);

  const cardBg = 'bg-[var(--surface)] border-[var(--border)]';

  const loadUsageBreakdown = async (days = usageDays) => {
    try {
      const res = await apiFetch<{ breakdown: AiUsageBreakdown }>(`/api/ai/usage-breakdown?days=${days}`);
      setUsageBreakdown(res.breakdown || null);
    } catch {}
  };

  const loadConfig = async () => {
    try {
      const [cfgRes, grpRes, credRes] = await Promise.all([
        apiFetch<{ config: any }>('/api/ai/config'),
        apiFetch<{ groups: WhatsAppGroup[] }>('/api/groups'),
        apiFetch<{ credentials: any[] }>('/api/credentials').catch(() => ({ credentials: [] })),
      ]);
      const c = cfgRes.config;
      setHasCustomKey(c.hasCustomGeminiKey);
      setMaskedKey(c.maskedGeminiKey);
      setApiAccessRestricted(Boolean(c.apiAccessRestricted));
      setActiveKeySource(c.activeKeySource);
      setKeyError(c.keyError);
      setAiUsageCount(c.aiUsageCount);
      setAiMonthlyLimit(c.aiMonthlyLimit);
      setAiName(c.aiName || 'Gege');
      setAiRoleTitle(c.aiRoleTitle || 'Assistente Inteligente');
      setAiTemperature(Number(c.aiTemperature ?? 0.6));
      setAiAutoAnalyzeMedia(c.aiAutoAnalyzeMedia !== false);
      setSystemPrompt(c.aiSystemPrompt || '');
      setKnowledgeBase(c.aiKnowledgeBase || '');
      setPersonality(c.aiPersonality || 'culto_e_natural');
      setSplitMessages(Boolean(c.aiSplitMessages));
      setTypingSim(Boolean(c.aiTypingSimulation));
      if (c.aiCustomization) {
        setAiCustomization((prev) => ({
          ...prev,
          ...c.aiCustomization,
          stickerPack: Array.isArray(c.aiCustomization.stickerPack) ? c.aiCustomization.stickerPack : [],
        }));
      }
      setGroups(grpRes.groups || []);
      setVaultCredentials(credRes.credentials || []);
    } catch {}
  };

  const loadRagDocs = async () => {
    try {
      const res = await apiFetch<{ docs: RagDocItem[] }>('/api/ai/knowledge');
      setRagDocs(res.docs || []);
    } catch {}
  };

  useEffect(() => {
    loadConfig();
    loadRagDocs();
    loadUsageBreakdown(usageDays);
    apiFetch<{ models: any[] }>('/api/ai/sticker-models')
      .then((res) => setStickerModels(res.models || []))
      .catch(() => {});
    apiFetch<{ emergencyKillSwitch?: EmergencyKillSwitchState }>('/api/groups/emergency-killswitch')
      .then((res) => {
        if (res?.emergencyKillSwitch) setKillSwitchState(res.emergencyKillSwitch);
      })
      .catch(() => {});
    const onKillEvt = (ev: Event) => {
      const detail = (ev as CustomEvent<EmergencyKillSwitchState>).detail;
      if (detail && typeof detail.active === 'boolean') setKillSwitchState(detail);
    };
    window.addEventListener('nexuswa:killswitch-changed', onKillEvt);
    return () => window.removeEventListener('nexuswa:killswitch-changed', onKillEvt);
  }, []);

  const handleResumeKillSwitchFromAi = async () => {
    setResumingKillSwitch(true);
    try {
      const res = await apiFetch<{ emergencyKillSwitch: EmergencyKillSwitchState }>('/api/groups/emergency-killswitch', {
        method: 'POST',
        body: JSON.stringify({ active: false, reason: 'Retomado pela aba Inteligência Artificial' }),
      });
      if (res?.emergencyKillSwitch) {
        setKillSwitchState(res.emergencyKillSwitch);
        window.dispatchEvent(new CustomEvent('nexuswa:killswitch-changed', { detail: res.emergencyKillSwitch }));
      }
      setFeedback({ type: 'ok', text: 'Botão de Pânico desativado! A IA e o bot voltaram a operar normalmente.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao desativar Botão de Pânico.' });
    } finally {
      setResumingKillSwitch(false);
    }
  };

  const handleRagFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ragTitle.trim()) {
      setRagTitle(file.name.replace(/\.(txt|md|csv)$/i, ''));
    }
    const reader = new FileReader();
    reader.onload = () => {
      const txt = typeof reader.result === 'string' ? reader.result : '';
      setRagContent(txt.slice(0, 20000));
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleCreateRagDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ragTitle.trim() || !ragContent.trim()) return;
    setRagSaving(true);
    try {
      await apiFetch('/api/ai/knowledge', {
        method: 'POST',
        body: JSON.stringify({
          title: ragTitle.trim(),
          content: ragContent.trim(),
          groupJid: ragGroupJid || null,
        }),
      });
      setRagTitle('');
      setRagContent('');
      await loadRagDocs();
      setFeedback({ type: 'ok', text: 'Documento adicionado à base de conhecimento!' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao salvar documento.' });
    } finally {
      setRagSaving(false);
    }
  };

  const handleToggleRagDoc = async (doc: RagDocItem) => {
    try {
      await apiFetch(`/api/ai/knowledge/${doc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !doc.isActive }),
      });
      await loadRagDocs();
    } catch {}
  };

  const handleDeleteRagDoc = async (id: string) => {
    try {
      await apiFetch(`/api/ai/knowledge/${id}`, { method: 'DELETE' });
      await loadRagDocs();
      setFeedback({ type: 'ok', text: 'Documento removido.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao remover documento.' });
    }
  };

  const handleAvatarFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setFeedback({ type: 'err', text: 'A foto de perfil da IA deve ter no máximo 3 MB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (dataUrl.startsWith('data:image/')) {
        setAiCustomization((prev) => ({ ...prev, avatarDataUrl: dataUrl }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateAvatar = async () => {
    if (!aiCustomization.appearanceDescription.trim()) {
      setFeedback({ type: 'err', text: 'Descreva a aparência da IA antes de gerar a imagem.' });
      return;
    }
    setGeneratingAvatar(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        success: boolean;
        avatarDataUrl: string;
        source: string;
        modelUsed?: string;
      }>('/api/ai/generate-avatar', {
        method: 'POST',
        body: JSON.stringify({
          aiName,
          appearanceDescription: aiCustomization.appearanceDescription,
          imageEngine: aiCustomization.imageEngine || 'auto_best',
          visualStyle: aiCustomization.visualStyle || 'realistic_photo',
        }),
      });
      if (res.avatarDataUrl) {
        setAiCustomization((prev) => ({ ...prev, avatarDataUrl: res.avatarDataUrl }));
        const engineLabel =
          res.source === 'google_gemini_image'
            ? `Google Gemini Image (${res.modelUsed || 'Gemini 2.5'})`
            : res.source === 'gemini_imagen'
              ? `Google Imagen 3 (${res.modelUsed || 'imagen-3.0'})`
              : res.source === 'openai_dalle3'
                ? 'OpenAI DALL-E 3'
                : res.source === 'flux_pro'
                  ? `Motor IA Flux (${res.modelUsed || 'flux'})`
                  : 'Estúdio Vetorial HD';
        setFeedback({
          type: 'ok',
          text: `Foto de perfil da IA criada com sucesso via ${engineLabel}! Agora você pode gerar figurinhas personalizadas baseadas nesta imagem.`,
        });
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao gerar imagem da IA.' });
    } finally {
      setGeneratingAvatar(false);
    }
  };

  const handleGenerateStickers = async () => {
    setGeneratingStickers(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        success: boolean;
        stickerPack: any[];
        visualAnalysis?: any;
      }>('/api/ai/generate-stickers', {
        method: 'POST',
        body: JSON.stringify({
          aiName,
          avatarDataUrl: aiCustomization.avatarDataUrl,
          appearanceDescription: aiCustomization.appearanceDescription,
          stickerMode: aiCustomization.stickerMode || 'photo_badge_studio',
        }),
      });
      if (Array.isArray(res.stickerPack)) {
        setAiCustomization((prev) => ({
          ...prev,
          useStickers: true,
          stickerPack: res.stickerPack,
          visualAnalysis: res.visualAnalysis || prev.visualAnalysis,
        }));
        setFeedback({
          type: 'ok',
          text: `${res.stickerPack.length} figurinhas personalizadas criadas a partir da análise da imagem de perfil!`,
        });
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao gerar pack de figurinhas.' });
    } finally {
      setGeneratingStickers(false);
    }
  };

  const handleGenerateCustomSticker = async () => {
    if (!customStickerTag.trim()) {
      setFeedback({ type: 'err', text: 'Digite o texto/legenda da figurinha personalizada.' });
      return;
    }
    setGeneratingCustomSticker(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        success: boolean;
        sticker: any;
        stickerPack: any[];
      }>('/api/ai/generate-custom-sticker', {
        method: 'POST',
        body: JSON.stringify({
          aiName,
          avatarDataUrl: aiCustomization.avatarDataUrl,
          appearanceDescription: aiCustomization.appearanceDescription,
          expression: customStickerExpression,
          customTag: customStickerTag.trim(),
          stickerMode: aiCustomization.stickerMode || 'photo_badge_studio',
        }),
      });
      if (Array.isArray(res.stickerPack)) {
        setAiCustomization((prev) => ({
          ...prev,
          useStickers: true,
          stickerPack: res.stickerPack,
        }));
        setFeedback({
          type: 'ok',
          text: `Figurinha personalizada "${customStickerTag.toUpperCase()}" criada com base na foto de perfil!`,
        });
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao criar figurinha personalizada.' });
    } finally {
      setGeneratingCustomSticker(false);
    }
  };

  const handleSaveConfig = async (clearKey = false) => {
    setSaving(true);
    setFeedback(null);
    try {
      const body: any = {
        aiName,
        aiRoleTitle,
        aiTemperature,
        aiAutoAnalyzeMedia,
        aiSystemPrompt: systemPrompt,
        aiKnowledgeBase: knowledgeBase,
        aiPersonality: personality,
        aiSplitMessages: splitMessages,
        aiTypingSimulation: typingSim,
        aiCustomization,
      };
      if (clearKey) {
        body.geminiApiKey = null;
      } else if (newGeminiKey.trim()) {
        body.geminiApiKey = newGeminiKey.trim();
      }

      await apiFetch<{ verifiedSaved?: boolean }>('/api/ai/config', {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setNewGeminiKey('');
      await loadConfig();
      await refreshSession();
      setFeedback({
        type: 'ok',
        text: `Configurações da IA "${aiName || 'IA'}" salvas com sucesso!`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao salvar configurações.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveVaultCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vaultKey.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      await apiFetch('/api/credentials', {
        method: 'POST',
        body: JSON.stringify({
          provider: vaultProvider,
          label: vaultLabel.trim() || vaultProvider.toUpperCase(),
          apiKey: vaultKey.trim(),
        }),
      });
      setVaultKey('');
      await loadConfig();
      await refreshSession();
      setFeedback({ type: 'ok', text: `Chave "${vaultLabel}" salva com criptografia!` });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao salvar credencial.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteVaultCredential = async (id: string) => {
    try {
      await apiFetch(`/api/credentials/${id}`, { method: 'DELETE' });
      await loadConfig();
      await refreshSession();
      setFeedback({ type: 'ok', text: 'Credencial removida.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message });
    }
  };

  const handleSendPlayground = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playInput.trim() || playLoading) return;
    const msg = playInput.trim();
    setPlayInput('');
    setPlayHistory((prev) => [...prev, { role: 'user', text: msg }]);
    setPlayLoading(true);
    try {
      const res = await apiFetch<{ result: any }>('/api/ai/playground', {
        method: 'POST',
        body: JSON.stringify({
          message: msg,
          groupJid: playGroupJid,
          isPendingPresentation: playPending,
          senderRole: playPending ? 'NEWCOMER' : playRole,
          overrideGroupPersona: playPersonaOverride.trim() || undefined,
        }),
      });
      const r = res.result;
      const metaLabel = r.usedFallbackBrain
        ? `Cérebro Interno NexusMind${r.latencyMs ? ` · ${r.latencyMs}ms` : ''}`
        : r.providerUsed && r.modelUsed && r.modelUsed !== 'error'
          ? `${r.providerUsed}/${r.modelUsed}${r.latencyMs ? ` · ${r.latencyMs}ms` : ''}`
          : undefined;
      setPlayHistory((prev) => [
        ...prev,
        {
          role: 'bot',
          text: r.replyText || 'A IA retornou resposta vazia. Verifique suas chaves em 03.5 e execute o Raio-X Completo.',
          alert: r.shouldMentionAdmins ? `${r.adminAlertReason}: ${r.adminAlertSummary}` : undefined,
          approved: r.approvedPresentation ? r.approvedPresentation.summary : undefined,
          meta: metaLabel,
          isFallback: Boolean(r.usedFallbackBrain),
        },
      ]);
      void loadUsageBreakdown(usageDays);
    } catch (err: any) {
      setPlayHistory((prev) => [...prev, { role: 'bot', text: `Erro: ${err?.message}` }]);
    } finally {
      setPlayLoading(false);
    }
  };

  const SUB_TABS: Array<{ id: AiSectionTab; label: string; hint: string }> = [
    { id: 'identidade', label: '03.1 · Identidade & Visual', hint: 'Nome, foto, aparência e figurinhas' },
    { id: 'personalidade', label: '03.2 · Personalidade & Estilo', hint: 'Tom de voz, humor, emojis e regras' },
    { id: 'conhecimento', label: '03.3 · Conhecimento & FAQ', hint: 'O que sua IA sabe sobre seu negócio' },
    { id: 'playground', label: '03.4 · Testar IA', hint: 'Converse e teste antes de usar nos grupos' },
    { id: 'chaves', label: '03.5 · Chaves API & Consumo', hint: 'Gemini, outros provedores e uso' },
    { id: 'nexusmind', label: '03.6 · NexusMind, Memes & Voz', hint: 'Memória por grupo, admins, memes, RAG e PTT' },
  ];

  return (
    <div className="space-y-6">
      {/* Cabeçalho compacto e amigável */}
      <AnimatedCard className={`p-5 ${cardBg} flex flex-wrap items-center justify-between gap-4`}>
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-14 h-14 rounded-2xl border border-[var(--border)] bg-[var(--field-background)] overflow-hidden flex items-center justify-center shrink-0">
            {aiCustomization.avatarDataUrl ? (
              <img
                src={aiCustomization.avatarDataUrl}
                alt={aiName || 'IA'}
                className="w-full h-full object-cover"
              />
            ) : (
              <AnimatedIconsax name="magic" size={26} color="#a78bfa" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="text-xl md:text-2xl font-bold tracking-tight truncate">
              <GradientText text={`03 · Inteligência Artificial — ${aiName || 'Sua IA'}`} />
            </h1>
            <p className="text-xs text-[var(--muted)] truncate">
              {aiRoleTitle || 'Assistente Inteligente'} • Configure em passos simples o visual, jeito de falar e conhecimento.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`px-3 py-1 rounded-full text-xs font-bold ${
              hasCustomKey
                ? 'bg-emerald-500/15 text-emerald-400'
                : activeKeySource === 'platform_global'
                  ? 'bg-cyan-500/15 text-cyan-300'
                  : 'bg-amber-500/15 text-amber-300'
            }`}
          >
            {hasCustomKey
              ? `API Ativa (${maskedKey})`
              : activeKeySource === 'platform_global'
                ? `Cota: ${aiUsageCount}/${aiMonthlyLimit} msgs`
                : 'Configure sua chave na aba 5'}
          </span>
          <LiquidButton onClick={() => handleSaveConfig(false)} disabled={saving}>
            <span>{saving ? 'Salvando...' : 'Salvar Alterações'}</span>
          </LiquidButton>
        </div>
      </AnimatedCard>

      {killSwitchState.active && (
        <div className="p-4 rounded-xl bg-rose-600/15 border border-rose-500/50 text-xs text-rose-200 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="font-bold text-rose-100 flex items-center gap-1.5">
              <AnimatedIconsax name="danger" size={15} className="text-rose-300" />
              <span>BOTÃO DE PÂNICO GLOBAL ATIVO — A IA está bloqueada no WhatsApp!</span>
            </div>
            <div className="text-[11px] text-rose-200/90">
              Enquanto o pânico estiver ligado, menções, comandos e respostas automáticas da IA nos grupos ficam congelados.
              {killSwitchState.reason ? ` Motivo: ${killSwitchState.reason}.` : ''}
            </div>
          </div>
          <RippleButton
            type="button"
            disabled={resumingKillSwitch}
            onClick={handleResumeKillSwitchFromAi}
            className="!bg-rose-600 !border-rose-400 !text-white"
          >
            <AnimatedIconsax name="tickCircle" size={14} />
            <span>{resumingKillSwitch ? 'Retomando...' : 'Desligar Pânico e Retomar IA'}</span>
          </RippleButton>
        </div>
      )}

      {keyError && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
          {keyError}
        </div>
      )}

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Guia para Iniciantes / Modo Fácil */}
      <SectionGuideBanner
        title="03 · Como configurar sua Inteligência Artificial sem gastar à toa"
        summary="Aqui você escolhe a foto/avatar da IA, gera figurinhas personalizadas, define a personalidade dela nos grupos e conecta sua chave gratuita ou paga."
        faqCategory="Inteligência Artificial"
        icon="magic"
        steps={[
          { title: '03.1 Avatar & Figurinhas', detail: 'Anexe ou gere um avatar com IA e transforme-o em figurinhas WebP.' },
          { title: '03.2 Personalidade', detail: 'Defina o tom humano, temperatura e regras do moderador.' },
          { title: '03.5 Chaves & Failover', detail: 'Adicione Gemini, Groq ou OpenAI para failover automático.' },
        ]}
        onNavigate={onNavigate}
      />

      {/* Navegação por passos simples */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {SUB_TABS.map((tab) => {
          const isActive = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id)}
              className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                isActive
                  ? 'bg-emerald-500/15 border-emerald-500/50 text-[var(--foreground)] shadow-sm'
                  : 'bg-[var(--surface)] border-[var(--border)] text-[var(--muted)] hover:border-[var(--foreground)]/30'
              }`}
            >
              <div className={`text-xs font-bold ${isActive ? 'text-emerald-300' : 'text-[var(--foreground)]'}`}>
                {tab.label}
              </div>
              <div className="text-[11px] text-[var(--muted)] mt-0.5 line-clamp-1">{tab.hint}</div>
            </button>
          );
        })}
      </div>

      {/* ABA 1: IDENTIDADE & VISUAL */}
      {activeSubTab === 'identidade' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <AnimatedCard className={`lg:col-span-6 p-6 ${cardBg} space-y-5`}>
            <div>
              <h2 className="text-base font-bold">Quem é a sua IA?</h2>
              <p className="text-xs text-[var(--muted)]">
                Escolha o nome, o papel e anexe uma foto de perfil (ou gere uma imagem descrevendo a aparência).
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--muted)] mb-1">Nome da IA</label>
                <input
                  type="text"
                  value={aiName}
                  onChange={(e) => setAiName(e.target.value)}
                  placeholder="Ex: Luna, Jarvis, Sofia..."
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--muted)] mb-1">Função / Cargo dela</label>
                <input
                  type="text"
                  value={aiRoleTitle}
                  onChange={(e) => setAiRoleTitle(e.target.value)}
                  placeholder="Ex: Atendente VIP, Moderadora..."
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                />
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-4">
              <div className="flex flex-wrap items-center gap-4">
                <div className="w-20 h-20 rounded-2xl border border-[var(--border)] bg-[var(--field-background)] overflow-hidden flex items-center justify-center shrink-0">
                  {aiCustomization.avatarDataUrl ? (
                    <img
                      src={aiCustomization.avatarDataUrl}
                      alt={aiName || 'Avatar IA'}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <AnimatedIconsax name="magic" size={28} color="#a78bfa" />
                  )}
                </div>
                <div className="flex-1 min-w-[180px] space-y-2">
                  <div className="text-xs font-bold">Foto de Perfil da IA</div>
                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs font-semibold cursor-pointer hover:border-emerald-500/40">
                      <AnimatedIconsax name="image" size={14} />
                      <span>Anexar Foto</span>
                      <input type="file" accept="image/*" onChange={handleAvatarFileUpload} className="hidden" />
                    </label>
                    {aiCustomization.avatarDataUrl && (
                      <button
                        type="button"
                        onClick={() => setAiCustomization((prev) => ({ ...prev, avatarDataUrl: '' }))}
                        className="px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold cursor-pointer"
                      >
                        Remover
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-[var(--muted)] mb-1">Motor de IA para Criar Imagem</label>
                    <select
                      value={aiCustomization.imageEngine || 'auto_best'}
                      onChange={(e) =>
                        setAiCustomization((prev) => ({ ...prev, imageEngine: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
                    >
                      <option value="auto_best">Automático (Melhor IA: Imagen 4 → Gemini Image → GPT-Image-1 → Flux)</option>
                      <option value="google_imagen_4">Google Imagen 4 (Alta Definição 2026)</option>
                      <option value="google_gemini_image">Google Gemini 2.5 Flash Image (Nano Banana)</option>
                      <option value="google_imagen_3">Google Imagen 3 (Clássico)</option>
                      <option value="openai_gpt_image">OpenAI GPT-Image-1 (usa chave OpenAI do cofre)</option>
                      <option value="openai_dalle3">OpenAI DALL-E 3 (usa chave OpenAI do cofre)</option>
                      <option value="flux_pro">Flux Pro Realism &amp; Art (Sem consumir cota)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[var(--muted)] mb-1">Estilo Visual do Avatar</label>
                    <select
                      value={aiCustomization.visualStyle || 'realistic_photo'}
                      onChange={(e) =>
                        setAiCustomization((prev) => ({ ...prev, visualStyle: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
                    >
                      <option value="realistic_photo">Fotografia Realista de Estúdio 8K</option>
                      <option value="3d_pixar">Personagem 3D Estilo Pixar / Disney</option>
                      <option value="anime_modern">Anime Studio / Ilustração Moderna</option>
                      <option value="cyberpunk_neon">Cyberpunk Futurista Neon</option>
                      <option value="executive_clean">Retrato Executivo &amp; Corporativo VIP</option>
                      <option value="comic_pop">HQ / Concept Art Vibrante</option>
                    </select>
                  </div>
                </div>

                <label className="block text-xs text-[var(--muted)]">
                  Descreva a aparência da sua IA para gerar a foto de perfil:
                </label>
                <textarea
                  rows={2}
                  value={aiCustomization.appearanceDescription}
                  onChange={(e) =>
                    setAiCustomization((prev) => ({ ...prev, appearanceDescription: e.target.value }))
                  }
                  placeholder="Ex: Mulher jovem com cabelo castanho ondulado, óculos modernos, jaqueta preta elegante e sorriso acolhedor em estúdio..."
                  className="w-full p-3 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                />
                <RippleButton type="button" onClick={handleGenerateAvatar} disabled={generatingAvatar}>
                  <AnimatedIconsax name="magic" size={15} spinning={generatingAvatar} />
                  <span>{generatingAvatar ? 'Gerando Imagem com IA...' : 'Gerar Foto de Perfil com IA'}</span>
                </RippleButton>
              </div>
            </div>

            <LiquidButton onClick={() => handleSaveConfig(false)} disabled={saving} className="w-full">
              <span>{saving ? 'Salvando...' : 'Salvar Identidade'}</span>
            </LiquidButton>
          </AnimatedCard>

          <AnimatedCard className={`lg:col-span-6 p-6 ${cardBg} space-y-5`}>
            <div>
              <h2 className="text-base font-bold">Estúdio de Figurinhas Personalizadas (Baseadas na Foto de Perfil)</h2>
              <p className="text-xs text-[var(--muted)]">
                A IA analisa a imagem de perfil que você gerou ou anexou ao lado e cria figurinhas exclusivas mantendo a identidade visual padrão.
              </p>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-[var(--muted)] mb-1">Quanto de emoji a IA pode usar?</label>
                <select
                  value={aiCustomization.emojiLevel}
                  onChange={(e) =>
                    setAiCustomization((prev) => ({
                      ...prev,
                      emojiLevel: e.target.value as 'none' | 'moderate' | 'expressive',
                    }))
                  }
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
                >
                  <option value="none">Sem emojis (apenas texto)</option>
                  <option value="moderate">Moderado (natural e equilibrado)</option>
                  <option value="expressive">Expressivo (bastante emojis)</option>
                </select>
              </div>

              <div className="p-4 rounded-2xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <AnimatedSwitch
                    checked={aiCustomization.useStickers}
                    onCheckedChange={(v) => setAiCustomization((prev) => ({ ...prev, useStickers: v }))}
                    label="Enviar Figurinhas de reação no WhatsApp"
                  />
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      aiCustomization.avatarDataUrl
                        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                    }`}
                  >
                    {aiCustomization.avatarDataUrl
                      ? 'Base: Foto de Perfil Ativa'
                      : 'Anexe ou gere uma foto ao lado'}
                  </span>
                </div>

                <div>
                  <label className="block text-[var(--muted)] mb-1">Modo de Criação a partir da Imagem Padrão</label>
                  <select
                    value={aiCustomization.stickerMode || 'photo_badge_studio'}
                    onChange={(e) =>
                      setAiCustomization((prev) => ({ ...prev, stickerMode: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
                  >
                    <option value="photo_badge_studio">
                      Fiel à Foto Padrão: Analisa a Foto de Perfil + Moldura Die-Cut &amp; Legendas IA
                    </option>
                    <option value="ai_character_variations">
                      Variações por IA (Gemini Vision + Image): Gera Novas Expressões da Mesma Personagem
                    </option>
                  </select>
                </div>

                {aiCustomization.visualAnalysis?.characterSummaryPt && (
                  <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-200 space-y-0.5">
                    <div className="font-bold flex items-center gap-1.5">
                      <AnimatedIconsax name="eye" size={13} className="text-emerald-400" />
                      <span>Análise Visual da Foto de Perfil ({aiCustomization.visualAnalysis.detectedStyle || 'IA Vision'}):</span>
                    </div>
                    <div className="text-[var(--foreground)]/90">
                      {aiCustomization.visualAnalysis.characterSummaryPt}
                    </div>
                  </div>
                )}

                <RippleButton
                  type="button"
                  onClick={handleGenerateStickers}
                  disabled={generatingStickers}
                >
                  <AnimatedIconsax name="magic" size={15} spinning={generatingStickers} />
                  <span>
                    {generatingStickers
                      ? 'Analisando Foto de Perfil e Criando Figurinhas...'
                      : aiCustomization.stickerPack.length > 0
                        ? 'Reanalisar Foto de Perfil & Recriar Pack (8 Expressões)'
                        : 'Analisar Foto de Perfil & Criar Pack de Figurinhas'}
                  </span>
                </RippleButton>

                {/* Criador rápido de figurinha personalizada avulsa */}
                <div className="pt-2 border-t border-[var(--border)] space-y-2">
                  <div className="text-[11px] font-bold text-[var(--foreground)]">
                    Criar Figurinha Personalizada com Sua Frase (Baseada na Foto de Perfil)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={customStickerExpression}
                      onChange={(e) => setCustomStickerExpression(e.target.value)}
                      className="px-2.5 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                    >
                      <option value="top">Top / Aprovado</option>
                      <option value="feliz">Feliz / Rindo</option>
                      <option value="zueira">Piscando / Zueira</option>
                      <option value="pensativa">Pensativa</option>
                      <option value="surpresa">Surpresa / Choque</option>
                      <option value="brava">Brava / Regra</option>
                      <option value="amor">Amor / Carinho</option>
                      <option value="triste">Triste</option>
                    </select>
                    <input
                      type="text"
                      maxLength={16}
                      value={customStickerTag}
                      onChange={(e) => setCustomStickerTag(e.target.value)}
                      placeholder="Ex: BOM DIA!, OLHA A REGRA"
                      className="px-2.5 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                    />
                    <RippleButton
                      type="button"
                      variant="secondary"
                      onClick={handleGenerateCustomSticker}
                      disabled={generatingCustomSticker}
                    >
                      <AnimatedIconsax name="add" size={14} spinning={generatingCustomSticker} />
                      <span>{generatingCustomSticker ? 'Criando...' : 'Adicionar Figurinha'}</span>
                    </RippleButton>
                  </div>
                </div>

                {aiCustomization.stickerPack.length > 0 && (
                  <div className="grid grid-cols-4 gap-2.5 pt-2">
                    {aiCustomization.stickerPack.map((stk) => (
                      <div
                        key={stk.id || stk.expression}
                        className="p-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] flex flex-col items-center gap-1 relative group"
                        title={stk.label}
                      >
                        <img src={stk.dataUrl} alt={stk.label} className="w-16 h-16 object-contain" />
                        <span className="text-[10px] font-semibold text-[var(--foreground)] truncate w-full text-center">
                          {stk.tag || stk.label}
                        </span>
                        <span className="text-[9px] text-[var(--muted)] truncate w-full text-center">
                          [{stk.expression}]
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {stickerModels.length > 0 && (
                  <div className="pt-3 border-t border-[var(--border)] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[var(--foreground)]">
                        Catálogo de 8 Modelos de Figurinha no WhatsApp (!s [modelo] / !figia)
                      </span>
                      <span className="text-[10px] text-[var(--muted)]">Digite !s modelos no grupo</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {stickerModels.map((m) => (
                        <div
                          key={m.id}
                          className="p-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-[var(--foreground)] flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: m.accentColor }}
                              />
                              <span>{m.label}</span>
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                m.category === 'local_free'
                                  ? 'bg-emerald-500/15 text-emerald-400'
                                  : 'bg-fuchsia-500/15 text-fuchsia-300'
                              }`}
                            >
                              {m.shortTag}
                            </span>
                          </div>
                          <div className="text-[10px] text-[var(--muted)] leading-snug">{m.description}</div>
                          <div className="text-[10px] font-mono text-[var(--accent)]">
                            !s {m.aliases[0] || m.id}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </AnimatedCard>
        </div>
      )}

      {/* ABA 2: PERSONALIDADE & ESTILO */}
      {activeSubTab === 'personalidade' && (
        <AnimatedCard className={`p-6 ${cardBg} space-y-5`}>
          <div>
            <h2 className="text-base font-bold">Jeito de Falar, Postura Dual (Membro vs. Admin) &amp; Regras</h2>
            <p className="text-xs text-[var(--muted)]">
              Ajuste o tom de voz, tamanho das respostas, bordões e o que a IA nunca deve responder.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="space-y-1">
              <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                <AnimatedIconsax name="people" size={14} className="text-emerald-300" />
                <span>Modo Conversa com Membros Comuns</span>
              </div>
              <p className="text-[11px] text-[var(--muted)] leading-relaxed">
                A IA responde com empatia, respeito e naturalidade, orienta sobre regras, sugere <code>!menu</code> e nunca revela dados internos de administração ou configurações sensíveis.
              </p>
            </div>
            <div className="space-y-1">
              <div className="font-bold text-cyan-300 flex items-center gap-1.5">
                <AnimatedIconsax name="shieldSecurity" size={14} className="text-cyan-300" />
                <span>Modo Copiloto para Admins &amp; Donos</span>
              </div>
              <p className="text-[11px] text-[var(--muted)] leading-relaxed">
                Quando um Admin ou Dono chama a IA, ela adota postura executiva e direta, sugerindo comandos rápidos (<code>!bot off</code>, <code>!fechar</code>, <code>!menuadmin</code>, <code>!resolver</code>) e protegida por Anti-Loop automático.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block text-[var(--muted)] mb-1">Personalidade Principal</label>
              <select
                value={personality}
                onChange={(e) => setPersonality(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              >
                <option value="culto_e_natural">Culto e Natural</option>
                <option value="acolhedor_e_didatico">Acolhedor e Didático</option>
                <option value="engracado_zueiro">Bem-humorado / Zueiro Leve</option>
                <option value="vendedor_persuasivo">Consultivo / Vendedor</option>
                <option value="suporte_tecnico">Suporte Técnico Objetivo</option>
                <option value="coach_motivacional">Motivacional / Energético</option>
                <option value="direto_e_enigmatico">Direto e Firme</option>
                <option value="academico_historiador">Erudito / Detalhista</option>
              </select>
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Estilo de Linguagem</label>
              <select
                value={aiCustomization.speechStyle}
                onChange={(e) =>
                  setAiCustomization((prev) => ({ ...prev, speechStyle: e.target.value as any }))
                }
                className="w-full px-3 py-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              >
                <option value="natural_br">Português Natural (BR)</option>
                <option value="formal">Formal e Polido</option>
                <option value="internet_slang">Descontraído / Gírias</option>
                <option value="technical">Técnico e Direto</option>
                <option value="playful_sarcastic">Espirituoso / Irônico Leve</option>
              </select>
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Tamanho das Respostas</label>
              <select
                value={aiCustomization.responseLength}
                onChange={(e) =>
                  setAiCustomization((prev) => ({ ...prev, responseLength: e.target.value as any }))
                }
                className="w-full px-3 py-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              >
                <option value="short">Curtas (1 a 3 frases)</option>
                <option value="balanced">Equilibradas</option>
                <option value="detailed">Completas e Detalhadas</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs p-4 rounded-2xl bg-[var(--surface-secondary)]/50 border border-[var(--border)]">
            <div>
              <label className="block text-[var(--muted)] mb-1">
                Criatividade ({aiTemperature.toFixed(1)})
              </label>
              <input
                type="range"
                min={0}
                max={1.2}
                step={0.1}
                value={aiTemperature}
                onChange={(e) => setAiTemperature(Number(e.target.value))}
                className="w-full"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">
                Humor ({aiCustomization.humorLevel}%)
              </label>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={aiCustomization.humorLevel}
                onChange={(e) =>
                  setAiCustomization((prev) => ({ ...prev, humorLevel: Number(e.target.value) }))
                }
                className="w-full"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">
                Empatia ({aiCustomization.empathyLevel}%)
              </label>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={aiCustomization.empathyLevel}
                onChange={(e) =>
                  setAiCustomization((prev) => ({ ...prev, empathyLevel: Number(e.target.value) }))
                }
                className="w-full"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <AnimatedSwitch checked={typingSim} onCheckedChange={setTypingSim} label='Simular "digitando..."' />
            <AnimatedSwitch checked={splitMessages} onCheckedChange={setSplitMessages} label="Dividir mensagens longas" />
            <AnimatedSwitch checked={aiAutoAnalyzeMedia} onCheckedChange={setAiAutoAnalyzeMedia} label="Analisar imagens enviadas" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-[var(--muted)] mb-1">Saudação Preferida</label>
              <input
                type="text"
                value={aiCustomization.greetingMessage}
                onChange={(e) =>
                  setAiCustomization((prev) => ({ ...prev, greetingMessage: e.target.value }))
                }
                placeholder="Ex: Olá! Como posso te ajudar hoje?"
                className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Bordões / Expressões</label>
              <input
                type="text"
                value={aiCustomization.catchphrases}
                onChange={(e) =>
                  setAiCustomization((prev) => ({ ...prev, catchphrases: e.target.value }))
                }
                placeholder='Ex: "Bora resolver!", "Tamo junto!"'
                className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Assinatura Opcional</label>
              <input
                type="text"
                value={aiCustomization.signature}
                onChange={(e) =>
                  setAiCustomization((prev) => ({ ...prev, signature: e.target.value }))
                }
                placeholder="Ex: — Atendimento Inteligente"
                className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Assuntos Proibidos (nunca falar)</label>
              <input
                type="text"
                value={aiCustomization.forbiddenTopics}
                onChange={(e) =>
                  setAiCustomization((prev) => ({ ...prev, forbiddenTopics: e.target.value }))
                }
                placeholder="Ex: Concorrentes, política, prometer descontos..."
                className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-[var(--muted)] mb-1">
                Exemplos de Diálogo (como você quer que ela responda)
              </label>
              <textarea
                rows={4}
                value={aiCustomization.customExamples}
                onChange={(e) =>
                  setAiCustomization((prev) => ({ ...prev, customExamples: e.target.value }))
                }
                placeholder={'Usuário: Qual o horário?\nIA: Atendemos de segunda a sexta, das 9h às 18h!'}
                className="w-full p-3 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">
                Instruções Extras (Opcional — Prompt Avançado)
              </label>
              <textarea
                rows={4}
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                className="w-full p-3 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              />
            </div>
          </div>

          <LiquidButton onClick={() => handleSaveConfig(false)} disabled={saving} className="w-full">
            <span>{saving ? 'Salvando...' : 'Salvar Personalidade & Estilo'}</span>
          </LiquidButton>
        </AnimatedCard>
      )}

      {/* ABA 3: CONHECIMENTO & FAQ */}
      {activeSubTab === 'conhecimento' && (
        <div className="space-y-6">
          <AnimatedCard className={`p-6 ${cardBg} space-y-3`}>
            <div>
              <h2 className="text-base font-bold">Resumo Geral da Sua Empresa / Comunidade</h2>
              <p className="text-xs text-[var(--muted)]">
                Escreva aqui informações fixas que a IA sempre deve saber (horários, site, regras principais, serviços).
              </p>
            </div>
            <textarea
              rows={4}
              value={knowledgeBase}
              onChange={(e) => setKnowledgeBase(e.target.value)}
              placeholder="Ex: Somos a Loja X, atendemos das 9h às 18h, entregamos em todo o Brasil..."
              className="w-full p-3 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
            />
            <LiquidButton onClick={() => handleSaveConfig(false)} disabled={saving}>
              <span>{saving ? 'Salvando...' : 'Salvar Resumo Geral'}</span>
            </LiquidButton>
          </AnimatedCard>

          <AnimatedCard className={`p-6 ${cardBg} space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">Documentos & Perguntas Frequentes ({ragDocs.length})</h2>
                <p className="text-xs text-[var(--muted)]">
                  Adicione catálogos, tabelas ou FAQs (.txt, .md, .csv). A IA consulta apenas o trecho necessário para responder.
                </p>
              </div>
              <label className="cursor-pointer px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] text-xs font-semibold text-[var(--foreground)] hover:border-[var(--accent)] transition">
                Importar .TXT / .MD / .CSV
                <input type="file" accept=".txt,.md,.csv,text/plain" onChange={handleRagFileUpload} className="hidden" />
              </label>
            </div>

            <form onSubmit={handleCreateRagDoc} className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                value={ragTitle}
                onChange={(e) => setRagTitle(e.target.value)}
                placeholder="Título (ex: Tabela de Preços)"
                className="md:col-span-2 px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
              />
              <select
                value={ragGroupJid}
                onChange={(e) => setRagGroupJid(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
              >
                <option value="">Todos os grupos</option>
                {groups.map((g: any) => (
                  <option key={g.groupJid} value={g.groupJid}>
                    Grupo: {g.name || g.groupJid}
                  </option>
                ))}
              </select>
              <textarea
                value={ragContent}
                onChange={(e) => setRagContent(e.target.value)}
                rows={4}
                placeholder="Cole aqui o texto do FAQ, políticas ou catálogo..."
                className="md:col-span-3 px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
              />
              <div className="md:col-span-3 flex items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--muted)]">{ragContent.length} / 20.000 caracteres</span>
                <RippleButton type="submit" disabled={ragSaving || !ragTitle.trim() || !ragContent.trim()}>
                  {ragSaving ? 'Salvando...' : 'Adicionar Documento'}
                </RippleButton>
              </div>
            </form>

            <div className="space-y-2 pt-2 border-t border-[var(--border)]">
              {ragDocs.length === 0 ? (
                <p className="text-xs text-[var(--muted)] italic py-2">
                  Nenhum documento cadastrado ainda.
                </p>
              ) : (
                ragDocs.map((doc) => {
                  const targetGroup = doc.groupJid ? groups.find((g: any) => g.groupJid === doc.groupJid) : null;
                  return (
                    <div
                      key={doc.id}
                      className="p-3 rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-[var(--foreground)] truncate">{doc.title}</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--accent)]/15 text-[var(--accent)]">
                            {targetGroup ? targetGroup.name : doc.groupJid ? doc.groupJid : 'Global'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              doc.isActive ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'
                            }`}
                          >
                            {doc.isActive ? 'Ativo' : 'Pausado'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--muted)] line-clamp-2">{doc.content}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleRagDoc(doc)}
                          className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-[11px] font-semibold text-[var(--foreground)] hover:border-[var(--accent)] cursor-pointer"
                        >
                          {doc.isActive ? 'Pausar' : 'Ativar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRagDoc(doc.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-rose-500/30 text-[11px] font-semibold text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        >
                          Excluir
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </AnimatedCard>
        </div>
      )}

      {/* ABA 4: TESTAR IA (PLAYGROUND) */}
      {activeSubTab === 'playground' && (
        <AnimatedCard className={`p-6 ${cardBg} flex flex-col h-[600px]`}>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
            <div className="flex items-center gap-2 font-bold">
              <AnimatedIconsax name="cpu" size={20} color="#22d3ee" preset="pulse" active />
              <span>Testar Respostas da {aiName || 'IA'} (Memória Contínua)</span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setActiveSubTab('chaves')}
                className="text-xs text-cyan-400 hover:underline font-semibold cursor-pointer"
              >
                Raio-X &amp; Chaves (03.5)
              </button>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/api/ai/memory/${encodeURIComponent(playGroupJid)}`, { method: 'DELETE' });
                  setPlayHistory([]);
                }}
                className="text-xs text-[var(--muted)] hover:text-rose-400 cursor-pointer"
              >
                Limpar Conversa
              </button>
            </div>
          </div>

          <div className="space-y-2 py-2.5 text-xs border-b border-[var(--border)]">
            <div className="flex flex-wrap gap-3 items-center">
              <select
                value={playGroupJid}
                onChange={(e) => {
                  const jid = e.target.value;
                  setPlayGroupJid(jid);
                  const matched = groups.find((g) => g.groupJid === jid);
                  setPlayPersonaOverride(matched?.config?.aiCustomGroupPersona || '');
                }}
                className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              >
                <option value="playground@g.us">Simulação Geral</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.groupJid}>
                    Grupo: {g.name}
                  </option>
                ))}
              </select>
              <select
                value={playRole}
                onChange={(e) => setPlayRole(e.target.value as any)}
                disabled={playPending}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              >
                <option value="ADMIN">Simular como Admin</option>
                <option value="MEMBER">Simular como Membro</option>
                <option value="OWNER">Simular como Dono</option>
              </select>
              <AnimatedSwitch checked={playPending} onCheckedChange={setPlayPending} label="Simular Membro Novo" />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['Olá! Quem é você?', 'Quais são as regras do grupo?', 'Como posso tirar uma dúvida?'].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setPlayInput(sample)}
                  className="px-2.5 py-1 rounded-full bg-[var(--surface-secondary)] border border-[var(--border)] text-[11px] text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto py-4 space-y-3">
            {playHistory.length === 0 && (
              <div className="text-xs text-[var(--muted)] text-center py-10 space-y-2">
                <TypingText text={`Envie uma mensagem abaixo para testar como ${aiName || 'sua IA'} responde!`} />
              </div>
            )}
            {playHistory.map((m, idx) => (
              <div key={idx} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[85%] p-3 rounded-2xl text-xs whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-emerald-500 text-[var(--accent-foreground)] font-semibold'
                      : 'bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]'
                  }`}
                >
                  {m.text}
                </div>
                {m.meta && (
                  <div
                    className={`mt-1 px-2 py-0.5 rounded-md text-[10px] font-mono inline-flex items-center gap-1 ${
                      m.isFallback
                        ? 'bg-amber-500/12 text-amber-300 border border-amber-500/30'
                        : 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/25'
                    }`}
                  >
                    <AnimatedIconsax name="flash" size={11} />
                    <span>{m.meta}</span>
                  </div>
                )}
                {m.alert && (
                  <div className="mt-1 px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-[11px] text-rose-300">
                    [CHAMADO STAFF] {m.alert}
                  </div>
                )}
                {m.approved && (
                  <div className="mt-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[11px] text-emerald-300">
                    [APRESENTAÇÃO APROVADA] {m.approved}
                  </div>
                )}
              </div>
            ))}
            {playLoading && <div className="text-xs text-[var(--accent)]">{aiName || 'IA'} digitando...</div>}
          </div>

          <form onSubmit={handleSendPlayground} className="flex gap-2 pt-3 border-t border-[var(--border)]">
            <input
              type="text"
              value={playInput}
              onChange={(e) => setPlayInput(e.target.value)}
              placeholder={`Converse com ${aiName || 'sua IA'}...`}
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
            />
            <RippleButton type="submit" disabled={playLoading}>
              <AnimatedIconsax name="send" size={16} />
            </RippleButton>
          </form>
        </AnimatedCard>
      )}

      {/* ABA 5: CHAVES API & CONSUMO */}
      {activeSubTab === 'chaves' && (
        <div className="space-y-6">
          <AnimatedCard className={`p-6 ${cardBg} space-y-4`}>
            <div>
              <h2 className="text-base font-bold">Chave Principal (Google Gemini)</h2>
              <p className="text-xs text-[var(--muted)]">
                Cole sua chave API para a IA funcionar com seus próprios créditos (criptografada com AES-256-GCM).
              </p>
            </div>

            {isImpersonating || apiAccessRestricted ? (
              <div className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--muted)] flex items-center gap-2.5">
                <AnimatedIconsax name="shieldSecurity" size={18} className="text-[var(--accent)] shrink-0" />
                <span>Chave API privada oculta no Modo Administrador.</span>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <input
                  type="password"
                  value={newGeminiKey}
                  onChange={(e) => setNewGeminiKey(e.target.value)}
                  placeholder={hasCustomKey ? 'Cole nova chave AIza... para substituir' : 'Cole sua chave Gemini (AIza...)'}
                  className="flex-1 min-w-[240px] px-3.5 py-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                />
                <RippleButton onClick={() => handleSaveConfig(false)} disabled={saving}>
                  <span>{saving ? 'Salvando...' : 'Salvar Chave'}</span>
                </RippleButton>
                {hasCustomKey && (
                  <RippleButton variant="danger" onClick={() => handleSaveConfig(true)}>
                    <span>Remover Chave</span>
                  </RippleButton>
                )}
              </div>
            )}

            {!isImpersonating && !apiAccessRestricted && (
              <div className="pt-4 border-t border-[var(--border)] space-y-3">
                <div className="text-xs font-bold text-[var(--foreground)]">
                  Outras Chaves (Groq, OpenRouter, OpenAI, Claude, DeepSeek...)
                </div>
                <form onSubmit={handleSaveVaultCredential} className="flex flex-wrap gap-2 text-xs">
                  <select
                    value={vaultProvider}
                    onChange={(e) => setVaultProvider(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
                  >
                    <option value="gemini">Google Gemini</option>
                    <option value="openrouter">OpenRouter</option>
                    <option value="groq">Groq Cloud</option>
                    <option value="mistral">Mistral AI</option>
                    <option value="openai">OpenAI (ChatGPT)</option>
                    <option value="anthropic">Anthropic (Claude)</option>
                    <option value="deepseek">DeepSeek</option>
                    <option value="custom">Custom OpenAI-Compatible</option>
                    <option value="other">Outra API</option>
                  </select>
                  <input
                    type="text"
                    value={vaultLabel}
                    onChange={(e) => setVaultLabel(e.target.value)}
                    placeholder="Nome"
                    className="w-36 px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
                  />
                  <input
                    type="password"
                    value={vaultKey}
                    onChange={(e) => setVaultKey(e.target.value)}
                    placeholder="Cole a chave API secreta..."
                    className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
                  />
                  <RippleButton type="submit" disabled={saving}>
                    <span>Adicionar</span>
                  </RippleButton>
                </form>

                {vaultCredentials.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {vaultCredentials.map((cred) => (
                      <div
                        key={cred.id}
                        className="px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-bold uppercase text-[10px] text-emerald-400 mr-1.5">{cred.provider}</span>
                          <span className="font-semibold text-[var(--foreground)]">{cred.label}</span>
                          <div className="text-[11px] font-mono text-[var(--muted)]">{cred.keyPreview}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteVaultCredential(cred.id)}
                          className="text-rose-400 hover:underline text-[11px] shrink-0 cursor-pointer"
                        >
                          Remover
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </AnimatedCard>

          <AiRouterPanel
            vaultCredentials={vaultCredentials}
            isImpersonating={Boolean(isImpersonating || apiAccessRestricted)}
            onFeedback={setFeedback}
          />

          <AnimatedCard className={`p-5 ${cardBg} space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-bold">
                <AnimatedIconsax name="chart" size={20} className="text-cyan-400" />
                <span>Resumo de Consumo</span>
              </div>
              <select
                value={usageDays}
                onChange={(e) => {
                  const d = Number(e.target.value);
                  setUsageDays(d);
                  void loadUsageBreakdown(d);
                }}
                className="px-3 py-1.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
              >
                <option value={7}>Últimos 7 dias</option>
                <option value={30}>Últimos 30 dias</option>
                <option value={90}>Últimos 90 dias</option>
              </select>
            </div>

            {(usageBreakdown?.totalCalls ?? 0) > 0 || (usageBreakdown?.callsSavedTotal ?? 0) > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                  <div className="text-[var(--muted)]">Chamadas IA</div>
                  <div className="text-lg font-extrabold text-[var(--foreground)]">
                    {(usageBreakdown?.totalCalls ?? 0).toLocaleString('pt-BR')}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                  <div className="text-[var(--muted)]">Tokens Estimados</div>
                  <div className="text-lg font-extrabold text-cyan-400">
                    {(usageBreakdown?.totalEstimatedTokens ?? 0).toLocaleString('pt-BR')}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                  <div className="text-[var(--muted)]">Tokens Economizados (0 Tokens)</div>
                  <div className="text-lg font-extrabold text-emerald-400">
                    {(usageBreakdown?.tokensSavedTotal ?? 0).toLocaleString('pt-BR')}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                  <div className="text-[var(--muted)]">Principal Uso</div>
                  <div className="text-sm font-bold text-emerald-300 mt-1">
                    {usageBreakdown?.byFeature?.[0]
                      ? FEATURE_LABELS[usageBreakdown.byFeature[0].feature] || usageBreakdown.byFeature[0].feature
                      : '-'}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/40 border border-[var(--border)] text-xs text-[var(--muted)]">
                Nenhum consumo registrado nos últimos {usageDays} dias ainda.
              </div>
            )}
          </AnimatedCard>
        </div>
      )}

      {/* ABA 6: NEXUSMIND (MEMÓRIA INDIVIDUAL, ADMINS CROSS-GROUP, MEMES, VOZ PTT & RAG) */}
      {activeSubTab === 'nexusmind' && <NexusMindBrainPanel groups={groups} />}
    </div>
  );
}
