import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../BD/connection.js';
import { requireActiveSubscription, requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { blockImpersonationForSecrets, validateUuidParam } from '../middlewares/security.middleware.js';
import { logService } from '../services/audit/logService.js';
import { cryptoService } from '../services/security/cryptoService.js';

const router = Router();
router.use(requireAuth);

const ALLOWED_PROVIDERS = [
  'gemini',
  'openai',
  'groq',
  'anthropic',
  'mercadopago',
  'paypal',
  'smtp',
  'webhook_custom',
  'other',
] as const;

router.get('/', async (req, res) => {
  try {
    if (req.isImpersonating) {
      res.json({
        success: true,
        apiAccessRestricted: true,
        credentials: [],
      });
      return;
    }

    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(
      `SELECT id, provider, label, key_preview, metadata_json, is_active, last_verified_at, created_at, updated_at
       FROM tenant_api_credentials
       WHERE tenant_id = ?
       ORDER BY provider ASC, updated_at DESC`,
      [tenantId]
    );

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
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post(
  '/',
  blockImpersonationForSecrets,
  requireActiveSubscription,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  async (req, res) => {
    try {
      const tenantId = req.effectiveTenantId!;
      const provider = String(req.body?.provider || '').trim().toLowerCase();
      const label = String(req.body?.label || 'Chave Principal').trim().slice(0, 110);
      const rawKey = String(req.body?.apiKey || req.body?.key || '').trim();
      const metadata = req.body?.metadata && typeof req.body.metadata === 'object' ? req.body.metadata : {};

      if (!ALLOWED_PROVIDERS.includes(provider as any)) {
        res.status(400).json({
          success: false,
          error: `Provedor inválido. Aceitos: ${ALLOWED_PROVIDERS.join(', ')}.`,
        });
        return;
      }
      if (!rawKey || rawKey.length < 6) {
        res.status(400).json({ success: false, error: 'Informe uma chave de API válida (mínimo 6 caracteres).' });
        return;
      }

      const encrypted = cryptoService.encrypt(rawKey);
      if (!encrypted) {
        res.status(500).json({ success: false, error: 'Falha ao criptografar a chave API.' });
        return;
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

      // Sincroniza chave principal Gemini tambem na tabela tenants para resolucao imediata
      if (provider === 'gemini') {
        await exec(`UPDATE tenants SET gemini_api_key = ? WHERE id = ?`, [encrypted, tenantId]);
      }

      // Verificacao real de persistencia (readback)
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
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  }
);

router.patch(
  '/:id',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireActiveSubscription,
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  async (req, res) => {
    try {
      const tenantId = req.effectiveTenantId!;
      const rows = await query<any>(
        `SELECT * FROM tenant_api_credentials WHERE id = ? AND tenant_id = ? LIMIT 1`,
        [req.params.id, tenantId]
      );
      if (!rows.length) {
        res.status(404).json({ success: false, error: 'Credencial não encontrada.' });
        return;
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
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  }
);

router.delete(
  '/:id',
  blockImpersonationForSecrets,
  validateUuidParam('id'),
  requireRole('SUPER_ADMIN', 'TENANT_OWNER'),
  async (req, res) => {
    try {
      const tenantId = req.effectiveTenantId!;
      const rows = await query<any>(
        `SELECT provider, label FROM tenant_api_credentials WHERE id = ? AND tenant_id = ? LIMIT 1`,
        [req.params.id, tenantId]
      );
      if (!rows.length) {
        res.status(404).json({ success: false, error: 'Credencial não encontrada.' });
        return;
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
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  }
);

export default router;
