import type { Request, Response } from 'express';
import { NotFoundError, ValidationError } from '../middlewares/http.middleware.js';
import { communityEngagementRepository } from '../repositories/communityEngagementRepository.js';
import { groupsRepository } from '../repositories/groupsRepository.js';
import { isSafePublicHttpUrl } from '../services/security/urlSafety.js';
import { getGroupRecord } from '../services/whatsapp/groupHelper.js';
import { emojiGoldService } from '../services/whatsapp/emojiGoldService.js';
import {
  isGoogleDriveFolderUrl,
  parsePdfIndexPayload,
  pdfFinderService,
} from '../services/whatsapp/pdfFinderService.js';
import { sendQueue } from '../services/whatsapp/sendQueue.js';
import { sessionManager } from '../services/whatsapp/sessionManager.js';
import { studyDebateService } from '../services/whatsapp/studyDebateService.js';

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

class CommunityEngagementController {
  // === 1. ESTUDOS & DEBATES ===
  public async listGroupStudies(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const row = await groupsRepository.findGroupById(tenantId, String(req.params.groupId));
    if (!row) throw new NotFoundError('Grupo não encontrado.');

    const [active, history] = await Promise.all([
      communityEngagementRepository.findActiveStudy(tenantId, row.group_jid),
      communityEngagementRepository.listStudyHistory(tenantId, row.group_jid, 15),
    ]);

    const format = (s: any) => ({
      id: s.id,
      groupJid: s.group_jid,
      theme: s.theme,
      title: s.title,
      contentText: s.content_text,
      questions: parseJsonSafe<string[]>(s.questions_json, []),
      participants: parseJsonSafe<any[]>(s.participants_json, []),
      status: s.status,
      botRepliesCount: Number(s.bot_replies_count || 0),
      summaryText: s.summary_text || null,
      startedAt: s.started_at,
      expiresAt: s.expires_at,
      concludedAt: s.concluded_at,
    });

    res.json({
      success: true,
      active: active ? format(active) : null,
      history: history.map(format),
    });
  }

  public async publishGroupStudy(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const row = await groupsRepository.findGroupById(tenantId, String(req.params.groupId));
    if (!row) throw new NotFoundError('Grupo não encontrado.');

    const group = await getGroupRecord(tenantId, row.group_jid);
    if (!group) throw new NotFoundError('Grupo não encontrado.');

    const conn = sessionManager.resolveSocketForGroup(tenantId, row.group_jid, row.assigned_instance_id);
    if (!conn?.sock) {
      throw new ValidationError('Nenhum chip conectado para publicar o estudo no WhatsApp neste momento.');
    }

    const published = await studyDebateService.publishStudyForGroup({
      tenantId,
      instanceId: conn.instanceId,
      sock: conn.sock,
      group,
      overrideTheme: req.body?.overrideTheme ? String(req.body.overrideTheme) : undefined,
      actorName: req.user?.username || 'Painel Web',
    });

    res.json({ success: true, ...published });
  }

  public async concludeGroupStudy(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const row = await groupsRepository.findGroupById(tenantId, String(req.params.groupId));
    if (!row) throw new NotFoundError('Grupo não encontrado.');

    const group = await getGroupRecord(tenantId, row.group_jid);
    if (!group) throw new NotFoundError('Grupo não encontrado.');

    const conn = sessionManager.resolveSocketForGroup(tenantId, row.group_jid, row.assigned_instance_id);
    if (!conn?.sock) {
      throw new ValidationError('Nenhum chip conectado para publicar o encerramento do estudo.');
    }

    const result = await studyDebateService.concludeActiveStudy({
      tenantId,
      instanceId: conn.instanceId,
      sock: conn.sock,
      group,
    });
    if (!result.concluded) {
      throw new NotFoundError('Não há estudo ativo em andamento neste grupo.');
    }

    res.json({ success: true, summary: result.summary });
  }

  // === 2. CADÊNCIA & EVENTOS AUTOMÁTICOS ===
  public async getAutoEventsState(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const row = await groupsRepository.findGroupById(tenantId, String(req.params.groupId));
    if (!row) throw new NotFoundError('Grupo não encontrado.');

    const states = await communityEngagementRepository.listAutoEventStatesForGroup(tenantId, row.group_jid);
    res.json({
      success: true,
      states: states.map((s) => ({
        eventKey: s.event_key,
        lastTriggeredAt: s.last_triggered_at,
        dailyDate: s.daily_date,
        dailyCount: Number(s.daily_count || 0),
        humanMsgsSinceLast: Number(s.human_msgs_since_last || 0),
        recentItems: parseJsonSafe<string[]>(s.recent_items_json, []),
      })),
    });
  }

  public async resetAutoEventsState(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const row = await groupsRepository.findGroupById(tenantId, String(req.params.groupId));
    if (!row) throw new NotFoundError('Grupo não encontrado.');

    await communityEngagementRepository.resetAutoEventCounters(tenantId, row.group_jid, req.body?.eventKey);
    res.json({ success: true });
  }

  public async triggerEmojiGoldNow(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const row = await groupsRepository.findGroupById(tenantId, String(req.params.groupId));
    if (!row) throw new NotFoundError('Grupo não encontrado.');

    const group = await getGroupRecord(tenantId, row.group_jid);
    if (!group) throw new NotFoundError('Grupo não encontrado.');

    const conn = sessionManager.resolveSocketForGroup(tenantId, row.group_jid, row.assigned_instance_id);
    if (!conn?.sock) {
      throw new ValidationError('Nenhum chip conectado para disparar o desafio Emoji Gold agora.');
    }

    const spawned = await emojiGoldService.spawnChallengeForGroup({
      tenantId,
      instanceId: conn.instanceId,
      sock: conn.sock,
      group,
    });
    res.json({ success: true, ...spawned });
  }

  // === 3. ACERVO DE LINKS PRÉ-GRAVADOS DE PDF ===
  public async listPdfSources(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const rows = await communityEngagementRepository.listPdfSources(tenantId);
    res.json({
      success: true,
      sources: rows.map((r) => {
        const idxPayload = parsePdfIndexPayload(r.indexed_items_json);
        const isDriveFolder = isGoogleDriveFolderUrl(r.url);
        return {
          id: r.id,
          scopeType: r.scope_type,
          scopeId: r.scope_id,
          title: r.title,
          url: r.url,
          sourceKind: isDriveFolder ? 'directory_page' : r.source_kind,
          tags: parseJsonSafe<string[]>(r.tags_json, []),
          indexedCount: idxPayload.items.length,
          scannedFoldersCount: idxPayload.scannedFoldersCount,
          pendingFoldersCount: idxPayload.pendingFolders.length,
          isGoogleDrive: isDriveFolder || idxPayload.isGoogleDrive,
          indexingJob: pdfFinderService.getIndexingStatus(r.id),
          lastIndexedAt: r.last_indexed_at,
          isActive: Boolean(r.is_active),
          createdAt: r.created_at,
        };
      }),
    });
  }

  public async createPdfSource(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const { scopeType, scopeId, title, url, sourceKind, tags, isActive } = req.body;
    if (!isSafePublicHttpUrl(url)) {
      throw new ValidationError('URL bloqueada por segurança (use um endereço público HTTP/HTTPS válido).');
    }
    const effectiveSourceKind = isGoogleDriveFolderUrl(url) ? 'directory_page' : sourceKind;
    const id = await communityEngagementRepository.createPdfSource({
      tenantId,
      scopeType,
      scopeId: scopeId || null,
      title,
      url,
      sourceKind: effectiveSourceKind,
      tags,
      isActive,
    });
    let indexedCount = 0;
    let scannedFoldersCount = 0;
    let pendingFoldersCount = 0;
    if (effectiveSourceKind === 'directory_page') {
      const created = await communityEngagementRepository.findPdfSourceById(tenantId, id);
      if (created) {
        const detailed = await pdfFinderService
          .indexDirectorySourceDetailed(created)
          .catch(() => parsePdfIndexPayload(null));
        indexedCount = detailed.items.length;
        scannedFoldersCount = detailed.scannedFoldersCount;
        pendingFoldersCount = detailed.pendingFolders.length;
        if (pendingFoldersCount > 0) {
          pdfFinderService.startBackgroundDeepIndex(created, { resume: true });
        }
      }
    }
    res.json({
      success: true,
      id,
      sourceKind: effectiveSourceKind,
      indexedCount,
      scannedFoldersCount,
      pendingFoldersCount,
      backgroundDeepIndexStarted: pendingFoldersCount > 0,
    });
  }

  public async updatePdfSource(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const existing = await communityEngagementRepository.findPdfSourceById(tenantId, String(req.params.id));
    if (!existing) throw new NotFoundError('Fonte de PDF não encontrada.');
    if (req.body?.url && !isSafePublicHttpUrl(req.body.url)) {
      throw new ValidationError('URL bloqueada por segurança.');
    }
    const patch = { ...(req.body || {}) };
    const effectiveUrl = patch.url || existing.url;
    if (isGoogleDriveFolderUrl(effectiveUrl)) {
      patch.sourceKind = 'directory_page';
    }
    await communityEngagementRepository.updatePdfSource(tenantId, existing.id, patch);
    res.json({ success: true });
  }

  public async deletePdfSource(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const existing = await communityEngagementRepository.findPdfSourceById(tenantId, String(req.params.id));
    if (!existing) throw new NotFoundError('Fonte de PDF não encontrada.');
    await communityEngagementRepository.deletePdfSource(tenantId, existing.id);
    res.json({ success: true });
  }

  public async reindexPdfSource(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const existing = await communityEngagementRepository.findPdfSourceById(tenantId, String(req.params.id));
    if (!existing) throw new NotFoundError('Fonte de PDF não encontrada.');
    if (isGoogleDriveFolderUrl(existing.url) && existing.source_kind !== 'directory_page') {
      await communityEngagementRepository
        .updatePdfSource(tenantId, existing.id, { sourceKind: 'directory_page' })
        .catch(() => {});
    }
    const detailed = await pdfFinderService.indexDirectorySourceDetailed(existing);
    if (detailed.pendingFolders.length > 0) {
      pdfFinderService.startBackgroundDeepIndex(existing, { resume: true });
    }
    res.json({
      success: true,
      indexedCount: detailed.items.length,
      scannedFoldersCount: detailed.scannedFoldersCount,
      pendingFoldersCount: detailed.pendingFolders.length,
      backgroundDeepIndexStarted: detailed.pendingFolders.length > 0,
      sample: detailed.items.slice(0, 12),
    });
  }

  public async continuePdfSourceIndexing(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const existing = await communityEngagementRepository.findPdfSourceById(tenantId, String(req.params.id));
    if (!existing) throw new NotFoundError('Fonte de PDF não encontrada.');
    const job = pdfFinderService.startBackgroundDeepIndex(existing, { resume: true });
    res.json({ success: true, indexingJob: job });
  }

  public async listPdfSourceItems(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const existing = await communityEngagementRepository.findPdfSourceById(tenantId, String(req.params.id));
    if (!existing) throw new NotFoundError('Fonte de PDF não encontrada.');
    const pageData = pdfFinderService.listIndexedItems(existing, {
      q: String(req.query.q || ''),
      page: Number(req.query.page || 1),
      limit: Number(req.query.limit || 24),
    });
    res.json({
      success: true,
      source: {
        id: existing.id,
        title: existing.title,
        url: existing.url,
        lastIndexedAt: existing.last_indexed_at,
      },
      ...pageData,
    });
  }

  public async sendPdfToGroup(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const { groupId, url, title, sourceLabel } = req.body;
    if (!isSafePublicHttpUrl(url)) {
      throw new ValidationError('URL do PDF bloqueada por segurança.');
    }
    const row = await groupsRepository.findGroupById(tenantId, String(groupId));
    if (!row) throw new NotFoundError('Grupo não encontrado.');
    const conn = sessionManager.resolveSocketForGroup(tenantId, row.group_jid, row.assigned_instance_id);
    if (!conn?.sock) {
      throw new ValidationError('Nenhum chip conectado ao WhatsApp para enviar o PDF neste grupo.');
    }
    const dl = await pdfFinderService.downloadAndVerifyPdf(String(url), 35);
    if (!dl.ok) {
      if (dl.viewOnly && dl.viewUrl) {
        await sendQueue.sendHumanizedText(
          conn.instanceId,
          conn.sock,
          row.group_jid,
          `📖 *${title}*\n_${sourceLabel || 'Biblioteca NexusWA'}_\n\n🔗 *Abrir para leitura:* ${dl.viewUrl}`,
          { simulateTyping: false, tenantId }
        );
        res.json({
          success: true,
          viewOnly: true,
          message: 'Arquivo somente leitura no Drive — link de leitura enviado no grupo!',
        });
        return;
      }
      throw new ValidationError(dl.reason || 'Não foi possível baixar um PDF válido deste link.');
    }
    const safeFileName = `${String(title).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 75) || 'documento'}.pdf`;
    const sizeMb = (dl.buffer.length / (1024 * 1024)).toFixed(2);
    await sendQueue.enqueue(
      conn.instanceId,
      async () => {
        await conn.sock.sendMessage(row.group_jid, {
          document: dl.buffer,
          mimetype: 'application/pdf',
          fileName: safeFileName,
          caption: `📄 *${title}*\n📦 Tamanho: *${sizeMb} MB*\n📚 Origem: *${sourceLabel || 'Biblioteca NexusWA'}*`,
        });
      },
      { tenantId }
    );
    res.json({
      success: true,
      sizeMb,
      fileName: safeFileName,
      message: `PDF "${title}" (${sizeMb} MB) enviado no grupo "${row.name}"!`,
    });
  }

  public async testPdfSearch(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const { groupId, query, allowWebSearch } = req.body;
    let groupJid = '__global__';
    let communityId: string | null = null;
    if (groupId) {
      const row = await groupsRepository.findGroupById(tenantId, groupId);
      if (row) {
        groupJid = row.group_jid;
        communityId = row.community_id || null;
      }
    }

    const preset = await pdfFinderService.searchPresetSources({
      tenantId,
      groupJid,
      communityId,
      query,
    });
    const web = allowWebSearch ? await pdfFinderService.searchInternetForPdf(query) : [];

    res.json({
      success: true,
      presetMatches: preset,
      webMatches: web,
    });
  }

  // === 4. GUARDIÃO DE TÓPICO & INCIDENTES ===
  public async listTopicRedirectIncidents(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const row = await groupsRepository.findGroupById(tenantId, String(req.params.groupId));
    if (!row) throw new NotFoundError('Grupo não encontrado.');

    const rows = await communityEngagementRepository.listTopicRedirectIncidents(tenantId, row.group_jid, 40);
    res.json({
      success: true,
      incidents: rows.map((r) => ({
        id: r.id,
        memberJid: r.member_jid,
        memberName: r.member_name || r.member_jid.split('@')[0],
        detectedTopic: r.detected_topic || '',
        targetGroupName: r.target_group_name || '',
        warningCount: Number(r.warning_count || 1),
        strikeApplied: Boolean(r.strike_applied),
        messageExcerpt: r.message_excerpt || '',
        createdAt: r.created_at,
      })),
    });
  }

  public async clearMemberTopicIncidents(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const row = await groupsRepository.findGroupById(tenantId, String(req.params.groupId));
    if (!row) throw new NotFoundError('Grupo não encontrado.');

    await communityEngagementRepository.clearMemberTopicIncidents(
      tenantId,
      row.group_jid,
      decodeURIComponent(String(req.params.memberJid))
    );
    res.json({ success: true });
  }
}

export const communityEngagementController = new CommunityEngagementController();
