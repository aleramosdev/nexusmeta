import { query } from '../database/connection.js';
import { whatsapp } from './whatsapp.js';
import { AlertNotificationService } from './alertNotification.js';

export interface AbandonedPaymentRecord {
  id: string;
  userId: string;
  userName: string;
  userPhone: string;
  payerPhone: string;
  payerEmail: string;
  amount: number;
  paymentMethod: string;
  planName: string;
  qrCode?: string | null;
  createdAt: string;
}

export interface FunnelStats {
  totalPending: number;
  remindersSent: number;
  recoveredCount: number;
  recoveredAmount: number;
  conversionRate: number;
}

export class AbandonedCheckoutService {
  private static instance: AbandonedCheckoutService;
  private intervalTimer: NodeJS.Timeout | null = null;
  private isProcessing = false;
  private adminPhone = '5521991661881';

  public static getInstance(): AbandonedCheckoutService {
    if (!AbandonedCheckoutService.instance) {
      AbandonedCheckoutService.instance = new AbandonedCheckoutService();
    }
    return AbandonedCheckoutService.instance;
  }

  /**
   * Inicia o monitor de recuperação de pagamentos e PIX abandonados
   */
  public startFunnelScheduler(): void {
    if (this.intervalTimer) return;

    // Checa a cada 5 minutos
    this.intervalTimer = setInterval(() => {
      this.processAbandonedCheckouts().catch((err) => {
        console.error('[ABANDONED FUNNEL] Erro ao processar checkouts abandonados:', err?.message || err);
      });
    }, 5 * 60 * 1000);

    // Executa uma checagem inicial após 45 segundos do boot
    setTimeout(() => {
      this.processAbandonedCheckouts().catch(() => {});
    }, 45000);

    console.log('[ABANDONED FUNNEL] Motor de Recuperação de PIX e Checkout Ativo (Checagem a cada 5m).');
  }

  public stopFunnelScheduler(): void {
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
  }

  /**
   * Localiza pagamentos pendentes criados há mais de 15 minutos e envia mensagem cordial no WhatsApp
   */
  public async processAbandonedCheckouts(): Promise<{ processed: number; sent: number }> {
    if (this.isProcessing) return { processed: 0, sent: 0 };
    this.isProcessing = true;

    let processed = 0;
    let sent = 0;

    try {
      // Busca pagamentos pendentes entre 15 min e 24 horas atrás que ainda não receberam lembrete
      const rows: any[] = await query(`
        SELECT 
          p.id, p.user_id, p.amount, p.payment_method, p.qr_code, 
          p.payer_phone, p.payer_email, p.plan_name, p.created_at,
          u.name as user_name, u.phone as user_phone
        FROM payments p
        JOIN users u ON p.user_id = u.id
        WHERE p.status = 'pending'
          AND p.created_at <= DATE_SUB(NOW(), INTERVAL 15 MINUTE)
          AND p.created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
          AND (p.abandoned_reminder_sent = FALSE OR p.abandoned_reminder_sent IS NULL)
        ORDER BY p.created_at ASC
        LIMIT 20
      `);

      for (const row of rows) {
        processed++;
        const targetPhone = (row.payer_phone || row.user_phone || '').replace(/\D/g, '');
        if (!targetPhone || targetPhone.length < 10) {
          // Marca para não reprocessar repetidamente registro sem telefone
          await query('UPDATE payments SET abandoned_reminder_sent = TRUE, last_reminder_at = NOW() WHERE id = ?', [row.id]);
          continue;
        }

        const customerName = row.user_name || 'Cliente';
        const planName = row.plan_name || 'Plano Pro';
        const formattedAmount = Number(row.amount || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
        const isPix = row.payment_method === 'pix';

        let messageText = '';

        if (isPix && row.qr_code) {
          messageText =
            `Olá, *${customerName}*! Tudo bem? 😊\n\n` +
            `Notamos que você iniciou a ativação do seu plano *${planName}* no *NexusMeta AI*, mas o pagamento de *${formattedAmount}* via PIX ainda não foi confirmado.\n\n` +
            `⚠️ *Atenção:* O código PIX tem validade limitada e pode expirar em breve. Se você já abriu o app do banco ou quer pagar agora, segue o código *Copia e Cola* atualizado:\n\n` +
            `\`\`\`${row.qr_code}\`\`\`\n\n` +
            `💬 *Precisa de ajuda?*\n` +
            `- Caso prefira pagar via Cartão de Crédito ou Débito;\n` +
            `- Ou precise de nota fiscal / suporte técnico;\n\n` +
            `Basta me responder diretamente aqui que te ajudo na hora! 🚀`;
        } else {
          messageText =
            `Olá, *${customerName}*! Tudo bem? 😊\n\n` +
            `Notamos que você iniciou a assinatura do seu plano *${planName}* no *NexusMeta AI* (${formattedAmount}), mas a finalização ainda está pendente.\n\n` +
            `Gostaríamos de saber se ocorreu alguma dúvida ou instabilidade no momento do pagamento.\n\n` +
            `Se você preferir pagar via *PIX com ativação instantânea* ou precisar de auxílio com as configurações do seu bot, responda a esta mensagem para que nossa equipe te atenda imediatamente! 🚀`;
        }

        let dispatchSuccess = false;

        // Dispara pelo Baileys se estiver conectado
        if (whatsapp.isReady()) {
          try {
            await whatsapp.sendMessage(`${targetPhone}@s.whatsapp.net`, messageText);
            dispatchSuccess = true;
            sent++;
          } catch (sendErr: any) {
            console.warn(`[ABANDONED FUNNEL] Falha ao enviar lembrete para ${targetPhone}:`, sendErr?.message || sendErr);
          }
        }

        // Atualiza status do lembrete no banco
        await query(
          'UPDATE payments SET abandoned_reminder_sent = TRUE, last_reminder_at = NOW() WHERE id = ?',
          [row.id]
        );

        // Notifica o administrador sobre o follow-up
        if (dispatchSuccess) {
          const adminNotice =
            `🔔 *[FUNIL DE RECUPERAÇÃO DE VENDAS]*\n\n` +
            `Lembrete de checkout enviado automaticamente!\n` +
            `👤 Cliente: *${customerName}*\n` +
            `📱 WhatsApp: +${targetPhone}\n` +
            `📦 Plano: ${planName} (${formattedAmount})\n` +
            `💳 Método: ${row.payment_method?.toUpperCase()}\n` +
            `⏱️ Criado há mais de 15 minutos.\n\n` +
            `_O sistema acompanhará a confirmação nas próximas horas._`;

          whatsapp.sendMessage(`${this.adminPhone}@s.whatsapp.net`, adminNotice).catch(() => {});
          AlertNotificationService.sendDiscord('Recuperação de Vendas', adminNotice).catch(() => {});
        }
      }
    } catch (err: any) {
      console.error('[ABANDONED FUNNEL] Erro na execução da varredura:', err);
    } finally {
      this.isProcessing = false;
    }

    return { processed, sent };
  }

  /**
   * Obtém métricas consolidadas do funil de recuperação de checkout
   */
  public async getFunnelStats(): Promise<FunnelStats> {
    try {
      // 1. Total pendente atualmente
      const pendingRows: any[] = await query(`
        SELECT COUNT(*) as count FROM payments WHERE status = 'pending'
      `);
      const totalPending = Number(pendingRows[0]?.count || 0);

      // 2. Lembretes enviados
      const reminderRows: any[] = await query(`
        SELECT COUNT(*) as count FROM payments WHERE abandoned_reminder_sent = TRUE
      `);
      const remindersSent = Number(reminderRows[0]?.count || 0);

      // 3. Recuperados (pagamentos que receberam lembrete e foram aprovados)
      const recoveredRows: any[] = await query(`
        SELECT COUNT(*) as count, COALESCE(SUM(amount), 0) as total_amount 
        FROM payments 
        WHERE abandoned_reminder_sent = TRUE AND status = 'approved'
      `);
      const recoveredCount = Number(recoveredRows[0]?.count || 0);
      const recoveredAmount = Number(recoveredRows[0]?.total_amount || 0);

      const conversionRate = remindersSent > 0 ? Number(((recoveredCount / remindersSent) * 100).toFixed(1)) : 0;

      return {
        totalPending,
        remindersSent,
        recoveredCount,
        recoveredAmount,
        conversionRate,
      };
    } catch (err) {
      console.error('[ABANDONED FUNNEL] Erro ao carregar estatísticas:', err);
      return {
        totalPending: 0,
        remindersSent: 0,
        recoveredCount: 0,
        recoveredAmount: 0,
        conversionRate: 0,
      };
    }
  }
}

export const abandonedCheckoutService = AbandonedCheckoutService.getInstance();
