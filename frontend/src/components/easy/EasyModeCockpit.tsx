import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { api } from '../../services/api';
import {
  Lock,
  Unlock,
  Sparkles,
  Smartphone,
  Send,
  CreditCard,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Copy,
  Check,
  Shield,
  MessageSquare,
  Users,
  Zap,
  Sliders,
  QrCode,
  Layers,
} from 'lucide-react';
import { PaymentCheckoutModal } from '../billing/PaymentCheckoutModal';
import { AbandonedCheckoutCard } from '../billing/AbandonedCheckoutCard';

export const EasyModeCockpit: React.FC = () => {
  const {
    currentUser,
    waStatus,
    refreshWhatsApp,
    targets,
    refreshTargets,
    promotions,
    addToast,
    setUserMode,
    setActiveTab,
  } = useApp();

  // Estados de Operação Rápida
  const [isLocking, setIsLocking] = useState(false);
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false);

  // Estados de IA Conversacional Rápida
  const [aiChatInput, setAiChatInput] = useState('');
  const [isAiThinking, setIsAiThinking] = useState(false);
  const [aiMessages, setAiMessages] = useState<Array<{ sender: 'user' | 'ai'; text: string; time: string }>>([
    {
      sender: 'ai',
      text: 'Olá! Sou sua Inteligência Artificial integrada. Posso trancar ou destrancar seus grupos, criar copys de alta conversão ou analisar a segurança das suas postagens. Em que posso te ajudar agora?',
      time: 'Agora',
    },
  ]);

  // Estados de Pagamento Mercado Pago
  const [billingData, setBillingData] = useState<any>(null);
  const [isGeneratingPix, setIsGeneratingPix] = useState(false);
  const [generatedPix, setGeneratedPix] = useState<{ qrCode: string; qrCodeBase64: string; paymentId: string } | null>(null);
  const [copiedPix, setCopiedPix] = useState(false);
  const [showPixModal, setShowPixModal] = useState(false);

  // Estados de Envio Rápido
  const [quickPromoId, setQuickPromoId] = useState<string>('');
  const [quickCustomMessage, setQuickCustomMessage] = useState<string>('');
  const [isSendingQuick, setIsSendingQuick] = useState(false);

  // Instâncias Multi-Chips
  const [instances, setInstances] = useState<any[]>([]);
  const [isLoadingInstances, setIsLoadingInstances] = useState(false);

  const isConnected = waStatus?.status === 'connected';
  const adminGroups = targets.filter((t) => t.iAmAdmin || t.isOwner);
  const lockedGroups = adminGroups.filter((t) => t.isReadOnly);
  const openGroups = adminGroups.filter((t) => !t.isReadOnly);

  // Carrega status de faturamento Mercado Pago
  const loadBilling = async () => {
    try {
      const res = await api.getMyBillingStatus();
      if (res && res.success) {
        setBillingData(res.user);
        if (res.latestPayment && res.latestPayment.qrCode && res.latestPayment.status === 'pending') {
          setGeneratedPix({
            qrCode: res.latestPayment.qrCode,
            qrCodeBase64: res.latestPayment.qrCodeBase64 || '',
            paymentId: res.latestPayment.paymentId || '',
          });
        }
      }
    } catch {
      // silencioso
    }
  };

  // Carrega lista de instâncias / multichips
  const loadInstances = async () => {
    try {
      setIsLoadingInstances(true);
      const res = await api.getInstances();
      if (Array.isArray(res)) {
        setInstances(res);
      }
    } catch {
      // silencioso
    } finally {
      setIsLoadingInstances(false);
    }
  };

  useEffect(() => {
    loadBilling();
    loadInstances();
  }, []);

  // Trancar todos os grupos com 1 clique
  const handleLockAllGroups = async () => {
    if (adminGroups.length === 0) {
      addToast({
        type: 'warn',
        title: 'Sem Grupos com Admin',
        message: 'Nenhum grupo administrado foi encontrado para trancar.',
      });
      return;
    }
    setIsLocking(true);
    try {
      const res = await api.batchMuteGroups(true);
      if (res.success) {
        addToast({
          type: 'success',
          title: 'Grupos Trancados!',
          message: `${res.affectedCount || adminGroups.length} grupos foram silenciados para membros com anúncio automático.`,
        });
        await refreshTargets();
      } else {
        throw new Error('Falha ao trancar grupos');
      }
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Erro ao Trancar Grupos',
        message: err.message || 'Não foi possível alterar as permissões de envio.',
      });
    } finally {
      setIsLocking(false);
    }
  };

  // Destrancar todos os grupos com 1 clique
  const handleUnlockAllGroups = async () => {
    if (adminGroups.length === 0) {
      addToast({
        type: 'warn',
        title: 'Sem Grupos com Admin',
        message: 'Nenhum grupo administrado foi encontrado para destrancar.',
      });
      return;
    }
    setIsUnlocking(true);
    try {
      const res = await api.batchMuteGroups(false);
      if (res.success) {
        addToast({
          type: 'success',
          title: 'Grupos Destrancados!',
          message: `${res.affectedCount || adminGroups.length} grupos foram reabertos com mensagem de boas-vindas.`,
        });
        await refreshTargets();
      } else {
        throw new Error('Falha ao destrancar grupos');
      }
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Erro ao Destrancar Grupos',
        message: err.message || 'Não foi possível reabrir os grupos.',
      });
    } finally {
      setIsUnlocking(false);
    }
  };

  // Enviar comando ou mensagem para o Assistente IA
  const handleSendAiMessage = async (customPrompt?: string) => {
    const promptToSend = customPrompt || aiChatInput;
    if (!promptToSend.trim() || isAiThinking) return;

    const userMsg = promptToSend.trim();
    setAiMessages((prev) => [
      ...prev,
      { sender: 'user', text: userMsg, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) },
    ]);
    if (!customPrompt) setAiChatInput('');
    setIsAiThinking(true);

    try {
      const lower = userMsg.toLowerCase();
      // Se for pedido de ação de trancar
      if (/\b(tranc|fech|silenci|trav)\b/i.test(lower) && /\b(grupo|comunidade|chat|tudo)\b/i.test(lower)) {
        await handleLockAllGroups();
        setAiMessages((prev) => [
          ...prev,
          {
            sender: 'ai',
            text: `🔒 Pronto! Executei a ordem e tranquei todos os seus ${adminGroups.length} grupos administrados. O envio de mensagens foi pausado para os membros com aviso educado.`,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
        return;
      }

      // Se for pedido de ação de destrancar
      if (/\b(destranc|abrir|abre|liber|destrav)\b/i.test(lower) && /\b(grupo|comunidade|chat|tudo)\b/i.test(lower)) {
        await handleUnlockAllGroups();
        setAiMessages((prev) => [
          ...prev,
          {
            sender: 'ai',
            text: `🔓 Perfeito! Todos os seus ${adminGroups.length} grupos foram destrancados e reabertos para mensagens com uma calorosa mensagem de boas-vindas.`,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
        return;
      }

      // Se for pedido de auditoria
      if (/\b(audit|analis|seguran|anti-ban)\b/i.test(lower)) {
        const auditRes = await api.deepAuditAllGroups();
        const audit = (auditRes as any)?.report || auditRes;
        setAiMessages((prev) => [
          ...prev,
          {
            sender: 'ai',
            text: `📊 Concluí a análise minuciosa de ${(audit as any)?.totalGroups || 0} comunidades! ${(audit as any)?.safeForPostingCount || 0} grupos estão seguros para postagem direta e ${(audit as any)?.highRiskCount || 0} exigem cautela com regras estritas. Pontuação geral de saúde: ${(audit as any)?.overallHealthScore || 100}/100.`,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
        return;
      }

      // Chamada genérica de IA (criativa ou esclarecedora)
      const res = await api.generateRawAiText(
        `Você é um consultor especialista em WhatsApp Marketing e moderação de comunidades brasileiras. Responda em Português do Brasil com cordialidade, de forma direta e prática em até 3 frases:\n"${userMsg}"`
      );

      const replyText = res?.result || (res as any)?.text || 'Entendido! Estou à disposição para te apoiar com disparos e moderação.';
      setAiMessages((prev) => [
        ...prev,
        { sender: 'ai', text: replyText, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) },
      ]);
    } catch (err: any) {
      setAiMessages((prev) => [
        ...prev,
        {
          sender: 'ai',
          text: `Opa, tive uma pequena instabilidade temporária ao processar: ${err.message}. Mas pode contar comigo para trancar/destrancar grupos ou gerar suas copys!`,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setIsAiThinking(false);
    }
  };

  // Gerar PIX Mercado Pago na hora
  const handleGeneratePixPayment = async () => {
    setIsGeneratingPix(true);
    try {
      const res = await api.createPixPayment({
        planName: billingData?.planName || 'Licença Oficial Admin WhatsApp',
        planValue: billingData?.planValue || 97.0,
      });

      if (res && res.qrCode) {
        setGeneratedPix({
          qrCode: res.qrCode,
          qrCodeBase64: res.qrCodeBase64 || '',
          paymentId: res.paymentId,
        });
        addToast({
          type: 'success',
          title: 'PIX Gerado com Sucesso!',
          message: 'Copie a chave abaixo ou escaneie o QR Code no seu banco para ativar na hora.',
        });
      } else {
        throw new Error('Não foi possível gerar a chave PIX no Mercado Pago.');
      }
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Falha no Mercado Pago',
        message: err.message || 'Verifique as credenciais ou tente novamente.',
      });
    } finally {
      setIsGeneratingPix(false);
    }
  };

  // Copiar código PIX Copia e Cola
  const handleCopyPix = () => {
    if (!generatedPix?.qrCode) return;
    navigator.clipboard.writeText(generatedPix.qrCode);
    setCopiedPix(true);
    addToast({
      type: 'success',
      title: 'PIX Copiado!',
      message: 'Código PIX Copia e Cola copiado para a área de transferência.',
    });
    setTimeout(() => setCopiedPix(false), 3000);
  };

  // Disparo Rápido de Campanha
  const handleQuickSend = async () => {
    if (!isConnected) {
      addToast({
        type: 'warn',
        title: 'WhatsApp Desconectado',
        message: 'Conecte seu WhatsApp antes de iniciar qualquer disparo.',
      });
      return;
    }

    if (!quickPromoId && !quickCustomMessage.trim()) {
      addToast({
        type: 'warn',
        title: 'Mensagem Vazia',
        message: 'Selecione um conteúdo cadastrado ou digite uma mensagem para enviar.',
      });
      return;
    }

    setIsSendingQuick(true);
    try {
      const targetGroupIds = adminGroups.map((g) => g.id);
      if (targetGroupIds.length === 0) {
        throw new Error('Nenhum grupo administrado disponível para disparo.');
      }

      await api.startAutomation({
        listId: 'quick-dispatch',
        promotionId: quickPromoId || undefined,
        customMessage: quickCustomMessage.trim() || undefined,
      });

      addToast({
        type: 'success',
        title: 'Disparo Iniciado!',
        message: 'Sua divulgação rápida foi enfileirada com intervalos humanizados anti-ban.',
      });
      setQuickCustomMessage('');
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Erro no Disparo',
        message: err.message || 'Não foi possível iniciar o envio.',
      });
    } finally {
      setIsSendingQuick(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12 animate-in fade-in duration-300">
      {/* 1. Header do Cockpit Fácil */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 bg-white dark:bg-[#11131a] p-5 sm:p-6 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] shadow-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <Sparkles className="w-3.5 h-3.5" /> Modo Fácil
            </span>
            <span className="text-xs text-slate-400">&bull; Painel Descomplicado</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Olá, {currentUser?.name || 'Administrador'} 👋
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Tudo o que você precisa para controlar seus grupos, enviar divulgações e proteger sua conta em um só lugar.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto justify-between md:justify-end">
          <button
            type="button"
            onClick={() => setUserMode('advanced')}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.08] transition-all cursor-pointer"
            title="Alternar para o Modo Profissional com configurações completas"
          >
            <Sliders className="w-4 h-4 text-blue-500" />
            <span>Mudar para Modo Pro</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              setIsRefreshingStatus(true);
              await Promise.all([refreshWhatsApp(), refreshTargets(), loadBilling(), loadInstances()]);
              setIsRefreshingStatus(false);
              addToast({ type: 'info', title: 'Atualizado', message: 'Dados e conexões sincronizados.' });
            }}
            disabled={isRefreshingStatus}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.08] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingStatus ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Sincronizar</span>
          </button>
        </div>
      </div>

      {/* 2. Grid de Controle Rápido (WhatsApp & Trancamento em 1 Clique) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Cartão de Conexão WhatsApp & Multi-Chips */}
        <div className="bg-white dark:bg-[#11131a] p-5 sm:p-6 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] shadow-xs flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                    isConnected
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                      : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                  }`}
                >
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">Conexão WhatsApp</h2>
                  <p className="text-xs text-slate-500">
                    {isConnected ? 'Chip Principal Ativo & Pareado' : 'Desconectado &bull; Necessário Parear'}
                  </p>
                </div>
              </div>

              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5 ${
                  isConnected
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-500' : 'bg-rose-500 animate-pulse'}`} />
                {isConnected ? 'ONLINE' : 'OFFLINE'}
              </span>
            </div>

            {isConnected ? (
              <div className="p-3.5 bg-slate-50 dark:bg-white/[0.03] rounded-xl border border-black/[0.05] dark:border-white/[0.05] space-y-1.5">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-500 font-medium">Nome do Aparelho:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{waStatus?.userName || 'Aparelho Conectado'}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-500 font-medium">Número do Chip:</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    +{waStatus?.userPhone || 'WhatsApp'}
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-500 font-medium">Grupos Conectados:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{targets.length} comunidades</span>
                </div>
              </div>
            ) : (
              <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-800 dark:text-amber-300 space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" /> WhatsApp Desconectado
                </p>
                <p className="text-[11px] text-amber-700 dark:text-amber-400">
                  Clique no botão abaixo para gerar o QR Code oficial e parear em segundos pelo seu aplicativo do WhatsApp.
                </p>
              </div>
            )}

            {/* Visualização de Multi-Chips se houver */}
            {instances.length > 1 && (
              <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.06]">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-blue-500" /> Multi-Chips ({instances.length} cadastrados)
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('instances')}
                    className="text-blue-600 dark:text-blue-400 hover:underline text-[11px] font-semibold cursor-pointer"
                  >
                    Gerenciar Chips
                  </button>
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {instances.slice(0, 3).map((inst) => (
                    <div
                      key={inst.id}
                      className="px-2.5 py-1.5 bg-slate-50 dark:bg-white/[0.02] border border-black/[0.05] dark:border-white/[0.05] rounded-lg text-[11px] shrink-0"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-200">{inst.name}</span>
                      <span
                        className={`ml-1.5 text-[9px] font-bold ${
                          inst.status === 'connected' ? 'text-emerald-500' : 'text-slate-400'
                        }`}
                      >
                        {inst.status === 'connected' ? '● Online' : '○ Parado'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="pt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('whatsapp')}
              className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer shadow-xs ${
                isConnected
                  ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-white/[0.08] dark:hover:bg-white/[0.12] dark:text-white'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              <QrCode className="w-4 h-4" />
              <span>{isConnected ? 'Ver QR Code / Detalhes' : 'Escanear QR Code Agora'}</span>
            </button>
          </div>
        </div>

        {/* Cartão de Trancamento e Destrancamento de Grupos em 1 Clique */}
        <div className="bg-white dark:bg-[#11131a] p-5 sm:p-6 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] shadow-xs flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 flex items-center justify-center">
                  <Shield className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">Controle Rápido de Grupos</h2>
                  <p className="text-xs text-slate-500">Trancar e Destrancar com Anúncio Automático</p>
                </div>
              </div>

              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-purple-500/10 text-purple-700 dark:text-purple-300">
                {adminGroups.length} administrados
              </span>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Feche todas as suas comunidades para mensagens durante a noite ou abra pela manhã com um único clique. O bot avisa todos os membros automaticamente!
            </p>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="p-3 bg-slate-50 dark:bg-white/[0.02] border border-black/[0.05] dark:border-white/[0.05] rounded-xl text-center">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Grupos Trancados</span>
                <span className="text-lg font-black text-rose-600 dark:text-rose-400">{lockedGroups.length}</span>
              </div>
              <div className="p-3 bg-slate-50 dark:bg-white/[0.02] border border-black/[0.05] dark:border-white/[0.05] rounded-xl text-center">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Grupos Abertos</span>
                <span className="text-lg font-black text-emerald-600 dark:text-emerald-400">{openGroups.length}</span>
              </div>
            </div>
          </div>

          <div className="pt-4 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleLockAllGroups}
              disabled={isLocking || !isConnected}
              className="py-3 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-xs"
              title="Silencia o envio de mensagens para membros em todos os grupos administrados"
            >
              <Lock className={`w-4 h-4 ${isLocking ? 'animate-spin' : ''}`} />
              <span>{isLocking ? 'Trancando...' : '🔒 Trancar Grupos'}</span>
            </button>

            <button
              type="button"
              onClick={handleUnlockAllGroups}
              disabled={isUnlocking || !isConnected}
              className="py-3 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-xs"
              title="Reabre o envio de mensagens com mensagem de boas-vindas para todos"
            >
              <Unlock className={`w-4 h-4 ${isUnlocking ? 'animate-spin' : ''}`} />
              <span>{isUnlocking ? 'Destrancando...' : '🔓 Destrancar Grupos'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 3. Assistente de Inteligência Artificial Conversacional & Ações */}
      <div className="bg-white dark:bg-[#11131a] p-5 sm:p-6 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-black/[0.06] dark:border-white/[0.06] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-xs">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                Assistente de IA Integrado
                <span className="text-[10px] font-extrabold px-2 py-0.2 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400">
                  Moderação & Ações
                </span>
              </h2>
              <p className="text-xs text-slate-500">Converse naturalmente ou peça ações imediatas para seus grupos</p>
            </div>
          </div>

          {/* Atalhos Rápidos para a IA */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleSendAiMessage('Tranque todos os grupos agora por favor')}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.08] text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
            >
              🔒 Trancar Grupos
            </button>
            <button
              type="button"
              onClick={() => handleSendAiMessage('Destranque todos os grupos para mensagens')}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.08] text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
            >
              🔓 Destrancar Grupos
            </button>
            <button
              type="button"
              onClick={() => handleSendAiMessage('Faça uma auditoria minuciosa de segurança nos meus grupos')}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.08] text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
            >
              📊 Análise Minuciosa
            </button>
          </div>
        </div>

        {/* Caixa de Mensagens do Chat IA */}
        <div className="h-44 sm:h-52 overflow-y-auto space-y-3 p-3 bg-slate-50 dark:bg-[#090a0f] rounded-xl border border-black/[0.04] dark:border-white/[0.04]">
          {aiMessages.map((m, idx) => (
            <div
              key={idx}
              className={`flex gap-2.5 ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {m.sender === 'ai' && (
                <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 text-xs font-bold">
                  IA
                </div>
              )}
              <div
                className={`max-w-[85%] sm:max-w-[75%] p-3 rounded-2xl text-xs leading-relaxed ${
                  m.sender === 'user'
                    ? 'bg-blue-600 text-white rounded-tr-none'
                    : 'bg-white dark:bg-[#161822] text-slate-800 dark:text-slate-200 border border-black/[0.05] dark:border-white/[0.06] rounded-tl-none shadow-xs'
                }`}
              >
                <p className="whitespace-pre-line">{m.text}</p>
                <span
                  className={`text-[9px] mt-1 block text-right ${
                    m.sender === 'user' ? 'text-white/70' : 'text-slate-400'
                  }`}
                >
                  {m.time}
                </span>
              </div>
            </div>
          ))}

          {isAiThinking && (
            <div className="flex gap-2 items-center text-xs text-slate-500 italic p-2">
              <Sparkles className="w-4 h-4 animate-spin text-blue-500" />
              <span>A IA está analisando e executando sua solicitação...</span>
            </div>
          )}
        </div>

        {/* Input de Envio para a IA */}
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={aiChatInput}
            onChange={(e) => setAiChatInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSendAiMessage();
            }}
            placeholder="Ex: 'Feche os grupos agora', 'Crie uma copy para meu produto', 'Audite as regras'..."
            className="flex-1 px-4 py-2.5 bg-slate-50 dark:bg-white/[0.04] border border-black/[0.08] dark:border-white/[0.08] rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
          <button
            type="button"
            onClick={() => handleSendAiMessage()}
            disabled={!aiChatInput.trim() || isAiThinking}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
          >
            <Send className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Enviar</span>
          </button>
        </div>
      </div>

      {/* 4. Grid de Divulgação Rápida & Assinatura Mercado Pago */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Divulgação Rápida com Delay Anti-Ban */}
        <div className="bg-white dark:bg-[#11131a] p-5 sm:p-6 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] shadow-xs space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center">
                <Zap className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Divulgação Rápida</h2>
                <p className="text-xs text-slate-500">Envio para grupos com proteção de cadência</p>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">Anti-Ban Ativo</span>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
              Conteúdo / Produto Cadastrado:
            </label>
            <select
              value={quickPromoId}
              onChange={(e) => setQuickPromoId(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-white/[0.04] border border-black/[0.08] dark:border-white/[0.08] rounded-xl text-xs text-slate-800 dark:text-slate-200 focus:outline-none"
            >
              <option value="">-- Escolher Conteúdo ou Digitar Mensagem Própria --</option>
              {promotions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.niche})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
              Ou Mensagem Personalizada:
            </label>
            <textarea
              rows={3}
              value={quickCustomMessage}
              onChange={(e) => setQuickCustomMessage(e.target.value)}
              placeholder="Digite o texto que deseja disparar para seus grupos..."
              className="w-full px-3 py-2 bg-slate-50 dark:bg-white/[0.04] border border-black/[0.08] dark:border-white/[0.08] rounded-xl text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={handleQuickSend}
            disabled={isSendingQuick || !isConnected}
            className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-xs"
          >
            <Send className="w-4 h-4" />
            <span>{isSendingQuick ? 'Disparando...' : 'Disparar Agora para Meus Grupos'}</span>
          </button>
        </div>

        {/* Assinatura & Pagamento Mercado Pago PIX */}
        <div className="bg-white dark:bg-[#11131a] p-5 sm:p-6 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] shadow-xs space-y-3.5 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 flex items-center justify-center">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">Pagamentos & Assinatura</h2>
                  <p className="text-xs text-slate-500">Mercado Pago PIX Automático</p>
                </div>
              </div>

              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                  billingData?.billingStatus === 'blocked'
                    ? 'bg-rose-500/15 text-rose-600'
                    : billingData?.isOverdue
                    ? 'bg-amber-500/15 text-amber-600'
                    : 'bg-emerald-500/15 text-emerald-600'
                }`}
              >
                {billingData?.billingStatus === 'blocked'
                  ? 'SUSPENSO / BLOQUEADO'
                  : billingData?.isOverdue
                  ? 'FATURA PENDENTE'
                  : 'ATIVO / EM DIA'}
              </span>
            </div>

            {billingData?.billingStatus === 'blocked' && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-700 dark:text-rose-300 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" /> Sistema Bloqueado por Falta de Pagamento
                </p>
                <p className="text-[11px]">
                  Efetue o pagamento do PIX abaixo. O Mercado Pago confirma a baixa automaticamente em segundos e desbloqueia todas as suas funções na hora!
                </p>
              </div>
            )}

            <div className="p-3 bg-slate-50 dark:bg-white/[0.02] border border-black/[0.05] dark:border-white/[0.05] rounded-xl space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Plano Contratado:</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {billingData?.planName || 'Licença Admin NexusMeta AI'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Valor da Mensalidade:</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  R$ {Number(billingData?.planValue || 97).toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Dia de Vencimento:</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  Dia {billingData?.paymentDueDay || 10} de cada mês
                </span>
              </div>
            </div>

            {/* Código PIX Copia e Cola se gerado */}
            {generatedPix?.qrCode && (
              <div className="p-3 bg-blue-50 dark:bg-blue-950/20 border border-blue-500/20 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Chave PIX Copia e Cola Pronta:
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyPix}
                    className="flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {copiedPix ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedPix ? 'Copiado!' : 'Copiar Código'}</span>
                  </button>
                </div>
                <div className="p-2 bg-white dark:bg-[#0c0e14] rounded-lg font-mono text-[10px] break-all text-slate-700 dark:text-slate-300 max-h-16 overflow-y-auto border border-blue-200 dark:border-blue-900/50">
                  {generatedPix.qrCode}
                </div>
              </div>
            )}
          </div>

          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setShowPixModal(true);
              }}
              className="flex-1 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <QrCode className="w-4 h-4" />
              <span>Pagar com PIX (Mês Avulso)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowPixModal(true);
              }}
              className="flex-1 py-2.5 px-3 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <CreditCard className="w-4 h-4" />
              <span>Cartão / Assinatura Mensal</span>
            </button>
          </div>
        </div>
      </div>

      {/* Funil de Recuperação de PIX e Checkouts (Visível para Admins) */}
      {(currentUser?.role === 'admin' || currentUser?.role === 'superhiperadmin') && (
        <AbandonedCheckoutCard />
      )}

      {showPixModal && (
        <PaymentCheckoutModal
          isOpen={showPixModal}
          onClose={() => setShowPixModal(false)}
          planName={billingData?.planName || 'Licença Oficial Admin NexusMeta AI'}
          planValue={Number(billingData?.planValue || 97.0)}
          onPaymentSuccess={() => {
            loadBilling();
            addToast({
              type: 'success',
              title: 'Pagamento Concluído',
              message: 'Seu acesso foi renovado com sucesso.',
            });
          }}
        />
      )}
    </div>
  );
};
