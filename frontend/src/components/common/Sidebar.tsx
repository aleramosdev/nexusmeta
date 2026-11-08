import React from 'react';
import { useApp, TabId } from '../../context/AppContext';
import { NexusLogo } from './NexusLogo';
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
  BellAnimated,
  SettingsAnimated,
  SparklesAnimated,
  BarChartAnimated,
  KeyAnimated,
  GlobeAnimated,
  CpuAnimated,
  QrCodeAnimated,
} from '../icons/animated/index.js';
import {
  CloseCircle,
  SliderHorizontal,
  UserTag,
} from 'iconsax-react';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavSection {
  title: string;
  items: {
    id: TabId;
    label: string;
    icon: React.ElementType;
    badge?: number | string;
    badgeVariant?: 'success' | 'warning' | 'neutral';
  }[];
}

export const Sidebar: React.FC<SidebarProps> = ({ mobileOpen, onCloseMobile }) => {
  const { activeTab, setActiveTab, targets, promotions, adminGroups, queue, userMode, setUserMode, currentUser } = useApp();
  const isSuperAdmin = currentUser?.role === 'superhiperadmin' || currentUser?.role === 'superadmin';

  const simpleNavItems = [
    {
      id: 'dashboard' as TabId,
      label: 'Início Fácil',
      icon: HomeAnimated,
      desc: 'Painel em 3 passos',
    },
    {
      id: 'meta-social' as TabId,
      label: 'Criar & Postar com IA',
      icon: SendAnimated,
      badge: '1-CLIQUE',
      badgeVariant: 'success' as const,
      desc: 'Instagram, Face & WhatsApp',
    },
    {
      id: 'promotions' as TabId,
      label: 'Minhas Campanhas',
      icon: MegaphoneAnimated,
      badge: promotions.length > 0 ? promotions.length : undefined,
      badgeVariant: 'neutral' as const,
      desc: 'Links e produtos cadastrados',
    },
    {
      id: 'whatsapp' as TabId,
      label: 'Conectar Celular',
      icon: SmartphoneAnimated,
      desc: 'Escanear QR Code',
    },
    {
      id: 'queue' as TabId,
      label: 'Fila de Mensagens',
      icon: ListOrderedAnimated,
      badge: queue.length > 0 ? queue.length : undefined,
      badgeVariant: 'warning' as const,
      desc: 'Envios em andamento',
    },
    {
      id: 'history' as TabId,
      label: 'Resultados & Histórico',
      icon: ClockAnimated,
      desc: 'O que foi enviado',
    },
  ];

  const proSections: NavSection[] = [
    {
      title: 'Operações Principais',
      items: [
        {
          id: 'dashboard',
          label: 'Dashboard Pro',
          icon: HomeAnimated,
        },
        {
          id: 'meta-social',
          label: 'Meta Studio v27.0',
          icon: SendAnimated,
          badge: 'v27.0',
          badgeVariant: 'success',
        },
        {
          id: 'promotions',
          label: 'Campanhas & Links',
          icon: MegaphoneAnimated,
          badge: promotions.length > 0 ? promotions.length : undefined,
        },
        {
          id: 'queue',
          label: 'Fila de Envios',
          icon: ListOrderedAnimated,
          badge: queue.length > 0 ? queue.length : undefined,
          badgeVariant: 'warning',
        },
        {
          id: 'lists',
          label: 'Listas & Horários',
          icon: CalendarAnimated,
        },
      ],
    },
    {
      title: 'Comunidades & Defesa',
      items: [
        {
          id: 'groups',
          label: 'Grupos & Alvos',
          icon: UsersAnimated,
          badge: targets.length > 0 ? targets.length : undefined,
        },
        {
          id: 'group-admin',
          label: 'Gestão & Defesa',
          icon: ShieldCheckAnimated,
          badge: adminGroups.length > 0 ? adminGroups.length : undefined,
          badgeVariant: 'success',
        },
      ],
    },
    {
      title: 'Conexões & Infra',
      items: [
        {
          id: 'whatsapp',
          label: 'Conexão WhatsApp',
          icon: SmartphoneAnimated,
        },
        {
          id: 'instances',
          label: 'Multi-Chips & Pool',
          icon: QrCodeAnimated,
        },
        {
          id: 'proxies',
          label: 'Proxies & Rede',
          icon: GlobeAnimated,
        },
      ],
    },
    {
      title: 'Sistema & Inteligência',
      items: [
        {
          id: 'ai',
          label: 'Motores de IA',
          icon: CpuAnimated,
        },
        {
          id: 'analytics',
          label: 'Métricas & Relatórios',
          icon: BarChartAnimated,
        },
        {
          id: 'history',
          label: 'Histórico & Logs',
          icon: ClockAnimated,
        },
        {
          id: 'api-keys',
          label: 'API & Webhooks',
          icon: KeyAnimated,
        },
        {
          id: 'notifications',
          label: 'Alertas Telegram/Discord',
          icon: BellAnimated,
        },
        ...(isSuperAdmin
          ? [
              {
                id: 'users' as TabId,
                label: 'Usuários & Permissões',
                icon: UsersAnimated,
              },
            ]
          : []),
        {
          id: 'settings',
          label: 'Configurações',
          icon: SettingsAnimated,
        },
      ],
    },
  ];

  return (
    <>
      {/* Mobile Backdrop com Blur Apple */}
      {mobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-md lg:hidden animate-in fade-in duration-200"
          aria-hidden="true"
        />
      )}

      {/* Sidebar Container no Estilo macOS Sidebar */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-40 flex w-68 flex-col border-r border-black/[0.06] dark:border-white/[0.08] bg-[#fbfbfd]/95 dark:bg-[#0c0d12]/95 backdrop-blur-2xl transition-transform duration-250 ease-out lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-black/[0.06] dark:border-white/[0.08] px-4 lg:hidden">
          <NexusLogo size={28} variant="compact" />
          <button
            type="button"
            onClick={onCloseMobile}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
            aria-label="Fechar navegação móvel"
          >
            <CloseCircle size="20" variant="Linear" className="iconsax-animated" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          {userMode === 'simple' ? (
            <div className="space-y-1.5">
              <span className="block px-3 py-1 text-[10px] font-bold tracking-wider uppercase text-emerald-600 dark:text-emerald-400">
                Menu Fácil &bull; Essencial
              </span>

              {simpleNavItems.map((item) => {
                const Icon = item.icon as any;
                const isActive = activeTab === item.id;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      onCloseMobile();
                    }}
                    className={`group flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left transition-all duration-150 cursor-pointer ${
                      isActive
                        ? 'bg-[var(--accent)] text-white font-bold shadow-sm'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white font-medium'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-all ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-black/[0.04] dark:bg-white/[0.06] text-slate-600 dark:text-slate-400 group-hover:text-[var(--accent)] group-hover:scale-110'
                        }`}
                      >
                        <Icon size={20} className="" />
                      </div>
                      <div>
                        <p className="truncate text-xs font-bold leading-tight">{item.label}</p>
                        <p
                          className={`text-[10px] truncate leading-tight mt-0.5 ${
                            isActive ? 'text-white/80' : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {item.desc}
                        </p>
                      </div>
                    </div>

                    {item.badge !== undefined && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[9px] font-extrabold leading-none ${
                          isActive
                            ? 'bg-white text-[var(--accent)]'
                            : item.badgeVariant === 'success'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/20'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            proSections.map((sec) => (
              <div key={sec.title} className="space-y-0.5">
                <span className="block px-3 py-1 text-[10px] font-semibold tracking-wider uppercase text-slate-400 dark:text-slate-500">
                  {sec.title}
                </span>

                {sec.items.map((item) => {
                  const Icon = item.icon as any;
                  const isActive = activeTab === item.id;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        onCloseMobile();
                      }}
                      className={`group flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left transition-all duration-150 cursor-pointer ${
                        isActive
                          ? 'bg-[var(--accent)]/12 text-[var(--accent)] font-semibold shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-slate-200 font-medium'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-all ${
                            isActive
                              ? 'text-[var(--accent)]'
                              : 'text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-slate-200 group-hover:scale-110'
                          }`}
                        >
                          <Icon size={18} className="" />
                        </div>
                        <span className="truncate text-xs leading-none">{item.label}</span>
                      </div>

                      {item.badge !== undefined && (
                        <span
                          className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold leading-none ${
                            isActive
                              ? 'bg-[var(--accent)] text-white'
                              : item.badgeVariant === 'success'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                              : item.badgeVariant === 'warning'
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                              : 'bg-black/[0.06] dark:bg-white/[0.08] text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Rodapé da Sidebar no estilo macOS Status com Alternador de Modo */}
        <div className="border-t border-black/[0.06] dark:border-white/[0.08] p-3 space-y-2">
          {userMode === 'simple' ? (
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-2.5 text-center">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <SparklesAnimated size={16} className="text-emerald-500" />
                  <span>Modo Fácil Ativo</span>
                </span>
                <span className="text-[10px] text-slate-400">Nível 1</span>
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 mb-2 text-left leading-tight">
                Termos técnicos e jargões escondidos para você divulgar em 1 clique.
              </p>
              <button
                type="button"
                onClick={() => setUserMode('advanced')}
                className="w-full py-1.5 px-2 rounded-lg bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] text-[10px] font-semibold text-slate-700 dark:text-slate-300 transition-colors flex items-center justify-center gap-1.5 cursor-pointer group"
              >
                <SliderHorizontal size="14" variant="Bulk" className="iconsax-animated group-hover:rotate-12 transition-transform text-blue-500" />
                <span>Ativar Modo Avançado (Pro)</span>
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-2.5 text-center">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-bold text-blue-700 dark:text-blue-400 flex items-center gap-1.5">
                  <SliderHorizontal size="16" variant="Bulk" className="iconsax-animated text-blue-500" />
                  <span>Modo Pro Ativo</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setUserMode('simple')}
                className="w-full py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer group"
              >
                <SparklesAnimated size={14} className="text-white" />
                <span>Voltar ao Modo Fácil</span>
              </button>
            </div>
          )}

          <div className="rounded-xl border border-black/[0.05] dark:border-white/[0.06] bg-black/[0.02] dark:bg-white/[0.03] p-2.5">
            <div className="flex items-center gap-2">
              <ShieldCheckAnimated size={16} className="text-emerald-500" />
              <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 leading-tight">
                Proteção Ativa
              </span>
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
              Seus números e contas 100% protegidos contra bloqueios.
            </p>
          </div>
        </div>
      </aside>
    </>
  );
};
