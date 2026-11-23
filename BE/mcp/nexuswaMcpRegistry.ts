import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env.js';
import { groupsRepository } from '../repositories/groupsRepository.js';
import { instancesRepository } from '../repositories/instancesRepository.js';
import { nexusMindRepository } from '../repositories/nexusMindRepository.js';
import { omnichannelRepository } from '../repositories/omnichannelRepository.js';
import { postsRepository } from '../repositories/postsRepository.js';
import { reportsRepository } from '../repositories/reportsRepository.js';
import { tenantRepository } from '../repositories/tenantRepository.js';
import { vipClubRepository } from '../repositories/vipClubRepository.js';
import { crmRepository } from '../repositories/crmRepository.js';
import {
  generateGroupCoverImage,
  STICKER_MODEL_CATALOG,
} from '../services/ai/aiAvatarService.js';
import { aiRouterService } from '../services/ai/aiRouterService.js';
import { fridayEngine } from '../services/ai/fridayEngine.js';
import { nexusMindService } from '../services/ai/nexusMindService.js';
import { analyticsService } from '../services/audit/analyticsService.js';
import { linkTrackerService } from '../services/posts/linkTrackerService.js';
import { emailService } from '../services/emailService.js';
import { tenantService } from '../services/tenantService.js';
import { botSafetyGuardService } from '../services/whatsapp/botSafetyGuardService.js';
import {
  applyGroupConfigPatch,
  computeGroupCopyDiffPreview,
  normalizeCopySections,
  pickGroupConfigSections,
} from '../services/whatsapp/configCopyHelper.js';
import { detectGroupCategory, isValidGroupCategory } from '../services/whatsapp/groupClassificationService.js';
import { mergeGroupConfig } from '../services/whatsapp/groupHelper.js';
import { sessionManager } from '../services/whatsapp/sessionManager.js';
import type { McpServerManifest, McpToolDefinition } from './shared/mcpProtocol.js';

const runnerScriptPath = path.resolve(process.cwd(), 'dist/BE/mcp/stdioRunner.js').replace(/\\/g, '/');

function requireTenantId(args: Record<string, any>, ctx?: { tenantId?: string }): string {
  const tid = String(ctx?.tenantId || args.tenantId || '').trim();
  if (!tid) throw new Error('tenantId é obrigatório para executar esta ferramenta MCP.');
  return tid;
}

export function buildNexusWaMcpManifests(): McpServerManifest[] {
  // 1. MCP WHATSAPP & MULTI-CHIP
  const whatsappTools: McpToolDefinition[] = [
    {
      name: 'check_chips_health',
      serverId: 'nexuswa-whatsapp-mcp',
      description: 'Inspeciona o status de conexão, fila anti-ban e quantidade de chips WhatsApp do workspace.',
      inputSchema: { type: 'object', properties: { tenantId: { type: 'string' } } },
      handler: async (args, ctx) => {
        const tenantId = requireTenantId(args, ctx);
        const rows = await instancesRepository.listByTenant(tenantId);
        const connected = rows.filter((r: any) => r.status === 'connected').length;
        return {
          totalChips: rows.length,
          connectedChips: connected,
          chips: rows.map((r: any) => ({
            id: r.id,
            name: r.name,
            role: r.role,
            status: r.status,
            phone: r.phone_number || null,
          })),
        };
      },
    },
    {
      name: 'classify_groups',
      serverId: 'nexuswa-whatsapp-mcp',
      description: 'Reclassifica automaticamente todos os grupos em Comunidade, Admin, Links/Divulgação, Staff, VIP ou Participante.',
      inputSchema: { type: 'object', properties: { tenantId: { type: 'string' }, forceAll: { type: 'boolean' } } },
      handler: async (args, ctx) => {
        const tenantId = requireTenantId(args, ctx);
        const [groups, communities] = await Promise.all([
          groupsRepository.listGroups(tenantId),
          groupsRepository.listCommunities(tenantId),
        ]);
        const staffJids = new Set(communities.map((c: any) => c.admin_group_jid).filter(Boolean));
        const counts: Record<string, number> = {};
        let updated = 0;

        for (const g of groups) {
          let cfgRaw: any = {};
          try {
            cfgRaw = JSON.parse(g.config_json || '{}');
          } catch {}
          const cfg = mergeGroupConfig(cfgRaw);
          const nextCat = detectGroupCategory({
            name: g.name,
            description: g.description,
            botIsAdmin: Boolean(g.bot_is_admin),
            botRole: g.bot_role,
            isCommunity: Boolean(g.is_community),
            isCommunityAnnounce: Boolean(g.is_community_announce),
            isStaffGroup: staffJids.has(g.group_jid),
            groupRentalEnabled: Boolean(cfg.groupRental?.enabled),
            existingCategory: g.group_category || cfg.groupCategory,
            manualOverride: !args.forceAll && Boolean(cfg.groupCategoryManual),
          });
          counts[nextCat] = (counts[nextCat] || 0) + 1;
          if (g.group_category !== nextCat || cfg.groupCategory !== nextCat) {
            cfg.groupCategory = nextCat;
            await groupsRepository.updateGroupClassification({
              tenantId,
              groupId: g.id,
              groupCategory: nextCat,
              customTagsJson: JSON.stringify(cfg.customTags || []),
              configJson: JSON.stringify(cfg),
            });
            updated++;
          }
        }
        return { totalGroups: groups.length, updatedCount: updated, distribution: counts };
      },
    },
    {
      name: 'set_emergency_kill_switch',
      serverId: 'nexuswa-whatsapp-mcp',
      description: 'Ativa ou desativa o Kill Switch Global de emergência que pausa ou religa o bot em todos os grupos.',
      inputSchema: {
        type: 'object',
        properties: { active: { type: 'boolean' }, reason: { type: 'string' } },
        required: ['active'],
      },
      handler: async (args, ctx) => {
        const tenantId = requireTenantId(args, ctx);
        return await botSafetyGuardService.setGlobalKillSwitch({
          tenantId,
          active: Boolean(args.active),
          actorName: ctx?.actorName || 'MCP Assistant',
          reason: args.reason ? String(args.reason) : 'Alterado via MCP WhatsApp',
          channel: 'panel',
        });
      },
    },
    {
      name: 'toggle_group_bot',
      serverId: 'nexuswa-whatsapp-mcp',
      description: 'Liga ou desliga o bot em um grupo específico.',
      inputSchema: {
        type: 'object',
        properties: { groupId: { type: 'string' }, botEnabled: { type: 'boolean' } },
        required: ['groupId', 'botEnabled'],
      },
      handler: async (args, ctx) => {
        const tenantId = requireTenantId(args, ctx);
        const row = await groupsRepository.findGroupById(tenantId, String(args.groupId));
        if (!row) throw new Error('Grupo não encontrado.');
        const cfg = mergeGroupConfig(JSON.parse(row.config_json || '{}'));
        cfg.botEnabled = Boolean(args.botEnabled);
        await groupsRepository.updateGroupConfigJson(tenantId, row.id, JSON.stringify(cfg));
        return { groupId: row.id, groupName: row.name, botEnabled: cfg.botEnabled };
      },
    },
  ];

  // 2. MCP GRUPOS & COMUNIDADES
  const groupsConfigTools: McpToolDefinition[] = [
    {
      name: 'audit_groups_overview',
      serverId: 'nexuswa-groups-config-mcp',
      description: 'Audita todos os grupos e comunidades separando Admin, Links/Divulgação, Participante e módulos ativos.',
      inputSchema: { type: 'object', properties: { tenantId: { type: 'string' } } },
      handler: async (args, ctx) => {
        const tenantId = requireTenantId(args, ctx);
        const [groups, communities, openReports] = await Promise.all([
          groupsRepository.listGroups(tenantId),
          groupsRepository.listCommunities(tenantId),
          reportsRepository.listReports({ tenantId, status: 'OPEN', limit: 100 }).catch(() => []),
        ]);
        const summary = {
          communitiesCount: communities.length,
          totalGroups: groups.length,
          adminGroups: groups.filter((g: any) => Boolean(g.bot_is_admin || g.bot_role === 'OWNER')).length,
          linksPromoGroups: groups.filter((g: any) => g.group_category === 'links_promo').length,
          memberOnlyGroups: groups.filter((g: any) => !g.bot_is_admin && g.bot_role !== 'OWNER').length,
          openReportsCount: openReports.length,
        };
        return summary;
      },
    },
    {
      name: 'preview_and_copy_group_config',
      serverId: 'nexuswa-groups-config-mcp',
      description: 'Gera preview de diff ou aplica cópia de configurações de 1 grupo modelo para múltiplos destinos.',
      inputSchema: {
        type: 'object',
        properties: {
          sourceGroupId: { type: 'string' },
          targetGroupIds: { type: 'array', items: { type: 'string' } },
          sections: { type: 'array', items: { type: 'string' } },
          dryRun: { type: 'boolean' },
        },
        required: ['sourceGroupId', 'targetGroupIds'],
      },
      handler: async (args, ctx) => {
        const tenantId = requireTenantId(args, ctx);
        const src = await groupsRepository.findGroupById(tenantId, String(args.sourceGroupId));
        if (!src) throw new Error('Grupo de origem não encontrado.');
        const targetIds = Array.isArray(args.targetGroupIds) ? args.targetGroupIds.map(String) : [];
        const targets = await groupsRepository.findGroupsByIds(tenantId, targetIds);
        const sections = normalizeCopySections(args.sections);
        const srcCfg = JSON.parse(src.config_json || '{}');

        if (args.dryRun !== false) {
          return {
            dryRun: true,
            sourceGroupName: src.name,
            sections,
            targets: targets.map((t: any) => ({
              groupId: t.id,
              groupName: t.name,
              diffs: computeGroupCopyDiffPreview(srcCfg, JSON.parse(t.config_json || '{}'), sections),
            })),
          };
        }

        const patch = pickGroupConfigSections(srcCfg, sections);
        for (const t of targets) {
          const next = applyGroupConfigPatch(JSON.parse(t.config_json || '{}'), patch);
          await groupsRepository.updateGroupConfigJson(tenantId, t.id, JSON.stringify(next));
        }
        return { dryRun: false, sourceGroupName: src.name, updatedCount: targets.length, sections };
      },
    },
    {
      name: 'configure_miniapp_defaults',
      serverId: 'nexuswa-groups-config-mcp',
      description: 'Configura o Mini-App interativo (!menu) em lote nos grupos administrados.',
      inputSchema: {
        type: 'object',
        properties: {
          enabled: { type: 'boolean' },
          allowAdminWebLink: { type: 'boolean' },
          allowMemberWebLink: { type: 'boolean' },
        },
      },
      handler: async (args, ctx) => {
        const tenantId = requireTenantId(args, ctx);
        const groups = await groupsRepository.listGroups(tenantId);
        let updated = 0;
        for (const g of groups) {
          if (!g.bot_is_admin && g.bot_role !== 'OWNER') continue;
          const cfg = mergeGroupConfig(JSON.parse(g.config_json || '{}'));
          cfg.miniApp = {
            enabled: args.enabled !== undefined ? Boolean(args.enabled) : true,
            allowAdminWebLink: args.allowAdminWebLink !== undefined ? Boolean(args.allowAdminWebLink) : true,
            allowMemberWebLink: args.allowMemberWebLink !== undefined ? Boolean(args.allowMemberWebLink) : false,
          };
          await groupsRepository.updateGroupConfigJson(tenantId, g.id, JSON.stringify(cfg));
          updated++;
        }
        return { updatedGroups: updated };
      },
    },
  ];

  // 3. MCP IA, IMAGENS & FIGURINHAS
  const aiMediaTools: McpToolDefinition[] = [
    {
      name: 'audit_ai_and_stickers',
      serverId: 'nexuswa-ai-media-mcp',
      description: 'Verifica chaves BYOK, rotas Multi-IA ativas e catálogo de 8 modelos de figurinhas.',
      inputSchema: { type: 'object', properties: { tenantId: { type: 'string' } } },
      handler: async (args, ctx) => {
        const tenantId = requireTenantId(args, ctx);
        const [routes, keyInfo] = await Promise.all([
          aiRouterService.listRoutes(tenantId).catch(() => []),
          tenantService.resolveGeminiKey(tenantId).catch(() => ({ apiKey: '', source: 'none' })),
        ]);
        return {
          hasGeminiKey: Boolean(keyInfo.apiKey),
          activeRoutesCount: routes.filter((r) => r.isEnabled).length,
          stickerModels: STICKER_MODEL_CATALOG.map((s) => ({
            id: s.id,
            label: s.label,
            category: s.category,
          })),
        };
      },
    },
    {
      name: 'generate_group_art_and_description',
      serverId: 'nexuswa-ai-media-mcp',
      description: 'Gera descrição otimizada e capa/imagem IA para um grupo específico.',
      inputSchema: {
        type: 'object',
        properties: {
          groupId: { type: 'string' },
          descriptionStyle: { type: 'string' },
          visualStyle: { type: 'string' },
          applyDescriptionToWhatsApp: { type: 'boolean' },
        },
        required: ['groupId'],
      },
      handler: async (args, ctx) => {
        const tenantId = requireTenantId(args, ctx);
        const row = await groupsRepository.findGroupById(tenantId, String(args.groupId));
        if (!row) throw new Error('Grupo não encontrado.');
        const desc = await fridayEngine.generateGroupDescription({
          tenantId,
          groupName: row.name,
          style: (args.descriptionStyle as any) || 'acolhedor',
          mode: 'ai',
        });
        if (args.applyDescriptionToWhatsApp) {
          const conn = sessionManager.resolveSocketForGroup(tenantId, row.group_jid, row.assigned_instance_id);
          if (conn) {
            await conn.sock.groupUpdateDescription(row.group_jid, desc.description).catch(() => {});
          }
          await groupsRepository.updateGroupDescription(row.id, desc.description);
        }
        const art = args.visualStyle
          ? await generateGroupCoverImage({
              tenantId,
              groupName: row.name,
              groupDescription: desc.description,
              visualStyle: args.visualStyle as any,
            })
          : null;
        return {
          groupId: row.id,
          groupName: row.name,
          description: desc.description,
          descriptionSource: desc.source,
          coverGenerated: Boolean(art?.dataUrl),
          coverModel: art?.modelUsed || null,
        };
      },
    },
  ];

  // 4. MCP POSTAGENS & DIVULGAÇÃO
  const postsGrowthTools: McpToolDefinition[] = [
    {
      name: 'list_promo_link_groups_and_lists',
      serverId: 'nexuswa-posts-growth-mcp',
      description: 'Lista grupos classificados como Links/Divulgação e campanhas ativas na Central de Postagens.',
      inputSchema: { type: 'object', properties: { tenantId: { type: 'string' } } },
      handler: async (args, ctx) => {
        const tenantId = requireTenantId(args, ctx);
        const [groups, lists] = await Promise.all([
          groupsRepository.listGroups(tenantId),
          postsRepository.listLists(tenantId).catch(() => []),
        ]);
        const linkGroups = groups.filter((g: any) => g.group_category === 'links_promo');
        return {
          linkGroupsCount: linkGroups.length,
          linkGroups: linkGroups.map((g: any) => ({
            id: g.id,
            name: g.name,
            groupJid: g.group_jid,
            botIsAdmin: Boolean(g.bot_is_admin),
            inviteUrl: g.invite_url || null,
          })),
          postListsCount: lists.length,
          activePostLists: lists.filter((l: any) => l.status === 'active').length,
        };
      },
    },
  ];

  // 5. MCP SEGURANÇA, 2FA, E-MAIL & PAGAMENTOS
  const securityOpsTools: McpToolDefinition[] = [
    {
      name: 'audit_workspace_security',
      serverId: 'nexuswa-security-ops-mcp',
      description: 'Audita banco de dados ativo (MySQL/SQLite), envio de e-mail (Resend HTTPS/SMTP), Kill Switch e gateways de pagamento.',
      inputSchema: { type: 'object', properties: { tenantId: { type: 'string' } } },
      handler: async (args, ctx) => {
        const tenantId = requireTenantId(args, ctx);
        const [killState, emailInfo, rawGs] = await Promise.all([
          botSafetyGuardService.getKillSwitchState(tenantId),
          Promise.resolve(emailService.getDeliveryInfo()),
          tenantRepository.getGlobalSettingsJson(tenantId).catch(() => '{}'),
        ]);
        let gs: any = {};
        try {
          gs = rawGs ? JSON.parse(rawGs) : {};
        } catch {}
        return {
          dbEngine: env.dbClient,
          emailDeliveryConfigured: emailInfo.configured,
          emailProviders: emailInfo.providers,
          hasResendHttps: Boolean(env.resendApiKey),
          hasMercadoPago: Boolean(env.mercadoPagoAccessToken),
          hasPayPal: Boolean(env.paypalClientId && env.paypalClientSecret),
          emergencyKillSwitchActive: killState.active,
          ownersConfigured: Array.isArray(gs.ownerJids) ? gs.ownerJids.length : 0,
          antiPvMode: gs.antiPvMode || 'off',
          savedPresetsCount: Array.isArray(gs.savedGroupPresets) ? gs.savedGroupPresets.length : 0,
        };
      },
    },
    {
      name: 'save_group_preset',
      serverId: 'nexuswa-security-ops-mcp',
      description: 'Salva a configuração atual de um grupo como Preset reutilizável no workspace.',
      inputSchema: {
        type: 'object',
        properties: { groupId: { type: 'string' }, name: { type: 'string' }, description: { type: 'string' } },
        required: ['groupId', 'name'],
      },
      handler: async (args, ctx) => {
        const tenantId = requireTenantId(args, ctx);
        const row = await groupsRepository.findGroupById(tenantId, String(args.groupId));
        if (!row) throw new Error('Grupo não encontrado.');
        const cfg = mergeGroupConfig(JSON.parse(row.config_json || '{}'));
        const rawGs = await tenantRepository.getGlobalSettingsJson(tenantId).catch(() => '{}');
        const gs: any = rawGs ? JSON.parse(rawGs) : {};
        const presets = Array.isArray(gs.savedGroupPresets) ? gs.savedGroupPresets : [];
        const newPreset = {
          id: uuidv4(),
          name: String(args.name).trim().slice(0, 100),
          description: args.description ? String(args.description).trim().slice(0, 300) : `Baseado em ${row.name}`,
          category: isValidGroupCategory(row.group_category) ? row.group_category : 'admin_managed',
          sections: normalizeCopySections(),
          configPatch: pickGroupConfigSections(cfg),
          createdAt: new Date().toISOString(),
        };
        gs.savedGroupPresets = [newPreset, ...presets].slice(0, 30);
        await tenantRepository.updateGlobalSettingsJson(tenantId, JSON.stringify(gs));
        return { preset: { id: newPreset.id, name: newPreset.name, createdAt: newPreset.createdAt } };
      },
    },
  ];

  // 6. MCP GROWTH, CLUBE VIP, CRM, OMNICHANNEL, NEXUSMIND & ANALYTICS (v3)
  const growthMindTools: McpToolDefinition[] = [
    {
      name: 'audit_vip_and_clicks',
      serverId: 'nexuswa-growth-mind-mcp',
      description: 'Audita Clube VIP (planos, assinantes, MRR) e cliques rastreados (/r/:code) com ranking A/B.',
      inputSchema: { type: 'object', properties: { tenantId: { type: 'string' } } },
      handler: async (args, ctx) => {
        const tenantId = requireTenantId(args, ctx);
        const [vipStats, clickStats] = await Promise.all([
          vipClubRepository.getStats(tenantId),
          linkTrackerService.getAnalytics(tenantId),
        ]);
        return { vipStats, clickStats };
      },
    },
    {
      name: 'inspect_group_brain',
      serverId: 'nexuswa-growth-mind-mcp',
      description: 'Inspeciona memórias individuais aprendidas pela NexusMind IA, pessoas conhecidas e Hall da Fama de um grupo.',
      inputSchema: {
        type: 'object',
        properties: { groupId: { type: 'string' } },
      },
      handler: async (args, ctx) => {
        const tenantId = requireTenantId(args, ctx);
        const stats = await nexusMindRepository.getBrainOverviewStats(tenantId);
        if (args.groupId) {
          const row = await groupsRepository.findGroupById(tenantId, String(args.groupId));
          if (row) {
            const [memories, moments] = await Promise.all([
              nexusMindRepository.listGroupMemories(tenantId, row.group_jid, 15),
              nexusMindRepository.listGroupMoments(tenantId, row.group_jid, 10),
            ]);
            return { stats, groupName: row.name, memoriesCount: memories.length, momentsCount: moments.length, memories, moments };
          }
        }
        return { stats };
      },
    },
    {
      name: 'create_group_meme',
      serverId: 'nexuswa-growth-mind-mcp',
      description: 'Gera um meme contextualizado + figurinha WebP usando memórias e momentos reais de um grupo.',
      inputSchema: {
        type: 'object',
        properties: { groupId: { type: 'string' }, topic: { type: 'string' } },
        required: ['groupId'],
      },
      handler: async (args, ctx) => {
        const tenantId = requireTenantId(args, ctx);
        const row = await groupsRepository.findGroupById(tenantId, String(args.groupId));
        if (!row) throw new Error('Grupo não encontrado.');
        const out = await nexusMindService.generateGroupMeme({
          tenantId,
          groupJid: row.group_jid,
          groupName: row.name,
          topic: args.topic ? String(args.topic) : undefined,
          renderSticker: true,
        });
        return {
          groupName: row.name,
          topText: out.topText,
          bottomText: out.bottomText,
          caption: out.caption,
          stickerGenerated: Boolean(out.stickerBase64),
        };
      },
    },
    {
      name: 'get_executive_analytics',
      serverId: 'nexuswa-growth-mind-mcp',
      description: 'Retorna KPIs executivos, taxa de churn, melhores horários do Heatmap 24x7 e resumo semanal 0-Tokens.',
      inputSchema: { type: 'object', properties: { tenantId: { type: 'string' } } },
      handler: async (args, ctx) => {
        const tenantId = requireTenantId(args, ctx);
        const [dashboard, crmContacts, channels, bridges] = await Promise.all([
          analyticsService.getExecutiveDashboard(tenantId, 30),
          crmRepository.listContacts({ tenantId, limit: 200 }),
          omnichannelRepository.listChannels(tenantId),
          omnichannelRepository.listBridges(tenantId),
        ]);
        return {
          totals: dashboard.totals,
          bestPostingHours: dashboard.bestPostingHours,
          crmContactsCount: crmContacts.length,
          omnichannelChannels: channels.length,
          omnichannelBridges: bridges.length,
        };
      },
    },
  ];

  return [
    {
      id: 'nexuswa-whatsapp-mcp',
      name: 'NexusWA WhatsApp & Kill Switch MCP',
      version: '2.0.0',
      description: 'Gestão de chips, sincronização segura, classificação de grupos e Kill Switch local/global.',
      scriptPath: runnerScriptPath,
      tools: whatsappTools,
    },
    {
      id: 'nexuswa-groups-config-mcp',
      name: 'NexusWA Grupos, Comunidades & Mini-App MCP',
      version: '2.0.0',
      description: 'Auditoria de grupos/comunidades, cópia com preview/diff, presets e configuração do Mini-App !menu.',
      scriptPath: runnerScriptPath,
      tools: groupsConfigTools,
    },
    {
      id: 'nexuswa-ai-media-mcp',
      name: 'NexusWA IA, Figurinhas & Artes MCP',
      version: '2.0.0',
      description: 'Roteamento multi-IA, comportamento dual Membro/Admin, 8 modelos de figurinhas e capas/descrições IA.',
      scriptPath: runnerScriptPath,
      tools: aiMediaTools,
    },
    {
      id: 'nexuswa-posts-growth-mcp',
      name: 'NexusWA Postagens & Divulgação Anti-Spam MCP',
      version: '2.0.0',
      description: 'Mapeamento de grupos de links/divulgação, coleta de convites e campanhas seguras.',
      scriptPath: runnerScriptPath,
      tools: postsGrowthTools,
    },
    {
      id: 'nexuswa-security-ops-mcp',
      name: 'NexusWA Segurança, 2FA, E-mail & Pagamentos MCP',
      version: '2.0.0',
      description: 'Auditoria 360° de segurança, e-mail HTTPS/SMTP, gateways PIX, Multi-Donos e snapshots/presets.',
      scriptPath: runnerScriptPath,
      tools: securityOpsTools,
    },
    {
      id: 'nexuswa-growth-mind-mcp',
      name: 'NexusWA Clube VIP, CRM, Omnichannel & NexusMind MCP',
      version: '3.0.0',
      description: 'Clube VIP PIX, Cliques/A-B, Cloner de Ofertas, CRM Kanban, Telegram/Discord, NexusMind IA (Memória/Memes) e Analytics 24x7.',
      scriptPath: runnerScriptPath,
      tools: growthMindTools,
    },
  ];
}
