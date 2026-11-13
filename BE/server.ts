import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { env } from './config/env.js';
import {
  apiRateLimiter,
  gatewayRateLimiter,
  loginRateLimiter,
  securityHeaders,
} from './middlewares/security.middleware.js';
import aiRoutes from './routes/ai.routes.js';
import authRoutes from './routes/auth.routes.js';
import billingRoutes from './routes/billing.routes.js';
import blacklistRoutes from './routes/blacklist.routes.js';
import commandsRoutes from './routes/commands.routes.js';
import credentialsRoutes from './routes/credentials.routes.js';
import gatewayRoutes from './routes/gateway.routes.js';
import groupsRoutes from './routes/groups.routes.js';
import instancesRoutes from './routes/instances.routes.js';
import logsRoutes from './routes/logs.routes.js';
import moderationRoutes from './routes/moderation.routes.js';
import presentationsRoutes from './routes/presentations.routes.js';
import superAdminRoutes from './routes/superAdmin.routes.js';
import webhooksRoutes from './routes/webhooks.routes.js';
import workflowsRoutes from './routes/workflows.routes.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(securityHeaders);
  app.use(
    cors({
      origin: env.corsOrigin === '*' ? true : env.corsOrigin,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Healthcheck obrigatório para Railway / Docker
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'NexusWA SaaS Platform',
      uptime: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  // Rotas da API v3 + Rate Limiters
  app.use('/api/auth/login', loginRateLimiter);
  app.use('/api/auth/forgot-password', loginRateLimiter);
  app.use('/api/auth/reset-password', loginRateLimiter);
  app.use('/api', apiRateLimiter);
  app.use('/api/auth', authRoutes);
  app.use('/api/super-admin', superAdminRoutes);
  app.use('/api/instances', instancesRoutes);
  app.use('/api/groups', groupsRoutes);
  app.use('/api/presentations', presentationsRoutes);
  app.use('/api/blacklist', blacklistRoutes);
  app.use('/api/commands', commandsRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/credentials', credentialsRoutes);
  app.use('/api/moderation', moderationRoutes);
  app.use('/api/webhooks', webhooksRoutes);
  app.use('/api/workflows', workflowsRoutes);
  app.use('/api/billing', billingRoutes);
  app.use('/api/logs', logsRoutes);
  app.use('/api/gateway', gatewayRateLimiter, gatewayRoutes);

  // Qualquer rota /api não encontrada retorna JSON 404
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ success: false, error: 'Endpoint da API não encontrado.' });
  });

  // Frontend estático compilado pelo Vite em /public
  const publicDir = path.resolve(process.cwd(), 'public');
  if (fs.existsSync(publicDir)) {
    app.use(express.static(publicDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(publicDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(200).send('NexusWA Backend Online. Frontend ainda não compilado.');
      }
    });
  }

  // Error Handler global
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = Number(err?.status) || 500;
    console.error('[HTTP Error]', err?.message || err);
    const safeError =
      status >= 500 && env.nodeEnv === 'production'
        ? 'Erro interno no servidor.'
        : err?.message || 'Erro interno no servidor.';
    res.status(status).json({
      success: false,
      error: safeError,
    });
  });

  return app;
}
