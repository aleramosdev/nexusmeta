import { Router } from 'express';
import { billingController } from '../controllers/billingController.js';
import {
  billingCancelSubBodyDto,
  billingCardCheckoutBodyDto,
  billingGatewayPlanBodyDto,
  billingPaymentIdParamDto,
  billingPayPalCaptureBodyDto,
  billingPixCheckoutBodyDto,
  billingProrataQueryDto,
  billingSwitchPlanBodyDto,
  emptyQueryDto,
  externalPaymentWebhookBodyDto,
  externalPaymentWebhookQueryDto,
} from '../dto/index.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';
import { supportIdempotency } from '../middlewares/idempotency.middleware.js';

const router = Router();

router.get(
  '/plans',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(billingController.listPlans.bind(billingController))
);
router.get(
  '/gateways',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(billingController.getGatewaysCatalog.bind(billingController))
);
router.post(
  '/webhook/mercadopago',
  validateRequest({ query: externalPaymentWebhookQueryDto, body: externalPaymentWebhookBodyDto }),
  asyncHandler(billingController.webhookMercadoPago.bind(billingController))
);
router.post(
  '/webhook/paypal',
  validateRequest({ query: externalPaymentWebhookQueryDto, body: externalPaymentWebhookBodyDto }),
  asyncHandler(billingController.webhookPayPal.bind(billingController))
);

router.get(
  '/payments',
  requireAuth,
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(billingController.listPayments.bind(billingController))
);
router.delete(
  '/payments/:id',
  requireAuth,
  validateRequest({ params: billingPaymentIdParamDto }),
  asyncHandler(billingController.deletePayment.bind(billingController))
);
router.get(
  '/payments/:id/status',
  requireAuth,
  validateRequest({ params: billingPaymentIdParamDto }),
  asyncHandler(billingController.getPaymentStatus.bind(billingController))
);
router.get(
  '/prorata',
  requireAuth,
  validateRequest({ query: billingProrataQueryDto }),
  asyncHandler(billingController.getProrataPreview.bind(billingController))
);
router.post(
  '/switch-plan',
  requireAuth,
  validateRequest({ body: billingSwitchPlanBodyDto }),
  supportIdempotency({ routeKey: 'POST:/api/billing/switch-plan' }),
  asyncHandler(billingController.switchPlanWithCredit.bind(billingController))
);
router.post(
  '/checkout/pix',
  requireAuth,
  validateRequest({ body: billingPixCheckoutBodyDto }),
  supportIdempotency({ routeKey: 'POST:/api/billing/checkout/pix' }),
  asyncHandler(billingController.checkoutPix.bind(billingController))
);
router.post(
  '/checkout/card-subscription',
  requireAuth,
  validateRequest({ body: billingCardCheckoutBodyDto }),
  supportIdempotency({ routeKey: 'POST:/api/billing/checkout/card-subscription' }),
  asyncHandler(billingController.checkoutCardSubscription.bind(billingController))
);
router.post(
  '/checkout/debit',
  requireAuth,
  validateRequest({ body: billingCardCheckoutBodyDto }),
  supportIdempotency({ routeKey: 'POST:/api/billing/checkout/debit' }),
  asyncHandler(billingController.checkoutDebit.bind(billingController))
);
router.post(
  '/checkout/apple-pay',
  requireAuth,
  validateRequest({ body: billingGatewayPlanBodyDto }),
  supportIdempotency({ routeKey: 'POST:/api/billing/checkout/apple-pay' }),
  asyncHandler(billingController.checkoutApplePay.bind(billingController))
);
router.post(
  '/checkout/google-pay',
  requireAuth,
  validateRequest({ body: billingGatewayPlanBodyDto }),
  supportIdempotency({ routeKey: 'POST:/api/billing/checkout/google-pay' }),
  asyncHandler(billingController.checkoutGooglePay.bind(billingController))
);
router.post(
  '/checkout/stripe',
  requireAuth,
  validateRequest({ body: billingGatewayPlanBodyDto }),
  supportIdempotency({ routeKey: 'POST:/api/billing/checkout/stripe' }),
  asyncHandler(billingController.checkoutStripe.bind(billingController))
);
router.post(
  '/checkout/paypal',
  requireAuth,
  validateRequest({ body: billingGatewayPlanBodyDto }),
  supportIdempotency({ routeKey: 'POST:/api/billing/checkout/paypal' }),
  asyncHandler(billingController.checkoutPayPal.bind(billingController))
);
router.post(
  '/checkout/paypal/capture',
  requireAuth,
  validateRequest({ body: billingPayPalCaptureBodyDto }),
  supportIdempotency({ routeKey: 'POST:/api/billing/checkout/paypal/capture' }),
  asyncHandler(billingController.checkoutPayPalCapture.bind(billingController))
);
router.post(
  '/subscription/cancel',
  requireAuth,
  validateRequest({ body: billingCancelSubBodyDto }),
  asyncHandler(billingController.cancelSubscription.bind(billingController))
);

export default router;
