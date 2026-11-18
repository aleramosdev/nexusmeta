import { z } from 'zod';
import { safeStringParam } from './common.dto.js';

// === Auth Request DTOs ===
export const registerDisabledBodyDto = z.object({}).passthrough();

export const loginBodyDto = z.object({
  identifier: z.string().trim().min(1).max(180).optional(),
  email: z.string().trim().min(1).max(180).optional(),
  username: z.string().trim().min(1).max(180).optional(),
  password: z.string().min(1).max(200),
});

export const verify2FABodyDto = z.object({
  twoFactorToken: z.string().trim().min(1).max(2000),
  code: z.string().trim().min(4).max(16),
});

export const refreshBodyDto = z.object({
  refreshToken: z.string().trim().min(1).max(512).optional(),
});

export const logoutBodyDto = z.object({
  refreshToken: z.string().trim().max(512).optional(),
});

export const addTeamMemberBodyDto = z.object({
  name: z.string().trim().min(2).max(140),
  email: z.string().trim().email().max(180),
  password: z.string().min(6).max(200),
  phone: z.string().trim().max(32).optional(),
});

export const changePasswordBodyDto = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(6).max(200),
});

export const forgotPasswordBodyDto = z.object({
  email: z.string().trim().email().max(180),
});

export const resetPasswordBodyDto = z.object({
  token: z.string().trim().min(6).max(512),
  newPassword: z.string().min(6).max(200),
});

export const toggleTwoFactorBodyDto = z.object({
  enabled: z.boolean(),
  method: z.enum(['email', 'totp']).optional(),
  currentPassword: z.string().min(1).max(200),
  code: z.string().trim().max(16).optional(),
});

export const updateWorkspaceSettingsBodyDto = z.object({
  customBrandName: z.string().trim().max(120).optional(),
  customLogoUrl: z.string().trim().max(650_000).nullable().optional(),
  alertWhatsappPhone: z.string().trim().max(40).optional(),
  alertsEnabled: z.boolean().optional(),
  sendTestAlert: z.boolean().optional(),
});

export const oauthProviderParamDto = z.object({
  provider: z.enum(['google', 'github', 'apple', 'microsoft', 'facebook']),
});

export const oauthStartQueryDto = z
  .object({
    redirect: z.string().trim().max(1000).optional(),
    mode: z.enum(['redirect', 'json']).optional(),
  })
  .passthrough();

export const oauthCallbackQueryDto = z
  .object({
    code: z.string().trim().max(2000).optional(),
    state: z.string().trim().max(512).optional(),
    error: z.string().trim().max(300).optional(),
  })
  .passthrough();

// === OAuth 2.0 / OIDC Server DTOs ===
export const oauthAuthorizeInputDto = z.object({
  client_id: safeStringParam(180),
  redirect_uri: safeStringParam(1000),
  scope: z.string().trim().max(400).optional(),
  code_challenge: z.string().trim().max(300).optional(),
  code_challenge_method: z.string().trim().max(40).optional(),
  state: z.string().trim().max(512).optional(),
  nonce: z.string().trim().max(512).optional(),
  response_type: z.string().trim().max(40).optional(),
});

export const oauthTokenBodyDto = z.object({
  grant_type: safeStringParam(64),
  client_id: z.string().trim().max(180).optional(),
  client_secret: z.string().trim().max(512).optional(),
  code: z.string().trim().max(2000).optional(),
  redirect_uri: z.string().trim().max(1000).optional(),
  code_verifier: z.string().trim().max(512).optional(),
  refresh_token: z.string().trim().max(512).optional(),
  scope: z.string().trim().max(400).optional(),
});

export const oauthRevokeBodyDto = z.object({
  token: safeStringParam(2000),
  token_type_hint: z.string().trim().max(64).optional(),
});

export const oauthIntrospectBodyDto = z.object({
  token: z.string().trim().max(2000).optional(),
  client_id: z.string().trim().max(180).optional(),
  client_secret: z.string().trim().max(512).optional(),
});

export const oauthCreateClientBodyDto = z.object({
  name: z.string().trim().min(2).max(120),
  redirectUris: z.array(z.string().trim().url().max(600)).min(1).max(20),
  scopes: z.string().trim().max(400).optional(),
});

// === Response DTO Mappers (Whitelist) ===
export function toPublicUserDto(u: any) {
  return {
    id: String(u.id),
    username: String(u.username || ''),
    email: String(u.email || ''),
    name: String(u.name || ''),
    phone: u.phone || null,
    role: String(u.role || 'TENANT_OPERATOR'),
    tenantId: u.tenant_id || null,
    twoFactorEnabled: Boolean(u.two_factor_enabled),
    twoFactorMethod: u.two_factor_method || 'email',
  };
}

export function toOAuthClientSummaryDto(c: any) {
  let redirectUris: string[] = [];
  try {
    redirectUris = Array.isArray(c.redirect_uris_json) ? c.redirect_uris_json : JSON.parse(c.redirect_uris_json || '[]');
  } catch {}
  return {
    id: String(c.id),
    clientId: String(c.client_id),
    name: String(c.name || ''),
    redirectUris,
    scopes: String(c.scopes || ''),
    isActive: Boolean(c.is_active),
    createdAt: c.created_at || null,
  };
}
