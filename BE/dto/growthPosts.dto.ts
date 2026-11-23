import { z } from 'zod';
import { safeStringParam } from './common.dto.js';

export const shortCodeParamDto = z.object({
  code: z
    .string()
    .trim()
    .min(3)
    .max(32)
    .regex(/^[a-zA-Z0-9_-]+$/),
});

export const createTrackedLinkBodyDto = z.object({
  targetUrl: z.string().trim().url().max(2000),
  groupJid: z.string().trim().max(180).optional(),
  groupName: z.string().trim().max(240).optional(),
  postListId: z.string().trim().max(80).optional(),
  postItemId: z.string().trim().max(80).optional(),
  variantKey: z.enum(['A', 'B', 'C']).optional().default('A'),
});

export const createClonerRuleBodyDto = z.object({
  name: z.string().trim().min(2).max(160),
  sourceGroupJids: z.array(safeStringParam(180)).min(1).max(100),
  targetGroupJids: z.array(safeStringParam(180)).min(1).max(200),
  affiliateTags: z
    .object({
      amazonTag: z.string().trim().max(80).optional(),
      mercadoLivreTool: z.string().trim().max(80).optional(),
      mercadoLivreWord: z.string().trim().max(80).optional(),
      shopeeSubId: z.string().trim().max(80).optional(),
      magaluPartner: z.string().trim().max(80).optional(),
      utmSource: z.string().trim().max(80).optional(),
    })
    .optional()
    .default({}),
  rewriteWithAi: z.boolean().optional().default(false),
  postToStatus: z.boolean().optional().default(false),
  triggerKeywords: z.array(z.string().trim().min(1).max(60)).max(30).optional().default([]),
  minDelaySec: z.coerce.number().int().min(5).max(300).optional().default(15),
});

export const updateClonerRuleBodyDto = createClonerRuleBodyDto.partial().extend({
  isActive: z.boolean().optional(),
});

export const testRewriteOfferBodyDto = z.object({
  sampleText: z.string().trim().min(4).max(4000),
  affiliateTags: z.record(z.string(), z.string()).optional().default({}),
});

export const publishStatusBodyDto = z.object({
  text: z.string().trim().min(1).max(2000),
  imageBase64: z.string().max(8_000_000).optional(),
  backgroundColor: z.string().trim().max(20).optional(),
  instanceId: z.string().trim().max(80).optional(),
});
