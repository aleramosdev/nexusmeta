import type { GroupRecord } from './groupHelper.js';
import { sendQueue } from './sendQueue.js';

interface CachedMessage {
  groupJid: string;
  senderJid: string;
  senderName: string;
  text: string;
  mediaType: string;
  cachedAt: number;
}

/**
 * Modo X9: monitora mensagens apagadas, editadas e eventos administrativos
 * no grupo (promoções, rebaixamentos, fixações, troca de link, aprovações).
 */
class X9Service {
  private readonly msgCache = new Map<string, CachedMessage>();

  public cacheMessage(msgId: string, entry: Omit<CachedMessage, 'cachedAt'>): void {
    if (!msgId) return;
    if (this.msgCache.size >= 3000) {
      let count = 0;
      for (const k of this.msgCache.keys()) {
        this.msgCache.delete(k);
        if (++count >= 500) break;
      }
    }
    this.msgCache.set(msgId, { ...entry, cachedAt: Date.now() });
  }

  public getCachedMessage(msgId: string): CachedMessage | undefined {
    return this.msgCache.get(msgId);
  }

  public async onMessageDeleted(params: {
    instanceId: string;
    sock: any;
    group: GroupRecord;
    msgId: string;
    actorJid?: string;
  }): Promise<void> {
    const { instanceId, sock, group, msgId, actorJid } = params;
    const x9 = group.config.x9;
    if (!x9?.enabled || !x9.notifyDeleted) return;

    const cached = this.msgCache.get(msgId);
    if (!cached || cached.groupJid !== group.groupJid) return;

    const targetJid = actorJid || cached.senderJid;
    const mentionTag = `@${targetJid.split('@')[0].split(':')[0]}`;
    const preview = cached.text
      ? `"${cached.text.slice(0, 350)}"`
      : `[${cached.mediaType || 'mídia'}]`;

    await sendQueue.sendHumanizedText(
      instanceId,
      sock,
      group.groupJid,
      `🕵️ *[MODO X9 — Mensagem Apagada]*\nAutor: ${mentionTag} (${cached.senderName})\nConteúdo: ${preview}`,
      { mentions: [targetJid], simulateTyping: false }
    );
    this.msgCache.delete(msgId);
  }

  public async onMessageEdited(params: {
    instanceId: string;
    sock: any;
    group: GroupRecord;
    msgId: string;
    senderJid: string;
    senderName: string;
    newText: string;
  }): Promise<void> {
    const { instanceId, sock, group, msgId, senderJid, senderName, newText } = params;
    const x9 = group.config.x9;
    if (!x9?.enabled || !x9.notifyEdited) return;

    const cached = this.msgCache.get(msgId);
    const mentionTag = `@${senderJid.split('@')[0].split(':')[0]}`;
    const oldText = cached?.text ? `"${cached.text.slice(0, 250)}"` : '(desconhecido)';

    await sendQueue.sendHumanizedText(
      instanceId,
      sock,
      group.groupJid,
      `🕵️ *[MODO X9 — Mensagem Editada]*\nAutor: ${mentionTag} (${senderName})\nAntes: ${oldText}\nDepois: "${newText.slice(0, 250)}"`,
      { mentions: [senderJid], simulateTyping: false }
    );

    if (cached) {
      cached.text = newText;
    }
  }

  public async onParticipantRoleChange(params: {
    instanceId: string;
    sock: any;
    group: GroupRecord;
    action: 'promote' | 'demote';
    participants: string[];
    actorJid?: string;
  }): Promise<void> {
    const { instanceId, sock, group, action, participants, actorJid } = params;
    const x9 = group.config.x9;
    if (!x9?.enabled) return;
    if (action === 'promote' && !x9.notifyPromoted) return;
    if (action === 'demote' && !x9.notifyDemoted) return;

    const mentions = [...participants, ...(actorJid ? [actorJid] : [])];
    const targetList = participants.map((p) => `@${p.split('@')[0].split(':')[0]}`).join(', ');
    const actorTag = actorJid ? ` por @${actorJid.split('@')[0].split(':')[0]}` : '';
    const label = action === 'promote' ? 'Promovido(a) a Admin' : 'Rebaixado(a) de Admin';

    await sendQueue.sendHumanizedText(
      instanceId,
      sock,
      group.groupJid,
      `🕵️ *[MODO X9 — ${label}]*\nAlvo: ${targetList}${actorTag}`,
      { mentions, simulateTyping: false }
    );
  }

  public async onGroupEvent(params: {
    instanceId: string;
    sock: any;
    group: GroupRecord;
    eventType: 'link_changed' | 'pinned' | 'join_approved' | 'join_rejected';
    detail: string;
    mentions?: string[];
  }): Promise<void> {
    const { instanceId, sock, group, eventType, detail, mentions } = params;
    const x9 = group.config.x9;
    if (!x9?.enabled) return;
    if (eventType === 'link_changed' && !x9.notifyLinkChanged) return;
    if (eventType === 'pinned' && !x9.notifyPinned) return;
    if ((eventType === 'join_approved' || eventType === 'join_rejected') && !x9.notifyJoinApproval) return;

    await sendQueue.sendHumanizedText(
      instanceId,
      sock,
      group.groupJid,
      `🕵️ *[MODO X9]* ${detail}`,
      { mentions: mentions || [], simulateTyping: false }
    );
  }
}

export const x9Service = new X9Service();
