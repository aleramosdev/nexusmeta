import { Router } from 'express';
import { mcpAssistantController } from '../controllers/mcpAssistantController.js';
import {
  emptyQueryDto,
  mcpAssistedExecuteBodyDto,
  mcpAssistedPlanBodyDto,
  mcpExecuteToolBodyDto,
} from '../dto/index.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/catalog',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(mcpAssistantController.getCatalog.bind(mcpAssistantController))
);

router.get(
  '/diagnostic',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(mcpAssistantController.getDiagnostic.bind(mcpAssistantController))
);

router.post(
  '/plan',
  requireActiveSubscription,
  validateRequest({ body: mcpAssistedPlanBodyDto }),
  asyncHandler(mcpAssistantController.buildPlan.bind(mcpAssistantController))
);

router.post(
  '/execute',
  requireActiveSubscription,
  validateRequest({ body: mcpAssistedExecuteBodyDto }),
  asyncHandler(mcpAssistantController.executePlan.bind(mcpAssistantController))
);

router.post(
  '/tools/execute',
  requireActiveSubscription,
  validateRequest({ body: mcpExecuteToolBodyDto }),
  asyncHandler(mcpAssistantController.executeTool.bind(mcpAssistantController))
);

export default router;
