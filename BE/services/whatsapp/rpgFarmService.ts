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

  public async getRpgOverview(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    classChoiceRaw: string,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    if (!cfg.modules.rpg) return '❌ Módulo RPG desativado neste grupo.';
    const hero = await this.getOrCreateRpg(tenantId, groupJid, memberJid);
    const classesMap: Record<string, { label: string; atk: number; def: number; hp: number }> = {
      guerreiro: { label: 'Guerreiro', atk: 20, def: 14, hp: 120 },
      mago: { label: 'Mago Arcano', atk: 28, def: 8, hp: 95 },
      arqueiro: { label: 'Arqueiro Real', atk: 24, def: 10, hp: 105 },
      paladino: { label: 'Paladino Sagrado', atk: 18, def: 18, hp: 135 },
      assassino: { label: 'Assassino das Sombras', atk: 30, def: 7, hp: 90 },
    };
    const choice = classChoiceRaw.toLowerCase().trim();
    if (choice && classesMap[choice]) {
      const c = classesMap[choice];
      await exec(
        `UPDATE group_rpg_profiles SET hero_class = ?, atk = GREATEST(atk, ?), def_stat = GREATEST(def_stat, ?), max_hp = GREATEST(max_hp, ?) WHERE id = ?`,
        [c.label, c.atk, c.def, c.hp, hero.id]
      );
      return `⚔️ *CLASSE ATUALIZADA!*\nAgora você é um *${c.label}* (ATK: ${c.atk} | DEF: ${c.def} | HP: ${c.hp})!`;
    }

    return (
      `⚔️ *FICHA RPG DO HERÓI*\n` +
      `• Classe: *${hero.hero_class}*\n` +
      `• Vida (HP): *${hero.hp}/${hero.max_hp}*\n` +
      `• Ataque / Defesa: *${hero.atk} ATK / ${hero.def_stat} DEF*\n` +
      `• Andar da Dungeon / Torre: *#${hero.dungeon_floor}*\n` +
      `• Mascote (Pet): *${hero.pet_name ? `${hero.pet_name} (Nv.${hero.pet_level})` : 'Nenhum (!pet adotar Nome)'}*\n\n` +
      `Trocar classe: \`!rpg guerreiro|mago|arqueiro|paladino|assassino\`\n` +
      `Ações: \`!dungeon\`, \`!torre\`, \`!boss\`, \`!arena @membro\`, \`!pet\`, \`!craft\``
    );
  }

  public async handlePet(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    action: string,
    petNameRaw: string,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    if (!cfg.modules.rpg) return '❌ Módulo RPG/Pet desativado.';
    const hero = await this.getOrCreateRpg(tenantId, groupJid, memberJid);
    const act = action.toLowerCase().trim();

    if (act === 'adotar' || (!hero.pet_name && act)) {
      const name = (act === 'adotar' ? petNameRaw : `${action} ${petNameRaw}`).trim().slice(0, 40) || 'Lobo Guardião';
      await exec(`UPDATE group_rpg_profiles SET pet_name = ?, pet_level = 1 WHERE id = ?`, [name, hero.id]);
      return `🐾 *MASCOTE ADOTADO!*\nSeu pet *${name}* (Nv. 1) agora acompanha você nas batalhas!`;
    }

    if (act === 'treinar' || act === 'alimentar') {
      if (!hero.pet_name) return '🐾 Adote um pet primeiro com `!pet adotar <nome>`.';
      const cost = 60;
      const user = await economyService.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
      if (user.wallet < cost) return `❌ Custa *${cost} ${cfg.currencyEmoji}* para ${act} seu pet.`;
      await economyService.addWallet(tenantId, groupJid, memberJid, -cost, 'pet_train', `Treino pet ${hero.pet_name}`, cfg);
      const nextLvl = Number(hero.pet_level || 1) + 1;
      await exec(`UPDATE group_rpg_profiles SET pet_level = ?, atk = atk + 2 WHERE id = ?`, [nextLvl, hero.id]);
      return `🐾 *${hero.pet_name}* subiu para o *Nível ${nextLvl}* (+2 ATK para você)!`;
    }

    return hero.pet_name
      ? `🐾 *SEU MASCOTE: ${hero.pet_name} (Nv. ${hero.pet_level})*\nUse \`!pet treinar\` ou \`!pet alimentar\` (60 ${cfg.currencyEmoji}).`
      : `🐾 Você ainda não tem mascote! Use \`!pet adotar <nome>\`.`;
  }

  public async climbTower(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    if (!cfg.modules.rpg) return '❌ Torre Infinita desativada.';
    const en = await economyService.consumeEnergy(tenantId, groupJid, memberJid, 15, cfg);
    if (!en.ok) return `⚡ Energia insuficiente (${en.energy}/15).`;
    const hero = await this.getOrCreateRpg(tenantId, groupJid, memberJid);
    const floor = Number(hero.dungeon_floor || 1);
    const reward = 55 + floor * 30;
    await exec(`UPDATE group_rpg_profiles SET dungeon_floor = dungeon_floor + 1, atk = atk + 3, def_stat = def_stat + 2 WHERE id = ?`, [
      hero.id,
    ]);
    const res = await economyService.addWallet(tenantId, groupJid, memberJid, reward, 'tower', `Torre Infinita #${floor}`, cfg);
    return `🗼 *TORRE INFINITA — ANDAR ${floor} SUPERADO!*\nSubiu para o andar *#${floor + 1}* (+3 ATK, +2 DEF) e ganhou *+${reward} ${cfg.currencyEmoji}*!\n💰 Carteira: *${res.newWallet}*`;
  }

  public async fightDailyBoss(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    if (!cfg.modules.rpg) return '❌ Raid de Chefe desativada.';
    const en = await economyService.consumeEnergy(tenantId, groupJid, memberJid, 25, cfg);
    if (!en.ok) return `⚡ Energia insuficiente (${en.energy}/25).`;
    const hero = await this.getOrCreateRpg(tenantId, groupJid, memberJid);
    const dmg = Number(hero.atk) * 8 + Number(hero.pet_level || 1) * 20 + Math.floor(Math.random() * 120);
    const reward = Math.max(80, Math.round(dmg * 0.6));
    const res = await economyService.addWallet(tenantId, groupJid, memberJid, reward, 'boss_raid', `Dano no Chefe: ${dmg}`, cfg);
    return `🐉 *RAID CONTRA O CHEFE DO GRUPO!*\n💥 Seu golpe causou *${dmg} de dano*!\n🎁 Recompensa de bravura: *+${reward} ${cfg.currencyEmoji}*!\n💰 Carteira: *${res.newWallet}*`;
  }
}

export const rpgFarmService = new RpgFarmService();
