export type AIProviderId = 'gemini' | 'openai' | 'anthropic' | 'deepseek' | 'groq' | 'custom';

export type ReasoningEffort = 'low' | 'medium' | 'high' | 'off';

export interface ProviderConfigItem {
  apiKey: string;
  model: string;
  customModel?: string;
  planType: 'free' | 'paid';
  baseURL?: string;
  reasoningEffort?: ReasoningEffort;
  thinkingBudget?: number;
}

export interface AppConfig {
  ai: {
    activeProvider: AIProviderId;
    providers: Record<AIProviderId, ProviderConfigItem>;
  };
  safety: {
    dryRun: boolean;
    minDelaySeconds: number;
    maxDelaySeconds: number;
    intraGroupDelaySeconds?: number;
    sequenceMode?: 'separate_messages' | 'consolidated_catalog';
    variationMode?: 'rotate_variations' | 'fixed_template';
    cooldownDaysPerGroup: number;
    maxPostsPerDay: number;
    skipGroupsWithoutRules: boolean;
    autoSchedule?: {
      enabled: boolean;
      checkIntervalMinutes: number;
      autoStartQueue: boolean;
    };
  };
  server: {
    port: number;
  };
  systemSetupCompleted?: boolean;
}

export interface PromotionItem {
  id: string;
  title: string;
  link: string;
  niche: string;
  description: string;
  customTemplate?: string;
  variations?: string[];
  stats?: {
    postsCount: number;
    lastPostedAt?: string | null;
  };
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WhatsAppGroupTarget {
  id: string;
  name: string;
  description: string;
  isReadOnly: boolean;
  participantsCount: number;
  ownerPhone?: string | null;
  admins?: { id: string; phone: string; isAdmin: boolean; isSuperAdmin: boolean }[];
  adminsCount?: number;
  iAmAdmin?: boolean;
  isOwner?: boolean;
  isBotActive?: boolean;
  lastPostedAt?: string | null;
  source: 'whatsapp_sync' | 'manual_link';
  manualLink?: string;
  assignedListIds?: string[];
  linkedParent?: string | null;
  communityId?: string | null;
  isCommunity?: boolean;
  isCommunityAnnounce?: boolean;
  aiClassification?: {
    canPost: boolean;
    reason: string;
    matchedPromotionId?: string | null;
    riskLevel?: 'low' | 'medium' | 'high';
  };
}

export interface GroupScheduleList {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  scheduleType: 'all_days' | 'weekdays' | 'weekends' | 'custom_days';
  customDays?: number[];
  timeWindow?: {
    startHour: number;
    endHour: number;
  };
  groupIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface QueueItem {
  id: string;
  groupId: string;
  groupName: string;
  promotionId?: string | null;
  promotionTitle?: string | null;
  promotionLink?: string | null;
  generatedMessage?: string;
  promotionsCount: number;
  promotions: {
    promotionId: string;
    promotionTitle: string;
    promotionLink: string;
    message: string;
  }[];
  sentCount?: number;
  reason: string;
  canPost: boolean;
  status: 'pending' | 'processing' | 'posted' | 'simulated' | 'rejected' | 'failed';
  errorMessage?: string;
  createdAt: string;
  processedAt?: string;
}

export interface PostingHistoryEntry {
  id: string;
  timestamp: string;
  groupId: string;
  groupName: string;
  promotionId: string | null;
  promotionTitle: string | null;
  promotionLink: string | null;
  status: 'sent' | 'simulated' | 'rejected' | 'failed';
  reason: string;
  messageContent?: string;
}

export interface AppNotification {
  id: string;
  type: 'publication' | 'error' | 'verification' | 'system' | 'info';
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  link?: string;
}

export interface BlacklistEntry {
  id: string;
  pattern: string;
  type: 'exact_number' | 'prefix' | 'regex';
  name?: string;
  phone?: string;
  profilePictureUrl?: string;
  countryCode?: string;
  countryName?: string;
  stateRegion?: string;
  carrierOrOrigin?: string;
  riskScore?: number;
  reason: string;
  source: 'community' | 'threat_intel' | 'manual' | 'ai_detected' | 'auto_ban';
  threatLevel: 'medium' | 'high' | 'critical';
  addedAt: string;
  notes?: string;
  evidenceDetails?: string;
  reportedBy?: string;
  hitsCount?: number;
}

export interface MemberPresentationConfig {
  enabled: boolean;
  deadlineHours: number; // default 24h
  welcomeTemplate: string; // Mensagem com {membro}, {nome}, {grupo}, {prazo}
  autoKickOnTimeout: boolean;
  notifyOnTimeout: boolean;
  timeoutKickMessage?: string;
  confirmOnPresentation?: boolean;
  confirmMessage?: string;
  alreadyPresentedWelcomeTemplate?: string;
  pvWarningTemplate?: string;
  managedGroupIds?: string[];
}

export interface PendingMemberPresentation {
  id: string;
  groupId: string;
  groupName: string;
  communityId?: string | null;
  participantJid: string;
  phone: string;
  joinedAt: string;
  deadlineAt: string;
  deadlineHours: number;
  welcomeSent: boolean;
  warningSent?: boolean;
  warningSentAt?: string | null;
  presented: boolean;
  presentedAt?: string | null;
  removed: boolean;
  removedAt?: string | null;
  notes?: string;
}

export interface GroupSpecificSecurityConfig {
  groupId: string;
  requirePresentation?: boolean;
  presentationDeadlineHours?: number;
  autoKickNoPresentation?: boolean;
  nightModeEnabled?: boolean;
  antiLinkEnabled?: boolean;
  antiSpamEnabled?: boolean;
  humanizedChatEnabled?: boolean;
}

export interface HumanizedChatConfig {
  enabled: boolean;
  triggerMode: 'mentions_or_replies' | 'all_messages' | 'sensitive_only';
  respondInGroups: boolean;
  respondInPrivate: boolean;
  humanizationLevel: 'high' | 'medium' | 'natural';
  simulateTypingDelay: boolean;
  typingDelaySeconds: number;
  personalityPrompt: string;
  deflectionRules: {
    enabled: boolean;
    sensitiveKeywords: string[];
    tagAdminsOnDeflection: boolean;
    customAdminPhones: string[];
    deflectionInstructions: string;
  };
}

export interface GroupSecurityConfig {
  enabled?: boolean;
  mode?: 'recommended' | 'strict' | 'custom';
  suppressSyncNotifications?: boolean;
  activeGroupIds?: string[];
  perGroupConfig?: Record<string, GroupSpecificSecurityConfig>;
  presentation?: MemberPresentationConfig;
  humanizedChat?: HumanizedChatConfig;
  joinRequests?: {
    enabled: boolean;
    autoReview: boolean;
    action: 'approve_if_clean' | 'approve_all' | 'reject_all';
    rejectBlacklisted: boolean;
    rejectInternational: boolean;
  };
  antiInternational?: {
    enabled: boolean;
    allowedCountryCodes: string[];
    whitelistedNumbers?: string[]; // Numeros internacionais confiaveis autorizados
    allowIfAddedByAdmin?: boolean; // Permite numeros adicionados diretamente por administradores
    action: 'kick' | 'alert_only';
    customAlertMessage?: string;
  };
  blacklist?: {
    enabled: boolean;
    blockedNumbers: string[];
    enableThreatIntelFeeds?: boolean; // Consulta feeds comunitarios e listas de ameacas conhecidas
    action: 'kick_only' | 'alert_only';
  };
  botDefense?: {
    enabled: boolean;
    kickVirtualVoip: boolean;
    antiRaid: boolean;
    maxJoinsWindowSeconds: number;
    maxJoinsThreshold: number;
    autoRevokeInviteLinkOnRaid: boolean;
  };
  mediaPolicy?: {
    enabled: boolean;
    allowImages: boolean;
    allowVideos: boolean;
    allowAudios: boolean;
    allowStickers: boolean;
    allowDocuments: boolean;
    blockStickerFlood: boolean;
    action: 'delete_only' | 'delete_and_warn';
  };
  antiSpam?: {
    enabled: boolean;
    maxMessagesPerWindow: number;
    windowSeconds: number;
    blockDuplicateMessages: boolean;
    action: 'delete_only' | 'delete_and_warn' | 'delete_and_kick';
    maxPublicationsPerMember?: number; // Limite de publicacoes/links por membro (ex: 3 permitidas)
    publicationWindowHours?: number; // Janela de apuracao do limite em horas (ex: 24h)
    publicationAction?: 'delete_and_warn' | 'delete_and_kick';
    publicationExceededMessage?: string;
  };
  antiLink?: {
    enabled: boolean;
    blockWhatsappLinks: boolean;
    blockTelegramLinks: boolean;
    blockAllLinks: boolean;
    allowLinksInLinkGroups?: boolean; // Permite links em grupos de divulgacao/links
    checkMaliciousOnly?: boolean; // Inspecao inteligente: bloqueia apenas golpes/links maliciosos
    action: 'delete_and_warn' | 'delete_and_kick' | 'warn_only';
    maxWarningsBeforeKick: number;
  };
  antiCrash?: {
    enabled: boolean;
    maxMessageLength: number;
    action: 'delete_and_kick' | 'delete_and_warn';
  };
  badWords?: {
    enabled: boolean;
    words: string[];
    action: 'delete_and_warn' | 'delete_only';
  };
  nightMode?: {
    enabled: boolean;
    closeHour: number; // ex: 22
    closeMinute?: number; // ex: 0
    openHour: number;  // ex: 8
    openMinute?: number; // ex: 0
    sendAnnouncements?: boolean;
    closeMessage?: string;
    openMessage?: string;
    managedGroupIds?: string[];
  };
  autoRevokeInvite?: {
    enabled: boolean;
    intervalType: 'days' | 'weeks' | 'months';
    intervalValue: number;
    lastRevokedAt?: { [groupId: string]: string };
    targetGroupMode?: 'all_admin' | 'selected';
    selectedGroupIds?: string[];
  };
  adminCommands?: {
    enabled: boolean;
    prefix: string;
  };
  welcome?: {
    enabled: boolean;
    message: string;
  };
  farewell?: {
    enabled: boolean;
    message: string;
  };
  visionDefense?: {
    enabled: boolean;
    strictness?: 'safe' | 'moderate' | 'strict'; // 'safe' preserva postagens normais de vendas, fotos e banners
    blockQrCodePix: boolean;
    blockPhishingBanners: boolean;
    blockAdultContent: boolean;
    action: 'delete_only' | 'delete_and_warn' | 'delete_and_kick';
    warningMessage?: string;
  };
}

export interface GroupAuditItem {
  groupId: string;
  groupName: string;
  category: 'divulgacao_links' | 'comercial_vendas' | 'espiritual_oraculos' | 'educacional_aulas' | 'comunidade_geral' | 'grupo_fechado';
  riskLevel: 'low' | 'medium' | 'high';
  postingSafety: 'safe' | 'caution' | 'restricted';
  rulesSummary: string;
  recommendedMode: 'recommended' | 'strict';
  recommendedBotActive: boolean;
  recommendedActions: string[];
  vulnerabilitiesFound: string[];
  suggestedSchedule?: {
    closeHour: number;
    openHour: number;
  };
}

export interface DeepGroupAuditReport {
  timestamp: string;
  totalGroups: number;
  overallHealthScore: number;
  safeForPostingCount: number;
  highRiskCount: number;
  adminControlledCount: number;
  groups: GroupAuditItem[];
  executiveSummary: string;
}

export interface GroupSecurityEvent {
  id: string;
  timestamp: string;
  groupId: string;
  groupName: string;
  participantId: string;
  participantPhone: string;
  action: 'join' | 'leave' | 'remove' | 'warn' | 'link_revoked' | 'msg_deleted' | 'group_closed' | 'group_opened' | 'promote' | 'demote' | 'request_approved' | 'request_rejected' | 'presentation_welcome' | 'presentation_done' | 'presentation_kick' | 'presentation_pv_warning' | 'humanized_chat_reply' | 'description_updated';
  details: string;
  flag?: 'blacklist' | 'international' | 'bot_detected' | 'anti_link' | 'malicious_link' | 'anti_flood' | 'anti_crash' | 'bad_words' | 'admin_command' | 'presentation_timeout' | 'presentation_completed' | 'sensitive_deflection' | 'normal' | string;
  automatedActionTaken?: string;
}

export interface PendingJoinRequest {
  groupId: string;
  groupName: string;
  participantJid: string;
  phone: string;
  requestMethod: string;
  requestTime: string;
  isSafe: boolean;
  threatReason?: string | null;
  isBlacklisted?: boolean;
  isInternational?: boolean;
}

export interface WhatsAppStatus {
  status: 'disconnected' | 'connecting' | 'connected' | 'qr_ready';
  userPhone: string | null;
  userName: string | null;
  userLid: string | null;
  lastConnectedAt: string | null;
  errorMessage: string | null;
  error?: string | null;
  qrAvailable: boolean;
  qrCodeDataUrl: string | null;
  pairingCode?: string | null;
}

export interface AutomationProgress {
  status: 'idle' | 'running' | 'paused' | 'completed' | 'error';
  totalQueue: number;
  processedCount: number;
  approvedCount: number;
  rejectedCount: number;
  currentGroupName?: string;
  countdownSeconds?: number;
  logs: {
    id: string;
    timestamp: string;
    level: 'info' | 'success' | 'warn' | 'error';
    message: string;
  }[];
}

export interface PerformanceMetrics {
  totalSent: number;
  totalSimulated: number;
  totalRejected: number;
  totalFailed: number;
  successRate: number;
  postsToday: number;
  maxPostsPerDay: number;
  topPromotions: {
    id: string;
    title: string;
    niche: string;
    postsCount: number;
    lastPostedAt?: string | null;
  }[];
  recentActivity: PostingHistoryEntry[];
}

export interface UserPublicProfile {
  id: string;
  username: string;
  email?: string | null;
  secondary_email?: string | null;
  phone: string;
  secondary_phone?: string | null;
  name: string;
  role: 'superhiperadmin' | 'superadmin' | 'admin' | 'user';
  is_active: boolean;
  billing_status?: 'active' | 'paused' | 'blocked';
  payment_due_day?: number;
  plan_name?: string;
  plan_value?: number;
  is_trial?: boolean;
  trial_ends_at?: string | null;
  last_billing_notified_at?: string | null;
  must_change_password?: boolean;
  two_factor_enabled?: boolean;
  two_factor_channel?: 'whatsapp' | 'email' | 'sms' | 'all';
  failed_login_attempts: number;
  is_locked: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface LoginResponse {
  message?: string;
  user?: UserPublicProfile;
  token?: string;
  requires2FA?: boolean;
  twoFactorTempToken?: string;
  twoFactorChannel?: 'whatsapp' | 'email' | 'sms' | 'all';
  maskedDestination?: string;
  mustChangePassword?: boolean;
  emergencyCode?: string;
  externalDeliveryFailed?: boolean;
  deliverySummary?: {
    whatsapp?: { attempted: boolean; delivered: boolean; reason?: string };
    email?: { attempted: boolean; delivered: boolean; reason?: string; recipient?: string };
    sms?: { attempted: boolean; delivered: boolean; reason?: string };
  };
  availableChannels?: Array<'whatsapp' | 'email' | 'sms'>;
  deviceTrusted?: boolean;
}

export interface ForgotPasswordResponse {
  message: string;
  maskedPhone: string;
}

export interface SecurityAuditLog {
  id: string;
  event_type: string;
  username: string | null;
  user_id: string | null;
  ip_address: string;
  user_agent: string | null;
  details: any | null;
  created_at: string;
}


export interface NetworkProxy {
  id: string;
  name: string;
  protocol: 'http' | 'https' | 'socks5';
  host: string;
  port: number;
  username?: string | null;
  password?: string | null;
  isActive: boolean;
  lastTestedAt?: string | null;
  lastStatus?: 'online' | 'offline' | 'error' | null;
  lastLatencyMs?: number | null;
  lastIpDetected?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface WhatsAppInstance {
  id: string;
  userId?: string | null;
  name: string;
  phoneNumber?: string | null;
  status: 'connected' | 'connecting' | 'disconnected' | 'qrcode';
  qrCode?: string | null;
  proxyId?: string | null;
  proxyName?: string | null;
  dailyMessagesSent: number;
  maxDailyMessages: number;
  isActive: boolean;
  lastActivityAt?: string | null;
  createdAt: string;
}

export interface ChipWarmingSchedule {
  id: string;
  name: string;
  sourceInstanceId: string;
  sourceInstanceName?: string;
  targetInstanceId: string;
  targetInstanceName?: string;
  intervalMinutesMin: number;
  intervalMinutesMax: number;
  messagesPool: string[];
  isActive: boolean;
  lastSentAt?: string | null;
  createdAt: string;
}

export interface SystemNotificationsConfig {
  id: string;
  telegramEnabled: boolean;
  telegramBotToken?: string | null;
  telegramChatId?: string | null;
  discordEnabled: boolean;
  discordWebhookUrl?: string | null;
  notifyDisconnect: boolean;
  notifyRaidAttack: boolean;
  notifyUserLock: boolean;
  notifyQueueFinished: boolean;
}

export interface ApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  permissions: string[];
  rateLimitPerMinute: number;
  isActive: boolean;
  lastUsedAt?: string | null;
  createdAt: string;
  secretKey?: string;
}

export interface SwarmAgent {
  id: string;
  name: string;
  role: string;
  avatar: string;
  archetype: 'strict_admin' | 'hot_lead' | 'skeptical_critic' | 'engaged_member' | 'cautious_buyer';
  bio: string;
  reaction?: string;
  sentiment: 'positive' | 'neutral' | 'negative' | 'critical';
  wouldReport: boolean;
  wouldClick: boolean;
}

export interface SwarmPredictionResult {
  id: string;
  timestamp: string;
  inputMessage: string;
  niche: string;
  targetType: 'whatsapp_group' | 'instagram' | 'facebook';
  conversionScore: number;
  banRiskScore: number;
  engagementScore: number;
  consensusSummary: string;
  agents: SwarmAgent[];
  criticalObjections: string[];
  suggestedImprovement: string;
  swarmWisdom: string;
}

export interface MediaHashRecord {
  id?: number;
  hash: string;
  media_type: 'image' | 'sticker' | 'video' | 'audio';
  verdict: 'safe' | 'prohibited' | 'suspicious';
  category?: string | null;
  confidence?: number;
  reason?: string | null;
  hit_count: number;
  first_seen_at?: string;
  last_seen_at?: string;
}

export interface MediaHashStats {
  totalHashes: number;
  totalHits: number;
  safeCount: number;
  prohibitedCount: number;
  suspiciousCount: number;
  tokensSavedEstimate: number;
}

export interface AbandonedFunnelStats {
  totalPending: number;
  remindersSent: number;
  recoveredCount: number;
  recoveredAmount: number;
  conversionRate: number;
}

export interface WarmupLogRecord {
  id: string;
  scheduleId?: string | null;
  sourceInstanceId: string;
  targetInstanceId: string;
  sourceName?: string | null;
  targetName?: string | null;
  sourcePhone?: string | null;
  targetPhone?: string | null;
  message: string;
  delaySeconds: number;
  status: string;
  createdAt: string;
}

export interface WarmupEngineStats {
  isActive: boolean;
  totalSchedules: number;
  activeSchedules: number;
  totalExchangesAllTime: number;
  todayExchanges: number;
  recentLogs: WarmupLogRecord[];
}
