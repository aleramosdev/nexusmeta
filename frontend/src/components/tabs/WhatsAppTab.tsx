import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { api } from '../../services/api';
import { StepGuide } from '../common/StepGuide';
import {
  HeroCard,
  HeroCardHeader,
  HeroCardTitle,
  HeroCardDescription,
  HeroCardContent,
  HeroButton,
  HeroChip,
  HeroAlert,
} from '../ui';
import {
  Mobile,
  ScanBarcode,
  Refresh,
  LogoutCurve,
  ShieldTick,
  TickCircle,
  Lock,
  Flash,
  SecuritySafe,
  Activity,
} from 'iconsax-react';

export const WhatsAppTab: React.FC = () => {
  const { waStatus, refreshWhatsApp, refreshTargets, refreshGroupAdmin, addToast, showConfirm } = useApp();
  const [isSyncing, setIsSyncing] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);

  const isConnected = waStatus?.status === 'connected';

  // Polling ativo a cada 2s enquanto estiver nesta aba
  useEffect(() => {
    refreshWhatsApp();
    const interval = setInterval(() => {
      refreshWhatsApp();
    }, 2000);
    return () => clearInterval(interval);
  }, [refreshWhatsApp]);

  const handleConnect = async () => {
    setIsConnecting(true);
    try {
      await api.connectWhatsApp();
      addToast({
        type: 'info',
        title: 'Gerando QR Code',
        message: 'Aguarde alguns segundos enquanto geramos seu QR Code...',
      });
      await refreshWhatsApp();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Falha', message: err.message });
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    showConfirm({
      title: 'Desconectar WhatsApp',
      message: 'Tem certeza que deseja encerrar a sessão deste aparelho? Para voltar a enviar mensagens, será necessário escanear um novo QR Code.',
      isDanger: true,
      confirmLabel: 'Desconectar',
      onConfirm: async () => {
        setIsDisconnecting(true);
        try {
          await api.disconnectWhatsApp();
          addToast({
            type: 'info',
            title: 'Sessão Encerrada',
            message: 'A sessão do WhatsApp foi desconectada com sucesso.',
          });
          await refreshWhatsApp();
        } catch (err: any) {
          addToast({ type: 'error', title: 'Erro', message: err.message });
        } finally {
          setIsDisconnecting(false);
        }
      },
    });
  };

  const handleSyncGroups = async () => {
    setIsSyncing(true);
    try {
      const res = await api.syncGroups();
      if (res.success) {
        addToast({
          type: 'success',
          title: 'Sincronização Concluída',
          message: `${res.count} grupos carregados com sucesso do seu aparelho!`,
        });
        await refreshTargets();
        await refreshGroupAdmin();
      }
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro de Sincronização', message: err.message });
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header com Status do Pareamento */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
            <span>Conectar WhatsApp</span>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                isConnected
                  ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                  : 'border-rose-500/25 bg-rose-500/10 text-rose-800 dark:text-rose-300'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isConnected ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.8)]' : 'bg-rose-500'
                }`}
              />
              {isConnected ? 'Aparelho Conectado' : 'Aguardando Leitura'}
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Conexão direta e segura com o WhatsApp do seu celular através do QR Code.
          </p>
        </div>

        {isConnected && (
          <div className="flex items-center gap-2">
            <HeroButton
              variant="secondary"
              size="md"
              onClick={handleSyncGroups}
              isLoading={isSyncing}
              className="gap-2 group"
            >
              <Refresh size="16" variant="Bulk" className={`iconsax-animated ${isSyncing ? 'animate-spin' : 'group-hover:rotate-45 transition-transform'}`} />
              <span>Sincronizar Grupos</span>
            </HeroButton>

            <HeroButton
              variant="danger"
              size="md"
              onClick={handleDisconnect}
              isLoading={isDisconnecting}
              className="gap-2 group"
            >
              <LogoutCurve size="16" variant="Linear" className="iconsax-animated group-hover:translate-x-0.5 transition-transform" />
              <span>Desconectar</span>
            </HeroButton>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Painel Principal de Conexão (2 Colunas) */}
        <HeroCard className="lg:col-span-2">
          <HeroCardHeader className="border-b border-black/[0.05] dark:border-white/[0.06] pb-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <Mobile size="20" variant="Bulk" className="iconsax-animated animate-icon-pulse text-emerald-500" />
                </div>
                <div>
                  <HeroCardTitle className="text-sm sm:text-base">
                    Leitor de QR Code do WhatsApp
                  </HeroCardTitle>
                  <HeroCardDescription>
                    Igual ao WhatsApp Web &bull; Rápido, direto e sem complicação
                  </HeroCardDescription>
                </div>
              </div>

              <HeroChip variant={isConnected ? 'success' : 'neutral'} size="sm">
                {isConnected ? 'Conectado' : 'Desconectado'}
              </HeroChip>
            </div>
          </HeroCardHeader>

          <HeroCardContent className="pt-5">
            {waStatus?.error && (
              <div className="mb-4">
                <HeroAlert variant="danger" title="Status da Conexão">
                  {waStatus.error}
                </HeroAlert>
              </div>
            )}

            {isConnected ? (
              /* Estado: Aparelho Conectado */
              <div className="space-y-6">
                <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-5 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    <TickCircle size="24" variant="Bulk" className="iconsax-animated text-emerald-500" />
                  </div>
                  <div className="flex-1">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Dispositivo autenticado com sucesso
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      Sua conta está vinculada e pronta para monitorar mensagens, aplicar regras de segurança e disparar campanhas agendadas.
                    </p>

                    <div className="mt-3.5 flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-lg bg-black/[0.05] dark:bg-white/[0.08] px-2.5 py-1 font-medium text-slate-800 dark:text-slate-200">
                        Nome: <strong className="font-semibold">{waStatus?.userName || 'Usuário'}</strong>
                      </span>
                      {waStatus?.userPhone && (
                        <span className="rounded-lg bg-black/[0.05] dark:bg-white/[0.08] px-2.5 py-1 font-mono text-[var(--accent)] font-semibold">
                          +{waStatus.userPhone}
                        </span>
                      )}
                      <span className="rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[11px] font-semibold">
                        Multi-Device Ativo
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <HeroButton
                    variant="primary"
                    size="md"
                    onClick={handleSyncGroups}
                    isLoading={isSyncing}
                    className="gap-2 group"
                  >
                    <Refresh size="16" variant="Bulk" className={`iconsax-animated ${isSyncing ? 'animate-spin' : 'group-hover:rotate-45 transition-transform'}`} />
                    <span>{isSyncing ? 'Sincronizando grupos...' : 'Sincronizar Meus Grupos Agora'}</span>
                  </HeroButton>

                  <HeroButton
                    variant="secondary"
                    size="md"
                    onClick={handleDisconnect}
                    isLoading={isDisconnecting}
                    className="gap-2 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 hover:border-rose-500/20 group"
                  >
                    <LogoutCurve size="16" variant="Linear" className="iconsax-animated group-hover:translate-x-0.5 transition-transform" />
                    <span>Desconectar Sessão</span>
                  </HeroButton>
                </div>
              </div>
            ) : waStatus?.qrCodeDataUrl ? (
              /* Estado: QR Code Disponível para Escaneamento */
              <div className="flex flex-col items-center justify-center py-6 text-center space-y-4">
                {/* Quadro Apple para o QR Code com Cantoneiras */}
                <div className="relative p-4 rounded-2xl bg-white shadow-xl border border-black/10">
                  <img
                    src={waStatus.qrCodeDataUrl}
                    alt="QR Code de Pareamento WhatsApp"
                    className="h-60 w-60 object-contain rounded-lg"
                  />
                  <div className="absolute top-2 left-2 w-4 h-4 border-t-2 border-l-2 border-emerald-500 rounded-tl-sm" />
                  <div className="absolute top-2 right-2 w-4 h-4 border-t-2 border-r-2 border-emerald-500 rounded-tr-sm" />
                  <div className="absolute bottom-2 left-2 w-4 h-4 border-b-2 border-l-2 border-emerald-500 rounded-bl-sm" />
                  <div className="absolute bottom-2 right-2 w-4 h-4 border-b-2 border-r-2 border-emerald-500 rounded-br-sm" />
                </div>

                <div className="space-y-1">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Aponte a câmera do WhatsApp para o QR Code
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                    No celular, abra o WhatsApp &gt; Configurações (ou três pontos) &gt; Aparelhos Conectados &gt; Conectar um Aparelho.
                  </p>
                </div>

                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Aguardando leitura do código pelo aparelho...</span>
                </div>

                <div className="pt-2">
                  <HeroButton
                    variant="secondary"
                    size="sm"
                    onClick={async () => {
                      setIsConnecting(true);
                      try {
                        await api.disconnectWhatsApp();
                        await api.connectWhatsApp();
                        await refreshWhatsApp();
                        addToast({ type: 'info', title: 'Novo QR Code', message: 'Gerando novo código limpo...' });
                      } catch (e: any) {
                        addToast({ type: 'error', title: 'Erro', message: e.message });
                      } finally {
                        setIsConnecting(false);
                      }
                    }}
                    isLoading={isConnecting}
                    className="gap-2 text-xs"
                  >
                    <Refresh size="14" variant="Bulk" className={isConnecting ? 'animate-spin' : ''} />
                    <span>Regenerar QR Code</span>
                  </HeroButton>
                </div>
              </div>
            ) : waStatus?.status === 'connecting' || isConnecting ? (
              /* Estado: Conectando / Gerando QR Code */
              <div className="flex flex-col items-center justify-center py-12 text-center space-y-4">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
                  <Refresh size="28" variant="Bulk" className="animate-spin text-cyan-500" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Inicializando Socket e Gerando QR Code...
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                    Aguarde alguns instantes enquanto o canal seguro é estabelecido com os servidores do WhatsApp.
                  </p>
                </div>
              </div>
            ) : (
              /* Estado: Desconectado sem QR Code */
              <div className="flex flex-col items-center justify-center py-12 text-center space-y-4">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] text-slate-400">
                  <ScanBarcode size="28" variant="Bulk" className="iconsax-animated" />
                </div>

                <div className="space-y-1">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Nenhum WhatsApp Conectado no Momento
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                    Clique no botão abaixo para gerar o QR Code de conexão. Depois é só apontar a câmera do seu celular.
                  </p>
                </div>

                <HeroButton
                  variant="primary"
                  size="lg"
                  onClick={handleConnect}
                  isLoading={isConnecting}
                  className="gap-2 shadow-md group"
                >
                  <Flash size="18" variant="Bulk" className="iconsax-animated animate-icon-pulse" />
                  <span>{isConnecting ? 'Gerando QR Code...' : 'Gerar QR Code de Conexão'}</span>
                </HeroButton>
              </div>
            )}
          </HeroCardContent>
        </HeroCard>

        {/* Card Lateral: Segurança & Criptografia Signal */}
        <HeroCard>
          <HeroCardHeader className="border-b border-black/[0.05] dark:border-white/[0.06] pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
                <Lock className="h-4 w-4" />
              </div>
              <div>
                <HeroCardTitle className="text-sm">Segurança &amp; Chaves</HeroCardTitle>
                <HeroCardDescription>Isolamento e protocolo Signal</HeroCardDescription>
              </div>
            </div>
          </HeroCardHeader>

          <HeroCardContent className="pt-3.5 space-y-3 text-xs">
            <div className="rounded-xl border border-black/[0.05] dark:border-white/[0.06] bg-black/[0.02] dark:bg-white/[0.03] p-3 space-y-1">
              <strong className="block text-slate-900 dark:text-slate-100 font-semibold">
                Criptografia Ponta a Ponta
              </strong>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                O protocolo Signal original do WhatsApp é mantido 100% íntegro. O tráfego não passa por servidores intermediários.
              </p>
            </div>

            <div className="rounded-xl border border-black/[0.05] dark:border-white/[0.06] bg-black/[0.02] dark:bg-white/[0.03] p-3 space-y-1">
              <strong className="block text-slate-900 dark:text-slate-100 font-semibold">
                Zero Armazenamento Externo
              </strong>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Seus tokens e dados de sessão residem unicamente nesta máquina na pasta criptografada local.
              </p>
            </div>

            <div className="rounded-xl border border-black/[0.05] dark:border-white/[0.06] bg-black/[0.02] dark:bg-white/[0.03] p-3 space-y-1">
              <strong className="block text-slate-900 dark:text-slate-100 font-semibold">
                Keepalive &amp; Heartbeat Ativo
              </strong>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Manutenção automática da conexão para evitar timeouts e deslogamentos intempestivos.
              </p>
            </div>
          </HeroCardContent>
        </HeroCard>
      </div>

      {/* Guia Didático Opcional de Pareamento */}
      <StepGuide
        title="Passo a Passo: Como Parear seu Aparelho"
        subtitle="Siga as instruções oficiais do WhatsApp Web Multi-Device"
        steps={[
          {
            number: 1,
            title: 'Abra o WhatsApp no Celular',
            description: 'Toque no menu (três pontos no Android) ou em Configurações (no iPhone).',
          },
          {
            number: 2,
            title: 'Aparelhos Conectados',
            description: 'Selecione "Aparelhos Conectados" e depois toque em "Conectar um Aparelho".',
          },
          {
            number: 3,
            title: 'Aponte a Câmera',
            description: 'Escaneie o QR Code exibido nesta tela. A sessão sincronizará seus grupos com segurança.',
          },
        ]}
        tip="Segurança Total: O pareamento utiliza chaves criptográficas locais. Seus dados nunca saem deste servidor."
      />
    </div>
  );
};
