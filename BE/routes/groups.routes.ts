import { Router } from 'express';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler } from '../middlewares/http.middleware.js';
import { aiRateLimiter } from '../middlewares/security.middleware.js';
import { groupsController } from '../controllers/groupsController.js';

const router = Router();
router.use(requireAuth);

router.get('/communities', asyncHandler(groupsController.listCommunities.bind(groupsController)));
router.post('/sync-all', requireActiveSubscription, asyncHandler(groupsController.syncAll.bind(groupsController)));
router.post('/bulk-revoke-links', requireActiveSubscription, asyncHandler(groupsController.bulkRevokeLinks.bind(groupsController)));
router.post('/communities/copy-config', requireActiveSubscription, asyncHandler(groupsController.copyCommunityConfig.bind(groupsController)));
router.post('/communities/:id/bulk-config', requireActiveSubscription, asyncHandler(groupsController.bulkConfigCommunity.bind(groupsController)));
router.post('/communities', requireActiveSubscription, asyncHandler(groupsController.createCommunity.bind(groupsController)));
router.patch('/communities/:id', requireActiveSubscription, asyncHandler(groupsController.updateCommunity.bind(groupsController)));
router.delete('/communities/:id', requireActiveSubscription, asyncHandler(groupsController.deleteCommunity.bind(groupsController)));

router.patch('/global-settings', requireActiveSubscription, asyncHandler(groupsController.updateGlobalSettings.bind(groupsController)));
router.get('/upcoming-events', asyncHandler(groupsController.getUpcomingEvents.bind(groupsController)));
router.post('/copy-config', requireActiveSubscription, asyncHandler(groupsController.copyGroupConfig.bind(groupsController)));

router.get('/', asyncHandler(groupsController.listGroups.bind(groupsController)));
router.patch('/:id', requireActiveSubscription, asyncHandler(groupsController.updateGroup.bind(groupsController)));
router.post('/:id/setting', requireActiveSubscription, asyncHandler(groupsController.updateGroupSetting.bind(groupsController)));
router.post('/:id/standardize-rules', requireActiveSubscription, aiRateLimiter, asyncHandler(groupsController.standardizeRules.bind(groupsController)));
router.get('/:id/join-requests', asyncHandler(groupsController.listJoinRequests.bind(groupsController)));
router.post('/:id/join-requests/action', requireActiveSubscription, asyncHandler(groupsController.decideJoinRequests.bind(groupsController)));
router.get('/:id/recent-messages', asyncHandler(groupsController.listRecentMessages.bind(groupsController)));
router.post('/:id/send-history', requireActiveSubscription, asyncHandler(groupsController.sendHistory.bind(groupsController)));
router.post('/:id/send-message', requireActiveSubscription, asyncHandler(groupsController.sendGroupMessage.bind(groupsController)));
router.post('/:id/profile-picture', requireActiveSubscription, asyncHandler(groupsController.updateGroupProfilePicture.bind(groupsController)));

router.get('/scheduled-messages', asyncHandler(groupsController.listScheduledMessages.bind(groupsController)));
router.post('/scheduled-messages', requireActiveSubscription, asyncHandler(groupsController.createScheduledMessage.bind(groupsController)));
router.patch('/scheduled-messages/:schedId', requireActiveSubscription, asyncHandler(groupsController.toggleScheduledMessage.bind(groupsController)));
router.delete('/scheduled-messages/:schedId', requireActiveSubscription, asyncHandler(groupsController.deleteScheduledMessage.bind(groupsController)));

router.get('/:id/strikes', asyncHandler(groupsController.listGroupStrikes.bind(groupsController)));
router.post('/:id/strikes/:memberId/reset', requireActiveSubscription, asyncHandler(groupsController.resetMemberStrike.bind(groupsController)));
router.get('/:id/engagement', asyncHandler(groupsController.getGroupEngagement.bind(groupsController)));
router.get('/:id/members/export.csv', asyncHandler(groupsController.exportMembersCsv.bind(groupsController)));

export default router;
