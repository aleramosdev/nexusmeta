import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { exec, query } from '../BD/connection.js';
import { NotFoundError, ValidationError } from '../BE/middlewares/http.middleware.js';
import { groupsRepository } from '../BE/repositories/groupsRepository.js';
import { createApp } from '../BE/server.js';
import { aiUsageService, estimateTokensAndCost } from '../BE/services/ai/aiUsageService.js';
import { computeConfigDiff, configAdvisorService } from '../BE/services/ai/configAdvisorService.js';
import { fridayEngine } from '../BE/services/ai/fridayEngine.js';
import { groupScheduler } from '../BE/services/whatsapp/groupScheduler.js';
import { sendQueue } from '../BE/services/whatsapp/sendQueue.js';
import { sessionManager } from '../BE/services/whatsapp/sessionManager.js';

vi.mock('../BD/connection.js', () => {
  const mockQuery = vi.fn(async () => []);
  const mockExec = vi.fn(async () => ({ affectedRows: 1 }));
  const mockUniQuery = vi.fn(async () => []);
  const mockUniExec = vi.fn(async () => ({ affectedRows: 1 }));
  return {
    query: mockQuery,
    exec: mockExec,
    universalQuery: mockUniQuery,
    universalExec: mockUniExec,
    getDialect: vi.fn(() => 'mysql'),
    withTransaction: vi.fn(async (fn: any) =>
      await fn({
        query: mockQuery,
        exec: mockExec,
        universalQuery: mockUniQuery,
        universalExec: mockUniExec,
      })
    ),
    getDbHealthMetrics: vi.fn(async () => ({ ok: true })),
  };
});

vi.mock('../BE/services/security/jwtService.js', () => ({
  jwtService: {
    verifyAccessToken: vi.fn(async (token: string) => {
      if (token === 'valid-v5-token') {
        return {
          userId: 'user-v5-1',
          tokenVersion: 1,
          jti: 'jti-v5-1',
        };
      }
      throw new Error('Token inválido.');
    }),
  },
}));

vi.mock('../BE/repositories/authRepository.js', () => ({
  authRepository: {
    findUserAuthRowById: vi.fn(async () => ({
      id: 'user-v5-1',
      username: 'v5-owner',
      email: 'v5@nexuswa.local',
      role: 'TENANT_OWNER',
      tenant_id: 'tenant-v5-1',
      is_active: 1,
      token_version: 1,
    })),
    findUserById: vi.fn(async () => ({
      id: 'user-v5-1',
      two_factor_enabled: 0,
      two_factor_method: 'none',
    })),
  },
}));

vi.mock('../BE/services/tenantService.js', () => ({
  mapPlanRow: (r: any) => r,
  tenantService: {
    isOperational: vi.fn(async () => ({ allowed: true })),
    getById: vi.fn(async () => ({
      tenant: {
        id: 'tenant-v5-1',
        name: 'Workspace V5',
        subscriptionStatus: 'ACTIVE',
        trialEndsAt: null,
        currentPeriodEnd: null,
        hasCustomGeminiKey: true,
        aiUsageCount: 25,
        aiName: 'NexusIA',
        aiPersonality: 'profissional',
        alertsEnabled: false,
        alertWhatsappPhone: null,
        globalSettings: {},
      },
      plan: {
        id: 'plan-pro',
        name: 'Pro Studio',
        maxChips: 5,
        maxGroups: 50,
        maxCommunities: 10,
        aiMonthlyLimit: 5000,
        allowGlobalAiKey: true,
      },
      operational: { allowed: true },
    })),
  },
}));

vi.mock('../BE/repositories/groupsRepository.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../BE/repositories/groupsRepository.js')>();
  return {
    ...actual,
    groupsRepository: {
      ...actual.groupsRepository,
      findGroupById: vi.fn(),
      listRecentMessages: vi.fn(async () => []),
      updateGroupConfigJson: vi.fn(async () => {}),
      findCommunityById: vi.fn(),
      updateCommunity: vi.fn(async () => {}),
      listCommunityGroupsConfig: vi.fn(async () => []),
      createConfigSnapshot: vi.fn(async () => {}),
      listConfigSnapshots: vi.fn(async () => []),
      findConfigSnapshotById: vi.fn(),
      markConfigSnapshotRolledBack: vi.fn(async () => {}),
    },
  };
});

vi.mock('../BE/services/ai/fridayEngine.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../BE/services/ai/fridayEngine.js')>();
  return {
    ...actual,
    fridayEngine: {
      ...actual.fridayEngine,
      generateJsonWithFallback: vi.fn(async () => ({ ok: false, error: 'offline-mock' })),
      processConversation: vi.fn(async () => ({
        replyText: 'Resposta teste com persona customizada.',
        shouldMentionAdmins: false,
        splitMessages: false,
        typingSimulation: false,
      })),
    },
  };
});

vi.mock('../BE/services/audit/logService.js', () => ({
  logService: {
    record: vi.fn(async () => {}),
    list: vi.fn(async () => ({ total: 0, logs: [] })),
  },
}));

describe('Melhoria #1: Per-Chip Pacing & Queue Telemetry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('aplica pacing por instância, contabiliza processed/failed/lastDelayMs e sincroniza no PATCH /api/instances/:id', async () => {
    sendQueue.setInstancePacing('chip-fast', 320, 420);
    const out = await sendQueue.enqueue(
      'chip-fast',
      async () => 'ok-sent',
      { minDelayMs: 150, maxDelayMs: 170 }
    );
    expect(out).toBe('ok-sent');

    await expect(
      sendQueue.enqueue('chip-fast', async () => {
        throw new Error('Socket timeout simulado');
      })
    ).rejects.toThrow('Socket timeout simulado');

    const stats = sendQueue.getInstanceTelemetry('chip-fast');
    expect(stats.minDelayMs).toBe(320);
    expect(stats.maxDelayMs).toBe(420);
    expect(stats.processedCount).toBeGreaterThanOrEqual(1);
    expect(stats.failedCount).toBeGreaterThanOrEqual(1);
    expect(stats.pendingCount).toBe(0);
    expect(stats.lastDelayMs).toBeGreaterThanOrEqual(150);
    expect(stats.lastSentAt).toBeTruthy();
    expect(stats.lastError).toContain('Socket timeout simulado');
    expect(sendQueue.getAllTelemetry()['chip-fast']).toBeDefined();

    // Verifica sincronização em runtime ao atualizar chip via HTTP
    const app = createApp();
    vi.mocked(query)
      .mockResolvedValueOnce([{ id: '11111111-1111-4111-8111-111111111111' }]) // ownership check
      .mockResolvedValueOnce([{ warmup_started_at: null }]); // warmup check

    const rtMock: any = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Chip Vendas',
      role: 'PRIMARY',
      dailyLimit: 250,
      minDelayMs: 1800,
      maxDelayMs: 4200,
    };
    const spyRt = vi.spyOn(sessionManager, 'getRuntimeState').mockResolvedValueOnce(rtMock);

    const res = await request(app)
      .patch('/api/instances/11111111-1111-4111-8111-111111111111')
      .set('Authorization', 'Bearer valid-v5-token')
      .send({ minDelayMs: 2400, maxDelayMs: 5100 });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const syncedPacing = sendQueue.getInstanceTelemetry('11111111-1111-4111-8111-111111111111');
    expect(syncedPacing.minDelayMs).toBe(2400);
    expect(syncedPacing.maxDelayMs).toBe(5100);
    spyRt.mockRestore();
  });
});

describe('Melhoria #2: AI Config Advisor Diff Preview, Snapshots & Rollback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calcula diff field-a-field (Antes -> Depois), grava snapshot e executa rollback único', async () => {
    const diffs = computeConfigDiff(
      {
        antiLinkMode: 'off',
        nightModeEnabled: false,
        nightTimezone: 'America/Sao_Paulo',
      },
      {
        antiLinkMode: 'block_all',
        nightModeEnabled: true,
        nightTimezone: 'America/Manaus',
      }
    );

    const fields = diffs.map((d) => d.field);
    expect(fields).toContain('antiLinkMode');
    expect(fields).toContain('nightModeEnabled');
    expect(fields).toContain('nightTimezone');
    const tzDiff = diffs.find((d) => d.field === 'nightTimezone')!;
    expect(tzDiff.beforeValue).toBe('America/Sao_Paulo');
    expect(tzDiff.afterValue).toBe('America/Manaus');

    vi.mocked(groupsRepository.findGroupById).mockResolvedValueOnce({
      id: 'grp-snap-1',
      group_jid: '1203630077@g.us',
      name: 'Builders Manaus',
      config_json: JSON.stringify({ antiLinkMode: 'off', nightTimezone: 'America/Sao_Paulo' }),
    });

    const applied = await configAdvisorService.applyRecommendation({
      tenantId: 'tenant-v5-1',
      actorName: 'v5-owner',
      targetType: 'group',
      targetId: 'grp-snap-1',
      toneLabel: 'Sério / Executivo',
      configPatch: { antiLinkMode: 'block_all', nightTimezone: 'America/Manaus' },
    });

    expect(applied.snapshotId).toBeTruthy();
    expect(groupsRepository.createConfigSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant-v5-1',
        targetType: 'group',
        targetId: 'grp-snap-1',
        toneLabel: 'Sério / Executivo',
      })
    );

    // Simula listagem de snapshots via rota
    const snapUuid = '22222222-2222-4222-8222-222222222222';
    vi.mocked(groupsRepository.listConfigSnapshots).mockResolvedValueOnce([
      {
        id: snapUuid,
        tenant_id: 'tenant-v5-1',
        target_type: 'group',
        target_id: 'grp-snap-1',
        target_name: 'Builders Manaus',
        actor_name: 'v5-owner',
        reason: 'ai_config_advisor',
        tone_label: 'Sério / Executivo',
        items_json: JSON.stringify([{ groupId: 'grp-snap-1', previousConfigJson: '{"antiLinkMode":"off"}' }]),
        applied_keys_json: JSON.stringify(['antiLinkMode', 'nightTimezone']),
        rolled_back_at: null,
        rolled_back_by: null,
        created_at: new Date().toISOString(),
      },
    ]);

    const app = createApp();
    const listRes = await request(app)
      .get('/api/ai/config-snapshots?targetType=group&targetId=grp-snap-1')
      .set('Authorization', 'Bearer valid-v5-token');
    expect(listRes.status).toBe(200);
    expect(listRes.body.snapshots).toHaveLength(1);
    expect(listRes.body.snapshots[0].id).toBe(snapUuid);

    // Rollback bem-sucedido
    vi.mocked(groupsRepository.findConfigSnapshotById).mockResolvedValueOnce({
      id: snapUuid,
      tenant_id: 'tenant-v5-1',
      target_type: 'group',
      target_id: 'grp-snap-1',
      target_name: 'Builders Manaus',
      items_json: JSON.stringify([{ groupId: 'grp-snap-1', previousConfigJson: '{"antiLinkMode":"off"}' }]),
      previous_comm_description: null,
      rolled_back_at: null,
    });

    const rbRes = await request(app)
      .post(`/api/ai/config-snapshots/${snapUuid}/rollback`)
      .set('Authorization', 'Bearer valid-v5-token');
    expect(rbRes.status).toBe(200);
    expect(rbRes.body.restoredCount).toBe(1);
    expect(groupsRepository.updateGroupConfigJson).toHaveBeenCalledWith(
      'tenant-v5-1',
      'grp-snap-1',
      '{"antiLinkMode":"off"}'
    );
    expect(groupsRepository.markConfigSnapshotRolledBack).toHaveBeenCalledWith(
      'tenant-v5-1',
      snapUuid,
      'v5-owner'
    );

    // Impede duplo rollback no mesmo snapshot
    vi.mocked(groupsRepository.findConfigSnapshotById).mockResolvedValueOnce({
      id: snapUuid,
      rolled_back_at: new Date().toISOString(),
    });
    await expect(
      configAdvisorService.rollbackSnapshot({
        tenantId: 'tenant-v5-1',
        actorName: 'v5-owner',
        snapshotId: snapUuid,
      })
    ).rejects.toBeInstanceOf(ValidationError);

    vi.mocked(groupsRepository.findConfigSnapshotById).mockResolvedValueOnce(null);
    await expect(
      configAdvisorService.rollbackSnapshot({
        tenantId: 'tenant-v5-1',
        actorName: 'v5-owner',
        snapshotId: snapUuid,
      })
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('Melhoria #3: Controllers MVC & Validação Zod nas Rotas Refatoradas', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('atende rotas refatoradas e rejeita payloads inválidos via validateRequest', async () => {
    const [logsRes, cmdRes, blRes, wfRes, plansRes] = await Promise.all([
      request(app).get('/api/logs').set('Authorization', 'Bearer valid-v5-token'),
      request(app).get('/api/commands').set('Authorization', 'Bearer valid-v5-token'),
      request(app).get('/api/blacklist').set('Authorization', 'Bearer valid-v5-token'),
      request(app).get('/api/workflows').set('Authorization', 'Bearer valid-v5-token'),
      request(app).get('/api/billing/plans'),
    ]);

    expect(logsRes.status).toBe(200);
    expect(cmdRes.status).toBe(200);
    expect(cmdRes.body.availableActionKeys.length).toBeGreaterThan(0);
    expect(blRes.status).toBe(200);
    expect(wfRes.status).toBe(200);
    expect(plansRes.status).toBe(200);

    // Zod deve rejeitar criação de comando sem triggerName
    const badCmd = await request(app)
      .post('/api/commands')
      .set('Authorization', 'Bearer valid-v5-token')
      .send({ triggerName: '', customReply: 'oi' });
    expect(badCmd.status).toBe(400);
    expect(badCmd.body.code).toBe('VALIDATION_ERROR');

    // Zod deve rejeitar blacklist sem phoneOrDdi e sem lid
    const badBl = await request(app)
      .post('/api/blacklist')
      .set('Authorization', 'Bearer valid-v5-token')
      .send({ scope: 'GLOBAL', phoneOrDdi: '', lid: '' });
    expect(badBl.status).toBe(400);
    expect(badBl.body.code).toBe('VALIDATION_ERROR');
  });
});

describe('Melhoria #4: Fuso Horário Noturno & Agenda de Próximos Eventos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calcula próximos eventos respeitando nightTimezone e ordena em GET /api/groups/upcoming-events', async () => {
    vi.mocked(query)
      .mockResolvedValueOnce([
        {
          group_jid: '1203630055@g.us',
          name: 'Grupo Acre / Manaus',
          bot_is_admin: 1,
          config_json: JSON.stringify({
            botEnabled: true,
            nightModeEnabled: true,
            nightCloseTime: '22:00',
            nightOpenTime: '07:00',
            nightTimezone: 'America/Manaus',
          }),
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'pm-1',
          group_jid: '1203630055@g.us',
          member_name: 'Maria Nova',
          member_phone: '5592999991111',
          deadline_at: new Date(Date.now() + 25 * 60_000).toISOString(),
          group_name: 'Grupo Acre / Manaus',
          config_json: JSON.stringify({ nightTimezone: 'America/Manaus' }),
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'sm-1',
          group_jid: '1203630055@g.us',
          group_name: 'Grupo Acre / Manaus',
          title: 'Bom dia comunidade',
          schedule_time: '08:30',
          timezone: 'America/Manaus',
          message_type: 'text',
          is_active: 1,
        },
      ]);

    const app = createApp();
    const res = await request(app)
      .get('/api/groups/upcoming-events')
      .set('Authorization', 'Bearer valid-v5-token');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.events.length).toBe(3);

    const nightEv = res.body.events.find((e: any) => e.eventType === 'night_close' || e.eventType === 'night_open');
    expect(nightEv).toBeDefined();
    expect(nightEv.timezone).toBe('America/Manaus');

    const mins = res.body.events.map((e: any) => e.minutesUntil);
    expect([...mins].sort((a, b) => a - b)).toEqual(mins);

    // Valida diretamente via service também com banco vazio
    const emptyEvents = await groupScheduler.getUpcomingEvents('tenant-empty');
    expect(emptyEvents).toEqual([]);
  });
});

describe('Melhoria #5: Telemetria Segmentada de IA & Sandbox de Persona no Playground', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calcula tokens/custo USD, agrega breakdown por recurso/modelo e encaminha overrideGroupPersona', async () => {
    const est = estimateTokensAndCost({
      modelUsed: 'gemini-2.5-flash',
      promptChars: 4000,
      replyChars: 800,
    });
    expect(est.inputTokens).toBe(1000);
    expect(est.outputTokens).toBe(200);
    expect(est.totalTokens).toBe(1200);
    expect(est.costUsd).toBeGreaterThan(0);

    const dayIso = '2026-11-14T12:00:00.000Z';
    const rawEvents = [
      ...Array.from({ length: 12 }, () => ({
        feature: 'chat_grupo',
        model_used: 'gemini-2.5-flash',
        estimated_tokens: 800,
        estimated_cost_usd: 0.0002,
        saved_by_cache: 0,
        tokens_saved_estimate: 0,
        created_at: dayIso,
      })),
      ...Array.from({ length: 3 }, () => ({
        feature: 'config_advisor',
        model_used: 'gemini-2.5-flash',
        estimated_tokens: 1500,
        estimated_cost_usd: 0.0004,
        saved_by_cache: 0,
        tokens_saved_estimate: 0,
        created_at: dayIso,
      })),
    ];
    vi.mocked(query).mockResolvedValueOnce(rawEvents);

    const app = createApp();
    const bdRes = await request(app)
      .get('/api/ai/usage-breakdown?days=14')
      .set('Authorization', 'Bearer valid-v5-token');

    expect(bdRes.status).toBe(200);
    expect(bdRes.body.breakdown.periodDays).toBe(14);
    expect(bdRes.body.breakdown.totalCalls).toBe(15);
    expect(bdRes.body.breakdown.totalEstimatedTokens).toBe(14100);
    expect(bdRes.body.breakdown.byFeature).toHaveLength(2);
    expect(bdRes.body.breakdown.byModel[0].model).toBe('gemini-2.5-flash');

    // Também testa recordEvent gravando via exec
    await aiUsageService.recordEvent({
      tenantId: 'tenant-v5-1',
      feature: 'playground',
      modelUsed: 'gemini-2.5-flash',
      keySource: 'tenant_byok',
      promptChars: 240,
      replyChars: 120,
    });
    expect(exec).toHaveBeenCalled();

    // Testa overrideGroupPersona no POST /api/ai/playground
    const playRes = await request(app)
      .post('/api/ai/playground')
      .set('Authorization', 'Bearer valid-v5-token')
      .send({
        message: 'Qual o foco deste grupo?',
        groupJid: 'playground@g.us',
        isPendingPresentation: false,
        overrideGroupPersona: 'Seja extremamente técnico em redes Cisco.',
      });

    expect(playRes.status).toBe(200);
    expect(fridayEngine.processConversation).toHaveBeenCalledWith(
      expect.objectContaining({
        overrideGroupPersona: 'Seja extremamente técnico em redes Cisco.',
        isPlayground: true,
      })
    );
  });
});
