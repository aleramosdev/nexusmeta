import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import { authRepository } from '../repositories/authRepository.js';
import { oauthRepository } from '../repositories/oauthRepository.js';
import { ValidationError } from '../middlewares/http.middleware.js';
import { jwtService } from '../services/security/jwtService.js';
import { oauthService } from '../services/security/oauthService.js';

function parseBasicClientCredentials(authHeader?: string): { clientId?: string; clientSecret?: string } {
  const raw = String(authHeader || '').trim();
  if (!raw.toLowerCase().startsWith('basic ')) return {};
  try {
    const decoded = Buffer.from(raw.slice(6).trim(), 'base64').toString('utf8');
    const idx = decoded.indexOf(':');
    if (idx === -1) return {};
    return {
      clientId: decoded.slice(0, idx),
      clientSecret: decoded.slice(idx + 1),
    };
  } catch {
    return {};
  }
}

class OAuthController {
  public openIdConfig(_req: Request, res: Response): void {
    res.json(oauthService.getOpenIdConfiguration(env.publicAppUrl));
  }

  public async authorize(req: Request, res: Response): Promise<void> {
    const source = req.method === 'POST' ? req.body || {} : req.query || {};
    const clientId = String(source.client_id || '').trim();
    const redirectUri = String(source.redirect_uri || '').trim();
    const scope = String(source.scope || '').trim();
    const codeChallenge = String(source.code_challenge || '').trim();
    const codeChallengeMethod = String(source.code_challenge_method || 'S256').trim();
    const state = String(source.state || '').trim();
    const nonce = typeof source.nonce === 'string' ? source.nonce.trim() : null;

    const { code } = await oauthService.createAuthorizationCode({
      clientId,
      userId: req.user!.userId,
      redirectUri,
      scope,
      codeChallenge,
      codeChallengeMethod,
      nonce,
    });

    res.json({
      success: true,
      code,
      state: state || null,
      redirect_uri: redirectUri,
    });
  }

  public async token(req: Request, res: Response): Promise<void> {
    const basic = parseBasicClientCredentials(req.headers.authorization);
    const body = req.body || {};
    const result = await oauthService.exchangeToken({
      grantType: String(body.grant_type || '').trim(),
      clientId: String(body.client_id || basic.clientId || '').trim(),
      clientSecret: String(body.client_secret || basic.clientSecret || '').trim(),
      code: typeof body.code === 'string' ? body.code.trim() : undefined,
      redirectUri: typeof body.redirect_uri === 'string' ? body.redirect_uri.trim() : undefined,
      codeVerifier: typeof body.code_verifier === 'string' ? body.code_verifier.trim() : undefined,
      refreshToken: typeof body.refresh_token === 'string' ? body.refresh_token.trim() : undefined,
      scope: typeof body.scope === 'string' ? body.scope.trim() : undefined,
      userAgent: String(req.headers['user-agent'] || ''),
      ipAddress: req.ip,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.json(result);
  }

  public async revoke(req: Request, res: Response): Promise<void> {
    const token = String(req.body?.token || '').trim();
    if (!token) {
      throw new ValidationError('Parâmetro token obrigatório.');
    }
    if (token.startsWith('rt_')) {
      await jwtService.revokeSessionToken({ rawRefreshToken: token, reason: 'oauth_revoke' });
    } else {
      try {
        const claims = await jwtService.verifyAccessToken(token);
        await jwtService.revokeSessionToken({
          jti: claims.jti,
          exp: claims.exp,
          userId: claims.userId,
          reason: 'oauth_revoke',
        });
      } catch {
        // RFC 7009: token inválido retorna 200 sem vazar existência
      }
    }
    res.json({ success: true, revoked: true });
  }

  public async introspect(req: Request, res: Response): Promise<void> {
    const basic = parseBasicClientCredentials(req.headers.authorization);
    const clientId = String(req.body?.client_id || basic.clientId || '').trim();
    const clientSecret = String(req.body?.client_secret || basic.clientSecret || '').trim();
    await oauthService.verifyClientCredentials(clientId, clientSecret);

    const token = String(req.body?.token || '').trim();
    if (!token) {
      res.json({ active: false });
      return;
    }
    try {
      const claims = await jwtService.verifyAccessToken(token);
      res.json({
        active: true,
        sub: claims.userId,
        scope: claims.scope || '',
        client_id: claims.oauthClientId || clientId,
        exp: claims.exp,
        iat: claims.iat,
        iss: claims.iss,
        jti: claims.jti,
      });
    } catch {
      res.json({ active: false });
    }
  }

  public async userinfo(req: Request, res: Response): Promise<void> {
    if (!req.user || req.user.oauthClientId && req.user.userId.startsWith('oauth:')) {
      res.json({
        sub: req.user?.userId,
        tenant_id: req.effectiveTenantId,
        scope: req.user?.scope || '',
      });
      return;
    }
    const u = await authRepository.findUserProfileById(req.user.userId);
    res.json({
      sub: u?.id || req.user.userId,
      name: u?.name || req.user.username,
      preferred_username: u?.username || req.user.username,
      email: u?.email || req.user.email,
      email_verified: true,
      role: req.user.role,
      tenant_id: req.effectiveTenantId,
    });
  }

  public async listClients(req: Request, res: Response): Promise<void> {
    const clients = await oauthRepository.listOAuthClients(req.effectiveTenantId!);
    res.json({
      success: true,
      clients: clients.map((c) => ({
        id: c.id,
        clientId: c.client_id,
        name: c.name,
        redirectUris: JSON.parse(c.redirect_uris_json || '[]'),
        scopes: c.scopes,
        grantTypes: c.grant_types,
        isActive: Boolean(c.is_active),
        createdAt: c.created_at,
      })),
    });
  }

  public async createClient(req: Request, res: Response): Promise<void> {
    const name = String(req.body?.name || '').trim();
    const redirectUris = Array.isArray(req.body?.redirectUris) ? req.body.redirectUris : [];
    const scopes = typeof req.body?.scopes === 'string' ? req.body.scopes : undefined;
    if (!name) throw new ValidationError('Nome do aplicativo OAuth obrigatório.');
    const created = await oauthService.registerClient({
      tenantId: req.effectiveTenantId!,
      name,
      redirectUris,
      scopes,
    });
    res.status(201).json({ success: true, client: created });
  }

  public async deleteClient(req: Request, res: Response): Promise<void> {
    await oauthRepository.deleteOAuthClient(req.effectiveTenantId!, String(req.params.id));
    res.json({ success: true });
  }
}

export const oauthController = new OAuthController();
