import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../../BD/connection.js';
import type { GroupConfig } from '../../types/index.js';
import { economyService } from './economyService.js';

const CROPS: Record<string, { name: string; emoji: string; seedPrice: number; sellPrice: number; minutes: number }> = {
  trigo: { name: 'Trigo', emoji: '🌾', seedPrice: 15, sellPrice: 40, minutes: 5 },
  milho: { name: 'Milho', emoji: '🌽', seedPrice: 30, sellPrice: 80, minutes: 10 },
  morango: { name: 'Morango', emoji: '🍓', seedPrice: 60, sellPrice: 165, minutes: 20 },
  abobora: { name: 'Abóbora', emoji: '🎃', seedPrice: 100, sellPrice: 280, minutes: 30 },
};

const FISHES = [
  { name: 'Sardinha', emoji: '🐟', value: 25, weight: 45 },
  { name: 'Salmão', emoji: '🐠', value: 60, weight: 30 },
  { name: 'Baiacu', emoji: '🐡', value: 110, weight: 15 },
  { name: 'Tubarão', emoji: '🦈', value: 250, weight: 8 },
  { name: 'Baleia Dourada', emoji: '🐳', value: 600, weight: 2 },
];

class RpgFarmService {
  // === MINERAÇÃO ===
  public async mine(tenantId: string, groupJid: string, memberJid: string, cfg: GroupConfig['economy']): Promise<string> {
    if (!cfg.modules.mining) return '❌ Mineração desativada neste grupo.';
    const user = await economyService.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
    if (user.last_mine_at && Date.now() - new Date(user.last_mine_at).getTime() < 5 * 60_000) {
      return '⏳ Aguarde 5 minutos para minerar novamente.';
    }
    const en = await economyService.consumeEnergy(tenantId, groupJid, memberJid, 10, cfg);
    if (!en.ok) return `⚡ Energia insuficiente (${en.energy}/10).`;

    await exec(`UPDATE group_economy_users SET last_mine_at = NOW() WHERE id = ?`, [user.id]);
    if (Math.random() < 0.2) {
      return `⛏️ *MINERAÇÃO*\nVocê cavou fundo, mas só encontrou pedras desta vez!`;
    }
    const gold = Math.floor(15 + Math.random() * 85);
    const res = await economyService.addWallet(tenantId, groupJid, memberJid, gold, 'mine', 'Mineração', cfg);
    return `⛏️ *MINERAÇÃO BEM-SUCEDIDA!*\nVocê encontrou minérios e ganhou *+${gold} ${cfg.currencyEmoji}*!\n💰 Carteira: *${res.newWallet}*`;
  }

  // === PESCARIA ===
  public async fish(tenantId: string, groupJid: string, memberJid: string, cfg: GroupConfig['economy']): Promise<string> {
    if (!cfg.modules.fishing) return '❌ Pescaria desativada neste grupo.';
    const user = await economyService.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
    if (user.last_fish_at && Date.now() - new Date(user.last_fish_at).getTime() < 5 * 60_000) {
      return '⏳ Aguarde 5 minutos para pescar novamente.';
    }
    const en = await economyService.consumeEnergy(tenantId, groupJid, memberJid, 10, cfg);
    if (!en.ok) return `⚡ Energia insuficiente (${en.energy}/10).`;

    await exec(`UPDATE group_economy_users SET last_fish_at = NOW() WHERE id = ?`, [user.id]);
    const roll = Math.random() * 100;
    let acc = 0;
    let caught = FISHES[0];
    for (const f of FISHES) {
      acc += f.weight;
      if (roll <= acc) {
        caught = f;
        break;
      }
    }
    const res = await economyService.addWallet(tenantId, groupJid, memberJid, caught.value, 'fish', `Pesca: ${caught.name}`, cfg);
    return `🎣 *PESCARIA!*\nVocê pescou ${caught.emoji} *${caught.name}* e vendeu por *+${caught.value} ${cfg.currencyEmoji}*!\n💰 Carteira: *${res.newWallet}*`;
  }

  // === COLHEITA FELIZ (FAZENDA) ===
  public async plantCrop(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    cropKeyRaw: string,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    if (!cfg.modules.farm) return '❌ Fazenda desativada neste grupo.';
    const key = cropKeyRaw.toLowerCase().trim();
    const crop = CROPS[key];
    if (!crop) {
      const list = Object.entries(CROPS)
        .map(([k, v]) => `• \`!plantar ${k}\` (${v.emoji} ${v.seedPrice} ${cfg.currencyEmoji} → rende ${v.sellPrice} em ${v.minutes}m)`)
        .join('\n');
      return `🌾 *FAZENDA — SEMENTES DISPONÍVEIS:*\n${list}`;
    }

    const existing = await query<any>(
      `SELECT id FROM group_farm_plots WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, groupJid, memberJid]
    );
    if (existing.length) return '🌱 Você já tem uma plantação em andamento! Use `!colher` ou `!fazenda`.';

    const user = await economyService.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
    if (user.wallet < crop.seedPrice) return `❌ Semente de ${crop.name} custa *${crop.seedPrice} ${cfg.currencyEmoji}*.`;

    await economyService.addWallet(tenantId, groupJid, memberJid, -crop.seedPrice, 'farm_seed', `Semente ${crop.name}`, cfg);
    await exec(
      `INSERT INTO group_farm_plots (id, tenant_id, group_jid, member_jid, plot_index, crop_id, planted_at, ready_at)
       VALUES (?, ?, ?, ?, 0, ?, NOW(), DATE_ADD(NOW(), INTERVAL ? MINUTE))`,
      [uuidv4(), tenantId, groupJid, memberJid, key, crop.minutes]
    );
    return `${crop.emoji} Você plantou *${crop.name}*! Estará pronto para \`!colher\` em *${crop.minutes} minutos*.`;
  }

  public async harvestCrop(tenantId: string, groupJid: string, memberJid: string, cfg: GroupConfig['economy']): Promise<string> {
    if (!cfg.modules.farm) return '❌ Fazenda desativada neste grupo.';
    const rows = await query<any>(
      `SELECT id, crop_id, ready_at FROM group_farm_plots WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, groupJid, memberJid]
    );
    if (!rows.length) return '🌱 Você não tem nada plantado! Use `!plantar` para começar.';
    const plot = rows[0];
    const crop = CROPS[plot.crop_id] || CROPS.trigo;
    const readyMs = new Date(plot.ready_at).getTime();
    if (Date.now() < readyMs) {
      const minsLeft = Math.ceil((readyMs - Date.now()) / 60_000);
      return `⏳ Sua plantação de ${crop.emoji} *${crop.name}* ainda está crescendo! Faltam *${minsLeft} min*.`;
    }
    await exec(`DELETE FROM group_farm_plots WHERE id = ?`, [plot.id]);
    const res = await economyService.addWallet(tenantId, groupJid, memberJid, crop.sellPrice, 'farm_harvest', `Colheita ${crop.name}`, cfg);
    return `🌾 *COLHEITA REALIZADA!*\nVocê colheu ${crop.emoji} *${crop.name}* e ganhou *+${crop.sellPrice} ${cfg.currencyEmoji}*!\n💰 Carteira: *${res.newWallet}*`;
  }

  public async getFarmStatus(tenantId: string, groupJid: string, memberJid: string, cfg: GroupConfig['economy']): Promise<string> {
    if (!cfg.modules.farm) return '[FAZENDA] Fazenda desativada neste grupo.';
    const rows = await query<any>(
      `SELECT crop_id, ready_at FROM group_farm_plots WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, groupJid, memberJid]
    );
    const catalog = Object.entries(CROPS)
      .map(([k, v]) => `• \`!plantar ${k}\` (${v.seedPrice} -> ${v.sellPrice} em ${v.minutes}m)`)
      .join('\n');
    if (!rows.length) {
      return `[FAZENDA] *SUA FAZENDA*\nStatus: Terreno livre para plantio.\n\n*Sementes disponíveis:*\n${catalog}`;
    }
    const plot = rows[0];
    const crop = CROPS[plot.crop_id] || CROPS.trigo;
    const readyMs = new Date(plot.ready_at).getTime();
    const minsLeft = Math.max(0, Math.ceil((readyMs - Date.now()) / 60_000));
    const statusLine = minsLeft === 0 ? 'Pronta para colheita! Use `!colher`.' : `Crescendo — faltam *${minsLeft} min* para colher.`;
    return `[FAZENDA] *SUA FAZENDA*\nCultivo atual: *${crop.name}*\nStatus: ${statusLine}\n\n*Catálogo de sementes:*\n${catalog}`;
  }

  // === RPG / DUNGEON / ARENA ===
  public async getOrCreateRpg(tenantId: string, groupJid: string, memberJid: string): Promise<any> {
    const rows = await query<any>(
      `SELECT * FROM group_rpg_profiles WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, groupJid, memberJid]
    );
    if (rows.length) return rows[0];
    const id = uuidv4();
    await exec(
      `INSERT INTO group_rpg_profiles (id, tenant_id, group_jid, member_jid, hero_class, hp, max_hp, atk, def_stat, dungeon_floor)
       VALUES (?, ?, ?, ?, 'Guerreiro', 100, 100, 18, 10, 1)`,
      [id, tenantId, groupJid, memberJid]
    );
    return { id, hero_class: 'Guerreiro', hp: 100, max_hp: 100, atk: 18, def_stat: 10, dungeon_floor: 1, pet_name: null, pet_level: 1 };
  }

  public async enterDungeon(tenantId: string, groupJid: string, memberJid: string, cfg: GroupConfig['economy']): Promise<string> {
    if (!cfg.modules.dungeon) return '❌ Dungeon desativada neste grupo.';
    const en = await economyService.consumeEnergy(tenantId, groupJid, memberJid, 20, cfg);
    if (!en.ok) return `⚡ Energia insuficiente (${en.energy}/20).`;

    const hero = await this.getOrCreateRpg(tenantId, groupJid, memberJid);
    const floor = Number(hero.dungeon_floor || 1);
    const monsterPower = 12 + floor * 6;
    const heroPower = Number(hero.atk) + Number(hero.def_stat) + Math.floor(Math.random() * 15);

    if (heroPower >= monsterPower) {
      const reward = 40 + floor * 25;
      await exec(
        `UPDATE group_rpg_profiles SET dungeon_floor = dungeon_floor + 1, atk = atk + 2, max_hp = max_hp + 5 WHERE id = ?`,
        [hero.id]
      );
      const res = await economyService.addWallet(tenantId, groupJid, memberJid, reward, 'dungeon', `Dungeon andar ${floor}`, cfg);
      return `🏰 *DUNGEON — ANDAR ${floor} CONCLUÍDO!*\n⚔️ Você derrotou o guardião!\n🎁 Recompensa: *+${reward} ${cfg.currencyEmoji}* (+2 ATK)\n💰 Carteira: *${res.newWallet}*`;
    }
    return `🏰 *DUNGEON — ANDAR ${floor}*\n💀 O monstro era forte demais! Treine mais ou tente novamente.`;
  }

  public async arenaFight(
    tenantId: string,
    groupJid: string,
    challengerJid: string,
    opponentJid: string,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    if (!cfg.modules.arena) return '❌ Arena PvP desativada neste grupo.';
    if (challengerJid === opponentJid) return '❌ Escolha outro oponente!';
    const h1 = await this.getOrCreateRpg(tenantId, groupJid, challengerJid);
    const h2 = await this.getOrCreateRpg(tenantId, groupJid, opponentJid);

    const p1 = Number(h1.atk) + Number(h1.def_stat) + Math.floor(Math.random() * 25);
    const p2 = Number(h2.atk) + Number(h2.def_stat) + Math.floor(Math.random() * 25);
    const winnerJid = p1 >= p2 ? challengerJid : opponentJid;
    const loserJid = p1 >= p2 ? opponentJid : challengerJid;

    await exec(`UPDATE group_economy_users SET elo = elo + 15, wins = wins + 1 WHERE tenant_id = ? AND group_jid = ? AND member_jid = ?`, [
      tenantId,
      groupJid,
      winnerJid,
    ]);
    await exec(
      `UPDATE group_economy_users SET elo = GREATEST(100, elo - 10), losses = losses + 1 WHERE tenant_id = ? AND group_jid = ? AND member_jid = ?`,
      [tenantId, groupJid, loserJid]
    );
    await economyService.addWallet(tenantId, groupJid, winnerJid, 50, 'arena', 'Vitória na Arena', cfg);

    const wTag = `@${winnerJid.split('@')[0].split(':')[0]}`;
    return `⚔️ *ARENA PvP!*\nPoderes: ${p1} vs ${p2}\n🏆 Vencedor: ${wTag} (+15 ELO, +50 ${cfg.currencyEmoji})!`;
  }
}

export const rpgFarmService = new RpgFarmService();
