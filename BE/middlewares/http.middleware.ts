import crypto from 'node:crypto';
import zlib from 'node:zlib';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { z, type ZodSchema } from 'zod';
import { env } from '../config/env.js';
import { getRequestContext, logger, logSecurityEvent, requestContextStorage } from '../services/audit/logger.js';

export class AppError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(message: string, status = 500, code = 'INTERNAL_ERROR', details?: unknown) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Dados inválidos.', details?: unknown) {
    super(message, 400, 'VALIDATION_ERROR', details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Autenticação necessária.') {
    super(message, 401, 'UNAUTHORIZED');
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Permissão insuficiente para esta operação.') {
    super(message, 403, 'FORBIDDEN');
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Recurso não encontrado.') {
    super(message, 404, 'NOT_FOUND');
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Conflito com registro existente.') {
    super(message, 409, 'CONFLICT');
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(message = 'Tamanho do payload excede o limite permitido.') {
    super(message, 413, 'PAYLOAD_TOO_LARGE');
  }
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any> | any
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function validateRequest<
  B extends ZodSchema = ZodSchema,
  Q extends ZodSchema = ZodSchema,
  P extends ZodSchema = ZodSchema,
>(schemas: { body?: B; query?: Q; params?: P }): RequestHandler {
  return (req, res, next) => {
    try {
      if (schemas.params) {
        req.params = schemas.params.parse(req.params);
      }
      if (schemas.query) {
        req.query = schemas.query.parse(req.query);
      }
      if (schemas.body) {
        req.body = schemas.body.parse(req.body ?? {});
      }
      next();
    } catch (err) {
      if (err instanceof z.ZodError) {
        res.status(400).json({
          success: false,
          code: 'VALIDATION_ERROR',
          error: err.issues[0]?.message || 'Parâmetros de entrada inválidos.',
          issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        });
        return;
      }
      next(err);
    }
  };
}

const REQUEST_ID_SAFE_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incomingId = String(req.headers['x-request-id'] || '').trim();
  const requestId = REQUEST_ID_SAFE_REGEX.test(incomingId) ? incomingId : crypto.randomUUID();
  res.setHeader('X-Request-Id', requestId);

  const startedAt = performance.now();
  const ctx = {
    requestId,
    method: req.method,
    path: req.originalUrl || req.url,
    ip: req.ip || req.socket.remoteAddress || 'unknown',
    userId: undefined as string | undefined,
    tenantId: null as string | null | undefined,
  };

  requestContextStorage.run(ctx, () => {
    res.on('finish', () => {
      const durationMs = Math.round(performance.now() - startedAt);
      if (res.statusCode >= 500) {
        logger.error({ statusCode: res.statusCode, durationMs, method: req.method, path: ctx.path }, 'HTTP 5xx');
      } else if (res.statusCode === 401 || res.statusCode === 403 || res.statusCode === 429) {
        logger.debug({ statusCode: res.statusCode, durationMs, method: req.method, path: ctx.path }, 'HTTP Guard');
      } else if (req.path !== '/api/health') {
        logger.debug({ statusCode: res.statusCode, durationMs, method: req.method, path: ctx.path }, 'HTTP Request');
      }
    });
    next();
  });
}

/**
 * Compressão HTTP leve nativa (gzip/deflate) sem dependências externas,
 * ignorando streams SSE (/stream) e respostas pequenas/binárias já comprimidas.
 */
export function compressionMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (req.path.endsWith('/stream') || req.headers.accept === 'text/event-stream') {
    next();
    return;
  }
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  const useGzip = /\bgzip\b/i.test(acceptEncoding);
  if (!useGzip) {
    next();
    return;
  }

  const origJson = res.json.bind(res);
  res.json = ((body: any) => {
    if (res.headersSent) return origJson(body);
    try {
      const jsonStr = JSON.stringify(body);
      if (Buffer.byteLength(jsonStr, 'utf8') < 1024) {
        return origJson(body);
      }
      const compressed = zlib.gzipSync(jsonStr);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.removeHeader('Content-Length');
      return res.send(compressed);
    } catch {
      return origJson(body);
    }
  }) as typeof res.json;

  next();
}

export function globalErrorHandler(err: any, req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return;

  if (err?.type === 'entity.too.large' || err?.status === 413) {
    logSecurityEvent('payload_too_large', { limitBytes: err?.limit, length: err?.length });
    res.status(413).json({
      success: false,
      code: 'PAYLOAD_TOO_LARGE',
      error: 'Payload JSON excede o tamanho máximo permitido.',
    });
    return;
  }

  if (err instanceof SyntaxError && (err as any)?.status === 400 && 'body' in err) {
    res.status(400).json({
      success: false,
      code: 'MALFORMED_JSON',
      error: 'JSON malformado na requisição.',
    });
    return;
  }

  const status = Number(err?.status || err?.statusCode) || 500;
  const code = err?.code || (status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR');
  const requestId = getRequestContext()?.requestId;

  if (status >= 500) {
    logger.error({ requestId, err: err?.message || err, stack: err?.stack, path: req.originalUrl }, '[HTTP 500]');
  }

  const safeError =
    status >= 500
      ? env.nodeEnv === 'production'
        ? 'Erro interno no servidor.'
        : err?.message || 'Erro interno no servidor.'
      : err?.message || 'Requisição inválida.';

  res.status(status).json({
    success: false,
    code,
    error: safeError,
    ...(requestId ? { requestId } : {}),
    ...(err?.details && status < 500 ? { details: err.details } : {}),
  });
}
