import type { UnitOfWorkClient } from '../../BD/ports/DatabaseAdapter.js';
import { BaseRepository } from './baseRepository.js';

export class TenantRepository extends BaseRepository {
  public async exists(tenantId: string, tx?: UnitOfWorkClient): Promise<boolean> {
    const row = await this.findOne<any>(`SELECT id FROM tenants WHERE id = ? LIMIT 1`, [tenantId], tx);
    return Boolean(row);
  }

  public async findById(tenantId: string, tx?: UnitOfWorkClient): Promise<any | null> {
    return await this.findOne<any>(`SELECT * FROM tenants WHERE id = ? LIMIT 1`, [tenantId], tx);
  }

  public async findPlanById(planId: string, tx?: UnitOfWorkClient): Promise<any | null> {
    return await this.findOne<any>(`SELECT * FROM plans WHERE id = ? LIMIT 1`, [planId], tx);
  }

  public async findActiveCredentialEncryptedKey(
    tenantId: string,
    provider: string,
    tx?: UnitOfWorkClient
  ): Promise<string | null> {
    const row = await this.findOne<{ encrypted_key: string }>(
      `SELECT encrypted_key FROM tenant_api_credentials
       WHERE tenant_id = ? AND provider = ? AND is_active = 1
       ORDER BY updated_at DESC LIMIT 1`,
      [tenantId, provider],
      tx
    );
    return row?.encrypted_key ?? null;
  }

  public async incrementAiUsage(tenantId: string, currentMonth: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(
      `UPDATE tenants
       SET ai_usage_count = CASE WHEN ai_usage_month = ? THEN COALESCE(ai_usage_count, 0) + 1 ELSE 1 END,
           ai_usage_month = ?
       WHERE id = ?`,
      [currentMonth, currentMonth, tenantId],
      tx
    );
  }

  public async getGlobalSettingsJson(tenantId: string, tx?: UnitOfWorkClient): Promise<string | null> {
    const row = await this.findOne<{ global_settings_json: string | null }>(
      `SELECT global_settings_json FROM tenants WHERE id = ? LIMIT 1`,
      [tenantId],
      tx
    );
    return row ? (row.global_settings_json ?? '{}') : null;
  }

  public async updateGlobalSettingsJson(tenantId: string, json: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(`UPDATE tenants SET global_settings_json = ? WHERE id = ?`, [json, tenantId], tx);
  }

  public async setGeminiApiKey(tenantId: string, encryptedKey: string | null, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(`UPDATE tenants SET gemini_api_key = ? WHERE id = ?`, [encryptedKey, tenantId], tx);
  }

  public async listGroupConfigsForTenant(tenantId: string, tx?: UnitOfWorkClient): Promise<Array<{ id: string; config_json: string | null }>> {
    return await this.findAll<{ id: string; config_json: string | null }>(
      `SELECT id, config_json FROM whatsapp_groups WHERE tenant_id = ?`,
      [tenantId],
      tx
    );
  }

  public async findPlanByIdOrSlug(planId: string, tx?: UnitOfWorkClient): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT * FROM plans WHERE id = ? OR slug = ? LIMIT 1`,
      [planId, planId],
      tx
    );
  }

  public async listActivePlans(tx?: UnitOfWorkClient): Promise<any[]> {
    return await this.findAll<any>(`SELECT * FROM plans WHERE is_active = 1 ORDER BY sort_order ASC`, [], tx);
  }

  public async findDefaultTrialPlanId(tx?: UnitOfWorkClient): Promise<string> {
    const row = await this.findOne<{ id: string }>(
      `SELECT id FROM plans ORDER BY sort_order ASC LIMIT 1`,
      [],
      tx
    );
    return row?.id || 'plan_starter';
  }
}

export const tenantRepository = new TenantRepository();
