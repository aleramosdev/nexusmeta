import dotenv from 'dotenv';

dotenv.config();

export const env = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET || 'nexuswa_super_secret_key_change_in_prod_2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  encryptionSecret:
    process.env.ENCRYPTION_KEY ||
    process.env.APP_ENCRYPTION_KEY ||
    process.env.JWT_SECRET ||
    'nexuswa_aes256_master_secret_2026',
  universalDbName: (process.env.UNIVERSAL_DB_NAME || '').trim(),
  corsOrigin: process.env.CORS_ORIGIN || '*',
  publicAppUrl:
    process.env.PUBLIC_APP_URL ||
    (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : 'http://localhost:3000'),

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

  // SMTP
  smtpHost: process.env.GOOGLE_SMTP_HOST || process.env.MICROSOFT_SMTP_HOST || process.env.SMTP_HOST || '',
  smtpPort: parseInt(process.env.GOOGLE_SMTP_PORT || process.env.MICROSOFT_SMTP_PORT || process.env.SMTP_PORT || '587', 10),
  smtpUser: process.env.GOOGLE_SMTP_USER || process.env.MICROSOFT_SMTP_USER || process.env.SMTP_USER || '',
  smtpPass: process.env.GOOGLE_SMTP_PASS || process.env.MICROSOFT_SMTP_PASS || process.env.SMTP_PASS || '',
  smtpFrom: process.env.GOOGLE_SMTP_FROM || process.env.MICROSOFT_SMTP_FROM || process.env.SMTP_FROM || '',
};
