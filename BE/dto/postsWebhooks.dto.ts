import { z } from 'zod';
import { safeStringParam } from './common.dto.js';

export {
  analyzePostAiSchema,
  bulkImportSchema,
  createPostListSchema,
  generateGroupPromosSchema,
  generatePostAiSchema,
  reorderItemsSchema,
  runListSchema,
  updatePostItemSchema,
  updatePostListSchema,
  uploadPostMediaSchema,
  upsertPostItemSchema,
} from '../controllers/postsController.js';
export { upsertCredentialBodySchema } from '../controllers/credentialsController.js';
export { checkNumberSchema, sendTextSchema } from '../controllers/gatewayController.js';
export { createOutboundWebhookSchema } from '../controllers/webhooksController.js';
export { createWorkflowBodySchema } from '../controllers/workflowsController.js';

// === Posts Extra DTOs ===
export const listItemParamsDto = z.object({
  id: safeStringParam(80),
  itemId: safeStringParam(80),
});
export const mediaIdParamDto = z.object({ mediaId: safeStringParam(80) });
export const logIdParamDto = z.object({ logId: safeStringParam(80) });

export const fetchCommunityLinksBodyDto = z.object({
  liveFetch: z.boolean().optional(),
  instanceId: z.string().trim().max(80).optional(),
  communityIds: z.array(z.string().trim().max(80)).max(100).optional(),
  onlyWhereAdmin: z.boolean().optional(),
});

export const postLogsQueryDto = z.object({
  listId: z.string().trim().max(80).optional(),
  status: z.string().trim().max(40).optional(),
  groupJid: z.string().trim().max(180).optional(),
  limit: z.coerce.number().int().min(1).max(300).optional(),
});

export const postAnalyticsQueryDto = z.object({
  days: z.coerce.number().int().min(1).max(90).optional(),
});

// === Webhooks Extra DTOs ===
export const inboundEndpointParamDto = z.object({
  endpointKey: safeStringParam(120),
});

export const receiveInboundWebhookBodyDto = z.record(z.string(), z.unknown());

export const updateOutboundWebhookBodyDto = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  url: z.string().trim().url().max(1000).optional(),
  secret: z.string().trim().max(300).nullable().optional(),
  headers: z.record(z.string(), z.string()).optional(),
  events: z.array(z.string().trim().max(80)).max(50).optional(),
  retryCount: z.coerce.number().int().min(1).max(5).optional(),
  isActive: z.boolean().optional(),
});

export const createInboundWebhookBodyDto = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  targetAction: z.enum(['trigger_workflow', 'send_message', 'broadcast_admins']).optional(),
  targetWorkflowId: z.string().trim().max(80).nullable().optional(),
  targetGroupJid: z.string().trim().max(180).nullable().optional(),
});

export function toWebhookDeliveryDto(d: any) {
  const eventName = String(d.event_name || d.event_type || '');
  return {
    id: String(d.id),
    webhook_id: String(d.webhook_id || ''),
    webhook_name: d.webhook_name || null,
    event_name: eventName,
    event_type: eventName,
    target_url: String(d.target_url || ''),
    status_code: d.status_code !== undefined ? Number(d.status_code) : null,
    success: Boolean(d.success),
    attempt: Number(d.attempt || 1),
    response_excerpt: d.response_excerpt || (d.response_body ? String(d.response_body).slice(0, 300) : null),
    error_message: d.error_message || null,
    duration_ms: Number(d.duration_ms || 0),
    created_at: d.created_at || null,
  };
}

// === Workflows Extra DTOs ===
export const updateWorkflowBodyDto = z.object({
  name: z.string().trim().min(1).max(140).optional(),
  description: z.string().max(1000).nullable().optional(),
  triggerType: z.string().trim().max(80).optional(),
  triggerConfig: z.record(z.string(), z.unknown()).optional(),
  nodes: z.array(z.record(z.string(), z.unknown())).max(100).optional(),
  edges: z.array(z.record(z.string(), z.unknown())).max(200).optional(),
  isActive: z.boolean().optional(),
});

export const testWorkflowBodyDto = z.object({
  senderName: z.string().trim().max(140).optional(),
  senderPhone: z.string().trim().max(32).optional(),
  groupName: z.string().trim().max(180).optional(),
  groupJid: z.string().trim().max(180).optional(),
  text: z.string().max(4000).optional(),
  reason: z.string().max(400).optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
  dryRun: z.boolean().optional(),
});

export const workflowExecutionsQueryDto = z.object({
  workflowId: z.string().trim().max(80).optional(),
});

// === Credentials Extra DTOs ===
export const updateCredentialBodyDto = z.object({
  label: z.string().trim().max(120).optional(),
  apiKey: z.string().trim().min(1).max(500).optional(),
  isActive: z.boolean().optional(),
});

// === Logs DTOs ===
export const logsListQueryDto = z
  .object({
    allTenants: z.enum(['true', 'false']).optional(),
    category: z.string().trim().max(40).optional(),
    severity: z.string().trim().max(32).optional(),
    groupJid: z.string().trim().max(180).optional(),
    search: z.string().trim().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(500).optional(),
    offset: z.coerce.number().int().min(0).max(50_000).optional(),
  })
  .passthrough();

export const logsStreamQueryDto = z
  .object({
    token: z.string().trim().max(2000).optional(),
  })
  .passthrough();
