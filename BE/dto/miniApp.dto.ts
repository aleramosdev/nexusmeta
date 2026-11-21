import { z } from 'zod';
import { safeStringParam } from './common.dto.js';

export const miniAppTokenParamDto = z.object({
  token: safeStringParam(2500),
});

export const miniAppSessionQueryDto = z.object({
  token: safeStringParam(2500).optional(),
});

export const miniAppAdminActionBodyDto = z.object({
  token: safeStringParam(2500).optional(),
  action: z.enum([
    'open_group',
    'close_group',
    'toggle_bot',
    'toggle_ai',
    'toggle_night',
    'cycle_antilink',
    'toggle_captcha',
    'toggle_antiscam',
    'trigger_global_panic',
    'resolve_report',
  ]),
  value: z.boolean().optional(),
  reportCode: z.string().trim().max(40).optional(),
  reason: z.string().trim().max(300).optional(),
});

export const miniAppMemberActionBodyDto = z.object({
  token: safeStringParam(2500).optional(),
  action: z.enum(['submit_report']),
  reason: z.string().trim().min(3).max(600),
});
