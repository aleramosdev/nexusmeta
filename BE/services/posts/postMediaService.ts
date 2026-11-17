import crypto from 'node:crypto';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../../BD/connection.js';
import { NotFoundError, ValidationError } from '../../middlewares/http.middleware.js';
import type { PostMediaAssetMeta } from '../../types/index.js';
import { isSafePublicHttpUrl } from '../security/urlSafety.js';

export type PostMediaType = 'image' | 'video' | 'audio' | 'document' | 'sticker';

const MAX_RAW_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_URL_FETCH_BYTES = 15 * 1024 * 1024;

const ALLOWED_MIME_TYPES: Record<string, PostMediaType> = {
  'image/jpeg': 'image',
  'image/jpg': 'image',
  'image/png': 'image',
  'image/webp': 'image',
  'image/gif': 'image',
  'video/mp4': 'video',
  'video/3gpp': 'video',
  'video/quicktime': 'video',
  'audio/mpeg': 'audio',
  'audio/mp3': 'audio',
  'audio/ogg': 'audio',
  'audio/mp4': 'audio',
  'audio/aac': 'audio',
  'audio/wav': 'audio',
  'audio/webm': 'audio',
  'application/pdf': 'document',
  'text/plain': 'document',
  'text/csv': 'document',
  'application/zip': 'document',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'document',
};

function sanitizeFileName(raw: string, fallbackExt: string): string {
  const base = String(raw || 'midia')
    .replace(/[/\\?%*:|"<>]/g, '_')
    .trim()
    .slice(0, 140);
  if (!base) return `arquivo.${fallbackExt}`;
  return base.includes('.') ? base : `${base}.${fallbackExt}`;
}

function inferExtFromMime(mime: string): string {
  const clean = mime.toLowerCase().split(';')[0].trim();
  const map: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'video/mp4': 'mp4',
    'audio/mpeg': 'mp3',
    'audio/ogg': 'ogg',
    'application/pdf': 'pdf',
    'text/plain': 'txt',
    'text/csv': 'csv',
    'application/zip': 'zip',
  };
  return map[clean] || 'bin';
}

function parseDataUrlOrBase64(raw: string, providedMime?: string): { buffer: Buffer; mimeType: string } {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    throw new ValidationError('Dados do arquivo ausentes para upload.');
  }

  const dataUrlMatch = /^data:([^;,]+)(?:;charset=[^;]+)?;base64,([A-Za-z0-9+/=\s]+)$/i.exec(trimmed);
  if (dataUrlMatch) {
    const mimeType = dataUrlMatch[1].toLowerCase().trim();
    const buffer = Buffer.from(dataUrlMatch[2].replace(/\s+/g, ''), 'base64');
    return { buffer, mimeType };
  }

  const cleanMime = String(providedMime || '').toLowerCase().split(';')[0].trim();
  if (!cleanMime) {
    throw new ValidationError('MIME type do arquivo não informado.');
  }
  const buffer = Buffer.from(trimmed.replace(/\s+/g, ''), 'base64');
  return { buffer, mimeType: cleanMime };
}

class PostMediaService {
  public async uploadAsset(params: {
    tenantId: string;
    fileName?: string;
    mimeType?: string;
    dataBase64: string;
    requestedMediaType?: PostMediaType;
  }): Promise<PostMediaAssetMeta> {
    const parsed = parseDataUrlOrBase64(params.dataBase64, params.mimeType);
    const detectedType = ALLOWED_MIME_TYPES[parsed.mimeType];
    if (!detectedType) {
      throw new ValidationError(`Tipo de arquivo não suportado (${parsed.mimeType}). Use imagem, vídeo MP4, áudio ou PDF/documento.`);
    }

    if (parsed.buffer.length === 0 || parsed.buffer.length > MAX_RAW_UPLOAD_BYTES) {
      throw new ValidationError(
        `Tamanho do arquivo inválido (${Math.round(parsed.buffer.length / 1024)} KB). Limite máximo por envio: 15 MB.`
      );
    }

    const effectiveMediaType: PostMediaType =
      params.requestedMediaType === 'sticker' && detectedType === 'image' ? 'sticker' : detectedType;

    let finalBuffer = parsed.buffer;
    let finalMime = parsed.mimeType === 'image/jpg' ? 'image/jpeg' : parsed.mimeType;
    let width: number | null = null;
    let height: number | null = null;

    if (effectiveMediaType === 'sticker') {
      const converted = await sharp(parsed.buffer)
        .rotate()
        .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .webp({ quality: 86 })
        .toBuffer({ resolveWithObject: true });
      finalBuffer = converted.data;
      finalMime = 'image/webp';
      width = converted.info.width;
      height = converted.info.height;
    } else if (effectiveMediaType === 'image' && finalMime !== 'image/gif') {
      try {
        const meta = await sharp(parsed.buffer).rotate().metadata();
        const hasAlpha = Boolean(meta.hasAlpha);
        const pipeline = sharp(parsed.buffer)
          .rotate()
          .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true });
        const out = hasAlpha
          ? await pipeline.webp({ quality: 84 }).toBuffer({ resolveWithObject: true })
          : await pipeline.jpeg({ quality: 84, mozjpeg: true }).toBuffer({ resolveWithObject: true });

        if (out.data.length < parsed.buffer.length || (meta.width || 0) > 1600 || (meta.height || 0) > 1600) {
          finalBuffer = out.data;
          finalMime = hasAlpha ? 'image/webp' : 'image/jpeg';
          width = out.info.width;
          height = out.info.height;
        } else {
          width = meta.width ?? null;
          height = meta.height ?? null;
        }
      } catch {
        // Mantém buffer original se imagem tiver metadados atípicos
      }
    }

    const sha256 = crypto.createHash('sha256').update(finalBuffer).digest('hex');
    const existing = await query<any>(
      `SELECT id, tenant_id, file_name, media_type, mime_type, size_bytes, original_size_bytes, width, height, sha256, created_at
       FROM post_media_assets
       WHERE tenant_id = ? AND sha256 = ? AND media_type = ?
       LIMIT 1`,
      [params.tenantId, sha256, effectiveMediaType]
    ).catch(() => []);

    if (existing.length > 0) {
      return this.mapMetaRow(existing[0]);
    }

    const id = uuidv4();
    const safeName = sanitizeFileName(params.fileName || 'midia', inferExtFromMime(finalMime));
    await exec(
      `INSERT INTO post_media_assets (
        id, tenant_id, file_name, media_type, mime_type, size_bytes, original_size_bytes, width, height, sha256, binary_data
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        params.tenantId,
        safeName,
        effectiveMediaType,
        finalMime,
        finalBuffer.length,
        parsed.buffer.length,
        width,
        height,
        sha256,
        finalBuffer,
      ]
    );

    const saved = await query<any>(
      `SELECT id, tenant_id, file_name, media_type, mime_type, size_bytes, original_size_bytes, width, height, sha256, created_at
       FROM post_media_assets WHERE id = ? LIMIT 1`,
      [id]
    );
    return this.mapMetaRow(saved[0]);
  }

  public async listAssets(tenantId: string): Promise<PostMediaAssetMeta[]> {
    const rows = await query<any>(
      `SELECT id, tenant_id, file_name, media_type, mime_type, size_bytes, original_size_bytes, width, height, sha256, created_at
       FROM post_media_assets
       WHERE tenant_id = ?
       ORDER BY created_at DESC
       LIMIT 80`,
      [tenantId]
    ).catch(() => []);
    return rows.map((r) => this.mapMetaRow(r));
  }

  public async getAssetBinary(
    tenantId: string,
    mediaId: string
  ): Promise<{ id: string; fileName: string; mediaType: PostMediaType; mimeType: string; buffer: Buffer } | null> {
    const rows = await query<any>(
      `SELECT id, file_name, media_type, mime_type, binary_data
       FROM post_media_assets
       WHERE id = ? AND tenant_id = ?
       LIMIT 1`,
      [mediaId, tenantId]
    );
    if (!rows.length) return null;
    const r = rows[0];
    const buffer = Buffer.isBuffer(r.binary_data) ? r.binary_data : Buffer.from(r.binary_data);
    return {
      id: r.id,
      fileName: r.file_name,
      mediaType: r.media_type,
      mimeType: r.mime_type,
      buffer,
    };
  }

  public async deleteAsset(tenantId: string, mediaId: string): Promise<void> {
    const res = await exec(`DELETE FROM post_media_assets WHERE id = ? AND tenant_id = ?`, [mediaId, tenantId]);
    if (!res.affectedRows) {
      throw new NotFoundError('Arquivo de mídia não encontrado.');
    }
  }

  public async resolveMediaBuffer(
    tenantId: string,
    mediaAssetId?: string | null,
    mediaUrl?: string | null
  ): Promise<{
    buffer: Buffer;
    mimeType: string;
    fileName: string;
    source: 'mysql_asset' | 'public_url';
  }> {
    if (mediaAssetId) {
      const asset = await this.getAssetBinary(tenantId, mediaAssetId);
      if (!asset) {
        throw new NotFoundError('Mídia anexada não encontrada no acervo do workspace.');
      }
      return {
        buffer: asset.buffer,
        mimeType: asset.mimeType,
        fileName: asset.fileName,
        source: 'mysql_asset',
      };
    }

    const cleanUrl = String(mediaUrl || '').trim();
    if (!cleanUrl || !isSafePublicHttpUrl(cleanUrl)) {
      throw new ValidationError('URL da mídia inválida ou bloqueada pela política anti-SSRF.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    try {
      let currentUrl = cleanUrl;
      let resp: Response | null = null;
      for (let hop = 0; hop <= 3; hop++) {
        if (!isSafePublicHttpUrl(currentUrl)) {
          throw new ValidationError('Redirecionamento da mídia bloqueado pela política anti-SSRF.');
        }
        resp = await fetch(currentUrl, { signal: controller.signal, redirect: 'manual' });
        if (resp.status >= 300 && resp.status < 400) {
          const location = resp.headers.get('location');
          if (!location || hop === 3) {
            throw new ValidationError('Excesso de redirecionamentos ou destino inválido ao baixar mídia remota.');
          }
          currentUrl = new URL(location, currentUrl).toString();
          continue;
        }
        break;
      }

      if (!resp || !resp.ok) {
        throw new Error(`HTTP ${resp?.status || 502} ao baixar mídia`);
      }
      const declaredLen = Number(resp.headers.get('content-length') || 0);
      if (declaredLen > MAX_URL_FETCH_BYTES) {
        throw new ValidationError('Mídia remota ultrapassa o limite de 15 MB.');
      }

      const rawContentType = String(resp.headers.get('content-type') || 'application/octet-stream')
        .split(';')[0]
        .trim()
        .toLowerCase();
      if (
        rawContentType === 'text/html' ||
        rawContentType === 'application/xhtml+xml' ||
        rawContentType === 'image/svg+xml' ||
        rawContentType.includes('javascript')
      ) {
        throw new ValidationError(`Tipo de conteúdo remoto não permitido para mídia (${rawContentType}).`);
      }

      const arr = await resp.arrayBuffer();
      const buffer = Buffer.from(arr);
      if (buffer.length === 0 || buffer.length > MAX_URL_FETCH_BYTES) {
        throw new ValidationError('Mídia remota vazia ou acima de 15 MB.');
      }

      let mimeType = rawContentType;
      if (!ALLOWED_MIME_TYPES[mimeType]) {
        const ext = currentUrl.split('?')[0].split('#')[0].split('.').pop()?.toLowerCase() || '';
        const extMimeMap: Record<string, string> = {
          jpg: 'image/jpeg',
          jpeg: 'image/jpeg',
          png: 'image/png',
          webp: 'image/webp',
          gif: 'image/gif',
          mp4: 'video/mp4',
          mp3: 'audio/mpeg',
          ogg: 'audio/ogg',
          pdf: 'application/pdf',
        };
        if (mimeType === 'application/octet-stream' && extMimeMap[ext]) {
          mimeType = extMimeMap[ext];
        } else {
          throw new ValidationError(`Tipo MIME remoto não suportado (${mimeType}).`);
        }
      }

      const urlPathName = (() => {
        try {
          const p = new URL(currentUrl).pathname.split('/').pop() || '';
          return sanitizeFileName(p, inferExtFromMime(mimeType));
        } catch {
          return `midia.${inferExtFromMime(mimeType)}`;
        }
      })();
      return { buffer, mimeType, fileName: urlPathName, source: 'public_url' };
    } finally {
      clearTimeout(timer);
    }
  }

  public async resolveImagePartForAi(
    tenantId: string,
    mediaAssetId?: string | null,
    mediaUrl?: string | null
  ): Promise<{ mimeType: string; base64: string } | undefined> {
    if (!mediaAssetId && !mediaUrl) return undefined;
    try {
      const resolved = await this.resolveMediaBuffer(tenantId, mediaAssetId, mediaUrl);
      if (!resolved.mimeType.startsWith('image/')) return undefined;
      const resized = await sharp(resolved.buffer)
        .rotate()
        .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 80 })
        .toBuffer();
      return {
        mimeType: 'image/jpeg',
        base64: resized.toString('base64'),
      };
    } catch {
      return undefined;
    }
  }

  private mapMetaRow(r: any): PostMediaAssetMeta {
    return {
      id: r.id,
      tenantId: r.tenant_id,
      fileName: r.file_name,
      mediaType: r.media_type,
      mimeType: r.mime_type,
      sizeBytes: Number(r.size_bytes || 0),
      originalSizeBytes: Number(r.original_size_bytes || r.size_bytes || 0),
      width: r.width !== null && r.width !== undefined ? Number(r.width) : null,
      height: r.height !== null && r.height !== undefined ? Number(r.height) : null,
      sha256: r.sha256,
      url: `/api/posts/media/${r.id}`,
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    };
  }
}

export const postMediaService = new PostMediaService();
