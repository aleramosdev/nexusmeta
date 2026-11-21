import { Router } from 'express';
import { miniAppController } from '../controllers/miniAppController.js';
import {
  miniAppAdminActionBodyDto,
  miniAppMemberActionBodyDto,
  miniAppSessionQueryDto,
  miniAppTokenParamDto,
} from '../dto/miniApp.dto.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

export const publicMiniAppRouter = Router();
publicMiniAppRouter.get(
  '/:token',
  validateRequest({ params: miniAppTokenParamDto }),
  asyncHandler(miniAppController.renderMiniAppPage.bind(miniAppController))
);

const apiRouter = Router();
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
