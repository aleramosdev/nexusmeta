import { Router } from 'express';
import {
  extendPresentationBodySchema,
  forwardPresentationAdminsSchema,
  holdPresentationBodySchema,
  presentationsController,
  rejectPresentationBodySchema,
} from '../controllers/presentationsController.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

const router = Router();
router.use(requireAuth);

router.get('/', asyncHandler(presentationsController.list.bind(presentationsController)));
router.post('/:id/approve', requireActiveSubscription, asyncHandler(presentationsController.approve.bind(presentationsController)));
router.post(
  '/:id/reject',
  requireActiveSubscription,
  validateRequest({ body: rejectPresentationBodySchema }),
  asyncHandler(presentationsController.reject.bind(presentationsController))
);
router.post(
  '/:id/hold',
  requireActiveSubscription,
  validateRequest({ body: holdPresentationBodySchema }),
  asyncHandler(presentationsController.hold.bind(presentationsController))
);
router.post(
  '/:id/forward-admins',
  requireActiveSubscription,
  validateRequest({ body: forwardPresentationAdminsSchema }),
  asyncHandler(presentationsController.forwardToAdmins.bind(presentationsController))
);
router.post('/:id/exempt', requireActiveSubscription, asyncHandler(presentationsController.exempt.bind(presentationsController)));
router.post(
  '/:id/extend',
  requireActiveSubscription,
  validateRequest({ body: extendPresentationBodySchema }),
  asyncHandler(presentationsController.extend.bind(presentationsController))
);
router.post('/:id/kick', requireActiveSubscription, asyncHandler(presentationsController.kick.bind(presentationsController)));

export default router;
