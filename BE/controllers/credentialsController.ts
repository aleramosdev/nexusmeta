import type { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { NotFoundError, ValidationError } from '../middlewares/http.middleware.js';
import { runInUnitOfWork } from '../repositories/baseRepository.js';
import { credentialsRepository } from '../repositories/credentialsRepository.js';
import { tenantRepository } from '../repositories/tenantRepository.js';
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

    const credId = await runInUnitOfWork(async (tx) => {
      const existing = await credentialsRepository.findByTenantProviderAndLabel(tenantId, provider, label, tx);
      let resolvedId: string;
      if (existing) {
        resolvedId = existing.id;
        await credentialsRepository.updateVerifiedCredential(
          {
            id: resolvedId,
            tenantId,
            encryptedKey: encrypted,
            keyHash,
            keyPreview,
            metadataJson: JSON.stringify(metadata),
          },
          tx
        );
      } else {
        resolvedId = uuidv4();
        await credentialsRepository.insertCredential(
          {
            id: resolvedId,
            tenantId,
            provider,
            label,
            encryptedKey: encrypted,
            keyHash,
            keyPreview,
            metadataJson: JSON.stringify(metadata),
          },
          tx
        );
      }

      if (provider === 'gemini') {
        await tenantRepository.setGeminiApiKey(tenantId, encrypted, tx);
      }

      const checkRow = await credentialsRepository.findVerificationRow(resolvedId, tenantId, tx);
      if (!checkRow || !cryptoService.decrypt(checkRow.encrypted_key)) {
        throw new Error('Falha na verificação de persistência no banco de dados.');
      }
      return resolvedId;
    });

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
    const existing = await credentialsRepository.findByIdForTenant(req.params.id, tenantId);
    if (!existing) {
      throw new NotFoundError('Credencial não encontrada.');
    }

    const b = req.body || {};
    const nextRawKey = b.apiKey !== undefined ? String(b.apiKey).trim() : null;
    const encrypted = nextRawKey ? cryptoService.encrypt(nextRawKey) : existing.encrypted_key;
    const keyHash = nextRawKey ? cryptoService.sha256(nextRawKey) : existing.key_hash;
    const keyPreview = nextRawKey ? cryptoService.maskKey(nextRawKey) : existing.key_preview;
    const nextActive = b.isActive !== undefined ? Boolean(b.isActive) : Boolean(existing.is_active);
    const nextLabel = b.label !== undefined ? String(b.label).trim().slice(0, 110) : existing.label;

    await runInUnitOfWork(async (tx) => {
      await credentialsRepository.updateCredentialFields(
        {
          id: req.params.id,
          tenantId,
          label: nextLabel,
          encryptedKey: encrypted,
          keyHash,
          keyPreview,
          isActive: nextActive,
        },
        tx
      );

      if (existing.provider === 'gemini' && nextRawKey) {
        await tenantRepository.setGeminiApiKey(tenantId, encrypted, tx);
      }
    });

    res.json({ success: true, keyPreview });
  }

  public async remove(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const existing = await credentialsRepository.findByIdForTenant(req.params.id, tenantId);
    if (!existing) {
      throw new NotFoundError('Credencial não encontrada.');
    }

    await runInUnitOfWork(async (tx) => {
      await credentialsRepository.deleteCredential(req.params.id, tenantId, tx);
      if (existing.provider === 'gemini') {
        const fallbackEnc = await credentialsRepository.findFallbackGeminiKey(tenantId, tx);
        await tenantRepository.setGeminiApiKey(tenantId, fallbackEnc, tx);
      }
    });

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'warn',
      actorName: req.user!.username,
      title: `Chave API (${existing.provider} - ${existing.label}) removida do cofre`,
      actionTaken: 'api_credential_deleted',
    });

    res.json({ success: true });
  }
}

export const credentialsController = new CredentialsController();
