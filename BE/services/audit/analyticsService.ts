import { analyticsRepository, type ActivityMetricKind } from '../../repositories/analyticsRepository.js';
import { groupsRepository } from '../../repositories/groupsRepository.js';
import { tenantRepository } from '../../repositories/tenantRepository.js';
import { vipClubRepository } from '../../repositories/vipClubRepository.js';
import { nexusMindRepository } from '../../repositories/nexusMindRepository.js';
import { linkTrackerService } from '../posts/linkTrackerService.js';
import { sendQueue } from '../whatsapp/sendQueue.js';
import { sessionManager } from '../whatsapp/sessionManager.js';

const WEEKDAY_NAMES = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

class AnalyticsService {
  public async trackEvent(
    tenantId: string,
    groupJid: string,
    metric: ActivityMetricKind,
    delta = 1
  ): Promise<void> {
    if (!tenantId || !groupJid) return;
    await analyticsRepository.recordHourlyActivity({ tenantId, groupJid, metric, delta }).catch(() => {});
  }

  public async getExecutiveDashboard(tenantId: string, days = 30, groupJid?: string) {
    const safeDays = Math.min(90, Math.max(1, Number(days || 30)));
    const since = new Date(Date.now() - safeDays * 86400 * 1000).toISOString().slice(0, 10);

    const [rows, groups, linkStats, vipStats, brainStats] = await Promise.all([
      analyticsRepository.listActivitySince(tenantId, since, groupJid),
      groupsRepository.listGroups(tenantId).catch(() => []),
      linkTrackerService.getAnalytics(tenantId).catch(() => ({
        totalLinks: 0,
        totalClicks: 0,
        totalUniqueClicks: 0,
        winningVariant: null,
        byGroup: [],
        byVariant: [],
        topLinks: [],
      })),
      vipClubRepository.getStats(tenantId).catch(() => ({
        totalPlans: 0,
        activePlans: 0,
        activeMembers: 0,
        pendingMembers: 0,
        expiredMembers: 0,
        estimatedMrr: 0,
      })),
      nexusMindRepository.getBrainOverviewStats(tenantId).catch(() => ({
        memoriesCount: 0,
        groupPeopleCount: 0,
        adminCrossProfilesCount: 0,
        momentsCount: 0,
      })),
    ]);

    const groupNameMap = new Map<string, string>();
    for (const g of groups) {
      groupNameMap.set(String(g.group_jid), String(g.name || g.group_jid));
    }

    const dailyMap = new Map<
      string,
      { date: string; messages: number; joins: number; leaves: number; moderation: number; commands: number; aiReplies: number }
    >();
    const heatmapGrid: number[][] = Array.from({ length: 7 }, () => Array(24).fill(0));
    const byGroupMap = new Map<
      string,
      { groupJid: string; groupName: string; messages: number; joins: number; leaves: number; moderation: number }
    >();

    let totalMessages = 0;
    let totalJoins = 0;
    let totalLeaves = 0;
    let totalModeration = 0;
    let totalCommands = 0;
    let totalAiReplies = 0;

    for (const r of rows) {
      const m = Number(r.messages_count || 0);
      const j = Number(r.joins_count || 0);
      const l = Number(r.leaves_count || 0);
      const mod = Number(r.moderation_actions_count || 0);
      const cmd = Number(r.commands_count || 0);
      const ai = Number(r.ai_replies_count || 0);

      totalMessages += m;
      totalJoins += j;
      totalLeaves += l;
      totalModeration += mod;
      totalCommands += cmd;
      totalAiReplies += ai;

      const d = dailyMap.get(r.bucket_date) || {
        date: r.bucket_date,
        messages: 0,
        joins: 0,
        leaves: 0,
        moderation: 0,
        commands: 0,
        aiReplies: 0,
      };
      d.messages += m;
      d.joins += j;
      d.leaves += l;
      d.moderation += mod;
      d.commands += cmd;
      d.aiReplies += ai;
      dailyMap.set(r.bucket_date, d);

      const wd = Math.max(0, Math.min(6, Number(r.weekday || 0)));
      const hr = Math.max(0, Math.min(23, Number(r.hour_of_day || 0)));
      heatmapGrid[wd][hr] += m + cmd;

      const curG = byGroupMap.get(r.group_jid) || {
        groupJid: r.group_jid,
        groupName: groupNameMap.get(r.group_jid) || r.group_jid,
        messages: 0,
        joins: 0,
        leaves: 0,
        moderation: 0,
      };
      curG.messages += m;
      curG.joins += j;
      curG.leaves += l;
      curG.moderation += mod;
      byGroupMap.set(r.group_jid, curG);
    }

    // Detecta os 3 melhores horários de engajamento para sugerir na Central de Postagens
    const hourTotals = Array.from({ length: 24 }, (_, h) => ({
      hour: h,
      label: `${String(h).padStart(2, '0')}:00`,
      volume: heatmapGrid.reduce((acc, dayRow) => acc + dayRow[h], 0),
    }));
    const bestPostingHours = hourTotals
      .filter((x) => x.volume > 0)
      .sort((a, b) => b.volume - a.volume)
      .slice(0, 3);

    const netGrowth = totalJoins - totalLeaves;
    const churnRatePct =
      totalJoins > 0 ? Number(Math.min(100, (totalLeaves / Math.max(1, totalJoins)) * 100).toFixed(1)) : 0;

    return {
      periodDays: safeDays,
      totals: {
        messages: totalMessages,
        joins: totalJoins,
        leaves: totalLeaves,
        netGrowth,
        churnRatePct,
        moderationActions: totalModeration,
        commandsExecuted: totalCommands,
        aiReplies: totalAiReplies,
        trackedClicks: linkStats.totalClicks,
        trackedUniqueClicks: linkStats.totalUniqueClicks,
        vipActiveMembers: vipStats.activeMembers,
        vipEstimatedMrr: vipStats.estimatedMrr,
        nexusMindMemories: brainStats.memoriesCount,
        nexusMindMoments: brainStats.momentsCount,
      },
      bestPostingHours,
      heatmap: heatmapGrid.map((hours, idx) => ({
        weekday: idx,
        label: WEEKDAY_NAMES[idx],
        hours,
      })),
      dailySeries: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
      topGroups: Array.from(byGroupMap.values())
        .sort((a, b) => b.messages - a.messages)
        .slice(0, 12),
    };
  }

  public async buildWeeklyExecutiveDigestText(tenantId: string): Promise<string> {
    const dash = await this.getExecutiveDashboard(tenantId, 7);
    const t = dash.totals;
    const bestHours = dash.bestPostingHours.length
      ? dash.bestPostingHours.map((h) => h.label).join(', ')
      : '19:00, 20:00, 21:00';
    const topGrp = dash.topGroups[0];
    return [
      `📊 *RELATÓRIO EXECUTIVO SEMANAL — NEXUSWA*`,
      `_(Últimos 7 dias · Gerado em 0 Tokens)_`,
      '',
      `💬 Mensagens processadas: *${t.messages.toLocaleString('pt-BR')}*`,
      `📈 Entradas vs. Saídas: *+${t.joins}* / *-${t.leaves}* (Saldo: *${t.netGrowth >= 0 ? '+' : ''}${t.netGrowth}* · Churn: *${t.churnRatePct}%*)`,
      `🛡️ Ações de Moderação / Anti-Spam: *${t.moderationActions}*`,
      `🔗 Cliques Rastreados em Links: *${t.trackedClicks}* (${t.trackedUniqueClicks} únicos)`,
      `🌟 Clube VIP: *${t.vipActiveMembers} ativo(s)* · MRR est.: *R$ ${t.vipEstimatedMrr.toFixed(2)}*`,
      `🧠 NexusMind IA: *${t.nexusMindMemories} memória(s)* · *${t.nexusMindMoments} momento(s)/memes*`,
      '',
      topGrp ? `🏆 Grupo mais ativo: *${topGrp.groupName}* (${topGrp.messages} msgs)` : '',
      `⏰ Melhores horários sugeridos p/ Postagens: *${bestHours}*`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  public async dispatchWeeklyDigest(tenantId: string, overrideGroupJid?: string): Promise<{ sent: boolean; text: string }> {
    const text = await this.buildWeeklyExecutiveDigestText(tenantId);
    let targetJid = overrideGroupJid || '';
    if (!targetJid) {
      const rawGs = await tenantRepository.getGlobalSettingsJson(tenantId).catch(() => '{}');
      try {
        const gs = JSON.parse(rawGs || '{}');
        targetJid = gs.globalAdminGroupJid || '';
      } catch {}
    }
    if (!targetJid) {
      return { sent: false, text };
    }
    const conn = sessionManager.resolveSocketForGroup(tenantId, targetJid);
    if (!conn) {
      return { sent: false, text };
    }
    await sendQueue.sendHumanizedText(conn.instanceId, conn.sock, targetJid, text);
    return { sent: true, text };
  }
}

export const analyticsService = new AnalyticsService();
