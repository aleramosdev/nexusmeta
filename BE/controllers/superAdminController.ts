import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { toSqlUtcDate } from '../../BD/adapters/SqlDialectHelper.js';
import { DEFAULT_AI_KNOWLEDGE_BASE, DEFAULT_AI_SYSTEM_PROMPT, DEFAULT_GLOBAL_SETTINGS } from '../config/defaults.js';
import { toSuperAdminPaymentDto } from '../dto/billingSuperAdmin.dto.js';
import { ConflictError, ValidationError } from '../middlewares/http.middleware.js';
import { billingRepository } from '../repositories/billingRepository.js';
import { logService } from '../services/audit/logService.js';
import { mapPlanRow } from '../services/tenantService.js';

export const createTenantBodySchema = z.object({
  name: z.string().trim().min(1, 'Nome completo e e-mail do cliente são obrigatórios.').max(140),
  email: z.string().trim().email('Nome completo e e-mail do cliente são obrigatórios.').max(160),
  secondaryEmail: z.string().max(160).optional().nullable(),
  password: z.string().max(120).optional(),
  username: z.string().max(80).optional(),
  phone: z.string().max(40).optional(),
  phone2: z.string().max(40).optional(),
  cpf: z.string().max(30).optional(),
  rg: z.string().max(40).optional(),
  workspaceName: z.string().max(140).optional(),
  planId: z.string().max(80).optional(),
  subscriptionStatus: z.string().optional(),
  days: z.coerce.number().optional(),
  billingDueDay: z.coerce.number().optional(),
  autoRenew: z.boolean().optional(),
  paymentGateway: z.string().optional(),
  billingNotes: z.string().max(600).optional().nullable(),
  addressStreet: z.string().max(180).optional(),
  addressNumber: z.string().max(40).optional(),
  addressComplement: z.string().max(120).optional(),
  addressNeighborhood: z.string().max(120).optional(),
  addressCity: z.string().max(120).optional(),
  addressState: z.string().max(15).optional(),
  addressZip: z.string().max(20).optional(),
  notes: z.string().max(1000).optional(),
});

export const grantDaysBodySchema = z.object({
  days: z.coerce.number().optional().default(7),
  mode: z.enum(['trial', 'active']).optional(),
});

class SuperAdminController {
  public async getOverview(_req: Request, res: Response): Promise<void> {
    const now = new Date();
    const monthStartIso = toSqlUtcDate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0)));
    const { tenantStats, chipStats, groupStats, revStats } = await billingRepository.getSuperAdminOverviewStats(monthStartIso);

    res.json({
      success: true,
      overview: {
        totalTenants: Number(tenantStats?.totalTenants || 0),
        activeCount: Number(tenantStats?.activeCount || 0),
        trialCount: Number(tenantStats?.trialCount || 0),
        suspendedCount: Number(tenantStats?.suspendedCount || 0),
        totalChips: Number(chipStats?.totalChips || 0),
        connectedChips: Number(chipStats?.connectedChips || 0),
        totalGroups: Number(groupStats?.totalGroups || 0),
        totalRevenue: Number(revStats?.totalRevenue || 0),
        monthRevenue: Number(revStats?.monthRevenue || 0),
      },
    });
  }

  public async listTenants(_req: Request, res: Response): Promise<void> {
    const rows = await billingRepository.listAllTenantsWithOwners();

    const tenants = rows.map((r) => ({
      id: r.id,
      name: r.name,
      ownerUserId: r.owner_user_id,
      ownerUsername: r.owner_username,
      ownerEmail: r.owner_email,
      ownerSecondaryEmail: r.owner_secondary_email || null,
      ownerName: r.owner_name,
      ownerPhone: r.owner_phone || null,
      ownerPhone2: r.owner_phone2 || null,
      ownerCpf: r.owner_cpf || null,
      ownerRg: r.owner_rg || null,
      ownerAddressStreet: r.owner_address_street || null,
      ownerAddressNumber: r.owner_address_number || null,
      ownerAddressComplement: r.owner_address_complement || null,
      ownerAddressNeighborhood: r.owner_address_neighborhood || null,
      ownerAddressCity: r.owner_address_city || null,
      ownerAddressState: r.owner_address_state || null,
      ownerAddressZip: r.owner_address_zip || null,
      ownerNotes: r.owner_notes || null,
      ownerActive: Boolean(r.owner_active),
      planId: r.plan_id,
      planName: r.plan_name,
      planPrice: Number(r.plan_price || 0),
      subscriptionStatus: r.subscription_status,
      trialDays: Number(r.trial_days || 7),
      trialEndsAt: r.trial_ends_at,
      currentPeriodEnd: r.current_period_end,
      autoRenew: Boolean(r.auto_renew),
      billingDueDay: Number(r.billing_due_day || 10),
      billingNotes: r.billing_notes || null,
      paymentGateway: r.payment_gateway || 'mercadopago',
      hasCustomGeminiKey: Boolean(r.gemini_api_key && String(r.gemini_api_key).trim().length > 5),
      aiUsageCount: Number(r.ai_usage_count || 0),
      chipsCount: Number(r.chips_count || 0),
      connectedChipsCount: Number(r.connected_chips_count || 0),
      groupsCount: Number(r.groups_count || 0),
      totalPaid: Number(r.total_paid || 0),
      createdAt: r.created_at,
    }));

    res.json({ success: true, tenants });
  }

  public async createTenant(req: Request, res: Response): Promise<void> {
    const b = req.body as z.infer<typeof createTenantBodySchema>;
    const name = b.name;
    const email = b.email.toLowerCase();
    const secondaryEmail = b.secondaryEmail ? String(b.secondaryEmail).trim().toLowerCase() : null;
    const password = String(b.password || '').trim() || '123456';
    const phone = String(b.phone || '').replace(/\D/g, '');
    const phone2 = String(b.phone2 || '').replace(/\D/g, '');
    const cpf = String(b.cpf || '').replace(/\D/g, '');
    const rg = String(b.rg || '').trim();
    const workspaceName = String(b.workspaceName || '').trim() || `Workspace ${name}`;
    const planId = String(b.planId || 'plan-pro');
    const subscriptionStatus = ['TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED'].includes(String(b.subscriptionStatus))
      ? String(b.subscriptionStatus)
      : 'TRIAL';
    const rawDays = Number(b.days ?? 7);
    const days = Number.isFinite(rawDays) ? Math.min(3650, Math.max(1, Math.floor(rawDays))) : 7;
    const rawDue = Number(b.billingDueDay ?? 10);
    const billingDueDay = Number.isFinite(rawDue) ? Math.min(31, Math.max(1, Math.floor(rawDue))) : 10;
    const autoRenew = b.autoRenew !== undefined ? Boolean(b.autoRenew) : true;
    const paymentGateway = ['mercadopago', 'paypal', 'manual'].includes(String(b.paymentGateway))
      ? String(b.paymentGateway)
      : 'mercadopago';
    const billingNotes = b.billingNotes ? String(b.billingNotes).trim() : null;

    const desiredUsername = String(b.username || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    const username =
      desiredUsername || `${email.split('@')[0].replace(/[^a-z0-9]/g, '')}_${Math.floor(100 + Math.random() * 900)}`;

    const exists = await billingRepository.userExistsByEmailOrUsername(email, username);
    if (exists) {
      throw new ConflictError('Já existe usuário cadastrado com este e-mail ou nome de usuário.');
    }

    const userId = uuidv4();
    const tenantId = uuidv4();
    const instanceId = uuidv4();
    const hash = await bcrypt.hash(password, await bcrypt.genSalt(12));

    await billingRepository.createTenantWithOwnerTx({
      tenantId,
      userId,
      instanceId,
      workspaceName,
      planId,
      subscriptionStatus,
      days,
      autoRenew,
      billingDueDay,
      billingNotes,
      paymentGateway,
      defaultPrompt: DEFAULT_AI_SYSTEM_PROMPT,
      defaultKb: DEFAULT_AI_KNOWLEDGE_BASE,
      defaultGlobalSettingsJson: JSON.stringify(DEFAULT_GLOBAL_SETTINGS),
      username,
      email,
      secondaryEmail,
      passwordHash: hash,
      ownerName: name,
      phone: phone || null,
      phone2: phone2 || null,
      cpf: cpf || null,
      rg: rg || null,
      addressStreet: b.addressStreet ? String(b.addressStreet).trim() : null,
      addressNumber: b.addressNumber ? String(b.addressNumber).trim() : null,
      addressComplement: b.addressComplement ? String(b.addressComplement).trim() : null,
      addressNeighborhood: b.addressNeighborhood ? String(b.addressNeighborhood).trim() : null,
      addressCity: b.addressCity ? String(b.addressCity).trim() : null,
      addressState: b.addressState ? String(b.addressState).trim().toUpperCase().slice(0, 10) : null,
      addressZip: b.addressZip ? String(b.addressZip).replace(/\D/g, '') : null,
      notes: b.notes ? String(b.notes).trim() : null,
    });

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'action',
      actorName: req.user!.username,
      title: `Usuário Geral criou cliente "${workspaceName}" (${subscriptionStatus}, vencimento dia ${billingDueDay})`,
      actionTaken: 'superadmin_created_tenant',
      details: { email, username, planId, subscriptionStatus, days, billingDueDay },
    });

    res.json({ success: true, tenantId, userId, username });
  }

  public async updateTenant(req: Request, res: Response): Promise<void> {
    const tenantId = String(req.params.id);
    const b = req.body || {};

    let billingDueDay: number | null = null;
    if (b.billingDueDay !== undefined && b.billingDueDay !== null && b.billingDueDay !== '') {
      const parsedDue = Number(b.billingDueDay);
      if (!Number.isInteger(parsedDue) || parsedDue < 1 || parsedDue > 31) {
        throw new ValidationError('Dia de vencimento inválido (informe de 1 a 31).');
      }
      billingDueDay = parsedDue;
    }

    let safeStatus: string | null = null;
    if (b.subscriptionStatus !== undefined && b.subscriptionStatus !== null && b.subscriptionStatus !== '') {
      const statusUpper = String(b.subscriptionStatus).trim().toUpperCase();
      if (!['TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CANCELLED'].includes(statusUpper)) {
        throw new ValidationError('Status de assinatura inválido.');
      }
      safeStatus = statusUpper;
    }

    let newPasswordHash: string | null = null;
    if (b.newPassword && String(b.newPassword).trim().length >= 6) {
      newPasswordHash = await bcrypt.hash(String(b.newPassword).trim(), await bcrypt.genSalt(12));
    }

    await billingRepository.updateTenantAndOwnerTx({
      tenantId,
      name: b.name ?? null,
      planId: b.planId ?? null,
      subscriptionStatus: safeStatus,
      trialDays: b.trialDays ?? null,
      autoRenew: b.autoRenew !== undefined ? Boolean(b.autoRenew) : null,
      billingDueDay,
      paymentGateway: b.paymentGateway ?? null,
      billingNotes: b.billingNotes,
      newPasswordHash,
      ownerUpdates: {
        name: b.ownerName ?? null,
        email: b.ownerEmail ? String(b.ownerEmail).trim().toLowerCase() : null,
        secondaryEmail: b.ownerSecondaryEmail,
        username: b.ownerUsername ? String(b.ownerUsername).trim().toLowerCase() : null,
        phone: b.ownerPhone !== undefined ? String(b.ownerPhone || '').replace(/\D/g, '') || null : undefined,
        phone2: b.ownerPhone2 !== undefined ? String(b.ownerPhone2 || '').replace(/\D/g, '') || null : undefined,
        cpf: b.ownerCpf !== undefined ? String(b.ownerCpf || '').replace(/\D/g, '') || null : undefined,
        rg: b.ownerRg,
        addressStreet: b.ownerAddressStreet,
        addressNumber: b.ownerAddressNumber,
        addressComplement: b.ownerAddressComplement,
        addressNeighborhood: b.ownerAddressNeighborhood,
        addressCity: b.ownerAddressCity,
        addressState: b.ownerAddressState,
        addressZip: b.ownerAddressZip !== undefined ? String(b.ownerAddressZip || '').replace(/\D/g, '') || null : undefined,
        notes: b.ownerNotes,
        isActive: b.ownerActive !== undefined ? Boolean(b.ownerActive) : null,
      },
    });

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'action',
      actorName: req.user!.username,
      title: `Usuário Geral atualizou dados cadastrais/comerciais do cliente`,
      actionTaken: 'superadmin_updated_tenant',
    });

    res.json({ success: true });
  }

  public async grantDays(req: Request, res: Response): Promise<void> {
    const tenantId = String(req.params.id);
    const body = req.body as z.infer<typeof grantDaysBodySchema>;
    const rawDays = body.days !== undefined ? Number(body.days) : 7;
    if (!Number.isFinite(rawDays) || rawDays < 1 || rawDays > 3650) {
      throw new ValidationError('Quantidade de dias inválida (informe entre 1 e 3650).');
    }
    const days = Math.floor(rawDays);
    const targetMode = body.mode === 'trial' ? 'TRIAL' : 'ACTIVE';

    await billingRepository.grantDaysTx(tenantId, days, targetMode);

    await logService.record({
      tenantId,
      category: 'billing',
      severity: 'action',
      actorName: req.user!.username,
      title: `Usuário Geral concedeu +${days} dia(s) (${targetMode})`,
      actionTaken: 'superadmin_grant_days',
      details: { days, targetMode },
    });

    res.json({ success: true });
  }

  public async updateUser(req: Request, res: Response): Promise<void> {
    const userId = String(req.params.id);
    const { isActive, newPassword, role, name, email, phone } = req.body || {};
    let newPasswordHash: string | null = null;
    if (newPassword && String(newPassword).length >= 6) {
      newPasswordHash = await bcrypt.hash(String(newPassword), await bcrypt.genSalt(12));
    }
    await billingRepository.updateUserBySuperAdmin({
      userId,
      newPasswordHash,
      isActive: isActive ?? null,
      role: role ?? null,
      name: name ?? null,
      email: email ?? null,
      phone: phone ?? null,
    });
    res.json({ success: true });
  }

  public async deleteTenant(req: Request, res: Response): Promise<void> {
    const tenantId = String(req.params.id);
    if (tenantId === '00000000-0000-4000-8000-000000000002') {
      throw new ValidationError('Não é possível remover o workspace Master.');
    }
    await billingRepository.deleteTenantCascadeTx(tenantId);
    res.json({ success: true });
  }

  public async listPlans(_req: Request, res: Response): Promise<void> {
    const rows = await billingRepository.listAllPlans();
    res.json({ success: true, plans: rows.map(mapPlanRow) });
  }

  public async createPlan(req: Request, res: Response): Promise<void> {
    const id = uuidv4();
    const b = req.body || {};
    const slug = String(b.slug || b.name || id)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    await billingRepository.createPlan({
      id,
      name: String(b.name || 'Novo Plano'),
      slug,
      description: String(b.description || ''),
      priceMonthly: Number(b.priceMonthly || 0),
      defaultTrialDays: Math.min(Math.max(Number(b.defaultTrialDays || 7), 1), 30),
      maxChips: Number(b.maxChips || 1),
      maxGroups: Number(b.maxGroups || 10),
      maxCommunities: Number(b.maxCommunities || 2),
      aiMonthlyLimit: Number(b.aiMonthlyLimit || 500),
      allowGlobalAiKey: Boolean(b.allowGlobalAiKey ?? false),
      featuresJson: JSON.stringify(Array.isArray(b.features) ? b.features : []),
      isActive: Boolean(b.isActive ?? true),
      sortOrder: Number(b.sortOrder || 10),
    });
    res.json({ success: true, id });
  }

  public async deletePlan(req: Request, res: Response): Promise<void> {
    const result = await billingRepository.archiveOrDeletePlan(req.params.id);
    if (result.archived) {
      res.json({ success: true, archived: true, message: 'Plano possui clientes vinculados e foi apenas desativado.' });
      return;
    }
    res.json({ success: true, archived: false });
  }

  public async updatePlan(req: Request, res: Response): Promise<void> {
    await billingRepository.updatePlan(req.params.id, req.body || {});
    res.json({ success: true });
  }

  public async listPayments(_req: Request, res: Response): Promise<void> {
    const rows = await billingRepository.listAllPayments();
    res.json({ success: true, payments: rows.map(toSuperAdminPaymentDto) });
  }
}

export const superAdminController = new SuperAdminController();
