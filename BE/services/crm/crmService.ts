import { addMinutesUtcSql } from '../../../BD/adapters/SqlDialectHelper.js';
import { NotFoundError, ValidationError } from '../../middlewares/http.middleware.js';
import { crmRepository, type CrmContactRow, type CrmStage } from '../../repositories/crmRepository.js';
import { inboxRepository } from '../../repositories/inboxRepository.js';
import { logService } from '../audit/logService.js';
import { sendQueue } from '../whatsapp/sendQueue.js';
import { sessionManager } from '../whatsapp/sessionManager.js';

export function formatCrmContactDto(row: CrmContactRow) {
  let tags: string[] = [];
  try {
    const parsed = JSON.parse(row.tags_json || '[]');
    if (Array.isArray(parsed)) tags = parsed.map(String);
  } catch {}
  const pausedUntilMs = row.ai_paused_until
    ? Date.parse(
        String(row.ai_paused_until).includes('T')
          ? String(row.ai_paused_until)
          : `${String(row.ai_paused_until).replace(' ', 'T')}Z`
      )
    : 0;
  const aiPausedNow = Number.isFinite(pausedUntilMs) && pausedUntilMs > Date.now();
  return {
    id: row.id,
    contactJid: row.contact_jid,
    phone: row.phone,
    name: row.name || row.phone || row.contact_jid.split('@')[0],
    stage: row.stage,
    assignedUserId: row.assigned_user_id,
    tags,
    notes: row.notes || '',
    aiPausedUntil: row.ai_paused_until,
    aiPausedNow,
    lifetimeValue: Number(row.lifetime_value || 0),
    interactionsCount: Number(row.interactions_count || 0),
    lastInteractionAt: row.last_interaction_at,
    createdAt: row.created_at,
  };
}

class CrmService {
  public async isAiPausedForContact(tenantId: string, contactJid: string): Promise<boolean> {
    const row = await crmRepository.findContactByJid(tenantId, contactJid).catch(() => null);
    if (!row?.ai_paused_until) return false;
    const ms = Date.parse(
      String(row.ai_paused_until).includes('T')
        ? String(row.ai_paused_until)
        : `${String(row.ai_paused_until).replace(' ', 'T')}Z`
    );
    return Number.isFinite(ms) && ms > Date.now();
  }

  public async recordIncomingLeadMessage(params: {
    tenantId: string;
    contactJid: string;
    phone?: string | null;
    name?: string | null;
  }): Promise<void> {
    await crmRepository
      .upsertContactInteraction({
        tenantId: params.tenantId,
        contactJid: params.contactJid,
        phone: params.phone,
        name: params.name,
        stageIfNew: 'NEW',
      })
      .catch(() => {});
  }

  public async pauseAiForHandoff(tenantId: string, contactId: string, pauseMinutes: number) {
    const contact = await crmRepository.findContactById(tenantId, contactId);
    if (!contact) throw new NotFoundError('Contato CRM não encontrado.');
    const until = pauseMinutes > 0 ? addMinutesUtcSql(pauseMinutes) : null;
    await crmRepository.updateContact(tenantId, contact.id, { aiPausedUntil: until });
    const updated = await crmRepository.findContactById(tenantId, contact.id);
    return formatCrmContactDto(updated!);
  }

  public async sendMessageToContact(params: {
    tenantId: string;
    contactId: string;
    text: string;
    pauseAiMinutes: number;
    actorName: string;
  }) {
    const contact = await crmRepository.findContactById(params.tenantId, params.contactId);
    if (!contact) throw new NotFoundError('Contato CRM não encontrado.');

    const resolved = sessionManager.resolveSocketForGroup(params.tenantId, contact.contact_jid);
    if (!resolved) {
      throw new ValidationError('Nenhum chip WhatsApp conectado para enviar mensagem.');
    }

    await sendQueue.sendHumanizedText(resolved.instanceId, resolved.sock, contact.contact_jid, params.text, {
      simulateTyping: true,
    });

    if (params.pauseAiMinutes > 0) {
      await crmRepository.updateContact(params.tenantId, contact.id, {
        aiPausedUntil: addMinutesUtcSql(params.pauseAiMinutes),
        stage: contact.stage === 'NEW' ? ('IN_PROGRESS' as CrmStage) : undefined,
      });
    }

    await inboxRepository
      .insertInboxMessage({
        tenantId: params.tenantId,
        instanceId: resolved.instanceId,
        chatJid: contact.contact_jid,
        senderJid: contact.contact_jid,
        senderName: params.actorName,
        direction: 'OUT',
        isDm: true,
        messageText: params.text,
        readByPanel: true,
      })
      .catch(() => {});

    await logService
      .record({
        tenantId: params.tenantId,
        category: 'system',
        severity: 'action',
        actorName: params.actorName,
        targetName: contact.name || contact.phone || contact.contact_jid,
        title: `Mensagem enviada via CRM para ${contact.name || contact.phone}`,
        actionTaken: 'crm_message_sent',
        details: { contactId: contact.id, pauseAiMinutes: params.pauseAiMinutes },
      })
      .catch(() => {});

    const refreshed = await crmRepository.findContactById(params.tenantId, contact.id);
    return formatCrmContactDto(refreshed!);
  }

  public async getContact360Profile(tenantId: string, contactId: string) {
    const contact = await crmRepository.findContactById(tenantId, contactId);
    if (!contact) throw new NotFoundError('Contato CRM não encontrado.');
    const context = await crmRepository.getMemberGroupsContext(tenantId, contact.contact_jid, contact.phone);
    return {
      contact: formatCrmContactDto(contact),
      ...context,
    };
  }
}

export const crmService = new CrmService();
