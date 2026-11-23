import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SqliteAdapter } from '../BD/adapters/SqliteAdapter.js';
import { setDatabaseAdapterOverride } from '../BD/connection.js';
import { groupsRepository } from '../BE/repositories/groupsRepository.js';
import { sessionManager, type InstanceRuntime } from '../BE/services/whatsapp/sessionManager.js';

describe('Sincronização de Grupos — Reconciliação, Remoção de Grupos Saídos & Multi-Chip (SQLite Real)', () => {
  let sqliteAdapter: SqliteAdapter;
  const tenantId = 'f1111111-1111-4111-8111-111111111111';
  const userId = 'f2222222-2222-4222-8222-222222222222';
  const planId = 'f3333333-3333-4333-8333-333333333333';
  const chip1Id = 'chip-sync-1';
  const chip2Id = 'chip-sync-2';
  const manualCommId = 'comm-manual-1';

  let chip1Groups: Record<string, any> = {};
  let chip2Groups: Record<string, any> = {};

  function registerMockRuntime(id: string, name: string, phone: string, getGroups: () => Record<string, any>) {
    const rt: InstanceRuntime = {
      id,
      tenantId,
      name,
      role: id === chip1Id ? 'PRIMARY' : 'WORKER',
      sock: {
        user: { id: `${phone}:1@s.whatsapp.net`, name },
        groupFetchAllParticipating: async () => getGroups(),
      },
      status: 'connected',
      qrCodeDataUrl: null,
      pairingCode: null,
      userPhone: phone,
      userLid: null,
      userName: name,
      lastConnectedAt: new Date().toISOString(),
      error: null,
      reconnectAttempts: 0,
      isInitializing: false,
      dailyLimit: 500,
      dailySentCount: 0,
      minDelayMs: 1000,
      maxDelayMs: 2000,
      autoSyncOnConnect: true,
      autoFailover: true,
      warmupEnabled: false,
      warmupStartedAt: null,
      failoverPriority: 1,
      notes: '',
    };
    (sessionManager as any).instances.set(id, rt);
    return rt;
  }

  beforeAll(async () => {
    sqliteAdapter = new SqliteAdapter({ mainPath: ':memory:', universalPath: ':memory:' });
    await sqliteAdapter.ensureDatabasesReady();

    const ddl = fs.readFileSync(path.resolve(process.cwd(), 'BD/schema.sqlite.sql'), 'utf-8');
    for (const st of ddl
      .replace(/--[^\r\n]*/g, '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)) {
      await sqliteAdapter.exec(st);
    }

    setDatabaseAdapterOverride(sqliteAdapter);

    await sqliteAdapter.exec(
      `INSERT INTO plans (id, name, slug, price_monthly, max_chips, max_groups, max_communities, ai_monthly_limit, allow_global_ai_key)
       VALUES (?, 'Pro', 'pro', 99, 5, 100, 10, 5000, 1)`,
      [planId]
    );
    await sqliteAdapter.exec(
      `INSERT INTO tenants (id, owner_user_id, name, plan_id, subscription_status, global_settings_json)
       VALUES (?, ?, 'Workspace Sync', ?, 'ACTIVE', '{}')`,
      [tenantId, userId, planId]
    );
    await sqliteAdapter.exec(
      `INSERT INTO users (id, username, email, password_hash, name, role, tenant_id, is_active, token_version)
       VALUES (?, 'owner_sync', 'sync@local', 'hash', 'Owner Sync', 'TENANT_OWNER', ?, 1, 1)`,
      [userId, tenantId]
    );
    await sqliteAdapter.exec(
      `INSERT INTO whatsapp_instances (id, tenant_id, name, role, status, phone_number)
       VALUES (?, ?, 'Chip Principal', 'PRIMARY', 'connected', '5511999990001')`,
      [chip1Id, tenantId]
    );
    await sqliteAdapter.exec(
      `INSERT INTO whatsapp_instances (id, tenant_id, name, role, status, phone_number)
       VALUES (?, ?, 'Chip Reserva', 'WORKER', 'connected', '5511999990002')`,
      [chip2Id, tenantId]
    );
    // Comunidade criada manualmente (wa_parent_jid = NULL) — nunca deve ser apagada pelo sync
    await sqliteAdapter.exec(
      `INSERT INTO communities (id, tenant_id, wa_parent_jid, name, description)
       VALUES (?, ?, NULL, 'Comunidade Manual do Usuário', 'Criada no painel')`,
      [manualCommId, tenantId]
    );

    registerMockRuntime(chip1Id, 'Chip Principal', '5511999990001', () => chip1Groups);
    registerMockRuntime(chip2Id, 'Chip Reserva', '5511999990002', () => chip2Groups);
  });

  afterAll(() => {
    (sessionManager as any).instances.delete(chip1Id);
    (sessionManager as any).instances.delete(chip2Id);
    setDatabaseAdapterOverride(null);
  });

  it('remove grupos que o usuário saiu, remove comunidades WhatsApp vazias, preserva comunidade manual e atualiza novos/existentes', async () => {
    const commParentJid = '120363900000001@g.us';
    chip1Groups = {
      [commParentJid]: {
        id: commParentJid,
        subject: 'Comunidade Antiga WA',
        desc: 'Comunidade que vou sair',
        isCommunity: true,
        participants: [{ id: '5511999990001@s.whatsapp.net', admin: 'superadmin' }],
      },
      '120363900000002@g.us': {
        id: '120363900000002@g.us',
        subject: 'Subgrupo Comunidade Antiga',
        linkedParent: commParentJid,
        participants: [{ id: '5511999990001@s.whatsapp.net', admin: 'admin' }],
      },
      '120363900000003@g.us': {
        id: '120363900000003@g.us',
        subject: 'Grupo Que Vou Sair',
        participants: [{ id: '5511999990001@s.whatsapp.net', admin: null }],
      },
      '120363900000004@g.us': {
        id: '120363900000004@g.us',
        subject: 'Grupo Permanente (Antes)',
        participants: [{ id: '5511999990001@s.whatsapp.net', admin: 'admin' }],
      },
    };

    const first = await sessionManager.syncGroupsWithReport(chip1Id);
    expect(first.totalGroups).toBe(4);
    expect(first.addedGroups).toBe(4);
    expect(first.removedGroups).toBe(0);

    let dbGroups = await groupsRepository.listGroups(tenantId);
    expect(dbGroups).toHaveLength(4);
    let dbComms = await groupsRepository.listCommunities(tenantId);
    expect(dbComms.some((c) => c.wa_parent_jid === commParentJid)).toBe(true);

    // Usuário sai de 3 grupos (comunidade + subgrupo + grupo avulso), renomeia 1 e entra em 1 novo!
    chip1Groups = {
      '120363900000004@g.us': {
        id: '120363900000004@g.us',
        subject: 'Grupo Permanente (Renomeado)',
        participants: [
          { id: '5511999990001@s.whatsapp.net', admin: 'admin' },
          { id: '5511988881111@s.whatsapp.net', admin: null },
        ],
      },
      '120363900000005@g.us': {
        id: '120363900000005@g.us',
        subject: 'Novo Grupo VIP',
        participants: [{ id: '5511999990001@s.whatsapp.net', admin: 'admin' }],
      },
    };

    const second = await sessionManager.syncGroupsWithReport(chip1Id);
    expect(second.totalGroups).toBe(2);
    expect(second.addedGroups).toBe(1);
    expect(second.updatedGroups).toBe(1);
    expect(second.removedGroups).toBe(3);
    expect(second.removedCommunities).toBe(1);

    dbGroups = await groupsRepository.listGroups(tenantId);
    expect(dbGroups.map((g) => g.group_jid).sort()).toEqual([
      '120363900000004@g.us',
      '120363900000005@g.us',
    ]);
    expect(dbGroups.find((g) => g.group_jid === '120363900000004@g.us')?.name).toBe('Grupo Permanente (Renomeado)');
    expect(dbGroups.find((g) => g.group_jid === '120363900000004@g.us')?.participants_count).toBe(2);

    // Comunidade sincronizada vazia foi removida, mas a comunidade manual continua intacta!
    dbComms = await groupsRepository.listCommunities(tenantId);
    expect(dbComms.some((c) => c.wa_parent_jid === commParentJid)).toBe(false);
    expect(dbComms.some((c) => c.id === manualCommId)).toBe(true);
  });

  it('Multi-Chip: mantém o grupo se Chip 1 saiu mas Chip 2 continua nele, e remove somente quando ambos saírem', async () => {
    const sharedJid = '120363900000099@g.us';
    chip1Groups = {
      [sharedJid]: {
        id: sharedJid,
        subject: 'Grupo Compartilhado 2 Chips',
        participants: [
          { id: '5511999990001@s.whatsapp.net', admin: 'admin' },
          { id: '5511999990002@s.whatsapp.net', admin: 'admin' },
        ],
      },
    };
    chip2Groups = { ...chip1Groups };

    await sessionManager.syncGroupsWithReport(chip1Id);
    await sessionManager.syncGroupsWithReport(chip2Id);

    // Chip 1 sai do grupo compartilhado; Chip 2 continua lá
    chip1Groups = {};
    const rep1 = await sessionManager.syncGroupsWithReport(chip1Id);
    expect(rep1.removedGroups).toBe(0); // Não apaga porque Chip 2 ainda está lá!

    let grp = await groupsRepository.findGroupForChipPrune(tenantId, sharedJid);
    expect(grp).not.toBeNull();
    expect(grp!.assigned_instance_id).toBe(chip2Id);
    const chipsAfter1 = JSON.parse(grp!.participating_instances_json || '[]');
    expect(chipsAfter1.map((c: any) => c.instanceId)).toEqual([chip2Id]);

    // Agora Chip 2 também sai do grupo -> grupo é removido imediatamente!
    chip2Groups = {};
    const rep2 = await sessionManager.syncGroupsWithReport(chip2Id);
    expect(rep2.removedGroups).toBe(1);
    grp = await groupsRepository.findGroupForChipPrune(tenantId, sharedJid);
    expect(grp).toBeNull();
  });

  it('remove imediatamente o grupo quando o próprio chip sai/é removido via evento group-participants.update', async () => {
    const liveLeaveJid = '120363900000077@g.us';
    chip1Groups = {
      [liveLeaveJid]: {
        id: liveLeaveJid,
        subject: 'Grupo Saída Ao Vivo',
        participants: [{ id: '5511999990001@s.whatsapp.net', admin: null }],
      },
    };
    await sessionManager.syncGroupsWithReport(chip1Id);
    expect(await groupsRepository.findGroupForChipPrune(tenantId, liveLeaveJid)).not.toBeNull();

    // Dispara pruneChipFromGroup (mesmo caminho chamado pelo handleParticipantsUpdate quando action='remove' inclui o bot)
    const pruned = await sessionManager.pruneChipFromGroup(tenantId, chip1Id, liveLeaveJid);
    expect(pruned.removedGroup).toBe(true);
    expect(await groupsRepository.findGroupForChipPrune(tenantId, liveLeaveJid)).toBeNull();
  });
});
