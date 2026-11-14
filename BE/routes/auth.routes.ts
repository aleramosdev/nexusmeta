import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';
import {
  loginRateLimiter,
  oauthRateLimiter,
  passwordResetRateLimiter,
  twoFactorRateLimiter,
} from '../middlewares/security.middleware.js';
import { authController } from '../controllers/authController.js';

const router = Router();

const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(180).optional(),
  email: z.string().trim().min(1).max(180).optional(),
  username: z.string().trim().min(1).max(180).optional(),
  password: z.string().min(1).max(200),
});

router.post('/register', asyncHandler(authController.registerDisabled.bind(authController)));
router.post('/login', loginRateLimiter, validateRequest({ body: loginSchema }), asyncHandler(authController.login.bind(authController)));
router.post('/login/verify-2fa', twoFactorRateLimiter, asyncHandler(authController.verify2FA.bind(authController)));
router.post('/refresh', oauthRateLimiter, asyncHandler(authController.refresh.bind(authController)));
router.post('/logout', requireAuth, asyncHandler(authController.logout.bind(authController)));
router.post('/logout-all', requireAuth, asyncHandler(authController.logoutAll.bind(authController)));

router.get('/sessions', requireAuth, asyncHandler(authController.listSessions.bind(authController)));
router.delete('/sessions/:id', requireAuth, asyncHandler(authController.revokeSession.bind(authController)));

router.get('/me', requireAuth, asyncHandler(authController.me.bind(authController)));
router.get('/team', requireAuth, requireRole('SUPER_ADMIN', 'TENANT_OWNER'), asyncHandler(authController.listTeam.bind(authController)));
router.post('/team', requireAuth, requireRole('SUPER_ADMIN', 'TENANT_OWNER'), asyncHandler(authController.addTeamMember.bind(authController)));
router.delete('/team/:id', requireAuth, requireRole('SUPER_ADMIN', 'TENANT_OWNER'), asyncHandler(authController.deleteTeamMember.bind(authController)));

router.post('/change-password', requireAuth, asyncHandler(authController.changePassword.bind(authController)));
router.post('/forgot-password', passwordResetRateLimiter, asyncHandler(authController.forgotPassword.bind(authController)));
router.post('/reset-password', passwordResetRateLimiter, asyncHandler(authController.resetPassword.bind(authController)));

router.get('/security-settings', requireAuth, asyncHandler(authController.getSecuritySettings.bind(authController)));
router.post('/2fa/setup-totp', requireAuth, asyncHandler(authController.setupTotp.bind(authController)));
router.post('/2fa/toggle', requireAuth, asyncHandler(authController.toggleTwoFactor.bind(authController)));
router.put('/workspace-settings', requireAuth, requireRole('SUPER_ADMIN', 'TENANT_OWNER'), asyncHandler(authController.updateWorkspaceSettings.bind(authController)));

// OAuth 2.0 / OIDC Login & Account Linking
router.get('/oauth/providers', asyncHandler(authController.listOAuthProviders.bind(authController)));
router.get('/oauth/linked', requireAuth, asyncHandler(authController.listLinkedOAuthAccounts.bind(authController)));
router.delete('/oauth/:provider', requireAuth, asyncHandler(authController.unlinkOAuthAccount.bind(authController)));
router.get('/oauth/:provider/start', oauthRateLimiter, asyncHandler(authController.startOAuth.bind(authController)));
router.get('/oauth/:provider/link', requireAuth, oauthRateLimiter, asyncHandler(authController.startOAuth.bind(authController)));
router.get('/oauth/:provider/callback', oauthRateLimiter, asyncHandler(authController.oauthCallback.bind(authController)));

export default router;
