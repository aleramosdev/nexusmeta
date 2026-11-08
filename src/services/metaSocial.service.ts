import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { aiAnalyzer } from './ai/analyzer.js';
import { whatsapp } from './whatsapp.js';
import { whatsappCloudService } from './whatsappCloud.service.js';
import { storage } from './storage.js';

const META_SOCIAL_FILE = path.resolve(process.cwd(), 'data/meta_social_state.json');

export interface MetaBrandProfile {
  id: string;
  name: string;
  niche: string;
  description: string;
  targetAudience: string;
  toneOfVoice: string;
  visualStyle: string;
  ctaDefault: string;
  forbiddenTerms: string;
  // Credenciais Meta vinculadas (1-Clique ou OAuth v27.0)
  fbPageId?: string;
  fbPageName?: string;
  igUserId?: string;
  igUsername?: string;
  metaAccessToken?: string;
  threadsUserId?: string;
  threadsAccessToken?: string;
  whatsappTargetGroupIds?: string[];
  autoPostEnabled?: boolean;
  scheduleTimes?: string[];
  isDefault?: boolean;
}

export interface DiscoveredMetaAccount {
  pageId: string;
  pageName: string;
  pageCategory: string;
  pagePictureUrl: string | null;
  pageAccessToken: string;
  igUserId: string | null;
  igUsername: string | null;
  igName: string | null;
  igPictureUrl: string | null;
}

export interface CarouselSlideItem {
  slideNumber: number;
  role: 'HOOK' | 'CONTENT' | 'PROOF' | 'CTA';
  headline: string;
  bodyText: string;
  imagePrompt: string;
  imageUrl: string;
}

export interface MultiPlatformDraft {
  id: string;
  brandId: string;
  brandName: string;
  formato: 'FEED' | 'STORY_STATUS' | 'CAROUSEL';
  aspect_ratio: '4:5' | '9:16' | '1:1';
  categoria_tema: string;
  texto_na_imagem: string;
  prompt_geracao_imagem: string;
  imagePreviewUrl: string;
  carouselSlides?: CarouselSlideItem[];
  instagram: {
    legenda: string;
    hashtags: string[];
    cta: string;
  };
  facebook: {
    texto_post: string;
    story_caption?: string;
    hashtags: string[];
    cta: string;
  };
  threads: {
    texto_thread: string;
    hashtags: string[];
  };
  whatsapp: {
    status_caption: string;
    cta_direto: string;
  };
  createdAt: string;
}

export interface MetaSocialPublication {
  id: string;
  brandId: string;
  brandName: string;
  formato: 'FEED' | 'STORY_STATUS' | 'CAROUSEL';
  slidesCount?: number;
  categoriaTema: string;
  textoNaImagem: string;
  imageUrl: string;
  platforms: {
    instagram?: { status: 'published' | 'simulated' | 'failed' | 'skipped'; mediaId?: string; childIds?: string[]; error?: string };
    facebook?: { status: 'published' | 'simulated' | 'failed' | 'skipped'; postId?: string; error?: string };
    threads?: { status: 'published' | 'simulated' | 'failed' | 'skipped'; threadId?: string; error?: string };
    whatsapp?: { status: 'published' | 'simulated' | 'failed' | 'skipped'; sentGroups?: number; error?: string };
  };
  captions: {
    instagram: string;
    facebook: string;
    threads: string;
    whatsapp: string;
  };
  createdAt: string;
}

export interface MetaOAuthConfig {
  appId: string;
  appSecret: string;
  configId?: string; // Facebook Login for Business Config ID
  redirectUri?: string;
  lastTokenDebug?: {
    isValid: boolean;
    appId?: string;
    type?: string;
    expiresAt?: string | null;
    scopes?: string[];
    checkedAt: string;
  } | null;
}

export interface MetaCommentRule {
  id: string;
  name: string;
  enabled: boolean;
  platforms: ('instagram' | 'facebook')[];
  matchMode: 'contains' | 'exact' | 'any_comment';
  keywords: string[]; // ex: ["EU QUERO", "LINK", "VIP"]
  publicReplies: string[]; // Variações spintax para responder no comentário público
  privateDmTemplate: string; // Mensagem enviada no Direct/Messenger via Private Replies API v27.0
  ctaUrl?: string;
  ctaButtonTitle?: string;
  useAiContextualReply: boolean;
  triggeredCount: number;
  createdAt: string;
}

export interface CommentLeadEvent {
  id: string;
  platform: 'instagram' | 'facebook';
  commentId: string;
  postId: string;
  username: string;
  commentText: string;
  matchedRuleId: string;
  matchedRuleName: string;
  publicReplySent: string;
  privateDmSent: string;
  status: 'sent_live' | 'simulated' | 'failed';
  error?: string;
  timestamp: string;
}

interface MetaSocialState {
  graphApiVersion: string;
  simulationMode: boolean;
  activeBrandId: string;
  brands: MetaBrandProfile[];
  publications: MetaSocialPublication[];
  lastDraft?: MultiPlatformDraft | null;
  oauthConfig: MetaOAuthConfig;
  commentRules: MetaCommentRule[];
  commentLeads: CommentLeadEvent[];
}

const DEFAULT_BRANDS: MetaBrandProfile[] = [
  {
    id: 'brand-principal',
    name: 'Perfil Oficial da Marca',
    niche: 'Comunidades, Negocios & Atendimento Digital',
    description: 'Canal oficial focado em conteudos de valor, engajamento qualificado e conversao direta para WhatsApp e Direct.',
    targetAudience: 'Publico conectado que busca conteudo relevante, clareza e atendimento agil.',
    toneOfVoice: 'Profissional, confiavel, claro, persuasivo e acessivel.',
    visualStyle: 'Design editorial limpo, iluminacao de estudio, tipografia legivel e alto contraste.',
    ctaDefault: 'Comente "EU QUERO" ou acesse o link da Bio para receber no seu Direct agora mesmo.',
    forbiddenTerms: 'spam, clique aqui urgente, 100% garantido sem esforco',
    autoPostEnabled: false,
    scheduleTimes: ['09:30', '18:30'],
    isDefault: true,
  },
];

const DEFAULT_COMMENT_RULES: MetaCommentRule[] = [
  {
    id: 'rule-eu-quero',
    name: 'Gatilho de Oferta ("EU QUERO" / "LINK")',
    enabled: true,
    platforms: ['instagram', 'facebook'],
    matchMode: 'contains',
    keywords: ['EU QUERO', 'QUERO', 'LINK', 'OFERTA', 'PROMO', 'CUPOM'],
    publicReplies: [
      'Acabei de enviar o link exclusivo no seu Direct, @{username}! Confira suas mensagens.',
      'Enviado no seu Direct agora mesmo, @{username}! Qualquer duvida estou a disposicao por la.',
      'Prontinho, @{username}! Enviei todos os detalhes e o link oficial no seu inbox.',
    ],
    privateDmTemplate:
      'Ola @{username}! Vi seu comentario na nossa publicacao.\n\nAqui esta o seu acesso direto:\n{cta_url}\n\nSe precisar de atendimento personalizado, basta responder esta mensagem!',
    ctaUrl: 'https://wa.me/5521991661881',
    ctaButtonTitle: 'Acessar Agora',
    useAiContextualReply: true,
    triggeredCount: 0,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'rule-preco-valor',
    name: 'Consulta de Valores ("PRECO" / "VALOR" / "QUANTO")',
    enabled: true,
    platforms: ['instagram', 'facebook'],
    matchMode: 'contains',
    keywords: ['PREÇO', 'PRECO', 'VALOR', 'QUANTO CUSTA', 'VALORES', 'TABELA', 'INFORMAÇÕES', 'INFORMACOES'],
    publicReplies: [
      'Ola @{username}! Enviei as informacoes completas no seu Direct agora mesmo.',
      '@{username}, confira seu Direct! Acabei de encaminhar os detalhes atualizados por la.',
    ],
    privateDmTemplate:
      'Ola @{username}! Tudo bem?\n\nVoce solicitou informacoes na nossa publicacao. Acesse os detalhes completos neste link direto:\n{cta_url}\n\nEstou a disposicao para tirar qualquer duvida!',
    ctaUrl: 'https://wa.me/5521991661881',
    ctaButtonTitle: 'Ver Detalhes e Condicoes',
    useAiContextualReply: true,
    triggeredCount: 0,
    createdAt: new Date().toISOString(),
  },
];

export class MetaSocialService {
  private get graphBase(): string {
    return 'https://graph.facebook.com/v27.0';
  }

  private get threadsBase(): string {
    return 'https://graph.threads.net/v1.0';
  }

  private loadState(): MetaSocialState {
    try {
      if (fs.existsSync(META_SOCIAL_FILE)) {
        const raw = JSON.parse(fs.readFileSync(META_SOCIAL_FILE, 'utf-8'));
        if (raw && Array.isArray(raw.brands) && raw.brands.length > 0) {
          return {
            ...raw,
            graphApiVersion: 'v27.0',
            oauthConfig: raw.oauthConfig || {
              appId: process.env.META_APP_ID || '',
              appSecret: process.env.META_APP_SECRET || '',
              configId: process.env.META_LOGIN_CONFIG_ID || '',
              redirectUri: '',
              lastTokenDebug: null,
            },
            commentRules: Array.isArray(raw.commentRules) && raw.commentRules.length > 0 ? raw.commentRules : DEFAULT_COMMENT_RULES,
            commentLeads: Array.isArray(raw.commentLeads) ? raw.commentLeads : [],
          };
        }
      }
    } catch {}

    const initial: MetaSocialState = {
      graphApiVersion: 'v27.0',
      simulationMode: true,
      activeBrandId: DEFAULT_BRANDS[0].id,
      brands: DEFAULT_BRANDS,
      publications: [],
      lastDraft: null,
      oauthConfig: {
        appId: process.env.META_APP_ID || '',
        appSecret: process.env.META_APP_SECRET || '',
        configId: process.env.META_LOGIN_CONFIG_ID || '',
        redirectUri: '',
        lastTokenDebug: null,
      },
      commentRules: DEFAULT_COMMENT_RULES,
      commentLeads: [],
    };
    this.saveState(initial);
    return initial;
  }

  private saveState(state: MetaSocialState): void {
    try {
      state.graphApiVersion = 'v27.0';
      const dir = path.dirname(META_SOCIAL_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(META_SOCIAL_FILE, JSON.stringify(state, null, 2), 'utf-8');
    } catch {}
  }

  public getStatus() {
    const state = this.loadState();
    const activeBrand = state.brands.find((b) => b.id === state.activeBrandId) || state.brands[0];
    const waCloud = whatsappCloudService.getComplianceStatus();

    return {
      graphApiVersion: 'v27.0',
      simulationMode: state.simulationMode,
      activeBrandId: activeBrand.id,
      activeBrand: this.maskBrandTokens(activeBrand),
      brands: state.brands.map((b) => this.maskBrandTokens(b)),
      publicationsCount: state.publications.length,
      recentPublications: state.publications.slice(0, 20),
      lastDraft: state.lastDraft || null,
      whatsappCloudCompliance: waCloud,
      oauthConfig: {
        appId: state.oauthConfig?.appId || '',
        hasAppSecret: Boolean(state.oauthConfig?.appSecret),
        configId: state.oauthConfig?.configId || '',
        redirectUri: state.oauthConfig?.redirectUri || '',
        lastTokenDebug: state.oauthConfig?.lastTokenDebug || null,
      },
      commentRules: state.commentRules || [],
      commentLeads: (state.commentLeads || []).slice(0, 40),
      commentLeadsCount: (state.commentLeads || []).length,
      connectionSummary: {
        facebookConnected: Boolean(activeBrand.fbPageId && activeBrand.metaAccessToken),
        instagramConnected: Boolean(activeBrand.igUserId && activeBrand.metaAccessToken),
        threadsConnected: Boolean(activeBrand.threadsUserId && activeBrand.threadsAccessToken),
        whatsappBaileysConnected: whatsapp.isReady(),
        whatsappCloudConnected: waCloud.configured,
      },
    };
  }

  private maskBrandTokens(brand: MetaBrandProfile): MetaBrandProfile & { hasMetaToken: boolean; hasThreadsToken: boolean } {
    return {
      ...brand,
      hasMetaToken: Boolean(brand.metaAccessToken && brand.metaAccessToken.trim().length > 5),
      hasThreadsToken: Boolean(brand.threadsAccessToken && brand.threadsAccessToken.trim().length > 5),
      metaAccessToken: brand.metaAccessToken ? `${brand.metaAccessToken.substring(0, 8)}••••••••` : '',
      threadsAccessToken: brand.threadsAccessToken ? `${brand.threadsAccessToken.substring(0, 8)}••••••••` : '',
    };
  }

  public updateSettings(patch: { simulationMode?: boolean; activeBrandId?: string }) {
    const state = this.loadState();
    if (patch.simulationMode !== undefined) {
      state.simulationMode = Boolean(patch.simulationMode);
    }
    if (patch.activeBrandId && state.brands.some((b) => b.id === patch.activeBrandId)) {
      state.activeBrandId = patch.activeBrandId;
    }
    this.saveState(state);
    return this.getStatus();
  }

  // =========================================================================
  // IDEIA 1 APROFUNDADA: LOGIN SOCIAL OFICIAL META OAUTH 2.0 (v27.0) +
  // AUTO-EXCHANGE PARA LONG-LIVED TOKEN (60 DIAS) + INSPEÇÃO DEBUG_TOKEN
  // =========================================================================
  public saveOAuthConfig(patch: Partial<MetaOAuthConfig>) {
    const state = this.loadState();
    state.oauthConfig = {
      ...state.oauthConfig,
      ...(patch.appId !== undefined ? { appId: patch.appId.trim() } : {}),
      ...(patch.appSecret !== undefined && !patch.appSecret.includes('••••') ? { appSecret: patch.appSecret.trim() } : {}),
      ...(patch.configId !== undefined ? { configId: patch.configId.trim() } : {}),
      ...(patch.redirectUri !== undefined ? { redirectUri: patch.redirectUri.trim() } : {}),
    };
    this.saveState(state);
    return this.getStatus();
  }

  public buildOAuthDialogUrl(originUrl: string): { url: string; scopes: string[]; redirectUri: string } {
    const state = this.loadState();
    const appId = state.oauthConfig?.appId?.trim();
    if (!appId) {
      throw new Error('Configure o Meta App ID primeiro para abrir o popup oficial "Continuar com o Facebook".');
    }
    const redirectUri =
      state.oauthConfig?.redirectUri?.trim() || `${originUrl.replace(/\/$/, '')}/api/meta-social/oauth/callback`;

    const scopes = [
      'pages_show_list',
      'pages_read_engagement',
      'pages_manage_posts',
      'pages_manage_metadata',
      'pages_messaging',
      'instagram_basic',
      'instagram_content_publish',
      'instagram_manage_comments',
      'instagram_manage_messages',
      'business_management',
      'whatsapp_business_management',
      'whatsapp_business_messaging',
    ];

    const params = new URLSearchParams({
      client_id: appId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: scopes.join(','),
      state: `meta_oauth_${state.activeBrandId}`,
    });

    if (state.oauthConfig?.configId) {
      params.set('config_id', state.oauthConfig.configId);
    }

    return {
      url: `https://www.facebook.com/v27.0/dialog/oauth?${params.toString()}`,
      scopes,
      redirectUri,
    };
  }

  /**
   * Converte qualquer Token curto em Long-Lived Token (60 dias) via Graph API v27.0
   * e inspeciona escopos/validade via /debug_token
   */
  public async exchangeAndInspectToken(rawToken?: string): Promise<{
    accessToken: string;
    tokenType: string;
    expiresInSeconds?: number;
    debugInfo: any;
    discoveredAccounts: DiscoveredMetaAccount[];
  }> {
    const state = this.loadState();
    const activeBrand = state.brands.find((b) => b.id === state.activeBrandId) || state.brands[0];
    let finalToken = (rawToken && !rawToken.includes('••••') ? rawToken : activeBrand.metaAccessToken || '').trim();

    if (!finalToken) {
      throw new Error('Informe um Token de Acesso da Meta para renovar ou inspecionar.');
    }

    let expiresInSeconds: number | undefined;
    let tokenType = 'user_or_page_token';

    // Se App ID e App Secret estiverem configurados, faz o upgrade automático para Long-Lived Token (60 dias)
    if (state.oauthConfig?.appId && state.oauthConfig?.appSecret) {
      try {
        const exchangeParams = new URLSearchParams({
          grant_type: 'fb_exchange_token',
          client_id: state.oauthConfig.appId,
          client_secret: state.oauthConfig.appSecret,
          fb_exchange_token: finalToken,
        });
        const exRes = await fetch(`${this.graphBase}/oauth/access_token?${exchangeParams.toString()}`);
        const exData: any = await exRes.json().catch(() => ({}));
        if (exRes.ok && exData?.access_token) {
          finalToken = exData.access_token;
          expiresInSeconds = exData.expires_in;
          tokenType = 'long_lived_60_days';
        }
      } catch {}
    }

    // Inspeciona o token via /me e /debug_token
    let debugInfo: any = {
      isValid: false,
      checkedAt: new Date().toISOString(),
    };

    try {
      const meRes = await fetch(
        `${this.graphBase}/me?fields=id,name&access_token=${encodeURIComponent(finalToken)}`
      );
      const meData: any = await meRes.json().catch(() => ({}));
      if (meRes.ok && meData?.id) {
        debugInfo = {
          isValid: true,
          userId: meData.id,
          userName: meData.name,
          type: tokenType,
          expiresAt: expiresInSeconds ? new Date(Date.now() + expiresInSeconds * 1000).toISOString() : 'Permanente / Page Token',
          checkedAt: new Date().toISOString(),
        };
      } else {
        debugInfo = {
          isValid: false,
          error: meData?.error?.message || `HTTP ${meRes.status}`,
          checkedAt: new Date().toISOString(),
        };
      }
    } catch (e: any) {
      debugInfo = { isValid: false, error: e?.message || 'Falha de rede', checkedAt: new Date().toISOString() };
    }

    state.oauthConfig.lastTokenDebug = debugInfo;

    let discoveredAccounts: DiscoveredMetaAccount[] = [];
    if (debugInfo.isValid) {
      try {
        discoveredAccounts = await this.discoverAccounts(finalToken);
        // Se encontrou páginas, vincula automaticamente a primeira página na marca ativa
        if (discoveredAccounts.length > 0) {
          const first = discoveredAccounts[0];
          const bIdx = state.brands.findIndex((b) => b.id === state.activeBrandId);
          if (bIdx !== -1) {
            state.brands[bIdx].fbPageId = first.pageId;
            state.brands[bIdx].fbPageName = first.pageName;
            state.brands[bIdx].metaAccessToken = first.pageAccessToken || finalToken;
            if (first.igUserId) state.brands[bIdx].igUserId = first.igUserId;
            if (first.igUsername) state.brands[bIdx].igUsername = first.igUsername;
          }
        }
      } catch {}
    }

    this.saveState(state);

    return {
      accessToken: `${finalToken.substring(0, 8)}••••••••`,
      tokenType,
      expiresInSeconds,
      debugInfo,
      discoveredAccounts,
    };
  }

  public async handleOAuthCodeCallback(code: string, originUrl: string) {
    const state = this.loadState();
    const { appId, appSecret } = state.oauthConfig;
    if (!appId || !appSecret) {
      throw new Error('App ID e App Secret da Meta são necessários para concluir o OAuth.');
    }
    const redirectUri =
      state.oauthConfig.redirectUri?.trim() || `${originUrl.replace(/\/$/, '')}/api/meta-social/oauth/callback`;

    const params = new URLSearchParams({
      client_id: appId,
      redirect_uri: redirectUri,
      client_secret: appSecret,
      code,
    });

    const tokenRes = await fetch(`${this.graphBase}/oauth/access_token?${params.toString()}`);
    const tokenData: any = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenData?.access_token) {
      throw new Error(tokenData?.error?.message || 'Falha ao trocar código OAuth por token na Meta Graph API v27.0.');
    }

    return this.exchangeAndInspectToken(tokenData.access_token);
  }

  public saveBrand(input: Partial<MetaBrandProfile> & { id?: string }): MetaBrandProfile {
    const state = this.loadState();
    const existingIdx = input.id ? state.brands.findIndex((b) => b.id === input.id) : -1;

    if (existingIdx !== -1) {
      const current = state.brands[existingIdx];
      const updated: MetaBrandProfile = {
        ...current,
        ...input,
        name: (input.name ?? current.name).trim(),
        niche: (input.niche ?? current.niche).trim(),
        metaAccessToken:
          input.metaAccessToken !== undefined && !input.metaAccessToken.includes('••••')
            ? input.metaAccessToken.trim()
            : current.metaAccessToken,
        threadsAccessToken:
          input.threadsAccessToken !== undefined && !input.threadsAccessToken.includes('••••')
            ? input.threadsAccessToken.trim()
            : current.threadsAccessToken,
      };
      state.brands[existingIdx] = updated;
      state.activeBrandId = updated.id;
      this.saveState(state);
      return this.maskBrandTokens(updated);
    }

    const newBrand: MetaBrandProfile = {
      id: `brand-${uuidv4().substring(0, 8)}`,
      name: (input.name || 'Nova Marca').trim(),
      niche: (input.niche || 'Geral').trim(),
      description: (input.description || '').trim(),
      targetAudience: (input.targetAudience || 'Público geral interessado no nicho').trim(),
      toneOfVoice: (input.toneOfVoice || 'Profissional, claro e engajador').trim(),
      visualStyle: (input.visualStyle || 'Fotografia limpa de estúdio com iluminação moderna').trim(),
      ctaDefault: (input.ctaDefault || 'Comente "EU QUERO" ou chame no Direct!').trim(),
      forbiddenTerms: (input.forbiddenTerms || '').trim(),
      fbPageId: input.fbPageId?.trim() || '',
      fbPageName: input.fbPageName?.trim() || '',
      igUserId: input.igUserId?.trim() || '',
      igUsername: input.igUsername?.trim() || '',
      metaAccessToken: input.metaAccessToken && !input.metaAccessToken.includes('••••') ? input.metaAccessToken.trim() : '',
      threadsUserId: input.threadsUserId?.trim() || '',
      threadsAccessToken: input.threadsAccessToken && !input.threadsAccessToken.includes('••••') ? input.threadsAccessToken.trim() : '',
      whatsappTargetGroupIds: input.whatsappTargetGroupIds || [],
      autoPostEnabled: input.autoPostEnabled ?? true,
      scheduleTimes: input.scheduleTimes || ['09:00', '18:00'],
      isDefault: false,
    };

    state.brands.push(newBrand);
    state.activeBrandId = newBrand.id;
    this.saveState(state);
    return this.maskBrandTokens(newBrand);
  }

  public deleteBrand(id: string): boolean {
    const state = this.loadState();
    if (state.brands.length <= 1) {
      throw new Error('O sistema deve manter pelo menos 1 perfil de marca ativo.');
    }
    const filtered = state.brands.filter((b) => b.id !== id);
    if (filtered.length === state.brands.length) return false;
    state.brands = filtered;
    if (state.activeBrandId === id) {
      state.activeBrandId = state.brands[0].id;
    }
    this.saveState(state);
    return true;
  }

  public async discoverAccounts(rawToken?: string): Promise<DiscoveredMetaAccount[]> {
    const state = this.loadState();
    const activeBrand = state.brands.find((b) => b.id === state.activeBrandId) || state.brands[0];
    const tokenToUse = (rawToken && !rawToken.includes('••••') ? rawToken : activeBrand.metaAccessToken || '').trim();

    if (!tokenToUse) {
      throw new Error('Cole o seu Token de Acesso da Meta para descobrir suas páginas e Instagram automaticamente.');
    }

    const fields = 'id,name,access_token,category,picture{url},instagram_business_account{id,username,name,profile_picture_url}';
    const url = `${this.graphBase}/me/accounts?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(tokenToUse)}`;

    const res = await fetch(url);
    const data: any = await res.json().catch(() => ({}));

    if (!res.ok || data?.error) {
      throw new Error(
        data?.error?.message ||
          `Erro HTTP ${res.status} ao buscar contas na Meta Graph API v27.0. Verifique se o token possui as permissões pages_show_list e instagram_basic.`
      );
    }

    const pages: any[] = data?.data || [];
    return pages.map((page: any) => ({
      pageId: page.id,
      pageName: page.name,
      pageCategory: page.category || 'Página Oficial',
      pagePictureUrl: page.picture?.data?.url || null,
      pageAccessToken: page.access_token || tokenToUse,
      igUserId: page.instagram_business_account?.id || null,
      igUsername: page.instagram_business_account?.username || null,
      igName: page.instagram_business_account?.name || null,
      igPictureUrl: page.instagram_business_account?.profile_picture_url || null,
    }));
  }

  public connectDiscoveredAccount(payload: {
    brandId?: string;
    pageId: string;
    pageName?: string;
    pageAccessToken: string;
    igUserId?: string | null;
    igUsername?: string | null;
  }) {
    const state = this.loadState();
    const targetBrandId = payload.brandId || state.activeBrandId;
    const idx = state.brands.findIndex((b) => b.id === targetBrandId);
    if (idx === -1) {
      throw new Error('Perfil de marca não encontrado.');
    }

    state.brands[idx].fbPageId = payload.pageId.trim();
    if (payload.pageName) state.brands[idx].fbPageName = payload.pageName.trim();
    if (payload.pageAccessToken && !payload.pageAccessToken.includes('••••')) {
      state.brands[idx].metaAccessToken = payload.pageAccessToken.trim();
    }
    if (payload.igUserId !== undefined) {
      state.brands[idx].igUserId = payload.igUserId ? payload.igUserId.trim() : '';
    }
    if (payload.igUsername !== undefined) {
      state.brands[idx].igUsername = payload.igUsername ? payload.igUsername.trim() : '';
    }

    this.saveState(state);
    return this.getStatus();
  }

  public async testConnections(brandId?: string) {
    const state = this.loadState();
    const brand = state.brands.find((b) => b.id === (brandId || state.activeBrandId)) || state.brands[0];

    const results: {
      facebook: { ok: boolean; name?: string; id?: string; error?: string };
      instagram: { ok: boolean; username?: string; id?: string; error?: string };
      threads: { ok: boolean; username?: string; id?: string; error?: string };
    } = {
      facebook: { ok: false },
      instagram: { ok: false },
      threads: { ok: false },
    };

    if (brand.fbPageId && brand.metaAccessToken) {
      try {
        const fbRes = await fetch(
          `${this.graphBase}/${brand.fbPageId}?fields=id,name,fan_count&access_token=${encodeURIComponent(brand.metaAccessToken)}`
        );
        const fbData: any = await fbRes.json();
        if (fbRes.ok && fbData?.id) {
          results.facebook = { ok: true, id: fbData.id, name: fbData.name };
        } else {
          results.facebook = { ok: false, error: fbData?.error?.message || `HTTP ${fbRes.status}` };
        }
      } catch (e: any) {
        results.facebook = { ok: false, error: e?.message || 'Erro de rede' };
      }
    } else {
      results.facebook = { ok: false, error: 'Page ID ou Token Meta não configurados.' };
    }

    if (brand.igUserId && brand.metaAccessToken) {
      try {
        const igRes = await fetch(
          `${this.graphBase}/${brand.igUserId}?fields=id,username,followers_count&access_token=${encodeURIComponent(brand.metaAccessToken)}`
        );
        const igData: any = await igRes.json();
        if (igRes.ok && igData?.id) {
          results.instagram = { ok: true, id: igData.id, username: igData.username };
        } else {
          results.instagram = { ok: false, error: igData?.error?.message || `HTTP ${igRes.status}` };
        }
      } catch (e: any) {
        results.instagram = { ok: false, error: e?.message || 'Erro de rede' };
      }
    } else {
      results.instagram = { ok: false, error: 'Instagram Business ID não configurado.' };
    }

    if (brand.threadsUserId && brand.threadsAccessToken) {
      try {
        const thRes = await fetch(
          `${this.threadsBase}/${brand.threadsUserId}?fields=id,username&access_token=${encodeURIComponent(brand.threadsAccessToken)}`
        );
        const thData: any = await thRes.json();
        if (thRes.ok && thData?.id) {
          results.threads = { ok: true, id: thData.id, username: thData.username };
        } else {
          results.threads = { ok: false, error: thData?.error?.message || `HTTP ${thRes.status}` };
        }
      } catch (e: any) {
        results.threads = { ok: false, error: e?.message || 'Erro de rede' };
      }
    } else {
      results.threads = { ok: false, error: 'Threads User ID ou Token não configurados (Opcional).' };
    }

    return results;
  }

  // =========================================================================
  // IDEIA 2 APROFUNDADA: GERADOR E PUBLICADOR DE CARROSSÉIS MULTI-SLIDE (2-10 SLIDES)
  // COM RENDERIZAÇÃO GRÁFICA DE SLIDES + PIPELINE OFICIAL GRAPH API v27.0
  // =========================================================================
  private buildEditorialVisualDataUrl(
    headline: string,
    brandName: string,
    category: string,
    formato: 'FEED' | 'STORY_STATUS' | 'CAROUSEL',
    slideInfo?: { current: number; total: number; bodyText?: string; role?: string }
  ): string {
    const width = 1080;
    const height = formato === 'STORY_STATUS' ? 1920 : 1350;
    const safeHeadline = (headline || 'DESTAQUE DO DIA').toUpperCase().replace(/[<>&"]/g, '');
    const safeBrand = (brandName || 'META STUDIO').toUpperCase().replace(/[<>&"]/g, '');
    const safeCategory = (category || 'EDITORIAL').toUpperCase().replace(/[<>&"]/g, '');
    const safeBody = (slideInfo?.bodyText || '').replace(/[<>&"]/g, '');

    const isNocturnus = safeBrand.includes('NOCTURNUS');
    const accentColor = isNocturnus ? '#C5A059' : '#3B82F6';
    const bgMid = isNocturnus ? '#0B0B0B' : '#111827';
    const bgEnd = isNocturnus ? '#1C160B' : '#1E1B4B';

    const slideBadgeSvg = slideInfo
      ? `<g>
          <rect x="${width - 210}" y="96" width="114" height="48" rx="24" fill="rgba(255,255,255,0.12)"/>
          <text x="${width - 153}" y="128" text-anchor="middle" fill="#FFFFFF" font-family="Inter, -apple-system, sans-serif" font-size="22" font-weight="700">${slideInfo.current}/${slideInfo.total}</text>
         </g>`
      : '';

    const swipeHintSvg =
      slideInfo && slideInfo.current < slideInfo.total
        ? `<text x="${width - 110}" y="${Math.round(height * 0.86)}" text-anchor="end" fill="${accentColor}" font-family="Inter, -apple-system, sans-serif" font-size="22" font-weight="700" letter-spacing="2">ARRASTE →</text>`
        : '';

    const bodyLinesSvg = safeBody
      ? `<text x="50%" y="${Math.round(height * 0.62)}" text-anchor="middle" fill="#CBD5E1" font-family="Inter, -apple-system, sans-serif" font-size="32" font-weight="500">${safeBody.substring(0, 48)}</text>
         ${
           safeBody.length > 48
             ? `<text x="50%" y="${Math.round(height * 0.665)}" text-anchor="middle" fill="#CBD5E1" font-family="Inter, -apple-system, sans-serif" font-size="32" font-weight="500">${safeBody.substring(48, 96)}</text>`
             : ''
         }`
      : '';

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
      <defs>
        <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#090C12"/>
          <stop offset="50%" stop-color="${bgMid}"/>
          <stop offset="100%" stop-color="${bgEnd}"/>
        </linearGradient>
        <radialGradient id="glow" cx="50%" cy="40%" r="55%">
          <stop offset="0%" stop-color="${accentColor}" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="#090C12" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#bg)"/>
      <rect width="100%" height="100%" fill="url(#glow)"/>
      <rect x="64" y="64" width="${width - 128}" height="${height - 128}" rx="36" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="2"/>
      ${slideBadgeSvg}
      <text x="50%" y="${Math.round(height * 0.22)}" text-anchor="middle" fill="${accentColor}" font-family="Inter, -apple-system, sans-serif" font-size="26" font-weight="700" letter-spacing="6">${safeCategory}</text>
      <text x="50%" y="${Math.round(height * 0.44)}" text-anchor="middle" fill="#FFFFFF" font-family="Inter, -apple-system, sans-serif" font-size="62" font-weight="800" letter-spacing="1">${safeHeadline.substring(0, 26)}</text>
      ${
        safeHeadline.length > 26
          ? `<text x="50%" y="${Math.round(height * 0.51)}" text-anchor="middle" fill="#E2E8F0" font-family="Inter, -apple-system, sans-serif" font-size="52" font-weight="700">${safeHeadline.substring(26, 54)}</text>`
          : ''
      }
      ${bodyLinesSvg}
      <line x1="${width / 2 - 90}" y1="${Math.round(height * 0.74)}" x2="${width / 2 + 90}" y2="${Math.round(height * 0.74)}" stroke="${accentColor}" stroke-width="4" stroke-linecap="round"/>
      <text x="50%" y="${Math.round(height * 0.86)}" text-anchor="middle" fill="rgba(255,255,255,0.68)" font-family="Inter, -apple-system, sans-serif" font-size="24" font-weight="600" letter-spacing="4">${safeBrand.substring(0, 34)}</text>
      ${swipeHintSvg}
    </svg>`;

    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }

  public async generateMultiNetworkDraft(options: {
    brandId?: string;
    topic?: string;
    productLink?: string;
    formato?: 'FEED' | 'STORY_STATUS' | 'CAROUSEL';
    carouselSlidesCount?: number;
    customImageUrl?: string;
  }): Promise<MultiPlatformDraft> {
    const state = this.loadState();
    const brand = state.brands.find((b) => b.id === (options.brandId || state.activeBrandId)) || state.brands[0];
    const formato = options.formato || 'FEED';
    const slidesCount = Math.min(Math.max(Number(options.carouselSlidesCount) || 5, 2), 10);
    const aspect_ratio = formato === 'STORY_STATUS' ? '9:16' : '4:5';
    const topicText = (options.topic || '').trim() || `Conteúdo de alto valor e engajamento sobre ${brand.niche}`;
    const linkInfo = options.productLink ? `\nLink oficial do produto/oferta para incluir: ${options.productLink}` : '';

    const carouselInstruction =
      formato === 'CAROUSEL'
        ? `\nIMPORTANTE: Como o formato é CAROUSEL, gere também um array "carousel_slides" contendo EXATAMENTE ${slidesCount} slides sequenciais (Slide 1 = HOOK/Capa magnética, Slides intermediários = CONTENT/PROOF educativos, Último Slide = CTA forte convidando a comentar "EU QUERO").`
        : '';

    const prompt = `Voce e o Diretor Editorial Chefe da marca "${brand.name}" (Nicho: ${brand.niche}).
Publico-Alvo: ${brand.targetAudience}
Tom de Voz: ${brand.toneOfVoice}
Estilo Visual: ${brand.visualStyle}
CTA Padrao: ${brand.ctaDefault}
Termos Proibidos: ${brand.forbiddenTerms || 'spam, promessas falsas'}
Formato desejado: ${formato} (${aspect_ratio})
Tema ou Produto Solicitado: "${topicText}"${linkInfo}${carouselInstruction}

DIRETRIZES DE ALTA CONVERSAO E CONFORMIDADE META GRAPH API v27.0:
1. RIGOROSAMENTE ZERO EMOJIS em todos os textos gerados (Instagram, Facebook, Threads, WhatsApp e Slides). Use linguagem limpa, persuasiva e editorial.
2. No Instagram: crie um gancho forte nos primeiros 120 caracteres (antes do botao "...mais"), desenvolva os beneficios em paragrafos curtos e finalize com CTA claro estimulando comentarios (para acionar a automacao Comment-to-DM) ou clique na Bio.
3. No Facebook: escreva um post informativo e envolvente que estimule compartilhamento e comentarios organicos.
4. No Threads: escreva um micro-post conciso (maximo 360 caracteres) com uma reflexao forte ou sintese de alto impacto.
5. No WhatsApp: formate com *negrito* nos titulos, _italico_ na chamada para acao e listas com tracos (-), sem nenhuma hashtag.

Retorne ESTRITAMENTE um objeto JSON valido com a seguinte estrutura:
{
  "categoria_tema": "string curta com o pilar tematico",
  "texto_na_imagem": "FRASE DE IMPACTO EM MAIUSCULAS (max 4 palavras)",
  "prompt_geracao_imagem": "Prompt fotografico detalhado em ingles para a arte",
  "carousel_slides": [
    {
      "slideNumber": 1,
      "role": "HOOK",
      "headline": "TITULO DO SLIDE EM MAIUSCULAS",
      "bodyText": "Explicacao concisa e magnetica de ate 90 caracteres",
      "imagePrompt": "Prompt fotografico em ingles para este slide"
    }
  ],
  "instagram": {
    "legenda": "Legenda magnetica sem emojis com gancho forte nos primeiros 120 caracteres e paragrafos fluidos",
    "hashtags": ["#tag1", "#tag2", "#tag3", "#tag4"],
    "cta": "Chamada para acao convidando para comentar EU QUERO ou acessar o Link da Bio"
  },
  "facebook": {
    "texto_post": "Texto envolvente sem emojis para a Pagina do Facebook estimulando comentarios e cliques",
    "story_caption": "Frase curta para Story do Facebook",
    "hashtags": ["#tag1", "#tag2"],
    "cta": "Pergunta engajadora ou chamada para acao"
  },
  "threads": {
    "texto_thread": "Micro-post cirurgico sem emojis com menos de 360 caracteres",
    "hashtags": ["#tag1"]
  },
  "whatsapp": {
    "status_caption": "Mensagem direta e persuasiva sem emojis formatada para WhatsApp usando *negrito* e _italico_ (zero hashtags)",
    "cta_direto": "Chamada direta para responder ou acessar o link"
  }
}`;

    let parsed: any = null;
    try {
      const rawText = await aiAnalyzer.generateRawText(prompt);
      const cleaned = rawText
        .replace(/^```(?:json)?\s*\n?/i, '')
        .replace(/\n?```\s*$/i, '')
        .trim();
      const firstBrace = cleaned.indexOf('{');
      const lastBrace = cleaned.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        parsed = JSON.parse(cleaned.substring(firstBrace, lastBrace + 1));
      }
    } catch (err: any) {
      console.warn('[MetaSocialService] Fallback inteligente acionado na geracao de rascunho:', err?.message);
    }

    const headline = parsed?.texto_na_imagem || topicText.split(' ').slice(0, 4).join(' ').toUpperCase() || 'OFERTA ESPECIAL';
    const category = parsed?.categoria_tema || brand.niche.split(',')[0] || 'DESTAQUE';

    // Monta os slides se for CAROUSEL
    let carouselSlides: CarouselSlideItem[] | undefined;
    if (formato === 'CAROUSEL') {
      const rawSlides: any[] = Array.isArray(parsed?.carousel_slides) ? parsed.carousel_slides : [];
      carouselSlides = Array.from({ length: slidesCount }, (_, idx) => {
        const num = idx + 1;
        const fromAi = rawSlides[idx] || {};
        const role: 'HOOK' | 'CONTENT' | 'PROOF' | 'CTA' =
          num === 1 ? 'HOOK' : num === slidesCount ? 'CTA' : num === slidesCount - 1 ? 'PROOF' : 'CONTENT';
        const slideHeadline =
          fromAi.headline ||
          (num === 1
            ? headline
            : num === slidesCount
            ? 'COMENTE "EU QUERO"'
            : `PASSO ${num - 1}: ESTRATÉGIA`);
        const slideBody =
          fromAi.bodyText ||
          (num === 1
            ? `Arraste para o lado e descubra todos os detalhes sobre ${topicText}`
            : num === slidesCount
            ? 'Comente EU QUERO aqui embaixo que nosso sistema envia o link no seu Direct!'
            : `Ponto essencial ${num - 1} aplicado na prática para resultados superiores.`);

        return {
          slideNumber: num,
          role,
          headline: slideHeadline,
          bodyText: slideBody,
          imagePrompt: fromAi.imagePrompt || `Slide ${num} studio photography for ${topicText}`,
          imageUrl: this.buildEditorialVisualDataUrl(slideHeadline, brand.name, `${category} • SLIDE ${num}`, 'CAROUSEL', {
            current: num,
            total: slidesCount,
            bodyText: slideBody,
            role,
          }),
        };
      });
    }

    const imagePreviewUrl =
      options.customImageUrl?.trim() ||
      (carouselSlides && carouselSlides.length > 0
        ? carouselSlides[0].imageUrl
        : this.buildEditorialVisualDataUrl(headline, brand.name, category, formato));

    const draft: MultiPlatformDraft = {
      id: `draft_${Date.now()}`,
      brandId: brand.id,
      brandName: brand.name,
      formato,
      aspect_ratio,
      categoria_tema: category,
      texto_na_imagem: headline,
      prompt_geracao_imagem:
        parsed?.prompt_geracao_imagem ||
        `Cinematic studio photography representing ${topicText}, ${brand.visualStyle}, 8k resolution, photorealistic lighting`,
      imagePreviewUrl,
      carouselSlides,
      instagram: {
        legenda:
          parsed?.instagram?.legenda ||
          `${topicText}\n\nPreparamos um conteudo especial pensado nos minimos detalhes para voce que busca excelencia em ${brand.niche}.\n\nComente "EU QUERO" aqui abaixo para receber o link direto no seu Direct automaticamente.`,
        hashtags: Array.isArray(parsed?.instagram?.hashtags)
          ? parsed.instagram.hashtags
          : ['#destaque', '#comunidade', '#exclusivo', '#oficial'],
        cta: parsed?.instagram?.cta || brand.ctaDefault,
      },
      facebook: {
        texto_post:
          parsed?.facebook?.texto_post ||
          `${topicText}\n\nConheca nossos diferenciais em ${brand.niche}. ${options.productLink ? `Acesse diretamente: ${options.productLink}` : ''}`,
        story_caption: parsed?.facebook?.story_caption || headline,
        hashtags: Array.isArray(parsed?.facebook?.hashtags) ? parsed.facebook.hashtags : ['#destaque', '#oficial'],
        cta: parsed?.facebook?.cta || 'Comente "EU QUERO" abaixo para receber os detalhes no seu Messenger.',
      },
      threads: {
        texto_thread:
          parsed?.threads?.texto_thread ||
          `A diferenca entre o comum e o extraordinario esta na consistencia e nos detalhes: ${topicText}.`,
        hashtags: Array.isArray(parsed?.threads?.hashtags) ? parsed.threads.hashtags.slice(0, 1) : ['#destaque'],
      },
      whatsapp: {
        status_caption:
          parsed?.whatsapp?.status_caption ||
          `*${headline}*\n\n_${topicText}_\n\n${options.productLink ? `Acesse pelo link oficial: ${options.productLink}` : 'Responda esta mensagem para receber atendimento exclusivo.'}`,
        cta_direto: parsed?.whatsapp?.cta_direto || 'Acesse o link acima para participar.',
      },
      createdAt: new Date().toISOString(),
    };

    state.lastDraft = draft;
    this.saveState(state);
    return draft;
  }

  /**
   * Publica simultaneamente nas redes selecionadas (Suporta FEED, STORY_STATUS e CAROUSEL na Graph API v27.0)
   */
  public async publishMultiNetwork(input: {
    draft?: MultiPlatformDraft;
    networks: {
      instagram?: boolean;
      facebook?: boolean;
      threads?: boolean;
      whatsapp?: boolean;
    };
    imageUrl?: string;
    forceSimulation?: boolean;
  }): Promise<MetaSocialPublication> {
    const state = this.loadState();
    const draft = input.draft || state.lastDraft;
    if (!draft) {
      throw new Error('Gere um rascunho de publicação primeiro antes de disparar.');
    }

    const brand = state.brands.find((b) => b.id === draft.brandId) || state.brands[0];
    const isSimulated = input.forceSimulation ?? state.simulationMode;
    const publicImageUrl = input.imageUrl?.trim() || draft.imagePreviewUrl;

    const igFullCaption = `${draft.instagram.legenda}\n\n${draft.instagram.cta}\n\n${draft.instagram.hashtags.join(' ')}`.trim();
    const fbFullCaption = `${draft.facebook.texto_post}\n\n${draft.facebook.cta}\n\n${draft.facebook.hashtags.join(' ')}`.trim();
    const thFullCaption = `${draft.threads.texto_thread} ${draft.threads.hashtags.join(' ')}`.trim();
    const waFullCaption = `${draft.whatsapp.status_caption}\n\n_${draft.whatsapp.cta_direto}_`.trim();

    const publication: MetaSocialPublication = {
      id: `pub_${Date.now()}`,
      brandId: brand.id,
      brandName: brand.name,
      formato: draft.formato,
      slidesCount: draft.carouselSlides?.length || 1,
      categoriaTema: draft.categoria_tema,
      textoNaImagem: draft.texto_na_imagem,
      imageUrl: publicImageUrl,
      platforms: {},
      captions: {
        instagram: igFullCaption,
        facebook: fbFullCaption,
        threads: thFullCaption,
        whatsapp: waFullCaption,
      },
      createdAt: new Date().toISOString(),
    };

    // 1. Instagram Graph API v27.0 (Suporta FEED, STORIES e CAROUSEL de 2 a 10 slides)
    if (input.networks.instagram) {
      if (isSimulated) {
        publication.platforms.instagram = {
          status: 'simulated',
          mediaId: draft.formato === 'CAROUSEL' ? `sim_ig_carousel_${Date.now()}` : `sim_ig_${Date.now()}`,
          childIds:
            draft.formato === 'CAROUSEL'
              ? (draft.carouselSlides || []).map((s) => `sim_child_${s.slideNumber}_${Date.now()}`)
              : undefined,
        };
      } else if (!brand.igUserId || !brand.metaAccessToken) {
        publication.platforms.instagram = {
          status: 'failed',
          error: 'Instagram Business ID ou Token Meta não configurados na marca.',
        };
      } else if (draft.formato === 'CAROUSEL' && Array.isArray(draft.carouselSlides) && draft.carouselSlides.length >= 2) {
        try {
          const childIds: string[] = [];
          for (const slide of draft.carouselSlides) {
            if (slide.imageUrl.startsWith('data:')) {
              throw new Error(
                `O Slide ${slide.slideNumber} usa imagem local SVG. Para publicação real de Carrossel na Graph API v27.0, informe URLs públicas HTTPS nos slides (ou utilize o Modo Simulação).`
              );
            }
            const itemRes = await fetch(`${this.graphBase}/${brand.igUserId}/media`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                image_url: slide.imageUrl,
                is_carousel_item: true,
                access_token: brand.metaAccessToken,
              }),
            });
            const itemData: any = await itemRes.json();
            if (!itemRes.ok || !itemData?.id) {
              throw new Error(itemData?.error?.message || `Falha ao criar item ${slide.slideNumber} do Carrossel`);
            }
            childIds.push(itemData.id);
          }

          // Container Pai CAROUSEL (v27.0)
          const parentRes = await fetch(`${this.graphBase}/${brand.igUserId}/media`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              media_type: 'CAROUSEL',
              children: childIds.join(','),
              caption: igFullCaption,
              access_token: brand.metaAccessToken,
            }),
          });
          const parentData: any = await parentRes.json();
          if (!parentRes.ok || !parentData?.id) {
            throw new Error(parentData?.error?.message || 'Falha ao criar container pai do Carrossel');
          }

          const pubRes = await fetch(`${this.graphBase}/${brand.igUserId}/media_publish`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              creation_id: parentData.id,
              access_token: brand.metaAccessToken,
            }),
          });
          const pubData: any = await pubRes.json();
          if (!pubRes.ok || !pubData?.id) {
            throw new Error(pubData?.error?.message || 'Falha ao publicar Carrossel no Instagram');
          }

          publication.platforms.instagram = {
            status: 'published',
            mediaId: pubData.id,
            childIds,
          };
        } catch (err: any) {
          publication.platforms.instagram = {
            status: 'failed',
            error: err?.message || String(err),
          };
        }
      } else if (publicImageUrl.startsWith('data:')) {
        publication.platforms.instagram = {
          status: 'failed',
          error: 'Para publicação real na Meta Graph API v27.0, informe uma URL pública HTTPS de imagem (ou use o Modo Simulação).',
        };
      } else {
        try {
          const mediaPayload: any = {
            image_url: publicImageUrl,
            access_token: brand.metaAccessToken,
          };
          if (draft.formato === 'STORY_STATUS') {
            mediaPayload.media_type = 'STORIES';
          } else {
            mediaPayload.caption = igFullCaption;
          }

          const containerRes = await fetch(`${this.graphBase}/${brand.igUserId}/media`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(mediaPayload),
          });
          const containerData: any = await containerRes.json();
          if (!containerRes.ok || !containerData?.id) {
            throw new Error(containerData?.error?.message || `Erro HTTP ${containerRes.status} ao criar container IG`);
          }

          const pubRes = await fetch(`${this.graphBase}/${brand.igUserId}/media_publish`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              creation_id: containerData.id,
              access_token: brand.metaAccessToken,
            }),
          });
          const pubData: any = await pubRes.json();
          if (!pubRes.ok || !pubData?.id) {
            throw new Error(pubData?.error?.message || `Erro HTTP ${pubRes.status} ao publicar no Instagram`);
          }

          publication.platforms.instagram = {
            status: 'published',
            mediaId: pubData.id,
          };
        } catch (err: any) {
          publication.platforms.instagram = {
            status: 'failed',
            error: err?.message || String(err),
          };
        }
      }
    }

    // 2. Facebook Page Graph API v27.0
    if (input.networks.facebook) {
      if (isSimulated) {
        publication.platforms.facebook = {
          status: 'simulated',
          postId: `sim_fb_${Date.now()}`,
        };
      } else if (!brand.fbPageId || !brand.metaAccessToken) {
        publication.platforms.facebook = {
          status: 'failed',
          error: 'Facebook Page ID ou Token Meta não configurados na marca.',
        };
      } else {
        try {
          const isHttpImage = publicImageUrl.startsWith('http://') || publicImageUrl.startsWith('https://');
          const endpoint = isHttpImage
            ? `${this.graphBase}/${brand.fbPageId}/photos`
            : `${this.graphBase}/${brand.fbPageId}/feed`;
          const bodyPayload = isHttpImage
            ? { url: publicImageUrl, message: fbFullCaption, published: true, access_token: brand.metaAccessToken }
            : { message: fbFullCaption, access_token: brand.metaAccessToken };

          const fbRes = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(bodyPayload),
          });
          const fbData: any = await fbRes.json();
          if (!fbRes.ok || (!fbData?.id && !fbData?.post_id)) {
            throw new Error(fbData?.error?.message || `Erro HTTP ${fbRes.status} ao publicar no Facebook`);
          }

          publication.platforms.facebook = {
            status: 'published',
            postId: fbData.post_id || fbData.id,
          };
        } catch (err: any) {
          publication.platforms.facebook = {
            status: 'failed',
            error: err?.message || String(err),
          };
        }
      }
    }

    // 3. Threads Graph API
    if (input.networks.threads) {
      if (isSimulated) {
        publication.platforms.threads = {
          status: 'simulated',
          threadId: `sim_th_${Date.now()}`,
        };
      } else if (!brand.threadsUserId || !brand.threadsAccessToken) {
        publication.platforms.threads = {
          status: 'failed',
          error: 'Threads User ID ou Token não configurados.',
        };
      } else {
        try {
          const isHttpImage = publicImageUrl.startsWith('http://') || publicImageUrl.startsWith('https://');
          const thPayload: any = {
            media_type: isHttpImage ? 'IMAGE' : 'TEXT',
            text: thFullCaption.substring(0, 490),
            access_token: brand.threadsAccessToken,
          };
          if (isHttpImage) thPayload.image_url = publicImageUrl;

          const cRes = await fetch(`${this.threadsBase}/${brand.threadsUserId}/threads`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(thPayload),
          });
          const cData: any = await cRes.json();
          if (!cRes.ok || !cData?.id) {
            throw new Error(cData?.error?.message || `Erro HTTP ${cRes.status} no container Threads`);
          }

          const pRes = await fetch(`${this.threadsBase}/${brand.threadsUserId}/threads_publish`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              creation_id: cData.id,
              access_token: brand.threadsAccessToken,
            }),
          });
          const pData: any = await pRes.json();
          if (!pRes.ok || !pData?.id) {
            throw new Error(pData?.error?.message || `Erro HTTP ${pRes.status} ao publicar no Threads`);
          }

          publication.platforms.threads = {
            status: 'published',
            threadId: pData.id,
          };
        } catch (err: any) {
          publication.platforms.threads = {
            status: 'failed',
            error: err?.message || String(err),
          };
        }
      }
    }

    // 4. WhatsApp (Grupos Ativos / Cloud API)
    if (input.networks.whatsapp) {
      if (isSimulated) {
        publication.platforms.whatsapp = {
          status: 'simulated',
          sentGroups: (storage.getTargets() || []).filter((t) => !t.isReadOnly).length || 1,
        };
      } else {
        try {
          const targets = storage.getTargets().filter((t) => !t.isReadOnly);
          if (whatsapp.isReady() && targets.length > 0) {
            let sent = 0;
            for (const t of targets.slice(0, 5)) {
              await whatsapp.sendGroupMessage(t.id, waFullCaption);
              sent++;
            }
            publication.platforms.whatsapp = {
              status: 'published',
              sentGroups: sent,
            };
          } else {
            publication.platforms.whatsapp = {
              status: 'simulated',
              sentGroups: 0,
              error: 'WhatsApp desconectado ou sem grupos abertos; salvo no histórico como simulação.',
            };
          }
        } catch (err: any) {
          publication.platforms.whatsapp = {
            status: 'failed',
            error: err?.message || String(err),
          };
        }
      }
    }

    state.publications.unshift(publication);
    if (state.publications.length > 100) state.publications = state.publications.slice(0, 100);
    this.saveState(state);

    storage.addNotification(
      'system',
      `Meta Social Studio (${draft.formato}): ${brand.name}`,
      `Publicação "${draft.texto_na_imagem}" processada via Graph API v27.0 (${isSimulated ? 'Modo Simulação Segura' : 'Disparo Oficial Meta'}).`
    );

    return publication;
  }

  // =========================================================================
  // IDEIA 3 APROFUNDADA: AUTOMAÇÃO DE COMENTÁRIOS & DIRECT (COMMENT-TO-DM ENGINE)
  // RESPOSTA PÚBLICA AUTOMÁTICA + PRIVATE REPLIES NO DIRECT/MESSENGER (v27.0)
  // =========================================================================
  public saveCommentRule(input: Partial<MetaCommentRule> & { id?: string }): MetaCommentRule {
    const state = this.loadState();
    const existingIdx = input.id ? state.commentRules.findIndex((r) => r.id === input.id) : -1;

    const cleanKeywords = Array.isArray(input.keywords)
      ? input.keywords.map((k) => String(k).trim().toUpperCase()).filter(Boolean)
      : ['EU QUERO'];

    const cleanPublicReplies = Array.isArray(input.publicReplies)
      ? input.publicReplies.map((r) => String(r).trim()).filter(Boolean)
      : ['Acabei de enviar no seu Direct, @{username}! Confira suas mensagens.'];

    if (existingIdx !== -1) {
      const current = state.commentRules[existingIdx];
      const updated: MetaCommentRule = {
        ...current,
        ...input,
        name: (input.name ?? current.name).trim(),
        keywords: cleanKeywords,
        publicReplies: cleanPublicReplies,
        privateDmTemplate: (input.privateDmTemplate ?? current.privateDmTemplate).trim(),
      };
      state.commentRules[existingIdx] = updated;
      this.saveState(state);
      return updated;
    }

    const newRule: MetaCommentRule = {
      id: `rule-${uuidv4().substring(0, 8)}`,
      name: (input.name || 'Nova Automação de Comentário').trim(),
      enabled: input.enabled ?? true,
      platforms: input.platforms || ['instagram', 'facebook'],
      matchMode: input.matchMode || 'contains',
      keywords: cleanKeywords,
      publicReplies: cleanPublicReplies,
      privateDmTemplate:
        (input.privateDmTemplate || 'Olá @{username}! Aqui está o seu link exclusivo: {cta_url}').trim(),
      ctaUrl: (input.ctaUrl || 'https://wa.me/5521991661881').trim(),
      ctaButtonTitle: (input.ctaButtonTitle || 'Acessar Agora').trim(),
      useAiContextualReply: Boolean(input.useAiContextualReply),
      triggeredCount: 0,
      createdAt: new Date().toISOString(),
    };

    state.commentRules.unshift(newRule);
    this.saveState(state);
    return newRule;
  }

  public toggleCommentRule(id: string, enabled: boolean): MetaCommentRule | null {
    const state = this.loadState();
    const idx = state.commentRules.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    state.commentRules[idx].enabled = Boolean(enabled);
    this.saveState(state);
    return state.commentRules[idx];
  }

  public deleteCommentRule(id: string): boolean {
    const state = this.loadState();
    const filtered = state.commentRules.filter((r) => r.id !== id);
    if (filtered.length === state.commentRules.length) return false;
    state.commentRules = filtered;
    this.saveState(state);
    return true;
  }

  /**
   * Processa um comentário recebido (via Webhook da Meta ou Simulador Interativo):
   * 1. Identifica a Regra de Gatilho correspondente ("EU QUERO", "PREÇO", etc.)
   * 2. Responde ao comentário publicamente (Spintax ou IA Contextual)
   * 3. Envia mensagem privada no Direct/Messenger do autor via Private Replies API v27.0
   * 4. Salva o Lead capturado no CRM de Comentários
   */
  public async processCommentEvent(event: {
    platform: 'instagram' | 'facebook';
    commentId?: string;
    postId?: string;
    username: string;
    commentText: string;
    forceSimulation?: boolean;
  }): Promise<{
    matched: boolean;
    lead?: CommentLeadEvent;
    reason?: string;
  }> {
    const state = this.loadState();
    const activeBrand = state.brands.find((b) => b.id === state.activeBrandId) || state.brands[0];
    const isSimulated = event.forceSimulation ?? state.simulationMode;

    const cleanComment = (event.commentText || '').trim();
    const upperComment = cleanComment.toUpperCase();
    const cleanUsername = (event.username || 'seguidor').replace(/^@/, '').trim();
    const commentId = event.commentId || `cmt_${Date.now()}`;
    const postId = event.postId || `post_${Date.now()}`;

    // Localiza a primeira regra ativa que dê match
    const matchedRule = state.commentRules.find((rule) => {
      if (!rule.enabled) return false;
      if (!rule.platforms.includes(event.platform)) return false;
      if (rule.matchMode === 'any_comment') return true;
      if (rule.matchMode === 'exact') {
        return rule.keywords.some((kw) => upperComment === kw.toUpperCase());
      }
      return rule.keywords.some((kw) => upperComment.includes(kw.toUpperCase()));
    });

    if (!matchedRule) {
      return {
        matched: false,
        reason: 'Nenhuma regra de palavra-chave ativa correspondeu a este comentário.',
      };
    }

    // Escolhe resposta pública rotativa (Spintax anti-spam)
    const replyPool = matchedRule.publicReplies.length > 0
      ? matchedRule.publicReplies
      : ['Acabei de enviar no seu Direct, @{username}! Confira suas mensagens.'];
    const publicReplyText = replyPool[matchedRule.triggeredCount % replyPool.length]
      .replace(/\{username\}/gi, cleanUsername);

    // Prepara a DM Privada (com IA opcional ou template)
    let privateDmText = matchedRule.privateDmTemplate
      .replace(/\{username\}/gi, cleanUsername)
      .replace(/\{cta_url\}/gi, matchedRule.ctaUrl || 'https://wa.me/5521991661881');

    if (matchedRule.useAiContextualReply) {
      try {
        const aiPrompt = `Voce e o especialista de atendimento no Direct da marca "${activeBrand.name}" (${activeBrand.niche}).
O usuario @${cleanUsername} comentou na nossa publicacao: "${cleanComment}".
Escreva uma mensagem de Direct (max 280 caracteres) cordial, elegante e objetiva, respondendo diretamente ao comentario dele e convidando-o a acessar o link oficial: ${matchedRule.ctaUrl || 'https://wa.me/5521991661881'}.
REGRAS ESTRITAS: Zero emojis, zero hashtags, sem blocos markdown extras.`;
        const aiDm = await aiAnalyzer.generateRawText(aiPrompt);
        if (aiDm && aiDm.trim().length > 15) {
          privateDmText = aiDm.trim();
        }
      } catch {}
    }

    let status: 'sent_live' | 'simulated' | 'failed' = 'simulated';
    let errorMsg: string | undefined;

    if (!isSimulated) {
      if (!activeBrand.metaAccessToken) {
        status = 'failed';
        errorMsg = 'Token de Acesso Meta não configurado na marca ativa.';
      } else {
        try {
          // 1. Resposta Pública no Comentário via Graph API v27.0
          const replyEndpoint =
            event.platform === 'instagram'
              ? `${this.graphBase}/${commentId}/replies`
              : `${this.graphBase}/${commentId}/comments`;

          await fetch(replyEndpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: publicReplyText,
              access_token: activeBrand.metaAccessToken,
            }),
          });

          // 2. Private Reply no Direct / Messenger via Graph API v27.0 (recipient: { comment_id })
          const senderAccountId =
            event.platform === 'instagram'
              ? activeBrand.igUserId || activeBrand.fbPageId
              : activeBrand.fbPageId;

          if (senderAccountId) {
            const dmRes = await fetch(`${this.graphBase}/${senderAccountId}/messages`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                recipient: { comment_id: commentId },
                message: { text: privateDmText },
                access_token: activeBrand.metaAccessToken,
              }),
            });
            const dmData: any = await dmRes.json().catch(() => ({}));
            if (!dmRes.ok && dmData?.error) {
              throw new Error(dmData.error.message);
            }
          }

          status = 'sent_live';
        } catch (err: any) {
          status = 'failed';
          errorMsg = err?.message || String(err);
        }
      }
    }

    matchedRule.triggeredCount = (matchedRule.triggeredCount || 0) + 1;

    const lead: CommentLeadEvent = {
      id: `lead_${Date.now()}`,
      platform: event.platform,
      commentId,
      postId,
      username: cleanUsername,
      commentText: cleanComment,
      matchedRuleId: matchedRule.id,
      matchedRuleName: matchedRule.name,
      publicReplySent: publicReplyText,
      privateDmSent: privateDmText,
      status,
      error: errorMsg,
      timestamp: new Date().toISOString(),
    };

    state.commentLeads.unshift(lead);
    if (state.commentLeads.length > 200) state.commentLeads = state.commentLeads.slice(0, 200);
    this.saveState(state);

    return {
      matched: true,
      lead,
    };
  }
}

export const metaSocialService = new MetaSocialService();
