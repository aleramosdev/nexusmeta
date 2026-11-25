import { groupsRepository } from '../../repositories/groupsRepository.js';
import { reportsRepository } from '../../repositories/reportsRepository.js';
import { miniAppTokenService } from '../security/miniAppTokenService.js';
import { STICKER_MODEL_CATALOG } from '../ai/aiAvatarService.js';
import { botSafetyGuardService } from './botSafetyGuardService.js';
import { type GroupRecord, formatMinutesHuman } from './groupHelper.js';
import { cleanJidDigits } from './jidResolver.js';
import { sendQueue } from './sendQueue.js';
import { trustScoreService } from './trustScoreService.js';

export type MenuRoleView = 'MEMBER' | 'ADMIN';
export type MenuScreenId =
  | 'ROOT'
  | 'ADMIN_QUICK_CTRL'
  | 'ADMIN_SHIELD'
  | 'ADMIN_MEMBERS'
  | 'ADMIN_IDENTITY'
  | 'ADMIN_EMERGENCY'
  | 'MEMBER_STICKERS'
  | 'MEMBER_GAMES'
  | 'MEMBER_ECONOMY';

interface InteractiveMenuSession {
  tenantId: string;
  groupId: string;
  groupJid: string;
  senderJid: string;
  senderName: string;
  isAdmin: boolean;
  isOwner: boolean;
  view: MenuRoleView;
  screen: MenuScreenId;
  anchorMessageKey?: any;
  expiresAt: number;
}

const SESSION_TTL_MS = 180_000; // 3 minutos

export interface MenuExecContext {
  tenantId: string;
  instanceId: string;
  sock: any;
  group: GroupRecord;
  msg: any;
  senderJid: string;
  senderName: string;
  isAdmin: boolean;
  isOwner: boolean;
}

class InteractiveMenuService {
  private readonly sessions = new Map<string, InteractiveMenuSession>();

  private sessionKey(tenantId: string, groupJid: string, senderJid: string): string {
    const normalizedSender = cleanJidDigits(senderJid) || String(senderJid || '').trim().toLowerCase();
    return `${tenantId}:${groupJid}:${normalizedSender}`;
  }

  public normalizeReplyToken(rawText: string): string {
    const cleaned = String(rawText || '')
      .replace(/[\uFE0F\u20E3]/g, '') // converte keycap emojis (7️⃣ -> 7)
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/^(?:opcao|op|numero|num|#)\s*/i, '')
      .replace(/[.)\-:]+$/g, '')
      .trim();
    return cleaned;
  }

  public looksLikeMenuReply(rawText: string): boolean {
    const clean = this.normalizeReplyToken(rawText);
    return /^(?:[0-9]|voltar|sair|fechar|menu|web|miniapp|link)$/.test(clean);
  }

  public buildAdminWebLinkMessage(ctx: MenuExecContext): string {
    const g = ctx.group;
    if (g.config.miniApp?.allowAdminWebLink === false) {
      return '⚠️ O link Web do Mini-App para Administradores está desativado nas configurações deste grupo.';
    }
    const issued = miniAppTokenService.issueMiniAppToken({
      tenantId: ctx.tenantId,
      groupId: g.id,
      groupJid: g.groupJid,
      groupName: g.name,
      senderJid: ctx.senderJid,
      senderName: ctx.senderName,
      role: 'ADMIN',
      isOwner: Boolean(ctx.isOwner),
    });
    return [
      `📱 *MINI-APP WEB DO ADMINISTRADOR*`,
      `Controle completo de *${g.name}* em 1 toque (botões reais, blindagem, triagem, avisos e logs):`,
      '',
      issued.url,
      '',
      `⏳ _Link pessoal válido por ${Math.round(issued.expiresInSeconds / 60)} minutos. Evite compartilhar com membros comuns._`,
    ].join('\n');
  }

  public hasActiveSession(tenantId: string, groupJid: string, senderJid: string): boolean {
    const s = this.sessions.get(this.sessionKey(tenantId, groupJid, senderJid));
    if (!s) return false;
    if (Date.now() > s.expiresAt) {
      this.sessions.delete(this.sessionKey(tenantId, groupJid, senderJid));
      return false;
    }
    return true;
  }

  public clearSession(tenantId: string, groupJid: string, senderJid: string): void {
    this.sessions.delete(this.sessionKey(tenantId, groupJid, senderJid));
  }

  public setSessionAnchorKey(tenantId: string, groupJid: string, senderJid: string, anchorMessageKey: any): void {
    const s = this.sessions.get(this.sessionKey(tenantId, groupJid, senderJid));
    if (s && anchorMessageKey?.id) {
      s.anchorMessageKey = anchorMessageKey;
    }
  }

  public async openMenu(ctx: MenuExecContext, forceView?: MenuRoleView): Promise<string> {
    const effectiveView: MenuRoleView =
      forceView === 'MEMBER' ? 'MEMBER' : ctx.isAdmin || ctx.isOwner ? 'ADMIN' : 'MEMBER';

    const key = this.sessionKey(ctx.tenantId, ctx.group.groupJid, ctx.senderJid);
    const prev = this.sessions.get(key);
    const session: InteractiveMenuSession = {
      tenantId: ctx.tenantId,
      groupId: ctx.group.id,
      groupJid: ctx.group.groupJid,
      senderJid: ctx.senderJid,
      senderName: ctx.senderName,
      isAdmin: ctx.isAdmin,
      isOwner: ctx.isOwner,
      view: effectiveView,
      screen: 'ROOT',
      anchorMessageKey: prev?.anchorMessageKey,
      expiresAt: Date.now() + SESSION_TTL_MS,
    };
    this.sessions.set(key, session);
    if (this.sessions.size > 3000) this.sessions.clear();

    return await this.renderScreen(ctx, session);
  }

  private async updateMenuMessage(
    ctx: MenuExecContext,
    session: InteractiveMenuSession,
    text: string
  ): Promise<void> {
    const res = await sendQueue.editOrSendText(ctx.instanceId, ctx.sock, ctx.group.groupJid, text, {
      editKey: session.anchorMessageKey,
      quoted: session.anchorMessageKey ? undefined : ctx.msg,
      tenantId: ctx.tenantId,
    });
    if (res?.key?.id && (!session.anchorMessageKey?.id || !res.edited)) {
      session.anchorMessageKey = res.key;
    }
  }

  public async tryHandleReply(ctx: MenuExecContext, rawText: string): Promise<boolean> {
    const key = this.sessionKey(ctx.tenantId, ctx.group.groupJid, ctx.senderJid);
    const session = this.sessions.get(key);
    if (!session) return false;

    if (Date.now() > session.expiresAt) {
      this.sessions.delete(key);
      return false;
    }

    const clean = this.normalizeReplyToken(rawText);

    if (!/^(?:[0-9]|voltar|sair|fechar|menu|web|miniapp|link)$/.test(clean)) {
      return false;
    }

    // Remove a resposta curta de navegação ("1", "0", "voltar") quando possível para manter o grupo limpo
    if (ctx.msg?.key?.id && (ctx.group.botIsAdmin || ctx.msg?.key?.fromMe)) {
      await ctx.sock.sendMessage(ctx.group.groupJid, { delete: ctx.msg.key }).catch(() => {});
    }

    if (clean === 'sair' || clean === 'fechar') {
      this.sessions.delete(key);
      await this.updateMenuMessage(ctx, session, '✅ Menu interativo encerrado.');
      return true;
    }

    session.expiresAt = Date.now() + SESSION_TTL_MS;

    if (clean === 'web' || clean === 'miniapp' || clean === 'link') {
      const linkReply =
        session.view === 'ADMIN'
          ? this.buildAdminWebLinkMessage(ctx)
          : await this.handleMemberChoice(ctx, { ...session, screen: 'ROOT' }, 7);
      if (!linkReply) return false;
      await this.updateMenuMessage(ctx, session, linkReply);
      return true;
    }

    if (clean === '0' || clean === 'voltar' || clean === 'menu') {
      session.screen = 'ROOT';
      const body = await this.renderScreen(ctx, session);
      await this.updateMenuMessage(ctx, session, body);
      return true;
    }

    const num = Number(clean);
    const replyText =
      session.view === 'ADMIN'
        ? await this.handleAdminChoice(ctx, session, num)
        : await this.handleMemberChoice(ctx, session, num);

    if (!replyText) return false;

    await this.updateMenuMessage(ctx, session, replyText);
    return true;
  }

  private async renderScreen(ctx: MenuExecContext, session: InteractiveMenuSession): Promise<string> {
    const g = ctx.group;
    const c = g.config;

    if (session.view === 'ADMIN') {
      if (session.screen === 'ROOT') {
        const globalPaused = await botSafetyGuardService.isGloballyPaused(ctx.tenantId);
        const openReports = await reportsRepository
          .listReports({ tenantId: ctx.tenantId, groupJid: g.groupJid, status: 'OPEN', limit: 20 })
          .catch(() => []);
        const allowAdminWeb = c.miniApp?.allowAdminWebLink !== false;

        return [
          `🎛️ *MINI-APP DO ADMINISTRADOR — ${g.name}*`,
          `Status: ${c.botEnabled ? '🟢 Bot Ativo' : '🔴 Bot Pausado'} | Global: ${globalPaused ? '🚨 PÂNICO' : '✅ Normal'} | Denúncias: *${openReports.length}*`,
          '',
          '*Responda apenas com o número da opção:*',
          '1️⃣ ⚡ Controle Rápido (Abrir/Fechar grupo, Pausar Bot, Noturno)',
          '2️⃣ 🛡️ Blindagem & Anti-Scam (Anti-Link, Flood, Captcha)',
          '3️⃣ 👥 Membros, Pendentes, Fantasmas & Denúncias',
          '4️⃣ 🎨 Identidade do Grupo (Link, Descrição e Regras)',
          '5️⃣ 📊 Saúde, Status & Diagnóstico ao Vivo',
          '6️⃣ 🚨 Emergência / Kill Switch (Local ou Geral)',
          allowAdminWeb ? '7️⃣ 📱 Abrir Mini-App Web Mobile (Botões em 1 Toque)' : '',
          '8️⃣ 👤 Ver Menu de Membro Comum',
          '',
          '_Digite o número (ex: 1) nos próximos 3 min ou `sair` para fechar._',
        ]
          .filter(Boolean)
          .join('\n');
      }

      if (session.screen === 'ADMIN_QUICK_CTRL') {
        return [
          `⚡ *CONTROLE RÁPIDO — ${g.name}*`,
          '',
          '1️⃣ 🔒 Fechar grupo (somente admins)',
          '2️⃣ 🔓 Abrir grupo (todos podem falar)',
          `3️⃣ ${c.botEnabled ? '⏸️ Pausar Bot neste grupo' : '▶️ Reativar Bot neste grupo'}`,
          `4️⃣ 🤖 ${c.aiEnabled ? 'Desligar IA' : 'Ligar IA'} neste grupo`,
          `5️⃣ 🌙 ${c.nightModeEnabled ? 'Desligar Modo Noturno' : 'Ligar Modo Noturno'} (${c.nightCloseTime} → ${c.nightOpenTime})`,
          '0️⃣ ↩️ Voltar ao menu inicial',
        ].join('\n');
      }

      if (session.screen === 'ADMIN_SHIELD') {
        return [
          `🛡️ *BLINDAGEM & SEGURANÇA — ${g.name}*`,
          `• Anti-Link: *${c.antiLinkMode}* | Anti-Flood: *${c.antiFloodEnabled ? 'ON' : 'OFF'}*`,
          `• Captcha Entrada: *${c.entryCaptcha?.enabled ? 'ON' : 'OFF'}* | Anti-Scam: *${c.antiScam?.enabled ? 'ON' : 'OFF'}*`,
          '',
          '1️⃣ 🔗 Alternar Anti-Link (Grupos ↔ Bloquear Tudo ↔ Desligado)',
          `2️⃣ 🌊 ${c.antiFloodEnabled ? 'Desligar' : 'Ligar'} Anti-Flood`,
          `3️⃣ 🤖 ${c.entryCaptcha?.enabled ? 'Desligar' : 'Ligar'} Captcha Anti-Bot na Entrada`,
          `4️⃣ 🕵️ ${c.antiScam?.enabled ? 'Desligar' : 'Ligar'} Anti-Scam & Trust Score`,
          '0️⃣ ↩️ Voltar ao menu inicial',
        ].join('\n');
      }

      if (session.screen === 'ADMIN_MEMBERS') {
        const pending = await groupsRepository.listPendingMemberDeadlines(ctx.tenantId, g.groupJid, 10).catch(() => []);
        const openReports = await reportsRepository
          .listReports({ tenantId: ctx.tenantId, groupJid: g.groupJid, status: 'OPEN', limit: 5 })
          .catch(() => []);
        return [
          `👥 *MEMBROS & TRIAGEM — ${g.name}*`,
          `• Apresentações pendentes: *${pending.length}* | Denúncias abertas: *${openReports.length}*`,
          '',
          '1️⃣ 📋 Listar apresentações pendentes',
          '2️⃣ 🚨 Listar denúncias abertas (REP-XXXX)',
          '3️⃣ 👻 Ver comando de Membros Fantasmas (`!inativos`)',
          '0️⃣ ↩️ Voltar ao menu inicial',
        ].join('\n');
      }

      if (session.screen === 'ADMIN_IDENTITY') {
        return [
          `🎨 *IDENTIDADE & LINKS — ${g.name}*`,
          '',
          '1️⃣ 🔗 Exibir link oficial do grupo',
          '2️⃣ 📜 Ver descrição / regras atuais',
          '3️⃣ 🧩 Ver atalho `!ativacoes` (40 módulos numerados)',
          '0️⃣ ↩️ Voltar ao menu inicial',
        ].join('\n');
      }

      if (session.screen === 'ADMIN_EMERGENCY') {
        const globalPaused = await botSafetyGuardService.isGloballyPaused(ctx.tenantId);
        return [
          `🚨 *CENTRAL DE EMERGÊNCIA (KILL SWITCH)*`,
          `• Este grupo: *${c.botEnabled ? 'ATIVO' : 'PAUSADO'}*`,
          `• Global (todos os grupos): *${globalPaused ? 'PAUSADO (PÂNICO)' : 'NORMAL'}*`,
          '',
          '1️⃣ ⏸️ Pausar Bot SOMENTE neste grupo (`!bot off`)',
          '2️⃣ ▶️ Religar Bot neste grupo (`!bot on`)',
          session.isOwner
            ? `3️⃣ 🚨 ${globalPaused ? 'DESATIVAR Pânico Geral (`!botgeral on`)' : 'ATIVAR PÂNICO GERAL em TODOS os grupos (`!panico`)'}`
            : '_(Apenas o Dono pode acionar o Pânico Geral em todos os grupos)_',
          '0️⃣ ↩️ Voltar ao menu inicial',
        ].join('\n');
      }
    }

    // === VISÃO MEMBRO COMUM ===
    if (session.screen === 'ROOT') {
      const allowMemberWeb = Boolean(c.miniApp?.allowMemberWebLink);
      return [
        `✨ *MINI-APP DO MEMBRO — ${g.name}*`,
        `Olá, *${ctx.senderName}*! Escolha o que deseja fazer:`,
        '',
        '1️⃣ 👤 Meu Perfil, Nível XP & Trust Score',
        '2️⃣ 🪙 Economia, Loja & Rankings',
        '3️⃣ 🎨 Estúdio de Figurinhas (8 Modelos) & Mídias',
        '4️⃣ 🎮 Jogos de Chat & 216 Jogos Arcade',
        '5️⃣ 🤖 IA, Perguntas (`!perguntar`) & Resumo (`!resumo`)',
        '6️⃣ 📜 Regras do Grupo & Denunciar Problema (`!reportar`)',
        allowMemberWeb ? '7️⃣ 🌐 Abrir Mini-App Web do Membro' : '',
        session.isAdmin || session.isOwner ? '9️⃣ 🎛️ Voltar para o Mini-App do Administrador' : '',
        '',
        '_Responda apenas com o número (ex: 3) ou `sair` para encerrar._',
      ]
        .filter(Boolean)
        .join('\n');
    }

    if (session.screen === 'MEMBER_STICKERS') {
      const list = STICKER_MODEL_CATALOG.map(
        (m, i) => `• \`!s ${m.aliases[0]}\` — *${m.label}* _(${m.shortTag})_`
      ).join('\n');
      return [
        `🎨 *MODELOS DE FIGURINHA DISPONÍVEIS*`,
        `Envie ou responda uma foto com o estilo desejado:`,
        '',
        list,
        '',
        'Exemplo: responda uma foto com `!s neon` ou `!s meme Bom dia!`',
        'Ou crie por texto: `!figia chibi gato astronauta`',
        '',
        '0️⃣ ↩️ Voltar ao menu inicial',
      ].join('\n');
    }

    if (session.screen === 'MEMBER_ECONOMY') {
      return [
        `🪙 *ECONOMIA & RANKINGS — ${g.name}*`,
        `• \`!saldo\` / \`!daily\` — Ver saldo e resgatar bônus diário`,
        `• \`!trabalhar\` / \`!minerar\` / \`!pescar\` — Ganhar moedas`,
        `• \`!loja\` / \`!mercado\` — Comprar e negociar itens`,
        `• \`!ranking\` / \`!ranking xp\` / \`!ranking gold\` — Top do grupo`,
        '',
        '0️⃣ ↩️ Voltar ao menu inicial',
      ].join('\n');
    }

    if (session.screen === 'MEMBER_GAMES') {
      return [
        `🎮 *JOGOS & DIVERSÃO — ${g.name}*`,
        `• \`!velha @amigo\` — Jogo da Velha em turnos (ou vs Bot)`,
        `• \`!damas @amigo\` — Damas 8×8 completas`,
        `• \`!akinator\` — Adivinhador de personagens`,
        `• \`!jogos\` — Catálogo com 216 jogos HTML5 Arcade`,
        `• \`!forca\` / \`!quiz\` / \`!caixa\` — Desafios rápidos no chat`,
        '',
        '0️⃣ ↩️ Voltar ao menu inicial',
      ].join('\n');
    }

    return '0️⃣ Digite `0` para voltar ao menu.';
  }

  private async handleAdminChoice(
    ctx: MenuExecContext,
    session: InteractiveMenuSession,
    num: number
  ): Promise<string | null> {
    const g = ctx.group;

    if (session.screen === 'ROOT') {
      if (num === 1) {
        session.screen = 'ADMIN_QUICK_CTRL';
        return await this.renderScreen(ctx, session);
      }
      if (num === 2) {
        session.screen = 'ADMIN_SHIELD';
        return await this.renderScreen(ctx, session);
      }
      if (num === 3) {
        session.screen = 'ADMIN_MEMBERS';
        return await this.renderScreen(ctx, session);
      }
      if (num === 4) {
        session.screen = 'ADMIN_IDENTITY';
        return await this.renderScreen(ctx, session);
      }
      if (num === 5) {
        const c = g.config;
        return [
          `📊 *DIAGNÓSTICO RÁPIDO — ${g.name}*`,
          `• Bot Admin: *${g.botIsAdmin ? 'SIM' : 'NÃO'}* | Categoria: *${g.groupCategory || 'admin_managed'}*`,
          `• Participantes: *${g.participantsCount}*`,
          `• IA: *${c.aiEnabled ? 'ON' : 'OFF'}* | Anti-Link: *${c.antiLinkMode}* | Noturno: *${c.nightModeEnabled ? `${c.nightCloseTime}→${c.nightOpenTime}` : 'OFF'}*`,
          `• Captcha: *${c.entryCaptcha?.enabled ? 'ON' : 'OFF'}* | Anti-Scam: *${c.antiScam?.enabled ? 'ON' : 'OFF'}*`,
          '',
          '_Digite `0` para voltar._',
        ].join('\n');
      }
      if (num === 6) {
        session.screen = 'ADMIN_EMERGENCY';
        return await this.renderScreen(ctx, session);
      }
      if (num === 7 && g.config.miniApp?.allowAdminWebLink !== false) {
        return this.buildAdminWebLinkMessage({ ...ctx, isOwner: session.isOwner });
      }
      if (num === 8) {
        session.view = 'MEMBER';
        session.screen = 'ROOT';
        return await this.renderScreen(ctx, session);
      }
      return null;
    }

    if (session.screen === 'ADMIN_QUICK_CTRL') {
      if (num === 1) {
        if (!g.botIsAdmin) return '⚠️ O bot precisa ser administrador do grupo para fechá-lo.';
        await ctx.sock.groupSettingUpdate(g.groupJid, 'announcement');
        return '🔒 Grupo *fechado* apenas para administradores.\n\n_Digite `0` para voltar._';
      }
      if (num === 2) {
        if (!g.botIsAdmin) return '⚠️ O bot precisa ser administrador do grupo para abri-lo.';
        await ctx.sock.groupSettingUpdate(g.groupJid, 'not_announcement');
        return '🔓 Grupo *aberto* para mensagens de todos os membros.\n\n_Digite `0` para voltar._';
      }
      if (num === 3) {
        g.config.botEnabled = !g.config.botEnabled;
        await groupsRepository.updateGroupConfigByJid(ctx.tenantId, g.groupJid, JSON.stringify(g.config));
        return g.config.botEnabled
          ? '▶️ Bot *REATIVADO* neste grupo!'
          : '⏸️ Bot *PAUSADO* neste grupo! Use `!bot on` para religar quando quiser.';
      }
      if (num === 4) {
        g.config.aiEnabled = !g.config.aiEnabled;
        await groupsRepository.updateGroupConfigByJid(ctx.tenantId, g.groupJid, JSON.stringify(g.config));
        return `🤖 IA neste grupo agora está *${g.config.aiEnabled ? 'ATIVADA' : 'DESATIVADA'}*.\n\n_Digite \`0\` para voltar._`;
      }
      if (num === 5) {
        g.config.nightModeEnabled = !g.config.nightModeEnabled;
        await groupsRepository.updateGroupConfigByJid(ctx.tenantId, g.groupJid, JSON.stringify(g.config));
        return `🌙 Modo Noturno agora está *${g.config.nightModeEnabled ? 'ATIVADO' : 'DESATIVADO'}* (${g.config.nightCloseTime} → ${g.config.nightOpenTime}).\n\n_Digite \`0\` para voltar._`;
      }
      return null;
    }

    if (session.screen === 'ADMIN_SHIELD') {
      if (num === 1) {
        const order: Array<GroupRecord['config']['antiLinkMode']> = ['off', 'whatsapp_groups_only', 'block_all'];
        const nextIdx = (order.indexOf(g.config.antiLinkMode) + 1) % order.length;
        g.config.antiLinkMode = order[nextIdx];
        await groupsRepository.updateGroupConfigByJid(ctx.tenantId, g.groupJid, JSON.stringify(g.config));
        return `🔗 Anti-Link alternado para: *${g.config.antiLinkMode}*.\n\n_Digite \`0\` para voltar._`;
      }
      if (num === 2) {
        g.config.antiFloodEnabled = !g.config.antiFloodEnabled;
        await groupsRepository.updateGroupConfigByJid(ctx.tenantId, g.groupJid, JSON.stringify(g.config));
        return `🌊 Anti-Flood agora está *${g.config.antiFloodEnabled ? 'ATIVADO' : 'DESATIVADO'}*.\n\n_Digite \`0\` para voltar._`;
      }
      if (num === 3) {
        g.config.entryCaptcha = {
          ...(g.config.entryCaptcha || { enabled: false, mode: 'math', timeoutSeconds: 180, actionOnFail: 'warn_only' }),
          enabled: !g.config.entryCaptcha?.enabled,
        };
        await groupsRepository.updateGroupConfigByJid(ctx.tenantId, g.groupJid, JSON.stringify(g.config));
        return `🤖 Captcha Anti-Bot na Entrada agora está *${g.config.entryCaptcha.enabled ? 'ATIVADO' : 'DESATIVADO'}*.\n\n_Digite \`0\` para voltar._`;
      }
      if (num === 4) {
        g.config.antiScam = {
          ...(g.config.antiScam || { enabled: false, minTrustScoreForLinks: 45, blockShorteners: true, penalty: 'delete_warn' }),
          enabled: !g.config.antiScam?.enabled,
        };
        await groupsRepository.updateGroupConfigByJid(ctx.tenantId, g.groupJid, JSON.stringify(g.config));
        return `🕵️ Anti-Scam & Trust Score agora está *${g.config.antiScam.enabled ? 'ATIVADO' : 'DESATIVADO'}*.\n\n_Digite \`0\` para voltar._`;
      }
      return null;
    }

    if (session.screen === 'ADMIN_MEMBERS') {
      if (num === 1) {
        const rows = await groupsRepository.listPendingMemberDeadlines(ctx.tenantId, g.groupJid, 15).catch(() => []);
        if (!rows.length) return '✅ Nenhuma apresentação pendente no momento.\n\n_Digite `0` para voltar._';
        const lines = rows.map((r, i) => {
          const minsLeft = r.deadline_at ? Math.max(0, Math.round((new Date(r.deadline_at).getTime() - Date.now()) / 60000)) : 0;
          return `${i + 1}. ${r.member_name || r.member_phone || cleanJidDigits(r.member_jid)} (${formatMinutesHuman(minsLeft)})`;
        });
        return `📋 *Pendentes (${rows.length}):*\n${lines.join('\n')}\n\n_Digite \`0\` para voltar._`;
      }
      if (num === 2) {
        const reports = await reportsRepository
          .listReports({ tenantId: ctx.tenantId, groupJid: g.groupJid, status: 'OPEN', limit: 10 })
          .catch(() => []);
        if (!reports.length) return '✅ Nenhuma denúncia aberta neste grupo.\n\n_Digite `0` para voltar._';
        const lines = reports.map((r) => `• *${r.ticketCode}* — ${r.reason} _(por ${r.reporterName || 'Membro'})_`);
        return `🚨 *Denúncias Abertas (${reports.length}):*\n${lines.join('\n')}\n\n_Use \`!resolver REP-XXXX\` ou digite \`0\` para voltar._`;
      }
      if (num === 3) {
        return '👻 Use `!inativos` (ou `!fantasmas`) para listar membros sem interação recente no grupo.\n\n_Digite `0` para voltar._';
      }
      return null;
    }

    if (session.screen === 'ADMIN_IDENTITY') {
      if (num === 1) {
        if (!g.botIsAdmin || typeof ctx.sock?.groupInviteCode !== 'function') {
          return '⚠️ O bot precisa ser administrador para consultar o link do grupo.';
        }
        const code = await ctx.sock.groupInviteCode(g.groupJid).catch(() => null);
        return code ? `🔗 *Link oficial:* https://chat.whatsapp.com/${code}\n\n_Digite \`0\` para voltar._` : '⚠️ Não foi possível obter o link.';
      }
      if (num === 2) {
        return `📜 *Descrição atual de ${g.name}:*\n\n${g.description || '(Sem descrição cadastrada)'}\n\n_Digite \`0\` para voltar._`;
      }
      if (num === 3) {
        return '🧩 Digite `!ativacoes` no grupo para ver e alternar os 40 módulos numerados rapidamente.\n\n_Digite `0` para voltar._';
      }
      return null;
    }

    if (session.screen === 'ADMIN_EMERGENCY') {
      if (num === 1) {
        g.config.botEnabled = false;
        await groupsRepository.updateGroupConfigByJid(ctx.tenantId, g.groupJid, JSON.stringify(g.config));
        return '⏸️ *Bot desativado neste grupo.* Somente `!bot on` religará a automação aqui.';
      }
      if (num === 2) {
        g.config.botEnabled = true;
        await groupsRepository.updateGroupConfigByJid(ctx.tenantId, g.groupJid, JSON.stringify(g.config));
        return '▶️ *Bot reativado neste grupo!*';
      }
      if (num === 3 && session.isOwner) {
        const cur = await botSafetyGuardService.isGloballyPaused(ctx.tenantId);
        const next = await botSafetyGuardService.setGlobalKillSwitch({
          tenantId: ctx.tenantId,
          active: !cur,
          actorName: ctx.senderName,
          reason: !cur ? 'Acionado pelo Mini-App Admin' : 'Desativado pelo Mini-App Admin',
          channel: 'whatsapp',
        });
        return next.active
          ? '🚨 *KILL SWITCH GLOBAL ATIVADO!* O bot foi pausado em TODOS os grupos. Use `!botgeral on` para retomar.'
          : '✅ *KILL SWITCH GLOBAL DESATIVADO!* O bot voltou a operar normalmente em todos os grupos.';
      }
      return null;
    }

    return null;
  }

  private async handleMemberChoice(
    ctx: MenuExecContext,
    session: InteractiveMenuSession,
    num: number
  ): Promise<string | null> {
    const g = ctx.group;

    if (session.screen === 'ROOT') {
      if (num === 1) {
        const [stats, trust] = await Promise.all([
          groupsRepository.getMemberProfileStats(ctx.tenantId, g.groupJid, ctx.senderJid),
          trustScoreService.getTrustScore(ctx.tenantId, g.groupJid, ctx.senderJid),
        ]);
        const badge = trustScoreService.getTrustBadge(trust);
        return [
          `👤 *MEU PERFIL — ${ctx.senderName}*`,
          `• Mensagens registradas: *${stats.messageCount}*`,
          `• Advertências: *${stats.warnsCount}/${g.config.maxStrikesBeforeKick || 3}*`,
          `• Trust Score: *${trust}/100* (${badge.emoji} ${badge.label})`,
          `• Apresentação: *${stats.presentationStatus}*`,
          '',
          '_Use `!eu` para ver detalhes de XP e Gold ou digite `0` para voltar._',
        ].join('\n');
      }
      if (num === 2) {
        session.screen = 'MEMBER_ECONOMY';
        return await this.renderScreen(ctx, session);
      }
      if (num === 3) {
        session.screen = 'MEMBER_STICKERS';
        return await this.renderScreen(ctx, session);
      }
      if (num === 4) {
        session.screen = 'MEMBER_GAMES';
        return await this.renderScreen(ctx, session);
      }
      if (num === 5) {
        return [
          `🤖 *INTELIGÊNCIA ARTIFICIAL & RESUMO*`,
          `• \`!perguntar sua dúvida\` — Fale diretamente com a IA`,
          `• \`!resumo\` — Resumo inteligente dos últimos assuntos do grupo`,
          `• Ou basta marcar o bot na conversa!`,
          '',
          '_Digite `0` para voltar._',
        ].join('\n');
      }
      if (num === 6) {
        return [
          `📜 *REGRAS & SUPORTE — ${g.name}*`,
          g.description ? `\n${g.description.slice(0, 700)}\n` : '\n(Sem descrição cadastrada ainda)\n',
          `🚨 *Precisa denunciar spam ou ofensa?* Responda a mensagem suspeita com \`!reportar motivo\` para acionar a administração.`,
          '',
          '_Digite `0` para voltar._',
        ].join('\n');
      }
      if (num === 7 && g.config.miniApp?.allowMemberWebLink) {
        const issued = miniAppTokenService.issueMiniAppToken({
          tenantId: ctx.tenantId,
          groupId: g.id,
          groupJid: g.groupJid,
          groupName: g.name,
          senderJid: ctx.senderJid,
          senderName: ctx.senderName,
          role: 'MEMBER',
          isOwner: false,
        });
        return [
          `🌐 *MINI-APP WEB DO MEMBRO — ${g.name}*`,
          `Acesse seu perfil, regras, jogos e canal de suporte no navegador:`,
          '',
          issued.url,
          '',
          `⏳ _Link pessoal válido por ${Math.round(issued.expiresInSeconds / 60)} minutos._`,
        ].join('\n');
      }
      if (num === 9 && (session.isAdmin || session.isOwner)) {
        session.view = 'ADMIN';
        session.screen = 'ROOT';
        return await this.renderScreen(ctx, session);
      }
      return null;
    }

    return null;
  }
}

export const interactiveMenuService = new InteractiveMenuService();
