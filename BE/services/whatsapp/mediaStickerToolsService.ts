import { downloadMediaMessage } from '@whiskeysockets/baileys';
import sharp from 'sharp';
import { escapeHtml } from '../security/urlSafety.js';

const THEMED_STICKER_PRESETS: Record<
  string,
  Array<{ emoji: string; top: string; bottom: string; bg: string; fg: string }>
> = {
  figanime: [
    { emoji: '⚡', top: 'NANI?!', bottom: 'PODER MÁXIMO', bg: '#1e1b4b', fg: '#facc15' },
    { emoji: '🔥', top: 'PROTAGONISTA', bottom: 'MODO SÉRIO ON', bg: '#450a0a', fg: '#fb923c' },
    { emoji: '✨', top: 'SUGOI!', bottom: 'APROVADO PELO SENPAI', bg: '#0f172a', fg: '#38bdf8' },
  ],
  figmeme: [
    { emoji: '🤡', top: 'CONFIA', bottom: 'VAI DAR CERTO SIM', bg: '#18181b', fg: '#4ade80' },
    { emoji: '👀', top: 'OBSERVANDO', bottom: 'ESSA TRETA NO GRUPO', bg: '#1e293b', fg: '#f43f5e' },
    { emoji: '💀', top: 'ABSOLUTE', bottom: 'CINEMA', bg: '#09090b', fg: '#fafafa' },
  ],
  figemoji: [
    { emoji: '😎', top: 'RESPEITA', bottom: 'O ADM CHEGOU', bg: '#064e3b', fg: '#34d399' },
    { emoji: '🥳', top: 'SEXTOU', bottom: 'NO GRUPO!', bg: '#3b0764', fg: '#e879f9' },
  ],
  figdesenho: [
    { emoji: '🎨', top: 'ARTE PURA', bottom: '10/10 NO CHAT', bg: '#0c4a6e', fg: '#7dd3fc' },
    { emoji: '🚀', top: 'AO INFINITO', bottom: 'E ALÉM!', bg: '#172554', fg: '#fde047' },
  ],
  figraiva: [
    { emoji: '🤬', top: 'SEM PACIÊNCIA', bottom: 'HOJE NÃO!', bg: '#7f1d1d', fg: '#fca5a5' },
    { emoji: '💢', top: 'BAN NELE', bottom: 'CADÊ O ADM?!', bg: '#450a0a', fg: '#ef4444' },
  ],
};

function wrapSvgLines(text: string, maxCharsPerLine = 16, maxLines = 5): string[] {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return ['NEXUSWA'];
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w.slice(0, maxCharsPerLine + 4);
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

class MediaStickerToolsService {
  /**
   * Extrai buffer de imagem da mensagem atual ou da mensagem respondida (quoted).
   */
  public async extractImageBufferFromMsg(msg: any): Promise<Buffer | null> {
    try {
      const directImg = msg?.message?.imageMessage;
      if (directImg) {
        const buf = await downloadMediaMessage(msg, 'buffer', {});
        return Buffer.isBuffer(buf) ? buf : Buffer.from(buf as any);
      }
      const ci =
        msg?.message?.extendedTextMessage?.contextInfo ||
        msg?.message?.imageMessage?.contextInfo ||
        msg?.message?.videoMessage?.contextInfo;
      const quoted = ci?.quotedMessage;
      if (quoted?.imageMessage) {
        const fakeMsg = {
          key: {
            remoteJid: msg.key?.remoteJid,
            id: ci.stanzaId,
            participant: ci.participant,
          },
          message: { imageMessage: quoted.imageMessage },
        };
        const buf = await downloadMediaMessage(fakeMsg as any, 'buffer', {});
        return Buffer.isBuffer(buf) ? buf : Buffer.from(buf as any);
      }
    } catch {
      return null;
    }
    return null;
  }

  /**
   * Converte um buffer de imagem em figurinha WebP 512x512 compatível com WhatsApp.
   */
  public async imageBufferToWebpSticker(inputBuffer: Buffer): Promise<Buffer> {
    return sharp(inputBuffer)
      .rotate()
      .resize(512, 512, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .webp({ quality: 86 })
      .toBuffer();
  }

  /**
   * Gera figurinha de texto (!ttp, !attp, !brat) em WebP 512x512 (0 tokens).
   */
  public async createTextStickerWebp(
    text: string,
    style: 'ttp' | 'attp' | 'brat' = 'ttp'
  ): Promise<Buffer> {
    const clean = String(text || 'NexusWA').trim().slice(0, 90);
    const lines = wrapSvgLines(clean, style === 'brat' ? 14 : 15, 5);
    const isBrat = style === 'brat';
    const isAttp = style === 'attp';

    const bgRect = isBrat
      ? `<rect width="512" height="512" rx="36" fill="#8ACE00"/>`
      : isAttp
      ? `<rect width="512" height="512" rx="48" fill="#0f172a" fill-opacity="0.92" stroke="#ec4899" stroke-width="10"/>`
      : `<rect width="512" height="512" rx="48" fill="#090d16" fill-opacity="0.82" stroke="#10b981" stroke-width="8"/>`;

    const fillColor = isBrat ? '#111111' : isAttp ? '#38bdf8' : '#ffffff';
    const fontSize = lines.length <= 2 ? 68 : lines.length === 3 ? 56 : 46;
    const lineHeight = Math.round(fontSize * 1.22);
    const startY = Math.round(256 - ((lines.length - 1) * lineHeight) / 2 + fontSize * 0.32);

    const tspans = lines
      .map(
        (line, idx) =>
          `<text x="256" y="${startY + idx * lineHeight}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="${
            isBrat ? '700' : '900'
          }" font-size="${fontSize}" fill="${fillColor}" ${
            isBrat ? '' : 'stroke="#000000" stroke-width="3"'
          }>${escapeHtml(isBrat ? line.toLowerCase() : line.toUpperCase())}</text>`
      )
      .join('\n');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
      ${bgRect}
      ${tspans}
    </svg>`;

    return sharp(Buffer.from(svg)).webp({ quality: 88 }).toBuffer();
  }

  /**
   * Gera figurinha pronta por categoria (!figanime, !figmeme, !figemoji, !figdesenho, !figraiva).
   */
  public async createThemedStickerWebp(categoryKey: string): Promise<Buffer> {
    const list = THEMED_STICKER_PRESETS[categoryKey] || THEMED_STICKER_PRESETS.figmeme;
    const pick = list[Math.floor(Math.random() * list.length)];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
      <rect width="512" height="512" rx="56" fill="${pick.bg}" stroke="${pick.fg}" stroke-width="10"/>
      <text x="256" y="195" text-anchor="middle" font-family="Arial, sans-serif" font-size="110">${pick.emoji}</text>
      <text x="256" y="320" text-anchor="middle" font-family="Arial, sans-serif" font-weight="900" font-size="52" fill="${pick.fg}">${escapeHtml(pick.top)}</text>
      <text x="256" y="395" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="34" fill="#ffffff">${escapeHtml(pick.bottom)}</text>
    </svg>`;
    return sharp(Buffer.from(svg)).webp({ quality: 88 }).toBuffer();
  }

  /**
   * Aplica efeitos e filtros em imagens (!efeito cinza|sepia|inverter|blur|espelhar|meme).
   */
  public async applyImageEffect(
    inputBuffer: Buffer,
    effect: string,
    captionText?: string
  ): Promise<Buffer> {
    const eff = effect.toLowerCase().trim();
    let pipeline = sharp(inputBuffer).rotate().resize(1024, 1024, { fit: 'inside', withoutEnlargement: true });

    if (eff === 'cinza' || eff === 'pb' || eff === 'grayscale') {
      pipeline = pipeline.grayscale();
    } else if (eff === 'inverter' || eff === 'negativo') {
      pipeline = pipeline.negate({ alpha: false });
    } else if (eff === 'blur' || eff === 'desfoque') {
      pipeline = pipeline.blur(8);
    } else if (eff === 'espelhar' || eff === 'flip') {
      pipeline = pipeline.flop();
    } else if (eff === 'sepia') {
      pipeline = pipeline.recomb([
        [0.393, 0.769, 0.189],
        [0.349, 0.686, 0.168],
        [0.272, 0.534, 0.131],
      ]);
    } else if (eff === 'meme' && captionText) {
      const meta = await pipeline.metadata();
      const w = meta.width || 800;
      const h = meta.height || 800;
      const parts = captionText.split('|').map((s) => s.trim().toUpperCase());
      const topTxt = escapeHtml(parts[0] || '');
      const botTxt = escapeHtml(parts[1] || '');
      const fontSize = Math.max(28, Math.round(w / 14));
      const overlaySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
        ${
          topTxt
            ? `<text x="${w / 2}" y="${fontSize + 20}" text-anchor="middle" font-family="Impact, Arial, sans-serif" font-weight="900" font-size="${fontSize}" fill="#ffffff" stroke="#000000" stroke-width="4">${topTxt}</text>`
            : ''
        }
        ${
          botTxt
            ? `<text x="${w / 2}" y="${h - 28}" text-anchor="middle" font-family="Impact, Arial, sans-serif" font-weight="900" font-size="${fontSize}" fill="#ffffff" stroke="#000000" stroke-width="4">${botTxt}</text>`
            : ''
        }
      </svg>`;
      pipeline = pipeline.composite([{ input: Buffer.from(overlaySvg), top: 0, left: 0 }]);
    }

    return pipeline.jpeg({ quality: 86 }).toBuffer();
  }

  /**
   * Gera cartão visual PNG 1000x420 de Boas-Vindas ou Saída do Grupo (0 tokens).
   */
  public async generateWelcomeCardPng(params: {
    mode: 'welcome' | 'goodbye';
    memberName: string;
    groupName: string;
    participantsCount: number;
    theme?: 'emerald' | 'cyber' | 'gold' | 'minimal';
    titleText?: string;
    subtitleText?: string;
  }): Promise<Buffer> {
    const palettes: Record<string, { bg1: string; bg2: string; accent: string; badge: string }> = {
      emerald: { bg1: '#052e16', bg2: '#090d16', accent: '#10b981', badge: '#34d399' },
      cyber: { bg1: '#1e1b4b', bg2: '#090d16', accent: '#38bdf8', badge: '#c084fc' },
      gold: { bg1: '#422006', bg2: '#0c0a09', accent: '#f59e0b', badge: '#fde047' },
      minimal: { bg1: '#18181b', bg2: '#09090b', accent: '#e4e4e7', badge: '#a1a1aa' },
    };
    const pal = palettes[params.theme || 'emerald'] || palettes.emerald;
    const isWelcome = params.mode === 'welcome';
    const rawTitle =
      params.titleText || (isWelcome ? 'BEM-VINDO(A) AO GRUPO!' : 'ATÉ LOGO!');
    const rawSub =
      params.subtitleText ||
      (isWelcome
        ? `${params.memberName} entrou em ${params.groupName} (${params.participantsCount} membros)`
        : `${params.memberName} saiu de ${params.groupName}`);

    const cleanTitle = escapeHtml(
      rawTitle
        .replace(/\{nome\}/gi, params.memberName)
        .replace(/\{grupo\}/gi, params.groupName)
        .replace(/\{total_membros\}/gi, String(params.participantsCount))
        .slice(0, 48)
    );
    const cleanSub = escapeHtml(
      rawSub
        .replace(/\{nome\}/gi, params.memberName)
        .replace(/\{grupo\}/gi, params.groupName)
        .replace(/\{total_membros\}/gi, String(params.participantsCount))
        .slice(0, 75)
    );
    const initials = escapeHtml(
      (params.memberName || 'M')
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() || '')
        .join('') || 'M'
    );

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="420" viewBox="0 0 1000 420">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${pal.bg1}"/>
          <stop offset="100%" stop-color="${pal.bg2}"/>
        </linearGradient>
      </defs>
      <rect width="1000" height="420" rx="28" fill="url(#bg)" stroke="${pal.accent}" stroke-width="4"/>
      <circle cx="165" cy="210" r="95" fill="${pal.bg2}" stroke="${pal.accent}" stroke-width="6"/>
      <text x="165" y="232" text-anchor="middle" font-family="Arial, sans-serif" font-weight="900" font-size="64" fill="${pal.badge}">${initials}</text>
      <text x="305" y="145" font-family="Arial, sans-serif" font-weight="800" font-size="22" fill="${pal.badge}" letter-spacing="2">${escapeHtml(params.groupName.toUpperCase().slice(0, 40))}</text>
      <text x="305" y="215" font-family="Arial, sans-serif" font-weight="900" font-size="42" fill="#ffffff">${cleanTitle}</text>
      <text x="305" y="275" font-family="Arial, sans-serif" font-weight="600" font-size="24" fill="#d4d4d8">${cleanSub}</text>
      <rect x="305" y="310" width="260" height="42" rx="12" fill="${pal.accent}" fill-opacity="0.2" stroke="${pal.accent}" stroke-width="2"/>
      <text x="435" y="338" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="18" fill="${pal.badge}">MEMBRO #${Math.max(1, params.participantsCount)}</text>
    </svg>`;

    return sharp(Buffer.from(svg)).png().toBuffer();
  }
}

export const mediaStickerToolsService = new MediaStickerToolsService();
