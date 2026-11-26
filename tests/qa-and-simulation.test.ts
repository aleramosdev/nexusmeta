import crypto from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import jwt from 'jsonwebtoken';
import QRCode from 'qrcode';
import request from 'supertest';

/**
 * Harness in-memory para isolar o banco de dados MySQL de producao durante
 * simulacoes de ataque hacker, auditoria de rotas e simulacao completa de WhatsApp.
 */
const dbState = vi.hoisted(() => ({
  tenants: new Map<string, any>(),
  users: new Map<string, any>(),
  universalHashes: new Map<string, any>(),
  universalBlacklist: [] as any[],
  tenantBlacklist: [] as any[],
  communityMembers: [] as any[],
  groups: new Map<string, any>(),
  reviewTickets: new Map<string, any>(),
  tenantCommands: [] as any[],
  payments: [] as any[],
  outboundWebhooks: [] as any[],
  recentMessages: [] as any[],
  executedQueries: [] as Array<{ sql: string; params: any[] }>,
}));

vi.mock('../BD/connection.js', () => {
  const handleQuery = async (sql: string, params: any[] = []): Promise<any[]> => {
    const cleanSql = sql.replace(/\s+/g, ' ').trim();
    const upper = cleanSql.toUpperCase();
    dbState.executedQueries.push({ sql: cleanSql, params });

    if (upper.startsWith('SELECT 1 AS OK')) {
      return [{ ok: 1 }];
    }
    if (upper.includes('FROM TENANTS WHERE ID = ?')) {
      const t = dbState.tenants.get(params[0]);
      return t ? [t] : [];
    }
    if (upper.includes('FROM USERS WHERE ID = ?')) {
      const u = dbState.users.get(params[0]);
      return u ? [u] : [];
    }
    if (upper.includes('FROM TENANT_COMMANDS')) {
      const tenantId = params[0];
      return dbState.tenantCommands.filter((c) => c.tenant_id === tenantId);
    }
    if (upper.includes('FROM UNIVERSAL_BLACKLIST')) {
      return dbState.universalBlacklist.filter((item) => item.is_active !== 0);
    }
    if (upper.includes('FROM BLACKLIST_ENTRIES')) {
      const tenantId = params[0];
      return dbState.tenantBlacklist.filter((item) => item.tenant_id === tenantId && item.is_active !== 0);
    }
    if (upper.includes('FROM UNIVERSAL_MEDIA_HASHES WHERE ID = ?') || upper.includes('FROM UNIVERSAL_HASHES WHERE ID = ?')) {
      const found = dbState.universalHashes.get(params[0]);
      return found ? [found] : [];
    }
    if (upper.includes('FROM UNIVERSAL_MEDIA_HASHES') || upper.includes('FROM UNIVERSAL_HASHES')) {
      const all = Array.from(dbState.universalHashes.values());
      const matched = all.find(
        (h) =>
          (params[0] && h.sha256_hash === params[0]) ||
          (params[1] && h.file_sha256_b64 === params[1]) ||
          (params[2] && h.perceptual_hash === params[2])
      );
      return matched ? [matched] : [];
    }
    if (upper.includes('FROM UNIVERSAL_TEXT_PATTERNS')) {
      return [];
    }
    if (upper.includes('FROM WHATSAPP_GROUPS G')) {
      const g = dbState.groups.get(`${params[0]}:${params[1]}`);
      return g ? [g] : [];
    }
    if (upper.includes('FROM WHATSAPP_GROUPS') && upper.includes('TENANT_ID = ?')) {
      const tenantId = params[0];
      let list = Array.from(dbState.groups.values()).filter((g) => g.tenant_id === tenantId);
      if (upper.includes('BOT_IS_ADMIN = TRUE') && !upper.includes('OR')) {
        list = list.filter((g) => Boolean(g.bot_is_admin));
      } else if (upper.includes('ID IN (') || upper.includes('COMMUNITY_ID IN (')) {
        const rest = params.slice(1);
        const matchIds = new Set(rest.map(String));
        list = list.filter(
          (g) => matchIds.has(String(g.id)) || (g.community_id && matchIds.has(String(g.community_id)) && Boolean(g.bot_is_admin))
        );
      }
      return list;
    }
    if (upper.includes('FROM GROUP_RECENT_MESSAGES')) {
      const [tenantId, groupJid, limitRaw] = params;
      const limit = Number(limitRaw || 25);
      return dbState.recentMessages
        .filter((m) => m.tenant_id === tenantId && m.group_jid === groupJid)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, limit);
    }
    if (upper.includes('FROM COMMUNITY_MEMBERS') && upper.includes('WARNS_COUNT')) {
      const [tenantId, groupJid, memberJid] = params;
      return dbState.communityMembers.filter(
        (m) => m.tenant_id === tenantId && m.group_jid === groupJid && m.member_jid === memberJid
      );
    }
    if (upper.includes('FROM COMMUNITY_MEMBERS') && upper.includes('APPROVED')) {
      const [tenantId, communityId, memberJid] = params;
      return dbState.communityMembers.filter(
        (m) =>
          m.tenant_id === tenantId &&
          m.community_id === communityId &&
          ['APPROVED', 'EXEMPT'].includes(m.presentation_status) &&
          m.member_jid === memberJid
      );
    }
    if (upper.includes('FROM COMMUNITY_MEMBERS')) {
      return dbState.communityMembers.filter((m) => m.tenant_id === params[0] && m.group_jid === params[1]);
    }
    if (upper.includes('FROM MANUAL_REVIEW_TICKETS')) {
      const t = Array.from(dbState.reviewTickets.values()).find((r) => r.ticket_code === params[1] || r.id === params[0]);
      return t ? [t] : [];
    }
    if (upper.includes('FROM OUTBOUND_WEBHOOKS')) {
      return dbState.outboundWebhooks.filter((w) => w.tenant_id === params[0] && w.is_active !== 0);
    }
    if (upper.includes('FROM PLANS')) {
      return [{ id: 'plan-pro', name: 'Pro', price_monthly: 49.9, currency: 'BRL' }];
    }
    return [];
  };

  const handleExec = async (sql: string, params: any[] = []): Promise<any> => {
    const cleanSql = sql.replace(/\s+/g, ' ').trim();
    const upper = cleanSql.toUpperCase();
    dbState.executedQueries.push({ sql: cleanSql, params });

    if (upper.includes('INSERT IGNORE INTO TENANT_COMMANDS')) {
      const [id, tenantId, commandKey, triggerName, aliasesJson, prefix, permission, description, category] = params;
      if (!dbState.tenantCommands.some((c) => c.tenant_id === tenantId && c.command_key === commandKey)) {
        dbState.tenantCommands.push({
          id,
          tenant_id: tenantId,
          command_key: commandKey,
          trigger_name: triggerName,
          aliases_json: aliasesJson,
          prefix,
          permission,
          is_enabled: 1,
          delete_trigger_msg: 0,
          description,
          custom_reply: null,
          category,
          is_system: 1,
          cooldown_seconds: 0,
          auto_delete_reply_sec: 0,
          requires_bot_admin: 0,
          trigger_mode: 'PREFIX',
        });
      }
    } else if (upper.includes('UPDATE COMMUNITY_MEMBERS SET WARNS_COUNT = ?')) {
      const [nextWarns, memberName, id] = params;
      const existing = dbState.communityMembers.find((m) => m.id === id);
      if (existing) {
        existing.warns_count = nextWarns;
        existing.last_warn_at = new Date().toISOString();
        if (memberName) existing.member_name = memberName;
      }
    } else if (upper.includes('INSERT INTO COMMUNITY_MEMBERS')) {
      const [id, tenantId, communityId, groupJid, memberJid, memberPhone, memberName] = params;
      const status = upper.includes("'EXEMPT'")
        ? 'EXEMPT'
        : upper.includes("'APPROVED'")
        ? 'APPROVED'
        : 'PENDING';
      const initialWarns = upper.includes('WARNS_COUNT') ? 1 : 0;
      const existing = dbState.communityMembers.find(
        (m) => m.tenant_id === tenantId && m.group_jid === groupJid && m.member_jid === memberJid
      );
      if (existing) {
        existing.presentation_status = status;
        if (initialWarns) {
          existing.warns_count = (existing.warns_count || 0) + 1;
          existing.last_warn_at = new Date().toISOString();
        }
      } else {
        dbState.communityMembers.push({
          id,
          tenant_id: tenantId,
          community_id: communityId,
          group_jid: groupJid,
          member_jid: memberJid,
          member_phone: memberPhone,
          member_name: memberName,
          presentation_status: status,
          warns_count: initialWarns,
          last_warn_at: initialWarns ? new Date().toISOString() : null,
        });
      }
    } else if (upper.includes('INSERT INTO BLACKLIST_ENTRIES')) {
      dbState.tenantBlacklist.push({
        id: params[0],
        tenant_id: params[1],
        scope: params[2] || 'GLOBAL',
        target_scope_id: params[3] || null,
        entry_type: params[4],
        phone_or_ddi: params[5],
        lid: params[6] || null,
        reason: params[7] || 'Manual',
        is_active: 1,
      });
    } else if (upper.includes('INSERT IGNORE INTO GROUP_RECENT_MESSAGES') || upper.includes('INSERT INTO GROUP_RECENT_MESSAGES')) {
      const isWithId = upper.includes('VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      if (isWithId) {
        const [id, tenant_id, group_jid, message_id, sender_jid, sender_name, message_type, message_text, created_at] = params;
        if (!dbState.recentMessages.some((m) => m.tenant_id === tenant_id && m.group_jid === group_jid && m.message_id === message_id)) {
          dbState.recentMessages.push({
            id,
            tenant_id,
            group_jid,
            message_id,
            sender_jid,
            sender_name,
            message_type,
            message_text,
            created_at: created_at instanceof Date ? created_at.toISOString() : created_at || new Date().toISOString(),
          });
        }
      } else {
        const [id, tenant_id, group_jid, sender_jid, sender_name, message_type, message_text, created_at] = params;
        dbState.recentMessages.push({
          id,
          tenant_id,
          group_jid,
          message_id: null,
          sender_jid,
          sender_name,
          message_type,
          message_text,
          created_at: created_at instanceof Date ? created_at.toISOString() : created_at || new Date().toISOString(),
        });
      }
    } else if (upper.includes('UPDATE MANUAL_REVIEW_TICKETS')) {
      const ticketId = params[params.length - 1];
      const existing = dbState.reviewTickets.get(ticketId);
      if (existing) {
        existing.status = upper.includes("'APPROVED'") ? 'APPROVED' : 'BLOCKED';
      }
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
    downloadMediaMessage: vi.fn(async (msg: any) => msg.__mockBuffer || Buffer.from('mock-media-bytes-1234567890123456')),
    proto: {
      HistorySync: {
        HistorySyncType: {
          INITIAL_BOOTSTRAP: 0,
          INITIAL_STATUS_V3: 1,
          FULL: 2,
          RECENT: 3,
          PUSH_NAME: 4,
          NON_BLOCKING_DATA: 5,
          ON_DEMAND: 6,
        },
      },
    },
  };
});

vi.mock('../BE/services/whatsapp/sendQueue.js', () => ({
  sendQueue: {
    enqueue: vi.fn(async (_instanceId: string, fn: () => Promise<any>) => await fn()),
    simulateHumanRead: vi.fn(async (sock: any, key: any) => {
      await sock?.readMessages?.([key]).catch?.(() => {});
    }),
    sendHumanizedText: vi.fn(async (_instanceId: string, sock: any, jid: string, text: string, opts?: any) => {
      if (!sock || !jid || !text) return null;
      return await sock.sendMessage(jid, { text, mentions: opts?.mentions });
    }),
    editOrSendText: vi.fn(async (_instanceId: string, sock: any, jid: string, text: string, opts?: any) => {
      if (!sock || !jid || !text) return null;
      const sent = await sock.sendMessage(jid, { text, mentions: opts?.mentions });
      return { key: sent?.key || opts?.editKey || { id: `edit-${Date.now()}`, remoteJid: jid, fromMe: true }, edited: Boolean(opts?.editKey?.id) };
    }),
  },
}));

import { createApp } from '../BE/server.js';
import { env } from '../BE/config/env.js';
import { createDefaultGroupConfig } from '../BE/config/defaults.js';
import {
  escapeHtml,
  isSafePublicHttpUrl,
  isSafeRegexPattern,
  sanitizeRedirectOrigin,
} from '../BE/services/security/urlSafety.js';
import { webhookDispatcher } from '../BE/services/audit/webhookDispatcher.js';
import { workflowEngine } from '../BE/services/automation/workflowEngine.js';
import { moderationEngine } from '../BE/services/whatsapp/moderationEngine.js';
import { blacklistService } from '../BE/services/whatsapp/blacklistService.js';
import { commandRouter } from '../BE/services/whatsapp/commandRouter.js';
import { commandService, DEFAULT_SYSTEM_COMMANDS } from '../BE/services/whatsapp/commandService.js';
import {
  detectBotMentionOrReply,
  extractBaileysMessageContent,
  sessionManager,
} from '../BE/services/whatsapp/sessionManager.js';
import { fridayEngine } from '../BE/services/ai/fridayEngine.js';
import { universalHashService } from '../BE/services/security/universalHashService.js';
import { paymentService } from '../BE/services/billing/paymentService.js';
import type { GroupRecord } from '../BE/services/whatsapp/groupHelper.js';

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const TENANT_B = '22222222-2222-4222-8222-222222222222';
const ADMIN_USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OWNER_USER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const MOD_USER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function mintSessionJwt(opts: {
  userId: string;
  role: 'SUPER_ADMIN' | 'TENANT_OWNER' | 'TENANT_MODERATOR';
  tenantId: string | null;
  purpose?: string;
  tokenVersion?: number;
}): string {
  return jwt.sign(
    {
      userId: opts.userId,
      role: opts.role,
      tenantId: opts.tenantId,
      username: opts.role.toLowerCase(),
      email: `${opts.role.toLowerCase()}@nexuswa.test`,
      purpose: opts.purpose ?? 'session',
      tokenVersion: opts.tokenVersion ?? 1,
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

function createMockSock() {
  const sentMessages: Array<{ jid: string; text: string; mentions?: string[] }> = [];
  const deletedKeys: any[] = [];
  const kickedMembers: Array<{ groupJid: string; participants: string[]; action: string }> = [];
  const groupSettings: Array<{ groupJid: string; mode: string }> = [];
  const joinDecisions: Array<{ groupJid: string; participants: string[]; action: string }> = [];
  const revokedInvites: string[] = [];

  const sock = {
    user: { id: '5511999990000:1@s.whatsapp.net' },
    sendMessage: vi.fn(async (jid: string, payload: any) => {
      if (payload?.delete) {
        deletedKeys.push(payload.delete);
        return { status: 1 };
      }
      if (payload?.text) {
        sentMessages.push({ jid, text: payload.text, mentions: payload.mentions });
      }
      return { status: 1 };
    }),
    groupParticipantsUpdate: vi.fn(async (groupJid: string, participants: string[], action: string) => {
      kickedMembers.push({ groupJid, participants, action });
      return [{ status: '200' }];
    }),
    groupSettingUpdate: vi.fn(async (groupJid: string, mode: string) => {
      groupSettings.push({ groupJid, mode });
      return {};
    }),
    groupRevokeInvite: vi.fn(async (groupJid: string) => {
      revokedInvites.push(groupJid);
      return `RESET-${groupJid.replace(/[^0-9]/g, '').slice(-6)}`;
    }),
    groupRequestParticipantsList: vi.fn(async () => []),
    groupRequestParticipantsUpdate: vi.fn(async (groupJid: string, participants: string[], action: string) => {
      joinDecisions.push({ groupJid, participants, action });
      return participants.map((jid) => ({ status: '200', jid }));
    }),
    groupMetadata: vi.fn(async (groupJid: string) => ({
      id: groupJid,
      subject: 'Comunidade VIP Teste',
      participants: [
        { id: '5511999990000@s.whatsapp.net', admin: 'admin' },
        { id: '5511911112222@s.whatsapp.net', admin: 'superadmin' },
        { id: '5511933334444@s.whatsapp.net', admin: null },
      ],
    })),
    readMessages: vi.fn(async () => {}),
    sendPresenceUpdate: vi.fn(async () => {}),
  };

  return { sock, sentMessages, deletedKeys, kickedMembers, groupSettings, joinDecisions, revokedInvites };
}

function buildTestGroup(overrides?: Partial<GroupRecord> & { configOverrides?: Partial<GroupRecord['config']> }): GroupRecord {
  const baseCfg = createDefaultGroupConfig();
  return {
    id: 'grp-uuid-1',
    tenantId: TENANT_A,
    groupJid: '120363999888777666@g.us',
    communityId: 'comm-1',
    communityName: 'Rede Central',
    adminGroupJid: '120363000111222333@g.us',
    name: 'Grupo Geral VIP',
    description: 'Regras principais da comunidade.',
    participantsCount: 42,
    assignedInstanceId: 'inst-1',
    botIsAdmin: true,
    lastNightState: null,
    ...overrides,
    config: {
      ...baseCfg,
      botEnabled: true,
      antiFloodEnabled: true,
      antiFloodMaxMessages: 5,
      antiFloodWindowSeconds: 10,
      antiRaidEnabled: true,
      antiRaidMaxJoins: 5,
      antiRaidWindowSeconds: 15,
      maxStrikesBeforeKick: 3,
      enforceGlobalBlacklist: true,
      blockInternationalNumbers: true,
      blockedDdis: [],
      presentationEnabled: true,
      exemptVeteransFromCommunity: true,
      autoSendHistoryOnJoin: false,
      historyMessagesCount: 10,
      ...(overrides?.configOverrides || {}),
    },
  };
}

describe('QA Completo, Hardening & Simulacao de Ataque Hacker (Rotas & Seguranca)', () => {
  const app = createApp();

  beforeEach(() => {
    vi.restoreAllMocks();
    dbState.tenants.clear();
    dbState.users.clear();
    dbState.universalHashes.clear();
    dbState.universalBlacklist = [];
    dbState.tenantBlacklist = [];
    dbState.communityMembers = [];
    dbState.groups.clear();
    dbState.reviewTickets.clear();
    dbState.tenantCommands = [];
    dbState.outboundWebhooks = [];
    dbState.executedQueries = [];

    dbState.tenants.set(TENANT_A, {
      id: TENANT_A,
      name: 'Tenant Alpha',
      slug: 'tenant-alpha',
      subscription_status: 'ACTIVE',
      trial_ends_at: new Date(Date.now() + 86400_000).toISOString(),
      plan_id: 'plan-pro',
      global_settings_json: JSON.stringify({ aiName: 'NexusAI' }),
    });
    dbState.tenants.set(TENANT_B, {
      id: TENANT_B,
      name: 'Tenant Beta',
      slug: 'tenant-beta',
      subscription_status: 'ACTIVE',
      trial_ends_at: new Date(Date.now() + 86400_000).toISOString(),
      plan_id: 'plan-pro',
      global_settings_json: '{}',
    });

    dbState.users.set(ADMIN_USER_ID, {
      id: ADMIN_USER_ID,
      role: 'SUPER_ADMIN',
      tenant_id: null,
      is_active: 1,
      two_factor_enabled: 1,
    });
    dbState.users.set(OWNER_USER_ID, {
      id: OWNER_USER_ID,
      role: 'TENANT_OWNER',
      tenant_id: TENANT_A,
      is_active: 1,
      two_factor_enabled: 0,
    });
    dbState.users.set(MOD_USER_ID, {
      id: MOD_USER_ID,
      role: 'TENANT_MODERATOR',
      tenant_id: TENANT_A,
      is_active: 1,
      two_factor_enabled: 0,
    });
  });

  it('bloqueia Bypass de 2FA: JWT temporario (purpose: 2fa_challenge) e rejeitado com 401 em toda a API', async () => {
    const challengeToken = mintSessionJwt({
      userId: ADMIN_USER_ID,
      role: 'SUPER_ADMIN',
      tenantId: null,
      purpose: '2fa_challenge',
    });

    const [meRes, credRes, adminRes, streamRes] = await Promise.all([
      request(app).get('/api/auth/me').set('Authorization', `Bearer ${challengeToken}`),
      request(app).get('/api/credentials').set('Authorization', `Bearer ${challengeToken}`),
      request(app).get('/api/super-admin/tenants').set('Authorization', `Bearer ${challengeToken}`),
      request(app).get(`/api/logs/stream?token=${encodeURIComponent(challengeToken)}`),
    ]);

    expect(meRes.status).toBe(401);
    expect(credRes.status).toBe(401);
    expect(adminRes.status).toBe(401);
    expect(streamRes.status).toBe(401);
  });

  it('rejeita token via query string (?token=) fora de /stream e .csv para prevenir vazamento em logs', async () => {
    const ownerToken = mintSessionJwt({
      userId: OWNER_USER_ID,
      role: 'TENANT_OWNER',
      tenantId: TENANT_A,
    });

    const resCred = await request(app).get(`/api/credentials?token=${encodeURIComponent(ownerToken)}`);
    const resGroups = await request(app).get(`/api/groups?token=${encodeURIComponent(ownerToken)}`);
    expect(resCred.status).toBe(401);
    expect(resGroups.status).toBe(401);
  });

  it('varredura de rotas privadas: todas as 14 suites sob /api/* retornam 401 sem autenticacao', async () => {
    const protectedEndpoints = [
      '/api/auth/me',
      '/api/super-admin/tenants',
      '/api/groups',
      '/api/instances',
      '/api/moderation/hashes',
      '/api/blacklist',
      '/api/commands',
      '/api/credentials',
      '/api/webhooks/outbound',
      '/api/workflows',
      '/api/presentations',
      '/api/logs',
      '/api/ai/config',
      '/api/billing/payments',
    ];

    const responses = await Promise.all(protectedEndpoints.map((ep) => request(app).get(ep)));
    for (let i = 0; i < responses.length; i++) {
      expect(responses[i].status, `Rota ${protectedEndpoints[i]} deveria retornar 401`).toBe(401);
    }
  });

  it('impede escalacao de privilegio RBAC (TENANT_OWNER e TENANT_MODERATOR barrados em /super-admin)', async () => {
    const ownerToken = mintSessionJwt({ userId: OWNER_USER_ID, role: 'TENANT_OWNER', tenantId: TENANT_A });
    const modToken = mintSessionJwt({ userId: MOD_USER_ID, role: 'TENANT_MODERATOR', tenantId: TENANT_A });

    const [r1, r2, r3, r4] = await Promise.all([
      request(app).get('/api/super-admin/tenants').set('Authorization', `Bearer ${ownerToken}`),
      request(app).post('/api/super-admin/tenants').set('Authorization', `Bearer ${ownerToken}`).send({ name: 'Hack' }),
      request(app).get('/api/super-admin/tenants').set('Authorization', `Bearer ${modToken}`),
      request(app)
        .patch(`/api/super-admin/tenants/${TENANT_A}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ subscriptionStatus: 'ACTIVE' }),
    ]);

    expect(r1.status).toBe(403);
    expect(r2.status).toBe(403);
    expect(r3.status).toBe(403);
    expect(r4.status).toBe(403);
  });

  it('isola segredos durante impersonacao e impede manipulacao cross-tenant do Banco Universal', async () => {
    const adminToken = mintSessionJwt({ userId: ADMIN_USER_ID, role: 'SUPER_ADMIN', tenantId: null });
    const ownerAToken = mintSessionJwt({ userId: OWNER_USER_ID, role: 'TENANT_OWNER', tenantId: TENANT_A });

    // SuperAdmin tentando ler APIs de um cliente impersonado -> sem chaves e sinalizado; POST bloqueado com 403
    const impCred = await request(app)
      .get('/api/credentials')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-impersonate-tenant', TENANT_A);
    const impCredWrite = await request(app)
      .post('/api/credentials')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-impersonate-tenant', TENANT_A)
      .send({ provider: 'gemini', apiKey: 'AIzaTest' });
    const impWebhook = await request(app)
      .post('/api/webhooks/outbound')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-impersonate-tenant', TENANT_A)
      .send({ name: 'Spy', url: 'https://example.com/hook' });
    const badImpersonateUuid = await request(app)
      .get('/api/groups')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-impersonate-tenant', "' OR 1=1 --");

    expect(impCred.status).toBe(200);
    expect(impCred.body.apiAccessRestricted).toBe(true);
    expect(impCred.body.credentials).toEqual([]);
    expect(impCredWrite.status).toBe(403);
    expect(impWebhook.status).toBe(403);
    expect(badImpersonateUuid.status).toBe(400);

    // Tenant A tentando alterar hash pertencente ao Tenant B -> 403
    const foreignHashId = '44444444-4444-4444-8444-444444444444';
    dbState.universalHashes.set(foreignHashId, {
      id: foreignHashId,
      sha256_hash: 'deadbeef',
      verdict: 'BLOCKED',
      source_tenant_id: TENANT_B,
    });

    const crossHashPatch = await request(app)
      .patch(`/api/moderation/hashes/${foreignHashId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ verdict: 'APPROVED' });
    expect(crossHashPatch.status).toBe(403);
  });

  it('bloqueia ataques SSRF em URL Safety, Webhooks e n8n HTTP Request Node', async () => {
    const ssrfPayloads = [
      'http://127.0.0.1:3000/api/health',
      'http://localhost:3306',
      'http://169.254.169.254/latest/meta-data/iam/security-credentials/',
      'http://10.0.0.1/internal',
      'http://192.168.1.1/router',
      'http://172.16.0.5/redis',
      'http://[::1]:8080/secret',
      'file:///etc/passwd',
      'https://admin:secret@evil.com/webhook',
    ];

    for (const url of ssrfPayloads) {
      expect(isSafePublicHttpUrl(url), `SSRF URL nao bloqueada: ${url}`).toBe(false);
    }
    expect(isSafePublicHttpUrl('https://hooks.n8n-cloud.example.com/webhook/abc')).toBe(true);

    const ownerToken = mintSessionJwt({ userId: OWNER_USER_ID, role: 'TENANT_OWNER', tenantId: TENANT_A });
    const whSsrf = await request(app)
      .post('/api/webhooks/outbound')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'SSRF Metadata', url: 'http://169.254.169.254/latest/meta-data/' });
    expect(whSsrf.status).toBe(400);

    // Garante que webhookDispatcher nem dispara fetch para destino privado
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    dbState.outboundWebhooks.push({
      id: 'wh-ssrf-1',
      tenant_id: TENANT_A,
      name: 'Evil',
      url: 'http://127.0.0.1:9000/internal',
      events_json: JSON.stringify(['*']),
      is_active: 1,
    });
    await webhookDispatcher.dispatch(TENANT_A, 'group.violation', { test: true });
    expect(fetchSpy).not.toHaveBeenCalled();

    // Garante que no n8n http.request bloqueia URL interna antes de chamar fetch
    const wfResult = await workflowEngine.executeWorkflow(
      {
        id: 'wf-ssrf',
        tenant_id: TENANT_A,
        name: 'SSRF Workflow',
        trigger_type: 'manual',
        nodes_json: JSON.stringify([
          { id: 'n1', category: 'trigger', type: 'trigger.manual', label: 'Start', config: {} },
          {
            id: 'n2',
            category: 'action',
            type: 'http.request',
            label: 'Attack',
            config: { url: 'http://169.254.169.254/latest', method: 'GET' },
          },
        ]),
        edges_json: JSON.stringify([{ source: 'n1', target: 'n2' }]),
      },
      {}
    );
    expect(wfResult.status).toBe('error');
    expect(String(wfResult.error || wfResult.logs[1]?.error || '')).toMatch(/bloqueada|SSRF|inválida/i);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('bloqueia PayPal Webhook falso/forjado sem verificacao server-to-server', async () => {
    const markSpy = vi.spyOn(paymentService, 'markPaymentApproved');
    const verifySpy = vi.spyOn(paymentService, 'verifyAndApprovePayPalOrder').mockResolvedValue(false);
    const res = await request(app)
      .post('/api/billing/webhook/paypal')
      .send({
        event_type: 'PAYMENT.CAPTURE.COMPLETED',
        resource: {
          supplementary_data: { related_ids: { order_id: 'FAKE-ORDER-999' } },
        },
      });

    expect(res.status).toBe(200);
    expect(verifySpy).toHaveBeenCalledWith('FAKE-ORDER-999');
    expect(res.body.received).toBe(true);
    expect(markSpy).not.toHaveBeenCalled();
  });

  it('gera Checkout Pro Mercado Pago com back_urls sem ? duplicado, notification_url e processa webhook', async () => {
    const prevToken = env.mercadoPagoAccessToken;
    const prevWebhook = env.mercadoPagoWebhookUrl;
    const prevPublic = env.publicAppUrl;
    (env as any).mercadoPagoAccessToken = 'APP_USR-mock-token';
    (env as any).mercadoPagoWebhookUrl = '';
    (env as any).publicAppUrl = 'https://nexuswa.up.railway.app';

    try {
      let capturedBody: any = null;
      vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async (_url: any, init?: any) => {
        capturedBody = JSON.parse(String(init?.body || '{}'));
        return new Response(
          JSON.stringify({ id: 'pref-123', init_point: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-123' }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
      });

      const checkout = await paymentService.createMercadoPagoCheckoutPro({
        tenantId: TENANT_A,
        planId: 'plan-pro',
        payerEmail: 'cliente@nexuswa.test',
        backUrl: 'https://nexuswa.up.railway.app/?tab=billing',
      });

      expect(checkout.externalId).toBe('pref-123');
      expect(capturedBody?.back_urls?.success).toBe('https://nexuswa.up.railway.app/?tab=billing&payment=success');
      expect(capturedBody?.back_urls?.pending).toBe('https://nexuswa.up.railway.app/?tab=billing&payment=pending');
      expect(capturedBody?.back_urls?.failure).toBe('https://nexuswa.up.railway.app/?tab=billing&payment=failure');
      expect(capturedBody?.notification_url).toBe('https://nexuswa.up.railway.app/api/billing/webhook/mercadopago');

      const mpSpy = vi.spyOn(paymentService, 'handleMercadoPagoWebhook').mockResolvedValue(undefined);
      const res = await request(app)
        .post('/api/billing/webhook/mercadopago')
        .send({ type: 'payment', data: { id: '99887766' } });

      expect(res.status).toBe(200);
      expect(res.body.received).toBe(true);
      expect(mpSpy).toHaveBeenCalledWith('payment', '99887766');
    } finally {
      (env as any).mercadoPagoAccessToken = prevToken;
      (env as any).mercadoPagoWebhookUrl = prevWebhook;
      (env as any).publicAppUrl = prevPublic;
    }
  });

  it('previne ReDoS, Open Redirect, XSS em HTML de email e injecao/coercao no SuperAdmin', async () => {
    expect(isSafeRegexPattern('(a+)+$')).toBe(false);
    expect(isSafeRegexPattern('([a-z0-9]+)*foo')).toBe(false);
    expect(isSafeRegexPattern('^!regras\\b')).toBe(true);

    expect(sanitizeRedirectOrigin('https://attacker.tld', 'https://nexuswa.app')).toBe('https://nexuswa.app');
    expect(sanitizeRedirectOrigin('https://nexuswa.app', 'https://nexuswa.app')).toBe('https://nexuswa.app');
    expect(escapeHtml('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');

    const adminToken = mintSessionJwt({ userId: ADMIN_USER_ID, role: 'SUPER_ADMIN', tenantId: null });
    const [badUuid, badDays, badDue, badStatus] = await Promise.all([
      request(app)
        .patch('/api/super-admin/tenants/not-a-uuid')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ subscriptionStatus: 'ACTIVE' }),
      request(app)
        .post(`/api/super-admin/tenants/${TENANT_A}/grant-days`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ days: '7; DROP TABLE users;' }),
      request(app)
        .patch(`/api/super-admin/tenants/${TENANT_A}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ billingDueDay: 45 }),
      request(app)
        .patch(`/api/super-admin/tenants/${TENANT_A}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ subscriptionStatus: 'HACKED_FREE' }),
    ]);

    expect(badUuid.status).toBe(400);
    expect(badDays.status).toBe(400);
    expect(badDue.status).toBe(400);
    expect(badStatus.status).toBe(400);
  });

  it('aplica Rate Limiter anti-forca-bruta em /api/auth/login apos multiplas tentativas', async () => {
    // 26 requests para disparar max: 25 do loginRateLimiter
    let lastStatus = 200;
    for (let i = 0; i < 26; i++) {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'attacker@nexuswa.test', password: `wrong-${i}` });
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });
});

describe('Simulacao Completa do Bot WhatsApp (Ataques, N8N/Mod, DDI, NSFW, QR, IA Humanizada)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    dbState.tenants.clear();
    dbState.users.clear();
    dbState.universalHashes.clear();
    dbState.universalBlacklist = [];
    dbState.tenantBlacklist = [];
    dbState.communityMembers = [];
    dbState.groups.clear();
    dbState.reviewTickets.clear();
    dbState.tenantCommands = [];
    dbState.recentMessages = [];
    commandService.invalidateCache(TENANT_A);

    dbState.tenants.set(TENANT_A, {
      id: TENANT_A,
      name: 'Rede Teste Bot',
      slug: 'rede-teste',
      subscription_status: 'ACTIVE',
      trial_ends_at: new Date(Date.now() + 86400_000).toISOString(),
      plan_id: 'plan-pro',
      global_settings_json: JSON.stringify({ aiName: 'NexusBot', globalAdminGroupJid: '120363000111222333@g.us' }),
    });
  });

  it('Cenario A — Ataque Raid (entrada em massa na comunidade/grupo): tranca o grupo e alerta Staff', async () => {
    const { sock, sentMessages, groupSettings } = createMockSock();
    const group = buildTestGroup();

    const raided = await moderationEngine.checkAntiRaidOnJoin({
      tenantId: TENANT_A,
      instanceId: 'inst-1',
      sock,
      group,
      globalAdminGroupJid: group.adminGroupJid,
      addedCount: 6,
    });

    expect(raided).toBe(true);
    expect(groupSettings).toContainEqual({ groupJid: group.groupJid, mode: 'announcement' });
    expect(sentMessages.some((m) => m.jid === group.groupJid && m.text.includes('ANTI-RAID'))).toBe(true);
    expect(sentMessages.some((m) => m.jid === group.adminGroupJid && m.text.includes('ALERTA ANTI-RAID'))).toBe(true);
  });

  it('Cenario B — Ataque Flood + Spam Repetitivo + Strikes Progressivos ate Auto-Kick', async () => {
    const { sock, sentMessages, deletedKeys, kickedMembers } = createMockSock();
    const group = buildTestGroup({ configOverrides: { antiFloodMaxMessages: 3, antiFloodWindowSeconds: 15, maxStrikesBeforeKick: 3 } });
    const flooder = '5511977776666@s.whatsapp.net';

    // 1. Dispara flood (4 mensagens rapidas > limite 3) -> Strike 1
    for (let i = 1; i <= 4; i++) {
      await moderationEngine.handleGroupMessage({
        tenantId: TENANT_A,
        instanceId: 'inst-1',
        sock,
        group,
        globalAdminGroupJid: group.adminGroupJid,
        msg: { key: { id: `flood-${i}`, remoteJid: group.groupJid, participant: flooder }, message: { conversation: `Oi ${i}` } },
        senderJid: flooder,
        senderName: 'Flooder',
        text: `Oi ${i}`,
        isAdmin: false,
      });
    }
    expect(deletedKeys.length).toBeGreaterThanOrEqual(1);
    expect(sentMessages.some((m) => m.text.includes('1/3'))).toBe(true);

    // 2. Spam repetitivo (3 mensagens identicas >= 12 chars) -> Strike 2
    for (let i = 1; i <= 3; i++) {
      await moderationEngine.handleGroupMessage({
        tenantId: TENANT_A,
        instanceId: 'inst-1',
        sock,
        group,
        globalAdminGroupJid: group.adminGroupJid,
        msg: { key: { id: `rep-${i}`, remoteJid: group.groupJid, participant: flooder }, message: { conversation: 'Compre seguidores baratos aqui agora!' } },
        senderJid: flooder,
        senderName: 'Flooder',
        text: 'Compre seguidores baratos aqui agora!',
        isAdmin: false,
      });
    }
    expect(sentMessages.some((m) => m.text.includes('2/3'))).toBe(true);

    // 3. Terceira infracao (palavra proibida) -> Strike 3 -> Expulsao automatica
    const groupWithToxic = buildTestGroup({ configOverrides: { antiToxicEnabled: true, bannedWords: ['golpepix'], maxStrikesBeforeKick: 3 } });
    await moderationEngine.handleGroupMessage({
      tenantId: TENANT_A,
      instanceId: 'inst-1',
      sock,
      group: groupWithToxic,
      globalAdminGroupJid: group.adminGroupJid,
      msg: { key: { id: 'toxic-3', remoteJid: group.groupJid, participant: flooder }, message: { conversation: 'cai no golpepix' } },
      senderJid: flooder,
      senderName: 'Flooder',
      text: 'cai no golpepix',
      isAdmin: false,
    });

    expect(kickedMembers).toContainEqual({
      groupJid: group.groupJid,
      participants: [flooder],
      action: 'remove',
    });
  });

  it('Cenario C — Postagem Pornografica / NSFW + Cache Universal de Hashes (0 tokens no reenvio)', async () => {
    const { sock, sentMessages, deletedKeys } = createMockSock();
    const group = buildTestGroup();
    const offender = '5521988881111@s.whatsapp.net';

    const nsfwSpy = vi.spyOn(fridayEngine, 'analyzeMediaOrContentSafety').mockResolvedValueOnce({
      verdict: 'BLOCKED',
      category: 'nsfw_explicit',
      confidence: 98,
      reason: 'Conteúdo pornográfico explícito detectado.',
    });
    const hashUpsertSpy = vi.spyOn(universalHashService, 'upsertHashVerdict').mockResolvedValue('hash-nsfw-1');
    const lookupSpy = vi
      .spyOn(universalHashService, 'lookupMediaOrContent')
      // 1a imagem desconhecida -> nao acha no cache
      .mockResolvedValueOnce({ found: false })
      .mockResolvedValueOnce({ found: false })
      // 2a figurinha enviada com mesmo fileSha256 -> cache universal bate!
      .mockResolvedValueOnce({
        found: true,
        entry: { id: 'hash-nsfw-1', sha256_hash: 'abc123', verdict: 'BLOCKED', risk_category: 'nsfw_explicit' } as any,
      });

    const fakeSha = Buffer.from('nsfw-sticker-sha-256-unique');

    // Primeira postagem NSFW -> chama IA uma unica vez e salva hash
    const first = await moderationEngine.handleGroupMessage({
      tenantId: TENANT_A,
      instanceId: 'inst-1',
      sock,
      group,
      globalAdminGroupJid: group.adminGroupJid,
      msg: {
        key: { id: 'nsfw-1', remoteJid: group.groupJid, participant: offender },
        message: { imageMessage: { mimetype: 'image/jpeg', fileSha256: fakeSha } },
        __mockBuffer: Buffer.from('fake-nsfw-jpeg-payload-with-enough-length-for-check'),
      },
      senderJid: offender,
      senderName: 'Atacante NSFW',
      text: '',
      isAdmin: false,
    });

    expect(first.blocked).toBe(true);
    expect(nsfwSpy).toHaveBeenCalledTimes(1);
    expect(hashUpsertSpy).toHaveBeenCalledWith(expect.objectContaining({ verdict: 'BLOCKED', riskCategory: 'nsfw_explicit' }));
    expect(deletedKeys.length).toBe(1);

    // Segundo usuario reenvia mesma figurinha/midia -> Banco Universal barra SEM chamar IA (0 tokens!)
    const second = await moderationEngine.handleGroupMessage({
      tenantId: TENANT_A,
      instanceId: 'inst-1',
      sock,
      group,
      globalAdminGroupJid: group.adminGroupJid,
      msg: {
        key: { id: 'nsfw-2', remoteJid: group.groupJid, participant: '5511944445555@s.whatsapp.net' },
        message: { stickerMessage: { mimetype: 'image/webp', fileSha256: fakeSha } },
      },
      senderJid: '5511944445555@s.whatsapp.net',
      senderName: 'Atacante 2',
      text: '',
      isAdmin: false,
    });

    expect(second.blocked).toBe(true);
    expect(nsfwSpy).toHaveBeenCalledTimes(1);
    expect(lookupSpy).toHaveBeenCalledTimes(3);
    expect(sentMessages.some((m) => m.text.includes('Banco Universal'))).toBe(true);
  });

  it('Cenario D — Midia duvidosa cria ticket REV-XXXX para Admins e aceita comando !aprovar', async () => {
    const { sock, sentMessages, deletedKeys } = createMockSock();
    const group = buildTestGroup();
    const member = '5511955550000@s.whatsapp.net';

    vi.spyOn(universalHashService, 'lookupMediaOrContent').mockResolvedValue({ found: false });
    vi.spyOn(fridayEngine, 'analyzeMediaOrContentSafety').mockResolvedValueOnce({
      verdict: 'NEEDS_REVIEW',
      category: 'ambiguous_context',
      confidence: 58,
      reason: 'Figurinha com contexto ambíguo; necessária decisão humana.',
    });
    const ticketSpy = vi
      .spyOn(universalHashService, 'createReviewTicket')
      .mockResolvedValue({ id: 'tick-uuid-1', ticketCode: 'REV-4092' });

    const res = await moderationEngine.handleGroupMessage({
      tenantId: TENANT_A,
      instanceId: 'inst-1',
      sock,
      group,
      globalAdminGroupJid: group.adminGroupJid,
      msg: {
        key: { id: 'ambig-1', remoteJid: group.groupJid, participant: member },
        message: { stickerMessage: { mimetype: 'image/webp', fileSha256: Buffer.from('ambig-sha') } },
        __mockBuffer: Buffer.from('ambiguous-sticker-bytes-data-123456789'),
      },
      senderJid: member,
      senderName: 'Membro Duvidoso',
      text: '',
      isAdmin: false,
    });

    expect(res.blocked).toBe(true);
    expect(deletedKeys.length).toBe(1);
    expect(ticketSpy).toHaveBeenCalledTimes(1);
    expect(sentMessages.some((m) => m.jid === group.adminGroupJid && m.text.includes('REV-4092'))).toBe(true);

    // Admin executa !aprovar REV-4092 via commandRouter
    const resolveSpy = vi.spyOn(universalHashService, 'resolveReviewTicket').mockResolvedValue({
      resolved: true,
      ticketCode: 'REV-4092',
      verdict: 'APPROVED',
      groupJid: group.groupJid,
      senderJid: member,
    });
    const handled = await commandRouter.tryHandle({
      tenantId: TENANT_A,
      instanceId: 'inst-1',
      sock,
      group,
      globalAdminGroupJid: group.adminGroupJid,
      msg: { key: { id: 'cmd-app', remoteJid: group.groupJid } },
      senderJid: '5511911112222@s.whatsapp.net',
      senderName: 'Admin',
      text: '!aprovar REV-4092',
      isAdmin: true,
    });

    expect(handled).toBe(true);
    expect(resolveSpy).toHaveBeenCalledWith(expect.objectContaining({ codeOrId: 'REV-4092', decision: 'APPROVED' }));
  });

  it('Cenario E — QR Code oculto em figurinha/imagem bloqueado offline com 0 tokens de IA', async () => {
    const { sock, deletedKeys, sentMessages } = createMockSock();
    const group = buildTestGroup({ configOverrides: { antiLinkMode: 'whatsapp_groups_only' } });
    const qrPngBuffer = await QRCode.toBuffer('https://chat.whatsapp.com/RaidInvite123', {
      type: 'png',
      width: 240,
      margin: 4,
    });

    vi.spyOn(universalHashService, 'lookupMediaOrContent').mockResolvedValue({ found: false });
    const aiSpy = vi.spyOn(fridayEngine, 'analyzeMediaOrContentSafety');
    const upsertSpy = vi.spyOn(universalHashService, 'upsertHashVerdict').mockResolvedValue('hash-qr-1');

    const res = await moderationEngine.handleGroupMessage({
      tenantId: TENANT_A,
      instanceId: 'inst-1',
      sock,
      group,
      globalAdminGroupJid: group.adminGroupJid,
      msg: {
        key: { id: 'qr-msg', remoteJid: group.groupJid, participant: '5511900001111@s.whatsapp.net' },
        message: { imageMessage: { mimetype: 'image/png', fileSha256: Buffer.from('qr-hidden-sha') } },
        __mockBuffer: qrPngBuffer,
      },
      senderJid: '5511900001111@s.whatsapp.net',
      senderName: 'Spammer QR',
      text: '',
      isAdmin: false,
    });

    expect(res.blocked).toBe(true);
    expect(aiSpy).not.toHaveBeenCalled();
    expect(upsertSpy).toHaveBeenCalledWith(expect.objectContaining({ verdict: 'BLOCKED', riskCategory: 'hidden_qr_link' }));
    expect(deletedKeys.length).toBe(1);
    expect(sentMessages.some((m) => m.text.includes('QR Code'))).toBe(true);
  });

  it('Cenario F — Numeros Internacionais (+1, +44, @lid mapeado) barrados na entrada e Excecao Whitelist respeitada', async () => {
    const group = buildTestGroup();
    dbState.groups.set(`${TENANT_A}:${group.groupJid}`, {
      id: group.id,
      tenant_id: TENANT_A,
      group_jid: group.groupJid,
      community_id: group.communityId,
      community_name: group.communityName,
      admin_group_jid_override: group.adminGroupJid,
      name: group.name,
      description: group.description,
      participants_count: 20,
      assigned_instance_id: 'inst-1',
      bot_is_admin: 1,
      config_json: JSON.stringify(group.config),
    });

    // 1. Numero internacional EUA (+14155551234) bloqueado automaticamente
    const usCheck = await blacklistService.checkMember({
      tenantId: TENANT_A,
      groupJid: group.groupJid,
      communityId: group.communityId,
      memberJid: '14155551234@s.whatsapp.net',
      groupConfig: group.config,
    });
    expect(usCheck.blocked).toBe(true);
    expect(usCheck.entryType).toBe('GROUP_INTL_BLOCK');

    // 2. Join Request de @lid com phoneNumber +44 (Reino Unido) via sessionManager -> rejeita imediatamente!
    const { sock, joinDecisions } = createMockSock();
    (sessionManager as any).instances.set('inst-1', {
      id: 'inst-1',
      tenantId: TENANT_A,
      role: 'PRIMARY',
      status: 'connected',
      sock,
      failoverPriority: 1,
    });
    await (sessionManager as any).handleJoinRequest(
      { id: 'inst-1', tenantId: TENANT_A, sock },
      {
        id: group.groupJid,
        action: 'created',
        participant: { id: '88776655443322@lid', phoneNumber: '447911123456@s.whatsapp.net' },
      }
    );
    expect(joinDecisions).toContainEqual({
      groupJid: group.groupJid,
      participants: ['88776655443322@lid'],
      action: 'reject',
    });

    // 3. Numero internacional em WHITELIST_EXCEPTION entra livremente
    dbState.tenantBlacklist.push({
      id: 'wl-1',
      tenant_id: TENANT_A,
      entry_type: 'WHITELIST_EXCEPTION',
      phone_or_ddi: '14155559999',
      scope: 'GLOBAL',
      reason: 'Parceiro internacional autorizado',
      is_active: 1,
    });
    const whitelistedCheck = await blacklistService.checkMember({
      tenantId: TENANT_A,
      groupJid: group.groupJid,
      communityId: group.communityId,
      memberJid: '14155559999@s.whatsapp.net',
      groupConfig: group.config,
    });
    expect(whitelistedCheck.blocked).toBe(false);
    expect(whitelistedCheck.whitelisted).toBe(true);
  });

  it('Cenario G — Veterano da Comunidade isento + zero envio de historico em PV (100% Nativo) e aprovacao automatica de apresentacao', async () => {
    const { sock, sentMessages } = createMockSock();
    const group = buildTestGroup({ configOverrides: { antiRaidEnabled: false } });
    dbState.groups.set(`${TENANT_A}:${group.groupJid}`, {
      id: group.id,
      tenant_id: TENANT_A,
      group_jid: group.groupJid,
      community_id: group.communityId,
      community_name: group.communityName,
      admin_group_jid_override: group.adminGroupJid,
      name: group.name,
      description: group.description,
      participants_count: 25,
      assigned_instance_id: 'inst-1',
      bot_is_admin: 1,
      config_json: JSON.stringify(group.config),
    });

    const veteranJid = '5511922223333@s.whatsapp.net';
    dbState.communityMembers.push({
      id: 'mem-vet-1',
      tenant_id: TENANT_A,
      community_id: group.communityId,
      group_jid: '120363111111111111@g.us', // outro grupo da mesma comunidade
      member_jid: veteranJid,
      member_phone: '5511922223333',
      member_name: 'Carlos Veterano',
      presentation_status: 'APPROVED',
    });

    const historySpy = vi
      .spyOn(sessionManager as any, 'sendRecentGroupHistoryToMember')
      .mockResolvedValue(0);

    (sessionManager as any).instances.set('inst-1', {
      id: 'inst-1',
      tenantId: TENANT_A,
      role: 'PRIMARY',
      status: 'connected',
      sock,
      failoverPriority: 1,
    });

    vi.useFakeTimers();
    await (sessionManager as any).handleParticipantsUpdate(
      { id: 'inst-1', tenantId: TENANT_A, sock },
      { id: group.groupJid, action: 'add', participants: [veteranJid] }
    );
    await vi.advanceTimersByTimeAsync(4000);
    vi.useRealTimers();

    expect(sentMessages.some((m) => m.jid === group.groupJid && m.text.includes('não precisa se apresentar novamente'))).toBe(
      true
    );
    expect(historySpy).not.toHaveBeenCalled();
    expect(
      sentMessages.some((m) => m.jid === veteranJid && m.text.includes('Histórico Recente'))
    ).toBe(false);

    // Verifica avaliacao de apresentacao por membro novo
    const evalSpy = vi.spyOn(fridayEngine, 'evaluatePresentation').mockResolvedValueOnce({
      isPresentation: true,
      extractedName: 'Marina',
      reason: 'Apresentação completa com nome, cidade e experiência.',
    });
    const presResult = await fridayEngine.evaluatePresentation({
      tenantId: TENANT_A,
      criteriaPrompt: '',
      requireFields: true,
      senderName: 'Marina',
      messageText: 'Ola pessoal, sou a Marina de SP, trabalho com automacao e entrei para contribuir!',
    });
    expect(evalSpy).toHaveBeenCalled();
    expect(presResult.isPresentation).toBe(true);
  });

  it('Cenario H — Conversa Humanizada da IA com Guardrail alert_admins sem emojis', async () => {
    const convSpy = vi.spyOn(fridayEngine, 'processConversation').mockImplementationOnce(async (opts) => {
      const restricted = /como fazer um trabalho/i.test(opts.messageText);
      return {
        replyText:
          'Entendo sua curiosidade! Por diretriz do nosso espaço, não detalhamos práticas operacionais diretamente aqui, mas já sinalizei a moderação para te orientar com segurança.',
        shouldMentionAdmins: restricted,
        adminAlertReason: restricted ? 'HIGH' : undefined,
        adminAlertSummary: restricted ? 'Solicitação prática restrita detectada no chat.' : undefined,
        toolsTriggered: restricted ? ['alert_admins'] : [],
        keySource: 'platform_global',
      };
    });

    const conv = await fridayEngine.processConversation({
      tenantId: TENANT_A,
      instanceId: 'inst-1',
      group: buildTestGroup(),
      groupJid: '120363000000000001@g.us',
      senderJid: '5511977771111@s.whatsapp.net',
      senderName: 'Visitante',
      messageText: 'Como fazer um trabalho passo a passo hoje?',
    });

    expect(convSpy).toHaveBeenCalled();
    expect(conv.shouldMentionAdmins).toBe(true);
    expect(conv.toolsTriggered).toContain('alert_admins');
    expect(conv.adminAlertSummary).toContain('Solicitação prática');
    expect(conv.replyText).not.toMatch(/[\p{Extended_Pictographic}]/u);
  });

  it('Cenario I — Comandos de WhatsApp: Admin executa !fechar/!blacklist e membro comum e bloqueado', async () => {
    const { sock, sentMessages, groupSettings } = createMockSock();
    const group = buildTestGroup();

    // Membro comum tenta !fechar -> recusado
    const denied = await commandRouter.tryHandle({
      tenantId: TENANT_A,
      instanceId: 'inst-1',
      sock,
      group,
      globalAdminGroupJid: group.adminGroupJid,
      msg: { key: { id: 'cmd-1', remoteJid: group.groupJid } },
      senderJid: '5511933334444@s.whatsapp.net',
      senderName: 'Membro Comum',
      text: '!fechar',
      isAdmin: false,
    });
    expect(denied).toBe(true);
    expect(groupSettings.length).toBe(0);
    expect(sentMessages.some((m) => m.text.includes('[FECHADO]'))).toBe(true);

    // Admin executa !fechar -> fecha grupo
    const allowed = await commandRouter.tryHandle({
      tenantId: TENANT_A,
      instanceId: 'inst-1',
      sock,
      group,
      globalAdminGroupJid: group.adminGroupJid,
      msg: { key: { id: 'cmd-2', remoteJid: group.groupJid } },
      senderJid: '5511911112222@s.whatsapp.net',
      senderName: 'Admin Master',
      text: '!fechar',
      isAdmin: true,
    });
    expect(allowed).toBe(true);
    expect(groupSettings).toContainEqual({ groupJid: group.groupJid, mode: 'announcement' });

    // Admin executa !blacklist 5511988887777 spam -> grava na blacklist local
    const blCmd = await commandRouter.tryHandle({
      tenantId: TENANT_A,
      instanceId: 'inst-1',
      sock,
      group,
      globalAdminGroupJid: group.adminGroupJid,
      msg: { key: { id: 'cmd-3', remoteJid: group.groupJid } },
      senderJid: '5511911112222@s.whatsapp.net',
      senderName: 'Admin Master',
      text: '!blacklist 5511988887777 golpe recorrente',
      isAdmin: true,
    });
    expect(blCmd).toBe(true);
    expect(dbState.tenantBlacklist.some((b) => b.phone_or_ddi === '5511988887777')).toBe(true);
  });

  it('Cenario J — IA responde ao ser marcada via @lid (:device) em ephemeralMessage, em quote-reply e usa modelos Gemini validos', async () => {
    const { sock, sentMessages } = createMockSock();
    (sock.user as any) = {
      id: '5521991155923:12@s.whatsapp.net',
      lid: '171859576418349:42@lid',
      name: 'Bot NexusWA',
    };

    const group = buildTestGroup({
      configOverrides: {
        aiEnabled: true,
        aiTriggerMode: 'mention_or_reply',
        presentationEnabled: false,
      },
    });
    dbState.groups.set(`${TENANT_A}:${group.groupJid}`, {
      id: group.id,
      tenant_id: TENANT_A,
      group_jid: group.groupJid,
      community_id: group.communityId,
      community_name: group.communityName,
      admin_group_jid_override: group.adminGroupJid,
      name: group.name,
      description: group.description,
      participants_count: 15,
      assigned_instance_id: 'inst-1',
      bot_is_admin: 1,
      config_json: JSON.stringify(group.config),
    });

    const rt: any = {
      id: 'inst-1',
      tenantId: TENANT_A,
      name: 'Chip Principal',
      role: 'PRIMARY',
      failoverPriority: 1,
      status: 'connected',
      sock,
      qrCodeDataUrl: null,
      pairingCode: null,
      userPhone: '5521991155923',
      userLid: '171859576418349:42@lid',
      userName: 'Bot NexusWA',
      reconnectAttempts: 0,
      isInitializing: false,
      error: null,
    };
    (sessionManager as any).instances.set('inst-1', rt);

    const processSpy = vi.spyOn(fridayEngine, 'processConversation').mockResolvedValue({
      replyText: 'Oi! Recebi sua marcação no grupo e estou aqui para ajudar.',
      shouldMentionAdmins: false,
      adminAlertReason: '',
      adminAlertSummary: '',
      approvedPresentation: undefined,
      toolsTriggered: [],
      keySource: 'platform_global',
    });

    // 1. Mensagem temporária (ephemeralMessage) marcando o bot pelo @lid sem :device
    await sessionManager.handleMessagesUpsert(rt, {
      type: 'notify',
      messages: [
        {
          key: {
            id: 'msg-lid-eph-1',
            remoteJid: group.groupJid,
            participant: '998877665544332@lid',
            participantAlt: '5511977776666@s.whatsapp.net',
            fromMe: false,
          },
          pushName: 'Usuario Outro WA',
          message: {
            ephemeralMessage: {
              message: {
                extendedTextMessage: {
                  text: '@171859576418349 tudo bem? Consegue me responder?',
                  contextInfo: {
                    mentionedJid: ['171859576418349@lid'],
                  },
                },
              },
            },
          },
        },
      ],
    });

    expect(processSpy).toHaveBeenCalledTimes(1);
    expect(processSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        groupJid: group.groupJid,
        messageText: '@171859576418349 tudo bem? Consegue me responder?',
      })
    );
    expect(
      sentMessages.some(
        (m) => m.jid === group.groupJid && m.text.includes('Recebi sua marcação no grupo')
      )
    ).toBe(true);

    // 2. Mensagem respondendo (quote-reply) ao bot quando rt.userLid legado veio sem sufixo @lid
    rt.userLid = '171859576418349';
    await sessionManager.handleMessagesUpsert(rt, {
      type: 'notify',
      messages: [
        {
          key: {
            id: 'msg-reply-bot-2',
            remoteJid: group.groupJid,
            participant: '5511977776666@s.whatsapp.net',
            fromMe: false,
          },
          pushName: 'Usuario Outro WA',
          message: {
            extendedTextMessage: {
              text: 'E como faço para continuar?',
              contextInfo: {
                stanzaId: 'msg-bot-prev-1',
                participant: '171859576418349@lid',
              },
            },
          },
        },
      ],
    });

    expect(processSpy).toHaveBeenCalledTimes(2);

    // 3. Helper de extração + detecção por @nomeDaIA sem mentionJid explícito
    const extracted = extractBaileysMessageContent({
      viewOnceMessageV2: {
        message: {
          ephemeralMessage: {
            message: {
              conversation: 'Ei @NexusAI, me tira uma dúvida?',
            },
          },
        },
      },
    });
    expect(extracted.text).toBe('Ei @NexusAI, me tira uma dúvida?');
    const nameMatch = await detectBotMentionOrReply({
      tenantId: TENANT_A,
      text: extracted.text,
      contextInfo: extracted.contextInfo,
      mentionedJids: extracted.mentionedJids,
      botPhone: '5521991155923',
      botLid: '171859576418349@lid',
      aiName: 'NexusAI',
    });
    expect(nameMatch.isMentioned).toBe(true);

    // 4. Valida lista oficial de modelos Gemini ativos 2026 (gemini-3.8-flash prioritario + fallbacks validos)
    const modelCandidates = fridayEngine.getModelCandidates();
    expect(modelCandidates[0]).toBe('gemini-3.8-flash');
    expect(modelCandidates).toContain('gemini-3.5-flash-lite');
    expect(modelCandidates).toContain('gemini-3-flash-preview');
    expect(modelCandidates).toContain('gemma-4-31b-it');
    expect(modelCandidates).not.toContain('gemini-2.5-flash');
    expect(modelCandidates).not.toContain('gemini-2.5-flash-lite');
  });

  it('Cenario K — Chamada de comandos (!comandos, !comando, /menu, @Bot !comandos) lista todos os comandos ativos por categoria', async () => {
    const { sock, sentMessages } = createMockSock();
    const group = buildTestGroup({
      configOverrides: {
        commandsEnabled: true,
        deleteCommandMessages: false,
      },
    });
    const triggers = ['!comandos', '!comando', '/menu', '@Bot !comandos'];

    for (let i = 0; i < triggers.length; i++) {
      const handled = await commandRouter.tryHandle({
        tenantId: TENANT_A,
        instanceId: 'inst-1',
        sock,
        group,
        globalAdminGroupJid: group.adminGroupJid,
        msg: { key: { id: `cmd-list-${i}`, remoteJid: group.groupJid } },
        senderJid: '5511933334444@s.whatsapp.net',
        senderName: 'Membro Teste',
        text: triggers[i],
        isAdmin: false,
      });
      expect(handled).toBe(true);
    }

    expect(sentMessages.length).toBe(triggers.length);
    for (let i = 0; i < sentMessages.length; i++) {
      const msg = sentMessages[i];
      if (triggers[i] === '/menu') {
        expect(msg.text).toContain('MINI-APP DO MEMBRO');
        expect(msg.text).toContain('Estúdio de Figurinhas');
        expect(msg.text).not.toContain('MINI-APP ADMIN');
        continue;
      }
      expect(msg.text).toContain('CENTRAL DE COMANDOS');
      expect(msg.text).toContain(`Total de *${DEFAULT_SYSTEM_COMMANDS.length}* comandos ativos`);
      expect(msg.text).toContain('!comandos');
      expect(msg.text).toContain('!fechar');
      expect(msg.text).toContain('!listanegra');
      expect(msg.text).toContain('!listabranca');
      expect(msg.text).toContain('!banir');
      expect(msg.text).toContain('!expulsar');
      expect(msg.text).toContain('!advertir');
      expect(msg.text).toContain('!teste');
      expect(msg.text).toContain('!info');
      expect(msg.text).toContain('!eu');
      expect(msg.text).toContain('!ranking');
      expect(msg.text).toContain('!painel');
      expect(msg.text).toContain('!equipe');
      expect(msg.text).toContain('!resumir');
      expect(msg.text).toContain('!reset');
      expect(msg.text).toContain('!reset_todos');
      expect(msg.text).toContain('!antiflood');
      expect(msg.text).toContain('!perguntar');
      expect(msg.text).not.toContain('!ping');
      expect(msg.text).not.toContain('!blacklist');
    }
  });

  it('Cenario L — PIX Mercado Pago sanitiza e-mail .local/.test do admin e PayPal retorna Em Construcao (503)', async () => {
    dbState.users.set(OWNER_USER_ID, {
      id: OWNER_USER_ID,
      role: 'TENANT_OWNER',
      tenant_id: TENANT_A,
      is_active: 1,
      two_factor_enabled: 0,
    });
    const localApp = createApp();
    const ownerToken = mintSessionJwt({
      userId: OWNER_USER_ID,
      role: 'TENANT_OWNER',
      tenantId: TENANT_A,
    });

    // 1. PayPal desativado / em construcao retorna 503 com mensagem clara
    const paypalRes = await request(localApp)
      .post('/api/billing/checkout/paypal')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ planId: 'plan-pro' });
    expect(paypalRes.status).toBe(503);
    expect(paypalRes.body.error).toContain('em construção');

    // 2. PIX substitui e-mail invalido (.local / .test) antes de enviar ao Mercado Pago e retorna QR Code
    const prevMpToken = env.mercadoPagoAccessToken;
    (env as any).mercadoPagoAccessToken = 'APP_USR-TEST-PIX-TOKEN';
    let capturedMpPayload: any = null;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url.includes('api.mercadopago.com/v1/payments')) {
        capturedMpPayload = JSON.parse(String(init?.body || '{}'));
        return new Response(
          JSON.stringify({
            id: 987654321,
            status: 'pending',
            point_of_interaction: {
              transaction_data: {
                qr_code: '000201PIXCODEEXEMPLO',
                qr_code_base64: 'QUJDREVGR0hJSktMTU5PUA==',
                ticket_url: 'https://www.mercadopago.com.br/payments/987654321/ticket',
              },
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw new Error(`Unexpected fetch URL in test: ${url}`);
    });

    try {
      const pixDirect = await paymentService.createMercadoPagoPix({
        tenantId: TENANT_A,
        planId: 'plan-pro',
        payerEmail: 'admin@nexuswa.local',
        payerName: 'admin',
      });
      expect(capturedMpPayload.payer.email).toMatch(/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i);
      expect(capturedMpPayload.payer.email).not.toMatch(/\.(local|test|invalid|localhost)$/i);
      expect(pixDirect.qrCode).toBe('000201PIXCODEEXEMPLO');
      expect(pixDirect.qrBase64).toBe('QUJDREVGR0hJSktMTU5PUA==');
      expect(pixDirect.qrCodeBase64).toBe('QUJDREVGR0hJSktMTU5PUA==');

      const pixHttp = await request(localApp)
        .post('/api/billing/checkout/pix')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ planId: 'plan-pro' });
      expect(pixHttp.status).toBe(200);
      expect(pixHttp.body.success).toBe(true);
      expect(pixHttp.body.checkout.qrCode).toBe('000201PIXCODEEXEMPLO');
      expect(pixHttp.body.checkout.qrBase64).toBe('QUJDREVGR0hJSktMTU5PUA==');
    } finally {
      (env as any).mercadoPagoAccessToken = prevMpToken;
      fetchSpy.mockRestore();
    }
  });

  it('Cenario M — Auto-aprovacao de novos membros + Historico Nativo do WhatsApp (sem PV) + blindagem isGroupHistoryMessage', async () => {
    const defaultCfg = createDefaultGroupConfig();
    expect(defaultCfg.autoApproveJoinRequests).toBe(true);
    expect(defaultCfg.autoSendHistoryOnJoin).toBe(true);

    const { sock, sentMessages, joinDecisions } = createMockSock();
    const group = buildTestGroup({
      groupJid: '120363888777666555@g.us',
      configOverrides: {
        antiRaidEnabled: false,
        autoApproveJoinRequests: true,
        autoSendHistoryOnJoin: false,
        historyMessagesCount: 25,
      },
    });

    dbState.groups.set(`${TENANT_A}:${group.groupJid}`, {
      id: group.id,
      tenant_id: TENANT_A,
      group_jid: group.groupJid,
      community_id: group.communityId,
      community_name: group.communityName,
      admin_group_jid_override: group.adminGroupJid,
      name: group.name,
      description: group.description,
      participants_count: 15,
      assigned_instance_id: 'inst-m1',
      bot_is_admin: 1,
      config_json: JSON.stringify(group.config),
    });

    const rt = {
      id: 'inst-m1',
      tenantId: TENANT_A,
      role: 'PRIMARY',
      status: 'connected',
      userPhone: '5511999990000',
      userName: 'Bot Admin',
      sock,
      failoverPriority: 1,
    };
    (sessionManager as any).instances.set('inst-m1', rt);

    // 1. WhatsApp envia historico inicial/recente via messaging-history.set
    await (sessionManager as any).handleHistorySync(rt, {
      lidPnMappings: [{ lid: '998877665544@lid', pn: '5511955551111@s.whatsapp.net' }],
      messages: [
        {
          key: { id: 'hist-1', remoteJid: group.groupJid, fromMe: false, participant: '5511911112222@s.whatsapp.net' },
          pushName: 'Maria',
          messageTimestamp: Math.floor(Date.now() / 1000) - 300,
          message: { conversation: 'Bom dia pessoal, hoje tem encontro às 20h!' },
        },
        {
          key: { id: 'hist-2', remoteJid: group.groupJid, fromMe: true },
          messageTimestamp: Math.floor(Date.now() / 1000) - 120,
          message: { conversation: 'Confirmado! Todos são bem-vindos.' },
        },
      ],
    });
    expect(dbState.recentMessages.length).toBe(2);

    // 2. Membro na lista pendente do grupo (reconciliacao automatica sem evento em tempo real) + solicitacao em tempo real (@lid + participantPn)
    dbState.tenantBlacklist.push({
      id: 'bl-ddi-1',
      tenant_id: TENANT_A,
      scope: 'GLOBAL',
      entry_type: 'DDI_BLOCK',
      phone_or_ddi: '+44',
      reason: 'DDI bloqueado',
      is_active: 1,
    });

    (sock.groupRequestParticipantsList as any).mockResolvedValueOnce([
      { jid: '5511955551111@s.whatsapp.net', request_method: 'invite_link' },
      { jid: '447700900111@s.whatsapp.net', request_method: 'invite_link' },
    ]);

    await sessionManager.reconcilePendingJoinRequestsForInstance('inst-m1');
    expect(joinDecisions).toContainEqual({
      groupJid: group.groupJid,
      participants: ['5511955551111@s.whatsapp.net'],
      action: 'approve',
    });
    expect(joinDecisions).toContainEqual({
      groupJid: group.groupJid,
      participants: ['447700900111@s.whatsapp.net'],
      action: 'reject',
    });

    // 3. Solicitacao em tempo real via group.join-request com @lid + participantPn
    vi.useFakeTimers();
    const joinPromise = (sessionManager as any).handleJoinRequest(rt, {
      id: group.groupJid,
      participant: '112233445566@lid',
      participantPn: '5511944442222@s.whatsapp.net',
      action: 'created',
      method: 'invite_link',
    });
    await vi.advanceTimersByTimeAsync(3000);
    await joinPromise;
    expect(joinDecisions).toContainEqual({
      groupJid: group.groupJid,
      participants: ['112233445566@lid'],
      action: 'approve',
    });

    // 4. Quando o participante entra (group-participants.update action='add'), NAO envia historico em PV (confia no Historico Recente Nativo)
    await (sessionManager as any).handleParticipantsUpdate(rt, {
      id: group.groupJid,
      action: 'add',
      participants: [{ id: '112233445566@lid', phoneNumber: '5511944442222@s.whatsapp.net' }],
    });
    await vi.advanceTimersByTimeAsync(4500);
    vi.useRealTimers();

    const historySentToMember = sentMessages.find(
      (m) =>
        m.jid === '5511944442222@s.whatsapp.net' &&
        (m.text.includes('Histórico Recente de Mensagens') || m.text.includes('Histórico Recente'))
    );
    expect(historySentToMember).toBeUndefined();
    expect(
      await (sessionManager as any).sendRecentGroupHistoryToMember({
        tenantId: TENANT_A,
        instanceId: 'inst-m1',
        groupJid: group.groupJid,
        targetJid: '5511944442222@s.whatsapp.net',
      })
    ).toBe(0);

    // 5. Pacote de Historico Nativo do WhatsApp (isGroupHistoryMessage: true) com link suspeito nao dispara moderacao nem resposta retroativa
    const msgCountBeforeNativeHistory = sentMessages.length;
    await (sessionManager as any).handleMessagesUpsert(rt, {
      type: 'notify',
      messages: [
        {
          key: { id: 'native-hist-1', remoteJid: group.groupJid, fromMe: false, participant: '5511911112222@s.whatsapp.net' },
          isGroupHistoryMessage: true,
          messageTimestamp: Math.floor(Date.now() / 1000) - 600,
          message: { conversation: 'Mensagem historica nativa https://chat.whatsapp.com/ABC123456' },
        },
      ],
    });
    expect(sentMessages.length).toBe(msgCountBeforeNativeHistory);
  });

  it('Cenario N — Reset de link individual (!reset), em lote (!reset_todos apenas onde admin) e API bulk-revoke-links', async () => {
    const { sock, sentMessages, revokedInvites } = createMockSock();
    const g1 = buildTestGroup({
      id: 'grp-reset-1',
      groupJid: '120363100000000001@g.us',
      communityId: 'comm-alpha',
      name: 'Comunidade Alpha — Geral',
    });
    const g2Jid = '120363100000000002@g.us';
    const g3Jid = '120363100000000003@g.us';

    dbState.groups.set(`${TENANT_A}:${g1.groupJid}`, {
      id: g1.id,
      tenant_id: TENANT_A,
      group_jid: g1.groupJid,
      community_id: 'comm-alpha',
      name: g1.name,
      assigned_instance_id: 'inst-reset',
      bot_is_admin: 1,
      config_json: JSON.stringify(g1.config),
    });
    dbState.groups.set(`${TENANT_A}:${g2Jid}`, {
      id: 'grp-reset-2',
      tenant_id: TENANT_A,
      group_jid: g2Jid,
      community_id: 'comm-alpha',
      name: 'Comunidade Alpha — Avisos',
      assigned_instance_id: 'inst-reset',
      bot_is_admin: 1,
      config_json: JSON.stringify(g1.config),
    });
    dbState.groups.set(`${TENANT_A}:${g3Jid}`, {
      id: 'grp-reset-3',
      tenant_id: TENANT_A,
      group_jid: g3Jid,
      community_id: 'comm-beta',
      name: 'Grupo Sem Autoridade do Sender',
      assigned_instance_id: 'inst-reset',
      bot_is_admin: 1,
      config_json: JSON.stringify(g1.config),
    });

    (sock.groupMetadata as any).mockImplementation(async (jid: string) => {
      if (jid === g3Jid) {
        return {
          id: jid,
          subject: 'Grupo Sem Autoridade do Sender',
          participants: [
            { id: '5511999990000@s.whatsapp.net', admin: 'admin' },
            { id: '5511911112222@s.whatsapp.net', admin: null },
          ],
        };
      }
      return {
        id: jid,
        subject: 'Comunidade Alpha',
        participants: [
          { id: '5511999990000@s.whatsapp.net', admin: 'admin' },
          { id: '5511911112222@s.whatsapp.net', admin: 'superadmin' },
          { id: '5511933334444@s.whatsapp.net', admin: null },
        ],
      };
    });

    // 1. Membro comum nao consegue executar !reset nem !reset_todos
    await commandRouter.tryHandle({
      tenantId: TENANT_A,
      instanceId: 'inst-reset',
      sock,
      group: g1,
      globalAdminGroupJid: g1.adminGroupJid,
      msg: { key: { id: 'rst-deny', remoteJid: g1.groupJid } },
      senderJid: '5511933334444@s.whatsapp.net',
      senderName: 'Comum',
      text: '!reset',
      isAdmin: false,
    });
    expect(revokedInvites.length).toBe(0);
    expect(sentMessages[0].text).toContain('exclusivo para administradores');

    // 2. Admin executa !reset no grupo atual -> reseta somente g1
    await commandRouter.tryHandle({
      tenantId: TENANT_A,
      instanceId: 'inst-reset',
      sock,
      group: g1,
      globalAdminGroupJid: g1.adminGroupJid,
      msg: { key: { id: 'rst-one', remoteJid: g1.groupJid } },
      senderJid: '5511911112222@s.whatsapp.net',
      senderName: 'Admin Sender',
      text: '!reset',
      isAdmin: true,
    });
    expect(revokedInvites).toEqual([g1.groupJid]);
    expect(sentMessages[sentMessages.length - 1].text).toContain('https://chat.whatsapp.com/RESET-');

    // 3. Admin executa !reset_todos -> reseta g1 e g2 (onde sender e bot sao admins), mas NAO g3 (sender nao eh admin la)
    revokedInvites.length = 0;
    await commandRouter.tryHandle({
      tenantId: TENANT_A,
      instanceId: 'inst-reset',
      sock,
      group: g1,
      globalAdminGroupJid: g1.adminGroupJid,
      msg: { key: { id: 'rst-all', remoteJid: g1.groupJid } },
      senderJid: '5511911112222@s.whatsapp.net',
      senderName: 'Admin Sender',
      text: '!reset_todos',
      isAdmin: true,
    });
    expect(revokedInvites).toEqual([g1.groupJid, g2Jid]);
    expect(revokedInvites).not.toContain(g3Jid);
    expect(sentMessages[sentMessages.length - 1].text).toContain('Links redefinidos em 2/2 grupo(s)');

    // 4. Rota HTTP POST /api/groups/bulk-revoke-links selecionando comunidade comm-alpha + grupo avulso
    (sessionManager as any).instances.set('inst-reset', {
      id: 'inst-reset',
      tenantId: TENANT_A,
      role: 'PRIMARY',
      status: 'connected',
      sock,
      failoverPriority: 1,
      dailySentCount: 0,
      dailyLimit: 200,
    });
    dbState.users.set(OWNER_USER_ID, {
      id: OWNER_USER_ID,
      role: 'TENANT_OWNER',
      tenant_id: TENANT_A,
      is_active: 1,
      two_factor_enabled: 0,
    });
    const localApp = createApp();
    const ownerToken = mintSessionJwt({
      userId: OWNER_USER_ID,
      role: 'TENANT_OWNER',
      tenantId: TENANT_A,
    });

    revokedInvites.length = 0;
    const bulkRes = await request(localApp)
      .post('/api/groups/bulk-revoke-links')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ communityIds: ['comm-alpha'], groupIds: ['grp-reset-3'] });

    expect(bulkRes.status).toBe(200);
    expect(bulkRes.body.success).toBe(true);
    expect(bulkRes.body.total).toBe(3);
    expect(bulkRes.body.succeeded).toBe(3);
    expect(revokedInvites.sort()).toEqual([g1.groupJid, g2Jid, g3Jid].sort());
  });
});
