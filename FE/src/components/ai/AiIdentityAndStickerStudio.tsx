import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { apiFetch } from '@/services/api';
import { LiquidButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard, AnimatedSwitch } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax, type IconsaxName } from '@/components/icons/AnimatedIconsax';
import { SPRING_SNAPPY } from '@/components/motion/MotionPrimitives';
import type { WhatsAppGroup } from '@/types';

export interface StudioAvatarHistoryItem {
  id: string;
  dataUrl: string;
  styleUsed: string;
  modelUsed: string;
  source: string;
  promptUsed?: string;
  createdAt: string;
}

export interface StudioStickerItem {
  id: string;
  expression: string;
  label: string;
  tag?: string;
  dataUrl: string;
  layoutStyle?: string;
  stickerSha256?: string;
  audioDataUrl?: string;
  audioMimetype?: string;
  audioText?: string;
  audioFilter?: string;
  audioDurationSec?: number;
}

export interface StudioAudioLinkItem {
  id: string;
  groupJid: string;
  sha256: string;
  title: string;
  transcript: string | null;
  audioMimetype: string;
  durationSec: number;
  voiceFilter: string;
  createdBy: string | null;
  playCount: number;
  createdAt: string;
}

export interface StudioStickerModel {
  id: string;
  label: string;
  shortTag: string;
  category: 'local_free' | 'ai_generative';
  description: string;
  aliases: string[];
  accentColor: string;
}

const VISUAL_STYLE_CARDS: Array<{
  id: string;
  label: string;
  tag: string;
  photographic: boolean;
  icon: IconsaxName;
  accent: string;
}> = [
  { id: 'realistic_photo', label: 'Foto Realista 8K', tag: 'Câmera 85mm', photographic: true, icon: 'camera', accent: '#10b981' },
  { id: 'editorial_fashion', label: 'Editorial Revista', tag: 'Vogue / GQ', photographic: true, icon: 'star', accent: '#f59e0b' },
  { id: 'executive_clean', label: 'Executivo VIP', tag: 'Corporativo', photographic: true, icon: 'crown', accent: '#38bdf8' },
  { id: '3d_pixar', label: '3D Pixar / Disney', tag: 'Animação', photographic: false, icon: 'magic', accent: '#ec4899' },
  { id: 'anime_modern', label: 'Anime Studio', tag: 'Cel-Shading', photographic: false, icon: 'flash', accent: '#6366f1' },
  { id: 'cyberpunk_neon', label: 'Cyberpunk Neon', tag: 'Futurista', photographic: false, icon: 'cpuCharge', accent: '#a855f7' },
  { id: 'dark_fantasy', label: 'Fantasia / Místico', tag: 'Arte AAA', photographic: false, icon: 'moon', accent: '#eab308' },
  { id: 'comic_pop', label: 'HQ / Pop Art', tag: 'Quadrinhos', photographic: false, icon: 'brush', accent: '#ef4444' },
  { id: 'watercolor_art', label: 'Aquarela Digital', tag: 'Pintura', photographic: false, icon: 'image', accent: '#14b8a6' },
  { id: 'minimal_mascot', label: 'Mascote Vetor', tag: 'Marca Limpa', photographic: false, icon: 'shieldTick', accent: '#22c55e' },
];

const QUICK_COMMANDS_GUIDE = [
  { cmd: '!saudio [esquilo|grave|robo] frase', desc: 'Cria Figurinha Falante com voz TTS (ou responda um áudio/vídeo/foto/figurinha)' },
  { cmd: '!s neon / polaroid / meme / chibi', desc: 'Cria figurinha com um dos 12 layouts profissionais (!s modelos para ver todos)' },
  { cmd: '!quote', desc: 'Responde qualquer mensagem de texto e gera balão de citação com foto de perfil' },
  { cmd: '!attp texto', desc: 'Figurinha de texto ANIMADA em RGB Neon pulsando em loop' },
  { cmd: '!fignome MeuPack | MeuAutor', desc: 'Altera o nome do Pacote e Autor (EXIF) de qualquer figurinha respondida' },
  { cmd: '!toimg', desc: 'Extrai qualquer figurinha respondida como imagem PNG em alta definição' },
];

export function AiIdentityAndStickerStudio({
  aiName,
  setAiName,
  aiRoleTitle,
  setAiRoleTitle,
  aiCustomization,
  setAiCustomization,
  groups,
  stickerModels,
  saving,
  onSaveConfig,
  onFeedback,
}: {
  aiName: string;
  setAiName: (v: string) => void;
  aiRoleTitle: string;
  setAiRoleTitle: (v: string) => void;
  aiCustomization: any;
  setAiCustomization: React.Dispatch<React.SetStateAction<any>>;
  groups: WhatsAppGroup[];
  stickerModels: StudioStickerModel[];
  saving: boolean;
  onSaveConfig: (includeKey?: boolean) => Promise<void> | void;
  onFeedback: (fb: { type: 'ok' | 'err'; text: string } | null) => void;
}) {
  const cardBg = 'bg-[var(--surface)] border-[var(--border)]';
  const [generatingAvatar, setGeneratingAvatar] = useState(false);
  const [enhancingDesc, setEnhancingDesc] = useState(false);
  const [applyingWa, setApplyingWa] = useState(false);
  const [lastPromptUsed, setLastPromptUsed] = useState<string>('');
  const [showPromptDetails, setShowPromptDetails] = useState(false);

  const [generatingStickers, setGeneratingStickers] = useState(false);
  const [generatingCustomSticker, setGeneratingCustomSticker] = useState(false);
  const [customExpression, setCustomExpression] = useState('top');
  const [customLayout, setCustomLayout] = useState('die_cut_clean');
  const [customTag, setCustomTag] = useState('APROVADO!');
  const [audioMode, setAudioMode] = useState<'none' | 'tts' | 'upload'>('none');
  const [audioText, setAudioText] = useState('');
  const [audioFilter, setAudioFilter] = useState<'normal' | 'esquilo' | 'grave' | 'robo' | 'rapido' | 'lento'>('normal');
  const [uploadedAudioDataUrl, setUploadedAudioDataUrl] = useState('');
  const [uploadedAudioName, setUploadedAudioName] = useState('');

  const [testGroupJid, setTestGroupJid] = useState('');
  const [sendingStickerId, setSendingStickerId] = useState<string | null>(null);
  const [playingStickerId, setPlayingStickerId] = useState<string | null>(null);
  const [audioLinks, setAudioLinks] = useState<StudioAudioLinkItem[]>([]);
  const [studioTab, setStudioTab] = useState<'pack' | 'audio_links' | 'catalog'>('pack');
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!testGroupJid && groups.length > 0) {
      setTestGroupJid(groups[0].groupJid);
    }
  }, [groups, testGroupJid]);

  const loadAudioLinks = async () => {
    try {
      const res = await apiFetch<{ items: StudioAudioLinkItem[] }>('/api/ai/audio-stickers');
      setAudioLinks(res.items || []);
    } catch {}
  };

  useEffect(() => {
    void loadAudioLinks();
  }, []);

  const handleAvatarFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      onFeedback({ type: 'err', text: 'A foto de perfil da IA deve ter no máximo 4 MB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (dataUrl.startsWith('data:image/')) {
        setAiCustomization((prev: any) => ({ ...prev, avatarDataUrl: dataUrl }));
        onFeedback({ type: 'ok', text: 'Foto anexada! Clique em "Salvar Identidade" ou "Aplicar no WhatsApp".' });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAudioFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2.2 * 1024 * 1024) {
      onFeedback({ type: 'err', text: 'O arquivo de áudio deve ter no máximo 2 MB (recomendado até 15 segundos).' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (dataUrl.includes('base64,')) {
        setUploadedAudioDataUrl(dataUrl);
        setUploadedAudioName(file.name);
        setAudioMode('upload');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleEnhanceDescription = async () => {
    setEnhancingDesc(true);
    onFeedback(null);
    try {
      const res = await apiFetch<{ enhancedDescription: string }>('/api/ai/enhance-avatar-description', {
        method: 'POST',
        body: JSON.stringify({
          aiName,
          aiRoleTitle,
          appearanceDescription: aiCustomization.appearanceDescription || '',
          visualStyle: aiCustomization.visualStyle || 'realistic_photo',
        }),
      });
      if (res.enhancedDescription) {
        setAiCustomization((prev: any) => ({ ...prev, appearanceDescription: res.enhancedDescription }));
        onFeedback({
          type: 'ok',
          text: 'Descrição aprimorada com direção de fotografia/arte! Agora clique em "Gerar Foto de Perfil com IA".',
        });
      }
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Configure uma chave de IA em 03.2 para aprimorar a descrição.' });
    } finally {
      setEnhancingDesc(false);
    }
  };

  const handleGenerateAvatar = async () => {
    if (!String(aiCustomization.appearanceDescription || '').trim()) {
      onFeedback({ type: 'err', text: 'Descreva a aparência da IA antes de gerar a imagem.' });
      return;
    }
    setGeneratingAvatar(true);
    onFeedback(null);
    try {
      const res = await apiFetch<{
        success: boolean;
        avatarDataUrl: string;
        avatarHistory?: StudioAvatarHistoryItem[];
        source: string;
        modelUsed?: string;
        promptUsed?: string;
      }>('/api/ai/generate-avatar', {
        method: 'POST',
        body: JSON.stringify({
          aiName,
          appearanceDescription: aiCustomization.appearanceDescription,
          imageEngine: aiCustomization.imageEngine || 'auto_best',
          visualStyle: aiCustomization.visualStyle || 'realistic_photo',
          framing: aiCustomization.avatarFraming || 'bust',
          lighting: aiCustomization.avatarLighting || 'studio_soft',
          background: aiCustomization.avatarBackground || 'studio_clean',
          negativePrompt: aiCustomization.avatarNegativePrompt || '',
          useAvatarReference: Boolean(aiCustomization.useAvatarReference && aiCustomization.avatarDataUrl),
          referenceImageDataUrl:
            aiCustomization.useAvatarReference && aiCustomization.avatarDataUrl ? aiCustomization.avatarDataUrl : null,
        }),
      });
      if (res.avatarDataUrl) {
        setAiCustomization((prev: any) => ({
          ...prev,
          avatarDataUrl: res.avatarDataUrl,
          avatarHistory: res.avatarHistory || prev.avatarHistory || [],
        }));
        if (res.promptUsed) setLastPromptUsed(res.promptUsed);
        onFeedback({
          type: 'ok',
          text: `Retrato criado em alta definição via ${res.modelUsed || res.source}! Você já pode aplicar no WhatsApp ou gerar o pack de figurinhas.`,
        });
      }
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao gerar imagem da IA.' });
    } finally {
      setGeneratingAvatar(false);
    }
  };

  const handleApplyToWhatsApp = async () => {
    if (!aiCustomization.avatarDataUrl) return;
    setApplyingWa(true);
    onFeedback(null);
    try {
      const res = await apiFetch<{ updatedInstances: string[] }>('/api/ai/apply-avatar-whatsapp', {
        method: 'POST',
        body: JSON.stringify({ avatarDataUrl: aiCustomization.avatarDataUrl }),
      });
      onFeedback({
        type: 'ok',
        text: `Foto de perfil aplicada ao vivo no WhatsApp (${(res.updatedInstances || []).join(', ')})!`,
      });
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao aplicar foto no WhatsApp.' });
    } finally {
      setApplyingWa(false);
    }
  };

  const handleDownloadDataUrl = (dataUrl: string, filename: string) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleGeneratePack = async () => {
    setGeneratingStickers(true);
    onFeedback(null);
    try {
      const res = await apiFetch<{ stickerPack: StudioStickerItem[]; visualAnalysis?: any }>('/api/ai/generate-stickers', {
        method: 'POST',
        body: JSON.stringify({
          aiName,
          avatarDataUrl: aiCustomization.avatarDataUrl,
          appearanceDescription: aiCustomization.appearanceDescription,
          stickerMode: aiCustomization.stickerMode || 'photo_badge_studio',
          layoutStyle: aiCustomization.stickerLayoutStyle || 'die_cut_clean',
          packName: aiCustomization.stickerPackName || `${aiName} Studio`,
          authorName: aiCustomization.stickerAuthorName || aiName,
        }),
      });
      if (Array.isArray(res.stickerPack)) {
        setAiCustomization((prev: any) => ({
          ...prev,
          useStickers: true,
          stickerPack: res.stickerPack,
          visualAnalysis: res.visualAnalysis || prev.visualAnalysis,
        }));
        setStudioTab('pack');
        onFeedback({
          type: 'ok',
          text: `${res.stickerPack.length} figurinhas criadas no layout selecionado com créditos EXIF configurados!`,
        });
      }
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao gerar pack de figurinhas.' });
    } finally {
      setGeneratingStickers(false);
    }
  };

  const handleCreateCustomSticker = async () => {
    if (!customTag.trim()) {
      onFeedback({ type: 'err', text: 'Digite o texto/legenda da figurinha.' });
      return;
    }
    if (audioMode === 'upload' && !uploadedAudioDataUrl) {
      onFeedback({ type: 'err', text: 'Anexe um arquivo de áudio (MP3/OGG/WAV) ou troque para Voz TTS.' });
      return;
    }
    setGeneratingCustomSticker(true);
    onFeedback(null);
    try {
      const res = await apiFetch<{ sticker: StudioStickerItem; stickerPack: StudioStickerItem[] }>(
        '/api/ai/generate-custom-sticker',
        {
          method: 'POST',
          body: JSON.stringify({
            aiName,
            avatarDataUrl: aiCustomization.avatarDataUrl,
            appearanceDescription: aiCustomization.appearanceDescription,
            expression: customExpression,
            customTag: customTag.trim(),
            stickerMode: aiCustomization.stickerMode || 'photo_badge_studio',
            layoutStyle: customLayout,
            packName: aiCustomization.stickerPackName || `${aiName} Studio`,
            authorName: aiCustomization.stickerAuthorName || aiName,
            audioMode,
            audioText: audioMode === 'tts' ? audioText.trim() || customTag.trim() : undefined,
            audioFilter,
            audioDataUrl: audioMode === 'upload' ? uploadedAudioDataUrl : undefined,
          }),
        }
      );
      if (Array.isArray(res.stickerPack)) {
        setAiCustomization((prev: any) => ({
          ...prev,
          useStickers: true,
          stickerPack: res.stickerPack,
        }));
        setStudioTab('pack');
        if (audioMode !== 'none') {
          void loadAudioLinks();
        }
        onFeedback({
          type: 'ok',
          text:
            audioMode !== 'none'
              ? `Figurinha Falante "${customTag.trim()}" criada com áudio vinculado! Ao enviar no WhatsApp, o som toca automaticamente.`
              : `Figurinha "${customTag.trim()}" adicionada ao pack da IA!`,
        });
      }
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao criar figurinha personalizada.' });
    } finally {
      setGeneratingCustomSticker(false);
    }
  };

  const handleDeleteSticker = async (id: string) => {
    try {
      const res = await apiFetch<{ stickerPack: StudioStickerItem[] }>(`/api/ai/stickers/${id}`, {
        method: 'DELETE',
      });
      setAiCustomization((prev: any) => ({ ...prev, stickerPack: res.stickerPack || [] }));
      void loadAudioLinks();
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao remover figurinha.' });
    }
  };

  const handleSendStickerTest = async (stickerId: string, hasAudio: boolean) => {
    if (!testGroupJid) {
      onFeedback({ type: 'err', text: 'Selecione um grupo acima para testar o envio ao vivo.' });
      return;
    }
    setSendingStickerId(stickerId);
    onFeedback(null);
    try {
      const res = await apiFetch<{ audioSent: boolean }>('/api/ai/send-sticker-to-group', {
        method: 'POST',
        body: JSON.stringify({ groupJid: testGroupJid, stickerId, includeAudio: hasAudio }),
      });
      onFeedback({
        type: 'ok',
        text: res.audioSent
          ? 'Figurinha + Áudio PTT enviados ao vivo no grupo selecionado!'
          : 'Figurinha enviada ao vivo no grupo selecionado!',
      });
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao enviar figurinha para o grupo.' });
    } finally {
      setSendingStickerId(null);
    }
  };

  const handlePlayStickerAudio = (stk: StudioStickerItem) => {
    if (!stk.audioDataUrl) return;
    if (playingStickerId === stk.id && audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      setPlayingStickerId(null);
      return;
    }
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
    }
    const audio = new Audio(stk.audioDataUrl);
    audioPlayerRef.current = audio;
    setPlayingStickerId(stk.id);
    audio.onended = () => setPlayingStickerId(null);
    audio.onerror = () => setPlayingStickerId(null);
    void audio.play().catch(() => setPlayingStickerId(null));
  };

  const handleDeleteAudioLink = async (id: string) => {
    try {
      await apiFetch(`/api/ai/audio-stickers/${id}`, { method: 'DELETE' });
      setAudioLinks((prev) => prev.filter((item) => item.id !== id));
    } catch {}
  };

  const avatarHistory: StudioAvatarHistoryItem[] = Array.isArray(aiCustomization.avatarHistory)
    ? aiCustomization.avatarHistory
    : [];
  const stickerPack: StudioStickerItem[] = Array.isArray(aiCustomization.stickerPack)
    ? aiCustomization.stickerPack
    : [];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* COLUNA ESQUERDA (6): ESTÚDIO DE PERFIL & RETRATO REALISTA DA IA */}
      <AnimatedCard className={`xl:col-span-6 p-5 sm:p-6 ${cardBg} space-y-5`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <AnimatedIconsax name="camera" size={18} className="text-[var(--accent)]" variant="Bulk" />
              <span>Estúdio de Perfil &amp; Foto da IA</span>
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Diretor de arte inteligente: traduz sua descrição para inglês técnico sem inventar robôs e gera retratos fiéis ao estilo escolhido.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-[var(--muted)] mb-1">Nome da IA</label>
            <input
              type="text"
              value={aiName}
              onChange={(e) => setAiName(e.target.value)}
              placeholder="Ex: Gege, Luna, Atlas..."
              className="w-full px-3 py-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--muted)] mb-1">Função / Cargo dela</label>
            <input
              type="text"
              value={aiRoleTitle}
              onChange={(e) => setAiRoleTitle(e.target.value)}
              placeholder="Ex: Moderador Destemido, Mentora VIP..."
              className="w-full px-3 py-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
            />
          </div>
        </div>

        {/* Preview em Destaque + Ações WhatsApp */}
        <div className="p-4 rounded-2xl bg-[var(--surface-secondary)]/65 border border-[var(--border)] space-y-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="relative w-24 h-24 rounded-full border-2 border-[var(--accent)]/50 bg-[var(--field-background)] overflow-hidden flex items-center justify-center shrink-0 shadow-md">
              {aiCustomization.avatarDataUrl ? (
                <img
                  src={aiCustomization.avatarDataUrl}
                  alt={aiName || 'Avatar IA'}
                  className="w-full h-full object-cover"
                />
              ) : (
                <AnimatedIconsax name="camera" size={30} className="text-[var(--muted)]" />
              )}
            </div>
            <div className="flex-1 min-w-[200px] space-y-2.5">
              <div>
                <div className="text-xs font-bold text-[var(--foreground)]">Foto Oficial do Perfil</div>
                <div className="text-[11px] text-[var(--muted)]">
                  Preview circular exatamente como aparece no WhatsApp.
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs font-semibold cursor-pointer hover:border-[var(--accent)]/50 transition">
                  <AnimatedIconsax name="image" size={14} />
                  <span>Anexar Foto</span>
                  <input type="file" accept="image/*" onChange={handleAvatarFileUpload} className="hidden" />
                </label>
                {aiCustomization.avatarDataUrl && (
                  <>
                    <button
                      type="button"
                      disabled={applyingWa}
                      onClick={() => void handleApplyToWhatsApp()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-semibold cursor-pointer hover:bg-emerald-500/25 disabled:opacity-50 transition"
                    >
                      <AnimatedIconsax name="mobile" size={14} spinning={applyingWa} />
                      <span>{applyingWa ? 'Aplicando...' : 'Aplicar no WhatsApp'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadDataUrl(aiCustomization.avatarDataUrl, `${aiName || 'avatar'}-ia.png`)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs font-semibold cursor-pointer hover:border-[var(--accent)]/40"
                      title="Baixar PNG"
                    >
                      <AnimatedIconsax name="download" size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setAiCustomization((prev: any) => ({ ...prev, avatarDataUrl: '' }))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-500/12 border border-rose-500/30 text-rose-300 text-xs font-semibold cursor-pointer"
                      title="Remover Foto"
                    >
                      <AnimatedIconsax name="trash" size={13} />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Seletor Visual de 10 Estilos */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[var(--foreground)]">Estilo Visual &amp; Estética (10 Modelos)</label>
              <span className="text-[10px] text-[var(--muted)]">Escolha fotografia real ou arte</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {VISUAL_STYLE_CARDS.map((st) => {
                const active = (aiCustomization.visualStyle || 'realistic_photo') === st.id;
                return (
                  <motion.button
                    key={st.id}
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    transition={SPRING_SNAPPY}
                    onClick={() => setAiCustomization((prev: any) => ({ ...prev, visualStyle: st.id }))}
                    className={`p-2 rounded-xl border text-left cursor-pointer transition-colors space-y-1 ${
                      active
                        ? 'bg-[var(--accent)]/14 border-[var(--accent)] text-[var(--foreground)] shadow-xs'
                        : 'bg-[var(--field-background)] border-[var(--border)] text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--foreground)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: st.accent }}
                      />
                      <AnimatedIconsax name={st.icon} size={13} className={active ? 'text-[var(--accent)]' : ''} />
                    </div>
                    <div className="text-[11px] font-bold leading-tight truncate">{st.label}</div>
                    <div className="text-[9px] opacity-75 truncate">{st.tag}</div>
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* Direção de Câmera, Iluminação, Cenário e Motor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div>
              <label className="block text-[11px] text-[var(--muted)] mb-1">Motor de Imagem IA</label>
              <select
                value={aiCustomization.imageEngine || 'auto_best'}
                onChange={(e) => setAiCustomization((prev: any) => ({ ...prev, imageEngine: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              >
                <option value="auto_best">Automático (Gemini Image → OpenAI → OpenRouter → Flux)</option>
                <option value="google_gemini_image">Google Gemini Native Image (2.5 / 3.1 Flash Image)</option>
                <option value="google_imagen_4">Google Imagen 4 / 3 (Faturamento Google)</option>
                <option value="openai_gpt_image">OpenAI GPT-Image-1 (Cofre 03.2)</option>
                <option value="openai_dalle3">OpenAI DALL-E 3 HD (Cofre 03.2)</option>
                <option value="openrouter_image">OpenRouter Image (Gemini / GPT / Flux 2 Pro)</option>
                <option value="flux_pro">Pollinations Flux 2026</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[var(--muted)] mb-1">Enquadramento</label>
              <select
                value={aiCustomization.avatarFraming || 'bust'}
                onChange={(e) => setAiCustomization((prev: any) => ({ ...prev, avatarFraming: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              >
                <option value="bust">Busto / Ombros (Ideal WhatsApp)</option>
                <option value="closeup">Close no Rosto</option>
                <option value="half_body">Meio Corpo</option>
                <option value="cinematic_wide">Cinemático com Ambiente</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[var(--muted)] mb-1">Iluminação</label>
              <select
                value={aiCustomization.avatarLighting || 'studio_soft'}
                onChange={(e) => setAiCustomization((prev: any) => ({ ...prev, avatarLighting: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              >
                <option value="studio_soft">Estúdio Suave Profissional</option>
                <option value="golden_hour">Pôr do Sol Dourado</option>
                <option value="neon_rim">Neon / Rim Light</option>
                <option value="dramatic_chiaroscuro">Dramática / Sombria</option>
                <option value="natural_daylight">Luz Natural do Dia</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[var(--muted)] mb-1">Cenário / Fundo</label>
              <select
                value={aiCustomization.avatarBackground || 'studio_clean'}
                onChange={(e) => setAiCustomization((prev: any) => ({ ...prev, avatarBackground: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              >
                <option value="studio_clean">Estúdio Neutro / Bokeh</option>
                <option value="urban_night">Cidade à Noite</option>
                <option value="nature_mystic">Natureza / Místico</option>
                <option value="office_luxury">Escritório / Lounge VIP</option>
                <option value="neon_abstract">Abstrato Neon Dark</option>
                <option value="custom">Conforme minha descrição</option>
              </select>
            </div>
          </div>

          {/* Descrição + Botão Melhorar com IA */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[var(--foreground)]">
                Descreva a aparência da sua IA (em Português):
              </label>
              <button
                type="button"
                disabled={enhancingDesc}
                onClick={() => void handleEnhanceDescription()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--accent)]/12 border border-[var(--accent)]/35 text-[var(--accent)] text-[11px] font-bold cursor-pointer hover:bg-[var(--accent)]/20 disabled:opacity-50"
              >
                <AnimatedIconsax name="magic" size={12} spinning={enhancingDesc} />
                <span>{enhancingDesc ? 'Aprimorando...' : 'Melhorar Descrição com IA'}</span>
              </button>
            </div>
            <textarea
              rows={3}
              value={aiCustomization.appearanceDescription || ''}
              onChange={(e) => setAiCustomization((prev: any) => ({ ...prev, appearanceDescription: e.target.value }))}
              placeholder="Ex: Homem brasileiro de 32 anos, barba aparada, olhos castanhos marcantes, jaqueta de couro preta fosca, expressão confiante e olhar sereno..."
              className="w-full p-3 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
            />
          </div>

          {/* Prompt Negativo + Referência Visual */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <div>
              <label className="block text-[11px] text-[var(--muted)] mb-1">Evitar na imagem (Prompt Negativo)</label>
              <input
                type="text"
                value={aiCustomization.avatarNegativePrompt || ''}
                onChange={(e) => setAiCustomization((prev: any) => ({ ...prev, avatarNegativePrompt: e.target.value }))}
                placeholder="Ex: texto, marca d'água, robô, pele plástica..."
                className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[11px] text-[var(--foreground)]"
              />
            </div>
            <div className="pt-1 sm:pt-4">
              <AnimatedSwitch
                checked={Boolean(aiCustomization.useAvatarReference)}
                onCheckedChange={(v) => setAiCustomization((prev: any) => ({ ...prev, useAvatarReference: v }))}
                label="Usar foto atual como referência"
                description="Mantém o rosto/base ao regenerar"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <RippleButton type="button" onClick={handleGenerateAvatar} disabled={generatingAvatar} className="flex-1">
              <AnimatedIconsax name="magic" size={15} spinning={generatingAvatar} />
              <span>{generatingAvatar ? 'Dirigindo Arte e Gerando Retrato...' : 'Gerar Foto de Perfil com IA'}</span>
            </RippleButton>
            {lastPromptUsed && (
              <button
                type="button"
                onClick={() => setShowPromptDetails((v) => !v)}
                className="px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[11px] font-semibold text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
              >
                {showPromptDetails ? 'Ocultar Prompt' : 'Ver Prompt'}
              </button>
            )}
          </div>

          {showPromptDetails && lastPromptUsed && (
            <div className="p-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[11px] font-mono text-[var(--muted)] break-words">
              {lastPromptUsed}
            </div>
          )}

          {/* Galeria de Histórico de Fotos Geradas */}
          {avatarHistory.length > 0 && (
            <div className="pt-2 border-t border-[var(--border)] space-y-2">
              <div className="text-[11px] font-bold text-[var(--muted)]">
                Histórico de Retratos Gerados (clique para ativar)
              </div>
              <div className="grid grid-cols-6 gap-2">
                {avatarHistory.map((item) => {
                  const selected = aiCustomization.avatarDataUrl === item.dataUrl;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setAiCustomization((prev: any) => ({ ...prev, avatarDataUrl: item.dataUrl }))}
                      title={`${item.styleUsed} · ${item.modelUsed}`}
                      className={`aspect-square rounded-xl overflow-hidden border-2 cursor-pointer transition ${
                        selected ? 'border-[var(--accent)] scale-[1.03]' : 'border-[var(--border)] opacity-80 hover:opacity-100'
                      }`}
                    >
                      <img src={item.dataUrl} alt={item.styleUsed} className="w-full h-full object-cover" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <LiquidButton onClick={() => onSaveConfig(false)} disabled={saving} className="w-full">
          <span>{saving ? 'Salvando...' : 'Salvar Identidade da IA'}</span>
        </LiquidButton>
      </AnimatedCard>

      {/* COLUNA DIREITA (6): ESTÚDIO DE FIGURINHAS & FIGURINHAS FALANTES COM ÁUDIO */}
      <AnimatedCard className={`xl:col-span-6 p-5 sm:p-6 ${cardBg} space-y-5`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <AnimatedIconsax name="magic" size={18} className="text-[var(--accent)]" variant="Bulk" />
              <span>Estúdio de Figurinhas &amp; Figurinhas Falantes</span>
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Crie figurinhas personalizadas em 12 layouts, acople áudio/voz com filtros e dispare ao vivo nos grupos.
            </p>
          </div>
          <span
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
              aiCustomization.avatarDataUrl
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/35'
            }`}
          >
            {aiCustomization.avatarDataUrl ? 'Base: Foto Ativa' : 'Gere ou anexe uma foto'}
          </span>
        </div>

        {/* Configurações EXIF + Reações */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Nome do Pack (EXIF)</label>
            <input
              type="text"
              value={aiCustomization.stickerPackName || ''}
              onChange={(e) => setAiCustomization((prev: any) => ({ ...prev, stickerPackName: e.target.value }))}
              placeholder="Ex: NexusWA Studio"
              className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Autor do Pack (EXIF)</label>
            <input
              type="text"
              value={aiCustomization.stickerAuthorName || ''}
              onChange={(e) => setAiCustomization((prev: any) => ({ ...prev, stickerAuthorName: e.target.value }))}
              placeholder="Ex: Gege IA"
              className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Uso de Emojis pela IA</label>
            <select
              value={aiCustomization.emojiLevel}
              onChange={(e) => setAiCustomization((prev: any) => ({ ...prev, emojiLevel: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
            >
              <option value="none">Sem emojis</option>
              <option value="moderate">Moderado</option>
              <option value="expressive">Expressivo</option>
            </select>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[var(--surface-secondary)]/65 border border-[var(--border)] space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <AnimatedSwitch
              checked={Boolean(aiCustomization.useStickers)}
              onCheckedChange={(v) => setAiCustomization((prev: any) => ({ ...prev, useStickers: v }))}
              label="Enviar Figurinhas de reação da IA (+ áudio acoplado)"
            />
          </div>

          {/* Gerador de Pack Completo (8 Expressões) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-[var(--muted)] mb-1">Layout Visual do Pack</label>
              <select
                value={aiCustomization.stickerLayoutStyle || 'die_cut_clean'}
                onChange={(e) => setAiCustomization((prev: any) => ({ ...prev, stickerLayoutStyle: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              >
                <option value="die_cut_clean">Clássico Die-Cut com Selo</option>
                <option value="neon_cyber">Moldura Neon Gamer</option>
                <option value="minimal_badge">Selo Redondo VIP</option>
                <option value="polaroid_retro">Polaroid Retrô</option>
                <option value="meme_impact">Meme Impact Clássico</option>
                <option value="spotify_music">Card Player Musical</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[var(--muted)] mb-1">Motor de Criação do Pack</label>
              <select
                value={aiCustomization.stickerMode || 'photo_badge_studio'}
                onChange={(e) => setAiCustomization((prev: any) => ({ ...prev, stickerMode: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              >
                <option value="photo_badge_studio">Fiel à Foto Padrão (Instantâneo · 0 Tokens)</option>
                <option value="ai_character_variations">Variações de Expressão por IA (Gemini Vision + Image)</option>
              </select>
            </div>
          </div>

          <RippleButton type="button" onClick={handleGeneratePack} disabled={generatingStickers} className="w-full">
            <AnimatedIconsax name="magic" size={15} spinning={generatingStickers} />
            <span>
              {generatingStickers
                ? 'Analisando Foto e Montando Pack de 8 Expressões...'
                : stickerPack.length > 0
                  ? 'Recriar Pack Completo (8 Expressões)'
                  : 'Analisar Foto de Perfil & Criar Pack (8 Expressões)'}
            </span>
          </RippleButton>

          {/* CRIADOR AVANÇADO DE FIGURINHA PERSONALIZADA + ÁUDIO FALANTE */}
          <div className="pt-3 border-t border-[var(--border)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--foreground)] flex items-center gap-1.5">
                <AnimatedIconsax name="microphone" size={14} className="text-[var(--accent)]" />
                <span>Criar Figurinha Personalizada (com Áudio Falante Opcional)</span>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={customLayout}
                onChange={(e) => setCustomLayout(e.target.value)}
                className="px-2.5 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
              >
                <option value="die_cut_clean">Clássico Die-Cut</option>
                <option value="neon_cyber">Moldura Neon Gamer</option>
                <option value="polaroid_retro">Polaroid Retrô</option>
                <option value="minimal_badge">Selo Redondo VIP</option>
                <option value="meme_impact">Meme Impact (Topo|Base)</option>
                <option value="audio_wave">Card Onda Sonora (Áudio)</option>
                <option value="spotify_music">Card Música (Título|Artista)</option>
              </select>
              <select
                value={customExpression}
                onChange={(e) => setCustomExpression(e.target.value)}
                className="px-2.5 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
              >
                <option value="top">Top / Aprovado</option>
                <option value="feliz">Feliz / Rindo</option>
                <option value="zueira">Zueira / Piscando</option>
                <option value="pensativa">Pensativa</option>
                <option value="surpresa">Surpresa / Choque</option>
                <option value="brava">Brava / Regra</option>
                <option value="amor">Amor / Carinho</option>
                <option value="triste">Triste</option>
              </select>
              <input
                type="text"
                maxLength={26}
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value)}
                placeholder="Legenda: EX: BOM DIA!"
                className="px-2.5 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
              />
            </div>

            {/* Acoplamento de Áudio (Sem Áudio | Voz TTS + Filtro | Upload MP3/OGG) */}
            <div className="p-3 rounded-xl bg-[var(--field-background)] border border-[var(--border)] space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'none', label: 'Sem Áudio', icon: 'volumeSlash' },
                    { id: 'tts', label: 'Voz Falada (TTS)', icon: 'volumeHigh' },
                    { id: 'upload', label: 'Anexar MP3 / OGG', icon: 'microphone' },
                  ] as Array<{ id: 'none' | 'tts' | 'upload'; label: string; icon: IconsaxName }>
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setAudioMode(m.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer border transition ${
                      audioMode === m.id
                        ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--accent)]'
                        : 'bg-[var(--surface-secondary)] border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    <AnimatedIconsax name={m.icon} size={13} />
                    <span>{m.label}</span>
                  </button>
                ))}
              </div>

              {audioMode === 'tts' && (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    maxLength={220}
                    value={audioText}
                    onChange={(e) => setAudioText(e.target.value)}
                    placeholder="O que a figurinha vai falar no áudio? (Ex: Respeita o ADM que chegou no grupo!)"
                    className="sm:col-span-8 px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                  />
                  <select
                    value={audioFilter}
                    onChange={(e) => setAudioFilter(e.target.value as any)}
                    className="sm:col-span-4 px-2.5 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                  >
                    <option value="normal">Voz Normal</option>
                    <option value="esquilo">Filtro Esquilo</option>
                    <option value="grave">Filtro Grave / Épico</option>
                    <option value="robo">Filtro Robô</option>
                    <option value="rapido">Acelerado (1.35x)</option>
                    <option value="lento">Lento / Dramático</option>
                  </select>
                </div>
              )}

              {audioMode === 'upload' && (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-xs font-semibold cursor-pointer hover:border-[var(--accent)]/40">
                    <AnimatedIconsax name="microphone" size={14} className="text-[var(--accent)]" />
                    <span>{uploadedAudioName || 'Escolher arquivo MP3 / OGG / WAV'}</span>
                    <input type="file" accept="audio/*" onChange={handleAudioFileUpload} className="hidden" />
                  </label>
                  <select
                    value={audioFilter}
                    onChange={(e) => setAudioFilter(e.target.value as any)}
                    className="px-2.5 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                  >
                    <option value="normal">Som Original</option>
                    <option value="esquilo">Filtro Esquilo</option>
                    <option value="grave">Filtro Grave</option>
                    <option value="robo">Filtro Robô</option>
                    <option value="rapido">Acelerado</option>
                    <option value="lento">Lento</option>
                  </select>
                </div>
              )}
            </div>

            <RippleButton
              type="button"
              variant="secondary"
              onClick={handleCreateCustomSticker}
              disabled={generatingCustomSticker}
              className="w-full"
            >
              <AnimatedIconsax name="add" size={14} spinning={generatingCustomSticker} />
              <span>
                {generatingCustomSticker
                  ? 'Renderizando Figurinha & Áudio...'
                  : audioMode !== 'none'
                    ? 'Criar Figurinha Falante (com Áudio Vinculado)'
                    : 'Adicionar Figurinha ao Pack'}
              </span>
            </RippleButton>
          </div>

          {/* ABAS INTERNAS DO ESTÚDIO: PACK DA IA | FIGURINHAS FALANTES | 12 MODELOS & COMANDOS */}
          <div className="pt-3 border-t border-[var(--border)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex p-0.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] gap-0.5">
                {(
                  [
                    { id: 'pack', label: `Pack da IA (${stickerPack.length})` },
                    { id: 'audio_links', label: `Falantes (${audioLinks.length})` },
                    { id: 'catalog', label: `12 Modelos & Comandos` },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setStudioTab(t.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                      studioTab === t.id
                        ? 'bg-[var(--surface)] text-[var(--accent)] border border-[var(--border)]'
                        : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {studioTab === 'pack' && groups.length > 0 && (
                <select
                  value={testGroupJid}
                  onChange={(e) => setTestGroupJid(e.target.value)}
                  className="max-w-[190px] px-2 py-1 rounded-lg bg-[var(--field-background)] border border-[var(--border)] text-[10px] text-[var(--foreground)] truncate"
                  title="Grupo para disparar teste ao vivo"
                >
                  {groups.map((g) => (
                    <option key={g.groupJid} value={g.groupJid}>
                      Testar em: {g.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {studioTab === 'pack' && (
              stickerPack.length === 0 ? (
                <div className="p-6 rounded-xl bg-[var(--field-background)] border border-dashed border-[var(--border)] text-center text-xs text-[var(--muted)]">
                  Nenhuma figurinha no pack ainda. Gere ou anexe uma foto ao lado e clique em <strong>Criar Pack</strong> ou crie uma <strong>Figurinha Falante</strong> acima!
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {stickerPack.map((stk) => {
                    const hasAudio = Boolean(stk.audioDataUrl);
                    return (
                      <div
                        key={stk.id || stk.expression}
                        className="p-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] flex flex-col items-center gap-1.5 relative group"
                      >
                        {hasAudio && (
                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[9px] font-extrabold">
                            SOM
                          </span>
                        )}
                        <img src={stk.dataUrl} alt={stk.label} className="w-20 h-20 object-contain" />
                        <span className="text-[10px] font-bold text-[var(--foreground)] truncate w-full text-center">
                          {stk.tag || stk.label}
                        </span>
                        <div className="flex items-center justify-center gap-1 w-full">
                          {hasAudio && (
                            <button
                              type="button"
                              onClick={() => handlePlayStickerAudio(stk)}
                              title="Ouvir áudio da figurinha"
                              className="p-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 cursor-pointer hover:bg-emerald-500/25"
                            >
                              <AnimatedIconsax name={playingStickerId === stk.id ? 'pause' : 'volumeHigh'} size={12} />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={sendingStickerId === stk.id || !testGroupJid}
                            onClick={() => void handleSendStickerTest(stk.id, hasAudio)}
                            title="Enviar agora no grupo selecionado"
                            className="p-1.5 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] text-[var(--accent)] cursor-pointer hover:border-[var(--accent)]/50 disabled:opacity-40"
                          >
                            <AnimatedIconsax name="send" size={12} spinning={sendingStickerId === stk.id} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadDataUrl(stk.dataUrl, `${stk.expression || 'sticker'}.webp`)}
                            title="Baixar WebP"
                            className="p-1.5 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                          >
                            <AnimatedIconsax name="download" size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSticker(stk.id)}
                            title="Remover figurinha"
                            className="p-1.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-400 cursor-pointer hover:bg-rose-500/20"
                          >
                            <AnimatedIconsax name="trash" size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            )}

            {studioTab === 'audio_links' && (
              audioLinks.length === 0 ? (
                <div className="p-6 rounded-xl bg-[var(--field-background)] border border-dashed border-[var(--border)] text-center text-xs text-[var(--muted)] space-y-1">
                  <div className="font-bold text-[var(--foreground)]">Nenhuma Figurinha Falante vinculada ainda</div>
                  <p>
                    Crie uma figurinha com áudio acima ou responda qualquer áudio/vídeo/foto no WhatsApp com <code>!saudio</code>!
                  </p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
                  {audioLinks.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--foreground)] truncate">{item.title}</div>
                        <div className="text-[10px] text-[var(--muted)] truncate">
                          {item.groupJid === '*' ? 'Global (Todos os grupos)' : item.groupJid} · {Math.round(item.durationSec)}s · filtro {item.voiceFilter} · {item.playCount}x tocada
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAudioLink(item.id)}
                        className="px-2 py-1 rounded-lg bg-rose-500/12 border border-rose-500/30 text-rose-400 text-[10px] font-bold cursor-pointer shrink-0"
                      >
                        Remover
                      </button>
                    </div>
                  ))}
                </div>
              )
            )}

            {studioTab === 'catalog' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {stickerModels.map((m) => (
                    <div
                      key={m.id}
                      className="p-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[var(--foreground)] flex items-center gap-1.5 min-w-0">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: m.accentColor }} />
                          <span className="truncate">{m.label}</span>
                        </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold whitespace-nowrap shrink-0 ${
                          m.category === 'local_free'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-300'
                        }`}
                      >
                          {m.shortTag}
                        </span>
                      </div>
                      <div className="text-[10px] text-[var(--muted)] leading-snug">{m.description}</div>
                      <div className="text-[10px] font-mono text-[var(--accent)]">!s {m.aliases[0] || m.id}</div>
                    </div>
                  ))}
                </div>
                <div className="p-3 rounded-xl bg-[var(--field-background)] border border-[var(--border)] space-y-1.5">
                  <div className="text-[11px] font-bold text-[var(--foreground)]">Comandos de Figurinha no WhatsApp</div>
                  {QUICK_COMMANDS_GUIDE.map((item) => (
                    <div key={item.cmd} className="text-[11px] flex flex-wrap items-baseline gap-1.5">
                      <code className="text-[var(--accent)] font-bold">{item.cmd}</code>
                      <span className="text-[var(--muted)]">— {item.desc}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </AnimatedCard>
    </div>
  );
}
