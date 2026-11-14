import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { exec, query } from '../../BD/connection.js';
import {
  DEFAULT_AI_KNOWLEDGE_BASE,
  DEFAULT_AI_SYSTEM_PROMPT,
  DEFAULT_GLOBAL_SETTINGS,
} from '../config/defaults.js';
import { ConflictError, ValidationError } from '../middlewares/http.middleware.js';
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
    const [tenantStats] = await query<any>(`
      SELECT
        COUNT(*) AS totalTenants,
        SUM(CASE WHEN subscription_status = 'ACTIVE' THEN 1 ELSE 0 END) AS activeCount,
        SUM(CASE WHEN subscription_status = 'TRIAL' THEN 1 ELSE 0 END) AS trialCount,
        SUM(CASE WHEN subscription_status IN ('PAST_DUE', 'SUSPENDED') THEN 1 ELSE 0 END) AS suspendedCount
      FROM tenants
    `);
    const [chipStats] = await query<any>(`
      SELECT
        COUNT(*) AS totalChips,
        SUM(CASE WHEN status = 'connected' THEN 1 ELSE 0 END) AS connectedChips
      FROM whatsapp_instances
    `);
    const [groupStats] = await query<any>(`SELECT COUNT(*) AS totalGroups FROM whatsapp_groups`);
    const [revStats] = await query<any>(`
      SELECT
        COALESCE(SUM(CASE WHEN status = 'approved' THEN amount ELSE 0 END), 0) AS totalRevenue,
        COALESCE(SUM(CASE WHEN status = 'approved' AND MONTH(paid_at) = MONTH(NOW()) AND YEAR(paid_at) = YEAR(NOW()) THEN amount ELSE 0 END), 0) AS monthRevenue
      FROM payments
    `);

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
    const rows = await query<any>(`
      SELECT t.*,
        u.username AS owner_username, u.email AS owner_email, u.secondary_email AS owner_secondary_email,
        u.name AS owner_name, u.phone AS owner_phone, u.phone2 AS owner_phone2,
        u.cpf AS owner_cpf, u.rg AS owner_rg,
        u.address_street AS owner_address_street, u.address_number AS owner_address_number,
        u.address_complement AS owner_address_complement, u.address_neighborhood AS owner_address_neighborhood,
        u.address_city AS owner_address_city, u.address_state AS owner_address_state,
        u.address_zip AS owner_address_zip, u.notes AS owner_notes,
        u.is_active AS owner_active,
        p.name AS plan_name, p.price_monthly AS plan_price,
        (SELECT COUNT(*) FROM whatsapp_instances wi WHERE wi.tenant_id = t.id) AS chips_count,
        (SELECT COUNT(*) FROM whatsapp_instances wi WHERE wi.tenant_id = t.id AND wi.status = 'connected') AS connected_chips_count,
        (SELECT COUNT(*) FROM whatsapp_groups wg WHERE wg.tenant_id = t.id) AS groups_count,
        (SELECT COALESCE(SUM(amount), 0) FROM payments py WHERE py.tenant_id = t.id AND py.status = 'approved') AS total_paid
      FROM tenants t
      LEFT JOIN users u ON u.id = t.owner_user_id
      LEFT JOIN plans p ON p.id = t.plan_id
      ORDER BY t.created_at DESC
    `);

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

    const exists = await query<any>(
      `SELECT id FROM users WHERE LOWER(email) = ? OR LOWER(username) = ? LIMIT 1`,
      [email, username]
    );
    if (exists.length > 0) {
      throw new ConflictError('Já existe usuário cadastrado com este e-mail ou nome de usuário.');
    }

    const userId = uuidv4();
    const tenantId = uuidv4();
    const instanceId = uuidv4();
    const hash = await bcrypt.hash(password, await bcrypt.genSalt(12));

    await exec(
      `INSERT INTO tenants (
        id, owner_user_id, name, plan_id, subscription_status, trial_days, trial_ends_at, current_period_end,
        auto_renew, billing_due_day, billing_notes, payment_gateway,
        ai_system_prompt, ai_knowledge_base, ai_personality, ai_split_messages, ai_typing_simulation, global_settings_json
      ) VALUES (?, ?, ?, ?, ?, ?, ${subscriptionStatus === 'TRIAL' ? 'DATE_ADD(NOW(), INTERVAL ? DAY)' : 'NULL'}, ${
        subscriptionStatus === 'ACTIVE' ? 'DATE_ADD(NOW(), INTERVAL ? DAY)' : 'NULL'
      }, ?, ?, ?, ?, ?, ?, 'culto_e_natural', TRUE, TRUE, ?)`,
      [
        tenantId,
        userId,
        workspaceName,
        planId,
        subscriptionStatus,
        days,
        ...(subscriptionStatus === 'TRIAL' || subscriptionStatus === 'ACTIVE' ? [days] : []),
        autoRenew,
        billingDueDay,
        billingNotes,
        paymentGateway,
        DEFAULT_AI_SYSTEM_PROMPT,
        DEFAULT_AI_KNOWLEDGE_BASE,
        JSON.stringify(DEFAULT_GLOBAL_SETTINGS),
      ]
    );

    await exec(
      `INSERT INTO users (
        id, username, email, secondary_email, password_hash, name, phone, phone2, cpf, rg,
        address_street, address_number, address_complement, address_neighborhood, address_city, address_state, address_zip, notes,
        role, tenant_id, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'TENANT_OWNER', ?, TRUE)`,
      [
        userId,
        username,
        email,
        secondaryEmail,
        hash,
        name,
        phone || null,
        phone2 || null,
        cpf || null,
        rg || null,
        b.addressStreet ? String(b.addressStreet).trim() : null,
        b.addressNumber ? String(b.addressNumber).trim() : null,
        b.addressComplement ? String(b.addressComplement).trim() : null,
        b.addressNeighborhood ? String(b.addressNeighborhood).trim() : null,
        b.addressCity ? String(b.addressCity).trim() : null,
        b.addressState ? String(b.addressState).trim().toUpperCase().slice(0, 10) : null,
        b.addressZip ? String(b.addressZip).replace(/\D/g, '') : null,
        b.notes ? String(b.notes).trim() : null,
        tenantId,
      ]
    );

    await exec(
      `INSERT INTO whatsapp_instances (id, tenant_id, name, role, status) VALUES (?, ?, 'Chip Principal', 'PRIMARY', 'disconnected')`,
      [instanceId, tenantId]
    );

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

    await exec(
      `UPDATE tenants
       SET name = COALESCE(?, name),
           plan_id = COALESCE(?, plan_id),
           subscription_status = COALESCE(?, subscription_status),
           trial_days = COALESCE(?, trial_days),
           auto_renew = COALESCE(?, auto_renew),
           billing_due_day = COALESCE(?, billing_due_day),
           payment_gateway = COALESCE(?, payment_gateway),
           billing_notes = COALESCE(?, billing_notes)
       WHERE id = ?`,
      [
        b.name ?? null,
        b.planId ?? null,
        safeStatus,
        b.trialDays ?? null,
        b.autoRenew ?? null,
        billingDueDay,
        b.paymentGateway ?? null,
        b.billingNotes !== undefined ? b.billingNotes : null,
        tenantId,
      ]
    );

    const tenantRows = await query<any>(`SELECT owner_user_id FROM tenants WHERE id = ? LIMIT 1`, [tenantId]);
    const ownerUserId = tenantRows[0]?.owner_user_id;

    if (ownerUserId) {
      if (b.newPassword && String(b.newPassword).trim().length >= 6) {
        const hash = await bcrypt.hash(String(b.newPassword).trim(), await bcrypt.genSalt(12));
        await exec(`UPDATE users SET password_hash = ? WHERE id = ?`, [hash, ownerUserId]);
      }
      await exec(
        `UPDATE users
         SET name = COALESCE(?, name),
             email = COALESCE(?, email),
             secondary_email = COALESCE(?, secondary_email),
             username = COALESCE(?, username),
             phone = COALESCE(?, phone),
             phone2 = COALESCE(?, phone2),
             cpf = COALESCE(?, cpf),
             rg = COALESCE(?, rg),
             address_street = COALESCE(?, address_street),
             address_number = COALESCE(?, address_number),
             address_complement = COALESCE(?, address_complement),
             address_neighborhood = COALESCE(?, address_neighborhood),
             address_city = COALESCE(?, address_city),
             address_state = COALESCE(?, address_state),
             address_zip = COALESCE(?, address_zip),
             notes = COALESCE(?, notes),
             is_active = COALESCE(?, is_active)
         WHERE id = ?`,
        [
          b.ownerName ?? null,
          b.ownerEmail ? String(b.ownerEmail).trim().toLowerCase() : null,
          b.ownerSecondaryEmail !== undefined ? b.ownerSecondaryEmail : null,
          b.ownerUsername ? String(b.ownerUsername).trim().toLowerCase() : null,
          b.ownerPhone !== undefined ? String(b.ownerPhone || '').replace(/\D/g, '') || null : null,
          b.ownerPhone2 !== undefined ? String(b.ownerPhone2 || '').replace(/\D/g, '') || null : null,
          b.ownerCpf !== undefined ? String(b.ownerCpf || '').replace(/\D/g, '') || null : null,
          b.ownerRg !== undefined ? b.ownerRg : null,
          b.ownerAddressStreet !== undefined ? b.ownerAddressStreet : null,
          b.ownerAddressNumber !== undefined ? b.ownerAddressNumber : null,
          b.ownerAddressComplement !== undefined ? b.ownerAddressComplement : null,
          b.ownerAddressNeighborhood !== undefined ? b.ownerAddressNeighborhood : null,
          b.ownerAddressCity !== undefined ? b.ownerAddressCity : null,
          b.ownerAddressState !== undefined ? b.ownerAddressState : null,
          b.ownerAddressZip !== undefined ? String(b.ownerAddressZip || '').replace(/\D/g, '') || null : null,
          b.ownerNotes !== undefined ? b.ownerNotes : null,
          b.ownerActive !== undefined ? Boolean(b.ownerActive) : null,
          ownerUserId,
        ]
      );
    }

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

    if (targetMode === 'TRIAL') {
      await exec(
        `UPDATE tenants
         SET subscription_status = 'TRIAL',
             trial_days = ?,
             trial_ends_at = DATE_ADD(GREATEST(NOW(), COALESCE(trial_ends_at, NOW())), INTERVAL ? DAY)
         WHERE id = ?`,
        [days, days, tenantId]
      );
    } else {
      await exec(
        `UPDATE tenants
         SET subscription_status = 'ACTIVE',
             current_period_end = DATE_ADD(GREATEST(NOW(), COALESCE(current_period_end, NOW())), INTERVAL ? DAY)
         WHERE id = ?`,
        [days, tenantId]
      );
    }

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
    if (newPassword && String(newPassword).length >= 6) {
      const hash = await bcrypt.hash(String(newPassword), await bcrypt.genSalt(12));
      await exec(`UPDATE users SET password_hash = ? WHERE id = ?`, [hash, userId]);
    }
    await exec(
      `UPDATE users
       SET is_active = COALESCE(?, is_active),
           role = COALESCE(?, role),
           name = COALESCE(?, name),
           email = COALESCE(?, email),
           phone = COALESCE(?, phone)
       WHERE id = ?`,
      [isActive ?? null, role ?? null, name ?? null, email ?? null, phone ?? null, userId]
    );
    res.json({ success: true });
  }

  public async deleteTenant(req: Request, res: Response): Promise<void> {
    const tenantId = String(req.params.id);
    if (tenantId === '00000000-0000-4000-8000-000000000002') {
      throw new ValidationError('Não é possível remover o workspace Master.');
    }
    await exec(`DELETE FROM whatsapp_instances WHERE tenant_id = ?`, [tenantId]);
    await exec(`DELETE FROM whatsapp_groups WHERE tenant_id = ?`, [tenantId]);
    await exec(`DELETE FROM communities WHERE tenant_id = ?`, [tenantId]);
    await exec(`DELETE FROM users WHERE tenant_id = ?`, [tenantId]);
    await exec(`DELETE FROM tenants WHERE id = ?`, [tenantId]);
    res.json({ success: true });
  }

  public async listPlans(_req: Request, res: Response): Promise<void> {
    const rows = await query<any>(`SELECT * FROM plans ORDER BY sort_order ASC, price_monthly ASC`);
    res.json({ success: true, plans: rows.map(mapPlanRow) });
  }

  public async createPlan(req: Request, res: Response): Promise<void> {
    const id = uuidv4();
    const b = req.body || {};
    const slug = String(b.slug || b.name || id)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    await exec(
      `INSERT INTO plans (
        id, name, slug, description, price_monthly, currency, default_trial_days,
        max_chips, max_groups, max_communities, ai_monthly_limit, allow_global_ai_key,
        features_json, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, 'BRL', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        String(b.name || 'Novo Plano'),
        slug,
        String(b.description || ''),
        Number(b.priceMonthly || 0),
        Math.min(Math.max(Number(b.defaultTrialDays || 7), 1), 30),
        Number(b.maxChips || 1),
        Number(b.maxGroups || 10),
        Number(b.maxCommunities || 2),
        Number(b.aiMonthlyLimit || 500),
        Boolean(b.allowGlobalAiKey ?? false),
        JSON.stringify(Array.isArray(b.features) ? b.features : []),
        Boolean(b.isActive ?? true),
        Number(b.sortOrder || 10),
      ]
    );
    res.json({ success: true, id });
  }

  public async deletePlan(req: Request, res: Response): Promise<void> {
    const used = await query<any>(`SELECT COUNT(*) AS cnt FROM tenants WHERE plan_id = ?`, [req.params.id]);
    if (Number(used[0]?.cnt || 0) > 0) {
      await exec(`UPDATE plans SET is_active = FALSE WHERE id = ?`, [req.params.id]);
      res.json({ success: true, archived: true, message: 'Plano possui clientes vinculados e foi apenas desativado.' });
      return;
    }
    await exec(`DELETE FROM plans WHERE id = ?`, [req.params.id]);
    res.json({ success: true, archived: false });
  }

  public async updatePlan(req: Request, res: Response): Promise<void> {
    const b = req.body || {};
    await exec(
      `UPDATE plans
       SET name = COALESCE(?, name),
           description = COALESCE(?, description),
           price_monthly = COALESCE(?, price_monthly),
           default_trial_days = COALESCE(?, default_trial_days),
           max_chips = COALESCE(?, max_chips),
           max_groups = COALESCE(?, max_groups),
           max_communities = COALESCE(?, max_communities),
           ai_monthly_limit = COALESCE(?, ai_monthly_limit),
           allow_global_ai_key = COALESCE(?, allow_global_ai_key),
           features_json = COALESCE(?, features_json),
           is_active = COALESCE(?, is_active),
           sort_order = COALESCE(?, sort_order)
       WHERE id = ?`,
      [
        b.name ?? null,
        b.description ?? null,
        b.priceMonthly ?? null,
        b.defaultTrialDays ?? null,
        b.maxChips ?? null,
        b.maxGroups ?? null,
        b.maxCommunities ?? null,
        b.aiMonthlyLimit ?? null,
        b.allowGlobalAiKey ?? null,
        b.features ? JSON.stringify(b.features) : null,
        b.isActive ?? null,
        b.sortOrder ?? null,
        req.params.id,
      ]
    );
    res.json({ success: true });
  }

  public async listPayments(_req: Request, res: Response): Promise<void> {
    const rows = await query<any>(`
      SELECT p.*, t.name AS tenant_name, pl.name AS plan_name
      FROM payments p
      LEFT JOIN tenants t ON t.id = p.tenant_id
      LEFT JOIN plans pl ON pl.id = p.plan_id
      ORDER BY p.created_at DESC LIMIT 150
    `);
    res.json({ success: true, payments: rows });
  }
}

export const superAdminController = new SuperAdminController();
