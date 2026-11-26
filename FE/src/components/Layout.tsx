import React, { useEffect, useState } from 'react';
import { Button, Chip } from '@heroui/react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api';
import { AccentColorSelector, ThemeTogglerButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { WorkspaceSecurityModal } from '@/components/WorkspaceSecurityModal';
import { NotificationBellButton, RealtimeToastStack } from '@/components/RealtimeNotifications';
import { AnimatedIconsax, type IconsaxName } from '@/components/icons/AnimatedIconsax';
import { IconSwap, NotificationBadge, TextStatesSwap } from '@/components/transitions/TransitionsKit';
import type { AppTab, EmergencyKillSwitchState, SuperAdminTenant } from '@/types';

interface LayoutProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenOnboarding?: () => void;
  onOpenInstallModal?: () => void;
  securityModalOpen?: boolean;
  onOpenSecurityModal?: () => void;
  onCloseSecurityModal?: () => void;
  children: React.ReactNode;
}

interface NavItem {
  id: AppTab;
  step: string;
  label: string;
  icon: IconsaxName;
  badge?: string;
  readiness?: 'ready' | 'pending';
  readinessTitle?: string;
}

interface NavGroup {
  section: string;
  items: NavItem[];
}

export function Layout({
  activeTab,
  onSelectTab,
  onOpenOnboarding,
  onOpenInstallModal,
  securityModalOpen: controlledSecurityOpen,
  onOpenSecurityModal,
  onCloseSecurityModal,
  children,
}: LayoutProps) {
  const {
    user,
    tenant,
    plan,
    operational,
    isImpersonating,
    effectiveTenantId,
    impersonateTenant,
    logout,
    darkMode,
    toggleDarkMode,
    accentColor,
    setAccentColor,
    uiExperienceMode,
    setUiExperienceMode,
    pendingReviewCount,
    setPendingReviewCount,
    reviewsTick,
  } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('nexuswa_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [localSecurityModalOpen, setLocalSecurityModalOpen] = useState(false);
  const [adminTenants, setAdminTenants] = useState<SuperAdminTenant[]>([]);
  const [killSwitch, setKillSwitch] = useState<EmergencyKillSwitchState>({
    active: false,
    activatedAt: null,
    activatedBy: null,
    reason: null,
    channel: null,
  });
  const [killSwitchBusy, setKillSwitchBusy] = useState(false);

  const isSecurityOpen = controlledSecurityOpen !== undefined ? controlledSecurityOpen : localSecurityModalOpen;
  const openSecurityModal = () => {
    if (onOpenSecurityModal) onOpenSecurityModal();
    else setLocalSecurityModalOpen(true);
  };
  const closeSecurityModal = () => {
    if (onCloseSecurityModal) onCloseSecurityModal();
    else setLocalSecurityModalOpen(false);
  };

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('nexuswa_sidebar_collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (user?.role === 'SUPER_ADMIN') {
      apiFetch<{ tenants: SuperAdminTenant[] }>('/api/super-admin/tenants')
        .then((res) => setAdminTenants(res.tenants || []))
        .catch(() => {});
    }
  }, [user?.role, effectiveTenantId]);

  useEffect(() => {
    if (!user) return;
    apiFetch<{ stats?: { pendingReviews?: number } }>('/api/moderation/stats')
      .then((res) => setPendingReviewCount(Number(res.stats?.pendingReviews || 0)))
      .catch(() => {});
    apiFetch<{ emergencyKillSwitch?: EmergencyKillSwitchState }>('/api/groups/emergency-killswitch')
      .then((res) => {
        if (res?.emergencyKillSwitch) setKillSwitch(res.emergencyKillSwitch);
      })
      .catch(() => {});
  }, [user, effectiveTenantId, reviewsTick, setPendingReviewCount]);

  useEffect(() => {
    const onKillSwitchEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<EmergencyKillSwitchState>).detail;
      if (detail && typeof detail.active === 'boolean') {
        setKillSwitch(detail);
      }
    };
    window.addEventListener('nexuswa:killswitch-changed', onKillSwitchEvent);
    return () => window.removeEventListener('nexuswa:killswitch-changed', onKillSwitchEvent);
  }, []);

  const handleToggleGlobalKillSwitch = async (nextActive: boolean) => {
    if (killSwitchBusy) return;
      if (
        nextActive &&
        typeof window !== 'undefined' &&
        !window.confirm(
          'ATIVAR PAUSA GLOBAL DE EMERGÊNCIA?\n\nTODOS os 11 subsistemas (Grupos, IA, PV/Anti-PV, Ligações, Boas-Vindas, Aprovações, Postagens, Chuva Gold, Workflows, Clube VIP, Omnichannel e Fila de Envio) serão congelados imediatamente até você clicar em "Retomar Bot Agora" ou enviar !botgeral on.'
        )
      ) {
      return;
    }
    setKillSwitchBusy(true);
    try {
      const res = await apiFetch<{ emergencyKillSwitch: EmergencyKillSwitchState }>(
        '/api/groups/emergency-killswitch',
        {
          method: 'POST',
          body: JSON.stringify({
            active: nextActive,
            reason: nextActive
              ? 'Pausa global de segurança acionada pelo cabeçalho do painel'
              : 'Bot retomado manualmente pelo cabeçalho do painel',
          }),
        }
      );
      if (res?.emergencyKillSwitch) {
        setKillSwitch(res.emergencyKillSwitch);
        window.dispatchEvent(new CustomEvent('nexuswa:killswitch-changed', { detail: res.emergencyKillSwitch }));
      }
    } catch {
      // Silencia erro transitório
    } finally {
      setKillSwitchBusy(false);
    }
  };

  const [advancedOpen, setAdvancedOpen] = useState<boolean>(() => {
    return activeTab === 'integrations' || activeTab === 'logs';
  });

  useEffect(() => {
    if (activeTab === 'integrations' || activeTab === 'logs') {
      setAdvancedOpen(true);
    }
  }, [activeTab]);

  const aiConfigured = Boolean(tenant?.hasCustomGeminiKey || plan?.allowGlobalAiKey);
  const navGroups: Array<NavGroup & { collapsible?: boolean }> = [
    {
      section: 'Principal',
      items: [
        { id: 'overview', step: '01', label: 'Início', icon: 'cpuSetting' },
        { id: 'multichip', step: '02', label: 'WhatsApp', icon: 'mobileProg' },
        {
          id: 'ai',
          step: '03',
          label: 'Inteligência Artificial',
          icon: 'magic',
          readiness: aiConfigured ? 'ready' : 'pending',
          readinessTitle: tenant?.hasCustomGeminiKey
            ? 'Chave BYOK configurada'
            : plan?.allowGlobalAiKey
            ? 'Chave global do plano ativa'
            : 'Chave Gemini BYOK pendente',
        },
        { id: 'groups', step: '04', label: 'Grupos & Comunidades', icon: 'people' },
        { id: 'library_studies', step: '05', label: 'PDFs & Estudos', icon: 'book', badge: 'DRIVE' },
        {
          id: 'reviews',
          step: '06',
          label: 'Segurança & Moderação',
          icon: 'shieldSecurity',
          badge: pendingReviewCount > 0 ? String(pendingReviewCount) : undefined,
        },
        { id: 'commands', step: '07', label: 'Comandos & Módulos', icon: 'code' },
        { id: 'posts', step: '08', label: 'Postagens', icon: 'send' },
      ],
    },
    {
      section: 'Avançado',
      collapsible: true,
      items: [
        { id: 'integrations', step: 'A1', label: 'Integrações & API', icon: 'link', badge: 'PRO' },
        { id: 'logs', step: 'A2', label: 'Logs & Auditoria', icon: 'activity' },
      ],
    },
    {
      section: 'Conta & Ajuda',
      items: [
        { id: 'billing', step: '09', label: 'Planos & Clube VIP', icon: 'wallet', badge: 'VIP' },
        { id: 'faq', step: '10', label: 'Ajuda & Tutoriais', icon: 'document' },
      ],
    },
  ];

  if (user?.role === 'SUPER_ADMIN') {
    navGroups[2].items.push({
      id: 'superadmin',
      step: '11',
      label: 'SuperAdmin',
      icon: 'crown',
      badge: 'ADMIN',
    });
  }

  const allItems = navGroups.flatMap((g) => g.items);
  const currentItem = allItems.find((i) => i.id === activeTab);
  const currentTitle = currentItem ? `${currentItem.step} · ${currentItem.label}` : 'Painel';

  const handleSelect = (id: AppTab) => {
    onSelectTab(id);
    setMobileMenuOpen(false);
  };

  const trialDaysLeft = tenant?.trialEndsAt
    ? Math.max(0, Math.ceil((new Date(tenant.trialEndsAt).getTime() - Date.now()) / 86400000))
    : null;

  const statusColor =
    tenant?.subscriptionStatus === 'ACTIVE'
      ? 'success'
      : tenant?.subscriptionStatus === 'TRIAL'
      ? 'warning'
      : 'danger';

  const initials = (user?.name || 'NW')
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  return (
    <div className="min-h-screen flex bg-[var(--background)] text-[var(--foreground)]">
      <a href="#main-content" className="nwa-skip-link">
        Pular para o conteúdo principal
      </a>

      {/* Mobile Backdrop */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          />
        )}
      </AnimatePresence>

      {/* Studio Navigation Rail — truly fixed on all viewports with desktop retract mode */}
      <aside
        aria-label="Menu principal"
        className={`fixed inset-y-0 left-0 z-40 h-[100dvh] w-[276px] sm:w-[284px] ${
          sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-[260px]'
        } shrink-0 flex flex-col bg-[var(--surface)] border-r border-[var(--border)] select-none t-sidebar-motion transition-[transform,width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand (Pinned Top) */}
        <div
          className={`h-16 px-4 ${
            sidebarCollapsed ? 'lg:px-0 lg:justify-center' : 'justify-between'
          } flex items-center justify-between border-b border-[var(--border)] shrink-0`}
        >
          <button
            type="button"
            onClick={() => handleSelect('overview')}
            className={`flex items-center gap-2.5 min-w-0 text-left cursor-pointer rounded-[10px] py-1 ${
              sidebarCollapsed ? 'lg:w-10 lg:h-10 lg:p-0 lg:gap-0 lg:justify-center lg:mx-auto' : ''
            }`}
            aria-label="Ir para Visão Geral"
            title={tenant?.customBrandName || 'NexusWA'}
          >
            <img
              src={tenant?.customLogoUrl || '/nexuswa-logo.png'}
              alt={tenant?.customBrandName || 'NexusWA'}
              className="w-9 h-9 object-contain shrink-0 select-none rounded-md"
            />
            <div className={`min-w-0 ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
              <div className="text-sm font-bold tracking-tight text-[var(--foreground)] leading-none truncate">
                {tenant?.customBrandName || 'NexusWA'}
              </div>
              <div className="text-[11px] text-[var(--muted)] truncate mt-1">
                {tenant?.name || 'Workspace'}
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Fechar menu lateral"
            className="lg:hidden m-btn nwa-touch flex items-center justify-center rounded-[10px] text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-secondary)] cursor-pointer"
          >
            <AnimatedIconsax name="close" size={18} />
          </button>
        </div>

        {/* Navigation Groups (Only nav scrolls inside fixed rail if viewport is short) */}
        <nav
          aria-label="Navegação do painel"
          className={`flex-1 min-h-0 px-3 py-3 overflow-y-auto overflow-x-hidden ${
            sidebarCollapsed ? 'lg:px-0 lg:py-3 lg:space-y-2 lg-no-scrollbar' : 'space-y-4'
          }`}
        >
          {onOpenOnboarding && (
            <button
              type="button"
              data-collapsed={sidebarCollapsed ? 'true' : undefined}
              onClick={() => {
                onOpenOnboarding();
                setMobileMenuOpen(false);
              }}
              aria-label="Abrir Configuração Guiada"
              title={sidebarCollapsed ? 'Configuração Guiada' : 'Abrir assistente sequencial de configuração'}
              className={`m-nav-item w-full min-h-[38px] flex items-center px-3 py-2 rounded-[10px] text-xs font-semibold bg-[var(--accent)]/12 text-[var(--accent)] border border-[var(--accent)]/30 hover:bg-[var(--accent)]/18 cursor-pointer ${
                sidebarCollapsed
                  ? 'lg:w-10 lg:h-10 lg:min-h-[40px] lg:mx-auto lg:justify-center lg:px-0 lg:py-0'
                  : 'justify-between gap-2'
              }`}
            >
              <span className={`flex items-center gap-2 min-w-0 ${sidebarCollapsed ? 'lg:gap-0 lg:justify-center' : ''}`}>
                <AnimatedIconsax name="flash" size={18} variant="Bulk" className="shrink-0" />
                <span className={`truncate ${sidebarCollapsed ? 'lg:hidden' : ''}`}>Configuração Guiada</span>
              </span>
              {!sidebarCollapsed && (
                <AnimatedIconsax name="arrowRight" size={14} className="shrink-0 opacity-80" />
              )}
            </button>
          )}
          {onOpenInstallModal && (
            <button
              type="button"
              data-collapsed={sidebarCollapsed ? 'true' : undefined}
              onClick={() => {
                onOpenInstallModal();
                setMobileMenuOpen(false);
              }}
              aria-label="Instalar App no Celular ou PC"
              title={sidebarCollapsed ? 'Instalar App' : 'Instalar painel como App no Celular ou PC (PWA)'}
              className={`m-nav-item w-full min-h-[36px] flex items-center px-3 py-2 rounded-[10px] text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/18 cursor-pointer ${
                sidebarCollapsed
                  ? 'lg:w-10 lg:h-10 lg:min-h-[40px] lg:mx-auto lg:justify-center lg:px-0 lg:py-0'
                  : 'justify-between gap-2'
              }`}
            >
              <span className={`flex items-center gap-2 min-w-0 ${sidebarCollapsed ? 'lg:gap-0 lg:justify-center' : ''}`}>
                <AnimatedIconsax name="mobile" size={18} className="shrink-0" />
                <span className={`truncate ${sidebarCollapsed ? 'lg:hidden' : ''}`}>Instalar App</span>
              </span>
              {!sidebarCollapsed && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-emerald-500/15 border border-emerald-500/30 shrink-0">
                  PWA
                </span>
              )}
            </button>
          )}
          {navGroups.map((group, groupIdx) => {
            const isHiddenItems = Boolean(group.collapsible && !advancedOpen && !sidebarCollapsed);
            return (
            <div key={group.section} className="space-y-1">
              {group.collapsible ? (
                <button
                  type="button"
                  onClick={() => setAdvancedOpen((prev) => !prev)}
                  className={`w-full px-2.5 pb-1 text-xs font-semibold uppercase tracking-wider text-[var(--muted)] hover:text-[var(--foreground)] flex items-center justify-between gap-2 cursor-pointer ${
                    sidebarCollapsed ? 'lg:hidden' : ''
                  }`}
                >
                  <span>{group.section}</span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-[var(--surface-secondary)] text-[var(--muted)] border border-[var(--border)]">
                    <span>{advancedOpen ? 'Ocultar' : 'Abrir'}</span>
                    <AnimatedIconsax name={advancedOpen ? 'arrowDown' : 'arrowRight'} size={11} />
                  </span>
                </button>
              ) : (
                <div
                  className={`px-2.5 pb-1 text-xs font-semibold uppercase tracking-wider text-[var(--muted)] flex items-center justify-between gap-2 ${
                    sidebarCollapsed ? 'lg:hidden' : ''
                  }`}
                >
                  <span>{group.section}</span>
                </div>
              )}
              {sidebarCollapsed && groupIdx > 0 && (
                <div className="hidden lg:block w-7 mx-auto my-2 border-t border-[var(--border)]/80" aria-hidden="true" />
              )}
              {group.collapsible ? (
                <AnimatePresence initial={false}>
                  {!isHiddenItems && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                      className="space-y-1 overflow-hidden"
                    >
                      {group.items.map((item) => {
                        const active = activeTab === item.id;
                        const fullLabel = `${item.step} · ${item.label}`;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            data-collapsed={sidebarCollapsed ? 'true' : undefined}
                            aria-current={active ? 'page' : undefined}
                            aria-label={item.badge ? `${fullLabel} (${item.badge})` : fullLabel}
                            title={sidebarCollapsed ? (item.badge ? `${fullLabel} (${item.badge})` : fullLabel) : undefined}
                            onClick={() => handleSelect(item.id)}
                            className={`m-nav-item relative w-full min-h-[40px] flex items-center justify-between px-2.5 py-2 rounded-[10px] text-[13px] cursor-pointer ${
                              sidebarCollapsed
                                ? 'lg:w-10 lg:h-10 lg:min-h-[40px] lg:mx-auto lg:justify-center lg:px-0 lg:py-0'
                                : ''
                            } ${
                              active
                                ? 'text-[var(--foreground)] font-semibold'
                                : 'text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-secondary)]/60 font-medium'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="studio-sidebar-pill"
                                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                className="absolute inset-0 rounded-[10px] bg-[var(--surface-secondary)] border border-[var(--accent)]/40"
                              />
                            )}
                            <span
                              className={`relative z-10 flex items-center gap-2 min-w-0 ${
                                sidebarCollapsed ? 'lg:justify-center lg:gap-0' : ''
                              }`}
                            >
                              <span
                                className={`w-5 h-5 rounded-md text-[10px] font-mono font-bold flex items-center justify-center shrink-0 ${
                                  sidebarCollapsed ? 'lg:hidden' : ''
                                } ${
                                  active
                                    ? 'bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/35'
                                    : 'bg-[var(--surface-secondary)] text-[var(--muted)] border border-[var(--border)]'
                                }`}
                              >
                                {item.step}
                              </span>
                              <AnimatedIconsax
                                name={item.icon}
                                size={18}
                                variant={active ? 'Bulk' : 'Linear'}
                                className={active ? 'text-[var(--accent)] shrink-0' : 'shrink-0'}
                              />
                              <span className={`truncate ${sidebarCollapsed ? 'lg:hidden' : ''}`}>{item.label}</span>
                            </span>
                            <span className={`relative z-10 flex items-center gap-1.5 shrink-0 ${sidebarCollapsed ? 'lg:contents' : ''}`}>
                              {item.badge && (
                                <>
                                  <span
                                    className={`relative z-10 shrink-0 px-2 py-0.5 text-[11px] font-semibold rounded-md bg-[var(--surface-tertiary)] text-[var(--foreground)] border border-[var(--border)] ${
                                      sidebarCollapsed ? 'lg:hidden' : ''
                                    }`}
                                  >
                                    {item.badge}
                                  </span>
                                  {sidebarCollapsed && (
                                    <span
                                      aria-hidden="true"
                                      className="hidden lg:block absolute right-1.5 top-1.5 w-2 h-2 rounded-full bg-[var(--accent)] z-20"
                                    />
                                  )}
                                </>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              ) : (
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const active = activeTab === item.id;
                    const fullLabel = `${item.step} · ${item.label}`;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-collapsed={sidebarCollapsed ? 'true' : undefined}
                        aria-current={active ? 'page' : undefined}
                        aria-label={item.badge ? `${fullLabel} (${item.badge})` : fullLabel}
                        title={sidebarCollapsed ? (item.badge ? `${fullLabel} (${item.badge})` : fullLabel) : undefined}
                        onClick={() => handleSelect(item.id)}
                        className={`m-nav-item relative w-full min-h-[40px] flex items-center justify-between px-2.5 py-2 rounded-[10px] text-[13px] cursor-pointer ${
                          sidebarCollapsed
                            ? 'lg:w-10 lg:h-10 lg:min-h-[40px] lg:mx-auto lg:justify-center lg:px-0 lg:py-0'
                            : ''
                        } ${
                          active
                            ? 'text-[var(--foreground)] font-semibold'
                            : 'text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-secondary)]/60 font-medium'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="studio-sidebar-pill"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-[10px] bg-[var(--surface-secondary)] border border-[var(--accent)]/40"
                          />
                        )}
                        <span
                          className={`relative z-10 flex items-center gap-2 min-w-0 ${
                            sidebarCollapsed ? 'lg:justify-center lg:gap-0' : ''
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-md text-[10px] font-mono font-bold flex items-center justify-center shrink-0 ${
                              sidebarCollapsed ? 'lg:hidden' : ''
                            } ${
                              active
                                ? 'bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/35'
                                : 'bg-[var(--surface-secondary)] text-[var(--muted)] border border-[var(--border)]'
                            }`}
                          >
                            {item.step}
                          </span>
                          <AnimatedIconsax
                            name={item.icon}
                            size={18}
                            variant={active ? 'Bulk' : 'Linear'}
                            className={active ? 'text-[var(--accent)] shrink-0' : 'shrink-0'}
                          />
                          <span className={`truncate ${sidebarCollapsed ? 'lg:hidden' : ''}`}>{item.label}</span>
                        </span>
                        <span className={`relative z-10 flex items-center gap-1.5 shrink-0 ${sidebarCollapsed ? 'lg:contents' : ''}`}>
                          {item.readiness && (
                            <span
                              title={item.readinessTitle}
                              aria-label={item.readinessTitle}
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                sidebarCollapsed ? 'lg:absolute lg:top-1.5 lg:right-1.5 lg:z-20' : ''
                              } ${item.readiness === 'ready' ? 'bg-emerald-500' : 'bg-amber-400'}`}
                            />
                          )}
                          {item.id === 'reviews' ? (
                            <>
                              <span className={sidebarCollapsed ? 'lg:hidden' : 'inline-flex'}>
                                <NotificationBadge
                                  open={pendingReviewCount > 0}
                                  className="relative z-10 shrink-0"
                                >
                                  <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/35">
                                    {item.badge}
                                  </span>
                                </NotificationBadge>
                              </span>
                              {sidebarCollapsed && pendingReviewCount > 0 && (
                                <span
                                  aria-hidden="true"
                                  className="hidden lg:flex absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-[var(--accent)] ring-2 ring-[var(--surface)] z-20"
                                />
                              )}
                            </>
                          ) : (
                            item.badge && (
                              <>
                                <span
                                  className={`relative z-10 shrink-0 px-2 py-0.5 text-[11px] font-semibold rounded-md bg-[var(--surface-tertiary)] text-[var(--foreground)] border border-[var(--border)] ${
                                    sidebarCollapsed ? 'lg:hidden' : ''
                                  }`}
                                >
                                  {item.badge}
                                </span>
                                {sidebarCollapsed && (
                                  <span
                                    aria-hidden="true"
                                    className={`hidden lg:block absolute right-1.5 w-2 h-2 rounded-full bg-[var(--accent)] z-20 ${
                                      item.readiness ? 'bottom-1.5' : 'top-1.5'
                                    }`}
                                  />
                                )}
                              </>
                            )
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            );
          })}
        </nav>

        {/* Plan & User Footer (Pinned Fixed Bottom — never moves on scroll) */}
        <div
          className={`p-3 ${
            sidebarCollapsed ? 'lg:px-0 lg:py-3 lg:space-y-2' : 'space-y-2.5'
          } border-t border-[var(--border)] shrink-0 mt-auto bg-[var(--surface)]`}
        >
          {user?.role === 'SUPER_ADMIN' && adminTenants.length > 0 && (
            <div className="md:hidden">
              <label className="block text-[11px] font-medium text-[var(--muted)] mb-1">Workspace ativo</label>
              <select
                value={isImpersonating && effectiveTenantId ? effectiveTenantId : ''}
                onChange={(e) => {
                  const val = e.target.value;
                  impersonateTenant(val ? val : null);
                }}
                aria-label="Selecionar workspace"
                className="w-full px-2.5 py-2 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"
              >
                <option value="">Meu Workspace (Master)</option>
                {adminTenants
                  .filter((t) => t.id !== user.tenantId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.ownerName})
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div
            title={`${plan?.name || 'NexusWA SaaS'} — ${tenant?.subscriptionStatus || 'ATIVO'}`}
            className={`p-3 ${
              sidebarCollapsed
                ? 'lg:w-10 lg:h-10 lg:mx-auto lg:p-0 lg:flex lg:items-center lg:justify-center lg:rounded-[10px]'
                : 'rounded-xl'
            } bg-[var(--surface-secondary)]/70 border border-[var(--border)]`}
          >
            <div
              className={`flex items-center justify-between gap-2 ${
                sidebarCollapsed ? 'lg:justify-center lg:w-full lg:gap-0' : ''
              }`}
            >
              <span className={`text-[11px] font-medium text-[var(--muted)] ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
                Plano
              </span>
              <Chip
                size="sm"
                color={statusColor}
                variant="soft"
                className={`text-[11px] font-semibold ${sidebarCollapsed ? 'lg:px-1.5 lg:text-[10px]' : ''}`}
              >
                {sidebarCollapsed ? (
                  <>
                    <span className="lg:hidden">{tenant?.subscriptionStatus || 'ATIVO'}</span>
                    <span className="hidden lg:inline">
                      {(tenant?.subscriptionStatus || 'OK').slice(0, 3)}
                    </span>
                  </>
                ) : (
                  tenant?.subscriptionStatus || 'ATIVO'
                )}
              </Chip>
            </div>
            <div
              className={`text-xs font-semibold text-[var(--foreground)] mt-1 truncate ${
                sidebarCollapsed ? 'lg:hidden' : ''
              }`}
            >
              {plan?.name || 'NexusWA SaaS'}
            </div>
            {tenant?.subscriptionStatus === 'TRIAL' && trialDaysLeft !== null && (
              <div className={`text-[11px] text-amber-500 mt-1 ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
                Teste expira em {trialDaysLeft} dia(s)
              </div>
            )}
          </div>

          <div
            className={`flex items-center justify-between gap-2 px-1 pt-0.5 ${
              sidebarCollapsed ? 'lg:flex-col lg:items-center lg:gap-2 lg:px-0 lg:pt-0' : ''
            }`}
          >
            <div
              title={user?.name ? `${user.name} (${user.email})` : 'Usuário'}
              className={`flex items-center gap-2.5 min-w-0 ${sidebarCollapsed ? 'lg:gap-0 lg:justify-center' : ''}`}
            >
              <div
                className={`w-8 h-8 ${
                  sidebarCollapsed ? 'lg:w-10 lg:h-10 lg:rounded-[10px]' : 'rounded-full'
                } bg-[var(--surface-tertiary)] border border-[var(--border)] flex items-center justify-center text-[11px] font-bold text-[var(--foreground)] shrink-0`}
              >
                {initials}
              </div>
              <div className={`min-w-0 ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
                <div className="text-xs font-semibold text-[var(--foreground)] truncate">
                  {user?.name}
                </div>
                <div className="text-[11px] text-[var(--muted)] truncate">{user?.email}</div>
              </div>
            </div>
            <div
              className={`flex items-center gap-2 shrink-0 ${
                sidebarCollapsed ? 'lg:flex-col lg:gap-2' : ''
              }`}
            >
              <button
                type="button"
                onClick={openSecurityModal}
                aria-label="Segurança 2FA, Alertas e White-Label"
                title="Segurança (2FA), Alertas & White-Label"
                className={`m-btn w-9 h-9 ${
                  sidebarCollapsed ? 'lg:w-10 lg:h-10' : ''
                } flex items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface-secondary)]/60 text-[var(--muted)] hover:text-[var(--accent)] hover:border-[var(--accent)]/40 cursor-pointer`}
              >
                <AnimatedIconsax name="shieldSecurity" size={18} />
              </button>
              <button
                type="button"
                onClick={logout}
                aria-label="Sair da conta"
                title="Sair da Conta"
                className={`m-btn w-9 h-9 ${
                  sidebarCollapsed ? 'lg:w-10 lg:h-10' : ''
                } flex items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface-secondary)]/60 text-[var(--muted)] hover:text-rose-500 hover:border-rose-500/40 cursor-pointer`}
              >
                <AnimatedIconsax name="logout" size={18} />
              </button>
            </div>
          </div>
        </div>
      </aside>
      <WorkspaceSecurityModal open={isSecurityOpen} onClose={closeSecurityModal} />

      {/* Main Column — offsets cleanly beside fixed rail & stretches edge-to-edge */}
      <div
        className={`flex-1 flex flex-col min-w-0 w-full t-sidebar-motion transition-[padding-left] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-[260px]'
        }`}
      >
        {/* Solid Edge-Aligned Sticky Top Header (Taste Skill Nav Rule: opaque ground, 1px hairline, equal edges) */}
        <header className="sticky top-0 z-20 h-16 bg-[var(--surface)] border-b border-[var(--border)] shrink-0">
          <div className="h-full w-full px-3 sm:px-5 lg:px-6 xl:px-8 flex items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label={mobileMenuOpen ? 'Fechar navegação' : 'Abrir navegação'}
                aria-expanded={mobileMenuOpen}
                className="lg:hidden m-btn nwa-touch shrink-0 flex items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface-secondary)] text-[var(--foreground)] cursor-pointer"
              >
                <IconSwap
                  active={mobileMenuOpen ? 'b' : 'a'}
                  iconA={<AnimatedIconsax name="menu" size={18} />}
                  iconB={<AnimatedIconsax name="close" size={18} />}
                />
              </button>
              <button
                type="button"
                onClick={toggleSidebarCollapsed}
                aria-label={sidebarCollapsed ? 'Expandir barra lateral' : 'Retrair barra lateral'}
                aria-expanded={!sidebarCollapsed}
                title={sidebarCollapsed ? 'Expandir barra lateral' : 'Retrair barra lateral'}
                className="hidden lg:flex m-btn w-9 h-9 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface-secondary)] text-[var(--muted)] hover:text-[var(--foreground)] hover:border-[var(--accent)]/40 cursor-pointer"
              >
                <IconSwap
                  active={sidebarCollapsed ? 'b' : 'a'}
                  iconA={<AnimatedIconsax name="sidebarLeft" size={17} />}
                  iconB={<AnimatedIconsax name="sidebarRight" size={17} />}
                />
              </button>
              <div className="flex items-center gap-2 text-xs sm:text-[13px] text-[var(--muted)] min-w-0">
                <span className="hidden xl:inline font-medium truncate max-w-[150px]">
                  {tenant?.customBrandName || tenant?.name || 'NexusWA'}
                </span>
                <span className="hidden xl:inline opacity-40" aria-hidden="true">/</span>
                <span className="font-semibold text-[var(--foreground)] truncate">
                  <TextStatesSwap text={currentTitle} />
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              {user?.role === 'SUPER_ADMIN' && adminTenants.length > 0 && (
                <div className="hidden md:flex items-center gap-2">
                  <span className="hidden 2xl:inline text-xs text-[var(--muted)] font-medium">Workspace:</span>
                  <select
                    value={isImpersonating && effectiveTenantId ? effectiveTenantId : ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      impersonateTenant(val ? val : null);
                    }}
                    aria-label="Selecionar workspace de cliente"
                    className="h-9 px-2.5 rounded-[10px] bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)] max-w-[165px] xl:max-w-[190px] truncate cursor-pointer"
                    title="Selecionar cliente para administrar o sistema dele (APIs privadas ocultas)"
                  >
                    <option value="">Meu Workspace (Master)</option>
                    {adminTenants
                      .filter((t) => t.id !== user.tenantId)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.ownerName})
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                disabled={killSwitchBusy}
                onClick={() => handleToggleGlobalKillSwitch(!killSwitch.active)}
                aria-label={
                  killSwitch.active
                    ? 'Bot Pausado Globalmente. Clique para retomar.'
                    : 'Ativar Pausa de Emergência Global do Bot'
                }
                title={
                  killSwitch.active
                    ? 'Bot PAUSADO globalmente (Kill Switch ativo). Clique para retomar em todos os grupos.'
                    : 'Botão de Emergência (Kill Switch): pausa imediatamente o bot em todos os grupos caso ocorra qualquer anomalia.'
                }
                className={`m-btn inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-[10px] border text-xs font-bold cursor-pointer transition ${
                  killSwitch.active
                    ? 'bg-rose-600 text-white border-rose-500 animate-pulse'
                    : 'bg-rose-500/10 border-rose-500/35 text-rose-400 hover:bg-rose-500/20'
                }`}
              >
                <AnimatedIconsax name="shieldSecurity" size={15} />
                <span className="hidden lg:inline">
                  {killSwitchBusy ? '...' : killSwitch.active ? 'BOT PAUSADO' : 'Pausa Geral'}
                </span>
              </button>

              <NotificationBellButton onSelectTab={(tab) => onSelectTab(tab)} />

              {pendingReviewCount > 0 && (
                <button
                  type="button"
                  onClick={() => onSelectTab('reviews')}
                  aria-label={`${pendingReviewCount} revisões manuais pendentes. Abrir revisões.`}
                  className="m-btn hidden sm:inline-flex items-center gap-2 h-9 px-3 rounded-[10px] bg-amber-500/12 border border-amber-500/35 hover:bg-amber-500/20 text-xs font-semibold text-amber-300 cursor-pointer relative"
                >
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
                  <span>Revisões</span>
                  <NotificationBadge open={pendingReviewCount > 0}>
                    <span className="px-1.5 py-0.5 text-[11px] font-bold rounded-full bg-amber-500 text-black leading-none">
                      {pendingReviewCount}
                    </span>
                  </NotificationBadge>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  setUiExperienceMode(uiExperienceMode === 'simple' ? 'advanced' : 'simple')
                }
                aria-label={`Alternar modo de interface (atual: ${
                  uiExperienceMode === 'simple' ? 'Modo Fácil Guiado' : 'Modo Avançado Completo'
                })`}
                title={
                  uiExperienceMode === 'simple'
                    ? 'Modo Fácil ativo: exibe guias passo a passo. Clique para liberar ferramentas avançadas em destaque.'
                    : 'Modo Avançado ativo: exibe controles técnicos completos. Clique para voltar ao Modo Fácil.'
                }
                className={`m-btn inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-[10px] border text-xs font-semibold cursor-pointer ${
                  uiExperienceMode === 'simple'
                    ? 'bg-sky-500/12 border-sky-500/35 text-sky-400 hover:bg-sky-500/20'
                    : 'bg-[var(--surface-secondary)] border-[var(--border)] text-[var(--foreground)] hover:border-[var(--accent)]/40'
                }`}
              >
                <AnimatedIconsax
                  name={uiExperienceMode === 'simple' ? 'magic' : 'code'}
                  size={15}
                />
                <span className="hidden md:inline">
                  {uiExperienceMode === 'simple' ? 'Modo Fácil' : 'Avançado'}
                </span>
              </button>

              <AccentColorSelector accentColor={accentColor} onSelect={setAccentColor} />
              <ThemeTogglerButton darkMode={darkMode} onToggle={toggleDarkMode} />
            </div>
          </div>
        </header>

        {killSwitch.active && (
          <div className="bg-rose-600/15 border-b border-rose-500/50 px-3 sm:px-5 lg:px-6 xl:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-rose-300 font-semibold">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping shrink-0" />
              <span>
                <strong>MODO EMERGÊNCIA (KILL SWITCH ATIVO):</strong> Todos os 11 subsistemas (IA, Grupos, PV/Anti-PV, Ligações, Aprovações, Postagens, Chuva Gold, Workflows, VIP, Omnichannel e Fila de Envio) estão congelados.
                {killSwitch.reason ? ` Motivo: ${killSwitch.reason}` : ''}
                {killSwitch.activatedBy ? ` • Por: ${killSwitch.activatedBy}` : ''}
              </span>
            </div>
            <Button
              size="sm"
              variant="danger"
              isDisabled={killSwitchBusy}
              onPress={() => handleToggleGlobalKillSwitch(false)}
              className="rounded-lg text-xs font-bold"
            >
              {killSwitchBusy ? 'Retomando...' : 'Retomar Bot Agora'}
            </Button>
          </div>
        )}

        {isImpersonating && (
          <div className="bg-[var(--surface-secondary)] border-b border-[var(--accent)]/30 px-3 sm:px-5 lg:px-6 xl:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-medium text-[var(--foreground)]">
              <AnimatedIconsax name="crown" size={16} className="text-[var(--accent)]" />
              <span>
                Administrando sistema de: <strong>{tenant?.name}</strong> —{' '}
                <span className="text-[var(--muted)]">
                  Modo Admin ativo (chaves de API privadas do cliente ocultas por segurança)
                </span>
              </span>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onPress={() => impersonateTenant(null)}
              className="rounded-lg text-xs font-semibold"
            >
              Voltar ao Meu Workspace
            </Button>
          </div>
        )}

        {!operational.allowed && activeTab !== 'billing' && activeTab !== 'superadmin' && (
          <div className="bg-rose-500/10 border-b border-rose-500/25 px-3 sm:px-5 lg:px-6 xl:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-rose-500 font-medium">
              <AnimatedIconsax name="warning" size={16} />
              <span>{operational.reason || 'Assinatura expirada ou suspensa.'}</span>
            </div>
            <Button
              size="sm"
              variant="danger"
              onPress={() => onSelectTab('billing')}
              className="rounded-lg text-xs font-semibold"
            >
              Regularizar Assinatura
            </Button>
          </div>
        )}

        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 w-full min-w-0 px-3 pt-4 pb-24 sm:px-5 sm:pt-5 sm:pb-24 md:pb-6 lg:px-6 lg:py-6 xl:px-8 outline-none overflow-x-hidden"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${activeTab}:${effectiveTenantId || 'self'}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.08 } }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Bottom Navigation Bar Mobile (ui-ux-pro-max: <= 5 destinos, toque >= 44x44px) */}
        <nav
          aria-label="Navegação rápida mobile"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-[var(--surface)]/95 backdrop-blur-md border-t border-[var(--border)] flex items-center justify-around px-1 pb-[env(safe-area-inset-bottom)]"
        >
          {(
            [
              { id: 'overview', label: 'Início', icon: 'cpuSetting' },
              { id: 'multichip', label: 'Chips', icon: 'mobileProg' },
              { id: 'groups', label: 'Grupos', icon: 'people' },
              { id: 'library_studies', label: 'PDFs', icon: 'book' },
            ] as const
          ).map((nav) => {
            const isAct = activeTab === nav.id;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => handleSelect(nav.id)}
                className={`relative nwa-touch flex flex-col items-center justify-center gap-0.5 px-3 py-1 rounded-xl text-[11px] font-semibold cursor-pointer ${
                  isAct ? 'text-[var(--accent)]' : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                }`}
              >
                {isAct && (
                  <motion.span
                    layoutId="mobile-nav-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-[var(--accent)]/12 border border-[var(--accent)]/30"
                  />
                )}
                <AnimatedIconsax name={nav.icon} size={18} variant={isAct ? 'Bulk' : 'Linear'} className="relative z-10" />
                <span className="relative z-10 leading-none">{nav.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Abrir todas as 13 opções"
            className="nwa-touch flex flex-col items-center justify-center gap-0.5 px-2 rounded-xl text-xs font-semibold text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
          >
            <AnimatedIconsax name="menu" size={18} />
            <span className="leading-none">Menu</span>
          </button>
        </nav>

        <RealtimeToastStack onSelectTab={(tab) => onSelectTab(tab)} />
      </div>
    </div>
  );
}
