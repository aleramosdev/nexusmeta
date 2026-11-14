import type { Request, Response } from 'express';
import { authRepository } from '../repositories/authRepository.js';
import { groupsRepository } from '../repositories/groupsRepository.js';
import { moderationRepository } from '../repositories/moderationRepository.js';
import { overviewRepository } from '../repositories/overviewRepository.js';
import { logService } from '../services/audit/logService.js';
import { universalHashService } from '../services/security/universalHashService.js';
import { tenantService } from '../services/tenantService.js';
import { mergeGroupConfig } from '../services/whatsapp/groupHelper.js';
import { sessionManager } from '../services/whatsapp/sessionManager.js';

class OverviewController {
  public async getSummary(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const userId = req.user!.userId;

    const [
      tenantBundle,
      userRow,
      instances,
      communities,
      groupRows,
      modStats,
      modEventsSummary,
      metrics,
      logsRes,
    ] = await Promise.all([
      tenantService.getById(tenantId),
      authRepository.findUserById(userId),
      sessionManager.listTenantInstances(tenantId),
      groupsRepository.listCommunities(tenantId),
      groupsRepository.listGroups(tenantId),
      universalHashService.getStats(tenantId),
      moderationRepository.listModerationEventsSummary(tenantId),
      overviewRepository.getTenantMetrics(tenantId, userId),
      logService.list({ tenantId, limit: 20, offset: 0 }),
    ]);

    const tenant = tenantBundle?.tenant;
    const plan = tenantBundle?.plan;

    const groups = groupRows.map((r) => {
      let parsed: any = {};
      try {
        parsed = JSON.parse(r.config_json || '{}');
      } catch {}
      return {
        id: r.id,
        groupJid: r.group_jid,
        name: r.name,
        communityId: r.community_id || null,
        communityName: r.community_name || null,
        botIsAdmin: Boolean(r.bot_is_admin),
        botRole: r.bot_role || (r.bot_is_admin ? 'ADMIN' : 'MEMBER'),
        isLocked: Boolean(r.is_locked),
        participantsCount: Number(r.participants_count || 0),
        adminsCount: Number(r.admins_count || 0),
        config: mergeGroupConfig(parsed),
      };
    });

    const connectedChips = instances.filter((i) => i.status === 'connected');
    const adminGroups = groups.filter((g) => g.botIsAdmin);
    const lockedGroups = groups.filter((g) => g.isLocked);
    const totalParticipants = groups.reduce((acc, g) => acc + g.participantsCount, 0);

    const protectionsBreakdown = {
      botEnabled: groups.filter((g) => g.config.botEnabled).length,
      presentationEnabled: groups.filter((g) => g.config.presentationEnabled).length,
      nightModeEnabled: groups.filter((g) => g.config.nightModeEnabled).length,
      aiEnabled: groups.filter((g) => g.config.aiEnabled).length,
      antiLinkEnabled: groups.filter((g) => g.config.antiLinkMode !== 'off').length,
      antiFloodEnabled: groups.filter((g) => g.config.antiFloodEnabled).length,
      antiRaidEnabled: groups.filter((g) => g.config.antiRaidEnabled).length,
      blockInternational: groups.filter((g) => g.config.blockInternationalNumbers).length,
      enforceBlacklist: groups.filter((g) => g.config.enforceGlobalBlacklist).length,
      x9Enabled: groups.filter((g) => g.config.x9?.enabled).length,
      economyEnabled: groups.filter((g) => g.config.economy?.enabled).length,
    };

    const presByStatus: Record<string, number> = {
      PENDING: 0,
      APPROVED: 0,
      EXEMPT: 0,
      EXPIRED_REMOVED: 0,
      EXPIRED_WARNED: 0,
    };
    for (const row of metrics.presentationCounts) {
      presByStatus[String(row.presentation_status)] = Number(row.cnt || 0);
    }

    const blByType: Record<string, number> = { PHONE: 0, DDI_BLOCK: 0, WHITELIST_EXCEPTION: 0 };
    for (const row of metrics.blacklistCounts) {
      blByType[String(row.entry_type)] = Number(row.cnt || 0);
    }

    const trialDaysLeft = tenant?.trialEndsAt
      ? Math.max(0, Math.ceil((new Date(tenant.trialEndsAt).getTime() - Date.now()) / 86400000))
      : null;

    const currentMonth = new Date().toISOString().slice(0, 7);
    const aiUsedThisMonth = tenant?.aiUsageMonth === currentMonth ? tenant.aiUsageCount : 0;

    const hasGeminiCredential = metrics.credentialsByProvider.some((c) => c.provider === 'gemini');
    const aiConfigured = Boolean(tenant?.hasCustomGeminiKey || hasGeminiCredential || plan?.allowGlobalAiKey);

    const alerts: Array<{
      id: string;
      severity: 'critical' | 'warn' | 'info';
      title: string;
      description: string;
      actionLabel: string;
      tab: string;
      subTab?: string;
      openSecurityModal?: boolean;
    }> = [];

    if (connectedChips.length === 0) {
      alerts.push({
        id: 'no-chip',
        severity: 'critical',
        title: 'Nenhum chip WhatsApp conectado',
        description: 'Conecte seu aparelho principal via QR Code ou Pairing para sincronizar grupos e ativar o bot.',
        actionLabel: 'Conectar Chip',
        tab: 'multichip',
      });
    }
    if (!tenant?.hasCustomGeminiKey && !hasGeminiCredential) {
      alerts.push({
        id: 'no-ai-key',
        severity: plan?.allowGlobalAiKey ? 'warn' : 'critical',
        title: 'Chave de IA própria (BYOK) não configurada',
        description: 'Cole sua chave gratuita ou paga do Google Gemini / OpenAI / Groq para liberar moderação inteligente e conversas.',
        actionLabel: 'Configurar IA',
        tab: 'ai',
      });
    }
    if (groups.length === 0) {
      alerts.push({
        id: 'no-groups',
        severity: 'warn',
        title: 'Nenhum grupo sincronizado ainda',
        description: 'Após conectar o chip, sincronize suas comunidades e grupos do WhatsApp para configurar regras e blindagem.',
        actionLabel: 'Sincronizar Grupos',
        tab: 'groups',
      });
    }
    if (modStats.pendingReviews > 0) {
      alerts.push({
        id: 'pending-reviews',
        severity: 'warn',
        title: `${modStats.pendingReviews} mídia(s)/figurinha(s) aguardando decisão manual`,
        description: 'Audite itens em dúvida na fila REV ou aprove/bloqueie diretamente pelo painel.',
        actionLabel: 'Revisar Agora',
        tab: 'reviews',
        subTab: 'reviews',
      });
    }
    if (presByStatus.PENDING > 0) {
      alerts.push({
        id: 'pending-presentations',
        severity: 'info',
        title: `${presByStatus.PENDING} membro(s) aguardando aprovação de apresentação`,
        description: 'Confira prazos ativos para evitar remoções automáticas indevidas ou dispense veteranos.',
        actionLabel: 'Ver Apresentações',
        tab: 'presentations',
      });
    }
    if (!userRow?.two_factor_enabled) {
      alerts.push({
        id: 'no-2fa',
        severity: 'info',
        title: 'Autenticação em 2 Etapas (2FA) desativada',
        description: 'Proteja o acesso administrativo ativando 2FA por e-mail ou aplicativo autenticador.',
        actionLabel: 'Ativar 2FA',
        tab: 'overview',
        openSecurityModal: true,
      });
    }
    if (tenant?.subscriptionStatus === 'TRIAL' && trialDaysLeft !== null && trialDaysLeft <= 3) {
      alerts.push({
        id: 'trial-expiring',
        severity: 'warn',
        title: `Período de teste expira em ${trialDaysLeft} dia(s)`,
        description: 'Escolha um plano via PIX ou cartão para manter os chips e proteções operando sem pausa.',
        actionLabel: 'Ver Planos',
        tab: 'billing',
      });
    }

    res.json({
      success: true,
      overview: {
        generatedAt: new Date().toISOString(),
        alerts,
        planUsage: {
          planName: plan?.name || 'NexusWA SaaS',
          subscriptionStatus: tenant?.subscriptionStatus || 'TRIAL',
          trialDaysLeft,
          currentPeriodEnd: tenant?.currentPeriodEnd || null,
          chips: { used: instances.length, connected: connectedChips.length, max: plan?.maxChips || 1 },
          groups: { used: groups.length, admin: adminGroups.length, locked: lockedGroups.length, max: plan?.maxGroups || 10 },
          communities: {
            used: communities.length,
            withStaff: communities.filter((c) => Boolean(c.admin_group_jid)).length,
            max: plan?.maxCommunities || 2,
          },
          ai: {
            used: aiUsedThisMonth,
            limit: plan?.aiMonthlyLimit || 500,
            byokConfigured: Boolean(tenant?.hasCustomGeminiKey || hasGeminiCredential),
            vaultProvidersCount: metrics.credentialsByProvider.length,
            aiName: tenant?.aiName || 'Gege',
            aiPersonality: tenant?.aiPersonality || 'culto_e_natural',
          },
        },
        instances: instances.map((i) => ({
          id: i.id,
          name: i.name,
          role: i.role,
          status: i.status,
          userPhone: i.userPhone,
          userName: i.userName,
          dailySentCount: i.dailySentCount || 0,
          dailyLimit: i.dailyLimit || 500,
          warmupEnabled: Boolean(i.warmupEnabled),
          autoFailover: Boolean(i.autoFailover),
          failoverPriority: i.failoverPriority || 1,
          error: i.error,
          lastConnectedAt: i.lastConnectedAt,
        })),
        communities: communities.map((c) => ({
          id: c.id,
          name: c.name,
          adminGroupName: c.admin_group_name || null,
          groupsCount: Number(c.groups_count || 0),
          adminGroupsCount: Number(c.admin_groups_count || 0),
          totalParticipants: Number(c.total_participants || 0),
        })),
        groupsSummary: {
          total: groups.length,
          adminCount: adminGroups.length,
          memberCount: Math.max(0, groups.length - adminGroups.length),
          lockedCount: lockedGroups.length,
          totalParticipants,
          protectionsBreakdown,
          topGroups: groups.slice(0, 8).map((g) => ({
            id: g.id,
            groupJid: g.groupJid,
            name: g.name,
            communityName: g.communityName,
            botIsAdmin: g.botIsAdmin,
            isLocked: g.isLocked,
            participantsCount: g.participantsCount,
            botEnabled: g.config.botEnabled,
            aiEnabled: g.config.aiEnabled,
            presentationEnabled: g.config.presentationEnabled,
            nightModeEnabled: g.config.nightModeEnabled,
            antiLinkActive: g.config.antiLinkMode !== 'off',
            x9Enabled: Boolean(g.config.x9?.enabled),
          })),
        },
        presentations: {
          pending: presByStatus.PENDING,
          approved: presByStatus.APPROVED,
          exempt: presByStatus.EXEMPT,
          removed: presByStatus.EXPIRED_REMOVED,
          warned: presByStatus.EXPIRED_WARNED,
          pendingPreview: metrics.pendingPresentationsPreview.map((m) => ({
            id: m.id,
            memberName: m.member_name || m.member_phone || 'Novo membro',
            memberPhone: m.member_phone || null,
            groupId: m.group_id || null,
            groupName: m.group_name || m.group_jid,
            deadlineAt: m.deadline_at ? new Date(m.deadline_at).toISOString() : null,
          })),
        },
        moderation: {
          ...modStats,
          activeMutes: modEventsSummary.activeMutes,
          activeStrikes: modEventsSummary.activeStrikes,
          recentEvents: modEventsSummary.events.slice(0, 8).map((ev) => ({
            id: ev.id,
            title: ev.title,
            category: ev.category,
            severity: ev.severity,
            groupName: ev.group_name || null,
            actionTaken: ev.action_taken || null,
            createdAt: ev.created_at,
          })),
        },
        blacklist: {
          localPhones: blByType.PHONE,
          localDdis: blByType.DDI_BLOCK,
          localWhitelist: blByType.WHITELIST_EXCEPTION,
          localTotal: blByType.PHONE + blByType.DDI_BLOCK + blByType.WHITELIST_EXCEPTION,
          universalBlacklist: modStats.universalBlacklistCount,
          universalWhitelist: modStats.universalWhitelistCount,
        },
        automation: {
          commandsTotal: metrics.commandsSummary.total,
          commandsEnabled: metrics.commandsSummary.enabled_count,
          commandsCustom: metrics.commandsSummary.custom_count,
          workflowsTotal: metrics.workflows.length,
          workflowsActive: metrics.workflows.filter((w) => Boolean(w.is_active)).length,
          workflowsExecutions: metrics.workflows.reduce((acc, w) => acc + Number(w.execution_count || 0), 0),
          workflowErrors7d: metrics.workflowErrors7d,
          workflowsPreview: metrics.workflows.slice(0, 5).map((w) => ({
            id: w.id,
            name: w.name,
            triggerType: w.trigger_type,
            isActive: Boolean(w.is_active),
            executionCount: Number(w.execution_count || 0),
          })),
          outboundWebhooksTotal: metrics.outboundWebhooks.total,
          outboundWebhooksActive: metrics.outboundWebhooks.active_count,
          outboundWebhookFailures: metrics.outboundWebhooks.total_failures,
          inboundWebhooksTotal: metrics.inboundWebhooks.total,
          inboundWebhooksActive: metrics.inboundWebhooks.active_count,
          inboundWebhookHits: metrics.inboundWebhooks.total_hits,
          scheduledMessagesTotal: metrics.scheduledMessages.length,
          scheduledMessagesActive: metrics.scheduledMessages.filter((s) => Boolean(s.is_active)).length,
          scheduledPreview: metrics.scheduledMessages.slice(0, 5).map((s) => ({
            id: s.id,
            title: s.title,
            groupId: s.group_id || null,
            groupName: s.group_name || s.group_jid,
            scheduleTime: s.schedule_time,
            messageType: s.message_type,
            isActive: Boolean(s.is_active),
          })),
        },
        securityAndApi: {
          twoFactorEnabled: Boolean(userRow?.two_factor_enabled),
          twoFactorMethod: userRow?.two_factor_method || 'email',
          alertsEnabled: Boolean(tenant?.alertsEnabled),
          alertWhatsappPhone: tenant?.alertWhatsappPhone || null,
          activeSessionsCount: metrics.activeSessionsCount,
          apiKeysCount: metrics.apiKeysCount,
          oauthClientsCount: metrics.oauthClientsCount,
          aiReady: aiConfigured,
        },
        billingSummary: {
          paymentsCount: metrics.paymentsSummary.total_count,
          totalApprovedBrl: metrics.paymentsSummary.total_approved_brl,
          lastPaidAt: metrics.paymentsSummary.last_paid_at,
        },
        recentLogs: logsRes.logs.slice(0, 15),
      },
    });
  }
}

export const overviewController = new OverviewController();
