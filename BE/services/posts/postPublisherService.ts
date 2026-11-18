import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../../BD/connection.js';
import { NotFoundError, ValidationError } from '../../middlewares/http.middleware.js';
import { postsRepository } from '../../repositories/postsRepository.js';
import type {
  PostAiMode,
  PostListItemRecord,
  PostListRecord,
  PostLinkItem,
} from '../../types/index.js';
import { logService } from '../audit/logService.js';
import { realtimeHub } from '../audit/realtimeHub.js';
import { webhookDispatcher } from '../audit/webhookDispatcher.js';
import { mergeGroupConfig } from '../whatsapp/groupHelper.js';
import { sendQueue } from '../whatsapp/sendQueue.js';
import { sessionManager } from '../whatsapp/sessionManager.js';
import { postAiService } from './postAiService.js';
import { postMediaService } from './postMediaService.js';

export interface TargetGroupInfo {
  groupJid: string;
  name: string;
  communityName: string | null;
  assignedInstanceId: string | null;
  botIsAdmin: boolean;
  participantsCount: number;
  inviteUrl: string | null;
}

export interface ResolvedMediaPayload {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  source: 'mysql_asset' | 'public_url';
  mediaType?: 'image' | 'video' | 'document';
  caption?: string | null;
}

export interface PostExecutionStepResult {
  itemId: string;
  itemTitle: string;
  groupJid: string;
  groupName: string;
  instanceId: string | null;
  instanceName: string | null;
  status: 'sent' | 'failed' | 'skipped' | 'dry_run';
  renderedText: string;
  aiModeUsed: PostAiMode;
  aiModelUsed: string | null;
  mediaSource: string | null;
  waMessageId: string | null;
  deletedPreviousMsg: boolean;
  pinnedMsg: boolean;
  pacingDelayMs: number;
  errorMessage: string | null;
}

export interface PostExecutionResult {
  runId: string;
  listId: string;
  listName: string;
  dryRun: boolean;
  itemsSelectedCount: number;
  groupsTargetCount: number;
  sentCount: number;
  failedCount: number;
  skippedCount: number;
  steps: PostExecutionStepResult[];
}

function parseKeysMap(raw: string | null | undefined): Record<string, { key: any; sentAt: string }> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

class PostPublisherService {
  public async resolveTargetGroups(tenantId: string, list: PostListRecord): Promise<TargetGroupInfo[]> {
    const excludeSet = new Set(list.excludeGroupJids || []);
    let rows: any[] = [];

    if (list.targetScope === 'community' && list.targetCommunityId) {
      rows = await query<any>(
        `SELECT g.group_jid, g.name, g.assigned_instance_id, g.bot_is_admin, g.participants_count, g.invite_url, g.config_json, c.name AS community_name
         FROM whatsapp_groups g
         LEFT JOIN communities c ON c.id = g.community_id
         WHERE g.tenant_id = ? AND g.community_id = ?`,
        [tenantId, list.targetCommunityId]
      ).catch(() => []);
    } else if (list.targetScope === 'all_bot_groups') {
      rows = await query<any>(
        `SELECT g.group_jid, g.name, g.assigned_instance_id, g.bot_is_admin, g.participants_count, g.invite_url, g.config_json, c.name AS community_name
         FROM whatsapp_groups g
         LEFT JOIN communities c ON c.id = g.community_id
         WHERE g.tenant_id = ?`,
        [tenantId]
      ).catch(() => []);
      rows = rows.filter((r) => {
        try {
          const cfg = mergeGroupConfig(JSON.parse(r.config_json || '{}'));
          return cfg.botEnabled !== false;
        } catch {
          return true;
        }
      });
    } else {
      const targetJids = Array.from(new Set(list.targetGroupJids || [])).filter((j) => j && !excludeSet.has(j));
      if (!targetJids.length) return [];
      const placeholders = targetJids.map(() => '?').join(',');
      rows = await query<any>(
        `SELECT g.group_jid, g.name, g.assigned_instance_id, g.bot_is_admin, g.participants_count, g.invite_url, g.config_json, c.name AS community_name
         FROM whatsapp_groups g
         LEFT JOIN communities c ON c.id = g.community_id
         WHERE g.tenant_id = ? AND g.group_jid IN (${placeholders})`,
        [tenantId, ...targetJids]
      ).catch(() => []);

      const byJid = new Map(rows.map((r) => [String(r.group_jid), r]));
      return targetJids.map((jid) => {
        const r = byJid.get(jid);
        return {
          groupJid: jid,
          name: r?.name || jid,
          communityName: r?.community_name || null,
          assignedInstanceId: r?.assigned_instance_id || null,
          botIsAdmin: Boolean(r?.bot_is_admin),
          participantsCount: Number(r?.participants_count || 0),
          inviteUrl: r?.invite_url || null,
        };
      });
    }

    return rows
      .filter((r) => r.group_jid && !excludeSet.has(r.group_jid))
      .map((r) => ({
        groupJid: String(r.group_jid),
        name: String(r.name || r.group_jid),
        communityName: r.community_name || null,
        assignedInstanceId: r.assigned_instance_id || null,
        botIsAdmin: Boolean(r.bot_is_admin),
        participantsCount: Number(r.participants_count || 0),
        inviteUrl: r.invite_url || null,
      }));
  }

  public selectItemsForRun(
    list: PostListRecord,
    enabledItems: PostListItemRecord[],
    specificItemId?: string
  ): { selected: PostListItemRecord[]; nextIndex: number; completedList: boolean } {
    if (!enabledItems.length) {
      return { selected: [], nextIndex: 0, completedList: false };
    }

    if (specificItemId) {
      const match = enabledItems.find((it) => it.id === specificItemId);
      if (!match) {
        throw new NotFoundError('Item de postagem selecionado não encontrado ou está desativado.');
      }
      return { selected: [match], nextIndex: list.currentItemIndex, completedList: false };
    }

    const takeCount = Math.min(enabledItems.length, Math.max(1, list.itemsPerRun || 1));

    if (list.rotationMode === 'random_shuffle') {
      const pool = [...enabledItems];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      return {
        selected: pool.slice(0, takeCount),
        nextIndex: list.currentItemIndex,
        completedList: false,
      };
    }

    const startIdx = Math.max(0, list.currentItemIndex) % enabledItems.length;
    const selected: PostListItemRecord[] = [];
    for (let k = 0; k < takeCount; k++) {
      const idx = startIdx + k;
      if (idx < enabledItems.length) {
        selected.push(enabledItems[idx]);
      } else if (list.loopEnabled && list.rotationMode !== 'single_pass') {
        selected.push(enabledItems[idx % enabledItems.length]);
      }
    }

    const advanced = startIdx + selected.length;
    const reachedEnd = advanced >= enabledItems.length;
    const shouldComplete = reachedEnd && (list.rotationMode === 'single_pass' || !list.loopEnabled);
    const nextIndex = reachedEnd ? 0 : advanced;

    return {
      selected,
      nextIndex,
      completedList: shouldComplete,
    };
  }

  private async dispatchSingleItemToGroup(params: {
    tenantId: string;
    list: PostListRecord;
    item: PostListItemRecord;
    group: TargetGroupInfo;
    groupIndex: number;
    dryRun: boolean;
    instancesMap: Map<string, { id: string; name: string }>;
    connectedIdsOrdered: string[];
    rrCursor: { value: number };
    lastSentKeys: Record<string, { key: any; sentAt: string }>;
    mediaResolved: ResolvedMediaPayload | null;
    extraMediaResolved?: ResolvedMediaPayload[];
  }): Promise<PostExecutionStepResult> {
    const startMs = Date.now();
    const effectiveAiMode: PostAiMode =
      params.item.aiMode === 'inherit' ? params.list.defaultAiMode : params.item.aiMode;
    const effectiveTone = params.item.aiToneOverride || params.list.aiTone || 'vendas';
    const effectiveMentionMode =
      params.item.mentionModeOverride && params.item.mentionModeOverride !== 'inherit'
        ? params.item.mentionModeOverride
        : params.list.mentionMode || 'none';
    const effectiveAutoDeleteMins =
      params.item.autoDeleteAfterMinutesOverride !== null && params.item.autoDeleteAfterMinutesOverride !== undefined
        ? Math.max(0, Number(params.item.autoDeleteAfterMinutesOverride))
        : Math.max(0, Number(params.list.autoDeleteAfterMinutes || 0));

    const rendered = await postAiService.renderContentForGroup({
      tenantId: params.tenantId,
      listName: params.list.name,
      timezone: params.list.timezone,
      groupName: params.group.name,
      communityName: params.group.communityName,
      participantsCount: params.group.participantsCount,
      groupInviteUrl: params.group.inviteUrl,
      rawText: params.item.textBody || '',
      links: params.item.links || [],
      effectiveAiMode,
      aiTone: effectiveTone,
      perGroupVariation: params.list.aiPerGroupVariation,
      preserveLinks: params.item.aiPreserveLinks,
      spintaxEnabled: params.item.spintaxEnabled !== false,
      briefing: params.item.aiBriefing || params.list.aiCustomBriefing,
      groupIndex: params.groupIndex,
    });

    const minMs = Math.max(1000, params.list.interGroupDelayMinSec * 1000);
    const maxMs = Math.max(minMs, params.list.interGroupDelayMaxSec * 1000);
    const plannedDelayMs =
      params.groupIndex === 0 ? 0 : minMs + Math.floor(Math.random() * (maxMs - minMs + 1));

    let preferredInstanceId: string | null = null;
    if (params.list.chipStrategy === 'pinned_instance' && params.list.pinnedInstanceId) {
      preferredInstanceId = params.list.pinnedInstanceId;
    } else if (params.list.chipStrategy === 'round_robin_list' && params.connectedIdsOrdered.length > 0) {
      preferredInstanceId = params.connectedIdsOrdered[params.rrCursor.value % params.connectedIdsOrdered.length];
      params.rrCursor.value += 1;
    }

    // Guardião de Regras do Grupo de Destino & Diretrizes da Meta:
    // Se a postagem contém link de grupo do WhatsApp e o grupo de destino não é administrado pelo bot,
    // verifica se o grupo de destino possui bloqueio anti-link ou regra explícita proibindo divulgação.
    if (/chat\.whatsapp\.com\/[A-Za-z0-9]+/i.test(rendered.text) && !params.group.botIsAdmin) {
      const destRows = await query<any>(
        `SELECT description, config_json FROM whatsapp_groups WHERE tenant_id = ? AND group_jid = ? LIMIT 1`,
        [params.tenantId, params.group.groupJid]
      ).catch(() => []);
      if (destRows.length > 0) {
        const compliance = postAiService.evaluateDestinationGroupCompliance({
          ...destRows[0],
          group_jid: params.group.groupJid,
          name: params.group.name,
          bot_is_admin: params.group.botIsAdmin,
        });
        if (!compliance.allowsInviteLinks) {
          return {
            itemId: params.item.id,
            itemTitle: params.item.title,
            groupJid: params.group.groupJid,
            groupName: params.group.name,
            instanceId: null,
            instanceName: null,
            status: 'skipped',
            renderedText: rendered.text,
            aiModeUsed: effectiveAiMode,
            aiModelUsed: rendered.aiModelUsed,
            mediaSource: params.mediaResolved?.source || null,
            waMessageId: null,
            deletedPreviousMsg: false,
            pinnedMsg: false,
            pacingDelayMs: plannedDelayMs,
            errorMessage:
              compliance.warnings[0] ||
              'Pulado preventivamente: o grupo de destino proíbe links de outros grupos nas regras.',
          };
        }
      }
    }

    if (params.dryRun) {
      const simChipId =
        preferredInstanceId ||
        params.connectedIdsOrdered[params.groupIndex % Math.max(1, params.connectedIdsOrdered.length)] ||
        null;
      const simChipName = simChipId ? params.instancesMap.get(simChipId)?.name || simChipId : 'Simulação (nenhum chip conectado)';
      return {
        itemId: params.item.id,
        itemTitle: params.item.title,
        groupJid: params.group.groupJid,
        groupName: params.group.name,
        instanceId: simChipId,
        instanceName: simChipName,
        status: 'dry_run',
        renderedText: rendered.text,
        aiModeUsed: effectiveAiMode,
        aiModelUsed: rendered.aiModelUsed,
        mediaSource: params.mediaResolved?.source || (params.item.mediaUrl ? 'public_url' : null),
        waMessageId: null,
        deletedPreviousMsg: Boolean(params.list.cleanupPreviousPost && params.lastSentKeys[params.group.groupJid]?.key),
        pinnedMsg: Boolean(params.list.pinMessage && params.group.botIsAdmin),
        pacingDelayMs: plannedDelayMs,
        errorMessage: null,
      };
    }

    if (plannedDelayMs > 0) {
      // Cap síncrono em chamadas HTTP imediatas para evitar timeout, mantendo ritmo realista
      await new Promise((r) => setTimeout(r, Math.min(plannedDelayMs, 35000)));
    }

    const conn = sessionManager.resolveSocketForGroup(
      params.tenantId,
      params.group.groupJid,
      preferredInstanceId,
      'auto_post'
    );
    if (!conn) {
      return {
        itemId: params.item.id,
        itemTitle: params.item.title,
        groupJid: params.group.groupJid,
        groupName: params.group.name,
        instanceId: null,
        instanceName: null,
        status: 'failed',
        renderedText: rendered.text,
        aiModeUsed: effectiveAiMode,
        aiModelUsed: rendered.aiModelUsed,
        mediaSource: params.mediaResolved?.source || null,
        waMessageId: null,
        deletedPreviousMsg: false,
        pinnedMsg: false,
        pacingDelayMs: plannedDelayMs,
        errorMessage: 'Nenhum chip WhatsApp conectado disponível para este grupo.',
      };
    }

    const chipName = params.instancesMap.get(conn.instanceId)?.name || conn.instanceId;
    let deletedPreviousMsg = false;
    let pinnedMsg = false;
    const extraSentKeys: any[] = [];

    let mentionJids: string[] = [];
    if (effectiveMentionMode === 'admins' || effectiveMentionMode === 'all_silent') {
      try {
        const meta = await conn.sock.groupMetadata?.(params.group.groupJid);
        const participants = Array.isArray(meta?.participants) ? meta.participants : [];
        mentionJids = participants
          .filter((p: any) =>
            effectiveMentionMode === 'admins' ? p.admin === 'admin' || p.admin === 'superadmin' : true
          )
          .map((p: any) => String(p.id || ''))
          .filter(Boolean);
      } catch {
        mentionJids = [];
      }
    }

    try {
      if (params.list.cleanupPreviousPost && params.lastSentKeys[params.group.groupJid]?.key) {
        const prevKey = params.lastSentKeys[params.group.groupJid].key;
        await conn.sock.sendMessage(params.group.groupJid, { delete: prevKey }).catch(() => {});
        deletedPreviousMsg = true;
      }

      let sentMsg: any = null;
      const contentType = params.item.contentType;

      if ((contentType === 'text' || contentType === 'link') && !params.mediaResolved) {
        if (!rendered.text.trim()) {
          return {
            itemId: params.item.id,
            itemTitle: params.item.title,
            groupJid: params.group.groupJid,
            groupName: params.group.name,
            instanceId: conn.instanceId,
            instanceName: chipName,
            status: 'skipped',
            renderedText: '',
            aiModeUsed: effectiveAiMode,
            aiModelUsed: rendered.aiModelUsed,
            mediaSource: null,
            waMessageId: null,
            deletedPreviousMsg,
            pinnedMsg: false,
            pacingDelayMs: plannedDelayMs,
            errorMessage: 'Conteúdo de texto/link vazio após renderização.',
          };
        }
        sentMsg = await sendQueue.sendHumanizedText(
          conn.instanceId,
          conn.sock,
          params.group.groupJid,
          rendered.text,
          {
            simulateTyping: params.list.simulateTyping,
            splitLongMessages: false,
            mentions: mentionJids.length > 0 ? mentionJids : undefined,
          }
        );
      } else if (contentType === 'poll') {
        const options = (params.item.pollOptions || []).map((o) => o.trim()).filter(Boolean);
        if (options.length < 2) {
          throw new ValidationError('Enquete requer ao menos 2 opções preenchidas.');
        }
        sentMsg = await sendQueue.enqueue(
          conn.instanceId,
          () =>
            conn.sock.sendMessage(params.group.groupJid, {
              poll: {
                name: rendered.text || params.item.title,
                values: options.slice(0, 12),
                selectableCount: Math.max(1, Math.min(options.length, params.item.pollSelectableCount || 1)),
              },
            }),
          {
            retries: 1,
            persistMeta: {
              tenantId: params.tenantId,
              targetJid: params.group.groupJid,
              jobType: 'auto_post_poll',
              payload: { itemId: params.item.id },
            },
          }
        );
      } else if (params.mediaResolved) {
        const buf = params.mediaResolved.buffer;
        const mime = params.mediaResolved.mimeType;
        const fileName = params.item.mediaFilename || params.mediaResolved.fileName || 'midia';
        const caption = rendered.text.trim() || undefined;
        const mentionsProp = mentionJids.length > 0 ? { mentions: mentionJids } : {};

        sentMsg = await sendQueue.enqueue(
          conn.instanceId,
          async () => {
            if (params.list.simulateTyping) {
              const presenceState = contentType === 'audio' || mime.startsWith('audio/') ? 'recording' : 'composing';
              await conn.sock.presenceSubscribe?.(params.group.groupJid).catch(() => {});
              await conn.sock.sendPresenceUpdate?.(presenceState, params.group.groupJid).catch(() => {});
              await new Promise((r) => setTimeout(r, 700 + Math.floor(Math.random() * 600)));
              await conn.sock.sendPresenceUpdate?.('paused', params.group.groupJid).catch(() => {});
            }

            if (contentType === 'sticker') {
              return conn.sock.sendMessage(params.group.groupJid, { sticker: buf });
            }
            if (contentType === 'video' || mime.startsWith('video/')) {
              return conn.sock.sendMessage(params.group.groupJid, {
                video: buf,
                caption,
                mimetype: mime || 'video/mp4',
                ...mentionsProp,
              });
            }
            if (contentType === 'audio' || mime.startsWith('audio/')) {
              const sentAudio = await conn.sock.sendMessage(params.group.groupJid, {
                audio: buf,
                mimetype: mime || 'audio/mpeg',
                ptt: false,
              });
              if (caption) {
                await conn.sock.sendMessage(params.group.groupJid, { text: caption, ...mentionsProp });
              }
              return sentAudio;
            }
            if (contentType === 'document' || (!mime.startsWith('image/') && !mime.startsWith('video/') && !mime.startsWith('audio/'))) {
              return conn.sock.sendMessage(params.group.groupJid, {
                document: buf,
                fileName,
                mimetype: mime || 'application/octet-stream',
                caption,
                ...mentionsProp,
              });
            }
            return conn.sock.sendMessage(params.group.groupJid, {
              image: buf,
              caption,
              mimetype: mime || 'image/jpeg',
              ...mentionsProp,
            });
          },
          {
            retries: 1,
            persistMeta: {
              tenantId: params.tenantId,
              targetJid: params.group.groupJid,
              jobType: `auto_post_${contentType}`,
              payload: { itemId: params.item.id, fileName },
            },
          }
        );
      } else {
        throw new ValidationError('Item de mídia sem arquivo anexado nem URL válida.');
      }

      // Envio sequencial de mídias extras (Carrossel / Álbum do Item)
      if (params.extraMediaResolved && params.extraMediaResolved.length > 0) {
        for (const extra of params.extraMediaResolved) {
          const extraMsg = await sendQueue
            .enqueue(conn.instanceId, async () => {
              if (extra.mediaType === 'video' || extra.mimeType.startsWith('video/')) {
                return conn.sock.sendMessage(params.group.groupJid, {
                  video: extra.buffer,
                  caption: extra.caption || undefined,
                  mimetype: extra.mimeType || 'video/mp4',
                });
              }
              if (extra.mediaType === 'document') {
                return conn.sock.sendMessage(params.group.groupJid, {
                  document: extra.buffer,
                  fileName: extra.fileName,
                  mimetype: extra.mimeType || 'application/octet-stream',
                  caption: extra.caption || undefined,
                });
              }
              return conn.sock.sendMessage(params.group.groupJid, {
                image: extra.buffer,
                caption: extra.caption || undefined,
                mimetype: extra.mimeType || 'image/jpeg',
              });
            })
            .catch(() => null);
          if (extraMsg?.key) extraSentKeys.push(extraMsg.key);
        }
      }

      if (sentMsg?.key) {
        params.lastSentKeys[params.group.groupJid] = {
          key: sentMsg.key,
          sentAt: new Date().toISOString(),
        };
      }

      if (params.list.pinMessage && sentMsg?.key) {
        try {
          const pinSeconds = Math.max(3600, Math.min(720 * 3600, (params.list.pinDurationHours || 24) * 3600));
          await conn.sock.sendMessage(params.group.groupJid, {
            pin: sentMsg.key,
            type: 1,
            time: pinSeconds,
          });
          pinnedMsg = true;
        } catch {
          pinnedMsg = false;
        }
      }

      if (effectiveAutoDeleteMins > 0) {
        const keysToExpire = [sentMsg?.key, ...extraSentKeys].filter(Boolean);
        for (const msgKey of keysToExpire) {
          await postsRepository.schedulePostCleanup({
            tenantId: params.tenantId,
            listId: params.list.id,
            itemId: params.item.id,
            groupJid: params.group.groupJid,
            instanceId: conn.instanceId,
            messageKey: msgKey,
            deleteAfterMinutes: effectiveAutoDeleteMins,
          });
        }
      }

      await exec(
        `UPDATE whatsapp_instances SET daily_sent_count = daily_sent_count + 1 WHERE id = ?`,
        [conn.instanceId]
      ).catch(() => {});

      const stepRes: PostExecutionStepResult = {
        itemId: params.item.id,
        itemTitle: params.item.title,
        groupJid: params.group.groupJid,
        groupName: params.group.name,
        instanceId: conn.instanceId,
        instanceName: chipName,
        status: 'sent',
        renderedText: rendered.text,
        aiModeUsed: effectiveAiMode,
        aiModelUsed: rendered.aiModelUsed,
        mediaSource: params.mediaResolved?.source || null,
        waMessageId: sentMsg?.key?.id || null,
        deletedPreviousMsg,
        pinnedMsg,
        pacingDelayMs: plannedDelayMs,
        errorMessage: null,
      };

      await webhookDispatcher
        .dispatch(params.tenantId, 'post.dispatched', {
          listId: params.list.id,
          listName: params.list.name,
          itemId: params.item.id,
          groupJid: params.group.groupJid,
          groupName: params.group.name,
          instanceId: conn.instanceId,
          waMessageId: stepRes.waMessageId,
        })
        .catch(() => {});

      return stepRes;
    } catch (err: any) {
      return {
        itemId: params.item.id,
        itemTitle: params.item.title,
        groupJid: params.group.groupJid,
        groupName: params.group.name,
        instanceId: conn.instanceId,
        instanceName: chipName,
        status: 'failed',
        renderedText: rendered.text,
        aiModeUsed: effectiveAiMode,
        aiModelUsed: rendered.aiModelUsed,
        mediaSource: params.mediaResolved?.source || null,
        waMessageId: null,
        deletedPreviousMsg,
        pinnedMsg: false,
        pacingDelayMs: plannedDelayMs,
        errorMessage: String(err?.message || err || 'Erro ao enviar postagem.'),
      };
    } finally {
      const durationMs = Date.now() - startMs;
      void durationMs;
    }
  }

  public async executeListRun(
    tenantId: string,
    listId: string,
    options?: {
      triggerType?: 'scheduler' | 'manual';
      dryRun?: boolean;
      specificItemId?: string;
    }
  ): Promise<PostExecutionResult> {
    const rawList = await postsRepository.getListRawRow(tenantId, listId);
    const list = await postsRepository.findListById(tenantId, listId);
    if (!rawList || !list) {
      throw new NotFoundError('Lista de postagens não encontrada.');
    }

    const dryRun = Boolean(options?.dryRun);
    const allItems = await postsRepository.listItems(tenantId, listId);
    const enabledItems = allItems.filter((it) => it.isEnabled);
    if (!enabledItems.length) {
      throw new ValidationError('Esta lista ainda não possui postagens ativas para publicar.');
    }

    const groups = await this.resolveTargetGroups(tenantId, list);
    if (!groups.length) {
      throw new ValidationError('Nenhum grupo de destino selecionado ou elegível para esta lista.');
    }

    const { selected, nextIndex, completedList } = this.selectItemsForRun(
      list,
      enabledItems,
      options?.specificItemId
    );
    if (!selected.length) {
      throw new ValidationError('Nenhum item selecionado na rotação atual da lista.');
    }

    const instances = await sessionManager.listTenantInstances(tenantId).catch(() => []);
    const instancesMap = new Map(instances.map((i) => [i.id, { id: i.id, name: i.name }]));
    const connectedIdsOrdered = instances.filter((i) => i.status === 'connected').map((i) => i.id);
    const rrCursor = { value: list.chipRrCursor || 0 };
    const lastSentKeys = parseKeysMap(rawList.last_sent_message_keys_json);

    const runId = uuidv4();
    const steps: PostExecutionStepResult[] = [];

    for (const item of selected) {
      let mediaResolved: {
        buffer: Buffer;
        mimeType: string;
        fileName: string;
        source: 'mysql_asset' | 'public_url';
      } | null = null;
      let mediaLoadError: string | null = null;

      if (item.mediaAssetId || item.mediaUrl) {
        try {
          mediaResolved = await postMediaService.resolveMediaBuffer(tenantId, item.mediaAssetId, item.mediaUrl);
        } catch (err: any) {
          mediaLoadError = String(err?.message || 'Falha ao carregar mídia anexada');
        }
      }

      const extraMediaResolved: ResolvedMediaPayload[] = [];
      if (Array.isArray(item.extraMedia) && item.extraMedia.length > 0 && !dryRun) {
        for (const em of item.extraMedia.slice(0, 6)) {
          if (!em.mediaAssetId && !em.mediaUrl) continue;
          try {
            const loaded = await postMediaService.resolveMediaBuffer(tenantId, em.mediaAssetId, em.mediaUrl);
            extraMediaResolved.push({
              ...loaded,
              mediaType: em.mediaType,
              fileName: em.fileName || loaded.fileName,
              caption: em.caption || null,
            });
          } catch {}
        }
      }

      for (let gIdx = 0; gIdx < groups.length; gIdx++) {
        const group = groups[gIdx];
        const stepStart = Date.now();

        let step: PostExecutionStepResult;
        if (mediaLoadError && item.contentType !== 'text' && item.contentType !== 'link' && item.contentType !== 'poll') {
          step = {
            itemId: item.id,
            itemTitle: item.title,
            groupJid: group.groupJid,
            groupName: group.name,
            instanceId: null,
            instanceName: null,
            status: dryRun ? 'dry_run' : 'failed',
            renderedText: item.textBody || '',
            aiModeUsed: item.aiMode === 'inherit' ? list.defaultAiMode : item.aiMode,
            aiModelUsed: null,
            mediaSource: null,
            waMessageId: null,
            deletedPreviousMsg: false,
            pinnedMsg: false,
            pacingDelayMs: 0,
            errorMessage: mediaLoadError,
          };
        } else {
          step = await this.dispatchSingleItemToGroup({
            tenantId,
            list,
            item,
            group,
            groupIndex: gIdx,
            dryRun,
            instancesMap,
            connectedIdsOrdered,
            rrCursor,
            lastSentKeys,
            mediaResolved,
            extraMediaResolved,
          });
        }

        steps.push(step);
        await postsRepository.recordDispatchLog({
          id: uuidv4(),
          tenantId,
          runId,
          listId: list.id,
          listName: list.name,
          itemId: item.id,
          itemTitle: item.title,
          groupJid: group.groupJid,
          groupName: group.name,
          instanceId: step.instanceId,
          instanceName: step.instanceName,
          contentType: item.contentType,
          aiModeUsed: step.aiModeUsed,
          aiModelUsed: step.aiModelUsed,
          renderedText: step.renderedText,
          links: item.links || [],
          mediaSource: step.mediaSource,
          waMessageId: step.waMessageId,
          deletedPreviousMsg: step.deletedPreviousMsg,
          pinnedMsg: step.pinnedMsg,
          pacingDelayMs: step.pacingDelayMs,
          status: step.status,
          errorMessage: step.errorMessage,
          durationMs: Date.now() - stepStart,
        });
      }

      if (!dryRun && steps.some((s) => s.itemId === item.id && s.status === 'sent')) {
        await exec(
          `UPDATE post_list_items SET send_count = send_count + 1, last_sent_at = NOW() WHERE id = ?`,
          [item.id]
        ).catch(() => {});
      }
    }

    const sentCount = steps.filter((s) => s.status === 'sent').length;
    const failedCount = steps.filter((s) => s.status === 'failed').length;
    const skippedCount = steps.filter((s) => s.status === 'skipped').length;

    if (!dryRun) {
      await exec(
        `UPDATE post_lists SET
          current_item_index = ?,
          chip_rr_cursor = ?,
          last_sent_message_keys_json = ?,
          status = ?,
          total_runs = total_runs + 1,
          total_messages_sent = total_messages_sent + ?,
          total_failures = total_failures + ?,
          last_run_at = NOW()
         WHERE id = ? AND tenant_id = ?`,
        [
          nextIndex,
          rrCursor.value,
          JSON.stringify(lastSentKeys),
          completedList ? 'completed' : list.status,
          sentCount,
          failedCount,
          list.id,
          tenantId,
        ]
      ).catch(() => {});

      await logService.record({
        tenantId,
        category: 'auto_post',
        severity: failedCount > 0 && sentCount === 0 ? 'warn' : 'action',
        title: `Postagem automática "${list.name}": ${sentCount} enviada(s), ${failedCount} falha(s)`,
        actionTaken: options?.triggerType === 'manual' ? 'post_list_manual_run' : 'post_list_scheduled_run',
        details: {
          runId,
          listId: list.id,
          itemsSelected: selected.map((i) => i.title),
          groupsCount: groups.length,
          sentCount,
          failedCount,
        },
      });

      await webhookDispatcher
        .dispatch(tenantId, 'post.run_completed', {
          runId,
          listId: list.id,
          listName: list.name,
          sentCount,
          failedCount,
          skippedCount,
        })
        .catch(() => {});

      realtimeHub.emit(tenantId, 'groups_synced', { reason: 'auto_post_completed', listId: list.id });
    }

    return {
      runId,
      listId: list.id,
      listName: list.name,
      dryRun,
      itemsSelectedCount: selected.length,
      groupsTargetCount: groups.length,
      sentCount,
      failedCount,
      skippedCount,
      steps,
    };
  }

  public async retryDispatchLog(tenantId: string, logId: string): Promise<PostExecutionStepResult> {
    const rows = await query<any>(
      `SELECT * FROM post_dispatch_logs WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [logId, tenantId]
    );
    if (!rows.length) {
      throw new NotFoundError('Registro de disparo não encontrado.');
    }
    const logRow = rows[0];
    const list = await postsRepository.findListById(tenantId, logRow.list_id);
    const rawList = await postsRepository.getListRawRow(tenantId, logRow.list_id);
    const item = await postsRepository.findItemById(tenantId, logRow.list_id, logRow.item_id);
    if (!list || !rawList || !item) {
      throw new NotFoundError('Lista ou postagem original foi removida.');
    }

    const instances = await sessionManager.listTenantInstances(tenantId).catch(() => []);
    const instancesMap = new Map(instances.map((i) => [i.id, { id: i.id, name: i.name }]));
    const connectedIdsOrdered = instances.filter((i) => i.status === 'connected').map((i) => i.id);
    const mediaResolved =
      item.mediaAssetId || item.mediaUrl
        ? await postMediaService.resolveMediaBuffer(tenantId, item.mediaAssetId, item.mediaUrl)
        : null;

    const grpRows = await query<any>(
      `SELECT g.group_jid, g.name, g.assigned_instance_id, g.bot_is_admin, g.participants_count, g.invite_url, c.name AS community_name
       FROM whatsapp_groups g
       LEFT JOIN communities c ON c.id = g.community_id
       WHERE g.tenant_id = ? AND g.group_jid = ? LIMIT 1`,
      [tenantId, logRow.group_jid]
    ).catch(() => []);

    const group: TargetGroupInfo = {
      groupJid: logRow.group_jid,
      name: grpRows[0]?.name || logRow.group_name || logRow.group_jid,
      communityName: grpRows[0]?.community_name || null,
      assignedInstanceId: grpRows[0]?.assigned_instance_id || null,
      botIsAdmin: Boolean(grpRows[0]?.bot_is_admin),
      participantsCount: Number(grpRows[0]?.participants_count || 0),
      inviteUrl: grpRows[0]?.invite_url || null,
    };

    const lastSentKeys = parseKeysMap(rawList.last_sent_message_keys_json);
    const step = await this.dispatchSingleItemToGroup({
      tenantId,
      list,
      item,
      group,
      groupIndex: 0,
      dryRun: false,
      instancesMap,
      connectedIdsOrdered,
      rrCursor: { value: list.chipRrCursor || 0 },
      lastSentKeys,
      mediaResolved,
    });

    await postsRepository.recordDispatchLog({
      id: uuidv4(),
      tenantId,
      runId: uuidv4(),
      listId: list.id,
      listName: list.name,
      itemId: item.id,
      itemTitle: item.title,
      groupJid: group.groupJid,
      groupName: group.name,
      instanceId: step.instanceId,
      instanceName: step.instanceName,
      contentType: item.contentType,
      aiModeUsed: step.aiModeUsed,
      aiModelUsed: step.aiModelUsed,
      renderedText: step.renderedText,
      links: (item.links || []) as PostLinkItem[],
      mediaSource: step.mediaSource,
      waMessageId: step.waMessageId,
      deletedPreviousMsg: step.deletedPreviousMsg,
      pinnedMsg: step.pinnedMsg,
      pacingDelayMs: 0,
      status: step.status,
      errorMessage: step.errorMessage,
      durationMs: 0,
    });

    if (step.status === 'sent') {
      await exec(
        `UPDATE post_lists SET total_messages_sent = total_messages_sent + 1, last_sent_message_keys_json = ? WHERE id = ?`,
        [JSON.stringify(lastSentKeys), list.id]
      ).catch(() => {});
    }

    return step;
  }
}

export const postPublisherService = new PostPublisherService();
