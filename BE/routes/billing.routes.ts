import crypto from 'node:crypto';
import { Router, type Request } from 'express';
import { query } from '../../BD/connection.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { paymentService } from '../services/billing/paymentService.js';
import { sanitizeRedirectOrigin } from '../services/security/urlSafety.js';
import { mapPlanRow, tenantService } from '../services/tenantService.js';

const router = Router();

function verifyMercadoPagoWebhookSignature(req: Request, resourceId: string): boolean {
  const secret = env.mercadoPagoWebhookSecret;
  const sigHeader = String(req.headers['x-signature'] || '').trim();
  if (!secret || !sigHeader) return true; // Sem x-signature (ex: IPN legado) segue validacao server-to-server na API MP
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

// --- Rotas Publicas (Planos + Webhooks de Pagamento) ---
router.get('/plans', async (_req, res) => {
  try {
    const rows = await query<any>(`SELECT * FROM plans WHERE is_active = TRUE ORDER BY sort_order ASC`);
    res.json({ success: true, plans: rows.map(mapPlanRow) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/webhook/mercadopago', async (req, res) => {
  try {
    const topic = String(req.body?.type || req.query.topic || req.body?.topic || '');
    const resourceId = String(req.body?.data?.id || req.query.id || req.query['data.id'] || '');
    if (topic && resourceId) {
      if (!verifyMercadoPagoWebhookSignature(req, resourceId)) {
        console.warn(`[Webhook/MP] x-signature divergente para recurso ${resourceId} — validando apenas via API oficial MP.`);
      }
      paymentService.handleMercadoPagoWebhook(topic, resourceId).catch(() => {});
    }
    res.status(200).json({ received: true });
  } catch {
    res.status(200).json({ received: true });
  }
});

router.post('/webhook/paypal', async (req, res) => {
  try {
    const eventType = String(req.body?.event_type || '');
    const resource = req.body?.resource || {};
    if (eventType === 'PAYMENT.CAPTURE.COMPLETED' || eventType === 'CHECKOUT.ORDER.APPROVED') {
      const orderId = String(resource?.supplementary_data?.related_ids?.order_id || resource?.id || '').trim();
      if (orderId) {
        // Confirma o pagamento diretamente na API oficial do PayPal antes de aprovar
        await paymentService.verifyAndApprovePayPalOrder(orderId).catch(() => false);
      }
    }
    res.status(200).json({ received: true });
  } catch {
    res.status(200).json({ received: true });
  }
});

// --- Rotas Autenticadas ---
router.get('/payments', requireAuth, async (req, res) => {
  try {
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
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.get('/payments/:id/status', requireAuth, async (req, res) => {
  try {
    const rows = await query<any>(`SELECT id FROM payments WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      req.effectiveTenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Pagamento não encontrado.' });
      return;
    }
    const status = await paymentService.checkMercadoPagoPaymentStatus(req.params.id);
    res.json({ success: true, ...status });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/checkout/pix', requireAuth, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const data = await tenantService.getById(tenantId);
    const planId = String(req.body?.planId || data?.tenant.planId || 'plan-pro');
    const result = await paymentService.createMercadoPagoPix({
      tenantId,
      planId,
      payerEmail: req.user!.email,
      payerName: req.user!.username,
    });
    res.json({ success: true, checkout: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message });
  }
});

router.post('/checkout/card-subscription', requireAuth, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const data = await tenantService.getById(tenantId);
    const planId = String(req.body?.planId || data?.tenant.planId || 'plan-pro');
    const origin = sanitizeRedirectOrigin(req.headers.origin, env.publicAppUrl);
    const result = await paymentService.createMercadoPagoCardSubscription({
      tenantId,
      planId,
      payerEmail: req.user!.email,
      backUrl: `${origin}/?tab=billing`,
    });
    res.json({ success: true, checkout: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message });
  }
});

router.post('/checkout/debit', requireAuth, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const data = await tenantService.getById(tenantId);
    const planId = String(req.body?.planId || data?.tenant.planId || 'plan-pro');
    const origin = sanitizeRedirectOrigin(req.headers.origin, env.publicAppUrl);
    const result = await paymentService.createMercadoPagoCheckoutPro({
      tenantId,
      planId,
      payerEmail: req.user!.email,
      backUrl: `${origin}/?tab=billing`,
    });
    res.json({ success: true, checkout: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message });
  }
});

router.post('/checkout/paypal', requireAuth, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const data = await tenantService.getById(tenantId);
    const planId = String(req.body?.planId || data?.tenant.planId || 'plan-pro');
    const origin = sanitizeRedirectOrigin(req.headers.origin, env.publicAppUrl);
    const result = await paymentService.createPayPalOrder({
      tenantId,
      planId,
      returnUrl: `${origin}/?tab=billing&paypal=success`,
      cancelUrl: `${origin}/?tab=billing&paypal=cancel`,
    });
    res.json({ success: true, checkout: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message });
  }
});

router.post('/checkout/paypal/capture', requireAuth, async (req, res) => {
  try {
    const orderId = String(req.body?.orderId || '').trim();
    if (!orderId) {
      res.status(400).json({ success: false, error: 'orderId do PayPal obrigatório.' });
      return;
    }
    const result = await paymentService.capturePayPalOrder(orderId);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message });
  }
});

export default router;
