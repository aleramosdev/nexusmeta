import { Router } from 'express';
import { oauthController } from '../controllers/oauthController.js';
import {
  emptyQueryDto,
  oauthAuthorizeInputDto,
  oauthCreateClientBodyDto,
  oauthIntrospectBodyDto,
  oauthRevokeBodyDto,
  oauthTokenBodyDto,
  uuidIdParamDto,
} from '../dto/index.js';
import { requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';
import { blockImpersonationForSecrets, oauthRateLimiter, validateUuidParam } from '../middlewares/security.middleware.js';

const router = Router();

router.get(
  '/authorize',
  requireAuth,
  oauthRateLimiter,
  validateRequest({ query: oauthAuthorizeInputDto }),
  asyncHandler(oauthController.authorize.bind(oauthController))
);
router.post(
  '/authorize',
  requireAuth,
  oauthRateLimiter,
  validateRequest({ body: oauthAuthorizeInputDto }),
  asyncHandler(oauthController.authorize.bind(oauthController))
);
router.post(
  '/token',
  oauthRateLimiter,
  validateRequest({ body: oauthTokenBodyDto }),
  asyncHandler(oauthController.token.bind(oauthController))
);
router.post(
  '/revoke',
  oauthRateLimiter,
  validateRequest({ body: oauthRevokeBodyDto }),
  asyncHandler(oauthController.revoke.bind(oauthController))
);
router.post(
  '/introspect',
  oauthRateLimiter,
  validateRequest({ body: oauthIntrospectBodyDto }),
  asyncHandler(oauthController.introspect.bind(oauthController))
);
router.get(
  '/userinfo',
  requireAuth,
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(oauthController.userinfo.bind(oauthController))
);

router.get(
  '/clients',
  requireAuth,
  blockImpersonationForSecrets,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(oauthController.listClients.bind(oauthController))
);
router.post(
  '/clients',
  requireAuth,
  blockImpersonationForSecrets,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ body: oauthCreateClientBodyDto }),
  asyncHandler(oauthController.createClient.bind(oauthController))
);
router.delete(
  '/clients/:id',
  requireAuth,
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ params: uuidIdParamDto }),
  asyncHandler(oauthController.deleteClient.bind(oauthController))
);

export default router;
