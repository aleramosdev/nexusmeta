import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultGroupConfig } from '../BE/config/defaults.js';
import { automationRepository } from '../BE/repositories/automationRepository.js';
import { omnichannelRepository } from '../BE/repositories/omnichannelRepository.js';
import { postsRepository } from '../BE/repositories/postsRepository.js';
import { tenantRepository } from '../BE/repositories/tenantRepository.js';
import { vipClubRepository } from '../BE/repositories/vipClubRepository.js';
import { realtimeHub } from '../BE/services/audit/realtimeHub.js';
import { workflowEngine } from '../BE/services/automation/workflowEngine.js';
import { vipClubService } from '../BE/services/billing/vipClubService.js';
import { omnichannelService } from '../BE/services/omnichannel/omnichannelService.js';
import { postPublisherService } from '../BE/services/posts/postPublisherService.js';
import { postSchedulerService } from '../BE/services/posts/postSchedulerService.js';
import { botSafetyGuardService } from '../BE/services/whatsapp/botSafetyGuardService.js';
import { emojiGoldService } from '../BE/services/whatsapp/emojiGoldService.js';
import { moderationEngine } from '../BE/services/whatsapp/moderationEngine.js';
import { sendQueue } from '../BE/services/whatsapp/sendQueue.js';

const TENANT_ID = 'tenant-killswitch-total';
const INST_ID = 'inst-ks-1';

describe('Kill Switch Nuclear (Botão de Pânico Global — 0 Vazamentos em Todos os Subsistemas)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    botSafetyGuardService.invalidateCache(TENANT_ID);
    sendQueue.registerInstanceTenant(INST_ID, TENANT_ID);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    botSafetyGuardService.invalidateCache(TENANT_ID);
  });

  it('sendQueue bloqueia envios comuns sob Kill Switch, permite bypassKillSwitch e aborta fila pendente ao ativar pânico', async () => {
    vi.spyOn(botSafetyGuardService, 'isGloballyPaused').mockResolvedValue(true);
    const sendMessageMock = vi.fn().mockResolvedValue({ key: { id: 'm1' } });
    const sock = { sendMessage: sendMessageMock, presenceSubscribe: vi.fn(), sendPresenceUpdate: vi.fn() };

    // 1. Envio normal deve ser bloqueado imediatamente
    const blocked = await sendQueue.sendHumanizedText(INST_ID, sock, '120363999@g.us', 'Mensagem comum bloqueada', {
      simulateTyping: false,
      tenantId: TENANT_ID,
    });
    expect(blocked).toBeNull();
    expect(sendMessageMock).not.toHaveBeenCalled();

    // 2. Envio de confirmação !panico com bypassKillSwitch=true deve passar
    const allowed = await sendQueue.sendHumanizedText(INST_ID, sock, '120363999@g.us', 'Pânico confirmado', {
      simulateTyping: false,
      tenantId: TENANT_ID,
      bypassKillSwitch: true,
    });
    expect(allowed).toBeTruthy();
    expect(sendMessageMock).toHaveBeenCalledTimes(1);

    // 3. abortPendingForTenant descarta job já enfileirado antes mesmo de executar
    vi.spyOn(botSafetyGuardService, 'isGloballyPaused').mockResolvedValue(false);
    const queuedFn = vi.fn().mockResolvedValue('should-not-run');
    let releaseBlocker!: () => void;
    const blocker = new Promise<void>((r) => {
      releaseBlocker = r;
    });

    const p1 = sendQueue.enqueue(INST_ID, async () => {
      await blocker;
      return 'first';
    }, { tenantId: TENANT_ID, minDelayMs: 1, maxDelayMs: 1 });

    const p2 = sendQueue.enqueue(INST_ID, queuedFn, { tenantId: TENANT_ID, minDelayMs: 1, maxDelayMs: 1 });

    // Aciona pânico enquanto p2 ainda está aguardando na fila!
    sendQueue.abortPendingForTenant(TENANT_ID);
    releaseBlocker();
    await Promise.all([p1, p2]);

    expect(queuedFn).not.toHaveBeenCalled();
  });

  it('setGlobalKillSwitch(active=true) emite SSE kill_switch_changed e aborta fila pendente', async () => {
    vi.spyOn(tenantRepository, 'getGlobalSettingsJson').mockResolvedValue('{}');
    vi.spyOn(tenantRepository, 'updateGlobalSettingsJson').mockResolvedValue();
    const sseSpy = vi.spyOn(realtimeHub, 'emit').mockImplementation(() => {});
    const abortSpy = vi.spyOn(sendQueue, 'abortPendingForTenant');

    const st = await botSafetyGuardService.setGlobalKillSwitch({
      tenantId: TENANT_ID,
      active: true,
      actorName: 'Dono',
      reason: 'Bot surtou no teste',
      channel: 'panel',
    });

    expect(st.active).toBe(true);
    expect(abortSpy).toHaveBeenCalledWith(TENANT_ID);
    expect(sseSpy).toHaveBeenCalledWith(
      TENANT_ID,
      'kill_switch_changed',
      expect.objectContaining({ active: true, reason: 'Bot surtou no teste' })
    );
  });

  it('congela Chuva Emoji Gold, Postagens (Cleanup + Publisher), Workflows, Clube VIP, Omnichannel e Moderação', async () => {
    vi.spyOn(botSafetyGuardService, 'isGloballyPaused').mockResolvedValue(true);
    const sock = {
      sendMessage: vi.fn().mockResolvedValue({ key: { id: 'ok' } }),
      groupParticipantsUpdate: vi.fn().mockResolvedValue([]),
    };

    // 1. Chuva Emoji Gold
    const cfg = createDefaultGroupConfig();
    cfg.economy.enabled = true;
    cfg.economy.modules.emojiGold = true;
    vi.spyOn(automationRepository, 'listAllActiveGroupsForScheduler').mockResolvedValue([
      {
        id: 'g1',
        tenant_id: TENANT_ID,
        group_jid: '1203631@g.us',
        name: 'Grupo Gold',
        config_json: JSON.stringify(cfg),
        assigned_instance_id: INST_ID,
        bot_is_admin: 1,
      },
    ]);
    const resolveMock = vi.fn().mockReturnValue({ instanceId: INST_ID, sock });
    await emojiGoldService.tickGroups(resolveMock);
    expect(resolveMock).not.toHaveBeenCalled();

    // 2. Postagens: auto-exclusão TTL bloqueada
    vi.spyOn(postsRepository, 'listDueCleanups').mockResolvedValue([
      {
        id: 'cl-1',
        tenant_id: TENANT_ID,
        group_jid: '1203631@g.us',
        message_key_json: JSON.stringify({ id: 'msg-1' }),
      },
    ]);
    await postSchedulerService.processScheduledCleanups();
    expect(sock.sendMessage).not.toHaveBeenCalled();

    // 3. Postagens: disparo manual bloqueado quando pânico ativo
    vi.spyOn(postsRepository, 'getListRawRow').mockResolvedValue({ id: 'l1' } as any);
    vi.spyOn(postsRepository, 'findListById').mockResolvedValue({ id: 'l1', name: 'Lista' } as any);
    await expect(postPublisherService.executeListRun(TENANT_ID, 'l1', { dryRun: false })).rejects.toThrow(
      /Pânico|pausado globalmente/i
    );

    // 4. Workflows: bloqueado em eventos e execução real
    const wfExec = await workflowEngine.executeWorkflow(
      { id: 'wf-1', tenant_id: TENANT_ID, nodes_json: '[]', edges_json: '[]' },
      { text: 'oi' },
      { isDryRun: false }
    );
    expect(wfExec.status).toBe('error');
    expect(wfExec.error).toMatch(/Kill Switch|Pânico/i);

    // 5. Clube VIP: não envia lembretes nem expulsa assinantes
    vi.spyOn(vipClubRepository, 'listSubscriptionsNeedingLifecycleCheck').mockResolvedValue({
      remind72h: [{ id: 's1', tenant_id: TENANT_ID, member_phone: '5511999991111' } as any],
      remind24h: [],
      expiredBeyondGrace: [{ id: 's2', tenant_id: TENANT_ID, member_phone: '5511999992222' } as any],
    });
    const vipRes = await vipClubService.runLifecycleSweep();
    expect(vipRes).toEqual({ reminded72h: 0, reminded24h: 0, expiredKicked: 0 });

    // 6. Omnichannel: ponte WhatsApp -> Remote bloqueada
    const findBridgeSpy = vi.spyOn(omnichannelRepository, 'findActiveBridgesForWaGroup');
    const bridged = await omnichannelService.bridgeWhatsAppToRemote({
      tenantId: TENANT_ID,
      groupJid: '1203631@g.us',
      groupName: 'Grupo',
      senderName: 'User',
      text: 'teste',
    });
    expect(bridged).toBe(0);
    expect(findBridgeSpy).not.toHaveBeenCalled();

    // 7. Moderação (dupla trava): delete e kick abortam com tenantId pausado
    await moderationEngine.deleteMessageSafely(sock, '1203631@g.us', { key: { id: 'x' } }, TENANT_ID);
    const kicked = await moderationEngine.kickMemberSafely(sock, '1203631@g.us', '55118888@s.whatsapp.net', TENANT_ID);
    expect(kicked).toBe(false);
    expect(sock.sendMessage).not.toHaveBeenCalled();
    expect(sock.groupParticipantsUpdate).not.toHaveBeenCalled();
  });
});
