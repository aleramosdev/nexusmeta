export type AIProviderId = 'gemini' | 'openai' | 'anthropic' | 'deepseek' | 'groq' | 'custom';

export type BillingTier = 'free' | 'freemium' | 'paid';

export type ReasoningEffort = 'low' | 'medium' | 'high' | 'off';

export interface AIModelOption {
  id: string;
  name: string;
  description: string;
  tier: 'free' | 'paid' | 'both';
  isRecommended?: boolean;
}

export interface AIProviderMeta {
  id: AIProviderId;
  name: string;
  badge: string;
  billingTier: BillingTier;
  billingDescription: string;
  freeTierDetails?: string;
  paidTierDetails?: string;
  signupUrl: string;
  models: AIModelOption[];
  requiresApiKey: boolean;
  defaultModel: string;
}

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

// O que será divulgado pelo usuário (Links & Conteúdo)
export interface PromotionItem {
  id: string;
  title: string;
  link: string;
  niche: string;
  description: string;
  customTemplate?: string;
  variations?: string[]; // 6 variações profissionais anti-ban
  stats?: {
    postsCount: number;
    lastPostedAt?: string | null;
  };
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WhatsAppGroupInfo {
  id: string;
  name: string;
  description: string;
  isReadOnly: boolean;
  isCommunityAnnounce?: boolean;
  participantsCount: number;
  lastPostedAt?: string | null;
}

// Grupo de destino (do WhatsApp ou inserido manualmente)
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
  };
}

// Lista de Grupos com Regras de Programação / Agendamento
export interface GroupScheduleList {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  scheduleType: 'all_days' | 'weekdays' | 'weekends' | 'custom_days';
  customDays?: number[]; // 0 = Domingo, 1 = Segunda, ..., 6 = Sábado
  timeWindow?: {
    startHour: number; // 0 a 23
    endHour: number;   // 0 a 23
  };
  groupIds: string[];
  createdAt: string;
  updatedAt: string;
}

// Progresso de Auditoria em Lote por IA
export interface ClassificationProgress {
  isClassifying: boolean;
  total: number;
  processed: number;
  approved: number;
  restricted: number;
  currentGroupName?: string;
}

// Item na fila de postagens (Representa um grupo alvo com a sequência de publicações)
export interface QueueItem {
  id: string;
  groupId: string;
  groupName: string;
  promotionId?: string | null;
  promotionTitle?: string | null;
  promotionLink?: string | null;
  generatedMessage?: string;
  // Sequência completa de conteúdos para o grupo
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

export interface AIAnalysisResult {
  canPost: boolean;
  matchedPromotionId: string | null;
  matchedPromotionTitle: string | null;
  confidenceScore: number;
  reason: string;
  groupRulesSummary: string;
  generatedMessage: string;
  providerId?: AIProviderId;
  source?: 'provider' | 'deterministic' | 'policy';
  fallbackUsed?: boolean;
  errorCode?: 'NO_CONTENT' | 'PROVIDER_UNAVAILABLE' | 'INVALID_PROVIDER_RESPONSE' | 'POLICY_BLOCK';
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

// Sistema de Notificações
export type NotificationType = 'publication' | 'error' | 'verification' | 'system' | 'info';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  link?: string;
  metadata?: {
    groupId?: string;
    groupName?: string;
    promotionId?: string;
    status?: string;
    [key: string]: any;
  };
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

// ========================================================
// GESTÃO & DEFESA DE GRUPOS (BOT DE ADMINISTRAÇÃO)
// ========================================================
export type GroupEventAction = 'join' | 'leave' | 'remove' | 'warn' | 'link_revoked' | 'msg_deleted' | 'group_closed' | 'group_opened' | 'promote' | 'demote' | 'request_approved' | 'request_rejected' | 'presentation_welcome' | 'presentation_done' | 'presentation_kick' | 'presentation_pv_warning' | 'humanized_chat_reply' | 'description_updated';
export type GroupSecurityFlag = 'blacklist' | 'international' | 'bot_detected' | 'anti_link' | 'malicious_link' | 'anti_flood' | 'anti_crash' | 'bad_words' | 'media_blocked' | 'admin_command' | 'presentation_timeout' | 'presentation_completed' | 'sensitive_deflection' | 'ai_conversation' | 'normal';

export interface GroupSecurityEvent {
  id: string;
  timestamp: string;
  groupId: string;
  groupName: string;
  participantId: string;
  participantPhone: string;
  action: GroupEventAction;
  details: string;
  flag?: GroupSecurityFlag;
  automatedActionTaken?: string;
}

export interface MemberWarning {
  groupId: string;
  phone: string;
  warnCount: number;
  lastWarnAt: string;
  reasons: string[];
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

export interface PendingJoinRequest {
  groupId: string;
  groupName: string;
  communityId?: string | null;
  participantJid: string;
  phone: string;
  requestMethod: string;
  requestTime: string;
  isSafe: boolean;
  threatReason?: string | null;
  isBlacklisted?: boolean;
  isInternational?: boolean;
}

export interface MemberPresentationConfig {
  enabled: boolean;
  deadlineHours: number; // default: 24h
  welcomeTemplate: string; // Mensagem com {membro}, {nome}, {grupo}, {prazo}
  autoKickOnTimeout: boolean;
  notifyOnTimeout: boolean;
  timeoutKickMessage?: string;
  confirmOnPresentation?: boolean;
  confirmMessage?: string;
  alreadyPresentedWelcomeTemplate?: string; // Mensagem para membros que já se apresentaram na mesma comunidade
  pvWarningTemplate?: string; // Mensagem no PV enviada 1h antes da expulsao
  managedGroupIds?: string[]; // IDs dos grupos com apresentacao obrigatoria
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

export interface PendingMemberPresentation {
  id: string;
  groupId: string;
  groupName: string;
  communityId?: string | null;
  participantJid: string;
  phone: string;
  joinedAt: string;
  deadlineAt: string; // ISO string (joinedAt + deadlineHours)
  deadlineHours: number;
  welcomeSent: boolean;
  warningSent?: boolean; // Aviso no privado 1h antes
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

export interface GroupSecurityConfig {
  enabled: boolean;
  mode?: 'recommended' | 'strict' | 'custom';
  suppressSyncNotifications?: boolean;
  activeGroupIds?: string[]; // IDs dos grupos administrados onde o bot esta autorizado a atuar
  perGroupConfig?: Record<string, GroupSpecificSecurityConfig>; // Configuracoes granulares por grupo
  presentation?: MemberPresentationConfig; // Apresentacao obrigatoria de novos membros (com remocao automatica no prazo configurado)
  humanizedChat?: HumanizedChatConfig; // Atendimento humanizado conversacional por IA com desvio seguro e marcacao de adms
  joinRequests?: {
    enabled: boolean;
    autoReview: boolean; // Analisa e aprova/recusa automaticamente pedidos de entrada
    action: 'approve_if_clean' | 'approve_all' | 'reject_all';
    rejectBlacklisted: boolean;
    rejectInternational: boolean;
  };
  antiInternational: {
    enabled: boolean;
    allowedCountryCodes: string[];
    whitelistedNumbers?: string[]; // Numeros internacionais confiaveis autorizados
    allowIfAddedByAdmin?: boolean; // Permite numeros adicionados diretamente por administradores
    action: 'kick' | 'alert_only';
    customAlertMessage?: string;
  };
  blacklist: {
    enabled: boolean;
    blockedNumbers: string[];
    enableThreatIntelFeeds?: boolean; // Consulta feeds comunitarios e listas de ameacas conhecidas
    action: 'kick_only' | 'alert_only';
  };
  botDefense: {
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
  antiLink: {
    enabled: boolean;
    blockWhatsappLinks: boolean;
    blockTelegramLinks: boolean;
    blockAllLinks: boolean;
    allowLinksInLinkGroups?: boolean; // Permite links em grupos de divulgacao/links
    checkMaliciousOnly?: boolean; // Inspecao inteligente: bloqueia apenas golpes/links maliciosos
    action: 'delete_and_warn' | 'delete_and_kick' | 'warn_only';
    maxWarningsBeforeKick: number;
  };
  antiCrash: {
    enabled: boolean;
    maxMessageLength: number;
    action: 'delete_and_kick' | 'delete_and_warn';
  };
  badWords: {
    enabled: boolean;
    words: string[];
    action: 'delete_and_warn' | 'delete_only';
  };
  nightMode: {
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
    intervalValue: number; // ex: 7 dias, 2 semanas, 1 mes
    lastRevokedAt?: { [groupId: string]: string };
    targetGroupMode?: 'all_admin' | 'selected';
    selectedGroupIds?: string[];
  };
  adminCommands: {
    enabled: boolean;
    prefix: string;
  };
  welcome: {
    enabled: boolean;
    message: string;
  };
  farewell: {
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
  overallHealthScore: number; // 0 a 100
  safeForPostingCount: number;
  highRiskCount: number;
  adminControlledCount: number;
  groups: GroupAuditItem[];
  executiveSummary: string;
}

// ----------------------------------------------------------------------------
// NOVOS MODULOS DE LONGO PRAZO & SEGURANCA MAXIMA
// ----------------------------------------------------------------------------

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
  secretKey?: string; // apenas retornado no momento da criacao
}
