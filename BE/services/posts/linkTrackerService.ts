import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { ValidationError } from '../../middlewares/http.middleware.js';
import { growthPostsRepository, type TrackedLinkRow } from '../../repositories/growthPostsRepository.js';
import { isSafePublicHttpUrl } from '../security/urlSafety.js';

function randomShortCode(len = 7): string {
  return crypto.randomBytes(len).toString('base64url').replace(/[^a-zA-Z0-9]/g, '').slice(0, len);
}

function classifyUaFamily(uaRaw?: string): string {
  const ua = String(uaRaw || '').toLowerCase();
  if (ua.includes('whatsapp')) return 'whatsapp_preview';
  if (ua.includes('android')) return 'android';
  if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ios')) return 'ios';
  if (ua.includes('windows') || ua.includes('macintosh') || ua.includes('linux')) return 'desktop';
  return 'other';
}

export function formatTrackedLinkDto(row: TrackedLinkRow) {
  const base = String(env.publicAppUrl || `http://localhost:${env.port}`).replace(/\/+$/, '');
  return {
    id: row.id,
    shortCode: row.short_code,
    shortUrl: `${base}/r/${row.short_code}`,
    targetUrl: row.target_url,
    postListId: row.post_list_id,
    postItemId: row.post_item_id,
    groupJid: row.group_jid,
    groupName: row.group_name,
    variantKey: row.variant_key || 'A',
    clicksCount: Number(row.clicks_count || 0),
    uniqueClicksCount: Number(row.unique_clicks_count || 0),
    createdAt: row.created_at,
  };
}

class LinkTrackerService {
  public async createTrackedLink(params: {
    tenantId: string;
    targetUrl: string;
    postListId?: string | null;
    postItemId?: string | null;
    groupJid?: string | null;
    groupName?: string | null;
    variantKey?: string;
  }) {
    const cleanUrl = String(params.targetUrl || '').trim();
    if (!isSafePublicHttpUrl(cleanUrl)) {
      throw new ValidationError('Informe uma URL pública HTTP/HTTPS válida para rastreamento.');
    }
    const shortCode = randomShortCode(7);
    const id = await growthPostsRepository.createTrackedLink({
      ...params,
      targetUrl: cleanUrl,
      shortCode,
    });
    const row = await growthPostsRepository.findTrackedLinkByCode(shortCode);
    return formatTrackedLinkDto(row || ({
      id,
      tenant_id: params.tenantId,
      short_code: shortCode,
      target_url: cleanUrl,
      post_list_id: params.postListId || null,
      post_item_id: params.postItemId || null,
      group_jid: params.groupJid || null,
      group_name: params.groupName || null,
      variant_key: params.variantKey || 'A',
      clicks_count: 0,
      unique_clicks_count: 0,
      created_at: new Date().toISOString(),
    } as TrackedLinkRow));
  }

  public async rewriteTextUrlsWithTracking(params: {
    tenantId: string;
    text: string;
    postListId?: string | null;
    postItemId?: string | null;
    groupJid?: string | null;
    groupName?: string | null;
    variantKey?: string;
  }): Promise<{ text: string; linksCreated: number }> {
    const urlRe = /https?:\/\/[^\s<>()]+/gi;
    const matches = Array.from(new Set(params.text.match(urlRe) || []));
    let out = params.text;
    let count = 0;

    for (const rawUrl of matches) {
      const cleaned = rawUrl.replace(/[.,;!?)]+$/, '');
      if (!isSafePublicHttpUrl(cleaned)) continue;
      if (cleaned.includes('/r/')) continue;
      try {
        const created = await this.createTrackedLink({
          tenantId: params.tenantId,
          targetUrl: cleaned,
          postListId: params.postListId,
          postItemId: params.postItemId,
          groupJid: params.groupJid,
          groupName: params.groupName,
          variantKey: params.variantKey || 'A',
        });
        out = out.split(cleaned).join(created.shortUrl);
        count++;
      } catch {}
    }

    return { text: out, linksCreated: count };
  }

  public async recordClickAndResolve(
    shortCode: string,
    ipRaw: string,
    userAgent?: string
  ): Promise<{ targetUrl: string; isUnique: boolean } | null> {
    const row = await growthPostsRepository.findTrackedLinkByCode(shortCode);
    if (!row || !isSafePublicHttpUrl(row.target_url)) return null;
    const ipHash = crypto
      .createHash('sha256')
      .update(`${row.id}:${ipRaw || 'anon'}`)
      .digest('hex');
    const uaFamily = classifyUaFamily(userAgent);
    // Ignora bots de preview do WhatsApp na contagem real de clique humano
    if (uaFamily === 'whatsapp_preview') {
      return { targetUrl: row.target_url, isUnique: false };
    }
    const { isUnique } = await growthPostsRepository.recordTrackedClick({
      trackedLinkId: row.id,
      ipHash,
      userAgentFamily: uaFamily,
    });
    return { targetUrl: row.target_url, isUnique };
  }

  public async getAnalytics(tenantId: string) {
    const rows = await growthPostsRepository.listTrackedLinks(tenantId, 200);
    const links = rows.map(formatTrackedLinkDto);

    const totalClicks = links.reduce((a, l) => a + l.clicksCount, 0);
    const totalUniqueClicks = links.reduce((a, l) => a + l.uniqueClicksCount, 0);

    const byGroupMap = new Map<string, { groupJid: string; groupName: string; clicks: number; uniqueClicks: number; linksCount: number }>();
    const byVariantMap = new Map<string, { variant: string; clicks: number; uniqueClicks: number; linksCount: number }>();

    for (const l of links) {
      const gk = l.groupJid || 'avulso';
      const curG = byGroupMap.get(gk) || {
        groupJid: gk,
        groupName: l.groupName || (gk === 'avulso' ? 'Links Diretos / Status' : gk),
        clicks: 0,
        uniqueClicks: 0,
        linksCount: 0,
      };
      curG.clicks += l.clicksCount;
      curG.uniqueClicks += l.uniqueClicksCount;
      curG.linksCount += 1;
      byGroupMap.set(gk, curG);

      const vk = l.variantKey || 'A';
      const curV = byVariantMap.get(vk) || { variant: vk, clicks: 0, uniqueClicks: 0, linksCount: 0 };
      curV.clicks += l.clicksCount;
      curV.uniqueClicks += l.uniqueClicksCount;
      curV.linksCount += 1;
      byVariantMap.set(vk, curV);
    }

    const byGroup = Array.from(byGroupMap.values()).sort((a, b) => b.clicks - a.clicks);
    const byVariant = Array.from(byVariantMap.values()).sort((a, b) => b.clicks - a.clicks);
    const winningVariant = byVariant.length > 1 && byVariant[0].clicks > byVariant[1].clicks ? byVariant[0].variant : null;

    return {
      totalLinks: links.length,
      totalClicks,
      totalUniqueClicks,
      winningVariant,
      byGroup,
      byVariant,
      topLinks: links.slice(0, 30),
    };
  }
}

export const linkTrackerService = new LinkTrackerService();
