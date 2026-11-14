import type { GroupConfig } from '../../types/index.js';
import { economyService } from './economyService.js';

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
}

export const casinoService = new CasinoService();
