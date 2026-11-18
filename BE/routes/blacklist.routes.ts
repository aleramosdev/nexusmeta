import { Router } from 'express';
import { blacklistController } from '../controllers/blacklistController.js';
import {
  createBlacklistSchema,
  emptyQueryDto,
  idParamDto,
  updateBlacklistBodyDto,
} from '../dto/index.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(blacklistController.list.bind(blacklistController))
);
router.post(
  '/',
  requireActiveSubscription,
  validateRequest({ body: createBlacklistSchema }),
  asyncHandler(blacklistController.create.bind(blacklistController))
);
router.patch(
  '/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: updateBlacklistBodyDto }),
  asyncHandler(blacklistController.update.bind(blacklistController))
);
router.delete(
  '/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto }),
  asyncHandler(blacklistController.remove.bind(blacklistController))
);
router.get(
  '/export.csv',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(blacklistController.exportCsv.bind(blacklistController))
);

export default router;
