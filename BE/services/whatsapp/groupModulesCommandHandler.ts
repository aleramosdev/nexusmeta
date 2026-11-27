import { env } from '../../config/env.js';
import { communityEngagementRepository } from '../../repositories/communityEngagementRepository.js';
import { groupsRepository } from '../../repositories/groupsRepository.js';
import { inboxRepository } from '../../repositories/inboxRepository.js';
import { BRAZIL_AND_GLOBAL_TIMEZONES, formatNowInTimezone, isValidTimezone } from '../../utils/timezone.js';
import {
  computeBufferSha256Base64,
  renderStyledStickerWebp,
  resolveStickerModelStyle,
  STICKER_MODEL_CATALOG,
} from '../ai/aiAvatarService.js';
import { fridayEngine } from '../ai/fridayEngine.js';
import { voiceTtsService } from '../ai/voiceTtsService.js';
import { paymentService } from '../billing/paymentService.js';
import { automationExtrasService } from './automationExtrasService.js';
import { casinoService } from './casinoService.js';
import type { CommandContext } from './commandRouter.js';
import { economyService } from './economyService.js';
import { emojiGoldService } from './emojiGoldService.js';
import { funSocialService } from './funSocialService.js';
import { gamesChatService } from './gamesChatService.js';
import { mediaDownloadService } from './mediaDownloadService.js';
import { mediaStickerToolsService } from './mediaStickerToolsService.js';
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
  pote: 'cofre',
  bilhete: 'loteria',
  chuvagold: 'chuva',
  rain: 'chuva',
  medalhas: 'conquistas',
  trofeus: 'conquistas',
  stamina: 'energia',
  credito: 'emprestimo',
  emprestar: 'emprestimo',
  aplicar: 'investir',
  rendimento: 'investir',
  forjar: 'craft',
  forja: 'craft',
  market: 'mercado',
  vender: 'mercado',
  apostar: 'duelo',
  x1: 'duelo',
  revanche: 'vinganca',
  quests: 'missoes',
  tarefas: 'missoes',
  '21': 'blackjack',
  vinteeum: 'blackjack',
  acumulado: 'jackpot',
  jogodobicho: 'bicho',
  cartela: 'bingo',
  heroi: 'rpg',
  classe: 'rpg',
  skins: 'rpg',
  mascote: 'pet',
  torreinfinita: 'torre',
  chefe: 'boss',
  raid: 'boss',
  genio: 'akinator',
  jogodavelha: 'velha',
  tabuleiro: 'damas',
  enigma: 'charada',
  numero: 'adivinha',
  fakemsg: 'printfake',
  citacao: 'printfake',
  ship: 'casal',
  shippar: 'casal',
  top3: 'top5',
  rankzueiro: 'top5',
  chute: 'tapa',
  cafune: 'tapa',
  dancar: 'tapa',
  s: 'sticker',
  f: 'sticker',
  fig: 'sticker',
  figurinha: 'sticker',
  saudio: 'saudio',
  fga: 'saudio',
  figa: 'saudio',
  fgaudio: 'saudio',
  faudio: 'saudio',
  figsom: 'saudio',
  stickervoz: 'saudio',
  figaudio: 'saudio',
  audiofig: 'saudio',
  figvoz: 'saudio',
  stickeraudio: 'saudio',
  vincularaudio: 'saudio',
  quote: 'quote',
  q: 'quote',
  figquote: 'quote',
  figbalao: 'quote',
  balao: 'quote',
  fignome: 'fignome',
  rename: 'fignome',
  take: 'fignome',
  exif: 'fignome',
  figpack: 'fignome',
  toimg: 'toimg',
  paraimg: 'toimg',
  figimg: 'toimg',
  imgfig: 'toimg',
  attp: 'ttp',
  figbrat: 'brat',
  figmeme: 'figpronta',
  figanime: 'figpronta',
  figemoji: 'figpronta',
  figdesenho: 'figpronta',
  figraiva: 'figpronta',
  filtro: 'efeito',
  meme: 'efeito',
  baixar: 'play',
  musica: 'play',
  download: 'play',
  yt: 'play',
  tiktok: 'play',
  tts: 'voz',
  efeitoaudio: 'voz',
  falar: 'voz',
  lyrics: 'letra',
  busca: 'pesquisar',
  google: 'pesquisar',
  imagem: 'pesquisar',
  vencimento: 'aluguel',
  assinaturagrupo: 'aluguel',
  pixaluguel: 'renovar',
  pagaraluguel: 'renovar',
  transmissao: 'divulgar',
  aviso_geral: 'divulgar',
  saude: 'diagnostico',
  checkup: 'diagnostico',
  diag: 'diagnostico',
  horario: 'fuso',
  hora: 'fuso',
  timezone: 'fuso',
  novidades: 'changelogs',
  versao: 'changelogs',
  atualizacoes: 'changelogs',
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
  'aluguel',
  'renovar',
  'divulgar',
  'diagnostico',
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
  await groupsRepository.updateGroupConfigByJid(
    ctx.tenantId,
    ctx.group.groupJid,
    JSON.stringify(ctx.group.config)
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
    // 1. CENTRAL DE ATIVAÇÕES NUMERADA (!ativacoes)
    // =========================================================================
    if (cmd === 'ativacoes') {
      const rawKey = (args[0] || '').toLowerCase();
      const stateArg = (args[1] || '').toLowerCase();
      const onOff = (cur: boolean) =>
        stateArg === 'on' || stateArg === '1' || stateArg === 'ligar'
          ? true
          : stateArg === 'off' || stateArg === '0' || stateArg === 'desligar'
          ? false
          : !cur;

      const numberedEntries: Array<{ num: number; key: string; label: string; get: () => boolean; toggle: () => boolean }> = [
        { num: 1, key: 'brincadeira', label: 'Modo Brincadeira', get: () => cfg.fun.enabled, toggle: () => (cfg.fun.enabled = onOff(cfg.fun.enabled)) },
        { num: 2, key: 'gold', label: 'Modo Gold (Economia)', get: () => cfg.economy.enabled, toggle: () => (cfg.economy.enabled = onOff(cfg.economy.enabled)) },
        { num: 3, key: 'leveling', label: 'Modo Leveling (XP)', get: () => cfg.leveling.enabled, toggle: () => (cfg.leveling.enabled = onOff(cfg.leveling.enabled)) },
        { num: 4, key: 'x9', label: 'Modo X9 (Auditoria)', get: () => cfg.x9.enabled, toggle: () => (cfg.x9.enabled = onOff(cfg.x9.enabled)) },
        { num: 5, key: 'nsfw', label: 'Modo NSFW (+18)', get: () => cfg.fun.nsfwEnabled, toggle: () => (cfg.fun.nsfwEnabled = onOff(cfg.fun.nsfwEnabled)) },
        {
          num: 6,
          key: 'antilink',
          label: 'Anti Link',
          get: () => cfg.antiLinkMode !== 'off',
          toggle: () => {
            const next = onOff(cfg.antiLinkMode !== 'off');
            cfg.antiLinkMode = next ? 'whatsapp_groups_only' : 'off';
            return next;
          },
        },
        { num: 7, key: 'antiimagem', label: 'Anti Imagem', get: () => Boolean(cfg.blockImage), toggle: () => (cfg.blockImage = onOff(Boolean(cfg.blockImage))) },
        { num: 8, key: 'antivideo', label: 'Anti Vídeo', get: () => cfg.blockVideo, toggle: () => (cfg.blockVideo = onOff(cfg.blockVideo)) },
        { num: 9, key: 'antiaudio', label: 'Anti Áudio', get: () => cfg.blockAudio, toggle: () => (cfg.blockAudio = onOff(cfg.blockAudio)) },
        { num: 10, key: 'antifig', label: 'Anti Figurinha', get: () => cfg.blockSticker, toggle: () => (cfg.blockSticker = onOff(cfg.blockSticker)) },
        { num: 11, key: 'antifiggrande', label: 'Anti Figurinha Gigante', get: () => cfg.extraProtections.antiGiantSticker, toggle: () => (cfg.extraProtections.antiGiantSticker = onOff(cfg.extraProtections.antiGiantSticker)) },
        { num: 12, key: 'antilottie', label: 'Anti Figurinha Animada', get: () => cfg.extraProtections.antiLottieSticker, toggle: () => (cfg.extraProtections.antiLottieSticker = onOff(cfg.extraProtections.antiLottieSticker)) },
        { num: 13, key: 'antiviewonce', label: 'Anti Visualização Única', get: () => cfg.extraProtections.antiViewOnceSticker, toggle: () => (cfg.extraProtections.antiViewOnceSticker = onOff(cfg.extraProtections.antiViewOnceSticker)) },
        { num: 14, key: 'antidoc', label: 'Anti Documento/APK', get: () => cfg.blockDocumentApk, toggle: () => (cfg.blockDocumentApk = onOff(cfg.blockDocumentApk)) },
        { num: 15, key: 'anticontato', label: 'Anti Contato (vCard)', get: () => cfg.blockVcard, toggle: () => (cfg.blockVcard = onOff(cfg.blockVcard)) },
        { num: 16, key: 'antilocalizacao', label: 'Anti Localização', get: () => cfg.blockLocation, toggle: () => (cfg.blockLocation = onOff(cfg.blockLocation)) },
        { num: 17, key: 'antipagamento', label: 'Anti Pagamento', get: () => cfg.extraProtections.antiPayment, toggle: () => (cfg.extraProtections.antiPayment = onOff(cfg.extraProtections.antiPayment)) },
        { num: 18, key: 'anticatalogo', label: 'Anti Catálogo', get: () => cfg.extraProtections.antiCatalog, toggle: () => (cfg.extraProtections.antiCatalog = onOff(cfg.extraProtections.antiCatalog)) },
        { num: 19, key: 'antiinterativo', label: 'Anti Interativo', get: () => cfg.extraProtections.antiInteractive, toggle: () => (cfg.extraProtections.antiInteractive = onOff(cfg.extraProtections.antiInteractive)) },
        { num: 20, key: 'antienquete', label: 'Anti Enquete', get: () => cfg.extraProtections.antiPoll, toggle: () => (cfg.extraProtections.antiPoll = onOff(cfg.extraProtections.antiPoll)) },
        { num: 21, key: 'antievento', label: 'Anti Evento', get: () => cfg.extraProtections.antiEvent, toggle: () => (cfg.extraProtections.antiEvent = onOff(cfg.extraProtections.antiEvent)) },
        { num: 22, key: 'anticanal', label: 'Anti Canal', get: () => cfg.extraProtections.antiChannel, toggle: () => (cfg.extraProtections.antiChannel = onOff(cfg.extraProtections.antiChannel)) },
        { num: 23, key: 'antistatus', label: 'Anti Status', get: () => cfg.extraProtections.antiStatus, toggle: () => (cfg.extraProtections.antiStatus = onOff(cfg.extraProtections.antiStatus)) },
        { num: 24, key: 'antimarcacao', label: 'Anti Marcação Oculta', get: () => cfg.blockHiddenMentions, toggle: () => (cfg.blockHiddenMentions = onOff(cfg.blockHiddenMentions)) },
        { num: 25, key: 'antirepeticao', label: 'Anti Repetição', get: () => cfg.extraProtections.antiRepeatSpam, toggle: () => (cfg.extraProtections.antiRepeatSpam = onOff(cfg.extraProtections.antiRepeatSpam)) },
        { num: 26, key: 'antipalavrao', label: 'Anti Palavrão', get: () => cfg.antiToxicEnabled, toggle: () => (cfg.antiToxicEnabled = onOff(cfg.antiToxicEnabled)) },
        { num: 27, key: 'antifake', label: 'Anti Número Estrangeiro', get: () => cfg.blockInternationalNumbers, toggle: () => (cfg.blockInternationalNumbers = onOff(cfg.blockInternationalNumbers)) },
        { num: 28, key: 'antichamada', label: 'Anti Chamada', get: () => cfg.extraProtections.antiCall, toggle: () => (cfg.extraProtections.antiCall = onOff(cfg.extraProtections.antiCall)) },
        { num: 29, key: 'antirouboadmin', label: 'Anti Roubo de Admin', get: () => cfg.extraProtections.antiAdminTheft, toggle: () => (cfg.extraProtections.antiAdminTheft = onOff(cfg.extraProtections.antiAdminTheft)) },
        { num: 30, key: 'listanegra', label: 'Lista Negra Global', get: () => cfg.enforceGlobalBlacklist, toggle: () => (cfg.enforceGlobalBlacklist = onOff(cfg.enforceGlobalBlacklist)) },
        {
          num: 31,
          key: 'bvimg',
          label: 'Bem-vindo com Imagem',
          get: () => Boolean(cfg.welcomeCard?.enabled),
          toggle: () => {
            cfg.welcomeCard = {
              ...(cfg.welcomeCard || {
                enabled: false,
                goodbyeEnabled: false,
                theme: 'emerald',
                customBgUrl: null,
                titleText: 'Bem-vindo(a) ao {grupo}!',
                subtitleText: '{nome} entrou no grupo',
                goodbyeText: '{nome} saiu do grupo.',
                autoDeleteSeconds: 0,
              }),
              enabled: onOff(Boolean(cfg.welcomeCard?.enabled)),
            };
            return cfg.welcomeCard.enabled;
          },
        },
        { num: 32, key: 'bvtexto', label: 'Bem-vindo em Texto', get: () => cfg.welcomeBannerEnabled, toggle: () => (cfg.welcomeBannerEnabled = onOff(cfg.welcomeBannerEnabled)) },
        { num: 33, key: 'saudacao', label: 'Saudação Automática', get: () => cfg.greeting.enabled, toggle: () => (cfg.greeting.enabled = onOff(cfg.greeting.enabled)) },
        { num: 34, key: 'simi', label: 'Simi (Papagaio Chat)', get: () => cfg.fun.simiEnabled, toggle: () => (cfg.fun.simiEnabled = onOff(cfg.fun.simiEnabled)) },
        { num: 35, key: 'autoresposta', label: 'Auto Resposta', get: () => cfg.autoResponse.enabled, toggle: () => (cfg.autoResponse.enabled = onOff(cfg.autoResponse.enabled)) },
        { num: 36, key: 'soadm', label: 'Só Administradores', get: () => Boolean(cfg.adminOnlyCommands), toggle: () => (cfg.adminOnlyCommands = onOff(Boolean(cfg.adminOnlyCommands))) },
        { num: 37, key: 'horarios', label: 'Horários / Modo Noturno', get: () => cfg.nightModeEnabled, toggle: () => (cfg.nightModeEnabled = onOff(cfg.nightModeEnabled)) },
        { num: 38, key: 'autofig', label: 'Auto Figurinha', get: () => cfg.autoSticker.enabled, toggle: () => (cfg.autoSticker.enabled = onOff(cfg.autoSticker.enabled)) },
        { num: 39, key: 'autodeletefig', label: 'Auto-Delete Mídia Original', get: () => cfg.autoSticker.deleteOriginal, toggle: () => (cfg.autoSticker.deleteOriginal = onOff(cfg.autoSticker.deleteOriginal)) },
        { num: 40, key: 'autobaixar', label: 'Auto Baixar Links', get: () => cfg.autoDownload.enabled, toggle: () => (cfg.autoDownload.enabled = onOff(cfg.autoDownload.enabled)) },
      ];

      // Aliases extras retrocompatíveis
      const extraAliases: Record<string, string> = {
        diversao: 'brincadeira',
        antiroubo: 'antirouboadmin',
        inativos: 'inativos',
        aluguel: 'aluguel',
        modofig: 'modofig',
      };
      const resolvedKey = extraAliases[rawKey] || rawKey;

      if (resolvedKey === 'inativos') {
        const nextVal = (cfg.inactivity.enabled = onOff(cfg.inactivity.enabled));
        await saveGroupConfig(ctx);
        await replyWithOverride(ctx, `[MODULO] *INATIVOS* agora está: ${nextVal ? '[ATIVADO]' : '[DESATIVADO]'}`, customReplyIfSet);
        return true;
      }
      if (resolvedKey === 'aluguel') {
        const nextVal = (cfg.groupRental.enabled = onOff(cfg.groupRental.enabled));
        await saveGroupConfig(ctx);
        await replyWithOverride(ctx, `[MODULO] *ALUGUEL* agora está: ${nextVal ? '[ATIVADO]' : '[DESATIVADO]'}`, customReplyIfSet);
        return true;
      }
      if (resolvedKey === 'modofig') {
        const nextVal = (cfg.extraProtections.stickerOnlyMode = onOff(cfg.extraProtections.stickerOnlyMode));
        await saveGroupConfig(ctx);
        await replyWithOverride(ctx, `[MODULO] *MODOFIG* agora está: ${nextVal ? '[ATIVADO]' : '[DESATIVADO]'}`, customReplyIfSet);
        return true;
      }

      const asNum = parseInt(rawKey, 10);
      const matchedEntry =
        !Number.isNaN(asNum) && asNum >= 1 && asNum <= numberedEntries.length
          ? numberedEntries.find((e) => e.num === asNum)
          : numberedEntries.find((e) => e.key === resolvedKey);

      if (matchedEntry) {
        const nextVal = matchedEntry.toggle();
        await saveGroupConfig(ctx);
        await replyWithOverride(
          ctx,
          `[MODULO #${matchedEntry.num}] *${matchedEntry.label} (${matchedEntry.key.toUpperCase()})* agora está: ${
            nextVal ? '[ATIVADO]' : '[DESATIVADO]'
          }`,
          customReplyIfSet
        );
        return true;
      }

      const b = (v: boolean) => (v ? '[ON]' : '[OFF]');
      const fmtRange = (start: number, end: number) =>
        numberedEntries
          .filter((e) => e.num >= start && e.num <= end)
          .map((e) => `${String(e.num).padStart(2, '0')}. ${b(e.get())} *${e.label}* (\`${e.key}\`)`)
          .join('\n');

      await replyWithOverride(
        ctx,
        `⚙️ *CENTRAL DE ATIVAÇÕES — ${ctx.group.name}*\n\n` +
          `🎯 *MODOS DO BOT (01-05):*\n${fmtRange(1, 5)}\n\n` +
          `🛡️ *PROTEÇÕES (06-30):*\n${fmtRange(6, 30)}\n\n` +
          `👋 *ENTRADA & CONVIVÊNCIA (31-37):*\n${fmtRange(31, 37)}\n\n` +
          `🖼️ *MÍDIA AUTOMÁTICA (38-40):*\n${fmtRange(38, 40)}\n\n` +
          `💡 *Como ligar/desligar:* Digite \`!ativacoes <numero>\` (ex: \`!ativacoes 1\`) ou \`!ativacoes <chave> [on|off]\`.`,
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

    if (cmd === 'futebol') {
      if (!cfg.fun.enabled || !cfg.fun.footballEnabled) return true;
      await replyWithOverride(ctx, await funSocialService.getTodayMatches(), customReplyIfSet);
      return true;
    }

    if (cmd === 'tapa' || cmd === 'beijar' || cmd === 'abracar') {
      if (!cfg.fun.enabled || !cfg.fun.relationshipEnabled) return true;
      const target = extractTarget(ctx, args);
      if (!target) {
        await reply(ctx, `Uso: \`!${normalized || cmd} @usuario\``);
        return true;
      }
      const a = `@${ctx.senderJid.split('@')[0].split(':')[0]}`;
      const b = `@${target.split('@')[0].split(':')[0]}`;
      const verbs: Record<string, string> = {
        beijar: `[BEIJO] ${a} deu um beijão em ${b}!`,
        beijo: `[BEIJO] ${a} deu um beijão em ${b}!`,
        abracar: `[ABRACO] ${a} deu um abraço apertado em ${b}!`,
        abraco: `[ABRACO] ${a} deu um abraço apertado em ${b}!`,
        chute: `[CHUTE] ${a} deu um chute cinematográfico em ${b}!`,
        cafune: `[CAFUNE] ${a} fez um cafuné carinhoso em ${b}!`,
        dancar: `[DANCA] ${a} puxou ${b} para dançar no meio do grupo!`,
        tapa: `[TAPA] ${a} deu um tapa de luva em ${b}!`,
      };
      const actionKey = verbs[normalized] ? normalized : verbs[cmd] ? cmd : 'tapa';
      await replyWithOverride(ctx, verbs[actionKey], customReplyIfSet, [ctx.senderJid, target]);
      return true;
    }

    if (cmd === 'casal') {
      if (!cfg.fun.enabled || !cfg.fun.relationshipEnabled) return true;
      const ci = ctx.msg?.message?.extendedTextMessage?.contextInfo;
      const mentioned: string[] = Array.isArray(ci?.mentionedJid) ? ci.mentionedJid : [];
      const p1 = mentioned[0] || ctx.senderJid;
      const p2 = mentioned[1] || extractTarget(ctx, args) || ctx.senderJid;
      const pct = Math.floor(20 + Math.random() * 81);
      const t1 = `@${p1.split('@')[0].split(':')[0]}`;
      const t2 = `@${p2.split('@')[0].split(':')[0]}`;
      await replyWithOverride(
        ctx,
        `💘 *MEDIDOR DE CASAL (SHIP)*\n${t1} + ${t2} = *${pct}% de compatibilidade!*`,
        customReplyIfSet,
        [p1, p2]
      );
      return true;
    }

    if (cmd === 'printfake') {
      if (!cfg.fun.enabled) return true;
      const joined = args.join(' ');
      const sep = joined.indexOf('|');
      const target = extractTarget(ctx, args);
      const quoteText = sep !== -1 ? joined.slice(sep + 1).trim() : args.slice(target ? 1 : 0).join(' ').trim();
      if (!quoteText) {
        await reply(ctx, 'Uso: `!printfake @membro | frase engraçada`');
        return true;
      }
      const who = target ? `@${target.split('@')[0].split(':')[0]}` : senderName;
      const clock = formatNowInTimezone(cfg.nightTimezone || 'America/Sao_Paulo');
      await replyWithOverride(
        ctx,
        `📸 *PRINT CAPTURADO NO GRUPO (${clock.timeHHMM})*\n┌──────────────────────\n│ 👤 *${who}* disse:\n│ _"${quoteText}"_\n└──────────────────────`,
        customReplyIfSet,
        target ? [target] : undefined
      );
      return true;
    }

    if (cmd === 'top5') {
      if (!cfg.fun.enabled) return true;
      const theme = args.join(' ').trim() || 'Mais Lendários do Grupo';
      const members = await groupsRepository
        .listRandomEngagementMembers(ctx.tenantId, ctx.group.groupJid, 5)
        .catch(() => []);
      if (!members.length) {
        await replyWithOverride(ctx, `🏆 *TOP 5 — ${theme.toUpperCase()}*\n1. ${senderName}`, customReplyIfSet);
        return true;
      }
      const mentions = members.map((m) => String(m.member_jid));
      const lines = members.map((m, i) => `${i + 1}º @${String(m.member_jid).split('@')[0].split(':')[0]}`);
      await replyWithOverride(
        ctx,
        `🏆 *TOP 5: ${theme.toUpperCase()}*\n\n${lines.join('\n')}`,
        customReplyIfSet,
        mentions
      );
      return true;
    }

    if (cmd === 'akinator') {
      if (!cfg.fun.enabled || !cfg.fun.chatGamesEnabled) return true;
      const input = args.join(' ').trim();
      const replyText = await gamesChatService.playAkinator(
        ctx.tenantId,
        ctx.group.groupJid,
        ctx.senderJid,
        input
      );
      await replyWithOverride(ctx, replyText, customReplyIfSet);
      return true;
    }

    if (cmd === 'velha') {
      if (!cfg.fun.enabled || !cfg.fun.chatGamesEnabled) return true;
      const target = extractTarget(ctx, args);
      const res = await gamesChatService.playVelha(
        ctx.tenantId,
        ctx.group.groupJid,
        ctx.senderJid,
        args[0] || '',
        target
      );
      await replyWithOverride(ctx, res.text, customReplyIfSet, res.mentions);
      return true;
    }

    if (cmd === 'damas') {
      if (!cfg.fun.enabled || !cfg.fun.chatGamesEnabled) return true;
      const target = extractTarget(ctx, args);
      const res = await gamesChatService.playDamas(
        ctx.tenantId,
        ctx.group.groupJid,
        ctx.senderJid,
        args,
        target
      );
      await replyWithOverride(ctx, res.text, customReplyIfSet, res.mentions);
      return true;
    }

    if (cmd === 'charada') {
      if (!cfg.fun.enabled || !cfg.fun.chatGamesEnabled) return true;
      const riddles = [
        { q: 'O que é, o que é: cai em pé e corre deitado?', a: 'A chuva!' },
        { q: 'O que é, o que é: tem coroa mas não é rei, tem espinhos mas não é peixe?', a: 'O abacaxi!' },
        { q: 'O que é, o que é: quanto mais se tira, maior fica?', a: 'O buraco!' },
        { q: 'O que é, o que é: passa diante do sol e não faz sombra?', a: 'O vento!' },
      ];
      const pick = riddles[Math.floor(Math.random() * riddles.length)];
      await replyWithOverride(ctx, `🧩 *CHARADA DO GRUPO*\n\n❓ *${pick.q}*\n💡 Resposta: || ${pick.a} ||`, customReplyIfSet);
      return true;
    }

    if (cmd === 'adivinha') {
      if (!cfg.fun.enabled || !cfg.fun.chatGamesEnabled) return true;
      const guess = parseInt(args[0] || '0', 10);
      if (!guess || guess < 1 || guess > 10) {
        await reply(ctx, '🎯 Escolha um número de 1 a 10: `!adivinha 7`');
        return true;
      }
      const secret = Math.floor(Math.random() * 10) + 1;
      const won = guess === secret;
      await replyWithOverride(
        ctx,
        won
          ? `🎯 *NA MOSCA!* O número secreto era *${secret}*! Você acertou!`
          : `🎲 Você chutou *${guess}*, mas o número pensado foi *${secret}*! Tente de novo!`,
        customReplyIfSet
      );
      return true;
    }

    // =========================================================================
    // 5. MÍDIA, FIGURINHAS (!s, !saudio, !quote, !roubar, !toimg, !ttp/!attp/!brat, !fig*)
    // =========================================================================
    const rawStickerExif = {
      packName: cfg.autoSticker?.packName || ctx.group.name || 'NexusWA',
      authorName: cfg.autoSticker?.authorName || 'NexusWA',
    };

    // Helper: registra o vínculo de áudio tanto pelo SHA256 do WebP quanto pelo fileSha256 atribuído pelo WhatsApp ao enviar
    const sendAndLinkAudioSticker = async (params: {
      webpBuffer: Buffer;
      audioBuffer: Buffer;
      audioMimetype: string;
      durationSec: number;
      title: string;
      transcript?: string | null;
      voiceFilter?: string;
      sendPreviewAudio?: boolean;
      extraNote?: string;
    }) => {
      const sentStk = await sendQueue.enqueue(ctx.instanceId, () =>
        ctx.sock.sendMessage(ctx.group.groupJid, { sticker: params.webpBuffer }, { quoted: ctx.msg })
      );
      const hashes = new Set<string>([computeBufferSha256Base64(params.webpBuffer)]);
      const waRawSha = (sentStk as any)?.message?.stickerMessage?.fileSha256;
      if (waRawSha) {
        hashes.add(Buffer.from(waRawSha).toString('base64'));
      }
      for (const sha of hashes) {
        await automationExtrasService.registerStickerAudioLink({
          tenantId: ctx.tenantId,
          groupJid: ctx.group.groupJid,
          sha256: sha,
          title: params.title,
          transcript: params.transcript || null,
          audioBuffer: params.audioBuffer,
          audioMimetype: params.audioMimetype,
          durationSec: params.durationSec,
          voiceFilter: params.voiceFilter || 'normal',
          createdBy: ctx.senderName || ctx.senderJid,
        });
      }
      if (params.sendPreviewAudio) {
        await sendQueue.sendVoiceNotePtt(ctx.instanceId, ctx.sock, ctx.group.groupJid, params.audioBuffer, {
          mimetype: params.audioMimetype,
          seconds: params.durationSec,
          quoted: sentStk || ctx.msg,
          tenantId: ctx.tenantId,
        });
      }
      if (params.extraNote) {
        await sendQueue.editOrSendText(ctx.instanceId, ctx.sock, ctx.group.groupJid, params.extraNote, {
          reuseChatAnchor: true,
          trackAsChatAnchor: true,
          quoted: sentStk || ctx.msg,
          tenantId: ctx.tenantId,
        });
      }
    };

    // Helper: cria figurinha falante animada a partir de um buffer de áudio
    const buildAudioTalkingStickerFromBuffer = async (params: {
      audioBuf: Buffer;
      captionInput: string;
      voiceFilter?: string;
      authorJid?: string | null;
      authorName?: string;
      customAvatarBuf?: Buffer | null;
      exif: { packName: string; authorName: string };
      editKey?: any;
    }) => {
      const normalizedAud = await mediaStickerToolsService.normalizeAudioForStickerLink(
        params.audioBuf,
        params.voiceFilter
      );
      const { durationSec, bars } = await mediaStickerToolsService.probeAudioDurationAndWaveform(normalizedAud.buffer);

      let transcript = params.captionInput.trim();
      if (!transcript) {
        const stt = await fridayEngine
          .transcribeAudioIfFreeRoute(ctx.tenantId, normalizedAud.buffer, normalizedAud.mimetype)
          .catch(() => null);
        if (stt?.text) {
          transcript = stt.text.trim().slice(0, 90);
        }
      }

      const avatarBuf =
        params.customAvatarBuf !== undefined
          ? params.customAvatarBuf
          : await mediaStickerToolsService.fetchProfilePictureBuffer(ctx.sock, params.authorJid || ctx.senderJid);
      const { webp, animated } = await mediaStickerToolsService.createAnimatedAudioWaveformStickerWebp({
        authorName: params.authorName || ctx.senderName || 'Membro',
        captionText: transcript || 'Toque / reenvie para ouvir o áudio!',
        durationSec,
        bars,
        avatarBuffer: avatarBuf,
        exifMeta: params.exif,
      });

      await sendAndLinkAudioSticker({
        webpBuffer: webp,
        audioBuffer: normalizedAud.buffer,
        audioMimetype: normalizedAud.mimetype,
        durationSec,
        title: (transcript || `Áudio de ${params.authorName || ctx.senderName || 'Membro'}`).slice(0, 80),
        transcript: transcript || null,
        voiceFilter: normalizedAud.appliedFilter,
        sendPreviewAudio: true,
        extraNote:
          `🎙️ *Figurinha Falante${animated ? ' Animada' : ''} criada!* (${Math.round(durationSec)}s${
            normalizedAud.appliedFilter !== 'normal' ? ` • filtro ${normalizedAud.appliedFilter}` : ''
          })\n` +
          `_Sempre que alguém reenviar esta figurinha no grupo, o bot tocará o áudio automaticamente!_`,
      });
    };

    // Extrai tags inline opcionais pack:Nome autor:Nome
    const parseInlineExif = (rawArgs: string[]) => {
      const exif = { ...rawStickerExif };
      const rest: string[] = [];
      for (const token of rawArgs) {
        if (/^pack:/i.test(token) && token.length > 5) {
          exif.packName = token.slice(5).replace(/_/g, ' ').slice(0, 64);
        } else if (/^autor:/i.test(token) && token.length > 6) {
          exif.authorName = token.slice(6).replace(/_/g, ' ').slice(0, 64);
        } else {
          rest.push(token);
        }
      }
      return { exif, cleanArgs: rest };
    };

    if (cmd === 'saudio') {
      const sub = (args[0] || '').toLowerCase();
      if (sub === 'ajuda' || sub === 'help') {
        await sendQueue.editOrSendText(
          ctx.instanceId,
          ctx.sock,
          ctx.group.groupJid,
          `🎙️ *CENTRAL DE FIGURINHAS FALANTES (!fga / !saudio)*\n\n` +
            `• *Link YouTube / TikTok / Reels / GIF / Tenor / Giphy:*\n  \`!fga <link> [0:30?] [filtro?] [frase?]\` → cria figurinha animada + áudio original (ou voz natural)!\n` +
            `• *Buscar música:* \`!fga musica <nome da música>\`\n` +
            `• *Responda um ÁUDIO* com \`!fga [filtro?] [legenda?]\` → figurinha animada de onda sonora + áudio PTT!\n` +
            `• *Responda um VÍDEO/GIF* com \`!fga [filtro?] [frase?]\` → figurinha animada + áudio do vídeo (ou voz)!\n` +
            `• *Responda uma FOTO ou FIGURINHA* com \`!fga [filtro?] <frase>\` → voz natural humana vinculada!\n` +
            `• *Só texto:* \`!fga [filtro?] <frase>\` → cria figurinha animada + voz humana!\n` +
            `• *Filtros de voz:* \`esquilo\`, \`grave\`, \`robo\`, \`rapido\`, \`lento\`\n` +
            `• \`!fga lista\` • \`!fga remover\` _(respondendo uma figurinha)_`,
          { reuseChatAnchor: true, trackAsChatAnchor: true, quoted: ctx.msg, tenantId: ctx.tenantId }
        );
        return true;
      }

      if (sub === 'lista' || sub === 'listar') {
        const list = await automationExtrasService.listStickerAudioLinks(ctx.tenantId, ctx.group.groupJid);
        if (list.length === 0) {
          await reply(
            ctx,
            '🎙️ Nenhuma Figurinha Falante cadastrada neste grupo ainda. Use `!fga <link youtube/gif>`, responda um áudio com `!fga` ou digite `!fga Olá grupo!`.'
          );
          return true;
        }
        const lines = list
          .slice(0, 15)
          .map(
            (item, i) =>
              `${i + 1}. *${item.title}* _(${Math.round(item.durationSec)}s${
                item.voiceFilter !== 'normal' ? ` • ${item.voiceFilter}` : ''
              } • ${item.playCount}x tocada)_`
          )
          .join('\n');
        await sendQueue.editOrSendText(
          ctx.instanceId,
          ctx.sock,
          ctx.group.groupJid,
          `🎙️ *FIGURINHAS FALANTES DO GRUPO (${list.length})*\n\n${lines}\n\n_Basta reenviar qualquer uma dessas figurinhas no chat para tocar o áudio!_`,
          { reuseChatAnchor: true, trackAsChatAnchor: true, quoted: ctx.msg, tenantId: ctx.tenantId }
        );
        return true;
      }

      if (sub === 'remover' || sub === 'del' || sub === 'apagar') {
        const qStk = await mediaStickerToolsService.extractQuotedStickerFromMsg(ctx.msg);
        if (!qStk?.sha256) {
          await reply(ctx, 'Responda a uma Figurinha Falante com `!fga remover` para desvincular o áudio.');
          return true;
        }
        const removed = await automationExtrasService.deleteStickerAudioLink(
          ctx.tenantId,
          ctx.group.groupJid,
          qStk.sha256
        );
        await reply(
          ctx,
          removed
            ? '✅ Áudio desvinculado dessa figurinha com sucesso!'
            : 'ℹ️ Essa figurinha não possuía áudio vinculado neste grupo.'
        );
        return true;
      }

      const { exif: stickerExif, cleanArgs } = parseInlineExif(args);
      const validVoiceFilters = new Set(['normal', 'esquilo', 'grave', 'robo', 'rapido', 'lento']);
      const preferredVoice = cfg.voiceReply?.voiceName || 'Aoede';
      const preferredVoiceProvider = cfg.voiceReply?.provider || 'auto_natural';

      // Extrai URL (YouTube, GIF, Tenor, Giphy, MP4, MP3, Imagem), timestamp opcional (0:30) e filtro de voz
      let extractedUrl: string | null = null;
      let startSec: number | null = null;
      let voiceFilter = 'normal';
      const textTokens: string[] = [];

      for (const tok of cleanArgs) {
        if (!extractedUrl && /^https?:\/\/\S+/i.test(tok)) {
          extractedUrl = tok.replace(/[.,!?;:)\]]+$/, '');
          continue;
        }
        if (startSec === null && /^(?:\d{1,2}:)?\d{1,2}:\d{2}$/.test(tok)) {
          startSec = mediaDownloadService.parseTimestampToSeconds(tok);
          continue;
        }
        if (voiceFilter === 'normal' && validVoiceFilters.has(tok.toLowerCase())) {
          voiceFilter = tok.toLowerCase();
          continue;
        }
        textTokens.push(tok);
      }

      // Atalho: !fga musica <nome> -> busca no YouTube automaticamente!
      if (!extractedUrl && textTokens.length >= 2 && /^(?:musica|música|yt|youtube|som)$/i.test(textTokens[0])) {
        const songQuery = textTokens.slice(1).join(' ').trim();
        const statusHit = await sendQueue.editOrSendText(
          ctx.instanceId,
          ctx.sock,
          ctx.group.groupJid,
          `⏳ Buscando *${songQuery}* no YouTube para criar sua Figurinha Falante...`,
          { reuseChatAnchor: true, trackAsChatAnchor: true, quoted: ctx.msg, tenantId: ctx.tenantId }
        );
        const preview = await mediaDownloadService.resolveTrackPreview(songQuery).catch(() => null);
        if (preview?.url && /^https?:\/\//i.test(preview.url)) {
          extractedUrl = preview.url;
          textTokens.length = 0;
        } else {
          await sendQueue.editOrSendText(
            ctx.instanceId,
            ctx.sock,
            ctx.group.groupJid,
            `❌ Não encontrei a música *${songQuery}* no YouTube.`,
            { editKey: statusHit?.key, quoted: ctx.msg, tenantId: ctx.tenantId }
          );
          return true;
        }
      }

      const captionOrSpeech = textTokens.join(' ').replace(/^\|\s*/, '').trim();

      // Caso 0 (NOVO): URL detectada (!fga <link YouTube / TikTok / Instagram / GIF / Tenor / Giphy / MP4 / MP3 / Imagem>)
      if (extractedUrl) {
        const statusMsg = await sendQueue.editOrSendText(
          ctx.instanceId,
          ctx.sock,
          ctx.group.groupJid,
          `⏳ Baixando mídia do link e montando sua Figurinha Falante...`,
          { reuseChatAnchor: true, trackAsChatAnchor: true, quoted: ctx.msg, tenantId: ctx.tenantId }
        );
        const dl = await mediaDownloadService.downloadMediaForTalkingSticker(extractedUrl, { startSec });
        if (!dl.ok || !dl.buffer) {
          await sendQueue.editOrSendText(
            ctx.instanceId,
            ctx.sock,
            ctx.group.groupJid,
            `❌ Não consegui baixar mídia desse link: ${dl.reason || 'link indisponível.'}\n_Dica: verifique se o vídeo/GIF é público ou responda direto a um vídeo/áudio/foto no chat com \`!fga\`._`,
            { editKey: statusMsg?.key, quoted: ctx.msg, tenantId: ctx.tenantId }
          );
          return true;
        }

        const quotedAudioForLink = await mediaStickerToolsService.extractAudioBufferFromMsg(ctx.msg);

        if (dl.kind === 'video' || dl.kind === 'gif') {
          const [animWebp, extractedVidAudio] = await Promise.all([
            mediaStickerToolsService.videoBufferToAnimatedWebp(dl.buffer, stickerExif),
            dl.kind === 'video' ? mediaStickerToolsService.extractAudioFromVideoBuffer(dl.buffer, 18) : Promise.resolve(null),
          ]);
          if (!animWebp) {
            await sendQueue.editOrSendText(
              ctx.instanceId,
              ctx.sock,
              ctx.group.groupJid,
              '⚠️ Baixei a mídia, mas não foi possível converter em figurinha animada WebP.',
              { editKey: statusMsg?.key, quoted: ctx.msg, tenantId: ctx.tenantId }
            );
            return true;
          }

          let linkedAudioBuf: Buffer | null = null;
          let linkedAudioMime = 'audio/ogg; codecs=opus';
          let linkedDur = 5;
          let linkedFilter = voiceFilter;

          if (quotedAudioForLink) {
            const norm = await mediaStickerToolsService.normalizeAudioForStickerLink(quotedAudioForLink, voiceFilter);
            linkedAudioBuf = norm.buffer;
            linkedAudioMime = norm.mimetype;
            linkedDur = norm.durationSec;
            linkedFilter = norm.appliedFilter;
          } else if (extractedVidAudio) {
            const norm = await mediaStickerToolsService.normalizeAudioForStickerLink(extractedVidAudio.buffer, voiceFilter);
            linkedAudioBuf = norm.buffer;
            linkedAudioMime = norm.mimetype;
            linkedDur = norm.durationSec;
            linkedFilter = norm.appliedFilter;
          } else if (captionOrSpeech) {
            const tts = await voiceTtsService.synthesizeSpeech({
              tenantId: ctx.tenantId,
              text: captionOrSpeech,
              provider: preferredVoiceProvider,
              voiceName: preferredVoice,
              voiceFilter,
            });
            linkedAudioBuf = tts.audioBuffer;
            linkedAudioMime = tts.mimeType;
            linkedDur = tts.seconds;
          }

          if (linkedAudioBuf) {
            await sendAndLinkAudioSticker({
              webpBuffer: animWebp,
              audioBuffer: linkedAudioBuf,
              audioMimetype: linkedAudioMime,
              durationSec: linkedDur,
              title: (captionOrSpeech || dl.title || `Figurinha Falante (${ctx.senderName || 'Link'})`).slice(0, 80),
              transcript: captionOrSpeech || dl.title || null,
              voiceFilter: linkedFilter,
              sendPreviewAudio: true,
              extraNote: `🎬🎙️ *Figurinha Animada Falante criada!* — *${(dl.title || 'Link').slice(0, 50)}* (${Math.round(linkedDur)}s)\n_Reenviar esta figurinha no grupo toca o áudio automaticamente!_`,
            });
          } else {
            await sendQueue.enqueue(ctx.instanceId, () =>
              ctx.sock.sendMessage(ctx.group.groupJid, { sticker: animWebp }, { quoted: ctx.msg })
            );
            await sendQueue.editOrSendText(
              ctx.instanceId,
              ctx.sock,
              ctx.group.groupJid,
              `✅ *Figurinha animada criada do GIF!* _(GIFs não possuem faixa de som — para adicionar voz, use \`!fga <link-do-gif> Sua frase falada\` ou responda um áudio com \`!fga <link-do-gif>\`!)_`,
              { editKey: statusMsg?.key, quoted: ctx.msg, tenantId: ctx.tenantId }
            );
          }
          return true;
        }

        if (dl.kind === 'audio') {
          await buildAudioTalkingStickerFromBuffer({
            audioBuf: dl.buffer,
            captionInput: captionOrSpeech || dl.title || 'Áudio do Link',
            voiceFilter,
            authorName: dl.author || dl.title || ctx.senderName || 'Música',
            customAvatarBuf: dl.thumbnailBuffer || null,
            exif: stickerExif,
          });
          return true;
        }

        if (dl.kind === 'image') {
          let linkedAudBuf: Buffer | null = null;
          let linkedAudMime = 'audio/ogg; codecs=opus';
          let linkedDur = 4;
          if (quotedAudioForLink) {
            const norm = await mediaStickerToolsService.normalizeAudioForStickerLink(quotedAudioForLink, voiceFilter);
            linkedAudBuf = norm.buffer;
            linkedAudMime = norm.mimetype;
            linkedDur = norm.durationSec;
          } else if (captionOrSpeech) {
            const tts = await voiceTtsService.synthesizeSpeech({
              tenantId: ctx.tenantId,
              text: captionOrSpeech,
              provider: preferredVoiceProvider,
              voiceName: preferredVoice,
              voiceFilter,
            });
            linkedAudBuf = tts.audioBuffer;
            linkedAudMime = tts.mimeType;
            linkedDur = tts.seconds;
          }
          const rendered = await renderStyledStickerWebp({
            inputBuffer: dl.buffer,
            style: 'die_cut_clean',
            captionText: captionOrSpeech.slice(0, 22),
            hasAudioBadge: Boolean(linkedAudBuf),
            allowAiGeneration: false,
          });
          const webp = mediaStickerToolsService.injectWebpExif(rendered.webp, stickerExif);
          if (linkedAudBuf) {
            await sendAndLinkAudioSticker({
              webpBuffer: webp,
              audioBuffer: linkedAudBuf,
              audioMimetype: linkedAudMime,
              durationSec: linkedDur,
              title: (captionOrSpeech || dl.title || 'Figurinha Falante').slice(0, 80),
              transcript: captionOrSpeech || null,
              voiceFilter,
              sendPreviewAudio: true,
            });
          } else {
            await sendQueue.enqueue(ctx.instanceId, () =>
              ctx.sock.sendMessage(ctx.group.groupJid, { sticker: webp }, { quoted: ctx.msg })
            );
            await sendQueue.editOrSendText(
              ctx.instanceId,
              ctx.sock,
              ctx.group.groupJid,
              '✅ Figurinha criada da imagem do link! Para adicionar voz, envie `!fga <link-imagem> Texto que ela deve falar`.',
              { editKey: statusMsg?.key, quoted: ctx.msg, tenantId: ctx.tenantId }
            );
          }
          return true;
        }
      }

      // Caso A: respondendo a um ÁUDIO/PTT
      const audioBuf = await mediaStickerToolsService.extractAudioBufferFromMsg(ctx.msg);
      if (audioBuf) {
        const ci = ctx.msg?.message?.extendedTextMessage?.contextInfo;
        await buildAudioTalkingStickerFromBuffer({
          audioBuf,
          captionInput: captionOrSpeech,
          voiceFilter,
          authorJid: ci?.participant || ctx.senderJid,
          authorName: ctx.senderName,
          exif: stickerExif,
        });
        return true;
      }

      // Caso B: respondendo a um VÍDEO/GIF do WhatsApp -> Figurinha Animada + Áudio Original (ou voz da frase!)
      const media = await mediaStickerToolsService.extractMediaForStickerFromMsg(ctx.msg);
      if (media?.kind === 'video') {
        const [animWebp, vidAudio] = await Promise.all([
          mediaStickerToolsService.videoBufferToAnimatedWebp(media.buffer, stickerExif),
          mediaStickerToolsService.extractAudioFromVideoBuffer(media.buffer, 18),
        ]);
        if (!animWebp) {
          await reply(ctx, '⚠️ Não foi possível converter o vídeo em figurinha animada neste servidor.');
          return true;
        }
        if (vidAudio) {
          const normAud = await mediaStickerToolsService.normalizeAudioForStickerLink(vidAudio.buffer, voiceFilter);
          await sendAndLinkAudioSticker({
            webpBuffer: animWebp,
            audioBuffer: normAud.buffer,
            audioMimetype: normAud.mimetype,
            durationSec: normAud.durationSec,
            title: captionOrSpeech || `Vídeo Falante (${ctx.senderName || 'Grupo'})`,
            transcript: captionOrSpeech || null,
            voiceFilter: normAud.appliedFilter,
            sendPreviewAudio: true,
            extraNote: `🎬🎙️ *Figurinha Animada Falante criada a partir do vídeo!* (${Math.round(normAud.durationSec)}s)\n_Reenviar esta figurinha tocará o áudio original do vídeo no grupo!_`,
          });
        } else if (captionOrSpeech) {
          const tts = await voiceTtsService.synthesizeSpeech({
            tenantId: ctx.tenantId,
            text: captionOrSpeech,
            provider: preferredVoiceProvider,
            voiceName: preferredVoice,
            voiceFilter,
          });
          await sendAndLinkAudioSticker({
            webpBuffer: animWebp,
            audioBuffer: tts.audioBuffer,
            audioMimetype: tts.mimeType,
            durationSec: tts.seconds,
            title: captionOrSpeech.slice(0, 80),
            transcript: captionOrSpeech,
            voiceFilter,
            sendPreviewAudio: true,
            extraNote: `🎬🎙️ *Figurinha Animada Falante criada!* (GIF + voz humana natural)`,
          });
        } else {
          await sendQueue.enqueue(ctx.instanceId, () =>
            ctx.sock.sendMessage(ctx.group.groupJid, { sticker: animWebp }, { quoted: ctx.msg })
          );
          await reply(
            ctx,
            'ℹ️ Figurinha animada criada, mas o vídeo/GIF não tinha faixa de áudio. Para adicionar voz, responda com `!fga Sua frase falada`!'
          );
        }
        return true;
      }

      // Caso C: respondendo a uma FIGURINHA existente -> vincula áudio humano natural diretamente nela!
      const quotedSticker = await mediaStickerToolsService.extractQuotedStickerFromMsg(ctx.msg);
      if (quotedSticker) {
        if (!captionOrSpeech) {
          await reply(
            ctx,
            '🎙️ Responda a figurinha com o texto que ela deve falar! Ex.: `!fga esquilo Bom dia pessoal!`'
          );
          return true;
        }
        const tts = await voiceTtsService.synthesizeSpeech({
          tenantId: ctx.tenantId,
          text: captionOrSpeech,
          provider: preferredVoiceProvider,
          voiceName: preferredVoice,
          voiceFilter,
        });
        const targetSha = quotedSticker.sha256 || computeBufferSha256Base64(quotedSticker.buffer);
        await automationExtrasService.registerStickerAudioLink({
          tenantId: ctx.tenantId,
          groupJid: ctx.group.groupJid,
          sha256: targetSha,
          title: captionOrSpeech.slice(0, 80),
          transcript: captionOrSpeech,
          audioBuffer: tts.audioBuffer,
          audioMimetype: tts.mimeType,
          durationSec: tts.seconds,
          voiceFilter,
          createdBy: ctx.senderName || ctx.senderJid,
        });
        await sendQueue.sendVoiceNotePtt(ctx.instanceId, ctx.sock, ctx.group.groupJid, tts.audioBuffer, {
          mimetype: tts.mimeType,
          seconds: tts.seconds,
          waveform: tts.waveform,
          alreadyOpus: tts.mimeType.includes('opus'),
          quoted: ctx.msg,
          tenantId: ctx.tenantId,
        });
        await sendQueue.editOrSendText(
          ctx.instanceId,
          ctx.sock,
          ctx.group.groupJid,
          `🎙️ *Áudio vinculado à figurinha!* _(voz: ${tts.voiceUsed}${voiceFilter !== 'normal' ? ` • filtro ${voiceFilter}` : ''})_\n_Agora sempre que mandarem essa figurinha no grupo, ela falará: "${captionOrSpeech.slice(0, 70)}"_`,
          { reuseChatAnchor: true, trackAsChatAnchor: true, quoted: ctx.msg, tenantId: ctx.tenantId }
        );
        return true;
      }

      // Caso D: respondendo a uma IMAGEM -> cria figurinha com selo ÁUDIO + voz humana vinculada!
      if (media?.kind === 'image') {
        if (!captionOrSpeech) {
          await reply(
            ctx,
            '🎙️ Envie ou responda a imagem com a frase falada! Ex.: `!fga grave Olha a regra do grupo!`'
          );
          return true;
        }
        const tts = await voiceTtsService.synthesizeSpeech({
          tenantId: ctx.tenantId,
          text: captionOrSpeech,
          provider: preferredVoiceProvider,
          voiceName: preferredVoice,
          voiceFilter,
        });
        const rendered = await renderStyledStickerWebp({
          inputBuffer: media.buffer,
          style: 'die_cut_clean',
          captionText: captionOrSpeech.slice(0, 22),
          hasAudioBadge: true,
          allowAiGeneration: false,
        });
        const webp = mediaStickerToolsService.injectWebpExif(rendered.webp, stickerExif);
        await sendAndLinkAudioSticker({
          webpBuffer: webp,
          audioBuffer: tts.audioBuffer,
          audioMimetype: tts.mimeType,
          durationSec: tts.seconds,
          title: captionOrSpeech.slice(0, 80),
          transcript: captionOrSpeech,
          voiceFilter,
          sendPreviewAudio: true,
        });
        return true;
      }

      // Caso E: só texto (!fga [filtro?] <frase>) -> gera Voz Humana Natural + Figurinha Animada de Onda Sonora + vincula!
      if (captionOrSpeech) {
        const tts = await voiceTtsService.synthesizeSpeech({
          tenantId: ctx.tenantId,
          text: captionOrSpeech,
          provider: preferredVoiceProvider,
          voiceName: preferredVoice,
          voiceFilter,
        });
        await buildAudioTalkingStickerFromBuffer({
          audioBuf: tts.audioBuffer,
          captionInput: captionOrSpeech,
          voiceFilter: 'normal',
          authorJid: ctx.senderJid,
          authorName: ctx.senderName,
          exif: stickerExif,
        });
        return true;
      }

      await reply(
        ctx,
        '🎙️ *Figurinha com Áudio (!fga / !saudio)*\nEnvie `!fga <link YouTube/GIF/TikTok>`, responda um *áudio*, *vídeo*, *foto* ou *figurinha* com `!fga [esquilo|grave|robo] <frase>`, ou digite `!fga ajuda`.'
      );
      return true;
    }

    if (cmd === 'quote') {
      const { exif: stickerExif, cleanArgs } = parseInlineExif(args);
      const quotedMeta = mediaStickerToolsService.extractQuotedTextMeta(ctx.msg);
      const textToQuote = cleanArgs.join(' ').trim() || quotedMeta?.text || '';
      if (!textToQuote) {
        await reply(ctx, '💬 Responda qualquer mensagem de texto com `!quote` (ou digite `!quote Sua frase épica aqui`).');
        return true;
      }
      const authorJid = quotedMeta?.authorJid || ctx.senderJid;
      const authorLabel = quotedMeta?.authorJid
        ? quotedMeta.authorJid.split('@')[0].split(':')[0]
        : ctx.senderName || 'Membro';
      const avatarBuf = await mediaStickerToolsService.fetchProfilePictureBuffer(ctx.sock, authorJid);
      const rendered = await renderStyledStickerWebp({
        inputBuffer: avatarBuf,
        style: 'quote_card',
        captionText: textToQuote,
        authorName: authorLabel,
        allowAiGeneration: false,
      });
      const webp = mediaStickerToolsService.injectWebpExif(rendered.webp, stickerExif);
      await sendQueue.enqueue(ctx.instanceId, () =>
        ctx.sock.sendMessage(ctx.group.groupJid, { sticker: webp }, { quoted: ctx.msg })
      );
      return true;
    }

    if (cmd === 'fignome') {
      const quotedSticker = await mediaStickerToolsService.extractQuotedStickerFromMsg(ctx.msg);
      if (!quotedSticker) {
        await reply(
          ctx,
          '🏷️ Responda a uma figurinha com `!fignome Nome do Pack | Nome do Autor` para personalizar os créditos dela!'
        );
        return true;
      }
      const rawText = args.join(' ').trim();
      const parts = rawText.includes('|') ? rawText.split('|') : [rawText || ctx.senderName || 'Meu Pack', ctx.senderName || 'NexusWA'];
      const packName = (parts[0] || ctx.group.name || 'NexusWA').trim().slice(0, 64);
      const authorName = (parts[1] || ctx.senderName || 'NexusWA').trim().slice(0, 64);
      const renamed = mediaStickerToolsService.injectWebpExif(quotedSticker.buffer, { packName, authorName });
      await sendQueue.enqueue(ctx.instanceId, () =>
        ctx.sock.sendMessage(ctx.group.groupJid, { sticker: renamed }, { quoted: ctx.msg })
      );
      return true;
    }

    if (cmd === 'toimg') {
      const quotedSticker = await mediaStickerToolsService.extractQuotedStickerFromMsg(ctx.msg);
      if (!quotedSticker) {
        await reply(ctx, '🖼️ Responda a uma figurinha com `!toimg` para convertê-la em imagem PNG HD.');
        return true;
      }
      const pngBuf = await mediaStickerToolsService.stickerWebpToPngBuffer(quotedSticker.buffer);
      await sendQueue.enqueue(ctx.instanceId, () =>
        ctx.sock.sendMessage(
          ctx.group.groupJid,
          { image: pngBuf, caption: '🖼️ Figurinha convertida em imagem HD!' },
          { quoted: ctx.msg }
        )
      );
      return true;
    }

    if (cmd === 'sticker' || cmd === 'figia') {
      const { exif: stickerExif, cleanArgs } = parseInlineExif(args);
      const firstArg = (cleanArgs[0] || '').toLowerCase();
      const calledAsStyleStudio = ['figia', 'stickerai', 'figmodelo', 'figestilo'].includes(normalized || cmd);
      if (
        firstArg === 'modelos' ||
        firstArg === 'estilos' ||
        firstArg === 'lista' ||
        firstArg === 'ajuda' ||
        (calledAsStyleStudio && !firstArg)
      ) {
        const list = STICKER_MODEL_CATALOG.map(
          (m, idx) => `${idx + 1}. \`!s ${m.aliases[0]}\` — *${m.label}* _(${m.shortTag})_`
        ).join('\n');
        await sendQueue.editOrSendText(
          ctx.instanceId,
          ctx.sock,
          ctx.group.groupJid,
          `🎨 *ESTÚDIO DE FIGURINHAS NEXUSWA (${STICKER_MODEL_CATALOG.length} MODELOS)*\n\n` +
            `${list}\n\n` +
            `🎙️ *FIGURINHAS COM ÁUDIO & EXTRAS:*\n` +
            `• \`!saudio\` _(responda áudio, vídeo, foto ou texto)_ → *Figurinha Falante!*\n` +
            `• \`!quote\` _(responda qualquer mensagem)_ → *Balão de Citação com foto*\n` +
            `• \`!attp texto\` → *Texto Animado RGB Neon*\n` +
            `• \`!fignome Pack | Autor\` → *Personaliza créditos EXIF*\n` +
            `• \`!toimg\` → *Transforma figurinha em foto HD*\n\n` +
            `_Dica: você também pode personalizar o pacote inline com \`!s neon pack:MeuPack autor:MeuNome Legenda\`._`,
          { reuseChatAnchor: true, trackAsChatAnchor: true, quoted: ctx.msg, tenantId: ctx.tenantId }
        );
        return true;
      }

      const explicitStyle = resolveStickerModelStyle(firstArg);
      const captionAfterStyle = (explicitStyle ? cleanArgs.slice(1) : cleanArgs).join(' ').trim();

      // 1. Se respondeu a um ÁUDIO com !s -> vira automaticamente Figurinha Falante Animada!
      const audioBuf = await mediaStickerToolsService.extractAudioBufferFromMsg(ctx.msg);
      if (audioBuf) {
        const ci = ctx.msg?.message?.extendedTextMessage?.contextInfo;
        await buildAudioTalkingStickerFromBuffer({
          audioBuf,
          captionInput: captionAfterStyle,
          authorJid: ci?.participant || ctx.senderJid,
          authorName: ctx.senderName,
          exif: stickerExif,
        });
        return true;
      }

      const media = await mediaStickerToolsService.extractMediaForStickerFromMsg(ctx.msg);

      if (media?.kind === 'video') {
        const animWebp = await mediaStickerToolsService.videoBufferToAnimatedWebp(media.buffer, stickerExif);
        if (animWebp) {
          await sendQueue.enqueue(ctx.instanceId, () =>
            ctx.sock.sendMessage(ctx.group.groupJid, { sticker: animWebp }, { quoted: ctx.msg })
          );
          if (cfg.autoSticker?.deleteOriginal && ctx.group.botIsAdmin) {
            await moderationEngine.deleteMessageSafely(ctx.sock, ctx.group.groupJid, ctx.msg);
          }
          return true;
        }
        await reply(
          ctx,
          '⚠️ Vídeo/GIF detectado, mas o conversor animado `ffmpeg` não está disponível neste servidor no momento.'
        );
        return true;
      }

      if (media?.kind === 'image') {
        let webp: Buffer;
        if (explicitStyle || (cfg.stickerStyleDefault && cfg.stickerStyleDefault !== 'die_cut_clean') || captionAfterStyle) {
          const targetStyle = explicitStyle || cfg.stickerStyleDefault || 'die_cut_clean';
          const spec = STICKER_MODEL_CATALOG.find((s) => s.id === targetStyle) || STICKER_MODEL_CATALOG[0];
          const canUseAi =
            spec.category === 'local_free' ||
            ctx.isAdmin ||
            Boolean(ctx.isOwner) ||
            Boolean(cfg.allowAiStickerCommandsForMembers);
          const rendered = await renderStyledStickerWebp({
            inputBuffer: media.buffer,
            style: targetStyle,
            captionText: captionAfterStyle,
            authorName: ctx.senderName,
            tenantId: ctx.tenantId,
            allowAiGeneration: canUseAi,
          });
          webp = mediaStickerToolsService.injectWebpExif(rendered.webp, stickerExif);
        } else {
          webp = await mediaStickerToolsService.imageBufferToWebpSticker(media.buffer, stickerExif);
        }
        await sendQueue.enqueue(ctx.instanceId, () =>
          ctx.sock.sendMessage(ctx.group.groupJid, { sticker: webp }, { quoted: ctx.msg })
        );
        if (cfg.autoSticker?.deleteOriginal && ctx.group.botIsAdmin) {
          await moderationEngine.deleteMessageSafely(ctx.sock, ctx.group.groupJid, ctx.msg);
        }
        return true;
      }

      // 2. Se respondeu a uma mensagem de texto com !s (ou !s quote) -> gera Quote Card com foto de perfil!
      const quotedMeta = mediaStickerToolsService.extractQuotedTextMeta(ctx.msg);
      if (quotedMeta && (!explicitStyle || explicitStyle === 'quote_card')) {
        const avatarBuf = await mediaStickerToolsService.fetchProfilePictureBuffer(ctx.sock, quotedMeta.authorJid);
        const authorLabel = quotedMeta.authorJid
          ? quotedMeta.authorJid.split('@')[0].split(':')[0]
          : ctx.senderName || 'Membro';
        const rendered = await renderStyledStickerWebp({
          inputBuffer: avatarBuf,
          style: 'quote_card',
          captionText: captionAfterStyle || quotedMeta.text,
          authorName: authorLabel,
          allowAiGeneration: false,
        });
        const webp = mediaStickerToolsService.injectWebpExif(rendered.webp, stickerExif);
        await sendQueue.enqueue(ctx.instanceId, () =>
          ctx.sock.sendMessage(ctx.group.groupJid, { sticker: webp }, { quoted: ctx.msg })
        );
        return true;
      }

      // 3. Se chamou !s audio <frase> -> cria Figurinha Falante via TTS!
      if (explicitStyle === 'audio_wave' && captionAfterStyle) {
        const tts = await voiceTtsService.synthesizeSpeech({
          tenantId: ctx.tenantId,
          text: captionAfterStyle,
          provider: 'auto_free',
        });
        await buildAudioTalkingStickerFromBuffer({
          audioBuf: tts.audioBuffer,
          captionInput: captionAfterStyle,
          authorJid: ctx.senderJid,
          authorName: ctx.senderName,
          exif: stickerExif,
        });
        return true;
      }

      if (explicitStyle && captionAfterStyle) {
        const spec = STICKER_MODEL_CATALOG.find((s) => s.id === explicitStyle) || STICKER_MODEL_CATALOG[0];
        const canUseAi =
          spec.category === 'local_free' ||
          ctx.isAdmin ||
          Boolean(ctx.isOwner) ||
          Boolean(cfg.allowAiStickerCommandsForMembers);
        const rendered = await renderStyledStickerWebp({
          style: explicitStyle,
          captionText: captionAfterStyle,
          authorName: ctx.senderName,
          tenantId: ctx.tenantId,
          allowAiGeneration: canUseAi,
        });
        const webp = mediaStickerToolsService.injectWebpExif(rendered.webp, stickerExif);
        await sendQueue.enqueue(ctx.instanceId, () =>
          ctx.sock.sendMessage(ctx.group.groupJid, { sticker: webp }, { quoted: ctx.msg })
        );
        return true;
      }

      const textArg = cleanArgs.join(' ').trim();
      if (textArg) {
        const webp = await mediaStickerToolsService.createTextStickerWebp(textArg, 'ttp', stickerExif);
        await sendQueue.enqueue(ctx.instanceId, () =>
          ctx.sock.sendMessage(ctx.group.groupJid, { sticker: webp }, { quoted: ctx.msg })
        );
        return true;
      }

      await sendQueue.editOrSendText(
        ctx.instanceId,
        ctx.sock,
        ctx.group.groupJid,
        `🎭 *Estúdio de Figurinhas (!s / !saudio)*\n` +
          `• Responda *foto, vídeo, GIF, áudio ou texto* com \`!s [modelo]\`\n` +
          `• Crie *Figurinhas Falantes com áudio*: \`!saudio [esquilo|grave|robo] frase\` ou responda um áudio!\n` +
          `• Digite \`!s modelos\` para ver todos os *12 estilos* disponíveis.`,
        { reuseChatAnchor: true, trackAsChatAnchor: true, quoted: ctx.msg, tenantId: ctx.tenantId }
      );
      return true;
    }

    if (cmd === 'ttp' || cmd === 'brat') {
      const { exif: stickerExif, cleanArgs } = parseInlineExif(args);
      const textArg = cleanArgs.join(' ').trim();
      if (!textArg) {
        await reply(ctx, `Uso: \`!${normalized || cmd} seu texto aqui\``);
        return true;
      }
      const isBrat = cmd === 'brat' || normalized === 'brat' || normalized === 'figbrat';
      const isAttp = normalized === 'attp';
      const webp = isAttp
        ? (await mediaStickerToolsService.createAnimatedAttpStickerWebp(textArg, stickerExif)).webp
        : await mediaStickerToolsService.createTextStickerWebp(textArg, isBrat ? 'brat' : 'ttp', stickerExif);
      await sendQueue.enqueue(ctx.instanceId, () =>
        ctx.sock.sendMessage(ctx.group.groupJid, { sticker: webp }, { quoted: ctx.msg })
      );
      return true;
    }

    if (cmd === 'figpronta') {
      const catKey = ['figanime', 'figmeme', 'figemoji', 'figdesenho', 'figraiva'].includes(normalized)
        ? normalized
        : args[0]
        ? `fig${args[0].toLowerCase()}`
        : 'figpronta';
      const webp = await mediaStickerToolsService.createThemedStickerWebp(catKey, rawStickerExif);
      await sendQueue.enqueue(ctx.instanceId, () =>
        ctx.sock.sendMessage(ctx.group.groupJid, { sticker: webp }, { quoted: ctx.msg })
      );
      return true;
    }

    if (cmd === 'efeito') {
      const eff = (args[0] || 'cinza').toLowerCase();
      const imgBuf = await mediaStickerToolsService.extractImageBufferFromMsg(ctx.msg);
      if (!imgBuf) {
        await reply(
          ctx,
          '🎨 Responda a uma imagem com `!efeito cinza|sepia|inverter|blur|espelhar` ou `!efeito meme TEXTO TOPO | TEXTO BASE`.'
        );
        return true;
      }
      const caption = args.slice(1).join(' ').trim();
      const outBuf = await mediaStickerToolsService.applyImageEffect(imgBuf, eff, caption);
      await sendQueue.enqueue(ctx.instanceId, () =>
        ctx.sock.sendMessage(
          ctx.group.groupJid,
          { image: outBuf, caption: `🎨 Efeito *${eff.toUpperCase()}* aplicado!` },
          { quoted: ctx.msg }
        )
      );
      return true;
    }

    if (cmd === 'play') {
      const typedLower = String(ctx.text || '')
        .trim()
        .replace(/^[!/\.#]+/, '')
        .split(/\s+/)[0]
        ?.toLowerCase();
      const firstArg = String(args[0] || '').toLowerCase();

      let forcedMode: 'audio' | 'video' | null = null;
      let queryArgs = args;

      if (typedLower === 'ytmp3') {
        forcedMode = 'audio';
      } else if (typedLower === 'ytmp4') {
        forcedMode = 'video';
      } else if (['mp3', 'audio', 'som'].includes(firstArg) && args.length > 1) {
        forcedMode = 'audio';
        queryArgs = args.slice(1);
      } else if (['video', 'mp4', 'clipe'].includes(firstArg) && args.length > 1) {
        forcedMode = 'video';
        queryArgs = args.slice(1);
      }

      const q = queryArgs.join(' ').trim();
      if (!q) {
        await reply(
          ctx,
          '🎵 *Central de Download (!play)*\n' +
            '• `!play <nome da música ou link>` — escolhe entre *1️⃣ MP3* ou *2️⃣ Vídeo MP4*\n' +
            '• `!play mp3 <nome ou link>` — baixa direto em *Áudio MP3*\n' +
            '• `!play video <nome ou link>` — baixa direto em *Vídeo MP4*'
        );
        return true;
      }

      if (forcedMode) {
        const statusSent = await sendQueue.editOrSendText(
          ctx.instanceId,
          ctx.sock,
          ctx.group.groupJid,
          forcedMode === 'audio'
            ? `⏳ Baixando *Áudio (MP3)* para *"${q}"*... aguarde!`
            : `⏳ Baixando *Vídeo (MP4)* para *"${q}"*... aguarde!`,
          { reuseChatAnchor: true, trackAsChatAnchor: true, quoted: ctx.msg, tenantId: ctx.tenantId }
        );
        const dl = await mediaDownloadService.downloadMedia(q, forcedMode);
        await mediaDownloadService.deliverDownloadToChat({
          tenantId: ctx.tenantId,
          instanceId: ctx.instanceId,
          sock: ctx.sock,
          groupJid: ctx.group.groupJid,
          msg: ctx.msg,
          dl,
          requestedMode: forcedMode,
          statusEditKey: statusSent?.key,
        });
        return true;
      }

      // Fluxo interativo padrão: resolve prévia rápida e envia 1 único card que será editado in-place após a escolha
      const preview = await mediaDownloadService.resolveTrackPreview(q);
      mediaDownloadService.createPlayChoiceSession({
        tenantId: ctx.tenantId,
        groupJid: ctx.group.groupJid,
        senderJid: ctx.senderJid,
        preview,
      });

      const choiceText = [
        `🎵 *${preview.title}*`,
        [preview.author ? `👤 ${preview.author}` : '', preview.durationLabel ? `⏱️ ${preview.durationLabel}` : '']
          .filter(Boolean)
          .join(' · '),
        '',
        '*Escolha o formato para baixar respondendo apenas o número:*',
        '1️⃣ 🎵 *Áudio (MP3)*',
        '2️⃣ 🎬 *Vídeo (MP4)*',
        '0️⃣ ❌ Cancelar',
        '',
        '_Esta mensagem será atualizada automaticamente após sua escolha._',
      ]
        .filter((line, idx) => line !== '' || idx === 2 || idx === 6)
        .join('\n');

      const choiceSent = await sendQueue.editOrSendText(
        ctx.instanceId,
        ctx.sock,
        ctx.group.groupJid,
        customReplyIfSet ? customReplyIfSet.replace(/\{padrao\}/gi, choiceText) : choiceText,
        { reuseChatAnchor: true, trackAsChatAnchor: true, quoted: ctx.msg, tenantId: ctx.tenantId }
      );
      mediaDownloadService.setPlaySessionAnchorKey(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, choiceSent?.key);
      return true;
    }

    if (cmd === 'voz') {
      const knownFilters = new Set(['esquilo', 'grave', 'robo', 'rapido', 'lento', 'normal']);
      const firstWord = (args[0] || '').toLowerCase();
      const filter = knownFilters.has(firstWord) ? firstWord : 'normal';
      const textToSay = (knownFilters.has(firstWord) ? args.slice(1) : args).join(' ').trim();
      const quotedAudio = await mediaStickerToolsService.extractAudioBufferFromMsg(ctx.msg);

      if (!textToSay && !quotedAudio) {
        await reply(
          ctx,
          '🎚️ Uso: `!voz <texto>` ou `!voz esquilo|grave|robo|rapido|lento <texto>` (ou responda a um áudio com `!voz grave`).'
        );
        return true;
      }

      if (quotedAudio) {
        const norm = await mediaStickerToolsService.normalizeAudioForStickerLink(quotedAudio, filter);
        await sendQueue.sendVoiceNotePtt(ctx.instanceId, ctx.sock, ctx.group.groupJid, norm.buffer, {
          mimetype: norm.mimetype,
          seconds: norm.durationSec,
          waveform: norm.waveform,
          alreadyOpus: norm.mimetype.includes('opus'),
          quoted: ctx.msg,
          tenantId: ctx.tenantId,
        });
        return true;
      }

      try {
        const tts = await voiceTtsService.synthesizeSpeech({
          tenantId: ctx.tenantId,
          text: textToSay,
          provider: cfg.voiceReply?.provider || 'auto_natural',
          voiceName: cfg.voiceReply?.voiceName || 'Aoede',
          voiceStyle: cfg.voiceReply?.voiceStyle || 'natural',
          voiceFilter: filter,
        });
        await sendQueue.sendVoiceNotePtt(ctx.instanceId, ctx.sock, ctx.group.groupJid, tts.audioBuffer, {
          mimetype: tts.mimeType,
          seconds: tts.seconds,
          waveform: tts.waveform,
          alreadyOpus: tts.mimeType.includes('opus'),
          quoted: ctx.msg,
          tenantId: ctx.tenantId,
        });
        return true;
      } catch {
        const synth = await mediaStickerToolsService.generateVoiceAudio({
          text: textToSay || undefined,
          inputAudioBuffer: quotedAudio,
          filter,
        });
        if (synth?.buffer) {
          await sendQueue.sendVoiceNotePtt(ctx.instanceId, ctx.sock, ctx.group.groupJid, synth.buffer, {
            mimetype: synth.mimetype,
            quoted: ctx.msg,
            tenantId: ctx.tenantId,
          });
          return true;
        }
      }
      await replyWithOverride(ctx, `🎙️ *[ÁUDIO/VOZ ${filter.toUpperCase()}]* _"${textToSay}"_`, customReplyIfSet);
      return true;
    }

    if (cmd === 'letra') {
      const song = args.join(' ').trim();
      if (!song) {
        await reply(ctx, '🔍 Uso: `!letra <artista - nome da música>`');
        return true;
      }
      const lyr = await mediaDownloadService.fetchLyrics(song);
      if (lyr.found && lyr.lyrics) {
        await replyWithOverride(
          ctx,
          `🎶 *LETRA: ${lyr.title || song}*${lyr.artist ? ` — _${lyr.artist}_` : ''}\n\n${lyr.lyrics}`,
          customReplyIfSet
        );
        return true;
      }
      await replyWithOverride(
        ctx,
        `🎶 *BUSCA DE LETRA: ${song.toUpperCase()}*\nConfira a letra completa em: ${lyr.fallbackUrl}`,
        customReplyIfSet
      );
      return true;
    }

    if (cmd === 'pesquisar') {
      const q = args.join(' ').trim();
      if (!q) {
        await reply(ctx, '🔍 Uso: `!pesquisar <tema ou dúvida>`');
        return true;
      }
      const info = await mediaDownloadService.fetchSearchSummary(q);
      if (info.found && info.extract) {
        await replyWithOverride(
          ctx,
          `🔍 *${info.title || q}*\n\n${info.extract}\n\n🔗 Leia mais: ${info.url}\n🌐 Google: ${info.googleUrl}`,
          customReplyIfSet
        );
        return true;
      }
      await replyWithOverride(
        ctx,
        `🔍 *PESQUISA RÁPIDA: ${q.toUpperCase()}*\n• Wikipedia PT: ${info.wikiSearchUrl}\n• Google: ${info.googleUrl}`,
        customReplyIfSet
      );
      return true;
    }

    // =========================================================================
    // 6. DONO DO BOT, ALUGUEL PIX, DIAGNÓSTICO, FUSO HORÁRIO & CHANGELOGS
    // =========================================================================
    if (cmd === 'fuso') {
      const tzArg = (args[0] || '').trim();
      if (tzArg) {
        if (!ctx.isAdmin) {
          await reply(ctx, '🔒 Apenas administradores podem alterar o fuso horário do grupo.');
          return true;
        }
        if (!isValidTimezone(tzArg)) {
          const validList = BRAZIL_AND_GLOBAL_TIMEZONES.slice(0, 8)
            .map((t) => `• \`!fuso ${t.value}\` (${t.label})`)
            .join('\n');
          await reply(ctx, `❌ Fuso horário inválido.\n\n*Opções principais do Brasil:*\n${validList}`);
          return true;
        }
        cfg.nightTimezone = tzArg;
        await saveGroupConfig(ctx);
        const clock = formatNowInTimezone(tzArg);
        await replyWithOverride(
          ctx,
          `🕐 *FUSO HORÁRIO SINCRONIZADO!*\nFuso ativo neste grupo: *${clock.timezone}*\nHorário local agora: *${clock.timeFull}* (${clock.dateBR})`,
          customReplyIfSet
        );
        return true;
      }

      const clock = formatNowInTimezone(cfg.nightTimezone || 'America/Sao_Paulo');
      await replyWithOverride(
        ctx,
        `🕐 *RELÓGIO OFICIAL DO BOT*\n• Fuso Ativo: *${clock.timezone}*\n• Data: *${clock.dateBR}* (${clock.weekdayName})\n• Horário Sincronizado: *${clock.timeFull}*\n\nPara alterar (Admin): \`!fuso America/Sao_Paulo\` ou \`!fuso America/Manaus\`.`,
        customReplyIfSet
      );
      return true;
    }

    if (cmd === 'changelogs') {
      await replyWithOverride(
        ctx,
        `🚀 *NOVIDADES DA PLATAFORMA NEXUSWA*\n\n` +
          `• ⚙️ *!ativacoes Numerado (01 a 40)*: ligue/desligue modos e proteções por número ou chave;\n` +
          `• 🕐 *Sincronização de Fuso Horário*: suporte completo aos fusos do Brasil e internacionais (\`!fuso\`);\n` +
          `• 💰 *Modo Gold Completo*: Cofre, Loteria, Chuva de Gold, Empréstimos, Investimentos, Forja, Mercado, Duelos, Blackjack, Jackpot, Jogo do Bicho e Bingo;\n` +
          `• ⚔️ *RPG & Diversão*: Classes RPG, Pets, Torre Infinita, Raid de Chefe, Akinator, Jogo da Velha, Damas e Print Fake;\n` +
          `• 🎭 *Estúdio de Figurinhas & Mídia*: \`!s\`, \`!ttp\`, \`!attp\`, \`!brat\`, \`!efeito\` e Cartões Visuais de Boas-vindas;\n` +
          `• 📢 *Divulgação Inteligente Anti-Spam*: gerador com IA e verificação de regras dos grupos de destino.`,
        customReplyIfSet
      );
      return true;
    }

    if (cmd === 'diagnostico') {
      const clock = formatNowInTimezone(cfg.nightTimezone || 'America/Sao_Paulo');
      await replyWithOverride(
        ctx,
        `🛠️ *DIAGNÓSTICO DO GRUPO — ${ctx.group.name}*\n\n` +
          `• Bot Admin no Grupo: *${ctx.group.botIsAdmin ? 'SIM' : 'NÃO'}*\n` +
          `• Fuso Horário: *${clock.timezone}* (${clock.timeHHMM})\n` +
          `• Modo Noturno: *${cfg.nightModeEnabled ? `${cfg.nightCloseTime} -> ${cfg.nightOpenTime}` : 'Desligado'}*\n` +
          `• Anti-Link: *${cfg.antiLinkMode}*\n` +
          `• Modo Gold: *${cfg.economy.enabled ? 'ATIVO' : 'OFF'}* | Leveling: *${cfg.leveling.enabled ? 'ATIVO' : 'OFF'}*\n` +
          `• Modo Brincadeira: *${cfg.fun.enabled ? 'ATIVO' : 'OFF'}* | Modo X9: *${cfg.x9.enabled ? 'ATIVO' : 'OFF'}*\n` +
          `• IA Conversacional: *${cfg.aiEnabled ? 'ATIVA' : 'OFF'}*`,
        customReplyIfSet
      );
      return true;
    }

    if (cmd === 'aluguel' || cmd === 'renovar') {
      const rental = await inboxRepository.findGroupRental(ctx.tenantId, ctx.group.groupJid).catch(() => null);
      const price = Number(cfg.groupRental?.priceMonthly || 30).toFixed(2);
      const expStr = rental?.expires_at
        ? new Date(rental.expires_at).toLocaleDateString('pt-BR')
        : 'Sem vencimento restritivo';

      const isRenovarCall =
        cmd === 'renovar' ||
        ['renovar', 'pixaluguel', 'pagaraluguel'].includes(normalized) ||
        (args[0] || '').toLowerCase() === 'renovar';
      if (isRenovarCall) {
        const pix = await paymentService
          .createGroupRentalPix({
            tenantId: ctx.tenantId,
            groupJid: ctx.group.groupJid,
            groupName: ctx.group.name,
            amount: Number(price),
            days: 30,
            payerName: senderName,
          })
          .catch(() => null);

        const pixPayload =
          pix?.qrCode ||
          `00020126580014BR.GOV.BCB.PIX0136nexuswa-renovacao-${ctx.group.id.slice(0, 8)}5204000053039865405${price}5802BR5913NEXUSWA BOT6009SAO PAULO62070503***6304ABCD`;
        const captionText =
          `💳 *RENOVAÇÃO AUTOMÁTICA POR PIX — ${ctx.group.name}*\n\n` +
          `• Valor Mensal: *R$ ${price}*\n` +
          `• Vencimento Atual: *${expStr}*\n` +
          `• Origem: *${pix?.isLiveMercadoPago ? 'Mercado Pago PIX Oficial' : 'Chave PIX Offline (Configure Token MP no Admin)'}*\n\n` +
          `📋 *PIX Copia e Cola:*\n\`${pixPayload}\`\n\n` +
          `Assim que o pagamento for confirmado pelo webhook do Mercado Pago, o vencimento do grupo é renovado automaticamente por +30 dias!`;

        if (pix?.qrCodeBase64) {
          const qrBuf = Buffer.from(pix.qrCodeBase64.replace(/^data:image\/[^;]+;base64,/i, ''), 'base64');
          await sendQueue.enqueue(ctx.instanceId, async () => {
            await ctx.sock.sendPresenceUpdate?.('composing', ctx.group.groupJid).catch(() => {});
            await ctx.sock.sendMessage(
              ctx.group.groupJid,
              { image: qrBuf, caption: captionText },
              { quoted: ctx.msg }
            );
          });
          return true;
        }
        await replyWithOverride(ctx, captionText, customReplyIfSet);
        return true;
      }

      await replyWithOverride(
        ctx,
        `💎 *STATUS DO ALUGUEL — ${ctx.group.name}*\n` +
          `• Status: *${(rental?.status || 'active').toUpperCase()}*\n` +
          `• Vencimento: *${expStr}*\n` +
          `• Mensalidade: *R$ ${price}*\n\n` +
          `Para gerar o PIX de renovação automática, digite \`!renovar\`.`,
        customReplyIfSet
      );
      return true;
    }

    if (cmd === 'divulgar') {
      const msgText = args.join(' ').trim();
      if (!msgText) {
        await reply(ctx, '📢 Uso: `!divulgar <mensagem para transmitir ou use a Central de Postagens no Painel>`');
        return true;
      }
      await replyWithOverride(
        ctx,
        `📢 *COMUNICADO OFICIAL DA ADMINISTRAÇÃO*\n\n${msgText}`,
        customReplyIfSet
      );
      return true;
    }

    // =========================================================================
    // 7. ECONOMIA GOLD, CASSINO, FAZENDA, RPG (TODOS OS 37 COMANDOS)
    // =========================================================================
    const ecoCmds = new Set([
      'gold', 'daily', 'trabalhar', 'depositar', 'sacar', 'pixgold', 'roubar', 'comprar', 'rankgold',
      'slot', 'double', 'aviator', 'caixa', 'corrida', 'blackjack', 'jackpot', 'bicho', 'bingo',
      'minerar', 'pescar', 'plantar', 'colher', 'fazenda', 'dungeon', 'arena',
      'rpg', 'pet', 'torre', 'boss',
      'cofre', 'loteria', 'chuva', 'conquistas', 'energia', 'emprestimo', 'investir', 'craft', 'mercado', 'duelo', 'vinganca', 'missoes', 'emojigold',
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
      if (cmd === 'plantar' || cmd === 'colher' || cmd === 'fazenda') {
        const sub = (args[0] || '').toLowerCase();
        if (cmd === 'plantar' || normalized === 'plantar' || normalized === 'semente') {
          await replyWithOverride(ctx, await rpgFarmService.plantCrop(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, args[0] || '', ecoCfg), customReplyIfSet);
          return true;
        }
        if (cmd === 'colher' || normalized === 'colher' || normalized === 'colheita') {
          await replyWithOverride(ctx, await rpgFarmService.harvestCrop(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, ecoCfg), customReplyIfSet);
          return true;
        }
        if (sub === 'plantar') {
          await replyWithOverride(ctx, await rpgFarmService.plantCrop(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, args[1] || '', ecoCfg), customReplyIfSet);
          return true;
        }
        if (sub === 'colher') {
          await replyWithOverride(ctx, await rpgFarmService.harvestCrop(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, ecoCfg), customReplyIfSet);
          return true;
        }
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
      if (cmd === 'rpg') {
        await replyWithOverride(ctx, await rpgFarmService.getRpgOverview(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, args[0] || '', ecoCfg), customReplyIfSet);
        return true;
      }
      if (cmd === 'pet') {
        await replyWithOverride(
          ctx,
          await rpgFarmService.handlePet(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, args[0] || '', args.slice(1).join(' '), ecoCfg),
          customReplyIfSet
        );
        return true;
      }
      if (cmd === 'torre') {
        await replyWithOverride(ctx, await rpgFarmService.climbTower(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, ecoCfg), customReplyIfSet);
        return true;
      }
      if (cmd === 'boss') {
        await replyWithOverride(ctx, await rpgFarmService.fightDailyBoss(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, ecoCfg), customReplyIfSet);
        return true;
      }
      if (cmd === 'cofre') {
        const numericArg = args.find((a) => /^\d+$/.test(a)) || args[1] || '';
        const target = extractTarget(ctx, args);
        await replyWithOverride(
          ctx,
          await economyService.handleVault(
            ctx.tenantId,
            ctx.group.groupJid,
            ctx.senderJid,
            args[0] || '',
            numericArg,
            ecoCfg,
            ctx.isAdmin,
            target
          ),
          customReplyIfSet,
          target ? [target] : undefined
        );
        return true;
      }
      if (cmd === 'emojigold') {
        const sub = String(args[0] || '').toLowerCase();
        const eg = ecoCfg.emojiGold || {};

        if (sub === 'status' || sub === 'info') {
          const state = await communityEngagementRepository
            .getAutoEventState(ctx.tenantId, ctx.group.groupJid, 'emoji_gold')
            .catch(() => null);
          const isAutoOn = Boolean(ecoCfg.enabled && ecoCfg.modules.emojiGold && eg.enabled !== false);
          await reply(
            ctx,
            `🏆 *CONFIGURAÇÃO DO EMOJI GOLD — ${ctx.group.name}*\n\n` +
              `• Status automático: *${isAutoOn ? '🟢 ATIVO' : '🔴 PAUSADO'}*\n` +
              `• Prêmio base: *${eg.goldPerHit ?? 100} ${ecoCfg.currencyEmoji}*\n` +
              `• Intervalo mínimo: *${eg.intervalMinutes ?? 180} min*\n` +
              `• Limite por dia: *${(eg.maxPerDay ?? 3) === 0 ? 'Ilimitado' : `${eg.maxPerDay ?? 3}x/dia`}*\n` +
              `• Mín. msgs humanas entre chuvas: *${eg.minHumanMessagesBetween ?? 15}*\n` +
              `• Janela horária: *${eg.allowedWindowStart || '09:00'} às ${eg.allowedWindowEnd || '22:00'}*\n` +
              `• Pausar grupo fechado: *${eg.pauseWhenGroupLocked !== false ? 'Sim' : 'Não'}*\n` +
              (state
                ? `• Hoje: *${state.daily_count || 0}* disparo(s) · Msgs humanas acumuladas: *${state.human_msgs_since_last || 0}*\n`
                : '') +
              `\n🛠️ *Atalhos Admin:*\n` +
              `• \`!emojigold on\` / \`!emojigold off\`\n` +
              `• \`!emojigold config <intervaloMin> <maxDia> <minMsgs>\` _(ex: !emojigold config 180 3 15)_\n` +
              `• \`!emojigold\` (dispara agora manualmente)`
          );
          return true;
        }

        if (['on', 'off', 'ativar', 'desativar', 'pausar', 'config'].includes(sub)) {
          if (!ctx.isAdmin) {
            await reply(ctx, '🔒 Apenas administradores podem alterar a configuração do `!emojigold`.');
            return true;
          }
          const nextCfg = JSON.parse(JSON.stringify(ctx.group.config));
          if (!nextCfg.economy) nextCfg.economy = ecoCfg;
          if (!nextCfg.economy.modules) nextCfg.economy.modules = { ...ecoCfg.modules };
          if (!nextCfg.economy.emojiGold) nextCfg.economy.emojiGold = { ...eg };

          if (sub === 'config') {
            const iv = Math.max(15, Math.min(1440, parseInt(args[1] || '', 10) || (eg.intervalMinutes ?? 180)));
            const maxDay = Math.max(0, Math.min(48, Number.isFinite(parseInt(args[2] || '', 10)) ? parseInt(args[2], 10) : (eg.maxPerDay ?? 3)));
            const minMsgs = Math.max(0, Math.min(500, Number.isFinite(parseInt(args[3] || '', 10)) ? parseInt(args[3], 10) : (eg.minHumanMessagesBetween ?? 15)));
            nextCfg.economy.emojiGold.intervalMinutes = iv;
            nextCfg.economy.emojiGold.maxPerDay = maxDay;
            nextCfg.economy.emojiGold.minHumanMessagesBetween = minMsgs;
            await groupsRepository.updateGroupConfigJson(ctx.tenantId, ctx.group.id, JSON.stringify(nextCfg));
            await reply(
              ctx,
              `✅ *Cadência do Emoji Gold atualizada!*\n• Intervalo mínimo: *${iv} min*\n• Máximo/dia: *${maxDay === 0 ? 'Ilimitado' : maxDay}*\n• Mín. msgs humanas: *${minMsgs}*`
            );
            return true;
          }

          const enableFlag = sub === 'on' || sub === 'ativar';
          if (enableFlag) nextCfg.economy.enabled = true;
          nextCfg.economy.modules.emojiGold = enableFlag;
          nextCfg.economy.emojiGold.enabled = enableFlag;
          await groupsRepository.updateGroupConfigJson(ctx.tenantId, ctx.group.id, JSON.stringify(nextCfg));
          await reply(
            ctx,
            enableFlag
              ? '🟢 *Chuva Automática de Emoji Gold ATIVADA* neste grupo! Use `!emojigold status` para conferir a cadência.'
              : '🔴 *Chuva Automática de Emoji Gold PAUSADA* neste grupo.'
          );
          return true;
        }

        if (!ecoCfg.modules.emojiGold) {
          await reply(ctx, '❌ O módulo Emoji Gold está desativado neste grupo. Um admin pode ligar com `!emojigold on`.');
          return true;
        }
        if (!ctx.isAdmin) {
          await reply(ctx, '🔒 Apenas administradores podem lançar um desafio manual de `!emojigold`.');
          return true;
        }
        await emojiGoldService.spawnChallengeForGroup({
          tenantId: ctx.tenantId,
          instanceId: ctx.instanceId,
          sock: ctx.sock,
          group: ctx.group,
        });
        return true;
      }
      if (cmd === 'loteria') {
        const lotRes = await economyService.handleLottery(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, args[0] || '', ctx.isAdmin, ecoCfg);
        await replyWithOverride(ctx, lotRes.text, customReplyIfSet, lotRes.winnerJid ? [lotRes.winnerJid] : undefined);
        return true;
      }
      if (cmd === 'chuva') {
        const sub = String(args[0] || '').toLowerCase();
        const rc = ecoCfg.rainControl || {};
        if (sub === 'status' || sub === 'info') {
          const isRainOn = Boolean(ecoCfg.enabled && ecoCfg.modules.rain && rc.enabled !== false);
          await reply(
            ctx,
            `🌧️ *CONFIGURAÇÃO DA CHUVA DE GOLD (!chuva)*\n\n` +
              `• Status: *${isRainOn ? '🟢 ATIVA' : '🔴 DESATIVADA'}*\n` +
              `• Apenas Admins: *${rc.adminOnly ? 'Sim' : 'Não (todos podem usar)'}*\n` +
              `• Cooldown no grupo: *${rc.cooldownMinutes ?? 30} min*\n` +
              `• Valor permitido: *${rc.minAmount ?? 20} a ${rc.maxAmount ?? 5000} ${ecoCfg.currencyEmoji}*\n\n` +
              `_Admins podem usar \`!chuva on\`, \`!chuva off\` ou configurar tudo em Detalhes na aba "Cadência, Gold & Jogos" do Painel Web._`
          );
          return true;
        }
        if (['on', 'off', 'ativar', 'desativar'].includes(sub)) {
          if (!ctx.isAdmin) {
            await reply(ctx, '🔒 Apenas administradores podem ligar/desligar `!chuva`.');
            return true;
          }
          const enableFlag = sub === 'on' || sub === 'ativar';
          const nextCfg = JSON.parse(JSON.stringify(ctx.group.config));
          if (!nextCfg.economy) nextCfg.economy = ecoCfg;
          if (!nextCfg.economy.modules) nextCfg.economy.modules = { ...ecoCfg.modules };
          if (!nextCfg.economy.rainControl) nextCfg.economy.rainControl = { ...rc };
          nextCfg.economy.modules.rain = enableFlag;
          nextCfg.economy.rainControl.enabled = enableFlag;
          await groupsRepository.updateGroupConfigJson(ctx.tenantId, ctx.group.id, JSON.stringify(nextCfg));
          await reply(ctx, enableFlag ? '🟢 *Chuva de Gold (!chuva) ATIVADA* neste grupo!' : '🔴 *Chuva de Gold (!chuva) DESATIVADA* neste grupo.');
          return true;
        }
        const rainRes = await economyService.rainGold(
          ctx.tenantId,
          ctx.group.groupJid,
          ctx.senderJid,
          parseInt(args[0] || '0', 10),
          parseInt(args[1] || '5', 10),
          ecoCfg,
          ctx.isAdmin
        );
        await replyWithOverride(ctx, rainRes.text, customReplyIfSet, rainRes.mentions);
        return true;
      }
      if (cmd === 'conquistas') {
        await replyWithOverride(ctx, await economyService.getAchievements(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, senderName, ecoCfg), customReplyIfSet);
        return true;
      }
      if (cmd === 'energia') {
        const u = await economyService.getOrCreateUser(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, senderName, ecoCfg.maxEnergy);
        await replyWithOverride(
          ctx,
          `⚡ *ENERGIA DE ${senderName.toUpperCase()}*\n• Atual: *${u.energy}/${ecoCfg.maxEnergy}*\nUse \`!daily\` ou \`!comprar energia\` para restaurar!`,
          customReplyIfSet
        );
        return true;
      }
      if (cmd === 'emprestimo') {
        await replyWithOverride(
          ctx,
          await economyService.handleLoan(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, args[0] || '', args[1] || '', ecoCfg),
          customReplyIfSet
        );
        return true;
      }
      if (cmd === 'investir') {
        await replyWithOverride(
          ctx,
          await economyService.handleInvestment(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, args[0] || '', args[1] || '', ecoCfg),
          customReplyIfSet
        );
        return true;
      }
      if (cmd === 'craft') {
        await replyWithOverride(ctx, await economyService.handleCraft(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, args[0] || '', ecoCfg), customReplyIfSet);
        return true;
      }
      if (cmd === 'mercado') {
        await replyWithOverride(
          ctx,
          await economyService.handleMarket(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, args[0] || '', args[1] || '', args[2] || '', ecoCfg),
          customReplyIfSet
        );
        return true;
      }
      if (cmd === 'duelo') {
        const target = extractTarget(ctx, args);
        const betVal = parseInt(args[1] || args[0] || '0', 10);
        if (!target) {
          await reply(ctx, 'Uso: `!duelo @oponente <valor>`');
          return true;
        }
        await replyWithOverride(
          ctx,
          await economyService.duelBet(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, target, betVal, ecoCfg),
          customReplyIfSet,
          [ctx.senderJid, target]
        );
        return true;
      }
      if (cmd === 'vinganca') {
        await replyWithOverride(ctx, await economyService.revengeRob(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, ecoCfg), customReplyIfSet);
        return true;
      }
      if (cmd === 'missoes') {
        await replyWithOverride(ctx, await economyService.getDailyMissions(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, ecoCfg), customReplyIfSet);
        return true;
      }
      if (cmd === 'blackjack') {
        await replyWithOverride(
          ctx,
          await casinoService.playBlackjack(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, parseInt(args[0] || '0', 10), ecoCfg),
          customReplyIfSet
        );
        return true;
      }
      if (cmd === 'jackpot') {
        await replyWithOverride(
          ctx,
          await casinoService.playJackpot(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, parseInt(args[0] || '0', 10), ecoCfg),
          customReplyIfSet
        );
        return true;
      }
      if (cmd === 'bicho') {
        await replyWithOverride(
          ctx,
          await casinoService.playBicho(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, args[0] || '', parseInt(args[1] || '0', 10), ecoCfg),
          customReplyIfSet
        );
        return true;
      }
      if (cmd === 'bingo') {
        await replyWithOverride(
          ctx,
          await casinoService.playBingo(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, parseInt(args[0] || '0', 10), ecoCfg),
          customReplyIfSet
        );
        return true;
      }
    }

    return false;
  }
}

export const groupModulesCommandHandler = new GroupModulesCommandHandler();
