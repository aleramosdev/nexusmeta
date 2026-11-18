import { z } from 'zod';

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const safeStringParam = (maxLen = 160) => z.string().trim().min(1).max(maxLen);
export const uuidStringDto = z.string().trim().regex(UUID_REGEX, 'Identificador UUID inválido.');

export const idParamDto = z.object({ id: safeStringParam(160) });
export const uuidIdParamDto = z.object({ id: uuidStringDto });
export const groupJidParamDto = z.object({ groupJid: safeStringParam(180) });
export const memberIdParamDto = z.object({ memberId: safeStringParam(160) });

export const emptyQueryDto = z.object({}).passthrough();
export const emptyBodyDto = z.object({}).passthrough();

export const paginationQueryDto = z
  .object({
    limit: z.coerce.number().int().min(1).max(500).optional(),
    offset: z.coerce.number().int().min(0).max(50000).optional(),
    search: z.string().trim().max(200).optional(),
  })
  .passthrough();

export function createParamDto(key: string, maxLen = 160) {
  return z.object({ [key]: safeStringParam(maxLen) });
}
