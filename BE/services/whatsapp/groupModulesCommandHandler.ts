import { exec } from '../../../BD/connection.js';
import { env } from '../../config/env.js';
import { automationExtrasService } from './automationExtrasService.js';
import { casinoService } from './casinoService.js';
import type { CommandContext } from './commandRouter.js';
import { economyService } from './economyService.js';
import { funSocialService } from './funSocialService.js';
import { gamesChatService } from './gamesChatService.js';
import { moderationEngine } from './moderationEngine.js';
import { rpgFarmService } from './rpgFarmService.js';
import { sendQueue } from './sendQueue.js';

const ALIAS_TO_KEY: Record<string, string> = {
  ativacao: 'ativacoes',
  modulos: 'ativacoes',
  mutar: 'mute',
  silenciar: 'mute',
  desmutar: 'desmute',
  eujaeununca: 'eununca',
  moeda: 'caracoroa',
  arcade: 'jogos',
  games: 'jogos',
  ficha: 'perfilzueiro',
  terminar: 'divorciar',
  jogoshoje: 'futebol',
  placar: 'futebol',
  saldo: 'gold',
  carteira: 'gold',
  diaria: 'daily',
  resgatar: 'daily',
  work: 'trabalhar',
  emprego: 'trabalhar',
  dep: 'depositar',
  saque: 'sacar',
  doar: 'pixgold',
  transferirgold: 'pixgold',
  assaltar: 'roubar',
  loja: 'comprar',
  shop: 'comprar',
  topgold: 'rankgold',
  ricos: 'rankgold',
  plantacao: 'fazenda',
};

const ADMIN_KEYS = new Set([
  'ativacoes',
  'mute',
  'desmute',
  'mutados',
  'inativos',
  'anotar',
  'delnota',
  'stickercmd',
  'sorteio',
  'sortear',
]);

function extractTarget(ctx: CommandContext, args: string[]): string | null {
  const ci = ctx.msg?.message?.extendedTextMessage?.contextInfo;
  if (Array.isArray(ci?.mentionedJid) && ci.mentionedJid.length > 0) return ci.mentionedJid[0];
  if (ci?.participant) return ci.participant;
  const digits = (args[0] || '').replace(/\D/g, '');
  if (digits.length >= 8) return `${digits}@s.whatsapp.net`;
  return null;
}

function reply(ctx: CommandContext, text: string, mentions?: string[]): Promise<void> {
  return sendQueue.sendHumanizedText(ctx.instanceId, ctx.sock, ctx.group.groupJid, text, {
    quoted: ctx.msg,
    mentions,
    simulateTyping: true,
    readKey: ctx.msg?.key,
  });
}

function replyWithOverride(
  ctx: CommandContext,
  defaultText: string,
  customReply?: string | null,
  mentions?: string[]
): Promise<void> {
  const final = customReply?.trim()
    ? customReply.includes('{padrao}')
      ? customReply.replace(/\{padrao\}/gi, defaultText)
      : customReply
    : defaultText;
  return reply(ctx, final, mentions);
}

async function saveGroupConfig(ctx: CommandContext): Promise<void> {
  await exec(
    `UPDATE whatsapp_groups SET config_json = ? WHERE tenant_id = ? AND group_jid = ?`,
    [JSON.stringify(ctx.group.config), ctx.tenantId, ctx.group.groupJid]
  );
}

class GroupModulesCommandHandler {
  public async tryHandle(ctx: CommandContext, cmdRaw: string, args: string[]): Promise<boolean> {
    return this.executeByKey(ctx, cmdRaw, args, null, true);
  }

  public async executeByKey(
    ctx: CommandContext,
    commandKeyRaw: string,
    args: string[],
    customReplyIfSet?: string | null,
    enforceAdminFallback = false
  ): Promise<boolean> {
    const normalized = commandKeyRaw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    const cmd = ALIAS_TO_KEY[normalized] || normalized;
    const cfg = ctx.group.config;
    const senderName = ctx.senderName || ctx.senderJid.split('@')[0];

    if (enforceAdminFallback && ADMIN_KEYS.has(cmd) && !ctx.isAdmin) {
      await reply(ctx, '[FECHADO] Apenas administradores podem executar este comando.');
      return true;
    }

    // =========================================================================
    // 1. CENTRAL DE ATIVAÇÕES (!ativacoes)
    // =========================================================================
    if (cmd === 'ativacoes') {
      const toggleKey = (args[0] || '').toLowerCase();
      const stateArg = (args[1] || '').toLowerCase();
      const onOff = (cur: boolean) =>
        stateArg === 'on' || stateArg === '1' || stateArg === 'ligar'
          ? true
          : stateArg === 'off' || stateArg === '0' || stateArg === 'desligar'
          ? false
          : !cur;

      const toggleMap: Record<string, () => boolean> = {
        x9: () => (cfg.x9.enabled = onOff(cfg.x9.enabled)),
        saudacao: () => (cfg.greeting.enabled = onOff(cfg.greeting.enabled)),
        autoresposta: () => (cfg.autoResponse.enabled = onOff(cfg.autoResponse.enabled)),
        autofig: () => (cfg.autoSticker.enabled = onOff(cfg.autoSticker.enabled)),
        autobaixar: () => (cfg.autoDownload.enabled = onOff(cfg.autoDownload.enabled)),
        leveling: () => (cfg.leveling.enabled = onOff(cfg.leveling.enabled)),
        gold: () => (cfg.economy.enabled = onOff(cfg.economy.enabled)),
        brincadeira: () => (cfg.fun.enabled = onOff(cfg.fun.enabled)),
        diversao: () => (cfg.fun.enabled = onOff(cfg.fun.enabled)),
        nsfw: () => (cfg.fun.nsfwEnabled = onOff(cfg.fun.nsfwEnabled)),
        antipagamento: () => (cfg.extraProtections.antiPayment = onOff(cfg.extraProtections.antiPayment)),
        anticatalogo: () => (cfg.extraProtections.antiCatalog = onOff(cfg.extraProtections.antiCatalog)),
        antiinterativo: () => (cfg.extraProtections.antiInteractive = onOff(cfg.extraProtections.antiInteractive)),
        antienquete: () => (cfg.extraProtections.antiPoll = onOff(cfg.extraProtections.antiPoll)),
        antievento: () => (cfg.extraProtections.antiEvent = onOff(cfg.extraProtections.antiEvent)),
        anticanal: () => (cfg.extraProtections.antiChannel = onOff(cfg.extraProtections.antiChannel)),
        antistatus: () => (cfg.extraProtections.antiStatus = onOff(cfg.extraProtections.antiStatus)),
        antifiggrande: () => (cfg.extraProtections.antiGiantSticker = onOff(cfg.extraProtections.antiGiantSticker)),
        antilottie: () => (cfg.extraProtections.antiLottieSticker = onOff(cfg.extraProtections.antiLottieSticker)),
        antiviewonce: () => (cfg.extraProtections.antiViewOnceSticker = onOff(cfg.extraProtections.antiViewOnceSticker)),
        modofig: () => (cfg.extraProtections.stickerOnlyMode = onOff(cfg.extraProtections.stickerOnlyMode)),
        antichamada: () => (cfg.extraProtections.antiCall = onOff(cfg.extraProtections.antiCall)),
        antirepeticao: () => (cfg.extraProtections.antiRepeatSpam = onOff(cfg.extraProtections.antiRepeatSpam)),
        antirouboadmin: () => (cfg.extraProtections.antiAdminTheft = onOff(cfg.extraProtections.antiAdminTheft)),
        inativos: () => (cfg.inactivity.enabled = onOff(cfg.inactivity.enabled)),
        aluguel: () => (cfg.groupRental.enabled = onOff(cfg.groupRental.enabled)),
      };

      if (toggleKey && toggleMap[toggleKey]) {
        const nextVal = toggleMap[toggleKey]();
        await saveGroupConfig(ctx);
        await replyWithOverride(
          ctx,
          `[MODULO] *${toggleKey.toUpperCase()}* agora está: ${nextVal ? '[ATIVADO]' : '[DESATIVADO]'}`,
          customReplyIfSet
        );
        return true;
      }

      const b = (v: boolean) => (v ? '[ON]' : '[OFF]');
      await replyWithOverride(
        ctx,
        `[MODULOS] *CENTRAL DE ATIVAÇÕES — ${ctx.group.name}*\n\n` +
          `*MODOS:*\n` +
          `${b(cfg.fun.enabled)} \`!ativacoes brincadeira\` (Jogos & Diversão)\n` +
          `${b(cfg.economy.enabled)} \`!ativacoes gold\` (Economia, Cassino, RPG)\n` +
          `${b(cfg.leveling.enabled)} \`!ativacoes leveling\` (XP & Patentes)\n` +
          `${b(cfg.x9.enabled)} \`!ativacoes x9\` (Dedo-duro de apagadas/editadas)\n` +
          `${b(cfg.fun.nsfwEnabled)} \`!ativacoes nsfw\` (Conteúdo +18)\n\n` +
          `*PROTEÇÕES AVANÇADAS:*\n` +
          `${b(cfg.extraProtections.antiPayment)} \`antipagamento\` | ${b(cfg.extraProtections.antiCatalog)} \`anticatalogo\`\n` +
          `${b(cfg.extraProtections.antiInteractive)} \`antiinterativo\` | ${b(cfg.extraProtections.antiPoll)} \`antienquete\`\n` +
          `${b(cfg.extraProtections.antiEvent)} \`antievento\` | ${b(cfg.extraProtections.antiChannel)} \`anticanal\`\n` +
          `${b(cfg.extraProtections.antiStatus)} \`antistatus\` | ${b(cfg.extraProtections.antiGiantSticker)} \`antifiggrande\`\n` +
          `${b(cfg.extraProtections.antiLottieSticker)} \`antilottie\` | ${b(cfg.extraProtections.antiViewOnceSticker)} \`antiviewonce\`\n` +
          `${b(cfg.extraProtections.stickerOnlyMode)} \`modofig\` | ${b(cfg.extraProtections.antiRepeatSpam)} \`antirepeticao\`\n\n` +
          `*AUTOMAÇÃO:*\n` +
          `${b(cfg.greeting.enabled)} \`saudacao\` | ${b(cfg.autoResponse.enabled)} \`autoresposta\`\n` +
          `${b(cfg.autoSticker.enabled)} \`autofig\` | ${b(cfg.inactivity.enabled)} \`inativos\`\n\n` +
          `Use \`!ativacoes <chave> [on|off]\` ou configure tudo na Central Modular do Painel Web.`,
        customReplyIfSet
      );
      return true;
    }

    // =========================================================================
    // 2. ADMINISTRAÇÃO EXTRA (Mute, Inativos, Notas, Sticker-Cmd, Sorteio)
    // =========================================================================
    if (cmd === 'mute') {
      const target = extractTarget(ctx, args);
      if (!target) {
        await reply(ctx, 'Uso: `!mutar @usuario [minutos]`');
        return true;
      }
      const mins = parseInt(args[1] || '15', 10) || 15;
      await moderationEngine.muteUser(ctx.tenantId, ctx.group.groupJid, target, mins, 'Mutado por admin', ctx.senderJid);
      await replyWithOverride(
        ctx,
        `[SILENCIADO] @${target.split('@')[0].split(':')[0]} foi silenciado(a) por *${mins} min*.`,
        customReplyIfSet,
        [target]
      );
      return true;
    }

    if (cmd === 'desmute') {
      const target = extractTarget(ctx, args);
      if (!target) {
        await reply(ctx, 'Uso: `!desmutar @usuario`');
        return true;
      }
      await moderationEngine.unmuteUser(ctx.tenantId, ctx.group.groupJid, target);
      await replyWithOverride(
        ctx,
        `[LIBERADO] @${target.split('@')[0].split(':')[0]} foi desmutado(a).`,
        customReplyIfSet,
        [target]
      );
      return true;
    }

    if (cmd === 'mutados') {
      const list = await moderationEngine.listMutedUsers(ctx.tenantId, ctx.group.groupJid);
      if (!list.length) {
        await replyWithOverride(ctx, '[INFO] Nenhum membro mutado no momento.', customReplyIfSet);
        return true;
      }
      const lines = list.map((m) => `• @${m.member_jid.split('@')[0].split(':')[0]} (${m.reason || 'sem motivo'})`);
      await replyWithOverride(
        ctx,
        `[MUTADOS] *MEMBROS SILENCIADOS:*\n${lines.join('\n')}`,
        customReplyIfSet,
        list.map((m) => m.member_jid)
      );
      return true;
    }

    if (cmd === 'inativos') {
      const days = cfg.inactivity?.daysThreshold || 15;
      const minMsgs = cfg.inactivity?.minMessages || 5;
      const list = await automationExtrasService.listInactiveMembers(ctx.tenantId, ctx.group.groupJid, days, minMsgs);
      if (!list.length) {
        await replyWithOverride(
          ctx,
          `[OK] Nenhum membro inativo encontrado (critério: < ${minMsgs} msgs ou ${days}d sem falar).`,
          customReplyIfSet
        );
        return true;
      }
      const lines = list.slice(0, 20).map((m) => `• ${m.memberName || m.memberJid.split('@')[0]} (${m.messageCount} msgs)`);
      await replyWithOverride(ctx, `[INATIVOS] *MEMBROS INATIVOS (${list.length}):*\n${lines.join('\n')}`, customReplyIfSet);
      return true;
    }

    if (cmd === 'anotar') {
      const joined = args.join(' ');
      const sep = joined.indexOf('|');
      if (sep === -1) {
        await reply(ctx, 'Uso: `!anotar titulo | conteúdo da anotação`');
        return true;
      }
      const title = joined.slice(0, sep).trim();
      const content = joined.slice(sep + 1).trim();
      await automationExtrasService.saveNote(ctx.tenantId, ctx.group.groupJid, title, content, ctx.senderJid);
      await replyWithOverride(ctx, `[NOTA] Anotação *${title}* salva com sucesso!`, customReplyIfSet);
      return true;
    }

    if (cmd === 'nota') {
      const title = args.join(' ').trim();
      if (!title) {
        await reply(ctx, 'Uso: `!nota <titulo>`');
        return true;
      }
      const content = await automationExtrasService.getNote(ctx.tenantId, ctx.group.groupJid, title);
      await replyWithOverride(
        ctx,
        content ? `[NOTA] *${title}:*\n${content}` : `[ERRO] Anotação *${title}* não encontrada.`,
        customReplyIfSet
      );
      return true;
    }

    if (cmd === 'notas') {
      const notes = await automationExtrasService.listNotes(ctx.tenantId, ctx.group.groupJid);
      if (!notes.length) {
        await replyWithOverride(ctx, '[INFO] Nenhuma anotação cadastrada neste grupo.', customReplyIfSet);
        return true;
      }
      await replyWithOverride(
        ctx,
        `[NOTAS] *ANOTAÇÕES DO GRUPO:*\n${notes.map((n) => `• \`!nota ${n.title}\``).join('\n')}`,
        customReplyIfSet
      );
      return true;
    }

    if (cmd === 'delnota') {
      const title = args.join(' ').trim();
      const ok = await automationExtrasService.deleteNote(ctx.tenantId, ctx.group.groupJid, title);
      await replyWithOverride(
        ctx,
        ok ? `[OK] Anotação *${title}* apagada.` : `[ERRO] Anotação não encontrada.`,
        customReplyIfSet
      );
      return true;
    }

    if (cmd === 'stickercmd') {
      const quotedSticker = ctx.msg?.message?.extendedTextMessage?.contextInfo?.quotedMessage?.stickerMessage;
      const commandText = args.join(' ').trim();
      if (!quotedSticker?.fileSha256 || !commandText) {
        await reply(ctx, 'Responda a uma figurinha com `!stickercmd !comando`');
        return true;
      }
      const sha = Buffer.from(quotedSticker.fileSha256).toString('base64');
      await automationExtrasService.registerStickerCommand(ctx.tenantId, ctx.group.groupJid, sha, commandText, ctx.senderJid);
      await replyWithOverride(ctx, `[OK] Figurinha vinculada ao comando *${commandText}*!`, customReplyIfSet);
      return true;
    }

    if (cmd === 'sorteio') {
      if (!cfg.fun.enabled || !cfg.fun.rafflesEnabled) {
        await reply(ctx, '[INFO] Sorteios desativados neste grupo.');
        return true;
      }
      const prize = args.join(' ').trim() || 'Prêmio Surpresa';
      await replyWithOverride(
        ctx,
        await gamesChatService.createRaffle(ctx.tenantId, ctx.group.groupJid, 'Sorteio', prize, ctx.senderJid),
        customReplyIfSet
      );
      return true;
    }

    if (cmd === 'participar') {
      if (!cfg.fun.enabled || !cfg.fun.rafflesEnabled) return true;
      await replyWithOverride(ctx, await gamesChatService.joinRaffle(ctx.tenantId, ctx.group.groupJid, ctx.senderJid), customReplyIfSet);
      return true;
    }

    if (cmd === 'sortear') {
      const res = await gamesChatService.drawRaffle(ctx.tenantId, ctx.group.groupJid);
      await replyWithOverride(ctx, res.text, customReplyIfSet, res.winnerJid ? [res.winnerJid] : undefined);
      return true;
    }

    // =========================================================================
    // 3. STATUS AFK
    // =========================================================================
    if (cmd === 'afk') {
      const reason = args.join(' ').trim() || 'Ausente';
      await automationExtrasService.setAfk(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, reason);
      await replyWithOverride(
        ctx,
        `[AFK] @${ctx.senderJid.split('@')[0].split(':')[0]} agora está ausente: *${reason}*`,
        customReplyIfSet,
        [ctx.senderJid]
      );
      return true;
    }

    // =========================================================================
    // 4. DIVERSÃO, JOGOS DE CHAT, HTML5, MEDIDORES, RELACIONAMENTO, FUTEBOL
    // =========================================================================
    if (cmd === 'forca') {
      if (!cfg.fun.enabled || !cfg.fun.chatGamesEnabled) {
        await reply(ctx, '[INFO] Jogos desativados neste grupo (`!ativacoes brincadeira`).');
        return true;
      }
      const guess = args.join(' ').trim();
      await replyWithOverride(
        ctx,
        guess
          ? await gamesChatService.playForca(ctx.tenantId, ctx.group.groupJid, guess)
          : await gamesChatService.startForca(ctx.tenantId, ctx.group.groupJid),
        customReplyIfSet
      );
      return true;
    }

    if (cmd === 'termo') {
      if (!cfg.fun.enabled || !cfg.fun.chatGamesEnabled) return true;
      const guess = args.join(' ').trim();
      await replyWithOverride(
        ctx,
        guess
          ? await gamesChatService.playTermo(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, guess)
          : await gamesChatService.startTermo(ctx.tenantId, ctx.group.groupJid, ctx.senderJid),
        customReplyIfSet
      );
      return true;
    }

    if (cmd === 'gartic') {
      if (!cfg.fun.enabled || !cfg.fun.chatGamesEnabled) return true;
      const guess = args.join(' ').trim();
      if (!guess) {
        await replyWithOverride(ctx, await gamesChatService.startGartic(ctx.tenantId, ctx.group.groupJid), customReplyIfSet);
        return true;
      }
      const res = await gamesChatService.checkWordGuess(ctx.tenantId, ctx.group.groupJid, 'gartic', guess);
      await replyWithOverride(
        ctx,
        res.message || (await gamesChatService.startGartic(ctx.tenantId, ctx.group.groupJid)),
        customReplyIfSet
      );
      return true;
    }

    if (cmd === 'anagrama') {
      if (!cfg.fun.enabled || !cfg.fun.chatGamesEnabled) return true;
      const guess = args.join(' ').trim();
      if (!guess) {
        await replyWithOverride(ctx, await gamesChatService.startAnagrama(ctx.tenantId, ctx.group.groupJid), customReplyIfSet);
        return true;
      }
      const res = await gamesChatService.checkWordGuess(ctx.tenantId, ctx.group.groupJid, 'anagrama', guess);
      await replyWithOverride(
        ctx,
        res.message || (await gamesChatService.startAnagrama(ctx.tenantId, ctx.group.groupJid)),
        customReplyIfSet
      );
      return true;
    }

    if (cmd === 'quiz') {
      if (!cfg.fun.enabled || !cfg.fun.chatGamesEnabled) return true;
      const guess = args.join(' ').trim();
      if (!guess) {
        await replyWithOverride(ctx, await gamesChatService.startQuiz(ctx.tenantId, ctx.group.groupJid), customReplyIfSet);
        return true;
      }
      const res = await gamesChatService.checkWordGuess(ctx.tenantId, ctx.group.groupJid, 'quiz', guess);
      await replyWithOverride(
        ctx,
        res.message || (await gamesChatService.startQuiz(ctx.tenantId, ctx.group.groupJid)),
        customReplyIfSet
      );
      return true;
    }

    if (cmd === 'eununca') {
      if (!cfg.fun.enabled || !cfg.fun.chatGamesEnabled) return true;
      await replyWithOverride(ctx, `[EU NUNCA] *EU NUNCA...*\n\n"${gamesChatService.getRandomEuNunca()}"`, customReplyIfSet);
      return true;
    }

    if (cmd === 'roletarussa') {
      if (!cfg.fun.enabled || !cfg.fun.chatGamesEnabled) return true;
      const boom = Math.random() < 1 / 6;
      await replyWithOverride(
        ctx,
        boom ? `[BANG] *BANG!* ${senderName} caiu na roleta russa!` : `[CLICK] *Click!* ${senderName} sobreviveu!`,
        customReplyIfSet
      );
      return true;
    }

    if (cmd === 'caracoroa') {
      if (!cfg.fun.enabled || !cfg.fun.chatGamesEnabled) return true;
      const res = Math.random() < 0.5 ? '[MOEDA] *CARA!*' : '[MOEDA] *COROA!*';
      await replyWithOverride(ctx, res, customReplyIfSet);
      return true;
    }

    if (cmd === 'ppt') {
      if (!cfg.fun.enabled || !cfg.fun.chatGamesEnabled) return true;
      const userPick = (args[0] || '').toLowerCase();
      const opts = ['pedra', 'papel', 'tesoura'];
      if (!opts.includes(userPick)) {
        await reply(ctx, 'Uso: `!ppt pedra|papel|tesoura`');
        return true;
      }
      const botPick = opts[Math.floor(Math.random() * 3)];
      let outcome = 'Empate!';
      if (
        (userPick === 'pedra' && botPick === 'tesoura') ||
        (userPick === 'papel' && botPick === 'pedra') ||
        (userPick === 'tesoura' && botPick === 'papel')
      ) {
        outcome = 'Você venceu!';
      } else if (userPick !== botPick) {
        outcome = 'Eu venci!';
      }
      await replyWithOverride(ctx, `[PPT] Você: *${userPick}* | Bot: *${botPick}*\n${outcome}`, customReplyIfSet);
      return true;
    }

    if (cmd === 'jogos') {
      if (!cfg.fun.enabled || !cfg.fun.html5GamesEnabled) {
        await reply(ctx, '[INFO] Jogos HTML5 desativados neste grupo.');
        return true;
      }
      const disabledSlugs = new Set((cfg.fun.disabledGameSlugs || []).map((s) => s.toLowerCase()));
      const catalog = gamesChatService
        .listHtml5Games()
        .filter((g) => !disabledSlugs.has(g.slug.toLowerCase()));
      const queryStr = args.join(' ').trim().toLowerCase();
      const baseUrl = env.publicAppUrl || `http://localhost:${env.port}`;

      if (!catalog.length) {
        await replyWithOverride(ctx, '[ARCADE] Todos os jogos HTML5 foram ocultados nas configurações deste grupo.', customReplyIfSet);
        return true;
      }

      if (queryStr && !/^\d+$/.test(queryStr)) {
        const matches = catalog.filter(
          (g) => g.slug.toLowerCase().includes(queryStr) || g.titulo.toLowerCase().includes(queryStr)
        );
        if (!matches.length) {
          await reply(ctx, `[ARCADE] Nenhum jogo encontrado para "${queryStr}". Use \`!jogos\` para listar.`);
          return true;
        }
        const lines = matches.slice(0, 12).map((g) => `• *${g.titulo}*\n  ${baseUrl}/games/${g.slug}`);
        await replyWithOverride(ctx, `[ARCADE] *JOGOS ENCONTRADOS (${matches.length}):*\n\n${lines.join('\n')}`, customReplyIfSet);
        return true;
      }

      const page = Math.max(1, parseInt(args[0] || '1', 10) || 1);
      const pageSize = 15;
      const totalPages = Math.max(1, Math.ceil(catalog.length / pageSize));
      const slice = catalog.slice((page - 1) * pageSize, page * pageSize);
      const lines = slice.map((g) => `• *${g.titulo}* — ${baseUrl}/games/${g.slug}`);
      await replyWithOverride(
        ctx,
        `[ARCADE] *ARCADE (${catalog.length} Jogos HTML5)* — Página ${page}/${totalPages}\n\n${lines.join('\n')}\n\nUse \`!jogos <nome>\` para buscar ou \`!jogos ${page + 1}\` para próxima página.`,
        customReplyIfSet
      );
      return true;
    }

    if (cmd === 'medidor') {
      if (!cfg.fun.enabled || !cfg.fun.metersEnabled) return true;
      const cat = (args[0] || '').toLowerCase();
      const cats = funSocialService.getAvailableMeterCategories();
      if (!cat) {
        await reply(ctx, `[MEDIDORES] *CATEGORIAS DISPONÍVEIS:*\n${cats.slice(0, 30).join(', ')}\n\nUso: \`!medidor sorte @usuario\``);
        return true;
      }
      const target = extractTarget(ctx, args.slice(1));
      const targetLabel = target ? `@${target.split('@')[0].split(':')[0]}` : senderName;
      const res = funSocialService.getMeterResult(cat, targetLabel);
      await replyWithOverride(ctx, res.text, customReplyIfSet, target ? [target] : undefined);
      return true;
    }

    if (cmd === 'perfilzueiro') {
      if (!cfg.fun.enabled || !cfg.fun.metersEnabled) return true;
      const target = extractTarget(ctx, args);
      const targetLabel = target ? `@${target.split('@')[0].split(':')[0]}` : senderName;
      await replyWithOverride(ctx, funSocialService.generateFunnyProfile(targetLabel), customReplyIfSet, target ? [target] : undefined);
      return true;
    }

    if (cmd === 'namorar' || cmd === 'casar') {
      if (!cfg.fun.enabled || !cfg.fun.relationshipEnabled) return true;
      const target = extractTarget(ctx, args);
      if (!target) {
        await reply(ctx, `Uso: \`!${cmd} @usuario\``);
        return true;
      }
      const txt = await funSocialService.propose(
        ctx.tenantId,
        ctx.group.groupJid,
        ctx.senderJid,
        target,
        cmd === 'casar' ? 'married' : 'dating'
      );
      await replyWithOverride(ctx, txt, customReplyIfSet, [ctx.senderJid, target]);
      return true;
    }

    if (cmd === 'divorciar') {
      if (!cfg.fun.enabled || !cfg.fun.relationshipEnabled) return true;
      await replyWithOverride(ctx, await funSocialService.divorce(ctx.tenantId, ctx.group.groupJid, ctx.senderJid), customReplyIfSet);
      return true;
    }

    if (cmd === 'beijar' || cmd === 'abracar') {
      if (!cfg.fun.enabled || !cfg.fun.relationshipEnabled) return true;
      const target = extractTarget(ctx, args);
      if (!target) {
        await reply(ctx, `Uso: \`!${cmd} @usuario\``);
        return true;
      }
      const a = `@${ctx.senderJid.split('@')[0].split(':')[0]}`;
      const b = `@${target.split('@')[0].split(':')[0]}`;
      const txt = cmd === 'beijar' ? `[BEIJO] ${a} deu um beijão em ${b}!` : `[ABRACO] ${a} deu um abraço apertado em ${b}!`;
      await replyWithOverride(ctx, txt, customReplyIfSet, [ctx.senderJid, target]);
      return true;
    }

    if (cmd === 'futebol') {
      if (!cfg.fun.enabled || !cfg.fun.footballEnabled) return true;
      await replyWithOverride(ctx, await funSocialService.getTodayMatches(), customReplyIfSet);
      return true;
    }

    // =========================================================================
    // 5. ECONOMIA GOLD, CASSINO, FAZENDA, RPG
    // =========================================================================
    const ecoCmds = new Set([
      'gold', 'daily', 'trabalhar', 'depositar', 'sacar', 'pixgold', 'roubar', 'comprar', 'rankgold',
      'slot', 'double', 'aviator', 'caixa', 'corrida', 'minerar', 'pescar', 'plantar', 'colher', 'fazenda', 'dungeon', 'arena',
    ]);
    if (ecoCmds.has(cmd)) {
      if (!cfg.economy.enabled) {
        await reply(ctx, '[INFO] O *Modo Gold (Economia)* está desativado neste grupo (`!ativacoes gold`).');
        return true;
      }
      const ecoCfg = cfg.economy;

      if (cmd === 'gold') {
        const u = await economyService.getOrCreateUser(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, senderName, ecoCfg.maxEnergy);
        await replyWithOverride(
          ctx,
          `${ecoCfg.currencyEmoji} *SALDO DE ${senderName.toUpperCase()}*\n` +
            `• Carteira: *${u.wallet} ${ecoCfg.currencyName}*\n` +
            `• Banco: *${u.bank} ${ecoCfg.currencyName}*\n` +
            `• Energia: *${u.energy}/${ecoCfg.maxEnergy}*`,
          customReplyIfSet
        );
        return true;
      }
      if (cmd === 'daily') {
        await replyWithOverride(ctx, await economyService.claimDaily(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, senderName, ecoCfg), customReplyIfSet);
        return true;
      }
      if (cmd === 'trabalhar') {
        await replyWithOverride(ctx, await economyService.work(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, senderName, ecoCfg), customReplyIfSet);
        return true;
      }
      if (cmd === 'depositar') {
        await replyWithOverride(ctx, await economyService.depositBank(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, args[0] || '', ecoCfg), customReplyIfSet);
        return true;
      }
      if (cmd === 'sacar') {
        await replyWithOverride(ctx, await economyService.withdrawBank(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, args[0] || '', ecoCfg), customReplyIfSet);
        return true;
      }
      if (cmd === 'pixgold') {
        const target = extractTarget(ctx, args);
        const amount = parseInt(args[1] || args[0] || '0', 10);
        if (!target || !amount) {
          await reply(ctx, 'Uso: `!pixgold @usuario <valor>`');
          return true;
        }
        await replyWithOverride(
          ctx,
          await economyService.transfer(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, target, amount, ecoCfg),
          customReplyIfSet
        );
        return true;
      }
      if (cmd === 'roubar') {
        const target = extractTarget(ctx, args);
        if (!target) {
          await reply(ctx, 'Uso: `!roubar @usuario`');
          return true;
        }
        await replyWithOverride(ctx, await economyService.robUser(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, target, ecoCfg), customReplyIfSet);
        return true;
      }
      if (cmd === 'comprar') {
        await replyWithOverride(
          ctx,
          await economyService.buyShopItem(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, args[0] || '', ecoCfg),
          customReplyIfSet
        );
        return true;
      }
      if (cmd === 'rankgold') {
        const rows = await economyService.getRichRanking(ctx.tenantId, ctx.group.groupJid, 10);
        if (!rows.length) {
          await replyWithOverride(ctx, '[INFO] Ninguém tem saldo registrado ainda.', customReplyIfSet);
          return true;
        }
        const lines = rows.map(
          (r, i) => `${i + 1}. *${r.member_name || r.member_jid.split('@')[0]}* — ${r.total} ${ecoCfg.currencyEmoji}`
        );
        await replyWithOverride(ctx, `[RANKING] *RANKING DE RIQUEZA (${ecoCfg.currencyName})*\n\n${lines.join('\n')}`, customReplyIfSet);
        return true;
      }
      if (cmd === 'slot') {
        await replyWithOverride(
          ctx,
          await casinoService.playSlot(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, parseInt(args[0] || '0', 10), ecoCfg),
          customReplyIfSet
        );
        return true;
      }
      if (cmd === 'double') {
        await replyWithOverride(
          ctx,
          await casinoService.playDouble(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, args[0] || '', parseInt(args[1] || '0', 10), ecoCfg),
          customReplyIfSet
        );
        return true;
      }
      if (cmd === 'aviator') {
        await replyWithOverride(
          ctx,
          await casinoService.playAviator(
            ctx.tenantId,
            ctx.group.groupJid,
            ctx.senderJid,
            parseInt(args[0] || '0', 10),
            parseFloat(args[1] || '2'),
            ecoCfg
          ),
          customReplyIfSet
        );
        return true;
      }
      if (cmd === 'caixa') {
        await replyWithOverride(
          ctx,
          await casinoService.playMysteryBox(
            ctx.tenantId,
            ctx.group.groupJid,
            ctx.senderJid,
            parseInt(args[0] || '2', 10),
            parseInt(args[1] || '0', 10),
            ecoCfg
          ),
          customReplyIfSet
        );
        return true;
      }
      if (cmd === 'corrida') {
        await replyWithOverride(
          ctx,
          await casinoService.playHorseRace(
            ctx.tenantId,
            ctx.group.groupJid,
            ctx.senderJid,
            parseInt(args[0] || '1', 10),
            parseInt(args[1] || '0', 10),
            ecoCfg
          ),
          customReplyIfSet
        );
        return true;
      }
      if (cmd === 'minerar') {
        await replyWithOverride(ctx, await rpgFarmService.mine(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, ecoCfg), customReplyIfSet);
        return true;
      }
      if (cmd === 'pescar') {
        await replyWithOverride(ctx, await rpgFarmService.fish(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, ecoCfg), customReplyIfSet);
        return true;
      }
      if (cmd === 'plantar') {
        await replyWithOverride(ctx, await rpgFarmService.plantCrop(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, args[0] || '', ecoCfg), customReplyIfSet);
        return true;
      }
      if (cmd === 'colher') {
        await replyWithOverride(ctx, await rpgFarmService.harvestCrop(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, ecoCfg), customReplyIfSet);
        return true;
      }
      if (cmd === 'fazenda') {
        await replyWithOverride(ctx, await rpgFarmService.getFarmStatus(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, ecoCfg), customReplyIfSet);
        return true;
      }
      if (cmd === 'dungeon') {
        await replyWithOverride(ctx, await rpgFarmService.enterDungeon(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, ecoCfg), customReplyIfSet);
        return true;
      }
      if (cmd === 'arena') {
        const target = extractTarget(ctx, args);
        if (!target) {
          await reply(ctx, 'Uso: `!arena @oponente`');
          return true;
        }
        await replyWithOverride(ctx, await rpgFarmService.arenaFight(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, target, ecoCfg), customReplyIfSet);
        return true;
      }
    }

    return false;
  }
}

export const groupModulesCommandHandler = new GroupModulesCommandHandler();
