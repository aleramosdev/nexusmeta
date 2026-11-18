import { Router } from 'express';
import { instancesController } from '../controllers/instancesController.js';
import {
  autoPromoteBodyDto,
  circulationConfigBodyDto,
  circulationSimulateBodyDto,
  connectInstanceBodyDto,
  createGatewayApiKeyBodyDto,
  createGatewayWebhookBodyDto,
  createInstanceSchema,
  emptyBodyDto,
  emptyQueryDto,
  idParamDto,
  pairingCodeBodyDto,
  profilePictureBodyDto,
  sendTestSchema,
  updateInstanceBodyDto,
} from '../dto/index.js';
import { requireActiveSubscription, requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(instancesController.list.bind(instancesController))
);
router.get(
  '/circulation/status',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(instancesController.getCirculationStatus.bind(instancesController))
);
router.patch(
  '/circulation/config',
  requireActiveSubscription,
  validateRequest({ body: circulationConfigBodyDto }),
  asyncHandler(instancesController.updateCirculationConfig.bind(instancesController))
);
router.post(
  '/circulation/simulate',
  validateRequest({ body: circulationSimulateBodyDto }),
  asyncHandler(instancesController.simulateCirculation.bind(instancesController))
);
router.post(
  '/',
  requireActiveSubscription,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ body: createInstanceSchema }),
  asyncHandler(instancesController.create.bind(instancesController))
);
router.patch(
  '/:id',
  requireActiveSubscription,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ params: idParamDto, body: updateInstanceBodyDto }),
  asyncHandler(instancesController.update.bind(instancesController))
);
router.post(
  '/:id/restart',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: emptyBodyDto }),
  asyncHandler(instancesController.restart.bind(instancesController))
);
router.post(
  '/:id/send-test',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: sendTestSchema }),
  asyncHandler(instancesController.sendTest.bind(instancesController))
);
router.post(
  '/:id/connect',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: connectInstanceBodyDto }),
  asyncHandler(instancesController.connect.bind(instancesController))
);
router.post(
  '/:id/pairing-code',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: pairingCodeBodyDto }),
  asyncHandler(instancesController.pairingCode.bind(instancesController))
);
router.post(
  '/:id/disconnect',
  validateRequest({ params: idParamDto, body: emptyBodyDto }),
  asyncHandler(instancesController.disconnect.bind(instancesController))
);
router.post(
  '/:id/sync-groups',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: emptyBodyDto }),
  asyncHandler(instancesController.syncGroups.bind(instancesController))
);
router.post(
  '/:id/auto-promote',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: autoPromoteBodyDto }),
  asyncHandler(instancesController.autoPromote.bind(instancesController))
);
router.post(
  '/:id/profile-picture',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: profilePictureBodyDto }),
  asyncHandler(instancesController.updateBotProfilePicture.bind(instancesController))
);
router.delete(
  '/:id',
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ params: idParamDto }),
  asyncHandler(instancesController.remove.bind(instancesController))
);

router.get(
  '/gateway/config',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(instancesController.getGatewayConfig.bind(instancesController))
);
router.post(
  '/gateway/webhooks',
  requireActiveSubscription,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ body: createGatewayWebhookBodyDto }),
  asyncHandler(instancesController.createGatewayWebhook.bind(instancesController))
);
router.delete(
  '/gateway/webhooks/:id',
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ params: idParamDto }),
  asyncHandler(instancesController.deleteGatewayWebhook.bind(instancesController))
);
router.post(
  '/gateway/api-keys',
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ body: createGatewayApiKeyBodyDto }),
  asyncHandler(instancesController.createGatewayApiKey.bind(instancesController))
);
router.delete(
  '/gateway/api-keys/:id',
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ params: idParamDto }),
  asyncHandler(instancesController.deleteGatewayApiKey.bind(instancesController))
);

export default router;
