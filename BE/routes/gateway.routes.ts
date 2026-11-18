import { Router } from 'express';
import { gatewayController, requireGatewayAuth, requireGatewayScope } from '../controllers/gatewayController.js';
import { checkNumberSchema, emptyQueryDto, sendTextSchema } from '../dto/index.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';
import { supportIdempotency } from '../middlewares/idempotency.middleware.js';

const router = Router();
router.use(requireGatewayAuth);

router.get(
  '/health',
  requireGatewayScope('gateway:read'),
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(gatewayController.health.bind(gatewayController))
);
router.post(
  '/check-number',
  requireGatewayScope('gateway:write'),
  validateRequest({ body: checkNumberSchema }),
  asyncHandler(gatewayController.checkNumber.bind(gatewayController))
);
router.get(
  '/instances',
  requireGatewayScope('gateway:read'),
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(gatewayController.listInstances.bind(gatewayController))
);
router.get(
  '/groups',
  requireGatewayScope('gateway:read'),
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(gatewayController.listGroups.bind(gatewayController))
);
router.post(
  '/send-text',
  requireGatewayScope('gateway:write'),
  validateRequest({ body: sendTextSchema }),
  supportIdempotency({ routeKey: 'POST:/api/gateway/send-text' }),
  asyncHandler(gatewayController.sendText.bind(gatewayController))
);

export default router;
