import { v4 as uuidv4 } from 'uuid';
import { BaseRepository } from './baseRepository.js';

export interface TrackedLinkRow {
  id: string;
  tenant_id: string;
  short_code: string;
  target_url: string;
  post_list_id: string | null;
  post_item_id: string | null;
  group_jid: string | null;
  group_name: string | null;
  variant_key: string;
  clicks_count: number;
  unique_clicks_count: number;
  created_at: string;
}

export interface OfferClonerRuleRow {
  id: string;
  tenant_id: string;
  name: string;
  source_group_jids_json: string;
  target_group_jids_json: string;
  affiliate_tags_json: string | null;
  rewrite_with_ai: number | boolean;
  post_to_status: number | boolean;
  trigger_keywords_json: string | null;
  min_delay_sec: number;
  cloned_count: number;
  last_cloned_at: string | null;
  is_active: number | boolean;
  created_at: string;
}

class GrowthPostsRepository extends BaseRepository {
  public async createTrackedLink(params: {
    tenantId: string;
    shortCode: string;
    targetUrl: string;
    postListId?: string | null;
    postItemId?: string | null;
    groupJid?: string | null;
    groupName?: string | null;
    variantKey?: string;
  }): Promise<string> {
    const id = uuidv4();
    await this.run(
      `INSERT INTO tracked_links (
        id, tenant_id, short_code, target_url, post_list_id, post_item_id, group_jid, group_name, variant_key
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        params.tenantId,
        params.shortCode,
        params.targetUrl,
        params.postListId || null,
        params.postItemId || null,
        params.groupJid || null,
        params.groupName || null,
        params.variantKey || 'A',
      ]
    );
    return id;
  }

  public async findTrackedLinkByCode(shortCode: string): Promise<TrackedLinkRow | null> {
    return await this.findOne<TrackedLinkRow>(
      `SELECT * FROM tracked_links WHERE short_code = ? LIMIT 1`,
      [shortCode]
    );
  }

  public async recordTrackedClick(params: {
    trackedLinkId: string;
    ipHash: string;
    userAgentFamily: string;
  }): Promise<{ isUnique: boolean }> {
    const existing = await this.findOne<{ id: string }>(
      `SELECT id FROM tracked_link_clicks WHERE tracked_link_id = ? AND ip_hash = ? LIMIT 1`,
      [params.trackedLinkId, params.ipHash]
    );
    const isUnique = !existing;
    await this.run(
      `INSERT INTO tracked_link_clicks (id, tracked_link_id, ip_hash, user_agent_family) VALUES (?, ?, ?, ?)`,
      [uuidv4(), params.trackedLinkId, params.ipHash, params.userAgentFamily]
    );
    await this.run(
      `UPDATE tracked_links
       SET clicks_count = clicks_count + 1,
           unique_clicks_count = unique_clicks_count + ?
       WHERE id = ?`,
      [isUnique ? 1 : 0, params.trackedLinkId]
    );
    return { isUnique };
  }

  public async listTrackedLinks(tenantId: string, limit = 100): Promise<TrackedLinkRow[]> {
    return await this.findAll<TrackedLinkRow>(
      `SELECT * FROM tracked_links WHERE tenant_id = ? ORDER BY clicks_count DESC, created_at DESC LIMIT ?`,
      [tenantId, Math.min(300, Math.max(1, limit))]
    );
  }

  public async deleteTrackedLink(tenantId: string, id: string): Promise<boolean> {
    await this.run(`DELETE FROM tracked_link_clicks WHERE tracked_link_id = ?`, [id]);
    const res = await this.run(`DELETE FROM tracked_links WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
    return res.affectedRows > 0;
  }

  // === Offer Cloner Rules ===
  public async listClonerRules(tenantId: string): Promise<OfferClonerRuleRow[]> {
    return await this.findAll<OfferClonerRuleRow>(
      `SELECT * FROM offer_cloner_rules WHERE tenant_id = ? ORDER BY created_at DESC`,
      [tenantId]
    );
  }

  public async listActiveClonerRules(tenantId: string): Promise<OfferClonerRuleRow[]> {
    return await this.findAll<OfferClonerRuleRow>(
      `SELECT * FROM offer_cloner_rules WHERE tenant_id = ? AND is_active = 1`,
      [tenantId]
    );
  }

  public async createClonerRule(params: {
    tenantId: string;
    name: string;
    sourceGroupJids: string[];
    targetGroupJids: string[];
    affiliateTags: Record<string, string>;
    rewriteWithAi: boolean;
    postToStatus: boolean;
    triggerKeywords: string[];
    minDelaySec: number;
  }): Promise<string> {
    const id = uuidv4();
    await this.run(
      `INSERT INTO offer_cloner_rules (
        id, tenant_id, name, source_group_jids_json, target_group_jids_json, affiliate_tags_json,
        rewrite_with_ai, post_to_status, trigger_keywords_json, min_delay_sec, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        id,
        params.tenantId,
        params.name,
        JSON.stringify(params.sourceGroupJids),
        JSON.stringify(params.targetGroupJids),
        JSON.stringify(params.affiliateTags || {}),
        params.rewriteWithAi ? 1 : 0,
        params.postToStatus ? 1 : 0,
        JSON.stringify(params.triggerKeywords || []),
        Math.max(5, Math.min(300, params.minDelaySec || 15)),
      ]
    );
    return id;
  }

  public async updateClonerRule(
    tenantId: string,
    id: string,
    patch: Partial<{
      name: string;
      sourceGroupJids: string[];
      targetGroupJids: string[];
      affiliateTags: Record<string, string>;
      rewriteWithAi: boolean;
      postToStatus: boolean;
      triggerKeywords: string[];
      minDelaySec: number;
      isActive: boolean;
    }>
  ): Promise<boolean> {
    const fields: string[] = [];
    const values: any[] = [];
    if (patch.name !== undefined) {
      fields.push('name = ?');
      values.push(patch.name);
    }
    if (patch.sourceGroupJids !== undefined) {
      fields.push('source_group_jids_json = ?');
      values.push(JSON.stringify(patch.sourceGroupJids));
    }
    if (patch.targetGroupJids !== undefined) {
      fields.push('target_group_jids_json = ?');
      values.push(JSON.stringify(patch.targetGroupJids));
    }
    if (patch.affiliateTags !== undefined) {
      fields.push('affiliate_tags_json = ?');
      values.push(JSON.stringify(patch.affiliateTags));
    }
    if (patch.rewriteWithAi !== undefined) {
      fields.push('rewrite_with_ai = ?');
      values.push(patch.rewriteWithAi ? 1 : 0);
    }
    if (patch.postToStatus !== undefined) {
      fields.push('post_to_status = ?');
      values.push(patch.postToStatus ? 1 : 0);
    }
    if (patch.triggerKeywords !== undefined) {
      fields.push('trigger_keywords_json = ?');
      values.push(JSON.stringify(patch.triggerKeywords));
    }
    if (patch.minDelaySec !== undefined) {
      fields.push('min_delay_sec = ?');
      values.push(Math.max(5, Math.min(300, patch.minDelaySec)));
    }
    if (patch.isActive !== undefined) {
      fields.push('is_active = ?');
      values.push(patch.isActive ? 1 : 0);
    }
    if (fields.length === 0) return false;
    values.push(id, tenantId);
    const res = await this.run(
      `UPDATE offer_cloner_rules SET ${fields.join(', ')} WHERE id = ? AND tenant_id = ?`,
      values
    );
    return res.affectedRows > 0;
  }

  public async incrementClonerCount(id: string): Promise<void> {
    await this.run(
      `UPDATE offer_cloner_rules SET cloned_count = cloned_count + 1, last_cloned_at = ? WHERE id = ?`,
      [this.nowUtc(), id]
    );
  }

  public async deleteClonerRule(tenantId: string, id: string): Promise<boolean> {
    const res = await this.run(`DELETE FROM offer_cloner_rules WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
    return res.affectedRows > 0;
  }
}

export const growthPostsRepository = new GrowthPostsRepository();
