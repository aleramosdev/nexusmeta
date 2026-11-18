import { Router } from 'express';
import {
  aiController,
  applyRecommendedConfigBodySchema,
  discoverModelsBodySchema,
  knowledgeBodySchema,
  playgroundBodySchema,
  recommendConfigBodySchema,
  replaceAiRoutesBodySchema,
  testAiRouteBodySchema,
} from '../controllers/aiController.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';
import { validateUuidParam } from '../middlewares/security.middleware.js';

const router = Router();
router.use(requireAuth);

router.get('/config', asyncHandler(aiController.getConfig.bind(aiController)));
router.patch('/config', requireActiveSubscription, asyncHandler(aiController.updateConfig.bind(aiController)));
router.post('/generate-avatar', requireActiveSubscription, asyncHandler(aiController.generateAvatar.bind(aiController)));
router.post('/generate-stickers', requireActiveSubscription, asyncHandler(aiController.generateStickers.bind(aiController)));
router.post('/generate-custom-sticker', requireActiveSubscription, asyncHandler(aiController.generateCustomSticker.bind(aiController)));

router.post(
  '/playground',
  requireActiveSubscription,
  validateRequest({ body: playgroundBodySchema }),
  asyncHandler(aiController.runPlayground.bind(aiController))
);
router.delete('/memory/:groupJid', requireActiveSubscription, asyncHandler(aiController.clearMemory.bind(aiController)));
router.get('/memory/stats', asyncHandler(aiController.getMemoryStats.bind(aiController)));
router.get('/usage-breakdown', asyncHandler(aiController.getUsageBreakdown.bind(aiController)));

router.get('/knowledge', asyncHandler(aiController.listKnowledge.bind(aiController)));
router.post(
  '/knowledge',
  requireActiveSubscription,
  validateRequest({ body: knowledgeBodySchema }),
  asyncHandler(aiController.createKnowledge.bind(aiController))
);
router.patch('/knowledge/:id', requireActiveSubscription, asyncHandler(aiController.updateKnowledge.bind(aiController)));
router.delete('/knowledge/:id', requireActiveSubscription, asyncHandler(aiController.deleteKnowledge.bind(aiController)));

router.get('/advisor-tones', aiController.listAdvisorTones.bind(aiController));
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

router.get('/config-snapshots', asyncHandler(aiController.listConfigSnapshots.bind(aiController)));
router.post(
  '/config-snapshots/:id/rollback',
  requireActiveSubscription,
  validateUuidParam('id'),
  asyncHandler(aiController.rollbackConfigSnapshot.bind(aiController))
);

// Multi-IA Catalogo, Descoberta ao vivo e Fila de Fallback Ilimitada
router.get('/catalog', asyncHandler(aiController.getCatalog.bind(aiController)));
router.post(
  '/providers/discover-models',
  requireActiveSubscription,
  validateRequest({ body: discoverModelsBodySchema }),
  asyncHandler(aiController.discoverModels.bind(aiController))
);
router.get('/routes', asyncHandler(aiController.listRoutes.bind(aiController)));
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

export default router;
