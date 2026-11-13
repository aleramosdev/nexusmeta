import { exec, query } from '../../../BD/connection.js';
import { logService } from '../audit/logService.js';
import { realtimeHub } from '../audit/realtimeHub.js';
import { tenantService } from '../tenantService.js';
import {
  getGroupRecord,
  mergeGroupConfig,
  notifyCommunityStaff,
  renderGroupTemplate,
} from './groupHelper.js';
import { jidResolver } from './jidResolver.js';
import { moderationEngine } from './moderationEngine.js';
import { sendQueue } from './sendQueue.js';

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
      await this.processPresentations();
      await this.processScheduledMessages();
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
    const rows = await query<any>(
      `SELECT g.*, c.name AS community_name
       FROM whatsapp_groups g
       LEFT JOIN communities c ON g.community_id = c.id
       WHERE g.bot_is_admin = TRUE`
    );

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
        const op = await tenantService.isOperational(row.tenant_id);
        opAllowed = op.allowed;
        tenantStatusCache.set(row.tenant_id, opAllowed);
      }
      if (!opAllowed) continue;

      const nowHHMM = this.getCurrentTimeInZone(cfg.nightTimezone || 'America/Sao_Paulo');
      const shouldBeClosed = this.isTimeInClosedWindow(nowHHMM, cfg.nightCloseTime, cfg.nightOpenTime);
      const desiredState: 'closed' | 'open' = shouldBeClosed ? 'closed' : 'open';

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

        await exec(
          `UPDATE whatsapp_groups SET last_night_state = ?, last_night_action_at = NOW() WHERE id = ?`,
          [desiredState, row.id]
        );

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

  private async processPresentations(): Promise<void> {
    if (!this.resolveSocket) return;
    const pendingRows = await query<any>(
      `SELECT * FROM community_members
       WHERE presentation_status = 'PENDING' AND deadline_at IS NOT NULL
       ORDER BY deadline_at ASC LIMIT 120`
    );
    if (!pendingRows.length) return;

    const nowMs = Date.now();

    for (const member of pendingRows) {
      const op = await tenantService.isOperational(member.tenant_id);
      if (!op.allowed) continue;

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
          await exec(`UPDATE community_members SET presentation_status = 'EXPIRED_REMOVED' WHERE id = ?`, [member.id]);
          if (kicked) {
            const removedMsg = renderGroupTemplate(group.config.templates.presentationRemoved, {
              name: member.member_name || member.member_phone || 'Membro',
              groupName: group.name,
              communityName: group.communityName || group.name,
            });
            if (removedMsg.trim()) {
              await sendQueue.sendHumanizedText(conn.instanceId, conn.sock, group.groupJid, removedMsg, {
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
        } else {
          await exec(`UPDATE community_members SET presentation_status = 'EXPIRED_WARNED' WHERE id = ?`, [member.id]);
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

        await exec(`UPDATE community_members SET pv_warning_sent_at = NOW() WHERE id = ?`, [member.id]);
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
        await exec(`UPDATE community_members SET midway_reminder_sent_at = NOW() WHERE id = ?`, [member.id]);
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
    const rows = await query<any>(
      `SELECT sm.*, g.name AS group_name, g.assigned_instance_id
       FROM scheduled_messages sm
       LEFT JOIN whatsapp_groups g ON g.tenant_id = sm.tenant_id AND g.group_jid = sm.group_jid
       WHERE sm.is_active = TRUE`
    ).catch(() => []);

    for (const row of rows) {
      const allowed = await tenantService.isOperational(row.tenant_id);
      if (!allowed.allowed) continue;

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
      await exec(
        `UPDATE scheduled_messages SET last_sent_date = ?, last_sent_at = NOW() WHERE id = ?`,
        [clock.dateStr, row.id]
      );

      try {
        if (row.message_type === 'poll') {
          let options: string[] = [];
          try {
            options = JSON.parse(row.poll_options_json || '[]').map(String).filter(Boolean);
          } catch {}
          if (options.length >= 2) {
            await conn.sock.sendMessage(row.group_jid, {
              poll: {
                name: String(row.message_text || row.title),
                values: options.slice(0, 12),
                selectableCount: Math.max(1, Math.min(options.length, Number(row.poll_selectable_count || 1))),
              },
            });
          }
        } else {
          await sendQueue.sendHumanizedText(conn.instanceId, conn.sock, row.group_jid, String(row.message_text), {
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
}

export const groupScheduler = new GroupScheduler();
