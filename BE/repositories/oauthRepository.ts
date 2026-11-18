import { BaseRepository } from './baseRepository.js';

export class OAuthRepository extends BaseRepository {
  public async createState(params: {
    state: string;
    provider: string;
    codeVerifier: string;
    nonce: string;
    linkUserId?: string | null;
    redirectAfter?: string | null;
    expiresAt: Date;
  }): Promise<void> {
    await this.run(
      `INSERT INTO oauth_states (state, provider, code_verifier, nonce, link_user_id, redirect_after, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        params.state,
        params.provider,
        params.codeVerifier,
        params.nonce,
        params.linkUserId ?? null,
        params.redirectAfter ?? null,
        params.expiresAt,
      ]
    );
  }

  public async consumeState(state: string, provider: string): Promise<any | null> {
    const row = await this.findOne<any>(
      `SELECT * FROM oauth_states WHERE state = ? AND provider = ? LIMIT 1`,
      [state, provider]
    );
    if (!row) return null;
    await this.run(`DELETE FROM oauth_states WHERE state = ?`, [state]);
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      return null;
    }
    return row;
  }

  public async findOAuthAccount(provider: string, providerUserId: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT * FROM oauth_accounts WHERE provider = ? AND provider_user_id = ? LIMIT 1`,
      [provider, providerUserId]
    );
  }

  public async listOAuthAccountsForUser(userId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, provider, provider_email, created_at, updated_at
       FROM oauth_accounts WHERE user_id = ? ORDER BY created_at DESC`,
      [userId]
    );
  }

  public async upsertOAuthAccount(params: {
    id: string;
    userId: string;
    provider: string;
    providerUserId: string;
    providerEmail: string | null;
    profileJson: string;
  }): Promise<void> {
    await this.run(
      `INSERT INTO oauth_accounts (id, user_id, provider, provider_user_id, provider_email, profile_json)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         user_id = VALUES(user_id),
         provider_email = VALUES(provider_email),
         profile_json = VALUES(profile_json),
         updated_at = CURRENT_TIMESTAMP`,
      [params.id, params.userId, params.provider, params.providerUserId, params.providerEmail, params.profileJson]
    );
  }

  public async unlinkOAuthAccount(userId: string, provider: string): Promise<void> {
    await this.run(`DELETE FROM oauth_accounts WHERE user_id = ? AND provider = ?`, [userId, provider]);
  }

  public async createOAuthClient(params: {
    id: string;
    tenantId: string;
    clientId: string;
    clientSecretHash: string;
    name: string;
    redirectUris: string[];
    scopes: string;
    grantTypes: string;
  }): Promise<void> {
    await this.run(
      `INSERT INTO oauth_clients (id, tenant_id, client_id, client_secret_hash, name, redirect_uris_json, scopes, grant_types, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE)`,
      [
        params.id,
        params.tenantId,
        params.clientId,
        params.clientSecretHash,
        params.name,
        JSON.stringify(params.redirectUris),
        params.scopes,
        params.grantTypes,
      ]
    );
  }

  public async findOAuthClientByClientId(clientId: string): Promise<any | null> {
    return await this.findOne<any>(`SELECT * FROM oauth_clients WHERE client_id = ? LIMIT 1`, [clientId]);
  }

  public async listOAuthClients(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, client_id, name, redirect_uris_json, scopes, grant_types, is_active, created_at
       FROM oauth_clients WHERE tenant_id = ? ORDER BY created_at DESC`,
      [tenantId]
    );
  }

  public async deleteOAuthClient(tenantId: string, id: string): Promise<void> {
    await this.run(`DELETE FROM oauth_clients WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
  }

  public async saveAuthorizationCode(params: {
    codeHash: string;
    clientId: string;
    userId: string;
    redirectUri: string;
    scope: string;
    codeChallenge: string | null;
    codeChallengeMethod: string | null;
    nonce: string | null;
    expiresAt: Date;
  }): Promise<void> {
    await this.run(
      `INSERT INTO oauth_authorization_codes
       (code_hash, client_id, user_id, redirect_uri, scope, code_challenge, code_challenge_method, nonce, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.codeHash,
        params.clientId,
        params.userId,
        params.redirectUri,
        params.scope,
        params.codeChallenge,
        params.codeChallengeMethod,
        params.nonce,
        params.expiresAt,
      ]
    );
  }

  public async findAuthorizationCode(codeHash: string): Promise<any | null> {
    return await this.findOne<any>(`SELECT * FROM oauth_authorization_codes WHERE code_hash = ? LIMIT 1`, [
      codeHash,
    ]);
  }

  public async markAuthorizationCodeUsed(codeHash: string): Promise<void> {
    await this.run(`UPDATE oauth_authorization_codes SET used_at = CURRENT_TIMESTAMP WHERE code_hash = ?`, [
      codeHash,
    ]);
  }
}

export const oauthRepository = new OAuthRepository();
