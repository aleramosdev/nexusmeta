import { z } from 'zod';
import { safeStringParam } from './common.dto.js';

export const vipPlanSlugParamDto = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9-]+$/i, 'Slug inválido.'),
});

export const createVipPlanBodyDto = z.object({
  name: z.string().trim().min(2).max(160),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9-]+$/i)
    .optional(),
  description: z.string().trim().max(1500).optional(),
  price: z.coerce.number().min(1).max(50_000),
  durationDays: z.coerce.number().int().min(1).max(3650).default(30),
  graceDays: z.coerce.number().int().min(0).max(30).default(2),
  targetGroupIds: z.array(safeStringParam(80)).min(1).max(50),
  autoApproveJoin: z.boolean().optional().default(true),
  exemptIntroCaptcha: z.boolean().optional().default(true),
  welcomeMessage: z.string().trim().max(2000).optional(),
});

export const updateVipPlanBodyDto = createVipPlanBodyDto.partial().extend({
  isActive: z.boolean().optional(),
});

export const listVipSubsQueryDto = z.object({
  status: z.enum(['ALL', 'PENDING', 'ACTIVE', 'EXPIRED', 'CANCELLED']).optional(),
  limit: z.coerce.number().int().min(1).max(300).optional(),
});

export const publicVipCheckoutBodyDto = z.object({
  memberName: z.string().trim().min(2).max(140),
  memberPhone: z.string().trim().min(8).max(30),
  memberEmail: z.string().trim().email().max(180).optional().or(z.literal('')),
});

export const manualVipActivateBodyDto = z.object({
  days: z.coerce.number().int().min(1).max(3650).optional(),
});

export const manualVipGrantBodyDto = z.object({
  vipPlanId: safeStringParam(80),
  memberName: z.string().trim().min(2).max(140),
  memberPhone: z.string().trim().min(8).max(30),
  days: z.coerce.number().int().min(1).max(3650).optional(),
});
