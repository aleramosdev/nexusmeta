import { Router } from 'express';
import { createWorkflowBodySchema, workflowsController } from '../controllers/workflowsController.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';
import { validateUuidParam } from '../middlewares/security.middleware.js';

const router = Router();
router.use(requireAuth);

router.get('/catalog', workflowsController.getCatalog.bind(workflowsController));
router.get('/', asyncHandler(workflowsController.list.bind(workflowsController)));
router.post(
  '/',
  requireActiveSubscription,
  validateRequest({ body: createWorkflowBodySchema }),
  asyncHandler(workflowsController.create.bind(workflowsController))
);
router.patch('/:id', validateUuidParam('id'), requireActiveSubscription, asyncHandler(workflowsController.update.bind(workflowsController)));
router.post('/:id/test', validateUuidParam('id'), requireActiveSubscription, asyncHandler(workflowsController.test.bind(workflowsController)));
router.get('/executions', asyncHandler(workflowsController.listExecutions.bind(workflowsController)));
router.delete('/:id', validateUuidParam('id'), asyncHandler(workflowsController.remove.bind(workflowsController)));

export default router;
