import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockSentTexts, mockSentStickers, mockVaultStore, mockLoansStore, mockInvestStore, mockMarketStore } =
  vi.hoisted(() => ({
    mockSentTexts: [] as string[],
    mockSentStickers: [] as Buffer[],
    mockVaultStore: new Map<string, any>(),
    mockLoansStore: [] as any[],
    mockInvestStore: new Map<string, any>(),
    mockMarketStore: new Map<string, any>(),
  }));

vi.mock('../BD/connection.js', () => ({
  query: vi.fn(async (sql: string, params: any[] = []) => {
    const s = sql.replace(/\s+/g, ' ').trim();
    if (s.includes('FROM group_economy_users')) {
      return [
        {
          id: 'u1',
          tenant_id: params[0],
          group_jid: params[1],
          member_jid: params[2] || '5511999990001@s.whatsapp.net',
          member_name: 'Tester',
          wallet: 2500,
          bank: 1000,
          energy: 100,
          job_role_index: 2,
          job_streak: 8,
          faucet_today: 0,
          faucet_date: null,
          elo: 1120,
          wins: 5,
          losses: 1,
        },
      ];
    }
    if (s.includes('FROM group_rpg_profiles')) {
      return [
        {
          id: 'rpg1',
          hero_class: 'Guerreiro',
          hp: 100,
          max_hp: 100,
          atk: 25,
          def_stat: 15,
          dungeon_floor: 3,
          pet_name: 'Fênix',
          pet_level: 2,
        },
      ];
    }
    if (s.includes('FROM group_economy_vault')) {
      return [
        mockVaultStore.get(params[1]) || {
          vault_balance: 500,
          jackpot_balance: 1200,
          lottery_pot: 300,
          lottery_tickets_json: '["5511999990001@s.whatsapp.net"]',
        },
      ];
    }
    if (s.includes('FROM group_economy_loans')) {
      return mockLoansStore;
    }
    if (s.includes('FROM group_economy_investments')) {
      const inv = mockInvestStore.get(params[2]);
      return inv ? [inv] : [];
    }
    if (s.includes('FROM group_economy_market')) {
      return Array.from(mockMarketStore.values());
    }
    if (s.includes('FROM communities')) {
      return [
        {
          id: 'comm-1',
          tenant_id: params[0],
          name: 'Comunidade VIP Tech',
          description: 'Tecnologia, ofertas e networking diário',
        },
      ];
    }
    if (s.includes('FROM whatsapp_groups')) {
      return [
        {
          id: 'grp-admin-1',
          tenant_id: params[0],
          group_jid: '120363001@g.us',
          community_id: 'comm-1',
          community_name: 'Comunidade VIP Tech',
          name: 'Grupo Ofertas VIP',
          description: 'Grupo oficial de ofertas e cupons',
          bot_is_admin: 1,
          bot_role: 'OWNER',
          participants_count: 240,
          invite_url: 'https://chat.whatsapp.com/AbCdEfGhIjK123',
          config_json: JSON.stringify({ antiLinkMode: 'off' }),
        },
        {
          id: 'grp-member-blocked',
          tenant_id: params[0],
          group_jid: '120363002@g.us',
          community_id: null,
          community_name: null,
          name: 'Grupo Restrito Sem Links',
          description: 'Regras: Proibido enviar links ou divulgação neste grupo.',
          bot_is_admin: 0,
          bot_role: 'MEMBER',
          participants_count: 85,
          invite_url: null,
          config_json: JSON.stringify({ antiLinkMode: 'block_all' }),
        },
      ];
    }
    return [];
  }),
  exec: vi.fn(async () => ({ affectedRows: 1 })),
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
}));

vi.mock('../BE/services/whatsapp/sendQueue.js', () => ({
  sendQueue: {
    sendHumanizedText: vi.fn(async (_instId: string, _sock: any, _jid: string, text: string) => {
      mockSentTexts.push(text);
      return { key: { id: 'msg-1' } };
    }),
    enqueue: vi.fn(async (_instId: string, fn: () => Promise<any>) => fn()),
  },
}));

import { createDefaultGroupConfig } from '../BE/config/defaults.js';
import { postAiService } from '../BE/services/posts/postAiService.js';
import {
  analyzeProfileImageForStickers,
  generateExpressionStickerPack,
} from '../BE/services/ai/aiAvatarService.js';
import { DEFAULT_SYSTEM_COMMANDS } from '../BE/services/whatsapp/commandService.js';
import { mergeGroupConfig, renderGroupTemplate } from '../BE/services/whatsapp/groupHelper.js';
import { groupModulesCommandHandler } from '../BE/services/whatsapp/groupModulesCommandHandler.js';
import { mediaStickerToolsService } from '../BE/services/whatsapp/mediaStickerToolsService.js';
import {
  BRAZIL_AND_GLOBAL_TIMEZONES,
  formatNowInTimezone,
  isValidTimezone,
  resolveEffectiveTimezone,
} from '../BE/utils/timezone.js';

describe('Correção requireIntroFields, Arsenal Completo do Bot, Fuso Horário & Divulgação Anti-Spam', () => {
  beforeEach(() => {
    mockSentTexts.length = 0;
    mockSentStickers.length = 0;
  });

  it('1. Normaliza requireIntroFields (boolean) e welcomeRequiredFields (string[]) impedindo erro .join is not a function', () => {
    const cfgFromBoolean = mergeGroupConfig({
      requireIntroFields: true,
      welcomeRequiredFields: ['Nome', 'Idade', 'Cidade'],
    });
    expect(typeof cfgFromBoolean.requireIntroFields).toBe('boolean');
    expect(Array.isArray(cfgFromBoolean.welcomeRequiredFields)).toBe(true);
    expect(cfgFromBoolean.welcomeRequiredFields.join(', ')).toBe('Nome, Idade, Cidade');

    // Mesmo se algum registro antigo tiver salvo array em requireIntroFields, migra para welcomeRequiredFields
    const cfgFromLegacyArray = mergeGroupConfig({
      requireIntroFields: ['Nome', 'Objetivo'],
      welcomeRequiredFields: null,
    });
    expect(cfgFromLegacyArray.requireIntroFields).toBe(true);
    expect(Array.isArray(cfgFromLegacyArray.welcomeRequiredFields)).toBe(true);
    expect(cfgFromLegacyArray.welcomeRequiredFields.join(', ')).toBe('Nome, Objetivo');
  });

  it('2. Sincroniza Fuso Horário do Brasil e Personalizado (BE/utils/timezone.ts + renderGroupTemplate)', () => {
    expect(BRAZIL_AND_GLOBAL_TIMEZONES.length).toBeGreaterThanOrEqual(15);
    expect(isValidTimezone('America/Sao_Paulo')).toBe(true);
    expect(isValidTimezone('America/Manaus')).toBe(true);
    expect(isValidTimezone('America/Rio_Branco')).toBe(true);
    expect(isValidTimezone('Fuso/Inexistente')).toBe(false);

    expect(resolveEffectiveTimezone(null, 'America/Manaus')).toBe('America/Manaus');
    expect(resolveEffectiveTimezone('America/Fortaleza', 'America/Manaus')).toBe('America/Fortaleza');

    const clockSp = formatNowInTimezone('America/Sao_Paulo');
    expect(clockSp.timeHHMM).toMatch(/^\d{2}:\d{2}$/);
    expect(clockSp.dateBR).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);

    const rendered = renderGroupTemplate('Agora são {hora} do dia {data} no {grupo}', {
      groupName: 'Grupo Brasil',
      timezone: 'America/Sao_Paulo',
    });
    expect(rendered).toContain(clockSp.timeHHMM);
    expect(rendered).toContain(clockSp.dateBR);
  });

  it('3. Executa Central de Ativações Numerada (!ativacoes 1..40), Economia Gold, Cassino, RPG, Figurinhas (!ttp/!brat) e Dono', async () => {
    const cfg = createDefaultGroupConfig();
    cfg.economy.enabled = true;
    cfg.fun.enabled = true;

    const ctx: any = {
      tenantId: 'tenant-1',
      instanceId: 'inst-1',
      sock: {
        sendMessage: vi.fn(async (_jid: string, payload: any) => {
          if (payload.sticker) mockSentStickers.push(payload.sticker);
          return { key: { id: 'stk-1' } };
        }),
      },
      group: {
        id: 'grp-1',
        tenantId: 'tenant-1',
        groupJid: '120363001@g.us',
        name: 'Grupo Teste Arsenal',
        participantsCount: 120,
        botIsAdmin: true,
        config: cfg,
      },
      msg: { key: { id: 'm1', remoteJid: '120363001@g.us' }, message: {} },
      senderJid: '5511999990001@s.whatsapp.net',
      senderName: 'Admin Tester',
      text: '!ativacoes',
      isAdmin: true,
    };

    // Menu numerado !ativacoes
    await groupModulesCommandHandler.executeByKey(ctx, 'ativacoes', []);
    expect(mockSentTexts.at(-1)).toContain('CENTRAL DE ATIVAÇÕES');
    expect(mockSentTexts.at(-1)).toContain('01.');
    expect(mockSentTexts.at(-1)).toContain('40.');

    // Toggle por número (!ativacoes 7 -> Anti Imagem / blockImage) e (!ativacoes 36 -> Só Administradores)
    await groupModulesCommandHandler.executeByKey(ctx, 'ativacoes', ['7', 'on']);
    expect(cfg.blockImage).toBe(true);
    await groupModulesCommandHandler.executeByKey(ctx, 'ativacoes', ['36', 'on']);
    expect(cfg.adminOnlyCommands).toBe(true);

    // Comandos Economia Gold & Cassino & RPG
    for (const [cmd, args] of [
      ['cofre', []],
      ['loteria', ['comprar']],
      ['conquistas', []],
      ['energia', []],
      ['emprestimo', ['pedir', '200']],
      ['investir', ['150']],
      ['craft', []],
      ['mercado', ['vender', 'EspadaRara', '300']],
      ['missoes', []],
      ['blackjack', ['50']],
      ['jackpot', ['50']],
      ['bicho', ['leao', '50']],
      ['bingo', ['50']],
      ['rpg', ['paladino']],
      ['pet', ['adotar', 'Draco']],
      ['torre', []],
      ['boss', []],
      ['akinator', ['herói de capa']],
      ['charada', []],
      ['adivinha', ['5']],
      ['printfake', ['Frase épica no grupo']],
      ['fuso', ['America/Sao_Paulo']],
      ['diagnostico', []],
      ['aluguel', []],
      ['renovar', []],
      ['changelogs', []],
    ] as Array<[string, string[]]>) {
      const handled = await groupModulesCommandHandler.executeByKey(ctx, cmd, args);
      expect(handled).toBe(true);
    }

    // Figurinhas !ttp e !brat e Cartão de Boas-Vindas PNG
    await groupModulesCommandHandler.executeByKey(ctx, 'ttp', ['NexusWA', 'Top']);
    await groupModulesCommandHandler.executeByKey(ctx, 'brat', [' modo brat ']);
    expect(mockSentStickers.length).toBe(2);
    expect(mockSentStickers[0].length).toBeGreaterThan(100);

    const welcomePng = await mediaStickerToolsService.generateWelcomeCardPng({
      mode: 'welcome',
      memberName: 'Carlos Silva',
      groupName: 'Grupo Teste Arsenal',
      participantsCount: 121,
      theme: 'cyber',
    });
    expect(welcomePng.length).toBeGreaterThan(500);
    expect(DEFAULT_SYSTEM_COMMANDS.length).toBeGreaterThanOrEqual(110);
  });

  it('4. Gera divulgações de Comunidades e Grupos (Admin/Dono) e avalia conformidade anti-spam e regras de destino', async () => {
    const catalog = await postAiService.getPromoCatalog('tenant-1');
    expect(catalog.communities.length).toBe(1);
    expect(catalog.adminGroups.length).toBe(1);
    expect(catalog.adminGroups[0].name).toBe('Grupo Ofertas VIP');

    // Grupo restrito onde não é admin e tem antiLinkMode=block_all + regra proibindo links deve ser bloqueado
    const restricted = catalog.destinationCompliance.find((d) => d.groupJid === '120363002@g.us');
    expect(restricted?.compatibility).toBe('blocked_by_rules');
    expect(restricted?.allowsInviteLinks).toBe(false);

    // Geração em modo structured_template e link_only
    const structuredItems = await postAiService.generateGroupPromoItems({
      tenantId: 'tenant-1',
      communityIds: [],
      groupIds: ['grp-admin-1'],
      formatMode: 'structured_template',
      customHook: 'Entre agora para receber cupons!',
    });
    expect(structuredItems.length).toBe(1);
    expect(structuredItems[0].textBody).toContain('https://chat.whatsapp.com/AbCdEfGhIjK123');
    expect(structuredItems[0].spintaxEnabled).toBe(true);

    const linkOnlyItems = await postAiService.generateGroupPromoItems({
      tenantId: 'tenant-1',
      communityIds: [],
      groupIds: ['grp-admin-1'],
      formatMode: 'link_only',
    });
    expect(linkOnlyItems.length).toBe(1);
    expect(linkOnlyItems[0].textBody.trim()).toBe('https://chat.whatsapp.com/AbCdEfGhIjK123');
  });

  it('5. Analisa imagem de perfil para figurinhas personalizadas e resolve marcações {grupo}/@{grupo}/{mencao}', async () => {
    const samplePng = await mediaStickerToolsService.generateWelcomeCardPng({
      mode: 'welcome',
      memberName: 'Luna IA',
      groupName: 'Estúdio Visual',
      participantsCount: 10,
      theme: 'cyber',
    });
    const sampleDataUrl = `data:image/png;base64,${samplePng.toString('base64')}`;

    const analysis = await analyzeProfileImageForStickers({
      avatarDataUrl: sampleDataUrl,
      aiName: 'Luna',
      appearanceDescription: 'Cabelo roxo neon com óculos',
    });
    expect(analysis.analyzedFromImage).toBe(true);
    expect(analysis.dominantColors.primary).toMatch(/^#[0-9a-fA-F]{6}$/);

    const packResult = await generateExpressionStickerPack(sampleDataUrl, 'Luna', 'Cabelo roxo neon');
    expect(packResult.stickerPack.length).toBe(8);
    expect(packResult.stickerPack[0].dataUrl.startsWith('data:image/webp;base64,')).toBe(true);
    expect(packResult.visualAnalysis.analyzedFromImage).toBe(true);

    const renderedWithGroupMention = renderGroupTemplate(
      'Olá {mencao}, bem-vindo ao {grupo}! Atenção @{grupo} — prazo {prazo}.',
      {
        senderJid: '5511988887777:12@s.whatsapp.net',
        name: 'Pedro',
        groupJid: '120363999@g.us',
        groupName: 'Grupo VIP Oficial',
        totalMinutes: 90,
      }
    );
    expect(renderedWithGroupMention).toContain('@5511988887777');
    expect(renderedWithGroupMention).toContain('Grupo VIP Oficial');
    expect(renderedWithGroupMention).toContain('@120363999@g.us');
    expect(renderedWithGroupMention).toContain('1h 30min');
  });
});
