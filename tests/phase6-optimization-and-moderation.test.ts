import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  tenants: new Map<string, any>(),
  users: new Map<string, any>(),
  groups: new Map<string, any>(),
  communityMembers: [] as any[],
  universalHashes: [] as any[],
  universalBlacklist: [] as any[],
  tenantBlacklist: [] as any[],
  tenantAiRoutes: [] as any[],
  tenantApiCredentials: [] as any[],
  tenantCommands: [] as any[],
  logs: [] as any[],
  savedTokenEvents: [] as any[],
  openAiCalls: [] as Array<{ model: string; hasImage: boolean }>,
  geminiCalls: [] as Array<{ model: string; hasImage: boolean }>,
  openAiFailFirstCall: false,
}));

function bitCountBigInt(val: bigint): number {
  let x = val;
  let c = 0;
  while (x > 0n) {
    x &= x - 1n;
    c++;
  }
  return c;
}

vi.mock('../BD/connection.js', () => {
  const handleQuery = async (sql: string, params: any[] = []): Promise<any[]> => {
    const clean = sql.replace(/\s+/g, ' ').trim();
    const upper = clean.toUpperCase();

    if (upper.startsWith('SELECT 1 AS OK')) return [{ ok: 1 }];
    if (upper.includes('FROM TENANTS WHERE ID = ?')) {
      const t = state.tenants.get(params[0]);
      return t ? [t] : [];
    }
    if (upper.includes('FROM USERS WHERE ID = ?')) {
      const u = state.users.get(params[0]);
      return u ? [u] : [];
    }
    if (upper.includes('FROM WHATSAPP_GROUPS G')) {
      const tenantId = params[0];
      const groupJid = params[1];
      const found = Array.from(state.groups.values()).find(
        (g) => g.tenant_id === tenantId && g.group_jid === groupJid
      );
      return found ? [found] : [];
    }
    if (upper.includes('FROM WHATSAPP_GROUPS') && upper.includes('INVITE_AUTO_ROTATE_HOURS')) {
      return Array.from(state.groups.values()).filter(
        (g) => Boolean(g.bot_is_admin) && Number(g.invite_auto_rotate_hours || 0) > 0
      );
    }
    if (upper.includes('FROM COMMUNITY_MEMBERS WHERE ID = ? AND TENANT_ID = ?')) {
      return state.communityMembers.filter((m) => m.id === params[0] && m.tenant_id === params[1]);
    }
    if (upper.includes('FROM BLACKLIST_ENTRIES')) {
      return state.tenantBlacklist.filter((b) => b.tenant_id === params[0] && b.is_active !== 0);
    }
    if (upper.includes('FROM UNIVERSAL_BLACKLIST')) {
      return state.universalBlacklist.filter((b) => b.is_active !== 0);
    }
    if (upper.includes('FROM UNIVERSAL_MEDIA_HASHES') && upper.includes('BIT_COUNT(DHASH_U64')) {
      const targetU64 = BigInt(params[0]);
      const mediaTypeFilter = params.length >= 3 ? params[2] : null;
      return state.universalHashes
        .filter((row) => row.dhash_u64 && (!mediaTypeFilter || row.media_type === mediaTypeFilter))
        .map((row) => ({
          ...row,
          hamming_dist: bitCountBigInt(BigInt(row.dhash_u64) ^ targetU64),
        }))
        .filter((row) => row.hamming_dist <= 5)
        .sort((a, b) => a.hamming_dist - b.hamming_dist)
        .slice(0, 1);
    }
    if (upper.includes('FROM UNIVERSAL_MEDIA_HASHES')) {
      return state.universalHashes.filter(
        (row) =>
          (params[0] && row.sha256_hash === params[0]) ||
          (params[1] && row.file_sha256_b64 === params[1]) ||
          (params.some((p) => p && p === row.perceptual_hash))
      );
    }
    if (upper.includes('FROM TENANT_AI_ROUTES')) {
      const tenantId = params[0];
      return state.tenantAiRoutes
        .filter((r) => r.tenant_id === tenantId && (!upper.includes('IS_ENABLED = TRUE') || r.is_enabled))
        .sort((a, b) => Number(a.priority_order || 1) - Number(b.priority_order || 1))
        .map((r) => {
          const cred = state.tenantApiCredentials.find((c) => c.id === r.credential_id);
          return {
            ...r,
            credential_label: cred?.label || null,
            credential_key_preview: cred?.key_preview || null,
          };
        });
    }
    if (upper.includes('FROM TENANT_API_CREDENTIALS') && upper.includes('WHERE ID = ? AND TENANT_ID = ?')) {
      return state.tenantApiCredentials.filter(
        (c) => c.id === params[0] && c.tenant_id === params[1] && c.is_active !== false
      );
    }
    if (upper.includes('FROM TENANT_API_CREDENTIALS') && upper.includes('AND PROVIDER = ?')) {
      return state.tenantApiCredentials.filter(
        (c) => c.tenant_id === params[0] && c.provider === params[1] && c.is_active !== false
      );
    }
    if (upper.includes('FROM TENANT_COMMANDS')) {
      return state.tenantCommands.filter((c) => c.tenant_id === params[0]);
    }
    return [];
  };

  const handleExec = async (sql: string, params: any[] = []): Promise<any> => {
    const clean = sql.replace(/\s+/g, ' ').trim();
    const upper = clean.toUpperCase();

    if (upper.includes('DELETE FROM TENANT_AI_ROUTES WHERE TENANT_ID = ?')) {
      state.tenantAiRoutes = state.tenantAiRoutes.filter((r) => r.tenant_id !== params[0]);
    } else if (upper.includes('INSERT INTO TENANT_AI_ROUTES')) {
      state.tenantAiRoutes.push({
        id: params[0],
        tenant_id: params[1],
        priority_order: params[2],
        provider: params[3],
        credential_id: params[4],
        model_id: params[5],
        tier: params[6],
        modality_scope: params[7],
        custom_base_url: params[8],
        is_enabled: Boolean(params[9]),
        cooldown_until: null,
        last_error: null,
        last_latency_ms: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    } else if (upper.includes('UPDATE TENANT_AI_ROUTES SET COOLDOWN_UNTIL = NULL')) {
      const [latencyMs, routeId] = params;
      const route = state.tenantAiRoutes.find((r) => r.id === routeId);
      if (route) {
        route.cooldown_until = null;
        route.last_error = null;
        route.last_latency_ms = latencyMs;
      }
    } else if (upper.includes('UPDATE TENANT_AI_ROUTES SET COOLDOWN_UNTIL =')) {
      const [cooldownVal, msg, routeId] = params;
      const route = state.tenantAiRoutes.find((r) => r.id === routeId);
      if (route) {
        route.cooldown_until =
          typeof cooldownVal === 'number'
            ? new Date(Date.now() + cooldownVal * 1000).toISOString()
            : String(cooldownVal);
        route.last_error = msg;
      }
    } else if (upper.includes('UPDATE WHATSAPP_GROUPS SET INVITE_CODE = COALESCE')) {
      const inviteCode = params[0];
      const inviteUrl = params[1];
      const nextRotateAt = params[2];
      const reason = params[3];
      const groupJid = params[params.length - 1];
      for (const g of state.groups.values()) {
        if (g.group_jid === groupJid || g.id === groupJid) {
          if (inviteCode) g.invite_code = inviteCode;
          if (inviteUrl) g.invite_url = inviteUrl;
          if (nextRotateAt) g.invite_next_rotate_at = nextRotateAt;
          if (reason) g.invite_last_reason = reason;
          g.invite_rotated_at = new Date().toISOString();
        }
      }
    } else if (upper.includes('UPDATE COMMUNITY_MEMBERS SET PRESENTATION_STATUS = ?')) {
      const [nextStatus, reason, reviewedBy, id] = params;
      const m = state.communityMembers.find((row) => row.id === id);
      if (m) {
        m.presentation_status = nextStatus;
        if (reason) m.review_note = reason;
        m.reviewed_by_user_id = reviewedBy;
        m.hold_reason = null;
        m.hold_until = null;
      }
    } else if (upper.includes("UPDATE COMMUNITY_MEMBERS SET PRESENTATION_STATUS = 'ON_HOLD'")) {
      const [reason, holdUntil, reviewedBy, id] = params;
      const m = state.communityMembers.find((row) => row.id === id);
      if (m) {
        m.presentation_status = 'ON_HOLD';
        m.hold_reason = reason;
        m.hold_until = holdUntil;
        m.reviewed_by_user_id = reviewedBy;
      }
    } else if (upper.includes('UPDATE COMMUNITY_MEMBERS SET FORWARDED_TO_ADMINS_AT =')) {
      const [note, id] = params;
      const m = state.communityMembers.find((row) => row.id === id);
      if (m) {
        m.forwarded_to_admins_at = new Date().toISOString();
        if (note) m.review_note = note;
      }
    } else if (upper.includes('INSERT INTO TENANT_LOGS')) {
      state.logs.push({ id: params[0], category: params[3], title: params[6], action: params[7] });
    } else if (upper.includes('INSERT INTO AUDIT_LOGS')) {
      state.logs.push({ id: params[0], category: params[3], title: params[11], action: params[12] });
    } else if (upper.includes('INSERT INTO AI_USAGE_EVENTS')) {
      state.savedTokenEvents.push(params);
    }

    return { affectedRows: 1, insertId: 1 };
  };

  return {
    query: vi.fn(handleQuery),
    exec: vi.fn(handleExec),
    universalQuery: vi.fn(handleQuery),
    universalExec: vi.fn(handleExec),
    getDialect: vi.fn(() => 'mysql'),
    withTransaction: vi.fn(async (fn: any) =>
      await fn({
        query: handleQuery,
        exec: handleExec,
        universalQuery: handleQuery,
        universalExec: handleExec,
      })
    ),
    getDbHealthMetrics: vi.fn(async () => ({ mainOk: true, universalOk: true, latencyMs: 1, sslEnabled: false })),
    getPool: vi.fn(),
    getUniversalPool: vi.fn(),
    closePool: vi.fn(),
    initSchema: vi.fn(),
  };
});

vi.mock('@whiskeysockets/baileys', async () => {
  return {
    default: vi.fn(),
    DisconnectReason: { loggedOut: 401 },
    WAMessageStubType: { GROUP_CHANGE_RECENT_HISTORY_SHARING: 186 },
    Browsers: { ubuntu: () => ['Ubuntu', 'Chrome', '1.0.0'] },
    fetchLatestBaileysVersion: vi.fn(async () => ({ version: [2, 3000, 1] })),
    downloadMediaMessage: vi.fn(async () => Buffer.from('mock-media-bytes')),
    proto: {
      HistorySync: { HistorySyncType: { RECENT: 3, INITIAL_BOOTSTRAP: 0 } },
    },
  };
});

vi.mock('../BE/services/whatsapp/sendQueue.js', () => ({
  sendQueue: {
    enqueue: vi.fn(async (_instanceId: string, fn: () => Promise<any>) => await fn()),
    simulateHumanRead: vi.fn(async () => {}),
    sendHumanizedText: vi.fn(async (_instanceId: string, sock: any, jid: string, text: string, opts?: any) => {
      if (!sock || !jid || !text) return null;
      return await sock.sendMessage(jid, { text, mentions: opts?.mentions });
    }),
  },
}));

vi.mock('openai', () => {
  class MockOpenAI {
    public chat = {
      completions: {
        create: vi.fn(async (req: any) => {
          const hasImage = Array.isArray(req.messages)
            ? req.messages.some((m: any) => Array.isArray(m.content) && m.content.some((c: any) => c.type === 'image_url'))
            : false;
          state.openAiCalls.push({ model: req.model, hasImage });
          if (state.openAiFailFirstCall && req.model === 'llama-3.1-8b-instant') {
            throw new Error('429 Too Many Requests: Rate limit exceeded');
          }
          return {
            choices: [{ message: { content: `OK:${req.model}` } }],
          };
        }),
      },
    };
  }
  return {
    default: MockOpenAI,
    toFile: vi.fn(async (buf: Buffer, name: string) => ({ buf, name })),
  };
});

vi.mock('@google/genai', () => {
  class MockGoogleGenAI {
    public models = {
      generateContent: vi.fn(async (req: any) => {
        const hasImage = Array.isArray(req.contents)
          ? req.contents.some((part: any) => Boolean(part?.inlineData) || part?.parts?.some((p: any) => Boolean(p?.inlineData)))
          : false;
        state.geminiCalls.push({ model: req.model, hasImage });
        return {
          text: `GEMINI_OK:${req.model}`,
          functionCalls: [],
        };
      }),
    };
  }
  return { GoogleGenAI: MockGoogleGenAI };
});

import { env } from '../BE/config/env.js';
import { createDefaultGroupConfig } from '../BE/config/defaults.js';
import { createApp } from '../BE/server.js';
import { aiRouterService } from '../BE/services/ai/aiRouterService.js';
import { fridayEngine } from '../BE/services/ai/fridayEngine.js';
import { universalHashService } from '../BE/services/security/universalHashService.js';
import { blacklistService } from '../BE/services/whatsapp/blacklistService.js';
import { commandRouter } from '../BE/services/whatsapp/commandRouter.js';
import { DEFAULT_SYSTEM_COMMANDS } from '../BE/services/whatsapp/commandService.js';
import { revokeInviteLinksBatch, rotateGroupInviteLink } from '../BE/services/whatsapp/groupHelper.js';
import { sessionManager } from '../BE/services/whatsapp/sessionManager.js';

const TENANT_ID = '66666666-6666-4666-8666-666666666666';
const OWNER_ID = '77777777-7777-4777-8777-777777777777';

function createToken(): string {
  return jwt.sign(
    {
      userId: OWNER_ID,
      tenantId: TENANT_ID,
      role: 'TENANT_OWNER',
      username: 'mod_owner',
      email: 'mod@nexuswa.test',
      purpose: 'session',
      tokenVersion: 1,
    },
    env.jwtSecret,
    {
      expiresIn: '1h',
      issuer: env.jwtIssuer,
      audience: env.jwtAudience,
      jwtid: crypto.randomUUID(),
      algorithm: 'HS256',
    }
  );
}

function createMockSocket() {
  const sentMessages: Array<{ jid: string; text: string; mentions?: string[] }> = [];
  const kicked: Array<{ groupJid: string; participants: string[]; action: string }> = [];
  const revoked: string[] = [];

  const sock: any = {
    sendMessage: vi.fn(async (jid: string, payload: any) => {
      sentMessages.push({
        jid,
        text: payload?.text || '',
        mentions: payload?.mentions,
      });
      return { key: { id: `msg-${sentMessages.length}` } };
    }),
    groupParticipantsUpdate: vi.fn(async (groupJid: string, participants: string[], action: string) => {
      kicked.push({ groupJid, participants, action });
      return participants.map((jid) => ({ jid, status: '200' }));
    }),
    groupRevokeInvite: vi.fn(async (groupJid: string) => {
      revoked.push(groupJid);
      return `NEWCODE_${revoked.length}`;
    }),
  };

  return { sock, sentMessages, kicked, revoked };
}

describe('Phase 6 — Economia de Tokens, Router Multi-IA, Historico Nativo & Moderacao Unificada', () => {
  const app = createApp();

  beforeEach(() => {
    vi.restoreAllMocks();
    universalHashService.clearRamCache();
    aiRouterService.clearCooldownsForTenant(TENANT_ID);

    state.tenants.clear();
    state.users.clear();
    state.groups.clear();
    state.communityMembers = [];
    state.universalHashes = [];
    state.universalBlacklist = [];
    state.tenantBlacklist = [];
    state.tenantAiRoutes = [];
    state.tenantApiCredentials = [];
    state.tenantCommands = [];
    state.logs = [];
    state.savedTokenEvents = [];
    state.openAiCalls = [];
    state.geminiCalls = [];
    state.openAiFailFirstCall = false;

    state.tenants.set(TENANT_ID, {
      id: TENANT_ID,
      name: 'Tenant Phase 6',
      slug: 'tenant-p6',
      status: 'ACTIVE',
      plan_tier: 'PRO',
      trial_ends_at: null,
      max_instances: 3,
      max_groups: 50,
      has_global_blacklist: 1,
      ai_daily_token_limit: 500000,
      ai_tokens_used_today: 0,
      global_settings_json: JSON.stringify({
        aiName: 'NexusIA',
        globalAdminGroupJid: '120363999000111222@g.us',
      }),
    });

    state.users.set(OWNER_ID, {
      id: OWNER_ID,
      tenant_id: TENANT_ID,
      username: 'mod_owner',
      email: 'mod@nexuswa.test',
      role: 'TENANT_OWNER',
      token_version: 1,
      is_active: 1,
      force_password_reset: 0,
      mfa_enabled: 0,
    });
  });

  it('(a) Sharp 64-bit dHash identifica imagem recomprimida com Hamming <= 5 (0 tokens) e redimensiona <= 512px para Vision', async () => {
    const width = 1024;
    const height = 1024;
    const rawRgb = Buffer.alloc(width * height * 3);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 3;
        rawRgb[idx] = Math.round((x / width) * 255);
        rawRgb[idx + 1] = Math.round((y / height) * 255);
        rawRgb[idx + 2] = ((x >> 5) ^ (y >> 5)) & 1 ? 220 : 40;
      }
    }

    const originalPng = await sharp(rawRgb, { raw: { width, height, channels: 3 } }).png().toBuffer();
    const recompressedJpg = await sharp(originalPng).resize(640, 640).jpeg({ quality: 52 }).toBuffer();

    const fpOriginal = await universalHashService.computeMediaFingerprints(originalPng);
    const fpRecompressed = await universalHashService.computeMediaFingerprints(recompressedJpg);

    expect(fpOriginal.dhashU64).toBeTruthy();
    expect(fpOriginal.perceptualHash).toHaveLength(16);
    expect(fpRecompressed.dhashU64).toBeTruthy();

    const hamming = universalHashService.computeDhashHammingDistance(
      fpOriginal.perceptualHash,
      fpRecompressed.perceptualHash,
      16
    );
    expect(hamming).toBeLessThanOrEqual(5);

    state.universalHashes.push({
      id: 'hash-dhash-1',
      sha256_hash: universalHashService.computeSha256(originalPng),
      file_sha256_b64: null,
      perceptual_hash: fpOriginal.perceptualHash,
      dhash_u64: fpOriginal.dhashU64,
      dhash_prefix: fpOriginal.dhashPrefix,
      media_type: 'image',
      verdict: 'BLOCKED',
      risk_category: 'scam_qr_code',
      reason_summary: 'Imagem fraudulenta registrada no Banco Universal.',
    });

    universalHashService.clearRamCache();
    const jpgSha = universalHashService.computeSha256(recompressedJpg);
    const lookup = await universalHashService.lookupMediaOrContent({
      sha256Hash: jpgSha,
      perceptualHash: null,
      dhashU64: fpRecompressed.dhashU64,
      mediaType: 'image',
    });

    expect(lookup.found).toBe(true);
    expect(lookup.cacheLayer).toBe('db_dhash');
    expect(lookup.hammingDistance).toBeLessThanOrEqual(5);
    expect(lookup.entry?.verdict).toBe('BLOCKED');

    const shrunk = await universalHashService.preprocessImageForVision(originalPng);
    const meta = await sharp(shrunk).metadata();
    expect(meta.format).toBe('jpeg');
    expect(meta.width).toBeLessThanOrEqual(512);
    expect(meta.height).toBeLessThanOrEqual(512);
  });

  it('(b) DDD_BLOCK e DDI_BLOCK bloqueiam entradas nao autorizadas, enquanto Prioridade 1 WHITELIST_EXCEPTION libera ambos', async () => {
    const groupConfig = {
      ...createDefaultGroupConfig(),
      enforceGlobalBlacklist: true,
      blockInternationalNumbers: false,
      blockedDdis: [],
    };

    state.tenantBlacklist.push(
      {
        id: 'bl-ddd-21',
        tenant_id: TENANT_ID,
        scope: 'GLOBAL',
        target_scope_id: null,
        entry_type: 'DDD_BLOCK',
        phone_or_ddi: '21',
        ddd_code: '21',
        reason: 'DDD 21 bloqueado temporariamente.',
        is_active: 1,
      },
      {
        id: 'bl-ddi-44',
        tenant_id: TENANT_ID,
        scope: 'GLOBAL',
        target_scope_id: null,
        entry_type: 'DDI_BLOCK',
        phone_or_ddi: '+44',
        reason: 'DDI +44 bloqueado pela política de segurança.',
        is_active: 1,
      }
    );

    const dddHit = await blacklistService.checkMember({
      tenantId: TENANT_ID,
      groupJid: '120363000000000010@g.us',
      communityId: null,
      memberJid: '5521988887777@s.whatsapp.net',
      groupConfig,
    });
    expect(dddHit.blocked).toBe(true);
    expect(dddHit.entryType).toBe('DDD_BLOCK');

    const ddiHit = await blacklistService.checkMember({
      tenantId: TENANT_ID,
      groupJid: '120363000000000010@g.us',
      communityId: null,
      memberJid: '447700900555@s.whatsapp.net',
      groupConfig,
    });
    expect(ddiHit.blocked).toBe(true);
    expect(ddiHit.entryType).toBe('DDI_BLOCK');

    state.tenantBlacklist.push(
      {
        id: 'wl-ddd-21',
        tenant_id: TENANT_ID,
        scope: 'GLOBAL',
        target_scope_id: null,
        entry_type: 'WHITELIST_EXCEPTION',
        phone_or_ddi: '5521988887777',
        reason: 'VIP aprovado do Rio.',
        is_active: 1,
      },
      {
        id: 'wl-ddi-44',
        tenant_id: TENANT_ID,
        scope: 'GLOBAL',
        target_scope_id: null,
        entry_type: 'WHITELIST_EXCEPTION',
        phone_or_ddi: '+447700900555',
        reason: 'Investidor internacional liberado.',
        is_active: 1,
      }
    );

    const dddWhite = await blacklistService.checkMember({
      tenantId: TENANT_ID,
      groupJid: '120363000000000010@g.us',
      communityId: null,
      memberJid: '5521988887777@s.whatsapp.net',
      groupConfig,
    });
    expect(dddWhite.blocked).toBe(false);
    expect(dddWhite.whitelisted).toBe(true);
    expect(dddWhite.entryType).toBe('WHITELIST_EXCEPTION');

    const ddiWhite = await blacklistService.checkMember({
      tenantId: TENANT_ID,
      groupJid: '120363000000000010@g.us',
      communityId: null,
      memberJid: '447700900555@s.whatsapp.net',
      groupConfig,
    });
    expect(ddiWhite.blocked).toBe(false);
    expect(ddiWhite.whitelisted).toBe(true);
    expect(ddiWhite.entryType).toBe('WHITELIST_EXCEPTION');
  });

  it('(c) Multi-AI failover (P1 429 -> P2), skip de rota text-only em vision, e bloqueio anti-SSRF em customBaseUrl', async () => {
    state.tenantApiCredentials.push(
      {
        id: 'cred-groq-1',
        tenant_id: TENANT_ID,
        provider: 'groq',
        label: 'Groq Free',
        key_preview: 'gsk_...111',
        encrypted_key: 'gsk_test_groq_key',
        is_active: true,
      },
      {
        id: 'cred-gemini-1',
        tenant_id: TENANT_ID,
        provider: 'gemini',
        label: 'Gemini Free',
        key_preview: 'AIza...222',
        encrypted_key: 'AIza_test_gemini_key',
        is_active: true,
      }
    );

    await expect(
      aiRouterService.replaceRoutes(TENANT_ID, [
        { provider: 'custom', modelId: 'local-llama', customBaseUrl: 'http://127.0.0.1:11434/v1' },
      ])
    ).rejects.toThrow();

    await expect(
      aiRouterService.replaceRoutes(TENANT_ID, [
        { provider: 'custom', modelId: 'local-llama', customBaseUrl: 'http://localhost:8080/v1' },
      ])
    ).rejects.toThrow();

    await expect(
      aiRouterService.replaceRoutes(TENANT_ID, [
        { provider: 'custom', modelId: 'meta-ssrf', customBaseUrl: 'http://169.254.169.254/latest/meta-data' },
      ])
    ).rejects.toThrow();

    await aiRouterService.replaceRoutes(TENANT_ID, [
      {
        provider: 'groq',
        credentialId: 'cred-groq-1',
        modelId: 'llama-3.1-8b-instant',
        tier: 'free',
        modalityScope: 'text',
        isEnabled: true,
      },
      {
        provider: 'gemini',
        credentialId: 'cred-gemini-1',
        modelId: 'gemini-2.5-flash',
        tier: 'free',
        modalityScope: 'all',
        isEnabled: true,
      },
    ]);

    state.openAiFailFirstCall = true;
    const textResult = await aiRouterService.executeGeneration({
      tenantId: TENANT_ID,
      prompt: 'Teste de failover 429',
      requireModality: 'text',
    });

    expect(state.openAiCalls.some((c) => c.model === 'llama-3.1-8b-instant')).toBe(true);
    expect(textResult.provider).toBe('gemini');
    expect(textResult.modelUsed).toBe('gemini-2.5-flash');
    expect(textResult.text).toBe('GEMINI_OK:gemini-2.5-flash');

    state.openAiCalls = [];
    state.geminiCalls = [];
    aiRouterService.clearCooldownsForTenant(TENANT_ID);

    const visionResult = await aiRouterService.executeGeneration({
      tenantId: TENANT_ID,
      prompt: 'Analise esta imagem',
      requireModality: 'vision',
      imagePart: { mimeType: 'image/jpeg', base64: Buffer.from('img').toString('base64') },
    });

    expect(state.openAiCalls).toHaveLength(0);
    expect(state.geminiCalls).toHaveLength(1);
    expect(visionResult.provider).toBe('gemini');
    expect(visionResult.modelUsed).toBe('gemini-2.5-flash');
  });

  it('(d) Aposentadoria total de !historico / PV e blindagem nativa isGroupHistoryMessage & Stub 186', async () => {
    expect(
      DEFAULT_SYSTEM_COMMANDS.some((c) => c.commandKey === 'historico' || c.triggerName === 'historico')
    ).toBe(false);

    const { sock, sentMessages } = createMockSocket();
    const groupJid = '120363000000000099@g.us';
    const cfg = {
      ...createDefaultGroupConfig(),
      commandsEnabled: true,
      antiLinkMode: 'block_all' as const,
      autoSendHistoryOnJoin: false,
    };

    state.groups.set(`${TENANT_ID}:${groupJid}`, {
      id: 'grp-hist-1',
      tenant_id: TENANT_ID,
      group_jid: groupJid,
      community_id: null,
      name: 'Grupo Nativo',
      description: '',
      participants_count: 10,
      assigned_instance_id: 'inst-h1',
      bot_is_admin: 1,
      config_json: JSON.stringify(cfg),
    });

    const handled = await commandRouter.tryHandle({
      tenantId: TENANT_ID,
      instanceId: 'inst-h1',
      sock,
      group: {
        id: 'grp-hist-1',
        tenantId: TENANT_ID,
        groupJid,
        communityId: null,
        communityName: null,
        adminGroupJid: null,
        name: 'Grupo Nativo',
        description: '',
        participantsCount: 10,
        assignedInstanceId: 'inst-h1',
        botIsAdmin: true,
        config: cfg,
        lastNightState: null,
      },
      msg: { key: { id: 'cmd-h1', remoteJid: groupJid }, message: { conversation: '!historico' } },
      senderJid: '5511988880000@s.whatsapp.net',
      senderName: 'Admin',
      text: '!historico',
      isAdmin: true,
    });

    expect(handled).toBe(false);
    expect(sentMessages).toHaveLength(0);

    const rt = {
      id: 'inst-h1',
      tenantId: TENANT_ID,
      role: 'PRIMARY' as const,
      status: 'connected' as const,
      userPhone: '5511999990000',
      userName: 'Bot',
      sock,
      failoverPriority: 1,
    };

    await sessionManager.handleMessagesUpsert(rt as any, {
      type: 'notify',
      messages: [
        {
          key: { id: 'stub-186', remoteJid: groupJid },
          messageStubType: 186,
          messageStubParameters: ['on'],
        },
        {
          key: { id: 'native-msg-1', remoteJid: groupJid, fromMe: false, participant: '5511977771111@s.whatsapp.net' },
          isGroupHistoryMessage: true,
          message: { conversation: 'Historico antigo https://chat.whatsapp.com/XYZ999' },
        },
        {
          key: { id: 'native-msg-2', remoteJid: groupJid, fromMe: false, participant: '5511977772222@s.whatsapp.net' },
          message: { messageHistoryBundle: { contextInfo: {} } },
        },
      ],
    });

    expect(sentMessages).toHaveLength(0);
    expect(state.logs.some((l) => l.action === 'native_history_sharing_changed')).toBe(true);
  });

  it('(e) Endpoints de Apresentacoes: Rejeitar Opcao A padrao (kickMember=false), Remover (kickMember=true), Hold e Forward Admins', async () => {
    const { sock, sentMessages, kicked } = createMockSocket();
    const groupJid = '120363000000000088@g.us';
    const adminGroupJid = '120363999000111222@g.us';
    const memberJid = '5511912345678@s.whatsapp.net';

    state.groups.set(`${TENANT_ID}:${groupJid}`, {
      id: 'grp-pres-1',
      tenant_id: TENANT_ID,
      group_jid: groupJid,
      community_id: 'comm-p6',
      community_name: 'Comunidade P6',
      admin_group_jid_override: adminGroupJid,
      name: 'Grupo Boas-Vindas',
      description: '',
      participants_count: 20,
      assigned_instance_id: 'inst-p1',
      bot_is_admin: 1,
      config_json: JSON.stringify(createDefaultGroupConfig()),
    });

    (sessionManager as any).instances.set('inst-p1', {
      id: 'inst-p1',
      tenantId: TENANT_ID,
      role: 'PRIMARY',
      status: 'connected',
      sock,
      failoverPriority: 1,
    });

    state.communityMembers.push({
      id: 'mem-p6-1',
      tenant_id: TENANT_ID,
      community_id: 'comm-p6',
      group_jid: groupJid,
      member_jid: memberJid,
      member_phone: '5511912345678',
      member_name: 'Joao Visitante',
      presentation_status: 'PENDING',
      last_presentation_text: 'Oi pessoal entrei agora',
    });

    const token = createToken();

    // 1. Opcao A padrao: Rejeitar SEM remover (kickMember omitido)
    const rejectRetryRes = await request(app)
      .post('/api/presentations/mem-p6-1/reject')
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Faltou informar cidade e area de atuacao.' });

    expect(rejectRetryRes.status).toBe(200);
    expect(rejectRetryRes.body.status).toBe('REJECTED');
    expect(rejectRetryRes.body.kicked).toBe(false);
    expect(kicked).toHaveLength(0);
    expect(sentMessages.some((m) => m.jid === groupJid && m.text.includes('APRESENTAÇÃO REVISADA'))).toBe(true);

    // 2. Colocar em Espera (ON_HOLD)
    const holdRes = await request(app)
      .post('/api/presentations/mem-p6-1/hold')
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Confirmando indicacao com staff', holdHours: 24 });

    expect(holdRes.status).toBe(200);
    expect(holdRes.body.status).toBe('ON_HOLD');
    expect(state.communityMembers[0].presentation_status).toBe('ON_HOLD');

    // 3. Encaminhar para Administradores
    const fwdRes = await request(app)
      .post('/api/presentations/mem-p6-1/forward-admins')
      .set('Authorization', `Bearer ${token}`)
      .send({ note: 'Verificar perfil completo antes de liberar.' });

    expect(fwdRes.status).toBe(200);
    expect(fwdRes.body.deliveredViaWhatsapp).toBe(true);
    expect(
      sentMessages.some((m) => m.jid === adminGroupJid && m.text.includes('[APRESENTAÇÃO -> ADMINS]'))
    ).toBe(true);

    // 4. Rejeitar & Remover (kickMember: true)
    const rejectKickRes = await request(app)
      .post('/api/presentations/mem-p6-1/reject')
      .set('Authorization', `Bearer ${token}`)
      .send({ kickMember: true, reason: 'Perfil incompativel.' });

    expect(rejectKickRes.status).toBe(200);
    expect(rejectKickRes.body.status).toBe('EXPIRED_REMOVED');
    expect(rejectKickRes.body.kicked).toBe(true);
    expect(kicked).toContainEqual({
      groupJid,
      participants: [memberJid],
      action: 'remove',
    });
  });

  it('(f) Economia 0-Token: Rotacao de links, apresentacao deterministica PT-BR e formatador local de regras chamam IA 0 vezes', async () => {
    const aiSpy = vi.spyOn(aiRouterService, 'executeGeneration');
    const { sock, revoked, sentMessages } = createMockSocket();
    const groupJid = '120363000000000077@g.us';

    state.groups.set(`${TENANT_ID}:${groupJid}`, {
      id: 'grp-rot-1',
      tenant_id: TENANT_ID,
      group_jid: groupJid,
      community_id: 'comm-rot',
      community_name: 'Comunidade Tech',
      admin_group_jid_override: '120363999000111222@g.us',
      name: 'Devs Brasil',
      description: '',
      participants_count: 35,
      assigned_instance_id: 'inst-r1',
      bot_is_admin: 1,
      invite_auto_rotate_hours: 72,
      config_json: JSON.stringify({
        ...createDefaultGroupConfig(),
        inviteAutoRotateHours: 72,
      }),
    });

    const rot = await rotateGroupInviteLink({
      tenantId: TENANT_ID,
      instanceId: 'inst-r1',
      sock,
      groupJid,
      groupName: 'Devs Brasil',
      autoRotateHours: 72,
      reason: 'Rotacao programada 72h',
      notifyStaff: true,
    });

    expect(rot.ok).toBe(true);
    expect(rot.inviteUrl).toBe('https://chat.whatsapp.com/NEWCODE_1');
    expect(revoked).toContain(groupJid);
    expect(sentMessages.some((m) => m.text.includes('[LINK-RESET 0-TOKEN]'))).toBe(true);
    expect(state.groups.get(`${TENANT_ID}:${groupJid}`)?.invite_url).toBe('https://chat.whatsapp.com/NEWCODE_1');

    const batchRes = await revokeInviteLinksBatch({
      tenantId: TENANT_ID,
      targets: [{ id: 'grp-rot-1', groupJid, name: 'Devs Brasil', botIsAdmin: true }],
      resolveSocket: () => ({ instanceId: 'inst-r1', sock }),
      delayMs: 0,
      reason: 'Batch 0-token test',
    });
    expect(batchRes[0].ok).toBe(true);
    expect(batchRes[0].inviteUrl).toBe('https://chat.whatsapp.com/NEWCODE_2');

    const detPres = await fridayEngine.evaluatePresentation({
      tenantId: TENANT_ID,
      senderName: 'Marina',
      requireFields: true,
      presentationEvalMode: 'deterministic_zero_token',
      messageText:
        'Ola pessoal! Meu nome e Marina Costa, tenho 27 anos, moro em Florianopolis/SC e trabalho com design de produto.',
    });
    expect(detPres.isPresentation).toBe(true);
    expect(detPres.savedByZeroToken).toBe(true);
    expect(detPres.extractedName?.toLowerCase()).toContain('marina');

    const localRules = await fridayEngine.standardizeGroupRules({
      tenantId: TENANT_ID,
      groupName: 'Devs Brasil',
      rawDraft: 'Respeito mutuo\nSem spam ou divulgação sem autorização',
      presentationMinutes: 120,
      mode: 'local',
    });
    expect(localRules.usedAi).toBe(false);
    expect(localRules.savedByZeroToken).toBe(true);
    expect(localRules.standardizedText).toContain('Devs Brasil');

    expect(aiSpy).not.toHaveBeenCalled();
  });

  it('(g) Rotas publicas de SEO & PWA entregam manifest.webmanifest, sw.js, robots.txt, sitemap.xml e CSP com manifest/worker-src', async () => {
    const manifestRes = await request(app).get('/manifest.webmanifest');
    expect(manifestRes.status).toBe(200);
    expect(manifestRes.headers['content-type']).toContain('manifest+json');
    expect(manifestRes.headers['content-security-policy']).toContain("manifest-src 'self'");
    expect(manifestRes.headers['content-security-policy']).toContain("worker-src 'self' blob:");
    expect(manifestRes.body?.short_name).toBe('NexusWA');
    expect(manifestRes.body?.display).toBe('standalone');

    const swRes = await request(app).get('/sw.js');
    expect(swRes.status).toBe(200);
    expect(swRes.headers['content-type']).toContain('javascript');
    expect(swRes.headers['service-worker-allowed']).toBe('/');

    const robotsRes = await request(app).get('/robots.txt');
    expect(robotsRes.status).toBe(200);
    expect(robotsRes.text).toContain('Disallow: /api/');
    expect(robotsRes.text).toContain('Sitemap:');

    const sitemapRes = await request(app).get('/sitemap.xml');
    expect(sitemapRes.status).toBe(200);
    expect(sitemapRes.headers['content-type']).toContain('xml');
    expect(sitemapRes.text).toContain('<urlset');
    expect(sitemapRes.text).toContain('?tab=faq');
  });
});
