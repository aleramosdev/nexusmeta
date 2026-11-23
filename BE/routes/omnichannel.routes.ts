import { Router } from 'express';
import { omnichannelController } from '../controllers/omnichannelController.js';
import { emptyQueryDto, idParamDto } from '../dto/common.dto.js';
import {
  createOmnichannelBridgeBodyDto,
  createOmnichannelChannelBodyDto,
  telegramInboundWebhookBodyDto,
  testOmnichannelSendBodyDto,
  toggleOmnichannelBridgeBodyDto,
} from '../dto/omnichannel.dto.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

const router = Router();

// Webhook público do Telegram autenticado por X-Telegram-Bot-Api-Secret-Token
router.post(
  '/telegram-webhook/:id',
  validateRequest({ params: idParamDto, body: telegramInboundWebhookBodyDto }),
  asyncHandler(omnichannelController.telegramInboundWebhook.bind(omnichannelController))
);

router.use(requireAuth);

router.get(
  '/overview',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(omnichannelController.listOverview.bind(omnichannelController))
);
router.post(
  '/channels',
  requireActiveSubscription,
  validateRequest({ body: createOmnichannelChannelBodyDto }),
  asyncHandler(omnichannelController.createChannel.bind(omnichannelController))
);
router.delete(
  '/channels/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto }),
  asyncHandler(omnichannelController.deleteChannel.bind(omnichannelController))
);

router.post(
  '/bridges',
  requireActiveSubscription,
  validateRequest({ body: createOmnichannelBridgeBodyDto }),
  asyncHandler(omnichannelController.createBridge.bind(omnichannelController))
);
router.patch(
  '/bridges/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: toggleOmnichannelBridgeBodyDto }),
  asyncHandler(omnichannelController.toggleBridge.bind(omnichannelController))
);
router.delete(
  '/bridges/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto }),
  asyncHandler(omnichannelController.deleteBridge.bind(omnichannelController))
);

router.post(
  '/test-send',
  requireActiveSubscription,
  validateRequest({ body: testOmnichannelSendBodyDto }),
  asyncHandler(omnichannelController.testSend.bind(omnichannelController))
);

export default router;
