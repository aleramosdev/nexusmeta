import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../../BD/connection.js';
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

    const decoded = jwt.verify(token, env.jwtSecret) as AuthPayload & { purpose?: string };
    // Impede que tokens temporarios (ex: desafio 2FA ou reset de senha) acessem a API
    if (decoded.purpose && decoded.purpose !== 'session') {
      res.status(401).json({ success: false, error: 'Token temporário não autorizado para sessão.' });
      return;
    }
    if (!decoded.userId) {
      res.status(401).json({ success: false, error: 'Token inválido.' });
      return;
    }

    const rows = await query<any>(
      `SELECT id, username, email, role, tenant_id, is_active FROM users WHERE id = ? LIMIT 1`,
      [decoded.userId]
    );

    if (!rows.length || !rows[0].is_active) {
      res.status(401).json({ success: false, error: 'Usuário inativo ou sessão expirada.' });
      return;
    }

    const userRow = rows[0];
    req.user = {
      userId: userRow.id,
      username: userRow.username,
      email: userRow.email,
      role: userRow.role as UserRole,
      tenantId: userRow.tenant_id || null,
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

    next();
  } catch {
    res.status(401).json({ success: false, error: 'Token inválido ou expirado.' });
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
  const status = await tenantService.isOperational(tenantId);
  if (!status.allowed) {
    res.status(402).json({ success: false, error: status.reason, subscriptionRequired: true });
    return;
  }
  next();
}
