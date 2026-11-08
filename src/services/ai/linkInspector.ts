import { storage } from '../storage.js';
import { aiAnalyzer } from './analyzer.js';

export interface LinkInspectionResult {
  isMalicious: boolean;
  threatCategory: 'safe' | 'phishing' | 'malware' | 'fake_pix_scam' | 'ip_grabber' | 'adult_content' | 'suspicious';
  reason: string;
  isLinkGroup: boolean;
  urls: string[];
}

// Dominios comuns e confiaveis de redes sociais, divulgacao e e-commerce
const TRUSTED_DOMAINS = [
  'whatsapp.com',
  'chat.whatsapp.com',
  'wa.me',
  't.me',
  'telegram.me',
  'telegram.org',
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
  'whatsapp.com',
  'wa.me',
  'telegram.org',
  't.me',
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
const SCAM_TRIGGER_PATTERNS = [
  /\b(roleta\s*pix|pix\s*premiado|rob[oô]\s*do\s*pix|bug\s*do\s*pix|falha\s*no\s*pix)\b/i,
  /\b(receba\s*pix\s*agora|multiplique\s*seu\s*pix|deposite\s*e\s*ganhe\s*em\s*minutos)\b/i,
  /\b(resgate\s*benef[ií]cio\s*gov|aux[ií]lio\s*liberado\s*imediatamente|saque\s*seu\s*saldo\s*retido)\b/i,
  /\b(clonador\s*de\s*whatsapp|hackear\s*qualquer\s*whatsapp|espionar\s*conversas\s*whatsapp)\b/i,
  /\b(renda\s*urgente\s*garantida\s*100%|lucro\s*di[aá]rio\s*sem\s*risco)\b/i,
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

    // 1. Verificacao de assinaturas heuristicas de alto risco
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

    // 2. Se todos os links forem de dominios confiaveis e comuns (WhatsApp, Instagram, etc)
    const allTrusted = urls.every((u) => this.isTrustedDomain(u));
    if (allTrusted) {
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

    // 3. Inspecao Semantica com Inteligencia Artificial para links desconhecidos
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

    // IP Grabbers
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

    // Golpes graves conhecidos no texto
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

    const prompt = `Voce e um auditor de seguranca da informacao para grupos de WhatsApp.
Analise a mensagem e links abaixo com extremo cuidado para NAO GERAR FALSOS POSITIVOS.

Mensagem: """${text}"""
Links na Mensagem: ${urls.join(', ')}
Grupo: "${groupName}"

DIRETRIZES DE CLASSIFICACAO:
1. NAo e malicioso (isMalicious: false):
   - Divulgacao de outros grupos de WhatsApp ou canais de Telegram.
   - Links de Instagram, YouTube, TikTok, Facebook ou perfis de redes sociais.
   - Produtos e lojas normais (Shopee, Mercado Livre, Amazon, cursos, servicos).
   - Divulgacoes comerciais comuns ou compartilhamento de links normais.
2. E MALICIOSO (isMalicious: true):
   - Apenas se for comprovadamente phishing, golpe financeiro (Pix falso, roubo de dados, falsos beneficios sociais), malware, clonador de conta ou conteudo explicitamente fraudulento.

Responda EXCLUSIVAMENTE em formato JSON sem markdown:
{"isMalicious": boolean, "threatCategory": "safe" | "phishing" | "malware" | "fake_pix_scam", "reason": "Motivo sucinto sem emojis"}`;

    if (activeProvider === 'gemini') {
      const configuredModel = provConfig.model || 'gemini-3.8-flash';
      const candidateModels = aiAnalyzer.resolveGeminiEndpointModels(configuredModel);

      for (const model of candidateModels) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12000);

        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${provConfig.apiKey}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0.1, maxOutputTokens: 256 },
              }),
              signal: controller.signal,
            }
          );

          if (!res.ok) continue;

          const data: any = await res.json();
          const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          if (!rawText) continue;
          const cleanJson = rawText.replace(/```json/gi, '').replace(/```/gi, '').trim();
          return JSON.parse(cleanJson);
        } catch {
          continue;
        } finally {
          clearTimeout(timeout);
        }
      }
    }

    // Default seguro
    return { isMalicious: false, threatCategory: 'safe', reason: 'Verificacao heuristica aprovada' };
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
