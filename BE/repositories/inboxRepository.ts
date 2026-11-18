import { v4 as uuidv4 } from 'uuid';
import { toSqlUtcDate } from '../../BD/adapters/SqlDialectHelper.js';
import type { UnitOfWorkClient } from '../../BD/ports/DatabaseAdapter.js';
import { BaseRepository } from './baseRepository.js';

export interface PanelInboxMessageRow {
  id: string;
  tenant_id: string;
  instance_id: string | null;
  chat_jid: string;
  sender_jid: string;
  sender_name: string | null;
  group_jid: string | null;
  group_name: string | null;
  direction: 'IN' | 'OUT';
  is_dm: boolean | number;
  message_text: string;
  quoted_bot_text: string | null;
  wa_message_id: string | null;
  read_by_panel: boolean | number;
  replied_at: string | null;
  created_at: string;
}

export class InboxRepository extends BaseRepository {
  // === Group Rentals & History ===
  public async findGroupRental(
    tenantId: string,
    groupJid: string,
    tx?: UnitOfWorkClient
  ): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT * FROM group_rentals WHERE tenant_id = ? AND group_jid = ? LIMIT 1`,
      [tenantId, groupJid],
      tx
    );
  }

  public async renewGroupRentalTx(params: {
    tenantId: string;
    groupJid: string;
    groupName?: string | null;
    paymentId?: string | null;
    provider?: string;
    amount: number;
    daysAdded: number;
    renewedBy?: string | null;
  }): Promise<{ previousExpiresAt: string | null; newExpiresAt: string; historyId: string }> {
    return await this.transaction(async (tx) => {
      const existing = await this.findGroupRental(params.tenantId, params.groupJid, tx);
      const prevExpStr = existing?.expires_at ? toSqlUtcDate(new Date(existing.expires_at)) : null;
      const baseMs =
        existing?.expires_at && new Date(existing.expires_at).getTime() > Date.now()
          ? new Date(existing.expires_at).getTime()
          : Date.now();
      const newExpDate = new Date(baseMs + Math.max(1, params.daysAdded) * 86_400_000);
      const newExpStr = toSqlUtcDate(newExpDate);

      if (existing) {
        await this.run(
          `UPDATE group_rentals
           SET expires_at = ?, status = 'active', last_payment_id = COALESCE(?, last_payment_id), notified_expiring = 0
           WHERE id = ?`,
          [newExpStr, params.paymentId || null, existing.id],
          tx
        );
      } else {
        await this.run(
          `INSERT INTO group_rentals (id, tenant_id, group_jid, expires_at, status, last_payment_id, notified_expiring)
           VALUES (?, ?, ?, ?, 'active', ?, 0)`,
          [uuidv4(), params.tenantId, params.groupJid, newExpStr, params.paymentId || null],
          tx
        );
      }

      const historyId = uuidv4();
      await this.run(
        `INSERT INTO group_rental_history (
          id, tenant_id, group_jid, group_name, payment_id, provider, amount, days_added,
          previous_expires_at, new_expires_at, renewed_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          historyId,
          params.tenantId,
          params.groupJid,
          params.groupName ? params.groupName.slice(0, 250) : null,
          params.paymentId || null,
          params.provider || 'mercadopago',
          Number(params.amount || 0),
          Math.max(1, params.daysAdded),
          prevExpStr,
          newExpStr,
          params.renewedBy ? params.renewedBy.slice(0, 115) : null,
        ],
        tx
      );

      return { previousExpiresAt: prevExpStr, newExpiresAt: newExpStr, historyId };
    });
  }

  public async listRentalsNeedingAttention(): Promise<{
    expiringSoon: any[];
    newlyExpired: any[];
  }> {
    const nowUtc = this.nowUtc();
    const inOneDayUtc = this.addHoursUtc(24);
    const expiringSoon = await this.findAll<any>(
      `SELECT r.*, g.name AS group_name, g.assigned_instance_id
       FROM group_rentals r
       LEFT JOIN whatsapp_groups g ON g.tenant_id = r.tenant_id AND g.group_jid = r.group_jid
       WHERE r.status = 'active' AND r.notified_expiring = 0 AND r.expires_at > ? AND r.expires_at <= ?`,
      [nowUtc, inOneDayUtc]
    );
    const newlyExpired = await this.findAll<any>(
      `SELECT r.*, g.name AS group_name, g.assigned_instance_id
       FROM group_rentals r
       LEFT JOIN whatsapp_groups g ON g.tenant_id = r.tenant_id AND g.group_jid = r.group_jid
       WHERE r.status = 'active' AND r.expires_at <= ?`,
      [nowUtc]
    );
    return { expiringSoon, newlyExpired };
  }

  public async markRentalExpiringNotified(id: string): Promise<void> {
    await this.run(`UPDATE group_rentals SET notified_expiring = 1 WHERE id = ?`, [id]);
  }

  public async markRentalExpired(id: string): Promise<void> {
    await this.run(`UPDATE group_rentals SET status = 'expired' WHERE id = ?`, [id]);
  }

  public async listGroupRentalHistory(
    tenantId: string,
    groupJid?: string | null,
    limit = 40
  ): Promise<any[]> {
    if (groupJid) {
      return await this.findAll<any>(
        `SELECT * FROM group_rental_history
         WHERE tenant_id = ? AND group_jid = ?
         ORDER BY created_at DESC LIMIT ?`,
        [tenantId, groupJid, limit]
      );
    }
    return await this.findAll<any>(
      `SELECT * FROM group_rental_history
       WHERE tenant_id = ?
       ORDER BY created_at DESC LIMIT ?`,
      [tenantId, limit]
    );
  }

  // === Panel Inbox Messages ===
  public async insertInboxMessage(params: {
    tenantId: string;
    instanceId?: string | null;
    chatJid: string;
    senderJid: string;
    senderName?: string | null;
    groupJid?: string | null;
    groupName?: string | null;
    direction?: 'IN' | 'OUT';
    isDm: boolean;
    messageText: string;
    quotedBotText?: string | null;
    waMessageId?: string | null;
    readByPanel?: boolean;
  }): Promise<string> {
    const id = uuidv4();
    await this.run(
      `INSERT INTO panel_inbox_messages (
        id, tenant_id, instance_id, chat_jid, sender_jid, sender_name,
        group_jid, group_name, direction, is_dm, message_text, quoted_bot_text,
        wa_message_id, read_by_panel
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        params.tenantId,
        params.instanceId || null,
        params.chatJid,
        params.senderJid,
        params.senderName ? params.senderName.slice(0, 175) : null,
        params.groupJid || null,
        params.groupName ? params.groupName.slice(0, 250) : null,
        params.direction || 'IN',
        params.isDm ? 1 : 0,
        params.messageText.slice(0, 4000),
        params.quotedBotText ? params.quotedBotText.slice(0, 1000) : null,
        params.waMessageId ? params.waMessageId.slice(0, 155) : null,
        params.readByPanel ? 1 : 0,
      ]
    );
    return id;
  }

  public async listInboxMessages(
    tenantId: string,
    opts?: { unreadOnly?: boolean; direction?: 'IN' | 'OUT'; limit?: number }
  ): Promise<PanelInboxMessageRow[]> {
    const wheres = ['tenant_id = ?'];
    const params: any[] = [tenantId];
    if (opts?.unreadOnly) {
      wheres.push('read_by_panel = 0');
    }
    if (opts?.direction) {
      wheres.push('direction = ?');
      params.push(opts.direction);
    }
    params.push(Math.min(200, Math.max(1, opts?.limit ?? 80)));
    return await this.findAll<PanelInboxMessageRow>(
      `SELECT * FROM panel_inbox_messages
       WHERE ${wheres.join(' AND ')}
       ORDER BY created_at DESC LIMIT ?`,
      params
    );
  }

  public async countUnreadInboxMessages(tenantId: string): Promise<number> {
    const row = await this.findOne<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM panel_inbox_messages
       WHERE tenant_id = ? AND direction = 'IN' AND read_by_panel = 0`,
      [tenantId]
    );
    return Number(row?.cnt || 0);
  }

  public async findInboxMessageById(id: string, tenantId: string): Promise<PanelInboxMessageRow | null> {
    return await this.findOne<PanelInboxMessageRow>(
      `SELECT * FROM panel_inbox_messages WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [id, tenantId]
    );
  }

  public async markInboxRead(tenantId: string, ids?: string[]): Promise<void> {
    if (ids && ids.length > 0) {
      const ph = ids.map(() => '?').join(', ');
      await this.run(
        `UPDATE panel_inbox_messages SET read_by_panel = 1 WHERE tenant_id = ? AND id IN (${ph})`,
        [tenantId, ...ids]
      );
      return;
    }
    await this.run(`UPDATE panel_inbox_messages SET read_by_panel = 1 WHERE tenant_id = ?`, [tenantId]);
  }

  public async markInboxReplied(id: string, tenantId: string): Promise<void> {
    await this.run(
      `UPDATE panel_inbox_messages SET read_by_panel = 1, replied_at = ? WHERE id = ? AND tenant_id = ?`,
      [this.nowUtc(), id, tenantId]
    );
  }
}

export const inboxRepository = new InboxRepository();
