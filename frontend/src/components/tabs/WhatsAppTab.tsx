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
import { QrCode, KeyRound, Copy, Check, Smartphone } from 'lucide-react';

export const WhatsAppTab: React.FC = () => {
  const { waStatus, refreshWhatsApp, refreshTargets, refreshGroupAdmin, addToast, showConfirm } = useApp();
  const [isSyncing, setIsSyncing] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [pairingMethod, setPairingMethod] = useState<'qr' | 'code'>('qr');
  const [pairingPhone, setPairingPhone] = useState('');
  const [isRequestingCode, setIsRequestingCode] = useState(false);
  const [generatedCode, setGeneratedCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const isConnected = waStatus?.status === 'connected';

  // Polling ativo a cada 1.5s enquanto estiver nesta aba
  useEffect(() => {
    refreshWhatsApp();
    const interval = setInterval(() => {
      refreshWhatsApp();
    }, 1500);
    return () => clearInterval(interval);
  }, [refreshWhatsApp]);

  const handleConnect = async (forceFresh = true) => {
    setIsConnecting(true);
    setGeneratedCode(null);
    try {
      await api.connectWhatsApp(forceFresh);
      addToast({
        type: 'info',
        title: forceFresh ? 'Novo QR Code' : 'Gerando QR Code',
        message: 'Aguarde alguns segundos enquanto geramos seu QR Code limpo...',
      });
      await refreshWhatsApp();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Falha', message: err.message });
    } finally {
      setIsConnecting(false);
    }
  };

  const handleRequestPairingCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = pairingPhone.replace(/\D/g, '');
    if (clean.length < 10) {
      addToast({
        type: 'warn',
        title: 'Número Inválido',
        message: 'Digite o número completo com DDI e DDD (ex: 5511999998888).',
      });
      return;
    }
    setIsRequestingCode(true);
    setGeneratedCode(null);
    try {
      addToast({
        type: 'info',
        title: 'Gerando Código...',
        message: 'Solicitando código de pareamento seguro ao WhatsApp...',
      });
      const res = await api.requestPairingCode(clean);
      if (res.success && res.pairingCode) {
        setGeneratedCode(res.pairingCode);
        addToast({
          type: 'success',
          title: 'Código Gerado!',
          message: `Código: ${res.pairingCode}. Digite no WhatsApp do seu celular.`,
        });
        await refreshWhatsApp();
      }
    } catch (err: any) {
      addToast({ type: 'error', title: 'Falha ao Gerar Código', message: err.message });
    } finally {
      setIsRequestingCode(false);
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code.replace('-', ''));
    setCopiedCode(true);
    addToast({ type: 'success', title: 'Código Copiado', message: 'Código copiado para a área de transferência!' });
    setTimeout(() => setCopiedCode(false), 3000);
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
            ) : (
              /* Estado: Não conectado (Apresenta opções: QR Code OU Código de Conexão de 8 dígitos) */
              <div className="space-y-6 py-2">
                {/* Switcher entre QR Code e Código de Pareamento */}
                <div className="flex items-center justify-center">
                  <div className="inline-flex p-1 bg-black/[0.04] dark:bg-white/[0.06] rounded-xl border border-black/5 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => setPairingMethod('qr')}
                      className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
                        pairingMethod === 'qr'
                          ? 'bg-white dark:bg-zinc-800 text-emerald-600 dark:text-emerald-400 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <QrCode className="w-4 h-4" />
                      <span>Escanear QR Code</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPairingMethod('code')}
                      className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
                        pairingMethod === 'code'
                          ? 'bg-white dark:bg-zinc-800 text-cyan-600 dark:text-cyan-400 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <KeyRound className="w-4 h-4" />
                      <span>Código de 8 Dígitos</span>
                    </button>
                  </div>
                </div>

                {pairingMethod === 'qr' ? (
                  /* Modo QR Code */
                  <div className="flex flex-col items-center justify-center text-center space-y-4">
                    {waStatus?.qrCodeDataUrl ? (
                      <>
                        <div className="relative p-4 rounded-2xl bg-white shadow-xl border border-black/10">
                          <img
                            src={waStatus.qrCodeDataUrl}
                            alt="QR Code de Pareamento WhatsApp"
                            className="h-60 w-60 object-contain rounded-lg"
                          />
                          <div className="absolute top-2 left-2 w-4 h-4 border-t-2 border-emerald-500 rounded-tl-sm" />
                          <div className="absolute top-2 right-2 w-4 h-4 border-t-2 border-emerald-500 rounded-tr-sm" />
                          <div className="absolute bottom-2 left-2 w-4 h-4 border-b-2 border-emerald-500 rounded-bl-sm" />
                          <div className="absolute bottom-2 right-2 w-4 h-4 border-b-2 border-emerald-500 rounded-br-sm" />
                        </div>

                        <div className="space-y-1">
                          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            Aponte a câmera do WhatsApp para o QR Code
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                            Abra o WhatsApp &gt; Três pontos (ou Configurações) &gt; Aparelhos Conectados &gt; Conectar um Aparelho.
                          </p>
                        </div>

                        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                          <span>Aguardando leitura do código pelo aparelho...</span>
                        </div>

                        <div className="pt-2 flex items-center gap-3">
                          <HeroButton
                            variant="secondary"
                            size="sm"
                            onClick={() => handleConnect(true)}
                            isLoading={isConnecting}
                            className="gap-2 text-xs"
                          >
                            <Refresh size="14" variant="Bulk" className={isConnecting ? 'animate-spin' : ''} />
                            <span>Gerar Novo QR Code Limpo</span>
                          </HeroButton>
                        </div>
                      </>
                    ) : isConnecting || waStatus?.status === 'connecting' ? (
                      <div className="py-10 space-y-4">
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-500">
                          <Refresh size="24" variant="Bulk" className="animate-spin" />
                        </div>
                        <div className="space-y-1">
                          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            Estabelecendo conexão segura...
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                            Gerando chaves criptográficas para o novo QR Code.
                          </p>
                        </div>
                        <div className="pt-2">
                          <HeroButton
                            variant="secondary"
                            size="sm"
                            onClick={() => handleConnect(true)}
                            className="gap-2 text-xs"
                          >
                            <Refresh size="14" variant="Bulk" />
                            <span>Forçar Novo QR Code</span>
                          </HeroButton>
                        </div>
                      </div>
                    ) : (
                      <div className="py-8 space-y-4">
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                          <ScanBarcode size="32" variant="Bulk" />
                        </div>
                        <div className="space-y-1">
                          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            Conectar via QR Code
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                            Clique abaixo para inicializar o canal do WhatsApp e exibir o QR Code em tela cheia.
                          </p>
                        </div>
                        <HeroButton
                          variant="primary"
                          size="md"
                          onClick={() => handleConnect(true)}
                          isLoading={isConnecting}
                          className="gap-2 shadow-md"
                        >
                          <Flash size="16" variant="Bulk" className="iconsax-animated" />
                          <span>{isConnecting ? 'Gerando QR Code...' : 'Gerar QR Code Agora'}</span>
                        </HeroButton>
                      </div>
                    )}
                  </div>
                ) : (
                  /* Modo Código de 8 Dígitos (Pairing Code) */
                  <div className="max-w-md mx-auto space-y-5 text-left py-2">
                    <div className="bg-cyan-500/5 dark:bg-cyan-500/10 border border-cyan-500/20 rounded-xl p-4 text-xs text-slate-700 dark:text-slate-300 space-y-2">
                      <div className="font-semibold text-cyan-700 dark:text-cyan-300 flex items-center gap-1.5">
                        <Smartphone className="w-4 h-4" />
                        Como conectar com o código:
                      </div>
                      <ol className="list-decimal list-inside space-y-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                        <li>Digite o número do seu WhatsApp abaixo (com código do país e DDD).</li>
                        <li>Clique em <strong>Gerar Código de 8 Dígitos</strong>.</li>
                        <li>No WhatsApp do celular, vá em <strong>Aparelhos Conectados &gt; Conectar um Aparelho</strong>.</li>
                        <li>Toque na opção inferior <strong>&quot;Conectar com número de telefone&quot;</strong>.</li>
                        <li>Digite o código de 8 dígitos gerado aqui.</li>
                      </ol>
                    </div>

                    <form onSubmit={handleRequestPairingCode} className="space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Número do WhatsApp do Bot (com DDI + DDD)
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            value={pairingPhone}
                            onChange={(e) => setPairingPhone(e.target.value)}
                            placeholder="Ex: 5511999998888"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-zinc-900 text-sm font-mono tracking-wider focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                          />
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          Exemplo: 55 para Brasil + DDD com 2 dígitos + número com 9 dígitos.
                        </p>
                      </div>

                      <HeroButton
                        type="submit"
                        variant="primary"
                        size="md"
                        disabled={isRequestingCode || !pairingPhone.trim()}
                        isLoading={isRequestingCode}
                        className="w-full gap-2 justify-center shadow-md"
                      >
                        <KeyRound className="w-4 h-4" />
                        <span>{isRequestingCode ? 'Solicitando ao WhatsApp...' : 'Gerar Código de 8 Dígitos'}</span>
                      </HeroButton>
                    </form>

                    {(generatedCode || waStatus?.pairingCode) && (
                      <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-500/10 via-cyan-500/10 to-transparent border border-emerald-500/30 text-center space-y-3 animate-in fade-in zoom-in-95 duration-200">
                        <span className="text-[11px] uppercase tracking-wider font-bold text-emerald-600 dark:text-emerald-400">
                          Seu Código de Pareamento
                        </span>

                        <div className="flex items-center justify-center gap-3">
                          <div className="px-6 py-3 bg-white dark:bg-zinc-900 rounded-xl border-2 border-emerald-500 shadow-md font-mono text-2xl font-bold tracking-[0.25em] text-slate-900 dark:text-slate-100 select-all">
                            {generatedCode || waStatus?.pairingCode}
                          </div>
                          <HeroButton
                            type="button"
                            variant="secondary"
                            size="md"
                            onClick={handleCopyCode}
                            className="gap-1.5"
                          >
                            {copiedCode ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                            <span>{copiedCode ? 'Copiado' : 'Copiar'}</span>
                          </HeroButton>
                        </div>

                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Insira este código na tela do WhatsApp do celular em até 60 segundos.
                        </p>
                      </div>
                    )}
                  </div>
                )}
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
