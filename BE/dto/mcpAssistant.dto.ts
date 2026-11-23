import { z } from 'zod';
import { safeStringParam } from './common.dto.js';

const targetScopeSchema = z
  .enum([
    'all_admin_groups',
    'links_groups',
    'community',
    'selected_groups',
    'all_admin',
    'links_promo',
    'selected',
  ])
  .optional()
  .default('all_admin_groups')
  .transform((val): 'all_admin_groups' | 'links_groups' | 'community' | 'selected_groups' => {
    if (val === 'all_admin') return 'all_admin_groups';
    if (val === 'links_promo') return 'links_groups';
    if (val === 'selected') return 'selected_groups';
    return val;
  });

export const mcpExecuteToolBodyDto = z.object({
  serverId: safeStringParam(80),
  toolName: safeStringParam(120),
  arguments: z.record(z.string(), z.unknown()).optional(),
  args: z.record(z.string(), z.unknown()).optional(),
});

export const mcpAssistedPlanBodyDto = z.object({
  blueprintId: z.string().trim().max(80).optional(),
  goalText: z.string().trim().max(1500).optional(),
  targetScope: targetScopeSchema,
  communityId: z.string().trim().max(80).optional(),
  groupIds: z.array(safeStringParam(80)).max(200).optional(),
  targetGroupIds: z.array(safeStringParam(80)).max(200).optional(),
});

export const mcpAssistedExecuteBodyDto = z.object({
  blueprintId: z.string().trim().max(80).optional(),
  goalText: z.string().trim().max(1500).optional(),
  targetScope: targetScopeSchema,
  communityId: z.string().trim().max(80).optional(),
  groupIds: z.array(safeStringParam(80)).max(200).optional(),
  targetGroupIds: z.array(safeStringParam(80)).max(200).optional(),
  applyConfigPatch: z.record(z.string(), z.unknown()).optional(),
  applyGlobalPatch: z.record(z.string(), z.unknown()).optional(),
});
