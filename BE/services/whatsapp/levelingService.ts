import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../../BD/connection.js';
import type { GroupRecord } from './groupHelper.js';
import { sendQueue } from './sendQueue.js';

const RANKS = [
  { minLevel: 1, name: 'Recruta', emoji: '🌱' },
  { minLevel: 5, name: 'Aprendiz', emoji: '🌿' },
  { minLevel: 10, name: 'Guerreiro', emoji: '⚔️' },
  { minLevel: 20, name: 'Veterano', emoji: '🛡️' },
  { minLevel: 35, name: 'Elite', emoji: '🎖️' },
  { minLevel: 50, name: 'Mestre', emoji: '👑' },
  { minLevel: 75, name: 'Lenda', emoji: '🔥' },
  { minLevel: 100, name: 'Imortal', emoji: '❄️' },
];

export function getRankForLevel(level: number): { name: string; emoji: string } {
  let current = RANKS[0];
  for (const r of RANKS) {
    if (level >= r.minLevel) current = r;
  }
  return current;
}

export function xpForNextLevel(level: number): number {
  return Math.floor(100 * Math.pow(level, 1.35));
}

class LevelingService {
  private readonly xpCooldownMap = new Map<string, number>();

  public async recordMessageXp(params: {
    tenantId: string;
    instanceId: string;
    sock: any;
    group: GroupRecord;
    senderJid: string;
    senderName: string;
  }): Promise<void> {
    const { tenantId, instanceId, sock, group, senderJid, senderName } = params;
    const lvlCfg = group.config.leveling;
    if (!lvlCfg?.enabled) return;

    const now = Date.now();
    const key = `${group.groupJid}:${senderJid}`;
    const cdMs = Math.max(5, lvlCfg.xpCooldownSeconds || 30) * 1000;
    const last = this.xpCooldownMap.get(key) || 0;

    // Atualiza contador mesmo em cooldown, mas so da XP fora do cooldown
    const giveXp = now - last >= cdMs;
    if (giveXp) {
      this.xpCooldownMap.set(key, now);
    }

    const rows = await query<any>(
      `SELECT id, xp, level, total_messages, daily_messages, weekly_messages
       FROM group_user_levels
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, group.groupJid, senderJid]
    );

    const baseXp = giveXp ? Math.max(1, lvlCfg.xpPerMessage || 10) : 0;

    if (!rows.length) {
      await exec(
        `INSERT INTO group_user_levels (id, tenant_id, group_jid, member_jid, member_name, xp, level, total_messages, daily_messages, weekly_messages, last_xp_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, 1, 1, 1, NOW())`,
        [uuidv4(), tenantId, group.groupJid, senderJid, senderName, baseXp]
      );
      return;
    }

    const row = rows[0];
    let xp = Number(row.xp || 0) + baseXp;
    let level = Number(row.level || 1);
    let leveledUp = false;

    while (xp >= xpForNextLevel(level)) {
      xp -= xpForNextLevel(level);
      level += 1;
      leveledUp = true;
    }

    await exec(
      `UPDATE group_user_levels
       SET xp = ?, level = ?, member_name = COALESCE(?, member_name),
           total_messages = total_messages + 1,
           daily_messages = daily_messages + 1,
           weekly_messages = weekly_messages + 1,
           last_xp_at = IF(? > 0, NOW(), last_xp_at)
       WHERE id = ?`,
      [xp, level, senderName, baseXp, row.id]
    );

    if (leveledUp) {
      // Premio em Gold se economia estiver ativa
      if (group.config.economy?.enabled && (lvlCfg.goldRewardPerLevel || 0) > 0) {
        const reward = lvlCfg.goldRewardPerLevel * level;
        await exec(
          `INSERT INTO group_economy_users (id, tenant_id, group_jid, member_jid, member_name, wallet)
           VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE wallet = wallet + VALUES(wallet), member_name = COALESCE(VALUES(member_name), member_name)`,
          [uuidv4(), tenantId, group.groupJid, senderJid, senderName, reward]
        );
      }

      if (lvlCfg.announceLevelUp) {
        const rank = getRankForLevel(level);
        const mentionTag = `@${senderJid.split('@')[0].split(':')[0]}`;
        await sendQueue.sendHumanizedText(
          instanceId,
          sock,
          group.groupJid,
          `🔮 *LEVEL UP!* ${mentionTag} subiu para o *Nível ${level}* (${rank.emoji} ${rank.name})!`,
          { mentions: [senderJid], simulateTyping: false }
        );
      }
    }
  }

  public async getProfile(tenantId: string, groupJid: string, memberJid: string): Promise<{
    level: number;
    xp: number;
    nextXp: number;
    totalMessages: number;
    dailyMessages: number;
    weeklyMessages: number;
    rank: { name: string; emoji: string };
  }> {
    const rows = await query<any>(
      `SELECT xp, level, total_messages, daily_messages, weekly_messages
       FROM group_user_levels WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, groupJid, memberJid]
    );
    if (!rows.length) {
      return {
        level: 1,
        xp: 0,
        nextXp: xpForNextLevel(1),
        totalMessages: 0,
        dailyMessages: 0,
        weeklyMessages: 0,
        rank: getRankForLevel(1),
      };
    }
    const r = rows[0];
    const level = Number(r.level || 1);
    return {
      level,
      xp: Number(r.xp || 0),
      nextXp: xpForNextLevel(level),
      totalMessages: Number(r.total_messages || 0),
      dailyMessages: Number(r.daily_messages || 0),
      weeklyMessages: Number(r.weekly_messages || 0),
      rank: getRankForLevel(level),
    };
  }

  public async getRanking(
    tenantId: string,
    groupJid: string,
    mode: 'total' | 'daily' | 'weekly' = 'total',
    limit = 10
  ): Promise<Array<{ memberJid: string; memberName: string; level: number; xp: number; messages: number }>> {
    const orderCol =
      mode === 'daily' ? 'daily_messages' : mode === 'weekly' ? 'weekly_messages' : 'level DESC, xp';
    const msgCol =
      mode === 'daily' ? 'daily_messages' : mode === 'weekly' ? 'weekly_messages' : 'total_messages';

    const rows = await query<any>(
      `SELECT member_jid, member_name, level, xp, ${msgCol} AS messages
       FROM group_user_levels
       WHERE tenant_id = ? AND group_jid = ?
       ORDER BY ${orderCol} DESC
       LIMIT ?`,
      [tenantId, groupJid, limit]
    );
    return rows.map((r: any) => ({
      memberJid: r.member_jid,
      memberName: r.member_name || r.member_jid.split('@')[0],
      level: Number(r.level || 1),
      xp: Number(r.xp || 0),
      messages: Number(r.messages || 0),
    }));
  }
}

export const levelingService = new LevelingService();
