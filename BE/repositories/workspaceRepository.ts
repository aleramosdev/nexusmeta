import { BaseRepository } from './baseRepository.js';

export class WorkspaceRepository extends BaseRepository {
  public async listActivePlans(): Promise<any[]> {
    return await this.findAll<any>(`SELECT * FROM plans WHERE is_active = TRUE ORDER BY sort_order ASC`);
  }

  public async findActiveApiKeyByHash(keyHash: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT ak.*, t.subscription_status, t.trial_ends_at, t.subscription_ends_at
       FROM api_keys ak
       JOIN tenants t ON t.id = ak.tenant_id
       WHERE ak.key_hash = ? AND ak.is_active = TRUE
       LIMIT 1`,
      [keyHash]
    );
  }

  public async touchApiKeyUsage(keyId: string): Promise<void> {
    await this.run(`UPDATE api_keys SET last_used_at = ? WHERE id = ?`, [this.nowUtc(), keyId]).catch(() => {});
  }

  public async listGatewayGroups(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT group_jid, name, participants_count, bot_is_admin, community_id
       FROM whatsapp_groups WHERE tenant_id = ? ORDER BY name ASC`,
      [tenantId]
    );
  }

  public async listTenantCredentials(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, provider, label, key_preview, metadata_json, is_active, last_verified_at, created_at, updated_at
       FROM tenant_api_credentials
       WHERE tenant_id = ?
       ORDER BY provider ASC, updated_at DESC`,
      [tenantId]
    );
  }

  public async listTenantWorkflows(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT * FROM automation_workflows WHERE tenant_id = ? ORDER BY updated_at DESC`,
      [tenantId]
    );
  }

  public async listGroupAutoResponses(tenantId: string, groupJid: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, group_jid, trigger_words_json, match_mode, reply_type, reply_payload, is_active, hit_count, created_at
       FROM group_auto_responses WHERE tenant_id = ? AND (group_jid = ? OR group_jid = '*') ORDER BY created_at DESC`,
      [tenantId, groupJid]
    );
  }
}

export const workspaceRepository = new WorkspaceRepository();
