import { Router } from 'express';
import { billingController } from '../controllers/billingController.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler } from '../middlewares/http.middleware.js';

const router = Router();

// --- Rotas Públicas (Planos + Catálogo Gateways + Webhooks de Pagamento) ---
router.get('/plans', asyncHandler(billingController.listPlans.bind(billingController)));
router.get('/gateways', asyncHandler(billingController.getGatewaysCatalog.bind(billingController)));
router.post('/webhook/mercadopago', asyncHandler(billingController.webhookMercadoPago.bind(billingController)));
router.post('/webhook/paypal', asyncHandler(billingController.webhookPayPal.bind(billingController)));

// --- Rotas Autenticadas ---
router.get('/payments', requireAuth, asyncHandler(billingController.listPayments.bind(billingController)));
router.delete('/payments/:id', requireAuth, asyncHandler(billingController.deletePayment.bind(billingController)));
router.get('/payments/:id/status', requireAuth, asyncHandler(billingController.getPaymentStatus.bind(billingController)));
router.get('/prorata', requireAuth, asyncHandler(billingController.getProrataPreview.bind(billingController)));
router.post('/switch-plan', requireAuth, asyncHandler(billingController.switchPlanWithCredit.bind(billingController)));
router.post('/checkout/pix', requireAuth, asyncHandler(billingController.checkoutPix.bind(billingController)));
router.post(
  '/checkout/card-subscription',
  requireAuth,
  asyncHandler(billingController.checkoutCardSubscription.bind(billingController))
);
router.post('/checkout/debit', requireAuth, asyncHandler(billingController.checkoutDebit.bind(billingController)));
router.post('/checkout/apple-pay', requireAuth, asyncHandler(billingController.checkoutApplePay.bind(billingController)));
router.post('/checkout/google-pay', requireAuth, asyncHandler(billingController.checkoutGooglePay.bind(billingController)));
router.post('/checkout/stripe', requireAuth, asyncHandler(billingController.checkoutStripe.bind(billingController)));
router.post('/checkout/paypal', requireAuth, asyncHandler(billingController.checkoutPayPal.bind(billingController)));
router.post('/checkout/paypal/capture', requireAuth, asyncHandler(billingController.checkoutPayPalCapture.bind(billingController)));
router.post('/subscription/cancel', requireAuth, asyncHandler(billingController.cancelSubscription.bind(billingController)));

export default router;
