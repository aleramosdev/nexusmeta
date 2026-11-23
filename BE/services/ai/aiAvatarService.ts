import { v4 as uuidv4 } from 'uuid';
import sharp from 'sharp';
import { aiRepository } from '../../repositories/aiRepository.js';
import { resilientFetch } from '../../shared/resilience/httpResilience.js';
import type { StickerModelStyle } from '../../types/index.js';
import { cryptoService } from '../security/cryptoService.js';
import { tenantService } from '../tenantService.js';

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
  | 'flux_pro';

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
    description: 'Legenda viral topo/rodapé em fonte negrito branca com contorno preto forte.',
    aliases: ['meme', 'impact', 'legenda', 'zoeira', '2'],
    accentColor: '#f59e0b',
  },
  {
    id: 'neon_cyber',
    label: 'Moldura Neon Gamer',
    shortTag: '0 Tokens',
    category: 'local_free',
    description: 'Brilho neon futurista adaptado à paleta dominante da foto com acabamento dark.',
    aliases: ['neon', 'cyber', 'gamer', 'brilho', '3'],
    accentColor: '#a855f7',
  },
  {
    id: 'minimal_badge',
    label: 'Selo Redondo Minimalista',
    shortTag: '0 Tokens',
    category: 'local_free',
    description: 'Recorte circular elegante estilo selo/badge corporativo ou VIP.',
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
    id: 'chibi_3d',
    label: 'Chibi 3D / Pixar IA',
    shortTag: 'IA Generativa',
    category: 'ai_generative',
    description: 'Recria o rosto/tema em mascote 3D estilo Pixar/Disney expressivo para figurinha.',
    aliases: ['chibi', '3d', 'pixar', 'boneco', '6'],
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
    aliases: ['anime', 'manga', 'otaku', 'desenho', '7'],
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
    aliases: ['cartoon', 'hq', 'pop', 'quadrinhos', 'comic', '8'],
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

export type AiVisualStyle =
  | 'realistic_photo'
  | '3d_pixar'
  | 'anime_modern'
  | 'cyberpunk_neon'
  | 'executive_clean'
  | 'comic_pop';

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
}

export interface AiCustomization {
  avatarDataUrl?: string;
  appearanceDescription?: string;
  imageEngine?: AiImageEngine;
  visualStyle?: AiVisualStyle;
  stickerMode?: AiStickerGenerationMode;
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
  creativityStyle: 'balanced',
};

export const VISUAL_STYLE_PROMPTS: Record<AiVisualStyle, { label: string; promptEn: string }> = {
  realistic_photo: {
    label: 'Fotografia Realista de Estúdio 8K',
    promptEn:
      'Ultra-realistic 8k studio portrait photography, 85mm f/1.4 lens, natural skin texture, cinematic rim lighting, expressive eyes, professional color grading, centered head-and-shoulders framing',
  },
  '3d_pixar': {
    label: 'Personagem 3D Estilo Pixar / Disney',
    promptEn:
      'High-end 3D animated movie character portrait in Pixar and Disney animation style, Octane render, soft subsurface scattering, expressive eyes, vibrant studio lighting, ultra-detailed 3D model',
  },
  anime_modern: {
    label: 'Anime Studio / Ilustração Moderna',
    promptEn:
      'Masterpiece modern anime character portrait illustration, Ufotable and Makoto Shinkai lighting style, crisp cel shading, expressive detailed eyes, vibrant colors, centered avatar composition',
  },
  cyberpunk_neon: {
    label: 'Cyberpunk Futurista Neon',
    promptEn:
      'Futuristic cyberpunk character portrait, glowing cyan and magenta neon rim lights, sleek high-tech aesthetic, ultra-detailed digital art, sharp focus on face',
  },
  executive_clean: {
    label: 'Retrato Executivo & Corporativo VIP',
    promptEn:
      'Premium executive corporate portrait photography, tailored modern attire, warm confident expression, clean luxury studio background, soft key lighting, 8k resolution',
  },
  comic_pop: {
    label: 'HQ / Concept Art Vibrante',
    promptEn:
      'Vibrant modern comic book and digital concept art portrait, bold clean linework, dynamic shading, expressive charismatic face, rich color palette',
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
      stickerPack: Array.isArray(custom.stickerPack) ? custom.stickerPack : [],
      humorLevel: Number.isFinite(Number(custom.humorLevel)) ? Number(custom.humorLevel) : 40,
      empathyLevel: Number.isFinite(Number(custom.empathyLevel)) ? Number(custom.empathyLevel) : 75,
    };
  } catch {
    return { ...DEFAULT_AI_CUSTOMIZATION };
  }
}

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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

async function buildStylizedPortraitPng(aiName: string, appearanceDescription: string): Promise<Buffer> {
  const palette = pickPaletteFromDescription(appearanceDescription);
  const hasGlasses = /oculos|óculos|glasses/i.test(appearanceDescription);
  const initial = escapeXml((aiName || 'IA').trim().slice(0, 2).toUpperCase());

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${palette.bg1}"/>
        <stop offset="100%" stop-color="${palette.bg2}"/>
      </linearGradient>
      <radialGradient id="glow" cx="50%" cy="45%" r="50%">
        <stop offset="0%" stop-color="${palette.accent}" stop-opacity="0.35"/>
        <stop offset="100%" stop-color="${palette.bg2}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="512" height="512" rx="72" fill="url(#bg)"/>
    <circle cx="256" cy="235" r="210" fill="url(#glow)"/>
    <circle cx="256" cy="240" r="168" fill="${palette.accent}" fill-opacity="0.14" stroke="${palette.accent}" stroke-width="6"/>
    <path d="M135 205 C140 105, 372 105, 377 205 C365 145, 147 145, 135 205 Z" fill="${palette.hair}"/>
    <circle cx="256" cy="245" r="102" fill="#f5d0b5"/>
    <circle cx="216" cy="238" r="12" fill="#0f172a"/>
    <circle cx="296" cy="238" r="12" fill="#0f172a"/>
    <circle cx="220" cy="234" r="4" fill="#ffffff"/>
    <circle cx="300" cy="234" r="4" fill="#ffffff"/>
    ${
      hasGlasses
        ? `<rect x="186" y="216" width="60" height="44" rx="12" fill="none" stroke="#0f172a" stroke-width="6"/>
           <rect x="266" y="216" width="60" height="44" rx="12" fill="none" stroke="#0f172a" stroke-width="6"/>
           <line x1="246" y1="236" x2="266" y2="236" stroke="#0f172a" stroke-width="6"/>`
        : ''
    }
    <path d="M218 292 Q256 322 294 292" fill="none" stroke="#9a3412" stroke-width="8" stroke-linecap="round"/>
    <path d="M140 462 C155 375, 357 375, 372 462 Z" fill="${palette.accent}"/>
    <rect x="156" y="420" width="200" height="46" rx="23" fill="#0f172a" fill-opacity="0.86" stroke="${palette.accent}" stroke-width="2"/>
    <text x="256" y="451" text-anchor="middle" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#ffffff">${escapeXml(
      aiName.slice(0, 14) || initial
    )}</text>
  </svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function resolveTenantOpenAiKey(tenantId: string): Promise<string | null> {
  try {
    const enc = await aiRepository.findLatestEncryptedKeyByProvider(tenantId, 'openai');
    if (enc) {
      return cryptoService.decrypt(enc);
    }
  } catch {}
  return process.env.OPENAI_API_KEY?.trim() || null;
}

async function tryGenerateWithGoogleGeminiImage(
  apiKey: string,
  prompt: string,
  referenceImageB64?: string
): Promise<{ png: Buffer; modelUsed: string } | null> {
  const candidateModels = [
    'gemini-3-pro-image-preview',
    'gemini-3.8-flash-image',
    'gemini-2.5-flash-image',
    'gemini-2.0-flash-preview-image-generation',
  ];

  for (const model of candidateModels) {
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
        { timeoutMs: 22000, retries: 0 }
      );

      if (!res.ok) continue;
      const data: any = await res.json();
      const respParts: any[] = data?.candidates?.[0]?.content?.parts || [];
      const imgPart = respParts.find((p: any) => p?.inlineData?.data);
      if (imgPart?.inlineData?.data) {
        const png = await sharp(Buffer.from(imgPart.inlineData.data, 'base64'))
          .resize(512, 512, { fit: 'cover' })
          .png()
          .toBuffer();
        return { png, modelUsed: model };
      }
    } catch {
      // Tenta próximo modelo Gemini Image
    }
  }
  return null;
}

async function tryGenerateWithGoogleImagen(
  apiKey: string,
  prompt: string
): Promise<{ png: Buffer; modelUsed: string } | null> {
  const models = ['imagen-4.0-generate-001', 'imagen-3.0-generate-002', 'imagen-3.0-generate-001'];
  for (const model of models) {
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
        { timeoutMs: 22000, retries: 0 }
      );
      if (!res.ok) continue;
      const data: any = await res.json();
      const b64 =
        data?.predictions?.[0]?.bytesBase64Encoded ||
        data?.predictions?.[0]?.image?.bytesBase64Encoded;
      if (b64) {
        const png = await sharp(Buffer.from(b64, 'base64'))
          .resize(512, 512, { fit: 'cover' })
          .png()
          .toBuffer();
        return { png, modelUsed: model };
      }
    } catch {
      // Tenta próximo modelo Imagen
    }
  }
  return null;
}

async function tryGenerateWithOpenAiDalle(
  openAiKey: string,
  prompt: string
): Promise<{ png: Buffer; modelUsed: string } | null> {
  const models: Array<{ model: string; body: Record<string, any> }> = [
    {
      model: 'gpt-image-1',
      body: { model: 'gpt-image-1', prompt, n: 1, size: '1024x1024' },
    },
    {
      model: 'dall-e-3',
      body: { model: 'dall-e-3', prompt, n: 1, size: '1024x1024', response_format: 'b64_json' },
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
        { timeoutMs: 28000, retries: 0 }
      );
      if (!res.ok) continue;
      const data: any = await res.json();
      const b64 = data?.data?.[0]?.b64_json;
      if (b64) {
        const png = await sharp(Buffer.from(b64, 'base64'))
          .resize(512, 512, { fit: 'cover' })
          .png()
          .toBuffer();
        return { png, modelUsed: item.model };
      }
    } catch {}
  }
  return null;
}

async function tryGenerateWithFluxAi(
  prompt: string,
  visualStyle: AiVisualStyle = 'realistic_photo'
): Promise<{ png: Buffer; modelUsed: string } | null> {
  try {
    const fluxModel =
      visualStyle === 'anime_modern'
        ? 'flux-anime'
        : visualStyle === '3d_pixar'
          ? 'flux-3d'
          : visualStyle === 'realistic_photo' || visualStyle === 'executive_clean'
            ? 'flux-realism'
            : 'flux';
    const seed = Math.floor(10000 + Math.random() * 89999);
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(
      prompt
    )}?width=512&height=512&model=${fluxModel}&nologo=true&seed=${seed}`;

    const res = await resilientFetch(
      'pollinations-image',
      url,
      {
        method: 'GET',
        headers: { Accept: 'image/*' },
      },
      { timeoutMs: 18000, retries: 1 }
    );
    if (!res.ok) return null;
    const contentType = String(res.headers.get('content-type') || '');
    if (!contentType.startsWith('image/')) return null;
    const arrBuf = await res.arrayBuffer();
    if (!arrBuf || arrBuf.byteLength < 1500) return null;
    const png = await sharp(Buffer.from(arrBuf))
      .resize(512, 512, { fit: 'cover' })
      .png()
      .toBuffer();
    return { png, modelUsed: fluxModel };
  } catch {
    return null;
  }
}

export async function generateAiAvatarImage(
  tenantId: string,
  aiName: string,
  appearanceDescription: string,
  options?: {
    imageEngine?: AiImageEngine;
    visualStyle?: AiVisualStyle;
  }
): Promise<{
  dataUrl: string;
  source: 'gemini_imagen' | 'google_gemini_image' | 'openai_dalle3' | 'flux_pro' | 'stylized_svg';
  modelUsed: string;
  styleUsed: AiVisualStyle;
}> {
  const engine: AiImageEngine = options?.imageEngine || 'auto_best';
  const style: AiVisualStyle = options?.visualStyle || 'realistic_photo';
  const styleSpec = VISUAL_STYLE_PROMPTS[style] || VISUAL_STYLE_PROMPTS.realistic_photo;

  const keyInfo = await tenantService.resolveGeminiKey(tenantId).catch(() => ({ apiKey: '' }));
  const prompt = `Character avatar portrait of an AI assistant named "${aiName}". Physical appearance & details: ${
    appearanceDescription || 'modern friendly charismatic assistant'
  }. Visual style: ${styleSpec.promptEn}. Centered face, high contrast, vibrant clean background, square 1:1 profile picture, no text watermark.`;

  // 1. Google Gemini Native Image Generation (Gemini 2.5 Flash Image / Gemini 2.0 Flash Image)
  if ((engine === 'auto_best' || engine === 'google_gemini_image') && keyInfo.apiKey) {
    const geminiImg = await tryGenerateWithGoogleGeminiImage(keyInfo.apiKey, prompt);
    if (geminiImg) {
      return {
        dataUrl: `data:image/png;base64,${geminiImg.png.toString('base64')}`,
        source: 'google_gemini_image',
        modelUsed: geminiImg.modelUsed,
        styleUsed: style,
      };
    }
  }

  // 2. Google Imagen 4 / Imagen 3
  if (
    (engine === 'auto_best' ||
      engine === 'google_imagen_4' ||
      engine === 'google_imagen_3' ||
      engine === 'google_gemini_image') &&
    keyInfo.apiKey
  ) {
    const imagenRes = await tryGenerateWithGoogleImagen(keyInfo.apiKey, prompt);
    if (imagenRes) {
      return {
        dataUrl: `data:image/png;base64,${imagenRes.png.toString('base64')}`,
        source: 'gemini_imagen',
        modelUsed: imagenRes.modelUsed,
        styleUsed: style,
      };
    }
  }

  // 3. OpenAI GPT-Image-1 / DALL-E 3
  if (engine === 'auto_best' || engine === 'openai_gpt_image' || engine === 'openai_dalle3') {
    const openAiKey = await resolveTenantOpenAiKey(tenantId);
    if (openAiKey) {
      const dalleRes = await tryGenerateWithOpenAiDalle(openAiKey, prompt);
      if (dalleRes) {
        return {
          dataUrl: `data:image/png;base64,${dalleRes.png.toString('base64')}`,
          source: 'openai_dalle3',
          modelUsed: dalleRes.modelUsed,
          styleUsed: style,
        };
      }
    }
  }

  // 4. Motor Flux Pro Realism / 3D / Anime (100% gratuito sem exigir chave extra)
  if (engine === 'auto_best' || engine === 'flux_pro') {
    const fluxRes = await tryGenerateWithFluxAi(prompt, style);
    if (fluxRes) {
      return {
        dataUrl: `data:image/png;base64,${fluxRes.png.toString('base64')}`,
        source: 'flux_pro',
        modelUsed: fluxRes.modelUsed,
        styleUsed: style,
      };
    }
  }

  // 5. Fallback local determinístico em alta definição (Sharp SVG)
  const fallbackPng = await buildStylizedPortraitPng(aiName, appearanceDescription);
  return {
    dataUrl: `data:image/png;base64,${fallbackPng.toString('base64')}`,
    source: 'stylized_svg',
    modelUsed: 'sharp-vector-studio',
    styleUsed: style,
  };
}

/**
 * Analisa a foto de perfil da IA (gerada ou anexada pelo usuário) usando Google Gemini Vision
 * + extração real de cores dominantes via Sharp para criar figurinhas personalizadas fieis à imagem padrão.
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
    const keyInfo = await tenantService.resolveGeminiKey(tenantId).catch(() => ({ apiKey: '' }));
    if (keyInfo.apiKey) {
      try {
        const visionPrompt = [
          `Analise esta imagem de perfil da assistente virtual "${aiName}".`,
          appearanceDescription ? `Contexto adicional informado pelo usuário: ${appearanceDescription}` : '',
          `Descreva as características visuais exatas da personagem/pessoa na foto (cabelo, rosto, expressão, roupas, acessórios, iluminação e estilo visual) e sugira legendas curtas (máx 13 caracteres em maiúsculas) para 8 figurinhas de WhatsApp baseadas nela.`,
          `Retorne APENAS um JSON válido com o formato:`,
          JSON.stringify({
            characterSummaryPt: 'Resumo em português das características visuais identificadas na foto de perfil',
            characterPromptEn: 'Detailed English description of the exact character in the photo for consistent sticker generation',
            detectedStyle: 'Estilo visual detectado (ex: Realista, 3D Pixar, Anime, Ilustração)',
            dominantHex: '#10b981',
            customTags: {
              feliz: 'HAHAHA!',
              zueira: 'BOA KKKK',
              pensativa: 'ANALISANDO...',
              surpresa: 'MENTIRA?!',
              brava: 'OLHA A REGRA!',
              amor: 'TMJ SEMPRE',
              top: 'MANDOU BEM!',
              triste: 'AÍ É OSSO...',
            },
          }),
        ]
          .filter(Boolean)
          .join('\n');

        const visionModels = ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3-flash-preview'];
        let res: Response | null = null;
        for (const vm of visionModels) {
          const attempt = await resilientFetch(
            'gemini-vision-stickers',
            `https://generativelanguage.googleapis.com/v1beta/models/${vm}:generateContent?key=${encodeURIComponent(
              keyInfo.apiKey
            )}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [
                  {
                    role: 'user',
                    parts: [
                      { inlineData: { mimeType: 'image/png', data: imageB64 } },
                      { text: visionPrompt },
                    ],
                  },
                ],
                generationConfig: {
                  temperature: 0.35,
                  responseMimeType: 'application/json',
                },
              }),
            },
            { timeoutMs: 15000, retries: 0 }
          ).catch(() => null);
          if (attempt?.ok) {
            res = attempt;
            break;
          }
        }

        if (res && res.ok) {
          const data: any = await res.json();
          const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const parsed = JSON.parse(rawJson.replace(/^```json\s*/i, '').replace(/```$/i, '').trim());
          if (parsed && typeof parsed === 'object') {
            return {
              characterSummaryPt:
                String(parsed.characterSummaryPt || '').trim() ||
                `Imagem de perfil de ${aiName} analisada com sucesso (${appearanceDescription || 'visual personalizado'}).`,
              characterPromptEn:
                String(parsed.characterPromptEn || '').trim() ||
                `Character portrait of ${aiName}, ${appearanceDescription || 'modern digital assistant'}`,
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
        }
      } catch {
        // Continua com a análise local de pixels + descrição
      }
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
    characterPromptEn: `Character portrait of ${aiName}, ${appearanceDescription || 'charismatic digital assistant'}`,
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
    emotionPromptEn: 'laughing happily with a big joyful smile, bright warm lighting, cheerful reaction',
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
    emotionPromptEn: 'wide-eyed amazed and shocked reaction, hands near cheeks, dramatic purple neon glow',
    modulate: { brightness: 1.08, saturation: 1.18 },
  },
  {
    expression: 'brava',
    label: 'Brava / Olha a Regra',
    defaultTag: 'SEM BAGUNÇA!',
    color: '#ef4444',
    accentBg: '#7f1d1d',
    badgeText: '😤',
    emotionPromptEn: 'serious firm moderator expression, crossed arms or stern look, dramatic red rim light',
    modulate: { brightness: 0.97, saturation: 1.22 },
  },
  {
    expression: 'amor',
    label: 'Amor / Carinho',
    defaultTag: 'AMEI DEMAIS',
    color: '#ec4899',
    accentBg: '#831843',
    badgeText: '😍',
    emotionPromptEn: 'warm affectionate smile making a heart gesture, soft pink glowing aura, lovely expression',
    modulate: { brightness: 1.06, saturation: 1.16 },
  },
  {
    expression: 'top',
    label: 'Joinha / Aprovado',
    defaultTag: 'APROVADO!',
    color: '#22c55e',
    accentBg: '#14532d',
    badgeText: '🔥',
    emotionPromptEn: 'confident thumbs up gesture, cool sunglasses or proud smile, emerald victory lighting',
    modulate: { brightness: 1.05, saturation: 1.12 },
  },
  {
    expression: 'triste',
    label: 'Triste / Dramática',
    defaultTag: 'POXA VIDA...',
    color: '#64748b',
    accentBg: '#1e293b',
    badgeText: '🥺',
    emotionPromptEn: 'pouty dramatic sad expression, puppy eyes, cool blue moody lighting',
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
  modulate?: { brightness: number; saturation: number };
}): Promise<Buffer> {
  const { portraitPng, aiName, tagText, badgeText, borderColor, accentBg, modulate } = params;

  let processedPortrait = sharp(portraitPng).resize(416, 416, { fit: 'cover' });
  if (modulate) {
    processedPortrait = processedPortrait.modulate(modulate);
  }
  const squarePng = await processedPortrait.png().toBuffer();

  // Máscara squircle moderna que preserva 100% o rosto da imagem padrão sem cobrir olhos/boca
  const maskSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="416" height="416">
      <rect x="8" y="8" width="400" height="400" rx="116" fill="#ffffff"/>
    </svg>`
  );
  const maskedPortrait = await sharp(squarePng)
    .composite([{ input: maskSvg, blend: 'dest-in' }])
    .png()
    .toBuffer();

  const cleanTag = escapeXml(String(tagText || 'TOP!').toUpperCase().slice(0, 16));
  const cleanName = escapeXml(String(aiName || 'IA').toUpperCase().slice(0, 18));
  const fontSize = cleanTag.length > 12 ? 25 : cleanTag.length > 9 ? 29 : 33;

  // Moldura Die-Cut de figurinha oficial do WhatsApp + selo lateral (sem cobrir o rosto!) + faixa de legenda
  const frameSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs>
      <linearGradient id="ribbon" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${borderColor}"/>
        <stop offset="100%" stop-color="${accentBg}"/>
      </linearGradient>
    </defs>
    <!-- Contorno branco Die-Cut de figurinha + borda neon da expressão -->
    <rect x="48" y="24" width="416" height="416" rx="122" fill="none" stroke="#ffffff" stroke-width="18"/>
    <rect x="48" y="24" width="416" height="416" rx="122" fill="none" stroke="${borderColor}" stroke-width="8"/>

    <!-- Badge superior direito fora da área central do rosto -->
    <circle cx="430" cy="68" r="40" fill="${accentBg}" stroke="#ffffff" stroke-width="7"/>
    <circle cx="430" cy="68" r="35" fill="none" stroke="${borderColor}" stroke-width="3"/>
    <text x="430" y="82" text-anchor="middle" font-family="Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, Arial, sans-serif" font-size="38">${escapeXml(
      badgeText
    )}</text>

    <!-- Tag superior discreta com nome da IA -->
    <rect x="176" y="10" width="160" height="30" rx="15" fill="#0f172a" stroke="${borderColor}" stroke-width="3"/>
    <text x="256" y="30" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" font-weight="900" letter-spacing="1.5" fill="#ffffff">${cleanName}</text>

    <!-- Faixa inferior da figurinha com a reação personalizada -->
    <rect x="56" y="408" width="400" height="78" rx="39" fill="url(#ribbon)" stroke="#ffffff" stroke-width="9"/>
    <text x="256" y="458" text-anchor="middle" font-family="Arial Black, Impact, Arial, sans-serif" font-size="${fontSize}" font-weight="900" fill="#ffffff">${cleanTag}</text>
  </svg>`;

  return sharp({
    create: { width: 512, height: 512, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([
      { input: maskedPortrait, top: 24, left: 48 },
      { input: Buffer.from(frameSvg), top: 0, left: 0 },
    ])
    .webp({ quality: 86 })
    .toBuffer();
}

export async function generateExpressionStickerPack(
  avatarDataUrl: string | undefined,
  aiName: string,
  appearanceDescription?: string,
  options?: {
    tenantId?: string;
    stickerMode?: AiStickerGenerationMode;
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
      .resize(420, 420, { fit: 'cover' })
      .png()
      .toBuffer();
  } else {
    const portrait = await buildStylizedPortraitPng(aiName, appearanceDescription || '');
    basePng = await sharp(portrait).resize(420, 420).png().toBuffer();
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

    // Quando o modo de variação de pose por IA está ativo e há chave Gemini, gera a expressão baseada na foto padrão
    if (geminiKey && options?.stickerMode === 'ai_character_variations') {
      const varPrompt = `Create a square portrait of this EXACT same character (${visualAnalysis.characterPromptEn}) reacting with the emotion: ${preset.emotionPromptEn}. Keep the exact same face features, hair, outfit and art style as the reference image.`;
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
      modulate: preset.modulate,
    });

    items.push({
      id: uuidv4(),
      expression: preset.expression,
      label: preset.label,
      tag: customTag,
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
}): Promise<AiStickerItem> {
  const preset =
    STICKER_PRESETS.find((p) => p.expression === params.expression) || STICKER_PRESETS[0];

  let basePng: Buffer;
  let referenceB64 = '';
  if (params.avatarDataUrl && params.avatarDataUrl.startsWith('data:image/')) {
    referenceB64 = params.avatarDataUrl.split(',')[1] || '';
    basePng = await sharp(Buffer.from(referenceB64, 'base64'))
      .resize(420, 420, { fit: 'cover' })
      .png()
      .toBuffer();
  } else {
    const portrait = await buildStylizedPortraitPng(params.aiName, params.appearanceDescription || '');
    basePng = await sharp(portrait).resize(420, 420).png().toBuffer();
    referenceB64 = basePng.toString('base64');
  }

  if (params.tenantId && params.stickerMode === 'ai_character_variations') {
    const k = await tenantService.resolveGeminiKey(params.tenantId).catch(() => ({ apiKey: '' }));
    if (k.apiKey) {
      const varied = await tryGenerateWithGoogleGeminiImage(
        k.apiKey,
        `Create a square portrait of this EXACT same character reacting with: ${preset.emotionPromptEn}, caption vibe "${params.customTag}". Keep the exact same face, hair and style as the reference image.`,
        referenceB64
      );
      if (varied?.png) {
        basePng = varied.png;
      }
    }
  }

  const tagText = String(params.customTag || preset.defaultTag).trim().toUpperCase().slice(0, 16);
  const webp = await renderStickerWebpFromPortrait({
    portraitPng: basePng,
    aiName: params.aiName,
    tagText,
    badgeText: preset.badgeText,
    borderColor: preset.color,
    accentBg: preset.accentBg,
    modulate: preset.modulate,
  });

  return {
    id: uuidv4(),
    expression: preset.expression,
    label: `${preset.label} (${tagText})`,
    tag: tagText,
    dataUrl: `data:image/webp;base64,${webp.toString('base64')}`,
  };
}

/**
 * Renderiza uma figurinha WebP 512x512 usando um dos 8 modelos selecionáveis do Estúdio v2.
 * Estilos locais são 100% 0-tokens; estilos generativos (chibi_3d, anime_pop, cartoon_pop)
 * usam Gemini Image / Flux com fallback seguro local caso não haja chave ou permissão.
 */
export async function renderStyledStickerWebp(params: {
  inputBuffer?: Buffer | null;
  style: StickerModelStyle;
  captionText?: string;
  tenantId?: string;
  allowAiGeneration?: boolean;
}): Promise<{ webp: Buffer; styleUsed: StickerModelStyle; usedAi: boolean }> {
  const spec = STICKER_MODEL_CATALOG.find((s) => s.id === params.style) || STICKER_MODEL_CATALOG[0];
  const caption = String(params.captionText || '').trim();

  // Estilo tipográfico Brat / Viral (funciona só com texto ou texto sobre foto)
  if (spec.id === 'brat_aesthetic') {
    const phrase = escapeXml((caption || 'NEXUSWA').toLowerCase().slice(0, 60));
    const words = phrase.split(/\s+/);
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      if ((cur + ' ' + w).trim().length <= 14) cur = (cur + ' ' + w).trim();
      else {
        if (cur) lines.push(cur);
        cur = w;
      }
    }
    if (cur) lines.push(cur);
    const clipped = lines.slice(0, 4);
    const fontSize = clipped.length <= 2 ? 64 : 48;
    const startY = 256 - ((clipped.length - 1) * (fontSize + 10)) / 2 + fontSize * 0.35;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
      <rect x="20" y="20" width="472" height="472" rx="64" fill="#8ace00" stroke="#ffffff" stroke-width="14"/>
      ${clipped
        .map(
          (line, idx) =>
            `<text x="256" y="${Math.round(startY + idx * (fontSize + 10))}" text-anchor="middle" font-family="Arial Narrow, Helvetica, Arial, sans-serif" font-size="${fontSize}" font-weight="700" fill="#09090b">${line}</text>`
        )
        .join('')}
    </svg>`;
    const webp = await sharp(Buffer.from(svg)).webp({ quality: 88 }).toBuffer();
    return { webp, styleUsed: 'brat_aesthetic', usedAi: false };
  }

  let workingPng: Buffer | null = null;
  let usedAi = false;

  if (spec.category === 'ai_generative' && params.allowAiGeneration !== false) {
    const referenceB64 = params.inputBuffer
      ? (await sharp(params.inputBuffer).rotate().resize(512, 512, { fit: 'cover' }).png().toBuffer()).toString('base64')
      : undefined;
    const aiPrompt = `${spec.promptHintEn || 'Vibrant WhatsApp sticker artwork'}. Subject: ${
      caption || (referenceB64 ? 'transform the person/subject in the reference image preserving likeness' : 'friendly charismatic mascot character')
    }. Square 1:1 sticker composition, no watermark.`;

    if (params.tenantId) {
      const keyInfo = await tenantService.resolveGeminiKey(params.tenantId).catch(() => ({ apiKey: '' }));
      if (keyInfo.apiKey) {
        const gen = await tryGenerateWithGoogleGeminiImage(keyInfo.apiKey, aiPrompt, referenceB64);
        if (gen?.png) {
          workingPng = gen.png;
          usedAi = true;
        }
      }
    }
    if (!workingPng && !referenceB64) {
      const fluxStyle: AiVisualStyle =
        spec.id === 'anime_pop' ? 'anime_modern' : spec.id === 'chibi_3d' ? '3d_pixar' : 'comic_pop';
      const flux = await tryGenerateWithFluxAi(aiPrompt, fluxStyle);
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
        .resize(440, 440, { fit: 'cover' })
        .png()
        .toBuffer();
    } else {
      workingPng = await buildStylizedPortraitPng(caption.slice(0, 12) || 'NEXUS', caption || spec.label);
    }
  }

  // Recorte circular minimalista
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

  // Meme Clássico Impact (topo / base)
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
          ? `<text x="256" y="76" text-anchor="middle" font-family="Impact, Arial Black, sans-serif" font-size="42" font-weight="900" fill="#ffffff" stroke="#000000" stroke-width="8" paint-order="stroke">${topLine}</text>`
          : ''
      }
      <text x="256" y="468" text-anchor="middle" font-family="Impact, Arial Black, sans-serif" font-size="44" font-weight="900" fill="#ffffff" stroke="#000000" stroke-width="9" paint-order="stroke">${botLine}</text>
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

  // Die-Cut Clean / Neon Cyber / IA estilizados com contorno branco + moldura
  const borderCol = spec.id === 'neon_cyber' ? '#a855f7' : spec.accentColor;
  const squircleMask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="436" height="436"><rect x="0" y="0" width="436" height="436" rx="92" fill="#ffffff"/></svg>`
  );
  const masked = await sharp(workingPng)
    .resize(436, 436, { fit: 'cover' })
    .composite([{ input: squircleMask, blend: 'dest-in' }])
    .png()
    .toBuffer();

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
  const styleSpec = VISUAL_STYLE_PROMPTS[style] || VISUAL_STYLE_PROMPTS.executive_clean;
  const theme = params.customPrompt?.trim() || params.groupDescription?.slice(0, 180) || params.groupName;
  const prompt = `Modern iconic square emblem/cover artwork for a WhatsApp community group named "${params.groupName}". Theme: ${theme}. Style: ${styleSpec.promptEn}. Centered crisp focal emblem, rich contrast, clean studio composition, readable at small circular avatar size, no small unreadable text.`;

  return await generateAiAvatarImage(params.tenantId, params.groupName, prompt, {
    imageEngine: params.imageEngine || 'auto_best',
    visualStyle: style,
  });
}
