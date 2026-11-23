import { z } from 'zod';

export const analyticsDashboardQueryDto = z.object({
  days: z.coerce.number().int().min(1).max(90).optional().default(30),
  groupJid: z.string().trim().max(180).optional(),
});

export const sendWeeklyDigestBodyDto = z.object({
  targetGroupJid: z.string().trim().max(180).optional(),
});
