import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { query } from '../database/connection.js';
import type {
  AppConfig,
  PromotionItem,
  WhatsAppGroupTarget,
  QueueItem,
  PostingHistoryEntry,
  GroupScheduleList,
  AppNotification,
  NotificationType,
  PerformanceMetrics,
  GroupSecurityConfig,
  GroupSecurityEvent,
  MemberWarning,
  PendingMemberPresentation,
} from '../types/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Garante que no Railway os dados fiquem no volume persistente montado (/app/auth_info_baileys/data)
// para que NUNCA sejam resetados em novos deploys e reinicializações de contêiner.
function resolveDataDir(): string {
  if (process.env.DATA_DIR) {
    return path.resolve(process.env.DATA_DIR);
  }
  const railwayVolume = '/app/auth_info_baileys';
  if (fs.existsSync(railwayVolume)) {
    return path.join(railwayVolume, 'data');
  }
  return path.resolve(__dirname, '../../data');
}

const DATA_DIR = resolveDataDir();
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const PROMOTIONS_FILE = path.join(DATA_DIR, 'promotions.json');
const TARGETS_FILE = path.join(DATA_DIR, 'targets.json');
const QUEUE_FILE = path.join(DATA_DIR, 'queue.json');
const HISTORY_FILE = path.join(DATA_DIR, 'history.json');
const LISTS_FILE = path.join(DATA_DIR, 'lists.json');
const NOTIFICATIONS_FILE = path.join(DATA_DIR, 'notifications.json');
const GROUP_SECURITY_CONFIG_FILE = path.join(DATA_DIR, 'group_security_config.json');
const GROUP_SECURITY_EVENTS_FILE = path.join(DATA_DIR, 'group_security_events.json');
const GROUP_WARNS_FILE = path.join(DATA_DIR, 'group_warns.json');
const GROUP_PUBLICATIONS_FILE = path.join(DATA_DIR, 'group_publications.json');
const SWARM_PREDICTIONS_FILE = path.join(DATA_DIR, 'swarm_predictions.json');
const PENDING_PRESENTATIONS_FILE = path.join(DATA_DIR, 'pending_presentations.json');

export const DEFAULT_GROUP_SECURITY_CONFIG: GroupSecurityConfig = {
  enabled: true,
  mode: 'recommended',
  suppressSyncNotifications: true,
  activeGroupIds: undefined,
  presentation: {
    enabled: true,
    deadlineHours: 24,
    welcomeTemplate: `👋 Olá @{membro}, seja muito bem-vindo(a) ao grupo *{grupo}*!\n\n📌 *APRESENTAÇÃO OBRIGATÓRIA DE NOVO MEMBRO*\nPara mantermos a ordem, segurança e acolhimento na nossa comunidade, solicitamos que faça sua breve apresentação enviando:\n\n👤 *Nome:*\n🎂 *Idade:*\n📍 *Cidade e Estado:*\n🔮 *Vertente / O que você segue ou estuda:*\n📖 *Confirmação de leitura das Regras do Grupo*\n\n⏳ *ATENÇÃO AO PRAZO:* Você tem até *{prazo} horas* para realizar sua apresentação aqui no grupo.\n⚠️ *Caso não se apresente dentro de {prazo}h, o sistema de moderação automática efetuará a sua remoção.*\n\nFique à vontade e participe com respeito! ✨`,
    alreadyPresentedWelcomeTemplate: `👋 Seja muito bem-vinda(o) @{membro} ao grupo *{grupo}*!\n\nVocê já faz parte da nossa comunidade e sua apresentação já foi registrada anteriormente em outro grupo nosso. Não é necessário se apresentar novamente!\n\nMas caso queira compartilhar algo novo, fique à vontade. Por favor, leia as regras deste grupo e tenha uma ótima convivência! ✨`,
    autoKickOnTimeout: true,
    notifyOnTimeout: true,
    timeoutKickMessage: `⚠️ @{membro} o prazo de {prazo} horas para apresentação no grupo *{grupo}* expirou sem resposta. Conforme as regras da comunidade, você foi removido automaticamente pela administração.`,
    confirmOnPresentation: true,
    confirmMessage: `✅ Olá @{membro}, sua apresentação foi registrada com sucesso! Seja muito bem-vindo(a) ao grupo *{grupo}*! 🎉`,
  },
  humanizedChat: {
    enabled: true,
    triggerMode: 'all_messages',
    respondInGroups: true,
    respondInPrivate: true,
    humanizationLevel: 'high',
    simulateTypingDelay: true,
    typingDelaySeconds: 3,
    personalityPrompt: `Você é um membro ativo e moderador muito acolhedor deste grupo no WhatsApp.
Seu estilo de falar é 100% HUMANIZADO, como uma pessoa real conversando no zap pelo celular:
- Use abreviações comuns de WhatsApp: "vc", "tbm", "pra", "pq", "oq", "ta", "blz", "né", "opa", "valeu", "tranquilo", "eita".
- Pontuação solta, informal e empática. Ocasionalmente use minúsculas ou expressões coloquiais naturais.
- NUNCA fale como robô, ChatGPT ou assistente corporativo. Não use frases protocolares como "Posso ajudar em algo mais?".
- Seja muito compreensivo, prestativo e converse para entender as necessidades da pessoa.`,
    deflectionRules: {
      enabled: true,
      sensitiveKeywords: [
        'ritual de destruição',
        'ritual de destruicao',
        'destruir inimigo',
        'magia de destruição',
        'feitiço de destruição',
        'fazer o mal',
        'matar com magia',
        'magia negra para matar',
        'amarracao forte',
        'vingança espiritual',
        'prejudicar alguém',
        'fazer alguém se ferrar',
        'pacto de destruição'
      ],
      tagAdminsOnDeflection: true,
      customAdminPhones: [],
      deflectionInstructions: `DIRETRIZ DE SEGURANÇA E CONDUTA:
1. Jamais ensine nenhum ritual, feitiço ou prática destrutiva para prejudicar pessoas. Não forneça receitas nem procedimentos.
2. Converse de forma acolhedora, humana e curiosa para entender a situação emocional e o que levou a pessoa a pensar nisso.
3. Chame os administradores do grupo para acolher e orientar o membro.`
    }
  },
  joinRequests: {
    enabled: true,
    autoReview: true,
    action: 'approve_if_clean',
    rejectBlacklisted: true,
    rejectInternational: true,
  },
  antiInternational: {
    enabled: true,
    allowedCountryCodes: ['55'],
    whitelistedNumbers: ['5511912776643'],
    allowIfAddedByAdmin: true,
    action: 'alert_only',
    customAlertMessage: 'Aviso de Seguranca: Numero com DDI internacional ingressou no grupo.',
  },
  blacklist: {
    enabled: true,
    blockedNumbers: [],
    enableThreatIntelFeeds: true,
    action: 'kick_only',
  },
  botDefense: {
    enabled: true,
    kickVirtualVoip: false,
    antiRaid: true,
    maxJoinsWindowSeconds: 20,
    maxJoinsThreshold: 4,
    autoRevokeInviteLinkOnRaid: true,
  },
  mediaPolicy: {
    enabled: true,
    allowImages: true,
    allowVideos: true,
    allowAudios: true,
    allowStickers: true,
    allowDocuments: true,
    blockStickerFlood: true,
    action: 'delete_only',
  },
  antiSpam: {
    enabled: true,
    maxMessagesPerWindow: 5,
    windowSeconds: 10,
    blockDuplicateMessages: true,
    action: 'delete_and_warn',
    maxPublicationsPerMember: 3,
    publicationWindowHours: 24,
    publicationAction: 'delete_and_warn',
    publicationExceededMessage: '⚠️ @{membro}, o limite neste grupo é de no máximo {max} publicações a cada {horas}h. Sua publicação foi removida para evitar flood.',
  },
  antiLink: {
    enabled: true,
    blockWhatsappLinks: false,
    blockTelegramLinks: false,
    blockAllLinks: false,
    allowLinksInLinkGroups: true,
    checkMaliciousOnly: true,
    action: 'delete_and_warn',
    maxWarningsBeforeKick: 3,
  },
  antiCrash: {
    enabled: true,
    maxMessageLength: 3500,
    action: 'delete_and_kick',
  },
  badWords: {
    enabled: false,
    words: ['pix falso', 'hack', 'conteudo adulto', 'renda urgente', '100% garantido'],
    action: 'delete_and_warn',
  },
  nightMode: {
    enabled: true,
    closeHour: 22,
    closeMinute: 0,
    openHour: 7,
    openMinute: 0,
    sendAnnouncements: true,
    closeMessage: '🔒 *Aviso da Administração:* O grupo {grupo} está temporariamente fechado para mensagens. O chat foi silenciado para moderação e descanso. Amanhã às 07:00 retornaremos com as atividades normais! Uma excelente noite a todos.',
    openMessage: '🔓 *Bom dia a todos!* O grupo {grupo} está aberto! O envio de mensagens está liberado para conversas e interações. Respeitem as regras e tenham um excelente dia!',
  },
  autoRevokeInvite: {
    enabled: false,
    intervalType: 'days',
    intervalValue: 7,
    lastRevokedAt: {},
    targetGroupMode: 'all_admin',
    selectedGroupIds: [],
  },
  adminCommands: {
    enabled: true,
    prefix: '!',
  },
  welcome: {
    enabled: false,
    message: 'Ola {nome}! Seja bem-vindo(a) ao grupo {grupo}. Leia a descricao para conhecer as regras.',
  },
  farewell: {
    enabled: false,
    message: '{nome} saiu do grupo.',
  },
  visionDefense: {
    enabled: true,
    strictness: 'safe',
    blockQrCodePix: true,
    blockPhishingBanners: true,
    blockAdultContent: true,
    action: 'delete_and_warn',
  },
};

export const DEFAULT_CONFIG: AppConfig = {
  ai: {
    activeProvider: 'gemini',
    providers: {
      gemini: {
        apiKey: process.env.GEMINI_API_KEY || '',
        model: 'gemini-3.8-flash',
        planType: 'paid',
        reasoningEffort: 'medium',
      },
      openai: {
        apiKey: process.env.OPENAI_API_KEY || '',
        model: 'gpt-4o-mini',
        planType: 'paid',
      },
      anthropic: {
        apiKey: process.env.ANTHROPIC_API_KEY || '',
        model: 'claude-3-7-sonnet-20250219',
        planType: 'paid',
      },
      deepseek: {
        apiKey: process.env.DEEPSEEK_API_KEY || '',
        model: 'deepseek-chat',
        planType: 'paid',
        baseURL: 'https://api.deepseek.com/v1',
      },
      groq: {
        apiKey: process.env.GROQ_API_KEY || '',
        model: 'llama-3.3-70b-versatile',
        planType: 'free',
      },
      custom: {
        apiKey: '',
        baseURL: 'http://localhost:11434/v1',
        model: 'llama3:latest',
        planType: 'free',
      },
    },
  },
  safety: {
    dryRun: true,
    minDelaySeconds: 45,
    maxDelaySeconds: 90,
    intraGroupDelaySeconds: 6,
    sequenceMode: 'separate_messages',
    variationMode: 'rotate_variations',
    cooldownDaysPerGroup: 3,
    maxPostsPerDay: 50,
    skipGroupsWithoutRules: false,
    autoSchedule: {
      enabled: false,
      checkIntervalMinutes: 30,
      autoStartQueue: false,
    },
  },
  server: {
    port: 3000,
  },
};

export class StorageService {
  constructor() {
    this.ensureDataDir();
  }

  private mirrorToMySQL(storageKey: string, data: any, userId?: string): void {
    const tenantId = userId || '00000000-0000-4000-8000-000000000001';
    const docId = `${tenantId}:${storageKey}`;
    const payloadStr = JSON.stringify(data);
    query(
      `INSERT INTO tenant_storage (id, tenant_id, storage_key, payload)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE payload = VALUES(payload)`,
      [docId, tenantId, storageKey, payloadStr]
    ).catch(() => {});
  }

  private ensureDataDir(): void {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const seedDir = path.resolve(__dirname, '../../data');
    if (path.resolve(DATA_DIR) !== path.resolve(seedDir) && fs.existsSync(seedDir)) {
      try {
        const files = fs.readdirSync(seedDir);
        for (const file of files) {
          const srcFile = path.join(seedDir, file);
          const dstFile = path.join(DATA_DIR, file);
          if (fs.statSync(srcFile).isFile() && !fs.existsSync(dstFile)) {
            fs.copyFileSync(srcFile, dstFile);
            console.log(`[Storage] Arquivo semente ${file} copiado para volume persistente.`);
          }
        }
      } catch (copyErr) {
        console.warn('[Storage] Aviso ao migrar sementes para volume persistente:', copyErr);
      }
    }
  }

  public async restoreFromDatabase(): Promise<void> {
    try {
      const rows: any[] = await query(
        `SELECT tenant_id, storage_key, payload FROM tenant_storage`
      );
      if (!Array.isArray(rows) || rows.length === 0) return;

      console.log(`[Storage] Sincronizando ${rows.length} configurações persistentes do MySQL...`);
      for (const row of rows) {
        try {
          const tenantId = row.tenant_id;
          const key = row.storage_key;
          const parsed = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;

          let filename = '';
          let defaultFile = '';

          switch (key) {
            case 'config':
              filename = 'config.json';
              defaultFile = CONFIG_FILE;
              break;
            case 'group_security_config':
              filename = 'group_security_config.json';
              defaultFile = GROUP_SECURITY_CONFIG_FILE;
              break;
            case 'promotions':
              filename = 'promotions.json';
              defaultFile = PROMOTIONS_FILE;
              break;
            case 'targets':
              filename = 'targets.json';
              defaultFile = TARGETS_FILE;
              break;
            case 'lists':
              filename = 'lists.json';
              defaultFile = LISTS_FILE;
              break;
            case 'pending_presentations':
              filename = 'pending_presentations.json';
              defaultFile = PENDING_PRESENTATIONS_FILE;
              break;
            case 'history':
              filename = 'history.json';
              defaultFile = HISTORY_FILE;
              break;
          }

          if (filename && defaultFile) {
            const targetFile = this.getFilePath(defaultFile, filename, tenantId);
            fs.writeFileSync(targetFile, JSON.stringify(parsed, null, 2), 'utf-8');
            if (tenantId === '00000000-0000-4000-8000-000000000001' || !fs.existsSync(defaultFile)) {
              fs.writeFileSync(defaultFile, JSON.stringify(parsed, null, 2), 'utf-8');
            }
          }
        } catch (itemErr: any) {
          console.warn('[Storage] Erro ao restaurar item do MySQL:', itemErr?.message);
        }
      }
    } catch (err: any) {
      console.warn('[Storage] Falha ao recuperar configurações do MySQL:', err?.message);
    }
  }

  public getFilePath(defaultFile: string, filename: string, userId?: string): string {
    if (!userId || userId === '00000000-0000-4000-8000-000000000001') {
      return defaultFile;
    }
    const tenantDir = path.join(DATA_DIR, 'tenants', userId);
    if (!fs.existsSync(tenantDir)) {
      fs.mkdirSync(tenantDir, { recursive: true });
    }
    const tenantFile = path.join(tenantDir, filename);
    if (!fs.existsSync(tenantFile)) {
      if (filename === 'config.json') {
        fs.writeFileSync(tenantFile, JSON.stringify(DEFAULT_CONFIG, null, 2), 'utf-8');
      } else if (filename === 'group_security_config.json') {
        fs.writeFileSync(tenantFile, JSON.stringify(DEFAULT_GROUP_SECURITY_CONFIG, null, 2), 'utf-8');
      } else {
        fs.writeFileSync(tenantFile, '[]', 'utf-8');
      }
    }
    return tenantFile;
  }

  public maskSensitiveConfig(config: AppConfig): AppConfig {
    const copy: any = JSON.parse(JSON.stringify(config));
    if (copy.ai) {
      if (typeof copy.ai.apiKey === 'string' && copy.ai.apiKey.trim().length > 0) {
        const key = copy.ai.apiKey.trim();
        copy.ai.apiKey = key.length > 8 ? key.slice(0, 4) + '****' + key.slice(-4) : '********';
      }
      if (copy.ai.providers) {
        for (const provKey of Object.keys(copy.ai.providers)) {
          const provider = copy.ai.providers[provKey];
          if (provider && typeof provider.apiKey === 'string' && provider.apiKey.trim().length > 0) {
            const key = provider.apiKey.trim();
            if (key.length > 8) {
              provider.apiKey = key.slice(0, 4) + '****' + key.slice(-4);
            } else {
              provider.apiKey = '********';
            }
          }
        }
      }
    }
    if (copy.config && typeof copy.config === 'object') {
      copy.config = this.maskSensitiveConfig(copy.config);
    }
    return copy;
  }

  // --- Configuracoes ---
  public getConfig(userId?: string): AppConfig {
    const targetFile = this.getFilePath(CONFIG_FILE, 'config.json', userId);
    try {
      if (fs.existsSync(targetFile)) {
        const raw = fs.readFileSync(targetFile, 'utf-8');
        const parsed = JSON.parse(raw);
        return {
          ...DEFAULT_CONFIG,
          ...parsed,
          ai: {
            ...DEFAULT_CONFIG.ai,
            ...parsed.ai,
            providers: {
              ...DEFAULT_CONFIG.ai.providers,
              ...parsed.ai?.providers,
            },
          },
          safety: {
            ...DEFAULT_CONFIG.safety,
            ...parsed.safety,
          },
        };
      }
    } catch (error) {
      console.error('Erro ao ler config.json, usando padrao:', error);
    }
    return DEFAULT_CONFIG;
  }

  public saveConfig(config: AppConfig, userId?: string): void {
    const targetFile = this.getFilePath(CONFIG_FILE, 'config.json', userId);
    fs.writeFileSync(targetFile, JSON.stringify(config, null, 2), 'utf-8');
    this.mirrorToMySQL('config', config, userId);
  }

  public updateConfig(partial: Partial<AppConfig>, userId?: string): AppConfig {
    const current = this.getConfig(userId);

    const mergedProviders = { ...current.ai.providers };
    const rawAi = partial.ai as any;
    if (rawAi?.apiKey && typeof rawAi.apiKey === 'string') {
      const targetProv = (rawAi.provider || rawAi.activeProvider || current.ai.activeProvider) as keyof typeof mergedProviders;
      if (targetProv && mergedProviders[targetProv]) {
        const keyVal = rawAi.apiKey.trim();
        if (!keyVal.includes('****') && !keyVal.includes('********')) {
          mergedProviders[targetProv] = {
            ...mergedProviders[targetProv],
            apiKey: keyVal,
          };
        }
      }
    }

    if (partial.ai?.providers) {
      for (const [key, val] of Object.entries(partial.ai.providers)) {
        if (!val) continue;
        const pKey = key as keyof typeof mergedProviders;
        const existing = mergedProviders[pKey] || {
          apiKey: '',
          model: 'gemini-3.8-flash',
          planType: 'paid',
          reasoningEffort: 'medium',
          baseURL: '',
        };

        let newApiKey = existing.apiKey || '';
        if (val.apiKey !== undefined && val.apiKey.trim().length > 0) {
          // Nao substitui caso venha valor mascarado
          if (!val.apiKey.includes('****') && !val.apiKey.includes('********')) {
            newApiKey = val.apiKey.trim();
          }
        }

        mergedProviders[pKey] = {
          ...existing,
          ...val,
          apiKey: newApiKey,
        };
      }
    }

    const updated: AppConfig = {
      ...current,
      ...partial,
      ai: {
        activeProvider: partial.ai?.activeProvider || current.ai.activeProvider,
        providers: mergedProviders,
      },
      safety: partial.safety ? { ...current.safety, ...partial.safety } : current.safety,
    };
    this.saveConfig(updated, userId);
    return updated;
  }

  // --- O Que Divulgar (Promotions) ---
  public getPromotions(userId?: string): PromotionItem[] {
    const targetFile = this.getFilePath(PROMOTIONS_FILE, 'promotions.json', userId);
    try {
      if (fs.existsSync(targetFile)) {
        return JSON.parse(fs.readFileSync(targetFile, 'utf-8'));
      }
    } catch (e) {
      console.error('Erro ao ler promotions.json:', e);
    }
    return [];
  }

  public savePromotions(items: PromotionItem[], userId?: string): void {
    const targetFile = this.getFilePath(PROMOTIONS_FILE, 'promotions.json', userId);
    fs.writeFileSync(targetFile, JSON.stringify(items, null, 2), 'utf-8');
    this.mirrorToMySQL('promotions', items, userId);
  }

  public addPromotion(item: Omit<PromotionItem, 'id' | 'createdAt' | 'updatedAt'>, userId?: string): PromotionItem {
    const list = this.getPromotions(userId);
    const now = new Date().toISOString();
    const newItem: PromotionItem = {
      ...item,
      id: `promo_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      createdAt: now,
      updatedAt: now,
    };
    list.push(newItem);
    this.savePromotions(list, userId);
    return newItem;
  }

  public updatePromotion(id: string, updates: Partial<Omit<PromotionItem, 'id' | 'createdAt'>>, userId?: string): PromotionItem | null {
    const list = this.getPromotions(userId);
    const idx = list.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    list[idx] = { ...list[idx], ...updates, updatedAt: new Date().toISOString() };
    this.savePromotions(list, userId);
    return list[idx];
  }

  public deletePromotion(id: string, userId?: string): boolean {
    const list = this.getPromotions(userId);
    const filtered = list.filter((p) => p.id !== id);
    if (filtered.length === list.length) return false;
    this.savePromotions(filtered, userId);
    return true;
  }

  public seedDemoCampaignForUser(userId: string): PromotionItem {
    const existing = this.getPromotions(userId);
    if (existing.length > 0) return existing[0];

    const demo: Omit<PromotionItem, 'id' | 'createdAt' | 'updatedAt'> = {
      title: 'Demonstração Pronta • Automação VIP & Marketing',
      link: 'https://academia-oracular.web.app',
      niche: 'Marketing, Negócios & Automação',
      description: 'Campanha de demonstração criada automaticamente pela inteligência artificial com 6 variações anti-ban prontas para disparos seguros.',
      enabled: true,
      variations: [
        'Olá pessoal do {grupo}! 👋 Passando para compartilhar uma ferramenta fantástica que automatiza atendimentos e vendas no WhatsApp com inteligência artificial. Conheça aqui: {link}',
        'Tudo bem com vocês? 🚀 Para quem busca alavancar vendas e gerenciar comunidades sem perder tempo manual, recomendo conferir essa novidade: {link}',
        '{saudacao}! Se você trabalha com marketing digital ou quer escalar seus resultados de forma profissional e segura, dá uma olhada: {link}',
        'Novidade importante para o grupo {grupo}! 💡 Acabou de sair uma solução completa para gestão de comunidades e disparos com anti-ban inteligente: {link}',
        'Passando rapidinho para deixar uma dica de ouro para quem quer vender no automático todos os dias: {link} ⚡',
        '{saudacao}! Aproveite essa oportunidade para transformar seus grupos em máquinas de conversão com automação inteligente: {link}'
      ],
      stats: {
        postsCount: 0,
        lastPostedAt: null
      }
    };

    return this.addPromotion(demo, userId);
  }

  public incrementPromotionStats(promotionId: string, userId?: string): void {
    const list = this.getPromotions(userId);
    const idx = list.findIndex((p) => p.id === promotionId);
    if (idx !== -1) {
      const currentStats = list[idx].stats || { postsCount: 0 };
      list[idx].stats = {
        postsCount: (currentStats.postsCount || 0) + 1,
        lastPostedAt: new Date().toISOString(),
      };
      this.savePromotions(list, userId);
    }
  }

  public getPerformanceMetrics(userId?: string): PerformanceMetrics {
    const history = this.getHistory(userId);
    const promotions = this.getPromotions(userId);
    const config = this.getConfig(userId);
    const todayCount = this.getPostsCountToday(userId);

    const totalSent = history.filter((h) => h.status === 'sent').length;
    const totalSimulated = history.filter((h) => h.status === 'simulated').length;
    const totalRejected = history.filter((h) => h.status === 'rejected').length;
    const totalFailed = history.filter((h) => h.status === 'failed').length;

    const totalSuccessful = totalSent + totalSimulated;
    const totalAttempts = totalSuccessful + totalFailed;
    const successRate = totalAttempts > 0 ? Math.round((totalSuccessful / totalAttempts) * 100) : 100;

    const topPromotions = promotions.map((p) => ({
      id: p.id,
      title: p.title,
      niche: p.niche,
      postsCount: p.stats?.postsCount || history.filter((h) => h.promotionId === p.id && (h.status === 'sent' || h.status === 'simulated')).length,
      lastPostedAt: p.stats?.lastPostedAt || null,
    })).sort((a, b) => b.postsCount - a.postsCount);

    const recentActivity = history.slice(-20).reverse();

    return {
      totalSent,
      totalSimulated,
      totalRejected,
      totalFailed,
      successRate,
      postsToday: todayCount,
      maxPostsPerDay: config.safety.maxPostsPerDay,
      topPromotions,
      recentActivity,
    };
  }

  // --- Grupos de Destino (Targets Sincronizados & Manuais) ---
  public getTargets(userId?: string): WhatsAppGroupTarget[] {
    const targetFile = this.getFilePath(TARGETS_FILE, 'targets.json', userId);
    try {
      let targets: WhatsAppGroupTarget[] = [];
      if (fs.existsSync(targetFile)) {
        const parsed = JSON.parse(fs.readFileSync(targetFile, 'utf-8'));
        if (Array.isArray(parsed) && parsed.length > 0) targets = parsed;
      }
      if (targets.length === 0 && targetFile !== TARGETS_FILE && fs.existsSync(TARGETS_FILE)) {
        try {
          const rootData = JSON.parse(fs.readFileSync(TARGETS_FILE, 'utf-8'));
          if (Array.isArray(rootData)) targets = rootData;
        } catch {}
      }
      return targets;
    } catch (e) {
      console.error('Erro ao ler targets.json:', e);
      return [];
    }
  }

  public saveTargets(targets: WhatsAppGroupTarget[], userId?: string): void {
    const targetFile = this.getFilePath(TARGETS_FILE, 'targets.json', userId);
    fs.writeFileSync(targetFile, JSON.stringify(targets, null, 2), 'utf-8');
    if (userId && targetFile !== TARGETS_FILE) {
      try {
        fs.writeFileSync(TARGETS_FILE, JSON.stringify(targets, null, 2), 'utf-8');
      } catch {}
    }
    this.mirrorToMySQL('targets', targets, userId);
  }

  public addManualTarget(name: string, inviteLink: string, description?: string, userId?: string): WhatsAppGroupTarget {
    const targets = this.getTargets(userId);
    const newTarget: WhatsAppGroupTarget = {
      id: `manual_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name,
      description: description || 'Grupo adicionado manualmente via link de convite.',
      isReadOnly: false,
      participantsCount: 0,
      source: 'manual_link',
      manualLink: inviteLink,
      lastPostedAt: null,
    };
    targets.unshift(newTarget);
    this.saveTargets(targets, userId);
    return newTarget;
  }

  public deleteTarget(id: string, userId?: string): boolean {
    const targets = this.getTargets(userId);
    const filtered = targets.filter((t) => t.id !== id);
    if (filtered.length === targets.length) return false;
    this.saveTargets(filtered, userId);
    return true;
  }

  public updateTarget(id: string, updates: Partial<WhatsAppGroupTarget>, userId?: string): WhatsAppGroupTarget | null {
    const targets = this.getTargets(userId);
    const idx = targets.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    targets[idx] = { ...targets[idx], ...updates };
    this.saveTargets(targets, userId);
    return targets[idx];
  }

  public updateTargetClassification(groupId: string, classification: WhatsAppGroupTarget['aiClassification'], userId?: string): void {
    const targets = this.getTargets(userId);
    const target = targets.find((t) => t.id === groupId);
    if (target) {
      target.aiClassification = classification;
      this.saveTargets(targets, userId);
    }
  }

  // --- Listas de Grupos & Regras de Agendamento ---
  public getScheduleLists(userId?: string): GroupScheduleList[] {
    const targetFile = this.getFilePath(LISTS_FILE, 'lists.json', userId);
    try {
      if (fs.existsSync(targetFile)) {
        return JSON.parse(fs.readFileSync(targetFile, 'utf-8'));
      }
    } catch (e) {
      console.error('Erro ao ler lists.json:', e);
    }
    return [];
  }

  public saveScheduleLists(lists: GroupScheduleList[], userId?: string): void {
    const targetFile = this.getFilePath(LISTS_FILE, 'lists.json', userId);
    fs.writeFileSync(targetFile, JSON.stringify(lists, null, 2), 'utf-8');
    this.mirrorToMySQL('lists', lists, userId);
  }

  public addScheduleList(list: Omit<GroupScheduleList, 'id' | 'createdAt' | 'updatedAt'>, userId?: string): GroupScheduleList {
    const lists = this.getScheduleLists(userId);
    const now = new Date().toISOString();
    const newList: GroupScheduleList = {
      ...list,
      id: `list_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      createdAt: now,
      updatedAt: now,
    };
    lists.push(newList);
    this.saveScheduleLists(lists, userId);
    return newList;
  }

  public updateScheduleList(id: string, updates: Partial<Omit<GroupScheduleList, 'id' | 'createdAt'>>, userId?: string): GroupScheduleList | null {
    const lists = this.getScheduleLists(userId);
    const idx = lists.findIndex((l) => l.id === id);
    if (idx === -1) return null;
    lists[idx] = { ...lists[idx], ...updates, updatedAt: new Date().toISOString() };
    this.saveScheduleLists(lists, userId);
    return lists[idx];
  }

  public deleteScheduleList(id: string, userId?: string): boolean {
    const lists = this.getScheduleLists(userId);
    const filtered = lists.filter((l) => l.id !== id);
    if (filtered.length === lists.length) return false;
    this.saveScheduleLists(filtered, userId);
    return true;
  }

  public assignGroupsToList(listId: string, groupIds: string[], userId?: string): boolean {
    const lists = this.getScheduleLists(userId);
    const list = lists.find((l) => l.id === listId);
    if (!list) return false;

    const uniqueIds = Array.from(new Set([...list.groupIds, ...groupIds]));
    list.groupIds = uniqueIds;
    list.updatedAt = new Date().toISOString();
    this.saveScheduleLists(lists, userId);

    const targets = this.getTargets(userId);
    for (const t of targets) {
      if (groupIds.includes(t.id)) {
        const currentLists = t.assignedListIds || [];
        if (!currentLists.includes(listId)) {
          t.assignedListIds = [...currentLists, listId];
        }
      }
    }
    this.saveTargets(targets, userId);
    return true;
  }

  public removeGroupsFromList(listId: string, groupIds: string[], userId?: string): boolean {
    const lists = this.getScheduleLists(userId);
    const list = lists.find((l) => l.id === listId);
    if (!list) return false;

    list.groupIds = list.groupIds.filter((id) => !groupIds.includes(id));
    list.updatedAt = new Date().toISOString();
    this.saveScheduleLists(lists, userId);

    const targets = this.getTargets(userId);
    for (const t of targets) {
      if (groupIds.includes(t.id) && t.assignedListIds) {
        t.assignedListIds = t.assignedListIds.filter((id) => id !== listId);
      }
    }
    this.saveTargets(targets, userId);
    return true;
  }

  // --- Fila de Postagens (Queue) ---
  public getQueue(userId?: string): QueueItem[] {
    const targetFile = this.getFilePath(QUEUE_FILE, 'queue.json', userId);
    try {
      if (fs.existsSync(targetFile)) {
        return JSON.parse(fs.readFileSync(targetFile, 'utf-8'));
      }
    } catch (e) {
      console.error('Erro ao ler queue.json:', e);
    }
    return [];
  }

  public saveQueue(queue: QueueItem[], userId?: string): void {
    const targetFile = this.getFilePath(QUEUE_FILE, 'queue.json', userId);
    fs.writeFileSync(targetFile, JSON.stringify(queue, null, 2), 'utf-8');
  }

  public clearQueue(userId?: string): void {
    this.saveQueue([], userId);
  }

  public deleteQueueItem(id: string, userId?: string): boolean {
    const queue = this.getQueue(userId);
    const filtered = queue.filter((q) => q.id !== id);
    if (filtered.length === queue.length) return false;
    this.saveQueue(filtered, userId);
    return true;
  }

  public updateQueueItem(id: string, updates: Partial<QueueItem>, userId?: string): void {
    const queue = this.getQueue(userId);
    const idx = queue.findIndex((q) => q.id === id);
    if (idx !== -1) {
      queue[idx] = { ...queue[idx], ...updates };
      this.saveQueue(queue, userId);
    }
  }

  // --- Historico ---
  public getHistory(userId?: string): PostingHistoryEntry[] {
    const targetFile = this.getFilePath(HISTORY_FILE, 'history.json', userId);
    try {
      let history: PostingHistoryEntry[] = [];
      if (fs.existsSync(targetFile)) {
        const parsed = JSON.parse(fs.readFileSync(targetFile, 'utf-8'));
        if (Array.isArray(parsed) && parsed.length > 0) history = parsed;
      }
      if (history.length === 0 && targetFile !== HISTORY_FILE && fs.existsSync(HISTORY_FILE)) {
        try {
          const rootData = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf-8'));
          if (Array.isArray(rootData)) history = rootData;
        } catch {}
      }
      return history;
    } catch (e) {
      console.error('Erro ao ler history.json:', e);
      return [];
    }
  }

  public saveHistory(history: PostingHistoryEntry[], userId?: string): void {
    const targetFile = this.getFilePath(HISTORY_FILE, 'history.json', userId);
    fs.writeFileSync(targetFile, JSON.stringify(history, null, 2), 'utf-8');
    if (userId && targetFile !== HISTORY_FILE) {
      try {
        fs.writeFileSync(HISTORY_FILE, JSON.stringify(history, null, 2), 'utf-8');
      } catch {}
    }
    this.mirrorToMySQL('history', history, userId);
  }

  public addHistoryEntry(entry: Omit<PostingHistoryEntry, 'id'>, userId?: string): PostingHistoryEntry {
    const newEntry: PostingHistoryEntry = {
      ...entry,
      id: `hist_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    };

    try {
      const rootList = this.getHistory();
      rootList.unshift(newEntry);
      if (rootList.length > 1000) rootList.length = 1000;
      fs.writeFileSync(HISTORY_FILE, JSON.stringify(rootList, null, 2), 'utf-8');
    } catch {}

    if (userId) {
      const targetFile = this.getFilePath(HISTORY_FILE, 'history.json', userId);
      if (targetFile !== HISTORY_FILE) {
        try {
          const tenantList = this.getHistory(userId);
          tenantList.unshift(newEntry);
          if (tenantList.length > 1000) tenantList.length = 1000;
          fs.writeFileSync(targetFile, JSON.stringify(tenantList, null, 2), 'utf-8');
        } catch {}
      }
    }

    this.mirrorToMySQL('history', this.getHistory(userId), userId);
    return newEntry;
  }

  public getLastPostForGroup(groupId: string, userId?: string): PostingHistoryEntry | undefined {
    const history = this.getHistory(userId);
    return history.find((h) => h.groupId === groupId && (h.status === 'sent' || h.status === 'simulated'));
  }

  public getPostsCountToday(userId?: string): number {
    const history = this.getHistory(userId);
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    return history.filter((h) => {
      const postedDate = new Date(h.timestamp);
      return postedDate >= startOfToday && (h.status === 'sent' || h.status === 'simulated');
    }).length;
  }

  // --- Notificacoes Locais ---
  public getNotifications(userId?: string): AppNotification[] {
    const targetFile = this.getFilePath(NOTIFICATIONS_FILE, 'notifications.json', userId);
    try {
      if (fs.existsSync(targetFile)) {
        return JSON.parse(fs.readFileSync(targetFile, 'utf-8'));
      }
    } catch (e) {
      console.error('Erro ao ler notifications.json:', e);
    }
    return [];
  }

  public saveNotifications(notifications: AppNotification[], userId?: string): void {
    const targetFile = this.getFilePath(NOTIFICATIONS_FILE, 'notifications.json', userId);
    fs.writeFileSync(targetFile, JSON.stringify(notifications, null, 2), 'utf-8');
  }

  public addNotification(
    type: NotificationType,
    title: string,
    message: string,
    metadata?: any,
    userId?: string
  ): AppNotification {
    const notifications = this.getNotifications(userId);

    // Evita repetição excessiva: se a mesma notificação foi gerada nos últimos 60 segundos, descarta
    const now = Date.now();
    const isRecentDuplicate = notifications.slice(0, 10).some(
      (n) => n.title === title && (now - new Date(n.timestamp).getTime()) < 60000
    );
    if (isRecentDuplicate && notifications.length > 0) {
      return notifications[0];
    }

    const newNotification: AppNotification = {
      id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      type,
      title,
      message,
      timestamp: new Date().toISOString(),
      read: false,
      metadata,
    };
    notifications.unshift(newNotification);
    if (notifications.length > 500) {
      notifications.length = 500;
    }
    this.saveNotifications(notifications, userId);
    return newNotification;
  }

  public markNotificationAsRead(id: string, userId?: string): void {
    const notifications = this.getNotifications(userId);
    const item = notifications.find((n) => n.id === id);
    if (item) {
      item.read = true;
      this.saveNotifications(notifications, userId);
    }
  }

  public markAllNotificationsAsRead(userId?: string): void {
    const notifications = this.getNotifications(userId);
    notifications.forEach((n) => {
      n.read = true;
    });
    this.saveNotifications(notifications, userId);
  }

  public deleteNotification(id: string, userId?: string): void {
    const notifications = this.getNotifications(userId);
    const filtered = notifications.filter((n) => n.id !== id);
    this.saveNotifications(filtered, userId);
  }

  public clearNotifications(userId?: string): void {
    this.saveNotifications([], userId);
  }

  // --- Gestao & Seguranca de Grupos (Bot de Administracao) ---
  public getGroupSecurityConfig(userId?: string): GroupSecurityConfig {
    const targetFile = this.getFilePath(GROUP_SECURITY_CONFIG_FILE, 'group_security_config.json', userId);
    try {
      let dataStr: string | null = null;
      if (fs.existsSync(targetFile)) {
        dataStr = fs.readFileSync(targetFile, 'utf8');
      } else if (userId && fs.existsSync(GROUP_SECURITY_CONFIG_FILE)) {
        dataStr = fs.readFileSync(GROUP_SECURITY_CONFIG_FILE, 'utf8');
      }

      if (!dataStr) {
        return DEFAULT_GROUP_SECURITY_CONFIG;
      }
      const parsed = JSON.parse(dataStr);
      const savedPresentationHours = Number(parsed.presentation?.deadlineHours);
      const savedOpenHour = Number(parsed.nightMode?.openHour);
      return {
        ...DEFAULT_GROUP_SECURITY_CONFIG,
        ...parsed,
        mode: parsed.mode || DEFAULT_GROUP_SECURITY_CONFIG.mode || 'recommended',
        suppressSyncNotifications: parsed.suppressSyncNotifications ?? DEFAULT_GROUP_SECURITY_CONFIG.suppressSyncNotifications ?? true,
        activeGroupIds: Array.isArray(parsed.activeGroupIds) ? parsed.activeGroupIds : undefined,
        presentation: {
          ...DEFAULT_GROUP_SECURITY_CONFIG.presentation,
          ...parsed.presentation,
          deadlineHours: !isNaN(savedPresentationHours) && savedPresentationHours > 0
            ? Math.min(168, Math.max(1, savedPresentationHours))
            : (DEFAULT_GROUP_SECURITY_CONFIG.presentation?.deadlineHours || 24),
        },
        humanizedChat: {
          ...(DEFAULT_GROUP_SECURITY_CONFIG.humanizedChat || {}),
          ...(parsed.humanizedChat || {}),
          deflectionRules: {
            ...(DEFAULT_GROUP_SECURITY_CONFIG.humanizedChat?.deflectionRules || {}),
            ...((parsed.humanizedChat && parsed.humanizedChat.deflectionRules) || {}),
          },
        },
        joinRequests: {
          ...DEFAULT_GROUP_SECURITY_CONFIG.joinRequests,
          ...parsed.joinRequests,
        },
        antiInternational: {
          ...DEFAULT_GROUP_SECURITY_CONFIG.antiInternational,
          ...parsed.antiInternational,
          whitelistedNumbers: Array.isArray(parsed.antiInternational?.whitelistedNumbers)
            ? parsed.antiInternational.whitelistedNumbers
            : ['5511912776643'],
          allowIfAddedByAdmin: parsed.antiInternational?.allowIfAddedByAdmin ?? true,
        },
        blacklist: {
          ...DEFAULT_GROUP_SECURITY_CONFIG.blacklist,
          ...parsed.blacklist,
          enableThreatIntelFeeds: parsed.blacklist?.enableThreatIntelFeeds ?? true,
        },
        botDefense: {
          ...DEFAULT_GROUP_SECURITY_CONFIG.botDefense,
          ...parsed.botDefense,
        },
        mediaPolicy: {
          ...DEFAULT_GROUP_SECURITY_CONFIG.mediaPolicy,
          ...parsed.mediaPolicy,
        },
        antiSpam: {
          ...DEFAULT_GROUP_SECURITY_CONFIG.antiSpam,
          ...parsed.antiSpam,
        },
        visionDefense: {
          ...DEFAULT_GROUP_SECURITY_CONFIG.visionDefense,
          ...parsed.visionDefense,
          strictness: parsed.visionDefense?.strictness || 'safe',
        },
        antiLink: {
          ...DEFAULT_GROUP_SECURITY_CONFIG.antiLink,
          ...parsed.antiLink,
          allowLinksInLinkGroups: parsed.antiLink?.allowLinksInLinkGroups ?? true,
          checkMaliciousOnly: parsed.antiLink?.checkMaliciousOnly ?? true,
        },
        welcome: {
          ...DEFAULT_GROUP_SECURITY_CONFIG.welcome,
          ...parsed.welcome,
        },
        farewell: {
          ...DEFAULT_GROUP_SECURITY_CONFIG.farewell,
          ...parsed.farewell,
        },
        antiCrash: {
          ...DEFAULT_GROUP_SECURITY_CONFIG.antiCrash,
          ...parsed.antiCrash,
        },
        badWords: {
          ...DEFAULT_GROUP_SECURITY_CONFIG.badWords,
          ...parsed.badWords,
        },
        nightMode: {
          ...DEFAULT_GROUP_SECURITY_CONFIG.nightMode,
          ...parsed.nightMode,
          openHour: savedOpenHour === 8 ? 7 : Math.min(23, Math.max(0, savedOpenHour || 7)),
        },
        autoRevokeInvite: {
          ...(DEFAULT_GROUP_SECURITY_CONFIG.autoRevokeInvite || {}),
          ...(parsed.autoRevokeInvite || {}),
          lastRevokedAt: (parsed.autoRevokeInvite && parsed.autoRevokeInvite.lastRevokedAt) || {},
        },
        adminCommands: {
          ...DEFAULT_GROUP_SECURITY_CONFIG.adminCommands,
          ...parsed.adminCommands,
        },
      };
    } catch {
      return DEFAULT_GROUP_SECURITY_CONFIG;
    }
  }

  public isGroupBotActive(groupId: string, userId?: string): boolean {
    const config = this.getGroupSecurityConfig(userId);
    if (!config.enabled) return false;

    // Se houver lista explícita de grupos selecionados com pelo menos 1 grupo ativo:
    if (Array.isArray(config.activeGroupIds) && config.activeGroupIds.length > 0) {
      return config.activeGroupIds.includes(groupId);
    }

    const target = this.getTargets(userId).find((t) => t.id === groupId);
    if (target) {
      if ((target as any).isBotActive !== undefined) return Boolean((target as any).isBotActive);
      if ((target as any).botActive !== undefined) return Boolean((target as any).botActive);
      return Boolean(target.iAmAdmin || target.isOwner);
    }

    return true;
  }

  public saveGroupSecurityConfig(config: GroupSecurityConfig, userId?: string): void {
    const targetFile = this.getFilePath(GROUP_SECURITY_CONFIG_FILE, 'group_security_config.json', userId);
    fs.writeFileSync(targetFile, JSON.stringify(config, null, 2), 'utf8');
    if (userId && targetFile !== GROUP_SECURITY_CONFIG_FILE) {
      try {
        fs.writeFileSync(GROUP_SECURITY_CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
      } catch {}
    }
    this.mirrorToMySQL('group_security_config', config, userId);
  }

  public getGroupSecurityEvents(userId?: string): GroupSecurityEvent[] {
    const targetFile = this.getFilePath(GROUP_SECURITY_EVENTS_FILE, 'group_security_events.json', userId);
    try {
      let events: GroupSecurityEvent[] = [];
      if (fs.existsSync(targetFile)) {
        const data = fs.readFileSync(targetFile, 'utf8');
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed) && parsed.length > 0) {
          events = parsed;
        }
      }
      // Se arquivo tenant estiver vazio ou inexistente, busca do arquivo mestre global
      if (events.length === 0 && targetFile !== GROUP_SECURITY_EVENTS_FILE && fs.existsSync(GROUP_SECURITY_EVENTS_FILE)) {
        try {
          const rootData = JSON.parse(fs.readFileSync(GROUP_SECURITY_EVENTS_FILE, 'utf8'));
          if (Array.isArray(rootData)) {
            events = rootData;
          }
        } catch {}
      }
      return events;
    } catch {
      return [];
    }
  }

  public saveGroupSecurityEvents(events: GroupSecurityEvent[], userId?: string): void {
    const targetFile = this.getFilePath(GROUP_SECURITY_EVENTS_FILE, 'group_security_events.json', userId);
    fs.writeFileSync(targetFile, JSON.stringify(events, null, 2), 'utf8');
    if (userId && targetFile !== GROUP_SECURITY_EVENTS_FILE) {
      try {
        fs.writeFileSync(GROUP_SECURITY_EVENTS_FILE, JSON.stringify(events, null, 2), 'utf8');
      } catch {}
    }
  }

  public addGroupSecurityEvent(event: Omit<GroupSecurityEvent, 'id' | 'timestamp'>, userId?: string): GroupSecurityEvent {
    const newEntry: GroupSecurityEvent = {
      ...event,
      id: `sec_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
    };

    // Sempre salva no arquivo mestre central para que todos os admins e processos vejam
    try {
      const rootList = this.getGroupSecurityEvents();
      rootList.unshift(newEntry);
      if (rootList.length > 500) rootList.length = 500;
      fs.writeFileSync(GROUP_SECURITY_EVENTS_FILE, JSON.stringify(rootList, null, 2), 'utf8');
    } catch {}

    // Se houver userId e for arquivo separado, atualiza também a gaveta do inquilino
    if (userId) {
      const targetFile = this.getFilePath(GROUP_SECURITY_EVENTS_FILE, 'group_security_events.json', userId);
      if (targetFile !== GROUP_SECURITY_EVENTS_FILE) {
        try {
          const tenantList = this.getGroupSecurityEvents(userId);
          tenantList.unshift(newEntry);
          if (tenantList.length > 500) tenantList.length = 500;
          fs.writeFileSync(targetFile, JSON.stringify(tenantList, null, 2), 'utf8');
        } catch {}
      }
    }

    return newEntry;
  }

  public clearGroupSecurityEvents(userId?: string): void {
    this.saveGroupSecurityEvents([], userId);
  }

  public addBlacklistNumber(phone: string, userId?: string): string[] {
    const clean = phone.replace(/\D/g, '');
    const config = this.getGroupSecurityConfig(userId);
    if (clean && !config.blacklist.blockedNumbers.includes(clean)) {
      config.blacklist.blockedNumbers.push(clean);
      this.saveGroupSecurityConfig(config, userId);
    }
    return config.blacklist.blockedNumbers;
  }

  public removeBlacklistNumber(phone: string, userId?: string): string[] {
    const clean = phone.replace(/\D/g, '');
    const config = this.getGroupSecurityConfig(userId);
    config.blacklist.blockedNumbers = config.blacklist.blockedNumbers.filter((n) => n !== clean);
    this.saveGroupSecurityConfig(config, userId);
    return config.blacklist.blockedNumbers;
  }

  // --- Sistema de Advertencias (Warns) ---
  public getMemberWarnings(): MemberWarning[] {
    try {
      if (!fs.existsSync(GROUP_WARNS_FILE)) return [];
      const data = fs.readFileSync(GROUP_WARNS_FILE, 'utf8');
      return JSON.parse(data);
    } catch {
      return [];
    }
  }

  public saveMemberWarnings(warnings: MemberWarning[]): void {
    fs.writeFileSync(GROUP_WARNS_FILE, JSON.stringify(warnings, null, 2), 'utf8');
  }

  public addMemberWarning(groupId: string, phone: string, reason: string): { warnCount: number; maxReached: boolean } {
    const list = this.getMemberWarnings();
    const cleanPhone = phone.replace(/\D/g, '');
    let existing = list.find((w) => w.groupId === groupId && w.phone === cleanPhone);

    if (!existing) {
      existing = {
        groupId,
        phone: cleanPhone,
        warnCount: 1,
        lastWarnAt: new Date().toISOString(),
        reasons: [reason],
      };
      list.push(existing);
    } else {
      existing.warnCount += 1;
      existing.lastWarnAt = new Date().toISOString();
      existing.reasons.push(reason);
    }

    this.saveMemberWarnings(list);
    return {
      warnCount: existing.warnCount,
      maxReached: existing.warnCount >= 3,
    };
  }

  public resetMemberWarnings(groupId: string, phone?: string): void {
    let list = this.getMemberWarnings();
    if (phone) {
      const cleanPhone = phone.replace(/\D/g, '');
      list = list.filter((w) => !(w.groupId === groupId && w.phone === cleanPhone));
    } else {
      list = list.filter((w) => w.groupId !== groupId);
    }
    this.saveMemberWarnings(list);
  }

  // --- Historico e Controle de Flood de Publicacoes / Divulgacoes ---
  public getMemberPublications(userId?: string): { groupId: string; phone: string; timestamps: number[] }[] {
    const file = this.getFilePath(GROUP_PUBLICATIONS_FILE, 'group_publications.json', userId);
    try {
      if (fs.existsSync(file)) {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
      }
    } catch (e) {}
    return [];
  }

  public saveMemberPublications(pubs: { groupId: string; phone: string; timestamps: number[] }[], userId?: string): void {
    const file = this.getFilePath(GROUP_PUBLICATIONS_FILE, 'group_publications.json', userId);
    try {
      fs.writeFileSync(file, JSON.stringify(pubs, null, 2), 'utf8');
    } catch (e) {}
  }

  public checkMemberPublicationLimit(
    groupId: string,
    phone: string,
    maxAllowed = 3,
    windowHours = 24,
    userId?: string
  ): { count: number; maxAllowed: number; isExceeded: boolean; isRapidFlood: boolean } {
    const cleanPhone = phone.replace(/\D/g, '');
    const pubs = this.getMemberPublications(userId);
    const winMs = windowHours * 60 * 60 * 1000;
    const now = Date.now();
    const entry = pubs.find((p) => p.groupId === groupId && p.phone === cleanPhone);
    const recent = entry ? entry.timestamps.filter((ts) => now - ts < winMs) : [];

    // Flood ultra-rapido (postagem em menos de 25 segundos)
    const isRapidFlood = recent.length > 0 && now - recent[recent.length - 1] < 25000;
    const isExceeded = recent.length >= maxAllowed;

    return {
      count: recent.length,
      maxAllowed,
      isExceeded: isExceeded || isRapidFlood,
      isRapidFlood,
    };
  }

  public recordMemberPublication(groupId: string, phone: string, userId?: string): void {
    const cleanPhone = phone.replace(/\D/g, '');
    const pubs = this.getMemberPublications(userId);
    const now = Date.now();
    const retainMs = 48 * 60 * 60 * 1000;
    let entry = pubs.find((p) => p.groupId === groupId && p.phone === cleanPhone);
    if (!entry) {
      entry = { groupId, phone: cleanPhone, timestamps: [now] };
      pubs.push(entry);
    } else {
      entry.timestamps = entry.timestamps.filter((ts) => now - ts < retainMs);
      entry.timestamps.push(now);
    }
    this.saveMemberPublications(pubs, userId);
  }

  public resetMemberPublications(groupId: string, phone?: string, userId?: string): void {
    let pubs = this.getMemberPublications(userId);
    if (phone) {
      const cleanPhone = phone.replace(/\D/g, '');
      pubs = pubs.filter((p) => !(p.groupId === groupId && p.phone === cleanPhone));
    } else {
      pubs = pubs.filter((p) => p.groupId !== groupId);
    }
    this.saveMemberPublications(pubs, userId);
  }

  // --- MiroFish Swarm Intelligence Predictions ---
  public getSwarmPredictions(userId?: string): any[] {
    const file = this.getFilePath(SWARM_PREDICTIONS_FILE, 'swarm_predictions.json', userId);
    try {
      if (fs.existsSync(file)) {
        return JSON.parse(fs.readFileSync(file, 'utf-8'));
      }
    } catch {
      // ignore
    }
    return [];
  }

  public saveSwarmPredictions(predictions: any[], userId?: string): void {
    const file = this.getFilePath(SWARM_PREDICTIONS_FILE, 'swarm_predictions.json', userId);
    try {
      fs.writeFileSync(file, JSON.stringify(predictions, null, 2), 'utf-8');
    } catch {
      // ignore
    }
  }

  // --- Apresentação Obrigatória de Novos Membros (Prazo 24h & Auto-Kick) ---
  public getPendingPresentations(userId?: string): PendingMemberPresentation[] {
    const file = this.getFilePath(PENDING_PRESENTATIONS_FILE, 'pending_presentations.json', userId);
    try {
      let list: PendingMemberPresentation[] = [];
      if (fs.existsSync(file)) {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
        if (Array.isArray(parsed) && parsed.length > 0) list = parsed;
      }
      if (list.length === 0 && file !== PENDING_PRESENTATIONS_FILE && fs.existsSync(PENDING_PRESENTATIONS_FILE)) {
        try {
          const rootData = JSON.parse(fs.readFileSync(PENDING_PRESENTATIONS_FILE, 'utf-8'));
          if (Array.isArray(rootData)) list = rootData;
        } catch {}
      }
      return list;
    } catch {
      return [];
    }
  }

  public savePendingPresentations(list: PendingMemberPresentation[], userId?: string): void {
    const file = this.getFilePath(PENDING_PRESENTATIONS_FILE, 'pending_presentations.json', userId);
    try {
      fs.writeFileSync(file, JSON.stringify(list, null, 2), 'utf-8');
      if (userId && file !== PENDING_PRESENTATIONS_FILE) {
        fs.writeFileSync(PENDING_PRESENTATIONS_FILE, JSON.stringify(list, null, 2), 'utf-8');
      }
      this.mirrorToMySQL('pending_presentations', list, userId);
    } catch (e: any) {
      console.error('[Storage] Erro ao salvar apresentações pendentes:', e?.message || e);
    }
  }

  public addPendingPresentation(
    groupId: string,
    groupName: string,
    participantJid: string,
    phone: string,
    deadlineHours: number = 24,
    communityId?: string | null,
    userId?: string
  ): PendingMemberPresentation {
    const list = this.getPendingPresentations(userId);
    const cleanPhone = phone.replace(/\D/g, '');
    const now = new Date();
    const deadline = new Date(now.getTime() + deadlineHours * 60 * 60 * 1000);

    // Evita duplicar se ja existir registro pendente ativo para este membro no grupo
    const existingIndex = list.findIndex(
      (p) => p.groupId === groupId && (p.phone === cleanPhone || p.participantJid === participantJid) && !p.removed && !p.presented
    );

    if (existingIndex >= 0) {
      list[existingIndex].deadlineAt = deadline.toISOString();
      list[existingIndex].deadlineHours = deadlineHours;
      list[existingIndex].welcomeSent = true;
      if (communityId && !list[existingIndex].communityId) {
        list[existingIndex].communityId = communityId;
      }
      this.savePendingPresentations(list, userId);
      return list[existingIndex];
    }

    const newItem: PendingMemberPresentation = {
      id: crypto.randomUUID ? crypto.randomUUID() : `pres_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      groupId,
      groupName,
      communityId: communityId || null,
      participantJid,
      phone: cleanPhone,
      joinedAt: now.toISOString(),
      deadlineAt: deadline.toISOString(),
      deadlineHours,
      welcomeSent: true,
      presented: false,
      presentedAt: null,
      removed: false,
      removedAt: null,
    };

    list.unshift(newItem);
    if (list.length > 500) {
      list.length = 500;
    }
    this.savePendingPresentations(list, userId);
    return newItem;
  }

  public hasMemberPresentedInCommunity(phoneOrJid: string, communityId: string, userId?: string): boolean {
    if (!communityId) return false;
    const cleanPhone = (phoneOrJid || '').replace(/\D/g, '');
    if (!cleanPhone || cleanPhone.length < 8) return false;
    const list = this.getPendingPresentations(userId);
    return list.some(
      (p) =>
        p.communityId === communityId &&
        p.presented === true &&
        (p.phone === cleanPhone || (p.phone && p.phone.includes(cleanPhone)) || (p.participantJid && p.participantJid.includes(cleanPhone)))
    );
  }

  public hasMemberPresentedAnywhere(phoneOrJid: string, currentGroupId: string, userId?: string): { presented: boolean; groupOriginName?: string } {
    const cleanPhone = (phoneOrJid || '').replace(/\D/g, '');
    if (!cleanPhone || cleanPhone.length < 8) return { presented: false };
    const list = this.getPendingPresentations(userId);
    const found = list.find(
      (p) =>
        p.groupId !== currentGroupId &&
        p.presented === true &&
        (p.phone === cleanPhone || (p.phone && p.phone.includes(cleanPhone)) || (p.participantJid && p.participantJid.includes(cleanPhone)))
    );
    if (found) {
      return { presented: true, groupOriginName: found.groupName };
    }
    return { presented: false };
  }

  public getPresentationsNeedingPvWarning(userId?: string): PendingMemberPresentation[] {
    const list = this.getPendingPresentations(userId);
    const nowTime = Date.now();
    const oneHourMs = 60 * 60 * 1000;

    return list.filter((p) => {
      if (p.presented || p.removed || p.warningSent) return false;
      const deadlineTime = new Date(p.deadlineAt).getTime();
      const remaining = deadlineTime - nowTime;
      // Resta 1 hora ou menos para expirar, mas ainda não expirou
      return remaining > 0 && remaining <= oneHourMs;
    });
  }

  public markPvWarningSent(id: string, userId?: string): void {
    const list = this.getPendingPresentations(userId);
    const item = list.find((p) => p.id === id);
    if (item) {
      item.warningSent = true;
      item.warningSentAt = new Date().toISOString();
      this.savePendingPresentations(list, userId);
    }
  }

  public markMemberPresented(groupId: string, phoneOrJid: string, userId?: string): PendingMemberPresentation | null {
    const list = this.getPendingPresentations(userId);
    const cleanPhone = (phoneOrJid || '').replace(/\D/g, '');

    // Proteção estrita: nunca aceitar string vazia ou número com menos de 8 dígitos
    if (!cleanPhone || cleanPhone.length < 8) {
      return null;
    }

    const item = list.find(
      (p) =>
        p.groupId === groupId &&
        !p.presented &&
        !p.removed &&
        (p.phone === cleanPhone || (p.phone && p.phone.includes(cleanPhone)) || (p.participantJid && p.participantJid.includes(cleanPhone)))
    );

    if (item) {
      item.presented = true;
      item.presentedAt = new Date().toISOString();
      if (!item.communityId) {
        const targets = this.getTargets(userId);
        const target = targets.find((t) => t.id === groupId);
        if (target?.communityId || target?.linkedParent) {
          item.communityId = target.communityId || target.linkedParent || null;
        }
      }
      this.savePendingPresentations(list, userId);
      return item;
    }

    return null;
  }

  public getExpiredPendingPresentations(userId?: string): PendingMemberPresentation[] {
    const list = this.getPendingPresentations(userId);
    const nowTime = Date.now();

    return list.filter((p) => {
      if (p.presented || p.removed) return false;
      const deadlineTime = new Date(p.deadlineAt).getTime();
      return nowTime >= deadlineTime;
    });
  }

  public markMemberRemoved(id: string, userId?: string): void {
    const list = this.getPendingPresentations(userId);
    const item = list.find((p) => p.id === id);
    if (item) {
      item.removed = true;
      item.removedAt = new Date().toISOString();
      this.savePendingPresentations(list, userId);
    }
  }

  public deletePendingPresentation(id: string, userId?: string): void {
    let list = this.getPendingPresentations(userId);
    list = list.filter((p) => p.id !== id);
    this.savePendingPresentations(list, userId);
  }
}

export const storage = new StorageService();
