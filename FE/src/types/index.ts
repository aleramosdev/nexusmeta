export type UserRole = 'SUPER_ADMIN' | 'TENANT_OWNER' | 'TENANT_MODERATOR';

export type SubscriptionStatus = 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED' | 'CANCELLED';

export type InstanceRole = 'PRIMARY' | 'WORKER';
export type InstanceStatus = 'disconnected' | 'connecting' | 'qr_ready' | 'connected';

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  secondaryEmail?: string | null;
  name: string;
  phone?: string | null;
  role: UserRole;
  tenantId: string | null;
}

export interface Plan {
  id: string;
  name: string;
  slug: string;
  description: string;
  priceMonthly: number;
  currency: string;
  defaultTrialDays: number;
  maxChips: number;
  maxGroups: number;
  maxCommunities: number;
  aiMonthlyLimit: number;
  allowGlobalAiKey: boolean;
  features: string[];
  isActive: boolean;
  sortOrder: number;
}

export interface GroupTemplates {
  welcomeNew: string;
  welcomeVeteran: string;
  pvWarningBeforeKick: string;
  midwayReminder: string;
  presentationApproved: string;
  presentationRemoved?: string;
  nightClosedMessage?: string;
  nightOpenedMessage?: string;
  nightClose?: string;
  nightOpen?: string;
  rulesWarning?: string;
}

export interface TenantGlobalSettings {
  globalAdminGroupJid: string | null;
  defaultTemplates: GroupTemplates;
}

export interface TenantInfo {
  id: string;
  ownerUserId: string;
  name: string;
  planId: string;
  subscriptionStatus: SubscriptionStatus;
  trialDays: number;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  autoRenew: boolean;
  paymentGateway: 'mercadopago' | 'paypal' | 'manual';
  hasCustomGeminiKey: boolean;
  aiUsageMonth: string;
  aiUsageCount: number;
  aiName?: string;
  aiRoleTitle?: string;
  aiTemperature?: number;
  aiAutoAnalyzeMedia?: boolean;
  aiSystemPrompt: string;
  aiKnowledgeBase: string;
  aiPersonality: string;
  aiSplitMessages: boolean;
  aiTypingSimulation: boolean;
  globalSettings: TenantGlobalSettings;
  customBrandName?: string | null;
  customLogoUrl?: string | null;
  alertWhatsappPhone?: string | null;
  alertsEnabled?: boolean;
}

export interface WhatsAppInstance {
  id: string;
  tenantId: string;
  name: string;
  role: InstanceRole;
  status: InstanceStatus;
  qrCodeDataUrl: string | null;
  pairingCode: string | null;
  userPhone: string | null;
  userLid: string | null;
  userName: string | null;
  lastConnectedAt: string | null;
  error: string | null;
  dailyLimit?: number;
  dailySentCount?: number;
  effectiveDailyLimit?: number;
  warmupEnabled?: boolean;
  warmupStartedAt?: string | null;
  warmupDay?: number;
  failoverPriority?: number;
  minDelayMs?: number;
  maxDelayMs?: number;
  autoSyncOnConnect?: boolean;
  autoFailover?: boolean;
  notes?: string;
}

export interface Community {
  id: string;
  tenantId: string;
  waParentJid?: string | null;
  name: string;
  description: string;
  adminGroupJid: string | null;
  adminGroupName: string | null;
  groupsCount: number;
  adminGroupsCount?: number;
  memberGroupsCount?: number;
  totalParticipants?: number;
  createdAt: string;
}

export interface GroupConfig {
  botEnabled: boolean;
  commandsEnabled: boolean;
  deleteCommandMessages: boolean;

  presentationEnabled: boolean;
  presentationMinutes: number;
  presentationActionOnExpire: 'kick' | 'warn_only' | 'notify_admins';
  pvWarningMinutesBefore: number;
  pvWarningEnabled: boolean;
  midwayReminderEnabled: boolean;
  exemptVeteransFromCommunity: boolean;
  requireIntroFields: boolean;
  introCriteriaPrompt: string;
  allowMediaPresentation: boolean;
  reactOnApproved: boolean;
  approvedEmoji: string;
  welcomeBannerEnabled?: boolean;
  welcomeRequiredFields?: string[];
  autoApproveJoinRequests?: boolean;
  autoSendHistoryOnJoin?: boolean;
  historyMessagesCount?: number;
  aiAnalyzeStickersAndImages?: boolean;
  aiAnalyzeAudio?: boolean;
  quarantineUncertainMedia?: boolean;

  antiLinkMode: 'off' | 'whatsapp_groups_only' | 'whitelist_only' | 'block_all';
  antiLinkPenalty: 'delete_warn' | 'strike' | 'kick';
  linkWhitelist: string[];

  antiFloodEnabled: boolean;
  antiFloodMaxMessages: number;
  antiFloodWindowSeconds: number;
  antiStickerFloodEnabled: boolean;
  blockFrequentForwards: boolean;
  blockHiddenMentions: boolean;

  blockAudio: boolean;
  blockVideo: boolean;
  blockSticker: boolean;
  blockDocumentApk: boolean;
  blockVcard: boolean;
  blockLocation: boolean;

  antiToxicEnabled: boolean;
  bannedWords: string[];

  strikesEnabled: boolean;
  maxStrikesBeforeKick: number;
  strikeExpirationDays: number;

  antiRaidEnabled: boolean;
  antiRaidMaxJoins: number;
  antiRaidWindowSeconds: number;

  enforceGlobalBlacklist: boolean;
  blockInternationalNumbers: boolean;
  blockedDdis: string[];

  nightModeEnabled: boolean;
  nightCloseTime: string;
  nightOpenTime: string;
  nightTimezone: string;

  aiEnabled: boolean;
  aiTriggerMode: 'mention_or_reply' | 'active_debate' | 'keywords';
  aiKeywords: string[];
  aiCooldownSeconds: number;
  aiCustomGroupPersona: string;
  aiAdminAlertOnForbidden?: boolean;

  templates: GroupTemplates;
}

export interface ParticipatingChipInfo {
  instanceId: string;
  instanceName: string;
  role: InstanceRole;
  botRole: 'OWNER' | 'ADMIN' | 'MEMBER';
  isAdmin: boolean;
}

export interface WhatsAppGroup {
  id: string;
  tenantId: string;
  groupJid: string;
  communityId: string | null;
  communityName: string | null;
  waParentJid?: string | null;
  isCommunity?: boolean;
  isCommunityAnnounce?: boolean;
  adminGroupJidOverride: string | null;
  effectiveAdminGroupJid: string | null;
  name: string;
  description: string;
  participantsCount: number;
  adminsCount?: number;
  assignedInstanceId: string | null;
  botIsAdmin: boolean;
  botRole?: 'OWNER' | 'ADMIN' | 'MEMBER';
  isLocked?: boolean;
  participatingInstances?: ParticipatingChipInfo[];
  syncedAt?: string | null;
  lastNightState: 'open' | 'closed' | null;
  config: GroupConfig;
  updatedAt: string;
}

export interface TenantCommand {
  id: string;
  tenantId: string;
  commandKey: string;
  triggerName: string;
  aliases: string[];
  prefix: string;
  permission: 'ALL' | 'ADMINS' | 'OWNER';
  isEnabled: boolean;
  deleteTriggerMsg: boolean;
  description: string;
  customReply: string | null;
  category: string;
  isSystem: boolean;
  cooldownSeconds?: number;
  autoDeleteReplySec?: number;
  requiresBotAdmin?: boolean;
  triggerMode?: 'PREFIX' | 'KEYWORD' | 'REGEX';
}

export interface PresentationMember {
  id: string;
  tenantId: string;
  communityId: string | null;
  communityName: string | null;
  groupJid: string;
  groupName: string;
  memberJid: string;
  memberPhone: string | null;
  memberName: string;
  presentationStatus: 'PENDING' | 'APPROVED' | 'EXEMPT' | 'EXPIRED_REMOVED' | 'EXPIRED_WARNED';
  joinedAt: string;
  deadlineAt: string | null;
  pvWarningSentAt: string | null;
  midwayReminderSentAt: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  presentationText: string | null;
  warnsCount: number;
}

export interface BlacklistEntry {
  id: string;
  tenantId: string;
  scope: 'GLOBAL' | 'COMMUNITY' | 'GROUP';
  targetScopeId: string | null;
  entryType: 'PHONE' | 'DDI_BLOCK' | 'WHITELIST_EXCEPTION';
  phoneOrDdi: string;
  lid: string | null;
  reason: string | null;
  addedBy: string | null;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  tenantId: string | null;
  instanceId: string | null;
  category: string;
  severity: 'info' | 'warn' | 'action' | 'error';
  groupJid: string | null;
  groupName: string | null;
  actorJid: string | null;
  actorName: string | null;
  targetJid: string | null;
  targetName: string | null;
  title: string;
  actionTaken: string | null;
  details: Record<string, any> | null;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  planId: string;
  planName: string;
  gateway: string;
  method: string;
  externalId: string | null;
  status: string;
  amount: number;
  currency: string;
  qrCode: string | null;
  qrCodeBase64: string | null;
  checkoutUrl: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface SuperAdminTenant {
  id: string;
  name: string;
  ownerUserId: string;
  ownerUsername: string;
  ownerEmail: string;
  ownerSecondaryEmail?: string | null;
  ownerName: string;
  ownerPhone: string | null;
  ownerPhone2?: string | null;
  ownerCpf?: string | null;
  ownerRg?: string | null;
  ownerAddressStreet?: string | null;
  ownerAddressNumber?: string | null;
  ownerAddressComplement?: string | null;
  ownerAddressNeighborhood?: string | null;
  ownerAddressCity?: string | null;
  ownerAddressState?: string | null;
  ownerAddressZip?: string | null;
  ownerNotes?: string | null;
  ownerActive: boolean;
  planId: string;
  planName: string;
  planPrice: number;
  subscriptionStatus: SubscriptionStatus;
  trialDays: number;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  autoRenew: boolean;
  billingDueDay?: number;
  billingNotes?: string | null;
  paymentGateway?: 'mercadopago' | 'paypal' | 'manual';
  hasCustomGeminiKey: boolean;
  aiUsageCount: number;
  chipsCount: number;
  connectedChipsCount: number;
  groupsCount: number;
  totalPaid: number;
  createdAt: string;
}

export type AppTab =
  | 'overview'
  | 'multichip'
  | 'groups'
  | 'presentations'
  | 'blacklist'
  | 'commands'
  | 'ai'
  | 'workflows'
  | 'webhooks'
  | 'reviews'
  | 'logs'
  | 'billing'
  | 'superadmin';
