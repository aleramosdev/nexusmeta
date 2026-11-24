import { toSqlUtcDate } from '../../../BD/adapters/SqlDialectHelper.js';
import { env } from '../../config/env.js';
import { NotFoundError, ValidationError } from '../../middlewares/http.middleware.js';
import { groupsRepository } from '../../repositories/groupsRepository.js';
import { vipClubRepository, type VipPlanRow, type VipSubscriptionRow } from '../../repositories/vipClubRepository.js';
import { logService } from '../audit/logService.js';
import { botSafetyGuardService } from '../whatsapp/botSafetyGuardService.js';
import { moderationEngine } from '../whatsapp/moderationEngine.js';
import { sendQueue } from '../whatsapp/sendQueue.js';
import { sessionManager } from '../whatsapp/sessionManager.js';
import { paymentService } from './paymentService.js';

function slugifyPlan(raw: string): string {
  const base = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${base || 'clube-vip'}-${rand}`;
}

export function normalizePhoneDigits(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length >= 10 && digits.length <= 11 && !digits.startsWith('55')) {
    return `55${digits}`;
  }
  return digits;
}

export function formatVipPlanDto(row: VipPlanRow) {
  let targetGroupIds: string[] = [];
  try {
    targetGroupIds = JSON.parse(row.target_group_ids_json || '[]');
  } catch {}
  const base = String(env.publicAppUrl || `http://localhost:${env.port}`).replace(/\/+$/, '');
  return {
    id: row.id,
    tenantId: row.tenant_id,
    slug: row.slug,
    checkoutUrl: `${base}/vip/${row.slug}`,
    name: row.name,
    description: row.description || '',
    price: Number(row.price || 0),
    durationDays: Number(row.duration_days || 30),
    graceDays: Number(row.grace_days ?? 2),
    targetGroupIds,
    autoApproveJoin: Boolean(row.auto_approve_join),
    exemptIntroCaptcha: Boolean(row.exempt_intro_captcha),
    welcomeMessage: row.welcome_message || '',
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
  };
}

export function formatVipSubDto(row: VipSubscriptionRow) {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    vipPlanId: row.vip_plan_id,
    planName: row.plan_name || 'Plano VIP',
    planSlug: row.plan_slug || '',
    memberPhone: row.member_phone,
    memberJid: row.member_jid,
    memberName: row.member_name || row.member_phone,
    status: row.status,
    amountPaid: Number(row.amount_paid || 0),
    startsAt: row.starts_at,
    expiresAt: row.expires_at,
    lastPaymentId: row.last_payment_id,
    inviteUrlIssued: row.invite_url_issued,
    createdAt: row.created_at,
  };
}

class VipClubService {
  public async listPlansWithStats(tenantId: string) {
    const [plans, stats] = await Promise.all([
      vipClubRepository.listPlans(tenantId),
      vipClubRepository.getStats(tenantId),
    ]);
    return {
      plans: plans.map(formatVipPlanDto),
      stats,
    };
  }

  public async createPlan(
    tenantId: string,
    input: {
      name: string;
      slug?: string;
      description?: string;
      price: number;
      durationDays: number;
      graceDays: number;
      targetGroupIds: string[];
      autoApproveJoin?: boolean;
      exemptIntroCaptcha?: boolean;
      welcomeMessage?: string;
    }
  ) {
    const slug = (input.slug || slugifyPlan(input.name)).toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const existing = await vipClubRepository.findPublicPlanBySlug(slug);
    const finalSlug = existing ? slugifyPlan(slug) : slug;

    const id = await vipClubRepository.createPlan({
      tenantId,
      slug: finalSlug,
      name: input.name.trim(),
      description: input.description?.trim() || null,
      price: Number(input.price),
      durationDays: Number(input.durationDays || 30),
      graceDays: Number(input.graceDays ?? 2),
      targetGroupIds: input.targetGroupIds,
      autoApproveJoin: input.autoApproveJoin !== false,
      exemptIntroCaptcha: input.exemptIntroCaptcha !== false,
      welcomeMessage: input.welcomeMessage?.trim() || null,
    });
    const created = await vipClubRepository.findPlanById(tenantId, id);
    return formatVipPlanDto(created!);
  }

  public async startPublicCheckout(params: {
    slug: string;
    memberName: string;
    memberPhone: string;
    memberEmail?: string;
  }) {
    const plan = await vipClubRepository.findPublicPlanBySlug(params.slug);
    if (!plan) throw new NotFoundError('Plano VIP não encontrado ou desativado.');

    const phone = normalizePhoneDigits(params.memberPhone);
    if (phone.length < 10) {
      throw new ValidationError('Informe um número de WhatsApp válido com DDD (ex: 5511999998888).');
    }

    const pix = await paymentService.createGroupRentalPix({
      tenantId: plan.tenant_id,
      groupJid: `vip-plan:${plan.id}`,
      groupName: `Clube VIP: ${plan.name}`,
      amount: Number(plan.price),
      days: Number(plan.duration_days || 30),
      payerEmail: params.memberEmail || undefined,
      payerName: params.memberName,
    });

    const subId = await vipClubRepository.createPendingSubscription({
      tenantId: plan.tenant_id,
      vipPlanId: plan.id,
      memberPhone: phone,
      memberJid: `${phone}@s.whatsapp.net`,
      memberName: params.memberName.trim(),
      amountPaid: Number(plan.price),
      lastPaymentId: pix.paymentId,
    });

    await logService
      .record({
        tenantId: plan.tenant_id,
        category: 'billing',
        severity: 'info',
        title: `Checkout Clube VIP iniciado: ${params.memberName} (${phone}) — ${plan.name}`,
        actionTaken: 'vip_checkout_created',
        details: { subId, planId: plan.id, amount: plan.price, paymentId: pix.paymentId },
      })
      .catch(() => {});

    return {
      subscriptionId: subId,
      plan: formatVipPlanDto(plan),
      pix,
    };
  }

  public async activateSubscription(params: {
    tenantId: string;
    subscriptionId: string;
    daysOverride?: number;
    actorName?: string;
  }) {
    const sub = await vipClubRepository.findSubscriptionById(params.tenantId, params.subscriptionId);
    if (!sub) throw new NotFoundError('Assinatura VIP não encontrada.');

    const plan = await vipClubRepository.findPlanById(params.tenantId, sub.vip_plan_id);
    const durationDays = Math.max(1, Number(params.daysOverride || plan?.duration_days || 30));

    const nowMs = Date.now();
    const currentExpMs = sub.expires_at
      ? Date.parse(String(sub.expires_at).includes('T') ? String(sub.expires_at) : `${String(sub.expires_at).replace(' ', 'T')}Z`)
      : 0;
    const baseMs = Number.isFinite(currentExpMs) && currentExpMs > nowMs ? currentExpMs : nowMs;
    const nextExp = toSqlUtcDate(new Date(baseMs + durationDays * 86400 * 1000));
    const startsAt = toSqlUtcDate(new Date(nowMs));

    // Resolve links de convite dos grupos VIP vinculados
    let targetGroupIds: string[] = [];
    try {
      targetGroupIds = JSON.parse(plan?.target_group_ids_json || sub.plan_target_group_ids_json || '[]');
    } catch {}
    const groups = targetGroupIds.length > 0 ? await groupsRepository.findGroupsByIds(params.tenantId, targetGroupIds) : [];
    const inviteLinks: Array<{ name: string; url: string }> = [];

    for (const g of groups) {
      let url = g.invite_url || '';
      if (!url) {
        const conn = sessionManager.resolveSocketForGroup(params.tenantId, g.group_jid, g.assigned_instance_id || null);
        if (conn && g.bot_is_admin) {
          try {
            const code = await conn.sock.groupInviteCode(g.group_jid);
            if (code) url = `https://chat.whatsapp.com/${code}`;
          } catch {}
        }
      }
      if (url) inviteLinks.push({ name: g.name, url });
    }

    const joinedInvites = inviteLinks.map((i) => `• *${i.name}*: ${i.url}`).join('\n');
    await vipClubRepository.activateSubscription({
      id: sub.id,
      tenantId: params.tenantId,
      startsAt,
      expiresAt: nextExp,
      inviteUrlIssued: inviteLinks[0]?.url || null,
    });

    // Envia boas-vindas + links no PV do membro VIP se houver chip conectado
    const memberJid = sub.member_jid || `${sub.member_phone}@s.whatsapp.net`;
    const conn = sessionManager.resolveSocketForGroup(params.tenantId, groups[0]?.group_jid || memberJid);
    if (conn) {
      const customWelcome = plan?.welcome_message?.trim()
        ? `${plan.welcome_message.trim()}\n\n`
        : '';
      const msg = [
        `🌟 *ACESSO VIP LIBERADO — ${plan?.name || 'Clube VIP'}*`,
        `Olá, *${sub.member_name || 'Assinante'}*! Sua assinatura VIP foi confirmada com sucesso.`,
        `📅 Válida até: *${new Date(baseMs + durationDays * 86400 * 1000).toLocaleDateString('pt-BR')}*`,
        '',
        customWelcome + (joinedInvites ? `🔗 *Seus links de acesso exclusivo:*\n${joinedInvites}` : '✅ Seu acesso já está liberado pela equipe.'),
      ].join('\n');
      await sendQueue.sendHumanizedText(conn.instanceId, conn.sock, memberJid, msg).catch(() => {});
    }

    await logService
      .record({
        tenantId: params.tenantId,
        category: 'billing',
        severity: 'action',
        actorName: params.actorName || 'Sistema VIP',
        targetName: sub.member_name || sub.member_phone,
        title: `Assinatura VIP ativada: ${sub.member_name || sub.member_phone} (+${durationDays} dias)`,
        actionTaken: 'vip_subscription_activated',
        details: { subId: sub.id, planName: plan?.name, expiresAt: nextExp, invitesCount: inviteLinks.length },
      })
      .catch(() => {});

    const updated = await vipClubRepository.findSubscriptionById(params.tenantId, sub.id);
    return {
      subscription: formatVipSubDto(updated!),
      inviteLinks,
    };
  }

  public async handlePaymentConfirmed(paymentId: string): Promise<boolean> {
    const sub = await vipClubRepository.findSubscriptionByPaymentId(paymentId);
    if (!sub || sub.status === 'ACTIVE') return false;
    await this.activateSubscription({
      tenantId: sub.tenant_id,
      subscriptionId: sub.id,
      actorName: 'Webhook PIX Automático',
    });
    return true;
  }

  public async isMemberActiveVip(tenantId: string, memberPhoneOrJid: string): Promise<boolean> {
    const phone = normalizePhoneDigits(memberPhoneOrJid.split('@')[0] || memberPhoneOrJid);
    if (!phone) return false;
    const active = await vipClubRepository.findActiveByPhone(tenantId, phone);
    if (!active || !active.expires_at) return false;
    const expMs = Date.parse(
      String(active.expires_at).includes('T') ? String(active.expires_at) : `${String(active.expires_at).replace(' ', 'T')}Z`
    );
    return Number.isFinite(expMs) && expMs > Date.now();
  }

  public async runLifecycleSweep(): Promise<{ reminded72h: number; reminded24h: number; expiredKicked: number }> {
    const { remind72h, remind24h, expiredBeyondGrace } =
      await vipClubRepository.listSubscriptionsNeedingLifecycleCheck();
    const base = String(env.publicAppUrl || `http://localhost:${env.port}`).replace(/\/+$/, '');
    let r72 = 0;
    let r24 = 0;
    let kicked = 0;

    for (const s of remind72h) {
      if (await botSafetyGuardService.isGloballyPaused(s.tenant_id)) continue;
      await vipClubRepository.markReminderSent(s.id, '72h');
      const conn = sessionManager.resolveSocketForGroup(s.tenant_id, s.member_jid || `${s.member_phone}@s.whatsapp.net`);
      if (conn) {
        const renewUrl = s.plan_slug ? `${base}/vip/${s.plan_slug}` : '';
        await sendQueue
          .sendHumanizedText(
            conn.instanceId,
            conn.sock,
            s.member_jid || `${s.member_phone}@s.whatsapp.net`,
            `⏳ Olá *${s.member_name || 'VIP'}*! Seu acesso ao *${s.plan_name || 'Clube VIP'}* vence em menos de 3 dias.\n${renewUrl ? `Renove em 1 clique via PIX: ${renewUrl}` : 'Envie !vip no grupo para renovar.'}`
          )
          .catch(() => {});
      }
      r72++;
    }

    for (const s of remind24h) {
      if (await botSafetyGuardService.isGloballyPaused(s.tenant_id)) continue;
      await vipClubRepository.markReminderSent(s.id, '24h');
      const conn = sessionManager.resolveSocketForGroup(s.tenant_id, s.member_jid || `${s.member_phone}@s.whatsapp.net`);
      if (conn) {
        const renewUrl = s.plan_slug ? `${base}/vip/${s.plan_slug}` : '';
        await sendQueue
          .sendHumanizedText(
            conn.instanceId,
            conn.sock,
            s.member_jid || `${s.member_phone}@s.whatsapp.net`,
            `⚠️ *ÚLTIMO AVISO VIP*: seu acesso ao *${s.plan_name || 'Clube VIP'}* vence em menos de 24 horas!\n${renewUrl ? `Renove agora via PIX para não perder sua vaga: ${renewUrl}` : 'Envie !vip no grupo para renovar.'}`
          )
          .catch(() => {});
      }
      r24++;
    }

    for (const s of expiredBeyondGrace) {
      if (await botSafetyGuardService.isGloballyPaused(s.tenant_id)) continue;
      await vipClubRepository.setSubscriptionStatus(s.tenant_id, s.id, 'EXPIRED');
      let targetGroupIds: string[] = [];
      try {
        targetGroupIds = JSON.parse(s.plan_target_group_ids_json || '[]');
      } catch {}
      const groups = targetGroupIds.length > 0 ? await groupsRepository.findGroupsByIds(s.tenant_id, targetGroupIds) : [];
      const memberJid = s.member_jid || `${s.member_phone}@s.whatsapp.net`;

      for (const g of groups) {
        const conn = sessionManager.resolveSocketForGroup(s.tenant_id, g.group_jid, g.assigned_instance_id || null);
        if (conn && g.bot_is_admin) {
          await moderationEngine.kickMemberSafely(conn.sock, g.group_jid, memberJid).catch(() => {});
        }
      }
      await logService
        .record({
          tenantId: s.tenant_id,
          category: 'billing',
          severity: 'warn',
          targetName: s.member_name || s.member_phone,
          title: `Assinatura VIP expirada (após carência): ${s.member_name || s.member_phone}`,
          actionTaken: 'vip_subscription_expired_kicked',
          details: { subId: s.id, planName: s.plan_name, groupsCount: groups.length },
        })
        .catch(() => {});
      kicked++;
    }

    return { reminded72h: r72, reminded24h: r24, expiredKicked: kicked };
  }
}

export const vipClubService = new VipClubService();
