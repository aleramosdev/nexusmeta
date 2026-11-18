import { Router } from 'express';
import { workflowsController } from '../controllers/workflowsController.js';
import {
  createWorkflowBodySchema,
  emptyQueryDto,
  testWorkflowBodyDto,
  updateWorkflowBodyDto,
  uuidIdParamDto,
  workflowExecutionsQueryDto,
} from '../dto/index.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';
import { validateUuidParam } from '../middlewares/security.middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/catalog',
  validateRequest({ query: emptyQueryDto }),
  workflowsController.getCatalog.bind(workflowsController)
);
router.get(
  '/',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(workflowsController.list.bind(workflowsController))
);
router.post(
  '/',
  requireActiveSubscription,
  validateRequest({ body: createWorkflowBodySchema }),
  asyncHandler(workflowsController.create.bind(workflowsController))
);
router.patch(
  '/:id',
  validateUuidParam('id'),
  requireActiveSubscription,
  validateRequest({ params: uuidIdParamDto, body: updateWorkflowBodyDto }),
  asyncHandler(workflowsController.update.bind(workflowsController))
);
router.post(
  '/:id/test',
  validateUuidParam('id'),
  requireActiveSubscription,
  validateRequest({ params: uuidIdParamDto, body: testWorkflowBodyDto }),
  asyncHandler(workflowsController.test.bind(workflowsController))
);
router.get(
  '/executions',
  validateRequest({ query: workflowExecutionsQueryDto }),
  asyncHandler(workflowsController.listExecutions.bind(workflowsController))
);
router.delete(
  '/:id',
  validateUuidParam('id'),
  validateRequest({ params: uuidIdParamDto }),
  asyncHandler(workflowsController.remove.bind(workflowsController))
);

export default router;
