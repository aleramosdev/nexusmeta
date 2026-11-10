import React, { useState, useEffect } from 'react';
import {
  X,
  QrCode,
  CreditCard,
  Building,
  CheckCircle2,
  Copy,
  ExternalLink,
  ShieldCheck,
  RefreshCw,
  Clock,
  Sparkles,
} from 'lucide-react';
import { api } from '../../services/api';
import { useApp } from '../../context/AppContext';

interface PaymentCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  planName?: string;
  planValue?: number;
  initialMethod?: 'pix' | 'debit_card' | 'credit_card';
  onPaymentSuccess?: () => void;
}

export const PaymentCheckoutModal: React.FC<PaymentCheckoutModalProps> = ({
  isOpen,
  onClose,
  planName = 'Licença Oficial Admin WhatsApp',
  planValue = 97.0,
  initialMethod = 'pix',
  onPaymentSuccess,
}) => {
  const { addToast } = useApp();

  const [method, setMethod] = useState<'pix' | 'debit_card' | 'credit_card'>(initialMethod);
  const [billingMode, setBillingMode] = useState<'single_month' | 'monthly_subscription'>('single_month');
  const [provider, setProvider] = useState<'mercadopago' | 'paypal' | 'stripe'>('mercadopago');

  const [isLoading, setIsLoading] = useState(false);
  const [session, setSession] = useState<any>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setMethod(initialMethod);
      setBillingMode('single_month');
      setSession(null);
    }
  }, [isOpen, initialMethod]);

  // Polling de aprovação quando há sessão aberta
  useEffect(() => {
    if (!session?.paymentId) return;

    const interval = setInterval(async () => {
      try {
        const res = await api.getPixPaymentStatus(session.paymentId);
        if (res?.approved || res?.status === 'approved') {
          addToast({
            type: 'success',
            title: 'Pagamento Aprovado!',
            message: 'O sistema foi desbloqueado com sucesso.',
          });
          if (onPaymentSuccess) onPaymentSuccess();
          setTimeout(() => {
            onClose();
          }, 1500);
        }
      } catch {}
    }, 3000);

    return () => clearInterval(interval);
  }, [session, onPaymentSuccess, onClose, addToast]);

  const handleCreateSession = async () => {
    setIsLoading(true);
    setCopied(false);
    try {
      const res = await api.createCheckoutSession({
        planName,
        planValue,
        method,
        billingMode: method === 'credit_card' ? billingMode : 'single_month',
        provider,
      });

      if (res?.success && res.session) {
        setSession(res.session);
        addToast({
          type: 'success',
          title: 'Ordem Gerada com Sucesso!',
          message: 'Siga as instruções para concluir o pagamento.',
        });
      } else {
        throw new Error('Não foi possível gerar a ordem de pagamento.');
      }
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Falha no Pagamento',
        message: err.message || 'Verifique as configurações do gateway.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyPix = () => {
    if (session?.qrCode) {
      navigator.clipboard.writeText(session.qrCode);
      setCopied(true);
      addToast({
        type: 'info',
        title: 'PIX Copiado!',
        message: 'Código Copia e Cola transferido para sua área de transferência.',
      });
      setTimeout(() => setCopied(false), 3000);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <CreditCard className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Pagamento do Sistema
              </h3>
              <p className="text-xs text-slate-500">
                {planName} — R$ {planValue.toFixed(2)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Escolha do Método */}
        <div className="space-y-3">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
            Forma de Pagamento:
          </label>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => { setMethod('pix'); setSession(null); }}
              className={`p-3 rounded-2xl border text-center transition-all cursor-pointer flex flex-col items-center gap-1.5 ${
                method === 'pix'
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold shadow-xs'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <QrCode className="h-5 w-5" />
              <span className="text-xs">PIX</span>
              <span className="text-[10px] opacity-75 font-normal">Mês Avulso</span>
            </button>

            <button
              type="button"
              onClick={() => { setMethod('debit_card'); setSession(null); }}
              className={`p-3 rounded-2xl border text-center transition-all cursor-pointer flex flex-col items-center gap-1.5 ${
                method === 'debit_card'
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-bold shadow-xs'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Building className="h-5 w-5" />
              <span className="text-xs">Débito</span>
              <span className="text-[10px] opacity-75 font-normal">Mês Avulso</span>
            </button>

            <button
              type="button"
              onClick={() => { setMethod('credit_card'); setSession(null); }}
              className={`p-3 rounded-2xl border text-center transition-all cursor-pointer flex flex-col items-center gap-1.5 ${
                method === 'credit_card'
                  ? 'border-purple-500 bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 font-bold shadow-xs'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <CreditCard className="h-5 w-5" />
              <span className="text-xs">Crédito</span>
              <span className="text-[10px] opacity-75 font-normal">1x ou Assinatura</span>
            </button>
          </div>
        </div>

        {/* Modalidade de Crédito: 1x (Mês que vai usar) vs Assinatura Recorrente Mensal */}
        {method === 'credit_card' && (
          <div className="rounded-2xl border border-purple-200 dark:border-purple-900/40 bg-purple-50/50 dark:bg-purple-950/20 p-3 space-y-2">
            <span className="text-xs font-bold text-purple-900 dark:text-purple-300">
              Opção de Cobrança no Cartão de Crédito:
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => { setBillingMode('single_month'); setSession(null); }}
                className={`px-3 py-2 rounded-xl text-xs font-semibold border text-center cursor-pointer transition-all ${
                  billingMode === 'single_month'
                    ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                1x para o mês que vai usar
              </button>

              <button
                type="button"
                onClick={() => { setBillingMode('monthly_subscription'); setSession(null); }}
                className={`px-3 py-2 rounded-xl text-xs font-semibold border text-center cursor-pointer transition-all ${
                  billingMode === 'monthly_subscription'
                    ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                Mensalidade Automática
              </button>
            </div>
            <p className="text-[11px] text-purple-700 dark:text-purple-400">
              {billingMode === 'single_month'
                ? 'Cobrança única de 1 mês. Sem renovação automática.'
                : 'Renovação automática a cada 30 dias diretamente no seu cartão de crédito.'}
            </p>
          </div>
        )}

        {/* Seletor de Gateway de Pagamento */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
            Processador de Pagamento:
          </label>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => { setProvider('mercadopago'); setSession(null); }}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold text-center cursor-pointer transition-colors ${
                provider === 'mercadopago'
                  ? 'bg-sky-500/10 border-sky-500 text-sky-700 dark:text-sky-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              Mercado Pago
            </button>
            <button
              type="button"
              onClick={() => { setProvider('paypal'); setSession(null); }}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold text-center cursor-pointer transition-colors ${
                provider === 'paypal'
                  ? 'bg-indigo-500/10 border-indigo-500 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              PayPal
            </button>
            <button
              type="button"
              onClick={() => { setProvider('stripe'); setSession(null); }}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold text-center cursor-pointer transition-colors ${
                provider === 'stripe'
                  ? 'bg-violet-500/10 border-violet-500 text-violet-700 dark:text-violet-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              Stripe
            </button>
          </div>
        </div>

        {/* Exibição da Sessão Gerada */}
        {session ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-4">
            {session.method === 'pix' && session.qrCode && (
              <div className="flex flex-col items-center space-y-3">
                {session.qrCodeBase64 && (
                  <img
                    src={`data:image/png;base64,${session.qrCodeBase64}`}
                    alt="PIX QR Code"
                    className="w-44 h-44 rounded-xl shadow-md border border-slate-200"
                  />
                )}
                <div className="w-full space-y-1.5">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    PIX Copia e Cola:
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={session.qrCode}
                      className="w-full text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-slate-700 dark:text-slate-300"
                    />
                    <button
                      type="button"
                      onClick={handleCopyPix}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0 flex items-center gap-1 cursor-pointer"
                    >
                      {copied ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copied ? 'Copiado!' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {session.checkoutUrl && (
              <div className="text-center pt-2">
                <a
                  href={session.checkoutUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md transition-colors"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>Ir para Pagamento Seguro ({session.provider.toUpperCase()})</span>
                </a>
              </div>
            )}

            <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
              {session.instructions}
            </p>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleCreateSession}
            disabled={isLoading}
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" />
                <span>Gerando Pagamento Seguro...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>
                  {method === 'pix'
                    ? 'Gerar QR Code PIX (Mês Avulso)'
                    : method === 'debit_card'
                    ? 'Pagar com Débito (Mês Avulso)'
                    : billingMode === 'monthly_subscription'
                    ? 'Iniciar Assinatura Mensal no Cartão'
                    : 'Pagar em 1x no Cartão (Mês Avulso)'}
                </span>
              </>
            )}
          </button>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
            <span>Transação Criptografada SSL 256 bits</span>
          </div>
          <span>Confirmação Instantânea</span>
        </div>
      </div>
    </div>
  );
};
