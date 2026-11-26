import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createDefaultGroupConfig } from '../BE/config/defaults.js';
import { SYSTEM_MODULES_CATALOG } from '../BE/services/systemModulesCatalog.js';
import type { GroupRecord } from '../BE/services/whatsapp/groupHelper.js';

const TENANT_ID = 'tenant-v6-1';
const USER_ID = 'user-v6-1';

function parseInsertPairs(sql: string, params: any[]): Record<string, any> | null {
  const m = sql.match(/INSERT\s+(?:IGNORE\s+)?INTO\s+\S+\s*\(([^)]+)\)\s*VALUES\s*\(([^)]+)\)/i);
  if (!m) return null;
  const cols = m[1].split(',').map((c) => c.trim().replace(/`/g, '').toLowerCase());
  const valsTokens = m[2].split(',').map((v) => v.trim());
  const row: Record<string, any> = {};
  let pIdx = 0;
  cols.forEach((col, i) => {
    const tok = (valsTokens[i] || '?').toUpperCase();
    if (tok === '?') {
      row[col] = params[pIdx++];
    } else if (tok === 'TRUE') {
      row[col] = 1;
    } else if (tok === 'FALSE') {
      row[col] = 0;
    } else if (/^-?\d+(\.\d+)?$/.test(tok)) {
      row[col] = Number(tok);
    } else if (tok === 'NULL') {
      row[col] = null;
    } else if (/^NOW\(/i.test(tok) || /^CURRENT_TIMESTAMP/i.test(tok)) {
      row[col] = new Date().toISOString();
    } else {
      row[col] = valsTokens[i].replace(/^['"]|['"]$/g, '');
    }
  });
  return row;
}

const mockEnv = vi.hoisted(() => ({
  sentMessages: [] as Array<{ to: string; text: string; mentions?: string[] }>,
  state: {
    tenants: new Map<string, any>(),
    plans: new Map<string, any>(),
    users: new Map<string, any>(),
    groups: new Map<string, any>(),
    commands: [] as any[],
    tombstones: [] as Array<{ tenant_id: string; command_key: string; deleted_at?: string }>,
    snapshots: [] as any[],
    autoResponses: [] as any[],
    notes: [] as any[],
    stickerCmds: [] as any[],
    mutes: [] as any[],
    wallets: new Map<string, any>(),
    inventories: [] as any[],
  },
}));

vi.mock('../BD/connection.js', () => {
  const handleQuery = async (sql: string, params: any[] = []): Promise<any[]> => {
    const clean = sql.replace(/\s+/g, ' ').trim();
    const upper = clean.toUpperCase();

    if (upper.startsWith('SELECT 1')) return [{ ok: 1 }];

    if (upper.includes('FROM TENANTS')) {
      const t = mockEnv.state.tenants.get(String(params[0]));
      if (!t) return [];
      if (upper.includes('GLOBAL_SETTINGS_JSON')) {
        return [{ ...t }];
      }
      return [t];
    }

    if (upper.includes('FROM PLANS')) {
      const p = mockEnv.state.plans.get(String(params[0]));
      return p ? [p] : [];
    }

    if (upper.includes('FROM USERS')) {
      const u = mockEnv.state.users.get(String(params[0]));
      return u ? [u] : [];
    }

    if (upper.includes('FROM TENANT_COMMAND_TOMBSTONES')) {
      const tid = String(params[0]);
      return mockEnv.state.tombstones.filter((t) => t.tenant_id === tid);
    }

    if (upper.includes('FROM TENANT_COMMANDS')) {
      if (upper.includes('WHERE ID = ? AND TENANT_ID = ?')) {
        const [id, tid] = params;
        return mockEnv.state.commands.filter((c) => c.id === id && c.tenant_id === tid);
      }
      if (upper.includes('COMMAND_KEY = ?')) {
        const [tid, key] = params;
        return mockEnv.state.commands.filter((c) => c.tenant_id === tid && c.command_key === key);
      }
      const tid = String(params[0]);
      let rows = mockEnv.state.commands.filter((c) => c.tenant_id === tid);
      if (upper.includes('IS_ENABLED = TRUE')) {
        rows = rows.filter((c) => Boolean(c.is_enabled));
      }
      return rows;
    }

    if (upper.includes('FROM WHATSAPP_GROUPS')) {
      const tid = String(params[0]);
      const all = Array.from(mockEnv.state.groups.values()).filter((g) => g.tenant_id === tid);
      if (upper.includes('COMMUNITY_ID = ?')) {
        return all.filter((g) => g.community_id === params[1]);
      }
      if (upper.includes('ID = ?') && params[1]) {
        return all.filter((g) => g.id === params[1] || g.group_jid === params[1]);
      }
      return all;
    }

    if (upper.includes('FROM GROUP_AUTO_RESPONSES')) {
      if (upper.includes('WHERE ID = ? AND TENANT_ID = ?')) {
        return mockEnv.state.autoResponses.filter((r) => r.id === params[0] && r.tenant_id === params[1]);
      }
      const tid = String(params[0]);
      const gjid = String(params[1] || '');
      let rows = mockEnv.state.autoResponses.filter(
        (r) => r.tenant_id === tid && (r.group_jid === gjid || r.group_jid === '*')
      );
      if (upper.includes('IS_ACTIVE = TRUE')) {
        rows = rows.filter((r) => r.is_active !== 0 && r.is_active !== false);
      }
      return rows;
    }

    if (upper.includes('FROM GROUP_NOTES')) {
      const tid = String(params[0]);
      const gjid = String(params[1]);
      if (upper.includes('TITLE_LOWER')) {
        return mockEnv.state.notes.filter(
          (n) => n.tenant_id === tid && n.group_jid === gjid && n.title_lower === String(params[2])
        );
      }
      return mockEnv.state.notes.filter((n) => n.tenant_id === tid && n.group_jid === gjid);
    }

    if (upper.includes('FROM GROUP_STICKER_COMMANDS')) {
      if (upper.includes('WHERE ID = ? AND TENANT_ID = ?')) {
        return mockEnv.state.stickerCmds.filter((s) => s.id === params[0] && s.tenant_id === params[1]);
      }
      return mockEnv.state.stickerCmds.filter(
        (s) => s.tenant_id === params[0] && (s.group_jid === params[1] || s.group_jid === '*')
      );
    }

    if (upper.includes('FROM GROUP_MUTES')) {
      return mockEnv.state.mutes.filter((m) => m.tenant_id === params[0] && m.group_jid === params[1]);
    }

    if (upper.includes('FROM GROUP_ECONOMY_USERS') || upper.includes('FROM ECONOMY_WALLETS')) {
      const key = `${params[0]}:${params[1]}:${params[2]}`;
      const w = mockEnv.state.wallets.get(key);
      return w ? [w] : [];
    }

    if (upper.includes('FROM ECONOMY_INVENTORIES')) {
      return mockEnv.state.inventories.filter(
        (i) => i.tenant_id === params[0] && i.group_jid === params[1] && i.member_jid === params[2]
      );
    }

    return [];
  };

  const handleExec = async (sql: string, params: any[] = []): Promise<any> => {
    const clean = sql.replace(/\s+/g, ' ').trim();
    const upper = clean.toUpperCase();

    if (upper.includes('INTO TENANT_COMMAND_TOMBSTONES')) {
      const tid = String(params[0]);
      const key = String(params[1]);
      if (!mockEnv.state.tombstones.some((t) => t.tenant_id === tid && t.command_key === key)) {
        mockEnv.state.tombstones.push({ tenant_id: tid, command_key: key });
      }
      return { affectedRows: 1 };
    }

    if (upper.includes('DELETE FROM TENANT_COMMAND_TOMBSTONES')) {
      const tid = String(params[0]);
      const keys = params.slice(1).map(String);
      if (keys.length === 0) {
        mockEnv.state.tombstones = mockEnv.state.tombstones.filter((t) => t.tenant_id !== tid);
      } else {
        mockEnv.state.tombstones = mockEnv.state.tombstones.filter(
          (t) => !(t.tenant_id === tid && keys.includes(t.command_key))
        );
      }
      return { affectedRows: 1 };
    }

    if (upper.includes('INTO TENANT_COMMANDS')) {
      const parsed = parseInsertPairs(clean, params);
      if (parsed) {
        const dup =
          upper.includes('INSERT IGNORE') &&
          mockEnv.state.commands.some(
            (c) => c.tenant_id === parsed.tenant_id && c.command_key === parsed.command_key
          );
        if (!dup) {
          mockEnv.state.commands.push({
            exec_count: 0,
            denied_count: 0,
            last_executed_at: null,
            ...parsed,
          });
        }
      }
      return { affectedRows: 1 };
    }

    if (upper.includes('UPDATE TENANT_COMMANDS')) {
      if (upper.includes('EXEC_COUNT = EXEC_COUNT + 1')) {
        const c = mockEnv.state.commands.find((x) => x.id === params[0] && x.tenant_id === params[1]);
        if (c) c.exec_count = Number(c.exec_count || 0) + 1;
        return { affectedRows: 1 };
      }
      if (upper.includes('DENIED_COUNT = DENIED_COUNT + 1')) {
        const c = mockEnv.state.commands.find((x) => x.id === params[0] && x.tenant_id === params[1]);
        if (c) c.denied_count = Number(c.denied_count || 0) + 1;
        return { affectedRows: 1 };
      }
      if (upper.includes('SET MODULE_KEY = ? WHERE ID = ?')) {
        const c = mockEnv.state.commands.find((x) => x.id === params[1] && x.tenant_id === params[2]);
        if (c) c.module_key = params[0];
        return { affectedRows: 1 };
      }
      if (upper.includes('SET PREFIX = ? WHERE TENANT_ID = ?')) {
        if (upper.includes('ID IN (')) {
          const prefix = params[0];
          const tid = params[1];
          const ids = new Set(params.slice(2).map(String));
          mockEnv.state.commands.forEach((c) => {
            if (c.tenant_id === tid && ids.has(c.id)) c.prefix = prefix;
          });
        } else {
          const [prefix, tid] = params;
          mockEnv.state.commands.forEach((c) => {
            if (c.tenant_id === tid) c.prefix = prefix;
          });
        }
        return { affectedRows: 1 };
      }
      if (upper.includes('SET IS_ENABLED = ? WHERE TENANT_ID = ? AND MODULE_KEY IN')) {
        const enabled = params[0];
        const tid = params[1];
        const mods = new Set(params.slice(2));
        mockEnv.state.commands.forEach((c) => {
          if (c.tenant_id === tid && mods.has(c.module_key)) c.is_enabled = enabled ? 1 : 0;
        });
        return { affectedRows: 1 };
      }
      if (upper.includes('SET IS_ENABLED = TRUE WHERE TENANT_ID = ? AND COMMAND_KEY IN')) {
        const tid = params[0];
        const keys = new Set(params.slice(1));
        mockEnv.state.commands.forEach((c) => {
          if (c.tenant_id === tid && keys.has(c.command_key)) c.is_enabled = 1;
        });
        return { affectedRows: 1 };
      }
      if (upper.includes('SET IS_ENABLED = ? WHERE TENANT_ID = ? AND ID IN')) {
        const enabled = params[0];
        const tid = params[1];
        const ids = new Set(params.slice(2));
        mockEnv.state.commands.forEach((c) => {
          if (c.tenant_id === tid && ids.has(c.id)) c.is_enabled = enabled ? 1 : 0;
        });
        return { affectedRows: 1 };
      }
      if (upper.includes('SET PERMISSION = ? WHERE TENANT_ID = ? AND ID IN')) {
        const perm = params[0];
        const tid = params[1];
        const ids = new Set(params.slice(2));
        mockEnv.state.commands.forEach((c) => {
          if (c.tenant_id === tid && ids.has(c.id)) c.permission = perm;
        });
        return { affectedRows: 1 };
      }
      if (upper.includes('SET IS_ENABLED = FALSE WHERE ID = ? AND TENANT_ID = ?')) {
        const [id, tid] = params;
        const c = mockEnv.state.commands.find((x) => x.id === id && x.tenant_id === tid);
        if (c) c.is_enabled = 0;
        return { affectedRows: 1 };
      }
      // Full updateCommand (com suporte a COALESCE(?, col))
      const setMatch = clean.match(/UPDATE tenant_commands SET (.+?) WHERE (.+)/i);
      if (setMatch) {
        const assignPairs = Array.from(
          setMatch[1].matchAll(/([a-z_]+)\s*=\s*(COALESCE\(\?\s*,\s*[a-z_]+\)|\?)/gi)
        ).map((m) => ({
          col: m[1].toLowerCase(),
          isCoalesce: /^COALESCE/i.test(m[2]),
        }));
        const id = params[params.length - 2];
        const tid = params[params.length - 1];
        const target = mockEnv.state.commands.find((c) => c.id === id && c.tenant_id === tid);
        if (target) {
          assignPairs.forEach(({ col, isCoalesce }, i) => {
            const val = params[i];
            if (isCoalesce && (val === null || val === undefined)) return;
            if (col === 'is_enabled' || col === 'delete_trigger_msg' || col === 'requires_bot_admin') {
              target[col] = val ? 1 : 0;
            } else {
              target[col] = val;
            }
          });
        }
      }
      return { affectedRows: 1 };
    }

    if (upper.includes('DELETE FROM TENANT_COMMANDS')) {
      const tid = params[0];
      if (upper.includes('ID IN (')) {
        const ids = new Set(params.slice(1));
        mockEnv.state.commands = mockEnv.state.commands.filter((c) => !(c.tenant_id === tid && ids.has(c.id)));
      } else if (upper.includes('WHERE ID = ? AND TENANT_ID = ?')) {
        mockEnv.state.commands = mockEnv.state.commands.filter(
          (c) => !(c.id === params[0] && c.tenant_id === params[1])
        );
      } else if (upper.includes('WHERE TENANT_ID = ? AND IS_SYSTEM = TRUE')) {
        mockEnv.state.commands = mockEnv.state.commands.filter((c) => !(c.tenant_id === tid && c.is_system));
      } else {
        mockEnv.state.commands = mockEnv.state.commands.filter((c) => c.tenant_id !== tid);
      }
      return { affectedRows: 1 };
    }

    if (upper.includes('UPDATE TENANTS SET GLOBAL_SETTINGS_JSON = ? WHERE ID = ?')) {
      const t = mockEnv.state.tenants.get(String(params[1]));
      if (t) t.global_settings_json = params[0];
      return { affectedRows: 1 };
    }

    if (upper.includes('UPDATE WHATSAPP_GROUPS SET CONFIG_JSON = ?')) {
      const tid = String(params[params.length - 1]);
      const idOrJid = String(params[params.length - 2]);
      for (const g of mockEnv.state.groups.values()) {
        if (g.tenant_id === tid && (g.id === idOrJid || g.group_jid === idOrJid)) {
          g.config_json = params[0];
        }
      }
      return { affectedRows: 1 };
    }

    if (upper.includes('INTO CONFIG_SNAPSHOTS') || upper.includes('INTO GROUP_CONFIG_SNAPSHOTS')) {
      mockEnv.state.snapshots.push({ id: params[0], tenant_id: params[1], target_id: params[3] || params[2] });
      return { affectedRows: 1 };
    }

    if (upper.includes('UPDATE GROUP_AUTO_RESPONSES SET')) {
      const id = params[params.length - 2];
      const tid = params[params.length - 1];
      const target = mockEnv.state.autoResponses.find((r) => r.id === id && r.tenant_id === tid);
      if (target) {
        const setPart = clean.match(/SET (.+?) WHERE/i)?.[1] || '';
        const cols = setPart.split(',').map((s) => s.trim().split('=')[0].trim().toLowerCase());
        cols.forEach((col, i) => {
          target[col] = params[i];
        });
      }
      return { affectedRows: 1 };
    }

    if (upper.includes('INTO GROUP_NOTES')) {
      const [id, tid, gjid, title, titleLower, content, createdBy] = params;
      const existing = mockEnv.state.notes.find(
        (n) => n.tenant_id === tid && n.group_jid === gjid && n.title_lower === titleLower
      );
      if (existing) {
        existing.title = title;
        existing.content = content;
      } else {
        mockEnv.state.notes.push({
          id,
          tenant_id: tid,
          group_jid: gjid,
          title,
          title_lower: titleLower,
          content,
          created_by: createdBy,
        });
      }
      return { affectedRows: 1 };
    }

    if (upper.includes('DELETE FROM GROUP_NOTES')) {
      mockEnv.state.notes = mockEnv.state.notes.filter(
        (n) => !(n.tenant_id === params[0] && n.group_jid === params[1] && n.title_lower === params[2])
      );
      return { affectedRows: 1 };
    }

    if (upper.includes('UPDATE GROUP_STICKER_COMMANDS SET COMMAND_TEXT = ?')) {
      const s = mockEnv.state.stickerCmds.find((x) => x.id === params[1] && x.tenant_id === params[2]);
      if (s) s.command_text = params[0];
      return { affectedRows: 1 };
    }

    if (upper.includes('INTO GROUP_MUTES')) {
      const [id, tid, gjid, memberJid, mutedUntil, reason, mutedBy] = params;
      const existing = mockEnv.state.mutes.find(
        (m) => m.tenant_id === tid && m.group_jid === gjid && m.member_jid === memberJid
      );
      if (existing) {
        existing.muted_until = mutedUntil;
        existing.reason = reason;
      } else {
        mockEnv.state.mutes.push({
          id,
          tenant_id: tid,
          group_jid: gjid,
          member_jid: memberJid,
          muted_until: mutedUntil,
          reason,
          muted_by: mutedBy,
        });
      }
      return { affectedRows: 1 };
    }

    if (upper.includes('INTO GROUP_ECONOMY_USERS') || upper.includes('INTO ECONOMY_WALLETS')) {
      const parsed = parseInsertPairs(clean, params);
      if (parsed) {
        const key = `${parsed.tenant_id}:${parsed.group_jid}:${parsed.member_jid}`;
        mockEnv.state.wallets.set(key, {
          wallet: 0,
          bank: 0,
          wallet_balance: 0,
          bank_balance: 0,
          shields: 0,
          energy: 100,
          boost_xp_until: null,
          ...parsed,
        });
      }
      return { affectedRows: 1 };
    }

    if (upper.includes('UPDATE GROUP_ECONOMY_USERS') || upper.includes('UPDATE ECONOMY_WALLETS')) {
      for (const w of mockEnv.state.wallets.values()) {
        if (w.id === params[params.length - 1] || (w.tenant_id === params[params.length - 3] && w.member_jid === params[params.length - 1])) {
          if (upper.includes('WALLET = WALLET + ?')) w.wallet = Number(w.wallet || 0) + Number(params[0]);
          if (upper.includes('WALLET = WALLET - ?')) w.wallet = Number(w.wallet || 0) - Number(params[0]);
        }
      }
      return { affectedRows: 1 };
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
  };
});

vi.mock('../BE/services/security/jwtService.js', () => ({
  jwtService: {
    verifyAccessToken: vi.fn(async (token: string) => {
      if (token === 'valid-v6-token') {
        return { userId: USER_ID, tokenVersion: 1, jti: 'jti-v6' };
      }
      throw new Error('Token inválido.');
    }),
  },
}));

vi.mock('../BE/repositories/authRepository.js', () => ({
  authRepository: {
    findUserAuthRowById: vi.fn(async () => ({
      id: USER_ID,
      username: 'v6-owner',
      email: 'v6@nexuswa.local',
      role: 'TENANT_OWNER',
      tenant_id: TENANT_ID,
      is_active: 1,
      token_version: 1,
    })),
    findUserById: vi.fn(async () => ({
      id: USER_ID,
      two_factor_enabled: 0,
      two_factor_method: 'none',
    })),
  },
}));

vi.mock('../BE/services/audit/logService.js', () => ({
  logService: {
    record: vi.fn(async () => {}),
    list: vi.fn(async () => ({ total: 0, logs: [] })),
  },
}));

vi.mock('../BE/services/audit/webhookDispatcher.js', () => ({
  webhookDispatcher: { dispatch: vi.fn(async () => {}) },
}));

vi.mock('../BE/services/whatsapp/sendQueue.js', () => ({
  sendQueue: {
    enqueue: vi.fn(async (_id: string, fn: () => Promise<any>) => await fn()),
    sendHumanizedText: vi.fn(async (_id: string, _sock: any, to: string, text: string, opts?: any) => {
      mockEnv.sentMessages.push({ to, text, mentions: opts?.mentions });
    }),
  },
}));

import { createApp } from '../BE/server.js';
import { automationExtrasService } from '../BE/services/whatsapp/automationExtrasService.js';
import { commandRouter } from '../BE/services/whatsapp/commandRouter.js';
import { commandService, DEFAULT_SYSTEM_COMMANDS } from '../BE/services/whatsapp/commandService.js';
import { economyService } from '../BE/services/whatsapp/economyService.js';
import { rpgFarmService } from '../BE/services/whatsapp/rpgFarmService.js';

function makeGroup(id: string, groupJid: string, name: string, cfgOverride: Partial<ReturnType<typeof createDefaultGroupConfig>> = {}): GroupRecord {
  const cfg = { ...createDefaultGroupConfig(), ...cfgOverride };
  return {
    id,
    tenantId: TENANT_ID,
    groupJid,
    communityId: 'comm-1',
    communityName: 'Comunidade Modular',
    adminGroupJid: '120363000999@g.us',
    name,
    description: 'Grupo de testes modulares',
    participantsCount: 25,
    assignedInstanceId: 'inst-v6',
    botIsAdmin: true,
    config: cfg,
    lastNightState: null,
  };
}

function seedBaseWorkspace() {
  mockEnv.sentMessages.length = 0;
  mockEnv.state.tenants.clear();
  mockEnv.state.plans.clear();
  mockEnv.state.users.clear();
  mockEnv.state.groups.clear();
  mockEnv.state.commands.length = 0;
  mockEnv.state.tombstones.length = 0;
  mockEnv.state.snapshots.length = 0;
  mockEnv.state.autoResponses.length = 0;
  mockEnv.state.notes.length = 0;
  mockEnv.state.stickerCmds.length = 0;
  mockEnv.state.mutes.length = 0;
  mockEnv.state.wallets.clear();
  mockEnv.state.inventories.length = 0;

  mockEnv.state.plans.set('plan-pro', {
    id: 'plan-pro',
    name: 'Pro Studio',
    price_monthly: 79.9,
    max_chips: 10,
    max_groups: 100,
    max_communities: 20,
    ai_monthly_limit: 5000,
    allow_global_ai_key: 1,
    has_saas_branding_removal: 1,
  });

  mockEnv.state.tenants.set(TENANT_ID, {
    id: TENANT_ID,
    name: 'Workspace Modular V6',
    plan_id: 'plan-pro',
    subscription_status: 'ACTIVE',
    trial_ends_at: null,
    current_period_end: new Date(Date.now() + 86400000).toISOString(),
    ai_usage_count: 0,
    ai_name: 'NexusIA',
    ai_personality: 'profissional',
    alerts_enabled: 0,
    alert_whatsapp_phone: null,
    global_settings_json: '{}',
    gemini_api_key_enc: null,
  });

  mockEnv.state.users.set(USER_ID, {
    id: USER_ID,
    username: 'v6-owner',
    email: 'v6@nexuswa.local',
    role: 'TENANT_OWNER',
    tenant_id: TENANT_ID,
    is_active: 1,
    token_version: 1,
  });

  const g1 = makeGroup('g-v6-1', '120363000111@g.us', 'Grupo Alpha');
  const g2 = makeGroup('g-v6-2', '120363000222@g.us', 'Grupo Beta');
  mockEnv.state.groups.set(g1.id, {
    id: g1.id,
    tenant_id: TENANT_ID,
    group_jid: g1.groupJid,
    community_id: 'comm-1',
    name: g1.name,
    bot_is_admin: 1,
    config_json: JSON.stringify(g1.config),
  });
  mockEnv.state.groups.set(g2.id, {
    id: g2.id,
    tenant_id: TENANT_ID,
    group_jid: g2.groupJid,
    community_id: 'comm-1',
    name: g2.name,
    bot_is_admin: 1,
    config_json: JSON.stringify(g2.config),
  });

  commandService.invalidateCache(TENANT_ID);
}

describe('Inventário Completo de 140 Comandos Consolidados, Catálogo Modular & Zero Colisões', () => {
  it('inclui todos os 140 comandos consolidados no DEFAULT_SYSTEM_COMMANDS e os 19 módulos sem colisões de gatilho', () => {
    expect(DEFAULT_SYSTEM_COMMANDS.length).toBe(144);
    expect(SYSTEM_MODULES_CATALOG.length).toBe(19);

    // Todos triggers e aliases em caixa baixa e prefixo combinados devem ser únicos
    const seen = new Map<string, string>();
    for (const cmd of DEFAULT_SYSTEM_COMMANDS) {
      const tokens = [cmd.triggerName, ...cmd.aliases];
      for (const tok of tokens) {
        const key = `${cmd.prefix}${tok.toLowerCase()}`;
        expect(seen.has(key), `Colisão detectada em ${key} (${seen.get(key)} vs ${cmd.commandKey})`).toBe(false);
        seen.set(key, cmd.commandKey);
      }
    }

    // Garante que TODO handler em commandRouter.ts e groupModulesCommandHandler.ts pertence ao inventário
    const allTokens = new Set<string>();
    for (const cmd of DEFAULT_SYSTEM_COMMANDS) {
      allTokens.add(cmd.commandKey.toLowerCase());
      allTokens.add(cmd.triggerName.toLowerCase());
      cmd.aliases.forEach((a) => allTokens.add(a.toLowerCase()));
    }

    const routerSrc = fs.readFileSync(path.resolve(process.cwd(), 'BE/services/whatsapp/commandRouter.ts'), 'utf8');
    const routerCases = Array.from(routerSrc.matchAll(/case\s+'([a-z0-9_]+)':/g)).map((m) => m[1]);
    expect(routerCases.length).toBeGreaterThan(30);
    for (const rc of routerCases) {
      expect(allTokens.has(rc.toLowerCase()), `Case do commandRouter sem cobertura no inventário: ${rc}`).toBe(true);
    }

    const modHandlerSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'BE/services/whatsapp/groupModulesCommandHandler.ts'),
      'utf8'
    );
    const modCmds = Array.from(modHandlerSrc.matchAll(/cmd\s*===\s*'([a-z0-9_]+)'/g)).map((m) => m[1]);
    expect(modCmds.length).toBeGreaterThan(35);
    for (const mc of modCmds) {
      expect(allTokens.has(mc.toLowerCase()), `Handler modular sem cobertura no inventário: ${mc}`).toBe(true);
    }
  });
});

describe('Tombstones de Comandos Nativos, Clone, Bulk & Overrides por Grupo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seedBaseWorkspace();
  });

  it('permite excluir comando nativo com tombstone, bloqueia execução, oculta do !comandos e restaura individualmente', async () => {
    const cmds = await commandService.listCommands(TENANT_ID, false);
    expect(cmds.length).toBe(144);

    const slotCmd = cmds.find((c) => c.commandKey === 'slot')!;
    const pingCmd = cmds.find((c) => c.commandKey === 'ping')!;
    expect(slotCmd).toBeDefined();
    expect(pingCmd).toBeDefined();

    // Excluir comando nativo "slot"
    const deleted = await commandService.deleteCommand(TENANT_ID, slotCmd.id);
    expect(deleted).toEqual({ commandKey: 'slot', triggerName: 'slot' });

    const deletedKeys = await commandService.listDeletedSystemKeys(TENANT_ID);
    expect(deletedKeys).toContain('slot');

    const afterDelete = await commandService.listCommands(TENANT_ID, false);
    expect(afterDelete.length).toBe(143);
    expect(afterDelete.some((c) => c.commandKey === 'slot')).toBe(false);

    // Tentativa de executar !slot deve retornar false (não tratado) e !comandos não deve listá-lo
    const group = makeGroup('g-v6-1', '120363000111@g.us', 'Grupo Alpha');
    group.config.economy.enabled = true;
    const sock: any = { sendMessage: vi.fn(async () => {}) };

    const slotExecuted = await commandRouter.tryHandle({
      tenantId: TENANT_ID,
      instanceId: 'inst-v6',
      sock,
      group,
      globalAdminGroupJid: null,
      msg: { key: { id: 'm1', remoteJid: group.groupJid } },
      senderJid: '5511999990001@s.whatsapp.net',
      senderName: 'Jogador',
      text: '!slot',
      isAdmin: true,
    });
    expect(slotExecuted).toBe(false);

    await commandRouter.tryHandle({
      tenantId: TENANT_ID,
      instanceId: 'inst-v6',
      sock,
      group,
      globalAdminGroupJid: null,
      msg: { key: { id: 'm2', remoteJid: group.groupJid } },
      senderJid: '5511999990001@s.whatsapp.net',
      senderName: 'Jogador',
      text: '!comandos',
      isAdmin: true,
    });
    const menuMsg = mockEnv.sentMessages[mockEnv.sentMessages.length - 1]?.text || '';
    expect(menuMsg).toContain('Total de *143* comandos ativos');
    expect(menuMsg).not.toContain('!slot');

    // Restaurar comando nativo individualmente
    const restored = await commandService.restoreSingleDefault(TENANT_ID, 'slot');
    expect(restored).toBe(true);
    expect((await commandService.listDeletedSystemKeys(TENANT_ID))).not.toContain('slot');

    const slotExecutedAfterRestore = await commandRouter.tryHandle({
      tenantId: TENANT_ID,
      instanceId: 'inst-v6',
      sock,
      group,
      globalAdminGroupJid: null,
      msg: { key: { id: 'm3', remoteJid: group.groupJid } },
      senderJid: '5511999990001@s.whatsapp.net',
      senderName: 'Jogador',
      text: '!slot',
      isAdmin: true,
    });
    expect(slotExecutedAfterRestore).toBe(true);
  });

  it('suporta cloneCommand, bulkAction, disabledCommandKeys e commandOverrides por grupo', async () => {
    const cmds = await commandService.listCommands(TENANT_ID, false);
    const pingCmd = cmds.find((c) => c.commandKey === 'ping')!;

    // Clone + Bulk disable/enable
    const clonedId = await commandService.cloneCommand(TENANT_ID, pingCmd.id);
    expect(clonedId).toBeTruthy();
    const afterClone = await commandService.listCommands(TENANT_ID, false);
    const cloned = afterClone.find((c) => c.id === clonedId);
    expect(cloned).toBeDefined();
    expect(cloned?.isSystem).toBe(false);
    expect(cloned?.triggerName).not.toBe(pingCmd.triggerName);

    const bulkDisabled = await commandService.bulkAction(TENANT_ID, {
      ids: [clonedId!],
      action: 'disable',
    });
    expect(bulkDisabled).toEqual({ affected: 1 });
    const refreshedList = await commandService.listCommands(TENANT_ID, false);
    expect(refreshedList.find((c) => c.id === clonedId)?.isEnabled).toBe(false);

    // Per-group disabledCommandKeys e commandOverrides
    const gDisabled = makeGroup('g-dis', '120363000555@g.us', 'Sem Ping', {
      disabledCommandKeys: ['ping'],
    });
    const sock: any = { sendMessage: vi.fn(async () => {}) };

    const pingBlocked = await commandRouter.tryHandle({
      tenantId: TENANT_ID,
      instanceId: 'inst-v6',
      sock,
      group: gDisabled,
      globalAdminGroupJid: null,
      msg: { key: { id: 'm4', remoteJid: gDisabled.groupJid } },
      senderJid: '5511999990001@s.whatsapp.net',
      senderName: 'Membro',
      text: '!teste',
      isAdmin: true,
    });
    expect(pingBlocked).toBe(false);

    // Override customReply em outro grupo
    const gCustom = makeGroup('g-ov', '120363000666@g.us', 'Com Override', {
      commandOverrides: {
        ping: {
          customReply: 'Resposta Override Exclusiva no Grupo!',
        },
      },
    });
    const pingOverridden = await commandRouter.tryHandle({
      tenantId: TENANT_ID,
      instanceId: 'inst-v6',
      sock,
      group: gCustom,
      globalAdminGroupJid: null,
      msg: { key: { id: 'm5', remoteJid: gCustom.groupJid } },
      senderJid: '5511999990001@s.whatsapp.net',
      senderName: 'Membro',
      text: '!teste',
      isAdmin: true,
    });
    expect(pingOverridden).toBe(true);
    expect(mockEnv.sentMessages[mockEnv.sentMessages.length - 1]?.text).toBe(
      'Resposta Override Exclusiva no Grupo!'
    );
  });

  it('suporta loja customizável, !fazenda e presets de auto-resposta editáveis/desativáveis', async () => {
    const memberJid = '5511988887777@s.whatsapp.net';
    mockEnv.state.wallets.set(`${TENANT_ID}:120363000111@g.us:${memberJid}`, {
      id: 'ew-1',
      tenant_id: TENANT_ID,
      group_jid: '120363000111@g.us',
      member_jid: memberJid,
      wallet: 500,
      bank: 0,
      wallet_balance: 500,
      bank_balance: 0,
      shields: 0,
      energy: 50,
    });

    const cfg = createDefaultGroupConfig();
    cfg.economy.customShopItems = [
      {
        id: 'shop-1',
        code: 'escudo',
        name: 'Escudo Anti-Roubo',
        price: 150,
        description: 'Protege contra 1 assalto',
        effect: 'shield',
        enabled: false, // desativado pelo usuário
      },
      {
        id: 'shop-2',
        code: 'vipbadge',
        name: 'Emblema VIP Modular',
        price: 200,
        description: 'Entrega token personalizado',
        effect: 'custom_message',
        customReply: 'Você ativou o Emblema VIP no grupo!',
        enabled: true,
      },
    ];

    const blockedBuy = await economyService.buyShopItem(TENANT_ID, '120363000111@g.us', memberJid, 'escudo', cfg.economy);
    expect(blockedBuy).toContain('[LOJA]');
    expect(blockedBuy).not.toContain('escudo');

    const okBuy = await economyService.buyShopItem(TENANT_ID, '120363000111@g.us', memberJid, 'vipbadge', cfg.economy);
    expect(okBuy).toContain('Você ativou o Emblema VIP no grupo!');

    const farmOut = await rpgFarmService.getFarmStatus(TENANT_ID, '120363000111@g.us', memberJid, cfg.economy);
    expect(farmOut).toContain('SUA FAZENDA');

    // Auto-resposta presets editáveis
    const presetsBefore = await automationExtrasService.getEditablePresets(TENANT_ID);
    expect(presetsBefore.length).toBeGreaterThanOrEqual(50);

    const firstPreset = presetsBefore[0];
    mockEnv.state.tenants.get(TENANT_ID).global_settings_json = JSON.stringify({
      disabledAutoResponsePresets: [firstPreset.id],
    });
    const presetsAfterDisable = await automationExtrasService.getEditablePresets(TENANT_ID);
    expect(presetsAfterDisable.find((p) => p.id === firstPreset.id)?.isActive).toBe(false);
  });
});

describe('API HTTP Completa: /api/commands, /api/system-modules e PATCH de módulos de grupo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seedBaseWorkspace();
  });

  it('executa fluxo completo de /api/commands (CRUD nativo, clone, bulk, export/import, diagnose & fix-conflicts)', async () => {
    const app = createApp();
    const auth = 'Bearer valid-v6-token';

    const listRes = await request(app).get('/api/commands').set('Authorization', auth);
    expect(listRes.status).toBe(200);
    expect(listRes.body.commands.length).toBe(144);
    expect(Array.isArray(listRes.body.availableActionKeys)).toBe(true);

    // Cria 2 comandos conflitantes (!v6dup) e um regex inválido via estado simulado
    const create1 = await request(app)
      .post('/api/commands')
      .set('Authorization', auth)
      .send({
        triggerName: 'v6dup',
        commandKey: 'CUSTOM_TEXT',
        prefix: '!',
        permission: 'ALL',
        customReply: 'Primeira resposta',
        category: 'personalizado',
        moduleKey: 'core',
      });
    expect(create1.status).toBe(200);

    const cloneRes = await request(app)
      .post(`/api/commands/${create1.body.id}/clone`)
      .set('Authorization', auth)
      .send({});
    expect(cloneRes.status).toBe(200);

    // Força colisão explícita alterando o trigger do clone para o mesmo trigger
    const patchRes = await request(app)
      .patch(`/api/commands/${cloneRes.body.id}`)
      .set('Authorization', auth)
      .send({ triggerName: 'v6dup', commandKey: 'CUSTOM_TEXT', category: 'personalizado', moduleKey: 'core' });
    expect(patchRes.status).toBe(200);

    const diagRes = await request(app).get('/api/commands/diagnose').set('Authorization', auth);
    expect(diagRes.status, JSON.stringify(diagRes.body)).toBe(200);
    expect(diagRes.body.issues.some((i: any) => i.kind === 'duplicate_trigger')).toBe(true);

    const fixRes = await request(app).post('/api/commands/fix-conflicts').set('Authorization', auth);
    expect(fixRes.status).toBe(200);
    expect(fixRes.body.fixedCount).toBeGreaterThanOrEqual(1);

    // Export & Import JSON
    const expRes = await request(app).get('/api/commands/export').set('Authorization', auth);
    expect(expRes.status).toBe(200);
    expect(Array.isArray(expRes.body.commands)).toBe(true);

    const impRes = await request(app)
      .post('/api/commands/import')
      .set('Authorization', auth)
      .send({
        commands: [
          {
            triggerName: 'importado_v6',
            commandKey: 'CUSTOM_TEXT',
            prefix: '!',
            permission: 'ALL',
            customReply: 'Olá via JSON import!',
          },
        ],
      });
    expect(impRes.status).toBe(200);
    expect(impRes.body.created).toBe(1);

    // Bulk action + delete nativo + restore default
    const slot = listRes.body.commands.find((c: any) => c.commandKey === 'slot');
    const delNat = await request(app).delete(`/api/commands/${slot.id}`).set('Authorization', auth);
    expect(delNat.status).toBe(200);

    const afterDel = await request(app).get('/api/commands').set('Authorization', auth);
    expect(afterDel.body.deletedDefaults.some((d: any) => d.commandKey === 'slot')).toBe(true);

    const restoreNat = await request(app)
      .post('/api/commands/restore-default/slot')
      .set('Authorization', auth);
    expect(restoreNat.status).toBe(200);
    expect(restoreNat.body.commands.some((c: any) => c.commandKey === 'slot')).toBe(true);
  });

  it('executa Central Modular (/api/system-modules), Presets, Auto-Respostas Globais, Arcade & PATCH de grupo', async () => {
    const app = createApp();
    const auth = 'Bearer valid-v6-token';

    const modsRes = await request(app).get('/api/system-modules').set('Authorization', auth);
    expect(modsRes.status).toBe(200);
    expect(modsRes.body.modules.length).toBe(19);
    expect(modsRes.body.presets.length).toBe(4);

    const togRes = await request(app)
      .patch('/api/system-modules/economy_rpg/toggle')
      .set('Authorization', auth)
      .send({ enabled: false, applyToGroups: true, toggleCommands: true });
    expect(togRes.status, JSON.stringify(togRes.body)).toBe(200);
    expect(togRes.body.enabled).toBe(false);

    const resetRes = await request(app)
      .post('/api/system-modules/economy_rpg/reset')
      .set('Authorization', auth)
      .send({ applyToGroups: true });
    expect(resetRes.status).toBe(200);

    const presetRes = await request(app)
      .post('/api/system-modules/apply-preset')
      .set('Authorization', auth)
      .send({ presetId: 'gamer_rpg', scope: 'all' });
    expect(presetRes.status).toBe(200);
    expect(mockEnv.state.snapshots.length).toBeGreaterThanOrEqual(1);

    const presetsList = await request(app)
      .get('/api/system-modules/auto-response-presets')
      .set('Authorization', auth);
    expect(presetsList.status).toBe(200);
    expect(presetsList.body.items.length).toBeGreaterThanOrEqual(50);

    const pId = presetsList.body.items[0].id;
    const pPatch = await request(app)
      .patch(`/api/system-modules/auto-response-presets/${pId}`)
      .set('Authorization', auth)
      .send({ isActive: false, replies: ['Resposta customizada do preset!'] });
    expect(pPatch.status).toBe(200);

    const pDel = await request(app)
      .delete(`/api/system-modules/auto-response-presets/${pId}`)
      .set('Authorization', auth);
    expect(pDel.status).toBe(200);

    const pReset = await request(app)
      .post('/api/system-modules/auto-response-presets/reset')
      .set('Authorization', auth);
    expect(pReset.status).toBe(200);

    const arcadeRes = await request(app)
      .get('/api/system-modules/arcade-catalog')
      .set('Authorization', auth);
    expect(arcadeRes.status).toBe(200);
    expect(arcadeRes.body.items.length).toBeGreaterThanOrEqual(200);

    const tplRes = await request(app)
      .post('/api/system-modules/templates/apply-bulk')
      .set('Authorization', auth)
      .send({
        scope: 'all_groups',
        templates: { welcomeText: 'Bem-vindo(a) {mencao} ao grupo {grupo}!' },
      });
    expect(tplRes.status).toBe(200);

    // Testa rotas PATCH adicionadas no groupModulesController
    const gjid = encodeURIComponent('120363000111@g.us');
    mockEnv.state.autoResponses.push({
      id: 'ar-1',
      tenant_id: TENANT_ID,
      group_jid: '120363000111@g.us',
      triggers_json: '["oi"]',
      match_mode: 'contains',
      reply_type: 'text',
      reply_payload: 'Olá!',
      is_active: 1,
    });
    const patchAr = await request(app)
      .patch(`/api/modules/groups/${gjid}/auto-responses/ar-1`)
      .set('Authorization', auth)
      .send({ triggers: ['oi', 'olá'], matchMode: 'exact', replyPayload: 'Olá modular!' });
    expect(patchAr.status).toBe(200);

    await request(app)
      .post(`/api/modules/groups/${gjid}/notes`)
      .set('Authorization', auth)
      .send({ title: 'regras-extras', content: 'Sem spam' });
    const patchNote = await request(app)
      .patch(`/api/modules/groups/${gjid}/notes/${encodeURIComponent('regras-extras')}`)
      .set('Authorization', auth)
      .send({ newTitle: 'regras-atualizadas', content: 'Sem spam e sem floods' });
    expect(patchNote.status).toBe(200);

    mockEnv.state.stickerCmds.push({
      id: 'sc-1',
      tenant_id: TENANT_ID,
      group_jid: '120363000111@g.us',
      sha256: 'abc123',
      command_text: '!fechar',
    });
    const patchSticker = await request(app)
      .patch(`/api/modules/groups/${gjid}/sticker-commands/sc-1`)
      .set('Authorization', auth)
      .send({ commandText: '!abrir' });
    expect(patchSticker.status).toBe(200);

    const patchMute = await request(app)
      .patch(`/api/modules/groups/${gjid}/mutes/${encodeURIComponent('5511977771111@s.whatsapp.net')}`)
      .set('Authorization', auth)
      .send({ minutes: 30, reason: 'Silenciamento ajustado via painel' });
    expect(patchMute.status).toBe(200);

    // Exclusão definitiva do módulo "custom_module_delete_test" -> testando DELETE /api/system-modules/horoscope
    const delModRes = await request(app)
      .delete('/api/system-modules/fun_social')
      .set('Authorization', auth);
    expect(delModRes.status).toBe(200);
    expect(mockEnv.state.tombstones.some((t) => t.command_key === 'medidor')).toBe(true);
  });
});
