import type { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { exec, query } from '../../BD/connection.js';
import { NotFoundError, ValidationError } from '../middlewares/http.middleware.js';
import { workspaceRepository } from '../repositories/workspaceRepository.js';
import { logService } from '../services/audit/logService.js';
import { cryptoService } from '../services/security/cryptoService.js';

export const ALLOWED_CREDENTIAL_PROVIDERS = [
  'gemini',
  'openai',
  'groq',
  'openrouter',
  'mistral',
  'anthropic',
  'deepseek',
  'custom',
  'mercadopago',
  'paypal',
  'smtp',
  'webhook_custom',
  'other',
] as const;

export const upsertCredentialBodySchema = z.object({
  provider: z.string().trim().min(1).toLowerCase(),
  label: z.string().max(110).optional().default('Chave Principal'),
  apiKey: z.string().optional(),
  key: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

class CredentialsController {
  public async list(req: Request, res: Response): Promise<void> {
    if (req.isImpersonating) {
      res.json({
        success: true,
        apiAccessRestricted: true,
        credentials: [],
      });
      return;
    }

    const tenantId = req.effectiveTenantId!;
    const rows = await workspaceRepository.listTenantCredentials(tenantId);

    res.json({
      success: true,
      apiAccessRestricted: false,
      credentials: rows.map((r) => {
        let meta: Record<string, any> = {};
        try {
          meta = JSON.parse(r.metadata_json || '{}');
        } catch {}
        return {
          id: r.id,
          provider: r.provider,
          label: r.label,
          keyPreview: r.key_preview,
          metadata: meta,
          isActive: Boolean(r.is_active),
          lastVerifiedAt: r.last_verified_at,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        };
      }),
    });
  }

  public async upsert(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const body = req.body as z.infer<typeof upsertCredentialBodySchema>;
    const provider = body.provider;
    const label = String(body.label || 'Chave Principal').trim().slice(0, 110);
    const rawKey = String(body.apiKey || body.key || '').trim();
    const metadata = body.metadata && typeof body.metadata === 'object' ? body.metadata : {};

    if (!ALLOWED_CREDENTIAL_PROVIDERS.includes(provider as any)) {
      throw new ValidationError(`Provedor inválido. Aceitos: ${ALLOWED_CREDENTIAL_PROVIDERS.join(', ')}.`);
    }
    if (!rawKey || rawKey.length < 6) {
      throw new ValidationError('Informe uma chave de API válida (mínimo 6 caracteres).');
    }

    const encrypted = cryptoService.encrypt(rawKey);
    if (!encrypted) {
      throw new Error('Falha ao criptografar a chave API.');
    }
    const keyHash = cryptoService.sha256(rawKey);
    const keyPreview = cryptoService.maskKey(rawKey);

    const existing = await query<any>(
      `SELECT id FROM tenant_api_credentials WHERE tenant_id = ? AND provider = ? AND label = ? LIMIT 1`,
      [tenantId, provider, label]
    );

    let credId: string;
    if (existing.length > 0) {
      credId = existing[0].id;
      await exec(
        `UPDATE tenant_api_credentials
         SET encrypted_key = ?, key_hash = ?, key_preview = ?, metadata_json = ?, is_active = TRUE, last_verified_at = NOW()
         WHERE id = ? AND tenant_id = ?`,
        [encrypted, keyHash, keyPreview, JSON.stringify(metadata), credId, tenantId]
      );
    } else {
      credId = uuidv4();
      await exec(
        `INSERT INTO tenant_api_credentials (
          id, tenant_id, provider, label, encrypted_key, key_hash, key_preview, metadata_json, is_active, last_verified_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE, NOW())`,
        [credId, tenantId, provider, label, encrypted, keyHash, keyPreview, JSON.stringify(metadata)]
      );
    }

    if (provider === 'gemini') {
      await exec(`UPDATE tenants SET gemini_api_key = ? WHERE id = ?`, [encrypted, tenantId]);
    }

    const checkRows = await query<any>(
      `SELECT id, key_preview, encrypted_key FROM tenant_api_credentials WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [credId, tenantId]
    );
    if (!checkRows.length || !cryptoService.decrypt(checkRows[0].encrypted_key)) {
      throw new Error('Falha na verificação de persistência no banco de dados.');
    }

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'action',
      actorName: req.user!.username,
      title: `Chave API (${provider}) criptografada e salva no banco (${keyPreview})`,
      actionTaken: 'api_credential_saved',
      details: { provider, label, keyPreview },
    });

    res.json({
      success: true,
      credential: {
        id: credId,
        provider,
        label,
        keyPreview,
        isActive: true,
      },
    });
  }

  public async update(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(
      `SELECT * FROM tenant_api_credentials WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [req.params.id, tenantId]
    );
    if (!rows.length) {
      throw new NotFoundError('Credencial não encontrada.');
    }

    const b = req.body || {};
    const nextRawKey = b.apiKey !== undefined ? String(b.apiKey).trim() : null;
    const encrypted = nextRawKey ? cryptoService.encrypt(nextRawKey) : rows[0].encrypted_key;
    const keyHash = nextRawKey ? cryptoService.sha256(nextRawKey) : rows[0].key_hash;
    const keyPreview = nextRawKey ? cryptoService.maskKey(nextRawKey) : rows[0].key_preview;
    const nextActive = b.isActive !== undefined ? Boolean(b.isActive) : Boolean(rows[0].is_active);
    const nextLabel = b.label !== undefined ? String(b.label).trim().slice(0, 110) : rows[0].label;

    await exec(
      `UPDATE tenant_api_credentials
       SET label = ?, encrypted_key = ?, key_hash = ?, key_preview = ?, is_active = ?
       WHERE id = ? AND tenant_id = ?`,
      [nextLabel, encrypted, keyHash, keyPreview, nextActive, req.params.id, tenantId]
    );

    if (rows[0].provider === 'gemini' && nextRawKey) {
      await exec(`UPDATE tenants SET gemini_api_key = ? WHERE id = ?`, [encrypted, tenantId]);
    }

    res.json({ success: true, keyPreview });
  }

  public async remove(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(
      `SELECT provider, label FROM tenant_api_credentials WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [req.params.id, tenantId]
    );
    if (!rows.length) {
      throw new NotFoundError('Credencial não encontrada.');
    }

    await exec(`DELETE FROM tenant_api_credentials WHERE id = ? AND tenant_id = ?`, [req.params.id, tenantId]);
    if (rows[0].provider === 'gemini') {
      const remaining = await query<any>(
        `SELECT encrypted_key FROM tenant_api_credentials WHERE tenant_id = ? AND provider = 'gemini' AND is_active = TRUE LIMIT 1`,
        [tenantId]
      );
      await exec(`UPDATE tenants SET gemini_api_key = ? WHERE id = ?`, [
        remaining.length ? remaining[0].encrypted_key : null,
        tenantId,
      ]);
    }

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'warn',
      actorName: req.user!.username,
      title: `Chave API (${rows[0].provider} - ${rows[0].label}) removida do cofre`,
      actionTaken: 'api_credential_deleted',
    });

    res.json({ success: true });
  }
}

export const credentialsController = new CredentialsController();
