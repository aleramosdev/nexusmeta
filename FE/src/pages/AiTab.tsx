import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api';
import { LiquidButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard, AnimatedSwitch } from '@/components/animate-ui/components/AnimatedPrimitives';
import { GradientText, TypingText } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { GuideBanner } from '@/components/HelpGuide';
import type { WhatsAppGroup } from '@/types';

export function AiTab() {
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
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [vaultCredentials, setVaultCredentials] = useState<
    Array<{ id: string; provider: string; label: string; keyPreview: string; isActive: boolean }>
  >([]);
  const [vaultProvider, setVaultProvider] = useState('openai');
  const [vaultLabel, setVaultLabel] = useState('Chave Secundária');
  const [vaultKey, setVaultKey] = useState('');

  const [playGroupJid, setPlayGroupJid] = useState('playground@g.us');
  const [playPending, setPlayPending] = useState(false);
  const [playInput, setPlayInput] = useState('');
  const [playHistory, setPlayHistory] = useState<
    Array<{ role: 'user' | 'bot'; text: string; alert?: string; approved?: string }>
  >([]);
  const [playLoading, setPlayLoading] = useState(false);

  const cardBg = 'bg-[var(--surface)] border-[var(--border)]';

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
      setGroups(grpRes.groups || []);
      setVaultCredentials(credRes.credentials || []);
    } catch {}
  };

  useEffect(() => {
    loadConfig();
    loadRagDocs();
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

      <GuideBanner
        title="Como cadastrar sua Chave de Inteligência Artificial (Passo a Passo Simples)"
        summary="No modelo Somente Software do NexusWA, você escolhe e usa sua própria chave de IA (Google Gemini, OpenAI ChatGPT ou Groq). Sua chave é salva criptografada no cofre e nem mesmo o administrador geral do SaaS consegue enxergá-la."
        steps={[
          {
            title: '1. Gere sua Chave Gratuita/Paga',
            detail:
              'Para Google Gemini (recomendado e possui cota gratuita), acesse aistudio.google.com/apikey, clique em "Create API Key" e copie o código que começa com AIza...',
          },
          {
            title: '2. Salve no Cofre abaixo',
            detail:
              'Cole sua chave no campo Google Gemini (ou no Cofre Multi-API para OpenAI/Groq) e clique em Salvar. Depois clique em "Testar no Playground" à direita para conferir se respondeu!',
          },
          {
            title: '3. Dê um Nome e Regras ao Robô',
            detail:
              'Preencha "Nome da Inteligência Artificial" (ex: Bia, Max, Gege) e escreva na Base de Conhecimento tudo o que ela precisa saber sobre seus grupos ou produtos.',
          },
        ]}
        options={[
          {
            term: 'Criatividade (Temperatura 0.0 a 1.0)',
            explanation:
              'Valores menores (0.2) deixam a IA mais séria e exata seguindo regras. Valores maiores (0.7) deixam o papo mais criativo e espontâneo.',
          },
          {
            term: 'Simular Digitação Humana + Quebrar Balões',
            explanation:
              'Em vez de mandar um textão instantâneo com cara de robô, a IA mostra "digitando..." por alguns segundos e divide a resposta em mensagens curtas naturais.',
          },
          {
            term: 'Análise Visual de Mídias',
            explanation:
              'Quando alguém manda imagem ou figurinha inédita (que ainda não está no Banco Universal), a IA analisa o conteúdo uma única vez e guarda o veredito por hash para nunca gastar tokens de novo.',
          },
        ]}
        tip="Nunca compartilhe sua chave API em grupos públicos. Sempre faça um teste no Playground ao lado após salvar!"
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
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI (ChatGPT)</option>
                <option value="groq">Groq Cloud</option>
                <option value="anthropic">Anthropic (Claude)</option>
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
            </select>
            <div className="space-y-2">
              <AnimatedSwitch checked={typingSim} onCheckedChange={setTypingSim} label='Simular "digitando..."' />
              <AnimatedSwitch checked={splitMessages} onCheckedChange={setSplitMessages} label="Dividir parágrafos" />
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

          <div className="flex flex-wrap gap-3 py-2.5 text-xs border-b border-[var(--border)] items-center">
            <select
              value={playGroupJid}
              onChange={(e) => setPlayGroupJid(e.target.value)}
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
