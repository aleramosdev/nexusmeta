import { Router } from 'express';
import { authController } from '../controllers/authController.js';
import {
  addTeamMemberBodyDto,
  changePasswordBodyDto,
  emptyBodyDto,
  emptyQueryDto,
  forgotPasswordBodyDto,
  idParamDto,
  loginBodyDto,
  logoutBodyDto,
  oauthCallbackQueryDto,
  oauthProviderParamDto,
  oauthStartQueryDto,
  refreshBodyDto,
  registerDisabledBodyDto,
  resetPasswordBodyDto,
  toggleTwoFactorBodyDto,
  updateWorkspaceSettingsBodyDto,
  verify2FABodyDto,
} from '../dto/index.js';
import { requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';
import {
  loginRateLimiter,
  oauthRateLimiter,
  passwordResetRateLimiter,
  twoFactorRateLimiter,
} from '../middlewares/security.middleware.js';

const router = Router();

router.post(
  '/register',
  validateRequest({ body: registerDisabledBodyDto }),
  asyncHandler(authController.registerDisabled.bind(authController))
);
router.post(
  '/login',
  loginRateLimiter,
  validateRequest({ body: loginBodyDto }),
  asyncHandler(authController.login.bind(authController))
);
router.post(
  '/login/verify-2fa',
  twoFactorRateLimiter,
  validateRequest({ body: verify2FABodyDto }),
  asyncHandler(authController.verify2FA.bind(authController))
);
router.post(
  '/refresh',
  oauthRateLimiter,
  validateRequest({ body: refreshBodyDto }),
  asyncHandler(authController.refresh.bind(authController))
);
router.post(
  '/logout',
  requireAuth,
  validateRequest({ body: logoutBodyDto }),
  asyncHandler(authController.logout.bind(authController))
);
router.post(
  '/logout-all',
  requireAuth,
  validateRequest({ body: emptyBodyDto }),
  asyncHandler(authController.logoutAll.bind(authController))
);

router.get(
  '/sessions',
  requireAuth,
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(authController.listSessions.bind(authController))
);
router.delete(
  '/sessions/:id',
  requireAuth,
  validateRequest({ params: idParamDto }),
  asyncHandler(authController.revokeSession.bind(authController))
);

router.get(
  '/me',
  requireAuth,
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(authController.me.bind(authController))
);
router.get(
  '/team',
  requireAuth,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(authController.listTeam.bind(authController))
);
router.post(
  '/team',
  requireAuth,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ body: addTeamMemberBodyDto }),
  asyncHandler(authController.addTeamMember.bind(authController))
);
router.delete(
  '/team/:id',
  requireAuth,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ params: idParamDto }),
  asyncHandler(authController.deleteTeamMember.bind(authController))
);

router.post(
  '/change-password',
  requireAuth,
  validateRequest({ body: changePasswordBodyDto }),
  asyncHandler(authController.changePassword.bind(authController))
);
router.post(
  '/forgot-password',
  passwordResetRateLimiter,
  validateRequest({ body: forgotPasswordBodyDto }),
  asyncHandler(authController.forgotPassword.bind(authController))
);
router.post(
  '/reset-password',
  passwordResetRateLimiter,
  validateRequest({ body: resetPasswordBodyDto }),
  asyncHandler(authController.resetPassword.bind(authController))
);

router.get(
  '/security-settings',
  requireAuth,
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(authController.getSecuritySettings.bind(authController))
);
router.post(
  '/2fa/setup-totp',
  requireAuth,
  validateRequest({ body: emptyBodyDto }),
  asyncHandler(authController.setupTotp.bind(authController))
);
router.post(
  '/2fa/send-email-code',
  requireAuth,
  twoFactorRateLimiter,
  validateRequest({ body: emptyBodyDto }),
  asyncHandler(authController.sendEmail2FACode.bind(authController))
);
router.post(
  '/2fa/toggle',
  requireAuth,
  validateRequest({ body: toggleTwoFactorBodyDto }),
  asyncHandler(authController.toggleTwoFactor.bind(authController))
);
router.put(
  '/workspace-settings',
  requireAuth,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  validateRequest({ body: updateWorkspaceSettingsBodyDto }),
  asyncHandler(authController.updateWorkspaceSettings.bind(authController))
);

router.get(
  '/oauth/providers',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(authController.listOAuthProviders.bind(authController))
);
router.get(
  '/oauth/linked',
  requireAuth,
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(authController.listLinkedOAuthAccounts.bind(authController))
);
router.delete(
  '/oauth/:provider',
  requireAuth,
  validateRequest({ params: oauthProviderParamDto }),
  asyncHandler(authController.unlinkOAuthAccount.bind(authController))
);
router.get(
  '/oauth/:provider/start',
  oauthRateLimiter,
  validateRequest({ params: oauthProviderParamDto, query: oauthStartQueryDto }),
  asyncHandler(authController.startOAuth.bind(authController))
);
router.get(
  '/oauth/:provider/link',
  requireAuth,
  oauthRateLimiter,
  validateRequest({ params: oauthProviderParamDto, query: oauthStartQueryDto }),
  asyncHandler(authController.startOAuth.bind(authController))
);
router.get(
  '/oauth/:provider/callback',
  oauthRateLimiter,
  validateRequest({ params: oauthProviderParamDto, query: oauthCallbackQueryDto }),
  asyncHandler(authController.oauthCallback.bind(authController))
);

export default router;
