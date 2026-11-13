class SendQueueManager {
  private queues = new Map<string, Promise<any>>();

  public enqueue<T>(instanceId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.queues.get(instanceId) || Promise.resolve();
    const next = prev
      .catch(() => {})
      .then(async () => {
        const res = await fn();
        // Pacing humano anti-ban variado entre disparos do mesmo chip
        await new Promise((r) => setTimeout(r, 1100 + Math.floor(Math.random() * 900)));
        return res;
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
