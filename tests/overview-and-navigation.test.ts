import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { deepMergePlain } from '../BE/repositories/groupsRepository.js';
import { isSnapshotDirty, stableSerialize } from '../FE/src/utils/dirtyState.js';
import { createApp } from '../BE/server.js';

vi.mock('../BD/connection.js', () => ({
  query: vi.fn(async () => []),
  exec: vi.fn(async () => ({ affectedRows: 1 })),
  universalQuery: vi.fn(async () => []),
  universalExec: vi.fn(async () => ({ affectedRows: 1 })),
  getDbHealthMetrics: vi.fn(async () => ({ ok: true })),
}));

vi.mock('../BE/services/security/jwtService.js', () => ({
  jwtService: {
    verifyAccessToken: vi.fn(async (token: string) => {
      if (token === 'valid-test-token') {
        return {
          userId: 'user-owner-1',
          tokenVersion: 1,
          jti: 'jti-1',
        };
      }
      throw new Error('Token inválido.');
    }),
  },
}));

vi.mock('../BE/repositories/authRepository.js', () => ({
  authRepository: {
    findUserAuthRowById: vi.fn(async () => ({
      id: 'user-owner-1',
      username: 'owner',
      email: 'owner@nexuswa.local',
      role: 'TENANT_OWNER',
      tenant_id: 'tenant-1',
      is_active: 1,
      token_version: 1,
    })),
    findUserById: vi.fn(async () => ({
      id: 'user-owner-1',
      two_factor_enabled: 1,
      two_factor_method: 'totp',
    })),
  },
}));

vi.mock('../BE/services/tenantService.js', () => ({
  tenantService: {
    getById: vi.fn(async () => ({
      tenant: {
        id: 'tenant-1',
        name: 'Workspace Alpha',
        subscriptionStatus: 'ACTIVE',
        trialEndsAt: null,
        currentPeriodEnd: null,
        hasCustomGeminiKey: true,
        aiUsageCount: 120,
        aiName: 'NexusIA',
        aiPersonality: 'profissional',
        alertsEnabled: true,
        alertWhatsappPhone: '5511999999999',
        globalSettings: {
          globalAdminGroupJid: null,
          defaultTemplates: {},
          onboarding: { lastStep: 2 },
        },
      },
      plan: {
        id: 'plan-pro',
        name: 'Pro Studio',
        maxChips: 5,
        maxGroups: 50,
        maxCommunities: 10,
        aiMonthlyLimit: 5000,
        allowGlobalAiKey: false,
      },
      operational: { allowed: true },
    })),
  },
}));

vi.mock('../BE/services/whatsapp/sessionManager.js', () => ({
  sessionManager: {
    listTenantInstances: vi.fn(async () => [
      {
        id: 'inst-1',
        name: 'Chip Principal',
        role: 'PRIMARY',
        status: 'connected',
        userPhone: '5511999990001',
        userName: 'Operador',
        dailySentCount: 14,
        dailyLimit: 250,
        warmupEnabled: true,
        autoFailover: true,
        failoverPriority: 1,
        error: null,
        lastConnectedAt: '2026-11-14T10:00:00.000Z',
      },
    ]),
  },
}));

vi.mock('../BE/repositories/groupsRepository.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../BE/repositories/groupsRepository.js')>();
  return {
    ...actual,
    groupsRepository: {
      ...actual.groupsRepository,
      listCommunities: vi.fn(async () => [
        {
          id: 'comm-1',
          name: 'Comunidade VIP',
          admin_group_name: 'Staff VIP',
          groups_count: 1,
          admin_groups_count: 1,
          total_participants: 84,
        },
      ]),
      listGroups: vi.fn(async () => [
        {
          id: 'grp-1',
          group_jid: '1203630001@g.us',
          name: 'Grupo Geral VIP',
          community_name: 'Comunidade VIP',
          bot_is_admin: 1,
          is_locked: 0,
          participants_count: 84,
          config_json: JSON.stringify({
            botEnabled: true,
            antiLinkMode: 'delete',
            x9: { enabled: true },
          }),
        },
      ]),
    },
  };
});

vi.mock('../BE/services/security/universalHashService.js', () => ({
  universalHashService: {
    getStats: vi.fn(async () => ({
      totalHashes: 250,
      approvedHashes: 210,
      blockedHashes: 40,
      pendingReviews: 2,
      totalCacheHits: 18,
      tokensSaved: 4200,
      universalBlacklistCount: 95,
      universalWhitelistCount: 12,
    })),
  },
}));

vi.mock('../BE/repositories/moderationRepository.js', () => ({
  moderationRepository: {
    listModerationEventsSummary: vi.fn(async () => ({
      totalEvents: 14,
      deletedCount: 5,
      kickedCount: 1,
      warnedCount: 6,
      aiFlaggedCount: 2,
      activeMutes: 1,
      activeStrikes: 3,
      events: [],
    })),
  },
}));

vi.mock('../BE/repositories/overviewRepository.js', () => ({
  overviewRepository: {
    getTenantMetrics: vi.fn(async () => ({
      presentationCounts: [{ presentation_status: 'PENDING', cnt: 3 }],
      pendingPresentationsPreview: [],
      blacklistCounts: [
        { entry_type: 'PHONE', cnt: 4 },
        { entry_type: 'DDI_BLOCK', cnt: 2 },
      ],
      commandsSummary: { total: 18, enabled_count: 16, custom_count: 3 },
      credentialsByProvider: [{ provider: 'gemini', cnt: 1 }],
      scheduledMessages: [],
      workflows: [{ id: 'wf-1', name: 'Boas-vindas Planilha', trigger_type: 'member_join', is_active: 1, execution_count: 9 }],
      workflowErrors7d: 0,
      outboundWebhooks: { total: 2, active_count: 2, total_failures: 0 },
      inboundWebhooks: { total: 1, active_count: 1, total_hits: 11 },
      apiKeysCount: 2,
      oauthClientsCount: 1,
      activeSessionsCount: 3,
      paymentsSummary: { total_count: 1, total_approved_brl: 197, last_paid_at: '2026-11-01T12:00:00.000Z' },
    })),
  },
}));

vi.mock('../BE/services/audit/logService.js', () => ({
  logService: {
    list: vi.fn(async () => ({
      total: 1,
      logs: [{ id: 'log-1', category: 'system', action: 'chip_connected', level: 'info', created_at: '2026-11-14T10:00:00.000Z' }],
    })),
  },
}));

describe('dirtyState (Detecção Determinística de Alterações)', () => {
  it('ignora ordem de chaves e campos undefined em objetos aninhados', () => {
    const a = { name: 'Grupo', nested: { z: 1, a: true, skip: undefined } };
    const b = { nested: { a: true, z: 1 }, name: 'Grupo' };
    const snap = stableSerialize(a);

    expect(isSnapshotDirty(snap, b)).toBe(false);
    expect(isSnapshotDirty('', b)).toBe(false);
  });

  it('detecta mutações em campos aninhados e arrays', () => {
    const initial = { botEnabled: true, tags: ['a', 'b'], nightMode: { enabled: false } };
    const snap = stableSerialize(initial);

    expect(
      isSnapshotDirty(snap, {
        ...initial,
        nightMode: { enabled: true },
      })
    ).toBe(true);

    expect(
      isSnapshotDirty(snap, {
        ...initial,
        tags: ['a', 'b', 'c'],
      })
    ).toBe(true);
  });
});

describe('deepMergePlain (Configurações Globais & Onboarding)', () => {
  it('mescla progresso do onboarding preservando templates existentes', () => {
    const base = {
      globalAdminGroupJid: '123@g.us',
      defaultTemplates: { welcomeNew: 'Olá!', rulesWarning: 'Siga as regras' },
      onboarding: { lastStep: 2 },
    };

    const merged = deepMergePlain(base, {
      onboarding: { completedAt: '2026-11-14T12:00:00.000Z', lastStep: 5 },
    });

    expect(merged.globalAdminGroupJid).toBe('123@g.us');
    expect(merged.defaultTemplates.welcomeNew).toBe('Olá!');
    expect(merged.defaultTemplates.rulesWarning).toBe('Siga as regras');
    expect(merged.onboarding.lastStep).toBe(5);
    expect(merged.onboarding.completedAt).toBe('2026-11-14T12:00:00.000Z');
  });

  it('bloqueia chaves de poluição de protótipo (__proto__, constructor, prototype)', () => {
    const payload = JSON.parse('{"__proto__":{"polluted":true},"constructor":{"bad":1},"prototype":{"bad":2},"safe":"ok"}');
    const merged = deepMergePlain({}, payload);

    expect((Object.prototype as any).polluted).toBeUndefined();
    expect(merged.safe).toBe('ok');
    expect(Object.prototype.hasOwnProperty.call(merged, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(merged, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(merged, 'prototype')).toBe(false);
  });
});

describe('GET /api/overview (Dashboard Interativa Consolidada)', () => {
  const app = createApp();

  it('recusa acesso sem autenticação (401)', async () => {
    const res = await request(app).get('/api/overview');
    expect(res.status).toBe(401);
  });

  it('retorna telemetria consolidada completa quando autenticado', async () => {
    const res = await request(app)
      .get('/api/overview')
      .set('Authorization', 'Bearer valid-test-token');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const data = res.body.overview;
    expect(data.planUsage.planName).toBe('Pro Studio');
    expect(data.planUsage.chips.connected).toBe(1);
    expect(data.planUsage.ai.byokConfigured).toBe(true);
    expect(data.groupsSummary.total).toBe(1);
    expect(data.groupsSummary.protectionsBreakdown.antiLinkEnabled).toBe(1);
    expect(data.groupsSummary.protectionsBreakdown.x9Enabled).toBe(1);
    expect(data.presentations.pending).toBe(3);
    expect(data.moderation.pendingReviews).toBe(2);
    expect(data.blacklist.localTotal).toBe(6);
    expect(data.automation.workflowsActive).toBe(1);
    expect(data.securityAndApi.twoFactorEnabled).toBe(true);
    expect(data.billingSummary.totalApprovedBrl).toBe(197);
    expect(data.recentLogs).toHaveLength(1);
  });
});
