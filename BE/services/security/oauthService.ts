import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../../config/env.js';
import { authRepository } from '../../repositories/authRepository.js';
import { oauthRepository } from '../../repositories/oauthRepository.js';
import { tenantService } from '../tenantService.js';
import { ForbiddenError, UnauthorizedError, ValidationError } from '../../middlewares/http.middleware.js';
import { logSecurityEvent } from '../audit/logger.js';
import { cryptoService } from './cryptoService.js';
import { jwtService } from './jwtService.js';

export type OAuthProviderId = 'google' | 'github' | 'oidc';

interface ProviderSpec {
  id: OAuthProviderId;
  name: string;
  authorizeUrl: string;
  tokenUrl: string;
  userinfoUrl: string;
  clientId: string;
  clientSecret: string;
  scope: string;
  supportsPkce: boolean;
}

function getProviderSpec(provider: OAuthProviderId): ProviderSpec | null {
  if (provider === 'google') {
    const { clientId, clientSecret } = env.oauth.google;
    if (!clientId || !clientSecret) return null;
    return {
      id: 'google',
      name: 'Google',
      authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      userinfoUrl: 'https://openidconnect.googleapis.com/v1/userinfo',
      clientId,
      clientSecret,
      scope: 'openid email profile',
      supportsPkce: true,
    };
  }
  if (provider === 'github') {
    const { clientId, clientSecret } = env.oauth.github;
    if (!clientId || !clientSecret) return null;
    return {
      id: 'github',
      name: 'GitHub',
      authorizeUrl: 'https://github.com/login/oauth/authorize',
      tokenUrl: 'https://github.com/login/oauth/access_token',
      userinfoUrl: 'https://api.github.com/user',
      clientId,
      clientSecret,
      scope: 'read:user user:email',
      supportsPkce: true,
    };
  }
  if (provider === 'oidc') {
    const { name, clientId, clientSecret, authorizeUrl, tokenUrl, userinfoUrl } = env.oauth.oidc;
    if (!clientId || !clientSecret || !authorizeUrl || !tokenUrl || !userinfoUrl) return null;
    return {
      id: 'oidc',
      name,
      authorizeUrl,
      tokenUrl,
      userinfoUrl,
      clientId,
      clientSecret,
      scope: 'openid email profile',
      supportsPkce: true,
    };
  }
  return null;
}

const VALID_SCOPES = new Set([
  'openid',
  'profile',
  'email',
  'groups:read',
  'groups:write',
  'messages:send',
  'webhooks:read',
  'gateway:read',
  'gateway:write',
]);

class OAuthService {
  public getEnabledProviders(): Array<{ id: OAuthProviderId; name: string; label: string }> {
    const providers: Array<{ id: OAuthProviderId; name: string; label: string }> = [];
    for (const id of ['google', 'github', 'oidc'] as OAuthProviderId[]) {
      const spec = getProviderSpec(id);
      if (spec) providers.push({ id: spec.id, name: spec.name, label: spec.name });
    }
    return providers;
  }

  public getCallbackUrl(provider: OAuthProviderId): string {
    return `${env.publicAppUrl.replace(/\/+$/, '')}/api/auth/oauth/${provider}/callback`;
  }

  public sanitizeSafeRedirectPath(raw?: string | null): string {
    const val = String(raw || '').trim();
    if (!val || !val.startsWith('/') || val.startsWith('//') || val.includes('\\') || /[\r\n\0]/.test(val)) {
      return '/';
    }
    return val;
  }

  public async startClientLogin(params: {
    provider: OAuthProviderId;
    linkUserId?: string | null;
    redirectAfter?: string | null;
  }): Promise<{ authorizeUrl: string; state: string }> {
    const spec = getProviderSpec(params.provider);
    if (!spec) {
      throw new ValidationError(`Provedor OAuth "${params.provider}" não está configurado no servidor.`);
    }

    const state = cryptoService.randomBase64Url(32);
    const nonce = cryptoService.randomBase64Url(24);
    const pkce = cryptoService.generatePkcePair();
    const safeRedirect = this.sanitizeSafeRedirectPath(params.redirectAfter);

    await oauthRepository.createState({
      state,
      provider: params.provider,
      codeVerifier: pkce.codeVerifier,
      nonce,
      linkUserId: params.linkUserId ?? null,
      redirectAfter: safeRedirect,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });

    const url = new URL(spec.authorizeUrl);
    url.searchParams.set('client_id', spec.clientId);
    url.searchParams.set('redirect_uri', this.getCallbackUrl(params.provider));
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', spec.scope);
    url.searchParams.set('state', state);
    if (spec.supportsPkce) {
      url.searchParams.set('code_challenge', pkce.codeChallenge);
      url.searchParams.set('code_challenge_method', 'S256');
    }
    if (params.provider === 'google' || params.provider === 'oidc') {
      url.searchParams.set('nonce', nonce);
    }

    return { authorizeUrl: url.toString(), state };
  }

  public async resolveProviderUserProfile(params: {
    spec: ProviderSpec;
    code: string;
    codeVerifier: string;
  }): Promise<{ providerUserId: string; email: string | null; emailVerified: boolean; name: string; raw: any }> {
    const tokenBody = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: params.spec.clientId,
      client_secret: params.spec.clientSecret,
      code: params.code,
      redirect_uri: this.getCallbackUrl(params.spec.id),
      code_verifier: params.codeVerifier,
    });

    const tokenRes = await fetch(params.spec.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: tokenBody.toString(),
    });
    const tokenJson: any = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenJson?.access_token) {
      throw new UnauthorizedError('Falha ao trocar código OAuth pelo token do provedor.');
    }

    const userRes = await fetch(params.spec.userinfoUrl, {
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        Accept: 'application/json',
        'User-Agent': 'NexusWA-OAuth2',
      },
    });
    const profile: any = await userRes.json().catch(() => ({}));
    if (!userRes.ok || !profile) {
      throw new UnauthorizedError('Não foi possível obter perfil OAuth do provedor.');
    }

    if (params.spec.id === 'github') {
      let email: string | null = profile.email ? String(profile.email).toLowerCase() : null;
      let emailVerified = false;
      const emailsRes = await fetch('https://api.github.com/user/emails', {
        headers: {
          Authorization: `Bearer ${tokenJson.access_token}`,
          Accept: 'application/json',
          'User-Agent': 'NexusWA-OAuth2',
        },
      }).catch(() => null);
      if (emailsRes && emailsRes.ok) {
        const parsedEmails = (await emailsRes.json().catch(() => [])) as unknown;
        const emails: any[] = Array.isArray(parsedEmails) ? parsedEmails : [];
        const primaryVerified = emails.find((e) => e.primary && e.verified) || emails.find((e) => e.verified);
        if (primaryVerified?.email) {
          email = String(primaryVerified.email).toLowerCase();
          emailVerified = true;
        }
      }
      return {
        providerUserId: String(profile.id || ''),
        email,
        emailVerified,
        name: String(profile.name || profile.login || 'Usuário GitHub'),
        raw: profile,
      };
    }

    return {
      providerUserId: String(profile.sub || profile.id || ''),
      email: profile.email ? String(profile.email).toLowerCase() : null,
      emailVerified: Boolean(profile.email_verified),
      name: String(profile.name || profile.preferred_username || 'Usuário OIDC'),
      raw: profile,
    };
  }

  public async handleClientCallback(params: {
    provider: OAuthProviderId;
    code: string;
    state: string;
    userAgent?: string | null;
    ipAddress?: string | null;
  }): Promise<{
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    redirectAfter: string;
    user: any;
  }> {
    const spec = getProviderSpec(params.provider);
    if (!spec) {
      throw new ValidationError('Provedor OAuth não configurado.');
    }
    const consumed = await oauthRepository.consumeState(params.state, params.provider);
    if (!consumed) {
      logSecurityEvent('oauth_invalid_or_replayed_state', { provider: params.provider });
      throw new UnauthorizedError('Parâmetro state OAuth inválido, expirado ou já utilizado.');
    }

    const profile = await this.resolveProviderUserProfile({
      spec,
      code: params.code,
      codeVerifier: consumed.code_verifier,
    });

    if (!profile.providerUserId) {
      throw new UnauthorizedError('Identificador de usuário ausente na resposta OAuth.');
    }

    let user: any = null;
    if (consumed.link_user_id) {
      user = await authRepository.findUserById(consumed.link_user_id);
      if (!user || !user.is_active) {
        throw new UnauthorizedError('Usuário alvo do vínculo OAuth inválido.');
      }
    } else {
      const linked = await oauthRepository.findOAuthAccount(params.provider, profile.providerUserId);
      if (linked) {
        user = await authRepository.findUserById(linked.user_id);
      } else if (profile.email) {
        if (!profile.emailVerified) {
          logSecurityEvent('oauth_unverified_email_rejected', {
            provider: params.provider,
            email: profile.email,
          });
          throw new ForbiddenError('O provedor OAuth não confirmou a propriedade deste e-mail.');
        }
        user = await authRepository.findUserByIdentifier(profile.email);
      }
    }

    if (!user || !user.is_active) {
      throw new ForbiddenError(
        'Nenhuma conta ativa vinculada a este usuário OAuth. Solicite criação/vinculação pelo administrador.'
      );
    }

    await oauthRepository.upsertOAuthAccount({
      id: uuidv4(),
      userId: user.id,
      provider: params.provider,
      providerUserId: profile.providerUserId,
      providerEmail: profile.email,
      profileJson: JSON.stringify({ name: profile.name, email: profile.email }),
    });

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
      userAgent: params.userAgent,
      ipAddress: params.ipAddress,
    });

    return {
      accessToken: pair.accessToken,
      refreshToken: pair.refreshToken,
      expiresIn: pair.expiresIn,
      redirectAfter: this.sanitizeSafeRedirectPath(consumed.redirect_after),
      user,
    };
  }

  // =====================================================================
  // NexusWA Built-in OAuth 2.0 / OIDC Authorization Server
  // =====================================================================
  public getOpenIdConfiguration(baseUrl: string) {
    const clean = baseUrl.replace(/\/+$/, '');
    return {
      issuer: env.jwtIssuer,
      authorization_endpoint: `${clean}/api/oauth/authorize`,
      token_endpoint: `${clean}/api/oauth/token`,
      userinfo_endpoint: `${clean}/api/oauth/userinfo`,
      revocation_endpoint: `${clean}/api/oauth/revoke`,
      introspection_endpoint: `${clean}/api/oauth/introspect`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'client_credentials', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic'],
      scopes_supported: Array.from(VALID_SCOPES),
    };
  }

  public async registerClient(params: {
    tenantId: string;
    name: string;
    redirectUris: string[];
    scopes?: string;
    grantTypes?: string;
  }): Promise<{ id: string; clientId: string; clientSecret: string; scopes: string; grantTypes: string }> {
    const cleanRedirects = (params.redirectUris || [])
      .map((u) => String(u || '').trim())
      .filter((u) => {
        try {
          const parsed = new URL(u);
          return parsed.protocol === 'https:' || (parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname));
        } catch {
          return false;
        }
      });

    if (cleanRedirects.length === 0) {
      throw new ValidationError('Informe ao menos uma Redirect URI HTTPS (ou localhost em dev) válida.');
    }

    const requestedScopes = (params.scopes || 'openid profile email groups:read')
      .split(/\s+/)
      .filter((s) => VALID_SCOPES.has(s));
    const scopes = requestedScopes.length ? requestedScopes.join(' ') : 'openid profile email';
    const grantTypes = params.grantTypes || 'authorization_code client_credentials refresh_token';

    const id = uuidv4();
    const clientId = `nxw_app_${cryptoService.randomBase64Url(12)}`;
    const clientSecret = `nxs_${cryptoService.randomBase64Url(32)}`;
    const clientSecretHash = await bcrypt.hash(clientSecret, 10);

    await oauthRepository.createOAuthClient({
      id,
      tenantId: params.tenantId,
      clientId,
      clientSecretHash,
      name: params.name.trim().slice(0, 120),
      redirectUris: cleanRedirects,
      scopes,
      grantTypes,
    });

    return { id, clientId, clientSecret, scopes, grantTypes };
  }

  public isRedirectUriAllowed(client: any, redirectUri: string): boolean {
    try {
      const list: string[] = JSON.parse(client.redirect_uris_json || '[]');
      return list.includes(redirectUri);
    } catch {
      return false;
    }
  }

  public normalizeAllowedScopes(clientScopesRaw: string, requestedRaw?: string): string {
    const allowed = new Set(String(clientScopesRaw || '').split(/\s+/).filter(Boolean));
    if (!requestedRaw || !requestedRaw.trim()) {
      return Array.from(allowed).join(' ');
    }
    const requested = requestedRaw.split(/\s+/).filter(Boolean);
    for (const s of requested) {
      if (!allowed.has(s)) {
        throw new ForbiddenError(`Escopo OAuth não autorizado para este cliente: ${s}`);
      }
    }
    return requested.join(' ');
  }

  public async createAuthorizationCode(params: {
    clientId: string;
    userId: string;
    redirectUri: string;
    scope?: string;
    codeChallenge: string;
    codeChallengeMethod: string;
    nonce?: string | null;
  }): Promise<{ code: string }> {
    const client = await oauthRepository.findOAuthClientByClientId(params.clientId);
    if (!client || !client.is_active) {
      throw new UnauthorizedError('Cliente OAuth inválido ou inativo.');
    }
    if (!String(client.grant_types || '').includes('authorization_code')) {
      throw new ForbiddenError('Cliente OAuth não habilitado para authorization_code.');
    }
    if (!this.isRedirectUriAllowed(client, params.redirectUri)) {
      logSecurityEvent('oauth_open_redirect_blocked', { clientId: params.clientId, redirectUri: params.redirectUri });
      throw new ValidationError('redirect_uri não corresponde às URIs autorizadas do cliente.');
    }
    if (params.codeChallengeMethod !== 'S256' || !params.codeChallenge || params.codeChallenge.length < 32) {
      throw new ValidationError('PKCE S256 obrigatório (code_challenge válido exigido).');
    }

    const grantedScope = this.normalizeAllowedScopes(client.scopes, params.scope);
    const rawCode = `oac_${cryptoService.randomBase64Url(32)}`;
    const codeHash = cryptoService.sha256(rawCode);

    await oauthRepository.saveAuthorizationCode({
      codeHash,
      clientId: client.client_id,
      userId: params.userId,
      redirectUri: params.redirectUri,
      scope: grantedScope,
      codeChallenge: params.codeChallenge,
      codeChallengeMethod: 'S256',
      nonce: params.nonce ?? null,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    });

    return { code: rawCode };
  }

  public async verifyClientCredentials(clientId: string, clientSecret: string): Promise<any> {
    const client = await oauthRepository.findOAuthClientByClientId(clientId);
    if (!client || !client.is_active) {
      throw new UnauthorizedError('Credenciais de cliente OAuth inválidas.');
    }
    const ok = await bcrypt.compare(String(clientSecret || ''), client.client_secret_hash);
    if (!ok) {
      logSecurityEvent('oauth_invalid_client_secret', { clientId });
      throw new UnauthorizedError('Credenciais de cliente OAuth inválidas.');
    }
    return client;
  }

  public async exchangeToken(params: {
    grantType: string;
    clientId?: string;
    clientSecret?: string;
    code?: string;
    redirectUri?: string;
    codeVerifier?: string;
    refreshToken?: string;
    scope?: string;
    userAgent?: string | null;
    ipAddress?: string | null;
  }): Promise<{
    access_token: string;
    token_type: 'Bearer';
    expires_in: number;
    refresh_token?: string;
    scope: string;
  }> {
    if (params.grantType === 'authorization_code') {
      if (!params.clientId || !params.clientSecret || !params.code || !params.redirectUri || !params.codeVerifier) {
        throw new ValidationError('Parâmetros obrigatórios ausentes para authorization_code.');
      }
      const client = await this.verifyClientCredentials(params.clientId, params.clientSecret);
      const codeHash = cryptoService.sha256(params.code);
      const codeRow = await oauthRepository.findAuthorizationCode(codeHash);

      if (!codeRow || codeRow.used_at || new Date(codeRow.expires_at).getTime() <= Date.now()) {
        logSecurityEvent('oauth_code_replay_or_expired', { clientId: params.clientId });
        throw new UnauthorizedError('Código de autorização inválido, expirado ou já utilizado.');
      }
      if (codeRow.client_id !== client.client_id || codeRow.redirect_uri !== params.redirectUri) {
        throw new UnauthorizedError('client_id ou redirect_uri divergente do código emitido.');
      }

      const computedChallenge = cryptoService.computePkceS256(params.codeVerifier);
      if (!codeRow.code_challenge || !cryptoService.timingSafeEqualHex(computedChallenge, codeRow.code_challenge)) {
        logSecurityEvent('oauth_pkce_verification_failed', { clientId: params.clientId });
        throw new UnauthorizedError('Falha na verificação PKCE code_verifier.');
      }

      await oauthRepository.markAuthorizationCodeUsed(codeHash);
      const user = await authRepository.findUserById(codeRow.user_id);
      if (!user || !user.is_active) {
        throw new UnauthorizedError('Usuário proprietário do código está inativo.');
      }

      const grantedScope = this.normalizeAllowedScopes(codeRow.scope, params.scope);
      const pair = await jwtService.issueTokenPair({
        user: {
          id: user.id,
          role: user.role,
          tenantId: user.tenant_id || null,
          username: user.username,
          email: user.email,
          tokenVersion: Number(user.token_version ?? 1),
        },
        scope: grantedScope,
        oauthClientId: client.client_id,
        userAgent: params.userAgent,
        ipAddress: params.ipAddress,
      });

      return {
        access_token: pair.accessToken,
        token_type: 'Bearer',
        expires_in: pair.expiresIn,
        refresh_token: pair.refreshToken,
        scope: grantedScope,
      };
    }

    if (params.grantType === 'client_credentials') {
      if (!params.clientId || !params.clientSecret) {
        throw new ValidationError('client_id e client_secret são obrigatórios.');
      }
      const client = await this.verifyClientCredentials(params.clientId, params.clientSecret);
      if (!String(client.grant_types || '').includes('client_credentials')) {
        throw new ForbiddenError('Cliente não autorizado para client_credentials.');
      }
      const op = await tenantService.isOperational(client.tenant_id);
      if (!op.allowed) {
        throw new ForbiddenError(op.reason || 'Assinatura do workspace inativa.');
      }
      const grantedScope = this.normalizeAllowedScopes(client.scopes, params.scope);
      const m2m = jwtService.signOAuthM2MToken({
        clientId: client.client_id,
        tenantId: client.tenant_id,
        scope: grantedScope,
      });
      return {
        access_token: m2m.token,
        token_type: 'Bearer',
        expires_in: m2m.expiresIn,
        scope: grantedScope,
      };
    }

    if (params.grantType === 'refresh_token') {
      if (!params.refreshToken) {
        throw new ValidationError('refresh_token obrigatório.');
      }
      const rotated = await jwtService.rotateRefreshToken({
        rawRefreshToken: params.refreshToken,
        userAgent: params.userAgent,
        ipAddress: params.ipAddress,
      });
      return {
        access_token: rotated.accessToken,
        token_type: 'Bearer',
        expires_in: rotated.expiresIn,
        refresh_token: rotated.refreshToken,
        scope: 'openid profile email',
      };
    }

    throw new ValidationError(`grant_type não suportado: ${params.grantType}`);
  }
}

export const oauthService = new OAuthService();
