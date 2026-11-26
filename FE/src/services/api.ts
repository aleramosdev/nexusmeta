const TOKEN_KEY = 'nexuswa_jwt_token';
const IMPERSONATE_KEY = 'nexuswa_impersonate_tenant';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getImpersonateTenantId(): string | null {
  return localStorage.getItem(IMPERSONATE_KEY);
}

export function setImpersonateTenantId(tenantId: string | null): void {
  if (tenantId) {
    localStorage.setItem(IMPERSONATE_KEY, tenantId);
  } else {
    localStorage.removeItem(IMPERSONATE_KEY);
  }
}

let refreshInFlight: Promise<string | null> | null = null;

export async function attemptAccessTokenRefresh(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) return null;
      const data = await res.json().catch(() => ({}));
      if (data?.success && typeof data?.token === 'string' && data.token) {
        setStoredToken(data.token);
        return data.token;
      }
      return null;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit & { skipAuth?: boolean; timeoutMs?: number; _retriedRefresh?: boolean } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (!options.skipAuth) {
    const token = getStoredToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const impersonateId = getImpersonateTenantId();
    if (impersonateId) headers['X-Impersonate-Tenant'] = impersonateId;
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 28000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(path, {
      ...options,
      cache: options.cache ?? 'no-store',
      credentials: options.credentials ?? 'include',
      headers,
      signal: options.signal || controller.signal,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error('Tempo limite excedido ao aguardar resposta do servidor.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  // Rotação automática transparente de Refresh Token em 401
  const isAuthEndpoint =
    path.includes('/api/auth/login') || path.includes('/api/auth/refresh') || path.includes('/api/auth/logout');
  if (res.status === 401 && !options.skipAuth && !options._retriedRefresh && !isAuthEndpoint) {
    const nextToken = await attemptAccessTokenRefresh();
    if (nextToken) {
      return apiFetch<T>(path, { ...options, _retriedRefresh: true });
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.success === false) {
    throw new Error(data?.error || `Erro HTTP ${res.status}`);
  }
  return data as T;
}

export function buildLogsStreamUrl(): string | null {
  const token = getStoredToken();
  if (!token) return null;
  const params = new URLSearchParams({ token });
  return `/api/logs/stream?${params.toString()}`;
}

export async function downloadAuthenticatedFile(path: string, fallbackFilename: string): Promise<void> {
  const headers: Record<string, string> = {};
  const token = getStoredToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const impersonateId = getImpersonateTenantId();
  if (impersonateId) headers['X-Impersonate-Tenant'] = impersonateId;

  const res = await fetch(path, { headers, credentials: 'include' });
  if (!res.ok) {
    throw new Error(`Falha ao exportar arquivo (${res.status}).`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fallbackFilename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
