import { Router } from 'express';
import { authController } from './auth.controller.js';
import { requireAuth } from '../../middlewares/auth.js';
import { loginLimiter, otpLimiter } from '../../middlewares/rateLimiter.js';

const router = Router();

router.post('/login', loginLimiter, (req, res) => authController.login(req, res));
router.post('/verify-2fa', otpLimiter, (req, res) => authController.verify2FA(req, res));
router.post('/resend-2fa', otpLimiter, (req, res) => authController.resend2FA(req, res));
router.get('/2fa-notifications/:tempToken', (req, res) => authController.get2FANotifications(req, res));
router.post('/change-password', requireAuth, (req, res) => authController.changePassword(req, res));
router.post('/logout', requireAuth, (req, res) => authController.logout(req, res));
router.get('/me', requireAuth, (req, res) => authController.me(req, res));
router.post('/forgot-password', otpLimiter, (req, res) => authController.forgotPassword(req, res));
router.post('/reset-password', otpLimiter, (req, res) => authController.resetPassword(req, res));

export default router;
