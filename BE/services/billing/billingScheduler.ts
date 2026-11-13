import { exec, query } from '../../../BD/connection.js';
import { logService } from '../audit/logService.js';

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

    // 2. Assinaturas ativas vencidas (apos 48h de tolerancia para webhook de renovacao automatica) -> PAST_DUE
    const expiredActive = await query<any>(
      `SELECT id, name FROM tenants
       WHERE subscription_status = 'ACTIVE'
         AND current_period_end IS NOT NULL
         AND DATE_ADD(current_period_end, INTERVAL 48 HOUR) < NOW()`
    );
    for (const t of expiredActive) {
      await exec(`UPDATE tenants SET subscription_status = 'PAST_DUE' WHERE id = ?`, [t.id]);
      await logService.record({
        tenantId: t.id,
        category: 'billing',
        severity: 'warn',
        title: `Fatura mensal em aberto para "${t.name}" — acesso suspenso até regularização`,
        actionTaken: 'subscription_past_due',
      });
    }
  }
}

export const billingScheduler = new BillingScheduler();
