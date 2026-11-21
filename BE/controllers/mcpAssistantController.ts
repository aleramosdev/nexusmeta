import type { Request, Response } from 'express';
import { assistedSetupService } from '../services/mcp/assistedSetupService.js';

class McpAssistantController {
  public async getCatalog(_req: Request, res: Response): Promise<void> {
    res.json({
      success: true,
      servers: assistedSetupService.listMcpServersCatalog(),
    });
  }

  public async getDiagnostic(req: Request, res: Response): Promise<void> {
    const diagnostic = await assistedSetupService.runWorkspaceDiagnostic(req.effectiveTenantId!);
    res.json({ success: true, diagnostic });
  }

  public async buildPlan(req: Request, res: Response): Promise<void> {
    const b = req.body || {};
    const plan = await assistedSetupService.buildAssistedPlan({
      tenantId: req.effectiveTenantId!,
      blueprintId: b.blueprintId,
      goalText: b.goalText,
      targetScope: b.targetScope,
      communityId: b.communityId,
      groupIds: b.groupIds,
    });
    res.json({ success: true, plan });
  }

  public async executePlan(req: Request, res: Response): Promise<void> {
    const b = req.body || {};
    const result = await assistedSetupService.executeAssistedPlan({
      tenantId: req.effectiveTenantId!,
      actorName: req.user!.username,
      blueprintId: b.blueprintId,
      goalText: b.goalText,
      targetScope: b.targetScope,
      communityId: b.communityId,
      groupIds: b.groupIds,
      applyConfigPatch: b.applyConfigPatch,
    });
    res.json({ success: true, ...result });
  }

  public async executeTool(req: Request, res: Response): Promise<void> {
    const b = req.body || {};
    const result = await assistedSetupService.executeMcpTool({
      tenantId: req.effectiveTenantId!,
      actorName: req.user!.username,
      serverId: String(b.serverId || ''),
      toolName: String(b.toolName || ''),
      args: (b.arguments && typeof b.arguments === 'object' ? b.arguments : {}) as Record<string, any>,
    });
    res.json({ success: true, ...result });
  }
}

export const mcpAssistantController = new McpAssistantController();
