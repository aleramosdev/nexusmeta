import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, downloadAuthenticatedFile } from '@/services/api';
import { CopyButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard, AnimatedSheet } from '@/components/animate-ui/components/AnimatedPrimitives';
import { GradientText } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { GuideBanner } from '@/components/HelpGuide';
import type { AuditLogEntry, DeepNavigationTarget } from '@/types';

export function LogsTab({
  initialTarget,
  onConsumeTarget,
}: {
  initialTarget?: DeepNavigationTarget | null;
  onConsumeTarget?: () => void;
} = {}) {
  const { realtimeLogs } = useAuth();
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [category, setCategory] = useState('all');
  const [severity, setSeverity] = useState('all');

  useEffect(() => {
    if (!initialTarget) return;
    if (initialTarget.subTab) setCategory(initialTarget.subTab);
    if (initialTarget.filter) setSeverity(initialTarget.filter);
    onConsumeTarget?.();
  }, [initialTarget, onConsumeTarget]);
  const [search, setSearch] = useState('');
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);
  const [loading, setLoading] = useState(false);

  const cardBg = 'bg-[var(--surface)] border-[var(--border)]';

  const loadLogs = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ category, severity, search, limit: '150' });
      const res = await apiFetch<{ logs: AuditLogEntry[] }>(`/api/logs?${qs.toString()}`);
      setLogs(Array.isArray(res.logs) ? res.logs : []);
    } catch {}
    setLoading(false);
  };

  useEffect(() => {
    loadLogs();
  }, [category, severity]);

  const merged = [...realtimeLogs, ...logs].filter(
    (item, idx, self) => self.findIndex((t) => t.id === item.id) === idx
  );

  const filtered = merged.filter((l) => {
    if (category !== 'all' && l.category !== category) return false;
    if (severity !== 'all' && l.severity !== severity) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const hay = `${l.title} ${l.groupName || ''} ${l.actorName || ''} ${l.targetName || ''} ${l.actionTaken || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const severityBadge = (sev: string) => {
    switch (sev) {
      case 'error':
        return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
      case 'warn':
        return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
      case 'action':
        return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
      default:
        return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <GradientText text="10 · Logs Gerais & Auditoria (Raio-X)" />
          </h1>
          <p className="text-sm text-[var(--muted)]">
            10.1 · Clique em qualquer registro para abrir o Raio-X completo analisado pelo bot em tempo real.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <RippleButton
            variant="secondary"
            onClick={() => downloadAuthenticatedFile('/api/logs/export.csv', 'nexuswa_logs_auditoria.csv')}
          >
            <AnimatedIconsax name="document" size={16} />
            <span>Exportar CSV</span>
          </RippleButton>
          <RippleButton variant="secondary" onClick={loadLogs}>
            <AnimatedIconsax name="refresh" size={16} spinning={loading} />
            <span>Recarregar</span>
          </RippleButton>
        </div>
      </div>

      <GuideBanner
        title="Para que servem os Logs Gerais (Raio-X de Auditoria)?"
        summary="Tudo o que o bot faz nos seus grupos — mensagens apagadas, membros removidos, decisões da IA, Webhooks enviados e execuções do n8n — fica gravado aqui em tempo real com data e motivo."
        steps={[
          {
            title: '1. Filtre pelo Problema ou Grupo',
            detail:
              'Use a barra de busca acima ou os seletores de Categoria (Moderação, IA, Sistema, Webhook) para achar rapidamente um acontecimento específico.',
          },
          {
            title: '2. Clique na Linha para Abrir o Raio-X',
            detail:
              'Qualquer registro é clicável e abre uma gaveta lateral detalhada mostrando o motivo técnico exato, telefone envolvido e dados salvos.',
          },
        ]}
        options={[
          {
            term: 'Severidade (Info / Warn / Action / Error)',
            explanation:
              'Info são eventos normais; Warn são alertas preventivos; Action são punições ou bloqueios executados; Error indica falha de rede ou chave API inválida.',
          },
        ]}
        tip="Se algum membro reclamar que teve mensagem apagada por engano, pesquise o nome ou número dele aqui para ver exatamente qual regra disparou."
      />

      <AnimatedCard className={`p-4 ${cardBg} flex flex-wrap gap-3 items-center`}>
        <div className="relative flex-1 min-w-[220px]">
          <span className="absolute left-3 top-2.5 text-[var(--muted)]">
            <AnimatedIconsax name="search" size={16} />
          </span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadLogs()}
            placeholder="Buscar por grupo, ator, alvo ou ação..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
        >
          <option value="all">Todas Categorias</option>
          <option value="moderation">Moderação & Blindagem</option>
          <option value="presentation">Apresentações & PV</option>
          <option value="ai_chat">IA Conversa</option>
          <option value="ai_decision">IA Decisões / Regras</option>
          <option value="admin_alert">Alertas à Staff</option>
          <option value="blacklist">Lista Negra & DDI</option>
          <option value="group_schedule">Modo Noturno</option>
          <option value="auto_post">Postagens Automáticas</option>
          <option value="multi_chip">Multi-Chip Sync</option>
          <option value="connection">Conexão</option>
          <option value="command">Comandos !</option>
          <option value="billing">Financeiro</option>
          <option value="system">Sistema</option>
        </select>
        <select
          value={severity}
          onChange={(e) => setSeverity(e.target.value)}
          className="px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
        >
          <option value="all">Todas Severidades</option>
          <option value="action">Ação</option>
          <option value="warn">Alerta</option>
          <option value="info">Info</option>
          <option value="error">Erro</option>
        </select>
      </AnimatedCard>

      <AnimatedCard className={`${cardBg} overflow-hidden`}>
        <div className="divide-y divide-[var(--separator)] max-h-[650px] overflow-y-auto">
          {filtered.map((log) => (
            <div
              key={log.id}
              onClick={() => setSelectedLog(log)}
              className="p-4 hover:bg-[var(--surface-secondary)]/55 transition cursor-pointer flex items-center justify-between gap-4"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase ${severityBadge(log.severity)}`}>
                    {log.severity}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[var(--surface-tertiary)] text-[var(--foreground)]/85 text-[10px] font-semibold uppercase">
                    {log.category}
                  </span>
                  {log.groupName && <span className="text-xs font-semibold text-cyan-400">{log.groupName}</span>}
                  <span className="text-[11px] text-[var(--muted)]">
                    {new Date(log.createdAt).toLocaleString('pt-BR')}
                  </span>
                </div>
                <div className="text-sm font-medium">{log.title}</div>
                <div className="text-[11px] text-[var(--muted)] flex flex-wrap gap-3">
                  {log.actorName && <span>Ator: {log.actorName}</span>}
                  {log.targetName && <span>Alvo: {log.targetName}</span>}
                  {log.actionTaken && <span className="font-mono text-emerald-400">{log.actionTaken}</span>}
                </div>
              </div>
              <AnimatedIconsax name="eye" size={18} color="#94a3b8" />
            </div>
          ))}
          {filtered.length === 0 && (
            <div className="p-10 text-center text-xs text-[var(--muted)]">Nenhum evento encontrado.</div>
          )}
        </div>
      </AnimatedCard>

      <AnimatedSheet
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title="Raio-X Detalhado do Evento"
        subtitle={selectedLog ? new Date(selectedLog.createdAt).toLocaleString('pt-BR') : undefined}
        icon="document"
        size="lg"
        footer={
          <div className="w-full flex items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--muted)] font-mono">
              {selectedLog?.id ? `ID: ${selectedLog.id}` : ''}
            </span>
            <RippleButton type="button" variant="secondary" onClick={() => setSelectedLog(null)}>
              <span>Fechar</span>
            </RippleButton>
          </div>
        }
      >
        {selectedLog && (
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] space-y-1">
              <div className="text-[var(--muted)]">Evento</div>
              <div className="text-sm font-bold text-[var(--foreground)]">{selectedLog.title}</div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-[var(--field-background)] border border-[var(--border)]">
                <div className="text-[var(--muted)]">Categoria</div>
                <div className="font-bold text-cyan-400 uppercase mt-0.5">{selectedLog.category}</div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--field-background)] border border-[var(--border)]">
                <div className="text-[var(--muted)]">Ação</div>
                <div className="font-mono text-emerald-400 mt-0.5">{selectedLog.actionTaken || 'Nenhuma'}</div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--field-background)] border border-[var(--border)]">
                <div className="text-[var(--muted)]">Grupo</div>
                <div className="text-[var(--foreground)] mt-0.5">{selectedLog.groupName || selectedLog.groupJid || 'Global'}</div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--field-background)] border border-[var(--border)]">
                <div className="text-[var(--muted)]">Ator / Alvo</div>
                <div className="text-[var(--foreground)] mt-0.5">
                  {selectedLog.actorName || selectedLog.targetName || 'Sistema Automático'}
                </div>
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[var(--field-background)] border border-[var(--border)] space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[var(--foreground)]/85">Payload Analisado (JSON)</span>
                <CopyButton
                  content={JSON.stringify(selectedLog.details || {}, null, 2)}
                  label="Copiar JSON"
                />
              </div>
              <pre className="text-[11px] font-mono text-emerald-300 whitespace-pre-wrap break-all">
                {JSON.stringify(selectedLog.details || { note: 'Sem metadados extras.' }, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </AnimatedSheet>
    </div>
  );
}
