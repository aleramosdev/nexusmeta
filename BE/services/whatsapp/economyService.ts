import { v4 as uuidv4 } from 'uuid';
import type { UnitOfWorkClient } from '../../../BD/ports/DatabaseAdapter.js';
import { economyRepository } from '../../repositories/economyRepository.js';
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
    const existing = await economyRepository.findUser(tenantId, groupJid, memberJid);
    if (existing) {
      return {
        ...existing,
        wallet: Number(existing.wallet || 0),
        bank: Number(existing.bank || 0),
        energy: Number(existing.energy ?? maxEnergy),
        job_role_index: Number(existing.job_role_index || 0),
        job_streak: Number(existing.job_streak || 0),
        faucet_today: Number(existing.faucet_today || 0),
        elo: Number(existing.elo || 1000),
        wins: Number(existing.wins || 0),
        losses: Number(existing.losses || 0),
      };
    }

    const id = await economyRepository.insertUser({
      tenantId,
      groupJid,
      memberJid,
      memberName: memberName || null,
      maxEnergy,
    });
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
      await economyRepository.setFaucet(user.id, usedToday + actualDelta, today);
    }

    const nextWallet = Math.max(0, user.wallet + actualDelta);
    await economyRepository.setWallet(user.id, nextWallet);
    await economyRepository.insertLedgerEntry({
      id: uuidv4(),
      tenantId,
      groupJid,
      memberJid,
      txType,
      amount: actualDelta,
      description,
    });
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
    await economyRepository.setEnergy(user.id, next);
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
    await economyRepository.markDailyClaimed(user.id, cfg.maxEnergy || 100);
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

    await economyRepository.updateWorkProgress(user.id, nextStreak, roleIdx);
    const res = await this.addWallet(tenantId, groupJid, memberJid, earned, 'work', `Trabalho (${role.nome})`, cfg);
    return `💼 *TRABALHO CONCLUÍDO!*\nCargo: ${role.emoji} *${role.nome}* (Streak: ${nextStreak})\nGanho: *+${earned} ${cfg.currencyEmoji}*\n💰 Carteira: *${res.newWallet}*`;
  }

  public async depositBank(tenantId: string, groupJid: string, memberJid: string, amountRaw: string, cfg: GroupConfig['economy']): Promise<string> {
    if (!cfg.modules.bank) return '❌ Banco desativado neste grupo.';
    const user = await this.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
    const amount = amountRaw.toLowerCase() === 'tudo' ? user.wallet : parseInt(amountRaw, 10);
    if (!amount || amount <= 0 || amount > user.wallet) return `❌ Valor inválido. Sua carteira tem *${user.wallet}* ${cfg.currencyEmoji}.`;
    await economyRepository.transferBetweenWalletAndBank(user.id, -amount, amount);
    return `🏦 Depositado *${amount} ${cfg.currencyEmoji}* no banco!\n💰 Carteira: ${user.wallet - amount} | 🏦 Banco: ${user.bank + amount}`;
  }

  public async withdrawBank(tenantId: string, groupJid: string, memberJid: string, amountRaw: string, cfg: GroupConfig['economy']): Promise<string> {
    if (!cfg.modules.bank) return '❌ Banco desativado neste grupo.';
    const user = await this.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
    const amount = amountRaw.toLowerCase() === 'tudo' ? user.bank : parseInt(amountRaw, 10);
    if (!amount || amount <= 0 || amount > user.bank) return `❌ Valor inválido. Seu banco tem *${user.bank}* ${cfg.currencyEmoji}.`;
    await economyRepository.transferBetweenWalletAndBank(user.id, amount, -amount);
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
    await economyRepository.markLastRobAt(thief.id);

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
      effect: 'shield' | 'energy' | 'boost_xp' | 'rpg_item' | 'custom_message';
      durationHours: number;
      itemName?: string;
      category?: string;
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
        itemName: raw.itemName,
        category: raw.category,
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
        await economyRepository.activateShield(user.id, durHours);
        return selected.customReply || `[OK] *${selected.name}* ativado por ${durHours} horas!`;
      }
      if (selected.effect === 'energy') {
        await economyRepository.setEnergy(user.id, cfg.maxEnergy || 100);
        return selected.customReply || `[OK] *${selected.name}* concluído — energia em ${cfg.maxEnergy || 100}!`;
      }
      if (selected.effect === 'boost_xp') {
        await economyRepository.activateXpBoost(user.id, 2.0, durHours);
        return selected.customReply || `[OK] *${selected.name}* (2x XP) ativado por ${durHours}h!`;
      }
      if (selected.effect === 'rpg_item') {
        const invName = selected.itemName || selected.name;
        await economyRepository.addInventoryItem({
          tenantId,
          groupJid,
          memberJid,
          itemId: selected.code,
          itemName: invName,
          category: selected.category || 'shop',
          quantity: 1,
        });
        return (
          selected.customReply ||
          `🎒 *${invName}* adicionado ao seu inventário! Use \`!mercado vender ${selected.code} 150\` se quiser revendê-lo.`
        );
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
    return economyRepository.listRichRanking(tenantId, groupJid, limit);
  }

  // === COFRE COMUNITÁRIO (!cofre) ===
  public async handleVault(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    action: string,
    amountRaw: string,
    cfg: GroupConfig['economy'],
    isAdmin = false,
    targetJid?: string | null
  ): Promise<string> {
    if (!cfg.modules.vault) return '❌ O Cofre do Grupo está desativado.';
    await economyRepository.ensureVault(tenantId, groupJid, 100);
    const act = action.toLowerCase().trim();
    if (act === 'doar' || act === 'depositar' || /^\d+$/.test(act)) {
      const val = parseInt(/^\d+$/.test(act) ? act : amountRaw, 10);
      const user = await this.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
      if (!val || val <= 0 || val > user.wallet) {
        return `❌ Informe um valor válido até *${user.wallet} ${cfg.currencyEmoji}*. Ex: \`!cofre doar 100\``;
      }
      await economyRepository.transaction(async (tx) => {
        await economyRepository.setWallet(user.id, Math.max(0, Number(user.wallet || 0) - val), tx);
        await economyRepository.insertLedgerEntry(
          { tenantId, groupJid, memberJid, txType: 'vault_donate', amount: -val, description: 'Doação ao cofre do grupo' },
          tx
        );
        await economyRepository.addVaultBalance(tenantId, groupJid, val, tx);
      });
      return `🏛️ *COFRE DO GRUPO*\nVocê contribuiu com *${val} ${cfg.currencyEmoji}* para o cofre comunitário!`;
    }

    if (act === 'retirar' || act === 'sacar') {
      if (!isAdmin) return '🔒 Apenas administradores podem retirar fundos do cofre comunitário.';
      const val = parseInt(amountRaw, 10);
      const v = await economyRepository.getVault(tenantId, groupJid);
      const vaultBal = Number(v?.vault_balance || 0);
      if (!val || val <= 0 || val > vaultBal) {
        return `❌ Valor inválido. Saldo atual do cofre: *${vaultBal} ${cfg.currencyEmoji}*. Ex: \`!cofre retirar 100\``;
      }
      const adminUser = await this.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
      await economyRepository.transaction(async (tx) => {
        await economyRepository.addVaultBalance(tenantId, groupJid, -val, tx);
        await economyRepository.setWallet(adminUser.id, Number(adminUser.wallet || 0) + val, tx);
        await economyRepository.insertLedgerEntry(
          { tenantId, groupJid, memberJid, txType: 'vault_withdraw', amount: val, description: 'Retirada administrativa do cofre' },
          tx
        );
      });
      return `🏛️ *COFRE DO GRUPO (ADMIN)*\nVocê retirou *${val} ${cfg.currencyEmoji}* do cofre comunitário! Saldo restante: *${vaultBal - val} ${cfg.currencyEmoji}*`;
    }

    if (act === 'distribuir' || act === 'repartir') {
      if (!isAdmin) return '🔒 Apenas administradores podem distribuir fundos do cofre comunitário.';
      const val = parseInt(amountRaw, 10);
      const v = await economyRepository.getVault(tenantId, groupJid);
      const vaultBal = Number(v?.vault_balance || 0);
      if (!val || val <= 0 || val > vaultBal) {
        return `❌ Valor inválido. Saldo atual do cofre: *${vaultBal} ${cfg.currencyEmoji}*. Ex: \`!cofre distribuir 300\``;
      }
      if (targetJid) {
        const dest = await this.getOrCreateUser(tenantId, groupJid, targetJid, undefined, cfg.maxEnergy);
        await economyRepository.transaction(async (tx) => {
          await economyRepository.addVaultBalance(tenantId, groupJid, -val, tx);
          await economyRepository.setWallet(dest.id, Number(dest.wallet || 0) + val, tx);
          await economyRepository.insertLedgerEntry(
            { tenantId, groupJid, memberJid: targetJid, txType: 'vault_distribute', amount: val, description: 'Premiação do cofre do grupo' },
            tx
          );
        });
        const tag = `@${targetJid.split('@')[0].split(':')[0]}`;
        return `🏛️ *COFRE DISTRIBUÍDO!*\n${tag} recebeu *${val} ${cfg.currencyEmoji}* direto do cofre comunitário!`;
      }
      const peers = await economyRepository.listRecentOtherMembers(tenantId, groupJid, memberJid, 25);
      const recipients = [memberJid, ...peers.map((p) => p.member_jid)];
      const each = Math.floor(val / recipients.length);
      if (each < 1) {
        return `❌ O valor (*${val}*) precisa ser pelo menos igual ao número de membros ativos (${recipients.length}).`;
      }
      const totalDistributed = each * recipients.length;
      await economyRepository.transaction(async (tx) => {
        await economyRepository.addVaultBalance(tenantId, groupJid, -totalDistributed, tx);
        for (const jid of recipients) {
          const recUser = await economyRepository.findUser(tenantId, groupJid, jid, tx);
          if (recUser) {
            await economyRepository.setWallet(recUser.id, Number(recUser.wallet || 0) + each, tx);
            await economyRepository.insertLedgerEntry(
              { tenantId, groupJid, memberJid: jid, txType: 'vault_distribute', amount: each, description: 'Distribuição comunitária do cofre' },
              tx
            );
          }
        }
      });
      return `🏛️ *COFRE DISTRIBUÍDO PARA ${recipients.length} MEMBROS!*\nCada membro ativo recebeu *${each} ${cfg.currencyEmoji}* (total: *${totalDistributed} ${cfg.currencyEmoji}*).`;
    }

    const v = (await economyRepository.getVault(tenantId, groupJid)) || {
      vault_balance: 0,
      jackpot_balance: 100,
      lottery_pot: 0,
      lottery_tickets_json: '[]',
    };
    return (
      `🏛️ *COFRE COMUNITÁRIO DO GRUPO*\n` +
      `• Saldo do Cofre: *${v.vault_balance} ${cfg.currencyEmoji}*\n` +
      `• Pote do Jackpot: *${v.jackpot_balance} ${cfg.currencyEmoji}*\n` +
      `• Pote da Loteria: *${v.lottery_pot} ${cfg.currencyEmoji}*\n\n` +
      `Comandos: \`!cofre doar <valor>\`${isAdmin ? ' | `!cofre retirar <valor>` | `!cofre distribuir <valor>`' : ''}`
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
    await economyRepository.ensureVault(tenantId, groupJid, 100);
    const vaultRow = await economyRepository.getVault(tenantId, groupJid);
    const pot = Number(vaultRow?.lottery_pot || 0);
    let tickets: string[] = [];
    try {
      tickets = JSON.parse(vaultRow?.lottery_tickets_json || '[]');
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
      await economyRepository.updateLottery(tenantId, groupJid, nextPot, JSON.stringify(tickets));
      return {
        text: `🎫 *BILHETE COMPRADO!*\nPote atual: *${nextPot} ${cfg.currencyEmoji}* (${tickets.length} bilhete(s)).`,
      };
    }

    if (act === 'sortear') {
      if (!isAdmin) return { text: '🔒 Apenas administradores podem sortear a loteria do grupo.' };
      if (!tickets.length) return { text: '🎫 Nenhum bilhete vendido ainda para sortear.' };
      const winnerJid = tickets[Math.floor(Math.random() * tickets.length)];
      const prize = Math.max(ticketPrice, pot);
      await economyRepository.resetLottery(tenantId, groupJid);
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

  private readonly rainCooldownMap = new Map<string, number>();

  // === CHUVA DE GOLD (!chuva) ===
  public async rainGold(
    tenantId: string,
    groupJid: string,
    senderJid: string,
    amount: number,
    maxRecipients: number,
    cfg: GroupConfig['economy'],
    isAdmin = false
  ): Promise<{ text: string; mentions: string[] }> {
    const rainCtrl = cfg.rainControl || {};
    if (!cfg.modules.rain || rainCtrl.enabled === false) {
      return { text: '❌ Chuva de Gold desativada neste grupo.', mentions: [] };
    }
    if (rainCtrl.adminOnly && !isAdmin) {
      return { text: '🔒 Neste grupo apenas administradores podem disparar `!chuva`.', mentions: [] };
    }
    const cdMinutes = Math.max(0, Number(rainCtrl.cooldownMinutes ?? 30));
    if (cdMinutes > 0 && !isAdmin) {
      const cdKey = `${tenantId}:${groupJid}`;
      const prevAt = this.rainCooldownMap.get(cdKey) || 0;
      const remMs = prevAt + cdMinutes * 60_000 - Date.now();
      if (remMs > 0) {
        const remMin = Math.ceil(remMs / 60_000);
        return {
          text: `⏳ Aguarde mais *${remMin} min* para fazer outra Chuva de Gold neste grupo (evita repetição).`,
          mentions: [],
        };
      }
    }
    const minAmt = Math.max(10, Number(rainCtrl.minAmount ?? 20));
    const maxAmt = Math.max(minAmt, Number(rainCtrl.maxAmount ?? 5000));
    const sender = await this.getOrCreateUser(tenantId, groupJid, senderJid, undefined, cfg.maxEnergy);
    if (!amount || amount < minAmt || amount > maxAmt || amount > sender.wallet) {
      return {
        text: `🌧️ Uso: \`!chuva <valor>\` (mínimo ${minAmt}, máximo ${maxAmt}, seu saldo: *${sender.wallet}*).`,
        mentions: [],
      };
    }
    const others = await economyRepository.listRecentOtherMembers(
      tenantId,
      groupJid,
      senderJid,
      Math.max(1, Math.min(10, maxRecipients || 5))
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
    this.rainCooldownMap.set(`${tenantId}:${groupJid}`, Date.now());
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
    const loan = await economyRepository.findActiveLoan(tenantId, groupJid, memberJid);
    const act = action.toLowerCase().trim();

    if (act === 'pagar' || act === 'quitar') {
      if (!loan) return '✅ Você não possui empréstimos pendentes.';
      const user = await this.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
      const due = Number(loan.total_due || 0);
      if (user.wallet < due) {
        return `❌ Você precisa de *${due} ${cfg.currencyEmoji}* na carteira para quitar seu empréstimo.`;
      }
      await this.addWallet(tenantId, groupJid, memberJid, -due, 'loan_repay', 'Quitação de empréstimo', cfg);
      await economyRepository.markLoanPaid(loan.id);
      return `✅ *EMPRÉSTIMO QUITADO!* Você pagou *${due} ${cfg.currencyEmoji}* e liberou seu crédito.`;
    }

    if (act === 'pedir' || /^\d+$/.test(act)) {
      if (loan) {
        return `⚠️ Você já tem um empréstimo ativo de *${loan.total_due} ${cfg.currencyEmoji}*. Use \`!emprestimo pagar\`.`;
      }
      const val = parseInt(/^\d+$/.test(act) ? act : amountRaw, 10);
      if (!val || val < 50 || val > 2000) {
        return `🏦 Solicite entre *50* e *2000 ${cfg.currencyEmoji}*. Ex: \`!emprestimo pedir 500\``;
      }
      const interest = Math.round(val * ((cfg.loanInterestPct || 15) / 100));
      const totalDue = val + interest;
      await economyRepository.createLoan({
        tenantId,
        groupJid,
        memberJid,
        principal: val,
        totalDue,
        dueDays: 7,
      });
      await this.addWallet(tenantId, groupJid, memberJid, val, 'loan_take', 'Empréstimo bancário', cfg);
      return `🏦 *EMPRÉSTIMO APROVADO!*\nRecebido: *+${val} ${cfg.currencyEmoji}*\nTotal a pagar (${cfg.loanInterestPct || 15}% juros): *${totalDue} ${cfg.currencyEmoji}*\nPara quitar: \`!emprestimo pagar\``;
    }

    if (loan) {
      return `🏦 *SEU EMPRÉSTIMO ATIVO*\nValor para quitação: *${loan.total_due} ${cfg.currencyEmoji}*\nUse \`!emprestimo pagar\` para quitar.`;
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
    const inv = await economyRepository.findInvestment(tenantId, groupJid, memberJid);
    const act = action.toLowerCase().trim();

    if (act === 'resgatar' || act === 'sacar') {
      if (!inv || Number(inv.amount) <= 0) {
        return '📈 Você não possui investimentos ativos para resgatar.';
      }
      const baseAmt = Number(inv.amount);
      const hoursElapsed = Math.max(0.2, (Date.now() - new Date(inv.invested_at).getTime()) / 3600_000);
      const ratePct =
        (cfg.investYieldMinPct || 2) +
        Math.random() * Math.max(0, (cfg.investYieldMaxPct || 5) - (cfg.investYieldMinPct || 2));
      const profit = hoursElapsed >= 1 ? Math.max(1, Math.round(baseAmt * (ratePct / 100))) : 0;
      const total = baseAmt + profit;
      await economyRepository.deleteInvestment(inv.id);
      await this.addWallet(tenantId, groupJid, memberJid, total, 'invest_withdraw', 'Resgate de investimento', cfg);
      return `📈 *INVESTIMENTO RESGATADO!*\nPrincipal: *${baseAmt}* | Rendimento: *+${profit} ${cfg.currencyEmoji}*\nTotal creditado: *${total} ${cfg.currencyEmoji}*`;
    }

    const val = parseInt(/^\d+$/.test(act) ? act : amountRaw, 10);
    if (val && val > 0) {
      const user = await this.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
      if (val > user.wallet) return `❌ Saldo insuficiente na carteira (*${user.wallet}*).`;
      await this.addWallet(tenantId, groupJid, memberJid, -val, 'invest_in', 'Aplicação em investimento', cfg);
      await economyRepository.depositInvestment({ tenantId, groupJid, memberJid, amount: val });
      return `📈 *APLICAÇÃO REALIZADA!*\nVocê investiu *${val} ${cfg.currencyEmoji}* (rendimento estimado: ${cfg.investYieldMinPct}% a ${cfg.investYieldMaxPct}%).\nUse \`!investir resgatar\` para retirar.`;
    }

    const currentAmt = Number(inv?.amount || 0);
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
    await economyRepository.addInventoryItem({
      tenantId,
      groupJid,
      memberJid,
      itemId: key,
      itemName: rec.name,
      category: 'equip',
      quantity: 1,
    });
    await economyRepository.addRpgAtkBonus(tenantId, groupJid, memberJid, rec.atkBonus).catch(() => {});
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

    if (act === 'inventario' || act === 'mochila' || act === 'itens') {
      const inv = await economyRepository.listInventory(tenantId, groupJid, memberJid);
      if (!inv.length) {
        return '🎒 *SEU INVENTÁRIO* está vazio!\nConsiga itens em `!minerar`, `!pescar`, `!craft` ou `!comprar`.';
      }
      const rows = inv.map((it) => `• *${it.item_name}* (\`${it.item_id}\`) x${it.quantity}`);
      return `🎒 *SEU INVENTÁRIO*\n${rows.join('\n')}\n\nPara vender: \`!mercado vender <item> <preco>\``;
    }

    if (act === 'anunciar' || act === 'vender') {
      const itemName = (arg1 || '').trim();
      const price = parseInt(arg2 || '0', 10);
      if (!itemName || !price || price <= 0) {
        return '🤝 Uso: `!mercado vender <item_do_inventario> <preco>`';
      }
      const invItem = await economyRepository.findInventoryItemByKeyOrName(
        tenantId,
        groupJid,
        memberJid,
        itemName
      );
      if (!invItem || Number(invItem.quantity || 0) < 1) {
        return `❌ Você não possui *${itemName}* no seu inventário! Use \`!mercado inventario\`, \`!minerar\`, \`!craft\` ou \`!comprar\` para obter itens.`;
      }
      const id = uuidv4().slice(0, 6).toUpperCase();
      await economyRepository.transaction(async (tx) => {
        await economyRepository.decrementInventoryItem(invItem.id, Number(invItem.quantity), tx);
        await economyRepository.createMarketListing(
          {
            id,
            tenantId,
            groupJid,
            sellerJid: memberJid,
            itemId: invItem.item_id,
            itemName: invItem.item_name,
            quantity: 1,
            price,
          },
          tx
        );
      });
      return `🤝 *ITEM ANUNCIADO NO MERCADO!*\nCódigo: *#${id}* — *${invItem.item_name}* por *${price} ${cfg.currencyEmoji}*\nPara comprar: \`!mercado comprar ${id}\``;
    }

    if (act === 'comprar') {
      const code = (arg1 || '').replace('#', '').trim().toUpperCase();
      const listing = await economyRepository.findActiveMarketListing(tenantId, groupJid, code);
      if (!listing) return '❌ Anúncio não encontrado ou já vendido.';
      if (listing.seller_jid === memberJid) return '😅 Você é o vendedor deste anúncio.';
      const buyer = await this.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
      const price = Number(listing.price || 0);
      if (buyer.wallet < price) return `❌ Saldo insuficiente (*${buyer.wallet}/${price}*).`;
      await economyRepository.transaction(async (tx) => {
        await economyRepository.markMarketListingSold(listing.id, tx);
        await economyRepository.addInventoryItem(
          {
            tenantId,
            groupJid,
            memberJid,
            itemId: listing.item_id || String(listing.item_name).toLowerCase(),
            itemName: listing.item_name,
            category: 'market',
            quantity: Number(listing.quantity || 1),
          },
          tx
        );
      });
      await this.addWallet(tenantId, groupJid, memberJid, -price, 'market_buy', `Comprou ${listing.item_name}`, cfg);
      await this.addWallet(tenantId, groupJid, listing.seller_jid, price, 'market_sell', `Vendeu ${listing.item_name}`, cfg);
      return `🤝 *COMPRA CONCLUÍDA!*\nVocê adquiriu *${listing.item_name}* por *${price} ${cfg.currencyEmoji}* (enviado para seu \`!mercado inventario\`)!`;
    }

    const active = await economyRepository.listActiveMarketListings(tenantId, groupJid, 10);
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
    const desc = await economyRepository.getLatestRobberDescription(tenantId, groupJid, memberJid);
    if (!desc) return '⚡ Ninguém roubou você recentemente neste grupo!';
    const match = desc.match(/(\d+@s\.whatsapp\.net|\d+@lid)/);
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
    const txs = await economyRepository.listTodayLedgerTypes(tenantId, groupJid, memberJid);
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
