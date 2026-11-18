import { v4 as uuidv4 } from 'uuid';
import { toSqlUtcDate } from '../../BD/adapters/SqlDialectHelper.js';
import type { UnitOfWorkClient } from '../../BD/ports/DatabaseAdapter.js';
import { BaseRepository } from './baseRepository.js';

export interface EconomyUserRow {
  id: string;
  tenant_id?: string;
  group_jid?: string;
  member_jid: string;
  member_name: string | null;
  wallet: number;
  bank: number;
  energy: number;
  shield_until: string | null;
  xp_boost_multiplier: number;
  xp_boost_until: string | null;
  job_role_index: number;
  job_streak: number;
  last_daily_at: string | null;
  last_work_at: string | null;
  last_mine_at: string | null;
  last_fish_at: string | null;
  last_rob_at: string | null;
  faucet_today: number;
  faucet_date: string | null;
  elo: number;
  wins: number;
  losses: number;
}

export interface EconomyVaultRow {
  vault_balance: number;
  jackpot_balance: number;
  lottery_pot: number;
  lottery_tickets_json: string | null;
}

export class EconomyRepository extends BaseRepository {
  // === Economy Users & Ledger ===
  public async findUser(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    tx?: UnitOfWorkClient
  ): Promise<EconomyUserRow | null> {
    return await this.findOne<EconomyUserRow>(
      `SELECT * FROM group_economy_users WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, groupJid, memberJid],
      tx
    );
  }

  public async insertUser(
    params: {
      id?: string;
      tenantId: string;
      groupJid: string;
      memberJid: string;
      memberName: string | null;
      maxEnergy: number;
    },
    tx?: UnitOfWorkClient
  ): Promise<string> {
    const id = params.id || uuidv4();
    await this.run(
      `INSERT INTO group_economy_users (id, tenant_id, group_jid, member_jid, member_name, wallet, bank, energy)
       VALUES (?, ?, ?, ?, ?, 0, 0, ?)`,
      [id, params.tenantId, params.groupJid, params.memberJid, params.memberName, params.maxEnergy],
      tx
    );
    return id;
  }

  public async updateMemberName(id: string, memberName: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(`UPDATE group_economy_users SET member_name = ? WHERE id = ?`, [memberName, id], tx);
  }

  public async setFaucet(
    userId: string,
    faucetToday: number,
    faucetDate: string,
    tx?: UnitOfWorkClient
  ): Promise<void> {
    await this.run(
      `UPDATE group_economy_users SET faucet_today = ?, faucet_date = ? WHERE id = ?`,
      [faucetToday, faucetDate, userId],
      tx
    );
  }

  public async setWallet(userId: string, nextWallet: number, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(`UPDATE group_economy_users SET wallet = ? WHERE id = ?`, [nextWallet, userId], tx);
  }

  public async insertLedgerEntry(
    params: {
      id?: string;
      tenantId: string;
      groupJid: string;
      memberJid: string;
      txType: string;
      amount: number;
      description: string;
    },
    tx?: UnitOfWorkClient
  ): Promise<void> {
    await this.run(
      `INSERT INTO group_economy_ledger (id, tenant_id, group_jid, member_jid, tx_type, amount, description)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        params.id || uuidv4(),
        params.tenantId,
        params.groupJid,
        params.memberJid,
        params.txType,
        params.amount,
        params.description,
      ],
      tx
    );
  }

  public async setEnergy(userId: string, energy: number, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(`UPDATE group_economy_users SET energy = ? WHERE id = ?`, [energy, userId], tx);
  }

  public async markDailyClaimed(userId: string, maxEnergy: number, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(
      `UPDATE group_economy_users SET last_daily_at = ?, energy = ? WHERE id = ?`,
      [this.nowUtc(), maxEnergy, userId],
      tx
    );
  }

  public async updateWorkProgress(
    userId: string,
    nextStreak: number,
    roleIdx: number,
    tx?: UnitOfWorkClient
  ): Promise<void> {
    await this.run(
      `UPDATE group_economy_users SET job_streak = ?, job_role_index = ?, last_work_at = ? WHERE id = ?`,
      [nextStreak, roleIdx, this.nowUtc(), userId],
      tx
    );
  }

  public async transferBetweenWalletAndBank(
    userId: string,
    deltaWallet: number,
    deltaBank: number,
    tx?: UnitOfWorkClient
  ): Promise<void> {
    await this.run(
      `UPDATE group_economy_users SET wallet = wallet + ?, bank = bank + ? WHERE id = ?`,
      [deltaWallet, deltaBank, userId],
      tx
    );
  }

  public async markLastRobAt(userId: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(`UPDATE group_economy_users SET last_rob_at = ? WHERE id = ?`, [this.nowUtc(), userId], tx);
  }

  public async markLastMineAt(userId: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(`UPDATE group_economy_users SET last_mine_at = ? WHERE id = ?`, [this.nowUtc(), userId], tx);
  }

  public async markLastFishAt(userId: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(`UPDATE group_economy_users SET last_fish_at = ? WHERE id = ?`, [this.nowUtc(), userId], tx);
  }

  public async activateShield(userId: string, durationHours: number, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(
      `UPDATE group_economy_users SET shield_until = ? WHERE id = ?`,
      [this.addHoursUtc(durationHours), userId],
      tx
    );
  }

  public async activateXpBoost(
    userId: string,
    multiplier: number,
    durationHours: number,
    tx?: UnitOfWorkClient
  ): Promise<void> {
    await this.run(
      `UPDATE group_economy_users SET xp_boost_multiplier = ?, xp_boost_until = ? WHERE id = ?`,
      [multiplier, this.addHoursUtc(durationHours), userId],
      tx
    );
  }

  public async listRichRanking(tenantId: string, groupJid: string, limit = 10): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT member_jid, member_name, wallet, bank, (wallet + bank) AS total
       FROM group_economy_users WHERE tenant_id = ? AND group_jid = ?
       ORDER BY total DESC LIMIT ?`,
      [tenantId, groupJid, limit]
    );
  }

  public async listRecentOtherMembers(
    tenantId: string,
    groupJid: string,
    senderJid: string,
    limit: number,
    tx?: UnitOfWorkClient
  ): Promise<Array<{ member_jid: string }>> {
    return await this.findAll<{ member_jid: string }>(
      `SELECT member_jid FROM group_economy_users
       WHERE tenant_id = ? AND group_jid = ? AND member_jid != ?
       ORDER BY updated_at DESC LIMIT ?`,
      [tenantId, groupJid, senderJid, limit],
      tx
    );
  }

  public async recordArenaWin(
    tenantId: string,
    groupJid: string,
    winnerJid: string,
    tx?: UnitOfWorkClient
  ): Promise<void> {
    await this.run(
      `UPDATE group_economy_users SET elo = elo + 15, wins = wins + 1 WHERE tenant_id = ? AND group_jid = ? AND member_jid = ?`,
      [tenantId, groupJid, winnerJid],
      tx
    );
  }

  public async recordArenaLoss(
    tenantId: string,
    groupJid: string,
    loserJid: string,
    tx?: UnitOfWorkClient
  ): Promise<void> {
    await this.run(
      `UPDATE group_economy_users
       SET elo = CASE WHEN elo - 10 < 100 THEN 100 ELSE elo - 10 END,
           losses = losses + 1
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ?`,
      [tenantId, groupJid, loserJid],
      tx
    );
  }

  public async getLatestRobberDescription(
    tenantId: string,
    groupJid: string,
    memberJid: string
  ): Promise<string | null> {
    const row = await this.findOne<{ description: string | null }>(
      `SELECT description FROM group_economy_ledger
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? AND tx_type = 'robbed'
       ORDER BY created_at DESC LIMIT 1`,
      [tenantId, groupJid, memberJid]
    );
    return row?.description || null;
  }

  public async listTodayLedgerTypes(
    tenantId: string,
    groupJid: string,
    memberJid: string
  ): Promise<Array<{ tx_type: string }>> {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const todayStart = `${todayPrefix} 00:00:00`;
    return await this.findAll<{ tx_type: string }>(
      `SELECT tx_type FROM group_economy_ledger
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? AND created_at >= ?`,
      [tenantId, groupJid, memberJid, todayStart]
    );
  }

  // === Vault, Jackpot & Lottery ===
  public async ensureVault(
    tenantId: string,
    groupJid: string,
    initialJackpot = 100,
    tx?: UnitOfWorkClient
  ): Promise<void> {
    await this.run(
      `${this.insertIgnore('group_economy_vault')} (id, tenant_id, group_jid, vault_balance, jackpot_balance, lottery_pot, lottery_tickets_json)
       VALUES (?, ?, ?, 0, ?, 0, '[]')`,
      [uuidv4(), tenantId, groupJid, initialJackpot],
      tx
    );
  }

  public async getVault(
    tenantId: string,
    groupJid: string,
    tx?: UnitOfWorkClient
  ): Promise<EconomyVaultRow | null> {
    return await this.findOne<EconomyVaultRow>(
      `SELECT vault_balance, jackpot_balance, lottery_pot, lottery_tickets_json
       FROM group_economy_vault WHERE tenant_id = ? AND group_jid = ? LIMIT 1`,
      [tenantId, groupJid],
      tx
    );
  }

  public async addVaultBalance(
    tenantId: string,
    groupJid: string,
    delta: number,
    tx?: UnitOfWorkClient
  ): Promise<void> {
    await this.run(
      `UPDATE group_economy_vault SET vault_balance = vault_balance + ? WHERE tenant_id = ? AND group_jid = ?`,
      [delta, tenantId, groupJid],
      tx
    );
  }

  public async setVaultBalance(
    tenantId: string,
    groupJid: string,
    balance: number,
    tx?: UnitOfWorkClient
  ): Promise<void> {
    await this.run(
      `UPDATE group_economy_vault SET vault_balance = ? WHERE tenant_id = ? AND group_jid = ?`,
      [Math.max(0, balance), tenantId, groupJid],
      tx
    );
  }

  public async addJackpotAndRead(
    tenantId: string,
    groupJid: string,
    bet: number,
    tx?: UnitOfWorkClient
  ): Promise<number> {
    await this.ensureVault(tenantId, groupJid, Math.max(100, bet), tx);
    await this.run(
      `UPDATE group_economy_vault SET jackpot_balance = jackpot_balance + ? WHERE tenant_id = ? AND group_jid = ?`,
      [bet, tenantId, groupJid],
      tx
    );
    const v = await this.getVault(tenantId, groupJid, tx);
    return Number(v?.jackpot_balance || bet * 5);
  }

  public async resetJackpot(tenantId: string, groupJid: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(
      `UPDATE group_economy_vault SET jackpot_balance = 100 WHERE tenant_id = ? AND group_jid = ?`,
      [tenantId, groupJid],
      tx
    );
  }

  public async updateLottery(
    tenantId: string,
    groupJid: string,
    nextPot: number,
    ticketsJson: string,
    tx?: UnitOfWorkClient
  ): Promise<void> {
    await this.run(
      `UPDATE group_economy_vault SET lottery_pot = ?, lottery_tickets_json = ? WHERE tenant_id = ? AND group_jid = ?`,
      [nextPot, ticketsJson, tenantId, groupJid],
      tx
    );
  }

  public async resetLottery(tenantId: string, groupJid: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(
      `UPDATE group_economy_vault SET lottery_pot = 0, lottery_tickets_json = '[]' WHERE tenant_id = ? AND group_jid = ?`,
      [tenantId, groupJid],
      tx
    );
  }

  // === Loans ===
  public async findActiveLoan(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    tx?: UnitOfWorkClient
  ): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT * FROM group_economy_loans WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? AND status = 'active' LIMIT 1`,
      [tenantId, groupJid, memberJid],
      tx
    );
  }

  public async markLoanPaid(loanId: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(`UPDATE group_economy_loans SET status = 'paid' WHERE id = ?`, [loanId], tx);
  }

  public async createLoan(
    params: {
      tenantId: string;
      groupJid: string;
      memberJid: string;
      principal: number;
      totalDue: number;
      dueDays?: number;
    },
    tx?: UnitOfWorkClient
  ): Promise<void> {
    await this.run(
      `INSERT INTO group_economy_loans (id, tenant_id, group_jid, member_jid, principal, total_due, due_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`,
      [
        uuidv4(),
        params.tenantId,
        params.groupJid,
        params.memberJid,
        params.principal,
        params.totalDue,
        this.addDaysUtc(params.dueDays ?? 7),
      ],
      tx
    );
  }

  // === Investments ===
  public async findInvestment(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    tx?: UnitOfWorkClient
  ): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT * FROM group_economy_investments WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, groupJid, memberJid],
      tx
    );
  }

  public async deleteInvestment(investmentId: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(`DELETE FROM group_economy_investments WHERE id = ?`, [investmentId], tx);
  }

  public async depositInvestment(
    params: { tenantId: string; groupJid: string; memberJid: string; amount: number },
    tx?: UnitOfWorkClient
  ): Promise<void> {
    const existing = await this.findInvestment(params.tenantId, params.groupJid, params.memberJid, tx);
    const now = this.nowUtc();
    if (existing) {
      await this.run(
        `UPDATE group_economy_investments SET amount = amount + ?, last_yield_at = ? WHERE id = ?`,
        [params.amount, now, existing.id],
        tx
      );
    } else {
      await this.run(
        `INSERT INTO group_economy_investments (id, tenant_id, group_jid, member_jid, amount, invested_at, last_yield_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [uuidv4(), params.tenantId, params.groupJid, params.memberJid, params.amount, now, now],
        tx
      );
    }
  }

  // === Inventory, Craft & P2P Market ===
  public async addInventoryItem(
    params: {
      tenantId: string;
      groupJid: string;
      memberJid: string;
      itemId: string;
      itemName: string;
      category?: string;
      quantity?: number;
    },
    tx?: UnitOfWorkClient
  ): Promise<void> {
    const qty = Math.max(1, params.quantity ?? 1);
    const res = await this.run(
      `UPDATE group_economy_inventory SET quantity = quantity + ?
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? AND item_id = ?`,
      [qty, params.tenantId, params.groupJid, params.memberJid, params.itemId],
      tx
    );
    if (!res.affectedRows) {
      await this.run(
        `INSERT INTO group_economy_inventory (id, tenant_id, group_jid, member_jid, item_id, item_name, category, quantity)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          uuidv4(),
          params.tenantId,
          params.groupJid,
          params.memberJid,
          params.itemId,
          params.itemName,
          params.category || 'misc',
          qty,
        ],
        tx
      );
    }
  }

  public async findInventoryItemByKeyOrName(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    itemQuery: string,
    tx?: UnitOfWorkClient
  ): Promise<any | null> {
    const norm = itemQuery.toLowerCase().trim();
    return await this.findOne<any>(
      `SELECT * FROM group_economy_inventory
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? AND quantity > 0
         AND (LOWER(item_id) = ? OR LOWER(item_name) = ?)
       LIMIT 1`,
      [tenantId, groupJid, memberJid, norm, norm],
      tx
    );
  }

  public async listInventory(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    tx?: UnitOfWorkClient
  ): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT * FROM group_economy_inventory
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? AND quantity > 0
       ORDER BY item_name ASC`,
      [tenantId, groupJid, memberJid],
      tx
    );
  }

  public async decrementInventoryItem(inventoryId: string, currentQty: number, tx?: UnitOfWorkClient): Promise<void> {
    if (currentQty <= 1) {
      await this.run(`DELETE FROM group_economy_inventory WHERE id = ?`, [inventoryId], tx);
    } else {
      await this.run(`UPDATE group_economy_inventory SET quantity = quantity - 1 WHERE id = ?`, [inventoryId], tx);
    }
  }

  public async createMarketListing(
    params: {
      id: string;
      tenantId: string;
      groupJid: string;
      sellerJid: string;
      itemId: string;
      itemName: string;
      quantity?: number;
      price: number;
    },
    tx?: UnitOfWorkClient
  ): Promise<void> {
    await this.run(
      `INSERT INTO group_economy_market (id, tenant_id, group_jid, seller_jid, item_id, item_name, quantity, price, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
      [
        params.id,
        params.tenantId,
        params.groupJid,
        params.sellerJid,
        params.itemId,
        params.itemName,
        params.quantity ?? 1,
        params.price,
      ],
      tx
    );
  }

  public async findActiveMarketListing(
    tenantId: string,
    groupJid: string,
    listingId: string,
    tx?: UnitOfWorkClient
  ): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT * FROM group_economy_market
       WHERE tenant_id = ? AND group_jid = ? AND id = ? AND status = 'active' LIMIT 1`,
      [tenantId, groupJid, listingId],
      tx
    );
  }

  public async markMarketListingSold(listingId: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(`UPDATE group_economy_market SET status = 'sold' WHERE id = ?`, [listingId], tx);
  }

  public async listActiveMarketListings(tenantId: string, groupJid: string, limit = 10): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, item_name, price, seller_jid, item_id, quantity
       FROM group_economy_market
       WHERE tenant_id = ? AND group_jid = ? AND status = 'active'
       ORDER BY created_at DESC LIMIT ?`,
      [tenantId, groupJid, limit]
    );
  }

  // === Farm Plots ===
  public async findFarmPlot(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    tx?: UnitOfWorkClient
  ): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT id, crop_id, planted_at, ready_at FROM group_farm_plots
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, groupJid, memberJid],
      tx
    );
  }

  public async createFarmPlot(
    params: { tenantId: string; groupJid: string; memberJid: string; cropId: string; growMinutes: number },
    tx?: UnitOfWorkClient
  ): Promise<void> {
    await this.run(
      `INSERT INTO group_farm_plots (id, tenant_id, group_jid, member_jid, plot_index, crop_id, planted_at, ready_at)
       VALUES (?, ?, ?, ?, 0, ?, ?, ?)`,
      [
        uuidv4(),
        params.tenantId,
        params.groupJid,
        params.memberJid,
        params.cropId,
        this.nowUtc(),
        this.addMinutesUtc(params.growMinutes),
      ],
      tx
    );
  }

  public async deleteFarmPlot(plotId: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(`DELETE FROM group_farm_plots WHERE id = ?`, [plotId], tx);
  }

  // === RPG Profiles ===
  public async findRpgProfile(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    tx?: UnitOfWorkClient
  ): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT * FROM group_rpg_profiles WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, groupJid, memberJid],
      tx
    );
  }

  public async createRpgProfile(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    tx?: UnitOfWorkClient
  ): Promise<any> {
    const id = uuidv4();
    await this.run(
      `INSERT INTO group_rpg_profiles (id, tenant_id, group_jid, member_jid, hero_class, hp, max_hp, atk, def_stat, dungeon_floor)
       VALUES (?, ?, ?, ?, 'Guerreiro', 100, 100, 18, 10, 1)`,
      [id, tenantId, groupJid, memberJid],
      tx
    );
    return {
      id,
      hero_class: 'Guerreiro',
      hp: 100,
      max_hp: 100,
      atk: 18,
      def_stat: 10,
      dungeon_floor: 1,
      pet_name: null,
      pet_level: 1,
    };
  }

  public async addRpgAtkBonus(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    atkBonus: number,
    tx?: UnitOfWorkClient
  ): Promise<void> {
    await this.run(
      `UPDATE group_rpg_profiles SET atk = atk + ? WHERE tenant_id = ? AND group_jid = ? AND member_jid = ?`,
      [atkBonus, tenantId, groupJid, memberJid],
      tx
    );
  }

  public async advanceRpgDungeon(
    profileId: string,
    atkBonus: number,
    maxHpBonus: number,
    defBonus = 0,
    tx?: UnitOfWorkClient
  ): Promise<void> {
    await this.run(
      `UPDATE group_rpg_profiles
       SET dungeon_floor = dungeon_floor + 1, atk = atk + ?, def_stat = def_stat + ?, max_hp = max_hp + ?
       WHERE id = ?`,
      [atkBonus, defBonus, maxHpBonus, profileId],
      tx
    );
  }

  public async updateRpgClassStats(
    profileId: string,
    heroClass: string,
    atk: number,
    defStat: number,
    maxHp: number,
    tx?: UnitOfWorkClient
  ): Promise<void> {
    await this.run(
      `UPDATE group_rpg_profiles SET hero_class = ?, atk = ?, def_stat = ?, max_hp = ? WHERE id = ?`,
      [heroClass, atk, defStat, maxHp, profileId],
      tx
    );
  }

  public async adoptPet(profileId: string, name: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(
      `UPDATE group_rpg_profiles SET pet_name = ?, pet_level = 1 WHERE id = ?`,
      [name, profileId],
      tx
    );
  }

  public async levelUpPet(profileId: string, nextLevel: number, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(
      `UPDATE group_rpg_profiles SET pet_level = ?, atk = atk + 2 WHERE id = ?`,
      [nextLevel, profileId],
      tx
    );
  }

  public static utcNowString(): string {
    return toSqlUtcDate(new Date());
  }
}

export const economyRepository = new EconomyRepository();
