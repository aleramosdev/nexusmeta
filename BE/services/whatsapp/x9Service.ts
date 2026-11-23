import { logService } from '../audit/logService.js';
import { type GroupRecord, notifyStaffMovement } from './groupHelper.js';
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
 * no grupo (promoções, rebaixamentos, fixações, troca de link, aprovações),
 * emitindo alertas no painel em tempo real e no Grupo de ADMs (Staff) com links diretos.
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
    globalAdminGroupJid?: string | null;
  }): Promise<void> {
    const { instanceId, sock, group, msgId, actorJid, globalAdminGroupJid } = params;
    const x9 = group.config.x9;
    const staffWantsX9 =
      group.config.staffNotifications?.enabled !== false &&
      group.config.staffNotifications?.onX9Events !== false &&
      Boolean(group.adminGroupJid || globalAdminGroupJid);
    const shouldBroadcastInGroup = Boolean(x9?.enabled && x9.notifyDeleted);
    if (!shouldBroadcastInGroup && !staffWantsX9) return;

    const cached = this.msgCache.get(msgId);
    if (!cached || cached.groupJid !== group.groupJid) return;

    const targetJid = actorJid || cached.senderJid;
    const mentionTag = `@${targetJid.split('@')[0].split(':')[0]}`;
    const preview = cached.text
      ? `"${cached.text.slice(0, 350)}"`
      : `[${cached.mediaType || 'mídia'}]`;

    if (shouldBroadcastInGroup) {
      await sendQueue.sendHumanizedText(
        instanceId,
        sock,
        group.groupJid,
        `🕵️ *[MODO X9 — Mensagem Apagada]*\nAutor: ${mentionTag} (${cached.senderName})\nConteúdo: ${preview}`,
        { mentions: [targetJid], simulateTyping: false }
      );
    }

    await logService
      .record({
        tenantId: group.tenantId,
        instanceId,
        category: 'security',
        severity: 'info',
        groupJid: group.groupJid,
        groupName: group.name,
        actorJid: targetJid,
        actorName: cached.senderName,
        title: `Mensagem apagada em ${group.name} por ${cached.senderName}`,
        actionTaken: 'x9_message_deleted',
        details: { preview: cached.text ? cached.text.slice(0, 300) : `[${cached.mediaType || 'mídia'}]` },
      })
      .catch(() => {});

    if (staffWantsX9) {
      await notifyStaffMovement({
        tenantId: group.tenantId,
        instanceId,
        sock,
        group,
        globalAdminGroupJid,
        category: 'x9_event',
        actionTitle: 'Mensagem Apagada (X9)',
        actorName: cached.senderName,
        actorJid: targetJid,
        details: 'Uma mensagem enviada no grupo foi apagada.',
        excerpt: cached.text || `[${cached.mediaType || 'mídia'}]`,
      }).catch(() => {});
    }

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
    globalAdminGroupJid?: string | null;
  }): Promise<void> {
    const { instanceId, sock, group, msgId, senderJid, senderName, newText, globalAdminGroupJid } = params;
    const x9 = group.config.x9;
    const staffWantsX9 =
      group.config.staffNotifications?.enabled !== false &&
      group.config.staffNotifications?.onX9Events !== false &&
      Boolean(group.adminGroupJid || globalAdminGroupJid);
    const shouldBroadcastInGroup = Boolean(x9?.enabled && x9.notifyEdited);
    if (!shouldBroadcastInGroup && !staffWantsX9) return;

    const cached = this.msgCache.get(msgId);
    const mentionTag = `@${senderJid.split('@')[0].split(':')[0]}`;
    const oldText = cached?.text ? `"${cached.text.slice(0, 250)}"` : '(desconhecido)';

    if (shouldBroadcastInGroup) {
      await sendQueue.sendHumanizedText(
        instanceId,
        sock,
        group.groupJid,
        `🕵️ *[MODO X9 — Mensagem Editada]*\nAutor: ${mentionTag} (${senderName})\nAntes: ${oldText}\nDepois: "${newText.slice(0, 250)}"`,
        { mentions: [senderJid], simulateTyping: false }
      );
    }

    await logService
      .record({
        tenantId: group.tenantId,
        instanceId,
        category: 'security',
        severity: 'info',
        groupJid: group.groupJid,
        groupName: group.name,
        actorJid: senderJid,
        actorName: senderName,
        title: `Mensagem editada em ${group.name} por ${senderName}`,
        actionTaken: 'x9_message_edited',
        details: { before: cached?.text?.slice(0, 250) || null, after: newText.slice(0, 250) },
      })
      .catch(() => {});

    if (staffWantsX9) {
      await notifyStaffMovement({
        tenantId: group.tenantId,
        instanceId,
        sock,
        group,
        globalAdminGroupJid,
        category: 'x9_event',
        actionTitle: 'Mensagem Editada (X9)',
        actorName: senderName,
        actorJid: senderJid,
        details: `Antes: ${oldText} → Depois: "${newText.slice(0, 200)}"`,
      }).catch(() => {});
    }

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
    globalAdminGroupJid?: string | null;
  }): Promise<void> {
    const { instanceId, sock, group, action, participants, actorJid, globalAdminGroupJid } = params;
    const x9 = group.config.x9;
    const staffWantsX9 =
      group.config.staffNotifications?.enabled !== false &&
      group.config.staffNotifications?.onX9Events !== false &&
      Boolean(group.adminGroupJid || globalAdminGroupJid);
    const shouldBroadcastInGroup =
      Boolean(x9?.enabled) &&
      ((action === 'promote' && Boolean(x9?.notifyPromoted)) ||
        (action === 'demote' && Boolean(x9?.notifyDemoted)));
    if (!shouldBroadcastInGroup && !staffWantsX9) return;

    const mentions = [...participants, ...(actorJid ? [actorJid] : [])];
    const targetList = participants.map((p) => `@${p.split('@')[0].split(':')[0]}`).join(', ');
    const actorTag = actorJid ? ` por @${actorJid.split('@')[0].split(':')[0]}` : '';
    const label = action === 'promote' ? 'Promovido(a) a Admin' : 'Rebaixado(a) de Admin';

    if (shouldBroadcastInGroup) {
      await sendQueue.sendHumanizedText(
        instanceId,
        sock,
        group.groupJid,
        `🕵️ *[MODO X9 — ${label}]*\nAlvo: ${targetList}${actorTag}`,
        { mentions, simulateTyping: false }
      );
    }

    await logService
      .record({
        tenantId: group.tenantId,
        instanceId,
        category: 'security',
        severity: 'warn',
        groupJid: group.groupJid,
        groupName: group.name,
        actorJid: actorJid || null,
        targetJid: participants[0] || null,
        title: `${label} em ${group.name}: ${targetList}`,
        actionTaken: action === 'promote' ? 'x9_admin_promoted' : 'x9_admin_demoted',
        details: { participants, actorJid },
      })
      .catch(() => {});

    if (staffWantsX9) {
      await notifyStaffMovement({
        tenantId: group.tenantId,
        instanceId,
        sock,
        group,
        globalAdminGroupJid,
        category: 'x9_event',
        actionTitle: `${label} (X9)`,
        actorJid: actorJid || null,
        targetJid: participants[0] || null,
        details: `${label}: ${targetList}${actorTag}`,
      }).catch(() => {});
    }
  }

  public async onGroupEvent(params: {
    instanceId: string;
    sock: any;
    group: GroupRecord;
    eventType: 'link_changed' | 'pinned' | 'join_approved' | 'join_rejected';
    detail: string;
    mentions?: string[];
    actorJid?: string | null;
    globalAdminGroupJid?: string | null;
  }): Promise<void> {
    const { instanceId, sock, group, eventType, detail, mentions, actorJid, globalAdminGroupJid } = params;
    const x9 = group.config.x9;
    const staffWantsX9 =
      group.config.staffNotifications?.enabled !== false &&
      group.config.staffNotifications?.onX9Events !== false &&
      Boolean(group.adminGroupJid || globalAdminGroupJid);
    const shouldBroadcastInGroup =
      Boolean(x9?.enabled) &&
      ((eventType === 'link_changed' && Boolean(x9?.notifyLinkChanged)) ||
        (eventType === 'pinned' && Boolean(x9?.notifyPinned)) ||
        ((eventType === 'join_approved' || eventType === 'join_rejected') && Boolean(x9?.notifyJoinApproval)));
    if (!shouldBroadcastInGroup && !staffWantsX9) return;

    if (shouldBroadcastInGroup) {
      await sendQueue.sendHumanizedText(
        instanceId,
        sock,
        group.groupJid,
        `🕵️ *[MODO X9]* ${detail}`,
        { mentions: mentions || [], simulateTyping: false }
      );
    }

    const titleMap: Record<typeof eventType, string> = {
      link_changed: 'Link de Convite Alterado',
      pinned: 'Mensagem Fixada/Desafixada',
      join_approved: 'Solicitação de Entrada Aprovada',
      join_rejected: 'Solicitação de Entrada Recusada',
    };

    await logService
      .record({
        tenantId: group.tenantId,
        instanceId,
        category: 'group_ops',
        severity: eventType === 'link_changed' ? 'warn' : 'info',
        groupJid: group.groupJid,
        groupName: group.name,
        actorJid: actorJid || mentions?.[0] || null,
        title: `${titleMap[eventType]} em ${group.name}`,
        actionTaken: `x9_${eventType}`,
        details: { detail },
      })
      .catch(() => {});

    if (staffWantsX9) {
      await notifyStaffMovement({
        tenantId: group.tenantId,
        instanceId,
        sock,
        group,
        globalAdminGroupJid,
        category: 'x9_event',
        actionTitle: titleMap[eventType],
        actorJid: actorJid || mentions?.[0] || null,
        details: detail,
      }).catch(() => {});
    }
  }
}

export const x9Service = new X9Service();
