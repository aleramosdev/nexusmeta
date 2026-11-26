import { z } from 'zod';
import { safeStringParam, uuidStringDto } from './common.dto.js';

export const miniAppTokenParamDto = z.object({
  token: safeStringParam(2500),
});

export const miniAppSessionQueryDto = z.object({
  token: safeStringParam(2500).optional(),
});

export const miniAppIssueForGroupBodyDto = z.object({
  groupId: uuidStringDto,
  role: z.enum(['ADMIN', 'MEMBER']).optional().default('ADMIN'),
  expiresInSeconds: z.coerce.number().int().min(300).max(86400).optional(),
});

export const miniAppAdminActionBodyDto = z.object({
  token: safeStringParam(2500).optional(),
  action: z.enum([
    'open_group',
    'close_group',
    'toggle_bot',
    'toggle_ai',
    'set_ai_mode',
    'toggle_night',
    'cycle_antilink',
    'set_antilink',
    'toggle_antiflood',
    'toggle_antiraid',
    'toggle_captcha',
    'toggle_antiscam',
    'toggle_x9',
    'toggle_presentation',
    'toggle_autosticker',
    'toggle_nexusmind',
    'toggle_studies',
    'publish_study',
    'conclude_study',
    'toggle_emojigold',
    'toggle_pdf_assistant',
    'toggle_topic_redirect',
    'trigger_global_panic',
    'resolve_report',
    'dismiss_report',
    'approve_presentation',
    'exempt_presentation',
    'extend_presentation',
    'unmute_member',
    'send_announcement',
    'update_description',
    'get_invite_link',
    'rotate_invite_link',
    'search_pdfs',
    'send_pdf_to_group',
    'ask_ai',
  ]),
  value: z.boolean().optional(),
  mode: z.string().trim().max(40).optional(),
  reportCode: z.string().trim().max(40).optional(),
  memberId: z.string().trim().max(80).optional(),
  muteId: z.string().trim().max(80).optional(),
  memberJid: z.string().trim().max(120).optional(),
  minutes: z.coerce.number().int().min(15).max(4320).optional(),
  text: z.string().trim().max(2000).optional(),
  description: z.string().trim().max(2048).optional(),
  mentionAll: z.boolean().optional(),
  reason: z.string().trim().max(300).optional(),
  query: z.string().trim().max(240).optional(),
  pdfUrl: z.string().trim().max(1500).optional(),
  pdfTitle: z.string().trim().max(260).optional(),
  pdfSourceLabel: z.string().trim().max(160).optional(),
  prompt: z.string().trim().max(1200).optional(),
  postToGroup: z.boolean().optional(),
});

export const miniAppMemberActionBodyDto = z.object({
  token: safeStringParam(2500).optional(),
  action: z.enum(['submit_report', 'search_pdfs', 'send_pdf_to_group', 'ask_ai']),
  reason: z.string().trim().max(600).optional(),
  query: z.string().trim().max(240).optional(),
  pdfUrl: z.string().trim().max(1500).optional(),
  pdfTitle: z.string().trim().max(260).optional(),
  pdfSourceLabel: z.string().trim().max(160).optional(),
  prompt: z.string().trim().max(1200).optional(),
  postToGroup: z.boolean().optional(),
});
