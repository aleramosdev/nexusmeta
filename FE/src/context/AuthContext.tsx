import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  apiFetch,
  attemptAccessTokenRefresh,
  buildLogsStreamUrl,
  getImpersonateTenantId,
  getStoredToken,
  setImpersonateTenantId,
  setStoredToken,
} from '../services/api';
import type { AuditLogEntry, AuthUser, Plan, TenantInfo, WhatsAppInstance } from '../types';
import { VALID_ACCENT_IDS, type AccentColorId } from '@/config/themeColors';

interface MultiChipSyncProgress {
  workerId: string;
  current: number;
  total: number;
  groupName: string;
  status: string;
  detail: string;
}

export interface ThemeToggleOrigin {
  x: number;
  y: number;
}

interface AuthContextValue {
  user: AuthUser | null;
  tenant: TenantInfo | null;
  plan: Plan | null;
  operational: { allowed: boolean; reason?: string };
  effectiveTenantId: string | null;
  isImpersonating: boolean;
  loading: boolean;
  darkMode: boolean;
  toggleDarkMode: (origin?: ThemeToggleOrigin) => void;
  accentColor: AccentColorId;
  setAccentColor: (color: AccentColorId) => void;
  uiExperienceMode: 'simple' | 'advanced';
  isSimpleMode: boolean;
  setUiExperienceMode: (mode: 'simple' | 'advanced') => void;
  login: (
    identifier: string,
    password: string
  ) => Promise<{ requires2FA?: boolean; twoFactorMethod?: 'email' | 'totp'; twoFactorToken?: string; notice?: string }>;
  verify2FALogin: (twoFactorToken: string, code: string) => Promise<void>;
  logout: () => void;
  refreshSession: () => Promise<void>;
  impersonateTenant: (tenantId: string | null) => Promise<void>;
  realtimeLogs: AuditLogEntry[];
  setRealtimeLogs: React.Dispatch<React.SetStateAction<AuditLogEntry[]>>;
  clearRealtimeLogs: () => void;
  sseStatus: 'connected' | 'reconnecting' | 'offline';
  unreadNotificationCount: number;
  markAllNotificationsRead: () => void;
  latestNotificationEvent: { entry: AuditLogEntry; seq: number } | null;
  lastInstanceEvent: WhatsAppInstance | null;
  multiChipProgress: MultiChipSyncProgress | null;
  groupsSyncedTick: number;
  reviewsTick: number;
  workflowsTick: number;
  webhooksTick: number;
  pendingReviewCount: number;
  setPendingReviewCount: React.Dispatch<React.SetStateAction<number>>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [operational, setOperational] = useState<{ allowed: boolean; reason?: string }>({ allowed: true });
  const [effectiveTenantId, setEffectiveTenantId] = useState<string | null>(null);
  const [isImpersonating, setIsImpersonating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('nexuswa_theme') !== 'light');
  const [accentColor, setAccentColorState] = useState<AccentColorId>(() => {
    const saved = localStorage.getItem('nexuswa_accent');
    return saved && VALID_ACCENT_IDS.has(saved) ? (saved as AccentColorId) : 'emerald';
  });
  const [uiExperienceMode, setUiExperienceModeState] = useState<'simple' | 'advanced'>(() => {
    try {
      return localStorage.getItem('nexuswa_ui_mode') === 'advanced' ? 'advanced' : 'simple';
    } catch {
      return 'simple';
    }
  });
  const setUiExperienceMode = useCallback((mode: 'simple' | 'advanced') => {
    setUiExperienceModeState(mode);
    try {
      localStorage.setItem('nexuswa_ui_mode', mode);
    } catch {}
  }, []);

  const [realtimeLogs, setRealtimeLogs] = useState<AuditLogEntry[]>([]);
  const [sseStatus, setSseStatus] = useState<'connected' | 'reconnecting' | 'offline'>('offline');
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [latestNotificationEvent, setLatestNotificationEvent] = useState<{
    entry: AuditLogEntry;
    seq: number;
  } | null>(null);
  const notificationSeqRef = useRef(0);
  const markAllNotificationsRead = useCallback(() => {
    setUnreadNotificationCount(0);
  }, []);
  const clearRealtimeLogs = useCallback(() => {
    setRealtimeLogs([]);
    setUnreadNotificationCount(0);
  }, []);
  const [lastInstanceEvent, setLastInstanceEvent] = useState<WhatsAppInstance | null>(null);
  const [multiChipProgress, setMultiChipProgress] = useState<MultiChipSyncProgress | null>(null);
  const [groupsSyncedTick, setGroupsSyncedTick] = useState(0);
  const [reviewsTick, setReviewsTick] = useState(0);
  const [workflowsTick, setWorkflowsTick] = useState(0);
  const [webhooksTick, setWebhooksTick] = useState(0);
  const [pendingReviewCount, setPendingReviewCount] = useState(0);
  const esRef = useRef<EventSource | null>(null);

  const applyDarkModeToDom = useCallback((nextDark: boolean) => {
    const root = document.documentElement;
    if (nextDark) {
      root.classList.remove('light');
      root.classList.add('dark');
      root.setAttribute('data-theme', 'dark');
      localStorage.setItem('nexuswa_theme', 'dark');
    } else {
      root.classList.remove('dark');
      root.classList.add('light');
      root.setAttribute('data-theme', 'light');
      localStorage.setItem('nexuswa_theme', 'light');
    }
  }, []);

  useEffect(() => {
    applyDarkModeToDom(darkMode);
  }, [darkMode, applyDarkModeToDom]);

  useEffect(() => {
    document.documentElement.setAttribute('data-accent', accentColor);
    localStorage.setItem('nexuswa_accent', accentColor);
  }, [accentColor]);

  const toggleDarkMode = useCallback(
    (origin?: ThemeToggleOrigin) => {
      const nextDark = !darkMode;
      const root = document.documentElement;
      const reducedMotion =
        typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const docAny = document as Document & {
        startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> };
      };

      if (!docAny.startViewTransition || reducedMotion) {
        if (!reducedMotion) {
          root.classList.add('theme-fallback-transition');
          window.setTimeout(() => root.classList.remove('theme-fallback-transition'), 380);
        }
        setDarkMode(nextDark);
        return;
      }

      const x = typeof origin?.x === 'number' ? origin.x : window.innerWidth - 44;
      const y = typeof origin?.y === 'number' ? origin.y : 28;
      const endRadius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

      const transition = docAny.startViewTransition(() => {
        flushSync(() => {
          setDarkMode(nextDark);
        });
        applyDarkModeToDom(nextDark);
      });

      transition.ready
        .then(() => {
          root.animate(
            {
              clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`],
            },
            {
              duration: 520,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              pseudoElement: '::view-transition-new(root)',
            }
          );
        })
        .catch(() => {});
    },
    [darkMode, applyDarkModeToDom]
  );
  const setAccentColor = useCallback((color: AccentColorId) => {
    if (VALID_ACCENT_IDS.has(color)) setAccentColorState(color);
  }, []);

  const refreshSession = useCallback(async () => {
    // Captura token emitido pelo fluxo OAuth 2.0 / OIDC Callback (#oauth_token=...)
    if (typeof window !== 'undefined' && window.location.hash.includes('oauth_token=')) {
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const oauthToken = hashParams.get('oauth_token');
      if (oauthToken) {
        setStoredToken(oauthToken);
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    }

    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setTenant(null);
      setPlan(null);
      setLoading(false);
      return;
    }

    try {
      const data = await apiFetch<{
        user: AuthUser;
        effectiveTenantId: string | null;
        isImpersonating: boolean;
        tenant: TenantInfo | null;
        plan: Plan | null;
        operational: { allowed: boolean; reason?: string };
      }>('/api/auth/me');

      setUser(data.user);
      setTenant(data.tenant);
      setPlan(data.plan);
      setOperational(data.operational || { allowed: true });
      setEffectiveTenantId(data.effectiveTenantId);
      setIsImpersonating(Boolean(data.isImpersonating));
    } catch {
      setStoredToken(null);
      setImpersonateTenantId(null);
      setUser(null);
      setTenant(null);
      setPlan(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    if (!user) {
      esRef.current?.close();
      esRef.current = null;
      setSseStatus('offline');
      return;
    }

    let cancelled = false;
    let retryAttempt = 0;
    let reconnectTimer: number | null = null;
    let proactiveRefreshTimer: number | null = null;

    // Hidrata notificações recentes no sino ao carregar sessão (sem disparar toasts retroativos)
    apiFetch<{ logs?: AuditLogEntry[] }>('/api/logs?limit=30')
      .then((res) => {
        if (!cancelled && Array.isArray(res?.logs) && res.logs.length > 0) {
          setRealtimeLogs((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            const merged = [...prev, ...res.logs!.filter((l) => !seen.has(l.id))];
            return merged.slice(0, 200);
          });
        }
      })
      .catch(() => {});

    const clearTimers = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (proactiveRefreshTimer !== null) {
        window.clearTimeout(proactiveRefreshTimer);
        proactiveRefreshTimer = null;
      }
    };

    const connectStream = () => {
      if (cancelled) return;
      esRef.current?.close();
      esRef.current = null;

      const url = buildLogsStreamUrl();
      if (!url) {
        setSseStatus('offline');
        return;
      }

      const es = new EventSource(url);
      esRef.current = es;

      const markConnected = () => {
        if (cancelled) return;
        retryAttempt = 0;
        setSseStatus('connected');
      };

      es.onopen = markConnected;
      es.addEventListener('connected', markConnected);

      es.addEventListener('audit_log', (ev) => {
        try {
          const entry = JSON.parse((ev as MessageEvent).data) as AuditLogEntry;
          setRealtimeLogs((prev) => [entry, ...prev.filter((p) => p.id !== entry.id)].slice(0, 200));
          setUnreadNotificationCount((c) => Math.min(999, c + 1));
          notificationSeqRef.current += 1;
          setLatestNotificationEvent({ entry, seq: notificationSeqRef.current });
        } catch {}
      });

      es.addEventListener('instance_update', (ev) => {
        try {
          const inst = JSON.parse((ev as MessageEvent).data) as WhatsAppInstance;
          setLastInstanceEvent(inst);
        } catch {}
      });

      es.addEventListener('multi_chip_sync', (ev) => {
        try {
          const prog = JSON.parse((ev as MessageEvent).data) as MultiChipSyncProgress;
          setMultiChipProgress(prog);
        } catch {}
      });

      es.addEventListener('groups_synced', () => {
        setGroupsSyncedTick((n) => n + 1);
      });

      es.addEventListener('review_required', () => {
        setReviewsTick((n) => n + 1);
        setPendingReviewCount((c) => c + 1);
      });

      es.addEventListener('review_resolved', () => {
        setReviewsTick((n) => n + 1);
        setPendingReviewCount((c) => Math.max(0, c - 1));
      });

      es.addEventListener('workflow_executed', () => {
        setWorkflowsTick((n) => n + 1);
      });

      es.addEventListener('webhook_delivery', () => {
        setWebhooksTick((n) => n + 1);
      });

      es.addEventListener('kill_switch_changed', (ev) => {
        try {
          const detail = JSON.parse((ev as MessageEvent).data);
          if (detail && typeof detail.active === 'boolean') {
            window.dispatchEvent(new CustomEvent('nexuswa:killswitch-changed', { detail }));
          }
        } catch {}
      });

      // Rotação proativa do JWT antes dos 15 min para evitar queda HTTP 401 no stream SSE!
      if (proactiveRefreshTimer !== null) window.clearTimeout(proactiveRefreshTimer);
      proactiveRefreshTimer = window.setTimeout(async () => {
        if (cancelled) return;
        const fresh = await attemptAccessTokenRefresh();
        if (!cancelled && fresh) {
          connectStream();
        }
      }, 12 * 60_000);

      es.onerror = () => {
        if (cancelled) return;
        es.close();
        if (esRef.current === es) esRef.current = null;
        setSseStatus('reconnecting');
        const delayMs = Math.min(15_000, 1500 * Math.pow(2, retryAttempt));
        retryAttempt = Math.min(retryAttempt + 1, 5);
        if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
        reconnectTimer = window.setTimeout(async () => {
          if (cancelled) return;
          // Renova o token JWT via cookie HttpOnly antes de reconectar (elimina loop 401!)
          await attemptAccessTokenRefresh().catch(() => null);
          if (!cancelled) connectStream();
        }, delayMs);
      };
    };

    const handleOnline = async () => {
      if (cancelled) return;
      retryAttempt = 0;
      await attemptAccessTokenRefresh().catch(() => null);
      if (!cancelled) connectStream();
    };
    window.addEventListener('online', handleOnline);

    connectStream();

    return () => {
      cancelled = true;
      clearTimers();
      window.removeEventListener('online', handleOnline);
      esRef.current?.close();
      esRef.current = null;
    };
  }, [user, effectiveTenantId]);

  const login = async (identifier: string, password: string) => {
    const res = await apiFetch<{
      token?: string;
      user?: AuthUser;
      requires2FA?: boolean;
      twoFactorMethod?: 'email' | 'totp';
      twoFactorToken?: string;
      notice?: string;
    }>('/api/auth/login', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ identifier, password }),
    });
    if (res.requires2FA && res.twoFactorToken) {
      return {
        requires2FA: true,
        twoFactorMethod: res.twoFactorMethod || 'email',
        twoFactorToken: res.twoFactorToken,
        notice: res.notice,
      };
    }
    if (res.token && res.user) {
      setStoredToken(res.token);
      if (res.user.role !== 'SUPER_ADMIN') {
        setImpersonateTenantId(null);
      }
      await refreshSession();
    }
    return {};
  };

  const verify2FALogin = async (twoFactorToken: string, code: string) => {
    const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login/verify-2fa', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ twoFactorToken, code }),
    });
    setStoredToken(res.token);
    if (res.user.role !== 'SUPER_ADMIN') {
      setImpersonateTenantId(null);
    }
    await refreshSession();
  };

  const logout = () => {
    const currentToken = getStoredToken();
    fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(currentToken ? { Authorization: `Bearer ${currentToken}` } : {}),
      },
      body: JSON.stringify({}),
    }).catch(() => {});

    setStoredToken(null);
    setImpersonateTenantId(null);
    setUser(null);
    setTenant(null);
    setPlan(null);
    setRealtimeLogs([]);
    setUnreadNotificationCount(0);
    setLatestNotificationEvent(null);
    esRef.current?.close();
  };

  const impersonateTenant = async (tenantId: string | null) => {
    setImpersonateTenantId(tenantId);
    setRealtimeLogs([]);
    setUnreadNotificationCount(0);
    setLatestNotificationEvent(null);
    await refreshSession();
  };

  useEffect(() => {
    if (user && user.role !== 'SUPER_ADMIN' && getImpersonateTenantId()) {
      setImpersonateTenantId(null);
    }
  }, [user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        tenant,
        plan,
        operational,
        effectiveTenantId,
        isImpersonating,
        loading,
        darkMode,
        toggleDarkMode,
        accentColor,
        setAccentColor,
        uiExperienceMode,
        isSimpleMode: uiExperienceMode === 'simple',
        setUiExperienceMode,
        login,
        verify2FALogin,
        logout,
        refreshSession,
        impersonateTenant,
        realtimeLogs,
        setRealtimeLogs,
        clearRealtimeLogs,
        sseStatus,
        unreadNotificationCount,
        markAllNotificationsRead,
        latestNotificationEvent,
        lastInstanceEvent,
        multiChipProgress,
        groupsSyncedTick,
        reviewsTick,
        workflowsTick,
        webhooksTick,
        pendingReviewCount,
        setPendingReviewCount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
