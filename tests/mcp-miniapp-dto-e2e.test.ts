import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SqliteAdapter } from '../BD/adapters/SqliteAdapter.js';
import { setDatabaseAdapterOverride } from '../BD/connection.js';
import { createDefaultGroupConfig } from '../BE/config/defaults.js';
import { globalErrorHandler } from '../BE/middlewares/http.middleware.js';
import blacklistRoutes from '../BE/routes/blacklist.routes.js';
import groupsRoutes from '../BE/routes/groups.routes.js';
import mcpAssistantRoutes from '../BE/routes/mcpAssistant.routes.js';
import miniappRoutes, { publicMiniAppRouter } from '../BE/routes/miniapp.routes.js';
import moderationRoutes from '../BE/routes/moderation.routes.js';
import { jwtService } from '../BE/services/security/jwtService.js';
import { miniAppTokenService } from '../BE/services/security/miniAppTokenService.js';

describe('E2E HTTP Real (SQLite): 00 Assistente MCP, Mini-App, Kill Switch e DTOs Corrigidos', () => {
  let sqliteAdapter: SqliteAdapter;
  let app: express.Express;
  let authHeader = '';

  const tenantId = '11111111-1111-4111-8111-111111111111';
  const userId = '22222222-2222-4222-8222-222222222222';
  const planId = '33333333-3333-4333-8333-333333333333';
  const adminGroupId = '44444444-4444-4444-8444-444444444444';
  const linksGroupId = '55555555-5555-4555-8555-555555555555';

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

    const univDdl = fs.readFileSync(path.resolve(process.cwd(), 'BD/universalSchema.sqlite.sql'), 'utf-8');
    for (const st of univDdl
      .replace(/--[^\r\n]*/g, '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)) {
      await sqliteAdapter.universalExec(st);
    }

    setDatabaseAdapterOverride(sqliteAdapter);

    // Seed real plan, tenant, user, chip and 2 groups
    await sqliteAdapter.exec(
      `INSERT INTO plans (id, name, slug, price_monthly, max_chips, max_groups, max_communities, ai_monthly_limit, allow_global_ai_key)
       VALUES (?, 'Pro', 'pro', 99, 5, 100, 10, 5000, 1)`,
      [planId]
    );
    await sqliteAdapter.exec(
      `INSERT INTO tenants (id, owner_user_id, name, plan_id, subscription_status, global_settings_json)
       VALUES (?, ?, 'Workspace Teste MCP', ?, 'ACTIVE', ?)`,
      [tenantId, userId, planId, JSON.stringify({ ownerJids: ['5511999998888'] })]
    );
    await sqliteAdapter.exec(
      `INSERT INTO users (id, username, email, password_hash, name, role, tenant_id, is_active, token_version)
       VALUES (?, 'owner_mcp', 'owner@mcp.local', 'hash', 'Owner MCP', 'TENANT_OWNER', ?, 1, 1)`,
      [userId, tenantId]
    );
    await sqliteAdapter.exec(
      `INSERT INTO whatsapp_instances (id, tenant_id, name, role, status)
       VALUES ('chip-1', ?, 'Chip Principal', 'PRIMARY', 'connected')`,
      [tenantId]
    );

    const defaultCfg = createDefaultGroupConfig();
    await sqliteAdapter.exec(
      `INSERT INTO whatsapp_groups (id, tenant_id, group_jid, name, description, participants_count, bot_is_admin, bot_role, config_json, group_category)
       VALUES (?, ?, '120363000000001@g.us', 'Vendas Oficiais', 'Grupo de ofertas', 42, 1, 'ADMIN', ?, 'admin_managed')`,
      [adminGroupId, tenantId, JSON.stringify(defaultCfg)]
    );
    await sqliteAdapter.exec(
      `INSERT INTO whatsapp_groups (id, tenant_id, group_jid, name, description, participants_count, bot_is_admin, bot_role, config_json, group_category)
       VALUES (?, ?, '120363000000002@g.us', 'Divulgação de Links VIP', 'Troca de links', 80, 1, 'ADMIN', ?, 'links_promo')`,
      [linksGroupId, tenantId, JSON.stringify({ ...defaultCfg, groupCategory: 'links_promo' })]
    );

    const signed = jwtService.signAccessToken({
      userId,
      role: 'TENANT_OWNER',
      tenantId,
      username: 'owner_mcp',
      email: 'owner@mcp.local',
      tokenVersion: 1,
    });
    authHeader = `Bearer ${signed.token}`;

    app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/api/mcp-assistant', mcpAssistantRoutes);
    app.use('/api/groups', groupsRoutes);
    app.use('/api/blacklist', blacklistRoutes);
    app.use('/api/moderation', moderationRoutes);
    app.use('/miniapp', publicMiniAppRouter);
    app.use('/api/miniapp', miniappRoutes);
    app.use(globalErrorHandler);
  });

  afterAll(() => {
    setDatabaseAdapterOverride(null);
  });

  it('GET /api/mcp-assistant/catalog e /diagnostic retornam contrato completo sem campos undefined', async () => {
    const catRes = await request(app)
      .get('/api/mcp-assistant/catalog')
      .set('Authorization', authHeader);

    expect(catRes.status).toBe(200);
    expect(catRes.body.success).toBe(true);
    expect(Array.isArray(catRes.body.servers)).toBe(true);
    expect(catRes.body.servers).toHaveLength(6);
    for (const srv of catRes.body.servers) {
      expect(typeof srv.toolsCount).toBe('number');
      expect(srv.toolsCount).toBeGreaterThanOrEqual(1);
    }
    expect(Array.isArray(catRes.body.blueprints)).toBe(true);
    expect(catRes.body.blueprints).toHaveLength(5);
    expect(catRes.body.blueprints[0].tagline).toBeTruthy();
    expect(catRes.body.blueprints[0].idealFor).toBeTruthy();

    const diagRes = await request(app)
      .get('/api/mcp-assistant/diagnostic')
      .set('Authorization', authHeader);

    expect(diagRes.status).toBe(200);
    const d = diagRes.body.diagnostic;
    expect(typeof d.overallScore).toBe('number');
    expect(typeof d.healthLabel).toBe('string');
    expect(d.killSwitchActive).toBe(false);
    expect(d.stats).toMatchObject({
      chipsConnected: 1,
      chipsTotal: 1,
      groupsTotal: 2,
      adminGroups: 2,
      linksGroups: 1,
    });
    expect(Array.isArray(d.pillars)).toBe(true);
    expect(d.pillars.length).toBeGreaterThanOrEqual(5);
  });

  it('POST /api/mcp-assistant/plan e /execute aceitam escopos canônicos e aliases, geram actions e criam snapshot', async () => {
    // Testa alias legado 'all_admin' + targetGroupIds
    const planRes = await request(app)
      .post('/api/mcp-assistant/plan')
      .set('Authorization', authHeader)
      .send({
        blueprintId: 'vendas_ofertas',
        targetScope: 'all_admin',
      });

    expect(planRes.status).toBe(200);
    expect(planRes.body.plan.targetGroupsCount).toBe(2);
    expect(Array.isArray(planRes.body.plan.actions)).toBe(true);
    expect(planRes.body.plan.actions.length).toBeGreaterThan(2);
    expect(Array.isArray(planRes.body.plan.warnings)).toBe(true);
    expect(planRes.body.plan.targetGroupNames).toContain('Vendas Oficiais');

    // Executa plano com escopo canônico selected_groups
    const execRes = await request(app)
      .post('/api/mcp-assistant/execute')
      .set('Authorization', authHeader)
      .send({
        blueprintId: 'blindagem_maxima',
        targetScope: 'selected_groups',
        groupIds: [adminGroupId],
      });

    expect(execRes.status).toBe(200);
    expect(execRes.body.updatedCount).toBe(1);
    expect(execRes.body.blueprintName).toContain('Blindagem');
    expect(typeof execRes.body.snapshotId).toBe('string');

    // Verifica persistência real no SQLite
    const rows = await sqliteAdapter.query<any>(
      `SELECT config_json FROM whatsapp_groups WHERE id = ?`,
      [adminGroupId]
    );
    const savedCfg = JSON.parse(rows[0].config_json);
    expect(savedCfg.antiLinkMode).toBe('block_all');
    expect(savedCfg.entryCaptcha?.enabled).toBe(true);
  });

  it('POST /api/mcp-assistant/tools/execute aceita arguments e args e persiste Kill Switch + toggle_group_bot', async () => {
    const auditRes = await request(app)
      .post('/api/mcp-assistant/tools/execute')
      .set('Authorization', authHeader)
      .send({
        serverId: 'nexuswa-security-ops-mcp',
        toolName: 'audit_workspace_security',
        arguments: {},
      });
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.output.ownersConfigured).toBe(1);

    // Ativa Kill Switch via MCP (usando alias 'args')
    const ksOn = await request(app)
      .post('/api/mcp-assistant/tools/execute')
      .set('Authorization', authHeader)
      .send({
        serverId: 'nexuswa-whatsapp-mcp',
        toolName: 'set_emergency_kill_switch',
        args: { active: true, reason: 'Teste E2E MCP' },
      });
    expect(ksOn.status).toBe(200);
    expect(ksOn.body.output.active).toBe(true);

    const statusRes = await request(app)
      .get('/api/groups/emergency-killswitch')
      .set('Authorization', authHeader);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.emergencyKillSwitch.active).toBe(true);

    // Desativa Kill Switch pela rota de grupos
    const ksOff = await request(app)
      .post('/api/groups/emergency-killswitch')
      .set('Authorization', authHeader)
      .send({ active: false, reason: 'Fim do teste' });
    expect(ksOff.status).toBe(200);
    expect(ksOff.body.emergencyKillSwitch.active).toBe(false);

    // Testa toggle_group_bot
    const toggleRes = await request(app)
      .post('/api/mcp-assistant/tools/execute')
      .set('Authorization', authHeader)
      .send({
        serverId: 'nexuswa-whatsapp-mcp',
        toolName: 'toggle_group_bot',
        arguments: { groupId: adminGroupId, botEnabled: false },
      });
    expect(toggleRes.status).toBe(200);
    expect(toggleRes.body.output.botEnabled).toBe(false);
  });

  it('Mini-App separa estritamente ADMIN vs MEMBER e impede escalada de privilégio (403)', async () => {
    const adminTok = miniAppTokenService.issueMiniAppToken({
      tenantId,
      groupId: adminGroupId,
      groupJid: '120363000000001@g.us',
      groupName: 'Vendas Oficiais',
      senderJid: '5511999998888@s.whatsapp.net',
      senderName: 'Admin Chefe',
      role: 'ADMIN',
      isOwner: true,
    });
    const memberTok = miniAppTokenService.issueMiniAppToken({
      tenantId,
      groupId: adminGroupId,
      groupJid: '120363000000001@g.us',
      groupName: 'Vendas Oficiais',
      senderJid: '5511988887777@s.whatsapp.net',
      senderName: 'Membro Comum',
      role: 'MEMBER',
      isOwner: false,
    });

    const pageRes = await request(app).get(`/miniapp/${encodeURIComponent(adminTok.token)}`);
    expect(pageRes.status).toBe(200);
    expect(pageRes.text).toContain('MINI-APP ADMINISTRADOR');

    const adminSession = await request(app)
      .get('/api/miniapp/session')
      .set('x-miniapp-token', adminTok.token);
    expect(adminSession.status).toBe(200);
    expect(adminSession.body.role).toBe('ADMIN');

    // Admin reativa o bot no grupo pelo Mini-App
    const adminAct = await request(app)
      .post('/api/miniapp/admin-action')
      .set('x-miniapp-token', adminTok.token)
      .send({ action: 'toggle_bot', value: true });
    expect(adminAct.status).toBe(200);
    expect(adminAct.body.success).toBe(true);

    // Membro tenta executar ação de admin -> DEVE retornar 403!
    const forbiddenAct = await request(app)
      .post('/api/miniapp/admin-action')
      .set('x-miniapp-token', memberTok.token)
      .send({ action: 'toggle_bot', value: false });
    expect(forbiddenAct.status).toBe(403);

    // Membro envia denúncia pelo Mini-App -> 200 e gera ticket REP-...
    const memberReport = await request(app)
      .post('/api/miniapp/member-action')
      .set('x-miniapp-token', memberTok.token)
      .send({ action: 'submit_report', reason: 'Spam de link suspeito no grupo' });
    expect(memberReport.status).toBe(200);
    expect(String(memberReport.body.ticketCode)).toMatch(/^REP-/);

    // Valida sintaxe JS real do HTML renderizado (compatível com WebView mobile, sem optional chaining)
    const scriptMatch = pageRes.text.match(/<script>([\s\S]*?)<\/script>/);
    expect(scriptMatch).toBeTruthy();
    const scriptBody = scriptMatch![1];
    expect(scriptBody).not.toContain('?.');
    expect(() => new Function(scriptBody)).not.toThrow();

    // Rota sem token ou com token inválido retorna HTML amigável (não JSON cru)
    const missingTokRes = await request(app).get('/miniapp/');
    expect(missingTokRes.status).toBe(400);
    expect(missingTokRes.headers['content-type']).toContain('text/html');
    const invalidTokRes = await request(app).get('/miniapp/token-totalmente-invalido');
    expect(invalidTokRes.status).toBe(401);
    expect(invalidTokRes.headers['content-type']).toContain('text/html');

    // Emissão 1-clique via Painel Web (/api/miniapp/issue-for-group) + ações avançadas do Mini-App Admin
    const panelIssue = await request(app)
      .post('/api/miniapp/issue-for-group')
      .set('Authorization', authHeader)
      .send({ groupId: adminGroupId, role: 'ADMIN', expiresInSeconds: 3600 });
    expect(panelIssue.status).toBe(200);
    expect(panelIssue.body.success).toBe(true);
    expect(String(panelIssue.body.url)).toContain('/miniapp/');

    const panelSession = await request(app)
      .get('/api/miniapp/session')
      .set('x-miniapp-token', panelIssue.body.token);
    expect(panelSession.status).toBe(200);
    expect(panelSession.body.role).toBe('ADMIN');
    expect(Array.isArray(panelSession.body.pendingPresentations)).toBe(true);
    expect(Array.isArray(panelSession.body.activeMutes)).toBe(true);
    expect(Array.isArray(panelSession.body.recentLogs)).toBe(true);

    // Executa ações avançadas reais (Anti-Link, Modo IA, X9, Descrição e Descarte de Denúncia)
    const setAntiLink = await request(app)
      .post('/api/miniapp/admin-action')
      .set('x-miniapp-token', panelIssue.body.token)
      .send({ action: 'set_antilink', mode: 'whatsapp_groups_only' });
    expect(setAntiLink.status).toBe(200);
    expect(setAntiLink.body.message).toContain('Só Grupos WA');

    const setAiMode = await request(app)
      .post('/api/miniapp/admin-action')
      .set('x-miniapp-token', panelIssue.body.token)
      .send({ action: 'set_ai_mode', mode: 'active_debate' });
    expect(setAiMode.status).toBe(200);
    expect(setAiMode.body.message).toContain('Debate Ativo');

    const updateDesc = await request(app)
      .post('/api/miniapp/admin-action')
      .set('x-miniapp-token', panelIssue.body.token)
      .send({ action: 'update_description', description: 'Regras atualizadas pelo Mini-App Admin' });
    expect(updateDesc.status).toBe(200);

    const dismissRep = await request(app)
      .post('/api/miniapp/admin-action')
      .set('x-miniapp-token', panelIssue.body.token)
      .send({ action: 'dismiss_report', reportCode: memberReport.body.ticketCode });
    expect(dismissRep.status).toBe(200);
    expect(dismissRep.body.message).toContain('descartada');
  });

  it('DTOs corrigidos: Blacklist PATCH (DDI_BLOCK / WHITELIST_EXCEPTION) e Universal List (DOMAIN + severity lowercase)', async () => {
    const createBl = await request(app)
      .post('/api/blacklist')
      .set('Authorization', authHeader)
      .send({
        scope: 'GLOBAL',
        entryType: 'DDI_BLOCK',
        phoneOrDdi: '44',
        reason: 'Bloquear DDI UK',
      });
    expect(createBl.status).toBe(200);
    const blId = createBl.body.id;

    const patchBl = await request(app)
      .patch(`/api/blacklist/${blId}`)
      .set('Authorization', authHeader)
      .send({
        scope: 'GLOBAL',
        entryType: 'WHITELIST_EXCEPTION',
        phoneOrDdi: '5511999990000',
        reason: 'Promovido a VIP',
      });
    expect(patchBl.status).toBe(200);
    expect(patchBl.body.success).toBe(true);

    const addUniv = await request(app)
      .post('/api/moderation/universal-list')
      .set('Authorization', authHeader)
      .send({
        listType: 'BLACKLIST',
        matchType: 'DOMAIN',
        patternValue: 'golpe-pix-falso.xyz',
        severity: 'high',
        reason: 'Domínio de phishing reportado',
      });
    expect(addUniv.status).toBe(200);
    expect(addUniv.body.success).toBe(true);
  });
});
