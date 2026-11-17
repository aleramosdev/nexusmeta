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
] as const;

export type GroupCopySection = (typeof GROUP_COPY_SECTION_KEYS)[number];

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
  ],
  intro: [
    'welcomeBannerEnabled',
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
  night: ['nightModeEnabled', 'nightCloseTime', 'nightOpenTime', 'nightTimezone'],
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
  ],
  templates: ['templates'],
  modules: [
    'x9',
    'greeting',
    'autoResponse',
    'autoSticker',
    'autoDownload',
    'inactivity',
    'leveling',
    'economy',
    'fun',
    'groupRental',
    'disabledCommandKeys',
    'disabledModules',
    'commandOverrides',
  ],
};

function cloneValue<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  return JSON.parse(JSON.stringify(value));
}

export function normalizeCopySections(rawSections?: unknown): GroupCopySection[] {
  if (!Array.isArray(rawSections) || rawSections.length === 0) {
    return [...GROUP_COPY_SECTION_KEYS];
  }
  const valid = new Set<GroupCopySection>();
  for (const item of rawSections) {
    const key = String(item || '').trim() as GroupCopySection;
    if ((GROUP_COPY_SECTION_KEYS as readonly string[]).includes(key)) {
      valid.add(key);
    }
  }
  return valid.size > 0 ? Array.from(valid) : [...GROUP_COPY_SECTION_KEYS];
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
