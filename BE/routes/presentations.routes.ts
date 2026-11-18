import { Router } from 'express';
import { presentationsController } from '../controllers/presentationsController.js';
import {
  emptyBodyDto,
  extendPresentationBodySchema,
  forwardPresentationAdminsSchema,
  holdPresentationBodySchema,
  idParamDto,
  presentationsListQueryDto,
  rejectPresentationBodySchema,
} from '../dto/index.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  validateRequest({ query: presentationsListQueryDto }),
  asyncHandler(presentationsController.list.bind(presentationsController))
);
router.post(
  '/:id/approve',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: emptyBodyDto }),
  asyncHandler(presentationsController.approve.bind(presentationsController))
);
router.post(
  '/:id/reject',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: rejectPresentationBodySchema }),
  asyncHandler(presentationsController.reject.bind(presentationsController))
);
router.post(
  '/:id/hold',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: holdPresentationBodySchema }),
  asyncHandler(presentationsController.hold.bind(presentationsController))
);
router.post(
  '/:id/forward-admins',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: forwardPresentationAdminsSchema }),
  asyncHandler(presentationsController.forwardToAdmins.bind(presentationsController))
);
router.post(
  '/:id/exempt',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: emptyBodyDto }),
  asyncHandler(presentationsController.exempt.bind(presentationsController))
);
router.post(
  '/:id/extend',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: extendPresentationBodySchema }),
  asyncHandler(presentationsController.extend.bind(presentationsController))
);
router.post(
  '/:id/kick',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: emptyBodyDto }),
  asyncHandler(presentationsController.kick.bind(presentationsController))
);

export default router;
