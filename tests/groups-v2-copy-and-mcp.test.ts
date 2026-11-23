import { describe, expect, it } from 'vitest';
import { createDefaultGroupConfig } from '../BE/config/defaults.js';
import { detectGroupCategory } from '../BE/services/whatsapp/groupClassificationService.js';
import {
  adaptDescriptionForTargetGroup,
  computeGroupCopyDiffPreview,
  GROUP_COPY_SECTION_KEYS,
  pickGroupConfigSections,
} from '../BE/services/whatsapp/configCopyHelper.js';
import { buildNexusWaMcpManifests } from '../BE/mcp/nexuswaMcpRegistry.js';
import { ASSISTED_SETUP_BLUEPRINTS } from '../BE/services/mcp/assistedSetupService.js';

describe('Wave 2 & Wave 5: Classificação de Grupos, Cópia v2 com Diff e 5 Servidores MCP', () => {
  it('classifica automaticamente Comunidade, Admin, Links/Divulgação, Staff, VIP e Apenas Participo', () => {
    expect(
      detectGroupCategory({ name: 'Avisos Comunidade Central', botIsAdmin: true, isCommunityAnnounce: true })
    ).toBe('community_hub');

    expect(
      detectGroupCategory({ name: 'Divulgação de Grupos e Links 24h', botIsAdmin: true })
    ).toBe('links_promo');

    expect(
      detectGroupCategory({ name: 'Equipe Staff Moderação', botIsAdmin: true, isStaffGroup: true })
    ).toBe('staff_ops');

    expect(
      detectGroupCategory({ name: 'Mentoria VIP Turma 4', botIsAdmin: true, groupRentalEnabled: true })
    ).toBe('vip_paid');

    expect(
      detectGroupCategory({ name: 'Bate-papo Geral', botIsAdmin: true })
    ).toBe('admin_managed');

    expect(
      detectGroupCategory({ name: 'Grupo de Amigos Aleatório', botIsAdmin: false })
    ).toBe('member_only');

    expect(
      detectGroupCategory({
        name: 'Grupo de Amigos',
        botIsAdmin: false,
        existingCategory: 'links_promo',
        manualOverride: true,
      })
    ).toBe('links_promo');
  });

  it('suporta todas as 11 seções de cópia, calcula diff preview antes/depois e adapta descrição', () => {
    expect(GROUP_COPY_SECTION_KEYS.length).toBe(11);
    expect(GROUP_COPY_SECTION_KEYS).toContain('miniapp');
    expect(GROUP_COPY_SECTION_KEYS).toContain('stickers');
    expect(GROUP_COPY_SECTION_KEYS).toContain('captcha_scam');
    expect(GROUP_COPY_SECTION_KEYS).toContain('description_rules');

    const source = createDefaultGroupConfig();
    source.antiLinkMode = 'block_all';
    source.entryCaptcha = { enabled: true, mode: 'math', timeoutSeconds: 180, actionOnFail: 'kick' };
    source.stickerStyleDefault = 'neon_cyber';

    const target = createDefaultGroupConfig();
    target.antiLinkMode = 'off';
    target.entryCaptcha = { enabled: false, mode: 'math', timeoutSeconds: 180, actionOnFail: 'warn_only' };
    target.stickerStyleDefault = 'die_cut_clean';

    const diffs = computeGroupCopyDiffPreview(source, target, ['shield', 'stickers', 'captcha_scam']);
    const fields = diffs.map((d) => d.field);
    expect(fields).toContain('antiLinkMode');
    expect(fields).toContain('stickerStyleDefault');
    expect(fields).toContain('entryCaptcha');

    const patch = pickGroupConfigSections(source, ['stickers']);
    expect(patch.stickerStyleDefault).toBe('neon_cyber');
    expect(patch.antiLinkMode).toBeUndefined();

    const adapted = adaptDescriptionForTargetGroup({
      sourceDescription: 'Bem-vindo ao Grupo Origem! Regras da {comunidade}.',
      sourceGroupName: 'Grupo Origem',
      targetGroupName: 'Grupo Destino VIP',
      targetCommunityName: 'Comunidade Nexus',
    });
    expect(adapted).toContain('Grupo Destino VIP');
    expect(adapted).toContain('Comunidade Nexus');
    expect(adapted).not.toContain('Grupo Origem');
  });

  it('expõe os 6 Servidores MCP oficiais e os 5 Blueprints de Configuração Automática', () => {
    const manifests = buildNexusWaMcpManifests();
    expect(manifests.length).toBe(6);
    expect(manifests.map((m) => m.id)).toEqual([
      'nexuswa-whatsapp-mcp',
      'nexuswa-groups-config-mcp',
      'nexuswa-ai-media-mcp',
      'nexuswa-posts-growth-mcp',
      'nexuswa-security-ops-mcp',
      'nexuswa-growth-mind-mcp',
    ]);

    for (const srv of manifests) {
      expect(srv.tools.length).toBeGreaterThanOrEqual(1);
      for (const tool of srv.tools) {
        expect(tool.serverId).toBe(srv.id);
        expect(typeof tool.handler).toBe('function');
        expect(tool.inputSchema.type).toBe('object');
      }
    }

    expect(ASSISTED_SETUP_BLUEPRINTS.length).toBe(5);
    for (const bp of ASSISTED_SETUP_BLUEPRINTS) {
      expect(bp.id).toBeTruthy();
      expect(bp.name).toBeTruthy();
      expect(Object.keys(bp.configPatch).length).toBeGreaterThan(2);
    }
  });
});
