import { useEffect, useState } from 'react';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedDialog } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax, type IconsaxName } from '@/components/icons/AnimatedIconsax';
import {
  triggerInstallPrompt,
  usePwaInstallState,
  type ClientPlatform,
} from '@/services/pwa';

interface PwaInstallModalProps {
  open: boolean;
  onClose: () => void;
  brandName?: string;
}

const PLATFORM_TABS: Array<{ id: ClientPlatform; label: string; icon: IconsaxName }> = [
  { id: 'android', label: 'Celular Android', icon: 'mobile' },
  { id: 'ios', label: 'iPhone / iPad (iOS)', icon: 'mobileProg' },
  { id: 'desktop', label: 'PC / Notebook', icon: 'cpuSetting' },
];

export function PwaInstallModal({ open, onClose, brandName }: PwaInstallModalProps) {
  const pwa = usePwaInstallState();
  const [selectedGuide, setSelectedGuide] = useState<ClientPlatform>(pwa.platform);
  const [installMessage, setInstallMessage] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectedGuide(pwa.platform);
      setInstallMessage(null);
    }
  }, [open, pwa.platform]);

  const handleOneClickInstall = async () => {
    setInstalling(true);
    setInstallMessage(null);
    try {
      const outcome = await triggerInstallPrompt();
      if (outcome === 'accepted') {
        setInstallMessage('Aplicativo instalado! Agora ele aparecerá na tela inicial / área de trabalho.');
      } else if (outcome === 'dismissed') {
        setInstallMessage('Instalação cancelada. Você pode clicar novamente quando quiser.');
      } else {
        setInstallMessage(
          'Seu navegador ainda não liberou o botão direto. Siga o passo a passo abaixo para instalar manualmente em 15 segundos.'
        );
      }
    } finally {
      setInstalling(false);
    }
  };

  const appTitle = (brandName || '').trim() || 'NexusWA';

  return (
    <AnimatedDialog
      open={open}
      onClose={onClose}
      title={`Instalar ${appTitle} como Aplicativo (Celular e PC)`}
      subtitle="Transforme o painel web em aplicativo standalone sem barras do navegador, com ícone na tela inicial e atalhos rápidos"
      size="lg"
    >
      <div className="space-y-5 text-xs">
        {/* Status Banner */}
        <div className="p-4 rounded-2xl bg-[var(--surface-secondary)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <img
              src="/icons/icon-192.png"
              alt={appTitle}
              className="w-11 h-11 rounded-xl border border-[var(--border)] bg-[var(--background)] p-1 shrink-0 object-contain"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-sm text-[var(--foreground)]">{appTitle} WebApp (PWA)</span>
                {pwa.isStandalone ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/35">
                    Rodando como Aplicativo
                  </span>
                ) : pwa.isInstalled ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/35">
                    App Instalado
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 text-sky-400 border border-sky-500/35">
                    Pronto para Instalar
                  </span>
                )}
                {pwa.swRegistered && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--surface)] text-[var(--muted)] border border-[var(--border)]">
                    Service Worker Ativo
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
                Funciona direto do navegador como aplicativo nativo em janela própria (Android, iPhone, Windows, macOS e Linux), sem precisar baixar loja de aplicativos.
              </p>
            </div>
          </div>

          {!pwa.isStandalone && (
            <RippleButton
              type="button"
              onClick={handleOneClickInstall}
              disabled={installing}
              className="px-4 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] font-bold text-xs flex items-center gap-2 shrink-0 cursor-pointer"
            >
              <AnimatedIconsax name={pwa.canInstallPrompt ? 'download' : 'mobile'} size={16} />
              <span>
                {installing
                  ? 'Abrindo instalador...'
                  : pwa.canInstallPrompt
                  ? 'Instalar Agora em 1 Clique'
                  : 'Tentar Instalação Direta'}
              </span>
            </RippleButton>
          )}
        </div>

        {installMessage && (
          <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-300 text-xs flex items-start gap-2">
            <AnimatedIconsax name="tickCircle" size={16} className="shrink-0 mt-0.5" />
            <span>{installMessage}</span>
          </div>
        )}

        {/* Guia por Plataforma */}
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {PLATFORM_TABS.map((tab) => {
              const active = selectedGuide === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedGuide(tab.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition flex items-center gap-2 cursor-pointer ${
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                      : 'bg-[var(--surface-secondary)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <AnimatedIconsax name={tab.icon} size={15} />
                  <span>{tab.label}</span>
                  {pwa.platform === tab.id && (
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-black/20">
                      Seu dispositivo
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {selectedGuide === 'android' && (
            <div className="p-4 rounded-2xl bg-[var(--surface-secondary)]/70 border border-[var(--border)] space-y-3">
              <div className="font-bold text-sm text-[var(--foreground)] flex items-center gap-2">
                <AnimatedIconsax name="mobile" size={17} className="text-emerald-400" />
                <span>Como transformar em Aplicativo no Android (Chrome / Edge / Samsung Internet)</span>
              </div>
              <ol className="space-y-2 text-[var(--muted)] leading-relaxed list-decimal list-inside">
                <li>
                  <strong className="text-[var(--foreground)]">Via botão direto:</strong> Se o botão{' '}
                  <em>"Instalar Agora em 1 Clique"</em> aparecer acima, toque nele e confirme em{' '}
                  <strong className="text-[var(--foreground)]">Instalar</strong>.
                </li>
                <li>
                  <strong className="text-[var(--foreground)]">Pelo menu do Chrome:</strong> Toque nos{' '}
                  <strong className="text-[var(--foreground)]">3 pontinhos</strong> no canto superior direito do navegador e selecione{' '}
                  <strong className="text-[var(--foreground)]">"Instalar aplicativo"</strong> ou{' '}
                  <strong className="text-[var(--foreground)]">"Adicionar à tela inicial"</strong>.
                </li>
                <li>
                  <strong className="text-[var(--foreground)]">WebAPK Nativo:</strong> Em alguns segundos o Android cria o app completo do {appTitle} na gaveta de aplicativos, abrindo em tela cheia e mantendo sua sessão salva.
                </li>
              </ol>
            </div>
          )}

          {selectedGuide === 'ios' && (
            <div className="p-4 rounded-2xl bg-[var(--surface-secondary)]/70 border border-[var(--border)] space-y-3">
              <div className="font-bold text-sm text-[var(--foreground)] flex items-center gap-2">
                <AnimatedIconsax name="mobileProg" size={17} className="text-sky-400" />
                <span>Como instalar no iPhone / iPad (Safari — obrigatório usar o Safari no iOS)</span>
              </div>
              <ol className="space-y-2 text-[var(--muted)] leading-relaxed list-decimal list-inside">
                <li>
                  Abra este endereço do {appTitle} diretamente no navegador{' '}
                  <strong className="text-[var(--foreground)]">Safari</strong> (o iOS permite instalação de WebApps apenas via Safari).
                </li>
                <li>
                  Toque no botão <strong className="text-[var(--foreground)]">Compartilhar</strong> (ícone quadrado com seta apontando para cima na barra inferior).
                </li>
                <li>
                  Role a lista e toque em{' '}
                  <strong className="text-[var(--foreground)]">"Adicionar à Tela de Início"</strong> (Add to Home Screen).
                </li>
                <li>
                  Confirme tocando em <strong className="text-[var(--foreground)]">"Adicionar"</strong> no canto superior direito. O app abre sem barra de URL do Safari!
                </li>
              </ol>
            </div>
          )}

          {selectedGuide === 'desktop' && (
            <div className="p-4 rounded-2xl bg-[var(--surface-secondary)]/70 border border-[var(--border)] space-y-3">
              <div className="font-bold text-sm text-[var(--foreground)] flex items-center gap-2">
                <AnimatedIconsax name="cpuSetting" size={17} className="text-violet-400" />
                <span>Como instalar no Computador / Notebook (Chrome, Edge ou Brave)</span>
              </div>
              <ol className="space-y-2 text-[var(--muted)] leading-relaxed list-decimal list-inside">
                <li>
                  Clique em <strong className="text-[var(--foreground)]">"Instalar Agora em 1 Clique"</strong> acima, OU clique no ícone de monitor/app no canto direito da barra de endereços do navegador.
                </li>
                <li>
                  Caso não apareça na barra, abra o menu <strong className="text-[var(--foreground)]">(⋮ ou ⋯)</strong> &rarr;{' '}
                  <strong className="text-[var(--foreground)]">Transmitir, salvar e compartilhar</strong> (Chrome) /{' '}
                  <strong className="text-[var(--foreground)]">Aplicativos</strong> (Edge) &rarr;{' '}
                  <strong className="text-[var(--foreground)]">"Instalar {appTitle}"</strong>.
                </li>
                <li>
                  Você poderá fixar o {appTitle} na Barra de Tarefas do Windows, no Dock do macOS ou abrir diretamente em janela independente com atalhos de clique direito no ícone.
                </li>
              </ol>
            </div>
          )}
        </div>

        {/* Vantagens */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-1">
            <div className="font-bold text-[var(--foreground)] flex items-center gap-1.5">
              <AnimatedIconsax name="flash" size={14} className="text-emerald-400" />
              <span>Janela Dedicada</span>
            </div>
            <p className="text-[11px] text-[var(--muted)] leading-relaxed">
              Abre separado das abas comuns, sem distrações e com carregamento instantâneo do shell visual em cache.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-1">
            <div className="font-bold text-[var(--foreground)] flex items-center gap-1.5">
              <AnimatedIconsax name="shieldTick" size={14} className="text-sky-400" />
              <span>Segurança & HTTPS</span>
            </div>
            <p className="text-[11px] text-[var(--muted)] leading-relaxed">
              Requisições da API e streams SSE jamais ficam em cache antigo — você sempre vê dados reais e seguros do servidor.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-1">
            <div className="font-bold text-[var(--foreground)] flex items-center gap-1.5">
              <AnimatedIconsax name="star" size={14} className="text-amber-400" />
              <span>Atalhos no Ícone</span>
            </div>
            <p className="text-[11px] text-[var(--muted)] leading-relaxed">
              Segure o ícone do app no celular (ou botão direito no PC) para pular direto para Chips, Grupos, Moderação ou FAQ.
            </p>
          </div>
        </div>
      </div>
    </AnimatedDialog>
  );
}
