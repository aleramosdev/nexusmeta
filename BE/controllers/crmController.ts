import type { Request, Response } from 'express';
import { NotFoundError } from '../middlewares/http.middleware.js';
import { crmRepository } from '../repositories/crmRepository.js';
import { normalizePhoneDigits } from '../services/billing/vipClubService.js';
import { crmService, formatCrmContactDto } from '../services/crm/crmService.js';

class CrmController {
  public async listContacts(req: Request, res: Response): Promise<void> {
    const rows = await crmRepository.listContacts({
      tenantId: req.effectiveTenantId!,
      stage: req.query.stage ? String(req.query.stage) : 'ALL',
      search: req.query.search ? String(req.query.search) : undefined,
      limit: Number(req.query.limit || 150),
    });
    const contacts = rows.map(formatCrmContactDto);
    const countsByStage: Record<string, number> = {
      NEW: 0,
      IN_PROGRESS: 0,
      NEGOTIATING: 0,
      VIP_CONVERTED: 0,
      ARCHIVED: 0,
    };
    for (const c of contacts) {
      countsByStage[c.stage] = (countsByStage[c.stage] || 0) + 1;
    }
    res.json({ success: true, contacts, countsByStage });
  }

  public async createContact(req: Request, res: Response): Promise<void> {
    const phone = normalizePhoneDigits(req.body.phone);
    const contactJid = `${phone}@s.whatsapp.net`;
    const row = await crmRepository.upsertContactInteraction({
      tenantId: req.effectiveTenantId!,
      contactJid,
      phone,
      name: req.body.name,
      stageIfNew: req.body.stage || 'NEW',
      tags: req.body.tags || [],
    });
    if (req.body.notes || (req.body.tags && req.body.tags.length > 0)) {
      await crmRepository.updateContact(req.effectiveTenantId!, row.id, {
        notes: req.body.notes,
        tags: req.body.tags,
        stage: req.body.stage,
      });
    }
    const fresh = await crmRepository.findContactById(req.effectiveTenantId!, row.id);
    res.status(201).json({ success: true, contact: formatCrmContactDto(fresh || row) });
  }

  public async getContact360(req: Request, res: Response): Promise<void> {
    const profile = await crmService.getContact360Profile(req.effectiveTenantId!, String(req.params.id));
    res.json({ success: true, ...profile });
  }

  public async updateContact(req: Request, res: Response): Promise<void> {
    const ok = await crmRepository.updateContact(req.effectiveTenantId!, String(req.params.id), req.body);
    if (!ok) throw new NotFoundError('Contato CRM não encontrado.');
    const fresh = await crmRepository.findContactById(req.effectiveTenantId!, String(req.params.id));
    res.json({ success: true, contact: fresh ? formatCrmContactDto(fresh) : null });
  }

  public async deleteContact(req: Request, res: Response): Promise<void> {
    const ok = await crmRepository.deleteContact(req.effectiveTenantId!, String(req.params.id));
    if (!ok) throw new NotFoundError('Contato CRM não encontrado.');
    res.json({ success: true });
  }

  public async setHandoffPause(req: Request, res: Response): Promise<void> {
    const contact = await crmService.pauseAiForHandoff(
      req.effectiveTenantId!,
      String(req.params.id),
      Number(req.body.pauseMinutes || 0)
    );
    res.json({ success: true, contact });
  }

  public async sendMessage(req: Request, res: Response): Promise<void> {
    const contact = await crmService.sendMessageToContact({
      tenantId: req.effectiveTenantId!,
      contactId: String(req.params.id),
      text: req.body.text,
      pauseAiMinutes: Number(req.body.pauseAiMinutes ?? 30),
      actorName: req.user?.username || 'Atendente',
    });
    res.json({ success: true, contact });
  }

  public async listQuickReplies(req: Request, res: Response): Promise<void> {
    const rows = await crmRepository.listQuickReplies(req.effectiveTenantId!);
    res.json({
      success: true,
      quickReplies: rows.map((r) => ({
        id: r.id,
        shortcut: r.shortcut,
        title: r.title,
        messageText: r.message_text,
        category: r.category,
      })),
    });
  }

  public async createQuickReply(req: Request, res: Response): Promise<void> {
    const id = await crmRepository.createQuickReply({
      tenantId: req.effectiveTenantId!,
      ...req.body,
    });
    res.status(201).json({ success: true, id });
  }

  public async deleteQuickReply(req: Request, res: Response): Promise<void> {
    const ok = await crmRepository.deleteQuickReply(req.effectiveTenantId!, String(req.params.id));
    if (!ok) throw new NotFoundError('Resposta rápida não encontrada.');
    res.json({ success: true });
  }
}

export const crmController = new CrmController();
