import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { buildCsvDocument } from '../services/audit/csvHelper.js';
import { logService } from '../services/audit/logService.js';
import { realtimeHub } from '../services/audit/realtimeHub.js';
import type { LogCategory, LogSeverity } from '../types/index.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  try {
    const tenantFilter =
      req.user!.role === 'SUPER_ADMIN' && req.query.allTenants === 'true'
        ? null
        : req.effectiveTenantId || req.user!.tenantId || null;

    const category = typeof req.query.category === 'string' && req.query.category!== 'all'
      ? (req.query.category as LogCategory)
      : undefined;
    const severity = typeof req.query.severity === 'string' && req.query.severity!== 'all'
      ? (req.query.severity as LogSeverity)
      : undefined;
    const groupJid = typeof req.query.groupJid === 'string' ? req.query.groupJid : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const limit = Math.min(300, Math.max(10, Number(req.query.limit || 120)));
    const offset = Math.max(0, Number(req.query.offset || 0));

    const { logs, total } = await logService.list({
      tenantId: tenantFilter,
      category,
      severity,
      groupJid,
      search,
      limit,
      offset,
    });

    res.json({ success: true, logs, total });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.get('/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const clientId = uuidv4();
  const tenantId = req.effectiveTenantId || req.user!.tenantId || null;

  realtimeHub.subscribe({
    id: clientId,
    tenantId,
    role: req.user!.role,
    res,
  });

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, tenantId })}\n\n`);

  const heartbeat = setInterval(() => {
    try {
      res.write(`event: ping\ndata: ${Date.now()}\n\n`);
    } catch {
      clearInterval(heartbeat);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(heartbeat);
  });
});

router.get('/export.csv', async (req, res) => {
  try {
    const tenantFilter =
      req.user!.role === 'SUPER_ADMIN' && req.query.allTenants === 'true'
        ? null
        : req.effectiveTenantId || req.user!.tenantId || null;
    const { logs } = await logService.list({ tenantId: tenantFilter, limit: 500, offset: 0 });
    const csv = buildCsvDocument(
      ['Data', 'Categoria', 'Severidade', 'Grupo', 'Ator', 'Alvo', 'Título', 'Ação'],
      logs.map((l) => [
        new Date(l.createdAt).toLocaleString('pt-BR'),
        l.category,
        l.severity,
        l.groupName || '',
        l.actorName || '',
        l.targetName || '',
        l.title,
        l.actionTaken || '',
      ])
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="nexuswa_logs_auditoria.csv"');
    res.send(csv);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

export default router;
