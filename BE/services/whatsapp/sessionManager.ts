import fs from 'node:fs';
import { deflateSync } from 'node:zlib';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  encryptedStream,
  fetchLatestBaileysVersion,
  generateMessageIDV2,
  unixTimestampSeconds,
  WAMessageStubType,
  proto,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import { v4 as uuidv4 } from 'uuid';
import { createDefaultGroupConfig } from '../../config/defaults.js';
import { groupsRepository } from '../../repositories/groupsRepository.js';
import { instancesRepository } from '../../repositories/instancesRepository.js';
import { tenantRepository } from '../../repositories/tenantRepository.js';
import { fridayEngine } from '../ai/fridayEngine.js';
import { nexusMindService } from '../ai/nexusMindService.js';
import { voiceTtsService } from '../ai/voiceTtsService.js';
import { analyticsService } from '../audit/analyticsService.js';
import { healthAlertService } from '../audit/healthAlertService.js';
import { logService } from '../audit/logService.js';
import { realtimeHub } from '../audit/realtimeHub.js';
import { webhookDispatcher } from '../audit/webhookDispatcher.js';
import { workflowEngine } from '../automation/workflowEngine.js';
import { omnichannelService } from '../omnichannel/omnichannelService.js';
import { offerClonerService } from '../posts/offerClonerService.js';
import { tenantService } from '../tenantService.js';
import { blacklistService } from './blacklistService.js';
import { commandRouter } from './commandRouter.js';
import {
  formatMentionTag,
  getGroupAdminJids,
  getGroupRecord,
  isSenderGroupAdmin,
  normalizeMentionJid,
  notifyCommunityStaff,
  notifyStaffMovement,
  recordMemoryMessage,
  renderGroupTemplate,
} from './groupHelper.js';
import { cleanJidDigits, jidResolver } from './jidResolver.js';
import { mediaStickerToolsService } from './mediaStickerToolsService.js';
import { moderationEngine } from './moderationEngine.js';
import { clearInstanceAuthState, useMySQLAuthState } from './mysqlAuthState.js';
import { sendQueue } from './sendQueue.js';
import { automationExtrasService } from './automationExtrasService.js';
import { levelingService } from './levelingService.js';
import { inboxRepository } from '../../repositories/inboxRepository.js';
import { botSafetyGuardService } from './botSafetyGuardService.js';
import { emojiGoldService } from './emojiGoldService.js';
import { entryCaptchaService } from './entryCaptchaService.js';
import { interactiveMenuService } from './interactiveMenuService.js';
import { mediaDownloadService } from './mediaDownloadService.js';
import { pdfFinderService } from './pdfFinderService.js';
import { studyDebateService } from './studyDebateService.js';
import { topicRedirectService } from './topicRedirectService.js';
import { trustScoreService } from './trustScoreService.js';
import { resolvePollVoteToMenuAction } from './whatsappInteractiveSender.js';
import { x9Service } from './x9Service.js';
import { miniAppTokenService } from '../security/miniAppTokenService.js';
import { communityEngagementRepository } from '../../repositories/communityEngagementRepository.js';

export interface InstanceRuntime {
  id: string;
  tenantId: string;
  name: string;
  role: 'PRIMARY' | 'WORKER';
  sock: any;
  status: 'disconnected' | 'connecting' | 'qr_ready' | 'connected';
  qrCodeDataUrl: string | null;
  pairingCode: string | null;
  userPhone: string | null;
  userLid: string | null;
  userName: string | null;
  lastConnectedAt: string | null;
  error: string | null;
  reconnectAttempts: number;
  isInitializing: boolean;
  dailyLimit: number;
  dailySentCount: number;
  minDelayMs: number;
  maxDelayMs: number;
  autoSyncOnConnect: boolean;
  autoFailover: boolean;
  warmupEnabled: boolean;
  warmupStartedAt: string | null;
  failoverPriority: number;
  notes: string;
}

export type CirculationMode = 'random_circulation' | 'least_used' | 'round_robin' | 'sticky_primary';

export interface MultiChipCirculationConfig {
  mode: CirculationMode;
  avoidConsecutiveSameChip: boolean;
  randomActionJitter: boolean;
  organicPresenceEnabled: boolean;
}

const DEFAULT_CIRCULATION_CONFIG: MultiChipCirculationConfig = {
  mode: 'random_circulation',
  avoidConsecutiveSameChip: true,
  randomActionJitter: true,
  organicPresenceEnabled: true,
};

const WARMUP_DAILY_CAPS = [30, 60, 120, 200, 300, 420];

export interface SyncGroupsReport {
  totalGroups: number;
  addedGroups: number;
  updatedGroups: number;
  removedGroups: number;
  removedCommunities: number;
  adminGroups: number;
  communitiesCount: number;
  rateLimited?: boolean;
  warning?: string;
}

class WhatsAppSessionManager {
  private instances = new Map<string, InstanceRuntime>();
  private aiCooldownMap = new Map<string, number>();
  private groupHistoryAnchors = new Map<string, { key: any; timestampMs: number }>();
  private groupRawMessagesBuffer = new Map<string, any[]>();
  private recentJoinHandled = new Map<string, number>();
  private recentHistoryDelivery = new Map<string, number>();
  private syncInFlight = new Map<string, Promise<SyncGroupsReport>>();
  private lastGroupSyncAt = new Map<string, number>();
  private groupSyncCooldownUntil = new Map<string, number>();
  private suppressGroupSyncEventsUntil = new Map<string, number>();
  private lastJoinReconcileAt = new Map<string, number>();
  private circulationConfigs = new Map<string, MultiChipCirculationConfig>();
  private eventActorCache = new Map<string, { instanceId: string; expiresAt: number }>();
  private lastActorByScope = new Map<string, string>();
  private rrCursorByTenant = new Map<string, number>();
  private groupParticipatingChips = new Map<string, string[]>();
  private chipActionStats = new Map<
    string,
    { totalActions: number; lastActionAt: number; lastActionType: string; byType: Record<string, number> }
  >();
  private recentCirculationDecisions: Array<{
    timestamp: string;
    tenantId: string;
    groupJid: string;
    actionType: string;
    instanceId: string;
    instanceName: string;
    reason: string;
  }> = [];

  constructor() {
    healthAlertService.registerSocketResolver((tenantId: string) =>
      this.resolveSocketForGroup(tenantId, '', null)
    );
  }

  public computeWarmupStatus(rt: Pick<InstanceRuntime, 'warmupEnabled' | 'warmupStartedAt' | 'dailyLimit'>): {
    warmupDay: number;
    effectiveDailyLimit: number;
  } {
    if (!rt.warmupEnabled || !rt.warmupStartedAt) {
      return { warmupDay: 0, effectiveDailyLimit: rt.dailyLimit };
    }
    const startMs = new Date(rt.warmupStartedAt).getTime();
    if (!Number.isFinite(startMs)) {
      return { warmupDay: 1, effectiveDailyLimit: Math.min(rt.dailyLimit, WARMUP_DAILY_CAPS[0]) };
    }
    const dayIndex = Math.max(0, Math.floor((Date.now() - startMs) / (24 * 60 * 60 * 1000)));
    const warmupDay = Math.min(7, dayIndex + 1);
    const cap = dayIndex < WARMUP_DAILY_CAPS.length ? WARMUP_DAILY_CAPS[dayIndex] : rt.dailyLimit;
    return {
      warmupDay,
      effectiveDailyLimit: Math.min(rt.dailyLimit, cap),
    };
  }

  public async bootstrapConnectedInstances(): Promise<void> {
    try {
      const rows = await instancesRepository.listBootstrapConnectedInstances();
      console.log(`[OpenWA] Restaurando ${rows.length} instância(s) WhatsApp com sessão salva no banco...`);
      for (const row of rows) {
        this.connectInstance(row.id, { forceFresh: false }).catch((err) => {
          console.warn(`[OpenWA] Erro ao restaurar instância ${row.id}:`, err?.message);
        });
      }
    } catch (err: any) {
      console.warn('[OpenWA] Aviso ao restaurar sessões no boot:', err?.message);
    }
  }

  public async getRuntimeState(instanceId: string): Promise<InstanceRuntime | null> {
    if (this.instances.has(instanceId)) {
      return this.instances.get(instanceId)!;
    }
    const r = await instancesRepository.findById(instanceId);
    if (!r) return null;
    const rt: InstanceRuntime = {
      id: r.id,
      tenantId: r.tenant_id,
      name: r.name,
      role: r.role || 'WORKER',
      sock: null,
      status: 'disconnected',
      qrCodeDataUrl: null,
      pairingCode: null,
      userPhone: r.phone_number || null,
      userLid: r.lid || null,
      userName: null,
      lastConnectedAt: r.last_connected_at ? new Date(r.last_connected_at).toISOString() : null,
      error: null,
      reconnectAttempts: 0,
      isInitializing: false,
      dailyLimit: Number(r.daily_limit ?? 500),
      dailySentCount: Number(r.daily_sent_count ?? 0),
      minDelayMs: Number(r.min_delay_ms ?? 1800),
      maxDelayMs: Number(r.max_delay_ms ?? 4200),
      autoSyncOnConnect: r.auto_sync_on_connect !== undefined ? Boolean(r.auto_sync_on_connect) : true,
      autoFailover: r.auto_failover !== undefined ? Boolean(r.auto_failover) : true,
      warmupEnabled: Boolean(r.warmup_enabled),
      warmupStartedAt: r.warmup_started_at ? new Date(r.warmup_started_at).toISOString() : null,
      failoverPriority: Number(r.failover_priority ?? 1),
      notes: r.notes || '',
    };
    sendQueue.setInstancePacing(rt.id, rt.minDelayMs, rt.maxDelayMs);
    this.instances.set(instanceId, rt);
    return rt;
  }

  public getPublicStatus(rt: InstanceRuntime) {
    const warmup = this.computeWarmupStatus(rt);
    return {
      id: rt.id,
      tenantId: rt.tenantId,
      name: rt.name,
      role: rt.role,
      status: rt.status,
      qrCodeDataUrl: rt.qrCodeDataUrl,
      pairingCode: rt.pairingCode,
      userPhone: rt.userPhone,
      userLid: rt.userLid,
      userName: rt.userName,
      lastConnectedAt: rt.lastConnectedAt,
      error: rt.error,
      dailyLimit: rt.dailyLimit,
      dailySentCount: rt.dailySentCount,
      effectiveDailyLimit: warmup.effectiveDailyLimit,
      warmupEnabled: rt.warmupEnabled,
      warmupStartedAt: rt.warmupStartedAt,
      warmupDay: warmup.warmupDay,
      failoverPriority: rt.failoverPriority,
      minDelayMs: rt.minDelayMs,
      maxDelayMs: rt.maxDelayMs,
      autoSyncOnConnect: rt.autoSyncOnConnect,
      autoFailover: rt.autoFailover,
      notes: rt.notes,
      queueStats: sendQueue.getInstanceTelemetry(rt.id),
    };
  }

  public async listTenantInstances(tenantId: string) {
    const rows = await instancesRepository.listByTenantOrdered(tenantId);
    const list = [];
    for (const r of rows) {
      const rt = await this.getRuntimeState(r.id);
      if (rt) {
        rt.name = r.name;
        rt.role = r.role;
        rt.dailyLimit = Number(r.daily_limit ?? 500);
        rt.dailySentCount = Number(r.daily_sent_count ?? 0);
        rt.minDelayMs = Number(r.min_delay_ms ?? 1800);
        rt.maxDelayMs = Number(r.max_delay_ms ?? 4200);
        rt.autoSyncOnConnect = r.auto_sync_on_connect !== undefined ? Boolean(r.auto_sync_on_connect) : true;
        rt.autoFailover = r.auto_failover !== undefined ? Boolean(r.auto_failover) : true;
        rt.warmupEnabled = Boolean(r.warmup_enabled);
        rt.warmupStartedAt = r.warmup_started_at ? new Date(r.warmup_started_at).toISOString() : null;
        rt.failoverPriority = Number(r.failover_priority ?? 1);
        rt.notes = r.notes || '';
        sendQueue.setInstancePacing(rt.id, rt.minDelayMs, rt.maxDelayMs);
        list.push(this.getPublicStatus(rt));
      }
    }
    return list;
  }

  public getCirculationConfig(tenantId: string): MultiChipCirculationConfig {
    return this.circulationConfigs.get(tenantId) || { ...DEFAULT_CIRCULATION_CONFIG };
  }

  public setCirculationConfig(
    tenantId: string,
    patch: Partial<MultiChipCirculationConfig>
  ): MultiChipCirculationConfig {
    const prev = this.getCirculationConfig(tenantId);
    const validModes: CirculationMode[] = ['random_circulation', 'least_used', 'round_robin', 'sticky_primary'];
    const mode = patch.mode && validModes.includes(patch.mode) ? patch.mode : prev.mode;
    const next: MultiChipCirculationConfig = {
      mode,
      avoidConsecutiveSameChip:
        patch.avoidConsecutiveSameChip !== undefined
          ? Boolean(patch.avoidConsecutiveSameChip)
          : prev.avoidConsecutiveSameChip,
      randomActionJitter:
        patch.randomActionJitter !== undefined ? Boolean(patch.randomActionJitter) : prev.randomActionJitter,
      organicPresenceEnabled:
        patch.organicPresenceEnabled !== undefined
          ? Boolean(patch.organicPresenceEnabled)
          : prev.organicPresenceEnabled,
    };
    this.circulationConfigs.set(tenantId, next);
    return next;
  }

  private async hydrateCirculationConfig(tenantId: string): Promise<MultiChipCirculationConfig> {
    if (!this.circulationConfigs.has(tenantId)) {
      const raw = await tenantRepository.getGlobalSettingsJson(tenantId).catch(() => null);
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed?.multiChipCirculation) {
            this.setCirculationConfig(tenantId, parsed.multiChipCirculation);
          }
        } catch {}
      }
    }
    const grpRows = await groupsRepository.listGroupParticipatingChips(tenantId).catch(() => []);
    for (const g of grpRows) {
      try {
        const parsed = JSON.parse(g.participating_instances_json || '[]');
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.groupParticipatingChips.set(
            `${tenantId}:${g.group_jid}`,
            parsed.map((c: any) => String(c.instanceId || c)).filter(Boolean)
          );
        }
      } catch {}
    }
    return this.getCirculationConfig(tenantId);
  }

  private recordChipAction(
    instanceId: string,
    instanceName: string,
    tenantId: string,
    groupJid: string,
    actionType: string,
    reason: string
  ): void {
    const prev = this.chipActionStats.get(instanceId) || {
      totalActions: 0,
      lastActionAt: 0,
      lastActionType: actionType,
      byType: {},
    };
    prev.totalActions += 1;
    prev.lastActionAt = Date.now();
    prev.lastActionType = actionType;
    prev.byType[actionType] = (prev.byType[actionType] || 0) + 1;
    this.chipActionStats.set(instanceId, prev);

    const scopeKey = `${tenantId}:${groupJid || 'global'}`;
    this.lastActorByScope.set(scopeKey, instanceId);
    this.lastActorByScope.set(`${tenantId}:global`, instanceId);

    this.recentCirculationDecisions.unshift({
      timestamp: new Date().toISOString(),
      tenantId,
      groupJid: groupJid || 'global',
      actionType,
      instanceId,
      instanceName,
      reason,
    });
    if (this.recentCirculationDecisions.length > 50) {
      this.recentCirculationDecisions.length = 50;
    }
  }

  private pickWeightedRandomCandidate<T extends { id: string; dailySentCount: number }>(candidates: T[]): T {
    let totalWeight = 0;
    const weights = candidates.map((c) => {
      const stats = this.chipActionStats.get(c.id);
      const totalActions = stats?.totalActions ?? 0;
      const w = 1 / (1 + totalActions * 0.35 + (c.dailySentCount || 0) * 0.15);
      totalWeight += w;
      return w;
    });
    let r = Math.random() * totalWeight;
    for (let i = 0; i < candidates.length; i++) {
      r -= weights[i];
      if (r <= 0) return candidates[i];
    }
    return candidates[candidates.length - 1];
  }

  public resolveSocketForGroup = (
    tenantId: string,
    groupJid: string,
    preferredInstanceId?: string | null,
    actionType = 'general'
  ): { instanceId: string; sock: any } | null => {
    const connected = Array.from(this.instances.values()).filter(
      (i) => i.tenantId === tenantId && i.status === 'connected' && i.sock
    );
    if (connected.length === 0) return null;

    if (connected.length === 1) {
      const only = connected[0];
      this.recordChipAction(only.id, only.name || only.id, tenantId, groupJid, actionType, 'single_connected');
      return { instanceId: only.id, sock: only.sock };
    }

    const cfg = this.getCirculationConfig(tenantId);
    const withinLimit = connected.filter((c) => {
      const cap = this.computeWarmupStatus(c).effectiveDailyLimit;
      return (c.dailySentCount || 0) < cap;
    });
    const activePool = withinLimit.length > 0 ? withinLimit : connected;

    if (preferredInstanceId) {
      const pref = activePool.find((c) => c.id === preferredInstanceId);
      const participating = groupJid ? this.groupParticipatingChips.get(`${tenantId}:${groupJid}`) || [] : [];
      const connectedParticipating = activePool.filter((c) => participating.includes(c.id));
      // Se um grupo específico só tem 1 chip conhecido participante (ou modo sticky), usa ele; se houver 2+ chips no grupo, circula entre eles!
      if (connectedParticipating.length >= 2) {
        // Circula livremente entre os chips conectados que participam desse grupo
      } else if (pref && (cfg.mode === 'sticky_primary' || pref.autoFailover === false || (groupJid && participating.length <= 1))) {
        this.recordChipAction(pref.id, pref.name || pref.id, tenantId, groupJid, actionType, 'group_participant_chip');
        return { instanceId: pref.id, sock: pref.sock };
      }
    }

    let pool = activePool;
    if (groupJid) {
      const participating = this.groupParticipatingChips.get(`${tenantId}:${groupJid}`) || [];
      const connectedParticipating = activePool.filter((c) => participating.includes(c.id));
      if (connectedParticipating.length >= 1) {
        pool = connectedParticipating;
      }
    }
    if (cfg.avoidConsecutiveSameChip && pool.length > 1) {
      const lastScope =
        this.lastActorByScope.get(`${tenantId}:${groupJid || 'global'}`) ||
        this.lastActorByScope.get(`${tenantId}:global`);
      if (lastScope) {
        const filtered = pool.filter((c) => c.id !== lastScope);
        if (filtered.length > 0) pool = filtered;
      }
    }

    let chosen: InstanceRuntime;
    let reason: string = cfg.mode;
    if (cfg.mode === 'round_robin') {
      const ordered = [...pool].sort((a, b) => a.id.localeCompare(b.id));
      const cursor = this.rrCursorByTenant.get(tenantId) || 0;
      chosen = ordered[cursor % ordered.length];
      this.rrCursorByTenant.set(tenantId, cursor + 1);
    } else if (cfg.mode === 'least_used') {
      const scored = pool.map((c) => {
        const stats = this.chipActionStats.get(c.id);
        return {
          c,
          load: (stats?.totalActions ?? 0) + (c.dailySentCount || 0),
          tie: Math.random(),
        };
      });
      scored.sort((a, b) => (a.load !== b.load ? a.load - b.load : a.tie - b.tie));
      chosen = scored[0].c;
    } else {
      // 'random_circulation' (e fallback padrão anti-agarramento)
      chosen = this.pickWeightedRandomCandidate(pool);
      reason = 'random_circulation';
    }

    this.recordChipAction(chosen.id, chosen.name || chosen.id, tenantId, groupJid, actionType, reason);
    return { instanceId: chosen.id, sock: chosen.sock };
  };

  private resolveEventActorId(
    tenantId: string,
    preferredInstanceId?: string | null,
    eventKey?: string,
    groupJid = '',
    actionType = 'group_event'
  ): string | null {
    const now = Date.now();
    for (const [k, v] of this.eventActorCache.entries()) {
      if (v.expiresAt <= now) this.eventActorCache.delete(k);
    }

    const effectiveKey = eventKey || `${groupJid || 'global'}:${actionType}:${Math.floor(now / 1500)}`;
    const cacheKey = `${tenantId}:${effectiveKey}`;
    const cached = this.eventActorCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.instanceId;
    }

    const chosen = this.resolveSocketForGroup(tenantId, groupJid, preferredInstanceId, actionType);
    if (!chosen) return null;
    this.eventActorCache.set(cacheKey, { instanceId: chosen.instanceId, expiresAt: now + 60_000 });
    return chosen.instanceId;
  }

  private isResponsibleForGroup(
    rt: InstanceRuntime,
    preferredInstanceId?: string | null,
    eventKey?: string,
    groupJid = '',
    actionType = 'group_event'
  ): boolean {
    const actorId = this.resolveEventActorId(rt.tenantId, preferredInstanceId, eventKey, groupJid, actionType);
    return Boolean(actorId && actorId === rt.id);
  }

  public async getCirculationSnapshot(tenantId: string) {
    const config = await this.hydrateCirculationConfig(tenantId);
    const instances = await this.listTenantInstances(tenantId);
    const connectedCount = instances.filter((i) => i.status === 'connected').length;
    const statsByChip = instances.map((i) => {
      const st = this.chipActionStats.get(i.id);
      return {
        instanceId: i.id,
        name: i.name,
        phoneNumber: i.userPhone,
        status: i.status,
        role: i.role,
        dailySentCount: i.dailySentCount,
        totalActions: st?.totalActions ?? 0,
        lastActionAt: st?.lastActionAt ? new Date(st.lastActionAt).toISOString() : null,
        lastActionType: st?.lastActionType || null,
        byType: st?.byType || {},
      };
    });
    const recentDecisions = this.recentCirculationDecisions.filter((d) => d.tenantId === tenantId).slice(0, 20);
    return { config, poolSize: instances.length, connectedCount, statsByChip, recentDecisions };
  }

  public async simulateCirculation(tenantId: string, stepsCount = 12) {
    const config = await this.hydrateCirculationConfig(tenantId);
    const instances = await this.listTenantInstances(tenantId);
    const connected = instances.filter((i) => i.status === 'connected');
    const sourcePool = connected.length >= 2 ? connected : instances;

    const simChips =
      sourcePool.length >= 2
        ? sourcePool.map((c) => ({ id: c.id, name: c.name || c.id, dailySentCount: c.dailySentCount || 0 }))
        : Array.from({ length: 6 }, (_, idx) => ({
            id: sourcePool[idx]?.id || `sim-chip-${idx + 1}`,
            name: sourcePool[idx]?.name || `Chip ${idx + 1} (Simulado)`,
            dailySentCount: sourcePool[idx]?.dailySentCount || 0,
          }));

    const actionTypes: Array<{ code: string; label: string }> = [
      { code: 'welcome', label: 'Boas-vindas' },
      { code: 'moderation', label: 'Moderação Anti-Spam' },
      { code: 'command', label: 'Comando !menu' },
      { code: 'ai_reply', label: 'Resposta IA' },
      { code: 'join_request', label: 'Aprovação de Entrada' },
      { code: 'gateway_send', label: 'Disparo API' },
    ];

    const localCounts = new Map<string, number>();
    let lastPicked: string | null = null;
    let rr = 0;
    const clampedSteps = Math.max(1, Math.min(30, Math.floor(stepsCount || 12)));
    const steps: Array<{
      step: number;
      actionType: string;
      actionLabel: string;
      instanceId: string;
      instanceName: string;
      jitterDelayMs: number;
    }> = [];

    for (let s = 0; s < clampedSteps; s++) {
      const act = actionTypes[(s + Math.floor(Math.random() * actionTypes.length)) % actionTypes.length];
      let pool = simChips;
      if (config.avoidConsecutiveSameChip && pool.length > 1 && lastPicked) {
        const filtered = pool.filter((c) => c.id !== lastPicked);
        if (filtered.length > 0) pool = filtered;
      }

      let chosen = pool[0];
      if (config.mode === 'round_robin') {
        chosen = pool[rr % pool.length];
        rr++;
      } else if (config.mode === 'least_used') {
        const sorted = [...pool].sort((a, b) => (localCounts.get(a.id) || 0) - (localCounts.get(b.id) || 0));
        chosen = sorted[0];
      } else if (config.mode === 'sticky_primary') {
        chosen = simChips[0];
      } else {
        let total = 0;
        const weights = pool.map((c) => {
          const w = 1 / (1 + (localCounts.get(c.id) || 0) * 0.45);
          total += w;
          return w;
        });
        let r = Math.random() * total;
        for (let i = 0; i < pool.length; i++) {
          r -= weights[i];
          if (r <= 0) {
            chosen = pool[i];
            break;
          }
        }
      }

      lastPicked = chosen.id;
      localCounts.set(chosen.id, (localCounts.get(chosen.id) || 0) + 1);
      steps.push({
        step: s + 1,
        actionType: act.code,
        actionLabel: act.label,
        instanceId: chosen.id,
        instanceName: chosen.name,
        jitterDelayMs: config.randomActionJitter ? Math.floor(1400 + Math.random() * 4800) : 1800,
      });
    }

    const snap = await this.getCirculationSnapshot(tenantId);
    return {
      ...snap,
      usingVirtualDemoPool: sourcePool.length < 2,
      steps,
    };
  }

  private emitInstanceUpdate(rt: InstanceRuntime): void {
    realtimeHub.emit(rt.tenantId, 'instance_update', this.getPublicStatus(rt));
  }

  public async connectInstance(instanceId: string, options?: { forceFresh?: boolean }): Promise<void> {
    const rt = await this.getRuntimeState(instanceId);
    if (!rt) throw new Error('Instância WhatsApp não encontrada.');

    const op = await tenantService.isOperational(rt.tenantId);
    if (!op.allowed) {
      rt.error = op.reason || 'Assinatura inativa.';
      this.emitInstanceUpdate(rt);
      throw new Error(op.reason);
    }

    if (rt.status === 'connected' &&!options?.forceFresh) return;

    if (options?.forceFresh) {
      rt.isInitializing = false;
      rt.reconnectAttempts = 0;
      rt.qrCodeDataUrl = null;
      rt.pairingCode = null;
      if (rt.sock) {
        try {
          rt.sock.ev.removeAllListeners('connection.update');
          rt.sock.ev.removeAllListeners('creds.update');
          rt.sock.end(undefined);
        } catch {}
        rt.sock = null;
      }
      await clearInstanceAuthState(instanceId);
    } else if (rt.isInitializing) {
      return;
    }

    rt.isInitializing = true;
    rt.status = 'connecting';
    rt.error = null;
    await instancesRepository.updateStatus(instanceId, 'connecting');
    this.emitInstanceUpdate(rt);

    try {
      const { state, saveCreds } = await useMySQLAuthState(instanceId);

      let version: [number, number, number] = [2, 3000, 1043857760];
      try {
        const fetched = (await Promise.race([
          fetchLatestBaileysVersion(),
          new Promise<null>((r) => setTimeout(() => r(null), 2500)),
        ])) as any;
        if (fetched?.version) version = fetched.version;
      } catch {}

      const sock = makeWASocket({
        version,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        auth: state,
        browser: Browsers.ubuntu('Chrome'),
        generateHighQualityLinkPreview: true,
        syncFullHistory: true,
        shouldSyncHistoryMessage: (histMsg: any) =>
          histMsg?.syncType !== proto.HistorySync.HistorySyncType.FULL,
        markOnlineOnConnect: true,
        fireInitQueries: true,
        connectTimeoutMs: 60000,
        defaultQueryTimeoutMs: 60000,
        keepAliveIntervalMs: 25000,
        retryRequestDelayMs: 250,
        qrTimeout: 45000,
        shouldIgnoreJid: (jid: string) =>!jid || jid.endsWith('@broadcast') || jid.endsWith('@newsletter'),
      });

      rt.sock = sock;
      sendQueue.registerInstanceTenant(rt.id, rt.tenantId);

      sock.ev.on('creds.update', async () => {
        try {
          await saveCreds();
        } catch {}
      });

      sock.ev.on('connection.update', async (update: any) => {
        if (rt.sock!== sock) return;
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          try {
            rt.qrCodeDataUrl = await QRCode.toDataURL(qr, { width: 320, margin: 2 });
          } catch {}
          rt.status = 'qr_ready';
          rt.isInitializing = false;
          await instancesRepository.updateStatus(instanceId, 'qr_ready');
          this.emitInstanceUpdate(rt);
        }

        if (connection === 'close') {
          const statusCode = (lastDisconnect?.error as any)?.output?.statusCode;
          const isLoggedOut = statusCode === DisconnectReason.loggedOut || statusCode === 401 || statusCode === 403;
          const isRestartRequired = statusCode === 515 || statusCode === DisconnectReason.restartRequired;

          if (isRestartRequired) {
            rt.status = 'connecting';
            rt.reconnectAttempts = 0;
            rt.isInitializing = false;
            try {
              sock.ev.removeAllListeners('connection.update');
              sock.ev.removeAllListeners('creds.update');
              sock.end(undefined);
            } catch {}
            rt.sock = null;
            this.emitInstanceUpdate(rt);
            setTimeout(() => this.connectInstance(instanceId, { forceFresh: false }).catch(() => {}), 500);
            return;
          }

          rt.status = 'disconnected';
          rt.qrCodeDataUrl = null;
          rt.pairingCode = null;
          rt.sock = null;
          rt.isInitializing = false;
          await instancesRepository.updateStatus(instanceId, 'disconnected');

          if (isLoggedOut) {
            rt.reconnectAttempts = 0;
            rt.error = 'Sessão deslogada no aparelho. Gere novo QR Code ou Código de 8 dígitos.';
            await clearInstanceAuthState(instanceId);
            this.emitInstanceUpdate(rt);
            await logService.record(
              {
                tenantId: rt.tenantId,
                instanceId: rt.id,
                category: 'connection',
                severity: 'warn',
                title: `Chip "${rt.name}" deslogado do WhatsApp (${statusCode})`,
                actionTaken: 'session_logged_out_cleared',
              },
              { dedupeSeconds: 120 }
            );
            const fallback = this.resolveSocketForGroup(rt.tenantId, '', null);
            healthAlertService
              .notifyOwnerHealthIssue({
                tenantId: rt.tenantId,
                eventKey: `chip_disconnected_${rt.id}`,
                title: `Chip "${rt.name}" desconectado`,
                message: fallback
                  ? `O chip "${rt.name}" foi deslogado (${statusCode}). Failover automático acionado: outro chip saudável assumiu o atendimento.`
                  : `O chip "${rt.name}" foi deslogado (${statusCode}) e não há outro chip conectado no momento. Gere um novo QR ou código no painel.`,
                severity: 'error',
                cooldownMinutes: 10,
              })
              .catch(() => {});
            return;
          }

          rt.reconnectAttempts++;
          if (rt.reconnectAttempts > 4) {
            rt.reconnectAttempts = 0;
            rt.error = 'Conexão interrompida após 4 tentativas. Gere um novo código para parear.';
            await clearInstanceAuthState(instanceId);
            this.emitInstanceUpdate(rt);
            await logService.record(
              {
                tenantId: rt.tenantId,
                instanceId: rt.id,
                category: 'connection',
                severity: 'error',
                title: `Chip "${rt.name}" falhou ao reconectar após 4 tentativas`,
                actionTaken: 'reconnect_limit_reached',
                details: { statusCode },
              },
              { dedupeSeconds: 180 }
            );
            return;
          }

          this.emitInstanceUpdate(rt);
          setTimeout(() => this.connectInstance(instanceId, { forceFresh: false }).catch(() => {}), 3000);
        } else if (connection === 'open') {
          rt.status = 'connected';
          rt.qrCodeDataUrl = null;
          rt.pairingCode = null;
          rt.isInitializing = false;
          rt.reconnectAttempts = 0;
          rt.error = null;
          rt.lastConnectedAt = new Date().toISOString();

          if (sock.user) {
            rt.userPhone = cleanJidDigits(sock.user.id);
            const rawLid = sock.user.lid || sock.authState?.creds?.me?.lid || null;
            const lidDigits = cleanJidDigits(rawLid);
            rt.userLid = lidDigits ? `${lidDigits}@lid` : null;
            rt.userName = sock.user.name || rt.name;
          }

          await instancesRepository.markConnected(instanceId, rt.userPhone, rt.userLid);
          this.emitInstanceUpdate(rt);

          await logService.record({
            tenantId: rt.tenantId,
            instanceId: rt.id,
            category: 'connection',
            severity: 'info',
            title: `Chip "${rt.name}" (${rt.role}) conectado: +${rt.userPhone || 'N/A'}`,
            actionTaken: 'connected',
            details: { phone: rt.userPhone, lid: rt.userLid, role: rt.role },
          });

          // Sincroniza todas as comunidades e grupos em segundo plano ao conectar (com atraso para evitar rate-overlimit)
          setTimeout(() => {
            this.syncGroupsForInstance(instanceId, { silentRateLimit: true }).catch(() => {});
          }, 3500);
        }
      });

      let groupSyncTimer: NodeJS.Timeout | null = null;
      const scheduleGroupSync = () => {
        const now = Date.now();
        if (now < (this.suppressGroupSyncEventsUntil.get(instanceId) || 0)) {
          return;
        }
        if (now < (this.groupSyncCooldownUntil.get(instanceId) || 0)) {
          return;
        }
        if (now - (this.lastGroupSyncAt.get(instanceId) || 0) < 25_000) {
          return;
        }
        if (groupSyncTimer) clearTimeout(groupSyncTimer);
        groupSyncTimer = setTimeout(() => {
          groupSyncTimer = null;
          this.syncGroupsForInstance(instanceId, { silentRateLimit: true }).catch(() => {});
        }, 5000);
      };

      sock.ev.on('groups.upsert', () => {
        if (rt.sock !== sock) return;
        scheduleGroupSync();
      });

      sock.ev.on('groups.update', (updates: any[]) => {
        if (rt.sock !== sock) return;
        // Baileys emite groups.update dentro do proprio groupFetchAllParticipating() — nunca re-dispara sync completo aqui!
        if (Date.now() < (this.suppressGroupSyncEventsUntil.get(instanceId) || 0)) {
          return;
        }
        if (Array.isArray(updates)) {
          for (const u of updates) {
            if (!u?.id) continue;
            if (u.subject || u.desc !== undefined || u.announce !== undefined) {
              groupsRepository
                .updateGroupMetaOnUpdate({
                  tenantId: rt.tenantId,
                  groupJid: u.id,
                  subject: u.subject ? String(u.subject).slice(0, 250) : null,
                  description: u.desc !== undefined ? String(u.desc || '') : null,
                  isLocked: u.announce !== undefined ? Boolean(u.announce) : null,
                })
                .catch(() => {});
            }
            if (u.inviteCode !== undefined || u.restrict !== undefined) {
              getGroupRecord(rt.tenantId, u.id)
                .then(async (grp) => {
                  if (!grp || !grp.config.botEnabled) return;
                  if (await botSafetyGuardService.isGloballyPaused(rt.tenantId)) return;
                  if (u.inviteCode !== undefined) {
                    const tData = await tenantService.getById(rt.tenantId).catch(() => null);
                    await x9Service.onGroupEvent({
                      instanceId: rt.id,
                      sock: rt.sock,
                      group: grp,
                      eventType: 'link_changed',
                      detail: `O link de convite do grupo *${grp.name}* foi alterado/redefinido.${u.author ? ` Autor: @${cleanJidDigits(u.author)}` : ''}`,
                      mentions: u.author ? [u.author] : [],
                      actorJid: u.author || null,
                      globalAdminGroupJid: tData?.tenant.globalSettings.globalAdminGroupJid || null,
                    });
                  }
                })
                .catch(() => {});
            }
          }
        }
      });

      sock.ev.on('group-participants.update', async (update: any) => {
        if (rt.sock !== sock) return;
        await this.handleParticipantsUpdate(rt, update);
      });

      sock.ev.on('group.join-request', async (reqUpdate: any) => {
        if (rt.sock !== sock) return;
        await this.handleJoinRequest(rt, reqUpdate);
      });

      sock.ev.on('messaging-history.set', async (hist: any) => {
        if (rt.sock !== sock) return;
        await this.handleHistorySync(rt, hist);
      });

      sock.ev.on('messages.upsert', async (upsert: any) => {
        if (rt.sock !== sock) return;
        await this.handleMessagesUpsert(rt, upsert);
      });

      sock.ev.on('messages.update', async (updates: any[]) => {
        if (rt.sock !== sock || !Array.isArray(updates)) return;
        for (const item of updates) {
          const pollUpdates = item?.update?.pollUpdates;
          const groupJid = item?.key?.remoteJid;
          const pollMsgId = item?.key?.id;
          if (!Array.isArray(pollUpdates) || !pollUpdates.length || !groupJid || !pollMsgId) continue;
          const latestVote = pollUpdates[pollUpdates.length - 1];
          const voterJid =
            latestVote?.pollUpdateMessageKey?.participant ||
            latestVote?.pollUpdateMessageKey?.remoteJid ||
            (latestVote?.pollUpdateMessageKey?.fromMe && rt.userPhone ? `${rt.userPhone}@s.whatsapp.net` : '');
          if (!voterJid || !latestVote?.vote) continue;
          await this.handleInteractivePollVote(rt, {
            pollMsgId,
            groupJid,
            voterJid,
            vote: latestVote.vote,
            rawKey: latestVote.pollUpdateMessageKey || item.key,
          }).catch(() => {});
        }
      });

      sock.ev.on('call', async (calls: any[]) => {
        if (rt.sock !== sock || !Array.isArray(calls)) return;
        if (await botSafetyGuardService.isGloballyPaused(rt.tenantId)) return;
        for (const call of calls) {
          if (call?.status === 'offer' && call?.id && call?.from) {
            try {
              await sock.rejectCall(call.id, call.from);
              await logService
                .record(
                  {
                    tenantId: rt.tenantId,
                    instanceId: rt.id,
                    category: 'security',
                    severity: 'info',
                    actorJid: call.from,
                    actorName: cleanJidDigits(call.from),
                    title: `Chamada recebida rejeitada automaticamente (${cleanJidDigits(call.from)})`,
                    actionTaken: 'call_rejected_anticall',
                  },
                  { dedupeSeconds: 15 }
                )
                .catch(() => {});
            } catch {}
          }
        }
      });
    } catch (err: any) {
      rt.status = 'disconnected';
      rt.isInitializing = false;
      rt.error = err?.message || 'Erro ao inicializar socket WhatsApp';
      await instancesRepository.updateStatus(instanceId, 'disconnected');
      this.emitInstanceUpdate(rt);
    }
  }

  public async requestPairingCode(instanceId: string, phoneNumber: string): Promise<string> {
    const cleanPhone = (phoneNumber || '').replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      throw new Error('Número inválido. Informe DDI + DDD + número (ex: 5511999998888).');
    }

    await this.connectInstance(instanceId, { forceFresh: true });
    const rt = await this.getRuntimeState(instanceId);
    if (!rt) throw new Error('Instância não encontrada.');

    let waited = 0;
    while (!rt.sock && waited < 10000) {
      await new Promise((r) => setTimeout(r, 250));
      waited += 250;
    }
    if (!rt.sock) throw new Error('Socket demorou para inicializar.');

    await new Promise((r) => setTimeout(r, 1500));
    const code = await (rt.sock as any).requestPairingCode(cleanPhone);
    const str = String(code || '').toUpperCase().trim();
    const formatted = str.length === 8 ? `${str.slice(0, 4)}-${str.slice(4)}` : str;
    rt.pairingCode = formatted;
    rt.status = 'qr_ready';
    this.emitInstanceUpdate(rt);
    return formatted;
  }

  public async disconnectInstance(instanceId: string): Promise<void> {
    const rt = await this.getRuntimeState(instanceId);
    if (!rt) return;
    if (rt.sock) {
      try {
        rt.sock.ev.removeAllListeners('connection.update');
        rt.sock.ev.removeAllListeners('creds.update');
        await rt.sock.logout().catch(() => {});
        rt.sock.end(undefined);
      } catch {}
    }
    rt.sock = null;
    rt.status = 'disconnected';
    rt.qrCodeDataUrl = null;
    rt.pairingCode = null;
    rt.isInitializing = false;
    rt.reconnectAttempts = 0;
    await clearInstanceAuthState(instanceId);
    await instancesRepository.updateStatus(instanceId, 'disconnected');
    this.emitInstanceUpdate(rt);
  }

  public shutdownAll(): void {
    for (const rt of this.instances.values()) {
      rt.isInitializing = false;
      if (rt.sock) {
        try {
          rt.sock.ev?.removeAllListeners?.('connection.update');
          rt.sock.ev?.removeAllListeners?.('creds.update');
          rt.sock.ev?.removeAllListeners?.('messages.upsert');
          rt.sock.end?.(undefined);
        } catch {}
        rt.sock = null;
      }
    }
  }

  private isRateOverlimitError(err: any): boolean {
    const msg = String(err?.message || err?.data || err || '').toLowerCase();
    const status = Number(err?.output?.statusCode || err?.statusCode || err?.data || 0);
    return status === 429 || msg.includes('rate-overlimit') || msg.includes('rate overlimit') || msg.includes('too many requests');
  }

  public async syncTenantConnectedInstances(tenantId: string): Promise<{
    chipsSynced: number;
    totalGroups: number;
    addedGroups: number;
    updatedGroups: number;
    removedGroups: number;
    removedCommunities: number;
    rateLimited?: boolean;
    warning?: string;
  }> {
    const instances = await this.listTenantInstances(tenantId);
    const connected = instances.filter((i) => i.status === 'connected');
    if (connected.length === 0) {
      throw new Error('Nenhum chip WhatsApp conectado neste workspace no momento.');
    }
    let chipsSynced = 0;
    let addedGroups = 0;
    let updatedGroups = 0;
    let removedGroups = 0;
    let removedCommunities = 0;
    let rateLimited = false;
    for (const inst of connected) {
      try {
        const rep = await this.syncGroupsWithReport(inst.id);
        chipsSynced++;
        addedGroups += rep.addedGroups;
        updatedGroups += rep.updatedGroups;
        removedGroups += rep.removedGroups;
        removedCommunities += rep.removedCommunities;
        if (rep.rateLimited) rateLimited = true;
      } catch (err: any) {
        if (this.isRateOverlimitError(err)) {
          rateLimited = true;
        } else {
          throw err;
        }
      }
      if (connected.length > 1) {
        await new Promise((r) => setTimeout(r, 800));
      }
    }

    const realTotalGroups = await groupsRepository.countTenantGroups(tenantId).catch(() => 0);

    if (rateLimited) {
      if (chipsSynced === 0 && realTotalGroups === 0) {
        throw new Error(
          'WhatsApp aplicou limite temporário (rate-overlimit) na consulta de grupos. Aguarde cerca de 60 segundos e tente novamente.'
        );
      }
      return {
        chipsSynced,
        totalGroups: realTotalGroups,
        addedGroups,
        updatedGroups,
        removedGroups,
        removedCommunities,
        rateLimited: true,
        warning:
          'WhatsApp aplicou limite temporário (rate-overlimit). Exibindo os grupos já sincronizados; aguarde ~60s para nova atualização completa.',
      };
    }

    return {
      chipsSynced,
      totalGroups: realTotalGroups,
      addedGroups,
      updatedGroups,
      removedGroups,
      removedCommunities,
    };
  }

  public async syncGroupsForInstance(
    instanceId: string,
    options?: { silentRateLimit?: boolean }
  ): Promise<number> {
    const rep = await this.syncGroupsWithReport(instanceId, options);
    return rep.totalGroups;
  }

  public async syncGroupsWithReport(
    instanceId: string,
    options?: { silentRateLimit?: boolean }
  ): Promise<SyncGroupsReport> {
    const existingFlight = this.syncInFlight.get(instanceId);
    if (existingFlight) {
      return existingFlight;
    }

    const promise = this.executeSyncGroupsForInstance(instanceId, options).finally(() => {
      this.syncInFlight.delete(instanceId);
    });
    this.syncInFlight.set(instanceId, promise);
    return promise;
  }

  private async executeSyncGroupsForInstance(
    instanceId: string,
    options?: { silentRateLimit?: boolean }
  ): Promise<SyncGroupsReport> {
    const rt = await this.getRuntimeState(instanceId);
    if (!rt ||!rt.sock || rt.status!== 'connected') {
      throw new Error('Este chip não está conectado no momento.');
    }

    const now = Date.now();
    const cooldownUntil = this.groupSyncCooldownUntil.get(instanceId) || 0;
    if (now < cooldownUntil) {
      const secs = Math.max(1, Math.ceil((cooldownUntil - now) / 1000));
      if (options?.silentRateLimit) {
        const cached = await groupsRepository.countTenantGroups(rt.tenantId).catch(() => 0);
        return {
          totalGroups: cached,
          addedGroups: 0,
          updatedGroups: 0,
          removedGroups: 0,
          removedCommunities: 0,
          adminGroups: 0,
          communitiesCount: 0,
          rateLimited: true,
        };
      }
      throw new Error(
        `WhatsApp em resfriamento anti-rate-limit (rate-overlimit). Aguarde ${secs}s antes de sincronizar novamente.`
      );
    }

    this.suppressGroupSyncEventsUntil.set(instanceId, now + 8000);
    let groupsObj: any;
    try {
      groupsObj = await rt.sock.groupFetchAllParticipating();
    } catch (err: any) {
      if (this.isRateOverlimitError(err)) {
        this.groupSyncCooldownUntil.set(instanceId, Date.now() + 60_000);
        if (options?.silentRateLimit) {
          const cached = await groupsRepository.countTenantGroups(rt.tenantId).catch(() => 0);
          return {
            totalGroups: cached,
            addedGroups: 0,
            updatedGroups: 0,
            removedGroups: 0,
            removedCommunities: 0,
            adminGroups: 0,
            communitiesCount: 0,
            rateLimited: true,
          };
        }
        throw new Error(
          'WhatsApp retornou limite temporário (rate-overlimit). Aguarde ~60 segundos e tente novamente.'
        );
      }
      throw err;
    }

    this.lastGroupSyncAt.set(instanceId, Date.now());
    this.suppressGroupSyncEventsUntil.set(instanceId, Date.now() + 5000);
    const groups = (Object.values(groupsObj || {}) as any[]).filter((g) => g?.id && g.id.endsWith('@g.us'));
    const activeGroupJids = new Set<string>(groups.map((g) => String(g.id)));
    const myPhone = rt.userPhone || cleanJidDigits(rt.sock.user?.id || rt.sock.authState?.creds?.me?.id);
    const myLid = cleanJidDigits(rt.userLid || rt.sock.user?.lid || rt.sock.authState?.creds?.me?.lid);

    // Instâncias válidas do workspace (para limpar referências a chips antigos já excluídos)
    const tenantInstances = await instancesRepository.listByTenantOrdered(rt.tenantId).catch(() => []);
    const validInstanceIds = new Set<string>(tenantInstances.map((i: any) => String(i.id)));
    validInstanceIds.add(rt.id);

    // 1. Mapeia e cria/atualiza automaticamente Comunidades reais do WhatsApp
    const parentCommunityMap = new Map<string, string>(); // wa_parent_jid -> communities.id
    const existingCommRows = await groupsRepository.listCommunitiesByParent(rt.tenantId);
    for (const c of existingCommRows) {
      if (c.wa_parent_jid) {
        parentCommunityMap.set(c.wa_parent_jid, c.id);
      }
    }

    const communityCandidates = new Map<string, { subject?: string; desc?: string }>();
    for (const g of groups) {
      if (g.isCommunity) {
        communityCandidates.set(g.id, { subject: g.subject, desc: g.desc });
      } else if (g.linkedParent && !communityCandidates.has(g.linkedParent)) {
        communityCandidates.set(g.linkedParent, {});
      }
    }

    for (const [waParentJid, info] of communityCandidates.entries()) {
      const resolvedName = String(info.subject || `Comunidade ${waParentJid.split('@')[0].slice(-6)}`).slice(0, 175);
      let commId = parentCommunityMap.get(waParentJid);
      if (!commId) {
        commId = uuidv4();
        await groupsRepository.insertSyncedCommunity({
          id: commId,
          tenantId: rt.tenantId,
          waParentJid,
          name: resolvedName,
          description: info.desc || null,
        });
        parentCommunityMap.set(waParentJid, commId);
      } else if (info.subject) {
        await groupsRepository.updateSyncedCommunity({
          id: commId,
          tenantId: rt.tenantId,
          name: resolvedName,
          description: info.desc || null,
        });
      }
    }

    // 2. Carrega participações prévias de outros chips para consolidar multi-chip E reconciliar grupos que o chip saiu
    const existingGroupRows = await groupsRepository.listExistingGroupsForSync(rt.tenantId);
    const existingByJid = new Map<
      string,
      {
        communityId: string | null;
        waParentJid: string | null;
        assignedInstanceId: string | null;
        chips: any[];
      }
    >();
    for (const row of existingGroupRows) {
      let chips: any[] = [];
      try {
        chips = JSON.parse(row.participating_instances_json || '[]');
      } catch {}
      existingByJid.set(row.group_jid, {
        communityId: row.community_id || null,
        waParentJid: row.wa_parent_jid || null,
        assignedInstanceId: row.assigned_instance_id || null,
        chips: Array.isArray(chips) ? chips : [],
      });
    }

    let adminGroups = 0;
    let addedGroups = 0;
    let updatedGroups = 0;

    for (const g of groups) {
      let botIsAdmin = false;
      let botRole: 'OWNER' | 'ADMIN' | 'MEMBER' = 'MEMBER';
      let adminsCount = 0;

      for (const p of g.participants || []) {
        const pRole = p.admin;
        if (pRole === 'admin' || pRole === 'superadmin') adminsCount++;
        const pDigits = cleanJidDigits(p.id);
        const pPhone = p.phoneNumber ? String(p.phoneNumber).replace(/\D/g, '') : '';
        if (p.id?.includes('@lid') && pPhone) {
          jidResolver.recordMapping({
            tenantId: rt.tenantId,
            lid: p.id,
            phoneNumber: pPhone,
          }).catch(() => {});
        }
        const isMe =
          (myPhone && (pDigits === myPhone || pPhone === myPhone)) ||
          (myLid && pDigits === myLid);
        if (isMe) {
          if (!rt.userLid && p.id?.includes('@lid')) {
            const lidDigits = cleanJidDigits(p.id);
            if (lidDigits) {
              rt.userLid = `${lidDigits}@lid`;
              instancesRepository.updateLid(rt.id, rt.userLid).catch(() => {});
            }
          }
          if (myPhone && p.id?.includes('@lid')) {
            jidResolver
              .recordMapping({
                tenantId: rt.tenantId,
                lid: p.id,
                phoneJid: `${myPhone}@s.whatsapp.net`,
                pushName: rt.userName || null,
              })
              .catch(() => {});
          }
          if (pRole === 'admin' || pRole === 'superadmin') {
            botIsAdmin = true;
            botRole = pRole === 'superadmin' ? 'OWNER' : 'ADMIN';
          }
        }
      }
      if (botIsAdmin) adminGroups++;

      const waParentJid: string | null = g.isCommunity ? g.id : g.linkedParent || null;
      const syncedCommId = waParentJid ? parentCommunityMap.get(waParentJid) || null : null;
      const existingInfo = existingByJid.get(g.id);
      if (existingInfo) updatedGroups++;
      else addedGroups++;

      // Se o grupo era vinculado a uma comunidade sincronizada do WhatsApp e saiu dela, desvincula; se era comunidade manual, preserva!
      const detachedFromWaCommunity = Boolean(!waParentJid && existingInfo?.waParentJid);
      const effectiveCommunityId = syncedCommId || (detachedFromWaCommunity ? null : existingInfo?.communityId || null);

      const prevChips = (existingInfo?.chips || []).filter(
        (c: any) => c?.instanceId && c.instanceId !== rt.id && validInstanceIds.has(String(c.instanceId))
      );
      const nextChips = [
        ...prevChips,
        {
          instanceId: rt.id,
          instanceName: rt.name,
          role: rt.role,
          botRole,
          isAdmin: botIsAdmin,
        },
      ];
      const nextChipIds = nextChips.map((c: any) => String(c.instanceId)).filter(Boolean);
      this.groupParticipatingChips.set(`${rt.tenantId}:${g.id}`, nextChipIds);

      const anyChipAdmin = nextChips.some((c: any) => c.isAdmin);
      const effectiveRole: 'OWNER' | 'ADMIN' | 'MEMBER' =
        botRole === 'OWNER' || nextChips.some((c: any) => c.botRole === 'OWNER')
          ? 'OWNER'
          : anyChipAdmin
          ? 'ADMIN'
          : 'MEMBER';

      const currentAssignedStillInGroup =
        existingInfo?.assignedInstanceId && nextChipIds.includes(existingInfo.assignedInstanceId);

      const defaultCfgJson = JSON.stringify(createDefaultGroupConfig());
      await groupsRepository.upsertSyncedGroup({
        tenantId: rt.tenantId,
        groupJid: g.id,
        communityId: effectiveCommunityId,
        waParentJid,
        clearCommunityIfDetached: detachedFromWaCommunity,
        isCommunity: Boolean(g.isCommunity),
        isCommunityAnnounce: Boolean(g.isCommunityAnnounce),
        name: String(g.subject || 'Grupo Sem Nome').slice(0, 250),
        description: g.desc || '',
        participantsCount: Array.isArray(g.participants) ? g.participants.length : 0,
        adminsCount,
        assignedInstanceId: rt.id,
        forceAssignedInstance: !currentAssignedStillInGroup,
        botIsAdmin: anyChipAdmin,
        botRole: effectiveRole,
        isLocked: Boolean(g.announce),
        participatingInstancesJson: JSON.stringify(nextChips),
        defaultConfigJson: defaultCfgJson,
      });
    }

    // 3. RECONCILIAÇÃO / LIMPEZA: remove este chip dos grupos que não vieram mais do WhatsApp e apaga grupos dos quais nenhum chip participa mais!
    const groupJidsToDelete: string[] = [];
    for (const row of existingGroupRows) {
      if (activeGroupJids.has(row.group_jid)) continue;

      let prevChips: any[] = [];
      try {
        const parsed = JSON.parse(row.participating_instances_json || '[]');
        if (Array.isArray(parsed)) prevChips = parsed;
      } catch {}

      const remainingChips = prevChips.filter(
        (c: any) => c?.instanceId && String(c.instanceId) !== rt.id && validInstanceIds.has(String(c.instanceId))
      );

      if (remainingChips.length === 0) {
        groupJidsToDelete.push(row.group_jid);
        this.groupParticipatingChips.delete(`${rt.tenantId}:${row.group_jid}`);
      } else {
        const remIds = remainingChips.map((c: any) => String(c.instanceId));
        this.groupParticipatingChips.set(`${rt.tenantId}:${row.group_jid}`, remIds);
        const anyAdmin = remainingChips.some((c: any) => Boolean(c.isAdmin));
        const nextRole: 'OWNER' | 'ADMIN' | 'MEMBER' = remainingChips.some((c: any) => c.botRole === 'OWNER')
          ? 'OWNER'
          : anyAdmin
          ? 'ADMIN'
          : 'MEMBER';
        const nextAssigned =
          row.assigned_instance_id && remIds.includes(row.assigned_instance_id)
            ? row.assigned_instance_id
            : remIds[0] || null;
        await groupsRepository.updateGroupParticipationAfterChipLeft({
          tenantId: rt.tenantId,
          groupJid: row.group_jid,
          participatingInstancesJson: JSON.stringify(remainingChips),
          botIsAdmin: anyAdmin,
          botRole: nextRole,
          assignedInstanceId: nextAssigned,
        });
      }
    }

    const removedGroups = await groupsRepository.deleteGroupsByJids(rt.tenantId, groupJidsToDelete);
    const removedCommunities = await groupsRepository.deleteEmptySyncedCommunities(
      rt.tenantId,
      Array.from(communityCandidates.keys())
    );

    realtimeHub.emit(rt.tenantId, 'groups_synced', {
      instanceId: rt.id,
      instanceName: rt.name,
      count: groups.length,
      addedGroups,
      updatedGroups,
      removedGroups,
      removedCommunities,
      communitiesCount: communityCandidates.size,
      adminGroups,
    });

    const pruneSummary =
      removedGroups > 0 || removedCommunities > 0
        ? ` | Removidos: ${removedGroups} grupo(s) saído(s)${removedCommunities > 0 ? ` e ${removedCommunities} comunidade(s) vazia(s)` : ''}`
        : '';

    await logService.record({
      tenantId: rt.tenantId,
      instanceId: rt.id,
      category: 'connection',
      severity: 'info',
      title: `Sincronização concluída: ${groups.length} grupo(s) ativo(s) (+${addedGroups} novo(s), ${adminGroups} Admin)${pruneSummary} pelo chip "${rt.name}"`,
      actionTaken: 'groups_synced',
      details: {
        count: groups.length,
        addedGroups,
        updatedGroups,
        removedGroups,
        removedCommunities,
        communitiesCount: communityCandidates.size,
        adminGroups,
      },
    });

    // Verifica e aprova solicitações de entrada pendentes imediatamente após sincronizar grupos
    setTimeout(() => {
      this.reconcilePendingJoinRequestsForInstance(rt.id).catch((err) => {
        console.warn('[WhatsAppSessionManager] Falha ao reconciliar solicitações pendentes:', err?.message || err);
      });
    }, 2500);

    return {
      totalGroups: groups.length,
      addedGroups,
      updatedGroups,
      removedGroups,
      removedCommunities,
      adminGroups,
      communitiesCount: communityCandidates.size,
    };
  }

  public async pruneChipFromGroup(
    tenantId: string,
    instanceId: string,
    groupJid: string
  ): Promise<{ removedGroup: boolean; removedCommunities: number }> {
    const row = await groupsRepository.findGroupForChipPrune(tenantId, groupJid).catch(() => null);
    if (!row) return { removedGroup: false, removedCommunities: 0 };

    const tenantInstances = await instancesRepository.listByTenantOrdered(tenantId).catch(() => []);
    const validInstanceIds = new Set<string>(tenantInstances.map((i: any) => String(i.id)));

    let prevChips: any[] = [];
    try {
      const parsed = JSON.parse(row.participating_instances_json || '[]');
      if (Array.isArray(parsed)) prevChips = parsed;
    } catch {}

    const remainingChips = prevChips.filter(
      (c: any) => c?.instanceId && String(c.instanceId) !== instanceId && validInstanceIds.has(String(c.instanceId))
    );

    if (remainingChips.length === 0) {
      await groupsRepository.deleteGroupsByJids(tenantId, [groupJid]);
      this.groupParticipatingChips.delete(`${tenantId}:${groupJid}`);
      const removedCommunities = await groupsRepository.deleteEmptySyncedCommunities(tenantId, []).catch(() => 0);
      realtimeHub.emit(tenantId, 'groups_synced', {
        instanceId,
        removedGroups: 1,
        removedCommunities,
        reason: 'bot_left_group',
      });
      await logService
        .record({
          tenantId,
          instanceId,
          category: 'connection',
          severity: 'info',
          groupJid,
          groupName: row.name,
          title: `Grupo "${row.name}" removido automaticamente do painel (chip saiu/removido no WhatsApp)`,
          actionTaken: 'group_pruned_on_leave',
        })
        .catch(() => {});
      return { removedGroup: true, removedCommunities };
    }

    const remIds = remainingChips.map((c: any) => String(c.instanceId));
    this.groupParticipatingChips.set(`${tenantId}:${groupJid}`, remIds);
    const anyAdmin = remainingChips.some((c: any) => Boolean(c.isAdmin));
    const nextRole: 'OWNER' | 'ADMIN' | 'MEMBER' = remainingChips.some((c: any) => c.botRole === 'OWNER')
      ? 'OWNER'
      : anyAdmin
      ? 'ADMIN'
      : 'MEMBER';
    const nextAssigned =
      row.assigned_instance_id && remIds.includes(row.assigned_instance_id)
        ? row.assigned_instance_id
        : remIds[0] || null;
    await groupsRepository.updateGroupParticipationAfterChipLeft({
      tenantId,
      groupJid,
      participatingInstancesJson: JSON.stringify(remainingChips),
      botIsAdmin: anyAdmin,
      botRole: nextRole,
      assignedInstanceId: nextAssigned,
    });
    realtimeHub.emit(tenantId, 'groups_synced', { instanceId, reason: 'chip_left_group' });
    return { removedGroup: false, removedCommunities: 0 };
  }

  public async cleanupDeletedInstanceGroups(tenantId: string, deletedInstanceId: string): Promise<number> {
    this.instances.delete(deletedInstanceId);
    const existingRows = await groupsRepository.listExistingGroupsForSync(tenantId).catch(() => []);
    const tenantInstances = await instancesRepository.listByTenantOrdered(tenantId).catch(() => []);
    const validInstanceIds = new Set<string>(tenantInstances.map((i: any) => String(i.id)));

    const toDelete: string[] = [];
    for (const row of existingRows) {
      let prevChips: any[] = [];
      try {
        const parsed = JSON.parse(row.participating_instances_json || '[]');
        if (Array.isArray(parsed)) prevChips = parsed;
      } catch {}

      const hadDeleted =
        row.assigned_instance_id === deletedInstanceId ||
        prevChips.some((c: any) => String(c?.instanceId) === deletedInstanceId);
      if (!hadDeleted) continue;

      const remaining = prevChips.filter(
        (c: any) => c?.instanceId && String(c.instanceId) !== deletedInstanceId && validInstanceIds.has(String(c.instanceId))
      );
      if (remaining.length === 0) {
        toDelete.push(row.group_jid);
        this.groupParticipatingChips.delete(`${tenantId}:${row.group_jid}`);
      } else {
        const remIds = remaining.map((c: any) => String(c.instanceId));
        this.groupParticipatingChips.set(`${tenantId}:${row.group_jid}`, remIds);
        const anyAdmin = remaining.some((c: any) => Boolean(c.isAdmin));
        const nextRole: 'OWNER' | 'ADMIN' | 'MEMBER' = remaining.some((c: any) => c.botRole === 'OWNER')
          ? 'OWNER'
          : anyAdmin
          ? 'ADMIN'
          : 'MEMBER';
        await groupsRepository.updateGroupParticipationAfterChipLeft({
          tenantId,
          groupJid: row.group_jid,
          participatingInstancesJson: JSON.stringify(remaining),
          botIsAdmin: anyAdmin,
          botRole: nextRole,
          assignedInstanceId: remIds[0] || null,
        });
      }
    }

    const removed = await groupsRepository.deleteGroupsByJids(tenantId, toDelete);
    await groupsRepository.deleteEmptySyncedCommunities(tenantId, []).catch(() => 0);
    if (removed > 0 || toDelete.length > 0) {
      realtimeHub.emit(tenantId, 'groups_synced', { removedGroups: removed, reason: 'instance_deleted' });
    }
    return removed;
  }

  /**
   * AUTO-SUSTENTACAO MULTI-CHIP:
   * O Chip Principal convida/adiciona o novo chip nos grupos onde é admin e promove ele a administrador!
   */
  public async syncSecondaryChipToGroups(params: {
    tenantId: string;
    workerInstanceId: string;
    groupJids?: string[];
  }): Promise<{ total: number; invited: number; promoted: number; failed: number; results: any[] }> {
    const worker = await this.getRuntimeState(params.workerInstanceId);
    if (!worker || worker.tenantId!== params.tenantId || worker.status!== 'connected' ||!worker.sock) {
      throw new Error('O chip secundário precisa estar conectado antes da auto-sincronização.');
    }

    const allInstances = Array.from(this.instances.values()).filter(
      (i) => i.tenantId === params.tenantId && i.status === 'connected' && i.sock && i.id!== worker.id
    );
    const primary = allInstances.find((i) => i.role === 'PRIMARY') || allInstances[0];
    if (!primary) {
      throw new Error('Nenhum Chip Principal (ou outro chip admin) conectado para convidar e promover este chip.');
    }

    const workerPhone = worker.userPhone || cleanJidDigits(worker.sock.user?.id);
    const workerLidDigits = cleanJidDigits(worker.userLid || worker.sock.user?.lid || worker.sock.authState?.creds?.me?.lid);
    if (!workerPhone) {
      throw new Error('Não foi possível identificar o número do chip secundário.');
    }
    const workerJid = `${workerPhone}@s.whatsapp.net`;

    const primaryGroupsObj = await primary.sock.groupFetchAllParticipating();
    const primaryPhone = primary.userPhone || cleanJidDigits(primary.sock.user?.id);
    const primaryLidDigits = cleanJidDigits(primary.userLid || primary.sock.user?.lid || primary.sock.authState?.creds?.me?.lid);

    const candidateGroups = Object.values(primaryGroupsObj || {}).filter((g: any) => {
      if (!g?.id ||!g.id.endsWith('@g.us')) return false;
      if (params.groupJids && params.groupJids.length > 0 &&!params.groupJids.includes(g.id)) {
        return false;
      }
      return (g.participants || []).some((p: any) => {
        const isPrimary =
          (primaryPhone && (cleanJidDigits(p.id) === primaryPhone || (p.phoneNumber && cleanJidDigits(p.phoneNumber) === primaryPhone))) ||
          (primaryLidDigits && cleanJidDigits(p.id) === primaryLidDigits);
        return isPrimary && (p.admin === 'admin' || p.admin === 'superadmin');
      });
    }) as any[];

    let invited = 0;
    let promoted = 0;
    let failed = 0;
    const results: any[] = [];

    for (let idx = 0; idx < candidateGroups.length; idx++) {
      const g = candidateGroups[idx];
      let stepStatus = 'ok';
      let stepDetail = '';

      try {
        const existingParticipant = (g.participants || []).find((p: any) => {
          const pDig = cleanJidDigits(p.id);
          const pPh = p.phoneNumber ? cleanJidDigits(p.phoneNumber) : '';
          return pDig === workerPhone || pPh === workerPhone || (workerLidDigits && pDig === workerLidDigits);
        });

        let targetParticipantId = existingParticipant?.id || workerJid;

        if (!existingParticipant) {
          // Tenta adicionar diretamente pelo Chip Principal
          let joined = false;
          try {
            const addRes = await primary.sock.groupParticipantsUpdate(g.id, [workerJid], 'add');
            const status = Number(addRes?.[0]?.status || 200);
            if (status < 400) {
              joined = true;
              invited++;
              stepDetail = 'Adicionado diretamente pelo Chip Principal';
            }
          } catch {}

          // Fallback inteligente: gera invite code e o novo chip aceita sozinho!
          if (!joined) {
            const code = await primary.sock.groupInviteCode(g.id);
            if (code) {
              await worker.sock.groupAcceptInvite(code);
              joined = true;
              invited++;
              stepDetail = 'Entrou via link de convite gerado automaticamente';
              await new Promise((r) => setTimeout(r, 1500));
            }
          }
        }

        const alreadyAdmin =
          existingParticipant && (existingParticipant.admin === 'admin' || existingParticipant.admin === 'superadmin');
        if (!alreadyAdmin) {
          await primary.sock.groupParticipantsUpdate(g.id, [targetParticipantId], 'promote');
          promoted++;
          stepDetail += (stepDetail ? ' + ' : '') + 'Promovido a Administrador';
        } else {
          stepDetail = 'Já era administrador neste grupo';
        }
      } catch (err: any) {
        failed++;
        stepStatus = 'error';
        stepDetail = err?.message || 'Erro ao adicionar/promover';
      }

      results.push({ groupJid: g.id, groupName: g.subject, status: stepStatus, detail: stepDetail });

      realtimeHub.emit(params.tenantId, 'multi_chip_sync', {
        workerId: worker.id,
        current: idx + 1,
        total: candidateGroups.length,
        groupName: g.subject,
        status: stepStatus,
        detail: stepDetail,
      });

      // Delay anti-ban entre grupos
      if (idx < candidateGroups.length - 1) {
        await new Promise((r) => setTimeout(r, 2500));
      }
    }

    await this.syncGroupsForInstance(worker.id).catch(() => {});

    await logService.record({
      tenantId: params.tenantId,
      instanceId: worker.id,
      category: 'multi_chip',
      severity: failed > 0 ? 'warn' : 'action',
      title: `Auto-Sustentação Multi-Chip: "${worker.name}" sincronizado em ${candidateGroups.length} grupo(s)`,
      actionTaken: 'multi_chip_auto_promote',
      details: { primaryChip: primary.name, workerChip: worker.name, invited, promoted, failed, results },
    });

    return { total: candidateGroups.length, invited, promoted, failed, results };
  }

  private extractMessageTimestampDate(rawTs: any): Date {
    const num =
      typeof rawTs === 'number'
        ? rawTs
        : typeof rawTs?.toNumber === 'function'
        ? rawTs.toNumber()
        : Number(rawTs);
    if (!Number.isFinite(num) || num <= 0) return new Date();
    const ms = num > 1e12 ? num : num * 1000;
    return new Date(ms);
  }

  private extractHistoryEntryFromMessage(rawMsg: any): {
    messageType: string;
    messageText: string;
  } | null {
    if (!rawMsg?.message) return null;
    if (rawMsg.messageStubType) return null;

    const { content, text } = extractBaileysMessageContent(rawMsg.message);
    if (!content || typeof content !== 'object') return null;
    if (
      content.protocolMessage ||
      content.reactionMessage ||
      content.encReactionMessage ||
      content.senderKeyDistributionMessage ||
      content.messageHistoryBundle ||
      content.messageHistoryNotice
    ) {
      return null;
    }

    const cleanText = String(text || '').trim();
    if (cleanText) {
      if (
        cleanText.startsWith('[HISTORICO]') ||
        cleanText.startsWith('[HISTÓRICO]') ||
        cleanText.startsWith('[SISTEMA]') ||
        /^[!/.][a-zA-ZÀ-ÿ0-9_-]+/.test(cleanText)
      ) {
        return null;
      }
      return { messageType: 'text', messageText: cleanText.slice(0, 1000) };
    }

    if (content.imageMessage) return { messageType: 'image', messageText: '[Imagem enviada no grupo]' };
    if (content.videoMessage) return { messageType: 'video', messageText: '[Vídeo enviado no grupo]' };
    if (content.audioMessage) return { messageType: 'audio', messageText: '[Áudio enviado no grupo]' };
    if (content.documentMessage || content.documentWithCaptionMessage) {
      return { messageType: 'document', messageText: '[Documento enviado no grupo]' };
    }
    if (content.stickerMessage) return { messageType: 'sticker', messageText: '[Figurinha]' };
    const pollName =
      content.pollCreationMessage?.name ||
      content.pollCreationMessageV2?.name ||
      content.pollCreationMessageV3?.name;
    if (pollName) {
      return { messageType: 'poll', messageText: `[Enquete] ${String(pollName).slice(0, 300)}` };
    }
    return null;
  }

  private updateGroupHistoryAnchor(tenantId: string, groupJid: string, msg: any): void {
    const keyId = msg?.key?.id;
    if (!keyId || !groupJid) return;
    const tsMs = this.extractMessageTimestampDate(msg?.messageTimestamp).getTime();
    const mapKey = `${tenantId}:${groupJid}`;
    const existing = this.groupHistoryAnchors.get(mapKey);
    if (!existing || tsMs <= existing.timestampMs) {
      this.groupHistoryAnchors.set(mapKey, {
        key: {
          remoteJid: groupJid,
          fromMe: Boolean(msg.key?.fromMe),
          id: String(keyId),
          participant: msg.key?.participant || undefined,
        },
        timestampMs: tsMs,
      });
    }

    if (
      msg?.message &&
      !msg.messageStubType &&
      !msg.message.protocolMessage &&
      !msg.message.reactionMessage &&
      !msg.message.encReactionMessage &&
      !msg.message.senderKeyDistributionMessage &&
      !msg.message.messageHistoryBundle &&
      !msg.message.messageHistoryNotice
    ) {
      const list = this.groupRawMessagesBuffer.get(mapKey) || [];
      if (!list.some((m) => m?.key?.id === keyId)) {
        list.push({
          key: {
            remoteJid: groupJid,
            fromMe: Boolean(msg.key?.fromMe),
            id: String(keyId),
            participant: msg.key?.participant || msg.participant || undefined,
          },
          message: msg.message,
          messageTimestamp: Math.floor(tsMs / 1000),
          pushName: msg.pushName || undefined,
          participant: msg.key?.participant || msg.participant || undefined,
        });
        list.sort((a, b) => Number(a.messageTimestamp || 0) - Number(b.messageTimestamp || 0));
        if (list.length > 50) {
          list.splice(0, list.length - 50);
        }
        this.groupRawMessagesBuffer.set(mapKey, list);
      }
    }
  }

  private async persistGroupRecentMessage(params: {
    tenantId: string;
    groupJid: string;
    messageId?: string | null;
    senderJid?: string | null;
    senderName: string;
    messageType: string;
    messageText: string;
    createdAt?: Date;
  }): Promise<void> {
    const cleanText = String(params.messageText || '').trim();
    if (!cleanText) return;
    const msgId = params.messageId ? String(params.messageId).slice(0, 110) : null;
    const createdAt = params.createdAt || new Date();
    await groupsRepository
      .insertRecentMessage({
        tenantId: params.tenantId,
        groupJid: params.groupJid,
        messageId: msgId,
        senderJid: params.senderJid || null,
        senderName: String(params.senderName || 'Membro').slice(0, 175),
        messageType: params.messageType || 'text',
        messageText: cleanText.slice(0, 1000),
        createdAt,
      })
      .catch((err) => {
        console.warn('[WhatsAppSessionManager] Erro ao gravar histórico recente:', err?.message || err);
      });
  }

  private async trimGroupRecentMessages(tenantId: string, groupJid: string): Promise<void> {
    await groupsRepository.trimRecentMessages(tenantId, groupJid, 50).catch(() => {});
  }

  public async handleHistorySync(rt: InstanceRuntime, hist: any): Promise<void> {
    try {
      if (Array.isArray(hist?.lidPnMappings)) {
        for (const m of hist.lidPnMappings) {
          if (m?.lid && m?.pn) {
            await jidResolver
              .recordMapping({
                tenantId: rt.tenantId,
                lid: String(m.lid),
                phoneJid: String(m.pn),
              })
              .catch(() => {});
          }
        }
      }

      const rawMessages: any[] = Array.isArray(hist?.messages) ? hist.messages : [];
      if (!rawMessages.length) return;

      const byGroup = new Map<string, any[]>();
      for (const msg of rawMessages) {
        const remoteJid = msg?.key?.remoteJid || '';
        if (!remoteJid.endsWith('@g.us')) continue;
        this.updateGroupHistoryAnchor(rt.tenantId, remoteJid, msg);
        const list = byGroup.get(remoteJid) || [];
        list.push(msg);
        byGroup.set(remoteJid, list);
      }

      for (const [groupJid, msgs] of byGroup.entries()) {
        const recentSlice = msgs
          .slice()
          .sort(
            (a, b) =>
              this.extractMessageTimestampDate(b?.messageTimestamp).getTime() -
              this.extractMessageTimestampDate(a?.messageTimestamp).getTime()
          )
          .slice(0, 35)
          .reverse();

        let savedCount = 0;
        for (const msg of recentSlice) {
          const entry = this.extractHistoryEntryFromMessage(msg);
          if (!entry) continue;
          const senderJid =
            msg?.key?.participant ||
            msg?.participant ||
            (msg?.key?.fromMe && rt.userPhone ? `${rt.userPhone}@s.whatsapp.net` : '');
          const phoneCandidate = msg?.key?.participantAlt || msg?.key?.participantPn || senderJid;
          if (senderJid) {
            await jidResolver
              .recordMapping({
                tenantId: rt.tenantId,
                lid: senderJid.includes('@lid') ? senderJid : null,
                phoneJid: phoneCandidate?.includes('@s.whatsapp.net') ? phoneCandidate : null,
                pushName: msg?.pushName || null,
              })
              .catch(() => {});
          }
          const senderName =
            msg?.pushName ||
            (msg?.key?.fromMe ? rt.userName || 'Admin / Bot' : '') ||
            cleanJidDigits(senderJid) ||
            'Membro';

          await this.persistGroupRecentMessage({
            tenantId: rt.tenantId,
            groupJid,
            messageId: msg?.key?.id || null,
            senderJid: senderJid || null,
            senderName,
            messageType: entry.messageType,
            messageText: entry.messageText,
            createdAt: this.extractMessageTimestampDate(msg?.messageTimestamp),
          });
          savedCount++;
        }

        if (savedCount > 0) {
          await this.trimGroupRecentMessages(rt.tenantId, groupJid);
        }
      }
    } catch (err: any) {
      console.warn('[WhatsAppSessionManager] Erro ao processar messaging-history.set:', err?.message || err);
    }
  }

  private markHistoryDeliveryKey(groupJid: string, memberJid: string): void {
    const digits = cleanJidDigits(memberJid) || memberJid;
    this.recentHistoryDelivery.set(`${groupJid}:${digits}`, Date.now());
  }

  private hasRecentHistoryDelivery(groupJid: string, memberJid: string): boolean {
    const digits = cleanJidDigits(memberJid) || memberJid;
    const ts = this.recentHistoryDelivery.get(`${groupJid}:${digits}`);
    if (!ts) return false;
    if (Date.now() - ts > 90_000) {
      this.recentHistoryDelivery.delete(`${groupJid}:${digits}`);
      return false;
    }
    return true;
  }

  public async sendRecentGroupHistoryToMember(params: {
    tenantId: string;
    instanceId: string;
    groupJid: string;
    targetJid: string;
    memberName?: string;
    limit?: number;
    force?: boolean;
  }): Promise<number> {
    const group = await getGroupRecord(params.tenantId, params.groupJid);
    const conn = this.resolveSocketForGroup(params.tenantId, params.groupJid, params.instanceId, 'native_history');
    if (!conn || !group) return 0;
    if (!params.force && group.config.autoSendHistoryOnJoin === false) return 0;

    const count = Math.max(3, Math.min(50, params.limit || group.config.historyMessagesCount || 25));
    const mapKey = `${params.tenantId}:${params.groupJid}`;
    let rawSlice = (this.groupRawMessagesBuffer.get(mapKey) || []).slice(-count);

    if (rawSlice.length === 0) {
      let rows = await groupsRepository.listRecentMessages(params.tenantId, params.groupJid, count).catch(() => []);

      if (rows.length === 0 && typeof conn.sock?.fetchMessageHistory === 'function') {
        const anchor = this.groupHistoryAnchors.get(mapKey);
        if (anchor?.key) {
          try {
            await conn.sock.fetchMessageHistory(count, anchor.key, anchor.timestampMs);
            await new Promise((r) => setTimeout(r, 1200));
            rows = await groupsRepository.listRecentMessages(params.tenantId, params.groupJid, count).catch(() => []);
          } catch {}
        }
      }

      if (rows.length > 0) {
        const orderedRows = [...rows].reverse();
        rawSlice = orderedRows.map((r, idx) => {
          const tsSec = Math.floor(new Date(r.created_at || Date.now()).getTime() / 1000);
          const partJid = normalizeMentionJid(r.sender_jid) || `${cleanJidDigits(r.sender_jid) || '550000000000'}@s.whatsapp.net`;
          return {
            key: {
              remoteJid: params.groupJid,
              fromMe: false,
              id: r.message_id ? String(r.message_id) : `HIST_${tsSec}_${idx}`,
              participant: partJid,
            },
            message: {
              conversation: String(r.message_text || ''),
            },
            messageTimestamp: tsSec,
            pushName: String(r.sender_name || 'Membro'),
            participant: partJid,
          };
        });
      }
    }

    if (rawSlice.length === 0) return 0;

    const receiverJid = params.targetJid.endsWith('@g.us')
      ? params.targetJid
      : normalizeMentionJid(params.targetJid) || params.targetJid;
    const oldestMessageTimestamp = Number(
      rawSlice[0]?.messageTimestamp || Math.floor(Date.now() / 1000) - 3600
    );
    const historyMeta: proto.Message.IMessageHistoryMetadata = {
      historyReceivers: receiverJid.endsWith('@g.us') ? [] : [receiverJid],
      oldestMessageTimestamp,
      messageCount: rawSlice.length,
    };

    let deliveredNative = false;
    let lastError: string | null = null;

    try {
      const historySyncPayload = proto.HistorySync.encode({
        syncType: proto.HistorySync.HistorySyncType.RECENT,
        conversations: [
          {
            id: params.groupJid,
            messages: rawSlice.map((m, idx) => ({
              message: m,
              msgOrderId: idx + 1,
            })),
          },
        ],
      }).finish();

      const compressedBuf = deflateSync(Buffer.from(historySyncPayload));

      if (
        typeof conn.sock?.waUploadToServer === 'function' &&
        typeof conn.sock?.relayMessage === 'function'
      ) {
        const enc = await encryptedStream(compressedBuf, 'md-msg-hist');
        try {
          const uploaded = await conn.sock.waUploadToServer(enc.encFilePath, {
            mediaType: 'md-msg-hist',
            fileEncSha256B64: enc.fileEncSha256.toString('base64'),
          });

          const bundleMsg: proto.IMessage = {
            messageHistoryBundle: {
              mimetype: 'application/x-protobuf',
              fileSha256: enc.fileSha256,
              mediaKey: enc.mediaKey,
              fileEncSha256: enc.fileEncSha256,
              directPath: uploaded.directPath,
              mediaKeyTimestamp: unixTimestampSeconds(),
              messageHistoryMetadata: historyMeta,
            },
          };

          await conn.sock.relayMessage(params.groupJid, bundleMsg, {
            messageId: generateMessageIDV2(conn.sock.user?.id),
          });

          await conn.sock
            .relayMessage(
              params.groupJid,
              {
                messageHistoryNotice: {
                  messageHistoryMetadata: historyMeta,
                },
              },
              {
                messageId: generateMessageIDV2(conn.sock.user?.id),
              }
            )
            .catch(() => {});

          deliveredNative = true;
        } finally {
          if (enc?.encFilePath) {
            fs.promises.unlink(enc.encFilePath).catch(() => {});
          }
          if (enc?.originalFilePath) {
            fs.promises.unlink(enc.originalFilePath).catch(() => {});
          }
        }
      } else if (typeof conn.sock?.relayMessage === 'function') {
        await conn.sock.relayMessage(
          params.groupJid,
          {
            messageHistoryBundle: {
              mimetype: 'application/x-protobuf',
              messageHistoryMetadata: historyMeta,
            },
            messageHistoryNotice: {
              messageHistoryMetadata: historyMeta,
            },
          },
          {
            messageId: generateMessageIDV2(conn.sock.user?.id),
          }
        );
        deliveredNative = true;
      } else if (typeof conn.sock?.sendMessage === 'function') {
        await conn.sock.sendMessage(params.groupJid, {
          messageHistoryNotice: {
            messageHistoryMetadata: historyMeta,
          },
        });
        deliveredNative = true;
      }
    } catch (err: any) {
      lastError = err?.message || String(err);
    }

    if (deliveredNative) {
      this.markHistoryDeliveryKey(params.groupJid, receiverJid);
      await logService.record({
        tenantId: params.tenantId,
        instanceId: conn.instanceId,
        category: 'presentation',
        severity: 'info',
        groupJid: params.groupJid,
        groupName: group.name,
        targetJid: receiverJid,
        targetName: params.memberName || receiverJid,
        title: `Histórico Recente Nativo do WhatsApp (${rawSlice.length} msgs) compartilhado no grupo para ${params.memberName || receiverJid}`,
        actionTaken: 'native_history_bundle_shared',
        details: { channel: 'whatsapp_native_bundle', count: rawSlice.length, receiverJid },
      });
      return rawSlice.length;
    }

    await logService.record({
      tenantId: params.tenantId,
      instanceId: conn.instanceId,
      category: 'presentation',
      severity: 'warn',
      groupJid: params.groupJid,
      groupName: group.name,
      targetJid: receiverJid,
      targetName: params.memberName || receiverJid,
      title: `Não foi possível enviar pacote de Histórico Nativo para ${params.memberName || receiverJid}`,
      actionTaken: 'native_history_bundle_failed',
      details: { error: lastError || 'Socket sem suporte a relayMessage' },
    });
    return 0;
  }

  private async isLiveBotAdminInGroup(rt: InstanceRuntime, groupJid: string): Promise<boolean> {
    try {
      if (!rt.sock || typeof rt.sock.groupMetadata !== 'function') return false;
      const meta = await rt.sock.groupMetadata(groupJid);
      const myPhone = rt.userPhone || cleanJidDigits(rt.sock.user?.id || rt.sock.authState?.creds?.me?.id);
      const myLid = cleanJidDigits(rt.userLid || rt.sock.user?.lid || rt.sock.authState?.creds?.me?.lid);
      for (const p of meta?.participants || []) {
        const isMe =
          (myPhone && (cleanJidDigits(p.id) === myPhone || cleanJidDigits(p.phoneNumber) === myPhone)) ||
          (myLid && cleanJidDigits(p.id) === myLid);
        if (isMe && (p.admin === 'admin' || p.admin === 'superadmin')) {
          await groupsRepository
            .markBotAdminInGroup(rt.tenantId, groupJid, p.admin === 'superadmin' ? 'OWNER' : 'ADMIN')
            .catch(() => {});
          return true;
        }
      }
    } catch {}
    return false;
  }

  private async processPendingJoinRequestCandidate(params: {
    rt: InstanceRuntime;
    groupJid: string;
    participantJid: string;
    participantPn?: string | null;
    pushName?: string | null;
    withHumanDelay?: boolean;
    skipResponsibilityCheck?: boolean;
  }): Promise<'approved' | 'rejected' | 'skipped'> {
    const { rt, groupJid, participantJid, participantPn, pushName, withHumanDelay, skipResponsibilityCheck } = params;
    const dedupDigits = cleanJidDigits(participantPn || participantJid) || participantJid;
    const dedupKey = `${groupJid}:${dedupDigits}`;
    const lastHandled = this.recentJoinHandled.get(dedupKey);
    if (lastHandled && Date.now() - lastHandled < 60_000) {
      return 'skipped';
    }

    if (participantPn || pushName) {
      await jidResolver
        .recordMapping({
          tenantId: rt.tenantId,
          lid: participantJid.includes('@lid') ? participantJid : null,
          phoneJid: participantPn || (participantJid.includes('@s.whatsapp.net') ? participantJid : null),
          phoneNumber: participantPn || undefined,
          pushName: pushName || null,
        })
        .catch(() => {});
    }

    const group = await getGroupRecord(rt.tenantId, groupJid);
    if (!group || !group.config.botEnabled) return 'skipped';
    if (
      !skipResponsibilityCheck &&
      !this.isResponsibleForGroup(
        rt,
        group.assignedInstanceId,
        `join_cand:${groupJid}:${participantJid}`,
        groupJid,
        'join_request'
      )
    )
      return 'skipped';

    const botAdmin = group.botIsAdmin || (await this.isLiveBotAdminInGroup(rt, groupJid));
    if (!botAdmin) return 'skipped';

    const op = await tenantService.isOperational(rt.tenantId);
    if (!op.allowed) return 'skipped';

    const bl = await blacklistService.checkMember({
      tenantId: rt.tenantId,
      groupJid,
      communityId: group.communityId,
      memberJid: participantPn || participantJid,
      groupConfig: group.config,
    });

    if (bl.blocked) {
      this.recentJoinHandled.set(dedupKey, Date.now());
      await (rt.sock as any).groupRequestParticipantsUpdate(groupJid, [participantJid], 'reject').catch(() => {});
      await logService.record({
        tenantId: rt.tenantId,
        instanceId: rt.id,
        category: 'blacklist',
        severity: 'action',
        groupJid,
        groupName: group.name,
        targetJid: participantJid,
        title: `Solicitação de entrada rejeitada automaticamente (${bl.entryType})`,
        actionTaken: 'join_request_rejected_bl',
        details: { reason: bl.reason, resolvedPhone: bl.resolvedPhone },
      });
      await x9Service
        .onGroupEvent({
          instanceId: rt.id,
          sock: rt.sock,
          group,
          eventType: 'join_rejected',
          detail: `Solicitação de entrada rejeitada automaticamente (${bl.entryType}): @${cleanJidDigits(participantPn || participantJid)}`,
          mentions: [participantJid],
        })
        .catch(() => {});
      return 'rejected';
    }

    if (!group.config.autoApproveJoinRequests) {
      return 'skipped';
    }

    this.recentJoinHandled.set(dedupKey, Date.now());
    if (withHumanDelay) {
      await new Promise((r) => setTimeout(r, 1200 + Math.floor(Math.random() * 1200)));
    }

    let approved = false;
    let lastStatus = 'unknown';
    const tryJids = Array.from(
      new Set([participantJid, participantPn].filter((x): x is string => Boolean(x)))
    );

    for (const jidToApprove of tryJids) {
      const updateRes = await (rt.sock as any)
        .groupRequestParticipantsUpdate(groupJid, [jidToApprove], 'approve')
        .catch((err: any) => {
          lastStatus = err?.message || 'exception';
          return null;
        });
      if (!updateRes) continue;
      if (Array.isArray(updateRes) && updateRes.length > 0) {
        const st = String(updateRes[0]?.status || '200');
        lastStatus = st;
        if (st === '200' || st === 'ok' || st === '201') {
          approved = true;
          break;
        }
      } else {
        // Alguns mocks ou respostas vazias retornam [] quando 200 OK
        approved = true;
        lastStatus = '200';
        break;
      }
    }

    if (!approved) {
      this.recentJoinHandled.delete(dedupKey);
      await logService.record({
        tenantId: rt.tenantId,
        instanceId: rt.id,
        category: 'presentation',
        severity: 'warn',
        groupJid,
        groupName: group.name,
        targetJid: participantJid,
        title: `Não foi possível aprovar solicitação automaticamente (status ${lastStatus})`,
        actionTaken: 'join_request_approve_failed',
        details: { participantJid, participantPn, status: lastStatus },
      });
      return 'skipped';
    }

    await logService.record({
      tenantId: rt.tenantId,
      instanceId: rt.id,
      category: 'presentation',
      severity: 'action',
      groupJid,
      groupName: group.name,
      targetJid: participantJid,
      title: `Solicitação de entrada aprovada automaticamente pelo bot em ${group.name}`,
      actionTaken: 'join_request_auto_approved',
    });

    await x9Service
      .onGroupEvent({
        instanceId: rt.id,
        sock: rt.sock,
        group,
        eventType: 'join_approved',
        detail: `Entrada de @${cleanJidDigits(participantPn || participantJid)} aprovada automaticamente no grupo *${group.name}*.`,
        mentions: [participantJid],
      })
      .catch(() => {});

    if (group.config.autoSendHistoryOnJoin !== false) {
      const targetForHistory = participantPn || participantJid;
      setTimeout(async () => {
        if (await botSafetyGuardService.isGloballyPaused(rt.tenantId).catch(() => false)) return;
        if (this.hasRecentHistoryDelivery(groupJid, targetForHistory)) return;
        this.sendRecentGroupHistoryToMember({
          tenantId: rt.tenantId,
          instanceId: rt.id,
          groupJid,
          targetJid: targetForHistory,
          memberName: pushName || cleanJidDigits(targetForHistory) || 'Membro',
          limit: group.config.historyMessagesCount || 25,
        }).catch(() => {});
      }, 2800);
    }

    return 'approved';
  }

  public async reconcilePendingJoinRequestsForInstance(instanceId: string): Promise<void> {
    const rt = this.instances.get(instanceId);
    if (!rt || rt.status !== 'connected' || !rt.sock) return;
    if (typeof (rt.sock as any).groupRequestParticipantsList !== 'function') return;
    if (await botSafetyGuardService.isGloballyPaused(rt.tenantId)) return;

    const op = await tenantService.isOperational(rt.tenantId);
    if (!op.allowed) return;

    const groupRows = await groupsRepository.listBotAdminGroups(rt.tenantId).catch(() => []);

    for (const row of groupRows) {
      if (
        !this.isResponsibleForGroup(
          rt,
          row.assigned_instance_id,
          `join_sweep:${row.group_jid}:${Math.floor(Date.now() / 10000)}`,
          row.group_jid,
          'join_sweep'
        )
      )
        continue;
      let cfg: any = {};
      try {
        cfg = JSON.parse(row.config_json || '{}');
      } catch {}
      if (cfg.botEnabled === false) continue;
      if (!cfg.autoApproveJoinRequests && !cfg.enforceGlobalBlacklist && !cfg.blockInternationalNumbers) {
        continue;
      }

      try {
        const pending = await (rt.sock as any).groupRequestParticipantsList(row.group_jid);
        if (Array.isArray(pending) && pending.length > 0) {
          for (const item of pending) {
            const pJid = typeof item === 'string' ? item : item?.jid || item?.id;
            const pPn = typeof item === 'object' ? item?.pn || item?.phone_number || item?.phoneNumber || null : null;
            if (!pJid) continue;
            await this.processPendingJoinRequestCandidate({
              rt,
              groupJid: row.group_jid,
              participantJid: String(pJid),
              participantPn: pPn ? String(pPn) : null,
              withHumanDelay: false,
              skipResponsibilityCheck: true,
            });
          }
        }
      } catch (err: any) {
        if (this.isRateOverlimitError(err)) {
          this.groupSyncCooldownUntil.set(instanceId, Date.now() + 60_000);
          break;
        }
      }

      await new Promise((r) => setTimeout(r, 250));
    }
  }

  public async reconcileAllPendingJoinRequests(): Promise<void> {
    const now = Date.now();
    for (const rt of this.instances.values()) {
      if (rt.status === 'connected' && rt.sock) {
        if (await botSafetyGuardService.isGloballyPaused(rt.tenantId)) continue;
        if (now < (this.groupSyncCooldownUntil.get(rt.id) || 0)) continue;
        const last = this.lastJoinReconcileAt.get(rt.id) || 0;
        if (now - last < 120_000) continue;
        this.lastJoinReconcileAt.set(rt.id, now);
        await this.reconcilePendingJoinRequestsForInstance(rt.id).catch(() => {});
      }
    }
  }

  private async handleJoinRequest(rt: InstanceRuntime, reqUpdate: any): Promise<void> {
    try {
      if (await botSafetyGuardService.isGloballyPaused(rt.tenantId)) return;
      const groupJid = reqUpdate?.id;
      const rawParticipant = reqUpdate?.participant;
      const participantJid =
        typeof rawParticipant === 'string'
          ? rawParticipant
          : rawParticipant?.id || rawParticipant?.jid || rawParticipant?.lid;
      const participantPn =
        reqUpdate?.participantPn ||
        (typeof rawParticipant === 'object' ? rawParticipant?.phoneNumber || rawParticipant?.pn : null) ||
        null;
      const action = reqUpdate?.action; // 'created' | 'revoked' | 'rejected'
      if (!groupJid || !participantJid) return;
      if (action && action !== 'created' && action !== 'add') return;

      const group = await getGroupRecord(rt.tenantId, groupJid);
      if (
        group &&
        group.config.botEnabled &&
        this.isResponsibleForGroup(
          rt,
          group.assignedInstanceId,
          `join_req:${groupJid}:${participantJid}`,
          groupJid,
          'join_request'
        )
      ) {
        webhookDispatcher
          .dispatch(rt.tenantId, 'member.join_request', {
            groupJid,
            groupName: group.name,
            participantJid,
            participantPn,
          })
          .catch(() => {});

        workflowEngine
          .triggerEvent(rt.tenantId, 'trigger.join_request', {
            instanceId: rt.id,
            groupJid,
            groupName: group.name,
            senderJid: participantJid,
            senderName: cleanJidDigits(participantPn || participantJid),
          })
          .catch(() => {});
      }

      await this.processPendingJoinRequestCandidate({
        rt,
        groupJid,
        participantJid,
        participantPn,
        withHumanDelay: true,
      });
    } catch (err: any) {
      console.error('[WhatsAppSessionManager] Erro em handleJoinRequest:', err?.message || err);
    }
  }

  private async handleParticipantsUpdate(rt: InstanceRuntime, update: any): Promise<void> {
    const { id: groupJid, action, participants } = update;
    if (!groupJid ||!groupJid.endsWith('@g.us') ||!Array.isArray(participants)) return;

    // Se o próprio chip saiu ou foi removido do grupo no WhatsApp, remove imediatamente do painel mesmo se o bot estiver pausado
    if (action === 'remove') {
      const myPhone = rt.userPhone || cleanJidDigits(rt.sock?.user?.id || rt.sock?.authState?.creds?.me?.id);
      const myLid = cleanJidDigits(rt.userLid || rt.sock?.user?.lid || rt.sock?.authState?.creds?.me?.lid);
      const botWasRemoved = participants.some((rawP: any) => {
        const pId = typeof rawP === 'string' ? rawP : rawP?.id || rawP?.jid || rawP?.lid || '';
        const pPhone = typeof rawP === 'object' ? cleanJidDigits(rawP?.phoneNumber || rawP?.pn || '') : '';
        const pDigits = cleanJidDigits(pId);
        return Boolean(
          (myPhone && (pDigits === myPhone || pPhone === myPhone)) ||
            (myLid && pDigits === myLid)
        );
      });
      if (botWasRemoved) {
        await this.pruneChipFromGroup(rt.tenantId, rt.id, groupJid).catch(() => {});
        return;
      }
    }

    const group = await getGroupRecord(rt.tenantId, groupJid);
    if (!group || !group.config.botEnabled) return;
    if (await botSafetyGuardService.isGloballyPaused(rt.tenantId)) return;
    const partKey = participants
      .map((p: any) => (typeof p === 'string' ? p : p?.id || p?.jid || p?.lid || ''))
      .join(',');
    if (
      !this.isResponsibleForGroup(
        rt,
        group.assignedInstanceId,
        `part:${groupJid}:${action}:${partKey}`,
        groupJid,
        action === 'add' ? 'welcome' : 'participant_update'
      )
    )
      return;

    const op = await tenantService.isOperational(rt.tenantId);
    if (!op.allowed) return;

    const tenantData = await tenantService.getById(rt.tenantId);
    const globalAdminGroupJid = tenantData?.tenant.globalSettings.globalAdminGroupJid || null;

    if (action === 'promote' || action === 'demote') {
      const targetJids = participants
        .map((p: any) => (typeof p === 'string' ? p : p?.id || p?.jid || p?.lid))
        .filter(Boolean);
      await x9Service.onParticipantRoleChange({
        instanceId: rt.id,
        sock: rt.sock,
        group,
        action,
        participants: targetJids,
        actorJid: update.author,
        globalAdminGroupJid,
      });

      const ep = group.config.extraProtections;
      const botJid = rt.sock?.user?.id ? `${String(rt.sock.user.id).split(':')[0]}@s.whatsapp.net` : '';
      const actorDigits = update.author ? String(update.author).replace(/\D/g, '') : '';
      const botDigits = botJid ? botJid.replace(/\D/g, '') : '';
      const authorized = Array.isArray(ep?.authorizedPromoters) ? ep.authorizedPromoters : [];
      const isActorAuthorized =
        !update.author ||
        (actorDigits && actorDigits === botDigits) ||
        authorized.some((a) => a === update.author || (actorDigits && a.replace(/\D/g, '') === actorDigits));

      if (ep?.antiAdminTheft && update.author && !isActorAuthorized && group.botIsAdmin) {
        try {
          if (action === 'demote' && targetJids.length) {
            await rt.sock.groupParticipantsUpdate(groupJid, targetJids, 'promote').catch(() => {});
            await rt.sock.groupParticipantsUpdate(groupJid, [update.author], 'demote').catch(() => {});
          } else if (action === 'promote' && targetJids.length) {
            await rt.sock.groupParticipantsUpdate(groupJid, targetJids, 'demote').catch(() => {});
          }
          await sendQueue.sendHumanizedText(
            rt.id,
            rt.sock,
            groupJid,
            `[BLINDAGEM] *Anti-Roubo de Admin acionado!* Ação não autorizada de @${actorDigits} foi revertida.`,
            { mentions: [update.author], simulateTyping: false }
          );
          await logService
            .record({
              tenantId: rt.tenantId,
              instanceId: rt.id,
              category: 'security',
              severity: 'warn',
              groupJid,
              groupName: group.name,
              actorJid: update.author,
              targetJid: targetJids[0] || null,
              title: `Anti-Roubo de Admin reverteu ${action} não autorizado em ${group.name}`,
              actionTaken: 'anti_admin_theft_reverted',
              details: { action, targetJids, actor: update.author },
            })
            .catch(() => {});
          await notifyStaffMovement({
            tenantId: rt.tenantId,
            instanceId: rt.id,
            sock: rt.sock,
            group,
            globalAdminGroupJid,
            category: 'admin_action',
            actionTitle: 'Anti-Roubo de Admin Acionado',
            actorJid: update.author,
            targetJid: targetJids[0] || null,
            details: `Tentativa não autorizada de ${action === 'demote' ? 'rebaixar' : 'promover'} admin foi revertida automaticamente.`,
          }).catch(() => {});
        } catch {}
      }
    }

    if (action === 'add') {
      void analyticsService.trackEvent(rt.tenantId, groupJid, 'joins', participants.length).catch(() => {});
      const raided = await moderationEngine.checkAntiRaidOnJoin({
        tenantId: rt.tenantId,
        instanceId: rt.id,
        sock: rt.sock,
        group,
        globalAdminGroupJid,
        addedCount: participants.length,
      });
      if (raided) return;

      for (const rawParticipant of participants) {
        const participantJid =
          typeof rawParticipant === 'string'
            ? rawParticipant
            : rawParticipant?.id || rawParticipant?.jid || rawParticipant?.lid;
        if (!participantJid) continue;

        const participantPhoneRaw =
          typeof rawParticipant === 'object' ? rawParticipant?.phoneNumber || rawParticipant?.pn : null;
        const participantLidRaw =
          typeof rawParticipant === 'object' ? rawParticipant?.lid : participantJid.includes('@lid') ? participantJid : null;

        if (participantPhoneRaw || participantLidRaw) {
          await jidResolver
            .recordMapping({
              tenantId: rt.tenantId,
              lid: participantLidRaw ? String(participantLidRaw) : participantJid.includes('@lid') ? participantJid : null,
              phoneJid: participantPhoneRaw ? String(participantPhoneRaw) : null,
              phoneNumber: participantPhoneRaw ? String(participantPhoneRaw) : undefined,
            })
            .catch(() => {});
        }

        const bl = await blacklistService.checkMember({
          tenantId: rt.tenantId,
          groupJid,
          communityId: group.communityId,
          memberJid: participantJid,
          groupConfig: group.config,
        });

        if (bl.blocked) {
          await moderationEngine.kickMemberSafely(rt.sock, groupJid, participantJid);
          await logService.record({
            tenantId: rt.tenantId,
            instanceId: rt.id,
            category: 'blacklist',
            severity: 'action',
            groupJid,
            groupName: group.name,
            targetJid: participantJid,
            title: `Entrada barrada automaticamente (${bl.entryType})`,
            actionTaken: 'join_blocked_kicked',
            details: { reason: bl.reason, resolvedPhone: bl.resolvedPhone },
          });
          await notifyStaffMovement({
            tenantId: rt.tenantId,
            instanceId: rt.id,
            sock: rt.sock,
            group,
            globalAdminGroupJid,
            category: 'moderation_delete',
            actionTitle: 'Entrada Barrada (Blacklist / DDI)',
            actorName: 'Blindagem Automática',
            targetName: bl.resolvedPhone || cleanJidDigits(participantJid),
            targetJid: participantJid,
            details: `Motivo: ${bl.reason}. Usuário removido automaticamente ao tentar entrar.`,
          });
          continue;
        }

        if (group.config.staffNotifications?.onMemberJoinLeave) {
          await notifyStaffMovement({
            tenantId: rt.tenantId,
            instanceId: rt.id,
            sock: rt.sock,
            group,
            globalAdminGroupJid,
            category: 'member_join_leave',
            actionTitle: 'Novo Membro Entrou no Grupo',
            targetJid: participantJid,
            actorJid: update.author || null,
            details: update.author ? 'Adicionado(a) ao grupo.' : 'Entrou no grupo.',
          }).catch(() => {});
        }

        const resolved = await jidResolver.resolve(rt.tenantId, participantJid);
        const mentionTag = formatMentionTag(participantJid);
        const memberDisplayName = resolved.pushName || cleanJidDigits(participantJid) || 'Membro';

        // Envia Cartão Visual Editorial HD de Boas-Vindas (PNG com foto real do membro + foto do grupo)
        if (group.config.welcomeCard?.enabled) {
          try {
            const [memberAvatarBuffer, groupAvatarBuffer] = await Promise.all([
              mediaStickerToolsService.fetchProfilePictureBuffer(rt.sock, participantJid).catch(() => null),
              mediaStickerToolsService.fetchProfilePictureBuffer(rt.sock, groupJid).catch(() => null),
            ]);
            const cardBuf = await mediaStickerToolsService.generateWelcomeCardPng({
              mode: 'welcome',
              memberName: memberDisplayName,
              memberPhone: resolved.phoneNumber || participantJid,
              groupName: group.name,
              participantsCount: group.participantsCount + 1,
              theme: group.config.welcomeCard.theme,
              titleText: group.config.welcomeCard.titleText,
              subtitleText: group.config.welcomeCard.subtitleText,
              memberAvatarBuffer,
              groupAvatarBuffer,
              customBgUrl: group.config.welcomeCard.customBgUrl || null,
              presentationMinutes: group.config.presentationEnabled ? group.config.presentationMinutes : null,
            });
            const sentCard = await rt.sock
              .sendMessage(groupJid, {
                image: cardBuf,
                caption: `${mentionTag} entrou em *${group.name}*!`,
                mentions: [normalizeMentionJid(participantJid)],
              })
              .catch(() => null);
            const autoDelSec = Math.max(0, Number(group.config.welcomeCard?.autoDeleteSeconds || 0));
            if (autoDelSec > 0 && sentCard?.key) {
              setTimeout(async () => {
                if (await botSafetyGuardService.isGloballyPaused(rt.tenantId).catch(() => false)) return;
                moderationEngine.deleteMessageSafely(rt.sock, groupJid, sentCard, rt.tenantId).catch(() => {});
              }, autoDelSec * 1000);
            }
          } catch {}
        }

        // Compartilha o Histórico Recente Nativo do WhatsApp no grupo ao entrar
        if (group.config.autoSendHistoryOnJoin !== false && !this.hasRecentHistoryDelivery(groupJid, participantJid)) {
          setTimeout(async () => {
            if (await botSafetyGuardService.isGloballyPaused(rt.tenantId).catch(() => false)) return;
            if (this.hasRecentHistoryDelivery(groupJid, participantJid)) return;
            this.sendRecentGroupHistoryToMember({
              tenantId: rt.tenantId,
              instanceId: rt.id,
              groupJid,
              targetJid: participantJid,
              memberName: memberDisplayName,
              limit: group.config.historyMessagesCount || 25,
            }).catch(() => {});
          }, 1800);
        }

        // Checa se ja e veterano aprovado na mesma Comunidade
        if (group.config.exemptVeteransFromCommunity && group.communityId) {
          const veteran = await groupsRepository.findCommunityVeteranApproved({
            tenantId: rt.tenantId,
            communityId: group.communityId,
            memberJid: participantJid,
            phoneNumber: resolved.phoneNumber,
          });

          if (veteran) {
            await groupsRepository.upsertVeteranExemptMember({
              tenantId: rt.tenantId,
              communityId: group.communityId,
              groupJid,
              memberJid: participantJid,
              memberPhone: resolved.phoneNumber,
              memberName: veteran.member_name || resolved.pushName,
            });

            if (group.config.welcomeBannerEnabled !== false) {
              const vetText = renderGroupTemplate(group.config.templates.welcomeVeteran, {
                mentionTag,
                senderJid: participantJid,
                name: veteran.member_name || resolved.pushName || 'Membro',
                groupJid,
                groupName: group.name,
                communityName: group.communityName || group.name,
                participantsCount: group.participantsCount,
                rulesText: group.description,
                timezone: group.config.nightTimezone || 'America/Sao_Paulo',
              });
              await sendQueue.sendHumanizedText(rt.id, rt.sock, groupJid, vetText, {
                mentions: [participantJid],
                groupName: group.name,
                communityName: group.communityName,
                simulateTyping: true,
              });
            }
            await logService.record({
              tenantId: rt.tenantId,
              instanceId: rt.id,
              category: 'presentation',
              severity: 'info',
              groupJid,
              groupName: group.name,
              targetJid: participantJid,
              targetName: veteran.member_name || resolved.phoneNumber,
              title: `Veterano da comunidade "${group.communityName}" dispensado de apresentação`,
              actionTaken: 'veteran_exempted',
            });
            continue;
          }
        }

        if (group.config.entryCaptcha?.enabled) {
          await entryCaptchaService
            .issueChallenge({
              tenantId: rt.tenantId,
              instanceId: rt.id,
              sock: rt.sock,
              group,
              globalAdminGroupJid,
              memberJid: participantJid,
              memberName: memberDisplayName,
            })
            .catch(() => {});
        }

        if (group.config.presentationEnabled) {
          const mins = Math.max(5, group.config.presentationMinutes || 120);
          await groupsRepository.upsertPendingPresentationMember({
            tenantId: rt.tenantId,
            communityId: group.communityId,
            groupJid,
            memberJid: participantJid,
            memberPhone: resolved.phoneNumber,
            memberName: resolved.pushName || cleanJidDigits(participantJid),
            deadlineMinutes: mins,
          });

          if (group.config.welcomeBannerEnabled !== false) {
            const welcomeText = renderGroupTemplate(group.config.templates.welcomeNew, {
              mentionTag,
              senderJid: participantJid,
              name: resolved.pushName || 'Membro',
              groupJid,
              groupName: group.name,
              communityName: group.communityName || group.name,
              totalMinutes: mins,
              participantsCount: group.participantsCount,
              rulesText: group.description,
              timezone: group.config.nightTimezone || 'America/Sao_Paulo',
            });
            await sendQueue.sendHumanizedText(rt.id, rt.sock, groupJid, welcomeText, {
              mentions: [participantJid],
              groupName: group.name,
              communityName: group.communityName,
              simulateTyping: true,
            });
          }

          await logService.record({
            tenantId: rt.tenantId,
            instanceId: rt.id,
            category: 'presentation',
            severity: 'info',
            groupJid,
            groupName: group.name,
            targetJid: participantJid,
            targetName: resolved.pushName || resolved.phoneNumber,
            title: `Novo membro entrou — prazo de apresentação iniciado (${mins} min)`,
            actionTaken: 'presentation_timer_started',
          });
        } else if (group.config.welcomeBannerEnabled !== false && group.config.templates.welcomeVeteran?.trim()) {
          const simpleWelcome = renderGroupTemplate(group.config.templates.welcomeVeteran, {
            mentionTag,
            senderJid: participantJid,
            name: resolved.pushName || 'Membro',
            groupJid,
            groupName: group.name,
            communityName: group.communityName || group.name,
            participantsCount: group.participantsCount,
            rulesText: group.description,
            timezone: group.config.nightTimezone || 'America/Sao_Paulo',
          });
          await sendQueue.sendHumanizedText(rt.id, rt.sock, groupJid, simpleWelcome, {
            mentions: [participantJid],
            groupName: group.name,
            communityName: group.communityName,
            simulateTyping: true,
          });
        }

        webhookDispatcher
          .dispatch(rt.tenantId, 'member.joined', {
            groupJid,
            groupName: group.name,
            participantJid,
            phone: resolved.phoneNumber,
            name: resolved.pushName,
          })
          .catch(() => {});

        workflowEngine
          .triggerEvent(rt.tenantId, 'trigger.member_join', {
            instanceId: rt.id,
            groupJid,
            groupName: group.name,
            senderJid: participantJid,
            senderName: resolved.pushName || cleanJidDigits(participantJid),
            senderPhone: resolved.phoneNumber,
          })
          .catch(() => {});
      }
    }

    if (action === 'remove') {
      void analyticsService.trackEvent(rt.tenantId, groupJid, 'leaves', participants.length).catch(() => {});
      if (group.config.staffNotifications?.onMemberJoinLeave) {
        for (const rawParticipant of participants) {
          const participantJid =
            typeof rawParticipant === 'string'
              ? rawParticipant
              : rawParticipant?.id || rawParticipant?.jid || rawParticipant?.lid;
          if (!participantJid) continue;
          await notifyStaffMovement({
            tenantId: rt.tenantId,
            instanceId: rt.id,
            sock: rt.sock,
            group,
            globalAdminGroupJid,
            category: 'member_join_leave',
            actionTitle: update.author ? 'Membro Removido do Grupo' : 'Membro Saiu do Grupo',
            actorJid: update.author || null,
            targetJid: participantJid,
            details: update.author ? 'Removido(a) por um administrador.' : 'Saiu voluntariamente do grupo.',
          }).catch(() => {});
        }
      }
    }

    if (action === 'remove' && group.config.welcomeCard?.goodbyeEnabled) {
      for (const rawParticipant of participants) {
        const participantJid =
          typeof rawParticipant === 'string'
            ? rawParticipant
            : rawParticipant?.id || rawParticipant?.jid || rawParticipant?.lid;
        if (!participantJid) continue;
        const resolved = await jidResolver.resolve(rt.tenantId, participantJid).catch(() => null);
        const memberDisplayName = resolved?.pushName || cleanJidDigits(participantJid) || 'Membro';
        try {
          const [memberAvatarBuffer, groupAvatarBuffer] = await Promise.all([
            mediaStickerToolsService.fetchProfilePictureBuffer(rt.sock, participantJid).catch(() => null),
            mediaStickerToolsService.fetchProfilePictureBuffer(rt.sock, groupJid).catch(() => null),
          ]);
          const cardBuf = await mediaStickerToolsService.generateWelcomeCardPng({
            mode: 'goodbye',
            memberName: memberDisplayName,
            memberPhone: resolved?.phoneNumber || participantJid,
            groupName: group.name,
            participantsCount: Math.max(1, group.participantsCount - 1),
            theme: group.config.welcomeCard.theme,
            subtitleText: group.config.welcomeCard.goodbyeText,
            memberAvatarBuffer,
            groupAvatarBuffer,
            customBgUrl: group.config.welcomeCard.customBgUrl || null,
          });
          const sentGoodbye = await rt.sock
            .sendMessage(groupJid, {
              image: cardBuf,
              caption: `${memberDisplayName} saiu de *${group.name}*.`,
            })
            .catch(() => null);
          const autoDelSec = Math.max(0, Number(group.config.welcomeCard?.autoDeleteSeconds || 0));
          if (autoDelSec > 0 && sentGoodbye?.key) {
            setTimeout(async () => {
              if (await botSafetyGuardService.isGloballyPaused(rt.tenantId).catch(() => false)) return;
              moderationEngine.deleteMessageSafely(rt.sock, groupJid, sentGoodbye, rt.tenantId).catch(() => {});
            }, autoDelSec * 1000);
          }
        } catch {}
      }
    }
  }

  private async handleInteractivePollVote(
    rt: InstanceRuntime,
    params: {
      pollMsgId: string;
      groupJid: string;
      voterJid: string;
      voterName?: string;
      vote: any;
      rawKey?: any;
    }
  ): Promise<void> {
    if (!params.groupJid.endsWith('@g.us')) return;
    if (await botSafetyGuardService.isGloballyPaused(rt.tenantId).catch(() => false)) return;

    const resolved = resolvePollVoteToMenuAction({
      pollMsgId: params.pollMsgId,
      voterJid: params.voterJid,
      vote: params.vote,
    });
    if (!resolved) return;

    const group = await getGroupRecord(rt.tenantId, params.groupJid).catch(() => null);
    if (!group || !group.config.botEnabled) return;

    const tenantData = await tenantService.getById(rt.tenantId).catch(() => null);
    const isAdmin = await isSenderGroupAdmin(rt.tenantId, rt.sock, params.groupJid, params.voterJid).catch(() => false);
    const isOwner = botSafetyGuardService.isSenderOwner({
      senderJid: params.voterJid,
      ownerJids: tenantData?.tenant.globalSettings.ownerJids,
      alertWhatsappPhone: tenantData?.tenant.alertWhatsappPhone,
      sockUserId: rt.sock?.user?.id,
    });

    await interactiveMenuService
      .tryHandleReply(
        {
          tenantId: rt.tenantId,
          instanceId: rt.id,
          sock: rt.sock,
          group,
          msg: { key: params.rawKey || { remoteJid: params.groupJid, fromMe: false } },
          senderJid: params.voterJid,
          senderName: params.voterName || cleanJidDigits(params.voterJid) || 'Membro',
          isAdmin,
          isOwner,
        },
        resolved.optionLabel,
        resolved.buttonId
      )
      .catch(() => {});
  }

  public async handleMessagesUpsert(rt: InstanceRuntime, upsert: any): Promise<void> {
    if ((upsert.type !== 'notify' && upsert.type !== 'append') || !Array.isArray(upsert.messages)) return;
    const isRealtimeNotify = upsert.type === 'notify';

    for (const msg of upsert.messages) {
      try {
        const remoteJid = msg.key?.remoteJid || '';
        if (
          remoteJid.endsWith('@g.us') &&
          msg.messageStubType === (WAMessageStubType?.GROUP_CHANGE_RECENT_HISTORY_SHARING ?? 186)
        ) {
          await logService.record({
            tenantId: rt.tenantId,
            instanceId: rt.id,
            category: 'group_ops',
            severity: 'info',
            groupJid: remoteJid,
            title: 'Compartilhamento de Histórico Recente Nativo alterado pelos administradores no WhatsApp',
            actionTaken: 'native_history_sharing_changed',
            details: { stubParameters: msg.messageStubParameters || [] },
          });
          continue;
        }
        if (
          remoteJid.endsWith('@g.us') &&
          msg.messageStubType === (WAMessageStubType?.GROUP_CHANGE_INVITE_LINK ?? 22)
        ) {
          if (await botSafetyGuardService.isGloballyPaused(rt.tenantId)) continue;
          const grp = await getGroupRecord(rt.tenantId, remoteJid).catch(() => null);
          if (grp && grp.config.botEnabled) {
            await x9Service
              .onGroupEvent({
                instanceId: rt.id,
                sock: rt.sock,
                group: grp,
                eventType: 'link_changed',
                detail: `Link de convite de *${grp.name}* foi alterado no WhatsApp.${msg.participant ? ` Autor: @${cleanJidDigits(msg.participant)}` : ''}`,
                mentions: msg.participant ? [msg.participant] : [],
              })
              .catch(() => {});
          }
          continue;
        }
        if (!msg?.message) continue;
        if (remoteJid === 'status@broadcast' || remoteJid.endsWith('@newsletter')) continue;

        if (!remoteJid.endsWith('@g.us')) {
          if (isRealtimeNotify && !msg.key?.fromMe && remoteJid) {
            const dmParsed = extractBaileysMessageContent(msg.message);
            const dmText = (dmParsed.text || '').trim();
            const dmSenderName = msg.pushName || cleanJidDigits(remoteJid);

            inboxRepository
              .insertInboxMessage({
                tenantId: rt.tenantId,
                instanceId: rt.id,
                chatJid: remoteJid,
                senderJid: remoteJid,
                senderName: dmSenderName,
                direction: 'IN',
                isDm: true,
                messageText: dmText || '[mídia no privado]',
                waMessageId: msg.key?.id || null,
              })
              .catch(() => {});

            const opDm = await tenantService.isOperational(rt.tenantId).catch(() => ({ allowed: false }));
            if (opDm.allowed) {
              const tData = await tenantService.getById(rt.tenantId).catch(() => null);
              const gs = tData?.tenant?.globalSettings;
              const antiPvMode = gs?.antiPvMode || 'off';
              const senderDigits = cleanJidDigits(remoteJid);
              const ownerPool = [
                ...(Array.isArray(gs?.ownerJids) ? gs!.ownerJids : []),
                ...(tData?.tenant?.alertWhatsappPhone ? [tData.tenant.alertWhatsappPhone] : []),
              ]
                .map((x) => cleanJidDigits(String(x || '')))
                .filter(Boolean);
              const isExemptOwner = Boolean(senderDigits && ownerPool.includes(senderDigits));

              // Comando de emergencia via PV do Dono (!panico / !botgeral off|on)
              if (isExemptOwner && /^[!/\.#]?(panico|botgeral|desativargeral|retomargeral|desativarpanico|killswitch)\b/i.test(dmText.trim())) {
                const dmClean = dmText.trim().replace(/^[!/\.#]+/, '').toLowerCase();
                const dmParts = dmClean.split(/\s+/);
                const dmHead = dmParts[0] || '';
                const dmArg = dmParts[1] || '';

                if (dmArg === 'status' || (dmHead === 'botgeral' && !dmArg)) {
                  const st = await botSafetyGuardService.getKillSwitchState(rt.tenantId, true);
                  await sendQueue
                    .sendHumanizedText(
                      rt.id,
                      rt.sock,
                      remoteJid,
                      st.active
                        ? `🚨 *KILL SWITCH GLOBAL ATIVO* (${st.reason || 'sem motivo'}). Envie \`!botgeral on\` para religar.`
                        : '🟢 *Bot operando normalmente em todos os grupos.* Envie `!panico` ou `!botgeral off` para pausar tudo.',
                      { quoted: msg, simulateTyping: false, tenantId: rt.tenantId, bypassKillSwitch: true }
                    )
                    .catch(() => {});
                  continue;
                }

                const turnOffPanic =
                  dmHead === 'retomargeral' ||
                  dmHead === 'desativarpanico' ||
                  (dmHead === 'botgeral' && ['on', 'ligar', 'ativar', 'retomar'].includes(dmArg)) ||
                  (dmHead === 'panico' && ['off', 'desativar', 'cancelar'].includes(dmArg));

                await botSafetyGuardService.setGlobalKillSwitch({
                  tenantId: rt.tenantId,
                  active: !turnOffPanic,
                  actorName: dmSenderName,
                  reason: turnOffPanic ? 'Retomado pelo Dono via PV' : dmParts.slice(1).join(' ') || 'Pânico acionado pelo Dono via PV',
                  channel: 'whatsapp',
                });
                await sendQueue
                  .sendHumanizedText(
                    rt.id,
                    rt.sock,
                    remoteJid,
                    turnOffPanic
                      ? '✅ *KILL SWITCH GLOBAL DESATIVADO!* O bot voltou a operar em todos os grupos.'
                      : '🚨 *KILL SWITCH GLOBAL ATIVADO!* Bot silenciado em TODOS os subsistemas (Grupos, PV/Anti-PV, Ligações, Boas-Vindas, Aprovações, Postagens, Jogos, Workflows, VIP e Omnichannel). Envie `!botgeral on` para religar.',
                    { quoted: msg, simulateTyping: false, tenantId: rt.tenantId, bypassKillSwitch: true }
                  )
                  .catch(() => {});
                continue;
              }

              // Se o Botão de Pânico Global estiver ativo, Anti-PV NÃO responde nem bloqueia ninguém!
              if (await botSafetyGuardService.isGloballyPaused(rt.tenantId)) {
                continue;
              }

              // Mini-App / Menu direto pelo PV (Dono ou Admins): gera lista de links curtos de todos os grupos gerenciados!
              if (isExemptOwner && /^[!/\.#]?(miniapp|menu|menuadmin|painel|gestao)\b/i.test(dmText.trim())) {
                const allGroups = await groupsRepository.listGroups(rt.tenantId).catch(() => []);
                const managed = (Array.isArray(allGroups) ? allGroups : [])
                  .filter((g: any) => g.group_jid && String(g.group_jid).endsWith('@g.us'))
                  .slice(0, 8);
                if (!managed.length) {
                  await sendQueue
                    .editOrSendText(
                      rt.id,
                      rt.sock,
                      remoteJid,
                      '📱 *MINI-APP NEXUSWA*\nNenhum grupo sincronizado ainda neste workspace. Adicione o bot a um grupo e sincronize no painel!',
                      { reuseChatAnchor: true, trackAsChatAnchor: true, quoted: msg, tenantId: rt.tenantId }
                    )
                    .catch(() => {});
                } else {
                  const lines = [
                    '📱 *CENTRAL MINI-APP — SEUS GRUPOS*',
                    '_Toque no link do grupo para abrir o painel mobile completo (IA, PDFs, Estudos, Blindagem e Avisos):_',
                    '',
                  ];
                  for (const gr of managed) {
                    const issued = miniAppTokenService.issueMiniAppToken({
                      tenantId: rt.tenantId,
                      groupId: gr.id,
                      groupJid: gr.group_jid,
                      groupName: gr.name || 'Grupo',
                      senderJid: remoteJid,
                      senderName: dmSenderName,
                      role: 'ADMIN',
                      isOwner: true,
                    });
                    lines.push(`• *${gr.name || 'Grupo'}*`);
                    lines.push(`  ${issued.url}`);
                  }
                  lines.push('', '⏳ _Links pessoais válidos por 60 minutos._');
                  await sendQueue
                    .editOrSendText(rt.id, rt.sock, remoteJid, lines.join('\n'), {
                      reuseChatAnchor: true,
                      trackAsChatAnchor: true,
                      quoted: msg,
                      tenantId: rt.tenantId,
                    })
                    .catch(() => {});
                }
                continue;
              }

              if (antiPvMode !== 'off' && !isExemptOwner) {
                if (antiPvMode === 'warn_and_block') {
                  await sendQueue
                    .sendHumanizedText(
                      rt.id,
                      rt.sock,
                      remoteJid,
                      '🚫 Atendimento privado (PV) desativado neste número. Converse pelos grupos oficiais. Seu contato será bloqueado automaticamente.',
                      { quoted: msg, simulateTyping: false }
                    )
                    .catch(() => {});
                  await rt.sock.updateBlockStatus?.(remoteJid, 'block').catch(() => {});
                } else if (antiPvMode === 'block') {
                  await rt.sock.updateBlockStatus?.(remoteJid, 'block').catch(() => {});
                } else if (antiPvMode === 'friendly_reply') {
                  const friendlyMsg =
                    gs?.antiPvFriendlyMessage ||
                    'Olá! Este bot atende exclusivamente nos grupos oficiais. Caso precise de ajuda, chame um administrador no grupo!';
                  await sendQueue
                    .sendHumanizedText(rt.id, rt.sock, remoteJid, friendlyMsg, {
                      quoted: msg,
                      simulateTyping: true,
                    })
                    .catch(() => {});
                }
                await logService
                  .record({
                    tenantId: rt.tenantId,
                    instanceId: rt.id,
                    category: 'security',
                    severity: 'info',
                    actorJid: remoteJid,
                    actorName: dmSenderName,
                    title: `Anti-PV (${antiPvMode}) acionado para ${dmSenderName}`,
                    actionTaken: `antipv_${antiPvMode}`,
                    details: { textPreview: dmText.slice(0, 120) },
                  })
                  .catch(() => {});
              }
            }
          }
          continue;
        }

        // Blindagem: ignora pacotes do Historico Nativo em Grupos para nao moderar nem acionar IA retroativamente
        if (
          (msg as any).isGroupHistoryMessage ||
          msg.message?.messageHistoryBundle ||
          msg.message?.messageHistoryNotice ||
          msg.message?.protocolMessage?.historySyncNotification
        ) {
          continue;
        }

        this.updateGroupHistoryAnchor(rt.tenantId, remoteJid, msg);

        const rawSenderJid =
          msg.key?.participant ||
          msg.participant ||
          (msg.key?.fromMe && rt.userPhone ? `${rt.userPhone}@s.whatsapp.net` : '');
        const senderJid = rawSenderJid;
        const senderName =
          msg.pushName ||
          (msg.key?.fromMe ? rt.userName || 'Admin / Bot' : '') ||
          cleanJidDigits(senderJid);

        if (senderJid) {
          const phoneCandidate = msg.key?.participantAlt || msg.key?.participantPn || senderJid;
          await jidResolver.recordMapping({
            tenantId: rt.tenantId,
            lid: senderJid.includes('@lid') ? senderJid : null,
            phoneJid: phoneCandidate?.includes('@s.whatsapp.net') ? phoneCandidate : null,
            pushName: msg.pushName || null,
          });
        }

        // Captura todas as mensagens reais do WhatsApp (inclusive sync 'append', midias e mensagens do proprio aparelho) no historico do grupo
        const historyEntry = this.extractHistoryEntryFromMessage(msg);
        if (historyEntry) {
          await this.persistGroupRecentMessage({
            tenantId: rt.tenantId,
            groupJid: remoteJid,
            messageId: msg.key?.id || null,
            senderJid: senderJid || null,
            senderName: senderName || 'Membro',
            messageType: historyEntry.messageType,
            messageText: historyEntry.messageText,
            createdAt: this.extractMessageTimestampDate(msg.messageTimestamp),
          });
          await this.trimGroupRecentMessages(rt.tenantId, remoteJid);
        }

        if (!isRealtimeNotify || !senderJid) continue;

        // Intercepta voto em Enquete Nativa do Mini-App quando entregue via messages.upsert (pollUpdateMessage)
        const pollUpdateMsg = msg.message?.pollUpdateMessage;
        if (pollUpdateMsg?.pollCreationMessageKey?.id && pollUpdateMsg?.vote) {
          await this.handleInteractivePollVote(rt, {
            pollMsgId: pollUpdateMsg.pollCreationMessageKey.id,
            groupJid: remoteJid,
            voterJid: senderJid,
            voterName: senderName,
            vote: pollUpdateMsg.vote,
            rawKey: msg.key,
          }).catch(() => {});
          continue;
        }

        const {
          content: unwrappedContent,
          text,
          contextInfo,
          mentionedJids,
          interactiveButtonId,
        } = extractBaileysMessageContent(msg.message);
        const normalizedMsg = unwrappedContent && unwrappedContent !== msg.message ? { ...msg, message: unwrappedContent } : msg;

        // Evita loop infinito com mensagens do próprio aparelho (fromMe: true),
        // liberando comandos explícitos de emergência/diagnóstico/mini-app (!testaria, !panico, !botgeral, !bot, !menu, !menuadmin, !miniapp),
        // cliques em botões nativos (interactiveButtonId) e respostas na sessão ativa do menu/play.
        const trimmedRaw = (text || '').trim();
        const isAllowedSelfCommand =
          /^[!/\.#](testaria|testia|diagnosticoia|panico|botgeral|desativargeral|retomargeral|desativarpanico|killswitch|bot|menu|menuadmin|adminmenu|miniapp|gestao|painel|play|ytmp3|ytmp4|baixar|musica|download|yt|tiktok|pdf|estudo|estudos|debate|emojigold|chuva|status|info|regras|eu|ranking|saldo|comandos|ajuda|help)\b/i.test(
            trimmedRaw
          );
        const isAllowedSelfMenuReply =
          Boolean(msg.key?.fromMe) &&
          (Boolean(interactiveButtonId && interactiveButtonId.startsWith('nwa:')) ||
            ((interactiveMenuService.hasActiveSession(rt.tenantId, remoteJid, senderJid) ||
              interactiveMenuService.hasAnyActiveSessionInGroup(rt.tenantId, remoteJid)) &&
              (interactiveMenuService.looksLikeMenuReply(trimmedRaw) ||
                interactiveMenuService.hasPendingCapture(rt.tenantId, remoteJid, senderJid, true))));
        const isAllowedSelfPlayChoice =
          Boolean(msg.key?.fromMe) &&
          mediaDownloadService.hasPendingPlaySession(rt.tenantId, remoteJid, senderJid) &&
          mediaDownloadService.looksLikePlayChoice(trimmedRaw);
        if (msg.key?.fromMe && !isAllowedSelfCommand && !isAllowedSelfMenuReply && !isAllowedSelfPlayChoice) continue;

        // Registra mensagem humana no chat para o motor de edição inteligente saber se o último cartão do bot ainda está próximo do rodapé
        if (
          !msg.key?.fromMe &&
          !interactiveMenuService.looksLikeMenuReply(trimmedRaw) &&
          !/^[!/\.#]/.test(trimmedRaw)
        ) {
          sendQueue.noteIncomingChatMessage?.(remoteJid);
        }

        const group = await getGroupRecord(rt.tenantId, remoteJid);
        if (!group) {
          if (mentionedJids.length > 0) {
            console.log(`[WhatsAppSessionManager] Menção ignorada em ${remoteJid}: grupo não sincronizado`);
          }
          continue;
        }

        const globallyPaused = await botSafetyGuardService.isGloballyPaused(rt.tenantId);
        const trimmedForEmergency = (text || '').trim();
        const isEmergencyControlCmd =
          /^[!/\.#](bot|pausarbot|desativarbot|ativarbot|religarbot|panico|botgeral|desativargeral|retomargeral|desativarpanico|killswitch)\b/i.test(
            trimmedForEmergency
          );

        if ((globallyPaused || !group.config.botEnabled) && !isEmergencyControlCmd) {
          if (mentionedJids.length > 0) {
            console.log(
              `[WhatsAppSessionManager] Menção ignorada em ${remoteJid}: ${globallyPaused ? 'global_kill_switch' : 'botEnabled=false'}`
            );
          }
          continue;
        }

        const msgActorKey = `msg:${remoteJid}:${msg.key?.id || Date.now()}`;
        if (!this.isResponsibleForGroup(rt, group.assignedInstanceId, msgActorKey, remoteJid, 'message_action')) {
          const circCfg = this.getCirculationConfig(rt.tenantId);
          if (circCfg.organicPresenceEnabled && msg.key && typeof rt.sock?.readMessages === 'function' && Math.random() < 0.45) {
            const organicDelay = Math.floor(1500 + Math.random() * 3500);
            setTimeout(() => {
              rt.sock?.readMessages([msg.key]).catch(() => {});
            }, organicDelay);
          }
          if (mentionedJids.length > 0) {
            console.log(
              `[WhatsAppSessionManager] Menção em "${group.name}" (${remoteJid}) delegada para chip sorteado na circulação (instância atual: ${rt.id})`
            );
          }
          continue;
        }

        const op = await tenantService.isOperational(rt.tenantId);
        if (!op.allowed) {
          if (mentionedJids.length > 0) {
            console.warn(`[WhatsAppSessionManager] Menção ignorada em "${group.name}" (${remoteJid}): ${op.reason}`);
          }
          continue;
        }

        const tenantData = await tenantService.getById(rt.tenantId);
        const globalAdminGroupJid = tenantData?.tenant.globalSettings.globalAdminGroupJid || null;
        const isAdmin = await isSenderGroupAdmin(rt.tenantId, rt.sock, remoteJid, senderJid);
        const isOwner = botSafetyGuardService.isSenderOwner({
          senderJid,
          ownerJids: tenantData?.tenant.globalSettings.ownerJids,
          alertWhatsappPhone: tenantData?.tenant.alertWhatsappPhone,
          sockUserId: rt.sock?.user?.id,
        });

        // Quando pausado (local ou global), somente comandos de controle (!bot on / !botgeral on) podem passar
        if (globallyPaused || !group.config.botEnabled) {
          await commandRouter.tryHandle({
            tenantId: rt.tenantId,
            instanceId: rt.id,
            sock: rt.sock,
            group,
            globalAdminGroupJid,
            msg: normalizedMsg,
            senderJid,
            senderName,
            text,
            isAdmin,
            isOwner,
            resolveSocket: (jid, prefId) => this.resolveSocketForGroup(rt.tenantId, jid, prefId),
          });
          continue;
        }

        // 0a. Verificação de Captcha Anti-Bot na Entrada (0 tokens)
        const captchaRes = await entryCaptchaService
          .tryVerifyIncoming({
            tenantId: rt.tenantId,
            instanceId: rt.id,
            sock: rt.sock,
            group,
            senderJid,
            msg: normalizedMsg,
            text,
          })
          .catch(() => ({ handled: false, passed: false }));
        if (captchaRes.handled) continue;

        // 0. Ranking de Engajamento & Atividade no Grupo
        groupsRepository
          .incrementMemberEngagement({
            tenantId: rt.tenantId,
            groupJid: remoteJid,
            memberJid: senderJid,
            memberName: senderName,
          })
          .catch(() => {});

        // 1. Moderacao & Seguranca
        const modResult = await moderationEngine.handleGroupMessage({
          tenantId: rt.tenantId,
          instanceId: rt.id,
          sock: rt.sock,
          group,
          globalAdminGroupJid,
          msg: normalizedMsg,
          senderJid,
          senderName,
          text,
          isAdmin,
        });
        if (modResult.blocked) {
          await trustScoreService.penalizeMember(rt.tenantId, remoteJid, senderJid, 15).catch(() => {});
          continue;
        }

        // 1a. Anti-Scam Comportamental & Trust Score (0 tokens)
        const scamRes = await trustScoreService
          .analyzeMessageForScam({
            tenantId: rt.tenantId,
            groupJid: remoteJid,
            memberJid: senderJid,
            text,
            config: group.config,
            isAdmin: isAdmin || isOwner,
          })
          .catch(() => ({ flagged: false, trustScore: 60 } as any));

        if (scamRes.flagged) {
          const pen = group.config.antiScam?.penalty || 'delete_warn';
          if (['delete', 'delete_warn', 'strike', 'mute', 'kick'].includes(pen)) {
            await moderationEngine.deleteMessageSafely(rt.sock, remoteJid, normalizedMsg).catch(() => {});
          }
          if (pen === 'kick' && group.botIsAdmin) {
            await moderationEngine.kickMemberSafely(rt.sock, remoteJid, senderJid).catch(() => {});
          }
          if (pen !== 'delete') {
            await sendQueue
              .sendHumanizedText(
                rt.id,
                rt.sock,
                remoteJid,
                `🛡️ *Proteção Anti-Scam:* Mensagem de ${formatMentionTag(senderJid)} bloqueada (${scamRes.reason}).`,
                { mentions: [senderJid], simulateTyping: false, tenantId: rt.tenantId }
              )
              .catch(() => {});
          }
          await logService
            .record({
              tenantId: rt.tenantId,
              instanceId: rt.id,
              category: 'security',
              severity: 'warn',
              groupJid: remoteJid,
              groupName: group.name,
              actorJid: senderJid,
              actorName: senderName,
              title: `Anti-Scam bloqueou mensagem: ${scamRes.reason}`,
              actionTaken: `anti_scam_${pen}`,
              details: { trustScore: scamRes.trustScore },
            })
            .catch(() => {});
          await notifyStaffMovement({
            tenantId: rt.tenantId,
            instanceId: rt.id,
            sock: rt.sock,
            group,
            globalAdminGroupJid,
            category: 'moderation_delete',
            actionTitle: 'Proteção Anti-Scam Acionada',
            actorName: 'Blindagem Anti-Scam',
            targetName: senderName,
            targetJid: senderJid,
            details: `${scamRes.reason} (Trust Score: ${scamRes.trustScore}, penalidade: ${pen})`,
            excerpt: text || undefined,
          }).catch(() => {});
          continue;
        } else {
          void trustScoreService.recordCleanInteraction(rt.tenantId, remoteJid, senderJid).catch(() => {});
        }

        // 1a-bis. Guardião de Tópico & Direcionamento Educado (conversa sem strike inicial -> strike só se persistir)
        if (text && !isAdmin && !isOwner && group.config.topicRedirect?.enabled) {
          const redirRes = await topicRedirectService
            .evaluateAndHandle({
              tenantId: rt.tenantId,
              instanceId: rt.id,
              sock: rt.sock,
              group,
              globalAdminGroupJid,
              msg: normalizedMsg,
              senderJid,
              senderName,
              text,
              isAdmin: isAdmin || isOwner,
            })
            .catch(() => ({ handled: false, strikeApplied: false }));
          if (redirRes.handled) continue;
        }

        // X9: Cache de mensagem e detecção de edição/exclusão
        const rawMsgId = normalizedMsg.key?.id || '';
        const protoMsg = normalizedMsg.message?.protocolMessage;
        if (protoMsg?.type === 0 && protoMsg?.key?.id) {
          await x9Service.onMessageDeleted({
            instanceId: rt.id,
            sock: rt.sock,
            group,
            msgId: protoMsg.key.id,
            actorJid: senderJid,
            globalAdminGroupJid,
          });
          continue;
        }
        if (protoMsg?.type === 14 && protoMsg?.key?.id) {
          const editedText =
            protoMsg.editedMessage?.conversation ||
            protoMsg.editedMessage?.extendedTextMessage?.text ||
            '';
          await x9Service.onMessageEdited({
            instanceId: rt.id,
            sock: rt.sock,
            group,
            msgId: protoMsg.key.id,
            senderJid,
            senderName,
            newText: editedText,
            globalAdminGroupJid,
          });
        } else if (normalizedMsg.message?.pinInChatMessage) {
          const isPin = Number(normalizedMsg.message.pinInChatMessage.type ?? 1) === 1;
          await x9Service
            .onGroupEvent({
              instanceId: rt.id,
              sock: rt.sock,
              group,
              eventType: 'pinned',
              detail: isPin
                ? `Uma mensagem foi *fixada* em *${group.name}* por @${cleanJidDigits(senderJid)}.`
                : `Uma mensagem fixada foi *desafixada* em *${group.name}* por @${cleanJidDigits(senderJid)}.`,
              mentions: [senderJid],
              actorJid: senderJid,
              globalAdminGroupJid,
            })
            .catch(() => {});
        } else if (rawMsgId) {
          x9Service.cacheMessage(rawMsgId, {
            groupJid: remoteJid,
            senderJid,
            senderName,
            text,
            mediaType: normalizedMsg.message?.stickerMessage ? 'figurinha' : normalizedMsg.message?.imageMessage ? 'imagem' : '',
          });
        }

        // Leveling XP + Analytics + Contador humano de cadência + NexusMind + Cloner + Ponte Omnichannel (0 Tokens)
        void analyticsService.trackEvent(rt.tenantId, remoteJid, 'messages', 1).catch(() => {});
        if (text && !/^[!/\.#]/.test(text.trim())) {
          void communityEngagementRepository
            .incrementHumanMessageCounter(rt.tenantId, remoteJid, ['emoji_gold', 'study'])
            .catch(() => {});
        }
        if (text && group.config.nexusMind?.enabled !== false && group.config.nexusMind?.learnFromMessages !== false) {
          void nexusMindService
            .observeGroupMessage({
              tenantId: rt.tenantId,
              groupJid: remoteJid,
              groupName: group.name,
              senderJid,
              senderPhone: cleanJidDigits(senderJid),
              senderName,
              isSenderAdmin: isAdmin,
              isSenderOwner: isOwner,
              text,
              autoCaptureMoments: group.config.nexusMind?.autoCaptureMoments !== false,
              adminCrossGroupMemory: group.config.nexusMind?.adminCrossGroupMemory !== false,
            })
            .catch(() => {});
        }
        if (text) {
          void offerClonerService
            .handleIncomingOfferMessage({
              tenantId: rt.tenantId,
              sourceGroupJid: remoteJid,
              messageText: text,
            })
            .catch(() => {});
          void omnichannelService
            .bridgeWhatsAppToRemote({
              tenantId: rt.tenantId,
              groupJid: remoteJid,
              groupName: group.name,
              senderName,
              text,
            })
            .catch(() => {});
        }

        // Leveling XP
        await levelingService.recordMessageXp({
          tenantId: rt.tenantId,
          instanceId: rt.id,
          sock: rt.sock,
          group,
          senderJid,
          senderName,
        });

        // Sistema AFK (limpar ao falar + avisar menções)
        const wasAfk = await automationExtrasService.clearAfkIfPresent(rt.tenantId, remoteJid, senderJid);
        if (wasAfk) {
          await sendQueue.sendHumanizedText(
            rt.id,
            rt.sock,
            remoteJid,
            `👋 Bem-vindo(a) de volta, @${senderJid.split('@')[0].split(':')[0]}! Seu status AFK foi removido.`,
            { mentions: [senderJid], simulateTyping: false }
          );
        }
        const mentioned = normalizedMsg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
        if (Array.isArray(mentioned) && mentioned.length > 0) {
          const afkHits = await automationExtrasService.findAfkMentions(rt.tenantId, remoteJid, mentioned);
          for (const hit of afkHits) {
            await sendQueue.sendHumanizedText(
              rt.id,
              rt.sock,
              remoteJid,
              `💤 @${hit.memberJid.split('@')[0].split(':')[0]} está AFK: *${hit.reason}*`,
              { mentions: [hit.memberJid], simulateTyping: false }
            );
          }
        }

        // Sticker-Command (SHA-256 -> comando) & Figurinhas Falantes (SHA-256 -> Áudio PTT)
        if (normalizedMsg.message?.stickerMessage?.fileSha256) {
          const sha = Buffer.from(normalizedMsg.message.stickerMessage.fileSha256).toString('base64');
          if (group.config.autoSticker?.stickerCommandsEnabled) {
            const mappedCmd = await automationExtrasService.lookupStickerCommand(rt.tenantId, remoteJid, sha);
            if (mappedCmd) {
              await commandRouter.tryHandle({
                tenantId: rt.tenantId,
                instanceId: rt.id,
                sock: rt.sock,
                group,
                globalAdminGroupJid,
                msg: normalizedMsg,
                senderJid,
                senderName,
                text: mappedCmd,
                isAdmin,
                resolveSocket: (jid, prefId) => this.resolveSocketForGroup(rt.tenantId, jid, prefId),
              });
              continue;
            }
          }

          // Figurinha Falante: toca o áudio PTT OGG Opus vinculado automaticamente quando enviada no grupo!
          const audioLink = await automationExtrasService
            .lookupStickerAudioLink(rt.tenantId, remoteJid, sha)
            .catch(() => null);
          if (audioLink && audioLink.audioBase64 && automationExtrasService.checkAndMarkStickerAudioCooldown(remoteJid, sha)) {
            const audBuf = Buffer.from(audioLink.audioBase64, 'base64');
            if (audBuf.length > 200) {
              await sendQueue
                .sendVoiceNotePtt(rt.id, rt.sock, remoteJid, audBuf, {
                  mimetype: audioLink.audioMimetype || 'audio/ogg; codecs=opus',
                  seconds: audioLink.durationSec || undefined,
                  quoted: normalizedMsg,
                  tenantId: rt.tenantId,
                })
                .catch(() => {});
              void automationExtrasService.incrementStickerAudioPlayCount(audioLink.id).catch(() => {});
            }
          }
        }

        // Captura respostas diretas a mensagens do bot em grupos para a Inbox do Painel
        const botPhoneDigits = cleanJidDigits(rt.userPhone || rt.sock?.user?.id || '');
        const botLidDigits = cleanJidDigits(rt.userLid || '');
        const quotedParticipantDigits = cleanJidDigits(contextInfo?.participant || '');
        if (
          contextInfo?.quotedMessage &&
          quotedParticipantDigits &&
          (quotedParticipantDigits === botPhoneDigits || (botLidDigits && quotedParticipantDigits === botLidDigits))
        ) {
          const qParsed = extractBaileysMessageContent(contextInfo.quotedMessage);
          inboxRepository
            .insertInboxMessage({
              tenantId: rt.tenantId,
              instanceId: rt.id,
              chatJid: remoteJid,
              senderJid,
              senderName,
              groupJid: remoteJid,
              groupName: group.name,
              direction: 'IN',
              isDm: false,
              messageText: text || '[mídia]',
              quotedBotText: qParsed.text?.slice(0, 500) || '[mensagem do bot]',
              waMessageId: msg.key?.id || null,
            })
            .catch(() => {});
        }

        // 1b. Interceptacao instantanea do Desafio Emoji Gold (0 tokens)
        const hitEmojiGold = await emojiGoldService
          .tryHandleIncomingMessage({
            tenantId: rt.tenantId,
            instanceId: rt.id,
            sock: rt.sock,
            group,
            senderJid,
            senderName,
            text,
          })
          .catch(() => false);
        if (hitEmojiGold) continue;

        // 1c. Interceptacao do Mini-App Interativo (!menu — clique em botão nativo `↩`, captura 1-passo ou número 0..9)
        const handledMiniAppReply = await interactiveMenuService
          .tryHandleReply(
            {
              tenantId: rt.tenantId,
              instanceId: rt.id,
              sock: rt.sock,
              group,
              msg: normalizedMsg,
              senderJid,
              senderName,
              isAdmin,
              isOwner,
            },
            text,
            interactiveButtonId
          )
          .catch(() => false);
        if (handledMiniAppReply) continue;

        // 1d. Interceptacao de escolha interativa do !play (1 = MP3 / 2 = Vídeo MP4 / 0 = Cancelar)
        const handledPlayChoice = await mediaDownloadService
          .tryHandlePendingPlayChoice({
            tenantId: rt.tenantId,
            instanceId: rt.id,
            sock: rt.sock,
            groupJid: remoteJid,
            msg: normalizedMsg,
            senderJid,
            text,
            botIsAdmin: group.botIsAdmin,
          })
          .catch(() => false);
        if (handledPlayChoice) continue;

        // 2. Comandos (!fechar,!abrir,!ban, etc.)
        const handledCmd = await commandRouter.tryHandle({
          tenantId: rt.tenantId,
          instanceId: rt.id,
          sock: rt.sock,
          group,
          globalAdminGroupJid,
          msg: normalizedMsg,
          senderJid,
          senderName,
          text,
          isAdmin,
          isOwner,
          resolveSocket: (jid, prefId) => this.resolveSocketForGroup(rt.tenantId, jid, prefId),
        });
        if (handledCmd) continue;

        // Auto-Figurinha (imagens/videos) e Auto-Download de links detectados no chat
        const handledPassiveMedia = await automationExtrasService
          .handlePassiveMediaAutomation({
            instanceId: rt.id,
            sock: rt.sock,
            group,
            msg: normalizedMsg,
            text,
          })
          .catch(() => false);
        if (handledPassiveMedia && !text.trim()) continue;

        if (!text.trim()) continue;

        // Saudação & Auto-Resposta
        const greeted = await automationExtrasService.handleGreeting({
          instanceId: rt.id,
          sock: rt.sock,
          group,
          senderJid,
          senderName,
          text,
          msg: normalizedMsg,
        });
        if (!greeted) {
          await automationExtrasService.handleAutoResponse({
            tenantId: rt.tenantId,
            instanceId: rt.id,
            sock: rt.sock,
            group,
            senderJid,
            senderName,
            text,
            botName: tenantData?.tenant.aiName,
          });
        }

        // 3. Registra na memoria contextual da IA
        await recordMemoryMessage({
          tenantId: rt.tenantId,
          groupJid: remoteJid,
          senderJid,
          senderName,
          role: 'user',
          text,
        });

        webhookDispatcher
          .dispatch(rt.tenantId, 'message.received', {
            groupJid: remoteJid,
            groupName: group.name,
            senderJid,
            senderName,
            text,
          })
          .catch(() => {});

        workflowEngine
          .triggerEvent(rt.tenantId, 'trigger.whatsapp_message', {
            instanceId: rt.id,
            groupJid: remoteJid,
            groupName: group.name,
            senderJid,
            senderName,
            text,
          })
          .catch(() => {});

        // 4. Checa se usuario tem apresentacao pendente, rejeitada ou em espera humana
        const presRow = await groupsRepository.findPendingOrHoldPresentation(rt.tenantId, remoteJid, senderJid);
        const isPending = Boolean(presRow);

        if (presRow && group.config.presentationEnabled) {
          const hasMediaAttachment = Boolean(
            normalizedMsg.message?.imageMessage ||
              normalizedMsg.message?.videoMessage ||
              normalizedMsg.message?.audioMessage ||
              normalizedMsg.message?.documentMessage
          );
          if (hasMediaAttachment && group.config.allowMediaPresentation === false) {
            await sendQueue
              .sendHumanizedText(
                rt.id,
                rt.sock,
                remoteJid,
                `${formatMentionTag(senderJid)}, neste grupo a apresentação precisa ser enviada em *texto* (mídias não contam como apresentação).`,
                { mentions: [senderJid], quoted: normalizedMsg, simulateTyping: false }
              )
              .catch(() => {});
          } else {
            const cleanPresText = text.trim();
            const shouldTrackAttempt = cleanPresText.length >= 12 && !cleanPresText.startsWith('!');
            if (shouldTrackAttempt) {
              await groupsRepository
                .updateLastPresentationText(presRow.id, cleanPresText.slice(0, 1000))
                .catch(() => {});
            }

            if (presRow.presentation_status === 'PENDING' || presRow.presentation_status === 'REJECTED') {
              const evalRes = await fridayEngine.evaluatePresentation({
                tenantId: rt.tenantId,
                criteriaPrompt: group.config.introCriteriaPrompt,
                requireFields: group.config.requireIntroFields,
                senderName,
                messageText: text,
                presentationEvalMode: group.config.presentationEvalMode,
              });
              if (evalRes.isPresentation) {
              await groupsRepository.approvePresentationBySystem({
                memberId: presRow.id,
                approvedBy: 'IA Automática',
                memberName: evalRes.extractedName || senderName,
                presentationText: text.slice(0, 1000),
                lastPresentationText: cleanPresText.slice(0, 1000) || null,
                reviewNote: evalRes.reason || null,
              });
              if (group.config.reactOnApproved && group.config.approvedEmoji?.trim()) {
                await rt.sock.sendMessage(remoteJid, {
                  react: { text: group.config.approvedEmoji.trim(), key: msg.key },
                }).catch(() => {});
              }
              const mentionTag = formatMentionTag(senderJid);
              const approvedMsg = renderGroupTemplate(group.config.templates.presentationApproved, {
                mentionTag,
                senderJid,
                name: evalRes.extractedName || senderName,
                groupJid: remoteJid,
                groupName: group.name,
                communityName: group.communityName || group.name,
                participantsCount: group.participantsCount,
                rulesText: group.description,
                timezone: group.config.nightTimezone || 'America/Sao_Paulo',
              });
              if (approvedMsg.trim()) {
                await sendQueue.sendHumanizedText(rt.id, rt.sock, remoteJid, approvedMsg, {
                  mentions: [senderJid],
                  groupName: group.name,
                  communityName: group.communityName,
                  senderName: evalRes.extractedName || senderName,
                  quoted: msg,
                  readKey: msg.key,
                  simulateTyping: true,
                });
              }
              // Envia Cartão Visual HD de Ficha de Apresentação Aprovada quando habilitado
              if (
                group.config.welcomeCard?.presentationCardEnabled !== false &&
                (group.config.welcomeCard?.enabled || group.config.welcomeCard?.presentationCardEnabled)
              ) {
                try {
                  const [memberAvatarBuffer, groupAvatarBuffer] = await Promise.all([
                    mediaStickerToolsService.fetchProfilePictureBuffer(rt.sock, senderJid).catch(() => null),
                    mediaStickerToolsService.fetchProfilePictureBuffer(rt.sock, remoteJid).catch(() => null),
                  ]);
                  const presCardBuf = await mediaStickerToolsService.generatePresentationApprovedCardPng({
                    memberName: evalRes.extractedName || senderName,
                    memberPhone: senderJid,
                    groupName: group.name,
                    presentationText: cleanPresText,
                    participantsCount: group.participantsCount,
                    theme: group.config.welcomeCard?.theme || 'emerald',
                    memberAvatarBuffer,
                    groupAvatarBuffer,
                    customBgUrl: group.config.welcomeCard?.customBgUrl || null,
                  });
                  await sendQueue.enqueue(rt.id, () =>
                    rt.sock.sendMessage(
                      remoteJid,
                      {
                        image: presCardBuf,
                        caption: `✅ *Apresentação confirmada!* Bem-vindo(a), ${mentionTag}!`,
                        mentions: [normalizeMentionJid(senderJid)],
                      },
                      { quoted: msg }
                    )
                  );
                } catch {}
              }
              webhookDispatcher
                .dispatch(rt.tenantId, 'presentation.approved', {
                  groupJid: remoteJid,
                  groupName: group.name,
                  senderJid,
                  senderName: evalRes.extractedName || senderName,
                })
                .catch(() => {});
              await logService.record({
                tenantId: rt.tenantId,
                instanceId: rt.id,
                category: 'presentation',
                severity: 'action',
                groupJid: remoteJid,
                groupName: group.name,
                targetJid: senderJid,
                targetName: evalRes.extractedName || senderName,
                title: `Apresentação aprovada automaticamente: ${evalRes.extractedName || senderName}`,
                actionTaken: 'presentation_approved_ai',
                details: { reason: evalRes.reason, text },
              });
              continue;
            } else if (evalRes.needsHumanReview && shouldTrackAttempt) {
              await groupsRepository.holdPresentationReview({
                memberId: presRow.id,
                lastPresentationText: cleanPresText.slice(0, 1000),
                reviewNote: evalRes.reason || 'Aguardando revisão dos administradores',
              });
              await notifyStaffMovement({
                tenantId: rt.tenantId,
                instanceId: rt.id,
                sock: rt.sock,
                group,
                globalAdminGroupJid,
                category: 'admin_action',
                actionTitle: 'Apresentação Aguardando Revisão Humana',
                targetName: senderName,
                targetJid: senderJid,
                details: `${evalRes.reason}. Revise no painel em Controle de Moderação > Apresentações.`,
                excerpt: cleanPresText.slice(0, 220),
              }).catch(() => {});
              await logService.record({
                tenantId: rt.tenantId,
                instanceId: rt.id,
                category: 'presentation',
                severity: 'warn',
                groupJid: remoteJid,
                groupName: group.name,
                targetJid: senderJid,
                targetName: senderName,
                title: `Apresentação em espera humana (ON_HOLD): ${senderName}`,
                actionTaken: 'presentation_on_hold',
                details: { reason: evalRes.reason, text },
              });
            }
          }
          }
        }

        // 4b. Detector natural de pedido de PDF no chat (ex: "alguém tem o PDF do livro X?")
        if (group.config.pdfAssistant?.enabled !== false && group.config.pdfAssistant?.autoDetectInChat !== false) {
          const detectedPdfQuery = pdfFinderService.detectNaturalPdfRequest(text);
          if (detectedPdfQuery) {
            const pdfHandled = await pdfFinderService
              .handleGroupPdfRequest({
                tenantId: rt.tenantId,
                instanceId: rt.id,
                sock: rt.sock,
                group,
                msg: normalizedMsg,
                senderJid,
                senderName,
                query: detectedPdfQuery,
                isCommand: false,
              })
              .catch(() => false);
            if (pdfHandled) continue;
          }
        }

        // 4c. Análise interativa de respostas em Estudo & Debate ativo do grupo (funciona tanto agendado quanto publicado manualmente)
        if (group.config.studies?.analyzeMemberReplies !== false) {
          const quotedParsedText = contextInfo?.quotedMessage
            ? extractBaileysMessageContent(contextInfo.quotedMessage).text
            : null;
          const studyHandled = await studyDebateService
            .tryHandleStudyReply({
              tenantId: rt.tenantId,
              instanceId: rt.id,
              sock: rt.sock,
              group,
              msg: normalizedMsg,
              senderJid,
              senderName,
              text,
              quotedStanzaId: contextInfo?.stanzaId || null,
              quotedText: quotedParsedText || null,
            })
            .catch(() => false);
          if (studyHandled) continue;
        }

        // 5. Acionamento da IA Conversacional Humanizada (Gege)
        let effectiveBotLid = rt.userLid || rt.sock?.user?.lid || rt.sock?.authState?.creds?.me?.lid || null;
        const effectiveBotPhone = rt.userPhone || cleanJidDigits(rt.sock?.user?.id || rt.sock?.authState?.creds?.me?.id);

        if (
          !cleanJidDigits(effectiveBotLid) &&
          effectiveBotPhone &&
          (mentionedJids.some((m) => m.includes('@lid')) || contextInfo?.participant?.includes('@lid'))
        ) {
          try {
            const meta = await rt.sock?.groupMetadata?.(remoteJid);
            const meParticipant = (meta?.participants || []).find(
              (p: any) =>
                cleanJidDigits(p.phoneNumber) === effectiveBotPhone ||
                cleanJidDigits(p.id) === effectiveBotPhone
            );
            if (meParticipant?.id?.includes('@lid')) {
              effectiveBotLid = `${cleanJidDigits(meParticipant.id)}@lid`;
              rt.userLid = effectiveBotLid;
              instancesRepository.updateLid(rt.id, effectiveBotLid).catch(() => {});
              jidResolver
                .recordMapping({
                  tenantId: rt.tenantId,
                  lid: meParticipant.id,
                  phoneJid: `${effectiveBotPhone}@s.whatsapp.net`,
                  pushName: rt.userName || null,
                })
                .catch(() => {});
            }
          } catch {}
        }

        const { isMentioned, isReplyingBot } = await detectBotMentionOrReply({
          tenantId: rt.tenantId,
          text,
          contextInfo,
          mentionedJids,
          botPhone: effectiveBotPhone,
          botLid: effectiveBotLid,
          aiName: tenantData?.tenant.aiName,
        });

        if (!group.config.aiEnabled) {
          if (isMentioned || isReplyingBot) {
            console.log(
              `[WhatsAppSessionManager] Bot marcado/respondido em "${group.name}" (${remoteJid}), mas aiEnabled=false.`
            );
          }
          continue;
        }

        let shouldTriggerAi = false;
        if (group.config.aiTriggerMode === 'mention_or_reply') {
          shouldTriggerAi = isMentioned || isReplyingBot;
        } else if (group.config.aiTriggerMode === 'keywords') {
          const lower = text.toLowerCase();
          shouldTriggerAi =
            isMentioned ||
            isReplyingBot ||
            (group.config.aiKeywords || []).some((kw) => kw.trim() && lower.includes(kw.toLowerCase().trim()));
        } else if (group.config.aiTriggerMode === 'active_debate') {
          const trimmedForDebate = text.trim();
          const isNoiseOnly = /^(?:k+|h+a+h+a+|r+s+|o+i+|o+l[aá]+|blz|ok|sim|n[aã]o|top|show|valeu|obrigad[oa]|am[eé]m|[\W_]+)$/i.test(
            trimmedForDebate
          );
          shouldTriggerAi =
            isMentioned ||
            isReplyingBot ||
            (!isNoiseOnly &&
              ((trimmedForDebate.includes('?') && trimmedForDebate.length >= 15) ||
                trimmedForDebate.length >= 34));
        }

        if (!shouldTriggerAi) continue;

        const cdKey = `${rt.tenantId}:${remoteJid}`;
        const lastAiAt = this.aiCooldownMap.get(cdKey) || 0;
        const configuredCdSec = Math.max(4, Number(group.config.aiCooldownSeconds || 4));
        // Guarda anti-queima de cota (429): no modo active_debate sem menção direta, impõe pausa mínima de 18s
        const effectiveCdSec =
          !isMentioned && !isReplyingBot && group.config.aiTriggerMode === 'active_debate'
            ? Math.max(18, configuredCdSec)
            : configuredCdSec;
        const cdMs = effectiveCdSec * 1000;
        if (!isMentioned && !isReplyingBot && Date.now() - lastAiAt < cdMs) continue;
        this.aiCooldownMap.set(cdKey, Date.now());

        console.log(
          `[WhatsAppSessionManager] Acionando IA "${tenantData?.tenant.aiName || 'Gege'}" em "${group.name}" (${remoteJid}) | mention=${isMentioned} reply=${isReplyingBot} mode=${group.config.aiTriggerMode}`
        );

        // Proteção Anti-Surto / Anti-Loop antes de disparar resposta automática da IA
        const loopCheck = botSafetyGuardService.recordBotReplyAndCheckLoop(
          rt.tenantId,
          remoteJid,
          group.config.aiBehavior?.antiLoopMaxReplies15s || 6
        );
        if (loopCheck.tripped) {
          group.config.botEnabled = false;
          await groupsRepository.updateGroupConfigByJid(rt.tenantId, remoteJid, JSON.stringify(group.config)).catch(() => {});
          await notifyCommunityStaff({
            tenantId: rt.tenantId,
            instanceId: rt.id,
            sock: rt.sock,
            group,
            globalAdminGroupJid,
            text: `🚨 *FREIO ANTI-SURTO ACIONADO*\nO bot disparou *${loopCheck.count}* respostas automáticas em menos de 15s no grupo *${group.name}* e foi *pausado automaticamente* neste grupo para segurança.\nUse \`!bot on\` quando desejar religar.`,
          }).catch(() => {});
          await logService
            .record({
              tenantId: rt.tenantId,
              instanceId: rt.id,
              category: 'security',
              severity: 'error',
              groupJid: remoteJid,
              groupName: group.name,
              title: `Auto-pausa anti-surto acionada (${loopCheck.count} respostas em 15s)`,
              actionTaken: 'bot_auto_paused_loop',
            })
            .catch(() => {});
          continue;
        }

        const speakerRole: 'OWNER' | 'ADMIN' | 'MEMBER' | 'NEWCOMER' = isOwner
          ? 'OWNER'
          : isAdmin
            ? 'ADMIN'
            : isPending
              ? 'NEWCOMER'
              : 'MEMBER';
        const memberTrustScore = await trustScoreService
          .getTrustScore(rt.tenantId, remoteJid, senderJid)
          .catch(() => 60);

        const aiResult = await fridayEngine.processConversation({
          tenantId: rt.tenantId,
          instanceId: rt.id,
          group,
          groupJid: remoteJid,
          senderJid,
          senderName,
          messageText: text,
          isPendingPresentation: isPending,
          senderRole: speakerRole,
          memberTrustScore,
        });

        if (aiResult.approvedPresentation && isPending && presRow) {
          await groupsRepository.approvePresentationBySystem({
            memberId: presRow.id,
            approvedBy: tenantData?.tenant.aiName || 'Gege',
            presentationText: text.slice(0, 1000),
          });
          if (
            group.config.welcomeCard?.presentationCardEnabled !== false &&
            (group.config.welcomeCard?.enabled || group.config.welcomeCard?.presentationCardEnabled)
          ) {
            try {
              const [memberAvatarBuffer, groupAvatarBuffer] = await Promise.all([
                mediaStickerToolsService.fetchProfilePictureBuffer(rt.sock, senderJid).catch(() => null),
                mediaStickerToolsService.fetchProfilePictureBuffer(rt.sock, remoteJid).catch(() => null),
              ]);
              const presCardBuf = await mediaStickerToolsService.generatePresentationApprovedCardPng({
                memberName: aiResult.approvedPresentation.extractedName || senderName,
                memberPhone: senderJid,
                groupName: group.name,
                presentationText: text.trim().slice(0, 500),
                participantsCount: group.participantsCount,
                theme: group.config.welcomeCard?.theme || 'emerald',
                memberAvatarBuffer,
                groupAvatarBuffer,
                customBgUrl: group.config.welcomeCard?.customBgUrl || null,
              });
              await sendQueue.enqueue(rt.id, () =>
                rt.sock.sendMessage(
                  remoteJid,
                  {
                    image: presCardBuf,
                    caption: `✅ *Apresentação confirmada!* Bem-vindo(a), ${formatMentionTag(senderJid)}!`,
                    mentions: [normalizeMentionJid(senderJid)],
                  },
                  { quoted: msg }
                )
              );
            } catch {}
          }
        }

        if (aiResult.shouldMentionAdmins) {
          const adminJids = await getGroupAdminJids(rt.sock, remoteJid);
          const mentionLabels = adminJids.map((j) => `@${j.split('@')[0].split(':')[0]}`).join(' ');
          const finalReply = `${aiResult.replyText}\n\n[CHAMADO] *Chamando a administração:* ${mentionLabels}`;

          await sendQueue.sendHumanizedText(rt.id, rt.sock, remoteJid, finalReply, {
            quoted: msg,
            readKey: msg.key,
            mentions: Array.from(new Set([...adminJids, ...(aiResult.mentionedJids || [])])),
            groupMentions: aiResult.groupMentions,
            groupName: group.name,
            communityName: group.communityName,
            senderName,
            simulateTyping: tenantData?.tenant.aiTypingSimulation ?? true,
            splitLongMessages: false,
          });

          await notifyCommunityStaff({
            tenantId: rt.tenantId,
            instanceId: rt.id,
            sock: rt.sock,
            group,
            globalAdminGroupJid,
            text: `[AVISO] *ALERTA DA IA PARA ADMINISTRAÇÃO*\n\nComunidade: *${group.communityName || 'Geral'}*\nGrupo: *${group.name}*\nMembro: ${senderName}\nMotivo: ${aiResult.adminAlertReason}\nResumo: ${aiResult.adminAlertSummary}`,
          });
        } else if (aiResult.replyText) {
          void analyticsService.trackEvent(rt.tenantId, remoteJid, 'ai_replies', 1).catch(() => {});
          const incomingWasAudio = Boolean(normalizedMsg.message?.audioMessage);
          const shouldReplyVoice =
            Boolean(group.config.voiceReply?.enabled) &&
            (Boolean(group.config.voiceReply?.replyAudioWithAudio) ? incomingWasAudio : true);

          if (shouldReplyVoice) {
            try {
              const tts = await voiceTtsService.synthesizeSpeech({
                tenantId: rt.tenantId,
                text: aiResult.replyText,
                provider: group.config.voiceReply?.provider || 'auto_natural',
                voiceName: group.config.voiceReply?.voiceName || 'Aoede',
                voiceStyle: group.config.voiceReply?.voiceStyle || 'natural',
              });
              await sendQueue.sendVoiceNotePtt(rt.id, rt.sock, remoteJid, tts.audioBuffer, {
                mimetype: tts.mimeType,
                seconds: tts.seconds,
                waveform: tts.waveform,
                alreadyOpus: tts.mimeType.includes('opus'),
                quoted: msg,
                tenantId: rt.tenantId,
              });
            } catch (voiceErr: any) {
              console.warn('[WhatsAppSessionManager] Falha ao sintetizar áudio PTT, enviando texto:', voiceErr?.message || voiceErr);
              await sendQueue.sendHumanizedText(rt.id, rt.sock, remoteJid, aiResult.replyText, {
                quoted: msg,
                readKey: msg.key,
                mentions: aiResult.mentionedJids,
                groupMentions: aiResult.groupMentions,
                groupName: group.name,
                communityName: group.communityName,
                senderName,
                simulateTyping: tenantData?.tenant.aiTypingSimulation ?? true,
                splitLongMessages: tenantData?.tenant.aiSplitMessages ?? true,
              });
            }
          } else {
            await sendQueue.sendHumanizedText(rt.id, rt.sock, remoteJid, aiResult.replyText, {
              quoted: msg,
              readKey: msg.key,
              mentions: aiResult.mentionedJids,
              groupMentions: aiResult.groupMentions,
              groupName: group.name,
              communityName: group.communityName,
              senderName,
              simulateTyping: tenantData?.tenant.aiTypingSimulation ?? true,
              splitLongMessages: tenantData?.tenant.aiSplitMessages ?? true,
            });
          }
          if (aiResult.stickerBuffer) {
            const sentStk = await rt.sock
              .sendMessage(remoteJid, { sticker: aiResult.stickerBuffer }, { quoted: msg })
              .catch(() => null);
            if (aiResult.stickerAudioBuffer && aiResult.stickerAudioBuffer.length > 200) {
              await sendQueue
                .sendVoiceNotePtt(rt.id, rt.sock, remoteJid, aiResult.stickerAudioBuffer, {
                  mimetype: aiResult.stickerAudioMimetype || 'audio/ogg; codecs=opus',
                  quoted: sentStk || msg,
                  tenantId: rt.tenantId,
                })
                .catch(() => {});
            }
          }
        } else {
          const keyDiag = await tenantService.resolveGeminiKey(rt.tenantId).catch(() => null);
          console.warn(
            `[WhatsAppSessionManager] IA acionada em "${group.name}" (${remoteJid}), mas replyText veio vazio.${keyDiag?.error ? ` Motivo: ${keyDiag.error}` : ''}`
          );
        }
      } catch (err: any) {
        console.error('[WhatsAppSessionManager] Erro ao processar mensagem:', err?.message || err);
      }
    }
  }
}

const MESSAGE_WRAPPER_KEYS = [
  'ephemeralMessage',
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'documentWithCaptionMessage',
  'editedMessage',
  'deviceSentMessage',
  'groupMentionedMessage',
  'botInvokeMessage',
] as const;

export function unwrapBaileysMessageContent(message: any): any {
  let current = message;
  for (let depth = 0; depth < 8 && current && typeof current === 'object'; depth++) {
    if (current.protocolMessage?.editedMessage) {
      current = current.protocolMessage.editedMessage;
      continue;
    }
    let unwrapped: any = null;
    for (const key of MESSAGE_WRAPPER_KEYS) {
      if (current[key]?.message) {
        unwrapped = current[key].message;
        break;
      }
    }
    if (!unwrapped) break;
    current = unwrapped;
  }
  return current;
}

export function extractBaileysMessageContent(rawMessage: any): {
  content: any;
  text: string;
  contextInfo: any;
  mentionedJids: string[];
  interactiveButtonId: string | null;
} {
  const content = unwrapBaileysMessageContent(rawMessage);
  if (!content || typeof content !== 'object') {
    return { content: rawMessage, text: '', contextInfo: null, mentionedJids: [], interactiveButtonId: null };
  }

  let nativeFlowButtonId: string | null = null;
  let nativeFlowDisplayText = '';
  const nativeResp = content.interactiveResponseMessage?.nativeFlowResponseMessage;
  if (nativeResp?.paramsJson) {
    try {
      const parsed = JSON.parse(String(nativeResp.paramsJson));
      if (parsed?.id) nativeFlowButtonId = String(parsed.id).trim();
      if (parsed?.display_text) nativeFlowDisplayText = String(parsed.display_text).trim();
    } catch {}
  }

  const interactiveButtonId =
    nativeFlowButtonId ||
    (content.buttonsResponseMessage?.selectedButtonId
      ? String(content.buttonsResponseMessage.selectedButtonId).trim()
      : null) ||
    (content.listResponseMessage?.singleSelectReply?.selectedRowId
      ? String(content.listResponseMessage.singleSelectReply.selectedRowId).trim()
      : null) ||
    (content.templateButtonReplyMessage?.selectedId
      ? String(content.templateButtonReplyMessage.selectedId).trim()
      : null) ||
    null;

  const text =
    content.conversation ||
    content.extendedTextMessage?.text ||
    content.imageMessage?.caption ||
    content.videoMessage?.caption ||
    content.documentMessage?.caption ||
    content.interactiveResponseMessage?.body?.text ||
    nativeFlowDisplayText ||
    content.buttonsResponseMessage?.selectedDisplayText ||
    content.listResponseMessage?.title ||
    content.templateButtonReplyMessage?.selectedDisplayText ||
    '';

  const contextInfo =
    content.extendedTextMessage?.contextInfo ||
    content.imageMessage?.contextInfo ||
    content.videoMessage?.contextInfo ||
    content.documentMessage?.contextInfo ||
    content.audioMessage?.contextInfo ||
    content.stickerMessage?.contextInfo ||
    content.interactiveResponseMessage?.contextInfo ||
    content.buttonsResponseMessage?.contextInfo ||
    content.listResponseMessage?.contextInfo ||
    content.templateButtonReplyMessage?.contextInfo ||
    rawMessage?.extendedTextMessage?.contextInfo ||
    null;

  const mentionedJids: string[] = Array.isArray(contextInfo?.mentionedJid)
    ? contextInfo.mentionedJid.filter(Boolean)
    : [];

  return { content, text: String(text || ''), contextInfo, mentionedJids, interactiveButtonId };
}

export async function detectBotMentionOrReply(params: {
  tenantId: string;
  text: string;
  contextInfo: any;
  mentionedJids: string[];
  botPhone?: string | null;
  botLid?: string | null;
  aiName?: string | null;
}): Promise<{ isMentioned: boolean; isReplyingBot: boolean }> {
  const botPhoneDigits = cleanJidDigits(params.botPhone);
  const botLidDigits = cleanJidDigits(params.botLid);

  const matchesBotJid = async (jid?: string | null): Promise<boolean> => {
    if (!jid) return false;
    const digits = cleanJidDigits(jid);
    if (!digits) return false;
    if (botPhoneDigits && digits === botPhoneDigits) return true;
    if (botLidDigits && digits === botLidDigits) return true;
    try {
      const resolved = await jidResolver.resolve(params.tenantId, jid);
      const resolvedPhone = cleanJidDigits(resolved.phoneNumber || resolved.phoneJid);
      const resolvedLid = cleanJidDigits(resolved.lid);
      if (botPhoneDigits && resolvedPhone === botPhoneDigits) return true;
      if (botLidDigits && resolvedLid === botLidDigits) return true;
    } catch {}
    return false;
  };

  let isMentioned = false;
  for (const m of params.mentionedJids) {
    if (await matchesBotJid(m)) {
      isMentioned = true;
      break;
    }
  }

  if (!isMentioned && params.text) {
    const lower = params.text.toLowerCase();
    if (botPhoneDigits && lower.includes(`@${botPhoneDigits}`)) {
      isMentioned = true;
    } else if (botLidDigits && lower.includes(`@${botLidDigits}`)) {
      isMentioned = true;
    } else if (params.aiName && params.aiName.trim().length >= 2) {
      const escaped = params.aiName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const nameMentionRegex = new RegExp(`(?:^|\\s)@${escaped}(?:\\b|\\s|$|,|!|\\?|:)`, 'i');
      // Reconhece também chamada direta pelo nome sem @ no início da frase (ex: "Gege, me ajuda" ou "Oi Gege!")
      const directCallRegex =
        params.aiName.trim().length >= 3
          ? new RegExp(`^(?:(?:oi+|ol[aá]+|ei+|hey|opa|fala|salve)[,!\\s]+)?${escaped}(?:\\s*[,!?:\\-]|\\s+\\S)`, 'i')
          : null;
      if (nameMentionRegex.test(params.text) || (directCallRegex && directCallRegex.test(params.text.trim()))) {
        isMentioned = true;
      }
    }
  }

  let isReplyingBot = false;
  if (params.contextInfo?.participant) {
    isReplyingBot = await matchesBotJid(params.contextInfo.participant);
  }

  return { isMentioned, isReplyingBot };
}

export const sessionManager = new WhatsAppSessionManager();
