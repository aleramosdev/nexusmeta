import { Router } from 'express';
import { blacklistController, createBlacklistSchema } from '../controllers/blacklistController.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

const router = Router();
router.use(requireAuth);

router.get('/', asyncHandler(blacklistController.list.bind(blacklistController)));
router.post(
  '/',
  requireActiveSubscription,
  validateRequest({ body: createBlacklistSchema }),
  asyncHandler(blacklistController.create.bind(blacklistController))
);
router.patch('/:id', requireActiveSubscription, asyncHandler(blacklistController.update.bind(blacklistController)));
router.delete('/:id', requireActiveSubscription, asyncHandler(blacklistController.remove.bind(blacklistController)));
router.get('/export.csv', asyncHandler(blacklistController.exportCsv.bind(blacklistController)));

export default router;
