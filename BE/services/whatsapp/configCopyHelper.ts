import type { GroupConfig } from '../../types/index.js';
import { mergeGroupConfig } from './groupHelper.js';

export const GROUP_COPY_SECTION_KEYS = [
  'ops',
  'intro',
  'night',
  'shield',
  'ai',
  'templates',
  'modules',
  'miniapp',
  'stickers',
  'captcha_scam',
  'description_rules',
] as const;

export type GroupCopySection = (typeof GROUP_COPY_SECTION_KEYS)[number];

export const GROUP_COPY_SECTION_LABELS: Record<GroupCopySection, string> = {
  ops: 'Operação, Links & Categoria',
  intro: 'Apresentação & Boas-Vindas',
  night: 'Modo Noturno & Avisos',
  shield: 'Blindagem & Anti-Link',
  ai: 'IA Conversacional & Persona Dual',
  templates: 'Templates de Mensagens',
  modules: 'X9, Gold, Estudos, PDFs, Jogos & Tópico',
  miniapp: 'Mini-App !menu (Membro/Admin)',
  stickers: 'Estúdio & Modelos de Figurinha',
  captcha_scam: 'Captcha Anti-Bot & Anti-Scam',
  description_rules: 'Descrição & Regras do Grupo',
};

const SECTION_FIELDS: Record<GroupCopySection, Array<keyof GroupConfig>> = {
  ops: [
    'botEnabled',
    'commandsEnabled',
    'deleteCommandMessages',
    'autoApproveJoinRequests',
    'autoSendHistoryOnJoin',
    'historyMessagesCount',
    'inviteAutoRotateHours',
    'inviteAutoRevokeOnLeak',
    'groupCategory',
    'customTags',
    'staffNotifications',
  ],
  intro: [
    'welcomeBannerEnabled',
    'welcomeCard',
    'presentationEnabled',
    'presentationMinutes',
    'presentationActionOnExpire',
    'presentationEvalMode',
    'pvWarningMinutesBefore',
    'pvWarningEnabled',
    'midwayReminderEnabled',
    'exemptVeteransFromCommunity',
    'requireIntroFields',
    'welcomeRequiredFields',
    'introCriteriaPrompt',
    'allowMediaPresentation',
    'reactOnApproved',
    'approvedEmoji',
  ],
  night: ['nightModeEnabled', 'nightCloseTime', 'nightOpenTime', 'nightTimezone', 'nightPreWarningMinutes'],
  shield: [
    'antiLinkMode',
    'antiLinkPenalty',
    'linkWhitelist',
    'antiFloodEnabled',
    'antiFloodMaxMessages',
    'antiFloodWindowSeconds',
    'antiStickerFloodEnabled',
    'blockFrequentForwards',
    'blockHiddenMentions',
    'blockImage',
    'blockAudio',
    'blockVideo',
    'blockSticker',
    'blockDocumentApk',
    'blockVcard',
    'blockLocation',
    'antiToxicEnabled',
    'bannedWords',
    'strikesEnabled',
    'maxStrikesBeforeKick',
    'strikeExpirationDays',
    'antiRaidEnabled',
    'antiRaidMaxJoins',
    'antiRaidWindowSeconds',
    'enforceGlobalBlacklist',
    'blockInternationalNumbers',
    'blockedDdis',
    'extraProtections',
  ],
  ai: [
    'aiEnabled',
    'aiTriggerMode',
    'aiKeywords',
    'aiCooldownSeconds',
    'aiCustomGroupPersona',
    'aiAnalyzeStickersAndImages',
    'aiAnalyzeAudio',
    'audioSecurityMode',
    'quarantineUncertainMedia',
    'aiBehavior',
    'dailySummary',
  ],
  templates: ['templates', 'customBotTexts'],
  modules: [
    'x9',
    'greeting',
    'autoResponse',
    'autoDownload',
    'inactivity',
    'leveling',
    'economy',
    'fun',
    'groupRental',
    'studies',
    'pdfAssistant',
    'topicRedirect',
    'disabledCommandKeys',
    'disabledModules',
    'commandOverrides',
    'cooldownsConfig',
  ],
  miniapp: ['miniApp'],
  stickers: ['autoSticker', 'stickerStyleDefault', 'allowAiStickerCommandsForMembers'],
  captcha_scam: ['entryCaptcha', 'antiScam'],
  description_rules: [],
};

function cloneValue<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  return JSON.parse(JSON.stringify(value));
}

export function normalizeCopySections(rawSections?: unknown): GroupCopySection[] {
  if (!Array.isArray(rawSections) || rawSections.length === 0) {
    return ['ops', 'intro', 'night', 'shield', 'ai', 'templates', 'modules', 'miniapp', 'stickers', 'captcha_scam'];
  }
  const valid = new Set<GroupCopySection>();
  for (const item of rawSections) {
    const key = String(item || '').trim() as GroupCopySection;
    if ((GROUP_COPY_SECTION_KEYS as readonly string[]).includes(key)) {
      valid.add(key);
    }
  }
  return valid.size > 0 ? Array.from(valid) : ['ops', 'intro', 'night', 'shield', 'ai', 'templates', 'modules'];
}

export function pickGroupConfigSections(
  sourceRawConfig: unknown,
  sections?: GroupCopySection[]
): Partial<GroupConfig> {
  const normalizedSource = mergeGroupConfig(sourceRawConfig);
  const selectedSections = normalizeCopySections(sections);
  const patch: Partial<GroupConfig> = {};

  for (const section of selectedSections) {
    for (const field of SECTION_FIELDS[section]) {
      (patch as any)[field] = cloneValue(normalizedSource[field]);
    }
  }

  return patch;
}

export function applyGroupConfigPatch(targetRawConfig: unknown, patch: Partial<GroupConfig>): GroupConfig {
  const normalizedTarget = mergeGroupConfig(targetRawConfig);
  const merged = {
    ...normalizedTarget,
    ...cloneValue(patch),
  };
  return mergeGroupConfig(merged);
}

export interface GroupCopyDiffEntry {
  section: GroupCopySection;
  sectionLabel: string;
  field: string;
  beforePreview: string;
  afterPreview: string;
}

function summarizeValue(val: unknown): string {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'boolean') return val ? 'Ativo' : 'Desativado';
  if (typeof val === 'number') return String(val);
  if (typeof val === 'string') return val.length > 60 ? `${val.slice(0, 57)}...` : val || '(vazio)';
  if (Array.isArray(val)) return `[${val.length} item(ns)]`;
  if (typeof val === 'object') {
    const entries = Object.entries(val as Record<string, any>)
      .slice(0, 4)
      .map(([k, v]) => `${k}:${typeof v === 'boolean' ? (v ? 'on' : 'off') : typeof v === 'object' ? '...' : String(v)}`);
    return `{ ${entries.join(', ')} }`;
  }
  return String(val);
}

export function computeGroupCopyDiffPreview(
  sourceRawConfig: unknown,
  targetRawConfig: unknown,
  sections?: GroupCopySection[]
): GroupCopyDiffEntry[] {
  const source = mergeGroupConfig(sourceRawConfig);
  const target = mergeGroupConfig(targetRawConfig);
  const selected = normalizeCopySections(sections);
  const diffs: GroupCopyDiffEntry[] = [];

  for (const section of selected) {
    for (const field of SECTION_FIELDS[section]) {
      const a = source[field];
      const b = target[field];
      if (JSON.stringify(a) !== JSON.stringify(b)) {
        diffs.push({
          section,
          sectionLabel: GROUP_COPY_SECTION_LABELS[section],
          field: String(field),
          beforePreview: summarizeValue(b),
          afterPreview: summarizeValue(a),
        });
      }
    }
  }

  return diffs;
}

export function adaptDescriptionForTargetGroup(params: {
  sourceDescription: string;
  sourceGroupName: string;
  targetGroupName: string;
  targetCommunityName?: string | null;
}): string {
  let text = String(params.sourceDescription || '').trim();
  if (!text) return '';
  if (params.sourceGroupName && params.targetGroupName && params.sourceGroupName !== params.targetGroupName) {
    const escaped = params.sourceGroupName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(escaped, 'gi'), params.targetGroupName);
  }
  text = text
    .replace(/\{grupo\}/gi, params.targetGroupName)
    .replace(/\{comunidade\}/gi, params.targetCommunityName || params.targetGroupName);
  return text;
}
