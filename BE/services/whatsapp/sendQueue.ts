import { v4 as uuidv4 } from 'uuid';
import { exec } from '../../../BD/connection.js';
import type { InstanceQueueTelemetry } from '../../types/index.js';

interface PacingWindow {
  minDelayMs: number;
  maxDelayMs: number;
}

interface TelemetryState {
  pendingCount: number;
  processedCount: number;
  failedCount: number;
  lastDelayMs: number | null;
  lastSentAt: string | null;
  lastError: string | null;
}

export interface EnqueueOptions {
  minDelayMs?: number;
  maxDelayMs?: number;
  retries?: number;
  persistMeta?: {
    tenantId: string;
    targetJid: string;
    jobType?: string;
    payload?: Record<string, any>;
  };
}

class SendQueueManager {
  private queues = new Map<string, Promise<any>>();
  private pacing = new Map<string, PacingWindow>();
  private telemetry = new Map<string, TelemetryState>();

  private ensureTelemetry(instanceId: string): TelemetryState {
    let state = this.telemetry.get(instanceId);
    if (!state) {
      state = {
        pendingCount: 0,
        processedCount: 0,
        failedCount: 0,
        lastDelayMs: null,
        lastSentAt: null,
        lastError: null,
      };
      this.telemetry.set(instanceId, state);
    }
    return state;
  }

  public setInstancePacing(instanceId: string, minDelayMs: number, maxDelayMs: number): void {
    const safeMin = Math.max(300, Math.min(30000, Math.round(Number(minDelayMs) || 1100)));
    const safeMax = Math.max(safeMin, Math.min(45000, Math.round(Number(maxDelayMs) || safeMin + 900)));
    this.pacing.set(instanceId, { minDelayMs: safeMin, maxDelayMs: safeMax });
  }

  public getInstanceTelemetry(instanceId: string): InstanceQueueTelemetry {
    const t = this.ensureTelemetry(instanceId);
    const p = this.pacing.get(instanceId) || { minDelayMs: 1800, maxDelayMs: 4200 };
    return {
      pendingCount: t.pendingCount,
      processedCount: t.processedCount,
      failedCount: t.failedCount,
      minDelayMs: p.minDelayMs,
      maxDelayMs: p.maxDelayMs,
      lastDelayMs: t.lastDelayMs,
      lastSentAt: t.lastSentAt,
      lastError: t.lastError,
    };
  }

  public getAllTelemetry(): Record<string, InstanceQueueTelemetry> {
    const result: Record<string, InstanceQueueTelemetry> = {};
    const ids = new Set([...this.pacing.keys(), ...this.telemetry.keys()]);
    for (const id of ids) {
      result[id] = this.getInstanceTelemetry(id);
    }
    return result;
  }

  public enqueue<T>(instanceId: string, fn: () => Promise<T>, options?: EnqueueOptions): Promise<T> {
    const stats = this.ensureTelemetry(instanceId);
    stats.pendingCount += 1;
    const maxRetries = Math.max(0, Math.min(3, options?.retries ?? 0));

    let persistId: string | null = null;
    if (options?.persistMeta) {
      persistId = uuidv4();
      const meta = options.persistMeta;
      void exec(
        `INSERT INTO outbound_queue_jobs (id, tenant_id, instance_id, target_jid, job_type, payload_json, status, max_attempts)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
        [
          persistId,
          meta.tenantId,
          instanceId,
          meta.targetJid,
          meta.jobType || 'text',
          JSON.stringify(meta.payload || {}),
          maxRetries + 1,
        ]
      ).catch(() => {});
    }

    const prev = this.queues.get(instanceId) || Promise.resolve();
    const next = prev
      .catch(() => {})
      .then(async () => {
        try {
          if (persistId) {
            void exec(`UPDATE outbound_queue_jobs SET status = 'processing' WHERE id = ?`, [persistId]).catch(() => {});
          }

          let attempt = 0;
          let lastErr: unknown;
          let res!: T;
          while (attempt <= maxRetries) {
            try {
              attempt += 1;
              res = await fn();
              lastErr = undefined;
              break;
            } catch (err) {
              lastErr = err;
              if (attempt <= maxRetries) {
                await new Promise((r) => setTimeout(r, 350 * attempt));
              }
            }
          }

          if (lastErr !== undefined) {
            stats.failedCount += 1;
            stats.lastError = String((lastErr as any)?.message || lastErr || 'Erro na fila de envio').slice(0, 240);
            if (persistId) {
              void exec(
                `UPDATE outbound_queue_jobs SET status = 'failed', attempts = ?, last_error = ? WHERE id = ?`,
                [attempt, stats.lastError, persistId]
              ).catch(() => {});
            }
            throw lastErr;
          }

          stats.processedCount += 1;
          stats.lastSentAt = new Date().toISOString();
          if (persistId) {
            void exec(
              `UPDATE outbound_queue_jobs SET status = 'completed', attempts = ? WHERE id = ?`,
              [attempt, persistId]
            ).catch(() => {});
          }

          // Pacing humano anti-ban configurável por chip (com fallback seguro)
          const registered = this.pacing.get(instanceId);
          const minMs = Math.max(150, Number(options?.minDelayMs ?? registered?.minDelayMs ?? 1100));
          const maxMs = Math.max(minMs, Number(options?.maxDelayMs ?? registered?.maxDelayMs ?? 2000));
          const delayMs = minMs + Math.floor(Math.random() * (maxMs - minMs + 1));
          stats.lastDelayMs = delayMs;
          await new Promise((r) => setTimeout(r, delayMs));
          return res;
        } finally {
          stats.pendingCount = Math.max(0, stats.pendingCount - 1);
        }
      });
    this.queues.set(instanceId, next);
    return next;
  }

  /**
   * Simula comportamento humano realista ao ler mensagem recebida
   */
  public async simulateHumanRead(sock: any, msgKey: any): Promise<void> {
    if (!sock || !msgKey) return;
    try {
      await new Promise((r) => setTimeout(r, 450 + Math.floor(Math.random() * 550)));
      await sock.readMessages([msgKey]).catch(() => {});
    } catch {}
  }

  public async sendHumanizedText(
    instanceId: string,
    sock: any,
    jid: string,
    text: string,
    options?: {
      mentions?: string[];
      quoted?: any;
      simulateTyping?: boolean;
      splitLongMessages?: boolean;
      readKey?: any;
    }
  ): Promise<any> {
    if (!sock || !jid || !text?.trim()) return null;

    const clean = text.trim();
    const shouldSplit = options?.splitLongMessages !== false;
    const chunks = shouldSplit ? splitTextNaturally(clean, 750) : [clean];

    return this.enqueue(instanceId, async () => {
      // Marca como lido naturalmente antes de comecar a responder
      if (options?.readKey || options?.quoted?.key) {
        await this.simulateHumanRead(sock, options?.readKey || options?.quoted?.key);
      }

      const doTyping = options?.simulateTyping !== false;
      let lastSent: any = null;

      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        if (doTyping) {
          try {
            await sock.presenceSubscribe(jid).catch(() => {});
            await sock.sendPresenceUpdate('composing', jid).catch(() => {});
            // Ritmo de digitacao humana (~35-55 ms por caractere com jitter, entre 900ms e 4200ms)
            const jitter = 200 + Math.floor(Math.random() * 450);
            const delayMs = Math.min(Math.max(chunk.length * 24 + jitter, 900), 4200);
            await new Promise((r) => setTimeout(r, delayMs));
            await sock.sendPresenceUpdate('paused', jid).catch(() => {});
          } catch {}
        }

        const msgPayload: any = { text: chunk };
        if (i === 0 && options?.mentions && options.mentions.length > 0) {
          msgPayload.mentions = options.mentions;
        }
        lastSent = await sock.sendMessage(
          jid,
          msgPayload,
          i === 0 && options?.quoted ? { quoted: options.quoted } : undefined
        );

        if (i < chunks.length - 1) {
          await new Promise((r) => setTimeout(r, 700 + Math.floor(Math.random() * 500)));
        }
      }
      return lastSent;
    });
  }
}

function splitTextNaturally(text: string, maxChunkLen: number): string[] {
  if (text.length <= maxChunkLen) return [text];
  const paragraphs = text.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    if ((current ? current + '\n\n' + para : para).length <= maxChunkLen) {
      current = current ? current + '\n\n' + para : para;
    } else {
      if (current) chunks.push(current);
      if (para.length <= maxChunkLen) {
        current = para;
      } else {
        chunks.push(para);
        current = '';
      }
    }
  }
  if (current) chunks.push(current);
  return chunks.length > 0 ? chunks : [text];
}

export const sendQueue = new SendQueueManager();
