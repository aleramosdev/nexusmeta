import {
  communityEngagementRepository,
  type PdfLibrarySourceRow,
} from '../../repositories/communityEngagementRepository.js';
import { resilientFetch } from '../../shared/resilience/httpResilience.js';
import { scoreChunkRelevance, tokenizePtBr } from '../ai/knowledgeService.js';
import { logService } from '../audit/logService.js';
import { isSafePublicHttpUrl } from '../security/urlSafety.js';
import { botSafetyGuardService } from './botSafetyGuardService.js';
import type { GroupRecord } from './groupHelper.js';
import { sendQueue } from './sendQueue.js';

export interface IndexedPdfItem {
  title: string;
  url: string;
  folderPath?: string;
  fileId?: string;
}

export interface IndexedDriveFolder {
  id: string;
  path: string;
  depth: number;
}

export interface PdfSourceIndexPayload {
  version: 2;
  items: IndexedPdfItem[];
  pendingFolders: IndexedDriveFolder[];
  scannedFoldersCount: number;
  isGoogleDrive: boolean;
}

export interface PdfSearchCandidate {
  title: string;
  url: string;
  sourceLabel: string;
  folderPath?: string;
  origin: 'preset' | 'web';
  score: number;
}

export interface PdfDownloadResult {
  found: boolean;
  origin?: 'preset' | 'web';
  title?: string;
  url?: string;
  sourceLabel?: string;
  fileName?: string;
  sizeMb?: string;
  buffer?: Buffer;
  relatedCandidates?: Array<{ title: string; sourceLabel: string }>;
  viewOnlyFallback?: {
    title: string;
    viewUrl: string;
    sourceLabel: string;
  };
  reason?: string;
}

export interface PdfIndexJobStatus {
  sourceId: string;
  running: boolean;
  scannedFolders: number;
  pendingFolders: number;
  indexedCount: number;
  percent: number;
  startedAt: string;
  updatedAt: string;
  finishedAt: string | null;
  lastError?: string | null;
}

export interface PdfCatalogPageResult {
  items: IndexedPdfItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  scannedFoldersCount: number;
  pendingFoldersCount: number;
  indexingJob: PdfIndexJobStatus | null;
}

const INDEX_TTL_MS = 24 * 3600_000; // 24 horas (reindexação profunda em background preserva tudo)
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

const NON_PDF_EXT_RE =
  /\.(?:jpe?g|png|gif|webp|bmp|svg|ico|tiff?|mp3|wav|ogg|m4a|flac|aac|mp4|mov|avi|mkv|webm|wmv|flv|zip|rar|7z|tar|gz|bz2|xz|epub|mobi|azw3?|cbz|cbr|docx?|xlsx?|pptx?|odt|ods|odp|txt|rtf|csv|json|xml|html?|css|js|ts|exe|msi|apk|dmg|iso|psd|ai|cdr|sketch|fig|ttf|otf|woff2?|url|lnk|webloc|ini|nfo|md|log|bat|sh)$/i;

export function extractGoogleDriveFolderId(rawUrl: string): string | null {
  const trimmed = String(rawUrl || '').trim();
  const folderPath = trimmed.match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?(?:mobile\/)?folders\/([A-Za-z0-9_-]{10,})/i);
  if (folderPath?.[1]) return folderPath[1];
  const embedView = trimmed.match(/drive\.google\.com\/(?:embeddedfolderview|folderview)\?[^#]*\bid=([A-Za-z0-9_-]{10,})/i);
  if (embedView?.[1]) return embedView[1];
  return null;
}

export function isGoogleDriveFolderUrl(rawUrl: string): boolean {
  return Boolean(extractGoogleDriveFolderId(rawUrl));
}

export function extractGoogleDriveFileId(rawUrl: string): string | null {
  const trimmed = String(rawUrl || '').trim();
  const driveFileMatch = trimmed.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,})/i);
  if (driveFileMatch?.[1]) return driveFileMatch[1];
  const driveOpenMatch = trimmed.match(
    /(?:drive\.google\.com\/(?:open|uc)|drive\.usercontent\.google\.com\/download)\?[^#]*\bid=([A-Za-z0-9_-]{10,})/i
  );
  if (driveOpenMatch?.[1]) return driveOpenMatch[1];
  return null;
}

export function normalizeDownloadablePdfUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  // Converte link compartilhável do Google Drive em link de download direto (suporta arquivos grandes)
  const driveFileId = extractGoogleDriveFileId(trimmed);
  if (driveFileId) {
    return `https://drive.usercontent.google.com/download?id=${driveFileId}&export=download&confirm=t`;
  }
  // Converte Google Docs / Slides / Sheets para exportação nativa em PDF
  const gDocMatch = trimmed.match(/docs\.google\.com\/document\/d\/([A-Za-z0-9_-]{10,})/i);
  if (gDocMatch?.[1]) {
    return `https://docs.google.com/document/d/${gDocMatch[1]}/export?format=pdf`;
  }
  const gSlideMatch = trimmed.match(/docs\.google\.com\/presentation\/d\/([A-Za-z0-9_-]{10,})/i);
  if (gSlideMatch?.[1]) {
    return `https://docs.google.com/presentation/d/${gSlideMatch[1]}/export/pdf`;
  }
  const gSheetMatch = trimmed.match(/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{10,})/i);
  if (gSheetMatch?.[1]) {
    return `https://docs.google.com/spreadsheets/d/${gSheetMatch[1]}/export?format=pdf`;
  }
  // Converte GitHub blob em raw download
  const ghBlobMatch = trimmed.match(/^https?:\/\/github\.com\/([^/]+\/[^/]+)\/blob\/(.+\.pdf)$/i);
  if (ghBlobMatch) {
    return `https://raw.githubusercontent.com/${ghBlobMatch[1]}/${ghBlobMatch[2]}`;
  }
  // Converte Dropbox ?dl=0 em download direto ?dl=1
  if (/^https?:\/\/(?:www\.)?dropbox\.com\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      u.searchParams.set('dl', '1');
      return u.toString();
    } catch {}
  }
  return trimmed;
}

export function isValidPdfBuffer(buf: Buffer): boolean {
  if (!Buffer.isBuffer(buf) || buf.length < 128) return false;
  // Assinatura mágica %PDF- dentro dos primeiros 64 bytes (alguns geradores inserem BOM/espaços)
  const head = buf.subarray(0, 64).toString('latin1');
  return head.includes('%PDF-');
}

export function parsePdfIndexPayload(raw: string | null | undefined): PdfSourceIndexPayload {
  const empty: PdfSourceIndexPayload = {
    version: 2,
    items: [],
    pendingFolders: [],
    scannedFoldersCount: 0,
    isGoogleDrive: false,
  };
  if (!raw) return empty;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return {
        version: 2,
        items: parsed.filter((x) => x && typeof x.url === 'string' && typeof x.title === 'string'),
        pendingFolders: [],
        scannedFoldersCount: 0,
        isGoogleDrive: false,
      };
    }
    if (parsed && typeof parsed === 'object') {
      return {
        version: 2,
        items: Array.isArray(parsed.items)
          ? parsed.items.filter((x: any) => x && typeof x.url === 'string' && typeof x.title === 'string')
          : [],
        pendingFolders: Array.isArray(parsed.pendingFolders)
          ? parsed.pendingFolders.filter((f: any) => f && typeof f.id === 'string')
          : [],
        scannedFoldersCount: Number(parsed.scannedFoldersCount || 0),
        isGoogleDrive: Boolean(parsed.isGoogleDrive),
      };
    }
  } catch {}
  return empty;
}

function sanitizePdfFilename(title: string): string {
  const clean = String(title || 'documento')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\.pdf$/i, '')
    .replace(/[^a-zA-Z0-9\s\-_]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 72);
  return `${clean || 'documento_nexuswa'}.pdf`;
}

function decodeHtmlEntities(raw: string): string {
  return String(raw || '')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const n = Number(dec);
      return Number.isFinite(n) ? String.fromCodePoint(n) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) ? String.fromCodePoint(n) : '';
    })
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanDriveTitle(raw: string): string {
  return decodeHtmlEntities(raw)
    .replace(/\s*[·\-–]\s*(?:vers[aã]o|version)\s*\d+\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeSearchText(raw: string): string {
  return String(raw || '')
    // Separa CamelCase e letras/dígitos ("ManualDeErvas2024" -> "Manual De Ervas 2024")
    .replace(/([a-zà-öø-ÿ])([A-ZÀ-ÖØ-Þ])/g, '$1 $2')
    .replace(/([A-Za-zÀ-ÖØ-öø-ÿ])(\d)/g, '$1 $2')
    .replace(/(\d)([A-Za-zÀ-ÖØ-öø-ÿ])/g, '$1 $2')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_\-./\\|()[\]{}]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Distância de Damerau-Levenshtein com saída antecipada (tolerância a erros de digitação PT-BR como "ciprano" -> "cipriano").
 */
function damerauLevenshteinDistance(a: string, b: string, maxDist = 2): number {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1;
  if (a === b) return 0;
  if (lenA === 0) return lenB;
  if (lenB === 0) return lenA;

  const dp: number[][] = Array.from({ length: lenA + 1 }, () => new Array(lenB + 1).fill(0));
  for (let i = 0; i <= lenA; i++) dp[i][0] = i;
  for (let j = 0; j <= lenB; j++) dp[0][j] = j;

  for (let i = 1; i <= lenA; i++) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= lenB; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }
  return dp[lenA][lenB];
}

function extractSearchTokens(query: string): string[] {
  const base = tokenizePtBr(query);
  if (base.length > 0) return base;
  return normalizeSearchText(query)
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

/**
 * Decodifica uma string JS entre aspas simples com escapes \xNN, \uNNNN, \', \\ (usada em window['_DRIVE_ivd']).
 */
function decodeJsSingleQuotedString(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\' || i + 1 >= raw.length) {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    if (next === 'x' && i + 3 < raw.length) {
      const code = parseInt(raw.slice(i + 2, i + 4), 16);
      if (Number.isFinite(code)) {
        out += String.fromCharCode(code);
        i += 3;
        continue;
      }
    } else if (next === 'u' && i + 5 < raw.length) {
      const code = parseInt(raw.slice(i + 2, i + 6), 16);
      if (Number.isFinite(code)) {
        out += String.fromCharCode(code);
        i += 5;
        continue;
      }
    } else if (next === 'n') {
      out += '\n';
      i += 1;
      continue;
    } else if (next === 'r') {
      out += '\r';
      i += 1;
      continue;
    } else if (next === 't') {
      out += '\t';
      i += 1;
      continue;
    } else if (next === '\\' || next === "'" || next === '"' || next === '/') {
      out += next;
      i += 1;
      continue;
    }
    out += next;
    i += 1;
  }
  return out;
}

export interface ParsedDriveEntries {
  folders: Array<{ id: string; title: string }>;
  pdfs: Array<{ id: string; title: string; url: string }>;
  isExplicitlyEmpty: boolean;
}

/**
 * Faz parse do HTML de `https://drive.google.com/embeddedfolderview?id=<ID>#list`.
 * O Google Drive já resolve automaticamente ATALHOS (shortcuts) para o ID real da pasta/arquivo destino!
 */
export function parseGoogleDriveEmbeddedHtml(html: string): ParsedDriveEntries {
  const folders: Array<{ id: string; title: string }> = [];
  const pdfs: Array<{ id: string; title: string; url: string }> = [];
  const seenFolders = new Set<string>();
  const seenFiles = new Set<string>();

  const isExplicitlyEmpty = /flip-empty-folder|esta pasta est[aá] vazia|this folder is empty/i.test(html);

  const entryParts = html.split(/<div\s+class="flip-entry"[^>]*>/i);
  for (let idx = 1; idx < entryParts.length; idx++) {
    const chunk = entryParts[idx].slice(0, 4000);
    const hrefMatch = chunk.match(/<a\s+[^>]*href="([^"]+)"/i) || chunk.match(/<a\s+[^>]*href='([^']+)'/i);
    if (!hrefMatch?.[1]) continue;
    const href = decodeHtmlEntities(hrefMatch[1]);

    const titleMatch = chunk.match(/<div\s+class="flip-entry-title"[^>]*>([\s\S]*?)<\/div>/i);
    const title = cleanDriveTitle(titleMatch?.[1] || '');
    if (!title) continue;

    // 1. Subpasta ou Atalho para Pasta
    const folderId = extractGoogleDriveFolderId(href);
    if (folderId) {
      if (!seenFolders.has(folderId)) {
        seenFolders.add(folderId);
        folders.push({ id: folderId, title });
      }
      continue;
    }

    // 2. Google Docs / Slides / Sheets dentro da pasta (exportáveis como PDF)
    const gDocMatch = href.match(/docs\.google\.com\/document\/d\/([A-Za-z0-9_-]{10,})/i);
    if (gDocMatch?.[1]) {
      const id = gDocMatch[1];
      if (!seenFiles.has(id)) {
        seenFiles.add(id);
        pdfs.push({
          id,
          title,
          url: `https://docs.google.com/document/d/${id}/export?format=pdf`,
        });
      }
      continue;
    }
    const gSlideMatch = href.match(/docs\.google\.com\/presentation\/d\/([A-Za-z0-9_-]{10,})/i);
    if (gSlideMatch?.[1]) {
      const id = gSlideMatch[1];
      if (!seenFiles.has(id)) {
        seenFiles.add(id);
        pdfs.push({
          id,
          title,
          url: `https://docs.google.com/presentation/d/${id}/export/pdf`,
        });
      }
      continue;
    }
    const gSheetMatch = href.match(/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{10,})/i);
    if (gSheetMatch?.[1]) {
      const id = gSheetMatch[1];
      if (!seenFiles.has(id)) {
        seenFiles.add(id);
        pdfs.push({
          id,
          title,
          url: `https://docs.google.com/spreadsheets/d/${id}/export?format=pdf`,
        });
      }
      continue;
    }

    // 3. Arquivo PDF ou Atalho para PDF
    const fileId = extractGoogleDriveFileId(href);
    if (fileId) {
      const hasPdfIcon = /pdf(?:_list|_icon)?\.png|icon_\d+_pdf/i.test(chunk);
      const hasPdfExt = /\.pdf$/i.test(title);
      const isClearlyNonPdf = !hasPdfExt && !hasPdfIcon && NON_PDF_EXT_RE.test(title);
      if (isClearlyNonPdf) continue;

      if (!seenFiles.has(fileId)) {
        seenFiles.add(fileId);
        pdfs.push({
          id: fileId,
          title,
          url: `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`,
        });
      }
    }
  }

  return { folders, pdfs, isExplicitlyEmpty };
}

/**
 * Fallback: extrai pastas, atalhos (shortcuts) e PDFs de `window['_DRIVE_ivd']` na página padrão do Drive.
 */
export function parseGoogleDriveIvdHtml(html: string): ParsedDriveEntries {
  const folders: Array<{ id: string; title: string }> = [];
  const pdfs: Array<{ id: string; title: string; url: string }> = [];
  const seenFolders = new Set<string>();
  const seenFiles = new Set<string>();

  const ivdMatch = html.match(/window\['_DRIVE_ivd'\]\s*=\s*'((?:\\.|[^'\\])*)'/);
  if (!ivdMatch?.[1]) {
    return { folders, pdfs, isExplicitlyEmpty: false };
  }

  let parsed: any;
  try {
    const decoded = decodeJsSingleQuotedString(ivdMatch[1]);
    parsed = JSON.parse(decoded);
  } catch {
    return { folders, pdfs, isExplicitlyEmpty: false };
  }

  const rows = Array.isArray(parsed?.[0]) ? parsed[0] : [];

  // Localiza metadado de destino [targetId, ..., targetMime] em linhas de atalho (application/vnd.google-apps.shortcut)
  const findShortcutTarget = (node: any, depth = 0): { targetId: string; targetMime: string } | null => {
    if (!Array.isArray(node) || depth > 5) return null;
    if (
      typeof node[0] === 'string' &&
      /^[A-Za-z0-9_-]{12,}$/.test(node[0]) &&
      node.some((el) => typeof el === 'string' && el.startsWith('application/'))
    ) {
      const mime = node.find((el) => typeof el === 'string' && el.startsWith('application/'));
      if (mime && mime !== 'application/vnd.google-apps.shortcut') {
        return { targetId: node[0], targetMime: mime };
      }
    }
    for (const child of node) {
      if (Array.isArray(child)) {
        const hit = findShortcutTarget(child, depth + 1);
        if (hit) return hit;
      }
    }
    return null;
  };

  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 4) continue;
    let itemId = typeof row[0] === 'string' ? row[0].trim() : '';
    const title = cleanDriveTitle(typeof row[2] === 'string' ? row[2] : '');
    let mime = typeof row[3] === 'string' ? row[3].trim() : '';
    if (!itemId || !title) continue;

    if (mime === 'application/vnd.google-apps.shortcut') {
      const target = findShortcutTarget(row.slice(4));
      if (!target) continue;
      itemId = target.targetId;
      mime = target.targetMime;
    }

    if (mime === 'application/vnd.google-apps.folder') {
      if (!seenFolders.has(itemId)) {
        seenFolders.add(itemId);
        folders.push({ id: itemId, title });
      }
    } else if (mime === 'application/pdf' || /\.pdf$/i.test(title)) {
      if (!seenFiles.has(itemId)) {
        seenFiles.add(itemId);
        pdfs.push({
          id: itemId,
          title,
          url: `https://drive.usercontent.google.com/download?id=${itemId}&export=download&confirm=t`,
        });
      }
    } else if (mime === 'application/vnd.google-apps.document') {
      if (!seenFiles.has(itemId)) {
        seenFiles.add(itemId);
        pdfs.push({
          id: itemId,
          title,
          url: `https://docs.google.com/document/d/${itemId}/export?format=pdf`,
        });
      }
    } else if (mime === 'application/vnd.google-apps.presentation') {
      if (!seenFiles.has(itemId)) {
        seenFiles.add(itemId);
        pdfs.push({
          id: itemId,
          title,
          url: `https://docs.google.com/presentation/d/${itemId}/export/pdf`,
        });
      }
    } else if (mime === 'application/vnd.google-apps.spreadsheet') {
      if (!seenFiles.has(itemId)) {
        seenFiles.add(itemId);
        pdfs.push({
          id: itemId,
          title,
          url: `https://docs.google.com/spreadsheets/d/${itemId}/export?format=pdf`,
        });
      }
    }
  }

  return { folders, pdfs, isExplicitlyEmpty: rows.length === 0 };
}

/**
 * Extrai a URL real de confirmação quando o Google Drive retorna tela HTML de aviso de verificação de vírus (arquivos grandes).
 */
export function extractGoogleDriveConfirmUrl(html: string, currentUrl: string): string | null {
  const text = String(html || '');
  // 1. Formulário moderno de drive.usercontent.google.com (<form id="download-form" action="..." method="get">)
  const formMatch = text.match(/<form[^>]+action=["']([^"']+)["'][^>]*>([\s\S]*?)<\/form>/i);
  if (formMatch?.[1] && /download/i.test(formMatch[1])) {
    try {
      const actionUrl = new URL(decodeHtmlEntities(formMatch[1]), currentUrl);
      const inputRe = /<input[^>]+type=["']hidden["'][^>]*>/gi;
      let inp: RegExpExecArray | null;
      let addedParams = 0;
      while ((inp = inputRe.exec(formMatch[2])) !== null) {
        const nameMatch = inp[0].match(/name=["']([^"']+)["']/i);
        const valMatch = inp[0].match(/value=["']([^"']*)["']/i);
        if (nameMatch?.[1]) {
          actionUrl.searchParams.set(decodeHtmlEntities(nameMatch[1]), decodeHtmlEntities(valMatch?.[1] || ''));
          addedParams++;
        }
      }
      if (addedParams > 0 && isSafePublicHttpUrl(actionUrl.toString())) {
        return actionUrl.toString();
      }
    } catch {}
  }

  // 2. Link legado /uc?export=download&confirm=...
  const linkMatch = text.match(/href=["']([^"']*export=download[^"']*confirm=[^"']+)["']/i);
  if (linkMatch?.[1]) {
    try {
      const resolved = new URL(decodeHtmlEntities(linkMatch[1]), currentUrl).toString();
      if (isSafePublicHttpUrl(resolved)) return resolved;
    } catch {}
  }

  return null;
}

class PdfFinderService {
  private readonly cooldownByUser = new Map<string, number>();
  private readonly activeIndexJobs = new Map<string, PdfIndexJobStatus>();

  public getIndexingStatus(sourceId: string): PdfIndexJobStatus | null {
    return this.activeIndexJobs.get(sourceId) || null;
  }

  /**
   * Detecta pedidos naturais de PDF em Português (ex: "alguém tem o pdf do livro X?", "cadê a apostila Y em pdf?", "alguém tem o livro X pra baixar?").
   */
  public detectNaturalPdfRequest(text: string): string | null {
    const raw = String(text || '').trim();
    if (raw.length < 10 || raw.length > 260 || /^[!/\.#]/.test(raw)) return null;
    const mentionsPdf = /\bpdf\b/i.test(raw);
    const mentionsBookDownload =
      /\b(?:livro|apostila|ebook|e-book|grim[oó]rio|manual)\b/i.test(raw) &&
      /\b(?:algu[eé]m\s+tem|quem\s+tem|voc[eê]s?\s+t[eê]m|baixar|download|manda|envia|passa)\b/i.test(raw);
    if (!mentionsPdf && !mentionsBookDownload) return null;

    const intentRe =
      /(?:algu[eé]m\s+(?:tem|possui|consegue|manda|envia|sabe|pode)|voc[eê]s?\s+t[eê]m|quem\s+tem|cad[eê]|procuro|preciso|quero|pode\s+(?:mandar|enviar|passar)|manda|envia|baixa|baixar|achar|encontrar|consegue|tem\s+(?:o|a|um|uma|em|esse|essa|pdf|livro|apostila))/i;
    if (!intentRe.test(raw)) return null;

    let query = raw
      .replace(/\b(?:por favor|pfv|pf|obrigad[oa]|galera|pessoal|gente|amigos|bot|oi|ol[aá])\b/gi, ' ')
      .replace(
        /\b(?:algu[eé]m|quem|voc[eê]s?|tem|possui|consegue|sabe|onde|achar|encontrar|baixar|baixa|download|pra|para|pode|poderia|passa|passar|manda|mandar|envia|enviar|preciso|procuro|quero|cad[eê]|dispon[ií]vel|para\s+download|em\s+pdf|no\s+pdf|de\s+pdf|o\s+pdf|a\s+pdf|um\s+pdf|pdf|ebook|e-book)\b/gi,
        ' '
      )
      .replace(/^(?:\s*(?:d[eoas]|sobre|do\s+livro|da\s+apostila|o\s+livro|a\s+apostila|livro|apostila)\s+)+/i, '')
      .replace(/[?!.,;:()[\]"']+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (query.length < 3) return null;
    return query.slice(0, 120);
  }

  /**
   * Lê uma única pasta do Google Drive (via embeddedfolderview com fallback _DRIVE_ivd).
   * Resolve automaticamente atalhos de pastas e PDFs compartilhados.
   */
  public async fetchGoogleDriveFolderEntries(folderId: string): Promise<ParsedDriveEntries> {
    const embedUrl = `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}#list`;
    try {
      const res = await resilientFetch(
        'gdrive-embed-folder',
        embedUrl,
        {
          headers: {
            'User-Agent': BROWSER_USER_AGENT,
            Accept: 'text/html,application/xhtml+xml;q=0.9',
            'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8',
          },
        },
        { timeoutMs: 8_500, retries: 0 }
      );
      if (res.ok) {
        const html = await res.text();
        const parsed = parseGoogleDriveEmbeddedHtml(html);
        if (parsed.folders.length > 0 || parsed.pdfs.length > 0 || parsed.isExplicitlyEmpty) {
          return parsed;
        }
      }
    } catch {}

    // Fallback para página padrão do Drive (_DRIVE_ivd)
    try {
      const folderUrl = `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;
      const res = await resilientFetch(
        'gdrive-ivd-folder',
        folderUrl,
        {
          headers: {
            'User-Agent': BROWSER_USER_AGENT,
            Accept: 'text/html,application/xhtml+xml;q=0.9',
            'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8',
          },
        },
        { timeoutMs: 9_000, retries: 0 }
      );
      if (res.ok) {
        const html = await res.text();
        return parseGoogleDriveIvdHtml(html);
      }
    } catch {}

    return { folders: [], pdfs: [], isExplicitlyEmpty: false };
  }

  /**
   * Varredura BFS concorrente em pastas/subpastas/atalhos do Google Drive com proteção contra ciclos e limite de tempo.
   * Qualquer subpasta ainda não visitada ao fim do orçamento é retornada em `pendingFolders` para busca sob demanda!
   */
  public async crawlGoogleDriveFolder(
    rootFolderId: string,
    opts?: {
      rootTitle?: string;
      maxDepth?: number;
      maxFolders?: number;
      maxItems?: number;
      timeBudgetMs?: number;
      concurrency?: number;
      initialQueue?: IndexedDriveFolder[];
      existingItems?: IndexedPdfItem[];
      alreadyVisitedIds?: Set<string>;
    }
  ): Promise<PdfSourceIndexPayload> {
    const maxDepth = Math.max(1, Math.min(8, opts?.maxDepth ?? 6));
    const maxFolders = Math.max(1, Math.min(1500, opts?.maxFolders ?? 120));
    const maxItems = Math.max(50, Math.min(25000, opts?.maxItems ?? 5000));
    const timeBudgetMs = Math.max(2000, Math.min(45_000, opts?.timeBudgetMs ?? 15_000));
    const concurrency = Math.max(1, Math.min(8, opts?.concurrency ?? 6));

    const startedAt = Date.now();
    const visited = new Set<string>(opts?.alreadyVisitedIds || []);
    const itemsByKey = new Map<string, IndexedPdfItem>();
    for (const item of opts?.existingItems || []) {
      const key = item.fileId || item.url;
      if (key) itemsByKey.set(key, item);
    }

    const queue: IndexedDriveFolder[] = opts?.initialQueue
      ? [...opts.initialQueue]
      : [{ id: rootFolderId, path: opts?.rootTitle || '', depth: 0 }];

    const queuedIds = new Set<string>(queue.map((q) => q.id));
    let scannedFoldersCount = 0;

    const shouldStop = () =>
      Date.now() - startedAt >= timeBudgetMs ||
      scannedFoldersCount >= maxFolders ||
      itemsByKey.size >= maxItems;

    const worker = async () => {
      while (!shouldStop()) {
        const next = queue.shift();
        if (!next) break;
        if (visited.has(next.id)) continue;
        visited.add(next.id);
        scannedFoldersCount++;

        const entries = await this.fetchGoogleDriveFolderEntries(next.id);

        for (const pdf of entries.pdfs) {
          if (itemsByKey.size >= maxItems) break;
          if (!itemsByKey.has(pdf.id)) {
            itemsByKey.set(pdf.id, {
              title: pdf.title.slice(0, 180),
              url: pdf.url,
              fileId: pdf.id,
              folderPath: next.path ? next.path.slice(0, 180) : undefined,
            });
          }
        }

        if (next.depth < maxDepth) {
          for (const sub of entries.folders) {
            if (visited.has(sub.id) || queuedIds.has(sub.id)) continue;
            if (queue.length >= 1500) break;
            queuedIds.add(sub.id);
            const subPath = next.path ? `${next.path} › ${sub.title}` : sub.title;
            queue.push({
              id: sub.id,
              path: subPath.slice(0, 220),
              depth: next.depth + 1,
            });
          }
        }
      }
    };

    // Primeiro processa a pasta raiz (ou o topo da fila) para popular os filhos antes de abrir os 6 workers em paralelo
    if (queue.length === 1 && !shouldStop()) {
      const first = queue.shift()!;
      if (!visited.has(first.id)) {
        visited.add(first.id);
        scannedFoldersCount++;
        const entries = await this.fetchGoogleDriveFolderEntries(first.id);
        for (const pdf of entries.pdfs) {
          if (!itemsByKey.has(pdf.id)) {
            itemsByKey.set(pdf.id, {
              title: pdf.title.slice(0, 180),
              url: pdf.url,
              fileId: pdf.id,
              folderPath: first.path ? first.path.slice(0, 180) : undefined,
            });
          }
        }
        if (first.depth < maxDepth) {
          for (const sub of entries.folders) {
            if (visited.has(sub.id) || queuedIds.has(sub.id)) continue;
            queuedIds.add(sub.id);
            const subPath = first.path ? `${first.path} › ${sub.title}` : sub.title;
            queue.push({
              id: sub.id,
              path: subPath.slice(0, 220),
              depth: first.depth + 1,
            });
          }
        }
      }
    }

    if (queue.length > 0 && !shouldStop()) {
      const workers = Array.from({ length: Math.min(concurrency, queue.length) }, () => worker());
      await Promise.all(workers);
    }

    // Preserva subpastas restantes ainda não visitadas (até 1500) para busca sob demanda
    const pendingFolders = queue.filter((f) => !visited.has(f.id)).slice(0, 1500);

    return {
      version: 2,
      items: Array.from(itemsByKey.values()),
      pendingFolders,
      scannedFoldersCount,
      isGoogleDrive: true,
    };
  }

  public async indexDirectorySourceDetailed(source: PdfLibrarySourceRow): Promise<PdfSourceIndexPayload> {
    const cleanUrl = String(source.url || '').trim();
    if (!isSafePublicHttpUrl(cleanUrl)) {
      return parsePdfIndexPayload(null);
    }

    // Caso 1: Pasta / Biblioteca do Google Drive (com subpastas e atalhos recursivos!)
    const driveFolderId = extractGoogleDriveFolderId(cleanUrl);
    if (driveFolderId) {
      const payload = await this.crawlGoogleDriveFolder(driveFolderId, {
        rootTitle: '',
        maxDepth: 5,
        maxFolders: 120,
        maxItems: 3500,
        timeBudgetMs: 15_000,
        concurrency: 6,
      });
      await communityEngagementRepository
        .updatePdfSourceIndex(source.tenant_id, source.id, JSON.stringify(payload))
        .catch(() => {});
      return payload;
    }

    // Caso 2: Página HTML comum / índice de biblioteca (também segue pastas Google Drive linkadas dentro da página!)
    try {
      const res = await resilientFetch(
        'pdf-dir-index',
        cleanUrl,
        {
          headers: {
            'User-Agent': BROWSER_USER_AGENT,
            Accept: 'text/html,application/xhtml+xml,application/json;q=0.9',
          },
        },
        { timeoutMs: 12_000, retries: 0 }
      );
      if (!res.ok) return parsePdfIndexPayload(null);
      const body = (await res.text()).slice(0, 450_000);
      const base = new URL(cleanUrl);
      const found = new Map<string, IndexedPdfItem>();
      const linkedDriveFolders = new Map<string, string>();

      const anchorRe = /<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let match: RegExpExecArray | null;
      while ((match = anchorRe.exec(body)) !== null) {
        const href = match[1].trim();
        const label = decodeHtmlEntities(match[2]);
        if (!href || href.startsWith('#') || href.startsWith('javascript:')) continue;
        let absUrl: string;
        try {
          absUrl = new URL(href, base).toString();
        } catch {
          continue;
        }
        if (!isSafePublicHttpUrl(absUrl)) continue;

        const linkedFolderId = extractGoogleDriveFolderId(absUrl);
        if (linkedFolderId) {
          if (!linkedDriveFolders.has(linkedFolderId)) {
            linkedDriveFolders.set(linkedFolderId, label || 'Google Drive');
          }
          continue;
        }

        const looksPdf =
          /\.pdf(?:\?|#|$)/i.test(absUrl) ||
          /drive\.google\.com\/file\/d\//i.test(absUrl) ||
          /docs\.google\.com\/document\/d\//i.test(absUrl) ||
          /\bpdf\b/i.test(label);
        if (!looksPdf) continue;

        const normalized = normalizeDownloadablePdfUrl(absUrl);
        const fallbackName = decodeURIComponent(absUrl.split('/').pop() || 'arquivo.pdf').replace(/\?.*$/, '');
        found.set(normalized, {
          title: (label && label.length >= 3 ? label : fallbackName).slice(0, 180),
          url: normalized,
          fileId: extractGoogleDriveFileId(absUrl) || undefined,
        });
        if (found.size >= 400) break;
      }

      let pendingFolders: IndexedDriveFolder[] = [];
      let scannedFoldersCount = 0;

      // Se a página HTML linkava para pastas do Google Drive, faz crawl automático delas também!
      if (linkedDriveFolders.size > 0) {
        const initialQueue: IndexedDriveFolder[] = Array.from(linkedDriveFolders.entries())
          .slice(0, 20)
          .map(([id, label]) => ({ id, path: label, depth: 0 }));
        const crawled = await this.crawlGoogleDriveFolder(initialQueue[0].id, {
          initialQueue,
          existingItems: Array.from(found.values()),
          maxDepth: 4,
          maxFolders: 60,
          maxItems: 2500,
          timeBudgetMs: 11_000,
          concurrency: 5,
        });
        for (const item of crawled.items) {
          found.set(item.fileId || item.url, item);
        }
        pendingFolders = crawled.pendingFolders;
        scannedFoldersCount = crawled.scannedFoldersCount;
      }

      const payload: PdfSourceIndexPayload = {
        version: 2,
        items: Array.from(found.values()),
        pendingFolders,
        scannedFoldersCount,
        isGoogleDrive: linkedDriveFolders.size > 0,
      };
      await communityEngagementRepository
        .updatePdfSourceIndex(source.tenant_id, source.id, JSON.stringify(payload))
        .catch(() => {});
      return payload;
    } catch {
      return parsePdfIndexPayload(null);
    }
  }

  public async indexDirectorySource(source: PdfLibrarySourceRow): Promise<IndexedPdfItem[]> {
    const detailed = await this.indexDirectorySourceDetailed(source);
    return detailed.items;
  }

  /**
   * Motor de Indexação Profunda em Segundo Plano:
   * Continua varrendo todas as subpastas pendentes do Google Drive em lotes com checkpoint no banco a cada ciclo,
   * permitindo indexar acervos gigantes (até 1.500 subpastas e 25.000 PDFs, profundidade 8) sem travar a API!
   */
  public startBackgroundDeepIndex(
    source: PdfLibrarySourceRow,
    opts?: { resume?: boolean; maxTotalFolders?: number; maxTotalItems?: number }
  ): PdfIndexJobStatus {
    const existingJob = this.activeIndexJobs.get(source.id);
    if (existingJob?.running) {
      return existingJob;
    }

    const initialPayload = parsePdfIndexPayload(source.indexed_items_json);
    const nowIso = new Date().toISOString();
    const totalEst = Math.max(1, initialPayload.scannedFoldersCount + initialPayload.pendingFolders.length);
    const job: PdfIndexJobStatus = {
      sourceId: source.id,
      running: true,
      scannedFolders: initialPayload.scannedFoldersCount,
      pendingFolders: initialPayload.pendingFolders.length,
      indexedCount: initialPayload.items.length,
      percent: Math.min(99, Math.round((initialPayload.scannedFoldersCount / totalEst) * 100)),
      startedAt: nowIso,
      updatedAt: nowIso,
      finishedAt: null,
      lastError: null,
    };
    this.activeIndexJobs.set(source.id, job);

    const maxTotalFolders = Math.max(100, Math.min(1500, opts?.maxTotalFolders ?? 1500));
    const maxTotalItems = Math.max(500, Math.min(25000, opts?.maxTotalItems ?? 25000));

    void (async () => {
      try {
        const freshRow =
          (await communityEngagementRepository.findPdfSourceById(source.tenant_id, source.id).catch(() => null)) ||
          source;
        let payload = parsePdfIndexPayload(freshRow.indexed_items_json);

        // Se não for retomada ou não houver fila pendente, faz um crawl raiz inicial
        if (!opts?.resume || (payload.pendingFolders.length === 0 && payload.items.length === 0)) {
          payload = await this.indexDirectorySourceDetailed(freshRow);
        }

        const visitedIds = new Set<string>();
        const rootId = extractGoogleDriveFolderId(freshRow.url);
        if (rootId) visitedIds.add(rootId);

        let safetyLoops = 0;
        while (
          payload.pendingFolders.length > 0 &&
          payload.scannedFoldersCount < maxTotalFolders &&
          payload.items.length < maxTotalItems &&
          safetyLoops < 45
        ) {
          safetyLoops++;
          const batch = payload.pendingFolders.slice(0, 40);
          const rest = payload.pendingFolders.slice(40);
          for (const f of batch) visitedIds.add(f.id);

          const crawled = await this.crawlGoogleDriveFolder(batch[0].id, {
            initialQueue: batch,
            existingItems: payload.items,
            alreadyVisitedIds: new Set(Array.from(visitedIds).filter((id) => !batch.some((b) => b.id === id))),
            maxDepth: 8,
            maxFolders: 45,
            maxItems: maxTotalItems,
            timeBudgetMs: 14_000,
            concurrency: 6,
          });

          const mergedPendingMap = new Map<string, IndexedDriveFolder>();
          for (const f of [...crawled.pendingFolders, ...rest]) {
            if (!visitedIds.has(f.id) && !mergedPendingMap.has(f.id)) {
              mergedPendingMap.set(f.id, f);
            }
          }

          payload = {
            version: 2,
            items: crawled.items,
            pendingFolders: Array.from(mergedPendingMap.values()).slice(0, 2000),
            scannedFoldersCount: payload.scannedFoldersCount + crawled.scannedFoldersCount,
            isGoogleDrive: true,
          };

          await communityEngagementRepository
            .updatePdfSourceIndex(freshRow.tenant_id, freshRow.id, JSON.stringify(payload))
            .catch(() => {});

          const denom = Math.max(1, payload.scannedFoldersCount + payload.pendingFolders.length);
          job.scannedFolders = payload.scannedFoldersCount;
          job.pendingFolders = payload.pendingFolders.length;
          job.indexedCount = payload.items.length;
          job.percent = payload.pendingFolders.length === 0 ? 100 : Math.min(99, Math.round((payload.scannedFoldersCount / denom) * 100));
          job.updatedAt = new Date().toISOString();

          // Pequena pausa entre lotes para manter CPU/rede do servidor respirando suavemente
          await new Promise((r) => setTimeout(r, 250));
        }

        job.running = false;
        job.scannedFolders = payload.scannedFoldersCount;
        job.pendingFolders = payload.pendingFolders.length;
        job.indexedCount = payload.items.length;
        job.percent = payload.pendingFolders.length === 0 ? 100 : Math.min(99, Math.round((payload.scannedFoldersCount / Math.max(1, payload.scannedFoldersCount + payload.pendingFolders.length)) * 100));
        job.updatedAt = new Date().toISOString();
        job.finishedAt = job.updatedAt;
      } catch (err: any) {
        job.running = false;
        job.lastError = err?.message || 'Erro durante indexação profunda.';
        job.updatedAt = new Date().toISOString();
        job.finishedAt = job.updatedAt;
      }
    })();

    return job;
  }

  /**
   * Ao iniciar o servidor, retoma automaticamente qualquer biblioteca do Google Drive que ainda tenha subpastas pendentes.
   */
  public async resumeIncompleteDriveSourcesOnStartup(): Promise<number> {
    const sources = await communityEngagementRepository.listAllActiveDirectoryPdfSources(40).catch(() => []);
    let resumed = 0;
    for (const src of sources) {
      if (!isGoogleDriveFolderUrl(src.url)) continue;
      const payload = parsePdfIndexPayload(src.indexed_items_json);
      if (payload.pendingFolders.length > 0 || (payload.items.length === 0 && !src.last_indexed_at)) {
        this.startBackgroundDeepIndex(src, { resume: true });
        resumed++;
        if (resumed >= 3) break; // evita sobrecarga simultânea no boot
      }
    }
    return resumed;
  }

  /**
   * Explorador paginado e pesquisável do catálogo de uma fonte de PDFs (para o Painel Web).
   */
  public listIndexedItems(
    source: PdfLibrarySourceRow,
    opts?: { q?: string; page?: number; limit?: number }
  ): PdfCatalogPageResult {
    const payload = parsePdfIndexPayload(source.indexed_items_json);
    const page = Math.max(1, Number(opts?.page || 1));
    const limit = Math.max(5, Math.min(100, Number(opts?.limit || 24)));
    const q = String(opts?.q || '').trim();

    let filtered: IndexedPdfItem[];
    if (!q) {
      filtered = payload.items;
    } else {
      const qTokens = extractSearchTokens(q);
      const normQuery = normalizeSearchText(q);
      filtered = payload.items
        .map((item) => ({
          item,
          score: this.scorePdfCandidate({
            qTokens,
            normQuery,
            title: item.title,
            folderPath: item.folderPath,
            sourceTitle: source.title,
            tags: [],
            url: item.url,
            isGroupScoped: false,
          }),
        }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.item);
    }

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;

    return {
      items: filtered.slice(start, start + limit),
      total,
      page: safePage,
      limit,
      totalPages,
      scannedFoldersCount: payload.scannedFoldersCount,
      pendingFoldersCount: payload.pendingFolders.length,
      indexingJob: this.getIndexingStatus(source.id),
    };
  }

  public scorePdfCandidate(params: {
    qTokens: string[];
    normQuery: string;
    title: string;
    folderPath?: string;
    sourceTitle: string;
    tags: string[];
    url: string;
    isGroupScoped: boolean;
  }): number {
    const titleNorm = normalizeSearchText(params.title);
    const folderNorm = normalizeSearchText(params.folderPath || '');
    const titleWords = titleNorm.split(/\s+/).filter((w) => w.length >= 2);
    const folderWords = folderNorm ? folderNorm.split(/\s+/).filter((w) => w.length >= 2) : [];
    const haystack = `${titleNorm} ${folderNorm} ${normalizeSearchText(params.sourceTitle)} ${params.tags.map(normalizeSearchText).join(' ')}`;

    let score = scoreChunkRelevance(params.qTokens, haystack, params.isGroupScoped);
    let baseScore = score - (params.isGroupScoped ? 1.5 : 0);

    // Bônus forte para correspondência direta de frase ou palavra exata no título do PDF
    if (params.normQuery.length >= 2) {
      if (titleNorm === params.normQuery || titleNorm === `${params.normQuery} pdf`) {
        baseScore += 10.0;
        score += 10.0;
      } else if (titleNorm.includes(params.normQuery)) {
        baseScore += 5.5;
        score += 5.5;
      } else if (folderNorm && folderNorm.includes(params.normQuery)) {
        baseScore += 2.5;
        score += 2.5;
      }
    }

    // Bônus por correspondência exata, prefixo ou erro de digitação (fuzzy Damerau-Levenshtein) nos tokens do título/pasta
    let titleTokenHits = 0;
    let fuzzyHits = 0;
    for (const tok of params.qTokens) {
      if (titleNorm.includes(tok)) {
        titleTokenHits++;
        continue;
      }
      if (tok.length >= 4) {
        const maxDist = tok.length >= 7 ? 2 : 1;
        const matchedWord =
          titleWords.some((w) => w.startsWith(tok) || damerauLevenshteinDistance(tok, w, maxDist) <= maxDist) ||
          folderWords.some((w) => w.startsWith(tok) || damerauLevenshteinDistance(tok, w, maxDist) <= maxDist);
        if (matchedWord) {
          fuzzyHits++;
        }
      }
    }
    if (titleTokenHits > 0) {
      const ratio = titleTokenHits / Math.max(1, params.qTokens.length);
      const bonus = titleTokenHits * 1.4 + ratio * 2.0;
      baseScore += bonus;
      score += bonus;
    }
    if (fuzzyHits > 0) {
      const ratio = (titleTokenHits + fuzzyHits) / Math.max(1, params.qTokens.length);
      const bonus = fuzzyHits * 1.15 + ratio * 1.4;
      baseScore += bonus;
      score += bonus;
    }

    return baseScore >= 1.65 ? score : 0;
  }

  public async searchPresetSources(params: {
    tenantId: string;
    groupJid: string;
    communityId?: string | null;
    query: string;
  }): Promise<PdfSearchCandidate[]> {
    const sources = await communityEngagementRepository
      .listApplicablePdfSources(params.tenantId, params.groupJid, params.communityId)
      .catch(() => []);
    if (!sources.length) return [];

    const qTokens = extractSearchTokens(params.query);
    const normQuery = normalizeSearchText(params.query);
    if (!qTokens.length && normQuery.length < 2) return [];

    const candidates: PdfSearchCandidate[] = [];

    for (const src of sources) {
      let tags: string[] = [];
      try {
        const parsed = JSON.parse(src.tags_json || '[]');
        if (Array.isArray(parsed)) tags = parsed.map(String);
      } catch {}

      const isDriveFolder = isGoogleDriveFolderUrl(src.url);
      const effectiveKind = isDriveFolder ? 'directory_page' : src.source_kind;

      if (effectiveKind === 'direct_pdf') {
        const score = this.scorePdfCandidate({
          qTokens,
          normQuery,
          title: src.title,
          sourceTitle: src.title,
          tags,
          url: src.url,
          isGroupScoped: src.scope_type === 'GROUP',
        });
        if (score > 0) {
          candidates.push({
            title: src.title,
            url: normalizeDownloadablePdfUrl(src.url),
            sourceLabel: `Acervo do Grupo (${src.title})`,
            origin: 'preset',
            score: score + 5,
          });
        }
        continue;
      }

      // Página / Biblioteca / Pasta do Google Drive com múltiplos PDFs e subpastas
      const lastIdxMs = src.last_indexed_at ? new Date(src.last_indexed_at).getTime() : 0;
      const isFresh = lastIdxMs > 0 && Date.now() - lastIdxMs < INDEX_TTL_MS && Boolean(src.indexed_items_json);
      let payload: PdfSourceIndexPayload;
      if (isFresh) {
        payload = parsePdfIndexPayload(src.indexed_items_json);
        // Se foi salvo antes como vazio por causa do parser antigo de Drive, reindexa agora!
        if (payload.items.length === 0 && payload.pendingFolders.length === 0 && isDriveFolder) {
          payload = await this.indexDirectorySourceDetailed(src);
        }
      } else {
        payload = await this.indexDirectorySourceDetailed(src);
      }

      // Busca sob demanda em subpastas pendentes cujo nome combine com a busca (ex: biblioteca com 400+ subpastas!)
      if (payload.pendingFolders.length > 0) {
        const scoredFolders = payload.pendingFolders
          .map((folder) => {
            const fNorm = normalizeSearchText(folder.path);
            let fScore = scoreChunkRelevance(qTokens, folder.path, false);
            if (normQuery.length >= 2 && fNorm.includes(normQuery)) fScore += 5;
            return { folder, fScore };
          })
          .filter((x) => x.fScore >= 1.8)
          .sort((a, b) => b.fScore - a.fScore);

        const matchingTargetFolders = scoredFolders.slice(0, 10).map((x) => x.folder);
        if (matchingTargetFolders.length > 0) {
          const targetIds = new Set(matchingTargetFolders.map((f) => f.id));
          const remainingBefore = payload.pendingFolders.filter((f) => !targetIds.has(f.id));
          const drilled = await this.crawlGoogleDriveFolder(matchingTargetFolders[0].id, {
            initialQueue: matchingTargetFolders,
            existingItems: payload.items,
            maxDepth: Math.max(...matchingTargetFolders.map((f) => f.depth)) + 2,
            maxFolders: 16,
            maxItems: 4500,
            timeBudgetMs: 6_000,
            concurrency: 5,
          });
          const mergedPendingMap = new Map<string, IndexedDriveFolder>();
          for (const f of [...drilled.pendingFolders, ...remainingBefore]) {
            if (!targetIds.has(f.id) && !mergedPendingMap.has(f.id)) {
              mergedPendingMap.set(f.id, f);
            }
          }
          payload = {
            version: 2,
            items: drilled.items,
            pendingFolders: Array.from(mergedPendingMap.values()).slice(0, 1500),
            scannedFoldersCount: payload.scannedFoldersCount + drilled.scannedFoldersCount,
            isGoogleDrive: true,
          };
          await communityEngagementRepository
            .updatePdfSourceIndex(src.tenant_id, src.id, JSON.stringify(payload))
            .catch(() => {});
        }
      }

      let foundInThisSource = 0;
      const collectFromPayload = (p: PdfSourceIndexPayload) => {
        for (const item of p.items) {
          const score = this.scorePdfCandidate({
            qTokens,
            normQuery,
            title: item.title,
            folderPath: item.folderPath,
            sourceTitle: src.title,
            tags,
            url: item.url,
            isGroupScoped: src.scope_type === 'GROUP',
          });
          if (score > 0) {
            foundInThisSource++;
            candidates.push({
              title: item.title,
              url: normalizeDownloadablePdfUrl(item.url),
              folderPath: item.folderPath,
              sourceLabel: item.folderPath ? `Acervo (${src.title} › ${item.folderPath})` : `Acervo (${src.title})`,
              origin: 'preset',
              score: score + 4,
            });
          }
        }
      };

      collectFromPayload(payload);

      // Se ainda não achou nada nesta biblioteca e ainda há subpastas não exploradas, avança 1 lote progressivamente!
      if (foundInThisSource === 0 && payload.pendingFolders.length > 0) {
        const batch = payload.pendingFolders.slice(0, 12);
        const batchIds = new Set(batch.map((f) => f.id));
        const rest = payload.pendingFolders.slice(12);
        const expanded = await this.crawlGoogleDriveFolder(batch[0].id, {
          initialQueue: batch,
          existingItems: payload.items,
          maxDepth: 5,
          maxFolders: 16,
          maxItems: 4500,
          timeBudgetMs: 4_500,
          concurrency: 5,
        });
        const mergedPendingMap = new Map<string, IndexedDriveFolder>();
        for (const f of [...expanded.pendingFolders, ...rest]) {
          if (!batchIds.has(f.id) && !mergedPendingMap.has(f.id)) {
            mergedPendingMap.set(f.id, f);
          }
        }
        payload = {
          version: 2,
          items: expanded.items,
          pendingFolders: Array.from(mergedPendingMap.values()).slice(0, 1500),
          scannedFoldersCount: payload.scannedFoldersCount + expanded.scannedFoldersCount,
          isGoogleDrive: true,
        };
        await communityEngagementRepository
          .updatePdfSourceIndex(src.tenant_id, src.id, JSON.stringify(payload))
          .catch(() => {});
        collectFromPayload(payload);
      }
    }

    // Deduplica candidatos pela URL mantendo o maior score
    const deduped = new Map<string, PdfSearchCandidate>();
    for (const c of candidates) {
      const prev = deduped.get(c.url);
      if (!prev || c.score > prev.score) deduped.set(c.url, c);
    }

    const sorted = Array.from(deduped.values()).sort((a, b) => b.score - a.score);
    return sorted.slice(0, 8);
  }

  public async searchInternetForPdf(query: string): Promise<PdfSearchCandidate[]> {
    const clean = String(query || '').trim();
    if (clean.length < 3) return [];

    const candidates: PdfSearchCandidate[] = [];
    const seenUrls = new Set<string>();

    const addCandidate = (title: string, url: string, sourceLabel: string, score: number) => {
      const normalized = normalizeDownloadablePdfUrl(url);
      if (!normalized || seenUrls.has(normalized) || !isSafePublicHttpUrl(normalized)) return;
      seenUrls.add(normalized);
      candidates.push({ title: title.slice(0, 160) || clean, url: normalized, sourceLabel, origin: 'web', score });
    };

    const searchDdg = async () => {
      const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(`${clean} filetype:pdf`)}`;
      const res = await resilientFetch(
        'ddg-pdf-search',
        ddgUrl,
        {
          headers: {
            'User-Agent': BROWSER_USER_AGENT,
            Accept: 'text/html',
          },
        },
        { timeoutMs: 10_000, retries: 0 }
      );
      if (!res.ok) return;
      const html = await res.text();
      const linkRe = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
      let m: RegExpExecArray | null;
      let added = 0;
      while ((m = linkRe.exec(html)) !== null) {
        let href = decodeHtmlEntities(m[1]);
        const title = decodeHtmlEntities(m[2]);
        const uddg = href.match(/[?&]uddg=([^&]+)/i);
        if (uddg?.[1]) {
          try {
            href = decodeURIComponent(uddg[1]);
          } catch {}
        }
        if (/^\/\//.test(href)) href = `https:${href}`;
        if (/\.pdf(?:\?|#|$)/i.test(href) || /drive\.google\.com\/file\/d\//i.test(href)) {
          addCandidate(title, href, 'Busca Web (PDF direto)', 8);
          added++;
        }
        if (added >= 6) break;
      }
    };

    const searchArchiveOrg = async () => {
      const iaUrl =
        `https://archive.org/advancedsearch.php?q=${encodeURIComponent(`(${clean}) AND mediatype:texts`)}` +
        `&fl[]=identifier&fl[]=title&rows=4&output=json`;
      const res = await resilientFetch(
        'archive-org-pdf',
        iaUrl,
        { headers: { Accept: 'application/json', 'User-Agent': 'NexusWA-Bot/2.0' } },
        { timeoutMs: 9000, retries: 0 }
      );
      if (!res.ok) return;
      const json: any = await res.json();
      const docs = Array.isArray(json?.response?.docs) ? json.response.docs : [];
      await Promise.allSettled(
        docs.slice(0, 3).map(async (doc: any) => {
          const ident = String(doc?.identifier || '').trim();
          if (!ident) return;
          const metaRes = await resilientFetch(
            'archive-org-meta',
            `https://archive.org/metadata/${encodeURIComponent(ident)}/files`,
            { headers: { Accept: 'application/json' } },
            { timeoutMs: 7000, retries: 0 }
          ).catch(() => null);
          if (!metaRes || !metaRes.ok) return;
          const metaJson: any = await metaRes.json().catch(() => null);
          const files = Array.isArray(metaJson?.result) ? metaJson.result : [];
          const pdfFile = files.find(
            (f: any) =>
              typeof f?.name === 'string' &&
              f.name.toLowerCase().endsWith('.pdf') &&
              Number(f.size || 0) > 1024 &&
              Number(f.size || 0) < 35 * 1024 * 1024
          );
          if (pdfFile?.name) {
            const dlUrl = `https://archive.org/download/${encodeURIComponent(ident)}/${encodeURIComponent(pdfFile.name)}`;
            addCandidate(String(doc.title || pdfFile.name), dlUrl, 'Archive.org (Acervo Público)', 7);
          }
        })
      );
    };

    const searchOpenAlex = async () => {
      const oaUrl = `https://api.openalex.org/works?search=${encodeURIComponent(clean)}&filter=is_oa:true&per-page=4`;
      const res = await resilientFetch(
        'openalex-pdf',
        oaUrl,
        { headers: { Accept: 'application/json', 'User-Agent': 'NexusWA-Bot/2.0' } },
        { timeoutMs: 8000, retries: 0 }
      );
      if (!res.ok) return;
      const data: any = await res.json();
      const works = Array.isArray(data?.results) ? data.results : [];
      for (const w of works) {
        const pdfUrl =
          w?.best_oa_location?.pdf_url ||
          w?.primary_location?.pdf_url ||
          w?.open_access?.oa_url ||
          '';
        if (pdfUrl && /\.pdf(?:\?|#|$)/i.test(String(pdfUrl))) {
          addCandidate(String(w?.title || clean), String(pdfUrl), 'OpenAlex (Artigo Público)', 6);
        }
      }
    };

    await Promise.allSettled([searchDdg(), searchArchiveOrg(), searchOpenAlex()]);

    candidates.sort((a, b) => b.score - a.score);
    return candidates.slice(0, 8);
  }

  public async downloadAndVerifyPdf(
    rawUrl: string,
    maxFileSizeMb = 25
  ): Promise<
    | { ok: true; buffer: Buffer; finalUrl: string }
    | { ok: false; reason: string; viewOnly?: boolean; viewUrl?: string }
  > {
    const maxBytes = Math.max(1, Math.min(50, Number(maxFileSizeMb || 25))) * 1024 * 1024;
    let currentUrl = normalizeDownloadablePdfUrl(rawUrl);

    for (let hop = 0; hop < 6; hop++) {
      if (!isSafePublicHttpUrl(currentUrl)) {
        return { ok: false, reason: 'URL bloqueada por segurança anti-SSRF.' };
      }

      const res = await resilientFetch(
        'pdf-download',
        currentUrl,
        {
          redirect: 'manual',
          headers: {
            'User-Agent': BROWSER_USER_AGENT,
            Accept: 'application/pdf,application/octet-stream,text/html;q=0.7,*/*;q=0.5',
          },
        },
        { timeoutMs: 25_000, retries: 0 }
      ).catch(() => null);

      if (!res) return { ok: false, reason: 'Tempo esgotado ou erro de conexão ao baixar o PDF.' };

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return { ok: false, reason: 'Redirecionamento inválido.' };
        try {
          currentUrl = new URL(loc, currentUrl).toString();
        } catch {
          return { ok: false, reason: 'URL de redirecionamento malformada.' };
        }
        continue;
      }

      if (!res.ok) {
        // Fallback automático do Google Drive: se drive.usercontent retornar 403/429/5xx, tenta endpoint legado /uc
        const fallbackDriveId = extractGoogleDriveFileId(rawUrl) || extractGoogleDriveFileId(currentUrl);
        if (fallbackDriveId && /drive\.usercontent\.google\.com/i.test(currentUrl)) {
          currentUrl = `https://drive.google.com/uc?export=download&confirm=t&id=${fallbackDriveId}`;
          continue;
        }
        return { ok: false, reason: `Servidor retornou HTTP ${res.status}.` };
      }

      const contentLen = Number(res.headers.get('content-length') || 0);
      if (contentLen > maxBytes) {
        return { ok: false, reason: `PDF excede o limite de ${maxFileSizeMb} MB.` };
      }

      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > maxBytes) {
        return { ok: false, reason: `PDF baixado excedeu ${maxFileSizeMb} MB.` };
      }

      if (isValidPdfBuffer(buf)) {
        return { ok: true, buffer: buf, finalUrl: currentUrl };
      }

      // Trata página intersticial HTML do Google Drive (aviso de vírus ou modo somente leitura)
      const contentType = String(res.headers.get('content-type') || '').toLowerCase();
      if (
        (contentType.includes('text/html') || buf.subarray(0, 256).toString('utf8').includes('<html')) &&
        /(?:drive\.google\.com|googleusercontent\.com)/i.test(currentUrl)
      ) {
        const html = buf.toString('utf8');
        if (/permission to download|can&#39;t download file|n[aã]o deu permiss[aã]o para fazer o download/i.test(html)) {
          const fid = extractGoogleDriveFileId(rawUrl) || extractGoogleDriveFileId(currentUrl);
          return {
            ok: false,
            viewOnly: true,
            viewUrl: fid ? `https://drive.google.com/file/d/${fid}/view` : rawUrl,
            reason: 'O dono deste arquivo no Google Drive restringiu o download direto (modo somente leitura).',
          };
        }
        const confirmedUrl = extractGoogleDriveConfirmUrl(html, currentUrl);
        if (confirmedUrl && confirmedUrl !== currentUrl) {
          currentUrl = confirmedUrl;
          continue;
        }
      }

      return { ok: false, reason: 'O link retornou uma página/arquivo que não é um PDF válido.' };
    }

    return { ok: false, reason: 'Excesso de redirecionamentos ao baixar o PDF.' };
  }

  public async findAndDownloadPdf(params: {
    tenantId: string;
    groupJid: string;
    communityId?: string | null;
    query: string;
    allowWebSearch?: boolean;
    maxFileSizeMb?: number;
  }): Promise<PdfDownloadResult> {
    const cleanQuery = String(params.query || '').trim();
    if (cleanQuery.length < 2) {
      return { found: false, reason: 'Informe o nome ou tema do PDF desejado.' };
    }
    const maxMb = Math.max(1, Math.min(50, Number(params.maxFileSizeMb || 25)));

    // Etapa 1: Links pré-gravados do admin (incluindo pastas/subpastas/atalhos do Google Drive!)
    const presetCandidates = await this.searchPresetSources({
      tenantId: params.tenantId,
      groupJid: params.groupJid,
      communityId: params.communityId,
      query: cleanQuery,
    });

    let firstViewOnly: { title: string; viewUrl: string; sourceLabel: string } | undefined;

    for (let i = 0; i < presetCandidates.length; i++) {
      const cand = presetCandidates[i];
      const dl = await this.downloadAndVerifyPdf(cand.url, maxMb);
      if (dl.ok) {
        const relatedCandidates = presetCandidates
          .filter((other) => other.url !== cand.url)
          .slice(0, 3)
          .map((other) => ({ title: other.title, sourceLabel: other.sourceLabel }));
        return {
          found: true,
          origin: 'preset',
          title: cand.title,
          url: dl.finalUrl,
          sourceLabel: cand.sourceLabel,
          fileName: sanitizePdfFilename(cand.title),
          sizeMb: (dl.buffer.length / (1024 * 1024)).toFixed(2),
          buffer: dl.buffer,
          relatedCandidates,
        };
      }
      if (dl.viewOnly && dl.viewUrl && !firstViewOnly) {
        firstViewOnly = {
          title: cand.title,
          viewUrl: dl.viewUrl,
          sourceLabel: cand.sourceLabel,
        };
      }
    }

    // Etapa 2: Busca global na internet (se habilitada)
    if (params.allowWebSearch === false) {
      if (firstViewOnly) {
        return {
          found: false,
          viewOnlyFallback: firstViewOnly,
          reason: `Encontrei *"${firstViewOnly.title}"* no acervo *${firstViewOnly.sourceLabel}*, mas o proprietário da pasta no Google Drive bloqueou downloads (modo somente leitura).`,
        };
      }
      return {
        found: false,
        reason: 'Não encontrei esse PDF nos links pré-gravados do acervo (e a busca na internet está desativada).',
      };
    }

    const webCandidates = await this.searchInternetForPdf(cleanQuery);
    for (const cand of webCandidates) {
      const dl = await this.downloadAndVerifyPdf(cand.url, maxMb);
      if (dl.ok) {
        return {
          found: true,
          origin: 'web',
          title: cand.title,
          url: dl.finalUrl,
          sourceLabel: cand.sourceLabel,
          fileName: sanitizePdfFilename(cand.title),
          sizeMb: (dl.buffer.length / (1024 * 1024)).toFixed(2),
          buffer: dl.buffer,
        };
      }
    }

    if (firstViewOnly) {
      return {
        found: false,
        viewOnlyFallback: firstViewOnly,
        reason: `Encontrei *"${firstViewOnly.title}"* no acervo *${firstViewOnly.sourceLabel}*, mas o proprietário no Google Drive bloqueou o download direto (modo somente leitura).`,
      };
    }

    return {
      found: false,
      reason: `Não encontrei um arquivo PDF público válido para "${cleanQuery}" nem no acervo pré-gravado nem na busca aberta da internet.`,
    };
  }

  public async handleGroupPdfRequest(params: {
    tenantId: string;
    instanceId: string;
    sock: any;
    group: GroupRecord;
    msg: any;
    senderJid: string;
    senderName: string;
    query: string;
    isCommand: boolean;
  }): Promise<boolean> {
    const { tenantId, instanceId, sock, group, msg, senderJid, senderName, query, isCommand } = params;
    const cfg = group.config.pdfAssistant;
    if (cfg?.enabled === false) return false;
    if (!isCommand && cfg?.autoDetectInChat === false) return false;
    if (await botSafetyGuardService.isGloballyPaused(tenantId)) return false;

    const cdKey = `${tenantId}:${group.groupJid}:${senderJid}`;
    const cdMs = Math.max(5, Number(cfg?.cooldownSeconds ?? 25)) * 1000;
    const prev = this.cooldownByUser.get(cdKey) || 0;
    if (!isCommand && Date.now() - prev < cdMs) return false;
    this.cooldownByUser.set(cdKey, Date.now());

    await sock.sendMessage(group.groupJid, { react: { text: '🔎', key: msg?.key } }).catch(() => {});
    let statusKey: any = null;
    if (isCommand) {
      const statusSent = await sendQueue.editOrSendText(
        instanceId,
        sock,
        group.groupJid,
        `🔎 Buscando o PDF *"${query}"* primeiro no acervo pré-gravado e depois na internet... aguarde!`,
        { quoted: msg, reuseChatAnchor: true, trackAsChatAnchor: true, tenantId }
      );
      statusKey = statusSent?.key || null;
    }

    const result = await this.findAndDownloadPdf({
      tenantId,
      groupJid: group.groupJid,
      communityId: group.communityId,
      query,
      allowWebSearch: cfg?.allowWebSearch !== false,
      maxFileSizeMb: cfg?.maxFileSizeMb || 25,
    });

    if (result.found && result.buffer) {
      await sendQueue.enqueue(
        instanceId,
        async () => {
          await sock.sendMessage(
            group.groupJid,
            {
              document: result.buffer!,
              mimetype: 'application/pdf',
              fileName: result.fileName || 'documento.pdf',
              caption:
                `📄 *${result.title}*\n` +
                `📦 Tamanho: *${result.sizeMb} MB*\n` +
                `📚 Origem: *${result.sourceLabel}*`,
            },
            { quoted: statusKey ? undefined : msg }
          );
          await sock.sendMessage(group.groupJid, { react: { text: '✅', key: msg?.key } }).catch(() => {});
        },
        { tenantId }
      );

      if (statusKey?.id) {
        const relatedBlock =
          result.relatedCandidates && result.relatedCandidates.length > 0
            ? `\n\n📚 *Outros títulos parecidos no acervo:*\n` +
              result.relatedCandidates.map((r) => `• ${r.title}`).join('\n') +
              `\n_Peça qualquer um com \`!pdf nome do livro\`._`
            : '';
        await sendQueue
          .editOrSendText(
            instanceId,
            sock,
            group.groupJid,
            `✅ PDF enviado: *${result.title}* (${result.sizeMb} MB · ${result.sourceLabel})${relatedBlock}`,
            { editKey: statusKey, trackAsChatAnchor: true, tenantId }
          )
          .catch(() => {});
      }

      await logService
        .record({
          tenantId,
          instanceId,
          category: 'group_ops',
          severity: 'info',
          groupJid: group.groupJid,
          groupName: group.name,
          actorJid: senderJid,
          actorName: senderName,
          title: `PDF enviado (${result.origin}): "${result.title}"`,
          actionTaken: result.origin === 'preset' ? 'pdf_sent_preset' : 'pdf_sent_web',
          details: { query, fileName: result.fileName, sizeMb: result.sizeMb, url: result.url },
        })
        .catch(() => {});
      return true;
    }

    if (result.viewOnlyFallback) {
      await sock.sendMessage(group.groupJid, { react: { text: '📖', key: msg?.key } }).catch(() => {});
      const viewMsg =
        `📖 Encontrei *"${result.viewOnlyFallback.title}"* no acervo *${result.viewOnlyFallback.sourceLabel}*, ` +
        `mas o proprietário dessa pasta no Google Drive bloqueou o download direto (modo somente leitura).\n\n` +
        `🔗 *Abrir para leitura no Drive:* ${result.viewOnlyFallback.viewUrl}`;
      if (isCommand) {
        await sendQueue.editOrSendText(instanceId, sock, group.groupJid, viewMsg, {
          editKey: statusKey,
          quoted: statusKey ? undefined : msg,
          tenantId,
        });
      } else {
        await sendQueue.sendHumanizedText(instanceId, sock, group.groupJid, viewMsg, {
          quoted: msg,
          simulateTyping: false,
          tenantId,
        });
      }
      return true;
    }

    await sock.sendMessage(group.groupJid, { react: { text: '❌', key: msg?.key } }).catch(() => {});
    if (isCommand) {
      await sendQueue.editOrSendText(
        instanceId,
        sock,
        group.groupJid,
        `❌ ${result.reason || 'PDF não encontrado.'}`,
        { editKey: statusKey, quoted: statusKey ? undefined : msg, tenantId }
      );
      return true;
    }

    // Em detecção natural no chat, avisa gentilmente que não achou sem poluir demais
    await sendQueue.sendHumanizedText(
      instanceId,
      sock,
      group.groupJid,
      `📄 Procurei o PDF *"${query}"* nos links do nosso acervo e na internet aberta, mas não encontrei um arquivo público pronto para envio direto. Tente especificar o título exato usando \`!pdf <título completo>\`!`,
      { quoted: msg, simulateTyping: false, tenantId }
    );
    return true;
  }
}

export const pdfFinderService = new PdfFinderService();
