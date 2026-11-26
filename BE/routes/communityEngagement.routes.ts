import { Router } from 'express';
import { communityEngagementController } from '../controllers/communityEngagementController.js';
import {
  createPdfSourceBodyDto,
  engagementClearMemberParamDto,
  engagementGroupIdParamDto,
  engagementSourceIdParamDto,
  pdfCatalogItemsQueryDto,
  publishStudyBodyDto,
  resetAutoEventsBodyDto,
  sendPdfToGroupBodyDto,
  testPdfSearchBodyDto,
  updatePdfSourceBodyDto,
} from '../dto/communityEngagement.dto.js';
import { emptyQueryDto } from '../dto/common.dto.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

const router = Router();
router.use(requireAuth);

// Estudos & Debates
router.get(
  '/studies/:groupId',
  validateRequest({ params: engagementGroupIdParamDto, query: emptyQueryDto }),
  asyncHandler(communityEngagementController.listGroupStudies.bind(communityEngagementController))
);
router.post(
  '/studies/:groupId/publish',
  validateRequest({ params: engagementGroupIdParamDto, body: publishStudyBodyDto }),
  asyncHandler(communityEngagementController.publishGroupStudy.bind(communityEngagementController))
);
router.post(
  '/studies/:groupId/conclude',
  validateRequest({ params: engagementGroupIdParamDto }),
  asyncHandler(communityEngagementController.concludeGroupStudy.bind(communityEngagementController))
);

// Cadência & Eventos Automáticos
router.get(
  '/auto-events/:groupId',
  validateRequest({ params: engagementGroupIdParamDto, query: emptyQueryDto }),
  asyncHandler(communityEngagementController.getAutoEventsState.bind(communityEngagementController))
);
router.post(
  '/auto-events/:groupId/reset-counters',
  validateRequest({ params: engagementGroupIdParamDto, body: resetAutoEventsBodyDto }),
  asyncHandler(communityEngagementController.resetAutoEventsState.bind(communityEngagementController))
);
router.post(
  '/emoji-gold/:groupId/trigger',
  validateRequest({ params: engagementGroupIdParamDto }),
  asyncHandler(communityEngagementController.triggerEmojiGoldNow.bind(communityEngagementController))
);

// Acervo de Links Pré-Gravados de PDF
router.get(
  '/pdf-sources',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(communityEngagementController.listPdfSources.bind(communityEngagementController))
);
router.post(
  '/pdf-sources',
  validateRequest({ body: createPdfSourceBodyDto }),
  asyncHandler(communityEngagementController.createPdfSource.bind(communityEngagementController))
);
router.patch(
  '/pdf-sources/:id',
  validateRequest({ params: engagementSourceIdParamDto, body: updatePdfSourceBodyDto }),
  asyncHandler(communityEngagementController.updatePdfSource.bind(communityEngagementController))
);
router.delete(
  '/pdf-sources/:id',
  validateRequest({ params: engagementSourceIdParamDto }),
  asyncHandler(communityEngagementController.deletePdfSource.bind(communityEngagementController))
);
router.post(
  '/pdf-sources/:id/reindex',
  validateRequest({ params: engagementSourceIdParamDto }),
  asyncHandler(communityEngagementController.reindexPdfSource.bind(communityEngagementController))
);
router.post(
  '/pdf-sources/:id/continue',
  validateRequest({ params: engagementSourceIdParamDto }),
  asyncHandler(communityEngagementController.continuePdfSourceIndexing.bind(communityEngagementController))
);
router.get(
  '/pdf-sources/:id/items',
  validateRequest({ params: engagementSourceIdParamDto, query: pdfCatalogItemsQueryDto }),
  asyncHandler(communityEngagementController.listPdfSourceItems.bind(communityEngagementController))
);
router.post(
  '/pdf-sources/send-to-group',
  validateRequest({ body: sendPdfToGroupBodyDto }),
  asyncHandler(communityEngagementController.sendPdfToGroup.bind(communityEngagementController))
);
router.post(
  '/pdf-sources/test-search',
  validateRequest({ body: testPdfSearchBodyDto }),
  asyncHandler(communityEngagementController.testPdfSearch.bind(communityEngagementController))
);

// Guardião de Tópico & Incidentes
router.get(
  '/topic-redirects/:groupId',
  validateRequest({ params: engagementGroupIdParamDto, query: emptyQueryDto }),
  asyncHandler(communityEngagementController.listTopicRedirectIncidents.bind(communityEngagementController))
);
router.delete(
  '/topic-redirects/:groupId/:memberJid',
  validateRequest({ params: engagementClearMemberParamDto }),
  asyncHandler(communityEngagementController.clearMemberTopicIncidents.bind(communityEngagementController))
);

export default router;
