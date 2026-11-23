import { Router } from 'express';
import { growthPostsController } from '../controllers/growthPostsController.js';
import { emptyQueryDto, idParamDto } from '../dto/common.dto.js';
import {
  createClonerRuleBodyDto,
  createTrackedLinkBodyDto,
  publishStatusBodyDto,
  shortCodeParamDto,
  testRewriteOfferBodyDto,
  updateClonerRuleBodyDto,
} from '../dto/growthPosts.dto.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

export const publicShortLinkRouter = Router();
publicShortLinkRouter.get(
  '/:code',
  validateRequest({ params: shortCodeParamDto }),
  asyncHandler(growthPostsController.redirectTrackedLink.bind(growthPostsController))
);

const router = Router();
router.use(requireAuth);

router.get(
  '/links/analytics',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(growthPostsController.getLinkAnalytics.bind(growthPostsController))
);
router.post(
  '/links',
  requireActiveSubscription,
  validateRequest({ body: createTrackedLinkBodyDto }),
  asyncHandler(growthPostsController.createTrackedLink.bind(growthPostsController))
);
router.delete(
  '/links/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto }),
  asyncHandler(growthPostsController.deleteTrackedLink.bind(growthPostsController))
);

router.get(
  '/cloner/rules',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(growthPostsController.listClonerRules.bind(growthPostsController))
);
router.post(
  '/cloner/rules',
  requireActiveSubscription,
  validateRequest({ body: createClonerRuleBodyDto }),
  asyncHandler(growthPostsController.createClonerRule.bind(growthPostsController))
);
router.patch(
  '/cloner/rules/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: updateClonerRuleBodyDto }),
  asyncHandler(growthPostsController.updateClonerRule.bind(growthPostsController))
);
router.delete(
  '/cloner/rules/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto }),
  asyncHandler(growthPostsController.deleteClonerRule.bind(growthPostsController))
);
router.post(
  '/cloner/test-rewrite',
  validateRequest({ body: testRewriteOfferBodyDto }),
  asyncHandler(growthPostsController.testRewriteOffer.bind(growthPostsController))
);

router.post(
  '/status/publish',
  requireActiveSubscription,
  validateRequest({ body: publishStatusBodyDto }),
  asyncHandler(growthPostsController.publishStatus.bind(growthPostsController))
);

export default router;
