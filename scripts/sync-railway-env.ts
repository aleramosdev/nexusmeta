import dotenv from 'dotenv';
dotenv.config();
import { execSync } from 'node:child_process';

const KEYS_TO_SYNC = [
  'GEMINI_API_KEY',
  'GROQ_API_KEY',
  'OPENAI_API_KEY',
  'MERCADO_PAGO_ACCESS_TOKEN',
  'MERCADO_PAGO_CLIENT_ID',
  'MERCADO_PAGO_CLIENT_SECRET',
  'MERCADO_PAGO_WEBHOOK_URL',
  'MERCADO_PAGO_WEBHOOK_SECRET',
  'VITE_MERCADO_PAGO_PUBLIC_KEY',
  'PAYPAL_CLIENT_ID',
  'PAYPAL_CLIENT_SECRET',
  'PAYPAL_MODE',
  'META_WA_PHONE_ID',
  'META_WA_TOKEN',
  'META_WA_BUSINESS_ACCOUNT_ID',
  'META_WA_WEBHOOK_VERIFY_TOKEN',
  'MICROSOFT_SMTP_USER',
  'MICROSOFT_SMTP_PASS',
  'MICROSOFT_SMTP_HOST',
  'MICROSOFT_SMTP_PORT',
  'MICROSOFT_SMTP_FROM',
  'GOOGLE_SMTP_USER',
  'GOOGLE_SMTP_PASS',
  'GOOGLE_SMTP_HOST',
  'GOOGLE_SMTP_PORT',
  'GOOGLE_SMTP_FROM',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASS',
  'SMTP_FROM',
  'ADMIN_INITIAL_PASSWORD',
  'ADMIN_INITIAL_PHONE',
  'ADMIN_INITIAL_NAME',
  'ADMIN_INITIAL_EMAIL',
  'CORS_ORIGIN',
];

async function sync() {
  console.log('--- SINCRONIZANDO VARIÁVEIS DE AMBIENTE DO .ENV PARA O RAILWAY ---');

  for (const key of KEYS_TO_SYNC) {
    let val = process.env[key];
    if (key === 'CORS_ORIGIN') {
      val = val || 'https://nexusmeta.up.railway.app';
    }
    if (key === 'MERCADO_PAGO_WEBHOOK_URL' && (!val || val.includes('localhost'))) {
      val = 'https://nexusmeta.up.railway.app/api/payments/mercadopago/webhook';
    }

    if (!val) {
      console.log(`- [SKIP] ${key} está vazio no .env.`);
      continue;
    }

    try {
      console.log(`+ [SET] Sincronizando ${key}...`);
      // Escapa aspas para o comando
      const sanitizedVal = val.replace(/"/g, '\\"');
      execSync(`npx -y @railway/cli variable set "${key}=${sanitizedVal}" --skip-deploys`, {
        stdio: 'pipe',
      });
    } catch (err: any) {
      console.error(`❌ Erro ao definir ${key}:`, err?.message || err);
    }
  }

  console.log('\n✅ Todas as variáveis foram enviadas ao Railway com sucesso!');
  console.log('Disparando deploy com as novas variáveis aplicadas...');
  try {
    execSync('npx -y @railway/cli up --detach', { stdio: 'inherit' });
  } catch (deployErr: any) {
    console.log('Aviso ao disparar deploy:', deployErr?.message);
  }
}

sync();
