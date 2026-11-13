import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Layout } from '@/components/Layout';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { apiFetch, setImpersonateTenantId, setStoredToken } from '@/services/api';
import type { AppTab } from '@/types';

const AiTab = lazy(() => import('@/pages/AiTab').then((m) => ({ default: m.AiTab })));
const AuthPage = lazy(() => import('@/pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const BillingTab = lazy(() => import('@/pages/BillingTab').then((m) => ({ default: m.BillingTab })));
const BlacklistTab = lazy(() => import('@/pages/BlacklistTab').then((m) => ({ default: m.BlacklistTab })));
const CommandsTab = lazy(() => import('@/pages/CommandsTab').then((m) => ({ default: m.CommandsTab })));
const GroupsTab = lazy(() => import('@/pages/GroupsTab').then((m) => ({ default: m.GroupsTab })));
const LogsTab = lazy(() => import('@/pages/LogsTab').then((m) => ({ default: m.LogsTab })));
const ModerationReviewTab = lazy(() =>
  import('@/pages/ModerationReviewTab').then((m) => ({ default: m.ModerationReviewTab }))
);
const MultiChipTab = lazy(() => import('@/pages/MultiChipTab').then((m) => ({ default: m.MultiChipTab })));
const OverviewTab = lazy(() => import('@/pages/OverviewTab').then((m) => ({ default: m.OverviewTab })));
const PresentationsTab = lazy(() =>
  import('@/pages/PresentationsTab').then((m) => ({ default: m.PresentationsTab }))
);
const SuperAdminTab = lazy(() => import('@/pages/SuperAdminTab').then((m) => ({ default: m.SuperAdminTab })));
const WebhooksTab = lazy(() => import('@/pages/WebhooksTab').then((m) => ({ default: m.WebhooksTab })));
const WorkflowsTab = lazy(() => import('@/pages/WorkflowsTab').then((m) => ({ default: m.WorkflowsTab })));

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
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-bold cursor-pointer"
              >
                Recarregar Página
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
  const { user, loading, refreshSession } = useAuth();
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('tab') as AppTab | null) || 'overview';
  });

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
    <Layout activeTab={activeTab} onSelectTab={setActiveTab}>
      <Suspense
        fallback={
          <div className="py-20 text-center text-xs text-[var(--muted)]">
            Carregando módulo...
          </div>
        }
      >
        {activeTab === 'overview' && <OverviewTab onNavigate={setActiveTab} />}
        {activeTab === 'multichip' && <MultiChipTab />}
        {activeTab === 'groups' && <GroupsTab onNavigate={setActiveTab} />}
        {activeTab === 'presentations' && <PresentationsTab />}
        {activeTab === 'blacklist' && <BlacklistTab />}
        {activeTab === 'reviews' && <ModerationReviewTab />}
        {activeTab === 'commands' && <CommandsTab />}
        {activeTab === 'ai' && <AiTab />}
        {activeTab === 'workflows' && <WorkflowsTab />}
        {activeTab === 'webhooks' && <WebhooksTab />}
        {activeTab === 'logs' && <LogsTab />}
        {activeTab === 'billing' && <BillingTab />}
        {activeTab === 'superadmin' && user.role === 'SUPER_ADMIN' && (
          <SuperAdminTab onImpersonated={() => setActiveTab('overview')} />
        )}
      </Suspense>
    </Layout>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </AppErrorBoundary>
  );
}
