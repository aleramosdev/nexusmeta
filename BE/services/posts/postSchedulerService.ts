import { mapPostListRow, postsRepository } from '../../repositories/postsRepository.js';
import type { PostListRecord, UpcomingPostSlot } from '../../types/index.js';
import { logService } from '../audit/logService.js';
import { tenantService } from '../tenantService.js';
import { botSafetyGuardService } from '../whatsapp/botSafetyGuardService.js';
import { sessionManager } from '../whatsapp/sessionManager.js';
import { postPublisherService } from './postPublisherService.js';

class PostSchedulerService {
  private readonly activeListExecutions = new Set<string>();

  public getZoneClock(timezone: string, date = new Date()): {
    hhmm: string;
    dateStr: string;
    weekday: number;
  } {
    try {
      const tz = timezone || 'America/Sao_Paulo';
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        weekday: 'short',
        hour12: false,
      }).formatToParts(date);
      const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
      const hh = get('hour') === '24' ? '00' : get('hour').padStart(2, '0');
      const mm = get('minute').padStart(2, '0');
      const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
      return {
        hhmm: `${hh}:${mm}`,
        dateStr: `${get('year')}-${get('month')}-${get('day')}`,
        weekday: weekdayMap[get('weekday')] ?? date.getDay(),
      };
    } catch {
      return {
        hhmm: `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`,
        dateStr: date.toISOString().slice(0, 10),
        weekday: date.getDay(),
      };
    }
  }

  private toMinutes(hhmm: string): number {
    const [h, m] = String(hhmm || '00:00').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  public isWithinActiveWindow(nowHHMM: string, startHHMM: string, endHHMM: string): boolean {
    const nowM = this.toMinutes(nowHHMM);
    const startM = this.toMinutes(startHHMM || '00:00');
    const endM = this.toMinutes(endHHMM || '23:59');
    if (startM === endM) return true;
    if (startM < endM) return nowM >= startM && nowM <= endM;
    return nowM >= startM || nowM <= endM;
  }

  public evaluateListDueState(list: PostListRecord, now = new Date()): {
    due: boolean;
    slotKey?: string;
  } {
    if (list.status !== 'active' || list.scheduleMode === 'manual_only') {
      return { due: false };
    }
    const nowMs = now.getTime();
    if (list.startsAt && new Date(list.startsAt).getTime() > nowMs) return { due: false };
    if (list.endsAt && new Date(list.endsAt).getTime() < nowMs) return { due: false };

    const clock = this.getZoneClock(list.timezone, now);
    if (list.weekdays.length > 0 && !list.weekdays.includes(clock.weekday)) {
      return { due: false };
    }

    if (list.scheduleMode === 'fixed_times') {
      const slotKey = `${clock.dateStr}_${clock.hhmm}`;
      if (list.lastRunSlotKey === slotKey) return { due: false };
      if (!list.scheduleTimes.includes(clock.hhmm)) return { due: false };
      return { due: true, slotKey };
    }

    if (list.scheduleMode === 'interval') {
      if (!this.isWithinActiveWindow(clock.hhmm, list.activeWindowStart, list.activeWindowEnd)) {
        return { due: false };
      }
      const nextDueMs = list.nextRunAt
        ? new Date(list.nextRunAt).getTime()
        : list.lastRunAt
        ? new Date(list.lastRunAt).getTime() + Math.max(5, list.intervalMinutes) * 60_000
        : nowMs;
      if (nowMs < nextDueMs) return { due: false };
      const slotKey = `${clock.dateStr}_${clock.hhmm}_int`;
      if (list.lastRunSlotKey === slotKey) return { due: false };
      return { due: true, slotKey };
    }

    return { due: false };
  }

  public async processScheduledCleanups(): Promise<void> {
    const due = await postsRepository.listDueCleanups(20);
    for (const row of due) {
      if (await botSafetyGuardService.isGloballyPaused(row.tenant_id)) continue;
      let msgKey: any = null;
      try {
        msgKey = JSON.parse(row.message_key_json || 'null');
      } catch {}
      if (!msgKey) {
        await postsRepository.markCleanupStatus(row.id, 'failed', 'Chave da mensagem inválida');
        continue;
      }

      const conn = sessionManager.resolveSocketForGroup(
        row.tenant_id,
        row.group_jid,
        row.instance_id || null,
        'auto_post'
      );
      if (!conn) continue;

      try {
        await conn.sock.sendMessage(row.group_jid, { delete: msgKey });
        await postsRepository.markCleanupStatus(row.id, 'deleted');
        await logService.record({
          tenantId: row.tenant_id,
          instanceId: conn.instanceId,
          category: 'auto_post',
          severity: 'info',
          groupJid: row.group_jid,
          title: `Auto-expiração: postagem removida do grupo após TTL programado`,
          actionTaken: 'post_ttl_auto_deleted',
          details: { listId: row.list_id, itemId: row.item_id },
        });
      } catch (err: any) {
        await postsRepository.markCleanupStatus(row.id, 'failed', err?.message || 'Erro ao apagar');
      }
    }
  }

  public async tick(): Promise<void> {
    await this.processScheduledCleanups().catch(() => {});

    const rows = await postsRepository.listActiveScheduledPostLists().catch(() => []);
    if (!rows.length) return;

    const tenantOpCache = new Map<string, boolean>();
    const now = new Date();

    for (const raw of rows) {
      const list = mapPostListRow(raw);
      if (this.activeListExecutions.has(list.id)) continue;

      if (list.endsAt && new Date(list.endsAt).getTime() < now.getTime()) {
        await postsRepository.markPostListCompleted(list.id).catch(() => {});
        continue;
      }

      const evalRes = this.evaluateListDueState(list, now);
      if (!evalRes.due || !evalRes.slotKey) continue;

      let opAllowed = tenantOpCache.get(list.tenantId);
      if (opAllowed === undefined) {
        const [op, globallyPaused] = await Promise.all([
          tenantService.isOperational(list.tenantId),
          botSafetyGuardService.isGloballyPaused(list.tenantId),
        ]);
        opAllowed = op.allowed && !globallyPaused;
        tenantOpCache.set(list.tenantId, opAllowed);
      }
      if (!opAllowed) continue;

      const nextIntervalAt =
        list.scheduleMode === 'interval'
          ? new Date(Date.now() + Math.max(5, list.intervalMinutes) * 60_000)
          : null;

      await postsRepository.updatePostListSlot(list.id, evalRes.slotKey, nextIntervalAt).catch(() => {});

      this.activeListExecutions.add(list.id);
      void postPublisherService
        .executeListRun(list.tenantId, list.id, { triggerType: 'scheduler', dryRun: false })
        .catch((err) => {
          console.error(`[PostScheduler] Falha ao executar lista "${list.name}":`, err?.message || err);
        })
        .finally(() => {
          this.activeListExecutions.delete(list.id);
        });
    }
  }

  private minutesUntilClock(nowHHMM: string, targetHHMM: string): number {
    const nowM = this.toMinutes(nowHHMM);
    const tgtM = this.toMinutes(targetHHMM);
    const diff = (tgtM - nowM + 1440) % 1440;
    return diff === 0 ? 1440 : diff;
  }

  public async getUpcomingSlots(tenantId: string): Promise<UpcomingPostSlot[]> {
    const lists = await postsRepository.listLists(tenantId);
    const slots: UpcomingPostSlot[] = [];
    const nowMs = Date.now();

    for (const list of lists) {
      if (list.status !== 'active' || list.scheduleMode === 'manual_only') continue;
      if (list.endsAt && new Date(list.endsAt).getTime() < nowMs) continue;

      const items = await postsRepository.listItems(tenantId, list.id);
      const enabled = items.filter((i) => i.isEnabled);
      if (!enabled.length) continue;

      const targetGroups = await postPublisherService.resolveTargetGroups(tenantId, list);
      if (!targetGroups.length) continue;

      const nextItem =
        list.rotationMode === 'random_shuffle'
          ? enabled[0]
          : enabled[Math.max(0, list.currentItemIndex) % enabled.length];

      let minsUntil = 60;
      if (list.scheduleMode === 'fixed_times' && list.scheduleTimes.length > 0) {
        const clock = this.getZoneClock(list.timezone);
        minsUntil = Math.min(...list.scheduleTimes.map((t) => this.minutesUntilClock(clock.hhmm, t)));
      } else if (list.scheduleMode === 'interval') {
        const nextMs = list.nextRunAt
          ? new Date(list.nextRunAt).getTime()
          : nowMs + Math.max(5, list.intervalMinutes) * 60_000;
        minsUntil = Math.max(1, Math.round((nextMs - nowMs) / 60_000));
      }

      slots.push({
        listId: list.id,
        listName: list.name,
        scheduleMode: list.scheduleMode,
        timezone: list.timezone,
        scheduledForIso: new Date(nowMs + minsUntil * 60_000).toISOString(),
        minutesUntil: minsUntil,
        nextItemId: nextItem?.id || null,
        nextItemTitle: nextItem?.title || null,
        nextItemContentType: nextItem?.contentType || null,
        targetGroupsCount: targetGroups.length,
        chipStrategy: list.chipStrategy,
      });
    }

    return slots.sort((a, b) => a.minutesUntil - b.minutesUntil).slice(0, 40);
  }
}

export const postSchedulerService = new PostSchedulerService();
