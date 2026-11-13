import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import {
  DEFAULT_AI_KNOWLEDGE_BASE,
  DEFAULT_AI_SYSTEM_PROMPT,
  DEFAULT_GLOBAL_SETTINGS,
} from '../config/defaults.js';
import { env } from '../config/env.js';
import { exec, query } from '../../BD/connection.js';
import { requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { healthAlertService } from '../services/audit/healthAlertService.js';
import { logService } from '../services/audit/logService.js';
import { emailService } from '../services/emailService.js';
import { escapeHtml } from '../services/security/urlSafety.js';
import {
  buildTotpSetupPayload,
  generateNumericOtp,
  generateTotpSecret,
  hashOneTimeToken,
  verifyTotpCode,
} from '../services/security/totpService.js';
import { tenantService } from '../services/tenantService.js';

const router = Router();

function signToken(payload: { userId: string; role: string; tenantId: string | null; username: string; email: string }): string {
  return jwt.sign({ ...payload, purpose: 'session' }, env.jwtSecret, { expiresIn: env.jwtExpiresIn as any });
}

router.post('/register', async (_req, res) => {
  res.status(403).json({
    success: false,
    error: 'Cadastro público desabilitado. Somente o administrador pode criar novas contas.',
  });
});

router.post('/login', async (req, res) => {
  try {
    const identifier = String(req.body?.identifier || req.body?.email || req.body?.username || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!identifier ||!password) {
      res.status(400).json({ success: false, error: 'Informe usuário/e-mail e senha.' });
      return;
    }

    const rows = await query<any>(
      `SELECT * FROM users
       WHERE LOWER(username) = ? OR LOWER(email) = ? OR LOWER(COALESCE(secondary_email, '')) = ?
       LIMIT 1`,
      [identifier, identifier, identifier]
    );

    if (!rows.length) {
      res.status(401).json({ success: false, error: 'Credenciais inválidas.' });
      return;
    }

    const user = rows[0];
    if (!user.is_active) {
      res.status(403).json({ success: false, error: 'Usuário desativado pelo administrador.' });
      return;
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      res.status(401).json({ success: false, error: 'Credenciais inválidas.' });
      return;
    }

    if (user.two_factor_enabled) {
      const method: 'email' | 'totp' = user.two_factor_method === 'totp' && user.two_factor_secret ? 'totp' : 'email';
      if (method === 'email') {
        const otp = generateNumericOtp(6);
        const otpHash = hashOneTimeToken(otp);
        await exec(
          `UPDATE users SET login_otp_hash = ?, login_otp_expires_at = DATE_ADD(NOW(), INTERVAL 10 MINUTE) WHERE id = ?`,
          [otpHash, user.id]
        );
        await emailService.sendMail(
          user.email,
          'NexusWA — Código de Verificação em 2 Etapas (2FA)',
          `<p>Olá <strong>${escapeHtml(user.name)}</strong>,</p><p>Seu código de acesso em duas etapas é: <strong style="font-size:20px;letter-spacing:3px;">${otp}</strong></p><p>Válido por 10 minutos.</p>`
        );
      }

      const twoFactorToken = jwt.sign(
        { purpose: '2fa_challenge', userId: user.id, method },
        env.jwtSecret,
        { expiresIn: '10m' }
      );

      res.json({
        success: true,
        requires2FA: true,
        twoFactorMethod: method,
        twoFactorToken,
      });
      return;
    }

    const token = signToken({
      userId: user.id,
      role: user.role,
      tenantId: user.tenant_id || null,
      username: user.username,
      email: user.email,
    });

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        secondaryEmail: user.secondary_email,
        name: user.name,
        phone: user.phone,
        role: user.role,
        tenantId: user.tenant_id,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Erro ao fazer login.' });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  try {
    const rows = await query<any>(
      `SELECT id, username, email, secondary_email, name, phone, role, tenant_id, is_active, created_at FROM users WHERE id = ? LIMIT 1`,
      [req.user!.userId]
    );
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Usuário não encontrado.' });
      return;
    }
    const u = rows[0];
    const tenantInfo = req.effectiveTenantId ? await tenantService.getById(req.effectiveTenantId) : null;
    const operational = req.effectiveTenantId
      ? await tenantService.isOperational(req.effectiveTenantId)
      : { allowed: true };

    res.json({
      success: true,
      user: {
        id: u.id,
        username: u.username,
        email: u.email,
        secondaryEmail: u.secondary_email,
        name: u.name,
        phone: u.phone,
        role: u.role,
        tenantId: u.tenant_id,
      },
      effectiveTenantId: req.effectiveTenantId,
      isImpersonating: Boolean(req.isImpersonating),
      tenant: tenantInfo ? { ...tenantInfo.tenant, geminiApiKey: tenantInfo.tenant.hasCustomGeminiKey ? '••••••••••••' : null } : null,
      plan: tenantInfo?.plan || null,
      operational,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.get('/team', requireAuth, requireRole('SUPER_ADMIN', 'TENANT_OWNER'), async (req, res) => {
  try {
    const rows = await query<any>(
      `SELECT id, username, email, name, phone, role, is_active, created_at FROM users WHERE tenant_id = ? ORDER BY created_at ASC`,
      [req.effectiveTenantId]
    );
    res.json({ success: true, members: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/team', requireAuth, requireRole('SUPER_ADMIN', 'TENANT_OWNER'), async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const phone = String(req.body?.phone || '').replace(/\D/g, '');

    if (!name ||!email || password.length < 6) {
      res.status(400).json({ success: false, error: 'Nome, e-mail e senha (min 6 dígitos) obrigatórios.' });
      return;
    }

    const exists = await query<any>(`SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1`, [email]);
    if (exists.length > 0) {
      res.status(409).json({ success: false, error: 'E-mail já está em uso.' });
      return;
    }

    const id = uuidv4();
    const username = `${email.split('@')[0].replace(/[^a-z0-9]/g, '')}_${Math.floor(100 + Math.random() * 900)}`;
    const hash = await bcrypt.hash(password, await bcrypt.genSalt(12));

    await exec(
      `INSERT INTO users (id, username, email, password_hash, name, phone, role, tenant_id, is_active)
       VALUES (?, ?, ?, ?, ?, ?, 'TENANT_MODERATOR', ?, TRUE)`,
      [id, username, email, hash, name, phone || null, req.effectiveTenantId]
    );

    res.json({ success: true, id });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/change-password', requireAuth, async (req, res) => {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (newPassword.length < 6) {
      res.status(400).json({ success: false, error: 'A nova senha deve ter pelo menos 6 caracteres.' });
      return;
    }
    const rows = await query<any>(`SELECT password_hash FROM users WHERE id = ? LIMIT 1`, [req.user!.userId]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Usuário não encontrado.' });
      return;
    }
    const ok = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!ok) {
      res.status(401).json({ success: false, error: 'Senha atual incorreta.' });
      return;
    }
    const nextHash = await bcrypt.hash(newPassword, await bcrypt.genSalt(12));
    await exec(`UPDATE users SET password_hash = ? WHERE id = ?`, [nextHash, req.user!.userId]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.delete('/team/:id', requireAuth, requireRole('SUPER_ADMIN', 'TENANT_OWNER'), async (req, res) => {
  try {
    if (req.params.id === req.user!.userId) {
      res.status(400).json({ success: false, error: 'Você não pode excluir sua própria conta principal.' });
      return;
    }
    await exec(`DELETE FROM users WHERE id = ? AND tenant_id = ? AND role = 'TENANT_MODERATOR'`, [
      req.params.id,
      req.effectiveTenantId,
    ]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

// --- 2FA Verification on Login ---
router.post('/login/verify-2fa', async (req, res) => {
  try {
    const twoFactorToken = String(req.body?.twoFactorToken || '');
    const code = String(req.body?.code || '').trim();
    if (!twoFactorToken || !code) {
      res.status(400).json({ success: false, error: 'Informe o token de desafio e o código de 6 dígitos.' });
      return;
    }

    let payload: any;
    try {
      payload = jwt.verify(twoFactorToken, env.jwtSecret);
    } catch {
      res.status(401).json({ success: false, error: 'Desafio 2FA expirado. Faça login novamente.' });
      return;
    }
    if (payload?.purpose !== '2fa_challenge' || !payload?.userId) {
      res.status(401).json({ success: false, error: 'Token 2FA inválido.' });
      return;
    }

    const rows = await query<any>(`SELECT * FROM users WHERE id = ? AND is_active = TRUE LIMIT 1`, [payload.userId]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Usuário não encontrado ou inativo.' });
      return;
    }
    const user = rows[0];
    const method: 'email' | 'totp' = payload.method === 'totp' ? 'totp' : 'email';

    if (method === 'totp') {
      if (!user.two_factor_secret || !verifyTotpCode(user.two_factor_secret, code)) {
        res.status(401).json({ success: false, error: 'Código autenticador (TOTP) inválido.' });
        return;
      }
    } else {
      const codeHash = hashOneTimeToken(code);
      const notExpired = user.login_otp_expires_at && new Date(user.login_otp_expires_at).getTime() > Date.now();
      if (!user.login_otp_hash || !notExpired || user.login_otp_hash !== codeHash) {
        res.status(401).json({ success: false, error: 'Código por e-mail inválido ou expirado.' });
        return;
      }
      await exec(`UPDATE users SET login_otp_hash = NULL, login_otp_expires_at = NULL WHERE id = ?`, [user.id]);
    }

    const token = signToken({
      userId: user.id,
      role: user.role,
      tenantId: user.tenant_id || null,
      username: user.username,
      email: user.email,
    });

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        secondaryEmail: user.secondary_email,
        name: user.name,
        phone: user.phone,
        role: user.role,
        tenantId: user.tenant_id,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

// --- Esqueci minha senha / Recuperacao ---
router.post('/forgot-password', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      res.status(400).json({ success: false, error: 'Informe um e-mail válido.' });
      return;
    }

    const rows = await query<any>(
      `SELECT id, name, email, tenant_id FROM users WHERE LOWER(email) = ? OR LOWER(COALESCE(secondary_email, '')) = ? LIMIT 1`,
      [email, email]
    );

    if (rows.length > 0) {
      const u = rows[0];
      const rawToken = crypto.randomBytes(24).toString('hex');
      const tokenHash = hashOneTimeToken(rawToken);
      await exec(
        `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at)
         VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 30 MINUTE))`,
        [uuidv4(), u.id, tokenHash]
      );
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
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/reset-password', async (req, res) => {
  try {
    const token = String(req.body?.token || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    if (!token || newPassword.length < 6) {
      res.status(400).json({ success: false, error: 'Informe o token de recuperação e uma nova senha com mínimo de 6 caracteres.' });
      return;
    }

    const tokenHash = hashOneTimeToken(token);
    const rows = await query<any>(
      `SELECT id, user_id, expires_at, used_at FROM password_reset_tokens
       WHERE token_hash = ? ORDER BY created_at DESC LIMIT 1`,
      [tokenHash]
    );
    if (!rows.length || rows[0].used_at || new Date(rows[0].expires_at).getTime() <= Date.now()) {
      res.status(400).json({ success: false, error: 'Token de recuperação inválido ou expirado.' });
      return;
    }

    const nextHash = await bcrypt.hash(newPassword, await bcrypt.genSalt(12));
    await exec(`UPDATE users SET password_hash = ? WHERE id = ?`, [nextHash, rows[0].user_id]);
    await exec(`UPDATE password_reset_tokens SET used_at = NOW() WHERE id = ?`, [rows[0].id]);

    res.json({ success: true, message: 'Senha redefinida com sucesso. Você já pode acessar o painel.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

// --- Seguranca da Conta (2FA, Alertas Proativos & White-Label) ---
router.get('/security-settings', requireAuth, async (req, res) => {
  try {
    const uRows = await query<any>(
      `SELECT two_factor_enabled, two_factor_method, two_factor_secret, email FROM users WHERE id = ? LIMIT 1`,
      [req.user!.userId]
    );
    const tRows = req.effectiveTenantId
      ? await query<any>(
          `SELECT custom_brand_name, custom_logo_url, alert_whatsapp_phone, alerts_enabled FROM tenants WHERE id = ? LIMIT 1`,
          [req.effectiveTenantId]
        )
      : [];

    const u = uRows[0] || {};
    const t = tRows[0] || {};
    res.json({
      success: true,
      security: {
        twoFactorEnabled: Boolean(u.two_factor_enabled),
        twoFactorMethod: u.two_factor_method || 'email',
        hasTotpConfigured: Boolean(u.two_factor_secret),
        userEmail: u.email || '',
        customBrandName: t.custom_brand_name || '',
        customLogoUrl: t.custom_logo_url || '',
        alertWhatsappPhone: t.alert_whatsapp_phone || '',
        alertsEnabled: t.alerts_enabled !== undefined ? Boolean(t.alerts_enabled) : true,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/2fa/setup-totp', requireAuth, async (req, res) => {
  try {
    const secret = generateTotpSecret();
    await exec(`UPDATE users SET two_factor_secret = ? WHERE id = ?`, [secret, req.user!.userId]);
    const payload = await buildTotpSetupPayload(req.user!.email || req.user!.username, secret);
    res.json({ success: true, ...payload });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/2fa/toggle', requireAuth, async (req, res) => {
  try {
    const enabled = Boolean(req.body?.enabled);
    const method: 'email' | 'totp' = req.body?.method === 'totp' ? 'totp' : 'email';
    const currentPassword = String(req.body?.currentPassword || '');
    const code = String(req.body?.code || '').trim();

    const rows = await query<any>(`SELECT password_hash, two_factor_secret FROM users WHERE id = ? LIMIT 1`, [
      req.user!.userId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Usuário não encontrado.' });
      return;
    }

    const passOk = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!passOk) {
      res.status(401).json({ success: false, error: 'Senha atual incorreta.' });
      return;
    }

    if (enabled && method === 'totp') {
      if (!rows[0].two_factor_secret || !verifyTotpCode(rows[0].two_factor_secret, code)) {
        res.status(400).json({ success: false, error: 'Informe o código válido de 6 dígitos do aplicativo autenticador.' });
        return;
      }
    }

    await exec(`UPDATE users SET two_factor_enabled = ?, two_factor_method = ? WHERE id = ?`, [
      enabled,
      method,
      req.user!.userId,
    ]);
    res.json({ success: true, twoFactorEnabled: enabled, twoFactorMethod: method });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.put('/workspace-settings', requireAuth, requireRole('SUPER_ADMIN', 'TENANT_OWNER'), async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const b = req.body || {};
    const customBrandName = b.customBrandName !== undefined ? String(b.customBrandName || '').trim().slice(0, 80) : undefined;
    const customLogoUrlRaw = b.customLogoUrl !== undefined ? String(b.customLogoUrl || '').trim() : undefined;
    const safeLogo =
      customLogoUrlRaw === undefined
        ? undefined
        : customLogoUrlRaw === ''
        ? null
        : customLogoUrlRaw.startsWith('data:image/') || customLogoUrlRaw.startsWith('https://') || customLogoUrlRaw.startsWith('/')
        ? customLogoUrlRaw.slice(0, 600_000)
        : undefined;

    if (customLogoUrlRaw && safeLogo === undefined) {
      res.status(400).json({ success: false, error: 'Logomarca deve ser DataURL de imagem válida, HTTPS ou caminho relativo.' });
      return;
    }

    const alertPhone =
      b.alertWhatsappPhone !== undefined ? String(b.alertWhatsappPhone || '').replace(/\D/g, '').slice(0, 20) : undefined;
    const alertsEnabled = b.alertsEnabled !== undefined ? Boolean(b.alertsEnabled) : undefined;

    await exec(
      `UPDATE tenants
       SET custom_brand_name = COALESCE(?, custom_brand_name),
           custom_logo_url = ${safeLogo === null ? 'NULL' : safeLogo !== undefined ? '?' : 'custom_logo_url'},
           alert_whatsapp_phone = COALESCE(?, alert_whatsapp_phone),
           alerts_enabled = COALESCE(?, alerts_enabled)
       WHERE id = ?`,
      [
        customBrandName === '' ? null : customBrandName ?? null,
        ...(safeLogo !== null && safeLogo !== undefined ? [safeLogo] : []),
        alertPhone === '' ? null : alertPhone ?? null,
        alertsEnabled ?? null,
        tenantId,
      ]
    );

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
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

export default router;
