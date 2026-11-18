import { Router } from 'express';
import { modulesController } from '../controllers/modulesController.js';
import {
  applyPresetSchema,
  bulkTemplatesSchema,
  emptyBodyDto,
  emptyQueryDto,
  moduleIdParamDto,
  presetIdParamDto,
  resetModuleBodyDto,
  toggleModuleSchema,
  updatePresetAutoRespSchema,
} from '../dto/index.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(modulesController.listModules.bind(modulesController))
);
router.get(
  '/arcade-catalog',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(modulesController.listArcadeCatalog.bind(modulesController))
);
router.get(
  '/auto-response-presets',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(modulesController.listAutoResponsePresets.bind(modulesController))
);

router.post(
  '/apply-preset',
  requireActiveSubscription,
  validateRequest({ body: applyPresetSchema }),
  asyncHandler(modulesController.applyPreset.bind(modulesController))
);
router.post(
  '/auto-response-presets/reset',
  requireActiveSubscription,
  validateRequest({ body: emptyBodyDto }),
  asyncHandler(modulesController.resetAutoResponsePresets.bind(modulesController))
);
router.patch(
  '/auto-response-presets/:presetId',
  requireActiveSubscription,
  validateRequest({ params: presetIdParamDto, body: updatePresetAutoRespSchema }),
  asyncHandler(modulesController.updateAutoResponsePreset.bind(modulesController))
);
router.delete(
  '/auto-response-presets/:presetId',
  requireActiveSubscription,
  validateRequest({ params: presetIdParamDto }),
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
  validateRequest({ params: moduleIdParamDto, body: toggleModuleSchema }),
  asyncHandler(modulesController.toggleModule.bind(modulesController))
);
router.post(
  '/:moduleId/reset',
  requireActiveSubscription,
  validateRequest({ params: moduleIdParamDto, body: resetModuleBodyDto }),
  asyncHandler(modulesController.resetModule.bind(modulesController))
);
router.delete(
  '/:moduleId',
  requireActiveSubscription,
  validateRequest({ params: moduleIdParamDto }),
  asyncHandler(modulesController.deleteModule.bind(modulesController))
);

export default router;
