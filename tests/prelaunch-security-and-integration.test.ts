import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  activeUserRef,
  dbState,
  mockDisconnectInstance,
  mockClearInstanceAuthState,
  mockSendPresenceUpdate,
  mockSockSendMessage,
} = vi.hoisted(() => ({
  activeUserRef: {
    userId: '11111111-1111-4111-8111-111111111111',
    tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    username: 'tenantA_owner',
  },
  dbState: {
    instances: new Map<string, any>(),
    communities: new Map<string, any>(),
    groups: new Map<string, any>(),
    snapshots: [] as any[],
    postLists: new Map<string, any>(),
    postMedia: new Map<string, any>(),
  },
  mockDisconnectInstance: vi.fn(async () => {}),
  mockClearInstanceAuthState: vi.fn(async () => {}),
  mockSendPresenceUpdate: vi.fn(async () => {}),
  mockSockSendMessage: vi.fn(async (jid: string, payload: any) => ({
    key: { id: `wa-${Date.now()}`, remoteJid: jid, fromMe: true },
    payload,
  })),
}));

vi.mock('../BD/connection.js', () => ({
  query: vi.fn(async (sql: string, params: any[] = []) => {
    const s = sql.replace(/\s+/g, ' ').trim();
    if (s.startsWith('SELECT id FROM whatsapp_instances WHERE id = ? AND tenant_id = ?')) {
      const row = dbState.instances.get(params[0]);
      return row && row.tenant_id === params[1] ? [{ id: row.id }] : [];
    }
    if (s.includes('FROM communities c') && s.includes('WHERE c.id = ? AND c.tenant_id = ?')) {
      const row = dbState.communities.get(params[1]);
      return row && row.tenant_id === params[2]
        ? [{ ...row, groups_count: 1, total_participants: 10 }]
        : [];
    }
    if (s.includes('FROM communities c') && s.includes('WHERE c.tenant_id = ?')) {
      return Array.from(dbState.communities.values()).filter((c) => c.tenant_id === params[0]);
    }
    if (s.startsWith('SELECT * FROM communities WHERE tenant_id = ? AND id IN')) {
      const tenantId = params[0];
      const ids = new Set(params.slice(1));
      return Array.from(dbState.communities.values()).filter((c) => c.tenant_id === tenantId && ids.has(c.id));
    }
    if (s.startsWith('SELECT * FROM whatsapp_groups WHERE id = ? AND tenant_id = ?')) {
      const row = dbState.groups.get(params[0]);
      return row && row.tenant_id === params[1] ? [row] : [];
    }
    if (s.startsWith('SELECT * FROM whatsapp_groups WHERE tenant_id = ? AND id IN')) {
      const tenantId = params[0];
      const ids = new Set(params.slice(1));
      return Array.from(dbState.groups.values()).filter((g) => g.tenant_id === tenantId && ids.has(g.id));
    }
    if (s.includes('FROM post_lists l') && s.includes('WHERE l.id = ? AND l.tenant_id = ?')) {
      const row = dbState.postLists.get(params[0]);
      return row && row.tenant_id === params[1] ? [{ ...row, items_count: 0, enabled_items_count: 0 }] : [];
    }
    if (s.includes('FROM post_media_assets') && s.includes('WHERE id = ? AND tenant_id = ?')) {
      const row = dbState.postMedia.get(params[0]);
      return row && row.tenant_id === params[1] ? [row] : [];
    }
    return [];
  }),
  exec: vi.fn(async (sql: string, params: any[] = []) => {
    const s = sql.replace(/\s+/g, ' ').trim();
    if (s.startsWith('DELETE FROM whatsapp_instances WHERE id = ? AND tenant_id = ?')) {
      const row = dbState.instances.get(params[0]);
      if (row && row.tenant_id === params[1]) {
        dbState.instances.delete(params[0]);
        return { affectedRows: 1 };
      }
      return { affectedRows: 0 };
    }
    if (s.startsWith('INSERT INTO config_snapshots')) {
      dbState.snapshots.push({
        id: params[0],
        tenant_id: params[1],
        target_type: params[2],
        target_id: params[3],
        reason: params[6],
        items_json: params[9],
        applied_keys_json: params[10],
      });
      return { affectedRows: 1 };
    }
    if (s.startsWith('UPDATE whatsapp_groups SET config_json = ? WHERE id = ? AND tenant_id = ?')) {
      const row = dbState.groups.get(params[1]);
      if (row && row.tenant_id === params[2]) {
        row.config_json = params[0];
        return { affectedRows: 1 };
      }
      return { affectedRows: 0 };
    }
    return { affectedRows: 1 };
  }),
  universalQuery: vi.fn(async () => []),
  universalExec: vi.fn(async () => ({ affectedRows: 1 })),
  getDbHealthMetrics: vi.fn(async () => ({ mainOk: true, universalOk: true, latencyMs: 1, sslEnabled: false })),
}));

vi.mock('../BE/services/security/jwtService.js', () => ({
  jwtService: {
    verifyAccessToken: vi.fn(async () => ({
      userId: activeUserRef.userId,
      tokenVersion: 1,
      jti: 'jti-prelaunch-test',
    })),
  },
}));

vi.mock('../BE/repositories/authRepository.js', () => ({
  authRepository: {
    findUserAuthRowById: vi.fn(async () => ({
      id: activeUserRef.userId,
      username: activeUserRef.username,
      email: `${activeUserRef.username}@nexuswa.local`,
      role: 'TENANT_OWNER',
      tenant_id: activeUserRef.tenantId,
      is_active: 1,
      token_version: 1,
    })),
  },
}));

vi.mock('../BE/services/tenantService.js', () => ({
  tenantService: {
    isOperational: vi.fn(async () => ({ allowed: true })),
    getById: vi.fn(async () => ({
      tenant: { id: activeUserRef.tenantId, globalSettings: {} },
      plan: { maxChips: 10, maxGroups: 50, maxCommunities: 10 },
    })),
  },
}));

vi.mock('../BE/services/audit/logService.js', () => ({
  logService: {
    record: vi.fn(async () => {}),
  },
}));

vi.mock('../BE/services/whatsapp/mysqlAuthState.js', () => ({
  clearInstanceAuthState: mockClearInstanceAuthState,
}));

vi.mock('../BE/services/whatsapp/sessionManager.js', () => ({
  sessionManager: {
    disconnectInstance: mockDisconnectInstance,
    resolveSocketForGroup: vi.fn(() => ({
      instanceId: 'chip-audio-1',
      sock: {
        presenceSubscribe: vi.fn(async () => {}),
        sendPresenceUpdate: mockSendPresenceUpdate,
        sendMessage: mockSockSendMessage,
      },
    })),
    listTenantInstances: vi.fn(async () => [{ id: 'chip-audio-1', name: 'Chip Audio', status: 'connected' }]),
  },
}));

vi.mock('../BE/services/whatsapp/sendQueue.js', () => ({
  sendQueue: {
    enqueue: vi.fn(async (_instanceId: string, fn: () => Promise<any>) => fn()),
    sendHumanizedText: vi.fn(async () => ({ key: { id: 'txt-1' } })),
    setInstancePacing: vi.fn(),
  },
}));

import { createApp } from '../BE/server.js';
import { postMediaService } from '../BE/services/posts/postMediaService.js';
import { postPublisherService } from '../BE/services/posts/postPublisherService.js';

const TENANT_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TENANT_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const INST_A_ID = '11111111-1111-4111-8111-000000000001';
const COMM_A_ID = '22222222-2222-4222-8222-000000000001';
const GRP_A_1 = '33333333-3333-4333-8333-000000000001';
const GRP_A_2 = '33333333-3333-4333-8333-000000000002';
const LIST_A_ID = '44444444-4444-4444-8444-000000000001';
const MEDIA_A_ID = '55555555-5555-4555-8555-000000000001';

describe('Pre-Launch Security, Cross-Tenant IDOR, SSRF/XSS, Snapshots & WhatsApp Fidelity', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
    dbState.instances.clear();
    dbState.communities.clear();
    dbState.groups.clear();
    dbState.snapshots = [];
    dbState.postLists.clear();
    dbState.postMedia.clear();

    activeUserRef.tenantId = TENANT_A;
    activeUserRef.userId = '11111111-1111-4111-8111-111111111111';
    activeUserRef.username = 'tenantA_owner';

    dbState.instances.set(INST_A_ID, { id: INST_A_ID, tenant_id: TENANT_A, name: 'Chip A' });
    dbState.communities.set(COMM_A_ID, {
      id: COMM_A_ID,
      tenant_id: TENANT_A,
      name: 'Comunidade A',
      description: 'Desc A',
      admin_group_jid: 'staff@g.us',
      admin_group_name: 'Staff A',
      welcome_veteran_template: 'Oi Veterano',
    });
    dbState.groups.set(GRP_A_1, {
      id: GRP_A_1,
      tenant_id: TENANT_A,
      group_jid: 'grp1@g.us',
      name: 'Grupo A1',
      config_json: JSON.stringify({ nightModeEnabled: true, nightCloseTime: '22:00' }),
    });
    dbState.groups.set(GRP_A_2, {
      id: GRP_A_2,
      tenant_id: TENANT_A,
      group_jid: 'grp2@g.us',
      name: 'Grupo A2',
      config_json: JSON.stringify({ nightModeEnabled: false, nightCloseTime: '23:00' }),
    });
    dbState.postLists.set(LIST_A_ID, {
      id: LIST_A_ID,
      tenant_id: TENANT_A,
      name: 'Lista A',
      status: 'active',
      target_scope: 'selected_groups',
      target_group_jids_json: '["grp1@g.us"]',
      schedule_times_json: '["09:00"]',
      weekdays_json: '[0,1,2,3,4,5,6]',
    });
    dbState.postMedia.set(MEDIA_A_ID, {
      id: MEDIA_A_ID,
      tenant_id: TENANT_A,
      file_name: 'banner.png',
      media_type: 'image',
      mime_type: 'image/png',
      binary_data: Buffer.from('fake-png-bytes'),
    });
  });

  it('1. Bloqueia ataque Cross-Tenant IDOR em DELETE /instances, Communities, Copy-Config e Posts', async () => {
    // Atacante autenticado no Tenant B
    activeUserRef.tenantId = TENANT_B;
    activeUserRef.userId = '99999999-9999-4999-8999-999999999999';
    activeUserRef.username = 'attacker_tenantB';

    const delInstRes = await request(app)
      .delete(`/api/instances/${INST_A_ID}`)
      .set('Authorization', 'Bearer fake-jwt');
    expect(delInstRes.status).toBe(404);
    // Garante que NÃO desconectou o chip nem limpou auth Baileys do Tenant A
    expect(mockDisconnectInstance).not.toHaveBeenCalled();
    expect(mockClearInstanceAuthState).not.toHaveBeenCalled();
    expect(dbState.instances.has(INST_A_ID)).toBe(true);

    const patchCommRes = await request(app)
      .patch(`/api/groups/communities/${COMM_A_ID}`)
      .set('Authorization', 'Bearer fake-jwt')
      .send({ name: 'Hacked Community' });
    expect(patchCommRes.status).toBe(404);

    const bulkCommRes = await request(app)
      .post(`/api/groups/communities/${COMM_A_ID}/bulk-config`)
      .set('Authorization', 'Bearer fake-jwt')
      .send({ config: { botEnabled: false } });
    expect(bulkCommRes.status).toBe(404);

    const delCommRes = await request(app)
      .delete(`/api/groups/communities/${COMM_A_ID}`)
      .set('Authorization', 'Bearer fake-jwt');
    expect(delCommRes.status).toBe(404);
    expect(dbState.communities.has(COMM_A_ID)).toBe(true);

    const copyGroupRes = await request(app)
      .post('/api/groups/copy-config')
      .set('Authorization', 'Bearer fake-jwt')
      .send({ sourceGroupId: GRP_A_1, targetGroupIds: [GRP_A_2], sections: ['night'] });
    expect(copyGroupRes.status).toBe(404);

    const getListRes = await request(app)
      .get(`/api/posts/lists/${LIST_A_ID}`)
      .set('Authorization', 'Bearer fake-jwt');
    expect(getListRes.status).toBe(404);
  });

  it('2. Bloqueia SSRF via redirecionamento 302 para IP privado, MIME HTML/SVG e XSS em links de postagem', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');

    // Simula redirecionamento 302 de domínio público para Cloud Metadata / Localhost
    fetchMock.mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: 'http://169.254.169.254/latest/meta-data/' },
      })
    );
    await expect(
      postMediaService.resolveMediaBuffer(TENANT_A, null, 'https://cdn.exemplo.com/redirect.jpg')
    ).rejects.toThrow(/SSRF/i);

    // Simula resposta text/html ou image/svg+xml mascarada de mídia
    fetchMock.mockResolvedValueOnce(
      new Response('<html><script>alert(1)</script></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      })
    );
    await expect(
      postMediaService.resolveMediaBuffer(TENANT_A, null, 'https://cdn.exemplo.com/evil.png')
    ).rejects.toThrow(/não permitido/i);

    fetchMock.mockRestore();

    // Tenta cadastrar item com link javascript: ou mediaUrl SSRF via API
    const xssLinkRes = await request(app)
      .post(`/api/posts/lists/${LIST_A_ID}/items`)
      .set('Authorization', 'Bearer fake-jwt')
      .send({
        title: 'Payload Malicioso',
        contentType: 'link',
        textBody: 'Clique aqui',
        links: [{ url: 'javascript:alert(document.cookie)', label: 'XSS' }],
      });
    expect(xssLinkRes.status).toBe(400);

    const ssrfUrlRes = await request(app)
      .post(`/api/posts/lists/${LIST_A_ID}/items`)
      .set('Authorization', 'Bearer fake-jwt')
      .send({
        title: 'Media SSRF',
        contentType: 'image',
        textBody: 'Teste',
        mediaUrl: 'http://127.0.0.1:3000/api/health',
      });
    expect(ssrfUrlRes.status).toBe(400);

    // Verifica headers CSP sandbox + nosniff no download de mídia
    const mediaBinRes = await request(app)
      .get(`/api/posts/media/${MEDIA_A_ID}`)
      .set('Authorization', 'Bearer fake-jwt');
    expect(mediaBinRes.status).toBe(200);
    expect(mediaBinRes.headers['x-content-type-options']).toBe('nosniff');
    expect(mediaBinRes.headers['content-security-policy']).toContain("default-src 'none'");
    expect(mediaBinRes.headers['content-security-policy']).toContain('sandbox');
  });

  it('3. Impõe limite anti-DoS em cópia em lote (>200) e grava config_snapshots para rollback seguro', async () => {
    const tooManyIds = Array.from({ length: 205 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
    const dosRes = await request(app)
      .post('/api/groups/copy-config')
      .set('Authorization', 'Bearer fake-jwt')
      .send({
        sourceGroupId: GRP_A_1,
        targetGroupIds: tooManyIds,
        sections: ['night'],
      });
    expect(dosRes.status).toBe(400);

    // Cópia legítima entre grupos do mesmo tenant gera config_snapshot
    const copyOkRes = await request(app)
      .post('/api/groups/copy-config')
      .set('Authorization', 'Bearer fake-jwt')
      .send({
        sourceGroupId: GRP_A_1,
        targetGroupIds: [GRP_A_2],
        sections: ['night'],
      });
    expect(copyOkRes.status).toBe(200);
    expect(copyOkRes.body.updatedCount).toBe(1);
    expect(dbState.snapshots.length).toBe(1);
    expect(dbState.snapshots[0].target_type).toBe('group');
    expect(dbState.snapshots[0].target_id).toBe(GRP_A_1);
  });

  it('4. Emite presença nativa "recording" para áudio e "composing" para imagem no WhatsApp', async () => {
    const audioList = {
      id: LIST_A_ID,
      tenantId: TENANT_A,
      name: 'Lista Audio',
      description: null,
      category: 'geral',
      status: 'active' as const,
      targetScope: 'selected_groups' as const,
      targetCommunityId: null,
      targetGroupJids: ['grp1@g.us'],
      excludeGroupJids: [],
      rotationMode: 'sequential' as const,
      loopEnabled: true,
      currentItemIndex: 0,
      itemsPerRun: 1,
      scheduleMode: 'manual_only' as const,
      scheduleTimes: [],
      intervalMinutes: 60,
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      timezone: 'America/Sao_Paulo',
      activeWindowStart: '00:00',
      activeWindowEnd: '23:59',
      startsAt: null,
      endsAt: null,
      nextRunAt: null,
      lastRunAt: null,
      lastRunSlotKey: null,
      chipStrategy: 'tenant_circulation' as const,
      pinnedInstanceId: null,
      chipRrCursor: 0,
      interGroupDelayMinSec: 1,
      interGroupDelayMaxSec: 1,
      simulateTyping: true,
      cleanupPreviousPost: false,
      pinMessage: false,
      pinDurationHours: 24,
      mentionMode: 'none' as const,
      autoDeleteAfterMinutes: 0,
      defaultAiMode: 'none' as const,
      aiTone: 'vendas' as const,
      aiPerGroupVariation: false,
      aiCustomBriefing: null,
      totalRuns: 0,
      totalMessagesSent: 0,
      totalFailures: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const audioMediaId = '66666666-6666-4666-8666-000000000001';
    dbState.postMedia.set(audioMediaId, {
      id: audioMediaId,
      tenant_id: TENANT_A,
      file_name: 'aviso.mp3',
      media_type: 'audio',
      mime_type: 'audio/mpeg',
      binary_data: Buffer.from('fake-mp3-data'),
    });

    const audioStep = await (postPublisherService as any).dispatchSingleItemToGroup({
      tenantId: TENANT_A,
      list: audioList,
      item: {
        id: 'item-audio',
        tenantId: TENANT_A,
        listId: LIST_A_ID,
        sortOrder: 0,
        isEnabled: true,
        title: 'Audio Test',
        contentType: 'audio',
        textBody: '',
        links: [],
        mediaAssetId: audioMediaId,
        mediaUrl: null,
        mediaMimeType: 'audio/mpeg',
        mediaFilename: 'aviso.mp3',
        extraMedia: [],
        pollOptions: [],
        pollSelectableCount: 1,
        mentionModeOverride: 'inherit',
        autoDeleteAfterMinutesOverride: null,
        spintaxEnabled: false,
        aiMode: 'none',
        aiToneOverride: null,
        aiPreserveLinks: true,
        aiBriefing: null,
        aiAnalysis: null,
        aiScore: null,
        aiLastAnalyzedAt: null,
        sendCount: 0,
        lastSentAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      group: {
        groupJid: 'grp1@g.us',
        name: 'Grupo A1',
        communityName: null,
        assignedInstanceId: null,
        botIsAdmin: true,
        participantsCount: 50,
        inviteUrl: null,
      },
      groupIndex: 0,
      dryRun: false,
      instancesMap: new Map([['chip-audio-1', { id: 'chip-audio-1', name: 'Chip Audio' }]]),
      connectedIdsOrdered: ['chip-audio-1'],
      rrCursor: { value: 0 },
      lastSentKeys: {},
      mediaResolved: {
        buffer: Buffer.from('fake-mp3-data'),
        mimeType: 'audio/mpeg',
        fileName: 'aviso.mp3',
        source: 'mysql_asset',
      },
    });

    expect(audioStep.status).toBe('sent');
    expect(mockSendPresenceUpdate).toHaveBeenCalledWith('recording', 'grp1@g.us');

    mockSendPresenceUpdate.mockClear();

    const imageStep = await (postPublisherService as any).dispatchSingleItemToGroup({
      tenantId: TENANT_A,
      list: audioList,
      item: {
        id: 'item-img',
        tenantId: TENANT_A,
        listId: LIST_A_ID,
        sortOrder: 1,
        isEnabled: true,
        title: 'Image Test',
        contentType: 'image',
        textBody: 'Legenda',
        links: [],
        mediaAssetId: MEDIA_A_ID,
        mediaUrl: null,
        mediaMimeType: 'image/png',
        mediaFilename: 'banner.png',
        extraMedia: [],
        pollOptions: [],
        pollSelectableCount: 1,
        mentionModeOverride: 'inherit',
        autoDeleteAfterMinutesOverride: null,
        spintaxEnabled: false,
        aiMode: 'none',
        aiToneOverride: null,
        aiPreserveLinks: true,
        aiBriefing: null,
        aiAnalysis: null,
        aiScore: null,
        aiLastAnalyzedAt: null,
        sendCount: 0,
        lastSentAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      group: {
        groupJid: 'grp1@g.us',
        name: 'Grupo A1',
        communityName: null,
        assignedInstanceId: null,
        botIsAdmin: true,
        participantsCount: 50,
        inviteUrl: null,
      },
      groupIndex: 0,
      dryRun: false,
      instancesMap: new Map([['chip-audio-1', { id: 'chip-audio-1', name: 'Chip Audio' }]]),
      connectedIdsOrdered: ['chip-audio-1'],
      rrCursor: { value: 0 },
      lastSentKeys: {},
      mediaResolved: {
        buffer: Buffer.from('fake-png-bytes'),
        mimeType: 'image/png',
        fileName: 'banner.png',
        source: 'mysql_asset',
      },
    });

    expect(imageStep.status).toBe('sent');
    expect(mockSendPresenceUpdate).toHaveBeenCalledWith('composing', 'grp1@g.us');
  });
});
