import type { CorsOptions } from 'cors';
import type { NextFunction, Request, Response } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { env } from '../config/env.js';
import { logSecurityEvent } from '../services/audit/logger.js';

const FORBIDDEN_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_OBJECT_DEPTH = 20;

export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self' https: wss:; font-src 'self' data:; manifest-src 'self'; worker-src 'self' blob:; frame-ancestors 'self';"
  );

  const isSecureTransport =
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https' ||
    env.httpsEnabled;
  if (isSecureTransport) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  res.removeHeader('X-Powered-By');
  next();
}

function isLocalDevOrigin(origin: string): boolean {
  try {
    const u = new URL(origin);
    return u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '::1';
  } catch {
    return false;
  }
}

export function buildCorsOptions(): CorsOptions {
  const configured = env.corsAllowedOrigins;
  const trustedOrigins = new Set<string>();
  try {
    if (env.publicAppUrl) trustedOrigins.add(new URL(env.publicAppUrl).origin);
  } catch {}
  try {
    const railwayDomain = String(process.env.RAILWAY_PUBLIC_DOMAIN || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    if (railwayDomain) trustedOrigins.add(`https://${railwayDomain}`);
  } catch {}

  const allowAllWildcard = configured.includes('*');

  return {
    origin(requestOrigin, callback) {
      if (!requestOrigin) {
        callback(null, true);
        return;
      }

      if (trustedOrigins.has(requestOrigin)) {
        callback(null, true);
        return;
      }

      if (configured.includes(requestOrigin)) {
        callback(null, true);
        return;
      }

      // Mesmo quando CORS_ORIGIN=*, bloqueia reflexão de origens externas desconhecidas com credentials:true
      if (allowAllWildcard && env.nodeEnv !== 'production' && isLocalDevOrigin(requestOrigin)) {
        callback(null, true);
        return;
      }

      logSecurityEvent('cors_origin_blocked', { origin: requestOrigin });
      callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'X-Request-Id',
      'X-Impersonate-Tenant',
      'X-API-Key',
      'X-MiniApp-Token',
      'Idempotency-Key',
      'X-Idempotency-Key',
    ],
    exposedHeaders: ['X-Request-Id', 'X-Idempotent-Replay', 'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset'],
    maxAge: 600,
    optionsSuccessStatus: 204,
  };
}

function inspectPayloadSecurity(value: unknown, depth = 0): string | null {
  if (depth > MAX_OBJECT_DEPTH) {
    return 'Profundidade excessiva de objetos aninhados na requisição.';
  }
  if (typeof value === 'string') {
    if (value.includes('\0')) {
      return 'Null byte não permitido nos dados de entrada.';
    }
    return null;
  }
  if (Array.isArray(value)) {
    if (value.length > 2000) {
      return 'Array acima do limite estrutural permitido.';
    }
    for (const item of value) {
      const err = inspectPayloadSecurity(item, depth + 1);
      if (err) return err;
    }
    return null;
  }
  if (value && typeof value === 'object') {
    // Rejeita __proto__ próprio (JSON parsed) e constructor/prototype
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_PROTO_KEYS.has(key)) {
        return `Chave reservada não permitida no payload (${key}).`;
      }
      const err = inspectPayloadSecurity((value as Record<string, unknown>)[key], depth + 1);
      if (err) return err;
    }
    if (Object.prototype.hasOwnProperty.call(value, '__proto__')) {
      return 'Chave reservada __proto__ não permitida.';
    }
  }
  return null;
}

export function sanitizeRequestPayload(req: Request, res: Response, next: NextFunction): void {
  // Detecta HTTP Parameter Pollution / Path Traversal / Null-byte em URL
  if (req.originalUrl.includes('\0') || req.originalUrl.includes('%00')) {
    logSecurityEvent('null_byte_url_attempt', { originalUrl: req.originalUrl });
    res.status(400).json({ success: false, code: 'INVALID_INPUT', error: 'Requisição contendo byte nulo rejeitada.' });
    return;
  }

  for (const [label, target] of [
    ['params', req.params],
    ['query', req.query],
    ['body', req.body],
  ] as const) {
    if (target) {
      const err = inspectPayloadSecurity(target);
      if (err) {
        logSecurityEvent('payload_injection_blocked', { target: label, reason: err });
        res.status(400).json({ success: false, code: 'UNSAFE_PAYLOAD', error: err });
        return;
      }
    }
  }
  next();
}

export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  validate: { xForwardedForHeader: false },
  message: {
    success: false,
    code: 'RATE_LIMIT_LOGIN',
    error: 'Muitas tentativas de login em pouco tempo. Aguarde alguns minutos e tente novamente.',
  },
});

export const twoFactorRateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  validate: { xForwardedForHeader: false },
  message: {
    success: false,
    code: 'RATE_LIMIT_2FA',
    error: 'Muitas tentativas de código 2FA. Aguarde antes de tentar novamente.',
  },
});

export const passwordResetRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: {
    success: false,
    code: 'RATE_LIMIT_RESET',
    error: 'Limite de solicitações de redefinição atingido. Aguarde 15 minutos.',
  },
});

export const oauthRateLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: {
    success: false,
    code: 'RATE_LIMIT_OAUTH',
    error: 'Muitas requisições OAuth em curto intervalo.',
  },
});

export const aiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 45,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  keyGenerator: (req) => `${ipKeyGenerator(req.ip || '127.0.0.1')}:${req.effectiveTenantId || 'anon'}`,
  message: {
    success: false,
    code: 'RATE_LIMIT_AI',
    error: 'Limite de chamadas de IA por minuto atingido.',
  },
});

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 400,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: {
    success: false,
    code: 'RATE_LIMIT_API',
    error: 'Limite de requisições por minuto atingido. Reduza a frequência.',
  },
});

export const gatewayRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: {
    success: false,
    code: 'RATE_LIMIT_GATEWAY',
    error: 'Rate limit do Gateway/Webhook atingido (120 req/min).',
  },
});

export function blockImpersonationForSecrets(req: Request, res: Response, next: NextFunction): void {
  if (req.isImpersonating) {
    res.status(403).json({
      success: false,
      error: 'Por segurança e privacidade, o administrador não pode visualizar nem alterar chaves de API ou webhooks privados do cliente.',
    });
    return;
  }
  next();
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validateUuidParam(paramName = 'id') {
  return (req: Request, res: Response, next: NextFunction): void => {
    const val = String(req.params[paramName] || '');
    if (!UUID_REGEX.test(val)) {
      res.status(400).json({ success: false, error: `Identificador inválido no parâmetro "${paramName}".` });
      return;
    }
    next();
  };
}
