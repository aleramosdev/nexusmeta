import { Router } from 'express';
import {
  createAutoResponseSchema,
  createMuteSchema,
  createNoteSchema,
  groupModulesController,
  updateAutoResponseSchema,
  updateMuteSchema,
  updateNoteSchema,
  updateStickerCmdSchema,
} from '../controllers/groupModulesController.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

export const publicGamesRouter = Router();

publicGamesRouter.get('/', groupModulesController.listPublicGames.bind(groupModulesController));
publicGamesRouter.get('/:slug', groupModulesController.getPublicGame.bind(groupModulesController));

const router = Router();
router.use(requireAuth);

router.get('/groups/:groupJid/auto-responses', asyncHandler(groupModulesController.listAutoResponses.bind(groupModulesController)));
router.post(
  '/groups/:groupJid/auto-responses',
  validateRequest({ body: createAutoResponseSchema }),
  asyncHandler(groupModulesController.createAutoResponse.bind(groupModulesController))
);
router.patch(
  '/groups/:groupJid/auto-responses/:id',
  validateRequest({ body: updateAutoResponseSchema }),
  asyncHandler(groupModulesController.updateAutoResponse.bind(groupModulesController))
);
router.delete(
  '/groups/:groupJid/auto-responses/:id',
  asyncHandler(groupModulesController.deleteAutoResponse.bind(groupModulesController))
);

router.get('/groups/:groupJid/mutes', asyncHandler(groupModulesController.listMutes.bind(groupModulesController)));
router.post(
  '/groups/:groupJid/mutes',
  validateRequest({ body: createMuteSchema }),
  asyncHandler(groupModulesController.muteMember.bind(groupModulesController))
);
router.patch(
  '/groups/:groupJid/mutes/:memberJid',
  validateRequest({ body: updateMuteSchema }),
  asyncHandler(groupModulesController.updateMute.bind(groupModulesController))
);
router.delete('/groups/:groupJid/mutes/:memberJid', asyncHandler(groupModulesController.unmuteMember.bind(groupModulesController)));

router.get('/groups/:groupJid/notes', asyncHandler(groupModulesController.listNotes.bind(groupModulesController)));
router.post(
  '/groups/:groupJid/notes',
  validateRequest({ body: createNoteSchema }),
  asyncHandler(groupModulesController.saveNote.bind(groupModulesController))
);
router.patch(
  '/groups/:groupJid/notes/:title',
  validateRequest({ body: updateNoteSchema }),
  asyncHandler(groupModulesController.updateNote.bind(groupModulesController))
);
router.delete('/groups/:groupJid/notes/:title', asyncHandler(groupModulesController.deleteNote.bind(groupModulesController)));

router.get('/groups/:groupJid/sticker-commands', asyncHandler(groupModulesController.listStickerCommands.bind(groupModulesController)));
router.patch(
  '/groups/:groupJid/sticker-commands/:id',
  validateRequest({ body: updateStickerCmdSchema }),
  asyncHandler(groupModulesController.updateStickerCommand.bind(groupModulesController))
);
router.delete(
  '/groups/:groupJid/sticker-commands/:id',
  asyncHandler(groupModulesController.deleteStickerCommand.bind(groupModulesController))
);

router.get('/groups/:groupJid/rankings', asyncHandler(groupModulesController.getRankings.bind(groupModulesController)));

export default router;
