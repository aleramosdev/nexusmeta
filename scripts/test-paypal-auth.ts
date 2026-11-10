import dotenv from 'dotenv';
dotenv.config();

const clientId = process.env.PAYPAL_CLIENT_ID || '';
const secret = process.env.PAYPAL_CLIENT_SECRET || '';

async function testEnvironment(envName: string, baseUrl: string) {
  console.log(`\nTestando PayPal [${envName}] em ${baseUrl}...`);
  const auth = Buffer.from(`${clientId}:${secret}`).toString('base64');
  try {
    const res = await fetch(`${baseUrl}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });

    const data: any = await res.json();
    if (res.ok && data.access_token) {
      console.log(`✅ [${envName}] AUTENTICAÇÃO COM SUCESSO!`);
      console.log(`Token obtido (primeiros 20 chars): ${data.access_token.substring(0, 20)}...`);
      console.log(`Expira em: ${data.expires_in} segundos, Escopos: ${data.scope}`);
      return { ok: true, env: envName, token: data.access_token };
    } else {
      console.log(`❌ [${envName}] Falha: ${data.error} - ${data.error_description || JSON.stringify(data)}`);
      return { ok: false, env: envName, error: data };
    }
  } catch (err: any) {
    console.log(`❌ [${envName}] Erro de conexão: ${err.message}`);
    return { ok: false, env: envName, error: err.message };
  }
}

async function run() {
  const sandbox = await testEnvironment('SANDBOX', 'https://api-m.sandbox.paypal.com');
  const live = await testEnvironment('LIVE', 'https://api-m.paypal.com');

  if (live.ok) {
    console.log('\n🎯 RESULTADO: Credenciais pertencem ao ambiente LIVE (PRODUÇÃO).');
  } else if (sandbox.ok) {
    console.log('\n🎯 RESULTADO: Credenciais pertencem ao ambiente SANDBOX (TESTES).');
  } else {
    console.log('\n⚠️ Não foi possível autenticar em nenhum dos ambientes.');
  }
}

run();
