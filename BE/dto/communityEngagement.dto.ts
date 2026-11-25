import { z } from 'zod';
import { safeStringParam, uuidStringDto } from './common.dto.js';

export const engagementGroupIdParamDto = z.object({
  groupId: uuidStringDto,
});

export const engagementSourceIdParamDto = z.object({
  id: uuidStringDto,
});

export const engagementClearMemberParamDto = z.object({
  groupId: uuidStringDto,
  memberJid: safeStringParam(180),
});

export const publishStudyBodyDto = z.object({
  overrideTheme: z.string().trim().max(180).optional(),
});

export const resetAutoEventsBodyDto = z.object({
  eventKey: z.enum(['emoji_gold', 'study', 'nexus_moment', 'rain']).optional(),
});

export const createPdfSourceBodyDto = z.object({
  scopeType: z.enum(['GLOBAL', 'COMMUNITY', 'GROUP']).default('GLOBAL'),
  scopeId: z.string().trim().max(120).nullable().optional(),
  title: z.string().trim().min(2).max(200),
  url: z.string().trim().url('Informe uma URL válida começando com http:// ou https://').max(1024),
  sourceKind: z.enum(['direct_pdf', 'directory_page']).default('direct_pdf'),
  tags: z.array(z.string().trim().max(60)).max(25).optional().default([]),
  isActive: z.boolean().optional().default(true),
});

export const updatePdfSourceBodyDto = z.object({
  scopeType: z.enum(['GLOBAL', 'COMMUNITY', 'GROUP']).optional(),
  scopeId: z.string().trim().max(120).nullable().optional(),
  title: z.string().trim().min(2).max(200).optional(),
  url: z.string().trim().url().max(1024).optional(),
  sourceKind: z.enum(['direct_pdf', 'directory_page']).optional(),
  tags: z.array(z.string().trim().max(60)).max(25).optional(),
  isActive: z.boolean().optional(),
});

export const testPdfSearchBodyDto = z.object({
  groupId: uuidStringDto.optional(),
  query: z.string().trim().min(2).max(160),
  allowWebSearch: z.boolean().optional().default(true),
});
