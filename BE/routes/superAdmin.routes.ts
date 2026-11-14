import { Router } from 'express';
import { createTenantBodySchema, grantDaysBodySchema, superAdminController } from '../controllers/superAdminController.js';
import { requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';
import { validateUuidParam } from '../middlewares/security.middleware.js';

const router = Router();
router.use(requireAuth, requireRole('SUPER_ADMIN'));

router.get('/overview', asyncHandler(superAdminController.getOverview.bind(superAdminController)));
router.get('/tenants', asyncHandler(superAdminController.listTenants.bind(superAdminController)));
router.post(
  '/tenants',
  validateRequest({ body: createTenantBodySchema }),
  asyncHandler(superAdminController.createTenant.bind(superAdminController))
);
router.patch('/tenants/:id', validateUuidParam('id'), asyncHandler(superAdminController.updateTenant.bind(superAdminController)));
router.post(
  '/tenants/:id/grant-days',
  validateUuidParam('id'),
  validateRequest({ body: grantDaysBodySchema }),
  asyncHandler(superAdminController.grantDays.bind(superAdminController))
);
router.patch('/users/:id', validateUuidParam('id'), asyncHandler(superAdminController.updateUser.bind(superAdminController)));
router.delete('/tenants/:id', validateUuidParam('id'), asyncHandler(superAdminController.deleteTenant.bind(superAdminController)));

router.get('/plans', asyncHandler(superAdminController.listPlans.bind(superAdminController)));
router.post('/plans', asyncHandler(superAdminController.createPlan.bind(superAdminController)));
router.delete('/plans/:id', asyncHandler(superAdminController.deletePlan.bind(superAdminController)));
router.patch('/plans/:id', asyncHandler(superAdminController.updatePlan.bind(superAdminController)));
router.get('/payments', asyncHandler(superAdminController.listPayments.bind(superAdminController)));

export default router;
