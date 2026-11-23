import { BaseRepository } from './baseRepository.js';

export interface ActivityHourlyRow {
  id: string;
  tenant_id: string;
  group_jid: string;
  bucket_date: string;
  weekday: number;
  hour_of_day: number;
  messages_count: number;
  joins_count: number;
  leaves_count: number;
  moderation_actions_count: number;
  commands_count: number;
  ai_replies_count: number;
}

export type ActivityMetricKind = 'messages' | 'joins' | 'leaves' | 'moderation' | 'commands' | 'ai_replies';

class AnalyticsRepository extends BaseRepository {
  public async recordHourlyActivity(params: {
    tenantId: string;
    groupJid: string;
    metric: ActivityMetricKind;
    delta?: number;
    at?: Date;
  }): Promise<void> {
    const dt = params.at || new Date();
    const bucketDate = dt.toISOString().slice(0, 10);
    const weekday = dt.getUTCDay();
    const hourOfDay = dt.getUTCHours();
    const id = `${params.tenantId.slice(0, 12)}:${params.groupJid.slice(0, 36)}:${bucketDate}:${hourOfDay}`;
    const inc = Math.max(1, Number(params.delta || 1));

    const colMap: Record<ActivityMetricKind, string> = {
      messages: 'messages_count',
      joins: 'joins_count',
      leaves: 'leaves_count',
      moderation: 'moderation_actions_count',
      commands: 'commands_count',
      ai_replies: 'ai_replies_count',
    };
    const col = colMap[params.metric];
    const mVals = {
      messages: params.metric === 'messages' ? inc : 0,
      joins: params.metric === 'joins' ? inc : 0,
      leaves: params.metric === 'leaves' ? inc : 0,
      moderation: params.metric === 'moderation' ? inc : 0,
      commands: params.metric === 'commands' ? inc : 0,
      ai_replies: params.metric === 'ai_replies' ? inc : 0,
    };

    await this.run(
      `INSERT INTO group_activity_hourly (
        id, tenant_id, group_jid, bucket_date, weekday, hour_of_day,
        messages_count, joins_count, leaves_count, moderation_actions_count, commands_count, ai_replies_count
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ${this.upsertClause(['id'], [
        { column: col, expr: `${col} + ${inc}` },
        { column: 'updated_at', expr: 'CURRENT_TIMESTAMP' },
      ])}`,
      [
        id,
        params.tenantId,
        params.groupJid,
        bucketDate,
        weekday,
        hourOfDay,
        mVals.messages,
        mVals.joins,
        mVals.leaves,
        mVals.moderation,
        mVals.commands,
        mVals.ai_replies,
      ]
    );
  }

  public async listActivitySince(
    tenantId: string,
    sinceDate: string,
    groupJid?: string
  ): Promise<ActivityHourlyRow[]> {
    if (groupJid) {
      return await this.findAll<ActivityHourlyRow>(
        `SELECT * FROM group_activity_hourly
         WHERE tenant_id = ? AND bucket_date >= ? AND group_jid = ?
         ORDER BY bucket_date ASC, hour_of_day ASC`,
        [tenantId, sinceDate, groupJid]
      );
    }
    return await this.findAll<ActivityHourlyRow>(
      `SELECT * FROM group_activity_hourly
       WHERE tenant_id = ? AND bucket_date >= ?
       ORDER BY bucket_date ASC, hour_of_day ASC`,
      [tenantId, sinceDate]
    );
  }
}

export const analyticsRepository = new AnalyticsRepository();
