import { Request, Response } from 'express';
import { z } from 'zod';
import { userService } from './user.service.js';

const createUserSchema = z.object({
    username: z.string().min(3, 'Nome de usuario deve ter ao menos 3 caracteres'),
    email: z.string().email('E-mail invalido').optional().or(z.literal('')),
    password: z.string().min(6, 'Senha deve ter no minimo 6 caracteres').optional().or(z.literal('')),
    phone: z.string().min(10, 'Numero de WhatsApp invalido com DDD'),
    secondary_phone: z.string().optional().or(z.literal('')),
    name: z.string().min(2, 'Nome deve ter ao menos 2 caracteres'),
    role: z.enum(['superhiperadmin', 'superadmin', 'admin', 'user']).optional(),
    payment_due_day: z.coerce.number().min(1).max(31).optional(),
    plan_name: z.string().optional(),
    plan_value: z.coerce.number().min(0).optional(),
    billing_status: z.enum(['active', 'paused', 'blocked']).optional(),
    is_trial: z.boolean().optional(),
    trial_ends_at: z.string().optional().or(z.literal(''))
});

const updateUserSchema = z.object({
    name: z.string().min(2).optional(),
    email: z.string().email().optional().or(z.literal('')),
    phone: z.string().min(10).optional(),
    secondary_phone: z.string().optional().or(z.literal('')),
    role: z.enum(['superhiperadmin', 'superadmin', 'admin', 'user']).optional(),
    is_active: z.boolean().optional(),
    billing_status: z.enum(['active', 'paused', 'blocked']).optional(),
    is_trial: z.boolean().optional(),
    trial_ends_at: z.string().optional().or(z.literal('')),
    payment_due_day: z.coerce.number().min(1).max(31).optional(),
    plan_name: z.string().optional(),
    plan_value: z.coerce.number().min(0).optional(),
    password: z.string().min(6).optional().or(z.literal('')),
    two_factor_enabled: z.boolean().optional(),
    two_factor_channel: z.enum(['whatsapp', 'email']).optional()
});

export class UserController {
    public async list(req: Request, res: Response): Promise<void> {
        try {
            const users = await userService.listUsers();
            res.status(200).json(users);
        } catch (error: any) {
            res.status(500).json({ error: error.message || 'Erro ao listar usuarios.' });
        }
    }

    public async getById(req: Request, res: Response): Promise<void> {
        try {
            const user = await userService.getUserById(req.params.id);
            res.status(200).json(user);
        } catch (error: any) {
            res.status(404).json({ error: error.message || 'Usuario nao encontrado.' });
        }
    }

    public async create(req: Request, res: Response): Promise<void> {
        try {
            const parsed = createUserSchema.safeParse(req.body);
            if (!parsed.success) {
                res.status(400).json({ error: parsed.error.errors[0].message });
                return;
            }

            const actorId = req.user?.id || 'system';
            const result = await userService.createUser(parsed.data, actorId);
            res.status(201).json(result);
        } catch (error: any) {
            res.status(400).json({ error: error.message || 'Erro ao criar usuario.' });
        }
    }

    public async update(req: Request, res: Response): Promise<void> {
        try {
            const parsed = updateUserSchema.safeParse(req.body);
            if (!parsed.success) {
                res.status(400).json({ error: parsed.error.errors[0].message });
                return;
            }

            const user = await userService.updateUser(req.params.id, parsed.data);
            res.status(200).json({ message: 'Usuario atualizado com sucesso.', user });
        } catch (error: any) {
            res.status(400).json({ error: error.message || 'Erro ao atualizar usuario.' });
        }
    }

    public async promoteToAdmin(req: Request, res: Response): Promise<void> {
        try {
            const actorId = req.user?.id || 'system';
            const user = await userService.promoteToAdmin(req.params.id, actorId);
            res.status(200).json({ message: 'Usuario promovido a Administrador com sucesso.', user });
        } catch (error: any) {
            res.status(400).json({ error: error.message || 'Erro ao promover usuario a administrador.' });
        }
    }

    public async extendTrial(req: Request, res: Response): Promise<void> {
        try {
            const actorId = req.user?.id || 'system';
            const hours = Number(req.body?.hours) || 24;
            const user = await userService.extendTrial(req.params.id, hours, actorId);
            res.status(200).json({ message: `Periodo de teste estendido em ${hours} horas com sucesso.`, user });
        } catch (error: any) {
            res.status(400).json({ error: error.message || 'Erro ao estender teste do usuario.' });
        }
    }

    public async pause(req: Request, res: Response): Promise<void> {
        try {
            const actorId = req.user?.id || 'system';
            const user = await userService.pauseUser(req.params.id, actorId);
            res.status(200).json({ message: 'Usuario pausado com sucesso.', user });
        } catch (error: any) {
            res.status(400).json({ error: error.message || 'Erro ao pausar usuario.' });
        }
    }

    public async block(req: Request, res: Response): Promise<void> {
        try {
            const actorId = req.user?.id || 'system';
            const user = await userService.blockUser(req.params.id, actorId);
            res.status(200).json({ message: 'Usuario bloqueado com sucesso.', user });
        } catch (error: any) {
            res.status(400).json({ error: error.message || 'Erro ao bloquear usuario.' });
        }
    }

    public async activate(req: Request, res: Response): Promise<void> {
        try {
            const actorId = req.user?.id || 'system';
            const user = await userService.activateUser(req.params.id, actorId);
            res.status(200).json({ message: 'Usuario ativado com sucesso.', user });
        } catch (error: any) {
            res.status(400).json({ error: error.message || 'Erro ao ativar usuario.' });
        }
    }

    public async checkBilling(req: Request, res: Response): Promise<void> {
        try {
            const result = await userService.triggerBillingCheck();
            res.status(200).json({ message: 'Verificacao de vencimento executada com sucesso.', result });
        } catch (error: any) {
            res.status(500).json({ error: error.message || 'Erro ao verificar vencimentos.' });
        }
    }

    public async unlock(req: Request, res: Response): Promise<void> {
        try {
            await userService.unlockUser(req.params.id);
            res.status(200).json({ message: 'Conta de usuario desbloqueada com sucesso.' });
        } catch (error: any) {
            res.status(400).json({ error: error.message || 'Erro ao desbloquear usuario.' });
        }
    }

    public async delete(req: Request, res: Response): Promise<void> {
        try {
            const actorId = req.user?.id || 'system';
            await userService.deleteUser(req.params.id, actorId);
            res.status(200).json({ message: 'Conta de usuario excluida com sucesso.' });
        } catch (error: any) {
            res.status(400).json({ error: error.message || 'Erro ao excluir usuario.' });
        }
    }
}

export const userController = new UserController();
