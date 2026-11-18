import { v4 as uuidv4 } from 'uuid';
import { BaseRepository } from './baseRepository.js';
import type {
  PostAiAnalysis,
  PostAiMode,
  PostAnalyticsSummary,
  PostChipStrategy,
  PostContentType,
  PostDispatchLogRecord,
  PostExtraMediaItem,
  PostItemAiMode,
  PostLinkItem,
  PostListItemRecord,
  PostListRecord,
  PostListStatus,
  PostMentionMode,
  PostRotationMode,
  PostScheduleMode,
  PostTargetScope,
  PostTone,
} from '../types/index.js';

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function mapPostListRow(r: any): PostListRecord {
  return {
    id: r.id,
    tenantId: r.tenant_id,
    name: r.name,
    description: r.description || null,
    category: r.category || 'geral',
    status: (r.status || 'active') as PostListStatus,
    targetScope: (r.target_scope || 'selected_groups') as PostTargetScope,
    targetCommunityId: r.target_community_id || null,
    targetGroupJids: parseJsonSafe<string[]>(r.target_group_jids_json, []),
    excludeGroupJids: parseJsonSafe<string[]>(r.exclude_group_jids_json, []),
    rotationMode: (r.rotation_mode || 'sequential') as PostRotationMode,
    loopEnabled: Boolean(r.loop_enabled),
    currentItemIndex: Number(r.current_item_index || 0),
    itemsPerRun: Math.max(1, Number(r.items_per_run || 1)),
    scheduleMode: (r.schedule_mode || 'fixed_times') as PostScheduleMode,
    scheduleTimes: parseJsonSafe<string[]>(r.schedule_times_json, ['09:00']),
    intervalMinutes: Math.max(5, Number(r.interval_minutes || 180)),
    weekdays: parseJsonSafe<number[]>(r.weekdays_json, [0, 1, 2, 3, 4, 5, 6]),
    timezone: r.timezone || 'America/Sao_Paulo',
    activeWindowStart: r.active_window_start || '08:00',
    activeWindowEnd: r.active_window_end || '22:00',
    startsAt: r.starts_at ? new Date(r.starts_at).toISOString() : null,
    endsAt: r.ends_at ? new Date(r.ends_at).toISOString() : null,
    nextRunAt: r.next_run_at ? new Date(r.next_run_at).toISOString() : null,
    lastRunAt: r.last_run_at ? new Date(r.last_run_at).toISOString() : null,
    lastRunSlotKey: r.last_run_slot_key || null,
    chipStrategy: (r.chip_strategy || 'tenant_circulation') as PostChipStrategy,
    pinnedInstanceId: r.pinned_instance_id || null,
    chipRrCursor: Number(r.chip_rr_cursor || 0),
    interGroupDelayMinSec: Number(r.inter_group_delay_min_sec ?? 8),
    interGroupDelayMaxSec: Number(r.inter_group_delay_max_sec ?? 24),
    simulateTyping: r.simulate_typing !== 0,
    cleanupPreviousPost: Boolean(r.cleanup_previous_post),
    pinMessage: Boolean(r.pin_message),
    pinDurationHours: Math.max(1, Number(r.pin_duration_hours || 24)),
    mentionMode: (r.mention_mode || 'none') as PostMentionMode,
    autoDeleteAfterMinutes: Math.max(0, Number(r.auto_delete_after_minutes || 0)),
    defaultAiMode: (r.default_ai_mode || 'none') as PostAiMode,
    aiTone: (r.ai_tone || 'vendas') as PostTone,
    aiPerGroupVariation: Boolean(r.ai_per_group_variation),
    aiCustomBriefing: r.ai_custom_briefing || null,
    totalRuns: Number(r.total_runs || 0),
    totalMessagesSent: Number(r.total_messages_sent || 0),
    totalFailures: Number(r.total_failures || 0),
    itemsCount: r.items_count !== undefined ? Number(r.items_count) : undefined,
    enabledItemsCount: r.enabled_items_count !== undefined ? Number(r.enabled_items_count) : undefined,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

export function mapPostItemRow(r: any): PostListItemRecord {
  return {
    id: r.id,
    tenantId: r.tenant_id,
    listId: r.list_id,
    sortOrder: Number(r.sort_order || 0),
    isEnabled: Boolean(r.is_enabled),
    title: r.title,
    contentType: (r.content_type || 'text') as PostContentType,
    textBody: String(r.text_body || ''),
    links: parseJsonSafe<PostLinkItem[]>(r.links_json, []),
    mediaAssetId: r.media_asset_id || null,
    mediaUrl: r.media_url || null,
    mediaMimeType: r.media_mime_type || null,
    mediaFilename: r.media_filename || null,
    extraMedia: parseJsonSafe<PostExtraMediaItem[]>(r.extra_media_json, []),
    pollOptions: parseJsonSafe<string[]>(r.poll_options_json, []),
    pollSelectableCount: Math.max(1, Number(r.poll_selectable_count || 1)),
    mentionModeOverride: (r.mention_mode_override || 'inherit') as 'inherit' | PostMentionMode,
    autoDeleteAfterMinutesOverride:
      r.auto_delete_after_minutes_override !== null && r.auto_delete_after_minutes_override !== undefined
        ? Number(r.auto_delete_after_minutes_override)
        : null,
    spintaxEnabled: r.spintax_enabled !== 0,
    aiMode: (r.ai_mode || 'inherit') as PostItemAiMode,
    aiToneOverride: r.ai_tone_override || null,
    aiPreserveLinks: r.ai_preserve_links !== 0,
    aiBriefing: r.ai_briefing || null,
    aiAnalysis: parseJsonSafe<PostAiAnalysis | null>(r.ai_analysis_json, null),
    aiScore: r.ai_score !== null && r.ai_score !== undefined ? Number(r.ai_score) : null,
    aiLastAnalyzedAt: r.ai_last_analyzed_at ? new Date(r.ai_last_analyzed_at).toISOString() : null,
    sendCount: Number(r.send_count || 0),
    lastSentAt: r.last_sent_at ? new Date(r.last_sent_at).toISOString() : null,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

export function mapPostLogRow(r: any): PostDispatchLogRecord {
  return {
    id: r.id,
    tenantId: r.tenant_id,
    runId: r.run_id,
    listId: r.list_id,
    listName: r.list_name || null,
    itemId: r.item_id,
    itemTitle: r.item_title || null,
    groupJid: r.group_jid,
    groupName: r.group_name || null,
    instanceId: r.instance_id || null,
    instanceName: r.instance_name || null,
    contentType: (r.content_type || 'text') as PostContentType,
    aiModeUsed: (r.ai_mode_used || 'none') as PostAiMode,
    aiModelUsed: r.ai_model_used || null,
    renderedText: r.rendered_text || null,
    links: parseJsonSafe<PostLinkItem[]>(r.links_json, []),
    mediaSource: r.media_source || null,
    waMessageId: r.wa_message_id || null,
    deletedPreviousMsg: Boolean(r.deleted_previous_msg),
    pinnedMsg: Boolean(r.pinned_msg),
    pacingDelayMs: Number(r.pacing_delay_ms || 0),
    status: r.status || 'sent',
    errorMessage: r.error_message || null,
    durationMs: Number(r.duration_ms || 0),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
  };
}

class PostsRepository extends BaseRepository {
  public async listLists(tenantId: string): Promise<PostListRecord[]> {
    const rows = await this.findAll<any>(
      `SELECT l.*,
              (SELECT COUNT(*) FROM post_list_items i WHERE i.list_id = l.id AND i.tenant_id = l.tenant_id) AS items_count,
              (SELECT COUNT(*) FROM post_list_items i WHERE i.list_id = l.id AND i.tenant_id = l.tenant_id AND i.is_enabled = 1) AS enabled_items_count
       FROM post_lists l
       WHERE l.tenant_id = ?
       ORDER BY CASE l.status WHEN 'active' THEN 1 WHEN 'paused' THEN 2 WHEN 'draft' THEN 3 WHEN 'completed' THEN 4 WHEN 'archived' THEN 5 ELSE 6 END, l.updated_at DESC`,
      [tenantId]
    ).catch(() => []);
    return rows.map(mapPostListRow);
  }

  public async findListById(tenantId: string, listId: string): Promise<PostListRecord | null> {
    const rows = await this.findAll<any>(
      `SELECT l.*,
              (SELECT COUNT(*) FROM post_list_items i WHERE i.list_id = l.id AND i.tenant_id = l.tenant_id) AS items_count,
              (SELECT COUNT(*) FROM post_list_items i WHERE i.list_id = l.id AND i.tenant_id = l.tenant_id AND i.is_enabled = 1) AS enabled_items_count
       FROM post_lists l
       WHERE l.id = ? AND l.tenant_id = ?
       LIMIT 1`,
      [listId, tenantId]
    ).catch(() => []);
    return rows.length ? mapPostListRow(rows[0]) : null;
  }

  public async getListRawRow(tenantId: string, listId: string): Promise<any | null> {
    return await this.findOne<any>(`SELECT * FROM post_lists WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      listId,
      tenantId,
    ]);
  }

  public async listItems(tenantId: string, listId: string): Promise<PostListItemRecord[]> {
    const rows = await this.findAll<any>(
      `SELECT * FROM post_list_items WHERE tenant_id = ? AND list_id = ? ORDER BY sort_order ASC, created_at ASC`,
      [tenantId, listId]
    ).catch(() => []);
    return rows.map(mapPostItemRow);
  }

  public async findItemById(tenantId: string, listId: string, itemId: string): Promise<PostListItemRecord | null> {
    const rows = await this.findAll<any>(
      `SELECT * FROM post_list_items WHERE id = ? AND list_id = ? AND tenant_id = ? LIMIT 1`,
      [itemId, listId, tenantId]
    ).catch(() => []);
    return rows.length ? mapPostItemRow(rows[0]) : null;
  }

  public async createList(tenantId: string, data: Partial<PostListRecord>): Promise<PostListRecord> {
    const id = uuidv4();
    const minDelay = Math.max(1, Math.min(300, Number(data.interGroupDelayMinSec ?? 8)));
    const maxDelay = Math.max(minDelay, Math.min(600, Number(data.interGroupDelayMaxSec ?? 24)));
    const scheduleMode = data.scheduleMode || 'fixed_times';
    const intervalMin = Math.max(5, Math.min(10080, Number(data.intervalMinutes ?? 180)));
    const nextRunAt = scheduleMode === 'interval' ? new Date(Date.now() + 60_000) : null;

    await this.run(
      `INSERT INTO post_lists (
        id, tenant_id, name, description, category, status,
        target_scope, target_community_id, target_group_jids_json, exclude_group_jids_json,
        rotation_mode, loop_enabled, current_item_index, items_per_run,
        schedule_mode, schedule_times_json, interval_minutes, weekdays_json, timezone,
        active_window_start, active_window_end, starts_at, ends_at, next_run_at,
        chip_strategy, pinned_instance_id, inter_group_delay_min_sec, inter_group_delay_max_sec,
        simulate_typing, cleanup_previous_post, pin_message, pin_duration_hours, mention_mode, auto_delete_after_minutes,
        default_ai_mode, ai_tone, ai_per_group_variation, ai_custom_briefing
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        tenantId,
        String(data.name || 'Nova Lista de Postagens').trim().slice(0, 150),
        data.description || null,
        String(data.category || 'geral').slice(0, 50),
        data.status || 'active',
        data.targetScope || 'selected_groups',
        data.targetCommunityId || null,
        JSON.stringify(data.targetGroupJids || []),
        JSON.stringify(data.excludeGroupJids || []),
        data.rotationMode || 'sequential',
        data.loopEnabled !== false,
        Math.max(1, Math.min(10, Number(data.itemsPerRun || 1))),
        scheduleMode,
        JSON.stringify(data.scheduleTimes?.length ? data.scheduleTimes : ['09:00', '15:00']),
        intervalMin,
        JSON.stringify(data.weekdays?.length ? data.weekdays : [0, 1, 2, 3, 4, 5, 6]),
        data.timezone || 'America/Sao_Paulo',
        data.activeWindowStart || '08:00',
        data.activeWindowEnd || '22:00',
        data.startsAt ? new Date(data.startsAt) : null,
        data.endsAt ? new Date(data.endsAt) : null,
        nextRunAt,
        data.chipStrategy || 'tenant_circulation',
        data.pinnedInstanceId || null,
        minDelay,
        maxDelay,
        data.simulateTyping !== false,
        Boolean(data.cleanupPreviousPost),
        Boolean(data.pinMessage),
        Math.max(1, Math.min(720, Number(data.pinDurationHours || 24))),
        data.mentionMode || 'none',
        Math.max(0, Math.min(10080, Number(data.autoDeleteAfterMinutes || 0))),
        data.defaultAiMode || 'none',
        data.aiTone || 'vendas',
        Boolean(data.aiPerGroupVariation),
        data.aiCustomBriefing || null,
      ]
    );
    const created = await this.findListById(tenantId, id);
    return created!;
  }

  public async updateList(tenantId: string, listId: string, data: Partial<PostListRecord>): Promise<PostListRecord | null> {
    const existing = await this.findListById(tenantId, listId);
    if (!existing) return null;

    const minDelay =
      data.interGroupDelayMinSec !== undefined
        ? Math.max(1, Math.min(300, Number(data.interGroupDelayMinSec)))
        : existing.interGroupDelayMinSec;
    const maxDelay =
      data.interGroupDelayMaxSec !== undefined
        ? Math.max(minDelay, Math.min(600, Number(data.interGroupDelayMaxSec)))
        : Math.max(minDelay, existing.interGroupDelayMaxSec);

    const nextMode = data.scheduleMode ?? existing.scheduleMode;
    let nextRunAtSql: Date | null = existing.nextRunAt ? new Date(existing.nextRunAt) : null;
    if (nextMode === 'interval' && !nextRunAtSql) {
      nextRunAtSql = new Date(Date.now() + 60_000);
    }

    await this.run(
      `UPDATE post_lists SET
        name = ?, description = ?, category = ?, status = ?,
        target_scope = ?, target_community_id = ?, target_group_jids_json = ?, exclude_group_jids_json = ?,
        rotation_mode = ?, loop_enabled = ?, items_per_run = ?,
        schedule_mode = ?, schedule_times_json = ?, interval_minutes = ?, weekdays_json = ?, timezone = ?,
        active_window_start = ?, active_window_end = ?, starts_at = ?, ends_at = ?, next_run_at = ?,
        chip_strategy = ?, pinned_instance_id = ?, inter_group_delay_min_sec = ?, inter_group_delay_max_sec = ?,
        simulate_typing = ?, cleanup_previous_post = ?, pin_message = ?, pin_duration_hours = ?, mention_mode = ?, auto_delete_after_minutes = ?,
        default_ai_mode = ?, ai_tone = ?, ai_per_group_variation = ?, ai_custom_briefing = ?
       WHERE id = ? AND tenant_id = ?`,
      [
        data.name !== undefined ? String(data.name).trim().slice(0, 150) : existing.name,
        data.description !== undefined ? data.description : existing.description,
        data.category !== undefined ? String(data.category).slice(0, 50) : existing.category,
        data.status ?? existing.status,
        data.targetScope ?? existing.targetScope,
        data.targetCommunityId !== undefined ? data.targetCommunityId : existing.targetCommunityId,
        JSON.stringify(data.targetGroupJids ?? existing.targetGroupJids),
        JSON.stringify(data.excludeGroupJids ?? existing.excludeGroupJids),
        data.rotationMode ?? existing.rotationMode,
        data.loopEnabled !== undefined ? Boolean(data.loopEnabled) : existing.loopEnabled,
        data.itemsPerRun !== undefined ? Math.max(1, Math.min(10, Number(data.itemsPerRun))) : existing.itemsPerRun,
        nextMode,
        JSON.stringify(data.scheduleTimes ?? existing.scheduleTimes),
        data.intervalMinutes !== undefined ? Math.max(5, Number(data.intervalMinutes)) : existing.intervalMinutes,
        JSON.stringify(data.weekdays ?? existing.weekdays),
        data.timezone ?? existing.timezone,
        data.activeWindowStart ?? existing.activeWindowStart,
        data.activeWindowEnd ?? existing.activeWindowEnd,
        data.startsAt !== undefined ? (data.startsAt ? new Date(data.startsAt) : null) : existing.startsAt ? new Date(existing.startsAt) : null,
        data.endsAt !== undefined ? (data.endsAt ? new Date(data.endsAt) : null) : existing.endsAt ? new Date(existing.endsAt) : null,
        nextRunAtSql,
        data.chipStrategy ?? existing.chipStrategy,
        data.pinnedInstanceId !== undefined ? data.pinnedInstanceId : existing.pinnedInstanceId,
        minDelay,
        maxDelay,
        data.simulateTyping !== undefined ? Boolean(data.simulateTyping) : existing.simulateTyping,
        data.cleanupPreviousPost !== undefined ? Boolean(data.cleanupPreviousPost) : existing.cleanupPreviousPost,
        data.pinMessage !== undefined ? Boolean(data.pinMessage) : existing.pinMessage,
        data.pinDurationHours !== undefined ? Math.max(1, Math.min(720, Number(data.pinDurationHours))) : existing.pinDurationHours,
        data.mentionMode ?? existing.mentionMode,
        data.autoDeleteAfterMinutes !== undefined
          ? Math.max(0, Math.min(10080, Number(data.autoDeleteAfterMinutes)))
          : existing.autoDeleteAfterMinutes,
        data.defaultAiMode ?? existing.defaultAiMode,
        data.aiTone ?? existing.aiTone,
        data.aiPerGroupVariation !== undefined ? Boolean(data.aiPerGroupVariation) : existing.aiPerGroupVariation,
        data.aiCustomBriefing !== undefined ? data.aiCustomBriefing : existing.aiCustomBriefing,
        listId,
        tenantId,
      ]
    );

    return this.findListById(tenantId, listId);
  }

  public async deleteList(tenantId: string, listId: string): Promise<boolean> {
    return await this.transaction(async (tx) => {
      await this.run(
        `DELETE FROM post_scheduled_cleanups WHERE list_id = ? AND tenant_id = ?`,
        [listId, tenantId],
        tx
      ).catch(() => {});
      await this.run(`DELETE FROM post_list_items WHERE list_id = ? AND tenant_id = ?`, [listId, tenantId], tx);
      const res = await this.run(`DELETE FROM post_lists WHERE id = ? AND tenant_id = ?`, [listId, tenantId], tx);
      return Number(res.affectedRows || 0) > 0;
    });
  }

  public async createItem(
    tenantId: string,
    listId: string,
    data: Partial<PostListItemRecord>
  ): Promise<PostListItemRecord> {
    const maxRows = await this.findAll<any>(
      `SELECT COALESCE(MAX(sort_order), -1) AS max_ord FROM post_list_items WHERE list_id = ? AND tenant_id = ?`,
      [listId, tenantId]
    ).catch(() => [{ max_ord: -1 }]);
    const sortOrder = data.sortOrder !== undefined ? Number(data.sortOrder) : Number(maxRows[0]?.max_ord ?? -1) + 1;
    const id = uuidv4();

    await this.run(
      `INSERT INTO post_list_items (
        id, tenant_id, list_id, sort_order, is_enabled, title, content_type,
        text_body, links_json, media_asset_id, media_url, media_mime_type, media_filename, extra_media_json,
        poll_options_json, poll_selectable_count, mention_mode_override, auto_delete_after_minutes_override, spintax_enabled,
        ai_mode, ai_tone_override, ai_preserve_links, ai_briefing,
        ai_analysis_json, ai_score, ai_last_analyzed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        tenantId,
        listId,
        sortOrder,
        data.isEnabled !== false,
        String(data.title || 'Postagem').trim().slice(0, 175),
        data.contentType || 'text',
        data.textBody ?? '',
        JSON.stringify(data.links || []),
        data.mediaAssetId || null,
        data.mediaUrl || null,
        data.mediaMimeType || null,
        data.mediaFilename || null,
        JSON.stringify(data.extraMedia || []),
        JSON.stringify(data.pollOptions || []),
        Math.max(1, Number(data.pollSelectableCount || 1)),
        data.mentionModeOverride || 'inherit',
        data.autoDeleteAfterMinutesOverride !== undefined ? data.autoDeleteAfterMinutesOverride : null,
        data.spintaxEnabled !== false,
        data.aiMode || 'inherit',
        data.aiToneOverride || null,
        data.aiPreserveLinks !== false,
        data.aiBriefing || null,
        data.aiAnalysis ? JSON.stringify(data.aiAnalysis) : null,
        data.aiScore ?? data.aiAnalysis?.overallScore ?? null,
        data.aiAnalysis ? new Date() : null,
      ]
    );

    const created = await this.findItemById(tenantId, listId, id);
    return created!;
  }

  public async updateItem(
    tenantId: string,
    listId: string,
    itemId: string,
    data: Partial<PostListItemRecord>
  ): Promise<PostListItemRecord | null> {
    const existing = await this.findItemById(tenantId, listId, itemId);
    if (!existing) return null;

    const analysisToSave = data.aiAnalysis !== undefined ? data.aiAnalysis : existing.aiAnalysis;
    const scoreToSave =
      data.aiScore !== undefined
        ? data.aiScore
        : analysisToSave?.overallScore ?? existing.aiScore;

    await this.run(
      `UPDATE post_list_items SET
        sort_order = ?, is_enabled = ?, title = ?, content_type = ?,
        text_body = ?, links_json = ?, media_asset_id = ?, media_url = ?,
        media_mime_type = ?, media_filename = ?, extra_media_json = ?, poll_options_json = ?, poll_selectable_count = ?,
        mention_mode_override = ?, auto_delete_after_minutes_override = ?, spintax_enabled = ?,
        ai_mode = ?, ai_tone_override = ?, ai_preserve_links = ?, ai_briefing = ?,
        ai_analysis_json = ?, ai_score = ?, ai_last_analyzed_at = ?
       WHERE id = ? AND list_id = ? AND tenant_id = ?`,
      [
        data.sortOrder !== undefined ? Number(data.sortOrder) : existing.sortOrder,
        data.isEnabled !== undefined ? Boolean(data.isEnabled) : existing.isEnabled,
        data.title !== undefined ? String(data.title).trim().slice(0, 175) : existing.title,
        data.contentType ?? existing.contentType,
        data.textBody !== undefined ? data.textBody : existing.textBody,
        JSON.stringify(data.links ?? existing.links),
        data.mediaAssetId !== undefined ? data.mediaAssetId : existing.mediaAssetId,
        data.mediaUrl !== undefined ? data.mediaUrl : existing.mediaUrl,
        data.mediaMimeType !== undefined ? data.mediaMimeType : existing.mediaMimeType,
        data.mediaFilename !== undefined ? data.mediaFilename : existing.mediaFilename,
        JSON.stringify(data.extraMedia ?? existing.extraMedia),
        JSON.stringify(data.pollOptions ?? existing.pollOptions),
        data.pollSelectableCount !== undefined ? Math.max(1, Number(data.pollSelectableCount)) : existing.pollSelectableCount,
        data.mentionModeOverride ?? existing.mentionModeOverride,
        data.autoDeleteAfterMinutesOverride !== undefined
          ? data.autoDeleteAfterMinutesOverride
          : existing.autoDeleteAfterMinutesOverride,
        data.spintaxEnabled !== undefined ? Boolean(data.spintaxEnabled) : existing.spintaxEnabled,
        data.aiMode ?? existing.aiMode,
        data.aiToneOverride !== undefined ? data.aiToneOverride : existing.aiToneOverride,
        data.aiPreserveLinks !== undefined ? Boolean(data.aiPreserveLinks) : existing.aiPreserveLinks,
        data.aiBriefing !== undefined ? data.aiBriefing : existing.aiBriefing,
        analysisToSave ? JSON.stringify(analysisToSave) : null,
        scoreToSave ?? null,
        data.aiAnalysis ? new Date() : existing.aiLastAnalyzedAt ? new Date(existing.aiLastAnalyzedAt) : null,
        itemId,
        listId,
        tenantId,
      ]
    );

    return this.findItemById(tenantId, listId, itemId);
  }

  public async deleteItem(tenantId: string, listId: string, itemId: string): Promise<boolean> {
    const res = await this.run(
      `DELETE FROM post_list_items WHERE id = ? AND list_id = ? AND tenant_id = ?`,
      [itemId, listId, tenantId]
    );
    return Number(res.affectedRows || 0) > 0;
  }

  public async reorderItems(tenantId: string, listId: string, orderedItemIds: string[]): Promise<void> {
    await this.transaction(async (tx) => {
      for (let idx = 0; idx < orderedItemIds.length; idx++) {
        await this.run(
          `UPDATE post_list_items SET sort_order = ? WHERE id = ? AND list_id = ? AND tenant_id = ?`,
          [idx, orderedItemIds[idx], listId, tenantId],
          tx
        );
      }
    });
  }

  public async recordDispatchLog(entry: {
    id: string;
    tenantId: string;
    runId: string;
    listId: string;
    listName: string;
    itemId: string;
    itemTitle: string;
    groupJid: string;
    groupName: string;
    instanceId: string | null;
    instanceName: string | null;
    contentType: PostContentType;
    aiModeUsed: PostAiMode;
    aiModelUsed: string | null;
    renderedText: string | null;
    links: PostLinkItem[];
    mediaSource: string | null;
    waMessageId: string | null;
    deletedPreviousMsg: boolean;
    pinnedMsg: boolean;
    pacingDelayMs: number;
    status: 'sent' | 'failed' | 'skipped' | 'dry_run';
    errorMessage: string | null;
    durationMs: number;
  }): Promise<void> {
    await this.run(
      `INSERT INTO post_dispatch_logs (
        id, tenant_id, run_id, list_id, list_name, item_id, item_title,
        group_jid, group_name, instance_id, instance_name, content_type,
        ai_mode_used, ai_model_used, rendered_text, links_json, media_source,
        wa_message_id, deleted_previous_msg, pinned_msg, pacing_delay_ms,
        status, error_message, duration_ms
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.id,
        entry.tenantId,
        entry.runId,
        entry.listId,
        entry.listName.slice(0, 150),
        entry.itemId,
        entry.itemTitle.slice(0, 175),
        entry.groupJid,
        entry.groupName.slice(0, 240),
        entry.instanceId,
        entry.instanceName,
        entry.contentType,
        entry.aiModeUsed,
        entry.aiModelUsed,
        entry.renderedText,
        JSON.stringify(entry.links || []),
        entry.mediaSource,
        entry.waMessageId,
        entry.deletedPreviousMsg,
        entry.pinnedMsg,
        entry.pacingDelayMs,
        entry.status,
        entry.errorMessage ? entry.errorMessage.slice(0, 600) : null,
        entry.durationMs,
      ]
    ).catch(() => {});
  }

  public async listDispatchLogs(filters: {
    tenantId: string;
    listId?: string;
    status?: string;
    groupJid?: string;
    limit?: number;
  }): Promise<PostDispatchLogRecord[]> {
    const where = ['tenant_id = ?'];
    const params: any[] = [filters.tenantId];
    if (filters.listId) {
      where.push('list_id = ?');
      params.push(filters.listId);
    }
    if (filters.status && filters.status !== 'all') {
      where.push('status = ?');
      params.push(filters.status);
    }
    if (filters.groupJid) {
      where.push('group_jid = ?');
      params.push(filters.groupJid);
    }
    const limit = Math.min(200, Math.max(10, Number(filters.limit || 80)));
    const rows = await this.findAll<any>(
      `SELECT * FROM post_dispatch_logs WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ?`,
      [...params, limit]
    ).catch(() => []);
    return rows.map(mapPostLogRow);
  }

  public async getAnalyticsSummary(tenantId: string, days = 14): Promise<PostAnalyticsSummary> {
    const safeDays = Math.max(1, Math.min(90, Math.round(days)));
    const cutoffIso = this.addDaysUtc(-safeDays);
    const todayStr = new Date().toISOString().slice(0, 10);

    const [listsAgg, itemsAgg, recentLogs] = await Promise.all([
      this.findAll<any>(
        `SELECT COUNT(*) AS total_lists, SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_lists
         FROM post_lists WHERE tenant_id = ?`,
        [tenantId]
      ).catch(() => [{}]),
      this.findAll<any>(
        `SELECT COUNT(*) AS total_items, AVG(ai_score) AS avg_ai_score FROM post_list_items WHERE tenant_id = ?`,
        [tenantId]
      ).catch(() => [{}]),
      this.findAll<any>(
        `SELECT instance_id, instance_name, group_jid, group_name, content_type, status, created_at
         FROM post_dispatch_logs
         WHERE tenant_id = ? AND created_at >= ?
         ORDER BY created_at ASC`,
        [tenantId, cutoffIso]
      ).catch(() => []),
    ]);

    let totalSent = 0;
    let totalFailed = 0;
    let sentToday = 0;
    const chipMap = new Map<string, { instanceId: string; instanceName: string; sent: number; failed: number }>();
    const groupMap = new Map<string, { groupJid: string; groupName: string; sent: number; failed: number }>();
    const typeMap = new Map<string, number>();
    const dayMap = new Map<string, { sent: number; failed: number }>();

    for (const r of recentLogs) {
      const status = String(r.status || '');
      const dayStr = r.created_at ? new Date(r.created_at).toISOString().slice(0, 10) : todayStr;
      if (status === 'sent') {
        totalSent++;
        if (dayStr === todayStr) sentToday++;
        const ct = String(r.content_type || 'text');
        typeMap.set(ct, (typeMap.get(ct) || 0) + 1);
      } else if (status === 'failed') {
        totalFailed++;
      }

      if (status === 'sent' || status === 'failed') {
        const iid = String(r.instance_id || 'unknown');
        const cEntry = chipMap.get(iid) || {
          instanceId: iid,
          instanceName: String(r.instance_name || 'Desconhecido'),
          sent: 0,
          failed: 0,
        };
        if (r.instance_name && cEntry.instanceName === 'Desconhecido') cEntry.instanceName = String(r.instance_name);
        if (status === 'sent') cEntry.sent++;
        else cEntry.failed++;
        chipMap.set(iid, cEntry);

        const gjid = String(r.group_jid || '');
        const gEntry = groupMap.get(gjid) || {
          groupJid: gjid,
          groupName: String(r.group_name || gjid),
          sent: 0,
          failed: 0,
        };
        if (status === 'sent') gEntry.sent++;
        else gEntry.failed++;
        groupMap.set(gjid, gEntry);

        const dEntry = dayMap.get(dayStr) || { sent: 0, failed: 0 };
        if (status === 'sent') dEntry.sent++;
        else dEntry.failed++;
        dayMap.set(dayStr, dEntry);
      }
    }

    const totalAttempts = totalSent + totalFailed;
    const avgScoreRaw = itemsAgg[0]?.avg_ai_score;

    return {
      totalLists: Number(listsAgg[0]?.total_lists || 0),
      activeLists: Number(listsAgg[0]?.active_lists || 0),
      totalItems: Number(itemsAgg[0]?.total_items || 0),
      totalSent,
      totalFailed,
      successRate: totalAttempts > 0 ? Math.round((totalSent / totalAttempts) * 100) : 100,
      avgAiScore: avgScoreRaw !== null && avgScoreRaw !== undefined ? Math.round(Number(avgScoreRaw)) : null,
      sentToday,
      byChip: Array.from(chipMap.values())
        .sort((a, b) => b.sent - a.sent)
        .slice(0, 15),
      byGroup: Array.from(groupMap.values())
        .sort((a, b) => b.sent - a.sent)
        .slice(0, 15),
      byContentType: Array.from(typeMap.entries())
        .map(([contentType, sent]) => ({ contentType, sent }))
        .sort((a, b) => b.sent - a.sent),
      dailySeries: Array.from(dayMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, s]) => ({ date, sent: s.sent, failed: s.failed })),
    };
  }

  public async schedulePostCleanup(params: {
    tenantId: string;
    listId: string;
    itemId: string;
    logId?: string | null;
    groupJid: string;
    instanceId: string | null;
    messageKey: any;
    deleteAfterMinutes: number;
  }): Promise<void> {
    const mins = Math.max(1, Math.min(10080, Math.round(params.deleteAfterMinutes)));
    const deleteAt = this.addMinutesUtc(mins);
    await this.run(
      `INSERT INTO post_scheduled_cleanups (
        id, tenant_id, list_id, item_id, log_id, group_jid, instance_id, message_key_json, delete_at, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [
        uuidv4(),
        params.tenantId,
        params.listId,
        params.itemId,
        params.logId || null,
        params.groupJid,
        params.instanceId,
        JSON.stringify(params.messageKey),
        deleteAt,
      ]
    ).catch(() => {});
  }

  public async listDueCleanups(limit = 20): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT * FROM post_scheduled_cleanups
       WHERE status = 'pending' AND delete_at <= ?
       ORDER BY delete_at ASC LIMIT ?`,
      [this.nowUtc(), Math.max(1, Math.min(50, limit))]
    ).catch(() => []);
  }

  public async markCleanupStatus(id: string, status: 'deleted' | 'failed', errorMessage?: string | null): Promise<void> {
    await this.run(
      `UPDATE post_scheduled_cleanups SET status = ?, error_message = ? WHERE id = ?`,
      [status, errorMessage ? errorMessage.slice(0, 400) : null, id]
    ).catch(() => {});
  }

  // === Additional Posts Services Methods (Media, Scheduler, AI Compliance, Publisher) ===
  public async findTargetGroupsComplianceMeta(tenantId: string, targetGroupJids: string[]): Promise<any[]> {
    if (!targetGroupJids.length) return [];
    const ph = targetGroupJids.map(() => '?').join(',');
    return await this.findAll<any>(
      `SELECT name, bot_is_admin, participants_count, config_json FROM whatsapp_groups WHERE tenant_id = ? AND group_jid IN (${ph})`,
      [tenantId, ...targetGroupJids]
    );
  }

  public async countRecentMessagesInGroups(tenantId: string, targetGroupJids: string[], withinHours = 24): Promise<number> {
    if (!targetGroupJids.length) return 0;
    const ph = targetGroupJids.map(() => '?').join(',');
    const cutoff = this.addHoursUtc(-withinHours);
    return await this.countRows(
      `SELECT COUNT(*) AS cnt FROM group_recent_messages
       WHERE tenant_id = ? AND group_jid IN (${ph}) AND created_at >= ?`,
      [tenantId, ...targetGroupJids, cutoff]
    );
  }

  public async listTenantCommunitiesAndGroupsForPromo(tenantId: string): Promise<{
    communities: any[];
    groups: any[];
  }> {
    const [communities, groups] = await Promise.all([
      this.findAll<any>(`SELECT * FROM communities WHERE tenant_id = ? ORDER BY name ASC`, [tenantId]).catch(() => []),
      this.findAll<any>(
        `SELECT g.*, c.name AS community_name
         FROM whatsapp_groups g
         LEFT JOIN communities c ON c.id = g.community_id
         WHERE g.tenant_id = ?
         ORDER BY g.bot_is_admin DESC, g.name ASC`,
        [tenantId]
      ).catch(() => []),
    ]);
    return { communities, groups };
  }

  public async listTenantGroupsForCommunityLinks(tenantId: string): Promise<{
    communities: any[];
    groups: any[];
  }> {
    const [communities, groups] = await Promise.all([
      this.findAll<any>(`SELECT * FROM communities WHERE tenant_id = ? ORDER BY name ASC`, [tenantId]).catch(() => []),
      this.findAll<any>(
        `SELECT id, group_jid, name, community_id, is_community_announce, bot_is_admin, bot_role, participants_count, invite_url, instance_id
         FROM whatsapp_groups
         WHERE tenant_id = ?
         ORDER BY is_community_announce DESC, bot_is_admin DESC, participants_count DESC`,
        [tenantId]
      ).catch(() => []),
    ]);
    return { communities, groups };
  }

  public async findMediaAssetBySha256(tenantId: string, sha256: string, mediaType: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT id, tenant_id, file_name, media_type, mime_type, size_bytes, original_size_bytes, width, height, sha256, created_at
       FROM post_media_assets
       WHERE tenant_id = ? AND sha256 = ? AND media_type = ?
       LIMIT 1`,
      [tenantId, sha256, mediaType]
    );
  }

  public async insertMediaAsset(params: {
    id: string;
    tenantId: string;
    fileName: string;
    mediaType: string;
    mimeType: string;
    sizeBytes: number;
    originalSizeBytes: number;
    width: number | null;
    height: number | null;
    sha256: string;
    binaryData: Buffer;
  }): Promise<any | null> {
    await this.run(
      `INSERT INTO post_media_assets (
        id, tenant_id, file_name, media_type, mime_type, size_bytes, original_size_bytes, width, height, sha256, binary_data
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.id,
        params.tenantId,
        params.fileName,
        params.mediaType,
        params.mimeType,
        params.sizeBytes,
        params.originalSizeBytes,
        params.width,
        params.height,
        params.sha256,
        params.binaryData,
      ]
    );
    return await this.findOne<any>(
      `SELECT id, tenant_id, file_name, media_type, mime_type, size_bytes, original_size_bytes, width, height, sha256, created_at
       FROM post_media_assets WHERE id = ? LIMIT 1`,
      [params.id]
    );
  }

  public async listMediaAssets(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, tenant_id, file_name, media_type, mime_type, size_bytes, original_size_bytes, width, height, sha256, created_at
       FROM post_media_assets
       WHERE tenant_id = ?
       ORDER BY created_at DESC
       LIMIT 80`,
      [tenantId]
    );
  }

  public async getMediaAssetBinaryRow(tenantId: string, mediaId: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT id, file_name, media_type, mime_type, binary_data
       FROM post_media_assets
       WHERE id = ? AND tenant_id = ?
       LIMIT 1`,
      [mediaId, tenantId]
    );
  }

  public async deleteMediaAsset(tenantId: string, mediaId: string): Promise<boolean> {
    const res = await this.run(`DELETE FROM post_media_assets WHERE id = ? AND tenant_id = ?`, [mediaId, tenantId]);
    return Number(res.affectedRows || 0) > 0;
  }

  public async listActiveScheduledPostLists(): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT * FROM post_lists WHERE status = 'active' AND schedule_mode != 'manual_only'`
    );
  }

  public async markPostListCompleted(listId: string): Promise<void> {
    await this.run(`UPDATE post_lists SET status = 'completed' WHERE id = ?`, [listId]);
  }

  public async updatePostListSlot(listId: string, slotKey: string, nextRunAt: Date | null): Promise<void> {
    await this.run(
      `UPDATE post_lists SET last_run_slot_key = ?, next_run_at = COALESCE(?, next_run_at) WHERE id = ?`,
      [slotKey, nextRunAt, listId]
    );
  }

  public async listPublisherTargetGroups(params: {
    tenantId: string;
    scope: 'community' | 'all_bot_groups' | 'selected_groups';
    communityId?: string | null;
    groupJids?: string[];
  }): Promise<any[]> {
    if (params.scope === 'community' && params.communityId) {
      return await this.findAll<any>(
        `SELECT g.group_jid, g.name, g.assigned_instance_id, g.bot_is_admin, g.participants_count, g.invite_url, g.config_json, c.name AS community_name
         FROM whatsapp_groups g
         LEFT JOIN communities c ON c.id = g.community_id
         WHERE g.tenant_id = ? AND g.community_id = ?`,
        [params.tenantId, params.communityId]
      );
    }
    if (params.scope === 'all_bot_groups') {
      return await this.findAll<any>(
        `SELECT g.group_jid, g.name, g.assigned_instance_id, g.bot_is_admin, g.participants_count, g.invite_url, g.config_json, c.name AS community_name
         FROM whatsapp_groups g
         LEFT JOIN communities c ON c.id = g.community_id
         WHERE g.tenant_id = ?`,
        [params.tenantId]
      );
    }
    const targetJids = params.groupJids || [];
    if (!targetJids.length) return [];
    const ph = targetJids.map(() => '?').join(',');
    return await this.findAll<any>(
      `SELECT g.group_jid, g.name, g.assigned_instance_id, g.bot_is_admin, g.participants_count, g.invite_url, g.config_json, c.name AS community_name
       FROM whatsapp_groups g
       LEFT JOIN communities c ON c.id = g.community_id
       WHERE g.tenant_id = ? AND g.group_jid IN (${ph})`,
      [params.tenantId, ...targetJids]
    );
  }

  public async findGroupComplianceForPost(tenantId: string, groupJid: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT description, config_json FROM whatsapp_groups WHERE tenant_id = ? AND group_jid = ? LIMIT 1`,
      [tenantId, groupJid]
    );
  }

  public async incrementPostItemSendStats(itemId: string): Promise<void> {
    await this.run(`UPDATE post_list_items SET send_count = send_count + 1, last_sent_at = ? WHERE id = ?`, [
      this.nowUtc(),
      itemId,
    ]);
  }

  public async updatePostListAfterRun(params: {
    listId: string;
    tenantId: string;
    nextIndex: number;
    chipRrCursor: number;
    lastSentKeysJson: string;
    status: string;
    sentCount: number;
    failedCount: number;
  }): Promise<void> {
    await this.run(
      `UPDATE post_lists SET
        current_item_index = ?,
        chip_rr_cursor = ?,
        last_sent_message_keys_json = ?,
        status = ?,
        total_runs = total_runs + 1,
        total_messages_sent = total_messages_sent + ?,
        total_failures = total_failures + ?,
        last_run_at = CURRENT_TIMESTAMP
       WHERE id = ? AND tenant_id = ?`,
      [
        params.nextIndex,
        params.chipRrCursor,
        params.lastSentKeysJson,
        params.status,
        params.sentCount,
        params.failedCount,
        params.listId,
        params.tenantId,
      ]
    );
  }

  public async findDispatchLogById(logId: string, tenantId: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT * FROM post_dispatch_logs WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [logId, tenantId]
    );
  }

  public async findTargetGroupForRetry(tenantId: string, groupJid: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT g.group_jid, g.name, g.assigned_instance_id, g.bot_is_admin, g.participants_count, g.invite_url, c.name AS community_name
       FROM whatsapp_groups g
       LEFT JOIN communities c ON c.id = g.community_id
       WHERE g.tenant_id = ? AND g.group_jid = ? LIMIT 1`,
      [tenantId, groupJid]
    );
  }

  public async updatePostListAfterSingleRetry(listId: string, lastSentKeysJson: string): Promise<void> {
    await this.run(
      `UPDATE post_lists SET total_messages_sent = total_messages_sent + 1, last_sent_message_keys_json = ? WHERE id = ?`,
      [lastSentKeysJson, listId]
    );
  }
}

export const postsRepository = new PostsRepository();
