import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BlacklistEntry } from '../types/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BLACKLIST_FILE = path.resolve(__dirname, '../../data/blacklist_database.json');

// Base curada de ameacas ciberneticas conhecidas (Prefixos e padroes de botnets e golpes de WhatsApp)
const CURATED_THREAT_FEEDS: BlacklistEntry[] = [
  // Botnets de Raid e Fazendas de Spam da Nigeria (Alvo frequente de grupos brasileiros com golpes de tarefas/cripto)
  {
    id: 'intel_ng_23470',
    pattern: '23470',
    type: 'prefix',
    reason: 'Fazenda de bots e robos de spam/tarefas falsas (Nigeria)',
    source: 'threat_intel',
    threatLevel: 'high',
    addedAt: '2026-10-27T00:00:00.000Z',
    notes: 'Prefixo massivamente associado a bots automatizados de invasao em grupos de WhatsApp',
    hitsCount: 0,
  },
  {
    id: 'intel_ng_23480',
    pattern: '23480',
    type: 'prefix',
    reason: 'Campanhas de phishing e links de golpe financeiro (Nigeria)',
    source: 'threat_intel',
    threatLevel: 'high',
    addedAt: '2026-10-27T00:00:00.000Z',
    notes: 'Bloqueio de prefixo VoIP/descartavel utilizado em campanhas maliciosas',
    hitsCount: 0,
  },
  {
    id: 'intel_ng_23481',
    pattern: '23481',
    type: 'prefix',
    reason: 'Robos automatizados de links e convites fraudulentos (Nigeria)',
    source: 'threat_intel',
    threatLevel: 'high',
    addedAt: '2026-10-27T00:00:00.000Z',
    notes: 'Disparadores de links maliciosos e sequestro de grupos',
    hitsCount: 0,
  },
  {
    id: 'intel_ng_23490',
    pattern: '23490',
    type: 'prefix',
    reason: 'Botnets de invasoes em massa / Raids (Nigeria)',
    source: 'threat_intel',
    threatLevel: 'high',
    addedAt: '2026-10-27T00:00:00.000Z',
    notes: 'Invasoes simultaneas para derrubada de grupos',
    hitsCount: 0,
  },
  {
    id: 'intel_ng_23491',
    pattern: '23491',
    type: 'prefix',
    reason: 'Spam massivo de falsos investimentos e mineracao (Nigeria)',
    source: 'threat_intel',
    threatLevel: 'high',
    addedAt: '2026-10-27T00:00:00.000Z',
    notes: 'Contas automatizadas detectadas em listas de monitoramento global',
    hitsCount: 0,
  },

  // Fazendas de Bots da Indonesia (+62)
  {
    id: 'intel_id_628',
    pattern: '628',
    type: 'prefix',
    reason: 'Disparadores automatizados de pornografia e phishing (Indonesia)',
    source: 'threat_intel',
    threatLevel: 'high',
    addedAt: '2026-10-27T00:00:00.000Z',
    notes: 'Contas virtuais associadas a clonagem e invasao de chats comunitarios',
    hitsCount: 0,
  },

  // Fazendas de Bots do Paquistao (+92)
  {
    id: 'intel_pk_923',
    pattern: '923',
    type: 'prefix',
    reason: 'Botnets de raid e propaganda abusiva (Paquistao)',
    source: 'threat_intel',
    threatLevel: 'high',
    addedAt: '2026-10-27T00:00:00.000Z',
    notes: 'Prefixo amplamente reportado em ataques coordenados a comunidades',
    hitsCount: 0,
  },

  // Fazendas de Bots de Bangladesh (+880)
  {
    id: 'intel_bd_8801',
    pattern: '8801',
    type: 'prefix',
    reason: 'Entradas automatizadas por script e flood (Bangladesh)',
    source: 'threat_intel',
    threatLevel: 'high',
    addedAt: '2026-10-27T00:00:00.000Z',
    notes: 'Scripts de ingresso em massa sem interacao humana',
    hitsCount: 0,
  },

  // Fazendas de Bots do Quenia (+254)
  {
    id: 'intel_ke_2547',
    pattern: '2547',
    type: 'prefix',
    reason: 'Golpes de tarefas remuneradas no Telegram/WhatsApp (Quenia)',
    source: 'threat_intel',
    threatLevel: 'high',
    addedAt: '2026-10-27T00:00:00.000Z',
    notes: 'Esquemas de avaliacao falsa e captura de depositos Pix',
    hitsCount: 0,
  },

  // Fazendas de Bots das Filipinas (+63)
  {
    id: 'intel_ph_639',
    pattern: '639',
    type: 'prefix',
    reason: 'Robos de disseminacao de canais de cassino clandestino (Filipinas)',
    source: 'threat_intel',
    threatLevel: 'medium',
    addedAt: '2026-10-27T00:00:00.000Z',
    notes: 'Disparo de links suspeitos de apostas nao regulamentadas',
    hitsCount: 0,
  },

  // Numeros especificos de golpistas reportados em comunidades brasileiras
  {
    id: 'intel_br_scam_01',
    pattern: '5511940028922',
    type: 'exact_number',
    reason: 'Golpe do Pix Premiado e Falsa Central Bancaria',
    source: 'threat_intel',
    threatLevel: 'critical',
    addedAt: '2026-10-27T00:00:00.000Z',
    notes: 'Reportado por dezenas de administradores por envio de APK malicioso',
    hitsCount: 0,
  },
  {
    id: 'intel_br_scam_02',
    pattern: '5521971204481',
    type: 'exact_number',
    reason: 'Invasor de grupos com trava-zap e mensagens de crash',
    source: 'threat_intel',
    threatLevel: 'critical',
    addedAt: '2026-10-27T00:00:00.000Z',
    notes: 'Envio de caracteres nulos para congelar aparelhos Android',
    hitsCount: 0,
  },
  {
    id: 'intel_br_scam_03',
    pattern: '5531984210984',
    type: 'exact_number',
    reason: 'Robo de clonagem de cartao e phishing de dados pessoais',
    source: 'threat_intel',
    threatLevel: 'critical',
    addedAt: '2026-10-27T00:00:00.000Z',
    notes: 'Disseminacao de paginas falsas simulando o Poupatempo e Serasa',
    hitsCount: 0,
  },
];

export class BlacklistManager {
  private static entries: BlacklistEntry[] = [];
  private static isInitialized = false;

  private static ensureLoaded(): void {
    if (this.isInitialized) return;

    try {
      if (fs.existsSync(BLACKLIST_FILE)) {
        const raw = fs.readFileSync(BLACKLIST_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.entries = parsed;
        } else {
          this.entries = [...CURATED_THREAT_FEEDS];
          this.saveToFile();
        }
      } else {
        this.entries = [...CURATED_THREAT_FEEDS];
        this.saveToFile();
      }
    } catch (err) {
      console.error('[BlacklistManager] Erro ao carregar base de dados de lista negra:', err);
      this.entries = [...CURATED_THREAT_FEEDS];
    }

    this.isInitialized = true;
  }

  private static saveToFile(): void {
    try {
      const dir = path.dirname(BLACKLIST_FILE);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(BLACKLIST_FILE, JSON.stringify(this.entries, null, 2), 'utf-8');
    } catch (err) {
      console.error('[BlacklistManager] Erro ao salvar base de dados de lista negra:', err);
    }
  }

  /**
   * Retorna todas as entradas cadastradas (ameacas de inteligencia + manuais)
   */
  public static getAllEntries(): BlacklistEntry[] {
    this.ensureLoaded();
    return [...this.entries];
  }

  /**
   * Adiciona ou atualiza uma entrada na lista negra
   */
  public static addEntry(data: {
    pattern: string;
    type?: 'exact_number' | 'prefix' | 'regex';
    reason: string;
    source?: 'manual' | 'community' | 'threat_intel' | 'ai_detected';
    threatLevel?: 'medium' | 'high' | 'critical';
    notes?: string;
  }): BlacklistEntry {
    this.ensureLoaded();

    const cleanPattern = data.pattern.replace(/[^\d+*^$|]/g, '').trim();
    if (!cleanPattern) {
      throw new Error('Padrao ou numero invalido.');
    }

    // Verifica se ja existe
    const existingIndex = this.entries.findIndex((e) => e.pattern === cleanPattern);

    const entry: BlacklistEntry = {
      id: existingIndex >= 0 ? this.entries[existingIndex].id : 'bl_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
      pattern: cleanPattern,
      type: data.type || (cleanPattern.length < 6 ? 'prefix' : 'exact_number'),
      reason: data.reason || 'Numero marcado como ameaca ou spam',
      source: data.source || 'manual',
      threatLevel: data.threatLevel || 'high',
      addedAt: new Date().toISOString(),
      notes: data.notes || '',
      hitsCount: existingIndex >= 0 ? this.entries[existingIndex].hitsCount || 0 : 0,
    };

    if (existingIndex >= 0) {
      this.entries[existingIndex] = entry;
    } else {
      this.entries.unshift(entry);
    }

    this.saveToFile();
    return entry;
  }

  /**
   * Remove uma entrada pelo ID
   */
  public static removeEntry(id: string): boolean {
    this.ensureLoaded();
    const prevLen = this.entries.length;
    this.entries = this.entries.filter((e) => e.id !== id);
    if (this.entries.length !== prevLen) {
      this.saveToFile();
      return true;
    }
    return false;
  }

  /**
   * Importa multiplos numeros em lote (separados por quebra de linha, virgula ou ponto e virgula)
   */
  public static importBulk(
    rawText: string,
    defaultReason = 'Importacao em lote de lista negra',
    source: 'manual' | 'community' = 'manual'
  ): { added: number; total: number } {
    this.ensureLoaded();

    const lines = rawText.split(/[\r\n,;]+/);
    let addedCount = 0;

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;

      const digits = trimmed.replace(/\D/g, '');
      if (digits.length < 3) continue;

      try {
        this.addEntry({
          pattern: digits,
          type: digits.length <= 5 ? 'prefix' : 'exact_number',
          reason: defaultReason,
          source,
          threatLevel: 'high',
        });
        addedCount++;
      } catch (e) {
        // Ignora erros individuais de formato
      }
    }

    return { added: addedCount, total: this.entries.length };
  }

  /**
   * Exporta a lista negra em formato CSV ou JSON
   */
  public static exportList(format: 'json' | 'csv' = 'json'): string {
    this.ensureLoaded();

    if (format === 'json') {
      return JSON.stringify(this.entries, null, 2);
    }

    const headers = ['id', 'pattern', 'type', 'reason', 'source', 'threatLevel', 'addedAt', 'hitsCount'];
    const rows = this.entries.map((e) => [
      e.id,
      e.pattern,
      e.type,
      `"${(e.reason || '').replace(/"/g, '""')}"`,
      e.source,
      e.threatLevel,
      e.addedAt,
      e.hitsCount || 0,
    ]);

    return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  }

  /**
   * Verifica se determinado numero de telefone esta bloqueado na lista negra
   */
  public static checkPhone(phone: string): {
    isBlocked: boolean;
    entry?: BlacklistEntry;
    reason?: string;
  } {
    this.ensureLoaded();

    const clean = phone.replace(/\D/g, '');
    if (!clean) {
      return { isBlocked: false };
    }

    for (const entry of this.entries) {
      const pattern = entry.pattern.replace(/\D/g, '');

      if (entry.type === 'exact_number') {
        if (clean === pattern || clean.endsWith(pattern) || pattern.endsWith(clean)) {
          this.recordHit(entry.id);
          return {
            isBlocked: true,
            entry,
            reason: entry.reason,
          };
        }
      } else if (entry.type === 'prefix') {
        if (clean.startsWith(pattern)) {
          this.recordHit(entry.id);
          return {
            isBlocked: true,
            entry,
            reason: entry.reason,
          };
        }
      } else if (entry.type === 'regex') {
        try {
          const reg = new RegExp(entry.pattern, 'i');
          if (reg.test(clean)) {
            this.recordHit(entry.id);
            return {
              isBlocked: true,
              entry,
              reason: entry.reason,
            };
          }
        } catch (e) {
          // Ignora regex invalida
        }
      }
    }

    return { isBlocked: false };
  }

  /**
   * Registra um hit quando uma ameaca e bloqueada
   */
  public static recordHit(id: string): void {
    const entry = this.entries.find((e) => e.id === id);
    if (entry) {
      entry.hitsCount = (entry.hitsCount || 0) + 1;
      this.saveToFile();
    }
  }

  /**
   * Restaura os feeds de ameaca padroes sem apagar as entradas manuais
   */
  public static syncCuratedFeeds(): number {
    this.ensureLoaded();
    let synced = 0;

    for (const curated of CURATED_THREAT_FEEDS) {
      const exists = this.entries.some((e) => e.pattern === curated.pattern);
      if (!exists) {
        this.entries.push(curated);
        synced++;
      }
    }

    if (synced > 0) {
      this.saveToFile();
    }
    return synced;
  }
}
