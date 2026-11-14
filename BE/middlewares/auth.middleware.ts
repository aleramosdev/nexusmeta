import type { NextFunction, Request, Response } from 'express';
import { query } from '../../BD/connection.js';
import { authRepository } from '../repositories/authRepository.js';
import { getRequestContext, logSecurityEvent } from '../services/audit/logger.js';
import { jwtService } from '../services/security/jwtService.js';
import { tenantService } from '../services/tenantService.js';
import type { AuthPayload, UserRole } from '../types/index.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
      effectiveTenantId?: string | null;
      isImpersonating?: boolean;
    }
  }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    let token = '';
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else if (
      typeof req.query.token === 'string' &&
      req.query.token.trim() &&
      req.method === 'GET' &&
      (req.path.endsWith('/stream') || req.path.endsWith('.csv'))
    ) {
      // Query token aceito apenas para EventSource (SSE) ou downloads CSV
      token = req.query.token.trim();
    }

    if (!token) {
      res.status(401).json({ success: false, error: 'Autenticação necessária.' });
      return;
    }

    const decoded = await jwtService.verifyAccessToken(token);

    // Suporte a tokens OAuth 2.0 M2M (client_credentials) com isolamento estrito por tenant
    if (decoded.purpose === 'oauth_m2m') {
      if (!decoded.tenantId || !decoded.oauthClientId) {
        res.status(401).json({ success: false, error: 'Token OAuth M2M inválido.' });
        return;
      }
      req.user = {
        userId: `oauth:${decoded.oauthClientId}`,
        username: decoded.oauthClientId,
        email: `${decoded.oauthClientId}@oauth.local`,
        role: 'TENANT_MODERATOR',
        tenantId: decoded.tenantId,
        jti: decoded.jti,
        scope: decoded.scope,
        oauthClientId: decoded.oauthClientId,
      };
      req.effectiveTenantId = decoded.tenantId;
      req.isImpersonating = false;
      next();
      return;
    }

    if (!decoded.userId) {
      res.status(401).json({ success: false, error: 'Token inválido.' });
      return;
    }

    const userRow = await authRepository.findUserAuthRowById(decoded.userId);
    if (!userRow || !userRow.is_active) {
      res.status(401).json({ success: false, error: 'Usuário inativo ou sessão expirada.' });
      return;
    }

    const dbTokenVersion = Number(userRow.token_version ?? 1);
    const claimTokenVersion = Number(decoded.tokenVersion ?? -1);
    if (claimTokenVersion !== dbTokenVersion) {
      logSecurityEvent('stale_token_version_rejected', {
        userId: userRow.id,
        claimTokenVersion,
        dbTokenVersion,
      });
      res.status(401).json({ success: false, error: 'Sessão invalidada. Faça login novamente.' });
      return;
    }

    req.user = {
      userId: userRow.id,
      username: userRow.username,
      email: userRow.email,
      role: userRow.role as UserRole,
      tenantId: userRow.tenant_id || null,
      jti: decoded.jti,
      tokenVersion: dbTokenVersion,
      scope: decoded.scope,
      oauthClientId: decoded.oauthClientId,
    };

    const impersonateHeader = req.headers['x-impersonate-tenant'];
    if (userRow.role === 'SUPER_ADMIN' && typeof impersonateHeader === 'string' && impersonateHeader.trim()) {
      const targetTenantId = impersonateHeader.trim();
      if (!UUID_REGEX.test(targetTenantId)) {
        res.status(400).json({ success: false, error: 'Workspace alvo inválido.' });
        return;
      }
      const tenantCheck = await query<any>(`SELECT id FROM tenants WHERE id = ? LIMIT 1`, [targetTenantId]);
      if (!tenantCheck.length) {
        res.status(404).json({ success: false, error: 'Workspace selecionado não encontrado.' });
        return;
      }
      req.effectiveTenantId = targetTenantId;
      req.isImpersonating = true;
    } else {
      req.effectiveTenantId = req.user.tenantId;
      req.isImpersonating = false;
    }

    const ctx = getRequestContext();
    if (ctx) {
      ctx.userId = req.user.userId;
      ctx.tenantId = req.effectiveTenantId ?? null;
    }

    next();
  } catch (err: any) {
    res.status(401).json({ success: false, error: err?.message || 'Token inválido ou expirado.' });
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Não autenticado.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ success: false, error: 'Permissão insuficiente para esta operação.' });
      return;
    }
    next();
  };
}

export function requireScope(...requiredScopes: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user?.oauthClientId) {
      next();
      return;
    }
    const granted = new Set(String(req.user.scope || '').split(/\s+/).filter(Boolean));
    const ok = requiredScopes.every((s) => granted.has(s));
    if (!ok) {
      res.status(403).json({
        success: false,
        error: `Escopo OAuth insuficiente. Requerido: ${requiredScopes.join(', ')}`,
      });
      return;
    }
    next();
  };
}

export async function requireActiveSubscription(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!req.user) {
    res.status(401).json({ success: false, error: 'Não autenticado.' });
    return;
  }
  if (req.user.role === 'SUPER_ADMIN') {
    next();
    return;
  }
  const tenantId = req.effectiveTenantId;
  if (!tenantId) {
    res.status(403).json({ success: false, error: 'Conta sem workspace associado.' });
    return;
  }
  try {
    const status = await tenantService.isOperational(tenantId);
    if (!status.allowed) {
      res.status(402).json({ success: false, error: status.reason, subscriptionRequired: true });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
}
