import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultGroupConfig } from '../BE/config/defaults.js';
import { automationExtrasService } from '../BE/services/whatsapp/automationExtrasService.js';
import { casinoService } from '../BE/services/whatsapp/casinoService.js';
import { commandRouter } from '../BE/services/whatsapp/commandRouter.js';
import { commandService, DEFAULT_SYSTEM_COMMANDS } from '../BE/services/whatsapp/commandService.js';
import { economyService } from '../BE/services/whatsapp/economyService.js';
import { emojiGoldService } from '../BE/services/whatsapp/emojiGoldService.js';
import { gamesChatService } from '../BE/services/whatsapp/gamesChatService.js';
import { type GroupRecord } from '../BE/services/whatsapp/groupHelper.js';
import { groupModulesCommandHandler } from '../BE/services/whatsapp/groupModulesCommandHandler.js';
import { mediaDownloadService } from '../BE/services/whatsapp/mediaDownloadService.js';
import { mediaStickerToolsService } from '../BE/services/whatsapp/mediaStickerToolsService.js';
import { moderationEngine } from '../BE/services/whatsapp/moderationEngine.js';
import { x9Service } from '../BE/services/whatsapp/x9Service.js';
import { paymentService } from '../BE/services/billing/paymentService.js';

const { memState } = vi.hoisted(() => ({
  memState: {
    gameSessions: new Map<string, any>(),
    ecoUsers: new Map<string, any>(),
    inventory: new Map<string, any>(),
    market: new Map<string, any>(),
    vaults: new Map<string, any>(),
    rentals: new Map<string, any>(),
    rentalHistory: [] as any[],
    payments: new Map<string, any>(),
    logs: [] as any[],
  },
}));

vi.mock('../BD/connection.js', () => ({
  getDialect: () => 'sqlite',
  query: vi.fn(async () => []),
  exec: vi.fn(async () => ({ affectedRows: 1 })),
  withTransaction: vi.fn(async (fn: any) =>
    fn({
      query: vi.fn(async () => []),
      exec: vi.fn(async () => ({ affectedRows: 1 })),
    })
  ),
}));

vi.mock('../BE/repositories/socialGamesRepository.js', () => ({
  socialGamesRepository: {
    findActiveGameSession: vi.fn(async (_t: string, g: string, gameType: string) => {
      const k = `${g}:${gameType}`;
      return memState.gameSessions.get(k) || null;
    }),
    createGameSession: vi.fn(async (p: any) => {
      const k = `${p.groupJid}:${p.gameType}`;
      memState.gameSessions.set(k, {
        id: p.id,
        tenant_id: p.tenantId,
        group_jid: p.groupJid,
        game_type: p.gameType,
        player_jid: p.playerJid,
        state_json: p.stateJson,
        status: 'active',
      });
    }),
    updateGameSession: vi.fn(async (id: string, stateJson: string, finished: boolean) => {
      for (const [k, row] of memState.gameSessions.entries()) {
        if (row.id === id) {
          if (finished) memState.gameSessions.delete(k);
          else memState.gameSessions.set(k, { ...row, state_json: stateJson });
        }
      }
    }),
  },
}));

vi.mock('../BE/repositories/economyRepository.js', () => ({
  economyRepository: {
    transaction: vi.fn(async (fn: any) => fn({})),
    findUser: vi.fn(async (t: string, g: string, m: string) => memState.ecoUsers.get(`${t}:${g}:${m}`) || null),
    insertUser: vi.fn(async (p: any) => {
      const id = p.id || `eco-${memState.ecoUsers.size + 1}`;
      memState.ecoUsers.set(`${p.tenantId}:${p.groupJid}:${p.memberJid}`, {
        id,
        tenant_id: p.tenantId,
        group_jid: p.groupJid,
        member_jid: p.memberJid,
        member_name: p.memberName,
        wallet: 500,
        bank: 0,
        energy: p.maxEnergy || 100,
        faucet_today: 0,
        faucet_date: '',
        xp_boost_multiplier: 1,
      });
      return id;
    }),
    updateMemberName: vi.fn(async () => {}),
    setFaucet: vi.fn(async () => {}),
    setWallet: vi.fn(async (id: string, nextWallet: number) => {
      for (const u of memState.ecoUsers.values()) {
        if (u.id === id) u.wallet = nextWallet;
      }
    }),
    insertLedgerEntry: vi.fn(async () => {}),
    addInventoryItem: vi.fn(async (p: any) => {
      const k = `${p.tenantId}:${p.groupJid}:${p.memberJid}:${p.itemId.toLowerCase()}`;
      const existing = memState.inventory.get(k);
      if (existing) existing.quantity += p.quantity || 1;
      else {
        memState.inventory.set(k, {
          id: `inv-${memState.inventory.size + 1}`,
          tenant_id: p.tenantId,
          group_jid: p.groupJid,
          member_jid: p.memberJid,
          item_id: p.itemId,
          item_name: p.itemName,
          quantity: p.quantity || 1,
        });
      }
    }),
    findInventoryItemByKeyOrName: vi.fn(async (t: string, g: string, m: string, q: string) => {
      const norm = q.toLowerCase().trim();
      for (const row of memState.inventory.values()) {
        if (
          row.tenant_id === t &&
          row.group_jid === g &&
          row.member_jid === m &&
          row.quantity > 0 &&
          (row.item_id.toLowerCase() === norm || row.item_name.toLowerCase() === norm)
        ) {
          return row;
        }
      }
      return null;
    }),
    listInventory: vi.fn(async (t: string, g: string, m: string) =>
      Array.from(memState.inventory.values()).filter(
        (r) => r.tenant_id === t && r.group_jid === g && r.member_jid === m && r.quantity > 0
      )
    ),
    decrementInventoryItem: vi.fn(async (id: string) => {
      for (const [k, row] of memState.inventory.entries()) {
        if (row.id === id) {
          if (row.quantity <= 1) memState.inventory.delete(k);
          else row.quantity -= 1;
        }
      }
    }),
    createMarketListing: vi.fn(async (p: any) => {
      memState.market.set(p.id, { ...p, seller_jid: p.sellerJid, item_id: p.itemId, item_name: p.itemName, status: 'active' });
    }),
    findActiveMarketListing: vi.fn(async (_t: string, _g: string, code: string) => memState.market.get(code) || null),
    markMarketListingSold: vi.fn(async (id: string) => {
      const r = memState.market.get(id);
      if (r) r.status = 'sold';
    }),
    listActiveMarketListings: vi.fn(async () => Array.from(memState.market.values()).filter((m) => m.status === 'active')),
    ensureVault: vi.fn(async (t: string, g: string) => {
      const k = `${t}:${g}`;
      if (!memState.vaults.has(k)) {
        memState.vaults.set(k, { vault_balance: 500, jackpot_balance: 100, lottery_pot: 0, lottery_tickets_json: '[]' });
      }
    }),
    getVault: vi.fn(async (t: string, g: string) => memState.vaults.get(`${t}:${g}`) || null),
    addVaultBalance: vi.fn(async (t: string, g: string, delta: number) => {
      const v = memState.vaults.get(`${t}:${g}`);
      if (v) v.vault_balance += delta;
    }),
    listRecentOtherMembers: vi.fn(async () => [{ member_jid: '5511888887777@s.whatsapp.net' }]),
  },
}));

vi.mock('../BE/repositories/inboxRepository.js', () => ({
  inboxRepository: {
    findGroupRental: vi.fn(async (t: string, g: string) => memState.rentals.get(`${t}:${g}`) || null),
    renewGroupRentalTx: vi.fn(async (p: any) => {
      const k = `${p.tenantId}:${p.groupJid}`;
      const newExpiresAt = new Date(Date.now() + (p.daysAdded || 30) * 86400000).toISOString();
      memState.rentals.set(k, { id: 'ren-1', group_jid: p.groupJid, status: 'active', expires_at: newExpiresAt });
      memState.rentalHistory.push({ ...p, newExpiresAt });
      return { previousExpiresAt: null, newExpiresAt, historyId: 'hist-1' };
    }),
    listGroupRentalHistory: vi.fn(async () => memState.rentalHistory),
    insertInboxMessage: vi.fn(async () => 'inbox-1'),
  },
}));

vi.mock('../BE/repositories/billingRepository.js', () => ({
  billingRepository: {
    insertPayment: vi.fn(async (p: any) => {
      memState.payments.set(p.id, {
        ...p,
        tenant_id: p.tenantId,
        metadata_json: p.metadataJson,
        external_id: p.externalId,
      });
    }),
    findPaymentById: vi.fn(async (id: string) => memState.payments.get(id) || null),
    approveOnlyPayment: vi.fn(async (id: string) => {
      const p = memState.payments.get(id);
      if (!p || p.status === 'approved') return false;
      p.status = 'approved';
      return true;
    }),
    findTenantOwnerEmail: vi.fn(async () => ({ email: 'owner@nexuswa.com.br', name: 'Owner' })),
    findSuperAdminProviderEncryptedKey: vi.fn(async () => null),
  },
}));

vi.mock('../BE/services/tenantService.js', () => ({
  tenantService: {
    getById: vi.fn(async () => ({
      tenant: {
        id: 't-ev4',
        planId: 'plan-pro',
        alertWhatsappPhone: '5511999998888',
        globalSettings: {
          ownerJids: ['5511999990001'],
          antiPvMode: 'warn_and_block',
          cooldownsConfig: { globalSeconds: 0, byCategory: {}, byCommand: {} },
          customBotTexts: {},
        },
      },
      plan: { id: 'plan-pro', name: 'Pro' },
    })),
  },
}));

vi.mock('../BE/repositories/moderationRepository.js', () => ({
  moderationRepository: {
    findActiveMute: vi.fn(async () => null),
    upsertMute: vi.fn(async () => {}),
    listActiveGroupMutes: vi.fn(async () => []),
  },
}));

vi.mock('../BE/repositories/groupsRepository.js', () => ({
  groupsRepository: {
    getOrIncrementStrike: vi.fn(async () => ({ warnsCount: 1 })),
    updateGroupConfigByJid: vi.fn(async () => {}),
  },
}));

vi.mock('../BE/services/audit/logService.js', () => ({
  logService: {
    record: vi.fn(async (entry: any) => {
      memState.logs.push(entry);
    }),
  },
}));

describe('Paridade Completa Salientekill/ESDEATH-RUST v4.11 (EV4)', () => {
  const makeGroup = (): GroupRecord => {
    const cfg = createDefaultGroupConfig();
    cfg.botEnabled = true;
    cfg.economy.enabled = true;
    cfg.fun.enabled = true;
    cfg.x9 = {
      enabled: true,
      notifyDeleted: true,
      notifyEdited: true,
      notifyPromoted: true,
      notifyDemoted: true,
      notifyPinned: true,
      notifyLinkChanged: true,
      notifyJoinApproval: true,
    };
    return {
      id: 'g-ev4',
      tenantId: 't-ev4',
      groupJid: '120363000999888@g.us',
      communityId: null,
      communityName: 'Comunidade EV4',
      adminGroupJid: null,
      name: 'Grupo EV4 Oficial',
      description: 'Regras EV4',
      participantsCount: 40,
      assignedInstanceId: 'inst-1',
      botIsAdmin: true,
      config: cfg,
      lastNightState: null,
    };
  };

  beforeEach(() => {
    memState.gameSessions.clear();
    memState.ecoUsers.clear();
    memState.inventory.clear();
    memState.market.clear();
    memState.vaults.clear();
    memState.rentals.clear();
    memState.rentalHistory = [];
    memState.payments.clear();
    memState.logs = [];
  });

  it('1. Envia saudação em áudio PTT nativo (MP3 real de BE/data/modules/audios/) com presence recording', async () => {
    const grp = makeGroup();
    grp.config.greeting = {
      enabled: true,
      sendAudio: true,
      voiceStyle: 'preset_audio',
      cooldownMinutes: 30,
      morningMessage: 'Bom dia {mencao}!',
      afternoonMessage: 'Boa tarde {mencao}!',
      nightMessage: 'Boa noite {mencao}!',
    };

    const sent: any[] = [];
    const presences: string[] = [];
    const sock = {
      sendPresenceUpdate: vi.fn(async (p: string) => presences.push(p)),
      sendMessage: vi.fn(async (_jid: string, payload: any) => sent.push(payload)),
    };

    const handled = await automationExtrasService.handleGreeting({
      instanceId: 'inst-1',
      sock,
      group: grp,
      senderJid: '5511912345678@s.whatsapp.net',
      senderName: 'Lucas',
      text: 'Bom dia pessoal!',
    });

    expect(handled).toBe(true);
    expect(presences).toContain('recording');
    expect(sent.length).toBe(1);
    expect(Buffer.isBuffer(sent[0].audio)).toBe(true);
    expect(sent[0].audio.length).toBeGreaterThan(10_000);
    expect(sent[0].ptt).toBe(true);
  });

  it('2. Injeta EXIF Pack/Autor em WebP de BE/data/modules/figs/ e suporta detect/anti-SSRF de mídia', async () => {
    const stickerBuf = await mediaStickerToolsService.createThemedStickerWebp('figpronta', {
      packName: 'PackEV4Teste',
      authorName: 'BotAutorEV4',
    });
    expect(stickerBuf.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(stickerBuf.subarray(8, 12).toString('ascii')).toBe('WEBP');
    expect(stickerBuf.toString('utf8')).toContain('EXIF');
    expect(stickerBuf.toString('utf8')).toContain('PackEV4Teste');
    expect(stickerBuf.toString('utf8')).toContain('BotAutorEV4');

    const detected = mediaDownloadService.extractMediaUrlFromText(
      'confira esse link https://www.tiktok.com/@creator/video/7123456',
      ['tiktok', 'instagram']
    );
    expect(detected?.platform).toBe('tiktok');

    const ssrfBlocked = mediaDownloadService.detectPlatformFromUrl('http://127.0.0.1:8080/tiktok.com');
    expect(ssrfBlocked).toBeNull();
    const dlBlocked = await mediaDownloadService.downloadMedia('http://169.254.169.254/latest/meta-data');
    expect(dlBlocked.ok).toBe(false);
    expect(dlBlocked.platform).toBe('blocked');
  });

  it('3. Executa jogos interativos reais por turnos (!velha, !damas, !akinator)', async () => {
    const p1 = '5511999990001@s.whatsapp.net';
    const p2 = '5511888880002@s.whatsapp.net';
    const grpJid = '120363000999888@g.us';

    // !velha contra bot com jogada na casa 5
    const vStart = await gamesChatService.playVelha('t-ev4', grpJid, p1, 'bot', null);
    expect(vStart.text).toContain('JOGO DA VELHA INICIADO');
    const vMove = await gamesChatService.playVelha('t-ev4', grpJid, p1, '5', null);
    expect(vMove.text).toContain('❌');
    expect(vMove.text).toContain('⭕');
    const vStop = await gamesChatService.playVelha('t-ev4', grpJid, p1, 'sair', null);
    expect(vStop.text).toContain('encerrada');

    // !damas 1v1 com movimento A3 -> B4 (r=5,c=0 -> r=4,c=1, casa escura valida) e troca de turno para P2
    const dStart = await gamesChatService.playDamas('t-ev4', grpJid, p1, [], p2);
    expect(dStart.text).toContain('DAMAS INICIADO');
    const dMove = await gamesChatService.playDamas('t-ev4', grpJid, p1, ['A3', 'B4'], null);
    expect(dMove.text).toContain('Vez de @5511888880002');
    // P1 tentar jogar fora da vez deve bloquear
    const dOutOfTurn = await gamesChatService.playDamas('t-ev4', grpJid, p1, ['C3', 'D4'], null);
    expect(dOutOfTurn.text).toContain('Aguarde a jogada');

    // !akinator em arvore de perguntas
    const akStart = await gamesChatService.playAkinator('t-ev4', grpJid, p1, '');
    expect(akStart).toContain('Pergunta 1');
    const akAns1 = await gamesChatService.playAkinator('t-ev4', grpJid, p1, 'sim');
    expect(akAns1).toContain('Pergunta 2');
  });

  it('4. Economia completa: rpg_item vai ao inventário para !mercado vender, !cofre admin e Emoji Gold', async () => {
    const grp = makeGroup();
    const adminJid = '5511999990001@s.whatsapp.net';
    const eco = grp.config.economy;
    eco.customShopItems = [
      {
        id: 'c-espada',
        code: 'espadalendaria',
        name: 'Espada Lendária',
        itemName: 'Espada Lendária',
        category: 'rpg',
        description: 'Item RPG negociável',
        price: 150,
        effect: 'rpg_item',
        enabled: true,
      },
    ];

    // Credita carteira inicial real para o usuario antes da compra
    await economyService.addWallet('t-ev4', grp.groupJid, adminJid, 500, 'seed', 'Saldo inicial', eco);

    // Sem item -> recusa venda no mercado
    const failMarket = await economyService.handleMarket('t-ev4', grp.groupJid, adminJid, 'vender', 'espadalendaria', '300', eco);
    expect(failMarket).toContain('não possui');

    // Compra rpg_item -> entra no inventario -> vende no mercado real!
    const buyMsg = await economyService.buyShopItem('t-ev4', grp.groupJid, adminJid, 'espadalendaria', eco);
    expect(buyMsg).toContain('inventário');
    const okMarket = await economyService.handleMarket('t-ev4', grp.groupJid, adminJid, 'vender', 'espadalendaria', '300', eco);
    expect(okMarket).toContain('ITEM ANUNCIADO NO MERCADO');

    // Admin retira do cofre comunitario
    const withdrawDenied = await economyService.handleVault('t-ev4', grp.groupJid, adminJid, 'retirar', '100', eco, false);
    expect(withdrawDenied).toContain('Apenas administradores');
    const withdrawOk = await economyService.handleVault('t-ev4', grp.groupJid, adminJid, 'retirar', '100', eco, true);
    expect(withdrawOk).toContain('retirou *100');

    // Caixa Misteriosa com config goldconfigs.json
    const boxRes = await casinoService.playMysteryBox('t-ev4', grp.groupJid, adminJid, 2, 20, eco);
    expect(boxRes).toContain('CAIXA MISTERIOSA');

    // Emoji Gold spawn & captura instantanea
    const sent: any[] = [];
    const sock = { sendMessage: vi.fn(async (_j: string, p: any) => sent.push(p)) };
    const spawned = await emojiGoldService.spawnChallengeForGroup({
      tenantId: 't-ev4',
      instanceId: 'inst-1',
      sock,
      group: grp,
    });
    const hit = await emojiGoldService.tryHandleIncomingMessage({
      tenantId: 't-ev4',
      instanceId: 'inst-1',
      sock,
      group: grp,
      senderJid: adminJid,
      senderName: 'Admin',
      text: spawned.emoji,
    });
    expect(hit).toBe(true);
    expect(sent.some((s) => String(s.text || '').includes('EMOJI GOLD CAPTURADO'))).toBe(true);
  });

  it('5. Punição individual por proteção, Modo X9 completo e Renovação PIX de aluguel do grupo', async () => {
    const grp = makeGroup();
    grp.config.extraProtections.antiPoll = true;
    grp.config.extraProtections.punishments = {
      antiPoll: 'delete',
      antiPayment: 'mute',
    };
    const sent: any[] = [];
    const deletedKeys: any[] = [];
    const sock = {
      sendMessage: vi.fn(async (_j: string, payload: any) => {
        if (payload?.delete) deletedKeys.push(payload.delete);
        else sent.push(payload);
      }),
    };

    // Enquete com punição individual "delete": apaga sem spam de aviso no chat
    const pollRes = await moderationEngine.handleGroupMessage({
      tenantId: 't-ev4',
      instanceId: 'inst-1',
      sock,
      group: grp,
      msg: { key: { id: 'poll-1', remoteJid: grp.groupJid }, message: { pollCreationMessage: { name: 'Teste' } } },
      senderJid: '5511911112222@s.whatsapp.net',
      senderName: 'Membro',
      text: '',
      isAdmin: false,
    });
    expect(pollRes.blocked).toBe(true);
    expect(deletedKeys.length).toBe(1);
    expect(sent.length).toBe(0);

    // X9: pinned + link_changed + join_approved
    await x9Service.onGroupEvent({
      instanceId: 'inst-1',
      sock,
      group: grp,
      eventType: 'pinned',
      detail: 'Mensagem fixada por teste',
    });
    await x9Service.onGroupEvent({
      instanceId: 'inst-1',
      sock,
      group: grp,
      eventType: 'link_changed',
      detail: 'Link alterado por teste',
    });
    await x9Service.onGroupEvent({
      instanceId: 'inst-1',
      sock,
      group: grp,
      eventType: 'join_approved',
      detail: 'Entrada aprovada por teste',
    });
    expect(sent.filter((m) => String(m.text || '').includes('[MODO X9]')).length).toBe(3);

    // !painel dedicado
    const listSpy = vi.spyOn(commandService, 'listCommands').mockResolvedValueOnce(
      DEFAULT_SYSTEM_COMMANDS.map((c, idx) => ({
        id: `cmd-${idx}`,
        tenantId: 't-ev4',
        commandKey: c.commandKey,
        triggerName: c.triggerName,
        triggerMode: 'PREFIX',
        aliases: c.aliases,
        prefix: c.prefix,
        permission: c.permission,
        description: c.description,
        category: c.category,
        moduleKey: c.moduleKey || 'core',
        cooldownSeconds: 0,
        customReply: null,
        deleteTriggerMsg: false,
        requiresBotAdmin: Boolean(c.requiresBotAdmin),
        isSystem: true,
        isEnabled: true,
        usageCount: 0,
        execCount: 0,
        deniedCount: 0,
        lastExecutedAt: null,
        autoDeleteReplySec: 0,
      }))
    );
    const handledPanel = await commandRouter.tryHandle({
      tenantId: 't-ev4',
      instanceId: 'inst-1',
      sock,
      group: grp,
      msg: { key: { id: 'cmd-painel', remoteJid: grp.groupJid } },
      senderJid: '5511999990001@s.whatsapp.net',
      senderName: 'Dono',
      text: '!painel',
      isAdmin: true,
    });
    listSpy.mockRestore();
    expect(handledPanel).toBe(true);
    expect(sent.some((m) => String(m.text || '').includes('PAINEL DE CONTROLE NEXUSWA'))).toBe(true);

    // PIX de Aluguel via paymentService + confirmacao automatica em markPaymentApproved
    const fakeImgB64 = Buffer.from('fake-qr-png').toString('base64');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 555777,
          status: 'pending',
          point_of_interaction: {
            transaction_data: {
              qr_code: '000201PIXREALTESTE',
              qr_code_base64: fakeImgB64,
              ticket_url: 'https://mp.com/ticket',
            },
          },
        }),
        { status: 201 }
      )
    );
    const { env } = await import('../BE/config/env.js');
    const prevMp = env.mercadoPagoAccessToken;
    (env as any).mercadoPagoAccessToken = 'APP_USR-MOCK-EV4';

    try {
      const pix = await paymentService.createGroupRentalPix({
        tenantId: 't-ev4',
        groupJid: grp.groupJid,
        groupName: grp.name,
        amount: 35,
      });
      expect(pix.isLiveMercadoPago).toBe(true);
      expect(pix.qrCode).toBe('000201PIXREALTESTE');

      await paymentService.markPaymentApproved(pix.paymentId, '555777');
      expect(memState.rentalHistory.length).toBe(1);
      expect(memState.rentals.get(`t-ev4:${grp.groupJid}`)?.status).toBe('active');
    } finally {
      (env as any).mercadoPagoAccessToken = prevMp;
      fetchSpy.mockRestore();
    }
  });
});
