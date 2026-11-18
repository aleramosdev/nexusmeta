import { Router } from 'express';
import { postsController } from '../controllers/postsController.js';
import {
  analyzePostAiSchema,
  bulkImportSchema,
  createPostListSchema,
  emptyBodyDto,
  emptyQueryDto,
  fetchCommunityLinksBodyDto,
  generateGroupPromosSchema,
  generatePostAiSchema,
  listItemParamsDto,
  logIdParamDto,
  mediaIdParamDto,
  postAnalyticsQueryDto,
  postLogsQueryDto,
  reorderItemsSchema,
  runListSchema,
  updatePostItemSchema,
  updatePostListSchema,
  uploadPostMediaSchema,
  upsertPostItemSchema,
  uuidIdParamDto,
} from '../dto/index.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';
import { supportIdempotency } from '../middlewares/idempotency.middleware.js';
import { aiRateLimiter, validateUuidParam } from '../middlewares/security.middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/templates',
  validateRequest({ query: emptyQueryDto }),
  postsController.listTemplates.bind(postsController)
);
router.get(
  '/promo-catalog',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(postsController.getPromoCatalog.bind(postsController))
);
router.post(
  '/community-links/fetch',
  validateRequest({ body: fetchCommunityLinksBodyDto }),
  asyncHandler(postsController.fetchCommunityLinks.bind(postsController))
);

router.get(
  '/lists',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(postsController.listLists.bind(postsController))
);
router.post(
  '/lists',
  requireActiveSubscription,
  validateRequest({ body: createPostListSchema }),
  supportIdempotency({ routeKey: 'POST:/api/posts/lists' }),
  asyncHandler(postsController.createList.bind(postsController))
);
router.get(
  '/lists/:id',
  validateUuidParam('id'),
  validateRequest({ params: uuidIdParamDto, query: emptyQueryDto }),
  asyncHandler(postsController.getList.bind(postsController))
);
router.patch(
  '/lists/:id',
  requireActiveSubscription,
  validateUuidParam('id'),
  validateRequest({ params: uuidIdParamDto, body: updatePostListSchema }),
  asyncHandler(postsController.updateList.bind(postsController))
);
router.delete(
  '/lists/:id',
  requireActiveSubscription,
  validateUuidParam('id'),
  validateRequest({ params: uuidIdParamDto }),
  asyncHandler(postsController.deleteList.bind(postsController))
);
router.post(
  '/lists/:id/clone',
  requireActiveSubscription,
  validateUuidParam('id'),
  validateRequest({ params: uuidIdParamDto, body: emptyBodyDto }),
  asyncHandler(postsController.cloneList.bind(postsController))
);
router.post(
  '/lists/:id/run-now',
  requireActiveSubscription,
  validateUuidParam('id'),
  validateRequest({ params: uuidIdParamDto, body: runListSchema }),
  supportIdempotency({ routeKey: 'POST:/api/posts/lists/run-now' }),
  asyncHandler(postsController.runListNow.bind(postsController))
);

router.post(
  '/lists/:id/items',
  requireActiveSubscription,
  validateUuidParam('id'),
  validateRequest({ params: uuidIdParamDto, body: upsertPostItemSchema }),
  asyncHandler(postsController.createItem.bind(postsController))
);
router.post(
  '/lists/:id/bulk-import',
  requireActiveSubscription,
  validateUuidParam('id'),
  validateRequest({ params: uuidIdParamDto, body: bulkImportSchema }),
  asyncHandler(postsController.bulkImportItems.bind(postsController))
);
router.post(
  '/lists/:id/generate-group-promos',
  requireActiveSubscription,
  validateUuidParam('id'),
  validateRequest({ params: uuidIdParamDto, body: generateGroupPromosSchema }),
  asyncHandler(postsController.generateGroupPromos.bind(postsController))
);
router.put(
  '/lists/:id/items/reorder',
  requireActiveSubscription,
  validateUuidParam('id'),
  validateRequest({ params: uuidIdParamDto, body: reorderItemsSchema }),
  asyncHandler(postsController.reorderItems.bind(postsController))
);
router.patch(
  '/lists/:id/items/:itemId',
  requireActiveSubscription,
  validateUuidParam('id'),
  validateUuidParam('itemId'),
  validateRequest({ params: listItemParamsDto, body: updatePostItemSchema }),
  asyncHandler(postsController.updateItem.bind(postsController))
);
router.delete(
  '/lists/:id/items/:itemId',
  requireActiveSubscription,
  validateUuidParam('id'),
  validateUuidParam('itemId'),
  validateRequest({ params: listItemParamsDto }),
  asyncHandler(postsController.deleteItem.bind(postsController))
);

router.get(
  '/media',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(postsController.listMedia.bind(postsController))
);
router.post(
  '/media',
  requireActiveSubscription,
  validateRequest({ body: uploadPostMediaSchema }),
  asyncHandler(postsController.uploadMedia.bind(postsController))
);
router.get(
  '/media/:mediaId',
  validateUuidParam('mediaId'),
  validateRequest({ params: mediaIdParamDto, query: emptyQueryDto }),
  asyncHandler(postsController.getMediaBinary.bind(postsController))
);
router.delete(
  '/media/:mediaId',
  requireActiveSubscription,
  validateUuidParam('mediaId'),
  validateRequest({ params: mediaIdParamDto }),
  asyncHandler(postsController.deleteMedia.bind(postsController))
);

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

router.get(
  '/upcoming',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(postsController.listUpcoming.bind(postsController))
);
router.get(
  '/logs',
  validateRequest({ query: postLogsQueryDto }),
  asyncHandler(postsController.listLogs.bind(postsController))
);
router.post(
  '/logs/:logId/retry',
  requireActiveSubscription,
  validateUuidParam('logId'),
  validateRequest({ params: logIdParamDto, body: emptyBodyDto }),
  asyncHandler(postsController.retryLog.bind(postsController))
);
router.get(
  '/analytics',
  validateRequest({ query: postAnalyticsQueryDto }),
  asyncHandler(postsController.getAnalytics.bind(postsController))
);

export default router;
