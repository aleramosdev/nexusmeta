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
      'smtpPass',
      'authorization',
      'cookie',
      '*.password',
      '*.token',
      '*.refreshToken',
      '*.client_secret',
      '*.authorization',
      '*.cookie',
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
    ip: ctx?.ip,
    path: ctx?.path,
    method: ctx?.method,
    ...details,
  });
}
