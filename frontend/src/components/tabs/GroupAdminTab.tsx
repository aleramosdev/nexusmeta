import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { api } from '../../services/api';
import { StepGuide } from '../common/StepGuide';
import { DeepGroupAuditModal } from '../common/DeepGroupAuditModal';
import { HeroCard, HeroButton, HeroBadge, HeroSwitch } from '../ui';
import type { WhatsAppGroupTarget, BlacklistEntry, PendingMemberPresentation, GroupSecurityEvent, GroupSpecificSecurityConfig } from '../../types';
import {
  ShieldCheckAnimated,
  ClockAnimated,
  SparklesAnimated,
  UsersAnimated,
} from '../icons/animated/index.js';
import {
  Moon as IconsaxMoon,
  ShieldTick as IconsaxShieldTick,
  SecuritySafe,
  MagicStar,
  SliderHorizontal,
  TickCircle as IconsaxTickCircle,
  CloseCircle as IconsaxCloseCircle,
  Danger,
} from 'iconsax-react';
import {
  ShieldCheck,
  ShieldAlert,
  UserCheck,
  Check,
  Moon,
  Sun,
  Lock,
  Unlock,
  Radio,
  UserX,
  AlertTriangle,
  Play,
  RotateCcw,
  Download,
  Upload,
  Users,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Sparkles,
  Plus,
  X,
  Globe,
  Trash2,
  RefreshCw,
  Sliders,
  ChevronDown,
  ChevronUp,
  Image,
  Video,
  Mic,
  Smile,
  FileText,
  Zap,
  BookOpen,
  Info,
  Save,
  MessageSquare,
  Bot,
  MessageCircle,
  Megaphone,
  Settings2,
  Copy,
  ExternalLink,
} from 'lucide-react';

export const GroupAdminTab: React.FC = () => {
  const {
    adminGroups,
    groupSecurityConfig,
    securityEvents,
    refreshGroupAdmin,
    refreshTargets,
    addToast,
    showConfirm,
    userMode,
    setUserMode,
  } = useApp();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'inactive'>('all');
  type GroupAdminSection = 'communities' | 'description-ai' | 'humanized-chat' | 'presentation' | 'security' | 'blacklist' | 'logs';
  const [currentSection, setCurrentSection] = useState<GroupAdminSection>('communities');
  const [isSavingPolicies, setIsSavingPolicies] = useState(false);
  const [isSavingNightMode, setIsSavingNightMode] = useState(false);
  const [isApplyingPreset, setIsApplyingPreset] = useState(false);
  const [showGuideAccordion, setShowGuideAccordion] = useState(false);
  const [showDeepAuditModal, setShowDeepAuditModal] = useState(false);
  const [selectedGroupForConfig, setSelectedGroupForConfig] = useState<WhatsAppGroupTarget | null>(null);
  const [selectedLogEvent, setSelectedLogEvent] = useState<GroupSecurityEvent | null>(null);
  const [isScanningBlacklist, setIsScanningBlacklist] = useState(false);

  // Blacklist Management State
  const [blacklistEntries, setBlacklistEntries] = useState<BlacklistEntry[]>([]);
  const [isLoadingBlacklist, setIsLoadingBlacklist] = useState(false);
  const [blacklistSearch, setBlacklistSearch] = useState('');
  const [showAddBlacklist, setShowAddBlacklist] = useState(false);
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [newPattern, setNewPattern] = useState('');
  const [newName, setNewName] = useState('');
  const [newEvidence, setNewEvidence] = useState('');
  const [newReason, setNewReason] = useState('Golpe ou spam reportado');
  const [newThreatLevel, setNewThreatLevel] = useState<'medium' | 'high' | 'critical'>('high');
  const [bulkImportText, setBulkImportText] = useState('');
  const [bulkImportReason, setBulkImportReason] = useState('Importacao em lote de numeros suspeitos');

  // Night Mode State
  const [nightEnabled, setNightEnabled] = useState(groupSecurityConfig?.nightMode?.enabled ?? false);
  const [closeHour, setCloseHour] = useState(groupSecurityConfig?.nightMode?.closeHour ?? 22);
  const [closeMinute, setCloseMinute] = useState(groupSecurityConfig?.nightMode?.closeMinute ?? 0);
  const [openHour, setOpenHour] = useState(groupSecurityConfig?.nightMode?.openHour ?? 8);
  const [openMinute, setOpenMinute] = useState(groupSecurityConfig?.nightMode?.openMinute ?? 0);
  const [sendAnnounce, setSendAnnounce] = useState(groupSecurityConfig?.nightMode?.sendAnnouncements ?? true);
  const [closeMsg, setCloseMsg] = useState(
    groupSecurityConfig?.nightMode?.closeMessage ||
      'Aviso aos membros: O grupo {grupo} esta temporariamente fechado para mensagens. Desejamos uma excelente noite e descanso a todos! Amanha retornaremos com nossas atividades normalmente.'
  );
  const [openMsg, setOpenMsg] = useState(
    groupSecurityConfig?.nightMode?.openMessage ||
      'Bom dia a todos! O grupo {grupo} esta aberto. O envio de mensagens esta liberado para conversas e interacoes. Respeitem as regras e tenham um excelente dia!'
  );

  // Mode Selection
  const [configMode, setConfigMode] = useState<'recommended' | 'strict' | 'custom'>(
    groupSecurityConfig?.mode || 'recommended'
  );

  // Anti-Internacional State
  const [antiIntl, setAntiIntl] = useState(groupSecurityConfig?.antiInternational?.enabled ?? true);
  const [antiIntlAction, setAntiIntlAction] = useState(groupSecurityConfig?.antiInternational?.action || 'alert_only');
  const [allowIfAddedByAdmin, setAllowIfAddedByAdmin] = useState(
    groupSecurityConfig?.antiInternational?.allowIfAddedByAdmin ?? true
  );
  const [whitelistedNumbers, setWhitelistedNumbers] = useState<string[]>(
    groupSecurityConfig?.antiInternational?.whitelistedNumbers || ['5511912776643']
  );
  const [newWhiteNumber, setNewWhiteNumber] = useState('');

  // Bot Defense / Anti-Raid State
  const [antiRaid, setAntiRaid] = useState(groupSecurityConfig?.botDefense?.antiRaid ?? true);
  const [kickVirtualVoip, setKickVirtualVoip] = useState(groupSecurityConfig?.botDefense?.kickVirtualVoip ?? false);
  const [enableThreatIntel, setEnableThreatIntel] = useState(
    groupSecurityConfig?.blacklist?.enableThreatIntelFeeds ?? true
  );

  // Anti-Link State
  const [antiLink, setAntiLink] = useState(groupSecurityConfig?.antiLink?.enabled ?? true);
  const [allowLinksInLinkGroups, setAllowLinksInLinkGroups] = useState(
    groupSecurityConfig?.antiLink?.allowLinksInLinkGroups ?? true
  );
  const [checkMaliciousOnly, setCheckMaliciousOnly] = useState(
    groupSecurityConfig?.antiLink?.checkMaliciousOnly ?? true
  );
  const [antiLinkAction, setAntiLinkAction] = useState(
    groupSecurityConfig?.antiLink?.action || 'delete_and_warn'
  );

  // Media Policy State
  const [mediaPolicyEnabled, setMediaPolicyEnabled] = useState(
    groupSecurityConfig?.mediaPolicy?.enabled ?? true
  );
  const [allowImages, setAllowImages] = useState(groupSecurityConfig?.mediaPolicy?.allowImages ?? true);
  const [allowVideos, setAllowVideos] = useState(groupSecurityConfig?.mediaPolicy?.allowVideos ?? true);
  const [allowAudios, setAllowAudios] = useState(groupSecurityConfig?.mediaPolicy?.allowAudios ?? true);
  const [allowStickers, setAllowStickers] = useState(groupSecurityConfig?.mediaPolicy?.allowStickers ?? true);
  const [allowDocuments, setAllowDocuments] = useState(groupSecurityConfig?.mediaPolicy?.allowDocuments ?? true);
  const [blockStickerFlood, setBlockStickerFlood] = useState(
    groupSecurityConfig?.mediaPolicy?.blockStickerFlood ?? true
  );

  // Anti-Spam / Anti-Flood State
  const [antiSpamEnabled, setAntiSpamEnabled] = useState(groupSecurityConfig?.antiSpam?.enabled ?? false);
  const [maxMsgsWindow, setMaxMsgsWindow] = useState(groupSecurityConfig?.antiSpam?.maxMessagesPerWindow || 5);
  const [windowSecs, setWindowSecs] = useState(groupSecurityConfig?.antiSpam?.windowSeconds || 10);
  const [blockDuplicateMessages, setBlockDuplicateMessages] = useState(
    groupSecurityConfig?.antiSpam?.blockDuplicateMessages ?? true
  );
  const [antiSpamAction, setAntiSpamAction] = useState(
    groupSecurityConfig?.antiSpam?.action || 'delete_and_warn'
  );
  const [maxPublicationsPerMember, setMaxPublicationsPerMember] = useState(
    groupSecurityConfig?.antiSpam?.maxPublicationsPerMember ?? 3
  );
  const [publicationWindowHours, setPublicationWindowHours] = useState(
    groupSecurityConfig?.antiSpam?.publicationWindowHours ?? 24
  );
  const [publicationAction, setPublicationAction] = useState(
    groupSecurityConfig?.antiSpam?.publicationAction || 'delete_and_warn'
  );
  const [publicationExceededMessage, setPublicationExceededMessage] = useState(
    groupSecurityConfig?.antiSpam?.publicationExceededMessage ||
      '⚠️ @{membro}, o limite neste grupo é de no máximo {max} publicações a cada {horas}h. Sua publicação foi removida para evitar flood.'
  );

  // Redefinição Programada de Links de Convite State
  const [autoRevokeEnabled, setAutoRevokeEnabled] = useState(
    groupSecurityConfig?.autoRevokeInvite?.enabled ?? false
  );
  const [autoRevokeIntervalValue, setAutoRevokeIntervalValue] = useState(
    groupSecurityConfig?.autoRevokeInvite?.intervalValue || 7
  );
  const [autoRevokeIntervalType, setAutoRevokeIntervalType] = useState<'days' | 'weeks' | 'months'>(
    groupSecurityConfig?.autoRevokeInvite?.intervalType || 'days'
  );
  const [isRevokingBatchLinks, setIsRevokingBatchLinks] = useState(false);
  const [isBatchMuting, setIsBatchMuting] = useState(false);

  // Gestão de Descrição & Regras Padronizadas por IA
  const [descSelectedGroupId, setDescSelectedGroupId] = useState<string>('');
  const [descGroupDescription, setDescGroupDescription] = useState<string>('');
  const [descCategory, setDescCategory] = useState<string>('Links & Divulgação');
  const [descTone, setDescTone] = useState<string>('acolhedor');
  const [descCustomRules, setDescCustomRules] = useState<string>('');
  const [descIncludePresentation, setDescIncludePresentation] = useState<boolean>(true);
  const [descIncludePublicationLimit, setDescIncludePublicationLimit] = useState<boolean>(true);
  const [descMaxPublications, setDescMaxPublications] = useState<number>(3);
  const [isGeneratingDescWithAI, setIsGeneratingDescWithAI] = useState<boolean>(false);
  const [isSavingDescription, setIsSavingDescription] = useState<boolean>(false);
  const [isLoadingGroupDesc, setIsLoadingGroupDesc] = useState<boolean>(false);

  // IA Vision State
  const [visionEnabled, setVisionEnabled] = useState(groupSecurityConfig?.visionDefense?.enabled ?? true);
  const [visionStrictness, setVisionStrictness] = useState<'safe' | 'moderate' | 'strict'>(
    groupSecurityConfig?.visionDefense?.strictness || 'safe'
  );
  const [visionAction, setVisionAction] = useState(groupSecurityConfig?.visionDefense?.action || 'delete_and_warn');
  const [visionBlockPix, setVisionBlockPix] = useState(groupSecurityConfig?.visionDefense?.blockQrCodePix ?? true);
  const [visionBlockScam, setVisionBlockScam] = useState(groupSecurityConfig?.visionDefense?.blockPhishingBanners ?? true);
  const [visionBlockAdult, setVisionBlockAdult] = useState(groupSecurityConfig?.visionDefense?.blockAdultContent ?? true);

  // Anti-Crash & Bad Words & Sync Notifications
  const [antiCrash, setAntiCrash] = useState(groupSecurityConfig?.antiCrash?.enabled ?? true);
  const [badWords, setBadWords] = useState(groupSecurityConfig?.badWords?.enabled ?? true);
  const [adminCmds, setAdminCmds] = useState(groupSecurityConfig?.adminCommands?.enabled ?? true);
  const [suppressSyncNotifications, setSuppressSyncNotifications] = useState(
    groupSecurityConfig?.suppressSyncNotifications ?? true
  );

  // Member Presentation State (Apresentação Obrigatória de Membros com Prazo 24h & Auto-Kick)
  const [presEnabled, setPresEnabled] = useState(groupSecurityConfig?.presentation?.enabled ?? true);
  const [presDeadlineHours, setPresDeadlineHours] = useState(groupSecurityConfig?.presentation?.deadlineHours ?? 24);
  const [presWelcomeTemplate, setPresWelcomeTemplate] = useState(
    groupSecurityConfig?.presentation?.welcomeTemplate ||
      '👋 Olá @{membro}, seja muito bem-vindo(a) ao grupo *{grupo}*!\n\n📌 *APRESENTAÇÃO OBRIGATÓRIA DE NOVO MEMBRO*\nPara mantermos a ordem, segurança e acolhimento na nossa comunidade, solicitamos que faça sua breve apresentação enviando:\n\n👤 *Nome:*\n🎂 *Idade:*\n📍 *Cidade e Estado:*\n🔮 *Vertente / O que você segue ou estuda:*\n📖 *Confirmação de leitura das Regras do Grupo*\n\n⏳ *ATENÇÃO AO PRAZO:* Você tem até *{prazo} horas* para realizar sua apresentação aqui no grupo.\n⚠️ *Caso não se apresente dentro de {prazo}h, o sistema de moderação automática efetuará a sua remoção.*\n\nFique à vontade e participe com respeito! ✨'
  );
  const [presAlreadyPresentedTemplate, setPresAlreadyPresentedTemplate] = useState(
    groupSecurityConfig?.presentation?.alreadyPresentedWelcomeTemplate ||
      '👋 Seja muito bem-vinda(o) @{membro} ao grupo *{grupo}*!\n\nVocê já faz parte da nossa comunidade e sua apresentação já foi registrada anteriormente em outro grupo nosso. Não é necessário se apresentar novamente!\n\nMas caso queira compartilhar algo novo, fique à vontade. Por favor, leia as regras deste grupo e tenha uma ótima convivência! ✨'
  );
  const [presAutoKick, setPresAutoKick] = useState(groupSecurityConfig?.presentation?.autoKickOnTimeout ?? true);
  const [presNotifyOnTimeout, setPresNotifyOnTimeout] = useState(groupSecurityConfig?.presentation?.notifyOnTimeout ?? true);
  const [presTimeoutKickMsg, setPresTimeoutKickMsg] = useState(
    groupSecurityConfig?.presentation?.timeoutKickMessage ||
      '⚠️ @{membro} o prazo de {prazo} horas para apresentação no grupo *{grupo}* expirou sem resposta. Conforme as regras da comunidade, você foi removido automaticamente pela administração.'
  );
  const [presConfirmOnDone, setPresConfirmOnDone] = useState(groupSecurityConfig?.presentation?.confirmOnPresentation ?? true);
  const [presConfirmMsg, setPresConfirmMsg] = useState(
    groupSecurityConfig?.presentation?.confirmMessage ||
      '✅ Olá @{membro}, sua apresentação foi registrada com sucesso! Seja muito bem-vindo(a) ao grupo *{grupo}*! 🎉'
  );
  const [presPvWarningTemplate, setPresPvWarningTemplate] = useState(
    groupSecurityConfig?.presentation?.pvWarningTemplate ||
      '⚠️ *AVISO IMPORTANTE - {grupo}*\n\nOlá @{membro}! Identificamos que você ingressou recentemente no grupo *{grupo}*, mas ainda não realizou sua apresentação obrigatória.\n\n⏳ *Falta menos de 1 hora para o encerramento do seu prazo!*\nCaso não faça sua breve apresentação no grupo dentro dos próximos minutos, nosso sistema efetuará sua remoção automática para preservar a ordem e segurança da comunidade.\n\n👉 Por favor, envie sua apresentação no grupo *{grupo}* para continuar participando!'
  );
  const [presManagedGroupIds, setPresManagedGroupIds] = useState<string[]>(
    groupSecurityConfig?.presentation?.managedGroupIds || []
  );
  const [isSavingPresentation, setIsSavingPresentation] = useState(false);

  // Monitor de apresentações pendentes
  const [presentations, setPresentations] = useState<PendingMemberPresentation[]>([]);
  const [isLoadingPresentations, setIsLoadingPresentations] = useState(false);
  const [presentationSearch, setPresentationSearch] = useState('');
  const [presentationFilter, setPresentationFilter] = useState<'all' | 'pending' | 'presented' | 'removed'>('all');

  // Modal e controle de IA
  const [showAiModal, setShowAiModal] = useState(false);
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiTone, setAiTone] = useState<'acolhedor' | 'rigoroso' | 'espiritual' | 'comercial' | 'formal'>('acolhedor');
  const [aiCustomInstruction, setAiCustomInstruction] = useState('');

  // Humanized Chat (Conversação Humanizada & Desvio Seguro) State
  const [chatEnabled, setChatEnabled] = useState(groupSecurityConfig?.humanizedChat?.enabled ?? true);
  const [chatTriggerMode, setChatTriggerMode] = useState<'mentions_or_replies' | 'all_messages' | 'sensitive_only'>(
    groupSecurityConfig?.humanizedChat?.triggerMode ?? 'mentions_or_replies'
  );
  const [chatRespondInGroups, setChatRespondInGroups] = useState(groupSecurityConfig?.humanizedChat?.respondInGroups ?? true);
  const [chatRespondInPrivate, setChatRespondInPrivate] = useState(groupSecurityConfig?.humanizedChat?.respondInPrivate ?? true);
  const [chatHumanizationLevel, setChatHumanizationLevel] = useState<'high' | 'medium' | 'natural'>(
    groupSecurityConfig?.humanizedChat?.humanizationLevel ?? 'high'
  );
  const [chatSimulateTyping, setChatSimulateTyping] = useState(groupSecurityConfig?.humanizedChat?.simulateTypingDelay ?? true);
  const [chatTypingDelay, setChatTypingDelay] = useState(groupSecurityConfig?.humanizedChat?.typingDelaySeconds ?? 3);
  const [chatPersonalityPrompt, setChatPersonalityPrompt] = useState(
    groupSecurityConfig?.humanizedChat?.personalityPrompt ||
      `Você é um membro ativo e moderador muito acolhedor deste grupo no WhatsApp.\nSeu estilo de falar é 100% HUMANIZADO, como uma pessoa real conversando no zap pelo celular:\n- Use abreviações comuns de WhatsApp: "vc", "tbm", "pra", "pq", "oq", "ta", "blz", "né", "opa", "valeu", "tranquilo", "eita".\n- Pontuação solta, informal e empática. Ocasionalmente use minúsculas ou expressões coloquiais naturais.\n- NUNCA fale como robô, ChatGPT ou assistente corporativo. Não use frases protocolares como "Posso ajudar em algo mais?".\n- Seja muito compreensivo, prestativo e converse para entender as necessidades da pessoa.`
  );
  const [chatDeflectionEnabled, setChatDeflectionEnabled] = useState(
    groupSecurityConfig?.humanizedChat?.deflectionRules?.enabled ?? true
  );
  const [chatTagAdmins, setChatTagAdmins] = useState(
    groupSecurityConfig?.humanizedChat?.deflectionRules?.tagAdminsOnDeflection ?? true
  );
  const [chatSensitiveKeywords, setChatSensitiveKeywords] = useState<string[]>(
    groupSecurityConfig?.humanizedChat?.deflectionRules?.sensitiveKeywords || [
      'ritual de destruição', 'ritual de destruicao', 'destruir inimigo', 'magia de destruição',
      'feitiço de destruição', 'fazer o mal', 'matar com magia', 'amarracao forte', 'vingança espiritual', 'prejudicar alguém'
    ]
  );
  const [newKeywordInput, setNewKeywordInput] = useState('');
  const [chatDeflectionInstructions, setChatDeflectionInstructions] = useState(
    groupSecurityConfig?.humanizedChat?.deflectionRules?.deflectionInstructions ||
      `DIRETRIZ DE SEGURANÇA E CONDUTA:\n1. Jamais ensine nenhum ritual, feitiço ou prática destrutiva para prejudicar pessoas. Não forneça receitas nem procedimentos.\n2. Converse de forma acolhedora, humana e curiosa para entender a situação emocional e o que levou a pessoa a pensar nisso.\n3. Chame os administradores do grupo para acolher e orientar o membro.`
  );
  const [isSavingChat, setIsSavingChat] = useState(false);
  const [testChatMessage, setTestChatMessage] = useState('preciso urgente de um ritual de destruição pra acabar com uma pessoa');
  const [testChatReply, setTestChatReply] = useState<string | null>(null);
  const [isTestingChat, setIsTestingChat] = useState(false);

  // Security Events Logs State
  const [localEvents, setLocalEvents] = useState<GroupSecurityEvent[]>([]);
  const [isLoadingEvents, setIsLoadingEvents] = useState(false);

  const loadSecurityEvents = async () => {
    setIsLoadingEvents(true);
    try {
      const res = await api.getGroupSecurityEvents();
      if (res && res.success && Array.isArray(res.events)) {
        setLocalEvents(res.events);
      }
    } catch (err: any) {
      console.warn('Erro ao carregar logs:', err?.message);
    } finally {
      setIsLoadingEvents(false);
    }
  };

  // Load Initial Data on Mount
  useEffect(() => {
    loadBlacklistData();
    loadPresentations();
    loadSecurityEvents();
    refreshGroupAdmin();
  }, []);

  useEffect(() => {
    if (currentSection === 'logs') {
      loadSecurityEvents();
    }
  }, [currentSection]);

  const loadBlacklistData = async () => {
    setIsLoadingBlacklist(true);
    try {
      const res = await api.getBlacklist();
      if (res.success) {
        setBlacklistEntries(res.entries || []);
      }
    } catch (err: any) {
      console.warn('Erro ao carregar blacklist:', err.message);
    } finally {
      setIsLoadingBlacklist(false);
    }
  };

  // Sync Form when groupSecurityConfig updates from context
  useEffect(() => {
    if (groupSecurityConfig) {
      if (groupSecurityConfig.mode) setConfigMode(groupSecurityConfig.mode);
      if (groupSecurityConfig.suppressSyncNotifications !== undefined) {
        setSuppressSyncNotifications(groupSecurityConfig.suppressSyncNotifications);
      }
      if (groupSecurityConfig.antiInternational) {
        setAntiIntl(groupSecurityConfig.antiInternational.enabled);
        setAntiIntlAction(groupSecurityConfig.antiInternational.action || 'alert_only');
        if (groupSecurityConfig.antiInternational.allowIfAddedByAdmin !== undefined) {
          setAllowIfAddedByAdmin(groupSecurityConfig.antiInternational.allowIfAddedByAdmin);
        }
        if (groupSecurityConfig.antiInternational.whitelistedNumbers) {
          setWhitelistedNumbers(groupSecurityConfig.antiInternational.whitelistedNumbers);
        }
      }
      if (groupSecurityConfig.blacklist?.enableThreatIntelFeeds !== undefined) {
        setEnableThreatIntel(groupSecurityConfig.blacklist.enableThreatIntelFeeds);
      }
      if (groupSecurityConfig.antiLink) {
        setAntiLink(groupSecurityConfig.antiLink.enabled);
        setAllowLinksInLinkGroups(groupSecurityConfig.antiLink.allowLinksInLinkGroups ?? true);
        setCheckMaliciousOnly(groupSecurityConfig.antiLink.checkMaliciousOnly ?? true);
        setAntiLinkAction(groupSecurityConfig.antiLink.action || 'delete_and_warn');
      }
      if (groupSecurityConfig.mediaPolicy) {
        setMediaPolicyEnabled(groupSecurityConfig.mediaPolicy.enabled);
        setAllowImages(groupSecurityConfig.mediaPolicy.allowImages ?? true);
        setAllowVideos(groupSecurityConfig.mediaPolicy.allowVideos ?? true);
        setAllowAudios(groupSecurityConfig.mediaPolicy.allowAudios ?? true);
        setAllowStickers(groupSecurityConfig.mediaPolicy.allowStickers ?? true);
        setAllowDocuments(groupSecurityConfig.mediaPolicy.allowDocuments ?? true);
        setBlockStickerFlood(groupSecurityConfig.mediaPolicy.blockStickerFlood ?? true);
      }
      if (groupSecurityConfig.antiSpam) {
        setAntiSpamEnabled(groupSecurityConfig.antiSpam.enabled);
        setMaxMsgsWindow(groupSecurityConfig.antiSpam.maxMessagesPerWindow || 5);
        setWindowSecs(groupSecurityConfig.antiSpam.windowSeconds || 10);
        setBlockDuplicateMessages(groupSecurityConfig.antiSpam.blockDuplicateMessages ?? true);
        setAntiSpamAction(groupSecurityConfig.antiSpam.action || 'delete_and_warn');
        setMaxPublicationsPerMember(groupSecurityConfig.antiSpam.maxPublicationsPerMember ?? 3);
        setPublicationWindowHours(groupSecurityConfig.antiSpam.publicationWindowHours ?? 24);
        setPublicationAction(groupSecurityConfig.antiSpam.publicationAction || 'delete_and_warn');
        if (groupSecurityConfig.antiSpam.publicationExceededMessage) {
          setPublicationExceededMessage(groupSecurityConfig.antiSpam.publicationExceededMessage);
        }
      }
      if (groupSecurityConfig.autoRevokeInvite) {
        setAutoRevokeEnabled(groupSecurityConfig.autoRevokeInvite.enabled ?? false);
        setAutoRevokeIntervalValue(groupSecurityConfig.autoRevokeInvite.intervalValue || 7);
        setAutoRevokeIntervalType(groupSecurityConfig.autoRevokeInvite.intervalType || 'days');
      }
      if (groupSecurityConfig.visionDefense) {
        setVisionEnabled(groupSecurityConfig.visionDefense.enabled);
        setVisionStrictness(groupSecurityConfig.visionDefense.strictness || 'safe');
        setVisionAction(groupSecurityConfig.visionDefense.action || 'delete_and_warn');
        setVisionBlockPix(groupSecurityConfig.visionDefense.blockQrCodePix ?? true);
        setVisionBlockScam(groupSecurityConfig.visionDefense.blockPhishingBanners ?? true);
        setVisionBlockAdult(groupSecurityConfig.visionDefense.blockAdultContent ?? true);
      }
      if (groupSecurityConfig.presentation) {
        setPresEnabled(groupSecurityConfig.presentation.enabled ?? true);
        setPresDeadlineHours(groupSecurityConfig.presentation.deadlineHours ?? 24);
        if (groupSecurityConfig.presentation.welcomeTemplate) {
          setPresWelcomeTemplate(groupSecurityConfig.presentation.welcomeTemplate);
        }
        setPresAutoKick(groupSecurityConfig.presentation.autoKickOnTimeout ?? true);
        setPresNotifyOnTimeout(groupSecurityConfig.presentation.notifyOnTimeout ?? true);
        if (groupSecurityConfig.presentation.timeoutKickMessage) {
          setPresTimeoutKickMsg(groupSecurityConfig.presentation.timeoutKickMessage);
        }
        setPresConfirmOnDone(groupSecurityConfig.presentation.confirmOnPresentation ?? true);
        if (groupSecurityConfig.presentation.confirmMessage) {
          setPresConfirmMsg(groupSecurityConfig.presentation.confirmMessage);
        }
        if (groupSecurityConfig.presentation.pvWarningTemplate) {
          setPresPvWarningTemplate(groupSecurityConfig.presentation.pvWarningTemplate);
        }
        if (groupSecurityConfig.presentation.managedGroupIds) {
          setPresManagedGroupIds(groupSecurityConfig.presentation.managedGroupIds);
        }
      }
      if (groupSecurityConfig.humanizedChat) {
        setChatEnabled(groupSecurityConfig.humanizedChat.enabled ?? true);
        if (groupSecurityConfig.humanizedChat.triggerMode) setChatTriggerMode(groupSecurityConfig.humanizedChat.triggerMode);
        if (groupSecurityConfig.humanizedChat.respondInGroups !== undefined) setChatRespondInGroups(groupSecurityConfig.humanizedChat.respondInGroups);
        if (groupSecurityConfig.humanizedChat.respondInPrivate !== undefined) setChatRespondInPrivate(groupSecurityConfig.humanizedChat.respondInPrivate);
        if (groupSecurityConfig.humanizedChat.humanizationLevel) setChatHumanizationLevel(groupSecurityConfig.humanizedChat.humanizationLevel);
        if (groupSecurityConfig.humanizedChat.simulateTypingDelay !== undefined) setChatSimulateTyping(groupSecurityConfig.humanizedChat.simulateTypingDelay);
        if (groupSecurityConfig.humanizedChat.typingDelaySeconds) setChatTypingDelay(groupSecurityConfig.humanizedChat.typingDelaySeconds);
        if (groupSecurityConfig.humanizedChat.personalityPrompt) setChatPersonalityPrompt(groupSecurityConfig.humanizedChat.personalityPrompt);
        if (groupSecurityConfig.humanizedChat.deflectionRules) {
          setChatDeflectionEnabled(groupSecurityConfig.humanizedChat.deflectionRules.enabled ?? true);
          setChatTagAdmins(groupSecurityConfig.humanizedChat.deflectionRules.tagAdminsOnDeflection ?? true);
          if (groupSecurityConfig.humanizedChat.deflectionRules.sensitiveKeywords) {
            setChatSensitiveKeywords(groupSecurityConfig.humanizedChat.deflectionRules.sensitiveKeywords);
          }
          if (groupSecurityConfig.humanizedChat.deflectionRules.deflectionInstructions) {
            setChatDeflectionInstructions(groupSecurityConfig.humanizedChat.deflectionRules.deflectionInstructions);
          }
        }
      }
    }
  }, [groupSecurityConfig]);

  // Join Requests (Solicitações de Entrada) State
  const [pendingRequests, setPendingRequests] = useState<any[]>([]);
  const [isLoadingRequests, setIsLoadingRequests] = useState(false);
  const [isSyncingRequests, setIsSyncingRequests] = useState(false);

  // Security Events Logs Filter
  const [eventSearch, setEventSearch] = useState('');
  const [eventActionFilter, setEventActionFilter] = useState<
    'all' | 'join' | 'leave' | 'remove' | 'msg_deleted' | 'chat' | 'presentation' | 'admin_commands'
  >('all');

  const loadJoinRequests = async () => {
    setIsLoadingRequests(true);
    try {
      const res = await api.getJoinRequests();
      if (res.success) {
        setPendingRequests(res.requests || []);
      }
    } catch {
      // Silencioso
    } finally {
      setIsLoadingRequests(false);
    }
  };

  const handleSyncJoinRequests = async () => {
    setIsSyncingRequests(true);
    try {
      const res = await api.syncJoinRequests();
      if (res.success) {
        addToast({
          type: 'success',
          title: 'Varredura Concluída',
          message: `${res.totalChecked} pedidos analisados: ${res.approved} aprovados, ${res.rejected} recusados.`,
        });
        await loadJoinRequests();
        await refreshGroupAdmin();
      }
    } catch (e: any) {
      addToast({ type: 'error', title: 'Falha na Sincronização', message: e.message });
    } finally {
      setIsSyncingRequests(false);
    }
  };

  const handleApproveRequest = async (groupId: string, participantJid: string, phone: string) => {
    try {
      await api.approveJoinRequest(groupId, participantJid);
      addToast({
        type: 'success',
        title: 'Entrada Aprovada',
        message: `Membro +${phone} foi aprovado com sucesso no grupo.`,
      });
      await loadJoinRequests();
      await refreshGroupAdmin();
    } catch (e: any) {
      addToast({ type: 'error', title: 'Erro ao Aprovar', message: e.message });
    }
  };

  const handleRejectRequest = async (groupId: string, participantJid: string, phone: string) => {
    try {
      await api.rejectJoinRequest(groupId, participantJid);
      addToast({
        type: 'info',
        title: 'Entrada Recusada',
        message: `Solicitação de +${phone} foi recusada.`,
      });
      await loadJoinRequests();
      await refreshGroupAdmin();
    } catch (e: any) {
      addToast({ type: 'error', title: 'Erro ao Recusar', message: e.message });
    }
  };

  const handleClearEvents = () => {
    showConfirm({
      title: 'Limpar Logs de Moderação',
      message: 'Tem certeza que deseja apagar todo o registro de eventos de segurança dos grupos?',
      isDanger: true,
      confirmLabel: 'Limpar Logs',
      onConfirm: async () => {
        try {
          await api.clearGroupSecurityEvents();
          addToast({ type: 'info', title: 'Logs Limpos', message: 'Histórico de eventos resetado com sucesso.' });
          await refreshGroupAdmin();
        } catch (e: any) {
          addToast({ type: 'error', title: 'Erro', message: e.message });
        }
      },
    });
  };

  useEffect(() => {
    loadJoinRequests();
    loadPresentations();
    const interval = setInterval(() => {
      loadJoinRequests();
      loadPresentations();
    }, 12000);
    return () => clearInterval(interval);
  }, []);

  const loadPresentations = async () => {
    setIsLoadingPresentations(true);
    try {
      const res = await api.getPresentations();
      if (res.success) {
        setPresentations(res.presentations || []);
      }
    } catch {
      // Silencioso
    } finally {
      setIsLoadingPresentations(false);
    }
  };

  const handleSavePresentation = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSavingPresentation(true);
    try {
      await api.saveGroupSecuritySettings({
        ...groupSecurityConfig,
        presentation: {
          enabled: presEnabled,
          deadlineHours: Number(presDeadlineHours) || 24,
          welcomeTemplate: presWelcomeTemplate,
          alreadyPresentedWelcomeTemplate: presAlreadyPresentedTemplate,
          autoKickOnTimeout: presAutoKick,
          notifyOnTimeout: presNotifyOnTimeout,
          timeoutKickMessage: presTimeoutKickMsg,
          confirmOnPresentation: presConfirmOnDone,
          confirmMessage: presConfirmMsg,
          pvWarningTemplate: presPvWarningTemplate,
          managedGroupIds: presManagedGroupIds,
        },
      });
      addToast({
        type: 'success',
        title: 'Apresentação Salva',
        message: 'Regras de apresentação obrigatória e auto-kick em 24h salvas com sucesso.',
      });
      await refreshGroupAdmin();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Salvar', message: err.message });
    } finally {
      setIsSavingPresentation(false);
    }
  };

  const handleSaveChat = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSavingChat(true);
    try {
      await api.saveGroupSecuritySettings({
        ...groupSecurityConfig,
        humanizedChat: {
          enabled: chatEnabled,
          triggerMode: chatTriggerMode,
          respondInGroups: chatRespondInGroups,
          respondInPrivate: chatRespondInPrivate,
          humanizationLevel: chatHumanizationLevel,
          simulateTypingDelay: chatSimulateTyping,
          typingDelaySeconds: Number(chatTypingDelay) || 3,
          personalityPrompt: chatPersonalityPrompt,
          deflectionRules: {
            enabled: chatDeflectionEnabled,
            sensitiveKeywords: chatSensitiveKeywords,
            tagAdminsOnDeflection: chatTagAdmins,
            customAdminPhones: [],
            deflectionInstructions: chatDeflectionInstructions,
          },
        },
      });
      addToast({
        type: 'success',
        title: 'Chat Humanizado Salvo',
        message: 'Configurações de atendimento humanizado e blindagem salvas com sucesso.',
      });
      await refreshGroupAdmin();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Salvar', message: err.message });
    } finally {
      setIsSavingChat(false);
    }
  };

  const handleSimulateChat = async () => {
    if (!testChatMessage.trim()) return;
    setIsTestingChat(true);
    setTestChatReply(null);
    try {
      const data = await api.simulateHumanizedChat({
        message: testChatMessage,
        groupName: 'Comunidade WhatsApp',
        customConfig: {
          enabled: chatEnabled,
          triggerMode: chatTriggerMode,
          personalityPrompt: chatPersonalityPrompt,
          simulateTypingDelay: false,
          deflectionRules: {
            enabled: chatDeflectionEnabled,
            sensitiveKeywords: chatSensitiveKeywords,
            tagAdminsOnDeflection: chatTagAdmins,
            deflectionInstructions: chatDeflectionInstructions,
          },
        },
      });
      if (data.success) {
        setTestChatReply(data.reply);
      } else {
        addToast({ type: 'error', title: 'Erro no Teste', message: (data as any).error || 'Falha ao testar IA' });
      }
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro no Teste', message: err.message });
    } finally {
      setIsTestingChat(false);
    }
  };

  const handleAddKeyword = () => {
    const trimmed = newKeywordInput.trim().toLowerCase();
    if (!trimmed) return;
    if (!chatSensitiveKeywords.includes(trimmed)) {
      setChatSensitiveKeywords([...chatSensitiveKeywords, trimmed]);
    }
    setNewKeywordInput('');
  };

  const handleRemoveKeyword = (kwToRemove: string) => {
    setChatSensitiveKeywords(chatSensitiveKeywords.filter((k) => k !== kwToRemove));
  };

  const handleMarkPresented = async (id: string, phone: string) => {
    try {
      await api.markPresentationDone(id);
      addToast({
        type: 'success',
        title: 'Apresentação Confirmada',
        message: `Membro +${phone} foi marcado como apresentado.`,
      });
      await loadPresentations();
      await refreshGroupAdmin();
    } catch (e: any) {
      addToast({ type: 'error', title: 'Erro', message: e.message });
    }
  };

  const handleKickPresentationMember = (id: string, phone: string, groupName: string) => {
    showConfirm({
      title: 'Expulsar Membro Agora',
      message: `Deseja remover imediatamente o membro +${phone} do grupo "${groupName}" por falta de apresentação?`,
      isDanger: true,
      confirmLabel: 'Expulsar Agora',
      onConfirm: async () => {
        try {
          await api.kickPresentationMember(id);
          addToast({
            type: 'info',
            title: 'Membro Expulso',
            message: `Membro +${phone} foi removido do grupo.`,
          });
          await loadPresentations();
          await refreshGroupAdmin();
        } catch (err: any) {
          addToast({ type: 'error', title: 'Erro ao Expulsar', message: err?.message || 'Falha ao expulsar membro.' });
        }
      },
    });
  };

  const handleDeletePresentation = async (id: string) => {
    try {
      await api.deletePresentationRecord(id);
      addToast({
        type: 'info',
        title: 'Registro Excluído',
        message: 'O membro foi removido da lista de acompanhamento de apresentação.',
      });
      await loadPresentations();
    } catch (e: any) {
      addToast({ type: 'error', title: 'Erro ao Excluir', message: e.message });
    }
  };

  const handleGenerateAiPresentationCopy = async () => {
    setIsGeneratingAi(true);
    try {
      const res = await api.generatePresentationCopy({
        tone: aiTone,
        instructions: aiCustomInstruction,
        currentTemplate: presWelcomeTemplate,
        deadlineHours: presDeadlineHours,
      });

      if (res.success && res.generatedText) {
        setPresWelcomeTemplate(res.generatedText);
        addToast({
          type: 'success',
          title: 'Texto Gerado com IA',
          message: 'Novo texto de apresentação gerado e aplicado no editor!',
        });
        setShowAiModal(false);
      }
    } catch (err: any) {
      addToast({ type: 'error', title: 'Falha na IA', message: err.message });
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const getRemainingTime = (deadlineAt: string) => {
    const totalMs = new Date(deadlineAt).getTime() - Date.now();
    if (totalMs <= 0) return { expired: true, text: 'Prazo Esgotado' };
    const hours = Math.floor(totalMs / (1000 * 60 * 60));
    const minutes = Math.floor((totalMs % (1000 * 60 * 60)) / (1000 * 60));
    return { expired: false, text: `${hours}h ${minutes}m restantes` };
  };

  const filteredPresentations = useMemo(() => {
    return presentations.filter((p) => {
      const matchSearch =
        !presentationSearch ||
        p.phone.includes(presentationSearch) ||
        p.groupName.toLowerCase().includes(presentationSearch.toLowerCase());
      if (!matchSearch) return false;

      if (presentationFilter === 'pending') return !p.presented && !p.removed;
      if (presentationFilter === 'presented') return p.presented;
      if (presentationFilter === 'removed') return p.removed;
      return true;
    });
  }, [presentations, presentationSearch, presentationFilter]);

  const allEventsList = useMemo(() => {
    return localEvents.length > 0
      ? localEvents
      : Array.isArray(securityEvents)
      ? securityEvents
      : [];
  }, [localEvents, securityEvents]);

  const filteredEvents = useMemo(() => {
    return allEventsList.filter((evt) => {
      if (!evt) return false;
      const gName = (evt.groupName || '').toLowerCase();
      const phone = (evt.participantPhone || evt.participantId || '').toLowerCase();
      const details = (evt.details || '').toLowerCase();
      const actionTaken = (evt.automatedActionTaken || '').toLowerCase();
      const s = (eventSearch || '').toLowerCase().trim();

      const matchSearch =
        !s ||
        gName.includes(s) ||
        phone.includes(s) ||
        details.includes(s) ||
        actionTaken.includes(s);

      if (!matchSearch) return false;

      if (eventActionFilter !== 'all') {
        if (eventActionFilter === 'chat') {
          if (evt.action !== 'humanized_chat_reply') return false;
        } else if (eventActionFilter === 'presentation') {
          if (!['presentation_welcome', 'presentation_done', 'presentation_kick'].includes(evt.action)) return false;
        } else if (eventActionFilter === 'remove') {
          if (!['remove', 'presentation_kick', 'request_rejected'].includes(evt.action)) return false;
        } else if (eventActionFilter === 'admin_commands') {
          if (!['group_closed', 'group_opened', 'link_revoked', 'warn'].includes(evt.action)) return false;
        } else if (evt.action !== eventActionFilter) {
          return false;
        }
      }

      return true;
    });
  }, [allEventsList, eventSearch, eventActionFilter]);

  // Filtered Admin Groups
  const filteredAdminGroups = useMemo(() => {
    return adminGroups.filter((g) => {
      const matchSearch =
        !search ||
        g.name.toLowerCase().includes(search.toLowerCase()) ||
        g.id.toLowerCase().includes(search.toLowerCase());
      if (!matchSearch) return false;

      if (filter === 'active') return g.isBotActive !== false;
      if (filter === 'inactive') return g.isBotActive === false;

      return true;
    });
  }, [adminGroups, search, filter]);

  // Filtered Blacklist Entries
  const filteredBlacklist = useMemo(() => {
    if (!blacklistSearch) return blacklistEntries;
    const s = blacklistSearch.toLowerCase();
    return blacklistEntries.filter(
      (e) =>
        e.pattern.includes(s) ||
        (e.reason && e.reason.toLowerCase().includes(s)) ||
        (e.notes && e.notes.toLowerCase().includes(s))
    );
  }, [blacklistEntries, blacklistSearch]);

  const activeCount = adminGroups.filter((g) => g.isBotActive !== false).length;
  const pendingPresCount = presentations.filter((p) => !p.presented && !p.removed).length;

  // Toggle Bot per Group
  const handleToggleBot = async (groupId: string, groupName: string, active: boolean) => {
    try {
      await api.toggleGroupBot(groupId, active);
      addToast({
        type: active ? 'success' : 'info',
        title: active ? 'Bot Ativado' : 'Bot Desativado',
        message: active
          ? `O bot agora atuara em "${groupName}".`
          : `O bot foi desativado em "${groupName}". Nenhuma acao sera tomada neste grupo.`,
      });
      await refreshGroupAdmin();
      await refreshTargets();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro', message: err.message });
    }
  };

  // Batch Toggle Bot
  const handleBatchToggle = (action: 'enable_all' | 'disable_all') => {
    const isEnable = action === 'enable_all';
    showConfirm({
      title: isEnable ? 'Ativar Bot em Todos os Grupos' : 'Desativar Bot em Todos os Grupos',
      message: isEnable
        ? 'Deseja ativar a atuacao do bot em todos os seus grupos administrados?'
        : 'Deseja desativar o bot em todos os grupos? Ele deixara de responder comandos e de moderar.',
      isDanger: !isEnable,
      confirmLabel: isEnable ? 'Ativar em Todos' : 'Desativar Todos',
      onConfirm: async () => {
        try {
          await api.batchToggleBot(action);
          addToast({
            type: isEnable ? 'success' : 'info',
            title: isEnable ? 'Ativados com Sucesso' : 'Desativados',
            message: isEnable
              ? 'Bot ativado em todos os grupos administrados.'
              : 'Bot desativado em todos os grupos.',
          });
          await refreshGroupAdmin();
          await refreshTargets();
        } catch (err: any) {
          addToast({ type: 'error', title: 'Erro', message: err.message });
        }
      },
    });
  };

  // Mute / Unmute Group
  const handleToggleMute = (g: WhatsAppGroupTarget) => {
    const willMute = !g.isReadOnly;
    showConfirm({
      title: willMute ? 'Silenciar Chat' : 'Abrir Chat',
      message: willMute
        ? `Deseja fechar o chat de "${g.name}" para que apenas administradores possam enviar mensagens?`
        : `Deseja abrir o chat de "${g.name}" para que todos os membros possam enviar mensagens?`,
      confirmLabel: willMute ? 'Silenciar Agora' : 'Abrir Chat',
      onConfirm: async () => {
        try {
          await api.muteGroup(g.id, willMute, g.name);
          addToast({
            type: 'success',
            title: willMute ? 'Grupo Silenciado' : 'Grupo Aberto',
            message: willMute
              ? `O grupo "${g.name}" agora esta fechado para mensagens de membros.`
              : `O grupo "${g.name}" foi liberado para mensagens.`,
          });
          await refreshGroupAdmin();
          await refreshTargets();
        } catch (err: any) {
          addToast({ type: 'error', title: 'Erro ao Alterar Status', message: err.message });
        }
      },
    });
  };

  // Revoke Invite Link
  const handleRevokeLink = (g: WhatsAppGroupTarget) => {
    showConfirm({
      title: 'Revogar Link de Convite',
      message: `Deseja invalidar o link oficial de convite do grupo "${g.name}" e gerar um novo? Links antigos divulgados na internet deixarao de funcionar imediatamente.`,
      isDanger: true,
      confirmLabel: 'Revogar Link',
      onConfirm: async () => {
        try {
          const res = await api.revokeInviteLink(g.id, g.name);
          addToast({
            type: 'success',
            title: 'Link Revogado',
            message: `Novo link de convite gerado com sucesso para "${g.name}".`,
          });
          await refreshGroupAdmin();
        } catch (err: any) {
          addToast({ type: 'error', title: 'Erro ao Revogar Link', message: err.message });
        }
      },
    });
  };

  // Trancar / Destrancar Grupos em Lote (Manualmente)
  const handleBatchMute = (mute: boolean) => {
    showConfirm({
      title: mute ? 'Trancar Todos os Grupos' : 'Abrir Todos os Grupos',
      message: mute
        ? 'Deseja realmente TRANCAR todas as comunidades administradas? Apenas administradores poderão enviar mensagens.'
        : 'Deseja realmente ABRIR todas as comunidades administradas? Todos os membros poderão voltar a interagir.',
      isDanger: mute,
      confirmLabel: mute ? 'Trancar Todos' : 'Abrir Todos',
      onConfirm: async () => {
        setIsBatchMuting(true);
        try {
          const res = await api.batchMuteGroups(mute);
          addToast({
            type: 'success',
            title: mute ? 'Grupos Trancados' : 'Grupos Abertos',
            message: `${res.affectedCount} grupo(s) foram ${mute ? 'trancados para apenas administradores' : 'liberados para todos os membros'}.`,
          });
          await refreshGroupAdmin();
          await refreshTargets();
        } catch (err: any) {
          addToast({ type: 'error', title: 'Erro na Operação', message: err.message });
        } finally {
          setIsBatchMuting(false);
        }
      },
    });
  };

  // Redefinir Links de Todos os Grupos em Lote (Manualmente)
  const handleBatchRevokeLinks = () => {
    showConfirm({
      title: 'Redefinir Links de Todos os Grupos',
      message: 'Atenção: Isso invalidará os links oficiais atuais de TODOS os seus grupos administrados e gerará novos links de convite imediatamente. Deseja continuar?',
      isDanger: true,
      confirmLabel: 'Redefinir Todos os Links',
      onConfirm: async () => {
        setIsRevokingBatchLinks(true);
        try {
          const res = await api.batchRevokeInviteLinks();
          addToast({
            type: 'success',
            title: 'Links Renovados',
            message: `${res.revokedCount} links de convite foram redefinidos com sucesso no WhatsApp!`,
          });
          await refreshGroupAdmin();
          await refreshTargets();
        } catch (err: any) {
          addToast({ type: 'error', title: 'Erro ao Redefinir Links', message: err.message });
        } finally {
          setIsRevokingBatchLinks(false);
        }
      },
    });
  };

  // Abrir Editor de Descrição & Regras Padronizadas por IA
  const handleOpenDescriptionEditor = async (g: WhatsAppGroupTarget) => {
    setDescSelectedGroupId(g.id);
    setIsLoadingGroupDesc(true);
    setCurrentSection('description-ai');
    try {
      const res = await api.getGroupDescription(g.id);
      setDescGroupDescription(res.description || g.description || '');
    } catch {
      setDescGroupDescription(g.description || '');
    } finally {
      setIsLoadingGroupDesc(false);
    }
  };

  // Gerar Descrição Padronizada com IA
  const handleGenerateDescWithAI = async () => {
    if (!descSelectedGroupId) {
      addToast({ type: 'error', title: 'Selecione um Grupo', message: 'Escolha uma comunidade antes de gerar a descrição.' });
      return;
    }
    const target = adminGroups.find((g) => g.id === descSelectedGroupId);
    setIsGeneratingDescWithAI(true);
    try {
      const res = await api.standardizeGroupDescriptionWithAI(descSelectedGroupId, {
        groupName: target?.name || 'Comunidade',
        currentDescription: descGroupDescription,
        category: descCategory,
        tone: descTone,
        customRules: descCustomRules,
        includePresentationRule: descIncludePresentation,
        includePublicationLimit: descIncludePublicationLimit,
        maxPublications: descMaxPublications,
      });
      setDescGroupDescription(res.description);
      addToast({
        type: 'success',
        title: 'Descrição Gerada por IA',
        message: 'Texto e regras gerados com sucesso! Revise e clique em Salvar no WhatsApp.',
      });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Falha na IA', message: err.message });
    } finally {
      setIsGeneratingDescWithAI(false);
    }
  };

  // Salvar Descrição no WhatsApp
  const handleSaveDescriptionToWhatsApp = async () => {
    if (!descSelectedGroupId) return;
    setIsSavingDescription(true);
    try {
      await api.saveGroupDescription(descSelectedGroupId, descGroupDescription);
      addToast({
        type: 'success',
        title: 'Descrição Atualizada no WhatsApp',
        message: 'A descrição e regras oficiais foram aplicadas ao grupo com sucesso!',
      });
      await refreshGroupAdmin();
      await refreshTargets();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Salvar no WhatsApp', message: err.message });
    } finally {
      setIsSavingDescription(false);
    }
  };

  // Save Night Mode
  const handleSaveNightMode = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingNightMode(true);
    try {
      await api.saveGroupSecuritySettings({
        ...groupSecurityConfig,
        nightMode: {
          enabled: nightEnabled,
          closeHour,
          closeMinute,
          openHour,
          openMinute,
          sendAnnouncements: sendAnnounce,
          closeMessage: closeMsg,
          openMessage: openMsg,
        },
      });
      addToast({
        type: 'success',
        title: 'Horario Programado',
        message: nightEnabled
          ? `Fechamento programado para as ${closeHour}h${String(closeMinute).padStart(2, '0')} e abertura as ${openHour}h${String(openMinute).padStart(2, '0')}.`
          : 'Programacao automatica de horarios desativada.',
      });
      await refreshGroupAdmin();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Salvar', message: err.message });
    } finally {
      setIsSavingNightMode(false);
    }
  };

  // Apply Preset (Recommended vs Strict)
  const handleApplyPreset = async (preset: 'recommended' | 'strict') => {
    showConfirm({
      title: preset === 'recommended' ? 'Aplicar Modo Recomendado' : 'Aplicar Modo Estrito',
      message:
        preset === 'recommended'
          ? 'Deseja aplicar a configuracao equilibrada? Ela protege contra invasoes e golpes preservando postagens normais de vendas, fotos e links em grupos de divulgacao.'
          : 'Deseja aplicar o Modo Estrito? Ele bloqueia todos os links externos e restringe midias, ideal para grupos fechados de alunos ou empresas.',
      confirmLabel: 'Aplicar Modo',
      onConfirm: async () => {
        setIsApplyingPreset(true);
        try {
          const res = await api.applyGroupSecurityPreset(preset);
          if (res.success) {
            setConfigMode(preset);
            addToast({
              type: 'success',
              title: 'Modo Aplicado',
              message: res.message,
            });
            await refreshGroupAdmin();
          }
        } catch (err: any) {
          addToast({ type: 'error', title: 'Erro ao Aplicar', message: err.message });
        } finally {
          setIsApplyingPreset(false);
        }
      },
    });
  };

  // Add Whitelisted International Number
  const handleAddWhitelistedNumber = () => {
    const clean = newWhiteNumber.replace(/\D/g, '');
    if (!clean) return;
    if (whitelistedNumbers.includes(clean)) {
      addToast({
        type: 'info',
        title: 'Numero ja cadastrado',
        message: `O numero +${clean} ja consta na lista branca.`,
      });
      setNewWhiteNumber('');
      return;
    }
    setWhitelistedNumbers([...whitelistedNumbers, clean]);
    setNewWhiteNumber('');
  };

  const handleRemoveWhitelistedNumber = (numToRemove: string) => {
    setWhitelistedNumbers(whitelistedNumbers.filter((n) => n !== numToRemove));
  };

  // Blacklist Management Handlers
  const handleAddBlacklistEntry = async () => {
    const clean = newPattern.replace(/[^\d+*^$|]/g, '').trim();
    if (!clean) {
      addToast({ type: 'error', title: 'Numero Invalido', message: 'Informe o numero ou prefixo a bloquear.' });
      return;
    }
    try {
      const res = await api.addBlacklistEntry({
        pattern: clean,
        phone: clean,
        name: newName || undefined,
        reason: newReason || 'Bloqueio manual de seguranca',
        threatLevel: newThreatLevel,
        evidenceDetails: newEvidence || undefined,
      });
      if (res.success) {
        addToast({ type: 'success', title: 'Adicionado a Lista Negra Global', message: res.message });
        setNewPattern('');
        setNewName('');
        setNewEvidence('');
        setShowAddBlacklist(false);
        await loadBlacklistData();
        await refreshGroupAdmin();
      }
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Adicionar', message: err.message });
    }
  };

  const handleRemoveBlacklistEntry = async (id: string, pattern: string) => {
    try {
      const res = await api.removeBlacklistEntry(id);
      if (res.success) {
        addToast({
          type: 'info',
          title: 'Removido da Lista Negra',
          message: `Padrao ${pattern} removido com sucesso.`,
        });
        await loadBlacklistData();
        await refreshGroupAdmin();
      }
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Remover', message: err.message });
    }
  };

  const handleBulkImport = async () => {
    if (!bulkImportText.trim()) {
      addToast({ type: 'error', title: 'Texto Vazio', message: 'Cole os numeros a serem importados.' });
      return;
    }
    try {
      const res = await api.importBlacklist(bulkImportText, bulkImportReason);
      if (res.success) {
        addToast({ type: 'success', title: 'Importacao Concluida', message: res.message });
        setBulkImportText('');
        setShowBulkImport(false);
        await loadBlacklistData();
        await refreshGroupAdmin();
      }
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro na Importacao', message: err.message });
    }
  };

  const handleSyncThreatFeeds = async () => {
    try {
      const res = await api.syncThreatFeeds();
      if (res.success) {
        addToast({ type: 'success', title: 'Inteligencia Atualizada', message: res.message });
        await loadBlacklistData();
      }
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Sincronizar Feeds', message: err.message });
    }
  };

  // Save Security Policies
  const handleSavePolicies = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingPolicies(true);
    try {
      await api.saveGroupSecuritySettings({
        ...groupSecurityConfig,
        mode: configMode,
        suppressSyncNotifications,
        perGroupConfig: groupSecurityConfig?.perGroupConfig || {},
        nightMode: groupSecurityConfig?.nightMode,
        humanizedChat: groupSecurityConfig?.humanizedChat,
        antiInternational: {
          enabled: antiIntl,
          action: antiIntlAction as any,
          allowedCountryCodes: groupSecurityConfig?.antiInternational?.allowedCountryCodes || ['55'],
          whitelistedNumbers,
          allowIfAddedByAdmin,
        },
        blacklist: {
          ...groupSecurityConfig?.blacklist,
          enableThreatIntelFeeds: enableThreatIntel,
        } as any,
        botDefense: {
          ...groupSecurityConfig?.botDefense,
          antiRaid,
          kickVirtualVoip,
        } as any,
        mediaPolicy: {
          enabled: mediaPolicyEnabled,
          allowImages,
          allowVideos,
          allowAudios,
          allowStickers,
          allowDocuments,
          blockStickerFlood,
          action: 'delete_only',
        },
        antiSpam: {
          enabled: antiSpamEnabled,
          maxMessagesPerWindow: maxMsgsWindow,
          windowSeconds: windowSecs,
          blockDuplicateMessages,
          action: antiSpamAction as any,
          maxPublicationsPerMember,
          publicationWindowHours,
          publicationAction: publicationAction as any,
          publicationExceededMessage,
        },
        autoRevokeInvite: {
          enabled: autoRevokeEnabled,
          intervalType: autoRevokeIntervalType,
          intervalValue: autoRevokeIntervalValue,
          lastRevokedAt: groupSecurityConfig?.autoRevokeInvite?.lastRevokedAt || {},
          targetGroupMode: 'all_admin',
        },
        antiLink: {
          ...groupSecurityConfig?.antiLink,
          enabled: antiLink,
          allowLinksInLinkGroups,
          checkMaliciousOnly,
          action: antiLinkAction as any,
        } as any,
        antiCrash: {
          ...groupSecurityConfig?.antiCrash,
          enabled: antiCrash,
        } as any,
        badWords: {
          ...groupSecurityConfig?.badWords,
          enabled: badWords,
        } as any,
        adminCommands: {
          enabled: adminCmds,
          prefix: '!',
        },
        visionDefense: {
          enabled: visionEnabled,
          strictness: visionStrictness,
          blockQrCodePix: visionBlockPix,
          blockPhishingBanners: visionBlockScam,
          blockAdultContent: visionBlockAdult,
          action: visionAction as any,
          warningMessage:
            'Aviso: Imagens contendo QR Codes Pix, links suspeitos ou promessas financeiras sao proibidas neste grupo.',
        },
        presentation: {
          enabled: presEnabled,
          deadlineHours: Number(presDeadlineHours) || 24,
          welcomeTemplate: presWelcomeTemplate,
          alreadyPresentedWelcomeTemplate: presAlreadyPresentedTemplate,
          autoKickOnTimeout: presAutoKick,
          notifyOnTimeout: presNotifyOnTimeout,
          timeoutKickMessage: presTimeoutKickMsg,
          confirmOnPresentation: presConfirmOnDone,
          confirmMessage: presConfirmMsg,
          pvWarningTemplate: presPvWarningTemplate,
          managedGroupIds: presManagedGroupIds,
        },
      });
      addToast({
        type: 'success',
        title: 'Regras de Blindagem',
        message: 'Todas as politicas de seguranca foram atualizadas com sucesso.',
      });
      await refreshGroupAdmin();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Salvar', message: err.message });
    } finally {
      setIsSavingPolicies(false);
    }
  };

  // Salvar configurações específicas de um grupo individual
  const handleSaveGroupSpecificConfig = async (groupId: string, specificCfg: GroupSpecificSecurityConfig) => {
    try {
      const existingPerGroup = groupSecurityConfig?.perGroupConfig || {};
      const updatedPerGroup = {
        ...existingPerGroup,
        [groupId]: specificCfg,
      };
      await api.saveGroupSecuritySettings({
        ...groupSecurityConfig,
        perGroupConfig: updatedPerGroup,
      });
      addToast({
        type: 'success',
        title: 'Regras do Grupo Salvas',
        message: 'Configurações personalizadas deste grupo foram atualizadas com sucesso.',
      });
      setSelectedGroupForConfig(null);
      await refreshGroupAdmin();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Salvar Grupo', message: err.message });
    }
  };

  // Varredura Ativa e Imediata de Lista Negra em todos os grupos
  const handleScanBlacklist = async () => {
    setIsScanningBlacklist(true);
    try {
      const res = await api.scanAndEnforceBlacklist();
      addToast({
        type: 'success',
        title: 'Varredura da Lista Negra Concluída',
        message: res.message || `${res.checked} participantes verificados, ${res.kicked} expulsos.`,
      });
      await refreshGroupAdmin();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro na Varredura', message: err.message });
    } finally {
      setIsScanningBlacklist(false);
    }
  };

  /* =========================================================================
     MODO SIMPLES: PARA O USUÁRIO NÍVEL 1 (SEM COMPLICAÇÃO)
     ========================================================================= */
  if (userMode === 'simple') {
    return (
      <div className="space-y-6 sm:space-y-7 max-w-5xl mx-auto">
        {/* Banner Acolhedor Dinâmico */}
        <div className="rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 sm:p-7 backdrop-blur-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30 mb-2">
              <SparklesAnimated size={16} />
              <span>Modo Fácil Ativo &bull; Gestão Descomplicada</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[var(--text-primary)]">
              Proteger Meus Grupos do WhatsApp
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1 max-w-xl">
              Ative o horário de dormir do grupo e bloqueie spammers e invasores com apenas 1 clique.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setUserMode('advanced')}
            className="self-start sm:self-center px-4 py-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] transition-all shadow-xs flex items-center gap-2 cursor-pointer group"
          >
            <SliderHorizontal size="16" variant="Bulk" className="iconsax-animated text-[var(--accent)] group-hover:rotate-12 transition-transform" />
            <span>Modo Pro</span>
          </button>
        </div>

        {/* 2 Controles Principais */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
          {/* Card 1: Horário de Dormir (Modo Noturno) */}
          <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-7 shadow-xs flex flex-col justify-between space-y-5">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30 flex items-center justify-center">
                    <ClockAnimated size={22} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[var(--text-primary)]">
                      Fechar Grupos para Dormir
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Modo Noturno Automático
                    </p>
                  </div>
                </div>
                <HeroSwitch
                  checked={nightEnabled}
                  onChange={(checked) => {
                    setNightEnabled(checked);
                    api.saveGroupSecuritySettings({
                      ...groupSecurityConfig,
                      nightMode: {
                        ...groupSecurityConfig?.nightMode,
                        enabled: checked,
                      },
                    }).then(() => {
                      addToast({
                        type: checked ? 'success' : 'info',
                        title: checked ? 'Modo Noturno Ativado' : 'Modo Noturno Desativado',
                        message: checked ? 'Seus grupos fecharão às 22h e abrirão às 08h automaticamente.' : 'Os grupos permanecerão abertos 24h.',
                      });
                      refreshGroupAdmin();
                    });
                  }}
                />
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Silencia o chat das <strong className="text-[var(--text-primary)]">22:00 até às 08:00</strong> e avisa os membros educadamente com uma mensagem de boa noite.
              </p>
            </div>
            <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>Horário: 22h00 &rarr; 08h00</span>
              <span className={`font-semibold inline-flex items-center gap-1.5 ${nightEnabled ? 'text-[var(--accent)]' : 'text-[var(--text-tertiary)]'}`}>
                {nightEnabled ? (
                  <>
                    <IconsaxTickCircle size="15" variant="Bulk" className="iconsax-animated" />
                    <span>Ativo</span>
                  </>
                ) : (
                  <span>Desligado</span>
                )}
              </span>
            </div>
          </div>

          {/* Card 2: Proteção Anti-Golpe */}
          <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-7 shadow-xs flex flex-col justify-between space-y-5">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30 flex items-center justify-center">
                    <ShieldCheckAnimated size={22} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[var(--text-primary)]">
                      Blindagem Anti-Golpe &amp; Spam
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Proteção Inteligente
                    </p>
                  </div>
                </div>
                <HeroSwitch
                  checked={antiLink}
                  onChange={(checked) => {
                    setAntiLink(checked);
                    api.saveGroupSecuritySettings({
                      ...groupSecurityConfig,
                      antiLink: {
                        ...groupSecurityConfig?.antiLink,
                        enabled: checked,
                      },
                      antiInternational: {
                        ...groupSecurityConfig?.antiInternational,
                        enabled: checked,
                      },
                    }).then(() => {
                      addToast({
                        type: checked ? 'success' : 'info',
                        title: checked ? 'Blindagem Ativada' : 'Blindagem Desativada',
                        message: checked ? 'Seus grupos estão protegidos contra golpes e invasores.' : 'Proteção automática desligada.',
                      });
                      refreshGroupAdmin();
                    });
                  }}
                />
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Remove automaticamente links maliciosos, números de outros países invasores e travas de WhatsApp.
              </p>
            </div>
            <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>Status da Defesa</span>
              <span className={`font-semibold inline-flex items-center gap-1.5 ${antiLink ? 'text-[var(--accent)]' : 'text-[var(--text-tertiary)]'}`}>
                {antiLink ? (
                  <>
                    <IconsaxTickCircle size="15" variant="Bulk" className="iconsax-animated" />
                    <span>Protegido 100%</span>
                  </>
                ) : (
                  <span>Desligado</span>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Lista de Grupos Onde Você é Administrador */}
        <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-7 shadow-xs space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                Meus Grupos ({adminGroups.length})
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Grupos onde seu WhatsApp é administrador
              </p>
            </div>
            <HeroButton
              variant="outline"
              size="sm"
              onClick={refreshGroupAdmin}
              className="gap-2"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Atualizar</span>
            </HeroButton>
          </div>

          {adminGroups.length === 0 ? (
            <div className="text-center py-8 text-[var(--text-tertiary)] text-xs">
              Nenhum grupo onde você é administrador encontrado. Conecte seu WhatsApp e sincronize os grupos.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {adminGroups.map((g) => (
                <div
                  key={g.id}
                  className="p-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] flex items-center justify-between gap-3 transition-colors hover:border-[var(--border-medium)]"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                      {g.name}
                    </p>
                    <p className="text-[10px] text-[var(--text-secondary)] truncate">
                      {g.isReadOnly ? 'Silenciado (Apenas Admins)' : 'Chat Aberto a Todos'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleMute(g)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors shrink-0 ${
                      g.isReadOnly
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500/25'
                        : 'bg-[var(--accent)]/15 text-[var(--accent)] hover:bg-[var(--accent)]/25'
                    }`}
                  >
                    {g.isReadOnly ? 'Abrir Chat' : 'Silenciar'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Header & Métricas Rápidas */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 shadow-xs backdrop-blur-xl">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30 mb-2">
            <ShieldCheckAnimated size={16} />
            <span>Central Unificada &bull; Gestão &amp; Defesa de Comunidades</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-[var(--text-primary)]">
            Comunidades sob Minha Administração
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1 max-w-2xl">
            Monitore suas comunidades, configure a apresentação com auto-kick em 24h, aprove pedidos de entrada e blinde seus grupos com inteligência.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <HeroButton
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowDeepAuditModal(true)}
            className="border-[var(--accent)]/40 text-[var(--accent)] bg-[var(--accent)]/10 hover:bg-[var(--accent)]/20"
            title="Auditoria com diagnóstico de riscos e vulnerabilidades"
          >
            <SparklesAnimated size={15} />
            <span>Auditoria IA</span>
          </HeroButton>

          <HeroButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setShowGuideAccordion(!showGuideAccordion)}
          >
            <BookOpen className="h-4 w-4 text-[var(--accent)]" />
            <span>{showGuideAccordion ? 'Ocultar Guia' : 'Guia de Uso'}</span>
          </HeroButton>
        </div>
      </div>

      {/* Guia Didático Colapsável */}
      {showGuideAccordion && (
        <StepGuide
          title="Guia Rápido de Moderação do Bot"
          subtitle="Aprenda a blindar suas comunidades contra invasores, automatizar horários e moderar conteúdo com inteligência"
          steps={[
            {
              number: 1,
              title: 'Ative o Bot nas Comunidades Desejadas',
              description:
                'Na aba "Minhas Comunidades", ative individualmente os grupos que deseja moderar ou use o botão "Ativar em Todos".',
            },
            {
              number: 2,
              title: 'Apresentação Obrigatória (24h)',
              description:
                'O bot cobra automaticamente Nome, Idade, Cidade/Estado, Vertente e leitura das regras. Membros que já se apresentaram em outro grupo da comunidade são acolhidos sem cobrança repetida.',
            },
            {
              number: 3,
              title: 'Pedidos de Entrada & Defesa',
              description:
                'Monitore solicitações de entrada de grupos fechados e configure filtros contra DDI internacional, links e spam.',
            },
          ]}
          tip="Comandos no WhatsApp: Digite !status, !fechar, !abrir, !ban @usuario ou !regras diretamente no chat do grupo pelo celular."
        />
      )}

      {/* BARRA DE NAVEGAÇÃO SEGMENTADA POR ABAS (RESPONSIVA MULTI-DISPOSITIVOS) */}
      <div className="flex items-center gap-2 p-1.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-xs overflow-x-auto scrollbar-none whitespace-nowrap">
        <button
          type="button"
          onClick={() => setCurrentSection('communities')}
          className={`shrink-0 px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all cursor-pointer ${
            currentSection === 'communities'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
          }`}
        >
          <Users className="h-4 w-4" />
          <span>Minhas Comunidades</span>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/20 text-white">
            {adminGroups.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentSection('description-ai')}
          className={`shrink-0 px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all cursor-pointer ${
            currentSection === 'description-ai'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
          }`}
        >
          <BookOpen className="h-4 w-4" />
          <span>Descrição &amp; Regras (IA)</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentSection('humanized-chat')}
          className={`shrink-0 px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all cursor-pointer ${
            currentSection === 'humanized-chat'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
          }`}
        >
          <Sparkles className="h-4 w-4" />
          <span>Chat Humanizado (IA)</span>
          {chatEnabled ? (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/20 text-emerald-500 font-bold">
              Ativo
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/20 text-white">
              Off
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setCurrentSection('presentation')}
          className={`shrink-0 px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all cursor-pointer ${
            currentSection === 'presentation'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
          }`}
        >
          <ClockAnimated size={15} />
          <span>Apresentação (24h)</span>
          {pendingPresCount > 0 ? (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-amber-500 text-white animate-pulse">
              {pendingPresCount}
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/20 text-white">
              {presentations.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setCurrentSection('security')}
          className={`shrink-0 px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all cursor-pointer ${
            currentSection === 'security'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          <span>Blindagem &amp; Moderação</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentSection('blacklist')}
          className={`shrink-0 px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all cursor-pointer ${
            currentSection === 'blacklist'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
          }`}
        >
          <UserX className="h-4 w-4" />
          <span>Lista Negra</span>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/20 text-white">
            {blacklistEntries.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentSection('logs')}
          className={`shrink-0 px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all cursor-pointer ${
            currentSection === 'logs'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
          }`}
        >
          <FileText className="h-4 w-4" />
          <span>Logs &amp; Auditoria</span>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/20 text-white">
            {securityEvents.length}
          </span>
        </button>
      </div>

      {/* SEÇÃO 4: BLINDAGEM & MODERAÇÃO */}
      {currentSection === 'security' && (
        <div className="space-y-6">
      {/* SELETOR DE MODO GLOBAL & PRESETS */}
      <HeroCard className="space-y-5 p-6 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30">
              <Sliders className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[var(--text-primary)]">Modo de Moderação &amp; Presets Inteligentes</h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Escolha o perfil que melhor atende as suas comunidades ou ajuste de forma minuciosa
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <HeroButton
              variant="outline"
              size="sm"
              onClick={() => setShowDeepAuditModal(true)}
              className="border-[var(--accent)]/40 text-[var(--accent)] bg-[var(--accent)]/10 hover:bg-[var(--accent)]/20"
              title="Executar análise aprofundada de regras, vulnerabilidades e riscos por IA"
            >
              <SparklesAnimated size={15} />
              <span>Auditoria Minuciosa por IA</span>
              <HeroBadge variant="primary" size="sm">
                Novo
              </HeroBadge>
            </HeroButton>

            <HeroButton
              variant="secondary"
              size="sm"
              onClick={() => setShowGuideAccordion(!showGuideAccordion)}
            >
              <BookOpen className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>{showGuideAccordion ? 'Recolher Explicações' : 'Como Funciona Cada Função?'}</span>
              {showGuideAccordion ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </HeroButton>
          </div>
        </div>

        {/* Botoes de Presets */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Card Modo Recomendado */}
          <div
            onClick={() => handleApplyPreset('recommended')}
            className={`rounded-2xl border p-5 cursor-pointer transition-all ${
              configMode === 'recommended'
                ? 'border-[var(--accent)] bg-[var(--accent)]/10 shadow-sm ring-1 ring-[var(--accent)]/20'
                : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-medium)]'
            }`}
          >
            <div className="flex items-center justify-between mb-2.5">
              <strong className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <SparklesAnimated size={15} />
                <span>Modo Recomendado (Padrão Seguro)</span>
              </strong>
              {configMode === 'recommended' && (
                <HeroBadge variant="primary" size="sm">
                  Ativo
                </HeroBadge>
              )}
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
              Ideal para grupos de divulgação e comunidades abertas. Permite postagens normais de membros, fotos de produtos e links legítimos.
              Bloqueia apenas ameaças reais (golpes, links maliciosos e invasões).
            </p>
          </div>

          {/* Card Modo Estrito */}
          <div
            onClick={() => handleApplyPreset('strict')}
            className={`rounded-2xl border p-5 cursor-pointer transition-all ${
              configMode === 'strict'
                ? 'border-rose-500/60 bg-rose-500/10 shadow-sm ring-1 ring-rose-500/20'
                : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-medium)]'
            }`}
          >
            <div className="flex items-center justify-between mb-2.5">
              <strong className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <Lock className="h-3.5 w-3.5 text-rose-500" />
                <span>Modo Estrito (Grupos Fechados / Aulas)</span>
              </strong>
              {configMode === 'strict' && (
                <HeroBadge variant="danger" size="sm">
                  Ativo
                </HeroBadge>
              )}
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
              Blindagem máxima para turmas fechadas, grupos de avisos e clientes. Bloqueia links externos, restringe mídias e expulsa números internacionais não autorizados.
            </p>
          </div>

          {/* Card Modo Manual Personalizado */}
          <div
            onClick={() => setConfigMode('custom')}
            className={`rounded-2xl border p-5 cursor-pointer transition-all ${
              configMode === 'custom'
                ? 'border-[var(--accent)] bg-[var(--accent)]/10 shadow-sm ring-1 ring-[var(--accent)]/20'
                : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-medium)]'
            }`}
          >
            <div className="flex items-center justify-between mb-2.5">
              <strong className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <Sliders className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>Modo Manual Personalizado</span>
              </strong>
              {configMode === 'custom' && (
                <HeroBadge variant="primary" size="sm">
                  Ativo
                </HeroBadge>
              )}
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
              Controle individual e minucioso de cada parâmetro nos formulários abaixo. Permite ligar ou desligar cada tipo de mídia, regras de spam e filtros.
            </p>
          </div>
        </div>

        {/* ACCORDION DIDATICO: EXPLICACAO DETALHADA DE CADA FUNCAO */}
        {showGuideAccordion && (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-5 space-y-4 text-xs text-[var(--text-primary)] animate-fadeIn">
            <h4 className="font-semibold text-[var(--text-primary)] flex items-center gap-2 border-b border-[var(--border-subtle)] pb-2.5">
              <Info className="h-4 w-4 text-[var(--accent)]" />
              <span>Manual Detalhado de Cada Função de Segurança</span>
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[11px] text-[var(--text-secondary)]">
              <div className="p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-1">
                <strong className="text-[var(--accent)] block">Filtro Anti-Número Internacional</strong>
                <p>
                  Bloqueia robôs e invasores estrangeiros com DDI de fora do Brasil (ex: +234, +62, +1).
                  Ao manter marcada a opção de administradores, amigos do exterior adicionados manualmente por você ou parceiros nunca serão expulsos.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-1">
                <strong className="text-[var(--accent)] block">Moderação Inteligente de Links</strong>
                <p>
                  Identifica se o grupo é voltado a divulgação. Em grupos de links, postagens legítimas de membros não são apagadas.
                  Apenas links maliciosos comprovados (golpe do Pix, roubo de contas, phishing ou vírus APK) são eliminados.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-1">
                <strong className="text-[var(--accent)] block">Política de Mídias (Fotos, Vídeos, Áudios)</strong>
                <p>
                  Permite definir com exatidão quais tipos de arquivos são aceitos. A opção de proteção contra flood de figurinhas impede que
                  ataques travem o WhatsApp dos membros enviando dezenas de stickers em sequência.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-1">
                <strong className="text-[var(--accent)] block">IA Vision &amp; Inspeção de Imagens</strong>
                <p>
                  O motor de visão computacional examina imagens enviadas. No perfil Seguro, fotos normais de produtos, oráculos, banners comerciais
                  e memes são liberadas. Apenas golpes flagrantes e pornografia são removidos.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-1">
                <strong className="text-[var(--accent)] block">Lista Negra (Blacklist Inteligente)</strong>
                <p>
                  Combina feeds globais de ameaças contra botnets de invasão e a sua lista própria de bloqueio. Membros registrados na Lista Negra
                  são impedidos de ingressar ou de enviar mensagens no grupo.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-1">
                <strong className="text-[var(--accent)] block">Anti-Spam &amp; Flood de Mensagens</strong>
                <p>
                  Detecta membros que disparam a mesma mensagem repetidas vezes ou enviam muitas linhas em poucos segundos, aplicando advertências
                  ou expulsão conforme sua definição.
                </p>
              </div>
            </div>
          </div>
        )}
      </HeroCard>

      {/* Grid Principal: Night Mode & Regras de Blindagem */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-7">
        {/* Card: Horário de Funcionamento & Night Mode */}
        <HeroCard className="space-y-5 p-6 sm:p-7">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30">
                <ClockAnimated size={22} />
              </div>
              <div>
                <h3 className="text-base font-bold text-[var(--text-primary)]">Horário de Funcionamento &amp; Night Mode</h3>
                <p className="text-xs text-[var(--text-secondary)]">Fechamento noturno e abertura automática com aviso</p>
              </div>
            </div>
            <HeroBadge variant={nightEnabled ? 'primary' : 'neutral'} size="sm">
              {nightEnabled ? 'Ativo' : 'Desativado'}
            </HeroBadge>
          </div>

          <form onSubmit={handleSaveNightMode} className="space-y-4 text-xs">
            <div className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <div>
                <strong className="block text-[var(--text-primary)] font-medium">Ativar Fechamento Noturno Automático</strong>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Tranca o grupo à noite e reabre pela manhã nos horários programados.
                </span>
              </div>
              <HeroSwitch
                checked={nightEnabled}
                onChange={setNightEnabled}
              />
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1.5">
                  Horário de Fechamento
                </label>
                <div className="flex items-center gap-2">
                  <select
                    value={closeHour}
                    onChange={(e) => setCloseHour(Number(e.target.value))}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  >
                    {[18, 19, 20, 21, 22, 23, 0].map((h) => (
                      <option key={h} value={h}>
                        {String(h).padStart(2, '0')}h
                      </option>
                    ))}
                  </select>
                  <span className="text-[var(--text-secondary)]">:</span>
                  <select
                    value={closeMinute}
                    onChange={(e) => setCloseMinute(Number(e.target.value))}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  >
                    {[0, 15, 30, 45].map((m) => (
                      <option key={m} value={m}>
                        {String(m).padStart(2, '0')}m
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1.5">
                  Horário de Reabertura
                </label>
                <div className="flex items-center gap-2">
                  <select
                    value={openHour}
                    onChange={(e) => setOpenHour(Number(e.target.value))}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  >
                    {[5, 6, 7, 8, 9, 10, 11].map((h) => (
                      <option key={h} value={h}>
                        {String(h).padStart(2, '0')}h
                      </option>
                    ))}
                  </select>
                  <span className="text-[var(--text-secondary)]">:</span>
                  <select
                    value={openMinute}
                    onChange={(e) => setOpenMinute(Number(e.target.value))}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  >
                    {[0, 15, 30, 45].map((m) => (
                      <option key={m} value={m}>
                        {String(m).padStart(2, '0')}m
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1.5">
                Mensagem Enviada ANTES de Trancar o Grupo (Tag: {'{grupo}'})
              </label>
              <textarea
                rows={2}
                value={closeMsg}
                onChange={(e) => setCloseMsg(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1.5">
                Mensagem Enviada APÓS Reabrir o Grupo (Tag: {'{grupo}'})
              </label>
              <textarea
                rows={2}
                value={openMsg}
                onChange={(e) => setOpenMsg(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <HeroButton
              type="submit"
              variant="primary"
              loading={isSavingNightMode}
              className="w-full bg-[var(--accent)] hover:opacity-90 text-[var(--accent-foreground)] shadow-xs flex items-center justify-center gap-2"
            >
              <ClockAnimated size={16} />
              <span>Salvar Programação de Horários</span>
            </HeroButton>
          </form>
        </HeroCard>

        {/* Card: Políticas de Blindagem & Expulsão */}
        <HeroCard className="space-y-5 p-6 sm:p-7">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30">
                <ShieldCheckAnimated size={22} />
              </div>
              <div>
                <h3 className="text-base font-bold text-[var(--text-primary)]">Regras de Blindagem &amp; Expulsão</h3>
                <p className="text-xs text-[var(--text-secondary)]">Proteções ativas contra invasores e golpes</p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSavePolicies} className="space-y-4 text-xs">
            {/* Anti-Internacional */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <strong className="block text-[var(--text-primary)] font-medium">Filtro Anti-Número Internacional</strong>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    Controla o ingresso de números com DDI estrangeiro fora do Brasil (+55).
                  </span>
                </div>
                <HeroSwitch
                  checked={antiIntl}
                  onChange={setAntiIntl}
                />
              </div>

              {antiIntl && (
                <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3.5">
                  <div className="flex items-center justify-between bg-[var(--bg-surface)] p-3 rounded-xl border border-[var(--border-subtle)]">
                    <div>
                      <strong className="block text-[var(--text-primary)] text-[11px] font-medium">
                        Permitir Internacionais Adicionados por Administradores (Recomendado)
                      </strong>
                      <span className="text-[10px] text-[var(--text-secondary)]">
                        Amigos e contatos de fora adicionados manualmente por você ou outros admins não serão expulsos.
                      </span>
                    </div>
                    <HeroSwitch
                      checked={allowIfAddedByAdmin}
                      onChange={setAllowIfAddedByAdmin}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text-secondary)] font-medium">Ação para estrangeiros não autorizados:</span>
                    <select
                      value={antiIntlAction}
                      onChange={(e) => setAntiIntlAction(e.target.value as any)}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[var(--text-primary)] text-[11px] focus:border-[var(--accent)] outline-none"
                    >
                      <option value="alert_only">Apenas Registrar Alerta no Radar</option>
                      <option value="kick">Expulsar Imediatamente do Grupo</option>
                    </select>
                  </div>

                  {/* Lista Branca de Contatos Internacionais Confiaveis */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--text-primary)] font-semibold flex items-center gap-1.5">
                        <Globe className="h-3.5 w-3.5 text-[var(--accent)]" />
                        <span>Lista Branca de Números Internacionais Confiáveis</span>
                      </span>
                      <span className="text-[10px] text-[var(--text-secondary)]">Nunca serão expulsos</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Cadastre números específicos com DDI de pessoas do exterior para liberação automática permanente.
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newWhiteNumber}
                        onChange={(e) => setNewWhiteNumber(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddWhitelistedNumber())}
                        placeholder="Ex: 5511912776643 ou 351912345678"
                        className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:border-[var(--accent)] outline-none"
                      />
                      <HeroButton
                        type="button"
                        size="sm"
                        variant="primary"
                        onClick={handleAddWhitelistedNumber}
                        className="bg-[var(--accent)] hover:opacity-90 text-[var(--accent-foreground)] shadow-xs"
                      >
                        Adicionar
                      </HeroButton>
                    </div>

                    {whitelistedNumbers.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1.5">
                        {whitelistedNumbers.map((num) => (
                          <span
                            key={num}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/30 bg-[var(--accent)]/10 px-3 py-1 text-[11px] text-[var(--accent)] font-mono"
                          >
                            <span>+{num}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveWhitelistedNumber(num)}
                              className="text-[var(--accent)] hover:opacity-75 transition-opacity"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Anti-Raid / Bot Defense */}
            <div className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <div>
                <strong className="block text-[var(--text-primary)] font-medium">Defesa Anti-Raid &amp; Anti-Bot</strong>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Revoga o link de convite se múltiplos membros entrarem simultaneamente para conter invasões.
                </span>
              </div>
              <HeroSwitch
                checked={antiRaid}
                onChange={setAntiRaid}
              />
            </div>

            {/* Moderacao Inteligente de Links */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <strong className="block text-[var(--text-primary)] font-medium">Moderação Inteligente de Links</strong>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    Verifica links sem prejudicar postagens normais em grupos de divulgação.
                  </span>
                </div>
                <HeroSwitch
                  checked={antiLink}
                  onChange={setAntiLink}
                />
              </div>

              {antiLink && (
                <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5 text-[11px]">
                  <div className="flex items-center justify-between py-1">
                    <span className="text-[var(--text-secondary)]">
                      Permitir links em grupos de divulgação / links (Não remover posts normais de membros)
                    </span>
                    <HeroSwitch
                      checked={allowLinksInLinkGroups}
                      onChange={setAllowLinksInLinkGroups}
                    />
                  </div>

                  <div className="flex items-center justify-between py-1">
                    <span className="text-[var(--text-secondary)]">
                      Inspeção de ameaças (Apagar apenas se for comprovadamente golpe, vírus, phishing ou Pix falso)
                    </span>
                    <HeroSwitch
                      checked={checkMaliciousOnly}
                      onChange={setCheckMaliciousOnly}
                    />
                  </div>

                  <div className="flex items-center justify-between pt-1.5">
                    <span className="text-[var(--text-secondary)]">Ação para links maliciosos:</span>
                    <select
                      value={antiLinkAction}
                      onChange={(e) => setAntiLinkAction(e.target.value as any)}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[var(--text-primary)] text-[11px] focus:border-[var(--accent)] outline-none"
                    >
                      <option value="delete_and_warn">Apagar e Advertir (Até 3 advertências)</option>
                      <option value="delete_and_kick">Apagar e Expulsar Imediatamente</option>
                      <option value="warn_only">Apenas Registrar Alerta</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* POLITICA MINUCIOSA DE POSTAGENS E MIDIAS */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <strong className="block text-[var(--text-primary)] font-medium">Política de Mídias &amp; Tipos de Postagem</strong>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    Defina individualmente quais formatos de mídia são permitidos no grupo.
                  </span>
                </div>
                <HeroSwitch
                  checked={mediaPolicyEnabled}
                  onChange={setMediaPolicyEnabled}
                />
              </div>

              {mediaPolicyEnabled && (
                <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3 text-[11px]">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <label className="flex items-center gap-2 cursor-pointer bg-[var(--bg-surface)] p-2.5 rounded-xl border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent)]/40 transition-colors">
                      <input
                        type="checkbox"
                        checked={allowImages}
                        onChange={(e) => setAllowImages(e.target.checked)}
                        className="rounded border-[var(--border-subtle)] text-[var(--accent)] focus:ring-[var(--accent)]"
                      />
                      <Image className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Fotos</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer bg-[var(--bg-surface)] p-2.5 rounded-xl border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent)]/40 transition-colors">
                      <input
                        type="checkbox"
                        checked={allowVideos}
                        onChange={(e) => setAllowVideos(e.target.checked)}
                        className="rounded border-[var(--border-subtle)] text-[var(--accent)] focus:ring-[var(--accent)]"
                      />
                      <Video className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Vídeos</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer bg-[var(--bg-surface)] p-2.5 rounded-xl border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent)]/40 transition-colors">
                      <input
                        type="checkbox"
                        checked={allowAudios}
                        onChange={(e) => setAllowAudios(e.target.checked)}
                        className="rounded border-[var(--border-subtle)] text-[var(--accent)] focus:ring-[var(--accent)]"
                      />
                      <Mic className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Áudios</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer bg-[var(--bg-surface)] p-2.5 rounded-xl border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent)]/40 transition-colors">
                      <input
                        type="checkbox"
                        checked={allowStickers}
                        onChange={(e) => setAllowStickers(e.target.checked)}
                        className="rounded border-[var(--border-subtle)] text-[var(--accent)] focus:ring-[var(--accent)]"
                      />
                      <Smile className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Figurinhas</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer bg-[var(--bg-surface)] p-2.5 rounded-xl border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent)]/40 transition-colors">
                      <input
                        type="checkbox"
                        checked={allowDocuments}
                        onChange={(e) => setAllowDocuments(e.target.checked)}
                        className="rounded border-[var(--border-subtle)] text-[var(--accent)] focus:ring-[var(--accent)]"
                      />
                      <FileText className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Documentos</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer bg-[var(--bg-surface)] p-2.5 rounded-xl border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent)]/40 transition-colors">
                      <input
                        type="checkbox"
                        checked={blockStickerFlood}
                        onChange={(e) => setBlockStickerFlood(e.target.checked)}
                        className="rounded border-[var(--border-subtle)] text-[var(--accent)] focus:ring-[var(--accent)]"
                      />
                      <Zap className="h-3.5 w-3.5 text-rose-500" />
                      <span>Anti-Flood</span>
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* IA Vision & Defesa Visual */}
            <div className="rounded-2xl border border-[var(--accent)]/30 bg-[var(--accent)]/5 p-4 sm:p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <strong className="block text-[var(--text-primary)] font-medium flex items-center gap-2">
                    <SparklesAnimated size={15} />
                    <span>IA Vision &amp; OCR (Inspeção de Imagens)</span>
                  </strong>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    Examina fotos para detectar e apagar QR Codes fraudulentos e banners de golpe.
                  </span>
                </div>
                <HeroSwitch
                  checked={visionEnabled}
                  onChange={setVisionEnabled}
                />
              </div>

              {visionEnabled && (
                <div className="pt-3 border-t border-[var(--accent)]/15 space-y-2.5 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text-secondary)]">Nível de Rigor da IA Vision:</span>
                    <select
                      value={visionStrictness}
                      onChange={(e: any) => setVisionStrictness(e.target.value)}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[var(--text-primary)] cursor-pointer focus:border-[var(--accent)] outline-none"
                    >
                      <option value="safe">Seguro (Protege postagens normais de vendas/panfletos)</option>
                      <option value="moderate">Moderado</option>
                      <option value="strict">Rigoroso (Bloqueia qualquer banner com texto)</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1.5">
                    <label className="flex items-center gap-2 cursor-pointer text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        checked={visionBlockPix}
                        onChange={(e) => setVisionBlockPix(e.target.checked)}
                        className="rounded border-[var(--border-subtle)] text-[var(--accent)]"
                      />
                      <span>Bloquear QR Code Pix</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        checked={visionBlockScam}
                        onChange={(e) => setVisionBlockScam(e.target.checked)}
                        className="rounded border-[var(--border-subtle)] text-[var(--accent)]"
                      />
                      <span>Bloquear Banners Scam</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        checked={visionBlockAdult}
                        onChange={(e) => setVisionBlockAdult(e.target.checked)}
                        className="rounded border-[var(--border-subtle)] text-[var(--accent)]"
                      />
                      <span>Bloquear Adulto</span>
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Anti-Spam / Anti-Flood */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <strong className="block text-[var(--text-primary)] font-medium">Anti-Spam &amp; Flood de Mensagens</strong>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    Controla o envio repetitivo ou disparos contínuos de mensagens por um mesmo membro.
                  </span>
                </div>
                <HeroSwitch
                  checked={antiSpamEnabled}
                  onChange={setAntiSpamEnabled}
                />
              </div>

              {antiSpamEnabled && (
                <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5 text-[11px]">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="text-[var(--text-secondary)] block mb-1">Máximo de mensagens:</span>
                      <input
                        type="number"
                        min={2}
                        max={20}
                        value={maxMsgsWindow}
                        onChange={(e) => setMaxMsgsWindow(Number(e.target.value))}
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] outline-none"
                      />
                    </div>
                    <div>
                      <span className="text-[var(--text-secondary)] block mb-1">Em intervalo de segundos:</span>
                      <input
                        type="number"
                        min={5}
                        max={60}
                        value={windowSecs}
                        onChange={(e) => setWindowSecs(Number(e.target.value))}
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[var(--text-secondary)]">Bloquear mensagens consecutivas idênticas</span>
                    <HeroSwitch
                      checked={blockDuplicateMessages}
                      onChange={setBlockDuplicateMessages}
                    />
                  </div>

                  {/* Anti-Flood de Publicações / Links em Grupos */}
                  <div className="pt-3 mt-2 border-t border-[var(--border-subtle)] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[var(--text-primary)]">
                        🛡️ Anti-Flood de Publicações / Divulgações (Ex: Grupos de Links):
                      </span>
                      <span className="text-[10px] text-amber-500 font-semibold bg-amber-500/10 px-2 py-0.5 rounded-full">
                        Máx 3 Permitidas
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <span className="text-[var(--text-secondary)] block mb-1">Máx publicações por membro:</span>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={maxPublicationsPerMember}
                          onChange={(e) => setMaxPublicationsPerMember(Number(e.target.value))}
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] outline-none"
                        />
                      </div>
                      <div>
                        <span className="text-[var(--text-secondary)] block mb-1">Janela de apuração (horas):</span>
                        <input
                          type="number"
                          min={1}
                          max={72}
                          value={publicationWindowHours}
                          onChange={(e) => setPublicationWindowHours(Number(e.target.value))}
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[var(--text-secondary)]">Ação ao exceder o limite de publicações:</span>
                      <select
                        value={publicationAction}
                        onChange={(e) => setPublicationAction(e.target.value as any)}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[var(--text-primary)] text-[11px] focus:border-[var(--accent)] outline-none"
                      >
                        <option value="delete_and_warn">Apagar post excedente e advertir (3 advertências = ban)</option>
                        <option value="delete_and_kick">Apagar post excedente e expulsar imediatamente</option>
                      </select>
                    </div>

                    <div>
                      <span className="text-[var(--text-secondary)] block mb-1">Mensagem de aviso no grupo:</span>
                      <input
                        type="text"
                        value={publicationExceededMessage}
                        onChange={(e) => setPublicationExceededMessage(e.target.value)}
                        placeholder="Tags: {membro}, {grupo}, {max}, {horas}"
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Redefinicao Automatica / Periodica de Links de Convite */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <strong className="block text-[var(--text-primary)] font-medium flex items-center gap-2">
                    <RotateCcw className="h-4 w-4 text-rose-500" />
                    <span>Redefinição Automática de Links de Convite</span>
                  </strong>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    Renova periodicamente os links oficiais de convite dos seus grupos para evitar vazamentos e invasões por bots.
                  </span>
                </div>
                <HeroSwitch
                  checked={autoRevokeEnabled}
                  onChange={setAutoRevokeEnabled}
                />
              </div>

              {autoRevokeEnabled && (
                <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3 text-[11px]">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="text-[var(--text-secondary)] block mb-1">Frequência de redefinição:</span>
                      <input
                        type="number"
                        min={1}
                        max={90}
                        value={autoRevokeIntervalValue}
                        onChange={(e) => setAutoRevokeIntervalValue(Number(e.target.value))}
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] outline-none"
                      />
                    </div>
                    <div>
                      <span className="text-[var(--text-secondary)] block mb-1">Unidade de tempo:</span>
                      <select
                        value={autoRevokeIntervalType}
                        onChange={(e) => setAutoRevokeIntervalType(e.target.value as any)}
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] outline-none"
                      >
                        <option value="days">Dias</option>
                        <option value="weeks">Semanas</option>
                        <option value="months">Meses</option>
                      </select>
                    </div>
                  </div>

                  <p className="text-[11px] text-[var(--text-tertiary)]">
                    Próximo ciclo: a cada {autoRevokeIntervalValue} {autoRevokeIntervalType === 'days' ? 'dia(s)' : autoRevokeIntervalType === 'weeks' ? 'semana(s)' : 'mês(es)'}. Ao renovar, o link antigo para de funcionar e o novo é salvo no sistema.
                  </p>
                </div>
              )}
            </div>

            {/* Controle de Notificacoes de Sincronizacao */}
            <div className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <div>
                <strong className="block text-[var(--text-primary)] font-medium">Silenciar Avisos de Sincronização de Rotina</strong>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Desativa os alertas repetidos de conexão e sincronização de grupos em segundo plano.
                </span>
              </div>
              <HeroSwitch
                checked={suppressSyncNotifications}
                onChange={setSuppressSyncNotifications}
              />
            </div>

            <HeroButton
              type="submit"
              variant="primary"
              loading={isSavingPolicies}
              className="w-full bg-[var(--accent)] hover:opacity-90 text-[var(--accent-foreground)] shadow-xs flex items-center justify-center gap-2"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Salvar Regras de Blindagem</span>
            </HeroButton>
          </form>
        </HeroCard>
        </div>
        </div>
      )}

      {/* SEÇÃO 5: GESTAO DE LISTA NEGRA INTELIGENTE (BLACKLIST) */}
      {currentSection === 'blacklist' && (
        <div className="space-y-6">
      <HeroCard className="space-y-5 p-6 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-500 border border-rose-500/20">
              <UserX className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                <span>Lista Negra Inteligente &amp; Inteligência contra Golpes</span>
                <HeroBadge variant="danger" size="sm">
                  {blacklistEntries.length} Ameaças
                </HeroBadge>
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Bloqueio automático de botnets de raid, fazendas de spam internacional e golpistas reportados
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <HeroButton
              type="button"
              variant="outline"
              size="sm"
              loading={isScanningBlacklist}
              onClick={handleScanBlacklist}
              className="border-rose-500/40 text-rose-500 hover:bg-rose-500/10 cursor-pointer"
              title="Faz uma varredura em todos os grupos onde o bot é admin e expulsa imediatamente qualquer participante na lista negra"
            >
              <UserX className="h-3.5 w-3.5" />
              <span>{isScanningBlacklist ? 'Varrendo Grupos...' : 'Escanear e Expulsar dos Grupos'}</span>
            </HeroButton>

            <HeroButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleSyncThreatFeeds}
            >
              <RefreshCw className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>Sincronizar Feeds</span>
            </HeroButton>

            <HeroButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setShowBulkImport(!showBulkImport)}
            >
              <Upload className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>Importar em Lote</span>
            </HeroButton>

            <HeroButton
              type="button"
              variant="danger"
              size="sm"
              onClick={() => setShowAddBlacklist(!showAddBlacklist)}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Novo Bloqueio</span>
            </HeroButton>
          </div>
        </div>

        {/* Modal / Form de Novo Bloqueio Manual */}
        {showAddBlacklist && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-5 space-y-4 animate-fadeIn">
            <div className="flex items-center justify-between">
              <strong className="text-xs text-[var(--text-primary)] flex items-center gap-1.5 font-semibold">
                <Plus className="h-4 w-4 text-rose-500" />
                <span>Cadastrar Novo Número ou Prefixo na Lista Negra</span>
              </strong>
              <button
                type="button"
                onClick={() => setShowAddBlacklist(false)}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3.5">
              <div>
                <label className="text-[11px] text-[var(--text-secondary)] block mb-1 font-medium">Telefone ou Prefixo: *</label>
                <input
                  type="text"
                  value={newPattern}
                  onChange={(e) => setNewPattern(e.target.value)}
                  placeholder="Ex: 5521999990001 ou 23480"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-rose-500 font-mono"
                />
              </div>
              <div>
                <label className="text-[11px] text-[var(--text-secondary)] block mb-1 font-medium">Nome / Identificação:</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ex: Trava-Zap / Falso Pix"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="text-[11px] text-[var(--text-secondary)] block mb-1 font-medium">Motivo do Bloqueio: *</label>
                <input
                  type="text"
                  value={newReason}
                  onChange={(e) => setNewReason(e.target.value)}
                  placeholder="Ex: Golpe do Pix / Botnet"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="text-[11px] text-[var(--text-secondary)] block mb-1 font-medium">Nível de Risco:</label>
                <select
                  value={newThreatLevel}
                  onChange={(e: any) => setNewThreatLevel(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-rose-500"
                >
                  <option value="high">Alto Risco</option>
                  <option value="critical">Crítico (Expulsão Imediata)</option>
                  <option value="medium">Médio</option>
                </select>
              </div>
            </div>
            <div>
              <label className="text-[11px] text-[var(--text-secondary)] block mb-1 font-medium">Evidências e Detalhes da Ameaça (Opcional):</label>
              <input
                type="text"
                value={newEvidence}
                onChange={(e) => setNewEvidence(e.target.value)}
                placeholder="Ex: Postou link de phishing serasa.apk no grupo às 14h / disparador de pornografia"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-rose-500"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-1">
              <HeroButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setShowAddBlacklist(false)}
              >
                Cancelar
              </HeroButton>
              <HeroButton
                type="button"
                variant="danger"
                size="sm"
                onClick={handleAddBlacklistEntry}
              >
                Salvar Bloqueio
              </HeroButton>
            </div>
          </div>
        )}

        {/* Modal / Form de Importacao em Lote */}
        {showBulkImport && (
          <div className="rounded-2xl border border-[var(--accent)]/30 bg-[var(--accent)]/5 p-5 space-y-4 animate-fadeIn">
            <div className="flex items-center justify-between">
              <strong className="text-xs text-[var(--text-primary)] flex items-center gap-2 font-semibold">
                <Upload className="h-4 w-4 text-[var(--accent)]" />
                <span>Importação em Lote de Números e Prefixos</span>
              </strong>
              <button
                type="button"
                onClick={() => setShowBulkImport(false)}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Cole abaixo uma lista de telefones (separados por quebra de linha, vírgula ou ponto e vírgula). Números com 3 a 5 dígitos serão cadastrados como prefixos e números longos como telefones exatos.
            </p>
            <textarea
              rows={4}
              value={bulkImportText}
              onChange={(e) => setBulkImportText(e.target.value)}
              placeholder="5511999990001&#10;5511999990002&#10;23470&#10;628"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)]"
            />
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
              <input
                type="text"
                value={bulkImportReason}
                onChange={(e) => setBulkImportReason(e.target.value)}
                placeholder="Motivo padrão (ex: Raid reportada em 27/10)"
                className="w-full sm:w-1/2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
              <div className="flex gap-2.5 w-full sm:w-auto justify-end">
                <HeroButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowBulkImport(false)}
                  className="flex items-center gap-1.5"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Cancelar</span>
                </HeroButton>
                <HeroButton
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleBulkImport}
                  className="bg-[var(--accent)] hover:opacity-90 text-[var(--accent-foreground)] shadow-xs flex items-center gap-1.5"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Processar Importação</span>
                </HeroButton>
              </div>
            </div>
          </div>
        )}

        {/* Tabela de Entradas da Blacklist */}
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2.5">
            <input
              type="text"
              value={blacklistSearch}
              onChange={(e) => setBlacklistSearch(e.target.value)}
              placeholder="Buscar ameaça ou número..."
              className="w-full sm:w-72 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none"
            />
            <a
              href="/api/group-admin/blacklist/export?format=csv"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2 transition-colors shadow-2xs"
            >
              <Download className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <span>Exportar CSV</span>
            </a>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[var(--border-subtle)]">
            <table className="w-full text-left border-collapse text-xs min-w-[780px]">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
                  <th className="p-3 font-semibold">Infrator / Número</th>
                  <th className="p-3 font-semibold">Origem & Geolocalização</th>
                  <th className="p-3 font-semibold">Motivo & Evidências</th>
                  <th className="p-3 font-semibold">Risco</th>
                  <th className="p-3 font-semibold">Denunciante</th>
                  <th className="p-3 font-semibold text-center">Bloqueios</th>
                  <th className="p-3 font-semibold text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-[var(--text-primary)]">
                {filteredBlacklist.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-[var(--text-secondary)]">
                      Nenhuma ameaça encontrada com o termo buscado.
                    </td>
                  </tr>
                ) : (
                  filteredBlacklist.map((item) => (
                    <tr key={item.id} className="hover:bg-[var(--bg-canvas)] transition-colors">
                      <td className="p-3">
                        <div className="flex items-center gap-2.5">
                          {item.profilePictureUrl ? (
                            <img
                              src={item.profilePictureUrl}
                              alt={item.name || item.pattern}
                              className="w-8 h-8 rounded-full object-cover border border-[var(--border-subtle)] shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-rose-500/10 text-rose-500 flex items-center justify-center font-bold text-xs shrink-0 border border-rose-500/20">
                              {(item.name || item.pattern).charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <div className="font-mono font-bold text-rose-500 dark:text-rose-400">
                              {item.type === 'prefix' ? `+${item.pattern}*` : `+${item.pattern}`}
                            </div>
                            <div className="text-[11px] font-medium text-[var(--text-primary)]">
                              {item.name || (item.type === 'prefix' ? 'Faixa / Prefixo' : 'Usuário Não Identificado')}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-medium text-[var(--text-primary)]">
                          {item.countryName || (item.countryCode ? `DDI +${item.countryCode}` : 'Internacional')}
                        </div>
                        {item.stateRegion && (
                          <div className="text-[10px] text-[var(--text-secondary)]">
                            {item.stateRegion}
                          </div>
                        )}
                        {item.carrierOrOrigin && (
                          <div className="text-[10px] text-sky-500 font-mono">
                            {item.carrierOrOrigin}
                          </div>
                        )}
                      </td>
                      <td className="p-3 max-w-xs">
                        <span className="block font-medium text-[var(--text-primary)]">{item.reason}</span>
                        {(item.evidenceDetails || item.notes) && (
                          <span className="text-[10px] text-[var(--text-secondary)] block truncate">
                            {item.evidenceDetails || item.notes}
                          </span>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="flex items-center gap-1.5">
                          <HeroBadge
                            variant={item.threatLevel === 'critical' ? 'danger' : item.threatLevel === 'medium' ? 'neutral' : 'warning'}
                            size="sm"
                          >
                            {item.threatLevel === 'critical' ? 'Crítico' : item.threatLevel === 'medium' ? 'Médio' : 'Alto'}
                          </HeroBadge>
                          {item.riskScore !== undefined && (
                            <span className="text-[10px] font-mono font-bold text-[var(--text-secondary)]">
                              {item.riskScore}/100
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3">
                        <span className="text-[11px] text-[var(--text-secondary)]">
                          {item.reportedBy ? `@${item.reportedBy}` : (item.source === 'threat_intel' ? 'Threat Intel' : 'Comunidade')}
                        </span>
                      </td>
                      <td className="p-3 font-mono text-[var(--text-secondary)] text-center font-bold">
                        {item.hitsCount || 0}
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveBlacklistEntry(item.id, item.pattern)}
                          className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          title="Remover da lista negra global"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </HeroCard>

      {/* Simulador de Cenários de Teste */}
      <HeroCard className="p-6 sm:p-7 space-y-4">
        <h4 className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
          <SparklesAnimated size={16} />
          <span>Simulador de Cenários de Blindagem em Tempo Real</span>
        </h4>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <HeroButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => handleSimulate('intl_join', 'Entrada Estrangeira (+1)')}
            className="w-full flex items-center justify-center gap-1.5"
          >
            <Globe className="h-3.5 w-3.5 text-sky-500" />
            <span>Entrada Estrangeira</span>
          </HeroButton>
          <HeroButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => handleSimulate('blacklist_join', 'Invasor em Lista Negra')}
            className="w-full flex items-center justify-center gap-1.5"
          >
            <UserX className="h-3.5 w-3.5 text-rose-500" />
            <span>Invasor Lista Negra</span>
          </HeroButton>
          <HeroButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => handleSimulate('raid_attack', 'Ataque Raid em Massa')}
            className="w-full flex items-center justify-center gap-1.5"
          >
            <Zap className="h-3.5 w-3.5 text-amber-500" />
            <span>Ataque Raid em Massa</span>
          </HeroButton>
          <HeroButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => handleSimulate('anti_link', 'Link Proibido')}
            className="w-full flex items-center justify-center gap-1.5"
          >
            <AlertTriangle className="h-3.5 w-3.5 text-orange-500" />
            <span>Link Proibido</span>
          </HeroButton>
        </div>
      </HeroCard>
        </div>
      )}

      {/* SEÇÃO 1: COMUNIDADES SOB MINHA ADMINISTRAÇÃO */}
      {currentSection === 'communities' && (
      <HeroCard className="overflow-hidden p-0 rounded-3xl">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 border-b border-[var(--border-subtle)] p-6">
          <div>
            <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2.5">
              <UsersAnimated size={18} />
              <span>Comunidades sob Minha Administração ({adminGroups.length})</span>
            </h3>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Selecione quais grupos terão o bot ativo para responder comandos e moderar
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-tertiary)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrar grupos..."
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-8 pr-3.5 py-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
            <HeroButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => handleBatchToggle('enable_all')}
              className="flex items-center gap-1.5"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              <span>Ativar em Todos</span>
            </HeroButton>
            <HeroButton
              type="button"
              variant="danger"
              size="sm"
              onClick={() => handleBatchToggle('disable_all')}
              className="flex items-center gap-1.5"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>Desativar Todos</span>
            </HeroButton>
            <HeroButton
              type="button"
              variant="secondary"
              size="sm"
              loading={isBatchMuting}
              onClick={() => handleBatchMute(true)}
              className="flex items-center gap-1.5 border-amber-500/30 text-amber-500 hover:bg-amber-500/10"
              title="Trancar todos os grupos para apenas administradores"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Trancar Todos</span>
            </HeroButton>
            <HeroButton
              type="button"
              variant="secondary"
              size="sm"
              loading={isBatchMuting}
              onClick={() => handleBatchMute(false)}
              className="flex items-center gap-1.5 border-emerald-500/30 text-emerald-500 hover:bg-emerald-500/10"
              title="Abrir todos os grupos para mensagens de todos os membros"
            >
              <Unlock className="h-3.5 w-3.5" />
              <span>Abrir Todos</span>
            </HeroButton>
            <HeroButton
              type="button"
              variant="secondary"
              size="sm"
              loading={isRevokingBatchLinks}
              onClick={handleBatchRevokeLinks}
              className="flex items-center gap-1.5 border-rose-500/30 text-rose-500 hover:bg-rose-500/10"
              title="Redefinir links de convite de todos os grupos administrados"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Redefinir Todos os Links</span>
            </HeroButton>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[760px]">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
                <th className="p-4 font-semibold">Grupo</th>
                <th className="p-4 font-semibold">Atuação do Bot</th>
                <th className="p-4 font-semibold">Meu Papel</th>
                <th className="p-4 font-semibold">Membros</th>
                <th className="p-4 font-semibold">Status Chat</th>
                <th className="p-4 font-semibold text-right">Ações de Gestão</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-[var(--text-primary)]">
              {filteredAdminGroups.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-[var(--text-secondary)]">
                    Nenhum grupo administrado encontrado com os filtros selecionados.
                  </td>
                </tr>
              ) : (
                filteredAdminGroups.map((g) => {
                  const isBotActive = g.isBotActive !== false;
                  const isMuted = g.isReadOnly;

                  return (
                    <tr
                      key={g.id}
                      className={`hover:bg-[var(--bg-canvas)] transition-colors ${
                        !isBotActive ? 'opacity-65' : ''
                      }`}
                    >
                      <td className="p-4 font-medium">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-sm text-[var(--text-primary)]">{g.name}</span>
                            {g.isCommunityAnnounce ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-500 border border-amber-500/20" title="Grupo oficial de avisos e comunicados gerado automaticamente pelo WhatsApp ao criar a comunidade">
                                <Megaphone className="h-2.5 w-2.5" /> Canal de Avisos
                              </span>
                            ) : g.isCommunity ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-purple-500/10 px-2 py-0.5 text-[10px] font-medium text-purple-400 border border-purple-500/20" title="Comunidade raiz do WhatsApp">
                                <Users className="h-2.5 w-2.5" /> Comunidade
                              </span>
                            ) : g.linkedParent ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-blue-500/10 px-2 py-0.5 text-[10px] font-medium text-blue-400 border border-blue-500/20" title="Subgrupo vinculado a uma Comunidade">
                                Subgrupo
                              </span>
                            ) : null}
                          </div>
                          <span className="text-[11px] text-[var(--text-tertiary)] font-mono">{g.id}</span>
                        </div>
                      </td>

                      <td className="p-4">
                        <button
                          type="button"
                          onClick={() => handleToggleBot(g.id, g.name, !isBotActive)}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all cursor-pointer ${
                            isBotActive
                              ? 'bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30'
                              : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)]'
                          }`}
                        >
                          <Radio className={`h-3 w-3 ${isBotActive ? 'text-[var(--accent)] animate-pulse' : 'text-[var(--text-tertiary)]'}`} />
                          <span>{isBotActive ? 'Ativo' : 'Pausado'}</span>
                        </button>
                      </td>

                      <td className="p-4">
                        <HeroBadge
                          variant={g.isOwner ? 'warning' : 'primary'}
                          size="sm"
                        >
                          {g.isOwner ? 'Dono (Owner)' : 'Administrador'}
                        </HeroBadge>
                      </td>

                      <td className="p-4 text-[var(--text-secondary)] font-mono">
                        {g.participantsCount || '-'}
                      </td>

                      <td className="p-4">
                        <HeroBadge
                          variant={isMuted ? 'warning' : 'neutral'}
                          size="sm"
                        >
                          {isMuted ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                          <span>{isMuted ? 'Apenas Admins' : 'Aberto'}</span>
                        </HeroBadge>
                      </td>

                      <td className="p-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleMute(g)}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                              isMuted
                                ? 'border-amber-500/30 bg-amber-500/10 text-amber-500 hover:bg-amber-500/20'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)]'
                            }`}
                            title={isMuted ? 'Abrir conversa para todos os membros' : 'Trancar grupo (apenas administradores)'}
                          >
                            {isMuted ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                            <span>{isMuted ? 'Destrancar' : 'Trancar'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleRevokeLink(g)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-semibold text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                            title="Resetar e gerar novo link oficial de convite"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Novo Link</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenDescriptionEditor(g)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/10 px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent)]/20 transition-colors cursor-pointer"
                            title="Editar descrição do grupo e padronizar com IA"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>Regras &amp; IA</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setSelectedGroupForConfig(g)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors cursor-pointer"
                            title="Configurar regras individuais (Apresentação, Auto-Kick, Modo Noturno, Anti-Link)"
                          >
                            <Settings2 className="h-3.5 w-3.5" />
                            <span>Regras do Grupo</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </HeroCard>
      )}

      {/* SEÇÃO: PADRONIZAÇÃO DE DESCRIÇÃO & REGRAS COM IA */}
      {currentSection === 'description-ai' && (
        <div className="space-y-6">
          <HeroCard className="p-6 sm:p-7 space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
              <div>
                <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2.5">
                  <SparklesAnimated size={20} />
                  <span>Padronização de Descrição &amp; Regras da Comunidade com IA</span>
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  Gere descrições organizadas e acolhedoras com regras contra flood, limites de publicação, ban de conteúdo +18 e apresentação de 24h prontas para aplicar no WhatsApp.
                </p>
              </div>

              {descSelectedGroupId && (
                <div className="flex items-center gap-2">
                  <HeroButton
                    type="button"
                    variant="primary"
                    size="sm"
                    loading={isSavingDescription}
                    onClick={handleSaveDescriptionToWhatsApp}
                    className="flex items-center gap-2 px-4 py-2"
                  >
                    <Save className="h-4 w-4" />
                    <span>Salvar no WhatsApp</span>
                  </HeroButton>
                </div>
              )}
            </div>

            {/* Seletor de Grupo */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Users className="h-4 w-4 text-[var(--accent)]" />
                <span>Selecione o Grupo Administrado:</span>
              </label>
              <select
                value={descSelectedGroupId}
                onChange={async (e) => {
                  const gid = e.target.value;
                  setDescSelectedGroupId(gid);
                  if (gid) {
                    setIsLoadingGroupDesc(true);
                    try {
                      const res = await api.getGroupDescription(gid);
                      setDescGroupDescription(res.description || '');
                    } catch {
                      const target = adminGroups.find((g) => g.id === gid);
                      setDescGroupDescription(target?.description || '');
                    } finally {
                      setIsLoadingGroupDesc(false);
                    }
                  } else {
                    setDescGroupDescription('');
                  }
                }}
                className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] outline-none"
              >
                <option value="">-- Escolha um grupo administrado para gerenciar --</option>
                {adminGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.participantsCount || 0} membros) {g.isReadOnly ? '[Trancado]' : '[Aberto]'}
                  </option>
                ))}
              </select>
            </div>

            {descSelectedGroupId && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
                {/* Painel de Parâmetros da IA (Esquerda) */}
                <div className="lg:col-span-5 space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-[var(--accent)]" />
                      <span>Configurações do Prompt da IA</span>
                    </span>
                    <span className="text-[10px] font-mono text-[var(--accent)] bg-[var(--accent)]/10 px-2 py-0.5 rounded-full">
                      Gemini / IA Ativa
                    </span>
                  </div>

                  {/* Categoria */}
                  <div>
                    <label className="text-[11px] font-medium text-[var(--text-secondary)] block mb-1">
                      Nicho / Categoria do Grupo:
                    </label>
                    <select
                      value={descCategory}
                      onChange={(e) => setDescCategory(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] outline-none"
                    >
                      <option value="Links & Divulgação">Divulgação &amp; Troca de Links (com limite anti-flood)</option>
                      <option value="Espiritualidade, Ocultismo & Magia">Espiritualidade, Ocultismo &amp; Magia</option>
                      <option value="Estudos, PDFs & Conhecimento">Estudos, Livros &amp; PDFs</option>
                      <option value="Bate-Papo, Amizade & Acolhimento">Bate-Papo, Amizade &amp; Convivência</option>
                      <option value="Negócios, Vendas & Serviços">Negócios, Vendas &amp; Empreendedorismo</option>
                      <option value="Comunidade Geral">Comunidade Geral</option>
                    </select>
                  </div>

                  {/* Tom de Voz */}
                  <div>
                    <label className="text-[11px] font-medium text-[var(--text-secondary)] block mb-1">
                      Tom de Voz da Moderação:
                    </label>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      {[
                        { id: 'acolhedor', label: 'Acolhedor' },
                        { id: 'firme', label: 'Firme / Moderador' },
                        { id: 'formal', label: 'Formal' },
                      ].map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setDescTone(t.id)}
                          className={`p-2 rounded-xl text-center font-medium border text-xs transition-colors cursor-pointer ${
                            descTone === t.id
                              ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)]'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Regras a Incluir */}
                  <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                    <span className="text-[11px] font-bold text-[var(--text-primary)] block">
                      Regras Obrigatórias para a IA Inserir:
                    </span>

                    <label className="flex items-center justify-between text-xs text-[var(--text-secondary)] p-2 rounded-xl hover:bg-[var(--bg-surface)] cursor-pointer">
                      <span>👤 Apresentação Obrigatória em até 24h</span>
                      <HeroSwitch
                        checked={descIncludePresentation}
                        onChange={setDescIncludePresentation}
                      />
                    </label>

                    <label className="flex items-center justify-between text-xs text-[var(--text-secondary)] p-2 rounded-xl hover:bg-[var(--bg-surface)] cursor-pointer">
                      <span>🔗 Limite de Publicações ({descMaxPublications}/dia anti-flood)</span>
                      <HeroSwitch
                        checked={descIncludePublicationLimit}
                        onChange={setDescIncludePublicationLimit}
                      />
                    </label>

                    {descIncludePublicationLimit && (
                      <div className="flex items-center justify-between pl-4 pr-2 text-xs">
                        <span className="text-[var(--text-tertiary)]">Máx publicações permitidas:</span>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={descMaxPublications}
                          onChange={(e) => setDescMaxPublications(Number(e.target.value))}
                          className="w-16 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 text-center font-bold text-xs text-[var(--text-primary)]"
                        />
                      </div>
                    )}

                    <div className="text-[11px] text-[var(--text-tertiary)] p-2 rounded-xl bg-[var(--bg-surface)] space-y-1">
                      <div className="flex items-center gap-1.5 text-emerald-500 font-semibold">
                        <Check className="h-3 w-3" />
                        <span>Proibição de +18 / pornô / vazados (ban imediato)</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-emerald-500 font-semibold">
                        <Check className="h-3 w-3" />
                        <span>Proibição de fake pix, golpes e invasão de PV</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-emerald-500 font-semibold">
                        <Check className="h-3 w-3" />
                        <span>Aviso de moderação ativa e inteligência artificial</span>
                      </div>
                    </div>
                  </div>

                  {/* Instruções Adicionais */}
                  <div>
                    <label className="text-[11px] font-medium text-[var(--text-secondary)] block mb-1">
                      Instruções Especiais ou Regras Próprias (opcional):
                    </label>
                    <textarea
                      rows={3}
                      value={descCustomRules}
                      onChange={(e) => setDescCustomRules(e.target.value)}
                      placeholder="Ex: Permitido apenas links de grupos de magia. Proibido links de cassino ou apostas."
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] outline-none resize-none"
                    />
                  </div>

                  <HeroButton
                    type="button"
                    variant="primary"
                    loading={isGeneratingDescWithAI}
                    onClick={handleGenerateDescWithAI}
                    className="w-full flex items-center justify-center gap-2 py-3 shadow-md"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>Gerar / Padronizar Descrição com IA</span>
                  </HeroButton>
                </div>

                {/* Editor e Visualizador da Descrição (Direita) */}
                <div className="lg:col-span-7 flex flex-col space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <FileText className="h-4 w-4 text-[var(--accent)]" />
                      <span>Descrição Oficial do Grupo no WhatsApp:</span>
                    </label>
                    <span className="text-[11px] font-mono text-[var(--text-tertiary)]">
                      {descGroupDescription.length} caracteres
                    </span>
                  </div>

                  {isLoadingGroupDesc ? (
                    <div className="h-80 flex flex-col items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
                      <RefreshCw className="h-6 w-6 animate-spin text-[var(--accent)] mb-2" />
                      <span className="text-xs">Buscando metadados atuais do WhatsApp...</span>
                    </div>
                  ) : (
                    <textarea
                      rows={14}
                      value={descGroupDescription}
                      onChange={(e) => setDescGroupDescription(e.target.value)}
                      placeholder="Clique em 'Gerar / Padronizar Descrição com IA' para criar as regras automaticamente ou digite o texto desejado aqui..."
                      className="w-full flex-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 text-xs font-sans text-[var(--text-primary)] leading-relaxed focus:border-[var(--accent)] outline-none resize-y"
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Dica: Esta descrição será enviada diretamente à API oficial do grupo no WhatsApp.
                    </p>

                    <HeroButton
                      type="button"
                      variant="primary"
                      loading={isSavingDescription}
                      onClick={handleSaveDescriptionToWhatsApp}
                      className="flex items-center gap-2 px-5 py-2.5 shadow-md"
                    >
                      <Save className="h-4 w-4" />
                      <span>Salvar e Atualizar no WhatsApp</span>
                    </HeroButton>
                  </div>
                </div>
              </div>
            )}
          </HeroCard>
        </div>
      )}

      {/* SEÇÃO: ATENDIMENTO CONVERSACIONAL HUMANIZADO POR IA */}
      {currentSection === 'humanized-chat' && (
        <div className="space-y-6">
          {/* Card Principal: Configuração do Chat Humanizado */}
          <HeroCard className="overflow-hidden p-0 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 border-b border-[var(--border-subtle)] p-6 bg-[var(--bg-canvas)]">
              <div>
                <div className="flex items-center gap-2.5">
                  <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <SparklesAnimated size={20} />
                    <span>Atendimento Conversacional Humanizado por IA</span>
                  </h3>
                  {chatEnabled && (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                      Chat Ativo ({chatHumanizationLevel === 'high' ? '100% Zap Informal' : 'Coloquial'})
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  O bot conversa com os membros de forma completamente natural, com abreviações brasileiras reais (vc, tbm, pra, blz). Nunca ensina procedimentos perigosos ou rituais destrutivos, acolhe a pessoa e marca a administração.
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <HeroButton
                  type="button"
                  variant="primary"
                  size="sm"
                  loading={isSavingChat}
                  onClick={handleSaveChat}
                  className="flex items-center gap-2 px-5 py-2.5 shadow-sm"
                >
                  <Save className="h-4 w-4" />
                  <span>Salvar Configurações</span>
                </HeroButton>
              </div>
            </div>

            <div className="p-6 space-y-6 text-xs">
              {/* Controles Principais */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 flex items-center justify-between">
                  <div>
                    <strong className="block text-[var(--text-primary)] font-semibold">Ativar Chat Humanizado</strong>
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      Habilita o bot a conversar com os membros
                    </span>
                  </div>
                  <HeroSwitch checked={chatEnabled} onChange={setChatEnabled} />
                </div>

                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 flex items-center justify-between">
                  <div>
                    <strong className="block text-[var(--text-primary)] font-semibold">Simular Digitação no WhatsApp</strong>
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      Exibe "digitando..." por {chatTypingDelay}s antes de enviar
                    </span>
                  </div>
                  <HeroSwitch checked={chatSimulateTyping} onChange={setChatSimulateTyping} />
                </div>

                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                  <label className="block text-[var(--text-primary)] font-semibold mb-1">
                    Gatilho de Resposta
                  </label>
                  <select
                    value={chatTriggerMode}
                    onChange={(e: any) => setChatTriggerMode(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)] font-semibold"
                  >
                    <option value="mentions_or_replies">Quando Marcado ou Citado (@bot / resposta)</option>
                    <option value="all_messages">Todas as Mensagens (Interativo contínuo)</option>
                    <option value="sensitive_only">Apenas em Temas Sensíveis (Acolhimento + Admins)</option>
                  </select>
                </div>
              </div>

              {/* Blindagem de Segurança e Desvio de Rituais Destrutivos */}
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-amber-500/20 pb-3">
                  <div className="flex items-center gap-2.5">
                    <ShieldAlert className="h-5 w-5 text-amber-500" />
                    <div>
                      <h4 className="font-bold text-sm text-[var(--text-primary)]">
                        Blindagem Contra Práticas Destrutivas &amp; Acolhimento Humano
                      </h4>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Se um membro pedir rituais de destruição, ataques ou feitiços para prejudicar outros, o bot NUNCA ensina. Ele conversa com empatia para entender o que houve e chama os administradores.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">Marcar Admins:</span>
                      <HeroSwitch checked={chatTagAdmins} onChange={setChatTagAdmins} />
                    </div>
                  </div>
                </div>

                {/* Palavras-chave Sensíveis */}
                <div>
                  <label className="block font-semibold text-[var(--text-primary)] mb-2">
                    Palavras e Expressões que Ativam o Acolhimento e Chamada de Admins:
                  </label>
                  <div className="flex flex-wrap items-center gap-2 mb-3">
                    {chatSensitiveKeywords.map((kw) => (
                      <span
                        key={kw}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] shadow-2xs"
                      >
                        <span>{kw}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveKeyword(kw)}
                          className="hover:text-rose-500 cursor-pointer p-0.5"
                          title="Remover palavra"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center gap-2 max-w-md">
                    <input
                      type="text"
                      value={newKeywordInput}
                      onChange={(e) => setNewKeywordInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddKeyword();
                        }
                      }}
                      placeholder="Adicionar termo sensível (ex: pacto, vingança)..."
                      className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                    />
                    <HeroButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={handleAddKeyword}
                      className="gap-1.5"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Adicionar</span>
                    </HeroButton>
                  </div>
                </div>

                {/* Instruções de Desvio */}
                <div>
                  <label className="block font-semibold text-[var(--text-primary)] mb-1">
                    Diretriz de Conduta e Não-Ensino Prejudicial:
                  </label>
                  <textarea
                    rows={3}
                    value={chatDeflectionInstructions}
                    onChange={(e) => setChatDeflectionInstructions(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 font-mono text-[11px] text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  />
                </div>
              </div>

              {/* Personalidade & Instruções de Humanização da IA */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block font-semibold text-xs text-[var(--text-primary)]">
                      Personalidade da IA &amp; Tom de Voz Informal do WhatsApp
                    </label>
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      Define como o bot conversa no dia a dia do grupo (gírias, abreviações, cordialidade)
                    </span>
                  </div>

                  <HeroButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setChatPersonalityPrompt(
                        `Você é um membro ativo e moderador muito acolhedor deste grupo no WhatsApp.\nSeu estilo de falar é 100% HUMANIZADO, como uma pessoa real conversando no zap pelo celular:\n- Use abreviações comuns de WhatsApp: "vc", "tbm", "pra", "pq", "oq", "ta", "blz", "né", "opa", "valeu", "tranquilo", "eita".\n- Pontuação solta, informal e empática. Ocasionalmente use minúsculas ou expressões coloquiais naturais.\n- NUNCA fale como robô, ChatGPT ou assistente corporativo. Não use frases protocolares como "Posso ajudar em algo mais?".\n- Seja muito compreensivo, prestativo e converse para entender as necessidades da pessoa.`
                      )
                    }
                    className="text-[11px] text-[var(--accent)] hover:underline"
                  >
                    Restaurar Padrão Humanizado
                  </HeroButton>
                </div>

                <textarea
                  rows={6}
                  value={chatPersonalityPrompt}
                  onChange={(e) => setChatPersonalityPrompt(e.target.value)}
                  className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] leading-relaxed"
                />
              </div>

              {/* Simulador Interativo em Tempo Real */}
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Bot className="h-5 w-5 text-[var(--accent)]" />
                  <div>
                    <h4 className="font-bold text-sm text-[var(--text-primary)]">
                      Simulador de Resposta em Tempo Real
                    </h4>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Teste qualquer pergunta ou pedido (inclusive de destruição) para ver como o bot responde com naturalidade e acolhimento antes de atuar no WhatsApp real.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <input
                    type="text"
                    value={testChatMessage}
                    onChange={(e) => setTestChatMessage(e.target.value)}
                    placeholder="Digite uma mensagem para testar a IA (ex: quero um ritual de destruição)..."
                    className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  />
                  <HeroButton
                    type="button"
                    variant="primary"
                    size="sm"
                    loading={isTestingChat}
                    onClick={handleSimulateChat}
                    className="flex items-center justify-center gap-2 px-5 py-2.5"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>Testar Resposta</span>
                  </HeroButton>
                </div>

                {testChatReply && (
                  <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-2 animate-fadeIn">
                    <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Resposta Simulada do Bot no WhatsApp:</span>
                    </span>
                    <p className="text-xs text-[var(--text-primary)] whitespace-pre-wrap font-sans leading-relaxed bg-[var(--bg-surface)] p-3.5 rounded-xl border border-[var(--border-subtle)]">
                      {testChatReply}
                    </p>
                  </div>
                )}
              </div>

              {/* Barra Inferior de Ação: Salvar */}
              <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row items-center justify-between gap-3 bg-[var(--bg-canvas)] -mx-6 -mb-6 p-6 rounded-b-3xl">
                <span className="text-xs text-[var(--text-secondary)]">
                  As configurações entram em vigor imediatamente nos grupos ativos.
                </span>
                <HeroButton
                  type="button"
                  variant="primary"
                  size="md"
                  loading={isSavingChat}
                  onClick={handleSaveChat}
                  className="flex items-center gap-2 px-6 shadow-sm"
                >
                  <Save className="h-4 w-4" />
                  <span>Salvar Configurações do Chat Humanizado</span>
                </HeroButton>
              </div>
            </div>
          </HeroCard>
        </div>
      )}

      {/* SEÇÃO 2: APRESENTAÇÃO OBRIGATÓRIA (24H & AUTO-KICK) */}
      {currentSection === 'presentation' && (
        <div className="space-y-6">
      {/* Card de Configuração: Sistema de Apresentação Obrigatória de Membros (Prazo 24h & Auto-Kick) */}
      <HeroCard className="overflow-hidden p-0 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 border-b border-[var(--border-subtle)] p-6 bg-[var(--bg-canvas)]">
          <div>
            <div className="flex items-center gap-2.5">
              <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                <ClockAnimated size={20} />
                <span>Apresentação Obrigatória de Novos Membros (Prazo 24h & Auto-Kick)</span>
              </h3>
              {presEnabled && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                  Sistema Ativo ({presDeadlineHours}h)
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Ao entrar no grupo, o bot envia texto solicitando nome, foto, idade, cidade/estado, vertente e regras. Membros que não se apresentarem no prazo de {presDeadlineHours} horas são removidos automaticamente pelo bot.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <HeroButton
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowAiModal(true)}
              className="flex items-center gap-2 border-[var(--accent)]/30 text-[var(--accent)] hover:bg-[var(--accent)]/10"
            >
              <Sparkles className="h-4 w-4" />
              <span>Gerar / Incrementar com IA</span>
            </HeroButton>

            <HeroButton
              type="button"
              variant="primary"
              size="sm"
              disabled={isSavingPresentation}
              onClick={handleSavePresentation}
              className="flex items-center gap-2"
            >
              <Check className="h-4 w-4" />
              <span>{isSavingPresentation ? 'Salvando...' : 'Salvar Regras'}</span>
            </HeroButton>
          </div>
        </div>

        <div className="p-6 space-y-6 text-xs">
          {/* Controles Principais */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 flex items-center justify-between">
              <div>
                <strong className="block text-[var(--text-primary)] font-semibold">Ativar Apresentação Obrigatória</strong>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Cobra apresentação de quem entra (por link ou convite de admin)
                </span>
              </div>
              <HeroSwitch checked={presEnabled} onChange={setPresEnabled} />
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 flex items-center justify-between">
              <div>
                <strong className="block text-[var(--text-primary)] font-semibold">Remoção Automática (Auto-Kick)</strong>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Expulsa do grupo quem não se apresentar dentro de {presDeadlineHours}h
                </span>
              </div>
              <HeroSwitch checked={presAutoKick} onChange={setPresAutoKick} />
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <label className="block text-[var(--text-primary)] font-semibold mb-1">
                Prazo Limite para Apresentação
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={72}
                  value={presDeadlineHours}
                  onChange={(e) => setPresDeadlineHours(Math.max(1, parseInt(e.target.value) || 24))}
                  className="w-20 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)] font-bold text-center"
                />
                <span className="text-xs text-[var(--text-secondary)] font-medium">horas (Padrão: 24h)</span>
                <div className="flex gap-1 ml-auto">
                  <button
                    type="button"
                    onClick={() => setPresDeadlineHours(12)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer transition-colors ${
                      presDeadlineHours === 12
                        ? 'bg-[var(--accent)] text-white'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--border-subtle)]'
                    }`}
                  >
                    12h
                  </button>
                  <button
                    type="button"
                    onClick={() => setPresDeadlineHours(24)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer transition-colors ${
                      presDeadlineHours === 24
                        ? 'bg-[var(--accent)] text-white'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--border-subtle)]'
                    }`}
                  >
                    24h
                  </button>
                  <button
                    type="button"
                    onClick={() => setPresDeadlineHours(48)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer transition-colors ${
                      presDeadlineHours === 48
                        ? 'bg-[var(--accent)] text-white'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--border-subtle)]'
                    }`}
                  >
                    48h
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Editor de Texto de Boas-Vindas e Apresentação Personalizada */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <strong className="block text-sm text-[var(--text-primary)] font-bold flex items-center gap-2">
                  <span>Mensagem Personalizada de Saudação & Apresentação</span>
                </strong>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Esta mensagem é enviada marcando o novo membro assim que ele entra no grupo
                </span>
              </div>

              <HeroButton
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowAiModal(true)}
                className="flex items-center gap-1.5 border-[var(--accent)]/40 text-[var(--accent)] hover:bg-[var(--accent)]/10 shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Incrementar com IA</span>
              </HeroButton>
            </div>

            <textarea
              rows={9}
              value={presWelcomeTemplate}
              onChange={(e) => setPresWelcomeTemplate(e.target.value)}
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] leading-relaxed"
              placeholder="Digite o texto de apresentação com as orientações do grupo..."
            />

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-semibold text-[var(--text-tertiary)]">Tags dinâmicas suportadas:</span>
              <button
                type="button"
                onClick={() => setPresWelcomeTemplate((prev) => prev + ' @{membro}')}
                className="px-2 py-0.5 rounded-md bg-[var(--accent)]/10 text-[var(--accent)] font-mono text-[10px] cursor-pointer hover:bg-[var(--accent)]/20 transition-colors"
                title="Insere a marcação direta do novo membro"
              >
                @{'{membro}'}
              </button>
              <button
                type="button"
                onClick={() => setPresWelcomeTemplate((prev) => prev + ' {grupo}')}
                className="px-2 py-0.5 rounded-md bg-[var(--accent)]/10 text-[var(--accent)] font-mono text-[10px] cursor-pointer hover:bg-[var(--accent)]/20 transition-colors"
                title="Insere o nome da comunidade"
              >
                {'{grupo}'}
              </button>
              <button
                type="button"
                onClick={() => setPresWelcomeTemplate((prev) => prev + ' {prazo}')}
                className="px-2 py-0.5 rounded-md bg-[var(--accent)]/10 text-[var(--accent)] font-mono text-[10px] cursor-pointer hover:bg-[var(--accent)]/20 transition-colors"
                title="Insere a quantidade de horas (ex: 24)"
              >
                {'{prazo}'}
              </button>
              <button
                type="button"
                onClick={() => setPresWelcomeTemplate((prev) => prev + ' {nome}')}
                className="px-2 py-0.5 rounded-md bg-[var(--bg-surface)] text-[var(--text-secondary)] font-mono text-[10px] cursor-pointer hover:bg-[var(--border-subtle)] transition-colors"
                title="Insere o nome ou telefone do membro"
              >
                {'{nome}'}
              </button>
            </div>

            {/* Botão de Salvar Imediato da Mensagem de Apresentação */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-3 border-t border-[var(--border-subtle)] mt-2">
              <div className="text-[11px] text-[var(--text-tertiary)] flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                <span>Texto enviado automaticamente sempre que um novo membro ingressar na comunidade.</span>
              </div>
              <HeroButton
                type="button"
                variant="primary"
                size="sm"
                loading={isSavingPresentation}
                onClick={handleSavePresentation}
                className="flex items-center justify-center gap-2 px-5 py-2.5 shadow-sm"
              >
                <Save className="h-4 w-4" />
                <span>Salvar Mensagem de Apresentação</span>
              </HeroButton>
            </div>
          </div>

          {/* Editor de Mensagem Acolhedora para Membros Já Apresentados na Comunidade */}
          <div className="rounded-2xl border border-sky-500/20 bg-sky-500/5 p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <strong className="block text-sm text-[var(--text-primary)] font-bold flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-sky-500" />
                  <span>Mensagem para Quem Já Faz Parte da Comunidade</span>
                </strong>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Enviada automaticamente quando um membro já se apresentou em outro grupo da mesma comunidade. NÃO exige nova apresentação e NÃO inicia contagem regressiva de 24h!
                </span>
              </div>
            </div>

            <textarea
              rows={4}
              value={presAlreadyPresentedTemplate}
              onChange={(e) => setPresAlreadyPresentedTemplate(e.target.value)}
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-sky-500 leading-relaxed"
              placeholder="Digite a mensagem de boas-vindas acolhedora para membros já cadastrados..."
            />

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-semibold text-[var(--text-tertiary)]">Tags dinâmicas:</span>
              <button
                type="button"
                onClick={() => setPresAlreadyPresentedTemplate((prev) => prev + ' @{membro}')}
                className="px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-500 font-mono text-[10px] cursor-pointer hover:bg-sky-500/20 transition-colors"
              >
                @{'{membro}'}
              </button>
              <button
                type="button"
                onClick={() => setPresAlreadyPresentedTemplate((prev) => prev + ' {grupo}')}
                className="px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-500 font-mono text-[10px] cursor-pointer hover:bg-sky-500/20 transition-colors"
              >
                {'{grupo}'}
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-3 border-t border-[var(--border-subtle)] mt-2">
              <div className="text-[11px] text-[var(--text-tertiary)] flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-sky-500" />
                <span>Reconhecimento inteligente por ID da Comunidade WhatsApp mãe.</span>
              </div>
              <HeroButton
                type="button"
                variant="primary"
                size="sm"
                loading={isSavingPresentation}
                onClick={handleSavePresentation}
                className="flex items-center justify-center gap-2 px-5 py-2.5 shadow-sm"
              >
                <Save className="h-4 w-4" />
                <span>Salvar Texto da Comunidade</span>
              </HeroButton>
            </div>
          </div>

          {/* Opções Complementares: Notificação de Kick e Confirmação */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <strong className="block text-[var(--text-primary)] font-medium">Avisar no Grupo Antes do Auto-Kick</strong>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    Envia mensagem explicando a remoção por prazo esgotado
                  </span>
                </div>
                <HeroSwitch checked={presNotifyOnTimeout} onChange={setPresNotifyOnTimeout} />
              </div>
              {presNotifyOnTimeout && (
                <textarea
                  rows={3}
                  value={presTimeoutKickMsg}
                  onChange={(e) => setPresTimeoutKickMsg(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 font-mono text-[11px] text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  placeholder="Mensagem de expulsão por tempo esgotado..."
                />
              )}
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <strong className="block text-[var(--text-primary)] font-medium">Confirmar Apresentação Recebida</strong>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    Envia mensagem de boas-vindas definitivas quando o membro se apresentar
                  </span>
                </div>
                <HeroSwitch checked={presConfirmOnDone} onChange={setPresConfirmOnDone} />
              </div>
              {presConfirmOnDone && (
                <textarea
                  rows={3}
                  value={presConfirmMsg}
                  onChange={(e) => setPresConfirmMsg(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 font-mono text-[11px] text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  placeholder="Mensagem enviada após a apresentação..."
                />
              )}
            </div>
          </div>

          {/* Mensagem de Aviso Preventivo no Privado (PV) 1h Antes da Remoção */}
          <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <strong className="block text-sm text-[var(--text-primary)] font-bold flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                  <span>Mensagem Preventiva no Privado (PV) - 1 Hora Antes da Remoção</span>
                </strong>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  O bot envia uma notificação direta no privado do membro faltando 1 hora para o término do prazo, alertando sobre a remoção iminente se não se apresentar.
                </span>
              </div>
            </div>

            <textarea
              rows={4}
              value={presPvWarningTemplate}
              onChange={(e) => setPresPvWarningTemplate(e.target.value)}
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-amber-500 leading-relaxed"
              placeholder="Digite o texto de alerta privado para o membro antes do auto-kick..."
            />

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-semibold text-[var(--text-tertiary)]">Tags dinâmicas:</span>
              <button
                type="button"
                onClick={() => setPresPvWarningTemplate((prev) => prev + ' @{membro}')}
                className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-500 font-mono text-[10px] cursor-pointer hover:bg-amber-500/20 transition-colors"
              >
                @{'{membro}'}
              </button>
              <button
                type="button"
                onClick={() => setPresPvWarningTemplate((prev) => prev + ' {grupo}')}
                className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-500 font-mono text-[10px] cursor-pointer hover:bg-amber-500/20 transition-colors"
              >
                {'{grupo}'}
              </button>
            </div>
          </div>

          {/* Seleção de Grupos para Apresentação Obrigatória */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <strong className="block text-sm text-[var(--text-primary)] font-bold flex items-center gap-2">
                  <Users className="h-4 w-4 text-[var(--accent)]" />
                  <span>Comunidades com Apresentação Obrigatória</span>
                </strong>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Deixe vazio para aplicar a todos os grupos administrados ou selecione grupos específicos.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPresManagedGroupIds(adminGroups.map((g) => g.id))}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:bg-[var(--border-subtle)] cursor-pointer"
                >
                  Selecionar Todos
                </button>
                <button
                  type="button"
                  onClick={() => setPresManagedGroupIds([])}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] hover:bg-[var(--border-subtle)] cursor-pointer"
                >
                  Limpar Seleção
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-2 max-h-48 overflow-y-auto">
              {adminGroups.map((grp) => {
                const isSelected = presManagedGroupIds.length === 0 || presManagedGroupIds.includes(grp.id);
                return (
                  <label
                    key={grp.id}
                    className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                      isSelected
                        ? 'border-[var(--accent)]/40 bg-[var(--accent)]/5 text-[var(--text-primary)] font-medium'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] opacity-60'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setPresManagedGroupIds((prev) => [...prev, grp.id]);
                        } else {
                          setPresManagedGroupIds((prev) => prev.filter((id) => id !== grp.id));
                        }
                      }}
                      className="rounded accent-[var(--accent)]"
                    />
                    <span className="truncate">{grp.name}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Barra de Ação Inferior: Salvar Todas as Configurações */}
          <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row items-center justify-between gap-3 bg-[var(--bg-canvas)] -mx-6 -mb-6 p-6 rounded-b-3xl">
            <span className="text-xs text-[var(--text-secondary)]">
              As alterações têm efeito imediato para todos os novos membros que entrarem.
            </span>
            <HeroButton
              type="button"
              variant="primary"
              size="md"
              loading={isSavingPresentation}
              onClick={handleSavePresentation}
              className="flex items-center gap-2 px-6 shadow-sm"
            >
              <Save className="h-4 w-4" />
              <span>Salvar Todas as Configurações de Apresentação</span>
            </HeroButton>
          </div>
        </div>
      </HeroCard>

      {/* Card de Monitoramento: Membros em Apresentação Obrigatória (Contagem Regressiva em Tempo Real) */}
      <HeroCard className="overflow-hidden p-0 rounded-3xl border border-[var(--border-subtle)]">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 border-b border-[var(--border-subtle)] p-6 bg-[var(--bg-surface)]">
          <div>
            <div className="flex items-center gap-2.5">
              <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Users className="h-5 w-5 text-[var(--accent)]" />
                <span>Membros em Apresentação Obrigatória ({presentations.length})</span>
              </h3>
              {presentations.filter((p) => !p.presented && !p.removed).length > 0 && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-500 border border-amber-500/20">
                  {presentations.filter((p) => !p.presented && !p.removed).length} Aguardando Apresentação
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Acompanhamento de prazo de 24 horas por membro em cada grupo. Se o membro não enviar mensagem, o auto-kick é acionado.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-tertiary)]" />
              <input
                type="text"
                placeholder="Buscar membro ou grupo..."
                value={presentationSearch}
                onChange={(e) => setPresentationSearch(e.target.value)}
                className="w-48 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-9 pr-3 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
              />
            </div>

            <div className="flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPresentationFilter('all')}
                className={`px-3 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
                  presentationFilter === 'all'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Todos ({presentations.length})
              </button>
              <button
                type="button"
                onClick={() => setPresentationFilter('pending')}
                className={`px-3 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
                  presentationFilter === 'pending'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Aguardando ({presentations.filter((p) => !p.presented && !p.removed).length})
              </button>
              <button
                type="button"
                onClick={() => setPresentationFilter('presented')}
                className={`px-3 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
                  presentationFilter === 'presented'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Apresentou-se ({presentations.filter((p) => p.presented).length})
              </button>
              <button
                type="button"
                onClick={() => setPresentationFilter('removed')}
                className={`px-3 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
                  presentationFilter === 'removed'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Removidos ({presentations.filter((p) => p.removed).length})
              </button>
            </div>

            <HeroButton
              type="button"
              variant="outline"
              size="sm"
              disabled={isLoadingPresentations}
              onClick={loadPresentations}
              className="flex items-center gap-1.5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoadingPresentations ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </HeroButton>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead className="bg-[var(--bg-canvas)] border-b border-[var(--border-subtle)] text-[var(--text-tertiary)] uppercase font-semibold text-[10px]">
              <tr>
                <th className="p-4">Membro</th>
                <th className="p-4">Grupo / Comunidade</th>
                <th className="p-4">Entrada no Grupo</th>
                <th className="p-4">Tempo Restante (24h)</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Ações Manuais</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-[var(--text-primary)]">
              {isLoadingPresentations ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-[var(--text-secondary)]">
                    <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-[var(--accent)]" />
                    Carregando monitoramento de apresentações...
                  </td>
                </tr>
              ) : filteredPresentations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-[var(--text-secondary)]">
                    Nenhum membro encontrado com os filtros selecionados.
                  </td>
                </tr>
              ) : (
                filteredPresentations.map((item) => {
                  const rem = getRemainingTime(item.deadlineAt);

                  return (
                    <tr key={item.id} className="hover:bg-[var(--bg-canvas)] transition-colors">
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-sm text-[var(--accent)]">
                            +{item.phone}
                          </span>
                          <a
                            href={`https://wa.me/${item.phone}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1 rounded-lg text-[var(--text-tertiary)] hover:text-emerald-500 hover:bg-emerald-500/10 transition-colors"
                            title="Abrir WhatsApp"
                          >
                            <Globe className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      </td>

                      <td className="p-4 font-medium">
                        <span className="font-semibold text-sm text-[var(--text-primary)] truncate max-w-xs block">
                          {item.groupName}
                        </span>
                      </td>

                      <td className="p-4 text-[var(--text-tertiary)] font-mono whitespace-nowrap">
                        {new Date(item.joinedAt).toLocaleString('pt-BR')}
                      </td>

                      <td className="p-4">
                        {item.presented ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Apresentação Concluída
                          </span>
                        ) : item.removed ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/30">
                            <UserX className="h-3.5 w-3.5" />
                            Removido do Grupo
                          </span>
                        ) : rem.expired ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-red-500/20 text-red-500 border border-red-500/40 animate-pulse">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Prazo Esgotado (Auto-Kick Iminente)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                            <ClockAnimated size={14} />
                            {rem.text}
                          </span>
                        )}
                      </td>

                      <td className="p-4">
                        {item.presented ? (
                          <HeroBadge variant="success" size="sm">Aprovado</HeroBadge>
                        ) : item.removed ? (
                          <HeroBadge variant="danger" size="sm">Removido</HeroBadge>
                        ) : (
                          <HeroBadge variant="warning" size="sm">Pendente</HeroBadge>
                        )}
                      </td>

                      <td className="p-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {!item.presented && !item.removed && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleMarkPresented(item.id, item.phone)}
                                className="px-2.5 py-1 rounded-xl text-xs font-semibold bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 border border-emerald-500/20 transition-colors flex items-center gap-1 cursor-pointer"
                                title="Marcar como apresentado manualmente"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>Apresentou-se</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleKickPresentationMember(item.id, item.phone, item.groupName)}
                                className="px-2.5 py-1 rounded-xl text-xs font-semibold bg-red-500/10 text-red-600 hover:bg-red-500/20 border border-red-500/20 transition-colors flex items-center gap-1 cursor-pointer"
                                title="Expulsar agora sem aguardar o prazo de 24h"
                              >
                                <UserX className="h-3.5 w-3.5" />
                                <span>Expulsar Agora</span>
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDeletePresentation(item.id)}
                            className="p-1.5 rounded-xl text-[var(--text-tertiary)] hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
                            title="Remover registro da lista"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </HeroCard>
        </div>
      )}

      {/* SEÇÃO 6: LOGS DE MODERAÇÃO & AUDITORIA */}
      {currentSection === 'logs' && (
      <HeroCard className="overflow-hidden p-0 rounded-3xl border border-[var(--border-subtle)]">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 border-b border-[var(--border-subtle)] p-6 bg-[var(--bg-surface)]">
          <div>
            <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-cyan-500" />
              <span>Logs de Moderação &amp; Auditoria dos Grupos ({filteredEvents.length}{allEventsList.length !== filteredEvents.length ? ` / ${allEventsList.length}` : ''})</span>
            </h3>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Registro contínuo e em tempo real de todas as ações de segurança tomadas pelo bot nos grupos
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-tertiary)]" />
              <input
                type="text"
                value={eventSearch}
                onChange={(e) => setEventSearch(e.target.value)}
                placeholder="Filtrar eventos..."
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-8 pr-3.5 py-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <select
              value={eventActionFilter}
              onChange={(e) => setEventActionFilter(e.target.value as any)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none"
            >
              <option value="all">Todas as Ações</option>
              <option value="chat">💬 Chat Humanizado &amp; Acolhimento</option>
              <option value="presentation">⏱️ Apresentação Obrigatória 24h</option>
              <option value="remove">🚫 Expulsões &amp; Bloqueios</option>
              <option value="join">📥 Entradas / Ingressos</option>
              <option value="leave">🚪 Saídas do Grupo</option>
              <option value="msg_deleted">🗑️ Mensagens Apagadas</option>
              <option value="admin_commands">⚡ Comandos de Admin</option>
            </select>

            <HeroButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={async () => {
                await Promise.all([loadSecurityEvents(), refreshGroupAdmin()]);
              }}
              disabled={isLoadingEvents}
              className="flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoadingEvents ? 'animate-spin' : ''}`} />
              <span>{isLoadingEvents ? 'Atualizando...' : 'Atualizar'}</span>
            </HeroButton>

            <HeroButton
              type="button"
              variant="danger"
              size="sm"
              onClick={handleClearEvents}
              className="flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Limpar Logs</span>
            </HeroButton>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[760px]">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
                <th className="p-4 font-semibold">Data / Hora</th>
                <th className="p-4 font-semibold">Grupo</th>
                <th className="p-4 font-semibold">Ação / Tipo</th>
                <th className="p-4 font-semibold">Participante</th>
                <th className="p-4 font-semibold">Detalhes do Incidente</th>
                <th className="p-4 font-semibold">Ação do Bot</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-[var(--text-primary)]">
              {filteredEvents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-[var(--text-secondary)]">
                    <p className="mb-3 text-sm">Nenhum registro de evento encontrado com os filtros atuais.</p>
                    <HeroButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        loadSecurityEvents();
                        refreshGroupAdmin();
                      }}
                      className="inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Atualizar Logs Agora</span>
                    </HeroButton>
                  </td>
                </tr>
              ) : (
                filteredEvents.slice(0, 100).map((evt) => {
                  let badgeVariant: 'primary' | 'success' | 'warning' | 'danger' | 'neutral' = 'neutral';
                  let label: string = evt.action;

                  if (evt.action === 'join' || evt.action === 'request_approved') {
                    badgeVariant = 'success';
                    label = evt.action === 'request_approved' ? 'Pedido Aprovado' : 'Novo Membro';
                  } else if (evt.action === 'leave') {
                    badgeVariant = 'neutral';
                    label = 'Saída';
                  } else if (evt.action === 'remove' || evt.action === 'request_rejected') {
                    badgeVariant = 'danger';
                    label = evt.action === 'request_rejected' ? 'Pedido Recusado' : 'Expulso / Bloqueado';
                  } else if (evt.action === 'msg_deleted') {
                    badgeVariant = 'warning';
                    label = 'Mensagem Apagada';
                  } else if (evt.action === 'warn') {
                    badgeVariant = 'warning';
                    label = 'Advertência';
                  } else if (evt.action === 'link_revoked') {
                    badgeVariant = 'danger';
                    label = 'Link Revogado';
                  } else if (evt.action === 'group_closed') {
                    badgeVariant = 'neutral';
                    label = 'Grupo Fechado';
                  } else if (evt.action === 'group_opened') {
                    badgeVariant = 'success';
                    label = 'Grupo Aberto';
                  } else if (evt.action === 'presentation_welcome') {
                    badgeVariant = 'primary';
                    label = 'Apresentação Cobrada';
                  } else if (evt.action === 'presentation_done') {
                    badgeVariant = 'success';
                    label = 'Apresentou-se';
                  } else if (evt.action === 'presentation_kick') {
                    badgeVariant = 'danger';
                    label = 'Expulso (Prazo 24h)';
                  } else if (evt.action === 'humanized_chat_reply') {
                    if (evt.flag === 'sensitive_deflection') {
                      badgeVariant = 'warning';
                      label = '🛡️ Desvio Sensível (Admins)';
                    } else {
                      badgeVariant = 'primary';
                      label = '💬 Chat Humanizado';
                    }
                  }

                  return (
                    <tr
                      key={evt.id}
                      onClick={() => setSelectedLogEvent(evt)}
                      className="hover:bg-[var(--accent)]/10 transition-colors cursor-pointer group"
                      title="Clique para inspecionar os detalhes e auditoria completa deste evento"
                    >
                      <td className="p-4 text-[var(--text-tertiary)] font-mono whitespace-nowrap">
                        {evt.timestamp ? new Date(evt.timestamp).toLocaleString('pt-BR') : '-'}
                      </td>

                      <td className="p-4 font-medium">
                        <span className="font-semibold text-sm text-[var(--text-primary)]">{evt.groupName || 'Grupo Geral'}</span>
                      </td>

                      <td className="p-4">
                        <HeroBadge variant={badgeVariant} size="sm">
                          {label}
                        </HeroBadge>
                      </td>

                      <td className="p-4 font-mono text-[var(--accent)] font-semibold whitespace-nowrap">
                        {evt.participantPhone ? `+${evt.participantPhone}` : (evt.participantId || 'Sistema / Bot')}
                      </td>

                      <td className="p-4 text-[var(--text-secondary)] max-w-md">
                        {evt.details || '-'}
                      </td>

                      <td className="p-4 font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {evt.automatedActionTaken || 'Processado'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </HeroCard>
      )}

      {/* Modal de Auditoria Minuciosa de Grupos por IA */}
      <DeepGroupAuditModal
        isOpen={showDeepAuditModal}
        onClose={() => setShowDeepAuditModal(false)}
        onApplyRecommendedPolicy={() => handleApplyPreset('recommended')}
      />

      {/* Modal de Criação / Incremento de Texto de Apresentação com IA */}
      {showAiModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="relative w-full max-w-lg rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)]">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-[var(--text-primary)]">
                    Criar / Incrementar com Inteligência Artificial
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    A IA gerará um texto persuasivo e acolhedor com todas as exigências do grupo
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAiModal(false)}
                className="p-1.5 rounded-xl text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-[var(--text-primary)] font-semibold mb-1.5">
                  Tom e Estilo da Comunidade
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAiTone('acolhedor')}
                    className={`p-2.5 rounded-xl border text-left font-medium cursor-pointer transition-all ${
                      aiTone === 'acolhedor'
                        ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-medium)]'
                    }`}
                  >
                    <span className="block font-bold">✨ Acolhedor & Amigável</span>
                    <span className="text-[10px] text-[var(--text-tertiary)]">Receptivo, leve e integrador</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAiTone('espiritual')}
                    className={`p-2.5 rounded-xl border text-left font-medium cursor-pointer transition-all ${
                      aiTone === 'espiritual'
                        ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-medium)]'
                    }`}
                  >
                    <span className="block font-bold">🔮 Espiritual & Oráculos</span>
                    <span className="text-[10px] text-[var(--text-tertiary)]">Estudos, respeito e vertentes</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAiTone('comercial')}
                    className={`p-2.5 rounded-xl border text-left font-medium cursor-pointer transition-all ${
                      aiTone === 'comercial'
                        ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-medium)]'
                    }`}
                  >
                    <span className="block font-bold">💼 Negócios & Vendas</span>
                    <span className="text-[10px] text-[var(--text-tertiary)]">Networking e foco comercial</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAiTone('rigoroso')}
                    className={`p-2.5 rounded-xl border text-left font-medium cursor-pointer transition-all ${
                      aiTone === 'rigoroso'
                        ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-medium)]'
                    }`}
                  >
                    <span className="block font-bold">🛡️ Firme & Disciplinado</span>
                    <span className="text-[10px] text-[var(--text-tertiary)]">Foco em ordem, regras e moderação</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[var(--text-primary)] font-semibold mb-1.5">
                  Instruções Especiais ou Regras Específicas (Opcional)
                </label>
                <textarea
                  rows={3}
                  value={aiCustomInstruction}
                  onChange={(e) => setAiCustomInstruction(e.target.value)}
                  placeholder="Ex: 'Proibido falar de política, foco em estudos teológicos, não aceitamos fotos de nudez...'"
                  className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-1.5 text-[11px] text-[var(--text-secondary)]">
                <span className="font-bold text-[var(--text-primary)] block">A IA incluirá obrigatoriamente:</span>
                <ul className="list-disc list-inside space-y-0.5 text-[var(--text-tertiary)]">
                  <li>Solicitação de Nome, Foto, Idade, Cidade/Estado e Vertente</li>
                  <li>Confirmação expressa de leitura das regras do grupo</li>
                  <li>Aviso claro de prazo de {presDeadlineHours}h com auto-kick se não se apresentar</li>
                  <li>As tags de formatação dinâmica: @{'{membro}'}, {'{grupo}'} e {'{prazo}'}</li>
                </ul>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-[var(--border-subtle)]">
              <HeroButton
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowAiModal(false)}
              >
                Cancelar
              </HeroButton>

              <HeroButton
                type="button"
                variant="primary"
                size="sm"
                disabled={isGeneratingAi}
                onClick={handleGenerateAiPresentationCopy}
                className="flex items-center gap-2"
              >
                <Sparkles className={`h-4 w-4 ${isGeneratingAi ? 'animate-spin' : ''}`} />
                <span>{isGeneratingAi ? 'Criando Texto com IA...' : 'Gerar e Aplicar no Editor'}</span>
              </HeroButton>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Configuração Individual por Grupo (Regras e Exceções Granulares) */}
      {selectedGroupForConfig && (
        <GroupSettingsModal
          group={selectedGroupForConfig}
          initialConfig={groupSecurityConfig?.perGroupConfig?.[selectedGroupForConfig.id] || {}}
          onClose={() => setSelectedGroupForConfig(null)}
          onSave={(cfg) => handleSaveGroupSpecificConfig(selectedGroupForConfig.id, cfg)}
        />
      )}

      {/* Modal de Inspeção Completa e Auditoria de Log */}
      {selectedLogEvent && (
        <LogInspectionModal
          event={selectedLogEvent}
          onClose={() => setSelectedLogEvent(null)}
          onAddToBlacklist={(phone) => {
            setNewPattern(phone);
            setShowAddBlacklist(true);
            setCurrentSection('blacklist');
            setSelectedLogEvent(null);
          }}
          onCopyJson={(jsonText) => {
            navigator.clipboard.writeText(jsonText);
            addToast({ type: 'success', title: 'Copiado', message: 'Payload do evento copiado para a área de transferência.' });
          }}
        />
      )}
    </div>
  );
};

/* =========================================================================
   COMPONENTES MODAIS AUXILIARES: REGRAS POR GRUPO & INSPEÇÃO DE LOG
   ========================================================================= */

interface GroupSettingsModalProps {
  group: WhatsAppGroupTarget;
  initialConfig: GroupSpecificSecurityConfig;
  onClose: () => void;
  onSave: (config: GroupSpecificSecurityConfig) => void;
}

const GroupSettingsModal: React.FC<GroupSettingsModalProps> = ({
  group,
  initialConfig,
  onClose,
  onSave,
}) => {
  const [requirePres, setRequirePres] = useState(initialConfig.requirePresentation ?? true);
  const [autoKickNoPres, setAutoKickNoPres] = useState(initialConfig.autoKickNoPresentation ?? true);
  const [nightEnabled, setNightEnabled] = useState(initialConfig.nightModeEnabled ?? true);
  const [antiLink, setAntiLink] = useState(initialConfig.antiLinkEnabled ?? true);
  const [antiSpam, setAntiSpam] = useState(initialConfig.antiSpamEnabled ?? true);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      requirePresentation: requirePres,
      autoKickNoPresentation: autoKickNoPres,
      nightModeEnabled: nightEnabled,
      antiLinkEnabled: antiLink,
      antiSpamEnabled: antiSpam,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto animate-fadeIn">
      <div className="w-full max-w-lg rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
              <Settings2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[var(--text-primary)]">Regras Individuais do Grupo</h3>
              <p className="text-xs text-[var(--text-secondary)] font-medium truncate max-w-xs">{group.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-xl text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--border-subtle)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 text-xs">
          {/* Exigir Apresentação */}
          <div className="flex items-center justify-between p-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
            <div className="space-y-0.5 pr-3">
              <strong className="block text-[var(--text-primary)] font-semibold text-xs">Exigir Apresentação Obrigatória</strong>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Se desativado, novatos entram neste grupo sem ser cobrada a apresentação de 24h.
              </p>
            </div>
            <HeroSwitch checked={requirePres} onChange={setRequirePres} />
          </div>

          {/* Auto-Kick por Falta de Apresentação */}
          <div className="flex items-center justify-between p-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
            <div className="space-y-0.5 pr-3">
              <strong className="block text-[var(--text-primary)] font-semibold text-xs">Expulsar se Não se Apresentar</strong>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Se desativado, o bot não expulsará membros que deixarem de se apresentar neste grupo (ex: grupo aberto/comunidade 1).
              </p>
            </div>
            <HeroSwitch checked={autoKickNoPres} onChange={setAutoKickNoPres} />
          </div>

          {/* Modo Noturno */}
          <div className="flex items-center justify-between p-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
            <div className="space-y-0.5 pr-3">
              <strong className="block text-[var(--text-primary)] font-semibold text-xs">Modo Noturno (Fechar 22h / Abrir 07h)</strong>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Se ativado, este grupo obedecerá ao agendamento de silêncio noturno automático.
              </p>
            </div>
            <HeroSwitch checked={nightEnabled} onChange={setNightEnabled} />
          </div>

          {/* Anti-Link */}
          <div className="flex items-center justify-between p-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
            <div className="space-y-0.5 pr-3">
              <strong className="block text-[var(--text-primary)] font-semibold text-xs">Anti-Link &amp; Proteção de Convites</strong>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Bloqueia e apaga links não autorizados postados por membros comuns neste grupo.
              </p>
            </div>
            <HeroSwitch checked={antiLink} onChange={setAntiLink} />
          </div>

          {/* Anti-Spam */}
          <div className="flex items-center justify-between p-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
            <div className="space-y-0.5 pr-3">
              <strong className="block text-[var(--text-primary)] font-semibold text-xs">Anti-Spam &amp; Flood</strong>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Aplica limite de mensagens repetitivas em sequência neste grupo.
              </p>
            </div>
            <HeroSwitch checked={antiSpam} onChange={setAntiSpam} />
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--border-subtle)]">
            <HeroButton type="button" variant="ghost" size="sm" onClick={onClose}>
              Cancelar
            </HeroButton>
            <HeroButton type="submit" variant="primary" size="sm" className="px-5">
              Salvar Regras deste Grupo
            </HeroButton>
          </div>
        </form>
      </div>
    </div>
  );
};

interface LogInspectionModalProps {
  event: GroupSecurityEvent;
  onClose: () => void;
  onAddToBlacklist: (phone: string) => void;
  onCopyJson: (text: string) => void;
}

const LogInspectionModal: React.FC<LogInspectionModalProps> = ({
  event,
  onClose,
  onAddToBlacklist,
  onCopyJson,
}) => {
  const jsonPayload = JSON.stringify(event, null, 2);
  const hasPhone = Boolean(event.participantPhone && event.participantPhone.length >= 8);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto animate-fadeIn">
      <div className="w-full max-w-2xl rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-cyan-500/10 text-cyan-500 border border-cyan-500/20">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[var(--text-primary)]">Inspeção Detalhada de Evento de Auditoria</h3>
              <p className="text-xs text-[var(--text-secondary)] font-mono">ID: {event.id}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-xl text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--border-subtle)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
              <span className="text-[10px] text-[var(--text-tertiary)] uppercase font-bold tracking-wider block">Data &amp; Hora</span>
              <span className="text-sm font-semibold text-[var(--text-primary)] font-mono">
                {event.timestamp ? new Date(event.timestamp).toLocaleString('pt-BR') : '-'}
              </span>
            </div>

            <div className="p-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
              <span className="text-[10px] text-[var(--text-tertiary)] uppercase font-bold tracking-wider block">Grupo / Comunidade</span>
              <span className="text-sm font-semibold text-[var(--text-primary)] truncate block">
                {event.groupName || 'Grupo Geral'}
              </span>
              <span className="text-[10px] text-[var(--text-tertiary)] font-mono truncate block">{event.groupId}</span>
            </div>

            <div className="p-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
              <span className="text-[10px] text-[var(--text-tertiary)] uppercase font-bold tracking-wider block">Ação Executada</span>
              <span className="text-sm font-bold text-[var(--accent)] font-mono uppercase block">{event.action}</span>
              <span className="text-[11px] text-[var(--text-secondary)]">Flag: {event.flag}</span>
            </div>

            <div className="p-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
              <span className="text-[10px] text-[var(--text-tertiary)] uppercase font-bold tracking-wider block">Participante Envolvido</span>
              <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400 font-mono block">
                {event.participantPhone ? `+${event.participantPhone}` : (event.participantId || 'Sistema / Bot')}
              </span>
              {event.participantId && (
                <span className="text-[10px] text-[var(--text-tertiary)] font-mono truncate block">{event.participantId}</span>
              )}
            </div>
          </div>

          <div className="p-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] space-y-2">
            <span className="text-[10px] text-[var(--text-tertiary)] uppercase font-bold tracking-wider block">
              Descrição &amp; Motivo do Incidente
            </span>
            <p className="text-xs text-[var(--text-primary)] font-medium leading-relaxed">
              {event.details || 'Sem detalhes adicionais registrados.'}
            </p>
          </div>

          <div className="p-4 rounded-2xl border border-emerald-500/20 bg-emerald-500/5 space-y-1">
            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 uppercase font-bold tracking-wider block">
              Ação Automatizada do Bot
            </span>
            <p className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
              {event.automatedActionTaken || 'Processado normalmente.'}
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-[var(--text-tertiary)] uppercase font-bold tracking-wider">
                Payload Completo do Evento (JSON Técnico)
              </span>
              <button
                type="button"
                onClick={() => onCopyJson(jsonPayload)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
              >
                <Copy className="h-3 w-3" />
                <span>Copiar JSON</span>
              </button>
            </div>
            <pre className="p-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-[11px] text-[var(--text-secondary)] max-h-40 overflow-y-auto leading-normal">
              {jsonPayload}
            </pre>
          </div>
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)]">
          <div>
            {hasPhone && (
              <HeroButton
                type="button"
                variant="danger"
                size="sm"
                onClick={() => onAddToBlacklist(event.participantPhone!)}
                className="gap-1.5"
              >
                <UserX className="h-3.5 w-3.5" />
                <span>Bloquear na Lista Negra</span>
              </HeroButton>
            )}
          </div>

          <HeroButton type="button" variant="secondary" size="sm" onClick={onClose}>
            Fechar
          </HeroButton>
        </div>
      </div>
    </div>
  );
};
