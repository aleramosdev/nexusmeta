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
    const origin = sanitizeRedirectOrigin(req.headers.origin, env.publicAppUrl);
    try {
      const result = await paymentService.createMercadoPagoCardSubscription({
        tenantId,
        planId,
        payerEmail: req.user!.email,
        backUrl: `${origin}/?tab=billing`,
      });
      res.json({ success: true, checkout: result });
    } catch (err: any) {
      throw new ValidationError(err?.message || 'Erro no checkout por assinatura.');
    }
  }

  public async checkoutDebit(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const data = await tenantService.getById(tenantId);
    const planId = String(req.body?.planId || data?.tenant.planId || 'plan-pro');
    const origin = sanitizeRedirectOrigin(req.headers.origin, env.publicAppUrl);
    try {
      const result = await paymentService.createMercadoPagoCheckoutPro({
        tenantId,
        planId,
        payerEmail: req.user!.email,
        backUrl: `${origin}/?tab=billing`,
      });
      res.json({ success: true, checkout: result });
    } catch (err: any) {
      throw new ValidationError(err?.message || 'Erro no checkout de pagamento.');
    }
  }

  public checkoutPayPal(_req: Request, res: Response): void {
    res.status(503).json({
      success: false,
      error: 'Pagamento via PayPal está em construção. Utilize PIX ou Cartão via Mercado Pago.',
    });
  }

  public checkoutPayPalCapture(_req: Request, res: Response): void {
    res.status(503).json({
      success: false,
      error: 'Pagamento via PayPal está em construção.',
    });
  }
}

export const billingController = new BillingController();
