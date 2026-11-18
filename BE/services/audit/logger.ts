import { AsyncLocalStorage } from 'node:async_hooks';
import pino from 'pino';
import { env } from '../../config/env.js';

export interface RequestLogContext {
  requestId: string;
  method: string;
  path: string;
  ip?: string;
  userId?: string;
  tenantId?: string | null;
}

export const requestContextStorage = new AsyncLocalStorage<RequestLogContext>();

export function getRequestContext(): RequestLogContext | undefined {
  return requestContextStorage.getStore();
}

/** Mascara CPF, CNPJ, telefones brasileiros/E.164, e-mails e tokens Bearer/PIX dentro de strings */
export function maskPiiInText(input: string): string {
  if (!input) return input;
  return String(input)
    // Bearer / API keys
    .replace(/Bearer\s+[A-Za-z0-9\-_.~+/]+=*/gi, 'Bearer [REDACTED]')
    // CPF formato 000.000.000-00 ou 11 digitos isolados em contexto de documento
    .replace(/\b(\d{3})\.?\d{3}\.?\d{3}-?(\d{2})\b/g, '$1.***.***-$2')
    // Telefone/JID longo (10-15 digitos)
    .replace(/\b(\d{4})\d{4,7}(\d{2,4})(@s\.whatsapp\.net|@lid)?\b/g, '$1****$2$3')
    // E-mail
    .replace(/\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g, '$1***@$2');
}

export function maskPiiObject<T = any>(val: T, depth = 0): T {
  if (depth > 6 || val === null || val === undefined) return val;
  if (typeof val === 'string') return maskPiiInText(val) as unknown as T;
  if (Array.isArray(val)) return val.map((item) => maskPiiObject(item, depth + 1)) as unknown as T;
  if (typeof val === 'object') {
    const sensitiveKeys =
      /^(password|currentPassword|newPassword|password_hash|token|accessToken|refreshToken|twoFactorSecret|client_secret|clientSecret|geminiApiKey|encrypted_key|smtpPass|authorization|cookie|cpf|cpfCnpj|rg|qr_code|qrCode|qr_code_base64|secret|webhookSecret)$/i;
    const phoneOrEmailKeys = /^(phone|phone2|memberPhone|senderPhone|email|secondaryEmail|payerEmail)$/i;
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(val as Record<string, any>)) {
      if (sensitiveKeys.test(k)) {
        out[k] = '[REDACTED]';
      } else if (phoneOrEmailKeys.test(k) && typeof v === 'string') {
        out[k] = maskPiiInText(v);
      } else {
        out[k] = maskPiiObject(v, depth + 1);
      }
    }
    return out as T;
  }
  return val;
}

const isDevPretty = env.nodeEnv === 'development' && Boolean(process.stdout.isTTY) && !process.env.VITEST;

export const logger = pino({
  level: process.env.VITEST ? 'silent' : env.logLevel,
  redact: {
    paths: [
      'password',
      'currentPassword',
      'newPassword',
      'password_hash',
      'token',
      'accessToken',
      'refreshToken',
      'twoFactorToken',
      'twoFactorSecret',
      'client_secret',
      'clientSecret',
      'geminiApiKey',
      'encrypted_key',
      'smtpPass',
      'authorization',
      'cookie',
      'cpf',
      'cpfCnpj',
      'rg',
      'phone',
      'phone2',
      'memberPhone',
      'senderPhone',
      'payerEmail',
      'qr_code',
      'qrCode',
      'qr_code_base64',
      'secret',
      'webhookSecret',
      '*.password',
      '*.token',
      '*.refreshToken',
      '*.client_secret',
      '*.authorization',
      '*.cookie',
      '*.cpf',
      '*.cpfCnpj',
      '*.phone',
      '*.secret',
    ],
    censor: '[REDACTED]',
  },
  mixin() {
    const ctx = requestContextStorage.getStore();
    return ctx
      ? {
          requestId: ctx.requestId,
          ...(ctx.tenantId ? { tenantId: ctx.tenantId } : {}),
          ...(ctx.userId ? { userId: ctx.userId } : {}),
        }
      : {};
  },
  ...(isDevPretty
    ? {
        transport: {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:HH:MM:ss.l',
            ignore: 'pid,hostname',
          },
        },
      }
    : {}),
});

export function logSecurityEvent(
  event: string,
  details: Record<string, any> = {},
  level: 'warn' | 'error' | 'info' = 'warn'
): void {
  const ctx = requestContextStorage.getStore();
  logger[level]({
    scope: 'SECURITY',
    event,
    requestId: ctx?.requestId,
    ip: ctx?.ip,
    path: ctx?.path,
    method: ctx?.method,
    ...maskPiiObject(details),
  });
}
