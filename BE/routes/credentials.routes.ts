import { Router } from 'express';
import { credentialsController } from '../controllers/credentialsController.js';
import {
  emptyQueryDto,
  updateCredentialBodyDto,
  upsertCredentialBodySchema,
  uuidIdParamDto,
} from '../dto/index.js';
import { requireActiveSubscription, requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';
import { blockImpersonationForSecrets, validateUuidParam } from '../middlewares/security.middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(credentialsController.list.bind(credentialsController))
);
router.post(
  '/',
  blockImpersonationForSecrets,
  requireActiveSubscription,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ body: upsertCredentialBodySchema }),
  asyncHandler(credentialsController.upsert.bind(credentialsController))
);
router.patch(
  '/:id',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireActiveSubscription,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ params: uuidIdParamDto, body: updateCredentialBodyDto }),
  asyncHandler(credentialsController.update.bind(credentialsController))
);
router.delete(
  '/:id',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ params: uuidIdParamDto }),
  asyncHandler(credentialsController.remove.bind(credentialsController))
);

export default router;
