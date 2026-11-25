import { automationRepository } from '../../repositories/automationRepository.js';
import type { UpcomingGroupEvent } from '../../types/index.js';
import { logService } from '../audit/logService.js';
import { realtimeHub } from '../audit/realtimeHub.js';
import { tenantService } from '../tenantService.js';
import {
  formatMentionTag,
  getGroupAdminJids,
  getGroupRecord,
  type GroupRecord,
  mergeGroupConfig,
  notifyCommunityStaff,
  notifyStaffMovement,
  renderGroupTemplate,
  rotateGroupInviteLink,
} from './groupHelper.js';
import { automationExtrasService } from './automationExtrasService.js';
import { jidResolver } from './jidResolver.js';
import { moderationEngine } from './moderationEngine.js';
import { botSafetyGuardService } from './botSafetyGuardService.js';
import { emojiGoldService } from './emojiGoldService.js';
import { postSchedulerService } from '../posts/postSchedulerService.js';
import { sendQueue } from './sendQueue.js';
import { studyDebateService } from './studyDebateService.js';

export type ResolveGroupSocketFn = (
  tenantId: string,
  groupJid: string,
  preferredInstanceId?: string | null
) => { instanceId: string; sock: any } | null;

class GroupScheduler {
  private timer: NodeJS.Timeout | null = null;
  private isTicking = false;
  private resolveSocket: ResolveGroupSocketFn | null = null;
  private reconcileJoinRequestsFn: (() => Promise<void>) | null = null;
  private readonly nightPreWarningSentDate = new Map<string, string>();
  private readonly dailySummarySentDate = new Map<string, string>();
  private readonly inactivityCheckedDate = new Map<string, string>();

  public start(
    resolveSocketFn: ResolveGroupSocketFn,
    reconcileJoinRequestsFn?: () => Promise<void>
  ): void {
    this.resolveSocket = resolveSocketFn;
    if (reconcileJoinRequestsFn) {
      this.reconcileJoinRequestsFn = reconcileJoinRequestsFn;
    }
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.tick().catch((err) => {
        console.error('[GroupScheduler] Erro no ciclo:', err?.message || err);
      });
    }, 30000);
    console.log('[GroupScheduler] Watchdog de Modo Noturno, Aprovações e Apresentacoes iniciado (ciclo 30s).');
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async tick(): Promise<void> {
    if (this.isTicking ||!this.resolveSocket) return;
    this.isTicking = true;
    try {
      await this.processNightMode();
      await this.processDailySummaries();
      await this.processInactivityChecks();
      await this.processPresentations();
      await this.processScheduledMessages();
      await this.processScheduledInviteRotations();
      await emojiGoldService.tickGroups(this.resolveSocket).catch(() => {});
      await studyDebateService.tickScheduledStudies(this.resolveSocket).catch(() => {});
      await postSchedulerService.tick().catch(() => {});
      if (this.reconcileJoinRequestsFn) {
        await this.reconcileJoinRequestsFn().catch(() => {});
      }
    } finally {
      this.isTicking = false;
    }
  }

  private isTimeInClosedWindow(nowTime: string, closeTime: string, openTime: string): boolean {
    const toMins = (hhmm: string) => {
      const [h, m] = (hhmm || '00:00').split(':').map(Number);
      return (h || 0) * 60 + (m || 0);
    };
    const now = toMins(nowTime);
    const close = toMins(closeTime);
    const open = toMins(openTime);
    if (close === open) return false;
    if (close > open) {
      // Janela noturna atravessa meia-noite (ex: 23:00 -> 07:00)
      return now >= close || now < open;
    }
    // Janela no mesmo dia (ex: 12:00 -> 14:00)
    return now >= close && now < open;
  }

  private getCurrentTimeInZone(timezone: string): string {
    try {
      const parts = new Intl.DateTimeFormat('pt-BR', {
        timeZone: timezone || 'America/Sao_Paulo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(new Date());
      const hh = parts.find((p) => p.type === 'hour')?.value || '00';
      const mm = parts.find((p) => p.type === 'minute')?.value || '00';
      return `${hh === '24' ? '00' : hh}:${mm}`;
    } catch {
      const d = new Date();
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
  }

  private async processNightMode(): Promise<void> {
    if (!this.resolveSocket) return;
    const rows = await automationRepository.listGroupsWithBotAdmin();

    const tenantStatusCache = new Map<string, boolean>();

    for (const row of rows) {
      let cfgRaw: any = {};
      try {
        cfgRaw = JSON.parse(row.config_json || '{}');
      } catch {}
      const cfg = mergeGroupConfig(cfgRaw);
      if (!cfg.botEnabled ||!cfg.nightModeEnabled) continue;

      let opAllowed = tenantStatusCache.get(row.tenant_id);
      if (opAllowed === undefined) {
        const [op, globallyPaused] = await Promise.all([
          tenantService.isOperational(row.tenant_id),
          botSafetyGuardService.isGloballyPaused(row.tenant_id),
        ]);
        opAllowed = op.allowed && !globallyPaused;
        tenantStatusCache.set(row.tenant_id, opAllowed);
      }
      if (!opAllowed) continue;

      const nowHHMM = this.getCurrentTimeInZone(cfg.nightTimezone || 'America/Sao_Paulo');
      const shouldBeClosed = this.isTimeInClosedWindow(nowHHMM, cfg.nightCloseTime, cfg.nightOpenTime);
      const desiredState: 'closed' | 'open' = shouldBeClosed ? 'closed' : 'open';

      // Pré-aviso de fechamento noturno (ex: 10 min antes)
      const preWarnMins = Number(cfg.nightPreWarningMinutes || 0);
      if (!shouldBeClosed && preWarnMins > 0 && row.last_night_state !== 'closed') {
        const minsUntilClose = this.minutesUntilClockTime(nowHHMM, cfg.nightCloseTime);
        const clockInfo = this.getZoneClockInfo(cfg.nightTimezone || 'America/Sao_Paulo');
        const warnKey = `${row.tenant_id}:${row.group_jid}`;
        if (minsUntilClose > 0 && minsUntilClose <= preWarnMins && this.nightPreWarningSentDate.get(warnKey) !== clockInfo.dateStr) {
          this.nightPreWarningSentDate.set(warnKey, clockInfo.dateStr);
          const preConn = this.resolveSocket(row.tenant_id, row.group_jid, row.assigned_instance_id);
          if (preConn) {
            await sendQueue
              .sendHumanizedText(
                preConn.instanceId,
                preConn.sock,
                row.group_jid,
                `🌙 *Aviso de Modo Noturno:* O grupo *${row.name}* será fechado em cerca de *${minsUntilClose} min* (às *${cfg.nightCloseTime}*). Reabertura prevista às *${cfg.nightOpenTime}*.`,
                { simulateTyping: false }
              )
              .catch(() => {});
          }
        }
      }

      if (row.last_night_state === desiredState) continue;

      const conn = this.resolveSocket(row.tenant_id, row.group_jid, row.assigned_instance_id);
      if (!conn) continue;

      try {
        await conn.sock.groupSettingUpdate(
          row.group_jid,
          desiredState === 'closed' ? 'announcement' : 'not_announcement'
        );

        const template =
          desiredState === 'closed' ? cfg.templates.nightClosedMessage : cfg.templates.nightOpenedMessage;
        const msgText = renderGroupTemplate(template, {
          groupName: row.name,
          communityName: row.community_name || row.name,
          openTime: cfg.nightOpenTime,
          closeTime: cfg.nightCloseTime,
        });

        if (msgText.trim()) {
          await sendQueue.sendHumanizedText(conn.instanceId, conn.sock, row.group_jid, msgText, {
            simulateTyping: true,
          });
        }

        await automationRepository.updateGroupNightState(row.id, desiredState);

        await logService.record({
          tenantId: row.tenant_id,
          instanceId: conn.instanceId,
          category: 'group_schedule',
          severity: 'action',
          groupJid: row.group_jid,
          groupName: row.name,
          title:
            desiredState === 'closed'
              ? `Modo Noturno: Grupo ${row.name} fechado (${nowHHMM})`
              : `Modo Noturno: Grupo ${row.name} reaberto (${nowHHMM})`,
          actionTaken: desiredState === 'closed' ? 'group_closed_night' : 'group_opened_morning',
          details: {
            previousState: row.last_night_state,
            newState: desiredState,
            closeTime: cfg.nightCloseTime,
            openTime: cfg.nightOpenTime,
            timezone: cfg.nightTimezone,
            evaluatedTime: nowHHMM,
          },
        });

        const tenantData = await tenantService.getById(row.tenant_id).catch(() => null);
        const grpRec = this.rowToGroupRecord(row, cfg);
        await notifyStaffMovement({
          tenantId: row.tenant_id,
          instanceId: conn.instanceId,
          sock: conn.sock,
          group: grpRec,
          globalAdminGroupJid: tenantData?.tenant.globalSettings.globalAdminGroupJid || null,
          category: 'admin_action',
          actionTitle: desiredState === 'closed' ? 'Modo Noturno — Grupo Fechado' : 'Modo Noturno — Grupo Reaberto',
          actorName: 'Agendador Automático',
          details:
            desiredState === 'closed'
              ? `Grupo fechado automaticamente às ${nowHHMM}. Reabertura prevista: ${cfg.nightOpenTime}.`
              : `Grupo reaberto automaticamente às ${nowHHMM}. Próximo fechamento: ${cfg.nightCloseTime}.`,
        }).catch(() => {});
      } catch (err: any) {
        await logService.record(
          {
            tenantId: row.tenant_id,
            instanceId: conn.instanceId,
            category: 'group_schedule',
            severity: 'error',
            groupJid: row.group_jid,
            groupName: row.name,
            title: `Falha ao alterar estado noturno de ${row.name}`,
            actionTaken: 'night_mode_error',
            details: { desiredState, error: err?.message || String(err) },
          },
          { dedupeSeconds: 300 }
        );
      }
    }
  }

  private rowToGroupRecord(row: any, cfg: ReturnType<typeof mergeGroupConfig>): GroupRecord {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      groupJid: row.group_jid,
      communityId: row.community_id || null,
      communityName: row.community_name || null,
      adminGroupJid: row.admin_group_jid_override || row.community_admin_group_jid || null,
      name: row.name || row.group_jid,
      description: row.description || '',
      participantsCount: Number(row.participants_count || 0),
      assignedInstanceId: row.assigned_instance_id || null,
      botIsAdmin: Boolean(row.bot_is_admin),
      inviteUrl: row.invite_url || null,
      config: cfg,
      lastNightState: row.last_night_state || null,
    };
  }

  public async processDailySummaries(): Promise<void> {
    if (!this.resolveSocket) return;
    const rows = await automationRepository.listAllActiveGroupsForScheduler().catch(() => []);
    const tenantStatusCache = new Map<string, boolean>();

    for (const row of rows) {
      let cfgRaw: any = {};
      try {
        cfgRaw = JSON.parse(row.config_json || '{}');
      } catch {}
      const cfg = mergeGroupConfig(cfgRaw);
      if (!cfg.botEnabled || !cfg.dailySummary?.enabled || !cfg.dailySummary.sendTime) continue;

      let opAllowed = tenantStatusCache.get(row.tenant_id);
      if (opAllowed === undefined) {
        const [op, globallyPaused] = await Promise.all([
          tenantService.isOperational(row.tenant_id),
          botSafetyGuardService.isGloballyPaused(row.tenant_id),
        ]);
        opAllowed = op.allowed && !globallyPaused;
        tenantStatusCache.set(row.tenant_id, opAllowed);
      }
      if (!opAllowed) continue;

      const clockInfo = this.getZoneClockInfo(cfg.nightTimezone || 'America/Sao_Paulo');
      const sumKey = `${row.tenant_id}:${row.group_jid}`;
      if (clockInfo.hhmm !== cfg.dailySummary.sendTime) continue;
      if (this.dailySummarySentDate.get(sumKey) === clockInfo.dateStr) continue;

      const recentMsgs = await automationRepository
        .countRecentGroupMessages(row.tenant_id, row.group_jid, 24)
        .catch(() => 0);
      const minRequired = Math.max(0, Number(cfg.dailySummary.minMessages || 0));
      if (minRequired > 0 && recentMsgs < minRequired) {
        this.dailySummarySentDate.set(sumKey, clockInfo.dateStr);
        continue;
      }

      const sumConn = this.resolveSocket(row.tenant_id, row.group_jid, row.assigned_instance_id);
      if (!sumConn) continue;

      this.dailySummarySentDate.set(sumKey, clockInfo.dateStr);
      const summaryLines = [
        `📊 *RESUMO DIÁRIO — ${row.name}*`,
        `📅 Data: ${clockInfo.dateStr.split('-').reverse().join('/')}`,
        `👥 Participantes monitorados: *${Number(row.participants_count || 0)}*`,
        `💬 Mensagens registradas (24h): *${recentMsgs}*`,
        cfg.antiLinkMode !== 'off' ? `🛡️ Blindagem Anti-Link ativa (${cfg.antiLinkMode})` : '',
        cfg.nightModeEnabled ? `🌙 Modo Noturno: fecha ${cfg.nightCloseTime} • abre ${cfg.nightOpenTime}` : '',
        `\n💡 Digite \`!menu\` para abrir o Mini-App interativo ou \`!top\` para conferir o ranking de engajamento.`,
      ]
        .filter(Boolean)
        .join('\n');

      await sendQueue
        .sendHumanizedText(sumConn.instanceId, sumConn.sock, row.group_jid, summaryLines, { simulateTyping: false })
        .catch(() => {});

      await logService
        .record({
          tenantId: row.tenant_id,
          instanceId: sumConn.instanceId,
          category: 'group_schedule',
          severity: 'info',
          groupJid: row.group_jid,
          groupName: row.name,
          title: `Resumo Diário enviado em ${row.name} (${recentMsgs} msgs/24h)`,
          actionTaken: 'daily_summary_sent',
          details: { recentMsgs, sendTime: cfg.dailySummary.sendTime },
        })
        .catch(() => {});
    }
  }

  public async processInactivityChecks(): Promise<void> {
    if (!this.resolveSocket) return;
    const rows = await automationRepository.listAllActiveGroupsForScheduler().catch(() => []);
    const tenantStatusCache = new Map<string, boolean>();

    for (const row of rows) {
      let cfgRaw: any = {};
      try {
        cfgRaw = JSON.parse(row.config_json || '{}');
      } catch {}
      const cfg = mergeGroupConfig(cfgRaw);
      if (!cfg.botEnabled || !cfg.inactivity?.enabled) continue;

      const clockInfo = this.getZoneClockInfo(cfg.nightTimezone || 'America/Sao_Paulo');
      // Roda a varredura de inatividade 1x por dia na janela das 10:00 (horário do grupo)
      if (clockInfo.hhmm !== '10:00') continue;
      const checkKey = `${row.tenant_id}:${row.group_jid}`;
      if (this.inactivityCheckedDate.get(checkKey) === clockInfo.dateStr) continue;

      let opAllowed = tenantStatusCache.get(row.tenant_id);
      if (opAllowed === undefined) {
        const [op, globallyPaused] = await Promise.all([
          tenantService.isOperational(row.tenant_id),
          botSafetyGuardService.isGloballyPaused(row.tenant_id),
        ]);
        opAllowed = op.allowed && !globallyPaused;
        tenantStatusCache.set(row.tenant_id, opAllowed);
      }
      if (!opAllowed) continue;

      const conn = this.resolveSocket(row.tenant_id, row.group_jid, row.assigned_instance_id);
      if (!conn) continue;

      this.inactivityCheckedDate.set(checkKey, clockInfo.dateStr);
      const days = Math.max(1, Number(cfg.inactivity.daysThreshold || 15));
      const minMsgs = Math.max(0, Number(cfg.inactivity.minMessages || 5));
      const inactive = await automationExtrasService
        .listInactiveMembers(row.tenant_id, row.group_jid, days, minMsgs)
        .catch(() => []);
      if (!inactive.length) continue;

      const adminJids = new Set(await getGroupAdminJids(conn.sock, row.group_jid).catch(() => []));
      const eligible = inactive.filter((m) => !adminJids.has(String(m.memberJid || '')));
      if (!eligible.length) continue;

      const grpRec = this.rowToGroupRecord(row, cfg);
      const tenantData = await tenantService.getById(row.tenant_id).catch(() => null);
      const globalAdminGroupJid = tenantData?.tenant.globalSettings.globalAdminGroupJid || null;

      if (cfg.inactivity.autoKick && grpRec.botIsAdmin) {
        const batch = eligible.slice(0, 5);
        let kickedCount = 0;
        for (const m of batch) {
          const ok = await moderationEngine.kickMemberSafely(conn.sock, row.group_jid, m.memberJid);
          if (ok) kickedCount++;
        }
        if (kickedCount > 0) {
          await logService
            .record({
              tenantId: row.tenant_id,
              instanceId: conn.instanceId,
              category: 'moderation',
              severity: 'action',
              groupJid: row.group_jid,
              groupName: row.name,
              title: `Limpeza de Inativos em ${row.name}: ${kickedCount} membro(s) removido(s)`,
              actionTaken: 'inactivity_auto_kicked',
              details: { days, minMsgs, kickedCount, totalEligible: eligible.length },
            })
            .catch(() => {});
          await notifyStaffMovement({
            tenantId: row.tenant_id,
            instanceId: conn.instanceId,
            sock: conn.sock,
            group: grpRec,
            globalAdminGroupJid,
            category: 'admin_action',
            actionTitle: 'Limpeza Automática de Inativos',
            actorName: 'Agendador de Inatividade',
            details: `${kickedCount} membro(s) inativo(s) há ${days}+ dias (<${minMsgs} msgs) foram removidos automaticamente.`,
          }).catch(() => {});
        }
      } else {
        await notifyStaffMovement({
          tenantId: row.tenant_id,
          instanceId: conn.instanceId,
          sock: conn.sock,
          group: grpRec,
          globalAdminGroupJid,
          category: 'admin_action',
          actionTitle: 'Relatório de Membros Inativos',
          actorName: 'Detector de Inatividade',
          details: `Encontrados ${eligible.length} membro(s) inativo(s) há ${days}+ dias (<${minMsgs} msgs). Use !inativos no grupo para revisar.`,
        }).catch(() => {});
      }
    }
  }

  private async processPresentations(): Promise<void> {
    if (!this.resolveSocket) return;
    const pendingRows = await automationRepository.listPendingPresentationsWithDeadline(120);
    if (!pendingRows.length) return;

    const nowMs = Date.now();

    for (const member of pendingRows) {
      const [op, globallyPaused] = await Promise.all([
        tenantService.isOperational(member.tenant_id),
        botSafetyGuardService.isGloballyPaused(member.tenant_id),
      ]);
      if (!op.allowed || globallyPaused) continue;

      const group = await getGroupRecord(member.tenant_id, member.group_jid);
      if (!group ||!group.config.botEnabled ||!group.config.presentationEnabled) continue;

      const conn = this.resolveSocket(member.tenant_id, member.group_jid, group.assignedInstanceId);
      if (!conn) continue;

      const tenantData = await tenantService.getById(member.tenant_id);
      const globalAdminGroupJid = tenantData?.tenant.globalSettings.globalAdminGroupJid || null;

      const deadlineMs = new Date(member.deadline_at).getTime();
      const joinedMs = new Date(member.joined_at).getTime();
      const totalMinutes = Math.max(5, Math.round((deadlineMs - joinedMs) / 60000));
      const remainingMinutes = Math.round((deadlineMs - nowMs) / 60000);

      // 1. Venceu o prazo!
      if (nowMs >= deadlineMs) {
        const action = group.config.presentationActionOnExpire || 'kick';
        if (action === 'kick') {
          const kicked = await moderationEngine.kickMemberSafely(conn.sock, group.groupJid, member.member_jid);
          await automationRepository.updateMemberPresentationStatus(member.id, 'EXPIRED_REMOVED');
          if (kicked) {
            const mentionTag = formatMentionTag(member.member_jid, member.member_name || 'Membro');
            const removedMsg = renderGroupTemplate(group.config.templates.presentationRemoved, {
              mentionTag,
              senderJid: member.member_jid,
              name: member.member_name || member.member_phone || 'Membro',
              groupJid: group.groupJid,
              groupName: group.name,
              communityName: group.communityName || group.name,
              totalMinutes,
              remainingMinutes: 0,
              participantsCount: group.participantsCount,
              timezone: group.config.nightTimezone || 'America/Sao_Paulo',
            });
            if (removedMsg.trim()) {
              await sendQueue.sendHumanizedText(conn.instanceId, conn.sock, group.groupJid, removedMsg, {
                mentions: [member.member_jid],
                groupName: group.name,
                communityName: group.communityName,
                simulateTyping: true,
              });
            }
          }
          await logService.record({
            tenantId: member.tenant_id,
            instanceId: conn.instanceId,
            category: 'presentation',
            severity: 'warn',
            groupJid: group.groupJid,
            groupName: group.name,
            targetJid: member.member_jid,
            targetName: member.member_name || member.member_phone,
            title: `Prazo expirado: ${member.member_name || member.member_phone} ${kicked ? 'removido(a)' : 'tentativa de remoção falhou'}`,
            actionTaken: kicked ? 'expired_kicked' : 'expired_kick_failed',
            details: { deadlineAt: member.deadline_at, pvWarningSentAt: member.pv_warning_sent_at },
          });
        } else if (action === 'on_hold') {
          await automationRepository.updateMemberPresentationStatus(member.id, 'ON_HOLD');
          await notifyCommunityStaff({
            tenantId: member.tenant_id,
            instanceId: conn.instanceId,
            sock: conn.sock,
            group,
            globalAdminGroupJid,
            text: `[ESPERA] *Apresentação colocada em Espera*\nGrupo: *${group.name}*\nMembro: ${member.member_name || member.member_phone || member.member_jid}\nStatus atualizado para ON_HOLD para decisão manual no Controle de Moderação.`,
          });
        } else {
          await automationRepository.updateMemberPresentationStatus(member.id, 'EXPIRED_WARNED');
          await notifyCommunityStaff({
            tenantId: member.tenant_id,
            instanceId: conn.instanceId,
            sock: conn.sock,
            group,
            globalAdminGroupJid,
            text: `[PRAZO] *Prazo de Apresentação Vencido*\nGrupo: *${group.name}*\nMembro: ${member.member_name || member.member_phone || member.member_jid}\nAção configurada: Apenas notificar Staff (não expulsar).`,
          });
          await logService.record({
            tenantId: member.tenant_id,
            instanceId: conn.instanceId,
            category: 'presentation',
            severity: 'info',
            groupJid: group.groupJid,
            groupName: group.name,
            targetJid: member.member_jid,
            targetName: member.member_name || member.member_phone,
            title: `Prazo expirado sem expulsão em ${group.name}`,
            actionTaken: 'expired_staff_notified',
          });
        }
        continue;
      }

      // 2. Aviso no PV (ex: 60 min / 1h antes de vencer)
      const pvWarnMins = group.config.pvWarningMinutesBefore || 60;
      if (group.config.pvWarningEnabled &&!member.pv_warning_sent_at && remainingMinutes <= pvWarnMins) {
        const resolved = await jidResolver.resolve(member.tenant_id, member.member_jid);
        const pvTarget = resolved.pvTargetJid;
        const pvText = renderGroupTemplate(group.config.templates.pvWarningBeforeKick, {
          name: member.member_name || resolved.pushName || 'Membro',
          groupName: group.name,
          communityName: group.communityName || group.name,
          totalMinutes,
          remainingMinutes: Math.max(1, remainingMinutes),
        });

        let sent = false;
        if (pvTarget) {
          try {
            await sendQueue.sendHumanizedText(conn.instanceId, conn.sock, pvTarget, pvText, {
              simulateTyping: true,
            });
            sent = true;
          } catch {}
        }

        await automationRepository.markMemberPvWarningSent(member.id);
        await logService.record({
          tenantId: member.tenant_id,
          instanceId: conn.instanceId,
          category: 'presentation',
          severity: sent ? 'info' : 'warn',
          groupJid: group.groupJid,
          groupName: group.name,
          targetJid: member.member_jid,
          targetName: member.member_name || member.member_phone,
          title: sent
            ? `Aviso no PV (1h antes) enviado para ${member.member_name || member.member_phone || member.member_jid}`
            : `Falha ao enviar aviso no PV para ${member.member_jid}`,
          actionTaken: sent ? 'pv_warning_sent' : 'pv_warning_failed',
          details: { pvTarget, remainingMinutes, messageSent: pvText },
        });
        continue;
      }

      // 3. Lembrete opcional no grupo na metade do prazo
      if (group.config.midwayReminderEnabled &&!member.midway_reminder_sent_at && remainingMinutes <= totalMinutes / 2) {
        const mentionTag = `@${member.member_jid.split('@')[0].split(':')[0]}`;
        const midwayText = renderGroupTemplate(group.config.templates.midwayReminder, {
          mentionTag,
          name: member.member_name || 'Membro',
          groupName: group.name,
          communityName: group.communityName || group.name,
          totalMinutes,
          remainingMinutes: Math.max(1, remainingMinutes),
        });
        await automationRepository.markMemberMidwayReminderSent(member.id);
        await sendQueue.sendHumanizedText(conn.instanceId, conn.sock, group.groupJid, midwayText, {
          mentions: [member.member_jid],
          simulateTyping: true,
        });
      }
    }
  }

  private getZoneClockInfo(timezone: string): { hhmm: string; dateStr: string; weekday: number } {
    try {
      const tz = timezone || 'America/Sao_Paulo';
      const now = new Date();
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        weekday: 'short',
        hour12: false,
      }).formatToParts(now);
      const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
      const hh = get('hour') === '24' ? '00' : get('hour').padStart(2, '0');
      const mm = get('minute').padStart(2, '0');
      const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
      return {
        hhmm: `${hh}:${mm}`,
        dateStr: `${get('year')}-${get('month')}-${get('day')}`,
        weekday: weekdayMap[get('weekday')] ?? now.getDay(),
      };
    } catch {
      const d = new Date();
      return {
        hhmm: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
        dateStr: d.toISOString().slice(0, 10),
        weekday: d.getDay(),
      };
    }
  }

  private async processScheduledMessages(): Promise<void> {
    if (!this.resolveSocket) return;
    const rows = await automationRepository.listActiveScheduledMessagesWithGroup().catch(() => []);

    for (const row of rows) {
      const [allowed, globallyPaused] = await Promise.all([
        tenantService.isOperational(row.tenant_id),
        botSafetyGuardService.isGloballyPaused(row.tenant_id),
      ]);
      if (!allowed.allowed || globallyPaused) continue;

      const clock = this.getZoneClockInfo(row.timezone || 'America/Sao_Paulo');
      if (row.last_sent_date === clock.dateStr) continue;
      if (row.schedule_time !== clock.hhmm) continue;

      let weekdays: number[] = [0, 1, 2, 3, 4, 5, 6];
      try {
        const parsed = JSON.parse(row.weekdays_json || '[]');
        if (Array.isArray(parsed) && parsed.length > 0) weekdays = parsed.map(Number);
      } catch {}
      if (!weekdays.includes(clock.weekday)) continue;

      const conn = this.resolveSocket(
        row.tenant_id,
        row.group_jid,
        row.instance_id || row.assigned_instance_id
      );
      if (!conn) continue;

      // Marca imediatamente para evitar disparo duplicado em paralelo
      await automationRepository.markScheduledMessageSent(row.id, clock.dateStr);

      try {
        const renderedScheduledText = renderGroupTemplate(String(row.message_text || row.title), {
          groupJid: row.group_jid,
          groupName: row.group_name || 'Grupo',
          communityName: row.group_name || 'Comunidade',
          timezone: row.timezone || 'America/Sao_Paulo',
        });
        if (row.message_type === 'poll') {
          let options: string[] = [];
          try {
            options = JSON.parse(row.poll_options_json || '[]').map(String).filter(Boolean);
          } catch {}
          if (options.length >= 2) {
            await conn.sock.sendMessage(row.group_jid, {
              poll: {
                name: renderedScheduledText,
                values: options.slice(0, 12),
                selectableCount: Math.max(1, Math.min(options.length, Number(row.poll_selectable_count || 1))),
              },
            });
          }
        } else {
          await sendQueue.sendHumanizedText(conn.instanceId, conn.sock, row.group_jid, renderedScheduledText, {
            groupName: row.group_name || undefined,
            timezone: row.timezone || 'America/Sao_Paulo',
            simulateTyping: true,
          });
        }

        await logService.record({
          tenantId: row.tenant_id,
          instanceId: conn.instanceId,
          category: 'group_schedule',
          severity: 'info',
          groupJid: row.group_jid,
          groupName: row.group_name || row.group_jid,
          title: `Envio programado "${row.title}" (${row.message_type === 'poll' ? 'Enquete' : 'Mensagem'})`,
          actionTaken: 'scheduled_message_sent',
        });
        realtimeHub.emit(row.tenant_id, 'groups_synced', { reason: 'scheduled_sent' });
      } catch (err: any) {
        await logService.record({
          tenantId: row.tenant_id,
          instanceId: conn.instanceId,
          category: 'group_schedule',
          severity: 'warn',
          groupJid: row.group_jid,
          title: `Falha no envio programado "${row.title}"`,
          actionTaken: 'scheduled_message_failed',
          details: { error: err?.message },
        });
      }
    }
  }

  private async processScheduledInviteRotations(): Promise<void> {
    if (!this.resolveSocket) return;
    const dueGroups = await automationRepository.listDueInviteRotationGroups(15).catch(() => []);

    for (const row of dueGroups) {
      const [op, globallyPaused] = await Promise.all([
        tenantService.isOperational(row.tenant_id),
        botSafetyGuardService.isGloballyPaused(row.tenant_id),
      ]);
      if (!op.allowed || globallyPaused) continue;

      const conn = this.resolveSocket(row.tenant_id, row.group_jid, row.assigned_instance_id);
      if (!conn) continue;

      const tenantData = await tenantService.getById(row.tenant_id).catch(() => null);
      const globalAdminGroupJid = tenantData?.tenant.globalSettings.globalAdminGroupJid || null;

      const rotated = await rotateGroupInviteLink({
        tenantId: row.tenant_id,
        instanceId: conn.instanceId,
        sock: conn.sock,
        groupJid: row.group_jid,
        groupName: row.name,
        globalAdminGroupJid,
        autoRotateHours: Number(row.invite_auto_rotate_hours || 0),
        reason: `Rotação automática agendada (${row.invite_auto_rotate_hours}h — 0 tokens)`,
        notifyStaff: true,
      });

      await logService.record({
        tenantId: row.tenant_id,
        instanceId: conn.instanceId,
        category: 'group_ops',
        severity: rotated.ok ? 'action' : 'warn',
        groupJid: row.group_jid,
        groupName: row.name,
        title: rotated.ok
          ? `Link de convite rotacionado automaticamente em "${row.name}" (0 tokens)`
          : `Falha ao rotacionar link agendado em "${row.name}"`,
        actionTaken: rotated.ok ? 'scheduled_link_rotated' : 'scheduled_link_rotate_failed',
        details: { inviteUrl: rotated.inviteUrl, error: rotated.error },
      });
    }
  }

  private minutesUntilClockTime(nowHHMM: string, targetHHMM: string): number {
    const [nh, nm] = (nowHHMM || '00:00').split(':').map(Number);
    const [th, tm] = (targetHHMM || '00:00').split(':').map(Number);
    const nowM = (nh || 0) * 60 + (nm || 0);
    const tgtM = (th || 0) * 60 + (tm || 0);
    const diff = (tgtM - nowM + 1440) % 1440;
    return diff === 0 ? 1440 : diff;
  }

  public async getUpcomingEvents(tenantId: string): Promise<UpcomingGroupEvent[]> {
    const events: UpcomingGroupEvent[] = [];
    const nowMs = Date.now();

    const { groups, pendingMembers, scheduled } = await automationRepository.getUpcomingEventsBundle(tenantId);

    for (const g of groups) {
      let raw: any = {};
      try {
        raw = JSON.parse(g.config_json || '{}');
      } catch {}
      const cfg = mergeGroupConfig(raw);
      if (!cfg.botEnabled || !cfg.nightModeEnabled) continue;

      const tz = cfg.nightTimezone || 'America/Sao_Paulo';
      const nowHHMM = this.getCurrentTimeInZone(tz);
      const isClosedNow = this.isTimeInClosedWindow(nowHHMM, cfg.nightCloseTime, cfg.nightOpenTime);

      const closeMins = this.minutesUntilClockTime(nowHHMM, cfg.nightCloseTime);
      const openMins = this.minutesUntilClockTime(nowHHMM, cfg.nightOpenTime);

      const nextType = isClosedNow ? 'night_open' : 'night_close';
      const nextTime = isClosedNow ? cfg.nightOpenTime : cfg.nightCloseTime;
      const minsUntil = isClosedNow ? openMins : closeMins;

      events.push({
        id: `night:${g.group_jid}:${nextType}`,
        eventType: nextType,
        groupJid: g.group_jid,
        groupName: String(g.name || g.group_jid),
        title: nextType === 'night_close' ? `Fechamento Noturno (${nextTime})` : `Reabertura Matinal (${nextTime})`,
        subtitle: `Modo Noturno (${tz})${g.bot_is_admin ? '' : ' • Aviso: Bot não é Admin'}`,
        timezone: tz,
        scheduledForIso: new Date(nowMs + minsUntil * 60_000).toISOString(),
        minutesUntil: minsUntil,
        severity: g.bot_is_admin ? 'action' : 'warn',
      });
    }

    for (const m of pendingMembers) {
      const deadlineMs = new Date(m.deadline_at).getTime();
      const minsUntil = Math.max(0, Math.round((deadlineMs - nowMs) / 60_000));
      let tz = 'America/Sao_Paulo';
      try {
        const parsed = JSON.parse(m.config_json || '{}');
        if (parsed?.nightTimezone) tz = String(parsed.nightTimezone);
      } catch {}

      events.push({
        id: `pres:${m.id}`,
        eventType: 'presentation_expire',
        groupJid: m.group_jid,
        groupName: String(m.group_name || m.group_jid),
        title: `Prazo de Apresentação: ${m.member_name || m.member_phone || 'Membro'}`,
        subtitle: minsUntil <= 15 ? 'Expirando em breve' : `Faltam ${minsUntil} min`,
        timezone: tz,
        scheduledForIso: new Date(deadlineMs).toISOString(),
        minutesUntil: minsUntil,
        severity: minsUntil <= 20 ? 'warn' : 'info',
      });
    }

    for (const sm of scheduled) {
      const tz = String(sm.timezone || 'America/Sao_Paulo');
      const clock = this.getZoneClockInfo(tz);
      const minsUntil = this.minutesUntilClockTime(clock.hhmm, String(sm.schedule_time || '09:00'));

      events.push({
        id: `sched:${sm.id}`,
        eventType: 'scheduled_message',
        groupJid: sm.group_jid,
        groupName: String(sm.group_name || sm.group_jid),
        title: `${sm.message_type === 'poll' ? 'Enquete' : 'Mensagem'} Programada: ${sm.title}`,
        subtitle: `Disparo às ${sm.schedule_time} (${tz})`,
        timezone: tz,
        scheduledForIso: new Date(nowMs + minsUntil * 60_000).toISOString(),
        minutesUntil: minsUntil,
        severity: 'info',
      });
    }

    return events.sort((a, b) => a.minutesUntil - b.minutesUntil).slice(0, 35);
  }
}

export const groupScheduler = new GroupScheduler();
