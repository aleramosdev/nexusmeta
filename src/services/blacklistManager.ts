import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import type { BlacklistEntry } from '../types/index.js';
import { query } from '../database/connection.js';
import { resolvePhoneNumberDetails } from '../utils/phoneIntelligence.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BLACKLIST_FILE = path.resolve(__dirname, '../../data/blacklist_database.json');

// Base curada de ameacas ciberneticas conhecidas (Prefixos e padroes de botnets e golpes de WhatsApp)
const CURATED_THREAT_FEEDS: BlacklistEntry[] = [
  // Botnets de Raid e Fazendas de Spam da Nigeria (Alvo frequente de grupos brasileiros com golpes de tarefas/cripto)
  {
    id: 'intel_ng_23470',
    pattern: '23470',
    phone: '23470',
    name: 'Botnet Nigeria (+23470)',
    type: 'prefix',
    countryCode: '234',
    countryName: 'Nigeria',
    stateRegion: 'Nigeria (Regiao Critica de Botnets/Spam)',
    carrierOrOrigin: 'Prefixo Internacional de Alto Risco / Possivel VoIP',
    riskScore: 95,
    reason: 'Fazenda de bots e robos de spam/tarefas falsas (Nigeria)',
    source: 'threat_intel',
    threatLevel: 'critical',
    addedAt: '2026-10-27T00:00:00.000Z',
    notes: 'Prefixo massivamente associado a bots automatizados de invasao em grupos de WhatsApp',
    hitsCount: 0,
  },
  {
    id: 'intel_ng_23480',
    pattern: '23480',
    phone: '23480',
    name: 'Botnet Nigeria (+23480)',
    type: 'prefix',
    countryCode: '234',
    countryName: 'Nigeria',
    stateRegion: 'Nigeria (Regiao Critica de Botnets/Spam)',
    carrierOrOrigin: 'Prefixo Internacional de Alto Risco / Possivel VoIP',
    riskScore: 95,
    reason: 'Campanhas de phishing e links de golpe financeiro (Nigeria)',
    source: 'threat_intel',
    threatLevel: 'critical',
    addedAt: '2026-10-27T00:00:00.000Z',
    notes: 'Bloqueio de prefixo VoIP/descartavel utilizado em campanhas maliciosas',
    hitsCount: 0,
  },
  {
    id: 'intel_ng_23481',
    pattern: '23481',
    phone: '23481',
    name: 'Robos Nigeria (+23481)',
    type: 'prefix',
    countryCode: '234',
    countryName: 'Nigeria',
    stateRegion: 'Nigeria (Regiao Critica de Botnets/Spam)',
    carrierOrOrigin: 'Prefixo Internacional de Alto Risco / Possivel VoIP',
    riskScore: 95,
    reason: 'Robos automatizados de links e convites fraudulentos (Nigeria)',
    source: 'threat_intel',
    threatLevel: 'critical',
    addedAt: '2026-10-27T00:00:00.000Z',
    notes: 'Disparadores de links maliciosos e sequestro de grupos',
    hitsCount: 0,
  },
  {
    id: 'intel_ng_23490',
    pattern: '23490',
    phone: '23490',
    name: 'Raid Nigeria (+23490)',
    type: 'prefix',
    countryCode: '234',
    countryName: 'Nigeria',
    stateRegion: 'Nigeria (Regiao Critica de Botnets/Spam)',
    carrierOrOrigin: 'Prefixo Internacional de Alto Risco / Possivel VoIP',
    riskScore: 95,
    reason: 'Botnets de invasoes em massa / Raids (Nigeria)',
    source: 'threat_intel',
    threatLevel: 'critical',
    addedAt: '2026-10-27T00:00:00.000Z',
    notes: 'Invasoes simultaneas para derrubada de grupos',
    hitsCount: 0,
  },
  {
    id: 'intel_ng_23491',
    pattern: '23491',
    phone: '23491',
    name: 'Spam Nigeria (+23491)',
    type: 'prefix',
    countryCode: '234',
    countryName: 'Nigeria',
    stateRegion: 'Nigeria (Regiao Critica de Botnets/Spam)',
    carrierOrOrigin: 'Prefixo Internacional de Alto Risco / Possivel VoIP',
    riskScore: 95,
    reason: 'Spam massivo de falsos investimentos e mineracao (Nigeria)',
    source: 'threat_intel',
    threatLevel: 'critical',
    addedAt: '2026-10-27T00:00:00.000Z',
    notes: 'Contas automatizadas detectadas em listas de monitoramento global',
    hitsCount: 0,
  },

  // Fazendas de Bots da Indonesia (+62)
  {
    id: 'intel_id_628',
    pattern: '628',
    phone: '628',
    name: 'Spambots Indonesia (+628)',
    type: 'prefix',
    countryCode: '62',
    countryName: 'Indonesia',
    stateRegion: 'Indonesia (Regiao Critica de Botnets/Spam)',
    carrierOrOrigin: 'Prefixo Internacional de Alto Risco / Possivel VoIP',
    riskScore: 90,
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
    phone: '923',
    name: 'Raid Paquistao (+923)',
    type: 'prefix',
    countryCode: '92',
    countryName: 'Paquistao',
    stateRegion: 'Paquistao (Regiao Critica de Botnets/Spam)',
    carrierOrOrigin: 'Prefixo Internacional de Alto Risco / Possivel VoIP',
    riskScore: 90,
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
    phone: '8801',
    name: 'Spam Bangladesh (+8801)',
    type: 'prefix',
    countryCode: '880',
    countryName: 'Bangladesh',
    stateRegion: 'Bangladesh (Regiao Critica de Botnets/Spam)',
    carrierOrOrigin: 'Prefixo Internacional de Alto Risco / Possivel VoIP',
    riskScore: 85,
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
    phone: '2547',
    name: 'Tarefas Quenia (+2547)',
    type: 'prefix',
    countryCode: '254',
    countryName: 'Quenia',
    stateRegion: 'Quenia (Regiao Critica de Botnets/Spam)',
    carrierOrOrigin: 'Prefixo Internacional de Alto Risco / Possivel VoIP',
    riskScore: 85,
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
    phone: '639',
    name: 'Cassino Filipinas (+639)',
    type: 'prefix',
    countryCode: '63',
    countryName: 'Filipinas',
    stateRegion: 'Filipinas (Regiao Critica de Botnets/Spam)',
    carrierOrOrigin: 'Prefixo Internacional de Alto Risco / Possivel VoIP',
    riskScore: 80,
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
    phone: '5511940028922',
    name: 'Falsa Central Pix',
    type: 'exact_number',
    countryCode: '55',
    countryName: 'Brasil',
    stateRegion: 'SP (DDD 11) - Sao Paulo - Capital / Regiao Metropolitana',
    carrierOrOrigin: 'Telefonia Movel Nacional (9 Digitos)',
    riskScore: 100,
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
    phone: '5521971204481',
    name: 'Trava-Zap Invasor',
    type: 'exact_number',
    countryCode: '55',
    countryName: 'Brasil',
    stateRegion: 'RJ (DDD 21) - Rio de Janeiro - Capital / Grande Rio / Niteroi',
    carrierOrOrigin: 'Telefonia Movel Nacional (9 Digitos)',
    riskScore: 100,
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
    phone: '5531984210984',
    name: 'Phishing Serasa/Poupatempo',
    type: 'exact_number',
    countryCode: '55',
    countryName: 'Brasil',
    stateRegion: 'MG (DDD 31) - Minas Gerais - Belo Horizonte / Regiao Metropolitana',
    carrierOrOrigin: 'Telefonia Movel Nacional (9 Digitos)',
    riskScore: 100,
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
  private static isDbSyncInProgress = false;

  public static async initFromDatabase(): Promise<void> {
    try {
      this.ensureLocalLoaded();

      const rows: any[] = await query(`
        SELECT 
          id, phone, name, profile_picture_url, country_code, country_name,
          state_region, carrier_or_origin, risk_score, threat_level, reason,
          source, evidence_details, reported_by_username, hits_count, created_at
        FROM global_blacklist
        ORDER BY created_at DESC
      `);

      if (Array.isArray(rows) && rows.length > 0) {
        const dbEntries: BlacklistEntry[] = rows.map((r) => ({
          id: r.id,
          pattern: r.phone,
          phone: r.phone,
          name: r.name || undefined,
          profilePictureUrl: r.profile_picture_url || undefined,
          type: r.phone.length <= 5 ? 'prefix' : 'exact_number',
          countryCode: r.country_code || undefined,
          countryName: r.country_name || undefined,
          stateRegion: r.state_region || undefined,
          carrierOrOrigin: r.carrier_or_origin || undefined,
          riskScore: Number(r.risk_score || 80),
          threatLevel: (r.threat_level as any) || 'high',
          reason: r.reason || 'Lista Negra Global',
          source: (r.source as any) || 'community',
          addedAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
          evidenceDetails: r.evidence_details || undefined,
          reportedBy: r.reported_by_username || undefined,
          hitsCount: Number(r.hits_count || 0),
        }));

        this.entries = dbEntries;
        this.saveToFile();
        this.isInitialized = true;
        console.log(`[BlacklistManager] Carregadas ${dbEntries.length} entradas da tabela global_blacklist no MySQL.`);
        return;
      }

      // Se o banco estiver vazio, migra os feeds curados e o arquivo local para o MySQL
      console.log('[BlacklistManager] Tabela global_blacklist vazia. Migrando dados curados para o MySQL...');
      for (const item of this.entries) {
        await this.persistEntryToDatabase(item).catch(() => {});
      }
    } catch (err: any) {
      console.warn('[BlacklistManager] Aviso ao sincronizar com MySQL (usando cache local):', err?.message || err);
    }
  }

  private static ensureLocalLoaded(): void {
    if (this.isInitialized && this.entries.length > 0) return;

    try {
      if (fs.existsSync(BLACKLIST_FILE)) {
        const raw = fs.readFileSync(BLACKLIST_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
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
      console.error('[BlacklistManager] Erro ao carregar base local de lista negra:', err);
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
      console.error('[BlacklistManager] Erro ao salvar base local de lista negra:', err);
    }
  }

  private static async persistEntryToDatabase(entry: BlacklistEntry): Promise<void> {
    try {
      await query(
        `INSERT INTO global_blacklist (
          id, phone, name, profile_picture_url, country_code, country_name,
          state_region, carrier_or_origin, risk_score, threat_level, reason,
          source, evidence_details, reported_by_username, hits_count
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          name = COALESCE(VALUES(name), name),
          profile_picture_url = COALESCE(VALUES(profile_picture_url), profile_picture_url),
          country_code = VALUES(country_code),
          country_name = VALUES(country_name),
          state_region = VALUES(state_region),
          carrier_or_origin = VALUES(carrier_or_origin),
          risk_score = VALUES(risk_score),
          threat_level = VALUES(threat_level),
          reason = VALUES(reason),
          evidence_details = COALESCE(VALUES(evidence_details), evidence_details),
          hits_count = VALUES(hits_count)`,
        [
          entry.id,
          entry.phone || entry.pattern,
          entry.name || null,
          entry.profilePictureUrl || null,
          entry.countryCode || null,
          entry.countryName || null,
          entry.stateRegion || null,
          entry.carrierOrOrigin || null,
          entry.riskScore || 80,
          entry.threatLevel || 'high',
          entry.reason || 'Ameaca detectada',
          entry.source || 'manual',
          entry.evidenceDetails || entry.notes || null,
          entry.reportedBy || null,
          entry.hitsCount || 0,
        ]
      );
    } catch (dbErr: any) {
      // Ignora erro se MySQL nao estiver disponivel momentaneamente
    }
  }

  /**
   * Retorna todas as entradas cadastradas
   */
  public static getAllEntries(): BlacklistEntry[] {
    this.ensureLocalLoaded();
    return [...this.entries];
  }

  /**
   * Adiciona ou atualiza uma entrada na lista negra global compartilhada
   */
  public static addEntry(data: {
    pattern: string;
    phone?: string;
    name?: string;
    profilePictureUrl?: string;
    type?: 'exact_number' | 'prefix' | 'regex';
    reason: string;
    source?: 'manual' | 'community' | 'threat_intel' | 'ai_detected' | 'auto_ban';
    threatLevel?: 'medium' | 'high' | 'critical';
    notes?: string;
    evidenceDetails?: string;
    reportedBy?: string;
    countryCode?: string;
    countryName?: string;
    stateRegion?: string;
    carrierOrOrigin?: string;
    riskScore?: number;
  }): BlacklistEntry {
    this.ensureLocalLoaded();

    const rawInput = (data.phone || data.pattern).trim();
    const cleanPattern = rawInput.replace(/[^\d+*^$|]/g, '').trim();
    if (!cleanPattern) {
      throw new Error('Padrao ou numero invalido.');
    }

    // Resolucao de inteligencia geografica e operadora
    const intel = resolvePhoneNumberDetails(cleanPattern);

    // Verifica se ja existe
    const existingIndex = this.entries.findIndex((e) => e.pattern === cleanPattern || (e.phone && e.phone === cleanPattern));

    const id = existingIndex >= 0 
      ? this.entries[existingIndex].id 
      : (crypto.randomUUID ? crypto.randomUUID() : 'bl_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7));

    const entry: BlacklistEntry = {
      id,
      pattern: cleanPattern,
      phone: cleanPattern,
      name: data.name || (existingIndex >= 0 ? this.entries[existingIndex].name : undefined) || intel.countryName,
      profilePictureUrl: data.profilePictureUrl || (existingIndex >= 0 ? this.entries[existingIndex].profilePictureUrl : undefined),
      type: data.type || (cleanPattern.length < 6 ? 'prefix' : 'exact_number'),
      countryCode: data.countryCode || intel.countryCode,
      countryName: data.countryName || intel.countryName,
      stateRegion: data.stateRegion || intel.stateRegion,
      carrierOrOrigin: data.carrierOrOrigin || intel.carrierOrOrigin,
      riskScore: data.riskScore !== undefined ? data.riskScore : intel.riskScore,
      reason: data.reason || 'Numero marcado como ameaca ou spam',
      source: data.source || 'manual',
      threatLevel: data.threatLevel || intel.suggestedThreatLevel || 'high',
      addedAt: new Date().toISOString(),
      notes: data.notes || intel.notes || '',
      evidenceDetails: data.evidenceDetails || data.notes || '',
      reportedBy: data.reportedBy || 'admin',
      hitsCount: existingIndex >= 0 ? this.entries[existingIndex].hitsCount || 0 : 0,
    };

    if (existingIndex >= 0) {
      this.entries[existingIndex] = entry;
    } else {
      this.entries.unshift(entry);
    }

    this.saveToFile();
    // Persiste assincronamente no MySQL global_blacklist
    this.persistEntryToDatabase(entry).catch(() => {});

    return entry;
  }

  /**
   * Remove uma entrada pelo ID ou Telefone da base global
   */
  public static removeEntry(idOrPhone: string): boolean {
    this.ensureLocalLoaded();
    const clean = idOrPhone.replace(/\D/g, '');
    const prevLen = this.entries.length;

    this.entries = this.entries.filter((e) => e.id !== idOrPhone && e.pattern !== idOrPhone && (!clean || e.phone !== clean));

    if (this.entries.length !== prevLen) {
      this.saveToFile();
      // Remove do banco de dados MySQL
      query('DELETE FROM global_blacklist WHERE id = ? OR phone = ?', [idOrPhone, clean || idOrPhone]).catch(() => {});
      return true;
    }
    return false;
  }

  /**
   * Importa multiplos numeros em lote
   */
  public static importBulk(
    rawText: string,
    defaultReason = 'Importacao em lote de lista negra',
    source: 'manual' | 'community' = 'manual',
    reportedBy?: string
  ): { added: number; total: number } {
    this.ensureLocalLoaded();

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
          phone: digits,
          type: digits.length <= 5 ? 'prefix' : 'exact_number',
          reason: defaultReason,
          source,
          threatLevel: 'high',
          reportedBy,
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
    this.ensureLocalLoaded();

    if (format === 'json') {
      return JSON.stringify(this.entries, null, 2);
    }

    const headers = [
      'id', 'phone', 'name', 'countryCode', 'countryName', 'stateRegion',
      'carrierOrOrigin', 'riskScore', 'type', 'reason', 'source', 'threatLevel', 'addedAt', 'hitsCount'
    ];
    const rows = this.entries.map((e) => [
      e.id,
      e.phone || e.pattern,
      `"${(e.name || '').replace(/"/g, '""')}"`,
      e.countryCode || '',
      `"${(e.countryName || '').replace(/"/g, '""')}"`,
      `"${(e.stateRegion || '').replace(/"/g, '""')}"`,
      `"${(e.carrierOrOrigin || '').replace(/"/g, '""')}"`,
      e.riskScore || 80,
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
    this.ensureLocalLoaded();

    const clean = phone.replace(/\D/g, '');
    if (!clean) {
      return { isBlocked: false };
    }

    for (const entry of this.entries) {
      const pattern = (entry.phone || entry.pattern).replace(/\D/g, '');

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
      query('UPDATE global_blacklist SET hits_count = hits_count + 1 WHERE id = ?', [id]).catch(() => {});
    }
  }

  /**
   * Restaura os feeds de ameaca padroes sem apagar as entradas manuais
   */
  public static syncCuratedFeeds(): number {
    this.ensureLocalLoaded();
    let synced = 0;

    for (const curated of CURATED_THREAT_FEEDS) {
      const exists = this.entries.some((e) => e.pattern === curated.pattern || e.phone === curated.pattern);
      if (!exists) {
        this.entries.push(curated);
        this.persistEntryToDatabase(curated).catch(() => {});
        synced++;
      }
    }

    if (synced > 0) {
      this.saveToFile();
    }
    return synced;
  }
}
