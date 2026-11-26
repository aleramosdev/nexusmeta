import { z } from 'zod';
import { safeStringParam } from './common.dto.js';

export {
  applyRecommendedConfigBodySchema,
  discoverModelsBodySchema,
  knowledgeBodySchema,
  playgroundBodySchema,
  recommendConfigBodySchema,
  replaceAiRoutesBodySchema,
  testAiRouteBodySchema,
} from '../controllers/aiController.js';
export {
  bulkActionBodySchema,
  bulkPrefixBodySchema,
  createCommandBodySchema,
  importCommandsBodySchema,
} from '../controllers/commandsController.js';
export {
  applyPresetSchema,
  bulkTemplatesSchema,
  toggleModuleSchema,
  updatePresetAutoRespSchema,
} from '../controllers/modulesController.js';
export {
  extendPresentationBodySchema,
  forwardPresentationAdminsSchema,
  holdPresentationBodySchema,
  rejectPresentationBodySchema,
} from '../controllers/presentationsController.js';
export {
  createAutoResponseSchema,
  createMuteSchema,
  createNoteSchema,
  updateAutoResponseSchema,
  updateMuteSchema,
  updateNoteSchema,
  updateStickerCmdSchema,
} from '../controllers/groupModulesController.js';

// === AI Extra DTOs ===
export const updateAiConfigBodyDto = z.object({
  geminiApiKey: z.string().max(400).nullable().optional(),
  aiName: z.string().trim().min(1).max(80).optional(),
  aiRoleTitle: z.string().trim().max(120).optional(),
  aiTemperature: z.coerce.number().min(0).max(2).optional(),
  aiAutoAnalyzeMedia: z.boolean().optional(),
  aiSystemPrompt: z.string().max(20_000).optional(),
  aiKnowledgeBase: z.string().max(60_000).optional(),
  aiPersonality: z.string().trim().max(80).optional(),
  aiSplitMessages: z.boolean().optional(),
  aiTypingSimulation: z.boolean().optional(),
  aiCustomization: z.record(z.string(), z.unknown()).optional(),
});

export const generateAvatarBodyDto = z.object({
  aiName: z.string().trim().max(80).optional(),
  appearanceDescription: z.string().trim().max(2000).optional(),
  imageEngine: z.string().trim().max(64).optional(),
  visualStyle: z.string().trim().max(64).optional(),
  framing: z.string().trim().max(40).optional(),
  lighting: z.string().trim().max(40).optional(),
  background: z.string().trim().max(40).optional(),
  negativePrompt: z.string().trim().max(600).optional(),
  useAvatarReference: z.boolean().optional(),
  referenceImageDataUrl: z.string().max(5_000_000).nullable().optional(),
});

export const enhanceAvatarDescriptionBodyDto = z.object({
  aiName: z.string().trim().max(80).optional(),
  aiRoleTitle: z.string().trim().max(120).optional(),
  appearanceDescription: z.string().trim().max(2000).optional(),
  visualStyle: z.string().trim().max(64).optional(),
});

export const applyAvatarWhatsappBodyDto = z.object({
  avatarDataUrl: z.string().max(5_000_000).optional(),
  instanceId: z.string().trim().max(80).optional(),
});

export const generateStickersBodyDto = z.object({
  aiName: z.string().trim().max(80).optional(),
  avatarDataUrl: z.string().max(5_000_000).nullable().optional(),
  appearanceDescription: z.string().trim().max(2000).optional(),
  stickerMode: z.string().trim().max(64).optional(),
  layoutStyle: z.string().trim().max(64).optional(),
  packName: z.string().trim().max(80).optional(),
  authorName: z.string().trim().max(80).optional(),
});

export const generateCustomStickerBodyDto = generateStickersBodyDto.extend({
  expression: z.string().trim().max(64).optional(),
  customTag: z.string().trim().max(64).optional(),
  audioMode: z.enum(['none', 'tts', 'upload']).optional(),
  audioText: z.string().trim().max(260).optional(),
  audioFilter: z.enum(['normal', 'esquilo', 'grave', 'robo', 'rapido', 'lento']).optional(),
  audioDataUrl: z.string().max(3_500_000).nullable().optional(),
});

export const sendStudioStickerBodyDto = z.object({
  groupJid: z.string().trim().min(5).max(160),
  stickerId: z.string().trim().min(1).max(80),
  includeAudio: z.boolean().optional(),
});

export const aiUsageBreakdownQueryDto = z.object({
  days: z.coerce.number().int().min(1).max(90).optional(),
});

export const updateKnowledgeBodyDto = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  content: z.string().trim().min(1).max(50_000).optional(),
  groupJid: z.string().trim().max(160).nullable().optional(),
  isActive: z.boolean().optional(),
});

export const configSnapshotsQueryDto = z.object({
  targetType: z.enum(['group', 'community']).optional(),
  targetId: z.string().trim().max(120).optional(),
});

export const aiCatalogQueryDto = z.object({
  tier: z.enum(['free', 'paid']).optional(),
  provider: z.string().trim().max(64).optional(),
});

// === Commands Extra DTOs ===
export const commandKeyParamDto = z.object({
  commandKey: safeStringParam(80),
});

export const updateCommandBodyDto = z.object({
  commandKey: z.string().trim().max(80).optional(),
  triggerName: z.string().trim().min(1).max(120).optional(),
  aliases: z.union([z.array(z.string()), z.string()]).optional(),
  prefix: z.enum(['!', '/', '.', '#']).optional(),
  permission: z.enum(['ALL', 'ADMINS', 'OWNER']).optional(),
  isEnabled: z.boolean().optional(),
  deleteTriggerMsg: z.boolean().optional(),
  description: z.string().max(400).optional(),
  customReply: z.string().max(4000).nullable().optional(),
  category: z.string().max(60).optional(),
  moduleKey: z.string().max(60).optional(),
  triggerMode: z.enum(['PREFIX', 'KEYWORD', 'REGEX']).optional(),
  cooldownSeconds: z.coerce.number().int().min(0).max(86400).optional(),
  autoDeleteReplySec: z.coerce.number().int().min(0).max(3600).optional(),
  requiresBotAdmin: z.boolean().optional(),
});

// === Modules Extra DTOs ===
export const moduleIdParamDto = z.object({ moduleId: safeStringParam(64) });
export const presetIdParamDto = z.object({ presetId: safeStringParam(80) });
export const resetModuleBodyDto = z.object({
  applyToGroups: z.boolean().optional(),
});

// === Presentations Extra DTOs ===
export const presentationsListQueryDto = z.object({
  status: z.string().trim().max(32).optional(),
  groupJid: z.string().trim().max(180).optional(),
  communityId: z.string().trim().max(80).optional(),
  search: z.string().trim().max(200).optional(),
});

// === Group Modules Extra Params ===
export const publicGameSlugParamDto = z.object({ slug: safeStringParam(120) });
export const groupAutoRespParamsDto = z.object({
  groupJid: safeStringParam(180),
  id: safeStringParam(80),
});
export const groupMuteParamsDto = z.object({
  groupJid: safeStringParam(180),
  memberJid: safeStringParam(180),
});
export const groupNoteParamsDto = z.object({
  groupJid: safeStringParam(180),
  title: safeStringParam(160),
});
