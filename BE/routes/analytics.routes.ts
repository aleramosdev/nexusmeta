import { Router } from 'express';
import { analyticsController } from '../controllers/analyticsController.js';
import { analyticsDashboardQueryDto, sendWeeklyDigestBodyDto } from '../dto/analytics.dto.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/executive',
  validateRequest({ query: analyticsDashboardQueryDto }),
  asyncHandler(analyticsController.getExecutiveDashboard.bind(analyticsController))
);
router.post(
  '/weekly-digest/send',
  requireActiveSubscription,
  validateRequest({ body: sendWeeklyDigestBodyDto }),
  asyncHandler(analyticsController.sendWeeklyDigest.bind(analyticsController))
);

export default router;
