import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../BD/connection.js';
import { requireActiveSubscription, requireAuth } from '../middlewares/auth.middleware.js';
import { validateUuidParam } from '../middlewares/security.middleware.js';
import {
  WORKFLOW_NODE_CATALOG,
  WORKFLOW_TEMPLATES,
  workflowEngine,
} from '../services/automation/workflowEngine.js';

const router = Router();
router.use(requireAuth);

router.get('/catalog', (_req, res) => {
  res.json({
    success: true,
    nodeCatalog: WORKFLOW_NODE_CATALOG,
    templates: WORKFLOW_TEMPLATES,
  });
});

router.get('/', async (req, res) => {
  try {
    const rows = await query<any>(
      `SELECT * FROM automation_workflows WHERE tenant_id = ? ORDER BY updated_at DESC`,
      [req.effectiveTenantId]
    );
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
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/', requireActiveSubscription, async (req, res) => {
  try {
    const b = req.body || {};
    const name = String(b.name || 'Novo Fluxo n8n').trim();
    const nodes = Array.isArray(b.nodes) ? b.nodes : [];
    const edges = Array.isArray(b.edges) ? b.edges : [];
    const triggerNode = nodes.find((n: any) => String(n?.type || '').startsWith('trigger.'));
    const triggerType = String(b.triggerType || triggerNode?.type || 'trigger.whatsapp_message');
    const id = uuidv4();

    await exec(
      `INSERT INTO automation_workflows (id, tenant_id, name, description, trigger_type, nodes_json, edges_json, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.effectiveTenantId,
        name,
        String(b.description || ''),
        triggerType,
        JSON.stringify(nodes),
        JSON.stringify(edges),
        Boolean(b.isActive),
      ]
    );

    res.json({ success: true, id });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.patch('/:id', validateUuidParam('id'), requireActiveSubscription, async (req, res) => {
  try {
    const tenantId = req.effectiveTenantId!;
    const rows = await query<any>(`SELECT * FROM automation_workflows WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      tenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Workflow não encontrado.' });
      return;
    }
    const cur = rows[0];
    const b = req.body || {};
    const nextNodes = Array.isArray(b.nodes) ? b.nodes : JSON.parse(cur.nodes_json || '[]');
    const triggerNode = nextNodes.find((n: any) => String(n?.type || '').startsWith('trigger.'));
    const nextTrigger = b.triggerType || triggerNode?.type || cur.trigger_type;

    await exec(
      `UPDATE automation_workflows
       SET name = ?, description = ?, trigger_type = ?, nodes_json = ?, edges_json = ?, is_active = ?
       WHERE id = ? AND tenant_id = ?`,
      [
        b.name !== undefined ? String(b.name).trim() : cur.name,
        b.description !== undefined ? String(b.description) : cur.description,
        nextTrigger,
        Array.isArray(b.nodes) ? JSON.stringify(b.nodes) : cur.nodes_json,
        Array.isArray(b.edges) ? JSON.stringify(b.edges) : cur.edges_json,
        b.isActive !== undefined ? Boolean(b.isActive) : Boolean(cur.is_active),
        req.params.id,
        tenantId,
      ]
    );

    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/:id/test', validateUuidParam('id'), requireActiveSubscription, async (req, res) => {
  try {
    const rows = await query<any>(`SELECT * FROM automation_workflows WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      req.effectiveTenantId,
    ]);
    if (!rows.length) {
      res.status(404).json({ success: false, error: 'Workflow não encontrado.' });
      return;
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
    const result = await workflowEngine.executeWorkflow(rows[0], samplePayload, {
      isDryRun: req.body?.dryRun !== false,
    });
    res.json({ success: true, execution: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.get('/executions', async (req, res) => {
  try {
    const workflowId = typeof req.query.workflowId === 'string' ? req.query.workflowId : '';
    const rows = workflowId
      ? await query<any>(
          `SELECT * FROM automation_executions WHERE tenant_id = ? AND workflow_id = ? ORDER BY started_at DESC LIMIT 80`,
          [req.effectiveTenantId, workflowId]
        )
      : await query<any>(
          `SELECT * FROM automation_executions WHERE tenant_id = ? ORDER BY started_at DESC LIMIT 80`,
          [req.effectiveTenantId]
        );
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
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.delete('/:id', validateUuidParam('id'), async (req, res) => {
  try {
    await exec(`DELETE FROM automation_workflows WHERE id = ? AND tenant_id = ?`, [
      req.params.id,
      req.effectiveTenantId,
    ]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

export default router;
