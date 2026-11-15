import { exec, query } from '../../../BD/connection.js';
import { env } from '../../config/env.js';
import { logService } from '../audit/logService.js';
import { emailService } from '../emailService.js';
import { escapeHtml } from '../security/urlSafety.js';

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
    const expiredTrials = await query<any>(
      `SELECT id, name FROM tenants
       WHERE subscription_status = 'TRIAL' AND trial_ends_at IS NOT NULL AND trial_ends_at < NOW()`
    );
    for (const t of expiredTrials) {
      await exec(`UPDATE tenants SET subscription_status = 'PAST_DUE' WHERE id = ?`, [t.id]);
      await logService.record({
        tenantId: t.id,
        category: 'billing',
        severity: 'warn',
        title: `Período de teste expirado para "${t.name}" — aguardando assinatura`,
        actionTaken: 'trial_expired_past_due',
      });
    }

    // 2. Lembrete automático de renovação/vencimento (até 48h antes de vencer) via E-mail e registro
    const expiringSoon = await query<any>(
      `SELECT t.id, t.name, t.auto_renew, t.current_period_end, u.email, u.name AS owner_name
       FROM tenants t
       LEFT JOIN users u ON u.id = t.owner_user_id
       WHERE t.subscription_status = 'ACTIVE'
         AND t.current_period_end IS NOT NULL
         AND t.current_period_end > NOW()
         AND t.current_period_end <= DATE_ADD(NOW(), INTERVAL 48 HOUR)`
    );
    for (const t of expiringSoon) {
      const recentReminder = await query<any>(
        `SELECT id FROM audit_logs
         WHERE tenant_id = ? AND action_taken = 'renewal_reminder_sent'
           AND created_at >= DATE_SUB(NOW(), INTERVAL 3 DAY)
         LIMIT 1`,
        [t.id]
      ).catch(() => []);
      if (recentReminder.length > 0) continue;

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
    const expiredActive = await query<any>(
      `SELECT id, name FROM tenants
       WHERE subscription_status = 'ACTIVE'
         AND current_period_end IS NOT NULL
         AND current_period_end < NOW()`
    );
    for (const t of expiredActive) {
      await exec(`UPDATE tenants SET subscription_status = 'PAST_DUE' WHERE id = ?`, [t.id]);
      await logService.record({
        tenantId: t.id,
        category: 'billing',
        severity: 'warn',
        title: `Fatura vencida para "${t.name}" — período de carência de 3 dias iniciado`,
        actionTaken: 'subscription_grace_period_started',
      });
    }

    // 4. Carência de 3 dias (72h) encerrada sem pagamento -> SUSPENDED
    const graceExpired = await query<any>(
      `SELECT id, name FROM tenants
       WHERE subscription_status = 'PAST_DUE'
         AND current_period_end IS NOT NULL
         AND DATE_ADD(current_period_end, INTERVAL 72 HOUR) < NOW()`
    );
    for (const t of graceExpired) {
      await exec(`UPDATE tenants SET subscription_status = 'SUSPENDED' WHERE id = ?`, [t.id]);
      await logService.record({
        tenantId: t.id,
        category: 'billing',
        severity: 'warn',
        title: `Carência de 3 dias encerrada para "${t.name}" — acesso suspenso até regularização`,
        actionTaken: 'subscription_suspended_after_grace',
      });
    }
  }
}

export const billingScheduler = new BillingScheduler();
