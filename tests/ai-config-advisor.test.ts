import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import {
  ADVISOR_TONES,
  buildToneBaselineRecommendation,
  configAdvisorService,
  isAdvisorTone,
  mergeAiJsonOverBaseline,
} from '../BE/services/ai/configAdvisorService.js';
import { NotFoundError, ValidationError } from '../BE/middlewares/http.middleware.js';
import { createApp } from '../BE/server.js';
import { groupsRepository } from '../BE/repositories/groupsRepository.js';
import { fridayEngine } from '../BE/services/ai/fridayEngine.js';
import { logService } from '../BE/services/audit/logService.js';
import type { AdvisorTone } from '../BE/types/index.js';

vi.mock('../BD/connection.js', () => ({
  query: vi.fn(async () => []),
  exec: vi.fn(async () => ({ affectedRows: 1 })),
  universalQuery: vi.fn(async () => []),
  universalExec: vi.fn(async () => ({ affectedRows: 1 })),
  getDbHealthMetrics: vi.fn(async () => ({ ok: true })),
}));

vi.mock('../BE/services/security/jwtService.js', () => ({
  jwtService: {
    verifyAccessToken: vi.fn(async (token: string) => {
      if (token === 'valid-advisor-token') {
        return {
          userId: 'user-advisor-1',
          tokenVersion: 1,
          jti: 'jti-advisor-1',
        };
      }
      throw new Error('Token inválido.');
    }),
  },
}));

vi.mock('../BE/repositories/authRepository.js', () => ({
  authRepository: {
    findUserAuthRowById: vi.fn(async () => ({
      id: 'user-advisor-1',
      username: 'admin-teste',
      email: 'admin@nexuswa.local',
      role: 'TENANT_OWNER',
      tenant_id: 'tenant-advisor-1',
      is_active: 1,
      token_version: 1,
    })),
    findUserById: vi.fn(async () => ({
      id: 'user-advisor-1',
      two_factor_enabled: 0,
      two_factor_method: 'none',
    })),
  },
}));

vi.mock('../BE/services/tenantService.js', () => ({
  tenantService: {
    isOperational: vi.fn(async () => ({ allowed: true })),
    getById: vi.fn(async () => ({
      tenant: {
        id: 'tenant-advisor-1',
        name: 'Workspace Advisor',
        subscriptionStatus: 'ACTIVE',
        trialEndsAt: null,
        currentPeriodEnd: null,
        hasCustomGeminiKey: true,
        aiUsageCount: 10,
        aiName: 'NexusIA',
        aiPersonality: 'profissional',
        alertsEnabled: false,
        alertWhatsappPhone: null,
        globalSettings: {},
      },
      plan: {
        id: 'plan-pro',
        name: 'Pro Studio',
        maxChips: 5,
        maxGroups: 50,
        maxCommunities: 10,
        aiMonthlyLimit: 5000,
        allowGlobalAiKey: true,
      },
      operational: { allowed: true },
    })),
  },
}));

vi.mock('../BE/repositories/groupsRepository.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../BE/repositories/groupsRepository.js')>();
  return {
    ...actual,
    groupsRepository: {
      ...actual.groupsRepository,
      findGroupById: vi.fn(),
      listRecentMessages: vi.fn(async () => []),
      updateGroupConfigJson: vi.fn(async () => {}),
      findCommunityById: vi.fn(),
      updateCommunity: vi.fn(async () => {}),
      listCommunityGroupsFull: vi.fn(async () => []),
      listCommunityGroupsConfig: vi.fn(async () => []),
      createConfigSnapshot: vi.fn(async () => {}),
      listConfigSnapshots: vi.fn(async () => []),
      findConfigSnapshotById: vi.fn(),
      markConfigSnapshotRolledBack: vi.fn(async () => {}),
    },
  };
});

vi.mock('../BE/services/ai/fridayEngine.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../BE/services/ai/fridayEngine.js')>();
  return {
    ...actual,
    fridayEngine: {
      ...actual.fridayEngine,
      generateJsonWithFallback: vi.fn(),
    },
  };
});

vi.mock('../BE/services/audit/logService.js', () => ({
  logService: {
    record: vi.fn(async () => {}),
    list: vi.fn(async () => ({ total: 0, logs: [] })),
  },
}));

const EMOJI_REGEX = /\p{Extended_Pictographic}/u;

describe('AI Config Advisor — Tones, Heuristics & Sanitization', () => {
  const allTones: AdvisorTone[] = [
    'animador',
    'criativo',
    'serio',
    'brincalhao',
    'acolhedor',
    'vendas',
    'educativo',
  ];

  it('valida todos os 7 tons e gera baseline sem emojis Unicode', () => {
    for (const tone of allTones) {
      expect(isAdvisorTone(tone)).toBe(true);
      const rec = buildToneBaselineRecommendation({
        targetType: 'group',
        targetId: 'grp-1',
        targetName: 'Comunidade Builders Brasil',
        description: 'Grupo de programação, TypeScript e negócios digitais',
        tone,
        participantsCount: 45,
        linkedGroupsCount: 1,
        recentMessages: [{ senderName: 'Ana', text: 'Pessoal, qual dica de deploy vocês indicam?' }],
        customInstructions: 'Evite mensagens longas demais 🚀',
      });

      expect(rec.tone).toBe(tone);
      expect(rec.generationMode).toBe('heuristic_fallback');
      expect(rec.highlights.length).toBeGreaterThanOrEqual(3);

      const stringsToVerify = [
        rec.analysisSummary,
        rec.detectedCategory,
        ...rec.highlights,
        rec.configPatch.aiCustomGroupPersona,
        rec.configPatch.greeting.morningMessage,
        rec.configPatch.greeting.afternoonMessage,
        rec.configPatch.greeting.nightMessage,
        ...Object.values(rec.configPatch.templates),
      ];
      for (const s of stringsToVerify) {
        expect(EMOJI_REGEX.test(s)).toBe(false);
      }
    }

    expect(isAdvisorTone('desconhecido')).toBe(false);
  });

  it('adapta grupos de avisos e multidões (>= 120 membros) automaticamente', () => {
    const announceRec = buildToneBaselineRecommendation({
      targetType: 'group',
      targetId: 'grp-ann',
      targetName: 'Mural de Avisos Oficiais',
      description: 'Canal oficial de comunicados',
      tone: 'animador',
      participantsCount: 250,
      linkedGroupsCount: 1,
      recentMessages: [],
      isAnnouncementGroup: true,
    });

    expect(announceRec.detectedCategory).toBe('Canal de Avisos / Comunicados');
    expect(announceRec.configPatch.aiEnabled).toBe(false);
    expect(announceRec.configPatch.presentationEnabled).toBe(false);
    expect(announceRec.configPatch.antiLinkMode).toBe('block_all');
    expect(announceRec.configPatch.antiFloodMaxMessages).toBe(
      Math.max(4, ADVISOR_TONES.animador.antiFloodMaxMessages - 1)
    );
    expect(announceRec.configPatch.fun.enabled).toBe(false);
    expect(announceRec.configPatch.leveling.enabled).toBe(false);
  });

  it('sanitiza resposta Gemini, aplica fallback de enums inválidos e faz clamp numérico', () => {
    const baseline = buildToneBaselineRecommendation({
      targetType: 'group',
      targetId: 'grp-2',
      targetName: 'Clube Dev',
      description: 'Grupo de código',
      tone: 'criativo',
      participantsCount: 60,
      linkedGroupsCount: 1,
      recentMessages: [],
    });

    const merged = mergeAiJsonOverBaseline(baseline, {
      detectedCategory: 'Engenharia & Produto 🔥',
      analysisSummary: 'Grupo técnico ativo sobre TypeScript e arquitetura 🚀.',
      highlights: ['Foco em debates técnicos ✨', 'Anti-spam calibrado'],
      configPatch: {
        aiEnabled: true,
        aiTriggerMode: 'modo_invalido_inventado',
        aiKeywords: ['api🔥', 'deploy', ''],
        aiCooldownSeconds: 9999,
        aiCustomGroupPersona: 'Seja técnico, criativo e objetivo 🎯.',
        presentationMinutes: 2,
        presentationActionOnExpire: 'ban_para_sempre',
        antiLinkMode: 'liberar_tudo',
        antiLinkPenalty: 'explodir',
        antiFloodMaxMessages: 900,
        maxStrikesBeforeKick: 0,
        nightCloseTime: '99:99',
        nightOpenTime: '06:30',
        templates: {
          welcomeNew: 'Bem-vindo ao {grupo}, {mencao}! Envie sua intro em {prazo} 🎉.',
        },
      },
    });

    expect(merged.generationMode).toBe('ai_gemini');
    expect(merged.detectedCategory).toBe('Engenharia & Produto');
    expect(EMOJI_REGEX.test(merged.analysisSummary)).toBe(false);
    expect(EMOJI_REGEX.test(merged.configPatch.aiCustomGroupPersona)).toBe(false);
    expect(EMOJI_REGEX.test(merged.configPatch.templates.welcomeNew)).toBe(false);

    // Enum fallbacks
    expect(merged.configPatch.aiTriggerMode).toBe(baseline.configPatch.aiTriggerMode);
    expect(merged.configPatch.presentationActionOnExpire).toBe(baseline.configPatch.presentationActionOnExpire);
    expect(merged.configPatch.antiLinkMode).toBe(baseline.configPatch.antiLinkMode);
    expect(merged.configPatch.antiLinkPenalty).toBe(baseline.configPatch.antiLinkPenalty);

    // Clamping + HH:mm normalization
    expect(merged.configPatch.aiCooldownSeconds).toBe(120);
    expect(merged.configPatch.presentationMinutes).toBe(10);
    expect(merged.configPatch.antiFloodMaxMessages).toBe(30);
    expect(merged.configPatch.maxStrikesBeforeKick).toBe(1);
    expect(merged.configPatch.nightCloseTime).toBe(baseline.configPatch.nightCloseTime);
    expect(merged.configPatch.nightOpenTime).toBe('06:30');
    expect(merged.configPatch.templates.presentationRemoved).toBe(baseline.configPatch.templates.presentationRemoved);
  });
});

describe('ConfigAdvisorService — Recomendação & Aplicação em Grupos/Comunidades', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('usa saída Gemini quando disponível e faz fallback heurístico quando falha', async () => {
    vi.mocked(groupsRepository.findGroupById).mockResolvedValue({
      id: 'grp-10',
      group_jid: '1203630010@g.us',
      name: 'Ofertas Relâmpago SP',
      description: 'Descontos diários e promoções verificadas',
      participants_count: 140,
      admins_count: 3,
      bot_is_admin: 1,
      is_community_announce: 0,
      is_locked: 0,
    });
    vi.mocked(groupsRepository.listRecentMessages).mockResolvedValue([
      { sender_name: 'Carlos', message_text: 'Tem cupom de desconto para notebook hoje?' },
    ]);

    vi.mocked(fridayEngine.generateJsonWithFallback).mockResolvedValueOnce({
      ok: true,
      data: {
        detectedCategory: 'Ofertas & Promoções',
        analysisSummary: 'Grupo comercial com alta circulação de cupons.',
        highlights: ['Bloqueio preventivo de links concorrentes'],
        configPatch: {
          antiLinkMode: 'whitelist_only',
          aiTriggerMode: 'keywords',
          aiKeywords: ['cupom', 'oferta', 'frete'],
        },
      },
      keySource: 'tenant_byok',
    });

    const geminiRec = await configAdvisorService.recommendConfig({
      tenantId: 'tenant-advisor-1',
      targetType: 'group',
      targetId: 'grp-10',
      tone: 'vendas',
    });

    expect(geminiRec.generationMode).toBe('ai_gemini');
    expect(geminiRec.detectedCategory).toBe('Ofertas & Promoções');
    expect(geminiRec.configPatch.antiLinkMode).toBe('whitelist_only');
    expect(geminiRec.analyzedSignals.recentMessagesCount).toBe(1);
    expect(logService.record).toHaveBeenCalledTimes(1);

    vi.mocked(fridayEngine.generateJsonWithFallback).mockResolvedValueOnce({
      ok: false,
      error: 'Sem chave configurada',
    });

    const fallbackRec = await configAdvisorService.recommendConfig({
      tenantId: 'tenant-advisor-1',
      targetType: 'group',
      targetId: 'grp-10',
      tone: 'brincalhao',
    });

    expect(fallbackRec.generationMode).toBe('heuristic_fallback');
    expect(fallbackRec.tone).toBe('brincalhao');
    expect(fallbackRec.configPatch.fun.enabled).toBe(true);
  });

  it('analisa comunidade com subgrupos e lança erros adequados para tom inválido ou alvo inexistente', async () => {
    await expect(
      configAdvisorService.recommendConfig({
        tenantId: 'tenant-advisor-1',
        targetType: 'group',
        targetId: 'grp-10',
        tone: 'inexistente' as AdvisorTone,
      })
    ).rejects.toBeInstanceOf(ValidationError);

    vi.mocked(groupsRepository.findGroupById).mockResolvedValueOnce(null);
    await expect(
      configAdvisorService.recommendConfig({
        tenantId: 'tenant-advisor-1',
        targetType: 'group',
        targetId: 'nao-existe',
        tone: 'serio',
      })
    ).rejects.toBeInstanceOf(NotFoundError);

    vi.mocked(groupsRepository.findCommunityById).mockResolvedValueOnce({
      id: 'comm-99',
      name: 'Rede Founders',
      description: 'Comunidade de empreendedores SaaS',
      admin_group_jid: 'staff@g.us',
      admin_group_name: 'Staff Founders',
      total_participants: 320,
    });
    vi.mocked(groupsRepository.listCommunityGroupsFull).mockResolvedValueOnce([
      { id: 'sg-1', group_jid: 'sg1@g.us', name: 'Bate-papo Geral', participants_count: 190, description: '' },
      { id: 'sg-2', group_jid: 'sg2@g.us', name: 'Avisos', participants_count: 130, is_community_announce: 1, description: '' },
    ]);
    vi.mocked(fridayEngine.generateJsonWithFallback).mockResolvedValueOnce({
      ok: false,
      error: 'Offline',
    });

    const commRec = await configAdvisorService.recommendConfig({
      tenantId: 'tenant-advisor-1',
      targetType: 'community',
      targetId: 'comm-99',
      tone: 'serio',
    });

    expect(commRec.targetType).toBe('community');
    expect(commRec.analyzedSignals.linkedGroupsCount).toBe(2);
    expect(commRec.communitySummarySuggestion).toBeTruthy();
  });

  it('aplica patch whitelist em grupo e comunidade bloqueando poluição de protótipo', async () => {
    vi.mocked(groupsRepository.findGroupById).mockResolvedValueOnce({
      id: 'grp-22',
      group_jid: '1203630022@g.us',
      name: 'Turma Python',
      config_json: JSON.stringify({ botEnabled: true, antiLinkMode: 'off', extraCustomKeep: true }),
    });

    const maliciousPatch = JSON.parse(
      '{"__proto__":{"polluted":true},"evilAdminOverride":true,"antiLinkMode":"block_all","aiTriggerMode":"keywords","aiKeywords":["python","dúvida"]}'
    );

    const groupApply = await configAdvisorService.applyRecommendation({
      tenantId: 'tenant-advisor-1',
      actorName: 'admin-teste',
      targetType: 'group',
      targetId: 'grp-22',
      toneLabel: 'Educativo & Didático',
      configPatch: maliciousPatch,
    });

    expect(groupApply.updatedCount).toBe(1);
    expect((Object.prototype as any).polluted).toBeUndefined();
    const savedJsonCall = vi.mocked(groupsRepository.updateGroupConfigJson).mock.calls[0];
    const savedConfig = JSON.parse(savedJsonCall[2]);
    expect(savedConfig.antiLinkMode).toBe('block_all');
    expect(savedConfig.aiTriggerMode).toBe('keywords');
    expect(savedConfig.evilAdminOverride).toBeUndefined();

    // Comunidade + descrição + onlyAdminGroups
    vi.mocked(groupsRepository.findCommunityById).mockResolvedValueOnce({
      id: 'comm-77',
      name: 'Comunidade Criativa',
      description: 'Antiga',
      admin_group_jid: 'staff77@g.us',
      admin_group_name: 'Staff',
    });
    vi.mocked(groupsRepository.listCommunityGroupsConfig).mockResolvedValueOnce([
      { id: 'cg-1', config_json: JSON.stringify({ botEnabled: true }) },
      { id: 'cg-2', config_json: '{}' },
    ]);

    const commApply = await configAdvisorService.applyRecommendation({
      tenantId: 'tenant-advisor-1',
      actorName: 'admin-teste',
      targetType: 'community',
      targetId: 'comm-77',
      toneLabel: 'Criativo & Original',
      configPatch: { fun: { enabled: true } },
      onlyAdminGroups: true,
      communityDescription: 'Nova descrição otimizada ✨',
    });

    expect(commApply.updatedCount).toBe(2);
    expect(groupsRepository.listCommunityGroupsConfig).toHaveBeenCalledWith('tenant-advisor-1', 'comm-77', true);
    expect(groupsRepository.updateCommunity).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'comm-77',
        tenantId: 'tenant-advisor-1',
        description: 'Nova descrição otimizada',
      })
    );
    expect(groupsRepository.updateGroupConfigJson).toHaveBeenCalledTimes(3); // 1 group + 2 community subgroups

    await expect(
      configAdvisorService.applyRecommendation({
        tenantId: 'tenant-advisor-1',
        actorName: 'admin-teste',
        targetType: 'group',
        targetId: 'grp-22',
        configPatch: { unknownField: true },
      })
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('Rotas HTTP /api/ai/* (Consultor de Configuração)', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('recusa requisições sem token JWT (401)', async () => {
    const res = await request(app).get('/api/ai/advisor-tones');
    expect(res.status).toBe(401);
  });

  it('lista todos os 7 tons em GET /api/ai/advisor-tones', async () => {
    const res = await request(app)
      .get('/api/ai/advisor-tones')
      .set('Authorization', 'Bearer valid-advisor-token');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.tones).toHaveLength(7);
    expect(res.body.tones.map((t: any) => t.id)).toEqual(
      expect.arrayContaining(['animador', 'criativo', 'serio', 'brincalhao', 'acolhedor', 'vendas', 'educativo'])
    );
  });

  it('valida parâmetros em POST /api/ai/recommend-config e retorna recomendação', async () => {
    const badRes = await request(app)
      .post('/api/ai/recommend-config')
      .set('Authorization', 'Bearer valid-advisor-token')
      .send({ targetType: 'invalido', targetId: 'grp-1', tone: 'animador' });
    expect(badRes.status).toBe(400);

    vi.mocked(groupsRepository.findGroupById).mockResolvedValueOnce({
      id: 'grp-route-1',
      group_jid: '1203630088@g.us',
      name: 'Café & Humor',
      description: 'Resenha diária e memes leves',
      participants_count: 52,
      admins_count: 2,
      bot_is_admin: 1,
      is_community_announce: 0,
      is_locked: 0,
    });
    vi.mocked(fridayEngine.generateJsonWithFallback).mockResolvedValueOnce({
      ok: false,
      error: 'Fallback local testado',
    });

    const okRes = await request(app)
      .post('/api/ai/recommend-config')
      .set('Authorization', 'Bearer valid-advisor-token')
      .send({
        targetType: 'group',
        targetId: 'grp-route-1',
        tone: 'brincalhao',
        customInstructions: 'Pode liberar jogos à noite',
      });

    expect(okRes.status).toBe(200);
    expect(okRes.body.success).toBe(true);
    expect(okRes.body.recommendation.targetId).toBe('grp-route-1');
    expect(okRes.body.recommendation.tone).toBe('brincalhao');
    expect(okRes.body.recommendation.configPatch.fun.enabled).toBe(true);
  });

  it('aplica configuração recomendada via POST /api/ai/apply-recommended-config', async () => {
    const missingIdRes = await request(app)
      .post('/api/ai/apply-recommended-config')
      .set('Authorization', 'Bearer valid-advisor-token')
      .send({ targetType: 'group', targetId: '', configPatch: { botEnabled: true } });
    expect(missingIdRes.status).toBe(400);

    vi.mocked(groupsRepository.findGroupById).mockResolvedValueOnce({
      id: 'grp-apply-1',
      group_jid: '1203630099@g.us',
      name: 'Acolhimento Novo',
      config_json: '{}',
    });

    const okRes = await request(app)
      .post('/api/ai/apply-recommended-config')
      .set('Authorization', 'Bearer valid-advisor-token')
      .send({
        targetType: 'group',
        targetId: 'grp-apply-1',
        toneLabel: 'Acolhedor & Empático',
        configPatch: {
          aiEnabled: true,
          aiCustomGroupPersona: 'Seja gentil e paciente.',
          nightModeEnabled: true,
        },
      });

    expect(okRes.status).toBe(200);
    expect(okRes.body.success).toBe(true);
    expect(okRes.body.updatedCount).toBe(1);
    expect(okRes.body.targetName).toBe('Acolhimento Novo');
  });
});
