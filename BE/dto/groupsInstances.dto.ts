import { z } from 'zod';
import { safeStringParam } from './common.dto.js';

export { createBlacklistSchema } from '../controllers/blacklistController.js';
export { createInstanceSchema, sendTestSchema } from '../controllers/instancesController.js';

// === Groups & Communities DTOs ===
export const bulkRevokeLinksBodyDto = z.object({
  allAdminGroups: z.boolean().optional(),
  groupIds: z.array(z.string().trim().min(1).max(80)).max(500).optional(),
  communityIds: z.array(z.string().trim().min(1).max(80)).max(100).optional(),
  reason: z.string().trim().max(300).optional(),
});

const copySectionsDto = z
  .union([
    z.array(z.string().trim().min(1).max(64)).max(50),
    z.record(z.string(), z.unknown()),
  ])
  .optional();

export const copyCommunityConfigBodyDto = z.object({
  sourceCommunityId: safeStringParam(80),
  targetCommunityIds: z.array(safeStringParam(80)).min(1).max(200),
  copyIdentity: z.boolean().optional(),
  copyGroupsConfig: z.boolean().optional(),
  onlyAdminGroups: z.boolean().optional(),
  sections: copySectionsDto,
});

export const bulkConfigCommunityBodyDto = z.object({
  config: z.record(z.string(), z.unknown()),
  onlyAdminGroups: z.boolean().optional(),
});

export const createCommunityBodyDto = z.object({
  name: z.string().trim().min(1).max(180),
  description: z.string().max(4000).nullable().optional(),
  adminGroupJid: z.string().trim().max(180).nullable().optional(),
  adminGroupName: z.string().trim().max(180).nullable().optional(),
  groupIds: z.array(z.string().trim().min(1).max(80)).max(500).optional(),
});

export const updateCommunityBodyDto = z.object({
  name: z.string().trim().min(1).max(180).optional(),
  description: z.string().max(4000).nullable().optional(),
  adminGroupJid: z.string().trim().max(180).nullable().optional(),
  adminGroupName: z.string().trim().max(180).nullable().optional(),
  welcomeVeteranTemplate: z.string().max(4000).nullable().optional(),
  groupIds: z.array(z.string().trim().min(1).max(80)).max(500).optional(),
});

export const updateGlobalSettingsBodyDto = z.record(z.string(), z.unknown());

export const copyGroupConfigBodyDto = z.object({
  sourceGroupId: safeStringParam(80),
  targetGroupIds: z.array(safeStringParam(80)).min(1).max(200),
  sections: copySectionsDto,
  copyAdminOverride: z.boolean().optional(),
});

export const updateGroupBodyDto = z.object({
  config: z.record(z.string(), z.unknown()).optional(),
  communityId: z.string().trim().max(80).nullable().optional(),
  assignedInstanceId: z.string().trim().max(80).nullable().optional(),
  adminGroupJidOverride: z.string().trim().max(180).nullable().optional(),
});

export const updateGroupSettingBodyDto = z.object({
  action: z.enum(['open', 'close']),
});

export const standardizeRulesBodyDto = z.object({
  rawDraft: z.string().max(6000).optional(),
  style: z.string().trim().max(200).optional(),
  mode: z.enum(['ai', 'local']).optional(),
  applyToWhatsApp: z.boolean().optional(),
});

export const joinRequestsActionBodyDto = z.object({
  participantJids: z.array(safeStringParam(180)).min(1).max(200),
  action: z.enum(['approve', 'reject']),
});

export const recentMessagesQueryDto = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export const sendHistoryBodyDto = z.object({
  targetJid: z.string().trim().max(180).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export const sendGroupMessageBodyDto = z.object({
  text: z.string().trim().min(1).max(10_000),
  targetJid: z.string().trim().max(180).optional(),
  mentionAll: z.boolean().optional(),
});

export const profilePictureBodyDto = z.object({
  imageBase64: safeStringParam(8_000_000),
});

export const createScheduledMessageBodyDto = z.object({
  instanceId: z.string().trim().max(80).nullable().optional(),
  groupJid: safeStringParam(180),
  title: z.string().trim().max(150).optional(),
  messageType: z.enum(['text', 'poll']).optional(),
  messageText: z.string().trim().min(1).max(8000),
  pollOptions: z.array(z.string().trim().max(200)).max(12).optional(),
  pollSelectableCount: z.coerce.number().int().min(1).max(12).optional(),
  scheduleTime: z.string().trim().regex(/^\d{2}:\d{2}$/).optional(),
  weekdays: z.array(z.coerce.number().int().min(0).max(6)).max(7).optional(),
  timezone: z.string().trim().max(80).optional(),
});

export const toggleScheduledMessageBodyDto = z.object({
  isActive: z.boolean(),
});

export const schedIdParamDto = z.object({ schedId: safeStringParam(80) });
export const groupStrikeMemberParamsDto = z.object({
  id: safeStringParam(80),
  memberId: safeStringParam(80),
});

export const groupEngagementQueryDto = z.object({
  inactiveDays: z.coerce.number().int().min(1).max(365).optional(),
});

// === Instances DTOs ===
export const circulationConfigBodyDto = z.record(z.string(), z.unknown());

export const circulationSimulateBodyDto = z.object({
  steps: z.coerce.number().int().min(1).max(100).optional(),
  groupJid: z.string().trim().max(180).optional(),
});

export const updateInstanceBodyDto = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  role: z.enum(['PRIMARY', 'WORKER']).optional(),
  dailyLimit: z.coerce.number().int().min(10).max(100_000).optional(),
  minDelayMs: z.coerce.number().int().min(200).max(120_000).optional(),
  maxDelayMs: z.coerce.number().int().min(300).max(300_000).optional(),
  autoSyncOnConnect: z.boolean().optional(),
  autoFailover: z.boolean().optional(),
  warmupEnabled: z.boolean().optional(),
  failoverPriority: z.coerce.number().int().min(1).max(99).optional(),
  notes: z.string().max(1000).nullable().optional(),
});

export const connectInstanceBodyDto = z.object({
  forceFresh: z.boolean().optional(),
});

export const pairingCodeBodyDto = z.object({
  phoneNumber: safeStringParam(30),
});

export const autoPromoteBodyDto = z.object({
  groupJids: z.array(safeStringParam(180)).max(200).optional(),
});

export const createGatewayWebhookBodyDto = z.object({
  name: z.string().trim().max(120).optional(),
  url: safeStringParam(1000),
  secret: z.string().trim().max(300).optional(),
  events: z.array(z.string().trim().max(80)).max(50).optional(),
});

export const createGatewayApiKeyBodyDto = z.object({
  name: z.string().trim().max(120).optional(),
});

// === Blacklist DTOs ===
export const updateBlacklistBodyDto = z.object({
  scope: z.enum(['GLOBAL', 'COMMUNITY', 'GROUP']).optional(),
  targetScopeId: z.string().trim().max(180).nullable().optional(),
  entryType: z
    .enum(['PHONE', 'DDI', 'DDD', 'DDI_BLOCK', 'DDD_BLOCK', 'WHITELIST_EXCEPTION'])
    .transform((v) => (v === 'DDI' ? 'DDI_BLOCK' : v === 'DDD' ? 'DDD_BLOCK' : v))
    .optional(),
  phoneOrDdi: z.string().trim().max(60).optional(),
  reason: z.string().trim().max(400).optional(),
});

// === Moderation DTOs ===
export const moderationReviewsQueryDto = z.object({
  status: z.string().trim().max(32).optional(),
});

export const decideReviewBodyDto = z.object({
  decision: z.enum(['APPROVED', 'BLOCKED_MEDIA', 'BLOCKED_AND_KICKED', 'DISMISSED']),
  notes: z.string().trim().max(1000).optional(),
});

export const moderationHashesQueryDto = z.object({
  verdict: z.string().trim().max(32).optional(),
  mediaType: z.string().trim().max(32).optional(),
});

export const updateHashVerdictBodyDto = z.object({
  verdict: z.enum(['APPROVED', 'BLOCKED', 'PENDING_REVIEW']),
  riskCategory: z.string().trim().max(64).nullable().optional(),
});

export const universalListQueryDto = z.object({
  listType: z.enum(['BLACKLIST', 'WHITELIST', 'ALL']).optional(),
});

export const addUniversalListBodyDto = z.object({
  listType: z.enum(['BLACKLIST', 'WHITELIST']).optional(),
  matchType: z.enum(['PHONE', 'DDD', 'DDI', 'DOMAIN', 'REGEX', 'KEYWORD']).optional(),
  patternValue: safeStringParam(300),
  reason: z.string().trim().max(400).optional(),
  severity: z
    .enum(['low', 'medium', 'high', 'critical', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
    .transform((v) => v.toLowerCase())
    .optional(),
});

export const createModerationMuteBodyDto = z.object({
  groupJid: safeStringParam(180),
  memberJid: safeStringParam(180),
  minutes: z.coerce.number().int().min(1).max(525_600).nullable().optional(),
  reason: z.string().trim().max(400).optional(),
});

export function toModerationHashDto(h: any) {
  return {
    id: String(h.id),
    sha256_hash: String(h.sha256_hash || ''),
    perceptual_hash: h.perceptual_hash || null,
    dhash_u64: h.dhash_u64 || null,
    media_type: String(h.media_type || 'image'),
    verdict: String(h.verdict || 'PENDING_REVIEW'),
    risk_category: h.risk_category || null,
    confidence: Number(h.confidence || 0),
    ai_summary: h.ai_summary || null,
    sample_preview: h.sample_preview || null,
    hit_count: Number(h.hit_count || 0),
    tokens_saved_estimate: Number(h.tokens_saved_estimate || 0),
    source_tenant_id: h.source_tenant_id || null,
    reviewed_by: h.reviewed_by || null,
    reviewed_at: h.reviewed_at || null,
    created_at: h.created_at || null,
  };
}

// === Panel Inbox & Group Rental DTOs ===
export const groupInboxQueryDto = z.object({
  unreadOnly: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .optional(),
  direction: z.enum(['IN', 'OUT']).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export const groupInboxReadBodyDto = z.object({
  ids: z.array(safeStringParam(80)).max(200).optional(),
});

export const groupInboxMsgIdParamDto = z.object({
  msgId: safeStringParam(80),
});

export const groupInboxReplyBodyDto = z.object({
  text: z.string().trim().min(1).max(8000),
});

export const groupRentalRenewBodyDto = z.object({
  mode: z.enum(['manual', 'pix']).optional(),
  days: z.coerce.number().int().min(1).max(365).optional(),
  amount: z.coerce.number().min(1).max(50_000).optional(),
});

// === Super-Upgrade v2: Kill Switch, Classificação, Bulk, Copy Preview, Presets, Studio & Reports ===
export const emergencyKillSwitchBodyDto = z.object({
  active: z.boolean(),
  reason: z.string().trim().max(300).optional(),
});

export const groupBotToggleBodyDto = z.object({
  botEnabled: z.boolean(),
});

export const groupClassificationBodyDto = z.object({
  groupCategory: z.enum(['community_hub', 'admin_managed', 'links_promo', 'staff_ops', 'member_only', 'vip_paid']),
  customTags: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
});

export const groupBulkActionBodyDto = z.object({
  groupIds: z.array(safeStringParam(80)).min(1).max(200),
  action: z.enum(['enable_bot', 'disable_bot', 'set_category', 'apply_preset']),
  groupCategory: z.enum(['community_hub', 'admin_managed', 'links_promo', 'staff_ops', 'member_only', 'vip_paid']).optional(),
  presetId: z.string().trim().max(80).optional(),
});

export const groupCopyPreviewBodyDto = z.object({
  sourceGroupId: safeStringParam(80),
  targetGroupIds: z.array(safeStringParam(80)).min(1).max(50),
  sections: copySectionsDto,
});

export const createGroupPresetBodyDto = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).optional(),
  sourceGroupId: safeStringParam(80),
  sections: copySectionsDto,
});

export const generateGroupImageBodyDto = z.object({
  customPrompt: z.string().trim().max(600).optional(),
  visualStyle: z
    .enum(['realistic_photo', '3d_pixar', 'anime_modern', 'cyberpunk_neon', 'executive_clean', 'comic_pop'])
    .optional(),
  imageEngine: z
    .enum(['auto_best', 'google_gemini_image', 'google_imagen_4', 'google_imagen_3', 'openai_gpt_image', 'openai_dalle3', 'flux_pro'])
    .optional(),
  applyToWhatsApp: z.boolean().optional(),
});

export const generateGroupDescriptionBodyDto = z.object({
  style: z
    .enum(['executivo', 'acolhedor', 'divulgacao_links', 'vendas', 'gamer_descontraido', 'comunidade_vip'])
    .optional(),
  extraContext: z.string().trim().max(1500).optional(),
  mode: z.enum(['ai', 'local']).optional(),
  applyToWhatsApp: z.boolean().optional(),
});

export const listReportsQueryDto = z.object({
  groupJid: z.string().trim().max(180).optional(),
  status: z.enum(['OPEN', 'RESOLVED', 'DISMISSED', 'ALL']).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export const resolveReportBodyDto = z.object({
  status: z.enum(['RESOLVED', 'DISMISSED']).optional(),
  resolutionNote: z.string().trim().max(500).optional(),
});

export const welcomeCardPreviewBodyDto = z.object({
  mode: z.enum(['welcome', 'goodbye', 'presentation']).optional().default('welcome'),
  theme: z.enum(['emerald', 'cyber', 'gold', 'arcane', 'minimal']).optional(),
  titleText: z.string().trim().max(120).optional(),
  subtitleText: z.string().trim().max(220).optional(),
  goodbyeText: z.string().trim().max(220).optional(),
  customBgUrl: z.string().trim().max(1000).nullable().optional(),
  memberName: z.string().trim().max(80).optional(),
  presentationText: z.string().trim().max(600).optional(),
});

export function toPanelInboxMessageDto(row: any) {
  return {
    id: String(row.id),
    instanceId: row.instance_id || null,
    chatJid: String(row.chat_jid || ''),
    senderJid: String(row.sender_jid || ''),
    senderName: row.sender_name || null,
    groupJid: row.group_jid || null,
    groupName: row.group_name || null,
    direction: String(row.direction || 'IN') as 'IN' | 'OUT',
    isDm: Boolean(row.is_dm),
    messageText: String(row.message_text || ''),
    quotedBotText: row.quoted_bot_text || null,
    waMessageId: row.wa_message_id || null,
    readByPanel: Boolean(row.read_by_panel),
    repliedAt: row.replied_at || null,
    createdAt: row.created_at || null,
  };
}

export function toGroupRentalHistoryDto(row: any) {
  return {
    id: String(row.id),
    groupJid: String(row.group_jid || ''),
    groupName: row.group_name || null,
    paymentId: row.payment_id || null,
    provider: String(row.provider || 'manual'),
    amount: Number(row.amount || 0),
    daysAdded: Number(row.days_added || 30),
    previousExpiresAt: row.previous_expires_at || null,
    newExpiresAt: row.new_expires_at || null,
    renewedBy: row.renewed_by || null,
    createdAt: row.created_at || null,
  };
}
