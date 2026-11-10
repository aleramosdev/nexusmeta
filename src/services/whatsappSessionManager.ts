import fs from 'node:fs';
import path from 'node:path';
import pino from 'pino';
import QRCode from 'qrcode';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import { InstancePoolService } from './instancePool.js';
import { ProxyManagerService } from './proxyManager.js';

export interface ManagedWhatsAppSession {
  instanceId: string;
  status: 'disconnected' | 'connecting' | 'qrcode' | 'connected';
  qrCodeDataUrl: string | null;
  phoneNumber: string | null;
  error: string | null;
}

type SessionEntry = ManagedWhatsAppSession & { socket: any | null; reconnectTimer?: NodeJS.Timeout };

const ROOT_AUTH_DIR = path.resolve(process.env.DATA_DIR || path.resolve(process.cwd(), 'auth_info_baileys'), 'instances');

export class WhatsAppSessionManager {
  private readonly sessions = new Map<string, SessionEntry>();

  public getStatus(instanceId: string): ManagedWhatsAppSession {
    const entry = this.sessions.get(instanceId);
    return entry
      ? { instanceId, status: entry.status, qrCodeDataUrl: entry.qrCodeDataUrl, phoneNumber: entry.phoneNumber, error: entry.error }
      : { instanceId, status: 'disconnected', qrCodeDataUrl: null, phoneNumber: null, error: null };
  }

  public getSessionSocket(instanceId: string): any | null {
    return this.sessions.get(instanceId)?.socket || null;
  }

  public getActiveSessions(): ManagedWhatsAppSession[] {
    return Array.from(this.sessions.values()).map((s) => ({
      instanceId: s.instanceId,
      status: s.status,
      qrCodeDataUrl: s.qrCodeDataUrl,
      phoneNumber: s.phoneNumber,
      error: s.error,
    }));
  }

  public async connect(instanceId: string): Promise<ManagedWhatsAppSession> {
    const existing = this.sessions.get(instanceId);
    if (existing?.status === 'connected' || existing?.status === 'connecting' || existing?.status === 'qrcode') {
      return this.getStatus(instanceId);
    }

    const instance = await InstancePoolService.getInstanceById(instanceId);
    if (!instance || !instance.isActive) throw new Error('Instância WhatsApp inexistente ou desativada.');

    const entry: SessionEntry = {
      instanceId,
      status: 'connecting',
      qrCodeDataUrl: null,
      phoneNumber: instance.phoneNumber || null,
      error: null,
      socket: null,
    };
    this.sessions.set(instanceId, entry);
    await InstancePoolService.updateInstance(instanceId, { status: 'connecting', qrCode: null });

    const authDir = path.join(ROOT_AUTH_DIR, instanceId);
    fs.mkdirSync(authDir, { recursive: true, mode: 0o700 });
    const { state, saveCreds } = await useMultiFileAuthState(authDir);
    let version: [number, number, number] = [2, 3000, 1043857760];
    try {
      const latest = await fetchLatestBaileysVersion();
      if (latest?.version) version = latest.version;
    } catch (error) {
      console.warn(`[WhatsAppSession:${instanceId}] versão remota indisponível; usando versão estável local.`, error);
    }

    const proxy = instance.proxyId ? await ProxyManagerService.getProxyById(instance.proxyId) : null;
    entry.socket = makeWASocket({
      version,
      logger: pino({ level: 'silent' }),
      printQRInTerminal: false,
      auth: state,
      browser: Browsers.ubuntu('NexusMeta MultiChip'),
      agent: proxy ? ProxyManagerService.buildAgent(proxy) : undefined,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      connectTimeoutMs: 60000,
      defaultQueryTimeoutMs: 60000,
      qrTimeout: 45000,
    });

    entry.socket.ev.on('creds.update', saveCreds);
    entry.socket.ev.on('connection.update', async (update: any) => {
      const current = this.sessions.get(instanceId);
      if (!current) return;
      if (update.qr) {
        current.status = 'qrcode';
        current.qrCodeDataUrl = await QRCode.toDataURL(update.qr, { width: 320, margin: 2 });
        await InstancePoolService.updateInstance(instanceId, { status: 'qrcode', qrCode: current.qrCodeDataUrl });
      }
      if (update.connection === 'open') {
        current.status = 'connected';
        current.error = null;
        current.qrCodeDataUrl = null;
        current.phoneNumber = String(current.socket?.user?.id || '').split(':')[0].split('@')[0] || current.phoneNumber;
        await InstancePoolService.updateInstance(instanceId, {
          status: 'connected',
          qrCode: null,
          phoneNumber: current.phoneNumber || undefined,
        });
      }
      if (update.connection === 'close') {
        const statusCode = (update.lastDisconnect?.error as any)?.output?.statusCode;
        current.socket = null;
        current.qrCodeDataUrl = null;
        current.status = 'disconnected';
        await InstancePoolService.updateInstance(instanceId, { status: 'disconnected', qrCode: null });
        if (statusCode !== DisconnectReason.loggedOut) {
          current.reconnectTimer = setTimeout(() => {
            this.connect(instanceId).catch((error) => {
              const latest = this.sessions.get(instanceId);
              if (latest) latest.error = error instanceof Error ? error.message : 'Falha ao reconectar sessão.';
            });
          }, 3000);
        }
      }
    });

    return this.getStatus(instanceId);
  }

  public async disconnect(instanceId: string): Promise<void> {
    const entry = this.sessions.get(instanceId);
    if (!entry) return;
    if (entry.reconnectTimer) clearTimeout(entry.reconnectTimer);
    entry.socket?.end?.(new Error('Sessão encerrada pelo operador.'));
    entry.socket = null;
    entry.status = 'disconnected';
    entry.qrCodeDataUrl = null;
    await InstancePoolService.updateInstance(instanceId, { status: 'disconnected', qrCode: null });
  }

  public async sendMessage(instanceId: string, to: string, text: string): Promise<boolean> {
    const entry = this.sessions.get(instanceId);
    if (!entry || entry.status !== 'connected' || !entry.socket) {
      throw new Error(`Instância ${instanceId} não está conectada.`);
    }
    const cleanTo = to.includes('@') ? to : `${to.replace(/\D/g, '')}@s.whatsapp.net`;
    await entry.socket.sendMessage(cleanTo, { text });
    await InstancePoolService.incrementDailyCount(instanceId).catch(() => {});
    return true;
  }
}

export const whatsappSessionManager = new WhatsAppSessionManager();
