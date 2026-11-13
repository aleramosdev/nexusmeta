import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../BD/connection.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { fridayEngine } from '../services/ai/fridayEngine.js';
import { knowledgeService } from '../services/ai/knowledgeService.js';
import { logService } from '../services/audit/logService.js';
import { cryptoService } from '../services/security/cryptoService.js';
import { tenantService } from '../services/tenantService.js';
import { getGroupRecord } from '../services/whatsapp/groupHelper.js';

const router = Router();
router.use(requireAuth);

router.get('/config', async (req, res) => {
  try {
    const data = await tenantService.getById(req.effectiveTenantId!);
    if (!data) {
      res.status(404).json({ success: false, error: 'Conta não encontrada.' });
      return;
    }
    const keyStatus = await tenantService.resolveGeminiKey(req.effectiveTenantId!);
    const rawKey = data.tenant.geminiApiKey || '';
    const isRestricted = Boolean(req.isImpersonating);
    const maskedKey = isRestricted
      ? data.tenant.hasCustomGeminiKey
        ? 'OCULTA (Modo Administrador)'
        : ''
      : rawKey.length > 8
      ? `${rawKey.slice(0, 6)}...${rawKey.slice(-4)}`
      : '';

    res.json({
      success: true,
      config: {
        hasCustomGeminiKey: data.tenant.hasCustomGeminiKey,
        maskedGeminiKey: maskedKey,
        apiAccessRestricted: isRestricted,
        activeKeySource: keyStatus.source,
        keyError: keyStatus.error || null,
        allowGlobalAiKey: Boolean(data.plan?.allowGlobalAiKey),
        aiMonthlyLimit: data.plan?.aiMonthlyLimit || 500,
        aiUsageCount: data.tenant.aiUsageCount,
        aiUsageMonth: data.tenant.aiUsageMonth,
        aiName: data.tenant.aiName,
        aiRoleTitle: data.tenant.aiRoleTitle,
        aiTemperature: data.tenant.aiTemperature,
        aiAutoAnalyzeMedia: data.tenant.aiAutoAnalyzeMedia,
        aiSystemPrompt: data.tenant.aiSystemPrompt,
        aiKnowledgeBase: data.tenant.aiKnowledgeBase,
        aiPersonality: data.tenant.aiPersonality,
        aiSplitMessages: data.tenant.aiSplitMessages,
        aiTypingSimulation: data.tenant.aiTypingSimulation,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.patch('/config', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const {
      geminiApiKey,
      aiName,
      aiRoleTitle,
      aiTemperature,
      aiAutoAnalyzeMedia,
      aiSystemPrompt,
      aiKnowledgeBase,
      aiPersonality,
      aiSplitMessages,
      aiTypingSimulation,
    } = req.body || {};

    if (geminiApiKey !== undefined) {
      if (req.isImpersonating) {
        res.status(403).json({
          success: false,
          error: 'Por privacidade, o administrador não tem permissão para visualizar ou alterar chaves de API do cliente.',
        });
        return;
      }
      const rawVal = geminiApiKey === null || String(geminiApiKey).trim() === '' ? null : String(geminiApiKey).trim();
      const encrypted = rawVal ? cryptoService.encrypt(rawVal) : null;
      await exec(`UPDATE tenants SET gemini_api_key = ? WHERE id = ?`, [encrypted, tenantId]);

      if (rawVal && encrypted) {
        const keyHash = cryptoService.sha256(rawVal);
        const keyPreview = cryptoService.maskKey(rawVal);
        const existingCred = await query<any>(
          `SELECT id FROM tenant_api_credentials WHERE tenant_id = ? AND provider = 'gemini' AND label = 'Gemini Principal' LIMIT 1`,
          [tenantId]
        );
        if (existingCred.length > 0) {
          await exec(
            `UPDATE tenant_api_credentials
             SET encrypted_key = ?, key_hash = ?, key_preview = ?, is_active = TRUE, last_verified_at = NOW()
             WHERE id = ?`,
            [encrypted, keyHash, keyPreview, existingCred[0].id]
          );
        } else {
          await exec(
            `INSERT INTO tenant_api_credentials (
              id, tenant_id, provider, label, encrypted_key, key_hash, key_preview, is_active, last_verified_at
            ) VALUES (?, ?, 'gemini', 'Gemini Principal', ?, ?, ?, TRUE, NOW())`,
            [uuidv4(), tenantId, encrypted, keyHash, keyPreview]
          );
        }
      } else if (rawVal === null) {
        await exec(
          `DELETE FROM tenant_api_credentials WHERE tenant_id = ? AND provider = 'gemini'`,
          [tenantId]
        );
      }

      // Verificacao real de persistencia no MySQL
      const verifyRow = await query<any>(`SELECT gemini_api_key FROM tenants WHERE id = ? LIMIT 1`, [tenantId]);
      if (rawVal && (!verifyRow.length || cryptoService.decrypt(verifyRow[0].gemini_api_key) !== rawVal)) {
        throw new Error('Falha ao confirmar gravação da chave API no banco de dados.');
      }
    }

    const tempNum = aiTemperature !== undefined ? Math.min(1.5, Math.max(0.0, Number(aiTemperature))) : null;

    await exec(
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
        aiName !== undefined ? String(aiName).trim().slice(0, 50) || 'Gege' : null,
        aiRoleTitle !== undefined ? String(aiRoleTitle).trim().slice(0, 110) || 'seu moderador destemido' : null,
        tempNum !== null && !Number.isNaN(tempNum) ? tempNum : null,
        aiAutoAnalyzeMedia !== undefined ? Boolean(aiAutoAnalyzeMedia) : null,
        aiSystemPrompt !== undefined ? String(aiSystemPrompt) : null,
        aiKnowledgeBase !== undefined ? String(aiKnowledgeBase) : null,
        aiPersonality !== undefined ? String(aiPersonality) : null,
        aiSplitMessages !== undefined ? Boolean(aiSplitMessages) : null,
        aiTypingSimulation !== undefined ? Boolean(aiTypingSimulation) : null,
        tenantId,
      ]
    );

    const updated = await tenantService.getById(tenantId);

    await logService.record({
      tenantId,
      category: 'ai_decision',
      severity: 'info',
      actorName: req.user!.username,
      title: `Configurações da IA ${updated?.tenant.aiName || 'IA'} atualizadas${geminiApiKey !== undefined ? ' (chave API criptografada e salva)' : ''}`,
      actionTaken: 'ai_config_updated',
    });

    res.json({
      success: true,
      hasCustomGeminiKey: Boolean(updated?.tenant.hasCustomGeminiKey),
      maskedGeminiKey: updated?.tenant.geminiApiKey ? cryptoService.maskKey(updated.tenant.geminiApiKey) : '',
      aiName: updated?.tenant.aiName || 'Gege',
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/playground', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const messageText = String(req.body?.message || '').trim();
    const groupJid = String(req.body?.groupJid || 'playground@g.us').trim();
    const isPendingPresentation = Boolean(req.body?.isPendingPresentation);

    if (!messageText) {
      res.status(400).json({ success: false, error: 'Digite uma mensagem para testar a IA.' });
      return;
    }

    const group = groupJid!== 'playground@g.us' ? await getGroupRecord(tenantId, groupJid) : null;

    const result = await fridayEngine.processConversation({
      tenantId,
      instanceId: 'playground',
      group,
      groupJid,
      senderJid: `playground_${req.user!.userId}@s.whatsapp.net`,
      senderName: req.user!.username || 'Administrador (Teste)',
      messageText,
      isPendingPresentation,
      isPlayground: true,
    });

    res.json({ success: true, result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.delete('/memory/:groupJid', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    await exec(`DELETE FROM ai_chat_memory WHERE tenant_id = ? AND group_jid = ?`, [
      tenantId,
      req.params.groupJid,
    ]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.get('/memory/stats', async (req, res) => {
  try {
    const rows = await query<any>(
      `SELECT group_jid, COUNT(*) AS messages_count, MAX(created_at) AS last_at
       FROM ai_chat_memory WHERE tenant_id = ? GROUP BY group_jid ORDER BY last_at DESC LIMIT 50`,
      [req.effectiveTenantId]
    );
    res.json({ success: true, stats: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

// --- Base de Conhecimento / RAG (FAQs & Documentos) ---
router.get('/knowledge', async (req, res) => {
  try {
    const docs = await knowledgeService.listDocs(req.effectiveTenantId!);
    res.json({ success: true, docs });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/knowledge', requireActiveSubscription, async (req, res) => {
  try {
    const title = String(req.body?.title || '').trim();
    const content = String(req.body?.content || '').trim();
    const groupJid = req.body?.groupJid ? String(req.body.groupJid).trim() : null;
    if (!title || content.length < 10) {
      res.status(400).json({ success: false, error: 'Informe título e conteúdo (mínimo 10 caracteres) para o documento RAG.' });
      return;
    }
    const doc = await knowledgeService.createDoc({
      tenantId: req.effectiveTenantId!,
      groupJid,
      title,
      content,
      isActive: req.body?.isActive !== false,
    });
    res.json({ success: true, doc });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.patch('/knowledge/:id', requireActiveSubscription, async (req, res) => {
  try {
    await knowledgeService.updateDoc(req.effectiveTenantId!, req.params.id, req.body || {});
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.delete('/knowledge/:id', requireActiveSubscription, async (req, res) => {
  try {
    await knowledgeService.deleteDoc(req.effectiveTenantId!, req.params.id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

export default router;
