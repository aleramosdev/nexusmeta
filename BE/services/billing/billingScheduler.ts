import { env } from '../../config/env.js';
import { billingRepository } from '../../repositories/billingRepository.js';
import { inboxRepository } from '../../repositories/inboxRepository.js';
import { logService } from '../audit/logService.js';
import { emailService } from '../emailService.js';
import { escapeHtml } from '../security/urlSafety.js';
import { vipClubService } from './vipClubService.js';

class BillingScheduler {
  private timer: NodeJS.Timeout | null = null;

  public start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.checkSubscriptions().catch((err) => {
        console.error('[BillingScheduler] Erro:', err?.message || err);
      });
    }, 15 * 60 * 1000);
    setTimeout(() => this.checkSubscriptions().catch(() => {}), 15000);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public async checkSubscriptions(): Promise<void> {
    // 1. Trials vencidos -> PAST_DUE
    const expiredTrials = await billingRepository.findExpiredTrials();
    for (const t of expiredTrials) {
      await billingRepository.setTenantSubscriptionStatus(t.id, 'PAST_DUE');
      await logService.record({
        tenantId: t.id,
        category: 'billing',
        severity: 'warn',
        title: `Período de teste expirado para "${t.name}" — aguardando assinatura`,
        actionTaken: 'trial_expired_past_due',
      });
    }

    // 2. Lembrete automático de renovação/vencimento (até 48h antes de vencer) via E-mail e registro
    const expiringSoon = await billingRepository.findActiveExpiringWithinHours(48);
    for (const t of expiringSoon) {
      const recentlySent = await billingRepository.hasRecentRenewalReminder(t.id, 3).catch(() => false);
      if (recentlySent) continue;

      const billingLink = env.publicAppUrl ? `${env.publicAppUrl.replace(/\/$/, '')}/?tab=billing` : '/?tab=billing';
      if (t.email) {
        await emailService
          .sendMail(
            t.email,
            `Lembrete de Renovação — ${t.name}`,
            `<p>Olá <strong>${escapeHtml(t.owner_name || t.name)}</strong>,</p>
             <p>Sua assinatura do NexusWA vence em menos de 48 horas (${new Date(t.current_period_end).toLocaleDateString('pt-BR')}).</p>
             <p>${t.auto_renew ? 'Sua renovação automática está ativa; certifique-se de que seu cartão está liberado.' : 'Acesse sua aba de Assinaturas & Pagamentos para gerar um novo PIX válido por 10 minutos ou cadastrar um cartão.'}</p>
             <p><a href="${escapeHtml(billingLink)}">Acessar Assinaturas &amp; Pagamentos</a></p>`
          )
          .catch(() => {});
      }

      await logService.record({
        tenantId: t.id,
        category: 'billing',
        severity: 'info',
        title: `Lembrete de renovação enviado para "${t.name}" (vence em menos de 48h)`,
        actionTaken: 'renewal_reminder_sent',
        details: { autoRenew: Boolean(t.auto_renew), currentPeriodEnd: t.current_period_end },
      });
    }

    // 3. Assinaturas ativas vencidas -> entram em Período de Carência (PAST_DUE por 3 dias / 72h)
    const expiredActive = await billingRepository.findExpiredActiveSubscriptions();
    for (const t of expiredActive) {
      await billingRepository.setTenantSubscriptionStatus(t.id, 'PAST_DUE');
      await logService.record({
        tenantId: t.id,
        category: 'billing',
        severity: 'warn',
        title: `Fatura vencida para "${t.name}" — período de carência de 3 dias iniciado`,
        actionTaken: 'subscription_grace_period_started',
      });
    }

    // 4. Carência de 3 dias (72h) encerrada sem pagamento -> SUSPENDED
    const graceExpired = await billingRepository.findPastDueBeyondGrace(72);
    for (const t of graceExpired) {
      await billingRepository.setTenantSubscriptionStatus(t.id, 'SUSPENDED');
      await logService.record({
        tenantId: t.id,
        category: 'billing',
        severity: 'warn',
        title: `Carência de 3 dias encerrada para "${t.name}" — acesso suspenso até regularização`,
        actionTaken: 'subscription_suspended_after_grace',
      });
    }

    // 5. Avisos e expiração automática de aluguel de grupos (!aluguel / !renovar)
    const rentals = await inboxRepository.listRentalsNeedingAttention().catch(() => ({
      expiringSoon: [],
      newlyExpired: [],
    }));
    for (const r of rentals.expiringSoon) {
      await inboxRepository.markRentalExpiringNotified(r.id).catch(() => {});
      await logService
        .record({
          tenantId: r.tenant_id,
          category: 'billing',
          severity: 'warn',
          groupJid: r.group_jid,
          title: `Aluguel do grupo vence em menos de 24h (${r.group_jid}) — use !renovar`,
          actionTaken: 'group_rental_expiring_24h',
          details: { expiresAt: r.expires_at },
        })
        .catch(() => {});
    }
    for (const r of rentals.newlyExpired) {
      await inboxRepository.markRentalExpired(r.id).catch(() => {});
      await logService
        .record({
          tenantId: r.tenant_id,
          category: 'billing',
          severity: 'warn',
          groupJid: r.group_jid,
          title: `Aluguel do grupo expirado (${r.group_jid}) — aguardando !renovar PIX`,
          actionTaken: 'group_rental_expired',
          details: { expiresAt: r.expires_at },
        })
        .catch(() => {});
    }

    // 6. Clube VIP Automático (lembretes D-3 / D-1 e remoção após carência)
    await vipClubService.runLifecycleSweep().catch(() => {});
  }
}

export const billingScheduler = new BillingScheduler();
