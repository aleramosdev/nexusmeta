import type { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { NotFoundError } from '../middlewares/http.middleware.js';
import { automationRepository } from '../repositories/automationRepository.js';
import { workspaceRepository } from '../repositories/workspaceRepository.js';
import {
  WORKFLOW_NODE_CATALOG,
  WORKFLOW_TEMPLATES,
  workflowEngine,
} from '../services/automation/workflowEngine.js';

export const createWorkflowBodySchema = z.object({
  name: z.string().max(160).optional(),
  description: z.string().max(600).optional(),
  triggerType: z.string().max(120).optional(),
  nodes: z.array(z.any()).optional().default([]),
  edges: z.array(z.any()).optional().default([]),
  isActive: z.boolean().optional().default(false),
});

class WorkflowsController {
  public getCatalog(_req: Request, res: Response): void {
    res.json({
      success: true,
      nodeCatalog: WORKFLOW_NODE_CATALOG,
      templates: WORKFLOW_TEMPLATES,
    });
  }

  public async list(req: Request, res: Response): Promise<void> {
    const rows = await workspaceRepository.listTenantWorkflows(req.effectiveTenantId!);
    res.json({
      success: true,
      workflows: rows.map((w) => ({
        id: w.id,
        tenantId: w.tenant_id,
        name: w.name,
        description: w.description || '',
        triggerType: w.trigger_type,
        nodes: (() => {
          try {
            return JSON.parse(w.nodes_json || '[]');
          } catch {
            return [];
          }
        })(),
        edges: (() => {
          try {
            return JSON.parse(w.edges_json || '[]');
          } catch {
            return [];
          }
        })(),
        isActive: Boolean(w.is_active),
        executionCount: Number(w.execution_count || 0),
        lastExecutedAt: w.last_executed_at,
        createdAt: w.created_at,
        updatedAt: w.updated_at,
      })),
    });
  }

  public async create(req: Request, res: Response): Promise<void> {
    const b = req.body as z.infer<typeof createWorkflowBodySchema>;
    const name = String(b.name || 'Novo Fluxo n8n').trim();
    const nodes = Array.isArray(b.nodes) ? b.nodes : [];
    const edges = Array.isArray(b.edges) ? b.edges : [];
    const triggerNode = nodes.find((n: any) => String(n?.type || '').startsWith('trigger.'));
    const triggerType = String(b.triggerType || triggerNode?.type || 'trigger.whatsapp_message');
    const id = uuidv4();

    await automationRepository.createWorkflow({
      id,
      tenantId: req.effectiveTenantId!,
      name,
      description: String(b.description || ''),
      triggerType,
      nodesJson: JSON.stringify(nodes),
      edgesJson: JSON.stringify(edges),
      isActive: Boolean(b.isActive),
    });

    res.json({ success: true, id });
  }

  public async update(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const cur = await automationRepository.findWorkflowById(req.params.id, tenantId);
    if (!cur) {
      throw new NotFoundError('Workflow não encontrado.');
    }
    const b = req.body || {};
    const nextNodes = Array.isArray(b.nodes) ? b.nodes : JSON.parse(cur.nodes_json || '[]');
    const triggerNode = nextNodes.find((n: any) => String(n?.type || '').startsWith('trigger.'));
    const nextTrigger = b.triggerType || triggerNode?.type || cur.trigger_type;

    await automationRepository.updateWorkflow({
      id: req.params.id,
      tenantId,
      name: b.name !== undefined ? String(b.name).trim() : cur.name,
      description: b.description !== undefined ? String(b.description) : cur.description,
      triggerType: nextTrigger,
      nodesJson: Array.isArray(b.nodes) ? JSON.stringify(b.nodes) : cur.nodes_json,
      edgesJson: Array.isArray(b.edges) ? JSON.stringify(b.edges) : cur.edges_json,
      isActive: b.isActive !== undefined ? Boolean(b.isActive) : Boolean(cur.is_active),
    });

    res.json({ success: true });
  }

  public async test(req: Request, res: Response): Promise<void> {
    const wf = await automationRepository.findWorkflowById(req.params.id, req.effectiveTenantId!);
    if (!wf) {
      throw new NotFoundError('Workflow não encontrado.');
    }
    const samplePayload = {
      senderName: req.body?.senderName || 'Membro Teste',
      senderPhone: req.body?.senderPhone || '5511999998888',
      senderJid: '5511999998888@s.whatsapp.net',
      groupName: req.body?.groupName || 'Grupo Demonstração',
      groupJid: req.body?.groupJid || '',
      text: req.body?.text || 'Preciso de suporte com as regras do grupo',
      reason: req.body?.reason || 'Teste de simulação n8n',
      ticketCode: 'REV-TEST01',
      ...(req.body?.payload || {}),
    };
    const result = await workflowEngine.executeWorkflow(wf, samplePayload, {
      isDryRun: req.body?.dryRun !== false,
    });
    res.json({ success: true, execution: result });
  }

  public async listExecutions(req: Request, res: Response): Promise<void> {
    const workflowId = typeof req.query.workflowId === 'string' ? req.query.workflowId : '';
    const rows = await automationRepository.listWorkflowExecutions(req.effectiveTenantId!, workflowId || undefined);
    res.json({
      success: true,
      executions: rows.map((e) => ({
        id: e.id,
        workflowId: e.workflow_id,
        triggerType: e.trigger_type,
        status: e.status,
        durationMs: Number(e.duration_ms || 0),
        errorMessage: e.error_message,
        startedAt: e.started_at,
        finishedAt: e.finished_at,
        nodeLogs: (() => {
          try {
            return JSON.parse(e.node_logs_json || '[]');
          } catch {
            return [];
          }
        })(),
      })),
    });
  }

  public async remove(req: Request, res: Response): Promise<void> {
    await automationRepository.deleteWorkflow(req.params.id, req.effectiveTenantId!);
    res.json({ success: true });
  }
}

export const workflowsController = new WorkflowsController();
