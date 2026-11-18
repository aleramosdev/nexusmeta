import { Router } from 'express';
import { superAdminController } from '../controllers/superAdminController.js';
import {
  createPlanBodyDto,
  createTenantBodySchema,
  emptyQueryDto,
  grantDaysBodySchema,
  idParamDto,
  updatePlanBodyDto,
  updateTenantBodyDto,
  updateUserBySuperAdminBodyDto,
  uuidIdParamDto,
} from '../dto/index.js';
import { requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';
import { supportIdempotency } from '../middlewares/idempotency.middleware.js';
import { validateUuidParam } from '../middlewares/security.middleware.js';

const router = Router();
router.use(requireAuth, requireRole('SUPER_ADMIN'));

router.get(
  '/overview',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(superAdminController.getOverview.bind(superAdminController))
);
router.get(
  '/tenants',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(superAdminController.listTenants.bind(superAdminController))
);
router.post(
  '/tenants',
  validateRequest({ body: createTenantBodySchema }),
  supportIdempotency({ routeKey: 'POST:/api/super-admin/tenants' }),
  asyncHandler(superAdminController.createTenant.bind(superAdminController))
);
router.patch(
  '/tenants/:id',
  validateUuidParam('id'),
  validateRequest({ params: uuidIdParamDto, body: updateTenantBodyDto }),
  asyncHandler(superAdminController.updateTenant.bind(superAdminController))
);
router.post(
  '/tenants/:id/grant-days',
  validateUuidParam('id'),
  validateRequest({ params: uuidIdParamDto, body: grantDaysBodySchema }),
  asyncHandler(superAdminController.grantDays.bind(superAdminController))
);
router.patch(
  '/users/:id',
  validateUuidParam('id'),
  validateRequest({ params: uuidIdParamDto, body: updateUserBySuperAdminBodyDto }),
  asyncHandler(superAdminController.updateUser.bind(superAdminController))
);
router.delete(
  '/tenants/:id',
  validateUuidParam('id'),
  validateRequest({ params: uuidIdParamDto }),
  asyncHandler(superAdminController.deleteTenant.bind(superAdminController))
);

router.get(
  '/plans',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(superAdminController.listPlans.bind(superAdminController))
);
router.post(
  '/plans',
  validateRequest({ body: createPlanBodyDto }),
  asyncHandler(superAdminController.createPlan.bind(superAdminController))
);
router.delete(
  '/plans/:id',
  validateRequest({ params: idParamDto }),
  asyncHandler(superAdminController.deletePlan.bind(superAdminController))
);
router.patch(
  '/plans/:id',
  validateRequest({ params: idParamDto, body: updatePlanBodyDto }),
  asyncHandler(superAdminController.updatePlan.bind(superAdminController))
);
router.get(
  '/payments',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(superAdminController.listPayments.bind(superAdminController))
);

export default router;
