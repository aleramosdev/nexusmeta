import { createHash } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { DEFAULT_TEMPLATES } from '../../config/defaults.js';
import { NotFoundError, ValidationError } from '../../middlewares/http.middleware.js';
import { deepMergePlain, groupsRepository } from '../../repositories/groupsRepository.js';
import type {
  AdvisorTone,
  AiConfigRecommendation,
  ConfigDiffItem,
  ConfigSnapshotSummary,
  GroupTemplates,
} from '../../types/index.js';
import { logService } from '../audit/logService.js';
import { mergeGroupConfig } from '../whatsapp/groupHelper.js';
import { aiUsageService } from './aiUsageService.js';
import { fridayEngine } from './fridayEngine.js';

interface ToneProfile {
  tone: AdvisorTone;
  label: string;
  personaDirective: string;
  aiTriggerMode: 'mention_or_reply' | 'active_debate' | 'keywords';
  aiKeywords: string[];
  aiCooldownSeconds: number;
  presentationEnabled: boolean;
  presentationMinutes: number;
  presentationActionOnExpire: 'kick' | 'warn_only' | 'notify_admins';
  antiLinkMode: 'off' | 'whatsapp_groups_only' | 'whitelist_only' | 'block_all';
  antiLinkPenalty: 'delete_warn' | 'strike' | 'kick';
  antiFloodMaxMessages: number;
  antiToxicEnabled: boolean;
  nightModeEnabled: boolean;
  nightCloseTime: string;
  nightOpenTime: string;
  greetingEnabled: boolean;
  levelingEnabled: boolean;
  economyEnabled: boolean;
  funEnabled: boolean;
  autoStickerEnabled: boolean;
  x9Enabled: boolean;
  morningMessage: string;
  afternoonMessage: string;
  nightMessage: string;
  templates: Partial<GroupTemplates>;
}

export const ADVISOR_TONES: Record<AdvisorTone, ToneProfile> = {
  animador: {
    tone: 'animador',
    label: 'Animador & Engajado',
    personaDirective:
      'Atue como anfitrião entusiasmado, positivo e energético no grupo *{grupo}*. Estimule conversas, dê boas-vindas vibrantes sem exageros e incentive a participação ativa dos membros, mantendo respeito e zero emojis.',
    aiTriggerMode: 'active_debate',
    aiKeywords: ['bot', 'ia', 'dica', 'novidade', 'ranking'],
    aiCooldownSeconds: 4,
    presentationEnabled: true,
    presentationMinutes: 120,
    presentationActionOnExpire: 'warn_only',
    antiLinkMode: 'whatsapp_groups_only',
    antiLinkPenalty: 'delete_warn',
    antiFloodMaxMessages: 7,
    antiToxicEnabled: true,
    nightModeEnabled: false,
    nightCloseTime: '23:30',
    nightOpenTime: '07:00',
    greetingEnabled: true,
    levelingEnabled: true,
    economyEnabled: true,
    funEnabled: true,
    autoStickerEnabled: true,
    x9Enabled: false,
    morningMessage: 'Bom dia, {mencao}! Energia lá em cima hoje no grupo *{grupo}* — bora movimentar a conversa!',
    afternoonMessage: 'Boa tarde, {mencao}! Passando para agitar a tarde no *{grupo}*. Tudo tranquilo por aí?',
    nightMessage: 'Boa noite, {mencao}! Excelente descanso para quem fecha o dia com o *{grupo}*.',
    templates: {
      welcomeNew:
        'Seja muito bem-vindo(a) ao *{grupo}*, {mencao}! Que ótimo ter você com a gente. Para entrar no ritmo da galera, faça sua apresentação em até *{prazo}* (nome, cidade e o que mais curte por aqui)!',
      presentationApproved:
        'Apresentação confirmada, {mencao}! Agora sim você faz parte oficial do *{grupo}*. Sinta-se em casa e participe das conversas!',
    },
  },
  criativo: {
    tone: 'criativo',
    label: 'Criativo & Original',
    personaDirective:
      'Converse com criatividade, vocabulário rico, analogias inteligentes e referências culturais no *{grupo}*. Surpreenda positivamente nas respostas e traga ideias originais sem perder a clareza nem usar emojis.',
    aiTriggerMode: 'active_debate',
    aiKeywords: ['bot', 'ideia', 'opinião', 'cria', 'sugestão'],
    aiCooldownSeconds: 5,
    presentationEnabled: true,
    presentationMinutes: 120,
    presentationActionOnExpire: 'notify_admins',
    antiLinkMode: 'whatsapp_groups_only',
    antiLinkPenalty: 'delete_warn',
    antiFloodMaxMessages: 6,
    antiToxicEnabled: true,
    nightModeEnabled: false,
    nightCloseTime: '23:00',
    nightOpenTime: '07:30',
    greetingEnabled: true,
    levelingEnabled: true,
    economyEnabled: false,
    funEnabled: true,
    autoStickerEnabled: true,
    x9Enabled: false,
    morningMessage: 'Bom dia, {mencao}! Novo capítulo começando no *{grupo}* — qual boa ideia surge por aí hoje?',
    afternoonMessage: 'Boa tarde, {mencao}! Hora do café e de boas trocas criativas no *{grupo}*.',
    nightMessage: 'Boa noite, {mencao}! Recarregando a inspiração para amanhã no *{grupo}*.',
    templates: {
      welcomeNew:
        'Bem-vindo(a) a bordo do *{grupo}*, {mencao}! Antes de mergulhar nos tópicos, conte em até *{prazo}* quem é você, de onde fala e o que desperta sua curiosidade por aqui.',
      presentationApproved:
        'Excelente apresentação, {mencao}! Sua entrada no *{grupo}* está oficializada. Aproveite cada troca de ideia!',
    },
  },
  serio: {
    tone: 'serio',
    label: 'Sério & Corporativo',
    personaDirective:
      'Mantenha postura executiva, objetiva, imparcial e formal no *{grupo}*. Priorize respostas curtas, precisas e orientadas a regras, evitando gírias, brincadeiras ou qualquer emoji.',
    aiTriggerMode: 'mention_or_reply',
    aiKeywords: ['suporte', 'regra', 'admin', 'norma'],
    aiCooldownSeconds: 8,
    presentationEnabled: true,
    presentationMinutes: 60,
    presentationActionOnExpire: 'kick',
    antiLinkMode: 'block_all',
    antiLinkPenalty: 'strike',
    antiFloodMaxMessages: 4,
    antiToxicEnabled: true,
    nightModeEnabled: true,
    nightCloseTime: '22:00',
    nightOpenTime: '08:00',
    greetingEnabled: false,
    levelingEnabled: false,
    economyEnabled: false,
    funEnabled: false,
    autoStickerEnabled: false,
    x9Enabled: true,
    morningMessage: 'Bom dia, {mencao}. O grupo *{grupo}* encontra-se disponível para comunicados e pautas do dia.',
    afternoonMessage: 'Boa tarde, {mencao}. Permanecemos à disposição no grupo *{grupo}*.',
    nightMessage: 'Boa noite, {mencao}. O atendimento segue conforme horário programado do grupo *{grupo}*.',
    templates: {
      welcomeNew:
        'Bem-vindo(a) ao grupo *{grupo}*, {mencao}. Para validação obrigatória de acesso, envie sua apresentação completa em até *{prazo}* conforme as diretrizes do grupo (!regras).',
      presentationApproved:
        'Cadastro e apresentação validados, {mencao}. Seu acesso ao grupo *{grupo}* foi liberado pela moderação.',
      nightClosedMessage:
        '[MODO NOTURNO] O grupo *{grupo}* foi encerrado temporariamente fora do expediente. Reabertura programada para as *{abertura}*.',
      nightOpenedMessage:
        '[EXPEDIENTE INICIADO] Bom dia. O grupo *{grupo}* foi reaberto e está disponível para mensagens.',
    },
  },
  brincalhao: {
    tone: 'brincalhao',
    label: 'Brincalhão & Descontraído',
    personaDirective:
      'Tenha humor leve, espírito zoeiro saudável e tom descontraído no *{grupo}*. Brinque com naturalidade sem nunca ofender ninguém, mantendo firmeza contra spam e sem usar emojis.',
    aiTriggerMode: 'active_debate',
    aiKeywords: ['bot', 'eita', 'resenha', 'zoeira', 'meme'],
    aiCooldownSeconds: 3,
    presentationEnabled: false,
    presentationMinutes: 180,
    presentationActionOnExpire: 'warn_only',
    antiLinkMode: 'whatsapp_groups_only',
    antiLinkPenalty: 'delete_warn',
    antiFloodMaxMessages: 8,
    antiToxicEnabled: true,
    nightModeEnabled: false,
    nightCloseTime: '00:00',
    nightOpenTime: '08:00',
    greetingEnabled: true,
    levelingEnabled: true,
    economyEnabled: true,
    funEnabled: true,
    autoStickerEnabled: true,
    x9Enabled: false,
    morningMessage: 'Bom dia, {mencao}! Acordou ou ainda no modo soneca aqui no *{grupo}*?',
    afternoonMessage: 'Boa tarde, {mencao}! Cadê a resenha de hoje no *{grupo}*?',
    nightMessage: 'Boa noite, {mencao}! Hora de descansar antes de fazer hora extra no chat do *{grupo}*.',
    templates: {
      welcomeNew:
        'Chegou reforço no *{grupo}*, {mencao}! Puxa uma cadeira e, se não for segredo de Estado, manda uma apresentação rápida em até *{prazo}* pra galera te conhecer!',
      presentationApproved:
        'Aprovado(a) com louvor, {mencao}! Já está em casa no *{grupo}* — só não vale sumir nem mandar corrente estranha!',
    },
  },
  acolhedor: {
    tone: 'acolhedor',
    label: 'Acolhedor & Moderado',
    personaDirective:
      'Seja gentil, empático, paciente e equilibrado ao moderar o *{grupo}*. Ajude novos integrantes a se sentirem confortáveis e explique regras com cordialidade, sem usar emojis.',
    aiTriggerMode: 'mention_or_reply',
    aiKeywords: ['bot', 'ajuda', 'dúvida', 'regras', 'bem-vindo'],
    aiCooldownSeconds: 5,
    presentationEnabled: true,
    presentationMinutes: 120,
    presentationActionOnExpire: 'warn_only',
    antiLinkMode: 'whatsapp_groups_only',
    antiLinkPenalty: 'delete_warn',
    antiFloodMaxMessages: 6,
    antiToxicEnabled: true,
    nightModeEnabled: true,
    nightCloseTime: '23:00',
    nightOpenTime: '07:00',
    greetingEnabled: true,
    levelingEnabled: true,
    economyEnabled: false,
    funEnabled: false,
    autoStickerEnabled: false,
    x9Enabled: true,
    morningMessage: 'Bom dia, {mencao}! Desejo um dia leve e produtivo para você aqui no *{grupo}*.',
    afternoonMessage: 'Boa tarde, {mencao}! Se precisar de orientação no *{grupo}*, basta chamar.',
    nightMessage: 'Boa noite, {mencao}! Tenha uma noite tranquila e restauradora.',
    templates: {
      welcomeNew:
        'Seja muito bem-vindo(a) ao *{grupo}*, {mencao}! Ficamos felizes com sua chegada. Por gentileza, apresente-se em até *{prazo}* contando seu nome, cidade e o que gostaria de compartilhar por aqui.',
      presentationApproved:
        'Apresentação recebida com carinho, {mencao}! Sinta-se acolhido(a) no *{grupo}*. Qualquer dúvida, conte com a administração.',
    },
  },
  vendas: {
    tone: 'vendas',
    label: 'Vendas & Conversão',
    personaDirective:
      'Atue como consultor comercial prestativo e persuasivo na medida certa no *{grupo}*. Responda dúvidas sobre ofertas, direcione interessados para os administradores responsáveis, proteja o grupo contra links de concorrentes e nunca use emojis.',
    aiTriggerMode: 'keywords',
    aiKeywords: ['preço', 'valor', 'comprar', 'pix', 'catalogo', 'suporte', 'bot'],
    aiCooldownSeconds: 4,
    presentationEnabled: false,
    presentationMinutes: 120,
    presentationActionOnExpire: 'notify_admins',
    antiLinkMode: 'whitelist_only',
    antiLinkPenalty: 'delete_warn',
    antiFloodMaxMessages: 5,
    antiToxicEnabled: true,
    nightModeEnabled: true,
    nightCloseTime: '22:00',
    nightOpenTime: '08:00',
    greetingEnabled: false,
    levelingEnabled: false,
    economyEnabled: false,
    funEnabled: false,
    autoStickerEnabled: false,
    x9Enabled: true,
    morningMessage: 'Bom dia, {mencao}! Nosso atendimento no *{grupo}* já está ativo hoje.',
    afternoonMessage: 'Boa tarde, {mencao}! Envie sua dúvida no *{grupo}* que nossa equipe responde em breve.',
    nightMessage: 'Boa noite, {mencao}! Retornaremos com novidades e atendimentos amanhã no *{grupo}*.',
    templates: {
      welcomeNew:
        'Bem-vindo(a) ao espaço oficial *{grupo}*, {mencao}! Fique à vontade para conferir as condições vigentes e enviar sua dúvida para nossa equipe. Links externos não autorizados são bloqueados para sua segurança.',
      presentationApproved:
        'Acesso confirmado, {mencao}! Aproveite as ofertas e conteúdos exclusivos do *{grupo}*.',
    },
  },
  educativo: {
    tone: 'educativo',
    label: 'Educativo & Didático',
    personaDirective:
      'Explique conceitos com clareza didática, estrutura lógica e profundidade no *{grupo}*. Incentive boas perguntas, organize raciocínios passo a passo e preserve a qualidade dos debates sem emojis.',
    aiTriggerMode: 'mention_or_reply',
    aiKeywords: ['bot', 'explica', 'aula', 'material', 'dúvida', 'estudo'],
    aiCooldownSeconds: 5,
    presentationEnabled: true,
    presentationMinutes: 180,
    presentationActionOnExpire: 'notify_admins',
    antiLinkMode: 'whitelist_only',
    antiLinkPenalty: 'delete_warn',
    antiFloodMaxMessages: 5,
    antiToxicEnabled: true,
    nightModeEnabled: true,
    nightCloseTime: '23:00',
    nightOpenTime: '07:00',
    greetingEnabled: true,
    levelingEnabled: true,
    economyEnabled: false,
    funEnabled: false,
    autoStickerEnabled: false,
    x9Enabled: false,
    morningMessage: 'Bom dia, {mencao}! Ótimo dia de estudos e descobertas aqui no *{grupo}*.',
    afternoonMessage: 'Boa tarde, {mencao}! Qual tema está em debate agora no *{grupo}*?',
    nightMessage: 'Boa noite, {mencao}! Hora de consolidar o aprendizado e descansar.',
    templates: {
      welcomeNew:
        'Bem-vindo(a) ao grupo de estudos *{grupo}*, {mencao}! Para integrar a turma, apresente-se em até *{prazo}* contando seu nome, área de interesse e o que busca aprender conosco.',
      presentationApproved:
        'Apresentação validada, {mencao}! Bons estudos e excelentes debates aqui no *{grupo}*.',
    },
  },
};

export function isAdvisorTone(raw: unknown): raw is AdvisorTone {
  return typeof raw === 'string' && raw in ADVISOR_TONES;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function normalizeTimeHHmm(raw: unknown, fallback: string): string {
  const txt = String(raw || '').trim();
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(txt) ? txt : fallback;
}

function stripEmojis(text: string): string {
  return String(text || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function detectCategoryFromSignals(params: {
  name: string;
  description: string;
  recentTexts: string[];
  isAnnouncement?: boolean;
}): string {
  if (params.isAnnouncement) return 'Canal de Avisos / Comunicados';
  const corpus = `${params.name} ${params.description} ${params.recentTexts.join(' ')}`.toLowerCase();
  if (/(venda|loja|oferta|promo|mercado|cliente|pix|curso pago|produto|catalog)/.test(corpus)) {
    return 'Vendas, Clientes & Ofertas';
  }
  if (/(estudo|aula|mentoria|curso|filosofia|historia|livro|debate|pesquisa|academia|tech|dev|codigo)/.test(corpus)) {
    return 'Estudos, Mentoria & Debates';
  }
  if (/(game|jogo|rpg|guild|clan|anime|meme|resenha|zoeira|futebol|minecraft|valorant)/.test(corpus)) {
    return 'Gaming, Entretenimento & Social';
  }
  if (/(staff|admin|moderacao|suporte interno|equipe|diretoria)/.test(corpus)) {
    return 'Staff, Equipe & Moderação';
  }
  if (/(vip|networking|negocio|empresa|mastermind|parceiro)/.test(corpus)) {
    return 'Networking & Negócios';
  }
  return 'Comunidade Geral & Convivência';
}

export function buildToneBaselineRecommendation(params: {
  targetType: 'group' | 'community';
  targetId: string;
  targetName: string;
  description: string;
  tone: AdvisorTone;
  participantsCount: number;
  linkedGroupsCount: number;
  recentMessages: Array<{ senderName: string; text: string }>;
  isAnnouncementGroup?: boolean;
  customInstructions?: string;
}): AiConfigRecommendation {
  const profile = ADVISOR_TONES[params.tone];
  const category = detectCategoryFromSignals({
    name: params.targetName,
    description: params.description,
    recentTexts: params.recentMessages.map((m) => m.text),
    isAnnouncement: params.isAnnouncementGroup,
  });

  const isLargeCrowd = params.participantsCount >= 120;
  const isStaffOrAnnouncement =
    params.isAnnouncementGroup || category === 'Canal de Avisos / Comunicados' || category === 'Staff, Equipe & Moderação';

  const personaSuffix = params.customInstructions?.trim()
    ? ` Instrução adicional do administrador: ${stripEmojis(params.customInstructions)}`
    : '';

  const customPersona = stripEmojis(
    `${profile.personaDirective.replace(/\{grupo\}/g, params.targetName)}${personaSuffix}`
  );

  const templates: GroupTemplates = {
    welcomeNew: stripEmojis(profile.templates.welcomeNew || DEFAULT_TEMPLATES.welcomeNew),
    welcomeVeteran: stripEmojis(profile.templates.welcomeVeteran || DEFAULT_TEMPLATES.welcomeVeteran),
    pvWarningBeforeKick: stripEmojis(profile.templates.pvWarningBeforeKick || DEFAULT_TEMPLATES.pvWarningBeforeKick),
    midwayReminder: stripEmojis(profile.templates.midwayReminder || DEFAULT_TEMPLATES.midwayReminder),
    presentationApproved: stripEmojis(profile.templates.presentationApproved || DEFAULT_TEMPLATES.presentationApproved),
    presentationRemoved: stripEmojis(profile.templates.presentationRemoved || DEFAULT_TEMPLATES.presentationRemoved),
    nightClosedMessage: stripEmojis(profile.templates.nightClosedMessage || DEFAULT_TEMPLATES.nightClosedMessage),
    nightOpenedMessage: stripEmojis(profile.templates.nightOpenedMessage || DEFAULT_TEMPLATES.nightOpenedMessage),
  };

  const highlights: string[] = [
    `Tom selecionado: ${profile.label} ajustado para o perfil "${category}".`,
    params.targetType === 'community'
      ? `Analisados ${params.linkedGroupsCount} grupo(s) vinculados e ${params.participantsCount} participações totais.`
      : `Analisados ${params.participantsCount} membros e ${params.recentMessages.length} mensagem(ns) recente(s).`,
    isLargeCrowd
      ? 'Público acima de 120 membros: proteção anti-flood e anti-raid reforçada automaticamente.'
      : 'Escala controlada: limites de flood e bloqueio calibrados para evitar falsos positivos.',
    profile.presentationEnabled && !isStaffOrAnnouncement
      ? `Apresentação obrigatória sugerida com janela de ${profile.presentationMinutes} min para triagem saudável.`
      : 'Entrada direta sem triagem obrigatória para reduzir atrito inicial.',
  ];

  const configPatch: AiConfigRecommendation['configPatch'] = {
    botEnabled: true,
    commandsEnabled: true,
    deleteCommandMessages: params.tone === 'serio' || params.tone === 'vendas',
    aiEnabled: !params.isAnnouncementGroup,
    aiTriggerMode: profile.aiTriggerMode,
    aiKeywords: [...profile.aiKeywords],
    aiCooldownSeconds: profile.aiCooldownSeconds,
    aiCustomGroupPersona: customPersona,
    welcomeBannerEnabled: !params.isAnnouncementGroup,
    presentationEnabled: isStaffOrAnnouncement ? false : profile.presentationEnabled,
    presentationMinutes: profile.presentationMinutes,
    presentationActionOnExpire: profile.presentationActionOnExpire,
    pvWarningEnabled: true,
    pvWarningMinutesBefore: Math.max(15, Math.floor(profile.presentationMinutes / 2)),
    midwayReminderEnabled: profile.presentationEnabled,
    exemptVeteransFromCommunity: true,
    requireIntroFields: profile.tone === 'serio' || profile.tone === 'educativo' || profile.tone === 'acolhedor',
    welcomeRequiredFields: ['Nome', 'Cidade/Estado', 'Objetivo no grupo'],
    introCriteriaPrompt: 'Nome, cidade/estado e objetivo ou interesse principal no grupo.',
    autoApproveJoinRequests: params.tone !== 'serio',
    autoSendHistoryOnJoin: false,
    antiLinkMode: params.isAnnouncementGroup ? 'block_all' : profile.antiLinkMode,
    antiLinkPenalty: profile.antiLinkPenalty,
    antiFloodEnabled: true,
    antiFloodMaxMessages: isLargeCrowd ? Math.max(4, profile.antiFloodMaxMessages - 1) : profile.antiFloodMaxMessages,
    antiFloodWindowSeconds: 10,
    antiToxicEnabled: profile.antiToxicEnabled,
    strikesEnabled: true,
    maxStrikesBeforeKick: params.tone === 'serio' ? 2 : 3,
    antiRaidEnabled: true,
    enforceGlobalBlacklist: true,
    nightModeEnabled: isStaffOrAnnouncement ? false : profile.nightModeEnabled,
    nightCloseTime: profile.nightCloseTime,
    nightOpenTime: profile.nightOpenTime,
    nightTimezone: 'America/Sao_Paulo',
    x9: { enabled: profile.x9Enabled },
    greeting: {
      enabled: isStaffOrAnnouncement ? false : profile.greetingEnabled,
      cooldownMinutes: 45,
      morningMessage: stripEmojis(profile.morningMessage),
      afternoonMessage: stripEmojis(profile.afternoonMessage),
      nightMessage: stripEmojis(profile.nightMessage),
    },
    autoSticker: { enabled: isStaffOrAnnouncement ? false : profile.autoStickerEnabled },
    leveling: { enabled: isStaffOrAnnouncement ? false : profile.levelingEnabled },
    economy: { enabled: isStaffOrAnnouncement ? false : profile.economyEnabled },
    fun: { enabled: isStaffOrAnnouncement ? false : profile.funEnabled },
    templates,
  };

  return {
    targetType: params.targetType,
    targetId: params.targetId,
    targetName: params.targetName,
    tone: params.tone,
    toneLabel: profile.label,
    generationMode: 'heuristic_fallback',
    detectedCategory: category,
    analysisSummary: stripEmojis(
      `${params.targetType === 'community' ? 'Comunidade' : 'Grupo'} "${params.targetName}" classificado como "${category}". ` +
        `A configuração recomendada equilibra proteção contra spam, identidade de IA no tom ${profile.label} e mensagens em Português do Brasil alinhadas ao contexto observado.`
    ),
    highlights,
    configPatch,
    communitySummarySuggestion:
      params.targetType === 'community'
        ? stripEmojis(
            `Comunidade "${params.targetName}" organizada com moderação no estilo ${profile.label}, foco em ${category.toLowerCase()} e convivência segura.`
          )
        : null,
    analyzedSignals: {
      participantsCount: params.participantsCount,
      linkedGroupsCount: params.linkedGroupsCount,
      recentMessagesCount: params.recentMessages.length,
      hasDescription: Boolean(params.description.trim()),
      isAnnouncementGroup: params.isAnnouncementGroup,
    },
  };
}

export function mergeAiJsonOverBaseline(
  baseline: AiConfigRecommendation,
  aiData: any
): AiConfigRecommendation {
  if (!aiData || typeof aiData !== 'object') return baseline;
  const aiCfg = aiData.configPatch && typeof aiData.configPatch === 'object' ? aiData.configPatch : {};
  const bCfg = baseline.configPatch;

  const validTriggerModes = ['mention_or_reply', 'active_debate', 'keywords'] as const;
  const validExpireActions = ['kick', 'warn_only', 'notify_admins'] as const;
  const validLinkModes = ['off', 'whatsapp_groups_only', 'whitelist_only', 'block_all'] as const;
  const validPenalties = ['delete_warn', 'strike', 'kick'] as const;

  const rawKeywords = Array.isArray(aiCfg.aiKeywords)
    ? aiCfg.aiKeywords.map((x: unknown) => stripEmojis(String(x || ''))).filter(Boolean).slice(0, 8)
    : bCfg.aiKeywords;

  const rawFields = Array.isArray(aiCfg.welcomeRequiredFields)
    ? aiCfg.welcomeRequiredFields.map((x: unknown) => stripEmojis(String(x || ''))).filter(Boolean).slice(0, 6)
    : bCfg.welcomeRequiredFields;

  const aiTemplates = aiCfg.templates && typeof aiCfg.templates === 'object' ? aiCfg.templates : {};
  const aiGreeting = aiCfg.greeting && typeof aiCfg.greeting === 'object' ? aiCfg.greeting : {};

  return {
    ...baseline,
    generationMode: 'ai_gemini',
    detectedCategory: stripEmojis(String(aiData.detectedCategory || baseline.detectedCategory)).slice(0, 70) || baseline.detectedCategory,
    analysisSummary: stripEmojis(String(aiData.analysisSummary || baseline.analysisSummary)).slice(0, 600) || baseline.analysisSummary,
    highlights:
      Array.isArray(aiData.highlights) && aiData.highlights.length > 0
        ? aiData.highlights.map((h: unknown) => stripEmojis(String(h || ''))).filter(Boolean).slice(0, 5)
        : baseline.highlights,
    communitySummarySuggestion:
      baseline.targetType === 'community' && aiData.communitySummarySuggestion
        ? stripEmojis(String(aiData.communitySummarySuggestion)).slice(0, 400)
        : baseline.communitySummarySuggestion,
    configPatch: {
      ...bCfg,
      aiEnabled: aiCfg.aiEnabled !== undefined ? Boolean(aiCfg.aiEnabled) : bCfg.aiEnabled,
      aiTriggerMode: validTriggerModes.includes(aiCfg.aiTriggerMode) ? aiCfg.aiTriggerMode : bCfg.aiTriggerMode,
      aiKeywords: rawKeywords.length > 0 ? rawKeywords : bCfg.aiKeywords,
      aiCooldownSeconds: clampInt(aiCfg.aiCooldownSeconds, 1, 120, bCfg.aiCooldownSeconds),
      aiCustomGroupPersona:
        stripEmojis(String(aiCfg.aiCustomGroupPersona || '')).slice(0, 900) || bCfg.aiCustomGroupPersona,
      welcomeBannerEnabled:
        aiCfg.welcomeBannerEnabled !== undefined ? Boolean(aiCfg.welcomeBannerEnabled) : bCfg.welcomeBannerEnabled,
      presentationEnabled:
        aiCfg.presentationEnabled !== undefined ? Boolean(aiCfg.presentationEnabled) : bCfg.presentationEnabled,
      presentationMinutes: clampInt(aiCfg.presentationMinutes, 10, 1440, bCfg.presentationMinutes),
      presentationActionOnExpire: validExpireActions.includes(aiCfg.presentationActionOnExpire)
        ? aiCfg.presentationActionOnExpire
        : bCfg.presentationActionOnExpire,
      pvWarningEnabled:
        aiCfg.pvWarningEnabled !== undefined ? Boolean(aiCfg.pvWarningEnabled) : bCfg.pvWarningEnabled,
      pvWarningMinutesBefore: clampInt(aiCfg.pvWarningMinutesBefore, 5, 720, bCfg.pvWarningMinutesBefore),
      midwayReminderEnabled:
        aiCfg.midwayReminderEnabled !== undefined ? Boolean(aiCfg.midwayReminderEnabled) : bCfg.midwayReminderEnabled,
      requireIntroFields:
        aiCfg.requireIntroFields !== undefined ? Boolean(aiCfg.requireIntroFields) : bCfg.requireIntroFields,
      welcomeRequiredFields: rawFields.length > 0 ? rawFields : bCfg.welcomeRequiredFields,
      introCriteriaPrompt:
        stripEmojis(String(aiCfg.introCriteriaPrompt || '')).slice(0, 300) || bCfg.introCriteriaPrompt,
      autoApproveJoinRequests:
        aiCfg.autoApproveJoinRequests !== undefined ? Boolean(aiCfg.autoApproveJoinRequests) : bCfg.autoApproveJoinRequests,
      autoSendHistoryOnJoin: false,
      antiLinkMode: validLinkModes.includes(aiCfg.antiLinkMode) ? aiCfg.antiLinkMode : bCfg.antiLinkMode,
      antiLinkPenalty: validPenalties.includes(aiCfg.antiLinkPenalty) ? aiCfg.antiLinkPenalty : bCfg.antiLinkPenalty,
      antiFloodEnabled:
        aiCfg.antiFloodEnabled !== undefined ? Boolean(aiCfg.antiFloodEnabled) : bCfg.antiFloodEnabled,
      antiFloodMaxMessages: clampInt(aiCfg.antiFloodMaxMessages, 2, 30, bCfg.antiFloodMaxMessages),
      antiToxicEnabled:
        aiCfg.antiToxicEnabled !== undefined ? Boolean(aiCfg.antiToxicEnabled) : bCfg.antiToxicEnabled,
      strikesEnabled: aiCfg.strikesEnabled !== undefined ? Boolean(aiCfg.strikesEnabled) : bCfg.strikesEnabled,
      maxStrikesBeforeKick: clampInt(aiCfg.maxStrikesBeforeKick, 1, 10, bCfg.maxStrikesBeforeKick),
      antiRaidEnabled:
        aiCfg.antiRaidEnabled !== undefined ? Boolean(aiCfg.antiRaidEnabled) : bCfg.antiRaidEnabled,
      nightModeEnabled:
        aiCfg.nightModeEnabled !== undefined ? Boolean(aiCfg.nightModeEnabled) : bCfg.nightModeEnabled,
      nightCloseTime: normalizeTimeHHmm(aiCfg.nightCloseTime, bCfg.nightCloseTime),
      nightOpenTime: normalizeTimeHHmm(aiCfg.nightOpenTime, bCfg.nightOpenTime),
      nightTimezone: normalizeTimezone(aiCfg.nightTimezone, bCfg.nightTimezone),
      x9: {
        enabled: aiCfg.x9?.enabled !== undefined ? Boolean(aiCfg.x9.enabled) : bCfg.x9.enabled,
      },
      greeting: {
        enabled: aiGreeting.enabled !== undefined ? Boolean(aiGreeting.enabled) : bCfg.greeting.enabled,
        cooldownMinutes: bCfg.greeting.cooldownMinutes,
        morningMessage: stripEmojis(String(aiGreeting.morningMessage || '')).slice(0, 260) || bCfg.greeting.morningMessage,
        afternoonMessage: stripEmojis(String(aiGreeting.afternoonMessage || '')).slice(0, 260) || bCfg.greeting.afternoonMessage,
        nightMessage: stripEmojis(String(aiGreeting.nightMessage || '')).slice(0, 260) || bCfg.greeting.nightMessage,
      },
      autoSticker: {
        enabled:
          aiCfg.autoSticker?.enabled !== undefined ? Boolean(aiCfg.autoSticker.enabled) : bCfg.autoSticker.enabled,
      },
      leveling: {
        enabled: aiCfg.leveling?.enabled !== undefined ? Boolean(aiCfg.leveling.enabled) : bCfg.leveling.enabled,
      },
      economy: {
        enabled: aiCfg.economy?.enabled !== undefined ? Boolean(aiCfg.economy.enabled) : bCfg.economy.enabled,
      },
      fun: {
        enabled: aiCfg.fun?.enabled !== undefined ? Boolean(aiCfg.fun.enabled) : bCfg.fun.enabled,
      },
      templates: {
        welcomeNew: stripEmojis(String(aiTemplates.welcomeNew || '')).slice(0, 700) || bCfg.templates.welcomeNew,
        welcomeVeteran: stripEmojis(String(aiTemplates.welcomeVeteran || '')).slice(0, 700) || bCfg.templates.welcomeVeteran,
        pvWarningBeforeKick:
          stripEmojis(String(aiTemplates.pvWarningBeforeKick || '')).slice(0, 700) || bCfg.templates.pvWarningBeforeKick,
        midwayReminder:
          stripEmojis(String(aiTemplates.midwayReminder || '')).slice(0, 500) || bCfg.templates.midwayReminder,
        presentationApproved:
          stripEmojis(String(aiTemplates.presentationApproved || '')).slice(0, 500) || bCfg.templates.presentationApproved,
        presentationRemoved: bCfg.templates.presentationRemoved,
        nightClosedMessage:
          stripEmojis(String(aiTemplates.nightClosedMessage || '')).slice(0, 500) || bCfg.templates.nightClosedMessage,
        nightOpenedMessage:
          stripEmojis(String(aiTemplates.nightOpenedMessage || '')).slice(0, 500) || bCfg.templates.nightOpenedMessage,
      }
    },
  };
}

function normalizeTimezone(raw: unknown, fallback: string): string {
  const s = String(raw || '').trim();
  if (!s) return fallback;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: s }).format(new Date());
    return s;
  } catch {
    return fallback;
  }
}

function formatDiffValue(val: unknown): string {
  if (typeof val === 'boolean') return val ? 'Ativado' : 'Desativado';
  if (Array.isArray(val)) return val.join(', ') || '(vazio)';
  if (val === null || val === undefined || val === '') return '(vazio)';
  const str = String(val);
  return str.length > 90 ? `${str.slice(0, 87)}...` : str;
}

export function computeConfigDiff(beforeRaw: Record<string, any>, patch: Record<string, any>): ConfigDiffItem[] {
  const current = mergeGroupConfig(beforeRaw || {});
  const next = mergeGroupConfig(deepMergePlain(beforeRaw || {}, patch || {}));

  const fields: Array<{ path: string; label: string; get: (c: ReturnType<typeof mergeGroupConfig>) => unknown }> = [
    { path: 'aiEnabled', label: 'IA no Grupo', get: (c) => c.aiEnabled },
    { path: 'aiTriggerMode', label: 'Modo de Acionamento IA', get: (c) => c.aiTriggerMode },
    { path: 'aiCooldownSeconds', label: 'Cooldown IA (seg)', get: (c) => c.aiCooldownSeconds },
    { path: 'aiCustomGroupPersona', label: 'Persona da IA no Grupo', get: (c) => c.aiCustomGroupPersona },
    { path: 'welcomeBannerEnabled', label: 'Boas-vindas Automáticas', get: (c) => c.welcomeBannerEnabled },
    { path: 'presentationEnabled', label: 'Apresentação Obrigatória', get: (c) => c.presentationEnabled },
    { path: 'presentationMinutes', label: 'Prazo Apresentação (min)', get: (c) => c.presentationMinutes },
    { path: 'presentationActionOnExpire', label: 'Ação ao Expirar Prazo', get: (c) => c.presentationActionOnExpire },
    { path: 'requireIntroFields', label: 'Exigir Campos na Intro', get: (c) => c.requireIntroFields },
    { path: 'autoApproveJoinRequests', label: 'Auto-Aprovar Entradas', get: (c) => c.autoApproveJoinRequests },
    { path: 'antiLinkMode', label: 'Modo Anti-Link', get: (c) => c.antiLinkMode },
    { path: 'antiLinkPenalty', label: 'Penalidade Anti-Link', get: (c) => c.antiLinkPenalty },
    { path: 'antiFloodMaxMessages', label: 'Limite Anti-Flood (msgs)', get: (c) => c.antiFloodMaxMessages },
    { path: 'antiToxicEnabled', label: 'Filtro Anti-Tóxico', get: (c) => c.antiToxicEnabled },
    { path: 'maxStrikesBeforeKick', label: 'Strikes até Expulsão', get: (c) => c.maxStrikesBeforeKick },
    { path: 'antiRaidEnabled', label: 'Proteção Anti-Raid', get: (c) => c.antiRaidEnabled },
    { path: 'nightModeEnabled', label: 'Modo Noturno Automático', get: (c) => c.nightModeEnabled },
    { path: 'nightCloseTime', label: 'Fechamento Noturno', get: (c) => c.nightCloseTime },
    { path: 'nightOpenTime', label: 'Abertura Matinal', get: (c) => c.nightOpenTime },
    { path: 'nightTimezone', label: 'Fuso Horário Noturno', get: (c) => c.nightTimezone },
    { path: 'x9.enabled', label: 'Monitor X9', get: (c) => c.x9.enabled },
    { path: 'greeting.enabled', label: 'Saudações Periódicas', get: (c) => c.greeting.enabled },
    { path: 'autoSticker.enabled', label: 'Auto-Figurinha', get: (c) => c.autoSticker.enabled },
    { path: 'leveling.enabled', label: 'XP / Ranking', get: (c) => c.leveling.enabled },
    { path: 'economy.enabled', label: 'Economia Interna', get: (c) => c.economy.enabled },
    { path: 'fun.enabled', label: 'Jogos & Zueira', get: (c) => c.fun.enabled },
    { path: 'templates.welcomeNew', label: 'Template Boas-vindas', get: (c) => c.templates.welcomeNew },
  ];

  const diffs: ConfigDiffItem[] = [];
  for (const f of fields) {
    const bVal = formatDiffValue(f.get(current));
    const aVal = formatDiffValue(f.get(next));
    if (bVal !== aVal) {
      diffs.push({ field: f.path, label: f.label, beforeValue: bVal, afterValue: aVal });
    }
  }
  return diffs;
}

class ConfigAdvisorService {
  private readonly advisorCache = new Map<string, { value: AiConfigRecommendation; expiresAt: number }>();

  public async recommendConfig(params: {
    tenantId: string;
    targetType: 'group' | 'community';
    targetId: string;
    tone: AdvisorTone;
    customInstructions?: string;
    mode?: 'instant' | 'deep_ai';
  }): Promise<AiConfigRecommendation> {
    if (!isAdvisorTone(params.tone)) {
      throw new ValidationError('Tom de personalização inválido.');
    }

    let targetName = '';
    let description = '';
    let participantsCount = 0;
    let linkedGroupsCount = 1;
    let isAnnouncementGroup = false;
    const recentMessages: Array<{ senderName: string; text: string }> = [];
    let extraContextBlock = '';
    let baselineCurrentConfig: Record<string, any> = {};

    if (params.targetType === 'group') {
      const row = await groupsRepository.findGroupById(params.tenantId, params.targetId);
      if (!row) throw new NotFoundError('Grupo não encontrado.');
      try {
        baselineCurrentConfig = JSON.parse(row.config_json || '{}');
      } catch {}
      targetName = String(row.name || 'Grupo WhatsApp');
      description = String(row.description || '');
      participantsCount = Number(row.participants_count || 0);
      isAnnouncementGroup = Boolean(row.is_community_announce);

      const msgs = await groupsRepository.listRecentMessages(params.tenantId, row.group_jid, 20).catch(() => []);
      for (const m of msgs) {
        const text = String(m.message_text || '').trim();
        if (text) {
          recentMessages.push({
            senderName: String(m.sender_name || 'Membro').slice(0, 40),
            text: text.slice(0, 220),
          });
        }
      }

      extraContextBlock = [
        `Grupo: ${targetName}`,
        `Membros: ${participantsCount} | Admins: ${Number(row.admins_count || 0)} | Bot Admin: ${Boolean(row.bot_is_admin)}`,
        `Grupo de Avisos: ${isAnnouncementGroup ? 'Sim' : 'Não'} | Chat Fechado: ${Boolean(row.is_locked) ? 'Sim' : 'Não'}`,
      ].join('\n');
    } else {
      const comm = await groupsRepository.findCommunityById(params.tenantId, params.targetId);
      if (!comm) throw new NotFoundError('Comunidade não encontrada.');
      targetName = String(comm.name || 'Comunidade WhatsApp');
      description = String(comm.description || '');
      participantsCount = Number(comm.total_participants || 0);

      const subGroups = await groupsRepository.listCommunityGroupsFull(params.tenantId, params.targetId);
      linkedGroupsCount = subGroups.length;
      if (subGroups[0]?.config_json) {
        try {
          baselineCurrentConfig = JSON.parse(subGroups[0].config_json || '{}');
        } catch {}
      }

      for (const sg of subGroups.slice(0, 3)) {
        const msgs = await groupsRepository.listRecentMessages(params.tenantId, sg.group_jid, 6).catch(() => []);
        for (const m of msgs) {
          const text = String(m.message_text || '').trim();
          if (text) {
            recentMessages.push({
              senderName: `${String(sg.name || 'Grupo').slice(0, 20)} / ${String(m.sender_name || 'Membro').slice(0, 25)}`,
              text: text.slice(0, 180),
            });
          }
        }
      }

      const subListText =
        subGroups.length > 0
          ? subGroups
              .slice(0, 12)
              .map(
                (sg) =>
                  `- ${sg.name} (${Number(sg.participants_count || 0)} membros${sg.is_community_announce ? ', Canal de Avisos' : ''})${
                    sg.description ? `: ${String(sg.description).slice(0, 120)}` : ''
                  }`
              )
              .join('\n')
          : 'Nenhum subgrupo vinculado no momento.';

      extraContextBlock = [
        `Comunidade: ${targetName}`,
        `Grupo Staff: ${comm.admin_group_name || 'Não definido'} | Total de subgrupos: ${linkedGroupsCount} | Participações somadas: ${participantsCount}`,
        `Subgrupos analisados:\n${subListText}`,
      ].join('\n');
    }

    const baseline = buildToneBaselineRecommendation({
      targetType: params.targetType,
      targetId: params.targetId,
      targetName,
      description,
      tone: params.tone,
      participantsCount,
      linkedGroupsCount,
      recentMessages,
      isAnnouncementGroup,
      customInstructions: params.customInstructions,
    });

    const profile = ADVISOR_TONES[params.tone];
    const recentBlock =
      recentMessages.length > 0
        ? recentMessages.map((m) => `- ${m.senderName}: ${m.text}`).join('\n')
        : 'Sem histórico recente de mensagens salvo para análise.';

    const prompt = `Você é um arquiteto especialista em automação, moderação e engajamento de comunidades brasileiras no WhatsApp.
Analise os dados reais abaixo e gere uma recomendação de configuração completa em JSON estrito.

REGRAS OBRIGATÓRIAS:
1. TODO texto gerado deve estar em Português do Brasil (PT-BR).
2. NUNCA inclua nenhum emoji Unicode nas mensagens, persona ou explicações.
3. Preserve exatamente as variáveis de template quando aplicável: {mencao}, {nome}, {grupo}, {comunidade}, {prazo}, {restante}, {abertura}.
4. Adapte persona, templates, moderação, apresentação, modo noturno e módulos sociais especificamente para o contexto analisado e para o tom solicitado.

TOM ESCOLHIDO PELO ADMINISTRADOR: ${profile.label} (${params.tone})
Diretriz do Tom: ${profile.personaDirective}
${params.customInstructions?.trim() ? `Observações extras do usuário: ${params.customInstructions.trim()}` : ''}

DADOS REAIS ANALISADOS:
${extraContextBlock}
Descrição / Regras atuais:
"""
${(description || 'Sem descrição cadastrada.').slice(0, 1400)}
"""
Amostra de mensagens recentes:
"""
${recentBlock}
"""

RETORNE APENAS UM OBJETO JSON COM ESTA ESTRUTURA EXATA:
{
  "detectedCategory": "string curta classificando o tema do grupo/comunidade",
  "analysisSummary": "parágrafo objetivo explicando o que foi observado e por que a configuração sugerida faz sentido neste tom",
  "highlights": ["3 a 4 motivos práticos em tópicos curtos"],
  "communitySummarySuggestion": "string opcional resumindo propósito da comunidade (se targetType=community)",
  "configPatch": {
    "aiEnabled": boolean,
    "aiTriggerMode": "mention_or_reply" | "active_debate" | "keywords",
    "aiKeywords": ["string"],
    "aiCooldownSeconds": number,
    "aiCustomGroupPersona": "persona detalhada e específica da IA para este grupo/comunidade neste tom, sem emojis",
    "welcomeBannerEnabled": boolean,
    "presentationEnabled": boolean,
    "presentationMinutes": number,
    "presentationActionOnExpire": "kick" | "warn_only" | "notify_admins",
    "pvWarningEnabled": boolean,
    "pvWarningMinutesBefore": number,
    "midwayReminderEnabled": boolean,
    "requireIntroFields": boolean,
    "welcomeRequiredFields": ["string"],
    "introCriteriaPrompt": "string",
    "autoApproveJoinRequests": boolean,
    "antiLinkMode": "off" | "whatsapp_groups_only" | "whitelist_only" | "block_all",
    "antiLinkPenalty": "delete_warn" | "strike" | "kick",
    "antiFloodEnabled": boolean,
    "antiFloodMaxMessages": number,
    "antiToxicEnabled": boolean,
    "strikesEnabled": boolean,
    "maxStrikesBeforeKick": number,
    "antiRaidEnabled": boolean,
    "nightModeEnabled": boolean,
    "nightCloseTime": "HH:mm",
    "nightOpenTime": "HH:mm",
    "x9": { "enabled": boolean },
    "greeting": {
      "enabled": boolean,
      "morningMessage": "string com {mencao} e {grupo}, sem emojis",
      "afternoonMessage": "string com {mencao} e {grupo}, sem emojis",
      "nightMessage": "string com {mencao} e {grupo}, sem emojis"
    },
    "autoSticker": { "enabled": boolean },
    "leveling": { "enabled": boolean },
    "economy": { "enabled": boolean },
    "fun": { "enabled": boolean },
    "templates": {
      "welcomeNew": "mensagem completa de boas-vindas com {grupo}, {mencao} e {prazo}, sem emojis",
      "welcomeVeteran": "mensagem para veteranos com {grupo}, {mencao} e {comunidade}, sem emojis",
      "pvWarningBeforeKick": "aviso no privado com {nome}, {grupo}, {comunidade} e {restante}, sem emojis",
      "midwayReminder": "lembrete no grupo com {mencao}, {grupo} e {restante}, sem emojis",
      "presentationApproved": "confirmação de aprovação com {mencao} e {grupo}, sem emojis",
      "nightClosedMessage": "aviso de fechamento noturno com {grupo} e {abertura}, sem emojis",
      "nightOpenedMessage": "aviso de reabertura matinal com {grupo}, sem emojis"
    }
  }
}`;

    const advisorCacheKey = createHash('sha256')
      .update(`${params.tenantId}|${params.targetType}|${params.targetId}|${params.tone}|${prompt}`)
      .digest('hex');

    let recommendation: AiConfigRecommendation;
    if (params.mode === 'instant') {
      void aiUsageService.recordSavedEvent({
        tenantId: params.tenantId,
        feature: 'config_advisor',
        tokensSavedEstimate: 750,
        modelUsed: 'advisor_instant_baseline',
      });
      recommendation = baseline;
    } else {
      const cached = params.mode === 'deep_ai' ? this.advisorCache.get(advisorCacheKey) : undefined;
      if (cached && cached.expiresAt > Date.now()) {
        void aiUsageService.recordSavedEvent({
          tenantId: params.tenantId,
          feature: 'config_advisor',
          tokensSavedEstimate: 750,
          modelUsed: 'advisor_snapshot_cache_hit',
        });
        recommendation = cached.value;
      } else {
        const aiRes = await fridayEngine.generateJsonWithFallback({
          tenantId: params.tenantId,
          prompt,
          systemInstruction:
            'Responda exclusivamente JSON válido em Português do Brasil, mantendo formatação limpa para WhatsApp e zero emojis.',
          temperature: 0.55,
          feature: 'config_advisor',
        });
        recommendation = aiRes.ok ? mergeAiJsonOverBaseline(baseline, aiRes.data) : baseline;
        if (aiRes.ok && this.advisorCache.size < 250) {
          this.advisorCache.set(advisorCacheKey, {
            value: recommendation,
            expiresAt: Date.now() + 10 * 60 * 1000,
          });
        }
      }
    }

    recommendation.currentDiffs = computeConfigDiff(baselineCurrentConfig, recommendation.configPatch);

    await logService.record({
      tenantId: params.tenantId,
      category: 'ai_decision',
      severity: 'info',
      targetName,
      title: `IA gerou recomendação (${recommendation.toneLabel}) para ${
        params.targetType === 'community' ? 'comunidade' : 'grupo'
      } "${targetName}"`,
      actionTaken:
        recommendation.generationMode === 'ai_gemini' ? 'ai_config_recommended_gemini' : 'ai_config_recommended_local',
      details: {
        targetType: params.targetType,
        targetId: params.targetId,
        tone: params.tone,
        detectedCategory: recommendation.detectedCategory,
      },
    });

    return recommendation;
  }

  public async applyRecommendation(params: {
    tenantId: string;
    actorName: string;
    targetType: 'group' | 'community';
    targetId: string;
    toneLabel?: string;
    configPatch: Record<string, any>;
    onlyAdminGroups?: boolean;
    communityDescription?: string | null;
  }): Promise<{ updatedCount: number; targetName: string; snapshotId: string }> {
    const safePatch = this.extractAllowedPatch(params.configPatch);
    const snapshotId = uuidv4();

    if (params.targetType === 'group') {
      const row = await groupsRepository.findGroupById(params.tenantId, params.targetId);
      if (!row) throw new NotFoundError('Grupo não encontrado.');
      const previousRawJson = row.config_json || '{}';
      let currentCfg: any = {};
      try {
        currentCfg = JSON.parse(previousRawJson);
      } catch {}

      await groupsRepository.createConfigSnapshot({
        id: snapshotId,
        tenantId: params.tenantId,
        targetType: 'group',
        targetId: row.id,
        targetName: String(row.name || 'Grupo'),
        actorName: params.actorName,
        reason: `Consultor IA (${params.toneLabel || 'Personalizada'})`,
        toneLabel: params.toneLabel || null,
        itemsJson: JSON.stringify([
          {
            groupId: row.id,
            groupName: String(row.name || 'Grupo'),
            previousConfigJson: previousRawJson,
          },
        ]),
        appliedKeysJson: JSON.stringify(Object.keys(safePatch)),
      });

      const nextCfg = mergeGroupConfig(deepMergePlain(currentCfg, safePatch));
      await groupsRepository.updateGroupConfigJson(params.tenantId, row.id, JSON.stringify(nextCfg));

      await logService.record({
        tenantId: params.tenantId,
        category: 'ai_decision',
        severity: 'action',
        groupJid: row.group_jid,
        groupName: row.name,
        actorName: params.actorName,
        title: `Configuração recomendada pela IA (${params.toneLabel || 'Personalizada'}) aplicada em "${row.name}"`,
        actionTaken: 'ai_recommended_group_config_applied',
        details: { toneLabel: params.toneLabel, appliedKeys: Object.keys(safePatch), snapshotId },
      });

      return { updatedCount: 1, targetName: String(row.name || 'Grupo'), snapshotId };
    }

    const comm = await groupsRepository.findCommunityById(params.tenantId, params.targetId);
    if (!comm) throw new NotFoundError('Comunidade não encontrada.');

    const onlyAdmin = params.onlyAdminGroups !== false;
    const rows = await groupsRepository.listCommunityGroupsConfig(params.tenantId, params.targetId, onlyAdmin);
    const snapshotItems = rows.map((r: any) => ({
      groupId: r.id,
      groupName: String(r.name || 'Grupo'),
      previousConfigJson: r.config_json || '{}',
    }));

    const cleanDesc =
      params.communityDescription !== undefined && params.communityDescription !== null
        ? stripEmojis(String(params.communityDescription)).slice(0, 1000)
        : '';

    await groupsRepository.createConfigSnapshot({
      id: snapshotId,
      tenantId: params.tenantId,
      targetType: 'community',
      targetId: comm.id,
      targetName: String(comm.name || 'Comunidade'),
      actorName: params.actorName,
      reason: `Consultor IA (${params.toneLabel || 'Personalizada'})`,
      toneLabel: params.toneLabel || null,
      previousCommDescription: cleanDesc ? String(comm.description || '') : null,
      itemsJson: JSON.stringify(snapshotItems),
      appliedKeysJson: JSON.stringify(Object.keys(safePatch)),
    });

    if (cleanDesc) {
      await groupsRepository.updateCommunity({
        id: comm.id,
        tenantId: params.tenantId,
        description: cleanDesc,
        adminGroupJid: comm.admin_group_jid ?? null,
        adminGroupName: comm.admin_group_name ?? null,
      });
    }

    for (const r of rows) {
      let currentCfg: any = {};
      try {
        currentCfg = JSON.parse(r.config_json || '{}');
      } catch {}
      const nextCfg = mergeGroupConfig(deepMergePlain(currentCfg, safePatch));
      await groupsRepository.updateGroupConfigJson(params.tenantId, r.id, JSON.stringify(nextCfg));
    }

    await logService.record({
      tenantId: params.tenantId,
      category: 'ai_decision',
      severity: 'action',
      targetName: comm.name,
      actorName: params.actorName,
      title: `Configuração recomendada pela IA (${params.toneLabel || 'Personalizada'}) aplicada a ${rows.length} grupo(s) da comunidade "${comm.name}"`,
      actionTaken: 'ai_recommended_community_config_applied',
      details: {
        communityId: comm.id,
        toneLabel: params.toneLabel,
        onlyAdminGroups: onlyAdmin,
        updatedCount: rows.length,
        appliedKeys: Object.keys(safePatch),
        snapshotId,
      },
    });

    return { updatedCount: rows.length, targetName: String(comm.name || 'Comunidade'), snapshotId };
  }

  public async listSnapshots(
    tenantId: string,
    targetType?: 'group' | 'community',
    targetId?: string
  ): Promise<ConfigSnapshotSummary[]> {
    const rows = await groupsRepository.listConfigSnapshots(tenantId, targetType, targetId, 15);
    return rows.map((r: any) => {
      let items: any[] = [];
      let appliedKeys: string[] = [];
      try {
        items = JSON.parse(r.items_json || '[]');
      } catch {}
      try {
        appliedKeys = JSON.parse(r.applied_keys_json || '[]');
      } catch {}
      return {
        id: r.id,
        tenantId: r.tenant_id,
        targetType: r.target_type,
        targetId: r.target_id,
        targetName: r.target_name,
        actorName: r.actor_name,
        reason: r.reason,
        toneLabel: r.tone_label || null,
        affectedCount: Array.isArray(items) ? items.length : 0,
        appliedKeys: Array.isArray(appliedKeys) ? appliedKeys : [],
        rolledBackAt: r.rolled_back_at ? new Date(r.rolled_back_at).toISOString() : null,
        rolledBackBy: r.rolled_back_by || null,
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
      };
    });
  }

  public async rollbackSnapshot(params: {
    tenantId: string;
    actorName: string;
    snapshotId: string;
  }): Promise<{ restoredCount: number; targetName: string }> {
    const snap = await groupsRepository.findConfigSnapshotById(params.tenantId, params.snapshotId);
    if (!snap) throw new NotFoundError('Snapshot de configuração não encontrado.');
    if (snap.rolled_back_at) {
      throw new ValidationError('Este snapshot já foi restaurado anteriormente.');
    }

    let items: Array<{ groupId: string; groupName?: string; previousConfigJson: string }> = [];
    try {
      items = JSON.parse(snap.items_json || '[]');
    } catch {}

    let restoredCount = 0;
    for (const item of items) {
      if (!item?.groupId) continue;
      await groupsRepository.updateGroupConfigJson(params.tenantId, item.groupId, item.previousConfigJson || '{}');
      restoredCount += 1;
    }

    if (snap.target_type === 'community' && snap.previous_comm_description !== null && snap.previous_comm_description !== undefined) {
      const comm = await groupsRepository.findCommunityById(params.tenantId, snap.target_id);
      if (comm) {
        await groupsRepository.updateCommunity({
          id: comm.id,
          tenantId: params.tenantId,
          description: String(snap.previous_comm_description),
          adminGroupJid: comm.admin_group_jid ?? null,
          adminGroupName: comm.admin_group_name ?? null,
        });
      }
    }

    await groupsRepository.markConfigSnapshotRolledBack(params.tenantId, snap.id, params.actorName);

    await logService.record({
      tenantId: params.tenantId,
      category: 'ai_decision',
      severity: 'warn',
      targetName: snap.target_name,
      actorName: params.actorName,
      title: `Rollback de configuração aplicado para "${snap.target_name}" (${restoredCount} grupo(s) restaurado(s))`,
      actionTaken: 'ai_config_snapshot_rolled_back',
      details: { snapshotId: snap.id, restoredCount },
    });

    return { restoredCount, targetName: String(snap.target_name || 'Alvo') };
  }

  private extractAllowedPatch(raw: Record<string, any>): Record<string, any> {
    if (!raw || typeof raw !== 'object') {
      throw new ValidationError('Bloco de configuração inválido.');
    }
    const allowedTopKeys = new Set([
      'botEnabled',
      'commandsEnabled',
      'deleteCommandMessages',
      'aiEnabled',
      'aiTriggerMode',
      'aiKeywords',
      'aiCooldownSeconds',
      'aiCustomGroupPersona',
      'welcomeBannerEnabled',
      'presentationEnabled',
      'presentationMinutes',
      'presentationActionOnExpire',
      'pvWarningEnabled',
      'pvWarningMinutesBefore',
      'midwayReminderEnabled',
      'exemptVeteransFromCommunity',
      'requireIntroFields',
      'welcomeRequiredFields',
      'introCriteriaPrompt',
      'autoApproveJoinRequests',
      'antiLinkMode',
      'antiLinkPenalty',
      'antiFloodEnabled',
      'antiFloodMaxMessages',
      'antiFloodWindowSeconds',
      'antiToxicEnabled',
      'strikesEnabled',
      'maxStrikesBeforeKick',
      'antiRaidEnabled',
      'enforceGlobalBlacklist',
      'nightModeEnabled',
      'nightCloseTime',
      'nightOpenTime',
      'nightTimezone',
      'x9',
      'greeting',
      'autoSticker',
      'leveling',
      'economy',
      'fun',
      'templates',
    ]);
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (allowedTopKeys.has(k) && v !== undefined) {
        clean[k] = v;
      }
    }
    if (Object.keys(clean).length === 0) {
      throw new ValidationError('Selecione ao menos uma seção recomendada para aplicar.');
    }
    return clean;
  }
}

export const configAdvisorService = new ConfigAdvisorService();
