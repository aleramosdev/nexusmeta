import { z } from 'zod';
import { safeStringParam } from './common.dto.js';

export const createOmnichannelChannelBodyDto = z.object({
  platform: z.enum(['telegram', 'discord']),
  name: z.string().trim().min(2).max(160),
  botTokenOrWebhookUrl: z.string().trim().min(10).max(1500),
  defaultChatId: z.string().trim().max(180).optional(),
});

export const createOmnichannelBridgeBodyDto = z.object({
  name: z.string().trim().min(2).max(160),
  waGroupJid: safeStringParam(180),
  waGroupName: z.string().trim().max(240).optional(),
  remoteChannelId: safeStringParam(80),
  remoteChatId: safeStringParam(180),
  direction: z.enum(['wa_to_remote', 'remote_to_wa', 'bidirectional']).optional().default('bidirectional'),
  bridgeMedia: z.boolean().optional().default(true),
  bridgeStaffAlerts: z.boolean().optional().default(false),
});

export const toggleOmnichannelBridgeBodyDto = z.object({
  isActive: z.boolean(),
});

export const testOmnichannelSendBodyDto = z.object({
  channelId: safeStringParam(80),
  chatId: z.string().trim().max(180).optional(),
  text: z.string().trim().min(1).max(2000),
});

export const telegramInboundWebhookBodyDto = z.record(z.string(), z.unknown());
