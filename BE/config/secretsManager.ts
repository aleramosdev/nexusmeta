import crypto from 'node:crypto';
import { env } from './env.js';

export interface SecretStatusSummary {
  usingDefaultSecrets: boolean;
  jwtConfigured: boolean;
  encryptionConfigured: boolean;
  encryptionVersion: 'v2-hkdf';
  configuredProviders: string[];
}

class SecretsManager {
  public deriveKeyV2(purpose: string): Buffer {
    const ikm = Buffer.from(env.encryptionSecret, 'utf8');
    const salt = Buffer.from('nexuswa-secrets-v2-salt', 'utf8');
    const info = Buffer.from(`nexuswa:${purpose}:aes256gcm`, 'utf8');
    return Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, 32));
  }

  public isEncrypted(value: string | null | undefined): boolean {
    const val = String(value || '').trim();
    return val.startsWith('enc:v1:') || val.startsWith('enc:v2:');
  }

  public getStatusSummary(): SecretStatusSummary {
    const providers: string[] = [];
    if (env.globalGeminiApiKey) providers.push('gemini_global');
    if (env.mercadoPagoAccessToken) providers.push('mercadopago');
    if (env.mercadoPagoWebhookSecret) providers.push('mercadopago_webhook');
    if (env.paypalClientId && env.paypalClientSecret) providers.push('paypal');
    if (env.smtpHost && env.smtpUser && env.smtpPass) providers.push('smtp');
    if (env.oauth.google.clientId) providers.push('oauth_google');
    if (env.oauth.github.clientId) providers.push('oauth_github');
    if (env.oauth.oidc.clientId && env.oauth.oidc.issuer) providers.push('oauth_oidc');

    return {
      usingDefaultSecrets: env.usingDefaultSecrets,
      jwtConfigured: !env.usingDefaultSecrets && env.jwtSecret.length >= 24,
      encryptionConfigured: !env.usingDefaultSecrets && env.encryptionSecret.length >= 24,
      encryptionVersion: 'v2-hkdf',
      configuredProviders: providers,
    };
  }
}

export const secretsManager = new SecretsManager();
