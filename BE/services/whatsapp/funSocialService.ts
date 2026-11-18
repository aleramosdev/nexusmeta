import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { socialGamesRepository } from '../../repositories/socialGamesRepository.js';
import { resilientFetch } from '../../shared/resilience/httpResilience.js';

class FunSocialService {
  private midiasData: Record<string, Array<{ img?: string; gif?: string }>> | null = null;
  private perfilData: { emojis?: Record<string, string>; elementosPerfil?: Record<string, string[]> } | null = null;

  private loadMidias(): Record<string, Array<{ img?: string; gif?: string }>> {
    if (this.midiasData) return this.midiasData;
    try {
      const p = path.resolve(process.cwd(), 'BE/data/modules/midias.json');
      if (fs.existsSync(p)) {
        this.midiasData = JSON.parse(fs.readFileSync(p, 'utf-8'));
        return this.midiasData!;
      }
    } catch {}
    this.midiasData = {};
    return {};
  }

  private loadPerfilData(): { emojis?: Record<string, string>; elementosPerfil?: Record<string, string[]> } {
    if (this.perfilData) return this.perfilData;
    try {
      const p = path.resolve(process.cwd(), 'BE/data/modules/cmdperfil.json');
      if (fs.existsSync(p)) {
        this.perfilData = JSON.parse(fs.readFileSync(p, 'utf-8'));
        return this.perfilData!;
      }
    } catch {}
    this.perfilData = {};
    return {};
  }

  public getMeterResult(category: string, targetName: string): { text: string; mediaUrl?: string; isGif?: boolean } {
    const pct = Math.floor(Math.random() * 101);
    const midias = this.loadMidias();
    const list = midias[category.toLowerCase()] || [];
    const pick = list.length ? list[Math.floor(Math.random() * list.length)] : null;
    const label = category.charAt(0).toUpperCase() + category.slice(1);
    return {
      text: `📊 *MEDIDOR DE ${label.toUpperCase()}*\nAlvo: *${targetName}*\nResultado: *${pct}%*`,
      mediaUrl: pick?.gif || pick?.img,
      isGif: Boolean(pick?.gif),
    };
  }

  public getAvailableMeterCategories(): string[] {
    return Object.keys(this.loadMidias());
  }

  public generateFunnyProfile(targetName: string): string {
    const data = this.loadPerfilData();
    const emojis = data.emojis || {};
    const elementos = data.elementosPerfil || {};
    const keys = Object.keys(elementos);
    if (!keys.length) return `👤 *Perfil de ${targetName}*: Pessoa misteriosa!`;

    const chosen = keys.sort(() => Math.random() - 0.5).slice(0, 5);
    const lines = [`🎭 *PERFIL ALEATÓRIO DE ${targetName.toUpperCase()}*\n`];
    for (const k of chosen) {
      const opts = elementos[k] || [];
      const val = opts[Math.floor(Math.random() * opts.length)] || 'Desconhecido';
      const em = emojis[k] || '✨';
      lines.push(`${em} *${k}:* ${val}`);
    }
    return lines.join('\n');
  }

  // === Relacionamento ===
  public async propose(
    tenantId: string,
    groupJid: string,
    fromJid: string,
    toJid: string,
    kind: 'dating' | 'married'
  ): Promise<string> {
    if (fromJid === toJid) return '😅 Você não pode namorar/casar consigo mesmo(a)!';
    const existing = await socialGamesRepository.findActiveRelationship(tenantId, groupJid, fromJid);
    if (existing && kind === 'dating') {
      return '💔 Você já está em um relacionamento neste grupo! Use `!divorciar` primeiro.';
    }

    await socialGamesRepository.insertRelationship({
      id: uuidv4(),
      tenantId,
      groupJid,
      fromJid,
      toJid,
      kind,
    });

    const a = `@${fromJid.split('@')[0].split(':')[0]}`;
    const b = `@${toJid.split('@')[0].split(':')[0]}`;
    if (kind === 'married') {
      return `💍 *CASAMENTO OFICIALIZADO!*\n${a} e ${b} agora estão casados(as) no grupo! Parabéns ao casal! 🥂`;
    }
    return `💘 *NOVO CASAL NO GRUPO!*\n${a} e ${b} começaram a namorar! ❤️`;
  }

  public async divorce(tenantId: string, groupJid: string, memberJid: string): Promise<string> {
    const affected = await socialGamesRepository.deleteRelationship(tenantId, groupJid, memberJid);
    return affected > 0
      ? '💔 Relacionamento encerrado. Agora você está livre!'
      : '🤷 Você não possui relacionamento ativo neste grupo.';
  }

  // === Futebol ao vivo (ESPN) ===
  public async getTodayMatches(): Promise<string> {
    try {
      const resp = await resilientFetch(
        'espn-brasileirao',
        'https://site.api.espn.com/apis/v2/sports/soccer/bra.1/scoreboard',
        {},
        { timeoutMs: 8000, retries: 1 }
      );
      if (!resp.ok) throw new Error('ESPN status');
      const data: any = await resp.json();
      const events: any[] = data?.events || [];
      if (!events.length) return '⚽ Nenhum jogo do Brasileirão encontrado para hoje na API.';
      const lines = ['⚽ *JOGOS DE HOJE (ESPN — Brasileirão):*\n'];
      for (const ev of events.slice(0, 10)) {
        const comp = ev.competitions?.[0];
        const home = comp?.competitors?.find((c: any) => c.homeAway === 'home');
        const away = comp?.competitors?.find((c: any) => c.homeAway === 'away');
        const status = ev.status?.type?.shortDetail || '';
        lines.push(
          `• *${home?.team?.shortDisplayName || 'Casa'}* ${home?.score ?? 0} x ${away?.score ?? 0} *${away?.team?.shortDisplayName || 'Fora'}* (${status})`
        );
      }
      return lines.join('\n');
    } catch {
      return '⚽ Não foi possível consultar os jogos ao vivo no momento.';
    }
  }
}

export const funSocialService = new FunSocialService();
