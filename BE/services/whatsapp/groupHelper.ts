import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../../BD/connection.js';
import { createDefaultGroupConfig, DEFAULT_TEMPLATES } from '../../config/defaults.js';
import type { GroupConfig } from '../../types/index.js';
import { cleanJidDigits, jidResolver } from './jidResolver.js';
import { sendQueue } from './sendQueue.js';

export interface GroupRecord {
  id: string;
  tenantId: string;
  groupJid: string;
  communityId: string | null;
  communityName: string | null;
  adminGroupJid: string | null;
  name: string;
  description: string;
  participantsCount: number;
  assignedInstanceId: string | null;
  botIsAdmin: boolean;
  config: GroupConfig;
  lastNightState: 'open' | 'closed' | null;
}

export function mergeGroupConfig(raw: any): GroupConfig {
  const base = createDefaultGroupConfig();
  if (!raw || typeof raw!== 'object') return base;
  return {
    ...base,
    ...raw,
    templates: {
      ...DEFAULT_TEMPLATES,
      ...(raw.templates || {}),
    },
  };
}

export async function getGroupRecord(tenantId: string, groupJid: string): Promise<GroupRecord | null> {
  const rows = await query<any>(
    `SELECT g.*, c.name AS community_name, c.admin_group_jid AS community_admin_group_jid
     FROM whatsapp_groups g
     LEFT JOIN communities c ON g.community_id = c.id
     WHERE g.tenant_id = ? AND g.group_jid = ? LIMIT 1`,
    [tenantId, groupJid]
  );
  if (!rows.length) return null;
  const r = rows[0];
  let parsedCfg: any = {};
  try {
    parsedCfg = JSON.parse(r.config_json || '{}');
  } catch {}

  return {
    id: r.id,
    tenantId: r.tenant_id,
    groupJid: r.group_jid,
    communityId: r.community_id || null,
    communityName: r.community_name || null,
    adminGroupJid: r.admin_group_jid_override || r.community_admin_group_jid || null,
    name: r.name,
    description: r.description || '',
    participantsCount: Number(r.participants_count || 0),
    assignedInstanceId: r.assigned_instance_id || null,
    botIsAdmin: Boolean(r.bot_is_admin),
    config: mergeGroupConfig(parsedCfg),
    lastNightState: r.last_night_state || null,
  };
}

export function formatMinutesHuman(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h}h ${m}min` : `${h}h`;
}

export function renderGroupTemplate(
  template: string,
  vars: {
    mentionTag?: string;
    name?: string;
    phone?: string;
    groupName?: string;
    communityName?: string;
    totalMinutes?: number;
    remainingMinutes?: number;
    openTime?: string;
    closeTime?: string;
    args?: string;
  }
): string {
  let out = template || '';
  const totalStr = vars.totalMinutes !== undefined ? formatMinutesHuman(vars.totalMinutes) : '';
  const remStr = vars.remainingMinutes !== undefined ? formatMinutesHuman(Math.max(1, vars.remainingMinutes)) : '';
  const nowHora = new Date().toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  });
  out = out
    .replace(/\{mencao\}/gi, vars.mentionTag || vars.name || '@membro')
    .replace(/\{nome\}/gi, vars.name || 'Membro')
    .replace(/\{numero\}/gi, vars.phone || '')
    .replace(/\{grupo\}/gi, vars.groupName || 'Grupo')
    .replace(/\{comunidade\}/gi, vars.communityName || vars.groupName || 'Comunidade')
    .replace(/\{prazo\}/gi, totalStr)
    .replace(/\{restante\}/gi, remStr)
    .replace(/\{abertura\}/gi, vars.openTime || '07:00')
    .replace(/\{fechamento\}/gi, vars.closeTime || '23:00')
    .replace(/\{args\}/gi, vars.args || '')
    .replace(/\{hora\}/gi, nowHora);
  return out;
}

export async function getGroupAdminJids(sock: any, groupJid: string): Promise<string[]> {
  try {
    const meta = await sock.groupMetadata(groupJid);
    return (meta?.participants || [])
      .filter((p: any) => p.admin === 'admin' || p.admin === 'superadmin')
      .map((p: any) => p.id)
      .filter(Boolean);
  } catch {
    return [];
  }
}

export async function isSenderGroupAdmin(tenantId: string, sock: any, groupJid: string, senderJid: string): Promise<boolean> {
  try {
    const meta = await sock.groupMetadata(groupJid);
    const senderDigits = cleanJidDigits(senderJid);
    const resolved = await jidResolver.resolve(tenantId, senderJid);
    const resolvedDigits = resolved.phoneNumber || senderDigits;

    for (const p of meta?.participants || []) {
      const pIsAdmin = p.admin === 'admin' || p.admin === 'superadmin';
      if (!pIsAdmin) continue;
      if (p.id === senderJid || p.id === resolved.lid || p.id === resolved.phoneJid) return true;
      const pDigits = cleanJidDigits(p.id);
      const pPhoneDigits = p.phoneNumber ? String(p.phoneNumber).replace(/\D/g, '') : '';
      if (
        (senderDigits && (pDigits === senderDigits || pPhoneDigits === senderDigits)) ||
        (resolvedDigits && (pDigits === resolvedDigits || pPhoneDigits === resolvedDigits))
      ) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export async function notifyCommunityStaff(params: {
  tenantId: string;
  instanceId: string;
  sock: any;
  group: GroupRecord | null;
  globalAdminGroupJid?: string | null;
  text: string;
}): Promise<boolean> {
  const targetAdminGroup = params.group?.adminGroupJid || params.globalAdminGroupJid;
  if (!targetAdminGroup ||!params.sock) return false;
  try {
    await sendQueue.sendHumanizedText(params.instanceId, params.sock, targetAdminGroup, params.text, {
      simulateTyping: true,
    });
    return true;
  } catch {
    return false;
  }
}

export async function recordMemoryMessage(params: {
  tenantId: string;
  groupJid: string;
  senderJid?: string | null;
  senderName?: string | null;
  role: 'user' | 'model' | 'system';
  text: string;
}): Promise<void> {
  try {
    await exec(
      `INSERT INTO ai_chat_memory (id, tenant_id, group_jid, sender_jid, sender_name, role, message_text)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        uuidv4(),
        params.tenantId,
        params.groupJid,
        params.senderJid || null,
        params.senderName || null,
        params.role,
        params.text.slice(0, 4000),
      ]
    );
  } catch {}
}

export interface BulkRevokeTarget {
  id?: string;
  groupJid: string;
  name: string;
  assignedInstanceId?: string | null;
  botIsAdmin?: boolean;
}

export interface BulkRevokeResultItem {
  groupId: string;
  groupJid: string;
  name: string;
  ok: boolean;
  inviteUrl?: string;
  error?: string;
}

/**
 * Revoga e regenera em lote os links de convite dos grupos/comunidades informados.
 */
export async function revokeInviteLinksBatch(params: {
  targets: BulkRevokeTarget[];
  resolveSocket: (
    groupJid: string,
    preferredInstanceId?: string | null
  ) => { instanceId: string; sock: any } | null;
  delayMs?: number;
}): Promise<BulkRevokeResultItem[]> {
  const results: BulkRevokeResultItem[] = [];
  const delayMs = params.delayMs ?? 150;

  for (let i = 0; i < params.targets.length; i++) {
    const t = params.targets[i];
    const groupId = t.id || t.groupJid;

    if (t.botIsAdmin === false) {
      results.push({
        groupId,
        groupJid: t.groupJid,
        name: t.name,
        ok: false,
        error: 'Bot não é administrador deste grupo.',
      });
      continue;
    }

    const conn = params.resolveSocket(t.groupJid, t.assignedInstanceId);
    if (!conn?.sock || typeof conn.sock.groupRevokeInvite !== 'function') {
      results.push({
        groupId,
        groupJid: t.groupJid,
        name: t.name,
        ok: false,
        error: 'Nenhum chip conectado com suporte a revogação de convite.',
      });
      continue;
    }

    try {
      const code = await conn.sock.groupRevokeInvite(t.groupJid);
      results.push({
        groupId,
        groupJid: t.groupJid,
        name: t.name,
        ok: true,
        inviteUrl: code ? `https://chat.whatsapp.com/${code}` : undefined,
      });
    } catch (err: any) {
      results.push({
        groupId,
        groupJid: t.groupJid,
        name: t.name,
        ok: false,
        error: err?.message || 'Não foi possível revogar o link (verifique se o bot é admin).',
      });
    }

    if (delayMs > 0 && i < params.targets.length - 1) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }

  return results;
}
