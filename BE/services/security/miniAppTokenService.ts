import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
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
  }): { token: string; url: string; expiresInSeconds: number } {
    const expiresInSeconds = Math.max(60, Math.min(3600, Number(input.expiresInSeconds || 900)));
    const token = jwt.sign(
      {
        purpose: 'whatsapp_miniapp',
        tenantId: input.tenantId,
        groupId: input.groupId,
        groupJid: input.groupJid,
        groupName: input.groupName,
        senderJid: input.senderJid,
        senderName: input.senderName,
        role: input.role,
        isOwner: Boolean(input.isOwner),
      },
      env.jwtSecret,
      {
        algorithm: 'HS256',
        issuer: env.jwtIssuer,
        audience: 'nexuswa-miniapp',
        jwtid: uuidv4(),
        expiresIn: expiresInSeconds,
      }
    );

    const base = String(env.publicAppUrl || `http://localhost:${env.port}`).replace(/\/+$/, '');
    return {
      token,
      url: `${base}/miniapp/${encodeURIComponent(token)}`,
      expiresInSeconds,
    };
  }

  public verifyMiniAppToken(token: string): MiniAppSessionClaims {
    try {
      const decoded = jwt.verify(String(token || '').trim(), env.jwtSecret, {
        algorithms: ['HS256'],
        issuer: env.jwtIssuer,
        audience: 'nexuswa-miniapp',
      }) as any;

      if (!decoded || decoded.purpose !== 'whatsapp_miniapp' || !decoded.tenantId || !decoded.groupJid) {
        throw new UnauthorizedError('Link do Mini-App inválido.');
      }

      return {
        purpose: 'whatsapp_miniapp',
        tenantId: String(decoded.tenantId),
        groupId: String(decoded.groupId),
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
    } catch {
      throw new UnauthorizedError('Link do Mini-App expirado ou inválido. Digite !menu no grupo para gerar um novo.');
    }
  }
}

export const miniAppTokenService = new MiniAppTokenService();
