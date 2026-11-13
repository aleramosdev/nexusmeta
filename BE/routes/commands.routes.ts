import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../BD/connection.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { logService } from '../services/audit/logService.js';
import { commandService, DEFAULT_SYSTEM_COMMANDS } from '../services/whatsapp/commandService.js';

const router = Router();
router.use(requireAuth);

function normalizeTrigger(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^[!/\.#]+/, '')
    .replace(/\s+/g, '');
}

router.get('/', async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const commands = await commandService.listCommands(tenantId, false);
    res.json({
      success: true,
      commands,
      availableActionKeys: [
        ...DEFAULT_SYSTEM_COMMANDS.map((c) => ({
          key: c.commandKey,
          label: `${c.prefix}${c.triggerName} — ${c.description}`,
          category: c.category,
        })),
        {
          key: 'CUSTOM_TEXT',
          label: 'Resposta Personalizada Automática (Texto livre no grupo)',
          category: 'personalizado',
        },
      ],
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const b = req.body || {};
    const triggerName = normalizeTrigger(b.triggerName);
    const commandKey = String(b.commandKey || 'CUSTOM_TEXT').trim();
    const prefix = ['!', '/', '.', '#'].includes(String(b.prefix || '!')) ? String(b.prefix) : '!';
    const permission = ['ALL', 'ADMINS', 'OWNER'].includes(String(b.permission || 'ADMINS'))
      ? String(b.permission)
      : 'ADMINS';
    const aliases = Array.isArray(b.aliases)
      ? b.aliases.map(normalizeTrigger).filter(Boolean)
      : String(b.aliases || '')
          .split(',')
          .map(normalizeTrigger)
          .filter(Boolean);

    if (!triggerName) {
      res.status(400).json({ success: false, error: 'Informe o nome do comando (ex: aviso, fechar, banir).' });
      return;
    }

    if (commandKey === 'CUSTOM_TEXT' && !String(b.customReply || '').trim()) {
      res.status(400).json({ success: false, error: 'Para comandos personalizados, informe o texto de resposta.' });
      return;
    }

    const triggerMode = ['PREFIX', 'KEYWORD', 'REGEX'].includes(String(b.triggerMode || 'PREFIX'))
      ? String(b.triggerMode)
      : 'PREFIX';
    const cooldownSeconds = Math.max(0, Math.min(86400, Number(b.cooldownSeconds || 0)));
    const autoDeleteReplySec = Math.max(0, Math.min(3600, Number(b.autoDeleteReplySec || 0)));
    const requiresBotAdmin = Boolean(b.requiresBotAdmin);

    const id = uuidv4();
    await exec(
      `INSERT INTO tenant_commands (
        id, tenant_id, command_key, trigger_name, aliases_json, prefix, permission,
        is_enabled, delete_trigger_msg, description, custom_reply, category,
        cooldown_seconds, auto_delete_reply_sec, requires_bot_admin, trigger_mode, is_system
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE)`,
      [
        id,
        tenantId,
        commandKey,
        triggerName,
        JSON.stringify(aliases),
        prefix,
        permission,
        b.isEnabled !== undefined ? Boolean(b.isEnabled) : true,
        Boolean(b.deleteTriggerMsg),
        String(b.description || (commandKey === 'CUSTOM_TEXT' ? 'Comando de resposta personalizada' : commandKey)).trim(),
        b.customReply ? String(b.customReply).trim() : null,
        String(b.category || 'personalizado').trim(),
        cooldownSeconds,
        autoDeleteReplySec,
        requiresBotAdmin,
        triggerMode,
      ]
    );

    commandService.invalidateCache(tenantId);
    await logService.record({
      tenantId,
      category: 'command',
      severity: 'action',
      actorName: req.user!.username,
      title: `Comando personalizado ${prefix}${triggerName} criado`,
      actionTaken: 'command_created',
      details: { commandKey, prefix, triggerName, permission },
    });

    res.json({ success: true, id });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.patch('/:id', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(`SELECT * FROM tenant_commands WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      tenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Comando não encontrado.' });
      return;
    }

    const b = req.body || {};
    const triggerName = b.triggerName !== undefined ? normalizeTrigger(b.triggerName) : null;
    if (b.triggerName !== undefined && !triggerName) {
      res.status(400).json({ success: false, error: 'Nome do comando inválido.' });
      return;
    }
    const prefix =
      b.prefix !== undefined && ['!', '/', '.', '#'].includes(String(b.prefix)) ? String(b.prefix) : null;
    const permission =
      b.permission !== undefined && ['ALL', 'ADMINS', 'OWNER'].includes(String(b.permission))
        ? String(b.permission)
        : null;
    const aliasesJson =
      b.aliases !== undefined
        ? JSON.stringify(
            (Array.isArray(b.aliases) ? b.aliases : String(b.aliases).split(','))
              .map(normalizeTrigger)
              .filter(Boolean)
          )
        : null;

    const triggerMode =
      b.triggerMode !== undefined && ['PREFIX', 'KEYWORD', 'REGEX'].includes(String(b.triggerMode))
        ? String(b.triggerMode)
        : null;
    const cooldownSeconds =
      b.cooldownSeconds !== undefined ? Math.max(0, Math.min(86400, Number(b.cooldownSeconds) || 0)) : null;
    const autoDeleteReplySec =
      b.autoDeleteReplySec !== undefined ? Math.max(0, Math.min(3600, Number(b.autoDeleteReplySec) || 0)) : null;

    await exec(
      `UPDATE tenant_commands
       SET trigger_name = COALESCE(?, trigger_name),
           aliases_json = COALESCE(?, aliases_json),
           prefix = COALESCE(?, prefix),
           permission = COALESCE(?, permission),
           is_enabled = COALESCE(?, is_enabled),
           delete_trigger_msg = COALESCE(?, delete_trigger_msg),
           description = COALESCE(?, description),
           custom_reply = ?,
           cooldown_seconds = COALESCE(?, cooldown_seconds),
           auto_delete_reply_sec = COALESCE(?, auto_delete_reply_sec),
           requires_bot_admin = COALESCE(?, requires_bot_admin),
           trigger_mode = COALESCE(?, trigger_mode)
       WHERE id = ? AND tenant_id = ?`,
      [
        triggerName,
        aliasesJson,
        prefix,
        permission,
        b.isEnabled !== undefined ? Boolean(b.isEnabled) : null,
        b.deleteTriggerMsg !== undefined ? Boolean(b.deleteTriggerMsg) : null,
        b.description !== undefined ? String(b.description).trim() : null,
        b.customReply !== undefined ? (String(b.customReply).trim() || null) : rows[0].custom_reply,
        cooldownSeconds,
        autoDeleteReplySec,
        b.requiresBotAdmin !== undefined ? Boolean(b.requiresBotAdmin) : null,
        triggerMode,
        req.params.id,
        tenantId,
      ]
    );

    commandService.invalidateCache(tenantId);
    await logService.record({
      tenantId,
      category: 'command',
      severity: 'info',
      actorName: req.user!.username,
      title: `Comando ${prefix || rows[0].prefix}${triggerName || rows[0].trigger_name} atualizado`,
      actionTaken: 'command_updated',
    });

    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/bulk-prefix', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const prefix = ['!', '/', '.', '#'].includes(String(req.body?.prefix)) ? String(req.body.prefix) : '!';
    await commandService.ensureTenantCommands(tenantId);
    await exec(`UPDATE tenant_commands SET prefix = ? WHERE tenant_id = ?`, [prefix, tenantId]);
    commandService.invalidateCache(tenantId);
    res.json({ success: true, prefix });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/reset-defaults', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const commands = await commandService.resetDefaults(tenantId);
    res.json({ success: true, commands });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.delete('/:id', requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(`SELECT is_system FROM tenant_commands WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      tenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Comando não encontrado.' });
      return;
    }
    if (rows[0].is_system) {
      res.status(400).json({ success: false, error: 'Comandos nativos não podem ser excluídos, apenas desativados.' });
      return;
    }
    await exec(`DELETE FROM tenant_commands WHERE id = ? AND tenant_id = ?`, [req.params.id, tenantId]);
    commandService.invalidateCache(tenantId);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

export default router;
