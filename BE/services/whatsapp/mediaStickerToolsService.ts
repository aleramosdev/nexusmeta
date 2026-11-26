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
   * Extrai trilha de áudio de um vídeo/GIF para criar Figurinha Animada Falante (!saudio em vídeo).
   */
  public async extractAudioFromVideoBuffer(
    videoBuffer: Buffer,
    maxSeconds = 15
  ): Promise<{ buffer: Buffer; mimetype: string; durationSec: number } | null> {
    const base = path.join(os.tmpdir(), `nexuswa-vidaud-${uuidv4()}`);
    const tmpIn = `${base}.mp4`;
    const tmpOut = `${base}.mp3`;
    try {
      fs.writeFileSync(tmpIn, videoBuffer);
      await execFileAsync(
        'ffmpeg',
        ['-y', '-i', tmpIn, '-t', String(maxSeconds), '-vn', '-ac', '1', '-ar', '24000', '-acodec', 'libmp3lame', '-b:a', '64k', tmpOut],
        { timeout: 15_000 }
      );
      if (!fs.existsSync(tmpOut)) return null;
      const out = fs.readFileSync(tmpOut);
      if (out.length < 512) return null;
      const { durationSec } = await this.probeAudioDurationAndWaveform(out);
      return { buffer: out, mimetype: 'audio/mpeg', durationSec };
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
   * Compacta e normaliza um áudio (máx 18s, opcionalmente com filtro de voz) para vincular a uma figurinha falante.
   */
  public async normalizeAudioForStickerLink(
    audioBuffer: Buffer,
    filter?: string
  ): Promise<{ buffer: Buffer; mimetype: string; durationSec: number; appliedFilter: string }> {
    const rawFilter = String(filter || 'normal').toLowerCase().trim();
    const filterMap: Record<string, string> = {
      esquilo: 'asetrate=44100*1.45,aresample=44100,atempo=0.9',
      grave: 'asetrate=44100*0.72,aresample=44100,atempo=1.15',
      robo: "afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75",
      rapido: 'atempo=1.35',
      lento: 'atempo=0.78',
    };
    const af = filterMap[rawFilter];

    const base = path.join(os.tmpdir(), `nexuswa-stkaud-${uuidv4()}`);
    const tmpIn = `${base}.in`;
    const tmpOut = `${base}.mp3`;
    try {
      fs.writeFileSync(tmpIn, audioBuffer);
      const ffArgs = ['-y', '-i', tmpIn, '-t', '18'];
      if (af) ffArgs.push('-af', af);
      ffArgs.push('-ac', '1', '-ar', '24000', '-acodec', 'libmp3lame', '-b:a', '64k', tmpOut);
      await execFileAsync('ffmpeg', ffArgs, { timeout: 15_000 });
      if (fs.existsSync(tmpOut)) {
        const out = fs.readFileSync(tmpOut);
        if (out.length > 256) {
          const { durationSec } = await this.probeAudioDurationAndWaveform(out);
          return {
            buffer: out,
            mimetype: 'audio/mpeg',
            durationSec,
            appliedFilter: af ? rawFilter : 'normal',
          };
        }
      }
    } catch {
      // Fallback para buffer original se ffmpeg não estiver disponível
    } finally {
      for (const f of [tmpIn, tmpOut]) {
        try {
          if (fs.existsSync(f)) fs.unlinkSync(f);
        } catch {}
      }
    }
    const { durationSec } = await this.probeAudioDurationAndWaveform(audioBuffer);
    return {
      buffer: audioBuffer.subarray(0, 320_000),
      mimetype: 'audio/mpeg',
      durationSec,
      appliedFilter: 'normal',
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
    const author = escapeHtml((params.authorName || 'Membro').slice(0, 16));
    const quoteLines = wrapSvgLines(params.captionText || 'Reenvie esta figurinha para ouvir o áudio!', 24, 3);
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
        <text x="396" y="95" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="900" letter-spacing="1" fill="#6ee7b7">ÁUDIO FALANTE</text>
        ${
          !circularAvatarPng
            ? `<circle cx="96" cy="136" r="48" fill="#10b981" fill-opacity="0.2" stroke="#34d399" stroke-width="4"/>
               <text x="96" y="152" text-anchor="middle" font-family="Arial, sans-serif" font-size="38" font-weight="900" fill="#6ee7b7">${escapeHtml(
                 (params.authorName || 'NW').slice(0, 2).toUpperCase()
               )}</text>`
            : `<circle cx="96" cy="136" r="48" fill="none" stroke="#34d399" stroke-width="4"/>`
        }
        <text x="164" y="130" font-family="Arial, sans-serif" font-size="24" font-weight="800" fill="#ffffff">${author}</text>
        <text x="164" y="160" font-family="Arial, sans-serif" font-size="16" font-weight="600" fill="#94a3b8">Nota de Voz • ${durLabel}</text>

        <circle cx="84" cy="266" r="${ringR}" fill="#10b981" fill-opacity="0.22"/>
        <circle cx="84" cy="266" r="32" fill="#10b981"/>
        <polygon points="76,251 76,281 101,266" fill="#04190f"/>
        ${barSvg}

        <rect x="44" y="330" width="424" height="104" rx="22" fill="#0f172a" fill-opacity="0.86" stroke="#1e293b" stroke-width="2"/>
        ${quoteLines
          .map(
            (l, idx) =>
              `<text x="256" y="${366 + idx * 30}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="${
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
    const clean = String(text || 'NEXUSWA').trim().slice(0, 90).toUpperCase();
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
            `<text x="256" y="${startY + li * lineHeight}" text-anchor="middle" font-family="Arial Black, Impact, Helvetica, sans-serif" font-weight="900" font-size="${fontSize}" fill="${col.fg}" stroke="#000000" stroke-width="10" paint-order="stroke">${escapeHtml(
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
