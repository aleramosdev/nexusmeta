import { BaseRepository } from './baseRepository.js';

export class SocialGamesRepository extends BaseRepository {
  // === FunSocial Relationships ===
  public async findActiveRelationship(
    tenantId: string,
    groupJid: string,
    memberJid: string
  ): Promise<{ id: string; status: string } | null> {
    return await this.findOne<{ id: string; status: string }>(
      `SELECT id, status FROM group_relationships
       WHERE tenant_id = ? AND group_jid = ? AND (partner_a_jid = ? OR partner_b_jid = ?) AND status IN ('dating', 'married') LIMIT 1`,
      [tenantId, groupJid, memberJid, memberJid]
    );
  }

  public async insertRelationship(params: {
    id: string;
    tenantId: string;
    groupJid: string;
    fromJid: string;
    toJid: string;
    kind: string;
  }): Promise<void> {
    await this.run(
      `INSERT INTO group_relationships (id, tenant_id, group_jid, partner_a_jid, partner_b_jid, status, started_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [params.id, params.tenantId, params.groupJid, params.fromJid, params.toJid, params.kind, this.nowUtc()]
    );
  }

  public async deleteRelationship(tenantId: string, groupJid: string, memberJid: string): Promise<number> {
    const res = await this.run(
      `DELETE FROM group_relationships WHERE tenant_id = ? AND group_jid = ? AND (partner_a_jid = ? OR partner_b_jid = ?)`,
      [tenantId, groupJid, memberJid, memberJid]
    );
    return Number(res.affectedRows || 0);
  }

  // === Game Sessions ===
  public async findActiveGameSession(
    tenantId: string,
    groupJid: string,
    gameType: string
  ): Promise<{ id: string; player_jid: string | null; state_json: string } | null> {
    return await this.findOne(
      `SELECT id, player_jid, state_json FROM group_game_sessions
       WHERE tenant_id = ? AND group_jid = ? AND game_type = ? AND status = 'active' AND expires_at > ?
       ORDER BY created_at DESC LIMIT 1`,
      [tenantId, groupJid, gameType, this.nowUtc()]
    );
  }

  public async createGameSession(params: {
    id: string;
    tenantId: string;
    groupJid: string;
    gameType: string;
    playerJid: string | null;
    stateJson: string;
    ttlMinutes: number;
  }): Promise<void> {
    await this.run(
      `UPDATE group_game_sessions SET status = 'finished' WHERE tenant_id = ? AND group_jid = ? AND game_type = ? AND status = 'active'`,
      [params.tenantId, params.groupJid, params.gameType]
    );
    await this.run(
      `INSERT INTO group_game_sessions (id, tenant_id, group_jid, game_type, player_jid, state_json, status, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`,
      [
        params.id,
        params.tenantId,
        params.groupJid,
        params.gameType,
        params.playerJid,
        params.stateJson,
        this.addMinutesUtc(params.ttlMinutes),
      ]
    );
  }

  public async updateGameSession(id: string, stateJson: string, finished: boolean): Promise<void> {
    await this.run(`UPDATE group_game_sessions SET state_json = ?, status = ? WHERE id = ?`, [
      stateJson,
      finished ? 'finished' : 'active',
      id,
    ]);
  }

  // === Raffles ===
  public async createRaffle(params: {
    id: string;
    tenantId: string;
    groupJid: string;
    title: string;
    prize: string;
    createdBy: string;
  }): Promise<void> {
    await this.run(
      `UPDATE group_raffles SET status = 'cancelled' WHERE tenant_id = ? AND group_jid = ? AND status = 'open'`,
      [params.tenantId, params.groupJid]
    );
    await this.run(
      `INSERT INTO group_raffles (id, tenant_id, group_jid, title, prize, created_by, participants_json, status)
       VALUES (?, ?, ?, ?, ?, ?, '[]', 'open')`,
      [params.id, params.tenantId, params.groupJid, params.title, params.prize, params.createdBy]
    );
  }

  public async findOpenRaffle(tenantId: string, groupJid: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT id, title, prize, participants_json FROM group_raffles
       WHERE tenant_id = ? AND group_jid = ? AND status = 'open'
       ORDER BY created_at DESC LIMIT 1`,
      [tenantId, groupJid]
    );
  }

  public async updateRaffleParticipants(id: string, participantsJson: string): Promise<void> {
    await this.run(`UPDATE group_raffles SET participants_json = ? WHERE id = ?`, [participantsJson, id]);
  }

  public async finishRaffle(id: string, winnerJid: string): Promise<void> {
    await this.run(`UPDATE group_raffles SET status = 'drawn', winner_jid = ? WHERE id = ?`, [winnerJid, id]);
  }

  // === Leveling ===
  public async findUserLevel(tenantId: string, groupJid: string, memberJid: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT id, xp, level, total_messages, daily_messages, weekly_messages
       FROM group_user_levels
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, groupJid, memberJid]
    );
  }

  public async insertUserLevel(params: {
    id: string;
    tenantId: string;
    groupJid: string;
    memberJid: string;
    memberName: string;
    xp: number;
  }): Promise<void> {
    await this.run(
      `INSERT INTO group_user_levels (id, tenant_id, group_jid, member_jid, member_name, xp, level, total_messages, daily_messages, weekly_messages, last_xp_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 1, 1, 1, ?)`,
      [params.id, params.tenantId, params.groupJid, params.memberJid, params.memberName, params.xp, this.nowUtc()]
    );
  }

  public async updateUserLevelProgress(params: {
    id: string;
    xp: number;
    level: number;
    memberName: string | null;
    gaveXp: boolean;
  }): Promise<void> {
    if (params.gaveXp) {
      await this.run(
        `UPDATE group_user_levels
         SET xp = ?, level = ?, member_name = COALESCE(?, member_name),
             total_messages = total_messages + 1,
             daily_messages = daily_messages + 1,
             weekly_messages = weekly_messages + 1,
             last_xp_at = ?
         WHERE id = ?`,
        [params.xp, params.level, params.memberName, this.nowUtc(), params.id]
      );
      return;
    }
    await this.run(
      `UPDATE group_user_levels
       SET xp = ?, level = ?, member_name = COALESCE(?, member_name),
           total_messages = total_messages + 1,
           daily_messages = daily_messages + 1,
           weekly_messages = weekly_messages + 1
       WHERE id = ?`,
      [params.xp, params.level, params.memberName, params.id]
    );
  }

  public async addLevelUpGoldReward(params: {
    id: string;
    tenantId: string;
    groupJid: string;
    memberJid: string;
    memberName: string;
    reward: number;
  }): Promise<void> {
    const upd =
      this.dialect === 'sqlite'
        ? `ON CONFLICT(tenant_id, group_jid, member_jid) DO UPDATE SET
             wallet = group_economy_users.wallet + excluded.wallet,
             member_name = COALESCE(excluded.member_name, group_economy_users.member_name)`
        : `ON DUPLICATE KEY UPDATE
             wallet = wallet + VALUES(wallet),
             member_name = COALESCE(VALUES(member_name), member_name)`;

    await this.run(
      `INSERT INTO group_economy_users (id, tenant_id, group_jid, member_jid, member_name, wallet)
       VALUES (?, ?, ?, ?, ?, ?)
       ${upd}`,
      [params.id, params.tenantId, params.groupJid, params.memberJid, params.memberName, params.reward]
    );
  }

  public async getLevelRanking(
    tenantId: string,
    groupJid: string,
    mode: 'total' | 'daily' | 'weekly',
    limit: number
  ): Promise<any[]> {
    const orderCol =
      mode === 'daily' ? 'daily_messages DESC' : mode === 'weekly' ? 'weekly_messages DESC' : 'level DESC, xp DESC';
    const msgCol =
      mode === 'daily' ? 'daily_messages' : mode === 'weekly' ? 'weekly_messages' : 'total_messages';

    return await this.findAll<any>(
      `SELECT member_jid, member_name, level, xp, ${msgCol} AS messages
       FROM group_user_levels
       WHERE tenant_id = ? AND group_jid = ?
       ORDER BY ${orderCol}
       LIMIT ?`,
      [tenantId, groupJid, limit]
    );
  }
}

export const socialGamesRepository = new SocialGamesRepository();
