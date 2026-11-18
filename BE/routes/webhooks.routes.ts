import { Router } from 'express';
import { webhooksController } from '../controllers/webhooksController.js';
import {
  createGatewayApiKeyBodyDto,
  createInboundWebhookBodyDto,
  createOutboundWebhookSchema,
  emptyBodyDto,
  emptyQueryDto,
  inboundEndpointParamDto,
  receiveInboundWebhookBodyDto,
  updateOutboundWebhookBodyDto,
  uuidIdParamDto,
} from '../dto/index.js';
import { requireActiveSubscription, requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';
import { supportIdempotency } from '../middlewares/idempotency.middleware.js';
import { blockImpersonationForSecrets, gatewayRateLimiter, validateUuidParam } from '../middlewares/security.middleware.js';

const router = Router();

router.post(
  '/in/:endpointKey',
  gatewayRateLimiter,
  validateRequest({ params: inboundEndpointParamDto, body: receiveInboundWebhookBodyDto }),
  asyncHandler(webhooksController.receiveInbound.bind(webhooksController))
);

router.use(requireAuth);

router.get(
  '/catalog',
  validateRequest({ query: emptyQueryDto }),
  webhooksController.getCatalog.bind(webhooksController)
);

router.get(
  '/gateway-keys',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(webhooksController.listGatewayKeys.bind(webhooksController))
);
router.post(
  '/gateway-keys',
  blockImpersonationForSecrets,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ body: createGatewayApiKeyBodyDto }),
  asyncHandler(webhooksController.createGatewayKey.bind(webhooksController))
);
router.delete(
  '/gateway-keys/:id',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ params: uuidIdParamDto }),
  asyncHandler(webhooksController.deleteGatewayKey.bind(webhooksController))
);

router.get(
  '/outbound',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(webhooksController.listOutbound.bind(webhooksController))
);
router.post(
  '/outbound',
  blockImpersonationForSecrets,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ body: createOutboundWebhookSchema }),
  supportIdempotency({ routeKey: 'POST:/api/webhooks/outbound' }),
  asyncHandler(webhooksController.createOutbound.bind(webhooksController))
);
router.patch(
  '/outbound/:id',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ params: uuidIdParamDto, body: updateOutboundWebhookBodyDto }),
  asyncHandler(webhooksController.updateOutbound.bind(webhooksController))
);
router.post(
  '/outbound/:id/test',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireActiveSubscription,
  validateRequest({ params: uuidIdParamDto, body: emptyBodyDto }),
  asyncHandler(webhooksController.testOutbound.bind(webhooksController))
);
router.delete(
  '/outbound/:id',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ params: uuidIdParamDto }),
  asyncHandler(webhooksController.deleteOutbound.bind(webhooksController))
);

router.get(
  '/deliveries',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(webhooksController.listDeliveries.bind(webhooksController))
);
router.post(
  '/deliveries/:id/replay',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  validateRequest({ params: uuidIdParamDto, body: emptyBodyDto }),
  supportIdempotency({ routeKey: 'POST:/api/webhooks/deliveries/replay' }),
  asyncHandler(webhooksController.replayDelivery.bind(webhooksController))
);

router.get(
  '/inbound',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(webhooksController.listInbound.bind(webhooksController))
);
router.post(
  '/inbound',
  blockImpersonationForSecrets,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ body: createInboundWebhookBodyDto }),
  asyncHandler(webhooksController.createInbound.bind(webhooksController))
);
router.delete(
  '/inbound/:id',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ params: uuidIdParamDto }),
  asyncHandler(webhooksController.deleteInbound.bind(webhooksController))
);

export default router;
