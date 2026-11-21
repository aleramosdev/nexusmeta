import { z } from 'zod';
import { safeStringParam } from './common.dto.js';

export const mcpExecuteToolBodyDto = z.object({
  serverId: safeStringParam(80),
  toolName: safeStringParam(120),
  arguments: z.record(z.string(), z.unknown()).optional().default({}),
});

export const mcpAssistedPlanBodyDto = z.object({
  blueprintId: z.string().trim().max(80).optional(),
  goalText: z.string().trim().max(1500).optional(),
  targetScope: z.enum(['all_admin_groups', 'links_groups', 'community', 'selected_groups']).optional().default('all_admin_groups'),
  communityId: z.string().trim().max(80).optional(),
  groupIds: z.array(safeStringParam(80)).max(200).optional(),
});

export const mcpAssistedExecuteBodyDto = z.object({
  blueprintId: z.string().trim().max(80).optional(),
  goalText: z.string().trim().max(1500).optional(),
  targetScope: z.enum(['all_admin_groups', 'links_groups', 'community', 'selected_groups']).optional().default('all_admin_groups'),
  communityId: z.string().trim().max(80).optional(),
  groupIds: z.array(safeStringParam(80)).max(200).optional(),
  applyConfigPatch: z.record(z.string(), z.unknown()).optional(),
  applyGlobalPatch: z.record(z.string(), z.unknown()).optional(),
});
