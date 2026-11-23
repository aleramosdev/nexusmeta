import { v4 as uuidv4 } from 'uuid';
import { BaseRepository } from './baseRepository.js';

export interface VipPlanRow {
  id: string;
  tenant_id: string;
  slug: string;
  name: string;
  description: string | null;
  price: number;
  duration_days: number;
  grace_days: number;
  target_group_ids_json: string;
  auto_approve_join: number | boolean;
  exempt_intro_captcha: number | boolean;
  welcome_message: string | null;
  is_active: number | boolean;
  created_at: string;
  updated_at: string;
}

export interface VipSubscriptionRow {
  id: string;
  tenant_id: string;
  vip_plan_id: string;
  member_phone: string;
  member_jid: string | null;
  member_name: string | null;
  status: 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED';
  amount_paid: number;
  starts_at: string | null;
  expires_at: string | null;
  last_payment_id: string | null;
  invite_url_issued: string | null;
  reminder_72h_sent_at: string | null;
  reminder_24h_sent_at: string | null;
  created_at: string;
  updated_at: string;
  plan_name?: string;
  plan_slug?: string;
  plan_price?: number;
  plan_duration_days?: number;
  plan_grace_days?: number;
  plan_target_group_ids_json?: string;
}

class VipClubRepository extends BaseRepository {
  public async listPlans(tenantId: string): Promise<VipPlanRow[]> {
    return await this.findAll<VipPlanRow>(
      `SELECT * FROM vip_plans WHERE tenant_id = ? ORDER BY created_at DESC`,
      [tenantId]
    );
  }

  public async findPlanById(tenantId: string, id: string): Promise<VipPlanRow | null> {
    return await this.findOne<VipPlanRow>(
      `SELECT * FROM vip_plans WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [id, tenantId]
    );
  }

  public async findPublicPlanBySlug(slug: string): Promise<VipPlanRow | null> {
    return await this.findOne<VipPlanRow>(
      `SELECT * FROM vip_plans WHERE slug = ? AND is_active = 1 LIMIT 1`,
      [slug]
    );
  }

  public async createPlan(params: {
    tenantId: string;
    slug: string;
    name: string;
    description?: string | null;
    price: number;
    durationDays: number;
    graceDays: number;
    targetGroupIds: string[];
    autoApproveJoin: boolean;
    exemptIntroCaptcha: boolean;
    welcomeMessage?: string | null;
  }): Promise<string> {
    const id = uuidv4();
    await this.run(
      `INSERT INTO vip_plans (
        id, tenant_id, slug, name, description, price, duration_days, grace_days,
        target_group_ids_json, auto_approve_join, exempt_intro_captcha, welcome_message, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        id,
        params.tenantId,
        params.slug,
        params.name,
        params.description || null,
        params.price,
        params.durationDays,
        params.graceDays,
        JSON.stringify(params.targetGroupIds),
        params.autoApproveJoin ? 1 : 0,
        params.exemptIntroCaptcha ? 1 : 0,
        params.welcomeMessage || null,
      ]
    );
    return id;
  }

  public async updatePlan(
    tenantId: string,
    id: string,
    patch: {
      name?: string;
      description?: string | null;
      price?: number;
      durationDays?: number;
      graceDays?: number;
      targetGroupIds?: string[];
      autoApproveJoin?: boolean;
      exemptIntroCaptcha?: boolean;
      welcomeMessage?: string | null;
      isActive?: boolean;
    }
  ): Promise<boolean> {
    const fields: string[] = [];
    const values: any[] = [];
    if (patch.name !== undefined) {
      fields.push('name = ?');
      values.push(patch.name);
    }
    if (patch.description !== undefined) {
      fields.push('description = ?');
      values.push(patch.description);
    }
    if (patch.price !== undefined) {
      fields.push('price = ?');
      values.push(patch.price);
    }
    if (patch.durationDays !== undefined) {
      fields.push('duration_days = ?');
      values.push(patch.durationDays);
    }
    if (patch.graceDays !== undefined) {
      fields.push('grace_days = ?');
      values.push(patch.graceDays);
    }
    if (patch.targetGroupIds !== undefined) {
      fields.push('target_group_ids_json = ?');
      values.push(JSON.stringify(patch.targetGroupIds));
    }
    if (patch.autoApproveJoin !== undefined) {
      fields.push('auto_approve_join = ?');
      values.push(patch.autoApproveJoin ? 1 : 0);
    }
    if (patch.exemptIntroCaptcha !== undefined) {
      fields.push('exempt_intro_captcha = ?');
      values.push(patch.exemptIntroCaptcha ? 1 : 0);
    }
    if (patch.welcomeMessage !== undefined) {
      fields.push('welcome_message = ?');
      values.push(patch.welcomeMessage);
    }
    if (patch.isActive !== undefined) {
      fields.push('is_active = ?');
      values.push(patch.isActive ? 1 : 0);
    }
    if (fields.length === 0) return false;
    fields.push('updated_at = ?');
    values.push(this.nowUtc(), id, tenantId);
    const res = await this.run(
      `UPDATE vip_plans SET ${fields.join(', ')} WHERE id = ? AND tenant_id = ?`,
      values
    );
    return res.affectedRows > 0;
  }

  public async deletePlan(tenantId: string, id: string): Promise<boolean> {
    const res = await this.run(`DELETE FROM vip_plans WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
    return res.affectedRows > 0;
  }

  public async listSubscriptions(
    tenantId: string,
    status?: string,
    limit = 120
  ): Promise<VipSubscriptionRow[]> {
    const safeLimit = Math.min(300, Math.max(1, Number(limit || 120)));
    const whereStatus = status && status !== 'ALL' ? `AND s.status = ?` : '';
    const params: any[] = [tenantId];
    if (whereStatus) params.push(status);
    params.push(safeLimit);
    return await this.findAll<VipSubscriptionRow>(
      `SELECT s.*, p.name AS plan_name, p.slug AS plan_slug, p.price AS plan_price,
              p.duration_days AS plan_duration_days, p.grace_days AS plan_grace_days,
              p.target_group_ids_json AS plan_target_group_ids_json
       FROM vip_member_subscriptions s
       LEFT JOIN vip_plans p ON p.id = s.vip_plan_id
       WHERE s.tenant_id = ? ${whereStatus}
       ORDER BY s.created_at DESC
       LIMIT ?`,
      params
    );
  }

  public async findSubscriptionById(tenantId: string, id: string): Promise<VipSubscriptionRow | null> {
    return await this.findOne<VipSubscriptionRow>(
      `SELECT s.*, p.name AS plan_name, p.slug AS plan_slug, p.price AS plan_price,
              p.duration_days AS plan_duration_days, p.grace_days AS plan_grace_days,
              p.target_group_ids_json AS plan_target_group_ids_json
       FROM vip_member_subscriptions s
       LEFT JOIN vip_plans p ON p.id = s.vip_plan_id
       WHERE s.id = ? AND s.tenant_id = ?
       LIMIT 1`,
      [id, tenantId]
    );
  }

  public async findSubscriptionByPaymentId(paymentId: string): Promise<VipSubscriptionRow | null> {
    return await this.findOne<VipSubscriptionRow>(
      `SELECT s.*, p.name AS plan_name, p.slug AS plan_slug, p.price AS plan_price,
              p.duration_days AS plan_duration_days, p.grace_days AS plan_grace_days,
              p.target_group_ids_json AS plan_target_group_ids_json
       FROM vip_member_subscriptions s
       LEFT JOIN vip_plans p ON p.id = s.vip_plan_id
       WHERE s.last_payment_id = ?
       LIMIT 1`,
      [paymentId]
    );
  }

  public async findActiveByPhone(tenantId: string, phoneDigits: string): Promise<VipSubscriptionRow | null> {
    return await this.findOne<VipSubscriptionRow>(
      `SELECT s.*, p.name AS plan_name, p.slug AS plan_slug, p.price AS plan_price,
              p.duration_days AS plan_duration_days, p.grace_days AS plan_grace_days,
              p.target_group_ids_json AS plan_target_group_ids_json
       FROM vip_member_subscriptions s
       LEFT JOIN vip_plans p ON p.id = s.vip_plan_id
       WHERE s.tenant_id = ? AND s.member_phone = ? AND s.status = 'ACTIVE'
       ORDER BY s.expires_at DESC
       LIMIT 1`,
      [tenantId, phoneDigits]
    );
  }

  public async createPendingSubscription(params: {
    tenantId: string;
    vipPlanId: string;
    memberPhone: string;
    memberJid?: string | null;
    memberName?: string | null;
    amountPaid: number;
    lastPaymentId?: string | null;
  }): Promise<string> {
    const id = uuidv4();
    await this.run(
      `INSERT INTO vip_member_subscriptions (
        id, tenant_id, vip_plan_id, member_phone, member_jid, member_name, status, amount_paid, last_payment_id
      ) VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`,
      [
        id,
        params.tenantId,
        params.vipPlanId,
        params.memberPhone,
        params.memberJid || `${params.memberPhone}@s.whatsapp.net`,
        params.memberName || null,
        params.amountPaid,
        params.lastPaymentId || null,
      ]
    );
    return id;
  }

  public async activateSubscription(params: {
    id: string;
    tenantId: string;
    startsAt: string;
    expiresAt: string;
    inviteUrlIssued?: string | null;
    amountPaid?: number;
  }): Promise<void> {
    await this.run(
      `UPDATE vip_member_subscriptions
       SET status = 'ACTIVE',
           starts_at = COALESCE(starts_at, ?),
           expires_at = ?,
           invite_url_issued = COALESCE(?, invite_url_issued),
           amount_paid = COALESCE(?, amount_paid),
           reminder_72h_sent_at = NULL,
           reminder_24h_sent_at = NULL,
           updated_at = ?
       WHERE id = ? AND tenant_id = ?`,
      [
        params.startsAt,
        params.expiresAt,
        params.inviteUrlIssued || null,
        params.amountPaid ?? null,
        this.nowUtc(),
        params.id,
        params.tenantId,
      ]
    );
  }

  public async setSubscriptionStatus(
    tenantId: string,
    id: string,
    status: 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED'
  ): Promise<void> {
    await this.run(
      `UPDATE vip_member_subscriptions SET status = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`,
      [status, this.nowUtc(), id, tenantId]
    );
  }

  public async markReminderSent(id: string, kind: '72h' | '24h'): Promise<void> {
    const col = kind === '72h' ? 'reminder_72h_sent_at' : 'reminder_24h_sent_at';
    await this.run(`UPDATE vip_member_subscriptions SET ${col} = ? WHERE id = ?`, [this.nowUtc(), id]);
  }

  public async listSubscriptionsNeedingLifecycleCheck(): Promise<{
    remind72h: VipSubscriptionRow[];
    remind24h: VipSubscriptionRow[];
    expiredBeyondGrace: VipSubscriptionRow[];
  }> {
    const nowIso = this.nowUtc();
    const in72h = this.addHoursUtc(72);
    const in24h = this.addHoursUtc(24);
    const active = await this.findAll<VipSubscriptionRow>(
      `SELECT s.*, p.name AS plan_name, p.slug AS plan_slug, p.price AS plan_price,
              p.duration_days AS plan_duration_days, p.grace_days AS plan_grace_days,
              p.target_group_ids_json AS plan_target_group_ids_json
       FROM vip_member_subscriptions s
       LEFT JOIN vip_plans p ON p.id = s.vip_plan_id
       WHERE s.status = 'ACTIVE' AND s.expires_at IS NOT NULL`
    );

    const nowMs = Date.now();
    const remind72h: VipSubscriptionRow[] = [];
    const remind24h: VipSubscriptionRow[] = [];
    const expiredBeyondGrace: VipSubscriptionRow[] = [];

    for (const s of active) {
      const expStr = String(s.expires_at || '');
      const expMs = Date.parse(expStr.includes('T') ? expStr : `${expStr.replace(' ', 'T')}Z`);
      if (!Number.isFinite(expMs)) continue;
      const graceDays = Math.max(0, Number(s.plan_grace_days ?? 2));
      const hardExpireMs = expMs + graceDays * 86400 * 1000;
      if (nowMs >= hardExpireMs) {
        expiredBeyondGrace.push(s);
      } else if (expStr <= in24h && expStr > nowIso && !s.reminder_24h_sent_at) {
        remind24h.push(s);
      } else if (expStr <= in72h && expStr > in24h && !s.reminder_72h_sent_at) {
        remind72h.push(s);
      }
    }

    return { remind72h, remind24h, expiredBeyondGrace };
  }

  public async getStats(tenantId: string): Promise<{
    totalPlans: number;
    activePlans: number;
    activeMembers: number;
    pendingMembers: number;
    expiredMembers: number;
    estimatedMrr: number;
  }> {
    const [plans, subs] = await Promise.all([
      this.listPlans(tenantId),
      this.listSubscriptions(tenantId, 'ALL', 300),
    ]);
    const activeSubs = subs.filter((s) => s.status === 'ACTIVE');
    const estimatedMrr = activeSubs.reduce((acc, s) => acc + Number(s.amount_paid || s.plan_price || 0), 0);
    return {
      totalPlans: plans.length,
      activePlans: plans.filter((p) => Boolean(p.is_active)).length,
      activeMembers: activeSubs.length,
      pendingMembers: subs.filter((s) => s.status === 'PENDING').length,
      expiredMembers: subs.filter((s) => s.status === 'EXPIRED').length,
      estimatedMrr: Number(estimatedMrr.toFixed(2)),
    };
  }
}

export const vipClubRepository = new VipClubRepository();
