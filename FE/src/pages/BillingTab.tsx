import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api';
import { CopyButton, LiquidButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard, AnimatedDialog } from '@/components/animate-ui/components/AnimatedPrimitives';
import { GradientText } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { GuideBanner } from '@/components/HelpGuide';
import { VipClubPanel } from '@/components/billing/VipClubPanel';
import type { PaymentRecord, Plan } from '@/types';

import { BrandMark } from '@/components/icons/BrandMarks';

declare global {
  interface Window {
    MercadoPago?: any;
  }
}

let mpSdkPromise: Promise<any> | null = null;
function loadMercadoPagoSdk(): Promise<any> {
  if (typeof window !== 'undefined' && window.MercadoPago) {
    return Promise.resolve(window.MercadoPago);
  }
  if (!mpSdkPromise) {
    mpSdkPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://sdk.mercadopago.com/js/v2';
      script.async = true;
      script.onload = () => {
        if (window.MercadoPago) resolve(window.MercadoPago);
        else reject(new Error('SDK do Mercado Pago não inicializou.'));
      };
      script.onerror = () => reject(new Error('Não foi possível carregar o SDK do Mercado Pago.'));
      document.head.appendChild(script);
    });
  }
  return mpSdkPromise;
}

interface ProrataInfo {
  isPlanSwitch: boolean;
  currentPlanId: string | null;
  currentPlanName: string | null;
  currentPrice: number;
  targetPlanId: string;
  targetPlanName: string;
  targetPrice: number;
  daysRemaining: number;
  unusedCredit: number;
  proratedAmount: number;
}

type PaymentMethodKey =
  | 'pix'
  | 'card-subscription'
  | 'debit'
  | 'apple_pay'
  | 'google_pay'
  | 'stripe'
  | 'paypal';

interface BillingGatewayDescriptor {
  id: 'mercadopago' | 'pix' | 'paypal' | 'stripe' | 'apple_pay' | 'google_pay';
  name: string;
  configured: boolean;
}

export function BillingTab() {
  const { tenant, plan, user, refreshSession } = useAuth();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string>(plan?.id || 'plan-pro');
  const [mpPublicKey, setMpPublicKey] = useState<string>(
    (import.meta as any).env?.VITE_MERCADO_PAGO_PUBLIC_KEY || ''
  );
  const [prorata, setProrata] = useState<ProrataInfo | null>(null);

  // Formulário transparente interno de cartão (Crédito ou Débito)
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [cardDoc, setCardDoc] = useState('');
  const [cardEmail, setCardEmail] = useState(user?.email || '');
  const [detectedBrand, setDetectedBrand] = useState<{
    id: string;
    name: string;
    issuerId?: string;
    typeMismatch?: boolean;
  } | null>(null);
  const [cardFormError, setCardFormError] = useState<string | null>(null);

  const [cancelReason, setCancelReason] = useState<string>('');

  const [pixCheckout, setPixCheckout] = useState<{
    paymentId: string;
    qrCode: string;
    qrBase64: string;
    amount: number;
    expiresAt: number;
  } | null>(null);
  const [pixSecondsLeft, setPixSecondsLeft] = useState<number>(600);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [gatewayStatuses, setGatewayStatuses] = useState<BillingGatewayDescriptor[]>([]);
  const [selectedMethodModal, setSelectedMethodModal] = useState<PaymentMethodKey | null>(null);
  const [billingSection, setBillingSection] = useState<'saas' | 'vip_club'>('saas');
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [paypalUnderConstruction, setPaypalUnderConstruction] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return (
      params.get('paypal') === 'em-construcao' ||
      params.get('gateway') === 'paypal'
    );
  });

  useEffect(() => {
    let active = true;
    apiFetch<{ success: boolean; mercadoPagoPublicKey?: string | null; gateways?: BillingGatewayDescriptor[] }>(
      '/api/billing/gateways'
    )
      .then((res) => {
        if (!active || !res?.success) return;
        if (Array.isArray(res.gateways)) {
          setGatewayStatuses(res.gateways);
        }
        if (res.mercadoPagoPublicKey) {
          setMpPublicKey(res.mercadoPagoPublicKey);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user?.email) return;
    setCardEmail((prev) => prev || user.email);
  }, [user?.email]);

  useEffect(() => {
    let active = true;
    if (!selectedPlanId || tenant?.subscriptionStatus !== 'ACTIVE' || selectedPlanId === tenant?.planId) {
      setProrata(null);
      return;
    }
    apiFetch<{ success: boolean; prorata?: ProrataInfo }>(
      `/api/billing/prorata?planId=${encodeURIComponent(selectedPlanId)}`
    )
      .then((res) => {
        if (active && res?.success && res.prorata?.isPlanSwitch) {
          setProrata(res.prorata);
        } else if (active) {
          setProrata(null);
        }
      })
      .catch(() => {
        if (active) setProrata(null);
      });
    return () => {
      active = false;
    };
  }, [selectedPlanId, tenant?.subscriptionStatus, tenant?.planId]);

  useEffect(() => {
    if (selectedMethodModal !== 'card-subscription' && selectedMethodModal !== 'debit') return;
    const digits = cardNumber.replace(/\D/g, '');
    if (digits.length < 6 || !mpPublicKey) {
      setDetectedBrand(null);
      return;
    }
    let active = true;
    const expectedType = selectedMethodModal === 'debit' ? 'debit_card' : 'credit_card';
    loadMercadoPagoSdk()
      .then((MP) => {
        const mp = new MP(mpPublicKey, { locale: 'pt-BR' });
        return mp.getPaymentMethods({ bin: digits.slice(0, 6) });
      })
      .then((res: any) => {
        if (!active) return;
        const results: any[] = Array.isArray(res?.results) ? res.results : [];
        if (!results.length) {
          setDetectedBrand(null);
          return;
        }
        const exact = results.find((r) => r.payment_type_id === expectedType);
        if (exact) {
          setDetectedBrand({
            id: exact.id,
            name: exact.name || exact.id,
            issuerId: exact.issuer?.id ? String(exact.issuer.id) : undefined,
            typeMismatch: false,
          });
        } else {
          setDetectedBrand({
            id: results[0].id,
            name: results[0].name || results[0].id,
            issuerId: results[0].issuer?.id ? String(results[0].issuer.id) : undefined,
            typeMismatch: true,
          });
        }
      })
      .catch(() => {
        if (active) setDetectedBrand(null);
      });
    return () => {
      active = false;
    };
  }, [cardNumber, selectedMethodModal, mpPublicKey]);

  useEffect(() => {
    if (!pixCheckout) return;
    const updateRemaining = () => {
      const secs = Math.max(0, Math.floor((pixCheckout.expiresAt - Date.now()) / 1000));
      setPixSecondsLeft(secs);
    };
    updateRemaining();
    const iv = setInterval(updateRemaining, 1000);
    return () => clearInterval(iv);
  }, [pixCheckout]);

  async function handleExtendedGatewayCheckout(gateway: 'apple_pay' | 'google_pay' | 'stripe' | 'paypal') {
    setBusy(true);
    setFeedback(null);
    const endpointMap: Record<'apple_pay' | 'google_pay' | 'stripe' | 'paypal', string> = {
      apple_pay: '/api/billing/checkout/apple-pay',
      google_pay: '/api/billing/checkout/google-pay',
      stripe: '/api/billing/checkout/stripe',
      paypal: '/api/billing/checkout/paypal',
    };
    try {
      const res = await apiFetch<{
        success?: boolean;
        message?: string;
        checkout?: Record<string, unknown>;
      }>(endpointMap[gateway], {
        method: 'POST',
        body: JSON.stringify({ planId: selectedPlanId }),
      });

      if (res?.checkout) {
        const checkoutUrl = typeof res.checkout.checkoutUrl === 'string' ? res.checkout.checkoutUrl : '';
        if (checkoutUrl) {
          window.open(checkoutUrl, '_blank', 'noopener,noreferrer');
          setSelectedMethodModal(null);
          setFeedback({
            type: 'ok',
            text: 'Checkout aberto em nova guia. Sua assinatura será ativada após a confirmação.',
          });
        } else {
          setSelectedMethodModal(null);
          setFeedback({
            type: 'err',
            text: 'Esta modalidade estará disponível em breve. Utilize PIX, Cartão de Crédito ou Cartão de Débito.',
          });
        }
      }
    } catch (err: any) {
      setSelectedMethodModal(null);
      if (gateway === 'paypal') {
        setPaypalUnderConstruction(true);
      }
      setFeedback({
        type: 'err',
        text: err?.message || 'Modalidade indisponível no momento.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelSubscription() {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ success: boolean; message?: string }>('/api/billing/subscription/cancel', {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason || undefined }),
      });
      setCancelConfirmOpen(false);
      setCancelReason('');
      setFeedback({
        type: 'ok',
        text: res?.message || 'Assinatura cancelada com sucesso. Não haverá novas cobranças.',
      });
      await refreshSession();
      await loadBilling();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Não foi possível cancelar a assinatura.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleSwitchPlanWithCredit() {
    setBusy(true);
    setFeedback(null);
    try {
      await apiFetch('/api/billing/switch-plan', {
        method: 'POST',
        body: JSON.stringify({ planId: selectedPlanId }),
      });
      setSelectedMethodModal(null);
      setFeedback({ type: 'ok', text: 'Plano alterado imediatamente usando seu crédito proporcional!' });
      await refreshSession();
      await loadBilling();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Não foi possível trocar o plano.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteUnpaidInvoice(paymentId: string) {
    setBusy(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/billing/payments/${encodeURIComponent(paymentId)}`, { method: 'DELETE' });
      setPayments((prev) => prev.filter((p) => p.id !== paymentId));
      setFeedback({ type: 'ok', text: 'Fatura removida do histórico.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Não foi possível excluir a fatura.' });
    } finally {
      setBusy(false);
    }
  }

  function handleDownloadReceipt(pay: PaymentRecord) {
    const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Recibo ${pay.id}</title>
<style>body{font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;padding:24px;color:#111;border:1px solid #ddd;border-radius:12px}
h1{font-size:20px;margin:0 0 8px}table{width:100%;border-collapse:collapse;margin-top:16px}td{padding:8px 0;border-bottom:1px solid #eee;font-size:14px}
.right{text-align:right;font-weight:600}.badge{display:inline-block;padding:4px 10px;border-radius:99px;background:#d1fae5;color:#065f46;font-size:12px;font-weight:700}</style>
</head><body>
<h1>Recibo de Pagamento — ${tenant?.name || 'NexusWA'}</h1>
<span class="badge">PAGO / APROVADO</span>
<table>
<tr><td>ID da Fatura</td><td class="right">${pay.id}</td></tr>
<tr><td>Transação Gateway</td><td class="right">${pay.externalId || '-'}</td></tr>
<tr><td>Plano</td><td class="right">${pay.planName || pay.planId}</td></tr>
<tr><td>Método</td><td class="right">${pay.gateway.toUpperCase()} • ${pay.method.toUpperCase()}</td></tr>
<tr><td>Data de Pagamento</td><td class="right">${new Date(pay.paidAt || pay.createdAt).toLocaleString('pt-BR')}</td></tr>
<tr><td>Valor Pago</td><td class="right">R$ ${pay.amount.toFixed(2).replace('.', ',')} (${pay.currency})</td></tr>
</table>
<p style="margin-top:24px;font-size:12px;color:#666">Documento gerado automaticamente pelo sistema NexusWA.</p>
</body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `recibo-nexuswa-${pay.id.slice(0, 8)}.html`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleTransparentCardSubmit(cardType: 'credit' | 'debit') {
    setCardFormError(null);
    const cleanNum = cardNumber.replace(/\D/g, '');
    const cleanExp = cardExpiry.replace(/\D/g, '');
    const cleanCvv = cardCvv.replace(/\D/g, '');
    const cleanDoc = cardDoc.replace(/\D/g, '');
    if (cleanNum.length < 13) {
      setCardFormError('Digite o número completo do cartão.');
      return;
    }
    if (cleanExp.length !== 4) {
      setCardFormError('Informe a validade no formato MM/AA.');
      return;
    }
    if (cleanCvv.length < 3) {
      setCardFormError('Informe o código de segurança (CVV).');
      return;
    }
    if (!cardHolder.trim()) {
      setCardFormError('Informe o nome impresso no cartão.');
      return;
    }
    if (cleanDoc.length !== 11 && cleanDoc.length !== 14) {
      setCardFormError('Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.');
      return;
    }
    if (detectedBrand?.typeMismatch) {
      setCardFormError(
        cardType === 'debit'
          ? 'Este cartão não suporta débito online. Utilize "Assinatura Cartão de Crédito".'
          : 'Este cartão é apenas débito. Utilize "Assinatura Cartão de Débito".'
      );
      return;
    }
    if (!mpPublicKey) {
      setCardFormError('Chave pública do Mercado Pago não configurada.');
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const MP = await loadMercadoPagoSdk();
      const mp = new MP(mpPublicKey, { locale: 'pt-BR' });
      const expMonth = cleanExp.slice(0, 2);
      const expYear = `20${cleanExp.slice(2, 4)}`;
      const idType = cleanDoc.length === 14 ? 'CNPJ' : 'CPF';

      const tokenResult = await mp.createCardToken({
        cardNumber: cleanNum,
        cardholderName: cardHolder.trim(),
        cardExpirationMonth: expMonth,
        cardExpirationYear: expYear,
        securityCode: cleanCvv,
        identificationType: idType,
        identificationNumber: cleanDoc,
      });

      if (!tokenResult?.id) {
        throw new Error('Não foi possível validar os dados do cartão. Confira número, validade e CVV.');
      }

      const endpoint =
        cardType === 'debit' ? '/api/billing/checkout/debit' : '/api/billing/checkout/card-subscription';
      const res = await apiFetch<{ success: boolean; checkout?: { status?: string; message?: string } }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          planId: selectedPlanId,
          cardTokenId: tokenResult.id,
          paymentMethodId: detectedBrand?.id,
          issuerId: detectedBrand?.issuerId,
          payerEmail: cardEmail.trim() || user?.email,
          cardholderName: cardHolder.trim(),
          identificationType: idType,
          identificationNumber: cleanDoc,
          lastFourDigits: cleanNum.slice(-4),
        }),
      });

      setSelectedMethodModal(null);
      setCardNumber('');
      setCardExpiry('');
      setCardCvv('');
      setFeedback({
        type: 'ok',
        text: res?.checkout?.message || 'Pagamento processado! Assinatura atualizada.',
      });
      await refreshSession();
      await loadBilling();
    } catch (err: any) {
      setCardFormError(err?.message || 'Pagamento recusado. Confira os dados do cartão.');
    } finally {
      setBusy(false);
    }
  }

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
      setSelectedMethodModal(null);
      if (method === 'pix' && res.checkout) {
        const parsedExp = res.checkout.expiresAt ? Date.parse(res.checkout.expiresAt) : NaN;
        setPixCheckout({
          paymentId: res.checkout.paymentId,
          qrCode: res.checkout.qrCode || '',
          qrBase64: res.checkout.qrBase64 || res.checkout.qrCodeBase64 || '',
          amount: Number(res.checkout.amount || 0),
          expiresAt: Number.isFinite(parsedExp) ? parsedExp : Date.now() + 10 * 60 * 1000,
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
      setSelectedMethodModal(null);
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <GradientText text="13 · Assinatura, Planos & Clube VIP Automático" />
          </h1>
          <p className="text-sm text-[var(--muted)]">
            Gerencie sua licença NexusWA ou crie seus próprios grupos pagos (Clube VIP PIX) com liberação e remoção automáticas.
          </p>
        </div>
        <div className="flex items-center gap-2 p-1 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
          <button
            type="button"
            onClick={() => setBillingSection('saas')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition ${
              billingSection === 'saas'
                ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                : 'text-[var(--muted)] hover:text-[var(--foreground)]'
            }`}
          >
            Minha Licença NexusWA
          </button>
          <button
            type="button"
            onClick={() => setBillingSection('vip_club')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition ${
              billingSection === 'vip_club'
                ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                : 'text-[var(--muted)] hover:text-[var(--foreground)]'
            }`}
          >
            Clube VIP dos Meus Grupos (PIX)
          </button>
        </div>
      </div>

      {billingSection === 'vip_club' ? (
        <VipClubPanel />
      ) : (
      <>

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

      {tenant?.subscriptionStatus === 'PAST_DUE' && (
        <AnimatedCard className="p-4 bg-rose-500/10 border border-rose-500/30 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-200">
          <div className="flex items-center gap-2.5">
            <AnimatedIconsax name="warning" size={20} color="#fb7185" />
            <div>
              <strong>Período de Carência (3 dias):</strong> Sua assinatura venceu ou a cobrança falhou. Regularize em até 3 dias para evitar a suspensão automática dos bots.
            </div>
          </div>
          <RippleButton onClick={() => setSelectedMethodModal('pix')} disabled={busy}>
            <BrandMark brand="pix" size={14} />
            <span>Regularizar com PIX</span>
          </RippleButton>
        </AnimatedCard>
      )}

      {tenant?.subscriptionStatus === 'ACTIVE' &&
        tenant?.currentPeriodEnd &&
        Math.ceil((new Date(tenant.currentPeriodEnd).getTime() - Date.now()) / 86400000) <= 2 &&
        Math.ceil((new Date(tenant.currentPeriodEnd).getTime() - Date.now()) / 86400000) >= 0 && (
          <AnimatedCard className="p-4 bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-200">
            <div className="flex items-center gap-2.5">
              <AnimatedIconsax name="clock" size={18} color="#fbbf24" />
              <span>
                <strong>Lembrete de Renovação:</strong> Seu ciclo vence em menos de 48 horas ({new Date(tenant.currentPeriodEnd).toLocaleDateString('pt-BR')}).
              </span>
            </div>
            <RippleButton onClick={() => setSelectedMethodModal('pix')} disabled={busy}>
              <BrandMark brand="pix" size={14} />
              <span>Gerar PIX de Renovação</span>
            </RippleButton>
          </AnimatedCard>
        )}

      {prorata?.isPlanSwitch && (
        <AnimatedCard className="p-4 bg-cyan-500/10 border border-cyan-500/30 flex flex-wrap items-center justify-between gap-3 text-xs text-cyan-200">
          <div>
            <strong>Troca de Plano Proporcional (Pró-Rata):</strong> Mudando de <strong>{prorata.currentPlanName}</strong> para{' '}
            <strong>{prorata.targetPlanName}</strong> — desconto de{' '}
            <strong>R$ {prorata.unusedCredit.toFixed(2).replace('.', ',')}</strong> pelos {prorata.daysRemaining} dias restantes.{' '}
            Valor a pagar agora:{' '}
            <strong className="text-emerald-300">
              R$ {prorata.proratedAmount.toFixed(2).replace('.', ',')}
            </strong>
            .
          </div>
          {prorata.proratedAmount === 0 && (
            <RippleButton onClick={handleSwitchPlanWithCredit} disabled={busy}>
              <span>{busy ? 'Trocando...' : 'Trocar Agora Sem Custo'}</span>
            </RippleButton>
          )}
        </AnimatedCard>
      )}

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
          <RippleButton onClick={() => setSelectedMethodModal('pix')} disabled={busy}>
            <BrandMark brand="pix" size={16} />
            <span>PIX</span>
          </RippleButton>
          <LiquidButton onClick={() => setSelectedMethodModal('card-subscription')} disabled={busy}>
            <BrandMark brand="mercadopago" size={16} />
            <span>Assinatura Cartão de Crédito</span>
          </LiquidButton>
          <RippleButton variant="secondary" onClick={() => setSelectedMethodModal('debit')} disabled={busy}>
            <BrandMark brand="mercadopago" size={15} />
            <span>Assinatura Cartão de Débito</span>
          </RippleButton>
          <RippleButton variant="secondary" onClick={() => setSelectedMethodModal('apple_pay')} disabled={busy}>
            <BrandMark brand="apple" size={15} />
            <span>Apple Pay</span>
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-bold uppercase tracking-wide">
              Em breve
            </span>
          </RippleButton>
          <RippleButton variant="secondary" onClick={() => setSelectedMethodModal('google_pay')} disabled={busy}>
            <BrandMark brand="google" size={15} />
            <span>Google Pay</span>
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-bold uppercase tracking-wide">
              Em breve
            </span>
          </RippleButton>
          <RippleButton variant="secondary" onClick={() => setSelectedMethodModal('stripe')} disabled={busy}>
            <BrandMark brand="stripe" size={15} />
            <span>Stripe</span>
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-bold uppercase tracking-wide">
              Em breve
            </span>
          </RippleButton>
          <RippleButton variant="secondary" onClick={() => setSelectedMethodModal('paypal')} disabled={busy}>
            <BrandMark brand="paypal" size={15} />
            <span>PayPal</span>
            {!gatewayStatuses.find((g) => g.id === 'paypal')?.configured && (
              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-bold uppercase tracking-wide">
                Em breve
              </span>
            )}
          </RippleButton>
        </div>

        <div className="mt-4 pt-3 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
            <AnimatedIconsax name="shieldTick" size={15} color="#10b981" />
            <span>Assinaturas mensais com cancelamento a qualquer hora, sem fidelidade e sem multa.</span>
          </div>
          {tenant?.subscriptionStatus === 'ACTIVE' && Number(plan?.priceMonthly || 0) > 0 && (
            <button
              type="button"
              onClick={() => setCancelConfirmOpen(true)}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              <AnimatedIconsax name="trash" size={14} />
              <span>Cancelar Assinatura</span>
            </button>
          )}
        </div>
      </AnimatedCard>

      {/* Modal explicativo antes do pagamento */}
      <AnimatedDialog
        open={Boolean(selectedMethodModal)}
        onClose={() => setSelectedMethodModal(null)}
        title={
          selectedMethodModal === 'pix'
            ? 'Como funciona o pagamento via PIX'
            : selectedMethodModal === 'card-subscription'
              ? 'Assinatura Mensal — Cartão de Crédito'
              : selectedMethodModal === 'debit'
                ? 'Assinatura Mensal — Cartão de Débito'
                : selectedMethodModal === 'apple_pay'
                  ? 'Apple Pay — Em breve'
                  : selectedMethodModal === 'google_pay'
                    ? 'Google Pay — Em breve'
                    : selectedMethodModal === 'stripe'
                      ? 'Stripe — Em breve'
                      : 'PayPal — Em breve'
        }
        subtitle={`Plano selecionado: ${activeSelectedPlan?.name || 'Pro'} — R$ ${(prorata?.isPlanSwitch ? prorata.proratedAmount : Number(activeSelectedPlan?.priceMonthly || 0)).toFixed(2).replace('.', ',')}${prorata?.isPlanSwitch ? ' (pró-rata hoje)' : '/mês'}`}
        icon="cardCoin"
        size="md"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <RippleButton
              type="button"
              variant="secondary"
              onClick={() => {
                setCardFormError(null);
                setSelectedMethodModal(null);
              }}
            >
              <span>Fechar</span>
            </RippleButton>
            {selectedMethodModal === 'pix' && (
              <RippleButton type="button" onClick={() => handleCheckout('pix')} disabled={busy}>
                <BrandMark brand="pix" size={15} />
                <span>{busy ? 'Gerando PIX...' : 'Gerar PIX (10 min)'}</span>
              </RippleButton>
            )}
            {selectedMethodModal === 'card-subscription' && (
              <LiquidButton type="button" onClick={() => handleTransparentCardSubmit('credit')} disabled={busy}>
                <BrandMark brand="mercadopago" size={15} />
                <span>{busy ? 'Processando...' : 'Assinar com Cartão de Crédito'}</span>
              </LiquidButton>
            )}
            {selectedMethodModal === 'debit' && (
              <LiquidButton type="button" onClick={() => handleTransparentCardSubmit('debit')} disabled={busy}>
                <BrandMark brand="mercadopago" size={15} />
                <span>{busy ? 'Processando...' : 'Assinar com Cartão de Débito'}</span>
              </LiquidButton>
            )}
            {selectedMethodModal === 'paypal' && gatewayStatuses.find((g) => g.id === 'paypal')?.configured && (
              <LiquidButton type="button" onClick={() => handleExtendedGatewayCheckout('paypal')} disabled={busy}>
                <BrandMark brand="paypal" size={15} />
                <span>{busy ? 'Abrindo PayPal...' : 'Ir para Pagamento (PayPal)'}</span>
              </LiquidButton>
            )}
            {(selectedMethodModal === 'apple_pay' ||
              selectedMethodModal === 'google_pay' ||
              selectedMethodModal === 'stripe' ||
              (selectedMethodModal === 'paypal' && !gatewayStatuses.find((g) => g.id === 'paypal')?.configured)) && (
              <RippleButton type="button" onClick={() => setSelectedMethodModal('pix')}>
                <BrandMark brand="pix" size={15} />
                <span>Pagar agora com PIX</span>
              </RippleButton>
            )}
          </div>
        }
      >
        {selectedMethodModal && (
          <div className="space-y-3 text-xs text-[var(--foreground)]/90 leading-relaxed">
            {selectedMethodModal === 'pix' && (
              <div className="space-y-2.5">
                <p>
                  • Ao clicar em <strong>Gerar PIX</strong>, um código QR Code aleatório e exclusivo será criado na hora.
                </p>
                <p>
                  • Este código é válido por apenas <strong>10 minutos</strong>. Se expirar, basta gerar um novo código.
                </p>
                <p>
                  • A liberação do plano acontece automaticamente em segundos após a confirmação do banco, sem cobrança automática no mês seguinte e com opção de cancelar quando quiser.
                </p>
              </div>
            )}
            {(selectedMethodModal === 'card-subscription' || selectedMethodModal === 'debit') && (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)] space-y-1.5">
                  <p>
                    •{' '}
                    {selectedMethodModal === 'debit'
                      ? 'Modalidade mensal no Cartão de Débito: o valor do plano é descontado todo mês no seu Cartão de Débito.'
                      : 'Modalidade recorrente mensal: o valor do plano é descontado automaticamente todo mês no seu Cartão de Crédito.'}
                  </p>
                  <p>
                    • Sem fidelidade: você pode cancelar a qualquer hora direto nesta página, sem multas.
                  </p>
                  <p className="text-[11px] text-emerald-300">
                    • Checkout 100% interno e criptografado pelo Mercado Pago (nenhum cartão é salvo em nosso sistema).
                  </p>
                </div>

                {cardFormError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
                    {cardFormError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-[var(--muted)] mb-1">
                      Número do Cartão ({selectedMethodModal === 'debit' ? 'Somente Débito' : 'Somente Crédito'})
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="0000 0000 0000 0000"
                        value={cardNumber}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/\D/g, '').slice(0, 16);
                          setCardNumber(raw.replace(/(.{4})/g, '$1 ').trim());
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs font-mono text-[var(--foreground)]"
                      />
                      {detectedBrand && (
                        <span
                          className={`absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            detectedBrand.typeMismatch
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-emerald-500/20 text-emerald-300'
                          }`}
                        >
                          {detectedBrand.name}
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-[var(--muted)] mb-1">Validade (MM/AA)</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="MM/AA"
                      value={cardExpiry}
                      onChange={(e) => {
                        const d = e.target.value.replace(/\D/g, '').slice(0, 4);
                        setCardExpiry(d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d);
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs font-mono text-[var(--foreground)]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-[var(--muted)] mb-1">CVV</label>
                    <input
                      type="password"
                      inputMode="numeric"
                      placeholder="123"
                      value={cardCvv}
                      onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs font-mono text-[var(--foreground)]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-[var(--muted)] mb-1">Nome impresso no cartão</label>
                    <input
                      type="text"
                      placeholder="NOME COMPLETO"
                      value={cardHolder}
                      onChange={(e) => setCardHolder(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-[var(--muted)] mb-1">CPF / CNPJ do titular</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="000.000.000-00"
                      value={cardDoc}
                      onChange={(e) => setCardDoc(e.target.value.replace(/\D/g, '').slice(0, 14))}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs font-mono text-[var(--foreground)]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-[var(--muted)] mb-1">E-mail do pagador</label>
                    <input
                      type="email"
                      placeholder="seu@email.com"
                      value={cardEmail}
                      onChange={(e) => setCardEmail(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                    />
                  </div>
                </div>
              </div>
            )}
            {(selectedMethodModal === 'apple_pay' ||
              selectedMethodModal === 'google_pay' ||
              selectedMethodModal === 'stripe' ||
              selectedMethodModal === 'paypal') && (
              <div className="space-y-2.5">
                <p className="text-amber-300 font-semibold">
                  Esta modalidade de pagamento está em fase final de liberação (Em breve).
                </p>
                <p>
                  Assim que liberada, também contará com renovação mensal e cancelamento a qualquer hora. Por enquanto, escolha <strong>PIX</strong>, <strong>Assinatura Cartão de Crédito</strong> ou <strong>Assinatura Cartão de Débito</strong>.
                </p>
              </div>
            )}
          </div>
        )}
      </AnimatedDialog>

      {/* Modal de confirmação de cancelamento */}
      <AnimatedDialog
        open={cancelConfirmOpen}
        onClose={() => setCancelConfirmOpen(false)}
        title="Cancelar Assinatura"
        subtitle="Você pode cancelar a qualquer hora, sem fidelidade ou taxas extras."
        icon="warning"
        size="sm"
        footer={
          <div className="flex items-center justify-end gap-2">
            <RippleButton type="button" variant="secondary" onClick={() => setCancelConfirmOpen(false)}>
              <span>Manter Assinatura</span>
            </RippleButton>
            <RippleButton type="button" variant="danger" onClick={handleCancelSubscription} disabled={busy}>
              <span>{busy ? 'Cancelando...' : 'Confirmar Cancelamento'}</span>
            </RippleButton>
          </div>
        }
      >
        <div className="space-y-3 text-xs text-[var(--foreground)]/85 leading-relaxed">
          <p>
            Ao confirmar, a renovação automática será desativada imediatamente e nenhuma nova cobrança mensal será feita.
          </p>
          <div>
            <div className="text-[11px] text-[var(--muted)] mb-1.5">Motivo (opcional):</div>
            <div className="flex flex-wrap gap-1.5">
              {['Preço', 'Pausa temporária', 'Pouco uso', 'Outro'].map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => setCancelReason((prev) => (prev === reason ? '' : reason))}
                  className={`px-2.5 py-1 rounded-full border text-[11px] cursor-pointer transition-colors ${
                    cancelReason === reason
                      ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                      : 'bg-[var(--surface-secondary)] border-[var(--border)] text-[var(--muted)]'
                  }`}
                >
                  {reason}
                </button>
              ))}
            </div>
          </div>
          {plans.some((p) => Number(p.priceMonthly) > 0 && Number(p.priceMonthly) < Number(plan?.priceMonthly || 0)) && (
            <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-between gap-2">
              <span className="text-[11px] text-cyan-200">Prefere economizar em vez de cancelar?</span>
              <button
                type="button"
                onClick={() => {
                  const cheaper = plans
                    .filter((p) => Number(p.priceMonthly) > 0 && Number(p.priceMonthly) < Number(plan?.priceMonthly || 0))
                    .sort((a, b) => Number(a.priceMonthly) - Number(b.priceMonthly))[0];
                  if (cheaper) {
                    setSelectedPlanId(cheaper.id);
                    setCancelConfirmOpen(false);
                  }
                }}
                className="px-2.5 py-1 rounded-lg bg-cyan-500/20 text-cyan-300 font-semibold text-[11px] cursor-pointer"
              >
                Ver plano menor
              </button>
            </div>
          )}
        </div>
      </AnimatedDialog>

      {/* Modal do QR Code PIX válido por 10 minutos */}
      <AnimatedDialog
        open={Boolean(pixCheckout)}
        onClose={() => setPixCheckout(null)}
        title={`PIX Instantâneo — R$ ${Number(pixCheckout?.amount || 0).toFixed(2).replace('.', ',')}`}
        subtitle="Código aleatório único válido por 10 minutos."
        icon="cardCoin"
        size="md"
        footer={
          <div className="flex items-center justify-end gap-2">
            {pixSecondsLeft === 0 && (
              <RippleButton type="button" onClick={() => handleCheckout('pix')} disabled={busy}>
                <BrandMark brand="pix" size={15} />
                <span>{busy ? 'Gerando...' : 'Gerar novo PIX'}</span>
              </RippleButton>
            )}
            <RippleButton type="button" variant="secondary" onClick={() => setPixCheckout(null)}>
              <span>Fechar</span>
            </RippleButton>
          </div>
        }
      >
        {pixCheckout && (
          <div className="space-y-4">
            <div
              className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between ${
                pixSecondsLeft > 0
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <AnimatedIconsax name="clock" size={14} />
                <span>{pixSecondsLeft > 0 ? 'Validade do PIX' : 'Código PIX expirado'}</span>
              </span>
              <span className="font-mono">
                {String(Math.floor(pixSecondsLeft / 60)).padStart(2, '0')}:
                {String(pixSecondsLeft % 60).padStart(2, '0')}
              </span>
            </div>

            {pixCheckout.qrBase64 && pixSecondsLeft > 0 && (
              <div className="flex justify-center bg-white p-4 rounded-2xl">
                <img
                  src={`data:image/png;base64,${pixCheckout.qrBase64}`}
                  alt="QR Code PIX"
                  className="w-52 h-52 object-contain"
                />
              </div>
            )}
            <p className="text-xs text-[var(--foreground)]/85 text-center">
              {pixSecondsLeft > 0
                ? 'Aguardando confirmação automática do pagamento...'
                : 'O prazo de 10 minutos expirou. Clique em "Gerar novo PIX" para criar outro código aleatório.'}
            </p>
            {pixSecondsLeft > 0 && (
              <div className="flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={pixCheckout.qrCode}
                  className="flex-1 px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs font-mono text-[var(--foreground)]"
                />
                <CopyButton content={pixCheckout.qrCode} label="Copiar" />
              </div>
            )}
          </div>
        )}
      </AnimatedDialog>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {plans.map((p, idx) => {
          const isSelected = p.id === selectedPlanId;
          return (
            <AnimatedCard
              key={p.id}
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
                              expiresAt: new Date(pay.createdAt).getTime() + 10 * 60 * 1000,
                            })
                          }
                          className="px-2 py-0.5 rounded-lg bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 text-[10px] font-semibold hover:bg-cyan-500/25 cursor-pointer"
                        >
                          Ver QR PIX
                        </button>
                      )}
                      {pay.status === 'approved' && (
                        <button
                          type="button"
                          onClick={() => handleDownloadReceipt(pay)}
                          className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold hover:bg-emerald-500/25 cursor-pointer"
                        >
                          Baixar Recibo
                        </button>
                      )}
                      {pay.status !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => handleDeleteUnpaidInvoice(pay.id)}
                          disabled={busy}
                          title="Excluir fatura não paga do histórico"
                          className="px-2 py-0.5 rounded-lg bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[10px] font-semibold hover:bg-rose-500/25 cursor-pointer disabled:opacity-50"
                        >
                          Excluir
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
      </>
      )}
    </div>
  );
}
