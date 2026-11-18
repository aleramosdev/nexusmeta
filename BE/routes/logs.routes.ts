import { Router } from 'express';
import { logsController } from '../controllers/logsController.js';
import { logsListQueryDto, logsStreamQueryDto } from '../dto/index.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  validateRequest({ query: logsListQueryDto }),
  asyncHandler(logsController.list.bind(logsController))
);
router.get(
  '/stream',
  validateRequest({ query: logsStreamQueryDto }),
  logsController.stream.bind(logsController)
);
router.get(
  '/export.csv',
  validateRequest({ query: logsListQueryDto }),
  asyncHandler(logsController.exportCsv.bind(logsController))
);

export default router;
