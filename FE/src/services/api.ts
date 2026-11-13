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

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit & { skipAuth?: boolean; timeoutMs?: number } = {}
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

  const res = await fetch(path, { headers });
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
