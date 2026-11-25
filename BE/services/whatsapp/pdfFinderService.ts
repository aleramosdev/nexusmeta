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
}

export interface PdfSearchCandidate {
  title: string;
  url: string;
  sourceLabel: string;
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
  reason?: string;
}

const INDEX_TTL_MS = 6 * 3600_000; // 6 horas

export function normalizeDownloadablePdfUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  // Converte link compartilhável do Google Drive em link de download direto (suporta arquivos grandes sem tela HTML de confirmação)
  const driveFileMatch = trimmed.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,})/i);
  if (driveFileMatch?.[1]) {
    return `https://drive.usercontent.google.com/download?id=${driveFileMatch[1]}&export=download&confirm=t`;
  }
  const driveOpenMatch = trimmed.match(/drive\.google\.com\/(?:open|uc)\?[^#]*id=([A-Za-z0-9_-]{10,})/i);
  if (driveOpenMatch?.[1]) {
    return `https://drive.usercontent.google.com/download?id=${driveOpenMatch[1]}&export=download&confirm=t`;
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
  // Assinatura mágica %PDF- dentro dos primeiros 16 bytes
  const head = buf.subarray(0, 16).toString('latin1');
  return head.includes('%PDF-');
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
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

class PdfFinderService {
  private readonly cooldownByUser = new Map<string, number>();

  /**
   * Detecta pedidos naturais de PDF em Português (ex: "alguém tem o pdf do livro X?", "cadê a apostila Y em pdf?").
   */
  public detectNaturalPdfRequest(text: string): string | null {
    const raw = String(text || '').trim();
    if (raw.length < 10 || raw.length > 260 || /^[!/\.#]/.test(raw)) return null;
    if (!/\bpdf\b/i.test(raw)) return null;

    const intentRe =
      /(?:algu[eé]m\s+(?:tem|possui|consegue|manda|envia|sabe|pode)|voc[eê]s?\s+t[eê]m|quem\s+tem|cad[eê]|procuro|preciso|quero|pode\s+(?:mandar|enviar|passar)|manda|envia|baixa|baixar|achar|encontrar|consegue|tem\s+(?:o|a|um|uma|em|esse|essa|pdf))/i;
    if (!intentRe.test(raw)) return null;

    // Remove frases introdutórias para isolar o nome real do livro/material
    let query = raw
      .replace(/\b(?:por favor|pfv|pf|obrigad[oa]|galera|pessoal|gente|amigos|bot|oi|ol[aá])\b/gi, ' ')
      .replace(
        /\b(?:algu[eé]m|quem|voc[eê]s?|tem|possui|consegue|sabe|onde|achar|encontrar|baixar|baixa|pode|poderia|passa|passar|manda|mandar|envia|enviar|preciso|procuro|quero|cad[eê]|dispon[ií]vel|para\s+download|em\s+pdf|no\s+pdf|de\s+pdf|o\s+pdf|a\s+pdf|um\s+pdf|pdf)\b/gi,
        ' '
      )
      .replace(/^(?:\s*(?:d[eoas]|sobre|do\s+livro|da\s+apostila|o\s+livro|a\s+apostila)\s+)+/i, '')
      .replace(/[?!.,;:()[\]"']+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (query.length < 3) return null;
    return query.slice(0, 120);
  }

  public async indexDirectorySource(source: PdfLibrarySourceRow): Promise<IndexedPdfItem[]> {
    const cleanUrl = String(source.url || '').trim();
    if (!isSafePublicHttpUrl(cleanUrl)) return [];

    try {
      const res = await resilientFetch(
        'pdf-dir-index',
        cleanUrl,
        {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; NexusWABot/2.0)',
            Accept: 'text/html,application/xhtml+xml,application/json;q=0.9',
          },
        },
        { timeoutMs: 12_000, retries: 0 }
      );
      if (!res.ok) return [];
      const body = (await res.text()).slice(0, 350_000);
      const base = new URL(cleanUrl);
      const found = new Map<string, IndexedPdfItem>();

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
        const looksPdf =
          /\.pdf(?:\?|#|$)/i.test(absUrl) ||
          /drive\.google\.com\/file\/d\//i.test(absUrl) ||
          /\bpdf\b/i.test(label);
        if (!looksPdf || !isSafePublicHttpUrl(absUrl)) continue;
        const normalized = normalizeDownloadablePdfUrl(absUrl);
        const fallbackName = decodeURIComponent(absUrl.split('/').pop() || 'arquivo.pdf').replace(/\?.*$/, '');
        found.set(normalized, {
          title: (label && label.length >= 3 ? label : fallbackName).slice(0, 180),
          url: normalized,
        });
        if (found.size >= 250) break;
      }

      const items = Array.from(found.values());
      await communityEngagementRepository
        .updatePdfSourceIndex(source.tenant_id, source.id, JSON.stringify(items))
        .catch(() => {});
      return items;
    } catch {
      return [];
    }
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

    const qTokens = tokenizePtBr(params.query);
    if (!qTokens.length) return [];

    const candidates: PdfSearchCandidate[] = [];

    for (const src of sources) {
      let tags: string[] = [];
      try {
        const parsed = JSON.parse(src.tags_json || '[]');
        if (Array.isArray(parsed)) tags = parsed.map(String);
      } catch {}

      if (src.source_kind === 'direct_pdf') {
        const haystack = `${src.title} ${tags.join(' ')} ${src.url}`;
        const score = scoreChunkRelevance(qTokens, haystack, src.scope_type === 'GROUP');
        // Exige aderência real além do bônus de escopo
        const baseScore = score - (src.scope_type === 'GROUP' ? 1.5 : 0);
        if (baseScore >= 2.0) {
          candidates.push({
            title: src.title,
            url: normalizeDownloadablePdfUrl(src.url),
            sourceLabel: `Acervo do Grupo (${src.title})`,
            origin: 'preset',
            score: score + 5, // prioridade sobre internet
          });
        }
        continue;
      }

      // Página / Diretório com múltiplos PDFs
      let items: IndexedPdfItem[] = [];
      const lastIdxMs = src.last_indexed_at ? new Date(src.last_indexed_at).getTime() : 0;
      const isFresh = lastIdxMs > 0 && Date.now() - lastIdxMs < INDEX_TTL_MS && src.indexed_items_json;
      if (isFresh) {
        try {
          const parsed = JSON.parse(src.indexed_items_json || '[]');
          if (Array.isArray(parsed)) items = parsed;
        } catch {}
      } else {
        items = await this.indexDirectorySource(src);
      }

      for (const item of items) {
        const haystack = `${item.title} ${src.title} ${tags.join(' ')} ${item.url}`;
        const score = scoreChunkRelevance(qTokens, haystack, src.scope_type === 'GROUP');
        const baseScore = score - (src.scope_type === 'GROUP' ? 1.5 : 0);
        if (baseScore >= 2.0) {
          candidates.push({
            title: item.title,
            url: normalizeDownloadablePdfUrl(item.url),
            sourceLabel: `Acervo (${src.title})`,
            origin: 'preset',
            score: score + 4,
          });
        }
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    return candidates.slice(0, 6);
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

    // Executa os 3 motores abertos em paralelo para resposta rápida (~3x mais veloz)
    const searchDdg = async () => {
      const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(`${clean} filetype:pdf`)}`;
      const res = await resilientFetch(
        'ddg-pdf-search',
        ddgUrl,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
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
  ): Promise<{ ok: true; buffer: Buffer; finalUrl: string } | { ok: false; reason: string }> {
    const maxBytes = Math.max(1, Math.min(50, Number(maxFileSizeMb || 25))) * 1024 * 1024;
    let currentUrl = normalizeDownloadablePdfUrl(rawUrl);

    for (let hop = 0; hop < 4; hop++) {
      if (!isSafePublicHttpUrl(currentUrl)) {
        return { ok: false, reason: 'URL bloqueada por segurança anti-SSRF.' };
      }

      const res = await resilientFetch(
        'pdf-download',
        currentUrl,
        {
          redirect: 'manual',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            Accept: 'application/pdf,application/octet-stream,*/*;q=0.8',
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
      if (!isValidPdfBuffer(buf)) {
        return { ok: false, reason: 'O link retornou uma página/arquivo que não é um PDF válido.' };
      }
      return { ok: true, buffer: buf, finalUrl: currentUrl };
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

    // Etapa 1: Links pré-gravados do admin
    const presetCandidates = await this.searchPresetSources({
      tenantId: params.tenantId,
      groupJid: params.groupJid,
      communityId: params.communityId,
      query: cleanQuery,
    });

    for (const cand of presetCandidates) {
      const dl = await this.downloadAndVerifyPdf(cand.url, maxMb);
      if (dl.ok) {
        return {
          found: true,
          origin: 'preset',
          title: cand.title,
          url: dl.finalUrl,
          sourceLabel: cand.sourceLabel,
          fileName: sanitizePdfFilename(cand.title),
          sizeMb: (dl.buffer.length / (1024 * 1024)).toFixed(2),
          buffer: dl.buffer,
        };
      }
    }

    // Etapa 2: Busca global na internet (se habilitada)
    if (params.allowWebSearch === false) {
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
      const statusSent = await sendQueue.sendHumanizedText(
        instanceId,
        sock,
        group.groupJid,
        `🔎 Buscando o PDF *"${query}"* primeiro no acervo pré-gravado e depois na internet... aguarde!`,
        { quoted: msg, simulateTyping: false, splitLongMessages: false, tenantId }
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
        await sendQueue
          .editOrSendText(
            instanceId,
            sock,
            group.groupJid,
            `✅ PDF enviado: *${result.title}* (${result.sizeMb} MB · ${result.sourceLabel})`,
            { editKey: statusKey, tenantId }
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
