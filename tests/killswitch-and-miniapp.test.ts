import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultGroupConfig } from '../BE/config/defaults.js';
import type { GroupRecord } from '../BE/services/whatsapp/groupHelper.js';

const mockStore = vi.hoisted(() => ({
  globalSettingsJson: '{}',
  sentMessages: [] as Array<{ to: string; text: string; editKey?: any }>,
}));

vi.mock('../BE/repositories/tenantRepository.js', () => ({
  tenantRepository: {
    getGlobalSettingsJson: vi.fn(async () => mockStore.globalSettingsJson),
    updateGlobalSettingsJson: vi.fn(async (_tid: string, json: string) => {
      mockStore.globalSettingsJson = json;
    }),
  },
}));

vi.mock('../BE/repositories/groupsRepository.js', () => ({
  groupsRepository: {
    updateGroupConfigJson: vi.fn(async () => {}),
    updateGroupLockState: vi.fn(async () => {}),
    getMemberProfileStats: vi.fn(async () => ({
      level: 4,
      xp: 620,
      msgCount: 45,
      balance: 2500,
      bank: 1000,
    })),
  },
}));

vi.mock('../BE/repositories/reportsRepository.js', () => ({
  reportsRepository: {
    listReports: vi.fn(async () => []),
    getMemberTrustScore: vi.fn(async () => 78),
  },
}));

vi.mock('../BE/services/audit/logService.js', () => ({
  logService: {
    record: vi.fn(async () => {}),
  },
}));

vi.mock('../BE/services/whatsapp/sendQueue.js', () => ({
  sendQueue: {
    enqueue: vi.fn(async (_inst: string, fn: () => Promise<any>) => await fn()),
    sendHumanizedText: vi.fn(async (_inst: string, _sock: any, to: string, text: string) => {
      const key = { id: `msg-${mockStore.sentMessages.length + 1}`, remoteJid: to, fromMe: true };
      mockStore.sentMessages.push({ to, text });
      return { key };
    }),
    editOrSendText: vi.fn(async (_inst: string, _sock: any, to: string, text: string, opts?: any) => {
      const key = opts?.editKey?.id ? opts.editKey : { id: `msg-${mockStore.sentMessages.length + 1}`, remoteJid: to, fromMe: true };
      mockStore.sentMessages.push({ to, text, editKey: opts?.editKey });
      return { key, edited: Boolean(opts?.editKey?.id) };
    }),
  },
}));

import { botSafetyGuardService } from '../BE/services/whatsapp/botSafetyGuardService.js';
import { miniAppTokenService } from '../BE/services/security/miniAppTokenService.js';
import { interactiveMenuService, type MenuExecContext } from '../BE/services/whatsapp/interactiveMenuService.js';
import {
  buildNativeFlowInteractiveMessage,
  getTrackedPollMenu,
  sendInteractiveCard,
} from '../BE/services/whatsapp/whatsappInteractiveSender.js';

function makeTestGroup(): GroupRecord {
  return {
    id: 'grp-ks-1',
    tenantId: 'tenant-ks-1',
    groupJid: '120363999111@g.us',
    communityId: null,
    communityName: 'Comunidade Teste',
    adminGroupJid: null,
    name: 'Grupo Segurança Alpha',
    description: 'Grupo oficial de testes',
    participantsCount: 42,
    assignedInstanceId: 'inst-1',
    botIsAdmin: true,
    groupCategory: 'admin_managed',
    customTags: [],
    lastNightState: 'open',
    config: createDefaultGroupConfig(),
  };
}

describe('Wave 1 & Wave 4: Kill Switch Global, Anti-Surto e Mini-App RBAC (!menu)', () => {
  beforeEach(() => {
    mockStore.globalSettingsJson = '{}';
    mockStore.sentMessages = [];
    botSafetyGuardService.invalidateCache();
  });

  it('ativa e desativa o Kill Switch Global com persistência e identifica donos corretamente', async () => {
    expect(await botSafetyGuardService.isGloballyPaused('tenant-ks-1')).toBe(false);

    const onState = await botSafetyGuardService.setGlobalKillSwitch({
      tenantId: 'tenant-ks-1',
      active: true,
      actorName: 'DonoPrincipal',
      reason: 'Teste de emergência',
      channel: 'whatsapp',
    });
    expect(onState.active).toBe(true);
    expect(onState.activatedBy).toBe('DonoPrincipal');
    expect(await botSafetyGuardService.isGloballyPaused('tenant-ks-1')).toBe(true);

    const offState = await botSafetyGuardService.setGlobalKillSwitch({
      tenantId: 'tenant-ks-1',
      active: false,
      actorName: 'DonoPrincipal',
      channel: 'panel',
    });
    expect(offState.active).toBe(false);
    expect(await botSafetyGuardService.isGloballyPaused('tenant-ks-1')).toBe(false);

    expect(
      botSafetyGuardService.isSenderOwner({
        senderJid: '5511999998888@s.whatsapp.net',
        ownerJids: ['5511999998888@s.whatsapp.net'],
      })
    ).toBe(true);
    expect(
      botSafetyGuardService.isSenderOwner({
        senderJid: '5511911112222@s.whatsapp.net',
        ownerJids: ['5511999998888@s.whatsapp.net'],
      })
    ).toBe(false);
  });

  it('dispara proteção Anti-Loop e Anti-Surto de kicks quando ultrapassa limite na janela', () => {
    let lastTrip = false;
    for (let i = 0; i < 5; i++) {
      lastTrip = botSafetyGuardService.recordBotReplyAndCheckLoop('tenant-loop', 'g-loop@g.us', 4).tripped;
    }
    expect(lastTrip).toBe(true);

    let kickTrip = false;
    for (let i = 0; i < 4; i++) {
      kickTrip = botSafetyGuardService.recordBotKickAndCheckBurst('tenant-kick', 'g-kick@g.us', 3).tripped;
    }
    expect(kickTrip).toBe(true);
  });

  it('emite e valida tokens efêmeros HS256 do Mini-App com separação estrita ADMIN vs MEMBER', () => {
    const issued = miniAppTokenService.issueMiniAppToken({
      tenantId: 'tenant-ks-1',
      groupId: 'grp-ks-1',
      groupJid: '120363999111@g.us',
      groupName: 'Grupo Segurança Alpha',
      senderJid: '5511999998888@s.whatsapp.net',
      senderName: 'Admin Chefe',
      role: 'ADMIN',
      isOwner: true,
    });
    expect(issued.url).toContain('/miniapp/');
    const payload = miniAppTokenService.verifyMiniAppToken(issued.token);
    expect(payload.role).toBe('ADMIN');
    expect(payload.groupId).toBe('grp-ks-1');
    expect(payload.isOwner).toBe(true);

    expect(() => miniAppTokenService.verifyMiniAppToken(`${issued.token}tampered`)).toThrow();
  });

  it('separa completamente o !menu de Membro Comum do !menu de Admin e processa navegação por número', async () => {
    const group = makeTestGroup();
    const sock: any = { sendMessage: vi.fn(async () => {}), groupSettingUpdate: vi.fn(async () => {}) };

    const memberCtx: MenuExecContext = {
      tenantId: group.tenantId,
      instanceId: 'inst-1',
      sock,
      group,
      msg: { key: { id: 'm-1', remoteJid: group.groupJid } },
      senderJid: '5511988887777@s.whatsapp.net',
      senderName: 'João Membro',
      isAdmin: false,
      isOwner: false,
    };

    const memberMenuText = await interactiveMenuService.openMenu(memberCtx);
    expect(memberMenuText).toContain('MINI-APP');
    expect(memberMenuText).not.toContain('/miniapp/');
    expect(memberMenuText).not.toContain('Bot ON/OFF');

    const handledReply = await interactiveMenuService.tryHandleReply(memberCtx, '1');
    expect(handledReply).toBe(true);
    const subText = mockStore.sentMessages[mockStore.sentMessages.length - 1]?.text || '';
    expect(subText.length).toBeGreaterThan(20);

    const adminCtx: MenuExecContext = {
      tenantId: group.tenantId,
      instanceId: 'inst-1',
      sock,
      group,
      msg: { key: { id: 'm-2', remoteJid: group.groupJid } },
      senderJid: '5511999998888@s.whatsapp.net',
      senderName: 'Ana Admin',
      isAdmin: true,
      isOwner: false,
    };

    const adminMenuText = await interactiveMenuService.openMenu(adminCtx);
    const adminAnchor = { id: 'anchor-admin-menu', remoteJid: group.groupJid, fromMe: true };
    interactiveMenuService.setSessionAnchorKey(group.tenantId, group.groupJid, adminCtx.senderJid, adminAnchor);
    expect(adminMenuText).toContain('MINI-APP DO ADMINISTRADOR');
    expect(adminMenuText).toContain('Abrir Mini-App Web Mobile');

    const webLinkHandled = await interactiveMenuService.tryHandleReply(adminCtx, '7');
    expect(webLinkHandled).toBe(true);
    const webLinkEntry = mockStore.sentMessages[mockStore.sentMessages.length - 1];
    expect(webLinkEntry?.text || '').toContain('/miniapp/');
    expect(webLinkEntry?.editKey?.id).toBe('anchor-admin-menu');
  });

  it('normaliza sessão multi-device (:12) e aceita keycap emoji (7️⃣) e atalho "web" no Mini-App', async () => {
    const group = makeTestGroup();
    const sock: any = { sendMessage: vi.fn(async () => {}), groupSettingUpdate: vi.fn(async () => {}) };

    const openCtx: MenuExecContext = {
      tenantId: group.tenantId,
      instanceId: 'inst-1',
      sock,
      group,
      msg: { key: { id: 'm-md-1', remoteJid: group.groupJid } },
      senderJid: '5511999998888:12@s.whatsapp.net',
      senderName: 'Dono MultiDevice',
      isAdmin: true,
      isOwner: true,
    };

    await interactiveMenuService.openMenu(openCtx);
    expect(interactiveMenuService.hasActiveSession(group.tenantId, group.groupJid, '5511999998888@s.whatsapp.net')).toBe(true);
    expect(interactiveMenuService.looksLikeMenuReply('7️⃣')).toBe(true);
    expect(interactiveMenuService.looksLikeMenuReply('opção 7.')).toBe(true);
    expect(interactiveMenuService.looksLikeMenuReply('oi tudo bem')).toBe(false);

    const replyCtx: MenuExecContext = {
      ...openCtx,
      senderJid: '5511999998888@s.whatsapp.net',
    };
    const handledEmoji = await interactiveMenuService.tryHandleReply(replyCtx, '7️⃣');
    expect(handledEmoji).toBe(true);
    const sent = mockStore.sentMessages[mockStore.sentMessages.length - 1]?.text || '';
    expect(sent).toContain('/miniapp/');

    // Token compacto (sem % encoding) e tolerante a pontuação final copiada do WhatsApp
    const compact = miniAppTokenService.issueMiniAppToken({
      tenantId: group.tenantId,
      groupId: group.id,
      groupJid: group.groupJid,
      groupName: 'Grupo com Nome Muito Longo para Testar Compactação do JWT no WhatsApp Mobile',
      senderJid: '5511999998888@s.whatsapp.net',
      senderName: 'Dono Principal',
      role: 'ADMIN',
      isOwner: true,
    });
    expect(compact.token.length).toBeLessThan(480);
    expect(compact.url).not.toContain('%');
    const verifiedWithDot = miniAppTokenService.verifyMiniAppToken(`${compact.token}.`);
    expect(verifiedWithDot.role).toBe('ADMIN');
    expect(verifiedWithDot.isOwner).toBe(true);
  });

  it('monta e envia Cartão Interativo v2 com 3 botões clicáveis (nativeFlowMessage), Enquete Nativa e fallback automático', async () => {
    const sampleCard = {
      headerTitle: 'CENTRAL INTERATIVA · Grupo Alpha',
      body: 'Toque em um botão abaixo para falar com a IA, buscar PDFs ou baixar músicas.',
      footer: 'NexusWA • Sessão válida por 3 min',
      buttons: [
        { id: 'nwa:m:ai', label: 'Perguntar à IA' },
        { id: 'nwa:m:library', label: 'PDFs, Estudos & Músicas' },
        { id: 'nwa:m:more', label: 'Mais Recursos' },
      ],
      fallbackText: 'CENTRAL INTERATIVA FALLBACK',
    };

    const protoMsg = buildNativeFlowInteractiveMessage(sampleCard);
    const interactive = protoMsg.viewOnceMessage?.message?.interactiveMessage;
    expect(interactive?.header?.title).toBe('CENTRAL INTERATIVA · Grupo Alpha');
    expect(interactive?.nativeFlowMessage?.buttons?.length).toBe(3);
    expect(interactive?.nativeFlowMessage?.buttons?.[0]?.name).toBe('quick_reply');
    expect(JSON.parse(interactive?.nativeFlowMessage?.buttons?.[0]?.buttonParamsJson || '{}')).toEqual({
      display_text: 'Perguntar à IA',
      id: 'nwa:m:ai',
    });

    // 1. Modo native_buttons envia via sock.relayMessage com nó biz/native_flow
    const relayMessage = vi.fn(async (_jid: string, _msg: any, _opts?: any) => 'relay-ok');
    const sendMessage = vi.fn(async () => ({ key: { id: 'poll-1', remoteJid: '120363999111@g.us', fromMe: true } }));
    const sock: any = {
      user: { id: '5511999990000:1@s.whatsapp.net' },
      relayMessage,
      sendMessage,
    };

    const nativeRes = await sendInteractiveCard({
      instanceId: 'inst-1',
      tenantId: 'tenant-ks-1',
      sock,
      jid: '120363999111@g.us',
      card: sampleCard,
      style: 'native_buttons',
    });
    expect(nativeRes?.modeUsed).toBe('native_buttons');
    expect(relayMessage).toHaveBeenCalledTimes(1);
    const relayOpts = relayMessage.mock.calls[0]?.[2];
    expect(relayOpts?.additionalNodes?.[0]?.tag).toBe('biz');

    // 2. Modo poll_menu envia Enquete Nativa clicável
    const pollRes = await sendInteractiveCard({
      instanceId: 'inst-1',
      tenantId: 'tenant-ks-1',
      sock,
      jid: '120363999111@g.us',
      card: sampleCard,
      style: 'poll_menu',
    });
    expect(pollRes?.modeUsed).toBe('poll_menu');
    expect(sendMessage).toHaveBeenCalledWith(
      '120363999111@g.us',
      expect.objectContaining({
        poll: expect.objectContaining({
          values: ['Perguntar à IA', 'PDFs, Estudos & Músicas', 'Mais Recursos'],
          selectableCount: 1,
        }),
      }),
      undefined
    );

    // 3. Fallback automático para clean_card quando relayMessage lança erro
    const failingSock: any = {
      user: { id: '5511999990000:1@s.whatsapp.net' },
      relayMessage: vi.fn(async () => {
        throw new Error('protocol rejected');
      }),
    };
    const fallbackRes = await sendInteractiveCard({
      instanceId: 'inst-1',
      tenantId: 'tenant-ks-1',
      sock: failingSock,
      jid: '120363999111@g.us',
      card: sampleCard,
      style: 'native_buttons',
    });
    expect(fallbackRes?.modeUsed).toBe('clean_card');
    expect(mockStore.sentMessages[mockStore.sentMessages.length - 1]?.text).toBe('CENTRAL INTERATIVA FALLBACK');
  });

  it('processa cliques em botões nativos (nwa:m:ai, nwa:m:library) e ativa captura guiada em 1 passo', async () => {
    const group = makeTestGroup();
    group.config.miniApp = {
      enabled: true,
      allowAdminWebLink: true,
      allowMemberWebLink: false,
      menuStyle: 'clean_card',
    };
    const sock: any = { sendMessage: vi.fn(async () => {}), groupSettingUpdate: vi.fn(async () => {}) };
    const memberCtx: MenuExecContext = {
      tenantId: group.tenantId,
      instanceId: 'inst-1',
      sock,
      group,
      msg: { key: { id: 'm-btn-1', remoteJid: group.groupJid } },
      senderJid: '5511977776666@s.whatsapp.net',
      senderName: 'Lucas Membro',
      isAdmin: false,
      isOwner: false,
    };

    // Clique direto no botão "Perguntar à IA" mesmo sem sessão aberta antes
    const aiClicked = await interactiveMenuService.tryHandleReply(memberCtx, 'Perguntar à IA', 'nwa:m:ai');
    expect(aiClicked).toBe(true);
    expect(interactiveMenuService.hasPendingCapture(group.tenantId, group.groupJid, memberCtx.senderJid)).toBe(true);

    // Clique no botão "PDFs, Estudos & Músicas" abre sub-cartão de biblioteca
    const libClicked = await interactiveMenuService.tryHandleReply(
      memberCtx,
      'PDFs, Estudos & Músicas',
      'nwa:m:library'
    );
    expect(libClicked).toBe(true);
    expect(interactiveMenuService.hasPendingCapture(group.tenantId, group.groupJid, memberCtx.senderJid)).toBe(false);
    const lastCard = mockStore.sentMessages[mockStore.sentMessages.length - 1]?.text || '';
    expect(lastCard).toContain('PDF');
  });

  it('v7: emite link curto (/miniapp/<shortCode>) p/ Admin e Membro, resolve para JWT válido e registra Enquete Nativa clicável', async () => {
    const group = makeTestGroup();
    const issuedMember = miniAppTokenService.issueMiniAppToken({
      tenantId: group.tenantId,
      groupId: group.id,
      groupJid: group.groupJid,
      groupName: group.name,
      senderJid: '5511977776666@s.whatsapp.net',
      senderName: 'Membro Teste',
      role: 'MEMBER',
      isOwner: false,
    });
    expect(issuedMember.shortCode.length).toBeGreaterThanOrEqual(8);
    expect(issuedMember.url).toContain(`/miniapp/${issuedMember.shortCode}`);
    expect(issuedMember.url.length).toBeLessThan(80);
    const resolvedJwt = miniAppTokenService.resolveTokenFromCodeOrToken(issuedMember.shortCode);
    expect(resolvedJwt).toBe(issuedMember.token);
    const claims = miniAppTokenService.verifyMiniAppToken(resolvedJwt);
    expect(claims.role).toBe('MEMBER');
    expect(claims.groupId).toBe(group.id);

    // Enquete Nativa registra messageSecret e opções no rastreador de votos
    const sendMessage = vi.fn(async () => ({ key: { id: 'poll-v7-track', remoteJid: group.groupJid, fromMe: true } }));
    const sock: any = { user: { id: '5511999990000:1@s.whatsapp.net' }, sendMessage };
    const res = await sendInteractiveCard({
      instanceId: 'inst-1',
      tenantId: group.tenantId,
      sock,
      jid: group.groupJid,
      style: 'poll_menu',
      card: {
        headerTitle: 'Menu Teste',
        body: 'Escolha uma opção',
        buttons: [
          { id: 'nwa:m:ai', label: 'Perguntar à IA' },
          { id: 'nwa:m:pdf', label: 'Buscar PDF' },
        ],
        fallbackText: 'Menu Teste Fallback',
      },
    });
    expect(res?.modeUsed).toBe('poll_menu');
    const tracked = getTrackedPollMenu('poll-v7-track');
    expect(tracked).toBeTruthy();
    expect(tracked?.encKey?.length).toBe(32);
    expect(tracked?.options).toHaveLength(2);
    expect(tracked?.options[1]?.buttonId).toBe('nwa:m:pdf');
  });
});
