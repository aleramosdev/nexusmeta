import type { UnitOfWorkClient } from '../../BD/ports/DatabaseAdapter.js';
import { BaseRepository } from './baseRepository.js';

export class CommandsRepository extends BaseRepository {
  public async listCommands(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT * FROM tenant_commands WHERE tenant_id = ? ORDER BY category ASC, is_system DESC, trigger_name ASC`,
      [tenantId]
    );
  }

  public async listCommandSyncRows(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, command_key, trigger_name, aliases_json, is_system, module_key, category FROM tenant_commands WHERE tenant_id = ?`,
      [tenantId]
    );
  }

  public async deleteSystemCommandByKey(tenantId: string, commandKey: string): Promise<void> {
    await this.run(
      `DELETE FROM tenant_commands WHERE tenant_id = ? AND command_key = ? AND is_system = 1`,
      [tenantId, commandKey]
    );
  }

  public async listDeletedSystemKeys(tenantId: string): Promise<string[]> {
    const rows = await this.findAll<{ command_key: string }>(
      `SELECT command_key FROM tenant_command_tombstones WHERE tenant_id = ? ORDER BY deleted_at DESC`,
      [tenantId]
    );
    return rows.map((r) => String(r.command_key));
  }

  public async insertSystemCommandIgnore(params: {
    id: string;
    tenantId: string;
    commandKey: string;
    triggerName: string;
    aliasesJson: string;
    prefix: string;
    permission: string;
    description: string;
    category: string;
    moduleKey: string;
    cooldownSeconds: number;
    requiresBotAdmin: boolean;
  }, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(
      `${this.insertIgnore('tenant_commands')} (
        id, tenant_id, command_key, trigger_name, aliases_json, prefix, permission,
        is_enabled, delete_trigger_msg, description, custom_reply, category, module_key,
        cooldown_seconds, requires_bot_admin, is_system
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, ?, NULL, ?, ?, ?, ?, 1)`,
      [
        params.id,
        params.tenantId,
        params.commandKey,
        params.triggerName,
        params.aliasesJson,
        params.prefix,
        params.permission,
        params.description,
        params.category,
        params.moduleKey,
        params.cooldownSeconds,
        params.requiresBotAdmin ? 1 : 0,
      ],
      tx
    );
  }

  public async updateSystemCommandTranslation(params: {
    id: string;
    tenantId: string;
    triggerName: string;
    aliasesJson: string;
    description: string;
    category: string;
    moduleKey: string;
  }): Promise<void> {
    await this.run(
      `UPDATE tenant_commands
       SET trigger_name = ?, aliases_json = ?, description = ?, category = ?, module_key = ?
       WHERE id = ? AND tenant_id = ? AND is_system = 1`,
      [params.triggerName, params.aliasesJson, params.description, params.category, params.moduleKey, params.id, params.tenantId]
    );
  }

  public async updateSystemCommandModule(id: string, tenantId: string, moduleKey: string, category: string): Promise<void> {
    await this.run(
      `UPDATE tenant_commands SET module_key = ?, category = ? WHERE id = ? AND tenant_id = ?`,
      [moduleKey, category, id, tenantId]
    );
  }

  public async findCommandById(id: string, tenantId: string, tx?: UnitOfWorkClient): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT * FROM tenant_commands WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [id, tenantId],
      tx
    );
  }

  public async createCustomCommand(params: {
    id: string;
    tenantId: string;
    commandKey: string;
    triggerName: string;
    aliasesJson: string;
    prefix: string;
    permission: string;
    isEnabled: boolean;
    deleteTriggerMsg: boolean;
    description: string;
    customReply: string | null;
    category: string;
    moduleKey: string;
    cooldownSeconds: number;
    autoDeleteReplySec: number;
    requiresBotAdmin: boolean;
    triggerMode: string;
  }): Promise<void> {
    await this.run(
      `INSERT INTO tenant_commands (
        id, tenant_id, command_key, trigger_name, aliases_json, prefix, permission,
        is_enabled, delete_trigger_msg, description, custom_reply, category, module_key,
        cooldown_seconds, auto_delete_reply_sec, requires_bot_admin, trigger_mode, is_system
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      [
        params.id,
        params.tenantId,
        params.commandKey,
        params.triggerName,
        params.aliasesJson,
        params.prefix,
        params.permission,
        params.isEnabled ? 1 : 0,
        params.deleteTriggerMsg ? 1 : 0,
        params.description,
        params.customReply,
        params.category,
        params.moduleKey,
        params.cooldownSeconds,
        params.autoDeleteReplySec,
        params.requiresBotAdmin ? 1 : 0,
        params.triggerMode,
      ]
    );
  }

  public async updateCommandById(params: {
    id: string;
    tenantId: string;
    commandKey: string | null;
    triggerName: string | null;
    aliasesJson: string | null;
    prefix: string | null;
    permission: string | null;
    isEnabled: boolean | null;
    deleteTriggerMsg: boolean | null;
    description: string | null;
    customReply: string | null;
    category: string | null;
    moduleKey: string | null;
    cooldownSeconds: number | null;
    autoDeleteReplySec: number | null;
    requiresBotAdmin: boolean | null;
    triggerMode: string | null;
  }): Promise<void> {
    await this.run(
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
        params.commandKey,
        params.triggerName,
        params.aliasesJson,
        params.prefix,
        params.permission,
        params.isEnabled === null ? null : params.isEnabled ? 1 : 0,
        params.deleteTriggerMsg === null ? null : params.deleteTriggerMsg ? 1 : 0,
        params.description,
        params.customReply,
        params.category,
        params.moduleKey,
        params.cooldownSeconds,
        params.autoDeleteReplySec,
        params.requiresBotAdmin === null ? null : params.requiresBotAdmin ? 1 : 0,
        params.triggerMode,
        params.id,
        params.tenantId,
      ]
    );
  }

  public async updateImportedCommand(params: {
    id: string;
    tenantId: string;
    aliasesJson: string;
    permission: string;
    isEnabled: boolean;
    deleteTriggerMsg: boolean;
    description: string;
    customReply: string | null;
    category: string;
    moduleKey: string;
    cooldownSeconds: number;
    autoDeleteReplySec: number;
    requiresBotAdmin: boolean;
    triggerMode: string;
  }): Promise<void> {
    await this.run(
      `UPDATE tenant_commands
       SET aliases_json = ?, permission = ?, is_enabled = ?, delete_trigger_msg = ?,
           description = ?, custom_reply = ?, category = ?, module_key = ?,
           cooldown_seconds = ?, auto_delete_reply_sec = ?, requires_bot_admin = ?, trigger_mode = ?
       WHERE id = ? AND tenant_id = ?`,
      [
        params.aliasesJson,
        params.permission,
        params.isEnabled ? 1 : 0,
        params.deleteTriggerMsg ? 1 : 0,
        params.description,
        params.customReply,
        params.category,
        params.moduleKey,
        params.cooldownSeconds,
        params.autoDeleteReplySec,
        params.requiresBotAdmin ? 1 : 0,
        params.triggerMode,
        params.id,
        params.tenantId,
      ]
    );
  }

  public async setAllPrefix(tenantId: string, prefix: string): Promise<void> {
    await this.run(`UPDATE tenant_commands SET prefix = ? WHERE tenant_id = ?`, [prefix, tenantId]);
  }

  public async setCommandEnabled(id: string, tenantId: string, enabled: boolean): Promise<void> {
    await this.run(`UPDATE tenant_commands SET is_enabled = ? WHERE id = ? AND tenant_id = ?`, [
      enabled ? 1 : 0,
      id,
      tenantId,
    ]);
  }

  public async deleteCommandAndRecordTombstone(
    id: string,
    tenantId: string,
    commandKey: string,
    shouldTombstone: boolean
  ): Promise<void> {
    await this.run(`DELETE FROM tenant_commands WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
    if (shouldTombstone) {
      const remaining = await this.findOne<{ id: string }>(
        `SELECT id FROM tenant_commands WHERE tenant_id = ? AND command_key = ? LIMIT 1`,
        [tenantId, commandKey]
      );
      if (!remaining) {
        await this.run(
          `${this.insertIgnore('tenant_command_tombstones')} (tenant_id, command_key) VALUES (?, ?)`,
          [tenantId, commandKey]
        ).catch(() => {});
      }
    }
  }

  public async deleteTombstone(tenantId: string, commandKey?: string): Promise<void> {
    if (commandKey) {
      await this.run(`DELETE FROM tenant_command_tombstones WHERE tenant_id = ? AND command_key = ?`, [
        tenantId,
        commandKey,
      ]);
      return;
    }
    await this.run(`DELETE FROM tenant_command_tombstones WHERE tenant_id = ?`, [tenantId]);
  }

  public async deleteTombstonesByKeys(tenantId: string, commandKeys: string[]): Promise<void> {
    if (!commandKeys.length) return;
    const ph = commandKeys.map(() => '?').join(',');
    await this.run(`DELETE FROM tenant_command_tombstones WHERE tenant_id = ? AND command_key IN (${ph})`, [
      tenantId,
      ...commandKeys,
    ]);
  }

  public async setCommandsEnabledByKeys(tenantId: string, commandKeys: string[], enabled: boolean): Promise<void> {
    if (!commandKeys.length) return;
    const ph = commandKeys.map(() => '?').join(',');
    await this.run(
      `UPDATE tenant_commands SET is_enabled = ? WHERE tenant_id = ? AND command_key IN (${ph})`,
      [enabled ? 1 : 0, tenantId, ...commandKeys]
    );
  }

  public async deleteSystemCommands(tenantId: string): Promise<void> {
    await this.run(`DELETE FROM tenant_commands WHERE tenant_id = ? AND is_system = 1`, [tenantId]);
  }

  public async bulkUpdateCommands(
    tenantId: string,
    ids: string[],
    field: 'is_enabled' | 'prefix' | 'permission',
    value: any
  ): Promise<number> {
    if (!ids.length) return 0;
    const placeholders = ids.map(() => '?').join(',');
    const dbVal = field === 'is_enabled' ? (value ? 1 : 0) : value;
    const res = await this.run(
      `UPDATE tenant_commands SET ${field} = ? WHERE tenant_id = ? AND id IN (${placeholders})`,
      [dbVal, tenantId, ...ids]
    );
    return Number(res.affectedRows || ids.length);
  }

  public async recordCommandUsage(tenantId: string, commandId: string, kind: 'exec' | 'denied'): Promise<void> {
    if (kind === 'exec') {
      await this.run(
        `UPDATE tenant_commands SET exec_count = exec_count + 1, last_executed_at = ? WHERE id = ? AND tenant_id = ?`,
        [this.nowUtc(), commandId, tenantId]
      );
      return;
    }
    await this.run(
      `UPDATE tenant_commands SET denied_count = denied_count + 1 WHERE id = ? AND tenant_id = ?`,
      [commandId, tenantId]
    );
  }

  public async setCommandsEnabledByModuleKeys(
    tenantId: string,
    moduleKeys: string[],
    enabled: boolean
  ): Promise<void> {
    if (!moduleKeys.length) return;
    const placeholders = moduleKeys.map(() => '?').join(',');
    await this.run(
      `UPDATE tenant_commands SET is_enabled = ? WHERE tenant_id = ? AND module_key IN (${placeholders})`,
      [enabled ? 1 : 0, tenantId, ...moduleKeys]
    );
  }

  public async listDiagnosticGroupConfigs(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, name, bot_is_admin, config_json FROM whatsapp_groups WHERE tenant_id = ?`,
      [tenantId]
    );
  }
}

export const commandsRepository = new CommandsRepository();
