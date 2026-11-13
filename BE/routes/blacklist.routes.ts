import { Router } from 'express';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { buildCsvDocument } from '../services/audit/csvHelper.js';
import { logService } from '../services/audit/logService.js';
import { blacklistService } from '../services/whatsapp/blacklistService.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  try {
    const entries = await blacklistService.listEntries(req.effectiveTenantId!);
    res.json({ success: true, entries });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const { scope, targetScopeId, entryType, phoneOrDdi, lid, reason } = req.body || {};

    if (!phoneOrDdi &&!lid) {
      res.status(400).json({ success: false, error: 'Informe um número de telefone, código DDI ou LID.' });
      return;
    }

    const validType =
      entryType === 'DDI_BLOCK' || entryType === 'WHITELIST_EXCEPTION' ? entryType : 'PHONE';
    const validScope = scope === 'COMMUNITY' || scope === 'GROUP' ? scope : 'GLOBAL';

    const { id } = await blacklistService.addEntry({
      tenantId,
      scope: validScope,
      targetScopeId: validScope === 'GLOBAL' ? null : targetScopeId || null,
      entryType: validType,
      phoneOrDdi: String(phoneOrDdi || ''),
      lid: lid ? String(lid) : null,
      reason: reason ? String(reason) : undefined,
      addedBy: req.user!.username,
    });

    await logService.record({
      tenantId,
      category: 'blacklist',
      severity: validType === 'WHITELIST_EXCEPTION' ? 'info' : 'action',
      actorName: req.user!.username,
      targetName: String(phoneOrDdi || lid),
      title:
        validType === 'WHITELIST_EXCEPTION'
          ? `Exceção adicionada na Whitelist: ${phoneOrDdi}`
          : validType === 'DDI_BLOCK'
          ? `DDI internacional bloqueado: +${String(phoneOrDdi).replace(/\D/g, '')}`
          : `Número adicionado à Lista Negra: ${phoneOrDdi}`,
      actionTaken: `blacklist_add_${validType.toLowerCase()}`,
      details: { scope: validScope, targetScopeId, reason },
    });

    res.json({ success: true, id });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message });
  }
});

router.patch('/:id', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const b = req.body || {};
    const ok = await blacklistService.updateEntry(tenantId, req.params.id, {
      scope: b.scope,
      targetScopeId: b.scope === 'GLOBAL' ? null : b.targetScopeId,
      entryType: b.entryType,
      phoneOrDdi: b.phoneOrDdi,
      reason: b.reason,
    });
    if (!ok) {
      res.status(404).json({ success: false, error: 'Registro não encontrado.' });
      return;
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message });
  }
});

router.delete('/:id', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const removed = await blacklistService.removeEntry(tenantId, req.params.id);
    if (!removed) {
      res.status(404).json({ success: false, error: 'Registro não encontrado.' });
      return;
    }

    await logService.record({
      tenantId,
      category: 'blacklist',
      severity: 'info',
      actorName: req.user!.username,
      title: `Registro removido da Lista Negra / Whitelist (${req.params.id})`,
      actionTaken: 'blacklist_removed',
    });

    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.get('/export.csv', async (req, res) => {
  try {
    const entries = await blacklistService.listEntries(req.effectiveTenantId!);
    const csv = buildCsvDocument(
      ['Escopo', 'Tipo', 'Número / DDI', 'Motivo', 'Adicionado Por', 'Criado Em'],
      entries.map((e: any) => [
        e.scope,
        e.entryType,
        e.phoneOrDdi,
        e.reason || '',
        e.addedBy || '',
        e.createdAt ? new Date(e.createdAt).toLocaleString('pt-BR') : '',
      ])
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="nexuswa_blacklist_whitelist.csv"');
    res.send(csv);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

export default router;
