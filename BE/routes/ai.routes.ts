import { Router } from 'express';
import { aiController } from '../controllers/aiController.js';
import {
  aiCatalogQueryDto,
  aiUsageBreakdownQueryDto,
  applyAvatarWhatsappBodyDto,
  applyRecommendedConfigBodySchema,
  configSnapshotsQueryDto,
  discoverModelsBodySchema,
  emptyBodyDto,
  emptyQueryDto,
  enhanceAvatarDescriptionBodyDto,
  generateAvatarBodyDto,
  generateCustomStickerBodyDto,
  generateStickersBodyDto,
  groupJidParamDto,
  idParamDto,
  knowledgeBodySchema,
  playgroundBodySchema,
  recommendConfigBodySchema,
  replaceAiRoutesBodySchema,
  sendStudioStickerBodyDto,
  testAiRouteBodySchema,
  updateAiConfigBodyDto,
  updateKnowledgeBodyDto,
  uuidIdParamDto,
} from '../dto/index.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';
import { validateUuidParam } from '../middlewares/security.middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/config',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(aiController.getConfig.bind(aiController))
);
router.patch(
  '/config',
  requireActiveSubscription,
  validateRequest({ body: updateAiConfigBodyDto }),
  asyncHandler(aiController.updateConfig.bind(aiController))
);
router.post(
  '/generate-avatar',
  requireActiveSubscription,
  validateRequest({ body: generateAvatarBodyDto }),
  asyncHandler(aiController.generateAvatar.bind(aiController))
);
router.post(
  '/enhance-avatar-description',
  requireActiveSubscription,
  validateRequest({ body: enhanceAvatarDescriptionBodyDto }),
  asyncHandler(aiController.enhanceAvatarDescription.bind(aiController))
);
router.post(
  '/apply-avatar-whatsapp',
  requireActiveSubscription,
  validateRequest({ body: applyAvatarWhatsappBodyDto }),
  asyncHandler(aiController.applyAvatarToWhatsApp.bind(aiController))
);
router.post(
  '/generate-stickers',
  requireActiveSubscription,
  validateRequest({ body: generateStickersBodyDto }),
  asyncHandler(aiController.generateStickers.bind(aiController))
);
router.post(
  '/generate-custom-sticker',
  requireActiveSubscription,
  validateRequest({ body: generateCustomStickerBodyDto }),
  asyncHandler(aiController.generateCustomSticker.bind(aiController))
);
router.delete(
  '/stickers/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto }),
  asyncHandler(aiController.deleteCustomSticker.bind(aiController))
);
router.post(
  '/send-sticker-to-group',
  requireActiveSubscription,
  validateRequest({ body: sendStudioStickerBodyDto }),
  asyncHandler(aiController.sendStudioStickerToGroup.bind(aiController))
);
router.get(
  '/audio-stickers',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(aiController.listAudioStickers.bind(aiController))
);
router.delete(
  '/audio-stickers/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto }),
  asyncHandler(aiController.deleteAudioSticker.bind(aiController))
);
router.get(
  '/sticker-models',
  validateRequest({ query: emptyQueryDto }),
  aiController.listStickerModels.bind(aiController)
);

router.post(
  '/playground',
  requireActiveSubscription,
  validateRequest({ body: playgroundBodySchema }),
  asyncHandler(aiController.runPlayground.bind(aiController))
);
router.delete(
  '/memory/:groupJid',
  requireActiveSubscription,
  validateRequest({ params: groupJidParamDto }),
  asyncHandler(aiController.clearMemory.bind(aiController))
);
router.get(
  '/memory/stats',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(aiController.getMemoryStats.bind(aiController))
);
router.get(
  '/usage-breakdown',
  validateRequest({ query: aiUsageBreakdownQueryDto }),
  asyncHandler(aiController.getUsageBreakdown.bind(aiController))
);

router.get(
  '/knowledge',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(aiController.listKnowledge.bind(aiController))
);
router.post(
  '/knowledge',
  requireActiveSubscription,
  validateRequest({ body: knowledgeBodySchema }),
  asyncHandler(aiController.createKnowledge.bind(aiController))
);
router.patch(
  '/knowledge/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: updateKnowledgeBodyDto }),
  asyncHandler(aiController.updateKnowledge.bind(aiController))
);
router.delete(
  '/knowledge/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto }),
  asyncHandler(aiController.deleteKnowledge.bind(aiController))
);

router.get(
  '/advisor-tones',
  validateRequest({ query: emptyQueryDto }),
  aiController.listAdvisorTones.bind(aiController)
);
router.post(
  '/recommend-config',
  requireActiveSubscription,
  validateRequest({ body: recommendConfigBodySchema }),
  asyncHandler(aiController.recommendConfig.bind(aiController))
);
router.post(
  '/apply-recommended-config',
  requireActiveSubscription,
  validateRequest({ body: applyRecommendedConfigBodySchema }),
  asyncHandler(aiController.applyRecommendedConfig.bind(aiController))
);

router.get(
  '/config-snapshots',
  validateRequest({ query: configSnapshotsQueryDto }),
  asyncHandler(aiController.listConfigSnapshots.bind(aiController))
);
router.post(
  '/config-snapshots/:id/rollback',
  requireActiveSubscription,
  validateUuidParam('id'),
  validateRequest({ params: uuidIdParamDto, body: emptyBodyDto }),
  asyncHandler(aiController.rollbackConfigSnapshot.bind(aiController))
);

router.get(
  '/catalog',
  validateRequest({ query: aiCatalogQueryDto }),
  asyncHandler(aiController.getCatalog.bind(aiController))
);
router.post(
  '/providers/discover-models',
  requireActiveSubscription,
  validateRequest({ body: discoverModelsBodySchema }),
  asyncHandler(aiController.discoverModels.bind(aiController))
);
router.get(
  '/routes',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(aiController.listRoutes.bind(aiController))
);
router.put(
  '/routes',
  requireActiveSubscription,
  validateRequest({ body: replaceAiRoutesBodySchema }),
  asyncHandler(aiController.replaceRoutes.bind(aiController))
);
router.post(
  '/routes/test',
  requireActiveSubscription,
  validateRequest({ body: testAiRouteBodySchema }),
  asyncHandler(aiController.testRoute.bind(aiController))
);
router.post(
  '/routes/auto-repair',
  requireActiveSubscription,
  validateRequest({ body: emptyBodyDto }),
  asyncHandler(aiController.autoRepairRoutes.bind(aiController))
);
router.post(
  '/diagnostics',
  requireActiveSubscription,
  validateRequest({ body: emptyBodyDto }),
  asyncHandler(aiController.runDiagnostics.bind(aiController))
);
router.get(
  '/quota-health',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(aiController.getQuotaHealth.bind(aiController))
);

export default router;
