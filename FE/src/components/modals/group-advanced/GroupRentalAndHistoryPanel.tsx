import { useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';
import { CopyButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import type { GroupConfig, GroupRentalHistoryItem } from '@/types';

export function GroupRentalAndHistoryPanel({
  groupId,
  groupName,
  draftConfig,
  onChange,
}: {
  groupId: string;
  groupName: string;
  draftConfig: GroupConfig;
  onChange: (updater: (prev: GroupConfig) => GroupConfig) => void;
}) {
  const [rental, setRental] = useState<{
    id: string;
    status: string;
    expiresAt: string;
    lastPaymentId: string | null;
  } | null>(null);
  const [history, setHistory] = useState<GroupRentalHistoryItem[]>([]);
  const [pixData, setPixData] = useState<{
    qrCode: string;
    qrCodeBase64?: string | null;
    amount: number;
    isLiveMercadoPago: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyMode, setBusyMode] = useState<'manual' | 'pix' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const gr = draftConfig.groupRental || {
    enabled: false,
    priceMonthly: 30,
    graceDays: 2,
    autoRenewPix: true,
  };

  const loadRentalData = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ rental: any; history: GroupRentalHistoryItem[] }>(
        `/api/groups/${groupId}/rental`
      );
      setRental(res.rental || null);
      setHistory(res.history || []);
    } catch {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRentalData();
  }, [groupId]);

  const handleRenew = async (mode: 'manual' | 'pix') => {
    setBusyMode(mode);
    setFeedback(null);
    try {
      const res = await apiFetch<any>(`/api/groups/${groupId}/rental/renew`, {
        method: 'POST',
        body: JSON.stringify({
          mode,
          days: 30,
          amount: Number(gr.priceMonthly || 30),
        }),
      });
      if (mode === 'pix' && res.pix) {
        setPixData(res.pix);
        setFeedback({
          type: 'ok',
          text: res.pix.isLiveMercadoPago
            ? 'PIX oficial Mercado Pago gerado! Envie ou escaneie para renovar automaticamente.'
            : 'Chave PIX estática gerada (configure o Token Mercado Pago em SuperAdmin para confirmação 100% automática).',
        });
      } else {
        setPixData(null);
        setFeedback({ type: 'ok', text: `Aluguel do grupo "${groupName}" estendido por +30 dias!` });
        await loadRentalData();
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao processar renovação do grupo.' });
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-secondary)]/50 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-[var(--foreground)]">
            Aluguel do Grupo, PIX Automático (!renovar) & Histórico
          </h4>
          <p className="text-xs text-[var(--muted)]">
            Gerencie vencimento, valor mensal e gere cobranças PIX instantâneas para administradores pagarem pelo chat ou painel.
          </p>
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--foreground)] cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(gr.enabled)}
            onChange={(e) =>
              onChange((p) => ({
                ...p,
                groupRental: { ...gr, enabled: e.target.checked },
              }))
            }
          />
          <span>Controle de Aluguel Ativo</span>
        </label>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
          <div className="text-xs text-[var(--muted)]">Status / Vencimento</div>
          <div className="text-sm font-bold text-[var(--foreground)] mt-1">
            {rental?.expiresAt
              ? `${rental.status.toUpperCase()} — ${new Date(rental.expiresAt).toLocaleDateString('pt-BR')}`
              : 'Sem vencimento restritivo'}
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-[var(--foreground)] mb-1">Mensalidade (R$)</label>
          <input
            type="number"
            min={1}
            step="0.5"
            value={gr.priceMonthly}
            onChange={(e) =>
              onChange((p) => ({
                ...p,
                groupRental: { ...gr, priceMonthly: Math.max(1, Number(e.target.value) || 30) },
              }))
            }
            className="nwa-input text-xs"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[var(--foreground)] mb-1">Dias de Carência</label>
          <input
            type="number"
            min={0}
            max={30}
            value={gr.graceDays}
            onChange={(e) =>
              onChange((p) => ({
                ...p,
                groupRental: { ...gr, graceDays: Math.max(0, Number(e.target.value) || 0) },
              }))
            }
            className="nwa-input text-xs"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <RippleButton size="sm" disabled={busyMode !== null} onClick={() => handleRenew('manual')}>
          {busyMode === 'manual' ? 'Renovando...' : 'Renovar +30 Dias (Manual)'}
        </RippleButton>
        <RippleButton
          size="sm"
          variant="secondary"
          disabled={busyMode !== null}
          onClick={() => handleRenew('pix')}
        >
          {busyMode === 'pix' ? 'Gerando PIX...' : 'Gerar PIX QR + Copia e Cola'}
        </RippleButton>
        <button
          type="button"
          onClick={loadRentalData}
          disabled={loading}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] cursor-pointer"
        >
          {loading ? 'Carregando...' : 'Atualizar Histórico'}
        </button>
      </div>

      {feedback && (
        <div
          className={`px-3 py-2 rounded-xl text-xs font-medium border ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {pixData && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/[0.06] p-4 flex flex-col sm:flex-row items-center gap-4">
          {pixData.qrCodeBase64 && (
            <img
              src={
                pixData.qrCodeBase64.startsWith('data:')
                  ? pixData.qrCodeBase64
                  : `data:image/png;base64,${pixData.qrCodeBase64}`
              }
              alt="QR Code PIX Aluguel do Grupo"
              className="w-32 h-32 rounded-xl bg-white p-1.5 shrink-0"
            />
          )}
          <div className="flex-1 min-w-0 space-y-2 w-full">
            <div className="text-xs font-bold text-[var(--foreground)]">
              PIX Copia e Cola (R$ {pixData.amount.toFixed(2)})
            </div>
            <div className="flex items-center gap-2">
              <input type="text" readOnly value={pixData.qrCode} className="nwa-input text-xs font-mono flex-1" />
              <CopyButton content={pixData.qrCode} />
            </div>
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-xs font-bold text-[var(--foreground)]">Histórico de Renovações</div>
          <div className="max-h-44 overflow-y-auto space-y-1.5">
            {history.map((h) => (
              <div
                key={h.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs"
              >
                <div>
                  <span className="font-bold text-[var(--foreground)]">+{h.daysAdded} dias</span>{' '}
                  <span className="text-[var(--muted)]">({h.provider} · {h.renewedBy || 'sistema'})</span>
                </div>
                <div className="flex items-center gap-3 font-mono text-[var(--muted)]">
                  <span>R$ {h.amount.toFixed(2)}</span>
                  <span>{h.newExpiresAt ? new Date(h.newExpiresAt).toLocaleDateString('pt-BR') : ''}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
