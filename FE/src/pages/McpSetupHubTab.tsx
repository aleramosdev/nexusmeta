import { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard } from '@/components/animate-ui/components/AnimatedPrimitives';
import { GradientText } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import type { AppTab, DeepNavigationTarget, EmergencyKillSwitchState, WhatsAppGroup } from '@/types';

interface McpToolSchemaProperty {
  type?: string;
  description?: string;
  items?: { type?: string };
}

interface McpToolInfo {
  name: string;
  description: string;
  inputSchema?: {
    type?: string;
    properties?: Record<string, McpToolSchemaProperty>;
    required?: string[];
  };
}

interface McpServerInfo {
  id: string;
  name: string;
  version: string;
  description: string;
  toolsCount?: number;
  stdioCommand?: string;
  tools: McpToolInfo[];
}

interface SetupBlueprint {
  id: string;
  name: string;
  badge?: string;
  tagline?: string;
  description?: string;
  idealFor?: string;
  recommendedFor?: string;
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
  healthLabel?: string;
  killSwitchActive?: boolean;
  emergencyKillSwitch?: EmergencyKillSwitchState;
  pillars: DiagnosticPillar[];
  stats?: {
    chipsConnected: number;
    chipsTotal: number;
    groupsTotal: number;
    adminGroups: number;
    linksGroups: number;
    communities: number;
    postLists: number;
  };
  blueprints?: SetupBlueprint[];
}

interface AssistedPlanResult {
  blueprint: SetupBlueprint;
  targetScope?: string;
  targetGroupsCount: number;
  targetGroupNames?: string[];
  targetGroupIds?: string[];
  targetGroups?: Array<{ id: string; name: string; groupCategory?: string }>;
  actions?: string[];
  warnings?: string[];
  configPatch?: Record<string, any>;
}

const COPY_SECTIONS_OPTIONS = [
  { id: 'ops', label: 'Operação & Mini-App' },
  { id: 'presentation', label: 'Apresentações' },
  { id: 'shield', label: 'Blindagem & Anti-Scam' },
  { id: 'night', label: 'Modo Noturno' },
  { id: 'ai', label: 'IA Dual' },
  { id: 'automation', label: 'Automação & Figurinhas' },
  { id: 'engagement', label: 'XP & Economia' },
  { id: 'templates', label: 'Templates' },
  { id: 'description_rules', label: 'Descrição/Regras' },
];

const DESCRIPTION_STYLES = [
  { value: 'acolhedor', label: 'Acolhedor & Comunitário' },
  { value: 'executivo', label: 'Executivo & Profissional' },
  { value: 'divulgacao_links', label: 'Divulgação & Links' },
  { value: 'vendas', label: 'Vendas & Ofertas' },
  { value: 'gamer_descontraido', label: 'Gamer & Descontraído' },
  { value: 'comunidade_vip', label: 'Comunidade VIP' },
];

const VISUAL_STYLES = [
  { value: '', label: 'Não gerar imagem (somente descrição)' },
  { value: 'executive_clean', label: 'Emblema Executivo VIP' },
  { value: 'cyberpunk_neon', label: 'Neon Gamer / Cyberpunk' },
  { value: '3d_pixar', label: '3D Estúdio Pixar' },
  { value: 'anime_modern', label: 'Anime Moderno' },
  { value: 'realistic_photo', label: 'Fotografia Realista 8K' },
  { value: 'comic_pop', label: 'HQ / Pop Art' },
];

function getToolParamEntries(tool: McpToolInfo): Array<[string, McpToolSchemaProperty]> {
  const props = tool.inputSchema?.properties || {};
  return Object.entries(props).filter(([key]) => key !== 'tenantId');
}

function getDefaultToolArgs(
  tool: McpToolInfo,
  groups: WhatsAppGroup[],
  killSwitchActive: boolean
): Record<string, any> {
  const defaults: Record<string, any> = {};
  const firstAdminGroupId = groups.find((g) => g.botIsAdmin || g.botRole === 'OWNER')?.id || groups[0]?.id || '';
  const entries = getToolParamEntries(tool);

  for (const [key, prop] of entries) {
    if (key === 'active' && tool.name === 'set_emergency_kill_switch') {
      defaults[key] = !killSwitchActive;
    } else if (key === 'botEnabled') {
      defaults[key] = true;
    } else if (key === 'dryRun') {
      defaults[key] = true;
    } else if (key === 'enabled' || key === 'allowAdminWebLink') {
      defaults[key] = true;
    } else if (key === 'allowMemberWebLink' || key === 'forceAll' || key === 'applyDescriptionToWhatsApp') {
      defaults[key] = false;
    } else if (key === 'groupId' || key === 'sourceGroupId') {
      defaults[key] = firstAdminGroupId;
    } else if (key === 'targetGroupIds') {
      defaults[key] = [];
    } else if (key === 'sections') {
      defaults[key] = ['ops', 'shield', 'ai'];
    } else if (key === 'descriptionStyle') {
      defaults[key] = 'acolhedor';
    } else if (key === 'visualStyle') {
      defaults[key] = '';
    } else if (prop.type === 'boolean') {
      defaults[key] = false;
    } else if (prop.type === 'array') {
      defaults[key] = [];
    } else {
      defaults[key] = '';
    }
  }
  return defaults;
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
  const [selectedBlueprintId, setSelectedBlueprintId] = useState<string>('vendas_ofertas');
  const [goalText, setGoalText] = useState('');
  const [targetScope, setTargetScope] = useState<'all_admin_groups' | 'links_groups' | 'selected_groups'>(
    'all_admin_groups'
  );
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [plan, setPlan] = useState<AssistedPlanResult | null>(null);
  const [planning, setPlanning] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [lastSnapshot, setLastSnapshot] = useState<{ id: string; label: string } | null>(null);
  const [rollingBack, setRollingBack] = useState(false);

  // Executor de Tools MCP
  const [runningToolKey, setRunningToolKey] = useState<string | null>(null);
  const [toolResult, setToolResult] = useState<{ serverId: string; toolName: string; output: any } | null>(null);
  const [activeServerId, setActiveServerId] = useState<string>('nexuswa-whatsapp-mcp');
  const [toolArgsByKey, setToolArgsByKey] = useState<Record<string, Record<string, any>>>({});

  const cardBg = 'bg-[var(--surface)] border-[var(--border)]';

  const loadAll = async () => {
    setLoading(true);
    try {
      const [diagRes, catRes, grpRes] = await Promise.all([
        apiFetch<{ diagnostic: DiagnosticPayload }>('/api/mcp-assistant/diagnostic'),
        apiFetch<{ servers: McpServerInfo[]; blueprints?: SetupBlueprint[] }>('/api/mcp-assistant/catalog'),
        apiFetch<{ groups: WhatsAppGroup[] }>('/api/groups').catch(() => ({ groups: [] })),
      ]);

      const nextDiag = diagRes?.diagnostic || null;
      const nextServers = Array.isArray(catRes?.servers) ? catRes.servers : [];
      const nextBlueprints = Array.isArray(catRes?.blueprints)
        ? catRes.blueprints
        : Array.isArray(nextDiag?.blueprints)
        ? nextDiag.blueprints
        : [];
      const nextGroups = Array.isArray(grpRes?.groups) ? grpRes.groups : [];

      setDiagnostic(nextDiag);
      setServers(nextServers);
      setBlueprints(nextBlueprints);
      setGroups(nextGroups);

      if (nextBlueprints.length > 0 && !nextBlueprints.some((b) => b.id === selectedBlueprintId)) {
        setSelectedBlueprintId(nextBlueprints[0].id);
      }
      if (nextServers.length > 0 && !nextServers.some((s) => s.id === activeServerId)) {
        setActiveServerId(nextServers[0].id);
      }

      // Inicializa defaults de argumentos para tools que ainda não foram editadas
      setToolArgsByKey((prev) => {
        const next = { ...prev };
        const ksActive = Boolean(nextDiag?.killSwitchActive ?? nextDiag?.emergencyKillSwitch?.active);
        for (const srv of nextServers) {
          for (const tool of srv.tools || []) {
            const key = `${srv.id}:${tool.name}`;
            if (!next[key]) {
              next[key] = getDefaultToolArgs(tool, nextGroups, ksActive);
            } else {
              // Preenche groupId/sourceGroupId caso grupos tenham carregado depois
              const firstId =
                nextGroups.find((g) => g.botIsAdmin || g.botRole === 'OWNER')?.id || nextGroups[0]?.id || '';
              if (firstId && 'groupId' in next[key] && !next[key].groupId) {
                next[key] = { ...next[key], groupId: firstId };
              }
              if (firstId && 'sourceGroupId' in next[key] && !next[key].sourceGroupId) {
                next[key] = { ...next[key], sourceGroupId: firstId };
              }
            }
          }
        }
        return next;
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao carregar Central MCP.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    const onKillSwitchEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<EmergencyKillSwitchState>).detail;
      if (detail && typeof detail.active === 'boolean') {
        setDiagnostic((prev) =>
          prev ? { ...prev, killSwitchActive: detail.active, emergencyKillSwitch: detail } : prev
        );
      }
    };
    window.addEventListener('nexuswa:killswitch-changed', onKillSwitchEvent);
    return () => window.removeEventListener('nexuswa:killswitch-changed', onKillSwitchEvent);
  }, []);

  const adminGroups = useMemo(() => groups.filter((g) => g.botIsAdmin || g.botRole === 'OWNER'), [groups]);
  const linksGroupsCount = useMemo(
    () =>
      groups.filter((g) => (g.groupCategory || g.config?.groupCategory) === 'links_promo').length,
    [groups]
  );

  const diagStats = diagnostic?.stats || {
    chipsConnected: 0,
    chipsTotal: 0,
    groupsTotal: groups.length,
    adminGroups: adminGroups.length,
    linksGroups: linksGroupsCount,
    communities: 0,
    postLists: 0,
  };
  const killSwitchActive = Boolean(
    diagnostic?.killSwitchActive ?? diagnostic?.emergencyKillSwitch?.active ?? false
  );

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
          groupIds: targetScope === 'selected_groups' ? selectedGroupIds : undefined,
        }),
      });
      setPlan(res?.plan || null);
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
      const targetIds =
        targetScope === 'selected_groups'
          ? selectedGroupIds
          : plan.targetGroupIds || (plan.targetGroups || []).map((g) => g.id);

      const res = await apiFetch<{
        updatedCount: number;
        snapshotId?: string | null;
        blueprintName?: string;
        blueprint?: { name?: string };
      }>('/api/mcp-assistant/execute', {
        method: 'POST',
        body: JSON.stringify({
          blueprintId: plan.blueprint?.id,
          goalText: goalText.trim() || undefined,
          targetScope,
          groupIds: targetIds,
        }),
      });

      const appliedName = res?.blueprintName || res?.blueprint?.name || plan.blueprint?.name || 'Blueprint';
      const updatedCount = Number(res?.updatedCount || 0);
      const snapId = res?.snapshotId || null;

      if (snapId) {
        setLastSnapshot({ id: snapId, label: `${appliedName} (${updatedCount} grupo(s))` });
      }
      setFeedback({
        type: updatedCount > 0 ? 'ok' : 'err',
        text:
          updatedCount > 0
            ? `Blueprint "${appliedName}" aplicado com sucesso em ${updatedCount} grupo(s)!${
                snapId ? ` Snapshot salvo (${snapId.slice(0, 8)}) — você pode reverter com 1 clique se quiser.` : ''
              }`
            : 'Nenhum grupo elegível foi atualizado. Selecione grupos válidos ou sincronize seu WhatsApp primeiro.',
      });
      setPlan(null);
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Falha ao aplicar configuração automática.' });
    } finally {
      setExecuting(false);
    }
  };

  const handleRollbackLastSnapshot = async () => {
    if (!lastSnapshot) return;
    setRollingBack(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ restoredCount?: number }>(`/api/ai/config-snapshots/${lastSnapshot.id}/rollback`, {
        method: 'POST',
      });
      setFeedback({
        type: 'ok',
        text: `Snapshot "${lastSnapshot.label}" revertido com sucesso (${res?.restoredCount ?? 1} grupo(s) restaurados).`,
      });
      setLastSnapshot(null);
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao reverter snapshot.' });
    } finally {
      setRollingBack(false);
    }
  };

  const updateToolArg = (toolKey: string, field: string, value: any) => {
    setToolArgsByKey((prev) => ({
      ...prev,
      [toolKey]: {
        ...(prev[toolKey] || {}),
        [field]: value,
      },
    }));
  };

  const handleRunMcpTool = async (
    serverId: string,
    toolName: string,
    explicitArgs?: Record<string, any>
  ) => {
    const key = `${serverId}:${toolName}`;
    const rawArgs = explicitArgs !== undefined ? explicitArgs : toolArgsByKey[key] || {};

    // Limpa strings vazias opcionais antes do envio
    const cleanedArgs: Record<string, any> = {};
    for (const [k, v] of Object.entries(rawArgs)) {
      if (v === '' || v === undefined) continue;
      cleanedArgs[k] = v;
    }

    // Validação amigável no cliente para campos obrigatórios
    const srvObj = servers.find((s) => s.id === serverId);
    const toolObj = srvObj?.tools?.find((t) => t.name === toolName);
    const requiredFields = toolObj?.inputSchema?.required || [];
    for (const reqField of requiredFields) {
      const val = cleanedArgs[reqField];
      const missing =
        val === undefined ||
        val === null ||
        val === '' ||
        (Array.isArray(val) && val.length === 0);
      if (missing) {
        setFeedback({
          type: 'err',
          text: `Preencha o campo obrigatório "${reqField}" antes de executar a tool "${toolName}".`,
        });
        return;
      }
    }

    setRunningToolKey(key);
    setFeedback(null);
    try {
      const res = await apiFetch<{ serverId: string; toolName: string; output: any }>(
        '/api/mcp-assistant/tools/execute',
        {
          method: 'POST',
          body: JSON.stringify({ serverId, toolName, arguments: cleanedArgs }),
        }
      );
      setToolResult(res);
      setFeedback({ type: 'ok', text: `Tool MCP "${toolName}" executada com sucesso!` });

      if (toolName === 'set_emergency_kill_switch' && res?.output && typeof res.output.active === 'boolean') {
        window.dispatchEvent(new CustomEvent('nexuswa:killswitch-changed', { detail: res.output }));
      }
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
      text: `Configuração JSON dos ${servers.length} servidores MCP copiada! Cole em Claude Desktop, Cursor ou Antigravity.`,
    });
  };

  const activeServer = servers.find((s) => s.id === activeServerId) || servers[0] || null;
  const planActions = Array.isArray(plan?.actions) ? plan.actions : [];
  const planWarnings = Array.isArray(plan?.warnings) ? plan.warnings : [];
  const planTargetNames = Array.isArray(plan?.targetGroupNames)
    ? plan.targetGroupNames
    : Array.isArray(plan?.targetGroups)
    ? plan.targetGroups.map((g) => g.name)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">
            <GradientText text="00 · Assistente MCP & Auto-Setup Inteligente" />
          </h2>
          <p className="text-xs text-[var(--muted)] mt-1">
            Configure todo o sistema em poucos cliques com Diagnóstico 360°, 5 Blueprints prontos, linguagem natural e 5 servidores MCP oficiais (Model Context Protocol).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RippleButton variant="secondary" onClick={handleCopyMcpJson} disabled={servers.length === 0}>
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
          className={`p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <AnimatedIconsax name={feedback.type === 'ok' ? 'tickCircle' : 'warning'} size={16} />
            <span className="break-words">{feedback.text}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {lastSnapshot && (
              <button
                type="button"
                disabled={rollingBack}
                onClick={handleRollbackLastSnapshot}
                className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold text-[11px] hover:bg-amber-500/30 cursor-pointer"
              >
                {rollingBack ? 'Revertendo...' : '↩ Desfazer (Rollback)'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-[11px] opacity-70 hover:opacity-100 cursor-pointer"
            >
              ✕
            </button>
          </div>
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
                Diagnóstico 360° do Workspace — {diagnostic?.healthLabel || (loading ? 'Analisando...' : 'Pronto')}
              </h3>
              <p className="text-xs text-[var(--muted)] mt-0.5">
                {diagnostic
                  ? `${diagStats.chipsConnected}/${diagStats.chipsTotal} chips online • ${diagStats.communities} comunidade(s) • ${diagStats.adminGroups} grupo(s) Admin • ${diagStats.linksGroups} grupo(s) de Links`
                  : 'Verificando conectividade, IA, grupos, segurança e postagens...'}
              </p>
            </div>
          </div>
          {killSwitchActive && (
            <div className="flex items-center gap-2">
              <span className="px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-400 text-xs font-bold">
                Kill Switch Global ATIVO
              </span>
              <button
                type="button"
                disabled={runningToolKey === 'nexuswa-whatsapp-mcp:set_emergency_kill_switch'}
                onClick={() =>
                  handleRunMcpTool('nexuswa-whatsapp-mcp', 'set_emergency_kill_switch', {
                    active: false,
                    reason: 'Retomado pelo Assistente MCP',
                  })
                }
                className="px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold hover:bg-emerald-500/30 cursor-pointer inline-flex items-center gap-1.5"
              >
                <AnimatedIconsax name="tickCircle" size={13} />
                <span>Retomar Bot</span>
              </button>
            </div>
          )}
        </div>

        {diagnostic && Array.isArray(diagnostic.pillars) && (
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
                        onClick={() => handleRunMcpTool(p.autoFixTool!.serverId, p.autoFixTool!.toolName, {})}
                        className="px-2.5 py-1 rounded-lg bg-[var(--accent)]/15 border border-[var(--accent)]/40 text-[var(--accent)] text-[11px] font-bold hover:bg-[var(--accent)]/25 cursor-pointer"
                      >
                        {runningToolKey === `${p.autoFixTool.serverId}:${p.autoFixTool.toolName}`
                          ? 'Executando...'
                          : 'Executar via MCP'}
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
            const active = selectedBlueprintId === bp.id && !goalText.trim();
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
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-[var(--foreground)]">{bp.name}</span>
                    {bp.badge && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-[var(--accent)]/15 text-[var(--accent)] shrink-0">
                        {bp.badge}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--muted)] leading-snug">
                    {bp.tagline || bp.description}
                  </div>
                </div>
                <div className="text-[10px] font-semibold text-[var(--accent)]">
                  {bp.idealFor || bp.recommendedFor}
                </div>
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
              className="nwa-input nwa-select text-xs"
            >
              <option value="all_admin_groups">Todos os grupos onde sou Admin ({adminGroups.length})</option>
              <option value="links_groups">Apenas Grupos de Links &amp; Divulgação ({linksGroupsCount})</option>
              <option value="selected_groups">Escolher grupos específicos</option>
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

        {targetScope === 'selected_groups' && (
          <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--muted)]">
              <span>Selecione os grupos que receberão a configuração ({selectedGroupIds.length} selecionado(s)):</span>
              {groups.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedGroupIds((prev) =>
                      prev.length === groups.length ? [] : groups.map((g) => g.id)
                    )
                  }
                  className="text-[var(--accent)] hover:underline cursor-pointer"
                >
                  {selectedGroupIds.length === groups.length ? 'Desmarcar todos' : 'Selecionar todos'}
                </button>
              )}
            </div>
            {groups.length === 0 ? (
              <div className="text-[11px] text-[var(--muted)] py-2">
                Nenhum grupo sincronizado ainda. Conecte um chip na aba 02 e sincronize na aba 04.
              </div>
            ) : (
              <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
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
            )}
          </div>
        )}

        {/* Preview do Plano Gerado */}
        {plan && (
          <div className="p-4 rounded-2xl bg-[var(--accent)]/8 border border-[var(--accent)]/40 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-sm text-[var(--foreground)]">
                  Plano Pronto: {plan.blueprint?.name}
                </div>
                <div className="text-[11px] text-[var(--muted)]">
                  Alvo: <strong>{plan.targetGroupsCount} grupo(s)</strong>{' '}
                  {planTargetNames.length > 0 &&
                    `(${planTargetNames.slice(0, 4).join(', ')}${planTargetNames.length > 4 ? '...' : ''})`}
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
                <RippleButton
                  type="button"
                  disabled={executing || plan.targetGroupsCount === 0}
                  onClick={handleExecutePlan}
                >
                  <AnimatedIconsax name="tickCircle" size={15} spinning={executing} />
                  <span>{executing ? 'Aplicando...' : 'Aplicar Agora (com Snapshot)'}</span>
                </RippleButton>
              </div>
            </div>

            {planActions.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {planActions.map((act, idx) => (
                  <div
                    key={idx}
                    className="px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[11px] text-[var(--foreground)] flex items-start gap-2"
                  >
                    <span className="text-emerald-400 font-bold">✓</span>
                    <span>{act}</span>
                  </div>
                ))}
              </div>
            )}

            {planWarnings.length > 0 && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-300 space-y-1">
                {planWarnings.map((w, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <AnimatedIconsax name="warning" size={13} className="text-amber-400 shrink-0" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </AnimatedCard>

      {/* BLOCO 3: CATÁLOGO DOS 5 SERVIDORES MCP DO NEXUSWA COM PARÂMETROS INTERATIVOS */}
      <AnimatedCard className={`${cardBg} p-5 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[var(--foreground)] flex items-center gap-2">
              <AnimatedIconsax name="cpu" size={18} className="text-cyan-400" />
              <span>Servidores MCP Oficiais do NexusWA ({servers.length} servidores)</span>
            </h3>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Execute qualquer uma das ferramentas MCP com parâmetros visuais diretamente pelo painel ou conecte via Stdio JSON-RPC em agentes externos.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {servers.map((srv) => {
            const active = activeServer?.id === srv.id;
            const count = srv.toolsCount ?? srv.tools?.length ?? 0;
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
                <span className="px-1.5 py-0.5 rounded text-[10px] bg-black/20 font-mono">{count}</span>
              </button>
            );
          })}
        </div>

        {activeServer && (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-mono font-bold text-[var(--accent)]">{activeServer.id}</span>
                <span className="text-[var(--muted)] ml-2">
                  v{activeServer.version} — {activeServer.description}
                </span>
              </div>
              <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)]">
                stdio: --server={activeServer.id} --mcp-stdio
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {(activeServer.tools || []).map((tool) => {
                const key = `${activeServer.id}:${tool.name}`;
                const isRunning = runningToolKey === key;
                const paramEntries = getToolParamEntries(tool);
                const requiredSet = new Set(tool.inputSchema?.required || []);
                const currentArgs = toolArgsByKey[key] || {};

                return (
                  <div
                    key={tool.name}
                    className="p-4 rounded-xl bg-[var(--surface-secondary)]/40 border border-[var(--border)] flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2.5">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-[var(--foreground)]">{tool.name}</span>
                          {paramEntries.length === 0 ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-400">
                              1 Clique
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-cyan-500/15 text-cyan-300">
                              {paramEntries.length} parâmetro(s)
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--muted)] leading-relaxed">{tool.description}</p>
                      </div>

                      {paramEntries.length > 0 && (
                        <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-2.5 text-[11px]">
                          {paramEntries.map(([paramName, prop]) => {
                            const isReq = requiredSet.has(paramName);
                            const val = currentArgs[paramName];

                            // Seletor de Grupo Único
                            if (paramName === 'groupId' || paramName === 'sourceGroupId') {
                              return (
                                <div key={paramName}>
                                  <label className="block font-semibold text-[var(--muted)] mb-1">
                                    {paramName === 'sourceGroupId' ? 'Grupo Modelo (Origem)' : 'Grupo Alvo'}
                                    {isReq ? ' *' : ''}
                                  </label>
                                  <select
                                    value={String(val || '')}
                                    onChange={(e) => updateToolArg(key, paramName, e.target.value)}
                                    className="nwa-input nwa-select text-xs"
                                  >
                                    <option value="">Selecione um grupo...</option>
                                    {groups.map((g) => (
                                      <option key={g.id} value={g.id}>
                                        {g.name} {g.botIsAdmin ? '(Admin)' : '(Membro)'}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              );
                            }

                            // Multi-seletor de Grupos Destino
                            if (paramName === 'targetGroupIds') {
                              const arr: string[] = Array.isArray(val) ? val : [];
                              const sourceId = currentArgs.sourceGroupId || '';
                              const candidates = groups.filter((g) => g.id !== sourceId);
                              return (
                                <div key={paramName} className="space-y-1">
                                  <label className="block font-semibold text-[var(--muted)]">
                                    Grupos de Destino ({arr.length} selecionado(s)){isReq ? ' *' : ''}
                                  </label>
                                  <div className="max-h-28 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1 p-1.5 rounded-lg bg-[var(--surface-secondary)]/50 border border-[var(--border)]">
                                    {candidates.length === 0 ? (
                                      <span className="text-[10px] text-[var(--muted)] p-1">
                                        Sincronize pelo menos 2 grupos para copiar configurações.
                                      </span>
                                    ) : (
                                      candidates.map((g) => {
                                        const checked = arr.includes(g.id);
                                        return (
                                          <label
                                            key={g.id}
                                            className="flex items-center gap-1.5 px-2 py-1 rounded text-[10px] cursor-pointer hover:bg-[var(--surface)]"
                                          >
                                            <input
                                              type="checkbox"
                                              checked={checked}
                                              onChange={() =>
                                                updateToolArg(
                                                  key,
                                                  paramName,
                                                  checked ? arr.filter((x) => x !== g.id) : [...arr, g.id]
                                                )
                                              }
                                              className="accent-[var(--accent)]"
                                            />
                                            <span className="truncate">{g.name}</span>
                                          </label>
                                        );
                                      })
                                    )}
                                  </div>
                                </div>
                              );
                            }

                            // Seções de Cópia
                            if (paramName === 'sections') {
                              const arr: string[] = Array.isArray(val) ? val : [];
                              return (
                                <div key={paramName} className="space-y-1">
                                  <label className="block font-semibold text-[var(--muted)]">
                                    Seções para Copiar ({arr.length})
                                  </label>
                                  <div className="flex flex-wrap gap-1">
                                    {COPY_SECTIONS_OPTIONS.map((sec) => {
                                      const on = arr.includes(sec.id);
                                      return (
                                        <button
                                          key={sec.id}
                                          type="button"
                                          onClick={() =>
                                            updateToolArg(
                                              key,
                                              paramName,
                                              on ? arr.filter((x) => x !== sec.id) : [...arr, sec.id]
                                            )
                                          }
                                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer ${
                                            on
                                              ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--accent)]'
                                              : 'bg-[var(--surface-secondary)] border-[var(--border)] text-[var(--muted)]'
                                          }`}
                                        >
                                          {sec.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            }

                            if (paramName === 'descriptionStyle') {
                              return (
                                <div key={paramName}>
                                  <label className="block font-semibold text-[var(--muted)] mb-1">
                                    Estilo da Descrição
                                  </label>
                                  <select
                                    value={String(val || 'acolhedor')}
                                    onChange={(e) => updateToolArg(key, paramName, e.target.value)}
                                    className="nwa-input nwa-select text-xs"
                                  >
                                    {DESCRIPTION_STYLES.map((opt) => (
                                      <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              );
                            }

                            if (paramName === 'visualStyle') {
                              return (
                                <div key={paramName}>
                                  <label className="block font-semibold text-[var(--muted)] mb-1">
                                    Estilo Visual da Capa IA (opcional)
                                  </label>
                                  <select
                                    value={String(val || '')}
                                    onChange={(e) => updateToolArg(key, paramName, e.target.value)}
                                    className="nwa-input nwa-select text-xs"
                                  >
                                    {VISUAL_STYLES.map((opt) => (
                                      <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              );
                            }

                            // Booleans
                            if (prop.type === 'boolean') {
                              const boolLabelMap: Record<string, string> = {
                                active: 'Ativar Kill Switch Global (Pausar TODOS os grupos)',
                                botEnabled: 'Bot Ativo no Grupo',
                                forceAll: 'Sobrescrever categorias definidas manualmente',
                                dryRun: 'Modo Simulação / Preview Diff (não altera ainda)',
                                enabled: 'Habilitar Mini-App (!menu)',
                                allowAdminWebLink: 'Liberar Link Web do Mini-App para Admins',
                                allowMemberWebLink: 'Liberar Link Web do Mini-App para Membros',
                                applyDescriptionToWhatsApp: 'Aplicar descrição gerada direto no WhatsApp',
                              };
                              return (
                                <label
                                  key={paramName}
                                  className="flex items-center gap-2 text-[11px] font-medium text-[var(--foreground)] cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={Boolean(val)}
                                    onChange={(e) => updateToolArg(key, paramName, e.target.checked)}
                                    className="accent-[var(--accent)]"
                                  />
                                  <span>{boolLabelMap[paramName] || paramName}</span>
                                </label>
                              );
                            }

                            // Strings genéricas
                            const placeholderMap: Record<string, string> = {
                              reason: 'Motivo (ex: manutenção emergencial)',
                              name: 'Nome do Preset (ex: Padrão VIP Blindado)',
                              description: 'Descrição opcional do preset',
                            };
                            return (
                              <div key={paramName}>
                                <label className="block font-semibold text-[var(--muted)] mb-1">
                                  {paramName}
                                  {isReq ? ' *' : ''}
                                </label>
                                <input
                                  type="text"
                                  value={String(val || '')}
                                  onChange={(e) => updateToolArg(key, paramName, e.target.value)}
                                  placeholder={placeholderMap[paramName] || `Informe ${paramName}...`}
                                  className="nwa-input text-xs"
                                />
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex justify-end pt-1">
                      <RippleButton
                        type="button"
                        variant="secondary"
                        disabled={isRunning}
                        onClick={() => handleRunMcpTool(activeServer.id, tool.name)}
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
            <pre className="text-[11px] text-slate-200 font-mono overflow-x-auto max-h-80 leading-relaxed">
              {JSON.stringify(toolResult.output, null, 2)}
            </pre>
          </div>
        )}
      </AnimatedCard>
    </div>
  );
}
