import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { query } from '../database/connection.js';
import { whatsapp } from './whatsapp.js';
import { userService } from '../modules/users/user.service.js';

export interface PixPaymentResponse {
  paymentId: string;
  status: string;
  qrCode: string;
  qrCodeBase64: string;
  ticketUrl?: string;
  amount: number;
  expiresAt?: string;
}

class MercadoPagoService {
  private get accessToken(): string {
    return process.env.MERCADO_PAGO_ACCESS_TOKEN || '';
  }

  private get webhookSecret(): string {
    return process.env.MERCADO_PAGO_WEBHOOK_SECRET || '';
  }

  private get defaultWebhookUrl(): string {
    return process.env.MERCADO_PAGO_WEBHOOK_URL || 'https://academia-oracular.web.app/api/payments/webhook';
  }

  public verifyWebhookSignature(body: any, queryParams: any, headers: Record<string, unknown>): boolean {
    if (!this.webhookSecret) return false;
    const signature = String(headers['x-signature'] || headers['X-Signature'] || '');
    const requestId = String(headers['x-request-id'] || headers['X-Request-Id'] || '');
    const paymentId = String(body?.data?.id || queryParams?.id || queryParams?.['data.id'] || '');
    if (!signature || !requestId || !paymentId) return false;

    const values = Object.fromEntries(
      signature.split(',').map((part) => {
        const [key, value] = part.trim().split('=');
        return [key, value];
      })
    );
    const timestamp = values.ts;
    const receivedHash = values.v1;
    if (!timestamp || !receivedHash) return false;

    const manifest = `id:${paymentId};request-id:${requestId};ts:${timestamp};`;
    const expectedHash = crypto.createHmac('sha256', this.webhookSecret).update(manifest).digest('hex');
    const received = Buffer.from(receivedHash, 'utf8');
    const expected = Buffer.from(expectedHash, 'utf8');
    return received.length === expected.length && crypto.timingSafeEqual(received, expected);
  }

  /**
   * Cria uma cobrança PIX dinâmica no Mercado Pago
   */
  public async createPixPayment(user: {
    id: string;
    name: string;
    email?: string | null;
    phone?: string | null;
  }, plan?: {
    name?: string;
    value?: number;
  }): Promise<PixPaymentResponse> {
    if (!this.accessToken) {
      throw new Error('MERCADO_PAGO_ACCESS_TOKEN não configurado no servidor.');
    }

    const amount = Number(plan?.value) > 0 ? Number(plan?.value) : 97.00;
    const planName = plan?.name || 'Licença Admin Vitalício / Mensal';
    const competence = new Date().toISOString().slice(0, 7);
    try {
      const existing: any[] = await query(
        `SELECT external_payment_id AS paymentId, status, qr_code AS qrCode,
                qr_code_base64 AS qrCodeBase64, amount, created_at
         FROM payments
         WHERE user_id = ? AND plan_name = ? AND amount = ? AND status IN ('pending', 'in_process')
         ORDER BY created_at DESC LIMIT 1`,
        [user.id, planName, amount]
      );
      const pending = existing[0];
      if (pending?.paymentId && pending.qrCode) {
        return {
          paymentId: String(pending.paymentId),
          status: String(pending.status),
          qrCode: String(pending.qrCode),
          qrCodeBase64: String(pending.qrCodeBase64 || ''),
          amount: Number(pending.amount),
        };
      }
    } catch (dbErr) {
      console.warn('[MercadoPago] Não foi possível consultar PIX pendente:', dbErr);
    }
    const email = (user.email && user.email.includes('@')) ? user.email.trim() : 'cliente@botwhatsapp.local';
    const nameParts = user.name.trim().split(' ');
    const firstName = nameParts[0] || 'Cliente';
    const lastName = nameParts.slice(1).join(' ') || 'Assinante';

    const idempotencyKey = `pix_${user.id}_${competence}_${amount.toFixed(2)}`;
    const payload = {
      transaction_amount: amount,
      description: `Ativação ${planName} - Bot WhatsApp`,
      payment_method_id: 'pix',
      notification_url: this.defaultWebhookUrl,
      payer: {
        email,
        first_name: firstName,
        last_name: lastName,
      },
      metadata: {
        user_id: user.id,
        user_name: user.name,
        user_phone: user.phone || '',
        plan_name: planName,
        plan_value: amount,
      },
    };

    const response = await fetch('https://api.mercadopago.com/v1/payments', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(payload),
    });

    const data: any = await response.json();

    if (!response.ok) {
      const msg = data?.message || data?.cause?.[0]?.description || 'Erro desconhecido ao gerar PIX no Mercado Pago';
      console.error('[MercadoPago] Erro ao criar PIX:', data);
      throw new Error(`Falha no Mercado Pago: ${msg}`);
    }

    const txData = data.point_of_interaction?.transaction_data;
    const qrCode = txData?.qr_code || '';
    const qrCodeBase64 = txData?.qr_code_base64 || '';
    const ticketUrl = txData?.ticket_url;
    const paymentId = String(data.id);
    const status = data.status || 'pending';

    // Salva na tabela payments
    const localId = uuidv4();
    try {
      await query(
        `INSERT INTO payments (
          id, user_id, external_payment_id, amount, status, payment_method,
          qr_code, qr_code_base64, payer_email, payer_phone, plan_name
        ) VALUES (?, ?, ?, ?, ?, 'pix', ?, ?, ?, ?, ?)`,
        [
          localId,
          user.id,
          paymentId,
          amount,
          status,
          qrCode,
          qrCodeBase64,
          email,
          user.phone || null,
          planName,
        ]
      );
      await query(
        `INSERT INTO billing_invoices
          (id, user_id, competence, amount, status, external_payment_id, due_at)
         VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 3 DAY))
         ON DUPLICATE KEY UPDATE
           external_payment_id = VALUES(external_payment_id),
           amount = VALUES(amount),
           status = IF(status = 'approved', status, VALUES(status))`,
        [uuidv4(), user.id, competence, amount, status === 'approved' ? 'approved' : 'pending', paymentId]
      );
    } catch (dbErr) {
      console.warn('[MercadoPago] Aviso ao registrar tabela payments:', dbErr);
    }

    return {
      paymentId,
      status,
      qrCode,
      qrCodeBase64,
      ticketUrl,
      amount,
      expiresAt: data.date_of_expiration,
    };
  }

  /**
   * Consulta o status de um pagamento diretamente na API do Mercado Pago
   */
  public async getPaymentStatus(paymentId: string): Promise<{ status: string; approved: boolean; amount?: number }> {
    if (!this.accessToken) {
      throw new Error('MERCADO_PAGO_ACCESS_TOKEN não configurado.');
    }

    const response = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
      headers: {
        'Authorization': `Bearer ${this.accessToken}`,
      },
    });

    if (!response.ok) {
      throw new Error(`Erro ao consultar pagamento ${paymentId} no Mercado Pago.`);
    }

    const data: any = await response.json();
    const isApproved = data.status === 'approved';

    if (isApproved) {
      await this.processApprovedPayment(data);
    }

    return {
      status: data.status,
      approved: isApproved,
      amount: data.transaction_amount,
    };
  }

  /**
   * Processa notificação recebida via Webhook do Mercado Pago
   */
  public async processWebhook(body: any, queryParams: any): Promise<{ handled: boolean; status?: string }> {
    console.log('[MercadoPago Webhook] Notificação recebida:', { body, queryParams });

    // Mercado Pago pode enviar { action: 'payment.updated', data: { id: '...' } } ou query params ?id=...&topic=payment
    let paymentId = body?.data?.id || queryParams?.id || queryParams?.['data.id'];
    const topic = body?.type || body?.action || queryParams?.topic;

    if (!paymentId && topic === 'payment') {
      paymentId = queryParams?.id;
    }

    if (!paymentId) {
      return { handled: false };
    }

    const statusResult = await this.getPaymentStatus(String(paymentId));
    return { handled: true, status: statusResult.status };
  }

  /**
   * Executa a baixa automática e promove o usuário para Admin imediatamente
   */
  public async processApprovedPayment(mpPaymentData: any): Promise<void> {
    const paymentId = String(mpPaymentData.id);
    const userId = mpPaymentData.metadata?.user_id;
    const amount = mpPaymentData.transaction_amount || 0;
    const planName = mpPaymentData.metadata?.plan_name || 'Plano Profissional Ilimitado';

    console.log(`[MercadoPago] Pagamento ${paymentId} APROVADO! Usuário: ${userId}`);

    // 1. Atualiza registro na tabela payments
    try {
      const registeredRows: any[] = await query(
        `SELECT user_id, amount, status FROM payments WHERE external_payment_id = ? LIMIT 1`,
        [paymentId]
      );
      const registered = registeredRows[0];
      if (!registered) {
        console.error(`[MercadoPago] Pagamento ${paymentId} não possui cobrança local correspondente.`);
        return;
      }
      if (Math.abs(Number(registered.amount) - Number(amount)) > 0.01) {
        console.error(`[MercadoPago] Valor divergente no pagamento ${paymentId}; baixa rejeitada.`);
        return;
      }
      const result: any = await query(
        `UPDATE payments SET status = 'approved', paid_at = NOW()
         WHERE external_payment_id = ? AND status <> 'approved'`,
        [paymentId]
      );
      if (result?.affectedRows === 0) {
        return;
      }
      await query(
        `UPDATE billing_invoices
         SET status = 'approved', paid_at = NOW()
         WHERE external_payment_id = ?`,
        [paymentId]
      );
      if (!userId || userId !== registered.user_id) {
        console.error(`[MercadoPago] Usuário divergente no metadata do pagamento ${paymentId}; baixa rejeitada.`);
        return;
      }
    } catch (e) {
      console.error('[MercadoPago] Não foi possível validar a cobrança local; baixa interrompida:', e);
      return;
    }

    if (!userId) {
      console.warn('[MercadoPago] Usuário não identificado no metadata do pagamento:', paymentId);
      return;
    }

    // 2. Promove usuário no MySQL e reativa a conta imediatamente
    try {
      await query(
        `UPDATE users
         SET role = 'admin',
             is_active = 1,
             is_trial = 0,
             trial_ends_at = NULL,
             billing_status = 'active',
             plan_name = ?,
             plan_value = ?,
             updated_at = NOW()
         WHERE id = ?`,
        [planName, amount, userId]
      );
    } catch (dbErr) {
      console.error('[MercadoPago] Erro ao promover usuário no MySQL:', dbErr);
    }

    // 3. Atualiza também no repositório de usuários (local/fallback)
    try {
      await userService.promoteToAdmin(userId, 'mercadopago_auto_webhook');
    } catch (e) {
      console.warn('[MercadoPago] Aviso ao sincronizar promoteToAdmin local:', e);
    }

    // 4. Busca dados do usuário para notificações WhatsApp
    let userPhone: string | null = null;
    let userName: string = 'Cliente';

    try {
      const userRows: any[] = await query(`SELECT name, phone FROM users WHERE id = ? LIMIT 1`, [userId]);
      if (userRows.length > 0) {
        userName = userRows[0].name || userName;
        userPhone = userRows[0].phone || null;
      }
    } catch {
      userName = mpPaymentData.metadata?.user_name || userName;
      userPhone = mpPaymentData.metadata?.user_phone || null;
    }

    // 5. Notifica o Cliente via WhatsApp (se tiver telefone)
    if (userPhone && whatsapp.getStatus().status === 'connected') {
      try {
        const cleanPhone = userPhone.replace(/\D/g, '');
        const clientJid = `${cleanPhone}@s.whatsapp.net`;
        const clientMsg =
          `🎉 *PAGAMENTO CONFIRMADO COM SUCESSO!*\n\n` +
          `Olá *${userName}*,\n` +
          `Seu pagamento de *R$ ${Number(amount).toFixed(2)}* via PIX foi confirmado pelo Mercado Pago.\n\n` +
          `✨ *Sua conta foi ATIVADA como ADMINISTRADOR!*\n` +
          `🚀 Todos os recursos, disparos em massa, IA e campanhas estão *100% LIBERADOS E ILIMITADOS*.\n\n` +
          `Acesse o sistema agora mesmo e aproveite!`;
        await whatsapp.sendMessage(clientJid, clientMsg);
      } catch (err) {
        console.warn('[MercadoPago] Falha ao enviar WhatsApp para o cliente:', err);
      }
    }

    // 6. Notifica o Dono do Sistema via WhatsApp (5521991661881)
    if (whatsapp.getStatus().status === 'connected') {
      try {
        const ownerJid = '5521991661881@s.whatsapp.net';
        const ownerMsg =
          `💰 *NOVO PAGAMENTO PIX APROVADO! (Mercado Pago)*\n\n` +
          `👤 *Cliente:* ${userName}\n` +
          `📱 *Telefone:* ${userPhone || 'Não informado'}\n` +
          `💵 *Valor:* R$ ${Number(amount).toFixed(2)}\n` +
          `📦 *Plano:* ${planName}\n` +
          `🆔 *ID Transação:* ${paymentId}\n\n` +
          `⚡ *Ação Automática:* O usuário foi promovido a *ADMIN* e o teto de testes foi removido.`;
        await whatsapp.sendMessage(ownerJid, ownerMsg);
      } catch (err) {
        console.warn('[MercadoPago] Falha ao enviar WhatsApp para o dono:', err);
      }
    }
  }
}

export const mercadoPagoService = new MercadoPagoService();
export const mercadopagoService = mercadoPagoService;
