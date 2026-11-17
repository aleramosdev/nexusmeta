import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../BD/connection.js';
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

class PostsRepository {
  public async listLists(tenantId: string): Promise<PostListRecord[]> {
    const rows = await query<any>(
      `SELECT l.*,
              (SELECT COUNT(*) FROM post_list_items i WHERE i.list_id = l.id AND i.tenant_id = l.tenant_id) AS items_count,
              (SELECT COUNT(*) FROM post_list_items i WHERE i.list_id = l.id AND i.tenant_id = l.tenant_id AND i.is_enabled = TRUE) AS enabled_items_count
       FROM post_lists l
       WHERE l.tenant_id = ?
       ORDER BY FIELD(l.status, 'active', 'paused', 'draft', 'completed', 'archived'), l.updated_at DESC`,
      [tenantId]
    ).catch(() => []);
    return rows.map(mapPostListRow);
  }

  public async findListById(tenantId: string, listId: string): Promise<PostListRecord | null> {
    const rows = await query<any>(
      `SELECT l.*,
              (SELECT COUNT(*) FROM post_list_items i WHERE i.list_id = l.id AND i.tenant_id = l.tenant_id) AS items_count,
              (SELECT COUNT(*) FROM post_list_items i WHERE i.list_id = l.id AND i.tenant_id = l.tenant_id AND i.is_enabled = TRUE) AS enabled_items_count
       FROM post_lists l
       WHERE l.id = ? AND l.tenant_id = ?
       LIMIT 1`,
      [listId, tenantId]
    ).catch(() => []);
    return rows.length ? mapPostListRow(rows[0]) : null;
  }

  public async getListRawRow(tenantId: string, listId: string): Promise<any | null> {
    const rows = await query<any>(`SELECT * FROM post_lists WHERE id = ? AND tenant_id = ? LIMIT 1`, [listId, tenantId]);
    return rows[0] || null;
  }

  public async listItems(tenantId: string, listId: string): Promise<PostListItemRecord[]> {
    const rows = await query<any>(
      `SELECT * FROM post_list_items WHERE tenant_id = ? AND list_id = ? ORDER BY sort_order ASC, created_at ASC`,
      [tenantId, listId]
    ).catch(() => []);
    return rows.map(mapPostItemRow);
  }

  public async findItemById(tenantId: string, listId: string, itemId: string): Promise<PostListItemRecord | null> {
    const rows = await query<any>(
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
    const nextRunAt =
      scheduleMode === 'interval' ? new Date(Date.now() + 60_000) : null;

    await exec(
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

    await exec(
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
    await exec(`DELETE FROM post_scheduled_cleanups WHERE list_id = ? AND tenant_id = ?`, [listId, tenantId]).catch(
      () => {}
    );
    await exec(`DELETE FROM post_list_items WHERE list_id = ? AND tenant_id = ?`, [listId, tenantId]);
    const res = await exec(`DELETE FROM post_lists WHERE id = ? AND tenant_id = ?`, [listId, tenantId]);
    return res.affectedRows > 0;
  }

  public async createItem(
    tenantId: string,
    listId: string,
    data: Partial<PostListItemRecord>
  ): Promise<PostListItemRecord> {
    const maxRows = await query<any>(
      `SELECT COALESCE(MAX(sort_order), -1) AS max_ord FROM post_list_items WHERE list_id = ? AND tenant_id = ?`,
      [listId, tenantId]
    ).catch(() => [{ max_ord: -1 }]);
    const sortOrder = data.sortOrder !== undefined ? Number(data.sortOrder) : Number(maxRows[0]?.max_ord ?? -1) + 1;
    const id = uuidv4();

    await exec(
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

    await exec(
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
    const res = await exec(
      `DELETE FROM post_list_items WHERE id = ? AND list_id = ? AND tenant_id = ?`,
      [itemId, listId, tenantId]
    );
    return res.affectedRows > 0;
  }

  public async reorderItems(tenantId: string, listId: string, orderedItemIds: string[]): Promise<void> {
    for (let idx = 0; idx < orderedItemIds.length; idx++) {
      await exec(
        `UPDATE post_list_items SET sort_order = ? WHERE id = ? AND list_id = ? AND tenant_id = ?`,
        [idx, orderedItemIds[idx], listId, tenantId]
      );
    }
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
    await exec(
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
    const rows = await query<any>(
      `SELECT * FROM post_dispatch_logs WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ${limit}`,
      params
    ).catch(() => []);
    return rows.map(mapPostLogRow);
  }

  public async getAnalyticsSummary(tenantId: string, days = 14): Promise<PostAnalyticsSummary> {
    const safeDays = Math.max(1, Math.min(90, Math.round(days)));
    const [listsAgg, itemsAgg, logsAgg, byChip, byGroup, byContentType, dailySeries] = await Promise.all([
      query<any>(
        `SELECT COUNT(*) AS total_lists, SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_lists
         FROM post_lists WHERE tenant_id = ?`,
        [tenantId]
      ).catch(() => [{}]),
      query<any>(
        `SELECT COUNT(*) AS total_items, AVG(ai_score) AS avg_ai_score FROM post_list_items WHERE tenant_id = ?`,
        [tenantId]
      ).catch(() => [{}]),
      query<any>(
        `SELECT
           SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) AS total_sent,
           SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS total_failed,
           SUM(CASE WHEN status = 'sent' AND DATE(created_at) = CURDATE() THEN 1 ELSE 0 END) AS sent_today
         FROM post_dispatch_logs WHERE tenant_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)`,
        [tenantId, safeDays]
      ).catch(() => [{}]),
      query<any>(
        `SELECT COALESCE(instance_id, 'unknown') AS instance_id,
                COALESCE(MAX(instance_name), 'Desconhecido') AS instance_name,
                SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) AS sent,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed
         FROM post_dispatch_logs
         WHERE tenant_id = ? AND status IN ('sent', 'failed') AND created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
         GROUP BY COALESCE(instance_id, 'unknown')
         ORDER BY sent DESC LIMIT 15`,
        [tenantId, safeDays]
      ).catch(() => []),
      query<any>(
        `SELECT group_jid,
                COALESCE(MAX(group_name), group_jid) AS group_name,
                SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) AS sent,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed
         FROM post_dispatch_logs
         WHERE tenant_id = ? AND status IN ('sent', 'failed') AND created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
         GROUP BY group_jid
         ORDER BY sent DESC LIMIT 15`,
        [tenantId, safeDays]
      ).catch(() => []),
      query<any>(
        `SELECT content_type, COUNT(*) AS sent
         FROM post_dispatch_logs
         WHERE tenant_id = ? AND status = 'sent' AND created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
         GROUP BY content_type ORDER BY sent DESC`,
        [tenantId, safeDays]
      ).catch(() => []),
      query<any>(
        `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day_date,
                SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) AS sent,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed
         FROM post_dispatch_logs
         WHERE tenant_id = ? AND status IN ('sent', 'failed') AND created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
         GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d')
         ORDER BY day_date ASC`,
        [tenantId, safeDays]
      ).catch(() => []),
    ]);

    const totalSent = Number(logsAgg[0]?.total_sent || 0);
    const totalFailed = Number(logsAgg[0]?.total_failed || 0);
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
      sentToday: Number(logsAgg[0]?.sent_today || 0),
      byChip: byChip.map((r: any) => ({
        instanceId: r.instance_id,
        instanceName: r.instance_name,
        sent: Number(r.sent || 0),
        failed: Number(r.failed || 0),
      })),
      byGroup: byGroup.map((r: any) => ({
        groupJid: r.group_jid,
        groupName: r.group_name,
        sent: Number(r.sent || 0),
        failed: Number(r.failed || 0),
      })),
      byContentType: byContentType.map((r: any) => ({
        contentType: r.content_type,
        sent: Number(r.sent || 0),
      })),
      dailySeries: dailySeries.map((r: any) => ({
        date: String(r.day_date),
        sent: Number(r.sent || 0),
        failed: Number(r.failed || 0),
      })),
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
    const deleteAt = new Date(Date.now() + mins * 60_000);
    await exec(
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
    return query<any>(
      `SELECT * FROM post_scheduled_cleanups
       WHERE status = 'pending' AND delete_at <= NOW()
       ORDER BY delete_at ASC LIMIT ${Math.max(1, Math.min(50, limit))}`
    ).catch(() => []);
  }

  public async markCleanupStatus(id: string, status: 'deleted' | 'failed', errorMessage?: string | null): Promise<void> {
    await exec(
      `UPDATE post_scheduled_cleanups SET status = ?, error_message = ? WHERE id = ?`,
      [status, errorMessage ? errorMessage.slice(0, 400) : null, id]
    ).catch(() => {});
  }
}

export const postsRepository = new PostsRepository();
