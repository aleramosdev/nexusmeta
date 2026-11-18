import { addDaysUtcSql, toSqlUtcDate } from '../../BD/adapters/SqlDialectHelper.js';
import type { UnitOfWorkClient } from '../../BD/ports/DatabaseAdapter.js';
import { BaseRepository } from './baseRepository.js';

export class BillingRepository extends BaseRepository {
  // === Plan & Provider Secrets ===
  public async findSuperAdminProviderEncryptedKey(provider: string): Promise<string | null> {
    const row = await this.findOne<{ encrypted_key: string }>(
      `SELECT c.encrypted_key
       FROM tenant_api_credentials c
       INNER JOIN tenants t ON t.id = c.tenant_id
       INNER JOIN users u ON u.id = t.owner_user_id
       WHERE u.role = 'SUPER_ADMIN' AND c.provider = ? AND c.is_active = 1
       ORDER BY c.updated_at DESC LIMIT 1`,
      [provider]
    );
    return row?.encrypted_key ?? null;
  }

  public async findTenantOwnerEmail(tenantId: string): Promise<{ email: string | null; name: string | null } | null> {
    return await this.findOne<{ email: string | null; name: string | null }>(
      `SELECT u.email, u.name
       FROM tenants t
       INNER JOIN users u ON u.id = t.owner_user_id
       WHERE t.id = ? LIMIT 1`,
      [tenantId]
    );
  }

  public async findPlanById(planId: string, tx?: UnitOfWorkClient): Promise<any | null> {
    return await this.findOne<any>(`SELECT * FROM plans WHERE id = ? LIMIT 1`, [planId], tx);
  }

  public async listAllPlans(): Promise<any[]> {
    return await this.findAll<any>(`SELECT * FROM plans ORDER BY sort_order ASC, price_monthly ASC`);
  }

  public async createPlan(params: {
    id: string;
    name: string;
    slug: string;
    description: string;
    priceMonthly: number;
    defaultTrialDays: number;
    maxChips: number;
    maxGroups: number;
    maxCommunities: number;
    aiMonthlyLimit: number;
    allowGlobalAiKey: boolean;
    featuresJson: string;
    isActive: boolean;
    sortOrder: number;
  }): Promise<void> {
    await this.run(
      `INSERT INTO plans (
        id, name, slug, description, price_monthly, currency, default_trial_days,
        max_chips, max_groups, max_communities, ai_monthly_limit, allow_global_ai_key,
        features_json, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, 'BRL', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.id,
        params.name,
        params.slug,
        params.description,
        params.priceMonthly,
        params.defaultTrialDays,
        params.maxChips,
        params.maxGroups,
        params.maxCommunities,
        params.aiMonthlyLimit,
        params.allowGlobalAiKey ? 1 : 0,
        params.featuresJson,
        params.isActive ? 1 : 0,
        params.sortOrder,
      ]
    );
  }

  public async archiveOrDeletePlan(planId: string): Promise<{ archived: boolean }> {
    const used = await this.countRows(`SELECT COUNT(*) AS cnt FROM tenants WHERE plan_id = ?`, [planId]);
    if (used > 0) {
      await this.run(`UPDATE plans SET is_active = 0 WHERE id = ?`, [planId]);
      return { archived: true };
    }
    await this.run(`DELETE FROM plans WHERE id = ?`, [planId]);
    return { archived: false };
  }

  public async updatePlan(planId: string, b: Record<string, any>): Promise<void> {
    await this.run(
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
        b.allowGlobalAiKey === undefined || b.allowGlobalAiKey === null ? null : b.allowGlobalAiKey ? 1 : 0,
        b.features ? JSON.stringify(b.features) : null,
        b.isActive === undefined || b.isActive === null ? null : b.isActive ? 1 : 0,
        b.sortOrder ?? null,
        planId,
      ]
    );
  }

  // === Payments ===
  public async listPaymentsForTenant(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT p.*, pl.name AS plan_name
       FROM payments p
       LEFT JOIN plans pl ON pl.id = p.plan_id
       WHERE p.tenant_id = ?
       ORDER BY p.created_at DESC
       LIMIT 100`,
      [tenantId]
    );
  }

  public async listAllPayments(): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT p.*, t.name AS tenant_name, pl.name AS plan_name
       FROM payments p
       LEFT JOIN tenants t ON t.id = p.tenant_id
       LEFT JOIN plans pl ON pl.id = p.plan_id
       ORDER BY p.created_at DESC LIMIT 150`
    );
  }

  public async findPaymentIdForTenant(paymentId: string, tenantId: string): Promise<string | null> {
    const row = await this.findOne<{ id: string }>(
      `SELECT id FROM payments WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [paymentId, tenantId]
    );
    return row?.id ?? null;
  }

  public async findPaymentById(paymentId: string, tx?: UnitOfWorkClient): Promise<any | null> {
    return await this.findOne<any>(`SELECT * FROM payments WHERE id = ? LIMIT 1`, [paymentId], tx);
  }

  public async findPaymentByExternalId(externalId: string, tx?: UnitOfWorkClient): Promise<any | null> {
    return await this.findOne<any>(`SELECT * FROM payments WHERE external_id = ? LIMIT 1`, [externalId], tx);
  }

  public async insertPayment(params: {
    id: string;
    tenantId: string;
    planId: string;
    gateway: string;
    method: string;
    externalId: string | null;
    status: string;
    amount: number;
    currency: string;
    qrCode?: string | null;
    qrCodeBase64?: string | null;
    checkoutUrl?: string | null;
    metadataJson?: string | null;
    paidAt?: string | null;
  }, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(
      `INSERT INTO payments (
        id, tenant_id, plan_id, gateway, method, external_id, status, amount, currency,
        qr_code, qr_code_base64, checkout_url, metadata_json, paid_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.id,
        params.tenantId,
        params.planId,
        params.gateway,
        params.method,
        params.externalId,
        params.status,
        params.amount,
        params.currency,
        params.qrCode ?? null,
        params.qrCodeBase64 ?? null,
        params.checkoutUrl ?? null,
        params.metadataJson ?? null,
        params.paidAt ?? null,
      ],
      tx
    );
  }

  public async switchPlanWithProrataTx(params: {
    paymentId: string;
    tenantId: string;
    targetPlanId: string;
    externalId: string;
    metadataJson: string;
  }): Promise<void> {
    await this.transaction(async (tx) => {
      await this.insertPayment(
        {
          id: params.paymentId,
          tenantId: params.tenantId,
          planId: params.targetPlanId,
          gateway: 'manual',
          method: 'manual',
          externalId: params.externalId,
          status: 'approved',
          amount: 0,
          currency: 'BRL',
          metadataJson: params.metadataJson,
          paidAt: this.nowUtc(),
        },
        tx
      );
      await this.run(`UPDATE tenants SET plan_id = ? WHERE id = ?`, [params.targetPlanId, params.tenantId], tx);
    });
  }

  public async approveOnlyPayment(
    paymentId: string,
    externalId?: string | null
  ): Promise<boolean> {
    const res = await this.run(
      `UPDATE payments SET status = 'approved', paid_at = ?, external_id = COALESCE(?, external_id)
       WHERE id = ? AND status != 'approved'`,
      [this.nowUtc(), externalId || null, paymentId]
    );
    return (res.affectedRows || 0) > 0;
  }

  public async approvePaymentAndActivatePlanTx(params: {
    paymentId: string;
    tenantId: string;
    planId: string;
    gateway: 'mercadopago' | 'paypal' | 'manual';
    externalId?: string | null;
    autoRenew: boolean;
    days: number;
  }): Promise<boolean> {
    return await this.transaction(async (tx) => {
      const pay = await this.findPaymentById(params.paymentId, tx);
      if (!pay || pay.status === 'approved') return false;

      await this.run(
        `UPDATE payments SET status = 'approved', paid_at = ?, external_id = COALESCE(?, external_id) WHERE id = ?`,
        [this.nowUtc(), params.externalId || null, params.paymentId],
        tx
      );
      await this.activateTenantPlanTx(
        {
          tenantId: params.tenantId,
          planId: params.planId,
          gateway: params.gateway,
          subscriptionId: params.externalId ?? pay.external_id ?? null,
          autoRenew: params.autoRenew,
          days: params.days,
        },
        tx
      );
      return true;
    });
  }

  public async activateTenantPlanTx(
    params: {
      tenantId: string;
      planId: string;
      gateway: 'mercadopago' | 'paypal' | 'manual';
      subscriptionId: string | null;
      autoRenew: boolean;
      days: number;
    },
    existingTx?: UnitOfWorkClient
  ): Promise<void> {
    const execBlock = async (tx: UnitOfWorkClient) => {
      const tRow = await this.findOne<{ current_period_end: string | null }>(
        `SELECT current_period_end FROM tenants WHERE id = ? LIMIT 1`,
        [params.tenantId],
        tx
      );
      const currentMs = tRow?.current_period_end ? new Date(tRow.current_period_end).getTime() : 0;
      const baseMs = Math.max(Date.now(), Number.isFinite(currentMs) ? currentMs : 0);
      const nextPeriodEnd = toSqlUtcDate(new Date(baseMs + Math.max(1, params.days) * 86_400_000));

      await this.run(
        `UPDATE tenants
         SET plan_id = ?,
             subscription_status = 'ACTIVE',
             payment_gateway = ?,
             gateway_subscription_id = COALESCE(?, gateway_subscription_id),
             auto_renew = ?,
             current_period_end = ?
         WHERE id = ?`,
        [
          params.planId,
          params.gateway,
          params.subscriptionId,
          params.autoRenew ? 1 : 0,
          nextPeriodEnd,
          params.tenantId,
        ],
        tx
      );
    };

    if (existingTx) {
      await execBlock(existingTx);
    } else {
      await this.transaction(execBlock);
    }
  }

  public async setTenantSubscriptionStatus(tenantId: string, status: string, billingNotes?: string | null, autoRenew?: boolean): Promise<void> {
    if (autoRenew !== undefined) {
      await this.run(
        `UPDATE tenants
         SET auto_renew = ?,
             subscription_status = ?,
             billing_notes = COALESCE(?, billing_notes)
         WHERE id = ?`,
        [autoRenew ? 1 : 0, status, billingNotes ?? null, tenantId]
      );
      return;
    }
    await this.run(`UPDATE tenants SET subscription_status = ? WHERE id = ?`, [status, tenantId]);
  }

  public async findPaymentSummaryForDelete(paymentId: string, tenantId: string): Promise<{ id: string; status: string } | null> {
    return await this.findOne<{ id: string; status: string }>(
      `SELECT id, status FROM payments WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [paymentId, tenantId]
    );
  }

  public async deletePaymentById(paymentId: string, tenantId: string): Promise<void> {
    await this.run(`DELETE FROM payments WHERE id = ? AND tenant_id = ?`, [paymentId, tenantId]);
  }

  public async findTenantGatewaySubscription(
    tenantId: string
  ): Promise<{ payment_gateway: string | null; gateway_subscription_id: string | null } | null> {
    return await this.findOne(
      `SELECT payment_gateway, gateway_subscription_id FROM tenants WHERE id = ? LIMIT 1`,
      [tenantId]
    );
  }

  // === Billing Scheduler ===
  public async findExpiredTrials(): Promise<Array<{ id: string; name: string }>> {
    return await this.findAll(
      `SELECT id, name FROM tenants
       WHERE subscription_status = 'TRIAL' AND trial_ends_at IS NOT NULL AND trial_ends_at < ?`,
      [this.nowUtc()]
    );
  }

  public async findActiveExpiringWithinHours(hours: number): Promise<any[]> {
    const now = this.nowUtc();
    const limitIso = toSqlUtcDate(new Date(Date.now() + hours * 3_600_000));
    return await this.findAll<any>(
      `SELECT t.id, t.name, t.auto_renew, t.current_period_end, u.email, u.name AS owner_name
       FROM tenants t
       LEFT JOIN users u ON u.id = t.owner_user_id
       WHERE t.subscription_status = 'ACTIVE'
         AND t.current_period_end IS NOT NULL
         AND t.current_period_end > ?
         AND t.current_period_end <= ?`,
      [now, limitIso]
    );
  }

  public async hasRecentRenewalReminder(tenantId: string, withinDays = 3): Promise<boolean> {
    const cutoff = toSqlUtcDate(new Date(Date.now() - withinDays * 86_400_000));
    const row = await this.findOne<{ id: string }>(
      `SELECT id FROM audit_logs
       WHERE tenant_id = ? AND action_taken = 'renewal_reminder_sent'
         AND created_at >= ?
       LIMIT 1`,
      [tenantId, cutoff]
    );
    return Boolean(row);
  }

  public async findExpiredActiveSubscriptions(): Promise<Array<{ id: string; name: string }>> {
    return await this.findAll(
      `SELECT id, name FROM tenants
       WHERE subscription_status = 'ACTIVE'
         AND current_period_end IS NOT NULL
         AND current_period_end < ?`,
      [this.nowUtc()]
    );
  }

  public async findPastDueBeyondGrace(graceHours = 72): Promise<Array<{ id: string; name: string }>> {
    const graceCutoff = toSqlUtcDate(new Date(Date.now() - graceHours * 3_600_000));
    return await this.findAll(
      `SELECT id, name FROM tenants
       WHERE subscription_status = 'PAST_DUE'
         AND current_period_end IS NOT NULL
         AND current_period_end < ?`,
      [graceCutoff]
    );
  }

  // === Super Admin Overview & Tenants ===
  public async getSuperAdminOverviewStats(monthStartIso: string): Promise<{
    tenantStats: any;
    chipStats: any;
    groupStats: any;
    revStats: any;
  }> {
    const [tenantStats, chipStats, groupStats, revStats] = await Promise.all([
      this.findOne<any>(`
        SELECT
          COUNT(*) AS totalTenants,
          SUM(CASE WHEN subscription_status = 'ACTIVE' THEN 1 ELSE 0 END) AS activeCount,
          SUM(CASE WHEN subscription_status = 'TRIAL' THEN 1 ELSE 0 END) AS trialCount,
          SUM(CASE WHEN subscription_status IN ('PAST_DUE', 'SUSPENDED') THEN 1 ELSE 0 END) AS suspendedCount
        FROM tenants
      `),
      this.findOne<any>(`
        SELECT
          COUNT(*) AS totalChips,
          SUM(CASE WHEN status = 'connected' THEN 1 ELSE 0 END) AS connectedChips
        FROM whatsapp_instances
      `),
      this.findOne<any>(`SELECT COUNT(*) AS totalGroups FROM whatsapp_groups`),
      this.findOne<any>(
        `SELECT
          COALESCE(SUM(CASE WHEN status = 'approved' THEN amount ELSE 0 END), 0) AS totalRevenue,
          COALESCE(SUM(CASE WHEN status = 'approved' AND paid_at >= ? THEN amount ELSE 0 END), 0) AS monthRevenue
         FROM payments`,
        [monthStartIso]
      ),
    ]);
    return { tenantStats, chipStats, groupStats, revStats };
  }

  public async listAllTenantsWithOwners(): Promise<any[]> {
    return await this.findAll<any>(`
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
  }

  public async userExistsByEmailOrUsername(email: string, username: string): Promise<boolean> {
    const row = await this.findOne<{ id: string }>(
      `SELECT id FROM users WHERE LOWER(email) = ? OR LOWER(username) = ? LIMIT 1`,
      [email, username]
    );
    return Boolean(row);
  }

  public async createTenantWithOwnerTx(params: {
    tenantId: string;
    userId: string;
    instanceId: string;
    workspaceName: string;
    planId: string;
    subscriptionStatus: string;
    days: number;
    autoRenew: boolean;
    billingDueDay: number;
    billingNotes: string | null;
    paymentGateway: string;
    defaultPrompt: string;
    defaultKb: string;
    defaultGlobalSettingsJson: string;
    username: string;
    email: string;
    secondaryEmail: string | null;
    passwordHash: string;
    ownerName: string;
    phone: string | null;
    phone2: string | null;
    cpf: string | null;
    rg: string | null;
    addressStreet: string | null;
    addressNumber: string | null;
    addressComplement: string | null;
    addressNeighborhood: string | null;
    addressCity: string | null;
    addressState: string | null;
    addressZip: string | null;
    notes: string | null;
  }): Promise<void> {
    const endIso = addDaysUtcSql(params.days);
    const trialEndsAt = params.subscriptionStatus === 'TRIAL' ? endIso : null;
    const currentPeriodEnd = params.subscriptionStatus === 'ACTIVE' ? endIso : null;

    await this.transaction(async (tx) => {
      await this.run(
        `INSERT INTO tenants (
          id, owner_user_id, name, plan_id, subscription_status, trial_days, trial_ends_at, current_period_end,
          auto_renew, billing_due_day, billing_notes, payment_gateway,
          ai_system_prompt, ai_knowledge_base, ai_personality, ai_split_messages, ai_typing_simulation, global_settings_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'culto_e_natural', 1, 1, ?)`,
        [
          params.tenantId,
          params.userId,
          params.workspaceName,
          params.planId,
          params.subscriptionStatus,
          params.days,
          trialEndsAt,
          currentPeriodEnd,
          params.autoRenew ? 1 : 0,
          params.billingDueDay,
          params.billingNotes,
          params.paymentGateway,
          params.defaultPrompt,
          params.defaultKb,
          params.defaultGlobalSettingsJson,
        ],
        tx
      );

      await this.run(
        `INSERT INTO users (
          id, username, email, secondary_email, password_hash, name, phone, phone2, cpf, rg,
          address_street, address_number, address_complement, address_neighborhood, address_city, address_state, address_zip, notes,
          role, tenant_id, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'TENANT_OWNER', ?, 1)`,
        [
          params.userId,
          params.username,
          params.email,
          params.secondaryEmail,
          params.passwordHash,
          params.ownerName,
          params.phone,
          params.phone2,
          params.cpf,
          params.rg,
          params.addressStreet,
          params.addressNumber,
          params.addressComplement,
          params.addressNeighborhood,
          params.addressCity,
          params.addressState,
          params.addressZip,
          params.notes,
          params.tenantId,
        ],
        tx
      );

      await this.run(
        `INSERT INTO whatsapp_instances (id, tenant_id, name, role, status) VALUES (?, ?, 'Chip Principal', 'PRIMARY', 'disconnected')`,
        [params.instanceId, params.tenantId],
        tx
      );
    });
  }

  public async updateTenantAndOwnerTx(params: {
    tenantId: string;
    name: string | null;
    planId: string | null;
    subscriptionStatus: string | null;
    trialDays: number | null;
    autoRenew: boolean | null;
    billingDueDay: number | null;
    paymentGateway: string | null;
    billingNotes: string | null | undefined;
    newPasswordHash?: string | null;
    ownerUpdates: {
      name: string | null;
      email: string | null;
      secondaryEmail: string | null | undefined;
      username: string | null;
      phone: string | null | undefined;
      phone2: string | null | undefined;
      cpf: string | null | undefined;
      rg: string | null | undefined;
      addressStreet: string | null | undefined;
      addressNumber: string | null | undefined;
      addressComplement: string | null | undefined;
      addressNeighborhood: string | null | undefined;
      addressCity: string | null | undefined;
      addressState: string | null | undefined;
      addressZip: string | null | undefined;
      notes: string | null | undefined;
      isActive: boolean | null;
    };
  }): Promise<void> {
    await this.transaction(async (tx) => {
      await this.run(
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
          params.name,
          params.planId,
          params.subscriptionStatus,
          params.trialDays,
          params.autoRenew === null ? null : params.autoRenew ? 1 : 0,
          params.billingDueDay,
          params.paymentGateway,
          params.billingNotes ?? null,
          params.tenantId,
        ],
        tx
      );

      const tRow = await this.findOne<{ owner_user_id: string | null }>(
        `SELECT owner_user_id FROM tenants WHERE id = ? LIMIT 1`,
        [params.tenantId],
        tx
      );
      const ownerUserId = tRow?.owner_user_id;
      if (ownerUserId) {
        if (params.newPasswordHash) {
          await this.run(`UPDATE users SET password_hash = ? WHERE id = ?`, [params.newPasswordHash, ownerUserId], tx);
        }
        const o = params.ownerUpdates;
        await this.run(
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
            o.name,
            o.email,
            o.secondaryEmail ?? null,
            o.username,
            o.phone ?? null,
            o.phone2 ?? null,
            o.cpf ?? null,
            o.rg ?? null,
            o.addressStreet ?? null,
            o.addressNumber ?? null,
            o.addressComplement ?? null,
            o.addressNeighborhood ?? null,
            o.addressCity ?? null,
            o.addressState ?? null,
            o.addressZip ?? null,
            o.notes ?? null,
            o.isActive === null ? null : o.isActive ? 1 : 0,
            ownerUserId,
          ],
          tx
        );
      }
    });
  }

  public async grantDaysTx(tenantId: string, days: number, targetMode: 'TRIAL' | 'ACTIVE'): Promise<void> {
    await this.transaction(async (tx) => {
      const row = await this.findOne<{ trial_ends_at: string | null; current_period_end: string | null }>(
        `SELECT trial_ends_at, current_period_end FROM tenants WHERE id = ? LIMIT 1`,
        [tenantId],
        tx
      );
      if (!row) return;
      const currentRaw = targetMode === 'TRIAL' ? row.trial_ends_at : row.current_period_end;
      const currentMs = currentRaw ? new Date(currentRaw).getTime() : 0;
      const baseMs = Math.max(Date.now(), Number.isFinite(currentMs) ? currentMs : 0);
      const nextIso = toSqlUtcDate(new Date(baseMs + days * 86_400_000));

      if (targetMode === 'TRIAL') {
        await this.run(
          `UPDATE tenants SET subscription_status = 'TRIAL', trial_days = ?, trial_ends_at = ? WHERE id = ?`,
          [days, nextIso, tenantId],
          tx
        );
      } else {
        await this.run(
          `UPDATE tenants SET subscription_status = 'ACTIVE', current_period_end = ? WHERE id = ?`,
          [nextIso, tenantId],
          tx
        );
      }
    });
  }

  public async updateUserBySuperAdmin(params: {
    userId: string;
    newPasswordHash?: string | null;
    isActive?: boolean | null;
    role?: string | null;
    name?: string | null;
    email?: string | null;
    phone?: string | null;
  }): Promise<void> {
    await this.transaction(async (tx) => {
      if (params.newPasswordHash) {
        await this.run(`UPDATE users SET password_hash = ? WHERE id = ?`, [params.newPasswordHash, params.userId], tx);
      }
      await this.run(
        `UPDATE users
         SET is_active = COALESCE(?, is_active),
             role = COALESCE(?, role),
             name = COALESCE(?, name),
             email = COALESCE(?, email),
             phone = COALESCE(?, phone)
         WHERE id = ?`,
        [
          params.isActive === undefined || params.isActive === null ? null : params.isActive ? 1 : 0,
          params.role ?? null,
          params.name ?? null,
          params.email ?? null,
          params.phone ?? null,
          params.userId,
        ],
        tx
      );
    });
  }

  public async deleteTenantCascadeTx(tenantId: string): Promise<void> {
    await this.transaction(async (tx) => {
      await this.run(`DELETE FROM whatsapp_instances WHERE tenant_id = ?`, [tenantId], tx);
      await this.run(`DELETE FROM whatsapp_groups WHERE tenant_id = ?`, [tenantId], tx);
      await this.run(`DELETE FROM communities WHERE tenant_id = ?`, [tenantId], tx);
      await this.run(`DELETE FROM users WHERE tenant_id = ?`, [tenantId], tx);
      await this.run(`DELETE FROM tenants WHERE id = ?`, [tenantId], tx);
    });
  }
}

export const billingRepository = new BillingRepository();
