import type { UnitOfWorkClient } from '../../BD/ports/DatabaseAdapter.js';
import { BaseRepository } from './baseRepository.js';

export class CredentialsRepository extends BaseRepository {
  public async findByTenantProviderAndLabel(
    tenantId: string,
    provider: string,
    label: string,
    tx?: UnitOfWorkClient
  ): Promise<{ id: string } | null> {
    return await this.findOne<{ id: string }>(
      `SELECT id FROM tenant_api_credentials WHERE tenant_id = ? AND provider = ? AND label = ? LIMIT 1`,
      [tenantId, provider, label],
      tx
    );
  }

  public async findByIdForTenant(id: string, tenantId: string, tx?: UnitOfWorkClient): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT * FROM tenant_api_credentials WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [id, tenantId],
      tx
    );
  }

  public async findVerificationRow(
    id: string,
    tenantId: string,
    tx?: UnitOfWorkClient
  ): Promise<{ id: string; key_preview: string; encrypted_key: string } | null> {
    return await this.findOne<{ id: string; key_preview: string; encrypted_key: string }>(
      `SELECT id, key_preview, encrypted_key FROM tenant_api_credentials WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [id, tenantId],
      tx
    );
  }

  public async updateVerifiedCredential(params: {
    id: string;
    tenantId: string;
    encryptedKey: string;
    keyHash: string;
    keyPreview: string;
    metadataJson: string;
  }, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(
      `UPDATE tenant_api_credentials
       SET encrypted_key = ?, key_hash = ?, key_preview = ?, metadata_json = ?, is_active = 1, last_verified_at = ?
       WHERE id = ? AND tenant_id = ?`,
      [params.encryptedKey, params.keyHash, params.keyPreview, params.metadataJson, this.nowUtc(), params.id, params.tenantId],
      tx
    );
  }

  public async insertCredential(params: {
    id: string;
    tenantId: string;
    provider: string;
    label: string;
    encryptedKey: string;
    keyHash: string;
    keyPreview: string;
    metadataJson: string;
  }, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(
      `INSERT INTO tenant_api_credentials (
        id, tenant_id, provider, label, encrypted_key, key_hash, key_preview, metadata_json, is_active, last_verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        params.id,
        params.tenantId,
        params.provider,
        params.label,
        params.encryptedKey,
        params.keyHash,
        params.keyPreview,
        params.metadataJson,
        this.nowUtc(),
      ],
      tx
    );
  }

  public async updateCredentialFields(params: {
    id: string;
    tenantId: string;
    label: string;
    encryptedKey: string;
    keyHash: string;
    keyPreview: string;
    isActive: boolean;
  }, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(
      `UPDATE tenant_api_credentials
       SET label = ?, encrypted_key = ?, key_hash = ?, key_preview = ?, is_active = ?
       WHERE id = ? AND tenant_id = ?`,
      [
        params.label,
        params.encryptedKey,
        params.keyHash,
        params.keyPreview,
        params.isActive ? 1 : 0,
        params.id,
        params.tenantId,
      ],
      tx
    );
  }

  public async deleteCredential(id: string, tenantId: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(`DELETE FROM tenant_api_credentials WHERE id = ? AND tenant_id = ?`, [id, tenantId], tx);
  }

  public async findFallbackGeminiKey(tenantId: string, tx?: UnitOfWorkClient): Promise<string | null> {
    return await this.findActiveEncryptedKeyByProvider(tenantId, 'gemini', tx);
  }

  public async findActiveEncryptedKeyByProvider(
    tenantId: string,
    provider: string,
    tx?: UnitOfWorkClient
  ): Promise<string | null> {
    const row = await this.findOne<{ encrypted_key: string }>(
      `SELECT encrypted_key FROM tenant_api_credentials WHERE tenant_id = ? AND provider = ? AND is_active = 1 LIMIT 1`,
      [tenantId, provider],
      tx
    );
    return row?.encrypted_key ?? null;
  }
}

export const credentialsRepository = new CredentialsRepository();
