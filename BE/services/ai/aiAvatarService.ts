import { v4 as uuidv4 } from 'uuid';
import sharp from 'sharp';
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

export interface AiStickerItem {
  id: string;
  expression: StickerExpression;
  label: string;
  dataUrl: string;
}

export interface AiCustomization {
  avatarDataUrl?: string;
  appearanceDescription?: string;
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

function pickPaletteFromDescription(desc: string): { bg1: string; bg2: string; accent: string; hair: string } {
  const lower = desc.toLowerCase();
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
    </defs>
    <rect width="512" height="512" rx="72" fill="url(#bg)"/>
    <circle cx="256" cy="240" r="168" fill="${palette.accent}" fill-opacity="0.16" stroke="${palette.accent}" stroke-width="6"/>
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
    <rect x="156" y="420" width="200" height="46" rx="23" fill="#0f172a" fill-opacity="0.82"/>
    <text x="256" y="451" text-anchor="middle" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#ffffff">${escapeXml(
      aiName.slice(0, 14) || initial
    )}</text>
  </svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}

export async function generateAiAvatarImage(
  tenantId: string,
  aiName: string,
  appearanceDescription: string
): Promise<{ dataUrl: string; source: 'gemini_imagen' | 'stylized_svg' }> {
  const keyInfo = await tenantService.resolveGeminiKey(tenantId).catch(() => ({ apiKey: '' }));
  const prompt = `Portrait avatar of an AI assistant named ${aiName}. Appearance: ${
    appearanceDescription || 'modern friendly futuristic digital assistant'
  }. Clean high quality digital illustration, centered face, vibrant lighting, square avatar.`;

  if (keyInfo.apiKey) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(
          keyInfo.apiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            instances: [{ prompt }],
            parameters: { sampleCount: 1, aspectRatio: '1:1' },
          }),
        }
      );
      if (res.ok) {
        const data: any = await res.json();
        const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
        if (b64) {
          const png = await sharp(Buffer.from(b64, 'base64')).resize(512, 512).png().toBuffer();
          return { dataUrl: `data:image/png;base64,${png.toString('base64')}`, source: 'gemini_imagen' };
        }
      }
    } catch {
      // Fallback para avatar estilizado via sharp
    }
  }

  const fallbackPng = await buildStylizedPortraitPng(aiName, appearanceDescription);
  return { dataUrl: `data:image/png;base64,${fallbackPng.toString('base64')}`, source: 'stylized_svg' };
}

const STICKER_PRESETS: Array<{
  expression: StickerExpression;
  label: string;
  tag: string;
  color: string;
  eyesSvg: string;
  mouthSvg: string;
}> = [
  {
    expression: 'feliz',
    label: 'Feliz / Rindo',
    tag: 'HAHA!',
    color: '#10b981',
    eyesSvg: '<path d="M180 215 Q205 190 230 215" fill="none" stroke="#0f172a" stroke-width="10" stroke-linecap="round"/><path d="M282 215 Q307 190 332 215" fill="none" stroke="#0f172a" stroke-width="10" stroke-linecap="round"/>',
    mouthSvg: '<path d="M200 280 Q256 350 312 280 Z" fill="#ef4444" stroke="#0f172a" stroke-width="8"/>',
  },
  {
    expression: 'zueira',
    label: 'Piscando / Zueira',
    tag: 'KKKK',
    color: '#f59e0b',
    eyesSvg: '<circle cx="205" cy="212" r="14" fill="#0f172a"/><path d="M280 215 L332 205 M280 215 L332 225" stroke="#0f172a" stroke-width="10" stroke-linecap="round"/>',
    mouthSvg: '<path d="M205 288 Q256 325 310 278" fill="none" stroke="#0f172a" stroke-width="10" stroke-linecap="round"/><path d="M272 298 Q295 335 308 292 Z" fill="#fb7185" stroke="#0f172a" stroke-width="6"/>',
  },
  {
    expression: 'pensativa',
    label: 'Pensativa',
    tag: 'HMM...',
    color: '#38bdf8',
    eyesSvg: '<line x1="185" y1="195" x2="225" y2="195" stroke="#0f172a" stroke-width="8"/><circle cx="205" cy="216" r="11" fill="#0f172a"/><circle cx="307" cy="212" r="13" fill="#0f172a"/>',
    mouthSvg: '<line x1="220" y1="295" x2="292" y2="290" stroke="#0f172a" stroke-width="9" stroke-linecap="round"/>',
  },
  {
    expression: 'surpresa',
    label: 'Surpresa / Choque',
    tag: 'O QUE?!',
    color: '#a855f7',
    eyesSvg: '<circle cx="205" cy="210" r="20" fill="#ffffff" stroke="#0f172a" stroke-width="7"/><circle cx="205" cy="210" r="8" fill="#0f172a"/><circle cx="307" cy="210" r="20" fill="#ffffff" stroke="#0f172a" stroke-width="7"/><circle cx="307" cy="210" r="8" fill="#0f172a"/>',
    mouthSvg: '<ellipse cx="256" cy="300" rx="22" ry="28" fill="#7f1d1d" stroke="#0f172a" stroke-width="8"/>',
  },
  {
    expression: 'brava',
    label: 'Brava / Séria',
    tag: 'AFF!',
    color: '#ef4444',
    eyesSvg: '<line x1="180" y1="190" x2="230" y2="210" stroke="#0f172a" stroke-width="10" stroke-linecap="round"/><line x1="332" y1="190" x2="282" y2="210" stroke="#0f172a" stroke-width="10" stroke-linecap="round"/><circle cx="205" cy="220" r="10" fill="#0f172a"/><circle cx="307" cy="220" r="10" fill="#0f172a"/>',
    mouthSvg: '<path d="M210 305 Q256 275 302 305" fill="none" stroke="#0f172a" stroke-width="10" stroke-linecap="round"/>',
  },
  {
    expression: 'amor',
    label: 'Amor / Carinho',
    tag: 'AMEI!',
    color: '#ec4899',
    eyesSvg: '<text x="205" y="228" text-anchor="middle" font-size="44" fill="#e11d48">♥</text><text x="307" y="228" text-anchor="middle" font-size="44" fill="#e11d48">♥</text>',
    mouthSvg: '<path d="M210 286 Q256 328 302 286" fill="none" stroke="#0f172a" stroke-width="10" stroke-linecap="round"/>',
  },
  {
    expression: 'top',
    label: 'Joinha / Top',
    tag: 'TOP!',
    color: '#22c55e',
    eyesSvg: '<rect x="172" y="192" width="70" height="36" rx="10" fill="#0f172a"/><rect x="270" y="192" width="70" height="36" rx="10" fill="#0f172a"/><line x1="242" y1="208" x2="270" y2="208" stroke="#0f172a" stroke-width="8"/>',
    mouthSvg: '<path d="M214 285 Q256 318 304 280" fill="none" stroke="#0f172a" stroke-width="10" stroke-linecap="round"/>',
  },
  {
    expression: 'triste',
    label: 'Triste / Dramática',
    tag: 'POXA...',
    color: '#64748b',
    eyesSvg: '<circle cx="205" cy="215" r="12" fill="#0f172a"/><circle cx="307" cy="215" r="12" fill="#0f172a"/><path d="M198 232 Q192 260 202 268 Q212 260 206 232 Z" fill="#38bdf8"/>',
    mouthSvg: '<path d="M214 310 Q256 280 298 310" fill="none" stroke="#0f172a" stroke-width="9" stroke-linecap="round"/>',
  },
];

export async function generateExpressionStickerPack(
  avatarDataUrl: string | undefined,
  aiName: string,
  appearanceDescription?: string
): Promise<AiStickerItem[]> {
  let basePng: Buffer;
  if (avatarDataUrl && avatarDataUrl.startsWith('data:image/')) {
    const b64 = avatarDataUrl.split(',')[1] || '';
    basePng = await sharp(Buffer.from(b64, 'base64')).resize(420, 420, { fit: 'cover' }).png().toBuffer();
  } else {
    const portrait = await buildStylizedPortraitPng(aiName, appearanceDescription || '');
    basePng = await sharp(portrait).resize(420, 420).png().toBuffer();
  }

  const circleMask = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420"><circle cx="210" cy="210" r="200" fill="white"/></svg>'
  );
  const circularAvatar = await sharp(basePng)
    .composite([{ input: circleMask, blend: 'dest-in' }])
    .png()
    .toBuffer();

  const items: AiStickerItem[] = [];
  for (const preset of STICKER_PRESETS) {
    const overlaySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
      <circle cx="256" cy="245" r="208" fill="none" stroke="#ffffff" stroke-width="14"/>
      <circle cx="256" cy="245" r="200" fill="none" stroke="${preset.color}" stroke-width="8"/>
      <g opacity="0.92">
        ${preset.eyesSvg}
        ${preset.mouthSvg}
      </g>
      <rect x="116" y="406" width="280" height="68" rx="34" fill="${preset.color}" stroke="#ffffff" stroke-width="7"/>
      <text x="256" y="451" text-anchor="middle" font-family="Arial, sans-serif" font-size="32" font-weight="900" fill="#ffffff">${escapeXml(
        preset.tag
      )}</text>
    </svg>`;

    const webp = await sharp({
      create: { width: 512, height: 512, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite([
        { input: circularAvatar, top: 35, left: 46 },
        { input: Buffer.from(overlaySvg), top: 0, left: 0 },
      ])
      .webp({ quality: 82 })
      .toBuffer();

    items.push({
      id: uuidv4(),
      expression: preset.expression,
      label: preset.label,
      dataUrl: `data:image/webp;base64,${webp.toString('base64')}`,
    });
  }

  return items;
}
