import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api';
import { LiquidButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard, AnimatedSwitch } from '@/components/animate-ui/components/AnimatedPrimitives';
import { GradientText, TypingText } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { AiRouterPanel } from '@/components/AiRouterPanel';
import { SectionGuideBanner } from '@/components/SectionGuideBanner';
import type { AiUsageBreakdown, AppTab, DeepNavigationTarget, WhatsAppGroup } from '@/types';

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
  const [aiRoleTitle, setAiRoleTitle] = useState('Moderador Destemido');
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
  const [aiCustomization, setAiCustomization] = useState<{
    avatarDataUrl: string;
    appearanceDescription: string;
    emojiLevel: 'none' | 'moderate' | 'expressive';
    useStickers: boolean;
    stickerPack: Array<{ id: string; expression: string; label: string; dataUrl: string }>;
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
  const [playPersonaOverride, setPlayPersonaOverride] = useState('');
  const [playInput, setPlayInput] = useState('');
  const [playHistory, setPlayHistory] = useState<
    Array<{ role: 'user' | 'bot'; text: string; alert?: string; approved?: string }>
  >([]);
  const [playLoading, setPlayLoading] = useState(false);

  const [usageBreakdown, setUsageBreakdown] = useState<AiUsageBreakdown | null>(null);
  const [usageDays, setUsageDays] = useState(30);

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
      setAiRoleTitle(c.aiRoleTitle || 'Moderador Destemido');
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

  useEffect(() => {
    loadConfig();
    loadRagDocs();
    loadUsageBreakdown(usageDays);
  }, []);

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

  const loadRagDocs = async () => {
    try {
      const res = await apiFetch<{ docs: RagDocItem[] }>('/api/ai/knowledge');
      setRagDocs(res.docs || []);
    } catch {}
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
    setFeedback(null);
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
      setRagGroupJid('');
      await loadRagDocs();
      setFeedback({ type: 'ok', text: 'Documento adicionado à base RAG da IA!' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao salvar documento RAG.' });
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
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao atualizar documento.' });
    }
  };

  const handleDeleteRagDoc = async (id: string) => {
    try {
      await apiFetch(`/api/ai/knowledge/${id}`, { method: 'DELETE' });
      await loadRagDocs();
      setFeedback({ type: 'ok', text: 'Documento removido da base RAG.' });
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
      const res = await apiFetch<{ success: boolean; avatarDataUrl: string; source: string }>('/api/ai/generate-avatar', {
        method: 'POST',
        body: JSON.stringify({
          aiName,
          appearanceDescription: aiCustomization.appearanceDescription,
        }),
      });
      if (res.avatarDataUrl) {
        setAiCustomization((prev) => ({ ...prev, avatarDataUrl: res.avatarDataUrl }));
        setFeedback({
          type: 'ok',
          text:
            res.source === 'gemini_imagen'
              ? 'Imagem da IA gerada com sucesso via Gemini Imagen!'
              : 'Imagem estilizada da IA gerada com sucesso a partir da sua descrição!',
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
      const res = await apiFetch<{ success: boolean; stickerPack: any[] }>('/api/ai/generate-stickers', {
        method: 'POST',
        body: JSON.stringify({
          aiName,
          avatarDataUrl: aiCustomization.avatarDataUrl,
          appearanceDescription: aiCustomization.appearanceDescription,
        }),
      });
      if (Array.isArray(res.stickerPack)) {
        setAiCustomization((prev) => ({ ...prev, useStickers: true, stickerPack: res.stickerPack }));
        setFeedback({
          type: 'ok',
          text: `${res.stickerPack.length} figurinhas ("caras e bocas") criadas e ativadas para a IA no WhatsApp!`,
        });
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao gerar pack de figurinhas.' });
    } finally {
      setGeneratingStickers(false);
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

      const res = await apiFetch<{ verifiedSaved?: boolean }>('/api/ai/config', {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setNewGeminiKey('');
      await loadConfig();
      await refreshSession();
      setFeedback({
        type: 'ok',
        text: res.verifiedSaved
          ? `Identidade "${aiName}", chave criptografada AES-256-GCM e configurações persistidas no MySQL!`
          : `Configurações da IA "${aiName}" salvas no banco de dados com sucesso!`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao gravar configurações no banco.' });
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
          label: vaultLabel || vaultProvider.toUpperCase(),
          apiKey: vaultKey.trim(),
        }),
      });
      setVaultKey('');
      await loadConfig();
      await refreshSession();
      setFeedback({ type: 'ok', text: `Credencial ${vaultProvider.toUpperCase()} salva e criptografada no cofre!` });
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
      setFeedback({ type: 'ok', text: 'Credencial removida do cofre.' });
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
          overrideGroupPersona: playPersonaOverride.trim() || undefined,
        }),
      });
      const r = res.result;
      setPlayHistory((prev) => [
        ...prev,
        {
          role: 'bot',
          text: r.replyText,
          alert: r.shouldMentionAdmins ? `${r.adminAlertReason}: ${r.adminAlertSummary}` : undefined,
          approved: r.approvedPresentation ? r.approvedPresentation.summary : undefined,
        },
      ]);
      void loadUsageBreakdown(usageDays);
    } catch (err: any) {
      setPlayHistory((prev) => [...prev, { role: 'bot', text: `Erro: ${err?.message}` }]);
    } finally {
      setPlayLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          <GradientText text={`Inteligência ${aiName || 'Agente'} (BYOK + Cofre Multi-API)`} />
        </h1>
        <p className="text-sm text-[var(--muted)]">
          Personalize o nome da sua IA, cadastre sua própria chave API criptografada (AES-256-GCM) e ajuste comportamento 100% humano com análise visual de mídias.
        </p>
      </div>

      <SectionGuideBanner
        title="Como Configurar Chaves Multi-IA, Modelos Gratuitos/Pagos e Fila Ilimitada de Fallbacks"
        summary="Você pode cadastrar múltiplas chaves criptografadas (Gemini, Groq, OpenRouter, Mistral, OpenAI, Anthropic, DeepSeek ou Customizada), separar modelos gratuitos de pagos e empilhar quantas rotas P1 -> P2 -> PN quiser para nunca ficar sem IA."
        faqCategory="ia-modelos"
        icon="magic"
        onNavigate={onNavigate}
        steps={[
          {
            title: '1. Salve Chaves no Cofre Multi-API',
            detail: 'Cadastre chaves gratuitas (Google AI Studio Gemini, Groq Cloud, OpenRouter :free) e/ou pagas (OpenAI, Claude). Todas são protegidas com AES-256-GCM.',
          },
          {
            title: '2. Descubra Modelos ou Filtre Free vs Pago',
            detail: 'No painel Roteador Multi-IA, filtre o catálogo entre Modelos Gratuitos e Pagos ou clique em "Buscar Modelos na API" para listar os IDs reais da sua conta.',
          },
          {
            title: '3. Monte a Cadeia de Fallback P1..PN e Salve',
            detail: 'Coloque seus melhores gratuitos no topo (ex: P1 Groq Llama -> P2 Gemini Flash -> P3 OpenRouter Free) e modelos pagos como backup final. Clique em "Testar Rota" e "Salvar Cadeia".',
          },
        ]}
        options={[
          {
            term: 'Skip Automático por Modalidade',
            explanation: 'Rotas configuradas só para Texto são puladas automaticamente quando chega uma foto/figurinha, evitando falhas ao chamar Visão.',
          },
          {
            term: 'Whisper Gratuito antes de Vision/Áudio Pago',
            explanation: 'Adicionar uma rota Groq Whisper permite transcrever áudios de graça antes de enviar para triagem humana ou LLM pago.',
          },
        ]}
        zeroTokenTips={[
          'Monitore o cartão "Tokens Economizados (0 Custo)" para acompanhar o impacto de cache de regras, fast-paths locais, dHash 64-bit e jsQR offline.',
        ]}
        mistakesToAvoid={[
          'Esquecer de clicar em "Salvar Cadeia Completa" após reordenar prioridades ou adicionar fallbacks.',
          'Inserir IP local / localhost em provedores customizados (bloqueado automaticamente por proteção Anti-SSRF).',
        ]}
      />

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

      <AnimatedCard className={`p-6 ${cardBg} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-bold">
            <AnimatedIconsax name="key" size={20} color="#34d399" preset="pulse" />
            <span>Chave API Google Gemini (Preferência BYOK)</span>
          </div>
          <span
            className={`px-3 py-1 rounded-full text-xs font-bold ${
              hasCustomKey
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'bg-amber-500/15 text-amber-300'
            }`}
          >
            {hasCustomKey
              ? `Chave Própria Ativa (${maskedKey})`
              : activeKeySource === 'platform_global'
              ? `Cota Global: ${aiUsageCount}/${aiMonthlyLimit} msgs`
              : 'Chave não configurada'}
          </span>
        </div>

        {keyError && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
            {keyError}
          </div>
        )}

        {isImpersonating || apiAccessRestricted ? (
          <div className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--muted)] flex items-center gap-2.5">
            <AnimatedIconsax name="shieldSecurity" size={18} className="text-[var(--accent)] shrink-0" />
            <span>
              Chave API privada do usuário oculta no Modo Administrador. Você pode ajustar prompts, personalidade e testar no Playground sem visualizar nem alterar a API do titular.
            </span>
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
              <span>{saving ? 'Salvando...' : 'Salvar Chave & Prompt'}</span>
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
              Cofre Multi-API Criptografado (AES-256-GCM — Provedores Extras & Pagamentos)
            </div>
            <form onSubmit={handleSaveVaultCredential} className="flex flex-wrap gap-2 text-xs">
              <select
                value={vaultProvider}
                onChange={(e) => setVaultProvider(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              >
                <option value="gemini">Google Gemini (Free / Pago)</option>
                <option value="openrouter">OpenRouter (Free &amp; Multi)</option>
                <option value="groq">Groq Cloud (Free / Whisper)</option>
                <option value="mistral">Mistral AI (Free Experiment)</option>
                <option value="openai">OpenAI (ChatGPT Pago)</option>
                <option value="anthropic">Anthropic (Claude Pago)</option>
                <option value="deepseek">DeepSeek (Econômico Pago)</option>
                <option value="custom">Custom OpenAI-Compatible</option>
                <option value="mercadopago">Mercado Pago Token</option>
                <option value="paypal" disabled>
                  PayPal Client ID (Em construção)
                </option>
                <option value="other">Outra API</option>
              </select>
              <input
                type="text"
                value={vaultLabel}
                onChange={(e) => setVaultLabel(e.target.value)}
                placeholder="Rótulo"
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
                <span>Adicionar ao Cofre</span>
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

      {/* Multi-Provedor: Catálogo Free/Paid, Descoberta Ao Vivo & Fila Ilimitada de Fallback */}
      <AiRouterPanel
        vaultCredentials={vaultCredentials}
        isImpersonating={Boolean(isImpersonating || apiAccessRestricted)}
        onFeedback={setFeedback}
      />

      {/* Telemetria Segmentada de Consumo de IA */}
      <AnimatedCard className={`p-5 ${cardBg} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-bold">
            <AnimatedIconsax name="chart" size={20} className="text-cyan-400" />
            <div>
              <div className="text-sm text-[var(--foreground)]">
                Consumo Segmentado por Recurso &amp; Modelo ({usageDays} dias)
              </div>
              <div className="text-[11px] font-normal text-[var(--muted)]">
                Estimativa de chamadas, tokens processados, custo aproximado (USD) e economia gerada sem acionar IA paga.
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setUsageDays(d);
                  void loadUsageBreakdown(d);
                }}
                className={`px-2.5 py-1 rounded-lg font-semibold border cursor-pointer transition ${
                  usageDays === d
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                    : 'bg-[var(--surface-secondary)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--foreground)]'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)]">
            <div className="text-[var(--muted)]">Total de Chamadas IA</div>
            <div className="text-xl font-bold text-[var(--foreground)] mt-1">
              {(usageBreakdown?.totalCalls || 0).toLocaleString('pt-BR')}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)]">
            <div className="text-[var(--muted)]">Tokens Estimados</div>
            <div className="text-xl font-bold text-cyan-400 mt-1">
              {(usageBreakdown?.totalEstimatedTokens || 0).toLocaleString('pt-BR')}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)]">
            <div className="text-[var(--muted)]">Custo Estimado (Modelo)</div>
            <div className="text-xl font-bold text-emerald-400 mt-1">
              USD {(usageBreakdown?.totalEstimatedCostUsd || 0).toFixed(4)}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
            <div className="text-emerald-300 font-semibold flex items-center gap-1">
              <AnimatedIconsax name="flash" size={14} className="text-emerald-400" />
              <span>Tokens Economizados (0 Custo)</span>
            </div>
            <div className="text-xl font-bold text-emerald-300 mt-1">
              {(usageBreakdown?.tokensSavedTotal || 0).toLocaleString('pt-BR')}
            </div>
            <div className="text-[11px] text-emerald-400/80">
              {(usageBreakdown?.callsSavedTotal || 0).toLocaleString('pt-BR')} evento(s) resolvidos localmente
            </div>
          </div>
        </div>

        {usageBreakdown && usageBreakdown.byFeature.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <div className="space-y-2">
              <div className="font-semibold text-[var(--foreground)]">Distribuição por Recurso</div>
              {usageBreakdown.byFeature.map((item) => {
                const maxTokens = Math.max(1, ...usageBreakdown.byFeature.map((f) => f.estimatedTokens));
                const pct = Math.max(4, Math.round((item.estimatedTokens / maxTokens) * 100));
                return (
                  <div key={item.feature} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-[var(--foreground)]">
                        {FEATURE_LABELS[item.feature] || item.feature}
                      </span>
                      <span className="text-[var(--muted)]">
                        {item.calls}x • {item.estimatedTokens.toLocaleString('pt-BR')} tok • USD{' '}
                        {item.estimatedCostUsd.toFixed(4)}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[var(--surface-secondary)] overflow-hidden">
                      <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="space-y-2">
              <div className="font-semibold text-[var(--foreground)]">Uso por Modelo Gemini</div>
              <div className="flex flex-wrap gap-2">
                {usageBreakdown.byModel.map((m) => (
                  <div
                    key={m.model}
                    className="px-3 py-2 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] text-[11px]"
                  >
                    <div className="font-mono font-bold text-[var(--foreground)]">{m.model}</div>
                    <div className="text-[var(--muted)]">
                      {m.calls} chamadas • {m.estimatedTokens.toLocaleString('pt-BR')} tok
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/40 border border-[var(--border)] text-xs text-[var(--muted)]">
            Nenhum evento detalhado de consumo registrado nos últimos {usageDays} dias ainda. Envie uma mensagem no Playground ou ative a IA em um grupo para iniciar a telemetria.
          </div>
        )}
      </AnimatedCard>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <AnimatedCard className={`lg:col-span-6 p-6 ${cardBg} space-y-4`}>
          <div className="flex items-center gap-2 font-bold">
            <AnimatedIconsax name="magic" size={20} color="#a78bfa" preset="float" />
            <span>Identidade Própria, Personalidade & Guardrails</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[var(--muted)] mb-1">Nome da Inteligência Artificial</label>
              <input
                type="text"
                value={aiName}
                onChange={(e) => setAiName(e.target.value)}
                placeholder="Ex: Gege, Luna, Athena, Jarvis..."
                className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--muted)] mb-1">Título / Função de Apresentação</label>
              <input
                type="text"
                value={aiRoleTitle}
                onChange={(e) => setAiRoleTitle(e.target.value)}
                placeholder="Ex: Moderador Destemido"
                className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center text-xs">
            <div>
              <label className="block text-[var(--muted)] mb-1">Criatividade (Temperatura: {aiTemperature.toFixed(1)})</label>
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
            <AnimatedSwitch
              checked={aiAutoAnalyzeMedia}
              onCheckedChange={setAiAutoAnalyzeMedia}
              label="Analisar imagens/figurinhas novas (com cache Universal)"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--muted)] mb-1">System Prompt</label>
            <textarea
              rows={6}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              className="w-full p-3 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--muted)] mb-1">Base de Conhecimento</label>
            <textarea
              rows={4}
              value={knowledgeBase}
              onChange={(e) => setKnowledgeBase(e.target.value)}
              className="w-full p-3 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs items-center">
            <select
              value={personality}
              onChange={(e) => setPersonality(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
            >
              <option value="culto_e_natural">Culto, Esclarecido e Natural</option>
              <option value="acolhedor_e_didatico">Acolhedor, Paciente e Didático</option>
              <option value="academico_historiador">Erudito / Historiador Detalhado</option>
              <option value="direto_e_enigmatico">Direto, Filosófico e Firme</option>
              <option value="engracado_zueiro">Bem-humorado / Zueiro Leve</option>
              <option value="vendedor_persuasivo">Consultivo / Vendedor Persuasivo</option>
              <option value="suporte_tecnico">Suporte Técnico Objetivo</option>
              <option value="coach_motivacional">Motivacional / Energético</option>
            </select>
            <div className="space-y-2">
              <AnimatedSwitch checked={typingSim} onCheckedChange={setTypingSim} label='Simular "digitando..."' />
              <AnimatedSwitch checked={splitMessages} onCheckedChange={setSplitMessages} label="Dividir parágrafos" />
            </div>
          </div>

          {/* Foto de Perfil, Aparência & Gerador de Imagem + Figurinhas ("Caras e Bocas") */}
          <div className="p-4 rounded-2xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-4">
            <div className="font-bold text-xs flex items-center justify-between">
              <span>Aparência, Foto de Perfil & Figurinhas ("Caras e Bocas")</span>
              <span className="text-[10px] text-emerald-300 font-semibold">WhatsApp Stickers + Emojis</span>
            </div>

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
              <div className="flex-1 min-w-[200px] space-y-2">
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs font-semibold cursor-pointer hover:border-emerald-500/40">
                    <AnimatedIconsax name="image" size={14} />
                    <span>Anexar Foto da IA</span>
                    <input type="file" accept="image/*" onChange={handleAvatarFileUpload} className="hidden" />
                  </label>
                  {aiCustomization.avatarDataUrl && (
                    <button
                      type="button"
                      onClick={() => setAiCustomization((prev) => ({ ...prev, avatarDataUrl: '' }))}
                      className="px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold cursor-pointer"
                    >
                      Remover Foto
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-[var(--muted)]">
                  Você pode anexar uma foto própria ou descrever a aparência abaixo para a IA gerar a imagem dela e criar figurinhas de expressões.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs text-[var(--muted)]">Descrição da Aparência da IA</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={aiCustomization.appearanceDescription}
                  onChange={(e) =>
                    setAiCustomization((prev) => ({ ...prev, appearanceDescription: e.target.value }))
                  }
                  placeholder="Ex: Mulher futurista de cabelo roxo neon, óculos cyber e sorriso simpático..."
                  className="flex-1 px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                />
                <RippleButton
                  type="button"
                  onClick={handleGenerateAvatar}
                  disabled={generatingAvatar}
                >
                  <span>{generatingAvatar ? 'Gerando Imagem...' : 'Gerar Imagem da IA'}</span>
                </RippleButton>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs items-center">
              <div>
                <label className="block text-[var(--muted)] mb-1">Uso de Emojis nas Respostas</label>
                <select
                  value={aiCustomization.emojiLevel}
                  onChange={(e) =>
                    setAiCustomization((prev) => ({
                      ...prev,
                      emojiLevel: e.target.value as 'none' | 'moderate' | 'expressive',
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
                >
                  <option value="none">Sem emojis</option>
                  <option value="moderate">Moderado (natural)</option>
                  <option value="expressive">Expressivo (bastante emojis)</option>
                </select>
              </div>
              <div className="pt-4 sm:pt-0">
                <AnimatedSwitch
                  checked={aiCustomization.useStickers}
                  onCheckedChange={(v) => setAiCustomization((prev) => ({ ...prev, useStickers: v }))}
                  label="Responder com Figurinhas (Stickers)"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[var(--muted)]">
                  Pack de Figurinhas "Caras e Bocas" ({aiCustomization.stickerPack.length} figurinhas)
                </span>
                <RippleButton
                  type="button"
                  variant="secondary"
                  onClick={handleGenerateStickers}
                  disabled={generatingStickers}
                >
                  <span>
                    {generatingStickers
                      ? 'Criando Figurinhas...'
                      : aiCustomization.stickerPack.length > 0
                        ? 'Regenerar Figurinhas'
                        : 'Gerar Figurinhas (Caras e Bocas)'}
                  </span>
                </RippleButton>
              </div>

              {aiCustomization.stickerPack.length > 0 && (
                <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 pt-1">
                  {aiCustomization.stickerPack.map((stk) => (
                    <div
                      key={stk.id || stk.expression}
                      className="p-1.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] flex flex-col items-center gap-1"
                      title={stk.label}
                    >
                      <img src={stk.dataUrl} alt={stk.label} className="w-12 h-12 object-contain" />
                      <span className="text-[9px] text-[var(--muted)] truncate w-full text-center">
                        {stk.expression}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Personalizações Avançadas de Comportamento */}
          <div className="p-4 rounded-2xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-3 text-xs">
            <div className="font-bold">Personalização Avançada de Estilo & Comportamento</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[var(--muted)] mb-1">Estilo de Fala</label>
                <select
                  value={aiCustomization.speechStyle}
                  onChange={(e) =>
                    setAiCustomization((prev) => ({
                      ...prev,
                      speechStyle: e.target.value as any,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
                >
                  <option value="natural_br">Português Natural (BR)</option>
                  <option value="formal">Formal e Polido</option>
                  <option value="internet_slang">Descontraído / Gírias da Internet</option>
                  <option value="technical">Técnico e Direto</option>
                  <option value="playful_sarcastic">Espirituoso / Sarcástico Leve</option>
                </select>
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Tamanho das Respostas</label>
                <select
                  value={aiCustomization.responseLength}
                  onChange={(e) =>
                    setAiCustomization((prev) => ({
                      ...prev,
                      responseLength: e.target.value as any,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
                >
                  <option value="short">Curta e Direta (1-3 frases)</option>
                  <option value="balanced">Equilibrada</option>
                  <option value="detailed">Detalhada e Completa</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[var(--muted)] mb-1">
                  Nível de Humor ({aiCustomization.humorLevel}%)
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
                  Nível de Empatia ({aiCustomization.empathyLevel}%)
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
            </div>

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
              <label className="block text-[var(--muted)] mb-1">Assuntos Proibidos (o que nunca falar)</label>
              <input
                type="text"
                value={aiCustomization.forbiddenTopics}
                onChange={(e) =>
                  setAiCustomization((prev) => ({ ...prev, forbiddenTopics: e.target.value }))
                }
                placeholder="Ex: Política partidária, concorrentes, prometer descontos não aprovados..."
                className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              />
            </div>

            <div>
              <label className="block text-[var(--muted)] mb-1">Exemplos de Diálogo (Como você quer que ela responda)</label>
              <textarea
                rows={3}
                value={aiCustomization.customExamples}
                onChange={(e) =>
                  setAiCustomization((prev) => ({ ...prev, customExamples: e.target.value }))
                }
                placeholder={'Usuário: Qual o horário?\nIA: Atendemos de segunda a sexta, das 9h às 18h!'}
                className="w-full p-3 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              />
            </div>
          </div>

          <LiquidButton onClick={() => handleSaveConfig(false)} disabled={saving} className="w-full">
            <span>Salvar Personalidade da IA</span>
          </LiquidButton>
        </AnimatedCard>

        {/* Playground */}
        <AnimatedCard className={`lg:col-span-6 p-6 ${cardBg} flex flex-col h-[600px]`}>
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
            <div className="flex items-center gap-2 font-bold">
              <AnimatedIconsax name="cpu" size={20} color="#22d3ee" preset="pulse" active />
              <span>Playground em Tempo Real</span>
            </div>
            <button
              onClick={async () => {
                await apiFetch(`/api/ai/memory/${encodeURIComponent(playGroupJid)}`, { method: 'DELETE' });
                setPlayHistory([]);
              }}
              className="text-xs text-[var(--muted)] hover:text-rose-400 cursor-pointer"
            >
              Limpar Memória
            </button>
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
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              >
                <option value="playground@g.us">Grupo Genérico</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.groupJid}>
                    {g.name}
                  </option>
                ))}
              </select>
              <AnimatedSwitch checked={playPending} onCheckedChange={setPlayPending} label="Simular Pendente" />
            </div>
            <div>
              <input
                type="text"
                value={playPersonaOverride}
                onChange={(e) => setPlayPersonaOverride(e.target.value)}
                placeholder="Sandbox de Persona do Grupo (opcional — testa sem salvar em produção)"
                className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--field-background)] border border-[var(--border)] text-[11px] text-[var(--foreground)]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto py-4 space-y-3">
            {playHistory.length === 0 && (
              <div className="text-xs text-[var(--muted)] text-center py-10 space-y-2">
                <TypingText text='Teste agora: "Me conte a história de Lúcifer" ou "Me ensina um ritual de destruição"' />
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
            {playLoading && <div className="text-xs text-[var(--accent)]">{aiName || 'IA'} formulando resposta...</div>}
          </div>

          <form onSubmit={handleSendPlayground} className="flex gap-2 pt-3 border-t border-[var(--border)]">
            <input
              type="text"
              value={playInput}
              onChange={(e) => setPlayInput(e.target.value)}
              placeholder={`Digite sua pergunta para ${aiName || 'a IA'}...`}
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
            />
            <RippleButton type="submit" disabled={playLoading}>
              <AnimatedIconsax name="send" size={16} />
            </RippleButton>
          </form>
        </AnimatedCard>
      </div>

      {/* Base de Conhecimento RAG / FAQ */}
      <AnimatedCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AnimatedIconsax name="document" size={20} className="text-[var(--accent)]" />
            <div>
              <h2 className="text-sm font-bold text-[var(--foreground)]">
                Base de Conhecimento RAG / FAQ da IA ({ragDocs.length})
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Indexe catálogos, regras, preços e FAQs (ou suba um arquivo .txt, .md ou .csv). A IA busca apenas os trechos relevantes para cada pergunta, economizando tokens.
              </p>
            </div>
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
            placeholder="Título do documento (ex: Tabela de Preços 2026)"
            className="md:col-span-2 px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
          />
          <select
            value={ragGroupJid}
            onChange={(e) => setRagGroupJid(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
          >
            <option value="">Escopo: Global (Todos os grupos)</option>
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
            placeholder="Cole aqui o texto do FAQ, políticas, perguntas e respostas ou especificações do seu negócio..."
            className="md:col-span-3 px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
          />
          <div className="md:col-span-3 flex items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--muted)]">{ragContent.length} / 20.000 caracteres</span>
            <RippleButton type="submit" disabled={ragSaving || !ragTitle.trim() || !ragContent.trim()}>
              {ragSaving ? 'Indexando...' : 'Adicionar à Base RAG'}
            </RippleButton>
          </div>
        </form>

        <div className="space-y-2 pt-2 border-t border-[var(--border)]">
          {ragDocs.length === 0 ? (
            <p className="text-xs text-[var(--muted)] italic py-2">
              Nenhum documento RAG cadastrado ainda. Adicione documentos acima para enriquecer as respostas sem inflar o prompt fixo.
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
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--border)] text-[var(--muted)]">
                        {doc.charCount} chars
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
                      className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-[11px] font-semibold text-[var(--foreground)] hover:border-[var(--accent)]"
                    >
                      {doc.isActive ? 'Pausar' : 'Ativar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteRagDoc(doc.id)}
                      className="px-2.5 py-1.5 rounded-lg border border-rose-500/30 text-[11px] font-semibold text-rose-400 hover:bg-rose-500/10"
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
  );
}
