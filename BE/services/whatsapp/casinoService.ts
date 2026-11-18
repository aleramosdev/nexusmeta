import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../../BD/connection.js';
import type { GroupConfig } from '../../types/index.js';
import { economyService } from './economyService.js';

const BICHO_ANIMALS = [
  'Avestruz', 'Águia', 'Burro', 'Borboleta', 'Cachorro',
  'Cabra', 'Carneiro', 'Camelo', 'Cobra', 'Coelho',
  'Cavalo', 'Elefante', 'Galo', 'Gato', 'Jacaré',
  'Leão', 'Macaco', 'Porco', 'Pavão', 'Peru',
  'Touro', 'Tigre', 'Urso', 'Veado', 'Vaca',
];

class CasinoService {
  private validateBet(bet: number, wallet: number, cfg: GroupConfig['economy']): string | null {
    if (!cfg.modules.casino) return '❌ O módulo de Cassino está desativado neste grupo.';
    if (!Number.isFinite(bet) || bet <= 0) return '❌ Informe um valor de aposta válido.';
    if (bet < (cfg.minBet || 10)) return `❌ Aposta mínima: *${cfg.minBet || 10} ${cfg.currencyEmoji}*.`;
    if (bet > (cfg.maxBet || 1000)) return `❌ Aposta máxima: *${cfg.maxBet || 1000} ${cfg.currencyEmoji}*.`;
    if (wallet < bet) return `❌ Saldo insuficiente na carteira (*${wallet} ${cfg.currencyEmoji}*).`;
    return null;
  }

  public async playSlot(tenantId: string, groupJid: string, memberJid: string, bet: number, cfg: GroupConfig['economy']): Promise<string> {
    const user = await economyService.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
    const err = this.validateBet(bet, user.wallet, cfg);
    if (err) return err;

    const symbols = ['🍒', '🍋', '🍇', '🔔', '💎', '7️⃣'];
    const r = [
      symbols[Math.floor(Math.random() * symbols.length)],
      symbols[Math.floor(Math.random() * symbols.length)],
      symbols[Math.floor(Math.random() * symbols.length)],
    ];

    let mult = 0;
    if (r[0] === r[1] && r[1] === r[2]) {
      mult = r[0] === '7️⃣' ? 10 : r[0] === '💎' ? 6 : 4;
    } else if (r[0] === r[1] || r[1] === r[2] || r[0] === r[2]) {
      mult = 1.5;
    }

    const net = mult > 0 ? Math.round(bet * mult) - bet : -bet;
    const res = await economyService.addWallet(tenantId, groupJid, memberJid, net, 'casino_slot', `Slot (${r.join('')})`, cfg);
    const header = net > 0 ? `🎉 *VOCÊ GANHOU +${net} ${cfg.currencyEmoji}!*` : `💸 *VOCÊ PERDEU ${bet} ${cfg.currencyEmoji}!*`;
    return `🎰 *CASSINO SLOT*\n\n[ ${r.join(' | ')} ]\n\n${header}\n💰 Carteira: *${res.newWallet}*`;
  }

  public async playDouble(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    colorRaw: string,
    bet: number,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    const user = await economyService.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
    const err = this.validateBet(bet, user.wallet, cfg);
    if (err) return err;

    const color = colorRaw.toLowerCase().trim();
    if (!['vermelho', 'preto', 'branco'].includes(color)) {
      return '🎲 Escolha a cor: `vermelho` (2x), `preto` (2x) ou `branco` (5x). Ex: `!double vermelho 50`';
    }

    const roll = Math.random() * 100;
    const result = roll < 7 ? 'branco' : roll < 53.5 ? 'vermelho' : 'preto';
    const emojiMap: Record<string, string> = { branco: '⚪', vermelho: '🔴', preto: '⚫' };

    const won = color === result;
    const mult = result === 'branco' ? 5 : 2;
    const net = won ? bet * mult - bet : -bet;
    const res = await economyService.addWallet(tenantId, groupJid, memberJid, net, 'casino_double', `Double ${color}->${result}`, cfg);

    return (
      `🎲 *DOUBLE GOLD*\n` +
      `Apostado: ${emojiMap[color]} ${color.toUpperCase()}\n` +
      `Resultado: ${emojiMap[result]} *${result.toUpperCase()}*\n\n` +
      (won ? `🎉 *GANHOU +${net} ${cfg.currencyEmoji}* (${mult}x)!` : `💸 *PERDEU ${bet} ${cfg.currencyEmoji}!*`) +
      `\n💰 Carteira: *${res.newWallet}*`
    );
  }

  public async playAviator(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    bet: number,
    targetMultRaw: number,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    const user = await economyService.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
    const err = this.validateBet(bet, user.wallet, cfg);
    if (err) return err;

    const target = Math.max(1.1, Math.min(10, Number(targetMultRaw || 2.0)));
    const crash = Number((1.0 + Math.pow(Math.random(), 2.2) * 9.0).toFixed(2));
    const won = crash >= target;
    const net = won ? Math.round(bet * target) - bet : -bet;
    const res = await economyService.addWallet(tenantId, groupJid, memberJid, net, 'casino_aviator', `Aviator ${target}x`, cfg);

    return (
      `✈️ *AVIATOR*\n` +
      `Seu Cashout: *${target.toFixed(2)}x*\n` +
      `Avião caiu em: *${crash.toFixed(2)}x*\n\n` +
      (won ? `🎉 *VOOU BEM! +${net} ${cfg.currencyEmoji}*` : `💥 *CRASH!* Perdeu *${bet} ${cfg.currencyEmoji}*.`) +
      `\n💰 Carteira: *${res.newWallet}*`
    );
  }

  public async playMysteryBox(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    difficulty: number,
    bet: number,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    const user = await economyService.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
    const err = this.validateBet(bet, user.wallet, cfg);
    if (err) return err;

    const bombs = Math.max(1, Math.min(5, difficulty || 2));
    const totalBoxes = 9;
    const hitBomb = Math.random() < bombs / totalBoxes;
    if (hitBomb) {
      const res = await economyService.addWallet(tenantId, groupJid, memberJid, -bet, 'casino_box', `Bomba (${bombs})`, cfg);
      return `📦 *CAIXA MISTERIOSA (${bombs} bombas)*\n💥 *BOOOOM!* Você pegou uma bomba e perdeu *${bet} ${cfg.currencyEmoji}*!\n💰 Carteira: *${res.newWallet}*`;
    }

    const isDiamond = Math.random() < 0.12;
    const mult = isDiamond ? 3.0 : 1.0 + bombs * 0.35;
    const net = Math.round(bet * mult) - bet;
    const res = await economyService.addWallet(tenantId, groupJid, memberJid, net, 'casino_box', `Prêmio caixa`, cfg);
    return (
      `📦 *CAIXA MISTERIOSA (${bombs} bombas)*\n` +
      (isDiamond ? `💎 *DIAMANTE ESPECIAL!*` : `🎁 *PRÊMIO!*`) +
      ` Você ganhou *+${net} ${cfg.currencyEmoji}*!\n💰 Carteira: *${res.newWallet}*`
    );
  }

  public async playHorseRace(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    horseIdx: number,
    bet: number,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    const user = await economyService.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
    const err = this.validateBet(bet, user.wallet, cfg);
    if (err) return err;

    const horses = ['1️⃣ Relâmpago', '2️⃣ Trovão', '3️⃣ Pé de Pano', '4️⃣ Ventania'];
    const pick = Math.max(1, Math.min(4, horseIdx || 1));
    const winner = Math.floor(Math.random() * 4) + 1;
    const won = pick === winner;
    const net = won ? bet * 3 : -bet;
    const res = await economyService.addWallet(tenantId, groupJid, memberJid, net, 'casino_race', `Corrida #${pick}`, cfg);

    return (
      `🏇 *CORRIDA DE CAVALOS*\n` +
      `Seu cavalo: *${horses[pick - 1]}*\n` +
      `🏆 Vencedor: *${horses[winner - 1]}*\n\n` +
      (won ? `🎉 *GANHOU +${net} ${cfg.currencyEmoji}* (4x)!` : `😢 Perdeu *${bet} ${cfg.currencyEmoji}*.`) +
      `\n💰 Carteira: *${res.newWallet}*`
    );
  }

  public async playBlackjack(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    bet: number,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    const user = await economyService.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
    const err = this.validateBet(bet, user.wallet, cfg);
    if (err) return err;

    const drawCard = () => Math.floor(Math.random() * 10) + 2;
    const playerCards = [drawCard(), drawCard()];
    let playerTotal = playerCards[0] + playerCards[1];
    if (playerTotal < 16 && Math.random() < 0.7) {
      const third = drawCard();
      playerCards.push(third);
      playerTotal += third;
    }

    const dealerCards = [drawCard(), drawCard()];
    let dealerTotal = dealerCards[0] + dealerCards[1];
    while (dealerTotal < 17) {
      const c = drawCard();
      dealerCards.push(c);
      dealerTotal += c;
    }

    let net = 0;
    let outcome = '';
    if (playerTotal > 21) {
      net = -bet;
      outcome = `💥 *ESTOUROU (${playerTotal})!* Você perdeu *${bet} ${cfg.currencyEmoji}*.`;
    } else if (playerTotal === 21 && playerCards.length === 2) {
      net = Math.round(bet * 1.5);
      outcome = `🃏 *BLACKJACK 21 NATURAL!* Ganhou *+${net} ${cfg.currencyEmoji}*!`;
    } else if (dealerTotal > 21 || playerTotal > dealerTotal) {
      net = bet;
      outcome = `🎉 *VOCÊ VENCEU A BANCA!* Ganhou *+${net} ${cfg.currencyEmoji}*!`;
    } else if (playerTotal === dealerTotal) {
      net = 0;
      outcome = `🤝 *EMPATE (PUSH)!* Sua aposta foi devolvida.`;
    } else {
      net = -bet;
      outcome = `💸 *A BANCA VENCEU!* Você perdeu *${bet} ${cfg.currencyEmoji}*.`;
    }

    const res =
      net !== 0
        ? await economyService.addWallet(tenantId, groupJid, memberJid, net, 'casino_blackjack', `Blackjack ${playerTotal}x${dealerTotal}`, cfg)
        : { newWallet: user.wallet };

    return (
      `🃏 *BLACKJACK 21*\n` +
      `Suas cartas: [${playerCards.join(' + ')}] = *${playerTotal}*\n` +
      `Banca: [${dealerCards.join(' + ')}] = *${dealerTotal}*\n\n` +
      `${outcome}\n💰 Carteira: *${res.newWallet}*`
    );
  }

  public async playJackpot(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    bet: number,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    const user = await economyService.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
    const err = this.validateBet(bet, user.wallet, cfg);
    if (err) return err;

    await exec(
      `INSERT INTO group_economy_vault (id, tenant_id, group_jid, vault_balance, jackpot_balance, lottery_pot)
       VALUES (?, ?, ?, 0, ?, 0)
       ON DUPLICATE KEY UPDATE jackpot_balance = jackpot_balance + ?`,
      [uuidv4(), tenantId, groupJid, Math.max(100, bet), bet]
    );
    const rows = await query<any>(
      `SELECT jackpot_balance FROM group_economy_vault WHERE tenant_id = ? AND group_jid = ? LIMIT 1`,
      [tenantId, groupJid]
    );
    const currentPot = Number(rows[0]?.jackpot_balance || bet * 5);

    const hitJackpot = Math.random() < 0.06;
    if (hitJackpot) {
      const prize = Math.max(bet * 5, currentPot);
      await exec(`UPDATE group_economy_vault SET jackpot_balance = 100 WHERE tenant_id = ? AND group_jid = ?`, [
        tenantId,
        groupJid,
      ]);
      const res = await economyService.addWallet(tenantId, groupJid, memberJid, prize, 'casino_jackpot', 'Mega Jackpot!', cfg);
      return `🎰 *MEGA JACKPOT ACUMULADO!*\n🌟 *7️⃣ | 7️⃣ | 7️⃣*\n🏆 Você levou o pote acumulado de *+${prize} ${cfg.currencyEmoji}*!\n💰 Carteira: *${res.newWallet}*`;
    }

    const res = await economyService.addWallet(tenantId, groupJid, memberJid, -bet, 'casino_jackpot_spin', 'Giro Jackpot', cfg);
    return `🎰 *JACKPOT ACUMULADO*\nNão foi dessa vez! Sua aposta aumentou o pote acumulado do grupo para *${currentPot} ${cfg.currencyEmoji}*!\n💰 Carteira: *${res.newWallet}*`;
  }

  public async playBicho(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    pickRaw: string,
    bet: number,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    if (!pickRaw) {
      const list = BICHO_ANIMALS.map((a, i) => `${i + 1}.${a}`).join(', ');
      return `🦌 *JOGO DO BICHO*\nEscolha o número (1 a 25) ou nome do bicho:\n${list}\n\nUso: \`!bicho 16 50\` ou \`!bicho leao 50\``;
    }
    const user = await economyService.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
    const err = this.validateBet(bet, user.wallet, cfg);
    if (err) return err;

    const clean = pickRaw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
    let pickIdx = parseInt(clean, 10) - 1;
    if (Number.isNaN(pickIdx) || pickIdx < 0 || pickIdx >= 25) {
      pickIdx = BICHO_ANIMALS.findIndex(
        (a) =>
          a
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase() === clean
      );
    }
    if (pickIdx < 0 || pickIdx >= 25) {
      return `❌ Bicho inválido! Informe de 1 a 25 (ex: \`!bicho 16 50\`).`;
    }

    const drawnIdx = Math.floor(Math.random() * 25);
    const milhar = String(1000 + Math.floor(Math.random() * 9000));
    const won = pickIdx === drawnIdx;
    const net = won ? bet * 12 : -bet;
    const res = await economyService.addWallet(tenantId, groupJid, memberJid, net, 'casino_bicho', `Bicho ${BICHO_ANIMALS[pickIdx]}`, cfg);

    return (
      `🦌 *RESULTADO DO JOGO DO BICHO*\n` +
      `Sua aposta: *#${pickIdx + 1} ${BICHO_ANIMALS[pickIdx]}*\n` +
      `Sorteado: *Milhar ${milhar} — #${drawnIdx + 1} ${BICHO_ANIMALS[drawnIdx]}*\n\n` +
      (won ? `🎉 *DEU NA CABEÇA! +${net} ${cfg.currencyEmoji}* (12x)!` : `💸 Não deu seu bicho! Perdeu *${bet} ${cfg.currencyEmoji}*.`) +
      `\n💰 Carteira: *${res.newWallet}*`
    );
  }

  public async playBingo(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    bet: number,
    cfg: GroupConfig['economy']
  ): Promise<string> {
    const user = await economyService.getOrCreateUser(tenantId, groupJid, memberJid, undefined, cfg.maxEnergy);
    const err = this.validateBet(bet, user.wallet, cfg);
    if (err) return err;

    const myCard = Array.from({ length: 5 }, () => Math.floor(Math.random() * 30) + 1);
    const drawn = Array.from({ length: 10 }, () => Math.floor(Math.random() * 30) + 1);
    const drawnSet = new Set(drawn);
    const hits = myCard.filter((n) => drawnSet.has(n)).length;

    const mult = hits >= 4 ? 8 : hits === 3 ? 3 : hits === 2 ? 1.5 : 0;
    const net = mult > 0 ? Math.round(bet * mult) - bet : -bet;
    const res = await economyService.addWallet(tenantId, groupJid, memberJid, net, 'casino_bingo', `Bingo (${hits} acertos)`, cfg);

    return (
      `🎱 *BINGO RÁPIDO*\n` +
      `Sua Cartela: [ ${myCard.join(' - ')} ]\n` +
      `Bolas Sorteadas: ${drawn.join(', ')}\n` +
      `Acertos: *${hits}/5*\n\n` +
      (net > 0 ? `🎉 *BINGO! +${net} ${cfg.currencyEmoji}*!` : `😢 Perdeu *${bet} ${cfg.currencyEmoji}*.`) +
      `\n💰 Carteira: *${res.newWallet}*`
    );
  }
}

export const casinoService = new CasinoService();
