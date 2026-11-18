import { Router } from 'express';
import { overviewController } from '../controllers/overviewController.js';
import { emptyQueryDto } from '../dto/index.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(overviewController.getSummary.bind(overviewController))
);

export default router;
