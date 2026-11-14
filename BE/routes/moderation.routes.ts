import { Router } from 'express';
import { requireActiveSubscription, requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { asyncHandler } from '../middlewares/http.middleware.js';
import { moderationController } from '../controllers/moderationController.js';

const router = Router();
router.use(requireAuth);

router.get('/stats', asyncHandler(moderationController.getStats.bind(moderationController)));
router.get('/reviews', asyncHandler(moderationController.listReviews.bind(moderationController)));
router.post('/reviews/:id/decide', requireActiveSubscription, asyncHandler(moderationController.decideReview.bind(moderationController)));

router.get('/hashes', asyncHandler(moderationController.listHashes.bind(moderationController)));
router.patch('/hashes/:id', requireActiveSubscription, asyncHandler(moderationController.updateHashVerdict.bind(moderationController)));
router.delete('/hashes/:id', requireRole('SUPER_ADMIN', 'TENANT_OWNER'), asyncHandler(moderationController.deleteHash.bind(moderationController)));

router.get('/universal-list', asyncHandler(moderationController.listUniversalList.bind(moderationController)));
router.post('/universal-list', requireActiveSubscription, asyncHandler(moderationController.addUniversalList.bind(moderationController)));
router.delete('/universal-list/:id', requireActiveSubscription, asyncHandler(moderationController.deleteUniversalList.bind(moderationController)));

router.get('/mutes', asyncHandler(moderationController.listMutes.bind(moderationController)));
router.post('/mutes', requireActiveSubscription, asyncHandler(moderationController.createMute.bind(moderationController)));
router.delete('/mutes/:id', requireActiveSubscription, asyncHandler(moderationController.deleteMute.bind(moderationController)));

router.get('/strikes', asyncHandler(moderationController.listStrikes.bind(moderationController)));
router.post('/strikes/:memberId/reset', requireActiveSubscription, asyncHandler(moderationController.resetStrike.bind(moderationController)));
router.get('/events', asyncHandler(moderationController.listEvents.bind(moderationController)));

export default router;
