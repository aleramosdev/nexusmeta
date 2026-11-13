import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';

export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.removeHeader('X-Powered-By');
  next();
}

export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    success: false,
    error: 'Muitas tentativas de login em pouco tempo. Aguarde alguns minutos e tente novamente.',
  },
});

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 400,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Limite de requisições por minuto atingido. Reduza a frequência.',
  },
});

export const gatewayRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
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
