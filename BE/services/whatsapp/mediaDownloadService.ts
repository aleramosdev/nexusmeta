import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { v4 as uuidv4 } from 'uuid';
import { resilientFetch } from '../../shared/resilience/httpResilience.js';
import { isSafePublicHttpUrl } from '../security/urlSafety.js';

const execFileAsync = promisify(execFile);
const MAX_DOWNLOAD_BYTES = 24 * 1024 * 1024; // 24 MB limite seguro WhatsApp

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

class MediaDownloadService {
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

  private async tryYtDlpDownload(
    target: string,
    mode: 'audio' | 'video' | 'auto'
  ): Promise<{ buffer: Buffer; ext: string; title: string } | null> {
    const tmpBase = path.join(os.tmpdir(), `nexuswa-dl-${uuidv4()}`);
    const outTpl = `${tmpBase}.%(ext)s`;
    const wantsAudio = mode === 'audio';
    const args = [
      '--no-playlist',
      '--max-filesize',
      '24M',
      '--socket-timeout',
      '15',
      '--no-exec',
      '--no-warnings',
      '--print',
      'after_move:title',
      ...(wantsAudio
        ? ['-x', '--audio-format', 'mp3', '--audio-quality', '128K']
        : ['-f', 'mp4/best[filesize<24M]/best']),
      '-o',
      outTpl,
      target,
    ];

    try {
      const { stdout } = await execFileAsync('yt-dlp', args, { timeout: 45_000, maxBuffer: 2 * 1024 * 1024 });
      const dir = path.dirname(tmpBase);
      const prefix = path.basename(tmpBase);
      const produced = fs
        .readdirSync(dir)
        .filter((f) => f.startsWith(`${prefix}.`) && !f.endsWith('.part') && !f.endsWith('.ytdl'));
      if (!produced.length) return null;

      const filePath = path.join(dir, produced[0]);
      try {
        const stat = fs.statSync(filePath);
        if (stat.size <= 0 || stat.size > MAX_DOWNLOAD_BYTES) {
          return null;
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
    } catch {
      return null;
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

    // Fallback leve via OpenGraph HTML para IG/X/Threads/Kwai/Pinterest (protegido contra SSRF)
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
    const canonicalUrl = isUrl ? raw : `https://music.youtube.com/search?q=${encodeURIComponent(raw)}`;
    const ytdlpTarget = isUrl ? raw : `ytsearch1:${raw}`;

    const effectiveMode: 'audio' | 'video' =
      mode === 'auto' ? (platform === 'spotify' ? 'audio' : 'video') : mode;

    // Spotify e links nao-diretos nao tem stream direto pelo yt-dlp sem busca no YouTube
    const ytdlpResult =
      platform === 'spotify'
        ? await this.tryYtDlpDownload(`ytsearch1:${raw}`, 'audio')
        : await this.tryYtDlpDownload(ytdlpTarget, effectiveMode);

    if (ytdlpResult) {
      const isAudio = ['mp3', 'm4a', 'ogg', 'opus', 'wav'].includes(ytdlpResult.ext);
      return {
        ok: true,
        kind: isAudio ? 'audio' : 'video',
        platform,
        url: canonicalUrl,
        title: ytdlpResult.title,
        buffer: ytdlpResult.buffer,
        mimetype: isAudio ? 'audio/mpeg' : 'video/mp4',
        fileName: `nexuswa.${ytdlpResult.ext}`,
      };
    }

    // Fallback elegante com metadados reais oEmbed / OpenGraph (sem depender de binario externo)
    const meta = isUrl ? await this.fetchOembedMetadata(raw, platform) : {};
    return {
      ok: true,
      kind: 'link_card',
      platform,
      url: canonicalUrl,
      title: meta.title || (isUrl ? `Conteúdo (${platform.toUpperCase()})` : raw),
      author: meta.author,
      thumbnailUrl: meta.thumbnailUrl,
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

    // 1. LRCLIB (API publica gratuita sem chave)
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

    // 2. Fallback Lyrics.ovh se formato "Artista - Musica"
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
}

export const mediaDownloadService = new MediaDownloadService();
