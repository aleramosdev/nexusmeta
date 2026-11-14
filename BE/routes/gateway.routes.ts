import { Router } from 'express';
import {
  checkNumberSchema,
  gatewayController,
  requireGatewayAuth,
  requireGatewayScope,
  sendTextSchema,
} from '../controllers/gatewayController.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

const router = Router();
router.use(requireGatewayAuth);

router.get('/health', requireGatewayScope('gateway:read'), asyncHandler(gatewayController.health.bind(gatewayController)));
router.post(
  '/check-number',
  requireGatewayScope('gateway:write'),
  validateRequest({ body: checkNumberSchema }),
  asyncHandler(gatewayController.checkNumber.bind(gatewayController))
);
router.get('/instances', requireGatewayScope('gateway:read'), asyncHandler(gatewayController.listInstances.bind(gatewayController)));
router.get('/groups', requireGatewayScope('gateway:read'), asyncHandler(gatewayController.listGroups.bind(gatewayController)));
router.post(
  '/send-text',
  requireGatewayScope('gateway:write'),
  validateRequest({ body: sendTextSchema }),
  asyncHandler(gatewayController.sendText.bind(gatewayController))
);

export default router;
