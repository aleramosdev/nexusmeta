import sharp from 'sharp';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockListsStore,
  mockItemsStore,
  mockMediaStore,
  mockDispatchLogsStore,
  mockCleanupsStore,
  mockGroupsStore,
  mockCommunitiesStore,
  mockSockSendMessage,
  mockGroupMetadata,
  mockResolveSocketForGroup,
  mockExecuteGeneration,
} = vi.hoisted(() => ({
  mockListsStore: new Map<string, any>(),
  mockItemsStore: new Map<string, any>(),
  mockMediaStore: new Map<string, any>(),
  mockDispatchLogsStore: [] as any[],
  mockCleanupsStore: new Map<string, any>(),
  mockGroupsStore: new Map<string, any>(),
  mockCommunitiesStore: new Map<string, any>(),
  mockSockSendMessage: vi.fn(async (jid: string, payload: any) => ({
    key: { id: `wa-msg-${Date.now()}-${Math.random()}`, remoteJid: jid, fromMe: true },
    payload,
  })),
  mockGroupMetadata: vi.fn(async () => ({
    participants: [
      { id: '5511999990001@s.whatsapp.net', admin: 'admin' },
      { id: '5511999990002@s.whatsapp.net', admin: null },
    ],
  })),
  mockResolveSocketForGroup: vi.fn(),
  mockExecuteGeneration: vi.fn(),
}));

vi.mock('../BD/connection.js', () => ({
  query: vi.fn(async (sql: string, params: any[] = []) => {
    const s = sql.replace(/\s+/g, ' ').trim();
    if (s.includes('FROM post_lists l') && s.includes('WHERE l.id = ? AND l.tenant_id = ?')) {
      const row = mockListsStore.get(params[0]);
      if (!row || row.tenant_id !== params[1]) return [];
      const items = Array.from(mockItemsStore.values()).filter((i) => i.list_id === row.id);
      return [{ ...row, items_count: items.length, enabled_items_count: items.filter((i) => i.is_enabled).length }];
    }
    if (s.includes('FROM post_lists l') && s.includes('WHERE l.tenant_id = ?')) {
      return Array.from(mockListsStore.values())
        .filter((r) => r.tenant_id === params[0])
        .map((row) => {
          const items = Array.from(mockItemsStore.values()).filter((i) => i.list_id === row.id);
          return { ...row, items_count: items.length, enabled_items_count: items.filter((i) => i.is_enabled).length };
        });
    }
    if (s.startsWith('SELECT * FROM post_lists WHERE id = ? AND tenant_id = ?')) {
      const row = mockListsStore.get(params[0]);
      return row && row.tenant_id === params[1] ? [row] : [];
    }
    if (s.startsWith('SELECT COALESCE(MAX(sort_order), -1) AS max_ord FROM post_list_items')) {
      const items = Array.from(mockItemsStore.values()).filter((i) => i.list_id === params[0]);
      const maxOrd = items.reduce((acc, i) => Math.max(acc, Number(i.sort_order ?? -1)), -1);
      return [{ max_ord: maxOrd }];
    }
    if (s.startsWith('SELECT * FROM post_list_items WHERE id = ? AND list_id = ? AND tenant_id = ?')) {
      const row = mockItemsStore.get(params[0]);
      return row && row.list_id === params[1] && row.tenant_id === params[2] ? [row] : [];
    }
    if (s.startsWith('SELECT * FROM post_list_items WHERE tenant_id = ? AND list_id = ?')) {
      return Array.from(mockItemsStore.values())
        .filter((i) => i.tenant_id === params[0] && i.list_id === params[1])
        .sort((a, b) => a.sort_order - b.sort_order);
    }
    if (s.includes('FROM post_media_assets') && s.includes('sha256 = ?')) {
      return Array.from(mockMediaStore.values()).filter(
        (m) => m.tenant_id === params[0] && m.sha256 === params[1] && m.media_type === params[2]
      );
    }
    if (s.includes('FROM post_media_assets') && s.includes('WHERE id = ?')) {
      const row = mockMediaStore.get(params[0]);
      if (!row) return [];
      if (params[1] && row.tenant_id !== params[1]) return [];
      return [row];
    }
    if (s.includes('FROM post_media_assets') && s.includes('WHERE tenant_id = ?')) {
      return Array.from(mockMediaStore.values()).filter((m) => m.tenant_id === params[0]);
    }
    if (s.includes('FROM communities')) {
      return Array.from(mockCommunitiesStore.values()).filter((c) => c.tenant_id === params[0]);
    }
    if (s.includes('FROM whatsapp_groups')) {
      return Array.from(mockGroupsStore.values()).filter((g) => g.tenant_id === params[0]);
    }
    if (s.startsWith('SELECT * FROM post_dispatch_logs')) {
      return mockDispatchLogsStore.filter((l) => l.tenant_id === params[0]);
    }
    if (s.startsWith('SELECT * FROM post_scheduled_cleanups')) {
      return Array.from(mockCleanupsStore.values()).filter((c) => c.status === 'pending');
    }
    return [];
  }),
  exec: vi.fn(async (sql: string, params: any[] = []) => {
    const s = sql.replace(/\s+/g, ' ').trim();
    if (s.startsWith('INSERT INTO post_lists')) {
      const [
        id, tenantId, name, description, category, status,
        targetScope, targetCommunityId, targetGroupJidsJson, excludeGroupJidsJson,
        rotationMode, loopEnabled, itemsPerRun,
        scheduleMode, scheduleTimesJson, intervalMinutes, weekdaysJson, timezone,
        activeWindowStart, activeWindowEnd, startsAt, endsAt, nextRunAt,
        chipStrategy, pinnedInstanceId, delayMin, delayMax,
        simulateTyping, cleanupPreviousPost, pinMessage, pinDurationHours, mentionMode, autoDeleteAfterMinutes,
        defaultAiMode, aiTone, aiPerGroupVariation, aiCustomBriefing,
      ] = params;
      mockListsStore.set(id, {
        id,
        tenant_id: tenantId,
        name,
        description,
        category,
        status,
        target_scope: targetScope,
        target_community_id: targetCommunityId,
        target_group_jids_json: targetGroupJidsJson,
        exclude_group_jids_json: excludeGroupJidsJson,
        rotation_mode: rotationMode,
        loop_enabled: loopEnabled ? 1 : 0,
        current_item_index: 0,
        items_per_run: itemsPerRun,
        schedule_mode: scheduleMode,
        schedule_times_json: scheduleTimesJson,
        interval_minutes: intervalMinutes,
        weekdays_json: weekdaysJson,
        timezone,
        active_window_start: activeWindowStart,
        active_window_end: activeWindowEnd,
        starts_at: startsAt,
        ends_at: endsAt,
        next_run_at: nextRunAt,
        last_run_at: null,
        last_run_slot_key: null,
        chip_strategy: chipStrategy,
        pinned_instance_id: pinnedInstanceId,
        chip_rr_cursor: 0,
        inter_group_delay_min_sec: delayMin,
        inter_group_delay_max_sec: delayMax,
        simulate_typing: simulateTyping ? 1 : 0,
        cleanup_previous_post: cleanupPreviousPost ? 1 : 0,
        pin_message: pinMessage ? 1 : 0,
        pin_duration_hours: pinDurationHours,
        mention_mode: mentionMode,
        auto_delete_after_minutes: autoDeleteAfterMinutes,
        last_sent_message_keys_json: null,
        default_ai_mode: defaultAiMode,
        ai_tone: aiTone,
        ai_per_group_variation: aiPerGroupVariation ? 1 : 0,
        ai_custom_briefing: aiCustomBriefing,
        total_runs: 0,
        total_messages_sent: 0,
        total_failures: 0,
        created_at: new Date(),
        updated_at: new Date(),
      });
      return { affectedRows: 1 };
    }
    if (s.startsWith('UPDATE post_lists SET current_item_index = ?')) {
      const [nextIndex, rrCursor, keysJson, status, sentAdd, failAdd, id] = params;
      const row = mockListsStore.get(id);
      if (row) {
        row.current_item_index = nextIndex;
        row.chip_rr_cursor = rrCursor;
        row.last_sent_message_keys_json = keysJson;
        row.status = status;
        row.total_runs += 1;
        row.total_messages_sent += sentAdd;
        row.total_failures += failAdd;
        row.last_run_at = new Date();
      }
      return { affectedRows: row ? 1 : 0 };
    }
    if (s.startsWith('DELETE FROM post_lists')) {
      return { affectedRows: mockListsStore.delete(params[0]) ? 1 : 0 };
    }
    if (s.startsWith('INSERT INTO post_list_items')) {
      const [
        id, tenantId, listId, sortOrder, isEnabled, title, contentType,
        textBody, linksJson, mediaAssetId, mediaUrl, mediaMimeType, mediaFilename, extraMediaJson,
        pollOptionsJson, pollSelectableCount, mentionModeOverride, autoDeleteOverride, spintaxEnabled,
        aiMode, aiToneOverride, aiPreserveLinks, aiBriefing,
        aiAnalysisJson, aiScore, aiLastAnalyzedAt,
      ] = params;
      mockItemsStore.set(id, {
        id,
        tenant_id: tenantId,
        list_id: listId,
        sort_order: sortOrder,
        is_enabled: isEnabled ? 1 : 0,
        title,
        content_type: contentType,
        text_body: textBody,
        links_json: linksJson,
        media_asset_id: mediaAssetId,
        media_url: mediaUrl,
        media_mime_type: mediaMimeType,
        media_filename: mediaFilename,
        extra_media_json: extraMediaJson,
        poll_options_json: pollOptionsJson,
        poll_selectable_count: pollSelectableCount,
        mention_mode_override: mentionModeOverride,
        auto_delete_after_minutes_override: autoDeleteOverride,
        spintax_enabled: spintaxEnabled ? 1 : 0,
        ai_mode: aiMode,
        ai_tone_override: aiToneOverride,
        ai_preserve_links: aiPreserveLinks ? 1 : 0,
        ai_briefing: aiBriefing,
        ai_analysis_json: aiAnalysisJson,
        ai_score: aiScore,
        ai_last_analyzed_at: aiLastAnalyzedAt,
        send_count: 0,
        last_sent_at: null,
        created_at: new Date(),
        updated_at: new Date(),
      });
      return { affectedRows: 1 };
    }
    if (s.startsWith('INSERT INTO post_scheduled_cleanups')) {
      const [id, tenantId, listId, itemId, logId, groupJid, instanceId, msgKeyJson, deleteAt] = params;
      mockCleanupsStore.set(id, {
        id,
        tenant_id: tenantId,
        list_id: listId,
        item_id: itemId,
        log_id: logId,
        group_jid: groupJid,
        instance_id: instanceId,
        message_key_json: msgKeyJson,
        delete_at: deleteAt,
        status: 'pending',
      });
      return { affectedRows: 1 };
    }
    if (s.startsWith('UPDATE post_scheduled_cleanups SET status = ?')) {
      const row = mockCleanupsStore.get(params[2]);
      if (row) row.status = params[0];
      return { affectedRows: row ? 1 : 0 };
    }
    if (s.startsWith('DELETE FROM post_list_items WHERE id = ?')) {
      return { affectedRows: mockItemsStore.delete(params[0]) ? 1 : 0 };
    }
    if (s.startsWith('INSERT INTO post_media_assets')) {
      const [id, tenantId, fileName, mediaType, mimeType, sizeBytes, origSize, width, height, sha256, binaryData] = params;
      mockMediaStore.set(id, {
        id,
        tenant_id: tenantId,
        file_name: fileName,
        media_type: mediaType,
        mime_type: mimeType,
        size_bytes: sizeBytes,
        original_size_bytes: origSize,
        width,
        height,
        sha256,
        binary_data: binaryData,
        created_at: new Date(),
      });
      return { affectedRows: 1 };
    }
    if (s.startsWith('DELETE FROM post_media_assets')) {
      return { affectedRows: mockMediaStore.delete(params[0]) ? 1 : 0 };
    }
    if (s.startsWith('INSERT INTO post_dispatch_logs')) {
      mockDispatchLogsStore.push({
        id: params[0],
        tenant_id: params[1],
        run_id: params[2],
        list_id: params[3],
        list_name: params[4],
        item_id: params[5],
        item_title: params[6],
        group_jid: params[7],
        group_name: params[8],
        instance_id: params[9],
        instance_name: params[10],
        content_type: params[11],
        ai_mode_used: params[12],
        ai_model_used: params[13],
        rendered_text: params[14],
        links_json: params[15],
        media_source: params[16],
        wa_message_id: params[17],
        deleted_previous_msg: params[18] ? 1 : 0,
        pinned_msg: params[19] ? 1 : 0,
        pacing_delay_ms: params[20],
        status: params[21],
        error_message: params[22],
        duration_ms: params[23],
        created_at: new Date(),
      });
      return { affectedRows: 1 };
    }
    return { affectedRows: 1 };
  }),
  universalQuery: vi.fn(async () => []),
  universalExec: vi.fn(async () => ({ affectedRows: 1 })),
  getDialect: vi.fn(() => 'mysql'),
  withTransaction: vi.fn(async (fn: any) =>
    await fn({
      query: vi.fn(async () => []),
      exec: vi.fn(async () => ({ affectedRows: 1 })),
      universalQuery: vi.fn(async () => []),
      universalExec: vi.fn(async () => ({ affectedRows: 1 })),
    })
  ),
  getDbHealthMetrics: vi.fn(async () => ({ mainOk: true })),
}));

vi.mock('../BE/services/security/jwtService.js', () => ({
  jwtService: {
    verifyAccessToken: vi.fn(async () => ({
      userId: 'user-posts-1',
      tokenVersion: 1,
      jti: 'jti-posts-1',
    })),
  },
}));

vi.mock('../BE/repositories/authRepository.js', () => ({
  authRepository: {
    findUserAuthRowById: vi.fn(async () => ({
      id: 'user-posts-1',
      username: 'owner',
      email: 'owner@nexuswa.local',
      role: 'TENANT_OWNER',
      tenant_id: 'tenant-posts-1',
      is_active: 1,
      token_version: 1,
    })),
  },
}));

vi.mock('../BE/services/tenantService.js', () => ({
  tenantService: {
    isOperational: vi.fn(async () => ({ allowed: true })),
  },
}));

vi.mock('../BE/services/ai/aiRouterService.js', () => ({
  aiRouterService: {
    executeGeneration: mockExecuteGeneration,
  },
}));

vi.mock('../BE/services/whatsapp/sessionManager.js', () => ({
  sessionManager: {
    resolveSocketForGroup: mockResolveSocketForGroup,
    listTenantInstances: vi.fn(async () => [
      { id: 'chip-1', name: 'Chip Alpha', status: 'connected' },
      { id: 'chip-2', name: 'Chip Beta', status: 'connected' },
    ]),
  },
}));

vi.mock('../BE/services/whatsapp/sendQueue.js', () => ({
  sendQueue: {
    enqueue: vi.fn(async (_instanceId: string, fn: () => Promise<any>) => fn()),
    sendHumanizedText: vi.fn(async (_instanceId: string, sock: any, jid: string, text: string, opts?: any) =>
      sock.sendMessage(jid, opts?.mentions ? { text, mentions: opts.mentions } : { text })
    ),
  },
}));

import { createApp } from '../BE/server.js';
import { postAiService, resolveSpintaxZeroTokens } from '../BE/services/posts/postAiService.js';
import { postMediaService } from '../BE/services/posts/postMediaService.js';
import { postPublisherService } from '../BE/services/posts/postPublisherService.js';
import { postSchedulerService } from '../BE/services/posts/postSchedulerService.js';

describe('Central de Postagens Automáticas & Estúdio IA', () => {
  beforeEach(() => {
    mockListsStore.clear();
    mockItemsStore.clear();
    mockMediaStore.clear();
    mockDispatchLogsStore.length = 0;
    mockCleanupsStore.clear();
    mockGroupsStore.clear();
    mockSockSendMessage.mockClear();
    mockGroupMetadata.mockClear();
    mockResolveSocketForGroup.mockReset();
    mockExecuteGeneration.mockReset();

    mockGroupsStore.set('grp-1', {
      tenant_id: 'tenant-posts-1',
      group_jid: '1203630001@g.us',
      name: 'Ofertas VIP',
      community_name: 'Rede VIP',
      assigned_instance_id: 'chip-1',
      bot_is_admin: 1,
      participants_count: 180,
      invite_url: 'https://chat.whatsapp.com/ABC123',
      config_json: JSON.stringify({ botEnabled: true, antiLinkMode: 'block_all' }),
    });
    mockGroupsStore.set('grp-2', {
      tenant_id: 'tenant-posts-1',
      group_jid: '1203630002@g.us',
      name: 'Achadinhos Tech',
      community_name: 'Rede VIP',
      assigned_instance_id: 'chip-2',
      bot_is_admin: 0,
      participants_count: 95,
      invite_url: 'https://chat.whatsapp.com/XYZ999',
      config_json: JSON.stringify({ botEnabled: true, antiLinkMode: 'block_all' }),
    });

    let callCounter = 0;
    mockResolveSocketForGroup.mockImplementation(() => {
      callCounter += 1;
      return {
        instanceId: callCounter % 2 === 1 ? 'chip-1' : 'chip-2',
        sock: { sendMessage: mockSockSendMessage, groupMetadata: mockGroupMetadata },
      };
    });
  });

  it('API HTTP: cria lista, adiciona item e valida entradas inválidas com Zod', async () => {
    const app = createApp();
    const createListRes = await request(app)
      .post('/api/posts/lists')
      .set('Authorization', 'Bearer valid-token')
      .send({
        name: 'Campanha Black Friday',
        targetScope: 'selected_groups',
        targetGroupJids: ['1203630001@g.us', '1203630002@g.us'],
        scheduleMode: 'fixed_times',
        scheduleTimes: ['09:00', '18:00'],
        defaultAiMode: 'none',
      });

    expect(createListRes.status).toBe(201);
    expect(createListRes.body.success).toBe(true);
    const listId = createListRes.body.list.id;

    const addItemRes = await request(app)
      .post(`/api/posts/lists/${listId}/items`)
      .set('Authorization', 'Bearer valid-token')
      .send({
        title: 'Link Oferta Principal',
        contentType: 'link',
        textBody: 'Confira no {grupo}',
        links: [{ url: 'https://loja.exemplo.com/promo', label: 'Comprar', appendUtm: true }],
        aiMode: 'none',
      });

    expect(addItemRes.status).toBe(201);
    expect(addItemRes.body.item.title).toBe('Link Oferta Principal');

    const badRes = await request(app)
      .post('/api/posts/lists')
      .set('Authorization', 'Bearer valid-token')
      .send({ name: '' });
    expect(badRes.status).toBe(400);
  });

  it('Mídia: otimiza imagem com Sharp no MySQL, deduplica SHA-256 e bloqueia URL SSRF', async () => {
    const pngBuffer = await sharp({
      create: { width: 800, height: 600, channels: 4, background: { r: 16, g: 185, b: 129, alpha: 1 } },
    })
      .png()
      .toBuffer();

    const dataUrl = `data:image/png;base64,${pngBuffer.toString('base64')}`;
    const first = await postMediaService.uploadAsset({
      tenantId: 'tenant-posts-1',
      fileName: 'banner-oferta.png',
      dataBase64: dataUrl,
    });
    const second = await postMediaService.uploadAsset({
      tenantId: 'tenant-posts-1',
      fileName: 'banner-copia.png',
      dataBase64: dataUrl,
    });

    expect(first.id).toBe(second.id);
    expect(first.mediaType).toBe('image');

    await expect(
      postMediaService.resolveMediaBuffer('tenant-posts-1', null, 'http://127.0.0.1:8080/internal')
    ).rejects.toThrow(/anti-SSRF/i);
  });

  it('IA nos 3 modos: Envio Puro não chama IA, Auditoria analisa sem alterar e Copiloto preserva 100% os links', async () => {
    const pure = await postAiService.renderContentForGroup({
      tenantId: 'tenant-posts-1',
      listName: 'Lista Puro',
      timezone: 'America/Sao_Paulo',
      groupName: 'Ofertas VIP',
      rawText: 'Link direto:',
      links: [{ url: 'https://exemplo.com/item', label: 'Acesso' }],
      effectiveAiMode: 'none',
      aiTone: 'vendas',
      perGroupVariation: true,
      preserveLinks: true,
      groupIndex: 1,
    });
    expect(mockExecuteGeneration).not.toHaveBeenCalled();
    expect(pure.text).toContain('https://exemplo.com/item');

    mockExecuteGeneration.mockResolvedValueOnce({
      text: JSON.stringify({
        overallScore: 86,
        clarityScore: 90,
        engagementScore: 82,
        antiSpamScore: 85,
        strengths: ['Direto ao ponto'],
        warnings: [],
        improvements: ['Adicionar chamada final'],
        bestPostingWindows: ['09:00 - 11:00'],
        suggestedRewrite: 'Versão otimizada sem link escrito pelo modelo',
      }),
      provider: 'gemini',
      modelUsed: 'gemini-2.5-flash',
      routeId: null,
      isFreeTier: true,
      keySource: 'tenant_byok',
      latencyMs: 120,
      toolsTriggered: [],
    });

    const audit = await postAiService.analyzePostCandidate({
      tenantId: 'tenant-posts-1',
      title: 'Promoção Link',
      contentType: 'link',
      textBody: 'Veja https://exemplo.com/promo',
      targetGroupJids: ['1203630001@g.us', '1203630002@g.us'],
    });
    expect(audit.overallScore).toBe(86);
    expect(audit.linkWarnings.some((w) => w.includes('Anti-Link'))).toBe(true);
    expect(audit.suggestedRewrite).toContain('https://exemplo.com/promo');

    mockExecuteGeneration.mockResolvedValueOnce({
      text: JSON.stringify({
        title: 'Oferta Relâmpago',
        textBody: '*Imperdível!* Garanta agora mesmo.',
        variants: ['Variação 1 sem URL'],
      }),
      provider: 'gemini',
      modelUsed: 'gemini-2.5-flash',
      routeId: null,
      isFreeTier: true,
      keySource: 'tenant_byok',
      latencyMs: 100,
      toolsTriggered: [],
    });

    const gen = await postAiService.generatePostCopy({
      tenantId: 'tenant-posts-1',
      briefing: 'Promoção exclusiva 50% off',
      links: [{ url: 'https://loja.com/checkout', label: 'Garantir' }],
      preserveLinks: true,
    });
    expect(gen.textBody).toContain('https://loja.com/checkout');
    expect(gen.variants[0]).toContain('https://loja.com/checkout');
  });

  it('Publicador & Playlist: circula Multi-Chip entre grupos, limpa post anterior, fixa no admin e avança rotação sequencial', async () => {
    const app = createApp();
    const listRes = await request(app)
      .post('/api/posts/lists')
      .set('Authorization', 'Bearer valid-token')
      .send({
        name: 'Playlist Diária',
        targetScope: 'selected_groups',
        targetGroupJids: ['1203630001@g.us', '1203630002@g.us'],
        rotationMode: 'sequential',
        loopEnabled: true,
        scheduleMode: 'fixed_times',
        scheduleTimes: ['10:00'],
        chipStrategy: 'tenant_circulation',
        interGroupDelayMinSec: 1,
        interGroupDelayMaxSec: 1,
        cleanupPreviousPost: true,
        pinMessage: true,
        defaultAiMode: 'none',
      });
    const listId = listRes.body.list.id;

    await request(app)
      .post(`/api/posts/lists/${listId}/items`)
      .set('Authorization', 'Bearer valid-token')
      .send({
        title: 'Post 1 - Texto + Link UTM',
        contentType: 'link',
        textBody: '{saudacao} galera do *{grupo}*!',
        links: [{ url: 'https://nexuswa.com/oferta', label: 'Abrir', appendUtm: true }],
      });

    await request(app)
      .post(`/api/posts/lists/${listId}/items`)
      .set('Authorization', 'Bearer valid-token')
      .send({
        title: 'Post 2 - Enquete',
        contentType: 'poll',
        textBody: 'Qual horário preferem?',
        pollOptions: ['Manhã', 'Noite'],
      });

    // Dry-run: não envia no Baileys
    const sim = await postPublisherService.executeListRun('tenant-posts-1', listId, {
      triggerType: 'manual',
      dryRun: true,
    });
    expect(sim.steps).toHaveLength(2);
    expect(sim.steps[0].status).toBe('dry_run');
    expect(mockSockSendMessage).not.toHaveBeenCalled();

    // Execução 1: envia Item 1 para 2 grupos circulando chip-1 e chip-2
    const run1 = await postPublisherService.executeListRun('tenant-posts-1', listId, {
      triggerType: 'manual',
      dryRun: false,
    });
    expect(run1.sentCount).toBe(2);
    expect(run1.steps[0].instanceId).toBe('chip-1');
    expect(run1.steps[1].instanceId).toBe('chip-2');
    expect(run1.steps[0].renderedText).toContain('utm_source=whatsapp');
    expect(run1.steps[0].pinnedMsg).toBe(true);

    // Execução 2: avança automaticamente para o Item 2 (Enquete) e apaga post anterior!
    const run2 = await postPublisherService.executeListRun('tenant-posts-1', listId, {
      triggerType: 'manual',
      dryRun: false,
    });
    expect(run2.sentCount).toBe(2);
    expect(run2.steps[0].itemTitle).toBe('Post 2 - Enquete');
    expect(run2.steps[0].deletedPreviousMsg).toBe(true);
  });

  it('Scheduler: avalia janela ativa e idempotência de horário exato por fuso horário', () => {
    const now = new Date('2026-11-16T13:00:00.000Z'); // 10:00 America/Sao_Paulo
    const clock = postSchedulerService.getZoneClock('America/Sao_Paulo', now);
    expect(clock.hhmm).toBe('10:00');

    const dueRes = postSchedulerService.evaluateListDueState(
      {
        id: 'l1',
        tenantId: 't1',
        name: 'Teste',
        description: null,
        category: 'geral',
        status: 'active',
        targetScope: 'all_bot_groups',
        targetCommunityId: null,
        targetGroupJids: [],
        excludeGroupJids: [],
        rotationMode: 'sequential',
        loopEnabled: true,
        currentItemIndex: 0,
        itemsPerRun: 1,
        scheduleMode: 'fixed_times',
        scheduleTimes: ['10:00'],
        intervalMinutes: 60,
        weekdays: [0, 1, 2, 3, 4, 5, 6],
        timezone: 'America/Sao_Paulo',
        activeWindowStart: '08:00',
        activeWindowEnd: '22:00',
        startsAt: null,
        endsAt: null,
        nextRunAt: null,
        lastRunAt: null,
        lastRunSlotKey: null,
        chipStrategy: 'tenant_circulation',
        pinnedInstanceId: null,
        chipRrCursor: 0,
        interGroupDelayMinSec: 5,
        interGroupDelayMaxSec: 10,
        simulateTyping: true,
        cleanupPreviousPost: false,
        pinMessage: false,
        pinDurationHours: 24,
        mentionMode: 'none',
        autoDeleteAfterMinutes: 0,
        defaultAiMode: 'none',
        aiTone: 'vendas',
        aiPerGroupVariation: false,
        aiCustomBriefing: null,
        totalRuns: 0,
        totalMessagesSent: 0,
        totalFailures: 0,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
      now
    );

    expect(dueRes.due).toBe(true);
    expect(dueRes.slotKey).toBe('2026-11-16_10:00');
  });

  it('Recursos Avançados: Spintax 0-tokens, Templates, Bulk Import, Menção Silenciosa e Auto-Expiração TTL', async () => {
    const spun = resolveSpintaxZeroTokens('{Bom dia|Olá} pessoal do {grupo} ({total_membros})', true);
    expect(spun).toMatch(/^(Bom dia|Olá) pessoal do \{grupo\} \(\{total_membros\}\)$/);

    const app = createApp();
    const tplRes = await request(app)
      .get('/api/posts/templates')
      .set('Authorization', 'Bearer valid-token');
    expect(tplRes.status).toBe(200);
    expect(tplRes.body.templates.length).toBeGreaterThanOrEqual(6);

    const listRes = await request(app)
      .post('/api/posts/lists')
      .set('Authorization', 'Bearer valid-token')
      .send({
        name: 'Campanha Relâmpago TTL',
        targetScope: 'selected_groups',
        targetGroupJids: ['1203630001@g.us'],
        mentionMode: 'all_silent',
        autoDeleteAfterMinutes: 60,
        pinMessage: true,
        pinDurationHours: 168,
        interGroupDelayMinSec: 1,
        interGroupDelayMaxSec: 1,
      });
    const listId = listRes.body.list.id;

    const bulkRes = await request(app)
      .post(`/api/posts/lists/${listId}/bulk-import`)
      .set('Authorization', 'Bearer valid-token')
      .send({
        rawBlock: 'Oferta 1 https://loja.com/1\n---\nOferta 2 https://loja.com/2',
        useAi: false,
        appendUtm: true,
      });
    expect(bulkRes.status).toBe(201);
    expect(bulkRes.body.importedCount).toBe(2);

    const runRes = await postPublisherService.executeListRun('tenant-posts-1', listId, {
      triggerType: 'manual',
      dryRun: false,
    });
    expect(runRes.sentCount).toBe(1);
    expect(mockGroupMetadata).toHaveBeenCalledWith('1203630001@g.us');
    expect(mockCleanupsStore.size).toBe(1);

    await postSchedulerService.processScheduledCleanups();
    const cleanupItem = Array.from(mockCleanupsStore.values())[0];
    expect(cleanupItem.status).toBe('deleted');
    expect(mockSockSendMessage).toHaveBeenCalledWith(
      '1203630001@g.us',
      expect.objectContaining({ delete: expect.any(Object) })
    );
  });

  it('busca todos os links das comunidades (cache + ao vivo via WhatsApp) no endpoint /api/posts/community-links/fetch', async () => {
    mockCommunitiesStore.clear();
    mockCommunitiesStore.set('comm-1', {
      id: 'comm-1',
      tenant_id: 'tenant-posts-1',
      name: 'Comunidade Alpha',
      wa_parent_jid: '1203630091@g.us',
    });
    mockCommunitiesStore.set('comm-2', {
      id: 'comm-2',
      tenant_id: 'tenant-posts-1',
      name: 'Comunidade Beta',
      wa_parent_jid: '1203630092@g.us',
    });

    mockGroupsStore.set('grp-c1', {
      id: 'grp-c1',
      tenant_id: 'tenant-posts-1',
      group_jid: '1203630011@g.us',
      name: 'Avisos Alpha',
      community_id: 'comm-1',
      is_community_announce: 1,
      bot_is_admin: 1,
      bot_role: 'ADMIN',
      participants_count: 120,
      invite_url: 'https://chat.whatsapp.com/CACHEDALPHA1',
      instance_id: 'inst-1',
    });
    mockGroupsStore.set('grp-c2', {
      id: 'grp-c2',
      tenant_id: 'tenant-posts-1',
      group_jid: '1203630022@g.us',
      name: 'Avisos Beta',
      community_id: 'comm-2',
      is_community_announce: 1,
      bot_is_admin: 1,
      bot_role: 'OWNER',
      participants_count: 85,
      invite_url: null,
      instance_id: 'inst-1',
    });

    const mockGroupInviteCode = vi.fn(async () => 'LIVEBETA22');
    mockResolveSocketForGroup.mockResolvedValue({
      instanceId: 'inst-1',
      sock: {
        sendMessage: mockSockSendMessage,
        groupMetadata: mockGroupMetadata,
        groupInviteCode: mockGroupInviteCode,
      },
    });

    const app = createApp();
    const res = await request(app)
      .post('/api/posts/community-links/fetch')
      .set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.totalCommunities).toBe(2);
    expect(res.body.totalFound).toBe(2);
    expect(res.body.newlyFetched).toBe(1);
    expect(res.body.rateLimited).toBe(false);
    expect(mockGroupInviteCode).toHaveBeenCalledWith('1203630022@g.us');
    expect(res.body.urlsOnlyText).toContain('https://chat.whatsapp.com/CACHEDALPHA1');
    expect(res.body.urlsOnlyText).toContain('https://chat.whatsapp.com/LIVEBETA22');
    expect(res.body.linksText).toContain('Comunidade Alpha');
    expect(res.body.linksText).toContain('Comunidade Beta');
  });
});
