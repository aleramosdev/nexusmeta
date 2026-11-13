import http from 'node:http';
import { env } from './config/env.js';
import { testConnection } from '../BD/connection.js';
import { runMigrations } from '../BD/migrate.js';
import { createApp } from './server.js';
import { billingScheduler } from './services/billing/billingScheduler.js';
import { workflowEngine } from './services/automation/workflowEngine.js';
import { groupScheduler } from './services/whatsapp/groupScheduler.js';
import { sessionManager } from './services/whatsapp/sessionManager.js';

async function bootstrap(): Promise<void> {
  console.log('======================================================');
  console.log('  NexusWA SaaS Platform - OpenWA + BotTS + Gege IA    ');
  console.log('======================================================');

  const app = createApp();
  const server = http.createServer(app);

  // Sobe o servidor HTTP antes ou imediatamente para responder /api/health no Railway
  await new Promise<void>((resolve) => {
    server.listen(env.port, '0.0.0.0', () => {
      console.log(`[HTTP] Servidor escutando na porta ${env.port} (${env.nodeEnv})`);
      resolve();
    });
  });

  const dbOk = await testConnection();
  if (!dbOk) {
    console.error('[DATABASE] Não foi possível conectar ao MySQL na inicialização. Verifique as variáveis de ambiente.');
  } else {
    await runMigrations();

    // Inicia schedulers e restaura sessões WhatsApp conectadas
    billingScheduler.start();
    groupScheduler.start(sessionManager.resolveSocketForGroup, () =>
      sessionManager.reconcileAllPendingJoinRequests()
    );
    workflowEngine.startCronWatchdog();
    await sessionManager.bootstrapConnectedInstances();
  }

  const shutdown = (signal: string) => {
    console.log(`[SYSTEM] Recebido sinal ${signal}, encerrando com segurança...`);
    groupScheduler.stop();
    billingScheduler.stop();
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  console.error('[BOOTSTRAP FATAL]', err);
  process.exit(1);
});
