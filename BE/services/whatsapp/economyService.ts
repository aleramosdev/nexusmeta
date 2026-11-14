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
}

export const economyService = new EconomyService();
