import { v4 as uuidv4 } from 'uuid';
import { createDefaultGroupConfig, DEFAULT_TEMPLATES } from '../../config/defaults.js';
import { env } from '../../config/env.js';
import { aiRepository } from '../../repositories/aiRepository.js';
import { groupsRepository } from '../../repositories/groupsRepository.js';
import type { GroupCategory, GroupConfig } from '../../types/index.js';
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
  inviteUrl?: string | null;
  groupCategory?: GroupCategory;
  customTags?: string[];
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
      punishments: {
        ...(base.extraProtections.punishments || {}),
        ...(raw.extraProtections?.punishments || {}),
      },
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
      mysteryBoxes: {
        ...(base.economy.mysteryBoxes || {}),
        ...(raw.economy?.mysteryBoxes || {}),
      },
      emojiGold: {
        ...(base.economy.emojiGold || {}),
        ...(raw.economy?.emojiGold || {}),
      },
      rainControl: {
        ...(base.economy.rainControl || {}),
        ...(raw.economy?.rainControl || {}),
      },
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
    customBotTexts: {
      ...(base.customBotTexts || {}),
      ...(raw.customBotTexts || {}),
    },
    cooldownsConfig: {
      ...(base.cooldownsConfig || { globalSeconds: 0, byCategory: {}, byCommand: {} }),
      ...(raw.cooldownsConfig || {}),
      byCategory: {
        ...(base.cooldownsConfig?.byCategory || {}),
        ...(raw.cooldownsConfig?.byCategory || {}),
      },
      byCommand: {
        ...(base.cooldownsConfig?.byCommand || {}),
        ...(raw.cooldownsConfig?.byCommand || {}),
      },
    },
    disabledCommandKeys: Array.isArray(raw.disabledCommandKeys) ? raw.disabledCommandKeys : [],
    disabledModules: Array.isArray(raw.disabledModules) ? raw.disabledModules : [],
    commandOverrides:
      raw.commandOverrides && typeof raw.commandOverrides === 'object' ? raw.commandOverrides : {},
    groupCategory: raw.groupCategory || base.groupCategory,
    groupCategoryManual: Boolean(raw.groupCategoryManual),
    customTags: Array.isArray(raw.customTags) ? raw.customTags.map(String) : [],
    miniApp: {
      ...base.miniApp!,
      ...(raw.miniApp || {}),
    },
    stickerStyleDefault: raw.stickerStyleDefault || base.stickerStyleDefault,
    allowAiStickerCommandsForMembers: Boolean(raw.allowAiStickerCommandsForMembers),
    aiBehavior: {
      ...base.aiBehavior!,
      ...(raw.aiBehavior || {}),
    },
    entryCaptcha: {
      ...base.entryCaptcha!,
      ...(raw.entryCaptcha || {}),
    },
    antiScam: {
      ...base.antiScam!,
      ...(raw.antiScam || {}),
    },
    nightPreWarningMinutes:
      Number.isFinite(Number(raw.nightPreWarningMinutes))
        ? Math.max(0, Math.min(60, Number(raw.nightPreWarningMinutes)))
        : base.nightPreWarningMinutes,
    dailySummary: {
      ...base.dailySummary!,
      ...(raw.dailySummary || {}),
    },
    nexusMind: {
      ...base.nexusMind!,
      ...(raw.nexusMind || {}),
    },
    voiceReply: {
      ...base.voiceReply!,
      ...(raw.voiceReply || {}),
    },
    staffNotifications: {
      ...base.staffNotifications!,
      ...(raw.staffNotifications || {}),
    },
    studies: {
      ...base.studies!,
      ...(raw.studies || {}),
    },
    pdfAssistant: {
      ...base.pdfAssistant!,
      ...(raw.pdfAssistant || {}),
    },
    topicRedirect: {
      ...base.topicRedirect!,
      ...(raw.topicRedirect || {}),
      rules: Array.isArray(raw.topicRedirect?.rules) ? raw.topicRedirect.rules : base.topicRedirect!.rules,
    },
  };
}

export async function getGroupRecord(tenantId: string, groupJid: string): Promise<GroupRecord | null> {
  const r = await groupsRepository.findGroupWithCommunityByJid(tenantId, groupJid);
  if (!r) return null;
  let parsedCfg: any = {};
  try {
    parsedCfg = JSON.parse(r.config_json || '{}');
  } catch {}
  let customTags: string[] = [];
  try {
    const parsedTags = r.custom_tags_json ? JSON.parse(r.custom_tags_json) : parsedCfg.customTags;
    if (Array.isArray(parsedTags)) customTags = parsedTags.map(String);
  } catch {}

  const cfg = mergeGroupConfig(parsedCfg);
  const effectiveCategory = (r.group_category || cfg.groupCategory || (r.bot_is_admin ? 'admin_managed' : 'member_only')) as GroupCategory;
  cfg.groupCategory = effectiveCategory;
  cfg.customTags = customTags;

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
    inviteUrl: r.invite_url || null,
    groupCategory: effectiveCategory,
    customTags,
    config: cfg,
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

const inviteLookupBackoff = new Map<string, number>();

export type StaffMovementCategory =
  | 'moderation_delete'
  | 'admin_action'
  | 'x9_event'
  | 'member_join_leave';

export interface StaffMovementPayload {
  group: GroupRecord;
  category: StaffMovementCategory;
  actionTitle: string;
  actorName?: string | null;
  actorJid?: string | null;
  targetName?: string | null;
  targetJid?: string | null;
  details?: string | null;
  excerpt?: string | null;
  inviteUrl?: string | null;
  panelBaseUrl?: string | null;
}

export function formatStaffMovementMessage(payload: StaffMovementPayload): {
  text: string;
  mentions: string[];
} {
  const { group, actionTitle, actorName, actorJid, targetName, targetJid, details, excerpt } = payload;
  const sn = group.config.staffNotifications || {
    enabled: true,
    onModerationDelete: true,
    onAdminActions: true,
    onX9Events: true,
    onMemberJoinLeave: false,
    includeGroupLink: true,
    includePanelLink: true,
  };

  const mentionsSet = new Set<string>();
  const formatParty = (name?: string | null, jid?: string | null): string | null => {
    const norm = jid ? normalizeMentionJid(jid) : '';
    const tag = norm ? formatMentionTag(norm) : '';
    if (norm) mentionsSet.add(norm);
    const cleanName = String(name || '').trim();
    if (cleanName && tag && !cleanName.includes(tag.slice(1))) return `${cleanName} (${tag})`;
    if (tag) return tag;
    return cleanName || null;
  };

  const actorLine = formatParty(actorName, actorJid);
  const targetLine = formatParty(targetName, targetJid);
  const clock = formatNowInTimezone(group.config.nightTimezone || 'America/Sao_Paulo');
  const locationLabel = group.communityName
    ? `*${group.name}* (Comunidade: _${group.communityName}_)`
    : `*${group.name}*`;

  const lines: string[] = [
    `🔔 *[MOVIMENTAÇÃO STAFF — ${actionTitle}]*`,
    `📍 *Local:* ${locationLabel}`,
  ];
  if (actorLine) lines.push(`👤 *Quem fez:* ${actorLine}`);
  if (targetLine && targetLine !== actorLine) lines.push(`🎯 *Alvo:* ${targetLine}`);
  if (details && details.trim()) lines.push(`📝 *Detalhes:* ${details.trim().slice(0, 400)}`);
  if (excerpt && excerpt.trim()) {
    lines.push(`💬 *Trecho:* "${excerpt.trim().replace(/\s+/g, ' ').slice(0, 220)}"`);
  }
  lines.push(`🕒 *Horário:* ${clock.dateBR} às ${clock.timeHHMM}`);

  const linkLines: string[] = [];
  if (sn.includeGroupLink !== false && payload.inviteUrl) {
    linkLines.push(`🔗 *Ir ao Grupo:* ${payload.inviteUrl}`);
  }
  const baseUrl = String(payload.panelBaseUrl ?? env.publicAppUrl ?? '').replace(/\/+$/, '');
  if (sn.includePanelLink !== false && baseUrl && group.id) {
    linkLines.push(`🖥️ *Abrir no Painel:* ${baseUrl}/?tab=groups&openGroupId=${encodeURIComponent(group.id)}`);
  }
  if (linkLines.length > 0) {
    lines.push('', ...linkLines);
  }

  return { text: lines.join('\n'), mentions: Array.from(mentionsSet) };
}

export async function resolveGroupInviteUrlCached(params: {
  tenantId: string;
  sock: any;
  group: GroupRecord;
}): Promise<string | null> {
  if (params.group.inviteUrl) return params.group.inviteUrl;
  if (!params.group.botIsAdmin || !params.sock?.groupInviteCode) return null;

  const key = `${params.tenantId}:${params.group.groupJid}`;
  const retryAfter = inviteLookupBackoff.get(key) || 0;
  if (Date.now() < retryAfter) return null;

  try {
    const code = await params.sock.groupInviteCode(params.group.groupJid);
    if (code) {
      const url = `https://chat.whatsapp.com/${code}`;
      params.group.inviteUrl = url;
      await persistGroupInviteLink({
        tenantId: params.tenantId,
        groupJid: params.group.groupJid,
        inviteCode: String(code),
        inviteUrl: url,
        reason: 'Link obtido automaticamente para notificações Staff',
      }).catch(() => {});
      return url;
    }
  } catch {
    inviteLookupBackoff.set(key, Date.now() + 15 * 60_000);
  }
  return null;
}

export async function notifyCommunityStaff(params: {
  tenantId: string;
  instanceId: string;
  sock: any;
  group: GroupRecord | null;
  globalAdminGroupJid?: string | null;
  text: string;
  mentions?: string[];
}): Promise<boolean> {
  const targetAdminGroup = params.group?.adminGroupJid || params.globalAdminGroupJid;
  if (!targetAdminGroup || !params.sock) return false;
  if (params.group?.groupJid && targetAdminGroup === params.group.groupJid) return false;
  try {
    await sendQueue.sendHumanizedText(params.instanceId, params.sock, targetAdminGroup, params.text, {
      mentions: params.mentions && params.mentions.length > 0 ? params.mentions : undefined,
      simulateTyping: false,
    });
    return true;
  } catch {
    return false;
  }
}

export async function notifyStaffMovement(params: {
  tenantId: string;
  instanceId: string;
  sock: any;
  group: GroupRecord;
  globalAdminGroupJid?: string | null;
  category: StaffMovementCategory;
  actionTitle: string;
  actorName?: string | null;
  actorJid?: string | null;
  targetName?: string | null;
  targetJid?: string | null;
  details?: string | null;
  excerpt?: string | null;
}): Promise<boolean> {
  const targetAdminGroup = params.group.adminGroupJid || params.globalAdminGroupJid;
  if (!targetAdminGroup || !params.sock) return false;
  if (targetAdminGroup === params.group.groupJid) return false;

  const sn = params.group.config.staffNotifications;
  if (sn && sn.enabled === false) return false;
  if (params.category === 'moderation_delete' && sn?.onModerationDelete === false) return false;
  if (params.category === 'admin_action' && sn?.onAdminActions === false) return false;
  if (params.category === 'x9_event' && sn?.onX9Events === false) return false;
  if (params.category === 'member_join_leave' && !sn?.onMemberJoinLeave) return false;

  const inviteUrl =
    sn?.includeGroupLink !== false
      ? await resolveGroupInviteUrlCached({
          tenantId: params.tenantId,
          sock: params.sock,
          group: params.group,
        })
      : null;

  const formatted = formatStaffMovementMessage({
    group: params.group,
    category: params.category,
    actionTitle: params.actionTitle,
    actorName: params.actorName,
    actorJid: params.actorJid,
    targetName: params.targetName,
    targetJid: params.targetJid,
    details: params.details,
    excerpt: params.excerpt,
    inviteUrl,
  });

  return notifyCommunityStaff({
    tenantId: params.tenantId,
    instanceId: params.instanceId,
    sock: params.sock,
    group: params.group,
    globalAdminGroupJid: params.globalAdminGroupJid,
    text: formatted.text,
    mentions: formatted.mentions,
  });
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
    await aiRepository.insertChatMemory({
      id: uuidv4(),
      tenantId: params.tenantId,
      groupJid: params.groupJid,
      senderJid: params.senderJid || null,
      senderName: params.senderName || null,
      role: params.role,
      messageText: params.text.slice(0, 4000),
    });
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
  await groupsRepository
    .updateGroupInviteRotationByJid({
      tenantId: params.tenantId,
      groupJid: params.groupJid,
      inviteCode: params.inviteCode,
      inviteUrl: params.inviteUrl,
      nextRotateAt,
      reason: params.reason ? params.reason.slice(0, 250) : null,
    })
    .catch(() => {});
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
