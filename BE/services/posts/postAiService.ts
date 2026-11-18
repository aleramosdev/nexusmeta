import { query } from '../../../BD/connection.js';
import type {
  PostAiAnalysis,
  PostAiMode,
  PostContentType,
  PostLinkItem,
  PostTone,
} from '../../types/index.js';
import { aiRouterService } from '../ai/aiRouterService.js';
import { aiUsageService } from '../ai/aiUsageService.js';
import { mergeGroupConfig, persistGroupInviteLink } from '../whatsapp/groupHelper.js';
import { sessionManager } from '../whatsapp/sessionManager.js';
import { postMediaService } from './postMediaService.js';

const URL_REGEX = /https?:\/\/[^\s<>()]+/gi;
const SHORTENER_DOMAINS = new Set(['bit.ly', 'tinyurl.com', 't.co', 'encurtador.com.br', 'is.gd', 'cutt.ly', 'shorturl.at']);

export const POST_TONE_LABELS: Record<PostTone, string> = {
  vendas: 'Vendas & Conversão',
  urgencia: 'Oferta Relâmpago & Urgência',
  informativo: 'Informativo & Claro',
  animador: 'Animador & Engajado',
  executivo: 'Sério & Executivo',
  educativo: 'Educativo & Valor',
  descontraido: 'Descontraído & Natural',
};

export interface PostTemplatePreset {
  id: string;
  name: string;
  category: string;
  contentType: PostContentType;
  description: string;
  title: string;
  textBody: string;
  links: PostLinkItem[];
  pollOptions?: string[];
  aiMode: 'inherit' | PostAiMode;
  mentionModeOverride?: 'inherit' | 'none' | 'admins' | 'all_silent';
  autoDeleteAfterMinutesOverride?: number | null;
  spintaxEnabled: boolean;
}

export const POST_TEMPLATES_CATALOG: PostTemplatePreset[] = [
  {
    id: 'tpl-oferta-utm',
    name: 'Oferta Relâmpago + Link + Spintax',
    category: 'vendas',
    contentType: 'link',
    description: 'Variação Spintax automática zero-tokens e rastreamento UTM por grupo.',
    title: 'Oferta Relâmpago do Dia',
    textBody:
      '{Bom dia|Olá pessoal|Passando rápido por aqui} do *{grupo}*!\n\nLiberamos uma condição especial para hoje ({data}) — já somos *{total_membros}* membros na comunidade.\n\n*Confira os detalhes abaixo:*',
    links: [{ url: 'https://seusite.com/oferta', label: 'Acessar Oferta', appendUtm: true }],
    aiMode: 'copilot_rewrite',
    spintaxEnabled: true,
  },
  {
    id: 'tpl-puro-imagem',
    name: 'Banner / Só Imagem (Modo Puro)',
    category: 'midia',
    contentType: 'image',
    description: 'Envia somente a imagem/flyer (ou carrossel de fotos) sem alteração da IA.',
    title: 'Banner Visual Direto',
    textBody: '',
    links: [],
    aiMode: 'none',
    spintaxEnabled: false,
  },
  {
    id: 'tpl-aviso-silencioso',
    name: 'Comunicado Oficial (Menção Silenciosa)',
    category: 'avisos',
    contentType: 'text',
    description: 'Notifica todos os membros discretamente via array de menções sem poluir o texto.',
    title: 'Aviso Importante da Administração',
    textBody:
      '*{saudacao}, pessoal do {grupo}!*\n\nPassando um comunicado importante de {mes_atual} para alinhamento geral da comunidade:\n\n• Leia as orientações fixadas\n• Dúvidas? Marque a moderação no chat',
    links: [],
    aiMode: 'audit_only',
    mentionModeOverride: 'all_silent',
    spintaxEnabled: true,
  },
  {
    id: 'tpl-cupom-ttl',
    name: 'Cupom Auto-Destrutivo (Expira em 2h)',
    category: 'urgencia',
    contentType: 'link',
    description: 'Posta o cupom e apaga automaticamente do grupo após 120 minutos para manter exclusividade.',
    title: 'Cupom Relâmpago 2 Horas',
    textBody:
      '*{saudacao}, {grupo}!* Cupom relâmpago válido pelas próximas 2 horas (depois esta mensagem será apagada automaticamente):\n\nUse o código *VIPHOJE* no link abaixo:',
    links: [{ url: 'https://seusite.com/cupom', label: 'Usar Cupom', appendUtm: true }],
    aiMode: 'none',
    autoDeleteAfterMinutesOverride: 120,
    spintaxEnabled: true,
  },
  {
    id: 'tpl-enquete',
    name: 'Enquete de Engajamento Semanal',
    category: 'engajamento',
    contentType: 'poll',
    description: 'Enquete nativa do WhatsApp para aquecer o grupo e medir interesse.',
    title: 'Qual tema vocês querem esta semana?',
    textBody: 'Qual conteúdo ou oferta você quer receber primeiro aqui no {grupo}?',
    links: [],
    pollOptions: ['Ofertas com maior desconto', 'Tutoriais passo a passo', 'Live tira-dúvidas', 'Cupons exclusivos'],
    aiMode: 'none',
    spintaxEnabled: false,
  },
  {
    id: 'tpl-catalogo-pdf',
    name: 'Catálogo PDF / Material Rico',
    category: 'conteudo',
    contentType: 'document',
    description: 'Entrega documento PDF com legenda estruturada e análise anti-spam.',
    title: 'Catálogo Atualizado',
    textBody: '{Olha só|Acaba de sair} o catálogo atualizado para o *{grupo}* ({mes_atual})! Baixe o PDF anexo.',
    links: [],
    aiMode: 'audit_only',
    spintaxEnabled: true,
  },
];

export function resolveSpintaxZeroTokens(input: string, enabled = true): string {
  if (!enabled || !input) return String(input || '');
  let result = String(input);
  // Só expande blocos {...|...} contendo separador "|", preservando variáveis {grupo}, {saudacao}, etc.
  for (let pass = 0; pass < 4; pass++) {
    const next = result.replace(/\{([^{}]*\|[^{}]*)\}/g, (_m, inner: string) => {
      const choices = inner.split('|').map((c) => c.trim()).filter(Boolean);
      if (!choices.length) return '';
      return choices[Math.floor(Math.random() * choices.length)];
    });
    if (next === result) break;
    result = next;
  }
  return result;
}

function safeExtractUrls(text: string, extraLinks: PostLinkItem[] = []): string[] {
  const found = new Set<string>();
  const matches = String(text || '').match(URL_REGEX) || [];
  for (const m of matches) found.add(m.replace(/[.,;!?)]+$/, ''));
  for (const l of extraLinks) {
    if (l?.url?.trim()) found.add(l.url.trim());
  }
  return Array.from(found);
}

function appendUtmToUrl(rawUrl: string, campaignName: string, groupName: string): string {
  try {
    const u = new URL(rawUrl);
    if (!u.searchParams.has('utm_source')) u.searchParams.set('utm_source', 'whatsapp');
    if (!u.searchParams.has('utm_medium')) u.searchParams.set('utm_medium', 'grupo');
    if (!u.searchParams.has('utm_campaign')) {
      u.searchParams.set('utm_campaign', slugify(campaignName).slice(0, 48) || 'lista_postagem');
    }
    if (!u.searchParams.has('utm_content')) {
      u.searchParams.set('utm_content', slugify(groupName).slice(0, 48) || 'grupo');
    }
    return u.toString();
  } catch {
    return rawUrl;
  }
}

function slugify(val: string): string {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function getZoneDisplayParts(timezone = 'America/Sao_Paulo'): {
  dateStr: string;
  timeStr: string;
  weekdayPt: string;
  greetingPt: string;
} {
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('pt-BR', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'long',
      hour12: false,
    }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
    const hour = Number(get('hour') === '24' ? '0' : get('hour') || '12');
    const greetingPt = hour >= 5 && hour < 12 ? 'Bom dia' : hour >= 12 && hour < 18 ? 'Boa tarde' : 'Boa noite';
    return {
      dateStr: `${get('day')}/${get('month')}/${get('year')}`,
      timeStr: `${String(hour).padStart(2, '0')}:${get('minute').padStart(2, '0')}`,
      weekdayPt: get('weekday') || 'hoje',
      greetingPt,
    };
  } catch {
    const d = new Date();
    const hour = d.getHours();
    return {
      dateStr: d.toLocaleDateString('pt-BR'),
      timeStr: d.toTimeString().slice(0, 5),
      weekdayPt: 'hoje',
      greetingPt: hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite',
    };
  }
}

function parseAiJson(raw: string): Record<string, any> | null {
  try {
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    return JSON.parse(cleaned);
  } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      return JSON.parse(m[0]);
    } catch {
      return null;
    }
  }
}

class PostAiService {
  private async inspectTargetGroupRules(
    tenantId: string,
    targetGroupJids: string[],
    detectedUrls: string[]
  ): Promise<{
    warnings: string[];
    estimatedReachMembers: number;
    targetGroupsCount: number;
    targetEngagementNote: string | null;
  }> {
    if (!targetGroupJids.length) {
      return {
        warnings: [],
        estimatedReachMembers: 0,
        targetGroupsCount: 0,
        targetEngagementNote: null,
      };
    }
    const placeholders = targetGroupJids.map(() => '?').join(',');
    const rows = await query<any>(
      `SELECT name, bot_is_admin, participants_count, config_json FROM whatsapp_groups WHERE tenant_id = ? AND group_jid IN (${placeholders})`,
      [tenantId, ...targetGroupJids]
    ).catch(() => []);

    const recentMsgs = await query<any>(
      `SELECT COUNT(*) AS msg_cnt FROM group_recent_messages
       WHERE tenant_id = ? AND group_jid IN (${placeholders}) AND created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)`,
      [tenantId, ...targetGroupJids]
    ).catch(() => [{ msg_cnt: 0 }]);

    const estimatedReachMembers = rows.reduce((acc: number, r: any) => acc + Number(r.participants_count || 0), 0);
    const targetGroupsCount = rows.length || targetGroupJids.length;
    const recentCnt = Number(recentMsgs[0]?.msg_cnt || 0);
    const targetEngagementNote =
      targetGroupsCount > 0
        ? `Alcance estimado: ${estimatedReachMembers} membro(s) em ${targetGroupsCount} grupo(s) (${recentCnt} msgs nas últimas 24h).`
        : null;

    const warnings: string[] = [];
    for (const urlStr of detectedUrls) {
      try {
        const host = new URL(urlStr).hostname.toLowerCase();
        if (SHORTENER_DOMAINS.has(host)) {
          warnings.push(`Link encurtado (${host}) pode aumentar bloqueios em filtros anti-spam do WhatsApp.`);
        }
      } catch {
        warnings.push(`Link aparentemente malformado: ${urlStr}`);
      }
    }

    const hasWaInvite = detectedUrls.some((u) => /chat\.whatsapp\.com|wa\.me/i.test(u));
    let restrictedGroupsCount = 0;
    let nonAdminRestricted = 0;
    for (const r of rows) {
      let cfgRaw: any = {};
      try {
        cfgRaw = JSON.parse(r.config_json || '{}');
      } catch {}
      const cfg = mergeGroupConfig(cfgRaw);
      if (detectedUrls.length > 0 && (cfg.antiLinkMode === 'block_all' || (cfg.antiLinkMode === 'whatsapp_groups_only' && hasWaInvite))) {
        restrictedGroupsCount++;
        if (!r.bot_is_admin) nonAdminRestricted++;
      }
    }
    if (nonAdminRestricted > 0) {
      warnings.push(
        `${nonAdminRestricted} grupo(s) de destino têm Anti-Link ativo e o chip não está como Admin; verifique permissões antes de postar links.`
      );
    } else if (restrictedGroupsCount > 0) {
      warnings.push(
        `${restrictedGroupsCount} grupo(s) possuem Anti-Link ativo para membros (envios pelo chip admin/bot seguem normalmente).`
      );
    }

    return {
      warnings: Array.from(new Set(warnings)),
      estimatedReachMembers,
      targetGroupsCount,
      targetEngagementNote,
    };
  }

  public async analyzePostCandidate(params: {
    tenantId: string;
    title?: string;
    contentType: PostContentType;
    textBody?: string;
    links?: PostLinkItem[];
    mediaAssetId?: string | null;
    mediaUrl?: string | null;
    targetGroupJids?: string[];
    tone?: PostTone;
  }): Promise<PostAiAnalysis> {
    const textBody = String(params.textBody || '').trim();
    const links = Array.isArray(params.links) ? params.links : [];
    const detectedLinks = safeExtractUrls(textBody, links);
    const groupCtx = await this.inspectTargetGroupRules(
      params.tenantId,
      params.targetGroupJids || [],
      detectedLinks
    );
    const linkWarnings = groupCtx.warnings;

    const imagePart =
      params.contentType === 'image' || params.contentType === 'sticker' || params.mediaAssetId || params.mediaUrl
        ? await postMediaService.resolveImagePartForAi(params.tenantId, params.mediaAssetId, params.mediaUrl)
        : undefined;

    const hasVisual = Boolean(imagePart);
    const hasText = textBody.length > 0;

    try {
      const prompt = [
        `Analise esta postagem programada para grupos de WhatsApp sem alterar o original caso seja enviada em Modo Puro.`,
        `Título interno: ${params.title || 'Sem título'}`,
        `Formato: ${params.contentType}`,
        `Tom desejado: ${POST_TONE_LABELS[params.tone || 'vendas'] || params.tone || 'geral'}`,
        `Links configurados (${detectedLinks.length}): ${detectedLinks.join(', ') || 'nenhum'}`,
        `Texto/Legenda atual:\n${textBody || '(vazio — usuário pretende enviar mídia/link direto)'}`,
        hasVisual ? 'Uma imagem acompanha este post. Descreva brevemente o que aparece na imagem e avalie sua coerência com o texto/CTA.' : '',
        '',
        'Retorne EXCLUSIVAMENTE um JSON válido neste formato:',
        JSON.stringify({
          overallScore: 84,
          clarityScore: 88,
          engagementScore: 80,
          antiSpamScore: 85,
          imageSummary: hasVisual ? 'Descrição objetiva do banner/produto na imagem' : null,
          strengths: ['Ponto forte 1', 'Ponto forte 2'],
          warnings: ['Alerta opcional 1'],
          improvements: ['Sugestão prática 1', 'Sugestão prática 2'],
          bestPostingWindows: ['09:00 - 11:00', '19:00 - 21:00'],
          suggestedRewrite: 'Versão sugerida mantendo os links intactos e formatação WhatsApp (*negrito*)',
        }),
      ]
        .filter(Boolean)
        .join('\n');

      const aiRes = await aiRouterService.executeGeneration({
        tenantId: params.tenantId,
        prompt,
        systemInstruction:
          'Você é um especialista sênior em copywriting para WhatsApp, entregabilidade anti-ban e análise criativa de anúncios/comunidades. Responda em português do Brasil estritamente em JSON.',
        temperature: 0.25,
        maxOutputTokens: 900,
        requireJson: true,
        requireModality: hasVisual ? 'vision' : 'json',
        imagePart,
      });

      await aiUsageService.recordEvent({
        tenantId: params.tenantId,
        feature: 'postagem_ia',
        provider: aiRes.provider,
        routeId: aiRes.routeId,
        modelUsed: aiRes.modelUsed,
        keySource: aiRes.keySource,
        isFreeTier: aiRes.isFreeTier,
        promptChars: prompt.length,
        replyChars: aiRes.text.length,
      });

      const parsed = parseAiJson(aiRes.text);
      if (parsed) {
        const clamp = (v: any, d = 75) => Math.max(0, Math.min(100, Math.round(Number(v ?? d))));
        let suggestedRewrite = typeof parsed.suggestedRewrite === 'string' ? parsed.suggestedRewrite.trim() : null;
        if (suggestedRewrite && detectedLinks.length > 0) {
          for (const url of detectedLinks) {
            if (!suggestedRewrite.includes(url)) {
              suggestedRewrite = `${suggestedRewrite}\n\n${url}`;
            }
          }
        }
        return {
          overallScore: clamp(parsed.overallScore, 78),
          clarityScore: clamp(parsed.clarityScore, 80),
          engagementScore: clamp(parsed.engagementScore, 76),
          antiSpamScore: clamp(parsed.antiSpamScore, linkWarnings.length > 0 ? 68 : 85),
          generationMode: 'ai_router',
          modelUsed: aiRes.modelUsed,
          imageSummary: typeof parsed.imageSummary === 'string' ? parsed.imageSummary : null,
          estimatedReachMembers: groupCtx.estimatedReachMembers,
          targetGroupsCount: groupCtx.targetGroupsCount,
          targetEngagementNote: groupCtx.targetEngagementNote,
          detectedLinks,
          linkWarnings,
          strengths: Array.isArray(parsed.strengths) ? parsed.strengths.map(String).slice(0, 5) : [],
          warnings: [
            ...(Array.isArray(parsed.warnings) ? parsed.warnings.map(String).slice(0, 4) : []),
            ...linkWarnings,
          ].slice(0, 6),
          improvements: Array.isArray(parsed.improvements) ? parsed.improvements.map(String).slice(0, 5) : [],
          bestPostingWindows: Array.isArray(parsed.bestPostingWindows)
            ? parsed.bestPostingWindows.map(String).slice(0, 4)
            : ['09:00 - 11:30', '18:30 - 21:00'],
          suggestedRewrite,
          analyzedAt: new Date().toISOString(),
        };
      }
    } catch {
      // Fallback heurístico determinístico abaixo caso tenant não tenha chave de IA ativa
    }

    const clarityScore = hasText ? (textBody.length >= 25 && textBody.length <= 700 ? 84 : 68) : hasVisual ? 78 : 55;
    const engagementScore =
      (textBody.includes('?') || /\*[^*]+\*/.test(textBody) ? 80 : 66) +
      (detectedLinks.length > 0 ? 6 : 0) +
      (hasVisual ? 8 : 0);
    const antiSpamScore = Math.max(
      40,
      92 - linkWarnings.length * 14 - (textBody.length > 1200 ? 12 : 0) - ((textBody.match(/!/g)?.length || 0) > 5 ? 10 : 0)
    );
    const overallScore = Math.round((clarityScore + Math.min(100, engagementScore) + antiSpamScore) / 3);

    const strengths: string[] = [];
    if (hasVisual) strengths.push('Presença de mídia visual aumenta atenção e retenção no feed do grupo.');
    if (detectedLinks.length > 0) strengths.push(`${detectedLinks.length} link(s) identificado(s) e preservado(s) para conversão.`);
    if (hasText && /\*[^*]+\*/.test(textBody)) strengths.push('Uso de formatação *negrito* melhora escaneabilidade no WhatsApp.');
    if (!hasText && (hasVisual || detectedLinks.length > 0)) {
      strengths.push('Post direto (sem excesso de texto), ideal para envio limpo em Modo Puro.');
    }

    const improvements: string[] = [];
    if (hasText && textBody.length > 750) {
      improvements.push('Considere enxugar o texto abaixo de 650 caracteres para evitar truncamento "Ler mais".');
    }
    if (hasText && !textBody.includes('{') && params.contentType !== 'sticker') {
      improvements.push('Você pode usar variáveis como {saudacao} ou {grupo} para variar o início entre grupos.');
    }
    if (!hasVisual && params.contentType === 'text') {
      improvements.push('Adicionar uma imagem ou banner costuma elevar a leitura em grupos movimentados.');
    }

    return {
      overallScore,
      clarityScore,
      engagementScore: Math.min(100, engagementScore),
      antiSpamScore,
      generationMode: 'heuristic_fallback',
      modelUsed: null,
      imageSummary: hasVisual ? 'Imagem validada pronta para envio via Baileys.' : null,
      estimatedReachMembers: groupCtx.estimatedReachMembers,
      targetGroupsCount: groupCtx.targetGroupsCount,
      targetEngagementNote: groupCtx.targetEngagementNote,
      detectedLinks,
      linkWarnings,
      strengths: strengths.length > 0 ? strengths : ['Estrutura pronta para publicação nos grupos selecionados.'],
      warnings: linkWarnings,
      improvements,
      bestPostingWindows: ['09:00 - 11:30', '13:30 - 15:30', '19:00 - 21:00'],
      suggestedRewrite: null,
      analyzedAt: new Date().toISOString(),
    };
  }

  public async generatePostCopy(params: {
    tenantId: string;
    briefing: string;
    currentText?: string;
    links?: PostLinkItem[];
    tone?: PostTone;
    preserveLinks?: boolean;
    mediaAssetId?: string | null;
    mediaUrl?: string | null;
    generateVariantsCount?: number;
  }): Promise<{
    title: string;
    textBody: string;
    variants: string[];
    generationMode: 'ai_router' | 'heuristic_fallback';
    modelUsed: string | null;
  }> {
    const links = Array.isArray(params.links) ? params.links : [];
    const requiredUrls = safeExtractUrls(`${params.briefing || ''}\n${params.currentText || ''}`, links);
    const tone = params.tone || 'vendas';
    const variantsCount = Math.max(0, Math.min(4, Number(params.generateVariantsCount || 2)));

    const imagePart =
      params.mediaAssetId || params.mediaUrl
        ? await postMediaService.resolveImagePartForAi(params.tenantId, params.mediaAssetId, params.mediaUrl)
        : undefined;

    const ensureLinksPreserved = (txt: string): string => {
      if (params.preserveLinks === false || requiredUrls.length === 0) return txt.trim();
      let out = txt.trim();
      for (const l of links) {
        if (l.url && !out.includes(l.url)) {
          out = out ? `${out}\n\n${l.label ? `*${l.label}:* ` : ''}${l.url}` : `${l.label ? `*${l.label}:* ` : ''}${l.url}`;
        }
      }
      for (const u of requiredUrls) {
        if (!out.includes(u)) {
          out = out ? `${out}\n${u}` : u;
        }
      }
      return out.trim();
    };

    try {
      const prompt = [
        `Crie uma postagem persuasiva e natural para publicação automática em grupos do WhatsApp.`,
        `Tom de voz: ${POST_TONE_LABELS[tone] || tone}.`,
        `Briefing / objetivo do usuário: ${params.briefing || 'Divulgação em grupo de WhatsApp'}`,
        params.currentText?.trim() ? `Rascunho atual (melhorar mantendo a ideia): ${params.currentText.trim()}` : '',
        requiredUrls.length > 0
          ? `LINKS OBRIGATÓRIOS (MANTENHA TODOS 100% INTACTOS NO TEXTO FINAL):\n${links.map((l) => `- ${l.label ? `${l.label}: ` : ''}${l.url}`).join('\n') || requiredUrls.join('\n')}`
          : '',
        imagePart ? 'Analise a imagem anexada e utilize os detalhes reais dela (produto, oferta, data, benefício) na legenda!' : '',
        `Gere também ${variantsCount} variações alternativas curtas (para rotação anti-spam entre grupos) mantendo os mesmos links.`,
        'Regras WhatsApp: use *negrito* com asterisco único, parágrafos curtos, CTA claro e zero placeholders inventados.',
        '',
        'Retorne EXCLUSIVAMENTE JSON neste formato:',
        JSON.stringify({
          title: 'Título curto interno do post',
          textBody: 'Texto completo formatado para WhatsApp',
          variants: ['Variação alternativa 1', 'Variação alternativa 2'],
        }),
      ]
        .filter(Boolean)
        .join('\n');

      const aiRes = await aiRouterService.executeGeneration({
        tenantId: params.tenantId,
        prompt,
        systemInstruction:
          'Você é redator sênior de comunidades WhatsApp. Escreva copy natural em PT-BR com formatação nativa de WhatsApp (*negrito*, _itálico_). Nunca encurte ou altere URLs fornecidas.',
        temperature: 0.65,
        maxOutputTokens: 1100,
        requireJson: true,
        requireModality: imagePart ? 'vision' : 'json',
        imagePart,
      });

      await aiUsageService.recordEvent({
        tenantId: params.tenantId,
        feature: 'postagem_ia',
        provider: aiRes.provider,
        routeId: aiRes.routeId,
        modelUsed: aiRes.modelUsed,
        keySource: aiRes.keySource,
        isFreeTier: aiRes.isFreeTier,
        promptChars: prompt.length,
        replyChars: aiRes.text.length,
      });

      const parsed = parseAiJson(aiRes.text);
      if (parsed && typeof parsed.textBody === 'string' && parsed.textBody.trim()) {
        const mainText = ensureLinksPreserved(parsed.textBody);
        const rawVars = Array.isArray(parsed.variants) ? parsed.variants.map(String) : [];
        return {
          title: String(parsed.title || 'Post gerado por IA').slice(0, 150),
          textBody: mainText,
          variants: rawVars.map(ensureLinksPreserved).filter(Boolean),
          generationMode: 'ai_router',
          modelUsed: aiRes.modelUsed,
        };
      }
    } catch {
      // Fallback determinístico caso não haja chave IA ativa
    }

    const baseDraft = params.currentText?.trim() || params.briefing?.trim() || 'Confira esta novidade especial para o grupo!';
    const linkLines = links
      .filter((l) => l.url?.trim())
      .map((l) => `${l.label ? `*${l.label}:* ` : ''}${l.url.trim()}`)
      .join('\n');
    const fallbackBody = ensureLinksPreserved(
      `{saudacao}, pessoal do *{grupo}*!\n\n${baseDraft}${linkLines ? `\n\n${linkLines}` : ''}`
    );
    const var1 = ensureLinksPreserved(`Passando por aqui no *{grupo}* para compartilhar:\n\n${baseDraft}`);
    const var2 = ensureLinksPreserved(`Atualização especial para quem acompanha o *{grupo}*:\n\n${baseDraft}`);

    return {
      title: (params.briefing || 'Nova Postagem').slice(0, 80),
      textBody: fallbackBody,
      variants: [var1, var2].slice(0, variantsCount),
      generationMode: 'heuristic_fallback',
      modelUsed: null,
    };
  }

  public async renderContentForGroup(params: {
    tenantId: string;
    listName: string;
    timezone: string;
    groupName: string;
    communityName?: string | null;
    participantsCount?: number;
    groupInviteUrl?: string | null;
    rawText: string;
    links: PostLinkItem[];
    effectiveAiMode: PostAiMode;
    aiTone: PostTone;
    perGroupVariation: boolean;
    preserveLinks: boolean;
    spintaxEnabled?: boolean;
    briefing?: string | null;
    groupIndex: number;
  }): Promise<{ text: string; linksApplied: PostLinkItem[]; aiModelUsed: string | null }> {
    const { dateStr, timeStr, weekdayPt, greetingPt } = getZoneDisplayParts(params.timezone);
    const currentMonthPt = (() => {
      try {
        return new Intl.DateTimeFormat('pt-BR', { timeZone: params.timezone || 'America/Sao_Paulo', month: 'long' }).format(
          new Date()
        );
      } catch {
        return 'mês atual';
      }
    })();

    const processedLinks: PostLinkItem[] = (params.links || [])
      .filter((l) => l?.url?.trim())
      .map((l) => ({
        url: l.appendUtm ? appendUtmToUrl(l.url.trim(), params.listName, params.groupName) : l.url.trim(),
        label: l.label?.trim() || undefined,
        appendUtm: Boolean(l.appendUtm),
      }));

    const applyVarsAndLinks = (inputText: string): string => {
      const spun = resolveSpintaxZeroTokens(inputText, params.spintaxEnabled !== false);
      let out = String(spun || '')
        .replace(/\{grupo\}/gi, params.groupName)
        .replace(/\{comunidade\}/gi, params.communityName || params.groupName)
        .replace(/\{data\}/gi, dateStr)
        .replace(/\{hora\}/gi, timeStr)
        .replace(/\{dia_semana\}/gi, weekdayPt)
        .replace(/\{saudacao\}/gi, greetingPt)
        .replace(/\{total_membros\}/gi, String(params.participantsCount ?? 0))
        .replace(/\{link_grupo\}/gi, params.groupInviteUrl || '')
        .replace(/\{mes_atual\}/gi, currentMonthPt);

      for (const link of processedLinks) {
        const rawOrig = (params.links || []).find((orig) => orig.label === link.label || orig.url === link.url)?.url;
        if (rawOrig && link.url !== rawOrig && out.includes(rawOrig)) {
          out = out.split(rawOrig).join(link.url);
        }
        if (!out.includes(link.url)) {
          const line = link.label ? `*${link.label}:* ${link.url}` : link.url;
          out = out.trim() ? `${out.trim()}\n\n${line}` : line;
        }
      }
      return out.trim();
    };

    // Modo Puro ou Auditoria: nunca altera o texto nem gera variações criativas automáticas
    if (params.effectiveAiMode === 'none' || params.effectiveAiMode === 'audit_only') {
      return {
        text: applyVarsAndLinks(params.rawText),
        linksApplied: processedLinks,
        aiModelUsed: null,
      };
    }

    // Modo Copiloto IA com variação orgânica entre múltiplos grupos
    if (params.perGroupVariation && params.groupIndex > 0 && params.rawText.trim()) {
      try {
        const prompt = [
          `Crie 1 variação natural e sutil deste texto para o grupo "${params.groupName}" mantendo o mesmo sentido, mesma formatação e TODOS OS LINKS E VARIÁVEIS 100% IDÊNTICOS.`,
          `Tom: ${POST_TONE_LABELS[params.aiTone] || params.aiTone}.`,
          params.briefing ? `Diretriz: ${params.briefing}` : '',
          `Texto base:\n${params.rawText.trim()}`,
          `Retorne apenas o texto variado pronto para enviar no WhatsApp, sem explicações.`,
        ]
          .filter(Boolean)
          .join('\n\n');

        const aiRes = await aiRouterService.executeGeneration({
          tenantId: params.tenantId,
          prompt,
          systemInstruction:
            'Reescreva suavemente a abertura/chamada para evitar mensagens idênticas em múltiplos grupos WhatsApp, preservando exatamente quaisquer URLs e chaves {variavel}.',
          temperature: 0.72,
          maxOutputTokens: 600,
          requireModality: 'text',
        });

        await aiUsageService.recordEvent({
          tenantId: params.tenantId,
          feature: 'postagem_ia',
          provider: aiRes.provider,
          routeId: aiRes.routeId,
          modelUsed: aiRes.modelUsed,
          keySource: aiRes.keySource,
          isFreeTier: aiRes.isFreeTier,
          promptChars: prompt.length,
          replyChars: aiRes.text.length,
        });

        const baseUrls = safeExtractUrls(params.rawText, params.links);
        let varied = aiRes.text.replace(/^```[\s\S]*?\n|```$/g, '').trim();
        if (varied) {
          if (params.preserveLinks) {
            for (const u of baseUrls) {
              if (!varied.includes(u)) varied = `${varied}\n${u}`;
            }
          }
          return {
            text: applyVarsAndLinks(varied),
            linksApplied: processedLinks,
            aiModelUsed: aiRes.modelUsed,
          };
        }
      } catch {
        // Segue com substituição de variáveis normalmente em caso de erro de IA
      }
    }

    return {
      text: applyVarsAndLinks(params.rawText),
      linksApplied: processedLinks,
      aiModelUsed: null,
    };
  }

  public async generateBatchItemsFromRaw(params: {
    tenantId: string;
    rawBlock: string;
    useAi: boolean;
    tone?: PostTone;
    appendUtm?: boolean;
  }): Promise<
    Array<{
      title: string;
      contentType: PostContentType;
      textBody: string;
      links: PostLinkItem[];
      aiMode: 'inherit' | PostAiMode;
      spintaxEnabled: boolean;
    }>
  > {
    const rawChunks = String(params.rawBlock || '')
      .split(/\n\s*---\s*\n|\n{2,}/)
      .map((c) => c.trim())
      .filter(Boolean)
      .slice(0, 20);

    if (!rawChunks.length) return [];

    if (params.useAi) {
      try {
        const prompt = [
          `Transforme cada um dos ${rawChunks.length} tópicos/links abaixo em uma postagem pronta para lista de disparo em grupos WhatsApp.`,
          `Tom de voz: ${POST_TONE_LABELS[params.tone || 'vendas'] || 'vendas'}.`,
          `Preserve TODOS os links exatos encontrados em cada bloco. Use formatação *negrito* e opcionalmente Spintax {Bom dia|Olá|Passando aqui} na abertura.`,
          '',
          rawChunks.map((c, idx) => `ITEM ${idx + 1}:\n${c}`).join('\n\n'),
          '',
          `Retorne EXCLUSIVAMENTE JSON válido no formato:`,
          JSON.stringify({
            items: [
              {
                title: 'Título curto',
                textBody: 'Texto formatado para WhatsApp com os links',
                links: [{ url: 'https://...', label: 'Acessar' }],
              },
            ],
          }),
        ].join('\n');

        const aiRes = await aiRouterService.executeGeneration({
          tenantId: params.tenantId,
          prompt,
          systemInstruction: 'Especialista em campanhas em lote para WhatsApp. Responda apenas JSON válido.',
          temperature: 0.55,
          maxOutputTokens: 1800,
          requireJson: true,
          requireModality: 'json',
        });

        await aiUsageService.recordEvent({
          tenantId: params.tenantId,
          feature: 'postagem_ia',
          provider: aiRes.provider,
          routeId: aiRes.routeId,
          modelUsed: aiRes.modelUsed,
          keySource: aiRes.keySource,
          isFreeTier: aiRes.isFreeTier,
          promptChars: prompt.length,
          replyChars: aiRes.text.length,
        });

        const parsed = parseAiJson(aiRes.text);
        if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
          return parsed.items.slice(0, 20).map((it: any, idx: number) => {
            const origUrls = safeExtractUrls(rawChunks[idx] || '');
            let textBody = String(it.textBody || rawChunks[idx] || '').trim();
            const parsedLinks: PostLinkItem[] = Array.isArray(it.links)
              ? it.links
                  .filter((l: any) => l?.url && /^https?:\/\//i.test(String(l.url)))
                  .map((l: any) => ({
                    url: String(l.url).trim(),
                    label: l.label ? String(l.label).trim() : undefined,
                    appendUtm: Boolean(params.appendUtm),
                  }))
              : origUrls.map((u) => ({ url: u, appendUtm: Boolean(params.appendUtm) }));

            for (const u of origUrls) {
              if (!textBody.includes(u)) textBody = `${textBody}\n${u}`;
            }

            const finalUrls = safeExtractUrls(textBody, parsedLinks);
            return {
              title: String(it.title || `Post Lote #${idx + 1}`).slice(0, 150),
              contentType: finalUrls.length > 0 ? 'link' : 'text',
              textBody,
              links: parsedLinks.length > 0 ? parsedLinks : finalUrls.map((u) => ({ url: u, appendUtm: Boolean(params.appendUtm) })),
              aiMode: 'copilot_rewrite' as const,
              spintaxEnabled: true,
            };
          });
        }
      } catch {
        // Segue para importação direta limpa sem IA caso sem chave ou falha transiente
      }
    }

    return rawChunks.map((chunk, idx) => {
      const urls = safeExtractUrls(chunk);
      const firstLine = chunk.split('\n')[0]?.trim() || `Post #${idx + 1}`;
      return {
        title: firstLine.replace(/https?:\/\/[^\s]+/g, '').trim().slice(0, 80) || `Post Importado #${idx + 1}`,
        contentType: urls.length > 0 ? 'link' : 'text',
        textBody: chunk,
        links: urls.map((u) => ({ url: u, appendUtm: Boolean(params.appendUtm) })),
        aiMode: 'inherit' as const,
        spintaxEnabled: true,
      };
    });
  }

  /**
   * Analisa se um grupo de destino permite divulgação de links segundo sua configuração e descrição/regras.
   */
  public evaluateDestinationGroupCompliance(groupRow: any): {
    groupJid: string;
    groupName: string;
    botIsAdmin: boolean;
    botRole: string;
    antiLinkMode: string;
    compatibility: 'safe' | 'caution_admin_only' | 'blocked_by_rules';
    allowsInviteLinks: boolean;
    warnings: string[];
  } {
    let cfg = mergeGroupConfig({});
    try {
      cfg = mergeGroupConfig(JSON.parse(groupRow.config_json || '{}'));
    } catch {}
    const botIsAdmin = Boolean(groupRow.bot_is_admin || groupRow.bot_role === 'OWNER');
    const desc = String(groupRow.description || '').toLowerCase();
    const warnings: string[] = [];

    const hasExplicitNoLinkRule =
      /(proibido\s+(enviar\s+)?links?|sem\s+links?|proibido\s+divulga(ç|c)(ã|a)o|n(ã|a)o\s+divulgue)/i.test(desc);

    if (cfg.antiLinkMode === 'block_all' || cfg.antiLinkMode === 'whatsapp_groups_only') {
      if (!botIsAdmin) {
        warnings.push(
          `Anti-Link (${cfg.antiLinkMode}) está ativo neste grupo e seu chip não é Admin — postar links aqui pode causar remoção.`
        );
        return {
          groupJid: String(groupRow.group_jid),
          groupName: String(groupRow.name || groupRow.group_jid),
          botIsAdmin,
          botRole: String(groupRow.bot_role || 'MEMBER'),
          antiLinkMode: cfg.antiLinkMode,
          compatibility: 'blocked_by_rules',
          allowsInviteLinks: false,
          warnings,
        };
      }
      warnings.push(
        `Anti-Link (${cfg.antiLinkMode}) ativo, porém seu chip é Admin no grupo (envio permitido para a administração).`
      );
    }

    if (hasExplicitNoLinkRule) {
      warnings.push('A descrição/regras deste grupo menciona restrição a links ou divulgações.');
      if (!botIsAdmin) {
        return {
          groupJid: String(groupRow.group_jid),
          groupName: String(groupRow.name || groupRow.group_jid),
          botIsAdmin,
          botRole: String(groupRow.bot_role || 'MEMBER'),
          antiLinkMode: cfg.antiLinkMode,
          compatibility: 'blocked_by_rules',
          allowsInviteLinks: false,
          warnings,
        };
      }
      return {
        groupJid: String(groupRow.group_jid),
        groupName: String(groupRow.name || groupRow.group_jid),
        botIsAdmin,
        botRole: String(groupRow.bot_role || 'MEMBER'),
        antiLinkMode: cfg.antiLinkMode,
        compatibility: 'caution_admin_only',
        allowsInviteLinks: true,
        warnings,
      };
    }

    return {
      groupJid: String(groupRow.group_jid),
      groupName: String(groupRow.name || groupRow.group_jid),
      botIsAdmin,
      botRole: String(groupRow.bot_role || 'MEMBER'),
      antiLinkMode: cfg.antiLinkMode,
      compatibility: warnings.length > 0 ? 'caution_admin_only' : 'safe',
      allowsInviteLinks: true,
      warnings,
    };
  }

  /**
   * Retorna separadamente as Comunidades e os Grupos onde o usuário é Admin/Dono para divulgação,
   * além do diagnóstico de conformidade de todos os grupos de destino.
   */
  public async getPromoCatalog(tenantId: string): Promise<{
    communities: Array<{
      id: string;
      name: string;
      description: string;
      groupsCount: number;
      totalParticipants: number;
      inviteUrl: string | null;
      linkedGroups: Array<{ id: string; groupJid: string; name: string; inviteUrl: string | null; participantsCount: number }>;
    }>;
    adminGroups: Array<{
      id: string;
      groupJid: string;
      name: string;
      description: string;
      communityId: string | null;
      communityName: string | null;
      botRole: string;
      participantsCount: number;
      inviteUrl: string | null;
    }>;
    destinationCompliance: Array<{
      groupJid: string;
      groupName: string;
      botIsAdmin: boolean;
      botRole: string;
      antiLinkMode: string;
      compatibility: 'safe' | 'caution_admin_only' | 'blocked_by_rules';
      allowsInviteLinks: boolean;
      warnings: string[];
    }>;
  }> {
    const [commRows, groupRows] = await Promise.all([
      query<any>(`SELECT * FROM communities WHERE tenant_id = ? ORDER BY name ASC`, [tenantId]).catch(() => []),
      query<any>(
        `SELECT g.*, c.name AS community_name
         FROM whatsapp_groups g
         LEFT JOIN communities c ON c.id = g.community_id
         WHERE g.tenant_id = ?
         ORDER BY g.bot_is_admin DESC, g.name ASC`,
        [tenantId]
      ).catch(() => []),
    ]);

    const adminGroups = groupRows
      .filter((g) => Boolean(g.bot_is_admin || g.bot_role === 'OWNER'))
      .map((g) => ({
        id: String(g.id),
        groupJid: String(g.group_jid),
        name: String(g.name || g.group_jid),
        description: String(g.description || ''),
        communityId: g.community_id ? String(g.community_id) : null,
        communityName: g.community_name ? String(g.community_name) : null,
        botRole: String(g.bot_role || (g.bot_is_admin ? 'ADMIN' : 'MEMBER')),
        participantsCount: Number(g.participants_count || 0),
        inviteUrl: g.invite_url ? String(g.invite_url) : null,
      }));

    const communities = commRows.map((c) => {
      const linked = adminGroups.filter((g) => g.communityId === String(c.id));
      const primaryInvite = linked.find((g) => g.inviteUrl)?.inviteUrl || null;
      const totalParticipants = linked.reduce((acc, g) => acc + g.participantsCount, 0);
      return {
        id: String(c.id),
        name: String(c.name),
        description: String(c.description || ''),
        groupsCount: linked.length,
        totalParticipants,
        inviteUrl: primaryInvite,
        linkedGroups: linked.map((l) => ({
          id: l.id,
          groupJid: l.groupJid,
          name: l.name,
          inviteUrl: l.inviteUrl,
          participantsCount: l.participantsCount,
        })),
      };
    });

    const destinationCompliance = groupRows.map((g) => this.evaluateDestinationGroupCompliance(g));

    return { communities, adminGroups, destinationCompliance };
  }

  /**
   * Busca e persiste os links de convite (https://chat.whatsapp.com/...) de todas as Comunidades
   * do tenant, usando cache no MySQL e consultando o WhatsApp ao vivo quando faltar link
   * (com cadência segura anti-rate-limit).
   */
  public async fetchAllCommunityLinks(tenantId: string): Promise<{
    communities: Array<{
      id: string;
      name: string;
      inviteUrl: string | null;
      groupName: string | null;
      groupJid: string | null;
      groupsCount: number;
      totalParticipants: number;
      source: 'cached' | 'live' | 'missing';
      error?: string;
    }>;
    linksText: string;
    urlsOnlyText: string;
    totalCommunities: number;
    totalFound: number;
    newlyFetched: number;
    rateLimited: boolean;
  }> {
    const [commRows, groupRows] = await Promise.all([
      query<any>(`SELECT * FROM communities WHERE tenant_id = ? ORDER BY name ASC`, [tenantId]).catch(() => []),
      query<any>(
        `SELECT id, group_jid, name, community_id, is_community_announce, bot_is_admin, bot_role, participants_count, invite_url, instance_id
         FROM whatsapp_groups
         WHERE tenant_id = ?
         ORDER BY is_community_announce DESC, bot_is_admin DESC, participants_count DESC`,
        [tenantId]
      ).catch(() => []),
    ]);

    const results: Array<{
      id: string;
      name: string;
      inviteUrl: string | null;
      groupName: string | null;
      groupJid: string | null;
      groupsCount: number;
      totalParticipants: number;
      source: 'cached' | 'live' | 'missing';
      error?: string;
    }> = [];

    let newlyFetched = 0;
    let rateLimited = false;
    let liveAttempts = 0;
    const MAX_LIVE_FETCHES = 25;

    for (const c of commRows) {
      const commId = String(c.id);
      const commName = String(c.name || c.wa_parent_jid || commId);
      const linked = groupRows.filter((g) => String(g.community_id || '') === commId);
      const totalParticipants = linked.reduce((acc, g) => acc + Number(g.participants_count || 0), 0);

      // 1. Verifica se já existe link salvo em algum grupo vinculado
      const cachedGroup = linked.find((g) => Boolean(g.invite_url));
      if (cachedGroup?.invite_url) {
        results.push({
          id: commId,
          name: commName,
          inviteUrl: String(cachedGroup.invite_url),
          groupName: String(cachedGroup.name || cachedGroup.group_jid),
          groupJid: String(cachedGroup.group_jid),
          groupsCount: linked.length,
          totalParticipants,
          source: 'cached',
        });
        continue;
      }

      // 2. Seleciona melhor JID candidato para pedir o código de convite ao WhatsApp
      const candidate =
        linked.find((g) => g.is_community_announce && (g.bot_is_admin || g.bot_role === 'OWNER')) ||
        linked.find((g) => g.bot_is_admin || g.bot_role === 'OWNER') ||
        linked[0] ||
        null;

      const candidateJid = candidate ? String(candidate.group_jid) : c.wa_parent_jid ? String(c.wa_parent_jid) : null;
      const preferredInstanceId = candidate?.instance_id ? String(candidate.instance_id) : undefined;

      if (!candidateJid) {
        results.push({
          id: commId,
          name: commName,
          inviteUrl: null,
          groupName: null,
          groupJid: null,
          groupsCount: linked.length,
          totalParticipants,
          source: 'missing',
          error: 'Nenhum grupo vinculado encontrado nesta comunidade.',
        });
        continue;
      }

      if (rateLimited) {
        results.push({
          id: commId,
          name: commName,
          inviteUrl: null,
          groupName: candidate ? String(candidate.name || candidateJid) : null,
          groupJid: candidateJid,
          groupsCount: linked.length,
          totalParticipants,
          source: 'missing',
          error: 'Pausado por proteção anti-rate-limit do WhatsApp. Tente novamente em instantes.',
        });
        continue;
      }

      if (liveAttempts >= MAX_LIVE_FETCHES) {
        results.push({
          id: commId,
          name: commName,
          inviteUrl: null,
          groupName: candidate ? String(candidate.name || candidateJid) : null,
          groupJid: candidateJid,
          groupsCount: linked.length,
          totalParticipants,
          source: 'missing',
          error: 'Limite de segurança por lote atingido. Clique novamente para buscar o restante.',
        });
        continue;
      }

      const resolved = await sessionManager.resolveSocketForGroup(tenantId, candidateJid, preferredInstanceId);
      if (!resolved?.sock) {
        results.push({
          id: commId,
          name: commName,
          inviteUrl: null,
          groupName: candidate ? String(candidate.name || candidateJid) : null,
          groupJid: candidateJid,
          groupsCount: linked.length,
          totalParticipants,
          source: 'missing',
          error: 'Nenhum chip conectado no WhatsApp para consultar o link.',
        });
        continue;
      }

      liveAttempts += 1;
      try {
        const code = await resolved.sock.groupInviteCode(candidateJid);
        if (code) {
          const inviteUrl = `https://chat.whatsapp.com/${code}`;
          await persistGroupInviteLink({ tenantId, groupJid: candidateJid, inviteCode: code, inviteUrl });
          newlyFetched += 1;
          results.push({
            id: commId,
            name: commName,
            inviteUrl,
            groupName: candidate ? String(candidate.name || candidateJid) : commName,
            groupJid: candidateJid,
            groupsCount: linked.length,
            totalParticipants,
            source: 'live',
          });
        } else {
          results.push({
            id: commId,
            name: commName,
            inviteUrl: null,
            groupName: candidate ? String(candidate.name || candidateJid) : null,
            groupJid: candidateJid,
            groupsCount: linked.length,
            totalParticipants,
            source: 'missing',
            error: 'WhatsApp não retornou código de convite (verifique se o bot é admin).',
          });
        }
      } catch (err: any) {
        const msg = String(err?.message || err || '');
        if (/rate-overlimit|429/i.test(msg)) {
          rateLimited = true;
        }
        results.push({
          id: commId,
          name: commName,
          inviteUrl: null,
          groupName: candidate ? String(candidate.name || candidateJid) : null,
          groupJid: candidateJid,
          groupsCount: linked.length,
          totalParticipants,
          source: 'missing',
          error: rateLimited
            ? 'WhatsApp limitou temporariamente (rate-overlimit). Aguarde ~1 min e tente novamente.'
            : msg || 'Falha ao obter link (bot precisa ser admin).',
        });
      }

      // Cadência segura entre chamadas ao WhatsApp
      await new Promise((resolve) => setTimeout(resolve, 280));
    }

    const withLinks = results.filter((r) => Boolean(r.inviteUrl));
    const linksText = withLinks.map((r) => `🌐 ${r.name}\n${r.inviteUrl}`).join('\n\n');
    const urlsOnlyText = withLinks.map((r) => r.inviteUrl as string).join('\n');

    return {
      communities: results,
      linksText,
      urlsOnlyText,
      totalCommunities: results.length,
      totalFound: withLinks.length,
      newlyFetched,
      rateLimited,
    };
  }

  /**
   * Gera itens de postagem para divulgar Comunidades e Grupos (Admin/Dono) selecionados,
   * respeitando diretrizes anti-spam da Meta (Spintax, 1 link por vez opcional, texto IA ou somente link).
   */
  public async generateGroupPromoItems(params: {
    tenantId: string;
    communityIds: string[];
    groupIds: string[];
    formatMode: 'ai_copy' | 'structured_template' | 'link_only';
    granularity?: 'one_per_item' | 'grouped_by_community';
    tone?: PostTone;
    customHook?: string;
    includeMemberCount?: boolean;
    includeDescriptionExcerpt?: boolean;
  }): Promise<
    Array<{
      title: string;
      contentType: PostContentType;
      textBody: string;
      links: PostLinkItem[];
      aiMode: 'inherit' | PostAiMode;
      spintaxEnabled: boolean;
    }>
  > {
    const catalog = await this.getPromoCatalog(params.tenantId);
    const selectedComms = catalog.communities.filter((c) => params.communityIds.includes(c.id));
    const selectedGroups = catalog.adminGroups.filter((g) => params.groupIds.includes(g.id));

    interface PromoTarget {
      kind: 'community' | 'group';
      name: string;
      communityName?: string | null;
      description: string;
      participantsCount: number;
      links: Array<{ label: string; url: string }>;
    }

    const targets: PromoTarget[] = [];

    for (const comm of selectedComms) {
      const linksWithUrl = comm.linkedGroups
        .filter((lg) => lg.inviteUrl)
        .map((lg) => ({ label: lg.name, url: lg.inviteUrl! }));
      if (params.granularity === 'grouped_by_community' && linksWithUrl.length > 0) {
        targets.push({
          kind: 'community',
          name: comm.name,
          description: comm.description,
          participantsCount: comm.totalParticipants,
          links: linksWithUrl,
        });
      } else if (linksWithUrl.length > 0) {
        for (const lg of comm.linkedGroups.filter((x) => x.inviteUrl)) {
          targets.push({
            kind: 'group',
            name: lg.name,
            communityName: comm.name,
            description: comm.description,
            participantsCount: lg.participantsCount,
            links: [{ label: lg.name, url: lg.inviteUrl! }],
          });
        }
      }
    }

    const alreadyIncludedUrls = new Set(targets.flatMap((t) => t.links.map((l) => l.url)));
    for (const grp of selectedGroups) {
      if (!grp.inviteUrl || alreadyIncludedUrls.has(grp.inviteUrl)) continue;
      targets.push({
        kind: 'group',
        name: grp.name,
        communityName: grp.communityName,
        description: grp.description,
        participantsCount: grp.participantsCount,
        links: [{ label: grp.name, url: grp.inviteUrl }],
      });
      alreadyIncludedUrls.add(grp.inviteUrl);
    }

    if (!targets.length) return [];

    // Modo 1: Somente o Link (limpo e direto)
    if (params.formatMode === 'link_only') {
      return targets.map((t) => ({
        title: `Link — ${t.name}`.slice(0, 150),
        contentType: 'link' as const,
        textBody: t.links.map((l) => l.url).join('\n'),
        links: t.links.map((l) => ({ url: l.url, label: l.label, appendUtm: false })),
        aiMode: 'none' as const,
        spintaxEnabled: false,
      }));
    }

    // Modo 2: IA analisa cada grupo/comunidade e cria copy personalizada anti-spam
    if (params.formatMode === 'ai_copy') {
      try {
        const prompt = [
          `Crie textos de divulgação atrativos, naturais e 100% em conformidade com as diretrizes anti-spam da Meta/WhatsApp para os ${targets.length} grupos/comunidades abaixo.`,
          `Tom desejado: ${POST_TONE_LABELS[params.tone || 'animador']}.`,
          params.customHook ? `Destaque/Gancho adicional: ${params.customHook}` : '',
          `Regras obrigatórias: use abertura com Spintax (ex: {Olá pessoal|Passando para convidar vocês|Quem curte esse tema}), NÃO use CAIXA ALTA exagerada, preserve os links oficiais e personalize conforme a descrição de cada grupo.`,
          '',
          targets
            .map(
              (t, idx) =>
                `ALVO ${idx + 1}: Nome="${t.name}" | Comunidade="${t.communityName || '-'}" | Membros=${t.participantsCount} | Descrição="${t.description.slice(0, 260)}" | Links=${t.links.map((l) => l.url).join(', ')}`
            )
            .join('\n'),
          '',
          `Retorne EXCLUSIVAMENTE JSON válido: {"items": [{"title": "...", "textBody": "..."}]}`,
        ]
          .filter(Boolean)
          .join('\n');

        const aiRes = await aiRouterService.executeGeneration({
          tenantId: params.tenantId,
          prompt,
          systemInstruction: 'Especialista em copywriting ético e anti-spam para comunidades no WhatsApp. Responda apenas JSON válido.',
          temperature: 0.6,
          maxOutputTokens: 1800,
          requireJson: true,
          requireModality: 'json',
        });

        await aiUsageService.recordEvent({
          tenantId: params.tenantId,
          feature: 'postagem_ia',
          provider: aiRes.provider,
          routeId: aiRes.routeId,
          modelUsed: aiRes.modelUsed,
          keySource: aiRes.keySource,
          isFreeTier: aiRes.isFreeTier,
          promptChars: prompt.length,
          replyChars: aiRes.text.length,
        });

        const parsed = parseAiJson(aiRes.text);
        if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
          return targets.map((t, idx) => {
            const gen = parsed.items[idx] || {};
            let body = String(gen.textBody || '').trim();
            for (const l of t.links) {
              if (!body.includes(l.url)) {
                body = `${body}\n\n🔗 *${l.label}:*\n${l.url}`.trim();
              }
            }
            return {
              title: String(gen.title || `Divulgação — ${t.name}`).slice(0, 150),
              contentType: 'link' as const,
              textBody: body,
              links: t.links.map((l) => ({ url: l.url, label: l.label, appendUtm: false })),
              aiMode: 'audit_only' as const,
              spintaxEnabled: true,
            };
          });
        }
      } catch {
        // Fallback determinístico rico abaixo se sem chave de IA
      }
    }

    // Modo 3 (ou fallback 0-tokens): Template Estruturado Rico com Spintax Anti-Spam
    return targets.map((t) => {
      const cleanDesc = t.description
        .replace(/https?:\/\/[^\s]+/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 180);
      const hookLine = params.customHook
        ? `\n✨ ${params.customHook.trim()}\n`
        : '\n{Participe das conversas|Venha trocar ideia com a gente|Ambiente organizado e moderado}!\n';
      const descLine =
        params.includeDescriptionExcerpt !== false && cleanDesc ? `\n📌 _${cleanDesc}_\n` : '';
      const membersLine =
        params.includeMemberCount !== false && t.participantsCount > 0
          ? `\n👥 Já somos *${t.participantsCount} participantes* ativos!`
          : '';
      const commBadge = t.communityName ? ` (${t.communityName})` : '';
      const linksBlock = t.links.map((l) => `🔗 *${l.label}:*\n${l.url}`).join('\n\n');

      const textBody =
        `*{saudacao}, pessoal! {Conheçam|Venham participar d}o grupo ${t.name}${commBadge}!*` +
        descLine +
        membersLine +
        hookLine +
        `\n${linksBlock}`;

      return {
        title: `Divulgação — ${t.name}`.slice(0, 150),
        contentType: 'link' as const,
        textBody,
        links: t.links.map((l) => ({ url: l.url, label: l.label, appendUtm: false })),
        aiMode: 'audit_only' as const,
        spintaxEnabled: true,
      };
    });
  }
}

export const postAiService = new PostAiService();
