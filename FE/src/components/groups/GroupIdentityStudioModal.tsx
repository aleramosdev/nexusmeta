import { useState } from 'react';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedDialog } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import type { WhatsAppGroup } from '@/types';

interface GroupIdentityStudioModalProps {
  group: WhatsAppGroup | null;
  onClose: () => void;
  onUpdated: () => Promise<void> | void;
  onFeedback: (fb: { type: 'ok' | 'err'; text: string }) => void;
}

export function GroupIdentityStudioModal({
  group,
  onClose,
  onUpdated,
  onFeedback,
}: GroupIdentityStudioModalProps) {
  const [studioTab, setStudioTab] = useState<'image' | 'description'>('image');

  // Foto / Capa IA
  const [visualStyle, setVisualStyle] = useState<string>('executive_clean');
  const [imageEngine, setImageEngine] = useState<string>('auto_best');
  const [customPrompt, setCustomPrompt] = useState('');
  const [generatedImg, setGeneratedImg] = useState<string | null>(null);
  const [modelUsed, setModelUsed] = useState<string | null>(null);
  const [imgBusy, setImgBusy] = useState(false);

  // Descrição & Regras
  const [descStyle, setDescStyle] = useState<string>('acolhedor');
  const [descMode, setDescMode] = useState<'ai' | 'local'>('ai');
  const [extraContext, setExtraContext] = useState('');
  const [generatedDesc, setGeneratedDesc] = useState('');
  const [descBusy, setDescBusy] = useState(false);

  if (!group) return null;

  const handleGenerateImage = async (applyToWhatsApp: boolean) => {
    setImgBusy(true);
    try {
      const res = await apiFetch<{
        imageDataUrl: string;
        modelUsed: string;
        appliedToWhatsApp: boolean;
      }>(`/api/groups/${group.id}/generate-image`, {
        method: 'POST',
        body: JSON.stringify({
          customPrompt: customPrompt.trim() || undefined,
          visualStyle,
          imageEngine,
          applyToWhatsApp,
        }),
      });
      setGeneratedImg(res.imageDataUrl);
      setModelUsed(res.modelUsed);
      onFeedback({
        type: 'ok',
        text: res.appliedToWhatsApp
          ? `Capa criada via ${res.modelUsed} e aplicada automaticamente como foto de "${group.name}" no WhatsApp!`
          : `Capa gerada via ${res.modelUsed}! Confira o preview e clique em Aplicar no WhatsApp se gostar.`,
      });
      if (res.appliedToWhatsApp) await onUpdated();
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao gerar capa do grupo.' });
    } finally {
      setImgBusy(false);
    }
  };

  const handleApplyCurrentImage = async () => {
    if (!generatedImg) return;
    setImgBusy(true);
    try {
      await apiFetch(`/api/groups/${group.id}/profile-picture`, {
        method: 'POST',
        body: JSON.stringify({ imageBase64: generatedImg }),
      });
      onFeedback({ type: 'ok', text: `Foto aplicada no WhatsApp para "${group.name}"!` });
      await onUpdated();
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao aplicar foto no grupo.' });
    } finally {
      setImgBusy(false);
    }
  };

  const handleGenerateDescription = async (applyToWhatsApp: boolean) => {
    setDescBusy(true);
    try {
      const res = await apiFetch<{
        description: string;
        source: 'ai' | 'local';
        appliedToWhatsApp: boolean;
      }>(`/api/groups/${group.id}/generate-description`, {
        method: 'POST',
        body: JSON.stringify({
          style: descStyle,
          mode: descMode,
          extraContext: extraContext.trim() || undefined,
          applyToWhatsApp,
        }),
      });
      setGeneratedDesc(res.description || '');
      onFeedback({
        type: 'ok',
        text: res.appliedToWhatsApp
          ? `Descrição gerada (${res.source === 'ai' ? 'IA' : 'Local 0-Tokens'}) e aplicada no WhatsApp!`
          : `Descrição estruturada (${res.source === 'ai' ? 'IA' : 'Local 0-Tokens'})! Revise ou aplique direto no grupo.`,
      });
      if (res.appliedToWhatsApp) await onUpdated();
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao gerar descrição.' });
    } finally {
      setDescBusy(false);
    }
  };

  return (
    <AnimatedDialog
      open={Boolean(group)}
      onClose={onClose}
      title={`Estúdio Criativo — ${group.name}`}
      subtitle="Gere capas em alta definição (Imagen 4 / GPT-Image-1 / Flux) e descrições profissionais com 1 clique."
      icon="magic"
      size="lg"
    >
      <div className="space-y-4 text-xs">
        <div className="flex gap-2 border-b border-[var(--border)] pb-3">
          <button
            type="button"
            onClick={() => setStudioTab('image')}
            className={`px-3.5 py-2 rounded-xl font-bold border transition cursor-pointer inline-flex items-center gap-1.5 ${
              studioTab === 'image'
                ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                : 'bg-[var(--surface-secondary)] text-[var(--muted)] border-[var(--border)]'
            }`}
          >
            <AnimatedIconsax name="image" size={14} />
            <span>Foto / Capa do Grupo (IA)</span>
          </button>
          <button
            type="button"
            onClick={() => setStudioTab('description')}
            className={`px-3.5 py-2 rounded-xl font-bold border transition cursor-pointer inline-flex items-center gap-1.5 ${
              studioTab === 'description'
                ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                : 'bg-[var(--surface-secondary)] text-[var(--muted)] border-[var(--border)]'
            }`}
          >
            <AnimatedIconsax name="document" size={14} />
            <span>Descrição &amp; Regras (IA / 0-Tokens)</span>
          </button>
        </div>

        {studioTab === 'image' ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[var(--muted)] mb-1 font-semibold">Motor de Imagem</label>
                <select
                  value={imageEngine}
                  onChange={(e) => setImageEngine(e.target.value)}
                  className="nwa-input text-xs"
                >
                  <option value="auto_best">Automático (Imagen 4 → Gemini Image → GPT-Image-1 → Flux)</option>
                  <option value="google_imagen_4">Google Imagen 4 (Ultra HD)</option>
                  <option value="google_gemini_image">Google Gemini 2.5 Image</option>
                  <option value="openai_gpt_image">OpenAI GPT-Image-1 / DALL-E 3</option>
                  <option value="flux_pro">Flux Pro (Sem consumir cota)</option>
                </select>
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1 font-semibold">Estilo Visual</label>
                <select
                  value={visualStyle}
                  onChange={(e) => setVisualStyle(e.target.value)}
                  className="nwa-input text-xs"
                >
                  <option value="executive_clean">Emblema Executivo / Corporativo VIP</option>
                  <option value="cyberpunk_neon">Neon Gamer / Cyberpunk Futurista</option>
                  <option value="3d_pixar">3D Estúdio Pixar / Mascote</option>
                  <option value="anime_modern">Anime / Ilustração Moderna</option>
                  <option value="realistic_photo">Fotografia Realista 8K</option>
                  <option value="comic_pop">Pop Art / HQ Vibrante</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[var(--muted)] mb-1 font-semibold">
                Tema / Detalhes da Capa (opcional — se vazio, usa o nome e contexto do grupo):
              </label>
              <textarea
                rows={2}
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                placeholder="Ex: Escudo dourado minimalista com fundo escuro esmeralda simbolizando comunidade premium de networking..."
                className="nwa-input text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <RippleButton type="button" disabled={imgBusy} onClick={() => handleGenerateImage(false)}>
                <AnimatedIconsax name="magic" size={15} spinning={imgBusy} />
                <span>{imgBusy ? 'Gerando Arte...' : 'Gerar Preview da Capa'}</span>
              </RippleButton>
              {generatedImg && group.botIsAdmin && (
                <RippleButton type="button" variant="secondary" disabled={imgBusy} onClick={handleApplyCurrentImage}>
                  <AnimatedIconsax name="tickCircle" size={15} />
                  <span>Aplicar esta Foto no WhatsApp</span>
                </RippleButton>
              )}
            </div>

            {generatedImg && (
              <div className="p-4 rounded-2xl bg-[var(--surface-secondary)] border border-[var(--border)] flex flex-col sm:flex-row items-center gap-4">
                <img
                  src={generatedImg}
                  alt="Preview capa do grupo"
                  className="w-40 h-40 rounded-full object-cover border-2 border-[var(--accent)] shadow-lg shrink-0"
                />
                <div className="space-y-1.5 text-xs">
                  <div className="font-bold text-[var(--foreground)]">Preview Circular (como aparece no WhatsApp)</div>
                  <div className="text-[var(--muted)]">Motor utilizado: <strong>{modelUsed}</strong></div>
                  {!group.botIsAdmin && (
                    <div className="text-amber-400 flex items-center gap-1.5">
                      <AnimatedIconsax name="warning" size={14} className="text-amber-400 shrink-0" />
                      <span>O chip não é Admin neste grupo — você pode baixar a imagem e aplicar manualmente no celular.</span>
                    </div>
                  )}
                  <a
                    href={generatedImg}
                    download={`capa-${group.name.replace(/\W+/g, '-').toLowerCase()}.png`}
                    className="inline-block px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--foreground)] font-semibold hover:border-[var(--accent)]"
                  >
                    Baixar Imagem (.png)
                  </a>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[var(--muted)] mb-1 font-semibold">Estilo da Descrição</label>
                <select
                  value={descStyle}
                  onChange={(e) => setDescStyle(e.target.value)}
                  className="nwa-input text-xs"
                >
                  <option value="acolhedor">Acolhedor &amp; Comunitário</option>
                  <option value="executivo">Executivo &amp; Profissional</option>
                  <option value="divulgacao_links">Divulgação &amp; Troca de Links</option>
                  <option value="vendas">Vendas, Ofertas &amp; Atendimento</option>
                  <option value="gamer_descontraido">Gamer / Resenha &amp; Jogos</option>
                  <option value="comunidade_vip">Área VIP / Mentoria Exclusiva</option>
                </select>
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1 font-semibold">Modo de Geração</label>
                <select
                  value={descMode}
                  onChange={(e) => setDescMode(e.target.value as 'ai' | 'local')}
                  className="nwa-input text-xs"
                >
                  <option value="ai">IA Avançada (Redação personalizada)</option>
                  <option value="local">Motor Local Instantâneo (0 Tokens)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[var(--muted)] mb-1 font-semibold">
                Diferenciais, tema ou regras específicas do grupo:
              </label>
              <textarea
                rows={2}
                value={extraContext}
                onChange={(e) => setExtraContext(e.target.value)}
                placeholder="Ex: Grupo oficial de ofertas diárias de eletrônicos, sem spam de outros vendedores, suporte de 9h às 18h..."
                className="nwa-input text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <RippleButton type="button" disabled={descBusy} onClick={() => handleGenerateDescription(false)}>
                <AnimatedIconsax name="magic" size={15} spinning={descBusy} />
                <span>{descBusy ? 'Escrevendo...' : 'Gerar Preview da Descrição'}</span>
              </RippleButton>
              {group.botIsAdmin && (
                <RippleButton
                  type="button"
                  variant="secondary"
                  disabled={descBusy}
                  onClick={() => handleGenerateDescription(true)}
                >
                  <AnimatedIconsax name="tickCircle" size={15} />
                  <span>Gerar &amp; Aplicar Direto no WhatsApp</span>
                </RippleButton>
              )}
            </div>

            {generatedDesc && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--muted)]">Texto Gerado ({generatedDesc.length} chars):</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(generatedDesc).catch(() => {});
                      onFeedback({ type: 'ok', text: 'Descrição copiada para a área de transferência!' });
                    }}
                    className="text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    Copiar Texto
                  </button>
                </div>
                <textarea
                  rows={8}
                  value={generatedDesc}
                  onChange={(e) => setGeneratedDesc(e.target.value)}
                  className="nwa-input text-xs font-mono leading-relaxed"
                />
              </div>
            )}
          </div>
        )}
      </div>
    </AnimatedDialog>
  );
}
