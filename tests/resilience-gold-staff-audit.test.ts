import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createDefaultGroupConfig } from '../BE/config/defaults.js';
import {
  DEFAULT_SYSTEM_COMMANDS,
  DEPRECATED_MERGED_SYSTEM_KEYS,
} from '../BE/services/whatsapp/commandService.js';
import {
  getEmojiGoldPool,
  isValidGoldEmoji,
  resetGoldConfigCache,
} from '../BE/services/whatsapp/goldConfigLoader.js';
import { emojiGoldService } from '../BE/services/whatsapp/emojiGoldService.js';
import {
  formatStaffMovementMessage,
  type GroupRecord,
  notifyStaffMovement,
} from '../BE/services/whatsapp/groupHelper.js';
import {
  formatFriendlyAiError,
  isAuthOrInvalidKeyError,
  isTransientCapacityError,
} from '../BE/services/ai/aiRouterService.js';
import { sendQueue } from '../BE/services/whatsapp/sendQueue.js';
import { economyService } from '../BE/services/whatsapp/economyService.js';

function makeGroup(overrides: Partial<GroupRecord> = {}): GroupRecord {
  const cfg = createDefaultGroupConfig();
  return {
    id: 'grp-audit-1',
    tenantId: 'tenant-audit-1',
    groupJid: '120363010101010@g.us',
    communityId: 'comm-1',
    communityName: 'Comunidade Alpha',
    adminGroupJid: '120363999999999@g.us',
    name: 'Grupo Ofertas VIP',
    description: 'Regras oficiais',
    participantsCount: 85,
    assignedInstanceId: 'inst-1',
    botIsAdmin: true,
    inviteUrl: 'https://chat.whatsapp.com/AbCdEfGhIjKlMn',
    config: cfg,
    lastNightState: null,
    ...overrides,
  };
}

describe('1. Emoji Gold: Pool sanitizado sem [object Object]', () => {
  beforeEach(() => {
    resetGoldConfigCache();
  });

  it('extrai centenas de emojis válidos do emojis.json e nunca inclui [object Object]', () => {
    const pool = getEmojiGoldPool();
    expect(pool.length).toBeGreaterThan(500);
    for (const item of pool) {
      expect(item).not.toContain('[object');
      expect(isValidGoldEmoji(item)).toBe(true);
    }
    expect(isValidGoldEmoji('[object Object]')).toBe(false);
    expect(isValidGoldEmoji('macaco')).toBe(false);
    expect(isValidGoldEmoji('🔥')).toBe(true);
    expect(isValidGoldEmoji('🕷️')).toBe(true);
  });

  it('spawnChallengeForGroup envia emoji real e reconhece resposta mesmo sem variation selector', async () => {
    const sent: string[] = [];
    const sendSpy = vi
      .spyOn(sendQueue, 'sendHumanizedText')
      .mockImplementation(async (_inst, _sock, _jid, text) => {
        sent.push(text);
        return { key: { id: 'm1' } } as any;
      });
    const addWalletSpy = vi
      .spyOn(economyService, 'addWallet')
      .mockResolvedValue({ newWallet: 200 } as any);

    const group = makeGroup();
    group.config.economy.enabled = true;
    group.config.economy.modules.emojiGold = true;

    const spawned = await emojiGoldService.spawnChallengeForGroup({
      tenantId: group.tenantId,
      instanceId: 'inst-1',
      sock: {},
      group,
    });

    expect(isValidGoldEmoji(spawned.emoji)).toBe(true);
    expect(sent[0]).toContain(spawned.emoji);
    expect(sent[0]).not.toContain('[object Object]');

    const strippedAnswer = spawned.emoji.replace(/\uFE0F/g, '');
    const won = await emojiGoldService.tryHandleIncomingMessage({
      tenantId: group.tenantId,
      instanceId: 'inst-1',
      sock: {},
      group,
      senderJid: '5511988887777@s.whatsapp.net',
      senderName: 'Jogador Teste',
      text: strippedAnswer,
    });
    expect(won).toBe(true);
    expect(addWalletSpy).toHaveBeenCalled();

    sendSpy.mockRestore();
    addWalletSpy.mockRestore();
  });
});

describe('2. Resiliência de Erros 503/UNAVAILABLE nas Chaves de IA', () => {
  it('classifica corretamente 503 UNAVAILABLE (high demand) vs chave inválida e gera mensagem PT-BR amigável', () => {
    const err503 = new Error(
      '{"error":{"code":503,"message":"This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.","status":"UNAVAILABLE"}}'
    );
    expect(isTransientCapacityError(err503)).toBe(true);
    expect(isAuthOrInvalidKeyError(err503)).toBe(false);
    expect(formatFriendlyAiError(err503, 'gemini', 'gemini-3-flash-preview')).toContain('pico temporário');

    const errAuth = new Error('{"error":{"code":400,"message":"API_KEY_INVALID"}}');
    expect(isAuthOrInvalidKeyError(errAuth)).toBe(true);
    expect(isTransientCapacityError(errAuth)).toBe(false);
    expect(formatFriendlyAiError(errAuth, 'gemini', 'gemini-2.5-flash')).toContain('Chave de API inválida');
  });
});

describe('3. Notificações no Grupo de ADMs (Staff) com Local, Autor e Links Diretos', () => {
  it('formata mensagem completa com local, autor, alvo, trecho, link do WhatsApp e link do Painel', () => {
    const group = makeGroup();
    const out = formatStaffMovementMessage({
      group,
      category: 'moderation_delete',
      actionTitle: 'Mensagem Apagada + Aviso',
      actorName: 'Moderação Automática',
      targetName: 'Spammer',
      targetJid: '5511977776666@s.whatsapp.net',
      details: 'Link não autorizado removido (anti-link).',
      excerpt: 'Entrem nesse grupo de apostas https://chat.whatsapp.com/xyz',
      inviteUrl: group.inviteUrl,
      panelBaseUrl: 'https://nexuswa.example.com',
    });

    expect(out.text).toContain('MOVIMENTAÇÃO STAFF — Mensagem Apagada + Aviso');
    expect(out.text).toContain('*Grupo Ofertas VIP*');
    expect(out.text).toContain('Comunidade Alpha');
    expect(out.text).toContain('@5511977776666');
    expect(out.text).toContain('https://chat.whatsapp.com/AbCdEfGhIjKlMn');
    expect(out.text).toContain('https://nexuswa.example.com/?tab=groups&openGroupId=grp-audit-1');
    expect(out.mentions).toContain('5511977776666@s.whatsapp.net');
  });

  it('evita loop quando o grupo Staff é igual ao grupo origem e respeita flags staffNotifications', async () => {
    const sendSpy = vi
      .spyOn(sendQueue, 'sendHumanizedText')
      .mockResolvedValue({ key: { id: 'ok' } } as any);

    const sameGroup = makeGroup({ adminGroupJid: '120363010101010@g.us' });
    const loopResult = await notifyStaffMovement({
      tenantId: sameGroup.tenantId,
      instanceId: 'inst-1',
      sock: {},
      group: sameGroup,
      category: 'moderation_delete',
      actionTitle: 'Teste Loop',
      details: 'Não deve enviar para si mesmo',
    });
    expect(loopResult).toBe(false);
    expect(sendSpy).not.toHaveBeenCalled();

    const normalGroup = makeGroup();
    normalGroup.config.staffNotifications!.onModerationDelete = false;
    const disabledResult = await notifyStaffMovement({
      tenantId: normalGroup.tenantId,
      instanceId: 'inst-1',
      sock: {},
      group: normalGroup,
      category: 'moderation_delete',
      actionTitle: 'Desativado',
    });
    expect(disabledResult).toBe(false);

    normalGroup.config.staffNotifications!.onModerationDelete = true;
    const okResult = await notifyStaffMovement({
      tenantId: normalGroup.tenantId,
      instanceId: 'inst-1',
      sock: {},
      group: normalGroup,
      category: 'moderation_delete',
      actionTitle: 'Mensagem Apagada',
      targetName: 'Fulano',
      targetJid: '5511999990000@s.whatsapp.net',
      details: 'Anti-link acionado',
    });
    expect(okResult).toBe(true);
    expect(sendSpy).toHaveBeenCalledTimes(1);
    const [_, __, targetJid, sentText] = sendSpy.mock.calls[0];
    expect(targetJid).toBe('120363999999999@g.us');
    expect(sentText).toContain('https://chat.whatsapp.com/AbCdEfGhIjKlMn');
    expect(sentText).toContain('openGroupId=grp-audit-1');

    sendSpy.mockRestore();
  });
});

describe('4. Deduplicação de Comandos Redundantes (140 Consolidados) com Aliases Preservados', () => {
  it('remove os 10 comandos duplicados mantendo 100% dos gatilhos acessíveis como aliases sem colisões', () => {
    expect(DEFAULT_SYSTEM_COMMANDS.length).toBe(144);
    const keys = new Set(DEFAULT_SYSTEM_COMMANDS.map((c) => c.commandKey));
    for (const removed of DEPRECATED_MERGED_SYSTEM_KEYS) {
      expect(keys.has(removed), `Chave redundante ainda presente: ${removed}`).toBe(false);
    }

    const tokenToKey = new Map<string, string>();
    for (const cmd of DEFAULT_SYSTEM_COMMANDS) {
      for (const tok of [cmd.triggerName, ...cmd.aliases]) {
        const lower = tok.toLowerCase();
        expect(tokenToKey.has(lower), `Colisão no gatilho !${lower}`).toBe(false);
        tokenToKey.set(lower, cmd.commandKey);
      }
    }

    // Todos os gatilhos antigos seguem funcionando via alias no comando canônico
    expect(tokenToKey.get('expulsar')).toBe('ban');
    expect(tokenToKey.get('limparfaltas')).toBe('unwarn');
    expect(tokenToKey.get('diagnostico')).toBe('status');
    expect(tokenToKey.get('figia')).toBe('sticker');
    expect(tokenToKey.get('brat')).toBe('ttp');
    expect(tokenToKey.get('beijar')).toBe('tapa');
    expect(tokenToKey.get('abracar')).toBe('tapa');
    expect(tokenToKey.get('plantar')).toBe('fazenda');
    expect(tokenToKey.get('colher')).toBe('fazenda');
    expect(tokenToKey.get('renovar')).toBe('aluguel');
  });
});
