import { Router } from 'express';
import { commandsController } from '../controllers/commandsController.js';
import {
  bulkActionBodySchema,
  bulkPrefixBodySchema,
  commandKeyParamDto,
  createCommandBodySchema,
  emptyBodyDto,
  emptyQueryDto,
  idParamDto,
  importCommandsBodySchema,
  updateCommandBodyDto,
} from '../dto/index.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(commandsController.list.bind(commandsController))
);
router.get(
  '/export',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(commandsController.exportJson.bind(commandsController))
);
router.get(
  '/diagnose',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(commandsController.diagnose.bind(commandsController))
);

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
router.post(
  '/reset-defaults',
  requireActiveSubscription,
  validateRequest({ body: emptyBodyDto }),
  asyncHandler(commandsController.resetDefaults.bind(commandsController))
);
router.post(
  '/restore-default/:commandKey',
  requireActiveSubscription,
  validateRequest({ params: commandKeyParamDto, body: emptyBodyDto }),
  asyncHandler(commandsController.restoreDefault.bind(commandsController))
);
router.post(
  '/import',
  requireActiveSubscription,
  validateRequest({ body: importCommandsBodySchema }),
  asyncHandler(commandsController.importJson.bind(commandsController))
);
router.post(
  '/fix-conflicts',
  requireActiveSubscription,
  validateRequest({ body: emptyBodyDto }),
  asyncHandler(commandsController.fixConflicts.bind(commandsController))
);

router.patch(
  '/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: updateCommandBodyDto }),
  asyncHandler(commandsController.update.bind(commandsController))
);
router.post(
  '/:id/clone',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: emptyBodyDto }),
  asyncHandler(commandsController.clone.bind(commandsController))
);
router.delete(
  '/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto }),
  asyncHandler(commandsController.remove.bind(commandsController))
);

export default router;
