import { useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { GlobalOwnerAntiPvPanel } from '@/components/GlobalOwnerAntiPvPanel';
import { PanelInboxPanel } from '@/components/PanelInboxPanel';
import type { EmergencyKillSwitchState, GroupReportItem } from '@/types';

export function SecurityAndReportsPanel({
  onFeedback,
}: {
  onFeedback: (fb: { type: 'ok' | 'err'; text: string }) => void;
}) {
  const [killSwitch, setKillSwitch] = useState<EmergencyKillSwitchState>({
    active: false,
    activatedAt: null,
    activatedBy: null,
    reason: null,
    channel: null,
  });
  const [killReason, setKillReason] = useState('');
  const [killBusy, setKillBusy] = useState(false);

  const [reports, setReports] = useState<GroupReportItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<'OPEN' | 'RESOLVED' | 'ALL'>('OPEN');
  const [reportsLoading, setReportsLoading] = useState(true);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const loadSecurity = async (st = statusFilter) => {
    setReportsLoading(true);
    try {
      const [ksRes, repRes] = await Promise.all([
        apiFetch<{ emergencyKillSwitch: EmergencyKillSwitchState }>('/api/groups/emergency-killswitch'),
        apiFetch<{ reports: GroupReportItem[] }>(`/api/groups/reports?status=${st}&limit=80`),
      ]);
      if (ksRes?.emergencyKillSwitch) setKillSwitch(ksRes.emergencyKillSwitch);
      setReports(repRes.reports || []);
    } catch {
      // silencia erro transitório
    } finally {
      setReportsLoading(false);
    }
  };

  useEffect(() => {
    loadSecurity(statusFilter);
  }, [statusFilter]);

  useEffect(() => {
    const onKillSwitchEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<EmergencyKillSwitchState>).detail;
      if (detail && typeof detail.active === 'boolean') {
        setKillSwitch(detail);
      }
    };
    window.addEventListener('nexuswa:killswitch-changed', onKillSwitchEvent);
    return () => window.removeEventListener('nexuswa:killswitch-changed', onKillSwitchEvent);
  }, []);

  const handleSetKillSwitch = async (active: boolean) => {
    setKillBusy(true);
    try {
      const res = await apiFetch<{ emergencyKillSwitch: EmergencyKillSwitchState }>(
        '/api/groups/emergency-killswitch',
        {
          method: 'POST',
          body: JSON.stringify({
            active,
            reason: killReason.trim() || undefined,
          }),
        }
      );
      if (res?.emergencyKillSwitch) {
        setKillSwitch(res.emergencyKillSwitch);
        window.dispatchEvent(new CustomEvent('nexuswa:killswitch-changed', { detail: res.emergencyKillSwitch }));
      }
      setKillReason('');
      onFeedback({
        type: 'ok',
        text: active
          ? 'Kill Switch Global ATIVADO! O bot foi pausado em todos os grupos.'
          : 'Kill Switch Global DESATIVADO! O bot voltou a operar normalmente.',
      });
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao alterar Kill Switch.' });
    } finally {
      setKillBusy(false);
    }
  };

  const handleResolveReport = async (rep: GroupReportItem, status: 'RESOLVED' | 'DISMISSED') => {
    setResolvingId(rep.id);
    try {
      await apiFetch(`/api/groups/reports/${rep.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          resolutionNote: status === 'RESOLVED' ? 'Resolvido via Painel NexusWA' : 'Dispensado via Painel NexusWA',
        }),
      });
      onFeedback({
        type: 'ok',
        text: `Denúncia ${rep.ticketCode} marcada como ${status === 'RESOLVED' ? 'Resolvida' : 'Dispensada'}.`,
      });
      await loadSecurity(statusFilter);
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao atualizar denúncia.' });
    } finally {
      setResolvingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* KILL SWITCH GLOBAL + ANTI-SURTO */}
      <AnimatedCard
        className={`p-5 border space-y-4 ${
          killSwitch.active
            ? 'bg-rose-500/10 border-rose-500/50'
            : 'bg-[var(--surface)] border-[var(--border)]'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-[var(--foreground)] flex items-center gap-2">
              <AnimatedIconsax name="shieldSecurity" size={18} className="text-rose-400" />
              <span>Kill Switch Global de Emergência &amp; Proteção Anti-Surto</span>
            </h3>
            <p className="text-xs text-[var(--muted)] max-w-2xl">
              Caso o bot apresente comportamento inesperado, você pode desligá-lo instantaneamente em um único grupo usando{' '}
              <code className="px-1.5 py-0.5 rounded bg-[var(--surface-secondary)] text-[var(--foreground)]">!bot off</code>{' '}
              (Admin) ou em <strong>TODOS os grupos simultaneamente</strong> usando{' '}
              <code className="px-1.5 py-0.5 rounded bg-[var(--surface-secondary)] text-[var(--foreground)]">!panico</code> /{' '}
              <code className="px-1.5 py-0.5 rounded bg-[var(--surface-secondary)] text-[var(--foreground)]">!botgeral off</code>{' '}
              (Dono no grupo ou privado do bot) ou pelo botão abaixo.
            </p>
          </div>
          <span
            className={`px-3 py-1.5 rounded-full text-xs font-bold border inline-flex items-center gap-1.5 ${
              killSwitch.active
                ? 'bg-rose-600 text-white border-rose-400 animate-pulse'
                : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'
            }`}
          >
            <AnimatedIconsax name={killSwitch.active ? 'danger' : 'tickCircle'} size={13} />
            <span>{killSwitch.active ? 'PAUSADO GLOBALMENTE' : 'OPERAÇÃO NORMAL'}</span>
          </span>
        </div>

        {killSwitch.active && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 space-y-2">
            <div><strong>Acionado por:</strong> {killSwitch.activatedBy || 'Sistema'} ({killSwitch.channel || 'panel'})</div>
            {killSwitch.reason && <div><strong>Motivo:</strong> {killSwitch.reason}</div>}
            {killSwitch.activatedAt && (
              <div><strong>Horário:</strong> {new Date(killSwitch.activatedAt).toLocaleString('pt-BR')}</div>
            )}
            <div className="pt-1 border-t border-rose-500/30">
              <div className="text-[11px] font-bold text-rose-100 mb-1.5">
                11 subsistemas congelados imediatamente (0 envios na fila):
              </div>
              <div className="flex flex-wrap gap-1.5 text-[10px]">
                {[
                  'Chat & IA Grupos',
                  'PV & Anti-PV',
                  'Anti-Call (Ligações)',
                  'Boas-Vindas & X9',
                  'Pedidos de Entrada',
                  'Postagens & TTL',
                  'Chuva Emoji Gold',
                  'Workflows & Crons',
                  'Clube VIP',
                  'Ponte Telegram/Discord',
                  'Fila SendQueue (Abortada)',
                ].map((label) => (
                  <span
                    key={label}
                    className="px-2 py-0.5 rounded-full bg-rose-950/60 border border-rose-400/30 text-rose-100 font-semibold inline-flex items-center gap-1"
                  >
                    <AnimatedIconsax name="lock" size={10} />
                    <span>{label}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          {!killSwitch.active ? (
            <>
              <input
                type="text"
                value={killReason}
                onChange={(e) => setKillReason(e.target.value)}
                placeholder="Motivo opcional da pausa global (ex: manutenção rápida)..."
                className="nwa-input text-xs flex-1 min-w-[220px]"
              />
              <RippleButton
                type="button"
                variant="secondary"
                disabled={killBusy}
                onClick={() => handleSetKillSwitch(true)}
                className="!bg-rose-600/20 !border-rose-500/50 !text-rose-300 hover:!bg-rose-600/30"
              >
                <AnimatedIconsax name="warning" size={15} />
                <span>{killBusy ? 'Pausando...' : 'Pausar Bot em TODOS os Grupos'}</span>
              </RippleButton>
            </>
          ) : (
            <RippleButton type="button" disabled={killBusy} onClick={() => handleSetKillSwitch(false)}>
              <AnimatedIconsax name="tickCircle" size={15} />
              <span>{killBusy ? 'Retomando...' : 'Retomar Operação Global do Bot'}</span>
            </RippleButton>
          )}
        </div>
      </AnimatedCard>

      {/* CENTRAL DE DENÚNCIAS (!reportar / REP-XXXX) */}
      <AnimatedCard className="bg-[var(--surface)] border-[var(--border)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[var(--foreground)] flex items-center gap-2">
              <AnimatedIconsax name="warning" size={18} className="text-amber-400" />
              <span>Central de Denúncias dos Membros (!reportar)</span>
            </h3>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Membros podem responder qualquer mensagem ofensiva com <code>!reportar motivo</code>. Os tickets aparecem aqui e no Grupo Staff.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {(['OPEN', 'RESOLVED', 'ALL'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                    : 'bg-[var(--surface-secondary)] text-[var(--muted)] border-[var(--border)]'
                }`}
              >
                {st === 'OPEN' ? 'Abertas' : st === 'RESOLVED' ? 'Resolvidas' : 'Todas'}
              </button>
            ))}
          </div>
        </div>

        {reportsLoading ? (
          <div className="py-8 text-center text-xs text-[var(--muted)]">Carregando denúncias...</div>
        ) : reports.length === 0 ? (
          <div className="p-6 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] text-center text-xs text-[var(--muted)]">
            Nenhuma denúncia encontrada para o filtro selecionado.
          </div>
        ) : (
          <div className="space-y-2.5">
            {reports.map((rep) => (
              <div
                key={rep.id}
                className="p-3.5 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] flex flex-wrap items-start justify-between gap-3 text-xs"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-amber-400">{rep.ticketCode}</span>
                    <span className="font-bold text-[var(--foreground)]">{rep.groupName || rep.groupJid}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        rep.status === 'OPEN'
                          ? 'bg-rose-500/15 text-rose-400'
                          : rep.status === 'RESOLVED'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-slate-500/15 text-slate-300'
                      }`}
                    >
                      {rep.status}
                    </span>
                  </div>
                  <div className="text-[var(--foreground)]"><strong>Motivo:</strong> {rep.reason}</div>
                  {rep.messageExcerpt && (
                    <div className="text-[11px] text-[var(--muted)] italic">"{rep.messageExcerpt}"</div>
                  )}
                  <div className="text-[10px] text-[var(--muted)]">
                    Denunciante: {rep.reporterName || rep.reporterJid}
                    {rep.reportedName ? ` • Denunciado: ${rep.reportedName}` : ''}
                    {rep.resolvedBy ? ` • Tratado por: ${rep.resolvedBy}` : ''}
                  </div>
                </div>
                {rep.status === 'OPEN' && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <RippleButton
                      type="button"
                      disabled={resolvingId === rep.id}
                      onClick={() => handleResolveReport(rep, 'RESOLVED')}
                    >
                      <span>Resolver</span>
                    </RippleButton>
                    <button
                      type="button"
                      disabled={resolvingId === rep.id}
                      onClick={() => handleResolveReport(rep, 'DISMISSED')}
                      className="px-2.5 py-1.5 rounded-xl border border-[var(--border)] text-[11px] text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                    >
                      Dispensar
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </AnimatedCard>

      {/* MULTI-DONOS & ANTI-PV GLOBAL */}
      <GlobalOwnerAntiPvPanel />

      {/* CAIXA DE ENTRADA DO BOT (PV / INBOX) */}
      <PanelInboxPanel />
    </div>
  );
}
