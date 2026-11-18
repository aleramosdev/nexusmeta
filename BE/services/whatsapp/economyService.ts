import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../../BD/connection.js';
import type { GroupConfig } from '../../types/index.js';

export const JOB_ROLES = [
  { nome: 'Estagiário', emoji: '📋', diasNecessarios: 0, salario: 50 },
  { nome: 'Assistente', emoji: '📝', diasNecessarios: 3, salario: 80 },
  { nome: 'Júnior', emoji: '💼', diasNecessarios: 7, salario: 120 },
  { nome: 'Pleno', emoji: '👔', diasNecessarios: 15, salario: 180 },
  { nome: 'Sênior', emoji: '🎖️', diasNecessarios: 30, salario: 250 },
  { nome: 'Especialista', emoji: '🏅', diasNecessarios: 50, salario: 350 },
  { nome: 'Gerente', emoji: '📊', diasNecessarios: 75, salario: 500 },
  { nome: 'Diretor', emoji: '🏛️', diasNecessarios: 100, salario: 700 },
  { nome: 'CEO', emoji: '👑', diasNecessarios: 150, salario: 1000 },
];

export interface EconomyUserRow {
  id: string;
  wallet: number;
  bank: number;
  energy: number;
  shield_until: string | null;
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

class EconomyService {
  public async getOrCreateUser(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    memberName?: string,
    maxEnergy = 100
  ): Promise<EconomyUserRow> {
    const rows = await query<any>(
      `SELECT * FROM group_economy_users WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, groupJid, memberJid]
    );
    if (rows.length) {
      return {
        ...rows[0],
        wallet: Number(rows[0].wallet || 0),
        bank: Number(rows[0].bank || 0),
        energy: Number(rows[0].energy ?? maxEnergy),
        job_role_index: Number(rows[0].job_role_index || 0),
        job_streak: Number(rows[0].job_streak || 0),
        faucet_today: Number(rows[0].faucet_today || 0),
        elo: Number(rows[0].elo || 1000),
        wins: Number(rows[0].wins || 0),
        losses: Number(rows[0].losses || 0),
      };
    }

    const id = uuidv4();
    await exec(
      `INSERT INTO group_economy_users (id, tenant_id, group_jid, member_jid, member_name, wallet, bank, energy)
       VALUES (?, ?, ?, ?, ?, 0, 0, ?)`,
      [id, tenantId, groupJid, memberJid, memberName || null, maxEnergy]
    );
    return {
      id,
      wallet: 0,
      bank: 0,
      energy: maxEnergy,
      shield_until: null,
      job_role_index: 0,
      job_streak: 0,
      last_daily_at: null,
      last_work_at: null,
      last_mine_at: null,
      last_fish_at: null,
      last_rob_at: null,
      faucet_today: 0,
      faucet_date: null,
      elo: 1000,
      wins: 0,
      losses: 0,
    };
  }

  public async addWallet(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    delta: number,
    txType: string,
    description: string,
    cfg?: GroupConfig['economy']
  ): Promise<{ newWallet: number; capped: boolean }> {
    const user = await this.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg?.maxEnergy || 100);
    let actualDelta = delta;
    let capped = false;
    const today = new Date().toISOString().slice(0, 10);

    // Faucet cap anti-inflação para ganhos positivos
    if (delta > 0 && cfg?.faucetDailyCap && cfg.faucetDailyCap > 0 && txType !== 'transfer_in' && txType !== 'bank_withdraw') {
      const usedToday = user.faucet_date === today ? user.faucet_today : 0;
      const remaining = Math.max(0, cfg.faucetDailyCap - usedToday);
      if (actualDelta > remaining) {
        actualDelta = remaining;
        capped = true;
      }
      await exec(
        `UPDATE group_economy_users SET faucet_today = ?, faucet_date = ? WHERE id = ?`,
        [usedToday + actualDelta, today, user.id]
      );
    }

    const nextWallet = Math.max(0, user.wallet + actualDelta);
    await exec(`UPDATE group_economy_users SET wallet = ? WHERE id = ?`, [nextWallet, user.id]);
    await exec(
      `INSERT INTO group_economy_ledger (id, tenant_id, group_jid, member_jid, tx_type, amount, description)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [uuidv4(), tenantId, groupJid, memberJid, txType, actualDelta, description]
    );
    return { newWallet: nextWallet, capped };
  }

  public async consumeEnergy(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    cost: number,
    cfg: GroupConfig['economy']
  ): Promise<{ ok: boolean; energy: number }> {
    if (!cfg.energyEnabled) return { ok: true, energy: cfg.maxEnergy };
    const user = await this.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
    if (user.energy < cost) return { ok: false, energy: user.energy };
    const next = user.energy - cost;
    await exec(`UPDATE group_economy_users SET energy = ? WHERE id = ?`, [next, user.id]);
    return { ok: true, energy: next };
  }

  public async claimDaily(tenantId: string, groupJid: string, memberJid: string, memberName: string, cfg: GroupConfig['economy']): Promise<string> {
    const user = await this.getOrCreateUser(tenantId, groupJid, memberJid, memberName, cfg.maxEnergy);
    if (user.last_daily_at) {
      const diffMs = Date.now() - new Date(user.last_daily_at).getTime();
      if (diffMs < 24 * 3600_000) {
        const hrs = Math.ceil((24 * 3600_000 - diffMs) / 3600_000);
        return `⏳ Você já resgatou sua diária! Volte em *${hrs}h*.`;
      }
    }
    const reward = Math.max(1, cfg.dailyReward || 100);
    await exec(`UPDATE group_economy_users SET last_daily_at = NOW(), energy = ? WHERE id = ?`, [cfg.maxEnergy || 100, user.id]);
    const res = await this.addWallet(tenantId, groupJid, memberJid, reward, 'daily', 'Recompensa diária', cfg);
    return `${cfg.currencyEmoji} *DIÁRIA RESGATADA!*\n+${reward} ${cfg.currencyName}\n⚡ Energia restaurada!\n💰 Carteira: *${res.newWallet}*`;
  }

  public async work(tenantId: string, groupJid: string, memberJid: string, memberName: string, cfg: GroupConfig['economy']): Promise<string> {
    if (!cfg.modules.jobs) return '❌ O módulo de Trabalho está desativado neste grupo.';
    const user = await this.getOrCreateUser(tenantId, groupJid, memberJid, memberName, cfg.maxEnergy);
    if (user.last_work_at && Date.now() - new Date(user.last_work_at).getTime() < 4 * 3600_000) {
      const mins = Math.ceil((4 * 3600_000 - (Date.now() - new Date(user.last_work_at).getTime())) / 60_000);
      return `⏳ Você descansou recentemente. Trabalhe novamente em *${mins} min*.`;
    }
    const en = await this.consumeEnergy(tenantId, groupJid, memberJid, 15, cfg);
    if (!en.ok) return `⚡ Energia insuficiente (${en.energy}/15). Use \`!daily\` ou compre recarga na \`!loja\`.`;

    const nextStreak = user.job_streak + 1;
    let roleIdx = 0;
    for (let i = 0; i < JOB_ROLES.length; i++) {
      if (nextStreak >= JOB_ROLES[i].diasNecessarios) roleIdx = i;
    }
    const role = JOB_ROLES[roleIdx];
    const bonusPct = Math.min(0.5, nextStreak * 0.05);
    const earned = Math.round(role.salario * (1 + bonusPct));

    await exec(`UPDATE group_economy_users SET job_streak = ?, job_role_index = ?, last_work_at = NOW() WHERE id = ?`, [
      nextStreak,
      roleIdx,
      user.id,
    ]);
    const res = await this.addWallet(tenantId, groupJid, memberJid, earned, 'work', `Trabalho (${role.nome})`, cfg);
    return `💼 *TRABALHO CONCLUÍDO!*\nCargo: ${role.emoji} *${role.nome}* (Streak: ${nextStreak})\nGanho: *+${earned} ${cfg.currencyEmoji}*\n💰 Carteira: *${res.newWallet}*`;
  }

  public async depositBank(tenantId: string, groupJid: string, memberJid: string, amountRaw: string, cfg: GroupConfig['economy']): Promise<string> {
    if (!cfg.modules.bank) return '❌ Banco desativado neste grupo.';
    const user = await this.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
    const amount = amountRaw.toLowerCase() === 'tudo' ? user.wallet : parseInt(amountRaw, 10);
    if (!amount || amount <= 0 || amount > user.wallet) return `❌ Valor inválido. Sua carteira tem *${user.wallet}* ${cfg.currencyEmoji}.`;
    await exec(`UPDATE group_economy_users SET wallet = wallet - ?, bank = bank + ? WHERE id = ?`, [amount, amount, user.id]);
    return `🏦 Depositado *${amount} ${cfg.currencyEmoji}* no banco!\n💰 Carteira: ${user.wallet - amount} | 🏦 Banco: ${user.bank + amount}`;
  }

  public async withdrawBank(tenantId: string, groupJid: string, memberJid: string, amountRaw: string, cfg: GroupConfig['economy']): Promise<string> {
    if (!cfg.modules.bank) return '❌ Banco desativado neste grupo.';
    const user = await this.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
    const amount = amountRaw.toLowerCase() === 'tudo' ? user.bank : parseInt(amountRaw, 10);
    if (!amount || amount <= 0 || amount > user.bank) return `❌ Valor inválido. Seu banco tem *${user.bank}* ${cfg.currencyEmoji}.`;
    await exec(`UPDATE group_economy_users SET bank = bank - ?, wallet = wallet + ? WHERE id = ?`, [amount, amount, user.id]);
    return `🏦 Sacado *${amount} ${cfg.currencyEmoji}* do banco!\n💰 Carteira: ${user.wallet + amount} | 🏦 Banco: ${user.bank - amount}`;
  }

  public async transfer(
    tenantId: string,
    groupJid: string,
    fromJid: string,
    toJid: string,
    amount: number,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    if (fromJid === toJid) return '❌ Não é possível transferir para si mesmo.';
    const sender = await this.getOrCreateUser(tenantId, groupJid, fromJid, undefined, cfg.maxEnergy);
    if (!amount || amount <= 0 || amount > sender.wallet) return `❌ Saldo insuficiente na carteira (*${sender.wallet}* ${cfg.currencyEmoji}).`;
    await this.addWallet(tenantId, groupJid, fromJid, -amount, 'transfer_out', `Transferência para ${toJid}`, cfg);
    await this.addWallet(tenantId, groupJid, toJid, amount, 'transfer_in', `Transferência de ${fromJid}`, cfg);
    return `💸 Transferência de *${amount} ${cfg.currencyEmoji}* realizada com sucesso!`;
  }

  public async robUser(
    tenantId: string,
    groupJid: string,
    thiefJid: string,
    victimJid: string,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    if (!cfg.modules.robbery) return '❌ Sistema de roubo desativado neste grupo.';
    if (thiefJid === victimJid) return '😅 Você não pode roubar a si mesmo.';
    const thief = await this.getOrCreateUser(tenantId, groupJid, thiefJid, undefined, cfg.maxEnergy);
    if (thief.last_rob_at && Date.now() - new Date(thief.last_rob_at).getTime() < 2 * 3600_000) {
      return '⏳ Aguarde 2h entre tentativas de roubo!';
    }
    const victim = await this.getOrCreateUser(tenantId, groupJid, victimJid, undefined, cfg.maxEnergy);
    await exec(`UPDATE group_economy_users SET last_rob_at = NOW() WHERE id = ?`, [thief.id]);

    if (victim.shield_until && new Date(victim.shield_until).getTime() > Date.now()) {
      const fine = Math.min(thief.wallet, 50);
      if (fine > 0) await this.addWallet(tenantId, groupJid, thiefJid, -fine, 'rob_fail', 'Multa por escudo', cfg);
      return `🛡️ O alvo está com *Escudo Protetor* ativo! Você falhou e perdeu *${fine} ${cfg.currencyEmoji}*!`;
    }

    if (victim.wallet < 20) return '🤷 O alvo quase não tem dinheiro na carteira.';
    const success = Math.random() < 0.4;
    if (success) {
      const stolen = Math.min(cfg.maxRobbery || 500, Math.max(10, Math.floor(victim.wallet * (0.15 + Math.random() * 0.25))));
      await this.addWallet(tenantId, groupJid, victimJid, -stolen, 'robbed', `Roubado por ${thiefJid}`, cfg);
      await this.addWallet(tenantId, groupJid, thiefJid, stolen, 'rob_win', `Roubo contra ${victimJid}`, cfg);
      return `🥷 *ROUBO BEM-SUCEDIDO!* Você levou *${stolen} ${cfg.currencyEmoji}*!`;
    }
    const penalty = Math.min(thief.wallet, 40);
    if (penalty > 0) await this.addWallet(tenantId, groupJid, thiefJid, -penalty, 'rob_fail', 'Roubo falhou', cfg);
    return `🚓 *PEGO NO FLAGRA!* O roubo falhou e você perdeu *${penalty} ${cfg.currencyEmoji}*!`;
  }

  public async buyShopItem(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    itemCode: string,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    const user = await this.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
    const code = itemCode.toLowerCase().trim();
    type ShopCatalogEntry = {
      id: string;
      code: string;
      name: string;
      description: string;
      price: number;
      effect: 'shield' | 'energy' | 'boost_xp' | 'custom_message';
      durationHours: number;
      enabled: boolean;
      customReply: string;
    };
    const builtIns: ShopCatalogEntry[] = [
      {
        id: 'escudo',
        code: 'escudo',
        name: 'Escudo Protetor',
        description: 'protege 24h contra roubos',
        price: 200,
        effect: 'shield',
        durationHours: 24,
        enabled: true,
        customReply: '',
      },
      {
        id: 'energia',
        code: 'energia',
        name: 'Recarga de Energia',
        description: 'restaura sua energia ao máximo',
        price: 100,
        effect: 'energy',
        durationHours: 0,
        enabled: true,
        customReply: '',
      },
      {
        id: 'boostxp',
        code: 'boostxp',
        name: 'Boost 2x XP',
        description: 'dobra seu ganho de XP por 1h',
        price: 500,
        effect: 'boost_xp',
        durationHours: 1,
        enabled: true,
        customReply: '',
      },
    ];

    const customItems = Array.isArray(cfg.customShopItems) ? cfg.customShopItems : [];
    const mergedMap = new Map<string, ShopCatalogEntry>();
    for (const item of builtIns) {
      mergedMap.set(item.code.toLowerCase(), item);
    }
    for (const raw of customItems) {
      const k = String(raw.code || raw.id || '').toLowerCase().trim();
      if (!k) continue;
      mergedMap.set(k, {
        id: raw.id || k,
        code: k,
        name: raw.name || k,
        description: raw.description || 'Item personalizado',
        price: Math.max(0, Number(raw.price || 0)),
        effect: raw.effect || 'custom_message',
        durationHours: Math.max(1, Number(raw.durationHours || 24)),
        enabled: raw.enabled !== false,
        customReply: raw.customReply || '',
      });
    }

    const activeCatalog = Array.from(mergedMap.values()).filter((i) => i.enabled);
    const selected = code ? activeCatalog.find((i) => i.code === code || i.name.toLowerCase() === code) : undefined;

    if (selected) {
      if (user.wallet < selected.price) {
        return `[LOJA] *${selected.name}* custa *${selected.price} ${cfg.currencyEmoji}*.`;
      }
      await this.addWallet(tenantId, groupJid, memberJid, -selected.price, 'shop', `Compra ${selected.name}`, cfg);
      const durHours = Math.max(1, Number(selected.durationHours || 24));
      if (selected.effect === 'shield') {
        await exec(
          `UPDATE group_economy_users SET shield_until = DATE_ADD(NOW(), INTERVAL ? HOUR) WHERE id = ?`,
          [durHours, user.id]
        );
        return selected.customReply || `[OK] *${selected.name}* ativado por ${durHours} horas!`;
      }
      if (selected.effect === 'energy') {
        await exec(`UPDATE group_economy_users SET energy = ? WHERE id = ?`, [cfg.maxEnergy || 100, user.id]);
        return selected.customReply || `[OK] *${selected.name}* concluído — energia em ${cfg.maxEnergy || 100}!`;
      }
      if (selected.effect === 'boost_xp') {
        await exec(
          `UPDATE group_economy_users SET xp_boost_multiplier = 2.00, xp_boost_until = DATE_ADD(NOW(), INTERVAL ? HOUR) WHERE id = ?`,
          [durHours, user.id]
        );
        return selected.customReply || `[OK] *${selected.name}* (2x XP) ativado por ${durHours}h!`;
      }
      const tag = `@${memberJid.split('@')[0].split(':')[0]}`;
      return (selected.customReply || `[OK] ${tag} adquiriu *${selected.name}* na loja por *${selected.price}*!`)
        .replace(/\{mencao\}/gi, tag)
        .replace(/\{item\}/gi, selected.name)
        .replace(/\{preco\}/gi, String(selected.price));
    }

    if (!activeCatalog.length) {
      return '[LOJA] Nenhum item disponível na loja deste grupo no momento.';
    }
    const listLines = activeCatalog.map(
      (i) => `• \`!comprar ${i.code}\` — *${i.price}* (${i.description})`
    );
    return `[LOJA] *LOJA DO GRUPO*\n${listLines.join('\n')}`;
  }

  public async getRichRanking(tenantId: string, groupJid: string, limit = 10): Promise<any[]> {
    return query<any>(
      `SELECT member_jid, member_name, wallet, bank, (wallet + bank) AS total
       FROM group_economy_users WHERE tenant_id = ? AND group_jid = ?
       ORDER BY total DESC LIMIT ?`,
      [tenantId, groupJid, limit]
    );
  }

  // === COFRE COMUNITÁRIO (!cofre) ===
  public async handleVault(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    action: string,
    amountRaw: string,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    if (!cfg.modules.vault) return '❌ O Cofre do Grupo está desativado.';
    await exec(
      `INSERT IGNORE INTO group_economy_vault (id, tenant_id, group_jid, vault_balance, jackpot_balance, lottery_pot)
       VALUES (?, ?, ?, 0, 100, 0)`,
      [uuidv4(), tenantId, groupJid]
    );
    const act = action.toLowerCase().trim();
    if (act === 'doar' || act === 'depositar' || /^\d+$/.test(act)) {
      const val = parseInt(/^\d+$/.test(act) ? act : amountRaw, 10);
      const user = await this.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
      if (!val || val <= 0 || val > user.wallet) {
        return `❌ Informe um valor válido até *${user.wallet} ${cfg.currencyEmoji}*. Ex: \`!cofre doar 100\``;
      }
      await this.addWallet(tenantId, groupJid, memberJid, -val, 'vault_donate', 'Doação ao cofre do grupo', cfg);
      await exec(
        `UPDATE group_economy_vault SET vault_balance = vault_balance + ? WHERE tenant_id = ? AND group_jid = ?`,
        [val, tenantId, groupJid]
      );
      return `🏛️ *COFRE DO GRUPO*\nVocê contribuiu com *${val} ${cfg.currencyEmoji}* para o cofre comunitário!`;
    }

    const rows = await query<any>(
      `SELECT vault_balance, jackpot_balance, lottery_pot FROM group_economy_vault WHERE tenant_id = ? AND group_jid = ? LIMIT 1`,
      [tenantId, groupJid]
    );
    const v = rows[0] || { vault_balance: 0, jackpot_balance: 100, lottery_pot: 0 };
    return (
      `🏛️ *COFRE COMUNITÁRIO DO GRUPO*\n` +
      `• Saldo do Cofre: *${v.vault_balance} ${cfg.currencyEmoji}*\n` +
      `• Pote do Jackpot: *${v.jackpot_balance} ${cfg.currencyEmoji}*\n` +
      `• Pote da Loteria: *${v.lottery_pot} ${cfg.currencyEmoji}*\n\n` +
      `Para contribuir: \`!cofre doar <valor>\``
    );
  }

  // === LOTERIA DO GRUPO (!loteria) ===
  public async handleLottery(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    action: string,
    isAdmin: boolean,
    cfg: GroupConfig['economy']
  ): Promise<{ text: string; winnerJid?: string }> {
    if (!cfg.modules.lottery) return { text: '❌ A Loteria está desativada neste grupo.' };
    await exec(
      `INSERT IGNORE INTO group_economy_vault (id, tenant_id, group_jid, vault_balance, jackpot_balance, lottery_pot, lottery_tickets_json)
       VALUES (?, ?, ?, 0, 100, 0, '[]')`,
      [uuidv4(), tenantId, groupJid]
    );
    const rows = await query<any>(
      `SELECT lottery_pot, lottery_tickets_json FROM group_economy_vault WHERE tenant_id = ? AND group_jid = ? LIMIT 1`,
      [tenantId, groupJid]
    );
    const pot = Number(rows[0]?.lottery_pot || 0);
    let tickets: string[] = [];
    try {
      tickets = JSON.parse(rows[0]?.lottery_tickets_json || '[]');
    } catch {}

    const ticketPrice = Math.max(20, cfg.minBet * 5);
    const act = action.toLowerCase().trim();

    if (act === 'comprar') {
      const user = await this.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
      if (user.wallet < ticketPrice) {
        return { text: `🎫 O bilhete da loteria custa *${ticketPrice} ${cfg.currencyEmoji}*.` };
      }
      await this.addWallet(tenantId, groupJid, memberJid, -ticketPrice, 'lottery_buy', 'Bilhete de loteria', cfg);
      tickets.push(memberJid);
      const nextPot = pot + ticketPrice;
      await exec(
        `UPDATE group_economy_vault SET lottery_pot = ?, lottery_tickets_json = ? WHERE tenant_id = ? AND group_jid = ?`,
        [nextPot, JSON.stringify(tickets), tenantId, groupJid]
      );
      return {
        text: `🎫 *BILHETE COMPRADO!*\nPote atual: *${nextPot} ${cfg.currencyEmoji}* (${tickets.length} bilhete(s)).`,
      };
    }

    if (act === 'sortear') {
      if (!isAdmin) return { text: '🔒 Apenas administradores podem sortear a loteria do grupo.' };
      if (!tickets.length) return { text: '🎫 Nenhum bilhete vendido ainda para sortear.' };
      const winnerJid = tickets[Math.floor(Math.random() * tickets.length)];
      const prize = Math.max(ticketPrice, pot);
      await exec(
        `UPDATE group_economy_vault SET lottery_pot = 0, lottery_tickets_json = '[]' WHERE tenant_id = ? AND group_jid = ?`,
        [tenantId, groupJid]
      );
      await this.addWallet(tenantId, groupJid, winnerJid, prize, 'lottery_win', 'Prêmio da Loteria', cfg);
      const wTag = `@${winnerJid.split('@')[0].split(':')[0]}`;
      return {
        text: `🎉 *SORTEIO DA LOTERIA!*\n🏆 Vencedor(a): ${wTag}\n💰 Prêmio: *+${prize} ${cfg.currencyEmoji}*!`,
        winnerJid,
      };
    }

    return {
      text:
        `🎫 *LOTERIA DO GRUPO*\n` +
        `• Prêmio Acumulado: *${pot} ${cfg.currencyEmoji}*\n` +
        `• Bilhetes vendidos: *${tickets.length}*\n` +
        `• Preço do bilhete: *${ticketPrice} ${cfg.currencyEmoji}*\n\n` +
        `Use \`!loteria comprar\` para concorrer ou \`!loteria sortear\` (Admin).`,
    };
  }

  // === CHUVA DE GOLD (!chuva) ===
  public async rainGold(
    tenantId: string,
    groupJid: string,
    senderJid: string,
    amount: number,
    maxRecipients: number,
    cfg: GroupConfig['economy']
  ): Promise<{ text: string; mentions: string[] }> {
    if (!cfg.modules.rain) return { text: '❌ Chuva de Gold desativada neste grupo.', mentions: [] };
    const sender = await this.getOrCreateUser(tenantId, groupJid, senderJid, undefined, cfg.maxEnergy);
    if (!amount || amount < 20 || amount > sender.wallet) {
      return { text: `🌧️ Uso: \`!chuva <valor>\` (mínimo 20, seu saldo: *${sender.wallet}*).`, mentions: [] };
    }
    const others = await query<any>(
      `SELECT member_jid FROM group_economy_users WHERE tenant_id = ? AND group_jid = ? AND member_jid != ? ORDER BY updated_at DESC LIMIT ?`,
      [tenantId, groupJid, senderJid, Math.max(1, Math.min(10, maxRecipients || 5))]
    );
    if (!others.length) {
      return { text: '🌧️ Ainda não há outros membros com carteira ativa no grupo para receber a chuva!', mentions: [] };
    }
    const share = Math.max(1, Math.floor(amount / others.length));
    const totalSpent = share * others.length;
    await this.addWallet(tenantId, groupJid, senderJid, -totalSpent, 'rain_send', 'Chuva de Gold enviada', cfg);
    const mentions: string[] = [];
    for (const r of others) {
      await this.addWallet(tenantId, groupJid, r.member_jid, share, 'rain_recv', 'Chuva de Gold recebida', cfg);
      mentions.push(r.member_jid);
    }
    const tags = mentions.map((j) => `@${j.split('@')[0].split(':')[0]}`).join(', ');
    return {
      text: `🌧️ *CHUVA DE ${cfg.currencyName.toUpperCase()}!*\nForam distribuídos *${totalSpent} ${cfg.currencyEmoji}* (*+${share}* para cada): ${tags}!`,
      mentions,
    };
  }

  // === CONQUISTAS & MEDALHAS (!conquistas) ===
  public async getAchievements(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    memberName: string,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    if (!cfg.modules.achievements) return '❌ Conquistas desativadas neste grupo.';
    const u = await this.getOrCreateUser(tenantId, groupJid, memberJid, memberName, cfg.maxEnergy);
    const total = u.wallet + u.bank;
    const badges: string[] = [];
    if (total >= 1000) badges.push('🏅 *Poupador Bronze* (1.000+ moedas)');
    if (total >= 10000) badges.push('🥇 *Magnata do Grupo* (10.000+ moedas)');
    if (u.job_streak >= 7) badges.push('💼 *Trabalhador Exemplar* (7+ turnos)');
    if (u.wins >= 3) badges.push('⚔️ *Gladiador da Arena* (3+ vitórias PvP)');
    if (u.elo >= 1100) badges.push('👑 *Lenda ELO* (1100+ ELO)');
    if (!badges.length) {
      badges.push('🌱 *Iniciante*: use `!daily`, `!trabalhar`, `!minerar` e `!arena` para desbloquear medalhas!');
    }
    return `🏅 *CONQUISTAS DE ${memberName.toUpperCase()}*\n\n${badges.join('\n')}`;
  }

  // === EMPRÉSTIMOS (!emprestimo) ===
  public async handleLoan(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    action: string,
    amountRaw: string,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    if (!cfg.modules.loans) return '❌ Empréstimos desativados neste grupo.';
    const active = await query<any>(
      `SELECT * FROM group_economy_loans WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? AND status = 'active' LIMIT 1`,
      [tenantId, groupJid, memberJid]
    );
    const act = action.toLowerCase().trim();

    if (act === 'pagar' || act === 'quitar') {
      if (!active.length) return '✅ Você não possui empréstimos pendentes.';
      const loan = active[0];
      const user = await this.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
      const due = Number(loan.total_due || 0);
      if (user.wallet < due) {
        return `❌ Você precisa de *${due} ${cfg.currencyEmoji}* na carteira para quitar seu empréstimo.`;
      }
      await this.addWallet(tenantId, groupJid, memberJid, -due, 'loan_repay', 'Quitação de empréstimo', cfg);
      await exec(`UPDATE group_economy_loans SET status = 'paid' WHERE id = ?`, [loan.id]);
      return `✅ *EMPRÉSTIMO QUITADO!* Você pagou *${due} ${cfg.currencyEmoji}* e liberou seu crédito.`;
    }

    if (act === 'pedir' || /^\d+$/.test(act)) {
      if (active.length) {
        return `⚠️ Você já tem um empréstimo ativo de *${active[0].total_due} ${cfg.currencyEmoji}*. Use \`!emprestimo pagar\`.`;
      }
      const val = parseInt(/^\d+$/.test(act) ? act : amountRaw, 10);
      if (!val || val < 50 || val > 2000) {
        return `🏦 Solicite entre *50* e *2000 ${cfg.currencyEmoji}*. Ex: \`!emprestimo pedir 500\``;
      }
      const interest = Math.round(val * ((cfg.loanInterestPct || 15) / 100));
      const totalDue = val + interest;
      await exec(
        `INSERT INTO group_economy_loans (id, tenant_id, group_jid, member_jid, principal, total_due, due_at, status)
         VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY), 'active')`,
        [uuidv4(), tenantId, groupJid, memberJid, val, totalDue]
      );
      await this.addWallet(tenantId, groupJid, memberJid, val, 'loan_take', 'Empréstimo bancário', cfg);
      return `🏦 *EMPRÉSTIMO APROVADO!*\nRecebido: *+${val} ${cfg.currencyEmoji}*\nTotal a pagar (${cfg.loanInterestPct || 15}% juros): *${totalDue} ${cfg.currencyEmoji}*\nPara quitar: \`!emprestimo pagar\``;
    }

    if (active.length) {
      return `🏦 *SEU EMPRÉSTIMO ATIVO*\nValor para quitação: *${active[0].total_due} ${cfg.currencyEmoji}*\nUse \`!emprestimo pagar\` para quitar.`;
    }
    return `🏦 *BANCO DE CRÉDITO*\nJuros atuais: *${cfg.loanInterestPct || 15}%*\nUse \`!emprestimo pedir <valor>\` ou \`!emprestimo pagar\`.`;
  }

  // === INVESTIMENTOS (!investir) ===
  public async handleInvestment(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    action: string,
    amountRaw: string,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    if (!cfg.modules.investments) return '❌ Investimentos desativados neste grupo.';
    const rows = await query<any>(
      `SELECT * FROM group_economy_investments WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, groupJid, memberJid]
    );
    const act = action.toLowerCase().trim();

    if (act === 'resgatar' || act === 'sacar') {
      if (!rows.length || Number(rows[0].amount) <= 0) {
        return '📈 Você não possui investimentos ativos para resgatar.';
      }
      const inv = rows[0];
      const baseAmt = Number(inv.amount);
      const hoursElapsed = Math.max(0.2, (Date.now() - new Date(inv.invested_at).getTime()) / 3600_000);
      const ratePct =
        (cfg.investYieldMinPct || 2) +
        Math.random() * Math.max(0, (cfg.investYieldMaxPct || 5) - (cfg.investYieldMinPct || 2));
      const profit = hoursElapsed >= 1 ? Math.max(1, Math.round(baseAmt * (ratePct / 100))) : 0;
      const total = baseAmt + profit;
      await exec(`DELETE FROM group_economy_investments WHERE id = ?`, [inv.id]);
      await this.addWallet(tenantId, groupJid, memberJid, total, 'invest_withdraw', 'Resgate de investimento', cfg);
      return `📈 *INVESTIMENTO RESGATADO!*\nPrincipal: *${baseAmt}* | Rendimento: *+${profit} ${cfg.currencyEmoji}*\nTotal creditado: *${total} ${cfg.currencyEmoji}*`;
    }

    const val = parseInt(/^\d+$/.test(act) ? act : amountRaw, 10);
    if (val && val > 0) {
      const user = await this.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
      if (val > user.wallet) return `❌ Saldo insuficiente na carteira (*${user.wallet}*).`;
      await this.addWallet(tenantId, groupJid, memberJid, -val, 'invest_in', 'Aplicação em investimento', cfg);
      if (rows.length) {
        await exec(
          `UPDATE group_economy_investments SET amount = amount + ?, last_yield_at = NOW() WHERE id = ?`,
          [val, rows[0].id]
        );
      } else {
        await exec(
          `INSERT INTO group_economy_investments (id, tenant_id, group_jid, member_jid, amount, invested_at, last_yield_at)
           VALUES (?, ?, ?, ?, ?, NOW(), NOW())`,
          [uuidv4(), tenantId, groupJid, memberJid, val]
        );
      }
      return `📈 *APLICAÇÃO REALIZADA!*\nVocê investiu *${val} ${cfg.currencyEmoji}* (rendimento estimado: ${cfg.investYieldMinPct}% a ${cfg.investYieldMaxPct}%).\nUse \`!investir resgatar\` para retirar.`;
    }

    const currentAmt = Number(rows[0]?.amount || 0);
    return `📈 *FUNDO DE INVESTIMENTOS*\nAplicado atualmente: *${currentAmt} ${cfg.currencyEmoji}*\nFaixa de rendimento: *${cfg.investYieldMinPct}% a ${cfg.investYieldMaxPct}%*\n\nUse \`!investir <valor>\` ou \`!investir resgatar\`.`;
  }

  // === FORJA & CRAFT (!craft) ===
  public async handleCraft(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    itemKeyRaw: string,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    if (!cfg.modules.craft) return '❌ Forja & Craft desativados neste grupo.';
    const recipes: Record<string, { name: string; cost: number; atkBonus: number }> = {
      espada: { name: 'Espada de Aço', cost: 180, atkBonus: 5 },
      machado: { name: 'Machado Rúnico', cost: 320, atkBonus: 9 },
      armadura: { name: 'Armadura Real', cost: 450, atkBonus: 12 },
      amuleto: { name: 'Amuleto Dourado', cost: 650, atkBonus: 18 },
    };
    const key = itemKeyRaw.toLowerCase().trim();
    const rec = recipes[key];
    if (!rec) {
      const lines = Object.entries(recipes)
        .map(([k, v]) => `• \`!craft ${k}\` — *${v.name}* (${v.cost} ${cfg.currencyEmoji} | +${v.atkBonus} Poder RPG)`)
        .join('\n');
      return `⚒️ *FORJA DO GRUPO*\n${lines}`;
    }
    const user = await this.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
    if (user.wallet < rec.cost) return `❌ Você precisa de *${rec.cost} ${cfg.currencyEmoji}* para forjar *${rec.name}*.`;
    await this.addWallet(tenantId, groupJid, memberJid, -rec.cost, 'craft', `Forjou ${rec.name}`, cfg);
    await exec(
      `INSERT INTO group_economy_inventory (id, tenant_id, group_jid, member_jid, item_id, item_name, category, quantity)
       VALUES (?, ?, ?, ?, ?, ?, 'equip', 1)
       ON DUPLICATE KEY UPDATE quantity = quantity + 1`,
      [uuidv4(), tenantId, groupJid, memberJid, key, rec.name]
    );
    await exec(
      `UPDATE group_rpg_profiles SET atk = atk + ? WHERE tenant_id = ? AND group_jid = ? AND member_jid = ?`,
      [rec.atkBonus, tenantId, groupJid, memberJid]
    ).catch(() => {});
    return `⚒️ *ITEM FORJADO!*\nVocê criou *${rec.name}* (+${rec.atkBonus} Poder RPG)!`;
  }

  // === MERCADO P2P (!mercado) ===
  public async handleMarket(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    action: string,
    arg1: string,
    arg2: string,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    if (!cfg.modules.market) return '❌ Mercado desativado neste grupo.';
    const act = action.toLowerCase().trim();

    if (act === 'anunciar' || act === 'vender') {
      const itemName = (arg1 || '').trim();
      const price = parseInt(arg2 || '0', 10);
      if (!itemName || !price || price <= 0) {
        return '🤝 Uso: `!mercado vender <nome_do_item> <preco>`';
      }
      const id = uuidv4().slice(0, 6).toUpperCase();
      await exec(
        `INSERT INTO group_economy_market (id, tenant_id, group_jid, seller_jid, item_id, item_name, quantity, price, status)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, 'active')`,
        [id, tenantId, groupJid, memberJid, itemName.toLowerCase(), itemName, price]
      );
      return `🤝 *ITEM ANUNCIADO NO MERCADO!*\nCódigo: *#${id}* — *${itemName}* por *${price} ${cfg.currencyEmoji}*\nPara comprar: \`!mercado comprar ${id}\``;
    }

    if (act === 'comprar') {
      const code = (arg1 || '').replace('#', '').trim().toUpperCase();
      const rows = await query<any>(
        `SELECT * FROM group_economy_market WHERE tenant_id = ? AND group_jid = ? AND id = ? AND status = 'active' LIMIT 1`,
        [tenantId, groupJid, code]
      );
      if (!rows.length) return '❌ Anúncio não encontrado ou já vendido.';
      const listing = rows[0];
      if (listing.seller_jid === memberJid) return '😅 Você é o vendedor deste anúncio.';
      const buyer = await this.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
      const price = Number(listing.price || 0);
      if (buyer.wallet < price) return `❌ Saldo insuficiente (*${buyer.wallet}/${price}*).`;
      await exec(`UPDATE group_economy_market SET status = 'sold' WHERE id = ?`, [listing.id]);
      await this.addWallet(tenantId, groupJid, memberJid, -price, 'market_buy', `Comprou ${listing.item_name}`, cfg);
      await this.addWallet(tenantId, groupJid, listing.seller_jid, price, 'market_sell', `Vendeu ${listing.item_name}`, cfg);
      return `🤝 *COMPRA CONCLUÍDA!*\nVocê adquiriu *${listing.item_name}* por *${price} ${cfg.currencyEmoji}*!`;
    }

    const active = await query<any>(
      `SELECT id, item_name, price FROM group_economy_market WHERE tenant_id = ? AND group_jid = ? AND status = 'active' ORDER BY created_at DESC LIMIT 10`,
      [tenantId, groupJid]
    );
    if (!active.length) {
      return `🤝 *MERCADO DO GRUPO*\nNenhum item anunciado no momento.\nAnuncie com: \`!mercado vender <item> <preco>\``;
    }
    const lines = active.map((r) => `• *#${r.id}* — ${r.item_name} (*${r.price} ${cfg.currencyEmoji}*)`);
    return `🤝 *MERCADO DO GRUPO*\n${lines.join('\n')}\n\nCompre com \`!mercado comprar <codigo>\``;
  }

  // === DUELO APOSTADO (!duelo) ===
  public async duelBet(
    tenantId: string,
    groupJid: string,
    challengerJid: string,
    opponentJid: string,
    bet: number,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    if (!cfg.modules.duels) return '❌ Duelos apostados desativados neste grupo.';
    if (challengerJid === opponentJid) return '❌ Escolha outro membro para duelar!';
    const amt = Math.max(cfg.minBet || 10, Math.min(cfg.maxBet || 1000, bet || cfg.minBet || 20));
    const u1 = await this.getOrCreateUser(tenantId, groupJid, challengerJid, undefined, cfg.maxEnergy);
    const u2 = await this.getOrCreateUser(tenantId, groupJid, opponentJid, undefined, cfg.maxEnergy);
    if (u1.wallet < amt) return `❌ Você precisa de *${amt} ${cfg.currencyEmoji}* na carteira para duelar.`;
    if (u2.wallet < amt) return `❌ O oponente não tem *${amt} ${cfg.currencyEmoji}* na carteira.`;

    const win1 = Math.random() < 0.5;
    const winner = win1 ? challengerJid : opponentJid;
    const loser = win1 ? opponentJid : challengerJid;
    await this.addWallet(tenantId, groupJid, loser, -amt, 'duel_loss', 'Derrota em duelo', cfg);
    await this.addWallet(tenantId, groupJid, winner, amt, 'duel_win', 'Vitória em duelo', cfg);
    const wTag = `@${winner.split('@')[0].split(':')[0]}`;
    return `🗡️ *DUELO VALENDO ${amt} ${cfg.currencyEmoji}!*\n🏆 Vencedor: ${wTag} levou *+${amt} ${cfg.currencyEmoji}*!`;
  }

  // === VINGANÇA (!vinganca) ===
  public async revengeRob(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    if (!cfg.modules.robbery) return '❌ Módulo de roubo/vingança desativado.';
    const rows = await query<any>(
      `SELECT description FROM group_economy_ledger
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? AND tx_type = 'robbed'
       ORDER BY created_at DESC LIMIT 1`,
      [tenantId, groupJid, memberJid]
    );
    if (!rows.length) return '⚡ Ninguém roubou você recentemente neste grupo!';
    const match = String(rows[0].description || '').match(/(\d+@s\.whatsapp\.net|\d+@lid)/);
    if (!match) return '⚡ Não foi possível localizar o autor do último roubo.';
    return this.robUser(tenantId, groupJid, memberJid, match[1], cfg);
  }

  // === MISSÕES DIÁRIAS (!missoes) ===
  public async getDailyMissions(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    const today = new Date().toISOString().slice(0, 10);
    const txs = await query<any>(
      `SELECT tx_type FROM group_economy_ledger
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? AND DATE(created_at) = ?`,
      [tenantId, groupJid, memberJid, today]
    );
    const types = new Set(txs.map((t) => String(t.tx_type)));
    const m1 = types.has('daily');
    const m2 = types.has('work');
    const m3 = types.has('mine') || types.has('fish');
    const doneCount = [m1, m2, m3].filter(Boolean).length;
    return (
      `📋 *MISSÕES DIÁRIAS DO GRUPO (${doneCount}/3)*\n\n` +
      `${m1 ? '✅' : '⬜'} 1. Resgatar recompensa diária (\`!daily\`)\n` +
      `${m2 ? '✅' : '⬜'} 2. Cumprir turno de trabalho (\`!trabalhar\`)\n` +
      `${m3 ? '✅' : '⬜'} 3. Minerar ou Pescar (\`!minerar\` / \`!pescar\`)\n\n` +
      (doneCount === 3 ? '🎉 *Parabéns! Você concluiu todas as missões de hoje!*' : 'Complete todas para evoluir mais rápido!')
    );
  }
}

export const economyService = new EconomyService();
