import { Router } from 'express';
import {
  bulkActionBodySchema,
  bulkPrefixBodySchema,
  commandsController,
  createCommandBodySchema,
  importCommandsBodySchema,
} from '../controllers/commandsController.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

const router = Router();
router.use(requireAuth);

router.get('/', asyncHandler(commandsController.list.bind(commandsController)));
router.get('/export', asyncHandler(commandsController.exportJson.bind(commandsController)));
router.get('/diagnose', asyncHandler(commandsController.diagnose.bind(commandsController)));

router.post(
  '/',
  requireActiveSubscription,
  validateRequest({ body: createCommandBodySchema }),
  asyncHandler(commandsController.create.bind(commandsController))
);
router.post(
  '/bulk-prefix',
  requireActiveSubscription,
  validateRequest({ body: bulkPrefixBodySchema }),
  asyncHandler(commandsController.bulkPrefix.bind(commandsController))
);
router.post(
  '/bulk-action',
  requireActiveSubscription,
  validateRequest({ body: bulkActionBodySchema }),
  asyncHandler(commandsController.bulkAction.bind(commandsController))
);
router.post('/reset-defaults', requireActiveSubscription, asyncHandler(commandsController.resetDefaults.bind(commandsController)));
router.post(
  '/restore-default/:commandKey',
  requireActiveSubscription,
  asyncHandler(commandsController.restoreDefault.bind(commandsController))
);
router.post(
  '/import',
  requireActiveSubscription,
  validateRequest({ body: importCommandsBodySchema }),
  asyncHandler(commandsController.importJson.bind(commandsController))
);
router.post('/fix-conflicts', requireActiveSubscription, asyncHandler(commandsController.fixConflicts.bind(commandsController)));

router.patch('/:id', requireActiveSubscription, asyncHandler(commandsController.update.bind(commandsController)));
router.post('/:id/clone', requireActiveSubscription, asyncHandler(commandsController.clone.bind(commandsController)));
router.delete('/:id', requireActiveSubscription, asyncHandler(commandsController.remove.bind(commandsController)));

export default router;
