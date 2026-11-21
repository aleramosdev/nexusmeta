import { useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard } from '@/components/animate-ui/components/AnimatedPrimitives';
import { GradientText } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import type { AppTab, DeepNavigationTarget, WhatsAppGroup } from '@/types';

interface McpToolInfo {
  name: string;
  description: string;
  inputSchema?: Record<string, any>;
}

interface McpServerInfo {
  id: string;
  name: string;
  version: string;
  description: string;
  toolsCount: number;
  tools: McpToolInfo[];
}

interface SetupBlueprint {
  id: string;
  name: string;
  tagline: string;
  category: string;
  idealFor: string;
  highlights: string[];
}

interface DiagnosticPillar {
  id: string;
  title: string;
  status: 'ready' | 'warn' | 'pending';
  score: number;
  summary: string;
  suggestedTab: AppTab;
  autoFixTool: { serverId: string; toolName: string } | null;
}

interface DiagnosticPayload {
  overallScore: number;
  healthLabel: string;
  killSwitchActive: boolean;
  pillars: DiagnosticPillar[];
  stats: {
    chipsConnected: number;
    chipsTotal: number;
    groupsTotal: number;
    adminGroups: number;
    linksGroups: number;
    communities: number;
    postLists: number;
  };
}

interface AssistedPlanResult {
  blueprint: SetupBlueprint;
  targetGroupsCount: number;
  targetGroupNames: string[];
  targetGroupIds: string[];
  actions: string[];
  warnings: string[];
  configPatch: Record<string, any>;
}

export function McpSetupHubTab({
  onNavigate,
}: {
  onNavigate?: (tab: AppTab, target?: DeepNavigationTarget) => void;
}) {
  const [diagnostic, setDiagnostic] = useState<DiagnosticPayload | null>(null);
  const [servers, setServers] = useState<McpServerInfo[]>([]);
  const [blueprints, setBlueprints] = useState<SetupBlueprint[]>([]);
  const [groups, setGroups] = useState<WhatsAppGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Assistente Automático
  const [selectedBlueprintId, setSelectedBlueprintId] = useState<string>('comunidade_blindada');
  const [goalText, setGoalText] = useState('');
  const [targetScope, setTargetScope] = useState<'all_admin' | 'links_promo' | 'selected'>('all_admin');
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [plan, setPlan] = useState<AssistedPlanResult | null>(null);
  const [planning, setPlanning] = useState(false);
  const [executing, setExecuting] = useState(false);

  // Executor de Tools MCP
  const [runningToolKey, setRunningToolKey] = useState<string | null>(null);
  const [toolResult, setToolResult] = useState<{ serverId: string; toolName: string; output: any } | null>(null);
  const [activeServerId, setActiveServerId] = useState<string>('nexuswa-whatsapp-mcp');

  const cardBg = 'bg-[var(--surface)] border-[var(--border)]';

  const loadAll = async () => {
    setLoading(true);
    try {
      const [diagRes, catRes, grpRes] = await Promise.all([
        apiFetch<{ diagnostic: DiagnosticPayload }>('/api/mcp-assistant/diagnostic'),
        apiFetch<{ servers: McpServerInfo[]; blueprints: SetupBlueprint[] }>('/api/mcp-assistant/catalog'),
        apiFetch<{ groups: WhatsAppGroup[] }>('/api/groups').catch(() => ({ groups: [] })),
      ]);
      setDiagnostic(diagRes.diagnostic || null);
      setServers(catRes.servers || []);
      setBlueprints(catRes.blueprints || []);
      setGroups(grpRes.groups || []);
      if (catRes.servers?.length && !catRes.servers.some((s) => s.id === activeServerId)) {
        setActiveServerId(catRes.servers[0].id);
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao carregar Central MCP.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleGeneratePlan = async (overrideBlueprintId?: string) => {
    setPlanning(true);
    setFeedback(null);
    try {
      const bpId = overrideBlueprintId || selectedBlueprintId;
      if (overrideBlueprintId) setSelectedBlueprintId(overrideBlueprintId);
      const res = await apiFetch<{ plan: AssistedPlanResult }>('/api/mcp-assistant/plan', {
        method: 'POST',
        body: JSON.stringify({
          blueprintId: goalText.trim() && !overrideBlueprintId ? undefined : bpId,
          goalText: goalText.trim() || undefined,
          targetScope,
          targetGroupIds: targetScope === 'selected' ? selectedGroupIds : undefined,
        }),
      });
      setPlan(res.plan || null);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao gerar plano assistido.' });
    } finally {
      setPlanning(false);
    }
  };

  const handleExecutePlan = async () => {
    if (!plan) return;
    setExecuting(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        updatedCount: number;
        snapshotId: string;
        blueprintName: string;
      }>('/api/mcp-assistant/execute', {
        method: 'POST',
        body: JSON.stringify({
          blueprintId: plan.blueprint.id,
          goalText: goalText.trim() || undefined,
          targetScope,
          targetGroupIds: targetScope === 'selected' ? selectedGroupIds : plan.targetGroupIds,
        }),
      });
      setFeedback({
        type: 'ok',
        text: `Blueprint "${res.blueprintName}" aplicado com sucesso em ${res.updatedCount} grupo(s)! Snapshot salvo (${res.snapshotId.slice(0, 8)}) para reversão segura.`,
      });
      setPlan(null);
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Falha ao aplicar configuração automática.' });
    } finally {
      setExecuting(false);
    }
  };

  const handleRunMcpTool = async (serverId: string, toolName: string, args: Record<string, any> = {}) => {
    const key = `${serverId}:${toolName}`;
    setRunningToolKey(key);
    setFeedback(null);
    try {
      const res = await apiFetch<{ serverId: string; toolName: string; output: any }>(
        '/api/mcp-assistant/tools/execute',
        {
          method: 'POST',
          body: JSON.stringify({ serverId, toolName, args }),
        }
      );
      setToolResult(res);
      setFeedback({ type: 'ok', text: `Tool MCP "${toolName}" executada com sucesso!` });
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || `Erro ao executar tool ${toolName}.` });
    } finally {
      setRunningToolKey(null);
    }
  };

  const handleCopyMcpJson = () => {
    const snippet = {
      mcpServers: Object.fromEntries(
        servers.map((srv) => [
          srv.id,
          {
            command: 'node',
            args: ['dist/BE/mcp/stdioRunner.js', `--server=${srv.id}`, '--mcp-stdio'],
          },
        ])
      ),
    };
    navigator.clipboard?.writeText(JSON.stringify(snippet, null, 2)).catch(() => {});
    setFeedback({
      type: 'ok',
      text: 'Configuração JSON dos 5 servidores MCP copiada! Cole em Claude Desktop, Cursor ou Antigravity.',
    });
  };

  const activeServer = servers.find((s) => s.id === activeServerId) || servers[0] || null;
  const adminGroups = groups.filter((g) => g.botIsAdmin || g.botRole === 'OWNER');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">
            <GradientText text="00 · Assistente MCP & Auto-Setup Inteligente" />
          </h2>
          <p className="text-xs text-[var(--muted)] mt-1">
            Configure todo o sistema em poucos cliques com Diagnóstico 360°, Blueprints prontos, linguagem natural e 5 servidores MCP oficiais (Model Context Protocol).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RippleButton variant="secondary" onClick={handleCopyMcpJson}>
            <AnimatedIconsax name="copy" size={15} />
            <span>Copiar JSON MCP (IDE/Claude)</span>
          </RippleButton>
          <RippleButton variant="secondary" onClick={loadAll} disabled={loading}>
            <AnimatedIconsax name="refresh" size={15} spinning={loading} />
            <span>Atualizar Diagnóstico</span>
          </RippleButton>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
          }`}
        >
          <AnimatedIconsax name={feedback.type === 'ok' ? 'tickCircle' : 'warning'} size={16} />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* BLOCO 1: DIAGNÓSTICO 360° DO WORKSPACE */}
      <AnimatedCard className={`${cardBg} p-5 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-[var(--accent)]/15 border border-[var(--accent)]/40 flex flex-col items-center justify-center shrink-0">
              <span className="text-xl font-black text-[var(--accent)] leading-none">
                {diagnostic?.overallScore ?? '—'}%
              </span>
              <span className="text-[9px] uppercase font-bold text-[var(--muted)] mt-0.5">Saúde</span>
            </div>
            <div>
              <h3 className="text-sm font-bold text-[var(--foreground)]">
                Diagnóstico 360° do Workspace — {diagnostic?.healthLabel || 'Analisando...'}
              </h3>
              <p className="text-xs text-[var(--muted)] mt-0.5">
                {diagnostic
                  ? `${diagnostic.stats.chipsConnected}/${diagnostic.stats.chipsTotal} chips online • ${diagnostic.stats.communities} comunidade(s) • ${diagnostic.stats.adminGroups} grupo(s) Admin • ${diagnostic.stats.linksGroups} grupo(s) de Links`
                  : 'Verificando conectividade, IA, grupos, segurança e postagens...'}
              </p>
            </div>
          </div>
          {diagnostic?.killSwitchActive && (
            <span className="px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-400 text-xs font-bold">
              Kill Switch Global ATIVO
            </span>
          )}
        </div>

        {diagnostic && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {diagnostic.pillars.map((p) => {
              const badgeCls =
                p.status === 'ready'
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                  : p.status === 'warn'
                  ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                  : 'bg-rose-500/15 text-rose-400 border-rose-500/30';
              return (
                <div
                  key={p.id}
                  className="p-3.5 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[var(--foreground)]">{p.title}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeCls}`}>
                        {p.score}%
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--muted)] leading-relaxed">{p.summary}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {p.autoFixTool && (
                      <button
                        type="button"
                        disabled={runningToolKey === `${p.autoFixTool.serverId}:${p.autoFixTool.toolName}`}
                        onClick={() => handleRunMcpTool(p.autoFixTool!.serverId, p.autoFixTool!.toolName)}
                        className="px-2.5 py-1 rounded-lg bg-[var(--accent)]/15 border border-[var(--accent)]/40 text-[var(--accent)] text-[11px] font-bold hover:bg-[var(--accent)]/25 cursor-pointer"
                      >
                        {runningToolKey === `${p.autoFixTool.serverId}:${p.autoFixTool.toolName}`
                          ? 'Executando...'
                          : 'Auto-Corrigir via MCP'}
                      </button>
                    )}
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate(p.suggestedTab)}
                        className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px] font-semibold text-[var(--foreground)] hover:border-[var(--accent)]/50 cursor-pointer"
                      >
                        Abrir Aba →
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </AnimatedCard>

      {/* BLOCO 2: CONFIGURAÇÃO ASSISTIDA & AUTOMÁTICA (BLUEPRINTS + LINGUAGEM NATURAL) */}
      <AnimatedCard className={`${cardBg} p-5 space-y-4`}>
        <div>
          <h3 className="text-base font-bold text-[var(--foreground)] flex items-center gap-2">
            <AnimatedIconsax name="magic" size={18} className="text-[var(--accent)]" />
            <span>Configuração Assistida &amp; Automática (1 Clique com Snapshot)</span>
          </h3>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Escolha um Blueprint pronto ou descreva em português o objetivo dos seus grupos. O assistente monta o plano detalhado antes de aplicar e salva um Snapshot para reversão segura.
          </p>
        </div>

        {/* 5 Blueprints */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-2.5">
          {blueprints.map((bp) => {
            const active = selectedBlueprintId === bp.id;
            return (
              <button
                key={bp.id}
                type="button"
                onClick={() => {
                  setSelectedBlueprintId(bp.id);
                  setGoalText('');
                }}
                className={`text-left p-3 rounded-xl border transition cursor-pointer flex flex-col justify-between gap-2 ${
                  active
                    ? 'bg-[var(--accent)]/12 border-[var(--accent)] ring-1 ring-[var(--accent)]/50'
                    : 'bg-[var(--surface-secondary)]/50 border-[var(--border)] hover:border-[var(--accent)]/40'
                }`}
              >
                <div className="space-y-1">
                  <div className="text-xs font-bold text-[var(--foreground)]">{bp.name}</div>
                  <div className="text-[11px] text-[var(--muted)] leading-snug">{bp.tagline}</div>
                </div>
                <div className="text-[10px] font-semibold text-[var(--accent)]">{bp.idealFor}</div>
              </button>
            );
          })}
        </div>

        {/* Linguagem Natural + Escopo */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 text-xs">
          <div className="lg:col-span-7 space-y-1">
            <label className="block font-semibold text-[var(--muted)]">
              Ou descreva com suas palavras o que deseja configurar (opcional):
            </label>
            <input
              type="text"
              value={goalText}
              onChange={(e) => setGoalText(e.target.value)}
              placeholder='Ex: "Quero grupo de divulgação com links liberados, anti-golpe, captcha e mini-app para admins"'
              className="nwa-input text-xs"
            />
          </div>
          <div className="lg:col-span-3 space-y-1">
            <label className="block font-semibold text-[var(--muted)]">Onde aplicar:</label>
            <select
              value={targetScope}
              onChange={(e) => setTargetScope(e.target.value as any)}
              className="nwa-input text-xs"
            >
              <option value="all_admin">Todos os grupos onde sou Admin ({adminGroups.length})</option>
              <option value="links_promo">Apenas Grupos de Links &amp; Divulgação</option>
              <option value="selected">Escolher grupos específicos</option>
            </select>
          </div>
          <div className="lg:col-span-2 flex items-end">
            <RippleButton
              type="button"
              className="w-full justify-center"
              disabled={planning}
              onClick={() => handleGeneratePlan()}
            >
              <AnimatedIconsax name="flash" size={15} spinning={planning} />
              <span>{planning ? 'Gerando...' : 'Gerar Plano'}</span>
            </RippleButton>
          </div>
        </div>

        {targetScope === 'selected' && (
          <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] space-y-2">
            <div className="text-[11px] font-semibold text-[var(--muted)]">
              Selecione os grupos que receberão a configuração ({selectedGroupIds.length} selecionado(s)):
            </div>
            <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
              {groups.map((g) => {
                const checked = selectedGroupIds.includes(g.id);
                return (
                  <label
                    key={g.id}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer ${
                      checked
                        ? 'bg-[var(--accent)]/15 border-[var(--accent)]/50 text-[var(--foreground)]'
                        : 'bg-[var(--surface)] border-[var(--border)] text-[var(--muted)]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedGroupIds((prev) =>
                          prev.includes(g.id) ? prev.filter((x) => x !== g.id) : [...prev, g.id]
                        )
                      }
                      className="accent-[var(--accent)]"
                    />
                    <span className="truncate">{g.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {/* Preview do Plano Gerado */}
        {plan && (
          <div className="p-4 rounded-2xl bg-[var(--accent)]/8 border border-[var(--accent)]/40 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-sm text-[var(--foreground)]">
                  Plano Pronto: {plan.blueprint.name}
                </div>
                <div className="text-[11px] text-[var(--muted)]">
                  Alvo: <strong>{plan.targetGroupsCount} grupo(s)</strong>{' '}
                  {plan.targetGroupNames.length > 0 && `(${plan.targetGroupNames.slice(0, 4).join(', ')}${plan.targetGroupNames.length > 4 ? '...' : ''})`}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPlan(null)}
                  className="px-3 py-1.5 rounded-xl border border-[var(--border)] text-xs text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  Cancelar
                </button>
                <RippleButton type="button" disabled={executing || plan.targetGroupsCount === 0} onClick={handleExecutePlan}>
                  <AnimatedIconsax name="tickCircle" size={15} spinning={executing} />
                  <span>{executing ? 'Aplicando...' : 'Aplicar Agora (com Snapshot)'}</span>
                </RippleButton>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {plan.actions.map((act, idx) => (
                <div
                  key={idx}
                  className="px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[11px] text-[var(--foreground)] flex items-start gap-2"
                >
                  <span className="text-emerald-400 font-bold">✓</span>
                  <span>{act}</span>
                </div>
              ))}
            </div>

            {plan.warnings.length > 0 && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-300 space-y-1">
                {plan.warnings.map((w, i) => (
                  <div key={i}>⚠️ {w}</div>
                ))}
              </div>
            )}
          </div>
        )}
      </AnimatedCard>

      {/* BLOCO 3: CATÁLOGO DOS 5 SERVIDORES MCP DO NEXUSWA */}
      <AnimatedCard className={`${cardBg} p-5 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[var(--foreground)] flex items-center gap-2">
              <AnimatedIconsax name="cpu" size={18} className="text-cyan-400" />
              <span>Servidores MCP Oficiais do NexusWA ({servers.length} servidores)</span>
            </h3>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Execute ferramentas de diagnóstico, classificação, auditoria e segurança diretamente pelo painel ou conecte via Stdio JSON-RPC em agentes externos.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {servers.map((srv) => {
            const active = activeServer?.id === srv.id;
            return (
              <button
                key={srv.id}
                type="button"
                onClick={() => setActiveServerId(srv.id)}
                className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer flex items-center gap-2 ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                    : 'bg-[var(--surface-secondary)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--foreground)]'
                }`}
              >
                <span>{srv.name}</span>
                <span className="px-1.5 py-0.5 rounded text-[10px] bg-black/20 font-mono">
                  {srv.toolsCount}
                </span>
              </button>
            );
          })}
        </div>

        {activeServer && (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-mono font-bold text-[var(--accent)]">{activeServer.id}</span>
                <span className="text-[var(--muted)] ml-2">v{activeServer.version} — {activeServer.description}</span>
              </div>
              <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)]">
                stdio: --server={activeServer.id} --mcp-stdio
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {activeServer.tools.map((tool) => {
                const key = `${activeServer.id}:${tool.name}`;
                const isRunning = runningToolKey === key;
                return (
                  <div
                    key={tool.name}
                    className="p-3.5 rounded-xl bg-[var(--surface-secondary)]/40 border border-[var(--border)] flex flex-col justify-between gap-2.5"
                  >
                    <div className="space-y-1">
                      <div className="font-mono text-xs font-bold text-[var(--foreground)]">{tool.name}</div>
                      <p className="text-[11px] text-[var(--muted)] leading-relaxed">{tool.description}</p>
                    </div>
                    <div className="flex justify-end">
                      <RippleButton
                        type="button"
                        variant="secondary"
                        disabled={isRunning}
                        onClick={() => handleRunMcpTool(activeServer.id, tool.name, {})}
                      >
                        <AnimatedIconsax name="flash" size={13} spinning={isRunning} />
                        <span>{isRunning ? 'Executando...' : 'Executar Tool'}</span>
                      </RippleButton>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {toolResult && (
          <div className="p-4 rounded-xl bg-[#090d16] border border-emerald-500/35 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono font-bold text-emerald-400">
                Saída MCP: {toolResult.serverId} → {toolResult.toolName}
              </span>
              <button
                type="button"
                onClick={() => setToolResult(null)}
                className="text-[11px] text-[var(--muted)] hover:text-white cursor-pointer"
              >
                Fechar ✕
              </button>
            </div>
            <pre className="text-[11px] text-slate-200 font-mono overflow-x-auto max-h-72 leading-relaxed">
              {JSON.stringify(toolResult.output, null, 2)}
            </pre>
          </div>
        )}
      </AnimatedCard>
    </div>
  );
}
