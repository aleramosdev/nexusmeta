import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  applyGroupConfigPatch,
  normalizeCopySections,
  pickGroupConfigSections,
} from '../BE/services/whatsapp/configCopyHelper.js';
import { groupsController } from '../BE/controllers/groupsController.js';
import { groupsRepository } from '../BE/repositories/groupsRepository.js';
import { logService } from '../BE/services/audit/logService.js';

describe('configCopyHelper', () => {
  it('picks only requested sections and preserves target unrelated sections', () => {
    const sourceRaw = {
      nightModeEnabled: true,
      nightCloseTime: '22:30',
      nightOpenTime: '06:30',
      nightTimezone: 'America/Fortaleza',
      aiEnabled: false,
      aiCustomGroupPersona: 'Persona Origem',
      antiLinkMode: 'all_links',
      bannedWords: ['spam', 'golpe'],
    };

    const targetRaw = {
      nightModeEnabled: false,
      nightCloseTime: '23:00',
      aiEnabled: true,
      aiCustomGroupPersona: 'Persona Destino',
      antiLinkMode: 'off',
      bannedWords: ['manter'],
    };

    const patch = pickGroupConfigSections(sourceRaw, ['night']);
    expect(patch).toEqual({
      nightModeEnabled: true,
      nightCloseTime: '22:30',
      nightOpenTime: '06:30',
      nightTimezone: 'America/Fortaleza',
      nightPreWarningMinutes: 0,
    });

    const applied = applyGroupConfigPatch(targetRaw, patch);
    expect(applied.nightModeEnabled).toBe(true);
    expect(applied.nightCloseTime).toBe('22:30');
    expect(applied.nightOpenTime).toBe('06:30');
    expect(applied.nightTimezone).toBe('America/Fortaleza');
    // Unselected sections remain untouched
    expect(applied.aiEnabled).toBe(true);
    expect(applied.aiCustomGroupPersona).toBe('Persona Destino');
    expect(applied.antiLinkMode).toBe('off');
    expect(applied.bannedWords).toEqual(['manter']);
  });

  it('defaults to all sections when input sections are empty or invalid', () => {
    expect(normalizeCopySections(undefined)).toEqual([
      'ops',
      'intro',
      'night',
      'shield',
      'ai',
      'templates',
      'modules',
      'miniapp',
      'stickers',
      'captcha_scam',
    ]);
    expect(normalizeCopySections(['invalid'])).toEqual([
      'ops',
      'intro',
      'night',
      'shield',
      'ai',
      'templates',
      'modules',
    ]);
  });

  it('deep-clones nested objects and arrays so target mutations do not affect source', () => {
    const sourceRaw = {
      linkWhitelist: ['youtube.com'],
      templates: { welcomeNew: 'Olá {mencao}' },
    };
    const patch = pickGroupConfigSections(sourceRaw, ['shield', 'templates']);
    const applied = applyGroupConfigPatch({}, patch);
    applied.linkWhitelist.push('evil.com');
    applied.templates.welcomeNew = 'Alterado';

    expect(sourceRaw.linkWhitelist).toEqual(['youtube.com']);
    expect(sourceRaw.templates.welcomeNew).toBe('Olá {mencao}');
  });
});

describe('groupsController copy endpoints', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(logService, 'record').mockResolvedValue(undefined as any);
  });

  it('copyGroupConfig copies selected sections to multiple target groups and skips sourceGroupId', async () => {
    vi.spyOn(groupsRepository, 'findGroupById').mockResolvedValue({
      id: 'g-src',
      tenant_id: 't1',
      group_jid: '123@g.us',
      name: 'Grupo Origem',
      admin_group_jid_override: 'staff@g.us',
      config_json: JSON.stringify({
        nightModeEnabled: true,
        nightCloseTime: '21:00',
        aiCustomGroupPersona: 'Não copiar IA',
      }),
    });

    vi.spyOn(groupsRepository, 'findGroupsByIds').mockResolvedValue([
      {
        id: 'g-t1',
        tenant_id: 't1',
        name: 'Destino 1',
        config_json: JSON.stringify({ nightModeEnabled: false, aiCustomGroupPersona: 'Manter IA 1' }),
      },
      {
        id: 'g-t2',
        tenant_id: 't1',
        name: 'Destino 2',
        config_json: JSON.stringify({ nightModeEnabled: false, aiCustomGroupPersona: 'Manter IA 2' }),
      },
    ]);

    const updateConfigSpy = vi.spyOn(groupsRepository, 'updateGroupConfigJson').mockResolvedValue(undefined);
    const updateOverrideSpy = vi.spyOn(groupsRepository, 'updateGroupAdminOverride').mockResolvedValue(undefined);

    const req: any = {
      effectiveTenantId: 't1',
      user: { username: 'admin' },
      body: {
        sourceGroupId: 'g-src',
        targetGroupIds: ['g-src', 'g-t1', 'g-t2'],
        sections: ['night'],
        copyAdminOverride: true,
      },
    };
    const jsonSpy = vi.fn();
    const res: any = { json: jsonSpy };

    await groupsController.copyGroupConfig(req, res);

    expect(groupsRepository.findGroupsByIds).toHaveBeenCalledWith('t1', ['g-t1', 'g-t2']);
    expect(updateConfigSpy).toHaveBeenCalledTimes(2);
    expect(updateOverrideSpy).toHaveBeenCalledTimes(2);

    const savedCfg1 = JSON.parse(updateConfigSpy.mock.calls[0][2]);
    expect(savedCfg1.nightModeEnabled).toBe(true);
    expect(savedCfg1.nightCloseTime).toBe('21:00');
    expect(savedCfg1.aiCustomGroupPersona).toBe('Manter IA 1');

    expect(jsonSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        updatedCount: 2,
        updatedGroupIds: ['g-t1', 'g-t2'],
      })
    );
  });

  it('copyCommunityConfig copies identity and group configs across communities with tenant isolation', async () => {
    vi.spyOn(groupsRepository, 'findCommunityById').mockResolvedValue({
      id: 'c-src',
      tenant_id: 't1',
      name: 'Comunidade Origem',
      description: 'Desc Oficial',
      admin_group_jid: 'staff@g.us',
      admin_group_name: 'Grupo Staff',
      welcome_veteran_template: 'Bem vindo veterano',
    });

    vi.spyOn(groupsRepository, 'findCommunitiesByIds').mockResolvedValue([
      { id: 'c-dest', tenant_id: 't1', name: 'Comunidade Destino' },
    ]);

    vi.spyOn(groupsRepository, 'listCommunityGroupsFull').mockResolvedValue([
      {
        id: 'g-ref',
        bot_is_admin: true,
        config_json: JSON.stringify({ antiLinkMode: 'all_links', nightModeEnabled: true }),
      },
    ]);

    vi.spyOn(groupsRepository, 'listCommunityGroupsConfig').mockResolvedValue([
      {
        id: 'g-dest-1',
        config_json: JSON.stringify({ antiLinkMode: 'off', aiCustomGroupPersona: 'Preservada' }),
      },
    ]);

    const updateIdentitySpy = vi.spyOn(groupsRepository, 'updateCommunityIdentityCopy').mockResolvedValue(undefined);
    const updateGroupCfgSpy = vi.spyOn(groupsRepository, 'updateGroupConfigJson').mockResolvedValue(undefined);

    const req: any = {
      effectiveTenantId: 't1',
      user: { username: 'admin' },
      body: {
        sourceCommunityId: 'c-src',
        targetCommunityIds: ['c-dest'],
        copyIdentity: true,
        copyGroupsConfig: true,
        sections: ['shield'],
      },
    };
    const jsonSpy = vi.fn();
    const res: any = { json: jsonSpy };

    await groupsController.copyCommunityConfig(req, res);

    expect(updateIdentitySpy).toHaveBeenCalledWith({
      tenantId: 't1',
      targetCommunityId: 'c-dest',
      description: 'Desc Oficial',
      adminGroupJid: 'staff@g.us',
      adminGroupName: 'Grupo Staff',
      welcomeVeteranTemplate: 'Bem vindo veterano',
    });

    expect(updateGroupCfgSpy).toHaveBeenCalledTimes(1);
    const savedDestCfg = JSON.parse(updateGroupCfgSpy.mock.calls[0][2]);
    expect(savedDestCfg.antiLinkMode).toBe('all_links');
    expect(savedDestCfg.aiCustomGroupPersona).toBe('Preservada');

    expect(jsonSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        updatedCommunitiesCount: 1,
        updatedGroupsCount: 1,
      })
    );
  });
});
