import type { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { exec, query } from '../../BD/connection.js';
import { NotFoundError, ValidationError } from '../middlewares/http.middleware.js';
import { logService } from '../services/audit/logService.js';
import { isSafeRegexPattern } from '../services/security/urlSafety.js';
import { commandService, DEFAULT_SYSTEM_COMMANDS } from '../services/whatsapp/commandService.js';

function normalizeTrigger(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^[!/\.#]+/, '')
    .replace(/\s+/g, '');
}

export const createCommandBodySchema = z.object({
  triggerName: z.string().trim().min(1, 'Informe o nome do comando (ex: aviso, fechar, banir).').max(60),
  commandKey: z.string().max(80).optional().default('CUSTOM_TEXT'),
  prefix: z.enum(['!', '/', '.', '#']).optional().default('!'),
  permission: z.enum(['ALL', 'ADMINS', 'OWNER']).optional().default('ADMINS'),
  aliases: z.union([z.array(z.string()), z.string()]).optional(),
  isEnabled: z.boolean().optional(),
  deleteTriggerMsg: z.boolean().optional(),
  description: z.string().max(300).optional(),
  customReply: z.string().max(4000).nullable().optional(),
  category: z.string().max(60).optional(),
  moduleKey: z.string().max(60).optional(),
  triggerMode: z.enum(['PREFIX', 'KEYWORD', 'REGEX']).optional().default('PREFIX'),
  cooldownSeconds: z.coerce.number().min(0).max(86400).optional().default(0),
  autoDeleteReplySec: z.coerce.number().min(0).max(3600).optional().default(0),
  requiresBotAdmin: z.boolean().optional().default(false),
});

export const bulkPrefixBodySchema = z.object({
  prefix: z.enum(['!', '/', '.', '#']).optional().default('!'),
});

export const bulkActionBodySchema = z.object({
  ids: z.array(z.string().min(1)).min(1, 'Selecione pelo menos um comando.'),
  action: z.enum(['enable', 'disable', 'delete', 'set_prefix', 'set_permission']),
  prefix: z.enum(['!', '/', '.', '#']).optional(),
  permission: z.enum(['ALL', 'ADMINS', 'OWNER']).optional(),
});

export const importCommandsBodySchema = z.object({
  commands: z
    .array(
      z.object({
        commandKey: z.string().max(80).optional().default('CUSTOM_TEXT'),
        triggerName: z.string().trim().min(1).max(60),
        aliases: z.array(z.string()).optional().default([]),
        prefix: z.enum(['!', '/', '.', '#']).optional().default('!'),
        permission: z.enum(['ALL', 'ADMINS', 'OWNER']).optional().default('ADMINS'),
        isEnabled: z.boolean().optional().default(true),
        deleteTriggerMsg: z.boolean().optional().default(false),
        description: z.string().max(300).optional().default(''),
        customReply: z.string().max(4000).nullable().optional().default(null),
        category: z.string().max(60).optional().default('personalizado'),
        moduleKey: z.string().max(60).optional().default('core'),
        triggerMode: z.enum(['PREFIX', 'KEYWORD', 'REGEX']).optional().default('PREFIX'),
        cooldownSeconds: z.coerce.number().min(0).max(86400).optional().default(3),
        autoDeleteReplySec: z.coerce.number().min(0).max(3600).optional().default(0),
        requiresBotAdmin: z.boolean().optional().default(false),
      })
    )
    .min(1)
    .max(300),
});

class CommandsController {
  public async list(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const [commands, deletedKeys] = await Promise.all([
      commandService.listCommands(tenantId, false),
      commandService.listDeletedSystemKeys(tenantId),
    ]);
    const deletedSet = new Set(deletedKeys);
    res.json({
      success: true,
      commands,
      deletedDefaults: DEFAULT_SYSTEM_COMMANDS.filter((c) => deletedSet.has(c.commandKey)),
      availableActionKeys: [
        ...DEFAULT_SYSTEM_COMMANDS.map((c) => ({
          key: c.commandKey,
          label: `${c.prefix}${c.triggerName} — ${c.description}`,
          category: c.category,
          moduleKey: c.moduleKey,
        })),
        {
          key: 'CUSTOM_TEXT',
          label: 'Resposta Personalizada Automática (Texto livre no grupo)',
          category: 'personalizado',
          moduleKey: 'core',
        },
      ],
    });
  }

  public async create(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const b = req.body as z.infer<typeof createCommandBodySchema>;
    const triggerMode = b.triggerMode || 'PREFIX';
    const triggerName =
      triggerMode === 'REGEX' ? String(b.triggerName || '').trim() : normalizeTrigger(b.triggerName);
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
      throw new ValidationError('Informe o nome do comando (ex: aviso, fechar, banir).');
    }
    if (triggerMode === 'REGEX' && !isSafeRegexPattern(triggerName)) {
      throw new ValidationError('Expressão REGEX inválida ou bloqueada por proteção anti-ReDoS.');
    }
    if (commandKey === 'CUSTOM_TEXT' && !String(b.customReply || '').trim()) {
      throw new ValidationError('Para comandos personalizados, informe o texto de resposta.');
    }

    const seedMatch = DEFAULT_SYSTEM_COMMANDS.find((c) => c.commandKey === commandKey);
    const moduleKey = String(b.moduleKey || seedMatch?.moduleKey || 'core').trim();
    const category = String(b.category || seedMatch?.category || 'personalizado').trim();
    const cooldownSeconds = Math.max(0, Math.min(86400, Number(b.cooldownSeconds || 0)));
    const autoDeleteReplySec = Math.max(0, Math.min(3600, Number(b.autoDeleteReplySec || 0)));
    const requiresBotAdmin = Boolean(b.requiresBotAdmin);

    const id = uuidv4();
    await exec(
      `INSERT INTO tenant_commands (
        id, tenant_id, command_key, trigger_name, aliases_json, prefix, permission,
        is_enabled, delete_trigger_msg, description, custom_reply, category, module_key,
        cooldown_seconds, auto_delete_reply_sec, requires_bot_admin, trigger_mode, is_system
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE)`,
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
        String(b.description || (commandKey === 'CUSTOM_TEXT' ? 'Comando de resposta personalizada' : seedMatch?.description || commandKey)).trim(),
        b.customReply ? String(b.customReply).trim() : null,
        category,
        moduleKey,
        cooldownSeconds,
        autoDeleteReplySec,
        requiresBotAdmin,
        triggerMode,
      ]
    );

    if (seedMatch) {
      await exec(`DELETE FROM tenant_command_tombstones WHERE tenant_id = ? AND command_key = ?`, [
        tenantId,
        commandKey,
      ]).catch(() => {});
    }

    commandService.invalidateCache(tenantId);
    await logService.record({
      tenantId,
      category: 'command',
      severity: 'action',
      actorName: req.user!.username,
      title: `Comando ${prefix}${triggerName} criado`,
      actionTaken: 'command_created',
      details: { commandKey, prefix, triggerName, permission, moduleKey },
    });

    res.json({ success: true, id });
  }

  public async update(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(`SELECT * FROM tenant_commands WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      tenantId,
    ]);
    if (!rows.length) {
      throw new NotFoundError('Comando não encontrado.');
    }

    const b = req.body || {};
    const nextMode =
      b.triggerMode !== undefined && ['PREFIX', 'KEYWORD', 'REGEX'].includes(String(b.triggerMode))
        ? String(b.triggerMode)
        : String(rows[0].trigger_mode || 'PREFIX');
    const triggerName =
      b.triggerName !== undefined
        ? nextMode === 'REGEX'
          ? String(b.triggerName).trim()
          : normalizeTrigger(b.triggerName)
        : null;
    if (b.triggerName !== undefined && !triggerName) {
      throw new ValidationError('Nome do comando inválido.');
    }
    if (nextMode === 'REGEX' && triggerName && !isSafeRegexPattern(triggerName)) {
      throw new ValidationError('Expressão REGEX inválida ou bloqueada por proteção anti-ReDoS.');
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
    const commandKey = b.commandKey !== undefined ? String(b.commandKey).trim().slice(0, 80) : null;
    const category = b.category !== undefined ? String(b.category).trim().slice(0, 60) : null;
    const moduleKey = b.moduleKey !== undefined ? String(b.moduleKey).trim().slice(0, 60) : null;

    await exec(
      `UPDATE tenant_commands
       SET command_key = COALESCE(?, command_key),
           trigger_name = COALESCE(?, trigger_name),
           aliases_json = COALESCE(?, aliases_json),
           prefix = COALESCE(?, prefix),
           permission = COALESCE(?, permission),
           is_enabled = COALESCE(?, is_enabled),
           delete_trigger_msg = COALESCE(?, delete_trigger_msg),
           description = COALESCE(?, description),
           custom_reply = ?,
           category = COALESCE(?, category),
           module_key = COALESCE(?, module_key),
           cooldown_seconds = COALESCE(?, cooldown_seconds),
           auto_delete_reply_sec = COALESCE(?, auto_delete_reply_sec),
           requires_bot_admin = COALESCE(?, requires_bot_admin),
           trigger_mode = COALESCE(?, trigger_mode)
       WHERE id = ? AND tenant_id = ?`,
      [
        commandKey,
        triggerName,
        aliasesJson,
        prefix,
        permission,
        b.isEnabled !== undefined ? Boolean(b.isEnabled) : null,
        b.deleteTriggerMsg !== undefined ? Boolean(b.deleteTriggerMsg) : null,
        b.description !== undefined ? String(b.description).trim() : null,
        b.customReply !== undefined ? String(b.customReply).trim() || null : rows[0].custom_reply,
        category,
        moduleKey,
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
  }

  public async clone(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const newId = await commandService.cloneCommand(tenantId, req.params.id);
    if (!newId) {
      throw new NotFoundError('Comando de origem não encontrado.');
    }
    res.json({ success: true, id: newId });
  }

  public async bulkPrefix(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const { prefix } = req.body as z.infer<typeof bulkPrefixBodySchema>;
    await commandService.ensureTenantCommands(tenantId);
    await exec(`UPDATE tenant_commands SET prefix = ? WHERE tenant_id = ?`, [prefix, tenantId]);
    commandService.invalidateCache(tenantId);
    res.json({ success: true, prefix });
  }

  public async bulkAction(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const body = req.body as z.infer<typeof bulkActionBodySchema>;
    const result = await commandService.bulkAction(tenantId, body);
    await logService.record({
      tenantId,
      category: 'command',
      severity: 'action',
      actorName: req.user!.username,
      title: `Ação em lote (${body.action}) em ${result.affected} comando(s)`,
      actionTaken: `commands_bulk_${body.action}`,
    });
    res.json({ success: true, ...result });
  }

  public async resetDefaults(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const commands = await commandService.resetDefaults(tenantId);
    res.json({ success: true, commands });
  }

  public async restoreDefault(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const ok = await commandService.restoreSingleDefault(tenantId, String(req.params.commandKey));
    if (!ok) {
      throw new NotFoundError('Comando nativo não encontrado no catálogo.');
    }
    const commands = await commandService.listCommands(tenantId, false);
    res.json({ success: true, commands });
  }

  public async remove(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const removed = await commandService.deleteCommand(tenantId, req.params.id);
    if (!removed) {
      throw new NotFoundError('Comando não encontrado.');
    }
    await logService.record({
      tenantId,
      category: 'command',
      severity: 'action',
      actorName: req.user!.username,
      title: `Comando !${removed.triggerName} excluído`,
      actionTaken: 'command_deleted',
      details: removed,
    });
    res.json({ success: true, removed });
  }

  public async exportJson(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const commands = await commandService.listCommands(tenantId, false);
    res.json({
      success: true,
      exportedAt: new Date().toISOString(),
      count: commands.length,
      commands: commands.map((c) => ({
        commandKey: c.commandKey,
        triggerName: c.triggerName,
        aliases: c.aliases,
        prefix: c.prefix,
        permission: c.permission,
        isEnabled: c.isEnabled,
        deleteTriggerMsg: c.deleteTriggerMsg,
        description: c.description,
        customReply: c.customReply,
        category: c.category,
        moduleKey: c.moduleKey,
        triggerMode: c.triggerMode,
        cooldownSeconds: c.cooldownSeconds,
        autoDeleteReplySec: c.autoDeleteReplySec,
        requiresBotAdmin: c.requiresBotAdmin,
      })),
    });
  }

  public async importJson(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const { commands } = req.body as z.infer<typeof importCommandsBodySchema>;
    const existing = await commandService.listCommands(tenantId, false);
    const byTrigger = new Map(existing.map((c) => [`${c.prefix}:${c.triggerName}`, c]));
    let created = 0;
    let updated = 0;

    for (const item of commands) {
      const mode = item.triggerMode || 'PREFIX';
      const triggerName =
        mode === 'REGEX' ? String(item.triggerName).trim() : normalizeTrigger(item.triggerName);
      if (!triggerName) continue;
      if (mode === 'REGEX' && !isSafeRegexPattern(triggerName)) continue;

      const prefix = item.prefix || '!';
      const aliases = (item.aliases || []).map(normalizeTrigger).filter(Boolean);
      const match = byTrigger.get(`${prefix}:${triggerName}`);

      if (match) {
        await exec(
          `UPDATE tenant_commands
           SET aliases_json = ?, permission = ?, is_enabled = ?, delete_trigger_msg = ?,
               description = ?, custom_reply = ?, category = ?, module_key = ?,
               cooldown_seconds = ?, auto_delete_reply_sec = ?, requires_bot_admin = ?, trigger_mode = ?
           WHERE id = ? AND tenant_id = ?`,
          [
            JSON.stringify(aliases),
            item.permission || match.permission,
            item.isEnabled !== undefined ? Boolean(item.isEnabled) : match.isEnabled,
            Boolean(item.deleteTriggerMsg),
            item.description || match.description,
            item.customReply ?? match.customReply,
            item.category || match.category,
            item.moduleKey || match.moduleKey,
            item.cooldownSeconds ?? match.cooldownSeconds,
            item.autoDeleteReplySec ?? match.autoDeleteReplySec,
            Boolean(item.requiresBotAdmin),
            mode,
            match.id,
            tenantId,
          ]
        );
        updated++;
      } else {
        await exec(
          `INSERT INTO tenant_commands (
            id, tenant_id, command_key, trigger_name, aliases_json, prefix, permission,
            is_enabled, delete_trigger_msg, description, custom_reply, category, module_key,
            cooldown_seconds, auto_delete_reply_sec, requires_bot_admin, trigger_mode, is_system
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE)`,
          [
            uuidv4(),
            tenantId,
            item.commandKey || 'CUSTOM_TEXT',
            triggerName,
            JSON.stringify(aliases),
            prefix,
            item.permission || 'ADMINS',
            item.isEnabled !== undefined ? Boolean(item.isEnabled) : true,
            Boolean(item.deleteTriggerMsg),
            item.description || triggerName,
            item.customReply ?? null,
            item.category || 'personalizado',
            item.moduleKey || 'core',
            item.cooldownSeconds ?? 3,
            item.autoDeleteReplySec ?? 0,
            Boolean(item.requiresBotAdmin),
            mode,
          ]
        );
        created++;
      }
    }

    commandService.invalidateCache(tenantId);
    res.json({ success: true, created, updated });
  }

  public async diagnose(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const result = await commandService.diagnoseWorkspace(tenantId);
    res.json({ success: true, ...result });
  }

  public async fixConflicts(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const { issues } = await commandService.diagnoseWorkspace(tenantId);
    let fixedCount = 0;

    for (const issue of issues) {
      if (issue.kind === 'duplicate_trigger' && issue.commandIds && issue.commandIds.length > 1) {
        // Mantem o primeiro comando e desativa duplicados conflitantes
        for (const dupId of issue.commandIds.slice(1)) {
          await exec(`UPDATE tenant_commands SET is_enabled = FALSE WHERE id = ? AND tenant_id = ?`, [
            dupId,
            tenantId,
          ]);
          fixedCount++;
        }
      } else if (issue.kind === 'invalid_regex' && issue.commandIds?.length) {
        for (const badId of issue.commandIds) {
          await exec(`UPDATE tenant_commands SET is_enabled = FALSE WHERE id = ? AND tenant_id = ?`, [
            badId,
            tenantId,
          ]);
          fixedCount++;
        }
      }
    }

    commandService.invalidateCache(tenantId);
    const next = await commandService.diagnoseWorkspace(tenantId);
    res.json({ success: true, fixedCount, ...next });
  }
}

export const commandsController = new CommandsController();
