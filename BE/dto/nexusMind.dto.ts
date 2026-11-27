import { z } from 'zod';
import { safeStringParam } from './common.dto.js';

export const nexusMindGroupQueryDto = z.object({
  groupJid: z.string().trim().max(180).optional(),
  limit: z.coerce.number().int().min(1).max(150).optional(),
});

export const createGroupMemoryBodyDto = z.object({
  groupJid: safeStringParam(180),
  memoryType: z.enum(['fact', 'slang', 'topic', 'vibe', 'rule', 'inside_joke']).default('fact'),
  contentKey: z.string().trim().min(2).max(150),
  contentValue: z.string().trim().min(2).max(1200),
  isPinned: z.boolean().optional().default(true),
});

export const pinGroupMemoryBodyDto = z.object({
  isPinned: z.boolean(),
});

export const createGroupMomentBodyDto = z.object({
  groupJid: safeStringParam(180),
  groupName: z.string().trim().max(240).optional(),
  momentType: z.enum(['quote', 'meme', 'milestone', 'funny', 'highlight']).optional().default('quote'),
  title: z.string().trim().min(2).max(175),
  quoteText: z.string().trim().min(2).max(1000),
  authorName: z.string().trim().max(160).optional(),
  memeTopText: z.string().trim().max(150).optional(),
  memeBottomText: z.string().trim().max(150).optional(),
});

export const generateGroupMemeBodyDto = z.object({
  groupJid: safeStringParam(180),
  groupName: z.string().trim().max(240).optional(),
  topic: z.string().trim().max(260).optional(),
  authorName: z.string().trim().max(140).optional(),
  renderSticker: z.boolean().optional().default(true),
});

export const simulateLocalBrainBodyDto = z.object({
  groupJid: safeStringParam(180),
  groupName: z.string().trim().max(240).optional(),
  senderJid: z.string().trim().max(180).optional(),
  senderName: z.string().trim().max(140).optional(),
  isSenderAdmin: z.boolean().optional().default(false),
  messageText: z.string().trim().min(1).max(2000),
});

export const ragImportUrlBodyDto = z.object({
  url: z.string().trim().url().max(2000),
  title: z.string().trim().max(175).optional(),
  groupJid: z.string().trim().max(180).nullable().optional(),
});

export const ragImportFileBodyDto = z.object({
  filename: z.string().trim().min(1).max(180),
  contentBase64: z.string().trim().min(4).max(8_000_000),
  groupJid: z.string().trim().max(180).nullable().optional(),
});

export const testVoiceTtsBodyDto = z.object({
  text: z.string().trim().min(2).max(600),
  provider: z
    .enum(['auto_natural', 'gemini_live', 'gemini_tts', 'auto_free', 'openai_tts', 'elevenlabs'])
    .optional()
    .default('auto_natural'),
  voiceName: z.string().trim().max(80).optional(),
  voiceStyle: z.enum(['natural', 'alegre', 'calma', 'profissional', 'misteriosa']).optional(),
});
