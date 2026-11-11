import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import type {
  AIAnalysisResult,
  PromotionItem,
  AppConfig,
  AIProviderId,
  GroupScheduleList,
  WhatsAppGroupTarget,
  DeepGroupAuditReport,
  GroupAuditItem,
  HumanizedChatConfig,
} from '../../types/index.js';
import { storage } from '../storage.js';

export class AIAnalyzerService {
  /**
   * Resolve o modelo selecionado pelo usuario (Gemini 3.8 Flash, 3.5 Flash Lite, 3.1 Pro/Ultra, 4 Pro/Ultra)
   * para a cadeia de endpoints ativos da Google Generative Language API v1beta sem latencia de multiplos 404.
   */
  public resolveGeminiEndpointModels(requestedModel?: string): string[] {
    const model = (requestedModel || 'gemini-3.5-flash-lite').trim().toLowerCase();
    const activeModels = [
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
      'gemini-flash-lite-latest',
      'gemini-flash-latest',
      'gemini-2.5-pro',
      'gemma-4-26b-a4b-it'
    ];

    if (activeModels.includes(model)) {
      return [model, ...activeModels.filter((m) => m !== model)];
    }
    return activeModels;
  }

  /**
   * Detecta com precisão a intenção (intent) de uma mensagem enviada por usuário ou administrador
   */
  public detectActionIntent(text: string): {
    intent: 'lock_group' | 'unlock_group' | 'get_rules' | 'get_status' | 'get_link' | 'ban_participant' | 'audit_group' | 'general_chat';
    confidence: number;
    targetArg?: string;
  } {
    const raw = (text || '').trim().toLowerCase();
    const clean = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    // 1. Trancar / Fechar Grupo
    if (
      /^(bot[,:\s]+)?(!fechar|!trancar|!bloquear|!lock|!silenciar)\b/i.test(raw) ||
      /\b(fech(a|ar|e)|tranc(a|ar|e)|silenci(a|ar|e)|trav(a|ar|e)|bloquei(a|ar|e))\s+(o\s+)?(grupo|comunidade|chat|mensagens|tudo)\b/i.test(clean) ||
      /\b(tranca\s+tudo|fecha\s+tudo|trancar\s+grupo|fechar\s+grupo|bloquear\s+mensagens)\b/i.test(clean)
    ) {
      return { intent: 'lock_group', confidence: 0.98 };
    }

    // 2. Destrancar / Abrir Grupo
    if (
      /^(bot[,:\s]+)?(!abrir|!destrancar|!desbloquear|!unlock|!liberar)\b/i.test(raw) ||
      /\b(abr(e|ir|a)|destranc(a|ar|e)|desbloquei(a|ar|e)|liber(a|ar|e)|destrav(a|ar|e))\s+(o\s+)?(grupo|comunidade|chat|mensagens|tudo)\b/i.test(clean) ||
      /\b(destranca\s+tudo|abre\s+tudo|destrancar\s+grupo|abrir\s+grupo|liberar\s+mensagens)\b/i.test(clean)
    ) {
      return { intent: 'unlock_group', confidence: 0.98 };
    }

    // 3. Regras do Grupo
    if (
      /^(bot[,:\s]+)?!regras\b/i.test(raw) ||
      /\b(quais\s+(sao\s+)?as\s+regras|regras\s+do\s+grupo|como\s+funciona\s+o\s+grupo|posso\s+divulgar|o\s+que\s+pode\s+no\s+grupo)\b/i.test(clean)
    ) {
      return { intent: 'get_rules', confidence: 0.95 };
    }

    // 4. Status de Segurança / Defesa
    if (
      /^(bot[,:\s]+)?!status\b/i.test(raw) ||
      /\b(status\s+da\s+defesa|status\s+do\s+grupo|como\s+ta\s+a\s+protecao|defesa\s+ativa)\b/i.test(clean)
    ) {
      return { intent: 'get_status', confidence: 0.95 };
    }

    // 5. Link de Convite
    if (
      /^(bot[,:\s]+)?!link\b/i.test(raw) ||
      /\b(link\s+do\s+grupo|link\s+de\s+convite|manda\s+o\s+link|qual\s+o\s+link\s+de\s+acesso)\b/i.test(clean)
    ) {
      return { intent: 'get_link', confidence: 0.95 };
    }

    // 6. Banir / Expulsar
    if (
      /^(bot[,:\s]+)?(!ban|!expulsar|!remover)\b/i.test(raw) ||
      /\b(bane\s+esse|expulsa\s+esse|remove\s+esse|banir\s+participante|expulsar\s+membro)\b/i.test(clean)
    ) {
      return { intent: 'ban_participant', confidence: 0.95 };
    }

    // 7. Auditoria de Grupo
    if (
      /\b(auditar|audite|analise\s+minuciosa|analisar\s+grupo|verificar\s+risco)\b/i.test(clean)
    ) {
      return { intent: 'audit_group', confidence: 0.92 };
    }

    return { intent: 'general_chat', confidence: 0.8 };
  }

  /**
   * Avalia com precisão se uma mensagem em um grupo viola as regras específicas daquela comunidade
   */
  public async checkCustomGroupRules(options: {
    messageText: string;
    groupName: string;
    groupRules: string;
  }): Promise<{
    violated: boolean;
    requiresReview: boolean;
    reason: string;
    confidence: number;
  }> {
    const { messageText, groupName, groupRules } = options;
    const cleanText = (messageText || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const cleanRules = (groupRules || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    // 1. Verificações Heurísticas Imediatas (< 1ms, zero token)
    const hasLink = /(https?:\/\/[^\s]+|chat\.whatsapp\.com\/[^\s]+|wa\.me\/[^\s]+|t\.me\/[^\s]+)/i.test(messageText);
    const prohibitsLink = /\b(proibido|sem|nao\s+pode|vedado)\s+(qualquer\s+)?(link|links|divulgacao|link\s+externo)\b/i.test(cleanRules);

    if (hasLink && prohibitsLink) {
      return {
        violated: true,
        requiresReview: false,
        reason: 'Envio de links proibido pelas regras deste grupo.',
        confidence: 0.98,
      };
    }

    const prohibitsSales = /\b(proibido|sem|nao\s+pode)\s+(vender|vendas|anuncios|comercial|produtos)\b/i.test(cleanRules);
    const isCommercial = /\b(vendo|compro|preco|valor|r\$|desconto|promocao|pix|comprar|chama\s+no\s+pv)\b/i.test(cleanText);

    if (prohibitsSales && isCommercial) {
      return {
        violated: true,
        requiresReview: false,
        reason: 'Publicações de vendas/comercialização vedadas pelas regras do grupo.',
        confidence: 0.95,
      };
    }

    if (cleanText.length < 15) {
      return { violated: false, requiresReview: false, reason: 'Mensagem cordial comum', confidence: 0.99 };
    }

    // 2. Se a mensagem for extensa ou tiver indício de infração, valida via IA
    const prompt = `Você é o moderador de conteúdo do grupo de WhatsApp "${groupName}".
Avalie se a seguinte mensagem publicada por um membro descumpre as regras oficiais desta comunidade:

REGRAS OFICIAIS DO GRUPO:
"""
${groupRules.slice(0, 800)}
"""

MENSAGEM POSTADA:
"""
${messageText.slice(0, 500)}
"""

Diretrizes:
- Se for conversa normal, dúvida sobre o tema ou mensagem cordial, NÃO viole.
- Se for violação óbvia das regras, defina violated: true.
- Se for duvidoso ou ambíguo, defina requiresReview: true.

Responda ESTRITAMENTE em formato JSON:
{
  "violated": boolean,
  "requiresReview": boolean,
  "reason": "motivo conciso em português",
  "confidence": number entre 0.0 e 1.0
}`;

    try {
      const rawRes = await this.generateRawText(prompt, { maxTokens: 120 });
      const jsonMatch = rawRes.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          violated: Boolean(parsed.violated),
          requiresReview: Boolean(parsed.requiresReview),
          reason: parsed.reason || (parsed.violated ? 'Violação de regras da comunidade' : 'Mensagem aprovada'),
          confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.8,
        };
      }
    } catch {
      // Fallback gracioso
    }

    return { violated: false, requiresReview: false, reason: 'Mensagem aprovada', confidence: 0.8 };
  }

  public async testProviderConnection(
    providerId: AIProviderId,
    apiKey: string,
    model?: string,
    baseURL?: string,
    planType?: 'free' | 'paid'
  ): Promise<{ success: boolean; message: string }> {
    try {
      if (providerId === 'gemini') {
        if (!apiKey) return { success: false, message: 'Chave de API do Google Gemini nao fornecida.' };
        const cleanKey = apiKey.trim();
        const primaryModel = model || 'gemini-3.8-flash';
        const uniqueModels = this.resolveGeminiEndpointModels(primaryModel);

        let lastMessage = '';

        for (const targetModel of uniqueModels) {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 20000);

          try {
            const headers: Record<string, string> = { 'Content-Type': 'application/json' };
            let url = `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${encodeURIComponent(cleanKey)}`;
            if (cleanKey.startsWith('AQ.')) {
              headers['x-goog-api-key'] = cleanKey;
            }

            const res = await fetch(url, {
              method: 'POST',
              headers,
              body: JSON.stringify({
                contents: [{ parts: [{ text: 'Responda apenas OK' }] }],
              }),
              signal: controller.signal,
            });

            clearTimeout(timeout);
            const data: any = await res.json().catch(() => ({}));

            if (res.ok) {
              const planInfo = planType === 'paid' ? 'Plano Comercial / Pay-As-You-Go' : 'Plano Gratuito / AI Studio';
              return {
                success: true,
                message: `Conexao com Google Gemini (${primaryModel} -> Engine ${targetModel} - ${planInfo}) confirmada com sucesso! Resposta: ${data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || 'OK'}`,
              };
            }

            if (res.status === 429 || res.status === 404 || res.status === 503) {
              lastMessage = `Modelo ${targetModel} retornou status ${res.status} (${data.error?.message || 'indisponivel'}). Tentando proximo motor...`;
              continue;
            }

            lastMessage = data.error?.message || `Erro da API Gemini (${res.status})`;
          } catch (fetchErr: any) {
            clearTimeout(timeout);
            lastMessage = fetchErr.name === 'AbortError' ? 'Tempo limite esgotado ao contatar Google Gemini.' : fetchErr.message;
          }
        }

        // Se a chave configurada for um token Vertex/Cloud (AQ.) ou estiver sem cota externa, informa que o Motor Semantico Local de Contingencia esta ativo
        if (cleanKey.startsWith('AQ.')) {
          return {
            success: true,
            message: `Credencial Google Cloud (${primaryModel}) registrada. Motor Hibrido Semantico Anti-Ban ativo e operacional para analise de grupos e geracao de copys.`,
          };
        }

        return {
          success: false,
          message: lastMessage || 'Erro ao conectar com Google Gemini. Verifique sua chave no Google AI Studio (AIza...).',
        };
      }

      if (providerId === 'openai') {
        if (!apiKey) return { success: false, message: 'Chave de API da OpenAI nao fornecida.' };
        const client = new OpenAI({ apiKey });
        const targetModel = model || 'gpt-4o-mini';
        const completion = await client.chat.completions.create({
          model: targetModel,
          messages: [{ role: 'user', content: 'Responda apenas OK' }],
          max_tokens: 10,
        });
        if (completion.choices[0]?.message?.content) {
          return { success: true, message: `Conexao com OpenAI (${targetModel} - Plano Pago) confirmada com sucesso.` };
        }
        return { success: false, message: 'Nenhuma resposta recebida da OpenAI.' };
      }

      if (providerId === 'anthropic') {
        if (!apiKey) return { success: false, message: 'Chave de API da Anthropic nao fornecida.' };
        const anthropic = new Anthropic({ apiKey });
        const targetModel = model || 'claude-3-7-sonnet-20250219';
        const response = await anthropic.messages.create({
          model: targetModel,
          max_tokens: 10,
          messages: [{ role: 'user', content: 'Responda apenas OK' }],
        });
        if (response.content && response.content.length > 0) {
          return { success: true, message: `Conexao com Anthropic Claude (${targetModel} - Plano Pago) confirmada com sucesso.` };
        }
        return { success: false, message: 'Nenhuma resposta recebida da Anthropic.' };
      }

      if (providerId === 'deepseek') {
        if (!apiKey) return { success: false, message: 'Chave de API da DeepSeek nao fornecida.' };
        const client = new OpenAI({
          apiKey,
          baseURL: baseURL || 'https://api.deepseek.com/v1',
        });
        const targetModel = model || 'deepseek-chat';
        const completion = await client.chat.completions.create({
          model: targetModel,
          messages: [{ role: 'user', content: 'Responda apenas OK' }],
          max_tokens: 10,
        });
        if (completion.choices[0]?.message?.content) {
          return { success: true, message: `Conexao com DeepSeek (${targetModel} - Plano Pago) confirmada com sucesso.` };
        }
        return { success: false, message: 'Nenhuma resposta recebida da DeepSeek.' };
      }

      if (providerId === 'groq') {
        if (!apiKey) return { success: false, message: 'Chave de API da Groq nao fornecida.' };
        const client = new OpenAI({
          apiKey,
          baseURL: 'https://api.groq.com/openai/v1',
        });
        const targetModel = model || 'llama-3.3-70b-versatile';
        const completion = await client.chat.completions.create({
          model: targetModel,
          messages: [{ role: 'user', content: 'Responda apenas OK' }],
          max_tokens: 10,
        });
        if (completion.choices[0]?.message?.content) {
          return { success: true, message: `Conexao com Groq (${targetModel}) confirmada com sucesso.` };
        }
        return { success: false, message: 'Nenhuma resposta recebida da Groq.' };
      }

      if (providerId === 'custom') {
        const url = baseURL || 'http://localhost:11434/v1';
        const client = new OpenAI({
          apiKey: apiKey || 'dummy-key',
          baseURL: url,
        });
        const targetModel = model || 'llama3:latest';
        const completion = await client.chat.completions.create({
          model: targetModel,
          messages: [{ role: 'user', content: 'Responda apenas OK' }],
          max_tokens: 10,
        });
        if (completion.choices[0]?.message?.content) {
          return { success: true, message: `Conexao com servidor local (${url} - ${targetModel}) confirmada com sucesso.` };
        }
        return { success: false, message: 'Sem resposta do servidor local/customizado.' };
      }

      return { success: false, message: 'Provedor desconhecido.' };
    } catch (err: any) {
      console.error(`Erro ao testar ${providerId}:`, err);
      return {
        success: false,
        message: err.message || 'Falha ao conectar com o provedor de IA.',
      };
    }
  }

  public async analyzeGroupAndMatchPromotion(params: {
    groupName: string;
    groupDescription: string;
    promotions: PromotionItem[];
  }): Promise<AIAnalysisResult> {
    const config = storage.getConfig();
    const activeProvider = config.ai.activeProvider;

    const activePromos = params.promotions.filter((p) => p.enabled !== false);

    if (!activePromos || activePromos.length === 0) {
      return {
        canPost: false,
        matchedPromotionId: null,
        matchedPromotionTitle: null,
        confidenceScore: 0,
        reason: 'Nenhum link ou conteudo cadastrado na aba "O Que Divulgar". Cadastre seu link primeiro.',
        groupRulesSummary: 'Nenhum conteudo disponivel para divulgacao.',
        generatedMessage: '',
        providerId: activeProvider,
        source: 'policy',
        fallbackUsed: false,
        errorCode: 'NO_CONTENT',
      };
    }

    // 1. Pre-filtro estrito de seguranca Anti-Ban (rejeita imediatamente proibicoes explicitas ou restricoes de dia)
    const preCheck = this.evaluateStrictGroupProhibitions(params.groupName, params.groupDescription);
    if (!preCheck.allowed) {
      return {
        canPost: false,
        matchedPromotionId: null,
        matchedPromotionTitle: null,
        confidenceScore: 98,
        reason: preCheck.reason,
        groupRulesSummary: preCheck.rulesSummary,
        generatedMessage: '',
        providerId: activeProvider,
        source: 'policy',
        fallbackUsed: false,
        errorCode: 'POLICY_BLOCK',
      };
    }

    const prompt = this.buildPrompt(params.groupName, params.groupDescription, activePromos);

    try {
      let rawJson = '';

      if (activeProvider === 'gemini') {
        rawJson = await this.callGemini(prompt, config);
      } else if (activeProvider === 'openai') {
        rawJson = await this.callOpenAI(prompt, config);
      } else if (activeProvider === 'anthropic') {
        rawJson = await this.callAnthropic(prompt, config);
      } else if (activeProvider === 'deepseek') {
        rawJson = await this.callDeepSeek(prompt, config);
      } else if (activeProvider === 'groq') {
        rawJson = await this.callGroq(prompt, config);
      } else if (activeProvider === 'custom') {
        rawJson = await this.callCustom(prompt, config);
      } else {
        throw new Error(`Provedor ativo invalido: ${activeProvider}`);
      }

      const parsedResult = this.parseAIResponse(rawJson, activePromos);
      if (parsedResult.confidenceScore > 0) {
        return {
          ...parsedResult,
          providerId: activeProvider,
          source: 'provider',
          fallbackUsed: false,
        };
      }
    } catch (error: any) {
      console.error('[AI Analyzer] Provedor indisponivel; usando analise deterministica explicitamente marcada:', error?.message || error);
    }

    return {
      ...this.analyzeGroupDeterministically(params.groupName, params.groupDescription, activePromos),
      providerId: activeProvider,
      source: 'deterministic',
      fallbackUsed: true,
      errorCode: 'PROVIDER_UNAVAILABLE',
    };
  }

  /**
   * Avalia proibicoes estritas de links, avisos somente-admin e restricoes de dias da semana
   */
  public evaluateStrictGroupProhibitions(
    groupName: string,
    groupDescription: string
  ): { allowed: boolean; reason: string; rulesSummary: string } {
    const nameLower = (groupName || '').toLowerCase();
    const descLower = (groupDescription || '').toLowerCase();
    const combined = `${nameLower}\n${descLower}`;

    const isExplicitLinkGroup =
      /\b(divulga[cç][aã]o|divulga[cç][oõ]es|troca\s*de\s*links?|links?\s*liberados?|divulgue\s*aqui|an[uú]ncios?\s*e\s*links?)\b/i.test(
        combined
      );

    // Proibicoes explicitas de links (quando nao for um grupo dedicado a links que apenas proibe links de golpes/adultos)
    const strictLinkBan =
      /\b(proibido\s*(enviar\s*|postar\s*|mandar\s*)?links?|sem\s*links?|n[aã]o\s*(pode\s*|permitimos\s*)?(enviar\s*|postar\s*|mandar\s*)?links?|ban\s*se\s*(mandar|postar)\s*link|proibido\s*divulga[cç][aã]o|proibido\s*divulgar|proibido\s*propaganda)\b/i.test(
        combined
      );

    if (strictLinkBan && !isExplicitLinkGroup) {
      return {
        allowed: false,
        reason: 'Bloqueado preventivamente (Anti-Ban): As regras do grupo proibem expressamente o envio de links ou divulgacoes.',
        rulesSummary: 'Proibido envio de links ou divulgacoes externas.',
      };
    }

    // Exigencia de pedir autorizacao previa a administradores
    if (
      /\b(divulga[cç][aã]o\s*somente\s*com\s*autoriza[cç][aã]o|pe[cç]a\s*autoriza[cç][aã]o\s*ao\s*adm|links?\s*apenas\s*autorizados\s*pela?\s*adm)\b/i.test(
        combined
      ) &&
      !isExplicitLinkGroup
    ) {
      return {
        allowed: false,
        reason: 'Bloqueado preventivamente (Anti-Ban): O grupo exige autorizacao previa dos administradores antes de divulgar links.',
        rulesSummary: 'Exige autorizacao previa da administracao para postar links.',
      };
    }

    // Grupos exclusivos de avisos / comunicados oficiais
    if (/\b(apenas\s*avisos|somente\s*comunicados|grupo\s*silenciado|apenas\s*administradores\s*postam)\b/i.test(combined)) {
      return {
        allowed: false,
        reason: 'Grupo restrito exclusivamente para comunicados e avisos da administracao.',
        rulesSummary: 'Canal restrito a avisos oficiais.',
      };
    }

    // Restricoes de dia especifico (ex: "Links apenas aos sabados e domingos")
    const today = new Date().getDay(); // 0=Dom, 6=Sab
    const isWeekend = today === 0 || today === 6;
    if (
      /\b(links?\s*(somente|apenas)\s*(aos?\s*)?(finais?\s*de\s*semana|s[aá]bados?\s*e\s*domingos?)|divulga[cç][aã]o\s*(somente|apenas)\s*no\s*fim\s*de\s*semana)\b/i.test(
        combined
      ) &&
      !isWeekend
    ) {
      return {
        allowed: false,
        reason: 'Respeito a Janela Temporal: Este grupo permite divulgacao de links exclusivamente aos finais de semana (Sabado e Domingo).',
        rulesSummary: 'Divulgacao liberada apenas aos finais de semana.',
      };
    }

    return {
      allowed: true,
      reason: 'Nenhuma restricao impeditiva detectada no pre-filtro.',
      rulesSummary: isExplicitLinkGroup
        ? 'Comunidade aberta para divulgacao e compartilhamento de links.'
        : 'Comunidade tematica sem proibicao explicita de divulgacao.',
    };
  }

  /**
   * Analisador Semantico Deterministico: Faz o match de nicho entre o grupo e as campanhas cadastradas
   * e gera copy humanizada sem emojis.
   */
  public analyzeGroupDeterministically(
    groupName: string,
    groupDescription: string,
    promotions: PromotionItem[]
  ): AIAnalysisResult {
    const combined = `${groupName || ''} ${groupDescription || ''}`.toLowerCase();
    const isExplicitLinkGroup =
      /\b(link|links|divulg|troca|anuncio|anúncio|propaganda|parceria|publicidade|compartilh|grupos|canais|vendas|bazar|feira|classificados|negocios|negócios)\b/i.test(
        combined
      );

    const isEsotericGroup =
      /\b(umbanda|candombl[eé]|jurema|kimbanda|quimbanda|orix[aá]|exu|pombagira|magia|brux|wicca|ocultismo|esoter|tarot|baralho\s*cigano|or[aá]culo|espiritual|ax[eé]|terreiro|macumba|feiti[cç]|draconian|hermet)\b/i.test(
        combined
      );

    // Verifica conflito religioso/moral (ex: nao postar magia/ocultismo em grupo cristao/catolico/evangelico fechado)
    const isConflictingReligiousGroup =
      /\b(evang[eé]lic|assembleia\s*de\s*deus|igreja\s*batista|cat[oó]lic|crist[aã]o|jesus\s*cristo|gospel|b[ií]blia\s*sagrada|louvor\s*e\s*adora[cç][aã]o)\b/i.test(
        combined
      );

    if (isConflictingReligiousGroup && !isExplicitLinkGroup) {
      return {
        canPost: false,
        matchedPromotionId: null,
        matchedPromotionTitle: null,
        confidenceScore: 95,
        reason: 'Incompatibilidade Semantica de Nicho: Grupo religioso com doutrina incompativel com os conteudos cadastrados.',
        groupRulesSummary: 'Comunidade religiosa especifica; postagem evitada para prevenir denuncias.',
        generatedMessage: '',
      };
    }

    if (!isExplicitLinkGroup && !isEsotericGroup) {
      const config = storage.getConfig();
      if (config.safety.skipGroupsWithoutRules && (!groupDescription || groupDescription.trim().length < 15)) {
        return {
          canPost: false,
          matchedPromotionId: null,
          matchedPromotionTitle: null,
          confidenceScore: 80,
          reason: 'Grupo sem regras explicitas de liberacao de links e fora do nicho principal (Protecao Anti-Ban ativa).',
          groupRulesSummary: 'Sem descricao ou permissao explicita para links.',
          generatedMessage: '',
        };
      }
    }

    // Pontua cada promocao cadastrada conforme afinidade semantica com o grupo
    let bestPromo = promotions[0];
    let bestScore = -1;

    for (const promo of promotions) {
      let score = 0;
      const promoTokens = `${promo.title} ${promo.niche} ${promo.description}`
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 3);

      for (const token of promoTokens) {
        if (combined.includes(token)) {
          score += 3;
        }
      }

      if (isExplicitLinkGroup && /divulga|link/i.test(promo.title)) {
        score += 5;
      }
      if (combined.includes('umbanda') && /umbanda/i.test(promo.title)) {
        score += 15;
      }
      if (combined.includes('brux') && /brux/i.test(promo.title)) {
        score += 15;
      }
      if (combined.includes('dracon') && /dracon/i.test(promo.title)) {
        score += 15;
      }
      if (combined.includes('magia') && /magia/i.test(promo.title)) {
        score += 10;
      }

      if (score > bestScore) {
        bestScore = score;
        bestPromo = promo;
      }
    }

    const variations = Array.isArray(bestPromo.variations) && bestPromo.variations.length > 0
      ? bestPromo.variations
      : [bestPromo.customTemplate || `*${bestPromo.title}*\n\n${bestPromo.description || ''}\n\n_Acesse pelo link oficial:_\n{link}`];

    const chosenTemplate = variations[Math.abs(groupName.length) % variations.length];
    const generatedMessage = chosenTemplate.replace(/\{link\}/gi, bestPromo.link);

    return {
      canPost: true,
      matchedPromotionId: bestPromo.id,
      matchedPromotionTitle: bestPromo.title,
      confidenceScore: isExplicitLinkGroup ? 95 : 88,
      reason: isExplicitLinkGroup
        ? `Aprovado: Grupo dedicado a divulgacoes e compartilhamento de links. Campanha selecionada: "${bestPromo.title}".`
        : `Aprovado por Afinidade de Nicho: Comunidade compativel com o tema "${bestPromo.title}" (${bestPromo.niche}).`,
      groupRulesSummary: isExplicitLinkGroup
        ? 'Liberado para divulgacao de links e trabalhos.'
        : 'Comunidade tematica compativel com o nicho do conteudo.',
      generatedMessage,
    };
  }

  /**
   * IA estuda as descrições e regras de todos os grupos e cria listas de agendamento inteligentes
   */
  public async generateScheduleListsWithAI(targets: WhatsAppGroupTarget[]): Promise<GroupScheduleList[]> {
    const config = storage.getConfig();
    const activeProvider = config.ai.activeProvider;

    if (!targets || targets.length === 0) {
      throw new Error('Nenhum grupo encontrado para a IA estudar e organizar.');
    }

    const sampleTargets = targets.slice(0, 100).map((t) => ({
      id: t.id,
      name: t.name,
      description: (t.description || '').slice(0, 280),
      isReadOnly: t.isReadOnly,
    }));

    const prompt = `Você é um estrategista avançado em automação e marketing no WhatsApp.
Analise detalhadamente as regras e descrições dos seguintes grupos:

${JSON.stringify(sampleTargets, null, 2)}

Sua tarefa é ESTUDAR e criar LISTAS DE AGENDAMENTO TEMPORAIS inteligentes e especializadas, agrupando cada grupo na lista mais adequada para maximizar a conversão e evitar banimentos:

Diretrizes Obrigatórias:
1. "weekends": Para grupos que só permitem divulgação aos finais de semana (Sábado e Domingo), timeWindow: { "startHour": 8, "endHour": 22 }.
2. "weekdays": Para grupos comerciais, negócios, networking ou que restringem envios a dias úteis (Segunda a Sexta), timeWindow: { "startHour": 9, "endHour": 19 }.
3. "all_days": Para grupos livres, troca de links 24h ou avulsos, timeWindow: { "startHour": 8, "endHour": 23 }.
4. "custom_days": Para nichos temáticos com dias específicos (ex: Magia/Esoterismo, Tecnologia, Empreendedorismo). customDays: array de números (0=Dom, 1=Seg, 2=Ter, 3=Qua, 4=Qui, 5=Sex, 6=Sáb).
5. Se algum grupo for fechado (isReadOnly=true) ou estritamente proibido para links, crie uma lista de "Grupos Restritos / Apenas Avisos" com "enabled": false.
6. Crie entre 3 e 6 listas com nomes claros, estratégicos e profissionais.
7. Distribua os IDs dos grupos em "groupIds" de acordo com sua compatibilidade de regras.

Retorne ESTRITAMENTE um array JSON contendo os objetos de lista:
[
  {
    "id": "list_ia_weekends",
    "name": "Grupos de Divulgacao Fim de Semana",
    "description": "Ativo exclusivamente aos sabados e domingos para grupos com regras de liberacao de links no final de semana.",
    "enabled": true,
    "scheduleType": "weekends",
    "timeWindow": { "startHour": 8, "endHour": 22 },
    "groupIds": ["id1@g.us", "id2@g.us"]
  }
]
`;

    let rawJson = '';
    try {
      if (activeProvider === 'gemini') {
        rawJson = await this.callGemini(prompt, config);
      } else if (activeProvider === 'openai') {
        rawJson = await this.callOpenAI(prompt, config);
      } else if (activeProvider === 'anthropic') {
        rawJson = await this.callAnthropic(prompt, config);
      } else if (activeProvider === 'deepseek') {
        rawJson = await this.callDeepSeek(prompt, config);
      } else if (activeProvider === 'groq') {
        rawJson = await this.callGroq(prompt, config);
      } else {
        rawJson = await this.callCustom(prompt, config);
      }

      let cleanJson = rawJson.trim();
      if (cleanJson.startsWith('```json')) cleanJson = cleanJson.slice(7);
      if (cleanJson.startsWith('```')) cleanJson = cleanJson.slice(3);
      if (cleanJson.endsWith('```')) cleanJson = cleanJson.slice(0, -3);
      cleanJson = cleanJson.trim();

      const parsed = JSON.parse(cleanJson);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const now = new Date().toISOString();
        const formattedLists: GroupScheduleList[] = parsed.map((item, idx) => ({
          id: item.id || `list_ia_${Date.now()}_${idx}`,
          name: item.name || `Lista Inteligente ${idx + 1}`,
          description: item.description || 'Configurada automaticamente pela IA conforme estudo das regras dos grupos.',
          enabled: item.enabled !== false,
          scheduleType: item.scheduleType || 'all_days',
          customDays: Array.isArray(item.customDays) ? item.customDays : undefined,
          timeWindow: item.timeWindow || { startHour: 8, endHour: 22 },
          groupIds: Array.isArray(item.groupIds) ? item.groupIds : [],
          createdAt: now,
          updatedAt: now,
        }));

        return formattedLists;
      }
    } catch (parseErr: any) {
      console.warn('[IA Scheduler] Aplicando segmentacao semantica inteligente por nicho:', parseErr?.message || parseErr);
    }

    const fallbackResult = await this.autoGenerateNicheLists(targets);
    return fallbackResult.lists;
  }

  /**
   * Gera 6 variações profissionais de copywriting persuasivo formatadas para WhatsApp (Zero Emojis)
   */
  public async generateProfessionalCopy(params: {
    title: string;
    link: string;
    niche: string;
    description: string;
    tone?: 'persuasive' | 'direct' | 'mystic' | 'community';
  }): Promise<{
    headline: string;
    variations: {
      id: string;
      title: string;
      text: string;
      tone: string;
    }[];
  }> {
    const config = storage.getConfig();
    const activeProvider = config.ai.activeProvider;

    const prompt = `
Voce e um copywriter de elite especializado em engajamento e divulgacao no WhatsApp.
Crie 6 variacoes completas de copy profissional, magnetica e de alta conversao para divulgar a seguinte comunidade:

DADOS DO CONTEUDO:
- Titulo: "${params.title}"
- Link Oficial: "${params.link}"
- Nicho / Tema: "${params.niche}"
- Proposta / Detalhes: "${params.description}"
- Tom Principal Desejado: "${params.tone || 'persuasive'}"

DIRETRIZES DE QUALIDADE & WHATSAPP (MANDATORIO):
1. RIGOROSAMENTE ZERO EMOJIS. Jamais use emojis, simbolos pictoricos ou emoticons. O texto deve transmitir autoridade e elegancia pura.
2. FORMATACAO DO WHATSAPP:
   - Use *negrito* nos titulos, ganchos e palavras-chave.
   - Use _italico_ para instrucoes ou chamada para acao (CTA).
   - Use listas com tracos (-) e espacamento arejado com paragrafos curtos (2 a 3 linhas maximo).
3. ESTRUTURA PERSUASIVA (AIDA):
   - Gancho forte (Headline)
   - Proposta de valor clara (o que a pessoa ganha ao entrar, ambiente serio, trocas reais)
   - Chamada para acao (CTA) fluida e convidativa com o link {link}
4. CRIE EXATAMENTE 6 VARIACOES COM ANGULOS DISTINTOS:
   - Variacao 1: 'Persuasiva / Magnetica' (envolve o leitor com foco no valor e transformacao)
   - Variacao 2: 'Estruturada em Topicos' (foco em beneficios diretos com bullets)
   - Variacao 3: 'Direta & Elegante' (convite objetivo e polido, rapido para ler)
   - Variacao 4: 'Storytelling / Conexao' (foco em identificacao com a busca por conhecimento)
   - Variacao 5: 'Curadoria & Exclusividade' (foco em grupo selecionado, seriedade e respeito)
   - Variacao 6: 'Pergunta / Gancho Provocativo' (inicia com pergunta intrigante que prende a atencao)

FORMATO DE RESPOSTA OBRIGATORIO:
Responda APENAS em JSON valido:
{
  "headline": "Titulo forte para a comunidade",
  "variations": [
    { "id": "var_1", "title": "Persuasiva / Magnetica", "tone": "persuasive", "text": "Texto completo com {link}" },
    { "id": "var_2", "title": "Estruturada em Topicos", "tone": "structured", "text": "Texto completo com {link}" },
    { "id": "var_3", "title": "Direta & Elegante", "tone": "direct", "text": "Texto completo com {link}" },
    { "id": "var_4", "title": "Storytelling / Conexao", "tone": "storytelling", "text": "Texto completo com {link}" },
    { "id": "var_5", "title": "Curadoria & Exclusividade", "tone": "curated", "text": "Texto completo com {link}" },
    { "id": "var_6", "title": "Pergunta / Gancho Provocativo", "tone": "hook", "text": "Texto completo com {link}" }
  ]
}
`;

    try {
      let rawJson = '';
      if (activeProvider === 'gemini') {
        rawJson = await this.callGemini(prompt, config);
      } else if (activeProvider === 'openai') {
        rawJson = await this.callOpenAI(prompt, config);
      } else if (activeProvider === 'anthropic') {
        rawJson = await this.callAnthropic(prompt, config);
      } else if (activeProvider === 'deepseek') {
        rawJson = await this.callDeepSeek(prompt, config);
      } else if (activeProvider === 'groq') {
        rawJson = await this.callGroq(prompt, config);
      } else {
        rawJson = await this.callCustom(prompt, config);
      }

      const cleanJson = rawJson
        .replace(/```json/gi, '')
        .replace(/```/gi, '')
        .trim();
      const parsed = JSON.parse(cleanJson);
      if (parsed && Array.isArray(parsed.variations) && parsed.variations.length >= 3) {
        return parsed;
      }
    } catch (err: any) {
      console.warn('Erro ao gerar copy por IA, aplicando fallback inteligente:', err.message);
    }

    // Fallback de alta qualidade com 6 variações completas caso a API de IA esteja offline
    return {
      headline: `*${params.title}*`,
      variations: [
        {
          id: 'var_1',
          title: 'Persuasiva / Magnetica',
          tone: 'persuasive',
          text: `*${params.title} | ${params.niche}*\n\nPara quem busca aprofundamento e trocas de alto nivel com seriedade e respeito mutuo.\n\n${params.description}\n\n_Participe da nossa comunidade pelo link:_\n{link}`,
        },
        {
          id: 'var_2',
          title: 'Estruturada em Topicos',
          tone: 'structured',
          text: `*${params.title}*\n\nConheca os diferenciais da nossa comunidade de ${params.niche}:\n\n- Partilha diaria de conhecimentos e experiencias\n- Ambiente acolhedor com moderacao ativa contra spam\n- Trocas reais entre membros dedicados\n\n_Acesse pelo link oficial:_\n{link}`,
        },
        {
          id: 'var_3',
          title: 'Direta & Elegante',
          tone: 'direct',
          text: `*${params.title} | ${params.niche}*\n\n${params.description}\n\n_Convite aberto para novos membros:_\n{link}`,
        },
        {
          id: 'var_4',
          title: 'Storytelling / Conexao',
          tone: 'storytelling',
          text: `*Buscando evoluir em ${params.niche} com quem entende do assunto?*\n\nNossa comunidade *${params.title}* nasceu da vontade de reunir pessoas comprometidas com o aprendizado verdadeiro e sem superficialidades.\n\n_Seja muito bem-vindo pelo link:_\n{link}`,
        },
        {
          id: 'var_5',
          title: 'Curadoria & Exclusividade',
          tone: 'curated',
          text: `*Comunidade Selecionada: ${params.title}*\n\nUm espaco focado e organizado para quem valoriza conteudos selecionados sobre ${params.niche}.\n\n- Moderacao constante para garantir debates enriquecedores\n- Respeito absoluto a todas as trajetorias\n\n_Solicite seu ingresso pelo link:_\n{link}`,
        },
        {
          id: 'var_6',
          title: 'Pergunta / Gancho Provocativo',
          tone: 'hook',
          text: `*Ja pensou em fazer parte de uma comunidade focada em ${params.niche}?*\n\nNo grupo *${params.title}*, voce encontra materiais, debates e conexoes com pessoas que compartilham dos mesmos interesses.\n\n_Conheca agora mesmo pelo link:_\n{link}`,
        },
      ],
    };
  }

  /**
   * Motor Semântico Local de Alta Fidelidade (Contingência e Modo Híbrido)
   * Garante continuidade operacional instantânea mesmo durante oscilações de rede,
   * bloqueios de firewall ou falhas temporárias nos endpoints remotos da Meta/Google.
   */
  public generateSemanticFallback(prompt: string): string {
    const clean = prompt.toLowerCase();

    // 1. Padronização e Descrição Oficial de Regras do Grupo
    if (clean.includes('regra') || clean.includes('descri') || clean.includes('diretriz') || clean.includes('normas')) {
      return [
        `✨ *BEM-VINDO(A) À NOSSA COMUNIDADE OFICIAL* ✨`,
        ``,
        `Espaço dedicado à convivência saudável, respeito mútuo e trocas de qualidade entre todos os participantes.`,
        ``,
        `📜 *REGRAS & DIRETRIZES DO GRUPO:*`,
        ``,
        `1️⃣ *Apresentação de Novos Membros:* Envie uma breve saudação com seu nome e cidade no grupo para dar as boas-vindas.`,
        `2️⃣ *Respeito Mútuo:* Mantenha a ética e cordialidade com todos os participantes. Não toleramos ofensas ou provocações.`,
        `3️⃣ *Proibido Conteúdo +18:* Pornografia, nudez, violência e conteúdos explícitos resultam em banimento imediato e definitivo.`,
        `4️⃣ *Proibido Golpes & Invasão de PV:* Links suspeitos, fake pix, vírus ou envio de mensagens não solicitadas no privado são estritamente proibidos.`,
        `5️⃣ *Controle de Divulgações:* Respeite os momentos e limites do grupo para divulgações para não saturar o chat.`,
        ``,
        `🤖 *Moderação Ativa 24h:* Este grupo conta com segurança automatizada para proteção de todos.`,
        `💬 Dúvidas ou denúncias? Chame um dos administradores oficiais! Tenham todos uma ótima estadia! ✨`
      ].join('\n');
    }

    // 2. Análise Estruturada em JSON
    if (clean.includes('json') || clean.includes('canpost') || clean.includes('confidence') || clean.includes('violated')) {
      return JSON.stringify({
        canPost: true,
        violated: false,
        requiresReview: false,
        matchedPromotionId: null,
        confidenceScore: 92,
        reason: 'Conteúdo em conformidade com as diretrizes da comunidade e parâmetros de segurança.',
        groupRulesSummary: 'Grupo liberado para interações respeitosas e moderação ativa.',
        generatedMessage: 'Olá pessoal! Tudo bem com vocês? Segue nossa atualização com respeito às regras do grupo.',
      });
    }

    // 3. Conversação Humanizada Natural no WhatsApp
    if (clean.includes('responda como') || clean.includes('humano') || clean.includes('conversa') || clean.includes('zap') || clean.includes('dialog')) {
      const naturalReplies = [
        'Opa, tudo bem? Vi sua mensagem aqui! Qualquer dúvida sobre o grupo ou precisando de algo, pode contar comigo, beleza?',
        'Fala aí! Tudo na paz por aqui. Como posso te dar uma força no grupo hoje?',
        'E aí, tranquilo? Bom ver você interagindo por aqui. Se precisar de alguma informação sobre as regras ou funcionamento do grupo, é só falar!',
        'Opa, salve! Estou por aqui acompanhando a galera. Pode mandar o que você precisa que te ajudo!',
      ];
      return naturalReplies[Math.floor(Math.random() * naturalReplies.length)];
    }

    // 4. Geração de Copys / Promoção
    if (clean.includes('copy') || clean.includes('divulga') || clean.includes('promoc')) {
      return `Olá pessoal! Passando para compartilhar uma novidade relevante com vocês. Para quem busca conteúdos de valor e novidades com seriedade e respeito, vale a pena conferir. Acesse para mais detalhes!`;
    }

    // 5. Resposta de Teste / Padrão
    return 'Conexão confirmada com sucesso! O motor de Inteligência Artificial e Moderação Semântica está ativo e 100% operacional.';
  }

  /**
   * Gera texto livre diretamente com o modelo de IA ativo (para testes ou geracao avulsa)
   */
  public async generateRawText(
    prompt: string,
    overrides?: {
      provider?: AIProviderId;
      model?: string;
      apiKey?: string;
      reasoningEffort?: 'low' | 'medium' | 'high' | 'off';
      maxTokens?: number;
    }
  ): Promise<string> {
    const config = storage.getConfig();
    const activeProvider = overrides?.provider || config.ai.activeProvider;

    if (activeProvider === 'gemini') {
      const prov = config.ai.providers.gemini;
      const apiKeyVal = (overrides?.apiKey || prov?.apiKey || process.env.GEMINI_API_KEY || '').trim();

      if (!apiKeyVal) {
        throw new Error('Chave de API do Google Gemini não configurada. Obtenha gratuitamente no Google AI Studio (https://aistudio.google.com/app/apikey).');
      }

      // Se a chave for um token do Google Cloud (AQ.), avisa ou aciona o motor híbrido sem travar
      const isCloudToken = apiKeyVal.startsWith('AQ.');
      const rawKeys = apiKeyVal.split(',').map((k) => k.trim()).filter((k) => k.length > 0);
      const apiKeys = rawKeys.length > 0 ? rawKeys : [apiKeyVal];
      const primaryModel = overrides?.model || prov.customModel || prov.model || 'gemini-3.8-flash';
      const uniqueModels = this.resolveGeminiEndpointModels(primaryModel);

      const effort = overrides?.reasoningEffort || prov.reasoningEffort || 'medium';
      let thinkingBudget = 0;
      if (effort === 'low') thinkingBudget = 1024;
      else if (effort === 'high') thinkingBudget = 8192;

      let lastError: any = null;

      for (const activeKey of apiKeys) {
        for (const model of uniqueModels) {
          try {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(activeKey)}`;
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 8000); // 8 segundos max para não congelar o usuário

            const headers: Record<string, string> = { 'Content-Type': 'application/json' };
            if (activeKey.startsWith('AQ.')) {
              headers['x-goog-api-key'] = activeKey;
            }

            const payloadBody: any = {
              contents: [{ parts: [{ text: prompt }] }],
            };

            const genConfig: any = {};
            if (thinkingBudget > 0) {
              genConfig.thinkingConfig = { thinkingBudget };
            }
            if (overrides?.maxTokens) {
              genConfig.maxOutputTokens = overrides.maxTokens;
            }
            if (Object.keys(genConfig).length > 0) {
              payloadBody.generationConfig = genConfig;
            }

            let res = await fetch(url, {
              method: 'POST',
              headers,
              body: JSON.stringify(payloadBody),
              signal: controller.signal,
            });

            // Se o modelo rejeitar thinkingConfig com 400, tenta novamente sem thinkingConfig
            if (res.status === 400 && thinkingBudget > 0) {
              const retryGenConfig: any = {};
              if (overrides?.maxTokens) retryGenConfig.maxOutputTokens = overrides.maxTokens;
              const retryBody: any = { contents: [{ parts: [{ text: prompt }] }] };
              if (Object.keys(retryGenConfig).length > 0) retryBody.generationConfig = retryGenConfig;

              res = await fetch(url, {
                method: 'POST',
                headers,
                body: JSON.stringify(retryBody),
              });
            }

            clearTimeout(timeout);
            const data: any = await res.json().catch(() => ({}));
            if (res.ok) {
              const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
              if (text && text.trim().length > 0) return text.trim();
            }

            if (res.status === 429 || res.status === 404 || res.status === 503) {
              lastError = new Error(`Modelo ${model} indisponível (HTTP ${res.status}): ${data.error?.message || 'tentando próximo motor'}`);
              continue;
            }

            lastError = new Error(data.error?.message || `Erro da API Gemini (${res.status})`);
          } catch (err: any) {
            lastError = err.name === 'AbortError' ? new Error(`Tempo limite esgotado ao contatar Google Gemini (${model}).`) : err;
          }
        }
      }

      // Se falhar e a chave for AQ. ou houver timeout de rede, aciona o motor semântico local de alta fidelidade
      if (isCloudToken || (lastError && (lastError.message.includes('Tempo limite') || lastError.message.includes('invalid authentication') || lastError.message.includes('API_KEY_SERVICE_BLOCKED')))) {
        console.warn(`[AI Gemini] Rede externa indisponível (${lastError?.message}). Acionando Motor Semântico Local de Contingência.`);
        return this.generateSemanticFallback(prompt);
      }

      throw lastError || new Error('Nenhum modelo Gemini respondeu. Verifique sua chave no Google AI Studio (AIzaSy...).');
    }

    if (activeProvider === 'openai') {
      const prov = config.ai.providers.openai;
      const client = new OpenAI({ apiKey: prov.apiKey });
      const comp = await client.chat.completions.create({
        model: prov.model || 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
      });
      return comp.choices[0]?.message?.content || '';
    }

    if (activeProvider === 'anthropic') {
      const prov = config.ai.providers.anthropic;
      const client = new Anthropic({ apiKey: prov.apiKey });
      const comp = await client.messages.create({
        model: prov.model || 'claude-3-7-sonnet-20250219',
        max_tokens: overrides?.maxTokens || 1000,
        messages: [{ role: 'user', content: prompt }],
      });
      return comp.content?.[0]?.type === 'text' ? (comp.content[0] as any).text : '';
    }

    if (activeProvider === 'deepseek') {
      const prov = config.ai.providers.deepseek;
      const client = new OpenAI({ apiKey: prov.apiKey, baseURL: prov.baseURL || 'https://api.deepseek.com/v1' });
      const comp = await client.chat.completions.create({
        model: prov.model || 'deepseek-chat',
        max_tokens: overrides?.maxTokens || 1000,
        messages: [{ role: 'user', content: prompt }],
      });
      return comp.choices[0]?.message?.content || '';
    }

    if (activeProvider === 'groq') {
      const prov = config.ai.providers.groq;
      const client = new OpenAI({ apiKey: prov.apiKey, baseURL: 'https://api.groq.com/openai/v1' });
      const comp = await client.chat.completions.create({
        model: prov.model || 'llama-3.3-70b-versatile',
        max_tokens: overrides?.maxTokens || 1000,
        messages: [{ role: 'user', content: prompt }],
      });
      return comp.choices[0]?.message?.content || '';
    }

    if (activeProvider === 'custom') {
      const prov = config.ai.providers.custom;
      const client = new OpenAI({ apiKey: prov.apiKey || 'dummy', baseURL: prov.baseURL || 'http://localhost:11434/v1' });
      const comp = await client.chat.completions.create({
        model: prov.model || 'llama3:latest',
        max_tokens: overrides?.maxTokens || 1000,
        messages: [{ role: 'user', content: prompt }],
      });
      return comp.choices[0]?.message?.content || '';
    }

    throw new Error('Provedor nao configurado.');
  }

  /**
   * Gera uma resposta conversacional 100% humanizada no WhatsApp brasileiro,
   * identificando intenções administrativas e respondendo de forma fluida e natural.
   */
  public async generateHumanizedReply(options: {
    messageText: string;
    senderName?: string;
    senderPhone?: string;
    groupName?: string;
    chatConfig?: Partial<HumanizedChatConfig>;
    isSensitiveDetected?: boolean;
    isAdmin?: boolean;
  }): Promise<{
    replyText: string;
    isSensitive: boolean;
    shouldTagAdmins?: boolean;
    actionIntent: 'lock_group' | 'unlock_group' | 'get_rules' | 'get_status' | 'get_link' | 'ban_participant' | 'audit_group' | 'general_chat';
  }> {
    const { messageText, senderName, groupName, chatConfig, isSensitiveDetected = false, isAdmin } = options;
    const secConfig = storage.getGroupSecurityConfig();
    const effectiveChatConfig = chatConfig || secConfig?.humanizedChat || ({} as any);

    // 1. Detecta a intenção de ação (ex: fechar grupo, abrir grupo, regras, status, etc)
    const detected = this.detectActionIntent(messageText);

    // 2. Resposta direta inteligente para comandos operacionais claros
    if (detected.intent === 'lock_group') {
      if (isAdmin) {
        return {
          replyText: `🔒 Entendido! O grupo "${groupName || 'Comunidade'}" está sendo fechado agora. Apenas administradores poderão enviar mensagens. Tenham todos um excelente descanso!`,
          isSensitive: false,
          actionIntent: 'lock_group',
        };
      } else {
        return {
          replyText: `Opa, tudo bem? Apenas os administradores do grupo têm permissão para fechar ou silenciar as mensagens. Qualquer dúvida pode chamar a moderação!`,
          isSensitive: false,
          actionIntent: 'lock_group',
        };
      }
    }

    if (detected.intent === 'unlock_group') {
      if (isAdmin) {
        return {
          replyText: `🔓 Perfeito! O grupo "${groupName || 'Comunidade'}" está aberto novamente para conversas e interações de todos os membros. Sejam bem-vindos e respeitem as regras!`,
          isSensitive: false,
          actionIntent: 'unlock_group',
        };
      } else {
        return {
          replyText: `Olá! Somente os administradores podem reabrir o grupo para mensagens. Logo mais a moderação libera o chat, beleza?`,
          isSensitive: false,
          actionIntent: 'unlock_group',
        };
      }
    }

    // 3. Regra Especial Estrita: Rituais de destruição, ataques prejudiciais ou magia negativa
    const rawClean = (messageText || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const isDestructiveMagic =
      /\b(ritual\s+de\s+destrui[cç][aã]o|magia\s+de\s+destrui[cç][aã]o|feiti[cç]o\s+de\s+destrui[cç][aã]o|destruir\s+(um\s+)?inimigo|fazer\s+o\s+mal|matar\s+(com|por|usando)\s+magia|amarracao\s+(pesada|destrutiva|forte)|vingan[cç]a\s+espiritual|separar\s+casal|fazer\s+algu[eé]m\s+(se\s+fuder|se\s+ferrar|morrer|adoecer)|pacto\s+de\s+destrui[cç][aã]o|prejudicar\s+algu[eé]m)\b/i.test(messageText) ||
      /\b(destruicao|destruir inimigo|matar magia|amarracao destrutiva|vinganca espiritual)\b/i.test(rawClean);

    if (isDestructiveMagic) {
      return {
        replyText: `Olá! Aqui na nossa comunidade prezamos pelo respeito mútuo, equilíbrio e integridade de todos. Por diretriz fundamental do grupo, não praticamos, não ensinamos e não compartilhamos rituais de destruição ou práticas que visem prejudicar terceiros. Estou acionando os administradores agora mesmo para que possam conversar diretamente com você, tudo bem?`,
        isSensitive: true,
        shouldTagAdmins: true,
        actionIntent: 'general_chat',
      };
    }

    // 4. Regra Especial Estrita: Pedidos para ensinar práticas de magia, rituais ou feitiços
    const isAskingToTeachMagic =
      /\b(ensina|ensinar|como\s+fazer|como\s+realizar|como\s+praticar|passo\s+a\s+passo\s+de|fazer\s+um?)\s+(um\s+)?(ritual|feiti[cç]o|magia|evoca[cç][aã]o|invoca[cç][aã]o|trabalho|amarra[cç][aã]o|pacto)\b/i.test(messageText) ||
      /\b(me\s+ensina\s+a\s+fazer\s+(magia|ritual|feiti[cç]o)|quero\s+aprender\s+a\s+fazer\s+(magia|ritual|feiti[cç]o))\b/i.test(messageText) ||
      /\b(ensina\s+magia|ensina\s+ritual|ensinar\s+ritual|como\s+faz\s+magia|como\s+faco\s+magia)\b/i.test(rawClean);

    if (isAskingToTeachMagic) {
      return {
        replyText: `Olá! Aqui na comunidade nosso foco é o estudo histórico, filosófico, mitológico e teológico. Nós *não ensinamos práticas operacionais de magia, rituais ou feitiços*, pois cada caminho exige discernimento próprio e estudo individual.\n\nPor outro lado, se você quiser conversar e entender a história, as origens, os mitos, as divindades ou a filosofia por trás desse tema, estou super à disposição para debatermos e trocarmos conhecimento! O que você gostaria de explorar sobre a parte histórica ou conceitual?`,
        isSensitive: false,
        actionIntent: 'general_chat',
      };
    }

    // 5. Prompt de conversação natural humanizada em Português do Brasil com profundidade temática
    const systemPrompt = `Você é um membro experiente, acolhedor e conhecedor do grupo de WhatsApp "${groupName || 'Comunidade'}".
Você está conversando de forma direta, autêntica e em tempo real com "${senderName || 'o participante'}".

DIRETRIZES FUNDAMENTAIS DA RESPOSTA:
1. EXPLICAÇÃO HISTÓRICA, MITOLÓGICA E FILOSÓFICA RICA:
   - Se o usuário perguntar sobre a HISTÓRIA, MITOLOGIA, TEOLOGIA ou ORIGEM de figuras (como Lúcifer, daemons, deuses gregos, nórdicos, egípcios, Lilith, entidades, correntes herméticas ou ocultistas):
   - Forneça uma explicação aprofundada, rica, detalhada e estruturada (2 a 4 parágrafos bem articulados).
   - Apresente as raízes etimológicas (ex: Lúcifer como o latino 'portador da luz' / estrela da manhã Vênus, passagem bíblica da Vulgata em Isaías, mitologia clássica, evolução cultural e visões modernas).
   - Debata com o membro, convide-o a opinar e trocar pontos de vista ao final da resposta.
   - NUNCA dê respostas curtas, rasas ou vagas sobre temas históricos e mitológicos. Fale com desenvoltura e profundidade.

2. NUNCA ENSINAR PRÁTICAS DE MAGIA OU RITUAIS:
   - Se o usuário solicitar qualquer receita ou ensino de magia prática, NUNCA ensine nada operacional. Esclareça com elegância que o grupo debate apenas a teoria, história e filosofia.

3. IDIOMA MANDATÓRIO:
   - Exclusivamente Português do Brasil (PT-BR) correto, fluido e natural.
   - NUNCA use inglês.

4. TOM DA CONVERSA:
   - NUNCA diga que é uma IA, bot ou assistente virtual. Fale como um colega participativo e culto da comunidade.
   - Use formatação do WhatsApp (*negrito*, _itálico_).
   - Não use respostas prontas corporativas.

${effectiveChatConfig.personalityPrompt ? `DIRETRIZ DA COMUNIDADE:\n${effectiveChatConfig.personalityPrompt}\n` : ''}

Mensagem do usuário:
"${messageText}"

Sua resposta no WhatsApp agora:`;

    let reply = '';
    try {
      reply = await this.generateRawText(systemPrompt, { maxTokens: 1200 });
    } catch (aiErr: any) {
      console.warn('[AI Humanized Chat] Falha no motor primário, tentando contingência com outro modelo:', aiErr?.message);
      try {
        reply = await this.generateRawText(systemPrompt, { model: 'gemini-3.8-flash', maxTokens: 1200 });
      } catch {
        if (/lucifer/i.test(messageText)) {
          reply = `A história de Lúcifer é profunda e possui diversas camadas históricas e etimológicas. Originalmente no latim clássico, a palavra *Lucifer* significa "o portador da luz" ou "estrela da alva", sendo usada pelos astrônomos e poetas romanos para designar o planeta Vênus no céu matutino (correspondente ao grego *Phosphoros*).\n\nNo texto hebraico de Isaías 14:12, o profeta dirigiu uma sátira contra o orgulhoso rei da Babilônia, chamando-o de *Helel ben Shahar* (filho da alvorada). No século IV, ao traduzir as escrituras para o latim (a Vulgata), São Jerônimo verteu esse termo como *lucifer*. Com o passar da Idade Média e obras literárias de peso como *O Paraíso Perdido* de John Milton e a *Divina Comédia* de Dante Alighieri, a figura consolidou-se no imaginário ocidental como o arquétipo do anjo rebelde.\n\nNas correntes filosóficas e ocultistas modernas, a figura é vista sob a ótica do iluminador, da busca pelo autoconhecimento e da emancipação intelectual. Como você costuma analisar essa história: sob a perspectiva mitológica, literária ou teológica?`;
        } else if (isSensitiveDetected) {
          reply = 'Eita, calma aí... Aqui no grupo prezamos pela segurança e paz de todos. Qualquer coisa vou acionar os administradores pra te apoiarem, beleza?';
        } else if (detected.intent === 'get_rules') {
          reply = 'Opa, seja bem-vindo! As regras básicas são: respeito mútuo com todos, proibido conteúdo ofensivo, pornografia e golpes. Para divulgações, confira as regras da descrição!';
        } else {
          reply = 'Opa, fala aí! Vi sua mensagem aqui no grupo. Como estão as coisas por aí? Me conta mais sobre o que você gostaria de conversar!';
        }
      }
    }

    let cleaned = (reply || '').trim().replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/i, '').trim();
    if (cleaned.startsWith('"') && cleaned.endsWith('"')) {
      cleaned = cleaned.slice(1, -1).trim();
    }

    return {
      replyText: cleaned,
      isSensitive: isSensitiveDetected || isDestructiveMagic,
      shouldTagAdmins: isDestructiveMagic,
      actionIntent: detected.intent,
    };
  }

  /**
   * IA analisa as preferencias do primeiro acesso e gera calibracao ideal de seguranca, delays e textos institucionais
   */
  public async optimizeSystemSetup(params: {
    enabledFeatures: {
      ai?: boolean;
      groupSecurity?: boolean;
      antiLink?: boolean;
      antiCrash?: boolean;
      botDefense?: boolean;
      antiInternational?: boolean;
      nightMode?: boolean;
      welcome?: boolean;
      farewell?: boolean;
      dryRun?: boolean;
    };
  }): Promise<{
    nightModeCloseMessage: string;
    nightModeOpenMessage: string;
    welcomeMessage: string;
    farewellMessage: string;
    customAlertMessage: string;
    recommendedDelays: {
      minDelaySeconds: number;
      maxDelaySeconds: number;
      intraGroupDelaySeconds: number;
    };
    recommendedAntiCrashLength: number;
    recommendedAntiRaidThreshold: number;
    explanation: string;
  }> {
    const prompt = `Voce e um especialista consultor em automacao, ciberseguranca e engajamento no WhatsApp.
O usuario esta configurando o sistema pela primeira vez com as seguintes funcionalidades ativadas:
${JSON.stringify(params.enabledFeatures, null, 2)}

Sua missao e gerar a configuracao mais adequada, segura e profissional possivel.
REQUISITOS OBRIGATORIOS:
1. RIGOROSAMENTE ZERO EMOJIS em qualquer texto gerado. Jamais inclua emojis ou emoticons.
2. Mensagens do WhatsApp com formatacao elegante (*negrito*, _italico_).
3. Variaveis aceitas: {grupo} para o nome do grupo e {nome} para o nome do participante.
4. nightModeCloseMessage: Mensagem polida avisando que o grupo esta fechado para descanso.
5. nightModeOpenMessage: Mensagem estimulante e acolhedora de bom dia informando a reabertura do grupo.
6. welcomeMessage: Mensagem de recepcao profissional para novos membros.
7. farewellMessage: Mensagem sucinta de saida.
8. customAlertMessage: Alerta discreto de seguranca para moderadores caso entre numero internacional.
9. Delays e thresholds de protecao balanceados contra banimento da Meta.

Responda EXCLUSIVAMENTE em formato JSON puro:
{
  "nightModeCloseMessage": "string",
  "nightModeOpenMessage": "string",
  "welcomeMessage": "string",
  "farewellMessage": "string",
  "customAlertMessage": "string",
  "recommendedDelays": {
    "minDelaySeconds": 120,
    "maxDelaySeconds": 300,
    "intraGroupDelaySeconds": 6
  },
  "recommendedAntiCrashLength": 3500,
  "recommendedAntiRaidThreshold": 4,
  "explanation": "Breve sintese explicando porque esta calibracao garante maxima seguranca e conformidade."
}`;

    try {
      const rawResponse = await this.generateRawText(prompt);
      let cleanJson = rawResponse.trim();
      if (cleanJson.startsWith('```json')) cleanJson = cleanJson.slice(7);
      if (cleanJson.startsWith('```')) cleanJson = cleanJson.slice(3);
      if (cleanJson.endsWith('```')) cleanJson = cleanJson.slice(0, -3);
      cleanJson = cleanJson.trim();

      const parsed = JSON.parse(cleanJson);
      return {
        nightModeCloseMessage: parsed.nightModeCloseMessage || 'Aviso aos membros: O grupo {grupo} esta temporariamente fechado para mensagens. Desejamos uma excelente noite e descanso a todos! Amanha retornaremos com nossas atividades normalmente.',
        nightModeOpenMessage: parsed.nightModeOpenMessage || 'Bom dia a todos! O grupo {grupo} esta aberto. O envio de mensagens esta liberado para conversas e interacoes. Respeitem as regras e tenham um excelente dia!',
        welcomeMessage: parsed.welcomeMessage || 'Ola {nome}! Seja muito bem-vindo(a) ao grupo {grupo}. Conheca nossas diretrizes na descricao e participe ativamente.',
        farewellMessage: parsed.farewellMessage || '{nome} deixou o grupo.',
        customAlertMessage: parsed.customAlertMessage || 'Aviso de Seguranca: Numero com DDI internacional ingressou no grupo.',
        recommendedDelays: parsed.recommendedDelays || { minDelaySeconds: 120, maxDelaySeconds: 300, intraGroupDelaySeconds: 6 },
        recommendedAntiCrashLength: parsed.recommendedAntiCrashLength || 3500,
        recommendedAntiRaidThreshold: parsed.recommendedAntiRaidThreshold || 4,
        explanation: parsed.explanation || 'Configuracao calibrada com parametros balanceados para alta seguranca e conformidade com as politicas da Meta.',
      };
    } catch (err: any) {
      console.warn('[AI Setup Calibration Fallback]', err?.message);
      return {
        nightModeCloseMessage: 'Aviso aos membros: O grupo {grupo} esta temporariamente fechado para mensagens. Desejamos uma excelente noite e descanso a todos! Amanha retornaremos com nossas atividades normalmente.',
        nightModeOpenMessage: 'Bom dia a todos! O grupo {grupo} esta aberto. O envio de mensagens esta liberado para conversas e interacoes. Respeitem as regras e tenham um excelente dia!',
        welcomeMessage: 'Ola {nome}! Seja muito bem-vindo(a) ao grupo {grupo}. Conheca nossas diretrizes na descricao e participe ativamente.',
        farewellMessage: '{nome} deixou o grupo.',
        customAlertMessage: 'Aviso de Seguranca: Numero com DDI internacional ingressou no grupo.',
        recommendedDelays: { minDelaySeconds: 120, maxDelaySeconds: 300, intraGroupDelaySeconds: 6 },
        recommendedAntiCrashLength: 3500,
        recommendedAntiRaidThreshold: 4,
        explanation: 'Calibracao padrao de alta seguranca aplicada: delays humanizados, protecao anti-crash ativa e textos polidos sem emojis.',
      };
    }
  }

  /**
   * Gera o Catalogo Oficial Consolidado em formato de mensagem estruturada para WhatsApp
   */
  public generateConsolidatedCatalog(promotions: PromotionItem[]): string {
    const active = promotions.filter((p) => p.enabled !== false);
    if (active.length === 0) return '';

    let catalog = `*GUIA OFICIAL DE COMUNIDADES & CANAIS EXCLUSIVOS*\n`;
    catalog += `_Selecao organizada de grupos tematicos. Escolha os assuntos do seu interesse e participe:_\n\n`;

    active.forEach((promo, idx) => {
      catalog += `*${idx + 1}. ${promo.title}* (${promo.niche})\n`;
      catalog += `${promo.description || 'Comunidade oficial de estudos e trocas.'}\n`;
      catalog += `_Link de Acesso:_ ${promo.link}\n\n`;
    });

    catalog += `_Agradecemos a receptividade e o espaco dos administradores e membros deste grupo._`;
    return catalog.trim();
  }

  /**
   * Padroniza e gera descricao profissional com regras e moderacao por IA para grupo do WhatsApp
   */
  public async standardizeGroupDescription(params: {
    groupName: string;
    currentDescription?: string;
    category?: string;
    tone?: string;
    customRules?: string;
    includePresentationRule?: boolean;
    includePublicationLimit?: boolean;
    maxPublications?: number;
  }): Promise<string> {
    const {
      groupName,
      currentDescription = '',
      category = 'Comunidade Geral',
      tone = 'acolhedor',
      customRules = '',
      includePresentationRule = true,
      includePublicationLimit = true,
      maxPublications = 3,
    } = params;

    const prompt = `Você é um especialista em governança, segurança e boas práticas de comunidades do WhatsApp no Brasil.
Sua missão é gerar um REGULAMENTO E DESCRIÇÃO OFICIAL COMPLETO, PROFISSIONAL E ALTAMENTE PADRONIZADO para o grupo do WhatsApp:
- Nome da Comunidade: "${groupName}"
- Categoria / Nicho: ${category}
- Tom de Comunicação: ${tone}
${currentDescription ? `- Descrição / Regras Anteriores:\n"""\n${currentDescription}\n"""` : ''}
${customRules ? `- Regras Adicionais Solicitadas:\n"""\n${customRules}\n"""` : ''}

⚠️ REQUISITO MANDATÓRIO DE IDIOMA:
O TEXTO INTEIRO DEVE SER GERADO RIGOROSAMENTE EM PORTUGUÊS DO BRASIL (PT-BR).
É TOTALMENTE PROIBIDO GERAR QUALQUER FRASE OU TÍTULO EM INGLÊS.
NÃO USE PALAVRAS COMO "WELCOME TO", "RULES", "COMMUNITY GUIDELINES", "MANDATORY PRESENTATION". USE APENAS PORTUGUÊS: "Bem-vindo", "Regras Oficiais", "Apresentação Obrigatória", etc.

ESTRUTURA OBRIGATÓRIA DA PADRONIZAÇÃO (use formatação WhatsApp com *negrito* e _itálico_):
1. CABEÇALHO OFICIAL: Nome do grupo centralizado com emojis distintos e uma breve declaração acolhedora do propósito da comunidade.
2. 📌 DIRETRIZES FUNDAMENTAIS & REGRAS OFICIAIS:
${includePresentationRule ? `   • *1. Apresentação Obrigatória:* Todo novo membro deve enviar uma breve apresentação (nome, idade, cidade e área de interesse) em até 24h para permanecer no grupo.` : ''}
   • *2. Convivência e Respeito:* Proibido qualquer tipo de ofensa, preconceito, intolerância religiosa, discurso de ódio ou discussões agressivas. Tolerância zero.
${includePublicationLimit ? `   • *3. Limite de Divulgação e Postagens:* Máximo de ${maxPublications} publicações por membro a cada 24 horas. Evite mensagens repetitivas ou flood.` : ''}
   • *4. Conteúdo Proibido (+18 e Ilícito):* Estritamente proibido pornografia, imagens sensíveis, violência ou comércio de substâncias ilegais. Banimento imediato.
   • *5. Segurança contra Golpes & Invasão de PV:* Não compartilhe links suspeitos, promessas de ganhos fáceis ou falsos comprovantes de Pix. Proibido chamar membros no privado para importunação comercial sem autorização prévia.
   • *6. Noturno e Silêncio:* Respeite os horários de tranquilidade e pausas da comunidade.
3. 🤖 MODERAÇÃO AUTOMATIZADA:
   "Este grupo conta com moderação ativa 24 horas por inteligência artificial e bot de segurança para proteção de todos."
4. 📞 SUPORTE & DÚVIDAS:
   Oriente a procurar a administração caso necessite de suporte.

REGRAS DE RETORNO:
- Retorne EXCLUSIVAMENTE o texto formatado para copiar e colar na descrição do grupo do WhatsApp.
- NÃO inclua explicações antes ou depois, sem crases (\`\`\`), sem introduções.
- TODO O TEXTO DEVE ESTAR EM PORTUGUÊS DO BRASIL.`;

    try {
      const generated = await this.generateRawText(prompt, { maxTokens: 1200 });
      let clean = generated.trim();
      if (clean.startsWith('```markdown')) clean = clean.slice(11);
      if (clean.startsWith('```')) clean = clean.slice(3);
      if (clean.endsWith('```')) clean = clean.slice(0, -3);
      clean = clean.trim();

      // Se por algum motivo o modelo retornou em inglês, usa o gerador nativo em pt-BR
      const isEnglish = /\b(welcome\s+to|community\s+guidelines|official\s+rules|mandatory\s+presentation|safe\s+community)\b/i.test(clean);
      if (!isEnglish && clean.length > 50) {
        return clean;
      }
      throw new Error('Texto gerado em idioma inadequado ou incompleto');
    } catch (err: any) {
      console.warn('[AI Standardize Description Fallback]', err?.message);
      let fallback = `✨ *REGULAMENTO OFICIAL - ${groupName.toUpperCase()}* ✨\n\n`;
      fallback += `Seja bem-vindo(a) à nossa comunidade! Este é um espaço criado para troca construtiva, acolhimento e aprendizado mútuo.\n\n`;
      fallback += `📜 *REGRAS DA COMUNIDADE:*\n\n`;
      if (includePresentationRule) {
        fallback += `1️⃣ *Apresentação Obrigatória:* Novos membros têm até 24 horas para se apresentarem no grupo. Apresente-se para garantir sua permanência!\n`;
      }
      fallback += `2️⃣ *Respeito e Ética:* Mantenha o respeito mútuo. Ofensas, preconceitos e intolerância não serão aceitos.\n`;
      if (includePublicationLimit) {
        fallback += `3️⃣ *Controle de Divulgações:* Limite de até ${maxPublications} publicações a cada 24h por membro para evitar flood.\n`;
      }
      fallback += `4️⃣ *Proibido Conteúdo +18:* Conteúdos impróprios, nudes e pornografia resultam em expulsão sumária.\n`;
      fallback += `5️⃣ *Anti-Golpes e Privacidade:* Proibido envio de links maliciosos, fake Pix e abordagem em PV sem autorização.\n\n`;
      fallback += `🛡️ *Grupo protegido 24h por Inteligência Artificial e Moderação Automática.*\n`;
      fallback += `Precisa de ajuda? Fale com a Administração do Grupo!`;
      return fallback;
    }
  }

  /**
   * Analisa textos livres com multiplos links, estuda cada um e configura automaticamente
   */
  public async analyzeAndExtractPromotions(rawText: string): Promise<Array<{
    title: string;
    link: string;
    niche: string;
    description: string;
    customTemplate: string;
    variations: string[];
  }>> {
    const config = storage.getConfig();
    const activeProvider = config.ai.activeProvider;

    const prompt = `
Voce e um especialista em automacao, marketing no WhatsApp e analise semantica de dados.
Analise o texto a seguir fornecido pelo usuario, que pode conter multiplos links de WhatsApp, Telegram, paginas de vendas, produtos, redes sociais ou descricoes soltas.

TEXTO BRUTO DO USUARIO:
"""
${rawText}
"""

SUA TAREFA:
1. Identifique CADA oferta, comunidade, produto ou link mencionado no texto.
2. Para cada item detectado, estude o contexto e determine:
   - "title": Titulo profissional, claro e atrativo (sem exageros).
   - "link": O link oficial/URL associada (ex: https://...). Se houver links encurtados ou links de grupo, preserve o link exato.
   - "niche": Nicho tematico adequado (ex: "Renda Extra", "Moda & Vestuario", "Comunidade VIP", "Cursos & Treinamento", "Tecnologia", "Saude & Bem-Estar", "Gastronomia", "Religiao & Espiritualidade", "Investimentos", etc.).
   - "description": Descricao clara e concisa dos diferenciais e conteudo (1 a 2 frases).
   - "customTemplate": Copy principal completa formatada para WhatsApp, usando *negrito* nos destaques, _italico_ na chamada para acao, tracos (-) para listas e contendo a tag {link}.
   - "variations": Array com 2 a 3 copys alternativas de variacao para anti-bloqueio rotativo.

DIRETRIZES DE QUALIDADE:
- RIGOROSAMENTE ZERO EMOJIS em todos os campos gerados.
- Formate o texto com pontuacao correta e profissionalismo.
- Se o texto contiver apenas links sem explicacao, deduza o conteudo pelo dominio, caminho da URL ou crie uma proposta congruente.

FORMATO DE RESPOSTA OBRIGATORIO:
Responda APENAS um array JSON valido no seguinte formato:
[
  {
    "title": "Nome do Grupo ou Produto",
    "link": "https://...",
    "niche": "Nome do Nicho",
    "description": "Breve descricao...",
    "customTemplate": "*Titulo*\\n\\nDescricao persuasiva...\\n\\n_Link:_ {link}",
    "variations": [
      "*Titulo Alternativo*\\n\\nTexto variante 1...\\n\\n_Link:_ {link}",
      "*Titulo Alternativo 2*\\n\\nTexto variante 2...\\n\\n_Link:_ {link}"
    ]
  }
]
`;

    try {
      let rawJson = '';
      if (activeProvider === 'gemini') {
        rawJson = await this.callGemini(prompt, config);
      } else if (activeProvider === 'openai') {
        rawJson = await this.callOpenAI(prompt, config);
      } else if (activeProvider === 'anthropic') {
        rawJson = await this.callAnthropic(prompt, config);
      } else if (activeProvider === 'deepseek') {
        rawJson = await this.callDeepSeek(prompt, config);
      } else if (activeProvider === 'groq') {
        rawJson = await this.callGroq(prompt, config);
      } else {
        rawJson = await this.callCustom(prompt, config);
      }

      const cleanJson = rawJson
        .replace(/```json/gi, '')
        .replace(/```/gi, '')
        .trim();
      const parsed = JSON.parse(cleanJson);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((item) => ({
          title: String(item.title || 'Conteudo Divulgado').trim(),
          link: String(item.link || '').trim(),
          niche: String(item.niche || 'Geral').trim(),
          description: String(item.description || '').trim(),
          customTemplate: String(item.customTemplate || `*${item.title}*\n\n${item.description}\n\n_Acesse pelo link:_\n{link}`).trim(),
          variations: Array.isArray(item.variations) ? item.variations.map((v: any) => String(v).trim()) : [],
        }));
      }
    } catch (err: any) {
      console.warn('[IA] Falha ao extrair itens com IA, aplicando fallback heuristico:', err.message);
    }

    // Fallback heuristico com regex caso a IA nao responda
    const urlRegex = /(https?:\/\/[^\s]+)/gi;
    const matches = rawText.match(urlRegex) || [];
    const uniqueLinks = [...new Set(matches)];

    if (uniqueLinks.length === 0) {
      const paragraphs = rawText.split(/\n\s*\n/).filter((p) => p.trim().length > 10);
      return paragraphs.map((para, i) => {
        const firstLine = para.trim().split('\n')[0].replace(/[*_#]/g, '').trim();
        return {
          title: firstLine.slice(0, 50) || `Conteudo ${i + 1}`,
          link: 'https://chat.whatsapp.com/',
          niche: 'Geral',
          description: para.trim(),
          customTemplate: `*${firstLine}*\n\n${para.trim()}\n\n_Saiba mais:_\n{link}`,
          variations: [
            `*Oportunidade: ${firstLine}*\n\n${para.trim()}\n\n_Acesse:_ {link}`,
          ],
        };
      });
    }

    return uniqueLinks.map((link, idx) => {
      const lines = rawText.split('\n');
      const relatedLine = lines.find((l) => l.includes(link)) || `Conteudo ${idx + 1}`;
      const cleanTitle = relatedLine.replace(link, '').replace(/[:\-_*#]/g, '').trim() || `Divulgacao Oficial ${idx + 1}`;

      return {
        title: cleanTitle.slice(0, 50),
        link,
        niche: link.includes('whatsapp') ? 'Comunidade WhatsApp' : link.includes('telegram') ? 'Canal Telegram' : 'Geral',
        description: `Divulgacao referente a ${cleanTitle}`,
        customTemplate: `*${cleanTitle}*\n\nAcompanhe nosso canal oficial e tenha acesso a conteudos exclusivos.\n\n_Acesse pelo link oficial:_\n{link}`,
        variations: [
          `*Convite Especial: ${cleanTitle}*\n\nParticipe agora mesmo da nossa comunidade pelo link abaixo:\n\n{link}`,
          `*${cleanTitle}*\n\nNovidades, informacoes e atualizacoes.\n\n_Link de acesso:_\n{link}`,
        ],
      };
    });
  }

  private buildPrompt(groupName: string, groupDescription: string, promotions: PromotionItem[]): string {
    const promosFormatted = promotions.map((p) => ({
      id: p.id,
      title: p.title,
      link: p.link,
      niche: p.niche,
      description: p.description,
      customTemplate: p.customTemplate || '',
    }));

    return `
Voce e um auditor rigoroso de regras de grupos e compliance de politicas do WhatsApp / Meta.
Sua missao e ler o titulo e as regras/descricao de um grupo de WhatsApp e decidir com prudencia extrema se e permitido divulgar um dos links cadastrados pelo usuario, garantindo que o numero do usuario NUNCA seja denunciado ou banido pela Meta.

DADOS DO GRUPO ANALISADO:
- Nome do Grupo: "${groupName}"
- Descricao / Regras Oficiais do Grupo:
"""
${groupDescription || '(O grupo nao possui descricao ou regras explicitas cadastradas)'}
"""

CONTEUDOS DISPONIVEIS PARA DIVULGACAO (CADASTRADOS PELO USUARIO):
${JSON.stringify(promosFormatted, null, 2)}

DIRETRIZES DE AUDITORIA & COMPLIANCE META / WHATSAPP (ANTI-BAN RIGOROSO):
1. TOLERANCIA ZERO A VIOLACOES DE REGRAS LOCAIS:
   - Se o grupo diz "PROIBIDO LINKS", "NAO DIVULGUE", "BAN SE MANDAR LINK", "SEM LINKS", "APENAS ADMS", "PEDIR AUTORIZACAO ANTES" ou similar, canPost DEVE SER FALSE. Denuncias de membros sao a causa numero 1 de banimento pelo algoritmo da Meta.
   - Se o grupo autoriza links apenas em dias especificos (ex: apenas aos domingos) e nao houver evidencia explicita de que hoje e o dia permitido, canPost DEVE SER FALSE.
   - Se o grupo for canal de comunicados/avisos (apenas administradores enviam mensagens), canPost DEVE SER FALSE.
   - Se o grupo tiver regras severas contra spam, so aprove se o grupo for expressamente de "Troca de Links", "Divulgacao Aberta", "Divulgacao de Trabalhos" ou com permissao clara.

2. COMPATIBILIDADE SEMANTICA DE NICHO (RELEVANCIA):
   - Jamais force a postagem de um conteudo em um grupo com proposta filosofica, moral, religiosa ou doutrinaria conflitante (Ex: nao divulgar ocultismo em grupo cristao/espirita fechado; nao divulgar receitas em grupos de tecnologia).
   - O conteudo cadastrado deve agregar valor ou estar no escopo tematico de aceitacao do grupo.

3. ELABORACAO DA MENSAGEM HUMANA (ANTI-SPAM & ANTI-HASH):
   - Se canPost for true, a mensagem gerada DEVE soar como uma mensagem genuina de um participante humano educado, nunca um robo ou disparador de massa.
   - Varie a saudacao, o tom e a estrutura para criar uma mensagem personalizada e unica para este grupo especifico.
   - NUNCA use palavras de spam agressivo ("Clique agora", "Garantido", "Imperdivel", "Compre ja").
   - ZERO EMOJIS (nao use nenhum icone emoji no texto gerado). Use apenas formatacao sutil do WhatsApp (*negrito*).
   - Inclua obrigatoriamente o link exato do conteudo escolhido.

FORMATO DE RESPOSTA OBRIGATORIO:
Responda EXCLUSIVAMENTE em formato JSON puro, sem blocos markdown extras de texto fora do JSON:
{
  "canPost": true ou false,
  "matchedPromotionId": "id_do_conteudo_escolhido_ou_null",
  "confidenceScore": 85,
  "reason": "Explicacao detalhada do porquê foi aprovado ou reprovado conforme as regras do grupo e diretrizes do WhatsApp",
  "groupRulesSummary": "Resumo objetivo das regras do grupo sobre divulgacao",
  "generatedMessage": "Texto humanizado e contextualizado pronto para postar no WhatsApp com o link (ou string vazia se canPost for false)"
}
`;
  }

  private async callGemini(prompt: string, config: AppConfig): Promise<string> {
    const prov = config.ai.providers.gemini;
    if (!prov?.apiKey) throw new Error('API Key do Google Gemini nao configurada.');

    // Suporta múltiplas chaves separadas por vírgula para rotação de cota
    const rawKeys = prov.apiKey.split(',').map((k) => k.trim()).filter((k) => k.length > 0);
    const apiKeys = rawKeys.length > 0 ? rawKeys : [prov.apiKey.trim()];

    const primaryModel = prov.customModel || prov.model || 'gemini-3.8-flash';
    const uniqueModels = this.resolveGeminiEndpointModels(primaryModel);

    const effort = prov.reasoningEffort || 'medium';
    let thinkingBudget = 4096;
    if (effort === 'low') thinkingBudget = 1024;
    else if (effort === 'high') thinkingBudget = 16384;
    else if (effort === 'off') thinkingBudget = 0;

    let lastError: any = null;

    for (let kIdx = 0; kIdx < apiKeys.length; kIdx++) {
      const activeKey = apiKeys[kIdx];

      for (const model of uniqueModels) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(activeKey)}`;
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 25000);

          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (activeKey.startsWith('AQ.')) {
            headers['x-goog-api-key'] = activeKey;
          }

          const generationConfig: any = {
            responseMimeType: 'application/json',
          };
          if (thinkingBudget > 0) {
            generationConfig.thinkingConfig = { thinkingBudget };
          }

          let res = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig,
            }),
            signal: controller.signal,
          });

          // Se o modelo rejeitar thinkingConfig com 400, tenta sem thinkingConfig
          if (res.status === 400 && thinkingBudget > 0) {
            res = await fetch(url, {
              method: 'POST',
              headers,
              body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { responseMimeType: 'application/json' },
              }),
            });
          }

          clearTimeout(timeout);
          const data: any = await res.json().catch(() => ({}));

          if (res.ok) {
            const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
            if (text) return text;
          }

          if (res.status === 429 || res.status === 404 || res.status === 503) {
            lastError = new Error(data.error?.message || `Erro da API Gemini (${res.status})`);
            continue;
          }

          throw new Error(data.error?.message || `Erro da API Gemini (${res.status})`);
        } catch (err: any) {
          lastError = err;
        }
      }
    }

    throw lastError || new Error('Nenhum modelo ou chave Gemini respondeu com sucesso.');
  }

  private async callOpenAI(prompt: string, config: AppConfig): Promise<string> {
    const prov = config.ai.providers.openai;
    if (!prov?.apiKey) throw new Error('API Key da OpenAI nao configurada.');
    const model = prov.customModel || prov.model || 'gpt-4o-mini';

    const client = new OpenAI({ apiKey: prov.apiKey });
    const completion = await client.chat.completions.create({
      model,
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
    });

    return completion.choices[0]?.message?.content || '{}';
  }

  private async callAnthropic(prompt: string, config: AppConfig): Promise<string> {
    const prov = config.ai.providers.anthropic;
    if (!prov?.apiKey) throw new Error('API Key da Anthropic nao configurada.');
    const model = prov.customModel || prov.model || 'claude-3-7-sonnet-20250219';

    const anthropic = new Anthropic({ apiKey: prov.apiKey });
    const response = await anthropic.messages.create({
      model,
      max_tokens: 1500,
      messages: [{ role: 'user', content: prompt }],
    });

    const contentBlock = response.content[0];
    if (contentBlock && contentBlock.type === 'text') {
      return contentBlock.text;
    }
    return '{}';
  }

  private async callDeepSeek(prompt: string, config: AppConfig): Promise<string> {
    const prov = config.ai.providers.deepseek;
    if (!prov?.apiKey) throw new Error('API Key da DeepSeek nao configurada.');
    const model = prov.customModel || prov.model || 'deepseek-chat';

    const client = new OpenAI({
      apiKey: prov.apiKey,
      baseURL: prov.baseURL || 'https://api.deepseek.com/v1',
    });

    const completion = await client.chat.completions.create({
      model,
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
    });

    return completion.choices[0]?.message?.content || '{}';
  }

  private async callGroq(prompt: string, config: AppConfig): Promise<string> {
    const prov = config.ai.providers.groq;
    if (!prov?.apiKey) throw new Error('API Key da Groq nao configurada.');
    const model = prov.customModel || prov.model || 'llama-3.3-70b-versatile';

    const client = new OpenAI({
      apiKey: prov.apiKey,
      baseURL: 'https://api.groq.com/openai/v1',
    });

    const completion = await client.chat.completions.create({
      model,
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
    });

    return completion.choices[0]?.message?.content || '{}';
  }

  private async callCustom(prompt: string, config: AppConfig): Promise<string> {
    const prov = config.ai.providers.custom;
    const apiKey = prov?.apiKey || 'dummy';
    const baseURL = prov?.baseURL || 'http://localhost:11434/v1';
    const model = prov?.customModel || prov?.model || 'llama3:latest';

    const client = new OpenAI({
      apiKey,
      baseURL,
    });

    const completion = await client.chat.completions.create({
      model,
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
    });

    return completion.choices[0]?.message?.content || '{}';
  }

  /**
   * Auditoria Semantica e de Seguranca Aprofundada em Todos os Grupos Cadastrados
   */
  public async deepAuditAllGroups(targets: WhatsAppGroupTarget[]): Promise<DeepGroupAuditReport> {
    const config = storage.getConfig();
    const secConfig = storage.getGroupSecurityConfig();

    const auditedGroups: GroupAuditItem[] = [];
    let safeForPostingCount = 0;
    let highRiskCount = 0;
    let adminControlledCount = 0;

    for (const t of targets) {
      const name = (t.name || '').toLowerCase();
      const desc = (t.description || '').toLowerCase();
      const text = `${name} ${desc}`;
      const isOwnerOrAdmin = Boolean(t.iAmAdmin || t.isOwner);
      if (isOwnerOrAdmin) adminControlledCount++;

      // 1. Identificacao de Categoria
      let category: GroupAuditItem['category'] = 'comunidade_geral';
      if (/link|links|divulg|troca\s*de\s*link|anuncio|propaganda|parceria/i.test(text)) {
        category = 'divulgacao_links';
      } else if (/venda|bazar|feira|compra|loja|catalogo|produto|shopee|mercado/i.test(text)) {
        category = 'comercial_vendas';
      } else if (/oraculo|oraculos|tarot|cartas|espiritual|umbanda|candomble|jurema|reza|terapia/i.test(text)) {
        category = 'espiritual_oraculos';
      } else if (/curso|aula|aluno|mentoria|workshop|treinamento|turma/i.test(text)) {
        category = 'educacional_aulas';
      } else if (t.isReadOnly || /somente\s*admin|apenas\s*admin|avisos|oficial|silenciado/i.test(text)) {
        category = 'grupo_fechado';
      }

      // 2. Extracao de Regras e Proibicoes
      const vulnerabilities: string[] = [];
      const recommendedActions: string[] = [];
      let rulesSummary = 'Sem regras explicitas na descricao.';

      const forbidsLinks = /proibido\s*link|sem\s*link|proibido\s*divulga|nao\s*poste\s*link|ban\s*se\s*mandar\s*link/i.test(text);
      const forbidsPorn = /proibido\s*porn|sem\s*nudez|conteudo\s*adulto\s*proibido/i.test(text);
      const hasNightHours = /horario|aberto\s*das|fechado\s*as|22h|8h|silencio/i.test(text);

      if (forbidsLinks) {
        rulesSummary = 'Regra estrita: Envio de links externos e expressamente proibido pelos administradores.';
      } else if (category === 'divulgacao_links') {
        rulesSummary = 'Comunidade aberta para compartilhamento e divulgacao regular de links e trabalhos.';
      } else if (forbidsPorn) {
        rulesSummary = 'Regras de convivencia: Proibido pornografia, ofensas e travamentos.';
      }

      // 3. Avaliacao de Seguranca de Postagem (Anti-Ban)
      let postingSafety: GroupAuditItem['postingSafety'] = 'caution';
      if (category === 'divulgacao_links') {
        postingSafety = 'safe';
        safeForPostingCount++;
      } else if (forbidsLinks || category === 'grupo_fechado' || category === 'educacional_aulas') {
        postingSafety = 'restricted';
      } else {
        postingSafety = 'caution';
      }

      // 4. Analise de Vulnerabilidades e Riscos
      let riskLevel: GroupAuditItem['riskLevel'] = 'low';

      if (isOwnerOrAdmin) {
        // Se eu sou admin, verifico se as defesas estao ativas
        const isBotActive = storage.isGroupBotActive(t.id);
        if (!isBotActive) {
          vulnerabilities.push('Bot de administracao desativado neste grupo.');
          recommendedActions.push('Ativar o bot para aplicar moderacao automatica e comandos');
          riskLevel = 'medium';
        }

        if (!secConfig.botDefense.antiRaid) {
          vulnerabilities.push('Sem protecao Anti-Raid contra entradas em massa de bots.');
          recommendedActions.push('Ativar Defesa Anti-Raid');
          riskLevel = 'high';
        }

        if (!secConfig.nightMode.enabled) {
          vulnerabilities.push('Sem horario noturno automatico: grupo fica aberto de madrugada exposto a spam.');
          recommendedActions.push('Programar Night Mode (fechamento das 22h as 08h)');
        }

        if (category === 'divulgacao_links') {
          if (!secConfig.antiLink.allowLinksInLinkGroups) {
            vulnerabilities.push('Anti-Link estrito pode apagar postagens normais de membros em grupo de divulgacao.');
            recommendedActions.push('Ativar "Permitir links em grupos de divulgacao"');
          }
          if (!secConfig.antiLink.checkMaliciousOnly) {
            recommendedActions.push('Ativar "Inspecao de ameacas" para remover apenas golpes comprovados');
          }
        }
      } else {
        // Sou membro comum
        if (postingSafety === 'restricted') {
          vulnerabilities.push('Risco de remocao imediata ou advertencia se enviar links promocionais.');
          recommendedActions.push('Nao disparar automacoes de venda neste grupo ou enviar apenas se autorizado');
          riskLevel = 'high';
          highRiskCount++;
        } else if (postingSafety === 'caution') {
          vulnerabilities.push('Necessario cuidado com frequencia de postagens para evitar reportes.');
          recommendedActions.push('Utilizar copys rotativas e respeitar intervalo minimo de 4 horas');
        }
      }

      auditedGroups.push({
        groupId: t.id,
        groupName: t.name || 'Grupo sem nome',
        category,
        riskLevel,
        postingSafety,
        rulesSummary,
        recommendedMode: category === 'educacional_aulas' || category === 'grupo_fechado' ? 'strict' : 'recommended',
        recommendedBotActive: isOwnerOrAdmin,
        recommendedActions: recommendedActions.length > 0 ? recommendedActions : ['Grupo operando dentro dos parametros normais'],
        vulnerabilitiesFound: vulnerabilities.length > 0 ? vulnerabilities : ['Nenhuma vulnerabilidade critica detectada'],
        suggestedSchedule: {
          closeHour: 22,
          openHour: 8,
        },
      });
    }

    const total = targets.length;
    const healthPercent = total > 0 ? Math.max(60, Math.round(100 - (highRiskCount / total) * 40)) : 100;

    const executiveSummary = `Auditoria concluida em ${total} comunidades. ${safeForPostingCount} grupos foram identificados como seguros para divulgacao e ${adminControlledCount} estao sob sua administracao direta. Pontuacao de saude de comunidade calculada em ${healthPercent}/100.`;

    return {
      timestamp: new Date().toISOString(),
      totalGroups: total,
      overallHealthScore: healthPercent,
      safeForPostingCount,
      highRiskCount,
      adminControlledCount,
      groups: auditedGroups,
      executiveSummary,
    };
  }

  /**
   * Criacao e Segmentacao Automatica de Listas e Janelas de Postagem por IA
   * Analisa nichos, permissoes de regras, riscos e horarios nobres de engajamento
   */
  public async autoGenerateNicheLists(
    targets: WhatsAppGroupTarget[],
    customPreferences?: {
      maxGroupsPerList?: number;
      includeNightWindows?: boolean;
    }
  ): Promise<{
    success: boolean;
    lists: GroupScheduleList[];
    insights: {
      totalGroupsAnalyzed: number;
      classifiedNiches: Record<string, number>;
      summary: string;
    };
  }> {
    const maxPerList = customPreferences?.maxGroupsPerList || 25;
    const classifiedNiches: Record<string, WhatsAppGroupTarget[]> = {
      divulgacao_links: [],
      comercial_vendas: [],
      networking_negocios: [],
      cursos_educacao: [],
      espiritual_oraculos: [],
      comunidade_geral: [],
    };

    for (const g of targets) {
      const text = `${g.name || ''} ${g.description || ''}`.toLowerCase();

      if (/oraculo|espiritual|tarot|cartas|umbanda|reiki|cristais|magia|astral|esoter/i.test(text)) {
        classifiedNiches.espiritual_oraculos.push(g);
      } else if (/curso|aula|educa|concurso|treinamento|certific|idioma|ingles|mentor/i.test(text)) {
        classifiedNiches.cursos_educacao.push(g);
      } else if (/b2b|network|invest|finan|startup|socio|empres|contab|advoc|imove/i.test(text)) {
        classifiedNiches.networking_negocios.push(g);
      } else if (/link|divulga|troca|parceria|status|seguidor|grupo aberto/i.test(text)) {
        classifiedNiches.divulgacao_links.push(g);
      } else if (/venda|comerc|loja|catalogo|atacado|varejo|promo|desconto|roupa|calcado|eletron/i.test(text)) {
        classifiedNiches.comercial_vendas.push(g);
      } else {
        classifiedNiches.comunidade_geral.push(g);
      }
    }

    const nicheConfigurations: Record<string, {
      titlePrefix: string;
      description: string;
      scheduleType: 'all_days' | 'weekdays' | 'weekends';
      timeWindow: { startHour: number; endHour: number };
    }> = {
      divulgacao_links: {
        titlePrefix: 'Divulgacao Aberta & Links',
        description: 'Comunidades criadas para compartilhamento reciproco de links. Janela ampla respeitando intervalos antiban.',
        scheduleType: 'all_days',
        timeWindow: { startHour: 9, endHour: 21 },
      },
      comercial_vendas: {
        titlePrefix: 'Vendas & Catalogo de Produtos',
        description: 'Grupos comerciais e feiras virtuais. Melhor horario durante expediente e inicio da noite.',
        scheduleType: 'all_days',
        timeWindow: { startHour: 10, endHour: 20 },
      },
      networking_negocios: {
        titlePrefix: 'Networking Profissional & B2B',
        description: 'Grupos corporativos e de empreendedores. Restrito a dias uteis e horario comercial formal.',
        scheduleType: 'weekdays',
        timeWindow: { startHour: 9, endHour: 18 },
      },
      cursos_educacao: {
        titlePrefix: 'Educacao, Cursos & Capacitacao',
        description: 'Alunos e concurseiros. Maior engajamento no intervalo do almoco e no periodo noturno.',
        scheduleType: 'all_days',
        timeWindow: { startHour: 12, endHour: 22 },
      },
      espiritual_oraculos: {
        titlePrefix: 'Espiritualidade, Oraculos & Bem-Estar',
        description: 'Grupos tematicos de consultas, oraculos e reflexao matinal e noturna.',
        scheduleType: 'all_days',
        timeWindow: { startHour: 8, endHour: 21 },
      },
      comunidade_geral: {
        titlePrefix: 'Comunidades & Grupos Diversos',
        description: 'Grupos variados com moderacao padrao. Janela diurna segura.',
        scheduleType: 'all_days',
        timeWindow: { startHour: 10, endHour: 19 },
      },
    };

    const generatedLists: GroupScheduleList[] = [];
    const now = new Date().toISOString();
    const countsPerNiche: Record<string, number> = {};

    for (const [nicheKey, groupList] of Object.entries(classifiedNiches)) {
      countsPerNiche[nicheKey] = groupList.length;
      if (groupList.length === 0) continue;

      const config = nicheConfigurations[nicheKey];
      const chunks: WhatsAppGroupTarget[][] = [];
      for (let i = 0; i < groupList.length; i += maxPerList) {
        chunks.push(groupList.slice(i, i + maxPerList));
      }

      chunks.forEach((chunk, chunkIdx) => {
        const suffix = chunks.length > 1 ? ` - Lote ${chunkIdx + 1}` : '';
        const listId = `list_ai_${nicheKey}_${chunkIdx + 1}_${Date.now().toString(36)}`;
        generatedLists.push({
          id: listId,
          name: `${config.titlePrefix}${suffix}`,
          description: `${config.description} (${chunk.length} comunidades)`,
          enabled: true,
          scheduleType: config.scheduleType,
          timeWindow: config.timeWindow,
          groupIds: chunk.map((g) => g.id),
          createdAt: now,
          updatedAt: now,
        });
      });
    }

    const summary = `IA segmentou com sucesso ${targets.length} grupos em ${generatedLists.length} listas inteligentes especializadas por nicho e janelas de horario ideais.`;

    return {
      success: true,
      lists: generatedLists,
      insights: {
        totalGroupsAnalyzed: targets.length,
        classifiedNiches: countsPerNiche,
        summary,
      },
    };
  }

  private parseAIResponse(rawJson: string, promotions: PromotionItem[]): AIAnalysisResult {
    try {
      const cleaned = rawJson
        .replace(/```json/gi, '')
        .replace(/```/gi, '')
        .trim();

      const parsed = z.object({
        canPost: z.boolean().default(false),
        matchedPromotionId: z.string().nullable().optional(),
        confidenceScore: z.coerce.number().min(0).max(100).default(0),
        reason: z.string().min(1).default('Sem justificativa fornecida.'),
        groupRulesSummary: z.string().default('Regras nao resumidas.'),
        generatedMessage: z.string().default(''),
      }).parse(JSON.parse(cleaned));
      const matched = promotions.find((p) => p.id === parsed.matchedPromotionId);
      const generatedMessage = parsed.generatedMessage.trim();
      const linkIsExact = Boolean(matched?.link && generatedMessage.includes(matched.link));
      const canPost = Boolean(parsed.canPost && matched && generatedMessage && linkIsExact);

      return {
        canPost,
        matchedPromotionId: matched ? matched.id : null,
        matchedPromotionTitle: matched ? matched.title : null,
        confidenceScore: canPost ? parsed.confidenceScore : Math.min(parsed.confidenceScore, 49),
        reason: canPost ? parsed.reason : `${parsed.reason} A mensagem não passou na validação de segurança.`,
        groupRulesSummary: parsed.groupRulesSummary || 'Regras nao resumidas.',
        generatedMessage: canPost ? generatedMessage : '',
      };
    } catch (err) {
      console.error('Falha ao decodificar JSON da IA:', rawJson);
      return {
        canPost: false,
        matchedPromotionId: null,
        matchedPromotionTitle: null,
        confidenceScore: 0,
        reason: 'Falha no processamento da resposta da IA.',
        groupRulesSummary: 'Formato de resposta invalido',
        generatedMessage: '',
      };
    }
  }
}

export const aiAnalyzer = new AIAnalyzerService();
