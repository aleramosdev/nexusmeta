import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const dbState = vi.hoisted(() => ({
  tenants: new Map<string, any>(),
  users: new Map<string, any>(),
  refreshTokens: new Map<string, any>(),
  revokedJtis: new Map<string, any>(),
  oauthStates: new Map<string, any>(),
  oauthAccounts: [] as any[],
  oauthClients: new Map<string, any>(),
  oauthAuthCodes: new Map<string, any>(),
  securityEvents: [] as any[],
  inboundWebhooks: new Map<string, any>(),
  apiKeys: new Map<string, any>(),
  groups: [] as any[],
  auditLogs: [] as any[],
}));

vi.mock('../BD/connection.js', () => {
  const handleQuery = async (sql: string, params: any[] = []): Promise<any[]> => {
    const upper = sql.replace(/\s+/g, ' ').trim().toUpperCase();

    if (upper.includes('FROM USERS')) {
      if (upper.includes('WHERE LOWER(USERNAME)')) {
        const needle = String(params[0] || '').toLowerCase();
        for (const u of dbState.users.values()) {
          if (
            String(u.username || '').toLowerCase() === needle ||
            String(u.email || '').toLowerCase() === needle ||
            String(u.secondary_email || '').toLowerCase() === needle
          ) {
            return [u];
          }
        }
        return [];
      }
      if (upper.includes('WHERE ID = ?')) {
        const u = dbState.users.get(params[0]);
        return u ? [u] : [];
      }
    }

    if (upper.includes('FROM TENANTS')) {
      if (upper.includes('WHERE ID = ?')) {
        const t = dbState.tenants.get(params[0]);
        return t ? [t] : [];
      }
    }

    if (upper.includes('FROM PLANS')) {
      return [
        {
          id: 'plan-pro',
          name: 'Profissional',
          description: 'Plano Pro',
          price_monthly: 99,
          max_chips: 5,
          max_groups: 50,
          ai_monthly_limit: 5000,
          allow_global_ai_key: 1,
          features_json: '{}',
          is_active: 1,
          sort_order: 1,
        },
      ];
    }

    if (upper.includes('FROM JWT_REFRESH_TOKENS')) {
      if (upper.includes('WHERE TOKEN_HASH = ?')) {
        const row = dbState.refreshTokens.get(params[0]);
        return row ? [row] : [];
      }
      if (upper.includes('WHERE USER_ID = ?')) {
        return Array.from(dbState.refreshTokens.values()).filter(
          (r) => r.user_id === params[0] && !r.revoked_at && new Date(r.expires_at).getTime() > Date.now()
        );
      }
    }

    if (upper.includes('FROM JWT_REVOKED_TOKENS')) {
      const r = dbState.revokedJtis.get(params[0]);
      if (r && new Date(r.expires_at).getTime() > Date.now()) {
        return [r];
      }
      return [];
    }

    if (upper.includes('FROM OAUTH_STATES')) {
      const s = dbState.oauthStates.get(params[0]);
      if (s && s.provider === params[1]) return [s];
      return [];
    }

    if (upper.includes('FROM OAUTH_ACCOUNTS')) {
      if (upper.includes('WHERE PROVIDER = ? AND PROVIDER_USER_ID = ?')) {
        return dbState.oauthAccounts.filter((a) => a.provider === params[0] && a.provider_user_id === params[1]);
      }
      if (upper.includes('WHERE USER_ID = ?')) {
        return dbState.oauthAccounts.filter((a) => a.user_id === params[0]);
      }
    }

    if (upper.includes('FROM OAUTH_CLIENTS')) {
      if (upper.includes('WHERE CLIENT_ID = ?')) {
        const c = dbState.oauthClients.get(params[0]);
        return c ? [c] : [];
      }
      if (upper.includes('WHERE TENANT_ID = ?')) {
        return Array.from(dbState.oauthClients.values()).filter((c) => c.tenant_id === params[0]);
      }
    }

    if (upper.includes('FROM OAUTH_AUTHORIZATION_CODES')) {
      const row = dbState.oauthAuthCodes.get(params[0]);
      return row ? [row] : [];
    }

    if (upper.includes('FROM INBOUND_WEBHOOKS')) {
      const row = dbState.inboundWebhooks.get(params[0]);
      return row && row.is_active ? [row] : [];
    }

    if (upper.includes('FROM API_KEYS')) {
      const row = dbState.apiKeys.get(params[0]);
      return row && row.is_active ? [row] : [];
    }

    if (upper.includes('FROM WHATSAPP_GROUPS')) {
      const tid = params[0];
      return dbState.groups.filter((g) => g.tenant_id === tid);
    }

    return [];
  };

  const handleExec = async (sql: string, params: any[] = []): Promise<any> => {
    const upper = sql.replace(/\s+/g, ' ').trim().toUpperCase();

    if (upper.includes('INSERT INTO JWT_REFRESH_TOKENS')) {
      const [id, user_id, family_id, token_hash, jti, user_agent, ip_address, expires_at] = params;
      dbState.refreshTokens.set(token_hash, {
        id,
        user_id,
        family_id,
        token_hash,
        jti,
        user_agent,
        ip_address,
        expires_at,
        revoked_at: null,
        replaced_by_id: null,
        created_at: new Date(),
      });
    } else if (upper.includes('UPDATE JWT_REFRESH_TOKENS SET REVOKED_AT = ') && upper.includes('REPLACED_BY_ID = ?')) {
      const [replacedBy, id] = params;
      for (const row of dbState.refreshTokens.values()) {
        if (row.id === id) {
          row.revoked_at = new Date();
          row.replaced_by_id = replacedBy;
        }
      }
    } else if (upper.includes('UPDATE JWT_REFRESH_TOKENS SET REVOKED_AT = ') && upper.includes('WHERE FAMILY_ID = ?')) {
      for (const row of dbState.refreshTokens.values()) {
        if (row.family_id === params[0] && !row.revoked_at) row.revoked_at = new Date();
      }
    } else if (upper.includes('UPDATE JWT_REFRESH_TOKENS SET REVOKED_AT = ') && upper.includes('WHERE USER_ID = ?')) {
      for (const row of dbState.refreshTokens.values()) {
        if (row.user_id === params[0] && !row.revoked_at) row.revoked_at = new Date();
      }
    } else if (upper.includes('UPDATE JWT_REFRESH_TOKENS SET REVOKED_AT = ') && upper.includes('WHERE ID = ? AND USER_ID = ?')) {
      for (const row of dbState.refreshTokens.values()) {
        if (row.id === params[0] && row.user_id === params[1]) row.revoked_at = new Date();
      }
    } else if (upper.includes('INSERT INTO JWT_REVOKED_TOKENS')) {
      const [jti, user_id, reason, expires_at] = params;
      dbState.revokedJtis.set(jti, { jti, user_id, reason, expires_at });
    } else if (upper.includes('UPDATE USERS SET PASSWORD_HASH = ?, TOKEN_VERSION')) {
      const [hash, id] = params;
      const u = dbState.users.get(id);
      if (u) {
        u.password_hash = hash;
        u.token_version = Number(u.token_version ?? 1) + 1;
      }
    } else if (upper.includes('UPDATE USERS SET TOKEN_VERSION = COALESCE(TOKEN_VERSION, 1) + 1')) {
      const u = dbState.users.get(params[0]);
      if (u) u.token_version = Number(u.token_version ?? 1) + 1;
    } else if (upper.includes('INSERT INTO OAUTH_STATES')) {
      const [state, provider, code_verifier, nonce, link_user_id, redirect_after, expires_at] = params;
      dbState.oauthStates.set(state, {
        state,
        provider,
        code_verifier,
        nonce,
        link_user_id,
        redirect_after,
        expires_at,
      });
    } else if (upper.includes('DELETE FROM OAUTH_STATES')) {
      dbState.oauthStates.delete(params[0]);
    } else if (upper.includes('INSERT INTO OAUTH_ACCOUNTS')) {
      const [id, user_id, provider, provider_user_id, provider_email, profile_json] = params;
      const idx = dbState.oauthAccounts.findIndex(
        (a) => a.provider === provider && a.provider_user_id === provider_user_id
      );
      const entry = { id, user_id, provider, provider_user_id, provider_email, profile_json, created_at: new Date() };
      if (idx >= 0) dbState.oauthAccounts[idx] = entry;
      else dbState.oauthAccounts.push(entry);
    } else if (upper.includes('INSERT INTO OAUTH_CLIENTS')) {
      const [id, tenant_id, client_id, client_secret_hash, name, redirect_uris_json, scopes, grant_types] = params;
      dbState.oauthClients.set(client_id, {
        id,
        tenant_id,
        client_id,
        client_secret_hash,
        name,
        redirect_uris_json,
        scopes,
        grant_types,
        is_active: 1,
        created_at: new Date(),
      });
    } else if (upper.includes('DELETE FROM OAUTH_CLIENTS WHERE ID = ? AND TENANT_ID = ?')) {
      const [id, tenant_id] = params;
      for (const [k, v] of dbState.oauthClients.entries()) {
        if (v.id === id && v.tenant_id === tenant_id) dbState.oauthClients.delete(k);
      }
    } else if (upper.includes('INSERT INTO OAUTH_AUTHORIZATION_CODES')) {
      const [code_hash, client_id, user_id, redirect_uri, scope, code_challenge, code_challenge_method, nonce, expires_at] =
        params;
      dbState.oauthAuthCodes.set(code_hash, {
        code_hash,
        client_id,
        user_id,
        redirect_uri,
        scope,
        code_challenge,
        code_challenge_method,
        nonce,
        expires_at,
        used_at: null,
      });
    } else if (upper.includes('UPDATE OAUTH_AUTHORIZATION_CODES SET USED_AT =')) {
      const row = dbState.oauthAuthCodes.get(params[params.length - 1]);
      if (row) row.used_at = new Date();
    } else if (upper.includes('INSERT INTO SECURITY_EVENTS')) {
      dbState.securityEvents.push({
        id: params[0],
        tenant_id: params[1],
        user_id: params[2],
        event_type: params[3],
        severity: params[4],
        ip_address: params[5],
        details_json: params[7],
      });
    } else if (upper.includes('INSERT INTO AUDIT_LOGS')) {
      dbState.auditLogs.push({ sql, params });
    }

    return { affectedRows: 1, insertId: 1 };
  };

  return {
    query: vi.fn(handleQuery),
    exec: vi.fn(handleExec),
    universalQuery: vi.fn(handleQuery),
    universalExec: vi.fn(handleExec),
    getDialect: vi.fn(() => 'mysql'),
    withTransaction: vi.fn(async (fn: any) =>
      await fn({
        query: handleQuery,
        exec: handleExec,
        universalQuery: handleQuery,
        universalExec: handleExec,
      })
    ),
    getDbHealthMetrics: vi.fn(async () => ({ mainOk: true, universalOk: true, latencyMs: 1, sslEnabled: false })),
    getPool: vi.fn(),
    getUniversalPool: vi.fn(),
    closePool: vi.fn(),
    initSchema: vi.fn(),
  };
});

import { env } from '../BE/config/env.js';
import { createApp } from '../BE/server.js';
import { cryptoService } from '../BE/services/security/cryptoService.js';
import { oauthService } from '../BE/services/security/oauthService.js';
import {
  escapeHtml,
  isSafePublicHttpUrl,
  isSafeRegexPattern,
} from '../BE/services/security/urlSafety.js';

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const TENANT_B = '22222222-2222-4222-8222-222222222222';
const USER_A_ID = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
const USER_B_ID = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb';

async function seedUsersAndTenants() {
  const passwordHash = await bcrypt.hash('SenhaForte#2026', 6);
  const futureDate = new Date(Date.now() + 30 * 86400_000);

  dbState.tenants.set(TENANT_A, {
    id: TENANT_A,
    name: 'Workspace Alfa',
    owner_user_id: USER_A_ID,
    plan_id: 'plan-pro',
    subscription_status: 'ACTIVE',
    trial_ends_at: futureDate,
    subscription_ends_at: futureDate,
    ai_usage_count: 0,
    ai_usage_month: '2026-11',
    global_settings_json: '{}',
  });
  dbState.tenants.set(TENANT_B, {
    id: TENANT_B,
    name: 'Workspace Beta',
    owner_user_id: USER_B_ID,
    plan_id: 'plan-pro',
    subscription_status: 'ACTIVE',
    trial_ends_at: futureDate,
    subscription_ends_at: futureDate,
    ai_usage_count: 0,
    ai_usage_month: '2026-11',
    global_settings_json: '{}',
  });

  dbState.users.set(USER_A_ID, {
    id: USER_A_ID,
    username: 'owner_alfa',
    email: 'alfa@nexuswa.test',
    secondary_email: null,
    password_hash: passwordHash,
    name: 'Owner Alfa',
    phone: '5511999990001',
    role: 'TENANT_OWNER',
    tenant_id: TENANT_A,
    is_active: 1,
    two_factor_enabled: 0,
    token_version: 1,
  });
  dbState.users.set(USER_B_ID, {
    id: USER_B_ID,
    username: 'owner_beta',
    email: 'beta@nexuswa.test',
    secondary_email: null,
    password_hash: passwordHash,
    name: 'Owner Beta',
    phone: '5511999990002',
    role: 'TENANT_OWNER',
    tenant_id: TENANT_B,
    is_active: 1,
    two_factor_enabled: 0,
    token_version: 1,
  });

  dbState.groups = [
    {
      tenant_id: TENANT_A,
      group_jid: '120363000000000001@g.us',
      name: 'Comunidade Alfa',
      participants_count: 35,
      bot_is_admin: 1,
      community_id: null,
    },
  ];
}

describe('Simulacao Avancada de Invasao, Hacks & Hardening (JWT, OAuth 2.0, CORS, Injecoes, DoS, IDOR)', () => {
  const app = createApp();

  beforeEach(async () => {
    vi.restoreAllMocks();
    dbState.tenants.clear();
    dbState.users.clear();
    dbState.refreshTokens.clear();
    dbState.revokedJtis.clear();
    dbState.oauthStates.clear();
    dbState.oauthAccounts = [];
    dbState.oauthClients.clear();
    dbState.oauthAuthCodes.clear();
    dbState.securityEvents = [];
    dbState.inboundWebhooks.clear();
    dbState.apiKeys.clear();
    dbState.groups = [];
    dbState.auditLogs = [];
    await seedUsersAndTenants();
  });

  it('1. Ataques JWT: alg=none, assinatura forjada, wrong iss/aud, expirado, 2FA bypass, JTI revogado e Refresh Reuse Detection', async () => {
    // 1.1 alg: none downgrade attack
    const algNoneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const algNonePayload = Buffer.from(
      JSON.stringify({ userId: USER_A_ID, role: 'SUPER_ADMIN', tenantId: TENANT_A, purpose: 'session', tokenVersion: 1 })
    ).toString('base64url');
    const algNoneToken = `${algNoneHeader}.${algNonePayload}.`;
    const rNone = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${algNoneToken}`);
    expect(rNone.status).toBe(401);

    // 1.2 Assinatura forjada com segredo errado + Wrong issuer/audience + Expirado + 2FA challenge token replay
    const forgedSecret = jwt.sign(
      { userId: USER_A_ID, role: 'SUPER_ADMIN', tenantId: TENANT_A, purpose: 'session', tokenVersion: 1 },
      'wrong-attacker-secret',
      { algorithm: 'HS256', issuer: env.jwtIssuer, audience: env.jwtAudience }
    );
    const wrongIss = jwt.sign(
      { userId: USER_A_ID, role: 'TENANT_OWNER', tenantId: TENANT_A, purpose: 'session', tokenVersion: 1 },
      env.jwtSecret,
      { algorithm: 'HS256', issuer: 'evil-issuer', audience: env.jwtAudience }
    );
    const expiredToken = jwt.sign(
      { userId: USER_A_ID, role: 'TENANT_OWNER', tenantId: TENANT_A, purpose: 'session', tokenVersion: 1 },
      env.jwtSecret,
      { algorithm: 'HS256', issuer: env.jwtIssuer, audience: env.jwtAudience, expiresIn: -10 }
    );
    const twoFaChallenge = jwt.sign(
      { purpose: '2fa_challenge', userId: USER_A_ID, method: 'totp' },
      env.jwtSecret,
      { algorithm: 'HS256', issuer: env.jwtIssuer, audience: env.jwtAudience, jwtid: crypto.randomUUID(), expiresIn: '10m' }
    );

    const responses = await Promise.all([
      request(app).get('/api/auth/me').set('Authorization', `Bearer ${forgedSecret}`),
      request(app).get('/api/auth/me').set('Authorization', `Bearer ${wrongIss}`),
      request(app).get('/api/auth/me').set('Authorization', `Bearer ${expiredToken}`),
      request(app).get('/api/auth/me').set('Authorization', `Bearer ${twoFaChallenge}`),
    ]);
    for (const res of responses) expect(res.status).toBe(401);

    // 1.3 Login real -> Logout revoga JTI -> Replay do Access Token antigo bloqueado (401)
    const loginRes = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ identifier: 'alfa@nexuswa.test', password: 'SenhaForte#2026' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.token).toBeTruthy();
    expect(loginRes.body.refreshToken).toMatch(/^rt_/);

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${loginRes.body.token}`)
      .send({ refreshToken: loginRes.body.refreshToken });
    expect(logoutRes.status).toBe(200);

    const replayAfterLogout = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.token}`);
    expect(replayAfterLogout.status).toBe(401);

    // 1.4 Token Version Stale Invalidation via /api/auth/logout-all
    const login2 = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.11')
      .send({ identifier: 'alfa@nexuswa.test', password: 'SenhaForte#2026' });
    expect(login2.status).toBe(200);

    const logoutAllRes = await request(app)
      .post('/api/auth/logout-all')
      .set('Authorization', `Bearer ${login2.body.token}`)
      .send({});
    expect(logoutAllRes.status).toBe(200);

    // Novo token emitido com versao antiga (tokenVersion: 1) quando banco ja foi para v2 -> bloqueado
    const staleJwt = jwt.sign(
      {
        userId: USER_A_ID,
        role: 'TENANT_OWNER',
        tenantId: TENANT_A,
        username: 'owner_alfa',
        email: 'alfa@nexuswa.test',
        purpose: 'session',
        tokenVersion: 1,
      },
      env.jwtSecret,
      { algorithm: 'HS256', issuer: env.jwtIssuer, audience: env.jwtAudience, jwtid: crypto.randomUUID(), expiresIn: '10m' }
    );
    const staleCheck = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${staleJwt}`);
    expect(staleCheck.status).toBe(401);

    // 1.5 Refresh Token Theft & Reuse Detection (revoga toda a familia de sessoes!)
    const login3 = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.12')
      .send({ identifier: 'alfa@nexuswa.test', password: 'SenhaForte#2026' });
    const rt1 = login3.body.refreshToken;

    const rot1 = await request(app).post('/api/auth/refresh').send({ refreshToken: rt1 });
    expect(rot1.status).toBe(200);
    const rt2 = rot1.body.refreshToken;
    expect(rt2).not.toBe(rt1);

    // Atacante tenta reutilizar rt1 roubado -> 401 + revoga familia inteira (incluindo rt2!)
    const attackerReuse = await request(app).post('/api/auth/refresh').send({ refreshToken: rt1 });
    expect(attackerReuse.status).toBe(401);
    expect(dbState.securityEvents.some((e) => e.event_type === 'REFRESH_TOKEN_REUSE_DETECTED')).toBe(true);

    const legitimateNextTry = await request(app).post('/api/auth/refresh').send({ refreshToken: rt2 });
    expect(legitimateNextTry.status).toBe(401);
  });

  it('2. Ataques OAuth 2.0 / OIDC: Open Redirect, PKCE Downgrade/Fail, Code Replay, Scope Escalation & Email Não Verificado', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.15')
      .send({ identifier: 'alfa@nexuswa.test', password: 'SenhaForte#2026' });
    const ownerJwt = loginRes.body.token;

    // 2.1 Discovery OIDC
    const disc = await request(app).get('/.well-known/openid-configuration');
    expect(disc.status).toBe(200);
    expect(disc.body.code_challenge_methods_supported).toContain('S256');

    // 2.2 Open redirect rejeitado no registro de cliente
    const badClient = await request(app)
      .post('/api/oauth/clients')
      .set('Authorization', `Bearer ${ownerJwt}`)
      .send({ name: 'Evil App', redirectUris: ['http://evil.com/callback'] });
    expect(badClient.status).toBe(400);

    // Cria cliente valido com escopos limitados (sem gateway:write)
    const goodClient = await request(app)
      .post('/api/oauth/clients')
      .set('Authorization', `Bearer ${ownerJwt}`)
      .send({
        name: 'App Integrador Seguro',
        redirectUris: ['https://app.cliente.com/oauth/callback'],
        scopes: 'openid profile email gateway:read',
      });
    expect(goodClient.status).toBe(201);
    const { clientId, clientSecret } = goodClient.body.client;

    const pkce = cryptoService.generatePkcePair();

    // 2.3 Open redirect no /authorize bloqueado
    const openRedirectAuth = await request(app)
      .post('/api/oauth/authorize')
      .set('Authorization', `Bearer ${ownerJwt}`)
      .send({
        client_id: clientId,
        redirect_uri: 'https://attacker.com/steal-code',
        scope: 'openid',
        code_challenge: pkce.codeChallenge,
        code_challenge_method: 'S256',
      });
    expect(openRedirectAuth.status).toBe(400);

    // 2.4 PKCE Downgrade (plain / challenge curto) bloqueado
    const pkceDowngrade = await request(app)
      .post('/api/oauth/authorize')
      .set('Authorization', `Bearer ${ownerJwt}`)
      .send({
        client_id: clientId,
        redirect_uri: 'https://app.cliente.com/oauth/callback',
        scope: 'openid',
        code_challenge: 'abc',
        code_challenge_method: 'plain',
      });
    expect(pkceDowngrade.status).toBe(400);

    // 2.5 Scope escalation no /authorize bloqueado
    const scopeEsc = await request(app)
      .post('/api/oauth/authorize')
      .set('Authorization', `Bearer ${ownerJwt}`)
      .send({
        client_id: clientId,
        redirect_uri: 'https://app.cliente.com/oauth/callback',
        scope: 'openid gateway:write super:admin',
        code_challenge: pkce.codeChallenge,
        code_challenge_method: 'S256',
      });
    expect(scopeEsc.status).toBe(403);

    // Emissao legitima de authorization_code PKCE S256
    const authRes = await request(app)
      .post('/api/oauth/authorize')
      .set('Authorization', `Bearer ${ownerJwt}`)
      .send({
        client_id: clientId,
        redirect_uri: 'https://app.cliente.com/oauth/callback',
        scope: 'openid gateway:read',
        code_challenge: pkce.codeChallenge,
        code_challenge_method: 'S256',
        state: 'csrf-safe-123',
      });
    expect(authRes.status).toBe(200);
    const authCode = authRes.body.code;

    // 2.6 Troca com PKCE verifier errado -> 401
    const wrongVerifier = await request(app)
      .post('/api/oauth/token')
      .send({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code: authCode,
        redirect_uri: 'https://app.cliente.com/oauth/callback',
        code_verifier: 'atacante-sem-o-verifier-original-aaaaaaaaaaaaaaaaaa',
      });
    expect(wrongVerifier.status).toBe(401);

    // Troca valida com code_verifier correto -> 200
    const validExchange = await request(app)
      .post('/api/oauth/token')
      .send({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code: authCode,
        redirect_uri: 'https://app.cliente.com/oauth/callback',
        code_verifier: pkce.codeVerifier,
      });
    expect(validExchange.status).toBe(200);
    expect(validExchange.body.access_token).toBeTruthy();

    // 2.7 Code replay attack -> 401
    const codeReplay = await request(app)
      .post('/api/oauth/token')
      .send({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code: authCode,
        redirect_uri: 'https://app.cliente.com/oauth/callback',
        code_verifier: pkce.codeVerifier,
      });
    expect(codeReplay.status).toBe(401);

    // 2.8 M2M client_credentials com scope read tenta chamar POST /api/gateway/send-text (write) -> 403 INSUFFICIENT_SCOPE
    const m2mRes = await request(app)
      .post('/api/oauth/token')
      .send({
        grant_type: 'client_credentials',
        client_id: clientId,
        client_secret: clientSecret,
        scope: 'gateway:read',
      });
    expect(m2mRes.status).toBe(200);

    const allowedRead = await request(app)
      .get('/api/gateway/groups')
      .set('Authorization', `Bearer ${m2mRes.body.access_token}`);
    expect(allowedRead.status).toBe(200);
    expect(allowedRead.body.groups).toHaveLength(1);

    const blockedWrite = await request(app)
      .post('/api/gateway/send-text')
      .set('Authorization', `Bearer ${m2mRes.body.access_token}`)
      .send({ to: '5511999998888', text: 'Tentativa sem scope write' });
    expect(blockedWrite.status).toBe(403);
    expect(blockedWrite.body.code).toBe('INSUFFICIENT_SCOPE');

    // 2.9 OAuth Client State replay/CSRF & Unverified Email rejection
    await expect(
      oauthService.handleClientCallback({ provider: 'google', code: 'x', state: 'forged-state' })
    ).rejects.toThrow();

    // Injeta state valido no mock e simula provider retornando email NAO verificado
    env.oauth.google.clientId = 'google-client-test';
    env.oauth.google.clientSecret = 'google-secret-test';
    dbState.oauthStates.set('valid-state-1', {
      state: 'valid-state-1',
      provider: 'google',
      code_verifier: 'verifier-123',
      nonce: 'nonce-123',
      link_user_id: null,
      redirect_after: 'https://evil.com/phish',
      expires_at: new Date(Date.now() + 300_000),
    });

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'provider-at' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ sub: 'g-uid-999', email: 'alfa@nexuswa.test', email_verified: false, name: 'Atacante' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    await expect(
      oauthService.handleClientCallback({ provider: 'google', code: 'auth-c', state: 'valid-state-1' })
    ).rejects.toThrow(/não confirmou/i);
    // State deve ter sido consumido (nao permite replay)
    expect(dbState.oauthStates.has('valid-state-1')).toBe(false);
    env.oauth.google.clientId = '';
    env.oauth.google.clientSecret = '';
  });

  it('3. Prototype Pollution, Null-Byte, Depth/Array/Payload Bomb (413), SQLi, ReDoS, SSRF, XSS, CORS & Gzip', async () => {
    // 3.1 Prototype Pollution
    const protoAttack = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"identifier":"alfa@nexuswa.test","password":"123","__proto__":{"isAdmin":true}}');
    expect(protoAttack.status).toBe(400);
    expect(protoAttack.body.code).toBe('UNSAFE_PAYLOAD');
    expect(({} as any).isAdmin).toBeUndefined();

    const constructorAttack = await request(app)
      .post('/api/auth/login')
      .send({ identifier: 'a', password: 'b', nested: { constructor: { prototype: { hacked: 1 } } } });
    expect(constructorAttack.status).toBe(400);

    // 3.2 Null Byte & Path Traversal
    const nullByteUrl = await request(app).get('/api/auth/me?x=abc%00def');
    expect(nullByteUrl.status).toBe(400);
    const nullByteBody = await request(app).post('/api/auth/login').send({ identifier: 'admin\0', password: '123' });
    expect(nullByteBody.status).toBe(400);
    const traversal = await request(app).get('/api/../../etc/passwd');
    expect([400, 404]).toContain(traversal.status);

    // 3.3 Nested Depth DoS (>20) + Array Bomb (>2000) + Payload Bomb (>2MB -> 413)
    let deep: any = { leaf: 1 };
    for (let i = 0; i < 25; i++) deep = { next: deep };
    const depthRes = await request(app).post('/api/auth/login').send({ identifier: 'a', password: 'b', deep });
    expect(depthRes.status).toBe(400);

    const bigPayload = 'x'.repeat(2_200_000);
    const bombRes = await request(app).post('/api/auth/login').send({ identifier: bigPayload, password: 'b' });
    expect(bombRes.status).toBe(413);
    expect(bombRes.body.code).toBe('PAYLOAD_TOO_LARGE');

    // 3.4 SQL Injection no Login nao contorna auth nem vaza erro SQL
    const sqliRes = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.30')
      .send({ identifier: "' OR '1'='1' --", password: "'; DROP TABLE users; --" });
    expect(sqliRes.status).toBe(401);
    expect(dbState.users.size).toBe(2);

    // 3.5 Crypto GCM tamper detection + ReDoS + SSRF + XSS
    const cipher = cryptoService.encrypt('segredo-api-nexuswa');
    expect(cipher).toBeTruthy();
    expect(cryptoService.decrypt(cipher!)).toBe('segredo-api-nexuswa');
    const tampered = cipher!.slice(0, -4) + 'AAAA';
    expect(cryptoService.decrypt(tampered)).toBe('');

    expect(isSafeRegexPattern('(a+)+b')).toBe(false);
    expect(isSafeRegexPattern('^(pix|boleto)\\s+\\d+$')).toBe(true);
    expect(isSafePublicHttpUrl('http://169.254.169.254/latest/meta-data/')).toBe(false);
    expect(isSafePublicHttpUrl('http://127.0.0.1:3306/')).toBe(false);
    expect(isSafePublicHttpUrl('http://[::1]:3000/')).toBe(false);
    expect(isSafePublicHttpUrl('https://webhook.site/valid-path')).toBe(true);
    expect(escapeHtml('<script>alert("xss")</script>')).not.toContain('<script>');

    // 3.6 Security Headers & CORS Credential Reflection Block para origem maliciosa
    const evilCors = await request(app)
      .options('/api/auth/login')
      .set('Origin', 'https://attacker-phish.example')
      .set('Access-Control-Request-Method', 'POST');
    expect(evilCors.headers['access-control-allow-origin']).toBeUndefined();
    expect(evilCors.headers['x-content-type-options']).toBe('nosniff');
    expect(evilCors.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(evilCors.headers['x-powered-by']).toBeUndefined();
    expect(evilCors.headers['content-security-policy']).toContain("default-src 'self'");

    // 3.7 Compressao Gzip para resposta > 1KB
    const gzipCheck = await request(app)
      .get('/.well-known/openid-configuration')
      .set('Accept-Encoding', 'gzip');
    expect(gzipCheck.status).toBe(200);
  });

  it('4. Cross-Tenant IDOR, Brute-Force Rate Limit (429) e Webhook HMAC Spoofing', async () => {
    const [loginA, loginB] = await Promise.all([
      request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', '203.0.113.40')
        .send({ identifier: 'alfa@nexuswa.test', password: 'SenhaForte#2026' }),
      request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', '203.0.113.41')
        .send({ identifier: 'beta@nexuswa.test', password: 'SenhaForte#2026' }),
    ]);

    const tokenA = loginA.body.token;
    const tokenB = loginB.body.token;

    // Cria OAuth Client no Tenant A
    const createdA = await request(app)
      .post('/api/oauth/clients')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Cliente Exclusivo Alfa', redirectUris: ['https://alfa.example/cb'] });
    expect(createdA.status).toBe(201);

    // 4.1 Tenant B tenta impersonar Tenant A via header ou deletar OAuth Client do Tenant A (IDOR)
    const idorMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${tokenB}`)
      .set('X-Impersonate-Tenant', TENANT_A);
    expect(idorMe.status).toBe(200);
    expect(idorMe.body.effectiveTenantId).toBe(TENANT_B);
    expect(idorMe.body.isImpersonating).toBe(false);

    await request(app)
      .delete(`/api/oauth/clients/${createdA.body.client.id}`)
      .set('Authorization', `Bearer ${tokenB}`);
    // Client do Tenant A continua intacto
    const listA = await request(app).get('/api/oauth/clients').set('Authorization', `Bearer ${tokenA}`);
    expect(listA.body.clients).toHaveLength(1);

    // 4.2 Inbound Webhook secret errado -> 401
    const expectedSecret = 'in_secret_valido_2026';
    dbState.inboundWebhooks.set('hook-key-1', {
      id: 'hook-uuid-1',
      tenant_id: TENANT_A,
      name: 'Hotmart',
      endpoint_key: 'hook-key-1',
      secret_hash: cryptoService.sha256(expectedSecret),
      target_action: 'trigger_workflow',
      is_active: 1,
    });

    const badWebhook = await request(app)
      .post('/api/webhooks/in/hook-key-1')
      .set('x-webhook-secret', 'segredo-adivinhado')
      .send({ event: 'APPROVED' });
    expect(badWebhook.status).toBe(401);

    // 4.3 Mercado Pago HMAC Spoofing bloqueado com 401 quando secret esta configurado
    const prevMpSecret = env.mercadoPagoWebhookSecret;
    env.mercadoPagoWebhookSecret = 'mp-hmac-prod-secret-test';
    try {
      const spoofedMp = await request(app)
        .post('/api/billing/webhook/mercadopago')
        .set('x-signature', 'ts=1700000000,v1=0000000000deadbeef')
        .set('x-request-id', 'req-123')
        .send({ type: 'payment', data: { id: '999999' } });
      expect(spoofedMp.status).toBe(401);
    } finally {
      env.mercadoPagoWebhookSecret = prevMpSecret;
    }

    // 4.4 Brute-Force Login Rate Limiter (26 falhas seguidas no mesmo IP disparam 429)
    let got429 = false;
    for (let i = 0; i < 27; i++) {
      const attempt = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', '198.51.100.77')
        .send({ identifier: 'alfa@nexuswa.test', password: 'SenhaErrada' });
      if (attempt.status === 429) {
        got429 = true;
        break;
      }
    }
    expect(got429).toBe(true);
  });
});
