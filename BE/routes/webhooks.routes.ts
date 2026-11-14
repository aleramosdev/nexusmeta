import { Router } from 'express';
import { createOutboundWebhookSchema, webhooksController } from '../controllers/webhooksController.js';
import { requireActiveSubscription, requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';
import { blockImpersonationForSecrets, gatewayRateLimiter, validateUuidParam } from '../middlewares/security.middleware.js';

const router = Router();

// --- Receptor Público de Inbound Webhooks (sem JWT; autenticado por endpointKey + secret) ---
router.post('/in/:endpointKey', gatewayRateLimiter, asyncHandler(webhooksController.receiveInbound.bind(webhooksController)));

// --- Rotas Autenticadas do Painel ---
router.use(requireAuth);

router.get('/catalog', webhooksController.getCatalog.bind(webhooksController));

router.get('/gateway-keys', asyncHandler(webhooksController.listGatewayKeys.bind(webhooksController)));
router.post(
  '/gateway-keys',
  blockImpersonationForSecrets,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  asyncHandler(webhooksController.createGatewayKey.bind(webhooksController))
);
router.delete(
  '/gateway-keys/:id',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  asyncHandler(webhooksController.deleteGatewayKey.bind(webhooksController))
);

router.get('/outbound', asyncHandler(webhooksController.listOutbound.bind(webhooksController)));
router.post(
  '/outbound',
  blockImpersonationForSecrets,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ body: createOutboundWebhookSchema }),
  asyncHandler(webhooksController.createOutbound.bind(webhooksController))
);
router.patch(
  '/outbound/:id',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  asyncHandler(webhooksController.updateOutbound.bind(webhooksController))
);
router.post(
  '/outbound/:id/test',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireActiveSubscription,
  asyncHandler(webhooksController.testOutbound.bind(webhooksController))
);
router.delete(
  '/outbound/:id',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  asyncHandler(webhooksController.deleteOutbound.bind(webhooksController))
);

router.get('/deliveries', asyncHandler(webhooksController.listDeliveries.bind(webhooksController)));
router.post(
  '/deliveries/:id/replay',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  asyncHandler(webhooksController.replayDelivery.bind(webhooksController))
);

router.get('/inbound', asyncHandler(webhooksController.listInbound.bind(webhooksController)));
router.post(
  '/inbound',
  blockImpersonationForSecrets,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  asyncHandler(webhooksController.createInbound.bind(webhooksController))
);
router.delete(
  '/inbound/:id',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  asyncHandler(webhooksController.deleteInbound.bind(webhooksController))
);

export default router;
