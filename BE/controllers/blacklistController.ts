import type { Request, Response } from 'express';
import { z } from 'zod';
import { NotFoundError, ValidationError } from '../middlewares/http.middleware.js';
import { buildCsvDocument } from '../services/audit/csvHelper.js';
import { logService } from '../services/audit/logService.js';
import { blacklistService } from '../services/whatsapp/blacklistService.js';

export const createBlacklistSchema = z
  .object({
    scope: z.enum(['GLOBAL', 'COMMUNITY', 'GROUP']).optional().default('GLOBAL'),
    targetScopeId: z.string().max(120).nullable().optional(),
    entryType: z.enum(['PHONE', 'DDI_BLOCK', 'DDD_BLOCK', 'WHITELIST_EXCEPTION']).optional().default('PHONE'),
    phoneOrDdi: z.string().max(60).optional().default(''),
    lid: z.string().max(120).nullable().optional(),
    reason: z.string().max(400).optional(),
  })
  .refine((d) => Boolean(String(d.phoneOrDdi || '').trim() || String(d.lid || '').trim()), {
    message: 'Informe um número de telefone, código DDI, DDD ou LID.',
  });

class BlacklistController {
  public async list(req: Request, res: Response): Promise<void> {
    const entries = await blacklistService.listEntries(req.effectiveTenantId!);
    res.json({ success: true, entries });
  }

  public async create(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const { scope, targetScopeId, entryType, phoneOrDdi, lid, reason } = req.body as z.infer<
      typeof createBlacklistSchema
    >;

    try {
      const { id } = await blacklistService.addEntry({
        tenantId,
        scope,
        targetScopeId: scope === 'GLOBAL' ? null : targetScopeId || null,
        entryType,
        phoneOrDdi: String(phoneOrDdi || ''),
        lid: lid ? String(lid) : null,
        reason: reason ? String(reason) : undefined,
        addedBy: req.user!.username,
      });

      await logService.record({
        tenantId,
        category: 'blacklist',
        severity: entryType === 'WHITELIST_EXCEPTION' ? 'info' : 'action',
        actorName: req.user!.username,
        targetName: String(phoneOrDdi || lid),
        title:
          entryType === 'WHITELIST_EXCEPTION'
            ? `Exceção adicionada na Whitelist: ${phoneOrDdi}`
            : entryType === 'DDD_BLOCK'
            ? `DDD brasileiro bloqueado: DDD ${String(phoneOrDdi).replace(/\D/g, '').slice(0, 2)}`
            : entryType === 'DDI_BLOCK'
            ? `DDI internacional bloqueado: +${String(phoneOrDdi).replace(/\D/g, '')}`
            : `Número adicionado à Lista Negra: ${phoneOrDdi}`,
        actionTaken: `blacklist_add_${entryType.toLowerCase()}`,
        details: { scope, targetScopeId, reason },
      });

      res.json({ success: true, id });
    } catch (err: any) {
      throw new ValidationError(err?.message || 'Dados inválidos.');
    }
  }

  public async update(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const b = req.body || {};
    let ok = false;
    try {
      ok = await blacklistService.updateEntry(tenantId, String(req.params.id), {
        scope: b.scope,
        targetScopeId: b.scope === 'GLOBAL' ? null : b.targetScopeId,
        entryType: b.entryType,
        phoneOrDdi: b.phoneOrDdi,
        reason: b.reason,
      });
    } catch (err: any) {
      throw new ValidationError(err?.message || 'Erro ao atualizar registro.');
    }
    if (!ok) {
      throw new NotFoundError('Registro não encontrado.');
    }
    res.json({ success: true });
  }

  public async remove(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const removed = await blacklistService.removeEntry(tenantId, String(req.params.id));
    if (!removed) {
      throw new NotFoundError('Registro não encontrado.');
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
  }

  public async exportCsv(req: Request, res: Response): Promise<void> {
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
  }
}

export const blacklistController = new BlacklistController();
