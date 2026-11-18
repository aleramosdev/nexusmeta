import { tenantRepository } from '../repositories/tenantRepository.js';
import {
  DEFAULT_AI_KNOWLEDGE_BASE,
  DEFAULT_AI_SYSTEM_PROMPT,
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_TEMPLATES,
} from '../config/defaults.js';
import { env } from '../config/env.js';
import { cryptoService } from './security/cryptoService.js';
import type { Plan, Tenant, TenantGlobalSettings } from '../types/index.js';

export function mapPlanRow(row: any): Plan {
  let features: string[] = [];
  try {
    features = JSON.parse(row.features_json || '[]');
  } catch {}
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description || '',
    priceMonthly: Number(row.price_monthly || 0),
    currency: row.currency || 'BRL',
    defaultTrialDays: Number(row.default_trial_days || 7),
    maxChips: Number(row.max_chips || 1),
    maxGroups: Number(row.max_groups || 10),
    maxCommunities: Number(row.max_communities || 2),
    aiMonthlyLimit: Number(row.ai_monthly_limit || 500),
    allowGlobalAiKey: Boolean(row.allow_global_ai_key),
    features,
    isActive: Boolean(row.is_active),
    sortOrder: Number(row.sort_order || 0),
  };
}

export function mapTenantRow(row: any): Tenant {
  let globalSettings: TenantGlobalSettings = { ...DEFAULT_GLOBAL_SETTINGS };
  try {
    const parsed = JSON.parse(row.global_settings_json || '{}');
    globalSettings = {
      ...DEFAULT_GLOBAL_SETTINGS,
      ...parsed,
      defaultTemplates: {
        ...DEFAULT_TEMPLATES,
        ...(parsed.defaultTemplates || {}),
      },
    };
  } catch {}

  return {
    id: row.id,
    ownerUserId: row.owner_user_id,
    name: row.name,
    planId: row.plan_id,
    subscriptionStatus: row.subscription_status,
    trialDays: Number(row.trial_days || 7),
    trialEndsAt: row.trial_ends_at ? new Date(row.trial_ends_at).toISOString() : null,
    currentPeriodEnd: row.current_period_end ? new Date(row.current_period_end).toISOString() : null,
    autoRenew: Boolean(row.auto_renew),
    paymentGateway: row.payment_gateway || 'mercadopago',
    gatewaySubscriptionId: row.gateway_subscription_id || null,
    geminiApiKey: cryptoService.decrypt(row.gemini_api_key) || null,
    hasCustomGeminiKey: Boolean(cryptoService.decrypt(row.gemini_api_key).trim().length > 5),
    aiName: String(row.ai_name || 'Gege').trim() || 'Gege',
    aiRoleTitle: String(row.ai_role_title || 'seu moderador destemido').trim() || 'seu moderador destemido',
    aiTemperature: Number(row.ai_temperature ?? 0.75),
    aiAutoAnalyzeMedia: row.ai_auto_analyze_media !== undefined ? Boolean(row.ai_auto_analyze_media) : true,
    aiUsageMonth: row.ai_usage_month || '',
    aiUsageCount: Number(row.ai_usage_count || 0),
    aiSystemPrompt: row.ai_system_prompt || DEFAULT_AI_SYSTEM_PROMPT,
    aiKnowledgeBase: row.ai_knowledge_base || DEFAULT_AI_KNOWLEDGE_BASE,
    aiPersonality: row.ai_personality || 'culto_e_natural',
    aiSplitMessages: row.ai_split_messages!== undefined ? Boolean(row.ai_split_messages) : true,
    aiTypingSimulation: row.ai_typing_simulation!== undefined ? Boolean(row.ai_typing_simulation) : true,
    globalSettings,
    customBrandName: row.custom_brand_name || null,
    customLogoUrl: row.custom_logo_url || null,
    alertWhatsappPhone: row.alert_whatsapp_phone || null,
    alertsEnabled: row.alerts_enabled !== undefined ? Boolean(row.alerts_enabled) : true,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

class TenantService {
  public async getById(tenantId: string): Promise<{ tenant: Tenant; plan: Plan | null } | null> {
    const row = await tenantRepository.findById(tenantId);
    if (!row) return null;
    const tenant = mapTenantRow(row);
    const planRow = await tenantRepository.findPlanById(tenant.planId);
    const plan = planRow ? mapPlanRow(planRow) : null;
    return { tenant, plan };
  }

  public async isOperational(tenantId: string): Promise<{ allowed: boolean; reason?: string }> {
    const data = await this.getById(tenantId);
    if (!data) return { allowed: false, reason: 'Conta/Tenant não encontrado.' };
    const { tenant } = data;
    const now = Date.now();

    if (tenant.subscriptionStatus === 'SUSPENDED' || tenant.subscriptionStatus === 'CANCELLED') {
      return { allowed: false, reason: 'Assinatura suspensa ou cancelada. Regularize o pagamento para reativar os bots.' };
    }
    if (tenant.subscriptionStatus === 'PAST_DUE') {
      // Período de carência (Grace Period) de 3 dias (72h) após o vencimento antes de bloquear os bots
      if (tenant.currentPeriodEnd) {
        const graceEnd = new Date(tenant.currentPeriodEnd).getTime() + 72 * 3600 * 1000;
        if (graceEnd >= now) {
          return { allowed: true };
        }
      }
      return { allowed: false, reason: 'Pagamento em atraso após o período de carência de 3 dias. Efetue o pagamento via PIX ou Cartão para liberar.' };
    }
    if (tenant.subscriptionStatus === 'TRIAL' && tenant.trialEndsAt) {
      if (new Date(tenant.trialEndsAt).getTime() < now) {
        return { allowed: false, reason: 'Período de teste expirado. Assine um plano para continuar.' };
      }
    }
    if (tenant.subscriptionStatus === 'ACTIVE' && tenant.currentPeriodEnd) {
      // Tolerância de 72h (3 dias de carência) para renovação automática antes de suspender
      const graceEnd = new Date(tenant.currentPeriodEnd).getTime() + 72 * 3600 * 1000;
      if (graceEnd < now) {
        return { allowed: false, reason: 'Período de assinatura vencido aguardando renovação.' };
      }
    }
    return { allowed: true };
  }

  public async resolveGeminiKey(tenantId: string): Promise<{ apiKey: string; source: 'tenant_byok' | 'platform_global'; error?: string }> {
    const data = await this.getById(tenantId);
    if (!data) {
      return { apiKey: '', source: 'tenant_byok', error: 'Tenant não encontrado.' };
    }
    const { tenant, plan } = data;

    // 1. Chave propria do cliente salva em tenants.gemini_api_key (descriptografada)
    if (tenant.geminiApiKey && tenant.geminiApiKey.trim().length > 10) {
      return { apiKey: tenant.geminiApiKey.trim(), source: 'tenant_byok' };
    }

    // 2. Cofre criptografado tenant_api_credentials (provider = gemini)
    const encGemini = await tenantRepository.findActiveCredentialEncryptedKey(tenantId, 'gemini').catch(() => null);
    if (encGemini) {
      const dec = cryptoService.decrypt(encGemini);
      if (dec.trim().length > 10) {
        return { apiKey: dec.trim(), source: 'tenant_byok' };
      }
    }

    // Fallback para chave global somente se explicitamente habilitado no plano
    if (!plan || !plan.allowGlobalAiKey) {
      return {
        apiKey: '',
        source: 'tenant_byok',
        error: 'Este sistema funciona no modelo 100% BYOK (sua própria API). Cole sua chave Gemini gratuita do Google AI Studio ou outra API na aba IA & Chaves.',
      };
    }

    if (!env.globalGeminiApiKey) {
      return {
        apiKey: '',
        source: 'platform_global',
        error: 'Nenhuma chave Gemini configurada. Adicione sua própria chave na aba IA.',
      };
    }

    const currentMonth = new Date().toISOString().slice(0, 7);
    const usageCount = tenant.aiUsageMonth === currentMonth ? tenant.aiUsageCount : 0;
    if (usageCount >= plan.aiMonthlyLimit) {
      return {
        apiKey: '',
        source: 'platform_global',
        error: `Cota mensal de IA (${plan.aiMonthlyLimit} interações) atingida. Adicione sua própria chave Gemini para uso ilimitado.`,
      };
    }

    return { apiKey: env.globalGeminiApiKey, source: 'platform_global' };
  }

  public async resolveProviderKey(tenantId: string, provider: string): Promise<string> {
    if (provider === 'gemini') {
      const g = await this.resolveGeminiKey(tenantId);
      return g.apiKey;
    }
    const encKey = await tenantRepository.findActiveCredentialEncryptedKey(tenantId, provider).catch(() => null);
    if (encKey) {
      return cryptoService.decrypt(encKey);
    }
    return '';
  }

  public async incrementAiUsage(tenantId: string): Promise<void> {
    const currentMonth = new Date().toISOString().slice(0, 7);
    await tenantRepository.incrementAiUsage(tenantId, currentMonth);
  }
}

export const tenantService = new TenantService();
