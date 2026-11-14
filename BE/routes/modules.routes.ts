import { Router } from 'express';
import {
  applyPresetSchema,
  bulkTemplatesSchema,
  modulesController,
  toggleModuleSchema,
  updatePresetAutoRespSchema,
} from '../controllers/modulesController.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

const router = Router();
router.use(requireAuth);

router.get('/', asyncHandler(modulesController.listModules.bind(modulesController)));
router.get('/arcade-catalog', asyncHandler(modulesController.listArcadeCatalog.bind(modulesController)));
router.get('/auto-response-presets', asyncHandler(modulesController.listAutoResponsePresets.bind(modulesController)));

router.post(
  '/apply-preset',
  requireActiveSubscription,
  validateRequest({ body: applyPresetSchema }),
  asyncHandler(modulesController.applyPreset.bind(modulesController))
);
router.post(
  '/auto-response-presets/reset',
  requireActiveSubscription,
  asyncHandler(modulesController.resetAutoResponsePresets.bind(modulesController))
);
router.patch(
  '/auto-response-presets/:presetId',
  requireActiveSubscription,
  validateRequest({ body: updatePresetAutoRespSchema }),
  asyncHandler(modulesController.updateAutoResponsePreset.bind(modulesController))
);
router.delete(
  '/auto-response-presets/:presetId',
  requireActiveSubscription,
  asyncHandler(modulesController.deleteAutoResponsePreset.bind(modulesController))
);
router.post(
  '/templates/apply-bulk',
  requireActiveSubscription,
  validateRequest({ body: bulkTemplatesSchema }),
  asyncHandler(modulesController.applyTemplatesBulk.bind(modulesController))
);

router.patch(
  '/:moduleId/toggle',
  requireActiveSubscription,
  validateRequest({ body: toggleModuleSchema }),
  asyncHandler(modulesController.toggleModule.bind(modulesController))
);
router.post('/:moduleId/reset', requireActiveSubscription, asyncHandler(modulesController.resetModule.bind(modulesController)));
router.delete('/:moduleId', requireActiveSubscription, asyncHandler(modulesController.deleteModule.bind(modulesController)));

export default router;
