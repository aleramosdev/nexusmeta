import { Router } from 'express';
import { groupsController } from '../controllers/groupsController.js';
import {
  bulkConfigCommunityBodyDto,
  bulkRevokeLinksBodyDto,
  copyCommunityConfigBodyDto,
  copyGroupConfigBodyDto,
  createCommunityBodyDto,
  createGroupPresetBodyDto,
  createScheduledMessageBodyDto,
  emergencyKillSwitchBodyDto,
  emptyBodyDto,
  emptyQueryDto,
  generateGroupDescriptionBodyDto,
  generateGroupImageBodyDto,
  groupBotToggleBodyDto,
  groupBulkActionBodyDto,
  groupClassificationBodyDto,
  groupCopyPreviewBodyDto,
  groupEngagementQueryDto,
  groupInboxMsgIdParamDto,
  groupInboxQueryDto,
  groupInboxReadBodyDto,
  groupInboxReplyBodyDto,
  groupRentalRenewBodyDto,
  groupStrikeMemberParamsDto,
  idParamDto,
  joinRequestsActionBodyDto,
  listReportsQueryDto,
  profilePictureBodyDto,
  recentMessagesQueryDto,
  resolveReportBodyDto,
  schedIdParamDto,
  sendGroupMessageBodyDto,
  sendHistoryBodyDto,
  standardizeRulesBodyDto,
  toggleScheduledMessageBodyDto,
  updateCommunityBodyDto,
  updateGlobalSettingsBodyDto,
  updateGroupBodyDto,
  updateGroupSettingBodyDto,
  welcomeCardPreviewBodyDto,
} from '../dto/index.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { asyncHandler, validateRequest } from '../middlewares/http.middleware.js';
import { supportIdempotency } from '../middlewares/idempotency.middleware.js';
import { aiRateLimiter } from '../middlewares/security.middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/communities',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(groupsController.listCommunities.bind(groupsController))
);
router.post(
  '/sync-all',
  requireActiveSubscription,
  validateRequest({ body: emptyBodyDto }),
  asyncHandler(groupsController.syncAll.bind(groupsController))
);
router.post(
  '/bulk-revoke-links',
  requireActiveSubscription,
  validateRequest({ body: bulkRevokeLinksBodyDto }),
  asyncHandler(groupsController.bulkRevokeLinks.bind(groupsController))
);
router.post(
  '/communities/copy-config',
  requireActiveSubscription,
  validateRequest({ body: copyCommunityConfigBodyDto }),
  asyncHandler(groupsController.copyCommunityConfig.bind(groupsController))
);
router.post(
  '/communities/:id/bulk-config',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: bulkConfigCommunityBodyDto }),
  asyncHandler(groupsController.bulkConfigCommunity.bind(groupsController))
);
router.post(
  '/communities',
  requireActiveSubscription,
  validateRequest({ body: createCommunityBodyDto }),
  asyncHandler(groupsController.createCommunity.bind(groupsController))
);
router.patch(
  '/communities/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: updateCommunityBodyDto }),
  asyncHandler(groupsController.updateCommunity.bind(groupsController))
);
router.delete(
  '/communities/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto }),
  asyncHandler(groupsController.deleteCommunity.bind(groupsController))
);

router.patch(
  '/global-settings',
  requireActiveSubscription,
  validateRequest({ body: updateGlobalSettingsBodyDto }),
  asyncHandler(groupsController.updateGlobalSettings.bind(groupsController))
);
router.get(
  '/upcoming-events',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(groupsController.getUpcomingEvents.bind(groupsController))
);
router.get(
  '/inbox',
  validateRequest({ query: groupInboxQueryDto }),
  asyncHandler(groupsController.listInboxMessages.bind(groupsController))
);
router.post(
  '/inbox/read',
  requireActiveSubscription,
  validateRequest({ body: groupInboxReadBodyDto }),
  asyncHandler(groupsController.markInboxMessagesRead.bind(groupsController))
);
router.post(
  '/inbox/:msgId/reply',
  requireActiveSubscription,
  supportIdempotency({ required: false }),
  validateRequest({ params: groupInboxMsgIdParamDto, body: groupInboxReplyBodyDto }),
  asyncHandler(groupsController.replyInboxMessage.bind(groupsController))
);
router.post(
  '/copy-config/preview',
  requireActiveSubscription,
  validateRequest({ body: groupCopyPreviewBodyDto }),
  asyncHandler(groupsController.previewCopyGroupConfig.bind(groupsController))
);
router.post(
  '/copy-config',
  requireActiveSubscription,
  validateRequest({ body: copyGroupConfigBodyDto }),
  asyncHandler(groupsController.copyGroupConfig.bind(groupsController))
);
router.get(
  '/emergency-killswitch',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(groupsController.getEmergencyStatus.bind(groupsController))
);
router.post(
  '/emergency-killswitch',
  requireActiveSubscription,
  validateRequest({ body: emergencyKillSwitchBodyDto }),
  asyncHandler(groupsController.setEmergencyKillSwitch.bind(groupsController))
);
router.post(
  '/bulk-action',
  requireActiveSubscription,
  validateRequest({ body: groupBulkActionBodyDto }),
  asyncHandler(groupsController.executeBulkGroupAction.bind(groupsController))
);
router.get(
  '/presets',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(groupsController.listGroupPresets.bind(groupsController))
);
router.post(
  '/presets',
  requireActiveSubscription,
  validateRequest({ body: createGroupPresetBodyDto }),
  asyncHandler(groupsController.createGroupPreset.bind(groupsController))
);
router.delete(
  '/presets/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto }),
  asyncHandler(groupsController.deleteGroupPreset.bind(groupsController))
);
router.get(
  '/reports',
  validateRequest({ query: listReportsQueryDto }),
  asyncHandler(groupsController.listGroupReports.bind(groupsController))
);
router.patch(
  '/reports/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: resolveReportBodyDto }),
  asyncHandler(groupsController.resolveGroupReport.bind(groupsController))
);

router.get(
  '/',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(groupsController.listGroups.bind(groupsController))
);
router.patch(
  '/:id',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: updateGroupBodyDto }),
  asyncHandler(groupsController.updateGroup.bind(groupsController))
);
router.post(
  '/:id/bot-toggle',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: groupBotToggleBodyDto }),
  asyncHandler(groupsController.toggleGroupBot.bind(groupsController))
);
router.patch(
  '/:id/classification',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: groupClassificationBodyDto }),
  asyncHandler(groupsController.updateGroupClassification.bind(groupsController))
);
router.post(
  '/:id/welcome-card-preview',
  validateRequest({ params: idParamDto, body: welcomeCardPreviewBodyDto }),
  asyncHandler(groupsController.previewWelcomeCard.bind(groupsController))
);
router.post(
  '/:id/generate-image',
  requireActiveSubscription,
  aiRateLimiter,
  validateRequest({ params: idParamDto, body: generateGroupImageBodyDto }),
  asyncHandler(groupsController.generateGroupImage.bind(groupsController))
);
router.post(
  '/:id/generate-description',
  requireActiveSubscription,
  aiRateLimiter,
  validateRequest({ params: idParamDto, body: generateGroupDescriptionBodyDto }),
  asyncHandler(groupsController.generateGroupDescription.bind(groupsController))
);
router.post(
  '/:id/setting',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: updateGroupSettingBodyDto }),
  asyncHandler(groupsController.updateGroupSetting.bind(groupsController))
);
router.post(
  '/:id/standardize-rules',
  requireActiveSubscription,
  aiRateLimiter,
  validateRequest({ params: idParamDto, body: standardizeRulesBodyDto }),
  asyncHandler(groupsController.standardizeRules.bind(groupsController))
);
router.get(
  '/:id/join-requests',
  validateRequest({ params: idParamDto, query: emptyQueryDto }),
  asyncHandler(groupsController.listJoinRequests.bind(groupsController))
);
router.post(
  '/:id/join-requests/action',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: joinRequestsActionBodyDto }),
  asyncHandler(groupsController.decideJoinRequests.bind(groupsController))
);
router.get(
  '/:id/recent-messages',
  validateRequest({ params: idParamDto, query: recentMessagesQueryDto }),
  asyncHandler(groupsController.listRecentMessages.bind(groupsController))
);
router.post(
  '/:id/send-history',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: sendHistoryBodyDto }),
  asyncHandler(groupsController.sendHistory.bind(groupsController))
);
router.post(
  '/:id/send-message',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: sendGroupMessageBodyDto }),
  asyncHandler(groupsController.sendGroupMessage.bind(groupsController))
);
router.post(
  '/:id/profile-picture',
  requireActiveSubscription,
  validateRequest({ params: idParamDto, body: profilePictureBodyDto }),
  asyncHandler(groupsController.updateGroupProfilePicture.bind(groupsController))
);

router.get(
  '/scheduled-messages',
  validateRequest({ query: emptyQueryDto }),
  asyncHandler(groupsController.listScheduledMessages.bind(groupsController))
);
router.post(
  '/scheduled-messages',
  requireActiveSubscription,
  validateRequest({ body: createScheduledMessageBodyDto }),
  asyncHandler(groupsController.createScheduledMessage.bind(groupsController))
);
router.patch(
  '/scheduled-messages/:schedId',
  requireActiveSubscription,
  validateRequest({ params: schedIdParamDto, body: toggleScheduledMessageBodyDto }),
  asyncHandler(groupsController.toggleScheduledMessage.bind(groupsController))
);
router.delete(
  '/scheduled-messages/:schedId',
  requireActiveSubscription,
  validateRequest({ params: schedIdParamDto }),
  asyncHandler(groupsController.deleteScheduledMessage.bind(groupsController))
);

router.get(
  '/:id/strikes',
  validateRequest({ params: idParamDto, query: emptyQueryDto }),
  asyncHandler(groupsController.listGroupStrikes.bind(groupsController))
);
router.post(
  '/:id/strikes/:memberId/reset',
  requireActiveSubscription,
  validateRequest({ params: groupStrikeMemberParamsDto, body: emptyBodyDto }),
  asyncHandler(groupsController.resetMemberStrike.bind(groupsController))
);
router.get(
  '/:id/engagement',
  validateRequest({ params: idParamDto, query: groupEngagementQueryDto }),
  asyncHandler(groupsController.getGroupEngagement.bind(groupsController))
);
router.get(
  '/:id/members/export.csv',
  validateRequest({ params: idParamDto, query: emptyQueryDto }),
  asyncHandler(groupsController.exportMembersCsv.bind(groupsController))
);
router.get(
  '/:id/rental',
  validateRequest({ params: idParamDto, query: emptyQueryDto }),
  asyncHandler(groupsController.getGroupRental.bind(groupsController))
);
router.post(
  '/:id/rental/renew',
  requireActiveSubscription,
  supportIdempotency({ required: false }),
  validateRequest({ params: idParamDto, body: groupRentalRenewBodyDto }),
  asyncHandler(groupsController.renewGroupRental.bind(groupsController))
);

export default router;
