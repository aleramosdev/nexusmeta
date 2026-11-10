import crypto from 'node:crypto';
import { query } from '../database/connection.js';

export interface MediaHashRecord {
  id: string;
  hash: string;
  media_type: 'sticker' | 'image' | 'audio' | 'video' | 'text' | 'emoji';
  verdict: 'allowed' | 'blocked' | 'needs_review';
  category: string;
  reason: string | null;
  hit_count: number;
  first_seen_group_id: string | null;
  first_seen_sender_phone: string | null;
  last_hit_at: string;
  created_at: string;
}

export class MediaHashService {
  // Cache em memória de alta performance para evitar overhead de rede/SQL em mensagens ultra rápidas
  private readonly memoryCache = new Map<string, { record: MediaHashRecord; expiresAt: number }>();
  private readonly CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutos

  /**
   * Gera o hash SHA-256 de qualquer buffer (imagem, figurinha, áudio) ou string (texto, emojis)
   */
  public generateHash(payload: Buffer | string): string {
    const hash = crypto.createHash('sha256');
    if (typeof payload === 'string') {
      // Normaliza texto removendo espaços redundantes e normalizando caracteres
      const normalized = payload.trim().toLowerCase().normalize('NFD');
      hash.update(normalized, 'utf8');
    } else {
      hash.update(payload);
    }
    return hash.digest('hex');
  }

  /**
   * Consulta o banco de dados e cache para verificar se a mídia ou conteúdo já possui veredito conhecido
   */
  public async checkHash(hash: string): Promise<MediaHashRecord | null> {
    const cached = this.memoryCache.get(hash);
    if (cached && cached.expiresAt > Date.now()) {
      // Incrementa hit assincronamente sem travar o pipeline
      this.incrementHitCount(hash).catch(() => {});
      return cached.record;
    }

    try {
      const rows: any[] = await query(
        `SELECT id, hash, media_type, verdict, category, reason, hit_count,
                first_seen_group_id, first_seen_sender_phone, last_hit_at, created_at
         FROM media_hashes
         WHERE hash = ?
         LIMIT 1`,
        [hash]
      );

      if (rows && rows.length > 0) {
        const record = rows[0] as MediaHashRecord;
        this.memoryCache.set(hash, {
          record,
          expiresAt: Date.now() + this.CACHE_TTL_MS,
        });

        // Incrementa o contador de hits (economizou 1 chamada de IA)
        this.incrementHitCount(hash).catch(() => {});
        return record;
      }
    } catch (err: any) {
      console.warn('[MEDIA HASH] Erro ao consultar hash:', err?.message || err);
    }

    return null;
  }

  /**
   * Registra um novo hash analisado pela IA ou configurado manualmente pelo administrador
   */
  public async registerHash(data: {
    hash: string;
    mediaType: 'sticker' | 'image' | 'audio' | 'video' | 'text' | 'emoji';
    verdict: 'allowed' | 'blocked' | 'needs_review';
    category?: string;
    reason?: string;
    groupId?: string;
    senderPhone?: string;
  }): Promise<MediaHashRecord> {
    const id = crypto.randomUUID();
    const category = data.category || (data.verdict === 'blocked' ? 'prohibited' : 'safe');
    const reason = data.reason || (data.verdict === 'blocked' ? 'Conteúdo não permitido pelas regras' : 'Conteúdo aprovado');

    try {
      await query(
        `INSERT INTO media_hashes
          (id, hash, media_type, verdict, category, reason, hit_count, first_seen_group_id, first_seen_sender_phone)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
         ON DUPLICATE KEY UPDATE
          verdict = VALUES(verdict),
          category = VALUES(category),
          reason = VALUES(reason),
          hit_count = hit_count + 1`,
        [
          id,
          data.hash,
          data.mediaType,
          data.verdict,
          category,
          reason,
          data.groupId || null,
          data.senderPhone || null,
        ]
      );

      const record: MediaHashRecord = {
        id,
        hash: data.hash,
        media_type: data.mediaType,
        verdict: data.verdict,
        category,
        reason,
        hit_count: 1,
        first_seen_group_id: data.groupId || null,
        first_seen_sender_phone: data.senderPhone || null,
        last_hit_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
      };

      this.memoryCache.set(data.hash, {
        record,
        expiresAt: Date.now() + this.CACHE_TTL_MS,
      });

      return record;
    } catch (err: any) {
      console.error('[MEDIA HASH] Erro ao registrar hash:', err?.message || err);
      throw err;
    }
  }

  /**
   * Atualiza o veredito de um hash (ex: administrador desmarca uma figurinha ou bloqueia manualmente)
   */
  public async updateVerdict(
    hash: string,
    verdict: 'allowed' | 'blocked' | 'needs_review',
    reason?: string
  ): Promise<boolean> {
    try {
      await query(
        `UPDATE media_hashes
         SET verdict = ?, reason = COALESCE(?, reason)
         WHERE hash = ?`,
        [verdict, reason || null, hash]
      );

      // Invalida cache
      this.memoryCache.delete(hash);
      return true;
    } catch (err: any) {
      console.error('[MEDIA HASH] Erro ao atualizar veredito:', err?.message || err);
      return false;
    }
  }

  /**
   * Incrementa o contador de hits de um hash conhecido
   */
  public async incrementHitCount(hash: string): Promise<void> {
    try {
      await query(`UPDATE media_hashes SET hit_count = hit_count + 1 WHERE hash = ?`, [hash]);
      const cached = this.memoryCache.get(hash);
      if (cached) {
        cached.record.hit_count++;
      }
    } catch {
      // silencioso
    }
  }

  /**
   * Lista os hashes registrados para exibição no painel de moderação
   */
  public async listHashes(options?: {
    verdict?: string;
    mediaType?: string;
    limit?: number;
    search?: string;
  }): Promise<MediaHashRecord[]> {
    const limit = Math.min(200, options?.limit || 50);
    const conditions: string[] = ['1=1'];
    const params: any[] = [];

    if (options?.verdict) {
      conditions.push('verdict = ?');
      params.push(options.verdict);
    }
    if (options?.mediaType) {
      conditions.push('media_type = ?');
      params.push(options.mediaType);
    }
    if (options?.search) {
      conditions.push('(reason LIKE ? OR category LIKE ? OR hash LIKE ?)');
      params.push(`%${options.search}%`, `%${options.search}%`, `%${options.search}%`);
    }

    params.push(limit);

    try {
      const rows: any[] = await query(
        `SELECT id, hash, media_type, verdict, category, reason, hit_count,
                first_seen_group_id, first_seen_sender_phone, last_hit_at, created_at
         FROM media_hashes
         WHERE ${conditions.join(' AND ')}
         ORDER BY last_hit_at DESC
         LIMIT ?`,
        params
      );
      return rows as MediaHashRecord[];
    } catch (err: any) {
      console.error('[MEDIA HASH] Erro ao listar hashes:', err?.message || err);
      return [];
    }
  }

  /**
   * Estatísticas de economia de IA e métricas de moderação hasheada
   */
  public async getStats(): Promise<{
    totalHashes: number;
    blockedCount: number;
    allowedCount: number;
    reviewCount: number;
    totalHitsSaved: number;
    estimatedTokensSaved: number;
  }> {
    try {
      const rows: any[] = await query(`
        SELECT
          COUNT(*) as totalHashes,
          SUM(CASE WHEN verdict = 'blocked' THEN 1 ELSE 0 END) as blockedCount,
          SUM(CASE WHEN verdict = 'allowed' THEN 1 ELSE 0 END) as allowedCount,
          SUM(CASE WHEN verdict = 'needs_review' THEN 1 ELSE 0 END) as reviewCount,
          COALESCE(SUM(hit_count - 1), 0) as totalHitsSaved
        FROM media_hashes
      `);

      const stats = rows[0] || {};
      const totalHitsSaved = Math.max(0, Number(stats.totalHitsSaved || 0));
      // Cada análise de imagem/mídia consome em média 800 a 1.200 tokens
      const estimatedTokensSaved = totalHitsSaved * 1000;

      return {
        totalHashes: Number(stats.totalHashes || 0),
        blockedCount: Number(stats.blockedCount || 0),
        allowedCount: Number(stats.allowedCount || 0),
        reviewCount: Number(stats.reviewCount || 0),
        totalHitsSaved,
        estimatedTokensSaved,
      };
    } catch (err: any) {
      console.warn('[MEDIA HASH] Erro ao obter estatísticas:', err?.message || err);
      return {
        totalHashes: 0,
        blockedCount: 0,
        allowedCount: 0,
        reviewCount: 0,
        totalHitsSaved: 0,
        estimatedTokensSaved: 0,
      };
    }
  }
}

export const mediaHashService = new MediaHashService();
