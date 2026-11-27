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

export interface TenantOnboardingState {
  completedAt?: string | null;
  dismissedAt?: string | null;
  lastStep?: number;
}

export type ProtectionPenalty = 'delete' | 'warn' | 'delete_warn' | 'strike' | 'mute' | 'kick';

export interface ShopCustomItem {
  id: string;
  code: string;
  name: string;
  description: string;
  price: number;
  effect: 'shield' | 'energy' | 'boost_xp' | 'rpg_item' | 'custom_message';
  durationHours?: number;
  itemName?: string;
  category?: string;
  customReply?: string;
  enabled: boolean;
}

export interface GroupCommandOverride {
  enabled?: boolean;
  permission?: 'ALL' | 'ADMINS' | 'OWNER';
  cooldownSeconds?: number;
  customReply?: string;
  deleteTriggerMsg?: boolean;
}

export interface SystemModuleInfo {
  id: string;
  name: string;
  category: 'seguranca' | 'ia_automacao' | 'engajamento' | 'economia' | 'entretenimento' | 'gestao';
  description: string;
  commandModuleKeys: string[];
  isGlobalEnabled: boolean;
  enabledGroupsCount: number;
  totalGroupsCount: number;
  commandsCount: number;
  activeCommandsCount: number;
  totalExecCount: number;
}

export interface SystemModulePreset {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  enabledModuleIds: string[];
  disabledModuleIds: string[];
}

export interface CommandDiagnosticIssue {
  id: string;
  severity: 'warn' | 'error' | 'info';
  kind: 'duplicate_trigger' | 'invalid_regex' | 'module_disabled' | 'bot_not_admin' | 'deleted_defaults';
  title: string;
  detail: string;
  commandIds?: string[];
  commandKey?: string;
}

export interface AutoResponsePresetItem {
  id: string;
  name: string;
  triggers: string[];
  replies: string[];
  replyType: string;
  isActive: boolean;
  isEdited: boolean;
}

export type GroupCategory =
  | 'community_hub'
  | 'admin_managed'
  | 'links_promo'
  | 'staff_ops'
  | 'member_only'
  | 'vip_paid';

export type StickerModelStyle =
  | 'die_cut_clean'
  | 'meme_impact'
  | 'neon_cyber'
  | 'minimal_badge'
  | 'brat_aesthetic'
  | 'polaroid_retro'
  | 'quote_card'
  | 'audio_wave'
  | 'spotify_music'
  | 'chibi_3d'
  | 'anime_pop'
  | 'cartoon_pop';

export interface EmergencyKillSwitchState {
  active: boolean;
  activatedAt: string | null;
  activatedBy: string | null;
  reason: string | null;
  channel: 'whatsapp' | 'panel' | 'auto_guard' | null;
}

export interface SavedGroupPreset {
  id: string;
  name: string;
  description: string;
  sections: string[];
  configPatch: Partial<GroupConfig>;
  createdAt: string;
}

export interface GroupReportItem {
  id: string;
  ticketCode: string;
  tenantId: string;
  groupJid: string;
  groupName: string | null;
  reporterJid: string;
  reporterName: string | null;
  reportedJid: string | null;
  reportedName: string | null;
  reason: string;
  messageExcerpt: string | null;
  status: 'OPEN' | 'RESOLVED' | 'DISMISSED';
  resolvedBy: string | null;
  resolutionNote: string | null;
  resolvedAt: string | null;
  createdAt: string | null;
}

export interface TenantGlobalSettings {
  globalAdminGroupJid: string | null;
  defaultTemplates: GroupTemplates;
  onboarding?: TenantOnboardingState;
  disabledModuleIds?: string[];
  disabledAutoResponsePresets?: string[];
  editedAutoResponsePresets?: Record<string, { triggers?: string[]; replies?: string[]; replyType?: string }>;
  antiPvMode?: 'off' | 'warn_and_block' | 'block' | 'silent' | 'friendly_reply';
  antiPvFriendlyMessage?: string;
  ownerJids?: string[];
  customBotTexts?: Record<string, string>;
  cooldownsConfig?: {
    globalSeconds?: number;
    byCategory?: Record<string, number>;
    byCommand?: Record<string, number>;
  };
  emergencyKillSwitch?: EmergencyKillSwitchState;
  savedGroupPresets?: SavedGroupPreset[];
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
  queueStats?: InstanceQueueTelemetry;
}

export interface InstanceQueueTelemetry {
  pendingCount: number;
  processedCount: number;
  failedCount: number;
  minDelayMs: number;
  maxDelayMs: number;
  lastDelayMs: number | null;
  lastSentAt: string | null;
  lastError: string | null;
}

export interface ConfigDiffItem {
  field: string;
  label: string;
  beforeValue: string;
  afterValue: string;
}

export interface ConfigSnapshotSummary {
  id: string;
  tenantId: string;
  targetType: 'group' | 'community';
  targetId: string;
  targetName: string;
  actorName: string;
  reason: string;
  toneLabel: string | null;
  affectedCount: number;
  appliedKeys: string[];
  rolledBackAt: string | null;
  rolledBackBy: string | null;
  createdAt: string;
}

export interface UpcomingGroupEvent {
  id: string;
  eventType: 'night_close' | 'night_open' | 'presentation_expire' | 'scheduled_message';
  groupJid: string;
  groupName: string;
  title: string;
  subtitle: string;
  timezone: string;
  scheduledForIso: string;
  minutesUntil: number;
  severity: 'info' | 'warn' | 'action';
}

export interface AiUsageBreakdown {
  periodDays: number;
  totalCalls: number;
  totalEstimatedTokens: number;
  totalEstimatedCostUsd: number;
  callsSavedTotal?: number;
  tokensSavedTotal?: number;
  byFeature: Array<{ feature: string; calls: number; estimatedTokens: number; estimatedCostUsd: number }>;
  byModel: Array<{ model: string; calls: number; estimatedTokens: number; estimatedCostUsd: number }>;
  dailySeries: Array<{ date: string; calls: number; estimatedTokens: number }>;
}

export type AiProviderId =
  | 'gemini'
  | 'groq'
  | 'openrouter'
  | 'mistral'
  | 'openai'
  | 'anthropic'
  | 'deepseek'
  | 'custom';

export type AiTier = 'free' | 'paid';
export type AiModality = 'text' | 'vision' | 'audio' | 'json' | 'tools';
export type AiModalityScope = 'all' | 'text' | 'vision' | 'audio' | 'json';

export interface AiCatalogModel {
  provider: AiProviderId;
  modelId: string;
  label: string;
  tier: AiTier;
  modalities: AiModality[];
  contextWindow?: number;
  notes?: string;
}

export interface AiProviderInfo {
  id: AiProviderId;
  name: string;
  description: string;
  supportsDiscovery: boolean;
  defaultBaseUrl: string | null;
  hasFreeTier: boolean;
  docsHint: string;
}

export interface TenantAiRoute {
  id: string;
  tenantId: string;
  priorityOrder: number;
  provider: AiProviderId;
  credentialId: string | null;
  credentialLabel?: string | null;
  modelId: string;
  tier: AiTier;
  modalityScope: AiModalityScope;
  customBaseUrl: string | null;
  label: string | null;
  isEnabled: boolean;
  cooldownUntil: string | null;
  lastError: string | null;
  lastLatencyMs: number | null;
  totalRequests: number;
  totalFailures: number;
}

export interface Community {
  id: string;
  tenantId: string;
  waParentJid?: string | null;
  name: string;
  description: string;
  adminGroupJid: string | null;
  adminGroupName: string | null;
  welcomeVeteranTemplate?: string | null;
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
  disabledCommandKeys?: string[];
  commandOverrides?: Record<string, GroupCommandOverride>;
  disabledModules?: string[];
  adminOnlyCommands?: boolean;
  welcomeCard?: {
    enabled: boolean;
    goodbyeEnabled: boolean;
    presentationCardEnabled?: boolean;
    theme: 'emerald' | 'cyber' | 'gold' | 'arcane' | 'minimal';
    customBgUrl: string | null;
    titleText: string;
    subtitleText: string;
    goodbyeText: string;
    autoDeleteSeconds: number;
  };

  presentationEnabled: boolean;
  presentationMinutes: number;
  presentationActionOnExpire: 'kick' | 'warn_only' | 'notify_admins' | 'on_hold';
  presentationEvalMode?: 'deterministic_zero_token' | 'hybrid_economic' | 'human_review_only' | 'full_ai';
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
  inviteAutoRotateHours?: number;
  inviteAutoRevokeOnLeak?: boolean;
  aiAnalyzeStickersAndImages?: boolean;
  aiAnalyzeAudio?: boolean;
  audioSecurityMode?: 'smart_free' | 'review_only' | 'ai_multimodal' | 'off';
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

  blockImage?: boolean;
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

  extraProtections?: {
    antiPayment: boolean;
    antiCatalog: boolean;
    antiInteractive: boolean;
    antiPoll: boolean;
    antiEvent: boolean;
    antiChannel: boolean;
    antiStatus: boolean;
    antiGiantSticker: boolean;
    giantStickerMaxBytes: number;
    antiLottieSticker: boolean;
    antiViewOnceSticker: boolean;
    antiRepeatSpam: boolean;
    repeatMaxCount: number;
    repeatWindowSeconds: number;
    antiCall: boolean;
    antiAdminTheft: boolean;
    authorizedPromoters: string[];
    stickerOnlyMode: boolean;
    extraPenalty: ProtectionPenalty;
    punishments?: Record<string, ProtectionPenalty>;
    muteMinutesOnPenalty: number;
    audioSecurityMode?: 'smart_free' | 'review_only' | 'ai_multimodal' | 'off';
  };
  x9?: {
    enabled: boolean;
    notifyDeleted: boolean;
    notifyEdited: boolean;
    notifyPromoted: boolean;
    notifyDemoted: boolean;
    notifyPinned: boolean;
    notifyLinkChanged: boolean;
    notifyJoinApproval: boolean;
  };
  greeting?: {
    enabled: boolean;
    sendAudio: boolean;
    voiceStyle?: 'preset_audio' | 'tts' | 'auto';
    cooldownMinutes: number;
    morningMessage: string;
    afternoonMessage: string;
    nightMessage: string;
  };
  autoResponse?: {
    enabled: boolean;
    useGlobalPresets: boolean;
    cooldownSeconds: number;
  };
  autoSticker?: {
    enabled: boolean;
    deleteOriginal: boolean;
    packName: string;
    authorName: string;
    stickerCommandsEnabled: boolean;
  };
  autoDownload?: {
    enabled: boolean;
    platforms: string[];
  };
  inactivity?: {
    enabled: boolean;
    daysThreshold: number;
    minMessages: number;
    autoKick: boolean;
  };
  leveling?: {
    enabled: boolean;
    xpPerMessage: number;
    xpCooldownSeconds: number;
    announceLevelUp: boolean;
    dailyRankingEnabled: boolean;
    weeklyRankingEnabled: boolean;
    goldRewardPerLevel: number;
  };
  economy?: {
    enabled: boolean;
    currencyName: string;
    currencyEmoji: string;
    minBet: number;
    maxBet: number;
    dailyReward: number;
    maxRobbery: number;
    faucetDailyCap: number;
    demurrageEnabled: boolean;
    demurrageRatePct: number;
    loanInterestPct: number;
    investYieldMinPct: number;
    investYieldMaxPct: number;
    energyEnabled: boolean;
    maxEnergy: number;
    modules: {
      bank: boolean;
      jobs: boolean;
      mining: boolean;
      fishing: boolean;
      farm: boolean;
      rpg: boolean;
      arena: boolean;
      dungeon: boolean;
      craft: boolean;
      market: boolean;
      duels: boolean;
      casino: boolean;
      robbery: boolean;
      loans: boolean;
      investments: boolean;
      vault: boolean;
      lottery: boolean;
      rain: boolean;
      emojiGold: boolean;
      achievements: boolean;
    };
    customShopItems?: ShopCustomItem[];
    mysteryBoxes?: {
      enabled?: boolean;
      minBet?: number;
      maxBet?: number;
      maxBombs?: number;
      minPrize?: number;
      diamondMultiplier?: number;
    };
    emojiGold?: {
      enabled?: boolean;
      goldPerHit?: number;
      intervalMinutes?: number;
      maxPerDay?: number;
      minHumanMessagesBetween?: number;
      allowedWindowStart?: string;
      allowedWindowEnd?: string;
      pauseWhenGroupLocked?: boolean;
      timeoutMinutes?: number;
      avoidRepeatLastN?: number;
      resetHours?: number[];
      comboEnabled?: boolean;
      achievementsEnabled?: boolean;
    };
    rainControl?: {
      enabled?: boolean;
      adminOnly?: boolean;
      cooldownMinutes?: number;
      minAmount?: number;
      maxAmount?: number;
    };
  };
  fun?: {
    enabled: boolean;
    chatGamesEnabled: boolean;
    html5GamesEnabled: boolean;
    relationshipEnabled: boolean;
    metersEnabled: boolean;
    rafflesEnabled: boolean;
    footballEnabled: boolean;
    simiEnabled: boolean;
    nsfwEnabled: boolean;
    disabledGameSlugs?: string[];
  };
  groupRental?: {
    enabled: boolean;
    priceMonthly: number;
    graceDays: number;
    autoRenewPix: boolean;
  };
  customBotTexts?: Record<string, string>;
  cooldownsConfig?: {
    globalSeconds?: number;
    byCategory?: Record<string, number>;
    byCommand?: Record<string, number>;
  };
  groupCategory?: GroupCategory;
  groupCategoryManual?: boolean;
  customTags?: string[];
  miniApp?: {
    enabled: boolean;
    allowAdminWebLink: boolean;
    allowMemberWebLink: boolean;
    menuStyle?: 'native_buttons' | 'poll_menu' | 'clean_card';
    welcomeCardSubtitle?: string;
    sessionTimeoutSeconds?: number;
  };
  stickerStyleDefault?: StickerModelStyle;
  allowAiStickerCommandsForMembers?: boolean;
  aiBehavior?: {
    memberTone: string;
    adminTone: string;
    memoryWindow: number;
    maxReplyChars: number;
    reactWithEmoji?: boolean;
    antiLoopMaxReplies15s: number;
  };
  entryCaptcha?: {
    enabled: boolean;
    mode: 'math' | 'keyword';
    timeoutSeconds: number;
    actionOnFail: 'kick' | 'warn_only' | 'notify_admins';
  };
  antiScam?: {
    enabled: boolean;
    blockShorteners: boolean;
    minTrustScoreForLinks: number;
    penalty: ProtectionPenalty;
  };
  nightPreWarningMinutes?: number;
  dailySummary?: {
    enabled: boolean;
    sendTime: string;
    minMessages: number;
  };
  nexusMind?: {
    enabled: boolean;
    learnFromMessages: boolean;
    rememberPeople: boolean;
    adminCrossGroupMemory: boolean;
    autoCaptureMoments: boolean;
    autoCreateMemes: boolean;
    organicMomentCooldownMinutes: number;
    useInternalBrainFallback: boolean;
    allowAdminToolCalling: boolean;
  };
  voiceReply?: {
    enabled: boolean;
    replyAudioWithAudio: boolean;
    provider: 'auto_natural' | 'gemini_live' | 'gemini_tts' | 'auto_free' | 'openai_tts' | 'elevenlabs';
    voiceName: string;
    voiceStyle?: string;
  };
  staffNotifications?: {
    enabled: boolean;
    onModerationDelete: boolean;
    onAdminActions: boolean;
    onX9Events: boolean;
    onMemberJoinLeave: boolean;
    includeGroupLink: boolean;
    includePanelLink: boolean;
  };
  studies?: {
    enabled: boolean;
    theme: string;
    style: 'acolhedor_profundo' | 'academico_pratico' | 'debate_provocativo' | 'quiz_interativo';
    scheduleMode: 'manual' | 'daily' | 'weekdays' | 'interval_hours';
    postTime: string;
    intervalHours: number;
    minHumanMessagesBetween: number;
    questionsCount: number;
    analyzeMemberReplies: boolean;
    replyCooldownSeconds: number;
    maxBotRepliesPerStudy: number;
    autoConcludeHours: number;
    rewardGold: number;
    rewardXp: number;
  };
  pdfAssistant?: {
    enabled: boolean;
    autoDetectInChat: boolean;
    allowWebSearch: boolean;
    maxFileSizeMb: number;
    cooldownSeconds: number;
  };
  topicRedirect?: {
    enabled: boolean;
    allowedTopicSummary: string;
    freeWarningsBeforeStrike: number;
    persistenceWindowHours: number;
    deleteOnFriendlyWarning: boolean;
    strikePenaltyOnPersist: ProtectionPenalty;
    useAiClassifier: boolean;
    rules: Array<{
      id: string;
      topicLabel: string;
      keywords: string[];
      targetGroupId?: string | null;
      targetGroupJid?: string | null;
      targetGroupName: string;
      targetInviteUrl?: string | null;
      customHint?: string;
    }>;
  };
}

export interface PanelInboxMessage {
  id: string;
  instanceId: string | null;
  chatJid: string;
  senderJid: string;
  senderName: string | null;
  groupJid: string | null;
  groupName: string | null;
  direction: 'IN' | 'OUT';
  isDm: boolean;
  messageText: string;
  quotedBotText: string | null;
  waMessageId: string | null;
  readByPanel: boolean;
  repliedAt: string | null;
  createdAt: string | null;
}

export interface GroupRentalHistoryItem {
  id: string;
  groupJid: string;
  groupName: string | null;
  paymentId: string | null;
  provider: string;
  amount: number;
  daysAdded: number;
  previousExpiresAt: string | null;
  newExpiresAt: string | null;
  renewedBy: string | null;
  createdAt: string | null;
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
  groupCategory?: GroupCategory;
  customTags?: string[];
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
  inviteCode?: string | null;
  inviteUrl?: string | null;
  inviteRotatedAt?: string | null;
  inviteNextRotateAt?: string | null;
  inviteAutoRotateHours?: number;
  inviteAutoRevokeLeak?: boolean;
  inviteLastReason?: string | null;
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
  moduleKey?: string;
  execCount?: number;
  deniedCount?: number;
  lastExecutedAt?: string | null;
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
  presentationStatus:
    | 'PENDING'
    | 'APPROVED'
    | 'EXEMPT'
    | 'REJECTED'
    | 'ON_HOLD'
    | 'EXPIRED_REMOVED'
    | 'EXPIRED_WARNED';
  joinedAt: string;
  deadlineAt: string | null;
  pvWarningSentAt: string | null;
  midwayReminderSentAt: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  presentationText: string | null;
  lastPresentationText?: string | null;
  holdReason?: string | null;
  holdUntil?: string | null;
  forwardedToAdminsAt?: string | null;
  reviewNote?: string | null;
  reviewedAt?: string | null;
  warnsCount: number;
}

export interface BlacklistEntry {
  id: string;
  tenantId: string;
  scope: 'GLOBAL' | 'COMMUNITY' | 'GROUP';
  targetScopeId: string | null;
  entryType: 'PHONE' | 'DDI_BLOCK' | 'DDD_BLOCK' | 'WHITELIST_EXCEPTION';
  phoneOrDdi: string;
  dddCode?: string | null;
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
  | 'ai'
  | 'groups'
  | 'library_studies'
  | 'reviews'
  | 'commands'
  | 'posts'
  | 'integrations'
  | 'logs'
  | 'billing'
  | 'faq'
  | 'superadmin'
  // Aliases legados redirecionados automaticamente no App.tsx
  | 'mcp_setup'
  | 'presentations'
  | 'blacklist'
  | 'omnichannel'
  | 'workflows'
  | 'webhooks';

export interface DeepNavigationTarget {
  subTab?: string;
  openGroupId?: string;
  openCommunityId?: string;
  openSecurityModal?: boolean;
  openPwaModal?: boolean;
  faqCategory?: string;
  faqItemId?: string;
  filter?: string;
}

export interface OverviewSummary {
  generatedAt: string;
  alerts: Array<{
    id: string;
    severity: 'critical' | 'warn' | 'info';
    title: string;
    description: string;
    actionLabel: string;
    tab: AppTab;
    subTab?: string;
    openSecurityModal?: boolean;
  }>;
  planUsage: {
    planName: string;
    subscriptionStatus: SubscriptionStatus;
    trialDaysLeft: number | null;
    currentPeriodEnd: string | null;
    chips: { used: number; connected: number; max: number };
    groups: { used: number; admin: number; locked: number; max: number };
    communities: { used: number; withStaff: number; max: number };
    ai: {
      used: number;
      limit: number;
      byokConfigured: boolean;
      vaultProvidersCount: number;
      aiName: string;
      aiPersonality: string;
    };
  };
  instances: Array<{
    id: string;
    name: string;
    role: InstanceRole;
    status: InstanceStatus;
    userPhone: string | null;
    userName: string | null;
    dailySentCount: number;
    dailyLimit: number;
    warmupEnabled: boolean;
    autoFailover: boolean;
    failoverPriority: number;
    error: string | null;
    lastConnectedAt: string | null;
  }>;
  communities: Array<{
    id: string;
    name: string;
    adminGroupName: string | null;
    groupsCount: number;
    adminGroupsCount: number;
    totalParticipants: number;
  }>;
  groupsSummary: {
    total: number;
    adminCount: number;
    memberCount: number;
    lockedCount: number;
    totalParticipants: number;
    protectionsBreakdown: {
      botEnabled: number;
      presentationEnabled: number;
      nightModeEnabled: number;
      aiEnabled: number;
      antiLinkEnabled: number;
      antiFloodEnabled: number;
      antiRaidEnabled: number;
      blockInternational: number;
      enforceBlacklist: number;
      x9Enabled: number;
      economyEnabled: number;
    };
    topGroups: Array<{
      id: string;
      groupJid: string;
      name: string;
      communityName: string | null;
      botIsAdmin: boolean;
      isLocked: boolean;
      participantsCount: number;
      botEnabled: boolean;
      aiEnabled: boolean;
      presentationEnabled: boolean;
      nightModeEnabled: boolean;
      antiLinkActive: boolean;
      x9Enabled: boolean;
    }>;
  };
  presentations: {
    pending: number;
    approved: number;
    exempt: number;
    removed: number;
    warned: number;
    pendingPreview: Array<{
      id: string;
      memberName: string;
      memberPhone: string | null;
      groupId: string | null;
      groupName: string;
      deadlineAt: string | null;
    }>;
  };
  moderation: {
    totalHashes: number;
    approvedHashes: number;
    blockedHashes: number;
    pendingReviews: number;
    totalCacheHits: number;
    tokensSaved: number;
    universalBlacklistCount: number;
    universalWhitelistCount: number;
    activeMutes: number;
    activeStrikes: number;
    recentEvents: Array<{
      id: string;
      title: string;
      category: string;
      severity: string;
      groupName: string | null;
      actionTaken: string | null;
      createdAt: string;
    }>;
  };
  blacklist: {
    localPhones: number;
    localDdis: number;
    localWhitelist: number;
    localTotal: number;
    universalBlacklist: number;
    universalWhitelist: number;
  };
  automation: {
    commandsTotal: number;
    commandsEnabled: number;
    commandsCustom: number;
    workflowsTotal: number;
    workflowsActive: number;
    workflowsExecutions: number;
    workflowErrors7d: number;
    workflowsPreview: Array<{
      id: string;
      name: string;
      triggerType: string;
      isActive: boolean;
      executionCount: number;
    }>;
    outboundWebhooksTotal: number;
    outboundWebhooksActive: number;
    outboundWebhookFailures: number;
    inboundWebhooksTotal: number;
    inboundWebhooksActive: number;
    inboundWebhookHits: number;
    scheduledMessagesTotal: number;
    scheduledMessagesActive: number;
    scheduledPreview: Array<{
      id: string;
      title: string;
      groupId: string | null;
      groupName: string;
      scheduleTime: string;
      messageType: string;
      isActive: boolean;
    }>;
  };
  securityAndApi: {
    twoFactorEnabled: boolean;
    twoFactorMethod: string;
    alertsEnabled: boolean;
    alertWhatsappPhone: string | null;
    activeSessionsCount: number;
    apiKeysCount: number;
    oauthClientsCount: number;
    aiReady: boolean;
  };
  billingSummary: {
    paymentsCount: number;
    totalApprovedBrl: number;
    lastPaidAt: string | null;
  };
  recentLogs: AuditLogEntry[];
}

export type AdvisorTone =
  | 'animador'
  | 'criativo'
  | 'serio'
  | 'brincalhao'
  | 'acolhedor'
  | 'vendas'
  | 'educativo';

export interface AiConfigRecommendation {
  targetType: 'group' | 'community';
  targetId: string;
  targetName: string;
  tone: AdvisorTone;
  toneLabel: string;
  generationMode: 'ai_gemini' | 'heuristic_fallback';
  detectedCategory: string;
  analysisSummary: string;
  highlights: string[];
  configPatch: {
    botEnabled: boolean;
    commandsEnabled: boolean;
    deleteCommandMessages: boolean;
    aiEnabled: boolean;
    aiTriggerMode: 'mention_or_reply' | 'active_debate' | 'keywords';
    aiKeywords: string[];
    aiCooldownSeconds: number;
    aiCustomGroupPersona: string;
    welcomeBannerEnabled: boolean;
    presentationEnabled: boolean;
    presentationMinutes: number;
    presentationActionOnExpire: 'kick' | 'warn_only' | 'notify_admins';
    pvWarningEnabled: boolean;
    pvWarningMinutesBefore: number;
    midwayReminderEnabled: boolean;
    exemptVeteransFromCommunity: boolean;
    requireIntroFields: boolean;
    welcomeRequiredFields: string[];
    introCriteriaPrompt: string;
    autoApproveJoinRequests: boolean;
    autoSendHistoryOnJoin: boolean;
    antiLinkMode: 'off' | 'whatsapp_groups_only' | 'whitelist_only' | 'block_all';
    antiLinkPenalty: 'delete_warn' | 'strike' | 'kick';
    antiFloodEnabled: boolean;
    antiFloodMaxMessages: number;
    antiFloodWindowSeconds: number;
    antiToxicEnabled: boolean;
    strikesEnabled: boolean;
    maxStrikesBeforeKick: number;
    antiRaidEnabled: boolean;
    enforceGlobalBlacklist: boolean;
    nightModeEnabled: boolean;
    nightCloseTime: string;
    nightOpenTime: string;
    nightTimezone: string;
    x9: { enabled: boolean };
    greeting: {
      enabled: boolean;
      cooldownMinutes: number;
      morningMessage: string;
      afternoonMessage: string;
      nightMessage: string;
    };
    autoSticker: { enabled: boolean };
    leveling: { enabled: boolean };
    economy: { enabled: boolean };
    fun: { enabled: boolean };
    templates: GroupTemplates;
  };
  communitySummarySuggestion?: string | null;
  analyzedSignals: {
    participantsCount: number;
    linkedGroupsCount: number;
    recentMessagesCount: number;
    hasDescription: boolean;
    isAnnouncementGroup?: boolean;
  };
  currentDiffs?: ConfigDiffItem[];
}

export type PostListStatus = 'draft' | 'active' | 'paused' | 'completed' | 'archived';
export type PostTargetScope = 'selected_groups' | 'community' | 'all_bot_groups';
export type PostRotationMode = 'sequential' | 'random_shuffle' | 'single_pass';
export type PostScheduleMode = 'fixed_times' | 'interval' | 'manual_only';
export type PostChipStrategy = 'tenant_circulation' | 'round_robin_list' | 'pinned_instance';
export type PostAiMode = 'none' | 'audit_only' | 'copilot_rewrite';
export type PostItemAiMode = 'inherit' | PostAiMode;
export type PostContentType = 'text' | 'link' | 'image' | 'video' | 'audio' | 'document' | 'sticker' | 'poll';
export type PostTone = 'vendas' | 'urgencia' | 'informativo' | 'animador' | 'executivo' | 'educativo' | 'descontraido';
export type PostMentionMode = 'none' | 'admins' | 'all_silent';

export interface PostExtraMediaItem {
  mediaAssetId?: string | null;
  mediaUrl?: string | null;
  mediaType: 'image' | 'video' | 'document';
  fileName?: string | null;
  caption?: string | null;
}

export interface PostLinkItem {
  url: string;
  label?: string;
  appendUtm?: boolean;
}

export interface PostAiAnalysis {
  overallScore: number;
  clarityScore: number;
  engagementScore: number;
  antiSpamScore: number;
  generationMode: 'ai_router' | 'heuristic_fallback';
  modelUsed: string | null;
  imageSummary?: string | null;
  estimatedReachMembers?: number;
  targetGroupsCount?: number;
  targetEngagementNote?: string | null;
  detectedLinks: string[];
  linkWarnings: string[];
  strengths: string[];
  warnings: string[];
  improvements: string[];
  bestPostingWindows: string[];
  suggestedRewrite?: string | null;
  analyzedAt: string;
}

export interface PostMediaAsset {
  id: string;
  tenantId: string;
  fileName: string;
  mediaType: 'image' | 'video' | 'audio' | 'document' | 'sticker';
  mimeType: string;
  sizeBytes: number;
  originalSizeBytes: number;
  width: number | null;
  height: number | null;
  sha256: string;
  url: string;
  createdAt: string;
}

export interface PostList {
  id: string;
  tenantId: string;
  name: string;
  description: string | null;
  category: string;
  status: PostListStatus;
  targetScope: PostTargetScope;
  targetCommunityId: string | null;
  targetGroupJids: string[];
  excludeGroupJids: string[];
  rotationMode: PostRotationMode;
  loopEnabled: boolean;
  currentItemIndex: number;
  itemsPerRun: number;
  scheduleMode: PostScheduleMode;
  scheduleTimes: string[];
  intervalMinutes: number;
  weekdays: number[];
  timezone: string;
  activeWindowStart: string;
  activeWindowEnd: string;
  startsAt: string | null;
  endsAt: string | null;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastRunSlotKey: string | null;
  chipStrategy: PostChipStrategy;
  pinnedInstanceId: string | null;
  chipRrCursor: number;
  interGroupDelayMinSec: number;
  interGroupDelayMaxSec: number;
  simulateTyping: boolean;
  cleanupPreviousPost: boolean;
  pinMessage: boolean;
  pinDurationHours: number;
  mentionMode: PostMentionMode;
  autoDeleteAfterMinutes: number;
  defaultAiMode: PostAiMode;
  aiTone: PostTone;
  aiPerGroupVariation: boolean;
  aiCustomBriefing: string | null;
  totalRuns: number;
  totalMessagesSent: number;
  totalFailures: number;
  itemsCount?: number;
  enabledItemsCount?: number;
  estimatedReachMembers?: number;
  createdAt: string;
  updatedAt: string;
}

export interface PostListItem {
  id: string;
  tenantId: string;
  listId: string;
  sortOrder: number;
  isEnabled: boolean;
  title: string;
  contentType: PostContentType;
  textBody: string;
  links: PostLinkItem[];
  mediaAssetId: string | null;
  mediaUrl: string | null;
  mediaMimeType: string | null;
  mediaFilename: string | null;
  extraMedia: PostExtraMediaItem[];
  pollOptions: string[];
  pollSelectableCount: number;
  mentionModeOverride: 'inherit' | PostMentionMode;
  autoDeleteAfterMinutesOverride: number | null;
  spintaxEnabled: boolean;
  aiMode: PostItemAiMode;
  aiToneOverride: PostTone | null;
  aiPreserveLinks: boolean;
  aiBriefing: string | null;
  aiAnalysis: PostAiAnalysis | null;
  aiScore: number | null;
  aiLastAnalyzedAt: string | null;
  sendCount: number;
  lastSentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PostDispatchLog {
  id: string;
  tenantId: string;
  runId: string;
  listId: string;
  listName: string | null;
  itemId: string;
  itemTitle: string | null;
  groupJid: string;
  groupName: string | null;
  instanceId: string | null;
  instanceName: string | null;
  contentType: PostContentType;
  aiModeUsed: PostAiMode;
  aiModelUsed: string | null;
  renderedText: string | null;
  links: PostLinkItem[];
  mediaSource: string | null;
  waMessageId: string | null;
  deletedPreviousMsg: boolean;
  pinnedMsg: boolean;
  pacingDelayMs: number;
  status: 'sent' | 'failed' | 'skipped' | 'dry_run';
  errorMessage: string | null;
  durationMs: number;
  createdAt: string;
}

export interface UpcomingPostSlot {
  listId: string;
  listName: string;
  scheduleMode: PostScheduleMode;
  timezone: string;
  scheduledForIso: string;
  minutesUntil: number;
  nextItemId: string | null;
  nextItemTitle: string | null;
  nextItemContentType: PostContentType | null;
  targetGroupsCount: number;
  chipStrategy: PostChipStrategy;
}

export interface PostAnalytics {
  totalLists: number;
  activeLists: number;
  totalItems: number;
  totalSent: number;
  totalFailed: number;
  successRate: number;
  avgAiScore: number | null;
  sentToday: number;
  byChip: Array<{ instanceId: string; instanceName: string; sent: number; failed: number }>;
  byGroup: Array<{ groupJid: string; groupName: string; sent: number; failed: number }>;
  byContentType: Array<{ contentType: string; sent: number }>;
  dailySeries: Array<{ date: string; sent: number; failed: number }>;
}

export interface PostExecutionResult {
  runId: string;
  listId: string;
  listName: string;
  dryRun: boolean;
  itemsSelectedCount: number;
  groupsTargetCount: number;
  sentCount: number;
  failedCount: number;
  skippedCount: number;
  steps: Array<{
    itemId: string;
    itemTitle: string;
    groupJid: string;
    groupName: string;
    instanceId: string | null;
    instanceName: string | null;
    status: 'sent' | 'failed' | 'skipped' | 'dry_run';
    renderedText: string;
    aiModeUsed: PostAiMode;
    aiModelUsed: string | null;
    mediaSource: string | null;
    waMessageId: string | null;
    deletedPreviousMsg: boolean;
    pinnedMsg: boolean;
    pacingDelayMs: number;
    errorMessage: string | null;
  }>;
}
