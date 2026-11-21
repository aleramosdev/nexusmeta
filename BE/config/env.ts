import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const DEFAULT_DEV_JWT_SECRET = 'nexuswa_super_secret_key_change_in_prod_2026';
const DEFAULT_DEV_ENC_SECRET = 'nexuswa_aes256_master_secret_2026';

function toBool(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value;
  const s = String(value || '').trim().toLowerCase();
  if (!s) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(s);
}

export function parseCorsOrigins(raw: string): string[] {
  return String(raw || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

const envSchema = z.object({
  HOST: z.string().trim().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HTTPS_ENABLED: z.string().optional(),
  HTTPS_PORT: z.coerce.number().int().min(1).max(65535).default(3443),
  FORCE_HTTPS: z.string().optional(),
  TLS_KEY_PATH: z.string().optional(),
  TLS_CERT_PATH: z.string().optional(),
  TLS_CA_PATH: z.string().optional(),

  NODE_ENV: z.string().default('development'),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),
  DEBUG_SQL: z.string().optional(),
  SLOW_QUERY_MS: z.coerce.number().int().min(10).max(60000).default(250),

  // Dual Database Engine (mysql | sqlite)
  DB_CLIENT: z.enum(['mysql', 'sqlite']).default('mysql'),
  SQLITE_DB_PATH: z.string().default('./data/nexuswa.sqlite'),
  SQLITE_UNIVERSAL_DB_PATH: z.string().default('./data/nexuswa_universal.sqlite'),
  SQLITE_MEMORY: z.string().optional(),

  JWT_SECRET: z.string().optional(),
  JWT_REFRESH_SECRET: z.string().optional(),
  JWT_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  JWT_ISSUER: z.string().default('nexuswa-saas'),
  JWT_AUDIENCE: z.string().default('nexuswa-panel'),

  CORS_ORIGIN: z.string().default('*'),
  PUBLIC_APP_URL: z.string().optional(),

  // Media binaries
  FFMPEG_PATH: z.string().default('ffmpeg'),
  YT_DLP_PATH: z.string().default('yt-dlp'),
});

const parsed = envSchema.parse(process.env);

const rawJwtSecret = (parsed.JWT_SECRET || DEFAULT_DEV_JWT_SECRET).trim();
const rawEncSecret = (
  process.env.ENCRYPTION_KEY ||
  process.env.APP_ENCRYPTION_KEY ||
  rawJwtSecret ||
  DEFAULT_DEV_ENC_SECRET
).trim();

const derivedRefreshSecret =
  (parsed.JWT_REFRESH_SECRET || '').trim() ||
  crypto.createHmac('sha256', rawJwtSecret).update('nexuswa_refresh_domain_v2').digest('hex');

if (toBool(process.env.STRICT_PROD_SECRETS, false) && parsed.NODE_ENV === 'production') {
  if (rawJwtSecret === DEFAULT_DEV_JWT_SECRET || rawJwtSecret.length < 24) {
    throw new Error('[SECURITY FATAL] JWT_SECRET fraco ou padrão em produção com STRICT_PROD_SECRETS=true.');
  }
  if (rawEncSecret === DEFAULT_DEV_ENC_SECRET || rawEncSecret.length < 24) {
    throw new Error('[SECURITY FATAL] ENCRYPTION_KEY fraca ou padrão em produção com STRICT_PROD_SECRETS=true.');
  }
}

const publicAppUrl =
  (parsed.PUBLIC_APP_URL || '').trim() ||
  (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : `http://localhost:${parsed.PORT}`);

export const env = {
  host: parsed.HOST,
  port: parsed.PORT,
  httpsEnabled: toBool(parsed.HTTPS_ENABLED, false),
  httpsPort: parsed.HTTPS_PORT,
  forceHttps: toBool(parsed.FORCE_HTTPS, false),
  tlsKeyPath: (parsed.TLS_KEY_PATH || '').trim(),
  tlsCertPath: (parsed.TLS_CERT_PATH || '').trim(),
  tlsCaPath: (parsed.TLS_CA_PATH || '').trim(),

  nodeEnv: parsed.NODE_ENV,
  logLevel: parsed.LOG_LEVEL,
  debugSql: toBool(parsed.DEBUG_SQL, parsed.NODE_ENV === 'development'),
  slowQueryMs: parsed.SLOW_QUERY_MS,

  dbClient: parsed.DB_CLIENT,
  sqliteDbPath: parsed.SQLITE_DB_PATH,
  sqliteUniversalDbPath: parsed.SQLITE_UNIVERSAL_DB_PATH,
  sqliteMemory: toBool(parsed.SQLITE_MEMORY, false),

  jwtSecret: rawJwtSecret,
  jwtRefreshSecret: derivedRefreshSecret,
  jwtExpiresIn: parsed.JWT_EXPIRES_IN,
  jwtRefreshExpiresIn: parsed.JWT_REFRESH_EXPIRES_IN,
  jwtIssuer: parsed.JWT_ISSUER,
  jwtAudience: parsed.JWT_AUDIENCE,
  usingDefaultSecrets:
    rawJwtSecret === DEFAULT_DEV_JWT_SECRET || rawEncSecret === DEFAULT_DEV_ENC_SECRET,

  encryptionSecret: rawEncSecret,
  universalDbName: (process.env.UNIVERSAL_DB_NAME || '').trim(),

  corsOrigin: parsed.CORS_ORIGIN,
  corsAllowedOrigins: parseCorsOrigins(parsed.CORS_ORIGIN),
  publicAppUrl,

  // MySQL SSL
  mysqlSsl: toBool(process.env.MYSQL_SSL, false),
  mysqlSslCa: (process.env.MYSQL_SSL_CA || '').trim(),
  mysqlSslRejectUnauthorized: toBool(process.env.MYSQL_SSL_REJECT_UNAUTHORIZED, true),

  // Media binaries
  ffmpegPath: parsed.FFMPEG_PATH,
  ytDlpPath: parsed.YT_DLP_PATH,

  // OAuth 2.0 / OIDC Providers
  oauth: {
    google: {
      clientId: (process.env.OAUTH_GOOGLE_CLIENT_ID || '').trim(),
      clientSecret: (process.env.OAUTH_GOOGLE_CLIENT_SECRET || '').trim(),
    },
    github: {
      clientId: (process.env.OAUTH_GITHUB_CLIENT_ID || '').trim(),
      clientSecret: (process.env.OAUTH_GITHUB_CLIENT_SECRET || '').trim(),
    },
    oidc: {
      name: (process.env.OAUTH_OIDC_NAME || 'SSO Corporativo').trim(),
      clientId: (process.env.OAUTH_OIDC_CLIENT_ID || '').trim(),
      clientSecret: (process.env.OAUTH_OIDC_CLIENT_SECRET || '').trim(),
      issuer: (process.env.OAUTH_OIDC_ISSUER || '').trim(),
      authorizeUrl: (process.env.OAUTH_OIDC_AUTHORIZE_URL || '').trim(),
      tokenUrl: (process.env.OAUTH_OIDC_TOKEN_URL || '').trim(),
      userinfoUrl: (process.env.OAUTH_OIDC_USERINFO_URL || '').trim(),
    },
  },

  // AI
  globalGeminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),

  // Mercado Pago
  mercadoPagoAccessToken: (process.env.MERCADO_PAGO_ACCESS_TOKEN || '').trim(),
  mercadoPagoPublicKey: (process.env.VITE_MERCADO_PAGO_PUBLIC_KEY || '').trim(),
  mercadoPagoWebhookSecret: (process.env.MERCADO_PAGO_WEBHOOK_SECRET || '').trim(),
  mercadoPagoWebhookUrl: (process.env.MERCADO_PAGO_WEBHOOK_URL || '').trim(),

  // PayPal
  paypalClientId: (process.env.PAYPAL_CLIENT_ID || '').trim(),
  paypalClientSecret: (process.env.PAYPAL_CLIENT_SECRET || '').trim(),
  paypalMode: (process.env.PAYPAL_MODE || 'sandbox').toLowerCase() === 'live' ? 'live' : 'sandbox',

  // Admin Initial Seed
  adminInitialUsername: process.env.ADMIN_INITIAL_USERNAME || 'admin',
  adminInitialEmail: process.env.ADMIN_INITIAL_EMAIL || 'admin@nexuswa.local',
  adminInitialSecondaryEmail: process.env.ADMIN_INITIAL_SECONDARY_EMAIL || '',
  adminInitialPassword: (process.env.ADMIN_INITIAL_PASSWORD || process.env.ADMIN_PASSWORD || '').trim(),
  adminInitialName: process.env.ADMIN_INITIAL_NAME || 'Administrador Master',
  adminInitialPhone: process.env.ADMIN_INITIAL_PHONE || '',

  // SMTP & Transactional Email (HTTPS API + Multi-SMTP Fallback)
  resendApiKey: (process.env.RESEND_API_KEY || '').trim(),
  resendFrom: (process.env.RESEND_FROM || process.env.SMTP_FROM || process.env.GOOGLE_SMTP_FROM || '').trim(),
  smtpHost: process.env.GOOGLE_SMTP_HOST || process.env.MICROSOFT_SMTP_HOST || process.env.SMTP_HOST || '',
  smtpPort: parseInt(process.env.GOOGLE_SMTP_PORT || process.env.MICROSOFT_SMTP_PORT || process.env.SMTP_PORT || '587', 10),
  smtpUser: process.env.GOOGLE_SMTP_USER || process.env.MICROSOFT_SMTP_USER || process.env.SMTP_USER || '',
  smtpPass: process.env.GOOGLE_SMTP_PASS || process.env.MICROSOFT_SMTP_PASS || process.env.SMTP_PASS || '',
  smtpFrom: process.env.GOOGLE_SMTP_FROM || process.env.MICROSOFT_SMTP_FROM || process.env.SMTP_FROM || '',
  smtpProviders: [
    {
      name: 'google_smtp',
      host: (process.env.GOOGLE_SMTP_HOST || '').trim(),
      port: parseInt(process.env.GOOGLE_SMTP_PORT || '587', 10),
      user: (process.env.GOOGLE_SMTP_USER || '').trim(),
      pass: (process.env.GOOGLE_SMTP_PASS || '').trim(),
      from: (process.env.GOOGLE_SMTP_FROM || process.env.SMTP_FROM || '').trim(),
    },
    {
      name: 'microsoft_smtp',
      host: (process.env.MICROSOFT_SMTP_HOST || '').trim(),
      port: parseInt(process.env.MICROSOFT_SMTP_PORT || '587', 10),
      user: (process.env.MICROSOFT_SMTP_USER || '').trim(),
      pass: (process.env.MICROSOFT_SMTP_PASS || '').trim(),
      from: (process.env.MICROSOFT_SMTP_FROM || process.env.SMTP_FROM || '').trim(),
    },
    {
      name: 'generic_smtp',
      host: (process.env.SMTP_HOST || '').trim(),
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      user: (process.env.SMTP_USER || '').trim(),
      pass: (process.env.SMTP_PASS || '').trim(),
      from: (process.env.SMTP_FROM || '').trim(),
    },
  ].filter((p) => Boolean(p.host && p.user && p.pass)),
};
