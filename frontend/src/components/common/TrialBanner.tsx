import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import {
  ClockAnimated,
  SparklesAnimated,
  ShieldCheckAnimated,
} from '../icons/animated/index.js';
import {
  CheckCircle2,
  Copy,
  Check,
  LogOut,
  ExternalLink,
  MessageCircle,
  Zap,
} from 'lucide-react';
import { HeroButton } from '../ui';
import { PixCheckoutModal } from '../billing/PixCheckoutModal';

export const TrialBanner: React.FC = () => {
  const { currentUser, logout, addToast } = useApp();
  const [timeLeftStr, setTimeLeftStr] = useState<string>('');
  const [isExpired, setIsExpired] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [showPixModal, setShowPixModal] = useState(false);
  const [copiedPix, setCopiedPix] = useState(false);

  const pixKey = 'ale.ramos.oliveira@hotmail.com';
  const ownerWhatsApp = '5521991661881';

  const isTrialUser = currentUser?.role === 'user' && Boolean(currentUser?.is_trial);
  const isBillingBlocked = currentUser?.billing_status === 'blocked' || currentUser?.billing_status === 'paused';

  useEffect(() => {
    if (!isTrialUser || !currentUser?.trial_ends_at) return;

    const calculateTime = () => {
      const endsAt = new Date(currentUser.trial_ends_at!).getTime();
      const now = Date.now();
      const diff = endsAt - now;

      if (diff <= 0 || currentUser.billing_status === 'blocked') {
        setIsExpired(true);
        setTimeLeftStr('0h 0m');
      } else {
        setIsExpired(false);
        const hours = Math.floor(diff / (1000 * 60 * 60));
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        setTimeLeftStr(`${hours}h ${minutes}m`);
      }
    };

    calculateTime();
    const interval = setInterval(calculateTime, 60000);
    return () => clearInterval(interval);
  }, [currentUser, isTrialUser]);

  if (!isTrialUser && !isBillingBlocked) return null;

  const handleCopyPix = () => {
    navigator.clipboard.writeText(pixKey);
    setCopiedPix(true);
    addToast({
      type: 'success',
      title: 'PIX Copiado',
      message: 'Chave PIX copiada para a área de transferência!',
    });
    setTimeout(() => setCopiedPix(false), 2500);
  };

  const whatsappMessage = encodeURIComponent(
    `Olá! Estive testando o NexusMeta AI no período de 48 horas e gostaria de efetuar o pagamento para liberar minha conta de Administrador definitivo!`
  );
  const whatsappUrl = `https://wa.me/${ownerWhatsApp}?text=${whatsappMessage}`;

  return (
    <>
      {/* Banner Superior Fixo quando o Trial está ativo ou a assinatura está pausada */}
      {!isExpired && !isBillingBlocked && (
        <div className="w-full bg-[var(--bg-surface-elevated)] border-b border-[var(--border-subtle)] px-3.5 sm:px-5 py-2.5 sm:py-3 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/25">
              <ClockAnimated size={16} className="text-[var(--accent)]" />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-[var(--text-primary)]">
                Período de Teste Gratuito (48 Horas):
              </span>
              <span className="font-mono font-bold text-[var(--accent)] bg-[var(--accent)]/10 px-2.5 py-0.5 rounded-md border border-[var(--accent)]/30">
                Restam {timeLeftStr}
              </span>
              <span className="hidden lg:inline text-[var(--text-secondary)]">
                &bull; Limite de segurança: 50 envios/dia. Ative a licença para disparos ilimitados.
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPixModal(true)}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-sm transition-all active:scale-95 cursor-pointer"
            >
              <Zap className="h-4 w-4" />
              <span>Ativar Admin via PIX Instantâneo</span>
            </button>
          </div>
        </div>
      )}

      {/* Modal Bloqueador quando o teste expira ou a assinatura fica inadimplente */}
      {(isExpired || isBillingBlocked) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xl animate-fade-in">
          <div className="w-full max-w-lg rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-7 sm:p-9 shadow-2xl text-center space-y-6">
            {/* Ícone Hexagonal no Tema do Usuário */}
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--accent)]/15 border border-[var(--accent)]/30 text-[var(--accent)] shadow-md">
              <ClockAnimated size={32} className="text-[var(--accent)]" />
            </div>

            <div className="space-y-2">
              <h2 className="text-xl sm:text-2xl font-extrabold text-[var(--text-primary)] tracking-tight">
                {isBillingBlocked && !isTrialUser ? 'Sua assinatura está bloqueada' : 'Seu teste de 48 horas encerrou'}
              </h2>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed max-w-md mx-auto">
                {isBillingBlocked && !isTrialUser
                  ? 'Identificamos uma pendência financeira. Efetue o pagamento abaixo para reativar todos os recursos.'
                  : 'Esperamos que tenha comprovado a eficiência do NexusMeta AI! Sua conta foi temporariamente pausada após o período de degustação.'}
              </p>
            </div>

            {/* Caixa de Benefícios ao Ativar */}
            <div className="p-4 rounded-2xl bg-[var(--bg-surface-recessed)] border border-[var(--border-subtle)] text-left space-y-3 text-xs text-[var(--text-primary)]">
              <p className="font-bold text-[var(--accent)] flex items-center gap-2 uppercase text-[11px] tracking-wider">
                <CheckCircle2 className="h-4 w-4 text-[var(--accent)]" />
                <span>O que você desbloqueia no Plano Admin:</span>
              </p>
              <ul className="space-y-2 text-[var(--text-secondary)]">
                <li className="flex items-center gap-2.5">
                  <span className="h-2 w-2 rounded-full bg-[var(--accent)] shrink-0" />
                  <span>Acesso ilimitado e contínuo sem expiração de tempo</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="h-2 w-2 rounded-full bg-[var(--accent)] shrink-0" />
                  <span>Envios e disparos ilimitados para WhatsApp (sem limite de 50/dia)</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="h-2 w-2 rounded-full bg-[var(--accent)] shrink-0" />
                  <span>Automação Meta Graph v27.0 (Instagram & Facebook)</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="h-2 w-2 rounded-full bg-[var(--accent)] shrink-0" />
                  <span>Auditoria e redação anti-bloqueio com IA</span>
                </li>
              </ul>
            </div>

            {/* Ações de Pagamento e Contato */}
            <div className="space-y-3 pt-2">
              <button
                type="button"
                onClick={() => setShowPixModal(true)}
                className="w-full flex items-center justify-center gap-2 h-12 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-md transition-all hover:scale-[1.01] active:scale-[0.98] cursor-pointer"
              >
                <Zap className="h-5 w-5" />
                <span>Pagar via PIX com Liberação Imediata</span>
              </button>

              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-center gap-2 h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] text-xs font-semibold transition-colors"
              >
                <MessageCircle className="h-4 w-4 text-emerald-500" />
                <span>Falar com o Suporte no WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={logout}
                className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-primary)] flex items-center justify-center gap-1.5 mx-auto pt-2 cursor-pointer transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Desconectar e Voltar ao Início</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Checkout PIX Integrado */}
      <PixCheckoutModal
        isOpen={showPixModal}
        onClose={() => setShowPixModal(false)}
        planName={currentUser?.plan_name || 'Licença Oficial NexusMeta AI Admin'}
        planValue={currentUser?.plan_value ? Number(currentUser.plan_value) : 97.00}
      />
    </>
  );
};
