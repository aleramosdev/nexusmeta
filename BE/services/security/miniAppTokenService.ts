import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { UnauthorizedError } from '../../middlewares/http.middleware.js';

export interface MiniAppSessionClaims {
  purpose: 'whatsapp_miniapp';
  tenantId: string;
  groupId: string;
  groupJid: string;
  groupName: string;
  senderJid: string;
  senderName: string;
  role: 'ADMIN' | 'MEMBER';
  isOwner: boolean;
  jti: string;
  exp?: number;
  iat?: number;
}

export function resolvePublicAppBaseUrl(requestBaseUrl?: string | null): string {
  const configured = String(env.publicAppUrl || '').trim().replace(/\/+$/, '');
  const reqBase = String(requestBaseUrl || '').trim().replace(/\/+$/, '');

  const isLocalConfigured = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(configured);
  if (configured && !isLocalConfigured) {
    return configured;
  }

  const railwayDomain = String(process.env.RAILWAY_PUBLIC_DOMAIN || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (railwayDomain) {
    return `https://${railwayDomain}`;
  }

  if (reqBase && /^https?:\/\//i.test(reqBase)) {
    return reqBase;
  }

  return configured || `http://localhost:${env.port}`;
}

export function sanitizeMiniAppTokenInput(raw: unknown): string {
  return String(raw || '')
    .trim()
    .replace(/^<+|>+$/g, '')
    .replace(/[.,;:!?)\]}]+$/g, '')
    .trim();
}

class MiniAppTokenService {
  public issueMiniAppToken(input: {
    tenantId: string;
    groupId: string;
    groupJid: string;
    groupName: string;
    senderJid: string;
    senderName: string;
    role: 'ADMIN' | 'MEMBER';
    isOwner?: boolean;
    expiresInSeconds?: number;
    baseUrlOverride?: string | null;
  }): { token: string; url: string; expiresInSeconds: number } {
    const expiresInSeconds = Math.max(300, Math.min(86400, Number(input.expiresInSeconds || 3600)));
    const compactGroupName = String(input.groupName || 'Grupo').trim().slice(0, 32);
    const compactSenderName = String(input.senderName || 'Participante').trim().slice(0, 24);
    const jti = crypto.randomBytes(6).toString('hex');

    // Payload compacto (reduz URL do WhatsApp de ~700 chars para ~300 chars sem perder statelessness)
    const token = jwt.sign(
      {
        p: 'ma',
        t: input.tenantId,
        g: input.groupId,
        gj: input.groupJid,
        gn: compactGroupName,
        s: input.senderJid,
        sn: compactSenderName,
        r: input.role === 'ADMIN' ? 'A' : 'M',
        o: input.isOwner ? 1 : 0,
      },
      env.jwtSecret,
      {
        algorithm: 'HS256',
        issuer: env.jwtIssuer,
        audience: 'nexuswa-miniapp',
        jwtid: jti,
        expiresIn: expiresInSeconds,
      }
    );

    const base = resolvePublicAppBaseUrl(input.baseUrlOverride);
    return {
      token,
      url: `${base}/miniapp/${token}`,
      expiresInSeconds,
    };
  }

  public verifyMiniAppToken(rawToken: string): MiniAppSessionClaims {
    const cleanToken = sanitizeMiniAppTokenInput(rawToken);
    if (!cleanToken) {
      throw new UnauthorizedError('Link do Mini-App ausente ou inválido. Digite !miniapp no grupo para gerar um novo.');
    }

    try {
      const decoded = jwt.verify(cleanToken, env.jwtSecret, {
        algorithms: ['HS256'],
        issuer: env.jwtIssuer,
        audience: 'nexuswa-miniapp',
      }) as any;

      // Suporte retrocompatível a tokens compactos (v2) e verbosos (v1)
      const isCompact = decoded && decoded.p === 'ma' && decoded.t && decoded.gj;
      const isLegacy = decoded && decoded.purpose === 'whatsapp_miniapp' && decoded.tenantId && decoded.groupJid;

      if (!isCompact && !isLegacy) {
        throw new UnauthorizedError('Link do Mini-App inválido.');
      }

      if (isCompact) {
        return {
          purpose: 'whatsapp_miniapp',
          tenantId: String(decoded.t),
          groupId: String(decoded.g || ''),
          groupJid: String(decoded.gj),
          groupName: String(decoded.gn || 'Grupo'),
          senderJid: String(decoded.s || ''),
          senderName: String(decoded.sn || 'Participante'),
          role: decoded.r === 'A' ? 'ADMIN' : 'MEMBER',
          isOwner: Boolean(decoded.o),
          jti: String(decoded.jti || ''),
          exp: decoded.exp,
          iat: decoded.iat,
        };
      }

      return {
        purpose: 'whatsapp_miniapp',
        tenantId: String(decoded.tenantId),
        groupId: String(decoded.groupId || ''),
        groupJid: String(decoded.groupJid),
        groupName: String(decoded.groupName || 'Grupo'),
        senderJid: String(decoded.senderJid || ''),
        senderName: String(decoded.senderName || 'Participante'),
        role: decoded.role === 'ADMIN' ? 'ADMIN' : 'MEMBER',
        isOwner: Boolean(decoded.isOwner),
        jti: String(decoded.jti || ''),
        exp: decoded.exp,
        iat: decoded.iat,
      };
    } catch (err: any) {
      if (err?.name === 'TokenExpiredError') {
        throw new UnauthorizedError(
          'Este link do Mini-App expirou por segurança. Digite !miniapp ou !menuadmin no grupo (ou abra pelo Painel Web) para gerar um novo acesso instantâneo.'
        );
      }
      throw new UnauthorizedError(
        'Link do Mini-App expirado ou inválido. Digite !miniapp ou !menu no grupo para gerar um novo acesso.'
      );
    }
  }
}

export const miniAppTokenService = new MiniAppTokenService();
