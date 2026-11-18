import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../../BD/connection.js';
import { createDefaultGroupConfig, DEFAULT_TEMPLATES } from '../../config/defaults.js';
import type { GroupConfig } from '../../types/index.js';
import { formatNowInTimezone } from '../../utils/timezone.js';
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
  if (!raw || typeof raw !== 'object') return base;
  const legacyIntroArray = Array.isArray(raw.requireIntroFields) ? raw.requireIntroFields.map(String) : null;
  const normalizedWelcomeFields = Array.isArray(raw.welcomeRequiredFields)
    ? raw.welcomeRequiredFields.map(String)
    : legacyIntroArray && legacyIntroArray.length > 0
      ? legacyIntroArray
      : base.welcomeRequiredFields;
  const normalizedRequireIntro =
    typeof raw.requireIntroFields === 'boolean'
      ? raw.requireIntroFields
      : legacyIntroArray
        ? legacyIntroArray.length > 0
        : base.requireIntroFields;

  return {
    ...base,
    ...raw,
    adminOnlyCommands: Boolean(raw.adminOnlyCommands),
    blockImage: Boolean(raw.blockImage),
    autoSendHistoryOnJoin: raw.autoSendHistoryOnJoin !== false,
    requireIntroFields: normalizedRequireIntro,
    welcomeRequiredFields: normalizedWelcomeFields,
    linkWhitelist: Array.isArray(raw.linkWhitelist) ? raw.linkWhitelist.map(String) : base.linkWhitelist,
    bannedWords: Array.isArray(raw.bannedWords) ? raw.bannedWords.map(String) : base.bannedWords,
    blockedDdis: Array.isArray(raw.blockedDdis) ? raw.blockedDdis.map(String) : base.blockedDdis,
    aiKeywords: Array.isArray(raw.aiKeywords) ? raw.aiKeywords.map(String) : base.aiKeywords,
    welcomeCard: {
      ...base.welcomeCard!,
      ...(raw.welcomeCard || {}),
    },
    templates: {
      ...DEFAULT_TEMPLATES,
      ...(raw.templates || {}),
    },
    extraProtections: {
      ...base.extraProtections,
      ...(raw.extraProtections || {}),
      authorizedPromoters: Array.isArray(raw.extraProtections?.authorizedPromoters)
        ? raw.extraProtections.authorizedPromoters.map(String)
        : base.extraProtections.authorizedPromoters,
    },
    x9: {
      ...base.x9,
      ...(raw.x9 || {}),
    },
    greeting: {
      ...base.greeting,
      ...(raw.greeting || {}),
    },
    autoResponse: {
      ...base.autoResponse,
      ...(raw.autoResponse || {}),
    },
    autoSticker: {
      ...base.autoSticker,
      ...(raw.autoSticker || {}),
    },
    autoDownload: {
      ...base.autoDownload,
      ...(raw.autoDownload || {}),
    },
    inactivity: {
      ...base.inactivity,
      ...(raw.inactivity || {}),
    },
    leveling: {
      ...base.leveling,
      ...(raw.leveling || {}),
    },
    economy: {
      ...base.economy,
      ...(raw.economy || {}),
      modules: {
        ...base.economy.modules,
        ...(raw.economy?.modules || {}),
      },
      customShopItems: Array.isArray(raw.economy?.customShopItems)
        ? raw.economy.customShopItems
        : base.economy.customShopItems,
    },
    fun: {
      ...base.fun,
      ...(raw.fun || {}),
      disabledGameSlugs: Array.isArray(raw.fun?.disabledGameSlugs) ? raw.fun.disabledGameSlugs : [],
    },
    groupRental: {
      ...base.groupRental,
      ...(raw.groupRental || {}),
    },
    disabledCommandKeys: Array.isArray(raw.disabledCommandKeys) ? raw.disabledCommandKeys : [],
    disabledModules: Array.isArray(raw.disabledModules) ? raw.disabledModules : [],
    commandOverrides:
      raw.commandOverrides && typeof raw.commandOverrides === 'object' ? raw.commandOverrides : {},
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

export function extractMentionUser(jid?: string | null): string {
  if (!jid) return '';
  return String(jid).trim().split('@')[0].split(':')[0].replace(/[^\dA-Za-z._-]/g, '');
}

export function normalizeMentionJid(jid?: string | null): string {
  if (!jid) return '';
  const raw = String(jid).trim();
  if (!raw) return '';
  const [userPart, domainPart] = raw.split('@');
  const cleanUser = (userPart || '').split(':')[0].trim();
  if (!cleanUser) return '';
  const domain = (domainPart || 's.whatsapp.net').trim().toLowerCase();
  if (domain === 'g.us' || domain === 'lid' || domain === 's.whatsapp.net') {
    return `${cleanUser}@${domain}`;
  }
  return `${cleanUser}@s.whatsapp.net`;
}

export function formatMentionTag(jid?: string | null, fallback = '@membro'): string {
  const user = extractMentionUser(jid);
  return user ? `@${user}` : fallback;
}

export function renderGroupTemplate(
  template: string,
  vars: {
    mentionTag?: string;
    senderJid?: string;
    name?: string;
    phone?: string;
    groupJid?: string;
    groupName?: string;
    communityName?: string;
    totalMinutes?: number;
    remainingMinutes?: number;
    openTime?: string;
    closeTime?: string;
    args?: string;
    timezone?: string;
    rulesText?: string;
    participantsCount?: number;
  }
): string {
  let out = template || '';
  const totalStr = vars.totalMinutes !== undefined ? formatMinutesHuman(vars.totalMinutes) : '120 min';
  const remStr =
    vars.remainingMinutes !== undefined ? formatMinutesHuman(Math.max(1, vars.remainingMinutes)) : totalStr;
  const clock = formatNowInTimezone(vars.timezone || 'America/Sao_Paulo');
  const effectiveMentionTag =
    vars.mentionTag || (vars.senderJid ? formatMentionTag(vars.senderJid, vars.name || '@membro') : vars.name || '@membro');
  const effectiveGroupName = vars.groupName || 'Grupo';
  const effectiveCommName = vars.communityName || effectiveGroupName || 'Comunidade';

  out = out
    .replace(/\{mencao\}/gi, effectiveMentionTag)
    .replace(/\{mention\}/gi, effectiveMentionTag)
    .replace(/\{nome\}/gi, vars.name || 'Membro')
    .replace(/\{usuario\}/gi, vars.name || 'Membro')
    .replace(/\{numero\}/gi, vars.phone || extractMentionUser(vars.senderJid) || '')
    .replace(/\{telefone\}/gi, vars.phone || extractMentionUser(vars.senderJid) || '')
    .replace(/@\{grupo\}/gi, vars.groupJid ? `@${vars.groupJid}` : `@${effectiveGroupName}`)
    .replace(/\{mencao_grupo\}/gi, vars.groupJid ? `@${vars.groupJid}` : `@${effectiveGroupName}`)
    .replace(/\{grupo\}/gi, effectiveGroupName)
    .replace(/\{nome_grupo\}/gi, effectiveGroupName)
    .replace(/\{comunidade\}/gi, effectiveCommName)
    .replace(/\{prazo\}/gi, totalStr)
    .replace(/\{minutos\}/gi, vars.totalMinutes !== undefined ? String(vars.totalMinutes) : totalStr)
    .replace(/\{tempo\}/gi, totalStr)
    .replace(/\{restante\}/gi, remStr)
    .replace(/\{minutos_restantes\}/gi, remStr)
    .replace(/\{regras\}/gi, vars.rulesText || 'Consulte a descrição oficial do grupo (*!regras*)')
    .replace(/\{total_membros\}/gi, vars.participantsCount !== undefined ? String(vars.participantsCount) : '')
    .replace(/\{abertura\}/gi, vars.openTime || '07:00')
    .replace(/\{fechamento\}/gi, vars.closeTime || '23:00')
    .replace(/\{args\}/gi, vars.args || '')
    .replace(/\{hora\}/gi, clock.timeHHMM)
    .replace(/\{data\}/gi, clock.dateBR);
  return out;
}

export async function getGroupAdminJids(sock: any, groupJid: string): Promise<string[]> {
  try {
    const meta = await sock.groupMetadata(groupJid);
    return (meta?.participants || [])
      .filter((p: any) => p.admin === 'admin' || p.admin === 'superadmin')
      .map((p: any) => normalizeMentionJid(p.id))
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

export async function persistGroupInviteLink(params: {
  tenantId?: string | null;
  groupJid: string;
  inviteCode: string | null;
  inviteUrl: string | null;
  reason?: string;
  autoRotateHours?: number;
}): Promise<void> {
  const hours = Math.max(0, Number(params.autoRotateHours || 0));
  const nextRotateAt = hours > 0 ? new Date(Date.now() + hours * 3600_000) : null;
  const where = params.tenantId ? 'tenant_id = ? AND group_jid = ?' : 'group_jid = ?';
  const args: any[] = [
    params.inviteCode,
    params.inviteUrl,
    nextRotateAt,
    params.reason ? params.reason.slice(0, 250) : null,
  ];
  if (params.tenantId) args.push(params.tenantId);
  args.push(params.groupJid);

  await exec(
    `UPDATE whatsapp_groups
     SET invite_code = COALESCE(?, invite_code),
         invite_url = COALESCE(?, invite_url),
         invite_rotated_at = NOW(),
         invite_next_rotate_at = COALESCE(?, invite_next_rotate_at),
         invite_last_reason = COALESCE(?, invite_last_reason)
     WHERE ${where}`,
    args
  ).catch(() => {});
}

export async function rotateGroupInviteLink(params: {
  tenantId: string;
  instanceId: string;
  sock: any;
  groupJid: string;
  groupName?: string;
  globalAdminGroupJid?: string | null;
  autoRotateHours?: number;
  reason: string;
  notifyStaff?: boolean;
}): Promise<{ ok: boolean; inviteCode: string | null; inviteUrl: string | null; error?: string }> {
  if (!params.sock || typeof params.sock.groupRevokeInvite !== 'function') {
    return { ok: false, inviteCode: null, inviteUrl: null, error: 'Sessão indisponível para revogar link.' };
  }
  try {
    const code = await params.sock.groupRevokeInvite(params.groupJid);
    const cleanCode = code ? String(code) : null;
    const inviteUrl = cleanCode ? `https://chat.whatsapp.com/${cleanCode}` : null;
    const group = await getGroupRecord(params.tenantId, params.groupJid).catch(() => null);
    const hours =
      params.autoRotateHours !== undefined
        ? params.autoRotateHours
        : Number(group?.config.inviteAutoRotateHours || 0);

    await persistGroupInviteLink({
      tenantId: params.tenantId,
      groupJid: params.groupJid,
      inviteCode: cleanCode,
      inviteUrl,
      reason: params.reason,
      autoRotateHours: hours,
    });

    if (params.notifyStaff && group) {
      await notifyCommunityStaff({
        tenantId: params.tenantId,
        instanceId: params.instanceId,
        sock: params.sock,
        group,
        globalAdminGroupJid: params.globalAdminGroupJid || null,
        text: `[LINK-RESET 0-TOKEN] *Link do grupo redefinido automaticamente*\nGrupo: *${params.groupName || group.name}*\nMotivo: ${params.reason}\nNovo link: ${inviteUrl || '(atualizado)'}`,
      });
    }

    return { ok: true, inviteCode: cleanCode, inviteUrl };
  } catch (err: any) {
    return {
      ok: false,
      inviteCode: null,
      inviteUrl: null,
      error: err?.message || 'Erro ao revogar link do grupo.',
    };
  }
}

/**
 * Revoga e regenera em lote os links de convite dos grupos/comunidades informados com jitter anti-ban e persistencia 0-token.
 */
export async function revokeInviteLinksBatch(params: {
  targets: BulkRevokeTarget[];
  resolveSocket: (
    groupJid: string,
    preferredInstanceId?: string | null
  ) => { instanceId: string; sock: any } | null;
  delayMs?: number;
  tenantId?: string;
  reason?: string;
}): Promise<BulkRevokeResultItem[]> {
  const results: BulkRevokeResultItem[] = [];
  const baseDelay =
    params.delayMs !== undefined
      ? params.delayMs
      : process.env.NODE_ENV === 'test'
      ? 0
      : 1800;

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
      const cleanCode = code ? String(code) : null;
      const inviteUrl = cleanCode ? `https://chat.whatsapp.com/${cleanCode}` : undefined;
      await persistGroupInviteLink({
        tenantId: params.tenantId,
        groupJid: t.groupJid,
        inviteCode: cleanCode,
        inviteUrl: inviteUrl || null,
        reason: params.reason || 'Redefinição manual / em lote (0 tokens)',
      });
      results.push({
        groupId,
        groupJid: t.groupJid,
        name: t.name,
        ok: true,
        inviteUrl,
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

    if (baseDelay > 0 && i < params.targets.length - 1) {
      const waitMs =
        params.delayMs !== undefined || process.env.NODE_ENV === 'test'
          ? baseDelay
          : baseDelay + Math.floor(Math.random() * 1400);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }

  return results;
}
