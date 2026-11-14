import { v4 as uuidv4 } from 'uuid';
import jwt from 'jsonwebtoken';
import type { Request, Response } from 'express';
import { env } from '../../config/env.js';
import { authRepository } from '../../repositories/authRepository.js';
import { UnauthorizedError } from '../../middlewares/http.middleware.js';
import { logSecurityEvent } from '../audit/logger.js';
import { cryptoService } from './cryptoService.js';
import type { AuthPayload, UserRole } from '../../types/index.js';

export const REFRESH_COOKIE_NAME = 'nexuswa_refresh_token';
const REVOKED_JTI_CACHE_TTL_MS = 10 * 60 * 1000;

export interface VerifiedAccessClaims extends AuthPayload {
  purpose: 'session' | 'oauth_m2m';
  jti: string;
  tokenVersion: number;
  iss: string;
  aud: string;
  exp: number;
  iat: number;
}

class JwtService {
  // Cache local rápido de JTIs revogados para evitar round-trip SQL a cada request
  private revokedJtiMemory = new Map<string, number>();

  private parseDurationSeconds(raw: string, fallbackSec: number): number {
    const m = /^(\d+)\s*([smhd])$/i.exec(String(raw || '').trim());
    if (!m) {
      const numeric = Number(raw);
      return Number.isFinite(numeric) && numeric > 0 ? numeric : fallbackSec;
    }
    const n = Number(m[1]);
    const unit = m[2].toLowerCase();
    const mult = unit === 's' ? 1 : unit === 'm' ? 60 : unit === 'h' ? 3600 : 86400;
    return n * mult;
  }

  public getAccessExpiresSeconds(): number {
    return this.parseDurationSeconds(env.jwtExpiresIn, 900);
  }

  public getRefreshExpiresSeconds(): number {
    return this.parseDurationSeconds(env.jwtRefreshExpiresIn, 7 * 86400);
  }

  public signAccessToken(input: {
    userId: string;
    role: UserRole;
    tenantId: string | null;
    username: string;
    email: string;
    tokenVersion?: number;
    scope?: string;
    oauthClientId?: string;
    expiresIn?: string | number;
  }): { token: string; jti: string; expiresIn: number } {
    const jti = uuidv4();
    const expiresIn = input.expiresIn ?? (env.jwtExpiresIn as any);
    const token = jwt.sign(
      {
        userId: input.userId,
        role: input.role,
        tenantId: input.tenantId,
        username: input.username,
        email: input.email,
        tokenVersion: Number(input.tokenVersion ?? 1),
        ...(input.scope ? { scope: input.scope } : {}),
        ...(input.oauthClientId ? { oauthClientId: input.oauthClientId } : {}),
        purpose: 'session',
      },
      env.jwtSecret,
      {
        algorithm: 'HS256',
        issuer: env.jwtIssuer,
        audience: env.jwtAudience,
        jwtid: jti,
        expiresIn,
      }
    );
    return { token, jti, expiresIn: this.getAccessExpiresSeconds() };
  }

  public signTwoFactorToken(userId: string, method: 'email' | 'totp'): string {
    return jwt.sign(
      { purpose: '2fa_challenge', userId, method },
      env.jwtSecret,
      {
        algorithm: 'HS256',
        issuer: env.jwtIssuer,
        audience: env.jwtAudience,
        jwtid: uuidv4(),
        expiresIn: '10m',
      }
    );
  }

  public verifyTwoFactorToken(token: string): { userId: string; method: 'email' | 'totp' } {
    const decoded = jwt.verify(token, env.jwtSecret, {
      algorithms: ['HS256'],
      issuer: env.jwtIssuer,
      audience: env.jwtAudience,
    }) as any;
    if (!decoded || decoded.purpose !== '2fa_challenge' || !decoded.userId) {
      throw new UnauthorizedError('Token 2FA inválido.');
    }
    return {
      userId: String(decoded.userId),
      method: decoded.method === 'totp' ? 'totp' : 'email',
    };
  }

  public signOAuthM2MToken(params: {
    clientId: string;
    tenantId: string;
    scope: string;
  }): { token: string; jti: string; expiresIn: number } {
    const jti = uuidv4();
    const expiresInSec = 3600;
    const token = jwt.sign(
      {
        purpose: 'oauth_m2m',
        oauthClientId: params.clientId,
        tenantId: params.tenantId,
        scope: params.scope,
      },
      env.jwtSecret,
      {
        algorithm: 'HS256',
        issuer: env.jwtIssuer,
        audience: env.jwtAudience,
        jwtid: jti,
        expiresIn: expiresInSec,
      }
    );
    return { token, jti, expiresIn: expiresInSec };
  }

  public async isJtiRevoked(jti?: string): Promise<boolean> {
    if (!jti) return false;
    const memExp = this.revokedJtiMemory.get(jti);
    if (memExp) {
      if (memExp > Date.now()) return true;
      this.revokedJtiMemory.delete(jti);
    }
    const dbRevoked = await authRepository.isAccessJtiRevoked(jti);
    if (dbRevoked) {
      this.rememberRevokedJti(jti, Date.now() + REVOKED_JTI_CACHE_TTL_MS);
    }
    return dbRevoked;
  }

  private rememberRevokedJti(jti: string, untilMs: number): void {
    if (this.revokedJtiMemory.size > 5000) this.revokedJtiMemory.clear();
    this.revokedJtiMemory.set(jti, untilMs);
  }

  public async verifyAccessToken(token: string): Promise<VerifiedAccessClaims> {
    const decoded = jwt.verify(token, env.jwtSecret, {
      algorithms: ['HS256'],
      issuer: env.jwtIssuer,
      audience: env.jwtAudience,
    }) as any;

    if (!decoded || typeof decoded !== 'object') {
      throw new UnauthorizedError('Token inválido.');
    }
    if (decoded.purpose && decoded.purpose !== 'session' && decoded.purpose !== 'oauth_m2m') {
      throw new UnauthorizedError('Token temporário não autorizado para sessão.');
    }
    if (decoded.jti && (await this.isJtiRevoked(String(decoded.jti)))) {
      logSecurityEvent('revoked_jwt_replay_attempt', { jti: decoded.jti, userId: decoded.userId });
      throw new UnauthorizedError('Sessão revogada. Faça login novamente.');
    }
    return decoded as VerifiedAccessClaims;
  }

  public async issueTokenPair(params: {
    user: {
      id: string;
      role: UserRole;
      tenantId: string | null;
      username: string;
      email: string;
      tokenVersion?: number;
    };
    userAgent?: string | null;
    ipAddress?: string | null;
    familyId?: string;
    scope?: string;
    oauthClientId?: string;
  }): Promise<{ accessToken: string; refreshToken: string; expiresIn: number; jti: string; familyId: string }> {
    const { token: accessToken, jti, expiresIn } = this.signAccessToken({
      userId: params.user.id,
      role: params.user.role,
      tenantId: params.user.tenantId,
      username: params.user.username,
      email: params.user.email,
      tokenVersion: params.user.tokenVersion ?? 1,
      scope: params.scope,
      oauthClientId: params.oauthClientId,
    });

    const familyId = params.familyId || uuidv4();
    const rawRefreshToken = `rt_${cryptoService.randomBase64Url(48)}`;
    const tokenHash = cryptoService.sha256(rawRefreshToken);
    const refreshId = uuidv4();
    const expiresAt = new Date(Date.now() + this.getRefreshExpiresSeconds() * 1000);

    await authRepository.saveRefreshToken({
      id: refreshId,
      userId: params.user.id,
      familyId,
      tokenHash,
      jti,
      userAgent: params.userAgent ?? null,
      ipAddress: params.ipAddress ?? null,
      expiresAt,
    });

    return { accessToken, refreshToken: rawRefreshToken, expiresIn, jti, familyId };
  }

  public async rotateRefreshToken(params: {
    rawRefreshToken: string;
    userAgent?: string | null;
    ipAddress?: string | null;
  }): Promise<{
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    user: any;
  }> {
    const raw = String(params.rawRefreshToken || '').trim();
    if (!raw || !raw.startsWith('rt_')) {
      throw new UnauthorizedError('Refresh token inválido.');
    }

    const tokenHash = cryptoService.sha256(raw);
    const existing = await authRepository.findRefreshTokenByHash(tokenHash);
    if (!existing) {
      throw new UnauthorizedError('Refresh token não reconhecido ou expirado.');
    }

    // Detecção de reuso de Refresh Token já rotacionado -> comprometimento de sessão!
    if (existing.revoked_at) {
      await authRepository.revokeRefreshTokenFamily(existing.family_id);
      await authRepository.revokeAccessJti(
        existing.jti,
        existing.user_id,
        'refresh_token_reuse_detected',
        new Date(Date.now() + this.getAccessExpiresSeconds() * 1000)
      );
      this.rememberRevokedJti(existing.jti, Date.now() + this.getAccessExpiresSeconds() * 1000);
      await authRepository.recordSecurityEvent({
        userId: existing.user_id,
        eventType: 'REFRESH_TOKEN_REUSE_DETECTED',
        severity: 'critical',
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
        details: { familyId: existing.family_id, tokenId: existing.id },
      });
      logSecurityEvent('refresh_token_reuse_family_revoked', {
        userId: existing.user_id,
        familyId: existing.family_id,
      }, 'error');
      throw new UnauthorizedError('Reuso de refresh token detectado — sessão encerrada por segurança.');
    }

    if (new Date(existing.expires_at).getTime() <= Date.now()) {
      throw new UnauthorizedError('Refresh token expirado. Faça login novamente.');
    }

    const user = await authRepository.findUserById(existing.user_id);
    if (!user || !user.is_active) {
      await authRepository.revokeRefreshTokenFamily(existing.family_id);
      throw new UnauthorizedError('Usuário inativo ou sessão expirada.');
    }

    const nextPair = await this.issueTokenPair({
      user: {
        id: user.id,
        role: user.role,
        tenantId: user.tenant_id || null,
        username: user.username,
        email: user.email,
        tokenVersion: Number(user.token_version ?? 1),
      },
      userAgent: params.userAgent,
      ipAddress: params.ipAddress,
      familyId: existing.family_id,
    });

    await authRepository.markRefreshTokenReplaced(existing.id, nextPair.jti);
    return {
      accessToken: nextPair.accessToken,
      refreshToken: nextPair.refreshToken,
      expiresIn: nextPair.expiresIn,
      user,
    };
  }

  public async revokeSessionToken(params: {
    jti?: string;
    exp?: number;
    userId?: string | null;
    rawRefreshToken?: string | null;
    reason?: string;
  }): Promise<void> {
    if (params.jti) {
      const expMs = params.exp ? params.exp * 1000 : Date.now() + this.getAccessExpiresSeconds() * 1000;
      this.rememberRevokedJti(params.jti, Math.max(expMs, Date.now() + 60_000));
      await authRepository.revokeAccessJti(
        params.jti,
        params.userId ?? null,
        params.reason || 'logout',
        new Date(Math.max(expMs, Date.now() + 60_000))
      );
    }
    if (params.rawRefreshToken) {
      const hash = cryptoService.sha256(params.rawRefreshToken.trim());
      const rt = await authRepository.findRefreshTokenByHash(hash);
      if (rt?.family_id) {
        await authRepository.revokeRefreshTokenFamily(rt.family_id);
      }
    }
  }

  public setRefreshCookie(res: Response, refreshToken: string, req: Request): void {
    const isSecure =
      req.secure ||
      String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https' ||
      env.httpsEnabled;
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      path: '/api/auth',
      maxAge: this.getRefreshExpiresSeconds() * 1000,
    });
  }

  public clearRefreshCookie(res: Response, req: Request): void {
    const isSecure =
      req.secure ||
      String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https' ||
      env.httpsEnabled;
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      path: '/api/auth',
    });
  }

  public extractRefreshTokenFromRequest(req: Request): string | null {
    const bodyToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken.trim() : '';
    if (bodyToken) return bodyToken;
    const rawCookieHeader = String(req.headers.cookie || '');
    if (!rawCookieHeader) return null;
    for (const part of rawCookieHeader.split(';')) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const k = part.slice(0, idx).trim();
      if (k === REFRESH_COOKIE_NAME) {
        try {
          return decodeURIComponent(part.slice(idx + 1).trim());
        } catch {
          return part.slice(idx + 1).trim();
        }
      }
    }
    return null;
  }
}

export const jwtService = new JwtService();
