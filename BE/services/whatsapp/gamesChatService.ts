import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../../BD/connection.js';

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
    const rows = await query<any>(
      `SELECT id, player_jid, state_json FROM group_game_sessions
       WHERE tenant_id = ? AND group_jid = ? AND game_type = ? AND status = 'active' AND expires_at > NOW()
       ORDER BY created_at DESC LIMIT 1`,
      [tenantId, groupJid, gameType]
    );
    if (!rows.length) return null;
    return { id: rows[0].id, playerJid: rows[0].player_jid, state: JSON.parse(rows[0].state_json || '{}') };
  }

  private async saveNewSession(
    tenantId: string,
    groupJid: string,
    gameType: string,
    playerJid: string | null,
    state: any,
    minutes = 10
  ): Promise<void> {
    await exec(
      `UPDATE group_game_sessions SET status = 'finished' WHERE tenant_id = ? AND group_jid = ? AND game_type = ? AND status = 'active'`,
      [tenantId, groupJid, gameType]
    );
    await exec(
      `INSERT INTO group_game_sessions (id, tenant_id, group_jid, game_type, player_jid, state_json, status, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', DATE_ADD(NOW(), INTERVAL ? MINUTE))`,
      [uuidv4(), tenantId, groupJid, gameType, playerJid, JSON.stringify(state), minutes]
    );
  }

  private async updateSession(id: string, state: any, finished = false): Promise<void> {
    await exec(
      `UPDATE group_game_sessions SET state_json = ?, status = ? WHERE id = ?`,
      [JSON.stringify(state), finished ? 'finished' : 'active', id]
    );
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
    await exec(
      `UPDATE group_raffles SET status = 'cancelled' WHERE tenant_id = ? AND group_jid = ? AND status = 'open'`,
      [tenantId, groupJid]
    );
    await exec(
      `INSERT INTO group_raffles (id, tenant_id, group_jid, title, prize, created_by, participants_json, status)
       VALUES (?, ?, ?, ?, ?, ?, '[]', 'open')`,
      [uuidv4(), tenantId, groupJid, title || 'Sorteio do Grupo', prize || 'Prêmio Surpresa', createdBy]
    );
    return `🎁 *SORTEIO ABERTO!*\nTítulo: *${title || 'Sorteio do Grupo'}*\nPrêmio: *${prize || 'Prêmio Surpresa'}*\n\nDigite \`!participar\` para entrar! (Admin usa \`!sortear\` para finalizar)`;
  }

  public async joinRaffle(tenantId: string, groupJid: string, memberJid: string): Promise<string> {
    const rows = await query<any>(
      `SELECT id, participants_json FROM group_raffles WHERE tenant_id = ? AND group_jid = ? AND status = 'open' ORDER BY created_at DESC LIMIT 1`,
      [tenantId, groupJid]
    );
    if (!rows.length) return '❌ Não há nenhum sorteio aberto neste grupo no momento.';
    const list: string[] = JSON.parse(rows[0].participants_json || '[]');
    if (list.includes(memberJid)) return '⚠️ Você já está participando deste sorteio!';
    list.push(memberJid);
    await exec(`UPDATE group_raffles SET participants_json = ? WHERE id = ?`, [JSON.stringify(list), rows[0].id]);
    return `✅ Participação confirmada! Total de participantes: *${list.length}*`;
  }

  public async drawRaffle(tenantId: string, groupJid: string): Promise<{ text: string; winnerJid?: string }> {
    const rows = await query<any>(
      `SELECT id, title, prize, participants_json FROM group_raffles WHERE tenant_id = ? AND group_jid = ? AND status = 'open' ORDER BY created_at DESC LIMIT 1`,
      [tenantId, groupJid]
    );
    if (!rows.length) return { text: '❌ Não há sorteio aberto para sortear.' };
    const list: string[] = JSON.parse(rows[0].participants_json || '[]');
    if (!list.length) return { text: '❌ Ninguém participou do sorteio ainda.' };
    const winner = list[Math.floor(Math.random() * list.length)];
    await exec(`UPDATE group_raffles SET status = 'drawn', winner_jid = ? WHERE id = ?`, [winner, rows[0].id]);
    const mentionTag = `@${winner.split('@')[0].split(':')[0]}`;
    return {
      text: `🎉 *RESULTADO DO SORTEIO!*\nPrêmio: *${rows[0].prize}*\nParticipantes: ${list.length}\n\n🏆 Vencedor(a): ${mentionTag}!`,
      winnerJid: winner,
    };
  }
}

export const gamesChatService = new GamesChatService();
