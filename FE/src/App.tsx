import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { Layout } from '@/components/Layout';
import { OnboardingWizardModal } from '@/components/modals/OnboardingWizardModal';
import { PwaInstallModal } from '@/components/modals/PwaInstallModal';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { apiFetch, setImpersonateTenantId, setStoredToken } from '@/services/api';
import { initPwaListeners, updateDocumentSeoForTab } from '@/services/pwa';
import type { AppTab, DeepNavigationTarget, OverviewSummary } from '@/types';

const AiTab = lazy(() => import('@/pages/AiTab').then((m) => ({ default: m.AiTab })));
const AuthPage = lazy(() => import('@/pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const BillingTab = lazy(() => import('@/pages/BillingTab').then((m) => ({ default: m.BillingTab })));
const CommandsTab = lazy(() => import('@/pages/CommandsTab').then((m) => ({ default: m.CommandsTab })));
const FaqTutorialsTab = lazy(() =>
  import('@/pages/FaqTutorialsTab').then((m) => ({ default: m.FaqTutorialsTab }))
);
const GroupsTab = lazy(() => import('@/pages/GroupsTab').then((m) => ({ default: m.GroupsTab })));
const IntegrationsHubTab = lazy(() =>
  import('@/pages/IntegrationsHubTab').then((m) => ({ default: m.IntegrationsHubTab }))
);
const LibraryStudiesTab = lazy(() =>
  import('@/pages/LibraryStudiesTab').then((m) => ({ default: m.LibraryStudiesTab }))
);
const LogsTab = lazy(() => import('@/pages/LogsTab').then((m) => ({ default: m.LogsTab })));
const ModerationReviewTab = lazy(() =>
  import('@/pages/ModerationReviewTab').then((m) => ({ default: m.ModerationReviewTab }))
);
const MultiChipTab = lazy(() => import('@/pages/MultiChipTab').then((m) => ({ default: m.MultiChipTab })));
const OverviewTab = lazy(() => import('@/pages/OverviewTab').then((m) => ({ default: m.OverviewTab })));
const PostsTab = lazy(() => import('@/pages/PostsTab').then((m) => ({ default: m.PostsTab })));
const SuperAdminTab = lazy(() => import('@/pages/SuperAdminTab').then((m) => ({ default: m.SuperAdminTab })));

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] flex items-center justify-center p-6">
          <div className="max-w-lg w-full rounded-2xl bg-[var(--surface)] border border-rose-500/40 p-6 space-y-4">
            <div className="text-base font-bold text-rose-500">
              Erro ao renderizar interface NexusWA
            </div>
            <div className="text-xs text-[var(--foreground)] bg-[var(--surface-secondary)] border border-[var(--border)] rounded-xl p-3 font-mono whitespace-pre-wrap break-words">
              {this.state.error.message || String(this.state.error)}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    if ('caches' in window) {
                      const keys = await caches.keys();
                      await Promise.all(keys.map((k) => caches.delete(k)));
                    }
                    if ('serviceWorker' in navigator) {
                      const regs = await navigator.serviceWorker.getRegistrations();
                      await Promise.all(regs.map((r) => r.unregister()));
                    }
                  } catch {}
                  window.location.reload();
                }}
                className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-bold cursor-pointer"
              >
                Recarregar Página (Limpar Cache)
              </button>
              <button
                type="button"
                onClick={() => {
                  setStoredToken(null);
                  setImpersonateTenantId(null);
                  window.location.href = '/';
                }}
                className="px-4 py-2 rounded-xl bg-[var(--surface-secondary)] text-[var(--foreground)] text-xs font-semibold border border-[var(--border)] cursor-pointer"
              >
                Limpar Sessão e Voltar ao Login
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppShell() {
  const { user, tenant, loading, refreshSession } = useAuth();
  const [navTarget, setNavTarget] = useState<DeepNavigationTarget | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    const openGroupId = params.get('openGroupId') || undefined;
    const openCommunityId = params.get('openCommunityId') || undefined;
    const subTab = params.get('subTab') || undefined;
    const filter = params.get('filter') || undefined;
    if (tabParam === 'presentations') return { subTab: 'presentations' };
    if (tabParam === 'blacklist') return { subTab: 'lists' };
    if (tabParam === 'webhooks') return { subTab: 'webhooks' };
    if (tabParam === 'workflows') return { subTab: 'workflows' };
    if (tabParam === 'omnichannel') return { subTab: 'omnichannel' };
    if (tabParam === 'mcp_setup') return { subTab: 'mcp' };
    if (openGroupId || openCommunityId || subTab || filter) {
      return { openGroupId, openCommunityId, subTab, filter };
    }
    return null;
  });
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    const tabParam = new URLSearchParams(window.location.search).get('tab') as AppTab | null;
    if (tabParam === 'presentations' || tabParam === 'blacklist') return 'reviews';
    if (tabParam === 'webhooks' || tabParam === 'workflows' || tabParam === 'omnichannel' || tabParam === 'mcp_setup') {
      return 'integrations';
    }
    return tabParam || 'overview';
  });
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const autoCheckedTenantRef = useRef<string | null>(null);

  useEffect(() => {
    updateDocumentSeoForTab(activeTab, tenant?.customBrandName);
  }, [activeTab, tenant?.customBrandName]);

  const handleNavigate = useCallback((tab: AppTab, target?: DeepNavigationTarget) => {
    if (target?.openSecurityModal) {
      setSecurityModalOpen(true);
      return;
    }
    if (target?.openPwaModal) {
      setInstallModalOpen(true);
      return;
    }
    if (tab === 'presentations') {
      setNavTarget({ ...target, subTab: 'presentations' });
      setActiveTab('reviews');
      return;
    }
    if (tab === 'blacklist') {
      setNavTarget({ ...target, subTab: 'lists' });
      setActiveTab('reviews');
      return;
    }
    if (tab === 'webhooks' || tab === 'workflows' || tab === 'omnichannel' || tab === 'mcp_setup') {
      setNavTarget({ ...target, subTab: tab === 'mcp_setup' ? 'mcp' : tab });
      setActiveTab('integrations');
      return;
    }
    setNavTarget(target ?? null);
    setActiveTab(tab);
  }, []);

  const consumeNavTarget = useCallback(() => {
    setNavTarget(null);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paypalSuccess = params.get('paypal') === 'success';
    const orderId = params.get('token');
    if (user && paypalSuccess && orderId) {
      apiFetch('/api/billing/checkout/paypal/capture', {
        method: 'POST',
        body: JSON.stringify({ orderId }),
      })
        .then(() => refreshSession())
        .catch(() => {});
      window.history.replaceState({}, '', '/?tab=billing');
    }
  }, [user, refreshSession]);

  useEffect(() => {
    if (!user || !tenant) return;
    if (user.role !== 'TENANT_OWNER' && user.role !== 'SUPER_ADMIN') return;
    const onboarding = tenant.globalSettings?.onboarding;
    if (onboarding?.completedAt || onboarding?.dismissedAt) return;
    if (autoCheckedTenantRef.current === tenant.id) return;
    autoCheckedTenantRef.current = tenant.id;

    apiFetch<{ overview: OverviewSummary }>('/api/overview')
      .then((res) => {
        const data = res?.overview;
        const connectedChips = data?.planUsage?.chips?.connected ?? 0;
        const aiReady = Boolean(data?.planUsage?.ai?.byokConfigured || tenant.hasCustomGeminiKey);
        const groupsTotal = data?.groupsSummary?.total ?? 0;
        if (connectedChips === 0 || !aiReady || groupsTotal === 0) {
          setOnboardingOpen(true);
        }
      })
      .catch(() => {
        // ignore initial overview check failures
      });
  }, [user, tenant]);

  const handleDismissOnboarding = async () => {
    try {
      await apiFetch('/api/groups/global-settings', {
        method: 'PATCH',
        body: JSON.stringify({
          onboarding: { dismissedAt: new Date().toISOString() },
        }),
      });
      await refreshSession();
    } catch {
      // allow closing even if request fails transiently
    } finally {
      setOnboardingOpen(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--background)] text-[var(--muted)] flex items-center justify-center text-sm">
        Inicializando NexusWA...
      </div>
    );
  }

  if (!user) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[var(--background)] text-[var(--muted)] flex items-center justify-center text-sm">
            Carregando tela de acesso...
          </div>
        }
      >
        <AuthPage />
      </Suspense>
    );
  }

  return (
    <Layout
      activeTab={activeTab}
      onSelectTab={(tab) => handleNavigate(tab)}
      onOpenOnboarding={() => setOnboardingOpen(true)}
      onOpenInstallModal={() => setInstallModalOpen(true)}
      securityModalOpen={securityModalOpen}
      onOpenSecurityModal={() => setSecurityModalOpen(true)}
      onCloseSecurityModal={() => setSecurityModalOpen(false)}
    >
      <Suspense
        fallback={
          <div className="py-20 text-center text-xs text-[var(--muted)]">
            Carregando módulo...
          </div>
        }
      >
        {activeTab === 'overview' && (
          <OverviewTab
            onNavigate={handleNavigate}
            onOpenOnboarding={() => setOnboardingOpen(true)}
            onOpenSecurityModal={() => setSecurityModalOpen(true)}
          />
        )}
        {activeTab === 'multichip' && (
          <MultiChipTab initialTarget={navTarget} onConsumeTarget={consumeNavTarget} />
        )}
        {activeTab === 'ai' && <AiTab onNavigate={handleNavigate} />}
        {activeTab === 'groups' && (
          <GroupsTab
            onNavigate={handleNavigate}
            initialTarget={navTarget}
            onConsumeTarget={consumeNavTarget}
          />
        )}
        {activeTab === 'library_studies' && (
          <LibraryStudiesTab
            onNavigate={handleNavigate}
            initialTarget={navTarget}
            onConsumeTarget={consumeNavTarget}
          />
        )}
        {activeTab === 'reviews' && (
          <ModerationReviewTab
            onNavigate={handleNavigate}
            initialTarget={navTarget}
            onConsumeTarget={consumeNavTarget}
          />
        )}
        {activeTab === 'commands' && (
          <CommandsTab
            initialTarget={navTarget}
            onConsumeTarget={consumeNavTarget}
            onNavigate={handleNavigate}
          />
        )}
        {activeTab === 'posts' && <PostsTab />}
        {activeTab === 'integrations' && (
          <IntegrationsHubTab
            onNavigate={handleNavigate}
            initialTarget={navTarget}
            onConsumeTarget={consumeNavTarget}
          />
        )}
        {activeTab === 'logs' && (
          <LogsTab initialTarget={navTarget} onConsumeTarget={consumeNavTarget} />
        )}
        {activeTab === 'billing' && <BillingTab />}
        {activeTab === 'faq' && (
          <FaqTutorialsTab
            initialTarget={navTarget}
            onConsumeTarget={consumeNavTarget}
            onNavigate={handleNavigate}
            onOpenInstallModal={() => setInstallModalOpen(true)}
            onOpenOnboarding={() => setOnboardingOpen(true)}
          />
        )}
        {activeTab === 'superadmin' && user.role === 'SUPER_ADMIN' && (
          <SuperAdminTab onImpersonated={() => handleNavigate('overview')} />
        )}
      </Suspense>
      <OnboardingWizardModal
        open={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
        onDismiss={handleDismissOnboarding}
        onNavigate={handleNavigate}
        onOpenSecurityModal={() => setSecurityModalOpen(true)}
      />
      <PwaInstallModal
        open={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        brandName={tenant?.customBrandName || tenant?.name}
      />
    </Layout>
  );
}

export default function App() {
  useEffect(() => {
    initPwaListeners();
  }, []);

  return (
    <MotionConfig reducedMotion="user" transition={{ type: 'spring', stiffness: 380, damping: 32 }}>
      <AppErrorBoundary>
        <AuthProvider>
          <AppShell />
        </AuthProvider>
      </AppErrorBoundary>
    </MotionConfig>
  );
}
