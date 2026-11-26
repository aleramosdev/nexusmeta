import sharp from 'sharp';
import {
  ADMIN_CROSS_GROUP_SCOPE,
  nexusMindRepository,
  type GroupMemoryRow,
  type GroupMomentRow,
  type PersonProfileRow,
} from '../../repositories/nexusMindRepository.js';
import { escapeHtml, isSafePublicHttpUrl } from '../security/urlSafety.js';
import { resilientFetch } from '../../shared/resilience/httpResilience.js';
import { knowledgeService } from './knowledgeService.js';

const PT_BR_STOPWORDS = new Set([
  'para', 'como', 'mais', 'muito', 'sobre', 'essa', 'esse', 'isso', 'aqui', 'voce', 'voces',
  'tambem', 'pelo', 'pela', 'com', 'que', 'dos', 'das', 'uma', 'uns', 'umas', 'nao', 'sim',
  'qual', 'quais', 'onde', 'quando', 'porque', 'por', 'entre', 'grupo', 'galera', 'pessoal',
  'gente', 'hoje', 'ontem', 'amanha', 'agora', 'depois', 'antes', 'ainda', 'sempre', 'nunca',
  'tudo', 'nada', 'coisa', 'fazer', 'fez', 'estou', 'esta', 'estao', 'tinha', 'tenho', 'pode',
]);

const INTEREST_PATTERNS: Array<{ re: RegExp; label: string }> = [
  { re: /\b(futebol|flamengo|corinthians|palmeiras|s[aã]o paulo|gol|campeonato|libertadores)\b/i, label: 'futebol' },
  { re: /\b(game|jogo|valorant|lol|cs2|minecraft|free fire|gta|playstation|xbox|pc gamer|rpg)\b/i, label: 'games' },
  { re: /\b(promo[cç][aã]o|oferta|cupom|desconto|shopee|mercado livre|amazon|pix|vendas|afiliado)\b/i, label: 'ofertas e vendas' },
  { re: /\b(c[oó]digo|programa[cç][aã]o|dev|python|rust|javascript|ia|intelig[eê]ncia artificial|servidor)\b/i, label: 'tecnologia e IA' },
  { re: /\b(anime|mang[aá]|naruto|one piece|otaku|s[eé]rie|filme|netflix)\b/i, label: 'animes e séries' },
  { re: /\b(m[uú]sica|rock|funk|sertanejo|rap|spotify|show)\b/i, label: 'música' },
  { re: /\b(academia|treino|dieta|corrida|sa[uú]de|crossfit)\b/i, label: 'treino e saúde' },
  { re: /\b(cripto|bitcoin|investimento|bolsa|renda|neg[oó]cio|empreender|marketing)\b/i, label: 'negócios e finanças' },
];

const SLANG_PATTERNS: Array<{ re: RegExp; key: string; value: string }> = [
  { re: /\b(brabo|brab[ií]ssimo)\b/i, key: 'brabo', value: 'O grupo costuma usar "brabo" para elogiar algo épico.' },
  { re: /\b(tankar|n[aã]o tankei|intank[aá]vel)\b/i, key: 'tankar', value: 'Expressão popular no grupo: "tankar / intankável".' },
  { re: /\b(lenda|mito|monstro)\b/i, key: 'lenda', value: 'Costumam chamar destaques do grupo de "lenda / mito".' },
  { re: /\b(resenha|zoeira|zoar)\b/i, key: 'resenha', value: 'O grupo tem forte clima de resenha e humor.' },
  { re: /\b(f\s+no\s+chat|rip|foi\s+de\s+base|foi\s+de\s+arrasta)\b/i, key: 'foi_de_base', value: 'Usam memes modernos ("F no chat", "foi de arrasta/base").' },
  { re: /\b(sextou|domingou|segundou)\b/i, key: 'sextou', value: 'Celebram os dias da semana no chat ("sextou/segundou").' },
];

function parseJsonArr(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const p = JSON.parse(raw);
    return Array.isArray(p) ? p.map(String) : [];
  } catch {
    return [];
  }
}

export function formatPersonProfileDto(row: PersonProfileRow) {
  return {
    id: row.id,
    scopeGroupJid: row.scope_group_jid,
    isCrossGroupAdmin: row.scope_group_jid === ADMIN_CROSS_GROUP_SCOPE || Boolean(row.is_admin_identity),
    personJid: row.person_jid,
    personPhone: row.person_phone,
    displayName: row.display_name || row.person_phone || row.person_jid.split('@')[0],
    nicknames: parseJsonArr(row.nicknames_json),
    traits: parseJsonArr(row.traits_json),
    interests: parseJsonArr(row.interests_json),
    facts: parseJsonArr(row.facts_json),
    humorAffinity: Number(row.humor_affinity || 50),
    interactionsCount: Number(row.interactions_count || 0),
    lastInteractionAt: row.last_interaction_at,
  };
}

export function formatGroupMemoryDto(row: GroupMemoryRow) {
  return {
    id: row.id,
    groupJid: row.group_jid,
    memoryType: row.memory_type,
    contentKey: row.content_key,
    contentValue: row.content_value,
    confidence: Number(row.confidence || 0.75),
    hitCount: Number(row.hit_count || 1),
    sourceMemberName: row.source_member_name,
    isPinned: Boolean(row.is_pinned),
    lastSeenAt: row.last_seen_at,
  };
}

export function formatGroupMomentDto(row: GroupMomentRow) {
  return {
    id: row.id,
    groupJid: row.group_jid,
    groupName: row.group_name,
    momentType: row.moment_type,
    title: row.title,
    quoteText: row.quote_text,
    authorName: row.author_name || 'Membro do Grupo',
    memeTopText: row.meme_top_text,
    memeBottomText: row.meme_bottom_text,
    reactionsScore: Number(row.reactions_score || 1),
    sharedCount: Number(row.shared_count || 0),
    createdAt: row.created_at,
  };
}

function wrapSvgLines(text: string, maxChars = 22, maxLines = 3): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length <= maxChars) {
      cur = (cur + ' ' + w).trim();
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

class NexusMindService {
  private readonly lastOrganicMomentByGroup = new Map<string, number>();

  /**
   * 1. APRENDIZADO CONTÍNUO 0-TOKENS (INDIVIDUAL POR GRUPO + CROSS-GROUP PARA ADMINS)
   * Chamado em toda mensagem orgânica do grupo — nunca mistura memórias privadas de um grupo comum com outro!
   */
  public async observeGroupMessage(params: {
    tenantId: string;
    groupJid: string;
    groupName: string;
    senderJid: string;
    senderPhone?: string | null;
    senderName: string;
    isSenderAdmin: boolean;
    isSenderOwner?: boolean;
    text: string;
    autoCaptureMoments?: boolean;
    adminCrossGroupMemory?: boolean;
  }): Promise<{ learnedItems: string[]; capturedMoment: GroupMomentRow | null }> {
    const clean = String(params.text || '').trim();
    if (clean.length < 3 || /^[!/#.]/.test(clean)) {
      return { learnedItems: [], capturedMoment: null };
    }

    const learnedItems: string[] = [];
    const personPhone = params.senderPhone || params.senderJid.split('@')[0]?.replace(/\D/g, '') || null;

    // A) Extração de interesses, humor e fatos pessoais (somente no escopo deste grupo!)
    const detectedInterests: string[] = [];
    for (const pat of INTEREST_PATTERNS) {
      if (pat.re.test(clean)) detectedInterests.push(pat.label);
    }

    const detectedTraits: string[] = [];
    let humorDelta = 0;
    if (/(kkk+|haha+|rsrs+|lmao|rachei|chorei de rir)/i.test(clean)) {
      humorDelta = 3;
      detectedTraits.push('bem-humorado');
    }
    if (/\?/.test(clean) && clean.length > 20) {
      detectedTraits.push('participativo');
    }
    if (/(obrigad[oa]|valeu|tmj|gratid[aã]o|show de bola)/i.test(clean)) {
      detectedTraits.push('colaborativo');
    }

    const detectedFacts: string[] = [];
    const selfIntroRe = /\b(?:meu nome [eé]|me chamo|sou d[eo]|moro em|trabalho com|sou)\s+([a-zA-ZÀ-ÿ0-9\s-]{3,45})/i;
    const introMatch = selfIntroRe.exec(clean);
    if (introMatch && introMatch[0]) {
      const fact = introMatch[0].trim().slice(0, 90);
      detectedFacts.push(fact);
      learnedItems.push(`fato_pessoal:${fact}`);
    }

    const nickMatch = /\b(?:pode me chamar de|meu apelido [eé])\s+([a-zA-ZÀ-ÿ0-9_-]{2,24})/i.exec(clean);
    const detectedNicknames = nickMatch?.[1] ? [nickMatch[1].trim()] : [];

    // Atualiza perfil INDIVIDUAL da pessoa NESTE GRUPO
    await nexusMindRepository.upsertPersonProfile({
      tenantId: params.tenantId,
      scopeGroupJid: params.groupJid,
      personJid: params.senderJid,
      personPhone,
      displayName: params.senderName,
      isAdminIdentity: params.isSenderAdmin || params.isSenderOwner,
      nicknames: detectedNicknames,
      traits: detectedTraits,
      interests: detectedInterests,
      facts: detectedFacts,
      humorDelta,
    });

    // B) Se for Admin/Dono, atualiza também a IDENTIDADE UNIFICADA CROSS-GROUP (__ADMIN_GLOBAL__)
    // Isso permite que a IA reconheça o mesmo admin em TODOS os grupos dele, sem vazar dados privados de membros!
    if ((params.isSenderAdmin || params.isSenderOwner) && params.adminCrossGroupMemory !== false) {
      await nexusMindRepository.upsertPersonProfile({
        tenantId: params.tenantId,
        scopeGroupJid: ADMIN_CROSS_GROUP_SCOPE,
        personJid: params.senderJid,
        personPhone,
        displayName: params.senderName,
        isAdminIdentity: true,
        nicknames: detectedNicknames,
        traits: [...detectedTraits, params.isSenderOwner ? 'dono_master' : 'admin_multi_grupos'],
        interests: detectedInterests,
        facts: [`Administra o grupo "${params.groupName}"`],
        humorDelta,
      });
    }

    // C) Aprendizado da cultura, gírias e tópicos DESTE GRUPO
    for (const sl of SLANG_PATTERNS) {
      if (sl.re.test(clean)) {
        await nexusMindRepository.upsertGroupMemory({
          tenantId: params.tenantId,
          groupJid: params.groupJid,
          memoryType: 'slang',
          contentKey: sl.key,
          contentValue: sl.value,
          sourceMemberName: params.senderName,
        });
        learnedItems.push(`slang:${sl.key}`);
      }
    }

    for (const interest of detectedInterests.slice(0, 2)) {
      await nexusMindRepository.upsertGroupMemory({
        tenantId: params.tenantId,
        groupJid: params.groupJid,
        memoryType: 'topic',
        contentKey: interest.toLowerCase().replace(/\s+/g, '_'),
        contentValue: `Assunto recorrente neste grupo: ${interest}`,
        sourceMemberName: params.senderName,
      });
      learnedItems.push(`topic:${interest}`);
    }

    // D) Detecção orgânica de momentos icônicos/engraçados do grupo
    let capturedMoment: GroupMomentRow | null = null;
    if (params.autoCaptureMoments !== false) {
      const isQuoteWorthy =
        clean.length >= 28 &&
        clean.length <= 240 &&
        (/(kkk{2,}|hahaha+|rachei|morri|intank[aá]vel|lenda|hist[oó]rico|salva essa|guarda essa|virou meme)/i.test(clean) ||
          /["“].{12,120}["”]/.test(clean));
      const lastCap = this.lastOrganicMomentByGroup.get(params.groupJid) || 0;
      if (isQuoteWorthy && Date.now() - lastCap > 20 * 60 * 1000) {
        this.lastOrganicMomentByGroup.set(params.groupJid, Date.now());
        capturedMoment = await nexusMindRepository.createGroupMoment({
          tenantId: params.tenantId,
          groupJid: params.groupJid,
          groupName: params.groupName,
          momentType: /meme|kkk|haha|rachei|intank/i.test(clean) ? 'funny' : 'quote',
          title: `Pérola de ${params.senderName}`,
          quoteText: clean,
          authorJid: params.senderJid,
          authorName: params.senderName,
          memeTopText: `${params.senderName.toUpperCase()} NO CHAT:`,
          memeBottomText: clean.slice(0, 90).toUpperCase(),
        });
      }
    }

    return { learnedItems, capturedMoment };
  }

  /**
   * 2. CONSTRÓI O BLOCO DE MEMÓRIA VIVA PARA INJETAR EM QUALQUER IA (INTERNA OU EXTERNA: GEMINI, OPENAI, GROQ, CLAUDE...)
   * Garante isolamento absoluto por grupo + reconhecimento cross-group apenas para Admins/Donos!
   */
  public async buildMemoryContextForPrompt(params: {
    tenantId: string;
    groupJid: string;
    groupName: string;
    senderJid: string;
    senderPhone?: string | null;
    senderName: string;
    isSenderAdmin: boolean;
    adminCrossGroupMemory?: boolean;
  }): Promise<{
    promptBlock: string;
    groupMemories: GroupMemoryRow[];
    personProfile: PersonProfileRow | null;
    adminGlobalProfile: PersonProfileRow | null;
    recentMoments: GroupMomentRow[];
  }> {
    const phone = params.senderPhone || params.senderJid.split('@')[0]?.replace(/\D/g, '') || null;
    const [groupMemories, personProfile, adminGlobalProfile, recentMoments] = await Promise.all([
      nexusMindRepository.listGroupMemories(params.tenantId, params.groupJid, 12).catch(() => []),
      nexusMindRepository
        .findPersonProfile(params.tenantId, params.groupJid, params.senderJid, phone)
        .catch(() => null),
      params.isSenderAdmin && params.adminCrossGroupMemory !== false
        ? nexusMindRepository
            .findPersonProfile(params.tenantId, ADMIN_CROSS_GROUP_SCOPE, params.senderJid, phone)
            .catch(() => null)
        : Promise.resolve(null),
      nexusMindRepository.listGroupMoments(params.tenantId, params.groupJid, 5).catch(() => []),
    ]);

    const lines: string[] = [
      `=== MEMÓRIA VIVA NEXUSMIND (INDIVIDUAL DO GRUPO "${params.groupName}") ===`,
      'REGRA DE PRIVACIDADE INEGOCIÁVEL: Estas memórias pertencem EXCLUSIVAMENTE a este grupo. Jamais cite ou vaze conversas de outros grupos para membros comuns.',
    ];

    if (groupMemories.length > 0) {
      lines.push('Cultura, tópicos, bordões e fatos aprendidos NESTE grupo:');
      for (const m of groupMemories.slice(0, 10)) {
        lines.push(`- [${m.memory_type}] ${m.content_value}`);
      }
    }

    if (personProfile) {
      const p = formatPersonProfileDto(personProfile);
      lines.push(
        `Quem está falando agora NESTE grupo: ${p.displayName} (${p.interactionsCount} interações aqui; humor=${p.humorAffinity}/100${
          p.nicknames.length ? `; apelidos: ${p.nicknames.join(', ')}` : ''
        }${p.interests.length ? `; interesses: ${p.interests.join(', ')}` : ''}${
          p.traits.length ? `; jeito: ${p.traits.join(', ')}` : ''
        }${p.facts.length ? `; fatos lembrados: ${p.facts.slice(-4).join(' | ')}` : ''}).`
      );
    }

    if (params.isSenderAdmin && adminGlobalProfile) {
      const adm = formatPersonProfileDto(adminGlobalProfile);
      lines.push(
        `IDENTIDADE CROSS-GROUP DO ADMIN RECONHECIDA: ${adm.displayName} é administrador recorrente na sua rede (${adm.interactionsCount} interações totais como staff${
          adm.interests.length ? `; interesses: ${adm.interests.join(', ')}` : ''
        }${adm.facts.length ? `; rede: ${adm.facts.slice(-5).join('; ')}` : ''}). Trate-o como parceiro que você já conhece muito bem, com continuidade e contexto executivo.`
      );
    }

    if (recentMoments.length > 0) {
      lines.push('Momentos marcantes / Hall da Fama recentes deste grupo (use com naturalidade se combinar):');
      for (const mo of recentMoments.slice(0, 4)) {
        lines.push(`- "${mo.quote_text.slice(0, 140)}" — ${mo.author_name || 'membro'} (${mo.moment_type})`);
      }
    }

    return {
      promptBlock: lines.join('\n'),
      groupMemories,
      personProfile,
      adminGlobalProfile,
      recentMoments,
    };
  }

  /**
   * 3. IA INTERNA PRÓPRIA DO NEXUSWA (NEXUSMIND LOCAL ENGINE — 0 TOKENS!)
   * Responde de forma inteligente, personalizada e com memória do grupo e da pessoa mesmo quando nenhuma chave externa está configurada!
   */
  public async generateInternalBrainReply(params: {
    tenantId: string;
    groupJid: string;
    groupName: string;
    senderJid: string;
    senderPhone?: string | null;
    senderName: string;
    isSenderAdmin: boolean;
    messageText: string;
    aiName?: string;
    groupDescription?: string;
  }): Promise<{ replyText: string; usedMemoriesCount: number; source: 'nexusmind_internal' }> {
    const botName = params.aiName || 'NexusMind';
    const ctx = await this.buildMemoryContextForPrompt({
      tenantId: params.tenantId,
      groupJid: params.groupJid,
      groupName: params.groupName,
      senderJid: params.senderJid,
      senderPhone: params.senderPhone,
      senderName: params.senderName,
      isSenderAdmin: params.isSenderAdmin,
    });

    const msg = params.messageText.trim();
    const lower = msg.toLowerCase();
    const person = ctx.personProfile ? formatPersonProfileDto(ctx.personProfile) : null;
    const adminGlobal = ctx.adminGlobalProfile ? formatPersonProfileDto(ctx.adminGlobalProfile) : null;
    const callName = person?.nicknames?.[0] || params.senderName.split(' ')[0] || 'parceiro';

    // Consulta Base de Conhecimento RAG local (0 tokens)
    const ragSnippets = await knowledgeService
      .retrieveRelevantContext(params.tenantId, params.groupJid, msg, 1)
      .catch(() => '');

    // 1. Pergunta sobre memória / quem sou eu / o que você sabe do grupo
    if (/(quem sou eu|me conhece|lembra de mim|o que (?:voc[eê] |vc )?sabe sobre mim)/i.test(lower)) {
      const parts: string[] = [];
      if (params.isSenderAdmin && adminGlobal) {
        parts.push(
          `Claro que lembro de você, ${callName}! Você é admin da casa (${adminGlobal.interactionsCount} interações registradas na rede).`
        );
        if (adminGlobal.facts.length > 0) {
          parts.push(`Sei da sua atuação: ${adminGlobal.facts.slice(-3).join(' • ')}.`);
        }
      } else if (person) {
        parts.push(
          `Lembro sim, ${callName}! Aqui em *${params.groupName}* já trocamos ideia ${person.interactionsCount} vez(es).`
        );
      } else {
        parts.push(`Prazer, ${callName}! Ainda estamos nos conhecendo aqui em *${params.groupName}*, mas já estou aprendendo seu estilo.`);
      }
      if (person?.interests?.length) {
        parts.push(`Já notei que você curte: ${person.interests.join(', ')}.`);
      }
      if (person?.facts?.length) {
        parts.push(`Fatos que guardei de você aqui: ${person.facts.slice(-3).join(' | ')}.`);
      }
      return { replyText: parts.join(' '), usedMemoriesCount: ctx.groupMemories.length, source: 'nexusmind_internal' };
    }

    // 2. Pedido de meme / momento marcante
    if (/(conta um momento|hall da fama|perola|pérola|lembra de algo engra[cç]ado|fala um meme)/i.test(lower)) {
      if (ctx.recentMoments.length > 0) {
        const pick = ctx.recentMoments[Math.floor(Math.random() * ctx.recentMoments.length)];
        return {
          replyText: `Direto do Hall da Fama de *${params.groupName}*: "${pick.quote_text}" — ${pick.author_name || 'membro lendário'}. Se quiser transformar em figurinha, manda *!memegrupo*!`,
          usedMemoriesCount: ctx.groupMemories.length + 1,
          source: 'nexusmind_internal',
        };
      }
      return {
        replyText: `${callName}, ainda estou colecionando as melhores pérolas aqui de *${params.groupName}*! Responda qualquer frase épica com *!momento* ou mande *!memegrupo* pra eu criar um na hora.`,
        usedMemoriesCount: ctx.groupMemories.length,
        source: 'nexusmind_internal',
      };
    }

    // 3. Se encontrou resposta na base de conhecimento RAG local
    if (ragSnippets && ragSnippets.trim().length > 20) {
      const cleanedRag = ragSnippets.replace(/^---.*?---\s*/gm, '').trim();
      let compact = cleanedRag;
      if (compact.length > 950) {
        const sliced = compact.slice(0, 950);
        const lastBoundary = Math.max(sliced.lastIndexOf('. '), sliced.lastIndexOf('\n'), sliced.lastIndexOf('! '), sliced.lastIndexOf('? '));
        compact = lastBoundary > 300 ? sliced.slice(0, lastBoundary + 1).trim() : `${sliced.trim()}...`;
      }
      return {
        replyText: params.isSenderAdmin
          ? `${callName}, puxei da base de conhecimento de *${params.groupName}*:\n${compact}`
          : `Fala ${callName}! Pelo que tenho aqui no material de *${params.groupName}*:\n${compact}`,
        usedMemoriesCount: ctx.groupMemories.length,
        source: 'nexusmind_internal',
      };
    }

    // 4. Saudação natural com memória viva
    if (/^(oi+|ol[aá]+|salve|eae|fala|bom dia|boa tarde|boa noite)/i.test(lower)) {
      const topicHint = ctx.groupMemories.find((m) => m.memory_type === 'topic');
      const greeting = params.isSenderAdmin
        ? `Fala ${callName}! Tudo sob controle por aqui em *${params.groupName}*${
            adminGlobal && adminGlobal.facts.length > 1 ? ' (já te reconheci dos seus outros grupos!)' : ''
          }. Precisando de algo na gestão é só mandar *!menu* ou me chamar.`
        : `Fala ${callName}! Bom te ver por aqui em *${params.groupName}*${
            topicHint ? ` — o pessoal anda movimentado em ${topicHint.content_value.replace(/^Assunto recorrente neste grupo:\s*/i, '')}` : ''
          }. No que posso somar hoje?`;
      return { replyText: greeting, usedMemoriesCount: ctx.groupMemories.length, source: 'nexusmind_internal' };
    }

    // 5. Resposta contextual inteligente combinando cultura do grupo + perfil da pessoa
    const topMem = ctx.groupMemories.slice(0, 2).map((m) => m.content_value);
    const interest = person?.interests?.[0];
    const reply = params.isSenderAdmin
      ? `Entendido, ${callName} (Modo Admin ${botName}). Registrei esse contexto aqui em *${params.groupName}*${
          topMem.length ? ` (memória ativa do grupo: ${topMem[0]})` : ''
        }. Se quiser que eu execute alguma ação rápida, use *!menu*, *!memorias* ou *!memegrupo*.`
      : `Boa, ${callName}! Aqui em *${params.groupName}* eu acompanho o papo de perto${
          interest ? ` e já sei que você manja de ${interest}` : ''
        }${
          topMem.length ? `. Pelo que aprendi da vibe daqui: ${topMem[0]}` : ''
        }. Manda *!memegrupo* para gerar um meme da galera ou *!momento* para eternizar uma frase!`;

    return {
      replyText: reply,
      usedMemoriesCount: ctx.groupMemories.length,
      source: 'nexusmind_internal',
    };
  }

  /**
   * 4. CRIADOR DE MEMES DO GRUPO (TEXTO + FIGURINHA WEBP 512x512 REAL, 0 TOKENS!)
   */
  public async generateGroupMeme(params: {
    tenantId: string;
    groupJid: string;
    groupName: string;
    topic?: string;
    authorName?: string;
    renderSticker?: boolean;
  }): Promise<{
    moment: GroupMomentRow;
    topText: string;
    bottomText: string;
    caption: string;
    stickerBase64: string | null;
    stickerBuffer: Buffer | null;
  }> {
    const [memories, moments] = await Promise.all([
      nexusMindRepository.listGroupMemories(params.tenantId, params.groupJid, 10).catch(() => []),
      nexusMindRepository.listGroupMoments(params.tenantId, params.groupJid, 10).catch(() => []),
    ]);

    let topText = '';
    let bottomText = '';

    if (params.topic && params.topic.includes('|')) {
      const [t, b] = params.topic.split('|');
      topText = (t || '').trim();
      bottomText = (b || '').trim();
    } else if (params.topic && params.topic.trim().length > 2) {
      topText = `QUANDO ALGUÉM FALA DE ${params.topic.trim().toUpperCase().slice(0, 32)}`;
      bottomText = `${params.groupName.toUpperCase().slice(0, 26)} INTEIRO NA HORA`;
    } else if (moments.length > 0) {
      const pick = moments[Math.floor(Math.random() * moments.length)];
      topText = `${(pick.author_name || 'A GALERA').toUpperCase().slice(0, 24)} NO GRUPO:`;
      bottomText = `"${pick.quote_text.slice(0, 68).toUpperCase()}"`;
    } else if (memories.length > 0) {
      const m = memories[0];
      topText = `DIA NORMAL EM ${params.groupName.toUpperCase().slice(0, 24)}`;
      bottomText = m.content_key.replace(/_/g, ' ').toUpperCase() + ' DE NOVO KKKKK';
    } else {
      topText = `POV: VOCÊ ABRIU ${params.groupName.toUpperCase().slice(0, 22)}`;
      bottomText = '500 MENSAGENS E NINGUÉM LEU AS REGRAS';
    }

    topText = topText.slice(0, 90);
    bottomText = bottomText.slice(0, 90);

    const saved = await nexusMindRepository.createGroupMoment({
      tenantId: params.tenantId,
      groupJid: params.groupJid,
      groupName: params.groupName,
      momentType: 'meme',
      title: `Meme: ${topText.slice(0, 60)}`,
      quoteText: `${topText} / ${bottomText}`,
      authorName: params.authorName || 'NexusMind IA',
      memeTopText: topText,
      memeBottomText: bottomText,
    });

    let stickerBuffer: Buffer | null = null;
    if (params.renderSticker !== false) {
      stickerBuffer = await this.renderMemeStickerWebp(topText, bottomText, params.groupName);
    }

    return {
      moment: saved,
      topText,
      bottomText,
      caption: `😂 *Meme criado pela NexusMind (${params.groupName})*\n*${topText}*\n_${bottomText}_`,
      stickerBase64: stickerBuffer ? `data:image/webp;base64,${stickerBuffer.toString('base64')}` : null,
      stickerBuffer,
    };
  }

  public async renderMemeStickerWebp(topText: string, bottomText: string, badgeLabel: string): Promise<Buffer> {
    const topLines = wrapSvgLines(topText.toUpperCase(), 19, 3);
    const botLines = wrapSvgLines(bottomText.toUpperCase(), 19, 3);

    const topSvg = topLines
      .map(
        (line, i) =>
          `<text x="256" y="${78 + i * 44}" text-anchor="middle" font-family="Impact, Arial Black, sans-serif" font-size="36" font-weight="900" fill="#ffffff" stroke="#000000" stroke-width="6" paint-order="stroke">${escapeHtml(line)}</text>`
      )
      .join('');
    const botStart = 468 - (botLines.length - 1) * 42;
    const botSvg = botLines
      .map(
        (line, i) =>
          `<text x="256" y="${botStart + i * 42}" text-anchor="middle" font-family="Impact, Arial Black, sans-serif" font-size="34" font-weight="900" fill="#fef08a" stroke="#000000" stroke-width="6" paint-order="stroke">${escapeHtml(line)}</text>`
      )
      .join('');

    const svg = `<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#0f172a"/>
          <stop offset="50%" stop-color="#1e1b4b"/>
          <stop offset="100%" stop-color="#064e3b"/>
        </linearGradient>
      </defs>
      <rect x="12" y="12" width="488" height="488" rx="44" fill="url(#bg)" stroke="#10b981" stroke-width="10"/>
      <rect x="126" y="216" width="260" height="54" rx="27" fill="#10b98126" stroke="#34d399" stroke-width="2"/>
      <text x="256" y="250" text-anchor="middle" font-family="Arial, sans-serif" font-size="20" font-weight="800" fill="#6ee7b7">${escapeHtml(badgeLabel.slice(0, 22))}</text>
      ${topSvg}
      ${botSvg}
    </svg>`;

    return await sharp(Buffer.from(svg)).resize(512, 512).webp({ quality: 88 }).toBuffer();
  }

  /**
   * 5. RAG AVANÇADO: IMPORTAÇÃO DE URL PÚBLICA E ARQUIVOS (TXT/MD/CSV/PDF)
   */
  public async importKnowledgeFromUrl(params: {
    tenantId: string;
    url: string;
    title?: string;
    groupJid?: string | null;
  }) {
    if (!isSafePublicHttpUrl(params.url)) {
      throw new Error('URL bloqueada pela política anti-SSRF. Use apenas endereços HTTP/HTTPS públicos.');
    }
    const res = await resilientFetch(
      'rag-url-importer',
      params.url,
      { method: 'GET', headers: { 'User-Agent': 'NexusWA-RAG-Bot/3.0' } },
      { timeoutMs: 12_000, retries: 1 }
    );
    if (!res.ok) throw new Error(`Falha ao baixar URL (HTTP ${res.status}).`);
    const html = await res.text();
    const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    const extractedTitle = (params.title || titleMatch?.[1] || new URL(params.url).hostname).trim().slice(0, 160);
    const plainText = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 24_000);

    if (plainText.length < 20) {
      throw new Error('Não foi possível extrair texto legível suficiente desta URL.');
    }

    const doc = await knowledgeService.createDoc({
      tenantId: params.tenantId,
      groupJid: params.groupJid || null,
      title: `[URL] ${extractedTitle}`,
      content: `Fonte: ${params.url}\n\n${plainText}`,
    });
    return { doc, extractedChars: plainText.length };
  }

  public async importKnowledgeFromFile(params: {
    tenantId: string;
    filename: string;
    contentBase64: string;
    groupJid?: string | null;
  }) {
    const cleanB64 = params.contentBase64.replace(/^data:[^;]+;base64,/i, '');
    const buf = Buffer.from(cleanB64, 'base64');
    const lowerName = params.filename.toLowerCase();
    let extracted = '';

    if (lowerName.endsWith('.pdf')) {
      // Extrator de strings textuais de PDF leve sem dependência nativa pesada
      const rawLatin = buf.toString('latin1');
      const chunks: string[] = [];
      const parenRe = /\(([^()\\]{3,200})\)/g;
      let m: RegExpExecArray | null;
      while ((m = parenRe.exec(rawLatin)) !== null) {
        const piece = m[1].replace(/[^\x20-\x7EÀ-ÿ\s]/g, ' ').trim();
        if (piece.length >= 3 && /[a-zA-ZÀ-ÿ]/.test(piece)) chunks.push(piece);
        if (chunks.length > 1500) break;
      }
      extracted = chunks.join(' ').replace(/\s+/g, ' ').trim();
    } else {
      extracted = buf.toString('utf-8').replace(/\0/g, '').trim();
    }

    if (extracted.length < 10) {
      throw new Error('Não foi possível extrair texto do arquivo enviado. Para PDFs escaneados, use TXT/MD/CSV ou texto pesquisável.');
    }

    const doc = await knowledgeService.createDoc({
      tenantId: params.tenantId,
      groupJid: params.groupJid || null,
      title: `[Arquivo] ${params.filename.slice(0, 140)}`,
      content: extracted.slice(0, 30_000),
    });
    return { doc, extractedChars: Math.min(extracted.length, 30_000) };
  }
}

export const nexusMindService = new NexusMindService();
