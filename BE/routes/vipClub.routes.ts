import { Router } from 'express';
import { vipClubController } from '../controllers/vipClubController.js';
import { emptyBodyDto, emptyQueryDto, idParamDto } from '../dto/common.dto.js';
import {
  createVipPlanBodyDto,
  listVipSubsQueryDto,
  manualVipActivateBodyDto,
  manualVipGrantBodyDto,
  publicVipCheckoutBodyDto,
  updateVipPlanBodyDto,
  vipPlanSlugParamDto,
} from '../dto/vipClub.dto.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';
import { supportIdempotency } from '../middlewares/idempotency.middleware.js';

export const publicVipClubRouter = Router();
publicVipClubRouter.get(
  '/:slug',
  validateRequest({ params: vipPlanSlugParamDto }),
  asyncHandler(vipClubController.renderPublicCheckoutPage.bind(vipClubController))
);
publicVipClubRouter.post(
  '/:slug/checkout',
  validateRequest({ params: vipPlanSlugParamDto, body: publicVipCheckoutBodyDto }),
  asyncHandler(vipClubController.publicCheckout.bind(vipClubController))
);

const router = Router();
router.use(requireAuth);

router.get(
  '/plans',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(vipClubController.listPlans.bind(vipClubController))
);
router.post(
  '/plans',
  requireActiveSubscription,
  validateRequest({ body: createVipPlanBodyDto }),
  asyncHandler(vipClubController.createPlan.bind(vipClubController))
);
router.patch(
  '/plans/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: updateVipPlanBodyDto }),
  asyncHandler(vipClubController.updatePlan.bind(vipClubController))
);
router.delete(
  '/plans/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto }),
  asyncHandler(vipClubController.deletePlan.bind(vipClubController))
);

router.get(
  '/subscriptions',
  validateRequest({ query: listVipSubsQueryDto }),
  asyncHandler(vipClubController.listSubscriptions.bind(vipClubController))
);
router.post(
  '/subscriptions/grant',
  requireActiveSubscription,
  supportIdempotency({ required: false }),
  validateRequest({ body: manualVipGrantBodyDto }),
  asyncHandler(vipClubController.grantManualVip.bind(vipClubController))
);
router.post(
  '/subscriptions/:id/activate',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: manualVipActivateBodyDto }),
  asyncHandler(vipClubController.activateSubscription.bind(vipClubController))
);
router.post(
  '/subscriptions/:id/cancel',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: emptyBodyDto }),
  asyncHandler(vipClubController.cancelSubscription.bind(vipClubController))
);

export default router;
