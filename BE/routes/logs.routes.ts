import { Router } from 'express';
import { logsController } from '../controllers/logsController.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler } from '../middlewares/http.middleware.js';

const router = Router();
router.use(requireAuth);

router.get('/', asyncHandler(logsController.list.bind(logsController)));
router.get('/stream', logsController.stream.bind(logsController));
router.get('/export.csv', asyncHandler(logsController.exportCsv.bind(logsController)));

export default router;
