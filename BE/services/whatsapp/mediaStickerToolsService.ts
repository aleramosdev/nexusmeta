import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import { resilientFetch } from '../../shared/resilience/httpResilience.js';
import { escapeHtml } from '../security/urlSafety.js';

const execFileAsync = promisify(execFile);

export interface StickerExifMetadata {
  packName?: string;
  authorName?: string;
  emojis?: string[];
}

export type VoiceFilterType = 'normal' | 'esquilo' | 'grave' | 'robo' | 'rapido' | 'lento';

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
  private defaultExifCache: { FigAuthor: string; FigPack: string } | null = null;
  private readyFigsCache: string[] | null = null;

  private getDefaultStickerLegend(): { packName: string; authorName: string } {
    if (!this.defaultExifCache) {
      try {
        const p = path.resolve(process.cwd(), 'BE/data/modules/legendafig.json');
        if (fs.existsSync(p)) {
          const parsed = JSON.parse(fs.readFileSync(p, 'utf-8'));
          this.defaultExifCache = {
            FigAuthor: String(parsed?.FigAuthor || 'NexusWA').trim(),
            FigPack: String(parsed?.FigPack || 'NexusWA Stickers').trim(),
          };
        }
      } catch {}
      if (!this.defaultExifCache) {
        this.defaultExifCache = { FigAuthor: 'NexusWA', FigPack: 'NexusWA Stickers' };
      }
    }
    return {
      packName: this.defaultExifCache.FigPack,
      authorName: this.defaultExifCache.FigAuthor,
    };
  }

  private listReadyStickerFiles(): string[] {
    if (this.readyFigsCache) return this.readyFigsCache;
    try {
      const dir = path.resolve(process.cwd(), 'BE/data/modules/figs');
      if (fs.existsSync(dir)) {
        const files = fs
          .readdirSync(dir)
          .filter((f) => f.toLowerCase().endsWith('.webp'))
          .sort()
          .map((f) => path.join(dir, f));
        this.readyFigsCache = files;
        return files;
      }
    } catch {}
    this.readyFigsCache = [];
    return [];
  }

  /**
   * Constroi e injeta chunk EXIF padrao WhatsApp em buffer WebP (estatico ou animado).
   */
  public injectWebpExif(webpBuffer: Buffer, exifMeta?: StickerExifMetadata): Buffer {
    if (!Buffer.isBuffer(webpBuffer) || webpBuffer.length < 16) return webpBuffer;
    if (webpBuffer.subarray(0, 4).toString('ascii') !== 'RIFF' || webpBuffer.subarray(8, 12).toString('ascii') !== 'WEBP') {
      return webpBuffer;
    }

    const defaults = this.getDefaultStickerLegend();
    const packName = (exifMeta?.packName || defaults.packName || 'NexusWA Stickers').slice(0, 128);
    const authorName = (exifMeta?.authorName || defaults.authorName || 'NexusWA').slice(0, 128);
    const emojis = Array.isArray(exifMeta?.emojis) && exifMeta.emojis.length ? exifMeta.emojis : ['✨'];

    const jsonBuf = Buffer.from(
      JSON.stringify({
        'sticker-pack-id': 'br.com.nexuswa.stickers',
        'sticker-pack-name': packName,
        'sticker-pack-publisher': authorName,
        emojis,
      }),
      'utf-8'
    );

    const exifHeader = Buffer.from([
      0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
      0x01, 0x00, 0x41, 0x57, 0x07, 0x00,
      0x00, 0x00, 0x00, 0x00,
      0x16, 0x00, 0x00, 0x00,
    ]);
    exifHeader.writeUInt32LE(jsonBuf.length, 14);
    const exifPayload = Buffer.concat([exifHeader, jsonBuf]);

    // Parse chunks existentes a partir do byte 12
    const chunks: Array<{ fourcc: string; data: Buffer }> = [];
    let offset = 12;
    while (offset + 8 <= webpBuffer.length) {
      const fourcc = webpBuffer.subarray(offset, offset + 4).toString('ascii');
      const chunkSize = webpBuffer.readUInt32LE(offset + 4);
      const dataStart = offset + 8;
      const dataEnd = Math.min(webpBuffer.length, dataStart + chunkSize);
      const data = webpBuffer.subarray(dataStart, dataEnd);
      if (fourcc !== 'EXIF') {
        chunks.push({ fourcc, data });
      }
      offset = dataStart + chunkSize + (chunkSize % 2);
    }

    if (!chunks.length) return webpBuffer;

    // Garante VP8X com flag EXIF (bit 3 = 0x08) no primeiro chunk
    if (chunks[0].fourcc === 'VP8X' && chunks[0].data.length >= 10) {
      const vp8xCopy = Buffer.from(chunks[0].data);
      vp8xCopy[0] = vp8xCopy[0] | 0x08;
      chunks[0] = { fourcc: 'VP8X', data: vp8xCopy };
    } else {
      // Calcula dimensoes aproximadas para novo header VP8X (512x512 padrao sticker)
      let width = 512;
      let height = 512;
      let hasAlpha = false;
      const first = chunks[0];
      if (first.fourcc === 'VP8L' && first.data.length >= 5 && first.data[0] === 0x2f) {
        const b1 = first.data[1];
        const b2 = first.data[2];
        const b3 = first.data[3];
        const b4 = first.data[4];
        width = 1 + (((b2 & 0x3f) << 8) | b1);
        height = 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6));
        hasAlpha = Boolean(b4 & 0x10);
      } else if (first.fourcc === 'VP8 ' && first.data.length >= 10) {
        width = first.data.readUInt16LE(6) & 0x3fff;
        height = first.data.readUInt16LE(8) & 0x3fff;
      }
      const vp8x = Buffer.alloc(10, 0);
      vp8x[0] = 0x08 | (hasAlpha ? 0x10 : 0);
      vp8x.writeUIntLE(Math.max(0, width - 1), 4, 3);
      vp8x.writeUIntLE(Math.max(0, height - 1), 7, 3);
      chunks.unshift({ fourcc: 'VP8X', data: vp8x });
    }

    chunks.push({ fourcc: 'EXIF', data: exifPayload });

    const serializedChunks = chunks.map((c) => {
      const hdr = Buffer.alloc(8);
      hdr.write(c.fourcc, 0, 4, 'ascii');
      hdr.writeUInt32LE(c.data.length, 4);
      const pad = c.data.length % 2 === 1 ? Buffer.from([0x00]) : Buffer.alloc(0);
      return Buffer.concat([hdr, c.data, pad]);
    });

    const body = Buffer.concat(serializedChunks);
    const riffHdr = Buffer.alloc(12);
    riffHdr.write('RIFF', 0, 4, 'ascii');
    riffHdr.writeUInt32LE(4 + body.length, 4);
    riffHdr.write('WEBP', 8, 4, 'ascii');
    return Buffer.concat([riffHdr, body]);
  }

  /**
   * Extrai buffer de imagem ou video da mensagem atual ou respondida (quoted).
   */
  public async extractMediaForStickerFromMsg(
    msg: any
  ): Promise<{ kind: 'image' | 'video'; buffer: Buffer } | null> {
    try {
      if (msg?.message?.imageMessage) {
        const buf = await downloadMediaMessage(msg, 'buffer', {});
        return { kind: 'image', buffer: Buffer.isBuffer(buf) ? buf : Buffer.from(buf as any) };
      }
      if (msg?.message?.videoMessage) {
        const buf = await downloadMediaMessage(msg, 'buffer', {});
        return { kind: 'video', buffer: Buffer.isBuffer(buf) ? buf : Buffer.from(buf as any) };
      }
      const ci =
        msg?.message?.extendedTextMessage?.contextInfo ||
        msg?.message?.imageMessage?.contextInfo ||
        msg?.message?.videoMessage?.contextInfo;
      const quoted = ci?.quotedMessage;
      if (quoted?.imageMessage) {
        const fakeMsg = {
          key: { remoteJid: msg.key?.remoteJid, id: ci.stanzaId, participant: ci.participant },
          message: { imageMessage: quoted.imageMessage },
        };
        const buf = await downloadMediaMessage(fakeMsg as any, 'buffer', {});
        return { kind: 'image', buffer: Buffer.isBuffer(buf) ? buf : Buffer.from(buf as any) };
      }
      if (quoted?.videoMessage) {
        const fakeMsg = {
          key: { remoteJid: msg.key?.remoteJid, id: ci.stanzaId, participant: ci.participant },
          message: { videoMessage: quoted.videoMessage },
        };
        const buf = await downloadMediaMessage(fakeMsg as any, 'buffer', {});
        return { kind: 'video', buffer: Buffer.isBuffer(buf) ? buf : Buffer.from(buf as any) };
      }
    } catch {
      return null;
    }
    return null;
  }

  /**
   * Extrai buffer de imagem da mensagem atual ou da mensagem respondida (quoted).
   */
  public async extractImageBufferFromMsg(msg: any): Promise<Buffer | null> {
    const media = await this.extractMediaForStickerFromMsg(msg);
    return media?.kind === 'image' ? media.buffer : null;
  }

  /**
   * Extrai buffer de audio da mensagem atual ou respondida (quoted).
   */
  public async extractAudioBufferFromMsg(msg: any): Promise<Buffer | null> {
    try {
      if (msg?.message?.audioMessage) {
        const buf = await downloadMediaMessage(msg, 'buffer', {});
        return Buffer.isBuffer(buf) ? buf : Buffer.from(buf as any);
      }
      const ci = msg?.message?.extendedTextMessage?.contextInfo;
      const quoted = ci?.quotedMessage;
      if (quoted?.audioMessage) {
        const fakeMsg = {
          key: { remoteJid: msg.key?.remoteJid, id: ci.stanzaId, participant: ci.participant },
          message: { audioMessage: quoted.audioMessage },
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
   * Converte um buffer de imagem em figurinha WebP 512x512 com EXIF Pack/Author.
   */
  public async imageBufferToWebpSticker(
    inputBuffer: Buffer,
    exifMeta?: StickerExifMetadata
  ): Promise<Buffer> {
    const rawWebp = await sharp(inputBuffer)
      .rotate()
      .resize(512, 512, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .webp({ quality: 86 })
      .toBuffer();
    return this.injectWebpExif(rawWebp, exifMeta);
  }

  /**
   * Converte video/GIF em figurinha animada WebP usando ffmpeg (retorna null se ffmpeg ausente).
   */
  public async videoBufferToAnimatedWebp(
    inputBuffer: Buffer,
    exifMeta?: StickerExifMetadata
  ): Promise<Buffer | null> {
    const base = path.join(os.tmpdir(), `nexuswa-vidstk-${uuidv4()}`);
    const tmpIn = `${base}.mp4`;
    const tmpOut = `${base}.webp`;
    try {
      fs.writeFileSync(tmpIn, inputBuffer);
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          tmpIn,
          '-t',
          '7',
          '-vf',
          'scale=512:512:force_original_aspect_ratio=decrease,fps=15,pad=512:512:-1:-1:color=0x00000000',
          '-vcodec',
          'libwebp',
          '-lossless',
          '0',
          '-compression_level',
          '4',
          '-q:v',
          '70',
          '-loop',
          '0',
          '-preset',
          'default',
          '-an',
          '-vsync',
          '0',
          tmpOut,
        ],
        { timeout: 25_000 }
      );
      if (!fs.existsSync(tmpOut)) return null;
      const webp = fs.readFileSync(tmpOut);
      return this.injectWebpExif(webp, exifMeta);
    } catch {
      return null;
    } finally {
      for (const f of [tmpIn, tmpOut]) {
        try {
          if (fs.existsSync(f)) fs.unlinkSync(f);
        } catch {}
      }
    }
  }

  /**
   * Gera figurinha de texto (!ttp, !attp, !brat) em WebP 512x512 com EXIF (0 tokens).
   */
  public async createTextStickerWebp(
    text: string,
    style: 'ttp' | 'attp' | 'brat' = 'ttp',
    exifMeta?: StickerExifMetadata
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

    const webp = await sharp(Buffer.from(svg)).webp({ quality: 88 }).toBuffer();
    return this.injectWebpExif(webp, exifMeta);
  }

  /**
   * Gera ou carrega figurinha pronta real (BE/data/modules/figs/*.webp) ou preset tematico.
   */
  public async createThemedStickerWebp(
    categoryKey: string,
    exifMeta?: StickerExifMetadata
  ): Promise<Buffer> {
    const cleanKey = String(categoryKey || 'figmeme').toLowerCase().trim();
    const readyFiles = this.listReadyStickerFiles();

    if (readyFiles.length > 0) {
      const slug = cleanKey.replace(/^fig/, '');
      const exactFile = readyFiles.find(
        (p) => path.basename(p, '.webp').toLowerCase() === slug
      );
      if (exactFile) {
        return this.injectWebpExif(fs.readFileSync(exactFile), exifMeta);
      }
      if (
        cleanKey === 'figpronta' ||
        cleanKey === 'figrandom' ||
        cleanKey === 'figmeme' ||
        cleanKey === 'figanime'
      ) {
        const picked = readyFiles[Math.floor(Math.random() * readyFiles.length)];
        return this.injectWebpExif(fs.readFileSync(picked), exifMeta);
      }
    }

    const list = THEMED_STICKER_PRESETS[cleanKey] || THEMED_STICKER_PRESETS.figmeme;
    const pick = list[Math.floor(Math.random() * list.length)];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
      <rect width="512" height="512" rx="56" fill="${pick.bg}" stroke="${pick.fg}" stroke-width="10"/>
      <text x="256" y="195" text-anchor="middle" font-family="Arial, sans-serif" font-size="110">${pick.emoji}</text>
      <text x="256" y="320" text-anchor="middle" font-family="Arial, sans-serif" font-weight="900" font-size="52" fill="${pick.fg}">${escapeHtml(pick.top)}</text>
      <text x="256" y="395" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="34" fill="#ffffff">${escapeHtml(pick.bottom)}</text>
    </svg>`;
    const webp = await sharp(Buffer.from(svg)).webp({ quality: 88 }).toBuffer();
    return this.injectWebpExif(webp, exifMeta);
  }

  /**
   * Gera audio PTT de TTS e/ou aplica filtro de voz com ffmpeg (!voz [filtro] <texto>).
   */
  public async generateVoiceAudio(params: {
    text?: string;
    inputAudioBuffer?: Buffer | null;
    filter?: string;
  }): Promise<{ buffer: Buffer; mimetype: string; appliedFilter: string } | null> {
    const rawFilter = String(params.filter || 'normal').toLowerCase().trim();
    const filterMap: Record<string, string> = {
      esquilo: 'asetrate=44100*1.45,aresample=44100,atempo=0.9',
      grave: 'asetrate=44100*0.72,aresample=44100,atempo=1.15',
      robo: "afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75",
      rapido: 'atempo=1.4',
      lento: 'atempo=0.75',
    };

    let sourceBuf: Buffer | null = params.inputAudioBuffer || null;
    if (!sourceBuf && params.text) {
      const cleanText = params.text.trim().slice(0, 200);
      try {
        const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&tl=pt-BR&client=tw-ob&q=${encodeURIComponent(cleanText)}`;
        const res = await resilientFetch(
          'google-tts',
          ttsUrl,
          { headers: { 'User-Agent': 'Mozilla/5.0' } },
          { timeoutMs: 8000, retries: 0 }
        );
        if (res.ok) {
          const arrBuf = await res.arrayBuffer();
          const b = Buffer.from(arrBuf);
          if (b.length > 256) sourceBuf = b;
        }
      } catch {}
    }

    if (!sourceBuf) return null;

    const af = filterMap[rawFilter];
    if (!af) {
      return { buffer: sourceBuf, mimetype: 'audio/mpeg', appliedFilter: 'normal' };
    }

    const base = path.join(os.tmpdir(), `nexuswa-voz-${uuidv4()}`);
    const tmpIn = `${base}.in`;
    const tmpOut = `${base}.mp3`;
    try {
      fs.writeFileSync(tmpIn, sourceBuf);
      await execFileAsync(
        'ffmpeg',
        ['-y', '-i', tmpIn, '-af', af, '-acodec', 'libmp3lame', '-b:a', '96k', tmpOut],
        { timeout: 15_000 }
      );
      if (fs.existsSync(tmpOut)) {
        const out = fs.readFileSync(tmpOut);
        if (out.length > 128) {
          return { buffer: out, mimetype: 'audio/mpeg', appliedFilter: rawFilter };
        }
      }
    } catch {
      // Fallback para o audio original caso ffmpeg nao esteja instalado neste host
    } finally {
      for (const f of [tmpIn, tmpOut]) {
        try {
          if (fs.existsSync(f)) fs.unlinkSync(f);
        } catch {}
      }
    }

    return { buffer: sourceBuf, mimetype: 'audio/mpeg', appliedFilter: 'normal' };
  }

  /**
   * Resolve arquivo MP3 local da saudacao (BE/data/modules/audios/bomdia0..2.mp3, boatarde, boanoite).
   */
  public loadGreetingAudioMp3(kind: 'morning' | 'afternoon' | 'night'): Buffer | null {
    const prefix = kind === 'morning' ? 'bomdia' : kind === 'afternoon' ? 'boatarde' : 'boanoite';
    const dir = path.resolve(process.cwd(), 'BE/data/modules/audios');
    if (!fs.existsSync(dir)) return null;
    try {
      const candidates = fs
        .readdirSync(dir)
        .filter((f) => f.startsWith(prefix) && f.toLowerCase().endsWith('.mp3'))
        .sort();
      if (!candidates.length) return null;
      const chosen = candidates[Math.floor(Math.random() * candidates.length)];
      return fs.readFileSync(path.join(dir, chosen));
    } catch {
      return null;
    }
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
