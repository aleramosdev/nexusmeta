import { logService } from '../audit/logService.js';
import { formatMentionTag, type GroupRecord, notifyCommunityStaff } from './groupHelper.js';
import { moderationEngine } from './moderationEngine.js';
import { sendQueue } from './sendQueue.js';

interface CaptchaChallenge {
  tenantId: string;
  instanceId: string;
  groupJid: string;
  groupName: string;
  memberJid: string;
  memberName: string;
  expectedAnswer: string;
  mode: 'math' | 'keyword';
  actionOnFail: 'kick' | 'warn_only' | 'notify_admins';
  expiresAt: number;
  timer: NodeJS.Timeout | null;
}

const KEYWORD_POOL = ['HUMANO', 'VERIFICADO', 'NEXUS', 'ATIVO', 'GRUPO', 'SEGURO'];

class EntryCaptchaService {
  private readonly challenges = new Map<string, CaptchaChallenge>();

  private keyFor(tenantId: string, groupJid: string, memberJid: string): string {
    return `${tenantId}:${groupJid}:${memberJid}`;
  }

  public hasPendingChallenge(tenantId: string, groupJid: string, memberJid: string): boolean {
    const ch = this.challenges.get(this.keyFor(tenantId, groupJid, memberJid));
    if (!ch) return false;
    if (Date.now() > ch.expiresAt) {
      this.clearChallenge(tenantId, groupJid, memberJid);
      return false;
    }
    return true;
  }

  public clearChallenge(tenantId: string, groupJid: string, memberJid: string): void {
    const k = this.keyFor(tenantId, groupJid, memberJid);
    const ch = this.challenges.get(k);
    if (ch?.timer) clearTimeout(ch.timer);
    this.challenges.delete(k);
  }

  public async issueChallenge(params: {
    tenantId: string;
    instanceId: string;
    sock: any;
    group: GroupRecord;
    globalAdminGroupJid?: string | null;
    memberJid: string;
    memberName: string;
  }): Promise<CaptchaChallenge | null> {
    const cfg = params.group.config.entryCaptcha;
    if (!cfg?.enabled) return null;

    const timeoutSec = Math.max(30, Math.min(900, Number(cfg.timeoutSeconds || 180)));
    const mode = cfg.mode === 'keyword' ? 'keyword' : 'math';
    let promptQuestion = '';
    let expectedAnswer = '';

    if (mode === 'keyword') {
      const word = KEYWORD_POOL[Math.floor(Math.random() * KEYWORD_POOL.length)];
      expectedAnswer = word.toLowerCase();
      promptQuestion = `digite a palavra *${word}*`;
    } else {
      const a = 2 + Math.floor(Math.random() * 8);
      const b = 1 + Math.floor(Math.random() * 8);
      expectedAnswer = String(a + b);
      promptQuestion = `responda apenas o resultado de *${a} + ${b}*`;
    }

    this.clearChallenge(params.tenantId, params.group.groupJid, params.memberJid);

    const k = this.keyFor(params.tenantId, params.group.groupJid, params.memberJid);
    const challenge: CaptchaChallenge = {
      tenantId: params.tenantId,
      instanceId: params.instanceId,
      groupJid: params.group.groupJid,
      groupName: params.group.name,
      memberJid: params.memberJid,
      memberName: params.memberName,
      expectedAnswer,
      mode,
      actionOnFail: cfg.actionOnFail || 'warn_only',
      expiresAt: Date.now() + timeoutSec * 1000,
      timer: null,
    };

    challenge.timer = setTimeout(() => {
      void this.handleTimeout(challenge, params.sock, params.group, params.globalAdminGroupJid || null);
    }, timeoutSec * 1000);
    if (typeof challenge.timer.unref === 'function') {
      challenge.timer.unref();
    }

    this.challenges.set(k, challenge);

    const mention = formatMentionTag(params.memberJid);
    const minsLabel = timeoutSec >= 60 ? `${Math.round(timeoutSec / 60)} min` : `${timeoutSec}s`;
    await sendQueue
      .sendHumanizedText(
        params.instanceId,
        params.sock,
        params.group.groupJid,
        `🛡️ *Verificação Anti-Bot — ${params.group.name}*\n\nOlá ${mention}! Para confirmar que você é humano, ${promptQuestion} em até *${minsLabel}*.`,
        { mentions: [params.memberJid], simulateTyping: false }
      )
      .catch(() => {});

    return challenge;
  }

  public async tryVerifyIncoming(params: {
    tenantId: string;
    instanceId: string;
    sock: any;
    group: GroupRecord;
    senderJid: string;
    msg: any;
    text: string;
  }): Promise<{ handled: boolean; passed: boolean }> {
    const k = this.keyFor(params.tenantId, params.group.groupJid, params.senderJid);
    const ch = this.challenges.get(k);
    if (!ch) return { handled: false, passed: false };

    if (Date.now() > ch.expiresAt) {
      this.clearChallenge(params.tenantId, params.group.groupJid, params.senderJid);
      return { handled: false, passed: false };
    }

    const clean = String(params.text || '')
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, '');
    if (!clean) return { handled: false, passed: false };

    if (clean === ch.expectedAnswer) {
      this.clearChallenge(params.tenantId, params.group.groupJid, params.senderJid);
      await params.sock
        ?.sendMessage?.(params.group.groupJid, { react: { text: '✅', key: params.msg.key } })
        .catch(() => {});
      await sendQueue
        .sendHumanizedText(
          params.instanceId,
          params.sock,
          params.group.groupJid,
          `✅ Verificação concluída, ${formatMentionTag(params.senderJid)}! Bem-vindo(a) ao *${params.group.name}*.`,
          { mentions: [params.senderJid], quoted: params.msg, simulateTyping: false }
        )
        .catch(() => {});

      await logService
        .record({
          tenantId: params.tenantId,
          instanceId: params.instanceId,
          category: 'security',
          severity: 'info',
          groupJid: params.group.groupJid,
          groupName: params.group.name,
          actorJid: params.senderJid,
          actorName: ch.memberName,
          title: `Captcha anti-bot aprovado para ${ch.memberName}`,
          actionTaken: 'entry_captcha_passed',
        })
        .catch(() => {});

      return { handled: true, passed: true };
    }

    return { handled: false, passed: false };
  }

  private async handleTimeout(
    ch: CaptchaChallenge,
    sock: any,
    group: GroupRecord,
    globalAdminGroupJid: string | null
  ): Promise<void> {
    const k = this.keyFor(ch.tenantId, ch.groupJid, ch.memberJid);
    if (!this.challenges.has(k)) return;
    this.clearChallenge(ch.tenantId, ch.groupJid, ch.memberJid);

    if (ch.actionOnFail === 'kick' && group.botIsAdmin) {
      await moderationEngine.kickMemberSafely(sock, ch.groupJid, ch.memberJid).catch(() => {});
      await sendQueue
        .sendHumanizedText(
          ch.instanceId,
          sock,
          ch.groupJid,
          `🛡️ *Verificação expirada:* ${formatMentionTag(ch.memberJid)} não concluiu o Captcha anti-bot a tempo e foi removido(a).`,
          { mentions: [ch.memberJid], simulateTyping: false }
        )
        .catch(() => {});
    } else if (ch.actionOnFail === 'notify_admins') {
      await notifyCommunityStaff({
        tenantId: ch.tenantId,
        instanceId: ch.instanceId,
        sock,
        group,
        globalAdminGroupJid,
        text: `🛡️ *Captcha Anti-Bot Expirado*\nGrupo: *${ch.groupName}*\nMembro: ${ch.memberName} (${formatMentionTag(ch.memberJid)}) não respondeu ao desafio no prazo.`,
      }).catch(() => {});
    } else {
      await sendQueue
        .sendHumanizedText(
          ch.instanceId,
          sock,
          ch.groupJid,
          `⚠️ ${formatMentionTag(ch.memberJid)}, o tempo do Captcha anti-bot encerrou. Caso seja um participante real, fale com um administrador.`,
          { mentions: [ch.memberJid], simulateTyping: false }
        )
        .catch(() => {});
    }

    await logService
      .record({
        tenantId: ch.tenantId,
        instanceId: ch.instanceId,
        category: 'security',
        severity: 'warn',
        groupJid: ch.groupJid,
        groupName: ch.groupName,
        targetJid: ch.memberJid,
        targetName: ch.memberName,
        title: `Captcha anti-bot expirado (${ch.actionOnFail}) para ${ch.memberName}`,
        actionTaken: `entry_captcha_expired_${ch.actionOnFail}`,
      })
      .catch(() => {});
  }
}

export const entryCaptchaService = new EntryCaptchaService();
