import { useEffect, useState } from 'react';
import { Button, Chip } from '@heroui/react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api';
import { HeroSurfaceCard, PageHeader } from '@/components/animate-ui/components/AnimatedPrimitives';
import { CountingNumber } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { GuideBanner } from '@/components/HelpGuide';
import { NumberPopIn, SuccessCheck, TextStatesSwap } from '@/components/transitions/TransitionsKit';
import type { AppTab, AuditLogEntry, PresentationMember, WhatsAppGroup, WhatsAppInstance } from '@/types';

export function OverviewTab({ onNavigate }: { onNavigate: (tab: AppTab) => void }) {
  const { tenant, plan, realtimeLogs, reviewsTick, workflowsTick } = useAuth();
  const [instances, setInstances] = useState<WhatsAppInstance[]>([]);
  const [groups, setGroups] = useState<WhatsAppGroup[]>([]);
  const [pendingMembers, setPendingMembers] = useState<PresentationMember[]>([]);
  const [blacklistCount, setBlacklistCount] = useState(0);
  const [modStats, setModStats] = useState<{
    totalHashes: number;
    approvedHashes: number;
    blockedHashes: number;
    pendingReviews: number;
    totalCacheHits: number;
    tokensSaved: number;
    universalBlacklistCount: number;
  } | null>(null);
  const [workflowsCount, setWorkflowsCount] = useState(0);
  const [activeWorkflowsCount, setActiveWorkflowsCount] = useState(0);
  const [webhooksCount, setWebhooksCount] = useState(0);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const [instRes, grpRes, presRes, blRes, logRes, modRes, wfRes, whRes] = await Promise.all([
        apiFetch<{ instances: WhatsAppInstance[] }>('/api/instances'),
        apiFetch<{ groups: WhatsAppGroup[] }>('/api/groups'),
        apiFetch<{ members: PresentationMember[] }>('/api/presentations?status=PENDING'),
        apiFetch<{ entries: any[] }>('/api/blacklist'),
        apiFetch<{ logs: AuditLogEntry[] }>('/api/logs?limit=25'),
        apiFetch<{ stats: any }>('/api/moderation/stats').catch(() => ({ stats: null })),
        apiFetch<{ workflows: any[] }>('/api/workflows').catch(() => ({ workflows: [] })),
        apiFetch<{ webhooks: any[] }>('/api/webhooks/outbound').catch(() => ({ webhooks: [] })),
      ]);
      setInstances(Array.isArray(instRes.instances) ? instRes.instances : []);
      setGroups(Array.isArray(grpRes.groups) ? grpRes.groups : []);
      setPendingMembers(Array.isArray(presRes.members) ? presRes.members : []);
      setBlacklistCount(Array.isArray(blRes.entries) ? blRes.entries.length : 0);
      setLogs(Array.isArray(logRes.logs) ? logRes.logs : []);
      setModStats(modRes.stats || null);
      const wfs = Array.isArray(wfRes.workflows) ? wfRes.workflows : [];
      setWorkflowsCount(wfs.length);
      setActiveWorkflowsCount(wfs.filter((w) => w.isActive).length);
      setWebhooksCount(Array.isArray(whRes.webhooks) ? whRes.webhooks.length : 0);
    } catch {}
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, [tenant?.id, reviewsTick, workflowsTick]);

  const combinedLogs = [...realtimeLogs, ...logs]
    .filter((item, idx, self) => self.findIndex((t) => t.id === item.id) === idx)
    .slice(0, 12);

  const connectedChips = instances.filter((i) => i.status === 'connected').length;
  const adminGroups = groups.filter((g) => g.botIsAdmin).length;
  const aiDisplayName = tenant?.aiName || 'Agente IA';

  const kpis = [
    {
      label: 'Chips Conectados (BYO)',
      value: <CountingNumber number={connectedChips} />,
      suffix: `/ ${instances.length}`,
      hint: `Limite do plano: ${plan?.maxChips || 1} chip(s) próprios`,
      icon: 'mobileProg' as const,
      tab: 'multichip' as AppTab,
    },
    {
      label: 'Grupos Mapeados',
      value: <NumberPopIn value={groups.length} />,
      hint: `Admin em ${adminGroups} • Membro em ${Math.max(0, groups.length - adminGroups)}`,
      icon: 'people' as const,
      tab: 'groups' as AppTab,
    },
    {
      label: 'Economia Banco Universal',
      value: <NumberPopIn value={Number(modStats?.tokensSaved || 0).toLocaleString('pt-BR')} />,
      suffix: 'tokens',
      hint: `${modStats?.totalCacheHits || 0} reuso(s) em 0ms (${modStats?.totalHashes || 0} hashes)`,
      icon: 'shieldSecurity' as const,
      tab: 'reviews' as AppTab,
    },
    {
      label: `IA ${aiDisplayName} & n8n`,
      value: tenant?.hasCustomGeminiKey ? (
        <span className="text-[var(--accent)]">BYOK Ativa</span>
      ) : (
        <CountingNumber number={activeWorkflowsCount} suffix=" fluxos" />
      ),
      hint: `${workflowsCount} fluxo(s) n8n • ${webhooksCount} webhook(s)`,
      icon: 'cpu' as const,
      tab: 'workflows' as AppTab,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Centro de Operações em Tempo Real"
        description="Telemetria ao vivo do WhatsApp Multi-Chip, Banco Universal de Hashes, n8n, Webhooks e Revisões Manuais."
        actions={
          <Button
            size="sm"
            variant="secondary"
            onPress={loadData}
            className="m-btn rounded-[10px] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-secondary)] text-xs font-medium"
          >
            <AnimatedIconsax name="refresh" size={15} spinning={loading} />
            <TextStatesSwap text={loading ? 'Sincronizando...' : 'Atualizar'} />
          </Button>
        }
      />

      <GuideBanner
        title="Bem-vindo! Primeiros passos para colocar seu NexusWA no ar em 3 minutos"
        summary="Este painel mostra em tempo real se seus chips WhatsApp estão conectados, quantos tokens você economizou com o Banco Universal e se há figurinhas/mensagens esperando sua aprovação manual."
        steps={[
          {
            title: '1. Configure sua API de IA',
            detail:
              'Como você usa sua própria conta de IA (sem custos extras no plano), vá em "Inteligência Artificial" e cole sua chave gratuita/paga do Google Gemini, OpenAI ou Groq.',
          },
          {
            title: '2. Conecte seu Chip WhatsApp',
            detail:
              'Abra "Central Multi-Chip", cadastre seu número como PRINCIPAL, leia o QR Code ou digite o código de 8 dígitos e clique em "Sincronizar Grupos".',
          },
          {
            title: '3. Ative Proteções nos Grupos',
            detail:
              'Entre em "Comunidades & Grupos", clique no grupo que deseja moderar e ligue Boas-vindas, Anti-Link, Envio de Histórico Automático e Análise de Mídias.',
          },
        ]}
        options={[
          {
            term: 'Economia Banco Universal',
            explanation: 'Toda figurinha ou imagem já verificada antes é reconhecida por hash em 0ms sem gastar sua API de IA.',
          },
          {
            term: 'Revisões Pendentes (REV)',
            explanation: 'Quando o bot tiver dúvida sobre uma mídia ou link suspeito, ele pausa para os admins aprovarem ou bloquearem com 1 clique.',
          },
        ]}
        tip="Você pode clicar em qualquer um dos 4 cartões de resumo abaixo para ir direto à respectiva configuração."
      />

      {Number(modStats?.pendingReviews || 0) > 0 && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/40 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AnimatedIconsax name="warning" size={20} className="text-amber-400 shrink-0" />
            <div>
              <div className="text-xs font-bold text-amber-300">
                {modStats?.pendingReviews} item(ns) aguardando decisão manual dos administradores
              </div>
              <div className="text-[11px] text-[var(--muted)]">
                O bot identificou figurinha, imagem ou conteúdo em dúvida e encaminhou para auditoria humana (ou responda !aprovar / !bloquear REV-XXXX).
              </div>
            </div>
          </div>
          <Button size="sm" variant="primary" onPress={() => onNavigate('reviews')}>
            Decidir Agora
          </Button>
        </div>
      )}

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => onNavigate(kpi.tab)}
            className="m-card-link text-left p-5 rounded-xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)]/40 hover:bg-[var(--surface-secondary)]/40 cursor-pointer group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--muted)]">{kpi.label}</span>
              <div className="w-7 h-7 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-center text-[var(--muted)] group-hover:text-[var(--accent)] transition-colors">
                <AnimatedIconsax name={kpi.icon} size={15} />
              </div>
            </div>
            <div className="text-2xl font-bold tracking-tight text-[var(--foreground)] mt-3 flex items-baseline gap-1.5">
              {kpi.value}
              {kpi.suffix && (
                <span className="text-sm font-medium text-[var(--muted)]">{kpi.suffix}</span>
              )}
            </div>
            <div className="text-[11px] text-[var(--muted)] mt-1.5">{kpi.hint}</div>
          </button>
        ))}
      </div>

      {/* Checklist + Live Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5">
          <HeroSurfaceCard
            title="Onboarding & Saúde do Sistema"
            description="Checklist guiado e economia em tokens pelo Banco Universal."
            icon="shieldTick"
          >
            {(() => {
              const items = [
                {
                  icon: 'tickCircle' as const,
                  done: connectedChips > 0,
                  label: '1. Conectar Chip WhatsApp (BYO)',
                  tab: 'multichip' as AppTab,
                },
                {
                  icon: 'people' as const,
                  done: groups.length > 0,
                  label: `2. Sincronizar Comunidades/Grupos (${groups.length})`,
                  tab: 'groups' as AppTab,
                },
                {
                  icon: 'key' as const,
                  done: Boolean(tenant?.hasCustomGeminiKey),
                  label: `3. Configurar API IA de ${aiDisplayName} (BYOK)`,
                  tab: 'ai' as AppTab,
                },
                {
                  icon: 'shieldSecurity' as const,
                  done: blacklistCount + (modStats?.universalBlacklistCount || 0) > 0,
                  label: `4. Ativar Blindagem (${blacklistCount} locais • ${modStats?.universalBlacklistCount || 0} univ.)`,
                  tab: 'blacklist' as AppTab,
                },
                {
                  icon: 'cpu' as const,
                  done: workflowsCount > 0 || webhooksCount > 0,
                  label: `5. Automações n8n (${activeWorkflowsCount}/${workflowsCount}) / Webhooks (${webhooksCount})`,
                  tab: 'workflows' as AppTab,
                },
              ];
              const completed = items.filter((i) => i.done).length;
              const pct = Math.round((completed / items.length) * 100);
              return (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/80 border border-[var(--border)]">
                    <div className="flex items-center justify-between text-[11px] font-semibold mb-1.5">
                      <span className="text-[var(--foreground)]">Progresso do Onboarding</span>
                      <span className="text-[var(--accent)]">
                        {completed}/{items.length} etapas ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[var(--surface)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {items.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {item.done ? (
                          <span className="w-[15px] h-[15px] rounded-full bg-[var(--accent)]/15 text-[var(--accent)] inline-flex items-center justify-center shrink-0">
                            <SuccessCheck active size={12} />
                          </span>
                        ) : (
                          <AnimatedIconsax
                            name={item.icon}
                            size={15}
                            variant="Linear"
                            className="text-[var(--muted)] shrink-0"
                          />
                        )}
                        <span className="text-xs font-medium text-[var(--foreground)] truncate">
                          {item.label}
                        </span>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        onPress={() => onNavigate(item.tab)}
                        className="text-xs font-semibold text-[var(--accent)] shrink-0 h-7 px-2.5"
                      >
                        {item.done ? 'Abrir' : 'Configurar'}
                      </Button>
                    </div>
                  ))}

                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold text-emerald-400">
                        Economia Cache Universal:{' '}
                        <NumberPopIn value={Number(modStats?.totalCacheHits || 0).toLocaleString('pt-BR')} /> hits
                      </div>
                      <div className="text-[11px] text-[var(--muted)]">
                        {Number(modStats?.tokensSaved || 0).toLocaleString('pt-BR')} tokens poupados (figurinhas, imagens & QR verificados offline)
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" onPress={() => onNavigate('reviews')} className="text-xs text-[var(--accent)] shrink-0">
                      Auditar
                    </Button>
                  </div>
                </div>
              );
            })()}
          </HeroSurfaceCard>
        </div>

        <div className="lg:col-span-7">
          <HeroSurfaceCard
            title="Atividade Recente"
            description="Eventos e decisões em tempo real."
            icon="activity"
            headerAction={
              <Button
                size="sm"
                variant="ghost"
                onPress={() => onNavigate('logs')}
                className="text-xs font-semibold text-[var(--accent)] h-7 px-2.5"
              >
                Ver todos
              </Button>
            }
          >
            {combinedLogs.length === 0 ? (
              <div className="text-xs text-[var(--muted)] py-10 text-center">
                Nenhuma atividade registrada ainda neste workspace.
              </div>
            ) : (
              <div className="divide-y divide-[var(--separator)] max-h-72 overflow-y-auto">
                {combinedLogs.map((log) => (
                  <button
                    key={log.id}
                    type="button"
                    onClick={() => onNavigate('logs')}
                    className="w-full text-left py-2.5 px-2 -mx-2 rounded-lg hover:bg-[var(--surface-secondary)]/60 transition-colors cursor-pointer flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--foreground)] truncate">
                        {log.title}
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <Chip size="sm" variant="soft" className="text-[10px] uppercase font-mono">
                          {log.category}
                        </Chip>
                        {log.groupName && (
                          <span className="text-[11px] text-[var(--muted)] truncate">
                            {log.groupName}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-[var(--muted)] shrink-0">
                      {new Date(log.createdAt).toLocaleTimeString('pt-BR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </HeroSurfaceCard>
        </div>
      </div>

      {/* Telemetria Analitica SVG ao Vivo */}
      <HeroSurfaceCard
        title="Telemetria de Blindagem & Economia de Tokens"
        description={`Consolidado ao vivo de ${pendingMembers.length} apresentação(ões) pendente(s), ${modStats?.approvedHashes || 0} mídias aprovadas e ${modStats?.blockedHashes || 0} bloqueadas.`}
        icon="activity"
      >
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 items-center">
          <div className="lg:col-span-3 space-y-2.5">
            {[
              { label: 'Mídias Aprovadas (Hash Universal)', val: modStats?.approvedHashes || 0, max: Math.max(10, modStats?.totalHashes || 10), color: 'bg-emerald-400' },
              { label: 'Mídias Bloqueadas Automaticamente', val: modStats?.blockedHashes || 0, max: Math.max(10, modStats?.totalHashes || 10), color: 'bg-rose-400' },
              { label: 'Aguardando Revisão Humana Admins', val: modStats?.pendingReviews || 0, max: Math.max(5, (modStats?.pendingReviews || 0) + 5), color: 'bg-amber-400' },
              { label: 'Apresentações Pendentes no Grupo', val: pendingMembers.length, max: Math.max(10, pendingMembers.length + 5), color: 'bg-sky-400' },
            ].map((bar) => (
              <div key={bar.label} className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[var(--foreground)] font-medium">{bar.label}</span>
                  <span className="font-mono font-bold text-[var(--muted)]">{bar.val}</span>
                </div>
                <div className="h-2 rounded-full bg-[var(--surface-secondary)] overflow-hidden border border-[var(--border)]">
                  <div
                    className={`h-full rounded-full ${bar.color} transition-all duration-500`}
                    style={{ width: `${Math.min(100, Math.max(bar.val > 0 ? 6 : 0, Math.round((bar.val / bar.max) * 100)))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="p-4 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-center space-y-1">
            <div className="text-[11px] text-[var(--muted)]">Eficiência Hash</div>
            <div className="text-2xl font-extrabold text-emerald-400">
              {modStats?.totalHashes ? `${Math.round(((modStats?.totalCacheHits || 0) / Math.max(1, modStats.totalHashes + (modStats?.totalCacheHits || 0))) * 100)}%` : '100%'}
            </div>
            <div className="text-[10px] text-[var(--muted)]">
              Zero tokens gastos em figurinhas repetidas
            </div>
          </div>
        </div>
      </HeroSurfaceCard>
    </div>
  );
}
