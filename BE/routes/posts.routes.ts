import { Router } from 'express';
import {
  analyzePostAiSchema,
  bulkImportSchema,
  createPostListSchema,
  generateGroupPromosSchema,
  generatePostAiSchema,
  postsController,
  reorderItemsSchema,
  runListSchema,
  updatePostItemSchema,
  updatePostListSchema,
  uploadPostMediaSchema,
  upsertPostItemSchema,
} from '../controllers/postsController.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';
import { aiRateLimiter, validateUuidParam } from '../middlewares/security.middleware.js';

const router = Router();
router.use(requireAuth);

router.get('/templates', postsController.listTemplates.bind(postsController));
router.get('/promo-catalog', asyncHandler(postsController.getPromoCatalog.bind(postsController)));
router.post('/community-links/fetch', asyncHandler(postsController.fetchCommunityLinks.bind(postsController)));

// Listas de Postagem (Playlists / Campanhas)
router.get('/lists', asyncHandler(postsController.listLists.bind(postsController)));
router.post(
  '/lists',
  requireActiveSubscription,
  validateRequest({ body: createPostListSchema }),
  asyncHandler(postsController.createList.bind(postsController))
);
router.get('/lists/:id', validateUuidParam('id'), asyncHandler(postsController.getList.bind(postsController)));
router.patch(
  '/lists/:id',
  requireActiveSubscription,
  validateUuidParam('id'),
  validateRequest({ body: updatePostListSchema }),
  asyncHandler(postsController.updateList.bind(postsController))
);
router.delete(
  '/lists/:id',
  requireActiveSubscription,
  validateUuidParam('id'),
  asyncHandler(postsController.deleteList.bind(postsController))
);
router.post(
  '/lists/:id/clone',
  requireActiveSubscription,
  validateUuidParam('id'),
  asyncHandler(postsController.cloneList.bind(postsController))
);
router.post(
  '/lists/:id/run-now',
  requireActiveSubscription,
  validateUuidParam('id'),
  validateRequest({ body: runListSchema }),
  asyncHandler(postsController.runListNow.bind(postsController))
);

// Itens das Listas
router.post(
  '/lists/:id/items',
  requireActiveSubscription,
  validateUuidParam('id'),
  validateRequest({ body: upsertPostItemSchema }),
  asyncHandler(postsController.createItem.bind(postsController))
);
router.post(
  '/lists/:id/bulk-import',
  requireActiveSubscription,
  validateUuidParam('id'),
  validateRequest({ body: bulkImportSchema }),
  asyncHandler(postsController.bulkImportItems.bind(postsController))
);
router.post(
  '/lists/:id/generate-group-promos',
  requireActiveSubscription,
  validateUuidParam('id'),
  validateRequest({ body: generateGroupPromosSchema }),
  asyncHandler(postsController.generateGroupPromos.bind(postsController))
);
router.put(
  '/lists/:id/items/reorder',
  requireActiveSubscription,
  validateUuidParam('id'),
  validateRequest({ body: reorderItemsSchema }),
  asyncHandler(postsController.reorderItems.bind(postsController))
);
router.patch(
  '/lists/:id/items/:itemId',
  requireActiveSubscription,
  validateUuidParam('id'),
  validateUuidParam('itemId'),
  validateRequest({ body: updatePostItemSchema }),
  asyncHandler(postsController.updateItem.bind(postsController))
);
router.delete(
  '/lists/:id/items/:itemId',
  requireActiveSubscription,
  validateUuidParam('id'),
  validateUuidParam('itemId'),
  asyncHandler(postsController.deleteItem.bind(postsController))
);

// Biblioteca de Mídia Persistente (MySQL + Sharp)
router.get('/media', asyncHandler(postsController.listMedia.bind(postsController)));
router.post(
  '/media',
  requireActiveSubscription,
  validateRequest({ body: uploadPostMediaSchema }),
  asyncHandler(postsController.uploadMedia.bind(postsController))
);
router.get(
  '/media/:mediaId',
  validateUuidParam('mediaId'),
  asyncHandler(postsController.getMediaBinary.bind(postsController))
);
router.delete(
  '/media/:mediaId',
  requireActiveSubscription,
  validateUuidParam('mediaId'),
  asyncHandler(postsController.deleteMedia.bind(postsController))
);

// Inteligência Artificial (Auditoria + Copiloto Criador)
router.post(
  '/ai/analyze',
  requireActiveSubscription,
  aiRateLimiter,
  validateRequest({ body: analyzePostAiSchema }),
  asyncHandler(postsController.analyzeWithAi.bind(postsController))
);
router.post(
  '/ai/generate',
  requireActiveSubscription,
  aiRateLimiter,
  validateRequest({ body: generatePostAiSchema }),
  asyncHandler(postsController.generateWithAi.bind(postsController))
);

// Agenda, Telemetria & Logs
router.get('/upcoming', asyncHandler(postsController.listUpcoming.bind(postsController)));
router.get('/logs', asyncHandler(postsController.listLogs.bind(postsController)));
router.post(
  '/logs/:logId/retry',
  requireActiveSubscription,
  validateUuidParam('logId'),
  asyncHandler(postsController.retryLog.bind(postsController))
);
router.get('/analytics', asyncHandler(postsController.getAnalytics.bind(postsController)));

export default router;
