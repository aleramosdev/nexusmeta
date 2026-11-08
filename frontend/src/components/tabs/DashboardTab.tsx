import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { api } from '../../services/api';
import {
  HomeAnimated,
  SendAnimated,
  MegaphoneAnimated,
  ShieldCheckAnimated,
  SmartphoneAnimated,
  UsersAnimated,
  CalendarAnimated,
  ListOrderedAnimated,
  ClockAnimated,
  SparklesAnimated,
  BarChartAnimated,
  QrCodeAnimated,
} from '../icons/animated/index.js';
import {
  TickCircle,
  Danger,
  Flash,
  SliderHorizontal,
  Play,
  ArrowRight2,
  Refresh,
} from 'iconsax-react';

export const DashboardTab: React.FC = () => {
  const {
    waStatus,
    targets,
    promotions,
    adminGroups,
    metrics,
    queue,
    queueProgress,
    setActiveTab,
    userMode,
    setUserMode,
    addToast,
    refreshAll,
    currentUser,
  } = useApp();

  const isConnected = waStatus?.status === 'connected';
  const approvedCount = targets.filter((t) => t.aiClassification?.canPost).length;
  const isQueueRunning = queueProgress?.status === 'running';

  const postsToday = metrics?.postsToday || 0;
  const maxPostsPerDay = metrics?.maxPostsPerDay || 50;
  const postProgressPercent = Math.min(100, Math.round((postsToday / Math.max(1, maxPostsPerDay)) * 100));

  // Estado para Disparo Rápido em 1 Clique direto na Dashboard
  const [quickText, setQuickText] = useState('');
  const [quickDestination, setQuickDestination] = useState<'both' | 'whatsapp' | 'social'>('both');
  const [isCreatingQuick, setIsCreatingQuick] = useState(false);
  const [quickFeedback, setQuickFeedback] = useState<string | null>(null);

  const handleQuickPost = async () => {
    if (!quickText.trim()) {
      addToast({
        type: 'warn',
        title: 'Campo Vazio',
        message: 'Por favor, escreva o que você quer divulgar antes de clicar.',
      });
      return;
    }

    setIsCreatingQuick(true);
    setQuickFeedback(null);
    try {
      if (quickDestination === 'whatsapp' || quickDestination === 'both') {
        await api.createPromotion({
          title: quickText.slice(0, 35) + (quickText.length > 35 ? '...' : ''),
          niche: 'Geral',
          link: 'https://wa.me/5521991661881',
          customTemplate: quickText,
        });
      }

      if (quickDestination === 'social' || quickDestination === 'both') {
        await api.generateMetaSocialDraft({
          topic: quickText,
          formato: 'FEED',
        });
      }

      await refreshAll();
      setQuickFeedback('Mensagem criada e preparada para disparo!');
      setQuickText('');
      addToast({
        type: 'success',
        title: 'Criado com Sucesso',
        message: 'Sua campanha foi registrada e está pronta para disparo.',
      });
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Erro ao Criar',
        message: err.message || 'Falha ao processar o disparo rápido.',
      });
    } finally {
      setIsCreatingQuick(false);
    }
  };

  return (
    <div className="w-full space-y-3.5 animate-in fade-in duration-200">
      {/* Top Header Bento Strip: Saudação compacta + Alternador de Modo */}
      <div className="w-full rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/70 dark:bg-slate-900/70 p-3 sm:p-4 backdrop-blur-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400">
            <HomeAnimated size={22} className="" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 leading-tight">
                Olá, {currentUser?.name?.split(' ')[0] || 'Administrador'}!
              </h1>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  isConnected
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/20'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${isConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
                {isConnected ? 'WhatsApp Conectado' : 'WhatsApp Desconectado'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
              Painel de Operações, IA e Automação Oficial Meta Graph API v27.0.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center">
          <button
            type="button"
            onClick={() => setUserMode(userMode === 'simple' ? 'advanced' : 'simple')}
            className="px-3 py-1.5 rounded-xl border border-black/[0.08] dark:border-white/[0.1] bg-black/[0.02] dark:bg-white/[0.04] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-xs font-semibold text-slate-700 dark:text-slate-300 transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
            title="Alternar entre visualização simples (iniciante) e painel técnico avançado"
          >
            {userMode === 'simple' ? (
              <>
                <SliderHorizontal size="14" variant="Bulk" className="text-blue-500 iconsax-animated" />
                <span>Ativar Modo Pro</span>
              </>
            ) : (
              <>
                <SparklesAnimated size={14} className="text-emerald-500" />
                <span>Modo Fácil (Nível 1)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Bento Grid Principal: Layout Compacto de Alta Densidade (sem rolagem desnecessária) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-3.5">
        {/* Tile 1: Conexão WhatsApp & Status do Chip (col-span-12 xl:col-span-4) */}
        <div
          className={`xl:col-span-4 rounded-2xl border p-4 sm:p-5 flex flex-col justify-between backdrop-blur-xl transition-all shadow-xs ${
            isConnected
              ? 'border-emerald-500/25 bg-emerald-500/[0.03] dark:bg-emerald-950/15'
              : 'border-amber-500/30 bg-amber-500/[0.04] dark:bg-amber-950/20'
          }`}
        >
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                <SmartphoneAnimated size={18} className="text-emerald-500" />
                <span>Conexão WhatsApp</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  isConnected
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                {isConnected ? 'Ativo' : 'Requer Conexão'}
              </span>
            </div>

            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              {isConnected ? waStatus?.userName || 'Aparelho Sincronizado' : 'Nenhum WhatsApp Pareado'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              {isConnected
                ? 'Os grupos sincronizam automaticamente em tempo real quando você entra em novas comunidades.'
                : 'Escaneie o QR Code para sincronizar seus grupos e começar a divulgar com segurança.'}
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('whatsapp')}
              className={`flex-1 py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all shadow-2xs ${
                isConnected
                  ? 'bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] text-slate-700 dark:text-slate-200'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              <QrCodeAnimated size={15} />
              <span>{isConnected ? 'Gerenciar Aparelho' : 'Escanear QR Code Agora'}</span>
            </button>
          </div>
        </div>

        {/* Tile 2: Criador Rápido com IA em 1 Clique (col-span-12 md:col-span-6 xl:col-span-4) */}
        <div className="xl:col-span-4 md:col-span-6 rounded-2xl border border-blue-500/20 bg-blue-500/[0.03] dark:bg-blue-950/15 p-4 sm:p-5 flex flex-col justify-between backdrop-blur-xl shadow-xs">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="flex items-center gap-2 text-xs font-bold text-blue-700 dark:text-blue-300">
                <SparklesAnimated size={18} className="text-blue-500" />
                <span>Criar &amp; Postar com IA</span>
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/15 text-blue-700 dark:text-blue-300">
                1-Clique
              </span>
            </div>

            <textarea
              rows={2}
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
              placeholder="Digite o que deseja vender ou divulgar hoje..."
              className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.1] bg-white/90 dark:bg-slate-800/90 p-2.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />

            {quickFeedback && (
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-1">
                {quickFeedback}
              </p>
            )}
          </div>

          <div className="mt-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2">
            <div className="inline-flex rounded-lg bg-black/[0.04] dark:bg-white/[0.06] p-0.5 text-[10px] font-semibold">
              <button
                type="button"
                onClick={() => setQuickDestination('both')}
                className={`px-2 py-1 rounded-md transition-colors ${quickDestination === 'both' ? 'bg-blue-600 text-white' : 'text-slate-500'}`}
              >
                Ambos
              </button>
              <button
                type="button"
                onClick={() => setQuickDestination('whatsapp')}
                className={`px-2 py-1 rounded-md transition-colors ${quickDestination === 'whatsapp' ? 'bg-blue-600 text-white' : 'text-slate-500'}`}
              >
                Whats
              </button>
              <button
                type="button"
                onClick={() => setQuickDestination('social')}
                className={`px-2 py-1 rounded-md transition-colors ${quickDestination === 'social' ? 'bg-blue-600 text-white' : 'text-slate-500'}`}
              >
                Redes
              </button>
            </div>

            <button
              type="button"
              onClick={handleQuickPost}
              disabled={isCreatingQuick}
              className="py-1.5 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50 transition-all"
            >
              <SendAnimated size={14} />
              <span>{isCreatingQuick ? 'Gerando...' : 'Postar com IA'}</span>
            </button>
          </div>
        </div>

        {/* Tile 3: Meta Studio v27.0 & Automação Comentário -> Direct (col-span-12 md:col-span-6 xl:col-span-4) */}
        <div className="xl:col-span-4 md:col-span-6 rounded-2xl border border-purple-500/20 bg-purple-500/[0.03] dark:bg-purple-950/15 p-4 sm:p-5 flex flex-col justify-between backdrop-blur-xl shadow-xs">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="flex items-center gap-2 text-xs font-bold text-purple-700 dark:text-purple-300">
                <MegaphoneAnimated size={18} className="text-purple-500" />
                <span>Meta Social Studio</span>
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/15 text-purple-700 dark:text-purple-300">
                v27.0
              </span>
            </div>

            <p className="text-xs text-slate-700 dark:text-slate-300 font-semibold">
              Feed, Stories 9:16 e Carrossel Multi-Slide
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              Automação inteligente: quem comenta &quot;EU QUERO&quot; no Instagram recebe resposta pública e Direct imediato.
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('meta-social')}
              className="w-full py-2 px-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs transition-all"
            >
              <span>Abrir Estúdio Editorial</span>
              <ArrowRight2 size="14" variant="Linear" />
            </button>
          </div>
        </div>

        {/* Tile 4: Métricas do Dia (col-span-12 sm:col-span-6 xl:col-span-3) */}
        <div className="xl:col-span-3 sm:col-span-6 rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/70 dark:bg-slate-900/70 p-4 backdrop-blur-xl shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Envios Hoje</span>
            <BarChartAnimated size={18} className="text-cyan-500" />
          </div>
          <div className="my-2">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 tabular-nums">
                {postsToday}
              </span>
              <span className="text-xs text-slate-400">/ {maxPostsPerDay} limite seguro</span>
            </div>
            <div className="w-full bg-slate-200 dark:bg-slate-800 h-1.5 rounded-full mt-2 overflow-hidden">
              <div
                className="bg-cyan-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${postProgressPercent}%` }}
              />
            </div>
          </div>
          <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
            100% blindado contra bloqueios
          </span>
        </div>

        {/* Tile 5: Grupos & Comunidades (col-span-12 sm:col-span-6 xl:col-span-3) */}
        <div className="xl:col-span-3 sm:col-span-6 rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/70 dark:bg-slate-900/70 p-4 backdrop-blur-xl shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Grupos no Sistema</span>
            <UsersAnimated size={18} className="text-blue-500" />
          </div>
          <div className="my-2">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 tabular-nums">
                {targets.length}
              </span>
              <span className="text-xs text-blue-600 dark:text-blue-400 font-bold">
                {targets.length === 0 ? 'Aguardando Sinc.' : 'sincronizados'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-1">
              {targets.length === 0
                ? 'Conecte o WhatsApp para sincronizar.'
                : `${approvedCount} aptos pela IA • ${adminGroups.length} gerencia`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('groups')}
            className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>Ver Comunidades</span>
            <ArrowRight2 size="12" variant="Linear" />
          </button>
        </div>

        {/* Tile 6: Fila de Envios (col-span-12 sm:col-span-6 xl:col-span-3) */}
        <div className="xl:col-span-3 sm:col-span-6 rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/70 dark:bg-slate-900/70 p-4 backdrop-blur-xl shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Fila de Disparo</span>
            <ListOrderedAnimated size={18} className="text-amber-500" />
          </div>
          <div className="my-2">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 tabular-nums">
                {queue.length}
              </span>
              <span
                className={`text-xs font-bold ${
                  isQueueRunning ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                }`}
              >
                {isQueueRunning ? 'em andamento' : 'na fila'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              {queue.length === 0 ? 'Fila vazia no momento.' : 'Envios com intervalo anti-ban.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>Abrir Fila de Mensagens</span>
            <ArrowRight2 size="12" variant="Linear" />
          </button>
        </div>

        {/* Tile 7: Proteção Anti-Ban & LGPD (col-span-12 sm:col-span-6 xl:col-span-3) */}
        <div className="xl:col-span-3 sm:col-span-6 rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/70 dark:bg-slate-900/70 p-4 backdrop-blur-xl shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Blindagem Ativa</span>
            <ShieldCheckAnimated size={18} className="text-emerald-500" />
          </div>
          <div className="my-2">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400">
                100%
              </span>
              <span className="text-xs text-emerald-600 dark:text-emerald-400 font-bold">Seguro</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-1">
              Filtro Anti-Ban + Pausas inteligentes ativas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>Configurações de Segurança</span>
            <ArrowRight2 size="12" variant="Linear" />
          </button>
        </div>
      </div>
    </div>
  );
};
