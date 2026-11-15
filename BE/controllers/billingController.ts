import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { query } from '../../BD/connection.js';
import { env } from '../config/env.js';
import { NotFoundError, ValidationError } from '../middlewares/http.middleware.js';
import { workspaceRepository } from '../repositories/workspaceRepository.js';
import { logSecurityEvent } from '../services/audit/logger.js';
import { paymentService } from '../services/billing/paymentService.js';
import { sanitizeRedirectOrigin } from '../services/security/urlSafety.js';
import { mapPlanRow, tenantService } from '../services/tenantService.js';

function verifyMercadoPagoWebhookSignature(req: Request, resourceId: string): boolean {
  const secret = env.mercadoPagoWebhookSecret;
  const sigHeader = String(req.headers['x-signature'] || '').trim();
  if (!secret || !sigHeader) return true;
  try {
    const parts = Object.fromEntries(
      sigHeader.split(',').map((kv) => {
        const [k, ...v] = kv.trim().split('=');
        return [k, v.join('=')];
      })
    );
    const ts = parts.ts || '';
    const v1 = parts.v1 || '';
    if (!ts || !v1) return false;
    const requestId = String(req.headers['x-request-id'] || '').trim();
    const normalizedId = /^[a-z0-9]+$/i.test(resourceId) ? resourceId.toLowerCase() : resourceId;
    const manifest = `id:${normalizedId};request-id:${requestId};ts:${ts};`;
    const expected = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
    const a = Buffer.from(v1, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

class BillingController {
  public async listPlans(_req: Request, res: Response): Promise<void> {
    const rows = await workspaceRepository.listActivePlans();
    res.json({ success: true, plans: rows.map(mapPlanRow) });
  }

  public async webhookMercadoPago(req: Request, res: Response): Promise<void> {
    try {
      const topic = String(req.body?.type || req.query.topic || req.body?.topic || '');
      const resourceId = String(req.body?.data?.id || req.query.id || req.query['data.id'] || '');
      if (topic && resourceId) {
        if (!verifyMercadoPagoWebhookSignature(req, resourceId)) {
          logSecurityEvent('webhook_hmac_spoof_blocked', { gateway: 'mercadopago', resourceId });
          res.status(401).json({ success: false, error: 'Assinatura HMAC de webhook inválida.' });
          return;
        }
        paymentService.handleMercadoPagoWebhook(topic, resourceId).catch(() => {});
      }
      res.status(200).json({ received: true });
    } catch {
      res.status(200).json({ received: true });
    }
  }

  public async webhookPayPal(req: Request, res: Response): Promise<void> {
    try {
      const eventType = String(req.body?.event_type || '');
      const resource = req.body?.resource || {};
      if (eventType === 'PAYMENT.CAPTURE.COMPLETED' || eventType === 'CHECKOUT.ORDER.APPROVED') {
        const orderId = String(resource?.supplementary_data?.related_ids?.order_id || resource?.id || '').trim();
        if (orderId) {
          await paymentService.verifyAndApprovePayPalOrder(orderId).catch(() => false);
        }
      }
      res.status(200).json({ received: true });
    } catch {
      res.status(200).json({ received: true });
    }
  }

  public async listPayments(req: Request, res: Response): Promise<void> {
    const rows = await query<any>(
      `SELECT p.*, pl.name AS plan_name
       FROM payments p
       LEFT JOIN plans pl ON pl.id = p.plan_id
       WHERE p.tenant_id = ?
       ORDER BY p.created_at DESC
       LIMIT 100`,
      [req.effectiveTenantId]
    );
    const sub = await tenantService.getById(req.effectiveTenantId!);
    res.json({
      success: true,
      tenant: sub?.tenant || null,
      plan: sub?.plan || null,
      payments: rows.map((p) => ({
        id: p.id,
        planId: p.plan_id,
        planName: p.plan_name || p.plan_id,
        gateway: p.gateway,
        method: p.method,
        externalId: p.external_id,
        status: p.status,
        amount: Number(p.amount),
        currency: p.currency,
        qrCode: p.qr_code,
        qrCodeBase64: p.qr_code_base64,
        checkoutUrl: p.checkout_url,
        paidAt: p.paid_at,
        createdAt: p.created_at,
      })),
    });
  }

  public async getPaymentStatus(req: Request, res: Response): Promise<void> {
    const rows = await query<any>(`SELECT id FROM payments WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      req.effectiveTenantId,
    ]);
    if (!rows.length) {
      throw new NotFoundError('Pagamento não encontrado.');
    }
    const status = await paymentService.checkMercadoPagoPaymentStatus(String(req.params.id));
    res.json({ success: true, ...status });
  }

  public async checkoutPix(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const data = await tenantService.getById(tenantId);
    const planId = String(req.body?.planId || data?.tenant.planId || 'plan-pro');
    try {
      const result = await paymentService.createMercadoPagoPix({
        tenantId,
        planId,
        payerEmail: req.user!.email,
        payerName: req.user!.username,
      });
      res.json({ success: true, checkout: result });
    } catch (err: any) {
      console.error('[Billing/PIX] Falha no checkout PIX:', err?.message || err);
      throw new ValidationError(err?.message || 'Erro no checkout PIX.');
    }
  }

  public async checkoutCardSubscription(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const data = await tenantService.getById(tenantId);
    const planId = String(req.body?.planId || data?.tenant.planId || 'plan-pro');
    const cardTokenId = String(req.body?.cardTokenId || '').trim();
    if (!cardTokenId) {
      throw new ValidationError('Preencha os dados do cartão de crédito no formulário para concluir a assinatura.');
    }
    try {
      const result = await paymentService.processMercadoPagoTransparentCard({
        tenantId,
        planId,
        cardType: 'credit',
        cardTokenId,
        paymentMethodId: req.body?.paymentMethodId ? String(req.body.paymentMethodId) : undefined,
        issuerId: req.body?.issuerId ? String(req.body.issuerId) : undefined,
        payerEmail: String(req.body?.payerEmail || req.user!.email),
        payerName: String(req.body?.cardholderName || req.user!.username),
        identificationType: req.body?.identificationType ? String(req.body.identificationType) : undefined,
        identificationNumber: req.body?.identificationNumber ? String(req.body.identificationNumber) : undefined,
        lastFourDigits: req.body?.lastFourDigits ? String(req.body.lastFourDigits) : undefined,
      });
      res.json({ success: true, checkout: result });
    } catch (err: any) {
      throw new ValidationError(err?.message || 'Erro no pagamento por cartão de crédito.');
    }
  }

  public async checkoutDebit(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const data = await tenantService.getById(tenantId);
    const planId = String(req.body?.planId || data?.tenant.planId || 'plan-pro');
    const cardTokenId = String(req.body?.cardTokenId || '').trim();
    if (!cardTokenId) {
      throw new ValidationError('Preencha os dados do cartão de débito no formulário para concluir a assinatura.');
    }
    try {
      const result = await paymentService.processMercadoPagoTransparentCard({
        tenantId,
        planId,
        cardType: 'debit',
        cardTokenId,
        paymentMethodId: req.body?.paymentMethodId ? String(req.body.paymentMethodId) : undefined,
        issuerId: req.body?.issuerId ? String(req.body.issuerId) : undefined,
        payerEmail: String(req.body?.payerEmail || req.user!.email),
        payerName: String(req.body?.cardholderName || req.user!.username),
        identificationType: req.body?.identificationType ? String(req.body.identificationType) : undefined,
        identificationNumber: req.body?.identificationNumber ? String(req.body.identificationNumber) : undefined,
        lastFourDigits: req.body?.lastFourDigits ? String(req.body.lastFourDigits) : undefined,
      });
      res.json({ success: true, checkout: result });
    } catch (err: any) {
      throw new ValidationError(err?.message || 'Erro no pagamento por cartão de débito.');
    }
  }

  public async getProrataPreview(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const planId = String(req.query.planId || '').trim();
    if (!planId) {
      throw new ValidationError('planId obrigatório.');
    }
    const prorata = await paymentService.calculateProrata(tenantId, planId);
    res.json({ success: true, prorata });
  }

  public async switchPlanWithCredit(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const planId = String(req.body?.planId || '').trim();
    if (!planId) {
      throw new ValidationError('planId obrigatório.');
    }
    try {
      const result = await paymentService.switchTenantPlanWithCredit(tenantId, planId);
      res.json({ success: true, ...result });
    } catch (err: any) {
      throw new ValidationError(err?.message || 'Não foi possível trocar de plano.');
    }
  }

  public async deletePayment(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const paymentId = String(req.params.id || '').trim();
    try {
      const result = await paymentService.deleteUnpaidPayment(tenantId, paymentId);
      res.json({ success: true, ...result });
    } catch (err: any) {
      throw new ValidationError(err?.message || 'Não foi possível excluir a fatura.');
    }
  }

  public async getGatewaysCatalog(_req: Request, res: Response): Promise<void> {
    const hasPayPal =
      process.env.PAYPAL_CHECKOUT_ENABLED === 'true' && Boolean(env.paypalClientId && env.paypalClientSecret);
    const hasMercadoPago = Boolean(env.mercadoPagoAccessToken);
    const hasApplePay = Boolean(process.env.APPLE_MERCHANT_ID || process.env.APPLE_KEY_ID);
    const hasGooglePay = Boolean(process.env.GOOGLE_PAY_MERCHANT_ID || process.env.GOOGLE_PLAY_PACKAGE_NAME);
    const hasStripe = Boolean(process.env.STRIPE_SECRET_KEY);
    const hasAsaas = Boolean(process.env.ASAAS_API_KEY);

    res.json({
      success: true,
      mercadoPagoPublicKey: env.mercadoPagoPublicKey || null,
      gateways: [
        {
          id: 'mercadopago',
          name: 'Mercado Pago (PIX, Cartão & Checkout Pro)',
          configured: hasMercadoPago,
          mcpEndpoint: 'https://mcp.mercadopago.com/mcp',
          methods: ['pix', 'card-subscription', 'debit'],
        },
        {
          id: 'apple_pay',
          name: 'Apple Pay & StoreKit 2',
          configured: hasApplePay,
          mcpEndpoint: 'stdio://apple-payments-mcp',
          methods: ['apple-pay'],
        },
        {
          id: 'google_pay',
          name: 'Google Pay & Google Play Billing',
          configured: hasGooglePay,
          mcpEndpoint: 'stdio://google-payments-mcp',
          methods: ['google-pay'],
        },
        {
          id: 'paypal',
          name: 'PayPal Orders v2 & Subscriptions',
          configured: hasPayPal,
          mcpEndpoint: 'https://mcp.paypal.com/mcp',
          methods: ['paypal'],
        },
        {
          id: 'stripe',
          name: 'Stripe Global Billing',
          configured: hasStripe,
          mcpEndpoint: 'https://mcp.stripe.com',
          methods: ['stripe'],
        },
        {
          id: 'asaas',
          name: 'Asaas PIX & Boleto',
          configured: hasAsaas,
          mcpEndpoint: null,
          methods: ['asaas'],
        },
      ],
    });
  }

  public async checkoutApplePay(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const data = await tenantService.getById(tenantId);
    const planId = String(req.body?.planId || data?.tenant.planId || 'plan-pro');
    const plans = await workspaceRepository.listActivePlans();
    const targetPlan = plans.find((p: any) => p.id === planId) || data?.plan;
    if (!targetPlan) {
      throw new NotFoundError('Plano não encontrado.');
    }
    const amount = Number((targetPlan as any).price_monthly ?? (targetPlan as any).priceMonthly ?? 0).toFixed(2);
    res.json({
      success: true,
      checkout: {
        gateway: 'apple_pay',
        planId,
        merchantIdentifier: process.env.APPLE_MERCHANT_ID || 'merchant.com.nexuswa.app',
        countryCode: 'BR',
        currencyCode: 'BRL',
        supportedNetworks: ['visa', 'masterCard', 'amex', 'elo'],
        merchantCapabilities: ['supports3DS', 'supportsDebit', 'supportsCredit'],
        total: {
          label: `NexusWA SaaS — Plano ${targetPlan.name}`,
          amount,
        },
        storeKit2ProductId: `com.nexuswa.plan.${planId.replace(/[^a-z0-9]/gi, '_')}`,
      },
    });
  }

  public async checkoutGooglePay(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const data = await tenantService.getById(tenantId);
    const planId = String(req.body?.planId || data?.tenant.planId || 'plan-pro');
    const plans = await workspaceRepository.listActivePlans();
    const targetPlan = plans.find((p: any) => p.id === planId) || data?.plan;
    if (!targetPlan) {
      throw new NotFoundError('Plano não encontrado.');
    }
    const amount = Number((targetPlan as any).price_monthly ?? (targetPlan as any).priceMonthly ?? 0).toFixed(2);
    res.json({
      success: true,
      checkout: {
        gateway: 'google_pay',
        planId,
        paymentDataRequest: {
          apiVersion: 2,
          apiVersionMinor: 0,
          allowedPaymentMethods: [
            {
              type: 'CARD',
              parameters: {
                allowedAuthMethods: ['PAN_ONLY', 'CRYPTOGRAM_3DS'],
                allowedCardNetworks: ['AMEX', 'DISCOVER', 'MASTERCARD', 'VISA'],
              },
              tokenizationSpecification: {
                type: 'PAYMENT_GATEWAY',
                parameters: {
                  gateway: process.env.STRIPE_SECRET_KEY ? 'stripe' : 'mercadopago',
                  gatewayMerchantId: process.env.GOOGLE_PAY_MERCHANT_ID || 'nexuswa-merchant',
                },
              },
            },
          ],
          merchantInfo: {
            merchantId: process.env.GOOGLE_PAY_MERCHANT_ID || 'BCR2DN4TNEXUSWA',
            merchantName: 'NexusWA SaaS',
          },
          transactionInfo: {
            totalPriceStatus: 'FINAL',
            totalPrice: amount,
            currencyCode: 'BRL',
            countryCode: 'BR',
          },
        },
      },
    });
  }

  public async checkoutStripe(req: Request, res: Response): Promise<void> {
    const stripeKey = (process.env.STRIPE_SECRET_KEY || '').trim();
    if (!stripeKey) {
      res.status(503).json({
        success: false,
        error: 'Gateway Stripe não configurado (STRIPE_SECRET_KEY ausente). Utilize PIX ou Cartão via Mercado Pago.',
      });
      return;
    }
    const tenantId = req.effectiveTenantId!;
    const data = await tenantService.getById(tenantId);
    const planId = String(req.body?.planId || data?.tenant.planId || 'plan-pro');
    const origin = sanitizeRedirectOrigin(req.headers.origin, env.publicAppUrl);
    const plans = await workspaceRepository.listActivePlans();
    const targetPlan = plans.find((p: any) => p.id === planId) || data?.plan;
    if (!targetPlan) {
      throw new NotFoundError('Plano não encontrado.');
    }
    const unitAmountCents = Math.round(
      Number((targetPlan as any).price_monthly ?? (targetPlan as any).priceMonthly ?? 0) * 100
    );
    const body = new URLSearchParams({
      mode: 'payment',
      'line_items[0][price_data][currency]': 'brl',
      'line_items[0][price_data][product_data][name]': `NexusWA SaaS - Plano ${targetPlan.name}`,
      'line_items[0][price_data][unit_amount]': String(unitAmountCents),
      'line_items[0][quantity]': '1',
      success_url: `${origin}/?tab=billing&payment=success`,
      cancel_url: `${origin}/?tab=billing&payment=failure`,
      client_reference_id: `${tenantId}:${planId}`,
    });
    const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });
    const stripeJson: any = await stripeRes.json();
    if (!stripeRes.ok || !stripeJson?.url) {
      throw new ValidationError(stripeJson?.error?.message || 'Falha ao iniciar sessão Stripe.');
    }
    res.json({
      success: true,
      checkout: {
        externalId: stripeJson.id,
        checkoutUrl: stripeJson.url,
        gateway: 'stripe',
      },
    });
  }

  public async checkoutPayPal(req: Request, res: Response): Promise<void> {
    const paypalEnabled =
      process.env.PAYPAL_CHECKOUT_ENABLED === 'true' && Boolean(env.paypalClientId && env.paypalClientSecret);
    if (!paypalEnabled) {
      res.status(503).json({
        success: false,
        error: 'Pagamento via PayPal está em construção. Utilize PIX ou Cartão via Mercado Pago.',
      });
      return;
    }
    const tenantId = req.effectiveTenantId!;
    const data = await tenantService.getById(tenantId);
    const planId = String(req.body?.planId || data?.tenant.planId || 'plan-pro');
    const origin = sanitizeRedirectOrigin(req.headers.origin, env.publicAppUrl);
    const result = await paymentService.createPayPalOrder({
      tenantId,
      planId,
      returnUrl: `${origin}/?tab=billing&paypal=success`,
      cancelUrl: `${origin}/?tab=billing&payment=failure`,
    });
    res.json({ success: true, checkout: result });
  }

  public async checkoutPayPalCapture(req: Request, res: Response): Promise<void> {
    const paypalEnabled =
      process.env.PAYPAL_CHECKOUT_ENABLED === 'true' && Boolean(env.paypalClientId && env.paypalClientSecret);
    if (!paypalEnabled) {
      res.status(503).json({
        success: false,
        error: 'Pagamento via PayPal está em construção.',
      });
      return;
    }
    const orderId = String(req.body?.orderId || '').trim();
    if (!orderId) {
      throw new ValidationError('orderId obrigatório.');
    }
    const result = await paymentService.capturePayPalOrder(orderId);
    res.json(result);
  }

  public async cancelSubscription(req: Request, res: Response): Promise<void> {
    const reason = req.body?.reason ? String(req.body.reason) : undefined;
    const result = await paymentService.cancelTenantSubscription(req.effectiveTenantId!, reason);
    res.json({ success: true, ...result });
  }
}

export const billingController = new BillingController();
