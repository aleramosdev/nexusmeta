import { query } from '../database/connection.js';
import { whatsapp } from './whatsapp.js';
import { storage } from './storage.js';
import { emailProvidersService } from './emailProviders.service.js';

export interface BillingNotificationResult {
  userId: string;
  userName: string;
  dueDay: number;
  daysRemaining: number;
  notifiedUser: boolean;
  notifiedAdmin: boolean;
  type: '5_days_before' | '1_day_before' | 'due_today' | 'overdue';
}

export class BillingSchedulerService {
  private static instance: BillingSchedulerService;
  private intervalTimer: NodeJS.Timeout | null = null;
  private adminEmail = 'ale.ramos.oliveira@hotmail.com';
  private adminPhone = '5521991661881';

  public static getInstance(): BillingSchedulerService {
    if (!BillingSchedulerService.instance) {
      BillingSchedulerService.instance = new BillingSchedulerService();
    }
    return BillingSchedulerService.instance;
  }

  /**
   * Inicia o agendador de checagem diária de faturas e vencimentos
   */
  public startScheduler(): void {
    if (this.intervalTimer) return;
    // Roda a cada 30 minutos a checagem de trials e faturas
    this.intervalTimer = setInterval(() => {
      this.checkExpiredTrials().catch(() => {});
      this.checkAllBillings().catch((err) => {
        console.error('[BILLING SCHEDULER] Erro na checagem periódica:', err?.message || err);
      });
    }, 30 * 60 * 1000);

    // Executa uma checagem inicial após 30 segundos de inicialização
    setTimeout(() => {
      this.checkExpiredTrials().catch(() => {});
      this.checkAllBillings().catch(() => {});
    }, 30000);

    console.log('[BILLING SCHEDULER] Monitor de vencimentos e notificações de mensalidade ativo.');
  }

  public stopScheduler(): void {
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
  }

  /**
   * Monitora operadores em período de teste e bloqueia automaticamente ao atingir 48 horas
   */
  public async checkExpiredTrials(): Promise<number> {
    let expiredCount = 0;
    try {
      const expiredUsers: any[] = await query(
        `SELECT id, name, phone, username, trial_ends_at, plan_name, plan_value
         FROM users
         WHERE role = 'user' AND is_trial = 1 AND trial_ends_at IS NOT NULL AND trial_ends_at < NOW() AND billing_status != 'blocked'`
      );

      for (const u of expiredUsers) {
        await query(`UPDATE users SET billing_status = 'blocked', is_active = 0 WHERE id = ?`, [u.id]);
        expiredCount++;

        const cleanPhone = String(u.phone || '').replace(/\D/g, '');

        // 1. Notifica o Operador
        if (cleanPhone && whatsapp.isReady()) {
          const userTrialOverMsg = `⏳ *PERÍODO DE TESTE CONCLUÍDO (48h)*\n\n` +
            `Olá ${u.name},\n` +
            `Seu período de teste gratuito no *NexusMeta AI* encerrou com sucesso!\n\n` +
            `Para reativar sua conta, desbloquear envios ilimitados e receber o nível *ADMINISTRADOR*, entre em contato com nosso atendimento oficial:\n` +
            `📱 WhatsApp do Administrador: +55 21 99166-1881\n\n` +
            `Ou responda diretamente esta mensagem para solicitar sua chave PIX de ativação!`;
          whatsapp.sendMessage(`${cleanPhone}@s.whatsapp.net`, userTrialOverMsg).catch(() => {});
        }

        // 2. Notifica o Superadmin (Lead Quente para Fechamento)
        if (whatsapp.isReady()) {
          const adminAlertMsg = `🎯 *LEAD QUENTE - TESTE 48H EXPIRADO!*\n\n` +
            `O operador *${u.name}* concluiu as 48 horas de teste gratuito no *NexusMeta AI*.\n` +
            `📱 WhatsApp: +${cleanPhone}\n` +
            `👤 Login: @${u.username}\n` +
            `📦 Plano Sugerido: ${u.plan_name || 'Plano Profissional'} (R$ ${Number(u.plan_value || 197).toFixed(2)})\n\n` +
            `A conta foi suspensa automaticamente. Entre em contato agora para fechar a assinatura e promovê-lo a Admin no painel!`;
          whatsapp.sendMessage(`${this.adminPhone}@s.whatsapp.net`, adminAlertMsg).catch(() => {});
        }

        console.log(`[BILLING SCHEDULER] Teste de 48h expirado para o operador ${u.name} (@${u.username}). Conta bloqueada e alertas emitidos.`);
      }
    } catch (err: any) {
      console.error('[BILLING SCHEDULER] Erro ao verificar testes expirados:', err?.message || err);
    }
    return expiredCount;
  }

  /**
   * Varre todos os usuários cadastrados e calcula dias restantes para o vencimento
   */
  public async checkAllBillings(): Promise<BillingNotificationResult[]> {
    await this.checkExpiredTrials();
    const results: BillingNotificationResult[] = [];
    const today = new Date();
    const currentDay = today.getDate();
    const currentMonth = today.getMonth();
    const currentYear = today.getFullYear();

    try {
      const users: any[] = await query(
        `SELECT id, username, email, phone, secondary_phone, name, role, is_active,
                payment_due_day, plan_name, plan_value, billing_status, last_billing_notified_at
         FROM users
         WHERE role != 'superhiperadmin'`
      );

      for (const u of users) {
        const dueDay = Number(u.payment_due_day) || 10;
        const planName = u.plan_name || 'Plano Mensal Pro';
        const planValue = Number(u.plan_value) || 0;
        const formattedValue = planValue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

        // Calcula a data de vencimento neste mês
        let dueDate = new Date(currentYear, currentMonth, dueDay, 23, 59, 59);
        // Se o dia do vencimento já passou há mais de 10 dias neste mês, o próximo é no mês seguinte
        if (currentDay > dueDay + 10) {
          dueDate = new Date(currentYear, currentMonth + 1, dueDay, 23, 59, 59);
        }

        const diffTime = dueDate.getTime() - today.getTime();
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

        let notificationType: BillingNotificationResult['type'] | null = null;
        let userMessage = '';
        let adminMessage = '';

        if (diffDays === 5) {
          notificationType = '5_days_before';
          userMessage = `Lembrete de Vencimento: Olá ${u.name}, sua fatura do ${planName} (${formattedValue}) vence em 5 dias (dia ${dueDay}).`;
          adminMessage = `Aviso Financeiro: O plano ${planName} do cliente ${u.name} (${u.phone}) vence em 5 dias (dia ${dueDay} - ${formattedValue}).`;
        } else if (diffDays === 1) {
          notificationType = '1_day_before';
          userMessage = `Atenção: Olá ${u.name}, sua fatura do ${planName} (${formattedValue}) vence amanhã (dia ${dueDay}).`;
          adminMessage = `Aviso Financeiro: O plano ${planName} de ${u.name} vence amanhã (dia ${dueDay} - ${formattedValue}).`;
        } else if (diffDays === 0) {
          notificationType = 'due_today';
          userMessage = `Vencimento Hoje: Olá ${u.name}, sua fatura do ${planName} (${formattedValue}) vence hoje (dia ${dueDay}).`;
          adminMessage = `Aviso Financeiro: A fatura do cliente ${u.name} (${u.phone}) vence hoje (dia ${dueDay} - ${formattedValue}).`;
        } else if (diffDays < 0 && Math.abs(diffDays) <= 3) {
          notificationType = 'overdue';
          userMessage = `Fatura Vencida: Olá ${u.name}, sua fatura do ${planName} venceu no dia ${dueDay}. Regularize seu acesso para evitar pausas.`;
          adminMessage = `Alerta de Inadimplência: O cliente ${u.name} (${u.phone}) está com o plano ${planName} vencido há ${Math.abs(diffDays)} dia(s).`;
        }

        if (notificationType) {
          // Verifica se já notificou hoje para evitar duplicidade
          const lastNotif = u.last_billing_notified_at ? new Date(u.last_billing_notified_at) : null;
          const alreadyNotifiedToday = lastNotif && lastNotif.toDateString() === today.toDateString();

          if (!alreadyNotifiedToday) {
            let notifiedUser = false;
            let notifiedAdmin = false;

            // 1. Notifica o Cliente via WhatsApp (se conectado)
            const cleanUserPhone = String(u.phone || '').replace(/\D/g, '');
            if (cleanUserPhone && whatsapp.isReady()) {
              try {
                await whatsapp.sendMessage(`${cleanUserPhone}@s.whatsapp.net`, userMessage);
                notifiedUser = true;
              } catch {
                // fallback silencioso
              }
            }

            // 2. Notifica o Administrador via WhatsApp
            if (whatsapp.isReady()) {
              try {
                await whatsapp.sendMessage(`${this.adminPhone}@s.whatsapp.net`, adminMessage);
                notifiedAdmin = true;
              } catch {
                // fallback silencioso
              }
            }

            // 3. Notifica o Administrador e Cliente via E-mail
            try {
              if (u.email) {
                await emailProvidersService.dispatchEmail(
                  [u.email],
                  `Lembrete de Mensalidade - ${planName}`,
                  userMessage,
                  `<p style="font-family: sans-serif; line-height: 1.5;">${userMessage.replace(/\n/g, '<br/>')}</p>`
                );
              }
              await emailProvidersService.dispatchEmail(
                [this.adminEmail],
                `Notificação de Vencimento: ${u.name} (${planName})`,
                adminMessage,
                `<p style="font-family: sans-serif; line-height: 1.5;">${adminMessage.replace(/\n/g, '<br/>')}</p>`
              );
            } catch {
              // fallback silencioso
            }

            // 4. Registra no Centro de Notificações Interno
            storage.addNotification(
              'system',
              `Fatura: ${u.name}`,
              adminMessage
            );

            // 5. Atualiza last_billing_notified_at no banco
            await query('UPDATE users SET last_billing_notified_at = NOW() WHERE id = ?', [u.id]);

            results.push({
              userId: u.id,
              userName: u.name,
              dueDay,
              daysRemaining: diffDays,
              notifiedUser,
              notifiedAdmin,
              type: notificationType,
            });
          }
        }
      }
    } catch (err: any) {
      console.error('[BILLING SCHEDULER] Falha ao inspecionar usuários:', err?.message || err);
    }

    return results;
  }
}

export const billingSchedulerService = BillingSchedulerService.getInstance();
