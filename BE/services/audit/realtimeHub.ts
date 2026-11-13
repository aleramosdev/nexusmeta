import type { Response } from 'express';

interface SseClient {
  id: string;
  tenantId: string | null;
  role: string;
  res: Response;
}

class RealtimeHub {
  private clients = new Map<string, SseClient>();

  public subscribe(client: SseClient): void {
    this.clients.set(client.id, client);
    client.res.on('close', () => {
      this.clients.delete(client.id);
    });
  }

  public emit(tenantId: string | null, eventName: string, data: any): void {
    const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of this.clients.values()) {
      const canSee =
        client.role === 'SUPER_ADMIN' ||
        tenantId === null ||
        client.tenantId === tenantId;
      if (!canSee) continue;
      try {
        client.res.write(payload);
      } catch {
        this.clients.delete(client.id);
      }
    }
  }
}

export const realtimeHub = new RealtimeHub();
