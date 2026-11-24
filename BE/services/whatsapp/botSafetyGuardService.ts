import { tenantRepository } from '../../repositories/tenantRepository.js';
import type { EmergencyKillSwitchState, TenantGlobalSettings } from '../../types/index.js';
import { logService } from '../audit/logService.js';
import { realtimeHub } from '../audit/realtimeHub.js';
import { cleanJidDigits } from './jidResolver.js';

type KillSwitchAbortListener = (tenantId: string) => void;

interface CachedKillSwitch {
  state: EmergencyKillSwitchState;
  expiresAt: number;
}

class BotSafetyGuardService {
  private readonly killSwitchCache = new Map<string, CachedKillSwitch>();
  private readonly groupReplyTimestamps = new Map<string, number[]>();
  private readonly groupKickTimestamps = new Map<string, number[]>();
  private readonly abortListeners = new Set<KillSwitchAbortListener>();
  private readonly CACHE_TTL_MS = 5000;

  public onKillSwitchActivated(listener: KillSwitchAbortListener): () => void {
    this.abortListeners.add(listener);
    return () => this.abortListeners.delete(listener);
  }

  public invalidateCache(tenantId?: string): void {
    if (tenantId) {
      this.killSwitchCache.delete(tenantId);
    } else {
      this.killSwitchCache.clear();
    }
  }

  public async getKillSwitchState(tenantId: string, forceFresh = false): Promise<EmergencyKillSwitchState> {
    const now = Date.now();
    if (!forceFresh) {
      const cached = this.killSwitchCache.get(tenantId);
      if (cached && cached.expiresAt > now) {
        return cached.state;
      }
    }

    let state: EmergencyKillSwitchState = {
      active: false,
      activatedAt: null,
      activatedBy: null,
      reason: null,
      channel: null,
    };

    try {
      const raw = await tenantRepository.getGlobalSettingsJson(tenantId);
      const parsed: Partial<TenantGlobalSettings> = raw ? JSON.parse(raw) : {};
      if (parsed.emergencyKillSwitch && typeof parsed.emergencyKillSwitch === 'object') {
        state = {
          active: Boolean(parsed.emergencyKillSwitch.active),
          activatedAt: parsed.emergencyKillSwitch.activatedAt || null,
          activatedBy: parsed.emergencyKillSwitch.activatedBy || null,
          reason: parsed.emergencyKillSwitch.reason || null,
          channel: parsed.emergencyKillSwitch.channel || null,
        };
      }
    } catch {
      // Fallback seguro: não bloqueia se leitura falhar
    }

    this.killSwitchCache.set(tenantId, { state, expiresAt: now + this.CACHE_TTL_MS });
    return state;
  }

  public async isGloballyPaused(tenantId: string): Promise<boolean> {
    const st = await this.getKillSwitchState(tenantId);
    return Boolean(st.active);
  }

  public async setGlobalKillSwitch(params: {
    tenantId: string;
    active: boolean;
    actorName: string;
    reason?: string | null;
    channel: 'whatsapp' | 'panel' | 'auto_guard';
  }): Promise<EmergencyKillSwitchState> {
    const raw = await tenantRepository.getGlobalSettingsJson(params.tenantId).catch(() => '{}');
    let parsed: Record<string, any> = {};
    try {
      parsed = raw ? JSON.parse(raw) : {};
    } catch {
      parsed = {};
    }

    const nextState: EmergencyKillSwitchState = params.active
      ? {
          active: true,
          activatedAt: new Date().toISOString(),
          activatedBy: params.actorName,
          reason: params.reason ? String(params.reason).trim().slice(0, 300) : 'Pausa de emergência acionada',
          channel: params.channel,
        }
      : {
          active: false,
          activatedAt: null,
          activatedBy: null,
          reason: null,
          channel: null,
        };

    parsed.emergencyKillSwitch = nextState;
    await tenantRepository.updateGlobalSettingsJson(params.tenantId, JSON.stringify(parsed));
    this.killSwitchCache.set(params.tenantId, { state: nextState, expiresAt: Date.now() + this.CACHE_TTL_MS });

    // Se ativou o pânico, aborta IMEDIATAMENTE qualquer job/envio pendente nas filas deste tenant
    if (params.active) {
      for (const listener of this.abortListeners) {
        try {
          listener(params.tenantId);
        } catch {}
      }
    }

    // Sincroniza todas as abas abertas do painel via SSE em tempo real
    try {
      realtimeHub.emit(params.tenantId, 'kill_switch_changed', nextState);
    } catch {}

    await logService
      .record({
        tenantId: params.tenantId,
        category: 'security',
        severity: params.active ? 'warn' : 'action',
        actorName: params.actorName,
        title: params.active
          ? `🚨 KILL SWITCH GLOBAL ATIVADO por ${params.actorName} (${params.channel})`
          : `✅ KILL SWITCH GLOBAL DESATIVADO por ${params.actorName} (${params.channel})`,
        actionTaken: params.active ? 'emergency_kill_switch_on' : 'emergency_kill_switch_off',
        details: {
          reason: nextState.reason,
          channel: params.channel,
        },
      })
      .catch(() => {});

    return nextState;
  }

  /**
   * Anti-Surto / Anti-Loop por grupo: registra resposta automática e retorna `tripped: true`
   * se o bot disparar acima do limite seguro dentro de 15 segundos.
   */
  public recordBotReplyAndCheckLoop(
    tenantId: string,
    groupJid: string,
    maxRepliesIn15s = 6
  ): { tripped: boolean; count: number; limit: number } {
    const limit = Math.max(3, Math.min(30, Number(maxRepliesIn15s || 6)));
    const key = `${tenantId}:${groupJid}`;
    const now = Date.now();
    const windowMs = 15_000;
    const prev = (this.groupReplyTimestamps.get(key) || []).filter((ts) => now - ts <= windowMs);
    prev.push(now);
    this.groupReplyTimestamps.set(key, prev);

    if (this.groupReplyTimestamps.size > 2000) {
      this.groupReplyTimestamps.clear();
    }

    return {
      tripped: prev.length > limit,
      count: prev.length,
      limit,
    };
  }

  /**
   * Anti-Surto de expulsões: se o bot tentar expulsar mais de `limit` pessoas em 20s no mesmo grupo
   * fora de modo anti-raid explícito, aciona freio de emergência.
   */
  public recordBotKickAndCheckBurst(
    tenantId: string,
    groupJid: string,
    maxKicksIn20s = 6
  ): { tripped: boolean; count: number; limit: number } {
    const limit = Math.max(2, Math.min(25, Number(maxKicksIn20s || 6)));
    const key = `${tenantId}:${groupJid}`;
    const now = Date.now();
    const windowMs = 20_000;
    const prev = (this.groupKickTimestamps.get(key) || []).filter((ts) => now - ts <= windowMs);
    prev.push(now);
    this.groupKickTimestamps.set(key, prev);

    return {
      tripped: prev.length > limit,
      count: prev.length,
      limit,
    };
  }

  public isSenderOwner(params: {
    senderJid: string;
    ownerJids?: string[] | null;
    alertWhatsappPhone?: string | null;
    sockUserId?: string | null;
  }): boolean {
    const senderDigits = cleanJidDigits(params.senderJid);
    if (!senderDigits) return false;
    const pool = [
      ...(Array.isArray(params.ownerJids) ? params.ownerJids : []),
      ...(params.alertWhatsappPhone ? [params.alertWhatsappPhone] : []),
      ...(params.sockUserId ? [params.sockUserId] : []),
    ]
      .map((x) => cleanJidDigits(String(x || '')))
      .filter(Boolean);
    return pool.includes(senderDigits);
  }
}

export const botSafetyGuardService = new BotSafetyGuardService();
