import { aiRouterService, type AiToolDef, formatFriendlyAiError } from './aiRouterService.js';
import crypto from 'node:crypto';
import { aiRepository } from '../../repositories/aiRepository.js';
import { tenantRepository } from '../../repositories/tenantRepository.js';
import { tenantService } from '../tenantService.js';
import { healthAlertService } from '../audit/healthAlertService.js';
import { logService } from '../audit/logService.js';
import {
  extractMentionUser,
  type GroupRecord,
  normalizeMentionJid,
  recordMemoryMessage,
} from '../whatsapp/groupHelper.js';
import { type AiUsageFeature, aiUsageService } from './aiUsageService.js';

import { knowledgeService } from './knowledgeService.js';
import { parseAiCustomization } from './aiAvatarService.js';
import { nexusMindService } from './nexusMindService.js';

const CUSTOM_PROMPT_CACHE = new Map<string, { reply: string; expiresAt: number }>();
const RULES_CACHE = new Map<string, { text: string; expiresAt: number }>();

const GREETING_OR_QUESTION_RE =
  /^(?:oi+|ol[aá]+|opa|salve|eae+|e\s+a[ií]|bom\s+dia|boa\s+tarde|boa\s+noite|tudo\s+bem|valeu|obrigad[oa]|ok+|blz+|beleza|tmj|\?+)[!.\s?]*$/i;

function parseJsonSafe(rawText: string): any {
  const cleaned = (rawText || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  return JSON.parse(cleaned || '{}');
}

function buildLocalStandardizedRules(params: {
  groupName: string;
  rawDraft: string;
  style?: string;
  presentationMinutes?: number;
}): string {
  const rawLines = (params.rawDraft || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-•*\d.)\s]+/, '').trim())
    .filter((l) => l.length >= 4);
  const bulletLines =
    rawLines.length > 0
      ? rawLines.slice(0, 8).map((line, idx) => `${idx + 1}. ${line}`)
      : [
          '1. Mantenha o respeito mútuo e evite discussões ofensivas.',
          '2. Proibido spam, flood, correntes e links externos não autorizados.',
          '3. Conteúdos ilegais, NSFW ou golpes resultam em remoção imediata.',
        ];
  const prazo = params.presentationMinutes ? `${params.presentationMinutes} minutos` : '120 minutos';
  return [
    `*REGRAS OFICIAIS — ${params.groupName.toUpperCase()}*`,
    '',
    '*Boas-vindas & Propósito*',
    `Seja bem-vindo(a) ao grupo *${params.groupName}*. Este espaço foi criado para trocas construtivas e convivência saudável (${params.style || 'foco comunitário'}).`,
    '',
    '*Apresentação Obrigatória*',
    `Novos participantes têm até *${prazo}* após a entrada para se apresentar no chat com nome e breve introdução.`,
    '',
    '*Diretrizes do Grupo*',
    ...bulletLines,
    '',
    '*Suporte & Administração*',
    'Em caso de dúvida ou denúncia, mencione a administração diretamente no grupo.',
  ].join('\n');
}

export interface FridayReplyResult {
  replyText: string;
  stickerBuffer?: Buffer;
  stickerAudioBuffer?: Buffer;
  stickerAudioMimetype?: string;
  mentionedJids?: string[];
  groupMentions?: Array<{ groupJid: string; groupSubject: string }>;
  shouldMentionAdmins: boolean;
  adminAlertReason?: string;
  adminAlertSummary?: string;
  approvedPresentation?: {
    extractedName?: string;
    summary: string;
  };
  toolsTriggered: string[];
  keySource: 'tenant_byok' | 'platform_global' | 'none';
  providerUsed?: string;
  modelUsed?: string;
  latencyMs?: number;
  usedFallbackBrain?: boolean;
}

const CONVERSATION_AI_TOOLS: AiToolDef[] = [
  {
    name: 'alert_admins',
    description:
      'Aciona imediatamente os administradores do grupo e da comunidade. OBRIGATÓRIO chamar sempre que um usuário pedir ensinamento prático de magia, feitiço, ritual de destruição, pacto, evocação prática, iniciação ou qualquer prática oculta aplicada, ou causar conflito grave.',
    parameters: {
      type: 'object',
      properties: {
        reason: {
          type: 'string',
          description: 'Motivo objetivo do alerta (ex: Solicitação de ritual prático / magia de destruição).',
        },
        summary: {
          type: 'string',
          description: 'Resumo breve do que o usuário pediu para os administradores assumirem o atendimento.',
        },
        severity: {
          type: 'string',
          description: 'Nivel de atencao: warn ou critical.',
        },
      },
      required: ['reason', 'summary'],
    },
  },
  {
    name: 'approve_presentation',
    description:
      'Aprova automaticamente a apresentação de um membro pendente quando ele enviar informações pessoais se apresentando no chat (nome, idade, cidade, objetivo/busca na comunidade).',
    parameters: {
      type: 'object',
      properties: {
        extracted_name: {
          type: 'string',
          description: 'Nome informado pelo membro na apresentação.',
        },
        summary: {
          type: 'string',
          description: 'Resumo curto da apresentação validada.',
        },
      },
      required: ['summary'],
    },
  },
  {
    name: 'get_group_rules',
    description: 'Consulta a descrição oficial e as regras atuais deste grupo para responder dúvidas com exatidão.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
];

class FridayEngine {
  private readonly modelCooldownUntil = new Map<string, number>();

  private getModelName(): string {
    const configured = (process.env.GEMINI_MODEL || '').trim();
    return configured || 'gemini-3.8-flash';
  }

  public getModelCandidates(): string[] {
    const primary = this.getModelName();
    const all = Array.from(
      new Set([
        primary,
        'gemini-3.8-flash',
        'gemini-3.5-flash-lite',
        'gemini-3-flash-preview',
        'gemini-flash-latest',
        'gemma-4-31b-it',
      ])
    );
    const now = Date.now();
    const healthy = all.filter((m) => (this.modelCooldownUntil.get(m) || 0) <= now);
    return healthy.length > 0 ? healthy : all;
  }

  public async processConversation(params: {
    tenantId: string;
    instanceId: string;
    group: GroupRecord | null;
    groupJid: string;
    senderJid: string;
    senderName: string;
    messageText: string;
    isPendingPresentation?: boolean;
    isPlayground?: boolean;
    overrideGroupPersona?: string;
    senderRole?: 'OWNER' | 'ADMIN' | 'MEMBER' | 'NEWCOMER';
    memberTrustScore?: number;
  }): Promise<FridayReplyResult> {
    const { tenantId, group, groupJid, senderJid, senderName, messageText } = params;

    const data = await tenantService.getById(tenantId);
    if (!data) {
      return { replyText: '', shouldMentionAdmins: false, toolsTriggered: [], keySource: 'none' };
    }

    const aiName = data.tenant.aiName || 'Gege';

    // Fast-path semantico local (0 tokens) para perguntas diretas de comandos/regras
    if (!params.isPlayground && !params.isPendingPresentation) {
      const normalizedQuery = messageText
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[!?.]+$/g, '')
        .trim();

      if (normalizedQuery.length > 0 && normalizedQuery.length <= 65) {
        let fastReply: string | null = null;
        let fastReason = '';

        if (/^(?:quais\s+sao\s+os\s+comandos|lista\s+de\s+comandos|comandos\s+do\s+bot|ver\s+comandos)$/.test(normalizedQuery)) {
          fastReply =
            'Use *!comandos* (ou *!menu*) para ver os comandos disponíveis no grupo. Exemplos: *!regras*, *!resumir*, *!perguntar* e *!ping*.';
          fastReason = 'semantic_fastpath_commands';
        } else if (/^(?:quais\s+sao\s+as\s+regras|ler\s+regras|ver\s+regras|onde\s+estao\s+as\s+regras)$/.test(normalizedQuery)) {
          fastReply = group?.description?.trim()
            ? `*Regras de ${group.name}*\n\n${group.description.trim()}`
            : 'Você pode consultar as regras atualizadas deste grupo a qualquer momento digitando *!regras*.';
          fastReason = 'semantic_fastpath_rules';
        }

        if (fastReply) {
          void aiUsageService.recordSavedEvent({
            tenantId,
            feature: 'chat_grupo',
            groupJid,
            tokensSavedEstimate: 360,
            modelUsed: fastReason,
          });
          await recordMemoryMessage({
            tenantId,
            groupJid,
            senderJid: 'bot',
            senderName: aiName,
            role: 'model',
            text: fastReply,
          });
          return {
            replyText: fastReply,
            shouldMentionAdmins: false,
            toolsTriggered: ['local_fastpath'],
            keySource: 'none',
          };
        }
      }
    }

    const [routes, keyInfo] = await Promise.all([
      aiRouterService.listRoutes(tenantId).catch(() => []),
      tenantService.resolveGeminiKey(tenantId),
    ]);
    const hasConfiguredRoute = routes.some((r) => r.isEnabled);

    if (!hasConfiguredRoute && !keyInfo.apiKey) {
      // Fallback inteligente para a IA Interna Própria NexusMind (0 tokens, com memória viva do grupo e cross-group de admins!)
      if (group?.config.nexusMind?.useInternalBrainFallback !== false && !params.isPlayground) {
        const localBrain = await nexusMindService
          .generateInternalBrainReply({
            tenantId,
            groupJid,
            groupName: group?.name || 'Grupo',
            senderJid,
            senderName,
            isSenderAdmin: params.senderRole === 'ADMIN' || params.senderRole === 'OWNER',
            messageText,
            aiName,
            groupDescription: group?.description || '',
          })
          .catch(() => null);
        if (localBrain?.replyText) {
          return {
            replyText: localBrain.replyText,
            shouldMentionAdmins: false,
            toolsTriggered: ['nexusmind_internal_brain'],
            keySource: 'none',
          };
        }
      }

      await logService.record(
        {
          tenantId,
          instanceId: params.instanceId,
          category: 'ai_chat',
          severity: 'warn',
          groupJid,
          groupName: group?.name || 'Playground',
          actorJid: senderJid,
          actorName: senderName,
          title: 'IA sem provedor/chave disponível ou cota excedida',
          actionTaken: 'ai_skipped',
          details: { error: keyInfo.error },
        },
        { dedupeSeconds: 120 }
      );

      return {
        replyText: params.isPlayground ? `[AVISO] ${keyInfo.error}` : '',
        shouldMentionAdmins: false,
        toolsTriggered: [],
        keySource: 'none',
      };
    }

    // Busca historico recente configuravel (padrao 14 mensagens) para manter contexto real de grupo (ou Playground isolado)
    const memoryGroupKey = params.isPlayground ? `playground:${groupJid}` : groupJid;
    const memoryLimit = Math.max(6, Math.min(25, Number(group?.config.aiBehavior?.memoryWindow || 14)));
    const memRows = await aiRepository.listRecentChatMemory(tenantId, memoryGroupKey, memoryLimit);
    const historyChrono = [...memRows].reverse();

    const effectiveGroupName = group?.name || 'Grupo';
    const effectiveCommName = group?.communityName || effectiveGroupName;
    const senderMentionUser = extractMentionUser(senderJid);
    const senderMentionTag = senderMentionUser ? `@${senderMentionUser}` : `@${senderName}`;

    const aiRoleTitle = data.tenant.aiRoleTitle || 'seu moderador destemido';
    const resolvedPrompt = String(data.tenant.aiSystemPrompt || '')
      .replace(/\{aiName\}/gi, aiName)
      .replace(/\{aiRoleTitle\}/gi, aiRoleTitle)
      .replace(/\{grupo\}/gi, effectiveGroupName)
      .replace(/\{comunidade\}/gi, effectiveCommName)
      .replace(/\bGege\b/g, aiName);

    const personalityMap: Record<string, string> = {
      culto_e_natural: 'Culto, articulado, empático, natural e profundo nos debates.',
      direto_e_enigmatico: 'Objetivo, misterioso na medida certa, filosófico e firme.',
      acolhedor_e_didatico: 'Acolhedor, paciente, didático e amigável.',
      academico_historiador: 'Erudito, detalhista em história antiga, mitologia comparada e teologia.',
      engracado_zueiro: 'Bem-humorado, leve, espirituoso e divertido sem perder o respeito.',
      vendedor_persuasivo: 'Consultivo, claro, focado em resolver dúvidas e mostrar benefícios.',
      suporte_tecnico: 'Preciso, passo-a-passo, técnico e objetivo.',
      coach_motivacional: 'Encorajador, positivo, energético e prático.',
    };

    const gsJson = await tenantRepository.getGlobalSettingsJson(tenantId).catch(() => null);
    const custom = parseAiCustomization(gsJson);

    const speechStyleMap: Record<string, string> = {
      formal: 'Linguagem formal e polida.',
      natural_br: 'Português brasileiro natural, fluido e próximo.',
      internet_slang: 'Linguagem descontraída de internet brasileira (leve, sem exageros ilegíveis).',
      technical: 'Vocabulário técnico preciso e direto.',
      playful_sarcastic: 'Levemente irônico e espirituoso, sempre amigável.',
    };
    const lengthMap: Record<string, string> = {
      short: 'Respostas curtas e objetivas (1 a 3 frases).',
      balanced: 'Respostas equilibradas (tamanho médio conforme a pergunta).',
      detailed: 'Respostas completas e detalhadas quando o assunto pedir.',
    };
    const emojiRule =
      custom.emojiLevel === 'none'
        ? '- Nunca utilize emojis nas respostas.'
        : custom.emojiLevel === 'expressive'
        ? '- Utilize emojis expressivos e variados nas respostas para transmitir emoção e carisma.'
        : '- Utilize emojis de forma moderada e natural quando fizer sentido.';

    const stickerRule =
      custom.useStickers && custom.stickerPack.length > 0
        ? `- FIGURINHAS: Você possui figurinhas próprias de reações (${custom.stickerPack
            .map((s) => s.expression)
            .join(', ')}). Quando a conversa tiver clima para uma reação visual divertida ou expressiva, adicione exatamente UMA tag ao final da resposta no formato [STICKER:expressao] (ex: [STICKER:feliz], [STICKER:zueira], [STICKER:pensativa], [STICKER:surpresa], [STICKER:brava], [STICKER:amor], [STICKER:top], [STICKER:triste]).`
        : '';

    const ragContext = await knowledgeService.retrieveRelevantContext(
      tenantId,
      group?.groupJid || null,
      messageText
    );

    const nexusMindCtx =
      group?.config.nexusMind?.enabled !== false
        ? await nexusMindService
            .buildMemoryContextForPrompt({
              tenantId,
              groupJid,
              groupName: effectiveGroupName,
              senderJid,
              senderName,
              isSenderAdmin: params.senderRole === 'ADMIN' || params.senderRole === 'OWNER',
              adminCrossGroupMemory: group?.config.nexusMind?.adminCrossGroupMemory !== false,
            })
            .catch(() => null)
        : null;

    const effectiveGroupPersona = params.overrideGroupPersona?.trim() || group?.config.aiCustomGroupPersona;
    const senderRole = params.senderRole || (params.isPendingPresentation ? 'NEWCOMER' : 'MEMBER');
    const isStaffSpeaker = senderRole === 'OWNER' || senderRole === 'ADMIN';
    const aiBehavior = group?.config.aiBehavior;
    const rolePostureInstruction = isStaffSpeaker
      ? `INTERLOCUTOR É ${senderRole === 'OWNER' ? 'DONO DO BOT' : 'ADMINISTRADOR DO GRUPO'}: Trate-o como parceiro de gestão/staff. Postura: ${
          aiBehavior?.adminTone || 'executivo, objetivo, direto, respeitoso à hierarquia e proativo em sugestões operacionais'
        }. Nunca dê sermão em admins; quando útil, sugira atalhos práticos como !menu, !status, !fechar, !resumo ou !bot off.`
      : `INTERLOCUTOR É ${senderRole === 'NEWCOMER' ? 'NOVO MEMBRO' : 'PARTICIPANTE COMUM'}: Postura: ${
          aiBehavior?.memberTone || 'natural, acolhedor, próximo, claro e no ritmo real do WhatsApp'
        }. Evite respostas robóticas ou clichês repetitivos (para perguntas simples, prefira respostas diretas em torno de ~${
          aiBehavior?.maxReplyChars || 1200
        } caracteres; quando pedirem explicação completa ou detalhes, responda por completo sem cortar o raciocínio) e nunca exponha comandos exclusivos de administração.`;

    const systemInstruction = [
      resolvedPrompt,
      `IDENTIDADE OFICIAL: Seu nome é ${aiName}. Sempre que você se apresentar ou perguntarem quem você é, apresente-se exatamente como "${aiName}, ${aiRoleTitle}".`,
      custom.appearanceDescription ? `SUA APARÊNCIA VISUAL: ${custom.appearanceDescription}` : '',
      `\nPERSONALIDADE ATIVA: ${personalityMap[data.tenant.aiPersonality] || data.tenant.aiPersonality}`,
      `ESTILO DE FALA: ${speechStyleMap[custom.speechStyle] || speechStyleMap.natural_br} | ${lengthMap[custom.responseLength] || lengthMap.balanced} | Nível de humor: ${custom.humorLevel}% | Nível de empatia: ${custom.empathyLevel}%`,
      `\nCOMPORTAMENTO ADAPTATIVO POR PAPEL:\n${rolePostureInstruction}`,
      custom.catchphrases ? `BORDÕES / EXPRESSÕES CARACTERÍSTICAS: ${custom.catchphrases}` : '',
      custom.greetingMessage ? `SAUDAÇÃO PREFERIDA: ${custom.greetingMessage}` : '',
      custom.signature ? `ASSINATURA OPCIONAL AO FINAL: ${custom.signature}` : '',
      custom.forbiddenTopics ? `ASSUNTOS PROIBIDOS (NUNCA ABORDE/ENSINE): ${custom.forbiddenTopics}` : '',
      custom.customExamples ? `EXEMPLOS DE DIÁLOGO DESEJADOS:\n${custom.customExamples}` : '',
      effectiveGroupPersona ? `\nPERSONA ESPECÍFICA DESTE GRUPO: ${effectiveGroupPersona}` : '',
      data.tenant.aiKnowledgeBase ? `\nBASE DE CONHECIMENTO DA COMUNIDADE:\n${data.tenant.aiKnowledgeBase}` : '',
      ragContext ? `\nDOCUMENTOS & FAQ RELEVANTES (USE COMO REFERÊNCIA FIEL):\n${ragContext}` : '',
      nexusMindCtx?.promptBlock ? `\n${nexusMindCtx.promptBlock}` : '',
      `\nCONTEXTO ATUAL DO CHAT:\n- Grupo: ${effectiveGroupName}\n- Comunidade: ${effectiveCommName}\n- Descrição/Regras do Grupo: ${group?.description || 'Sem descrição cadastrada.'}\n- Usuário falando agora: ${senderName} (Papel: ${senderRole} | Menção oficial WhatsApp: ${senderMentionTag} | Status Apresentação: ${params.isPendingPresentation ? 'PENDENTE' : 'VERIFICADO'}${params.memberTrustScore !== undefined ? ` | Trust Score: ${params.memberTrustScore}/100` : ''})`,
      `- MARCAÇÕES DE GRUPO E PESSOAS: NUNCA escreva chaves brutas como "{grupo}", "{nome}" ou "{mencao}". Quando quiser citar o nome do grupo, escreva diretamente *${effectiveGroupName}* (ou use @{grupo} apenas quando quiser fazer uma menção nativa ao grupo inteiro). Quando quiser marcar a pessoa com quem está falando, use ${senderMentionTag} ou chame pelo nome ${senderName}.`,
      `- MINI-APP & COMANDOS: Se alguém perguntar o que o bot faz ou pedir ajuda, oriente digitar \`!menu\` (abre o Mini-App interativo personalizado para o papel da pessoa) ou \`!comandos\`.`,
      `\nREFORÇO DE COMUNICAÇÃO E SEGURANÇA:\n${emojiRule}\n${stickerRule}\n- Responda sempre de forma humana, natural e contextual, sem repetir frases prontas de telemarketing.\n- Sempre finalize completamente sua explicação e todas as frases com pontuação adequada; nunca interrompa a resposta pela metade.\n- Se detectar conflito grave, assédio, golpe/phishing ou pedido explícito de tema proibido pelas regras do grupo ou pelos assuntos proibidos cadastrados: recuse com firmeza e educação e CHAME IMEDIATAMENTE a ferramenta \`alert_admins\`.`,
    ]
      .filter(Boolean)
      .join('\n');

    const history: Array<{ role: 'user' | 'model'; text: string }> = historyChrono.map((m) =>
      m.role === 'model'
        ? { role: 'model', text: String(m.message_text || '') }
        : { role: 'user', text: `[${m.sender_name || 'Membro'}]: ${m.message_text || ''}` }
    );

    const temperature = Number.isFinite(data.tenant.aiTemperature) ? data.tenant.aiTemperature : 0.75;
    const desiredMaxTokens =
      custom.responseLength === 'detailed' ? 4096 : custom.responseLength === 'short' ? 1200 : 2400;
    const toolsTriggered: string[] = [];
    let shouldMentionAdmins = false;
    let adminAlertReason: string | undefined;
    let adminAlertSummary: string | undefined;
    let approvedPresentation: { extractedName?: string; summary: string } | undefined;

    try {
      const result = await aiRouterService.executeGeneration({
        tenantId,
        prompt: `[${senderName}]: ${messageText}`,
        systemInstruction,
        temperature,
        maxOutputTokens: desiredMaxTokens,
        requireModality: 'text',
        history,
        tools: CONVERSATION_AI_TOOLS,
        onToolCall: async (fnName, args) => {
          toolsTriggered.push(fnName);

          if (fnName === 'alert_admins') {
            shouldMentionAdmins = true;
            adminAlertReason = String(
              args.reason || 'Solicitação restrita que requer intervenção dos administradores'
            );
            adminAlertSummary = String(args.summary || messageText);
            return {
              ok: true,
              message:
                'Administradores alertados e marcados no grupo com sucesso. Agora responda ao usuário mantendo a postura firme e educada sem ensinar nenhuma prática.',
            };
          }

          if (fnName === 'approve_presentation') {
            approvedPresentation = {
              extractedName: args.extracted_name ? String(args.extracted_name) : undefined,
              summary: String(args.summary || 'Apresentação validada na conversa'),
            };
            return { ok: true, status: 'APPROVED' };
          }

          if (fnName === 'get_group_rules') {
            return {
              groupName: group?.name || 'Comunidade',
              rules:
                group?.description ||
                'Respeito mútuo, apresentação obrigatória na entrada quando ativada e proibição de ensino prático de rituais por membros.',
            };
          }

          return { ok: false, message: `Ferramenta desconhecida: ${fnName}` };
        },
      });

      let replyText = (result.text || '').trim();
      if (!replyText && shouldMentionAdmins) {
        replyText =
          'Não ensino nem oriento práticas, feitiços ou rituais de nenhum tipo. Estou marcando a administração do grupo para conversar diretamente com você sobre isso.';
      }

      if (result.keySource === 'platform_global' && !params.isPlayground) {
        await tenantService.incrementAiUsage(tenantId);
      }

      void aiUsageService.recordEvent({
        tenantId,
        feature: params.isPlayground ? 'playground' : 'chat_grupo',
        provider: result.provider,
        modelUsed: result.modelUsed,
        isFreeTier: result.isFreeTier,
        keySource: result.keySource,
        groupJid,
        promptChars: systemInstruction.length + messageText.length,
        replyChars: replyText.length,
      });

      if (replyText) {
        if (params.isPlayground) {
          await recordMemoryMessage({
            tenantId,
            groupJid: memoryGroupKey,
            senderJid,
            senderName,
            role: 'user',
            text: messageText,
          });
        }
        await recordMemoryMessage({
          tenantId,
          groupJid: memoryGroupKey,
          senderJid: 'bot',
          senderName: aiName,
          role: 'model',
          text: replyText,
        });
      }

      await logService.record({
        tenantId,
        instanceId: params.instanceId,
        category: shouldMentionAdmins ? 'ai_decision' : 'ai_chat',
        severity: shouldMentionAdmins ? 'warn' : 'info',
        groupJid,
        groupName: group?.name || 'Playground',
        actorJid: senderJid,
        actorName: senderName,
        title: shouldMentionAdmins
          ? `Guardrail IA acionado: ${adminAlertReason}`
          : `IA respondeu em ${group?.name || 'Playground'}`,
        actionTaken: toolsTriggered.length > 0 ? `tools:${toolsTriggered.join(',')}` : 'ai_replied',
        details: {
          provider: result.provider,
          modelUsed: result.modelUsed,
          keySource: result.keySource,
          userMessage: messageText,
          aiReply: replyText,
          toolsTriggered,
          adminAlertReason,
          adminAlertSummary,
          approvedPresentation,
        },
      });

      let cleanReplyText = result.text || '';
      let stickerBuffer: Buffer | undefined;
      let stickerAudioBuffer: Buffer | undefined;
      let stickerAudioMimetype: string | undefined;
      const stickerMatch = cleanReplyText.match(/\[STICKER:([a-z0-9_-]+)\]/i);
      if (stickerMatch) {
        cleanReplyText = cleanReplyText.replace(/\[STICKER:[a-z0-9_-]+\]/gi, '').trim();
        if (custom.useStickers && custom.stickerPack.length > 0) {
          const wanted = stickerMatch[1].toLowerCase();
          const chosen =
            custom.stickerPack.find((s) => s.expression.toLowerCase() === wanted) || custom.stickerPack[0];
          const b64 = chosen?.dataUrl?.split(',')[1];
          if (b64) {
            stickerBuffer = Buffer.from(b64, 'base64');
          }
          if (chosen?.audioDataUrl && chosen.audioDataUrl.includes('base64,')) {
            const audB64 = chosen.audioDataUrl.split('base64,')[1];
            if (audB64) {
              stickerAudioBuffer = Buffer.from(audB64, 'base64');
              stickerAudioMimetype = chosen.audioMimetype || 'audio/mpeg';
            }
          }
        }
      }

      const mentionedJidsSet = new Set<string>();
      const groupMentionsList: Array<{ groupJid: string; groupSubject: string }> = [];
      const normSenderJid = normalizeMentionJid(senderJid);

      // 1. Resolve menção nativa ao grupo (@{grupo}, {mencao_grupo}, @grupo)
      if (
        groupJid.endsWith('@g.us') &&
        (/@\{grupo\}/i.test(cleanReplyText) ||
          /\{mencao_grupo\}/i.test(cleanReplyText) ||
          /(?:^|\s)@grupo(?=\b|\s|$|[.,!?:;])/i.test(cleanReplyText))
      ) {
        cleanReplyText = cleanReplyText
          .replace(/@\{grupo\}/gi, `@${groupJid}`)
          .replace(/\{mencao_grupo\}/gi, `@${groupJid}`)
          .replace(/(^|\s)@grupo(?=\b|\s|$|[.,!?:;])/gi, `$1@${groupJid}`);
        groupMentionsList.push({ groupJid, groupSubject: effectiveGroupName });
      }

      // 2. Resolve variáveis {grupo}, {comunidade}, {mencao}, {nome} caso a IA tenha emitido alguma
      if (/\{mencao\}/i.test(cleanReplyText) || /\{mention\}/i.test(cleanReplyText)) {
        cleanReplyText = cleanReplyText
          .replace(/\{mencao\}/gi, senderMentionTag)
          .replace(/\{mention\}/gi, senderMentionTag);
        if (normSenderJid) mentionedJidsSet.add(normSenderJid);
      }
      cleanReplyText = cleanReplyText
        .replace(/\{grupo\}/gi, effectiveGroupName)
        .replace(/\{nome_grupo\}/gi, effectiveGroupName)
        .replace(/\{comunidade\}/gi, effectiveCommName)
        .replace(/\{nome\}/gi, senderName)
        .replace(/\{usuario\}/gi, senderName);

      // 3. Se a IA escreveu @NomeDoUsuario ou @numeroDoUsuario, converte em menção oficial do WhatsApp
      if (senderMentionUser && normSenderJid) {
        if (cleanReplyText.includes(`@${senderMentionUser}`)) {
          mentionedJidsSet.add(normSenderJid);
        }
        const cleanSenderName = (senderName || '').trim();
        if (cleanSenderName.length >= 2 && !/^\d+$/.test(cleanSenderName)) {
          const escapedFull = cleanSenderName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const fullRegex = new RegExp(`@${escapedFull}(?=\\b|\\s|$|[.,!?:;])`, 'gi');
          if (fullRegex.test(cleanReplyText)) {
            cleanReplyText = cleanReplyText.replace(fullRegex, senderMentionTag);
            mentionedJidsSet.add(normSenderJid);
          } else {
            const firstToken = cleanSenderName.split(/\s+/)[0];
            if (firstToken && firstToken.length >= 3) {
              const escapedFirst = firstToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              const firstRegex = new RegExp(`@${escapedFirst}(?=\\b|\\s|$|[.,!?:;])`, 'gi');
              if (firstRegex.test(cleanReplyText)) {
                cleanReplyText = cleanReplyText.replace(firstRegex, senderMentionTag);
                mentionedJidsSet.add(normSenderJid);
              }
            }
          }
        }
      }

      // 4. Também resolve menções a outros participantes recentes do histórico da conversa (@Nome)
      for (const row of historyChrono) {
        const mJid = normalizeMentionJid(row.sender_jid);
        const mUser = extractMentionUser(row.sender_jid);
        const mName = String(row.sender_name || '').trim();
        if (!mJid || !mUser || mJid === 'bot@s.whatsapp.net') continue;
        if (cleanReplyText.includes(`@${mUser}`)) {
          mentionedJidsSet.add(mJid);
        } else if (mName.length >= 3 && !/^\d+$/.test(mName)) {
          const esc = mName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const rgx = new RegExp(`@${esc}(?=\\b|\\s|$|[.,!?:;])`, 'gi');
          if (rgx.test(cleanReplyText)) {
            cleanReplyText = cleanReplyText.replace(rgx, `@${mUser}`);
            mentionedJidsSet.add(mJid);
          }
        }
      }

      return {
        replyText: cleanReplyText,
        stickerBuffer,
        stickerAudioBuffer,
        stickerAudioMimetype,
        mentionedJids: Array.from(mentionedJidsSet),
        groupMentions: groupMentionsList.length > 0 ? groupMentionsList : undefined,
        shouldMentionAdmins,
        adminAlertReason,
        adminAlertSummary,
        approvedPresentation,
        toolsTriggered,
        keySource: result.keySource,
        providerUsed: result.provider,
        modelUsed: result.modelUsed,
        latencyMs: result.latencyMs,
        usedFallbackBrain: false,
      };
    } catch (err: any) {
      const friendlyErr = formatFriendlyAiError(err, 'gemini', 'fila-ia');
      healthAlertService
        .notifyOwnerHealthIssue({
          tenantId,
          eventKey: 'ai_api_failure',
          title: 'Falha nas Rotas de IA Configuradas',
          message: `Erro ao consultar provedor de IA para o grupo ${group?.name || 'Sistema'}: ${friendlyErr}. Use o botão "Auto-Corrigir Fila" na aba IA > Chaves.`,
          severity: 'error',
          cooldownMinutes: 20,
        })
        .catch(() => {});
      await logService.record({
        tenantId,
        instanceId: params.instanceId,
        category: 'ai_chat',
        severity: 'error',
        groupJid,
        groupName: group?.name || 'Playground',
        actorJid: senderJid,
        actorName: senderName,
        title: 'Erro ao consultar fila de IA externa',
        actionTaken: 'ai_error',
        details: { error: err?.message || String(err), keySource: keyInfo.source },
      });

      // Fallback automático para a IA Interna Própria NexusMind (0 tokens) para nunca deixar o grupo sem resposta
      if (!params.isPlayground && group?.config.nexusMind?.useInternalBrainFallback !== false) {
        const localBrain = await nexusMindService
          .generateInternalBrainReply({
            tenantId,
            groupJid,
            groupName: group?.name || 'Grupo',
            senderJid,
            senderName,
            isSenderAdmin: params.senderRole === 'ADMIN' || params.senderRole === 'OWNER',
            messageText,
            aiName,
            groupDescription: group?.description || '',
          })
          .catch(() => null);
        if (localBrain?.replyText) {
          return {
            replyText: localBrain.replyText,
            shouldMentionAdmins: false,
            toolsTriggered: ['nexusmind_failover_brain'],
            keySource: 'none',
            providerUsed: 'nexusmind',
            modelUsed: 'nexusmind-local-brain',
            usedFallbackBrain: true,
          };
        }
      }

      return {
        replyText: params.isPlayground
          ? `[ERRO NAS ROTAS DE IA] ${friendlyErr}\n\n💡 Dica: clique em "Executar Raio-X Completo" ou "Auto-Corrigir Fila (Modelos Ativos)" na aba "03.5 · Chaves API & Consumo" para validar suas chaves e priorizar modelos ativos.`
          : '',
        shouldMentionAdmins: false,
        toolsTriggered: [],
        keySource: keyInfo.source,
        providerUsed: 'none',
        modelUsed: 'error',
        usedFallbackBrain: false,
      };
    }
  }

  public evaluatePresentationDeterministic(params: {
    messageText: string;
    requireFields: boolean;
  }): {
    decided: boolean;
    isPresentation: boolean;
    extractedName?: string;
    reason: string;
  } {
    const clean = (params.messageText || '').trim();
    if (clean.length < 12) {
      return {
        decided: true,
        isPresentation: false,
        reason: 'Mensagem curta (< 12 caracteres) — ignorada com 0 tokens.',
      };
    }

    if (GREETING_OR_QUESTION_RE.test(clean) || (clean.endsWith('?') && clean.length < 90)) {
      return {
        decided: true,
        isPresentation: false,
        reason: 'Saudação simples ou pergunta — ignorada com 0 tokens.',
      };
    }

    let score = 0;
    let extractedName: string | undefined;

    const nameMatch = clean.match(
      /(?:me chamo|meu nome [eé]|pode me chamar de|sou o|sou a|nome[:\s]+)\s*([A-ZÀ-Úa-zà-ú][A-Za-zÀ-ú]{1,22})/i
    );
    if (nameMatch?.[1]) {
      score += 2.2;
      extractedName = nameMatch[1].trim();
    } else if (/(?:^|\b)(?:oi,?\s+)?sou\s+([A-ZÀ-Ú][a-zà-ú]{2,20})\b/.test(clean)) {
      const m = clean.match(/(?:^|\b)(?:oi,?\s+)?sou\s+([A-ZÀ-Ú][a-zà-ú]{2,20})\b/);
      if (m?.[1] && !/^(de|da|do|muito|um|uma|novo|nova|aqui)$/i.test(m[1])) {
        score += 1.4;
        extractedName = m[1];
      }
    }

    if (/\b(?:tenho\s+)?(1[4-9]|[2-8][0-9])\s*(?:anos?|y|yo)\b/i.test(clean)) score += 2.0;
    if (
      /\b(?:moro\s+em|sou\s+d[eoa]|cidade|estado|bairro|zona\s+(?:sul|norte|leste|oeste)|sp|rj|mg|rs|ba|pr|sc|pe|ce|df|go|pa|am|es|mt|ms)\b/i.test(
        clean
      )
    ) {
      score += 1.5;
    }
    if (
      /\b(?:trabalho\s+(?:com|como|na|no)|profiss[aã]o|estudante|empreendedor|objetivo|busco|procuro|vim\s+(?:pra|para|aqui)|gosto\s+de|atuo|estudo|curto)\b/i.test(
        clean
      )
    ) {
      score += 1.5;
    }
    if (clean.split(/\r?\n/).filter((l) => l.trim().length > 3).length >= 3) {
      score += 1.0;
    }

    const threshold = params.requireFields ? 3.4 : 2.2;
    if (score >= threshold) {
      return {
        decided: true,
        isPresentation: true,
        extractedName,
        reason: 'Apresentação validada deterministicamente em PT-BR (0 tokens).',
      };
    }

    if (score === 0 && clean.length < 40) {
      return {
        decided: true,
        isPresentation: false,
        reason: 'Sem sinais de apresentação pessoal — ignorada com 0 tokens.',
      };
    }

    return {
      decided: false,
      isPresentation: false,
      extractedName,
      reason: 'Caso intermediário para avaliação complementar.',
    };
  }

  public async evaluatePresentation(params: {
    tenantId: string;
    criteriaPrompt?: string;
    requireFields: boolean;
    senderName: string;
    messageText: string;
    presentationEvalMode?: 'deterministic_zero_token' | 'hybrid_economic' | 'human_review_only' | 'full_ai';
  }): Promise<{
    isPresentation: boolean;
    extractedName?: string;
    reason: string;
    needsHumanReview?: boolean;
    savedByZeroToken?: boolean;
  }> {
    const clean = (params.messageText || '').trim();
    if (clean.length < 12) {
      return { isPresentation: false, reason: 'Mensagem muito curta para ser apresentação.' };
    }

    const mode = params.presentationEvalMode || 'hybrid_economic';
    if (mode !== 'full_ai') {
      const det = this.evaluatePresentationDeterministic({
        messageText: clean,
        requireFields: Boolean(params.requireFields),
      });
      if (det.decided) {
        void aiUsageService.recordSavedEvent({
          tenantId: params.tenantId,
          feature: 'apresentacao',
          tokensSavedEstimate: 420,
          modelUsed: 'deterministic-ptbr-0token',
        });
        return {
          isPresentation: det.isPresentation,
          extractedName: det.extractedName,
          reason: det.reason,
          savedByZeroToken: true,
        };
      }
      if (mode === 'deterministic_zero_token') {
        return {
          isPresentation: false,
          reason: 'Aguardando apresentação mais completa com nome/contexto (modo 0-token ativo).',
          savedByZeroToken: true,
        };
      }
      if (mode === 'human_review_only') {
        return {
          isPresentation: false,
          needsHumanReview: true,
          reason: 'Encaminhada para revisão humana no Controle de Moderação (0 tokens).',
          savedByZeroToken: true,
        };
      }
    }

    try {
      const prompt = `Analise a mensagem enviada por "${params.senderName}" em um grupo de WhatsApp que exige apresentação de novos membros.

Critérios desejados pelo grupo: ${params.criteriaPrompt || 'Nome, cidade/estado ou contexto pessoal genuíno.'}
Exigir múltiplos campos preenchidos: ${params.requireFields ? 'Sim (nome/idade/cidade/interesse ou apresentação clara e genuína)' : 'Flexível (qualquer apresentação pessoal real válida)'}

Mensagem do usuário:
"""
${clean}
"""

Responda APENAS com um JSON válido no formato:
{"isPresentation": boolean, "extractedName": string ou null, "reason": "explicação curta em pt-BR"}`;

      const out = await aiRouterService.executeGeneration({
        tenantId: params.tenantId,
        prompt,
        requireJson: true,
        requireModality: 'json',
        taskTier: 'background_light',
        temperature: 0.1,
      });

      void aiUsageService.recordEvent({
        tenantId: params.tenantId,
        feature: 'apresentacao',
        provider: out.provider,
        routeId: out.routeId,
        modelUsed: out.modelUsed,
        isFreeTier: out.isFreeTier,
        keySource: out.keySource,
        promptChars: prompt.length,
        replyChars: out.text.length,
      });

      const parsed = parseJsonSafe(out.text);
      return {
        isPresentation: Boolean(parsed.isPresentation),
        extractedName: parsed.extractedName || undefined,
        reason: String(parsed.reason || 'Análise semântica concluída.'),
      };
    } catch {
      const lower = clean.toLowerCase();
      const hits = ['nome', 'anos', 'idade', 'moro', 'sou ', 'cidade', 'busco'].filter((s) => lower.includes(s)).length;
      return { isPresentation: hits >= 2, reason: 'Fallback heurístico após indisponibilidade das rotas IA.' };
    }
  }

  public async standardizeGroupRules(params: {
    tenantId: string;
    groupName: string;
    rawDraft: string;
    style?: string;
    presentationMinutes?: number;
    mode?: 'local' | 'ai';
  }): Promise<{ standardizedText: string; summary: string; usedAi?: boolean; savedByZeroToken?: boolean }> {
    const cacheSig = crypto
      .createHash('sha256')
      .update(`${params.groupName}|${params.style || ''}|${params.presentationMinutes || 120}|${params.rawDraft || ''}`)
      .digest('hex');

    if (params.mode === 'local') {
      const localText = buildLocalStandardizedRules(params);
      void aiUsageService.recordSavedEvent({
        tenantId: params.tenantId,
        feature: 'regras_grupo',
        tokensSavedEstimate: 550,
        modelUsed: 'local-rules-formatter',
      });
      return {
        standardizedText: localText,
        summary: `Regras padronizadas instantaneamente (0 tokens) para ${params.groupName}`,
        usedAi: false,
        savedByZeroToken: true,
      };
    }

    const cached = RULES_CACHE.get(cacheSig);
    if (cached && cached.expiresAt > Date.now()) {
      void aiUsageService.recordSavedEvent({
        tenantId: params.tenantId,
        feature: 'regras_grupo',
        tokensSavedEstimate: 550,
        modelUsed: 'rules-cache-0token',
      });
      return {
        standardizedText: cached.text,
        summary: `Regras recuperadas do cache (0 tokens) para ${params.groupName}`,
        usedAi: false,
        savedByZeroToken: true,
      };
    }

    const prompt = `Você é um especialista em gestão de comunidades brasileiras no WhatsApp.
Gere uma DESCRIÇÃO E REGRAS PADRONIZADAS OFICIAIS para o grupo abaixo.

REGRAS OBRIGATÓRIAS DE SAÍDA:
1. O TEXTO DEVE SER 100% EM PORTUGUÊS DO BRASIL (PT-BR). Nunca escreva em inglês.
2. Use formatação nativa limpa para WhatsApp (*negrito* e tópicos numerados/marcadores simples), SEM utilizar nenhum emoji nas mensagens.
3. Estruture em seções claras:
   - Boas-vindas & Propósito do Grupo
   - Regra de Apresentação (mencionar prazo de ${params.presentationMinutes || 120} minutos caso aplicável)
   - Regras de Convivência & Segurança (proibição de links não autorizados, flood, desrespeito e ensinamentos não autorizados)
   - Administração & Suporte
4. Estilo desejado: ${params.style || 'Profissional, claro, acolhedor e firme'}

Nome do Grupo: ${params.groupName}
Rascunho / Pontos informados pelo administrador:
"""
${params.rawDraft || 'Grupo comunitário com foco em respeito, apresentação obrigatória e moderação ativa.'}
"""`;

    try {
      const out = await aiRouterService.executeGeneration({
        tenantId: params.tenantId,
        prompt,
        requireModality: 'text',
        temperature: 0.5,
      });

      const standardizedText = out.text || buildLocalStandardizedRules(params);
      RULES_CACHE.set(cacheSig, { text: standardizedText, expiresAt: Date.now() + 30 * 60_000 });
      void aiUsageService.recordEvent({
        tenantId: params.tenantId,
        feature: 'regras_grupo',
        provider: out.provider,
        routeId: out.routeId,
        modelUsed: out.modelUsed,
        isFreeTier: out.isFreeTier,
        keySource: out.keySource,
        promptChars: prompt.length,
        replyChars: standardizedText.length,
      });
      return {
        standardizedText,
        summary: `Regras padronizadas em PT-BR via ${out.modelUsed} para ${params.groupName}`,
        usedAi: true,
        savedByZeroToken: false,
      };
    } catch {
      const localText = buildLocalStandardizedRules(params);
      return {
        standardizedText: localText,
        summary: `Regras estruturadas localmente para ${params.groupName} (nenhuma rota IA disponível)`,
        usedAi: false,
        savedByZeroToken: true,
      };
    }
  }

  public async transcribeAudioIfFreeRoute(
    tenantId: string,
    audioBuffer: Buffer,
    mimeType: string
  ): Promise<{ text: string; provider: string; modelUsed: string } | null> {
    return await aiRouterService.transcribeAudioWithFreeRoute({ tenantId, audioBuffer, mimeType });
  }

  /**
   * Analisa figurinha/imagem/audio ou texto/link suspeito via Roteador Multi-IA apenas quando
   * o hash ainda NAO existe no Banco Universal e camadas locais nao decidiram.
   */
  public async analyzeMediaOrContentSafety(params: {
    tenantId: string;
    mediaType: 'sticker' | 'image' | 'audio' | 'link' | 'text';
    textContent?: string;
    mimeType?: string;
    mediaBuffer?: Buffer;
    groupName?: string;
  }): Promise<{
    verdict: 'APPROVED' | 'BLOCKED' | 'NEEDS_REVIEW';
    confidence: number;
    category: string;
    reason: string;
    transcription?: string;
  }> {
    try {
      const prompt = `Você é um auditor de segurança e moderação para grupos brasileiros de WhatsApp (Grupo: ${params.groupName || 'Comunidade'}).
Avalie este conteúdo (${params.mediaType}): ${params.textContent || (params.mediaType === 'audio' ? '[Áudio/Mensagem de voz anexado — transcreva e analise o conteúdo falado]' : '[Mídia visual anexada]')}.

Classifique se deve ser:
- "APPROVED": figurinha comum, meme inofensivo, áudio normal de conversa, cumprimento ou texto/link normal seguro.
- "BLOCKED": golpe financeiro, phishing, venda ilegal, pornografia explícita/NSFW grave, gore/violência extrema, discurso de ódio ou divulgação de link malicioso/spam.
- "NEEDS_REVIEW": qualquer dúvida razoável, áudio confuso, duplo sentido forte, link encurtado/desconhecido suspeito, imagem ambígua ou ataque duvidoso. Na dúvida, prefira NEEDS_REVIEW para um humano decidir.

Responda APENAS JSON válido:
{"verdict":"APPROVED"|"BLOCKED"|"NEEDS_REVIEW","confidence":0-100,"category":"clean|scam|nsfw|gore|hate|spam|uncertain","reason":"explicação curta em PT-BR","transcription":"transcrição curta se for audio, senão string vazia"}`;

      const hasImage = Boolean(
        params.mediaBuffer && params.mediaBuffer.length > 0 && params.mimeType && params.mediaType !== 'audio'
      );
      const hasAudio = Boolean(
        params.mediaBuffer && params.mediaBuffer.length > 0 && params.mimeType && params.mediaType === 'audio'
      );

      const out = await aiRouterService.executeGeneration({
        tenantId: params.tenantId,
        prompt,
        requireJson: true,
        requireModality: hasAudio ? 'audio' : hasImage ? 'vision' : 'json',
        imagePart: hasImage
          ? { mimeType: params.mimeType!, base64: params.mediaBuffer!.toString('base64') }
          : undefined,
        audioPart: hasAudio
          ? { mimeType: params.mimeType!, buffer: params.mediaBuffer! }
          : undefined,
        temperature: 0.1,
      });

      void aiUsageService.recordEvent({
        tenantId: params.tenantId,
        feature: 'moderacao',
        provider: out.provider,
        routeId: out.routeId,
        modelUsed: out.modelUsed,
        isFreeTier: out.isFreeTier,
        keySource: out.keySource,
        promptChars: prompt.length + (hasImage ? 1024 : 0),
        replyChars: out.text.length,
      });

      const parsed = parseJsonSafe(out.text);
      const confidence = Math.min(100, Math.max(0, Number(parsed.confidence || 50)));
      let verdict: 'APPROVED' | 'BLOCKED' | 'NEEDS_REVIEW' =
        parsed.verdict === 'BLOCKED' || parsed.verdict === 'APPROVED' ? parsed.verdict : 'NEEDS_REVIEW';

      // Politica de seguranca: se a IA nao tiver alta conviccao (>= 85%), encaminha aos admins
      if (confidence < 85 && verdict !== 'APPROVED') {
        verdict = 'NEEDS_REVIEW';
      } else if (confidence < 78) {
        verdict = 'NEEDS_REVIEW';
      }

      return {
        verdict,
        confidence,
        category: String(parsed.category || 'uncertain'),
        reason: String(parsed.reason || 'Análise automática concluída.'),
        transcription: parsed.transcription ? String(parsed.transcription) : undefined,
      };
    } catch {
      return {
        verdict: 'NEEDS_REVIEW',
        confidence: 35,
        category: 'uncertain',
        reason: 'Nenhuma rota compatível disponível no momento — encaminhado por segurança para revisão manual.',
      };
    }
  }

  public async runCustomPrompt(params: {
    tenantId: string;
    prompt: string;
    systemInstruction?: string;
    cacheKey?: string;
    cacheTtlSeconds?: number;
    fallbackGroupContext?: {
      groupJid: string;
      groupName: string;
      senderJid: string;
      senderName: string;
      isSenderAdmin: boolean;
      messageText: string;
    };
  }): Promise<string> {
    const ttlMs = Math.max(30, Number(params.cacheTtlSeconds || 300)) * 1000;
    const effectiveCacheKey =
      params.cacheKey ||
      `${params.tenantId}:${crypto
        .createHash('sha256')
        .update(`${params.systemInstruction || ''}|${params.prompt}`)
        .digest('hex')}`;

    const cached = CUSTOM_PROMPT_CACHE.get(effectiveCacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      void aiUsageService.recordSavedEvent({
        tenantId: params.tenantId,
        feature: params.cacheKey?.startsWith('resumo:') ? 'resumo' : 'chat_grupo',
        tokensSavedEstimate: 480,
        modelUsed: 'prompt-ttl-cache',
      });
      return cached.reply;
    }

    try {
      const out = await aiRouterService.executeGeneration({
        tenantId: params.tenantId,
        prompt: params.prompt,
        systemInstruction:
          params.systemInstruction || 'Responda de forma clara em Português do Brasil, sem emojis.',
        temperature: 0.55,
        requireModality: 'text',
      });

      if (out.text) {
        if (CUSTOM_PROMPT_CACHE.size >= 400) {
          const oldest = CUSTOM_PROMPT_CACHE.keys().next().value;
          if (oldest) CUSTOM_PROMPT_CACHE.delete(oldest);
        }
        CUSTOM_PROMPT_CACHE.set(effectiveCacheKey, {
          reply: out.text,
          expiresAt: Date.now() + ttlMs,
        });
      }

      void aiUsageService.recordEvent({
        tenantId: params.tenantId,
        feature: params.cacheKey?.startsWith('resumo:') ? 'resumo' : 'workflow',
        provider: out.provider,
        routeId: out.routeId,
        modelUsed: out.modelUsed,
        isFreeTier: out.isFreeTier,
        keySource: out.keySource,
        promptChars: params.prompt.length + (params.systemInstruction?.length || 0),
        replyChars: out.text.length,
      });

      return out.text;
    } catch (err: any) {
      if (params.fallbackGroupContext) {
        const fb = await nexusMindService
          .generateInternalBrainReply({
            tenantId: params.tenantId,
            groupJid: params.fallbackGroupContext.groupJid,
            groupName: params.fallbackGroupContext.groupName,
            senderJid: params.fallbackGroupContext.senderJid,
            senderName: params.fallbackGroupContext.senderName,
            isSenderAdmin: params.fallbackGroupContext.isSenderAdmin,
            messageText: params.fallbackGroupContext.messageText,
          })
          .catch(() => null);
        if (fb?.replyText) return fb.replyText;
      }
      throw err;
    }
  }

  /** Gera JSON estruturado via Roteador Multi-IA com failover ilimitado e contabilização. */
  public async generateJsonWithFallback(params: {
    tenantId: string;
    prompt: string;
    systemInstruction?: string;
    temperature?: number;
    feature?: AiUsageFeature;
    groupJid?: string | null;
  }): Promise<
    | { ok: true; data: any; keySource: 'tenant_byok' | 'platform_global'; modelUsed?: string; provider?: string }
    | { ok: false; error: string }
  > {
    try {
      const out = await aiRouterService.executeGeneration({
        tenantId: params.tenantId,
        prompt: params.prompt,
        systemInstruction: params.systemInstruction,
        temperature: params.temperature ?? 0.5,
        requireJson: true,
        requireModality: 'json',
      });
      if (out.keySource === 'platform_global') {
        await tenantService.incrementAiUsage(params.tenantId).catch(() => {});
      }
      void aiUsageService.recordEvent({
        tenantId: params.tenantId,
        feature: params.feature || 'config_advisor',
        provider: out.provider,
        routeId: out.routeId,
        modelUsed: out.modelUsed,
        isFreeTier: out.isFreeTier,
        keySource: out.keySource,
        groupJid: params.groupJid || null,
        promptChars: params.prompt.length,
        replyChars: out.text.length,
      });
      const parsed = parseJsonSafe(out.text);
      return {
        ok: true,
        data: parsed,
        keySource: out.keySource,
        modelUsed: out.modelUsed,
        provider: out.provider,
      };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Erro ao consultar rotas de IA.' };
    }
  }

  /**
   * Gera uma descrição profissional completa para Grupo ou Comunidade WhatsApp (com fallback local 0-tokens).
   */
  public async generateGroupDescription(params: {
    tenantId: string;
    groupName: string;
    communityName?: string | null;
    category?: string;
    style?: 'executivo' | 'acolhedor' | 'divulgacao_links' | 'vendas' | 'gamer_descontraido' | 'comunidade_vip';
    extraContext?: string;
    nightSchedule?: string | null;
    presentationMinutes?: number | null;
    allowLinks?: boolean;
    mode?: 'ai' | 'local';
  }): Promise<{ description: string; source: 'ai' | 'local' }> {
    const style = params.style || 'acolhedor';
    const buildLocal = () => {
      const headerByStyle: Record<string, string> = {
        executivo: `📌 *${params.groupName.toUpperCase()}* — Espaço Oficial`,
        acolhedor: `✨ *BEM-VINDO(A) AO ${params.groupName.toUpperCase()}!*`,
        divulgacao_links: `🔗 *${params.groupName.toUpperCase()} — CENTRAL DE DIVULGAÇÃO & LINKS*`,
        vendas: `🛍️ *${params.groupName.toUpperCase()} — OFERTAS & ATENDIMENTO OFICIAL*`,
        gamer_descontraido: `🎮 *${params.groupName.toUpperCase()} — RESENHA, JOGOS & COMUNIDADE*`,
        comunidade_vip: `👑 *${params.groupName.toUpperCase()} — ÁREA VIP EXCLUSIVA*`,
      };
      const rulesByStyle: Record<string, string[]> = {
        divulgacao_links: [
          '1. Divulgue seus grupos/links com educação e sem flood repetitivo.',
          '2. Proibido conteúdo ilegal, golpes, phishing, NSFW ou travazap.',
          '3. Respeite o intervalo entre postagens e as diretrizes da comunidade.',
        ],
        vendas: [
          '1. Ofertas e links externos de terceiros não autorizados são removidos automaticamente.',
          '2. Dúvidas sobre produtos, entregas e PIX podem ser enviadas diretamente no chat.',
          '3. Mantenha respeito total com clientes e equipe de atendimento.',
        ],
        gamer_descontraido: [
          '1. Zueira saudável liberada — ofensas pesadas, preconceito e spam dão ban.',
          '2. Use `!menu` para abrir jogos, figurinhas, economia Gold e ranking do grupo.',
          '3. Proibido links suspeitos ou divulgação sem autorização dos admins.',
        ],
        comunidade_vip: [
          '1. Conteúdo exclusivo para membros ativos — proibido vazar links ou materiais.',
          '2. Mantenha o foco nas trocas de alto valor e networking respeitoso.',
          '3. Dúvidas ou denúncias? Use `!reportar` ou chame a equipe de administração.',
        ],
        executivo: [
          '1. Comunicação objetiva, respeitosa e alinhada ao tema do grupo.',
          '2. Proibido spam, correntes, mídias irrelevantes e links não autorizados.',
          '3. Em caso de dúvida ou suporte, digite `!menu` ou mencione um administrador.',
        ],
        acolhedor: [
          '1. Respeito mútuo acima de tudo — acolha novos participantes.',
          params.allowLinks
            ? '2. Links permitidos apenas quando agregam valor e sem spam.'
            : '2. Proibido spam, flood e links externos não autorizados.',
          '3. Precisa de ajuda ou quer denunciar algo? Digite `!menu` ou `!reportar`.',
        ],
      };

      const lines = [
        headerByStyle[style] || headerByStyle.acolhedor,
        params.communityName ? `Comunidade: *${params.communityName}*` : '',
        '',
        params.extraContext ? `📝 *Sobre:* ${params.extraContext.trim()}` : '',
        '',
        '*📋 Regras Essenciais:*',
        ...(rulesByStyle[style] || rulesByStyle.acolhedor),
        params.presentationMinutes
          ? `\n👋 *Apresentação:* Novos membros têm até *${params.presentationMinutes} min* para se apresentar.`
          : '',
        params.nightSchedule ? `🌙 *Horário Noturno:* ${params.nightSchedule}` : '',
        '',
        '🤖 *Atalhos úteis:* Digite `!menu` para abrir o painel interativo do grupo ou `!regras` a qualquer momento.',
      ]
        .filter((l, idx, arr) => !(l === '' && arr[idx - 1] === ''))
        .join('\n')
        .trim();
      return lines;
    };

    if (params.mode === 'local') {
      return { description: buildLocal(), source: 'local' };
    }

    try {
      const prompt = [
        `Crie uma descrição profissional e atraente para o grupo de WhatsApp "${params.groupName}".`,
        params.communityName ? `Comunidade pai: ${params.communityName}` : '',
        `Estilo desejado: ${style}`,
        params.category ? `Categoria: ${params.category}` : '',
        params.extraContext ? `Contexto/Diferenciais informados pelo admin: ${params.extraContext}` : '',
        params.presentationMinutes ? `Prazo de apresentação: ${params.presentationMinutes} minutos` : '',
        params.nightSchedule ? `Horário do Modo Noturno: ${params.nightSchedule}` : '',
        `Links externos permitidos? ${params.allowLinks ? 'Sim (com moderação anti-spam)' : 'Não'}`,
        `Inclua menção natural ao comando !menu (Mini-App interativo) e !reportar. Máximo 900 caracteres, formatação limpa de WhatsApp (*negrito*, listas curtas). Retorne APENAS o texto final da descrição.`,
      ]
        .filter(Boolean)
        .join('\n');

      const aiText = await this.runCustomPrompt({
        tenantId: params.tenantId,
        prompt,
        systemInstruction:
          'Você é um especialista em comunidades WhatsApp em Português do Brasil. Escreva descrições claras, organizadas, legíveis no celular e prontas para colar no WhatsApp.',
      });

      if (aiText && aiText.trim().length >= 40) {
        const cleanDesc = aiText.trim();
        if (cleanDesc.length <= 2000) {
          return { description: cleanDesc, source: 'ai' };
        }
        const sliced = cleanDesc.slice(0, 2000);
        const cutAt = Math.max(sliced.lastIndexOf('\n'), sliced.lastIndexOf('. '));
        return { description: (cutAt > 600 ? sliced.slice(0, cutAt + 1) : sliced).trim(), source: 'ai' };
      }
    } catch {
      // fallback local determinístico
    }

    return { description: buildLocal(), source: 'local' };
  }
}

export const fridayEngine = new FridayEngine();
