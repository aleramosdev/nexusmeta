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
  | 'security'
  | 'group_ops'
  | 'auto_post'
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

export type ProtectionPenalty = 'delete' | 'warn' | 'delete_warn' | 'strike' | 'mute' | 'kick';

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
  activatedAt?: string | null;
  activatedBy?: string | null;
  reason?: string | null;
  channel?: 'whatsapp' | 'panel' | 'auto_guard' | null;
}

export interface SavedGroupPreset {
  id: string;
  name: string;
  description?: string;
  category?: GroupCategory;
  sections: string[];
  configPatch: Partial<GroupConfig>;
  createdAt: string;
}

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

export interface GroupConfig {
  // Controle geral e modularidade granular
  botEnabled: boolean;
  commandsEnabled: boolean;
  deleteCommandMessages: boolean;
  disabledCommandKeys?: string[];
  commandOverrides?: Record<string, GroupCommandOverride>;
  disabledModules?: string[];
  adminOnlyCommands?: boolean;

  // Apresentacao & Boas-vindas encorpadas
  welcomeBannerEnabled: boolean;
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
  welcomeRequiredFields: string[];
  introCriteriaPrompt: string;
  allowMediaPresentation: boolean;
  reactOnApproved: boolean;
  approvedEmoji: string;

  // Entrada & Links (Historico Nativo do WhatsApp — zero envio em PV)
  autoApproveJoinRequests: boolean;
  autoSendHistoryOnJoin: boolean;
  historyMessagesCount: number;
  inviteAutoRotateHours?: number;
  inviteAutoRevokeOnLeak?: boolean;

  // Moderacao Inteligente & Banco Universal de Hash
  aiAnalyzeStickersAndImages: boolean;
  aiAnalyzeAudio: boolean;
  audioSecurityMode?: 'smart_free' | 'review_only' | 'ai_multimodal' | 'off';
  quarantineUncertainMedia: boolean;

  // Blindagem & Moderacao
  antiLinkMode: 'off' | 'whatsapp_groups_only' | 'whitelist_only' | 'block_all';
  antiLinkPenalty: ProtectionPenalty;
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

  // === MÓDULOS AVANÇADOS DE GRUPOS (100% configuráveis por grupo) ===
  extraProtections: {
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

  x9: {
    enabled: boolean;
    notifyDeleted: boolean;
    notifyEdited: boolean;
    notifyPromoted: boolean;
    notifyDemoted: boolean;
    notifyPinned: boolean;
    notifyLinkChanged: boolean;
    notifyJoinApproval: boolean;
  };

  greeting: {
    enabled: boolean;
    sendAudio: boolean;
    voiceStyle?: 'preset_audio' | 'tts' | 'auto';
    cooldownMinutes: number;
    morningMessage: string;
    afternoonMessage: string;
    nightMessage: string;
  };

  autoResponse: {
    enabled: boolean;
    useGlobalPresets: boolean;
    cooldownSeconds: number;
  };

  autoSticker: {
    enabled: boolean;
    deleteOriginal: boolean;
    packName: string;
    authorName: string;
    stickerCommandsEnabled: boolean;
  };

  autoDownload: {
    enabled: boolean;
    platforms: string[];
  };

  inactivity: {
    enabled: boolean;
    daysThreshold: number;
    minMessages: number;
    autoKick: boolean;
  };

  leveling: {
    enabled: boolean;
    xpPerMessage: number;
    xpCooldownSeconds: number;
    announceLevelUp: boolean;
    dailyRankingEnabled: boolean;
    weeklyRankingEnabled: boolean;
    goldRewardPerLevel: number;
  };

  economy: {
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

  fun: {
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

  groupRental: {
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

  // === SUPER-UPGRADE v2: Classificação, Mini-App, Figurinhas, IA Dual, Captcha & Anti-Scam ===
  groupCategory?: GroupCategory;
  groupCategoryManual?: boolean;
  customTags?: string[];
  miniApp?: {
    enabled: boolean;
    allowAdminWebLink: boolean;
    allowMemberWebLink: boolean;
    menuStyle?: 'native_buttons' | 'poll_menu' | 'clean_card';
    welcomeCardSubtitle?: string;
  };
  stickerStyleDefault?: StickerModelStyle;
  allowAiStickerCommandsForMembers?: boolean;
  aiBehavior?: {
    memberTone: string;
    adminTone: string;
    memoryWindow: number;
    maxReplyChars: number;
    reactWithEmoji: boolean;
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
    minTrustScoreForLinks: number;
    blockShorteners: boolean;
    penalty: ProtectionPenalty;
  };
  nightPreWarningMinutes?: number;
  dailySummary?: {
    enabled: boolean;
    sendTime: string;
    minMessages: number;
  };
  // === SUPER-UPGRADE v3: NexusMind IA Evolutiva, Voz PTT & Tool Calling ===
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
  // === SUPER-UPGRADE v5: Estudos & Debates, Buscador PDF e Guardião de Tópico Educado ===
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

export interface TenantOnboardingState {
  completedAt?: string | null;
  dismissedAt?: string | null;
  lastStep?: number;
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
  jti?: string;
  tokenVersion?: number;
  scope?: string;
  oauthClientId?: string;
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

export interface PostMediaAssetMeta {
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

export interface PostListRecord {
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

export interface PostListItemRecord {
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

export interface PostDispatchLogRecord {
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

export interface PostAnalyticsSummary {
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
