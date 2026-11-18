import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { auditRepository } from '../../repositories/auditRepository.js';
import { resilientFetch } from '../../shared/resilience/httpResilience.js';
import { cryptoService } from '../security/cryptoService.js';
import { isSafePublicHttpUrl } from '../security/urlSafety.js';
import { realtimeHub } from './realtimeHub.js';

export const WEBHOOK_EVENT_CATALOG = [
  { key: '*', label: 'Todos os Eventos (*)' },
  { key: 'message.received', label: 'Mensagem Recebida no Grupo' },
  { key: 'message.command', label: 'Comando Executado no WhatsApp' },
  { key: 'member.joined', label: 'Novo Membro Entrou / Aprovado' },
  { key: 'member.join_request', label: 'Solicitação de Entrada Pendente' },
  { key: 'member.kicked', label: 'Membro Removido / Expulso' },
  { key: 'presentation.approved', label: 'Apresentação Aprovada' },
  { key: 'presentation.expired', label: 'Prazo de Apresentação Expirado' },
  { key: 'moderation.flagged', label: 'Violação de Moderação (Anti-Link / Flood / Tóxico)' },
  { key: 'moderation.review_created', label: 'Item Enviado para Revisão Manual' },
  { key: 'moderation.review_resolved', label: 'Revisão Manual Decidida pelos Admins' },
  { key: 'media.hash_matched', label: 'Acerto no Banco Universal de Hash' },
  { key: 'blacklist.blocked', label: 'Bloqueio Lista Negra / DDI Internacional' },
  { key: 'instance.connected', label: 'Chip WhatsApp Conectado' },
  { key: 'instance.disconnected', label: 'Chip WhatsApp Desconectado' },
  { key: 'group.synced', label: 'Grupos & Comunidades Sincronizados' },
  { key: 'payment.updated', label: 'Pagamento / Assinatura Atualizado' },
  { key: 'workflow.executed', label: 'Automação n8n Executada' },
  { key: 'post.dispatched', label: 'Postagem Automática Enviada em Grupo' },
  { key: 'post.run_completed', label: 'Execução de Lista de Postagem Concluída' },
];

class WebhookDispatcher {
  private isSafeUrl(rawUrl: string): boolean {
    return isSafePublicHttpUrl(rawUrl);
  }

  public async dispatch(tenantId: string | null, event: string, payload: Record<string, any>): Promise<void> {
    if (!tenantId) return;
    try {
      const hooks = await auditRepository.listActiveWebhooks(tenantId);
      if (!hooks.length) return;

      await Promise.allSettled(
        hooks.map(async (hook) => {
          let events: string[] = [];
          try {
            events = JSON.parse(hook.events_json || '[]');
          } catch {}
          if (events.length > 0 && !events.includes('*') && !events.includes(event)) {
            return;
          }
          await this.deliverToHook(hook, event, payload);
        })
      );
    } catch {
      // Nao bloqueia fluxo principal
    }
  }

  public async deliverToHook(
    hook: any,
    event: string,
    payload: Record<string, any>,
    forcedMaxAttempts?: number
  ): Promise<{ success: boolean; statusCode: number | null; durationMs: number; deliveryId: string }> {
    const deliveryId = uuidv4();
    const tenantId = hook.tenant_id;
    const envelope = {
      id: deliveryId,
      event,
      timestamp: new Date().toISOString(),
      tenantId,
      data: payload,
    };
    const body = JSON.stringify(envelope);

    if (!this.isSafeUrl(hook.url)) {
      await auditRepository
        .insertWebhookDelivery({
          id: deliveryId,
          webhookId: hook.id,
          tenantId,
          eventName: event,
          payloadJson: body,
          statusCode: null,
          responseBody: null,
          durationMs: 0,
          attempt: 1,
          success: false,
          errorMessage: 'URL inválida',
        })
        .catch(() => {});
      return { success: false, statusCode: null, durationMs: 0, deliveryId };
    }

    const customHeaders: Record<string, string> = {};
    try {
      const parsedHeaders = JSON.parse(hook.headers_json || '{}');
      if (parsedHeaders && typeof parsedHeaders === 'object') {
        for (const [k, v] of Object.entries(parsedHeaders)) {
          if (k && v !== undefined && v !== null) customHeaders[String(k)] = String(v);
        }
      }
    } catch {}

    const plainSecret = cryptoService.decrypt(hook.secret);
    const maxAttempts = Math.min(3, Math.max(1, Number(forcedMaxAttempts ?? hook.retry_count ?? 2)));
    let finalStatus: number | null = null;
    let finalResp = '';
    let finalErr: string | null = null;
    let succeeded = false;
    let totalDuration = 0;
    let usedAttempt = 1;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      usedAttempt = attempt;
      const t0 = Date.now();
      const headers: Record<string, string> = {
        ...customHeaders,
        'Content-Type': 'application/json',
        'User-Agent': 'NexusWA-Webhook-Engine/3.0',
        'X-NexusWA-Event': event,
        'X-NexusWA-Delivery': deliveryId,
      };
      if (plainSecret) {
        headers['X-NexusWA-Signature'] = `sha256=${crypto.createHmac('sha256', plainSecret).update(body).digest('hex')}`;
      }

      try {
        const res = await resilientFetch(
          `webhook:${hook.id}`,
          hook.url,
          {
            method: 'POST',
            headers,
            body,
          },
          { timeoutMs: 8000, retries: 0 }
        );
        totalDuration += Date.now() - t0;
        finalStatus = res.status;
        finalResp = (await res.text().catch(() => '')).slice(0, 1000);
        if (res.ok) {
          succeeded = true;
          finalErr = null;
          break;
        }
        finalErr = `HTTP ${res.status}`;
      } catch (err: any) {
        totalDuration += Date.now() - t0;
        finalErr = err?.message || 'Erro de rede / timeout';
      }

      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, attempt * 650));
      }
    }

    await auditRepository
      .insertWebhookDelivery({
        id: deliveryId,
        webhookId: hook.id,
        tenantId,
        eventName: event,
        payloadJson: body.slice(0, 16000),
        statusCode: finalStatus,
        responseBody: finalResp || null,
        durationMs: totalDuration,
        attempt: usedAttempt,
        success: succeeded,
        errorMessage: finalErr,
      })
      .catch(() => {});

    await auditRepository.updateWebhookDeliveryStats(hook.id, finalStatus, succeeded).catch(() => {});

    realtimeHub.emit(tenantId, 'webhook_delivery', {
      deliveryId,
      webhookId: hook.id,
      webhookName: hook.name,
      event,
      statusCode: finalStatus,
      success: succeeded,
      durationMs: totalDuration,
    });

    return { success: succeeded, statusCode: finalStatus, durationMs: totalDuration, deliveryId };
  }
}

export const webhookDispatcher = new WebhookDispatcher();
