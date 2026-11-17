import { useState } from 'react';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard, AnimatedSheet } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import type { PostAnalytics, PostDispatchLog, PostList } from '@/types';

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  sent: { label: 'Enviada', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35' },
  failed: { label: 'Falhou', cls: 'bg-rose-500/15 text-rose-400 border-rose-500/35' },
  skipped: { label: 'Ignorada', cls: 'bg-amber-500/15 text-amber-400 border-amber-500/35' },
  dry_run: { label: 'Simulação', cls: 'bg-sky-500/15 text-sky-400 border-sky-500/35' },
};

export function PostAnalyticsAndLogsPanel({
  analytics,
  logs,
  lists,
  retryingId,
  onFilterLogs,
  onRetryLog,
}: {
  analytics: PostAnalytics | null;
  logs: PostDispatchLog[];
  lists: PostList[];
  retryingId: string | null;
  onFilterLogs: (filters: { listId?: string; status?: string }) => void;
  onRetryLog: (logId: string) => void;
}) {
  const [filterListId, setFilterListId] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLog, setSelectedLog] = useState<PostDispatchLog | null>(null);

  const maxChipCount = Math.max(1, ...(analytics?.byChip.map((c) => c.sent + c.failed) || [1]));
  const maxGroupCount = Math.max(1, ...(analytics?.byGroup.map((g) => g.sent + g.failed) || [1]));
  const maxTypeCount = Math.max(1, ...(analytics?.byContentType?.map((c) => c.sent) || [1]));

  const visibleLogs = logs.filter((l) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return `${l.itemTitle || ''} ${l.groupName || ''} ${l.instanceName || ''} ${l.listName || ''} ${l.renderedText || ''}`
      .toLowerCase()
      .includes(q);
  });

  const applyFilter = (nextListId: string, nextStatus: string) => {
    setFilterListId(nextListId);
    setFilterStatus(nextStatus);
    onFilterLogs({ listId: nextListId || undefined, status: nextStatus });
  };

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Total Enviadas (14d)',
            value: analytics?.totalSent ?? 0,
            sub: `${analytics?.sentToday ?? 0} disparada(s) hoje`,
            icon: 'send' as const,
            tone: 'text-emerald-400',
          },
          {
            label: 'Taxa de Sucesso',
            value: `${analytics?.successRate ?? 100}%`,
            sub: `${analytics?.totalFailed ?? 0} falha(s) no período`,
            icon: 'tickCircle' as const,
            tone: 'text-[var(--accent)]',
          },
          {
            label: 'Listas & Itens',
            value: `${analytics?.activeLists ?? 0}/${analytics?.totalLists ?? 0}`,
            sub: `${analytics?.totalItems ?? 0} postagens cadastradas`,
            icon: 'note' as const,
            tone: 'text-sky-400',
          },
          {
            label: 'Score Médio IA',
            value: analytics?.avgAiScore !== null && analytics?.avgAiScore !== undefined ? `${analytics.avgAiScore}/100` : '—',
            sub: 'Auditoria automática de qualidade',
            icon: 'magic' as const,
            tone: 'text-amber-400',
          },
        ].map((kpi) => (
          <AnimatedCard key={kpi.label} className="p-4 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[var(--muted)]">{kpi.label}</span>
              <AnimatedIconsax name={kpi.icon} size={16} className={kpi.tone} />
            </div>
            <div className="text-2xl font-bold tracking-tight text-[var(--foreground)]">{kpi.value}</div>
            <div className="text-[11px] text-[var(--muted)]">{kpi.sub}</div>
          </AnimatedCard>
        ))}
      </div>

      {/* Distribuição Multi-Chip, Grupos & Formatos */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <AnimatedCard className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-[var(--foreground)]">Distribuição por Chip WhatsApp (Circulação)</h3>
            <span className="text-[10px] text-[var(--muted)]">Últimos 14 dias</span>
          </div>
          {analytics && analytics.byChip.length > 0 ? (
            <div className="space-y-2.5">
              {analytics.byChip.map((chip) => {
                const total = chip.sent + chip.failed;
                const pct = Math.round((total / maxChipCount) * 100);
                return (
                  <div key={chip.instanceId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--foreground)] truncate">{chip.instanceName}</span>
                      <span className="font-mono text-[11px] text-[var(--muted)]">
                        {chip.sent} ok {chip.failed > 0 ? `· ${chip.failed} erro` : ''}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--surface-secondary)] overflow-hidden">
                      <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-[var(--muted)] py-4 text-center">Nenhum disparo registrado ainda neste período.</div>
          )}
        </AnimatedCard>

        <AnimatedCard className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-[var(--foreground)]">Grupos com Mais Publicações</h3>
            <span className="text-[10px] text-[var(--muted)]">Top destinos</span>
          </div>
          {analytics && analytics.byGroup.length > 0 ? (
            <div className="space-y-2.5">
              {analytics.byGroup.slice(0, 6).map((grp) => {
                const total = grp.sent + grp.failed;
                const pct = Math.round((total / maxGroupCount) * 100);
                return (
                  <div key={grp.groupJid} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--foreground)] truncate">{grp.groupName}</span>
                      <span className="font-mono text-[11px] text-[var(--muted)]">
                        {grp.sent} enviada(s)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--surface-secondary)] overflow-hidden">
                      <div className="h-full rounded-full bg-sky-500" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-[var(--muted)] py-4 text-center">Os grupos alcançados aparecerão aqui após os primeiros disparos.</div>
          )}
        </AnimatedCard>

        <AnimatedCard className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-[var(--foreground)]">Envios por Formato de Mídia</h3>
            <span className="text-[10px] text-[var(--muted)]">Últimos 14 dias</span>
          </div>
          {analytics && analytics.byContentType.length > 0 ? (
            <div className="space-y-2.5">
              {analytics.byContentType.map((ct) => {
                const pct = Math.round((ct.sent / maxTypeCount) * 100);
                return (
                  <div key={ct.contentType} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--foreground)] uppercase">{ct.contentType}</span>
                      <span className="font-mono text-[11px] text-[var(--muted)]">{ct.sent}</span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--surface-secondary)] overflow-hidden">
                      <div className="h-full rounded-full bg-amber-400" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-[var(--muted)] py-4 text-center">Distribuição por formato aparecerá após os disparos.</div>
          )}
        </AnimatedCard>
      </div>

      {/* Tabela detalhada de disparos */}
      <AnimatedCard className="overflow-hidden">
        <div className="p-4 border-b border-[var(--separator)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[var(--foreground)]">Histórico Detalhado de Disparos</h3>
            <p className="text-[11px] text-[var(--muted)]">
              Inspecione texto exato enviado, chip sorteado, delay anti-ban, status de fixação/limpeza e reenvie falhas em 1 clique.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar grupo, chip ou texto..."
              className="nwa-input w-48"
            />
            <select
              value={filterListId}
              onChange={(e) => applyFilter(e.target.value, filterStatus)}
              className="nwa-input nwa-select w-44"
            >
              <option value="">Todas as Listas</option>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => applyFilter(filterListId, e.target.value)}
              className="nwa-input nwa-select w-36"
            >
              <option value="all">Todos Status</option>
              <option value="sent">Enviadas</option>
              <option value="failed">Falhas</option>
              <option value="dry_run">Simulações</option>
            </select>
          </div>
        </div>

        <div className="divide-y divide-[var(--separator)] max-h-[520px] overflow-y-auto">
          {visibleLogs.map((log) => {
            const st = STATUS_BADGE[log.status] || STATUS_BADGE.sent;
            return (
              <div
                key={log.id}
                onClick={() => setSelectedLog(log)}
                className="p-4 hover:bg-[var(--surface-secondary)]/55 transition cursor-pointer flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${st.cls}`}>{st.label}</span>
                    <span className="text-xs font-bold text-[var(--foreground)] truncate">
                      {log.itemTitle || 'Postagem'} → {log.groupName || log.groupJid}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[var(--surface-secondary)] border border-[var(--border)] text-[10px] text-[var(--muted)]">
                      {log.listName || 'Lista'}
                    </span>
                    {log.deletedPreviousMsg && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 text-[10px]">
                        Apagou anterior
                      </span>
                    )}
                    {log.pinnedMsg && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 text-[10px]">
                        Fixada
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--muted)] flex flex-wrap items-center gap-3">
                    <span>Chip: <strong>{log.instanceName || log.instanceId || '—'}</strong></span>
                    <span>Formato: {log.contentType}</span>
                    <span>IA: {log.aiModeUsed === 'none' ? 'Modo Puro' : log.aiModeUsed}</span>
                    <span>Pacing: {Math.round(log.pacingDelayMs / 1000)}s</span>
                    <span>{new Date(log.createdAt).toLocaleString('pt-BR')}</span>
                  </div>
                  {log.errorMessage && (
                    <div className="text-[11px] text-rose-400 font-medium">{log.errorMessage}</div>
                  )}
                </div>

                {log.status === 'failed' && (
                  <div onClick={(e) => e.stopPropagation()}>
                    <RippleButton
                      size="sm"
                      variant="secondary"
                      disabled={retryingId === log.id}
                      onClick={() => onRetryLog(log.id)}
                    >
                      <AnimatedIconsax name="refresh" size={13} spinning={retryingId === log.id} />
                      <span>Reenviar</span>
                    </RippleButton>
                  </div>
                )}
              </div>
            );
          })}
          {visibleLogs.length === 0 && (
            <div className="py-12 text-center text-xs text-[var(--muted)]">
              Nenhum histórico encontrado com os filtros atuais.
            </div>
          )}
        </div>
      </AnimatedCard>

      {/* Raio-X do Disparo */}
      <AnimatedSheet
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={selectedLog ? `Raio-X do Disparo · ${selectedLog.itemTitle || 'Postagem'}` : ''}
        subtitle={selectedLog ? `${selectedLog.listName || ''} → ${selectedLog.groupName || selectedLog.groupJid}` : ''}
        icon="activity"
      >
        {selectedLog && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
              <div><span className="text-[var(--muted)]">Chip executor:</span> <strong>{selectedLog.instanceName || '—'}</strong></div>
              <div><span className="text-[var(--muted)]">ID WhatsApp:</span> <strong className="font-mono">{selectedLog.waMessageId || '—'}</strong></div>
              <div><span className="text-[var(--muted)]">Modo IA:</span> <strong>{selectedLog.aiModeUsed}</strong></div>
              <div><span className="text-[var(--muted)]">Modelo IA:</span> <strong>{selectedLog.aiModelUsed || 'Nenhum'}</strong></div>
              <div><span className="text-[var(--muted)]">Fonte mídia:</span> <strong>{selectedLog.mediaSource || 'Texto puro'}</strong></div>
              <div><span className="text-[var(--muted)]">Duração:</span> <strong>{selectedLog.durationMs}ms</strong></div>
            </div>

            <div>
              <div className="font-bold text-[var(--foreground)] mb-1">Conteúdo exato renderizado para este grupo:</div>
              <pre className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] whitespace-pre-wrap break-words font-sans text-xs">
                {selectedLog.renderedText || '(envio direto de mídia/sticker sem legenda)'}
              </pre>
            </div>
          </div>
        )}
      </AnimatedSheet>
    </div>
  );
}
