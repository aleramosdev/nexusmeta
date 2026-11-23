import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SqliteAdapter } from '../BD/adapters/SqliteAdapter.js';
import { setDatabaseAdapterOverride } from '../BD/connection.js';
import { createDefaultGroupConfig } from '../BE/config/defaults.js';
import { globalErrorHandler } from '../BE/middlewares/http.middleware.js';
import analyticsRoutes from '../BE/routes/analytics.routes.js';
import crmRoutes from '../BE/routes/crm.routes.js';
import growthPostsRoutes, { publicShortLinkRouter } from '../BE/routes/growthPosts.routes.js';
import nexusMindRoutes from '../BE/routes/nexusMind.routes.js';
import omnichannelRoutes from '../BE/routes/omnichannel.routes.js';
import vipClubRoutes, { publicVipClubRouter } from '../BE/routes/vipClub.routes.js';
import { nexusMindService } from '../BE/services/ai/nexusMindService.js';
import { analyticsService } from '../BE/services/audit/analyticsService.js';
import { crmService } from '../BE/services/crm/crmService.js';
import { jwtService } from '../BE/services/security/jwtService.js';

describe('E2E HTTP Real (SQLite): Fases 12–17 + IA Própria Evolutiva NexusMind', () => {
  let sqliteAdapter: SqliteAdapter;
  let app: express.Express;
  let authHeader = '';

  const tenantId = 'aaaa1111-1111-4111-8111-111111111111';
  const userId = 'bbbb2222-2222-4222-8222-222222222222';
  const planId = 'cccc3333-3333-4333-8333-333333333333';
  const groupAId = 'dddd4444-4444-4444-8444-444444444444';
  const groupBId = 'eeee5555-5555-4555-8555-555555555555';
  const groupAJid = '120363000100001@g.us';
  const groupBJid = '120363000100002@g.us';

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
       VALUES (?, ?, 'Workspace E2E v3', ?, 'ACTIVE', ?)`,
      [tenantId, userId, planId, JSON.stringify({ ownerJids: ['5511999990001'] })]
    );
    await sqliteAdapter.exec(
      `INSERT INTO users (id, username, email, password_hash, name, role, tenant_id, is_active, token_version)
       VALUES (?, 'owner_v3', 'owner@v3.local', 'hash', 'Owner V3', 'TENANT_OWNER', ?, 1, 1)`,
      [userId, tenantId]
    );

    const cfg = JSON.stringify(createDefaultGroupConfig());
    await sqliteAdapter.exec(
      `INSERT INTO whatsapp_groups (id, tenant_id, group_jid, name, description, participants_count, bot_is_admin, bot_role, config_json, group_category)
       VALUES (?, ?, ?, 'Grupo Futebol & Resenha', 'Regras A', 55, 1, 'ADMIN', ?, 'admin_managed')`,
      [groupAId, tenantId, groupAJid, cfg]
    );
    await sqliteAdapter.exec(
      `INSERT INTO whatsapp_groups (id, tenant_id, group_jid, name, description, participants_count, bot_is_admin, bot_role, config_json, group_category)
       VALUES (?, ?, ?, 'Grupo Ofertas Tech VIP', 'Regras B', 80, 1, 'ADMIN', ?, 'vip_paid')`,
      [groupBId, tenantId, groupBJid, cfg]
    );

    const signed = jwtService.signAccessToken({
      userId,
      role: 'TENANT_OWNER',
      tenantId,
      username: 'owner_v3',
      email: 'owner@v3.local',
      tokenVersion: 1,
    });
    authHeader = `Bearer ${signed.token}`;

    app = express();
    app.use(express.json({ limit: '6mb' }));
    app.use('/vip', publicVipClubRouter);
    app.use('/r', publicShortLinkRouter);
    app.use('/api/vip-club', vipClubRoutes);
    app.use('/api/growth-posts', growthPostsRoutes);
    app.use('/api/crm', crmRoutes);
    app.use('/api/omnichannel', omnichannelRoutes);
    app.use('/api/nexus-mind', nexusMindRoutes);
    app.use('/api/analytics', analyticsRoutes);
    app.use(globalErrorHandler);
  });

  afterAll(() => {
    setDatabaseAdapterOverride(null);
  });

  it('Fase 12 · Clube VIP Automático: cria plano, renderiza /vip/:slug público e concede assinatura manual', async () => {
    const createRes = await request(app)
      .post('/api/vip-club/plans')
      .set('Authorization', authHeader)
      .send({
        name: 'Clube Ofertas Ouro',
        slug: 'clube-ofertas-ouro',
        description: 'Grupo VIP com alertas exclusivos',
        price: 49.9,
        durationDays: 30,
        graceDays: 3,
        targetGroupIds: [groupBId],
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.plan.slug).toBe('clube-ofertas-ouro');
    const vipPlanId = createRes.body.plan.id;

    // Página pública mobile SSR
    const publicHtml = await request(app).get('/vip/clube-ofertas-ouro');
    expect(publicHtml.status).toBe(200);
    expect(publicHtml.text).toContain('Clube Ofertas Ouro');
    expect(publicHtml.text).toContain('49,90');

    // Concessão manual VIP
    const grantRes = await request(app)
      .post('/api/vip-club/subscriptions/grant')
      .set('Authorization', authHeader)
      .send({
        vipPlanId,
        memberName: 'Maria VIP',
        memberPhone: '11988887777',
        days: 30,
      });
    expect(grantRes.status).toBe(200);
    expect(grantRes.body.subscription.status).toBe('ACTIVE');

    const listPlans = await request(app).get('/api/vip-club/plans').set('Authorization', authHeader);
    expect(listPlans.status).toBe(200);
    expect(listPlans.body.stats.activeMembers).toBe(1);
    expect(listPlans.body.stats.estimatedMrr).toBeCloseTo(49.9, 1);
  });

  it('Fase 13 · Postagens v2: rastreia cliques em /r/:code, calcula variante vencedora A/B e reescreve afiliados', async () => {
    const linkA = await request(app)
      .post('/api/growth-posts/links')
      .set('Authorization', authHeader)
      .send({
        targetUrl: 'https://www.amazon.com.br/dp/B09TESTE',
        groupJid: groupBJid,
        groupName: 'Grupo Ofertas Tech VIP',
        variantKey: 'A',
      });
    expect(linkA.status).toBe(201);
    const codeA = linkA.body.link.shortCode;

    const linkB = await request(app)
      .post('/api/growth-posts/links')
      .set('Authorization', authHeader)
      .send({
        targetUrl: 'https://www.amazon.com.br/dp/B09TESTE2',
        groupJid: groupBJid,
        groupName: 'Grupo Ofertas Tech VIP',
        variantKey: 'B',
      });
    expect(linkB.status).toBe(201);
    const codeB = linkB.body.link.shortCode;

    // 1 clique humano na Variante A e 2 cliques humanos na Variante B + 1 preview WhatsApp ignorado
    const redirA = await request(app)
      .get(`/r/${codeA}`)
      .set('User-Agent', 'Mozilla/5.0 (Linux; Android 14)')
      .set('X-Forwarded-For', '200.10.10.1');
    expect(redirA.status).toBe(302);
    expect(redirA.headers.location).toBe('https://www.amazon.com.br/dp/B09TESTE');

    await request(app)
      .get(`/r/${codeB}`)
      .set('User-Agent', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)')
      .set('X-Forwarded-For', '200.10.10.2');
    await request(app)
      .get(`/r/${codeB}`)
      .set('User-Agent', 'Mozilla/5.0 (Windows NT 10.0)')
      .set('X-Forwarded-For', '200.10.10.3');
    // Preview bot do WhatsApp não deve somar clique
    await request(app)
      .get(`/r/${codeA}`)
      .set('User-Agent', 'WhatsApp/2.24.10')
      .set('X-Forwarded-For', '200.10.10.99');

    const ana = await request(app).get('/api/growth-posts/links/analytics').set('Authorization', authHeader);
    expect(ana.status).toBe(200);
    expect(ana.body.analytics.totalClicks).toBe(3);
    expect(ana.body.analytics.winningVariant).toBe('B');

    // Teste de reescrita de links de afiliado (Amazon, ML, Shopee)
    const rw = await request(app)
      .post('/api/growth-posts/cloner/test-rewrite')
      .set('Authorization', authHeader)
      .send({
        sampleText:
          'Promo Amazon https://www.amazon.com.br/dp/B09ABC?tag=outro-20 e Shopee https://shopee.com.br/produto-i.1.2?sub_id=velho',
        affiliateTags: { amazonTag: 'nexuswa-20', shopeeSubId: 'nexus_sub' },
      });
    expect(rw.status).toBe(200);
    expect(rw.body.replacedCount).toBe(2);
    expect(rw.body.rewrittenText).toContain('tag=nexuswa-20');
    expect(rw.body.rewrittenText).toContain('sub_id=nexus_sub');
    expect(rw.body.rewrittenText).not.toContain('outro-20');
  });

  it('Fase 14 · CRM 360°: cria lead, move Kanban, ativa Handoff pausando IA e cria /macro', async () => {
    const createLead = await request(app)
      .post('/api/crm/contacts')
      .set('Authorization', authHeader)
      .send({
        name: 'Lucas Comprador',
        phone: '11977776666',
        stage: 'NEW',
        tags: ['quente', 'vip'],
      });
    expect(createLead.status).toBe(201);
    const contactId = createLead.body.contact.id;
    const contactJid = createLead.body.contact.contactJid;

    const patchLead = await request(app)
      .patch(`/api/crm/contacts/${contactId}`)
      .set('Authorization', authHeader)
      .send({ stage: 'NEGOTIATING', lifetimeValue: 299.9 });
    expect(patchLead.status).toBe(200);
    expect(patchLead.body.contact.stage).toBe('NEGOTIATING');

    // Handoff pausa IA por 45 minutos
    const handoffOn = await request(app)
      .post(`/api/crm/contacts/${contactId}/handoff`)
      .set('Authorization', authHeader)
      .send({ pauseMinutes: 45 });
    expect(handoffOn.status).toBe(200);
    expect(handoffOn.body.contact.aiPausedNow).toBe(true);
    expect(await crmService.isAiPausedForContact(tenantId, contactJid)).toBe(true);

    // Devolver para IA
    const handoffOff = await request(app)
      .post(`/api/crm/contacts/${contactId}/handoff`)
      .set('Authorization', authHeader)
      .send({ pauseMinutes: 0 });
    expect(handoffOff.status).toBe(200);
    expect(handoffOff.body.contact.aiPausedNow).toBe(false);
    expect(await crmService.isAiPausedForContact(tenantId, contactJid)).toBe(false);

    // Ficha 360 e quick reply
    const p360 = await request(app).get(`/api/crm/contacts/${contactId}`).set('Authorization', authHeader);
    expect(p360.status).toBe(200);
    expect(p360.body.contact.name).toBe('Lucas Comprador');

    const qr = await request(app)
      .post('/api/crm/quick-replies')
      .set('Authorization', authHeader)
      .send({ shortcut: 'pixvip', title: 'Chave PIX VIP', messageText: 'Acesse o link do Clube VIP!' });
    expect(qr.status).toBe(201);
  });

  it('Fase 15 · Omnichannel: cria canal Telegram com segredo encriptado e valida X-Telegram-Bot-Api-Secret-Token', async () => {
    const chRes = await request(app)
      .post('/api/omnichannel/channels')
      .set('Authorization', authHeader)
      .send({
        platform: 'telegram',
        name: 'Bot Telegram Oficial',
        botTokenOrWebhookUrl: '987654321:AAFakeTelegramBotTokenForTestOnly',
        defaultChatId: '-100555666777',
      });
    expect(chRes.status).toBe(201);
    expect(chRes.body.channel.hasCredentials).toBe(true);
    // Nunca vaza credencial bruta no DTO
    expect(JSON.stringify(chRes.body.channel)).not.toContain('AAFakeTelegramBotTokenForTestOnly');
    const channelId = chRes.body.channel.id;
    const webhookSecret = chRes.body.webhookSecret;
    expect(typeof webhookSecret).toBe('string');

    // Cria ponte WA <-> Telegram
    const brRes = await request(app)
      .post('/api/omnichannel/bridges')
      .set('Authorization', authHeader)
      .send({
        name: 'Ponte Futebol -> Telegram',
        waGroupJid: groupAJid,
        waGroupName: 'Grupo Futebol & Resenha',
        remoteChannelId: channelId,
        remoteChatId: '-100555666777',
        direction: 'bidirectional',
      });
    expect(brRes.status).toBe(201);

    // Webhook Telegram com secret inválido -> 401
    const badWh = await request(app)
      .post(`/api/omnichannel/telegram-webhook/${channelId}`)
      .set('X-Telegram-Bot-Api-Secret-Token', 'secret-errado')
      .send({ message: { chat: { id: -100555666777 }, text: 'Oi do Telegram' } });
    expect(badWh.status).toBe(401);

    // Webhook Telegram com secret válido -> 200
    const okWh = await request(app)
      .post(`/api/omnichannel/telegram-webhook/${channelId}`)
      .set('X-Telegram-Bot-Api-Secret-Token', webhookSecret)
      .send({ message: { chat: { id: -100555666777 }, from: { first_name: 'Carlos' }, text: 'Oi do Telegram' } });
    expect(okWh.status).toBe(200);
    expect(okWh.body.success).toBe(true);
  });

  it('Fase 16 + NexusMind: isola memórias por grupo p/ membros, unifica Admin Cross-Group, gera Meme WebP e importa RAG', async () => {
    const adminJid = '5511999990001@s.whatsapp.net';
    const memberAJid = '5511911112222@s.whatsapp.net';

    // 1. Membro comum fala de futebol e gíria "brabo" no Grupo A
    await nexusMindService.observeGroupMessage({
      tenantId,
      groupJid: groupAJid,
      groupName: 'Grupo Futebol & Resenha',
      senderJid: memberAJid,
      senderName: 'Pedro Resenha',
      isSenderAdmin: false,
      text: 'Cara, o Flamengo jogou brabo demais ontem no campeonato de futebol kkkk!',
    });

    // 2. Mesmo Admin conversa no Grupo A sobre tecnologia e IA
    await nexusMindService.observeGroupMessage({
      tenantId,
      groupJid: groupAJid,
      groupName: 'Grupo Futebol & Resenha',
      senderJid: adminJid,
      senderName: 'Ale Admin',
      isSenderAdmin: true,
      text: 'Pessoal, estou configurando o servidor com código Rust e inteligência artificial!',
    });

    // 3. Mesmo Admin agora fala no Grupo B (OUTRO GRUPO) — NexusMind deve reconhecê-lo across groups!
    const ctxAdminInB = await nexusMindService.buildMemoryContextForPrompt({
      tenantId,
      groupJid: groupBJid,
      groupName: 'Grupo Ofertas Tech VIP',
      senderJid: adminJid,
      senderName: 'Ale Admin',
      isSenderAdmin: true,
      adminCrossGroupMemory: true,
    });
    expect(ctxAdminInB.promptBlock).toContain('IDENTIDADE CROSS-GROUP DO ADMIN RECONHECIDA');
    expect(ctxAdminInB.promptBlock).toContain('Ale Admin');
    expect(ctxAdminInB.promptBlock).toContain('tecnologia e IA');
    // E o Grupo B NÃO deve vazar gírias/memórias do Grupo A!
    expect(ctxAdminInB.promptBlock).not.toContain('brabo');
    expect(ctxAdminInB.promptBlock).not.toContain('Pedro Resenha');

    // 4. Membro do Grupo A entrando no Grupo B NÃO deve herdar memória do Grupo A!
    const ctxMemberInB = await nexusMindService.buildMemoryContextForPrompt({
      tenantId,
      groupJid: groupBJid,
      groupName: 'Grupo Ofertas Tech VIP',
      senderJid: memberAJid,
      senderName: 'Pedro Resenha',
      isSenderAdmin: false,
      adminCrossGroupMemory: true,
    });
    expect(ctxMemberInB.promptBlock).not.toContain('futebol');
    expect(ctxMemberInB.promptBlock).not.toContain('brabo');

    // 5. Gerar Meme WebP 512x512 via HTTP a partir da memória real do Grupo A
    const memeRes = await request(app)
      .post('/api/nexus-mind/memes/generate')
      .set('Authorization', authHeader)
      .send({
        groupJid: groupAJid,
        groupName: 'Grupo Futebol & Resenha',
        topic: 'Quando o grupo começa a resenha do futebol',
        renderSticker: true,
      });
    expect(memeRes.status).toBe(200);
    expect(memeRes.body.moment.momentType).toBe('meme');
    expect(typeof memeRes.body.stickerBase64).toBe('string');
    expect(memeRes.body.stickerBase64).toMatch(/^data:image\/webp;base64,/);
    const rawB64 = memeRes.body.stickerBase64.replace(/^data:image\/webp;base64,/, '');
    const webpBuf = Buffer.from(rawB64, 'base64');
    // Assinatura RIFF....WEBP
    expect(webpBuf.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(webpBuf.subarray(8, 12).toString('ascii')).toBe('WEBP');

    // 6. Simulador do cérebro interno (0 tokens, sem API key)
    const simRes = await request(app)
      .post('/api/nexus-mind/simulate')
      .set('Authorization', authHeader)
      .send({
        groupJid: groupAJid,
        groupName: 'Grupo Futebol & Resenha',
        senderJid: adminJid,
        senderName: 'Ale Admin',
        isSenderAdmin: true,
        messageText: 'O que você sabe sobre mim e sobre o grupo?',
      });
    expect(simRes.status).toBe(200);
    expect(simRes.body.replyText).toContain('Ale');
    expect(simRes.body.replyText.toLowerCase()).toContain('admin');
    expect(simRes.body.replyText.length).toBeGreaterThan(25);

    // 7. RAG Import File (Markdown)
    const mdB64 = Buffer.from('# FAQ Oficial\nNosso suporte funciona de segunda a sexta das 9h as 18h.', 'utf-8').toString(
      'base64'
    );
    const ragRes = await request(app)
      .post('/api/nexus-mind/rag/import-file')
      .set('Authorization', authHeader)
      .send({
        filename: 'faq-oficial.md',
        contentBase64: mdB64,
        groupJid: groupAJid,
      });
    expect(ragRes.status).toBe(201);
    expect(ragRes.body.chars).toBeGreaterThan(20);
  });

  it('Fase 17 · Analytics Executivo: consolida mensagens/entradas/saídas, Heatmap 7x24, Churn e Melhores Horários', async () => {
    await analyticsService.trackEvent(tenantId, groupAJid, 'messages', 120);
    await analyticsService.trackEvent(tenantId, groupAJid, 'joins', 10);
    await analyticsService.trackEvent(tenantId, groupAJid, 'leaves', 2);
    await analyticsService.trackEvent(tenantId, groupBJid, 'messages', 45);
    await analyticsService.trackEvent(tenantId, groupBJid, 'commands', 8);

    const dashRes = await request(app)
      .get('/api/analytics/executive?days=30')
      .set('Authorization', authHeader);
    expect(dashRes.status).toBe(200);
    const d = dashRes.body.dashboard;
    expect(d.totals.messages).toBe(165);
    expect(d.totals.joins).toBe(10);
    expect(d.totals.leaves).toBe(2);
    expect(d.totals.netGrowth).toBe(8);
    expect(d.totals.churnRatePct).toBe(20);
    expect(d.totals.trackedClicks).toBe(3);
    expect(d.totals.vipActiveMembers).toBe(1);
    expect(d.totals.nexusMindMemories).toBeGreaterThanOrEqual(1);
    expect(d.heatmap).toHaveLength(7);
    expect(d.heatmap[0].hours).toHaveLength(24);
    expect(d.bestPostingHours.length).toBeGreaterThanOrEqual(1);
    expect(d.topGroups[0].groupName).toBe('Grupo Futebol & Resenha');
  });
});
