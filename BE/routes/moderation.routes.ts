import { Router } from 'express';
import { moderationController } from '../controllers/moderationController.js';
import {
  addUniversalListBodyDto,
  createModerationMuteBodyDto,
  decideReviewBodyDto,
  emptyBodyDto,
  emptyQueryDto,
  idParamDto,
  memberIdParamDto,
  moderationHashesQueryDto,
  moderationReviewsQueryDto,
  universalListQueryDto,
  updateHashVerdictBodyDto,
} from '../dto/index.js';
import { requireActiveSubscription, requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/stats',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(moderationController.getStats.bind(moderationController))
);
router.get(
  '/reviews',
  validateRequest({ query: moderationReviewsQueryDto }),
  asyncHandler(moderationController.listReviews.bind(moderationController))
);
router.post(
  '/reviews/:id/decide',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: decideReviewBodyDto }),
  asyncHandler(moderationController.decideReview.bind(moderationController))
);

router.get(
  '/hashes',
  validateRequest({ query: moderationHashesQueryDto }),
  asyncHandler(moderationController.listHashes.bind(moderationController))
);
router.patch(
  '/hashes/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: updateHashVerdictBodyDto }),
  asyncHandler(moderationController.updateHashVerdict.bind(moderationController))
);
router.delete(
  '/hashes/:id',
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ params: idParamDto }),
  asyncHandler(moderationController.deleteHash.bind(moderationController))
);

router.get(
  '/universal-list',
  validateRequest({ query: universalListQueryDto }),
  asyncHandler(moderationController.listUniversalList.bind(moderationController))
);
router.post(
  '/universal-list',
  requireActiveSubscription,
  validateRequest({ body: addUniversalListBodyDto }),
  asyncHandler(moderationController.addUniversalList.bind(moderationController))
);
router.delete(
  '/universal-list/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto }),
  asyncHandler(moderationController.deleteUniversalList.bind(moderationController))
);

router.get(
  '/mutes',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(moderationController.listMutes.bind(moderationController))
);
router.post(
  '/mutes',
  requireActiveSubscription,
  validateRequest({ body: createModerationMuteBodyDto }),
  asyncHandler(moderationController.createMute.bind(moderationController))
);
router.delete(
  '/mutes/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto }),
  asyncHandler(moderationController.deleteMute.bind(moderationController))
);

router.get(
  '/strikes',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(moderationController.listStrikes.bind(moderationController))
);
router.post(
  '/strikes/:memberId/reset',
  requireActiveSubscription,
  validateRequest({ params: memberIdParamDto, body: emptyBodyDto }),
  asyncHandler(moderationController.resetStrike.bind(moderationController))
);
router.get(
  '/events',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(moderationController.listEvents.bind(moderationController))
);

export default router;
