import { v4 as uuidv4 } from 'uuid';
import { env } from '../../config/env.js';
import { exec, query } from '../../../BD/connection.js';
import { logService } from '../audit/logService.js';
import { emailService } from '../emailService.js';
import { cryptoService } from '../security/cryptoService.js';
import { escapeHtml } from '../security/urlSafety.js';
import { tenantService } from '../tenantService.js';

class PaymentService {
  private async resolveSuperAdminProviderSecret(provider: 'mercadopago' | 'paypal' | 'paypal_secret'): Promise<string> {
    const rows = await query<any>(
      `SELECT c.encrypted_key
       FROM tenant_api_credentials c
       INNER JOIN tenants t ON t.id = c.tenant_id
       INNER JOIN users u ON u.id = t.owner_user_id
       WHERE u.role = 'SUPER_ADMIN' AND c.provider = ? AND c.is_active = TRUE
       ORDER BY c.updated_at DESC LIMIT 1`,
      [provider]
    ).catch(() => []);
    if (rows.length > 0 && rows[0].encrypted_key) {
      return cryptoService.decrypt(rows[0].encrypted_key);
    }
    return '';
  }

  private async getMercadoPagoToken(): Promise<string> {
    return (await this.resolveSuperAdminProviderSecret('mercadopago')) || env.mercadoPagoAccessToken;
  }

  private getMercadoPagoNotificationUrl(): string | undefined {
    const raw =
      env.mercadoPagoWebhookUrl ||
      (env.publicAppUrl ? `${env.publicAppUrl.replace(/\/$/, '')}/api/billing/webhook/mercadopago` : '');
    if (!raw) return undefined;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'https:' || /^(localhost|127\.0\.0\.1)$/i.test(parsed.hostname)) {
        return undefined;
      }
      return parsed.toString();
    } catch {
      return undefined;
    }
  }

  private extractBareEmail(raw?: string | null): string {
    const str = String(raw || '').trim();
    const angle = str.match(/<([^>\s]+@[^>\s]+)>/);
    return (angle ? angle[1] : str).trim().toLowerCase();
  }

  private isPublicDeliverableEmail(email?: string | null): boolean {
    const clean = this.extractBareEmail(email);
    if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(clean)) {
      return false;
    }
    const domain = clean.split('@')[1] || '';
    if (/(^|\.)(local|localhost|internal|invalid|test|example|lan)$/i.test(domain)) {
      return false;
    }
    if (/^(example|test|localhost|invalid)\./i.test(domain)) {
      return false;
    }
    return true;
  }

  private async resolveMercadoPagoPayerEmail(tenantId: string, preferredEmail?: string | null): Promise<string> {
    if (this.isPublicDeliverableEmail(preferredEmail)) {
      return this.extractBareEmail(preferredEmail);
    }

    const ownerRows = await query<any>(
      `SELECT u.email
       FROM tenants t
       INNER JOIN users u ON u.id = t.owner_user_id
       WHERE t.id = ? LIMIT 1`,
      [tenantId]
    ).catch(() => []);
    if (ownerRows.length > 0 && this.isPublicDeliverableEmail(ownerRows[0].email)) {
      return this.extractBareEmail(ownerRows[0].email);
    }

    const envCandidates = [env.adminInitialSecondaryEmail, env.smtpFrom, env.smtpUser];
    for (const candidate of envCandidates) {
      if (this.isPublicDeliverableEmail(candidate)) {
        return this.extractBareEmail(candidate);
      }
    }

    return 'pagamentos@nexuswa.com.br';
  }

  private getPayPalBaseUrl(): string {
    return env.paypalMode === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
  }

  public async getPayPalAccessToken(): Promise<string> {
    const clientId = (await this.resolveSuperAdminProviderSecret('paypal')) || env.paypalClientId;
    const clientSecret = (await this.resolveSuperAdminProviderSecret('paypal_secret')) || env.paypalClientSecret;
    if (!clientId || !clientSecret) {
      throw new Error('Credenciais PayPal não configuradas no sistema ou ambiente.');
    }
    const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const res = await fetch(`${this.getPayPalBaseUrl()}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });
    const data: any = await res.json();
    if (!res.ok ||!data.access_token) {
      throw new Error(data.error_description || 'Falha ao autenticar no PayPal');
    }
    return data.access_token;
  }

  public async createMercadoPagoPix(params: {
    tenantId: string;
    planId: string;
    payerEmail: string;
    payerName: string;
  }) {
    const mpToken = await this.getMercadoPagoToken();
    if (!mpToken) {
      throw new Error('Token do Mercado Pago não configurado.');
    }
    const planRows = await query<any>(`SELECT * FROM plans WHERE id = ? LIMIT 1`, [params.planId]);
    if (!planRows.length) throw new Error('Plano não encontrado.');
    const plan = planRows[0];
    const amount = Number(plan.price_monthly);
    const paymentId = uuidv4();

    const payerEmail = await this.resolveMercadoPagoPayerEmail(params.tenantId, params.payerEmail);
    const nameParts = String(params.payerName || 'Cliente NexusWA')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const firstName = nameParts[0] || 'Cliente';
    const lastName = nameParts.slice(1).join(' ') || 'NexusWA';

    const notificationUrl = this.getMercadoPagoNotificationUrl();
    const sendPixRequest = async (emailToSend: string, idempotencyKey: string) => {
      const body: Record<string, any> = {
        transaction_amount: amount,
        description: `Assinatura NexusWA - Plano ${plan.name} (Mensal)`,
        payment_method_id: 'pix',
        external_reference: paymentId,
        payer: {
          email: emailToSend,
          first_name: firstName,
          last_name: lastName,
        },
      };
      if (notificationUrl) {
        body.notification_url = notificationUrl;
      }

      const res = await fetch('https://api.mercadopago.com/v1/payments', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${mpToken}`,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(body),
      });
      const mpData: any = await res.json();
      return { res, mpData };
    };

    let { res, mpData } = await sendPixRequest(payerEmail, paymentId);
    if (!res.ok && payerEmail !== 'pagamentos@nexuswa.com.br') {
      const rawErr = `${mpData?.message || ''} ${JSON.stringify(mpData?.cause || [])}`.toLowerCase();
      if (rawErr.includes('email') || rawErr.includes('payer')) {
        ({ res, mpData } = await sendPixRequest('pagamentos@nexuswa.com.br', `${paymentId}-fallback`));
      }
    }

    if (!res.ok) {
      const causeDesc = Array.isArray(mpData?.cause)
        ? mpData.cause.map((c: any) => c?.description || c?.code).filter(Boolean).join('; ')
        : '';
      console.error('[PaymentService] Erro PIX Mercado Pago:', res.status, mpData?.message, causeDesc);
      throw new Error(causeDesc || mpData?.message || 'Erro ao gerar cobrança PIX no Mercado Pago.');
    }

    const qrCode = mpData?.point_of_interaction?.transaction_data?.qr_code || null;
    const qrBase64 = mpData?.point_of_interaction?.transaction_data?.qr_code_base64 || null;
    const ticketUrl = mpData?.point_of_interaction?.transaction_data?.ticket_url || null;
    if (!qrCode && !qrBase64) {
      console.error('[PaymentService] PIX Mercado Pago retornou sem QR Code:', mpData?.id, mpData?.status_detail);
      throw new Error('Mercado Pago não retornou o código PIX. Verifique se há uma chave PIX cadastrada na conta recebedora.');
    }

    await exec(
      `INSERT INTO payments (
        id, tenant_id, plan_id, gateway, method, external_id, status, amount, currency,
        qr_code, qr_code_base64, checkout_url, metadata_json
      ) VALUES (?, ?, ?, 'mercadopago', 'pix', ?, 'pending', ?, 'BRL', ?, ?, ?, ?)`,
      [
        paymentId,
        params.tenantId,
        params.planId,
        String(mpData.id),
        amount,
        qrCode,
        qrBase64,
        ticketUrl,
        JSON.stringify({ mpStatus: mpData.status }),
      ]
    );

    return {
      paymentId,
      externalId: String(mpData.id),
      amount,
      qrCode,
      qrBase64,
      qrCodeBase64: qrBase64,
      checkoutUrl: ticketUrl,
    };
  }

  public async createMercadoPagoCardSubscription(params: {
    tenantId: string;
    planId: string;
    payerEmail: string;
    backUrl: string;
  }) {
    const mpToken = await this.getMercadoPagoToken();
    if (!mpToken) {
      throw new Error('Token do Mercado Pago não configurado.');
    }
    const planRows = await query<any>(`SELECT * FROM plans WHERE id = ? LIMIT 1`, [params.planId]);
    if (!planRows.length) throw new Error('Plano não encontrado.');
    const plan = planRows[0];
    const amount = Number(plan.price_monthly);
    const paymentId = uuidv4();

    // Cria assinatura recorrente automatica mensal (Cartao de Credito)
    const payerEmail = await this.resolveMercadoPagoPayerEmail(params.tenantId, params.payerEmail);
    const preapprovalBody = {
      reason: `Assinatura Mensal NexusWA - Plano ${plan.name}`,
      external_reference: `${params.tenantId}:${params.planId}:${paymentId}`,
      payer_email: payerEmail,
      auto_recurring: {
        frequency: 1,
        frequency_type: 'months',
        transaction_amount: amount,
        currency_id: 'BRL',
      },
      back_url: params.backUrl,
      status: 'pending',
    };

    const res = await fetch('https://api.mercadopago.com/preapproval', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${mpToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(preapprovalBody),
    });

    const data: any = await res.json();
    if (!res.ok ||!data?.init_point) {
      // Fallback para Checkout Pro (que aceita Debito, Credito e Pix) caso conta MP exija
      return this.createMercadoPagoCheckoutPro(params);
    }

    await exec(
      `INSERT INTO payments (
        id, tenant_id, plan_id, gateway, method, external_id, status, amount, currency, checkout_url, metadata_json
      ) VALUES (?, ?, ?, 'mercadopago', 'subscription', ?, 'pending', ?, 'BRL', ?, ?)`,
      [
        paymentId,
        params.tenantId,
        params.planId,
        String(data.id),
        amount,
        data.init_point,
        JSON.stringify({ type: 'preapproval' }),
      ]
    );

    return {
      paymentId,
      externalId: String(data.id),
      amount,
      checkoutUrl: data.init_point,
      method: 'subscription',
    };
  }

  public async createMercadoPagoCheckoutPro(params: {
    tenantId: string;
    planId: string;
    payerEmail: string;
    backUrl: string;
  }) {
    const mpToken = await this.getMercadoPagoToken();
    if (!mpToken) {
      throw new Error('Token do Mercado Pago não configurado.');
    }
    const planRows = await query<any>(`SELECT * FROM plans WHERE id = ? LIMIT 1`, [params.planId]);
    if (!planRows.length) throw new Error('Plano não encontrado.');
    const plan = planRows[0];
    const amount = Number(plan.price_monthly);
    const paymentId = uuidv4();

    const sep = params.backUrl.includes('?') ? '&' : '?';
    const payerEmail = await this.resolveMercadoPagoPayerEmail(params.tenantId, params.payerEmail);
    const prefBody = {
      items: [
        {
          id: plan.id,
          title: `NexusWA SaaS - Plano ${plan.name} (30 dias)`,
          quantity: 1,
          currency_id: 'BRL',
          unit_price: amount,
        },
      ],
      payer: { email: payerEmail },
      external_reference: `${params.tenantId}:${params.planId}:${paymentId}`,
      back_urls: {
        success: `${params.backUrl}${sep}payment=success`,
        pending: `${params.backUrl}${sep}payment=pending`,
        failure: `${params.backUrl}${sep}payment=failure`,
      },
      auto_return: 'approved',
      notification_url: this.getMercadoPagoNotificationUrl(),
    };

    const res = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${mpToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(prefBody),
    });

    const data: any = await res.json();
    if (!res.ok ||!data?.init_point) {
      throw new Error(data?.message || 'Erro ao gerar checkout de pagamento.');
    }

    await exec(
      `INSERT INTO payments (
        id, tenant_id, plan_id, gateway, method, external_id, status, amount, currency, checkout_url, metadata_json
      ) VALUES (?, ?, ?, 'mercadopago', 'debit_card', ?, 'pending', ?, 'BRL', ?, ?)`,
      [paymentId, params.tenantId, params.planId, String(data.id), amount, data.init_point, JSON.stringify({ type: 'checkout_pro' })]
    );

    return {
      paymentId,
      externalId: String(data.id),
      amount,
      checkoutUrl: data.init_point,
      method: 'checkout_pro',
    };
  }

  public async createPayPalOrder(params: {
    tenantId: string;
    planId: string;
    returnUrl: string;
    cancelUrl: string;
  }) {
    const token = await this.getPayPalAccessToken();
    const planRows = await query<any>(`SELECT * FROM plans WHERE id = ? LIMIT 1`, [params.planId]);
    if (!planRows.length) throw new Error('Plano não encontrado.');
    const plan = planRows[0];
    const amount = Number(plan.price_monthly).toFixed(2);
    const paymentId = uuidv4();

    const res = await fetch(`${this.getPayPalBaseUrl()}/v2/checkout/orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [
          {
            reference_id: paymentId,
            custom_id: `${params.tenantId}:${params.planId}:${paymentId}`,
            description: `NexusWA SaaS - Plano ${plan.name}`,
            amount: { currency_code: plan.currency || 'BRL', value: amount },
          },
        ],
        application_context: {
          return_url: params.returnUrl,
          cancel_url: params.cancelUrl,
        },
      }),
    });

    const data: any = await res.json();
    if (!res.ok ||!data?.id) {
      throw new Error(data?.message || 'Erro ao criar pedido no PayPal');
    }

    const approveLink = (data.links || []).find((l: any) => l.rel === 'approve')?.href || null;

    await exec(
      `INSERT INTO payments (
        id, tenant_id, plan_id, gateway, method, external_id, status, amount, currency, checkout_url, metadata_json
      ) VALUES (?, ?, ?, 'paypal', 'credit_card', ?, 'pending', ?, ?, ?, ?)`,
      [paymentId, params.tenantId, params.planId, data.id, Number(amount), plan.currency || 'BRL', approveLink, JSON.stringify({ paypalStatus: data.status })]
    );

    return {
      paymentId,
      externalId: data.id,
      amount: Number(amount),
      checkoutUrl: approveLink,
    };
  }

  public async capturePayPalOrder(orderId: string) {
    const token = await this.getPayPalAccessToken();
    const res = await fetch(`${this.getPayPalBaseUrl()}/v2/checkout/orders/${orderId}/capture`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });
    const data: any = await res.json();
    if (!res.ok || data.status!== 'COMPLETED') {
      throw new Error(data?.message || 'Pagamento PayPal ainda não foi concluído.');
    }

    const payRows = await query<any>(`SELECT * FROM payments WHERE external_id = ? LIMIT 1`, [orderId]);
    if (payRows.length > 0 && payRows[0].status!== 'approved') {
      await this.markPaymentApproved(payRows[0].id, orderId);
    }
    return { success: true, status: data.status };
  }

  public async verifyAndApprovePayPalOrder(orderId: string): Promise<boolean> {
    if (!orderId) return false;
    const payRows = await query<any>(`SELECT * FROM payments WHERE external_id = ? LIMIT 1`, [orderId]);
    if (!payRows.length || payRows[0].status === 'approved') return false;

    const token = await this.getPayPalAccessToken();
    const res = await fetch(`${this.getPayPalBaseUrl()}/v2/checkout/orders/${encodeURIComponent(orderId)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return false;
    const data: any = await res.json();
    if (data?.status === 'COMPLETED') {
      await this.markPaymentApproved(payRows[0].id, orderId);
      return true;
    }
    return false;
  }

  public async checkMercadoPagoPaymentStatus(paymentId: string) {
    const rows = await query<any>(`SELECT * FROM payments WHERE id = ? LIMIT 1`, [paymentId]);
    if (!rows.length) throw new Error('Pagamento não encontrado.');
    const pay = rows[0];
    if (pay.status === 'approved') return { status: 'approved', paid: true };

    const mpToken = await this.getMercadoPagoToken();
    if (!mpToken || !pay.external_id) {
      return { status: pay.status, paid: false };
    }

    if (pay.method === 'subscription') {
      const res = await fetch(`https://api.mercadopago.com/preapproval/${pay.external_id}`, {
        headers: { Authorization: `Bearer ${mpToken}` },
      });
      const data: any = await res.json();
      if (data?.status === 'authorized' || data?.status === 'active') {
        await this.markPaymentApproved(pay.id, pay.external_id, true);
        return { status: 'approved', paid: true };
      }
      return { status: data?.status || pay.status, paid: false };
    }

    const res = await fetch(`https://api.mercadopago.com/v1/payments/${pay.external_id}`, {
      headers: { Authorization: `Bearer ${mpToken}` },
    });
    const mp: any = await res.json();
    if (mp?.status === 'approved') {
      await this.markPaymentApproved(pay.id, pay.external_id);
      return { status: 'approved', paid: true };
    }
    return { status: mp?.status || pay.status, paid: false };
  }

  public async handleMercadoPagoWebhook(topic: string, resourceId: string): Promise<void> {
    const mpToken = await this.getMercadoPagoToken();
    if (!mpToken || !resourceId) return;
    try {
      if (topic === 'payment') {
        const res = await fetch(`https://api.mercadopago.com/v1/payments/${resourceId}`, {
          headers: { Authorization: `Bearer ${mpToken}` },
        });
        const mp: any = await res.json();
        if (mp?.status === 'approved') {
          let payRows = await query<any>(`SELECT * FROM payments WHERE external_id = ? LIMIT 1`, [String(resourceId)]);
          if (!payRows.length && mp.external_reference) {
            const parts = String(mp.external_reference).split(':');
            const refId = parts.length === 3 ? parts[2] : mp.external_reference;
            payRows = await query<any>(`SELECT * FROM payments WHERE id = ? LIMIT 1`, [refId]);
          }
          if (payRows.length > 0) {
            await this.markPaymentApproved(payRows[0].id, String(resourceId));
          } else if (mp.external_reference && String(mp.external_reference).includes(':')) {
            const [tenantId, planId] = String(mp.external_reference).split(':');
            await this.activateTenantPlan(tenantId, planId, 'mercadopago', String(resourceId), false);
          }
        }
      } else if (topic === 'subscription_preapproval' || topic === 'preapproval') {
        const res = await fetch(`https://api.mercadopago.com/preapproval/${resourceId}`, {
          headers: { Authorization: `Bearer ${mpToken}` },
        });
        const pre: any = await res.json();
        if (pre?.status === 'authorized' || pre?.status === 'active') {
          const payRows = await query<any>(`SELECT * FROM payments WHERE external_id = ? LIMIT 1`, [String(resourceId)]);
          if (payRows.length > 0) {
            await this.markPaymentApproved(payRows[0].id, String(resourceId), true);
          } else if (pre.external_reference && String(pre.external_reference).includes(':')) {
            const [tenantId, planId] = String(pre.external_reference).split(':');
            await this.activateTenantPlan(tenantId, planId, 'mercadopago', String(resourceId), true);
          }
        }
      } else if (topic === 'subscription_authorized_payment') {
        const res = await fetch(`https://api.mercadopago.com/authorized_payments/${resourceId}`, {
          headers: { Authorization: `Bearer ${mpToken}` },
        });
        const authPay: any = await res.json();
        const preapprovalId = String(authPay?.preapproval_id || '');
        if (
          preapprovalId &&
          (authPay?.status === 'authorized' || authPay?.payment?.status === 'approved')
        ) {
          const payRows = await query<any>(`SELECT * FROM payments WHERE external_id = ? LIMIT 1`, [preapprovalId]);
          if (payRows.length > 0) {
            if (payRows[0].status !== 'approved') {
              await this.markPaymentApproved(payRows[0].id, preapprovalId, true);
            } else {
              await this.activateTenantPlan(payRows[0].tenant_id, payRows[0].plan_id, 'mercadopago', preapprovalId, true);
            }
          }
        }
      }
    } catch (err: any) {
      console.error('[PaymentService] Erro webhook MercadoPago:', err?.message || err);
    }
  }

  public async markPaymentApproved(paymentId: string, externalId?: string, autoRenew = false): Promise<void> {
    const rows = await query<any>(`SELECT * FROM payments WHERE id = ? LIMIT 1`, [paymentId]);
    if (!rows.length) return;
    const pay = rows[0];
    if (pay.status === 'approved') return;

    await exec(
      `UPDATE payments SET status = 'approved', paid_at = NOW(), external_id = COALESCE(?, external_id) WHERE id = ?`,
      [externalId || null, paymentId]
    );

    await this.activateTenantPlan(pay.tenant_id, pay.plan_id, pay.gateway, externalId || pay.external_id, autoRenew);
  }

  public async activateTenantPlan(
    tenantId: string,
    planId: string,
    gateway: 'mercadopago' | 'paypal' | 'manual',
    subscriptionId: string | null,
    autoRenew: boolean,
    days = 30
  ): Promise<void> {
    await exec(
      `UPDATE tenants
       SET plan_id = ?,
           subscription_status = 'ACTIVE',
           payment_gateway = ?,
           gateway_subscription_id = COALESCE(?, gateway_subscription_id),
           auto_renew = ?,
           current_period_end = DATE_ADD(GREATEST(NOW(), COALESCE(current_period_end, NOW())), INTERVAL ? DAY)
       WHERE id = ?`,
      [planId, gateway, subscriptionId, autoRenew, days, tenantId]
    );

    await logService.record({
      tenantId,
      category: 'billing',
      severity: 'action',
      title: `Assinatura ativada/renovada por ${days} dias (${gateway})`,
      actionTaken: 'subscription_activated',
      details: { planId, gateway, subscriptionId, autoRenew },
    });

    const data = await tenantService.getById(tenantId);
    if (data) {
      const owners = await query<any>(`SELECT email, name FROM users WHERE id = ? LIMIT 1`, [data.tenant.ownerUserId]);
      if (owners.length && owners[0].email) {
        await emailService.sendMail(
          owners[0].email,
          'Assinatura NexusWA Ativada!',
          `<p>Olá <strong>${escapeHtml(owners[0].name)}</strong>,</p><p>Seu pagamento foi confirmado e seu plano foi ativado/estendido por mais ${days} dias! Seus bots já estão liberados.</p>`
        );
      }
    }
  }
}

export const paymentService = new PaymentService();
