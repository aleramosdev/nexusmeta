import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../../config/env.js';
import { resilientFetch } from '../../shared/resilience/httpResilience.js';
import { isSafePublicHttpUrl } from '../security/urlSafety.js';
import { cleanJidDigits } from './jidResolver.js';
import { sendQueue } from './sendQueue.js';

const execFileAsync = promisify(execFile);
const MAX_AUDIO_BYTES = 22 * 1024 * 1024; // 22 MB limite seguro WhatsApp áudio
const MAX_VIDEO_BYTES = 46 * 1024 * 1024; // 46 MB limite seguro WhatsApp vídeo
const PLAY_SESSION_TTL_MS = 180_000; // 3 minutos

export type SupportedDownloadPlatform =
  | 'youtube'
  | 'tiktok'
  | 'instagram'
  | 'spotify'
  | 'kwai'
  | 'x'
  | 'threads'
  | 'pinterest';

const PLATFORM_PATTERNS: Array<{ platform: SupportedDownloadPlatform; re: RegExp }> = [
  { platform: 'youtube', re: /(?:^|\.)(?:youtube\.com|youtu\.be|music\.youtube\.com)$/i },
  { platform: 'tiktok', re: /(?:^|\.)tiktok\.com$/i },
  { platform: 'instagram', re: /(?:^|\.)instagram\.com$/i },
  { platform: 'spotify', re: /(?:^|\.)spotify\.com$/i },
  { platform: 'kwai', re: /(?:^|\.)(?:kwai\.com|kwai-video\.com|k\.kwai\.com)$/i },
  { platform: 'x', re: /(?:^|\.)(?:x\.com|twitter\.com)$/i },
  { platform: 'threads', re: /(?:^|\.)threads\.(?:net|com)$/i },
  { platform: 'pinterest', re: /(?:^|\.)(?:pinterest\.com|pin\.it)$/i },
];

export interface TrackPreviewInfo {
  platform: string;
  query: string;
  url: string;
  videoId?: string;
  title: string;
  author?: string;
  durationSeconds?: number;
  durationLabel?: string;
  thumbnailUrl?: string;
}

export interface DownloadedMediaResult {
  ok: boolean;
  kind: 'audio' | 'video' | 'link_card';
  platform: string;
  url: string;
  title: string;
  author?: string;
  thumbnailUrl?: string;
  buffer?: Buffer;
  mimetype?: string;
  fileName?: string;
  reason?: string;
}

interface PendingPlayChoiceSession {
  tenantId: string;
  groupJid: string;
  senderKey: string;
  preview: TrackPreviewInfo;
  anchorMessageKey?: any;
  expiresAt: number;
}

function formatDuration(sec?: number): string | undefined {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return undefined;
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function sanitizeFileName(title: string, ext: string): string {
  const base = String(title || 'midia_nexuswa')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s\-_]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 64);
  return `${base || 'midia_nexuswa'}.${ext}`;
}

class MediaDownloadService {
  private readonly playSessions = new Map<string, PendingPlayChoiceSession>();
  private cachedCookiesFilePath: string | null = null;
  private cachedCookiesFingerprint = '';

  private getYtDlpBin(): string {
    return env.ytDlpPath || 'yt-dlp';
  }

  /**
   * Resolve um caminho REAL para --ffmpeg-location apenas quando existir no disco (evita erro fatal
   * "ffprobe and ffmpeg not found" quando FFMPEG_PATH='ffmpeg' relativo faz o yt-dlp buscar /app/ffmpeg).
   */
  public resolveFfmpegLocationForYtDlp(): string | null {
    const configured = String(env.ffmpegPath || '').trim();
    if (configured && (path.isAbsolute(configured) || configured.includes('/') || configured.includes('\\'))) {
      if (fs.existsSync(configured)) {
        try {
          const st = fs.statSync(configured);
          if (st.isDirectory()) return configured;
          const dir = path.dirname(configured);
          const probeName = process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe';
          if (fs.existsSync(path.join(dir, probeName))) return dir;
          return configured;
        } catch {}
      }
    }
    if (process.platform !== 'win32') {
      for (const dir of ['/usr/bin', '/usr/local/bin']) {
        if (fs.existsSync(path.join(dir, 'ffmpeg')) && fs.existsSync(path.join(dir, 'ffprobe'))) {
          return dir;
        }
      }
    }
    return null;
  }

  private resolveFfmpegBin(): string {
    const loc = this.resolveFfmpegLocationForYtDlp();
    if (loc) {
      try {
        if (fs.statSync(loc).isDirectory()) {
          return path.join(loc, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
        }
      } catch {}
      return loc;
    }
    return env.ffmpegPath || 'ffmpeg';
  }

  private getCookiesFileIfConfigured(): string | null {
    const b64 = String(process.env.YOUTUBE_COOKIES_B64 || '').trim();
    const rawTxt = String(process.env.YOUTUBE_COOKIES_TXT || '').trim();
    if (!b64 && !rawTxt) return null;
    const fingerprint = `${b64.length}:${b64.slice(0, 16)}:${rawTxt.length}`;
    if (
      this.cachedCookiesFilePath &&
      this.cachedCookiesFingerprint === fingerprint &&
      fs.existsSync(this.cachedCookiesFilePath)
    ) {
      return this.cachedCookiesFilePath;
    }
    try {
      let content = b64 ? Buffer.from(b64, 'base64').toString('utf-8') : rawTxt;
      content = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
      if (!content) return null;
      if (!content.startsWith('# Netscape HTTP Cookie File')) {
        content = `# Netscape HTTP Cookie File\n${content}`;
      }
      const p = path.join(os.tmpdir(), 'nexuswa-yt-cookies.txt');
      fs.writeFileSync(p, `${content}\n`, { mode: 0o600 });
      this.cachedCookiesFilePath = p;
      this.cachedCookiesFingerprint = fingerprint;
      const validLines = content.split('\n').filter((l) => l && !l.startsWith('#') && l.includes('\t')).length;
      console.log(`[MediaDownloadService] Cookies YouTube carregados (${validLines} entradas válidas).`);
      return p;
    } catch {
      return null;
    }
  }

  private sessionKey(tenantId: string, groupJid: string, senderJid: string): string {
    const norm = cleanJidDigits(senderJid) || String(senderJid || '').trim().toLowerCase();
    return `${tenantId}:${groupJid}:${norm}`;
  }

  public normalizePlayChoiceToken(rawText: string): string {
    return String(rawText || '')
      .replace(/[\uFE0F\u20E3]/g, '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/^(?:opcao|op|numero|num|#)\s*/i, '')
      .replace(/[.)\-:]+$/g, '')
      .trim();
  }

  public looksLikePlayChoice(rawText: string): boolean {
    const c = this.normalizePlayChoiceToken(rawText);
    return /^(?:0|1|2|mp3|audio|musica|som|video|mp4|clipe|cancelar|sair)$/.test(c);
  }

  public hasPendingPlaySession(tenantId: string, groupJid: string, senderJid: string): boolean {
    const key = this.sessionKey(tenantId, groupJid, senderJid);
    const s = this.playSessions.get(key);
    if (!s) return false;
    if (Date.now() > s.expiresAt) {
      this.playSessions.delete(key);
      return false;
    }
    return true;
  }

  public createPlayChoiceSession(params: {
    tenantId: string;
    groupJid: string;
    senderJid: string;
    preview: TrackPreviewInfo;
    anchorMessageKey?: any;
  }): void {
    const key = this.sessionKey(params.tenantId, params.groupJid, params.senderJid);
    this.playSessions.set(key, {
      tenantId: params.tenantId,
      groupJid: params.groupJid,
      senderKey: key,
      preview: params.preview,
      anchorMessageKey: params.anchorMessageKey,
      expiresAt: Date.now() + PLAY_SESSION_TTL_MS,
    });
    if (this.playSessions.size > 2000) this.playSessions.clear();
  }

  public setPlaySessionAnchorKey(
    tenantId: string,
    groupJid: string,
    senderJid: string,
    anchorMessageKey: any
  ): void {
    const key = this.sessionKey(tenantId, groupJid, senderJid);
    const session = this.playSessions.get(key);
    if (session && anchorMessageKey?.id) {
      session.anchorMessageKey = anchorMessageKey;
    }
  }

  public async tryHandlePendingPlayChoice(params: {
    tenantId: string;
    instanceId: string;
    sock: any;
    groupJid: string;
    msg: any;
    senderJid: string;
    text: string;
    botIsAdmin?: boolean;
  }): Promise<boolean> {
    const key = this.sessionKey(params.tenantId, params.groupJid, params.senderJid);
    const session = this.playSessions.get(key);
    if (!session) return false;
    if (Date.now() > session.expiresAt) {
      this.playSessions.delete(key);
      return false;
    }

    const clean = this.normalizePlayChoiceToken(params.text);
    if (!this.looksLikePlayChoice(clean)) return false;

    this.playSessions.delete(key);

    // Limpa a resposta curta do usuário ("1", "2", "0") quando possível para evitar poluição no grupo
    if (params.msg?.key?.id && (params.botIsAdmin || params.msg?.key?.fromMe)) {
      await params.sock.sendMessage(params.groupJid, { delete: params.msg.key }).catch(() => {});
    }

    if (clean === '0' || clean === 'cancelar' || clean === 'sair') {
      await sendQueue.editOrSendText(
        params.instanceId,
        params.sock,
        params.groupJid,
        '❌ Download cancelado.',
        {
          editKey: session.anchorMessageKey,
          quoted: session.anchorMessageKey ? undefined : params.msg,
          tenantId: params.tenantId,
        }
      );
      return true;
    }

    const mode: 'audio' | 'video' =
      clean === '1' || clean === 'mp3' || clean === 'audio' || clean === 'musica' || clean === 'som'
        ? 'audio'
        : 'video';

    // Edita a própria mensagem de escolha para "Baixando..." (zero mensagem extra!)
    const statusRes = await sendQueue.editOrSendText(
      params.instanceId,
      params.sock,
      params.groupJid,
      mode === 'audio'
        ? `⏳ Baixando *Áudio (MP3)* de *${session.preview.title}*...\n_Aguarde alguns segundos._`
        : `⏳ Baixando *Vídeo (MP4)* de *${session.preview.title}*...\n_Aguarde alguns segundos._`,
      {
        editKey: session.anchorMessageKey,
        quoted: session.anchorMessageKey ? undefined : params.msg,
        tenantId: params.tenantId,
      }
    );
    const activeStatusKey = statusRes?.key || session.anchorMessageKey;

    const dl = await this.downloadMedia(session.preview.url || session.preview.query, mode);
    await this.deliverDownloadToChat({
      tenantId: params.tenantId,
      instanceId: params.instanceId,
      sock: params.sock,
      groupJid: params.groupJid,
      msg: params.msg,
      dl,
      requestedMode: mode,
      statusEditKey: activeStatusKey,
    });
    return true;
  }

  public async deliverDownloadToChat(params: {
    tenantId: string;
    instanceId: string;
    sock: any;
    groupJid: string;
    msg: any;
    dl: DownloadedMediaResult;
    requestedMode: 'audio' | 'video' | 'auto';
    statusEditKey?: any;
  }): Promise<void> {
    const { tenantId, instanceId, sock, groupJid, msg, dl, requestedMode, statusEditKey } = params;
    if (!dl.ok) {
      await sendQueue.editOrSendText(
        instanceId,
        sock,
        groupJid,
        `❌ Não consegui baixar esta mídia: ${dl.reason || 'falha inesperada.'}`,
        { editKey: statusEditKey, quoted: statusEditKey ? undefined : msg, tenantId }
      );
      return;
    }

    if (dl.buffer && dl.kind === 'audio') {
      await sendQueue.enqueue(
        instanceId,
        async () => {
          await sock.sendPresenceUpdate?.('recording', groupJid).catch(() => {});
          await sock.sendMessage(
            groupJid,
            {
              audio: dl.buffer!,
              mimetype: dl.mimetype || 'audio/mpeg',
              fileName: dl.fileName || sanitizeFileName(dl.title, 'mp3'),
              ptt: false,
            },
            { quoted: statusEditKey ? undefined : msg }
          );
        },
        { tenantId }
      );
      if (statusEditKey?.id) {
        await sendQueue
          .editOrSendText(
            instanceId,
            sock,
            groupJid,
            `✅ *Áudio (MP3) enviado!* — ${dl.title}${dl.author ? ` (${dl.author})` : ''}`,
            { editKey: statusEditKey, tenantId }
          )
          .catch(() => {});
      }
      return;
    }

    if (dl.buffer && dl.kind === 'video') {
      await sendQueue.enqueue(
        instanceId,
        async () => {
          await sock.sendPresenceUpdate?.('composing', groupJid).catch(() => {});
          await sock.sendMessage(
            groupJid,
            {
              video: dl.buffer!,
              mimetype: dl.mimetype || 'video/mp4',
              fileName: dl.fileName || sanitizeFileName(dl.title, 'mp4'),
              caption: `🎬 *${dl.title}*${dl.author ? `\n👤 ${dl.author}` : ''}`,
            },
            { quoted: statusEditKey ? undefined : msg }
          );
        },
        { tenantId }
      );
      if (statusEditKey?.id) {
        await sendQueue
          .editOrSendText(
            instanceId,
            sock,
            groupJid,
            `✅ *Vídeo (MP4) enviado!* — ${dl.title}${dl.author ? ` (${dl.author})` : ''}`,
            { editKey: statusEditKey, tenantId }
          )
          .catch(() => {});
      }
      return;
    }

    await sendQueue.editOrSendText(
      instanceId,
      sock,
      groupJid,
      `⚠️ Não consegui concluir o download direto em ${requestedMode === 'audio' ? 'MP3' : 'MP4'} neste momento${
        dl.reason ? ` (${dl.reason})` : ''
      }.\n\n🎵 *${dl.title}*${dl.author ? `\n👤 ${dl.author}` : ''}\n🔗 Link direto: ${dl.url}`,
      { editKey: statusEditKey, quoted: statusEditKey ? undefined : msg, tenantId }
    );
  }

  public detectPlatformFromUrl(rawUrl: string): { platform: SupportedDownloadPlatform; url: string } | null {
    const cleanUrl = String(rawUrl || '').trim();
    if (!isSafePublicHttpUrl(cleanUrl)) return null;
    try {
      const parsed = new URL(cleanUrl);
      const host = parsed.hostname.toLowerCase();
      for (const item of PLATFORM_PATTERNS) {
        if (item.re.test(host)) {
          return { platform: item.platform, url: parsed.toString() };
        }
      }
    } catch {}
    return null;
  }

  public extractMediaUrlFromText(
    text: string,
    enabledPlatforms?: string[]
  ): { platform: SupportedDownloadPlatform; url: string } | null {
    const matches = String(text || '').match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi);
    if (!matches?.length) return null;
    const allowedSet =
      Array.isArray(enabledPlatforms) && enabledPlatforms.length > 0
        ? new Set(enabledPlatforms.map((p) => p.toLowerCase().trim()))
        : null;

    for (const candidate of matches) {
      const cleaned = candidate.replace(/[.,!?;:)\]]+$/, '');
      const detected = this.detectPlatformFromUrl(cleaned);
      if (!detected) continue;
      if (allowedSet && !allowedSet.has(detected.platform)) continue;
      return detected;
    }
    return null;
  }

  /**
   * Resolve metadados rápidos (título, canal, duração, URL canônica e thumbnail) para exibir escolha 1=MP3 / 2=Vídeo.
   */
  public async resolveTrackPreview(urlOrQuery: string): Promise<TrackPreviewInfo> {
    const raw = String(urlOrQuery || '').trim();
    const isUrl = /^https?:\/\//i.test(raw);
    const detected = isUrl ? this.detectPlatformFromUrl(raw) : null;
    const platform = detected?.platform || (isUrl ? 'web' : 'youtube');
    const target = isUrl ? raw : `ytsearch1:${raw}`;

    // Camada 0 (ultrarrápida < 500ms): para busca por texto no YouTube, resolve prévia via HTML antes de acionar yt-dlp
    if (!isUrl && platform === 'youtube') {
      const ytHit = await this.searchYoutubeHtmlLight(raw);
      if (ytHit) return ytHit;
    }

    // Camada 1: yt-dlp --dump-single-json (para URLs diretas ou se busca leve falhar)
    try {
      const cookiesFile = this.getCookiesFileIfConfigured();
      const args = [
        '--dump-single-json',
        '--no-playlist',
        '--skip-download',
        '--no-warnings',
        '--socket-timeout',
        '12',
        '--js-runtimes',
        'node',
        '--extractor-args',
        cookiesFile ? 'youtube:player_client=web,tv,mweb' : 'youtube:player_client=android_vr,ios,tv_embedded,web',
        ...(cookiesFile ? ['--cookies', cookiesFile] : []),
        ...(process.env.YT_DLP_PROXY ? ['--proxy', process.env.YT_DLP_PROXY] : []),
        target,
      ];
      const { stdout } = await execFileAsync(this.getYtDlpBin(), args, {
        timeout: 18_000,
        maxBuffer: 4 * 1024 * 1024,
      });
      const parsed = JSON.parse(String(stdout || '{}'));
      const entry = Array.isArray(parsed?.entries) && parsed.entries[0] ? parsed.entries[0] : parsed;
      if (entry && (entry.title || entry.webpage_url || entry.id)) {
        const videoId = entry.id ? String(entry.id) : undefined;
        const resolvedUrl =
          entry.webpage_url ||
          (videoId && platform === 'youtube' ? `https://www.youtube.com/watch?v=${videoId}` : raw);
        const durSec = Number(entry.duration || 0) || undefined;
        return {
          platform,
          query: raw,
          url: String(resolvedUrl),
          videoId,
          title: String(entry.title || raw).trim(),
          author: entry.uploader || entry.channel || entry.artist || undefined,
          durationSeconds: durSec,
          durationLabel: formatDuration(durSec),
          thumbnailUrl:
            entry.thumbnail && isSafePublicHttpUrl(String(entry.thumbnail)) ? String(entry.thumbnail) : undefined,
        };
      }
    } catch {}

    // Camada 2: Scraping leve do YouTube Search (0-binário) para busca por texto
    if (!isUrl) {
      const ytHit = await this.searchYoutubeHtmlLight(raw);
      if (ytHit) return ytHit;
    }

    // Camada 3: oEmbed / OpenGraph se for URL
    if (isUrl && isSafePublicHttpUrl(raw)) {
      const meta = await this.fetchOembedMetadata(raw, platform);
      return {
        platform,
        query: raw,
        url: raw,
        title: meta.title || raw,
        author: meta.author,
        thumbnailUrl: meta.thumbnailUrl,
      };
    }

    return {
      platform,
      query: raw,
      url: isUrl ? raw : `https://www.youtube.com/results?search_query=${encodeURIComponent(raw)}`,
      title: raw,
    };
  }

  private async searchYoutubeHtmlLight(query: string): Promise<TrackPreviewInfo | null> {
    try {
      const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
      const res = await resilientFetch(
        'yt-html-search',
        url,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
          },
        },
        { timeoutMs: 8000, retries: 0 }
      );
      if (!res.ok) return null;
      const html = await res.text();
      const idMatch = html.match(/"videoRenderer":\{"videoId":"([A-Za-z0-9_-]{11})"/);
      if (!idMatch?.[1]) return null;
      const videoId = idMatch[1];
      const snippet = html.slice(idMatch.index || 0, (idMatch.index || 0) + 3200);
      const titleMatch = snippet.match(/"title":\{"runs":\[\{"text":"([^"]{2,160})"/);
      const authorMatch = snippet.match(/"ownerText":\{"runs":\[\{"text":"([^"]{2,100})"/);
      const durMatch = snippet.match(/"lengthText":\{[^}]*"simpleText":"([0-9:]+)"/);

      const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
      const unesc = (s?: string) => (s ? s.replace(/\\u0026/g, '&').replace(/\\"/g, '"') : undefined);
      return {
        platform: 'youtube',
        query,
        url: watchUrl,
        videoId,
        title: unesc(titleMatch?.[1]) || query,
        author: unesc(authorMatch?.[1]),
        durationLabel: durMatch?.[1],
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      };
    } catch {
      return null;
    }
  }

  private async tryYtDlpDownload(
    target: string,
    mode: 'audio' | 'video' | 'auto'
  ): Promise<{ buffer: Buffer; ext: string; title: string } | { error: string }> {
    const wantsAudio = mode === 'audio';
    const maxBytes = wantsAudio ? MAX_AUDIO_BYTES : MAX_VIDEO_BYTES;
    const cookiesFile = this.getCookiesFileIfConfigured();
    const proxy = String(process.env.YT_DLP_PROXY || '').trim();

    // Quando cookies estão configurados, prioriza clients que aceitam cookies (android_vr/ios ignoram cookies no yt-dlp!)
    const clientStrategies = cookiesFile
      ? ['youtube:player_client=web,tv,mweb', 'youtube:player_client=web_safari,default,-android_vr']
      : ['youtube:player_client=android_vr,ios,tv_embedded', 'youtube:player_client=mweb,web_safari,web'];

    let lastErr = 'yt-dlp indisponível ou bloqueado.';

    for (const extractorArgs of clientStrategies) {
      const tmpBase = path.join(os.tmpdir(), `nexuswa-dl-${uuidv4()}`);
      const outTpl = `${tmpBase}.%(ext)s`;
      const formatArgs = wantsAudio
        ? [
            '-f',
            'bestaudio[filesize<25M]/bestaudio/best',
            '-x',
            '--audio-format',
            'mp3',
            '--audio-quality',
            '128K',
          ]
        : [
            '-f',
            'best[ext=mp4][vcodec^=avc1][height<=480]/bestvideo[height<=480][vcodec^=avc1]+bestaudio[acodec^=mp4a]/bestvideo[height<=480][ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4][height<=480]/best[height<=480]/best[filesize<46M]/best',
            '--merge-output-format',
            'mp4',
          ];

      const ffmpegLoc = this.resolveFfmpegLocationForYtDlp();
      const args = [
        '--no-playlist',
        '--no-part',
        '--socket-timeout',
        '18',
        '--retries',
        '2',
        '--no-exec',
        '--no-warnings',
        '--js-runtimes',
        'node',
        '--extractor-args',
        extractorArgs,
        ...(ffmpegLoc ? ['--ffmpeg-location', ffmpegLoc] : []),
        '--print',
        'after_move:title',
        ...(cookiesFile ? ['--cookies', cookiesFile] : []),
        ...(proxy ? ['--proxy', proxy] : []),
        ...formatArgs,
        '-o',
        outTpl,
        target,
      ];

      try {
        const { stdout } = await execFileAsync(this.getYtDlpBin(), args, {
          timeout: 95_000,
          maxBuffer: 4 * 1024 * 1024,
        });
        const dir = path.dirname(tmpBase);
        const prefix = path.basename(tmpBase);
        const produced = fs
          .readdirSync(dir)
          .filter((f) => f.startsWith(`${prefix}.`) && !f.endsWith('.part') && !f.endsWith('.ytdl'));
        if (!produced.length) {
          lastErr = 'Nenhum arquivo gerado pelo yt-dlp.';
          continue;
        }

        const filePath = path.join(dir, produced[0]);
        try {
          const stat = fs.statSync(filePath);
          if (stat.size <= 0) {
            lastErr = 'Arquivo baixado veio vazio.';
            continue;
          }
          if (stat.size > maxBytes) {
            lastErr = `Arquivo excedeu o limite seguro do WhatsApp (${Math.round(stat.size / 1024 / 1024)} MB).`;
            continue;
          }
          const buffer = fs.readFileSync(filePath);
          const ext = path.extname(filePath).replace('.', '').toLowerCase() || (wantsAudio ? 'mp3' : 'mp4');
          const title = String(stdout || '').trim().split(/\r?\n/).filter(Boolean).pop() || 'Mídia NexusWA';
          return { buffer, ext, title };
        } finally {
          for (const f of produced) {
            try {
              fs.unlinkSync(path.join(dir, f));
            } catch {}
          }
        }
      } catch (err: any) {
        const stderr = String(err?.stderr || err?.message || '').trim();
        lastErr = stderr
          .split(/\r?\n/)
          .filter((l) => l.includes('ERROR:') || l.includes('Sign in') || l.includes('ENOENT') || l.trim())
          .slice(-2)
          .join(' ')
          .slice(0, 220);
        if (stderr.includes('ENOENT')) {
          console.warn(`[MediaDownloadService] Binário yt-dlp não encontrado: ${lastErr}`);
          break;
        }
        console.warn(`[MediaDownloadService] Tentativa yt-dlp (${extractorArgs}) falhou: ${lastErr}`);
      }
    }

    return { error: lastErr };
  }

  /**
   * Fallback leve via API pública Cobalt/Piped (quando configurada ou quando YouTube bloqueia IP de datacenter).
   */
  private async tryFallbackStreamApi(
    videoUrl: string,
    mode: 'audio' | 'video'
  ): Promise<{ buffer: Buffer; ext: string; title?: string } | null> {
    const customCobalt = String(process.env.MEDIA_FALLBACK_API_URL || '').trim();
    if (customCobalt && isSafePublicHttpUrl(customCobalt)) {
      try {
        const res = await resilientFetch(
          'cobalt-fallback',
          customCobalt,
          {
            method: 'POST',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url: videoUrl,
              downloadMode: mode === 'audio' ? 'audio' : 'auto',
              audioFormat: 'mp3',
              videoQuality: '480',
            }),
          },
          { timeoutMs: 15_000, retries: 0 }
        );
        if (res.ok) {
          const json: any = await res.json();
          const dlUrl = String(json?.url || '');
          if (dlUrl && isSafePublicHttpUrl(dlUrl)) {
            const mediaRes = await resilientFetch('cobalt-media', dlUrl, {}, { timeoutMs: 30_000, retries: 0 });
            if (mediaRes.ok) {
              const buf = Buffer.from(await mediaRes.arrayBuffer());
              const cap = mode === 'audio' ? MAX_AUDIO_BYTES : MAX_VIDEO_BYTES;
              if (buf.length > 1024 && buf.length <= cap) {
                return { buffer: buf, ext: mode === 'audio' ? 'mp3' : 'mp4', title: json?.filename };
              }
            }
          }
        }
      } catch {}
    }

    // Fallback Piped (apenas se URL for YouTube com videoId válido)
    const idMatch = videoUrl.match(/(?:v=|youtu\.be\/|shorts\/)([A-Za-z0-9_-]{11})/);
    if (!idMatch?.[1]) return null;
    const videoId = idMatch[1];
    const pipedHosts = ['https://pipedapi.kavin.rocks', 'https://pipedapi.adminforge.de'];

    for (const host of pipedHosts) {
      try {
        const res = await resilientFetch(
          'piped-streams',
          `${host}/streams/${videoId}`,
          { headers: { Accept: 'application/json', 'User-Agent': 'NexusWA-Bot/2.0' } },
          { timeoutMs: 10_000, retries: 0 }
        );
        if (!res.ok) continue;
        const data: any = await res.json();
        const streams = mode === 'audio' ? data?.audioStreams || [] : data?.videoStreams || [];
        const picked =
          mode === 'audio'
            ? streams.find((s: any) => String(s?.mimeType || '').includes('audio/mp4')) || streams[0]
            : streams.find((s: any) => !s?.videoOnly && String(s?.mimeType || '').includes('video/mp4')) ||
              streams.find((s: any) => !s?.videoOnly);
        const streamUrl = String(picked?.url || '');
        if (!streamUrl || !isSafePublicHttpUrl(streamUrl)) continue;

        const mediaRes = await resilientFetch('piped-download', streamUrl, {}, { timeoutMs: 35_000, retries: 0 });
        if (!mediaRes.ok) continue;
        const rawBuf = Buffer.from(await mediaRes.arrayBuffer());
        const cap = mode === 'audio' ? MAX_AUDIO_BYTES : MAX_VIDEO_BYTES;
        if (rawBuf.length < 1024 || rawBuf.length > cap) continue;

        if (mode === 'audio') {
          const mp3Buf = await this.transcodeBufferToMp3(rawBuf);
          return { buffer: mp3Buf || rawBuf, ext: mp3Buf ? 'mp3' : 'm4a', title: data?.title };
        }
        return { buffer: rawBuf, ext: 'mp4', title: data?.title };
      } catch {}
    }
    return null;
  }

  private async transcodeBufferToMp3(inputBuffer: Buffer): Promise<Buffer | null> {
    const base = path.join(os.tmpdir(), `nexuswa-mp3-${uuidv4()}`);
    const tmpIn = `${base}.in`;
    const tmpOut = `${base}.mp3`;
    try {
      fs.writeFileSync(tmpIn, inputBuffer);
      await execFileAsync(
        this.resolveFfmpegBin(),
        ['-y', '-i', tmpIn, '-vn', '-acodec', 'libmp3lame', '-b:a', '128k', tmpOut],
        { timeout: 30_000 }
      );
      if (fs.existsSync(tmpOut)) {
        const out = fs.readFileSync(tmpOut);
        if (out.length > 512 && out.length <= MAX_AUDIO_BYTES) return out;
      }
      return null;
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

  private async fetchOembedMetadata(
    url: string,
    platform: string
  ): Promise<{ title?: string; author?: string; thumbnailUrl?: string }> {
    const oembedMap: Record<string, string> = {
      youtube: `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`,
      spotify: `https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`,
      tiktok: `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`,
    };
    const endpoint = oembedMap[platform];
    if (endpoint) {
      try {
        const res = await resilientFetch(
          `oembed-${platform}`,
          endpoint,
          { headers: { Accept: 'application/json' } },
          { timeoutMs: 6000, retries: 0 }
        );
        if (res.ok) {
          const data: any = await res.json();
          if (data?.title) {
            return {
              title: String(data.title),
              author: data.author_name ? String(data.author_name) : undefined,
              thumbnailUrl: data.thumbnail_url ? String(data.thumbnail_url) : undefined,
            };
          }
        }
      } catch {}
    }

    if (isSafePublicHttpUrl(url)) {
      try {
        const res = await resilientFetch(
          `og-${platform}`,
          url,
          {
            redirect: 'manual',
            headers: {
              'User-Agent': 'Mozilla/5.0 (compatible; NexusWABot/1.0)',
              Accept: 'text/html',
            },
          },
          { timeoutMs: 5000, retries: 0 }
        );
        if (res.ok && String(res.headers.get('content-type') || '').includes('text/html')) {
          const html = (await res.text()).slice(0, 48_000);
          const ogTitle =
            html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
            html.match(/<title>([^<]+)<\/title>/i)?.[1];
          const ogImage = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1];
          if (ogTitle) {
            return {
              title: ogTitle.trim().slice(0, 180),
              thumbnailUrl: ogImage && isSafePublicHttpUrl(ogImage) ? ogImage : undefined,
            };
          }
        }
      } catch {}
    }

    return {};
  }

  public async downloadMedia(
    urlOrQuery: string,
    mode: 'audio' | 'video' | 'auto' = 'auto'
  ): Promise<DownloadedMediaResult> {
    const raw = String(urlOrQuery || '').trim();
    const isUrl = /^https?:\/\//i.test(raw);

    if (isUrl && !isSafePublicHttpUrl(raw)) {
      return {
        ok: false,
        kind: 'link_card',
        platform: 'blocked',
        url: raw,
        title: 'URL bloqueada por segurança (anti-SSRF)',
        reason: 'A URL informada aponta para endereço privado ou inválido.',
      };
    }

    const detected = isUrl ? this.detectPlatformFromUrl(raw) : null;
    const platform = detected?.platform || (isUrl ? 'web' : 'youtube');
    const effectiveMode: 'audio' | 'video' =
      mode === 'auto' ? (platform === 'spotify' ? 'audio' : 'video') : mode;

    // Se for consulta de texto no YouTube, resolve a URL real antes para aproveitar todas as camadas de fallback
    let canonicalUrl = isUrl ? raw : `https://www.youtube.com/results?search_query=${encodeURIComponent(raw)}`;
    let resolvedTitle = raw;
    let resolvedAuthor: string | undefined;
    let resolvedThumb: string | undefined;

    if (!isUrl && platform === 'youtube') {
      const preview = await this.searchYoutubeHtmlLight(raw);
      if (preview?.url) {
        canonicalUrl = preview.url;
        resolvedTitle = preview.title || raw;
        resolvedAuthor = preview.author;
        resolvedThumb = preview.thumbnailUrl;
      }
    }

    const ytdlpTarget =
      platform === 'spotify'
        ? `ytsearch1:${raw}`
        : /^https?:\/\/(www\.)?youtube\.com\/watch/i.test(canonicalUrl)
          ? canonicalUrl
          : isUrl
            ? raw
            : `ytsearch1:${raw}`;

    // Camada 1: yt-dlp atualizado com rotação de clients
    const ytdlpResult = await this.tryYtDlpDownload(ytdlpTarget, effectiveMode);
    if ('buffer' in ytdlpResult) {
      const isAudio = ['mp3', 'm4a', 'ogg', 'opus', 'wav'].includes(ytdlpResult.ext);
      return {
        ok: true,
        kind: isAudio ? 'audio' : 'video',
        platform,
        url: canonicalUrl,
        title: ytdlpResult.title || resolvedTitle,
        author: resolvedAuthor,
        thumbnailUrl: resolvedThumb,
        buffer: ytdlpResult.buffer,
        mimetype: isAudio ? 'audio/mpeg' : 'video/mp4',
        fileName: sanitizeFileName(ytdlpResult.title || resolvedTitle, ytdlpResult.ext),
      };
    }

    // Camada 2: Fallback Piped / Cobalt se for vídeo do YouTube
    if (platform === 'youtube' && /^https?:\/\//i.test(canonicalUrl)) {
      const fb = await this.tryFallbackStreamApi(canonicalUrl, effectiveMode);
      if (fb?.buffer) {
        const isAudio = ['mp3', 'm4a', 'ogg', 'opus'].includes(fb.ext);
        const title = fb.title || resolvedTitle;
        return {
          ok: true,
          kind: isAudio ? 'audio' : 'video',
          platform,
          url: canonicalUrl,
          title,
          author: resolvedAuthor,
          thumbnailUrl: resolvedThumb,
          buffer: fb.buffer,
          mimetype: isAudio ? 'audio/mpeg' : 'video/mp4',
          fileName: sanitizeFileName(title, fb.ext),
        };
      }
    }

    // Camada 3: Fallback elegante com metadados + motivo claro
    const meta = isUrl ? await this.fetchOembedMetadata(raw, platform) : {};
    return {
      ok: true,
      kind: 'link_card',
      platform,
      url: canonicalUrl,
      title: meta.title || resolvedTitle || (isUrl ? `Conteúdo (${platform.toUpperCase()})` : raw),
      author: meta.author || resolvedAuthor,
      thumbnailUrl: meta.thumbnailUrl || resolvedThumb,
      reason: ytdlpResult.error,
    };
  }

  public async fetchLyrics(query: string): Promise<{
    found: boolean;
    title?: string;
    artist?: string;
    lyrics?: string;
    fallbackUrl: string;
  }> {
    const clean = String(query || '').trim();
    const fallbackUrl = `https://www.letras.mus.br/?q=${encodeURIComponent(clean)}`;
    if (!clean) return { found: false, fallbackUrl };

    try {
      const res = await resilientFetch(
        'lrclib-lyrics',
        `https://lrclib.net/api/search?q=${encodeURIComponent(clean)}`,
        { headers: { 'User-Agent': 'NexusWA-Bot/1.0', Accept: 'application/json' } },
        { timeoutMs: 7000, retries: 0 }
      );
      if (res.ok) {
        const items: any = await res.json();
        const hit = Array.isArray(items)
          ? items.find((x: any) => typeof x?.plainLyrics === 'string' && x.plainLyrics.trim().length > 20)
          : null;
        if (hit) {
          return {
            found: true,
            title: String(hit.trackName || hit.name || clean),
            artist: hit.artistName ? String(hit.artistName) : undefined,
            lyrics: String(hit.plainLyrics).trim().slice(0, 2600),
            fallbackUrl,
          };
        }
      }
    } catch {}

    const dashParts = clean.split(/\s+-\s+/);
    if (dashParts.length >= 2) {
      const artist = dashParts[0].trim();
      const title = dashParts.slice(1).join(' - ').trim();
      try {
        const res = await resilientFetch(
          'lyrics-ovh',
          `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`,
          { headers: { Accept: 'application/json' } },
          { timeoutMs: 6000, retries: 0 }
        );
        if (res.ok) {
          const data: any = await res.json();
          if (typeof data?.lyrics === 'string' && data.lyrics.trim().length > 20) {
            return {
              found: true,
              title,
              artist,
              lyrics: data.lyrics.trim().slice(0, 2600),
              fallbackUrl,
            };
          }
        }
      } catch {}
    }

    return { found: false, fallbackUrl };
  }

  public async fetchSearchSummary(query: string): Promise<{
    found: boolean;
    title?: string;
    extract?: string;
    url?: string;
    wikiSearchUrl: string;
    googleUrl: string;
  }> {
    const clean = String(query || '').trim();
    const wikiSearchUrl = `https://pt.wikipedia.org/wiki/Especial:Pesquisar?search=${encodeURIComponent(clean)}`;
    const googleUrl = `https://www.google.com/search?q=${encodeURIComponent(clean)}`;
    if (!clean) return { found: false, wikiSearchUrl, googleUrl };

    try {
      const searchRes = await resilientFetch(
        'wikipedia-search',
        `https://pt.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(clean)}&limit=1&namespace=0&format=json`,
        { headers: { 'User-Agent': 'NexusWA-Bot/1.0', Accept: 'application/json' } },
        { timeoutMs: 6000, retries: 0 }
      );
      if (searchRes.ok) {
        const arr: any = await searchRes.json();
        const bestTitle = Array.isArray(arr?.[1]) ? String(arr[1][0] || '').trim() : '';
        const bestUrl = Array.isArray(arr?.[3]) ? String(arr[3][0] || '').trim() : '';
        if (bestTitle) {
          const sumRes = await resilientFetch(
            'wikipedia-summary',
            `https://pt.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(bestTitle)}`,
            { headers: { 'User-Agent': 'NexusWA-Bot/1.0', Accept: 'application/json' } },
            { timeoutMs: 6000, retries: 0 }
          );
          if (sumRes.ok) {
            const sum: any = await sumRes.json();
            if (sum?.extract) {
              return {
                found: true,
                title: String(sum.title || bestTitle),
                extract: String(sum.extract).trim().slice(0, 1200),
                url: sum?.content_urls?.desktop?.page || bestUrl || wikiSearchUrl,
                wikiSearchUrl,
                googleUrl,
              };
            }
          }
        }
      }
    } catch {}

    return { found: false, wikiSearchUrl, googleUrl };
  }

  /**
   * Analisa string de tempo MM:SS ou HH:MM:SS (ex: "0:45", "1:20") para segundos.
   */
  public parseTimestampToSeconds(token?: string | null): number | null {
    const raw = String(token || '').trim();
    const m = raw.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const h = m[1] ? Number(m[1]) : 0;
    const min = Number(m[2]);
    const sec = Number(m[3]);
    if (min > 59 || sec > 59) return null;
    return h * 3600 + min * 60 + sec;
  }

  /**
   * Recorta um buffer de vídeo/áudio a partir de startSec (com duração maxSec) via ffmpeg.
   */
  public async trimBufferWithFfmpeg(
    buffer: Buffer,
    ext: string,
    startSec: number,
    maxSec: number
  ): Promise<Buffer> {
    if (!startSec || startSec <= 0) return buffer;
    const base = path.join(os.tmpdir(), `nexuswa-trim-${uuidv4()}`);
    const tmpIn = `${base}.in.${ext}`;
    const tmpOut = `${base}.out.${ext}`;
    try {
      fs.writeFileSync(tmpIn, buffer);
      await execFileAsync(
        this.resolveFfmpegBin(),
        ['-y', '-ss', String(startSec), '-i', tmpIn, '-t', String(maxSec), '-c', 'copy', tmpOut],
        { timeout: 20_000 }
      );
      if (fs.existsSync(tmpOut)) {
        const out = fs.readFileSync(tmpOut);
        if (out.length > 512) return out;
      }
    } catch {
      try {
        await execFileAsync(
          this.resolveFfmpegBin(),
          ['-y', '-ss', String(startSec), '-i', tmpIn, '-t', String(maxSec), tmpOut],
          { timeout: 25_000 }
        );
        if (fs.existsSync(tmpOut)) {
          const out = fs.readFileSync(tmpOut);
          if (out.length > 512) return out;
        }
      } catch {}
    } finally {
      for (const f of [tmpIn, tmpOut]) {
        try {
          if (fs.existsSync(f)) fs.unlinkSync(f);
        } catch {}
      }
    }
    return buffer;
  }

  /**
   * Resolve e baixa mídia de QUALQUER link público para criar Figurinha Falante (!fga / !saudio):
   * - YouTube / Shorts / TikTok / Instagram / Kwai / X / Threads / Pinterest
   * - Tenor / Giphy (resolve HTML para .mp4/.gif real!)
   * - URLs diretas de GIF, MP4, WebM, WebP, PNG, JPG, MP3, OGG, WAV, M4A
   */
  public async downloadMediaForTalkingSticker(
    rawUrl: string,
    options?: { startSec?: number | null }
  ): Promise<{
    ok: boolean;
    kind?: 'video' | 'gif' | 'image' | 'audio';
    buffer?: Buffer;
    thumbnailBuffer?: Buffer | null;
    title?: string;
    author?: string;
    sourceUrl: string;
    reason?: string;
  }> {
    const cleanUrl = String(rawUrl || '').trim().replace(/[.,!?;:)\]]+$/, '');
    if (!isSafePublicHttpUrl(cleanUrl)) {
      return { ok: false, sourceUrl: cleanUrl, reason: 'URL inválida ou bloqueada por segurança.' };
    }

    const startSec = options?.startSec && options.startSec > 0 ? options.startSec : 0;
    const fetchThumb = async (thumbUrl?: string): Promise<Buffer | null> => {
      if (!thumbUrl || !isSafePublicHttpUrl(thumbUrl)) return null;
      try {
        const r = await resilientFetch('stk-thumb', thumbUrl, { method: 'GET' }, { timeoutMs: 5000, retries: 0 });
        if (!r.ok) return null;
        const b = Buffer.from(await r.arrayBuffer());
        return b.length > 400 && b.length < 6_000_000 ? b : null;
      } catch {
        return null;
      }
    };

    const detectBufferKind = (buf: Buffer, contentType: string, urlPath: string): 'video' | 'gif' | 'image' | 'audio' | null => {
      const ct = contentType.toLowerCase();
      const lowPath = urlPath.toLowerCase();
      if (buf.length > 4 && buf.subarray(0, 4).toString('ascii') === 'GIF8') return 'gif';
      if (ct.includes('image/gif') || /\.gif(?:$|\?)/.test(lowPath)) return 'gif';
      if (ct.startsWith('video/') || /\.(?:mp4|webm|mov|mkv)(?:$|\?)/.test(lowPath)) return 'video';
      if (ct.startsWith('audio/') || /\.(?:mp3|ogg|opus|wav|m4a|aac)(?:$|\?)/.test(lowPath)) return 'audio';
      if (ct.startsWith('image/') || /\.(?:png|jpe?g|webp)(?:$|\?)/.test(lowPath)) {
        if (buf.length > 24 && buf.includes(Buffer.from('ANIM'))) return 'gif';
        return 'image';
      }
      return null;
    };

    const parsed = new URL(cleanUrl);
    const host = parsed.hostname.toLowerCase();
    const isTenorOrGiphy = /(?:^|\.)(?:tenor\.com|giphy\.com|gfycat\.com|imgur\.com)$/i.test(host);
    const isDirectAssetPath = /\.(?:gif|mp4|webm|webp|png|jpe?g|mp3|ogg|opus|wav|m4a)(?:$|\?)/i.test(parsed.pathname);

    // 1. Tenor / Giphy / Imgur páginas HTML -> resolve URL direta (.mp4 ou .gif) via meta og:video / og:image
    if (isTenorOrGiphy && !isDirectAssetPath) {
      try {
        const pageRes = await resilientFetch(
          'gif-page-resolve',
          cleanUrl,
          { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/128.0.0.0 Safari/537.36' } },
          { timeoutMs: 8000, retries: 0 }
        );
        if (pageRes.ok) {
          const html = await pageRes.text();
          const titleM = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
          const candidateUrls = [
            ...(html.match(/https?:\/\/media\d?\.tenor\.com\/[^\s"'<>]+\.(?:mp4|gif|webp)/gi) || []),
            ...(html.match(/https?:\/\/media\d?\.giphy\.com\/media\/[^\s"'<>]+\.(?:mp4|gif|webp)/gi) || []),
            ...(html.match(/<meta[^>]+property=["']og:video(?::secure_url)?["'][^>]+content=["'](https?:\/\/[^"']+)["']/gi) || []).map(
              (tag) => tag.match(/content=["'](https?:\/\/[^"']+)["']/i)?.[1] || ''
            ),
            ...(html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["'](https?:\/\/[^"']+)["']/gi) || []).map(
              (tag) => tag.match(/content=["'](https?:\/\/[^"']+)["']/i)?.[1] || ''
            ),
          ].filter((u) => u && isSafePublicHttpUrl(u));

          for (const assetUrl of Array.from(new Set(candidateUrls)).slice(0, 4)) {
            try {
              const r = await resilientFetch('gif-asset-dl', assetUrl, {}, { timeoutMs: 15_000, retries: 0 });
              if (!r.ok) continue;
              const buf = Buffer.from(await r.arrayBuffer());
              if (buf.length < 512 || buf.length > 25 * 1024 * 1024) continue;
              const k = detectBufferKind(buf, r.headers.get('content-type') || '', assetUrl);
              if (k) {
                return {
                  ok: true,
                  kind: k,
                  buffer: buf,
                  title: titleM?.[1]?.trim() || 'GIF Animado',
                  sourceUrl: cleanUrl,
                };
              }
            } catch {}
          }
        }
      } catch {}
    }

    // 2. Link direto de arquivo (GIF, MP4, WebM, Imagem, Áudio)
    const detectedPlatform = this.detectPlatformFromUrl(cleanUrl);
    if (!detectedPlatform) {
      try {
        const directRes = await resilientFetch(
          'direct-sticker-url',
          cleanUrl,
          { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/128.0.0.0 Safari/537.36' } },
          { timeoutMs: 15_000, retries: 0 }
        );
        if (directRes.ok) {
          const ct = String(directRes.headers.get('content-type') || '').toLowerCase();
          if (!ct.includes('text/html')) {
            const buf = Buffer.from(await directRes.arrayBuffer());
            if (buf.length > 256 && buf.length <= MAX_VIDEO_BYTES) {
              const kind = detectBufferKind(buf, ct, cleanUrl);
              if (kind) {
                const trimmed =
                  startSec > 0 && (kind === 'video' || kind === 'audio')
                    ? await this.trimBufferWithFfmpeg(buf, kind === 'video' ? 'mp4' : 'mp3', startSec, 18)
                    : buf;
                return {
                  ok: true,
                  kind,
                  buffer: trimmed,
                  title: decodeURIComponent(path.basename(parsed.pathname) || 'Mídia'),
                  sourceUrl: cleanUrl,
                };
              }
            }
          }
        }
      } catch {}
    }

    // 3. Plataformas suportadas (YouTube, Shorts, TikTok, Instagram, Kwai, X, Threads, Pinterest) ou fallback yt-dlp
    const preview = await this.resolveTrackPreview(cleanUrl).catch(() => ({
      platform: detectedPlatform?.platform || 'web',
      query: cleanUrl,
      url: cleanUrl,
      title: 'Mídia Link',
      author: undefined as string | undefined,
      thumbnailUrl: undefined as string | undefined,
    }));

    // Tenta primeiro baixar vídeo (gera figurinha animada + áudio original!)
    const vidDl = await this.downloadMedia(preview.url || cleanUrl, 'video').catch(() => null);
    if (vidDl?.ok && vidDl.buffer && vidDl.kind === 'video') {
      const finalVid =
        startSec > 0 ? await this.trimBufferWithFfmpeg(vidDl.buffer, 'mp4', startSec, 18) : vidDl.buffer;
      return {
        ok: true,
        kind: 'video',
        buffer: finalVid,
        thumbnailBuffer: await fetchThumb(vidDl.thumbnailUrl || preview.thumbnailUrl),
        title: vidDl.title || preview.title,
        author: vidDl.author || preview.author,
        sourceUrl: cleanUrl,
      };
    }

    // Fallback: baixa áudio + capa/thumbnail (gera figurinha equalizador animada com capa do YouTube + áudio real!)
    const audDl = await this.downloadMedia(preview.url || cleanUrl, 'audio').catch(() => null);
    if (audDl?.ok && audDl.buffer && audDl.kind === 'audio') {
      const finalAud =
        startSec > 0 ? await this.trimBufferWithFfmpeg(audDl.buffer, 'mp3', startSec, 18) : audDl.buffer;
      return {
        ok: true,
        kind: 'audio',
        buffer: finalAud,
        thumbnailBuffer: await fetchThumb(audDl.thumbnailUrl || preview.thumbnailUrl),
        title: audDl.title || preview.title,
        author: audDl.author || preview.author,
        sourceUrl: cleanUrl,
      };
    }

    return {
      ok: false,
      sourceUrl: cleanUrl,
      reason:
        vidDl?.reason ||
        audDl?.reason ||
        'Não foi possível baixar a mídia deste link (verifique se o vídeo é público ou se o link é direto).',
    };
  }
}

export const mediaDownloadService = new MediaDownloadService();
