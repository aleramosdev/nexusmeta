import React, { useState } from 'react';
import { useApp } from './context/AppContext';
import { Navbar } from './components/common/Navbar';
import { Sidebar } from './components/common/Sidebar';
import { TrialBanner } from './components/common/TrialBanner';
import { ToastContainer } from './components/common/ToastContainer';
import { ConfirmDialog } from './components/common/ConfirmDialog';
import { LoginView } from './components/auth/LoginView';
import { EasyModeCockpit } from './components/easy/EasyModeCockpit';

import { DashboardTab } from './components/tabs/DashboardTab';
import { MetaSocialTab } from './components/tabs/MetaSocialTab';
import { WhatsAppTab } from './components/tabs/WhatsAppTab';
import { InstancesTab } from './components/tabs/InstancesTab';
import { ProxiesTab } from './components/tabs/ProxiesTab';
import { PromotionsTab } from './components/tabs/PromotionsTab';
import { GroupsTab } from './components/tabs/GroupsTab';
import { GroupAdminTab } from './components/tabs/GroupAdminTab';
import { ListsTab } from './components/tabs/ListsTab';
import { QueueTab } from './components/tabs/QueueTab';
import { AITab } from './components/tabs/AITab';
import { NotificationsTab } from './components/tabs/NotificationsTab';
import { ApiKeysTab } from './components/tabs/ApiKeysTab';
import { HistoryTab } from './components/tabs/HistoryTab';
import { AnalyticsTab } from './components/tabs/AnalyticsTab';
import { UsersTab } from './components/tabs/UsersTab';
import { SettingsTab } from './components/tabs/SettingsTab';
import { FirstRunWizard } from './components/setup/FirstRunWizard';
import { CookieConsentBanner } from './components/common/CookieConsentBanner';
import { LegalComplianceModal } from './components/common/LegalComplianceModal';
import { api } from './services/api';
import { Spinner } from '@heroui/react';
import { ShieldCheck } from 'lucide-react';

export const App: React.FC = () => {
  const {
    activeTab,
    userMode,
    isAuthenticated,
    isAuthChecking,
    login,
    isSetupWizardOpen,
    closeSetupWizard,
    refreshAll,
  } = useApp();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Legal & LGPD Compliance Modal State
  const [showLegalModal, setShowLegalModal] = useState(false);
  const [legalTab, setLegalTab] = useState<'privacy' | 'terms' | 'refund' | 'lgpd' | 'company' | 'accessibility'>('privacy');

  const openLegalModalWithTab = (tab: 'privacy' | 'terms' | 'refund' | 'lgpd' | 'company' | 'accessibility') => {
    setLegalTab(tab);
    setShowLegalModal(true);
  };

  if (isAuthChecking) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-slate-50 dark:bg-[#090a0f] gap-3">
        <Spinner size="lg" color="accent" />
        <p className="text-xs text-slate-500 font-medium">
          Verificando credenciais e sessão criptografada...
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <LoginView />
        <ToastContainer />
      </>
    );
  }

  if (isSetupWizardOpen) {
    return (
      <>
        <FirstRunWizard
          onComplete={async () => {
            closeSetupWizard();
            await refreshAll();
          }}
          onSkip={async () => {
            try {
              await api.completeSetup({});
            } catch (e) {
              // ignore
            }
            closeSetupWizard();
            await refreshAll();
          }}
        />
        <ToastContainer />
      </>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 antialiased selection:bg-emerald-500/30 selection:text-emerald-400 dark:selection:text-emerald-300 transition-colors duration-200">
      <Navbar onToggleSidebarMobile={() => setMobileSidebarOpen(true)} />
      <TrialBanner />

      <div className="flex flex-1 overflow-hidden">
        <Sidebar
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />

        <main className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden px-3 sm:px-6 lg:px-8 py-4 sm:py-6 w-full max-w-[1720px] mx-auto flex flex-col justify-between">
          <div className="space-y-6">
            {userMode === 'simple' && activeTab === 'dashboard' && <EasyModeCockpit />}
            {userMode !== 'simple' && activeTab === 'dashboard' && <DashboardTab />}
            {activeTab === 'meta-social' && <MetaSocialTab />}
            {activeTab === 'whatsapp' && <WhatsAppTab />}
            {activeTab === 'instances' && <InstancesTab />}
            {activeTab === 'proxies' && <ProxiesTab />}
            {activeTab === 'promotions' && <PromotionsTab />}
            {activeTab === 'groups' && <GroupsTab />}
            {activeTab === 'group-admin' && <GroupAdminTab />}
            {activeTab === 'lists' && <ListsTab />}
            {activeTab === 'queue' && <QueueTab />}
            {activeTab === 'ai' && <AITab />}
            {activeTab === 'notifications' && <NotificationsTab />}
            {activeTab === 'api-keys' && <ApiKeysTab />}
            {activeTab === 'history' && <HistoryTab />}
            {activeTab === 'analytics' && <AnalyticsTab />}
            {activeTab === 'users' && <UsersTab />}
            {activeTab === 'settings' && <SettingsTab />}
          </div>

          {/* Rodapé Institucional, Jurídico e LGPD */}
          <footer className="mt-12 pt-6 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex flex-col md:flex-row items-center justify-between gap-4 pb-4">
              <div className="flex items-center gap-2 text-center md:text-left">
                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  &copy; {new Date().getFullYear()} Auto-Publisher &amp; Defense Platform. Plataforma em conformidade com a LGPD (Lei 13.709/2018) e Marco Civil da Internet.
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 font-medium">
                <button
                  type="button"
                  onClick={() => openLegalModalWithTab('privacy')}
                  className="hover:text-emerald-600 dark:hover:text-emerald-400 underline-offset-4 hover:underline transition-colors cursor-pointer"
                >
                  Politica de Privacidade
                </button>
                <span>&bull;</span>
                <button
                  type="button"
                  onClick={() => openLegalModalWithTab('terms')}
                  className="hover:text-emerald-600 dark:hover:text-emerald-400 underline-offset-4 hover:underline transition-colors cursor-pointer"
                >
                  Termos de Servico
                </button>
                <span>&bull;</span>
                <button
                  type="button"
                  onClick={() => openLegalModalWithTab('refund')}
                  className="hover:text-emerald-600 dark:hover:text-emerald-400 underline-offset-4 hover:underline transition-colors cursor-pointer"
                >
                  Politica de Reembolso (CDC)
                </button>
                <span>&bull;</span>
                <button
                  type="button"
                  onClick={() => openLegalModalWithTab('lgpd')}
                  className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline underline-offset-4 transition-colors cursor-pointer"
                >
                  Canal LGPD (Art. 18)
                </button>
                <span>&bull;</span>
                <button
                  type="button"
                  onClick={() => openLegalModalWithTab('company')}
                  className="hover:text-emerald-600 dark:hover:text-emerald-400 underline-offset-4 hover:underline transition-colors cursor-pointer"
                >
                  Dados da Empresa
                </button>
                <span>&bull;</span>
                <button
                  type="button"
                  onClick={() => openLegalModalWithTab('accessibility')}
                  className="hover:text-emerald-600 dark:hover:text-emerald-400 underline-offset-4 hover:underline transition-colors cursor-pointer"
                >
                  Acessibilidade (WCAG 2.1 AA)
                </button>
              </div>
            </div>
          </footer>
        </main>
      </div>

      {/* Cookie Consent Banner em Conformidade com LGPD */}
      <CookieConsentBanner
        onOpenLegalModal={(tab) => openLegalModalWithTab((tab as any) || 'privacy')}
      />

      {/* Central Juridica, LGPD, Reembolso e Acessibilidade */}
      <LegalComplianceModal
        isOpen={showLegalModal}
        onClose={() => setShowLegalModal(false)}
        initialTab={legalTab}
      />

      <ToastContainer />
      <ConfirmDialog />
    </div>
  );
};
