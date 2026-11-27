import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import sharp from 'sharp';
import { aiRepository } from '../../repositories/aiRepository.js';
import { resilientFetch } from '../../shared/resilience/httpResilience.js';
import type { StickerModelStyle } from '../../types/index.js';
import { cryptoService } from '../security/cryptoService.js';
import { tenantService } from '../tenantService.js';
import { aiRouterService } from './aiRouterService.js';

export type StickerExpression =
  | 'feliz'
  | 'zueira'
  | 'pensativa'
  | 'surpresa'
  | 'brava'
  | 'amor'
  | 'top'
  | 'triste';

export type AiImageEngine =
  | 'auto_best'
  | 'google_gemini_image'
  | 'google_imagen_4'
  | 'google_imagen_3'
  | 'openai_gpt_image'
  | 'openai_dalle3'
  | 'openrouter_image'
  | 'flux_pro';

export type AiVisualStyle =
  | 'realistic_photo'
  | 'editorial_fashion'
  | 'executive_clean'
  | '3d_pixar'
  | 'anime_modern'
  | 'cyberpunk_neon'
  | 'dark_fantasy'
  | 'comic_pop'
  | 'watercolor_art'
  | 'minimal_mascot';

export type AiAvatarFraming = 'closeup' | 'bust' | 'half_body' | 'cinematic_wide';
export type AiAvatarLighting =
  | 'studio_soft'
  | 'golden_hour'
  | 'neon_rim'
  | 'dramatic_chiaroscuro'
  | 'natural_daylight';
export type AiAvatarBackground =
  | 'studio_clean'
  | 'urban_night'
  | 'nature_mystic'
  | 'office_luxury'
  | 'neon_abstract'
  | 'custom';

export interface StickerModelSpec {
  id: StickerModelStyle;
  label: string;
  shortTag: string;
  category: 'local_free' | 'ai_generative';
  description: string;
  aliases: string[];
  accentColor: string;
  promptHintEn?: string;
}

export const STICKER_MODEL_CATALOG: StickerModelSpec[] = [
  {
    id: 'die_cut_clean',
    label: 'Recorte Clássico Die-Cut',
    shortTag: '0 Tokens',
    category: 'local_free',
    description: 'Contorno branco profissional de adesivo oficial + sombra suave preservando 100% da foto.',
    aliases: ['classico', 'diecut', 'recorte', 'branco', 'padrao', '1'],
    accentColor: '#10b981',
  },
  {
    id: 'meme_impact',
    label: 'Meme Clássico (Impact)',
    shortTag: '0 Tokens',
    category: 'local_free',
    description: 'Legenda viral topo|rodapé em fonte negrito branca com contorno preto forte.',
    aliases: ['meme', 'impact', 'legenda', 'zoeira', '2'],
    accentColor: '#f59e0b',
  },
  {
    id: 'neon_cyber',
    label: 'Moldura Neon Gamer',
    shortTag: '0 Tokens',
    category: 'local_free',
    description: 'Brilho neon duplo ciano/roxo futurista com acabamento dark premium.',
    aliases: ['neon', 'cyber', 'gamer', 'brilho', '3'],
    accentColor: '#a855f7',
  },
  {
    id: 'minimal_badge',
    label: 'Selo Redondo VIP',
    shortTag: '0 Tokens',
    category: 'local_free',
    description: 'Recorte circular elegante estilo selo/badge corporativo ou de comunidade.',
    aliases: ['redondo', 'circulo', 'selo', 'minimal', 'minimalista', '4'],
    accentColor: '#38bdf8',
  },
  {
    id: 'brat_aesthetic',
    label: 'Brat / Tipográfico Viral',
    shortTag: '0 Tokens',
    category: 'local_free',
    description: 'Figurinha textual minimalista estilo Brat/TTP de alto impacto para frases rápidas.',
    aliases: ['brat', 'texto', 'ttp', 'viral', '5'],
    accentColor: '#84cc16',
  },
  {
    id: 'polaroid_retro',
    label: 'Polaroid Retrô Instantânea',
    shortTag: '0 Tokens',
    category: 'local_free',
    description: 'Moldura de foto instantânea branca com sombra suave e legenda manuscrita estilizada.',
    aliases: ['polaroid', 'retro', 'vintage', 'foto', 'instax', '6'],
    accentColor: '#f97316',
  },
  {
    id: 'quote_card',
    label: 'Citação / Balão WhatsApp',
    shortTag: '0 Tokens',
    category: 'local_free',
    description: 'Cartão dark estilo print de mensagem com foto de perfil, nome do autor e fala destacada.',
    aliases: ['quote', 'citacao', 'balao', 'fala', 'print', '7'],
    accentColor: '#22c55e',
  },
  {
    id: 'audio_wave',
    label: 'Figurinha Falante (Onda Sonora)',
    shortTag: '0 Tokens',
    category: 'local_free',
    description: 'Card de áudio com ondas sonoras pulsantes, duração, transcrição e áudio PTT vinculado.',
    aliases: ['audio', 'voz', 'som', 'onda', 'falante', 'wave', '8'],
    accentColor: '#14b8a6',
  },
  {
    id: 'spotify_music',
    label: 'Card Música / Player',
    shortTag: '0 Tokens',
    category: 'local_free',
    description: 'Layout estilo player musical com capa, título | artista, barra de progresso e controles.',
    aliases: ['musica', 'spotify', 'player', 'album', 'somcard', '9'],
    accentColor: '#1db954',
  },
  {
    id: 'chibi_3d',
    label: 'Chibi 3D / Pixar IA',
    shortTag: 'IA Generativa',
    category: 'ai_generative',
    description: 'Recria o rosto/tema em mascote 3D estilo Pixar/Disney expressivo para figurinha.',
    aliases: ['chibi', '3d', 'pixar', 'boneco', '10'],
    accentColor: '#ec4899',
    promptHintEn:
      'Cute expressive 3D Pixar-style chibi WhatsApp sticker character with thick clean white die-cut sticker outline, isolated centered bust, vivid colors, expressive face, studio lighting',
  },
  {
    id: 'anime_pop',
    label: 'Anime / Mangá Cel-Shading IA',
    shortTag: 'IA Generativa',
    category: 'ai_generative',
    description: 'Transforma em ilustração anime moderna vibrante com contornos nítidos de figurinha.',
    aliases: ['anime', 'manga', 'otaku', 'desenho', '11'],
    accentColor: '#6366f1',
    promptHintEn:
      'Vibrant modern anime cel-shaded WhatsApp reaction sticker, thick clean white die-cut sticker border, bold expressive eyes, dynamic pop colors, crisp vector-like anime linework',
  },
  {
    id: 'cartoon_pop',
    label: 'Cartoon Pop / HQ IA',
    shortTag: 'IA Generativa',
    category: 'ai_generative',
    description: 'Arte estilo quadrinhos/pop art com traço forte e cores vibrantes.',
    aliases: ['cartoon', 'hq', 'pop', 'quadrinhos', 'comic', '12'],
    accentColor: '#ef4444',
    promptHintEn:
      'Vibrant pop-art comic book style WhatsApp sticker illustration, bold ink outlines, halftone texture accents, thick white die-cut border, fun expressive character',
  },
];

export function resolveStickerModelStyle(raw?: string | null): StickerModelStyle | null {
  if (!raw) return null;
  const clean = String(raw)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const found = STICKER_MODEL_CATALOG.find(
    (s) => s.id === clean || s.aliases.includes(clean)
  );
  return found ? found.id : null;
}

export type AiStickerGenerationMode = 'photo_badge_studio' | 'ai_character_variations';

export interface ProfileVisualAnalysis {
  characterSummaryPt: string;
  characterPromptEn: string;
  detectedStyle: string;
  dominantColors: {
    primary: string;
    secondary: string;
    accent: string;
  };
  customTags: Partial<Record<StickerExpression, string>>;
  analyzedFromImage: boolean;
}

export interface AiStickerItem {
  id: string;
  expression: StickerExpression;
  label: string;
  tag?: string;
  dataUrl: string;
  layoutStyle?: StickerModelStyle;
  stickerSha256?: string;
  audioDataUrl?: string;
  audioMimetype?: string;
  audioText?: string;
  audioFilter?: string;
  audioDurationSec?: number;
}

export interface AvatarHistoryEntry {
  id: string;
  dataUrl: string;
  styleUsed: AiVisualStyle;
  modelUsed: string;
  source: string;
  promptUsed?: string;
  createdAt: string;
}

export interface AiCustomization {
  avatarDataUrl?: string;
  avatarHistory?: AvatarHistoryEntry[];
  appearanceDescription?: string;
  imageEngine?: AiImageEngine;
  visualStyle?: AiVisualStyle;
  avatarFraming?: AiAvatarFraming;
  avatarLighting?: AiAvatarLighting;
  avatarBackground?: AiAvatarBackground;
  avatarNegativePrompt?: string;
  useAvatarReference?: boolean;
  stickerMode?: AiStickerGenerationMode;
  stickerLayoutStyle?: StickerModelStyle;
  stickerPackName?: string;
  stickerAuthorName?: string;
  visualAnalysis?: ProfileVisualAnalysis | null;
  emojiLevel: 'none' | 'moderate' | 'expressive';
  useStickers: boolean;
  stickerPack: AiStickerItem[];
  responseLength: 'short' | 'balanced' | 'detailed';
  speechStyle: 'formal' | 'natural_br' | 'internet_slang' | 'technical' | 'playful_sarcastic';
  greetingMessage?: string;
  signature?: string;
  forbiddenTopics?: string;
  catchphrases?: string;
  customExamples?: string;
  humorLevel: number;
  empathyLevel: number;
  creativityStyle: 'factual' | 'balanced' | 'creative';
}

export const DEFAULT_AI_CUSTOMIZATION: AiCustomization = {
  avatarDataUrl: '',
  avatarHistory: [],
  appearanceDescription: '',
  imageEngine: 'auto_best',
  visualStyle: 'realistic_photo',
  avatarFraming: 'bust',
  avatarLighting: 'studio_soft',
  avatarBackground: 'studio_clean',
  avatarNegativePrompt: 'text, watermark, logo, distorted hands, plastic skin, blurry, cartoon face',
  useAvatarReference: false,
  stickerMode: 'photo_badge_studio',
  stickerLayoutStyle: 'die_cut_clean',
  stickerPackName: 'NexusWA Studio',
  stickerAuthorName: 'NexusWA IA',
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
  creativityStyle: 'balanced',
};

export const VISUAL_STYLE_PROMPTS: Record<
  AiVisualStyle,
  { label: string; shortDesc: string; promptEn: string; photographic: boolean }
> = {
  realistic_photo: {
    label: 'Fotografia Realista 8K',
    shortDesc: 'Câmera full-frame 85mm, pele real e luz de estúdio',
    photographic: true,
    promptEn:
      'Authentic award-winning 8K portrait photography shot on Sony A7R V with 85mm f/1.4 GM lens, natural human skin pores and subtle realistic imperfections, razor-sharp focus on eyes with lifelike catchlights, cinematic shallow depth of field, Kodak Portra color science, completely photorealistic, NOT CGI, NOT plastic, NOT cartoon',
  },
  editorial_fashion: {
    label: 'Editorial / Capa de Revista',
    shortDesc: 'Estilo Vogue / GQ com direção de arte sofisticada',
    photographic: true,
    promptEn:
      'High-fashion editorial magazine cover portrait photography (Vogue / GQ style), Hasselblad medium format camera, sculpted softbox lighting, refined styling, rich film grain, crisp fabric textures, charismatic gaze, photorealistic editorial color grading',
  },
  executive_clean: {
    label: 'Retrato Executivo VIP',
    shortDesc: 'Corporativo moderno com traje impecável e fundo limpo',
    photographic: true,
    promptEn:
      'Luxury executive corporate portrait photography, tailored modern attire, confident warm expression, crisp key light and subtle rim separation, ultra-clean architectural bokeh background, 85mm lens, natural realistic skin, 8K resolution',
  },
  '3d_pixar': {
    label: 'Personagem 3D Pixar / Disney',
    shortDesc: 'Animação 3D de cinema com iluminação volumétrica',
    photographic: false,
    promptEn:
      'Feature-film 3D animated character portrait in modern Pixar and Disney animation studio style, Octane render, realistic hair strands and fabric weave, warm subsurface scattering, large charismatic expressive eyes, soft cinematic volumetric lighting',
  },
  anime_modern: {
    label: 'Anime Studio Moderno',
    shortDesc: 'Ilustração estilo Ufotable / Makoto Shinkai',
    photographic: false,
    promptEn:
      'Masterpiece modern high-budget anime character portrait illustration, Makoto Shinkai and Ufotable lighting aesthetics, crisp cel-shading, luminous detailed eyes, dynamic hair flow, rich atmospheric bokeh, clean linework',
  },
  cyberpunk_neon: {
    label: 'Cyberpunk Futurista Neon',
    shortDesc: 'Estética sci-fi com reflexos neon ciano e magenta',
    photographic: false,
    promptEn:
      'Hyper-detailed futuristic cyberpunk portrait, dramatic cyan and magenta neon rim reflections on skin and jacket, subtle rain bokeh, anamorphic lens flare, high-tech fashion details, ultra-sharp focal clarity',
  },
  dark_fantasy: {
    label: 'Fantasia Sombria / Místico AAA',
    shortDesc: 'Arte conceitual épica com luz dramática e detalhes arcanos',
    photographic: false,
    promptEn:
      'AAA dark fantasy concept art portrait, intricate ornate clothing with subtle antique gold accents, dramatic painterly chiaroscuro lighting, ethereal mystical atmosphere, museum-grade digital oil painting detail, captivating gaze',
  },
  comic_pop: {
    label: 'HQ / Concept Art Vibrante',
    shortDesc: 'Traço de quadrinhos moderno com cores fortes',
    photographic: false,
    promptEn:
      'Modern graphic novel and comic book cover portrait illustration, confident ink linework, dynamic high-contrast cel shadows, subtle halftone texture, vibrant saturated palette, charismatic expression',
  },
  watercolor_art: {
    label: 'Aquarela & Pintura Digital',
    shortDesc: 'Pinceladas artísticas expressivas e atmosfera poética',
    photographic: false,
    promptEn:
      'Fine art digital watercolor and gouache portrait painting, expressive textured brushstrokes, luminous translucent pigment washes, delicate gold highlights, refined artistic gallery composition',
  },
  minimal_mascot: {
    label: 'Mascote / Marca Vetorial VIP',
    shortDesc: 'Design limpo estilo Apple / Discord para marca forte',
    photographic: false,
    promptEn:
      'Sleek modern vector mascot avatar emblem in premium Apple and Discord brand illustration style, ultra-clean smooth geometry, balanced gradients, crisp silhouette readable even as a tiny circular WhatsApp profile icon',
  },
};

export const AVATAR_FRAMING_PROMPTS: Record<AiAvatarFraming, { label: string; promptEn: string }> = {
  closeup: {
    label: 'Close no Rosto',
    promptEn: 'tight expressive close-up portrait framing face and eyes centered',
  },
  bust: {
    label: 'Busto / Ombros (Ideal WhatsApp)',
    promptEn: 'centered head-and-shoulders bust portrait composition ideal for a circular profile avatar',
  },
  half_body: {
    label: 'Meio Corpo',
    promptEn: 'balanced waist-up half-body portrait showing posture, outfit and hands naturally',
  },
  cinematic_wide: {
    label: 'Cinemático com Ambiente',
    promptEn: 'cinematic environmental medium portrait with rich atmospheric depth around the subject',
  },
};

export const AVATAR_LIGHTING_PROMPTS: Record<AiAvatarLighting, { label: string; promptEn: string }> = {
  studio_soft: {
    label: 'Estúdio Suave',
    promptEn: 'soft diffused three-point studio key lighting with gentle rim separation',
  },
  golden_hour: {
    label: 'Pôr do Sol Dourado',
    promptEn: 'warm golden hour sunlight kissing the hair and cheek with dreamy warm backlight',
  },
  neon_rim: {
    label: 'Neon / Rim Light',
    promptEn: 'vibrant emerald and cyan neon rim lighting cutting cleanly against moody shadows',
  },
  dramatic_chiaroscuro: {
    label: 'Dramática / Sombria',
    promptEn: 'dramatic Rembrandt chiaroscuro lighting with deep shadows and sculpted highlights',
  },
  natural_daylight: {
    label: 'Luz Natural do Dia',
    promptEn: 'clean natural window daylight, authentic true-to-life color temperature',
  },
};

export const AVATAR_BACKGROUND_PROMPTS: Record<AiAvatarBackground, { label: string; promptEn: string }> = {
  studio_clean: {
    label: 'Estúdio Neutro / Bokeh',
    promptEn: 'clean softly blurred neutral studio backdrop with creamy bokeh',
  },
  urban_night: {
    label: 'Cidade à Noite',
    promptEn: 'out-of-focus nighttime city lights with warm bokeh orbs in the background',
  },
  nature_mystic: {
    label: 'Natureza / Místico',
    promptEn: 'atmospheric twilight forest and subtle glowing mist softly blurred behind the subject',
  },
  office_luxury: {
    label: 'Escritório / Lounge VIP',
    promptEn: 'modern luxury architectural interior with warm wood and glass softly out of focus',
  },
  neon_abstract: {
    label: 'Abstrato Neon Dark',
    promptEn: 'sleek dark matte backdrop with subtle glowing emerald and violet light streaks',
  },
  custom: {
    label: 'Conforme minha descrição',
    promptEn: 'environment matching the exact scene described by the user',
  },
};

export function parseAiCustomization(rawGlobalSettingsJson?: string | null): AiCustomization {
  if (!rawGlobalSettingsJson) return { ...DEFAULT_AI_CUSTOMIZATION };
  try {
    const parsed = JSON.parse(rawGlobalSettingsJson);
    const custom = parsed?.aiCustomization;
    if (!custom || typeof custom !== 'object') return { ...DEFAULT_AI_CUSTOMIZATION };
    return {
      ...DEFAULT_AI_CUSTOMIZATION,
      ...custom,
      avatarHistory: Array.isArray(custom.avatarHistory) ? custom.avatarHistory.slice(0, 6) : [],
      stickerPack: Array.isArray(custom.stickerPack) ? custom.stickerPack : [],
      humorLevel: Number.isFinite(Number(custom.humorLevel)) ? Number(custom.humorLevel) : 40,
      empathyLevel: Number.isFinite(Number(custom.empathyLevel)) ? Number(custom.empathyLevel) : 75,
    };
  } catch {
    return { ...DEFAULT_AI_CUSTOMIZATION };
  }
}

export function computeBufferSha256Base64(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('base64');
}

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wrapTextLines(text: string, maxChars: number, maxLines: number): string[] {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const cand = cur ? `${cur} ${w}` : w;
    if (cand.length <= maxChars) {
      cur = cand;
    } else {
      if (cur) lines.push(cur);
      cur = w.slice(0, maxChars + 3);
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n || 0)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
  );
}

function pickPaletteFromDescription(desc: string): { bg1: string; bg2: string; accent: string; hair: string } {
  const lower = (desc || '').toLowerCase();
  if (lower.includes('roxo') || lower.includes('cyber') || lower.includes('neon')) {
    return { bg1: '#1e1b4b', bg2: '#581c87', accent: '#a855f7', hair: '#c084fc' };
  }
  if (lower.includes('verde') || lower.includes('esmeralda') || lower.includes('matrix')) {
    return { bg1: '#052e16', bg2: '#065f46', accent: '#10b981', hair: '#34d399' };
  }
  if (lower.includes('azul') || lower.includes('gelo') || lower.includes('futur')) {
    return { bg1: '#0c192c', bg2: '#1e3a8a', accent: '#38bdf8', hair: '#60a5fa' };
  }
  if (lower.includes('vermelh') || lower.includes('fogo') || lower.includes('rubi')) {
    return { bg1: '#450a0a', bg2: '#7f1d1d', accent: '#f43f5e', hair: '#fb7185' };
  }
  if (lower.includes('dourad') || lower.includes('ouro') || lower.includes('sol')) {
    return { bg1: '#422006', bg2: '#78350f', accent: '#fbbf24', hair: '#fcd34d' };
  }
  return { bg1: '#0f172a', bg2: '#1e293b', accent: '#10b981', hair: '#38bdf8' };
}

/**
 * Emblema tipográfico limpo usado APENAS quando o usuário cria figurinha de texto sem foto.
 * NUNCA é usado como substituto silencioso de geração de foto de perfil IA.
 */
async function buildCleanMonogramPng(label: string, description: string): Promise<Buffer> {
  const palette = pickPaletteFromDescription(description);
  const initial = escapeXml((label || 'NW').trim().slice(0, 2).toUpperCase());
  const cleanTitle = escapeXml((label || 'NEXUSWA').trim().slice(0, 16).toUpperCase());

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${palette.bg1}"/>
        <stop offset="100%" stop-color="${palette.bg2}"/>
      </linearGradient>
      <radialGradient id="glow" cx="50%" cy="40%" r="55%">
        <stop offset="0%" stop-color="${palette.accent}" stop-opacity="0.45"/>
        <stop offset="100%" stop-color="${palette.bg2}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="512" height="512" rx="96" fill="url(#bg)"/>
    <circle cx="256" cy="215" r="200" fill="url(#glow)"/>
    <circle cx="256" cy="220" r="130" fill="#090d16" fill-opacity="0.55" stroke="${palette.accent}" stroke-width="6"/>
    <text x="256" y="258" text-anchor="middle" font-family="Arial Black, Helvetica, sans-serif" font-size="112" font-weight="900" fill="#ffffff">${initial}</text>
    <rect x="116" y="388" width="280" height="54" rx="27" fill="#090d16" fill-opacity="0.88" stroke="${palette.accent}" stroke-width="3"/>
    <text x="256" y="423" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Liberation Sans, Arial, sans-serif" font-size="24" font-weight="800" letter-spacing="2" fill="#ffffff">${cleanTitle}</text>
  </svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function resolveProviderKeyFromVault(tenantId: string, provider: string, envFallback?: string): Promise<string | null> {
  try {
    const enc = await aiRepository.findLatestEncryptedKeyByProvider(tenantId, provider);
    if (enc) {
      const dec = cryptoService.decrypt(enc);
      if (dec && dec.trim().length > 6) return dec.trim();
    }
  } catch {}
  return envFallback?.trim() || null;
}

// Cache de modelos de imagem descobertos por chave Gemini (15 min)
const geminiImageDiscoveryCache = new Map<
  string,
  { expiresAt: number; generateContentModels: string[]; predictModels: string[] }
>();

async function discoverGeminiImageModels(
  apiKey: string
): Promise<{ generateContentModels: string[]; predictModels: string[] }> {
  const keyHash = crypto.createHash('sha256').update(apiKey).digest('hex').slice(0, 16);
  const cached = geminiImageDiscoveryCache.get(keyHash);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      generateContentModels: cached.generateContentModels,
      predictModels: cached.predictModels,
    };
  }

  const curatedNative = [
    'gemini-nano-banana-2.1',
    'gemini-3.1-flash-lite-image',
    'gemini-3-pro-image',
    'gemini-3.1-flash-image',
    'gemini-2.5-flash-image',
  ];
  const curatedPredict = [
    'imagen-4.0-generate-001',
    'imagen-4.0-fast-generate-001',
  ];

  try {
    const res = await resilientFetch(
      'gemini-list-image-models',
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=100`,
      { method: 'GET' },
      { timeoutMs: 8000, retries: 0 }
    );
    if (res.ok) {
      const data: any = await res.json();
      const models: any[] = Array.isArray(data?.models) ? data.models : [];
      const foundNative: string[] = [];
      const foundPredict: string[] = [];

      for (const m of models) {
        const rawName = String(m?.name || '').replace(/^models\//, '').trim();
        const lower = rawName.toLowerCase();
        const methods: string[] = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
        if (
          ((lower.includes('image') && !lower.includes('imagen')) || lower.includes('nano-banana')) &&
          (methods.includes('generateContent') || methods.length === 0)
        ) {
          foundNative.push(rawName);
        } else if (lower.includes('imagen') && (methods.includes('predict') || methods.length === 0)) {
          foundPredict.push(rawName);
        }
      }

      // Prioriza modelos descobertos ativos na chave do cliente (mais novos primeiro), mantendo fallback curado
      const sortNewest = (arr: string[]) =>
        [...new Set(arr)].sort((a, b) => {
          const score = (s: string) =>
            (s.includes('nano-banana-2.1') ? 60 : s.includes('nano-banana') ? 52 : s.includes('3.1') || s.includes('4.0') ? 40 : s.includes('3-') || s.includes('3.0') ? 30 : s.includes('2.5') ? 25 : 10) +
            (s.includes('pro') ? 4 : s.includes('flash') ? 3 : 0) -
            (s.includes('exp') || s.includes('preview') ? 4 : 0);
          return score(b) - score(a);
        });

      const generateContentModels = sortNewest([...foundNative, ...curatedNative]);
      const predictModels = sortNewest([...foundPredict, ...curatedPredict]);

      geminiImageDiscoveryCache.set(keyHash, {
        expiresAt: Date.now() + 15 * 60_000,
        generateContentModels,
        predictModels,
      });
      return { generateContentModels, predictModels };
    }
  } catch {
    // fallback para lista curada
  }

  return { generateContentModels: curatedNative, predictModels: curatedPredict };
}

/**
 * Usa o LLM de texto ativo do cliente para traduzir e expandir fielmente a descrição em Português
 * em um prompt técnico de direção de fotografia/arte em Inglês — sem nunca inventar "robô/AI assistant".
 */
async function buildArtDirectedEnglishPrompt(params: {
  tenantId?: string;
  appearanceDescription: string;
  style: AiVisualStyle;
  framing: AiAvatarFraming;
  lighting: AiAvatarLighting;
  background: AiAvatarBackground;
  negativePrompt?: string;
  hasReferenceImage?: boolean;
}): Promise<string> {
  const styleSpec = VISUAL_STYLE_PROMPTS[params.style] || VISUAL_STYLE_PROMPTS.realistic_photo;
  const framingSpec = AVATAR_FRAMING_PROMPTS[params.framing] || AVATAR_FRAMING_PROMPTS.bust;
  const lightingSpec = AVATAR_LIGHTING_PROMPTS[params.lighting] || AVATAR_LIGHTING_PROMPTS.studio_soft;
  const bgSpec = AVATAR_BACKGROUND_PROMPTS[params.background] || AVATAR_BACKGROUND_PROMPTS.studio_clean;

  const rawDesc = String(params.appearanceDescription || '').trim();
  const neg = String(params.negativePrompt || '').trim();

  let translatedSubject = rawDesc;
  if (params.tenantId && rawDesc.length >= 4) {
    try {
      const llmRes = await aiRouterService.executeGeneration({
        tenantId: params.tenantId,
        requireModality: 'text',
        taskTier: 'background_light',
        temperature: 0.35,
        maxOutputTokens: 260,
        systemInstruction:
          'You are an elite photography and visual art director. Translate the user Portuguese visual description into ONE vivid, faithful, concise English image-generation prompt (max 95 words). CRITICAL RULES: 1) Depict ONLY the exact person/character/creature/object the user described (gender, age, hair, eyes, skin, clothing, accessories, mood). 2) NEVER add robots, sci-fi circuits, holograms, or "AI assistant" tropes unless the user explicitly asked for a robot. 3) NEVER put text or names inside the image unless requested. 4) Seamlessly blend the requested visual style, framing, lighting, and background. Output ONLY the final English prompt, nothing else.',
        prompt: [
          `User description (Portuguese): ${rawDesc}`,
          `Requested visual style: ${styleSpec.label} (${styleSpec.promptEn})`,
          `Framing: ${framingSpec.promptEn}`,
          `Lighting: ${lightingSpec.promptEn}`,
          `Background: ${bgSpec.promptEn}`,
          params.hasReferenceImage
            ? 'IMPORTANT: A reference photo is attached; preserve the exact facial identity, hair and recognizable features of the reference image while applying the requested style and updates.'
            : '',
          neg ? `Avoid strictly: ${neg}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      });
      const candidate = String(llmRes.text || '')
        .replace(/^["'`]+|["'`]+$/g, '')
        .replace(/^prompt:\s*/i, '')
        .trim();
      if (candidate.length >= 25 && candidate.length <= 1200) {
        return neg && !candidate.toLowerCase().includes('no text')
          ? `${candidate}. Strictly avoid: ${neg}.`
          : candidate;
      }
    } catch {
      // Continua com composição estruturada determinística caso nenhum LLM de texto esteja configurado
    }
  }

  return [
    params.hasReferenceImage
      ? 'Preserve the exact person/character facial identity from the attached reference photo while applying these visual updates:'
      : 'Single subject portrait depicting:',
    translatedSubject || 'charismatic modern person with a warm confident expression',
    `Style: ${styleSpec.promptEn}.`,
    `Composition: ${framingSpec.promptEn}, square 1:1 avatar framing.`,
    `Lighting: ${lightingSpec.promptEn}.`,
    `Background: ${bgSpec.promptEn}.`,
    neg
      ? `Strictly avoid: ${neg}, watermarks, overlaid text, signatures, extra limbs.`
      : 'No text, no watermarks, no signatures, no logos.',
  ].join(' ');
}

/**
 * Sugere em Português uma descrição fotográfica/artística muito mais rica para o usuário editar no painel.
 */
export async function enhanceAvatarDescriptionPt(params: {
  tenantId: string;
  currentDescription: string;
  aiName: string;
  aiRoleTitle?: string;
  visualStyle: AiVisualStyle;
}): Promise<string> {
  const styleSpec = VISUAL_STYLE_PROMPTS[params.visualStyle] || VISUAL_STYLE_PROMPTS.realistic_photo;
  const base = params.currentDescription.trim();
  const res = await aiRouterService.executeGeneration({
    tenantId: params.tenantId,
    requireModality: 'text',
    taskTier: 'background_light',
    temperature: 0.65,
    maxOutputTokens: 220,
    systemInstruction:
      'Você é um diretor de fotografia e arte sênior. Reescreva e enriqueça a descrição de aparência do usuário em Português do Brasil para gerar uma foto de perfil impecável. Mantenha 100% da ideia original, adicione detalhes precisos de rosto, expressão, cabelo, vestimenta, iluminação e textura coerentes com o estilo visual escolhido. NÃO mencione robôs a menos que o usuário peça. Responda APENAS com o parágrafo final pronto para colar (máx 450 caracteres), sem aspas nem explicações.',
    prompt: `Nome da persona: ${params.aiName}${params.aiRoleTitle ? ` (${params.aiRoleTitle})` : ''}\nEstilo visual escolhido: ${styleSpec.label} — ${styleSpec.shortDesc}\nIdeia inicial do usuário: ${
      base || 'Pessoa carismática, moderna, confiante e acolhedora'
    }`,
  });
  return String(res.text || base)
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim()
    .slice(0, 600);
}

async function validateAndNormalizeGeneratedImage(rawBytes: Buffer, minSize = 256): Promise<Buffer | null> {
  if (!rawBytes || rawBytes.length < 4000) return null;
  try {
    const meta = await sharp(rawBytes).metadata();
    if (!meta.width || !meta.height || meta.width < minSize || meta.height < minSize) {
      return null;
    }
    return await sharp(rawBytes)
      .rotate()
      .resize(768, 768, { fit: 'cover', position: 'attention' })
      .png({ quality: 92 })
      .toBuffer();
  } catch {
    return null;
  }
}

async function tryGenerateWithGoogleGeminiImage(
  apiKey: string,
  prompt: string,
  referenceImageB64?: string,
  attempts?: string[]
): Promise<{ png: Buffer; modelUsed: string } | null> {
  const { generateContentModels } = await discoverGeminiImageModels(apiKey);
  for (const model of generateContentModels.slice(0, 5)) {
    try {
      const parts: any[] = [{ text: prompt }];
      if (referenceImageB64) {
        parts.unshift({
          inlineData: {
            mimeType: 'image/png',
            data: referenceImageB64,
          },
        });
      }

      const res = await resilientFetch(
        'gemini-image',
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts }],
            generationConfig: {
              responseModalities: ['TEXT', 'IMAGE'],
            },
          }),
        },
        { timeoutMs: 28000, retries: 0 }
      );

      if (!res.ok) {
        const errSnippet = await res.text().catch(() => '');
        attempts?.push(`Gemini ${model}: HTTP ${res.status}${errSnippet.includes('quota') ? ' (cota esgotada)' : ''}`);
        continue;
      }
      const data: any = await res.json();
      const respParts: any[] = data?.candidates?.[0]?.content?.parts || [];
      const imgPart = respParts.find((p: any) => p?.inlineData?.data);
      if (imgPart?.inlineData?.data) {
        const png = await validateAndNormalizeGeneratedImage(Buffer.from(imgPart.inlineData.data, 'base64'));
        if (png) return { png, modelUsed: model };
      }
      attempts?.push(`Gemini ${model}: respondeu sem imagem`);
    } catch (err: any) {
      attempts?.push(`Gemini ${model}: ${String(err?.message || 'erro de rede').slice(0, 60)}`);
    }
  }
  return null;
}

async function tryGenerateWithGoogleImagen(
  apiKey: string,
  prompt: string,
  attempts?: string[]
): Promise<{ png: Buffer; modelUsed: string } | null> {
  const { predictModels } = await discoverGeminiImageModels(apiKey);
  for (const model of predictModels.slice(0, 3)) {
    try {
      const res = await resilientFetch(
        'google-imagen',
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:predict?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            instances: [{ prompt }],
            parameters: { sampleCount: 1, aspectRatio: '1:1' },
          }),
        },
        { timeoutMs: 26000, retries: 0 }
      );
      if (!res.ok) {
        attempts?.push(`Google ${model}: HTTP ${res.status}`);
        continue;
      }
      const data: any = await res.json();
      const b64 =
        data?.predictions?.[0]?.bytesBase64Encoded ||
        data?.predictions?.[0]?.image?.bytesBase64Encoded;
      if (b64) {
        const png = await validateAndNormalizeGeneratedImage(Buffer.from(b64, 'base64'));
        if (png) return { png, modelUsed: model };
      }
    } catch (err: any) {
      attempts?.push(`Google ${model}: ${String(err?.message || 'erro').slice(0, 60)}`);
    }
  }
  return null;
}

async function tryGenerateWithOpenAiImage(
  openAiKey: string,
  prompt: string,
  photographic: boolean,
  preferredEngine: AiImageEngine,
  attempts?: string[]
): Promise<{ png: Buffer; modelUsed: string } | null> {
  const models: Array<{ model: string; body: Record<string, any> }> =
    preferredEngine === 'openai_dalle3'
      ? [
          {
            model: 'dall-e-3',
            body: {
              model: 'dall-e-3',
              prompt,
              n: 1,
              size: '1024x1024',
              quality: 'hd',
              style: photographic ? 'natural' : 'vivid',
              response_format: 'b64_json',
            },
          },
          {
            model: 'gpt-image-1',
            body: { model: 'gpt-image-1', prompt, n: 1, size: '1024x1024', quality: 'high' },
          },
        ]
      : [
          {
            model: 'gpt-image-1',
            body: { model: 'gpt-image-1', prompt, n: 1, size: '1024x1024', quality: 'high' },
          },
          {
            model: 'dall-e-3',
            body: {
              model: 'dall-e-3',
              prompt,
              n: 1,
              size: '1024x1024',
              quality: 'hd',
              style: photographic ? 'natural' : 'vivid',
              response_format: 'b64_json',
            },
          },
        ];

  for (const item of models) {
    try {
      const res = await resilientFetch(
        'openai-image',
        'https://api.openai.com/v1/images/generations',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openAiKey}`,
          },
          body: JSON.stringify(item.body),
        },
        { timeoutMs: 32000, retries: 0 }
      );
      if (!res.ok) {
        attempts?.push(`OpenAI ${item.model}: HTTP ${res.status}`);
        continue;
      }
      const data: any = await res.json();
      const b64 = data?.data?.[0]?.b64_json;
      const url = data?.data?.[0]?.url;
      let rawBuf: Buffer | null = null;
      if (b64) {
        rawBuf = Buffer.from(b64, 'base64');
      } else if (url) {
        const imgRes = await resilientFetch('openai-image-dl', url, { method: 'GET' }, { timeoutMs: 15000, retries: 0 });
        if (imgRes.ok) rawBuf = Buffer.from(await imgRes.arrayBuffer());
      }
      if (rawBuf) {
        const png = await validateAndNormalizeGeneratedImage(rawBuf);
        if (png) return { png, modelUsed: item.model };
      }
    } catch (err: any) {
      attempts?.push(`OpenAI ${item.model}: ${String(err?.message || 'erro').slice(0, 60)}`);
    }
  }
  return null;
}

async function tryGenerateWithOpenRouterImage(
  openRouterKey: string,
  prompt: string,
  referenceImageB64?: string,
  attempts?: string[]
): Promise<{ png: Buffer; modelUsed: string } | null> {
  const models = [
    'google/gemini-2.5-flash-image',
    'openai/gpt-image-1',
    'black-forest-labs/flux.2-pro',
  ];
  for (const model of models) {
    try {
      const content: any = referenceImageB64
        ? [
            { type: 'image_url', image_url: { url: `data:image/png;base64,${referenceImageB64}` } },
            { type: 'text', text: prompt },
          ]
        : prompt;

      const res = await resilientFetch(
        'openrouter-image',
        'https://openrouter.ai/api/v1/chat/completions',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openRouterKey}`,
            'HTTP-Referer': 'https://nexuswa.up.railway.app',
            'X-Title': 'NexusWA Avatar Studio',
          },
          body: JSON.stringify({
            model,
            modalities: ['image', 'text'],
            messages: [{ role: 'user', content }],
          }),
        },
        { timeoutMs: 32000, retries: 0 }
      );
      if (!res.ok) {
        attempts?.push(`OpenRouter ${model}: HTTP ${res.status}`);
        continue;
      }
      const data: any = await res.json();
      const msg = data?.choices?.[0]?.message;
      const imgUrl: string | undefined =
        msg?.images?.[0]?.image_url?.url ||
        (Array.isArray(msg?.content)
          ? msg.content.find((p: any) => p?.type === 'image_url')?.image_url?.url
          : undefined);

      if (imgUrl) {
        let rawBuf: Buffer | null = null;
        if (imgUrl.startsWith('data:image/')) {
          rawBuf = Buffer.from(imgUrl.split(',')[1] || '', 'base64');
        } else if (imgUrl.startsWith('https://')) {
          const dl = await resilientFetch('openrouter-image-dl', imgUrl, { method: 'GET' }, { timeoutMs: 15000, retries: 0 });
          if (dl.ok) rawBuf = Buffer.from(await dl.arrayBuffer());
        }
        if (rawBuf) {
          const png = await validateAndNormalizeGeneratedImage(rawBuf);
          if (png) return { png, modelUsed: model };
        }
      }
      attempts?.push(`OpenRouter ${model}: respondeu sem imagem`);
    } catch (err: any) {
      attempts?.push(`OpenRouter ${model}: ${String(err?.message || 'erro').slice(0, 60)}`);
    }
  }
  return null;
}

async function tryGenerateWithPollinationsFlux2026(
  prompt: string,
  pollinationsKey?: string | null,
  attempts?: string[]
): Promise<{ png: Buffer; modelUsed: string } | null> {
  const seed = Math.floor(100000 + Math.random() * 899999);
  const endpoints = [
    {
      label: 'pollinations-gen-flux',
      url: `https://gen.pollinations.ai/image/${encodeURIComponent(
        prompt.slice(0, 900)
      )}?model=flux&width=1024&height=1024&nologo=true&seed=${seed}`,
    },
    {
      label: 'pollinations-flux',
      url: `https://image.pollinations.ai/prompt/${encodeURIComponent(
        prompt.slice(0, 900)
      )}?width=1024&height=1024&model=flux&nologo=true&enhance=false&seed=${seed}`,
    },
  ];

  for (const ep of endpoints) {
    try {
      const headers: Record<string, string> = { Accept: 'image/*' };
      if (pollinationsKey) {
        headers.Authorization = `Bearer ${pollinationsKey}`;
      }
      const res = await resilientFetch(
        ep.label,
        ep.url,
        { method: 'GET', headers },
        { timeoutMs: 24000, retries: 0 }
      );
      if (!res.ok) {
        attempts?.push(`Flux (${ep.label}): HTTP ${res.status}`);
        continue;
      }
      const contentType = String(res.headers.get('content-type') || '');
      if (!contentType.startsWith('image/')) {
        attempts?.push(`Flux (${ep.label}): retornou ${contentType || 'não-imagem'}`);
        continue;
      }
      const arrBuf = Buffer.from(await res.arrayBuffer());
      // Banner de rate-limit/erro costuma ter tamanho pequeno ou baixa entropia
      if (arrBuf.length < 18000) {
        attempts?.push(`Flux (${ep.label}): imagem suspeita/pequena (${arrBuf.length}B)`);
        continue;
      }
      const png = await validateAndNormalizeGeneratedImage(arrBuf, 512);
      if (png) return { png, modelUsed: 'flux-2026' };
    } catch (err: any) {
      attempts?.push(`Flux (${ep.label}): ${String(err?.message || 'timeout').slice(0, 60)}`);
    }
  }
  return null;
}

export async function generateAiAvatarImage(
  tenantId: string,
  _aiName: string,
  appearanceDescription: string,
  options?: {
    imageEngine?: AiImageEngine;
    visualStyle?: AiVisualStyle;
    framing?: AiAvatarFraming;
    lighting?: AiAvatarLighting;
    background?: AiAvatarBackground;
    negativePrompt?: string;
    referenceImageDataUrl?: string | null;
    allowVectorFallback?: boolean;
  }
): Promise<{
  dataUrl: string;
  source: 'gemini_imagen' | 'google_gemini_image' | 'openai_dalle3' | 'openrouter_image' | 'flux_pro' | 'stylized_svg';
  modelUsed: string;
  styleUsed: AiVisualStyle;
  promptUsed: string;
  attempts: string[];
}> {
  const engine: AiImageEngine = options?.imageEngine || 'auto_best';
  const style: AiVisualStyle = options?.visualStyle || 'realistic_photo';
  const framing: AiAvatarFraming = options?.framing || 'bust';
  const lighting: AiAvatarLighting = options?.lighting || 'studio_soft';
  const background: AiAvatarBackground = options?.background || 'studio_clean';
  const styleSpec = VISUAL_STYLE_PROMPTS[style] || VISUAL_STYLE_PROMPTS.realistic_photo;

  let referenceImageB64: string | undefined;
  if (options?.referenceImageDataUrl && options.referenceImageDataUrl.startsWith('data:image/')) {
    const rawB64 = options.referenceImageDataUrl.split(',')[1];
    if (rawB64) {
      try {
        const refPng = await sharp(Buffer.from(rawB64, 'base64'))
          .rotate()
          .resize(512, 512, { fit: 'cover' })
          .png()
          .toBuffer();
        referenceImageB64 = refPng.toString('base64');
      } catch {}
    }
  }

  // 1. Diretor de Arte LLM: traduz fielmente a descrição PT-BR para prompt de fotografia/arte em Inglês
  const prompt = await buildArtDirectedEnglishPrompt({
    tenantId,
    appearanceDescription,
    style,
    framing,
    lighting,
    background,
    negativePrompt: options?.negativePrompt,
    hasReferenceImage: Boolean(referenceImageB64),
  });

  const attempts: string[] = [];
  const [geminiInfo, openAiKey, openRouterKey, pollinationsKey] = await Promise.all([
    tenantService.resolveGeminiKey(tenantId).catch(() => ({ apiKey: '' })),
    resolveProviderKeyFromVault(tenantId, 'openai', process.env.OPENAI_API_KEY),
    resolveProviderKeyFromVault(tenantId, 'openrouter', process.env.OPENROUTER_API_KEY),
    resolveProviderKeyFromVault(tenantId, 'pollinations', process.env.POLLINATIONS_API_KEY),
  ]);

  // 1. Google Gemini Native Image (suporta texto -> imagem e imagem de referência -> imagem!)
  if (engine === 'auto_best' || engine === 'google_gemini_image') {
    if (geminiInfo.apiKey) {
      const geminiImg = await tryGenerateWithGoogleGeminiImage(geminiInfo.apiKey, prompt, referenceImageB64, attempts);
      if (geminiImg) {
        return {
          dataUrl: `data:image/png;base64,${geminiImg.png.toString('base64')}`,
          source: 'google_gemini_image',
          modelUsed: geminiImg.modelUsed,
          styleUsed: style,
          promptUsed: prompt,
          attempts,
        };
      }
    } else if (engine === 'google_gemini_image') {
      attempts.push('Google Gemini: nenhuma chave Gemini configurada no painel (aba 03.2)');
    }
  }

  // 2. Google Imagen (predict)
  if (
    engine === 'auto_best' ||
    engine === 'google_imagen_4' ||
    engine === 'google_imagen_3' ||
    engine === 'google_gemini_image'
  ) {
    if (geminiInfo.apiKey) {
      const imagenRes = await tryGenerateWithGoogleImagen(geminiInfo.apiKey, prompt, attempts);
      if (imagenRes) {
        return {
          dataUrl: `data:image/png;base64,${imagenRes.png.toString('base64')}`,
          source: 'gemini_imagen',
          modelUsed: imagenRes.modelUsed,
          styleUsed: style,
          promptUsed: prompt,
          attempts,
        };
      }
    } else if (engine === 'google_imagen_4' || engine === 'google_imagen_3') {
      attempts.push('Google Imagen: nenhuma chave Gemini configurada no painel (aba 03.2)');
    }
  }

  // 3. OpenAI GPT-Image-1 / DALL-E 3
  if (engine === 'auto_best' || engine === 'openai_gpt_image' || engine === 'openai_dalle3') {
    if (openAiKey) {
      const dalleRes = await tryGenerateWithOpenAiImage(openAiKey, prompt, styleSpec.photographic, engine, attempts);
      if (dalleRes) {
        return {
          dataUrl: `data:image/png;base64,${dalleRes.png.toString('base64')}`,
          source: 'openai_dalle3',
          modelUsed: dalleRes.modelUsed,
          styleUsed: style,
          promptUsed: prompt,
          attempts,
        };
      }
    } else if (engine === 'openai_gpt_image' || engine === 'openai_dalle3') {
      attempts.push('OpenAI: nenhuma chave OpenAI cadastrada no Cofre Multi-IA (aba 03.2)');
    }
  }

  // 4. OpenRouter Multimodal Image (Gemini Image / GPT-Image-1 / Flux 2 Pro via chave OpenRouter do cofre)
  if (engine === 'auto_best' || engine === 'openrouter_image') {
    if (openRouterKey) {
      const orRes = await tryGenerateWithOpenRouterImage(openRouterKey, prompt, referenceImageB64, attempts);
      if (orRes) {
        return {
          dataUrl: `data:image/png;base64,${orRes.png.toString('base64')}`,
          source: 'openrouter_image',
          modelUsed: orRes.modelUsed,
          styleUsed: style,
          promptUsed: prompt,
          attempts,
        };
      }
    } else if (engine === 'openrouter_image') {
      attempts.push('OpenRouter: nenhuma chave OpenRouter cadastrada no Cofre Multi-IA (aba 03.2)');
    }
  }

  // 5. Pollinations Flux 2026 (gen.pollinations.ai)
  if (engine === 'auto_best' || engine === 'flux_pro') {
    const fluxRes = await tryGenerateWithPollinationsFlux2026(prompt, pollinationsKey, attempts);
    if (fluxRes) {
      return {
        dataUrl: `data:image/png;base64,${fluxRes.png.toString('base64')}`,
        source: 'flux_pro',
        modelUsed: fluxRes.modelUsed,
        styleUsed: style,
        promptUsed: prompt,
        attempts,
      };
    }
  }

  if (options?.allowVectorFallback) {
    const fallbackPng = await buildCleanMonogramPng(_aiName, appearanceDescription);
    return {
      dataUrl: `data:image/png;base64,${fallbackPng.toString('base64')}`,
      source: 'stylized_svg',
      modelUsed: 'monogram-fallback',
      styleUsed: style,
      promptUsed: prompt,
      attempts,
    };
  }

  const summary = attempts.length > 0 ? attempts.slice(0, 4).join(' • ') : 'nenhuma chave de geração de imagem ativa';
  throw new Error(
    `Não foi possível gerar a imagem realista com os motores de IA no momento (${summary}). Configure uma chave Gemini (com geração de imagem), OpenAI ou OpenRouter na aba "03.2 · Chaves & Provedores", ou clique em "Anexar Foto" para enviar sua imagem diretamente.`
  );
}

/**
 * Analisa a foto de perfil da IA (gerada ou anexada pelo usuário) usando Google Gemini Vision
 * + extração real de cores dominantes via Sharp para criar figurinhas personalizadas fiéis à imagem padrão.
 */
export async function analyzeProfileImageForStickers(params: {
  tenantId?: string;
  avatarDataUrl?: string;
  aiName: string;
  appearanceDescription?: string;
}): Promise<ProfileVisualAnalysis> {
  const { tenantId, avatarDataUrl, aiName, appearanceDescription } = params;
  const fallbackPalette = pickPaletteFromDescription(appearanceDescription || '');
  let dominantColors = {
    primary: fallbackPalette.accent,
    secondary: fallbackPalette.bg2,
    accent: fallbackPalette.hair,
  };
  let analyzedFromImage = false;
  let imageB64 = '';

  if (avatarDataUrl && avatarDataUrl.startsWith('data:image/')) {
    imageB64 = avatarDataUrl.split(',')[1] || '';
    if (imageB64) {
      try {
        const buf = Buffer.from(imageB64, 'base64');
        const stats = await sharp(buf).stats();
        const r = stats.channels[0]?.mean ?? 16;
        const g = stats.channels[1]?.mean ?? 185;
        const b = stats.channels[2]?.mean ?? 129;
        const maxR = stats.channels[0]?.max ?? 120;
        const maxG = stats.channels[1]?.max ?? 220;
        const maxB = stats.channels[2]?.max ?? 180;
        dominantColors = {
          primary: rgbToHex(r, g, b),
          secondary: rgbToHex(r * 0.45, g * 0.45, b * 0.45),
          accent: rgbToHex(maxR * 0.85, maxG * 0.85, maxB * 0.85),
        };
        analyzedFromImage = true;
      } catch {}
    }
  }

  const defaultCustomTags: Partial<Record<StickerExpression, string>> = {
    feliz: 'HAHAHA!',
    zueira: 'OLHA SÓ!',
    pensativa: 'HMMM...',
    surpresa: 'CHOCADA!',
    brava: 'SEM BAGUNÇA!',
    amor: 'AMEI DEMAIS',
    top: 'APROVADO!',
    triste: 'POXA VIDA...',
  };

  if (imageB64 && tenantId) {
    try {
      const visionPrompt = [
        `Analise esta imagem de perfil da persona "${aiName}".`,
        appearanceDescription ? `Contexto adicional informado pelo usuário: ${appearanceDescription}` : '',
        `Descreva as características visuais exatas da pessoa/personagem na foto (cabelo, rosto, expressão, roupas, acessórios, iluminação e estilo visual) e sugira legendas curtas (máx 13 caracteres em maiúsculas) para 8 figurinhas de WhatsApp baseadas nela.`,
        `Retorne APENAS um JSON válido com o formato:`,
        JSON.stringify({
          characterSummaryPt: 'Resumo em português das características visuais identificadas na foto de perfil',
          characterPromptEn: 'Detailed English description of the exact person/character in the photo for consistent sticker generation',
          detectedStyle: 'Estilo visual detectado (ex: Fotografia Realista, 3D Pixar, Anime)',
          dominantHex: '#10b981',
          customTags: defaultCustomTags,
        }),
      ]
        .filter(Boolean)
        .join('\n');

      const visionRes = await aiRouterService.executeGeneration({
        tenantId,
        requireModality: 'vision',
        requireJson: true,
        temperature: 0.35,
        maxOutputTokens: 500,
        prompt: visionPrompt,
        imagePart: { mimeType: 'image/png', base64: imageB64 },
      });

      const rawJson = String(visionRes.text || '').replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(rawJson);
      if (parsed && typeof parsed === 'object') {
        return {
          characterSummaryPt:
            String(parsed.characterSummaryPt || '').trim() ||
            `Foto de perfil de ${aiName} analisada com sucesso (${appearanceDescription || 'visual personalizado'}).`,
          characterPromptEn:
            String(parsed.characterPromptEn || '').trim() ||
            `Portrait of ${aiName}, ${appearanceDescription || 'modern person'}`,
          detectedStyle: String(parsed.detectedStyle || 'Personalizado').trim(),
          dominantColors: {
            ...dominantColors,
            primary:
              typeof parsed.dominantHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.dominantHex)
                ? parsed.dominantHex
                : dominantColors.primary,
          },
          customTags: {
            ...defaultCustomTags,
            ...(parsed.customTags && typeof parsed.customTags === 'object' ? parsed.customTags : {}),
          },
          analyzedFromImage: true,
        };
      }
    } catch {
      // Continua com a análise local de pixels + descrição
    }
  }

  return {
    characterSummaryPt: analyzedFromImage
      ? `Foto de perfil de ${aiName} analisada (paleta dominante ${dominantColors.primary}${
          appearanceDescription ? ` • ${appearanceDescription}` : ''
        }).`
      : appearanceDescription
        ? `Visual baseado na descrição de ${aiName}: ${appearanceDescription}`
        : `Identidade visual padrão de ${aiName}.`,
    characterPromptEn: `Portrait of ${aiName}, ${appearanceDescription || 'charismatic person'}`,
    detectedStyle: analyzedFromImage ? 'Foto de Perfil Base Analisada' : 'Retrato Digital',
    dominantColors,
    customTags: defaultCustomTags,
    analyzedFromImage,
  };
}

export const STICKER_PRESETS: Array<{
  expression: StickerExpression;
  label: string;
  defaultTag: string;
  color: string;
  accentBg: string;
  badgeText: string;
  emotionPromptEn: string;
  modulate: { brightness: number; saturation: number };
}> = [
  {
    expression: 'feliz',
    label: 'Feliz / Rindo',
    defaultTag: 'HAHAHA!',
    color: '#10b981',
    accentBg: '#064e3b',
    badgeText: '😄',
    emotionPromptEn: 'laughing happily with a big joyful genuine smile, bright warm lighting, cheerful reaction',
    modulate: { brightness: 1.06, saturation: 1.15 },
  },
  {
    expression: 'zueira',
    label: 'Piscando / Zueira',
    defaultTag: 'OLHA SÓ!',
    color: '#f59e0b',
    accentBg: '#78350f',
    badgeText: '😜',
    emotionPromptEn: 'playful wink and cheeky smirk, fun mischievous expression, vibrant golden rim light',
    modulate: { brightness: 1.05, saturation: 1.2 },
  },
  {
    expression: 'pensativa',
    label: 'Pensativa / Analisando',
    defaultTag: 'HMMM...',
    color: '#38bdf8',
    accentBg: '#0c4a6e',
    badgeText: '🤔',
    emotionPromptEn: 'thoughtful expression with hand on chin, raised eyebrow, curious analytical look',
    modulate: { brightness: 1.0, saturation: 0.95 },
  },
  {
    expression: 'surpresa',
    label: 'Surpresa / Choque',
    defaultTag: 'CHOCADA!',
    color: '#a855f7',
    accentBg: '#4c1d95',
    badgeText: '😱',
    emotionPromptEn: 'wide-eyed amazed and shocked reaction, hands near cheeks, dramatic purple rim light',
    modulate: { brightness: 1.08, saturation: 1.18 },
  },
  {
    expression: 'brava',
    label: 'Brava / Olha a Regra',
    defaultTag: 'SEM BAGUNÇA!',
    color: '#ef4444',
    accentBg: '#7f1d1d',
    badgeText: '😤',
    emotionPromptEn: 'serious firm authoritative expression, crossed arms or stern look, dramatic red rim light',
    modulate: { brightness: 0.97, saturation: 1.22 },
  },
  {
    expression: 'amor',
    label: 'Amor / Carinho',
    defaultTag: 'AMEI DEMAIS',
    color: '#ec4899',
    accentBg: '#831843',
    badgeText: '😍',
    emotionPromptEn: 'warm affectionate smile making a subtle heart gesture, soft pink glowing aura, lovely expression',
    modulate: { brightness: 1.06, saturation: 1.16 },
  },
  {
    expression: 'top',
    label: 'Joinha / Aprovado',
    defaultTag: 'APROVADO!',
    color: '#22c55e',
    accentBg: '#14532d',
    badgeText: '🔥',
    emotionPromptEn: 'confident thumbs up gesture, proud charismatic smile, emerald victory lighting',
    modulate: { brightness: 1.05, saturation: 1.12 },
  },
  {
    expression: 'triste',
    label: 'Triste / Dramática',
    defaultTag: 'POXA VIDA...',
    color: '#64748b',
    accentBg: '#1e293b',
    badgeText: '🥺',
    emotionPromptEn: 'pouty dramatic sad expression, expressive eyes, cool blue moody lighting',
    modulate: { brightness: 0.94, saturation: 0.78 },
  },
];

async function renderStickerWebpFromPortrait(params: {
  portraitPng: Buffer;
  aiName: string;
  tagText: string;
  badgeText: string;
  borderColor: string;
  accentBg: string;
  layoutStyle?: StickerModelStyle;
  hasAudio?: boolean;
  modulate?: { brightness: number; saturation: number };
}): Promise<Buffer> {
  const { portraitPng, aiName, tagText, badgeText, borderColor, accentBg, modulate, layoutStyle, hasAudio } = params;

  let processedPortrait = sharp(portraitPng).rotate().resize(436, 436, { fit: 'cover', position: 'attention' });
  if (modulate) {
    processedPortrait = processedPortrait.modulate(modulate);
  }
  const squarePng = await processedPortrait.png().toBuffer();

  // Se o usuário escolheu um layout dedicado do catálogo (polaroid, neon, minimal_badge, meme_impact, audio_wave)
  if (
    layoutStyle &&
    ['neon_cyber', 'minimal_badge', 'meme_impact', 'polaroid_retro', 'audio_wave', 'spotify_music'].includes(
      layoutStyle
    )
  ) {
    const styled = await renderStyledStickerWebp({
      inputBuffer: squarePng,
      style: layoutStyle,
      captionText: tagText,
      authorName: aiName,
      hasAudioBadge: hasAudio,
      allowAiGeneration: false,
    });
    return styled.webp;
  }

  const resized416 = await sharp(squarePng).resize(416, 416, { fit: 'cover' }).png().toBuffer();
  const maskSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="416" height="416">
      <rect x="8" y="8" width="400" height="400" rx="116" fill="#ffffff"/>
    </svg>`
  );
  const maskedPortrait = await sharp(resized416)
    .composite([{ input: maskSvg, blend: 'dest-in' }])
    .png()
    .toBuffer();

  const cleanTag = escapeXml(String(tagText || 'TOP!').toUpperCase().slice(0, 18));
  const cleanName = escapeXml(String(aiName || 'IA').toUpperCase().slice(0, 18));
  const fontSize = cleanTag.length > 14 ? 22 : cleanTag.length > 11 ? 26 : 32;

  const audioPill = hasAudio
    ? `<rect x="44" y="54" width="114" height="36" rx="18" fill="#059669" stroke="#ffffff" stroke-width="5"/>
       <polygon points="62,64 62,80 76,72" fill="#ffffff"/>
       <rect x="84" y="66" width="4" height="12" rx="2" fill="#ffffff"/>
       <rect x="92" y="61" width="4" height="22" rx="2" fill="#ffffff"/>
       <rect x="100" y="65" width="4" height="14" rx="2" fill="#ffffff"/>
       <rect x="108" y="68" width="4" height="8" rx="2" fill="#ffffff"/>
       <text x="122" y="77" font-family="DejaVu Sans, Noto Sans, Liberation Sans, Arial, sans-serif" font-size="13" font-weight="900" fill="#ffffff">SOM</text>`
    : '';

  const frameSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs>
      <linearGradient id="ribbon" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${borderColor}"/>
        <stop offset="100%" stop-color="${accentBg}"/>
      </linearGradient>
    </defs>
    <rect x="48" y="24" width="416" height="416" rx="122" fill="none" stroke="#ffffff" stroke-width="18"/>
    <rect x="48" y="24" width="416" height="416" rx="122" fill="none" stroke="${borderColor}" stroke-width="8"/>

    ${audioPill}

    <circle cx="430" cy="68" r="40" fill="${accentBg}" stroke="#ffffff" stroke-width="7"/>
    <circle cx="430" cy="68" r="35" fill="none" stroke="${borderColor}" stroke-width="3"/>
    <text x="430" y="82" text-anchor="middle" font-family="Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, Arial, sans-serif" font-size="38">${escapeXml(
      badgeText
    )}</text>

    <rect x="176" y="10" width="160" height="30" rx="15" fill="#0f172a" stroke="${borderColor}" stroke-width="3"/>
    <text x="256" y="30" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Liberation Sans, Arial, sans-serif" font-size="14" font-weight="900" letter-spacing="1.5" fill="#ffffff">${cleanName}</text>

    <rect x="52" y="408" width="408" height="78" rx="39" fill="url(#ribbon)" stroke="#ffffff" stroke-width="9"/>
    <text x="256" y="458" text-anchor="middle" font-family="Arial Black, Impact, Arial, sans-serif" font-size="${fontSize}" font-weight="900" fill="#ffffff">${cleanTag}</text>
  </svg>`;

  return sharp({
    create: { width: 512, height: 512, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([
      { input: maskedPortrait, top: 24, left: 48 },
      { input: Buffer.from(frameSvg), top: 0, left: 0 },
    ])
    .webp({ quality: 88 })
    .toBuffer();
}

export async function generateExpressionStickerPack(
  avatarDataUrl: string | undefined,
  aiName: string,
  appearanceDescription?: string,
  options?: {
    tenantId?: string;
    stickerMode?: AiStickerGenerationMode;
    layoutStyle?: StickerModelStyle;
  }
): Promise<{
  stickerPack: AiStickerItem[];
  visualAnalysis: ProfileVisualAnalysis;
}> {
  const visualAnalysis = await analyzeProfileImageForStickers({
    tenantId: options?.tenantId,
    avatarDataUrl,
    aiName,
    appearanceDescription,
  });

  let basePng: Buffer;
  let referenceB64 = '';
  if (avatarDataUrl && avatarDataUrl.startsWith('data:image/')) {
    referenceB64 = avatarDataUrl.split(',')[1] || '';
    basePng = await sharp(Buffer.from(referenceB64, 'base64'))
      .rotate()
      .resize(512, 512, { fit: 'cover' })
      .png()
      .toBuffer();
  } else {
    const portrait = await buildCleanMonogramPng(aiName, appearanceDescription || '');
    basePng = await sharp(portrait).resize(512, 512).png().toBuffer();
    referenceB64 = basePng.toString('base64');
  }

  let geminiKey = '';
  if (options?.tenantId && options?.stickerMode === 'ai_character_variations') {
    const k = await tenantService.resolveGeminiKey(options.tenantId).catch(() => ({ apiKey: '' }));
    geminiKey = k.apiKey || '';
  }

  const items: AiStickerItem[] = [];
  for (const preset of STICKER_PRESETS) {
    let portraitForEmotion = basePng;

    if (geminiKey && options?.stickerMode === 'ai_character_variations') {
      const varPrompt = `Create a crisp square sticker portrait of this EXACT same person/character (${visualAnalysis.characterPromptEn}) reacting with the emotion: ${preset.emotionPromptEn}. Preserve the exact same face identity, hair, outfit and photography/art style as the attached reference image. No text inside image.`;
      const varied = await tryGenerateWithGoogleGeminiImage(geminiKey, varPrompt, referenceB64);
      if (varied?.png) {
        portraitForEmotion = varied.png;
      }
    }

    const customTag = visualAnalysis.customTags[preset.expression] || preset.defaultTag;
    const webp = await renderStickerWebpFromPortrait({
      portraitPng: portraitForEmotion,
      aiName,
      tagText: customTag,
      badgeText: preset.badgeText,
      borderColor: preset.color,
      accentBg: preset.accentBg,
      layoutStyle: options?.layoutStyle,
      modulate: preset.modulate,
    });

    items.push({
      id: uuidv4(),
      expression: preset.expression,
      label: preset.label,
      tag: customTag,
      layoutStyle: options?.layoutStyle || 'die_cut_clean',
      stickerSha256: computeBufferSha256Base64(webp),
      dataUrl: `data:image/webp;base64,${webp.toString('base64')}`,
    });
  }

  return { stickerPack: items, visualAnalysis };
}

export async function generateSingleCustomSticker(params: {
  tenantId?: string;
  avatarDataUrl?: string;
  aiName: string;
  appearanceDescription?: string;
  expression: StickerExpression;
  customTag: string;
  stickerMode?: AiStickerGenerationMode;
  layoutStyle?: StickerModelStyle;
  audioDataUrl?: string;
  audioMimetype?: string;
  audioText?: string;
  audioFilter?: string;
  audioDurationSec?: number;
}): Promise<AiStickerItem> {
  const preset =
    STICKER_PRESETS.find((p) => p.expression === params.expression) || STICKER_PRESETS[0];

  let basePng: Buffer;
  let referenceB64 = '';
  if (params.avatarDataUrl && params.avatarDataUrl.startsWith('data:image/')) {
    referenceB64 = params.avatarDataUrl.split(',')[1] || '';
    basePng = await sharp(Buffer.from(referenceB64, 'base64'))
      .rotate()
      .resize(512, 512, { fit: 'cover' })
      .png()
      .toBuffer();
  } else {
    const portrait = await buildCleanMonogramPng(params.aiName, params.appearanceDescription || '');
    basePng = await sharp(portrait).resize(512, 512).png().toBuffer();
    referenceB64 = basePng.toString('base64');
  }

  if (params.tenantId && params.stickerMode === 'ai_character_variations') {
    const k = await tenantService.resolveGeminiKey(params.tenantId).catch(() => ({ apiKey: '' }));
    if (k.apiKey) {
      const varied = await tryGenerateWithGoogleGeminiImage(
        k.apiKey,
        `Create a square sticker portrait of this EXACT same person/character reacting with: ${preset.emotionPromptEn}, vibe "${params.customTag}". Keep the exact same face, hair and visual style as the reference image. No overlaid text.`,
        referenceB64
      );
      if (varied?.png) {
        basePng = varied.png;
      }
    }
  }

  const tagText = String(params.customTag || preset.defaultTag).trim().slice(0, 26);
  const webp = await renderStickerWebpFromPortrait({
    portraitPng: basePng,
    aiName: params.aiName,
    tagText,
    badgeText: preset.badgeText,
    borderColor: preset.color,
    accentBg: preset.accentBg,
    layoutStyle: params.layoutStyle,
    hasAudio: Boolean(params.audioDataUrl),
    modulate: preset.modulate,
  });

  return {
    id: uuidv4(),
    expression: preset.expression,
    label: `${preset.label} (${tagText.toUpperCase().slice(0, 18)})`,
    tag: tagText,
    layoutStyle: params.layoutStyle || 'die_cut_clean',
    stickerSha256: computeBufferSha256Base64(webp),
    dataUrl: `data:image/webp;base64,${webp.toString('base64')}`,
    ...(params.audioDataUrl
      ? {
          audioDataUrl: params.audioDataUrl,
          audioMimetype: params.audioMimetype || 'audio/mpeg',
          audioText: params.audioText,
          audioFilter: params.audioFilter || 'normal',
          audioDurationSec: params.audioDurationSec || 0,
        }
      : {}),
  };
}

/**
 * Renderiza uma figurinha WebP 512x512 usando um dos 12 modelos selecionáveis do Estúdio v3.
 * 9 estilos locais são 100% 0-tokens; 3 estilos generativos (chibi_3d, anime_pop, cartoon_pop)
 * usam Gemini Image / OpenAI / OpenRouter / Flux com fallback seguro local caso não haja chave.
 */
export async function renderStyledStickerWebp(params: {
  inputBuffer?: Buffer | null;
  style: StickerModelStyle;
  captionText?: string;
  authorName?: string;
  timestampText?: string;
  audioBars?: number[];
  audioDurationSec?: number;
  hasAudioBadge?: boolean;
  tenantId?: string;
  allowAiGeneration?: boolean;
}): Promise<{ webp: Buffer; styleUsed: StickerModelStyle; usedAi: boolean }> {
  const spec = STICKER_MODEL_CATALOG.find((s) => s.id === params.style) || STICKER_MODEL_CATALOG[0];
  const caption = String(params.captionText || '').trim();
  const author = String(params.authorName || 'NexusWA').trim();

  // 1. Estilo tipográfico Brat / Viral
  if (spec.id === 'brat_aesthetic') {
    const lines = wrapTextLines((caption || 'nexuswa').toLowerCase().slice(0, 68), 14, 4);
    const fontSize = lines.length <= 2 ? 64 : 48;
    const startY = 256 - ((lines.length - 1) * (fontSize + 10)) / 2 + fontSize * 0.35;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
      <rect x="20" y="20" width="472" height="472" rx="64" fill="#8ace00" stroke="#ffffff" stroke-width="14"/>
      ${lines
        .map(
          (line, idx) =>
            `<text x="256" y="${Math.round(startY + idx * (fontSize + 10))}" text-anchor="middle" font-family="Arial Narrow, Helvetica, Arial, sans-serif" font-size="${fontSize}" font-weight="700" fill="#09090b">${escapeXml(
              line
            )}</text>`
        )
        .join('')}
    </svg>`;
    const webp = await sharp(Buffer.from(svg)).webp({ quality: 88 }).toBuffer();
    return { webp, styleUsed: 'brat_aesthetic', usedAi: false };
  }

  // 2. Quote Card / Balão WhatsApp (com avatar circular + nome + fala + hora)
  if (spec.id === 'quote_card') {
    const msgLines = wrapTextLines(caption || 'Essa frase merece virar figurinha no grupo!', 20, 5);
    const timeStr = escapeXml(
      params.timestampText ||
        new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    );
    const initials = escapeXml(
      author
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() || '')
        .join('') || 'NW'
    );
    const bubbleHeight = Math.max(180, 96 + msgLines.length * 38);
    const bubbleTop = Math.round((512 - bubbleHeight) / 2);
    const avatarTop = bubbleTop + 14;

    const composites: Array<{ input: Buffer; top: number; left: number }> = [];
    if (params.inputBuffer) {
      const avMask = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="84" height="84"><circle cx="42" cy="42" r="42" fill="#fff"/></svg>`
      );
      const avCircle = await sharp(params.inputBuffer)
        .rotate()
        .resize(84, 84, { fit: 'cover' })
        .composite([{ input: avMask, blend: 'dest-in' }])
        .png()
        .toBuffer();
      composites.push({ input: avCircle, top: avatarTop, left: 22 });
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
      ${
        !params.inputBuffer
          ? `<circle cx="64" cy="${avatarTop + 42}" r="42" fill="#10b981" stroke="#ffffff" stroke-width="4"/>
             <text x="64" y="${avatarTop + 55}" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Liberation Sans, Arial, sans-serif" font-size="32" font-weight="900" fill="#04190f">${initials}</text>`
          : `<circle cx="64" cy="${avatarTop + 42}" r="42" fill="none" stroke="#10b981" stroke-width="4"/>`
      }
      <path d="M 118 ${bubbleTop + 26} L 136 ${bubbleTop + 14} L 136 ${bubbleTop + 44} Z" fill="#182229"/>
      <rect x="130" y="${bubbleTop}" width="362" height="${bubbleHeight}" rx="28" fill="#182229" stroke="#2a3942" stroke-width="4"/>
      <text x="154" y="${bubbleTop + 40}" font-family="DejaVu Sans, Noto Sans, Liberation Sans, Arial, sans-serif" font-size="22" font-weight="800" fill="#34d399">${escapeXml(
        author.slice(0, 22)
      )}</text>
      ${msgLines
        .map(
          (line, idx) =>
            `<text x="154" y="${bubbleTop + 80 + idx * 36}" font-family="DejaVu Sans, Noto Sans, Liberation Sans, Arial, sans-serif" font-size="24" font-weight="600" fill="#f1f5f9">${escapeXml(
              line
            )}</text>`
        )
        .join('')}
      <text x="468" y="${bubbleTop + bubbleHeight - 18}" text-anchor="end" font-family="DejaVu Sans, Noto Sans, Liberation Sans, Arial, sans-serif" font-size="16" font-weight="600" fill="#8696a0">${timeStr} ✓✓</text>
    </svg>`;

    composites.unshift({ input: Buffer.from(svg), top: 0, left: 0 });
    const webp = await sharp({
      create: { width: 512, height: 512, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite(composites)
      .webp({ quality: 90 })
      .toBuffer();
    return { webp, styleUsed: 'quote_card', usedAi: false };
  }

  // 3. Audio Waveform Card (Figurinha Falante Estática — versão animada vive em mediaStickerToolsService)
  if (spec.id === 'audio_wave') {
    const durSec = Math.max(1, Math.round(params.audioDurationSec || 5));
    const durLabel = `${Math.floor(durSec / 60)}:${String(durSec % 60).padStart(2, '0')}`;
    const bars =
      Array.isArray(params.audioBars) && params.audioBars.length >= 16
        ? params.audioBars.slice(0, 24)
        : [22, 48, 72, 38, 86, 64, 94, 52, 78, 34, 88, 96, 62, 44, 80, 68, 92, 54, 70, 40, 60, 32, 46, 26];
    const quoteLines = wrapTextLines(caption || 'Toque / reenvie para ouvir o áudio!', 24, 3);

    const composites: Array<{ input: Buffer; top: number; left: number }> = [];
    if (params.inputBuffer) {
      const mask = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><circle cx="48" cy="48" r="48" fill="#fff"/></svg>`
      );
      const av = await sharp(params.inputBuffer)
        .rotate()
        .resize(96, 96, { fit: 'cover' })
        .composite([{ input: mask, blend: 'dest-in' }])
        .png()
        .toBuffer();
      composites.push({ input: av, top: 88, left: 48 });
    }

    const barSvg = bars
      .map((hPct, i) => {
        const clamped = Math.max(12, Math.min(100, hPct));
        const bh = Math.round((clamped / 100) * 84);
        const x = 136 + i * 13;
        const y = 266 - Math.round(bh / 2);
        const col = i < 14 ? '#34d399' : '#475569';
        return `<rect x="${x}" y="${y}" width="8" height="${bh}" rx="4" fill="${col}"/>`;
      })
      .join('');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
      <defs>
        <linearGradient id="audiobg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#0b151e"/>
          <stop offset="100%" stop-color="#062820"/>
        </linearGradient>
      </defs>
      <rect x="20" y="54" width="472" height="404" rx="44" fill="url(#audiobg)" stroke="#10b981" stroke-width="8"/>
      <rect x="20" y="54" width="472" height="404" rx="44" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="2"/>

      <!-- Selo Áudio Falante -->
      <rect x="314" y="74" width="154" height="32" rx="16" fill="#10b981" fill-opacity="0.22" stroke="#34d399" stroke-width="2"/>
      <text x="391" y="95" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Liberation Sans, Arial, sans-serif" font-size="13" font-weight="900" letter-spacing="1" fill="#6ee7b7">ÁUDIO FALANTE</text>

      ${
        !params.inputBuffer
          ? `<circle cx="96" cy="136" r="48" fill="#10b981" fill-opacity="0.2" stroke="#34d399" stroke-width="4"/>
             <text x="96" y="152" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Liberation Sans, Arial, sans-serif" font-size="38" font-weight="900" fill="#6ee7b7">${escapeXml(
               author.slice(0, 2).toUpperCase()
             )}</text>`
          : `<circle cx="96" cy="136" r="48" fill="none" stroke="#34d399" stroke-width="4"/>`
      }
      <text x="164" y="130" font-family="DejaVu Sans, Noto Sans, Liberation Sans, Arial, sans-serif" font-size="24" font-weight="800" fill="#ffffff">${escapeXml(
        author.slice(0, 16)
      )}</text>
      <text x="164" y="160" font-family="DejaVu Sans, Noto Sans, Liberation Sans, Arial, sans-serif" font-size="16" font-weight="600" fill="#94a3b8">Nota de Voz • ${durLabel}</text>

      <!-- Botão Play + Waveform -->
      <circle cx="84" cy="266" r="34" fill="#10b981"/>
      <polygon points="75,250 75,282 102,266" fill="#04190f"/>
      ${barSvg}

      <!-- Legenda / Transcrição -->
      <rect x="44" y="330" width="424" height="104" rx="22" fill="#0f172a" fill-opacity="0.82" stroke="#1e293b" stroke-width="2"/>
      ${quoteLines
        .map(
          (l, idx) =>
            `<text x="256" y="${366 + idx * 30}" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Liberation Sans, Arial, sans-serif" font-size="${
              quoteLines.length > 2 ? 21 : 24
            }" font-weight="700" fill="#f8fafc">${idx === 0 ? '“' : ''}${escapeXml(l)}${
              idx === quoteLines.length - 1 ? '”' : ''
            }</text>`
        )
        .join('')}
    </svg>`;

    composites.unshift({ input: Buffer.from(svg), top: 0, left: 0 });
    const webp = await sharp({
      create: { width: 512, height: 512, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite(composites)
      .webp({ quality: 88 })
      .toBuffer();
    return { webp, styleUsed: 'audio_wave', usedAi: false };
  }

  let workingPng: Buffer | null = null;
  let usedAi = false;

  if (spec.category === 'ai_generative' && params.allowAiGeneration !== false) {
    const referenceB64 = params.inputBuffer
      ? (await sharp(params.inputBuffer).rotate().resize(512, 512, { fit: 'cover' }).png().toBuffer()).toString('base64')
      : undefined;
    const aiPrompt = `${spec.promptHintEn || 'Vibrant WhatsApp sticker artwork'}. Subject: ${
      caption ||
      (referenceB64
        ? 'transform the exact person/subject from the attached reference photo preserving likeness'
        : 'charismatic expressive character')
    }. Square 1:1 sticker composition, no watermark, no text.`;

    if (params.tenantId) {
      const [keyInfo, openAiKey, openRouterKey] = await Promise.all([
        tenantService.resolveGeminiKey(params.tenantId).catch(() => ({ apiKey: '' })),
        resolveProviderKeyFromVault(params.tenantId, 'openai', process.env.OPENAI_API_KEY),
        resolveProviderKeyFromVault(params.tenantId, 'openrouter', process.env.OPENROUTER_API_KEY),
      ]);
      if (keyInfo.apiKey) {
        const gen = await tryGenerateWithGoogleGeminiImage(keyInfo.apiKey, aiPrompt, referenceB64);
        if (gen?.png) {
          workingPng = gen.png;
          usedAi = true;
        }
      }
      if (!workingPng && openRouterKey) {
        const gen = await tryGenerateWithOpenRouterImage(openRouterKey, aiPrompt, referenceB64);
        if (gen?.png) {
          workingPng = gen.png;
          usedAi = true;
        }
      }
      if (!workingPng && openAiKey && !referenceB64) {
        const gen = await tryGenerateWithOpenAiImage(openAiKey, aiPrompt, false, 'openai_gpt_image');
        if (gen?.png) {
          workingPng = gen.png;
          usedAi = true;
        }
      }
    }
    if (!workingPng && !referenceB64) {
      const flux = await tryGenerateWithPollinationsFlux2026(aiPrompt);
      if (flux?.png) {
        workingPng = flux.png;
        usedAi = true;
      }
    }
  }

  if (!workingPng) {
    if (params.inputBuffer) {
      workingPng = await sharp(params.inputBuffer)
        .rotate()
        .resize(440, 440, { fit: 'cover', position: 'attention' })
        .png()
        .toBuffer();
    } else {
      workingPng = await buildCleanMonogramPng(caption.slice(0, 12) || 'NEXUS', caption || spec.label);
    }
  }

  // 4. Polaroid Retrô
  if (spec.id === 'polaroid_retro') {
    const photo = await sharp(workingPng).resize(380, 336, { fit: 'cover', position: 'attention' }).png().toBuffer();
    const note = escapeXml((caption || author || 'MEMÓRIA VIP').slice(0, 24));
    const frameSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
      <rect x="44" y="24" width="424" height="464" rx="20" fill="#fafafa" stroke="#e2e8f0" stroke-width="4"/>
      <rect x="66" y="46" width="380" height="336" rx="8" fill="#0f172a"/>
      <text x="256" y="442" text-anchor="middle" font-family="Georgia, Comic Sans MS, serif" font-style="italic" font-size="30" font-weight="700" fill="#18181b">${note}</text>
      <circle cx="434" cy="442" r="8" fill="#f97316"/>
    </svg>`;
    const webp = await sharp({
      create: { width: 512, height: 512, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite([
        { input: Buffer.from(frameSvg), top: 0, left: 0 },
        { input: photo, top: 46, left: 66 },
      ])
      .webp({ quality: 90 })
      .toBuffer();
    return { webp, styleUsed: 'polaroid_retro', usedAi };
  }

  // 5. Card Música / Spotify Player
  if (spec.id === 'spotify_music') {
    const parts = caption.includes('|') ? caption.split('|') : [caption || 'Tocando Agora', author];
    const rawSong = (parts[0] || 'Tocando Agora').trim().slice(0, 28);
    const songTitle = escapeXml(rawSong);
    const songFontSize = rawSong.length > 22 ? 21 : rawSong.length > 17 ? 24 : 26;
    const artistName = escapeXml((parts[1] || author || 'NexusWA').trim().slice(0, 28));
    const cover = await sharp(workingPng).resize(280, 280, { fit: 'cover', position: 'attention' }).png().toBuffer();
    const coverMask = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="280" height="280"><rect width="280" height="280" rx="22" fill="#fff"/></svg>`
    );
    const roundedCover = await sharp(cover).composite([{ input: coverMask, blend: 'dest-in' }]).png().toBuffer();
    const playerSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
      <defs>
        <linearGradient id="spbg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#143d29"/>
          <stop offset="100%" stop-color="#090d12"/>
        </linearGradient>
      </defs>
      <rect x="28" y="16" width="456" height="480" rx="38" fill="url(#spbg)" stroke="#1db954" stroke-width="6"/>
      <text x="64" y="360" font-family="DejaVu Sans, Noto Sans, Liberation Sans, Arial, sans-serif" font-size="${songFontSize}" font-weight="900" fill="#ffffff">${songTitle}</text>
      <text x="64" y="388" font-family="DejaVu Sans, Noto Sans, Liberation Sans, Arial, sans-serif" font-size="18" font-weight="600" fill="#94a3b8">${artistName}</text>
      <rect x="64" y="408" width="384" height="7" rx="3.5" fill="#334155"/>
      <rect x="64" y="408" width="236" height="7" rx="3.5" fill="#1db954"/>
      <circle cx="300" cy="411.5" r="9" fill="#ffffff"/>
      <circle cx="256" cy="456" r="24" fill="#ffffff"/>
      <polygon points="249,445 249,467 268,456" fill="#090d12"/>
      <polygon points="186,446 186,466 170,456" fill="#cbd5e1"/>
      <polygon points="326,446 326,466 342,456" fill="#cbd5e1"/>
    </svg>`;
    const webp = await sharp({
      create: { width: 512, height: 512, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite([
        { input: Buffer.from(playerSvg), top: 0, left: 0 },
        { input: roundedCover, top: 44, left: 116 },
      ])
      .webp({ quality: 90 })
      .toBuffer();
    return { webp, styleUsed: 'spotify_music', usedAi };
  }

  // 6. Recorte circular minimalista
  if (spec.id === 'minimal_badge') {
    const circleMask = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="440"><circle cx="220" cy="220" r="210" fill="#ffffff"/></svg>`
    );
    const circular = await sharp(workingPng)
      .resize(440, 440, { fit: 'cover' })
      .composite([{ input: circleMask, blend: 'dest-in' }])
      .png()
      .toBuffer();
    const borderSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
      <circle cx="256" cy="256" r="218" fill="none" stroke="#ffffff" stroke-width="18"/>
      <circle cx="256" cy="256" r="218" fill="none" stroke="${spec.accentColor}" stroke-width="7"/>
      ${
        caption
          ? `<rect x="76" y="424" width="360" height="62" rx="31" fill="#0f172a" stroke="#ffffff" stroke-width="6"/>
             <text x="256" y="464" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-size="26" font-weight="900" fill="#ffffff">${escapeXml(
               caption.toUpperCase().slice(0, 18)
             )}</text>`
          : ''
      }
    </svg>`;
    const webp = await sharp({
      create: { width: 512, height: 512, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite([
        { input: circular, top: 36, left: 36 },
        { input: Buffer.from(borderSvg), top: 0, left: 0 },
      ])
      .webp({ quality: 88 })
      .toBuffer();
    return { webp, styleUsed: spec.id, usedAi };
  }

  // 7. Meme Clássico Impact (topo | base)
  if (spec.id === 'meme_impact') {
    const parts = caption.includes('|') ? caption.split('|') : ['', caption];
    const topLine = escapeXml((parts[0] || '').trim().toUpperCase().slice(0, 22));
    const botLine = escapeXml((parts[1] || parts[0] || 'HAHAHA!').trim().toUpperCase().slice(0, 22));
    const baseImg = await sharp(workingPng).resize(488, 488, { fit: 'cover' }).png().toBuffer();
    const mask = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="488" height="488"><rect x="0" y="0" width="488" height="488" rx="48" fill="#fff"/></svg>`
    );
    const rounded = await sharp(baseImg).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
    const overlaySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
      <rect x="12" y="12" width="488" height="488" rx="48" fill="none" stroke="#ffffff" stroke-width="10"/>
      ${
        topLine
          ? `<text x="256" y="76" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Liberation Sans, Impact, sans-serif" font-size="42" font-weight="900" fill="#ffffff" stroke="#000000" stroke-width="8" paint-order="stroke">${topLine}</text>`
          : ''
      }
      <text x="256" y="468" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Liberation Sans, Impact, sans-serif" font-size="44" font-weight="900" fill="#ffffff" stroke="#000000" stroke-width="9" paint-order="stroke">${botLine}</text>
    </svg>`;
    const webp = await sharp({
      create: { width: 512, height: 512, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite([
        { input: rounded, top: 12, left: 12 },
        { input: Buffer.from(overlaySvg), top: 0, left: 0 },
      ])
      .webp({ quality: 88 })
      .toBuffer();
    return { webp, styleUsed: 'meme_impact', usedAi };
  }

  // 8. Die-Cut Clean / Neon Cyber / IA estilizados com contorno branco + moldura
  const borderCol = spec.id === 'neon_cyber' ? '#a855f7' : spec.accentColor;
  const squircleMask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="436" height="436"><rect x="0" y="0" width="436" height="436" rx="92" fill="#ffffff"/></svg>`
  );
  const masked = await sharp(workingPng)
    .resize(436, 436, { fit: 'cover' })
    .composite([{ input: squircleMask, blend: 'dest-in' }])
    .png()
    .toBuffer();

  const audioBadgeSvg = params.hasAudioBadge
    ? `<rect x="44" y="42" width="110" height="34" rx="17" fill="#059669" stroke="#ffffff" stroke-width="5"/>
       <polygon points="60,51 60,67 74,59" fill="#ffffff"/>
       <text x="84" y="64" font-family="DejaVu Sans, Noto Sans, Liberation Sans, Arial, sans-serif" font-size="13" font-weight="900" fill="#ffffff">ÁUDIO</text>`
    : '';

  const captionBar = caption
    ? `<rect x="64" y="420" width="384" height="68" rx="34" fill="#090d16" stroke="#ffffff" stroke-width="7"/>
       <rect x="64" y="420" width="384" height="68" rx="34" fill="none" stroke="${borderCol}" stroke-width="3"/>
       <text x="256" y="464" text-anchor="middle" font-family="Arial Black, Impact, sans-serif" font-size="28" font-weight="900" fill="#ffffff">${escapeXml(
         caption.toUpperCase().slice(0, 18)
       )}</text>`
    : '';

  const frameSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
    <rect x="38" y="28" width="436" height="436" rx="96" fill="none" stroke="#ffffff" stroke-width="20"/>
    ${
      spec.id === 'neon_cyber'
        ? `<rect x="38" y="28" width="436" height="436" rx="96" fill="none" stroke="#c084fc" stroke-width="10"/>
           <rect x="28" y="18" width="456" height="456" rx="104" fill="none" stroke="#22d3ee" stroke-width="4" stroke-opacity="0.75"/>`
        : `<rect x="38" y="28" width="436" height="436" rx="96" fill="none" stroke="${borderCol}" stroke-width="6"/>`
    }
    ${audioBadgeSvg}
    ${captionBar}
  </svg>`;

  const webp = await sharp({
    create: { width: 512, height: 512, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([
      { input: masked, top: 28, left: 38 },
      { input: Buffer.from(frameSvg), top: 0, left: 0 },
    ])
    .webp({ quality: 88 })
    .toBuffer();

  return { webp, styleUsed: spec.id, usedAi };
}

/**
 * Gera foto/capa personalizada em alta definição para Grupos e Comunidades WhatsApp.
 */
export async function generateGroupCoverImage(params: {
  tenantId: string;
  groupName: string;
  groupDescription?: string;
  customPrompt?: string;
  visualStyle?: AiVisualStyle;
  imageEngine?: AiImageEngine;
}): Promise<{
  dataUrl: string;
  source: string;
  modelUsed: string;
  styleUsed: AiVisualStyle;
}> {
  const style: AiVisualStyle = params.visualStyle || 'executive_clean';
  const theme = params.customPrompt?.trim() || params.groupDescription?.slice(0, 180) || params.groupName;
  const desc = `Emblema ou imagem de capa quadrada icônica para o grupo "${params.groupName}". Tema central: ${theme}. Composição limpa e legível mesmo em ícone circular pequeno, sem texto ilegível.`;

  return await generateAiAvatarImage(params.tenantId, params.groupName, desc, {
    imageEngine: params.imageEngine || 'auto_best',
    visualStyle: style,
    allowVectorFallback: true,
  });
}
