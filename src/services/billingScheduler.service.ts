import { query } from '../database/connection.js';
import { whatsapp } from './whatsapp.js';
import { storage } from './storage.js';
import { emailProvidersService } from './emailProviders.service.js';
import { mercadopagoService, PixPaymentResponse } from './mercadopago.service.js';
import { InstancePoolService } from './instancePool.js';
import { whatsappSessionManager } from './whatsappSessionManager.js';

export interface BillingNotificationResult {
  userId: string;
  userName: string;
  dueDay: number;
  daysRemaining: number;
  notifiedUser: boolean;
  notifiedAdmin: boolean;
  type: '5_days_before' | '1_day_before' | 'due_today' | 'overdue' | 'blocked';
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

        // Mantém a data vencida no mês atual para contar o atraso corretamente.
        let dueDate = new Date(currentYear, currentMonth, dueDay, 23, 59, 59);

        const diffTime = dueDate.getTime() - today.getTime();
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        const overdueDays = Math.max(0, Math.floor((today.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24)));

        let notificationType: BillingNotificationResult['type'] | null = null;
        let baseSubject = '';
        let baseReason = '';

        if (diffDays === 5) {
          notificationType = '5_days_before';
          baseSubject = 'Lembrete de Vencimento em 5 Dias';
          baseReason = `Sua fatura de ${planName} (${formattedValue}) vencerá em 5 dias (dia ${dueDay}).`;
        } else if (diffDays === 1) {
          notificationType = '1_day_before';
          baseSubject = 'Atenção: Vencimento Amanhã';
          baseReason = `Sua fatura de ${planName} (${formattedValue}) vence amanhã (dia ${dueDay}).`;
        } else if (diffDays === 0) {
          notificationType = 'due_today';
          baseSubject = 'Vencimento Hoje';
          baseReason = `Sua fatura de ${planName} (${formattedValue}) vence HOJE (dia ${dueDay}).`;
        } else if (diffDays < 0 && overdueDays >= 3) {
          notificationType = 'blocked';
          baseSubject = 'Acesso Bloqueado por Inadimplência (Tolerância de 3 Dias Expirada)';
          baseReason = `Sua fatura de ${planName} (${formattedValue}) está vencida há ${overdueDays} dia(s). A tolerância de 3 dias expirou e o sistema foi suspenso e bloqueado.`;
          await query(
            `UPDATE users SET billing_status = 'blocked', is_active = 0 WHERE id = ?`,
            [u.id]
          );

          // Efetua a desconexão imediata das instâncias Baileys do usuário inadimplente
          try {
            const allInst = await InstancePoolService.listInstances();
            for (const inst of allInst) {
              if (inst.userId === u.id) {
                await whatsappSessionManager.disconnect(inst.id).catch(() => {});
              }
            }
          } catch {}
        } else if (diffDays < 0) {
          notificationType = 'overdue';
          baseSubject = 'Fatura Vencida';
          baseReason = `Sua fatura de ${planName} (${formattedValue}) venceu no dia ${dueDay}. Regularize agora para evitar a suspensão imediata do sistema.`;
        }

        if (notificationType) {
          // 1. Gera ou recupera a cobrança PIX do Mercado Pago para o cliente pagar na hora
          let pixInfo: PixPaymentResponse | null = null;
          try {
            pixInfo = await mercadopagoService.createPixPayment(
              { id: u.id, name: u.name, email: u.email, phone: u.phone },
              { name: planName, value: planValue }
            );
          } catch (pixErr: any) {
            console.warn(`[BILLING SCHEDULER] Não foi possível gerar PIX automático para ${u.name}:`, pixErr?.message);
          }

          let userMessage = '';
          if (notificationType === 'blocked') {
            userMessage =
              `🚫 *ACESSO BLOQUEADO POR FALTA DE PAGAMENTO*\n\n` +
              `Olá *${u.name}*,\n` +
              `Identificamos que a fatura do seu plano *${planName}* no valor de *${formattedValue}* está vencida há ${overdueDays} dia(s).\n\n` +
              `⚠️ *Todas as automações, envios e instâncias foram suspensas.* O acesso só será liberado automaticamente após a confirmação do pagamento.\n\n` +
              (pixInfo?.qrCode
                ? `📋 *PAGUE VIA PIX COPIA E COLA:*\n\`\`\`${pixInfo.qrCode}\`\`\`\n\n` +
                  `💡 *Como pagar:* Copie o código acima, abra o aplicativo do seu banco, escolha *PIX > Pix Copia e Cola* e confirme. A liberação do sistema é instantânea!`
                : `📱 Entre em contato imediatamente com o suporte para reativar seu acesso: +55 21 99166-1881`);
          } else {
            userMessage =
              `💳 *FATURA DO SISTEMA - MERCADO PAGO*\n\n` +
              `Olá *${u.name}*,\n` +
              `${baseReason}\n\n` +
              `📦 *Plano:* ${planName}\n` +
              `💰 *Valor:* ${formattedValue}\n` +
              `📅 *Vencimento:* Dia ${dueDay}\n\n` +
              (pixInfo?.qrCode
                ? `📋 *CÓDIGO PIX COPIA E COLA:*\n\`\`\`${pixInfo.qrCode}\`\`\`\n\n` +
                  `💡 *Instruções:* Copie o código acima e pague em qualquer banco. O sistema identifica a baixa automaticamente pelo Mercado Pago e mantém suas ferramentas ativas!`
                : `📱 Chame o suporte para obter sua chave PIX: +55 21 99166-1881`);
          }

          const adminMessage =
            `💰 *ALERTA FINANCEIRO (${notificationType.toUpperCase()})*\n\n` +
            `Cliente: *${u.name}* (@${u.username})\n` +
            `Telefone: +${u.phone}\n` +
            `Plano: ${planName} (${formattedValue})\n` +
            `Status: ${notificationType === 'blocked' ? '🚫 BLOQUEADO POR INADIMPLÊNCIA' : '⏳ Cobrança enviada com PIX'}`;

          // Verifica se já notificou hoje para evitar duplicidade
          const lastNotif = u.last_billing_notified_at ? new Date(u.last_billing_notified_at) : null;
          const alreadyNotifiedToday = lastNotif && lastNotif.toDateString() === today.toDateString();

          if (!alreadyNotifiedToday) {
            let notifiedUser = false;
            let notifiedAdmin = false;

            // Notifica o Cliente via WhatsApp
            const cleanUserPhone = String(u.phone || '').replace(/\D/g, '');
            if (cleanUserPhone && whatsapp.isReady()) {
              try {
                await whatsapp.sendMessage(`${cleanUserPhone}@s.whatsapp.net`, userMessage);
                notifiedUser = true;
              } catch {}
            }

            // Notifica o Administrador via WhatsApp
            if (whatsapp.isReady()) {
              try {
                await whatsapp.sendMessage(`${this.adminPhone}@s.whatsapp.net`, adminMessage);
                notifiedAdmin = true;
              } catch {}
            }

            // Notifica via E-mail
            try {
              if (u.email) {
                await emailProvidersService.dispatchEmail(
                  [u.email],
                  `Fatura ${planName} - ${baseSubject}`,
                  userMessage,
                  `<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b;">
                    <h2>${baseSubject}</h2>
                    <p>Olá <strong>${u.name}</strong>,</p>
                    <p>${baseReason}</p>
                    <p><strong>Valor:</strong> ${formattedValue}<br/><strong>Plano:</strong> ${planName}</p>
                    ${pixInfo?.qrCode ? `<div style="background: #f1f5f9; padding: 12px; border-radius: 8px; font-family: monospace; word-break: break-all; margin: 15px 0;"><strong>Código PIX Copia e Cola:</strong><br/>${pixInfo.qrCode}</div>` : ''}
                    <p>Após pagar pelo PIX, o sistema do Mercado Pago identifica em instantes e libera seu acesso.</p>
                  </div>`
                );
              }
              await emailProvidersService.dispatchEmail(
                [this.adminEmail],
                `Financeiro: ${u.name} (${notificationType})`,
                adminMessage,
                `<p style="font-family: sans-serif; line-height: 1.5;">${adminMessage.replace(/\n/g, '<br/>')}</p>`
              );
            } catch {}

            // Registra no Centro de Notificações Interno
            storage.addNotification(
              'system',
              `Fatura: ${u.name} (${notificationType})`,
              adminMessage
            );

            // Atualiza last_billing_notified_at no banco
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
