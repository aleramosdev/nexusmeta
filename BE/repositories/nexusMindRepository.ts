import { v4 as uuidv4 } from 'uuid';
import { BaseRepository } from './baseRepository.js';

export type GroupMemoryType = 'fact' | 'slang' | 'topic' | 'vibe' | 'rule' | 'inside_joke';
export type GroupMomentType = 'quote' | 'meme' | 'milestone' | 'funny' | 'highlight';

export interface GroupMemoryRow {
  id: string;
  tenant_id: string;
  group_jid: string;
  memory_type: GroupMemoryType;
  content_key: string;
  content_value: string;
  confidence: number;
  hit_count: number;
  source_member_name: string | null;
  is_pinned: number | boolean;
  last_seen_at: string;
  created_at: string;
}

export interface PersonProfileRow {
  id: string;
  tenant_id: string;
  scope_group_jid: string;
  person_jid: string;
  person_phone: string | null;
  display_name: string | null;
  is_admin_identity: number | boolean;
  nicknames_json: string | null;
  traits_json: string | null;
  interests_json: string | null;
  facts_json: string | null;
  humor_affinity: number;
  interactions_count: number;
  last_interaction_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GroupMomentRow {
  id: string;
  tenant_id: string;
  group_jid: string;
  group_name: string | null;
  moment_type: GroupMomentType;
  title: string;
  quote_text: string;
  author_jid: string | null;
  author_name: string | null;
  meme_top_text: string | null;
  meme_bottom_text: string | null;
  reactions_score: number;
  shared_count: number;
  created_at: string;
}

export const ADMIN_CROSS_GROUP_SCOPE = '__ADMIN_GLOBAL__';

class NexusMindRepository extends BaseRepository {
  // === Memórias Individuais do Grupo ===
  public async upsertGroupMemory(params: {
    tenantId: string;
    groupJid: string;
    memoryType: GroupMemoryType;
    contentKey: string;
    contentValue: string;
    confidence?: number;
    sourceMemberName?: string | null;
    isPinned?: boolean;
  }): Promise<string> {
    const id = uuidv4();
    const now = this.nowUtc();
    const cleanKey = params.contentKey.trim().toLowerCase().slice(0, 150);
    const cleanVal = params.contentValue.trim().slice(0, 1200);
    await this.run(
      `INSERT INTO ai_group_memories (
        id, tenant_id, group_jid, memory_type, content_key, content_value,
        confidence, hit_count, source_member_name, is_pinned, last_seen_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
      ${this.upsertClause(['tenant_id', 'group_jid', 'memory_type', 'content_key'], [
        { column: 'content_value' },
        { column: 'hit_count', expr: 'hit_count + 1' },
        { column: 'confidence', expr: 'CASE WHEN confidence < 0.98 THEN confidence + 0.05 ELSE 0.99 END' },
        { column: 'last_seen_at' },
        ...(params.isPinned !== undefined ? [{ column: 'is_pinned' }] : []),
      ])}`,
      [
        id,
        params.tenantId,
        params.groupJid,
        params.memoryType,
        cleanKey,
        cleanVal,
        params.confidence ?? 0.75,
        params.sourceMemberName || null,
        params.isPinned ? 1 : 0,
        now,
      ]
    );
    return id;
  }

  public async listGroupMemories(tenantId: string, groupJid: string, limit = 40): Promise<GroupMemoryRow[]> {
    return await this.findAll<GroupMemoryRow>(
      `SELECT * FROM ai_group_memories
       WHERE tenant_id = ? AND group_jid = ?
       ORDER BY is_pinned DESC, hit_count DESC, last_seen_at DESC
       LIMIT ?`,
      [tenantId, groupJid, Math.min(200, Math.max(1, limit))]
    );
  }

  public async deleteGroupMemory(tenantId: string, id: string): Promise<boolean> {
    const res = await this.run(`DELETE FROM ai_group_memories WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
    return res.affectedRows > 0;
  }

  public async pinGroupMemory(tenantId: string, id: string, isPinned: boolean): Promise<boolean> {
    const res = await this.run(
      `UPDATE ai_group_memories SET is_pinned = ? WHERE id = ? AND tenant_id = ?`,
      [isPinned ? 1 : 0, id, tenantId]
    );
    return res.affectedRows > 0;
  }

  // === Perfis de Pessoas (Isolado por Grupo + Identidade Cross-Group para Admins) ===
  public async findPersonProfile(
    tenantId: string,
    scopeGroupJid: string,
    personJid: string,
    personPhone?: string | null
  ): Promise<PersonProfileRow | null> {
    const byJid = await this.findOne<PersonProfileRow>(
      `SELECT * FROM ai_person_profiles
       WHERE tenant_id = ? AND scope_group_jid = ? AND person_jid = ? LIMIT 1`,
      [tenantId, scopeGroupJid, personJid]
    );
    if (byJid) return byJid;
    if (personPhone) {
      return await this.findOne<PersonProfileRow>(
        `SELECT * FROM ai_person_profiles
         WHERE tenant_id = ? AND scope_group_jid = ? AND person_phone = ? LIMIT 1`,
        [tenantId, scopeGroupJid, personPhone]
      );
    }
    return null;
  }

  public async upsertPersonProfile(params: {
    tenantId: string;
    scopeGroupJid: string;
    personJid: string;
    personPhone?: string | null;
    displayName?: string | null;
    isAdminIdentity?: boolean;
    nicknames?: string[];
    traits?: string[];
    interests?: string[];
    facts?: string[];
    humorDelta?: number;
  }): Promise<PersonProfileRow> {
    const existing = await this.findPersonProfile(
      params.tenantId,
      params.scopeGroupJid,
      params.personJid,
      params.personPhone
    );
    const now = this.nowUtc();

    const mergeUnique = (rawJson: string | null | undefined, incoming?: string[], max = 16): string[] => {
      let cur: string[] = [];
      try {
        const parsed = JSON.parse(rawJson || '[]');
        if (Array.isArray(parsed)) cur = parsed.map(String);
      } catch {}
      const set = new Set(cur);
      for (const item of incoming || []) {
        const clean = String(item || '').trim().slice(0, 140);
        if (clean) set.add(clean);
      }
      return Array.from(set).slice(-max);
    };

    if (existing) {
      const nextNicknames = mergeUnique(existing.nicknames_json, params.nicknames, 8);
      const nextTraits = mergeUnique(existing.traits_json, params.traits, 12);
      const nextInterests = mergeUnique(existing.interests_json, params.interests, 14);
      const nextFacts = mergeUnique(existing.facts_json, params.facts, 20);
      const nextHumor = Math.max(0, Math.min(100, Number(existing.humor_affinity || 50) + Number(params.humorDelta || 0)));

      await this.run(
        `UPDATE ai_person_profiles
         SET display_name = COALESCE(?, display_name),
             person_phone = COALESCE(?, person_phone),
             is_admin_identity = CASE WHEN ? = 1 THEN 1 ELSE is_admin_identity END,
             nicknames_json = ?,
             traits_json = ?,
             interests_json = ?,
             facts_json = ?,
             humor_affinity = ?,
             interactions_count = interactions_count + 1,
             last_interaction_at = ?,
             updated_at = ?
         WHERE id = ? AND tenant_id = ?`,
        [
          params.displayName || null,
          params.personPhone || null,
          params.isAdminIdentity ? 1 : 0,
          JSON.stringify(nextNicknames),
          JSON.stringify(nextTraits),
          JSON.stringify(nextInterests),
          JSON.stringify(nextFacts),
          nextHumor,
          now,
          now,
          existing.id,
          params.tenantId,
        ]
      );
      return (await this.findOne<PersonProfileRow>(`SELECT * FROM ai_person_profiles WHERE id = ?`, [existing.id]))!;
    }

    const id = uuidv4();
    await this.run(
      `INSERT INTO ai_person_profiles (
        id, tenant_id, scope_group_jid, person_jid, person_phone, display_name, is_admin_identity,
        nicknames_json, traits_json, interests_json, facts_json, humor_affinity, interactions_count, last_interaction_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        id,
        params.tenantId,
        params.scopeGroupJid,
        params.personJid,
        params.personPhone || null,
        params.displayName || null,
        params.isAdminIdentity ? 1 : 0,
        JSON.stringify(mergeUnique(null, params.nicknames, 8)),
        JSON.stringify(mergeUnique(null, params.traits, 12)),
        JSON.stringify(mergeUnique(null, params.interests, 14)),
        JSON.stringify(mergeUnique(null, params.facts, 20)),
        Math.max(0, Math.min(100, 50 + Number(params.humorDelta || 0))),
        now,
      ]
    );
    return (await this.findOne<PersonProfileRow>(`SELECT * FROM ai_person_profiles WHERE id = ?`, [id]))!;
  }

  public async listPersonProfiles(tenantId: string, scopeGroupJid: string, limit = 50): Promise<PersonProfileRow[]> {
    return await this.findAll<PersonProfileRow>(
      `SELECT * FROM ai_person_profiles
       WHERE tenant_id = ? AND scope_group_jid = ?
       ORDER BY interactions_count DESC, updated_at DESC
       LIMIT ?`,
      [tenantId, scopeGroupJid, Math.min(200, Math.max(1, limit))]
    );
  }

  public async deletePersonProfile(tenantId: string, id: string): Promise<boolean> {
    const res = await this.run(`DELETE FROM ai_person_profiles WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
    return res.affectedRows > 0;
  }

  // === Momentos & Hall da Fama / Memes do Grupo ===
  public async createGroupMoment(params: {
    tenantId: string;
    groupJid: string;
    groupName?: string | null;
    momentType: GroupMomentType;
    title: string;
    quoteText: string;
    authorJid?: string | null;
    authorName?: string | null;
    memeTopText?: string | null;
    memeBottomText?: string | null;
    reactionsScore?: number;
  }): Promise<GroupMomentRow> {
    const id = uuidv4();
    await this.run(
      `INSERT INTO ai_group_moments (
        id, tenant_id, group_jid, group_name, moment_type, title, quote_text,
        author_jid, author_name, meme_top_text, meme_bottom_text, reactions_score
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        params.tenantId,
        params.groupJid,
        params.groupName || null,
        params.momentType,
        params.title.trim().slice(0, 175),
        params.quoteText.trim().slice(0, 1000),
        params.authorJid || null,
        params.authorName || null,
        params.memeTopText ? params.memeTopText.trim().slice(0, 150) : null,
        params.memeBottomText ? params.memeBottomText.trim().slice(0, 150) : null,
        Math.max(1, Number(params.reactionsScore || 1)),
      ]
    );
    return (await this.findOne<GroupMomentRow>(`SELECT * FROM ai_group_moments WHERE id = ?`, [id]))!;
  }

  public async listGroupMoments(tenantId: string, groupJid: string, limit = 30): Promise<GroupMomentRow[]> {
    return await this.findAll<GroupMomentRow>(
      `SELECT * FROM ai_group_moments
       WHERE tenant_id = ? AND group_jid = ?
       ORDER BY created_at DESC
       LIMIT ?`,
      [tenantId, groupJid, Math.min(100, Math.max(1, limit))]
    );
  }

  public async deleteGroupMoment(tenantId: string, id: string): Promise<boolean> {
    const res = await this.run(`DELETE FROM ai_group_moments WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
    return res.affectedRows > 0;
  }

  public async getBrainOverviewStats(tenantId: string) {
    const [memoriesCount, groupPeopleCount, adminCrossProfilesCount, momentsCount] = await Promise.all([
      this.countRows(`SELECT COUNT(*) AS cnt FROM ai_group_memories WHERE tenant_id = ?`, [tenantId]),
      this.countRows(
        `SELECT COUNT(*) AS cnt FROM ai_person_profiles WHERE tenant_id = ? AND scope_group_jid != ?`,
        [tenantId, ADMIN_CROSS_GROUP_SCOPE]
      ),
      this.countRows(
        `SELECT COUNT(*) AS cnt FROM ai_person_profiles WHERE tenant_id = ? AND scope_group_jid = ?`,
        [tenantId, ADMIN_CROSS_GROUP_SCOPE]
      ),
      this.countRows(`SELECT COUNT(*) AS cnt FROM ai_group_moments WHERE tenant_id = ?`, [tenantId]),
    ]);
    return {
      memoriesCount,
      groupPeopleCount,
      adminCrossProfilesCount,
      momentsCount,
    };
  }
}

export const nexusMindRepository = new NexusMindRepository();
