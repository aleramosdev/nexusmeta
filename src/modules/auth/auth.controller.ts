import { Request, Response } from 'express';
import { z } from 'zod';
import { authService } from './auth.service.js';

const loginSchema = z.object({
    username: z.string().min(1, 'Nome de usuario ou email e obrigatorio'),
    password: z.string().min(1, 'Senha e obrigatoria'),
    deviceToken: z.string().optional(),
    deviceName: z.string().optional(),
    preferredChannel: z.enum(['whatsapp', 'email', 'sms', 'all']).optional()
});

const verify2FASchema = z.object({
    tempToken: z.string().min(1, 'Token temporario e obrigatorio'),
    code: z.string().length(6, 'O codigo de 2 etapas deve conter exatamente 6 digitos'),
    deviceToken: z.string().optional(),
    deviceName: z.string().optional(),
    rememberDevice: z.boolean().optional().default(true)
});

const resend2FASchema = z.object({
    tempToken: z.string().min(1, 'Token temporario e obrigatorio'),
    channel: z.enum(['whatsapp', 'email', 'sms', 'all']).optional().default('all')
});

const changePasswordSchema = z.object({
    currentPassword: z.string().optional().nullable(),
    newPassword: z.string().min(6, 'A nova senha deve ter no minimo 6 caracteres')
});

const forgotPasswordSchema = z.object({
    identifier: z.string().min(1, 'Informe seu usuario, email ou telefone cadastrado')
});

const resetPasswordSchema = z.object({
    identifier: z.string().min(1, 'Informe seu usuario ou telefone cadastrado'),
    otp: z.string().length(6, 'O codigo de verificacao deve conter 6 digitos'),
    newPassword: z.string().min(6, 'A nova senha deve ter no minimo 6 caracteres')
});

export class AuthController {
    public async login(req: Request, res: Response): Promise<void> {
        try {
            const parsed = loginSchema.safeParse(req.body);
            if (!parsed.success) {
                res.status(400).json({ error: parsed.error.errors[0].message });
                return;
            }

            const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
            const userAgent = req.headers['user-agent'] || 'unknown';

            const result = await authService.login(
                parsed.data.username,
                parsed.data.password,
                ip,
                userAgent,
                parsed.data.deviceToken,
                parsed.data.preferredChannel
            );

            if (result.requires2FA) {
                res.status(200).json({
                    requires2FA: true,
                    twoFactorTempToken: result.twoFactorTempToken,
                    twoFactorChannel: result.twoFactorChannel,
                    maskedDestination: result.maskedDestination,
                    externalDeliveryFailed: result.externalDeliveryFailed,
                    emergencyCode: result.emergencyCode,
                    deliverySummary: result.deliverySummary,
                    availableChannels: result.availableChannels,
                    message: result.externalDeliveryFailed
                        ? 'WhatsApp desconectado e servidor de E-mail/SMS pendente de configuracao no servidor.'
                        : `Codigo de verificacao enviado para ${result.maskedDestination}.`
                });
                return;
            }

            res.status(200).json({
                message: 'Autenticacao realizada com sucesso.',
                user: result.user,
                token: result.token,
                mustChangePassword: result.mustChangePassword
            });
        } catch (error: any) {
            res.status(401).json({ error: error.message || 'Falha na autenticacao.' });
        }
    }

    public async resend2FA(req: Request, res: Response): Promise<void> {
        try {
            const parsed = resend2FASchema.safeParse(req.body);
            if (!parsed.success) {
                res.status(400).json({ error: parsed.error.errors[0].message });
                return;
            }

            const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
            const userAgent = req.headers['user-agent'] || 'unknown';

            const result = await authService.resendTwoFactor(
                parsed.data.tempToken,
                parsed.data.channel,
                ip,
                userAgent
            );

            res.status(200).json(result);
        } catch (error: any) {
            res.status(400).json({ error: error.message || 'Falha ao reenviar codigo 2FA.' });
        }
    }

    public async get2FANotifications(req: Request, res: Response): Promise<void> {
        try {
            const tempToken = String(req.params.tempToken || req.query.tempToken || '').trim();
            if (!tempToken) {
                res.status(400).json({ error: 'Token temporario e obrigatorio' });
                return;
            }

            const notifications = authService.getChallengeNotifications(tempToken);
            if (!notifications) {
                res.status(404).json({ error: 'Notificacoes nao encontradas ou expiradas para este desafio.' });
                return;
            }

            res.status(200).json(notifications);
        } catch (error: any) {
            res.status(500).json({ error: error.message || 'Erro ao consultar notificacoes 2FA.' });
        }
    }

    public async verify2FA(req: Request, res: Response): Promise<void> {
        try {
            const parsed = verify2FASchema.safeParse(req.body);
            if (!parsed.success) {
                res.status(400).json({ error: parsed.error.errors[0].message });
                return;
            }

            const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
            const userAgent = req.headers['user-agent'] || 'unknown';

            const result = await authService.verifyTwoFactor(
                parsed.data.tempToken,
                parsed.data.code,
                ip,
                userAgent,
                parsed.data.rememberDevice ?? true,
                parsed.data.deviceToken,
                parsed.data.deviceName
            );

            res.status(200).json({
                message: 'Verificacao em duas etapas concluida com sucesso.',
                user: result.user,
                token: result.token,
                mustChangePassword: result.mustChangePassword,
                deviceTrusted: result.deviceTrusted ?? false
            });
        } catch (error: any) {
            res.status(400).json({ error: error.message || 'Codigo de 2 etapas invalido ou expirado.' });
        }
    }

    public async changePassword(req: Request, res: Response): Promise<void> {
        try {
            if (!req.user) {
                res.status(401).json({ error: 'Nao autenticado.' });
                return;
            }

            const parsed = changePasswordSchema.safeParse(req.body);
            if (!parsed.success) {
                res.status(400).json({ error: parsed.error.errors[0].message });
                return;
            }

            const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';

            await authService.changePassword(
                req.user.id,
                parsed.data.currentPassword || null,
                parsed.data.newPassword,
                ip
            );

            res.status(200).json({ message: 'Senha atualizada com sucesso.' });
        } catch (error: any) {
            res.status(400).json({ error: error.message || 'Falha ao atualizar senha.' });
        }
    }

    public async logout(req: Request, res: Response): Promise<void> {
        try {
            const authHeader = req.headers.authorization;
            const token = authHeader?.split(' ')[1] || '';
            await authService.logout(token, req.user?.id);
            res.status(200).json({ message: 'Sessao encerrada com sucesso.' });
        } catch (error: any) {
            res.status(500).json({ error: 'Erro ao encerrar sessao.' });
        }
    }

    public async me(req: Request, res: Response): Promise<void> {
        try {
            if (!req.user) {
                res.status(401).json({ error: 'Nao autenticado.' });
                return;
            }

            const profile = await authService.getCurrentUser(req.user.id);
            res.status(200).json({ user: profile });
        } catch (error: any) {
            res.status(404).json({ error: error.message || 'Usuario nao encontrado.' });
        }
    }

    public async forgotPassword(req: Request, res: Response): Promise<void> {
        try {
            const parsed = forgotPasswordSchema.safeParse(req.body);
            if (!parsed.success) {
                res.status(400).json({ error: parsed.error.errors[0].message });
                return;
            }

            const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
            const userAgent = req.headers['user-agent'] || 'unknown';

            const result = await authService.requestPasswordReset(
                parsed.data.identifier,
                ip,
                userAgent
            );

            res.status(200).json(result);
        } catch (error: any) {
            res.status(400).json({ error: error.message || 'Falha ao solicitar redefinicao de senha.' });
        }
    }

    public async resetPassword(req: Request, res: Response): Promise<void> {
        try {
            const parsed = resetPasswordSchema.safeParse(req.body);
            if (!parsed.success) {
                res.status(400).json({ error: parsed.error.errors[0].message });
                return;
            }

            const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
            const userAgent = req.headers['user-agent'] || 'unknown';

            const result = await authService.resetPasswordWithOtp(
                parsed.data.identifier,
                parsed.data.otp,
                parsed.data.newPassword,
                ip,
                userAgent
            );

            res.status(200).json(result);
        } catch (error: any) {
            res.status(400).json({ error: error.message || 'Falha ao redefinir senha com codigo OTP.' });
        }
    }
}

export const authController = new AuthController();
