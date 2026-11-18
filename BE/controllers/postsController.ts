import type { Request, Response } from 'express';
import { z } from 'zod';
import { NotFoundError, ValidationError } from '../middlewares/http.middleware.js';
import { postsRepository } from '../repositories/postsRepository.js';
import { POST_TEMPLATES_CATALOG, postAiService } from '../services/posts/postAiService.js';
import { postMediaService } from '../services/posts/postMediaService.js';
import { postPublisherService } from '../services/posts/postPublisherService.js';
import { postSchedulerService } from '../services/posts/postSchedulerService.js';
import { isSafePublicHttpUrl } from '../services/security/urlSafety.js';

const safeMediaUrlSchema = z
  .string()
  .max(2000)
  .nullable()
  .optional()
  .refine((u) => !u || isSafePublicHttpUrl(u), 'URL de mídia inválida ou bloqueada pela política anti-SSRF.');

const linkItemSchema = z.object({
  url: z
    .string()
    .trim()
    .min(4)
    .max(1024)
    .refine((u) => /^https?:\/\//i.test(u), 'O link deve iniciar com http:// ou https://'),
  label: z.string().trim().max(80).optional(),
  appendUtm: z.boolean().optional(),
});

const extraMediaItemSchema = z.object({
  mediaAssetId: z.string().max(64).nullable().optional(),
  mediaUrl: safeMediaUrlSchema,
  mediaType: z.enum(['image', 'video', 'document']),
  fileName: z.string().max(255).nullable().optional(),
  caption: z.string().max(1000).nullable().optional(),
});

export const createPostListSchema = z.object({
  name: z.string().trim().min(1, 'Informe um nome para a lista.').max(150),
  description: z.string().max(1000).nullable().optional(),
  category: z.string().max(50).optional(),
  status: z.enum(['draft', 'active', 'paused', 'completed', 'archived']).optional(),
  targetScope: z.enum(['selected_groups', 'community', 'all_bot_groups']).optional(),
  targetCommunityId: z.string().max(64).nullable().optional(),
  targetGroupJids: z.array(z.string().max(120)).optional(),
  excludeGroupJids: z.array(z.string().max(120)).optional(),
  rotationMode: z.enum(['sequential', 'random_shuffle', 'single_pass']).optional(),
  loopEnabled: z.boolean().optional(),
  itemsPerRun: z.coerce.number().min(1).max(10).optional(),
  scheduleMode: z.enum(['fixed_times', 'interval', 'manual_only']).optional(),
  scheduleTimes: z.array(z.string().regex(/^\d{2}:\d{2}$/)).max(24).optional(),
  intervalMinutes: z.coerce.number().min(5).max(10080).optional(),
  weekdays: z.array(z.coerce.number().min(0).max(6)).max(7).optional(),
  timezone: z.string().max(80).optional(),
  activeWindowStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  activeWindowEnd: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  startsAt: z.string().nullable().optional(),
  endsAt: z.string().nullable().optional(),
  chipStrategy: z.enum(['tenant_circulation', 'round_robin_list', 'pinned_instance']).optional(),
  pinnedInstanceId: z.string().max(64).nullable().optional(),
  interGroupDelayMinSec: z.coerce.number().min(1).max(300).optional(),
  interGroupDelayMaxSec: z.coerce.number().min(1).max(600).optional(),
  simulateTyping: z.boolean().optional(),
  cleanupPreviousPost: z.boolean().optional(),
  pinMessage: z.boolean().optional(),
  pinDurationHours: z.coerce.number().min(1).max(720).optional(),
  mentionMode: z.enum(['none', 'admins', 'all_silent']).optional(),
  autoDeleteAfterMinutes: z.coerce.number().min(0).max(10080).optional(),
  defaultAiMode: z.enum(['none', 'audit_only', 'copilot_rewrite']).optional(),
  aiTone: z.enum(['vendas', 'urgencia', 'informativo', 'animador', 'executivo', 'educativo', 'descontraido']).optional(),
  aiPerGroupVariation: z.boolean().optional(),
  aiCustomBriefing: z.string().max(2000).nullable().optional(),
});

export const updatePostListSchema = createPostListSchema.partial();

export const upsertPostItemSchema = z.object({
  title: z.string().trim().min(1, 'Informe um título para a postagem.').max(175),
  isEnabled: z.boolean().optional(),
  contentType: z.enum(['text', 'link', 'image', 'video', 'audio', 'document', 'sticker', 'poll']).optional(),
  textBody: z.string().max(10000).optional().default(''),
  links: z.array(linkItemSchema).max(20).optional(),
  mediaAssetId: z.string().max(64).nullable().optional(),
  mediaUrl: safeMediaUrlSchema,
  mediaMimeType: z.string().max(120).nullable().optional(),
  mediaFilename: z.string().max(255).nullable().optional(),
  extraMedia: z.array(extraMediaItemSchema).max(6).optional(),
  pollOptions: z.array(z.string().max(180)).max(12).optional(),
  pollSelectableCount: z.coerce.number().min(1).max(12).optional(),
  mentionModeOverride: z.enum(['inherit', 'none', 'admins', 'all_silent']).optional(),
  autoDeleteAfterMinutesOverride: z.coerce.number().min(0).max(10080).nullable().optional(),
  spintaxEnabled: z.boolean().optional(),
  aiMode: z.enum(['inherit', 'none', 'audit_only', 'copilot_rewrite']).optional(),
  aiToneOverride: z
    .enum(['vendas', 'urgencia', 'informativo', 'animador', 'executivo', 'educativo', 'descontraido'])
    .nullable()
    .optional(),
  aiPreserveLinks: z.boolean().optional(),
  aiBriefing: z.string().max(2000).nullable().optional(),
  aiAnalysis: z.any().nullable().optional(),
});

export const updatePostItemSchema = upsertPostItemSchema.partial();

export const reorderItemsSchema = z.object({
  orderedIds: z.array(z.string().min(1)).min(1).max(300),
});

export const runListSchema = z.object({
  dryRun: z.boolean().optional().default(false),
  specificItemId: z.string().max(64).optional(),
});

export const uploadPostMediaSchema = z.object({
  fileName: z.string().max(255).optional(),
  mimeType: z.string().max(120).optional(),
  dataBase64: z.string().min(10, 'Arquivo vazio.'),
  requestedMediaType: z.enum(['image', 'video', 'audio', 'document', 'sticker']).optional(),
});

export const analyzePostAiSchema = z.object({
  listId: z.string().max(64).optional(),
  itemId: z.string().max(64).optional(),
  title: z.string().max(175).optional(),
  contentType: z.enum(['text', 'link', 'image', 'video', 'audio', 'document', 'sticker', 'poll']).optional(),
  textBody: z.string().max(10000).optional(),
  links: z.array(linkItemSchema).max(20).optional(),
  mediaAssetId: z.string().max(64).nullable().optional(),
  mediaUrl: safeMediaUrlSchema,
  targetGroupJids: z.array(z.string().max(120)).optional(),
  tone: z.enum(['vendas', 'urgencia', 'informativo', 'animador', 'executivo', 'educativo', 'descontraido']).optional(),
});

export const generatePostAiSchema = z.object({
  briefing: z.string().max(3000).optional().default(''),
  currentText: z.string().max(10000).optional(),
  links: z.array(linkItemSchema).max(20).optional(),
  tone: z.enum(['vendas', 'urgencia', 'informativo', 'animador', 'executivo', 'educativo', 'descontraido']).optional(),
  preserveLinks: z.boolean().optional().default(true),
  mediaAssetId: z.string().max(64).nullable().optional(),
  mediaUrl: safeMediaUrlSchema,
  generateVariantsCount: z.coerce.number().min(0).max(4).optional().default(2),
});

export const bulkImportSchema = z.object({
  rawBlock: z.string().min(3, 'Cole pelo menos 1 tópico ou link para importar.').max(25000),
  useAi: z.boolean().optional().default(false),
  tone: z.enum(['vendas', 'urgencia', 'informativo', 'animador', 'executivo', 'educativo', 'descontraido']).optional(),
  appendUtm: z.boolean().optional().default(false),
});

export const generateGroupPromosSchema = z.object({
  communityIds: z.array(z.string().max(64)).max(50).optional().default([]),
  groupIds: z.array(z.string().max(64)).max(200).optional().default([]),
  formatMode: z.enum(['ai_copy', 'structured_template', 'link_only']).optional().default('ai_copy'),
  granularity: z.enum(['one_per_item', 'grouped_by_community']).optional().default('one_per_item'),
  tone: z.enum(['vendas', 'urgencia', 'informativo', 'animador', 'executivo', 'educativo', 'descontraido']).optional(),
  customHook: z.string().max(500).optional(),
  includeMemberCount: z.boolean().optional().default(true),
  includeDescriptionExcerpt: z.boolean().optional().default(true),
  destinationGroupJids: z.array(z.string().max(120)).max(200).optional(),
});

class PostsController {
  public listTemplates(_req: Request, res: Response): void {
    res.json({ success: true, templates: POST_TEMPLATES_CATALOG });
  }

  public async listLists(req: Request, res: Response): Promise<void> {
    const lists = await postsRepository.listLists(req.effectiveTenantId!);
    res.json({ success: true, lists });
  }

  public async getList(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const listId = String(req.params.id);
    const list = await postsRepository.findListById(tenantId, listId);
    if (!list) throw new NotFoundError('Lista de postagens não encontrada.');
    const [items, recentLogs, resolvedGroups] = await Promise.all([
      postsRepository.listItems(tenantId, listId),
      postsRepository.listDispatchLogs({ tenantId, listId, limit: 25 }),
      postPublisherService.resolveTargetGroups(tenantId, list).catch(() => []),
    ]);
    const estimatedReachMembers = resolvedGroups.reduce((acc, g) => acc + Number(g.participantsCount || 0), 0);
    res.json({
      success: true,
      list: { ...list, estimatedReachMembers },
      items,
      recentLogs,
      targetSummary: {
        groupsCount: resolvedGroups.length,
        estimatedReachMembers,
        adminGroupsCount: resolvedGroups.filter((g) => g.botIsAdmin).length,
      },
    });
  }

  public async bulkImportItems(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const listId = String(req.params.id);
    const list = await postsRepository.findListById(tenantId, listId);
    if (!list) throw new NotFoundError('Lista de postagens não encontrada.');

    const b = req.body as z.infer<typeof bulkImportSchema>;
    const drafts = await postAiService.generateBatchItemsFromRaw({
      tenantId,
      rawBlock: b.rawBlock,
      useAi: b.useAi,
      tone: b.tone || list.aiTone,
      appendUtm: b.appendUtm,
    });
    if (!drafts.length) {
      throw new ValidationError('Nenhum bloco válido encontrado para importar.');
    }

    const created = [];
    for (const draft of drafts) {
      const item = await postsRepository.createItem(tenantId, listId, draft);
      created.push(item);
    }

    res.status(201).json({ success: true, importedCount: created.length, items: created });
  }

  public async createList(req: Request, res: Response): Promise<void> {
    const list = await postsRepository.createList(req.effectiveTenantId!, req.body);
    res.status(201).json({ success: true, list });
  }

  public async updateList(req: Request, res: Response): Promise<void> {
    const updated = await postsRepository.updateList(req.effectiveTenantId!, String(req.params.id), req.body);
    if (!updated) throw new NotFoundError('Lista de postagens não encontrada.');
    res.json({ success: true, list: updated });
  }

  public async deleteList(req: Request, res: Response): Promise<void> {
    const deleted = await postsRepository.deleteList(req.effectiveTenantId!, String(req.params.id));
    if (!deleted) throw new NotFoundError('Lista de postagens não encontrada.');
    res.json({ success: true });
  }

  public async cloneList(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const sourceId = String(req.params.id);
    const src = await postsRepository.findListById(tenantId, sourceId);
    if (!src) throw new NotFoundError('Lista de postagens não encontrada.');
    const srcItems = await postsRepository.listItems(tenantId, sourceId);

    const cloned = await postsRepository.createList(tenantId, {
      ...src,
      name: `${src.name} (Cópia)`.slice(0, 150),
      status: 'paused',
    });

    for (const item of srcItems) {
      await postsRepository.createItem(tenantId, cloned.id, {
        ...item,
        aiAnalysis: item.aiAnalysis,
      });
    }

    const hydrated = await postsRepository.findListById(tenantId, cloned.id);
    res.status(201).json({ success: true, list: hydrated || cloned });
  }

  public async createItem(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const listId = String(req.params.id);
    const list = await postsRepository.findListById(tenantId, listId);
    if (!list) throw new NotFoundError('Lista de postagens não encontrada.');

    const b = req.body;
    const type = b.contentType || 'text';
    if (
      (type === 'text' || type === 'link') &&
      !String(b.textBody || '').trim() &&
      !(Array.isArray(b.links) && b.links.length > 0)
    ) {
      throw new ValidationError('Preencha o texto ou adicione pelo menos 1 link para este formato.');
    }
    if (type === 'poll' && (!Array.isArray(b.pollOptions) || b.pollOptions.filter((o: string) => o.trim()).length < 2)) {
      throw new ValidationError('Enquetes precisam de pelo menos 2 opções.');
    }

    const item = await postsRepository.createItem(tenantId, listId, b);
    res.status(201).json({ success: true, item });
  }

  public async updateItem(req: Request, res: Response): Promise<void> {
    const updated = await postsRepository.updateItem(
      req.effectiveTenantId!,
      String(req.params.id),
      String(req.params.itemId),
      req.body
    );
    if (!updated) throw new NotFoundError('Item de postagem não encontrado.');
    res.json({ success: true, item: updated });
  }

  public async deleteItem(req: Request, res: Response): Promise<void> {
    const ok = await postsRepository.deleteItem(
      req.effectiveTenantId!,
      String(req.params.id),
      String(req.params.itemId)
    );
    if (!ok) throw new NotFoundError('Item de postagem não encontrado.');
    res.json({ success: true });
  }

  public async reorderItems(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const listId = String(req.params.id);
    const list = await postsRepository.findListById(tenantId, listId);
    if (!list) throw new NotFoundError('Lista de postagens não encontrada.');
    await postsRepository.reorderItems(tenantId, listId, req.body.orderedIds);
    const items = await postsRepository.listItems(tenantId, listId);
    res.json({ success: true, items });
  }

  public async runListNow(req: Request, res: Response): Promise<void> {
    const b = req.body as z.infer<typeof runListSchema>;
    const result = await postPublisherService.executeListRun(
      req.effectiveTenantId!,
      String(req.params.id),
      {
        triggerType: 'manual',
        dryRun: Boolean(b.dryRun),
        specificItemId: b.specificItemId,
      }
    );
    res.json({ success: true, result });
  }

  public async listMedia(req: Request, res: Response): Promise<void> {
    const assets = await postMediaService.listAssets(req.effectiveTenantId!);
    res.json({ success: true, assets });
  }

  public async uploadMedia(req: Request, res: Response): Promise<void> {
    const b = req.body as z.infer<typeof uploadPostMediaSchema>;
    const asset = await postMediaService.uploadAsset({
      tenantId: req.effectiveTenantId!,
      fileName: b.fileName,
      mimeType: b.mimeType,
      dataBase64: b.dataBase64,
      requestedMediaType: b.requestedMediaType,
    });
    res.status(201).json({ success: true, asset });
  }

  public async getMediaBinary(req: Request, res: Response): Promise<void> {
    const asset = await postMediaService.getAssetBinary(req.effectiveTenantId!, String(req.params.mediaId));
    if (!asset) throw new NotFoundError('Mídia não encontrada.');
    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Content-Disposition', `inline; filename="${asset.fileName.replace(/"/g, '')}"`);
    res.send(asset.buffer);
  }

  public async deleteMedia(req: Request, res: Response): Promise<void> {
    await postMediaService.deleteAsset(req.effectiveTenantId!, String(req.params.mediaId));
    res.json({ success: true });
  }

  public async analyzeWithAi(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const b = req.body as z.infer<typeof analyzePostAiSchema>;
    let targetGroupJids = b.targetGroupJids || [];
    if (!targetGroupJids.length && b.listId) {
      const list = await postsRepository.findListById(tenantId, b.listId);
      if (list) {
        const resolvedGroups = await postPublisherService.resolveTargetGroups(tenantId, list);
        targetGroupJids = resolvedGroups.map((g) => g.groupJid);
      }
    }

    const analysis = await postAiService.analyzePostCandidate({
      tenantId,
      title: b.title,
      contentType: b.contentType || 'text',
      textBody: b.textBody,
      links: b.links,
      mediaAssetId: b.mediaAssetId,
      mediaUrl: b.mediaUrl,
      targetGroupJids,
      tone: b.tone,
    });

    if (b.listId && b.itemId) {
      await postsRepository
        .updateItem(tenantId, b.listId, b.itemId, { aiAnalysis: analysis, aiScore: analysis.overallScore })
        .catch(() => {});
    }

    res.json({ success: true, analysis });
  }

  public async generateWithAi(req: Request, res: Response): Promise<void> {
    const b = req.body as z.infer<typeof generatePostAiSchema>;
    const generated = await postAiService.generatePostCopy({
      tenantId: req.effectiveTenantId!,
      briefing: b.briefing,
      currentText: b.currentText,
      links: b.links,
      tone: b.tone,
      preserveLinks: b.preserveLinks,
      mediaAssetId: b.mediaAssetId,
      mediaUrl: b.mediaUrl,
      generateVariantsCount: b.generateVariantsCount,
    });
    res.json({ success: true, generated });
  }

  public async listUpcoming(req: Request, res: Response): Promise<void> {
    const slots = await postSchedulerService.getUpcomingSlots(req.effectiveTenantId!);
    res.json({ success: true, slots });
  }

  public async listLogs(req: Request, res: Response): Promise<void> {
    const logs = await postsRepository.listDispatchLogs({
      tenantId: req.effectiveTenantId!,
      listId: typeof req.query.listId === 'string' ? req.query.listId : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      groupJid: typeof req.query.groupJid === 'string' ? req.query.groupJid : undefined,
      limit: Number(req.query.limit || 80),
    });
    res.json({ success: true, logs });
  }

  public async retryLog(req: Request, res: Response): Promise<void> {
    const step = await postPublisherService.retryDispatchLog(req.effectiveTenantId!, String(req.params.logId));
    res.json({ success: true, step });
  }

  public async getAnalytics(req: Request, res: Response): Promise<void> {
    const days = Number(req.query.days || 14);
    const analytics = await postsRepository.getAnalyticsSummary(req.effectiveTenantId!, days);
    res.json({ success: true, analytics });
  }

  public async getPromoCatalog(req: Request, res: Response): Promise<void> {
    const catalog = await postAiService.getPromoCatalog(req.effectiveTenantId!);
    res.json({ success: true, ...catalog });
  }

  public async generateGroupPromos(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const listId = String(req.params.id);
    const list = await postsRepository.findListById(tenantId, listId);
    if (!list) throw new NotFoundError('Lista de postagens não encontrada.');

    const b = req.body as z.infer<typeof generateGroupPromosSchema>;
    if ((!b.communityIds || !b.communityIds.length) && (!b.groupIds || !b.groupIds.length)) {
      throw new ValidationError('Selecione ao menos 1 comunidade ou grupo com link para divulgar.');
    }

    const generatedItems = await postAiService.generateGroupPromoItems({
      tenantId,
      communityIds: b.communityIds || [],
      groupIds: b.groupIds || [],
      formatMode: b.formatMode || 'ai_copy',
      granularity: b.granularity || 'one_per_item',
      tone: b.tone || list.aiTone,
      customHook: b.customHook,
      includeMemberCount: b.includeMemberCount,
      includeDescriptionExcerpt: b.includeDescriptionExcerpt,
    });

    if (!generatedItems.length) {
      throw new ValidationError(
        'Nenhum dos grupos/comunidades selecionados possui link de convite ativo. Sincronize ou gere os links primeiro.'
      );
    }

    const created = [];
    for (const draft of generatedItems) {
      const item = await postsRepository.createItem(tenantId, listId, draft);
      created.push(item);
    }

    // Se o usuário selecionou os grupos de destino específicos para divulgar, aplica cadência segura anti-spam Meta
    if (Array.isArray(b.destinationGroupJids) && b.destinationGroupJids.length > 0) {
      await postsRepository.updateList(tenantId, listId, {
        targetScope: 'selected_groups',
        targetGroupJids: b.destinationGroupJids,
        interGroupDelayMinSec: Math.max(12, list.interGroupDelayMinSec),
        interGroupDelayMaxSec: Math.max(28, list.interGroupDelayMaxSec),
      });
    }

    const allItems = await postsRepository.listItems(tenantId, listId);
    const updatedList = await postsRepository.findListById(tenantId, listId);
    res.status(201).json({
      success: true,
      createdCount: created.length,
      items: allItems,
      list: updatedList,
    });
  }

  public async fetchCommunityLinks(req: Request, res: Response) {
    const tenantId = req.effectiveTenantId!;
    const data = await postAiService.fetchAllCommunityLinks(tenantId);
    res.json({ success: true, ...data });
  }
}

export const postsController = new PostsController();
