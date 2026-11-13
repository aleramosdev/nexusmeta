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

    welcomeBannerEnabled: true,
    presentationEnabled: false,
    presentationMinutes: 120,
    presentationActionOnExpire: 'kick',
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

    autoApproveJoinRequests: false,
    autoSendHistoryOnJoin: true,
    historyMessagesCount: 12,
    aiAnalyzeStickersAndImages: true,
    aiAnalyzeAudio: true,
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
