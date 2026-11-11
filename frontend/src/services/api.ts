import type {
  AppConfig,
  PromotionItem,
  WhatsAppGroupTarget,
  GroupScheduleList,
  QueueItem,
  PostingHistoryEntry,
  AppNotification,
  GroupSecurityConfig,
  GroupSecurityEvent,
  BlacklistEntry,
  DeepGroupAuditReport,
  WhatsAppStatus,
  AutomationProgress,
  PerformanceMetrics,
  UserPublicProfile,
  LoginResponse,
  ForgotPasswordResponse,
  SecurityAuditLog,
  SwarmPredictionResult,
  PendingMemberPresentation,
} from '../types';

const API_BASE = '/api';

export function getAuthToken(): string | null {
  return localStorage.getItem('bot_auth_token');
}

export function setAuthToken(token: string | null) {
  if (token) {
    localStorage.setItem('bot_auth_token', token);
  } else {
    localStorage.removeItem('bot_auth_token');
  }
}

export function getTargetTenantId(): string | null {
  return localStorage.getItem('bot_target_tenant_id');
}

export function setTargetTenantId(id: string | null) {
  if (id) {
    localStorage.setItem('bot_target_tenant_id', id);
  } else {
    localStorage.removeItem('bot_target_tenant_id');
  }
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const tenantId = getTargetTenantId();
  if (tenantId) {
    headers['x-target-user-id'] = tenantId;
  }

  const res = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/html')) {
    const fallbackErr = new Error('Conectando ao banco de dados...');
    (fallbackErr as any).isHtmlFallback = true;
    throw fallbackErr;
  }

  const data = await res.json().catch(() => ({}));

  if (
    res.status === 401 &&
    !endpoint.startsWith('/auth/login') &&
    !endpoint.startsWith('/auth/verify-2fa') &&
    !endpoint.startsWith('/auth/forgot-password') &&
    !endpoint.startsWith('/auth/reset-password')
  ) {
    setAuthToken(null);
    localStorage.removeItem('bot_auth_user');
    window.dispatchEvent(new Event('auth-unauthorized'));
  }

  if (!res.ok) {
    throw new Error(data.error || `Erro na requisicao: ${res.statusText}`);
  }
  return data;
}

export const api = {
  // Autenticacao e Seguranca
  login: async (credentials: { username: string; password: string; deviceToken?: string; deviceName?: string; preferredChannel?: 'whatsapp' | 'email' | 'sms' | 'all' }) => {
    return await request<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
  },
  verify2FA: (data: { tempToken: string; code: string; deviceToken?: string; deviceName?: string; rememberDevice?: boolean }) =>
    request<LoginResponse>('/auth/verify-2fa', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  resend2FA: (data: { tempToken: string; channel?: 'whatsapp' | 'email' | 'sms' | 'all' }) =>
    request<LoginResponse>('/auth/resend-2fa', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  get2FANotifications: (tempToken: string) =>
    request<any>(`/auth/2fa-notifications/${tempToken}`),
  changePassword: (data: { newPassword: string; currentPassword?: string }) =>
    request<{ message: string }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  logout: () =>
    request<{ message: string }>('/auth/logout', {
      method: 'POST',
    }),
  getMe: async () => {
    const saved = localStorage.getItem('bot_auth_user');
    return await request<{ user: UserPublicProfile }>('/auth/me');
  },
  forgotPassword: (identifier: string) =>
    request<ForgotPasswordResponse>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ identifier }),
    }),
  resetPassword: (payload: { identifier: string; otp: string; newPassword: string }) =>
    request<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Gerenciamento de Usuarios (Exclusivo Administradores)
  getUsers: async () => {
    return await request<UserPublicProfile[]>('/users');
  },
  createUser: async (user: {
    username: string;
    password?: string;
    email?: string;
    phone: string;
    secondary_phone?: string;
    name: string;
    role?: string;
    payment_due_day?: number;
    plan_name?: string;
    plan_value?: number;
    billing_status?: string;
    is_trial?: boolean;
    trial_ends_at?: string | null;
  }) => {
    return await request<{ message: string; user: UserPublicProfile }>('/users', {
      method: 'POST',
      body: JSON.stringify(user),
    });
  },
  updateUser: (
    id: string,
    user: Partial<{
      name: string;
      email: string;
      phone: string;
      secondary_phone: string;
      role: string;
      is_active: boolean;
      billing_status: 'active' | 'paused' | 'blocked';
      payment_due_day: number;
      plan_name: string;
      plan_value: number;
      password?: string;
    }>
  ) =>
    request<{ message: string; user: UserPublicProfile }>(`/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(user),
    }),
  promoteToAdmin: (id: string) =>
    request<{ message: string; user: UserPublicProfile }>(`/users/${id}/promote-admin`, {
      method: 'POST',
    }),
  extendTrial: (id: string, hours = 24) =>
    request<{ message: string; user: UserPublicProfile }>(`/users/${id}/extend-trial`, {
      method: 'POST',
      body: JSON.stringify({ hours }),
    }),
  pauseUser: (id: string) =>
    request<{ message: string; user: UserPublicProfile }>(`/users/${id}/pause`, {
      method: 'POST',
    }),
  blockUser: (id: string) =>
    request<{ message: string; user: UserPublicProfile }>(`/users/${id}/block`, {
      method: 'POST',
    }),
  activateUser: (id: string) =>
    request<{ message: string; user: UserPublicProfile }>(`/users/${id}/activate`, {
      method: 'POST',
    }),
  checkBilling: () =>
    request<{ message: string; result: { checked: number; notified: number; details: any[] } }>('/users/check-billing', {
      method: 'POST',
    }),
  unlockUser: (id: string) =>
    request<{ message: string }>(`/users/${id}/unlock`, {
      method: 'POST',
    }),
  deleteUser: (id: string) =>
    request<{ message: string }>(`/users/${id}`, {
      method: 'DELETE',
    }),
  getSecurityAuditLogs: (limit = 50) =>
    request<SecurityAuditLog[]>(`/security/audit-logs?limit=${limit}`),

  // Config & Status
  getConfig: () => request<{ success: boolean; config: AppConfig }>('/config'),
  saveConfig: (config: AppConfig) =>
    request<{ success: boolean; config: AppConfig }>('/config', {
      method: 'POST',
      body: JSON.stringify(config),
    }),
  getProviders: () => request<any>('/ai/providers'),
  testAI: (promptOrPayload?: string | { providerId?: string; apiKey?: string; model?: string; baseURL?: string; planType?: string; prompt?: string }) => {
    const body = typeof promptOrPayload === 'string'
      ? { prompt: promptOrPayload }
      : (promptOrPayload || {});
    return request<{ success: boolean; result?: string; message?: string }>('/ai/test', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  // WhatsApp Baileys
  getWhatsAppStatus: () => request<WhatsAppStatus>('/whatsapp/status'),
  connectWhatsApp: (forceFresh: boolean = false) =>
    request<{ success: boolean; message: string }>('/whatsapp/connect', {
      method: 'POST',
      body: JSON.stringify({ forceFresh }),
    }),
  requestPairingCode: (phoneNumber: string) =>
    request<{ success: boolean; pairingCode: string }>('/whatsapp/pairing-code', {
      method: 'POST',
      body: JSON.stringify({ phoneNumber }),
    }),
  disconnectWhatsApp: () => request<{ success: boolean; message: string }>('/whatsapp/disconnect', { method: 'POST' }),
  syncGroups: () => request<{ success: boolean; count: number; targets: WhatsAppGroupTarget[] }>('/whatsapp/sync-groups', { method: 'POST' }),
  getInstanceSession: (id: string) => request<any>(`/instances/${id}/session`),
  connectInstanceSession: (id: string) => request<any>(`/instances/${id}/session/connect`, { method: 'POST' }),
  disconnectInstanceSession: (id: string) => request<any>(`/instances/${id}/session/disconnect`, { method: 'POST' }),

  // Promotions
  getPromotions: () => request<{ success: boolean; promotions: PromotionItem[] }>('/promotions'),
  createPromotion: (promo: Partial<PromotionItem>) =>
    request<{ success: boolean; promotion: PromotionItem }>('/promotions', {
      method: 'POST',
      body: JSON.stringify(promo),
    }),
  updatePromotion: (id: string, promo: Partial<PromotionItem>) =>
    request<{ success: boolean; promotion: PromotionItem }>(`/promotions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(promo),
    }),
  deletePromotion: (id: string) =>
    request<{ success: boolean }>(`/promotions/${id}`, { method: 'DELETE' }),
  generateVariations: (id: string) =>
    request<{ success: boolean; variations: string[] }>(`/promotions/${id}/generate-variations`, { method: 'POST' }),
  autoExtractPromotions: (rawText: string, autoSave = false) =>
    request<{ success: boolean; count: number; items: any[]; autoSaved: boolean }>('/promotions/ai-auto-extract', {
      method: 'POST',
      body: JSON.stringify({ rawText, autoSave }),
    }),
  bulkImportWithAI: (rawText: string, autoSave = false) =>
    request<{ success: boolean; count: number; items: any[]; autoSaved: boolean }>('/promotions/ai-auto-extract', {
      method: 'POST',
      body: JSON.stringify({ rawText, autoSave }),
    }),
  commitBulkImport: async (items: any[]) => {
    let count = 0;
    for (const item of items) {
      await api.createPromotion({
        title: item.title,
        link: item.link,
        niche: item.niche || 'Geral',
        description: item.description || '',
        customTemplate: item.customTemplate || '',
        variations: item.variations || [],
        enabled: true,
      });
      count++;
    }
    return { success: true, count };
  },

  // Targets
  getTargets: () => request<{ success: boolean; targets: WhatsAppGroupTarget[] }>('/targets'),
  createTarget: (target: Partial<WhatsAppGroupTarget>) =>
    request<{ success: boolean; target: WhatsAppGroupTarget }>('/targets', {
      method: 'POST',
      body: JSON.stringify(target),
    }),
  updateTarget: (id: string, target: Partial<WhatsAppGroupTarget>) =>
    request<{ success: boolean; target: WhatsAppGroupTarget }>(`/targets/${id}`, {
      method: 'PUT',
      body: JSON.stringify(target),
    }),
  deleteTarget: (id: string) =>
    request<{ success: boolean }>(`/targets/${id}`, { method: 'DELETE' }),
  classifyAllTargets: () =>
    request<{ success: boolean; updated: WhatsAppGroupTarget[] }>('/targets/classify-all', { method: 'POST' }),

  // Lists
  getLists: () => request<{ success: boolean; lists: GroupScheduleList[] }>('/target-lists'),
  createList: (list: Partial<GroupScheduleList>) =>
    request<{ success: boolean; list: GroupScheduleList }>('/target-lists', {
      method: 'POST',
      body: JSON.stringify(list),
    }),
  updateList: (id: string, list: Partial<GroupScheduleList>) =>
    request<{ success: boolean; list: GroupScheduleList }>(`/target-lists/${id}`, {
      method: 'PUT',
      body: JSON.stringify(list),
    }),
  deleteList: (id: string) =>
    request<{ success: boolean }>(`/target-lists/${id}`, { method: 'DELETE' }),

  // Queue
  getQueue: () => request<{ success: boolean; queue: QueueItem[] }>('/queue'),
  buildQueue: (payload?: { listId?: string; promotionIds?: string[] }) =>
    request<{ success: boolean; count: number; queue: QueueItem[] }>('/queue/build', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),
  resetQueue: () => request<{ success: boolean }>('/queue', { method: 'DELETE' }),
  deleteQueueItem: (id: string) =>
    request<{ success: boolean }>(`/queue/${id}`, { method: 'DELETE' }),

  // AI Provider Test
  testAIProvider: (payload: { providerId?: string; apiKey?: string; model?: string; baseURL?: string; planType?: string; prompt?: string }) =>
    request<{ success: boolean; message: string; result?: string }>('/ai/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Queue Progress / Automation Engine
  getQueueProgress: () => request<AutomationProgress>('/automation/status'),
  startQueue: (payload?: any) =>
    request<{ success: boolean }>('/automation/start', {
      method: 'POST',
      body: payload ? JSON.stringify(payload) : undefined,
    }),
  pauseQueue: () => request<{ success: boolean }>('/automation/pause', { method: 'POST' }),
  stopQueue: () => request<{ success: boolean }>('/automation/stop', { method: 'POST' }),

  // Group Admin & Defense
  getGroupSecuritySettings: () =>
    request<{ success: boolean; config: GroupSecurityConfig }>('/group-admin/config'),
  saveGroupSecuritySettings: (config: GroupSecurityConfig) =>
    request<{ success: boolean; config: GroupSecurityConfig }>('/group-admin/config', {
      method: 'POST',
      body: JSON.stringify(config),
    }),
  getAdminGroups: () =>
    request<{ success: boolean; groups: WhatsAppGroupTarget[] }>('/group-admin/admin-groups'),
  getGroupSecurityEvents: () =>
    request<{ success: boolean; events: GroupSecurityEvent[] }>('/group-admin/events'),
  clearGroupSecurityEvents: () =>
    request<{ success: boolean }>('/group-admin/events', { method: 'DELETE' }),
  toggleGroupBot: (groupId: string, active: boolean) =>
    request<{ success: boolean; isBotActive: boolean; activeGroupIds: string[] }>('/group-admin/active-groups/toggle', {
      method: 'POST',
      body: JSON.stringify({ groupId, active }),
    }),
  batchToggleBot: (action: 'enable_all' | 'disable_all') =>
    request<{ success: boolean; activeGroupIds: string[] }>('/group-admin/active-groups/batch', {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),
  muteGroup: (groupId: string, mute: boolean, groupName?: string) =>
    request<{ success: boolean; isMuted: boolean }>('/group-admin/action/mute-group', {
      method: 'POST',
      body: JSON.stringify({ groupId, mute, groupName }),
    }),
  batchMuteGroups: (mute: boolean, groupIds?: string[]) =>
    request<{ success: boolean; mute: boolean; affectedCount: number }>('/group-admin/action/batch-mute', {
      method: 'POST',
      body: JSON.stringify({ mute, groupIds }),
    }),
  revokeInviteLink: (groupId: string, groupName?: string) =>
    request<{ success: boolean; newCode: string; newInviteUrl: string }>('/group-admin/action/revoke-link', {
      method: 'POST',
      body: JSON.stringify({ groupId, groupName }),
    }),
  batchRevokeInviteLinks: (groupIds?: string[]) =>
    request<{ success: boolean; revokedCount: number; results: any[] }>('/group-admin/action/batch-revoke-links', {
      method: 'POST',
      body: JSON.stringify({ groupIds }),
    }),
  getGroupDescription: (groupId: string) =>
    request<{ success: boolean; groupId: string; description: string; groupName: string }>(`/group-admin/groups/${groupId}/description`),
  standardizeGroupDescriptionWithAI: (
    groupId: string,
    data: {
      category?: string;
      tone?: string;
      customRules?: string;
      includePresentationRule?: boolean;
      includePublicationLimit?: boolean;
      maxPublications?: number;
      groupName?: string;
      currentDescription?: string;
    }
  ) =>
    request<{ success: boolean; groupId: string; groupName: string; description: string }>(
      `/group-admin/groups/${groupId}/ai-standardize-description`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),
  saveGroupDescription: (groupId: string, description: string) =>
    request<{ success: boolean; groupId: string; description: string }>(`/group-admin/groups/${groupId}/description`, {
      method: 'POST',
      body: JSON.stringify({ description }),
    }),
  simulateSecurityEvent: (type: string) =>
    request<{ success: boolean; event: GroupSecurityEvent }>('/group-admin/test/simulate-event', {
      method: 'POST',
      body: JSON.stringify({ type }),
    }),

  // Pedidos de Entrada Pendentes (Join Requests)
  getJoinRequests: () =>
    request<{ success: boolean; count: number; requests: any[] }>('/group-admin/join-requests'),
  syncJoinRequests: () =>
    request<{ success: boolean; totalChecked: number; approved: number; rejected: number }>('/group-admin/join-requests/sync', {
      method: 'POST',
    }),
  approveJoinRequest: (groupId: string, participantJid: string) =>
    request<{ success: boolean; message: string }>('/group-admin/join-requests/approve', {
      method: 'POST',
      body: JSON.stringify({ groupId, participantJid }),
    }),
  rejectJoinRequest: (groupId: string, participantJid: string) =>
    request<{ success: boolean; message: string }>('/group-admin/join-requests/reject', {
      method: 'POST',
      body: JSON.stringify({ groupId, participantJid }),
    }),

  // Apresentação Obrigatória de Membros (24h & Auto-Kick)
  getPresentations: () =>
    request<{ success: boolean; count: number; presentations: PendingMemberPresentation[] }>('/group-admin/presentations'),
  markPresentationDone: (id: string) =>
    request<{ success: boolean; item: PendingMemberPresentation }>(`/group-admin/presentations/${id}/mark-presented`, {
      method: 'POST',
    }),
  kickPresentationMember: (id: string) =>
    request<{ success: boolean; message: string }>(`/group-admin/presentations/${id}/kick-now`, {
      method: 'POST',
    }),
  deletePresentationRecord: (id: string) =>
    request<{ success: boolean; message: string }>(`/group-admin/presentations/${id}`, {
      method: 'DELETE',
    }),
  generatePresentationCopy: (data: {
    tone?: string;
    instructions?: string;
    currentTemplate?: string;
    groupName?: string;
    deadlineHours?: number;
  }) =>
    request<{ success: boolean; generatedText: string }>('/group-admin/presentation/ai-generate', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Atendimento Conversacional Humanizado & Simulador
  simulateHumanizedChat: (data: { message: string; groupName?: string; customConfig?: any }) =>
    request<{ success: boolean; reply: string; isSensitive: boolean; simulatedMentions?: string[] }>(
      '/group-admin/humanized-chat/simulate',
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),

  // Blacklist & Threat Intelligence
  getBlacklist: () =>
    request<{
      success: boolean;
      total: number;
      entries: BlacklistEntry[];
      blockedNumbers: string[];
      enableThreatIntelFeeds: boolean;
    }>('/group-admin/blacklist'),
  addBlacklistEntry: (data: {
    pattern: string;
    phone?: string;
    name?: string;
    profilePictureUrl?: string;
    reason?: string;
    threatLevel?: string;
    notes?: string;
    evidenceDetails?: string;
    type?: string;
  }) =>
    request<{ success: boolean; message: string; entry: BlacklistEntry; total: number }>('/group-admin/blacklist', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  removeBlacklistEntry: (idOrPhone: string) =>
    request<{ success: boolean; message: string; total: number }>('/group-admin/blacklist/' + encodeURIComponent(idOrPhone), {
      method: 'DELETE',
    }),
  importBlacklist: (rawText: string, defaultReason?: string) =>
    request<{ success: boolean; message: string; added: number; total: number }>('/group-admin/blacklist/import', {
      method: 'POST',
      body: JSON.stringify({ rawText, defaultReason }),
    }),
  syncThreatFeeds: () =>
    request<{ success: boolean; message: string; synced: number; total: number }>('/group-admin/blacklist/sync-feeds', {
      method: 'POST',
    }),
  scanAndEnforceBlacklist: () =>
    request<{ success: boolean; message: string; kicked: number; checked: number }>('/group-admin/blacklist/scan', {
      method: 'POST',
    }),
  applyGroupSecurityPreset: (preset: 'recommended' | 'strict') =>
    request<{ success: boolean; message: string; config: GroupSecurityConfig }>('/group-admin/preset/apply', {
      method: 'POST',
      body: JSON.stringify({ preset }),
    }),

  // Auditoria Minuciosa de Grupos por IA
  getDeepGroupAudit: () =>
    request<{ success: boolean; report: DeepGroupAuditReport }>('/ai/deep-audit-groups'),

  // Criacao e Segmentacao Automatica de Listas por IA
  autoGenerateLists: (maxGroupsPerList?: number, applyDirectly?: boolean) =>
    request<{
      success: boolean;
      lists: GroupScheduleList[];
      insights: {
        totalGroupsAnalyzed: number;
        classifiedNiches: Record<string, number>;
        summary: string;
      };
      applied: boolean;
    }>('/ai/auto-generate-lists', {
      method: 'POST',
      body: JSON.stringify({ maxGroupsPerList: maxGroupsPerList || 25, applyDirectly: Boolean(applyDirectly) }),
    }),

  // Conformidade Legal, Transparencia & LGPD
  getComplianceInfo: () =>
    request<{ success: boolean; compliance: any }>('/compliance/info'),
  sendLgpdRequest: (data: {
    name: string;
    email: string;
    phone?: string;
    requestType: string;
    message?: string;
  }) =>
    request<{ success: boolean; protocol: string; message: string }>('/compliance/lgpd-request', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // History & Analytics
  getHistory: () => request<{ success: boolean; history: PostingHistoryEntry[] }>('/history'),
  clearHistory: () => request<{ success: boolean }>('/history', { method: 'DELETE' }),
  getAnalytics: () => request<{ success: boolean; metrics: PerformanceMetrics }>('/analytics'),
  getNotifications: () => request<{ success: boolean; notifications: AppNotification[] }>('/notifications'),

  // Setup & Primeiro Acesso
  optimizeSetupWithAI: (enabledFeatures: any) =>
    request<{ success: boolean; optimized: any }>('/setup/ai-optimize', {
      method: 'POST',
      body: JSON.stringify({ enabledFeatures }),
    }),
  completeSetup: (payload: { appConfig?: any; groupSecurityConfig?: any }) =>
    request<{ success: boolean; message: string }>('/setup/complete', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  resetSetup: () =>
    request<{ success: boolean; message: string }>('/setup/reset', {
      method: 'POST',
    }),

  // Gestor de Proxies Residenciais & Moveis
  getProxies: () => request<import('../types').NetworkProxy[]>('/proxies'),
  createProxy: (data: any) =>
    request<import('../types').NetworkProxy>('/proxies', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateProxy: (id: string, data: any) =>
    request<import('../types').NetworkProxy>(`/proxies/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteProxy: (id: string) =>
    request<{ success: boolean }>(`/proxies/${id}`, {
      method: 'DELETE',
    }),
  testProxy: (id: string) =>
    request<{ success: boolean; status: string; latencyMs: number; ipDetected?: string; message: string }>(`/proxies/${id}/test`, {
      method: 'POST',
    }),

  // Multi-Instancias & Chip Warming
  getInstances: () => request<import('../types').WhatsAppInstance[]>('/instances'),
  createInstance: (data: any) =>
    request<import('../types').WhatsAppInstance>('/instances', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateInstance: (id: string, data: any) =>
    request<import('../types').WhatsAppInstance>(`/instances/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteInstance: (id: string) =>
    request<{ success: boolean }>(`/instances/${id}`, {
      method: 'DELETE',
    }),
  getWarmingSchedules: () => request<import('../types').ChipWarmingSchedule[]>('/instances/warming/schedules'),
  createWarmingSchedule: (data: any) =>
    request<import('../types').ChipWarmingSchedule>('/instances/warming/schedules', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  toggleWarmingSchedule: (id: string, active: boolean) =>
    request<{ success: boolean }>(`/instances/warming/schedules/${id}/toggle`, {
      method: 'PUT',
      body: JSON.stringify({ active }),
    }),
  deleteWarmingSchedule: (id: string) =>
    request<{ success: boolean }>(`/instances/warming/schedules/${id}`, {
      method: 'DELETE',
    }),

  // Auditoria e Operações de IA
  deepAuditAllGroups: () =>
    request<{ success: boolean; report: any }>('/ai/deep-audit-groups'),
  generateRawAiText: (prompt: string, options?: any) =>
    request<{ success: boolean; result: string }>('/ai/test', {
      method: 'POST',
      body: JSON.stringify({ prompt, ...(options || {}) }),
    }),
  startAutomation: (payload?: any) =>
    request<{ success: boolean }>('/automation/start', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),

  // Notificacoes & Alertas (Telegram & Discord)
  getSystemNotifications: () => request<import('../types').SystemNotificationsConfig>('/system-notifications'),
  updateSystemNotifications: (data: any) =>
    request<import('../types').SystemNotificationsConfig>('/system-notifications', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  testNotification: (channel: 'all' | 'telegram' | 'discord' = 'all') =>
    request<{ success: boolean; results: { telegram: boolean; discord: boolean } }>('/system-notifications/test', {
      method: 'POST',
      body: JSON.stringify({ channel }),
    }),

  // API Gateway & Inbound Webhooks
  getApiKeys: () => request<import('../types').ApiKeyItem[]>('/api-keys'),
  createApiKey: (data: { name: string; permissions?: string[]; rateLimitPerMinute?: number }) =>
    request<import('../types').ApiKeyItem & { secretKey: string }>('/api-keys', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  toggleApiKey: (id: string, active: boolean) =>
    request<{ success: boolean }>(`/api-keys/${id}/toggle`, {
      method: 'PUT',
      body: JSON.stringify({ active }),
    }),
  deleteApiKey: (id: string) =>
    request<{ success: boolean }>(`/api-keys/${id}`, {
      method: 'DELETE',
    }),

  // Canais Oficiais de Notificacoes e 2FA (WhatsApp Cloud, Microsoft SMTP, Google SMTP, Twilio SMS)
  getChannelsStatus: () =>
    request<{ success: boolean; channels: any }>('/notifications/channels-status'),
  testNotificationChannel: (channel: string, testRecipient?: string) =>
    request<{ success: boolean; channel: string; message: string; details?: any }>('/notifications/test-channel', {
      method: 'POST',
      body: JSON.stringify({ channel, testRecipient }),
    }),

  // Meta Social Studio & Auto-Poster SaaS (Integracao System to Bot)
  getMetaSocialStatus: () =>
    request<any>('/meta-social/status'),
  updateMetaSocialSettings: (data: { simulationMode?: boolean; activeBrandId?: string }) =>
    request<any>('/meta-social/settings', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  saveMetaBrand: (brand: any) =>
    request<any>('/meta-social/brands', {
      method: 'POST',
      body: JSON.stringify(brand),
    }),
  deleteMetaBrand: (id: string) =>
    request<any>(`/meta-social/brands/${id}`, {
      method: 'DELETE',
    }),
  discoverMetaAccounts: (userToken?: string) =>
    request<{ success: boolean; count: number; accounts: any[] }>('/meta-social/discover', {
      method: 'POST',
      body: JSON.stringify({ userToken }),
    }),
  connectDiscoveredMetaAccount: (payload: any) =>
    request<any>('/meta-social/connect-account', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  testMetaConnections: (brandId?: string) =>
    request<{ success: boolean; results: any }>('/meta-social/test-connections', {
      method: 'POST',
      body: JSON.stringify({ brandId }),
    }),
  generateMetaSocialDraft: (payload: {
    brandId?: string;
    topic?: string;
    productLink?: string;
    formato?: 'FEED' | 'STORY_STATUS' | 'CAROUSEL';
    carouselSlidesCount?: number;
    customImageUrl?: string;
  }) =>
    request<{ success: boolean; draft: any }>('/meta-social/generate-draft', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  publishMetaSocial: (payload: {
    draft?: any;
    networks: { instagram?: boolean; facebook?: boolean; threads?: boolean; whatsapp?: boolean };
    imageUrl?: string;
    forceSimulation?: boolean;
  }) =>
    request<{ success: boolean; publication: any; status: any }>('/meta-social/publish', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // OAuth 2.0 Oficial Facebook Login for Business & Long-Lived Token (v27.0)
  saveMetaOAuthConfig: (payload: { appId?: string; appSecret?: string; configId?: string; redirectUri?: string }) =>
    request<any>('/meta-social/oauth/config', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getMetaOAuthUrl: (origin?: string) =>
    request<{ success: boolean; url: string; scopes: string[]; redirectUri: string }>(
      `/meta-social/oauth/url${origin ? `?origin=${encodeURIComponent(origin)}` : ''}`
    ),
  exchangeMetaLongLivedToken: (token?: string) =>
    request<any>('/meta-social/oauth/exchange-token', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  // Automação de Comentários & Direct (Comment-to-DM Engine v27.0)
  saveMetaCommentRule: (rule: any) =>
    request<any>('/meta-social/comment-rules', {
      method: 'POST',
      body: JSON.stringify(rule),
    }),
  toggleMetaCommentRule: (id: string, enabled: boolean) =>
    request<any>(`/meta-social/comment-rules/${id}/toggle`, {
      method: 'PUT',
      body: JSON.stringify({ enabled }),
    }),
  deleteMetaCommentRule: (id: string) =>
    request<any>(`/meta-social/comment-rules/${id}`, {
      method: 'DELETE',
    }),
  simulateMetaCommentRule: (payload: {
    platform: 'instagram' | 'facebook';
    username: string;
    commentText: string;
    forceSimulation?: boolean;
  }) =>
    request<any>('/meta-social/comment-rules/simulate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Conformidade Oficial Meta WhatsApp Cloud API (Janela 24h, Templates, Opt-Out)
  getWhatsAppCloudCompliance: () =>
    request<{ success: boolean; compliance: any }>('/whatsapp-cloud/compliance'),
  updateWhatsAppCloudCompliance: (payload: any) =>
    request<{ success: boolean; compliance: any }>('/whatsapp-cloud/compliance', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  sendWhatsAppCloudTemplate: (payload: { toPhone: string; templateName?: string; languageCode?: string }) =>
    request<any>('/whatsapp-cloud/compliance/send-template', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  sendWhatsAppCloudInteractive: (payload: { toPhone: string; bodyText: string; buttons: Array<{ id: string; title: string }>; footerText?: string }) =>
    request<any>('/whatsapp-cloud/compliance/send-interactive', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMyBillingStatus: () =>
    request<{
      success: boolean;
      user: {
        id: string;
        name: string;
        username: string;
        phone: string;
        role: string;
        isActive: boolean;
        billingStatus: string;
        paymentDueDay: number;
        planName: string;
        planValue: number;
        isTrial: boolean;
        trialEndsAt: string | null;
        diffDays: number;
        overdueDays: number;
        isOverdue: boolean;
      };
      latestPayment: {
        paymentId?: string;
        status?: string;
        qrCode?: string;
        qrCodeBase64?: string;
        amount?: number;
        created_at?: string;
      } | null;
    }>('/payments/my-status'),

  // Pagamentos Mercado Pago PIX (Baixa Automática & Ativação Imediata)
  createPixPayment: (payload?: { planName?: string; planValue?: number }) =>
    request<{
      success: boolean;
      paymentId: string;
      status: string;
      qrCode: string;
      qrCodeBase64: string;
      ticketUrl?: string;
      amount: number;
      expiresAt?: string;
    }>('/payments/pix', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),
  createCheckoutSession: (payload: {
    planName?: string;
    planValue?: number;
    method: 'pix' | 'debit_card' | 'credit_card';
    billingMode: 'single_month' | 'monthly_subscription';
    provider?: 'mercadopago' | 'paypal' | 'stripe';
  }) =>
    request<{
      success: boolean;
      session: {
        paymentId: string;
        provider: string;
        method: string;
        billingMode: string;
        amount: number;
        status: string;
        checkoutUrl?: string | null;
        qrCode?: string | null;
        qrCodeBase64?: string | null;
        instructions: string;
      };
    }>('/payments/checkout-session', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getPixPaymentStatus: (paymentId: string) =>
    request<{
      success: boolean;
      status: string;
      approved: boolean;
      amount?: number;
    }>(`/payments/status/${paymentId}`),

  // MiroFish Swarm Intelligence (Predição de Enxame de Agentes)
  predictSwarm: (payload: { message: string; niche?: string; targetType?: 'whatsapp_group' | 'instagram' | 'facebook' }) =>
    request<{ success: boolean; prediction: SwarmPredictionResult }>('/swarm/predict', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getSwarmHistory: () =>
    request<{ success: boolean; history: SwarmPredictionResult[] }>('/swarm/history'),

  // Banco de Hashes de Mídias (Zero Gasto de Tokens & Moderação Instantânea)
  getMediaHashStats: () =>
    request<{ success: boolean; stats: import('../types').MediaHashStats }>('/media-hashes/stats'),
  getMediaHashes: (params?: { verdict?: string; mediaType?: string; limit?: number; search?: string }) => {
    const q = new URLSearchParams();
    if (params?.verdict) q.set('verdict', params.verdict);
    if (params?.mediaType) q.set('mediaType', params.mediaType);
    if (params?.limit) q.set('limit', String(params.limit));
    if (params?.search) q.set('search', params.search);
    const qs = q.toString();
    return request<{ success: boolean; count: number; hashes: import('../types').MediaHashRecord[] }>(`/media-hashes${qs ? '?' + qs : ''}`);
  },
  createMediaHash: (payload: {
    hash: string;
    mediaType: 'image' | 'sticker' | 'video' | 'audio';
    verdict: 'safe' | 'prohibited' | 'suspicious';
    category?: string;
    reason?: string;
  }) =>
    request<{ success: boolean; hash: string }>('/media-hashes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateMediaHashVerdict: (hash: string, verdict: 'safe' | 'prohibited' | 'suspicious', reason?: string) =>
    request<{ success: boolean; hash: string; verdict: string }>(`/media-hashes/${encodeURIComponent(hash)}/verdict`, {
      method: 'PUT',
      body: JSON.stringify({ verdict, reason }),
    }),

  // Funil de Recuperação de PIX e Checkouts Abandonados
  getAbandonedFunnelStats: () =>
    request<{ success: boolean; stats: import('../types').AbandonedFunnelStats }>('/payments/abandoned/stats'),
  triggerAbandonedFunnelCheck: () =>
    request<{ success: boolean; processed: number; sent: number }>('/payments/abandoned/check', {
      method: 'POST',
    }),

  // Motor de Aquecimento Orgânico P2P de Chips
  getWarmupEngineStatus: () =>
    request<{ success: boolean; stats: import('../types').WarmupEngineStats }>('/instances/warming/status'),
  triggerWarmupCycle: () =>
    request<{ success: boolean; executed: boolean; reason?: string }>('/instances/warming/trigger', {
      method: 'POST',
    }),
  sendWarmupTest: (payload: { sourceInstanceId: string; targetInstanceId: string; message?: string }) =>
    request<{ success: boolean; error?: string; logId?: string }>('/instances/warming/test-exchange', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
