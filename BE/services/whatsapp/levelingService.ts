import { v4 as uuidv4 } from 'uuid';
import { socialGamesRepository } from '../../repositories/socialGamesRepository.js';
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

    const row = await socialGamesRepository.findUserLevel(tenantId, group.groupJid, senderJid);

    const baseXp = giveXp ? Math.max(1, lvlCfg.xpPerMessage || 10) : 0;

    if (!row) {
      await socialGamesRepository.insertUserLevel({
        id: uuidv4(),
        tenantId,
        groupJid: group.groupJid,
        memberJid: senderJid,
        memberName: senderName,
        xp: baseXp,
      });
      return;
    }

    let xp = Number(row.xp || 0) + baseXp;
    let level = Number(row.level || 1);
    let leveledUp = false;

    while (xp >= xpForNextLevel(level)) {
      xp -= xpForNextLevel(level);
      level += 1;
      leveledUp = true;
    }

    await socialGamesRepository.updateUserLevelProgress({
      id: row.id,
      xp,
      level,
      memberName: senderName,
      gaveXp: baseXp > 0,
    });

    if (leveledUp) {
      // Premio em Gold se economia estiver ativa
      if (group.config.economy?.enabled && (lvlCfg.goldRewardPerLevel || 0) > 0) {
        const reward = lvlCfg.goldRewardPerLevel * level;
        await socialGamesRepository.addLevelUpGoldReward({
          id: uuidv4(),
          tenantId,
          groupJid: group.groupJid,
          memberJid: senderJid,
          memberName: senderName,
          reward,
        });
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
    const r = await socialGamesRepository.findUserLevel(tenantId, groupJid, memberJid);
    if (!r) {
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
    const rows = await socialGamesRepository.getLevelRanking(tenantId, groupJid, mode, limit);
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
