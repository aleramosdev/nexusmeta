import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { parseSqlUtcDate } from '../../BD/adapters/SqlDialectHelper.js';
import { authRepository } from '../repositories/authRepository.js';
import { oauthRepository } from '../repositories/oauthRepository.js';
import { healthAlertService } from '../services/audit/healthAlertService.js';
import { logSecurityEvent } from '../services/audit/logger.js';
import { logService } from '../services/audit/logService.js';
import { emailService } from '../services/emailService.js';
import { jwtService } from '../services/security/jwtService.js';
import { oauthService, type OAuthProviderId } from '../services/security/oauthService.js';
import {
  buildTotpSetupPayload,
  generateNumericOtp,
  generateTotpSecret,
  hashOneTimeToken,
  verifyTotpCode,
} from '../services/security/totpService.js';
import { escapeHtml } from '../services/security/urlSafety.js';
import { tenantService } from '../services/tenantService.js';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../middlewares/http.middleware.js';

function mapUserPublic(u: any) {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    secondaryEmail: u.secondary_email,
    name: u.name,
    phone: u.phone,
    role: u.role,
    tenantId: u.tenant_id,
  };
}

class AuthController {
  public async registerDisabled(_req: Request, res: Response): Promise<void> {
    res.status(403).json({
      success: false,
      error: 'Cadastro público desabilitado. Somente o administrador pode criar novas contas.',
    });
  }

  public async login(req: Request, res: Response): Promise<void> {
    const identifier = String(req.body?.identifier || req.body?.email || req.body?.username || '')
      .trim()
      .toLowerCase();
    const password = String(req.body?.password || '');

    if (!identifier || !password) {
      throw new ValidationError('Informe usuário/e-mail e senha.');
    }

    const user = await authRepository.findUserByIdentifier(identifier);
    if (!user) {
      throw new UnauthorizedError('Credenciais inválidas.');
    }
    if (!user.is_active) {
      throw new ForbiddenError('Usuário desativado pelo administrador.');
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      await authRepository.recordSecurityEvent({
        tenantId: user.tenant_id,
        userId: user.id,
        eventType: 'LOGIN_FAILED_PASSWORD',
        severity: 'low',
        ipAddress: req.ip,
        userAgent: String(req.headers['user-agent'] || ''),
      });
      throw new UnauthorizedError('Credenciais inválidas.');
    }

    if (user.two_factor_enabled) {
      let method: 'email' | 'totp' =
        user.two_factor_method === 'totp' && user.two_factor_secret ? 'totp' : 'email';
      let notice: string | undefined;

      if (method === 'email') {
        const otp = generateNumericOtp(6);
        await authRepository.updateLoginOtp(user.id, hashOneTimeToken(otp));
        const delivery = await emailService.sendMailDetailed(
          user.email,
          'NexusWA — Código de Verificação em 2 Etapas (2FA)',
          `<p>Olá <strong>${escapeHtml(user.name)}</strong>,</p><p>Seu código de acesso em duas etapas é: <strong style="font-size:20px;letter-spacing:3px;">${otp}</strong></p><p>Válido por 10 minutos.</p>`
        );

        if (!delivery.ok) {
          await authRepository.updateLoginOtp(user.id, null).catch(() => {});
          if (user.two_factor_secret) {
            method = 'totp';
            notice =
              'Não foi possível enviar o código por e-mail; use o código de 6 dígitos do seu App Autenticador.';
          } else {
            throw new AppError(
              'Não foi possível enviar o código 2FA por e-mail (falha ou bloqueio SMTP no servidor). Tente novamente em instantes ou peça ao administrador para redefinir o 2FA da conta.',
              503,
              'EMAIL_DELIVERY_FAILED'
            );
          }
        }
      }

      const twoFactorToken = jwtService.signTwoFactorToken(user.id, method);
      res.json({
        success: true,
        requires2FA: true,
        twoFactorMethod: method,
        twoFactorToken,
        ...(notice ? { notice } : {}),
      });
      return;
    }

    await authRepository.touchLastLogin(user.id);
    const pair = await jwtService.issueTokenPair({
      user: {
        id: user.id,
        role: user.role,
        tenantId: user.tenant_id || null,
        username: user.username,
        email: user.email,
        tokenVersion: Number(user.token_version ?? 1),
      },
      userAgent: String(req.headers['user-agent'] || ''),
      ipAddress: req.ip,
    });
    jwtService.setRefreshCookie(res, pair.refreshToken, req);

    res.json({
      success: true,
      token: pair.accessToken,
      refreshToken: pair.refreshToken,
      expiresIn: pair.expiresIn,
      user: mapUserPublic(user),
    });
  }

  public async verify2FA(req: Request, res: Response): Promise<void> {
    const twoFactorToken = String(req.body?.twoFactorToken || '');
    const code = String(req.body?.code || '')
      .replace(/[\s-]/g, '')
      .trim();
    if (!twoFactorToken || !code) {
      throw new ValidationError('Informe o token de desafio e o código de 6 dígitos.');
    }

    let challenge: { userId: string; method: 'email' | 'totp' };
    try {
      challenge = jwtService.verifyTwoFactorToken(twoFactorToken);
    } catch {
      throw new UnauthorizedError('Desafio 2FA expirado ou inválido. Faça login novamente.');
    }

    const user = await authRepository.findUserById(challenge.userId);
    if (!user || !user.is_active) {
      throw new NotFoundError('Usuário não encontrado ou inativo.');
    }

    if (challenge.method === 'totp') {
      if (!user.two_factor_secret || !verifyTotpCode(user.two_factor_secret, code)) {
        throw new UnauthorizedError('Código autenticador (TOTP) inválido.');
      }
    } else {
      const codeHash = hashOneTimeToken(code);
      const expiresDate = parseSqlUtcDate(user.login_otp_expires_at);
      const notExpired = Boolean(expiresDate && expiresDate.getTime() > Date.now());
      if (!user.login_otp_hash || !notExpired || user.login_otp_hash !== codeHash) {
        throw new UnauthorizedError('Código por e-mail inválido ou expirado.');
      }
      await authRepository.updateLoginOtp(user.id, null);
    }

    await authRepository.touchLastLogin(user.id);
    const pair = await jwtService.issueTokenPair({
      user: {
        id: user.id,
        role: user.role,
        tenantId: user.tenant_id || null,
        username: user.username,
        email: user.email,
        tokenVersion: Number(user.token_version ?? 1),
      },
      userAgent: String(req.headers['user-agent'] || ''),
      ipAddress: req.ip,
    });
    jwtService.setRefreshCookie(res, pair.refreshToken, req);

    res.json({
      success: true,
      token: pair.accessToken,
      refreshToken: pair.refreshToken,
      expiresIn: pair.expiresIn,
      user: mapUserPublic(user),
    });
  }

  public async refresh(req: Request, res: Response): Promise<void> {
    const rawRefresh = jwtService.extractRefreshTokenFromRequest(req);
    if (!rawRefresh) {
      throw new UnauthorizedError('Refresh token não informado.');
    }
    const rotated = await jwtService.rotateRefreshToken({
      rawRefreshToken: rawRefresh,
      userAgent: String(req.headers['user-agent'] || ''),
      ipAddress: req.ip,
    });
    jwtService.setRefreshCookie(res, rotated.refreshToken, req);
    res.json({
      success: true,
      token: rotated.accessToken,
      refreshToken: rotated.refreshToken,
      expiresIn: rotated.expiresIn,
      user: mapUserPublic(rotated.user),
    });
  }

  public async logout(req: Request, res: Response): Promise<void> {
    const rawRefresh = jwtService.extractRefreshTokenFromRequest(req);
    await jwtService.revokeSessionToken({
      jti: req.user?.jti,
      userId: req.user?.userId ?? null,
      rawRefreshToken: rawRefresh,
      reason: 'user_logout',
    });
    jwtService.clearRefreshCookie(res, req);
    res.json({ success: true });
  }

  public async logoutAll(req: Request, res: Response): Promise<void> {
    const userId = req.user!.userId;
    await authRepository.bumpTokenVersion(userId);
    await authRepository.revokeAllRefreshTokensForUser(userId);
    if (req.user?.jti) {
      await jwtService.revokeSessionToken({ jti: req.user.jti, userId, reason: 'logout_all' });
    }
    jwtService.clearRefreshCookie(res, req);
    res.json({ success: true, message: 'Todas as sessões ativas foram revogadas.' });
  }

  public async listSessions(req: Request, res: Response): Promise<void> {
    const sessions = await authRepository.listActiveSessions(req.user!.userId);
    res.json({ success: true, sessions });
  }

  public async revokeSession(req: Request, res: Response): Promise<void> {
    await authRepository.revokeSessionById(req.user!.userId, String(req.params.id));
    res.json({ success: true });
  }

  public async me(req: Request, res: Response): Promise<void> {
    const u = await authRepository.findUserProfileById(req.user!.userId);
    if (!u) {
      throw new NotFoundError('Usuário não encontrado.');
    }
    const tenantInfo = req.effectiveTenantId ? await tenantService.getById(req.effectiveTenantId) : null;
    const operational = req.effectiveTenantId
      ? await tenantService.isOperational(req.effectiveTenantId)
      : { allowed: true };

    res.json({
      success: true,
      user: mapUserPublic(u),
      effectiveTenantId: req.effectiveTenantId,
      isImpersonating: Boolean(req.isImpersonating),
      tenant: tenantInfo
        ? { ...tenantInfo.tenant, geminiApiKey: tenantInfo.tenant.hasCustomGeminiKey ? '••••••••••••' : null }
        : null,
      plan: tenantInfo?.plan || null,
      operational,
    });
  }

  public async listTeam(req: Request, res: Response): Promise<void> {
    const members = await authRepository.listTeamMembers(req.effectiveTenantId!);
    res.json({ success: true, members });
  }

  public async addTeamMember(req: Request, res: Response): Promise<void> {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const phone = String(req.body?.phone || '').replace(/\D/g, '');

    if (!name || !email || password.length < 6) {
      throw new ValidationError('Nome, e-mail e senha (min 6 dígitos) obrigatórios.');
    }
    if (await authRepository.emailExists(email)) {
      throw new ConflictError('E-mail já está em uso.');
    }

    const id = uuidv4();
    const username = `${email.split('@')[0].replace(/[^a-z0-9]/g, '')}_${Math.floor(100 + Math.random() * 900)}`;
    const hash = await bcrypt.hash(password, await bcrypt.genSalt(12));
    await authRepository.createModerator({
      id,
      username,
      email,
      passwordHash: hash,
      name,
      phone: phone || null,
      tenantId: req.effectiveTenantId!,
    });
    res.json({ success: true, id });
  }

  public async deleteTeamMember(req: Request, res: Response): Promise<void> {
    if (req.params.id === req.user!.userId) {
      throw new ValidationError('Você não pode excluir sua própria conta principal.');
    }
    await authRepository.deleteModerator(String(req.params.id), req.effectiveTenantId!);
    res.json({ success: true });
  }

  public async changePassword(req: Request, res: Response): Promise<void> {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (newPassword.length < 6) {
      throw new ValidationError('A nova senha deve ter pelo menos 6 caracteres.');
    }
    const user = await authRepository.findUserById(req.user!.userId);
    if (!user) {
      throw new NotFoundError('Usuário não encontrado.');
    }
    const ok = await bcrypt.compare(currentPassword, user.password_hash);
    if (!ok) {
      throw new UnauthorizedError('Senha atual incorreta.');
    }
    const nextHash = await bcrypt.hash(newPassword, await bcrypt.genSalt(12));
    await authRepository.updatePasswordAndBumpVersion(user.id, nextHash);
    await authRepository.revokeAllRefreshTokensForUser(user.id);
    if (req.user?.jti) {
      await jwtService.revokeSessionToken({ jti: req.user.jti, userId: user.id, reason: 'password_changed' });
    }
    res.json({ success: true, message: 'Senha atualizada e sessões anteriores invalidadas.' });
  }

  public async forgotPassword(req: Request, res: Response): Promise<void> {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      throw new ValidationError('Informe um e-mail válido.');
    }

    const u = await authRepository.findUserByIdentifier(email);
    if (u) {
      const rawToken = crypto.randomBytes(24).toString('hex');
      await authRepository.createPasswordResetToken(u.id, hashOneTimeToken(rawToken));
      const sent = await emailService.sendMail(
        u.email,
        'NexusWA — Código de Recuperação de Senha',
        `<p>Olá <strong>${escapeHtml(u.name)}</strong>,</p><p>Use o código/token abaixo para redefinir sua senha (válido por 30 minutos):</p><p><code style="font-size:16px;padding:8px;background:#f4f4f5;border-radius:6px;">${rawToken}</code></p>`
      );
      await logService.record({
        tenantId: u.tenant_id || null,
        category: 'system',
        severity: 'info',
        actorName: u.email,
        title: `Solicitação de recuperação de senha (${sent ? 'e-mail enviado' : 'SMTP não configurado no servidor'})`,
        actionTaken: 'password_reset_requested',
      });
    }

    res.json({
      success: true,
      message: 'Se o e-mail estiver cadastrado e o SMTP ativo, enviaremos o token de redefinição válido por 30 minutos.',
    });
  }

  public async resetPassword(req: Request, res: Response): Promise<void> {
    const token = String(req.body?.token || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    if (!token || newPassword.length < 6) {
      throw new ValidationError('Informe o token de recuperação e uma nova senha com mínimo de 6 caracteres.');
    }

    const tokenHash = hashOneTimeToken(token);
    const resetRow = await authRepository.findPasswordResetByHash(tokenHash);
    const resetExpires = parseSqlUtcDate(resetRow?.expires_at);
    if (!resetRow || resetRow.used_at || !resetExpires || resetExpires.getTime() <= Date.now()) {
      logSecurityEvent('invalid_password_reset_token');
      throw new ValidationError('Token de recuperação inválido ou expirado.');
    }

    const nextHash = await bcrypt.hash(newPassword, await bcrypt.genSalt(12));
    await authRepository.updatePasswordAndBumpVersion(resetRow.user_id, nextHash);
    await authRepository.revokeAllRefreshTokensForUser(resetRow.user_id);
    await authRepository.markPasswordResetUsed(resetRow.id);

    res.json({ success: true, message: 'Senha redefinida com sucesso. Você já pode acessar o painel.' });
  }

  public async getSecuritySettings(req: Request, res: Response): Promise<void> {
    const { user: u, tenant: t } = await authRepository.getSecuritySettings(
      req.user!.userId,
      req.effectiveTenantId || null
    );
    const emailInfo = emailService.getDeliveryInfo();
    res.json({
      success: true,
      security: {
        twoFactorEnabled: Boolean(u.two_factor_enabled),
        twoFactorMethod: u.two_factor_method || 'email',
        hasTotpConfigured: Boolean(u.two_factor_secret),
        userEmail: u.email || '',
        emailDeliveryConfigured: emailInfo.configured,
        emailProviders: emailInfo.providers,
        customBrandName: t.custom_brand_name || '',
        customLogoUrl: t.custom_logo_url || '',
        alertWhatsappPhone: t.alert_whatsapp_phone || '',
        alertsEnabled: t.alerts_enabled !== undefined ? Boolean(t.alerts_enabled) : true,
      },
    });
  }

  public async setupTotp(req: Request, res: Response): Promise<void> {
    const secret = generateTotpSecret();
    await authRepository.saveTotpSecret(req.user!.userId, secret);
    const payload = await buildTotpSetupPayload(req.user!.email || req.user!.username, secret);
    res.json({ success: true, ...payload });
  }

  public async sendEmail2FACode(req: Request, res: Response): Promise<void> {
    const user = await authRepository.findUserById(req.user!.userId);
    if (!user || !user.email) {
      throw new ValidationError('Sua conta não possui um e-mail válido cadastrado.');
    }

    const otp = generateNumericOtp(6);
    await authRepository.updateLoginOtp(user.id, hashOneTimeToken(otp));

    const delivery = await emailService.sendMailDetailed(
      user.email,
      'NexusWA — Confirmação de Ativação do 2FA por E-mail',
      `<p>Olá <strong>${escapeHtml(user.name)}</strong>,</p><p>Use o código abaixo para confirmar que você recebe e-mails antes de ativar a autenticação em 2 etapas:</p><p><strong style="font-size:22px;letter-spacing:4px;">${otp}</strong></p><p>Válido por 10 minutos.</p>`
    );

    if (!delivery.ok) {
      await authRepository.updateLoginOtp(user.id, null).catch(() => {});
      throw new AppError(
        'Não foi possível enviar o e-mail de teste (SMTP indisponível ou bloqueado pelo servidor). Recomendamos usar o App Autenticador (TOTP), que funciona 100% offline.',
        503,
        'EMAIL_DELIVERY_FAILED'
      );
    }

    res.json({
      success: true,
      message: `Código de confirmação enviado para ${user.email}. Digite os 6 dígitos recebidos para concluir a ativação.`,
      provider: delivery.provider,
    });
  }

  public async toggleTwoFactor(req: Request, res: Response): Promise<void> {
    const enabled = Boolean(req.body?.enabled);
    const method: 'email' | 'totp' = req.body?.method === 'totp' ? 'totp' : 'email';
    const currentPassword = String(req.body?.currentPassword || '');
    const code = String(req.body?.code || '')
      .replace(/[\s-]/g, '')
      .trim();

    const user = await authRepository.findUserById(req.user!.userId);
    if (!user) throw new NotFoundError('Usuário não encontrado.');

    const passOk = await bcrypt.compare(currentPassword, user.password_hash);
    if (!passOk) throw new UnauthorizedError('Senha atual incorreta.');

    if (enabled && method === 'totp') {
      if (!user.two_factor_secret || !verifyTotpCode(user.two_factor_secret, code)) {
        throw new ValidationError('Informe o código válido de 6 dígitos do aplicativo autenticador.');
      }
    }

    if (enabled && method === 'email') {
      const alreadyEmail2FA = Boolean(user.two_factor_enabled && user.two_factor_method === 'email');
      if (!alreadyEmail2FA) {
        const expiresDate = parseSqlUtcDate(user.login_otp_expires_at);
        const notExpired = Boolean(expiresDate && expiresDate.getTime() > Date.now());
        if (!code || !user.login_otp_hash || !notExpired || user.login_otp_hash !== hashOneTimeToken(code)) {
          throw new ValidationError(
            'Antes de ativar o 2FA por e-mail, clique em "Enviar Código de Teste" e informe o código de 6 dígitos recebido na sua caixa de entrada.'
          );
        }
        await authRepository.updateLoginOtp(user.id, null);
      }
    }

    if (!enabled) {
      await authRepository.updateLoginOtp(user.id, null).catch(() => {});
    }

    await authRepository.setTwoFactorEnabled(user.id, enabled, method);
    res.json({ success: true, twoFactorEnabled: enabled, twoFactorMethod: method });
  }

  public async updateWorkspaceSettings(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const b = req.body || {};
    const customBrandName = b.customBrandName !== undefined ? String(b.customBrandName || '').trim().slice(0, 80) : undefined;
    const customLogoUrlRaw = b.customLogoUrl !== undefined ? String(b.customLogoUrl || '').trim() : undefined;
    const safeLogo =
      customLogoUrlRaw === undefined
        ? undefined
        : customLogoUrlRaw === ''
        ? null
        : customLogoUrlRaw.startsWith('data:image/') ||
          customLogoUrlRaw.startsWith('https://') ||
          customLogoUrlRaw.startsWith('/')
        ? customLogoUrlRaw.slice(0, 600_000)
        : undefined;

    if (customLogoUrlRaw && safeLogo === undefined) {
      throw new ValidationError('Logomarca deve ser DataURL de imagem válida, HTTPS ou caminho relativo.');
    }

    const alertPhone =
      b.alertWhatsappPhone !== undefined ? String(b.alertWhatsappPhone || '').replace(/\D/g, '').slice(0, 20) : undefined;
    const alertsEnabled = b.alertsEnabled !== undefined ? Boolean(b.alertsEnabled) : undefined;

    await authRepository.updateWorkspaceBrandingAndAlerts({
      tenantId,
      customBrandName,
      safeLogo,
      alertPhone,
      alertsEnabled,
    });

    if (b.sendTestAlert && alertPhone) {
      await healthAlertService.notifyOwnerHealthIssue({
        tenantId,
        eventKey: `manual_test_${Date.now()}`,
        title: 'Teste de Alerta Proativo',
        message: 'Seus alertas de saúde de chips e APIs no WhatsApp do proprietário estão configurados com sucesso.',
        severity: 'warn',
        cooldownMinutes: 0,
      });
    }

    res.json({ success: true });
  }

  // --- OAuth 2.0 / OIDC Client Endpoints ---
  public async listOAuthProviders(_req: Request, res: Response): Promise<void> {
    res.json({ success: true, providers: oauthService.getEnabledProviders() });
  }

  public async startOAuth(req: Request, res: Response): Promise<void> {
    const provider = String(req.params.provider || '').toLowerCase() as OAuthProviderId;
    if (!['google', 'github', 'oidc'].includes(provider)) {
      throw new ValidationError('Provedor OAuth não suportado.');
    }
    const { authorizeUrl } = await oauthService.startClientLogin({
      provider,
      linkUserId: req.user?.userId || null,
      redirectAfter: typeof req.query.redirect === 'string' ? req.query.redirect : '/',
    });
    if (req.query.mode === 'json') {
      res.json({ success: true, authorizeUrl });
      return;
    }
    res.redirect(authorizeUrl);
  }

  public async oauthCallback(req: Request, res: Response): Promise<void> {
    const provider = String(req.params.provider || '').toLowerCase() as OAuthProviderId;
    const code = String(req.query.code || '');
    const state = String(req.query.state || '');
    if (!code || !state) {
      throw new ValidationError('Parâmetros code e state OAuth são obrigatórios.');
    }
    const result = await oauthService.handleClientCallback({
      provider,
      code,
      state,
      userAgent: String(req.headers['user-agent'] || ''),
      ipAddress: req.ip,
    });
    jwtService.setRefreshCookie(res, result.refreshToken, req);
    res.redirect(`${result.redirectAfter}#oauth_token=${encodeURIComponent(result.accessToken)}`);
  }

  public async listLinkedOAuthAccounts(req: Request, res: Response): Promise<void> {
    const accounts = await oauthRepository.listOAuthAccountsForUser(req.user!.userId);
    res.json({ success: true, accounts });
  }

  public async unlinkOAuthAccount(req: Request, res: Response): Promise<void> {
    await oauthRepository.unlinkOAuthAccount(req.user!.userId, String(req.params.provider || ''));
    res.json({ success: true });
  }
}

export const authController = new AuthController();
