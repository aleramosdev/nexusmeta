import { automationRepository } from '../../repositories/automationRepository.js';
import { botSafetyGuardService } from './botSafetyGuardService.js';
import { economyService } from './economyService.js';
import { getEmojiGoldPool, getGoldConfigs, isValidGoldEmoji } from './goldConfigLoader.js';
import { type GroupRecord, mergeGroupConfig } from './groupHelper.js';
import { sendQueue } from './sendQueue.js';
import type { ResolveGroupSocketFn } from './groupScheduler.js';

function normalizeEmojiForCompare(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\uFE0F/g, '')
    .replace(/\u200D/g, '');
}

interface ActiveEmojiChallenge {
  emoji: string;
  baseReward: number;
  spawnedAt: number;
  expiresAt: number;
}

interface ComboState {
  streak: number;
  hitsTotal: number;
  lastHitAt: number;
}

class EmojiGoldService {
  private readonly activeChallenges = new Map<string, ActiveEmojiChallenge>();
  private readonly lastSpawnByGroup = new Map<string, number>();
  private readonly memberCombo = new Map<string, ComboState>();

  private challengeKey(tenantId: string, groupJid: string): string {
    return `${tenantId}:${groupJid}`;
  }

  public async spawnChallengeForGroup(params: {
    tenantId: string;
    instanceId: string;
    sock: any;
    group: GroupRecord;
  }): Promise<{ emoji: string; baseReward: number }> {
    const { tenantId, instanceId, sock, group } = params;
    if (await botSafetyGuardService.isGloballyPaused(tenantId)) {
      return { emoji: '🪙', baseReward: 0 };
    }
    const ecoCfg = group.config.economy;
    const rawGoldCfg = getGoldConfigs()?.emojiGold || {};
    const custom = ecoCfg.emojiGold || {};

    const pool = getEmojiGoldPool().filter((item) => isValidGoldEmoji(item));
    const picked = pool.length > 0 ? pool[Math.floor(Math.random() * pool.length)] : '🪙';
    const emoji = isValidGoldEmoji(picked) ? picked : '🪙';
    const baseReward = Number(custom.goldPerHit || rawGoldCfg?.settings?.goldPorAcerto || 100);
    const timeoutMinutes = Math.max(5, Number(rawGoldCfg?.settings?.timeoutMinutos || 60));

    const now = Date.now();
    const key = this.challengeKey(tenantId, group.groupJid);
    this.activeChallenges.set(key, {
      emoji,
      baseReward,
      spawnedAt: now,
      expiresAt: now + timeoutMinutes * 60_000,
    });
    this.lastSpawnByGroup.set(key, now);

    const nightCfg = rawGoldCfg?.modoNoturno;
    const hour = new Date().getHours();
    const isNightBonus =
      Boolean(nightCfg?.ativo) &&
      hour >= Number(nightCfg?.horarioInicio ?? 0) &&
      hour < Number(nightCfg?.horarioFim ?? 6);
    const nightTag = isNightBonus
      ? `\n🌙 *BÔNUS CORUJA ATIVO (${nightCfg?.multiplicadorGold || 3}x GOLD)!*`
      : '';

    await sendQueue.sendHumanizedText(
      instanceId,
      sock,
      group.groupJid,
      `🏆 *CHUVA DE EMOJI GOLD!*\n` +
        `Quem enviar primeiro exatamente: *${emoji}*\n` +
        `Prêmio base: *${baseReward} ${ecoCfg.currencyEmoji}*${nightTag}\n\n` +
        `⚡ Responda rápido no grupo para faturar e subir seu combo!`,
      { simulateTyping: false }
    );

    return { emoji, baseReward };
  }

  public async tickGroups(resolveSocket: ResolveGroupSocketFn): Promise<void> {
    const groups = await automationRepository.listAllActiveGroupsForScheduler().catch(() => []);
    const now = Date.now();
    const pausedCache = new Map<string, boolean>();

    for (const row of groups) {
      let isPaused = pausedCache.get(row.tenant_id);
      if (isPaused === undefined) {
        isPaused = await botSafetyGuardService.isGloballyPaused(row.tenant_id);
        pausedCache.set(row.tenant_id, isPaused);
      }
      if (isPaused) continue;

      let cfg: any;
      try {
        cfg = mergeGroupConfig(JSON.parse(row.config_json || '{}'));
      } catch {
        continue;
      }
      if (!cfg.botEnabled || !cfg.economy?.enabled || !cfg.economy?.modules?.emojiGold) continue;
      if (cfg.economy?.emojiGold?.enabled === false) continue;

      const key = this.challengeKey(row.tenant_id, row.group_jid);
      const active = this.activeChallenges.get(key);
      if (active && now < active.expiresAt) continue;

      const intervalMin = Math.max(15, Number(cfg.economy?.emojiGold?.intervalMinutes || 60));
      const lastSpawn = this.lastSpawnByGroup.get(key) || 0;
      if (now - lastSpawn < intervalMin * 60_000) continue;

      const conn = resolveSocket(row.tenant_id, row.group_jid, row.assigned_instance_id);
      if (!conn?.sock) continue;

      const record: GroupRecord = {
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
      await this.spawnChallengeForGroup({
        tenantId: row.tenant_id,
        instanceId: conn.instanceId,
        sock: conn.sock,
        group: record,
      }).catch(() => {});
    }
  }

  public async tryHandleIncomingMessage(params: {
    tenantId: string;
    instanceId: string;
    sock: any;
    group: GroupRecord;
    senderJid: string;
    senderName: string;
    text: string;
  }): Promise<boolean> {
    const { tenantId, instanceId, sock, group, senderJid, senderName, text } = params;
    const ecoCfg = group.config.economy;
    if (!ecoCfg.enabled || !ecoCfg.modules.emojiGold) return false;

    const key = this.challengeKey(tenantId, group.groupJid);
    const active = this.activeChallenges.get(key);
    if (!active) return false;

    if (Date.now() > active.expiresAt) {
      this.activeChallenges.delete(key);
      return false;
    }

    const cleanText = String(text || '').trim();
    if (
      !cleanText ||
      (cleanText !== active.emoji &&
        normalizeEmojiForCompare(cleanText) !== normalizeEmojiForCompare(active.emoji))
    ) {
      return false;
    }

    this.activeChallenges.delete(key);
    const rawGoldCfg = getGoldConfigs()?.emojiGold || {};
    const custom = ecoCfg.emojiGold || {};

    const mKey = `${key}:${senderJid}`;
    const prevCombo = this.memberCombo.get(mKey) || { streak: 0, hitsTotal: 0, lastHitAt: 0 };
    const streak = prevCombo.streak + 1;
    const hitsTotal = prevCombo.hitsTotal + 1;
    this.memberCombo.set(mKey, { streak, hitsTotal, lastHitAt: Date.now() });

    let multiplier = 1;
    const comboEnabled = custom.comboEnabled ?? rawGoldCfg?.combo?.ativo ?? true;
    if (comboEnabled && rawGoldCfg?.combo?.multiplicadores) {
      const thresholds = Object.keys(rawGoldCfg.combo.multiplicadores)
        .map(Number)
        .sort((a, b) => b - a);
      for (const th of thresholds) {
        if (streak >= th) {
          multiplier *= Number(rawGoldCfg.combo.multiplicadores[String(th)] || 1);
          break;
        }
      }
    }

    const nightCfg = rawGoldCfg?.modoNoturno;
    const hour = new Date().getHours();
    if (
      nightCfg?.ativo &&
      hour >= Number(nightCfg.horarioInicio ?? 0) &&
      hour < Number(nightCfg.horarioFim ?? 6)
    ) {
      multiplier *= Number(nightCfg.multiplicadorGold || 3);
    }

    const totalGold = Math.round(active.baseReward * multiplier);
    const res = await economyService.addWallet(
      tenantId,
      group.groupJid,
      senderJid,
      totalGold,
      'emoji_gold',
      `Acerto Emoji Gold ${active.emoji} (x${multiplier})`,
      ecoCfg
    );

    const mentionTag = `@${senderJid.split('@')[0].split(':')[0]}`;
    let achievementBonusLine = '';
    const achList = rawGoldCfg?.conquistas?.lista || {};
    for (const ach of Object.values(achList) as any[]) {
      if (Number(ach?.acertos) === hitsTotal && Number(ach?.gold) > 0) {
        await economyService.addWallet(
          tenantId,
          group.groupJid,
          senderJid,
          Number(ach.gold),
          'emoji_gold_achievement',
          `Conquista Emoji Gold: ${ach.nome}`,
          ecoCfg
        );
        achievementBonusLine = `\n🏅 *CONQUISTA DESBLOQUEADA:* ${ach.emoji || ''} *${ach.nome}* (+${ach.gold} ${ecoCfg.currencyEmoji})!`;
        break;
      }
    }

    await sendQueue.sendHumanizedText(
      instanceId,
      sock,
      group.groupJid,
      `⚡ *EMOJI GOLD CAPTURADO!* ${active.emoji}\n` +
        `Parabéns ${mentionTag} (*${senderName}*), você ganhou *+${totalGold} ${ecoCfg.currencyEmoji}*` +
        `${multiplier > 1 ? ` (Combo ${streak}x → Multiplicador *${multiplier}x*)` : ''}!` +
        `${achievementBonusLine}\n💰 Carteira atual: *${res.newWallet}*`,
      { mentions: [senderJid], simulateTyping: false }
    );
    return true;
  }
}

export const emojiGoldService = new EmojiGoldService();
