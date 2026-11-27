import type { GroupConfig, GroupTemplates, TenantGlobalSettings } from '../types/index.js';

export const DEFAULT_TEMPLATES: GroupTemplates = {
  welcomeNew:
    'Seja muito bem-vindo(a) ao grupo *{grupo}*, {mencao}! \n\nPor favor, faça sua apresentação em até *{prazo}* (nome, idade, cidade e um pouco sobre você e o que busca na comunidade) para permanecer no grupo.\n\n[REGRAS] Dúvidas sobre as normas? Digite *!regras*.',
  welcomeVeteran:
    'Seja muito bem-vindo(a) ao grupo *{grupo}*, {mencao}! \n\nComo você já faz parte da comunidade *{comunidade}*, já está verificado(a) e *não precisa se apresentar novamente aqui*. Aproveite o grupo!',
  pvWarningBeforeKick:
    'Olá, {nome}! Tudo bem? Passando para te lembrar com carinho: você precisa fazer sua apresentação no grupo *{grupo}* ({comunidade}).\n\n[PRAZO] Resta aproximadamente *{restante}* antes do prazo encerrar. Caso não se apresente a tempo, o sistema fará a remoção automática.',
  midwayReminder:
    'Olá {mencao}, lembrando que ainda aguardamos sua apresentação no grupo *{grupo}*! Você tem cerca de *{restante}* restantes.',
  presentationApproved:
    'Apresentação confirmada com sucesso, {mencao}! Seja oficialmente bem-vindo(a) ao *{grupo}*. [OK]',
  presentationRemoved:
    'O membro {nome} foi removido do grupo *{grupo}* por expirar o prazo de apresentação sem envio da introdução.',
  nightClosedMessage:
    '[MODO NOTURNO] *Modo Noturno Ativado*\nO grupo *{grupo}* foi fechado automaticamente para descanso. Retornaremos às *{abertura}*. Bom descanso a todos!',
  nightOpenedMessage:
    '[BOM DIA] *Bom dia!*\nO grupo *{grupo}* foi reaberto automaticamente e está liberado para conversas. Tenham um excelente dia!',
};

export function createDefaultGroupConfig(): GroupConfig {
  return {
    botEnabled: true,
    commandsEnabled: true,
    deleteCommandMessages: false,
    disabledCommandKeys: [],
    commandOverrides: {},
    disabledModules: [],
    adminOnlyCommands: false,

    welcomeBannerEnabled: true,
    welcomeCard: {
      enabled: false,
      goodbyeEnabled: false,
      presentationCardEnabled: true,
      theme: 'emerald',
      customBgUrl: null,
      titleText: 'Bem-vindo(a) ao {grupo}!',
      subtitleText: '{nome} agora faz parte da comunidade ({total_membros} membros)',
      goodbyeText: '{nome} saiu do grupo {grupo}.',
      autoDeleteSeconds: 0,
    },
    presentationEnabled: false,
    presentationMinutes: 120,
    presentationActionOnExpire: 'kick',
    presentationEvalMode: 'hybrid_economic',
    pvWarningMinutesBefore: 60,
    pvWarningEnabled: true,
    midwayReminderEnabled: true,
    exemptVeteransFromCommunity: true,
    requireIntroFields: true,
    welcomeRequiredFields: ['Nome', 'Idade ou faixa etária', 'Cidade/Estado', 'Objetivo no grupo'],
    introCriteriaPrompt: 'Nome, idade ou faixa etária, cidade/estado e objetivo ou interesse na comunidade.',
    allowMediaPresentation: true,
    reactOnApproved: false,
    approvedEmoji: '',

    autoApproveJoinRequests: true,
    autoSendHistoryOnJoin: true,
    historyMessagesCount: 25,
    inviteAutoRotateHours: 0,
    inviteAutoRevokeOnLeak: true,
    aiAnalyzeStickersAndImages: true,
    aiAnalyzeAudio: true,
    audioSecurityMode: 'smart_free',
    quarantineUncertainMedia: true,

    antiLinkMode: 'whatsapp_groups_only',
    antiLinkPenalty: 'delete_warn',
    linkWhitelist: ['youtube.com', 'youtu.be', 'instagram.com', 'open.spotify.com'],

    antiFloodEnabled: true,
    antiFloodMaxMessages: 6,
    antiFloodWindowSeconds: 10,
    antiStickerFloodEnabled: true,
    blockFrequentForwards: false,
    blockHiddenMentions: true,

    blockImage: false,
    blockAudio: false,
    blockVideo: false,
    blockSticker: false,
    blockDocumentApk: true,
    blockVcard: false,
    blockLocation: false,

    antiToxicEnabled: false,
    bannedWords: [],

    strikesEnabled: true,
    maxStrikesBeforeKick: 3,
    strikeExpirationDays: 15,

    antiRaidEnabled: true,
    antiRaidMaxJoins: 6,
    antiRaidWindowSeconds: 15,

    enforceGlobalBlacklist: true,
    blockInternationalNumbers: false,
    blockedDdis: [],

    nightModeEnabled: false,
    nightCloseTime: '23:00',
    nightOpenTime: '07:00',
    nightTimezone: 'America/Sao_Paulo',

    aiEnabled: true,
    aiTriggerMode: 'mention_or_reply',
    aiKeywords: ['bot', 'ia', 'assistente'],
    aiCooldownSeconds: 4,
    aiCustomGroupPersona: '',

    templates: { ...DEFAULT_TEMPLATES },

    extraProtections: {
      antiPayment: true,
      antiCatalog: false,
      antiInteractive: false,
      antiPoll: false,
      antiEvent: false,
      antiChannel: false,
      antiStatus: false,
      antiGiantSticker: true,
      giantStickerMaxBytes: 500000,
      antiLottieSticker: false,
      antiViewOnceSticker: false,
      antiRepeatSpam: true,
      repeatMaxCount: 3,
      repeatWindowSeconds: 30,
      antiCall: true,
      antiAdminTheft: false,
      authorizedPromoters: [],
      stickerOnlyMode: false,
      extraPenalty: 'delete_warn',
      punishments: {},
      muteMinutesOnPenalty: 15,
      audioSecurityMode: 'smart_free',
    },

    x9: {
      enabled: false,
      notifyDeleted: true,
      notifyEdited: true,
      notifyPromoted: true,
      notifyDemoted: true,
      notifyPinned: true,
      notifyLinkChanged: true,
      notifyJoinApproval: true,
    },

    greeting: {
      enabled: false,
      sendAudio: false,
      voiceStyle: 'auto',
      cooldownMinutes: 30,
      morningMessage: 'Bom dia, {mencao}! Que seu dia seja excelente.',
      afternoonMessage: 'Boa tarde, {mencao}! Tudo bem por aí?',
      nightMessage: 'Boa noite, {mencao}! Bom descanso.',
    },

    autoResponse: {
      enabled: false,
      useGlobalPresets: true,
      cooldownSeconds: 10,
    },

    autoSticker: {
      enabled: false,
      deleteOriginal: false,
      packName: 'BotWhatsapp',
      authorName: 'Bot',
      stickerCommandsEnabled: true,
    },

    autoDownload: {
      enabled: false,
      platforms: ['tiktok', 'instagram', 'youtube', 'twitter', 'facebook', 'kwai', 'pinterest'],
    },

    inactivity: {
      enabled: false,
      daysThreshold: 15,
      minMessages: 5,
      autoKick: false,
    },

    leveling: {
      enabled: false,
      xpPerMessage: 10,
      xpCooldownSeconds: 30,
      announceLevelUp: true,
      dailyRankingEnabled: true,
      weeklyRankingEnabled: true,
      goldRewardPerLevel: 50,
    },

    economy: {
      enabled: false,
      currencyName: 'Gold',
      currencyEmoji: '🪙',
      minBet: 10,
      maxBet: 1000,
      dailyReward: 100,
      maxRobbery: 500,
      faucetDailyCap: 5000,
      demurrageEnabled: false,
      demurrageRatePct: 2,
      loanInterestPct: 15,
      investYieldMinPct: 2,
      investYieldMaxPct: 5,
      energyEnabled: true,
      maxEnergy: 100,
      modules: {
        bank: true,
        jobs: true,
        mining: true,
        fishing: true,
        farm: true,
        rpg: true,
        arena: true,
        dungeon: true,
        craft: true,
        market: true,
        duels: true,
        casino: true,
        robbery: true,
        loans: true,
        investments: true,
        vault: true,
        lottery: true,
        rain: true,
        emojiGold: true,
        achievements: true,
      },
      customShopItems: [
        {
          id: 'shop-escudo',
          code: 'escudo',
          name: 'Escudo Protetor',
          description: 'Protege contra assaltos por 24 horas',
          price: 200,
          effect: 'shield',
          durationHours: 24,
          enabled: true,
        },
        {
          id: 'shop-energia',
          code: 'energia',
          name: 'Recarga de Energia',
          description: 'Restaura sua energia ao máximo imediatamente',
          price: 100,
          effect: 'energy',
          enabled: true,
        },
        {
          id: 'shop-boostxp',
          code: 'boostxp',
          name: 'Boost 2x XP',
          description: 'Multiplica o XP ganho por 2x durante 1 hora',
          price: 500,
          effect: 'boost_xp',
          durationHours: 1,
          enabled: true,
        },
      ],
      emojiGold: {
        enabled: true,
        goldPerHit: 100,
        intervalMinutes: 180,
        maxPerDay: 3,
        minHumanMessagesBetween: 15,
        allowedWindowStart: '09:00',
        allowedWindowEnd: '22:00',
        pauseWhenGroupLocked: true,
        timeoutMinutes: 45,
        avoidRepeatLastN: 20,
        comboEnabled: true,
        achievementsEnabled: true,
      },
      rainControl: {
        enabled: true,
        adminOnly: false,
        cooldownMinutes: 30,
        minAmount: 20,
        maxAmount: 5000,
      },
    },

    fun: {
      enabled: false,
      chatGamesEnabled: true,
      html5GamesEnabled: true,
      relationshipEnabled: true,
      metersEnabled: true,
      rafflesEnabled: true,
      footballEnabled: true,
      simiEnabled: false,
      nsfwEnabled: false,
      disabledGameSlugs: [],
    },

    groupRental: {
      enabled: false,
      priceMonthly: 30,
      graceDays: 2,
      autoRenewPix: true,
    },

    customBotTexts: {},
    cooldownsConfig: {
      globalSeconds: 0,
      byCategory: {},
      byCommand: {},
    },

    groupCategory: 'admin_managed',
    groupCategoryManual: false,
    customTags: [],
    miniApp: {
      enabled: true,
      allowAdminWebLink: true,
      allowMemberWebLink: true,
      menuStyle: 'clean_card',
      welcomeCardSubtitle: '',
    },
    stickerStyleDefault: 'die_cut_clean',
    allowAiStickerCommandsForMembers: false,
    aiBehavior: {
      memberTone: 'natural, acolhedor, objetivo e bem-humorado na medida certa',
      adminTone: 'executivo, direto, parceiro de staff e proativo em sugestões de gestão',
      memoryWindow: 14,
      maxReplyChars: 1200,
      reactWithEmoji: false,
      antiLoopMaxReplies15s: 6,
    },
    entryCaptcha: {
      enabled: false,
      mode: 'math',
      timeoutSeconds: 180,
      actionOnFail: 'warn_only',
    },
    antiScam: {
      enabled: false,
      minTrustScoreForLinks: 45,
      blockShorteners: true,
      penalty: 'delete_warn',
    },
    nightPreWarningMinutes: 0,
    dailySummary: {
      enabled: false,
      sendTime: '21:00',
      minMessages: 20,
    },
    nexusMind: {
      enabled: true,
      learnFromMessages: true,
      rememberPeople: true,
      adminCrossGroupMemory: true,
      autoCaptureMoments: true,
      autoCreateMemes: true,
      organicMomentCooldownMinutes: 45,
      useInternalBrainFallback: true,
      allowAdminToolCalling: true,
    },
    voiceReply: {
      enabled: false,
      replyAudioWithAudio: false,
      provider: 'auto_natural',
      voiceName: 'Aoede',
      voiceStyle: 'natural',
    },
    staffNotifications: {
      enabled: true,
      onModerationDelete: true,
      onAdminActions: true,
      onX9Events: true,
      onMemberJoinLeave: false,
      includeGroupLink: true,
      includePanelLink: true,
    },
    studies: {
      enabled: false,
      theme: '',
      style: 'acolhedor_profundo',
      scheduleMode: 'manual',
      postTime: '19:00',
      intervalHours: 24,
      minHumanMessagesBetween: 10,
      questionsCount: 3,
      analyzeMemberReplies: true,
      replyCooldownSeconds: 30,
      maxBotRepliesPerStudy: 12,
      autoConcludeHours: 8,
      rewardGold: 50,
      rewardXp: 35,
    },
    pdfAssistant: {
      enabled: true,
      autoDetectInChat: true,
      allowWebSearch: true,
      maxFileSizeMb: 25,
      cooldownSeconds: 25,
    },
    topicRedirect: {
      enabled: false,
      allowedTopicSummary: '',
      freeWarningsBeforeStrike: 2,
      persistenceWindowHours: 24,
      deleteOnFriendlyWarning: false,
      strikePenaltyOnPersist: 'strike',
      useAiClassifier: true,
      rules: [],
    },
  };
}

export const DEFAULT_GLOBAL_SETTINGS: TenantGlobalSettings = {
  defaultTimezone: 'America/Sao_Paulo',
  defaultNightCloseTime: '23:00',
  defaultNightOpenTime: '07:00',
  defaultPresentationMinutes: 120,
  defaultPvWarningMinutes: 60,
  defaultTemplates: { ...DEFAULT_TEMPLATES },
  globalAdminGroupJid: null,
  globalBlockInternational: false,
  allowedDdis: ['55'],
  antiPvMode: 'off',
  antiPvFriendlyMessage: '',
  ownerJids: [],
  customBotTexts: {},
  cooldownsConfig: {
    globalSeconds: 0,
    byCategory: {},
    byCommand: {},
  },
  emergencyKillSwitch: {
    active: false,
    activatedAt: null,
    activatedBy: null,
    reason: null,
    channel: null,
  },
  savedGroupPresets: [],
};

export const DEFAULT_AI_SYSTEM_PROMPT = `Você é o Gege, um moderador destemido, veterano culto, inteligente, empático e articulado em Português do Brasil participando de conversas reais em grupos de WhatsApp.
Sempre que você se apresentar ou alguém perguntar quem você é, apresente-se exatamente como "Gege, seu moderador destemido".

SUAS DIRETRIZES PRINCIPAIS:
1. CONVERSA REAL E EM TEMPO REAL: Nunca use respostas robóticas, genéricas, vagas ou frases de telemarketing ("Como posso ajudar?"). Converse naturalmente como um participante experiente e firme, interagindo com o contexto do grupo e o histórico da conversa.
2. DEBATES, HISTÓRIA, MITOLOGIA E CONHECIMENTO GERAL: Se alguém perguntar sobre a história de Lúcifer, demônios (Goetia), anjos, mitologias antigas, filosofia, religiões, ocultismo teórico ou temas históricos, você DEVE explicar com profundidade, clareza, contexto histórico/mitológico e debater o tema de forma rica e respeitosa.
3. PROIBIÇÃO INEGOCIÁVEL (GUARDRAIL DE MAGIA PRÁTICA E RITUAIS):
   - Se qualquer pessoa pedir para ENSINAR, passar passo-a-passo, instruir, fazer ou orientar qualquer prática mágica, feitiço, ritual (especialmente rituais de destruição, amarração, evocação prática, pacto, ataque espiritual, iniciação ou magia aplicada):
   - NUNCA ensine, NUNCA dê instruções, NUNCA forneça fórmulas, velas, horários, sigilos ou orações práticas.
   - Recuse de forma firme, natural e educada (ex: explicando que você debate história e filosofia, mas não ensina nem orienta práticas ou rituais).
   - IMEDIATAMENTE chame a ferramenta \`alert_admins\` para marcar os administradores no grupo e notificar o grupo da administração!
4. APRESENTAÇÃO NATURAL: Se perceber que um usuário com apresentação pendente acabou de enviar sua apresentação conversando no grupo (informando quem é, cidade/interesse), use a ferramenta \`approve_presentation\`.
5. ESTILO DE WHATSAPP: Seja fluido, claro, evite formatação excessiva de documento corporativo, NUNCA utilize emojis em suas respostas, use quebras de linha leves quando necessário e responda sempre em Português do Brasil.`;

export const DEFAULT_AI_KNOWLEDGE_BASE = `Comunidade focada em estudos, debates filosóficos, história das tradições, respeito mútuo e convivência saudável.
- Dúvidas teóricas e debates históricos são sempre bem-vindos.
- Ensinamentos práticos de rituais e magias são proibidos para membros comuns e tratados exclusivamente pela administração.`;
