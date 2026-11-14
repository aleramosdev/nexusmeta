import type { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { exec, query } from '../../BD/connection.js';
import { createDefaultGroupConfig, DEFAULT_GLOBAL_SETTINGS, DEFAULT_TEMPLATES } from '../config/defaults.js';
import { NotFoundError } from '../middlewares/http.middleware.js';
import { groupsRepository } from '../repositories/groupsRepository.js';
import { logService } from '../services/audit/logService.js';
import {
  findSystemModule,
  SYSTEM_MODULES_CATALOG,
  SYSTEM_MODULE_PRESETS,
} from '../services/systemModulesCatalog.js';
import { tenantService } from '../services/tenantService.js';
import { automationExtrasService } from '../services/whatsapp/automationExtrasService.js';
import { commandService, DEFAULT_SYSTEM_COMMANDS } from '../services/whatsapp/commandService.js';
import { gamesChatService } from '../services/whatsapp/gamesChatService.js';
import { mergeGroupConfig } from '../services/whatsapp/groupHelper.js';
import type { GroupConfig, GroupTemplates, TenantGlobalSettings } from '../types/index.js';

export const toggleModuleSchema = z.object({
  enabled: z.boolean(),
  applyToGroups: z.boolean().optional().default(true),
  toggleCommands: z.boolean().optional().default(true),
  groupIds: z.array(z.string()).optional(),
});

export const applyPresetSchema = z.object({
  presetId: z.string().min(1),
  scope: z.enum(['all', 'community', 'selected']).optional().default('all'),
  communityId: z.string().optional(),
  groupIds: z.array(z.string()).optional(),
});

export const updatePresetAutoRespSchema = z.object({
  isActive: z.boolean().optional(),
  triggers: z.array(z.string().min(1)).optional(),
  replies: z.array(z.string().min(1)).optional(),
  replyType: z.enum(['text', 'audio', 'image']).optional(),
});

export const bulkTemplatesSchema = z.object({
  templates: z.record(z.string()).optional(),
  resetKeys: z.array(z.string()).optional(),
  scope: z.enum(['tenant_defaults', 'all_groups', 'community', 'selected']).optional().default('all_groups'),
  communityId: z.string().optional(),
  groupIds: z.array(z.string()).optional(),
});

async function mutateTenantGlobalSettings(
  tenantId: string,
  mutator: (gs: TenantGlobalSettings) => TenantGlobalSettings
): Promise<TenantGlobalSettings> {
  const rows = await query<any>(`SELECT global_settings_json FROM tenants WHERE id = ? LIMIT 1`, [tenantId]);
  if (!rows.length) {
    throw new NotFoundError('Workspace/Tenant não encontrado.');
  }
  let current: TenantGlobalSettings = { ...DEFAULT_GLOBAL_SETTINGS };
  try {
    const parsed = JSON.parse(rows[0].global_settings_json || '{}');
    current = {
      ...DEFAULT_GLOBAL_SETTINGS,
      ...parsed,
      defaultTemplates: {
        ...DEFAULT_TEMPLATES,
        ...(parsed.defaultTemplates || {}),
      },
    };
  } catch {}
  const updated = mutator(current);
  await exec(`UPDATE tenants SET global_settings_json = ? WHERE id = ?`, [JSON.stringify(updated), tenantId]);
  return updated;
}

class ModulesController {
  public async listModules(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const [tenantBundle, groupRows, commands] = await Promise.all([
      tenantService.getById(tenantId),
      query<any>(`SELECT id, config_json FROM whatsapp_groups WHERE tenant_id = ?`, [tenantId]),
      commandService.listCommands(tenantId, false),
    ]);

    const disabledMods = new Set(tenantBundle?.tenant.globalSettings.disabledModuleIds || []);
    const groupConfigs: GroupConfig[] = groupRows.map((g) => {
      try {
        return mergeGroupConfig(JSON.parse(g.config_json || '{}'));
      } catch {
        return createDefaultGroupConfig();
      }
    });

    const modules = SYSTEM_MODULES_CATALOG.map((mod) => {
      const modCommands = commands.filter((c) => mod.commandModuleKeys.includes(c.moduleKey || 'core'));
      const activeCommandsCount = modCommands.filter((c) => c.isEnabled).length;
      const totalExecCount = modCommands.reduce((acc, c) => acc + Number(c.execCount || 0), 0);
      const enabledGroupsCount = groupConfigs.filter(
        (cfg) => !(cfg.disabledModules || []).includes(mod.id) && mod.isEnabledInGroup(cfg)
      ).length;

      return {
        id: mod.id,
        name: mod.name,
        category: mod.category,
        description: mod.description,
        commandModuleKeys: mod.commandModuleKeys,
        isGlobalEnabled: !disabledMods.has(mod.id),
        enabledGroupsCount,
        totalGroupsCount: groupConfigs.length,
        commandsCount: modCommands.length,
        activeCommandsCount,
        totalExecCount,
      };
    });

    res.json({
      success: true,
      modules,
      presets: SYSTEM_MODULE_PRESETS,
      disabledModuleIds: Array.from(disabledMods),
    });
  }

  public async toggleModule(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const moduleId = String(req.params.moduleId);
    const mod = findSystemModule(moduleId);
    if (!mod) {
      throw new NotFoundError('Módulo não encontrado.');
    }

    const { enabled, applyToGroups, toggleCommands, groupIds } = req.body as z.infer<typeof toggleModuleSchema>;

    await mutateTenantGlobalSettings(tenantId, (gs) => {
      const list = new Set(gs.disabledModuleIds || []);
      if (enabled) list.delete(mod.id);
      else list.add(mod.id);
      return { ...gs, disabledModuleIds: Array.from(list) };
    });

    if (toggleCommands) {
      const placeholders = mod.commandModuleKeys.map(() => '?').join(',');
      await exec(
        `UPDATE tenant_commands SET is_enabled = ? WHERE tenant_id = ? AND module_key IN (${placeholders})`,
        [enabled, tenantId, ...mod.commandModuleKeys]
      );
      commandService.invalidateCache(tenantId);
    }

    let updatedGroups = 0;
    if (applyToGroups) {
      const groups = await query<any>(`SELECT id, config_json FROM whatsapp_groups WHERE tenant_id = ?`, [tenantId]);
      const filterSet = groupIds?.length ? new Set(groupIds) : null;
      for (const g of groups) {
        if (filterSet && !filterSet.has(g.id)) continue;
        let cfg = createDefaultGroupConfig();
        try {
          cfg = mergeGroupConfig(JSON.parse(g.config_json || '{}'));
        } catch {}
        cfg = mod.applyToGroupConfig(cfg, enabled);
        const disMods = new Set(cfg.disabledModules || []);
        if (enabled) disMods.delete(mod.id);
        else disMods.add(mod.id);
        cfg.disabledModules = Array.from(disMods);
        await exec(`UPDATE whatsapp_groups SET config_json = ? WHERE id = ? AND tenant_id = ?`, [
          JSON.stringify(cfg),
          g.id,
          tenantId,
        ]);
        updatedGroups++;
      }
    }

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'action',
      actorName: req.user!.username,
      title: `Módulo "${mod.name}" ${enabled ? 'ativado' : 'desativado'}`,
      actionTaken: enabled ? 'module_enabled' : 'module_disabled',
      details: { moduleId: mod.id, updatedGroups },
    });

    res.json({ success: true, moduleId: mod.id, enabled, updatedGroups });
  }

  public async resetModule(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const mod = findSystemModule(String(req.params.moduleId));
    if (!mod) {
      throw new NotFoundError('Módulo não encontrado.');
    }

    await mutateTenantGlobalSettings(tenantId, (gs) => ({
      ...gs,
      disabledModuleIds: (gs.disabledModuleIds || []).filter((id) => id !== mod.id),
    }));

    const seedKeys = DEFAULT_SYSTEM_COMMANDS.filter((c) => mod.commandModuleKeys.includes(c.moduleKey)).map(
      (c) => c.commandKey
    );
    if (seedKeys.length) {
      const ph = seedKeys.map(() => '?').join(',');
      await exec(`DELETE FROM tenant_command_tombstones WHERE tenant_id = ? AND command_key IN (${ph})`, [
        tenantId,
        ...seedKeys,
      ]).catch(() => {});
      await commandService.ensureTenantCommands(tenantId);
      await exec(`UPDATE tenant_commands SET is_enabled = TRUE WHERE tenant_id = ? AND command_key IN (${ph})`, [
        tenantId,
        ...seedKeys,
      ]);
      commandService.invalidateCache(tenantId);
    }

    const applyToGroups = req.body?.applyToGroups !== false;
    let updatedGroups = 0;
    if (applyToGroups) {
      const defaults = createDefaultGroupConfig();
      const groups = await query<any>(`SELECT id, config_json FROM whatsapp_groups WHERE tenant_id = ?`, [tenantId]);
      for (const g of groups) {
        let cfg = createDefaultGroupConfig();
        try {
          cfg = mergeGroupConfig(JSON.parse(g.config_json || '{}'));
        } catch {}
        cfg = mod.resetGroupConfig(cfg, defaults);
        cfg.disabledModules = (cfg.disabledModules || []).filter((id) => id !== mod.id);
        await exec(`UPDATE whatsapp_groups SET config_json = ? WHERE id = ? AND tenant_id = ?`, [
          JSON.stringify(cfg),
          g.id,
          tenantId,
        ]);
        updatedGroups++;
      }
    }

    res.json({ success: true, moduleId: mod.id, updatedGroups });
  }

  public async deleteModule(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const mod = findSystemModule(String(req.params.moduleId));
    if (!mod) {
      throw new NotFoundError('Módulo não encontrado.');
    }

    await mutateTenantGlobalSettings(tenantId, (gs) => ({
      ...gs,
      disabledModuleIds: Array.from(new Set([...(gs.disabledModuleIds || []), mod.id])),
    }));

    const cmds = await commandService.listCommands(tenantId, false);
    const targetCmds = cmds.filter((c) => mod.commandModuleKeys.includes(c.moduleKey));
    for (const c of targetCmds) {
      await commandService.deleteCommand(tenantId, c.id);
    }

    const groups = await query<any>(`SELECT id, config_json FROM whatsapp_groups WHERE tenant_id = ?`, [tenantId]);
    for (const g of groups) {
      let cfg = createDefaultGroupConfig();
      try {
        cfg = mergeGroupConfig(JSON.parse(g.config_json || '{}'));
      } catch {}
      cfg = mod.applyToGroupConfig(cfg, false);
      cfg.disabledModules = Array.from(new Set([...(cfg.disabledModules || []), mod.id]));
      await exec(`UPDATE whatsapp_groups SET config_json = ? WHERE id = ? AND tenant_id = ?`, [
        JSON.stringify(cfg),
        g.id,
        tenantId,
      ]);
    }

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'action',
      actorName: req.user!.username,
      title: `Módulo "${mod.name}" removido do workspace (${targetCmds.length} comandos excluídos)`,
      actionTaken: 'module_deleted',
    });

    res.json({ success: true, moduleId: mod.id, deletedCommands: targetCmds.length });
  }

  public async applyPreset(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const { presetId, scope, communityId, groupIds } = req.body as z.infer<typeof applyPresetSchema>;
    const preset = SYSTEM_MODULE_PRESETS.find((p) => p.id === presetId);
    if (!preset) {
      throw new NotFoundError('Pacote modular (preset) não encontrado.');
    }

    await mutateTenantGlobalSettings(tenantId, (gs) => ({
      ...gs,
      disabledModuleIds: [...preset.disabledModuleIds],
    }));

    // Sincronizar comandos no banco para refletir módulos ativados/desativados
    const cmds = await commandService.listCommands(tenantId, false);
    const enabledSet = new Set(preset.enabledModuleIds);
    const disabledSet = new Set(preset.disabledModuleIds);
    for (const c of cmds) {
      if (enabledSet.has(c.moduleKey)) {
        await exec(`UPDATE tenant_commands SET is_enabled = TRUE WHERE id = ? AND tenant_id = ?`, [c.id, tenantId]);
      } else if (disabledSet.has(c.moduleKey)) {
        await exec(`UPDATE tenant_commands SET is_enabled = FALSE WHERE id = ? AND tenant_id = ?`, [c.id, tenantId]);
      }
    }
    commandService.invalidateCache(tenantId);

    const allGroups = await query<any>(
      `SELECT id, name, community_id, config_json FROM whatsapp_groups WHERE tenant_id = ?`,
      [tenantId]
    );
    const selectedSet = new Set(groupIds || []);
    const targetGroups = allGroups.filter((g) => {
      if (scope === 'community') return g.community_id === communityId;
      if (scope === 'selected') return selectedSet.has(g.id);
      return true;
    });

    const snapshotItems: Array<{ groupId: string; groupName: string; previousConfig: any }> = [];
    for (const g of targetGroups) {
      let cfg = createDefaultGroupConfig();
      try {
        cfg = mergeGroupConfig(JSON.parse(g.config_json || '{}'));
      } catch {}
      snapshotItems.push({ groupId: g.id, groupName: g.name, previousConfig: cfg });

      let nextCfg = { ...cfg };
      for (const mId of preset.enabledModuleIds) {
        const mod = findSystemModule(mId);
        if (mod) nextCfg = mod.applyToGroupConfig(nextCfg, true);
      }
      for (const mId of preset.disabledModuleIds) {
        const mod = findSystemModule(mId);
        if (mod) nextCfg = mod.applyToGroupConfig(nextCfg, false);
      }
      nextCfg.disabledModules = [...preset.disabledModuleIds];

      await exec(`UPDATE whatsapp_groups SET config_json = ? WHERE id = ? AND tenant_id = ?`, [
        JSON.stringify(nextCfg),
        g.id,
        tenantId,
      ]);
    }

    if (snapshotItems.length > 0) {
      await groupsRepository
        .createConfigSnapshot({
          id: uuidv4(),
          tenantId,
          targetType: scope === 'community' ? 'community' : 'group',
          targetId: scope === 'community' && communityId ? communityId : targetGroups[0].id,
          targetName: `Preset: ${preset.name}`,
          actorName: req.user!.username,
          reason: `modular_preset:${preset.id}`,
          itemsJson: JSON.stringify(snapshotItems),
          appliedKeysJson: JSON.stringify(preset.enabledModuleIds),
        })
        .catch(() => {});
    }

    await logService.record({
      tenantId,
      category: 'system',
      severity: 'action',
      actorName: req.user!.username,
      title: `Preset modular "${preset.name}" aplicado em ${targetGroups.length} grupo(s)`,
      actionTaken: 'modular_preset_applied',
    });

    res.json({ success: true, preset, updatedGroups: targetGroups.length });
  }

  public async listAutoResponsePresets(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const items = await automationExtrasService.getEditablePresets(tenantId);
    res.json({ success: true, total: items.length, items });
  }

  public async updateAutoResponsePreset(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const presetId = String(req.params.presetId);
    const body = req.body as z.infer<typeof updatePresetAutoRespSchema>;

    await mutateTenantGlobalSettings(tenantId, (gs) => {
      const disabled = new Set(gs.disabledAutoResponsePresets || []);
      if (body.isActive === false) disabled.add(presetId);
      else if (body.isActive === true) disabled.delete(presetId);

      const edited = { ...(gs.editedAutoResponsePresets || {}) };
      if (body.triggers || body.replies || body.replyType) {
        const prev = edited[presetId] || {};
        edited[presetId] = {
          triggers: body.triggers ?? prev.triggers,
          replies: body.replies ?? prev.replies,
          replyType: body.replyType ?? prev.replyType,
        };
      }
      return {
        ...gs,
        disabledAutoResponsePresets: Array.from(disabled),
        editedAutoResponsePresets: edited,
      };
    });

    res.json({ success: true });
  }

  public async deleteAutoResponsePreset(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const presetId = String(req.params.presetId);
    await mutateTenantGlobalSettings(tenantId, (gs) => {
      const disabled = new Set(gs.disabledAutoResponsePresets || []);
      disabled.add(presetId);
      return { ...gs, disabledAutoResponsePresets: Array.from(disabled) };
    });
    res.json({ success: true });
  }

  public async resetAutoResponsePresets(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    await mutateTenantGlobalSettings(tenantId, (gs) => ({
      ...gs,
      disabledAutoResponsePresets: [],
      editedAutoResponsePresets: {},
    }));
    const items = await automationExtrasService.getEditablePresets(tenantId);
    res.json({ success: true, items });
  }

  public async listArcadeCatalog(_req: Request, res: Response): Promise<void> {
    const items = gamesChatService.listHtml5Games();
    res.json({ success: true, total: items.length, items });
  }

  public async applyTemplatesBulk(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const { templates, resetKeys, scope, communityId, groupIds } = req.body as z.infer<typeof bulkTemplatesSchema>;
    const validKeys = new Set(Object.keys(DEFAULT_TEMPLATES));

    const buildMergedTemplates = (base: GroupTemplates): GroupTemplates => {
      const next = { ...base };
      if (templates) {
        for (const [k, v] of Object.entries(templates)) {
          if (validKeys.has(k) && typeof v === 'string') {
            (next as any)[k] = v;
          }
        }
      }
      if (resetKeys) {
        for (const k of resetKeys) {
          if (validKeys.has(k)) {
            (next as any)[k] = (DEFAULT_TEMPLATES as any)[k];
          }
        }
      }
      return next;
    };

    await mutateTenantGlobalSettings(tenantId, (gs) => ({
      ...gs,
      defaultTemplates: buildMergedTemplates(gs.defaultTemplates || DEFAULT_TEMPLATES),
    }));

    if (scope === 'tenant_defaults') {
      res.json({ success: true, updatedGroups: 0 });
      return;
    }

    const allGroups = await query<any>(`SELECT id, community_id, config_json FROM whatsapp_groups WHERE tenant_id = ?`, [
      tenantId,
    ]);
    const selectedSet = new Set(groupIds || []);
    const targets = allGroups.filter((g) => {
      if (scope === 'community') return g.community_id === communityId;
      if (scope === 'selected') return selectedSet.has(g.id);
      return true;
    });

    for (const g of targets) {
      let cfg = createDefaultGroupConfig();
      try {
        cfg = mergeGroupConfig(JSON.parse(g.config_json || '{}'));
      } catch {}
      cfg.templates = buildMergedTemplates(cfg.templates || DEFAULT_TEMPLATES);
      await exec(`UPDATE whatsapp_groups SET config_json = ? WHERE id = ? AND tenant_id = ?`, [
        JSON.stringify(cfg),
        g.id,
        tenantId,
      ]);
    }

    res.json({ success: true, updatedGroups: targets.length });
  }
}

export const modulesController = new ModulesController();
