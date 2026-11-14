import { Router } from 'express';
import { requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { asyncHandler } from '../middlewares/http.middleware.js';
import { blockImpersonationForSecrets, oauthRateLimiter, validateUuidParam } from '../middlewares/security.middleware.js';
import { oauthController } from '../controllers/oauthController.js';

const router = Router();

router.get('/authorize', requireAuth, oauthRateLimiter, asyncHandler(oauthController.authorize.bind(oauthController)));
router.post('/authorize', requireAuth, oauthRateLimiter, asyncHandler(oauthController.authorize.bind(oauthController)));
router.post('/token', oauthRateLimiter, asyncHandler(oauthController.token.bind(oauthController)));
router.post('/revoke', oauthRateLimiter, asyncHandler(oauthController.revoke.bind(oauthController)));
router.post('/introspect', oauthRateLimiter, asyncHandler(oauthController.introspect.bind(oauthController)));
router.get('/userinfo', requireAuth, asyncHandler(oauthController.userinfo.bind(oauthController)));

router.get(
  '/clients',
  requireAuth,
  blockImpersonationForSecrets,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  asyncHandler(oauthController.listClients.bind(oauthController))
);
router.post(
  '/clients',
  requireAuth,
  blockImpersonationForSecrets,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  asyncHandler(oauthController.createClient.bind(oauthController))
);
router.delete(
  '/clients/:id',
  requireAuth,
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  asyncHandler(oauthController.deleteClient.bind(oauthController))
);

export default router;
