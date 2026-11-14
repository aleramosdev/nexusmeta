import { Router } from 'express';
import { billingController } from '../controllers/billingController.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler } from '../middlewares/http.middleware.js';

const router = Router();

// --- Rotas Públicas (Planos + Webhooks de Pagamento) ---
router.get('/plans', asyncHandler(billingController.listPlans.bind(billingController)));
router.post('/webhook/mercadopago', asyncHandler(billingController.webhookMercadoPago.bind(billingController)));
router.post('/webhook/paypal', asyncHandler(billingController.webhookPayPal.bind(billingController)));

// --- Rotas Autenticadas ---
router.get('/payments', requireAuth, asyncHandler(billingController.listPayments.bind(billingController)));
router.get('/payments/:id/status', requireAuth, asyncHandler(billingController.getPaymentStatus.bind(billingController)));
router.post('/checkout/pix', requireAuth, asyncHandler(billingController.checkoutPix.bind(billingController)));
router.post(
  '/checkout/card-subscription',
  requireAuth,
  asyncHandler(billingController.checkoutCardSubscription.bind(billingController))
);
router.post('/checkout/debit', requireAuth, asyncHandler(billingController.checkoutDebit.bind(billingController)));
router.post('/checkout/paypal', requireAuth, billingController.checkoutPayPal.bind(billingController));
router.post('/checkout/paypal/capture', requireAuth, billingController.checkoutPayPalCapture.bind(billingController));

export default router;
