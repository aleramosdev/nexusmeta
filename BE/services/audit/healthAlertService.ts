import { auditRepository } from '../../repositories/auditRepository.js';
import { logService } from './logService.js';
import { realtimeHub } from './realtimeHub.js';

export type HealthSocketResolver = (tenantId: string) => { instanceId: string; sock: any } | null;

class HealthAlertService {
  private cooldownMap = new Map<string, number>();
  private socketResolver: HealthSocketResolver | null = null;

  public registerSocketResolver(fn: HealthSocketResolver): void {
    this.socketResolver = fn;
  }

  public async notifyOwnerHealthIssue(params: {
    tenantId: string;
    eventKey: string;
    title: string;
    message: string;
    severity?: 'warn' | 'error';
    cooldownMinutes?: number;
  }): Promise<void> {
    const cooldownMs = (params.cooldownMinutes ?? 15) * 60 * 1000;
    const mapKey = `${params.tenantId}:${params.eventKey}`;
    const lastSent = this.cooldownMap.get(mapKey) || 0;
    if (Date.now() - lastSent < cooldownMs) return;
    this.cooldownMap.set(mapKey, Date.now());

    await logService.record({
      tenantId: params.tenantId,
      category: 'admin_alert',
      severity: params.severity || 'warn',
      title: params.title,
      actionTaken: 'health_alert_dispatched',
      details: { eventKey: params.eventKey, message: params.message },
    });

    realtimeHub.emit(params.tenantId, 'health:alert', {
      eventKey: params.eventKey,
      title: params.title,
      message: params.message,
      severity: params.severity || 'warn',
      createdAt: new Date().toISOString(),
    });

    try {
      const cfg = await auditRepository.findTenantHealthAlertConfig(params.tenantId);
      if (!cfg || !cfg.alerts_enabled) return;
      const digits = String(cfg.alert_whatsapp_phone || '').replace(/\D/g, '');
      if (digits.length < 10 || !this.socketResolver) return;

      const resolved = this.socketResolver(params.tenantId);
      if (!resolved?.sock) return;

      const jid = `${digits}@s.whatsapp.net`;
      await resolved.sock.sendMessage(jid, {
        text: `[ALERTA DE SAÚDE NEXUSWA]\nWorkspace: *${cfg.name}*\n\n*${params.title}*\n${params.message}`,
      });
    } catch {
      // Nao interrompe fluxo principal se envio WhatsApp falhar
    }
  }
}

export const healthAlertService = new HealthAlertService();
