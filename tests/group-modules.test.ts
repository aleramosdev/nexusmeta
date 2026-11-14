import { describe, expect, it, vi } from 'vitest';
import { createDefaultGroupConfig } from '../BE/config/defaults.js';
import { mergeGroupConfig } from '../BE/services/whatsapp/groupHelper.js';
import { gamesChatService } from '../BE/services/whatsapp/gamesChatService.js';
import { funSocialService } from '../BE/services/whatsapp/funSocialService.js';
import { getRankForLevel, xpForNextLevel } from '../BE/services/whatsapp/levelingService.js';
import { moderationEngine } from '../BE/services/whatsapp/moderationEngine.js';

vi.mock('../BD/connection.js', () => ({
  query: vi.fn(async () => []),
  exec: vi.fn(async () => ({ affectedRows: 1 })),
  universalQuery: vi.fn(async () => []),
  universalExec: vi.fn(async () => ({ affectedRows: 1 })),
}));

vi.mock('../BE/services/audit/logService.js', () => ({
  logService: { record: vi.fn(async () => {}) },
}));

vi.mock('../BE/services/audit/webhookDispatcher.js', () => ({
  webhookDispatcher: { dispatch: vi.fn(async () => {}) },
}));

vi.mock('../BE/services/whatsapp/sendQueue.js', () => ({
  sendQueue: { sendHumanizedText: vi.fn(async () => {}) },
}));

describe('Módulos Avançados de Grupos — Configurabilidade, Proteções, Jogos e Leveling', () => {
  it('mergeGroupConfig preserva defaults de todos os novos módulos configuráveis', () => {
    const merged = mergeGroupConfig({
      x9: { enabled: true },
      economy: { enabled: true, modules: { casino: false } },
    });

    expect(merged.x9.enabled).toBe(true);
    expect(merged.x9.notifyDeleted).toBe(true);
    expect(merged.economy.enabled).toBe(true);
    expect(merged.economy.modules.casino).toBe(false);
    expect(merged.economy.modules.bank).toBe(true);
    expect(merged.extraProtections.antiPayment).toBe(true);
    expect(merged.fun.nsfwEnabled).toBe(false);
  });

  it('ModerationEngine bloqueia pedido de pagamento e figurinha Lottie quando ativados, e permite quando desativados', async () => {
    const cfg = createDefaultGroupConfig();
    cfg.extraProtections.antiPayment = true;
    cfg.extraProtections.antiLottieSticker = true;

    const fakeSock = { sendMessage: vi.fn(async () => {}), groupParticipantsUpdate: vi.fn(async () => {}) };
    const fakeGroup: any = {
      id: 'g1',
      tenantId: 't1',
      groupJid: '123@g.us',
      communityId: null,
      communityName: null,
      adminGroupJid: null,
      name: 'Grupo Teste',
      description: '',
      participantsCount: 10,
      assignedInstanceId: 'inst1',
      botIsAdmin: true,
      config: cfg,
      lastNightState: null,
    };

    const payRes = await moderationEngine.handleGroupMessage({
      tenantId: 't1',
      instanceId: 'inst1',
      sock: fakeSock,
      group: fakeGroup,
      msg: { key: { id: 'm1' }, message: { requestPaymentMessage: { amount1000: 1000 } } },
      senderJid: '5511999999999@s.whatsapp.net',
      senderName: 'Teste',
      text: '',
      isAdmin: false,
    });
    expect(payRes.blocked).toBe(true);

    const lottieRes = await moderationEngine.handleGroupMessage({
      tenantId: 't1',
      instanceId: 'inst1',
      sock: fakeSock,
      group: fakeGroup,
      msg: { key: { id: 'm2' }, message: { stickerMessage: { isLottie: true } } },
      senderJid: '5511999999999@s.whatsapp.net',
      senderName: 'Teste',
      text: '',
      isAdmin: false,
    });
    expect(lottieRes.blocked).toBe(true);

    // Desativando ambos, deve passar
    cfg.extraProtections.antiPayment = false;
    cfg.extraProtections.antiLottieSticker = false;
    const passRes = await moderationEngine.handleGroupMessage({
      tenantId: 't1',
      instanceId: 'inst1',
      sock: fakeSock,
      group: fakeGroup,
      msg: { key: { id: 'm3' }, message: { requestPaymentMessage: { amount1000: 1000 } } },
      senderJid: '5511999999999@s.whatsapp.net',
      senderName: 'Teste',
      text: '',
      isAdmin: false,
    });
    expect(passRes.blocked).toBe(false);
  });

  it('Anti-Spam Repetitivo unificado respeita repeatMaxCount configurável', async () => {
    const cfg = createDefaultGroupConfig();
    cfg.antiFloodEnabled = false;
    cfg.extraProtections.antiRepeatSpam = true;
    cfg.extraProtections.repeatMaxCount = 2;
    cfg.extraProtections.repeatWindowSeconds = 60;
    cfg.extraProtections.extraPenalty = 'delete_warn';

    const fakeSock = { sendMessage: vi.fn(async () => {}), groupParticipantsUpdate: vi.fn(async () => {}) };
    const fakeGroup: any = {
      id: 'g-rep',
      tenantId: 't1',
      groupJid: 'repeat-test@g.us',
      communityId: null,
      communityName: null,
      adminGroupJid: null,
      name: 'Grupo Repetição',
      description: '',
      participantsCount: 5,
      assignedInstanceId: 'inst1',
      botIsAdmin: true,
      config: cfg,
      lastNightState: null,
    };

    const msg1 = await moderationEngine.handleGroupMessage({
      tenantId: 't1',
      instanceId: 'inst1',
      sock: fakeSock,
      group: fakeGroup,
      msg: { key: { id: 'rep1' }, message: { conversation: 'Mensagem repetida para teste' } },
      senderJid: '5511888887777@s.whatsapp.net',
      senderName: 'Spammer',
      text: 'Mensagem repetida para teste',
      isAdmin: false,
    });
    expect(msg1.blocked).toBe(false);

    const msg2 = await moderationEngine.handleGroupMessage({
      tenantId: 't1',
      instanceId: 'inst1',
      sock: fakeSock,
      group: fakeGroup,
      msg: { key: { id: 'rep2' }, message: { conversation: 'Mensagem repetida para teste' } },
      senderJid: '5511888887777@s.whatsapp.net',
      senderName: 'Spammer',
      text: 'Mensagem repetida para teste',
      isAdmin: false,
    });
    expect(msg2.blocked).toBe(true);
  });

  it('Carrega os 216 jogos HTML5, Eu Nunca, Medidores e Perfil Zueiro', () => {
    const catalog = gamesChatService.listHtml5Games();
    expect(catalog.length).toBeGreaterThanOrEqual(200);
    const g2048 = gamesChatService.getHtml5Game('2048');
    expect(g2048?.html).toContain('<');

    expect(gamesChatService.getRandomEuNunca().length).toBeGreaterThan(5);
    expect(funSocialService.getAvailableMeterCategories().length).toBeGreaterThan(20);
    expect(funSocialService.generateFunnyProfile('Lotus')).toContain('PERFIL ALEATÓRIO');
  });

  it('Leveling calcula patentes e XP progressivo corretamente', () => {
    expect(getRankForLevel(1).name).toBe('Recruta');
    expect(getRankForLevel(50).name).toBe('Mestre');
    expect(xpForNextLevel(10)).toBeGreaterThan(xpForNextLevel(1));
  });
});
