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

export const pdfCatalogItemsQueryDto = z.object({
  q: z.string().trim().max(160).optional().default(''),
  page: z.coerce.number().int().min(1).max(500).optional().default(1),
  limit: z.coerce.number().int().min(5).max(100).optional().default(24),
});

export const sendPdfToGroupBodyDto = z.object({
  groupId: uuidStringDto,
  url: z.string().trim().url('Link do PDF inválido.').max(1500),
  title: z.string().trim().min(1).max(240),
  sourceLabel: z.string().trim().max(180).optional().default('Biblioteca NexusWA'),
});
