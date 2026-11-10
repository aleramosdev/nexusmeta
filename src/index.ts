import dotenv from 'dotenv';
import { createServer } from './server.js';
import { storage } from './services/storage.js';
import { whatsapp } from './services/whatsapp.js';
import { testConnection } from './database/connection.js';
import { runMigrations } from './database/migrate.js';
import { BlacklistManager } from './services/blacklistManager.js';
import { billingSchedulerService } from './services/billingScheduler.service.js';
import { abandonedCheckoutService } from './services/abandonedCheckout.service.js';
import { chipWarmupEngine } from './services/chipWarmupEngine.service.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const AUTH_DIR = path.resolve(__dirname, '../auth_info_baileys');

async function main() {
  // Inicializacao do Banco de Dados MySQL e Migracoes de Seguranca
  try {
    const dbOk = await testConnection();
    if (dbOk) {
      await runMigrations();
      await storage.restoreFromDatabase();
      await BlacklistManager.initFromDatabase();
      billingSchedulerService.startScheduler();
      abandonedCheckoutService.startFunnelScheduler();
      chipWarmupEngine.startEngine();
    } else {
      console.warn('[DATABASE] Aviso: Nao foi possivel conectar ao MySQL. Verifique as credenciais no .env.');
    }
  } catch (dbErr: any) {
    console.error('[DATABASE] Falha ao inicializar banco de dados MySQL:', dbErr?.message || dbErr);
  }

  const config = storage.getConfig();
  const port = process.env.PORT ? parseInt(process.env.PORT, 10) : config.server.port || 3000;

  const app = createServer();

  const server = app.listen(port, '0.0.0.0', () => {
    console.log('\n======================================================');
    console.log('WhatsApp Auto-Publisher - Auditoria Semantica de Regras por IA');
    console.log(`Painel de Controle: http://localhost:${port}`);
    console.log('======================================================\n');
  });

  const credsFile = path.join(AUTH_DIR, 'creds.json');
  if (fs.existsSync(credsFile)) {
    console.log('[WhatsApp] Sessao existente identificada (creds.json). Reconectando...');
    whatsapp.connect().catch((err) => {
      console.error('[WhatsApp] Falha ao restabelecer sessao automaticamente:', err);
    });
  } else {
    console.log('[WhatsApp] Nenhuma sessao ativa com credenciais salvas. Acesse o painel web para escanear o QR Code.');
  }

  const shutdown = async () => {
    console.log('\n[Servidor] Encerrando com seguranca...');
    billingSchedulerService.stopScheduler();
    abandonedCheckoutService.stopFunnelScheduler();
    chipWarmupEngine.stopEngine();
    server.close(() => {
      console.log('[Servidor] Encerrado.');
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Erro fatal ao iniciar aplicacao:', err);
  process.exit(1);
});
