import { v4 as uuidv4 } from 'uuid';
import { buildNexusWaMcpManifests } from '../../mcp/nexuswaMcpRegistry.js';
import { groupsRepository } from '../../repositories/groupsRepository.js';
import { instancesRepository } from '../../repositories/instancesRepository.js';
import { postsRepository } from '../../repositories/postsRepository.js';
import { tenantRepository } from '../../repositories/tenantRepository.js';
import type { GroupConfig } from '../../types/index.js';
import { aiRouterService } from '../ai/aiRouterService.js';
import { logService } from '../audit/logService.js';
import { emailService } from '../emailService.js';
import { tenantService } from '../tenantService.js';
import { botSafetyGuardService } from '../whatsapp/botSafetyGuardService.js';
import { applyGroupConfigPatch } from '../whatsapp/configCopyHelper.js';
import { detectGroupCategory } from '../whatsapp/groupClassificationService.js';
import { mergeGroupConfig } from '../whatsapp/groupHelper.js';

export interface SetupBlueprint {
  id: string;
  name: string;
  badge: string;
  description: string;
  recommendedFor: string;
  configPatch: Partial<GroupConfig>;
}

export const ASSISTED_SETUP_BLUEPRINTS: SetupBlueprint[] = [
  {
    id: 'vendas_ofertas',
    name: 'Comunidade de Vendas & Ofertas',
    badge: 'Comercial',
    description: 'Bloqueia links de concorrentes, ativa Anti-Scam, IA consultiva de vendas, Modo Noturno 22h–08h e Mini-App Admin.',
    recommendedFor: 'Lojas, infoprodutos, afiliados e grupos de ofertas',
    configPatch: {
      botEnabled: true,
      antiLinkMode: 'whitelist_only',
      antiLinkPenalty: 'delete_warn',
      antiFloodEnabled: true,
      antiFloodMaxMessages: 5,
      nightModeEnabled: true,
      nightCloseTime: '22:00',
      nightOpenTime: '08:00',
      nightPreWarningMinutes: 10,
      aiEnabled: true,
      aiTriggerMode: 'keywords',
      aiKeywords: ['preço', 'valor', 'comprar', 'pix', 'suporte', 'bot'],
      antiScam: { enabled: true, minTrustScoreForLinks: 55, blockShorteners: true, penalty: 'delete_warn' },
      miniApp: { enabled: true, allowAdminWebLink: true, allowMemberWebLink: false },
    },
  },
  {
    id: 'links_divulgacao',
    name: 'Rede de Divulgação & Grupos de Links',
    badge: 'Divulgação',
    description: 'Classifica como Grupo de Links, libera links controlados com Anti-Flood + Anti-Scam + Anti-Spam repetitivo.',
    recommendedFor: 'Grupos de divulgação, parcerias e troca de links',
    configPatch: {
      botEnabled: true,
      groupCategory: 'links_promo',
      antiLinkMode: 'off',
      antiFloodEnabled: true,
      antiFloodMaxMessages: 4,
      antiFloodWindowSeconds: 15,
      antiScam: { enabled: true, minTrustScoreForLinks: 30, blockShorteners: false, penalty: 'delete_warn' },
      nightModeEnabled: false,
      presentationEnabled: false,
      miniApp: { enabled: true, allowAdminWebLink: true, allowMemberWebLink: false },
    },
  },
  {
    id: 'comunidade_vip',
    name: 'Comunidade VIP / Assinatura Paga',
    badge: 'VIP',
    description: 'Blindagem forte, Captcha anti-bot, Apresentação obrigatória, Modo X9, Anti-Roubo de Admin e IA executiva.',
    recommendedFor: 'Mentorias, clubes fechados e grupos alugados',
    configPatch: {
      botEnabled: true,
      groupCategory: 'vip_paid',
      antiLinkMode: 'block_all',
      antiLinkPenalty: 'strike',
      antiRaidEnabled: true,
      presentationEnabled: true,
      presentationMinutes: 120,
      entryCaptcha: { enabled: true, mode: 'math', timeoutSeconds: 180, actionOnFail: 'notify_admins' },
      antiScam: { enabled: true, minTrustScoreForLinks: 65, blockShorteners: true, penalty: 'strike' },
      x9: {
        enabled: true,
        notifyDeleted: true,
        notifyEdited: true,
        notifyPromoted: true,
        notifyDemoted: true,
        notifyPinned: true,
        notifyLinkChanged: true,
        notifyJoinApproval: true,
      },
      miniApp: { enabled: true, allowAdminWebLink: true, allowMemberWebLink: true },
    },
  },
  {
    id: 'gamer_entretenimento',
    name: 'Grupo Gamer, RPG & Entretenimento',
    badge: 'Engajamento',
    description: 'Liga Economia Gold, XP/Leveling, Jogos 216 Arcade, Figurinhas Neon/Meme e IA descontraída com anti-spam.',
    recommendedFor: 'Comunidades gamer, animes, resenha e engajamento',
    configPatch: {
      botEnabled: true,
      antiLinkMode: 'whatsapp_groups_only',
      antiFloodEnabled: true,
      stickerStyleDefault: 'neon_cyber',
      leveling: {
        enabled: true,
        xpPerMessage: 12,
        xpCooldownSeconds: 25,
        announceLevelUp: true,
        dailyRankingEnabled: true,
        weeklyRankingEnabled: true,
        goldRewardPerLevel: 60,
      },
      fun: {
        enabled: true,
        chatGamesEnabled: true,
        html5GamesEnabled: true,
        relationshipEnabled: true,
        metersEnabled: true,
        rafflesEnabled: true,
        footballEnabled: true,
        simiEnabled: false,
        nsfwEnabled: false,
      },
      miniApp: { enabled: true, allowAdminWebLink: true, allowMemberWebLink: true },
    },
  },
  {
    id: 'blindagem_maxima',
    name: 'Blindagem Máxima Anti-Raid & Anti-Scam',
    badge: 'Segurança',
    description: 'Proteção total contra ataques, golpes PIX/phishing, invasões DDI, links maliciosos, Captcha e Modo X9.',
    recommendedFor: 'Grupos públicos grandes sob risco de raid ou spam',
    configPatch: {
      botEnabled: true,
      antiLinkMode: 'block_all',
      antiLinkPenalty: 'strike',
      antiFloodEnabled: true,
      antiFloodMaxMessages: 4,
      antiRaidEnabled: true,
      antiRaidMaxJoins: 4,
      enforceGlobalBlacklist: true,
      blockInternationalNumbers: true,
      entryCaptcha: { enabled: true, mode: 'math', timeoutSeconds: 180, actionOnFail: 'kick' },
      antiScam: { enabled: true, minTrustScoreForLinks: 60, blockShorteners: true, penalty: 'delete_warn' },
      miniApp: { enabled: true, allowAdminWebLink: true, allowMemberWebLink: false },
    },
  },
];

class AssistedSetupService {
  public listMcpServersCatalog() {
    return buildNexusWaMcpManifests().map((m) => ({
      id: m.id,
      name: m.name,
      version: m.version,
      description: m.description,
      toolsCount: m.tools.length,
      stdioCommand: `node ${m.scriptPath} --server=${m.id} --mcp-stdio`,
      tools: m.tools.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
      })),
    }));
  }

  public async executeMcpTool(params: {
    tenantId: string;
    actorName: string;
    serverId: string;
    toolName: string;
    args: Record<string, any>;
  }) {
    const manifests = buildNexusWaMcpManifests();
    const server = manifests.find((m) => m.id === params.serverId);
    if (!server) throw new Error(`Servidor MCP "${params.serverId}" não encontrado.`);
    const tool = server.tools.find((t) => t.name === params.toolName);
    if (!tool) throw new Error(`Ferramenta "${params.toolName}" não encontrada em "${params.serverId}".`);

    const output = await tool.handler(params.args || {}, {
      tenantId: params.tenantId,
      actorName: params.actorName,
    });

    await logService
      .record({
        tenantId: params.tenantId,
        category: 'system',
        severity: 'action',
        actorName: params.actorName,
        title: `MCP ${params.serverId} → ${params.toolName} executado`,
        actionTaken: `mcp_tool_${params.toolName}`,
      })
      .catch(() => {});

    return { serverId: server.id, toolName: tool.name, output };
  }

  public async runWorkspaceDiagnostic(tenantId: string) {
    const [instances, groups, communities, routes, keyInfo, postLists, killState, rawGs] = await Promise.all([
      instancesRepository.listByTenant(tenantId).catch(() => []),
      groupsRepository.listGroups(tenantId).catch(() => []),
      groupsRepository.listCommunities(tenantId).catch(() => []),
      aiRouterService.listRoutes(tenantId).catch(() => []),
      tenantService.resolveGeminiKey(tenantId).catch(() => ({ apiKey: '' })),
      postsRepository.listLists(tenantId).catch(() => []),
      botSafetyGuardService.getKillSwitchState(tenantId),
      tenantRepository.getGlobalSettingsJson(tenantId).catch(() => '{}'),
    ]);

    let gs: any = {};
    try {
      gs = rawGs ? JSON.parse(rawGs) : {};
    } catch {}

    const connectedChips = instances.filter((i: any) => i.status === 'connected').length;
    const adminGroups = groups.filter((g: any) => Boolean(g.bot_is_admin || g.bot_role === 'OWNER'));
    const linksGroups = groups.filter((g: any) => g.group_category === 'links_promo');
    const hasAi = Boolean(keyInfo.apiKey || routes.some((r: any) => r.isEnabled));
    const hasOwners = Array.isArray(gs.ownerJids) && gs.ownerJids.length > 0;
    const emailInfo = emailService.getDeliveryInfo();

    const pillars = [
      {
        id: 'chips',
        title: '01 · Chips WhatsApp',
        status: connectedChips > 0 ? 'ready' : 'pending',
        score: connectedChips > 0 ? 100 : 0,
        summary:
          connectedChips > 0
            ? `${connectedChips}/${instances.length} chip(s) conectado(s) e prontos.`
            : 'Nenhum chip WhatsApp conectado no momento.',
        suggestedTab: 'multichip',
        autoFixTool: null,
      },
      {
        id: 'ai',
        title: '02 · Inteligência Artificial & Figurinhas',
        status: hasAi ? 'ready' : 'pending',
        score: hasAi ? 100 : 25,
        summary: hasAi
          ? `IA configurada (${routes.filter((r: any) => r.isEnabled).length} rota(s) + estúdio de 8 modelos de figurinhas pronto).`
          : 'Adicione sua chave Gemini/Groq/OpenAI na aba 03 · IA para liberar conversas e artes generativas.',
        suggestedTab: 'ai',
        autoFixTool: { serverId: 'nexuswa-ai-media-mcp', toolName: 'audit_ai_and_stickers' },
      },
      {
        id: 'groups',
        title: '03 · Comunidades, Grupos & Mini-App',
        status: adminGroups.length > 0 ? 'ready' : groups.length > 0 ? 'warn' : 'pending',
        score: adminGroups.length > 0 ? 100 : groups.length > 0 ? 60 : 0,
        summary: `${communities.length} comunidade(s), ${adminGroups.length} grupo(s) Admin, ${linksGroups.length} grupo(s) de Links.`,
        suggestedTab: 'groups',
        autoFixTool: { serverId: 'nexuswa-whatsapp-mcp', toolName: 'classify_groups' },
      },
      {
        id: 'posts',
        title: '04 · Central de Postagens & Links',
        status: postLists.length > 0 ? 'ready' : 'warn',
        score: postLists.length > 0 ? 100 : 50,
        summary:
          postLists.length > 0
            ? `${postLists.length} campanha(s) cadastrada(s) e ${linksGroups.length} grupo(s) de links detectados.`
            : 'Nenhuma campanha criada ainda. Classifique seus grupos de links e crie uma lista segura.',
        suggestedTab: 'posts',
        autoFixTool: { serverId: 'nexuswa-posts-growth-mcp', toolName: 'list_promo_link_groups_and_lists' },
      },
      {
        id: 'security',
        title: '05 · Segurança, Multi-Donos & Kill Switch',
        status: !killState.active && hasOwners ? 'ready' : killState.active ? 'warn' : 'warn',
        score: killState.active ? 50 : hasOwners ? 100 : 65,
        summary: killState.active
          ? '⚠️ Kill Switch Global está ATIVO (bot pausado em todos os grupos).'
          : hasOwners
            ? `${gs.ownerJids.length} número(s) de Dono configurados para !panico e controle total.`
            : 'Cadastre seu número em Multi-Donos (04.5) para poder usar !panico pelo WhatsApp.',
        suggestedTab: 'groups',
        autoFixTool: { serverId: 'nexuswa-security-ops-mcp', toolName: 'audit_workspace_security' },
      },
      {
        id: 'email_2fa',
        title: '06 · E-mail Transacional & 2FA',
        status: emailInfo.providers.includes('resend_https') ? 'ready' : 'warn',
        score: emailInfo.providers.includes('resend_https') ? 100 : 75,
        summary: emailInfo.providers.includes('resend_https')
          ? 'Resend API HTTPS ativo (entrega instantânea sem bloqueio SMTP).'
          : 'Use App Autenticador (TOTP) no 2FA (funciona 100% offline) ou configure RESEND_API_KEY.',
        suggestedTab: 'overview',
        autoFixTool: null,
      },
    ];

    const overallScore = Math.round(pillars.reduce((acc, p) => acc + p.score, 0) / pillars.length);
    const healthLabel =
      killState.active
        ? 'Bot Pausado (Kill Switch Ativo)'
        : overallScore >= 85
          ? 'Excelente — Pronto para Produção'
          : overallScore >= 60
            ? 'Operacional — Ajustes Recomendados'
            : 'Configuração Inicial Pendente';

    return {
      overallScore,
      healthLabel,
      killSwitchActive: Boolean(killState.active),
      emergencyKillSwitch: killState,
      stats: {
        chipsConnected: connectedChips,
        chipsTotal: instances.length,
        groupsTotal: groups.length,
        adminGroups: adminGroups.length,
        linksGroups: linksGroups.length,
        communities: communities.length,
        postLists: postLists.length,
      },
      pillars,
      blueprints: ASSISTED_SETUP_BLUEPRINTS.map((b) => ({
        id: b.id,
        name: b.name,
        badge: b.badge,
        tagline: b.description,
        description: b.description,
        idealFor: b.recommendedFor,
        recommendedFor: b.recommendedFor,
      })),
    };
  }

  public async buildAssistedPlan(params: {
    tenantId: string;
    blueprintId?: string;
    goalText?: string;
    targetScope?: 'all_admin_groups' | 'links_groups' | 'community' | 'selected_groups';
    communityId?: string;
    groupIds?: string[];
  }) {
    const groups = await groupsRepository.listGroups(params.tenantId);
    const scope = params.targetScope || 'all_admin_groups';

    let matchedGroups = groups.filter((g: any) => {
      if (scope === 'selected_groups' && Array.isArray(params.groupIds) && params.groupIds.length > 0) {
        return params.groupIds.includes(g.id);
      }
      if (scope === 'community' && params.communityId) {
        return g.community_id === params.communityId && Boolean(g.bot_is_admin || g.bot_role === 'OWNER');
      }
      if (scope === 'links_groups') {
        return g.group_category === 'links_promo' || detectGroupCategory({ name: g.name, description: g.description, botIsAdmin: Boolean(g.bot_is_admin) }) === 'links_promo';
      }
      return Boolean(g.bot_is_admin || g.bot_role === 'OWNER');
    });

    // Inferência inteligente do Blueprint a partir do texto livre se blueprintId não informado
    let selectedBlueprint = ASSISTED_SETUP_BLUEPRINTS.find((b) => b.id === params.blueprintId);
    const goalLower = String(params.goalText || '').toLowerCase();
    if (!selectedBlueprint && goalLower) {
      if (/link|divulga|parceria|an[uú]ncio/.test(goalLower)) {
        selectedBlueprint = ASSISTED_SETUP_BLUEPRINTS.find((b) => b.id === 'links_divulgacao');
      } else if (/venda|loja|oferta|pix|cliente/.test(goalLower)) {
        selectedBlueprint = ASSISTED_SETUP_BLUEPRINTS.find((b) => b.id === 'vendas_ofertas');
      } else if (/vip|pago|mentoria|exclusivo/.test(goalLower)) {
        selectedBlueprint = ASSISTED_SETUP_BLUEPRINTS.find((b) => b.id === 'comunidade_vip');
      } else if (/game|jogo|rpg|gold|divers|figurinha/.test(goalLower)) {
        selectedBlueprint = ASSISTED_SETUP_BLUEPRINTS.find((b) => b.id === 'gamer_entretenimento');
      } else if (/raid|ataque|golpe|scam|blind|captcha/.test(goalLower)) {
        selectedBlueprint = ASSISTED_SETUP_BLUEPRINTS.find((b) => b.id === 'blindagem_maxima');
      }
    }
    if (!selectedBlueprint) {
      selectedBlueprint = ASSISTED_SETUP_BLUEPRINTS[0];
    }

    const patch: Partial<GroupConfig> = JSON.parse(JSON.stringify(selectedBlueprint.configPatch));

    // Ajustes dinâmicos a partir de instruções naturais no goalText
    if (goalLower) {
      const nightMatch = /(\d{2}):(\d{2}).*?(\d{2}):(\d{2})/.exec(goalLower);
      if (nightMatch) {
        patch.nightModeEnabled = true;
        patch.nightCloseTime = `${nightMatch[1]}:${nightMatch[2]}`;
        patch.nightOpenTime = `${nightMatch[3]}:${nightMatch[4]}`;
      } else if (/noturno|fechar\s+[àa]\s+noite/.test(goalLower)) {
        patch.nightModeEnabled = true;
      }
      if (/captcha/.test(goalLower)) {
        patch.entryCaptcha = { enabled: true, mode: 'math', timeoutSeconds: 180, actionOnFail: 'warn_only' };
      }
      if (/scam|golpe|phishing/.test(goalLower)) {
        patch.antiScam = { enabled: true, minTrustScoreForLinks: 50, blockShorteners: true, penalty: 'delete_warn' };
      }
      if (/mini.?app|menu\s+membro/.test(goalLower)) {
        patch.miniApp = { enabled: true, allowAdminWebLink: true, allowMemberWebLink: true };
      }
    }

    const actions: string[] = [];
    if (patch.botEnabled) actions.push('Ativar Bot nos grupos selecionados');
    if (patch.groupCategory) actions.push(`Classificar categoria como "${patch.groupCategory}"`);
    if (patch.antiLinkMode) actions.push(`Anti-Link → ${patch.antiLinkMode}`);
    if (patch.antiFloodEnabled) actions.push(`Anti-Flood → ATIVO (máx. ${patch.antiFloodMaxMessages || 5} msgs)`);
    if (patch.antiRaidEnabled) actions.push('Anti-Raid contra invasões em massa → ATIVO');
    if (patch.entryCaptcha?.enabled) {
      actions.push(
        `Captcha Anti-Bot na entrada → ATIVO (${patch.entryCaptcha.mode === 'keyword' ? 'Palavra-chave' : 'Matemático'}, ${patch.entryCaptcha.timeoutSeconds || 180}s)`
      );
    }
    if (patch.antiScam?.enabled) {
      actions.push(`Anti-Scam & Trust Score (0 Tokens) → ATIVO (score mín. ${patch.antiScam.minTrustScoreForLinks})`);
    }
    if (patch.nightModeEnabled) {
      actions.push(`Modo Noturno → ${patch.nightCloseTime || '22:00'} até ${patch.nightOpenTime || '08:00'}`);
    }
    if (patch.presentationEnabled) {
      actions.push(`Apresentação Obrigatória → ATIVA (${patch.presentationMinutes || 120} min)`);
    }
    if (patch.aiEnabled) {
      actions.push(`IA Conversacional Dual → ATIVA (${patch.aiTriggerMode || 'mention_or_reply'})`);
    }
    if (patch.miniApp?.enabled) {
      actions.push(
        `Mini-App Interativo (!menu) → Admin Web ${patch.miniApp.allowAdminWebLink ? 'ON' : 'OFF'} / Membro Web ${patch.miniApp.allowMemberWebLink ? 'ON' : 'OFF'}`
      );
    }
    if (patch.x9?.enabled) actions.push('Modo X9 (Auditoria de Staff) → ATIVO');
    if (patch.leveling?.enabled) actions.push('Sistema de XP, Patentes & Ranking → ATIVO');
    if (patch.fun?.enabled) actions.push('Jogos de Chat & 216 Jogos Arcade HTML5 → ATIVOS');
    if (patch.stickerStyleDefault) actions.push(`Modelo Padrão de Figurinha (!s) → ${patch.stickerStyleDefault}`);

    const warnings: string[] = [];
    if (matchedGroups.length === 0) {
      warnings.push(
        scope === 'links_groups'
          ? 'Nenhum grupo está classificado como "Links & Divulgação" ainda. Classifique grupos na aba 04 ou execute a tool MCP "classify_groups".'
          : scope === 'selected_groups'
            ? 'Selecione pelo menos 1 grupo na lista acima antes de gerar/aplicar o plano.'
            : 'Nenhum grupo onde o bot é Admin foi encontrado. Sincronize seus grupos na aba 04 · Comunidades & Grupos ou promova o chip a Admin.'
      );
    }
    const killState = await botSafetyGuardService.getKillSwitchState(params.tenantId);
    if (killState.active) {
      warnings.push('O Kill Switch Global está ATIVO (bot pausado em todos os grupos). As configurações serão salvas, mas o bot só atuará após retomar.');
    }

    const mappedTargets = matchedGroups.slice(0, 50).map((g: any) => ({
      id: g.id,
      name: g.name,
      groupCategory: g.group_category || 'admin_managed',
    }));

    return {
      blueprint: {
        id: selectedBlueprint.id,
        name: selectedBlueprint.name,
        badge: selectedBlueprint.badge,
        tagline: selectedBlueprint.description,
        description: selectedBlueprint.description,
        idealFor: selectedBlueprint.recommendedFor,
        recommendedFor: selectedBlueprint.recommendedFor,
      },
      targetScope: scope,
      targetGroupsCount: matchedGroups.length,
      targetGroups: mappedTargets,
      targetGroupIds: mappedTargets.map((g) => g.id),
      targetGroupNames: mappedTargets.map((g) => g.name),
      actions,
      warnings,
      configPatch: patch,
      mcpSteps: [
        { serverId: 'nexuswa-whatsapp-mcp', toolName: 'classify_groups', label: 'Reclassificar grupos (Admin / Links / Membro)' },
        { serverId: 'nexuswa-groups-config-mcp', toolName: 'apply_blueprint_patch', label: `Aplicar "${selectedBlueprint.name}" em ${matchedGroups.length} grupo(s) com snapshot` },
      ],
    };
  }

  public async executeAssistedPlan(params: {
    tenantId: string;
    actorName: string;
    blueprintId?: string;
    goalText?: string;
    targetScope?: 'all_admin_groups' | 'links_groups' | 'community' | 'selected_groups';
    communityId?: string;
    groupIds?: string[];
    applyConfigPatch?: Partial<GroupConfig>;
  }) {
    const plan = await this.buildAssistedPlan(params);
    const patchToApply =
      params.applyConfigPatch && Object.keys(params.applyConfigPatch).length > 0
        ? params.applyConfigPatch
        : plan.configPatch;

    const targetIds = plan.targetGroups.map((g) => g.id);
    const rows = targetIds.length > 0 ? await groupsRepository.findGroupsByIds(params.tenantId, targetIds) : [];
    const snapshotItems: Array<{ groupId: string; previousConfig: any }> = [];

    for (const row of rows) {
      let prevCfg: any = {};
      try {
        prevCfg = JSON.parse(row.config_json || '{}');
      } catch {}
      snapshotItems.push({ groupId: row.id, previousConfig: prevCfg });
      const nextCfg = applyGroupConfigPatch(prevCfg, patchToApply);
      await groupsRepository.updateGroupConfigJson(params.tenantId, row.id, JSON.stringify(nextCfg));
      if (patchToApply.groupCategory) {
        await groupsRepository.updateGroupClassification({
          tenantId: params.tenantId,
          groupId: row.id,
          groupCategory: patchToApply.groupCategory,
          customTagsJson: JSON.stringify(nextCfg.customTags || []),
        });
      }
    }

    const snapshotId = uuidv4();
    if (rows.length > 0) {
      await groupsRepository
        .createConfigSnapshot?.({
          id: snapshotId,
          tenantId: params.tenantId,
          targetType: 'group',
          targetId: rows[0].id,
          targetName: `Assistente MCP (${plan.blueprint.name})`,
          actorName: params.actorName,
          reason: `Configuração assistida MCP aplicada em ${rows.length} grupo(s)`,
          toneLabel: plan.blueprint.name,
          itemsJson: JSON.stringify(snapshotItems),
          appliedKeysJson: JSON.stringify(Object.keys(patchToApply)),
        })
        ?.catch(() => {});
    }

    await logService
      .record({
        tenantId: params.tenantId,
        category: 'ai_decision',
        severity: 'action',
        actorName: params.actorName,
        title: `Configuração Automática MCP "${plan.blueprint.name}" aplicada em ${rows.length} grupo(s)`,
        actionTaken: 'mcp_assisted_setup_applied',
        details: { blueprintId: plan.blueprint.id, updatedCount: rows.length, snapshotId },
      })
      .catch(() => {});

    return {
      blueprint: plan.blueprint,
      blueprintName: plan.blueprint.name,
      updatedCount: rows.length,
      snapshotId: rows.length > 0 ? snapshotId : null,
      targetGroupNames: rows.map((r: any) => String(r.name || r.group_jid)),
    };
  }
}

export const assistedSetupService = new AssistedSetupService();
