import { v4 as uuidv4 } from 'uuid';
import { automationRepository } from '../../repositories/automationRepository.js';
import {
  communityEngagementRepository,
  type StudySessionRow,
} from '../../repositories/communityEngagementRepository.js';
import { socialGamesRepository } from '../../repositories/socialGamesRepository.js';
import { aiRouterService } from '../ai/aiRouterService.js';
import { tokenizePtBr } from '../ai/knowledgeService.js';
import { nexusMindService } from '../ai/nexusMindService.js';
import { logService } from '../audit/logService.js';
import { botSafetyGuardService } from './botSafetyGuardService.js';
import { economyService } from './economyService.js';
import { formatMentionTag, type GroupRecord, mergeGroupConfig } from './groupHelper.js';
import { xpForNextLevel } from './levelingService.js';
import { sendQueue } from './sendQueue.js';
import type { ResolveGroupSocketFn } from './groupScheduler.js';

interface StudyParticipantEntry {
  jid: string;
  name: string;
  excerpt: string;
  rewarded: boolean;
  repliedAt: string;
}

const STYLE_INSTRUCTIONS: Record<string, string> = {
  acolhedor_profundo: 'Tom acolhedor, reflexivo, envolvente e didático, incentivando a troca respeitosa de experiências.',
  academico_pratico: 'Tom claro, embasado, histórico/técnico e conectado com exemplos práticos do dia a dia.',
  debate_provocativo: 'Tom dinâmico e instigante, apresentando dois pontos de vista para estimular debate saudável.',
  quiz_interativo: 'Tom leve e participativo, combinando explicação curta com perguntas desafiadoras para testar a visão do grupo.',
};

function getZoneClock(timezone: string): { dateStr: string; hhmm: string; weekday: number } {
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      weekday: 'short',
    }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value || '2026';
    const mo = parts.find((p) => p.type === 'month')?.value || '01';
    const d = parts.find((p) => p.type === 'day')?.value || '01';
    const hhRaw = parts.find((p) => p.type === 'hour')?.value || '12';
    const hh = hhRaw === '24' ? '00' : hhRaw;
    const mm = parts.find((p) => p.type === 'minute')?.value || '00';
    const wdMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const wdStr = parts.find((p) => p.type === 'weekday')?.value || 'Mon';
    return { dateStr: `${y}-${mo}-${d}`, hhmm: `${hh}:${mm}`, weekday: wdMap[wdStr] ?? now.getDay() };
  } catch {
    const d = new Date();
    return {
      dateStr: d.toISOString().slice(0, 10),
      hhmm: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
      weekday: d.getDay(),
    };
  }
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function buildFallbackStudy(theme: string, groupName: string, questionsCount: number): {
  title: string;
  body: string;
  questions: string[];
} {
  const cleanTheme = theme || groupName || 'Nossa Comunidade';
  const allQuestions = [
    `Qual foi a descoberta ou experiência mais marcante que você já teve relacionada a *${cleanTheme}*?`,
    `Qual erro ou mito mais comum você vê as pessoas cometendo quando começam a estudar *${cleanTheme}*?`,
    `Se você pudesse indicar apenas um hábito ou princípio essencial sobre *${cleanTheme}* para quem chegou hoje, qual seria?`,
  ];
  return {
    title: `Fundamentos & Olhar Prático em ${cleanTheme}`,
    body:
      `Todo grupo forte cresce quando transforma curiosidade em conversa de verdade. ` +
      `Hoje vamos abrir um momento especial de estudo e troca sobre *${cleanTheme}*: ` +
      `observar a base teórica, trocar percepções reais e ouvir diferentes caminhos de quem vive o tema no dia a dia.\n\n` +
      `Não existe resposta "perfeita" — o valor está em compartilhar como você enxerga, o que funcionou para você e quais dúvidas ainda quer aprofundar.`,
    questions: allQuestions.slice(0, Math.max(1, Math.min(3, questionsCount || 3))),
  };
}

class StudyDebateService {
  private readonly replyCooldownByGroup = new Map<string, number>();

  public resolveStudyTheme(group: GroupRecord, overrideTheme?: string): string {
    const direct = String(overrideTheme || '').trim();
    if (direct) return direct.slice(0, 180);
    const configured = String(group.config.studies?.theme || '').trim();
    if (configured) return configured.slice(0, 180);
    const comm = String(group.communityName || '').trim();
    const desc = String(group.description || '')
      .replace(/https?:\/\/\S+/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);
    if (comm && desc) return `${comm} — ${group.name} (${desc})`;
    if (comm) return `${comm} — ${group.name}`;
    return desc ? `${group.name}: ${desc}` : group.name;
  }

  public formatStudyMessage(params: {
    title: string;
    body: string;
    questions: string[];
    theme: string;
    rewardGold?: number;
    rewardXp?: number;
  }): string {
    const qLines = params.questions.map((q, idx) => `${idx + 1}. ${q}`).join('\n');
    const rewardBits: string[] = [];
    if (params.rewardGold && params.rewardGold > 0) rewardBits.push(`+${params.rewardGold} Gold`);
    if (params.rewardXp && params.rewardXp > 0) rewardBits.push(`+${params.rewardXp} XP`);
    const rewardNote = rewardBits.length
      ? `\n\n🎁 _Boas participações neste debate ganham bônus de ${rewardBits.join(' e ')}!_`
      : '';

    return [
      `📚 *ESTUDO & DEBATE DO GRUPO*`,
      `*${params.title}*`,
      `_Tema: ${params.theme.slice(0, 120)}_`,
      '',
      params.body.trim(),
      '',
      `🔥 *PERGUNTAS PARA O DEBATE:*`,
      qLines,
      '',
      `💬 _Responda esta mensagem (ou comente no grupo sobre o tema) que eu vou ler, analisar seu ponto de vista e continuar a conversa com vocês!_${rewardNote}`,
    ].join('\n');
  }

  public async generateStudyDraft(params: {
    tenantId: string;
    group: GroupRecord;
    overrideTheme?: string;
  }): Promise<{ theme: string; title: string; body: string; questions: string[]; usedAi: boolean }> {
    const { tenantId, group, overrideTheme } = params;
    const cfg = group.config.studies;
    const theme = this.resolveStudyTheme(group, overrideTheme);
    const qCount = Math.max(1, Math.min(3, Number(cfg?.questionsCount || 3)));
    const styleDesc = STYLE_INSTRUCTIONS[cfg?.style || 'acolhedor_profundo'] || STYLE_INSTRUCTIONS.acolhedor_profundo;

    const history = await communityEngagementRepository.listStudyHistory(tenantId, group.groupJid, 12).catch(() => []);
    const pastTitles = history.map((h) => `- ${h.title}`).join('\n');
    const mindCtx = await nexusMindService
      .buildMemoryContextForPrompt({
        tenantId,
        groupJid: group.groupJid,
        groupName: group.name,
        senderJid: 'study@system',
        senderName: 'Comunidade',
        isSenderAdmin: false,
      })
      .catch(() => null);
    const mindSnippet = mindCtx?.promptBlock || '';

    try {
      const prompt = [
        `Crie um estudo original, marcante e altamente engajador para o grupo de WhatsApp "${group.name}".`,
        `Tema principal do grupo/comunidade: ${theme}`,
        group.description ? `Descrição/contexto do grupo: ${group.description.slice(0, 450)}` : '',
        mindSnippet ? `Memória cultural recente do grupo:\n${mindSnippet.slice(0, 600)}` : '',
        pastTitles ? `Estudos JÁ PUBLICADOS (NÃO repita nenhum destes títulos nem subtemas):\n${pastTitles}` : '',
        `Estilo editorial: ${styleDesc}`,
        `Regras importantes:`,
        `- Responda EXCLUSIVAMENTE em JSON válido no formato: {"title":"...","body":"...","questions":["...","..."]}.`,
        `- O campo "body" deve ter entre 450 e 950 caracteres, bem estruturado em 2 a 3 parágrafos curtos, fluido para leitura no celular, sem soar robótico e sem ensinar rituais/feitiços práticos perigosos (foco histórico, conceitual, filosófico ou reflexivo quando tema envolver espiritualidade).`,
        `- Gere exatamente ${qCount} perguntas abertas e provocativas em "questions" para fazer os membros pensarem e conversarem.`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const aiRes = await aiRouterService.executeGeneration({
        tenantId,
        prompt,
        systemInstruction:
          'Você é um curador de estudos e mediador de debates brilhante em Português do Brasil. Retorne apenas JSON válido.',
        requireJson: true,
        temperature: 0.75,
        maxOutputTokens: 1100,
      });

      const raw = String(aiRes.text || '').trim();
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        const title = String(parsed.title || '').trim();
        const body = String(parsed.body || '').trim();
        const questions = Array.isArray(parsed.questions)
          ? parsed.questions.map((x: any) => String(x || '').trim()).filter(Boolean).slice(0, qCount)
          : [];
        if (title.length >= 6 && body.length >= 80 && questions.length >= 1) {
          return { theme, title, body, questions, usedAi: true };
        }
      }
    } catch {
      // Cai para fallback estruturado 0-tokens
    }

    const fb = buildFallbackStudy(theme, group.name, qCount);
    return { theme, ...fb, usedAi: false };
  }

  public async publishStudyForGroup(params: {
    tenantId: string;
    instanceId: string;
    sock: any;
    group: GroupRecord;
    overrideTheme?: string;
    actorName?: string;
  }): Promise<{ studyId: string; title: string; questions: string[]; text: string }> {
    const { tenantId, instanceId, sock, group, overrideTheme, actorName } = params;
    const draft = await this.generateStudyDraft({ tenantId, group, overrideTheme });
    const stCfg = group.config.studies;
    const rewardGold = group.config.economy?.enabled ? Math.max(0, Number(stCfg?.rewardGold ?? 50)) : 0;
    const rewardXp = group.config.leveling?.enabled ? Math.max(0, Number(stCfg?.rewardXp ?? 35)) : 0;

    const fullText = this.formatStudyMessage({
      title: draft.title,
      body: draft.body,
      questions: draft.questions,
      theme: draft.theme,
      rewardGold,
      rewardXp,
    });

    const concludeHours = Math.max(1, Math.min(72, Number(stCfg?.autoConcludeHours || 8)));
    const expiresAt = new Date(Date.now() + concludeHours * 3600_000);

    const studyId = await communityEngagementRepository.createStudySession({
      tenantId,
      groupJid: group.groupJid,
      communityId: group.communityId,
      theme: draft.theme,
      title: draft.title,
      contentText: draft.body,
      questions: draft.questions,
      expiresAt,
    });

    const sent = await sendQueue.sendHumanizedText(instanceId, sock, group.groupJid, fullText, {
      simulateTyping: true,
      tenantId,
    });

    const anchorId = sent?.key?.id ? String(sent.key.id) : null;
    if (anchorId) {
      await communityEngagementRepository.updateStudyAnchorMessageId(studyId, anchorId).catch(() => {});
    }

    const clock = getZoneClock(group.config.nightTimezone || 'America/Sao_Paulo');
    await communityEngagementRepository
      .recordAutoEventTrigger({
        tenantId,
        groupJid: group.groupJid,
        eventKey: 'study',
        dailyDate: clock.dateStr,
        recentItems: [draft.title],
      })
      .catch(() => {});

    await logService
      .record({
        tenantId,
        instanceId,
        category: 'group_ops',
        severity: 'action',
        groupJid: group.groupJid,
        groupName: group.name,
        actorName: actorName || 'Estudos Automáticos',
        title: `Estudo publicado em "${group.name}": ${draft.title}`,
        actionTaken: 'study_published',
        details: { studyId, theme: draft.theme, usedAi: draft.usedAi },
      })
      .catch(() => {});

    return { studyId, title: draft.title, questions: draft.questions, text: fullText };
  }

  public async tryHandleStudyReply(params: {
    tenantId: string;
    instanceId: string;
    sock: any;
    group: GroupRecord;
    msg: any;
    senderJid: string;
    senderName: string;
    text: string;
    quotedStanzaId?: string | null;
    quotedText?: string | null;
  }): Promise<boolean> {
    const { tenantId, instanceId, sock, group, msg, senderJid, senderName, text, quotedStanzaId, quotedText } = params;
    const stCfg = group.config.studies;
    if (!stCfg?.enabled || stCfg.analyzeMemberReplies === false) return false;
    if (await botSafetyGuardService.isGloballyPaused(tenantId)) return false;

    const clean = String(text || '').trim();
    if (clean.length < 12 || /^[!/\.#]/.test(clean)) return false;

    const active = await communityEngagementRepository.findActiveStudy(tenantId, group.groupJid).catch(() => null);
    if (!active) return false;

    if (active.expires_at && new Date(active.expires_at).getTime() <= Date.now()) {
      return false;
    }

    const maxReplies = Math.max(1, Math.min(40, Number(stCfg.maxBotRepliesPerStudy || 12)));
    if (Number(active.bot_replies_count || 0) >= maxReplies) return false;

    const isDirectQuoteOfStudy =
      Boolean(quotedStanzaId && active.anchor_message_id && quotedStanzaId === active.anchor_message_id) ||
      Boolean(quotedText && quotedText.includes('ESTUDO & DEBATE DO GRUPO'));

    const questions = safeJsonParse<string[]>(active.questions_json, []);
    let isTopicRelevant = isDirectQuoteOfStudy;

    if (!isTopicRelevant && clean.length >= 22) {
      const studyTokens = new Set(tokenizePtBr(`${active.theme} ${active.title} ${questions.join(' ')}`));
      const msgTokens = tokenizePtBr(clean);
      let hits = 0;
      for (const tok of msgTokens) {
        if (studyTokens.has(tok)) hits++;
      }
      // Requer aderência real (pelo menos 2 termos do estudo, ou 1 termo + pergunta/resposta numerada)
      const numberedAnswer = /^[1-3][.)\-:\s]/.test(clean);
      if (hits >= 2 || (hits >= 1 && (numberedAnswer || clean.includes('?')))) {
        isTopicRelevant = true;
      }
    }

    if (!isTopicRelevant) return false;

    const cdKey = `${tenantId}:${group.groupJid}`;
    const cdMs = Math.max(5, Number(stCfg.replyCooldownSeconds || 30)) * 1000;
    const lastAt = this.replyCooldownByGroup.get(cdKey) || 0;
    if (!isDirectQuoteOfStudy && Date.now() - lastAt < cdMs) {
      return false;
    }

    // Proteção Anti-Loop
    const loopCheck = botSafetyGuardService.recordBotReplyAndCheckLoop(
      tenantId,
      group.groupJid,
      group.config.aiBehavior?.antiLoopMaxReplies15s || 6
    );
    if (loopCheck.tripped) return false;

    this.replyCooldownByGroup.set(cdKey, Date.now());

    const participants = safeJsonParse<StudyParticipantEntry[]>(active.participants_json, []);
    const alreadyRewarded = participants.some((p) => p.jid === senderJid && p.rewarded);

    let analysisReply = '';
    try {
      const recentContribs = participants
        .slice(-4)
        .map((p) => `- ${p.name}: "${p.excerpt}"`)
        .join('\n');

      const prompt = [
        `Você está mediando um estudo ao vivo no grupo "${group.name}".`,
        `Estudo atual: "${active.title}" (Tema: ${active.theme})`,
        `Resumo do estudo: ${active.content_text.slice(0, 700)}`,
        `Perguntas do debate:\n${questions.map((q, i) => `${i + 1}. ${q}`).join('\n')}`,
        recentContribs ? `Participações anteriores:\n${recentContribs}` : '',
        `Agora ${senderName} respondeu: "${clean.slice(0, 900)}"`,
        `Instruções:`,
        `- Analise a resposta de ${senderName} de forma humana, inteligente e acolhedora (máximo 520 caracteres).`,
        `- Valorize os acertos ou a perspectiva trazida; se houver dúvida, responda com clareza; se houver um equívoco, corrija com gentileza acrescentando contexto.`,
        `- Termine convidando o grupo ou fazendo uma mini-pergunta de continuidade para animar o debate.`,
        `- Escreva em Português do Brasil natural para WhatsApp.`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const aiRes = await aiRouterService.executeGeneration({
        tenantId,
        prompt,
        systemInstruction:
          'Você é o mediador de estudos do grupo: culto, empático, natural e objetivo. Jamais ensine rituais ou práticas perigosas; mantenha o debate enriquecedor.',
        temperature: 0.7,
        maxOutputTokens: 450,
      });
      analysisReply = String(aiRes.text || '').trim();
    } catch {
      analysisReply = '';
    }

    if (!analysisReply) {
      analysisReply =
        `Excelente contribuição, ${senderName}! Seu ponto ajuda muito a aprofundar nosso estudo sobre *${active.title}*. ` +
        `Quem mais do grupo concorda com essa visão ou tem outra experiência para somar no debate?`;
    }

    // Recompensa opcional (máx 1x por membro por estudo)
    let rewardNote = '';
    let gaveReward = false;
    if (!alreadyRewarded) {
      const rGold = group.config.economy?.enabled ? Math.max(0, Number(stCfg.rewardGold || 0)) : 0;
      const rXp = group.config.leveling?.enabled ? Math.max(0, Number(stCfg.rewardXp || 0)) : 0;
      const bits: string[] = [];
      if (rGold > 0) {
        await economyService
          .addWallet(tenantId, group.groupJid, senderJid, rGold, 'study_debate', `Participação no estudo: ${active.title}`, group.config.economy)
          .catch(() => {});
        bits.push(`+${rGold} ${group.config.economy.currencyEmoji || '🪙'}`);
        gaveReward = true;
      }
      if (rXp > 0) {
        await this.awardBonusXp(tenantId, group.groupJid, senderJid, senderName, rXp).catch(() => {});
        bits.push(`+${rXp} XP`);
        gaveReward = true;
      }
      if (bits.length) {
        rewardNote = `\n\n🏅 _Bônus de participação no estudo: ${bits.join(' · ')}_`;
      }
    }

    participants.push({
      jid: senderJid,
      name: senderName,
      excerpt: clean.slice(0, 180),
      rewarded: gaveReward || alreadyRewarded,
      repliedAt: new Date().toISOString(),
    });

    await communityEngagementRepository
      .recordStudyReply({
        studyId: active.id,
        participantsJson: JSON.stringify(participants.slice(-60)),
        botRepliesCount: Number(active.bot_replies_count || 0) + 1,
      })
      .catch(() => {});

    const mentionTag = formatMentionTag(senderJid);
    await sendQueue.sendHumanizedText(
      instanceId,
      sock,
      group.groupJid,
      `${mentionTag} ${analysisReply}${rewardNote}`,
      { mentions: [senderJid], quoted: msg, simulateTyping: true, tenantId }
    );
    return true;
  }

  private async awardBonusXp(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    memberName: string,
    bonusXp: number
  ): Promise<void> {
    const row = await socialGamesRepository.findUserLevel(tenantId, groupJid, memberJid);
    if (!row) {
      await socialGamesRepository.insertUserLevel({
        id: uuidv4(),
        tenantId,
        groupJid,
        memberJid,
        memberName,
        xp: bonusXp,
      });
      return;
    }
    let xp = Number(row.xp || 0) + bonusXp;
    let level = Number(row.level || 1);
    while (xp >= xpForNextLevel(level)) {
      xp -= xpForNextLevel(level);
      level += 1;
    }
    await socialGamesRepository.updateUserLevelProgress({
      id: row.id,
      xp,
      level,
      memberName,
      gaveXp: true,
    });
  }

  public async concludeActiveStudy(params: {
    tenantId: string;
    instanceId: string;
    sock: any;
    group: GroupRecord;
    study?: StudySessionRow | null;
  }): Promise<{ concluded: boolean; summary?: string }> {
    const { tenantId, instanceId, sock, group } = params;
    const active = params.study || (await communityEngagementRepository.findActiveStudy(tenantId, group.groupJid));
    if (!active) return { concluded: false };

    const participants = safeJsonParse<StudyParticipantEntry[]>(active.participants_json, []);
    const uniqueNames = Array.from(new Set(participants.map((p) => p.name).filter(Boolean)));
    const uniqueJids = Array.from(new Set(participants.map((p) => p.jid).filter(Boolean)));

    let summary = '';
    if (participants.length > 0) {
      try {
        const bullets = participants
          .slice(-10)
          .map((p) => `- ${p.name}: ${p.excerpt}`)
          .join('\n');
        const aiRes = await aiRouterService.executeGeneration({
          tenantId,
          prompt:
            `Faça um encerramento breve e inspirador (máximo 450 caracteres) para o estudo "${active.title}" no grupo "${group.name}".\n` +
            `Contribuições recebidas:\n${bullets}\n` +
            `Sintetize os principais aprendizados e agradeça aos participantes.`,
          temperature: 0.65,
          maxOutputTokens: 350,
        });
        summary = String(aiRes.text || '').trim();
      } catch {}
    }

    if (!summary) {
      summary =
        uniqueNames.length > 0
          ? `Encerramos a rodada de estudo *${active.title}* com ${participants.length} participação(ões) incríveis de ${uniqueNames.slice(0, 8).join(', ')}! Obrigado a todos que compartilharam ideias e dúvidas.`
          : `Encerramos a rodada de estudo *${active.title}*. Em breve abriremos um novo tema para o grupo debater!`;
    }

    await communityEngagementRepository.concludeStudySession(active.id, summary).catch(() => {});

    const message = `🎓 *SÍNTESE DO ESTUDO — ${active.title}*\n\n${summary}`;
    await sendQueue
      .sendHumanizedText(instanceId, sock, group.groupJid, message, {
        mentions: uniqueJids.slice(0, 15),
        simulateTyping: false,
        tenantId,
      })
      .catch(() => {});

    return { concluded: true, summary };
  }

  public async tickScheduledStudies(resolveSocket: ResolveGroupSocketFn): Promise<void> {
    // 1. Conclui estudos expirados com síntese automática
    const expired = await communityEngagementRepository.listActiveExpiredStudies().catch(() => []);
    for (const study of expired) {
      if (await botSafetyGuardService.isGloballyPaused(study.tenant_id)) continue;
      const conn = resolveSocket(study.tenant_id, study.group_jid, null);
      if (!conn?.sock) continue;
      const row = await automationRepository
        .listAllActiveGroupsForScheduler()
        .then((all) => all.find((g) => g.tenant_id === study.tenant_id && g.group_jid === study.group_jid))
        .catch(() => null);
      if (!row) continue;
      const cfg = mergeGroupConfig(safeJsonParse(row.config_json, {}));
      if (!cfg.botEnabled) continue;
      const grp: GroupRecord = {
        id: row.id,
        tenantId: row.tenant_id,
        groupJid: row.group_jid,
        communityId: null,
        communityName: null,
        adminGroupJid: null,
        name: row.name || row.group_jid,
        description: '',
        participantsCount: 1,
        assignedInstanceId: row.assigned_instance_id || null,
        botIsAdmin: Boolean(row.bot_is_admin),
        config: cfg,
        lastNightState: null,
      };
      await this.concludeActiveStudy({
        tenantId: study.tenant_id,
        instanceId: conn.instanceId,
        sock: conn.sock,
        group: grp,
        study,
      }).catch(() => {});
    }

    // 2. Publica novos estudos agendados respeitando fuso, modo noturno e mínimo de mensagens humanas
    const groups = await automationRepository.listAllActiveGroupsForScheduler().catch(() => []);
    const pausedCache = new Map<string, boolean>();
    const nowMs = Date.now();

    for (const row of groups) {
      let paused = pausedCache.get(row.tenant_id);
      if (paused === undefined) {
        paused = await botSafetyGuardService.isGloballyPaused(row.tenant_id);
        pausedCache.set(row.tenant_id, paused);
      }
      if (paused) continue;

      const cfg = mergeGroupConfig(safeJsonParse(row.config_json, {}));
      const st = cfg.studies;
      if (!cfg.botEnabled || !st?.enabled || st.scheduleMode === 'manual') continue;
      if (Boolean(row.is_locked) || row.last_night_state === 'closed') continue;

      // Não publica novo se já existe um estudo ativo no grupo
      const hasActive = await communityEngagementRepository.findActiveStudy(row.tenant_id, row.group_jid).catch(() => null);
      if (hasActive) continue;

      const clock = getZoneClock(cfg.nightTimezone || 'America/Sao_Paulo');
      const state = await communityEngagementRepository
        .ensureAutoEventInitialized(row.tenant_id, row.group_jid, 'study', clock.dateStr)
        .catch(() => null);
      if (!state) continue;

      const minHuman = Math.max(0, Number(st.minHumanMessagesBetween ?? 10));
      if (minHuman > 0 && Number(state.human_msgs_since_last || 0) < minHuman) continue;

      let shouldFire = false;
      if (st.scheduleMode === 'daily' || st.scheduleMode === 'weekdays') {
        if (st.scheduleMode === 'weekdays' && (clock.weekday === 0 || clock.weekday === 6)) continue;
        const alreadyToday = state.daily_date === clock.dateStr && Number(state.daily_count || 0) >= 1;
        if (!alreadyToday && clock.hhmm === String(st.postTime || '19:00')) {
          shouldFire = true;
        }
      } else if (st.scheduleMode === 'interval_hours') {
        const hours = Math.max(2, Math.min(168, Number(st.intervalHours || 24)));
        const lastMs = state.last_triggered_at ? new Date(state.last_triggered_at).getTime() : 0;
        if (lastMs > 0 && nowMs - lastMs >= hours * 3600_000) {
          shouldFire = true;
        }
      }

      if (!shouldFire) continue;

      const conn = resolveSocket(row.tenant_id, row.group_jid, row.assigned_instance_id);
      if (!conn?.sock) continue;

      const grp: GroupRecord = {
        id: row.id,
        tenantId: row.tenant_id,
        groupJid: row.group_jid,
        communityId: null,
        communityName: null,
        adminGroupJid: null,
        name: row.name || row.group_jid,
        description: '',
        participantsCount: 1,
        assignedInstanceId: row.assigned_instance_id || null,
        botIsAdmin: Boolean(row.bot_is_admin),
        config: cfg,
        lastNightState: null,
      };
      await this.publishStudyForGroup({
        tenantId: row.tenant_id,
        instanceId: conn.instanceId,
        sock: conn.sock,
        group: grp,
      }).catch(() => {});
    }
  }
}

export const studyDebateService = new StudyDebateService();
