import { communityEngagementRepository } from '../../repositories/communityEngagementRepository.js';
import { groupsRepository } from '../../repositories/groupsRepository.js';
import { reportsRepository } from '../../repositories/reportsRepository.js';
import { STICKER_MODEL_CATALOG } from '../ai/aiAvatarService.js';
import { fridayEngine } from '../ai/fridayEngine.js';
import { miniAppTokenService } from '../security/miniAppTokenService.js';
import { botSafetyGuardService } from './botSafetyGuardService.js';
import { type GroupRecord, formatMinutesHuman } from './groupHelper.js';
import { cleanJidDigits } from './jidResolver.js';
import { mediaDownloadService } from './mediaDownloadService.js';
import { pdfFinderService } from './pdfFinderService.js';
import { sendQueue } from './sendQueue.js';
import { studyDebateService } from './studyDebateService.js';
import { trustScoreService } from './trustScoreService.js';
import {
  type InteractiveCardPayload,
  type InteractiveMenuStyle,
  type InteractiveQuickButton,
  sendInteractiveCard,
} from './whatsappInteractiveSender.js';

export type MenuRoleView = 'MEMBER' | 'ADMIN';
export type MenuScreenId =
  | 'ROOT'
  | 'ADMIN_QUICK_CTRL'
  | 'ADMIN_AI_LIBRARY'
  | 'ADMIN_SHIELD_WEB'
  | 'ADMIN_SHIELD'
  | 'ADMIN_MEMBERS'
  | 'ADMIN_IDENTITY'
  | 'ADMIN_EMERGENCY'
  | 'MEMBER_LIBRARY'
  | 'MEMBER_MORE'
  | 'MEMBER_STICKERS'
  | 'MEMBER_GAMES'
  | 'MEMBER_ECONOMY';

export type PendingCaptureMode = 'AI_ASK' | 'PDF_SEARCH' | 'PLAY_MEDIA' | null;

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
  pendingCapture?: PendingCaptureMode;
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
    return String(rawText || '')
      .replace(/[\uFE0F\u20E3]/g, '') // converte keycap emojis (7️⃣ -> 7)
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/^(?:opcao|op|numero|num|#)\s*/i, '')
      .replace(/[.)\-:]+$/g, '')
      .trim();
  }

  public looksLikeMenuReply(rawText: string): boolean {
    const clean = this.normalizeReplyToken(rawText);
    return /^(?:[0-9]|voltar|sair|fechar|menu|web|miniapp|link)$/.test(clean);
  }

  public hasActiveSession(tenantId: string, groupJid: string, senderJid: string): boolean {
    const s = this.findMatchingSession(tenantId, groupJid, senderJid);
    return Boolean(s);
  }

  public hasAnyActiveSessionInGroup(tenantId: string, groupJid: string): boolean {
    const prefix = `${tenantId}:${groupJid}:`;
    const now = Date.now();
    for (const [k, s] of this.sessions.entries()) {
      if (!k.startsWith(prefix)) continue;
      if (now > s.expiresAt) {
        this.sessions.delete(k);
        continue;
      }
      return true;
    }
    return false;
  }

  private findMatchingSession(
    tenantId: string,
    groupJid: string,
    senderJid: string,
    allowGroupOwnerFallback = false
  ): InteractiveMenuSession | null {
    const now = Date.now();
    const directKey = this.sessionKey(tenantId, groupJid, senderJid);
    const direct = this.sessions.get(directKey);
    if (direct) {
      if (now > direct.expiresAt) {
        this.sessions.delete(directKey);
      } else {
        return direct;
      }
    }
    // Quando o dono/admin responde do próprio aparelho (@lid vs @s.whatsapp.net), localiza sessão ativa mais recente dele no grupo
    if (allowGroupOwnerFallback) {
      const prefix = `${tenantId}:${groupJid}:`;
      let latest: InteractiveMenuSession | null = null;
      for (const [k, s] of this.sessions.entries()) {
        if (!k.startsWith(prefix)) continue;
        if (now > s.expiresAt) {
          this.sessions.delete(k);
          continue;
        }
        if ((s.isAdmin || s.isOwner) && (!latest || s.expiresAt > latest.expiresAt)) {
          latest = s;
        }
      }
      if (latest) return latest;
    }
    return null;
  }

  public hasPendingCapture(tenantId: string, groupJid: string, senderJid: string, allowGroupOwnerFallback = false): boolean {
    const s = this.findMatchingSession(tenantId, groupJid, senderJid, allowGroupOwnerFallback);
    return Boolean(s?.pendingCapture);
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
      `Controle completo de *${g.name}* em 1 toque (IA, PDFs, Estudos, Blindagem, Triagem, Avisos e Logs):`,
      '',
      issued.url,
      '',
      `⏳ _Link pessoal curto válido por ${Math.round(issued.expiresInSeconds / 60)} minutos. Evite compartilhar com membros comuns._`,
    ].join('\n');
  }

  public buildMemberWebLinkMessage(ctx: MenuExecContext): string {
    const g = ctx.group;
    if (g.config.miniApp?.allowMemberWebLink === false) {
      return '⚠️ O link Web do Mini-App para Membros está desativado nas configurações deste grupo. Use `!menu` para navegar pelo chat!';
    }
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
      `📱 *MINI-APP DO MEMBRO — ${g.name}*`,
      `Acesse em 1 toque: *Perguntar à IA*, *Buscar & Baixar PDFs*, *Estudo Ativo*, *Figurinhas*, *Meu Perfil* e *Regras*:`,
      '',
      issued.url,
      '',
      `⏳ _Link pessoal válido por ${Math.round(issued.expiresInSeconds / 60)} minutos._`,
    ].join('\n');
  }

  private getEffectiveStyle(group: GroupRecord): InteractiveMenuStyle {
    const st = group.config.miniApp?.menuStyle;
    if (st === 'poll_menu' || st === 'clean_card' || st === 'native_buttons') return st;
    return 'clean_card';
  }

  private ensureSession(ctx: MenuExecContext, forceView?: MenuRoleView): InteractiveMenuSession {
    const effectiveView: MenuRoleView =
      forceView === 'MEMBER' ? 'MEMBER' : forceView === 'ADMIN' ? 'ADMIN' : ctx.isAdmin || ctx.isOwner ? 'ADMIN' : 'MEMBER';
    const key = this.sessionKey(ctx.tenantId, ctx.group.groupJid, ctx.senderJid);
    const prev = this.sessions.get(key);
    const sharedAnchor =
      prev?.anchorMessageKey ||
      (typeof sendQueue.getChatAnchorKey === 'function'
        ? sendQueue.getChatAnchorKey(ctx.instanceId, ctx.group.groupJid)
        : null);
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
      pendingCapture: null,
      anchorMessageKey: sharedAnchor || undefined,
      expiresAt: Date.now() + SESSION_TTL_MS,
    };
    this.sessions.set(key, session);
    if (this.sessions.size > 3000) this.sessions.clear();
    return session;
  }

  /**
   * Abre sessão e retorna o texto limpo formatado (mantém retrocompatibilidade com testes e chamadas diretas).
   */
  public async openMenu(ctx: MenuExecContext, forceView?: MenuRoleView): Promise<string> {
    const session = this.ensureSession(ctx, forceView);
    const card = await this.buildScreenCard(ctx, session);
    return card.fallbackText;
  }

  /**
   * Envia ou EDITA NO LUGAR o Cartão Interativo (padrão `clean_card` 100% funcional, ou Enquete Nativa Clicável `poll_menu`).
   */
  public async openInteractiveMenu(ctx: MenuExecContext, forceView?: MenuRoleView): Promise<void> {
    const session = this.ensureSession(ctx, forceView);
    const card = await this.buildScreenCard(ctx, session);
    const style = this.getEffectiveStyle(ctx.group);
    const sent = await sendInteractiveCard({
      instanceId: ctx.instanceId,
      tenantId: ctx.tenantId,
      sock: ctx.sock,
      jid: ctx.group.groupJid,
      card,
      style,
      editKey: style === 'clean_card' ? session.anchorMessageKey : undefined,
      reuseChatAnchor: style === 'clean_card',
      quoted: session.anchorMessageKey && style === 'clean_card' ? undefined : ctx.msg,
      preferEditInPlace: style === 'clean_card',
    });
    if (sent?.key?.id) {
      session.anchorMessageKey = sent.key;
    }
  }

  private async deliverCardOrText(
    ctx: MenuExecContext,
    session: InteractiveMenuSession,
    cardOrText: InteractiveCardPayload | string
  ): Promise<void> {
    if (typeof cardOrText === 'string') {
      const res = await sendQueue.editOrSendText(ctx.instanceId, ctx.sock, ctx.group.groupJid, cardOrText, {
        editKey: session.anchorMessageKey,
        reuseChatAnchor: true,
        trackAsChatAnchor: true,
        quoted: session.anchorMessageKey ? undefined : ctx.msg,
        tenantId: ctx.tenantId,
      });
      if (res?.key?.id && (!session.anchorMessageKey?.id || !res.edited)) {
        session.anchorMessageKey = res.key;
      }
      return;
    }

    const style = this.getEffectiveStyle(ctx.group);
    const res = await sendInteractiveCard({
      instanceId: ctx.instanceId,
      tenantId: ctx.tenantId,
      sock: ctx.sock,
      jid: ctx.group.groupJid,
      card: cardOrText,
      style,
      editKey: session.anchorMessageKey,
      reuseChatAnchor: style === 'clean_card',
      quoted: session.anchorMessageKey ? undefined : ctx.msg,
      preferEditInPlace: style === 'clean_card',
    });
    if (res?.key?.id && (!session.anchorMessageKey?.id || !res.edited)) {
      session.anchorMessageKey = res.key;
    }
  }

  public async tryHandleReply(
    ctx: MenuExecContext,
    rawText: string,
    interactiveButtonId?: string | null
  ): Promise<boolean> {
    const key = this.sessionKey(ctx.tenantId, ctx.group.groupJid, ctx.senderJid);
    const allowOwnerFallback = Boolean(ctx.msg?.key?.fromMe || ctx.isOwner || ctx.isAdmin);
    let session = this.findMatchingSession(ctx.tenantId, ctx.group.groupJid, ctx.senderJid, allowOwnerFallback);

    // 1. Clique direto em botão nativo ou voto em Enquete Nativa `nwa:...` funciona mesmo se a sessão anterior expirou!
    const btnId = String(interactiveButtonId || '').trim();
    if (btnId.startsWith('nwa:')) {
      if (!session || Date.now() > session.expiresAt) {
        session = this.ensureSession(ctx, btnId.startsWith('nwa:a:') && (ctx.isAdmin || ctx.isOwner) ? 'ADMIN' : 'MEMBER');
      }
      session.expiresAt = Date.now() + SESSION_TTL_MS;
      session.pendingCapture = null;
      return await this.handleInteractiveButtonId(ctx, session, btnId);
    }

    if (!session) return false;
    if (Date.now() > session.expiresAt) {
      this.sessions.delete(key);
      return false;
    }

    const trimmed = String(rawText || '').trim();
    const clean = this.normalizeReplyToken(trimmed);

    // 2. Captura Guiada de 1 Passo (após clicar em "Perguntar à IA", "Buscar PDF" ou "Baixar Música/Vídeo")
    if (session.pendingCapture && trimmed.length >= 2 && !/^[!/\.#]/.test(trimmed)) {
      if (clean === '0' || clean === 'voltar' || clean === 'cancelar' || clean === 'sair') {
        session.pendingCapture = null;
        session.screen = 'ROOT';
        await this.deliverCardOrText(ctx, session, await this.buildScreenCard(ctx, session));
        return true;
      }
      const captureMode = session.pendingCapture;
      session.pendingCapture = null;
      session.expiresAt = Date.now() + SESSION_TTL_MS;

      if (captureMode === 'AI_ASK') {
        const aiRes = await fridayEngine
          .processConversation({
            tenantId: ctx.tenantId,
            instanceId: ctx.instanceId,
            group: ctx.group,
            groupJid: ctx.group.groupJid,
            senderJid: ctx.senderJid,
            senderName: ctx.senderName,
            messageText: trimmed,
            senderRole: ctx.isOwner ? 'OWNER' : ctx.isAdmin ? 'ADMIN' : 'MEMBER',
          })
          .catch(() => null);
        const answer = aiRes?.replyText || 'Não consegui consultar a IA agora. Tente novamente em instantes.';
        await sendQueue.sendHumanizedText(ctx.instanceId, ctx.sock, ctx.group.groupJid, answer, {
          quoted: ctx.msg,
          mentions: aiRes?.mentionedJids,
          simulateTyping: true,
          tenantId: ctx.tenantId,
        });
        return true;
      }

      if (captureMode === 'PDF_SEARCH') {
        await pdfFinderService.handleGroupPdfRequest({
          tenantId: ctx.tenantId,
          instanceId: ctx.instanceId,
          sock: ctx.sock,
          group: ctx.group,
          msg: ctx.msg,
          senderJid: ctx.senderJid,
          senderName: ctx.senderName,
          query: trimmed,
          isCommand: true,
        });
        return true;
      }

      if (captureMode === 'PLAY_MEDIA') {
        const preview = await mediaDownloadService.resolveTrackPreview(trimmed);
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
          .filter((l, i, arr) => !(l === '' && arr[i - 1] === ''))
          .join('\n');
        const sentPlay = await sendQueue.editOrSendText(ctx.instanceId, ctx.sock, ctx.group.groupJid, choiceText, {
          editKey: session.anchorMessageKey,
          quoted: session.anchorMessageKey ? undefined : ctx.msg,
          tenantId: ctx.tenantId,
        });
        if (sentPlay?.key?.id) {
          mediaDownloadService.setPlaySessionAnchorKey(
            ctx.tenantId,
            ctx.group.groupJid,
            ctx.senderJid,
            sentPlay.key
          );
        }
        return true;
      }
    }

    // 3. Suporte a texto exato do rótulo (para Enquete Nativa ou clique em botão legado por texto)
    const buttonByLabel = this.matchLabelToButtonId(trimmed, session);
    if (buttonByLabel) {
      session.expiresAt = Date.now() + SESSION_TTL_MS;
      return await this.handleInteractiveButtonId(ctx, session, buttonByLabel);
    }

    if (!/^(?:[0-9]|voltar|sair|fechar|menu|web|miniapp|link)$/.test(clean)) {
      return false;
    }

    // Remove a resposta curta de navegação ("1", "0", "voltar") quando possível para manter o grupo limpo
    if (ctx.msg?.key?.id && (ctx.group.botIsAdmin || ctx.msg?.key?.fromMe)) {
      await ctx.sock.sendMessage(ctx.group.groupJid, { delete: ctx.msg.key }).catch(() => {});
    }

    if (clean === 'sair' || clean === 'fechar') {
      this.sessions.delete(key);
      await this.deliverCardOrText(ctx, session, '✅ Menu interativo encerrado.');
      return true;
    }

    session.expiresAt = Date.now() + SESSION_TTL_MS;

    if (clean === 'web' || clean === 'miniapp' || clean === 'link') {
      const linkReply =
        session.view === 'ADMIN'
          ? this.buildAdminWebLinkMessage(ctx)
          : await this.handleMemberNumericChoice(ctx, { ...session, screen: 'ROOT' }, 7);
      if (!linkReply) return false;
      await this.deliverCardOrText(ctx, session, linkReply);
      return true;
    }

    if (clean === '0' || clean === 'voltar' || clean === 'menu') {
      session.screen = 'ROOT';
      session.pendingCapture = null;
      await this.deliverCardOrText(ctx, session, await this.buildScreenCard(ctx, session));
      return true;
    }

    const num = Number(clean);
    const out =
      session.view === 'ADMIN'
        ? await this.handleAdminNumericChoice(ctx, session, num)
        : await this.handleMemberNumericChoice(ctx, session, num);

    if (!out) return false;
    await this.deliverCardOrText(ctx, session, out);
    return true;
  }

  private matchLabelToButtonId(rawText: string, session: InteractiveMenuSession): string | null {
    const norm = this.normalizeReplyToken(rawText);
    const map: Record<string, string> = {
      'perguntar a ia': 'nwa:m:ai',
      'pdfs, estudos & musicas': 'nwa:m:library',
      'mais recursos': 'nwa:m:more',
      'buscar pdf': 'nwa:m:pdf',
      'estudo do grupo': 'nwa:m:study',
      'baixar musica/video': 'nwa:m:play',
      'meu perfil & gold': 'nwa:m:profile',
      'figurinhas & jogos': 'nwa:m:fun',
      'regras & reportar': 'nwa:m:rules',
      'controle do grupo': 'nwa:a:ctrl',
      'ia, estudos & pdfs': 'nwa:a:ai_lib',
      'blindagem & painel web': 'nwa:a:shield_web',
      'fechar/abrir grupo': 'nwa:a:toggle_lock',
      'ligar/desligar ia': 'nwa:a:toggle_ai',
      'pausar/religar bot': 'nwa:a:toggle_bot',
      'publicar estudo agora': 'nwa:a:publish_study',
      'buscar pdf no acervo': 'nwa:a:pdf',
      'testar ia ao vivo': 'nwa:a:test_ai',
      'alternar blindagem': 'nwa:a:shield',
      'emergencia / panico': 'nwa:a:emergency',
      'abrir mini-app web': 'nwa:a:web',
      'voltar ao inicio': 'nwa:root',
    };
    const hit = map[norm];
    if (!hit) return null;
    if (hit.startsWith('nwa:a:') && !session.isAdmin && !session.isOwner) return null;
    return hit;
  }

  private async handleInteractiveButtonId(
    ctx: MenuExecContext,
    session: InteractiveMenuSession,
    btnId: string
  ): Promise<boolean> {
    const g = ctx.group;

    if (btnId === 'nwa:root') {
      session.screen = 'ROOT';
      session.pendingCapture = null;
      await this.deliverCardOrText(ctx, session, await this.buildScreenCard(ctx, session));
      return true;
    }

    // === BOTÕES DO MEMBRO ===
    if (btnId === 'nwa:m:ai') {
      session.view = 'MEMBER';
      session.pendingCapture = 'AI_ASK';
      await this.deliverCardOrText(ctx, session, {
        headerTitle: `🤖 Assistente IA — ${g.name}`,
        body: [
          `Estou pronto para responder sua dúvida agora mesmo!`,
          ``,
          `✍️ *Envie sua pergunta na próxima mensagem* (sem precisar digitar nenhum comando) que eu respondo com a IA do grupo.`,
          ``,
          `📌 Atalhos extras: \`!resumo\` (resumo do chat) ou mencione o bot na conversa.`,
        ].join('\n'),
        footer: 'Aguardando sua pergunta (60s) · ou toque em Voltar',
        buttons: [{ id: 'nwa:root', label: 'Voltar ao Início' }],
        fallbackText: [
          `🤖 *ASSISTENTE IA — ${g.name}*`,
          `✍️ *Escreva sua pergunta agora na próxima mensagem* que eu respondo direto com a IA!`,
          `📌 Atalhos: \`!resumo\` ou digite \`0\` para voltar.`,
        ].join('\n'),
      });
      return true;
    }

    if (btnId === 'nwa:m:library') {
      session.view = 'MEMBER';
      session.screen = 'MEMBER_LIBRARY';
      await this.deliverCardOrText(ctx, session, await this.buildScreenCard(ctx, session));
      return true;
    }

    if (btnId === 'nwa:m:more') {
      session.view = 'MEMBER';
      session.screen = 'MEMBER_MORE';
      await this.deliverCardOrText(ctx, session, await this.buildScreenCard(ctx, session));
      return true;
    }

    if (btnId === 'nwa:m:pdf' || btnId === 'nwa:a:pdf') {
      session.pendingCapture = 'PDF_SEARCH';
      await this.deliverCardOrText(ctx, session, {
        headerTitle: `📄 Buscador de PDFs — ${g.name}`,
        body: [
          `Pesquiso primeiro nos *acervos do Google Drive do grupo* (incluindo subpastas e atalhos) e, se não encontrar, busco na internet aberta e envio o arquivo PDF pronto!`,
          ``,
          `✍️ *Digite agora o nome do livro ou tema do PDF* que você procura:`,
        ].join('\n'),
        footer: 'Ex: "O Caibalion" ou "Tarot de Marselha" · 0 para voltar',
        buttons: [{ id: 'nwa:root', label: 'Voltar ao Início' }],
        fallbackText: [
          `📄 *BUSCADOR DE PDFs — ${g.name}*`,
          `✍️ *Digite agora o nome do livro ou assunto* que eu busco no acervo Google Drive e na internet!`,
          `_(Ou digite \`0\` para voltar)_`,
        ].join('\n'),
      });
      return true;
    }

    if (btnId === 'nwa:m:study') {
      const activeStudy = await communityEngagementRepository.findActiveStudy(ctx.tenantId, g.groupJid).catch(() => null);
      if (activeStudy) {
        let qs: string[] = [];
        try {
          qs = JSON.parse(activeStudy.questions_json || '[]');
        } catch {}
        await this.deliverCardOrText(ctx, session, {
          headerTitle: `📚 Estudo Ativo — ${g.name}`,
          body: [
            `*${activeStudy.title}*`,
            `Tema: _${activeStudy.theme}_`,
            '',
            qs.length ? `*Perguntas do Debate:*\n${qs.map((q, i) => `${i + 1}. ${q}`).join('\n')}` : '',
            '',
            `💬 _Basta responder sobre o tema no chat que eu analiso sua visão e ainda libero bônus de Gold/XP!_`,
          ]
            .filter(Boolean)
            .join('\n'),
          footer: 'Participe respondendo no grupo!',
          buttons: [{ id: 'nwa:root', label: 'Voltar ao Início' }],
          fallbackText: `📚 *ESTUDO ATIVO — ${activeStudy.title}*\n${qs.map((q, i) => `${i + 1}. ${q}`).join('\n')}\n\n_Comente no grupo para participar ou digite \`0\` para voltar._`,
        });
      } else {
        await this.deliverCardOrText(ctx, session, {
          headerTitle: `📚 Estudos & Debates — ${g.name}`,
          body: `Nenhum estudo aberto neste momento.\n\nAdmins podem iniciar um novo debate a qualquer hora usando \`!estudo novo [tema]\` ou pelo botão de Estudos.`,
          footer: 'Acompanhe o próximo debate do grupo',
          buttons: [{ id: 'nwa:root', label: 'Voltar ao Início' }],
          fallbackText: `📚 Nenhum estudo ativo no momento. Admins podem abrir com \`!estudo novo [tema]\`.\n\n_Digite \`0\` para voltar._`,
        });
      }
      return true;
    }

    if (btnId === 'nwa:m:play') {
      session.pendingCapture = 'PLAY_MEDIA';
      await this.deliverCardOrText(ctx, session, {
        headerTitle: `🎵 Baixar Música ou Vídeo`,
        body: `✍️ *Digite o nome da música/artista ou cole o link do YouTube* na próxima mensagem.\n\nEm seguida você escolhe se quer receber em *Áudio (MP3)* ou *Vídeo (MP4)*!`,
        footer: 'Ex: "Nirvana Smells Like Teen Spirit" · 0 para voltar',
        buttons: [{ id: 'nwa:root', label: 'Voltar ao Início' }],
        fallbackText: `🎵 *BAIXAR MÚSICA / VÍDEO*\n✍️ *Digite agora o nome da música ou link do YouTube* (ou \`0\` para voltar).`,
      });
      return true;
    }

    if (btnId === 'nwa:m:profile') {
      const profileText = await this.buildMemberProfileText(ctx);
      await this.deliverCardOrText(ctx, session, profileText);
      return true;
    }

    if (btnId === 'nwa:m:fun') {
      session.view = 'MEMBER';
      session.screen = 'MEMBER_STICKERS';
      await this.deliverCardOrText(ctx, session, await this.buildScreenCard(ctx, session));
      return true;
    }

    if (btnId === 'nwa:m:rules') {
      const rulesText = this.buildRulesText(ctx);
      await this.deliverCardOrText(ctx, session, rulesText);
      return true;
    }

    // === BOTÕES DO ADMIN ===
    if (btnId.startsWith('nwa:a:') && !ctx.isAdmin && !ctx.isOwner) {
      await this.deliverCardOrText(ctx, session, '⚠️ Essa opção é exclusiva para Administradores do grupo.');
      return true;
    }

    if (btnId === 'nwa:a:ctrl') {
      session.view = 'ADMIN';
      session.screen = 'ADMIN_QUICK_CTRL';
      await this.deliverCardOrText(ctx, session, await this.buildScreenCard(ctx, session));
      return true;
    }

    if (btnId === 'nwa:a:ai_lib') {
      session.view = 'ADMIN';
      session.screen = 'ADMIN_AI_LIBRARY';
      await this.deliverCardOrText(ctx, session, await this.buildScreenCard(ctx, session));
      return true;
    }

    if (btnId === 'nwa:a:shield_web') {
      session.view = 'ADMIN';
      session.screen = 'ADMIN_SHIELD_WEB';
      await this.deliverCardOrText(ctx, session, await this.buildScreenCard(ctx, session));
      return true;
    }

    if (btnId === 'nwa:a:toggle_lock') {
      if (!g.botIsAdmin) {
        await this.deliverCardOrText(ctx, session, '⚠️ O bot precisa ser administrador do grupo para abrir ou fechar o chat.');
        return true;
      }
      const meta = await ctx.sock.groupMetadata?.(g.groupJid).catch(() => null);
      const isCurrentlyClosed = Boolean(meta?.announce);
      await ctx.sock.groupSettingUpdate(g.groupJid, isCurrentlyClosed ? 'not_announcement' : 'announcement');
      await this.deliverCardOrText(
        ctx,
        session,
        isCurrentlyClosed
          ? '🔓 Grupo *aberto* para mensagens de todos os membros!\n\n_Digite `0` para voltar._'
          : '🔒 Grupo *fechado* somente para administradores!\n\n_Digite `0` para voltar._'
      );
      return true;
    }

    if (btnId === 'nwa:a:toggle_ai') {
      g.config.aiEnabled = !g.config.aiEnabled;
      await groupsRepository.updateGroupConfigByJid(ctx.tenantId, g.groupJid, JSON.stringify(g.config));
      await this.deliverCardOrText(
        ctx,
        session,
        `🤖 Inteligência Artificial neste grupo agora está *${g.config.aiEnabled ? 'ATIVADA' : 'DESATIVADA'}*.\n\n_Digite \`0\` para voltar._`
      );
      return true;
    }

    if (btnId === 'nwa:a:toggle_bot') {
      g.config.botEnabled = !g.config.botEnabled;
      await groupsRepository.updateGroupConfigByJid(ctx.tenantId, g.groupJid, JSON.stringify(g.config));
      await this.deliverCardOrText(
        ctx,
        session,
        g.config.botEnabled
          ? '▶️ Bot *REATIVADO* neste grupo!'
          : '⏸️ Bot *PAUSADO* neste grupo! Envie `!bot on` para religar quando quiser.'
      );
      return true;
    }

    if (btnId === 'nwa:a:publish_study') {
      const statusMsg = await sendQueue.editOrSendText(
        ctx.instanceId,
        ctx.sock,
        g.groupJid,
        '📚 Preparando e publicando um novo Estudo Interativo para o grupo... aguarde!',
        { editKey: session.anchorMessageKey, tenantId: ctx.tenantId }
      );
      await studyDebateService.publishStudyForGroup({
        tenantId: ctx.tenantId,
        instanceId: ctx.instanceId,
        sock: ctx.sock,
        group: g,
        actorName: ctx.senderName,
        editMessageKey: statusMsg?.key,
      });
      return true;
    }

    if (btnId === 'nwa:a:test_ai') {
      const t0 = Date.now();
      const res = await fridayEngine.processConversation({
        tenantId: ctx.tenantId,
        instanceId: ctx.instanceId,
        group: g,
        groupJid: g.groupJid,
        senderJid: ctx.senderJid,
        senderName: ctx.senderName,
        messageText: 'Faça uma breve apresentação em 1 frase confirmando que a IA está online neste grupo.',
        senderRole: ctx.isOwner ? 'OWNER' : 'ADMIN',
      });
      const ms = res.latencyMs || Math.max(1, Date.now() - t0);
      await this.deliverCardOrText(
        ctx,
        session,
        res.replyText
          ? `${res.replyText}\n\n_✅ IA Online (${res.providerUsed || 'ia'}/${res.modelUsed || 'auto'} · ${ms}ms)_`
          : `⚠️ A IA não retornou resposta (${ms}ms). Execute o Raio-X no painel em 03 · Inteligência Artificial.`
      );
      return true;
    }

    if (btnId === 'nwa:a:shield') {
      session.view = 'ADMIN';
      session.screen = 'ADMIN_SHIELD';
      await this.deliverCardOrText(ctx, session, await this.buildScreenCard(ctx, session));
      return true;
    }

    if (btnId === 'nwa:a:emergency') {
      session.view = 'ADMIN';
      session.screen = 'ADMIN_EMERGENCY';
      await this.deliverCardOrText(ctx, session, await this.buildScreenCard(ctx, session));
      return true;
    }

    if (btnId === 'nwa:a:web') {
      await this.deliverCardOrText(ctx, session, this.buildAdminWebLinkMessage({ ...ctx, isOwner: session.isOwner }));
      return true;
    }

    if (btnId === 'nwa:a:as_member') {
      session.view = 'MEMBER';
      session.screen = 'ROOT';
      await this.deliverCardOrText(ctx, session, await this.buildScreenCard(ctx, session));
      return true;
    }

    return false;
  }

  private async buildMemberProfileText(ctx: MenuExecContext): Promise<string> {
    const g = ctx.group;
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
      '🪙 *Economia & Ranking:* `!eu`, `!saldo`, `!daily`, `!loja`, `!ranking`',
      '_Digite `0` para voltar ao menu._',
    ].join('\n');
  }

  private buildRulesText(ctx: MenuExecContext): string {
    const g = ctx.group;
    return [
      `📜 *REGRAS & SUPORTE — ${g.name}*`,
      g.description ? `\n${g.description.slice(0, 700)}\n` : '\n_(Sem descrição cadastrada ainda)_\n',
      `🚨 *Precisa denunciar spam ou ofensa?* Responda a mensagem suspeita com \`!reportar motivo\` para acionar a administração.`,
      '',
      '_Digite `0` para voltar ao menu._',
    ].join('\n');
  }

  private async buildScreenCard(ctx: MenuExecContext, session: InteractiveMenuSession): Promise<InteractiveCardPayload> {
    const g = ctx.group;
    const c = g.config;

    if (session.view === 'ADMIN') {
      if (session.screen === 'ROOT') {
        const [globalPaused, openReports] = await Promise.all([
          botSafetyGuardService.isGloballyPaused(ctx.tenantId),
          reportsRepository
            .listReports({ tenantId: ctx.tenantId, groupJid: g.groupJid, status: 'OPEN', limit: 20 })
            .catch(() => []),
        ]);
        const allowAdminWeb = c.miniApp?.allowAdminWebLink !== false;
        const subtitle = c.miniApp?.welcomeCardSubtitle?.trim();

        const buttons: InteractiveQuickButton[] = [
          { id: 'nwa:a:ctrl', label: 'Controle do Grupo' },
          { id: 'nwa:a:ai_lib', label: 'IA, Estudos & PDFs' },
          { id: 'nwa:a:shield_web', label: 'Blindagem & Painel Web' },
        ];

        const body = [
          `Status: ${c.botEnabled ? '🟢 Bot Ativo' : '🔴 Bot Pausado'} · IA: *${c.aiEnabled ? 'ON' : 'OFF'}* · Global: ${globalPaused ? '🚨 PÂNICO' : '✅ Normal'}`,
          `🛡️ Anti-Link: *${c.antiLinkMode}* · 🚨 Denúncias: *${openReports.length}*`,
          subtitle ? `\n💡 ${subtitle}` : '',
          `\n💡 Toque em um botão abaixo para gerenciar *${g.name}* em 1 clique.`,
        ]
          .filter(Boolean)
          .join('\n');

        const fallbackText = [
          `🎛️ *MINI-APP DO ADMINISTRADOR — ${g.name}*`,
          `Status: ${c.botEnabled ? '🟢 Bot Ativo' : '🔴 Bot Pausado'} | IA: *${c.aiEnabled ? 'ON' : 'OFF'}* | Global: ${globalPaused ? '🚨 PÂNICO' : '✅ Normal'} | Denúncias: *${openReports.length}*`,
          '',
          '*Escolha uma opção respondendo o número:*',
          '1️⃣ ⚡ Controle do Grupo (Abrir/Fechar, Pausar Bot, Ligar IA, Noturno)',
          '2️⃣ 🤖 IA, Estudos & PDFs (Publicar Estudo, Buscar PDF, Testar IA)',
          '3️⃣ 🛡️ Blindagem & Segurança (Anti-Link, Flood, Captcha, Anti-Scam)',
          '4️⃣ 👥 Membros, Pendentes & Denúncias',
          '5️⃣ 📊 Diagnóstico & Identidade do Grupo',
          '6️⃣ 🚨 Emergência / Kill Switch (Local ou Geral)',
          allowAdminWeb ? '7️⃣ 📱 Abrir Mini-App Web Mobile (Botões em 1 Toque)' : '',
          '8️⃣ 👤 Ver Menu de Membro Comum',
          '',
          '_Responda o número (ex: 1) ou `sair` para fechar._',
        ]
          .filter(Boolean)
          .join('\n');

        return {
          headerTitle: `🎛️ Painel Admin — ${g.name}`,
          body,
          footer: 'Ou responda 1..8 · 7 abre Mini-App Web · sair fecha',
          buttons,
          fallbackText,
        };
      }

      if (session.screen === 'ADMIN_QUICK_CTRL') {
        const buttons: InteractiveQuickButton[] = [
          { id: 'nwa:a:toggle_lock', label: 'Fechar/Abrir Grupo' },
          { id: 'nwa:a:toggle_ai', label: 'Ligar/Desligar IA' },
          { id: 'nwa:a:toggle_bot', label: 'Pausar/Religar Bot' },
        ];
        return {
          headerTitle: `⚡ Controle Rápido — ${g.name}`,
          body: [
            `• Bot: *${c.botEnabled ? 'ATIVO' : 'PAUSADO'}* | IA: *${c.aiEnabled ? 'LIGADA' : 'DESLIGADA'}*`,
            `• Modo Noturno: *${c.nightModeEnabled ? `${c.nightCloseTime} → ${c.nightOpenTime}` : 'OFF'}*`,
            `\nToque na ação desejada abaixo:`,
          ].join('\n'),
          footer: 'Ou responda 1..5 · 0 para voltar',
          buttons,
          fallbackText: [
            `⚡ *CONTROLE RÁPIDO — ${g.name}*`,
            '',
            '1️⃣ 🔒 Fechar grupo (somente admins)',
            '2️⃣ 🔓 Abrir grupo (todos podem falar)',
            `3️⃣ ${c.botEnabled ? '⏸️ Pausar Bot neste grupo' : '▶️ Reativar Bot neste grupo'}`,
            `4️⃣ 🤖 ${c.aiEnabled ? 'Desligar IA' : 'Ligar IA'} neste grupo`,
            `5️⃣ 🌙 ${c.nightModeEnabled ? 'Desligar Modo Noturno' : 'Ligar Modo Noturno'} (${c.nightCloseTime} → ${c.nightOpenTime})`,
            '0️⃣ ↩️ Voltar ao menu inicial',
          ].join('\n'),
        };
      }

      if (session.screen === 'ADMIN_AI_LIBRARY') {
        const buttons: InteractiveQuickButton[] = [
          { id: 'nwa:a:publish_study', label: 'Publicar Estudo Agora' },
          { id: 'nwa:a:pdf', label: 'Buscar PDF no Acervo' },
          { id: 'nwa:a:test_ai', label: 'Testar IA ao Vivo' },
        ];
        return {
          headerTitle: `🤖 IA, Estudos & PDFs — ${g.name}`,
          body: [
            `• IA no Grupo: *${c.aiEnabled ? 'ATIVA' : 'OFF'}*`,
            `• Estudos Interativos: *${c.studies?.enabled ? 'AGENDADO' : 'MANUAL'}*`,
            `• Buscador de PDFs (Google Drive + Web): *${c.pdfAssistant?.enabled !== false ? 'ATIVO' : 'OFF'}*`,
          ].join('\n'),
          footer: 'Toque no botão ou responda 1, 2, 3 · 0 voltar',
          buttons,
          fallbackText: [
            `🤖 *IA, ESTUDOS & PDFs — ${g.name}*`,
            '',
            '1️⃣ 📚 Publicar novo Estudo Interativo agora',
            '2️⃣ 📄 Buscar e enviar PDF (Acervo Drive + Internet)',
            '3️⃣ ⚡ Testar resposta da IA ao vivo',
            '0️⃣ ↩️ Voltar ao menu inicial',
          ].join('\n'),
        };
      }

      if (session.screen === 'ADMIN_SHIELD_WEB') {
        const allowAdminWeb = c.miniApp?.allowAdminWebLink !== false;
        const buttons: InteractiveQuickButton[] = [
          { id: 'nwa:a:shield', label: 'Alternar Blindagem' },
          { id: 'nwa:a:emergency', label: 'Emergência / Pânico' },
          allowAdminWeb
            ? { id: 'nwa:a:web', label: 'Abrir Mini-App Web' }
            : { id: 'nwa:a:as_member', label: 'Ver Menu Membro' },
        ];
        return {
          headerTitle: `🛡️ Blindagem & Painel — ${g.name}`,
          body: [
            `• Anti-Link: *${c.antiLinkMode}* · Anti-Flood: *${c.antiFloodEnabled ? 'ON' : 'OFF'}*`,
            `• Captcha: *${c.entryCaptcha?.enabled ? 'ON' : 'OFF'}* · Anti-Scam: *${c.antiScam?.enabled ? 'ON' : 'OFF'}*`,
          ].join('\n'),
          footer: 'Toque em um botão ou responda 1, 2, 3 · 0 voltar',
          buttons,
          fallbackText: [
            `🛡️ *BLINDAGEM & PAINEL — ${g.name}*`,
            '',
            '1️⃣ 🛡️ Alternar proteções (Anti-Link, Flood, Captcha, Anti-Scam)',
            '2️⃣ 🚨 Central de Emergência / Kill Switch',
            allowAdminWeb ? '3️⃣ 📱 Abrir Mini-App Web Mobile' : '3️⃣ 👤 Ver Menu de Membro',
            '0️⃣ ↩️ Voltar ao menu inicial',
          ].join('\n'),
        };
      }

      if (session.screen === 'ADMIN_SHIELD') {
        return {
          headerTitle: `🛡️ Blindagem — ${g.name}`,
          body: `• Anti-Link: *${c.antiLinkMode}* | Anti-Flood: *${c.antiFloodEnabled ? 'ON' : 'OFF'}*\n• Captcha: *${c.entryCaptcha?.enabled ? 'ON' : 'OFF'}* | Anti-Scam: *${c.antiScam?.enabled ? 'ON' : 'OFF'}*`,
          footer: 'Responda 1..4 ou 0 para voltar',
          buttons: [{ id: 'nwa:root', label: 'Voltar ao Início' }],
          fallbackText: [
            `🛡️ *BLINDAGEM & SEGURANÇA — ${g.name}*`,
            `• Anti-Link: *${c.antiLinkMode}* | Anti-Flood: *${c.antiFloodEnabled ? 'ON' : 'OFF'}*`,
            `• Captcha Entrada: *${c.entryCaptcha?.enabled ? 'ON' : 'OFF'}* | Anti-Scam: *${c.antiScam?.enabled ? 'ON' : 'OFF'}*`,
            '',
            '1️⃣ 🔗 Alternar Anti-Link (Grupos ↔ Bloquear Tudo ↔ Desligado)',
            `2️⃣ 🌊 ${c.antiFloodEnabled ? 'Desligar' : 'Ligar'} Anti-Flood`,
            `3️⃣ 🤖 ${c.entryCaptcha?.enabled ? 'Desligar' : 'Ligar'} Captcha Anti-Bot na Entrada`,
            `4️⃣ 🕵️ ${c.antiScam?.enabled ? 'Desligar' : 'Ligar'} Anti-Scam & Trust Score`,
            '0️⃣ ↩️ Voltar ao menu inicial',
          ].join('\n'),
        };
      }

      if (session.screen === 'ADMIN_MEMBERS') {
        const [pending, openReports] = await Promise.all([
          groupsRepository.listPendingMemberDeadlines(ctx.tenantId, g.groupJid, 10).catch(() => []),
          reportsRepository.listReports({ tenantId: ctx.tenantId, groupJid: g.groupJid, status: 'OPEN', limit: 5 }).catch(() => []),
        ]);
        const txt = [
          `👥 *MEMBROS & TRIAGEM — ${g.name}*`,
          `• Apresentações pendentes: *${pending.length}* | Denúncias abertas: *${openReports.length}*`,
          '',
          '1️⃣ 📋 Listar apresentações pendentes',
          '2️⃣ 🚨 Listar denúncias abertas (REP-XXXX)',
          '3️⃣ 👻 Ver comando de Membros Fantasmas (`!inativos`)',
          '0️⃣ ↩️ Voltar ao menu inicial',
        ].join('\n');
        return {
          headerTitle: `👥 Membros & Triagem — ${g.name}`,
          body: txt,
          footer: 'Responda 1..3 · 0 voltar',
          buttons: [{ id: 'nwa:root', label: 'Voltar ao Início' }],
          fallbackText: txt,
        };
      }

      if (session.screen === 'ADMIN_EMERGENCY') {
        const globalPaused = await botSafetyGuardService.isGloballyPaused(ctx.tenantId);
        const txt = [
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
        return {
          headerTitle: `🚨 Emergência — ${g.name}`,
          body: txt,
          footer: 'Responda 1..3 · 0 voltar',
          buttons: [
            { id: 'nwa:a:toggle_bot', label: 'Pausar/Religar Bot' },
            { id: 'nwa:root', label: 'Voltar ao Início' },
          ],
          fallbackText: txt,
        };
      }
    }

    // === VISÃO MEMBRO COMUM (ESTILO DEFESA CIVIL ALERTAS — 3 BOTÕES "↩") ===
    if (session.screen === 'ROOT') {
      const activeStudy = await communityEngagementRepository.findActiveStudy(ctx.tenantId, g.groupJid).catch(() => null);
      const allowMemberWeb = Boolean(c.miniApp?.allowMemberWebLink);
      const customSub = c.miniApp?.welcomeCardSubtitle?.trim();

      const buttons: InteractiveQuickButton[] = [
        { id: 'nwa:m:ai', label: 'Perguntar à IA' },
        { id: 'nwa:m:library', label: 'PDFs, Estudos & Músicas' },
        { id: 'nwa:m:more', label: 'Mais Recursos' },
      ];

      const body = [
        `Olá, *${ctx.senderName}*! Sou o assistente inteligente de *${g.name}*.`,
        customSub ? `\n📌 ${customSub}` : '',
        activeStudy ? `\n📚 *Estudo aberto agora:* _${activeStudy.title}_` : '',
        `\n💡 Toque em um dos botões abaixo para conversar com a IA, baixar PDFs/músicas ou acessar jogos e figurinhas.`,
      ]
        .filter(Boolean)
        .join('\n');

      const fallbackText = [
        `✨ *MINI-APP DO MEMBRO — ${g.name}*`,
        `Olá, *${ctx.senderName}*! Escolha o que deseja fazer:`,
        '',
        '1️⃣ 🤖 Perguntar à IA & Resumo do Grupo (`!perguntar`, `!resumo`)',
        '2️⃣ 📚 PDFs, Estudos & Músicas (`!pdf`, `!estudo`, `!play`)',
        '3️⃣ 🎨 Estúdio de Figurinhas (8 Modelos) & Mídias',
        '4️⃣ 🎮 Jogos de Chat & 216 Jogos Arcade',
        '5️⃣ 👤 Meu Perfil, Nível XP, Gold & Rankings',
        '6️⃣ 📜 Regras do Grupo & Denunciar Problema (`!reportar`)',
        allowMemberWeb ? '7️⃣ 🌐 Abrir Mini-App Web do Membro' : '',
        session.isAdmin || session.isOwner ? '9️⃣ 🎛️ Voltar para o Mini-App do Administrador' : '',
        '',
        '_Responda apenas com o número (ex: 1) ou `sair` para encerrar._',
      ]
        .filter(Boolean)
        .join('\n');

      return {
        headerTitle: `✨ Central Interativa — ${g.name}`,
        body,
        footer: 'Toque no botão abaixo ou digite 1..6 · sair fecha',
        buttons,
        fallbackText,
      };
    }

    if (session.screen === 'MEMBER_LIBRARY') {
      const buttons: InteractiveQuickButton[] = [
        { id: 'nwa:m:pdf', label: 'Buscar PDF' },
        { id: 'nwa:m:study', label: 'Estudo do Grupo' },
        { id: 'nwa:m:play', label: 'Baixar Música/Vídeo' },
      ];
      return {
        headerTitle: `📚 PDFs, Estudos & Músicas`,
        body: [
          `📄 *PDFs:* busca no acervo Google Drive do grupo e na internet aberta.`,
          `📚 *Estudos:* participe do debate ativo e ganhe Gold/XP.`,
          `🎵 *Músicas/Vídeos:* baixe do YouTube em MP3 ou MP4.`,
        ].join('\n'),
        footer: 'Escolha abaixo ou digite 1, 2, 3 · 0 voltar',
        buttons,
        fallbackText: [
          `📚 *PDFs, ESTUDOS & MÚSICAS — ${g.name}*`,
          '',
          '1️⃣ 📄 Buscar e baixar um PDF (`!pdf tema`)',
          '2️⃣ 📚 Ver Estudo & Debate ativo do grupo (`!estudo`)',
          '3️⃣ 🎵 Baixar Música MP3 ou Vídeo MP4 (`!play nome`)',
          '0️⃣ ↩️ Voltar ao menu inicial',
        ].join('\n'),
      };
    }

    if (session.screen === 'MEMBER_MORE') {
      const buttons: InteractiveQuickButton[] = [
        { id: 'nwa:m:profile', label: 'Meu Perfil & Gold' },
        { id: 'nwa:m:fun', label: 'Figurinhas & Jogos' },
        { id: 'nwa:m:rules', label: 'Regras & Reportar' },
      ];
      return {
        headerTitle: `✨ Mais Recursos — ${g.name}`,
        body: `Veja seu perfil/XP/Gold, crie figurinhas personalizadas, jogue no chat ou consulte as regras do grupo.`,
        footer: 'Escolha abaixo ou digite 1, 2, 3 · 0 voltar',
        buttons,
        fallbackText: [
          `✨ *MAIS RECURSOS — ${g.name}*`,
          '',
          '1️⃣ 👤 Meu Perfil, XP, Trust Score & Economia Gold',
          '2️⃣ 🎨 Figurinhas (8 Modelos) & 216 Jogos',
          '3️⃣ 📜 Regras do Grupo & Denunciar (`!reportar`)',
          '0️⃣ ↩️ Voltar ao menu inicial',
        ].join('\n'),
      };
    }

    if (session.screen === 'MEMBER_STICKERS') {
      const list = STICKER_MODEL_CATALOG.map((m) => `• \`!s ${m.aliases[0]}\` — *${m.label}* _(${m.shortTag})_`).join('\n');
      const txt = [
        `🎨 *FIGURINHAS & JOGOS — ${g.name}*`,
        `Responda qualquer foto com um estilo:`,
        '',
        list,
        '',
        `🎮 *Jogos rápidos:* \`!velha @amigo\`, \`!damas @amigo\`, \`!akinator\`, \`!forca\`, \`!jogos\``,
        '',
        '0️⃣ ↩️ Voltar ao menu inicial',
      ].join('\n');
      return {
        headerTitle: `🎨 Figurinhas & Jogos`,
        body: txt,
        footer: '0 para voltar ao menu',
        buttons: [{ id: 'nwa:root', label: 'Voltar ao Início' }],
        fallbackText: txt,
      };
    }

    if (session.screen === 'MEMBER_GAMES') {
      const txt = [
        `🎮 *JOGOS & DIVERSÃO — ${g.name}*`,
        `• \`!velha @amigo\` — Jogo da Velha em turnos (ou vs Bot)`,
        `• \`!damas @amigo\` — Damas 8×8 completas`,
        `• \`!akinator\` — Adivinhador de personagens`,
        `• \`!jogos\` — Catálogo com 216 jogos HTML5 Arcade`,
        `• \`!forca\` / \`!quiz\` / \`!caixa\` — Desafios rápidos no chat`,
        '',
        '0️⃣ ↩️ Voltar ao menu inicial',
      ].join('\n');
      return {
        headerTitle: `🎮 Jogos & Diversão`,
        body: txt,
        footer: '0 para voltar',
        buttons: [{ id: 'nwa:root', label: 'Voltar ao Início' }],
        fallbackText: txt,
      };
    }

    return {
      headerTitle: `Menu — ${g.name}`,
      body: 'Digite `0` para voltar ao menu principal.',
      buttons: [{ id: 'nwa:root', label: 'Voltar ao Início' }],
      fallbackText: '0️⃣ Digite `0` para voltar ao menu.',
    };
  }

  private async handleAdminNumericChoice(
    ctx: MenuExecContext,
    session: InteractiveMenuSession,
    num: number
  ): Promise<InteractiveCardPayload | string | null> {
    const g = ctx.group;

    if (session.screen === 'ROOT') {
      if (num === 1) {
        session.screen = 'ADMIN_QUICK_CTRL';
        return await this.buildScreenCard(ctx, session);
      }
      if (num === 2) {
        session.screen = 'ADMIN_AI_LIBRARY';
        return await this.buildScreenCard(ctx, session);
      }
      if (num === 3) {
        session.screen = 'ADMIN_SHIELD';
        return await this.buildScreenCard(ctx, session);
      }
      if (num === 4) {
        session.screen = 'ADMIN_MEMBERS';
        return await this.buildScreenCard(ctx, session);
      }
      if (num === 5) {
        const c = g.config;
        return [
          `📊 *DIAGNÓSTICO RÁPIDO — ${g.name}*`,
          `• Bot Admin: *${g.botIsAdmin ? 'SIM' : 'NÃO'}* | Categoria: *${g.groupCategory || 'admin_managed'}*`,
          `• Participantes: *${g.participantsCount}*`,
          `• IA: *${c.aiEnabled ? 'ON' : 'OFF'}* | Anti-Link: *${c.antiLinkMode}* | Noturno: *${c.nightModeEnabled ? `${c.nightCloseTime}→${c.nightOpenTime}` : 'OFF'}*`,
          `• Captcha: *${c.entryCaptcha?.enabled ? 'ON' : 'OFF'}* | Anti-Scam: *${c.antiScam?.enabled ? 'ON' : 'OFF'}*`,
          `• Menu estilo: *${this.getEffectiveStyle(g)}*`,
          '',
          '_Digite `0` para voltar._',
        ].join('\n');
      }
      if (num === 6) {
        session.screen = 'ADMIN_EMERGENCY';
        return await this.buildScreenCard(ctx, session);
      }
      if (num === 7 && g.config.miniApp?.allowAdminWebLink !== false) {
        return this.buildAdminWebLinkMessage({ ...ctx, isOwner: session.isOwner });
      }
      if (num === 8) {
        session.view = 'MEMBER';
        session.screen = 'ROOT';
        return await this.buildScreenCard(ctx, session);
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

    if (session.screen === 'ADMIN_AI_LIBRARY') {
      if (num === 1) {
        await this.handleInteractiveButtonId(ctx, session, 'nwa:a:publish_study');
        return null;
      }
      if (num === 2) {
        await this.handleInteractiveButtonId(ctx, session, 'nwa:a:pdf');
        return null;
      }
      if (num === 3) {
        await this.handleInteractiveButtonId(ctx, session, 'nwa:a:test_ai');
        return null;
      }
      return null;
    }

    if (session.screen === 'ADMIN_SHIELD_WEB') {
      if (num === 1) {
        session.screen = 'ADMIN_SHIELD';
        return await this.buildScreenCard(ctx, session);
      }
      if (num === 2) {
        session.screen = 'ADMIN_EMERGENCY';
        return await this.buildScreenCard(ctx, session);
      }
      if (num === 3) {
        return g.config.miniApp?.allowAdminWebLink !== false
          ? this.buildAdminWebLinkMessage({ ...ctx, isOwner: session.isOwner })
          : ((session.view = 'MEMBER'), (session.screen = 'ROOT'), await this.buildScreenCard(ctx, session));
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

  private async handleMemberNumericChoice(
    ctx: MenuExecContext,
    session: InteractiveMenuSession,
    num: number
  ): Promise<InteractiveCardPayload | string | null> {
    const g = ctx.group;

    if (session.screen === 'ROOT') {
      if (num === 1) {
        session.pendingCapture = 'AI_ASK';
        return [
          `🤖 *ASSISTENTE IA — ${g.name}*`,
          `✍️ *Envie agora sua pergunta* na próxima mensagem que eu respondo com a IA do grupo!`,
          `📌 Atalhos: \`!resumo\` (resumo do grupo) ou \`0\` para voltar.`,
        ].join('\n');
      }
      if (num === 2) {
        session.screen = 'MEMBER_LIBRARY';
        return await this.buildScreenCard(ctx, session);
      }
      if (num === 3) {
        session.screen = 'MEMBER_STICKERS';
        return await this.buildScreenCard(ctx, session);
      }
      if (num === 4) {
        session.screen = 'MEMBER_GAMES';
        return await this.buildScreenCard(ctx, session);
      }
      if (num === 5) {
        return await this.buildMemberProfileText(ctx);
      }
      if (num === 6) {
        return this.buildRulesText(ctx);
      }
      if (num === 7 && g.config.miniApp?.allowMemberWebLink !== false) {
        return this.buildMemberWebLinkMessage(ctx);
      }
      if (num === 9 && (session.isAdmin || session.isOwner)) {
        session.view = 'ADMIN';
        session.screen = 'ROOT';
        return await this.buildScreenCard(ctx, session);
      }
      return null;
    }

    if (session.screen === 'MEMBER_LIBRARY') {
      if (num === 1) {
        await this.handleInteractiveButtonId(ctx, session, 'nwa:m:pdf');
        return null;
      }
      if (num === 2) {
        await this.handleInteractiveButtonId(ctx, session, 'nwa:m:study');
        return null;
      }
      if (num === 3) {
        await this.handleInteractiveButtonId(ctx, session, 'nwa:m:play');
        return null;
      }
      return null;
    }

    if (session.screen === 'MEMBER_MORE') {
      if (num === 1) return await this.buildMemberProfileText(ctx);
      if (num === 2) {
        session.screen = 'MEMBER_STICKERS';
        return await this.buildScreenCard(ctx, session);
      }
      if (num === 3) return this.buildRulesText(ctx);
      return null;
    }

    return null;
  }
}

export const interactiveMenuService = new InteractiveMenuService();
