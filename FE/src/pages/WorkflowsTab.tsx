import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Chip } from '@heroui/react';
import { motion } from 'motion/react';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { GuideBanner } from '@/components/HelpGuide';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api';

interface WorkflowNode {
  id: string;
  type: string;
  label: string;
  category: 'trigger' | 'logic' | 'whatsapp' | 'ai' | 'security' | 'integration';
  x: number;
  y: number;
  config: Record<string, any>;
}

interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: 'output' | 'true' | 'false';
}

interface WorkflowItem {
  id: string;
  name: string;
  description: string;
  triggerType: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  isActive: boolean;
  executionCount: number;
  lastExecutedAt: string | null;
}

interface CatalogNode {
  type: string;
  category: WorkflowNode['category'];
  label: string;
  defaultConfig: Record<string, any>;
}

interface WorkflowTemplate {
  id: string;
  category?: string;
  difficulty?: string;
  name: string;
  description: string;
  howToUse?: string;
  triggerType: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

interface ExecutionRecord {
  id: string;
  workflowId: string;
  triggerType: string;
  status: 'success' | 'error';
  durationMs: number;
  errorMessage: string | null;
  startedAt: string;
  nodeLogs: Array<{
    nodeId: string;
    nodeLabel: string;
    nodeType: string;
    status: string;
    durationMs: number;
    error?: string;
  }>;
}

const CATEGORY_COLORS: Record<WorkflowNode['category'], string> = {
  trigger: 'border-amber-500/60 bg-amber-500/10 text-amber-400',
  logic: 'border-sky-500/60 bg-sky-500/10 text-sky-400',
  whatsapp: 'border-emerald-500/60 bg-emerald-500/10 text-emerald-400',
  ai: 'border-teal-500/60 bg-teal-500/10 text-teal-400',
  security: 'border-rose-500/60 bg-rose-500/10 text-rose-400',
  integration: 'border-cyan-500/60 bg-cyan-500/10 text-cyan-400',
};

const CATEGORY_LABELS: Record<WorkflowNode['category'], string> = {
  trigger: 'Gatilho',
  logic: 'Lógica / Fluxo',
  whatsapp: 'WhatsApp',
  ai: 'Agente IA',
  security: 'Segurança Universal',
  integration: 'HTTP / Logs',
};

export function WorkflowsTab() {
  const { workflowsTick } = useAuth();
  const [workflows, setWorkflows] = useState<WorkflowItem[]>([]);
  const [catalog, setCatalog] = useState<CatalogNode[]>([]);
  const [templates, setTemplates] = useState<WorkflowTemplate[]>([]);
  const [executions, setExecutions] = useState<ExecutionRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<WorkflowItem | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [connectingFrom, setConnectingFrom] = useState<{ nodeId: string; handle: 'output' | 'true' | 'false' } | null>(
    null
  );
  const [subView, setSubView] = useState<'canvas' | 'executions' | 'templates'>('canvas');
  const [tplCategory, setTplCategory] = useState<string>('Todas');
  const [tplSearch, setTplSearch] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [lastTestResult, setLastTestResult] = useState<any>(null);

  const dragStateRef = useRef<{
    nodeId: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [catRes, wfRes, execRes] = await Promise.all([
        apiFetch<{ nodeCatalog: CatalogNode[]; templates: WorkflowTemplate[] }>('/api/workflows/catalog'),
        apiFetch<{ workflows: WorkflowItem[] }>('/api/workflows'),
        apiFetch<{ executions: ExecutionRecord[] }>('/api/workflows/executions'),
      ]);
      setCatalog(catRes.nodeCatalog || []);
      setTemplates(catRes.templates || []);
      const list = wfRes.workflows || [];
      setWorkflows(list);
      setExecutions(execRes.executions || []);
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0].id);
        setDraft(list[0]);
        setSelectedNodeId(list[0].nodes?.[0]?.id || null);
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao carregar automações n8n.' });
    }
  }, [selectedId]);

  useEffect(() => {
    loadAll();
  }, [loadAll, workflowsTick]);

  const selectWorkflow = (wf: WorkflowItem) => {
    setSelectedId(wf.id);
    setDraft(JSON.parse(JSON.stringify(wf)));
    setSelectedNodeId(wf.nodes?.[0]?.id || null);
    setConnectingFrom(null);
    setLastTestResult(null);
  };

  const createWorkflow = async (tpl?: WorkflowTemplate) => {
    try {
      setSaving(true);
      setFeedback(null);
      const nodes: WorkflowNode[] = tpl
        ? JSON.parse(JSON.stringify(tpl.nodes))
        : [
            {
              id: `n_${Date.now()}`,
              type: 'trigger.whatsapp_message',
              category: 'trigger',
              label: 'Quando Receber Mensagem',
              x: 80,
              y: 140,
              config: { containsText: '' },
            },
            {
              id: `n_${Date.now() + 1}`,
              type: 'wa.send_text',
              category: 'whatsapp',
              label: 'Responder Grupo',
              x: 400,
              y: 140,
              config: { target: 'group', message: 'Recebido com sucesso, {{senderName}}!' },
            },
          ];
      const edges: WorkflowEdge[] = tpl
        ? JSON.parse(JSON.stringify(tpl.edges))
        : [{ id: `e_${Date.now()}`, source: nodes[0].id, target: nodes[1].id, sourceHandle: 'output' }];

      const res = await apiFetch<{ id: string }>('/api/workflows', {
        method: 'POST',
        body: JSON.stringify({
          name: tpl ? tpl.name : `Fluxo n8n #${workflows.length + 1}`,
          description: tpl ? tpl.description : 'Automação personalizada do Workspace',
          triggerType: tpl ? tpl.triggerType : 'trigger.whatsapp_message',
          nodes,
          edges,
          isActive: false,
        }),
      });
      await loadAll();
      const created: WorkflowItem = {
        id: res.id,
        name: tpl ? tpl.name : `Fluxo n8n #${workflows.length + 1}`,
        description: tpl ? tpl.description : 'Automação personalizada do Workspace',
        triggerType: tpl ? tpl.triggerType : 'trigger.whatsapp_message',
        nodes,
        edges,
        isActive: false,
        executionCount: 0,
        lastExecutedAt: null,
      };
      selectWorkflow(created);
      setSubView('canvas');
      setFeedback({ type: 'ok', text: 'Fluxo criado no editor n8n! Ajuste os nós e salve quando quiser.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao criar fluxo.' });
    } finally {
      setSaving(false);
    }
  };

  const saveWorkflow = async () => {
    if (!draft) return;
    try {
      setSaving(true);
      setFeedback(null);
      await apiFetch(`/api/workflows/${draft.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: draft.name,
          description: draft.description,
          triggerType: draft.nodes.find((n) => n.type.startsWith('trigger.'))?.type || draft.triggerType,
          nodes: draft.nodes,
          edges: draft.edges,
          isActive: draft.isActive,
        }),
      });
      await loadAll();
      setFeedback({ type: 'ok', text: 'Fluxo n8n salvo no banco de dados com sucesso!' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao salvar fluxo.' });
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async () => {
    if (!draft) return;
    const nextActive = !draft.isActive;
    const updated = { ...draft, isActive: nextActive };
    setDraft(updated);
    try {
      await apiFetch(`/api/workflows/${draft.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: nextActive }),
      });
      setWorkflows((prev) => prev.map((w) => (w.id === draft.id ? { ...w, isActive: nextActive } : w)));
      setFeedback({
        type: 'ok',
        text: nextActive ? 'Automação ATIVADA em tempo real!' : 'Automação pausada.',
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Falha ao alternar status.' });
    }
  };

  const deleteWorkflow = async (id: string) => {
    try {
      await apiFetch(`/api/workflows/${id}`, { method: 'DELETE' });
      const next = workflows.filter((w) => w.id !== id);
      setWorkflows(next);
      if (draft?.id === id) {
        if (next[0]) selectWorkflow(next[0]);
        else {
          setSelectedId(null);
          setDraft(null);
        }
      }
      setFeedback({ type: 'ok', text: 'Fluxo removido.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao excluir.' });
    }
  };

  const testWorkflow = async (dryRun: boolean) => {
    if (!draft) return;
    try {
      setTesting(true);
      setFeedback(null);
      await saveWorkflow();
      const res = await apiFetch<{ execution: any }>(`/api/workflows/${draft.id}/test`, {
        method: 'POST',
        body: JSON.stringify({ dryRun }),
      });
      setLastTestResult(res.execution);
      await loadAll();
      setFeedback({
        type: res.execution?.status === 'success' ? 'ok' : 'err',
        text:
          res.execution?.status === 'success'
            ? `Teste concluído (${res.execution?.durationMs || 0}ms, ${res.execution?.logs?.length || 0} nós executados).`
            : `Teste encerrado com falha: ${res.execution?.error || 'verifique os nós'}`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Falha ao executar teste.' });
    } finally {
      setTesting(false);
    }
  };

  const addNodeToCanvas = (catNode: CatalogNode) => {
    if (!draft) return;
    const newNode: WorkflowNode = {
      id: `n_${Date.now().toString(36)}`,
      type: catNode.type,
      category: catNode.category,
      label: catNode.label,
      x: 120 + (draft.nodes.length % 4) * 230,
      y: 100 + Math.floor(draft.nodes.length / 4) * 150,
      config: JSON.parse(JSON.stringify(catNode.defaultConfig || {})),
    };
    setDraft({ ...draft, nodes: [...draft.nodes, newNode] });
    setSelectedNodeId(newNode.id);
  };

  const removeNode = (nodeId: string) => {
    if (!draft) return;
    setDraft({
      ...draft,
      nodes: draft.nodes.filter((n) => n.id !== nodeId),
      edges: draft.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
    });
    if (selectedNodeId === nodeId) setSelectedNodeId(null);
  };

  const removeEdge = (edgeId: string) => {
    if (!draft) return;
    setDraft({ ...draft, edges: draft.edges.filter((e) => e.id !== edgeId) });
  };

  const finishConnect = (targetNodeId: string) => {
    if (!draft || !connectingFrom || connectingFrom.nodeId === targetNodeId) {
      setConnectingFrom(null);
      return;
    }
    const exists = draft.edges.some(
      (e) =>
        e.source === connectingFrom.nodeId &&
        e.target === targetNodeId &&
        (e.sourceHandle || 'output') === connectingFrom.handle
    );
    if (!exists) {
      setDraft({
        ...draft,
        edges: [
          ...draft.edges,
          {
            id: `e_${Date.now().toString(36)}`,
            source: connectingFrom.nodeId,
            target: targetNodeId,
            sourceHandle: connectingFrom.handle,
          },
        ],
      });
    }
    setConnectingFrom(null);
  };

  const onCanvasMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st || !draft) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            nodes: prev.nodes.map((n) =>
              n.id === st.nodeId
                ? { ...n, x: Math.max(12, st.origX + dx), y: Math.max(12, st.origY + dy) }
                : n
            ),
          }
        : prev
    );
  };

  const onCanvasMouseUp = () => {
    dragStateRef.current = null;
  };

  const selectedNode = draft?.nodes.find((n) => n.id === selectedNodeId) || null;

  const updateSelectedNodeConfig = (key: string, value: any) => {
    if (!draft || !selectedNode) return;
    setDraft({
      ...draft,
      nodes: draft.nodes.map((n) =>
        n.id === selectedNode.id ? { ...n, config: { ...n.config, [key]: value } } : n
      ),
    });
  };

  const updateSelectedNodeLabel = (label: string) => {
    if (!draft || !selectedNode) return;
    setDraft({
      ...draft,
      nodes: draft.nodes.map((n) => (n.id === selectedNode.id ? { ...n, label } : n)),
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[var(--foreground)] flex items-center gap-2.5">
            <AnimatedIconsax name="cpu" size={22} variant="Bulk" className="text-[var(--accent)]" />
            <span>08 · Automações Visuais n8n NexusWA</span>
          </h1>
          <p className="text-xs text-[var(--muted)] mt-1">
            08.1 · Crie fluxos arrastando nós conectados entre Gatilhos do WhatsApp, Condições IF, Delays Humanos, IA e Webhooks HTTP.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={subView === 'canvas' ? 'primary' : 'secondary'}
            onPress={() => setSubView('canvas')}
          >
            08.1 Editor Visual
          </Button>
          <Button
            size="sm"
            variant={subView === 'templates' ? 'primary' : 'secondary'}
            onPress={() => setSubView('templates')}
          >
            08.2 Templates Prontos ({templates.length})
          </Button>
          <Button
            size="sm"
            variant={subView === 'executions' ? 'primary' : 'secondary'}
            onPress={() => setSubView('executions')}
          >
            08.3 Execuções ({executions.length})
          </Button>
          <Button size="sm" variant="primary" onPress={() => createWorkflow()} isDisabled={saving}>
            <AnimatedIconsax name="add" size={15} />
            Novo Fluxo n8n
          </Button>
        </div>
      </div>

      <GuideBanner
        title="Como usar o Construtor Visual n8n do NexusWA (Guia Passo a Passo)"
        summary="Aqui você cria automações visuais estilo Lego sem escrever código: escolha um Gatilho (ex: Membro Entrou), adicione condições e defina o que o bot faz (enviar histórico, responder com IA ou avisar seu CRM)."
        steps={[
          {
            title: '1. Comece por um Template Pronto',
            detail:
              'Clique em "Templates Prontos (25)" no topo, escolha uma categoria e clique em "Importar Template para Canvas". É o jeito mais fácil!',
          },
          {
            title: '2. Personalize clicando no Bloco',
            detail:
              'Clique em qualquer caixa no quadro para editar o texto ou URL na barra lateral direita. Para ligar caixas, clique na bolinha de saída e depois na caixa destino.',
          },
          {
            title: '3. Teste e Ative o Fluxo',
            detail:
              'Use "Testar Fluxo (Simular)" para conferir se todos os blocos ficaram verdes e clique em "Salvar & Ativar" para ligar nos grupos.',
          },
        ]}
        options={[
          {
            term: 'Variáveis Mágicas {{...}}',
            explanation:
              'Dentro das mensagens você pode escrever {{senderName}} (nome do membro), {{senderPhone}} (número), {{groupName}} (nome do grupo), {{text}} (texto recebido) e {{aiReply}} (resposta gerada pela IA).',
          },
          {
            term: 'Saídas Verde / Vermelho (IF)',
            explanation:
              'Blocos de Condição IF têm duas saídas: "VERDADEIRO" (quando a regra bater) e "FALSO" (quando não bater).',
          },
        ]}
        tip="Para editar textos rapidamente em um modelo importado, clique no bloco 'Enviar Mensagem' e ajuste só a frase entre aspas."
      />

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl text-xs font-medium border ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {subView === 'templates' && (() => {
        const categories = ['Todas', ...Array.from(new Set(templates.map((t) => t.category || 'Geral')))];
        const visibleTemplates = templates.filter((tpl) => {
          if (tplCategory !== 'Todas' && (tpl.category || 'Geral') !== tplCategory) return false;
          if (tplSearch.trim()) {
            const q = tplSearch.toLowerCase();
            return (
              tpl.name.toLowerCase().includes(q) ||
              tpl.description.toLowerCase().includes(q) ||
              (tpl.category || '').toLowerCase().includes(q)
            );
          }
          return true;
        });

        return (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setTplCategory(cat)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition ${
                      tplCategory === cat
                        ? 'bg-[var(--accent)] text-white border-transparent'
                        : 'bg-[var(--surface-secondary)] border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={tplSearch}
                onChange={(e) => setTplSearch(e.target.value)}
                placeholder="Buscar nos 25 templates (ex: hotmart, pix, tigrinho, vip...)"
                className="w-full sm:w-72 px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {visibleTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <Chip size="sm" color="accent" variant="soft" className="text-[10px]">
                        {tpl.category || tpl.triggerType}
                      </Chip>
                      {tpl.difficulty && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            tpl.difficulty === 'Iniciante'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : tpl.difficulty === 'Intermediário'
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                              : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                          }`}
                        >
                          {tpl.difficulty}
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-bold text-[var(--foreground)]">{tpl.name}</div>
                    <p className="text-xs text-[var(--muted)] leading-relaxed">{tpl.description}</p>
                    {tpl.howToUse && (
                      <div className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-[11px] text-[var(--muted)] leading-relaxed">
                        <strong className="text-sky-300">O que ajustar: </strong>
                        {tpl.howToUse}
                      </div>
                    )}
                    <div className="text-[11px] text-[var(--muted)] pt-1">
                      {tpl.nodes.length} nós interligados • {tpl.edges.length} conexões
                    </div>
                  </div>
                  <Button size="sm" variant="primary" onPress={() => createWorkflow(tpl)} isDisabled={saving}>
                    Importar Template para Canvas
                  </Button>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {subView === 'executions' && (
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-3">
          <div className="text-sm font-bold text-[var(--foreground)]">Histórico Real de Execuções n8n</div>
          {executions.length === 0 ? (
            <div className="text-xs text-[var(--muted)] py-8 text-center">
              Nenhuma execução registrada ainda. Teste ou ative um fluxo no Editor Visual.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[540px] overflow-y-auto">
              {executions.map((ex) => (
                <div
                  key={ex.id}
                  className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Chip size="sm" color={ex.status === 'success' ? 'success' : 'danger'} variant="soft">
                        {ex.status === 'success' ? 'SUCESSO' : 'FALHA'}
                      </Chip>
                      <span className="text-xs font-semibold text-[var(--foreground)]">{ex.triggerType}</span>
                      <span className="text-[11px] text-[var(--muted)]">{ex.durationMs}ms</span>
                    </div>
                    <span className="text-[11px] text-[var(--muted)]">
                      {new Date(ex.startedAt).toLocaleString('pt-BR')}
                    </span>
                  </div>
                  {ex.errorMessage && <div className="text-xs text-rose-400">{ex.errorMessage}</div>}
                  <div className="flex flex-wrap gap-1.5">
                    {(ex.nodeLogs || []).map((nl, i) => (
                      <span
                        key={`${ex.id}-${i}`}
                        className={`px-2 py-0.5 rounded-md text-[10px] border ${
                          nl.status === 'ok'
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                            : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                        }`}
                      >
                        {nl.nodeLabel} ({nl.durationMs}ms)
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subView === 'canvas' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* Left Rail: Workflows list & Node Palette */}
          <div className="xl:col-span-3 space-y-4">
            <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-4 space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                Meus Fluxos ({workflows.length})
              </div>
              {workflows.length === 0 ? (
                <div className="text-xs text-[var(--muted)] py-4">
                  Nenhum fluxo salvo ainda. Clique em "Novo Fluxo n8n" ou importe um template.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {workflows.map((wf) => (
                    <div
                      key={wf.id}
                      onClick={() => selectWorkflow(wf)}
                      className={`p-2.5 rounded-xl border cursor-pointer transition-colors flex items-center justify-between gap-2 ${
                        draft?.id === wf.id
                          ? 'bg-[var(--surface-secondary)] border-[var(--accent)]'
                          : 'border-[var(--border)] hover:bg-[var(--surface-secondary)]/60'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--foreground)] truncate">{wf.name}</div>
                        <div className="text-[10px] text-[var(--muted)] truncate">
                          {wf.nodes?.length || 0} nós • {wf.executionCount} execuções
                        </div>
                      </div>
                      <Chip size="sm" color={wf.isActive ? 'success' : 'default'} variant="soft" className="text-[9px]">
                        {wf.isActive ? 'ON' : 'OFF'}
                      </Chip>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {draft && (
              <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-4 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                  Adicionar Nó ao Canvas
                </div>
                <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                  {(['trigger', 'logic', 'whatsapp', 'ai', 'security', 'integration'] as const).map((cat) => {
                    const items = catalog.filter((c) => c.category === cat);
                    if (!items.length) return null;
                    return (
                      <div key={cat} className="space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                          {CATEGORY_LABELS[cat]}
                        </div>
                        {items.map((item) => (
                          <button
                            key={item.type}
                            type="button"
                            onClick={() => addNodeToCanvas(item)}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg bg-[var(--surface-secondary)] hover:border-[var(--accent)] border border-[var(--border)] text-[11px] font-medium text-[var(--foreground)] transition-colors cursor-pointer"
                          >
                            + {item.label}
                          </button>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Center Canvas & Toolbar */}
          <div className="xl:col-span-6 space-y-3">
            {!draft ? (
              <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-12 text-center space-y-4">
                <AnimatedIconsax name="cpu" size={38} variant="Bulk" className="text-[var(--accent)] mx-auto" />
                <div className="text-sm font-bold text-[var(--foreground)]">
                  Construa automações n8n nativas para WhatsApp
                </div>
                <p className="text-xs text-[var(--muted)] max-w-md mx-auto">
                  Conecte entradas de grupos, envio automático de histórico, moderação por IA, bloqueio universal e Webhooks externos em um único fluxo visual.
                </p>
                <div className="flex justify-center gap-2">
                  <Button size="sm" variant="primary" onPress={() => createWorkflow()}>
                    Criar Primeiro Fluxo
                  </Button>
                  <Button size="sm" variant="secondary" onPress={() => setSubView('templates')}>
                    Ver Templates Prontos
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-3.5 flex flex-wrap items-center justify-between gap-2">
                  <input
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    className="bg-transparent text-sm font-bold text-[var(--foreground)] border-b border-transparent focus:border-[var(--accent)] outline-none min-w-[200px]"
                    placeholder="Nome do fluxo"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant={draft.isActive ? 'primary' : 'secondary'} onPress={toggleActive}>
                      {draft.isActive ? 'Ativo (ON)' : 'Pausado (OFF)'}
                    </Button>
                    <Button size="sm" variant="secondary" onPress={() => testWorkflow(true)} isDisabled={testing}>
                      <AnimatedIconsax name="flash" size={14} />
                      {testing ? 'Testando...' : 'Testar (Simulação)'}
                    </Button>
                    <Button size="sm" variant="primary" onPress={saveWorkflow} isDisabled={saving}>
                      {saving ? 'Salvando...' : 'Salvar Fluxo'}
                    </Button>
                    <button
                      type="button"
                      onClick={() => deleteWorkflow(draft.id)}
                      title="Excluir fluxo"
                      className="p-2 rounded-lg text-[var(--muted)] hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <AnimatedIconsax name="trash" size={15} />
                    </button>
                  </div>
                </div>

                {connectingFrom && (
                  <div className="px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-400 flex items-center justify-between">
                    <span>Clique no botão "Entrada" do nó de destino para concluir a ligação.</span>
                    <button
                      type="button"
                      onClick={() => setConnectingFrom(null)}
                      className="underline font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                )}

                {/* Visual Canvas */}
                <div
                  onMouseMove={onCanvasMouseMove}
                  onMouseUp={onCanvasMouseUp}
                  onMouseLeave={onCanvasMouseUp}
                  className="relative w-full h-[540px] rounded-2xl bg-[var(--surface)] border border-[var(--border)] overflow-auto select-none"
                  style={{
                    backgroundImage:
                      'radial-gradient(circle, rgba(148,163,184,0.18) 1px, transparent 1px)',
                    backgroundSize: '20px 20px',
                  }}
                >
                  <div className="relative min-w-[960px] min-h-[520px]">
                    {/* SVG Connections */}
                    <svg className="absolute inset-0 w-full h-full pointer-events-none">
                      {draft.edges.map((edge) => {
                        const src = draft.nodes.find((n) => n.id === edge.source);
                        const dst = draft.nodes.find((n) => n.id === edge.target);
                        if (!src || !dst) return null;
                        const x1 = src.x + 210;
                        const yOffset = edge.sourceHandle === 'true' ? 32 : edge.sourceHandle === 'false' ? 58 : 44;
                        const y1 = src.y + yOffset;
                        const x2 = dst.x;
                        const y2 = dst.y + 44;
                        const cx = Math.abs(x2 - x1) * 0.45 + 40;
                        const d = `M ${x1} ${y1} C ${x1 + cx} ${y1}, ${x2 - cx} ${y2}, ${x2} ${y2}`;
                        const stroke =
                          edge.sourceHandle === 'true'
                            ? '#10b981'
                            : edge.sourceHandle === 'false'
                            ? '#f43f5e'
                            : '#818cf8';
                        return (
                          <g key={edge.id}>
                            <path d={d} fill="none" stroke={stroke} strokeWidth={2.2} strokeOpacity={0.85} />
                            <circle cx={x2} cy={y2} r={4} fill={stroke} />
                          </g>
                        );
                      })}
                    </svg>

                    {/* Nodes */}
                    {draft.nodes.map((node) => {
                      const isSelected = node.id === selectedNodeId;
                      const isIf = node.type === 'condition.if';
                      return (
                        <motion.div
                          key={node.id}
                          style={{ left: node.x, top: node.y, width: 210 }}
                          onMouseDown={(e) => {
                            if ((e.target as HTMLElement).closest('button')) return;
                            setSelectedNodeId(node.id);
                            dragStateRef.current = {
                              nodeId: node.id,
                              startX: e.clientX,
                              startY: e.clientY,
                              origX: node.x,
                              origY: node.y,
                            };
                          }}
                          className={`absolute rounded-xl border p-3 shadow-sm cursor-grab active:cursor-grabbing transition-shadow bg-[var(--surface-secondary)] ${
                            isSelected
                              ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/30 z-20'
                              : 'border-[var(--border)] z-10'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5 mb-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border ${
                                CATEGORY_COLORS[node.category]
                              }`}
                            >
                              {node.category}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeNode(node.id)}
                              className="text-[var(--muted)] hover:text-rose-400 cursor-pointer"
                            >
                              <AnimatedIconsax name="close" size={13} />
                            </button>
                          </div>

                          <div className="text-xs font-bold text-[var(--foreground)] truncate">{node.label}</div>
                          <div className="text-[10px] text-[var(--muted)] truncate mt-0.5">{node.type}</div>

                          {/* Port Buttons */}
                          <div className="flex items-center justify-between gap-1 mt-2.5 pt-2 border-t border-[var(--border)]">
                            {!node.type.startsWith('trigger.') ? (
                              <button
                                type="button"
                                onClick={() => finishConnect(node.id)}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                                  connectingFrom
                                    ? 'bg-amber-500/20 border-amber-500 text-amber-300 animate-pulse'
                                    : 'bg-[var(--surface)] border-[var(--border)] text-[var(--muted)]'
                                }`}
                              >
                                Entrada
                              </button>
                            ) : (
                              <span className="text-[10px] text-amber-400 font-semibold">Início</span>
                            )}

                            <div className="flex items-center gap-1">
                              {isIf ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setConnectingFrom({ nodeId: node.id, handle: 'true' })}
                                    className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 cursor-pointer"
                                  >
                                    True
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConnectingFrom({ nodeId: node.id, handle: 'false' })}
                                    className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-500/15 border border-rose-500/40 text-rose-400 cursor-pointer"
                                  >
                                    False
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConnectingFrom({ nodeId: node.id, handle: 'output' })}
                                  className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[var(--surface)] border border-[var(--border)] text-[var(--foreground)] hover:border-[var(--accent)] cursor-pointer"
                                >
                                  Saída →
                                </button>
                              )}
                            </div>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                </div>

                {lastTestResult && (
                  <div className="rounded-xl bg-[var(--surface)] border border-[var(--border)] p-3.5 space-y-2">
                    <div className="text-xs font-bold text-[var(--foreground)]">
                      Resultado do Último Teste ({lastTestResult.durationMs}ms)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(lastTestResult.logs || []).map((l: any, idx: number) => (
                        <Chip
                          key={idx}
                          size="sm"
                          color={l.status === 'ok' ? 'success' : 'danger'}
                          variant="soft"
                          className="text-[10px]"
                        >
                          {l.nodeLabel} ({l.durationMs}ms)
                        </Chip>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Right Inspector Panel */}
          <div className="xl:col-span-3 space-y-4">
            {draft && (
              <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-4 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                  Configurar Nó Selecionado
                </div>
                {!selectedNode ? (
                  <div className="text-xs text-[var(--muted)] py-6 text-center">
                    Clique em qualquer nó no canvas para editar seus parâmetros e variáveis (`{'{{senderName}}'}`, `{'{{text}}'}`, `{'{{aiReply}}'}`).
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label className="text-[11px] font-semibold text-[var(--muted)]">Rótulo do Nó</label>
                      <input
                        value={selectedNode.label}
                        onChange={(e) => updateSelectedNodeLabel(e.target.value)}
                        className="mt-1 w-full px-3 py-1.5 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                      />
                    </div>

                    {Object.entries(selectedNode.config || {}).map(([cfgKey, cfgVal]) => (
                      <div key={cfgKey}>
                        <label className="text-[11px] font-semibold text-[var(--muted)]">{cfgKey}</label>
                        {typeof cfgVal === 'string' && cfgVal.length > 48 ? (
                          <textarea
                            rows={3}
                            value={cfgVal}
                            onChange={(e) => updateSelectedNodeConfig(cfgKey, e.target.value)}
                            className="mt-1 w-full px-3 py-1.5 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                          />
                        ) : (
                          <input
                            type={typeof cfgVal === 'number' ? 'number' : 'text'}
                            value={String(cfgVal ?? '')}
                            onChange={(e) =>
                              updateSelectedNodeConfig(
                                cfgKey,
                                typeof cfgVal === 'number' ? Number(e.target.value) : e.target.value
                              )
                            }
                            className="mt-1 w-full px-3 py-1.5 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                          />
                        )}
                      </div>
                    ))}

                    <div className="pt-2 border-t border-[var(--border)] space-y-1.5">
                      <div className="text-[11px] font-semibold text-[var(--muted)]">Conexões deste nó</div>
                      {draft.edges
                        .filter((e) => e.source === selectedNode.id || e.target === selectedNode.id)
                        .map((e) => {
                          const s = draft.nodes.find((n) => n.id === e.source)?.label || e.source;
                          const t = draft.nodes.find((n) => n.id === e.target)?.label || e.target;
                          return (
                            <div
                              key={e.id}
                              className="flex items-center justify-between text-[10px] px-2 py-1 rounded bg-[var(--surface-secondary)] border border-[var(--border)]"
                            >
                              <span className="truncate">
                                {s} ({e.sourceHandle || 'out'}) → {t}
                              </span>
                              <button
                                type="button"
                                onClick={() => removeEdge(e.id)}
                                className="text-rose-400 hover:underline ml-2 shrink-0 cursor-pointer"
                              >
                                Remover
                              </button>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
