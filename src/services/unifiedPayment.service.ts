import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { query } from '../database/connection.js';
import { mercadopagoService } from './mercadopago.service.js';
import { userService } from '../modules/users/user.service.js';

export type PaymentMethodType = 'pix' | 'debit_card' | 'credit_card';
export type PaymentBillingMode = 'single_month' | 'monthly_subscription';
export type PaymentGatewayProvider = 'mercadopago' | 'paypal' | 'stripe';

export interface CreatePaymentSessionInput {
  userId: string;
  userName: string;
  userEmail?: string | null;
  userPhone?: string | null;
  planName: string;
  planValue: number;
  method: PaymentMethodType;
  billingMode: PaymentBillingMode;
  provider?: PaymentGatewayProvider;
  originUrl?: string;
}

export interface PaymentSessionOutput {
  paymentId: string;
  provider: PaymentGatewayProvider;
  method: PaymentMethodType;
  billingMode: PaymentBillingMode;
  amount: number;
  status: string;
  checkoutUrl?: string | null;
  qrCode?: string | null;
  qrCodeBase64?: string | null;
  instructions: string;
}

export class UnifiedPaymentService {
  // --- CREDENCIAIS PAYPAL ---
  private get paypalClientId(): string {
    return process.env.PAYPAL_CLIENT_ID || '';
  }
  private get paypalClientSecret(): string {
    return process.env.PAYPAL_CLIENT_SECRET || '';
  }
  private get paypalBaseUrl(): string {
    return process.env.PAYPAL_MODE === 'live'
      ? 'https://api-m.paypal.com'
      : 'https://api-m.sandbox.paypal.com';
  }

  // --- CREDENCIAIS STRIPE ---
  private get stripeSecretKey(): string {
    return process.env.STRIPE_SECRET_KEY || '';
  }

  /**
   * Obtém token de acesso OAuth para API do PayPal
   */
  private async getPayPalAccessToken(): Promise<string> {
    if (!this.paypalClientId || !this.paypalClientSecret) {
      throw new Error('PAYPAL_CLIENT_ID ou PAYPAL_CLIENT_SECRET não configurado.');
    }
    const auth = Buffer.from(`${this.paypalClientId}:${this.paypalClientSecret}`).toString('base64');
    const res = await fetch(`${this.paypalBaseUrl}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });
    const data: any = await res.json();
    if (!res.ok || !data.access_token) {
      throw new Error(`Falha na autenticação do PayPal: ${data.error_description || res.statusText}`);
    }
    return data.access_token;
  }

  /**
   * Cria uma sessão de pagamento unificada (PIX, Débito, Crédito 1x ou Assinatura Recorrente)
   */
  public async createPaymentSession(input: CreatePaymentSessionInput): Promise<PaymentSessionOutput> {
    const {
      userId,
      userName,
      userEmail,
      userPhone,
      planName,
      planValue,
      method,
      billingMode,
      originUrl = 'http://localhost:5173',
    } = input;

    // Regras de negócio solicitadas:
    // - PIX: apenas para o mês que irá usar (single_month)
    // - Débito: apenas para o mês que irá usar (single_month)
    // - Crédito: pode ser 1x (single_month) ou Mensalidade Recorrente (monthly_subscription)
    const effectiveBillingMode: PaymentBillingMode =
      method === 'credit_card' ? billingMode : 'single_month';

    const provider: PaymentGatewayProvider = input.provider || (
      method === 'pix' ? 'mercadopago' : (this.paypalClientId ? 'paypal' : 'mercadopago')
    );

    // =========================================================================
    // 1. FLUXO MERCADO PAGO (PIX, DÉBITO, CRÉDITO 1X OU ASSINATURA RECORRENTE)
    // =========================================================================
    if (provider === 'mercadopago') {
      if (method === 'pix') {
        // Geração direta de PIX Copia e Cola para o mês avulso
        const pixRes = await mercadopagoService.createPixPayment(
          { id: userId, name: userName, email: userEmail, phone: userPhone },
          { name: planName, value: planValue }
        );

        return {
          paymentId: pixRes.paymentId,
          provider: 'mercadopago',
          method: 'pix',
          billingMode: 'single_month',
          amount: pixRes.amount,
          status: pixRes.status,
          checkoutUrl: pixRes.ticketUrl || null,
          qrCode: pixRes.qrCode,
          qrCodeBase64: pixRes.qrCodeBase64,
          instructions: 'Pague via Pix Copia e Cola no app do seu banco. A liberação do sistema é instantânea após o pagamento.',
        };
      }

      // Se for Cartão de Crédito (1x ou Assinatura) ou Cartão de Débito via Mercado Pago:
      const mpToken = process.env.MERCADO_PAGO_ACCESS_TOKEN;
      if (!mpToken) {
        throw new Error('MERCADO_PAGO_ACCESS_TOKEN não configurado.');
      }

      if (effectiveBillingMode === 'monthly_subscription' && method === 'credit_card') {
        // Assinatura Recorrente Mensal via Mercado Pago Preapproval
        const preapprovalRes = await fetch('https://api.mercadopago.com/preapproval_plan', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${mpToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            reason: `Assinatura Mensal - ${planName}`,
            auto_recurring: {
              frequency: 1,
              frequency_type: 'months',
              transaction_amount: planValue,
              currency_id: 'BRL',
            },
            back_url: `${originUrl}/#/billing?status=subscription_created`,
          }),
        });
        const planData: any = await preapprovalRes.json();
        const initPoint = planData.init_point || `https://www.mercadopago.com.br/subscriptions/checkout?preapproval_plan_id=${planData.id}`;

        const paymentId = uuidv4();
        await query(
          `INSERT INTO payments (id, user_id, external_payment_id, amount, status, payment_method, plan_name, checkout_url)
           VALUES (?, ?, ?, ?, 'pending', 'credit_card_subscription', ?, ?)
           ON DUPLICATE KEY UPDATE checkout_url = VALUES(checkout_url)`,
          [paymentId, userId, planData.id || paymentId, planValue, planName, initPoint]
        ).catch(() => {});

        return {
          paymentId: String(planData.id || paymentId),
          provider: 'mercadopago',
          method: 'credit_card',
          billingMode: 'monthly_subscription',
          amount: planValue,
          status: 'pending',
          checkoutUrl: initPoint,
          instructions: 'Assinatura mensal recorrente via Mercado Pago. O valor será cobrado automaticamente a cada 30 dias no seu cartão de crédito.',
        };
      } else {
        // Mês Avulso via Checkout Preference do Mercado Pago (Crédito em 1x ou Débito)
        const prefRes = await fetch('https://api.mercadopago.com/checkout/preferences', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${mpToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            items: [
              {
                title: `${planName} (Acesso 30 Dias)`,
                quantity: 1,
                unit_price: planValue,
                currency_id: 'BRL',
              },
            ],
            payer: {
              name: userName,
              email: userEmail || 'cliente@botwhatsapp.local',
              phone: { number: userPhone || '' },
            },
            back_urls: {
              success: `${originUrl}/#/billing?status=success`,
              failure: `${originUrl}/#/billing?status=failure`,
              pending: `${originUrl}/#/billing?status=pending`,
            },
            auto_return: 'approved',
            payment_methods: {
              installments: 1, // Exclusivo 1x para mês avulso
              excluded_payment_types: method === 'debit_card' ? [{ id: 'credit_card' }] : [],
            },
            metadata: {
              user_id: userId,
              billing_mode: 'single_month',
              payment_method_type: method,
            },
          }),
        });

        const prefData: any = await prefRes.json();
        const initUrl = prefData.init_point || prefData.sandbox_init_point;
        const paymentId = uuidv4();

        await query(
          `INSERT INTO payments (id, user_id, external_payment_id, amount, status, payment_method, plan_name, checkout_url)
           VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)
           ON DUPLICATE KEY UPDATE checkout_url = VALUES(checkout_url)`,
          [paymentId, userId, prefData.id || paymentId, planValue, method, planName, initUrl]
        ).catch(() => {});

        return {
          paymentId: String(prefData.id || paymentId),
          provider: 'mercadopago',
          method,
          billingMode: 'single_month',
          amount: planValue,
          status: 'pending',
          checkoutUrl: initUrl,
          instructions: method === 'credit_card'
            ? 'Pagamento em 1x no cartão de crédito válido por 30 dias de uso.'
            : 'Pagamento via cartão de débito virtual válido por 30 dias de uso.',
        };
      }
    }

    // =========================================================================
    // 2. FLUXO PAYPAL (CARTÃO DE CRÉDITO 1X, DÉBITO OU ASSINATURA RECORRENTE)
    // =========================================================================
    if (provider === 'paypal') {
      const accessToken = await this.getPayPalAccessToken();

      if (effectiveBillingMode === 'monthly_subscription' && method === 'credit_card') {
        // Criar plano e assinatura no PayPal Subscriptions API
        // 1. Cria produto/plano
        const planRes = await fetch(`${this.paypalBaseUrl}/v1/billing/plans`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            product_id: 'PROD-BOTWHATSAPP-SAAS',
            name: `Assinatura Mensal - ${planName}`,
            description: 'Acesso completo ao Bot WhatsApp Meta SaaS com cobrança mensal automática.',
            status: 'ACTIVE',
            billing_cycles: [
              {
                frequency: { interval_unit: 'MONTH', interval_count: 1 },
                tenure_type: 'REGULAR',
                sequence: 1,
                total_cycles: 0,
                pricing_scheme: {
                  fixed_price: { value: planValue.toFixed(2), currency_code: 'BRL' },
                },
              },
            ],
            payment_preferences: {
              auto_bill_outstanding: true,
              setup_fee_failure_action: 'CONTINUE',
              payment_failure_threshold: 3,
            },
          }),
        }).catch(() => null);

        let planId = '';
        if (planRes && planRes.ok) {
          const pData: any = await planRes.json();
          planId = pData.id;
        }

        // 2. Cria a inscrição para o cliente assinar
        const subRes = await fetch(`${this.paypalBaseUrl}/v1/billing/subscriptions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            plan_id: planId || 'P-DEFAULT-BOTWHATSAPP',
            subscriber: {
              name: { given_name: userName.split(' ')[0], surname: userName.split(' ').slice(1).join(' ') || 'Assinante' },
              email_address: userEmail || 'cliente@botwhatsapp.local',
            },
            application_context: {
              brand_name: 'Bot WhatsApp Meta SaaS',
              locale: 'pt-BR',
              return_url: `${originUrl}/#/billing?status=paypal_subscription_success`,
              cancel_url: `${originUrl}/#/billing?status=paypal_subscription_cancelled`,
            },
          }),
        });

        const subData: any = await subRes.json();
        const approveLink = subData.links?.find((l: any) => l.rel === 'approve')?.href;

        const localId = uuidv4();
        await query(
          `INSERT INTO payments (id, user_id, external_payment_id, amount, status, payment_method, plan_name, checkout_url)
           VALUES (?, ?, ?, ?, 'pending', 'paypal_subscription', ?, ?)
           ON DUPLICATE KEY UPDATE checkout_url = VALUES(checkout_url)`,
          [localId, userId, subData.id || localId, planValue, planName, approveLink]
        ).catch(() => {});

        return {
          paymentId: String(subData.id || localId),
          provider: 'paypal',
          method: 'credit_card',
          billingMode: 'monthly_subscription',
          amount: planValue,
          status: 'pending',
          checkoutUrl: approveLink,
          instructions: 'Assinatura internacional via PayPal com cobrança automática mensal no cartão.',
        };
      } else {
        // Pedido Avulso (Crédito 1x ou Débito) no PayPal Orders API v2
        const orderRes = await fetch(`${this.paypalBaseUrl}/v2/checkout/orders`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            intent: 'CAPTURE',
            purchase_units: [
              {
                reference_id: `user_${userId}_single_month`,
                description: `${planName} - 30 Dias de Acesso`,
                amount: {
                  currency_code: 'BRL',
                  value: planValue.toFixed(2),
                },
              },
            ],
            application_context: {
              brand_name: 'Bot WhatsApp Meta SaaS',
              locale: 'pt-BR',
              return_url: `${originUrl}/#/billing?status=paypal_success`,
              cancel_url: `${originUrl}/#/billing?status=paypal_cancelled`,
            },
          }),
        });

        const orderData: any = await orderRes.json();
        const approveLink = orderData.links?.find((l: any) => l.rel === 'approve')?.href;
        const localId = uuidv4();

        await query(
          `INSERT INTO payments (id, user_id, external_payment_id, amount, status, payment_method, plan_name, checkout_url)
           VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)
           ON DUPLICATE KEY UPDATE checkout_url = VALUES(checkout_url)`,
          [localId, userId, orderData.id || localId, planValue, `paypal_${method}`, planName, approveLink]
        ).catch(() => {});

        return {
          paymentId: String(orderData.id || localId),
          provider: 'paypal',
          method,
          billingMode: 'single_month',
          amount: planValue,
          status: 'pending',
          checkoutUrl: approveLink,
          instructions: 'Pagamento avulso via PayPal (Débito ou Crédito 1x) válido por 30 dias de acesso.',
        };
      }
    }

    // =========================================================================
    // 3. FLUXO STRIPE (CHECKOUT GLOBAL PARA PIX, CARTÃO 1X OU MENSALIDADE)
    // =========================================================================
    if (provider === 'stripe') {
      if (!this.stripeSecretKey) {
        throw new Error('STRIPE_SECRET_KEY não configurada no servidor.');
      }

      // Requisição direta à API REST do Stripe
      const params = new URLSearchParams();
      params.append('payment_method_types[0]', 'card');
      if (method === 'pix') {
        params.append('payment_method_types[1]', 'pix');
      }

      params.append('line_items[0][price_data][currency]', 'brl');
      params.append('line_items[0][price_data][product_data][name]', `${planName} (${effectiveBillingMode === 'monthly_subscription' ? 'Mensalidade Recorrente' : 'Mês Avulso'})`);
      params.append('line_items[0][price_data][unit_amount]', String(Math.round(planValue * 100)));

      if (effectiveBillingMode === 'monthly_subscription') {
        params.append('line_items[0][price_data][recurring][interval]', 'month');
        params.append('mode', 'subscription');
      } else {
        params.append('mode', 'payment');
      }

      params.append('success_url', `${originUrl}/#/billing?status=stripe_success&session_id={CHECKOUT_SESSION_ID}`);
      params.append('cancel_url', `${originUrl}/#/billing?status=stripe_cancelled`);
      params.append('client_reference_id', userId);
      params.append('metadata[user_id]', userId);
      params.append('metadata[plan_name]', planName);

      const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.stripeSecretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });

      const stripeData: any = await stripeRes.json();
      if (!stripeRes.ok) {
        throw new Error(`Erro na Stripe API: ${stripeData.error?.message || stripeRes.statusText}`);
      }

      const localId = uuidv4();
      await query(
        `INSERT INTO payments (id, user_id, external_payment_id, amount, status, payment_method, plan_name, checkout_url)
         VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)
         ON DUPLICATE KEY UPDATE checkout_url = VALUES(checkout_url)`,
        [localId, userId, stripeData.id, planValue, `stripe_${method}`, planName, stripeData.url]
      ).catch(() => {});

      return {
        paymentId: stripeData.id,
        provider: 'stripe',
        method,
        billingMode: effectiveBillingMode,
        amount: planValue,
        status: 'pending',
        checkoutUrl: stripeData.url,
        instructions: effectiveBillingMode === 'monthly_subscription'
          ? 'Assinatura com renovação automática mensal no cartão via Stripe.'
          : 'Pagamento avulso via Stripe (Crédito em 1x ou Débito) com validade de 30 dias.',
      };
    }

    throw new Error(`Provedor de pagamento ${provider} não suportado.`);
  }

  /**
   * Processa aprovação universal de pagamento e reativa a conta imediatamente
   */
  public async confirmPaymentSuccess(externalPaymentId: string, providerName: string): Promise<boolean> {
    try {
      const rows: any[] = await query(
        `SELECT user_id, amount, plan_name FROM payments WHERE external_payment_id = ? LIMIT 1`,
        [externalPaymentId]
      );
      if (!rows || rows.length === 0) return false;

      const p = rows[0];
      const userId = p.user_id;

      // 1. Atualiza pagamento para approved
      await query(
        `UPDATE payments
         SET status = 'approved', paid_at = NOW()
         WHERE external_payment_id = ?`,
        [externalPaymentId]
      );

      // 2. Atualiza fatura mensal se houver
      await query(
        `UPDATE billing_invoices
         SET status = 'approved', paid_at = NOW()
         WHERE external_payment_id = ?`,
        [externalPaymentId]
      );

      // 3. Desbloqueia e reativa o usuário no sistema imediatamente
      await query(
        `UPDATE users
         SET billing_status = 'active', is_active = 1, locked_until = NULL
         WHERE id = ?`,
        [userId]
      );

      console.log(`[UnifiedPayment] Pagamento ${externalPaymentId} aprovado via ${providerName}. Usuário ${userId} reativado com sucesso.`);
      return true;
    } catch (err: any) {
      console.error('[UnifiedPayment] Erro ao confirmar pagamento:', err?.message || err);
      return false;
    }
  }
}

export const unifiedPaymentService = new UnifiedPaymentService();
