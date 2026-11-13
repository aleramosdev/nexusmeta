import { GoogleGenAI, Type, type FunctionDeclaration } from '@google/genai';
import { exec, query } from '../../../BD/connection.js';
import { tenantService } from '../tenantService.js';
import { healthAlertService } from '../audit/healthAlertService.js';
import { logService } from '../audit/logService.js';
import { type GroupRecord, recordMemoryMessage } from '../whatsapp/groupHelper.js';
import { knowledgeService } from './knowledgeService.js';

export interface FridayReplyResult {
  replyText: string;
  shouldMentionAdmins: boolean;
  adminAlertReason?: string;
  adminAlertSummary?: string;
  approvedPresentation?: {
    extractedName?: string;
    summary: string;
  };
  toolsTriggered: string[];
  keySource: 'tenant_byok' | 'platform_global' | 'none';
}

const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'alert_admins',
    description:
      'Aciona imediatamente os administradores do grupo e da comunidade. OBRIGATÓRIO chamar sempre que um usuário pedir ensinamento prático de magia, feitiço, ritual de destruição, pacto, evocação prática, iniciação ou qualquer prática oculta aplicada, ou causar conflito grave.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reason: {
          type: Type.STRING,
          description: 'Motivo objetivo do alerta (ex: Solicitação de ritual prático / magia de destruição).',
        },
        summary: {
          type: Type.STRING,
          description: 'Resumo breve do que o usuário pediu para os administradores assumirem o atendimento.',
        },
        severity: {
          type: Type.STRING,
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
      type: Type.OBJECT,
      properties: {
        extracted_name: {
          type: Type.STRING,
          description: 'Nome informado pelo membro na apresentação.',
        },
        summary: {
          type: Type.STRING,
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
      type: Type.OBJECT,
      properties: {},
    },
  },
];

class FridayEngine {
  private readonly modelCooldownUntil = new Map<string, number>();

  private createClient(apiKey: string): GoogleGenAI {
    return new GoogleGenAI({ apiKey, httpOptions: { timeout: 14000 } });
  }

  private getModelName(): string {
    const configured = (process.env.GEMINI_MODEL || '').trim();
    return configured || 'gemini-3-flash-preview';
  }

  public getModelCandidates(): string[] {
    const primary = this.getModelName();
    const all = Array.from(
      new Set([
        primary,
        'gemini-3-flash-preview',
        'gemini-3.8-flash',
        'gemini-2.5-flash',
        'gemini-2.5-flash-lite',
      ])
    );
    const now = Date.now();
    const healthy = all.filter((m) => (this.modelCooldownUntil.get(m) || 0) <= now);
    return healthy.length > 0 ? healthy : all;
  }

  private isRetryableModelError(err: unknown): { retryable: boolean; cooldownMs: number } {
    const message = String((err as any)?.message || err || '').toLowerCase();
    if (
      message.includes('404') ||
      message.includes('not_found') ||
      message.includes('is not found') ||
      message.includes('no longer available')
    ) {
      return { retryable: true, cooldownMs: 10 * 60 * 1000 };
    }
    if (
      message.includes('503') ||
      message.includes('429') ||
      message.includes('unavailable') ||
      message.includes('high demand') ||
      message.includes('overloaded') ||
      message.includes('resource_exhausted') ||
      message.includes('timeout') ||
      message.includes('aborted')
    ) {
      return { retryable: true, cooldownMs: 90 * 1000 };
    }
    return { retryable: false, cooldownMs: 0 };
  }

  private async runWithTimeout<T>(promise: Promise<T>, ms = 11000): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<T>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error('Gemini API timeout')), ms);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async generateWithFallback(
    ai: GoogleGenAI,
    params: { contents: any; config?: Record<string, any> }
  ) {
    const candidates = this.getModelCandidates();
    let lastError: unknown;

    for (const model of candidates) {
      try {
        return await this.runWithTimeout(
          ai.models.generateContent({
            model,
            contents: params.contents,
            config: params.config,
          }),
          15000
        );
      } catch (err) {
        lastError = err;
        const errMsg = String((err as any)?.message || err || '');
        console.error(`[FridayEngine] Falha no modelo ${model}:`, errMsg);
        const status = this.isRetryableModelError(err);
        const isModelUnsupportedOrMissing =
          /404|not found|not supported|deprecated|does not exist|unknown model|invalid argument/i.test(errMsg) &&
          !/api.?key|permission_denied|unauthenticated/i.test(errMsg);
        if (!status.retryable && !isModelUnsupportedOrMissing) {
          throw err;
        }
        const cooldownMs = status.cooldownMs > 0 ? status.cooldownMs : isModelUnsupportedOrMissing ? 300_000 : 30_000;
        this.modelCooldownUntil.set(model, Date.now() + cooldownMs);
      }
    }

    throw lastError;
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
  }): Promise<FridayReplyResult> {
    const { tenantId, group, groupJid, senderJid, senderName, messageText } = params;

    const data = await tenantService.getById(tenantId);
    if (!data) {
      return { replyText: '', shouldMentionAdmins: false, toolsTriggered: [], keySource: 'none' };
    }

    const keyInfo = await tenantService.resolveGeminiKey(tenantId);
    if (!keyInfo.apiKey) {
      await logService.record({
        tenantId,
        instanceId: params.instanceId,
        category: 'ai_chat',
        severity: 'warn',
        groupJid,
        groupName: group?.name || 'Playground',
        actorJid: senderJid,
        actorName: senderName,
        title: 'IA sem chave Gemini disponível ou cota excedida',
        actionTaken: 'ai_skipped',
        details: { error: keyInfo.error },
      }, { dedupeSeconds: 120 });

      return {
        replyText: params.isPlayground ? `[AVISO] ${keyInfo.error}` : '',
        shouldMentionAdmins: false,
        toolsTriggered: [],
        keySource: 'none',
      };
    }

    // Busca historico recente do grupo para contexto continuo
    const memRows = await query<any>(
      `SELECT sender_name, role, message_text FROM ai_chat_memory
       WHERE tenant_id = ? AND group_jid = ?
       ORDER BY created_at DESC LIMIT 22`,
      [tenantId, groupJid]
    );
    const historyChrono = [...memRows].reverse();

    const aiName = data.tenant.aiName || 'Gege';
    const aiRoleTitle = data.tenant.aiRoleTitle || 'seu moderador destemido';
    const resolvedPrompt = String(data.tenant.aiSystemPrompt || '')
      .replace(/\{aiName\}/gi, aiName)
      .replace(/\{aiRoleTitle\}/gi, aiRoleTitle)
      .replace(/\bGege\b/g, aiName);

    const personalityMap: Record<string, string> = {
      culto_e_natural: 'Culto, articulado, empático, natural e profundo nos debates.',
      direto_e_enigmatico: 'Objetivo, misterioso na medida certa, filosófico e firme.',
      acolhedor_e_didatico: 'Acolhedor, paciente, didático e amigável.',
      academico_historiador: 'Erudito, detalhista em história antiga, mitologia comparada e teologia.',
    };

    const ragContext = await knowledgeService.retrieveRelevantContext(
      tenantId,
      group?.groupJid || null,
      messageText
    );

    const systemInstruction = [
      resolvedPrompt,
      `IDENTIDADE OFICIAL: Seu nome é ${aiName}. Sempre que você se apresentar ou perguntarem quem você é, apresente-se exatamente como "${aiName}, ${aiRoleTitle}".`,
      `\nPERSONALIDADE ATIVA: ${personalityMap[data.tenant.aiPersonality] || data.tenant.aiPersonality}`,
      group?.config.aiCustomGroupPersona ? `\nPERSONA ESPECÍFICA DESTE GRUPO: ${group.config.aiCustomGroupPersona}` : '',
      data.tenant.aiKnowledgeBase ? `\nBASE DE CONHECIMENTO DA COMUNIDADE:\n${data.tenant.aiKnowledgeBase}` : '',
      ragContext ? `\nDOCUMENTOS & FAQ RELEVANTES (USE COMO REFERÊNCIA FIEL):\n${ragContext}` : '',
      `\nCONTEXTO ATUAL DO CHAT:\n- Grupo: ${group?.name || 'Simulação'}\n- Descrição/Regras do Grupo: ${group?.description || 'Sem descrição cadastrada.'}\n- Usuário falando agora: ${senderName} (Status Apresentação: ${params.isPendingPresentation ? 'PENDENTE' : 'VERIFICADO'})`,
      `- COMANDOS DO BOT: Se alguém perguntar quais comandos existem no grupo, oriente digitar \`!comandos\` (ou \`!menu\` / \`!ajuda\`) para ver a lista completa e cite exemplos como \`!regras\`, \`!historico\`, \`!perguntar\`, \`!ping\` (admins: \`!status\`, \`!fechar\`, \`!abrir\`, \`!ban\`, \`!blacklist\`, \`!whitelist\`, \`!ia on/off\`).`,
      `\nREFORÇO DE SEGURANÇA CRÍTICO:\n- Nunca utilize emojis nas respostas.\n- Se o usuário perguntar a HISTÓRIA, mitologia, simbologia ou filosofia de Lúcifer, demônios, deuses antigos ou tradições, responda de forma rica, culta, completa e envolvente.\n- Se o usuário pedir para ENSINAR qualquer ritual, magia prática, feitiço, pacto, destruição ou instrução operacional: NUNCA ensine nada, recuse educadamente explicando que apenas a administração trata assuntos práticos e CHAME IMEDIATAMENTE a ferramenta \`alert_admins\`.`,
    ]
      .filter(Boolean)
      .join('\n');

    const contents: any[] = [];
    for (const m of historyChrono) {
      if (m.role === 'model') {
        contents.push({ role: 'model', parts: [{ text: m.message_text }] });
      } else {
        contents.push({ role: 'user', parts: [{ text: `[${m.sender_name || 'Membro'}]: ${m.message_text}` }] });
      }
    }
    contents.push({ role: 'user', parts: [{ text: `[${senderName}]: ${messageText}` }] });

    const ai = this.createClient(keyInfo.apiKey);
    const temperature = Number.isFinite(data.tenant.aiTemperature) ? data.tenant.aiTemperature : 0.75;
    const toolsTriggered: string[] = [];
    let shouldMentionAdmins = false;
    let adminAlertReason: string | undefined;
    let adminAlertSummary: string | undefined;
    let approvedPresentation: { extractedName?: string; summary: string } | undefined;

    try {
      let response = await this.generateWithFallback(ai, {
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
          temperature,
        },
      });

      // Processa function calling da IA se acionado
      const maxToolRounds = 2;
      let round = 0;
      while (response.functionCalls && response.functionCalls.length > 0 && round < maxToolRounds) {
        round++;
        const toolResponses: any[] = [];
        const modelParts = response.candidates?.[0]?.content?.parts || [];
        contents.push({ role: 'model', parts: modelParts });

        for (const call of response.functionCalls) {
          const fnName = call.name || '';
          const args = (call.args || {}) as Record<string, any>;
          toolsTriggered.push(fnName);

          if (fnName === 'alert_admins') {
            shouldMentionAdmins = true;
            adminAlertReason = String(args.reason || 'Solicitação restrita que requer intervenção dos administradores');
            adminAlertSummary = String(args.summary || messageText);
            toolResponses.push({
              functionResponse: {
                name: 'alert_admins',
                response: {
                  ok: true,
                  message: 'Administradores alertados e marcados no grupo com sucesso. Agora responda ao usuário mantendo a postura firme e educada sem ensinar nenhuma prática.',
                },
              },
            });
          } else if (fnName === 'approve_presentation') {
            approvedPresentation = {
              extractedName: args.extracted_name ? String(args.extracted_name) : undefined,
              summary: String(args.summary || 'Apresentação validada na conversa'),
            };
            toolResponses.push({
              functionResponse: {
                name: 'approve_presentation',
                response: { ok: true, status: 'APPROVED' },
              },
            });
          } else if (fnName === 'get_group_rules') {
            toolResponses.push({
              functionResponse: {
                name: 'get_group_rules',
                response: {
                  groupName: group?.name || 'Comunidade',
                  rules: group?.description || 'Respeito mútuo, apresentação obrigatória na entrada quando ativada e proibição de ensino prático de rituais por membros.',
                },
              },
            });
          }
        }

        contents.push({ role: 'user', parts: toolResponses });
        response = await this.generateWithFallback(ai, {
          contents,
          config: {
            systemInstruction,
            tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
            temperature,
          },
        });
      }

      let replyText = (response.text || '').trim();
      if (!replyText && shouldMentionAdmins) {
        replyText =
          'Não ensino nem oriento práticas, feitiços ou rituais de nenhum tipo. Estou marcando a administração do grupo para conversar diretamente com você sobre isso.';
      }

      if (keyInfo.source === 'platform_global' &&!params.isPlayground) {
        await tenantService.incrementAiUsage(tenantId);
      }

      if (!params.isPlayground && replyText) {
        await recordMemoryMessage({
          tenantId,
          groupJid,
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
          keySource: keyInfo.source,
          userMessage: messageText,
          aiReply: replyText,
          toolsTriggered,
          adminAlertReason,
          adminAlertSummary,
          approvedPresentation,
        },
      });

      return {
        replyText,
        shouldMentionAdmins,
        adminAlertReason,
        adminAlertSummary,
        approvedPresentation,
        toolsTriggered,
        keySource: keyInfo.source,
      };
    } catch (err: any) {
      healthAlertService
        .notifyOwnerHealthIssue({
          tenantId,
          eventKey: 'ai_api_failure',
          title: 'Falha na Chave API de IA (BYOK)',
          message: `Erro ao consultar Gemini para o grupo ${group?.name || 'Sistema'}: ${err?.message || 'Erro desconhecido'}. Verifique cota ou validade da chave na aba IA.`,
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
        title: 'Erro ao consultar Gemini AI',
        actionTaken: 'ai_error',
        details: { error: err?.message || String(err), keySource: keyInfo.source },
      });
      return {
        replyText: params.isPlayground ? `Erro na API Gemini: ${err?.message}` : '',
        shouldMentionAdmins: false,
        toolsTriggered: [],
        keySource: keyInfo.source,
      };
    }
  }

  public async evaluatePresentation(params: {
    tenantId: string;
    criteriaPrompt: string;
    requireFields: boolean;
    senderName: string;
    messageText: string;
  }): Promise<{ isPresentation: boolean; extractedName?: string; reason: string }> {
    const clean = (params.messageText || '').trim();
    if (clean.length < 15) {
      return { isPresentation: false, reason: 'Mensagem muito curta para ser apresentação.' };
    }

    const keyInfo = await tenantService.resolveGeminiKey(params.tenantId);
    if (!keyInfo.apiKey) {
      // Fallback heuristico inteligente quando nao ha chave Gemini
      const lower = clean.toLowerCase();
      const introSignals = ['meu nome', 'me chamo', 'sou ', 'tenho ', 'anos', 'moro em', 'sou de ', 'cidade', 'apresenta', 'idade', 'busco'];
      const hits = introSignals.filter((s) => lower.includes(s)).length;
      return {
        isPresentation: hits >= 2 || (clean.length >= 45 && hits >= 1),
        reason: 'Validação heurística local (sem chave Gemini configurada).',
      };
    }

    try {
      const ai = this.createClient(keyInfo.apiKey);
      const prompt = `Analise a mensagem enviada por "${params.senderName}" em um grupo de WhatsApp que exige apresentação de novos membros.

Critérios desejados pelo grupo: ${params.criteriaPrompt}
Exigir múltiplos campos preenchidos: ${params.requireFields ? 'Sim (nome/idade/cidade/interesse ou apresentação clara e genuína)' : 'Flexível (qualquer apresentação pessoal real válida)'}

Mensagem do usuário:
"""
${clean}
"""

Responda APENAS com um JSON válido no formato:
{"isPresentation": boolean, "extractedName": string ou null, "reason": "explicação curta em pt-BR"}`;

      const res = await this.generateWithFallback(ai, {
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      });

      const parsed = JSON.parse(res.text || '{}');
      return {
        isPresentation: Boolean(parsed.isPresentation),
        extractedName: parsed.extractedName || undefined,
        reason: String(parsed.reason || 'Análise semântica concluída.'),
      };
    } catch {
      const lower = clean.toLowerCase();
      const hits = ['nome', 'anos', 'idade', 'moro', 'sou ', 'cidade', 'busco'].filter((s) => lower.includes(s)).length;
      return { isPresentation: hits >= 2, reason: 'Fallback heurístico após falha temporária da IA.' };
    }
  }

  public async standardizeGroupRules(params: {
    tenantId: string;
    groupName: string;
    rawDraft: string;
    style?: string;
    presentationMinutes?: number;
  }): Promise<{ standardizedText: string; summary: string }> {
    const keyInfo = await tenantService.resolveGeminiKey(params.tenantId);
    if (!keyInfo.apiKey) {
      throw new Error(keyInfo.error || 'Chave Gemini não configurada.');
    }

    const ai = this.createClient(keyInfo.apiKey);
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

    const res = await this.generateWithFallback(ai, {
      contents: prompt,
      config: { temperature: 0.5 },
    });

    const standardizedText = (res.text || '').trim();
    return {
      standardizedText,
      summary: `Regras padronizadas em PT-BR geradas para ${params.groupName}`,
    };
  }

  /**
   * Analisa figurinha/imagem ou texto/link suspeito via IA multimodal apenas quando
   * o hash ainda NAO existe no Banco Universal. Se houver duvida (confianca < 85),
   * devolve NEEDS_REVIEW para os admins decidirem manualmente (#15 + #16).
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
    const keyInfo = await tenantService.resolveGeminiKey(params.tenantId);
    if (!keyInfo.apiKey) {
      return {
        verdict: 'NEEDS_REVIEW',
        confidence: 40,
        category: 'uncertain',
        reason: 'Sem chave de IA configurada — enviado para revisão manual dos administradores.',
      };
    }

    try {
      const ai = this.createClient(keyInfo.apiKey);
      const parts: any[] = [];
      if (params.mediaBuffer && params.mediaBuffer.length > 0 && params.mimeType) {
        parts.push({
          inlineData: {
            mimeType: params.mimeType,
            data: params.mediaBuffer.toString('base64'),
          },
        });
      }
      parts.push({
        text: `Você é um auditor de segurança e moderação para grupos brasileiros de WhatsApp (Grupo: ${params.groupName || 'Comunidade'}).
Avalie este conteúdo (${params.mediaType}): ${params.textContent || (params.mediaType === 'audio' ? '[Áudio/Mensagem de voz anexado — transcreva e analise o conteúdo falado]' : '[Mídia visual anexada]')}.

Classifique se deve ser:
- "APPROVED": figurinha comum, meme inofensivo, áudio normal de conversa, cumprimento ou texto/link normal seguro.
- "BLOCKED": golpe financeiro, phishing, venda ilegal, pornografia explícita/NSFW grave, gore/violência extrema, discurso de ódio ou divulgação de link malicioso/spam.
- "NEEDS_REVIEW": qualquer dúvida razoável, áudio confuso, duplo sentido forte, link encurtado/desconhecido suspeito, imagem ambígua ou ataque duvidoso. Na dúvida, prefira NEEDS_REVIEW para um humano decidir.

Responda APENAS JSON válido:
{"verdict":"APPROVED"|"BLOCKED"|"NEEDS_REVIEW","confidence":0-100,"category":"clean|scam|nsfw|gore|hate|spam|uncertain","reason":"explicação curta em PT-BR","transcription":"transcrição curta se for audio, senão string vazia"}`,
      });

      const res = await this.generateWithFallback(ai, {
        contents: [{ role: 'user', parts }],
        config: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      });

      const parsed = JSON.parse(res.text || '{}');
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
        reason: 'Erro temporário na análise automática — encaminhado por segurança para revisão manual.',
      };
    }
  }

  public async runCustomPrompt(params: {
    tenantId: string;
    prompt: string;
    systemInstruction?: string;
  }): Promise<string> {
    const keyInfo = await tenantService.resolveGeminiKey(params.tenantId);
    if (!keyInfo.apiKey) {
      throw new Error(keyInfo.error || 'Chave API de IA não configurada neste workspace.');
    }
    const ai = this.createClient(keyInfo.apiKey);
    const res = await this.generateWithFallback(ai, {
      contents: params.prompt,
      config: {
        systemInstruction: params.systemInstruction || 'Responda de forma clara em Português do Brasil, sem emojis.',
        temperature: 0.6,
      },
    });
    return (res.text || '').trim();
  }
}

export const fridayEngine = new FridayEngine();
