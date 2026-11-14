import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api';
import { CopyButton, LiquidButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard, AnimatedDialog } from '@/components/animate-ui/components/AnimatedPrimitives';
import { GradientText } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { GuideBanner } from '@/components/HelpGuide';
import type { PaymentRecord, Plan } from '@/types';

export function BillingTab() {
  const { tenant, plan, refreshSession } = useAuth();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string>(plan?.id || 'plan-pro');

  const [pixCheckout, setPixCheckout] = useState<{
    paymentId: string;
    qrCode: string;
    qrBase64: string;
    amount: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [paypalUnderConstruction, setPaypalUnderConstruction] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return (
      params.get('paypal') === 'em-construcao' ||
      params.get('gateway') === 'paypal'
    );
  });

  const cardBg = 'bg-[var(--surface)] border-[var(--border)]';

  const loadBilling = async () => {
    try {
      const [plRes, pyRes] = await Promise.all([
        apiFetch<{ plans: Plan[] }>('/api/billing/plans', { skipAuth: true }),
        apiFetch<{ payments: PaymentRecord[] }>('/api/billing/payments'),
      ]);
      setPlans(plRes.plans || []);
      setPayments(pyRes.payments || []);
    } catch {}
  };

  useEffect(() => {
    loadBilling();
    const params = new URLSearchParams(window.location.search);
    const mpStatus = params.get('payment');
    if (mpStatus) {
      if (mpStatus === 'success') {
        setFeedback({ type: 'ok', text: 'Pagamento aprovado no Mercado Pago! Atualizando sua assinatura...' });
        refreshSession().catch(() => {});
      } else if (mpStatus === 'pending') {
        setFeedback({
          type: 'ok',
          text: 'Pagamento em processamento no Mercado Pago. Assim que compensar, seu plano será ativado.',
        });
      } else if (mpStatus === 'failure') {
        setFeedback({
          type: 'err',
          text: 'Pagamento cancelado ou recusado no Mercado Pago. Tente novamente ou escolha PIX.',
        });
      }
      window.history.replaceState({}, '', '/?tab=billing');
    }
  }, [refreshSession]);

  useEffect(() => {
    if (!pixCheckout) return;
    const iv = setInterval(async () => {
      try {
        const res = await apiFetch<{ paid: boolean }>(`/api/billing/payments/${pixCheckout.paymentId}/status`);
        if (res.paid) {
          clearInterval(iv);
          setPixCheckout(null);
          setFeedback({ type: 'ok', text: 'Pagamento PIX confirmado! Assinatura ativada automaticamente.' });
          await refreshSession();
          await loadBilling();
        }
      } catch {}
    }, 5000);
    return () => clearInterval(iv);
  }, [pixCheckout, refreshSession]);

  const openPayPalConstructionPage = () => {
    setFeedback(null);
    setPaypalUnderConstruction(true);
    window.history.replaceState({}, '', '/?tab=billing&paypal=em-construcao');
  };

  const closePayPalConstructionPage = (triggerPix = false) => {
    setPaypalUnderConstruction(false);
    window.history.replaceState({}, '', '/?tab=billing');
    if (triggerPix) {
      void handleCheckout('pix');
    }
  };

  const handleCheckout = async (method: 'pix' | 'card-subscription' | 'debit') => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ checkout: any }>(`/api/billing/checkout/${method}`, {
        method: 'POST',
        body: JSON.stringify({ planId: selectedPlanId }),
      });
      if (method === 'pix' && res.checkout) {
        setPixCheckout({
          paymentId: res.checkout.paymentId,
          qrCode: res.checkout.qrCode || '',
          qrBase64: res.checkout.qrBase64 || res.checkout.qrCodeBase64 || '',
          amount: Number(res.checkout.amount || 0),
        });
      } else if (res.checkout?.checkoutUrl) {
        window.open(res.checkout.checkoutUrl, '_blank', 'noopener');
        setFeedback({
          type: 'ok',
          text: 'Checkout aberto em nova guia. Sua assinatura será ativada após a confirmação.',
        });
      }
      await loadBilling();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao gerar checkout.' });
    } finally {
      setBusy(false);
    }
  };

  const activeSelectedPlan = plans.find((p) => p.id === selectedPlanId) || plan;

  if (paypalUnderConstruction) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
            <button
              type="button"
              onClick={() => closePayPalConstructionPage(false)}
              className="inline-flex items-center gap-1.5 text-[var(--foreground)] hover:text-emerald-400 transition-colors font-semibold cursor-pointer"
            >
              <AnimatedIconsax name="arrowLeft" size={16} />
              <span>Voltar para Assinatura & Planos</span>
            </button>
            <span>/</span>
            <span>PayPal</span>
            <span>/</span>
            <span className="text-amber-400 font-semibold">Em construção</span>
          </div>
          <span className="px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-400 text-[11px] font-bold uppercase tracking-wider">
            Página em construção
          </span>
        </div>

        <AnimatedCard className={`p-8 md:p-10 ${cardBg} max-w-3xl mx-auto space-y-6`}>
          <div className="flex flex-col items-center text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
              <AnimatedIconsax name="cpuSetting" size={32} color="#fbbf24" />
            </div>

            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold uppercase tracking-wide">
                <AnimatedIconsax name="clock" size={14} color="#fcd34d" />
                <span>Em Construção</span>
              </span>
              <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">
                <GradientText text="Pagamento Internacional via PayPal" />
              </h1>
              <p className="text-sm text-[var(--muted)] max-w-xl mx-auto leading-relaxed">
                Esta página de checkout via <strong className="text-[var(--foreground)]">PayPal</strong> ainda está em construção e homologação final para transações globais (USD/BRL) com renovação automática.
              </p>
            </div>
          </div>

          {activeSelectedPlan && (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-secondary)]/60 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <div className="text-[var(--muted)]">Plano selecionado no momento</div>
                <div className="text-sm font-bold text-[var(--foreground)] mt-0.5">
                  {activeSelectedPlan.name}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[var(--muted)]">Valor mensal</div>
                <div className="text-base font-extrabold text-emerald-400">
                  R$ {Number(activeSelectedPlan.priceMonthly || 0).toFixed(2).replace('.', ',')}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-emerald-300">
                <AnimatedIconsax name="tickCircle" size={16} color="#34d399" />
                <span>PIX Instantâneo</span>
              </div>
              <p className="text-[var(--muted)] leading-relaxed">
                Ativo 24h com QR Code e liberação automática imediata via Mercado Pago.
              </p>
            </div>
            <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-emerald-300">
                <AnimatedIconsax name="card" size={16} color="#34d399" />
                <span>Cartão & Checkout Pro</span>
              </div>
              <p className="text-[var(--muted)] leading-relaxed">
                Disponível agora para assinatura mensal no cartão de crédito ou débito.
              </p>
            </div>
            <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-amber-300">
                <AnimatedIconsax name="global" size={16} color="#fbbf24" />
                <span>PayPal Global</span>
              </div>
              <p className="text-[var(--muted)] leading-relaxed">
                Em construção — integração de assinatura e captura automática em andamento.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <RippleButton onClick={() => closePayPalConstructionPage(true)}>
              <AnimatedIconsax name="flash" size={16} />
              <span>Pagar Plano via PIX Agora</span>
            </RippleButton>
            <button
              type="button"
              onClick={() => closePayPalConstructionPage(false)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] text-[var(--foreground)] text-xs font-semibold hover:bg-[var(--surface-secondary)]/80 transition-colors cursor-pointer"
            >
              <AnimatedIconsax name="arrowLeft" size={15} />
              <span>Voltar para Assinatura & Planos</span>
            </button>
          </div>
        </AnimatedCard>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          <GradientText text="Assinatura, Planos & Pagamentos (Software BYO)" />
        </h1>
        <p className="text-sm text-[var(--muted)]">
          Licença pura de software — preços acessíveis sem repasse de hardware. Você conecta seus próprios chips WhatsApp e sua própria API de IA (BYOK) diretamente no cofre criptografado.
        </p>
      </div>

      <AnimatedCard className="p-4 bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-3 text-xs text-emerald-300">
        <AnimatedIconsax name="shieldTick" size={20} color="#34d399" />
        <span>
          <strong>Transparência NexusWA:</strong> Não fornecemos chips telefônicos nem créditos/APIs de IA — nossos valores cobrem exclusivamente a licença da plataforma, motor Multi-Chip, n8n, Webhooks e Banco Universal de Hashes.
        </span>
      </AnimatedCard>

      <GuideBanner
        title="Entenda seu Plano Somente Software (BYO) e como renovar"
        summary="Aqui você acompanha quantos dias faltam da sua assinatura ou período de teste, altera seu plano caso precise conectar mais chips/grupos e renova via PIX instantâneo ou Cartão (PayPal em construção)."
        steps={[
          {
            title: '1. Confira o Limite de Chips e Grupos',
            detail:
              'Cada plano define quantos chips WhatsApp próprios e grupos você pode gerenciar simultaneamente. Os chips e sua API de IA pertencem 100% a você.',
          },
          {
            title: '2. Renove em Segundos via PIX',
            detail:
              'Clique em "Pagar via PIX", aponte a câmera do banco para o QR Code ou copie o código Copia e Cola — sua licença é liberada automaticamente após confirmação.',
          },
        ]}
        tip="Para alterar limites antes do vencimento, selecione outro plano nos cards abaixo e clique para assinar ou trocar."
      />

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs ${
            feedback.type === 'err'
              ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <AnimatedCard className={`p-6 ${cardBg} flex flex-wrap items-center justify-between gap-4`}>
        <div>
          <div className="text-xs text-[var(--muted)]">Status da Assinatura</div>
          <div className="text-xl font-bold mt-1 flex items-center gap-2">
            <span>{plan?.name || 'Plano'}</span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs ${
                tenant?.subscriptionStatus === 'ACTIVE'
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : tenant?.subscriptionStatus === 'TRIAL'
                  ? 'bg-amber-500/15 text-amber-300'
                  : 'bg-rose-500/15 text-rose-400'
              }`}
            >
              {tenant?.subscriptionStatus}
            </span>
          </div>
          <div className="text-xs text-[var(--muted)] mt-1">
            {tenant?.currentPeriodEnd
              ? `Válido até: ${new Date(tenant.currentPeriodEnd).toLocaleDateString('pt-BR')}`
              : tenant?.trialEndsAt
              ? `Teste grátis até: ${new Date(tenant.trialEndsAt).toLocaleDateString('pt-BR')}`
              : ''}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <RippleButton onClick={() => handleCheckout('pix')} disabled={busy}>
            <AnimatedIconsax name="flash" size={16} />
            <span>Pagar via PIX</span>
          </RippleButton>
          <LiquidButton onClick={() => handleCheckout('card-subscription')} disabled={busy}>
            <AnimatedIconsax name="card" size={16} />
            <span>Assinatura Cartão</span>
          </LiquidButton>
          <RippleButton variant="secondary" onClick={() => handleCheckout('debit')} disabled={busy}>
            <span>Débito / Checkout Pro</span>
          </RippleButton>
          <button
            type="button"
            onClick={openPayPalConstructionPage}
            disabled={busy}
            title="Abrir página do checkout PayPal (em construção)"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] hover:border-amber-500/50 hover:bg-amber-500/10 text-[var(--foreground)] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            <AnimatedIconsax name="wallet" size={16} color="#fbbf24" />
            <span>PayPal</span>
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-bold uppercase tracking-wide">
              Em construção
            </span>
          </button>
        </div>
      </AnimatedCard>

      <AnimatedDialog
        open={Boolean(pixCheckout)}
        onClose={() => setPixCheckout(null)}
        title={`PIX Instantâneo — R$ ${Number(pixCheckout?.amount || 0).toFixed(2).replace('.', ',')}`}
        subtitle="Pague pelo app do seu banco para liberação automática da assinatura."
        icon="cardCoin"
        size="md"
        footer={
          <RippleButton type="button" variant="secondary" onClick={() => setPixCheckout(null)}>
            <span>Fechar</span>
          </RippleButton>
        }
      >
        {pixCheckout && (
          <div className="space-y-4">
            {pixCheckout.qrBase64 && (
              <div className="flex justify-center bg-white p-4 rounded-2xl">
                <img
                  src={`data:image/png;base64,${pixCheckout.qrBase64}`}
                  alt="QR Code PIX"
                  className="w-52 h-52 object-contain"
                />
              </div>
            )}
            <p className="text-xs text-[var(--foreground)]/85 text-center">
              Aguardando confirmação automática do pagamento...
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={pixCheckout.qrCode}
                className="flex-1 px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs font-mono text-[var(--foreground)]"
              />
              <CopyButton content={pixCheckout.qrCode} label="Copiar" />
            </div>
          </div>
        )}
      </AnimatedDialog>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {plans.map((p, idx) => {
          const isSelected = p.id === selectedPlanId;
          return (
            <AnimatedCard
              key={p.id}
              tilt
              delay={idx * 0.05}
              onClick={() => setSelectedPlanId(p.id)}
              className={`p-6 cursor-pointer flex flex-col justify-between ${
                isSelected ? 'border-emerald-500 bg-emerald-500/10' : `${cardBg} hover:border-[var(--border)]`
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-lg">{p.name}</h3>
                  {isSelected && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-[var(--accent-foreground)] text-[10px] font-bold">
                      SELECIONADO
                    </span>
                  )}
                </div>
                <div className="text-3xl font-extrabold text-emerald-400 mt-3">
                  R$ {p.priceMonthly.toFixed(2).replace('.', ',')}
                  <span className="text-xs font-normal text-[var(--muted)]">/mês</span>
                </div>
                <p className="text-xs text-[var(--muted)] mt-2">{p.description}</p>
                <ul className="mt-4 space-y-2 text-xs text-[var(--foreground)]/85">
                  <li className="flex items-center gap-2">
                    <AnimatedIconsax name="tickCircle" size={15} color="#34d399" />
                    <span>Até {p.maxChips} Chip(s) WhatsApp Próprios</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <AnimatedIconsax name="tickCircle" size={15} color="#34d399" />
                    <span>Até {p.maxGroups} Grupos / {p.maxCommunities} Comunidades</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <AnimatedIconsax name="key" size={15} color="#38bdf8" />
                    <span>API de IA BYOK (você insere sua própria chave)</span>
                  </li>
                  {p.features.map((f, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <AnimatedIconsax name="tickCircle" size={15} color="#34d399" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </AnimatedCard>
          );
        })}
      </div>

      <AnimatedCard className={`${cardBg} overflow-hidden`}>
        <div className="p-4 border-b border-[var(--border)] flex items-center justify-between">
          <span className="font-bold text-sm">Histórico de Faturas</span>
          <button onClick={loadBilling} className="text-xs text-cyan-400 flex items-center gap-1.5 cursor-pointer">
            <AnimatedIconsax name="refresh" size={15} />
            <span>Atualizar</span>
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--surface-secondary)]/70 text-[var(--muted)] uppercase border-b border-[var(--border)]">
              <tr>
                <th className="p-3.5">Data</th>
                <th className="p-3.5">Plano</th>
                <th className="p-3.5">Método</th>
                <th className="p-3.5">Valor</th>
                <th className="p-3.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--separator)]">
              {payments.map((pay) => (
                <tr key={pay.id}>
                  <td className="p-3.5">{new Date(pay.createdAt).toLocaleString('pt-BR')}</td>
                  <td className="p-3.5 font-semibold">{pay.planName}</td>
                  <td className="p-3.5 uppercase">
                    {pay.gateway} • {pay.method}
                  </td>
                  <td className="p-3.5 font-bold">R$ {pay.amount.toFixed(2).replace('.', ',')}</td>
                  <td className="p-3.5">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          pay.status === 'approved'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {pay.status}
                      </span>
                      {pay.status === 'pending' && pay.method === 'pix' && pay.qrCode && (
                        <button
                          type="button"
                          onClick={() =>
                            setPixCheckout({
                              paymentId: pay.id,
                              qrCode: pay.qrCode!,
                              qrBase64: pay.qrCodeBase64 || '',
                              amount: pay.amount,
                            })
                          }
                          className="px-2 py-0.5 rounded-lg bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 text-[10px] font-semibold hover:bg-cyan-500/25 cursor-pointer"
                        >
                          Ver QR PIX
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {payments.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-[var(--muted)]">
                    Nenhuma cobrança gerada ainda.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </AnimatedCard>
    </div>
  );
}
