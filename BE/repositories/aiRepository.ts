import { toSqlUtcDate } from '../../BD/adapters/SqlDialectHelper.js';
import type { UnitOfWorkClient } from '../../BD/ports/DatabaseAdapter.js';
import { BaseRepository } from './baseRepository.js';

export class AiRepository extends BaseRepository {
  // === Tenant AI Routes & Credentials ===
  public async listRoutesWithCredentials(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT r.*, c.label AS credential_label, c.key_preview AS credential_key_preview
       FROM tenant_ai_routes r
       LEFT JOIN tenant_api_credentials c ON c.id = r.credential_id AND c.tenant_id = r.tenant_id
       WHERE r.tenant_id = ?
       ORDER BY r.priority_order ASC, r.created_at ASC`,
      [tenantId]
    );
  }

  public async listEnabledRoutes(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT * FROM tenant_ai_routes
       WHERE tenant_id = ? AND is_enabled = 1
       ORDER BY priority_order ASC, created_at ASC`,
      [tenantId]
    );
  }

  public async listEnabledAudioRoutes(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT * FROM tenant_ai_routes
       WHERE tenant_id = ? AND is_enabled = 1
         AND (tier = 'free' OR provider = 'groq')
         AND (modality_scope = 'audio' OR LOWER(model_id) LIKE '%whisper%')
       ORDER BY priority_order ASC`,
      [tenantId]
    );
  }

  public async replaceTenantRoutes(
    tenantId: string,
    routes: Array<{
      id: string;
      priorityOrder: number;
      provider: string;
      credentialId: string | null;
      modelId: string;
      tier: string;
      modalityScope: string;
      customBaseUrl: string | null;
      isEnabled: boolean;
    }>
  ): Promise<void> {
    await this.transaction(async (tx) => {
      await this.run(`DELETE FROM tenant_ai_routes WHERE tenant_id = ?`, [tenantId], tx);
      for (const r of routes) {
        await this.run(
          `INSERT INTO tenant_ai_routes (
            id, tenant_id, priority_order, provider, credential_id, model_id,
            tier, modality_scope, custom_base_url, is_enabled
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            r.id,
            tenantId,
            r.priorityOrder,
            r.provider,
            r.credentialId,
            r.modelId,
            r.tier,
            r.modalityScope,
            r.customBaseUrl,
            r.isEnabled ? 1 : 0,
          ],
          tx
        );
      }
    });
  }

  public async findCredentialIdForTenant(credentialId: string, tenantId: string): Promise<string | null> {
    const row = await this.findOne<{ id: string }>(
      `SELECT id FROM tenant_api_credentials WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [credentialId, tenantId]
    );
    return row?.id ?? null;
  }

  public async findEncryptedKeyById(credentialId: string, tenantId: string): Promise<string | null> {
    const row = await this.findOne<{ encrypted_key: string }>(
      `SELECT encrypted_key FROM tenant_api_credentials WHERE id = ? AND tenant_id = ? AND is_active = 1 LIMIT 1`,
      [credentialId, tenantId]
    );
    return row?.encrypted_key ?? null;
  }

  public async findLatestEncryptedKeyByProvider(tenantId: string, provider: string): Promise<string | null> {
    const row = await this.findOne<{ encrypted_key: string }>(
      `SELECT encrypted_key FROM tenant_api_credentials
       WHERE tenant_id = ? AND provider = ? AND is_active = 1
       ORDER BY updated_at DESC LIMIT 1`,
      [tenantId, provider]
    );
    return row?.encrypted_key ?? null;
  }

  public async listActiveCredentials(tenantId: string): Promise<
    Array<{
      id: string;
      provider: string;
      label: string;
      key_preview: string;
      encrypted_key: string;
      is_active: number | boolean;
    }>
  > {
    return await this.findAll<any>(
      `SELECT id, provider, label, key_preview, encrypted_key, is_active
       FROM tenant_api_credentials
       WHERE tenant_id = ? AND is_active = 1
       ORDER BY updated_at DESC`,
      [tenantId]
    );
  }

  public async listGroupAiSummary(tenantId: string): Promise<
    Array<{
      group_jid: string;
      name: string;
      config_json: string | null;
      bot_is_admin: number | boolean;
    }>
  > {
    return await this.findAll<any>(
      `SELECT group_jid, name, config_json, bot_is_admin
       FROM whatsapp_groups
       WHERE tenant_id = ?
       ORDER BY name ASC`,
      [tenantId]
    );
  }

  public async markRouteSuccess(routeId: string, latencyMs: number): Promise<void> {
    await this.run(
      `UPDATE tenant_ai_routes SET cooldown_until = NULL, last_error = NULL, last_latency_ms = ? WHERE id = ?`,
      [Math.max(1, Math.round(latencyMs)), routeId]
    );
  }

  public async markRouteFailure(routeId: string, cooldownSec: number, errorMessage: string): Promise<void> {
    const cooldownUntil = toSqlUtcDate(new Date(Date.now() + Math.max(1, cooldownSec) * 1000));
    await this.run(
      `UPDATE tenant_ai_routes SET cooldown_until = ?, last_error = ? WHERE id = ?`,
      [cooldownUntil, errorMessage, routeId]
    );
  }

  // === Tenant AI Config & Gemini Key Persistence ===
  public async saveGeminiCredentialTransaction(params: {
    tenantId: string;
    newCredId: string;
    rawVal: string | null;
    encryptedKey: string | null;
    keyHash: string | null;
    keyPreview: string | null;
  }): Promise<string | null> {
    return await this.transaction(async (tx) => {
      await this.run(`UPDATE tenants SET gemini_api_key = ? WHERE id = ?`, [params.encryptedKey, params.tenantId], tx);
      if (params.rawVal && params.encryptedKey) {
        const existing = await this.findOne<{ id: string }>(
          `SELECT id FROM tenant_api_credentials WHERE tenant_id = ? AND provider = 'gemini' AND label = 'Gemini Principal' LIMIT 1`,
          [params.tenantId],
          tx
        );
        if (existing) {
          await this.run(
            `UPDATE tenant_api_credentials
             SET encrypted_key = ?, key_hash = ?, key_preview = ?, is_active = 1, last_verified_at = ?
             WHERE id = ?`,
            [params.encryptedKey, params.keyHash, params.keyPreview, this.nowUtc(), existing.id],
            tx
          );
        } else {
          await this.run(
            `INSERT INTO tenant_api_credentials (
              id, tenant_id, provider, label, encrypted_key, key_hash, key_preview, is_active, last_verified_at
            ) VALUES (?, ?, 'gemini', 'Gemini Principal', ?, ?, ?, 1, ?)`,
            [params.newCredId, params.tenantId, params.encryptedKey, params.keyHash, params.keyPreview, this.nowUtc()],
            tx
          );
        }
      } else if (params.rawVal === null) {
        await this.run(
          `DELETE FROM tenant_api_credentials WHERE tenant_id = ? AND provider = 'gemini'`,
          [params.tenantId],
          tx
        );
      }
      const verify = await this.findOne<{ gemini_api_key: string | null }>(
        `SELECT gemini_api_key FROM tenants WHERE id = ? LIMIT 1`,
        [params.tenantId],
        tx
      );
      return verify?.gemini_api_key ?? null;
    });
  }

  public async updateTenantAiFields(params: {
    tenantId: string;
    aiName: string | null;
    aiRoleTitle: string | null;
    aiTemperature: number | null;
    aiAutoAnalyzeMedia: boolean | null;
    aiSystemPrompt: string | null;
    aiKnowledgeBase: string | null;
    aiPersonality: string | null;
    aiSplitMessages: boolean | null;
    aiTypingSimulation: boolean | null;
  }, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(
      `UPDATE tenants
       SET ai_name = COALESCE(?, ai_name),
           ai_role_title = COALESCE(?, ai_role_title),
           ai_temperature = COALESCE(?, ai_temperature),
           ai_auto_analyze_media = COALESCE(?, ai_auto_analyze_media),
           ai_system_prompt = COALESCE(?, ai_system_prompt),
           ai_knowledge_base = COALESCE(?, ai_knowledge_base),
           ai_personality = COALESCE(?, ai_personality),
           ai_split_messages = COALESCE(?, ai_split_messages),
           ai_typing_simulation = COALESCE(?, ai_typing_simulation)
       WHERE id = ?`,
      [
        params.aiName,
        params.aiRoleTitle,
        params.aiTemperature,
        params.aiAutoAnalyzeMedia === null ? null : params.aiAutoAnalyzeMedia ? 1 : 0,
        params.aiSystemPrompt,
        params.aiKnowledgeBase,
        params.aiPersonality,
        params.aiSplitMessages === null ? null : params.aiSplitMessages ? 1 : 0,
        params.aiTypingSimulation === null ? null : params.aiTypingSimulation ? 1 : 0,
        params.tenantId,
      ],
      tx
    );
  }

  // === Chat Memory ===
  public async insertChatMemory(params: {
    id: string;
    tenantId: string;
    groupJid: string;
    senderJid?: string | null;
    senderName?: string | null;
    role: 'user' | 'model' | 'system';
    messageText: string;
  }): Promise<void> {
    await this.run(
      `INSERT INTO ai_chat_memory (id, tenant_id, group_jid, sender_jid, sender_name, role, message_text)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        params.id,
        params.tenantId,
        params.groupJid,
        params.senderJid || null,
        params.senderName || null,
        params.role,
        params.messageText,
      ]
    );
  }

  public async listRecentChatMemory(tenantId: string, groupJid: string, limit = 12): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT sender_jid, sender_name, role, message_text FROM ai_chat_memory
       WHERE tenant_id = ? AND group_jid = ?
       ORDER BY created_at DESC LIMIT ?`,
      [tenantId, groupJid, limit]
    );
  }

  public async clearChatMemory(tenantId: string, groupJid: string): Promise<void> {
    await this.run(`DELETE FROM ai_chat_memory WHERE tenant_id = ? AND group_jid = ?`, [tenantId, groupJid]);
  }

  public async getMemoryStats(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT group_jid, COUNT(*) AS messages_count, MAX(created_at) AS last_at
       FROM ai_chat_memory WHERE tenant_id = ? GROUP BY group_jid ORDER BY last_at DESC LIMIT 50`,
      [tenantId]
    );
  }

  // === Usage Events ===
  public async insertUsageEvent(params: {
    id: string;
    tenantId: string;
    feature: string;
    provider: string | null;
    routeId: string | null;
    modelUsed: string;
    keySource: string;
    groupJid: string | null;
    promptChars: number;
    replyChars: number;
    estimatedTokens: number;
    estimatedCostUsd: number;
    savedByCache: number;
    tokensSavedEstimate: number;
  }): Promise<void> {
    await this.run(
      `INSERT INTO ai_usage_events (
        id, tenant_id, feature, provider, route_id, model_used, key_source, group_jid,
        prompt_chars, reply_chars, estimated_tokens, estimated_cost_usd, saved_by_cache, tokens_saved_estimate
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.id,
        params.tenantId,
        params.feature,
        params.provider,
        params.routeId,
        params.modelUsed,
        params.keySource,
        params.groupJid,
        params.promptChars,
        params.replyChars,
        params.estimatedTokens,
        params.estimatedCostUsd,
        params.savedByCache,
        params.tokensSavedEstimate,
      ]
    );
  }

  public async listUsageEventsSince(tenantId: string, days: number): Promise<any[]> {
    const cutoff = toSqlUtcDate(new Date(Date.now() - Math.max(1, days) * 86_400_000));
    return await this.findAll<any>(
      `SELECT feature, model_used, estimated_tokens, estimated_cost_usd, saved_by_cache, tokens_saved_estimate, created_at
       FROM ai_usage_events
       WHERE tenant_id = ? AND created_at >= ?
       ORDER BY created_at ASC`,
      [tenantId, cutoff]
    );
  }

  // === RAG Knowledge Base ===
  public async listKnowledgeDocs(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT * FROM ai_knowledge_docs WHERE tenant_id = ? ORDER BY updated_at DESC`,
      [tenantId]
    );
  }

  public async insertKnowledgeDoc(params: {
    id: string;
    tenantId: string;
    groupJid: string | null;
    title: string;
    content: string;
    charCount: number;
    isActive: boolean;
  }): Promise<void> {
    await this.run(
      `INSERT INTO ai_knowledge_docs (id, tenant_id, group_jid, title, content, char_count, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        params.id,
        params.tenantId,
        params.groupJid,
        params.title,
        params.content,
        params.charCount,
        params.isActive ? 1 : 0,
      ]
    );
  }

  public async updateKnowledgeDocFields(
    tenantId: string,
    id: string,
    patch: { title?: string; content?: string; groupJid?: string | null; isActive?: boolean }
  ): Promise<void> {
    const sets: string[] = [];
    const vals: any[] = [];
    if (patch.title !== undefined) {
      sets.push('title = ?');
      vals.push(patch.title.trim().slice(0, 175));
    }
    if (patch.content !== undefined) {
      const clean = patch.content.trim();
      sets.push('content = ?', 'char_count = ?');
      vals.push(clean, clean.length);
    }
    if (patch.groupJid !== undefined) {
      sets.push('group_jid = ?');
      vals.push(patch.groupJid ? patch.groupJid.trim() : null);
    }
    if (patch.isActive !== undefined) {
      sets.push('is_active = ?');
      vals.push(patch.isActive ? 1 : 0);
    }
    if (!sets.length) return;
    vals.push(id, tenantId);
    await this.run(`UPDATE ai_knowledge_docs SET ${sets.join(', ')} WHERE id = ? AND tenant_id = ?`, vals);
  }

  public async deleteKnowledgeDoc(tenantId: string, id: string): Promise<void> {
    await this.run(`DELETE FROM ai_knowledge_docs WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
  }

  public async listActiveKnowledgeDocsForContext(tenantId: string, groupJid: string | null): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, group_jid, title, content
       FROM ai_knowledge_docs
       WHERE tenant_id = ? AND is_active = 1 AND (group_jid IS NULL OR group_jid = ?)`,
      [tenantId, groupJid || '']
    );
  }
}

export const aiRepository = new AiRepository();
