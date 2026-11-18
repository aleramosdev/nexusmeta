import { Router } from 'express';
import { createInstanceSchema, instancesController, sendTestSchema } from '../controllers/instancesController.js';
import { requireActiveSubscription, requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

const router = Router();
router.use(requireAuth);

router.get('/', asyncHandler(instancesController.list.bind(instancesController)));
router.get('/circulation/status', asyncHandler(instancesController.getCirculationStatus.bind(instancesController)));
router.patch(
  '/circulation/config',
  requireActiveSubscription,
  asyncHandler(instancesController.updateCirculationConfig.bind(instancesController))
);
router.post('/circulation/simulate', asyncHandler(instancesController.simulateCirculation.bind(instancesController)));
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
  asyncHandler(instancesController.update.bind(instancesController))
);
router.post('/:id/restart', requireActiveSubscription, asyncHandler(instancesController.restart.bind(instancesController)));
router.post(
  '/:id/send-test',
  requireActiveSubscription,
  validateRequest({ body: sendTestSchema }),
  asyncHandler(instancesController.sendTest.bind(instancesController))
);
router.post('/:id/connect', requireActiveSubscription, asyncHandler(instancesController.connect.bind(instancesController)));
router.post('/:id/pairing-code', requireActiveSubscription, asyncHandler(instancesController.pairingCode.bind(instancesController)));
router.post('/:id/disconnect', asyncHandler(instancesController.disconnect.bind(instancesController)));
router.post('/:id/sync-groups', requireActiveSubscription, asyncHandler(instancesController.syncGroups.bind(instancesController)));
router.post('/:id/auto-promote', requireActiveSubscription, asyncHandler(instancesController.autoPromote.bind(instancesController)));
router.post('/:id/profile-picture', requireActiveSubscription, asyncHandler(instancesController.updateBotProfilePicture.bind(instancesController)));
router.delete('/:id', requireRole('SUPER_ADMIN', 'TENANT_OWNER'), asyncHandler(instancesController.remove.bind(instancesController)));

router.get('/gateway/config', asyncHandler(instancesController.getGatewayConfig.bind(instancesController)));
router.post(
  '/gateway/webhooks',
  requireActiveSubscription,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  asyncHandler(instancesController.createGatewayWebhook.bind(instancesController))
);
router.delete(
  '/gateway/webhooks/:id',
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  asyncHandler(instancesController.deleteGatewayWebhook.bind(instancesController))
);
router.post(
  '/gateway/api-keys',
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  asyncHandler(instancesController.createGatewayApiKey.bind(instancesController))
);
router.delete(
  '/gateway/api-keys/:id',
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  asyncHandler(instancesController.deleteGatewayApiKey.bind(instancesController))
);

export default router;
