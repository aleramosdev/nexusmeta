import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { getDbHealthMetrics } from '../BD/connection.js';
import { env } from './config/env.js';
import { secretsManager } from './config/secretsManager.js';
import { circuitBreakerRegistry } from './shared/resilience/httpResilience.js';
import { oauthController } from './controllers/oauthController.js';
import { requireAuth } from './middlewares/auth.middleware.js';
import {
  asyncHandler,
  compressionMiddleware,
  globalErrorHandler,
  requestContextMiddleware,
} from './middlewares/http.middleware.js';
import {
  aiRateLimiter,
  apiRateLimiter,
  buildCorsOptions,
  gatewayRateLimiter,
  loginRateLimiter,
  oauthRateLimiter,
  passwordResetRateLimiter,
  sanitizeRequestPayload,
  securityHeaders,
  twoFactorRateLimiter,
} from './middlewares/security.middleware.js';
import aiRoutes from './routes/ai.routes.js';
import analyticsRoutes from './routes/analytics.routes.js';
import authRoutes from './routes/auth.routes.js';
import billingRoutes from './routes/billing.routes.js';
import blacklistRoutes from './routes/blacklist.routes.js';
import commandsRoutes from './routes/commands.routes.js';
import communityEngagementRoutes from './routes/communityEngagement.routes.js';
import credentialsRoutes from './routes/credentials.routes.js';
import crmRoutes from './routes/crm.routes.js';
import gatewayRoutes from './routes/gateway.routes.js';
import groupModulesRoutes, { publicGamesRouter } from './routes/groupModules.routes.js';
import groupsRoutes from './routes/groups.routes.js';
import growthPostsRoutes, { publicShortLinkRouter } from './routes/growthPosts.routes.js';
import instancesRoutes from './routes/instances.routes.js';
import logsRoutes from './routes/logs.routes.js';
import mcpAssistantRoutes from './routes/mcpAssistant.routes.js';
import miniAppRoutes, { publicMiniAppRouter } from './routes/miniapp.routes.js';
import moderationRoutes from './routes/moderation.routes.js';
import modulesRoutes from './routes/modules.routes.js';
import nexusMindRoutes from './routes/nexusMind.routes.js';
import oauthRoutes from './routes/oauth.routes.js';
import omnichannelRoutes from './routes/omnichannel.routes.js';
import overviewRoutes from './routes/overview.routes.js';
import postsRoutes from './routes/posts.routes.js';
import presentationsRoutes from './routes/presentations.routes.js';
import superAdminRoutes from './routes/superAdmin.routes.js';
import vipClubRoutes, { publicVipClubRouter } from './routes/vipClub.routes.js';
import webhooksRoutes from './routes/webhooks.routes.js';
import workflowsRoutes from './routes/workflows.routes.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('etag', false);
  app.set('trust proxy', 1);

  // 1. Correlação Request-Id + AsyncLocalStorage + Telemetria HTTP
  app.use(requestContextMiddleware);

  // 2. Redirecionamento opcional HTTP -> HTTPS (mantendo /api/health acessível para probes internos)
  if (env.httpsEnabled && env.forceHttps) {
    app.use((req: Request, res: Response, next) => {
      const forwardedProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
      if (req.secure || forwardedProto === 'https' || req.path === '/api/health') {
        next();
        return;
      }
      const rawHost = String(req.headers.host || 'localhost').replace(/[^\w.\-:[\]]/g, '');
      const hostname = rawHost.split(':')[0] || 'localhost';
      const portSuffix = env.httpsPort === 443 ? '' : `:${env.httpsPort}`;
      res.redirect(301, `https://${hostname}${portSuffix}${req.originalUrl}`);
    });
  }

  // 3. Headers de Segurança (CSP, HSTS condicional, COOP/CORP, nosniff) + CORS estrito + Gzip
  app.use(securityHeaders);
  const corsOptions = buildCorsOptions();
  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));
  app.use(compressionMiddleware);

  // 4. Parser dedicado para upload de mídias de postagens (20MB) + Parser global seguro (2MB) anti-DoS
  app.use(['/api/posts/media', '/api/v1/posts/media'], express.json({ limit: '20mb' }));
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));
  app.use(sanitizeRequestPayload);

  // 5. Healthchecks (público enxuto para Railway/Docker + diagnóstico autenticado)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      status: 'ok',
      service: 'nexuswa-backend',
      version: '2.0',
      timestamp: new Date().toISOString(),
    });
  });

  app.get(
    '/api/health/deep',
    requireAuth,
    asyncHandler(async (_req: Request, res: Response) => {
      const db = await getDbHealthMetrics();
      const mem = process.memoryUsage();
      res.status(db.mainOk ? 200 : 503).json({
        ok: db.mainOk,
        status: db.mainOk ? 'UP' : 'DEGRADED',
        db,
        circuits: circuitBreakerRegistry.snapshot(),
        secrets: secretsManager.getStatusSummary(),
        tls: {
          httpsEnabled: env.httpsEnabled,
          forceHttps: env.forceHttps,
          httpsPort: env.httpsEnabled ? env.httpsPort : null,
        },
        runtime: {
          nodeVersion: process.version,
          uptimeSeconds: Math.round(process.uptime()),
          rssMb: Math.round(mem.rss / 1024 / 1024),
          heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
        },
        timestamp: new Date().toISOString(),
      });
    })
  );

  // 6. Discovery OAuth 2.0 / OpenID Connect
  app.get('/.well-known/openid-configuration', (req, res) => oauthController.openIdConfig(req, res));
  app.get('/.well-known/oauth-authorization-server', (req, res) => oauthController.openIdConfig(req, res));

  // 7. Router versionado da API (/api e /api/v1 compartilham o mesmo pipeline MVC e Rate Limiters)
  const apiRouter = express.Router();

  // Garante que respostas da API nunca fiquem presas em cache HTTP 304 no navegador após sincronizações
  apiRouter.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  apiRouter.use('/auth/login', loginRateLimiter);
  apiRouter.use('/auth/2fa', twoFactorRateLimiter);
  apiRouter.use('/auth/forgot-password', passwordResetRateLimiter);
  apiRouter.use('/auth/reset-password', passwordResetRateLimiter);
  apiRouter.use('/auth/oauth', oauthRateLimiter);
  apiRouter.use('/oauth', oauthRateLimiter);
  apiRouter.use('/ai', aiRateLimiter);
  apiRouter.use(apiRateLimiter);

  apiRouter.use('/auth', authRoutes);
  apiRouter.use('/oauth', oauthRoutes);
  apiRouter.use('/overview', overviewRoutes);
  apiRouter.use('/super-admin', superAdminRoutes);
  apiRouter.use('/instances', instancesRoutes);
  apiRouter.use('/groups', groupsRoutes);
  apiRouter.use('/presentations', presentationsRoutes);
  apiRouter.use('/blacklist', blacklistRoutes);
  apiRouter.use('/commands', commandsRoutes);
  apiRouter.use('/ai', aiRoutes);
  apiRouter.use('/credentials', credentialsRoutes);
  apiRouter.use('/moderation', moderationRoutes);
  apiRouter.use('/webhooks', webhooksRoutes);
  apiRouter.use('/workflows', workflowsRoutes);
  apiRouter.use('/posts', postsRoutes);
  apiRouter.use('/billing', billingRoutes);
  apiRouter.use('/logs', logsRoutes);
  apiRouter.use('/modules', groupModulesRoutes);
  apiRouter.use('/system-modules', modulesRoutes);
  apiRouter.use('/miniapp', miniAppRoutes);
  apiRouter.use('/mcp-assistant', mcpAssistantRoutes);
  apiRouter.use('/vip-club', vipClubRoutes);
  apiRouter.use('/growth-posts', growthPostsRoutes);
  apiRouter.use('/crm', crmRoutes);
  apiRouter.use('/omnichannel', omnichannelRoutes);
  apiRouter.use('/nexus-mind', nexusMindRoutes);
  apiRouter.use('/engagement', communityEngagementRoutes);
  apiRouter.use('/analytics', analyticsRoutes);
  apiRouter.use('/gateway', gatewayRateLimiter, gatewayRoutes);

  apiRouter.all('*', (_req, res) => {
    res.status(404).json({ success: false, code: 'NOT_FOUND', error: 'Endpoint da API não encontrado.' });
  });

  app.use('/api/v1', apiRouter);
  app.use('/api', apiRouter);

  // Páginas públicas interativas (Games WebApp, Mini-App, Clube VIP Checkout & Links Rastreados /r/:code)
  app.use('/games', publicGamesRouter);
  app.use('/miniapp', publicMiniAppRouter);
  app.use('/vip', publicVipClubRouter);
  app.use('/r', publicShortLinkRouter);

  // Rotas públicas de SEO & PWA (manifest, Service Worker, robots.txt e sitemap.xml)
  const publicDir = path.resolve(process.cwd(), 'public');
  const fePublicDir = path.resolve(process.cwd(), 'FE', 'public');
  const resolveStaticAsset = (filename: string): string | null => {
    const prodPath = path.join(publicDir, filename);
    if (fs.existsSync(prodPath)) return prodPath;
    const devPath = path.join(fePublicDir, filename);
    if (fs.existsSync(devPath)) return devPath;
    return null;
  };

  app.get('/manifest.webmanifest', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    const file = resolveStaticAsset('manifest.webmanifest');
    if (file) {
      res.sendFile(file);
      return;
    }
    res.json({
      name: 'NexusWA — Automação, Moderação e IA para Comunidades WhatsApp',
      short_name: 'NexusWA',
      start_url: '/?tab=overview&source=pwa',
      scope: '/',
      display: 'standalone',
      background_color: '#090d16',
      theme_color: '#10b981',
      icons: [
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    });
  });

  app.get('/sw.js', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Service-Worker-Allowed', '/');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const file = resolveStaticAsset('sw.js');
    if (file) {
      res.sendFile(file);
      return;
    }
    res.send('self.addEventListener("install",()=>self.skipWaiting());self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));');
  });

  app.get('/robots.txt', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    const base = String(env.publicAppUrl || 'http://localhost:3000').replace(/\/+$/, '');
    res.send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /api/',
        'Disallow: /oauth/',
        `Sitemap: ${base}/sitemap.xml`,
      ].join('\n')
    );
  });

  app.get('/sitemap.xml', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    const base = String(env.publicAppUrl || 'http://localhost:3000').replace(/\/+$/, '');
    const tabs = [
      'overview',
      'multichip',
      'ai',
      'groups',
      'posts',
      'commands',
      'reviews',
      'workflows',
      'webhooks',
      'logs',
      'billing',
      'faq',
    ];
    const lastmod = new Date().toISOString().slice(0, 10);
    const urlsXml = [
      `  <url><loc>${base}/</loc><lastmod>${lastmod}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>`,
      ...tabs.map(
        (t) =>
          `  <url><loc>${base}/?tab=${t}</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>${t === 'faq' ? '0.9' : '0.8'}</priority></url>`
      ),
    ].join('\n');
    res.send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsXml}\n</urlset>`
    );
  });

  // Frontend estático compilado pelo Vite em /public (com injeção dinâmica de URL pública nas tags OG/Canonical do index.html)
  if (fs.existsSync(publicDir)) {
    const sendRenderedIndex = (req: Request, res: Response) => {
      const indexFile = path.join(publicDir, 'index.html');
      if (!fs.existsSync(indexFile)) {
        res.status(200).send('NexusWA Backend Online. Frontend ainda não compilado.');
        return;
      }
      const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
      const proto = forwardedProto || req.protocol || 'https';
      const fallbackBase = `${proto}://${req.get('host') || `localhost:${env.port}`}`;
      const base = String(env.publicAppUrl || fallbackBase).replace(/\/+$/, '');
      const rawHtml = fs.readFileSync(indexFile, 'utf8');
      const rendered = rawHtml
        .replace(/content="\/icons\/icon-512\.png"/g, `content="${base}/icons/icon-512.png"`)
        .replace(
          /<link rel="canonical" href="\/"\s*\/>/,
          `<link rel="canonical" href="${base}/" />\n    <meta property="og:url" content="${base}/" />`
        );
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(rendered);
    };

    app.get('/', sendRenderedIndex);
    app.use(express.static(publicDir, { index: false }));
    app.get('*', sendRenderedIndex);
  }

  // Error Handler global centralizado (trata 413 PayloadTooLarge, 400 MalformedJSON, AppError, etc.)
  app.use(globalErrorHandler);

  return app;
}
