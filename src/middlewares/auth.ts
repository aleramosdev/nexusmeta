import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { query } from '../database/connection.js';
import { whatsapp } from '../services/whatsapp.js';
import { JWT_SECRET } from '../config/security.js';

export interface AuthenticatedUser {
    id: string;
    username: string;
    phone: string;
    name: string;
    role: 'superhiperadmin' | 'superadmin' | 'admin' | 'user';
    must_change_password?: boolean;
}

declare global {
    namespace Express {
        interface Request {
            user?: AuthenticatedUser;
            tenantUserId?: string;
            isThirdPartyTenant?: boolean;
        }
    }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction, allowBillingAccess = false): Promise<void> {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Acesso nao autorizado. Token de autenticacao ausente ou invalido.' });
        return;
    }

    const token = authHeader.split(' ')[1];

    try {
        const decoded = jwt.verify(token, JWT_SECRET) as { id: string; username: string };

        let user: any;
        try {
            const users: any[] = await query(
                `SELECT id, username, phone, name, role, is_active, billing_status, is_trial, trial_ends_at, locked_until, must_change_password
                 FROM users
                 WHERE id = ? LIMIT 1`,
                [decoded.id]
            );
            user = users[0];
        } catch (dbErr) {
            if (decoded.id === '00000000-0000-4000-8000-000000000001' || decoded.id === 'local-admin-root') {
                user = {
                    id: '00000000-0000-4000-8000-000000000001',
                    username: 'ale.ramos.oliveira@hotmail.com',
                    phone: '5521991661881',
                    name: 'Ale Ramos Oliveira',
                    role: 'superhiperadmin',
                    is_active: 1,
                    billing_status: 'active',
                    is_trial: 0,
                    trial_ends_at: null,
                    must_change_password: 0
                };
            }
        }

        if (!user) {
            res.status(401).json({ error: 'Sessao invalida ou usuario nao encontrado.' });
            return;
        }

        // Verificação de Expiração do Teste de 48 Horas para Operadores
        if (
            user.role === 'user' &&
            Boolean(user.is_trial) &&
            user.trial_ends_at &&
            new Date(user.trial_ends_at) < new Date() &&
            !allowBillingAccess
        ) {
            // Atualiza status para bloqueado
            await query(`UPDATE users SET billing_status = 'blocked', is_active = 0 WHERE id = ?`, [user.id]).catch(() => {});

            // Notifica o dono do sistema no WhatsApp para acionar venda/conversão
            try {
                if (whatsapp.isReady()) {
                    const alertOwnerMsg = `🔔 *OPORTUNIDADE DE CONVERSÃO (NexusMeta AI)*\n\n` +
                        `O período de teste gratuito (48h) do operador *${user.name}* acabou de expirar!\n` +
                        `WhatsApp: +${user.phone}\n` +
                        `Login: @${user.username}\n\n` +
                        `A conta foi suspensa automaticamente. Entre em contato para enviar a chave PIX e ativar o plano definitivo.`;
                    whatsapp.sendMessage('5521991661881@s.whatsapp.net', alertOwnerMsg).catch(() => {});
                }
            } catch {
                // silencioso
            }

            res.status(403).json({
                error: 'TRIAL_EXPIRED',
                isTrialExpired: true,
                message: 'Seu período de teste de 48 horas foi concluído. Entre em contato com o suporte para assinar o plano Admin e desbloquear o sistema.',
                contactPhone: '5521991661881'
            });
            return;
        }

        if (
            user.role !== 'superhiperadmin' &&
            user.role !== 'superadmin' &&
            (!user.is_active || user.billing_status !== 'active') &&
            !allowBillingAccess
        ) {
            res.status(403).json({
                error: 'Esta conta de usuario esta pausada ou inadimplente. Regularize o pagamento para liberar o sistema.',
                isBlocked: true,
                billingStatus: user.billing_status,
                contactPhone: '5521991661881'
            });
            return;
        }

        if (user.locked_until && new Date(user.locked_until) > new Date()) {
            const minutesLeft = Math.ceil((new Date(user.locked_until).getTime() - Date.now()) / 60000);
            res.status(403).json({
                error: `Conta temporariamente bloqueada por motivos de seguranca. Tente novamente em ${minutesLeft} minutos.`
            });
            return;
        }

        req.user = {
            id: user.id,
            username: user.username,
            phone: user.phone,
            name: user.name,
            role: user.role,
            must_change_password: Boolean(user.must_change_password)
        };

        // Resolucao de Contexto Multi-Inquilino (Multi-Tenancy)
        const targetTenantHeader = req.headers['x-target-user-id'] as string | undefined;
        const targetTenantQuery = req.query.targetUserId as string | undefined;
        const requestedTenant = targetTenantHeader || targetTenantQuery;

        const isSuperAdminRole = user.role === 'superhiperadmin' || user.role === 'superadmin';
        if (isSuperAdminRole && requestedTenant && requestedTenant.trim().length > 0 && requestedTenant !== user.id) {
            req.tenantUserId = requestedTenant.trim();
            req.isThirdPartyTenant = true;
        } else {
            req.tenantUserId = user.id;
            req.isThirdPartyTenant = false;
        }

        next();
    } catch (err: any) {
        res.status(401).json({ error: 'Token de autenticacao expirado ou invalido. Efetue login novamente.' });
    }
}

export async function requireAuthWithBillingAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
    return requireAuth(req, res, next, true);
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
    if (!req.user || (req.user.role !== 'admin' && req.user.role !== 'superadmin' && req.user.role !== 'superhiperadmin')) {
        res.status(403).json({ error: 'Acesso restrito a administradores do sistema.' });
        return;
    }
    next();
}

export function requireSuperAdmin(req: Request, res: Response, next: NextFunction): void {
    if (!req.user || (req.user.role !== 'superadmin' && req.user.role !== 'superhiperadmin')) {
        res.status(403).json({ error: 'Acesso restrito ao superadministrador do sistema.' });
        return;
    }
    next();
}
