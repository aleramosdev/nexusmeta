import { z } from 'zod';
import { safeStringParam } from './common.dto.js';

export const crmContactsQueryDto = z.object({
  stage: z.enum(['ALL', 'NEW', 'IN_PROGRESS', 'NEGOTIATING', 'VIP_CONVERTED', 'ARCHIVED']).optional(),
  search: z.string().trim().max(160).optional(),
  limit: z.coerce.number().int().min(1).max(300).optional(),
});

export const createCrmContactBodyDto = z.object({
  phone: z.string().trim().min(8).max(32),
  name: z.string().trim().min(1).max(160),
  stage: z.enum(['NEW', 'IN_PROGRESS', 'NEGOTIATING', 'VIP_CONVERTED', 'ARCHIVED']).optional().default('NEW'),
  tags: z.array(z.string().trim().min(1).max(40)).max(15).optional().default([]),
  notes: z.string().max(4000).optional(),
});

export const updateCrmContactBodyDto = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  stage: z.enum(['NEW', 'IN_PROGRESS', 'NEGOTIATING', 'VIP_CONVERTED', 'ARCHIVED']).optional(),
  assignedUserId: z.string().trim().max(80).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(15).optional(),
  notes: z.string().max(4000).optional(),
  lifetimeValue: z.coerce.number().min(0).max(10_000_000).optional(),
});

export const crmHandoffBodyDto = z.object({
  pauseMinutes: z.coerce.number().int().min(0).max(1440),
});

export const crmSendMessageBodyDto = z.object({
  text: z.string().trim().min(1).max(6000),
  pauseAiMinutes: z.coerce.number().int().min(0).max(1440).optional().default(30),
});

export const createQuickReplyBodyDto = z.object({
  shortcut: safeStringParam(50),
  title: z.string().trim().min(2).max(140),
  messageText: z.string().trim().min(1).max(4000),
  category: z.string().trim().max(60).optional().default('geral'),
});
