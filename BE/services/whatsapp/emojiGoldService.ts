import { automationRepository } from '../../repositories/automationRepository.js';
import { communityEngagementRepository } from '../../repositories/communityEngagementRepository.js';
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

function getZoneClockParts(timezone: string): { dateStr: string; hhmm: string; hour: number } {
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
    }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value || '2026';
    const mo = parts.find((p) => p.type === 'month')?.value || '01';
    const d = parts.find((p) => p.type === 'day')?.value || '01';
    const hhRaw = parts.find((p) => p.type === 'hour')?.value || '12';
    const hh = hhRaw === '24' ? '00' : hhRaw;
    const mm = parts.find((p) => p.type === 'minute')?.value || '00';
    return { dateStr: `${y}-${mo}-${d}`, hhmm: `${hh}:${mm}`, hour: Number(hh) };
  } catch {
    const d = new Date();
    return {
      dateStr: d.toISOString().slice(0, 10),
      hhmm: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
      hour: d.getHours(),
    };
  }
}

export function isTimeInsideWindow(nowHHMM: string, startHHMM: string, endHHMM: string): boolean {
  const toMins = (v: string) => {
    const [h, m] = String(v || '00:00').split(':').map(Number);
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
  };
  const cur = toMins(nowHHMM);
  const start = toMins(startHHMM);
  const end = toMins(endHHMM);
  if (start === end) return true;
  if (start < end) return cur >= start && cur <= end;
  // Janela atravessa meia-noite (ex: 20:00 -> 02:00)
  return cur >= start || cur <= end;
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
  private readonly recentEmojisFallback = new Map<string, string[]>();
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

    const key = this.challengeKey(tenantId, group.groupJid);
    const tz = group.config.nightTimezone || 'America/Sao_Paulo';
    const clock = getZoneClockParts(tz);

    // Recupera últimos emojis sorteados para evitar repetição constante
    let recentList: string[] = this.recentEmojisFallback.get(key) || [];
    const persisted = await communityEngagementRepository
      .getAutoEventState(tenantId, group.groupJid, 'emoji_gold')
      .catch(() => null);
    if (persisted?.recent_items_json) {
      try {
        const parsed = JSON.parse(persisted.recent_items_json);
        if (Array.isArray(parsed)) recentList = parsed.map(String);
      } catch {}
    }

    const avoidN = Math.max(3, Math.min(40, Number(custom.avoidRepeatLastN ?? 20)));
    const recentSet = new Set(recentList.slice(-avoidN));
    const fullPool = getEmojiGoldPool().filter((item) => isValidGoldEmoji(item));
    const freshPool = fullPool.filter((e) => !recentSet.has(e));
    const activePool = freshPool.length > 0 ? freshPool : fullPool;

    const picked = activePool.length > 0 ? activePool[Math.floor(Math.random() * activePool.length)] : '🪙';
    const emoji = isValidGoldEmoji(picked) ? picked : '🪙';
    const baseReward = Number(custom.goldPerHit || rawGoldCfg?.settings?.goldPorAcerto || 100);
    const timeoutMinutes = Math.max(5, Number(custom.timeoutMinutes || rawGoldCfg?.settings?.timeoutMinutos || 45));

    const now = Date.now();
    this.activeChallenges.set(key, {
      emoji,
      baseReward,
      spawnedAt: now,
      expiresAt: now + timeoutMinutes * 60_000,
    });

    const nextRecent = [...recentList.filter((e) => e !== emoji), emoji].slice(-30);
    this.recentEmojisFallback.set(key, nextRecent);
    await communityEngagementRepository
      .recordAutoEventTrigger({
        tenantId,
        groupJid: group.groupJid,
        eventKey: 'emoji_gold',
        dailyDate: clock.dateStr,
        recentItems: nextRecent,
      })
      .catch(() => {});

    const nightCfg = rawGoldCfg?.modoNoturno;
    const isNightBonus =
      Boolean(nightCfg?.ativo) &&
      clock.hour >= Number(nightCfg?.horarioInicio ?? 0) &&
      clock.hour < Number(nightCfg?.horarioFim ?? 6);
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
      { simulateTyping: false, tenantId }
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
      const eg = cfg.economy?.emojiGold || {};
      if (eg.enabled === false) continue;

      // 1. Não dispara se o grupo estiver fechado (ex: modo noturno ou anúncio)
      if (eg.pauseWhenGroupLocked !== false && (Boolean(row.is_locked) || row.last_night_state === 'closed')) {
        continue;
      }

      const key = this.challengeKey(row.tenant_id, row.group_jid);
      const active = this.activeChallenges.get(key);
      if (active && now < active.expiresAt) continue;

      // 2. Respeita janela de horário permitida no fuso do grupo
      const tz = cfg.nightTimezone || 'America/Sao_Paulo';
      const clock = getZoneClockParts(tz);
      const startWin = String(eg.allowedWindowStart || '09:00');
      const endWin = String(eg.allowedWindowEnd || '22:00');
      if (!isTimeInsideWindow(clock.hhmm, startWin, endWin)) continue;

      // 3. Estado persistido no banco (impede rajada de Emoji Gold a cada reinício do servidor!)
      const state = await communityEngagementRepository
        .ensureAutoEventInitialized(row.tenant_id, row.group_jid, 'emoji_gold', clock.dateStr)
        .catch(() => null);
      if (!state) continue;

      // 4. Limite máximo diário (0 = ilimitado)
      const maxPerDay = Math.max(0, Number(eg.maxPerDay ?? 3));
      const todayCount = state.daily_date === clock.dateStr ? Number(state.daily_count || 0) : 0;
      if (maxPerDay > 0 && todayCount >= maxPerDay) continue;

      // 5. Intervalo mínimo entre disparos
      const intervalMin = Math.max(15, Number(eg.intervalMinutes || 180));
      const lastSpawnMs = state.last_triggered_at ? new Date(state.last_triggered_at).getTime() : 0;
      if (lastSpawnMs > 0 && now - lastSpawnMs < intervalMin * 60_000) continue;

      // 6. Exige mínimo de mensagens humanas desde o último desafio (mata spam em grupo parado!)
      const minHumanMsgs = Math.max(0, Number(eg.minHumanMessagesBetween ?? 15));
      if (minHumanMsgs > 0 && Number(state.human_msgs_since_last || 0) < minHumanMsgs) continue;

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
    const hour = getZoneClockParts(group.config.nightTimezone || 'America/Sao_Paulo').hour;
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
    if (custom.achievementsEnabled !== false) {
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
    }

    await sendQueue.sendHumanizedText(
      instanceId,
      sock,
      group.groupJid,
      `⚡ *EMOJI GOLD CAPTURADO!* ${active.emoji}\n` +
        `Parabéns ${mentionTag} (*${senderName}*), você ganhou *+${totalGold} ${ecoCfg.currencyEmoji}*` +
        `${multiplier > 1 ? ` (Combo ${streak}x → Multiplicador *${multiplier}x*)` : ''}!` +
        `${achievementBonusLine}\n💰 Carteira atual: *${res.newWallet}*`,
      { mentions: [senderJid], simulateTyping: false, tenantId }
    );
    return true;
  }
}

export const emojiGoldService = new EmojiGoldService();
