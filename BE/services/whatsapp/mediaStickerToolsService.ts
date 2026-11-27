import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import { resilientFetch } from '../../shared/resilience/httpResilience.js';
import { escapeHtml, isSafePublicHttpUrl } from '../security/urlSafety.js';

const execFileAsync = promisify(execFile);

export const SVG_FONT_STACK = "'DejaVu Sans', 'Noto Sans', 'Liberation Sans', 'Segoe UI', Arial, sans-serif";

/**
 * Converte fontes Unicode decorativas (ex: Mathematical Fraktur "𝕻𝖎𝖙𝖆𝖈𝖔𝖘 𝕬𝖗𝖈𝖆𝖓𝖆",
 * Bold/Italic/Script/Monospace U+1D400..U+1D7FF, Fullwidth) para caracteres latinos limpos
 * e remove caracteres invisíveis/de controle que viram quadrados □□□ no librsvg/Pango.
 */
export function normalizeFancyUnicodeForSvg(raw: string): string {
  const input = String(raw || '');
  if (!input) return '';

  // Mapa para pontos de código matemáticos com lacunas na tabela Unicode (Planck/Script/Fraktur/Double-Struck)
  const specialMathMap: Record<number, string> = {
    0x2102: 'C', 0x210a: 'g', 0x210b: 'H', 0x210c: 'H', 0x210d: 'H', 0x210e: 'h', 0x210f: 'h',
    0x2110: 'I', 0x2111: 'I', 0x2112: 'L', 0x2113: 'l', 0x2115: 'N', 0x2119: 'P', 0x211a: 'Q',
    0x211b: 'R', 0x211c: 'R', 0x211d: 'R', 0x2124: 'Z', 0x2128: 'Z', 0x212c: 'B', 0x212d: 'C',
    0x212f: 'e', 0x2130: 'E', 0x2131: 'F', 0x2133: 'M', 0x2134: 'o',
  };

  // Blocos de 26 letras maiúsculas/minúsculas em Mathematical Alphanumeric Symbols (U+1D400..U+1D6A3)
  const upperStarts = [
    0x1d400, 0x1d434, 0x1d468, 0x1d49c, 0x1d4d0, 0x1d504, 0x1d538, 0x1d56c,
    0x1d5a0, 0x1d5d4, 0x1d608, 0x1d63c, 0x1d670,
  ];
  const lowerStarts = [
    0x1d41a, 0x1d44e, 0x1d482, 0x1d4b6, 0x1d4ea, 0x1d51e, 0x1d552, 0x1d586,
    0x1d5ba, 0x1d5ee, 0x1d622, 0x1d656, 0x1d68a,
  ];
  const digitStarts = [0x1d7ce, 0x1d7d8, 0x1d7e2, 0x1d7ec, 0x1d7f6];

  let out = '';
  for (const ch of input) {
    const cp = ch.codePointAt(0) || 0;
    if (specialMathMap[cp]) {
      out += specialMathMap[cp];
      continue;
    }
    let mapped = false;
    if (cp >= 0x1d400 && cp <= 0x1d7ff) {
      for (const s of upperStarts) {
        if (cp >= s && cp < s + 26) {
          out += String.fromCharCode(65 + (cp - s));
          mapped = true;
          break;
        }
      }
      if (!mapped) {
        for (const s of lowerStarts) {
          if (cp >= s && cp < s + 26) {
            out += String.fromCharCode(97 + (cp - s));
            mapped = true;
            break;
          }
        }
      }
      if (!mapped) {
        for (const s of digitStarts) {
          if (cp >= s && cp < s + 10) {
            out += String.fromCharCode(48 + (cp - s));
            mapped = true;
            break;
          }
        }
      }
      if (mapped) continue;
    }
    // Fullwidth ASCII (U+FF01..U+FF5E)
    if (cp >= 0xff01 && cp <= 0xff5e) {
      out += String.fromCharCode(cp - 0xfee0);
      continue;
    }
    // Remove controles, variation selectors e zero-width joiners que causam tofu em librsvg
    if (
      (cp >= 0x0000 && cp <= 0x001f && cp !== 0x000a && cp !== 0x0009) ||
      (cp >= 0xfe00 && cp <= 0xfe0f) ||
      (cp >= 0x200b && cp <= 0x200f) ||
      (cp >= 0x202a && cp <= 0x202e) ||
      cp === 0x2060 ||
      cp === 0xfeff
    ) {
      continue;
    }
    // Remove emojis suplementares fora de BMP em rótulos de texto SVG (evita tofu □ quando Noto Color Emoji bitmap não é aceito pelo librsvg)
    if (cp >= 0x1f000 && cp <= 0x1faff) {
      continue;
    }
    if (cp >= 0x2600 && cp <= 0x27bf) {
      continue;
    }
    out += ch;
  }

  return out.replace(/\s+/g, ' ').trim();
}

export function formatFriendlyMemberLabel(name?: string | null, phoneOrJid?: string | null): string {
  const cleanName = normalizeFancyUnicodeForSvg(String(name || '')).trim();
  const isOnlyLongDigits = /^\d{10,20}$/.test(cleanName);
  if (cleanName && !isOnlyLongDigits && cleanName.toLowerCase() !== 'membro') {
    return cleanName;
  }
  const rawDigits = String(phoneOrJid || cleanName || '')
    .split('@')[0]
    .split(':')[0]
    .replace(/\D/g, '');
  // Formata telefone brasileiro real (55 + DDD + 8/9 dígitos); ignora LIDs gigantes (>13 dígitos)
  if (rawDigits.length === 13 && rawDigits.startsWith('55')) {
    return `+55 (${rawDigits.slice(2, 4)}) ${rawDigits.slice(4, 9)}-${rawDigits.slice(9)}`;
  }
  if (rawDigits.length === 12 && rawDigits.startsWith('55')) {
    return `+55 (${rawDigits.slice(2, 4)}) ${rawDigits.slice(4, 8)}-${rawDigits.slice(8)}`;
  }
  if (rawDigits.length >= 10 && rawDigits.length <= 13) {
    return `+${rawDigits}`;
  }
  return cleanName && !isOnlyLongDigits ? cleanName : 'Novo Membro';
}

export interface WhatsAppPttAudioResult {
  buffer: Buffer;
  mimetype: string;
  seconds: number;
  waveform: Uint8Array;
  appliedFilter: string;
  transcodedToOpus: boolean;
}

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
  let truncated = false;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (lines.length >= maxLines - 1) {
        if (!current) {
          current = w.slice(0, Math.max(4, maxCharsPerLine - 1));
        }
        truncated = true;
        break;
      }
      if (current) lines.push(current);
      current = w.slice(0, maxCharsPerLine + 2);
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(
      truncated && !current.endsWith('…') && !current.endsWith('...')
        ? `${current.replace(/[,.;:(\-\s]+$/, '')}…`
        : current
    );
  }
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
   * Extrai figurinha respondida (buffer WebP + SHA-256 base64 + isAnimated).
   */
  public async extractQuotedStickerFromMsg(
    msg: any
  ): Promise<{ buffer: Buffer; sha256: string; isAnimated: boolean } | null> {
    try {
      const ci =
        msg?.message?.extendedTextMessage?.contextInfo ||
        msg?.message?.imageMessage?.contextInfo ||
        msg?.message?.audioMessage?.contextInfo;
      const quoted = ci?.quotedMessage;
      if (!quoted?.stickerMessage) return null;
      const fakeMsg = {
        key: { remoteJid: msg.key?.remoteJid, id: ci.stanzaId, participant: ci.participant },
        message: { stickerMessage: quoted.stickerMessage },
      };
      const buf = await downloadMediaMessage(fakeMsg as any, 'buffer', {});
      const buffer = Buffer.isBuffer(buf) ? buf : Buffer.from(buf as any);
      const rawSha = quoted.stickerMessage.fileSha256;
      const sha256 = rawSha ? Buffer.from(rawSha).toString('base64') : '';
      return {
        buffer,
        sha256,
        isAnimated: Boolean(quoted.stickerMessage.isAnimated),
      };
    } catch {
      return null;
    }
  }

  /**
   * Extrai texto e autor da mensagem respondida para criar figurinhas estilo Quote (!quote / !s quote).
   */
  public extractQuotedTextMeta(msg: any): { text: string; authorJid: string | null } | null {
    const ci = msg?.message?.extendedTextMessage?.contextInfo;
    const q = ci?.quotedMessage;
    if (!q) return null;
    const text =
      q.conversation ||
      q.extendedTextMessage?.text ||
      q.imageMessage?.caption ||
      q.videoMessage?.caption ||
      q.documentMessage?.caption ||
      '';
    if (!String(text).trim()) return null;
    return {
      text: String(text).trim(),
      authorJid: ci?.participant || null,
    };
  }

  /**
   * Busca a foto de perfil de um participante no WhatsApp de forma segura (nunca lança erro).
   */
  public async fetchProfilePictureBuffer(sock: any, jid?: string | null): Promise<Buffer | null> {
    if (!sock || !jid || typeof sock.profilePictureUrl !== 'function') return null;
    try {
      const url = await sock.profilePictureUrl(jid, 'image').catch(() => null);
      if (!url || typeof url !== 'string' || !url.startsWith('http')) return null;
      const res = await resilientFetch('wa-pp-sticker', url, { method: 'GET' }, { timeoutMs: 3500, retries: 0 });
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      return buf.length > 500 ? buf : null;
    } catch {
      return null;
    }
  }

  /**
   * Converte figurinha WebP (estática ou 1º frame de animada) para imagem PNG HD (!toimg).
   */
  public async stickerWebpToPngBuffer(webpBuffer: Buffer): Promise<Buffer> {
    return await sharp(webpBuffer, { animated: false }).png({ quality: 95 }).toBuffer();
  }

  /**
   * Sonda duração real e amostra 24 barras de amplitude (waveform) de um buffer de áudio via ffmpeg/ffprobe.
   */
  public async probeAudioDurationAndWaveform(
    audioBuffer: Buffer
  ): Promise<{ durationSec: number; bars: number[] }> {
    const fallbackBars = (seedBuf: Buffer) => {
      const out: number[] = [];
      for (let i = 0; i < 24; i++) {
        const b = seedBuf[Math.floor((i / 24) * Math.max(1, seedBuf.length - 1))] ?? 120;
        const envelope = Math.sin(((i + 1) / 25) * Math.PI);
        out.push(Math.max(18, Math.min(98, Math.round(24 + (b / 255) * 62 * (0.45 + 0.55 * envelope)))));
      }
      return out;
    };

    const base = path.join(os.tmpdir(), `nexuswa-probe-${uuidv4()}`);
    const tmpIn = `${base}.in`;
    let durationSec = Math.max(2, Math.min(20, Math.round(audioBuffer.length / 8000)));
    let bars = fallbackBars(audioBuffer);
    try {
      fs.writeFileSync(tmpIn, audioBuffer);
      const { stdout: durOut } = await execFileAsync(
        'ffprobe',
        ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', tmpIn],
        { timeout: 6000 }
      ).catch(() => ({ stdout: '' }));
      const parsedDur = Number.parseFloat(String(durOut || '').trim());
      if (Number.isFinite(parsedDur) && parsedDur > 0.2) {
        durationSec = Math.min(30, Math.round(parsedDur * 10) / 10);
      }

      // Extrai PCM mono 2000Hz unsigned 8-bit para calcular barras reais de volume
      const { stdout: pcmOut } = await execFileAsync(
        'ffmpeg',
        ['-i', tmpIn, '-t', '18', '-ac', '1', '-ar', '2000', '-f', 'u8', 'pipe:1'],
        { timeout: 8000, encoding: 'buffer', maxBuffer: 2 * 1024 * 1024 } as any
      ).catch(() => ({ stdout: Buffer.alloc(0) }));
      const pcm = Buffer.isBuffer(pcmOut) ? pcmOut : Buffer.from(pcmOut || '');
      if (pcm.length >= 48) {
        const bucketSize = Math.max(1, Math.floor(pcm.length / 24));
        const rawPeaks: number[] = [];
        for (let i = 0; i < 24; i++) {
          let sum = 0;
          const start = i * bucketSize;
          const end = Math.min(pcm.length, start + bucketSize);
          for (let j = start; j < end; j++) {
            sum += Math.abs(pcm[j] - 128);
          }
          rawPeaks.push(sum / Math.max(1, end - start));
        }
        const maxPeak = Math.max(8, ...rawPeaks);
        bars = rawPeaks.map((v) => Math.max(16, Math.min(98, Math.round((v / maxPeak) * 95))));
      }
    } catch {
      // Fallback determinístico já pronto
    } finally {
      try {
        if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn);
      } catch {}
    }

    return { durationSec, bars };
  }

  /**
   * Converte qualquer áudio (PCM 24kHz Gemini Live/TTS, WAV, MP3, M4A, OGG ou array de chunks)
   * em nota de voz WhatsApp PTT nativa OGG Opus (audio/ogg; codecs=opus, mono 48kHz, libopus voip)
   * com duração real (seconds) e waveform de 64 bytes (0..100) para tocar 100% em iOS, Android e Web.
   */
  public async transcodeToWhatsAppPttOpus(
    input: Buffer | Buffer[],
    options?: {
      inputFormat?: 'auto' | 's16le';
      sampleRate?: number;
      channels?: number;
      maxSeconds?: number;
      voiceFilter?: string;
    }
  ): Promise<WhatsAppPttAudioResult> {
    const chunks = Array.isArray(input) ? input.filter((b) => Buffer.isBuffer(b) && b.length > 0) : [input];
    if (chunks.length === 0) {
      throw new Error('Buffer de áudio vazio para conversão PTT Opus.');
    }

    const rawFilter = String(options?.voiceFilter || 'normal').toLowerCase().trim();
    const filterMap: Record<string, string> = {
      esquilo: 'asetrate=44100*1.45,aresample=48000,atempo=0.9',
      grave: 'asetrate=44100*0.72,aresample=48000,atempo=1.15',
      robo: "afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75",
      rapido: 'atempo=1.35',
      lento: 'atempo=0.78',
    };
    const af = filterMap[rawFilter];

    const buildWaveform64 = (bars24: number[]): Uint8Array => {
      const out = new Uint8Array(64);
      for (let i = 0; i < 64; i++) {
        const pos = (i / 63) * Math.max(1, bars24.length - 1);
        const lo = Math.floor(pos);
        const hi = Math.min(bars24.length - 1, Math.ceil(pos));
        const frac = pos - lo;
        const val = Math.round((bars24[lo] ?? 40) * (1 - frac) + (bars24[hi] ?? 40) * frac);
        out[i] = Math.max(4, Math.min(100, val));
      }
      return out;
    };

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexuswa-ptt-'));
    const outOgg = path.join(tmpDir, 'out.ogg');
    try {
      const ffArgs: string[] = ['-y'];
      if (chunks.length > 1 && options?.inputFormat !== 's16le') {
        const listLines: string[] = [];
        for (let i = 0; i < chunks.length; i++) {
          const partPath = path.join(tmpDir, `chunk_${i}.bin`);
          fs.writeFileSync(partPath, chunks[i]);
          listLines.push(`file '${partPath.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`);
        }
        const listFile = path.join(tmpDir, 'concat.txt');
        fs.writeFileSync(listFile, listLines.join('\n'), 'utf-8');
        ffArgs.push('-f', 'concat', '-safe', '0', '-i', listFile);
      } else {
        const merged = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
        const inPath = path.join(tmpDir, options?.inputFormat === 's16le' ? 'in.pcm' : 'in.audio');
        fs.writeFileSync(inPath, merged);
        if (options?.inputFormat === 's16le') {
          ffArgs.push(
            '-f',
            's16le',
            '-ar',
            String(options.sampleRate || 24000),
            '-ac',
            String(options.channels || 1),
            '-i',
            inPath
          );
        } else {
          ffArgs.push('-i', inPath);
        }
      }

      if (options?.maxSeconds && options.maxSeconds > 0) {
        ffArgs.push('-t', String(Math.min(180, options.maxSeconds)));
      }
      if (af) {
        ffArgs.push('-af', af);
      }
      ffArgs.push(
        '-vn',
        '-ac',
        '1',
        '-ar',
        '48000',
        '-c:a',
        'libopus',
        '-b:a',
        '32k',
        '-vbr',
        'on',
        '-compression_level',
        '10',
        '-application',
        'voip',
        '-f',
        'ogg',
        outOgg
      );

      await execFileAsync('ffmpeg', ffArgs, { timeout: 25_000 });
      if (fs.existsSync(outOgg)) {
        const oggBuf = fs.readFileSync(outOgg);
        if (oggBuf.length > 256) {
          const { durationSec, bars } = await this.probeAudioDurationAndWaveform(oggBuf);
          return {
            buffer: oggBuf,
            mimetype: 'audio/ogg; codecs=opus',
            seconds: Math.max(1, Math.round(durationSec)),
            waveform: buildWaveform64(bars),
            appliedFilter: af ? rawFilter : 'normal',
            transcodedToOpus: true,
          };
        }
      }
    } catch {
      // Fallback caso ffmpeg/libopus não esteja instalado no host local
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {}
    }

    const fallbackBuf = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
    const isOgg = fallbackBuf.length >= 4 && fallbackBuf.subarray(0, 4).toString('ascii') === 'OggS';
    const { durationSec, bars } = await this.probeAudioDurationAndWaveform(fallbackBuf);
    return {
      buffer: fallbackBuf,
      mimetype: isOgg ? 'audio/ogg; codecs=opus' : 'audio/mpeg',
      seconds: Math.max(1, Math.round(durationSec)),
      waveform: buildWaveform64(bars),
      appliedFilter: 'normal',
      transcodedToOpus: isOgg,
    };
  }

  /**
   * Extrai trilha de áudio de um vídeo/GIF em OGG Opus PTT para Figurinha Animada Falante (!fga / !saudio).
   */
  public async extractAudioFromVideoBuffer(
    videoBuffer: Buffer,
    maxSeconds = 18
  ): Promise<{ buffer: Buffer; mimetype: string; durationSec: number } | null> {
    const base = path.join(os.tmpdir(), `nexuswa-vidaud-${uuidv4()}`);
    const tmpIn = `${base}.mp4`;
    const tmpOut = `${base}.ogg`;
    try {
      fs.writeFileSync(tmpIn, videoBuffer);
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          tmpIn,
          '-t',
          String(maxSeconds),
          '-vn',
          '-ac',
          '1',
          '-ar',
          '48000',
          '-c:a',
          'libopus',
          '-b:a',
          '32k',
          '-vbr',
          'on',
          '-application',
          'voip',
          '-f',
          'ogg',
          tmpOut,
        ],
        { timeout: 18_000 }
      );
      if (!fs.existsSync(tmpOut)) return null;
      const out = fs.readFileSync(tmpOut);
      if (out.length < 300) return null;
      const { durationSec } = await this.probeAudioDurationAndWaveform(out);
      return { buffer: out, mimetype: 'audio/ogg; codecs=opus', durationSec };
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
   * Compacta e normaliza um áudio (máx 18s, OGG Opus PTT nativo, filtro de voz opcional) para figurinha falante.
   */
  public async normalizeAudioForStickerLink(
    audioBuffer: Buffer,
    filter?: string
  ): Promise<{ buffer: Buffer; mimetype: string; durationSec: number; appliedFilter: string; waveform?: Uint8Array }> {
    const res = await this.transcodeToWhatsAppPttOpus(audioBuffer, {
      maxSeconds: 18,
      voiceFilter: filter,
    });
    return {
      buffer: res.buffer.length > 350_000 ? res.buffer.subarray(0, 350_000) : res.buffer,
      mimetype: res.mimetype,
      durationSec: res.seconds,
      appliedFilter: res.appliedFilter,
      waveform: res.waveform,
    };
  }

  /**
   * Gera Figurinha ANIMADA WebP 512x512 de Onda Sonora Pulsante para Áudio Falante!
   * Usa 8 quadros animados via ffmpeg + libwebp (com fallback estático instantâneo se ffmpeg ausente).
   */
  public async createAnimatedAudioWaveformStickerWebp(params: {
    authorName: string;
    captionText: string;
    durationSec: number;
    bars: number[];
    avatarBuffer?: Buffer | null;
    exifMeta?: StickerExifMetadata;
  }): Promise<{ webp: Buffer; animated: boolean }> {
    const durSec = Math.max(1, Math.round(params.durationSec || 5));
    const durLabel = `${Math.floor(durSec / 60)}:${String(durSec % 60).padStart(2, '0')}`;
    const cleanAuthor = normalizeFancyUnicodeForSvg(params.authorName || 'Membro') || 'Membro';
    const author = escapeHtml(cleanAuthor.slice(0, 18));
    const cleanCaption =
      normalizeFancyUnicodeForSvg(params.captionText || 'Reenvie esta figurinha para ouvir o áudio!') ||
      'Reenvie para ouvir o áudio!';
    const quoteLines = wrapSvgLines(cleanCaption, 24, 3);
    const baseBars = params.bars.length >= 24 ? params.bars.slice(0, 24) : new Array(24).fill(45);

    let circularAvatarPng: Buffer | null = null;
    if (params.avatarBuffer) {
      try {
        const mask = Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><circle cx="48" cy="48" r="48" fill="#fff"/></svg>`
        );
        circularAvatarPng = await sharp(params.avatarBuffer)
          .rotate()
          .resize(96, 96, { fit: 'cover' })
          .composite([{ input: mask, blend: 'dest-in' }])
          .png()
          .toBuffer();
      } catch {}
    }

    const renderFramePng = async (frameIdx: number, totalFrames: number): Promise<Buffer> => {
      const activeHead = Math.floor((frameIdx / totalFrames) * 24);
      const pulse = Math.sin((frameIdx / totalFrames) * Math.PI * 2);
      const barSvg = baseBars
        .map((baseH, i) => {
          const waveMod = Math.sin((i * 0.55) + frameIdx * 0.9) * 16;
          const hPct = Math.max(14, Math.min(100, Math.round(baseH + waveMod)));
          const bh = Math.round((hPct / 100) * 86);
          const x = 136 + i * 13;
          const y = 266 - Math.round(bh / 2);
          const dist = (i - activeHead + 24) % 24;
          const col = dist < 10 ? '#34d399' : dist < 16 ? '#10b981' : '#334155';
          return `<rect x="${x}" y="${y}" width="8" height="${bh}" rx="4" fill="${col}"/>`;
        })
        .join('');

      const ringR = Math.round(36 + pulse * 4);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
        <defs>
          <linearGradient id="abg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#0b151e"/>
            <stop offset="100%" stop-color="#062820"/>
          </linearGradient>
        </defs>
        <rect x="20" y="54" width="472" height="404" rx="44" fill="url(#abg)" stroke="#10b981" stroke-width="8"/>
        <rect x="310" y="74" width="158" height="32" rx="16" fill="#10b981" fill-opacity="0.22" stroke="#34d399" stroke-width="2"/>
        <circle cx="326" cy="90" r="5" fill="${frameIdx % 2 === 0 ? '#34d399' : '#a7f3d0'}"/>
        <text x="396" y="95" text-anchor="middle" font-family="${SVG_FONT_STACK}" font-size="13" font-weight="900" letter-spacing="1" fill="#6ee7b7">ÁUDIO FALANTE</text>
        ${
          !circularAvatarPng
            ? `<circle cx="96" cy="136" r="48" fill="#10b981" fill-opacity="0.2" stroke="#34d399" stroke-width="4"/>
               <text x="96" y="152" text-anchor="middle" font-family="${SVG_FONT_STACK}" font-size="38" font-weight="900" fill="#6ee7b7">${escapeHtml(
                 cleanAuthor.slice(0, 2).toUpperCase()
               )}</text>`
            : `<circle cx="96" cy="136" r="48" fill="none" stroke="#34d399" stroke-width="4"/>`
        }
        <text x="164" y="130" font-family="${SVG_FONT_STACK}" font-size="24" font-weight="800" fill="#ffffff">${author}</text>
        <text x="164" y="160" font-family="${SVG_FONT_STACK}" font-size="16" font-weight="600" fill="#94a3b8">Nota de Voz • ${durLabel}</text>

        <circle cx="84" cy="266" r="${ringR}" fill="#10b981" fill-opacity="0.22"/>
        <circle cx="84" cy="266" r="32" fill="#10b981"/>
        <polygon points="76,251 76,281 101,266" fill="#04190f"/>
        ${barSvg}

        <rect x="44" y="330" width="424" height="104" rx="22" fill="#0f172a" fill-opacity="0.86" stroke="#1e293b" stroke-width="2"/>
        ${quoteLines
          .map(
            (l, idx) =>
              `<text x="256" y="${366 + idx * 30}" text-anchor="middle" font-family="${SVG_FONT_STACK}" font-size="${
                quoteLines.length > 2 ? 20 : 23
              }" font-weight="700" fill="#f8fafc">${idx === 0 ? '“' : ''}${escapeHtml(l)}${
                idx === quoteLines.length - 1 ? '”' : ''
              }</text>`
          )
          .join('')}
      </svg>`;

      const composites: Array<{ input: Buffer; top: number; left: number }> = [
        { input: Buffer.from(svg), top: 0, left: 0 },
      ];
      if (circularAvatarPng) {
        composites.push({ input: circularAvatarPng, top: 88, left: 48 });
      }
      return await sharp({
        create: { width: 512, height: 512, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
      })
        .composite(composites)
        .png()
        .toBuffer();
    };

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexuswa-wave-'));
    const outWebp = path.join(tmpDir, 'out.webp');
    try {
      const totalFrames = 8;
      for (let i = 0; i < totalFrames; i++) {
        const frameBuf = await renderFramePng(i, totalFrames);
        fs.writeFileSync(path.join(tmpDir, `frame_${String(i).padStart(2, '0')}.png`), frameBuf);
      }
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-framerate',
          '7',
          '-i',
          path.join(tmpDir, 'frame_%02d.png'),
          '-vcodec',
          'libwebp',
          '-lossless',
          '0',
          '-compression_level',
          '4',
          '-q:v',
          '76',
          '-loop',
          '0',
          '-preset',
          'default',
          '-an',
          outWebp,
        ],
        { timeout: 15_000 }
      );
      if (fs.existsSync(outWebp)) {
        const animBuf = fs.readFileSync(outWebp);
        if (animBuf.length > 1000) {
          return { webp: this.injectWebpExif(animBuf, params.exifMeta), animated: true };
        }
      }
    } catch {
      // Fallback para frame estático se ffmpeg ausente
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {}
    }

    const staticFrame = await renderFramePng(0, 8);
    const staticWebp = await sharp(staticFrame).webp({ quality: 88 }).toBuffer();
    return { webp: this.injectWebpExif(staticWebp, params.exifMeta), animated: false };
  }

  /**
   * Gera Figurinha ANIMADA RGB/Neon WebP 512x512 para !attp <texto> via ffmpeg + libwebp (com fallback estático).
   */
  public async createAnimatedAttpStickerWebp(
    text: string,
    exifMeta?: StickerExifMetadata
  ): Promise<{ webp: Buffer; animated: boolean }> {
    const clean = (normalizeFancyUnicodeForSvg(text || 'NEXUSWA') || 'NEXUSWA').slice(0, 90).toUpperCase();
    const lines = wrapSvgLines(clean, 14, 5);
    const fontSize = lines.length <= 2 ? 68 : lines.length === 3 ? 54 : 44;
    const lineHeight = Math.round(fontSize * 1.2);
    const startY = Math.round(256 - ((lines.length - 1) * lineHeight) / 2 + fontSize * 0.34);

    const paletteCycle = [
      { fg: '#34d399', stroke: '#059669' },
      { fg: '#38bdf8', stroke: '#0284c7' },
      { fg: '#c084fc', stroke: '#9333ea' },
      { fg: '#f472b6', stroke: '#db2777' },
      { fg: '#facc15', stroke: '#ca8a04' },
      { fg: '#fb7185', stroke: '#e11d48' },
    ];

    const renderSvgFrame = (idx: number) => {
      const col = paletteCycle[idx % paletteCycle.length];
      const tspans = lines
        .map(
          (line, li) =>
            `<text x="256" y="${startY + li * lineHeight}" text-anchor="middle" font-family="${SVG_FONT_STACK}" font-weight="900" font-size="${fontSize}" fill="${col.fg}" stroke="#000000" stroke-width="10" paint-order="stroke">${escapeHtml(
              line
            )}</text>`
        )
        .join('\n');
      return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
        <rect x="20" y="20" width="472" height="472" rx="64" fill="#090d16" fill-opacity="0.9" stroke="${col.fg}" stroke-width="14"/>
        <rect x="34" y="34" width="444" height="444" rx="54" fill="none" stroke="${col.stroke}" stroke-width="4" stroke-opacity="0.7"/>
        ${tspans}
      </svg>`;
    };

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexuswa-attp-'));
    const outWebp = path.join(tmpDir, 'attp.webp');
    try {
      for (let i = 0; i < paletteCycle.length; i++) {
        const png = await sharp(Buffer.from(renderSvgFrame(i))).png().toBuffer();
        fs.writeFileSync(path.join(tmpDir, `f_${i}.png`), png);
      }
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-framerate',
          '5',
          '-i',
          path.join(tmpDir, 'f_%d.png'),
          '-vcodec',
          'libwebp',
          '-lossless',
          '0',
          '-q:v',
          '80',
          '-loop',
          '0',
          '-an',
          outWebp,
        ],
        { timeout: 12_000 }
      );
      if (fs.existsSync(outWebp)) {
        const animBuf = fs.readFileSync(outWebp);
        if (animBuf.length > 500) {
          return { webp: this.injectWebpExif(animBuf, exifMeta), animated: true };
        }
      }
    } catch {
      // fallback estático
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {}
    }

    const staticWebp = await sharp(Buffer.from(renderSvgFrame(0))).webp({ quality: 88 }).toBuffer();
    return { webp: this.injectWebpExif(staticWebp, exifMeta), animated: false };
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
   * Converte video/GIF/WebM em figurinha animada WebP usando ffmpeg (suporta GIF8, MP4, WebM).
   */
  public async videoBufferToAnimatedWebp(
    inputBuffer: Buffer,
    exifMeta?: StickerExifMetadata
  ): Promise<Buffer | null> {
    // Se já for um WebP animado válido (RIFF...WEBP + ANIM), apenas injeta EXIF e retorna
    if (
      inputBuffer.length > 24 &&
      inputBuffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      inputBuffer.subarray(8, 12).toString('ascii') === 'WEBP' &&
      inputBuffer.includes(Buffer.from('ANIM'))
    ) {
      return this.injectWebpExif(inputBuffer, exifMeta);
    }

    const isGif = inputBuffer.length > 4 && inputBuffer.subarray(0, 4).toString('ascii') === 'GIF8';
    const isWebm = inputBuffer.length > 4 && inputBuffer[0] === 0x1a && inputBuffer[1] === 0x45;
    const ext = isGif ? 'gif' : isWebm ? 'webm' : 'mp4';

    const base = path.join(os.tmpdir(), `nexuswa-vidstk-${uuidv4()}`);
    const tmpIn = `${base}.${ext}`;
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
    const clean = (normalizeFancyUnicodeForSvg(text || 'NexusWA') || 'NexusWA').slice(0, 90);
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
          `<text x="256" y="${startY + idx * lineHeight}" text-anchor="middle" font-family="${SVG_FONT_STACK}" font-weight="${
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
   * Gera cartão visual editorial HD (1200x520) de Boas-Vindas ou Saída do Grupo com:
   * - Foto de perfil real do membro em círculo com anel luminoso (ou monograma estilizado se privada)
   * - Miniatura da foto real do grupo + fundo personalizado opcional (customBgUrl)
   * - Fontes reais Alpine/Windows + normalização anti-tofu (nunca gera quadrados □□□!)
   */
  public async generateWelcomeCardPng(params: {
    mode: 'welcome' | 'goodbye';
    memberName: string;
    memberPhone?: string | null;
    groupName: string;
    participantsCount: number;
    theme?: 'emerald' | 'cyber' | 'gold' | 'arcane' | 'minimal';
    titleText?: string;
    subtitleText?: string;
    memberAvatarBuffer?: Buffer | null;
    groupAvatarBuffer?: Buffer | null;
    customBgBuffer?: Buffer | null;
    customBgUrl?: string | null;
    presentationMinutes?: number | null;
  }): Promise<Buffer> {
    const palettes: Record<
      string,
      {
        bg1: string;
        bg2: string;
        bg3: string;
        accent: string;
        accentSoft: string;
        badgeBg: string;
        badgeText: string;
        pillBorder: string;
      }
    > = {
      emerald: {
        bg1: '#042318',
        bg2: '#07141c',
        bg3: '#05080f',
        accent: '#10b981',
        accentSoft: '#34d399',
        badgeBg: 'rgba(16,185,129,0.18)',
        badgeText: '#6ee7b7',
        pillBorder: '#10b981',
      },
      cyber: {
        bg1: '#1b1449',
        bg2: '#0c1328',
        bg3: '#050814',
        accent: '#38bdf8',
        accentSoft: '#c084fc',
        badgeBg: 'rgba(56,189,248,0.18)',
        badgeText: '#7dd3fc',
        pillBorder: '#38bdf8',
      },
      gold: {
        bg1: '#351c06',
        bg2: '#17100a',
        bg3: '#080706',
        accent: '#f59e0b',
        accentSoft: '#fde047',
        badgeBg: 'rgba(245,158,11,0.18)',
        badgeText: '#fcd34d',
        pillBorder: '#f59e0b',
      },
      arcane: {
        bg1: '#2b0f47',
        bg2: '#130c24',
        bg3: '#07050f',
        accent: '#a855f7',
        accentSoft: '#f472b6',
        badgeBg: 'rgba(168,85,247,0.22)',
        badgeText: '#e9d5ff',
        pillBorder: '#c084fc',
      },
      minimal: {
        bg1: '#18181b',
        bg2: '#111114',
        bg3: '#070709',
        accent: '#e4e4e7',
        accentSoft: '#a1a1aa',
        badgeBg: 'rgba(255,255,255,0.10)',
        badgeText: '#f4f4f5',
        pillBorder: '#52525b',
      },
    };
    const pal = palettes[params.theme || 'emerald'] || palettes.emerald;
    const isWelcome = params.mode === 'welcome';

    const cleanMemberName = formatFriendlyMemberLabel(params.memberName, params.memberPhone);
    const cleanGroupName =
      normalizeFancyUnicodeForSvg(params.groupName || 'Comunidade NexusWA').slice(0, 44) || 'Comunidade NexusWA';

    const interpolate = (tpl: string) =>
      normalizeFancyUnicodeForSvg(
        String(tpl || '')
          .replace(/\{nome\}|\{mencao\}|\{mention\}|\{usuario\}/gi, cleanMemberName)
          .replace(/\{grupo\}|\{nome_grupo\}/gi, cleanGroupName)
          .replace(/\{total_membros\}/gi, String(Math.max(1, params.participantsCount || 1)))
      );

    const rawTitle = params.titleText
      ? interpolate(params.titleText)
      : isWelcome
        ? `Bem-vindo(a), ${cleanMemberName}!`
        : `Até breve, ${cleanMemberName}`;
    const rawSub = params.subtitleText
      ? interpolate(params.subtitleText)
      : isWelcome
        ? `${cleanMemberName} acabou de chegar em ${cleanGroupName}. Sinta-se em casa!`
        : `${cleanMemberName} saiu de ${cleanGroupName}. Portas sempre abertas!`;

    const titleLines = wrapSvgLines(rawTitle || (isWelcome ? 'BEM-VINDO(A)!' : 'ATÉ BREVE!'), 28, 2);
    const subLines = wrapSvgLines(rawSub || `${cleanMemberName} • ${cleanGroupName}`, 48, 2);
    const titleFontSize = titleLines.length > 1 || rawTitle.length > 22 ? 40 : 48;

    const initials =
      cleanMemberName
        .split(/\s+/)
        .filter((w) => /[A-Za-zÀ-ÿ0-9]/.test(w))
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() || '')
        .join('') || 'NW';

    const nowBr = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date());

    // Resolve imagem de fundo personalizada se configurada (com proteção anti-SSRF)
    let bgBuffer: Buffer | null = params.customBgBuffer || null;
    if (!bgBuffer && params.customBgUrl && isSafePublicHttpUrl(params.customBgUrl)) {
      try {
        const res = await resilientFetch('welcome-card-bg', params.customBgUrl, { method: 'GET' }, { timeoutMs: 4000, retries: 0 });
        if (res.ok) {
          const b = Buffer.from(await res.arrayBuffer());
          if (b.length > 500 && b.length < 8_000_000) bgBuffer = b;
        }
      } catch {}
    }

    // Recorta avatar circular HD do membro (224x224)
    let memberCirclePng: Buffer | null = null;
    if (params.memberAvatarBuffer) {
      try {
        const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="224" height="224"><circle cx="112" cy="112" r="112" fill="#fff"/></svg>`);
        memberCirclePng = await sharp(params.memberAvatarBuffer)
          .rotate()
          .resize(224, 224, { fit: 'cover' })
          .composite([{ input: mask, blend: 'dest-in' }])
          .png()
          .toBuffer();
      } catch {}
    }

    // Recorta miniatura circular do grupo (44x44)
    let groupCirclePng: Buffer | null = null;
    if (params.groupAvatarBuffer) {
      try {
        const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44"><circle cx="22" cy="22" r="22" fill="#fff"/></svg>`);
        groupCirclePng = await sharp(params.groupAvatarBuffer)
          .rotate()
          .resize(44, 44, { fit: 'cover' })
          .composite([{ input: mask, blend: 'dest-in' }])
          .png()
          .toBuffer();
      } catch {}
    }

    const statusBadgeText = isWelcome ? 'NOVO MEMBRO' : 'DESPEDIDA';
    const presChip =
      isWelcome && params.presentationMinutes && params.presentationMinutes > 0
        ? `<rect x="622" y="408" width="248" height="44" rx="14" fill="rgba(255,255,255,0.06)" stroke="${pal.accentSoft}" stroke-opacity="0.55" stroke-width="1.5"/>
           <text x="746" y="436" text-anchor="middle" font-family="${SVG_FONT_STACK}" font-weight="700" font-size="16" fill="#f8fafc">APRESENTAÇÃO: ${Math.round(params.presentationMinutes)} MIN</text>`
        : '';

    const groupTextX = groupCirclePng ? 428 : 374;
    const titleStartY = titleLines.length > 1 ? 186 : 206;
    const subStartY = titleLines.length > 1 ? 286 : 272;

    const svgOverlay = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="520" viewBox="0 0 1200 520">
      <defs>
        <linearGradient id="cardBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${pal.bg1}" stop-opacity="${bgBuffer ? '0.82' : '1'}"/>
          <stop offset="55%" stop-color="${pal.bg2}" stop-opacity="${bgBuffer ? '0.88' : '1'}"/>
          <stop offset="100%" stop-color="${pal.bg3}" stop-opacity="${bgBuffer ? '0.94' : '1'}"/>
        </linearGradient>
        <radialGradient id="glowLeft" cx="18%" cy="46%" r="42%">
          <stop offset="0%" stop-color="${pal.accent}" stop-opacity="0.32"/>
          <stop offset="100%" stop-color="${pal.accent}" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="glowRight" cx="88%" cy="18%" r="36%">
          <stop offset="0%" stop-color="${pal.accentSoft}" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="${pal.accentSoft}" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${pal.accent}"/>
          <stop offset="100%" stop-color="${pal.accentSoft}"/>
        </linearGradient>
      </defs>

      <!-- Base + Ambient Glow -->
      <rect x="0" y="0" width="1200" height="520" rx="36" fill="url(#cardBg)"/>
      <rect x="0" y="0" width="1200" height="520" rx="36" fill="url(#glowLeft)"/>
      <rect x="0" y="0" width="1200" height="520" rx="36" fill="url(#glowRight)"/>

      <!-- Grade editorial sutil no canto direito -->
      <circle cx="1110" cy="95" r="145" fill="none" stroke="${pal.accent}" stroke-opacity="0.14" stroke-width="2"/>
      <circle cx="1110" cy="95" r="205" fill="none" stroke="${pal.accentSoft}" stroke-opacity="0.09" stroke-width="1.5"/>

      <!-- Moldura interna refinada -->
      <rect x="18" y="18" width="1164" height="484" rx="28" fill="none" stroke="${pal.accent}" stroke-opacity="0.42" stroke-width="2.5"/>
      <rect x="336" y="48" width="816" height="424" rx="24" fill="rgba(255,255,255,0.035)" stroke="rgba(255,255,255,0.09)" stroke-width="1.5"/>

      <!-- Coluna Esquerda: Avatar + Selo de Status -->
      <circle cx="184" cy="238" r="126" fill="${pal.accent}" fill-opacity="0.14"/>
      <circle cx="184" cy="238" r="118" fill="${pal.bg3}" stroke="url(#ringGrad)" stroke-width="7"/>
      ${
        !memberCirclePng
          ? `<text x="184" y="264" text-anchor="middle" font-family="${SVG_FONT_STACK}" font-weight="900" font-size="78" fill="${pal.badgeText}">${escapeHtml(
              initials
            )}</text>`
          : ''
      }
      <rect x="92" y="378" width="184" height="38" rx="19" fill="${pal.bg3}" stroke="${pal.accent}" stroke-width="2"/>
      <circle cx="116" cy="397" r="5.5" fill="${isWelcome ? pal.accentSoft : '#fb7185'}"/>
      <text x="192" y="403" text-anchor="middle" font-family="${SVG_FONT_STACK}" font-weight="800" font-size="14" letter-spacing="1.2" fill="${pal.badgeText}">${statusBadgeText}</text>

      <!-- Coluna Direita: Cabeçalho do Grupo -->
      <rect x="366" y="76" width="756" height="58" rx="16" fill="rgba(0,0,0,0.28)" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>
      ${
        groupCirclePng
          ? `<circle cx="398" cy="105" r="24" fill="none" stroke="${pal.accentSoft}" stroke-width="2"/>`
          : ''
      }
      <text x="${groupTextX}" y="112" font-family="${SVG_FONT_STACK}" font-weight="800" font-size="20" letter-spacing="1.4" fill="${pal.badgeText}">${escapeHtml(
        cleanGroupName.toUpperCase()
      )}</text>

      <!-- Título Principal com quebra automática -->
      ${titleLines
        .map(
          (line, idx) =>
            `<text x="372" y="${titleStartY + idx * (titleFontSize + 10)}" font-family="${SVG_FONT_STACK}" font-weight="900" font-size="${titleFontSize}" fill="#ffffff">${escapeHtml(
              line
            )}</text>`
        )
        .join('\n')}

      <!-- Barra de destaque -->
      <rect x="372" y="${subStartY - 30}" width="92" height="5" rx="2.5" fill="url(#ringGrad)"/>

      <!-- Subtítulo descritivo -->
      ${subLines
        .map(
          (line, idx) =>
            `<text x="372" y="${subStartY + idx * 34}" font-family="${SVG_FONT_STACK}" font-weight="500" font-size="24" fill="#d4d4d8">${escapeHtml(
              line
            )}</text>`
        )
        .join('\n')}

      <!-- Rodapé: Badges de Metadados -->
      <rect x="372" y="408" width="234" height="44" rx="14" fill="${pal.badgeBg}" stroke="${pal.pillBorder}" stroke-width="1.8"/>
      <text x="489" y="436" text-anchor="middle" font-family="${SVG_FONT_STACK}" font-weight="800" font-size="17" letter-spacing="0.8" fill="${pal.badgeText}">MEMBRO #${Math.max(
        1,
        params.participantsCount || 1
      )}</text>
      ${presChip}
      <text x="1120" y="436" text-anchor="end" font-family="${SVG_FONT_STACK}" font-weight="600" font-size="16" fill="#94a3b8">${escapeHtml(
        nowBr
      )}</text>
    </svg>`;

    const composites: Array<{ input: Buffer; top: number; left: number }> = [];
    if (bgBuffer) {
      try {
        const blurredBg = await sharp(bgBuffer)
          .rotate()
          .resize(1200, 520, { fit: 'cover' })
          .blur(4)
          .png()
          .toBuffer();
        composites.push({ input: blurredBg, top: 0, left: 0 });
      } catch {}
    }
    composites.push({ input: Buffer.from(svgOverlay), top: 0, left: 0 });
    if (memberCirclePng) {
      composites.push({ input: memberCirclePng, top: 126, left: 72 });
    }
    if (groupCirclePng) {
      composites.push({ input: groupCirclePng, top: 83, left: 376 });
    }

    return sharp({
      create: { width: 1200, height: 520, channels: 4, background: { r: 6, g: 10, b: 16, alpha: 1 } },
    })
      .composite(composites)
      .png({ quality: 92 })
      .toBuffer();
  }

  /**
   * Gera Cartão Visual Editorial HD (1200x560) de Ficha de Apresentação Aprovada do Membro!
   * Mostra foto real, nome confirmado, selo VERIFICADO, dados extraídos e resumo organizado sem bagunça.
   */
  public async generatePresentationApprovedCardPng(params: {
    memberName: string;
    memberPhone?: string | null;
    groupName: string;
    presentationText: string;
    participantsCount?: number;
    theme?: 'emerald' | 'cyber' | 'gold' | 'arcane' | 'minimal';
    memberAvatarBuffer?: Buffer | null;
    groupAvatarBuffer?: Buffer | null;
    customBgUrl?: string | null;
  }): Promise<Buffer> {
    const palettes: Record<
      string,
      { bg1: string; bg2: string; accent: string; accentSoft: string; badgeText: string }
    > = {
      emerald: { bg1: '#05281c', bg2: '#060c14', accent: '#10b981', accentSoft: '#34d399', badgeText: '#6ee7b7' },
      cyber: { bg1: '#1a1548', bg2: '#060a18', accent: '#38bdf8', accentSoft: '#c084fc', badgeText: '#7dd3fc' },
      gold: { bg1: '#361e07', bg2: '#0b0907', accent: '#f59e0b', accentSoft: '#fde047', badgeText: '#fcd34d' },
      arcane: { bg1: '#2a0f46', bg2: '#080510', accent: '#a855f7', accentSoft: '#f472b6', badgeText: '#e9d5ff' },
      minimal: { bg1: '#1c1c20', bg2: '#09090b', accent: '#e4e4e7', accentSoft: '#a1a1aa', badgeText: '#f4f4f5' },
    };
    const pal = palettes[params.theme || 'emerald'] || palettes.emerald;

    const cleanName = formatFriendlyMemberLabel(params.memberName, params.memberPhone);
    const cleanGroup =
      normalizeFancyUnicodeForSvg(params.groupName || 'Comunidade NexusWA').slice(0, 42) || 'Comunidade NexusWA';
    const rawPres = normalizeFancyUnicodeForSvg(params.presentationText || '').replace(/\r?\n+/g, ' • ');

    // Extrai chips rápidos (idade / cidade) quando presentes na apresentação
    const ageMatch = rawPres.match(/\b(1[4-9]|[2-8][0-9])\s*anos?\b/i);
    const cityMatch = rawPres.match(
      /\b(?:moro\s+em|moro\s+n[oa]|vivo\s+em|sou\s+d[eoa]|cidade\s*[:\-]?|estado\s*[:\-]?)\s+([A-ZÀ-Ýa-zà-ÿ]+(?:\s+(?!e\b|para\b|que\b|com\b|mas\b|onde\b|tenho\b|curto\b|gosto\b)[A-ZÀ-Ýa-zà-ÿ]+){0,2}(?:\s*[-/,]\s*[A-Z]{2})?)/i
    );
    const chips: string[] = [];
    if (ageMatch?.[1]) chips.push(`${ageMatch[1]} anos`);
    if (cityMatch?.[1] && cityMatch[1].length >= 3 && cityMatch[1].length <= 28) {
      chips.push(cityMatch[1].trim());
    }
    if (params.participantsCount && params.participantsCount > 0) {
      chips.push(`Membro #${params.participantsCount}`);
    }

    const summaryLines = wrapSvgLines(
      rawPres || `${cleanName} concluiu sua apresentação oficial na comunidade!`,
      48,
      4
    );
    const initials =
      cleanName
        .split(/\s+/)
        .filter((w) => /[A-Za-zÀ-ÿ0-9]/.test(w))
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() || '')
        .join('') || 'NW';

    let bgBuffer: Buffer | null = null;
    if (params.customBgUrl && isSafePublicHttpUrl(params.customBgUrl)) {
      try {
        const res = await resilientFetch('pres-card-bg', params.customBgUrl, { method: 'GET' }, { timeoutMs: 3500, retries: 0 });
        if (res.ok) {
          const b = Buffer.from(await res.arrayBuffer());
          if (b.length > 500 && b.length < 8_000_000) bgBuffer = b;
        }
      } catch {}
    }

    let memberCirclePng: Buffer | null = null;
    if (params.memberAvatarBuffer) {
      try {
        const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="212" height="212"><circle cx="106" cy="106" r="106" fill="#fff"/></svg>`);
        memberCirclePng = await sharp(params.memberAvatarBuffer)
          .rotate()
          .resize(212, 212, { fit: 'cover' })
          .composite([{ input: mask, blend: 'dest-in' }])
          .png()
          .toBuffer();
      } catch {}
    }

    let groupCirclePng: Buffer | null = null;
    if (params.groupAvatarBuffer) {
      try {
        const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="20" fill="#fff"/></svg>`);
        groupCirclePng = await sharp(params.groupAvatarBuffer)
          .rotate()
          .resize(40, 40, { fit: 'cover' })
          .composite([{ input: mask, blend: 'dest-in' }])
          .png()
          .toBuffer();
      } catch {}
    }

    const chipSvg = chips
      .slice(0, 3)
      .map((label, idx) => {
        const x = 374 + idx * 246;
        return `<rect x="${x}" y="460" width="232" height="40" rx="12" fill="rgba(255,255,255,0.06)" stroke="${pal.accent}" stroke-opacity="0.55" stroke-width="1.5"/>
          <text x="${x + 116}" y="486" text-anchor="middle" font-family="${SVG_FONT_STACK}" font-weight="700" font-size="16" fill="${pal.badgeText}">${escapeHtml(
            label.slice(0, 22)
          )}</text>`;
      })
      .join('\n');

    const svgOverlay = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="560" viewBox="0 0 1200 560">
      <defs>
        <linearGradient id="pbg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${pal.bg1}" stop-opacity="${bgBuffer ? '0.84' : '1'}"/>
          <stop offset="100%" stop-color="${pal.bg2}" stop-opacity="${bgBuffer ? '0.94' : '1'}"/>
        </linearGradient>
        <linearGradient id="pring" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${pal.accent}"/>
          <stop offset="100%" stop-color="${pal.accentSoft}"/>
        </linearGradient>
      </defs>
      <rect width="1200" height="560" rx="36" fill="url(#pbg)"/>
      <rect x="18" y="18" width="1164" height="524" rx="28" fill="none" stroke="${pal.accent}" stroke-opacity="0.48" stroke-width="2.5"/>
      <rect x="336" y="46" width="818" height="468" rx="24" fill="rgba(255,255,255,0.035)" stroke="rgba(255,255,255,0.09)" stroke-width="1.5"/>

      <!-- Coluna Esquerda -->
      <circle cx="182" cy="240" r="118" fill="${pal.accent}" fill-opacity="0.14"/>
      <circle cx="182" cy="240" r="112" fill="${pal.bg2}" stroke="url(#pring)" stroke-width="7"/>
      ${
        !memberCirclePng
          ? `<text x="182" y="266" text-anchor="middle" font-family="${SVG_FONT_STACK}" font-weight="900" font-size="74" fill="${pal.badgeText}">${escapeHtml(
              initials
            )}</text>`
          : ''
      }
      <rect x="52" y="388" width="260" height="40" rx="20" fill="rgba(16,185,129,0.16)" stroke="${pal.accent}" stroke-width="1.8"/>
      <text x="182" y="414" text-anchor="middle" font-family="${SVG_FONT_STACK}" font-weight="800" font-size="14" letter-spacing="1" fill="${pal.badgeText}">APRESENTADO(A)</text>

      <!-- Cabeçalho Grupo -->
      <text x="${groupCirclePng ? 426 : 374}" y="98" font-family="${SVG_FONT_STACK}" font-weight="800" font-size="18" letter-spacing="1.4" fill="${pal.badgeText}">FICHA OFICIAL • ${escapeHtml(
        cleanGroup.toUpperCase()
      )}</text>

      <!-- Nome do Membro -->
      <text x="374" y="162" font-family="${SVG_FONT_STACK}" font-weight="900" font-size="${
        cleanName.length > 22 ? 36 : 44
      }" fill="#ffffff">${escapeHtml(cleanName.slice(0, 34))}</text>
      <rect x="374" y="182" width="110" height="5" rx="2.5" fill="url(#pring)"/>

      <!-- Caixa da Apresentação -->
      <rect x="374" y="210" width="744" height="224" rx="20" fill="rgba(0,0,0,0.34)" stroke="rgba(255,255,255,0.10)" stroke-width="1.5"/>
      <text x="402" y="246" font-family="${SVG_FONT_STACK}" font-weight="800" font-size="14" letter-spacing="1.4" fill="${pal.accentSoft}">SOBRE O MEMBRO</text>
      ${summaryLines
        .map(
          (line, idx) =>
            `<text x="402" y="${288 + idx * 36}" font-family="${SVG_FONT_STACK}" font-weight="600" font-size="23" fill="#f4f4f5">${escapeHtml(
              line
            )}</text>`
        )
        .join('\n')}

      ${chipSvg}
    </svg>`;

    const composites: Array<{ input: Buffer; top: number; left: number }> = [];
    if (bgBuffer) {
      try {
        const blurredBg = await sharp(bgBuffer)
          .rotate()
          .resize(1200, 560, { fit: 'cover' })
          .blur(4)
          .png()
          .toBuffer();
        composites.push({ input: blurredBg, top: 0, left: 0 });
      } catch {}
    }
    composites.push({ input: Buffer.from(svgOverlay), top: 0, left: 0 });
    if (memberCirclePng) {
      composites.push({ input: memberCirclePng, top: 134, left: 76 });
    }
    const verifiedBadgeSvg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 72 72">
        <circle cx="36" cy="36" r="28" fill="${pal.accent}" stroke="${pal.bg2}" stroke-width="6"/>
        <path d="M24 36.5 L32.5 45 L49 27.5" fill="none" stroke="#04190f" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`
    );
    composites.push({ input: verifiedBadgeSvg, top: 280, left: 226 });
    if (groupCirclePng) {
      composites.push({ input: groupCirclePng, top: 71, left: 374 });
    }

    return sharp({
      create: { width: 1200, height: 560, channels: 4, background: { r: 6, g: 10, b: 16, alpha: 1 } },
    })
      .composite(composites)
      .png({ quality: 92 })
      .toBuffer();
  }
}

export const mediaStickerToolsService = new MediaStickerToolsService();
