import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { socialGamesRepository } from '../../repositories/socialGamesRepository.js';

const FORCA_DEFAULT = ['abacaxi', 'computador', 'dinossauro', 'elefante', 'girassol', 'pinguim', 'chocolate', 'universo'];
const TERMO_WORDS = ['TERMO', 'PODER', 'MUNDO', 'AMIGO', 'FESTA', 'PLANO', 'FORTE', 'NOITE', 'SONHO', 'CHAVE', 'LIVRO', 'PEDRA', 'VENTO', 'CARRO', 'GATOS'];
const QUIZ_BANK = [
  { q: 'Qual o maior planeta do sistema solar?', a: ['jupiter', 'júpiter'] },
  { q: 'Em que ano o Brasil foi descoberto?', a: ['1500'] },
  { q: 'Qual o elemento químico representado por Au?', a: ['ouro'] },
  { q: 'Quantos lados tem um hexágono?', a: ['6', 'seis'] },
  { q: 'Quem pintou a Mona Lisa?', a: ['leonardo da vinci', 'da vinci'] },
  { q: 'Qual a capital do Japão?', a: ['toquio', 'tóquio', 'tokyo'] },
  { q: 'Quantos minutos tem 3 horas?', a: ['180'] },
];

function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

class GamesChatService {
  private forcaWords: string[] | null = null;
  private garticItems: Array<{ palavra: string; dica?: string }> | null = null;
  private euNuncaList: string[] | null = null;
  private html5Catalog: Array<{ slug: string; titulo: string }> | null = null;

  private loadForcaWords(): string[] {
    if (this.forcaWords) return this.forcaWords;
    try {
      const p = path.resolve(process.cwd(), 'BE/data/modules/palavras_forca.json');
      if (fs.existsSync(p)) {
        const arr = JSON.parse(fs.readFileSync(p, 'utf-8'));
        if (Array.isArray(arr) && arr.length) {
          this.forcaWords = arr;
          return arr;
        }
      }
    } catch {}
    this.forcaWords = FORCA_DEFAULT;
    return FORCA_DEFAULT;
  }

  private loadGarticItems(): Array<{ palavra: string; dica?: string }> {
    if (this.garticItems) return this.garticItems;
    try {
      const p = path.resolve(process.cwd(), 'BE/data/modules/gartic.json');
      if (fs.existsSync(p)) {
        const arr = JSON.parse(fs.readFileSync(p, 'utf-8'));
        if (Array.isArray(arr) && arr.length) {
          this.garticItems = arr.map((item: any) =>
            typeof item === 'string'
              ? { palavra: item }
              : { palavra: String(item.palavra || item.word || item.nome || 'gato'), dica: item.dica || item.categoria }
          );
          return this.garticItems;
        }
      }
    } catch {}
    this.garticItems = [{ palavra: 'cachorro', dica: 'animal' }, { palavra: 'bicicleta', dica: 'transporte' }];
    return this.garticItems;
  }

  public getRandomEuNunca(): string {
    if (!this.euNuncaList) {
      try {
        const p = path.resolve(process.cwd(), 'BE/data/modules/frases.json');
        if (fs.existsSync(p)) {
          const d = JSON.parse(fs.readFileSync(p, 'utf-8'));
          if (Array.isArray(d?.euNunca) && d.euNunca.length) {
            this.euNuncaList = d.euNunca;
          }
        }
      } catch {}
      if (!this.euNuncaList) {
        this.euNuncaList = ['Eu nunca mandei mensagem para a pessoa errada e fingi que era outra coisa.'];
      }
    }
    return this.euNuncaList[Math.floor(Math.random() * this.euNuncaList.length)];
  }

  public listHtml5Games(): Array<{ slug: string; titulo: string }> {
    if (this.html5Catalog) return this.html5Catalog;
    const dir = path.resolve(process.cwd(), 'BE/data/modules/jogos');
    if (!fs.existsSync(dir)) return [];
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
    const list: Array<{ slug: string; titulo: string }> = [];
    for (const f of files) {
      const slug = f.replace(/\.json$/, '');
      try {
        const raw = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8'));
        list.push({ slug, titulo: String(raw.titulo || slug) });
      } catch {
        list.push({ slug, titulo: slug });
      }
    }
    this.html5Catalog = list;
    return list;
  }

  public getHtml5Game(slug: string): { titulo: string; html: string } | null {
    const safeSlug = slug.replace(/[^a-zA-Z0-9_-]/g, '');
    const p = path.resolve(process.cwd(), `BE/data/modules/jogos/${safeSlug}.json`);
    if (!fs.existsSync(p)) return null;
    try {
      const d = JSON.parse(fs.readFileSync(p, 'utf-8'));
      if (d?.html) return { titulo: String(d.titulo || safeSlug), html: String(d.html) };
    } catch {}
    return null;
  }

  // === Sessões de Jogos no DB ===
  private async getActiveSession(tenantId: string, groupJid: string, gameType: string): Promise<any | null> {
    const row = await socialGamesRepository.findActiveGameSession(tenantId, groupJid, gameType);
    if (!row) return null;
    return { id: row.id, playerJid: row.player_jid, state: JSON.parse(row.state_json || '{}') };
  }

  private async saveNewSession(
    tenantId: string,
    groupJid: string,
    gameType: string,
    playerJid: string | null,
    state: any,
    minutes = 10
  ): Promise<void> {
    await socialGamesRepository.createGameSession({
      id: uuidv4(),
      tenantId,
      groupJid,
      gameType,
      playerJid,
      stateJson: JSON.stringify(state),
      ttlMinutes: minutes,
    });
  }

  private async updateSession(id: string, state: any, finished = false): Promise<void> {
    await socialGamesRepository.updateGameSession(id, JSON.stringify(state), finished);
  }

  // === FORCA ===
  public async startForca(tenantId: string, groupJid: string): Promise<string> {
    const words = this.loadForcaWords();
    const word = stripAccents(words[Math.floor(Math.random() * words.length)]);
    const state = { word, guessed: [] as string[], errors: 0, maxErrors: 6 };
    await this.saveNewSession(tenantId, groupJid, 'forca', null, state, 10);
    const mask = word.split('').map(() => '_').join(' ');
    return `💀 *JOGO DA FORCA INICIADO!*\n\nPalavra: \`${mask}\` (${word.length} letras)\nErros: 0/6\n\nEnvie \`!forca <letra ou palavra>\` para tentar!`;
  }

  public async playForca(tenantId: string, groupJid: string, guessRaw: string): Promise<string> {
    const session = await this.getActiveSession(tenantId, groupJid, 'forca');
    if (!session) return this.startForca(tenantId, groupJid);
    const state = session.state as { word: string; guessed: string[]; errors: number; maxErrors: number };
    const guess = stripAccents(guessRaw);
    if (!guess) return 'Envie uma letra ou a palavra completa: `!forca a`';

    if (guess.length > 1) {
      if (guess === state.word) {
        await this.updateSession(session.id, state, true);
        return `🎉 *ACERTOU!* A palavra era *${state.word.toUpperCase()}*!`;
      }
      state.errors += 1;
    } else {
      if (state.guessed.includes(guess)) {
        return `⚠️ A letra *${guess.toUpperCase()}* já foi tentada!`;
      }
      state.guessed.push(guess);
      if (!state.word.includes(guess)) {
        state.errors += 1;
      }
    }

    const maskArr = state.word.split('').map((c) => (state.guessed.includes(c) ? c.toUpperCase() : '_'));
    const won = !maskArr.includes('_');
    if (won) {
      await this.updateSession(session.id, state, true);
      return `🎉 *PARABÉNS!* Palavra completa: *${state.word.toUpperCase()}*!`;
    }
    if (state.errors >= state.maxErrors) {
      await this.updateSession(session.id, state, true);
      return `💀 *FIM DE JOGO!* Você foi enforcado! A palavra era *${state.word.toUpperCase()}*.`;
    }

    await this.updateSession(session.id, state, false);
    return `💀 *FORCA*\nPalavra: \`${maskArr.join(' ')}\`\nLetras usadas: ${state.guessed.map((g) => g.toUpperCase()).join(', ')}\nErros: ${state.errors}/${state.maxErrors}`;
  }

  // === TERMO ===
  public async startTermo(tenantId: string, groupJid: string, playerJid: string): Promise<string> {
    const word = TERMO_WORDS[Math.floor(Math.random() * TERMO_WORDS.length)];
    const state = { word, attempts: [] as string[], maxAttempts: 6 };
    await this.saveNewSession(tenantId, groupJid, 'termo', playerJid, state, 15);
    return `🟩 *TERMO INICIADO!*\nAdivinhe a palavra de *5 letras* em até 6 tentativas.\nUse: \`!termo <palavra>\``;
  }

  public async playTermo(tenantId: string, groupJid: string, playerJid: string, guessRaw: string): Promise<string> {
    const session = await this.getActiveSession(tenantId, groupJid, 'termo');
    if (!session) return this.startTermo(tenantId, groupJid, playerJid);
    const guess = stripAccents(guessRaw).toUpperCase();
    if (guess.length !== 5) return '⚠️ No Termo, a palavra deve ter exatamente *5 letras*!';

    const state = session.state as { word: string; attempts: string[]; maxAttempts: number };
    const feedback = guess
      .split('')
      .map((ch, i) => {
        if (state.word[i] === ch) return '🟩';
        if (state.word.includes(ch)) return '🟨';
        return '⬛';
      })
      .join('');
    state.attempts.push(`${feedback}  ${guess}`);

    if (guess === state.word) {
      await this.updateSession(session.id, state, true);
      return `🎉 *TERMO RESOLVIDO!* (${state.attempts.length}/${state.maxAttempts})\n\n${state.attempts.join('\n')}`;
    }
    if (state.attempts.length >= state.maxAttempts) {
      await this.updateSession(session.id, state, true);
      return `💀 *FIM DE JOGO!* A palavra era *${state.word}*.\n\n${state.attempts.join('\n')}`;
    }
    await this.updateSession(session.id, state, false);
    return `🟩 *TERMO* (${state.attempts.length}/${state.maxAttempts})\n\n${state.attempts.join('\n')}`;
  }

  // === GARTIC / ANAGRAMA / QUIZ ===
  public async startGartic(tenantId: string, groupJid: string): Promise<string> {
    const items = this.loadGarticItems();
    const chosen = items[Math.floor(Math.random() * items.length)];
    const word = stripAccents(chosen.palavra);
    const state = { word, dica: chosen.dica || 'Geral' };
    await this.saveNewSession(tenantId, groupJid, 'gartic', null, state, 5);
    const hintMask = word
      .split('')
      .map((c, idx) => (c === ' ' ? ' ' : idx === 0 || idx === word.length - 1 ? c.toUpperCase() : '_'))
      .join(' ');
    return `🎨 *ADIVINHE A PALAVRA (GARTIC)!*\nDica: *${state.dica}*\nPalavra: \`${hintMask}\` (${word.length} letras)\n\nResponda com \`!gartic <palpite>\``;
  }

  public async startAnagrama(tenantId: string, groupJid: string): Promise<string> {
    const words = this.loadForcaWords();
    const word = stripAccents(words[Math.floor(Math.random() * words.length)]);
    const shuffled = word.split('').sort(() => Math.random() - 0.5).join('').toUpperCase();
    await this.saveNewSession(tenantId, groupJid, 'anagrama', null, { word }, 5);
    return `🧩 *ANAGRAMA!*\nDesembaralhe as letras: *${shuffled}*\nResponda com \`!anagrama <palavra>\``;
  }

  public async startQuiz(tenantId: string, groupJid: string): Promise<string> {
    const item = QUIZ_BANK[Math.floor(Math.random() * QUIZ_BANK.length)];
    await this.saveNewSession(tenantId, groupJid, 'quiz', null, { answers: item.a }, 5);
    return `❓ *QUIZ!* \n${item.q}\n\nResponda com \`!quiz <sua resposta>\``;
  }

  public async checkWordGuess(
    tenantId: string,
    groupJid: string,
    gameType: 'gartic' | 'anagrama' | 'quiz',
    guessRaw: string
  ): Promise<{ hit: boolean; message: string }> {
    const session = await this.getActiveSession(tenantId, groupJid, gameType);
    if (!session) {
      return { hit: false, message: '' };
    }
    const g = stripAccents(guessRaw);
    const answers: string[] = gameType === 'quiz' ? session.state.answers : [session.state.word];
    if (answers.some((a) => stripAccents(a) === g)) {
      await this.updateSession(session.id, session.state, true);
      return { hit: true, message: `🎉 *ACERTOU!* Resposta correta: *${guessRaw.trim().toUpperCase()}*!` };
    }
    return { hit: false, message: `❌ Não é *${guessRaw.trim()}*! Continue tentando.` };
  }

  // === SORTEIOS ===
  public async createRaffle(
    tenantId: string,
    groupJid: string,
    title: string,
    prize: string,
    createdBy: string
  ): Promise<string> {
    await socialGamesRepository.createRaffle({
      id: uuidv4(),
      tenantId,
      groupJid,
      title: title || 'Sorteio do Grupo',
      prize: prize || 'Prêmio Surpresa',
      createdBy,
    });
    return `🎁 *SORTEIO ABERTO!*\nTítulo: *${title || 'Sorteio do Grupo'}*\nPrêmio: *${prize || 'Prêmio Surpresa'}*\n\nDigite \`!participar\` para entrar! (Admin usa \`!sortear\` para finalizar)`;
  }

  public async joinRaffle(tenantId: string, groupJid: string, memberJid: string): Promise<string> {
    const raffle = await socialGamesRepository.findOpenRaffle(tenantId, groupJid);
    if (!raffle) return '❌ Não há nenhum sorteio aberto neste grupo no momento.';
    const list: string[] = JSON.parse(raffle.participants_json || '[]');
    if (list.includes(memberJid)) return '⚠️ Você já está participando deste sorteio!';
    list.push(memberJid);
    await socialGamesRepository.updateRaffleParticipants(raffle.id, JSON.stringify(list));
    return `✅ Participação confirmada! Total de participantes: *${list.length}*`;
  }

  public async drawRaffle(tenantId: string, groupJid: string): Promise<{ text: string; winnerJid?: string }> {
    const raffle = await socialGamesRepository.findOpenRaffle(tenantId, groupJid);
    if (!raffle) return { text: '❌ Não há sorteio aberto para sortear.' };
    const list: string[] = JSON.parse(raffle.participants_json || '[]');
    if (!list.length) return { text: '❌ Ninguém participou do sorteio ainda.' };
    const winner = list[Math.floor(Math.random() * list.length)];
    await socialGamesRepository.finishRaffle(raffle.id, winner);
    const mentionTag = `@${winner.split('@')[0].split(':')[0]}`;
    return {
      text: `🎉 *RESULTADO DO SORTEIO!*\nPrêmio: *${raffle.prize}*\nParticipantes: ${list.length}\n\n🏆 Vencedor(a): ${mentionTag}!`,
      winnerJid: winner,
    };
  }

  // === JOGO DA VELHA INTERATIVO POR TURNOS (!velha) ===
  private renderVelhaBoard(b: string[]): string {
    const cell = (v: string) =>
      v === 'X' ? '❌' : v === 'O' ? '⭕' : `${v}\uFE0F\u20E3`;
    return (
      `${cell(b[0])} | ${cell(b[1])} | ${cell(b[2])}\n` +
      `───────────\n` +
      `${cell(b[3])} | ${cell(b[4])} | ${cell(b[5])}\n` +
      `───────────\n` +
      `${cell(b[6])} | ${cell(b[7])} | ${cell(b[8])}`
    );
  }

  private checkVelhaWinner(b: string[]): 'X' | 'O' | null {
    const lines = [
      [0, 1, 2], [3, 4, 5], [6, 7, 8],
      [0, 3, 6], [1, 4, 7], [2, 5, 8],
      [0, 4, 8], [2, 4, 6],
    ];
    for (const [a, c, d] of lines) {
      if ((b[a] === 'X' || b[a] === 'O') && b[a] === b[c] && b[a] === b[d]) {
        return b[a] as 'X' | 'O';
      }
    }
    return null;
  }

  private pickVelhaBotMove(b: string[]): number {
    const free = b.map((v, i) => (v !== 'X' && v !== 'O' ? i : -1)).filter((i) => i >= 0);
    for (const i of free) {
      const copy = [...b];
      copy[i] = 'O';
      if (this.checkVelhaWinner(copy) === 'O') return i;
    }
    for (const i of free) {
      const copy = [...b];
      copy[i] = 'X';
      if (this.checkVelhaWinner(copy) === 'X') return i;
    }
    if (free.includes(4)) return 4;
    const corners = free.filter((i) => [0, 2, 6, 8].includes(i));
    if (corners.length) return corners[0];
    return free[0] ?? -1;
  }

  public async playVelha(
    tenantId: string,
    groupJid: string,
    senderJid: string,
    rawArg: string,
    targetJid?: string | null
  ): Promise<{ text: string; mentions: string[] }> {
    const arg = stripAccents(rawArg || '');
    const session = await this.getActiveSession(tenantId, groupJid, 'velha');

    if (arg === 'sair' || arg === 'desistir' || arg === 'cancelar' || arg === 'reset') {
      if (session) {
        await this.updateSession(session.id, session.state, true);
        return { text: '🏳️ Partida de *Jogo da Velha* encerrada.', mentions: [] };
      }
      return { text: '❌ Não há partida ativa de Jogo da Velha.', mentions: [] };
    }

    if (/^[1-9]$/.test(arg) && session) {
      const st = session.state as {
        board: string[];
        p1: string;
        p2: string;
        turn: string;
        moves: number;
      };
      if (senderJid !== st.p1 && senderJid !== st.p2) {
        return { text: '⚠️ Você não faz parte desta partida atual.', mentions: [] };
      }
      if (senderJid !== st.turn) {
        const turnTag = st.turn === 'BOT' ? 'Bot' : `@${st.turn.split('@')[0].split(':')[0]}`;
        return { text: `⏳ Aguarde a vez de *${turnTag}*!`, mentions: st.turn === 'BOT' ? [] : [st.turn] };
      }
      const idx = parseInt(arg, 10) - 1;
      if (st.board[idx] === 'X' || st.board[idx] === 'O') {
        return { text: `❌ A casa *${arg}* já está ocupada! Escolha outra de 1 a 9.`, mentions: [] };
      }

      const mark = senderJid === st.p1 ? 'X' : 'O';
      st.board[idx] = mark;
      st.moves += 1;

      const win1 = this.checkVelhaWinner(st.board);
      if (win1) {
        await this.updateSession(session.id, st, true);
        const wJid = win1 === 'X' ? st.p1 : st.p2;
        const wTag = wJid === 'BOT' ? 'NexusWA Bot 🤖' : `@${wJid.split('@')[0].split(':')[0]}`;
        return {
          text: `❌⭕ *JOGO DA VELHA — FIM!*\n\n${this.renderVelhaBoard(st.board)}\n\n🏆 Vitória de ${wTag}!`,
          mentions: wJid === 'BOT' ? [] : [wJid],
        };
      }
      if (st.moves >= 9) {
        await this.updateSession(session.id, st, true);
        return {
          text: `❌⭕ *JOGO DA VELHA — EMPATE!*\n\n${this.renderVelhaBoard(st.board)}\n\n🤝 Deu velha!`,
          mentions: [],
        };
      }

      if (st.p2 === 'BOT') {
        const botIdx = this.pickVelhaBotMove(st.board);
        if (botIdx >= 0) {
          st.board[botIdx] = 'O';
          st.moves += 1;
        }
        const winBot = this.checkVelhaWinner(st.board);
        if (winBot === 'O') {
          await this.updateSession(session.id, st, true);
          return {
            text: `❌⭕ *JOGO DA VELHA — FIM!*\n\n${this.renderVelhaBoard(st.board)}\n\n🤖 O Bot venceu desta vez!`,
            mentions: [st.p1],
          };
        }
        if (st.moves >= 9) {
          await this.updateSession(session.id, st, true);
          return {
            text: `❌⭕ *JOGO DA VELHA — EMPATE!*\n\n${this.renderVelhaBoard(st.board)}\n\n🤝 Deu velha!`,
            mentions: [st.p1],
          };
        }
        st.turn = st.p1;
        await this.updateSession(session.id, st, false);
        const p1Tag = `@${st.p1.split('@')[0].split(':')[0]}`;
        return {
          text: `❌⭕ *JOGO DA VELHA*\nBot jogou na casa *${botIdx + 1}*.\n\n${this.renderVelhaBoard(st.board)}\n\n👉 Sua vez ${p1Tag}: digite \`!velha <1-9>\``,
          mentions: [st.p1],
        };
      }

      st.turn = senderJid === st.p1 ? st.p2 : st.p1;
      await this.updateSession(session.id, st, false);
      const nextTag = `@${st.turn.split('@')[0].split(':')[0]}`;
      return {
        text: `❌⭕ *JOGO DA VELHA*\n\n${this.renderVelhaBoard(st.board)}\n\n👉 Vez de ${nextTag} (${st.turn === st.p1 ? '❌' : '⭕'}): digite \`!velha <1-9>\``,
        mentions: [st.turn],
      };
    }

    const vsBot = arg === 'bot' || arg === 'cpu' || arg === 'solo';
    const opponent = vsBot ? 'BOT' : targetJid;
    if (!opponent || opponent === senderJid) {
      if (session) {
        const st = session.state;
        const turnTag = st.turn === 'BOT' ? 'Bot' : `@${st.turn.split('@')[0].split(':')[0]}`;
        return {
          text: `❌⭕ *PARTIDA EM ANDAMENTO*\n\n${this.renderVelhaBoard(st.board)}\n\n👉 Vez de ${turnTag}: \`!velha <1-9>\` ou \`!velha sair\``,
          mentions: st.turn === 'BOT' ? [] : [st.turn],
        };
      }
      return {
        text: '🎮 *JOGO DA VELHA (❌ vs ⭕)*\n• Contra um amigo: `!velha @amigo`\n• Contra o Bot: `!velha bot`',
        mentions: [],
      };
    }

    const board = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
    const state = { board, p1: senderJid, p2: opponent, turn: senderJid, moves: 0 };
    await this.saveNewSession(tenantId, groupJid, 'velha', senderJid, state, 15);
    const p1Tag = `@${senderJid.split('@')[0].split(':')[0]}`;
    const p2Tag = opponent === 'BOT' ? 'NexusWA Bot 🤖' : `@${opponent.split('@')[0].split(':')[0]}`;
    return {
      text: `❌⭕ *JOGO DA VELHA INICIADO!*\n${p1Tag} (❌) vs ${p2Tag} (⭕)\n\n${this.renderVelhaBoard(board)}\n\n👉 Começa com ${p1Tag}: envie \`!velha <1-9>\``,
      mentions: opponent === 'BOT' ? [senderJid] : [senderJid, opponent],
    };
  }

  // === DAMAS INTERATIVAS POR TURNOS (!damas) ===
  private createInitialDamasBoard(): string[][] {
    const b: string[][] = Array.from({ length: 8 }, () => Array(8).fill('.'));
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if ((r + c) % 2 === 1) {
          if (r < 3) b[r][c] = 'b';
          else if (r > 4) b[r][c] = 'p';
        }
      }
    }
    return b;
  }

  private renderDamasBoard(b: string[][]): string {
    const mapCell = (v: string, r: number, c: number) => {
      if (v === 'p') return '⚫';
      if (v === 'P') return '👑';
      if (v === 'b') return '⚪';
      if (v === 'B') return '👸';
      return (r + c) % 2 === 0 ? '⬜' : '⬛';
    };
    const rows = b.map((row, r) => `${8 - r} ${row.map((cell, c) => mapCell(cell, r, c)).join('')}`);
    return `    🇦🇧🇨🇩🇪🇫🇬🇭\n${rows.join('\n')}`;
  }

  private parseDamasCoord(coord: string): { r: number; c: number } | null {
    const clean = coord.trim().toUpperCase();
    const m = clean.match(/^([A-H])([1-8])$/);
    if (!m) return null;
    const c = m[1].charCodeAt(0) - 65;
    const r = 8 - parseInt(m[2], 10);
    return { r, c };
  }

  private tryDamasMove(
    board: string[][],
    isP1: boolean,
    from: { r: number; c: number },
    to: { r: number; c: number }
  ): { ok: boolean; error?: string; captured?: boolean; promoted?: boolean } {
    if (to.r < 0 || to.r > 7 || to.c < 0 || to.c > 7) {
      return { ok: false, error: 'Casa de destino fora do tabuleiro (A1..H8).' };
    }
    const piece = board[from.r][from.c];
    const ownPieces = isP1 ? ['p', 'P'] : ['b', 'B'];
    const oppPieces = isP1 ? ['b', 'B'] : ['p', 'P'];
    if (!ownPieces.includes(piece)) {
      return { ok: false, error: 'Não há peça sua na casa de origem informada.' };
    }
    if (board[to.r][to.c] !== '.') {
      return { ok: false, error: 'A casa de destino precisa estar vazia.' };
    }

    const dr = to.r - from.r;
    const dc = to.c - from.c;
    const isKing = piece === 'P' || piece === 'B';
    const forward = isP1 ? -1 : 1;

    if (Math.abs(dr) === 1 && Math.abs(dc) === 1) {
      if (!isKing && dr !== forward) {
        return { ok: false, error: 'Peças comuns avançam apenas para frente na diagonal.' };
      }
      board[to.r][to.c] = piece;
      board[from.r][from.c] = '.';
    } else if (Math.abs(dr) === 2 && Math.abs(dc) === 2) {
      const mr = from.r + dr / 2;
      const mc = from.c + dc / 2;
      if (!oppPieces.includes(board[mr][mc])) {
        return { ok: false, error: 'Salto de 2 casas só é permitido capturando peça adversária no meio!' };
      }
      board[to.r][to.c] = piece;
      board[from.r][from.c] = '.';
      board[mr][mc] = '.';
      const promoted = (isP1 && to.r === 0 && piece === 'p') || (!isP1 && to.r === 7 && piece === 'b');
      if (promoted) board[to.r][to.c] = isP1 ? 'P' : 'B';
      return { ok: true, captured: true, promoted };
    } else {
      return { ok: false, error: 'Movimento inválido. Jogue na diagonal (1 casa) ou capture saltando (2 casas).' };
    }

    const promoted = (isP1 && to.r === 0 && piece === 'p') || (!isP1 && to.r === 7 && piece === 'b');
    if (promoted) board[to.r][to.c] = isP1 ? 'P' : 'B';
    return { ok: true, captured: false, promoted };
  }

  private pickDamasBotMove(board: string[][]): { from: string; to: string; captured: boolean } | null {
    const toAlg = (r: number, c: number) => `${String.fromCharCode(65 + c)}${8 - r}`;
    const captures: Array<{ from: { r: number; c: number }; to: { r: number; c: number } }> = [];
    const normals: Array<{ from: { r: number; c: number }; to: { r: number; c: number } }> = [];

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = board[r][c];
        if (piece !== 'b' && piece !== 'B') continue;
        const dirs = piece === 'B' ? [-1, 1] : [1];
        for (const dr of dirs) {
          for (const dc of [-1, 1]) {
            const nr2 = r + dr * 2;
            const nc2 = c + dc * 2;
            const mr = r + dr;
            const mc = c + dc;
            if (nr2 >= 0 && nr2 < 8 && nc2 >= 0 && nc2 < 8 && board[nr2][nc2] === '.' && ['p', 'P'].includes(board[mr][mc])) {
              captures.push({ from: { r, c }, to: { r: nr2, c: nc2 } });
            }
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr][nc] === '.') {
              normals.push({ from: { r, c }, to: { r: nr, c: nc } });
            }
          }
        }
      }
    }

    const picked = captures[0] || normals[Math.floor(Math.random() * normals.length)];
    if (!picked) return null;
    this.tryDamasMove(board, false, picked.from, picked.to);
    return {
      from: toAlg(picked.from.r, picked.from.c),
      to: toAlg(picked.to.r, picked.to.c),
      captured: captures.length > 0 && picked === captures[0],
    };
  }

  private countDamasPieces(board: string[][]): { p1: number; p2: number } {
    let p1 = 0;
    let p2 = 0;
    for (const row of board) {
      for (const cell of row) {
        if (cell === 'p' || cell === 'P') p1++;
        if (cell === 'b' || cell === 'B') p2++;
      }
    }
    return { p1, p2 };
  }

  public async playDamas(
    tenantId: string,
    groupJid: string,
    senderJid: string,
    args: string[],
    targetJid?: string | null
  ): Promise<{ text: string; mentions: string[] }> {
    const a0 = stripAccents(args[0] || '');
    const session = await this.getActiveSession(tenantId, groupJid, 'damas');

    if (a0 === 'sair' || a0 === 'desistir' || a0 === 'cancelar') {
      if (session) {
        await this.updateSession(session.id, session.state, true);
        return { text: '🏳️ Partida de *Damas* encerrada.', mentions: [] };
      }
      return { text: '❌ Não há partida ativa de Damas.', mentions: [] };
    }

    const fromCoord = args[0] ? this.parseDamasCoord(args[0]) : null;
    const toCoord = args[1] ? this.parseDamasCoord(args[1]) : null;

    if (fromCoord && toCoord && session) {
      const st = session.state as { board: string[][]; p1: string; p2: string; turn: string };
      if (senderJid !== st.p1 && senderJid !== st.p2) {
        return { text: '⚠️ Você não está nesta partida de Damas.', mentions: [] };
      }
      if (senderJid !== st.turn) {
        const turnTag = st.turn === 'BOT' ? 'Bot' : `@${st.turn.split('@')[0].split(':')[0]}`;
        return { text: `⏳ Aguarde a jogada de *${turnTag}*!`, mentions: st.turn === 'BOT' ? [] : [st.turn] };
      }

      const isP1 = senderJid === st.p1;
      const move = this.tryDamasMove(st.board, isP1, fromCoord, toCoord);
      if (!move.ok) {
        return { text: `❌ ${move.error}`, mentions: [] };
      }

      const countsAfter = this.countDamasPieces(st.board);
      if (countsAfter.p2 === 0 || countsAfter.p1 === 0) {
        await this.updateSession(session.id, st, true);
        const wJid = countsAfter.p2 === 0 ? st.p1 : st.p2;
        const wTag = wJid === 'BOT' ? 'NexusWA Bot 🤖' : `@${wJid.split('@')[0].split(':')[0]}`;
        return {
          text: `🏁 *DAMAS — VITÓRIA!* 🏆\n\n${this.renderDamasBoard(st.board)}\n\nParabéns ${wTag}, venceu a partida!`,
          mentions: wJid === 'BOT' ? [] : [wJid],
        };
      }

      if (st.p2 === 'BOT') {
        const botMove = this.pickDamasBotMove(st.board);
        const countsBot = this.countDamasPieces(st.board);
        if (!botMove || countsBot.p1 === 0) {
          await this.updateSession(session.id, st, true);
          return {
            text: `🏁 *DAMAS — FIM!* 🏆\n\n${this.renderDamasBoard(st.board)}\n\n${
              countsBot.p1 === 0 ? '🤖 O Bot venceu!' : `🎉 Parabéns @${st.p1.split('@')[0].split(':')[0]}, você venceu o Bot!`
            }`,
            mentions: [st.p1],
          };
        }
        st.turn = st.p1;
        await this.updateSession(session.id, st, false);
        const p1Tag = `@${st.p1.split('@')[0].split(':')[0]}`;
        return {
          text:
            `⚫⚪ *DAMAS NO CHAT*\n` +
            `${move.captured ? '💥 Captura realizada!\n' : ''}🤖 Bot moveu: *${botMove.from} → ${botMove.to}*${botMove.captured ? ' (Capturou!)' : ''}\n\n` +
            `${this.renderDamasBoard(st.board)}\n\n` +
            `👉 Sua vez ${p1Tag}: \`!damas B6 A5\``,
          mentions: [st.p1],
        };
      }

      st.turn = isP1 ? st.p2 : st.p1;
      await this.updateSession(session.id, st, false);
      const nextTag = `@${st.turn.split('@')[0].split(':')[0]}`;
      return {
        text:
          `⚫⚪ *DAMAS NO CHAT*${move.captured ? ' (💥 Captura!)' : ''}${move.promoted ? ' (👑 DAMA!)' : ''}\n\n` +
          `${this.renderDamasBoard(st.board)}\n\n` +
          `👉 Vez de ${nextTag} (${st.turn === st.p1 ? '⚫ Pretas' : '⚪ Brancas'}): \`!damas Origem Destino\``,
        mentions: [st.turn],
      };
    }

    const vsBot = a0 === 'bot' || a0 === 'cpu' || a0 === 'solo';
    const opponent = vsBot ? 'BOT' : targetJid;
    if (!opponent || opponent === senderJid) {
      if (session) {
        const st = session.state;
        const turnTag = st.turn === 'BOT' ? 'Bot' : `@${st.turn.split('@')[0].split(':')[0]}`;
        return {
          text: `⚫⚪ *DAMAS EM ANDAMENTO*\n\n${this.renderDamasBoard(st.board)}\n\n👉 Vez de ${turnTag}: \`!damas B6 A5\` ou \`!damas sair\``,
          mentions: st.turn === 'BOT' ? [] : [st.turn],
        };
      }
      return {
        text: '♟️ *DAMAS NO CHAT (⚫ vs ⚪)*\n• Contra um amigo: `!damas @amigo`\n• Contra o Bot: `!damas bot`',
        mentions: [],
      };
    }

    const board = this.createInitialDamasBoard();
    await this.saveNewSession(tenantId, groupJid, 'damas', senderJid, {
      board,
      p1: senderJid,
      p2: opponent,
      turn: senderJid,
    }, 20);
    const p1Tag = `@${senderJid.split('@')[0].split(':')[0]}`;
    const p2Tag = opponent === 'BOT' ? 'NexusWA Bot 🤖' : `@${opponent.split('@')[0].split(':')[0]}`;
    return {
      text:
        `⚫⚪ *DAMAS INICIADO!*\n${p1Tag} (⚫ Pretas - baixo) vs ${p2Tag} (⚪ Brancas - topo)\n\n` +
        `${this.renderDamasBoard(board)}\n\n` +
        `👉 Começa com ${p1Tag}: exemplo \`!damas B6 A5\``,
      mentions: opponent === 'BOT' ? [senderJid] : [senderJid, opponent],
    };
  }

  // === AKINATOR INTERATIVO POR ÁRVORE DE PERGUNTAS (!akinator) ===
  public async playAkinator(
    tenantId: string,
    groupJid: string,
    senderJid: string,
    inputRaw: string
  ): Promise<string> {
    const kb: Array<{ name: string; universe: string; traits: Record<string, boolean> }> = [
      { name: 'Goku', universe: 'Dragon Ball', traits: { real: false, anime: true, poder: true, heroi: true, br: false, esporte: false, musica: false, game: false, cinema: false, vilao: false } },
      { name: 'Naruto Uzumaki', universe: 'Naruto', traits: { real: false, anime: true, poder: true, heroi: true, br: false, esporte: false, musica: false, game: false, cinema: false, vilao: false } },
      { name: 'Monkey D. Luffy', universe: 'One Piece', traits: { real: false, anime: true, poder: true, heroi: true, br: false, esporte: false, musica: false, game: false, cinema: false, vilao: false } },
      { name: 'Homem-Aranha', universe: 'Marvel', traits: { real: false, anime: false, poder: true, heroi: true, br: false, esporte: false, musica: false, game: false, cinema: true, vilao: false } },
      { name: 'Homem de Ferro', universe: 'Marvel', traits: { real: false, anime: false, poder: true, heroi: true, br: false, esporte: false, musica: false, game: false, cinema: true, vilao: false } },
      { name: 'Batman', universe: 'DC Comics', traits: { real: false, anime: false, poder: false, heroi: true, br: false, esporte: false, musica: false, game: false, cinema: true, vilao: false } },
      { name: 'Coringa', universe: 'DC Comics', traits: { real: false, anime: false, poder: false, heroi: false, br: false, esporte: false, musica: false, game: false, cinema: true, vilao: true } },
      { name: 'Darth Vader', universe: 'Star Wars', traits: { real: false, anime: false, poder: true, heroi: false, br: false, esporte: false, musica: false, game: false, cinema: true, vilao: true } },
      { name: 'Mario', universe: 'Nintendo', traits: { real: false, anime: false, poder: true, heroi: true, br: false, esporte: false, musica: false, game: true, cinema: false, vilao: false } },
      { name: 'Sonic', universe: 'SEGA', traits: { real: false, anime: false, poder: true, heroi: true, br: false, esporte: false, musica: false, game: true, cinema: true, vilao: false } },
      { name: 'Kratos', universe: 'God of War', traits: { real: false, anime: false, poder: true, heroi: true, br: false, esporte: false, musica: false, game: true, cinema: false, vilao: false } },
      { name: 'Pikachu', universe: 'Pokémon', traits: { real: false, anime: true, poder: true, heroi: true, br: false, esporte: false, musica: false, game: true, cinema: false, vilao: false } },
      { name: 'Chaves', universe: 'Série TV', traits: { real: false, anime: false, poder: false, heroi: false, br: false, esporte: false, musica: false, game: false, cinema: true, vilao: false } },
      { name: 'Neymar Jr.', universe: 'Futebol', traits: { real: true, anime: false, poder: false, heroi: false, br: true, esporte: true, musica: false, game: false, cinema: false, vilao: false } },
      { name: 'Pelé', universe: 'Futebol', traits: { real: true, anime: false, poder: false, heroi: false, br: true, esporte: true, musica: false, game: false, cinema: false, vilao: false } },
      { name: 'Cristiano Ronaldo', universe: 'Futebol', traits: { real: true, anime: false, poder: false, heroi: false, br: false, esporte: true, musica: false, game: false, cinema: false, vilao: false } },
      { name: 'Lionel Messi', universe: 'Futebol', traits: { real: true, anime: false, poder: false, heroi: false, br: false, esporte: true, musica: false, game: false, cinema: false, vilao: false } },
      { name: 'Anitta', universe: 'Música', traits: { real: true, anime: false, poder: false, heroi: false, br: true, esporte: false, musica: true, game: false, cinema: false, vilao: false } },
      { name: 'Freddie Mercury', universe: 'Queen', traits: { real: true, anime: false, poder: false, heroi: false, br: false, esporte: false, musica: true, game: false, cinema: false, vilao: false } },
      { name: 'Silvio Santos', universe: 'TV Brasileira', traits: { real: true, anime: false, poder: false, heroi: false, br: true, esporte: false, musica: false, game: false, cinema: false, vilao: false } },
      { name: 'Elon Musk', universe: 'Tecnologia', traits: { real: true, anime: false, poder: false, heroi: false, br: false, esporte: false, musica: false, game: false, cinema: false, vilao: false } },
      { name: 'Albert Einstein', universe: 'Ciência', traits: { real: true, anime: false, poder: false, heroi: false, br: false, esporte: false, musica: false, game: false, cinema: false, vilao: false } },
    ];

    const questions: Array<{ key: string; prompt: string }> = [
      { key: 'real', prompt: 'Seu personagem existe ou existiu na *vida real*?' },
      { key: 'anime', prompt: 'Ele(a) faz parte de algum *anime ou mangá*?' },
      { key: 'game', prompt: 'Ele(a) ficou famoso(a) em jogos de *videogame*?' },
      { key: 'cinema', prompt: 'Ele(a) aparece em *filmes ou séries de TV* famosos?' },
      { key: 'esporte', prompt: 'Ele(a) é famoso(a) por causa de algum *esporte* (ex: futebol)?' },
      { key: 'musica', prompt: 'Ele(a) é *cantor(a) ou músico*?' },
      { key: 'poder', prompt: 'Ele(a) possui *superpoderes ou habilidades especiais*?' },
      { key: 'br', prompt: 'Essa pessoa ou figura é *brasileira*?' },
      { key: 'vilao', prompt: 'Ele(a) é conhecido(a) como um *vilão / antagonista*?' },
      { key: 'heroi', prompt: 'Ele(a) atua como *herói / protagonista* de batalhas?' },
    ];

    const arg = stripAccents(inputRaw || '');
    const session = await this.getActiveSession(tenantId, groupJid, 'akinator');

    if (arg === 'sair' || arg === 'parar' || arg === 'cancelar') {
      if (session) await this.updateSession(session.id, session.state, true);
      return '🧞 Sessão do *Akinator* encerrada.';
    }

    if (session && (arg === 'acertei' || arg === 'acertou' || arg === 'errei' || arg === 'errou')) {
      const st = session.state as { rankedNames: string[]; guessIdx: number };
      if (arg === 'acertei' || arg === 'acertou') {
        await this.updateSession(session.id, st, true);
        return '🧞 *EU SABIA!* Ninguém escapa da lâmpada do Gênio! 😎✨';
      }
      const nextIdx = (st.guessIdx || 0) + 1;
      if (nextIdx < Math.min(3, st.rankedNames.length)) {
        st.guessIdx = nextIdx;
        await this.updateSession(session.id, st, false);
        const runner = kb.find((c) => c.name === st.rankedNames[nextIdx]);
        return `🤔 Hmm... deixa eu me concentrar melhor!\n\n🔮 Minha segunda aposta é: *${st.rankedNames[nextIdx]}*${runner ? ` (${runner.universe})` : ''}!\nAcertei agora? (\`!akinator acertei\` | \`!akinator errei\`)`;
      }
      await this.updateSession(session.id, st, true);
      return '😅 Dessa vez você venceu o Gênio! Me diga quem era usando `!akinator novo` para tentar outro!';
    }

    // Dica livre direta (frase com mais de 1 palavra que nao seja resposta)
    const isAnswerWord = ['sim', 's', 'nao', 'n', 'talvez', 'naosei', 'nao sei', 'provavelmente'].includes(arg);
    if (arg && !isAnswerWord && arg !== 'novo' && (!session || arg.includes(' '))) {
      const filtered = kb.filter(
        (c) =>
          (arg.includes('anime') ? c.traits.anime : true) &&
          (arg.includes('armadura') || arg.includes('marvel') ? c.universe === 'Marvel' : true) &&
          (arg.includes('futebol') || arg.includes('jogador') ? c.traits.esporte : true) &&
          (arg.includes('vilao') ? c.traits.vilao : true) &&
          (arg.includes('brasil') ? c.traits.br : true)
      );
      const pool = filtered.length ? filtered : kb;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      return `🧞 *O GÊNIO AKINATOR ANALISOU SUA DICA:*\n_"${inputRaw.trim()}"_\n\n🔮 Eu aposto em: *${pick.name}* (${pick.universe})!\nQuer jogar no modo completo por perguntas? Digite \`!akinator\`.`;
    }

    if (!session || arg === 'novo') {
      const scores: Record<string, number> = {};
      for (const c of kb) scores[c.name] = 0;
      const q0 = questions[0];
      await this.saveNewSession(
        tenantId,
        groupJid,
        'akinator',
        senderJid,
        { scores, asked: [q0.key], currentKey: q0.key, step: 1, rankedNames: [], guessIdx: 0 },
        10
      );
      return (
        `🧞 *AKINATOR INICIADO!* Pense em um personagem ou pessoa famosa.\n\n` +
        `*Pergunta 1:* ${q0.prompt}\n` +
        `Responda com: \`!akinator sim\` | \`!akinator nao\` | \`!akinator talvez\``
      );
    }

    if (!isAnswerWord) {
      const qCur = questions.find((q) => q.key === session.state.currentKey) || questions[0];
      return `🧞 *Pergunta ${session.state.step}:* ${qCur.prompt}\nResponda: \`!akinator sim\` | \`!akinator nao\` | \`!akinator talvez\``;
    }

    const st = session.state as {
      scores: Record<string, number>;
      asked: string[];
      currentKey: string;
      step: number;
      rankedNames: string[];
      guessIdx: number;
    };

    const weight = arg === 'sim' || arg === 's' ? 2 : arg === 'nao' || arg === 'n' ? -2 : 0;
    if (weight !== 0) {
      for (const c of kb) {
        const has = Boolean(c.traits[st.currentKey]);
        if ((weight > 0 && has) || (weight < 0 && !has)) {
          st.scores[c.name] = (st.scores[c.name] || 0) + 2;
        } else {
          st.scores[c.name] = (st.scores[c.name] || 0) - 2;
        }
      }
    }

    const ranked = [...kb].sort((a, b) => (st.scores[b.name] || 0) - (st.scores[a.name] || 0));
    const lead = (st.scores[ranked[0].name] || 0) - (st.scores[ranked[1].name] || 0);
    const remainingQuestions = questions.filter((q) => !st.asked.includes(q.key));

    if (st.step >= 7 || remainingQuestions.length === 0 || (st.step >= 4 && lead >= 4)) {
      st.rankedNames = ranked.slice(0, 5).map((r) => r.name);
      st.guessIdx = 0;
      await this.updateSession(session.id, st, false);
      return (
        `🧞 *A LÂMPADA BRILHOU! (${st.step} perguntas)*\n\n` +
        `🔮 Eu aposto que você pensou em:\n👉 *${ranked[0].name}* (${ranked[0].universe})!\n\n` +
        `Acertei? Digite \`!akinator acertei\` ou \`!akinator errei\``
      );
    }

    // Seleciona proxima pergunta que melhor divide os top 6 candidatos
    const topSlice = ranked.slice(0, 6);
    let bestQ = remainingQuestions[0];
    let bestBalance = 999;
    for (const q of remainingQuestions) {
      const trues = topSlice.filter((c) => c.traits[q.key]).length;
      const diff = Math.abs(topSlice.length / 2 - trues);
      if (diff < bestBalance) {
        bestBalance = diff;
        bestQ = q;
      }
    }

    st.step += 1;
    st.currentKey = bestQ.key;
    st.asked.push(bestQ.key);
    await this.updateSession(session.id, st, false);
    return `🧞 *Pergunta ${st.step}:* ${bestQ.prompt}\nResponda: \`!akinator sim\` | \`!akinator nao\` | \`!akinator talvez\``;
  }
}

export const gamesChatService = new GamesChatService();
