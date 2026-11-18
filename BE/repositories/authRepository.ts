import { v4 as uuidv4 } from 'uuid';
import { BaseRepository } from './baseRepository.js';

export class AuthRepository extends BaseRepository {
  public async findUserByIdentifier(identifier: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT * FROM users
       WHERE LOWER(username) = ? OR LOWER(email) = ? OR LOWER(COALESCE(secondary_email, '')) = ?
       LIMIT 1`,
      [identifier, identifier, identifier]
    );
  }

  public async findUserById(userId: string): Promise<any | null> {
    return await this.findOne<any>(`SELECT * FROM users WHERE id = ? LIMIT 1`, [userId]);
  }

  public async findUserProfileById(userId: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT id, username, email, secondary_email, name, phone, role, tenant_id, is_active, token_version, last_login_at, created_at
       FROM users WHERE id = ? LIMIT 1`,
      [userId]
    );
  }

  public async findUserAuthRowById(userId: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT id, username, email, role, tenant_id, is_active, COALESCE(token_version, 1) AS token_version
       FROM users WHERE id = ? LIMIT 1`,
      [userId]
    );
  }

  public async touchLastLogin(userId: string): Promise<void> {
    await this.run(`UPDATE users SET last_login_at = ? WHERE id = ?`, [this.nowUtc(), userId]).catch(() => {});
  }

  public async updateLoginOtp(userId: string, otpHash: string | null): Promise<void> {
    if (otpHash === null) {
      await this.run(`UPDATE users SET login_otp_hash = NULL, login_otp_expires_at = NULL WHERE id = ?`, [userId]);
    } else {
      await this.run(
        `UPDATE users SET login_otp_hash = ?, login_otp_expires_at = ? WHERE id = ?`,
        [otpHash, this.addMinutesUtc(10), userId]
      );
    }
  }

  public async listTeamMembers(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, username, email, name, phone, role, is_active, last_login_at, created_at
       FROM users WHERE tenant_id = ? ORDER BY created_at ASC`,
      [tenantId]
    );
  }

  public async emailExists(email: string): Promise<boolean> {
    const row = await this.findOne<any>(`SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1`, [email]);
    return Boolean(row);
  }

  public async createModerator(params: {
    id: string;
    username: string;
    email: string;
    passwordHash: string;
    name: string;
    phone: string | null;
    tenantId: string;
  }): Promise<void> {
    await this.run(
      `INSERT INTO users (id, username, email, password_hash, name, phone, role, tenant_id, is_active, token_version)
       VALUES (?, ?, ?, ?, ?, ?, 'TENANT_MODERATOR', ?, TRUE, 1)`,
      [params.id, params.username, params.email, params.passwordHash, params.name, params.phone, params.tenantId]
    );
  }

  public async deleteModerator(userId: string, tenantId: string): Promise<void> {
    await this.run(`DELETE FROM users WHERE id = ? AND tenant_id = ? AND role = 'TENANT_MODERATOR'`, [
      userId,
      tenantId,
    ]);
  }

  public async updatePasswordAndBumpVersion(userId: string, nextHash: string): Promise<void> {
    await this.run(
      `UPDATE users SET password_hash = ?, token_version = COALESCE(token_version, 1) + 1 WHERE id = ?`,
      [nextHash, userId]
    );
  }

  public async bumpTokenVersion(userId: string): Promise<void> {
    await this.run(
      `UPDATE users SET token_version = COALESCE(token_version, 1) + 1 WHERE id = ?`,
      [userId]
    );
  }

  public async createPasswordResetToken(userId: string, tokenHash: string): Promise<void> {
    await this.run(
      `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at)
       VALUES (?, ?, ?, ?)`,
      [uuidv4(), userId, tokenHash, this.addMinutesUtc(30)]
    );
  }

  public async findPasswordResetByHash(tokenHash: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT id, user_id, expires_at, used_at FROM password_reset_tokens
       WHERE token_hash = ? ORDER BY created_at DESC LIMIT 1`,
      [tokenHash]
    );
  }

  public async markPasswordResetUsed(resetId: string): Promise<void> {
    await this.run(`UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE id = ?`, [resetId]);
  }

  public async getSecuritySettings(userId: string, tenantId: string | null): Promise<{ user: any; tenant: any }> {
    const user =
      (await this.findOne<any>(
        `SELECT two_factor_enabled, two_factor_method, two_factor_secret, email FROM users WHERE id = ? LIMIT 1`,
        [userId]
      )) || {};
    const tenant = tenantId
      ? (await this.findOne<any>(
          `SELECT custom_brand_name, custom_logo_url, alert_whatsapp_phone, alerts_enabled FROM tenants WHERE id = ? LIMIT 1`,
          [tenantId]
        )) || {}
      : {};
    return { user, tenant };
  }

  public async saveTotpSecret(userId: string, secret: string): Promise<void> {
    await this.run(`UPDATE users SET two_factor_secret = ? WHERE id = ?`, [secret, userId]);
  }

  public async setTwoFactorEnabled(userId: string, enabled: boolean, method: 'email' | 'totp'): Promise<void> {
    await this.run(`UPDATE users SET two_factor_enabled = ?, two_factor_method = ? WHERE id = ?`, [
      enabled,
      method,
      userId,
    ]);
  }

  public async updateWorkspaceBrandingAndAlerts(params: {
    tenantId: string;
    customBrandName?: string | null;
    safeLogo?: string | null;
    alertPhone?: string | null;
    alertsEnabled?: boolean;
  }): Promise<void> {
    await this.run(
      `UPDATE tenants
       SET custom_brand_name = COALESCE(?, custom_brand_name),
           custom_logo_url = ${params.safeLogo === null ? 'NULL' : params.safeLogo !== undefined ? '?' : 'custom_logo_url'},
           alert_whatsapp_phone = COALESCE(?, alert_whatsapp_phone),
           alerts_enabled = COALESCE(?, alerts_enabled)
       WHERE id = ?`,
      [
        params.customBrandName === '' ? null : params.customBrandName ?? null,
        ...(params.safeLogo !== null && params.safeLogo !== undefined ? [params.safeLogo] : []),
        params.alertPhone === '' ? null : params.alertPhone ?? null,
        params.alertsEnabled ?? null,
        params.tenantId,
      ]
    );
  }

  public async saveRefreshToken(params: {
    id: string;
    userId: string;
    familyId: string;
    tokenHash: string;
    jti: string;
    userAgent: string | null;
    ipAddress: string | null;
    expiresAt: Date;
  }): Promise<void> {
    await this.run(
      `INSERT INTO jwt_refresh_tokens (id, user_id, family_id, token_hash, jti, user_agent, ip_address, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.id,
        params.userId,
        params.familyId,
        params.tokenHash,
        params.jti,
        params.userAgent ? params.userAgent.slice(0, 250) : null,
        params.ipAddress ? params.ipAddress.slice(0, 60) : null,
        params.expiresAt,
      ]
    );
  }

  public async findRefreshTokenByHash(tokenHash: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT * FROM jwt_refresh_tokens WHERE token_hash = ? LIMIT 1`,
      [tokenHash]
    );
  }

  public async markRefreshTokenReplaced(id: string, replacedById: string): Promise<void> {
    await this.run(`UPDATE jwt_refresh_tokens SET revoked_at = CURRENT_TIMESTAMP, replaced_by_id = ? WHERE id = ?`, [
      replacedById,
      id,
    ]);
  }

  public async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    await this.run(
      `UPDATE jwt_refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE family_id = ? AND revoked_at IS NULL`,
      [familyId]
    );
  }

  public async revokeAllRefreshTokensForUser(userId: string): Promise<void> {
    await this.run(
      `UPDATE jwt_refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL`,
      [userId]
    );
  }

  public async listActiveSessions(userId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, family_id, user_agent, ip_address, expires_at, created_at
       FROM jwt_refresh_tokens
       WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
       ORDER BY created_at DESC LIMIT 25`,
      [userId, this.nowUtc()]
    );
  }

  public async revokeSessionById(userId: string, sessionId: string): Promise<void> {
    await this.run(`UPDATE jwt_refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?`, [
      sessionId,
      userId,
    ]);
  }

  public async revokeAccessJti(jti: string, userId: string | null, reason: string, expiresAt: Date): Promise<void> {
    await this.run(
      `${this.insertIgnore('jwt_revoked_tokens')} (jti, user_id, reason, expires_at)
       VALUES (?, ?, ?, ?)`,
      [jti, userId, reason.slice(0, 120), expiresAt]
    ).catch(() => {});
  }

  public async isAccessJtiRevoked(jti: string): Promise<boolean> {
    const row = await this.findOne<any>(
      `SELECT jti FROM jwt_revoked_tokens WHERE jti = ? AND expires_at > ? LIMIT 1`,
      [jti, this.nowUtc()]
    ).catch(() => null);
    return Boolean(row);
  }

  public async recordSecurityEvent(params: {
    tenantId?: string | null;
    userId?: string | null;
    eventType: string;
    severity?: 'low' | 'medium' | 'high' | 'critical';
    ipAddress?: string | null;
    userAgent?: string | null;
    details?: Record<string, any>;
  }): Promise<void> {
    await this.run(
      `INSERT INTO security_events (id, tenant_id, user_id, event_type, severity, ip_address, user_agent, details_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        uuidv4(),
        params.tenantId ?? null,
        params.userId ?? null,
        params.eventType.slice(0, 80),
        params.severity || 'medium',
        params.ipAddress ? params.ipAddress.slice(0, 64) : null,
        params.userAgent ? params.userAgent.slice(0, 255) : null,
        params.details ? JSON.stringify(params.details) : null,
      ]
    ).catch(() => {});
  }
}

export const authRepository = new AuthRepository();
