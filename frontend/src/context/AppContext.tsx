import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import type {
  AppConfig,
  PromotionItem,
  WhatsAppGroupTarget,
  GroupScheduleList,
  QueueItem,
  GroupSecurityConfig,
  GroupSecurityEvent,
  WhatsAppStatus,
  AutomationProgress,
  PerformanceMetrics,
  AppNotification,
  UserPublicProfile,
  LoginResponse,
} from '../types';
import { api, getAuthToken, setAuthToken, getTargetTenantId, setTargetTenantId } from '../services/api';
import { firestoreAuth } from '../services/firestoreAuth';

export type UserMode = 'simple' | 'advanced';

export type TabId =
  | 'dashboard'
  | 'meta-social'
  | 'whatsapp'
  | 'instances'
  | 'proxies'
  | 'promotions'
  | 'groups'
  | 'group-admin'
  | 'lists'
  | 'queue'
  | 'ai'
  | 'notifications'
  | 'api-keys'
  | 'history'
  | 'analytics'
  | 'users'
  | 'settings';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info' | 'warn';
  title: string;
  message: string;
}

interface ConfirmDialogState {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  isDanger?: boolean;
  onConfirm: () => void;
  onCancel?: () => void;
}

interface AppContextType {
  activeTab: TabId;
  setActiveTab: (tab: TabId) => void;
  userMode: UserMode;
  setUserMode: (mode: UserMode) => void;
  currentUser: UserPublicProfile | null;
  isAuthenticated: boolean;
  isAuthChecking: boolean;
  systemUsers: UserPublicProfile[];
  targetTenantId: string | null;
  switchTenant: (userId: string | null) => Promise<void>;
  login: (credentials: { username: string; password: string; deviceToken?: string; deviceName?: string; preferredChannel?: 'whatsapp' | 'email' | 'sms' | 'all' }) => Promise<LoginResponse>;
  complete2FA: (data: { tempToken: string; code: string; deviceToken?: string; deviceName?: string; rememberDevice?: boolean }) => Promise<LoginResponse>;
  completeLogin: (user: UserPublicProfile, token: string) => void;
  logout: () => Promise<void>;
  config: AppConfig | null;
  waStatus: WhatsAppStatus | null;
  promotions: PromotionItem[];
  targets: WhatsAppGroupTarget[];
  lists: GroupScheduleList[];
  queue: QueueItem[];
  queueProgress: AutomationProgress | null;
  metrics: PerformanceMetrics | null;
  groupSecurityConfig: GroupSecurityConfig | null;
  adminGroups: WhatsAppGroupTarget[];
  securityEvents: GroupSecurityEvent[];
  notifications: AppNotification[];
  toasts: ToastItem[];
  addToast: (toast: Omit<ToastItem, 'id'>) => void;
  removeToast: (id: string) => void;
  confirmDialog: ConfirmDialogState;
  showConfirm: (dialog: Omit<ConfirmDialogState, 'isOpen'>) => void;
  closeConfirm: () => void;
  refreshAll: () => Promise<void>;
  refreshWhatsApp: () => Promise<void>;
  refreshTargets: () => Promise<void>;
  refreshQueue: () => Promise<void>;
  refreshGroupAdmin: () => Promise<void>;
  isSetupWizardOpen: boolean;
  openSetupWizard: () => void;
  closeSetupWizard: () => void;
  isLoading: boolean;
}

const AppContext = createContext<AppContextType | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTabState] = useState<TabId>(() => {
    return (localStorage.getItem('wa_active_tab') as TabId) || 'dashboard';
  });

  const [userMode, setUserModeState] = useState<UserMode>(() => {
    return (localStorage.getItem('bot_user_mode') as UserMode) || 'simple';
  });

  const setUserMode = (mode: UserMode) => {
    setUserModeState(mode);
    localStorage.setItem('bot_user_mode', mode);
  };

  const setActiveTab = (tab: TabId) => {
    setActiveTabState(tab);
    localStorage.setItem('wa_active_tab', tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Auth State
  const [currentUser, setCurrentUser] = useState<UserPublicProfile | null>(() => {
    const saved = localStorage.getItem('bot_auth_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return Boolean(getAuthToken());
  });
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);

  const DEFAULT_CONFIG: AppConfig = {
    ai: {
      activeProvider: 'gemini',
      providers: {
        gemini: {
          apiKey: '',
          model: 'gemini-2.5-flash',
          planType: 'paid',
          reasoningEffort: 'medium',
          baseURL: '',
        },
        openai: { apiKey: '', model: 'gpt-4o-mini', planType: 'paid' },
        anthropic: { apiKey: '', model: 'claude-3-7-sonnet-20250219', planType: 'paid' },
        deepseek: { apiKey: '', model: 'deepseek-chat', planType: 'paid', baseURL: 'https://api.deepseek.com/v1' },
        groq: { apiKey: '', model: 'llama-3.3-70b-versatile', planType: 'free' },
        custom: { apiKey: '', baseURL: 'http://localhost:11434/v1', model: 'llama3:latest', planType: 'free' },
      },
    },
    safety: {
      dryRun: false,
      minDelaySeconds: 135,
      maxDelaySeconds: 315,
      intraGroupDelaySeconds: 6,
      sequenceMode: 'separate_messages',
      variationMode: 'rotate_variations',
      cooldownDaysPerGroup: 3,
      maxPostsPerDay: 25,
      skipGroupsWithoutRules: true,
      autoSchedule: {
        enabled: false,
        checkIntervalMinutes: 2,
        autoStartQueue: true,
      },
    },
    server: {
      port: 3000,
    },
    systemSetupCompleted: true,
  };

  const [config, setConfig] = useState<AppConfig | null>(DEFAULT_CONFIG);
  const [waStatus, setWaStatus] = useState<WhatsAppStatus | null>(null);
  const [promotions, setPromotions] = useState<PromotionItem[]>([]);
  const [targets, setTargets] = useState<WhatsAppGroupTarget[]>([]);
  const [lists, setLists] = useState<GroupScheduleList[]>([]);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [queueProgress, setQueueProgress] = useState<AutomationProgress | null>(null);
  const [metrics, setMetrics] = useState<PerformanceMetrics | null>(null);
  const [groupSecurityConfig, setGroupSecurityConfig] = useState<GroupSecurityConfig | null>(null);
  const [adminGroups, setAdminGroups] = useState<WhatsAppGroupTarget[]>([]);
  const [securityEvents, setSecurityEvents] = useState<GroupSecurityEvent[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Wizard de Primeiro Acesso
  const [isSetupWizardOpen, setIsSetupWizardOpen] = useState(false);
  const openSetupWizard = useCallback(() => setIsSetupWizardOpen(true), []);
  const closeSetupWizard = useCallback(() => setIsSetupWizardOpen(false), []);

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const addToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Confirm Dialog
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const showConfirm = useCallback((dialog: Omit<ConfirmDialogState, 'isOpen'>) => {
    setConfirmDialog({ ...dialog, isOpen: true });
  }, []);

  const closeConfirm = useCallback(() => {
    setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
  }, []);

  // Multi-Tenant State
  const [targetTenantId, setTargetTenantIdState] = useState<string | null>(() => getTargetTenantId());
  const [systemUsers, setSystemUsers] = useState<UserPublicProfile[]>([]);

  const completeLogin = useCallback((user: UserPublicProfile, token: string) => {
    setAuthToken(token);
    setCurrentUser(user);
    setIsAuthenticated(true);
    localStorage.setItem('bot_auth_user', JSON.stringify(user));
    addToast({
      type: 'success',
      title: 'Acesso Autorizado',
      message: `Bem-vindo(a), ${user.name}!`,
    });
  }, [addToast]);

  // Login handler
  const login = async (credentials: { username: string; password: string; deviceToken?: string; deviceName?: string; preferredChannel?: 'whatsapp' | 'email' | 'sms' | 'all' }): Promise<LoginResponse> => {
    try {
      const res = await api.login(credentials);
      if (res.requires2FA) {
        return res;
      }
      if (res.token && res.user) {
        completeLogin(res.user, res.token);
      }
      return res;
    } catch (err: any) {
      console.warn('[AppContext] Tentando autenticação direta no Cloud Firestore...', err);
      const res = await firestoreAuth.login(credentials);
      if (res.token && res.user) {
        completeLogin(res.user, res.token);
      }
      return res;
    }
  };

  const complete2FA = async (data: { tempToken: string; code: string; deviceToken?: string; deviceName?: string; rememberDevice?: boolean }): Promise<LoginResponse> => {
    const res = await api.verify2FA(data);
    if (res.token && res.user) {
      completeLogin(res.user, res.token);
    }
    return res;
  };

  const switchTenant = useCallback(async (userId: string | null) => {
    setTargetTenantId(userId);
    setTargetTenantIdState(userId);
    if (userId) {
      const targetUser = systemUsers.find((u) => u.id === userId);
      addToast({
        type: 'info',
        title: 'Espaco do Usuario Selecionado',
        message: `Gerenciando recursos de: ${targetUser?.name || userId}. Chaves sensiveis estao mascaradas por seguranca.`,
      });
    } else {
      addToast({
        type: 'info',
        title: 'Painel Geral',
        message: 'Retornado ao seu espaco de administracao geral.',
      });
    }
  }, [systemUsers, addToast]);

  // Logout handler
  const logout = async () => {
    try {
      await api.logout();
    } catch (e) {
      // Ignora erro no logout
    } finally {
      setAuthToken(null);
      setTargetTenantId(null);
      setTargetTenantIdState(null);
      localStorage.removeItem('bot_auth_user');
      setCurrentUser(null);
      setIsAuthenticated(false);
      addToast({
        type: 'info',
        title: 'Sessao Encerrada',
        message: 'Voce desconectou com seguranca.',
      });
    }
  };

  // Check auth on mount
  useEffect(() => {
    const checkAuth = async () => {
      const token = getAuthToken();
      if (!token) {
        setIsAuthChecking(false);
        setIsAuthenticated(false);
        setCurrentUser(null);
        return;
      }

      try {
        const res = await api.getMe();
        setCurrentUser(res.user);
        setIsAuthenticated(true);
        localStorage.setItem('bot_auth_user', JSON.stringify(res.user));
      } catch (err) {
        setAuthToken(null);
        localStorage.removeItem('bot_auth_user');
        setCurrentUser(null);
        setIsAuthenticated(false);
      } finally {
        setIsAuthChecking(false);
      }
    };

    checkAuth();

    const handleUnauthorized = () => {
      setCurrentUser(null);
      setIsAuthenticated(false);
    };

    window.addEventListener('auth-unauthorized', handleUnauthorized);
    return () => window.removeEventListener('auth-unauthorized', handleUnauthorized);
  }, []);

  // Refresh functions
  const refreshWhatsApp = useCallback(async () => {
    if (!getAuthToken()) return;
    try {
      const res = await api.getWhatsAppStatus();
      setWaStatus(res);
    } catch (e) {
      // Falha silenciosa
    }
  }, []);

  const refreshTargets = useCallback(async () => {
    if (!getAuthToken()) return;
    try {
      const res: any = await api.getTargets();
      const tgts = res?.targets || (Array.isArray(res) ? res : null);
      if (tgts) setTargets(tgts);
    } catch (e) {
      console.error(e);
    }
  }, []);

  const refreshQueue = useCallback(async () => {
    if (!getAuthToken()) return;
    try {
      const [resQ, resP]: [any, any] = await Promise.all([api.getQueue(), api.getQueueProgress()]);
      const q = resQ?.queue || (Array.isArray(resQ) ? resQ : null);
      if (q) setQueue(q);
      if (resP) setQueueProgress(resP);
    } catch (e) {
      console.error(e);
    }
  }, []);

  const refreshGroupAdmin = useCallback(async () => {
    if (!getAuthToken()) return;
    try {
      const [resCfg, resGrp, resEvt]: [any, any, any] = await Promise.all([
        api.getGroupSecuritySettings(),
        api.getAdminGroups(),
        api.getGroupSecurityEvents(),
      ]);
      const secCfg = resCfg?.config || (resCfg?.antiLink ? resCfg : null);
      if (secCfg) setGroupSecurityConfig(secCfg);
      const grps = resGrp?.groups || (Array.isArray(resGrp) ? resGrp : null);
      if (grps) setAdminGroups(grps);
      const evts = resEvt?.events || (Array.isArray(resEvt) ? resEvt : null);
      if (evts) setSecurityEvents(evts);
    } catch (e) {
      console.error(e);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    if (!getAuthToken()) return;
    setIsLoading(true);
    try {
      const [
        resCfg,
        resWa,
        resPromo,
        resTargets,
        resLists,
        resQueue,
        resProg,
        resSecCfg,
        resAdminGrp,
        resSecEvt,
        resNotifs,
        resMetrics,
      ]: any[] = await Promise.all([
        api.getConfig().catch(() => null),
        api.getWhatsAppStatus().catch(() => null),
        api.getPromotions().catch(() => null),
        api.getTargets().catch(() => null),
        api.getLists().catch(() => null),
        api.getQueue().catch(() => null),
        api.getQueueProgress().catch(() => null),
        api.getGroupSecuritySettings().catch(() => null),
        api.getAdminGroups().catch(() => null),
        api.getGroupSecurityEvents().catch(() => null),
        api.getNotifications().catch(() => null),
        api.getAnalytics().catch(() => null),
      ]);

      const cfg = resCfg?.config || (resCfg?.ai ? resCfg : null);
      if (cfg) {
        setConfig(cfg);
        if (cfg.systemSetupCompleted === false) {
          setIsSetupWizardOpen(true);
        }
      }
      if (resWa) setWaStatus(resWa);
      const promos = resPromo?.promotions || (Array.isArray(resPromo) ? resPromo : null);
      if (promos) setPromotions(promos);
      const tgts = resTargets?.targets || (Array.isArray(resTargets) ? resTargets : null);
      if (tgts) setTargets(tgts);
      const lsts = resLists?.lists || (Array.isArray(resLists) ? resLists : null);
      if (lsts) setLists(lsts);
      const q = resQueue?.queue || (Array.isArray(resQueue) ? resQueue : null);
      if (q) setQueue(q);
      if (resProg) setQueueProgress(resProg);
      const secCfg = resSecCfg?.config || (resSecCfg?.antiLink ? resSecCfg : null);
      if (secCfg) setGroupSecurityConfig(secCfg);
      const adminGrps = resAdminGrp?.groups || (Array.isArray(resAdminGrp) ? resAdminGrp : null);
      if (adminGrps) setAdminGroups(adminGrps);
      const secEvts = resSecEvt?.events || (Array.isArray(resSecEvt) ? resSecEvt : null);
      if (secEvts) setSecurityEvents(secEvts);
      const notifs = resNotifs?.notifications || (Array.isArray(resNotifs) ? resNotifs : null);
      if (notifs) setNotifications(notifs);
      const met = resMetrics?.metrics || resMetrics;
      if (met) setMetrics(met);

      if (currentUser?.role === 'superhiperadmin' || currentUser?.role === 'superadmin' || currentUser?.role === 'admin') {
        api.getUsers().then((uList) => {
          if (Array.isArray(uList)) setSystemUsers(uList);
        }).catch(() => {});
      }
    } finally {
      setIsLoading(false);
    }
  }, [currentUser]);

  // Polling loop & Tenant Switch
  useEffect(() => {
    if (!isAuthenticated) return;
    refreshAll();

    const interval = setInterval(() => {
      refreshWhatsApp();
      api.getQueueProgress().then(setQueueProgress).catch(() => {});
    }, 2500);

    return () => clearInterval(interval);
  }, [isAuthenticated, targetTenantId, refreshAll, refreshWhatsApp]);

  return (
    <AppContext.Provider
      value={{
        activeTab,
        setActiveTab,
        userMode,
        setUserMode,
        currentUser,
        isAuthenticated,
        isAuthChecking,
        systemUsers,
        targetTenantId,
        switchTenant,
        login,
        complete2FA,
        completeLogin,
        logout,
        config,
        waStatus,
        promotions,
        targets,
        lists,
        queue,
        queueProgress,
        metrics,
        groupSecurityConfig,
        adminGroups,
        securityEvents,
        notifications,
        toasts,
        addToast,
        removeToast,
        confirmDialog,
        showConfirm,
        closeConfirm,
        refreshAll,
        refreshWhatsApp,
        refreshTargets,
        refreshQueue,
        refreshGroupAdmin,
        isSetupWizardOpen,
        openSetupWizard,
        closeSetupWizard,
        isLoading,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
};
