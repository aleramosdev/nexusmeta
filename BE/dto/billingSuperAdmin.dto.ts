import { z } from 'zod';
import { safeStringParam } from './common.dto.js';

// === Billing Request DTOs ===
export const billingPaymentIdParamDto = z.object({ id: safeStringParam(128) });

export const billingProrataQueryDto = z.object({
  planId: safeStringParam(80),
});

export const billingSwitchPlanBodyDto = z.object({
  planId: safeStringParam(80),
});

export const billingPixCheckoutBodyDto = z.object({
  planId: safeStringParam(80).optional(),
  payerEmail: z.string().trim().email().max(180).optional().or(z.literal('')),
  payerName: z.string().trim().max(140).optional(),
  payerCpf: z.string().trim().max(20).optional(),
});

export const billingCardCheckoutBodyDto = z.object({
  planId: safeStringParam(80).optional(),
  cardTokenId: safeStringParam(300),
  paymentMethodId: z.string().trim().max(64).optional(),
  issuerId: z.string().trim().max(64).optional(),
  payerEmail: z.string().trim().email().max(180).optional().or(z.literal('')),
  cardholderName: z.string().trim().max(140).optional(),
  identificationType: z.string().trim().max(20).optional(),
  identificationNumber: z.string().trim().max(30).optional(),
  lastFourDigits: z.string().trim().max(4).optional(),
});

export const billingGatewayPlanBodyDto = z.object({
  planId: safeStringParam(80).optional(),
  paymentToken: z.string().trim().max(8000).optional(),
  token: z.string().trim().max(8000).optional(),
});

export const billingPayPalCaptureBodyDto = z.object({
  orderId: safeStringParam(180),
  planId: z.string().trim().max(80).optional(),
});

export const billingCancelSubBodyDto = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const externalPaymentWebhookQueryDto = z
  .object({
    topic: z.string().trim().max(80).optional(),
    id: z.string().trim().max(120).optional(),
    'data.id': z.string().trim().max(120).optional(),
  })
  .passthrough();

export const externalPaymentWebhookBodyDto = z
  .object({
    type: z.string().trim().max(80).optional(),
    topic: z.string().trim().max(80).optional(),
    action: z.string().trim().max(120).optional(),
    event_type: z.string().trim().max(120).optional(),
    data: z.record(z.string(), z.unknown()).optional(),
    resource: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();

// === SuperAdmin Request DTOs ===
export { createTenantBodySchema, grantDaysBodySchema } from '../controllers/superAdminController.js';

export const updateTenantBodyDto = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  planId: z.string().trim().max(80).optional(),
  subscriptionStatus: z.enum(['TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CANCELLED']).optional(),
  trialDays: z.coerce.number().int().min(1).max(365).optional(),
  autoRenew: z.boolean().optional(),
  billingDueDay: z.union([z.coerce.number().int().min(1).max(31), z.literal(''), z.null()]).optional(),
  paymentGateway: z.string().trim().max(40).optional(),
  billingNotes: z.string().trim().max(2000).nullable().optional(),
  newPassword: z.string().min(6).max(120).optional().or(z.literal('')),
  ownerName: z.string().trim().max(160).nullable().optional(),
  ownerEmail: z.string().trim().email().max(180).nullable().optional().or(z.literal('')),
  ownerSecondaryEmail: z.string().trim().email().max(180).nullable().optional().or(z.literal('')),
  ownerUsername: z.string().trim().min(2).max(80).nullable().optional(),
  ownerPhone: z.string().trim().max(32).nullable().optional(),
  ownerPhone2: z.string().trim().max(32).nullable().optional(),
  ownerCpf: z.string().trim().max(24).nullable().optional(),
  ownerRg: z.string().trim().max(32).nullable().optional(),
  ownerAddressStreet: z.string().trim().max(180).nullable().optional(),
  ownerAddressNumber: z.string().trim().max(32).nullable().optional(),
  ownerAddressComplement: z.string().trim().max(120).nullable().optional(),
  ownerAddressNeighborhood: z.string().trim().max(120).nullable().optional(),
  ownerAddressCity: z.string().trim().max(120).nullable().optional(),
  ownerAddressState: z.string().trim().max(10).nullable().optional(),
  ownerAddressZip: z.string().trim().max(20).nullable().optional(),
  ownerNotes: z.string().trim().max(2000).nullable().optional(),
  ownerActive: z.boolean().optional(),
});

export const grantDaysLegacyDto = z.object({
  days: z.coerce.number().int().min(1).max(3650).optional().default(7),
  mode: z.enum(['trial', 'active']).optional(),
});

export const updateUserBySuperAdminBodyDto = z.object({
  isActive: z.boolean().optional(),
  newPassword: z.string().min(6).max(120).optional().or(z.literal('')),
  role: z.enum(['SUPER_ADMIN', 'TENANT_OWNER', 'TENANT_MODERATOR', 'TENANT_OPERATOR']).optional(),
  name: z.string().trim().max(160).optional(),
  email: z.string().trim().email().max(180).optional(),
  phone: z.string().trim().max(32).nullable().optional(),
});

export const createPlanBodyDto = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().max(80).optional(),
  description: z.string().trim().max(500).optional(),
  priceMonthly: z.coerce.number().min(0).max(999_999),
  defaultTrialDays: z.coerce.number().int().min(1).max(30).optional(),
  maxChips: z.coerce.number().int().min(1).max(1000),
  maxGroups: z.coerce.number().int().min(1).max(100_000),
  maxCommunities: z.coerce.number().int().min(0).max(10_000).optional(),
  aiMonthlyLimit: z.coerce.number().int().min(0).max(10_000_000).optional(),
  allowGlobalAiKey: z.boolean().optional(),
  features: z.array(z.string().trim().max(160)).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.coerce.number().int().min(0).max(10_000).optional(),
});

export const updatePlanBodyDto = createPlanBodyDto.partial();

// === Response DTO Mappers ===
export function toSuperAdminPaymentDto(p: any) {
  return {
    id: String(p.id),
    tenantId: p.tenant_id ? String(p.tenant_id) : null,
    tenantName: p.tenant_name || null,
    planId: p.plan_id ? String(p.plan_id) : null,
    planName: p.plan_name || null,
    gateway: String(p.payment_gateway || p.gateway || 'mercadopago'),
    paymentMethod: String(p.payment_method || 'pix'),
    amount: Number(p.amount || 0),
    status: String(p.status || 'pending'),
    paidAt: p.paid_at || null,
    createdAt: p.created_at || null,
  };
}
