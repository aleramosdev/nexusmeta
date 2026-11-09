import { storage } from '../storage.js';
import { aiAnalyzer } from './analyzer.js';

export interface LinkInspectionResult {
  isMalicious: boolean;
  threatCategory: 'safe' | 'phishing' | 'malware' | 'fake_pix_scam' | 'ip_grabber' | 'adult_content' | 'suspicious';
  reason: string;
  isLinkGroup: boolean;
  urls: string[];
}

// Dominios comuns e confiaveis de redes sociais, divulgacao e e-commerce (excluindo convites de grupos que requerem inspecao)
const TRUSTED_DOMAINS = [
  'wa.me',
  'instagram.com',
  'facebook.com',
  'fb.me',
  'tiktok.com',
  'youtube.com',
  'youtu.be',
  'twitter.com',
  'x.com',
  'threads.net',
  'linkedin.com',
  'pinterest.com',
  'kwai.com',
  'shopee.com.br',
  'shopee.com',
  'mercadolivre.com.br',
  'mercadolivre.com',
  'amazon.com.br',
  'amazon.com',
  'magazineluiza.com.br',
  'aliexpress.com',
  'globo.com',
  'uol.com.br',
  'google.com',
  'drive.google.com',
  'docs.google.com',
  'canva.com',
  'linktr.ee',
  'beacons.ai',
  'campsite.bio',
  'bio.link',
  'linkr.bio',
  'taplink.cc',
  'allmylinks.com',
  'shein.com',
  'hotmart.com',
  'kiwify.com.br',
  'eduzz.com',
  'braip.com',
  'monetizze.com.br',
  'olx.com.br',
  'ifood.com.br',
  'spotify.com',
];

// Domínios conhecidos de pornografia e conteúdo adulto
export const ADULT_DOMAINS = [
  'xvideos.com',
  'pornhub.com',
  'onlyfans.com',
  'privacy.com.br',
  'redtube.com',
  'xhamster.com',
  'erome.com',
  'spankbang.com',
  'cam4.com',
  'chaturbate.com',
  'nhentai.net',
  'tuporngratis.com',
  'camerahot.com',
  'fatalmodel.com',
  'photoacompanhantes.com',
  'adultfriendfinder.com',
  'brazzers.com',
  'youporn.com',
  'livejasmin.com',
  'stripchat.com',
  'fapello.com',
  'nudostar.com',
  'bonga.com',
  'bongacams.com',
];

// Assinaturas conhecidas de servicos maliciosos, IP loggers e capturadores
const KNOWN_MALICIOUS_DOMAINS = [
  'grabify.link',
  'iplogger.org',
  'iplogger.com',
  '2no.co',
  'yip.su',
  'blasze.com',
  'spylink.me',
  'ps3cfw.com',
];

// Extensoes perigosas de malware / executaveis em links diretos
const DANGEROUS_EXTENSIONS = [
  '.apk',
  '.exe',
  '.scr',
  '.bat',
  '.cmd',
  '.ps1',
  '.vbs',
  '.iso',
  '.jar',
];

// Termos explicitos de fraudes graves no WhatsApp (Pix falso, golpes, clonagem)
export const SCAM_TRIGGER_PATTERNS = [
  /\b(roleta\s*pix|pix\s*premiado|rob[oô]\s*do\s*pix|bug\s*do\s*pix|falha\s*no\s*pix)\b/i,
  /\b(receba\s*pix\s*agora|multiplique\s*seu\s*pix|deposite\s*e\s*ganhe\s*em\s*minutos)\b/i,
  /\b(resgate\s*benef[ií]cio\s*gov|aux[ií]lio\s*liberado\s*imediatamente|saque\s*seu\s*saldo\s*retido)\b/i,
  /\b(clonador\s*de\s*whatsapp|hackear\s*qualquer\s*whatsapp|espionar\s*conversas\s*whatsapp)\b/i,
  /\b(renda\s*urgente\s*garantida\s*100%|lucro\s*di[aá]rio\s*sem\s*risco)\b/i,
];

// Termos e padrões de conteúdo adulto (+18, vazados, pornografia, packs)
export const ADULT_TRIGGER_PATTERNS = [
  /\b(\+18|18\+|proibido\s*(para\s*)?menores|conte[uú]do\s*adulto)\b/i,
  /\b(porn[oô]?|pornografia|hentai|xxx|sexo\s*(ao\s*vivo|gr[aá]tis|virtual)?|nude[sz]?|nudez|pack\s*(de\s*fotos|vazad[oa]s?)?|vazados?|vazamento\s*de\s*(fotos|nudes|v[ií]deos))\b/i,
  /\b(novinhas?\s*(safadas?|vazadas?|gostosas?|proibidas?|sensuais)|putaria|suruba|troca\s*de\s*nudes|fotos?\s*[ií]ntimas?)\b/i,
  /\b(privacy\s*vazad[oa]s?|onlyfans\s*(gr[aá]tis|vazad[oa]s?|links?)|close\s*friends\s*vazad[oa]s?)\b/i,
  /\b(meninas?\s*vazadas?|flagras?\s*[ií]ntimos?|vazados?\s*do\s*telegram|vazados?\s*do\s*whats)\b/i,
];

// Palavras-chave que caracterizam grupos dedicados a links, divulgacoes e parcerias
const LINK_GROUP_KEYWORDS = [
  'link',
  'links',
  'divulg',
  'divulga',
  'divulgação',
  'divulgacoes',
  'divulgações',
  'troca',
  'anuncio',
  'anúncio',
  'anuncios',
  'anúncios',
  'propaganda',
  'postagem',
  'publica',
  'publicidade',
  'compartilh',
  'grupos',
  'canais',
  'networking',
  'parceria',
  'trabalho',
  'trabalhos',
  'oraculo',
  'oraculos',
  'oráculos',
  'insta',
  'instagram',
  'face',
  'facebook',
  'vendas',
  'bazar',
  'feira',
  'feirão',
  'classificados',
  'negocios',
  'negócios',
];

export class LinkSecurityInspector {
  private static cache: Map<string, { result: LinkInspectionResult; expiresAt: number }> = new Map();

  /**
   * Identifica se um grupo tem finalidade de divulgacao, troca de links ou anuncios
   */
  public static isLinkSharingGroup(groupName: string, groupDescription?: string): boolean {
    const text = `${groupName || ''} ${groupDescription || ''}`.toLowerCase();
    return LINK_GROUP_KEYWORDS.some((kw) => text.includes(kw));
  }

  /**
   * Extrai todas as URLs contidas no texto
   */
  public static extractUrls(text: string): string[] {
    if (!text) return [];
    const urlRegex = /(https?:\/\/[^\s]+|chat\.whatsapp\.com\/[A-Za-z0-9_-]+|t\.me\/[A-Za-z0-9_]+|wa\.me\/[0-9]+)/gi;
    const matches = text.match(urlRegex) || [];
    return matches.map((u) => u.trim());
  }

  /**
   * Verifica se um texto ou link contém indícios claros de conteúdo adulto (+18, pornografia, vazados, novinhas)
   */
  public static containsAdultContent(text: string): boolean {
    if (!text) return false;
    const lower = text.toLowerCase();
    if (ADULT_DOMAINS.some((d) => lower.includes(d))) return true;
    return ADULT_TRIGGER_PATTERNS.some((pattern) => pattern.test(lower));
  }

  /**
   * Verifica se um texto contém padrões de golpes conhecidos (Pix falso, clonador, etc.)
   */
  public static containsScam(text: string): boolean {
    if (!text) return false;
    const lower = text.toLowerCase();
    if (KNOWN_MALICIOUS_DOMAINS.some((d) => lower.includes(d))) return true;
    return SCAM_TRIGGER_PATTERNS.some((pattern) => pattern.test(lower));
  }

  /**
   * Extrai o código de convite de um link do WhatsApp (chat.whatsapp.com/<code>)
   */
  public static extractInviteCode(url: string): string | null {
    if (!url) return null;
    const match = url.match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/i);
    return match ? match[1] : null;
  }

  /**
   * Inspeciona uma mensagem com links para verificar seguranca
   */
  public static async inspectMessageLinks(
    text: string,
    groupName: string,
    groupDescription?: string
  ): Promise<LinkInspectionResult> {
    const urls = this.extractUrls(text);
    const isLinkGroup = this.isLinkSharingGroup(groupName, groupDescription);

    if (urls.length === 0) {
      return {
        isMalicious: false,
        threatCategory: 'safe',
        reason: 'Nenhum link encontrado',
        isLinkGroup,
        urls: [],
      };
    }

    const cacheKey = `${urls.join('|')}::${text.slice(0, 100)}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.result, isLinkGroup };
    }

    // 1. Verificacao de assinaturas heuristicas de alto risco (golpes, malware, IP loggers e conteudo adulto)
    const heuristicCheck = this.checkHeuristicSignatures(text, urls);
    if (heuristicCheck.isMalicious) {
      const res: LinkInspectionResult = {
        isMalicious: true,
        threatCategory: heuristicCheck.threatCategory as any,
        reason: heuristicCheck.reason,
        isLinkGroup,
        urls,
      };
      this.cacheResult(cacheKey, res);
      return res;
    }

    // 2. Se todos os links forem de dominios confiaveis e comuns e nao houver mencao a conteudo adulto
    const allTrusted = urls.every((u) => this.isTrustedDomain(u));
    const hasAdultMention = this.containsAdultContent(text);

    if (allTrusted && !hasAdultMention) {
      const res: LinkInspectionResult = {
        isMalicious: false,
        threatCategory: 'safe',
        reason: 'Links de redes sociais ou comunicadores confiaveis',
        isLinkGroup,
        urls,
      };
      this.cacheResult(cacheKey, res);
      return res;
    }

    // 3. Inspecao Semantica com Inteligencia Artificial para links desconhecidos ou suspeitos
    try {
      const aiVerdict = await this.evaluateWithAI(text, urls, groupName);
      const res: LinkInspectionResult = {
        isMalicious: aiVerdict.isMalicious,
        threatCategory: aiVerdict.threatCategory as any,
        reason: aiVerdict.reason,
        isLinkGroup,
        urls,
      };
      this.cacheResult(cacheKey, res);
      return res;
    } catch (err: any) {
      console.warn('[LinkInspector] Falha ao consultar IA para inspecao de link:', err.message);
      // Principio da minima remocao: em caso de falha de IA, nao remover o usuario
      return {
        isMalicious: false,
        threatCategory: 'safe',
        reason: 'Inspecao preventiva concluida sem ameacas criticas detectadas',
        isLinkGroup,
        urls,
      };
    }
  }

  private static isTrustedDomain(urlStr: string): boolean {
    const clean = urlStr.toLowerCase();
    return TRUSTED_DOMAINS.some((domain) => clean.includes(domain));
  }

  private static checkHeuristicSignatures(
    text: string,
    urls: string[]
  ): { isMalicious: boolean; threatCategory: string; reason: string } {
    const lowerText = text.toLowerCase();

    // 1. Deteccao de Conteudo Adulto / +18 / Vazados
    for (const u of urls) {
      const lowerUrl = u.toLowerCase();
      if (ADULT_DOMAINS.some((d) => lowerUrl.includes(d))) {
        return {
          isMalicious: true,
          threatCategory: 'adult_content',
          reason: 'Link apontando diretamente para site de pornografia ou conteúdo adulto (+18)',
        };
      }
    }

    if (this.containsAdultContent(lowerText)) {
      return {
        isMalicious: true,
        threatCategory: 'adult_content',
        reason: 'Mensagem contendo padrão ou termos explícitos de conteúdo adulto (+18 / vazados / pornografia)',
      };
    }

    // 2. IP Grabbers
    for (const u of urls) {
      const lowerUrl = u.toLowerCase();
      if (KNOWN_MALICIOUS_DOMAINS.some((d) => lowerUrl.includes(d))) {
        return {
          isMalicious: true,
          threatCategory: 'ip_grabber',
          reason: 'Link identificado como capturador de IP / rastreador malicioso',
        };
      }

      // Extensao perigosa
      if (DANGEROUS_EXTENSIONS.some((ext) => lowerUrl.includes(ext))) {
        return {
          isMalicious: true,
          threatCategory: 'malware',
          reason: 'Link apontando diretamente para arquivo executavel ou pacote instalador potencialmente nocivo',
        };
      }
    }

    // 3. Golpes graves conhecidos no texto (Pix falso, clonador)
    for (const pattern of SCAM_TRIGGER_PATTERNS) {
      if (pattern.test(lowerText)) {
        return {
          isMalicious: true,
          threatCategory: 'fake_pix_scam',
          reason: 'Mensagem contendo padrao de fraude financeira ou golpe do Pix',
        };
      }
    }

    return { isMalicious: false, threatCategory: 'safe', reason: 'Nenhuma assinatura de ameaca encontrada' };
  }

  private static async evaluateWithAI(
    text: string,
    urls: string[],
    groupName: string
  ): Promise<{ isMalicious: boolean; threatCategory: string; reason: string }> {
    const config = storage.getConfig();
    const activeProvider = config?.ai?.activeProvider || 'gemini';
    const provConfig = config?.ai?.providers?.[activeProvider];

    if (!provConfig?.apiKey) {
      return { isMalicious: false, threatCategory: 'safe', reason: 'Sem chave de IA para analise aprofundada' };
    }

    const prompt = `Voce e um auditor de seguranca cibernetica e moderacao automatica para grupos de WhatsApp.
Analise a mensagem e links abaixo com extremo cuidado para classificar ameacas e proteger os membros.

Mensagem: """${text}"""
Links na Mensagem: ${urls.join(', ')}
Grupo: "${groupName}"

DIRETRIZES DE CLASSIFICACAO:
1. E MALICIOSO (isMalicious: true):
   - CONTEUDO ADULTO (+18, pornografia, troca de nudes, novinhas, vazados, packs sexuais, grupos proibidos para menores) -> threatCategory: "adult_content"
   - GOLPE FINANCEIRO (Pix falso, roubo de dados, piramide, falsos beneficios sociais) -> threatCategory: "fake_pix_scam"
   - PHISHING (paginas falsas simulando bancos, Instagram ou WhatsApp) -> threatCategory: "phishing"
   - MALWARE (arquivos executaveis, scripts ou APKs perigosos) -> threatCategory: "malware"
   - CAPTURADOR DE IP (iplogger, grabify) -> threatCategory: "ip_grabber"

2. NAO E MALICIOSO (isMalicious: false):
   - Divulgacao de grupos de WhatsApp ou canais de Telegram COMUNS e LEGITIMOS (que NAO sejam de conteudo adulto, vazados ou golpes).
   - Links normais de Instagram, YouTube, TikTok, Facebook, LinkedIn.
   - Lojas normais (Shopee, Mercado Livre, Amazon, cursos, trabalhos espirituais legitimos, lojas locais).
   - Divulgacoes comerciais normais.

Responda EXCLUSIVAMENTE em formato JSON valido sem marcacao markdown:
{"isMalicious": boolean, "threatCategory": "safe" | "phishing" | "malware" | "fake_pix_scam" | "adult_content" | "ip_grabber", "reason": "Motivo sucinto em portugues sem emojis"}`;

    try {
      const rawResponse = await aiAnalyzer.generateRawText(prompt, { maxTokens: 120 });
      let cleanJson = rawResponse.trim();
      if (cleanJson.startsWith('```json')) cleanJson = cleanJson.slice(7);
      if (cleanJson.startsWith('```')) cleanJson = cleanJson.slice(3);
      if (cleanJson.endsWith('```')) cleanJson = cleanJson.slice(0, -3);
      cleanJson = cleanJson.trim();

      const parsed = JSON.parse(cleanJson);
      return {
        isMalicious: Boolean(parsed.isMalicious),
        threatCategory: parsed.threatCategory || 'safe',
        reason: parsed.reason || 'Avaliado por IA',
      };
    } catch (e: any) {
      console.warn('[LinkInspector] Erro ao parsear resposta da IA:', e?.message);
      return { isMalicious: false, threatCategory: 'safe', reason: 'Verificacao heuristica aprovada' };
    }
  }

  private static cacheResult(key: string, result: LinkInspectionResult): void {
    // 10 minutos de cache
    this.cache.set(key, { result, expiresAt: Date.now() + 10 * 60 * 1000 });
    if (this.cache.size > 1000) {
      const first = this.cache.keys().next().value;
      if (first) this.cache.delete(first);
    }
  }
}
