import { growthPostsRepository, type OfferClonerRuleRow } from '../../repositories/growthPostsRepository.js';
import { logService } from '../audit/logService.js';
import { isSafePublicHttpUrl } from '../security/urlSafety.js';
import { sendQueue } from '../whatsapp/sendQueue.js';
import { sessionManager } from '../whatsapp/sessionManager.js';
import { linkTrackerService } from './linkTrackerService.js';

export interface AffiliateTagsConfig {
  amazonTag?: string;
  mercadoLivreTool?: string;
  mercadoLivreWord?: string;
  shopeeSubId?: string;
  magaluPartner?: string;
  utmSource?: string;
}

export function formatClonerRuleDto(row: OfferClonerRuleRow) {
  const parseArr = (raw: string | null) => {
    try {
      const parsed = JSON.parse(raw || '[]');
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  };
  let affiliateTags: AffiliateTagsConfig = {};
  try {
    affiliateTags = JSON.parse(row.affiliate_tags_json || '{}') || {};
  } catch {}

  return {
    id: row.id,
    name: row.name,
    sourceGroupJids: parseArr(row.source_group_jids_json),
    targetGroupJids: parseArr(row.target_group_jids_json),
    affiliateTags,
    rewriteWithAi: Boolean(row.rewrite_with_ai),
    postToStatus: Boolean(row.post_to_status),
    triggerKeywords: parseArr(row.trigger_keywords_json),
    minDelaySec: Number(row.min_delay_sec || 15),
    clonedCount: Number(row.cloned_count || 0),
    lastClonedAt: row.last_cloned_at,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
  };
}

export function rewriteAffiliateUrl(rawUrl: string, tags: AffiliateTagsConfig): string {
  if (!isSafePublicHttpUrl(rawUrl)) return rawUrl;
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();

    if ((host.includes('amazon.com') || host.includes('amzn.')) && tags.amazonTag) {
      u.searchParams.set('tag', tags.amazonTag.trim());
    } else if ((host.includes('mercadolivre.com') || host.includes('mercadolibre.com')) && tags.mercadoLivreTool) {
      u.searchParams.set('matt_tool', tags.mercadoLivreTool.trim());
      if (tags.mercadoLivreWord) u.searchParams.set('matt_word', tags.mercadoLivreWord.trim());
    } else if (host.includes('shopee.com') && tags.shopeeSubId) {
      u.searchParams.set('sub_id', tags.shopeeSubId.trim());
    } else if ((host.includes('magazineluiza.com') || host.includes('magalu.com')) && tags.magaluPartner) {
      u.searchParams.set('partner_id', tags.magaluPartner.trim());
    }

    if (tags.utmSource) {
      u.searchParams.set('utm_source', tags.utmSource.trim());
    }
    return u.toString();
  } catch {
    return rawUrl;
  }
}

export function rewriteOfferMessageAffiliates(text: string, tags: AffiliateTagsConfig): { text: string; replacedUrls: number } {
  const urlRe = /https?:\/\/[^\s<>()]+/gi;
  const matches = Array.from(new Set(text.match(urlRe) || []));
  let out = text;
  let replaced = 0;

  for (const raw of matches) {
    const clean = raw.replace(/[.,;!?)]+$/, '');
    const next = rewriteAffiliateUrl(clean, tags);
    if (next !== clean) {
      out = out.split(clean).join(next);
      replaced++;
    }
  }
  return { text: out, replacedUrls: replaced };
}

class OfferClonerService {
  private readonly lastRunByRule = new Map<string, number>();

  public async publishToWhatsAppStatus(params: {
    tenantId: string;
    text: string;
    imageBase64?: string;
    backgroundColor?: string;
    instanceId?: string;
  }): Promise<{ ok: boolean; instanceId: string }> {
    const resolved = sessionManager.resolveSocketForGroup(params.tenantId, 'status@broadcast', params.instanceId || null);
    if (!resolved) {
      throw new Error('Nenhum chip WhatsApp conectado para publicar nos Status.');
    }

    if (params.imageBase64) {
      const clean = params.imageBase64.replace(/^data:image\/[^;]+;base64,/i, '');
      const buf = Buffer.from(clean, 'base64');
      await resolved.sock.sendMessage('status@broadcast', {
        image: buf,
        caption: params.text,
      });
    } else {
      await resolved.sock.sendMessage(
        'status@broadcast',
        { text: params.text },
        {
          backgroundColor: params.backgroundColor || '#0f172a',
          font: 1,
        } as any
      );
    }

    await logService
      .record({
        tenantId: params.tenantId,
        instanceId: resolved.instanceId,
        category: 'system',
        severity: 'action',
        title: `Status/Story publicado no WhatsApp (${params.text.slice(0, 60)})`,
        actionTaken: 'whatsapp_status_published',
      })
      .catch(() => {});

    return { ok: true, instanceId: resolved.instanceId };
  }

  public async handleIncomingOfferMessage(params: {
    tenantId: string;
    sourceGroupJid: string;
    messageText: string;
  }): Promise<number> {
    const text = String(params.messageText || '').trim();
    if (!text || !/https?:\/\//i.test(text)) return 0;

    const rules = await growthPostsRepository.listActiveClonerRules(params.tenantId).catch(() => []);
    let dispatched = 0;

    for (const rawRule of rules) {
      const rule = formatClonerRuleDto(rawRule);
      if (!rule.sourceGroupJids.includes(params.sourceGroupJid)) continue;

      if (rule.triggerKeywords.length > 0) {
        const lower = text.toLowerCase();
        const hit = rule.triggerKeywords.some((kw) => lower.includes(kw.toLowerCase()));
        if (!hit) continue;
      }

      const lastTs = this.lastRunByRule.get(rule.id) || 0;
      if (Date.now() - lastTs < rule.minDelaySec * 1000) continue;
      this.lastRunByRule.set(rule.id, Date.now());

      const { text: affiliatedText } = rewriteOfferMessageAffiliates(text, rule.affiliateTags);

      for (const targetJid of rule.targetGroupJids) {
        if (targetJid === params.sourceGroupJid) continue;
        const conn = sessionManager.resolveSocketForGroup(params.tenantId, targetJid);
        if (!conn) continue;

        const tracked = await linkTrackerService.rewriteTextUrlsWithTracking({
          tenantId: params.tenantId,
          text: affiliatedText,
          groupJid: targetJid,
          variantKey: 'A',
        });

        await sendQueue.sendHumanizedText(conn.instanceId, conn.sock, targetJid, tracked.text).catch(() => {});
        dispatched++;
      }

      if (rule.postToStatus) {
        await this.publishToWhatsAppStatus({
          tenantId: params.tenantId,
          text: affiliatedText.slice(0, 700),
        }).catch(() => {});
      }

      await growthPostsRepository.incrementClonerCount(rule.id).catch(() => {});
    }

    return dispatched;
  }
}

export const offerClonerService = new OfferClonerService();
