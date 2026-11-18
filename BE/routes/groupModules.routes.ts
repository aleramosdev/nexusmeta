import { Router } from 'express';
import { groupModulesController } from '../controllers/groupModulesController.js';
import {
  createAutoResponseSchema,
  createMuteSchema,
  createNoteSchema,
  emptyQueryDto,
  groupAutoRespParamsDto,
  groupJidParamDto,
  groupMuteParamsDto,
  groupNoteParamsDto,
  publicGameSlugParamDto,
  updateAutoResponseSchema,
  updateMuteSchema,
  updateNoteSchema,
  updateStickerCmdSchema,
} from '../dto/index.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';

export const publicGamesRouter = Router();

publicGamesRouter.get(
  '/',
  validateRequest({ query: emptyQueryDto }),
  groupModulesController.listPublicGames.bind(groupModulesController)
);
publicGamesRouter.get(
  '/:slug',
  validateRequest({ params: publicGameSlugParamDto }),
  groupModulesController.getPublicGame.bind(groupModulesController)
);

const router = Router();
router.use(requireAuth);

router.get(
  '/groups/:groupJid/auto-responses',
  validateRequest({ params: groupJidParamDto, query: emptyQueryDto }),
  asyncHandler(groupModulesController.listAutoResponses.bind(groupModulesController))
);
router.post(
  '/groups/:groupJid/auto-responses',
  validateRequest({ params: groupJidParamDto, body: createAutoResponseSchema }),
  asyncHandler(groupModulesController.createAutoResponse.bind(groupModulesController))
);
router.patch(
  '/groups/:groupJid/auto-responses/:id',
  validateRequest({ params: groupAutoRespParamsDto, body: updateAutoResponseSchema }),
  asyncHandler(groupModulesController.updateAutoResponse.bind(groupModulesController))
);
router.delete(
  '/groups/:groupJid/auto-responses/:id',
  validateRequest({ params: groupAutoRespParamsDto }),
  asyncHandler(groupModulesController.deleteAutoResponse.bind(groupModulesController))
);

router.get(
  '/groups/:groupJid/mutes',
  validateRequest({ params: groupJidParamDto, query: emptyQueryDto }),
  asyncHandler(groupModulesController.listMutes.bind(groupModulesController))
);
router.post(
  '/groups/:groupJid/mutes',
  validateRequest({ params: groupJidParamDto, body: createMuteSchema }),
  asyncHandler(groupModulesController.muteMember.bind(groupModulesController))
);
router.patch(
  '/groups/:groupJid/mutes/:memberJid',
  validateRequest({ params: groupMuteParamsDto, body: updateMuteSchema }),
  asyncHandler(groupModulesController.updateMute.bind(groupModulesController))
);
router.delete(
  '/groups/:groupJid/mutes/:memberJid',
  validateRequest({ params: groupMuteParamsDto }),
  asyncHandler(groupModulesController.unmuteMember.bind(groupModulesController))
);

router.get(
  '/groups/:groupJid/notes',
  validateRequest({ params: groupJidParamDto, query: emptyQueryDto }),
  asyncHandler(groupModulesController.listNotes.bind(groupModulesController))
);
router.post(
  '/groups/:groupJid/notes',
  validateRequest({ params: groupJidParamDto, body: createNoteSchema }),
  asyncHandler(groupModulesController.saveNote.bind(groupModulesController))
);
router.patch(
  '/groups/:groupJid/notes/:title',
  validateRequest({ params: groupNoteParamsDto, body: updateNoteSchema }),
  asyncHandler(groupModulesController.updateNote.bind(groupModulesController))
);
router.delete(
  '/groups/:groupJid/notes/:title',
  validateRequest({ params: groupNoteParamsDto }),
  asyncHandler(groupModulesController.deleteNote.bind(groupModulesController))
);

router.get(
  '/groups/:groupJid/sticker-commands',
  validateRequest({ params: groupJidParamDto, query: emptyQueryDto }),
  asyncHandler(groupModulesController.listStickerCommands.bind(groupModulesController))
);
router.patch(
  '/groups/:groupJid/sticker-commands/:id',
  validateRequest({ params: groupAutoRespParamsDto, body: updateStickerCmdSchema }),
  asyncHandler(groupModulesController.updateStickerCommand.bind(groupModulesController))
);
router.delete(
  '/groups/:groupJid/sticker-commands/:id',
  validateRequest({ params: groupAutoRespParamsDto }),
  asyncHandler(groupModulesController.deleteStickerCommand.bind(groupModulesController))
);

router.get(
  '/groups/:groupJid/rankings',
  validateRequest({ params: groupJidParamDto, query: emptyQueryDto }),
  asyncHandler(groupModulesController.getRankings.bind(groupModulesController))
);

export default router;
