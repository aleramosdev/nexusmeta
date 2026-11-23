import { Router } from 'express';
import { nexusMindController } from '../controllers/nexusMindController.js';
import { idParamDto } from '../dto/common.dto.js';
import {
  createGroupMemoryBodyDto,
  createGroupMomentBodyDto,
  generateGroupMemeBodyDto,
  nexusMindGroupQueryDto,
  pinGroupMemoryBodyDto,
  ragImportFileBodyDto,
  ragImportUrlBodyDto,
  simulateLocalBrainBodyDto,
  testVoiceTtsBodyDto,
} from '../dto/nexusMind.dto.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/brain',
  validateRequest({ query: nexusMindGroupQueryDto }),
  asyncHandler(nexusMindController.getBrainOverview.bind(nexusMindController))
);
router.post(
  '/memories',
  requireActiveSubscription,
  validateRequest({ body: createGroupMemoryBodyDto }),
  asyncHandler(nexusMindController.createMemory.bind(nexusMindController))
);
router.patch(
  '/memories/:id/pin',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: pinGroupMemoryBodyDto }),
  asyncHandler(nexusMindController.pinMemory.bind(nexusMindController))
);
router.delete(
  '/memories/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto }),
  asyncHandler(nexusMindController.deleteMemory.bind(nexusMindController))
);
router.delete(
  '/people/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto }),
  asyncHandler(nexusMindController.deletePersonProfile.bind(nexusMindController))
);
router.post(
  '/moments',
  requireActiveSubscription,
  validateRequest({ body: createGroupMomentBodyDto }),
  asyncHandler(nexusMindController.createMoment.bind(nexusMindController))
);
router.delete(
  '/moments/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto }),
  asyncHandler(nexusMindController.deleteMoment.bind(nexusMindController))
);
router.post(
  '/memes/generate',
  requireActiveSubscription,
  validateRequest({ body: generateGroupMemeBodyDto }),
  asyncHandler(nexusMindController.generateMeme.bind(nexusMindController))
);
router.post(
  '/simulate',
  validateRequest({ body: simulateLocalBrainBodyDto }),
  asyncHandler(nexusMindController.simulateLocalBrain.bind(nexusMindController))
);
router.post(
  '/rag/import-url',
  requireActiveSubscription,
  validateRequest({ body: ragImportUrlBodyDto }),
  asyncHandler(nexusMindController.ragImportUrl.bind(nexusMindController))
);
router.post(
  '/rag/import-file',
  requireActiveSubscription,
  validateRequest({ body: ragImportFileBodyDto }),
  asyncHandler(nexusMindController.ragImportFile.bind(nexusMindController))
);
router.post(
  '/voice/test',
  requireActiveSubscription,
  validateRequest({ body: testVoiceTtsBodyDto }),
  asyncHandler(nexusMindController.testVoiceTts.bind(nexusMindController))
);

export default router;
