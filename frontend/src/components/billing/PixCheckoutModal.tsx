import React, { useState, useEffect } from 'react';
import {
  QrCode,
  Copy,
  Check,
  ExternalLink,
  ShieldCheck,
  Sparkles,
  RefreshCw,
  X,
  Zap,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { api } from '../../services/api';
import { useApp } from '../../context/AppContext';
import { HeroButton, HeroAlert, HeroChip } from '../ui';
import { PaymentQrCodeDisclosure } from '../ui/HeroUIExamples';

interface PixCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  planName?: string;
  planValue?: number;
}

export const PixCheckoutModal: React.FC<PixCheckoutModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  planName = 'Licença Oficial NexusMeta AI Admin',
  planValue = 97.00,
}) => {
  const { currentUser, addToast } = useApp();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paymentData, setPaymentData] = useState<{
    paymentId: string;
    qrCode: string;
    qrCodeBase64: string;
    ticketUrl?: string;
    amount: number;
    expiresAt?: string;
  } | null>(null);

  const [copied, setCopied] = useState(false);
  const [isApproved, setIsApproved] = useState(false);

  // Inicia a geração do PIX ao abrir o modal
  useEffect(() => {
    if (isOpen) {
      setIsApproved(false);
      setError(null);
      generatePix();
    } else {
      setPaymentData(null);
    }
  }, [isOpen]);

  const generatePix = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.createPixPayment({
        planName,
        planValue,
      });
      if (res && res.paymentId) {
        setPaymentData({
          paymentId: res.paymentId,
          qrCode: res.qrCode,
          qrCodeBase64: res.qrCodeBase64,
          ticketUrl: res.ticketUrl,
          amount: res.amount,
          expiresAt: res.expiresAt,
        });
      } else {
        setError('Não foi possível gerar a cobrança PIX no momento.');
      }
    } catch (err: any) {
      setError(err.message || 'Falha ao conectar ao gateway Mercado Pago.');
    } finally {
      setLoading(false);
    }
  };

  // Polling automático de status do pagamento a cada 3.5 segundos
  useEffect(() => {
    if (!paymentData?.paymentId || isApproved || !isOpen) return;

    const interval = setInterval(async () => {
      try {
        const res = await api.getPixPaymentStatus(paymentData.paymentId);
        if (res.approved) {
          setIsApproved(true);
          clearInterval(interval);
          addToast({
            type: 'success',
            title: 'Pagamento Confirmado!',
            message: 'Sua conta foi promovida a Admin com sucesso! Todos os recursos foram liberados.',
          });
          if (onSuccess) {
            onSuccess();
          }
          // Recarrega a página após 2 segundos para renovar todas as permissões e dados
          setTimeout(() => {
            window.location.reload();
          }, 2200);
        }
      } catch {
        // Ignora erros temporários de rede no polling
      }
    }, 3500);

    return () => clearInterval(interval);
  }, [paymentData?.paymentId, isApproved, isOpen, onSuccess, addToast]);

  const handleCopyCode = () => {
    if (paymentData?.qrCode) {
      navigator.clipboard.writeText(paymentData.qrCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
      addToast({
        type: 'info',
        title: 'Código Copiado',
        message: 'Código PIX Copia e Cola copiado para a área de transferência.',
      });
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-lg rounded-2xl border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#141620] p-6 sm:p-7 shadow-2xl relative overflow-hidden text-slate-900 dark:text-slate-100">
        {/* Botão Fechar */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Título & Cabeçalho */}
        <div className="flex items-center gap-3 pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 shadow-xs">
            <Zap className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold tracking-tight">
              {isApproved ? 'Assinatura Ativada com Sucesso!' : 'Ativação Instantânea via PIX'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isApproved ? 'Você agora é Administrador Oficial' : 'Mercado Pago • Baixa e Liberação Automática em 10 segundos'}
            </p>
          </div>
        </div>

        {/* ESTADO 1: SUCESSO / APROVADO */}
        {isApproved ? (
          <div className="py-8 text-center space-y-4 animate-in zoom-in-95 duration-300">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-500 shadow-lg">
              <CheckCircle2 className="h-10 w-10 animate-bounce" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Parabéns! Pagamento Confirmado
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
                Sua conta foi promovida para <strong>Admin Ilimitado</strong>. O limite diário de testes foi removido e todas as ferramentas de IA estão desbloqueadas.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-medium">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              <span>Atualizando seu painel...</span>
            </div>
          </div>
        ) : (
          /* ESTADO 2: AGUARDANDO PAGAMENTO */
          <div className="mt-5 space-y-4">
            {error && (
              <HeroAlert variant="danger" title="Erro no Pagamento">
                {error}
              </HeroAlert>
            )}

            {/* Resumo do Plano */}
            <div className="p-3.5 rounded-xl border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.02] flex items-center justify-between text-xs">
              <div>
                <span className="font-semibold block text-slate-800 dark:text-slate-200">
                  {planName}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Disparos ilimitados &bull; IA Anti-Ban &bull; Multi-Contas
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-400 block uppercase tracking-wider font-semibold">Valor</span>
                <span className="text-base font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                  R$ {Number(planValue).toFixed(2).replace('.', ',')}
                </span>
              </div>
            </div>

            {loading ? (
              <div className="py-12 text-center space-y-3">
                <RefreshCw className="h-8 w-8 animate-spin mx-auto text-[var(--accent)]" />
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  Gerando QR Code PIX exclusivo no Mercado Pago...
                </p>
              </div>
            ) : paymentData ? (
              <div className="space-y-4">
                {/* HeroUI QR Code com Disclosure retrátil moderno */}
                <PaymentQrCodeDisclosure
                  qrCodeBase64={paymentData.qrCodeBase64}
                  qrCodeText={paymentData.qrCode}
                  amount={paymentData.amount}
                  onCopy={handleCopyCode}
                />

                {/* Código Copia e Cola */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Código PIX Copia e Cola:
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={paymentData.qrCode}
                      className="w-full h-10 px-3 rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-black/[0.02] dark:bg-white/[0.03] text-xs font-mono text-slate-700 dark:text-slate-300 truncate focus:outline-none"
                    />
                    <HeroButton
                      variant={copied ? 'secondary' : 'primary'}
                      size="md"
                      onClick={handleCopyCode}
                      className="shrink-0 gap-1.5"
                    >
                      {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
                      <span>{copied ? 'Copiado!' : 'Copiar'}</span>
                    </HeroButton>
                  </div>
                </div>

                {/* Indicador de Espera */}
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <RefreshCw className="h-4 w-4 animate-spin text-emerald-500 shrink-0" />
                    <span>Aguardando confirmação bancária em tempo real...</span>
                  </div>
                  {paymentData.ticketUrl && (
                    <a
                      href={paymentData.ticketUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-semibold underline flex items-center gap-1 hover:opacity-80"
                    >
                      <span>Abrir Fatura</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            ) : null}

            {/* Rodapé Seguro */}
            <div className="pt-2 text-center text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              <span>Transação Criptografada &bull; Processada por Mercado Pago S.A.</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
