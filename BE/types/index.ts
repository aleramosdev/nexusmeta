export type UserRole = 'SUPER_ADMIN' | 'TENANT_OWNER' | 'TENANT_MODERATOR';

export type SubscriptionStatus = 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED' | 'CANCELLED';

export type InstanceRole = 'PRIMARY' | 'WORKER';
export type InstanceStatus = 'disconnected' | 'connecting' | 'qr_ready' | 'connected';

export type LogCategory =
  | 'connection'
  | 'multi_chip'
  | 'moderation'
  | 'presentation'
  | 'ai_chat'
  | 'ai_decision'
  | 'group_schedule'
  | 'blacklist'
  | 'admin_alert'
  | 'billing'
  | 'command'
  | 'webhook'
  | 'workflow'
  | 'review'
  | 'media_hash'
  | 'system';

export type LogSeverity = 'info' | 'warn' | 'action' | 'error';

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
  presentationRemoved: string;
  nightClosedMessage: string;
  nightOpenedMessage: string;
}

export interface GroupConfig {
  // Controle geral
  botEnabled: boolean;
  commandsEnabled: boolean;
  deleteCommandMessages: boolean;

  // Apresentacao & Boas-vindas encorpadas
  welcomeBannerEnabled: boolean;
  presentationEnabled: boolean;
  presentationMinutes: number;
  presentationActionOnExpire: 'kick' | 'warn_only' | 'notify_admins';
  pvWarningMinutesBefore: number;
  pvWarningEnabled: boolean;
  midwayReminderEnabled: boolean;
  exemptVeteransFromCommunity: boolean;
  requireIntroFields: boolean;
  welcomeRequiredFields: string[];
  introCriteriaPrompt: string;
  allowMediaPresentation: boolean;
  reactOnApproved: boolean;
  approvedEmoji: string;

  // Entrada & Historico Automatico
  autoApproveJoinRequests: boolean;
  autoSendHistoryOnJoin: boolean;
  historyMessagesCount: number;

  // Moderacao Inteligente & Banco Universal de Hash
  aiAnalyzeStickersAndImages: boolean;
  aiAnalyzeAudio: boolean;
  quarantineUncertainMedia: boolean;

  // Blindagem & Moderacao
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

  // Blacklist & Internacional
  enforceGlobalBlacklist: boolean;
  blockInternationalNumbers: boolean;
  blockedDdis: string[];

  // Modo Noturno (Fechar / Abrir automatico)
  nightModeEnabled: boolean;
  nightCloseTime: string; // HH:mm (America/Sao_Paulo)
  nightOpenTime: string; // HH:mm
  nightTimezone: string;

  // IA Humanizada (Friday Core)
  aiEnabled: boolean;
  aiTriggerMode: 'mention_or_reply' | 'active_debate' | 'keywords';
  aiKeywords: string[];
  aiCooldownSeconds: number;
  aiCustomGroupPersona: string;

  // Templates de mensagens personalizados do grupo
  templates: GroupTemplates;
}

export interface TenantGlobalSettings {
  defaultTimezone: string;
  defaultNightCloseTime: string;
  defaultNightOpenTime: string;
  defaultPresentationMinutes: number;
  defaultPvWarningMinutes: number;
  defaultTemplates: GroupTemplates;
  globalAdminGroupJid?: string | null;
  globalBlockInternational: boolean;
  allowedDdis: string[];
}

export interface Tenant {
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
  gatewaySubscriptionId: string | null;
  geminiApiKey: string | null;
  hasCustomGeminiKey?: boolean;
  aiName: string;
  aiRoleTitle: string;
  aiTemperature: number;
  aiAutoAnalyzeMedia: boolean;
  aiUsageMonth: string;
  aiUsageCount: number;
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
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  username: string;
  email: string;
  secondaryEmail: string | null;
  name: string;
  phone: string | null;
  role: UserRole;
  tenantId: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface AuthPayload {
  userId: string;
  role: UserRole;
  tenantId: string | null;
  username: string;
  email: string;
}

export interface AuditLogInput {
  tenantId: string | null;
  instanceId?: string | null;
  category: LogCategory;
  severity: LogSeverity;
  groupJid?: string | null;
  groupName?: string | null;
  actorJid?: string | null;
  actorName?: string | null;
  targetJid?: string | null;
  targetName?: string | null;
  title: string;
  actionTaken?: string | null;
  details?: Record<string, any>;
}
