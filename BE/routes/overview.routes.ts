import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler } from '../middlewares/http.middleware.js';
import { overviewController } from '../controllers/overviewController.js';

const router = Router();
router.use(requireAuth);

router.get('/', asyncHandler(overviewController.getSummary.bind(overviewController)));

export default router;
