import { Router } from 'express';
import { userController } from './user.controller.js';
import { requireAuth, requireSuperAdmin } from '../../middlewares/auth.js';

const router = Router();

// Gestão de usuários restrita exclusivamente ao Superhipermegaadmin
router.use(requireAuth);
router.use(requireSuperAdmin);

router.get('/', (req, res) => userController.list(req, res));
router.post('/', (req, res) => userController.create(req, res));
router.post('/check-billing', (req, res) => userController.checkBilling(req, res));
router.get('/:id', (req, res) => userController.getById(req, res));
router.put('/:id', (req, res) => userController.update(req, res));
router.post('/:id/promote-admin', (req, res) => userController.promoteToAdmin(req, res));
router.post('/:id/extend-trial', (req, res) => userController.extendTrial(req, res));
router.post('/:id/pause', (req, res) => userController.pause(req, res));
router.post('/:id/block', (req, res) => userController.block(req, res));
router.post('/:id/activate', (req, res) => userController.activate(req, res));
router.post('/:id/unlock', (req, res) => userController.unlock(req, res));
router.delete('/:id', (req, res) => userController.delete(req, res));

export default router;
