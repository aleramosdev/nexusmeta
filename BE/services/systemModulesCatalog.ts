import type { GroupConfig } from '../types/index.js';

export interface SystemModuleDefinition {
  id: string;
  name: string;
  category: 'seguranca' | 'ia_automacao' | 'engajamento' | 'economia' | 'entretenimento' | 'gestao';
  description: string;
  commandModuleKeys: string[];
  /** Extrai estado booleano atual do módulo dentro da configuração de um grupo */
  isEnabledInGroup: (cfg: GroupConfig) => boolean;
  /** Aplica ativação/desativação em cópia da configuração de um grupo */
  applyToGroupConfig: (cfg: GroupConfig, enabled: boolean) => GroupConfig;
  /** Restaura apenas os campos deste módulo em GroupConfig para o padrão de fábrica */
  resetGroupConfig: (cfg: GroupConfig, defaults: GroupConfig) => GroupConfig;
}

export interface SystemModulePreset {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  enabledModuleIds: string[];
  disabledModuleIds: string[];
}

export const SYSTEM_MODULES_CATALOG: SystemModuleDefinition[] = [
  {
    id: 'moderation_core',
    name: 'Moderação & Staff',
    category: 'seguranca',
    description: 'Banimento, expulsão, advertências (strikes), silenciamento (mute), staff e gestão de chat.',
    commandModuleKeys: ['moderation_core'],
    isEnabledInGroup: (c) => c.botEnabled && c.strikesEnabled,
    applyToGroupConfig: (c, en) => ({ ...c, strikesEnabled: en }),
    resetGroupConfig: (c, d) => ({
      ...c,
      strikesEnabled: d.strikesEnabled,
      maxStrikesBeforeKick: d.maxStrikesBeforeKick,
      strikeExpirationDays: d.strikeExpirationDays,
    }),
  },
  {
    id: 'anti_spam',
    name: 'Anti-Link, Anti-Flood & Blacklist',
    category: 'seguranca',
    description: 'Bloqueio de links, rajadas de mensagens, anti-raid e cumprimento da Lista Negra Universal.',
    commandModuleKeys: ['anti_spam'],
    isEnabledInGroup: (c) => c.antiLinkMode !== 'off' || c.antiFloodEnabled || c.antiRaidEnabled,
    applyToGroupConfig: (c, en) => ({
      ...c,
      antiLinkMode: en ? 'whatsapp_groups_only' : 'off',
      antiFloodEnabled: en,
      antiRaidEnabled: en,
      enforceGlobalBlacklist: en,
    }),
    resetGroupConfig: (c, d) => ({
      ...c,
      antiLinkMode: d.antiLinkMode,
      antiLinkPenalty: d.antiLinkPenalty,
      linkWhitelist: [...d.linkWhitelist],
      antiFloodEnabled: d.antiFloodEnabled,
      antiFloodMaxMessages: d.antiFloodMaxMessages,
      antiFloodWindowSeconds: d.antiFloodWindowSeconds,
      antiRaidEnabled: d.antiRaidEnabled,
      enforceGlobalBlacklist: d.enforceGlobalBlacklist,
    }),
  },
  {
    id: 'shield_media',
    name: 'Blindagem de Mídias, DDI & Roubo de Admin',
    category: 'seguranca',
    description: 'Filtro DDI internacional, figurinhas gigantes/Lottie, anti-chamadas, vCard e proteção de administradores.',
    commandModuleKeys: ['shield_media'],
    isEnabledInGroup: (c) =>
      Boolean(
        c.blockInternationalNumbers ||
          c.extraProtections?.antiPayment ||
          c.extraProtections?.antiAdminTheft ||
          c.extraProtections?.antiCall ||
          c.extraProtections?.antiGiantSticker
      ),
    applyToGroupConfig: (c, en) => ({
      ...c,
      blockInternationalNumbers: en ? c.blockInternationalNumbers : false,
      blockDocumentApk: en,
      extraProtections: {
        ...c.extraProtections,
        antiPayment: en,
        antiGiantSticker: en,
        antiRepeatSpam: en,
        antiCall: en,
        antiAdminTheft: en ? c.extraProtections.antiAdminTheft : false,
      },
    }),
    resetGroupConfig: (c, d) => ({
      ...c,
      blockInternationalNumbers: d.blockInternationalNumbers,
      blockedDdis: [...d.blockedDdis],
      blockAudio: d.blockAudio,
      blockVideo: d.blockVideo,
      blockSticker: d.blockSticker,
      blockDocumentApk: d.blockDocumentApk,
      extraProtections: { ...d.extraProtections },
    }),
  },
  {
    id: 'night_mode',
    name: 'Modo Noturno Programado',
    category: 'gestao',
    description: 'Fechamento e reabertura automática dos grupos conforme horário e fuso IANA.',
    commandModuleKeys: ['night_mode'],
    isEnabledInGroup: (c) => Boolean(c.nightModeEnabled),
    applyToGroupConfig: (c, en) => ({ ...c, nightModeEnabled: en }),
    resetGroupConfig: (c, d) => ({
      ...c,
      nightModeEnabled: d.nightModeEnabled,
      nightCloseTime: d.nightCloseTime,
      nightOpenTime: d.nightOpenTime,
      nightTimezone: d.nightTimezone,
    }),
  },
  {
    id: 'presentation',
    name: 'Boas-Vindas & Apresentação Obrigatória',
    category: 'engajamento',
    description: 'Recepção de novos membros no grupo, prazo de apresentação e triagem em Controle de Moderação.',
    commandModuleKeys: ['presentation'],
    isEnabledInGroup: (c) => Boolean(c.presentationEnabled || c.welcomeBannerEnabled),
    applyToGroupConfig: (c, en) => ({
      ...c,
      presentationEnabled: en,
      welcomeBannerEnabled: en,
      autoSendHistoryOnJoin: false,
    }),
    resetGroupConfig: (c, d) => ({
      ...c,
      welcomeBannerEnabled: d.welcomeBannerEnabled,
      presentationEnabled: d.presentationEnabled,
      presentationMinutes: d.presentationMinutes,
      presentationActionOnExpire: d.presentationActionOnExpire,
      pvWarningEnabled: d.pvWarningEnabled,
      midwayReminderEnabled: d.midwayReminderEnabled,
      autoSendHistoryOnJoin: false,
      historyMessagesCount: d.historyMessagesCount,
    }),
  },
  {
    id: 'ai_chat',
    name: 'IA Conversacional & Resumos',
    category: 'ia_automacao',
    description: 'Respostas naturais com Gemini BYOK, !perguntar, !resumir e auditoria de mídia com IA.',
    commandModuleKeys: ['ai_chat'],
    isEnabledInGroup: (c) => Boolean(c.aiEnabled),
    applyToGroupConfig: (c, en) => ({ ...c, aiEnabled: en }),
    resetGroupConfig: (c, d) => ({
      ...c,
      aiEnabled: d.aiEnabled,
      aiTriggerMode: d.aiTriggerMode,
      aiKeywords: [...d.aiKeywords],
      aiCooldownSeconds: d.aiCooldownSeconds,
      aiCustomGroupPersona: d.aiCustomGroupPersona,
    }),
  },
  {
    id: 'x9_audit',
    name: 'Modo X9 (Auditoria em Tempo Real)',
    category: 'seguranca',
    description: 'Revela mensagens apagadas/editadas, alterações de link e promoções/rebaixamentos no chat.',
    commandModuleKeys: ['x9_audit'],
    isEnabledInGroup: (c) => Boolean(c.x9?.enabled),
    applyToGroupConfig: (c, en) => ({ ...c, x9: { ...c.x9, enabled: en } }),
    resetGroupConfig: (c, d) => ({ ...c, x9: { ...d.x9 } }),
  },
  {
    id: 'greetings',
    name: 'Saudações Automáticas',
    category: 'ia_automacao',
    description: 'Respostas customizadas por período (Bom dia, Boa tarde e Boa noite) com cooldown.',
    commandModuleKeys: ['greetings'],
    isEnabledInGroup: (c) => Boolean(c.greeting?.enabled),
    applyToGroupConfig: (c, en) => ({ ...c, greeting: { ...c.greeting, enabled: en } }),
    resetGroupConfig: (c, d) => ({ ...c, greeting: { ...d.greeting } }),
  },
  {
    id: 'auto_response',
    name: 'Auto-Respostas & 51 Presets',
    category: 'ia_automacao',
    description: 'Regras automáticas por palavra-chave, correspondência exata ou presets inteligentes editáveis.',
    commandModuleKeys: ['auto_response'],
    isEnabledInGroup: (c) => Boolean(c.autoResponse?.enabled),
    applyToGroupConfig: (c, en) => ({ ...c, autoResponse: { ...c.autoResponse, enabled: en } }),
    resetGroupConfig: (c, d) => ({ ...c, autoResponse: { ...d.autoResponse } }),
  },
  {
    id: 'auto_sticker',
    name: 'Auto-Figurinha, Sticker-Cmd & Auto-Download',
    category: 'ia_automacao',
    description: 'Converte imagens em figurinha, associa figurinhas a comandos (!stickercmd) e baixa links.',
    commandModuleKeys: ['auto_sticker'],
    isEnabledInGroup: (c) => Boolean(c.autoSticker?.enabled || c.autoSticker?.stickerCommandsEnabled || c.autoDownload?.enabled),
    applyToGroupConfig: (c, en) => ({
      ...c,
      autoSticker: { ...c.autoSticker, enabled: en, stickerCommandsEnabled: en },
      autoDownload: { ...c.autoDownload, enabled: en },
    }),
    resetGroupConfig: (c, d) => ({
      ...c,
      autoSticker: { ...d.autoSticker },
      autoDownload: { ...d.autoDownload, platforms: [...d.autoDownload.platforms] },
    }),
  },
  {
    id: 'inactivity',
    name: 'Monitor de Inativos (Anti-Fantasmas)',
    category: 'gestao',
    description: 'Detecta membros silenciosos (!inativos) com remoção automática configurável.',
    commandModuleKeys: ['inactivity'],
    isEnabledInGroup: (c) => Boolean(c.inactivity?.enabled),
    applyToGroupConfig: (c, en) => ({ ...c, inactivity: { ...c.inactivity, enabled: en } }),
    resetGroupConfig: (c, d) => ({ ...c, inactivity: { ...d.inactivity } }),
  },
  {
    id: 'notes_afk',
    name: 'Notas Rápidas & Status AFK',
    category: 'gestao',
    description: 'Sistema de anotações salvas por título (!anotar, !nota) e aviso automático de ausência (!afk).',
    commandModuleKeys: ['notes_afk'],
    isEnabledInGroup: (c) => !(c.disabledModules || []).includes('notes_afk'),
    applyToGroupConfig: (c, en) => ({
      ...c,
      disabledModules: en
        ? (c.disabledModules || []).filter((id) => id !== 'notes_afk')
        : Array.from(new Set([...(c.disabledModules || []), 'notes_afk'])),
    }),
    resetGroupConfig: (c) => ({
      ...c,
      disabledModules: (c.disabledModules || []).filter((id) => id !== 'notes_afk'),
    }),
  },
  {
    id: 'leveling',
    name: 'Leveling XP & Patentes',
    category: 'engajamento',
    description: 'Progressão por participação no chat, recompensa em moeda e rankings diário/semanal.',
    commandModuleKeys: ['leveling'],
    isEnabledInGroup: (c) => Boolean(c.leveling?.enabled),
    applyToGroupConfig: (c, en) => ({ ...c, leveling: { ...c.leveling, enabled: en } }),
    resetGroupConfig: (c, d) => ({ ...c, leveling: { ...d.leveling } }),
  },
  {
    id: 'economy_core',
    name: 'Economia Gold, Banco, Empregos & Loja',
    category: 'economia',
    description: 'Moeda virtual customizável, !daily, !trabalhar, banco, transferências, assaltos e loja editável.',
    commandModuleKeys: ['economy_core'],
    isEnabledInGroup: (c) => Boolean(c.economy?.enabled),
    applyToGroupConfig: (c, en) => ({ ...c, economy: { ...c.economy, enabled: en } }),
    resetGroupConfig: (c, d) => ({
      ...c,
      economy: {
        ...d.economy,
        modules: { ...d.economy.modules },
        customShopItems: d.economy.customShopItems ? [...d.economy.customShopItems] : [],
      },
    }),
  },
  {
    id: 'economy_casino',
    name: 'Cassino & Apostas em Grupo',
    category: 'economia',
    description: 'Minijogos de apostas (!slot, !double, !aviator, !caixa, !corrida) integrados à carteira Gold.',
    commandModuleKeys: ['economy_casino'],
    isEnabledInGroup: (c) => Boolean(c.economy?.enabled && c.economy?.modules?.casino),
    applyToGroupConfig: (c, en) => ({
      ...c,
      economy: {
        ...c.economy,
        enabled: en ? true : c.economy.enabled,
        modules: { ...c.economy.modules, casino: en },
      },
    }),
    resetGroupConfig: (c, d) => ({
      ...c,
      economy: { ...c.economy, modules: { ...c.economy.modules, casino: d.economy.modules.casino } },
    }),
  },
  {
    id: 'economy_rpg',
    name: 'RPG, Mineração, Pesca, Fazenda & Arena',
    category: 'economia',
    description: 'Coleta, cultivo (!plantar/!colher/!fazenda), dungeons por andares e duelos PvP.',
    commandModuleKeys: ['economy_rpg'],
    isEnabledInGroup: (c) =>
      Boolean(c.economy?.enabled && (c.economy?.modules?.mining || c.economy?.modules?.farm || c.economy?.modules?.dungeon)),
    applyToGroupConfig: (c, en) => ({
      ...c,
      economy: {
        ...c.economy,
        enabled: en ? true : c.economy.enabled,
        modules: {
          ...c.economy.modules,
          mining: en,
          fishing: en,
          farm: en,
          rpg: en,
          arena: en,
          dungeon: en,
        },
      },
    }),
    resetGroupConfig: (c, d) => ({
      ...c,
      economy: {
        ...c.economy,
        modules: {
          ...c.economy.modules,
          mining: d.economy.modules.mining,
          fishing: d.economy.modules.fishing,
          farm: d.economy.modules.farm,
          rpg: d.economy.modules.rpg,
          arena: d.economy.modules.arena,
          dungeon: d.economy.modules.dungeon,
        },
      },
    }),
  },
  {
    id: 'fun_games',
    name: 'Jogos de Chat & Arcade (216 HTML5)',
    category: 'entretenimento',
    description: 'Forca, Termo, Gartic, Anagrama, Quiz, Roleta, Jokenpô e catálogo de 216 jogos HTML5 filtrável.',
    commandModuleKeys: ['fun_games'],
    isEnabledInGroup: (c) => Boolean(c.fun?.enabled && (c.fun?.chatGamesEnabled || c.fun?.html5GamesEnabled)),
    applyToGroupConfig: (c, en) => ({
      ...c,
      fun: {
        ...c.fun,
        enabled: en ? true : c.fun.enabled,
        chatGamesEnabled: en,
        html5GamesEnabled: en,
      },
    }),
    resetGroupConfig: (c, d) => ({
      ...c,
      fun: {
        ...c.fun,
        chatGamesEnabled: d.fun.chatGamesEnabled,
        html5GamesEnabled: d.fun.html5GamesEnabled,
        disabledGameSlugs: [],
      },
    }),
  },
  {
    id: 'fun_social',
    name: 'Social, Sorteios, Relacionamentos & Futebol',
    category: 'entretenimento',
    description: 'Sorteios (!sorteio), medidores, ficha aleatória, namoro/casamento e jogos de futebol.',
    commandModuleKeys: ['fun_social'],
    isEnabledInGroup: (c) =>
      Boolean(c.fun?.enabled && (c.fun?.rafflesEnabled || c.fun?.relationshipEnabled || c.fun?.metersEnabled || c.fun?.footballEnabled)),
    applyToGroupConfig: (c, en) => ({
      ...c,
      fun: {
        ...c.fun,
        enabled: en ? true : c.fun.enabled,
        rafflesEnabled: en,
        relationshipEnabled: en,
        metersEnabled: en,
        footballEnabled: en,
      },
    }),
    resetGroupConfig: (c, d) => ({
      ...c,
      fun: {
        ...c.fun,
        rafflesEnabled: d.fun.rafflesEnabled,
        relationshipEnabled: d.fun.relationshipEnabled,
        metersEnabled: d.fun.metersEnabled,
        footballEnabled: d.fun.footballEnabled,
      },
    }),
  },
  {
    id: 'group_rental',
    name: 'Licença & Aluguel de Grupos (PIX)',
    category: 'gestao',
    description: 'Controle comercial por grupo com vencimento mensal, dias de tolerância e cobrança PIX.',
    commandModuleKeys: ['group_rental'],
    isEnabledInGroup: (c) => Boolean(c.groupRental?.enabled),
    applyToGroupConfig: (c, en) => ({ ...c, groupRental: { ...c.groupRental, enabled: en } }),
    resetGroupConfig: (c, d) => ({ ...c, groupRental: { ...d.groupRental } }),
  },
];

export const SYSTEM_MODULE_PRESETS: SystemModulePreset[] = [
  {
    id: 'minimal_shield',
    name: 'Blindagem Minimalista (Corporativo / Avisos)',
    subtitle: 'Foco em segurança, apresentações limpas e IA sem jogos ou economia',
    description: 'Ativa Moderação, Anti-Spam, Blindagem, Apresentação, Noturno, Notas e IA. Desativa Economia, Cassino, RPG e Jogos.',
    enabledModuleIds: ['moderation_core', 'anti_spam', 'shield_media', 'night_mode', 'presentation', 'ai_chat', 'notes_afk'],
    disabledModuleIds: ['economy_core', 'economy_casino', 'economy_rpg', 'fun_games', 'fun_social', 'leveling', 'x9_audit'],
  },
  {
    id: 'engaged_community',
    name: 'Comunidade Engajada & Organizada',
    subtitle: 'Equilíbrio ideal para comunidades ativas com XP, sorteios e atendimento',
    description: 'Ativa Moderação, Segurança, IA, Apresentação, Saudações, Auto-Resposta, Notas, Leveling e Social/Sorteios.',
    enabledModuleIds: [
      'moderation_core',
      'anti_spam',
      'shield_media',
      'night_mode',
      'presentation',
      'ai_chat',
      'greetings',
      'auto_response',
      'notes_afk',
      'leveling',
      'fun_social',
    ],
    disabledModuleIds: ['economy_casino', 'economy_rpg'],
  },
  {
    id: 'gamer_rpg',
    name: 'Entretenimento, Economia Gold & RPG Total',
    subtitle: 'Experiência interativa completa para grupos de jogos e lazer',
    description: 'Ativa Economia Gold, Cassino, RPG, Jogos de Chat + 216 Arcade HTML5, Leveling, Auto-Figurinha e Moderação.',
    enabledModuleIds: [
      'moderation_core',
      'anti_spam',
      'ai_chat',
      'auto_sticker',
      'notes_afk',
      'leveling',
      'economy_core',
      'economy_casino',
      'economy_rpg',
      'fun_games',
      'fun_social',
    ],
    disabledModuleIds: ['night_mode', 'group_rental'],
  },
  {
    id: 'full_suite',
    name: 'Suite Completa Liberada',
    subtitle: 'Todos os módulos ativos simultaneamente para personalização manual',
    description: 'Ativa os 19 módulos funcionais e habilita todos os comandos correspondentes no workspace.',
    enabledModuleIds: SYSTEM_MODULES_CATALOG.map((m) => m.id),
    disabledModuleIds: [],
  },
];

export function findSystemModule(moduleId: string): SystemModuleDefinition | undefined {
  return SYSTEM_MODULES_CATALOG.find((m) => m.id === moduleId);
}
