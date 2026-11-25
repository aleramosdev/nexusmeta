import type { Request, Response } from 'express';
import { NotFoundError, ValidationError } from '../middlewares/http.middleware.js';
import { communityEngagementRepository } from '../repositories/communityEngagementRepository.js';
import { groupsRepository } from '../repositories/groupsRepository.js';
import { isSafePublicHttpUrl } from '../services/security/urlSafety.js';
import { getGroupRecord } from '../services/whatsapp/groupHelper.js';
import { emojiGoldService } from '../services/whatsapp/emojiGoldService.js';
import { pdfFinderService } from '../services/whatsapp/pdfFinderService.js';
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
      sources: rows.map((r) => ({
        id: r.id,
        scopeType: r.scope_type,
        scopeId: r.scope_id,
        title: r.title,
        url: r.url,
        sourceKind: r.source_kind,
        tags: parseJsonSafe<string[]>(r.tags_json, []),
        indexedCount: parseJsonSafe<any[]>(r.indexed_items_json, []).length,
        lastIndexedAt: r.last_indexed_at,
        isActive: Boolean(r.is_active),
        createdAt: r.created_at,
      })),
    });
  }

  public async createPdfSource(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const { scopeType, scopeId, title, url, sourceKind, tags, isActive } = req.body;
    if (!isSafePublicHttpUrl(url)) {
      throw new ValidationError('URL bloqueada por segurança (use um endereço público HTTP/HTTPS válido).');
    }
    const id = await communityEngagementRepository.createPdfSource({
      tenantId,
      scopeType,
      scopeId: scopeId || null,
      title,
      url,
      sourceKind,
      tags,
      isActive,
    });
    let indexedCount = 0;
    if (sourceKind === 'directory_page') {
      const created = await communityEngagementRepository.findPdfSourceById(tenantId, id);
      if (created) {
        const items = await pdfFinderService.indexDirectorySource(created).catch(() => []);
        indexedCount = items.length;
      }
    }
    res.json({ success: true, id, indexedCount });
  }

  public async updatePdfSource(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const existing = await communityEngagementRepository.findPdfSourceById(tenantId, String(req.params.id));
    if (!existing) throw new NotFoundError('Fonte de PDF não encontrada.');
    if (req.body?.url && !isSafePublicHttpUrl(req.body.url)) {
      throw new ValidationError('URL bloqueada por segurança.');
    }
    await communityEngagementRepository.updatePdfSource(tenantId, existing.id, req.body || {});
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
    const items = await pdfFinderService.indexDirectorySource(existing);
    res.json({ success: true, indexedCount: items.length, sample: items.slice(0, 10) });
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
