import type { Request, Response } from 'express';
import { ASSISTED_SETUP_BLUEPRINTS, assistedSetupService } from '../services/mcp/assistedSetupService.js';

class McpAssistantController {
  public async getCatalog(_req: Request, res: Response): Promise<void> {
    res.json({
      success: true,
      servers: assistedSetupService.listMcpServersCatalog(),
      blueprints: ASSISTED_SETUP_BLUEPRINTS.map((b) => ({
        id: b.id,
        name: b.name,
        badge: b.badge,
        tagline: b.description,
        description: b.description,
        idealFor: b.recommendedFor,
        recommendedFor: b.recommendedFor,
      })),
    });
  }

  public async getDiagnostic(req: Request, res: Response): Promise<void> {
    const diagnostic = await assistedSetupService.runWorkspaceDiagnostic(req.effectiveTenantId!);
    res.json({ success: true, diagnostic });
  }

  public async buildPlan(req: Request, res: Response): Promise<void> {
    const b = req.body || {};
    const groupIds = Array.isArray(b.groupIds)
      ? b.groupIds
      : Array.isArray(b.targetGroupIds)
        ? b.targetGroupIds
        : undefined;
    const plan = await assistedSetupService.buildAssistedPlan({
      tenantId: req.effectiveTenantId!,
      blueprintId: b.blueprintId,
      goalText: b.goalText,
      targetScope: b.targetScope,
      communityId: b.communityId,
      groupIds,
    });
    res.json({ success: true, plan });
  }

  public async executePlan(req: Request, res: Response): Promise<void> {
    const b = req.body || {};
    const groupIds = Array.isArray(b.groupIds)
      ? b.groupIds
      : Array.isArray(b.targetGroupIds)
        ? b.targetGroupIds
        : undefined;
    const result = await assistedSetupService.executeAssistedPlan({
      tenantId: req.effectiveTenantId!,
      actorName: req.user!.username,
      blueprintId: b.blueprintId,
      goalText: b.goalText,
      targetScope: b.targetScope,
      communityId: b.communityId,
      groupIds,
      applyConfigPatch: b.applyConfigPatch,
    });
    res.json({ success: true, ...result });
  }

  public async executeTool(req: Request, res: Response): Promise<void> {
    const b = req.body || {};
    const toolArgs =
      b.arguments && typeof b.arguments === 'object' && Object.keys(b.arguments).length > 0
        ? b.arguments
        : b.args && typeof b.args === 'object'
          ? b.args
          : {};
    const result = await assistedSetupService.executeMcpTool({
      tenantId: req.effectiveTenantId!,
      actorName: req.user!.username,
      serverId: String(b.serverId || ''),
      toolName: String(b.toolName || ''),
      args: toolArgs as Record<string, any>,
    });
    res.json({ success: true, ...result });
  }
}

export const mcpAssistantController = new McpAssistantController();
