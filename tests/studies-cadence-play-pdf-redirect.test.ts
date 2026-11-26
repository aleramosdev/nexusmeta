import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SqliteAdapter } from '../BD/adapters/SqliteAdapter.js';
import { setDatabaseAdapterOverride } from '../BD/connection.js';
import { createDefaultGroupConfig } from '../BE/config/defaults.js';
import { globalErrorHandler } from '../BE/middlewares/http.middleware.js';
import { communityEngagementRepository } from '../BE/repositories/communityEngagementRepository.js';
import communityEngagementRoutes from '../BE/routes/communityEngagement.routes.js';
import { aiRouterService } from '../BE/services/ai/aiRouterService.js';
import { jwtService } from '../BE/services/security/jwtService.js';
import { botSafetyGuardService } from '../BE/services/whatsapp/botSafetyGuardService.js';
import { economyService } from '../BE/services/whatsapp/economyService.js';
import { emojiGoldService, isTimeInsideWindow } from '../BE/services/whatsapp/emojiGoldService.js';
import type { GroupRecord } from '../BE/services/whatsapp/groupHelper.js';
import { mediaDownloadService } from '../BE/services/whatsapp/mediaDownloadService.js';
import {
  extractGoogleDriveConfirmUrl,
  extractGoogleDriveFolderId,
  isGoogleDriveFolderUrl,
  isValidPdfBuffer,
  normalizeDownloadablePdfUrl,
  parseGoogleDriveEmbeddedHtml,
  parseGoogleDriveIvdHtml,
  pdfFinderService,
} from '../BE/services/whatsapp/pdfFinderService.js';
import { sendQueue } from '../BE/services/whatsapp/sendQueue.js';
import { studyDebateService } from '../BE/services/whatsapp/studyDebateService.js';
import { topicRedirectService } from '../BE/services/whatsapp/topicRedirectService.js';

describe('Plano v5 — Estudos Interativos, Cadência Anti-Repetição, !play MP3/Vídeo, PDFs & Guardião de Tópico', () => {
  let sqliteAdapter: SqliteAdapter;
  let app: express.Express;
  let authHeader = '';

  const tenantId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const userId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const planId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const studyGroupId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const linksGroupId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const studyGroupJid = '120363900000001@g.us';
  const linksGroupJid = '120363900000002@g.us';

  const sentTexts: Array<{ to: string; text: string }> = [];
  const sentRawPayloads: Array<{ to: string; payload: any }> = [];

  function makeGroup(overrides?: Partial<GroupRecord['config']>): GroupRecord {
    const base = createDefaultGroupConfig();
    return {
      id: studyGroupId,
      tenantId,
      groupJid: studyGroupJid,
      communityId: null,
      communityName: 'Comunidade Sabedoria & Estudos',
      adminGroupJid: null,
      name: 'Estudos Oficiais',
      description: 'Grupo dedicado a estudos, debates teóricos e aprendizado coletivo.',
      participantsCount: 38,
      assignedInstanceId: 'chip-v5',
      botIsAdmin: true,
      groupCategory: 'admin_managed',
      customTags: [],
      lastNightState: 'open',
      config: {
        ...base,
        ...overrides,
      },
    };
  }

  function makeMockSock() {
    return {
      sendMessage: vi.fn(async (to: string, payload: any) => {
        sentRawPayloads.push({ to, payload });
        return { key: { id: `wa-msg-${sentRawPayloads.length}`, remoteJid: to } };
      }),
      sendPresenceUpdate: vi.fn(async () => {}),
    };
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

    const univDdl = fs.readFileSync(path.resolve(process.cwd(), 'BD/universalSchema.sqlite.sql'), 'utf-8');
    for (const st of univDdl
      .replace(/--[^\r\n]*/g, '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)) {
      await sqliteAdapter.universalExec(st);
    }

    setDatabaseAdapterOverride(sqliteAdapter);

    await sqliteAdapter.exec(
      `INSERT INTO plans (id, name, slug, price_monthly, max_chips, max_groups, max_communities, ai_monthly_limit, allow_global_ai_key)
       VALUES (?, 'Pro', 'pro', 99, 5, 100, 10, 5000, 1)`,
      [planId]
    );
    await sqliteAdapter.exec(
      `INSERT INTO tenants (id, owner_user_id, name, plan_id, subscription_status, global_settings_json)
       VALUES (?, ?, 'Workspace v5', ?, 'ACTIVE', '{}')`,
      [tenantId, userId, planId]
    );
    await sqliteAdapter.exec(
      `INSERT INTO users (id, username, email, password_hash, name, role, tenant_id, is_active, token_version)
       VALUES (?, 'owner_v5', 'owner@v5.local', 'hash', 'Owner v5', 'TENANT_OWNER', ?, 1, 1)`,
      [userId, tenantId]
    );

    const baseCfg = createDefaultGroupConfig();
    await sqliteAdapter.exec(
      `INSERT INTO whatsapp_groups (id, tenant_id, group_jid, name, description, participants_count, bot_is_admin, bot_role, config_json, invite_url)
       VALUES (?, ?, ?, 'Estudos Oficiais', 'Estudos e debates teóricos', 38, 1, 'ADMIN', ?, 'https://chat.whatsapp.com/ESTUDOS123')`,
      [studyGroupId, tenantId, studyGroupJid, JSON.stringify(baseCfg)]
    );
    await sqliteAdapter.exec(
      `INSERT INTO whatsapp_groups (id, tenant_id, group_jid, name, description, participants_count, bot_is_admin, bot_role, config_json, invite_url)
       VALUES (?, ?, ?, 'Divulgação & Ofertas', 'Troca de links e vendas', 55, 1, 'ADMIN', ?, 'https://chat.whatsapp.com/OFERTAS999')`,
      [linksGroupId, tenantId, linksGroupJid, JSON.stringify(baseCfg)]
    );

    const signed = jwtService.signAccessToken({
      userId,
      role: 'TENANT_OWNER',
      tenantId,
      username: 'owner_v5',
      email: 'owner@v5.local',
      tokenVersion: 1,
    });
    authHeader = `Bearer ${signed.token}`;

    app = express();
    app.use(express.json({ limit: '2mb' }));
    app.use('/api/engagement', communityEngagementRoutes);
    app.use(globalErrorHandler);
  });

  beforeEach(() => {
    sentTexts.length = 0;
    sentRawPayloads.length = 0;
    botSafetyGuardService.invalidateCache();
    vi.restoreAllMocks();
    vi.spyOn(sendQueue, 'sendHumanizedText').mockImplementation(async (_inst, _sock, to, text) => {
      sentTexts.push({ to, text });
      return { key: { id: `study-anchor-${sentTexts.length}`, remoteJid: to, fromMe: true } };
    });
    vi.spyOn(sendQueue, 'editOrSendText').mockImplementation(async (_inst, _sock, to, text, opts) => {
      sentTexts.push({ to, text });
      const key = opts?.editKey?.id ? opts.editKey : { id: `edit-anchor-${sentTexts.length}`, remoteJid: to, fromMe: true };
      return { key, edited: Boolean(opts?.editKey?.id) };
    });
    vi.spyOn(sendQueue, 'enqueue').mockImplementation(async (_inst, task) => await task());
  });

  afterAll(() => {
    setDatabaseAdapterOverride(null);
  });

  it('1. Estudos Interativos: publica estudo, analisa resposta de membro, premia Gold/XP e gera síntese ao encerrar', async () => {
    vi.spyOn(aiRouterService, 'executeGeneration').mockImplementation(async (input) => {
      if (input.requireJson) {
        return {
          text: JSON.stringify({
            title: 'A Simbologia das Ervas na Tradição Histórica',
            body: 'Ao longo dos séculos, diferentes culturas estudaram as propriedades aromáticas e simbólicas das ervas na filosofia natural e na história popular.',
            questions: [
              'Qual planta ou raiz você acha mais fascinante historicamente?',
              'Por que o estudo das raízes históricas ajuda a evitar mitos hoje?',
            ],
          }),
          provider: 'gemini',
          modelId: 'mock-model',
          latencyMs: 12,
        } as any;
      }
      return {
        text: 'Excelente reflexão! Conectar o contexto histórico com a observação crítica realmente enriquece o debate. Quem mais quer complementar?',
        provider: 'gemini',
        modelId: 'mock-model',
        latencyMs: 10,
      } as any;
    });

    const sock = makeMockSock();
    const base = createDefaultGroupConfig();
    const group = makeGroup({
      studies: {
        ...base.studies!,
        enabled: true,
        theme: 'História das Tradições e Ervas',
        rewardGold: 75,
        rewardXp: 40,
      },
      economy: { ...base.economy, enabled: true },
      leveling: { ...base.leveling, enabled: true },
    });

    const published = await studyDebateService.publishStudyForGroup({
      tenantId,
      instanceId: 'chip-v5',
      sock,
      group,
      actorName: 'Admin',
    });
    expect(published.title).toContain('Simbologia das Ervas');
    expect(published.questions).toHaveLength(2);
    expect(sentTexts[0].text).toContain('ESTUDO & DEBATE DO GRUPO');

    const active = await communityEngagementRepository.findActiveStudy(tenantId, studyGroupJid);
    expect(active).toBeTruthy();
    expect(active?.anchor_message_id).toBe('study-anchor-1');

    // Membro responde diretamente à mensagem do estudo
    const replied = await studyDebateService.tryHandleStudyReply({
      tenantId,
      instanceId: 'chip-v5',
      sock,
      group,
      msg: { key: { id: 'm-user-1', remoteJid: studyGroupJid } },
      senderJid: '5511977776666@s.whatsapp.net',
      senderName: 'Marina',
      text: 'Acho incrível como o estudo histórico das ervas preserva memórias culturais antigas!',
      quotedStanzaId: active?.anchor_message_id,
    });
    expect(replied).toBe(true);
    expect(sentTexts[1].text).toContain('Excelente reflexão');
    expect(sentTexts[1].text).toContain('+75');
    expect(sentTexts[1].text).toContain('+40 XP');

    // Encerrar gera síntese e muda status para CONCLUDED
    const concluded = await studyDebateService.concludeActiveStudy({
      tenantId,
      instanceId: 'chip-v5',
      sock,
      group,
    });
    expect(concluded.concluded).toBe(true);
    expect(sentTexts[2].text).toContain('SÍNTESE DO ESTUDO');
    expect(await communityEngagementRepository.findActiveStudy(tenantId, studyGroupJid)).toBeNull();

    // Estudo publicado manualmente deve responder participantes mesmo com agendamento (studies.enabled) desligado
    const manualGroup = makeGroup({
      studies: { ...base.studies!, enabled: false, analyzeMemberReplies: true },
    });
    await studyDebateService.publishStudyForGroup({
      tenantId,
      instanceId: 'chip-v5',
      sock,
      group: manualGroup,
      overrideTheme: 'Filosofia Antiga',
      actorName: 'Admin',
    });
    const manualActive = await communityEngagementRepository.findActiveStudy(tenantId, studyGroupJid);
    const manualReply = await studyDebateService.tryHandleStudyReply({
      tenantId,
      instanceId: 'chip-v5',
      sock,
      group: manualGroup,
      msg: { key: { id: 'm-user-manual', remoteJid: studyGroupJid } },
      senderJid: '5511977776667@s.whatsapp.net',
      senderName: 'Joao',
      text: 'Concordo muito com essa visao sobre filosofia antiga e simbolismo!',
      quotedStanzaId: manualActive?.anchor_message_id,
    });
    expect(manualReply).toBe(true);
    await studyDebateService.concludeActiveStudy({ tenantId, instanceId: 'chip-v5', sock, group: manualGroup });
  });

  it('2. Cadência Anti-Repetição: Emoji Gold bloqueia spam em grupo parado/reinício e !chuva respeita adminOnly e cooldown', async () => {
    expect(isTimeInsideWindow('14:30', '09:00', '22:00')).toBe(true);
    expect(isTimeInsideWindow('03:15', '09:00', '22:00')).toBe(false);

    // Configura grupo com economia e Emoji Gold exigindo 15 mensagens humanas e janela 00:00..23:59
    const cfg = createDefaultGroupConfig();
    cfg.economy.enabled = true;
    cfg.economy.modules.emojiGold = true;
    cfg.economy.emojiGold = {
      ...cfg.economy.emojiGold!,
      enabled: true,
      intervalMinutes: 15,
      maxPerDay: 2,
      minHumanMessagesBetween: 15,
      allowedWindowStart: '00:00',
      allowedWindowEnd: '23:59',
      pauseWhenGroupLocked: true,
    };
    await sqliteAdapter.exec(`UPDATE whatsapp_groups SET config_json = ? WHERE id = ?`, [
      JSON.stringify(cfg),
      studyGroupId,
    ]);

    const sock = makeMockSock();
    // 1º tick após restart inicializa estado persistido sem disparar rajada imediata
    await emojiGoldService.tickGroups(() => ({ instanceId: 'chip-v5', sock }));
    expect(sentTexts).toHaveLength(0);

    // Força last_triggered_at antigo (2h atrás), mas com apenas 3 mensagens humanas -> NÃO deve disparar
    await sqliteAdapter.exec(
      `UPDATE group_auto_event_state SET last_triggered_at = ?, human_msgs_since_last = 3 WHERE group_jid = ? AND event_key = 'emoji_gold'`,
      [new Date(Date.now() - 120 * 60_000).toISOString(), studyGroupJid]
    );
    await emojiGoldService.tickGroups(() => ({ instanceId: 'chip-v5', sock }));
    expect(sentTexts).toHaveLength(0);

    // Atinge 16 mensagens humanas -> AGORA dispara exatamente 1 desafio limpo
    await sqliteAdapter.exec(
      `UPDATE group_auto_event_state SET human_msgs_since_last = 16 WHERE group_jid = ? AND event_key = 'emoji_gold'`,
      [studyGroupJid]
    );
    await emojiGoldService.tickGroups(() => ({ instanceId: 'chip-v5', sock }));
    expect(sentTexts).toHaveLength(1);
    expect(sentTexts[0].text).toContain('CHUVA DE EMOJI GOLD');

    // !chuva com adminOnly=true bloqueia membro comum
    cfg.economy.rainControl = { enabled: true, adminOnly: true, cooldownMinutes: 30, minAmount: 20, maxAmount: 5000 };
    const blockedRain = await economyService.rainGold(
      tenantId,
      studyGroupJid,
      '5511911112222@s.whatsapp.net',
      100,
      5,
      cfg.economy,
      false
    );
    expect(blockedRain.text).toContain('apenas administradores');
  });

  it('3. !play Interativo: registra prévia, aceita escolha 1️⃣ (MP3) ou 2 (Vídeo MP4) e envia buffer real', async () => {
    const sock = makeMockSock();
    const fakeMp3 = Buffer.from('ID3-fake-mp3-audio-payload-1234567890');
    const fakeMp4 = Buffer.from('ftypmp42-fake-video-payload-1234567890');

    vi.spyOn(mediaDownloadService, 'downloadMedia').mockImplementation(async (_q, mode) => {
      if (mode === 'audio') {
        return {
          ok: true,
          kind: 'audio',
          platform: 'youtube',
          url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          title: 'Musica Teste MP3',
          buffer: fakeMp3,
          mimetype: 'audio/mpeg',
          fileName: 'Musica_Teste_MP3.mp3',
        };
      }
      return {
        ok: true,
        kind: 'video',
        platform: 'youtube',
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        title: 'Clipe Teste MP4',
        buffer: fakeMp4,
        mimetype: 'video/mp4',
        fileName: 'Clipe_Teste_MP4.mp4',
      };
    });

    // Garante que --ffmpeg-location nunca passe 'ffmpeg' relativo (bug que causava "ffprobe and ffmpeg not found" no yt-dlp)
    const ffmpegLoc = mediaDownloadService.resolveFfmpegLocationForYtDlp();
    expect(ffmpegLoc).not.toBe('ffmpeg');

    // Sessão aberta com :12 (multi-device) e anchorMessageKey para edição in-place, respondida com keycap emoji 1️⃣
    const playAnchorKey = { id: 'play-anchor-1', remoteJid: studyGroupJid, fromMe: true };
    mediaDownloadService.createPlayChoiceSession({
      tenantId,
      groupJid: studyGroupJid,
      senderJid: '5511988887777:12@s.whatsapp.net',
      anchorMessageKey: playAnchorKey,
      preview: {
        platform: 'youtube',
        query: 'musica teste',
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        title: 'Musica Teste MP3',
        author: 'Canal Oficial',
        durationLabel: '03:32',
      },
    });
    expect(mediaDownloadService.looksLikePlayChoice('1️⃣')).toBe(true);
    expect(mediaDownloadService.looksLikePlayChoice('2')).toBe(true);
    expect(mediaDownloadService.looksLikePlayChoice('bom dia galera')).toBe(false);

    const handledMp3 = await mediaDownloadService.tryHandlePendingPlayChoice({
      tenantId,
      instanceId: 'chip-v5',
      sock,
      groupJid: studyGroupJid,
      msg: { key: { id: 'choice-1', remoteJid: studyGroupJid } },
      senderJid: '5511988887777@s.whatsapp.net',
      text: '1️⃣',
    });
    expect(handledMp3).toBe(true);
    const audioSent = sentRawPayloads.find((p) => p.payload?.audio);
    expect(audioSent?.payload?.mimetype).toBe('audio/mpeg');
    expect(Buffer.isBuffer(audioSent?.payload?.audio)).toBe(true);

    // Nova sessão escolhendo Vídeo ("2")
    mediaDownloadService.createPlayChoiceSession({
      tenantId,
      groupJid: studyGroupJid,
      senderJid: '5511988887777@s.whatsapp.net',
      preview: {
        platform: 'youtube',
        query: 'clipe teste',
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        title: 'Clipe Teste MP4',
      },
    });
    const handledMp4 = await mediaDownloadService.tryHandlePendingPlayChoice({
      tenantId,
      instanceId: 'chip-v5',
      sock,
      groupJid: studyGroupJid,
      msg: { key: { id: 'choice-2', remoteJid: studyGroupJid } },
      senderJid: '5511988887777@s.whatsapp.net',
      text: '2',
    });
    expect(handledMp4).toBe(true);
    const videoSent = sentRawPayloads.find((p) => p.payload?.video);
    expect(videoSent?.payload?.mimetype).toBe('video/mp4');
  });

  it('4. Buscador de PDFs: detecta pedido natural, prioriza link pré-gravado (Google Drive), faz fallback web e valida %PDF-', async () => {
    expect(pdfFinderService.detectNaturalPdfRequest('alguem tem o pdf do manual de ervas?')).toBe('manual de ervas');
    expect(pdfFinderService.detectNaturalPdfRequest('pode mandar o pdf de historia?')).toBe('historia');
    expect(pdfFinderService.detectNaturalPdfRequest('oi tudo bem pessoal')).toBeNull();
    expect(normalizeDownloadablePdfUrl('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/view?usp=sharing')).toBe(
      'https://drive.usercontent.google.com/download?id=1AbCdEfGhIjKlMnOpQrSt&export=download&confirm=t'
    );
    expect(normalizeDownloadablePdfUrl('https://www.dropbox.com/s/abc123/apostila.pdf?dl=0')).toBe(
      'https://www.dropbox.com/s/abc123/apostila.pdf?dl=1'
    );

    const validPdfBytes = Buffer.from(`%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n${'x'.repeat(200)}\n%%EOF`);
    expect(isValidPdfBuffer(validPdfBytes)).toBe(true);
    expect(isValidPdfBuffer(Buffer.from('<html><body>403 Forbidden</body></html>'))).toBe(false);

    // Cadastra link pré-gravado pela API REST (/api/engagement/pdf-sources)
    const createRes = await request(app)
      .post('/api/engagement/pdf-sources')
      .set('Authorization', authHeader)
      .send({
        scopeType: 'GLOBAL',
        title: 'Manual Completo de Ervas e Historia',
        url: 'https://example.org/acervo/manual-ervas.pdf',
        sourceKind: 'direct_pdf',
        tags: ['ervas', 'manual', 'historia'],
      });
    expect(createRes.status).toBe(200);
    expect(createRes.body.success).toBe(true);

    vi.spyOn(pdfFinderService, 'downloadAndVerifyPdf').mockResolvedValue({
      ok: true,
      buffer: validPdfBytes,
      finalUrl: 'https://example.org/acervo/manual-ervas.pdf',
    });

    const sock = makeMockSock();
    const group = makeGroup();
    const handled = await pdfFinderService.handleGroupPdfRequest({
      tenantId,
      instanceId: 'chip-v5',
      sock,
      group,
      msg: { key: { id: 'pdf-req-1', remoteJid: studyGroupJid } },
      senderJid: '5511966665555@s.whatsapp.net',
      senderName: 'Lucas',
      query: 'manual de ervas',
      isCommand: false,
    });
    expect(handled).toBe(true);
    const docSent = sentRawPayloads.find((p) => p.payload?.document);
    expect(docSent?.payload?.mimetype).toBe('application/pdf');
    expect(String(docSent?.payload?.caption)).toContain('Acervo');
  });

  it('5. Guardião de Tópico: conversa e redireciona com link SEM strike nas 2 primeiras vezes e aplica strike na 3ª persistência', async () => {
    const sock = makeMockSock();
    const base = createDefaultGroupConfig();
    const group = makeGroup({
      strikesEnabled: true,
      maxStrikesBeforeKick: 3,
      topicRedirect: {
        enabled: true,
        allowedTopicSummary: 'Apenas estudos teóricos e debates',
        freeWarningsBeforeStrike: 2,
        persistenceWindowHours: 24,
        deleteOnFriendlyWarning: false,
        strikePenaltyOnPersist: 'strike',
        useAiClassifier: false,
        rules: [
          {
            id: 'r-vendas',
            topicLabel: 'Vendas e Divulgação',
            keywords: ['vendo', 'cupom', 'promocao'],
            targetGroupId: linksGroupId,
            targetGroupJid: linksGroupJid,
            targetGroupName: 'Divulgação & Ofertas',
          },
        ],
      },
    });

    const offenderJid = '5511955554444@s.whatsapp.net';

    // 1ª vez: orientação educada + link do grupo certo, 0 strikes!
    const r1 = await topicRedirectService.evaluateAndHandle({
      tenantId,
      instanceId: 'chip-v5',
      sock,
      group,
      msg: { key: { id: 'off-1', remoteJid: studyGroupJid } },
      senderJid: offenderJid,
      senderName: 'Carlos',
      text: 'Vendo cursos em promocao hoje, chama no PV!',
      isAdmin: false,
    });
    expect(r1).toEqual({ handled: true, strikeApplied: false });
    expect(sentTexts[0].text).toContain('Divulgação & Ofertas');
    expect(sentTexts[0].text).toContain('https://chat.whatsapp.com/OFERTAS999');
    expect(sentTexts[0].text).toContain('sem advertência');

    // 2ª vez: última orientação amigável, ainda 0 strikes!
    const r2 = await topicRedirectService.evaluateAndHandle({
      tenantId,
      instanceId: 'chip-v5',
      sock,
      group,
      msg: { key: { id: 'off-2', remoteJid: studyGroupJid } },
      senderJid: offenderJid,
      senderName: 'Carlos',
      text: 'Cupom de desconto imperdível aqui pessoal!',
      isAdmin: false,
    });
    expect(r2).toEqual({ handled: true, strikeApplied: false });
    expect(sentTexts[1].text).toContain('última orientação amigável');

    // 3ª vez (persistiu!): agora sim aplica Strike oficial!
    const r3 = await topicRedirectService.evaluateAndHandle({
      tenantId,
      instanceId: 'chip-v5',
      sock,
      group,
      msg: { key: { id: 'off-3', remoteJid: studyGroupJid } },
      senderJid: offenderJid,
      senderName: 'Carlos',
      text: 'Vendo de novo com cupom exclusivo!',
      isAdmin: false,
    });
    expect(r3).toEqual({ handled: true, strikeApplied: true });
    expect(sentTexts[2].text).toContain('Advertência: *1/3*');

    // Consulta pela API REST confirma os 3 incidentes (2 orientações + 1 strike)
    const incRes = await request(app)
      .get(`/api/engagement/topic-redirects/${studyGroupId}`)
      .set('Authorization', authHeader);
    expect(incRes.status).toBe(200);
    expect(incRes.body.incidents).toHaveLength(3);
    expect(incRes.body.incidents.filter((i: any) => i.strikeApplied)).toHaveLength(1);
  });

  it('6. Google Drive Biblioteca: detecta pastas/atalhos, indexa subpastas recursivas, busca sob demanda e resolve confirm HTML', async () => {
    const driveRootUrl = 'https://drive.google.com/drive/folders/14bKjOaFo1IAph_uwIdhP1gSLK6PAfcIV?usp=sharing';
    expect(isGoogleDriveFolderUrl(driveRootUrl)).toBe(true);
    expect(extractGoogleDriveFolderId(driveRootUrl)).toBe('14bKjOaFo1IAph_uwIdhP1gSLK6PAfcIV');

    // Testa parser embeddedfolderview (atalhos já resolvidos + filtro de não-PDFs + remoção de "· versão 1")
    const embedRootHtml = `
      <div class="flip-entry" id="entry-a"><div class="flip-entry-info">
        <a href="https://drive.google.com/drive/folders/FolderTarget111111111">
          <div class="flip-entry-title">Biblioteca das Sombras</div>
        </a>
      </div></div>
      <div class="flip-entry" id="entry-b"><div class="flip-entry-info">
        <a href="https://drive.google.com/drive/folders/FolderTarot222222222">
          <div class="flip-entry-title">Acervo de Tarot</div>
        </a>
      </div></div>`;
    const parsedRoot = parseGoogleDriveEmbeddedHtml(embedRootHtml);
    expect(parsedRoot.folders).toHaveLength(2);
    expect(parsedRoot.folders[0]).toEqual({ id: 'FolderTarget111111111', title: 'Biblioteca das Sombras' });

    const embedChildHtml = `
      <div class="flip-entry" id="entry-pdf1"><div class="flip-entry-info">
        <a href="https://drive.google.com/file/d/PdfFileIdA1111111111/view?usp=drive_web">
          <img src="https://ssl.gstatic.com/docs/doclist/images/icon_10_pdf_list.png" />
          <div class="flip-entry-title">O Caibalion Completo.pdf · versão 1</div>
        </a>
      </div></div>
      <div class="flip-entry" id="entry-img"><div class="flip-entry-info">
        <a href="https://drive.google.com/file/d/ImgFileIdB2222222222/view">
          <div class="flip-entry-title">capa_bonita.jpg</div>
        </a>
      </div></div>`;
    const parsedChild = parseGoogleDriveEmbeddedHtml(embedChildHtml);
    expect(parsedChild.pdfs).toHaveLength(1);
    expect(parsedChild.pdfs[0].title).toBe('O Caibalion Completo.pdf');
    expect(parsedChild.pdfs[0].url).toContain('drive.usercontent.google.com/download?id=PdfFileIdA1111111111');

    // Testa parser fallback _DRIVE_ivd com atalho (application/vnd.google-apps.shortcut)
    const ivdPayload = JSON.stringify([
      [
        ['ShortcutId001', ['Root'], 'Atalho Grimorios', 'application/vnd.google-apps.shortcut', null, ['RealFolderId999999', null, 'application/vnd.google-apps.folder']],
        ['PdfDirect002222', ['Root'], 'Tratado Hermetico.pdf', 'application/pdf'],
      ],
    ]);
    const ivdHtml = `<script>window['_DRIVE_ivd'] = '${ivdPayload.replace(/'/g, "\\'")}';</script>`;
    const parsedIvd = parseGoogleDriveIvdHtml(ivdHtml);
    expect(parsedIvd.folders).toEqual([{ id: 'RealFolderId999999', title: 'Atalho Grimorios' }]);
    expect(parsedIvd.pdfs[0]?.id).toBe('PdfDirect002222');

    // Testa extração de confirmação HTML de antivírus do Google Drive
    const confirmHtml = `<html><body><form id="download-form" action="https://drive.usercontent.google.com/download" method="get">
      <input type="hidden" name="id" value="BigPdfId1234567890">
      <input type="hidden" name="export" value="download">
      <input type="hidden" name="confirm" value="t">
      <input type="hidden" name="uuid" value="abc-uuid-999">
    </form></body></html>`;
    const confirmUrl = extractGoogleDriveConfirmUrl(
      confirmHtml,
      'https://drive.usercontent.google.com/download?id=BigPdfId1234567890&export=download'
    );
    expect(confirmUrl).toContain('uuid=abc-uuid-999');
    expect(confirmUrl).toContain('confirm=t');

    // Testa cadastro via API: mesmo enviando sourceKind='direct_pdf', Drive folder vira 'directory_page' e indexa recursivamente!
    const embedTarotHtml = `
      <div class="flip-entry" id="entry-tarot"><div class="flip-entry-info">
        <a href="https://drive.google.com/file/d/TarotPdfId333333333/view">
          <div class="flip-entry-title">Guia Pratico de Tarot de Marselha.pdf</div>
        </a>
      </div></div>`;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = String(input);
      if (url.includes('14bKjOaFo1IAph_uwIdhP1gSLK6PAfcIV')) {
        return new Response(embedRootHtml, { status: 200, headers: { 'Content-Type': 'text/html' } });
      }
      if (url.includes('FolderTarget111111111')) {
        return new Response(embedChildHtml, { status: 200, headers: { 'Content-Type': 'text/html' } });
      }
      if (url.includes('FolderTarot222222222')) {
        return new Response(embedTarotHtml, { status: 200, headers: { 'Content-Type': 'text/html' } });
      }
      return new Response('not found', { status: 404 });
    });

    const createRes = await request(app)
      .post('/api/engagement/pdf-sources')
      .set('Authorization', authHeader)
      .send({
        scopeType: 'GLOBAL',
        title: 'BIBLIO TECA Drive',
        url: driveRootUrl,
        sourceKind: 'direct_pdf',
        tags: ['biblioteca', 'ocultismo', 'tarot'],
      });

    expect(createRes.status).toBe(200);
    expect(createRes.body.sourceKind).toBe('directory_page');
    expect(createRes.body.indexedCount).toBe(2);
    expect(createRes.body.scannedFoldersCount).toBe(3);

    // Busca via endpoint test-search deve encontrar "Tarot de Marselha" dentro da subpasta de atalho!
    const testRes = await request(app)
      .post('/api/engagement/pdf-sources/test-search')
      .set('Authorization', authHeader)
      .send({ groupId: studyGroupId, query: 'tarot marselha', allowWebSearch: false });

    expect(testRes.status).toBe(200);
    expect(testRes.body.presetMatches.length).toBeGreaterThanOrEqual(1);
    expect(testRes.body.presetMatches[0].title).toContain('Tarot de Marselha');
    expect(testRes.body.presetMatches[0].sourceLabel).toContain('Acervo de Tarot');

    // v7: Busca tolerante a erro de digitação (fuzzy Damerau-Levenshtein: "marsela" -> "Marselha", "caibalio" -> "Caibalion")
    const fuzzyRes = await request(app)
      .post('/api/engagement/pdf-sources/test-search')
      .set('Authorization', authHeader)
      .send({ groupId: studyGroupId, query: 'caibalio', allowWebSearch: false });
    expect(fuzzyRes.status).toBe(200);
    expect(fuzzyRes.body.presetMatches.length).toBeGreaterThanOrEqual(1);
    expect(fuzzyRes.body.presetMatches[0].title).toContain('Caibalion');

    // v7: Explorador paginado do catálogo (GET /api/engagement/pdf-sources/:id/items)
    const catalogRes = await request(app)
      .get(`/api/engagement/pdf-sources/${createRes.body.id}/items?q=tarot&page=1&limit=10`)
      .set('Authorization', authHeader);
    expect(catalogRes.status).toBe(200);
    expect(catalogRes.body.total).toBe(1);
    expect(catalogRes.body.items[0].title).toContain('Tarot de Marselha');
  });

  it('7. Edição Inteligente In-Place (SendQueue): reaproveita última mensagem do bot e respeita limite de mensagens humanas', async () => {
    vi.restoreAllMocks();
    const calls: any[] = [];
    const sock: any = {
      sendMessage: vi.fn(async (jid: string, payload: any) => {
        calls.push({ jid, payload });
        return { key: { id: `bot-msg-${calls.length}`, remoteJid: jid, fromMe: true } };
      }),
    };
    const testJid = '120363900099999@g.us';
    sendQueue.clearChatAnchor('chip-edit', testJid);

    // 1º envio cria a âncora do chat
    const first = await sendQueue.editOrSendText('chip-edit', sock, testJid, 'Menu Tela 1', {
      reuseChatAnchor: true,
      trackAsChatAnchor: true,
    });
    expect(first?.edited).toBe(false);
    expect(first?.key?.id).toBe('bot-msg-1');

    // 2º envio logo em seguida EDITA a própria mensagem 1 no lugar (zero poluição!)
    const second = await sendQueue.editOrSendText('chip-edit', sock, testJid, 'Menu Tela 2', {
      reuseChatAnchor: true,
      trackAsChatAnchor: true,
    });
    expect(second?.edited).toBe(true);
    expect(calls[1].payload.edit?.id).toBe('bot-msg-1');

    // Após 7 mensagens humanas no chat, o motor envia uma mensagem nova para o usuário não perder a resposta acima
    for (let i = 0; i < 7; i++) sendQueue.noteIncomingChatMessage(testJid);
    const third = await sendQueue.editOrSendText('chip-edit', sock, testJid, 'Menu Tela 3', {
      reuseChatAnchor: true,
      trackAsChatAnchor: true,
    });
    expect(third?.edited).toBe(false);
    expect(calls[2].payload.edit).toBeUndefined();
  });
});
