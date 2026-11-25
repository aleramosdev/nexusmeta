import { Router } from 'express';
import { miniAppController } from '../controllers/miniAppController.js';
import {
  miniAppAdminActionBodyDto,
  miniAppIssueForGroupBodyDto,
  miniAppMemberActionBodyDto,
  miniAppSessionQueryDto,
} from '../dto/miniApp.dto.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

export const publicMiniAppRouter = Router();
publicMiniAppRouter.get(
  '/',
  asyncHandler(miniAppController.renderMiniAppMissingTokenPage.bind(miniAppController))
);
publicMiniAppRouter.get(
  '/:token',
  asyncHandler(miniAppController.renderMiniAppPage.bind(miniAppController))
);

const apiRouter = Router();
apiRouter.post(
  '/issue-for-group',
  requireAuth,
  validateRequest({ body: miniAppIssueForGroupBodyDto }),
  asyncHandler(miniAppController.issueForGroup.bind(miniAppController))
);
apiRouter.get(
  '/session',
  validateRequest({ query: miniAppSessionQueryDto }),
  asyncHandler(miniAppController.getSession.bind(miniAppController))
);
apiRouter.post(
  '/admin-action',
  validateRequest({ body: miniAppAdminActionBodyDto }),
  asyncHandler(miniAppController.executeAdminAction.bind(miniAppController))
);
apiRouter.post(
  '/member-action',
  validateRequest({ body: miniAppMemberActionBodyDto }),
  asyncHandler(miniAppController.executeMemberAction.bind(miniAppController))
);

export default apiRouter;
