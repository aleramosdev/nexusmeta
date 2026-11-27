import type { Request, Response } from 'express';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import { ForbiddenError, NotFoundError, ValidationError } from '../middlewares/http.middleware.js';
import { toGroupRentalHistoryDto, toPanelInboxMessageDto } from '../dto/index.js';
import { deepMergePlain, groupsRepository } from '../repositories/groupsRepository.js';
import { inboxRepository } from '../repositories/inboxRepository.js';
import { tenantRepository } from '../repositories/tenantRepository.js';
import {
  type AiImageEngine,
  type AiVisualStyle,
  generateGroupCoverImage,
} from '../services/ai/aiAvatarService.js';
import { fridayEngine } from '../services/ai/fridayEngine.js';
import { buildCsvDocument } from '../services/audit/csvHelper.js';
import { logService } from '../services/audit/logService.js';
import { paymentService } from '../services/billing/paymentService.js';
import { tenantService } from '../services/tenantService.js';
import { botSafetyGuardService } from '../services/whatsapp/botSafetyGuardService.js';
import {
  adaptDescriptionForTargetGroup,
  applyGroupConfigPatch,
  computeGroupCopyDiffPreview,
  normalizeCopySections,
  pickGroupConfigSections,
} from '../services/whatsapp/configCopyHelper.js';
import { detectGroupCategory, isValidGroupCategory } from '../services/whatsapp/groupClassificationService.js';
import { type BulkRevokeTarget, mergeGroupConfig, revokeInviteLinksBatch } from '../services/whatsapp/groupHelper.js';
import { groupScheduler } from '../services/whatsapp/groupScheduler.js';
import { mediaStickerToolsService } from '../services/whatsapp/mediaStickerToolsService.js';
import { reportsService } from '../services/whatsapp/reportsService.js';
import { sendQueue } from '../services/whatsapp/sendQueue.js';
import { sessionManager } from '../services/whatsapp/sessionManager.js';
import type { GroupCategory, SavedGroupPreset } from '../types/index.js';

class GroupsController {
  public async listCommunities(req: Request, res: Response): Promise<void> {
    const rows = await groupsRepository.listCommunities(req.effectiveTenantId!);
    res.json({
      success: true,
      communities: rows.map((r) => {
        const groupsCount = Number(r.groups_count || 0);
        const adminGroupsCount = Number(r.admin_groups_count || 0);
        return {
          id: r.id,
          tenantId: r.tenant_id,
          waParentJid: r.wa_parent_jid || null,
          name: r.name,
          description: r.description || '',
          adminGroupJid: r.admin_group_jid || null,
          adminGroupName: r.admin_group_name || null,
          welcomeVeteranTemplate: r.welcome_veteran_template || null,
          groupsCount,
          adminGroupsCount,
          memberGroupsCount: Math.max(0, groupsCount - adminGroupsCount),
          totalParticipants: Number(r.total_participants || 0),
          createdAt: r.created_at,
        };
      }),
    });
  }

  public async syncAll(req: Request, res: Response): Promise<void> {
    try {
      const summary = await sessionManager.syncTenantConnectedInstances(req.effectiveTenantId!);
      res.json({ success: true, ...summary });
    } catch (err: any) {
      const msg = String(err?.message || 'Erro ao sincronizar grupos do WhatsApp.');
      const isRate = msg.toLowerCase().includes('rate-overlimit') || Number(err?.output?.statusCode || err?.statusCode) === 429;
      res.status(isRate ? 429 : 400).json({
        success: false,
        rateLimited: isRate,
        error: isRate
          ? 'WhatsApp aplicou limite temporário (rate-overlimit). Aguarde cerca de 60 segundos e clique em Sincronizar novamente.'
          : msg,
      });
    }
  }

  public async bulkRevokeLinks(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const allAdminGroups = Boolean(req.body?.allAdminGroups);
    const groupIds: string[] = Array.isArray(req.body?.groupIds)
      ? Array.from(new Set(req.body.groupIds.map((x: any) => String(x || '').trim()).filter(Boolean)))
      : [];
    const communityIds: string[] = Array.isArray(req.body?.communityIds)
      ? Array.from(new Set(req.body.communityIds.map((x: any) => String(x || '').trim()).filter(Boolean)))
      : [];

    if (!allAdminGroups && groupIds.length === 0 && communityIds.length === 0) {
      throw new ValidationError('Selecione ao menos uma comunidade, um grupo ou escolha todos onde é administrador.');
    }

    const rows = await groupsRepository.findBulkRevokeTargets({
      tenantId,
      allAdminGroups,
      groupIds,
      communityIds,
    });
    if (rows.length === 0) {
      throw new NotFoundError('Nenhum grupo elegível encontrado para redefinir o link.');
    }

    const targets: BulkRevokeTarget[] = rows.map((r) => ({
      id: r.id,
      groupJid: r.group_jid,
      name: r.name,
      assignedInstanceId: r.assigned_instance_id || null,
      botIsAdmin: Boolean(r.bot_is_admin),
    }));

    const results = await revokeInviteLinksBatch({
      targets,
      resolveSocket: (groupJid, preferredInstanceId) =>
        sessionManager.resolveSocketForGroup(tenantId, groupJid, preferredInstanceId),
      tenantId,
      reason: 'Redefinição em lote pelo painel (0 tokens)',
    });

    const succeeded = results.filter((r) => r.ok).length;
    const failed = results.length - succeeded;

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'action',
      actorName: req.user!.username,
      title: `Links redefinidos em lote: ${succeeded}/${results.length} grupo(s)/comunidade(s)`,
      actionTaken: 'bulk_revoke_invite_links',
      details: { allAdminGroups, groupIds, communityIds, total: results.length, succeeded, failed },
    });

    res.json({ success: true, total: results.length, succeeded, failed, results });
  }

  public async bulkConfigCommunity(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const communityId = String(req.params.id);
    const comm = await groupsRepository.findCommunityById(tenantId, communityId);
    if (!comm) throw new NotFoundError('Comunidade não encontrada.');

    const patch = req.body?.config || {};
    const onlyAdminGroups = req.body?.onlyAdminGroups !== false;
    const rows = await groupsRepository.listCommunityGroupsConfig(tenantId, communityId, onlyAdminGroups);

    for (const r of rows) {
      let currentCfg: any = {};
      try {
        currentCfg = JSON.parse(r.config_json || '{}');
      } catch {}
      const nextCfg = mergeGroupConfig(deepMergePlain(currentCfg, patch));
      await groupsRepository.updateGroupConfigJson(tenantId, r.id, JSON.stringify(nextCfg));
      await groupsRepository
        .syncGroupInviteSchedule?.({
          tenantId,
          groupId: r.id,
          autoRotateHours: Number(nextCfg.inviteAutoRotateHours || 0),
          autoRevokeLeak: Boolean(nextCfg.inviteAutoRevokeOnLeak),
        })
        ?.catch(() => {});
    }

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'action',
      actorName: req.user!.username,
      title: `Configuração em massa aplicada a ${rows.length} grupo(s) da comunidade`,
      actionTaken: 'community_bulk_config',
      details: { communityId: req.params.id, patch, updatedCount: rows.length },
    });

    res.json({ success: true, updatedCount: rows.length });
  }

  public async createCommunity(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const name = String(req.body?.name || '').trim();
    if (!name) throw new ValidationError('Nome da comunidade é obrigatório.');

    if (req.user!.role !== 'SUPER_ADMIN') {
      const data = await tenantService.getById(tenantId);
      const count = await groupsRepository.countCommunities(tenantId);
      const maxComm = data?.plan?.maxCommunities || 2;
      if (count >= maxComm) {
        throw new ForbiddenError(`Seu plano permite no máximo ${maxComm} comunidade(s).`);
      }
    }

    const id = uuidv4();
    const { description, adminGroupJid, adminGroupName } = req.body || {};
    await groupsRepository.createCommunity({
      id,
      tenantId,
      name,
      description: description || null,
      adminGroupJid: adminGroupJid || null,
      adminGroupName: adminGroupName || null,
    });

    if (Array.isArray(req.body?.groupIds) && req.body.groupIds.length > 0) {
      await groupsRepository.assignGroupsToCommunity(tenantId, id, req.body.groupIds, false);
    }

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'action',
      actorName: req.user!.username,
      title: `Comunidade "${name}" criada`,
      actionTaken: 'community_created',
      details: { adminGroupJid, adminGroupName },
    });

    res.json({ success: true, id });
  }

  public async updateCommunity(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const communityId = String(req.params.id);
    const comm = await groupsRepository.findCommunityById(tenantId, communityId);
    if (!comm) throw new NotFoundError('Comunidade não encontrada.');

    const { name, description, adminGroupJid, adminGroupName, welcomeVeteranTemplate, groupIds } = req.body || {};
    await groupsRepository.updateCommunity({
      id: communityId,
      tenantId,
      name,
      description,
      adminGroupJid,
      adminGroupName,
      welcomeVeteranTemplate,
    });
    if (Array.isArray(groupIds)) {
      await groupsRepository.assignGroupsToCommunity(tenantId, communityId, groupIds, true);
    }
    res.json({ success: true });
  }

  public async deleteCommunity(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const communityId = String(req.params.id);
    const comm = await groupsRepository.findCommunityById(tenantId, communityId);
    if (!comm) throw new NotFoundError('Comunidade não encontrada.');
    await groupsRepository.deleteCommunity(tenantId, communityId);
    res.json({ success: true });
  }

  public async updateGlobalSettings(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const data = await tenantService.getById(tenantId);
    if (!data) throw new NotFoundError('Tenant não encontrado.');
    const merged = deepMergePlain(data.tenant.globalSettings, req.body || {});
    await groupsRepository.updateTenantGlobalSettings(tenantId, JSON.stringify(merged));
    res.json({ success: true, globalSettings: merged });
  }

  public async listGroups(req: Request, res: Response): Promise<void> {
    const rows = await groupsRepository.listGroups(req.effectiveTenantId!);
    const groups = rows.map((r) => {
      let cfg: any = {};
      let participatingInstances: any[] = [];
      try {
        cfg = JSON.parse(r.config_json || '{}');
      } catch {}
      try {
        participatingInstances = JSON.parse(r.participating_instances_json || '[]');
      } catch {}
      const mergedCfg = mergeGroupConfig(cfg);
      let customTags: string[] = [];
      try {
        const parsedTags = JSON.parse(r.custom_tags_json || '[]');
        if (Array.isArray(parsedTags)) customTags = parsedTags.map(String).filter(Boolean);
      } catch {}
      if (customTags.length === 0 && Array.isArray(mergedCfg.customTags)) {
        customTags = mergedCfg.customTags;
      }
      const existingCategory = isValidGroupCategory(r.group_category)
        ? r.group_category
        : isValidGroupCategory(mergedCfg.groupCategory)
        ? mergedCfg.groupCategory
        : null;
      const isStaffGroup = Boolean(r.community_admin_group_jid && r.community_admin_group_jid === r.group_jid);
      const effectiveCategory = detectGroupCategory({
        name: r.name,
        description: r.description,
        botIsAdmin: Boolean(r.bot_is_admin),
        botRole: r.bot_role,
        isCommunity: Boolean(r.is_community),
        isCommunityAnnounce: Boolean(r.is_community_announce),
        isStaffGroup,
        groupRentalEnabled: Boolean(mergedCfg.groupRental?.enabled),
        existingCategory,
        manualOverride: Boolean(mergedCfg.groupCategoryManual || (r.group_category && r.group_category !== 'admin_managed')),
      });
      mergedCfg.groupCategory = effectiveCategory;
      mergedCfg.customTags = customTags;
      return {
        id: r.id,
        tenantId: r.tenant_id,
        groupJid: r.group_jid,
        communityId: r.community_id || null,
        communityName: r.community_name || null,
        waParentJid: r.wa_parent_jid || null,
        isCommunity: Boolean(r.is_community),
        isCommunityAnnounce: Boolean(r.is_community_announce),
        groupCategory: effectiveCategory,
        customTags,
        adminGroupJidOverride: r.admin_group_jid_override || null,
        effectiveAdminGroupJid: r.admin_group_jid_override || r.community_admin_group_jid || null,
        name: r.name,
        description: r.description || '',
        participantsCount: Number(r.participants_count || 0),
        adminsCount: Number(r.admins_count || 0),
        assignedInstanceId: r.assigned_instance_id || null,
        botIsAdmin: Boolean(r.bot_is_admin),
        botRole: r.bot_role || (r.bot_is_admin ? 'ADMIN' : 'MEMBER'),
        isLocked: Boolean(r.is_locked),
        participatingInstances: Array.isArray(participatingInstances) ? participatingInstances : [],
        syncedAt: r.synced_at ? new Date(r.synced_at).toISOString() : null,
        lastNightState: r.last_night_state || null,
        inviteCode: r.invite_code || null,
        inviteUrl: r.invite_url || null,
        inviteRotatedAt: r.invite_rotated_at ? new Date(r.invite_rotated_at).toISOString() : null,
        inviteNextRotateAt: r.invite_next_rotate_at ? new Date(r.invite_next_rotate_at).toISOString() : null,
        inviteAutoRotateHours: Number(r.invite_auto_rotate_hours ?? mergedCfg.inviteAutoRotateHours ?? 0),
        inviteAutoRevokeLeak: Boolean(r.invite_auto_revoke_leak ?? mergedCfg.inviteAutoRevokeOnLeak),
        inviteLastReason: r.invite_last_reason || null,
        config: mergedCfg,
        updatedAt: r.updated_at,
      };
    });
    res.json({ success: true, groups });
  }

  public async updateGroup(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const row = await groupsRepository.findGroupById(tenantId, String(req.params.id));
    if (!row) throw new NotFoundError('Grupo não encontrado.');

    let currentCfg: any = {};
    try {
      currentCfg = JSON.parse(row.config_json || '{}');
    } catch {}
    const nextCfg = req.body?.config ? mergeGroupConfig(deepMergePlain(currentCfg, req.body.config)) : mergeGroupConfig(currentCfg);

    const communityId = req.body?.communityId !== undefined ? req.body.communityId || null : row.community_id;
    const assignedInstanceId =
      req.body?.assignedInstanceId !== undefined ? req.body.assignedInstanceId || null : row.assigned_instance_id;
    const adminGroupJidOverride =
      req.body?.adminGroupJidOverride !== undefined ? req.body.adminGroupJidOverride || null : row.admin_group_jid_override;

    await groupsRepository.updateGroupFields({
      groupId: String(req.params.id),
      tenantId,
      communityId,
      assignedInstanceId,
      adminGroupJidOverride,
      configJson: JSON.stringify(nextCfg),
    });

    await groupsRepository
      .syncGroupInviteSchedule?.({
        tenantId,
        groupId: String(req.params.id),
        autoRotateHours: Number(nextCfg.inviteAutoRotateHours || 0),
        autoRevokeLeak: Boolean(nextCfg.inviteAutoRevokeOnLeak),
      })
      ?.catch(() => {});

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'info',
      groupJid: row.group_jid,
      groupName: row.name,
      actorName: req.user!.username,
      title: `Configurações atualizadas para o grupo "${row.name}"`,
      actionTaken: 'group_config_updated',
      details: {
        presentationEnabled: nextCfg.presentationEnabled,
        presentationMinutes: nextCfg.presentationMinutes,
        nightModeEnabled: nextCfg.nightModeEnabled,
        antiLinkMode: nextCfg.antiLinkMode,
        aiEnabled: nextCfg.aiEnabled,
      },
    });

    res.json({ success: true, config: nextCfg });
  }

  public async updateGroupSetting(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const row = await groupsRepository.findGroupById(tenantId, String(req.params.id));
    if (!row) throw new NotFoundError('Grupo não encontrado.');

    const action = req.body?.action === 'close' ? 'announcement' : 'not_announcement';
    const conn = sessionManager.resolveSocketForGroup(tenantId, row.group_jid, row.assigned_instance_id);
    if (!conn) throw new ValidationError('Nenhum chip conectado para gerenciar este grupo.');

    await conn.sock.groupSettingUpdate(row.group_jid, action);
    const notice =
      action === 'announcement'
        ? '[FECHADO] Grupo fechado manualmente via Painel Administrativo.'
        : '[ABERTO] Grupo reaberto manualmente via Painel Administrativo.';
    await sendQueue.sendHumanizedText(conn.instanceId, conn.sock, row.group_jid, notice, { simulateTyping: false });
    await groupsRepository.updateGroupLockState(row.id, action === 'announcement' ? 'closed' : 'open', action === 'announcement');

    await logService.record({
      tenantId,
      instanceId: conn.instanceId,
      category: 'group_schedule',
      severity: 'action',
      groupJid: row.group_jid,
      groupName: row.name,
      actorName: req.user!.username,
      title: `Grupo "${row.name}" ${action === 'announcement' ? 'fechado' : 'aberto'} manualmente`,
      actionTaken: action === 'announcement' ? 'manual_close' : 'manual_open',
    });

    res.json({ success: true });
  }

  public async standardizeRules(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const row = await groupsRepository.findGroupById(tenantId, String(req.params.id));
    if (!row) throw new NotFoundError('Grupo não encontrado.');

    let cfg: any = {};
    try {
      cfg = JSON.parse(row.config_json || '{}');
    } catch {}

    const result = await fridayEngine.standardizeGroupRules({
      tenantId,
      groupName: row.name,
      rawDraft: String(req.body?.rawDraft || row.description || ''),
      style: String(req.body?.style || 'Profissional, claro, acolhedor e firme'),
      presentationMinutes: Number(cfg.presentationMinutes || 120),
      mode: req.body?.mode === 'local' ? 'local' : 'ai',
    });

    if (req.body?.applyToWhatsApp) {
      const conn = sessionManager.resolveSocketForGroup(tenantId, row.group_jid, row.assigned_instance_id);
      if (!conn) {
        throw new ValidationError('Chip desconectado; regras geradas mas não aplicadas no WhatsApp.');
      }
      await conn.sock.groupUpdateDescription(row.group_jid, result.standardizedText);
      await groupsRepository.updateGroupDescription(row.id, result.standardizedText);
      await logService.record({
        tenantId,
        instanceId: conn.instanceId,
        category: 'ai_decision',
        severity: 'action',
        groupJid: row.group_jid,
        groupName: row.name,
        actorName: req.user!.username,
        title: `Descrição e Regras padronizadas (PT-BR) aplicadas em "${row.name}"`,
        actionTaken: 'rules_standardized_applied',
        details: { text: result.standardizedText },
      });
    }

    res.json({ success: true, ...result });
  }

  public async listJoinRequests(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const row = await groupsRepository.findGroupById(tenantId, String(req.params.id));
    if (!row) throw new NotFoundError('Grupo não encontrado.');
    const conn = sessionManager.resolveSocketForGroup(tenantId, row.group_jid, row.assigned_instance_id);
    if (!conn) throw new ValidationError('Nenhum chip conectado no momento para listar solicitações.');
    const requests = await (conn.sock as any).groupRequestParticipantsList(row.group_jid).catch(() => []);
    res.json({ success: true, requests: Array.isArray(requests) ? requests : [] });
  }

  public async decideJoinRequests(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const participantJids: string[] = Array.isArray(req.body?.participantJids) ? req.body.participantJids : [];
    const action = req.body?.action === 'reject' ? 'reject' : 'approve';
    if (!participantJids.length) throw new ValidationError('Selecione ao menos um participante.');

    const row = await groupsRepository.findGroupById(tenantId, String(req.params.id));
    if (!row) throw new NotFoundError('Grupo não encontrado.');

    let cfg: any = {};
    try {
      cfg = mergeGroupConfig(JSON.parse(row.config_json || '{}'));
    } catch {
      cfg = mergeGroupConfig({});
    }

    const conn = sessionManager.resolveSocketForGroup(tenantId, row.group_jid, row.assigned_instance_id);
    if (!conn) throw new ValidationError('Nenhum chip conectado para executar esta ação.');

    const result = await (conn.sock as any).groupRequestParticipantsUpdate(row.group_jid, participantJids, action);

    if (action === 'approve' && cfg.autoSendHistoryOnJoin !== false) {
      for (const pJid of participantJids) {
        sessionManager
          .sendRecentGroupHistoryToMember({
            tenantId,
            instanceId: conn.instanceId,
            groupJid: row.group_jid,
            targetJid: String(pJid),
            limit: Number(cfg.historyMessagesCount || 25),
          })
          .catch(() => {});
      }
    }

    await logService.record({
      tenantId,
      instanceId: conn.instanceId,
      category: 'presentation',
      severity: 'action',
      groupJid: row.group_jid,
      groupName: row.name,
      actorName: req.user!.username,
      title: `${participantJids.length} solicitação(ões) de entrada ${action === 'approve' ? 'aprovada(s)' : 'rejeitada(s)'} em "${row.name}"`,
      actionTaken: `join_requests_${action}`,
    });

    res.json({ success: true, result });
  }

  public async listRecentMessages(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const row = await groupsRepository.findGroupById(tenantId, String(req.params.id));
    if (!row) throw new NotFoundError('Grupo não encontrado.');
    const limit = Math.max(1, Math.min(50, Number(req.query.limit || 25)));
    const msgs = await groupsRepository.listRecentMessages(tenantId, row.group_jid, limit);
    res.json({ success: true, messages: msgs.reverse() });
  }

  public async sendHistory(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const row = await groupsRepository.findGroupById(tenantId, String(req.params.id));
    if (!row) throw new NotFoundError('Grupo não encontrado.');

    let cfg: any = {};
    try {
      cfg = mergeGroupConfig(JSON.parse(row.config_json || '{}'));
    } catch {
      cfg = mergeGroupConfig({});
    }

    const conn = sessionManager.resolveSocketForGroup(tenantId, row.group_jid, row.assigned_instance_id);
    if (!conn) throw new ValidationError('Nenhum chip WhatsApp conectado para compartilhar o histórico nativo.');

    const targetJid = req.body?.targetJid ? String(req.body.targetJid).trim() : row.group_jid;
    const limit = Math.max(5, Math.min(50, Number(req.body?.limit || cfg.historyMessagesCount || 25)));

    const sentCount = await sessionManager.sendRecentGroupHistoryToMember({
      tenantId,
      instanceId: conn.instanceId,
      groupJid: row.group_jid,
      targetJid,
      limit,
      force: true,
    });

    res.json({
      success: true,
      sentCount,
      mode: 'whatsapp_native_bundle',
      message:
        sentCount > 0
          ? `Pacote de Histórico Recente Nativo (${sentCount} mensagens) compartilhado diretamente no grupo!`
          : 'Ainda não há mensagens recentes armazenadas neste grupo para compartilhar.',
    });
  }

  public async listScheduledMessages(req: Request, res: Response): Promise<void> {
    const rows = await groupsRepository.listScheduledMessages(req.effectiveTenantId!);
    res.json({
      success: true,
      schedules: rows.map((r) => {
        let pollOptions: string[] = [];
        let weekdays: number[] = [];
        try {
          pollOptions = JSON.parse(r.poll_options_json || '[]');
        } catch {}
        try {
          weekdays = JSON.parse(r.weekdays_json || '[]');
        } catch {}
        return {
          id: r.id,
          tenantId: r.tenant_id,
          instanceId: r.instance_id || null,
          groupJid: r.group_jid,
          groupName: r.group_name || r.group_jid,
          title: r.title,
          messageType: r.message_type,
          messageText: r.message_text,
          pollOptions,
          pollSelectableCount: Number(r.poll_selectable_count || 1),
          scheduleTime: r.schedule_time,
          weekdays,
          timezone: r.timezone || 'America/Sao_Paulo',
          isActive: Boolean(r.is_active),
          lastSentAt: r.last_sent_at,
        };
      }),
    });
  }

  public async createScheduledMessage(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const b = req.body || {};
    const groupJid = String(b.groupJid || '').trim();
    const title = String(b.title || '').trim() || 'Agendamento';
    const messageType = b.messageType === 'poll' ? 'poll' : 'text';
    const messageText = String(b.messageText || '').trim();
    const scheduleTime = /^\d{2}:\d{2}$/.test(String(b.scheduleTime || '')) ? String(b.scheduleTime) : '09:00';
    const weekdays = Array.isArray(b.weekdays) && b.weekdays.length > 0 ? b.weekdays.map(Number) : [1, 2, 3, 4, 5];
    const pollOptions = Array.isArray(b.pollOptions)
      ? b.pollOptions.map((o: any) => String(o).trim()).filter(Boolean)
      : [];

    if (!groupJid || !messageText) {
      throw new ValidationError('Selecione o grupo e preencha a mensagem ou pergunta da enquete.');
    }
    if (messageType === 'poll' && pollOptions.length < 2) {
      throw new ValidationError('Enquetes precisam de pelo menos 2 opções.');
    }

    const id = uuidv4();
    await groupsRepository.createScheduledMessage({
      id,
      tenantId,
      instanceId: b.instanceId || null,
      groupJid,
      title: title.slice(0, 150),
      messageType,
      messageText,
      pollOptionsJson: JSON.stringify(pollOptions),
      pollSelectableCount: Math.max(1, Number(b.pollSelectableCount || 1)),
      scheduleTime,
      weekdaysJson: JSON.stringify(weekdays),
      timezone: String(b.timezone || 'America/Sao_Paulo'),
    });
    res.json({ success: true, id });
  }

  public async toggleScheduledMessage(req: Request, res: Response): Promise<void> {
    await groupsRepository.toggleScheduledMessage(
      req.effectiveTenantId!,
      String(req.params.schedId),
      Boolean(req.body?.isActive)
    );
    res.json({ success: true });
  }

  public async deleteScheduledMessage(req: Request, res: Response): Promise<void> {
    await groupsRepository.deleteScheduledMessage(req.effectiveTenantId!, String(req.params.schedId));
    res.json({ success: true });
  }

  public async listGroupStrikes(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const group = await groupsRepository.findGroupById(tenantId, String(req.params.id));
    if (!group) throw new NotFoundError('Grupo não encontrado.');
    const strikes = await groupsRepository.listGroupStrikes(tenantId, group.group_jid);
    res.json({ success: true, strikes });
  }

  public async resetMemberStrike(req: Request, res: Response): Promise<void> {
    await groupsRepository.resetMemberStrikes(req.effectiveTenantId!, String(req.params.memberId));
    res.json({ success: true });
  }

  public async getGroupEngagement(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const inactiveDays = Math.max(1, Math.min(365, Number(req.query.inactiveDays || 15)));
    const group = await groupsRepository.findGroupById(tenantId, String(req.params.id));
    if (!group) throw new NotFoundError('Grupo não encontrado.');
    const { topActive, inactiveMembers } = await groupsRepository.getGroupEngagement(
      tenantId,
      group.group_jid,
      inactiveDays
    );
    res.json({ success: true, topActive, inactiveMembers, inactiveDays });
  }

  public async exportMembersCsv(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const group = await groupsRepository.findGroupById(tenantId, String(req.params.id));
    if (!group) throw new NotFoundError('Grupo não encontrado.');
    const members = await groupsRepository.listGroupMembersForExport(tenantId, group.group_jid);
    const csv = buildCsvDocument(
      ['Nome', 'Telefone', 'JID', 'Status Apresentação', 'Strikes', 'Mensagens', 'Última Interação', 'Entrada'],
      members.map((m) => [
        m.member_name || '',
        m.member_phone || '',
        m.member_jid,
        m.presentation_status,
        m.warns_count || 0,
        m.message_count || 0,
        m.last_message_at ? new Date(m.last_message_at).toLocaleString('pt-BR') : '-',
        m.joined_at ? new Date(m.joined_at).toLocaleString('pt-BR') : '-',
      ])
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="membros_${String(req.params.id).slice(0, 8)}.csv"`);
    res.send(csv);
  }

  public async getUpcomingEvents(req: Request, res: Response): Promise<void> {
    const events = await groupScheduler.getUpcomingEvents(req.effectiveTenantId!);
    res.json({ success: true, events });
  }

  public async copyGroupConfig(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const sourceGroupId = String(req.body?.sourceGroupId || '').trim();
    const rawTargets: string[] = Array.isArray(req.body?.targetGroupIds)
      ? Array.from(new Set(req.body.targetGroupIds.map((x: any) => String(x || '').trim()).filter(Boolean)))
      : [];
    const targetGroupIds = rawTargets.filter((id) => id !== sourceGroupId);

    if (!sourceGroupId) throw new ValidationError('Grupo de origem é obrigatório.');
    if (targetGroupIds.length === 0) {
      throw new ValidationError('Selecione ao menos um grupo de destino diferente da origem.');
    }
    if (targetGroupIds.length > 200) {
      throw new ValidationError('Limite máximo de 200 grupos de destino por operação de cópia.');
    }

    const sourceGroup = await groupsRepository.findGroupById(tenantId, sourceGroupId);
    if (!sourceGroup) throw new NotFoundError('Grupo de origem não encontrado.');

    const targets = await groupsRepository.findGroupsByIds(tenantId, targetGroupIds);
    if (targets.length === 0) {
      throw new NotFoundError('Nenhum grupo de destino válido encontrado neste workspace.');
    }

    let sourceCfgRaw: any = {};
    try {
      sourceCfgRaw = JSON.parse(sourceGroup.config_json || '{}');
    } catch {}

    const sections = normalizeCopySections(req.body?.sections);
    const patch = pickGroupConfigSections(sourceCfgRaw, sections);
    const copyAdminOverride = Boolean(req.body?.copyAdminOverride);
    const syncInviteSchedule = sections.includes('ops');
    const updatedGroupIds: string[] = [];
    const snapshotItems: Array<{ groupId: string; previousConfig: any; previousAdminOverride: string | null }> = [];

    for (const target of targets) {
      let targetCfgRaw: any = {};
      try {
        targetCfgRaw = JSON.parse(target.config_json || '{}');
      } catch {}
      snapshotItems.push({
        groupId: target.id,
        previousConfig: targetCfgRaw,
        previousAdminOverride: target.admin_group_jid_override || null,
      });
      const nextCfg = applyGroupConfigPatch(targetCfgRaw, patch);
      await groupsRepository.updateGroupConfigJson(tenantId, target.id, JSON.stringify(nextCfg));

      if (copyAdminOverride) {
        await groupsRepository.updateGroupAdminOverride(
          tenantId,
          target.id,
          sourceGroup.admin_group_jid_override || null
        );
      }

      if (sections.includes('description_rules') && sourceGroup.description) {
        const adaptedDesc = adaptDescriptionForTargetGroup({
          sourceDescription: String(sourceGroup.description || ''),
          sourceGroupName: String(sourceGroup.name || ''),
          targetGroupName: String(target.name || ''),
        });
        if (adaptedDesc) {
          await groupsRepository.updateGroupDescription(target.id, adaptedDesc);
          const conn = sessionManager.resolveSocketForGroup(
            tenantId,
            target.group_jid,
            target.assigned_instance_id || null
          );
          if (conn && target.bot_is_admin) {
            await conn.sock.groupUpdateDescription?.(target.group_jid, adaptedDesc).catch(() => {});
          }
        }
      }

      if (syncInviteSchedule) {
        await groupsRepository
          .syncGroupInviteSchedule?.({
            tenantId,
            groupId: target.id,
            autoRotateHours: Number(nextCfg.inviteAutoRotateHours || 0),
            autoRevokeLeak: Boolean(nextCfg.inviteAutoRevokeOnLeak),
          })
          ?.catch(() => {});
      }

      updatedGroupIds.push(target.id);
    }

    await groupsRepository
      .createConfigSnapshot?.({
        id: uuidv4(),
        tenantId,
        targetType: 'group',
        targetId: sourceGroupId,
        targetName: sourceGroup.name,
        actorName: req.user!.username,
        reason: `Cópia de configurações para ${updatedGroupIds.length} grupo(s)`,
        itemsJson: JSON.stringify(snapshotItems),
        appliedKeysJson: JSON.stringify(sections),
      })
      ?.catch(() => {});

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'action',
      groupJid: sourceGroup.group_jid,
      groupName: sourceGroup.name,
      actorName: req.user!.username,
      title: `Configurações de "${sourceGroup.name}" copiadas para ${updatedGroupIds.length} grupo(s)`,
      actionTaken: 'group_config_copied',
      details: {
        sourceGroupId,
        targetGroupIds: updatedGroupIds,
        sections,
        copyAdminOverride,
      },
    });

    res.json({
      success: true,
      sourceGroupId,
      sourceGroupName: sourceGroup.name,
      updatedCount: updatedGroupIds.length,
      updatedGroupIds,
      sections,
    });
  }

  public async copyCommunityConfig(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const sourceCommunityId = String(req.body?.sourceCommunityId || '').trim();
    const rawTargets: string[] = Array.isArray(req.body?.targetCommunityIds)
      ? Array.from(new Set(req.body.targetCommunityIds.map((x: any) => String(x || '').trim()).filter(Boolean)))
      : [];
    const targetCommunityIds = rawTargets.filter((id) => id !== sourceCommunityId);

    const copyIdentity = req.body?.copyIdentity !== false;
    const copyGroupsConfig = req.body?.copyGroupsConfig !== false;
    const onlyAdminGroups = Boolean(req.body?.onlyAdminGroups);

    if (!sourceCommunityId) throw new ValidationError('Comunidade de origem é obrigatória.');
    if (targetCommunityIds.length === 0) {
      throw new ValidationError('Selecione ao menos uma comunidade de destino diferente da origem.');
    }
    if (targetCommunityIds.length > 200) {
      throw new ValidationError('Limite máximo de 200 comunidades de destino por operação de cópia.');
    }
    if (!copyIdentity && !copyGroupsConfig) {
      throw new ValidationError('Escolha copiar ao menos a identidade/staff ou as configurações dos grupos.');
    }

    const sourceComm = await groupsRepository.findCommunityById(tenantId, sourceCommunityId);
    if (!sourceComm) throw new NotFoundError('Comunidade de origem não encontrada.');

    const targetComms = await groupsRepository.findCommunitiesByIds(tenantId, targetCommunityIds);
    if (targetComms.length === 0) {
      throw new NotFoundError('Nenhuma comunidade de destino válida encontrada neste workspace.');
    }

    const sections = normalizeCopySections(req.body?.sections);
    let sourcePatch: any = null;
    let skippedNoSourceGroups = false;

    if (copyGroupsConfig) {
      const sourceGroups = await groupsRepository.listCommunityGroupsFull(tenantId, sourceCommunityId);
      const refGroup = sourceGroups.find((g) => Boolean(g.bot_is_admin)) || sourceGroups[0] || null;
      if (refGroup) {
        let refCfgRaw: any = {};
        try {
          refCfgRaw = JSON.parse(refGroup.config_json || '{}');
        } catch {}
        sourcePatch = pickGroupConfigSections(refCfgRaw, sections);
      } else {
        skippedNoSourceGroups = true;
      }
    }

    let updatedCommunitiesCount = 0;
    let updatedGroupsCount = 0;
    const updatedCommunityIds: string[] = [];
    const snapshotItems: Array<{ communityId: string; previousIdentity: any; previousGroups: any[] }> = [];

    for (const targetComm of targetComms) {
      const prevGroupsSnapshot: any[] = [];
      if (copyIdentity) {
        await groupsRepository.updateCommunityIdentityCopy({
          tenantId,
          targetCommunityId: targetComm.id,
          description: sourceComm.description || null,
          adminGroupJid: sourceComm.admin_group_jid || null,
          adminGroupName: sourceComm.admin_group_name || null,
          welcomeVeteranTemplate: sourceComm.welcome_veteran_template || null,
        });
      }

      if (copyGroupsConfig && sourcePatch) {
        const targetGroups = await groupsRepository.listCommunityGroupsConfig(
          tenantId,
          targetComm.id,
          onlyAdminGroups
        );
        const syncInviteSchedule = sections.includes('ops');
        for (const tg of targetGroups) {
          let targetCfgRaw: any = {};
          try {
            targetCfgRaw = JSON.parse(tg.config_json || '{}');
          } catch {}
          prevGroupsSnapshot.push({ groupId: tg.id, previousConfig: targetCfgRaw });
          const nextCfg = applyGroupConfigPatch(targetCfgRaw, sourcePatch);
          await groupsRepository.updateGroupConfigJson(tenantId, tg.id, JSON.stringify(nextCfg));
          if (syncInviteSchedule) {
            await groupsRepository
              .syncGroupInviteSchedule?.({
                tenantId,
                groupId: tg.id,
                autoRotateHours: Number(nextCfg.inviteAutoRotateHours || 0),
                autoRevokeLeak: Boolean(nextCfg.inviteAutoRevokeOnLeak),
              })
              ?.catch(() => {});
          }
          updatedGroupsCount += 1;
        }
      }

      snapshotItems.push({
        communityId: targetComm.id,
        previousIdentity: {
          description: targetComm.description || null,
          adminGroupJid: targetComm.admin_group_jid || null,
          adminGroupName: targetComm.admin_group_name || null,
          welcomeVeteranTemplate: targetComm.welcome_veteran_template || null,
        },
        previousGroups: prevGroupsSnapshot,
      });

      updatedCommunitiesCount += 1;
      updatedCommunityIds.push(targetComm.id);
    }

    await groupsRepository
      .createConfigSnapshot?.({
        id: uuidv4(),
        tenantId,
        targetType: 'community',
        targetId: sourceCommunityId,
        targetName: sourceComm.name,
        actorName: req.user!.username,
        reason: `Cópia de configurações para ${updatedCommunitiesCount} comunidade(s)`,
        itemsJson: JSON.stringify(snapshotItems),
        appliedKeysJson: JSON.stringify(sections),
      })
      ?.catch(() => {});

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'action',
      actorName: req.user!.username,
      title: `Configurações da comunidade "${sourceComm.name}" copiadas para ${updatedCommunitiesCount} comunidade(s)`,
      actionTaken: 'community_config_copied',
      details: {
        sourceCommunityId,
        targetCommunityIds: updatedCommunityIds,
        copyIdentity,
        copyGroupsConfig,
        onlyAdminGroups,
        sections,
        updatedGroupsCount,
        skippedNoSourceGroups,
      },
    });

    res.json({
      success: true,
      sourceCommunityId,
      sourceCommunityName: sourceComm.name,
      updatedCommunitiesCount,
      updatedGroupsCount,
      updatedCommunityIds,
      sections,
      skippedNoSourceGroups,
    });
  }

  public async sendGroupMessage(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const group = await groupsRepository.findGroupById(tenantId, String(req.params.id));
    if (!group) throw new NotFoundError('Grupo não encontrado.');

    const text = String(req.body?.text || '').trim();
    if (!text) throw new ValidationError('Informe o texto da mensagem para enviar.');

    const targetJidRaw = String(req.body?.targetJid || '').trim();
    const mentionAll = Boolean(req.body?.mentionAll);
    const conn = sessionManager.resolveSocketForGroup(
      tenantId,
      group.group_jid,
      group.assigned_instance_id || null
    );
    if (!conn) {
      throw new ValidationError('Nenhum chip conectado disponível para enviar mensagem neste grupo.');
    }

    const destinationJid = targetJidRaw
      ? targetJidRaw.includes('@')
        ? targetJidRaw
        : `${targetJidRaw.replace(/\D/g, '')}@s.whatsapp.net`
      : group.group_jid;

    let mentions: string[] | undefined;
    if (!targetJidRaw && mentionAll) {
      try {
        const meta = await conn.sock.groupMetadata?.(group.group_jid);
        mentions = (meta?.participants || []).map((p: any) => String(p.id || '')).filter(Boolean);
      } catch {}
    } else if (targetJidRaw && destinationJid === group.group_jid) {
      mentions = [targetJidRaw];
    }

    await sendQueue.sendHumanizedText(conn.instanceId, conn.sock, destinationJid, text, {
      simulateTyping: true,
      mentions,
    });

    await logService.record({
      tenantId,
      instanceId: conn.instanceId,
      category: 'system',
      severity: 'action',
      groupJid: group.group_jid,
      groupName: group.name,
      actorName: req.user!.username,
      title: `Mensagem enviada pelo painel para ${targetJidRaw ? destinationJid : group.name}`,
      actionTaken: 'panel_send_group_message',
      details: { destinationJid, mentionAll },
    });

    res.json({ success: true, destinationJid });
  }

  public async updateGroupProfilePicture(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const group = await groupsRepository.findGroupById(tenantId, String(req.params.id));
    if (!group) throw new NotFoundError('Grupo não encontrado.');

    const rawBase64 = String(req.body?.imageBase64 || '').trim();
    if (!rawBase64) throw new ValidationError('Envie a imagem em Base64 para atualizar a foto do grupo.');

    const conn = sessionManager.resolveSocketForGroup(
      tenantId,
      group.group_jid,
      group.assigned_instance_id || null
    );
    if (!conn) {
      throw new ValidationError('Nenhum chip conectado disponível neste grupo.');
    }

    const cleanB64 = rawBase64.replace(/^data:image\/[^;]+;base64,/i, '');
    const imgBuf = await sharp(Buffer.from(cleanB64, 'base64'))
      .rotate()
      .resize(640, 640, { fit: 'cover' })
      .jpeg({ quality: 88 })
      .toBuffer();

    await conn.sock.updateProfilePicture(group.group_jid, imgBuf);

    await logService.record({
      tenantId,
      instanceId: conn.instanceId,
      category: 'system',
      severity: 'action',
      groupJid: group.group_jid,
      groupName: group.name,
      actorName: req.user!.username,
      title: `Foto do grupo "${group.name}" atualizada pelo painel`,
      actionTaken: 'group_profile_picture_updated',
    });

    res.json({ success: true });
  }

  public async listInboxMessages(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const unreadRaw = req.query.unreadOnly;
    const unreadOnly = unreadRaw === 'true' || unreadRaw === '1';
    const direction =
      req.query.direction === 'IN' || req.query.direction === 'OUT'
        ? req.query.direction
        : undefined;
    const limit = Math.max(1, Math.min(200, Number(req.query.limit || 80)));

    const [rows, unreadCount] = await Promise.all([
      inboxRepository.listInboxMessages(tenantId, { unreadOnly, direction, limit }),
      inboxRepository.countUnreadInboxMessages(tenantId),
    ]);

    res.json({
      success: true,
      unreadCount,
      messages: rows.map(toPanelInboxMessageDto),
    });
  }

  public async markInboxMessagesRead(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : undefined;
    await inboxRepository.markInboxRead(tenantId, ids);
    const unreadCount = await inboxRepository.countUnreadInboxMessages(tenantId);
    res.json({ success: true, unreadCount });
  }

  public async replyInboxMessage(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const msgId = String(req.params.msgId || '');
    const text = String(req.body?.text || '').trim();
    if (!text) throw new ValidationError('Informe o texto da resposta.');

    const msgRow = await inboxRepository.findInboxMessageById(msgId, tenantId);
    if (!msgRow) throw new NotFoundError('Mensagem não encontrada na Caixa de Entrada.');

    const destinationJid = msgRow.group_jid || msgRow.chat_jid;
    const conn = sessionManager.resolveSocketForGroup(
      tenantId,
      destinationJid,
      msgRow.instance_id || null
    );
    if (!conn) {
      throw new ValidationError('Nenhum chip WhatsApp conectado disponível para responder agora.');
    }

    const mentions = msgRow.group_jid && msgRow.sender_jid ? [msgRow.sender_jid] : undefined;
    const prefixMention =
      msgRow.group_jid && msgRow.sender_jid
        ? `@${String(msgRow.sender_jid).split('@')[0].split(':')[0]} `
        : '';

    await sendQueue.sendHumanizedText(conn.instanceId, conn.sock, destinationJid, `${prefixMention}${text}`, {
      simulateTyping: true,
      mentions,
    });

    await inboxRepository.markInboxReplied(msgRow.id, tenantId);
    await inboxRepository.insertInboxMessage({
      tenantId,
      instanceId: conn.instanceId,
      chatJid: msgRow.chat_jid,
      senderJid: 'bot',
      senderName: req.user?.username || 'Painel',
      groupJid: msgRow.group_jid || null,
      groupName: msgRow.group_name || null,
      direction: 'OUT',
      isDm: Boolean(msgRow.is_dm),
      messageText: text,
      readByPanel: true,
    });

    res.json({ success: true });
  }

  public async getGroupRental(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const group = await groupsRepository.findGroupById(tenantId, String(req.params.id));
    if (!group) throw new NotFoundError('Grupo não encontrado.');

    let cfg: any = {};
    try {
      cfg = mergeGroupConfig(JSON.parse(group.config_json || '{}'));
    } catch {
      cfg = mergeGroupConfig({});
    }

    const [rental, history] = await Promise.all([
      inboxRepository.findGroupRental(tenantId, group.group_jid),
      inboxRepository.listGroupRentalHistory(tenantId, group.group_jid, 30),
    ]);

    res.json({
      success: true,
      rental: rental
        ? {
            id: String(rental.id),
            groupJid: String(rental.group_jid),
            status: String(rental.status || 'active'),
            expiresAt: rental.expires_at,
            lastPaymentId: rental.last_payment_id || null,
            updatedAt: rental.updated_at || null,
          }
        : null,
      history: history.map(toGroupRentalHistoryDto),
      groupRentalConfig: cfg.groupRental,
    });
  }

  public async renewGroupRental(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const group = await groupsRepository.findGroupById(tenantId, String(req.params.id));
    if (!group) throw new NotFoundError('Grupo não encontrado.');

    let cfg: any = {};
    try {
      cfg = mergeGroupConfig(JSON.parse(group.config_json || '{}'));
    } catch {
      cfg = mergeGroupConfig({});
    }

    const mode = req.body?.mode === 'pix' ? 'pix' : 'manual';
    const days = Math.max(1, Math.min(365, Number(req.body?.days || 30)));
    const amount = Number(req.body?.amount || cfg.groupRental?.priceMonthly || 30);

    if (mode === 'pix') {
      const pix = await paymentService.createGroupRentalPix({
        tenantId,
        groupJid: group.group_jid,
        groupName: group.name,
        amount,
        days,
        payerName: req.user?.username || 'Administrador',
      });
      res.json({ success: true, mode: 'pix', pix });
      return;
    }

    const result = await inboxRepository.renewGroupRentalTx({
      tenantId,
      groupJid: group.group_jid,
      groupName: group.name,
      provider: 'manual',
      amount,
      daysAdded: days,
      renewedBy: req.user!.username,
    });

    await logService.record({
      tenantId,
      category: 'billing',
      severity: 'action',
      groupJid: group.group_jid,
      groupName: group.name,
      actorName: req.user!.username,
      title: `Aluguel de "${group.name}" renovado manualmente por +${days} dias`,
      actionTaken: 'group_rental_renewed_manual',
      details: { daysAdded: days, amount, newExpiresAt: result.newExpiresAt },
    });

    res.json({
      success: true,
      mode: 'manual',
      ...result,
    });
  }

  public async getEmergencyStatus(req: Request, res: Response): Promise<void> {
    const state = await botSafetyGuardService.getKillSwitchState(req.effectiveTenantId!, true);
    res.json({ success: true, emergencyKillSwitch: state });
  }

  public async setEmergencyKillSwitch(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const active = Boolean(req.body?.active);
    const reason = req.body?.reason ? String(req.body.reason).trim() : undefined;
    const state = await botSafetyGuardService.setGlobalKillSwitch({
      tenantId,
      active,
      actorName: req.user!.username || 'Administrador',
      reason: reason || (active ? 'Bot pausado globalmente pelo botão de emergência do painel' : undefined),
      channel: 'panel',
    });
    res.json({ success: true, emergencyKillSwitch: state });
  }

  public async toggleGroupBot(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const row = await groupsRepository.findGroupById(tenantId, String(req.params.id));
    if (!row) throw new NotFoundError('Grupo não encontrado.');

    let currentCfg: any = {};
    try {
      currentCfg = JSON.parse(row.config_json || '{}');
    } catch {}
    const botEnabled = Boolean(req.body?.botEnabled);
    const nextCfg = mergeGroupConfig({ ...currentCfg, botEnabled });
    await groupsRepository.updateGroupConfigJson(tenantId, row.id, JSON.stringify(nextCfg));

    await logService.record({
      tenantId,
      category: 'security',
      severity: botEnabled ? 'action' : 'warn',
      groupJid: row.group_jid,
      groupName: row.name,
      actorName: req.user!.username,
      title: botEnabled
        ? `Bot REATIVADO no grupo "${row.name}" pelo painel`
        : `Bot PAUSADO no grupo "${row.name}" pelo painel`,
      actionTaken: botEnabled ? 'panel_group_bot_enabled' : 'panel_group_bot_disabled',
    });

    res.json({ success: true, groupId: row.id, botEnabled });
  }

  public async updateGroupClassification(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const row = await groupsRepository.findGroupById(tenantId, String(req.params.id));
    if (!row) throw new NotFoundError('Grupo não encontrado.');

    const groupCategory = String(req.body?.groupCategory || 'admin_managed') as GroupCategory;
    const customTags = Array.isArray(req.body?.customTags)
      ? Array.from(new Set(req.body.customTags.map((t: any) => String(t || '').trim()).filter(Boolean))).slice(0, 12)
      : [];

    let currentCfg: any = {};
    try {
      currentCfg = JSON.parse(row.config_json || '{}');
    } catch {}
    const nextCfg = mergeGroupConfig({
      ...currentCfg,
      groupCategory,
      groupCategoryManual: true,
      customTags,
    });

    await groupsRepository.updateGroupClassification({
      tenantId,
      groupId: row.id,
      groupCategory,
      customTagsJson: JSON.stringify(customTags),
      configJson: JSON.stringify(nextCfg),
    });

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'info',
      groupJid: row.group_jid,
      groupName: row.name,
      actorName: req.user!.username,
      title: `Categoria de "${row.name}" definida como "${groupCategory}"`,
      actionTaken: 'group_classification_updated',
      details: { groupCategory, customTags },
    });

    res.json({ success: true, groupId: row.id, groupCategory, customTags });
  }

  public async executeBulkGroupAction(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const groupIds: string[] = Array.from(
      new Set<string>(
        (Array.isArray(req.body?.groupIds) ? req.body.groupIds : []).map((x: any) => String(x || '').trim()).filter(Boolean)
      )
    );
    const action = String(req.body?.action || '');
    const targets = await groupsRepository.findGroupsByIds(tenantId, groupIds);
    if (targets.length === 0) throw new NotFoundError('Nenhum grupo selecionado encontrado.');

    let presetPatch: any = null;
    if (action === 'apply_preset') {
      const presetId = String(req.body?.presetId || '').trim();
      const rawGs = await tenantRepository.getGlobalSettingsJson(tenantId).catch(() => '{}');
      let gs: any = {};
      try {
        gs = rawGs ? JSON.parse(rawGs) : {};
      } catch {}
      const presets: SavedGroupPreset[] = Array.isArray(gs.savedGroupPresets) ? gs.savedGroupPresets : [];
      const found = presets.find((p) => p.id === presetId);
      if (!found) throw new NotFoundError('Preset salvo não encontrado.');
      presetPatch = found.configPatch;
    }

    const updatedIds: string[] = [];
    for (const target of targets) {
      let currentCfg: any = {};
      try {
        currentCfg = JSON.parse(target.config_json || '{}');
      } catch {}

      if (action === 'enable_bot' || action === 'disable_bot') {
        const nextCfg = mergeGroupConfig({ ...currentCfg, botEnabled: action === 'enable_bot' });
        await groupsRepository.updateGroupConfigJson(tenantId, target.id, JSON.stringify(nextCfg));
      } else if (action === 'set_category') {
        const cat = (req.body?.groupCategory || 'admin_managed') as GroupCategory;
        const nextCfg = mergeGroupConfig({ ...currentCfg, groupCategory: cat, groupCategoryManual: true });
        await groupsRepository.updateGroupClassification({
          tenantId,
          groupId: target.id,
          groupCategory: cat,
          customTagsJson: target.custom_tags_json || '[]',
          configJson: JSON.stringify(nextCfg),
        });
      } else if (action === 'apply_preset' && presetPatch) {
        const nextCfg = applyGroupConfigPatch(currentCfg, presetPatch);
        await groupsRepository.updateGroupConfigJson(tenantId, target.id, JSON.stringify(nextCfg));
      }
      updatedIds.push(target.id);
    }

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'action',
      actorName: req.user!.username,
      title: `Ação em massa (${action}) aplicada em ${updatedIds.length} grupo(s)`,
      actionTaken: `bulk_group_${action}`,
      details: { action, updatedIds, groupCategory: req.body?.groupCategory, presetId: req.body?.presetId },
    });

    res.json({ success: true, action, updatedCount: updatedIds.length, updatedIds });
  }

  public async previewCopyGroupConfig(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const sourceGroupId = String(req.body?.sourceGroupId || '').trim();
    const targetGroupIds: string[] = Array.from(
      new Set<string>(
        (Array.isArray(req.body?.targetGroupIds) ? req.body.targetGroupIds : [])
          .map((x: any) => String(x || '').trim())
          .filter(Boolean)
      )
    ).filter((id) => id !== sourceGroupId);

    if (!sourceGroupId || targetGroupIds.length === 0) {
      throw new ValidationError('Selecione o grupo de origem e pelo menos um grupo de destino.');
    }

    const sourceGroup = await groupsRepository.findGroupById(tenantId, sourceGroupId);
    if (!sourceGroup) throw new NotFoundError('Grupo de origem não encontrado.');

    const targets = await groupsRepository.findGroupsByIds(tenantId, targetGroupIds);
    const sections = normalizeCopySections(req.body?.sections);

    let sourceCfgRaw: any = {};
    try {
      sourceCfgRaw = JSON.parse(sourceGroup.config_json || '{}');
    } catch {}

    const previews = targets.map((t) => {
      let targetCfgRaw: any = {};
      try {
        targetCfgRaw = JSON.parse(t.config_json || '{}');
      } catch {}
      const diffs = computeGroupCopyDiffPreview(sourceCfgRaw, targetCfgRaw, sections);
      if (sections.includes('description_rules') && sourceGroup.description) {
        const adapted = adaptDescriptionForTargetGroup({
          sourceDescription: String(sourceGroup.description || ''),
          sourceGroupName: String(sourceGroup.name || ''),
          targetGroupName: String(t.name || ''),
        });
        if (adapted !== String(t.description || '').trim()) {
          diffs.push({
            section: 'description_rules',
            sectionLabel: 'Descrição & Regras do Grupo',
            field: 'description',
            beforePreview: String(t.description || '(vazio)').slice(0, 60),
            afterPreview: adapted.slice(0, 60),
          });
        }
      }
      return {
        targetGroupId: t.id,
        targetGroupName: t.name,
        changesCount: diffs.length,
        diffs,
      };
    });

    res.json({
      success: true,
      sourceGroupId,
      sourceGroupName: sourceGroup.name,
      sections,
      previews,
    });
  }

  public async listGroupPresets(req: Request, res: Response): Promise<void> {
    const rawGs = await tenantRepository.getGlobalSettingsJson(req.effectiveTenantId!).catch(() => '{}');
    let gs: any = {};
    try {
      gs = rawGs ? JSON.parse(rawGs) : {};
    } catch {}
    const presets: SavedGroupPreset[] = Array.isArray(gs.savedGroupPresets) ? gs.savedGroupPresets : [];
    res.json({ success: true, presets });
  }

  public async createGroupPreset(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const sourceGroup = await groupsRepository.findGroupById(tenantId, String(req.body?.sourceGroupId || ''));
    if (!sourceGroup) throw new NotFoundError('Grupo de origem não encontrado para salvar o preset.');

    let sourceCfgRaw: any = {};
    try {
      sourceCfgRaw = JSON.parse(sourceGroup.config_json || '{}');
    } catch {}
    const sections = normalizeCopySections(req.body?.sections);
    const configPatch = pickGroupConfigSections(sourceCfgRaw, sections);

    const rawGs = await tenantRepository.getGlobalSettingsJson(tenantId).catch(() => '{}');
    let gs: any = {};
    try {
      gs = rawGs ? JSON.parse(rawGs) : {};
    } catch {}
    const existing: SavedGroupPreset[] = Array.isArray(gs.savedGroupPresets) ? gs.savedGroupPresets : [];

    const preset: SavedGroupPreset = {
      id: uuidv4(),
      name: String(req.body?.name || 'Preset Personalizado').trim(),
      description: String(req.body?.description || `Baseado em ${sourceGroup.name}`).trim(),
      sections,
      configPatch,
      createdAt: new Date().toISOString(),
    };

    gs.savedGroupPresets = [preset, ...existing].slice(0, 30);
    await tenantRepository.updateGlobalSettingsJson(tenantId, JSON.stringify(gs));

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'info',
      actorName: req.user!.username,
      title: `Preset reutilizável "${preset.name}" salvo a partir de "${sourceGroup.name}"`,
      actionTaken: 'group_preset_created',
      details: { presetId: preset.id, sections },
    });

    res.json({ success: true, preset, presets: gs.savedGroupPresets });
  }

  public async deleteGroupPreset(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const presetId = String(req.params.id);
    const rawGs = await tenantRepository.getGlobalSettingsJson(tenantId).catch(() => '{}');
    let gs: any = {};
    try {
      gs = rawGs ? JSON.parse(rawGs) : {};
    } catch {}
    const existing: SavedGroupPreset[] = Array.isArray(gs.savedGroupPresets) ? gs.savedGroupPresets : [];
    const next = existing.filter((p) => p.id !== presetId);
    if (next.length === existing.length) {
      throw new NotFoundError('Preset não encontrado.');
    }
    gs.savedGroupPresets = next;
    await tenantRepository.updateGlobalSettingsJson(tenantId, JSON.stringify(gs));
    res.json({ success: true, presets: next });
  }

  public async generateGroupImage(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const group = await groupsRepository.findGroupById(tenantId, String(req.params.id));
    if (!group) throw new NotFoundError('Grupo não encontrado.');

    const generated = await generateGroupCoverImage({
      tenantId,
      groupName: group.name,
      groupDescription: group.description || '',
      customPrompt: req.body?.customPrompt ? String(req.body.customPrompt) : undefined,
      visualStyle: (req.body?.visualStyle || 'executive_clean') as AiVisualStyle,
      imageEngine: (req.body?.imageEngine || 'auto_best') as AiImageEngine,
    });

    let appliedToWhatsApp = false;
    if (req.body?.applyToWhatsApp) {
      const conn = sessionManager.resolveSocketForGroup(tenantId, group.group_jid, group.assigned_instance_id || null);
      if (conn) {
        const cleanB64 = generated.dataUrl.replace(/^data:image\/[^;]+;base64,/i, '');
        const imgBuf = await sharp(Buffer.from(cleanB64, 'base64'))
          .rotate()
          .resize(640, 640, { fit: 'cover' })
          .jpeg({ quality: 90 })
          .toBuffer();
        await conn.sock.updateProfilePicture(group.group_jid, imgBuf);
        appliedToWhatsApp = true;
      }
    }

    await logService.record({
      tenantId,
      category: 'ai_decision',
      severity: 'action',
      groupJid: group.group_jid,
      groupName: group.name,
      actorName: req.user!.username,
      title: `Foto/Capa gerada para "${group.name}" (${generated.modelUsed})${appliedToWhatsApp ? ' e aplicada no WhatsApp' : ''}`,
      actionTaken: 'group_image_generated',
      details: { modelUsed: generated.modelUsed, styleUsed: generated.styleUsed, appliedToWhatsApp },
    });

    res.json({
      success: true,
      imageDataUrl: generated.dataUrl,
      source: generated.source,
      modelUsed: generated.modelUsed,
      styleUsed: generated.styleUsed,
      appliedToWhatsApp,
    });
  }

  public async generateGroupDescription(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const group = await groupsRepository.findGroupById(tenantId, String(req.params.id));
    if (!group) throw new NotFoundError('Grupo não encontrado.');

    let cfg: any = {};
    try {
      cfg = mergeGroupConfig(JSON.parse(group.config_json || '{}'));
    } catch {
      cfg = mergeGroupConfig({});
    }

    const generated = await fridayEngine.generateGroupDescription({
      tenantId,
      groupName: group.name,
      category: group.group_category || cfg.groupCategory,
      style: req.body?.style || 'acolhedor',
      extraContext: req.body?.extraContext || group.description || '',
      nightSchedule: cfg.nightModeEnabled ? `Fecha ${cfg.nightCloseTime} • Abre ${cfg.nightOpenTime}` : null,
      presentationMinutes: cfg.presentationEnabled ? Number(cfg.presentationMinutes || 120) : null,
      allowLinks: cfg.antiLinkMode === 'off',
      mode: req.body?.mode === 'local' ? 'local' : 'ai',
    });

    let appliedToWhatsApp = false;
    if (req.body?.applyToWhatsApp) {
      const conn = sessionManager.resolveSocketForGroup(tenantId, group.group_jid, group.assigned_instance_id || null);
      if (conn) {
        await conn.sock.groupUpdateDescription(group.group_jid, generated.description);
        await groupsRepository.updateGroupDescription(group.id, generated.description);
        appliedToWhatsApp = true;
      }
    }

    res.json({
      success: true,
      description: generated.description,
      source: generated.source,
      appliedToWhatsApp,
    });
  }

  public async listGroupReports(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const reports = await reportsService.listReports({
      tenantId,
      groupJid: req.query.groupJid ? String(req.query.groupJid) : undefined,
      status: (req.query.status as any) || 'ALL',
      limit: Number(req.query.limit || 80),
    });
    res.json({ success: true, reports });
  }

  public async resolveGroupReport(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const updated = await reportsService.resolveReport({
      tenantId,
      codeOrId: String(req.params.id),
      status: req.body?.status === 'DISMISSED' ? 'DISMISSED' : 'RESOLVED',
      resolvedBy: req.user!.username || 'Admin',
      resolutionNote: req.body?.resolutionNote || null,
    });
    if (!updated) throw new NotFoundError('Denúncia/ticket não encontrada.');
    res.json({ success: true, report: updated });
  }

  public async previewWelcomeCard(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const groupId = String(req.params.id);
    const group = await groupsRepository.findGroupById(tenantId, groupId);
    if (!group) throw new NotFoundError('Grupo não encontrado.');

    let cfg = mergeGroupConfig({});
    try {
      cfg = mergeGroupConfig(JSON.parse(group.config_json || '{}'));
    } catch {}

    const mode = (req.body?.mode || 'welcome') as 'welcome' | 'goodbye' | 'presentation';
    const theme = (req.body?.theme || cfg.welcomeCard?.theme || 'emerald') as
      | 'emerald'
      | 'cyber'
      | 'gold'
      | 'arcane'
      | 'minimal';
    const memberName = String(req.body?.memberName || 'Mariana Silva').trim();
    const customBgUrl =
      req.body?.customBgUrl !== undefined ? req.body.customBgUrl : cfg.welcomeCard?.customBgUrl || null;

    // Tenta carregar foto real do grupo no WhatsApp para prévia fiel
    let groupAvatarBuffer: Buffer | null = null;
    try {
      const conn = sessionManager.resolveSocketForGroup(tenantId, group.group_jid, group.assigned_instance_id || null);
      if (conn?.sock) {
        groupAvatarBuffer = await mediaStickerToolsService.fetchProfilePictureBuffer(conn.sock, group.group_jid);
      }
    } catch {}

    const pngBuf =
      mode === 'presentation'
        ? await mediaStickerToolsService.generatePresentationApprovedCardPng({
            memberName,
            groupName: group.name,
            presentationText:
              String(req.body?.presentationText || '').trim() ||
              'Olá pessoal! Me chamo Mariana, tenho 28 anos, moro em Niterói - RJ e entrei no grupo para trocar conhecimento e aprender com vocês!',
            participantsCount: Math.max(12, Number(group.participants_count || 48)),
            theme,
            groupAvatarBuffer,
            customBgUrl,
          })
        : await mediaStickerToolsService.generateWelcomeCardPng({
            mode,
            memberName,
            groupName: group.name,
            participantsCount: Math.max(12, Number(group.participants_count || 48)),
            theme,
            titleText: req.body?.titleText ?? cfg.welcomeCard?.titleText,
            subtitleText:
              mode === 'goodbye'
                ? (req.body?.goodbyeText ?? cfg.welcomeCard?.goodbyeText)
                : (req.body?.subtitleText ?? cfg.welcomeCard?.subtitleText),
            groupAvatarBuffer,
            customBgUrl,
            presentationMinutes: cfg.presentationEnabled ? cfg.presentationMinutes : null,
          });

    res.json({
      success: true,
      mode,
      dataUrl: `data:image/png;base64,${pngBuf.toString('base64')}`,
    });
  }
}

export const groupsController = new GroupsController();
