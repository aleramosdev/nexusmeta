import { Router } from 'express';
import { crmController } from '../controllers/crmController.js';
import { emptyQueryDto, idParamDto } from '../dto/common.dto.js';
import {
  createCrmContactBodyDto,
  createQuickReplyBodyDto,
  crmContactsQueryDto,
  crmHandoffBodyDto,
  crmSendMessageBodyDto,
  updateCrmContactBodyDto,
} from '../dto/crm.dto.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';
import { supportIdempotency } from '../middlewares/idempotency.middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/contacts',
  validateRequest({ query: crmContactsQueryDto }),
  asyncHandler(crmController.listContacts.bind(crmController))
);
router.post(
  '/contacts',
  requireActiveSubscription,
  validateRequest({ body: createCrmContactBodyDto }),
  asyncHandler(crmController.createContact.bind(crmController))
);
router.get(
  '/contacts/:id',
  validateRequest({ params: idParamDto, query: emptyQueryDto }),
  asyncHandler(crmController.getContact360.bind(crmController))
);
router.patch(
  '/contacts/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: updateCrmContactBodyDto }),
  asyncHandler(crmController.updateContact.bind(crmController))
);
router.delete(
  '/contacts/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto }),
  asyncHandler(crmController.deleteContact.bind(crmController))
);
router.post(
  '/contacts/:id/handoff',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: crmHandoffBodyDto }),
  asyncHandler(crmController.setHandoffPause.bind(crmController))
);
router.post(
  '/contacts/:id/send',
  requireActiveSubscription,
  supportIdempotency({ required: false }),
  validateRequest({ params: idParamDto, body: crmSendMessageBodyDto }),
  asyncHandler(crmController.sendMessage.bind(crmController))
);

router.get(
  '/quick-replies',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(crmController.listQuickReplies.bind(crmController))
);
router.post(
  '/quick-replies',
  requireActiveSubscription,
  validateRequest({ body: createQuickReplyBodyDto }),
  asyncHandler(crmController.createQuickReply.bind(crmController))
);
router.delete(
  '/quick-replies/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto }),
  asyncHandler(crmController.deleteQuickReply.bind(crmController))
);

export default router;
