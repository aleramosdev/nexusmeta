import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { closePool, testConnection } from '../BD/connection.js';
import { runMigrations } from '../BD/migrate.js';
import { env } from './config/env.js';
import { createApp } from './server.js';
import { logger } from './services/audit/logger.js';
import { workflowEngine } from './services/automation/workflowEngine.js';
import { billingScheduler } from './services/billing/billingScheduler.js';
import { groupScheduler } from './services/whatsapp/groupScheduler.js';
import { pdfFinderService } from './services/whatsapp/pdfFinderService.js';
import { sessionManager } from './services/whatsapp/sessionManager.js';

const LIBSIGNAL_NOISE_PATTERNS = [
  'Closing session:',
  'Closing open session in favor of incoming prekey bundle',
  'Decrypted message with closed session',
  'Removing old closed session',
  'Failed to decrypt message with any known session',
  'SessionEntry',
  'Skipping message with old counter',
];

function installLibsignalConsoleFilter(): void {
  const wrap =
    (orig: (...args: any[]) => void) =>
    (...args: any[]) => {
      if (args.length === 0) return;
      // Suprime linhas totalmente em branco ou só whitespace/newlines (ex: libsignal console.info('\n'))
      if (args.every((a) => a === undefined || a === null || (typeof a === 'string' && a.trim() === ''))) {
        return;
      }
      const first = typeof args[0] === 'string' ? args[0] : '';
      if (first && LIBSIGNAL_NOISE_PATTERNS.some((p) => first.includes(p))) {
        return;
      }
      if (
        args.some(
          (a) =>
            a &&
            typeof a === 'object' &&
            (a.constructor?.name === 'SessionEntry' ||
              ('_chains' in a && 'registrationId' in a && 'currentRatchet' in a))
        )
      ) {
        return;
      }
      orig(...args);
    };
  console.info = wrap(console.info.bind(console));
  console.log = wrap(console.log.bind(console));
  console.warn = wrap(console.warn.bind(console));
  console.error = wrap(console.error.bind(console));
}

async function bootstrap(): Promise<void> {
  installLibsignalConsoleFilter();

  logger.info(
    {
      host: env.host,
      port: env.port,
      httpsEnabled: env.httpsEnabled,
      httpsPort: env.httpsEnabled ? env.httpsPort : undefined,
      nodeEnv: env.nodeEnv,
      usingDefaultSecrets: env.usingDefaultSecrets,
    },
    'Inicializando NexusWA SaaS Platform'
  );

  if (env.usingDefaultSecrets && env.nodeEnv === 'production') {
    logger.warn(
      'JWT_SECRET ou ENCRYPTION_KEY está usando valor padrão em produção. Configure segredos fortes no ambiente.'
    );
  }

  const app = createApp();
  const httpServer = http.createServer(app);
  let httpsServer: https.Server | null = null;

  // Sobe o servidor HTTP imediatamente para responder /api/health no Railway/Docker
  await new Promise<void>((resolve) => {
    httpServer.listen(env.port, env.host, () => {
      logger.info({ host: env.host, port: env.port, nodeEnv: env.nodeEnv }, '[HTTP] Servidor escutando');
      resolve();
    });
  });

  // Servidor HTTPS nativo opcional com TLS >= 1.2 quando certificado é fornecido
  if (env.httpsEnabled) {
    if (!env.tlsKeyPath || !env.tlsCertPath || !fs.existsSync(env.tlsKeyPath) || !fs.existsSync(env.tlsCertPath)) {
      logger.error(
        { tlsKeyPath: env.tlsKeyPath, tlsCertPath: env.tlsCertPath },
        '[HTTPS] HTTPS_ENABLED=true, mas TLS_KEY_PATH ou TLS_CERT_PATH não foram encontrados. Servidor HTTPS ignorado.'
      );
    } else {
      const tlsOptions: https.ServerOptions = {
        key: fs.readFileSync(env.tlsKeyPath),
        cert: fs.readFileSync(env.tlsCertPath),
        ...(env.tlsCaPath && fs.existsSync(env.tlsCaPath) ? { ca: fs.readFileSync(env.tlsCaPath) } : {}),
        minVersion: 'TLSv1.2',
      };
      httpsServer = https.createServer(tlsOptions, app);
      await new Promise<void>((resolve) => {
        httpsServer!.listen(env.httpsPort, env.host, () => {
          logger.info(
            { host: env.host, port: env.httpsPort, minVersion: 'TLSv1.2', forceHttps: env.forceHttps },
            '[HTTPS/TLS] Servidor seguro escutando'
          );
          resolve();
        });
      });
    }
  }

  const dbOk = await testConnection();
  if (!dbOk) {
    logger.error('[DATABASE] Não foi possível conectar ao MySQL na inicialização. Verifique as variáveis de ambiente.');
  } else {
    await runMigrations();

    // Inicia schedulers e restaura sessões WhatsApp conectadas
    billingScheduler.start();
    groupScheduler.start(sessionManager.resolveSocketForGroup, () =>
      sessionManager.reconcileAllPendingJoinRequests()
    );
    workflowEngine.startCronWatchdog();
    await sessionManager.bootstrapConnectedInstances();
    void pdfFinderService.resumeIncompleteDriveSourcesOnStartup().catch(() => {});
  }

  let isShuttingDown = false;
  const closeHttpServer = (srv: http.Server | https.Server | null) =>
    new Promise<void>((resolve) => {
      if (!srv) return resolve();
      srv.close(() => resolve());
    });

  const shutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    logger.info({ signal }, '[SYSTEM] Encerrando serviços e conexões com segurança...');

    const forceTimer = setTimeout(() => {
      logger.warn('[SYSTEM] Timeout no graceful shutdown; encerrando processo.');
      process.exit(0);
    }, 8000);
    if (typeof forceTimer.unref === 'function') forceTimer.unref();

    try {
      groupScheduler.stop();
      billingScheduler.stop();
      workflowEngine.stopCronWatchdog();
      sessionManager.shutdownAll();

      await Promise.allSettled([closeHttpServer(httpServer), closeHttpServer(httpsServer)]);
      await closePool().catch(() => {});
      clearTimeout(forceTimer);
      logger.info('[SYSTEM] Encerramento limpo concluído.');
      process.exit(0);
    } catch (err: any) {
      logger.error({ err: err?.message || err }, '[SYSTEM] Erro durante graceful shutdown');
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
}

bootstrap().catch((err) => {
  logger.fatal({ err: err?.message || err, stack: err?.stack }, '[BOOTSTRAP FATAL]');
  process.exit(1);
});
