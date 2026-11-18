import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { idempotencyRepository } from '../repositories/idempotencyRepository.js';
import { logSecurityEvent } from '../services/audit/logger.js';

export interface IdempotencyOptions {
  /** Se true, rejeita requisições sem header Idempotency-Key com HTTP 400 */
  required?: boolean;
  /** Tempo de retenção da chave em horas (padrão 24h) */
  ttlHours?: number;
  /** Prefixo explícito do escopo de rota */
  routeKey?: string;
}

const KEY_REGEX = /^[a-zA-Z0-9_.:-]{8,128}$/;

function stablePayloadHash(req: Request): string {
  const raw = JSON.stringify({
    method: req.method,
    path: req.baseUrl + req.path,
    body: req.body ?? null,
    query: req.query ?? null,
  });
  return crypto.createHash('sha256').update(raw).digest('hex');
}

/**
 * Middleware de Idempotência transacional (compatível com MySQL e SQLite).
 * Intercepta `Idempotency-Key`, bloqueia conflitos de payload (409) e faz replay seguro de respostas 2xx.
 */
export function supportIdempotency(options: IdempotencyOptions = {}) {
  const ttlHours = Math.max(1, options.ttlHours ?? 24);

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const rawKey = String(req.headers['idempotency-key'] || req.headers['x-idempotency-key'] || '').trim();
    if (!rawKey) {
      if (options.required) {
        res.status(400).json({
          success: false,
          code: 'IDEMPOTENCY_KEY_REQUIRED',
          error: 'Cabeçalho Idempotency-Key é obrigatório nesta operação.',
        });
        return;
      }
      next();
      return;
    }

    if (!KEY_REGEX.test(rawKey)) {
      res.status(400).json({
        success: false,
        code: 'INVALID_IDEMPOTENCY_KEY',
        error: 'Idempotency-Key inválido (use 8-128 caracteres alfanuméricos, ".", "-", "_", ":").',
      });
      return;
    }

    const tenantId = req.effectiveTenantId || req.user?.userId || req.ip || 'public';
    const routeKey = options.routeKey || `${req.method}:${req.baseUrl}${req.path}`;
    const reqHash = stablePayloadHash(req);

    try {
      const existing = await idempotencyRepository.findByKey(tenantId, routeKey, rawKey);

      if (existing) {
        const expired = existing.expires_at && new Date(existing.expires_at).getTime() < Date.now();
        if (expired) {
          await idempotencyRepository.deleteById(existing.id);
        } else {
          if (existing.request_hash !== reqHash) {
            logSecurityEvent('idempotency_payload_mismatch', { tenantId, routeKey });
            res.status(409).json({
              success: false,
              code: 'IDEMPOTENCY_CONFLICT',
              error: 'Idempotency-Key reutilizada com payload diferente.',
            });
            return;
          }
          if (existing.status === 'completed' && existing.response_body_json) {
            res.setHeader('X-Idempotent-Replay', 'true');
            const parsedBody = JSON.parse(existing.response_body_json);
            res.status(Number(existing.response_status || 200)).json(parsedBody);
            return;
          }
          if (existing.status === 'in_progress') {
            res.status(409).json({
              success: false,
              code: 'IDEMPOTENCY_IN_PROGRESS',
              error: 'Requisição idêntica ainda está em processamento.',
            });
            return;
          }
        }
      }

      const recordId = uuidv4();
      const acquired = await idempotencyRepository.tryAcquire({
        id: recordId,
        tenantId,
        idempotencyKey: rawKey,
        routeKey,
        requestHash: reqHash,
        ttlHours,
      });

      if (!acquired) {
        res.status(409).json({
          success: false,
          code: 'IDEMPOTENCY_IN_PROGRESS',
          error: 'Requisição concorrente detectada com o mesmo Idempotency-Key.',
        });
        return;
      }

      const origJson = res.json.bind(res);
      let persisted = false;
      res.json = ((body: any) => {
        if (!persisted) {
          persisted = true;
          const statusCode = res.statusCode || 200;
          if (statusCode >= 200 && statusCode < 300) {
            idempotencyRepository.markCompleted(recordId, statusCode, JSON.stringify(body ?? {})).catch(() => {});
          } else {
            idempotencyRepository.deleteById(recordId).catch(() => {});
          }
        }
        return origJson(body);
      }) as typeof res.json;

      res.on('close', () => {
        if (!persisted) {
          idempotencyRepository.deleteInProgressById(recordId).catch(() => {});
        }
      });

      next();
    } catch (err) {
      next(err);
    }
  };
}
