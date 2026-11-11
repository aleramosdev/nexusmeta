import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import QRCode from 'qrcode';
import qrcodeTerminal from 'qrcode-terminal';
import pino from 'pino';
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers,
  downloadMediaMessage,
} from '@whiskeysockets/baileys';
import type { WhatsAppGroupInfo, WhatsAppGroupTarget, HumanizedChatConfig } from '../types/index.js';
import { storage } from './storage.js';
import { ProxyManagerService } from './proxyManager.js';
import { AlertNotificationService } from './alertNotification.js';
import { VisionInspectorService } from './ai/visionInspector.js';
import { LinkSecurityInspector } from './ai/linkInspector.js';
import { BlacklistManager } from './blacklistManager.js';
import { aiAnalyzer } from './ai/analyzer.js';
import { mediaHashService } from './mediaHash.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const AUTH_DIR = path.resolve(__dirname, '../../auth_info_baileys');

export type ConnectionStatus = 'disconnected' | 'connecting' | 'qr_ready' | 'connected';

export interface WhatsAppServiceStatus {
  status: ConnectionStatus;
  qrCodeDataUrl: string | null;
  pairingCode?: string | null;
  userPhone: string | null;
  userName: string | null;
  userLid?: string | null;
  lastConnectedAt: string | null;
  error: string | null;
}

export class WhatsAppService {
  private sock: any = null;
  private status: ConnectionStatus = 'disconnected';
  private qrCodeDataUrl: string | null = null;
  private pairingCode: string | null = null;
  private reconnectAttempts = 0;
  private userPhone: string | null = null;
  private userLid: string | null = null;
  private userName: string | null = null;
  private lastConnectedAt: string | null = null;
  private errorMessage: string | null = null;
  private isInitializing = false;
  private static recentSenderMessages: Map<string, { count: number; windowStart: number; lastText: string; dupeCount: number }> = new Map();
  private static recentSenderStickers: Map<string, { count: number; windowStart: number }> = new Map();
  private presentationInterval: NodeJS.Timeout | null = null;
  private isProcessingPresentations: boolean = false;
  private welcomedParticipantsLock = new Map<string, number>();

  constructor() {
    this.ensureAuthDir();
  }

  private ensureAuthDir() {
    try {
      if (!fs.existsSync(AUTH_DIR)) {
        fs.mkdirSync(AUTH_DIR, { recursive: true, mode: 0o777 });
      }
      try {
        fs.chmodSync(AUTH_DIR, 0o777);
      } catch {}
    } catch (e: any) {
      console.warn('[WhatsApp] Aviso ao configurar permissões do AUTH_DIR:', e?.message);
    }
  }

  public clearAuthFiles() {
    try {
      this.ensureAuthDir();
      if (fs.existsSync(AUTH_DIR)) {
        const items = fs.readdirSync(AUTH_DIR);
        for (const item of items) {
          if (item === 'data' || item === 'instances' || item === 'backups' || item === '.gitkeep') {
            continue;
          }
          const itemPath = path.join(AUTH_DIR, item);
          try {
            fs.rmSync(itemPath, { recursive: true, force: true });
          } catch (e: any) {
            console.warn(`[WhatsApp] Falha ao remover ${item}:`, e?.message);
          }
        }
      }
    } catch (err: any) {
      console.warn('[WhatsApp] Erro ao limpar arquivos de autenticacao:', err?.message);
    }
  }

  public getStatus(): WhatsAppServiceStatus {
    return {
      status: this.status,
      qrCodeDataUrl: this.qrCodeDataUrl,
      pairingCode: this.pairingCode,
      userPhone: this.userPhone,
      userName: this.userName,
      userLid: this.userLid,
      lastConnectedAt: this.lastConnectedAt,
      error: this.errorMessage,
    };
  }

  public isReady(): boolean {
    return Boolean(this.sock && this.status === 'connected');
  }

  public async sendMessage(to: string, text: string): Promise<boolean> {
    return this.sendTextMessage(to, text);
  }

  public getUserLid(): string | null {
    if (this.sock?.user?.lid) {
      return this.sock.user.lid.split(':')[0].split('@')[0].replace(/\D/g, '');
    }
    return this.userLid;
  }

  public getUserPhone(): string | null {
    if (this.sock?.user?.id) {
      return (this.sock.user.id.split(':')[0] || this.sock.user.id.split('@')[0]).replace(/\D/g, '');
    }
    return this.userPhone;
  }

  public async connect(options?: { forceFresh?: boolean }): Promise<void> {
    if (this.status === 'connected') {
      return;
    }

    if (options?.forceFresh) {
      console.log('[WhatsApp] Reinicializando conexão limpa do socket sob demanda...');
      this.isInitializing = false;
      this.reconnectAttempts = 0;
      this.qrCodeDataUrl = null;
      this.pairingCode = null;
      if (this.sock) {
        try {
          this.sock.ev.removeAllListeners('connection.update');
          this.sock.ev.removeAllListeners('creds.update');
          this.sock.end(undefined);
        } catch {}
        this.sock = null;
      }
      this.clearAuthFiles();
    } else if (this.isInitializing) {
      return;
    }

    this.isInitializing = true;
    this.status = 'connecting';
    this.errorMessage = null;

    try {
      this.ensureAuthDir();
      const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);

      let version: [number, number, number] = [2, 3000, 1043857760];

      try {
        const versionPromise = fetchLatestBaileysVersion();
        const timeoutPromise = new Promise<null>((r) => setTimeout(() => r(null), 2500));
        const fetchedVersion = (await Promise.race([versionPromise, timeoutPromise])) as any;
        if (fetchedVersion && fetchedVersion.version) {
          version = fetchedVersion.version;
        }
      } catch (vErr) {
        console.warn('[WhatsApp] Nao foi possivel obter versao remota, usando versao padrao estavel.');
      }

      const logger = pino({ level: 'silent' });

      // Injeta agente de proxy residencial/movel caso configurado e ativo
      let agent: any = undefined;
      try {
        const activeProxy = await ProxyManagerService.getActiveProxy();
        if (activeProxy) {
          console.log(`[WhatsApp] Conectando via Proxy: ${activeProxy.name} (${activeProxy.protocol}://${activeProxy.host}:${activeProxy.port})`);
          agent = ProxyManagerService.buildAgent(activeProxy);
        }
      } catch (proxyErr) {
        console.warn('[WhatsApp] Nao foi possivel carregar proxy ativo:', proxyErr);
      }

      this.sock = makeWASocket({
        version,
        logger,
        printQRInTerminal: false,
        auth: state,
        browser: Browsers ? Browsers.ubuntu('Chrome') : ['NexusMeta AI', 'Chrome', '124.0.0.0'],
        generateHighQualityLinkPreview: true,
        agent,
        syncFullHistory: false,
        markOnlineOnConnect: true,
        fireInitQueries: true,
        connectTimeoutMs: 60000,
        defaultQueryTimeoutMs: 60000,
        keepAliveIntervalMs: 25000,
        retryRequestDelayMs: 250,
        qrTimeout: 45000,
        shouldIgnoreJid: (jid: string) => !jid || jid.endsWith('@broadcast') || jid.endsWith('@newsletter'),
      });

      this.sock.ev.on('creds.update', async () => {
        try {
          await saveCreds();
        } catch (saveErr: any) {
          console.error('[WhatsApp] Erro ao salvar credenciais Baileys:', saveErr?.message || saveErr);
        }
      });

      const currentSock = this.sock;
      this.sock.ev.on('connection.update', async (update: any) => {
        if (this.sock !== currentSock) {
          // Socket descartado ou substituído, ignorar eventos
          return;
        }

        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          console.log('\n[WhatsApp] Novo QR Code gerado.');
          try {
            qrcodeTerminal.generate(qr, { small: true });
          } catch {}

          try {
            this.qrCodeDataUrl = await QRCode.toDataURL(qr, { width: 320, margin: 2 });
          } catch (qrErr) {
            console.error('Erro ao gerar DataURL do QR Code:', qrErr);
          }

          this.status = 'qr_ready';
          this.isInitializing = false;
        }

        if (connection === 'close') {
          const statusCode = (lastDisconnect?.error as any)?.output?.statusCode;
          const isLoggedOut = statusCode === DisconnectReason.loggedOut || statusCode === 401 || statusCode === 403;
          const isRestartRequired = statusCode === 515 || statusCode === DisconnectReason.restartRequired;

          console.log(`[WhatsApp] Conexao encerrada (${statusCode}). isRestartRequired=${isRestartRequired}, isLoggedOut=${isLoggedOut}`);

          if (isRestartRequired) {
            console.log('[WhatsApp] Pareamento reconhecido com sucesso pelo WhatsApp! Reiniciando socket para autenticacao final...');
            this.status = 'connecting';
            this.reconnectAttempts = 0;
            this.isInitializing = false;
            if (this.sock) {
              try {
                this.sock.ev.removeAllListeners('connection.update');
                this.sock.ev.removeAllListeners('creds.update');
                this.sock.end(undefined);
              } catch {}
              this.sock = null;
            }
            setTimeout(() => this.connect({ forceFresh: false }), 500);
            return;
          }

          this.status = 'disconnected';
          this.stopNightModeScheduler();
          this.stopJoinRequestsScheduler();
          this.stopPresentationScheduler();
          this.stopAutoRevokeInviteScheduler();
          this.qrCodeDataUrl = null;
          this.pairingCode = null;
          this.sock = null;
          this.isInitializing = false;

          AlertNotificationService.notifyDisconnect(
            !isLoggedOut
              ? `Interrupcao temporaria de socket (${statusCode || 'desconhecido'})`
              : 'Sessao encerrada ou deslogada no aparelho'
          ).catch(() => {});

          if (isLoggedOut) {
            this.reconnectAttempts = 0;
            this.errorMessage = 'Sessão deslogada no aparelho. É necessário escanear novo QR Code ou gerar código de pareamento.';
            this.clearAuthFiles();
            return;
          }

          this.reconnectAttempts++;
          if (this.reconnectAttempts > 4) {
            console.log('[WhatsApp] Limite de 4 tentativas de reconexão automática atingido.');
            this.reconnectAttempts = 0;
            this.errorMessage = 'Conexão interrompida. Gere um novo QR Code ou Código de Pareamento para restabelecer a conexão.';
            this.clearAuthFiles();
            return;
          }

          console.log(`[WhatsApp] Tentando restabelecer conexao em 3s (Tentativa ${this.reconnectAttempts}/4)...`);
          setTimeout(() => this.connect({ forceFresh: false }), 3000);
        } else if (connection === 'open') {
          console.log('[WhatsApp] Conexao estabelecida com sucesso.');
          this.status = 'connected';
          this.qrCodeDataUrl = null;
          this.pairingCode = null;
          this.isInitializing = false;
          this.reconnectAttempts = 0;
          this.lastConnectedAt = new Date().toISOString();
          this.startNightModeScheduler();
          this.startJoinRequestsScheduler();
          this.startPresentationScheduler();
          this.startAutoRevokeInviteScheduler();

          if (this.sock.user) {
            this.userPhone = (this.sock.user.id.split(':')[0] || this.sock.user.id.split('@')[0]).replace(/\D/g, '');
            this.userLid = this.sock.user.lid ? this.sock.user.lid.split(':')[0].split('@')[0].replace(/\D/g, '') : null;
            this.userName = this.sock.user.name || 'Usuario WhatsApp';
          }

          const secConfig = storage.getGroupSecurityConfig();
          if (!secConfig.suppressSyncNotifications) {
            storage.addNotification(
              'system',
              'WhatsApp Conectado',
              `Sessao ativa com sucesso para ${this.userPhone || 'aparelho'} (${this.userName || 'Usuario'}).`
            );
          }

          // Sincroniza automaticamente todos os grupos
          setTimeout(() => {
            this.syncAllGroupsToTargets().catch((err) => {
              console.error('[WhatsApp] Erro na sincronizacao automatica inicial de grupos:', err.message);
            });
          }, 2000);
        }
      });

      // Listener de eventos de participantes de grupos (Entradas, Saidas, Raids, Blacklist)
      this.sock.ev.on('group-participants.update', async (update: any) => {
        await this.handleGroupParticipantsUpdate(update);
      });

      // Listener de solicitacoes de entrada em grupos com aprovacao de administradores (Membership Approval)
      this.sock.ev.on('group.join-request', async (update: any) => {
        try {
          console.log('[WhatsApp] Evento group.join-request recebido:', update);
          const { id: groupId, participant, action } = update;
          if (action === 'created' && groupId && participant) {
            await this.processSingleJoinRequest(groupId, participant, 'realtime_event', update);
          }
        } catch (err: any) {
          console.error('[WhatsApp] Erro no listener group.join-request:', err?.message || err);
        }
      });

      // Sincronização inteligente com debounce para evitar rate-overlimit do WhatsApp
      let groupSyncTimeout: NodeJS.Timeout | null = null;
      let lastGroupSyncTime = 0;
      const debouncedGroupSync = (source: string) => {
        const now = Date.now();
        if (now - lastGroupSyncTime < 45000) return;
        if (groupSyncTimeout) clearTimeout(groupSyncTimeout);
        groupSyncTimeout = setTimeout(() => {
          lastGroupSyncTime = Date.now();
          this.syncAllGroupsToTargets().catch((err) => {
            console.warn(`[WhatsApp] Aviso na sincronização periódica de grupos (${source}):`, err?.message);
          });
        }, 5000);
      };

      // Listener de novos grupos em tempo real (quando entra em nova comunidade pelo celular)
      this.sock.ev.on('groups.upsert', async (newGroups: any[]) => {
        debouncedGroupSync('upsert');
      });

      // Listener de alteracao de metadados de grupos em tempo real (nome, descricao, regras)
      this.sock.ev.on('groups.update', async (updates: any[]) => {
        debouncedGroupSync('update');
      });

      // Listener de mensagens para moderacao ativa (Anti-Link, Anti-Spam)
      this.sock.ev.on('messages.upsert', async (upsert: any) => {
        await this.handleMessagesUpsert(upsert);
      });
    } catch (err: any) {
      console.error('[WhatsApp] Erro durante inicializacao do socket:', err);
      this.status = 'disconnected';
      this.errorMessage = err.message || 'Falha ao inicializar conexao WhatsApp';
      this.isInitializing = false;
    }
  }

  public async disconnect(): Promise<void> {
    try {
      if (this.sock) {
        this.sock.ev?.removeAllListeners('connection.update');
        this.sock.ev?.removeAllListeners('creds.update');
        await this.sock.logout().catch(() => {});
        try { this.sock.end(undefined); } catch {}
      }
    } catch (e) {
      // Ignora erro no logout
    }
    this.sock = null;
    this.status = 'disconnected';
    this.qrCodeDataUrl = null;
    this.pairingCode = null;
    this.reconnectAttempts = 0;
    this.isInitializing = false;
    this.userPhone = null;
    this.userLid = null;
    this.userName = null;
    this.clearAuthFiles();
  }

  /**
   * Gera código de pareamento numérico de 8 dígitos para conectar digitando o número de telefone
   */
  public async getPairingCode(phoneNumber: string): Promise<string> {
    const cleanPhone = (phoneNumber || '').replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      throw new Error('Número de telefone inválido. Informe o código do país e DDD (ex: 5511999998888).');
    }

    console.log(`[WhatsApp] Requisitando código de pareamento para +${cleanPhone}...`);

    // Fecha socket anterior e reseta autenticação para modo pareamento limpo
    await this.connect({ forceFresh: true });

    // Aguarda o socket ser instanciado
    let waited = 0;
    while (!this.sock && waited < 12000) {
      await new Promise((r) => setTimeout(r, 300));
      waited += 300;
    }

    if (!this.sock) {
      throw new Error('Tempo limite ao inicializar socket do WhatsApp.');
    }

    // Intervalo de estabilização do socket antes de requisitar o pairing code
    await new Promise((r) => setTimeout(r, 2000));

    if (typeof (this.sock as any).requestPairingCode !== 'function') {
      throw new Error('Pareamento por código de 8 dígitos não suportado nesta versão.');
    }

    const rawCode = await (this.sock as any).requestPairingCode(cleanPhone);
    const codeStr = String(rawCode || '').toUpperCase().trim();
    const formattedCode = codeStr.length === 8 ? `${codeStr.slice(0, 4)}-${codeStr.slice(4)}` : codeStr;
    this.pairingCode = formattedCode;
    this.status = 'qr_ready';
    console.log(`[WhatsApp] Código de pareamento gerado com sucesso: ${formattedCode}`);
    return formattedCode;
  }

  /**
   * Baixa TODOS os grupos que o usuário participa no WhatsApp e armazena no targets.json
   */
  public async syncAllGroupsToTargets(): Promise<{ count: number; groups: WhatsAppGroupTarget[] }> {
    if (this.status !== 'connected' || !this.sock) {
      throw new Error('WhatsApp nao esta conectado.');
    }

    console.log('[WhatsApp] Sincronizando todos os grupos participantes...');
    let groupsData: Record<string, any> = {};
    try {
      groupsData = await this.sock.groupFetchAllParticipating();
    } catch (fetchErr: any) {
      const errMsg = fetchErr?.message || String(fetchErr);
      console.warn('[WhatsApp] Aviso ao buscar grupos participantes:', errMsg);
      if (errMsg.includes('rate-overlimit') || errMsg.includes('overlimit')) {
        const cached = storage.getTargets();
        if (cached.length > 0) {
          console.log(`[WhatsApp] Rate-limit temporario do WhatsApp. Retornando ${cached.length} grupos ja armazenados.`);
          return { count: cached.length, groups: cached };
        }
        throw new Error('O WhatsApp limitou temporariamente novas consultas em lote (rate-overlimit). Aguarde cerca de 1 minuto para sincronizar novamente.');
      }
      throw fetchErr;
    }
    const user = this.sock.user;
    const myPhone = user?.id ? user.id.split(':')[0].replace(/\D/g, '') : (this.userPhone || '');
    const myLid = user?.lid ? user.lid.split(':')[0].split('@')[0].replace(/\D/g, '') : (this.userLid || '');
    const myJid = myPhone ? `${myPhone}@s.whatsapp.net` : '';
    const myLidJid = myLid ? `${myLid}@lid` : '';

    console.log(`[WhatsApp] Sincronizando grupos. Minha Conta -> Telefone: +${myPhone}, LID: ${myLid}`);

    const currentTargets = storage.getTargets();
    // Preserva grupos manuais existentes
    const manualTargets = currentTargets.filter((t) => t.source === 'manual_link');

    const syncedList: WhatsAppGroupTarget[] = [];
    let detectedAdminCount = 0;

    for (const [id, meta] of Object.entries<any>(groupsData)) {
      const ownerJid = meta.owner || meta.participants?.find((p: any) => p.admin === 'superadmin')?.id || null;
      const ownerPhone = ownerJid ? ownerJid.split('@')[0].replace(/\D/g, '') : null;

      const myParticipant = (meta.participants || []).find((p: any) => {
        const pId = p.id || '';
        const pClean = pId.split(':')[0].split('@')[0].replace(/\D/g, '');
        return (
          pId === myJid ||
          pId === myLidJid ||
          (myPhone && (pId.startsWith(myPhone) || pClean === myPhone)) ||
          (myLid && (pId.startsWith(myLid) || pClean === myLid))
        );
      });

      const isOwner = Boolean(
        (meta.owner && (
          meta.owner === myJid ||
          meta.owner === myLidJid ||
          (myPhone && (meta.owner.startsWith(myPhone) || meta.owner.includes(myPhone))) ||
          (myLid && (meta.owner.startsWith(myLid) || meta.owner.includes(myLid)))
        )) ||
        (ownerPhone && (
          (myPhone && (ownerPhone === myPhone || ownerPhone.includes(myPhone))) ||
          (myLid && (ownerPhone === myLid || ownerPhone.includes(myLid)))
        ))
      );

      const amIAdmin = Boolean(
        isOwner ||
        myParticipant?.admin === 'admin' ||
        myParticipant?.admin === 'superadmin'
      );

      if (amIAdmin) {
        detectedAdminCount++;
      }

      const isReadOnly = Boolean(meta.announce && !amIAdmin);

      const adminParticipants = (meta.participants || []).filter(
        (p: any) => p.admin === 'admin' || p.admin === 'superadmin'
      );
      const admins = adminParticipants.map((p: any) => ({
        id: p.id,
        phone: p.id.split('@')[0].replace(/\D/g, ''),
        isAdmin: true,
        isSuperAdmin: p.admin === 'superadmin',
      }));

      const existing = currentTargets.find((t) => t.id === id);
      const lastPost = storage.getLastPostForGroup(id);

      syncedList.push({
        id,
        name: meta.subject || 'Grupo sem nome',
        description: meta.desc || '',
        isReadOnly,
        participantsCount: meta.participants?.length || 0,
        ownerPhone,
        admins,
        adminsCount: admins.length,
        iAmAdmin: Boolean(amIAdmin),
        isOwner: Boolean(isOwner),
        source: 'whatsapp_sync',
        linkedParent: meta.linkedParent || null,
        communityId: meta.linkedParent || null,
        isCommunity: Boolean(meta.isCommunity),
        isCommunityAnnounce: Boolean(meta.isCommunityAnnounce),
        lastPostedAt: lastPost ? lastPost.timestamp : (existing?.lastPostedAt || null),
        aiClassification: existing?.aiClassification,
        assignedListIds: existing?.assignedListIds || [],
      });
    }

    // Ordena alfabeticamente
    syncedList.sort((a, b) => a.name.localeCompare(b.name));

    // Junta grupos do WhatsApp + manuais
    const combined = [...syncedList, ...manualTargets];
    storage.saveTargets(combined);

    console.log(`[WhatsApp] Total de grupos sincronizados: ${combined.length} (${syncedList.length} do WhatsApp, ${manualTargets.length} manuais). Grupos como Administrador/Dono: ${detectedAdminCount}.`);
    return { count: combined.length, groups: combined };
  }

  public async getGroups(): Promise<WhatsAppGroupInfo[]> {
    if (this.status !== 'connected' || !this.sock) {
      throw new Error('WhatsApp nao esta conectado.');
    }

    try {
      const groupsData = await this.sock.groupFetchAllParticipating();
      const myJid = this.sock.user?.id ? this.sock.user.id.split(':')[0] + '@s.whatsapp.net' : '';

      const groups: WhatsAppGroupInfo[] = [];

      for (const [id, meta] of Object.entries<any>(groupsData)) {
        const myParticipant = meta.participants?.find((p: any) => p.id === myJid);
        const amIAdmin = myParticipant?.admin === 'admin' || myParticipant?.admin === 'superadmin' || meta.owner === myJid;
        const isReadOnly = Boolean(meta.announce && !amIAdmin);
        const lastPost = storage.getLastPostForGroup(id);

        groups.push({
          id,
          name: meta.subject || 'Grupo sem nome',
          description: meta.desc || '',
          isReadOnly,
          isCommunityAnnounce: Boolean(meta.isCommunityAnnounce),
          participantsCount: meta.participants?.length || 0,
          lastPostedAt: lastPost ? lastPost.timestamp : null,
        });
      }

      return groups.sort((a, b) => a.name.localeCompare(b.name));
    } catch (error: any) {
      console.error('Erro ao listar grupos:', error);
      throw new Error(`Falha ao obter lista de grupos: ${error.message}`);
    }
  }

  public async sendDirectTextMessage(phone: string, text: string): Promise<boolean> {
    if (this.status !== 'connected' || !this.sock) {
      throw new Error('Sessao do WhatsApp nao conectada. Conecte o WhatsApp no painel para habilitar o envio do codigo de recuperacao.');
    }

    const cleanPhone = phone.replace(/\D/g, '');
    if (!cleanPhone || cleanPhone.length < 8) {
      throw new Error('Numero de telefone invalido.');
    }

    const jid = `${cleanPhone}@s.whatsapp.net`;

    try {
      await this.sock.sendMessage(jid, { text });
      console.log(`[Seguranca] Mensagem de verificacao OTP enviada com sucesso para +${cleanPhone}`);
      return true;
    } catch (error: any) {
      console.error(`[Seguranca] Falha ao enviar mensagem direta para +${cleanPhone}:`, error);
      throw error;
    }
  }

  public async sendGroupMessage(groupId: string, text: string): Promise<boolean> {
    if (this.status !== 'connected' || !this.sock) {
      throw new Error('WhatsApp nao esta conectado.');
    }

    try {
      await this.sock.sendPresenceUpdate('composing', groupId);
      const typingMs = Math.floor(Math.random() * 2000) + 3000;
      await new Promise((resolve) => setTimeout(resolve, typingMs));
      await this.sock.sendPresenceUpdate('paused', groupId);

      await this.sock.sendMessage(groupId, { text });
      return true;
    } catch (error: any) {
      console.error(`Erro ao enviar mensagem para o grupo ${groupId}:`, error);
      throw error;
    }
  }

  public async sendTextMessage(to: string, text: string): Promise<boolean> {
    if (this.status !== 'connected' || !this.sock) {
      throw new Error('WhatsApp nao esta conectado.');
    }
    const targetJid = to.includes('@') ? to : `${to.replace(/\D/g, '')}@s.whatsapp.net`;
    try {
      await this.sock.sendPresenceUpdate('composing', targetJid);
      await new Promise(r => setTimeout(r, 1000 + Math.floor(Math.random() * 1500)));
      await this.sock.sendPresenceUpdate('paused', targetJid);
      await this.sock.sendMessage(targetJid, { text });
      return true;
    } catch (error: any) {
      console.error(`Erro ao enviar mensagem para ${targetJid}:`, error);
      throw error;
    }
  }

  public async sendPresenceUpdate(presence: 'composing' | 'paused' | 'available' | 'unavailable', to: string): Promise<void> {
    if (!this.sock) return;
    const targetJid = to.includes('@') ? to : `${to.replace(/\D/g, '')}@s.whatsapp.net`;
    try {
      await this.sock.sendPresenceUpdate(presence, targetJid);
    } catch {}
  }

  /**
   * Consulta os metadados de um grupo pelo link de convite oficial
   */
  public async getInviteInfo(inviteUrl: string): Promise<any> {
    if (this.status !== 'connected' || !this.sock) {
      throw new Error('WhatsApp nao esta conectado.');
    }

    const cleanUrl = inviteUrl.trim();
    const match = cleanUrl.match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/);
    const code = match ? match[1] : cleanUrl;

    return await this.sock.groupGetInviteInfo(code);
  }

  /**
   * Aceita o convite e entra no grupo se necessario
   */
  public async acceptInvite(inviteUrl: string): Promise<string> {
    if (this.status !== 'connected' || !this.sock) {
      throw new Error('WhatsApp nao esta conectado.');
    }

    const cleanUrl = inviteUrl.trim();
    const match = cleanUrl.match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/);
    const code = match ? match[1] : cleanUrl;

    return await this.sock.groupAcceptInvite(code);
  }

  // ========================================================
  // DEFESA & GESTÃO DE GRUPOS (BOT DE ADMINISTRAÇÃO)
  // ========================================================
  private recentGroupJoins: Map<string, number[]> = new Map();

  /**
   * Resolve o numero de telefone real a partir de um participante (mesmo se for LID)
   */
  public async resolveParticipantPhone(participantJid: string, itemObj?: any, groupId?: string): Promise<{ phone: string; isLid: boolean; realJid: string }> {
    const isLid = participantJid.endsWith('@lid');

    // 1. Se o proprio objeto do evento ja trouxer phoneNumber / pn / participantPn
    if (itemObj && typeof itemObj === 'object') {
      const explicitPn =
        itemObj.participantPn ||
        itemObj.userPn ||
        itemObj.phoneNumber ||
        itemObj.pn ||
        itemObj.phone ||
        itemObj.idPn;
      if (explicitPn && typeof explicitPn === 'string') {
        const clean = explicitPn.split('@')[0].replace(/\D/g, '');
        if (clean && clean.length >= 8 && clean.length <= 15) {
          return { phone: clean, isLid, realJid: explicitPn.includes('@') ? explicitPn : `${clean}@s.whatsapp.net` };
        }
      }
    }

    // 2. Se ja for um JID padrao de telefone (@s.whatsapp.net)
    if (!isLid && participantJid.endsWith('@s.whatsapp.net')) {
      const clean = participantJid.split('@')[0].replace(/\D/g, '');
      return { phone: clean, isLid: false, realJid: participantJid };
    }

    // 3. Se for LID, tenta consultar o mapeamento do Baileys SignalRepository
    if (isLid && (this.sock as any)?.signalRepository?.lidMapping?.getPNForLID) {
      try {
        const mappedPn = await (this.sock as any).signalRepository.lidMapping.getPNForLID(participantJid);
        if (mappedPn) {
          const clean = mappedPn.split('@')[0].replace(/\D/g, '');
          if (clean) {
            return { phone: clean, isLid: true, realJid: mappedPn };
          }
        }
      } catch (e) {
        // Silencioso
      }
    }

    // 4. Se for LID e tiver groupId, consulta os metadados dos participantes do grupo
    if (isLid && groupId && this.sock?.groupMetadata) {
      try {
        const metadata = await this.sock.groupMetadata(groupId);
        if (metadata?.participants) {
          const matched = metadata.participants.find((p: any) => p.lid === participantJid || p.id === participantJid);
          if (matched) {
            const candidate = matched.phoneNumber || (matched.id && matched.id.endsWith('@s.whatsapp.net') ? matched.id : null);
            if (candidate) {
              const clean = candidate.split('@')[0].replace(/\D/g, '');
              if (clean) {
                return { phone: clean, isLid: true, realJid: candidate.includes('@') ? candidate : `${clean}@s.whatsapp.net` };
              }
            }
          }
        }
      } catch (e) {
        // Silencioso
      }
    }

    // 5. Fallback para LID nao resolvido
    const fallbackClean = participantJid.split('@')[0].replace(/\D/g, '');
    const isActuallyLid = isLid || (fallbackClean.length >= 14 && !fallbackClean.startsWith('55'));
    return { phone: fallbackClean, isLid: isActuallyLid, realJid: participantJid };
  }

  private async handleGroupParticipantsUpdate(update: { id: string; author?: string; participants: any[]; action: 'add' | 'remove' | 'promote' | 'demote' }): Promise<void> {
    try {
      const { id: groupId, participants, action } = update;
      if (!participants || participants.length === 0) return;

      const secConfig = storage.getGroupSecurityConfig();
      if (!secConfig.enabled) return;

      const targets = storage.getTargets();
      const target = targets.find((t) => t.id === groupId);
      // REGRA ESTREITA: Apenas monitorar e moderar grupos onde sou Administrador/Dono E onde o bot esta ATIVO
      if (!target || !storage.isGroupBotActive(groupId)) {
        return;
      }
      const groupName = target.name || 'Grupo WhatsApp';
      const myPhone = this.getUserPhone() || '';
      const myLid = this.getUserLid() || '';

      for (const item of participants) {
        const participant = typeof item === 'string' ? item : ((item as any)?.id || (item as any)?.jid || String(item));
        if (!participant || typeof participant !== 'string' || !participant.includes('@')) continue;

        const resolved = await this.resolveParticipantPhone(participant, item, groupId);
        const phone = resolved.phone;
        if (!phone) continue;

        if (action === 'add') {
          // 1. Anti-Raid / Bot Defense
          if (secConfig.botDefense.enabled && secConfig.botDefense.antiRaid) {
            const now = Date.now();
            const windowMs = (secConfig.botDefense.maxJoinsWindowSeconds || 20) * 1000;
            const threshold = secConfig.botDefense.maxJoinsThreshold || 4;

            const timestamps = (this.recentGroupJoins.get(groupId) || []).filter((t) => now - t <= windowMs);
            timestamps.push(now);
            this.recentGroupJoins.set(groupId, timestamps);

            if (timestamps.length >= threshold) {
              console.warn(`[Defesa de Grupos] Alerta de Ataque/Raid no grupo "${groupName}"! (${timestamps.length} entradas em poucos segundos)`);
              storage.addGroupSecurityEvent({
                groupId,
                groupName,
                participantId: participant,
                participantPhone: phone,
                action: 'warn',
                flag: 'bot_detected',
                details: `Possivel ataque de bots/raid: ${timestamps.length} pessoas ingressaram em menos de ${secConfig.botDefense.maxJoinsWindowSeconds}s.`,
                automatedActionTaken: secConfig.botDefense.autoRevokeInviteLinkOnRaid ? 'Revogando link de convite...' : 'Alerta registrado',
              });

              if (secConfig.botDefense.autoRevokeInviteLinkOnRaid) {
                try {
                  await this.revokeInviteLink(groupId);
                  storage.addGroupSecurityEvent({
                    groupId,
                    groupName,
                    participantId: participant,
                    participantPhone: phone,
                    action: 'link_revoked',
                    flag: 'bot_detected',
                    details: 'Link de convite do grupo foi revogado preventivamente para estancar invasao.',
                    automatedActionTaken: 'Link oficial cancelado e resetado',
                  });
                } catch (e: any) {
                  console.error('[Defesa] Falha ao revogar link no raid:', e.message);
                }
              }
            }
          }

          // 2. Blacklist Check (Integrado com BlacklistManager e Base de Inteligencia contra Ameacas)
          if (secConfig.blacklist.enabled) {
            const isManualBlocked = (secConfig.blacklist.blockedNumbers || []).some(
              (b) => phone === b || phone.startsWith(b) || (b && phone.includes(b))
            );
            const intelCheck = secConfig.blacklist.enableThreatIntelFeeds !== false
              ? BlacklistManager.checkPhone(phone)
              : { isBlocked: false };

            if (isManualBlocked || intelCheck.isBlocked) {
              const threatReason = intelCheck.reason || 'Numero em Lista Negra';
              console.log(`[Defesa] Participante +${phone} ingressou mas consta na Lista Negra (${threatReason})!`);
              let actionTaken = 'Alerta emitido';
              const blacklistAct = secConfig.blacklist.action as string;
              const shouldKick = blacklistAct === 'kick_only' || blacklistAct === 'kick_and_delete' || blacklistAct === 'kick';
              if (shouldKick) {
                try {
                  await this.removeParticipant(groupId, participant);
                  actionTaken = 'Expulso imediatamente do grupo por constar na Lista Negra';
                } catch (kErr: any) {
                  actionTaken = `Falha ao expulsar: ${kErr.message}`;
                }
              }

              storage.addGroupSecurityEvent({
                groupId,
                groupName,
                participantId: participant,
                participantPhone: phone,
                action: 'remove',
                flag: 'blacklist',
                details: `Numero consta na lista negra / base de ameacas: ${threatReason} (${phone}).`,
                automatedActionTaken: actionTaken,
              });

              storage.addNotification(
                'verification',
                `Lista Negra: Bloqueio em ${groupName}`,
                `O numero +${phone} ingressou no grupo "${groupName}" e foi neutralizado (${threatReason}). Acao: ${actionTaken}.`,
                { groupId, phone, action: 'blacklist_kick' }
              );
              if (shouldKick) {
                continue;
              }
            }
          }

          // 3. Anti-International Check
          if (secConfig.antiInternational.enabled) {
            // Verifica lista branca de contatos internacionais autorizados
            const whitelisted = (secConfig.antiInternational.whitelistedNumbers || []).map((n) => n.replace(/\D/g, ''));
            const isWhitelisted = whitelisted.some((w) => w && (phone === w || phone.endsWith(w) || w.endsWith(phone)));

            // Verifica se o participante foi adicionado diretamente por um administrador do grupo
            const author = update.author || '';
            const authorClean = author.split(':')[0].split('@')[0].replace(/\D/g, '');
            const isAddedByAdmin = Boolean(
              author && (
                (myPhone && authorClean === myPhone) ||
                (myLid && authorClean === myLid) ||
                (target.admins || []).some((a) => {
                  const aPhone = (a.phone || '').replace(/\D/g, '');
                  const aId = (a.id || '').replace(/\D/g, '');
                  return (
                    (authorClean && (aPhone === authorClean || aId === authorClean || aPhone.includes(authorClean) || aId.includes(authorClean))) ||
                    (author && (a.id === author || a.phone === author))
                  );
                })
              )
            );

            if (isWhitelisted) {
              console.log(`[Defesa] Participante +${phone} e um contato internacional autorizado na lista branca.`);
              storage.addGroupSecurityEvent({
                groupId,
                groupName,
                participantId: participant,
                participantPhone: phone,
                action: 'join',
                flag: 'normal',
                details: `Contato internacional autorizado / liberado na lista branca (+${phone}).`,
                automatedActionTaken: 'Acesso liberado (contato confiavel)',
              });
            } else if (isAddedByAdmin && secConfig.antiInternational.allowIfAddedByAdmin !== false) {
              console.log(`[Defesa] Participante internacional +${phone} foi adicionado por admin (${authorClean || 'admin'}). Acesso liberado.`);
              storage.addGroupSecurityEvent({
                groupId,
                groupName,
                participantId: participant,
                participantPhone: phone,
                action: 'join',
                flag: 'normal',
                details: `Numero internacional (+${phone}) adicionado diretamente por administrador do grupo. Entrada autorizada.`,
                automatedActionTaken: 'Acesso liberado (adicionado por admin)',
              });
            } else {
              // REGRA DE PROTECAO CRITICA:
              // Se o participante for um LID (@lid) e seu numero real nao foi resolvido (@s.whatsapp.net),
              // NUNCA aplique a expulsao por DDI internacional!
              // Os digitos de um LID sao pseudo-aleatorios (ex: 641242...) e expulsariam membros brasileiros legitimos!
              const isUnresolvedLid = resolved.isLid && !resolved.realJid.endsWith('@s.whatsapp.net');

              if (isUnresolvedLid) {
                console.log(`[Defesa] Participante entrou com identificador privado LID (${participant}). DDI preservado por privacidade do WhatsApp.`);
              } else {
                const allowed = secConfig.antiInternational.allowedCountryCodes || ['55'];
                const isAllowed = allowed.some((cc) => phone.startsWith(cc));

                if (!isAllowed) {
                  console.log(`[Defesa] Numero internacional detectado no grupo "${groupName}": +${phone}`);
                  let actionTaken = 'Alerta de seguranca emitido';

                  if (secConfig.antiInternational.action === 'kick') {
                    try {
                      await this.removeParticipant(groupId, participant);
                      actionTaken = 'Expulso automaticamente por DDI estrangeiro nao autorizado';
                    } catch (kErr: any) {
                      actionTaken = `Falha ao expulsar numero internacional: ${kErr.message}`;
                    }
                  }

                  storage.addGroupSecurityEvent({
                    groupId,
                    groupName,
                    participantId: participant,
                    participantPhone: phone,
                    action: secConfig.antiInternational.action === 'kick' ? 'remove' : 'join',
                    flag: 'international',
                    details: `Numero com DDI estrangeiro (+${phone}) nao autorizado pelas politicas do grupo.`,
                    automatedActionTaken: actionTaken,
                  });

                  storage.addNotification(
                    'verification',
                    `Anti-Internacional: ${groupName}`,
                    `Numero internacional +${phone} ingressou no grupo "${groupName}". Acao: ${actionTaken}.`,
                    { groupId, phone, action: 'international_detected' }
                  );

                  if (secConfig.antiInternational.action === 'kick') {
                    continue;
                  }
                }
              }
            }
          }

          // 4. Registro de entrada
          storage.addGroupSecurityEvent({
            groupId,
            groupName,
            participantId: participant,
            participantPhone: phone,
            action: 'join',
            flag: 'normal',
            details: `Novo membro ingressou no grupo.`,
            automatedActionTaken: secConfig.presentation?.enabled
              ? 'Apresentação obrigatória iniciada (24h)'
              : (secConfig.welcome.enabled ? 'Boas-vindas enviadas' : 'Monitorado'),
          });

          // Deduplicação estrita de saudação/apresentação (evita mensagens duplicadas por múltiplos eventos do Baileys)
          const lockKey = `${groupId}:${phone}`;
          const lastWelcomed = this.welcomedParticipantsLock.get(lockKey);
          if (lastWelcomed && (Date.now() - lastWelcomed) < 60000) {
            console.log(`[Apresentação] Ignorando evento de boas-vindas duplicado para +${phone} no grupo "${groupName}".`);
            continue;
          }
          this.welcomedParticipantsLock.set(lockKey, Date.now());

          // 5. Apresentação Obrigatória de Membro OU Boas-Vindas de Membro já cadastrado na Rede de Grupos / Comunidade
          const communityId = target.communityId || target.linkedParent || null;
          const groupSpecific = secConfig.perGroupConfig?.[groupId];
          const isPresentationRequiredInGroup = (groupSpecific?.requirePresentation !== false) && Boolean(secConfig.presentation?.enabled);

          // Verifica se o participante já se apresentou em qualquer grupo OU se já é participante de outro grupo gerenciado
          const existingPresentation = storage.hasMemberPresentedAnywhere(phone, groupId);
          let originGroupName: string | null = (existingPresentation as any)?.groupOriginName || (existingPresentation as any)?.groupName || null;

          if (!originGroupName) {
            for (const other of targets) {
              if (other.id === groupId) continue;
              if (!other.iAmAdmin && !other.isOwner && !storage.isGroupBotActive(other.id)) continue;
              const hasParticipant = ((other as any).participants || []).some((p: any) => {
                const pPhone = (p.id || p.phone || '').replace(/\D/g, '');
                return pPhone === phone || (phone.length >= 8 && pPhone.endsWith(phone.slice(-8)));
              });
              if (hasParticipant) {
                originGroupName = other.name || 'outro grupo da comunidade';
                break;
              }
            }
          }

          const isAlreadyKnownInCommunity = Boolean(
            originGroupName ||
            (communityId && storage.hasMemberPresentedInCommunity(phone, communityId))
          );

          if (isAlreadyKnownInCommunity) {
            const originText = originGroupName || 'outro grupo da nossa rede';
            console.log(`[Apresentação] Membro +${phone} já reconhecido na comunidade (origem: "${originText}"). Enviando boas-vindas sem exigir nova apresentação.`);
            const alreadyTemplate = secConfig.presentation?.alreadyPresentedWelcomeTemplate ||
              `👋 Seja muito bem-vindo(a) @{membro} ao grupo *{grupo}*!\n\nComo você já fazia parte do grupo *{grupo_origem}*, você já está verificado(a) na nossa comunidade e *não precisa se apresentar aqui*. Fique à vontade e participe com respeito! ✨`;

            const welcomeMsg = alreadyTemplate
              .replace(/@{?membro}?/g, `@${phone}`)
              .replace(/{nome}/g, `@${phone}`)
              .replace(/{telefone}/g, `+${phone}`)
              .replace(/{grupo}/g, groupName)
              .replace(/{grupo_origem}/g, originText);

            try {
              await this.sock.sendMessage(groupId, { text: welcomeMsg, mentions: [participant] });
            } catch (wErr) {
              console.warn('[Apresentação] Falha ao enviar saudação de membro existente na comunidade:', wErr);
            }

            storage.addGroupSecurityEvent({
              groupId,
              groupName,
              participantId: participant,
              participantPhone: phone,
              action: 'join',
              flag: 'normal',
              details: `Membro já faz parte de "${originText}". Boas-vindas enviadas com isenção de nova apresentação.`,
              automatedActionTaken: `Reconhecido como membro ativo (Origem: ${originText})`,
            });
          } else if (isPresentationRequiredInGroup) {
            const deadlineHours = secConfig.presentation?.deadlineHours || 24;
            storage.addPendingPresentation(groupId, groupName, participant, phone, deadlineHours, communityId);

            const presTemplate = secConfig.presentation?.welcomeTemplate ||
              `👋 Olá @{membro}, seja muito bem-vindo(a) ao grupo *{grupo}*!\n\n📌 *APRESENTAÇÃO OBRIGATÓRIA DE NOVO MEMBRO*\nPara mantermos a ordem, segurança e acolhimento na nossa comunidade, solicitamos que faça sua breve apresentação enviando:\n\n👤 *Nome:*\n🎂 *Idade:*\n📍 *Cidade e Estado:*\n🔮 *Vertente / O que você segue ou estuda:*\n📖 *Confirmação de leitura das Regras do Grupo*\n\n⏳ *ATENÇÃO AO PRAZO:* Você tem até *{prazo} horas* para realizar sua apresentação aqui no grupo.\n⚠️ *Caso não se apresente dentro de {prazo}h, o sistema de moderação automática efetuará a sua remoção.*\n\nFique à vontade e participe com respeito! ✨`;

            const welcomeMsg = presTemplate
              .replace(/@{?membro}?/g, `@${phone}`)
              .replace(/{nome}/g, `@${phone}`)
              .replace(/{telefone}/g, `+${phone}`)
              .replace(/{grupo}/g, groupName)
              .replace(/{prazo}/g, String(deadlineHours));

            try {
              await this.sock.sendMessage(groupId, { text: welcomeMsg, mentions: [participant] });
            } catch (wErr) {
              console.warn('[Apresentação] Falha ao enviar texto de apresentação obrigatória:', wErr);
            }

            storage.addGroupSecurityEvent({
              groupId,
              groupName,
              participantId: participant,
              participantPhone: phone,
              action: 'presentation_welcome',
              flag: 'normal',
              details: `Solicitação de apresentação obrigatória enviada ao membro @${phone}. Prazo de ${deadlineHours}h iniciado.`,
              automatedActionTaken: `Aguardando apresentação (${deadlineHours}h)`,
            });
          } else if (secConfig.welcome.enabled && secConfig.welcome.message) {
            const msg = secConfig.welcome.message
              .replace(/{nome}/g, `+${phone}`)
              .replace(/{telefone}/g, `+${phone}`)
              .replace(/{grupo}/g, groupName);

            try {
              await this.sock.sendMessage(groupId, { text: msg, mentions: [participant] });
            } catch (wErr) {
              // Silencioso
            }
          }
        } else if (action === 'remove') {
          // Registro de saída ou remoção
          storage.addGroupSecurityEvent({
            groupId,
            groupName,
            participantId: participant,
            participantPhone: phone,
            action: 'leave',
            flag: 'normal',
            details: `Participante saiu ou foi removido do grupo.`,
            automatedActionTaken: secConfig.farewell.enabled ? 'Despedida enviada' : 'Nenhuma',
          });

          if (secConfig.farewell.enabled && secConfig.farewell.message) {
            const msg = secConfig.farewell.message
              .replace(/{nome}/g, `+${phone}`)
              .replace(/{grupo}/g, groupName);

            try {
              await this.sock.sendMessage(groupId, { text: msg });
            } catch (fErr) {
              // Silencioso
            }
          }
        }
      }
    } catch (err: any) {
      console.error('[WhatsApp] Erro no listener group-participants.update:', err);
    }
  }

  private async handleMessagesUpsert(upsert: any): Promise<void> {
    try {
      if (upsert.type !== 'notify') return;
      const secConfig = storage.getGroupSecurityConfig();
      if (!secConfig.enabled) return;

      const myPhone = this.getUserPhone() || '';
      const myLid = this.getUserLid() || '';
      const myJid = myPhone ? `${myPhone}@s.whatsapp.net` : '';
      const myLidJid = myLid ? `${myLid}@lid` : '';

      for (const m of upsert.messages || []) {
        if (!m.message) continue;
        const groupId = m.key.remoteJid;
        if (!groupId) continue;

        // Se for mensagem privada direta com o bot (DM)
        if (groupId.endsWith('@s.whatsapp.net')) {
          const chatCfg = secConfig.humanizedChat;
          if (chatCfg?.enabled && chatCfg?.respondInPrivate && !m.key.fromMe) {
            const rawText = m.message.conversation || m.message.extendedTextMessage?.text || '';
            const text = rawText.trim();
            if (text) {
              const sender = groupId;
              const senderPhone = sender.split('@')[0].replace(/\D/g, '');
              const now = Date.now();
              const lastReply = this.lastAiChatReplyTime.get(sender) || 0;
              if (now - lastReply > 3000) {
                this.lastAiChatReplyTime.set(sender, now);
                this.processHumanizedChatReply(
                  groupId,
                  'Mensagem Privada',
                  sender,
                  senderPhone,
                  text,
                  { id: groupId, name: 'Conversa Privada', isOwner: false, isAdmin: false } as any,
                  chatCfg,
                  false,
                  m
                ).catch((dmErr) => {
                  console.warn('[Humanized Chat DM] Falha ao responder conversa privada:', dmErr?.message);
                });
              }
            }
          }
          continue;
        }

        if (!groupId.endsWith('@g.us')) continue;

        const targets = storage.getTargets();
        let target = targets.find((t) => t.id === groupId);
        if (!target) {
          // Grupo recém-adicionado ou sem registro prévio sincronizado
          target = {
            id: groupId,
            name: 'Comunidade WhatsApp',
            description: '',
            isReadOnly: false,
            participantsCount: 0,
            iAmAdmin: true,
            isOwner: false,
            source: 'whatsapp_sync',
            lastPostedAt: null,
          } as WhatsAppGroupTarget;
        }

        // Se o bot estiver desativado especificamente nesta comunidade, ignora
        if (!storage.isGroupBotActive(groupId)) {
          continue;
        }

        const groupName = target.name || 'Grupo';
        const isFromMe = Boolean(m.key.fromMe);

        const rawSender = isFromMe ? myJid : (m.key.participant || m.participant || '');
        const sender = rawSender;
        const senderPhone = isFromMe ? myPhone : sender.split('@')[0].replace(/\D/g, '');
        const senderClean = sender.split(':')[0].split('@')[0].replace(/\D/g, '');

        const isAdmin = Boolean(
          isFromMe ||
          target.isOwner ||
          (myPhone && senderClean === myPhone) ||
          (myLid && senderClean === myLid) ||
          (target.admins || []).some((a) => {
            const aPhone = (a.phone || '').replace(/\D/g, '');
            const aId = (a.id || '').replace(/\D/g, '');
            return (
              (senderClean && (aPhone === senderClean || aId === senderClean || aPhone.includes(senderClean) || aId.includes(senderClean))) ||
              (sender && (a.id === sender || a.phone === sender))
            );
          })
        );

        // ---------------------------------------------------------
        // 0. VERIFICACAO DE LISTA NEGRA E THREAT INTEL PARA REMETENTE
        // ---------------------------------------------------------
        if (!isAdmin && secConfig.blacklist.enabled) {
          const isManualBlocked = (secConfig.blacklist.blockedNumbers || []).some(
            (b) => {
              const cleanB = b.replace(/\D/g, '');
              return cleanB && (senderPhone === cleanB || senderPhone.startsWith(cleanB) || (cleanB.length >= 8 && senderPhone.endsWith(cleanB)));
            }
          );
          const intelCheck = secConfig.blacklist.enableThreatIntelFeeds !== false
            ? BlacklistManager.checkPhone(senderPhone)
            : { isBlocked: false };

          if (isManualBlocked || intelCheck.isBlocked) {
            const threatReason = intelCheck.reason || 'Numero em Lista Negra';
            try {
              await this.sock.sendMessage(groupId, { delete: m.key });
            } catch (e) {}

            let actionTaken = 'Mensagem de numero bloqueado apagada';
            const blacklistAct = secConfig.blacklist.action as string;
            const shouldKick = blacklistAct === 'kick_only' || blacklistAct === 'kick_and_delete' || blacklistAct === 'kick';
            if (shouldKick) {
              try {
                await this.removeParticipant(groupId, sender);
                actionTaken = 'Mensagem apagada e membro expulso imediatamente por constar na Lista Negra';
              } catch (e) {}
            }

            storage.addGroupSecurityEvent({
              groupId,
              groupName,
              participantId: sender,
              participantPhone: senderPhone,
              action: shouldKick ? 'remove' : 'msg_deleted',
              flag: 'blacklist',
              details: `Tentativa de envio de mensagem por numero na lista negra (${threatReason}).`,
              automatedActionTaken: actionTaken,
            });
            continue;
          }
        }

        // ---------------------------------------------------------
        // 0.1 POLITICA DE MIDIAS (FOTOS, VIDEOS, AUDIOS, FIGURINHAS, DOCUMENTOS)
        // ---------------------------------------------------------
        if (!isAdmin && secConfig.mediaPolicy?.enabled) {
          const pol = secConfig.mediaPolicy;

          if (m.message.imageMessage && pol.allowImages === false) {
            try {
              await this.sock.sendMessage(groupId, { delete: m.key });
            } catch (e) {}
            storage.addGroupSecurityEvent({
              groupId,
              groupName,
              participantId: sender,
              participantPhone: senderPhone,
              action: 'msg_deleted',
              flag: 'media_blocked',
              details: 'Envio de imagens/fotos restrito pelas politicas do grupo.',
              automatedActionTaken: 'Foto apagada',
            });
            continue;
          }

          if (m.message.videoMessage && pol.allowVideos === false) {
            try {
              await this.sock.sendMessage(groupId, { delete: m.key });
            } catch (e) {}
            storage.addGroupSecurityEvent({
              groupId,
              groupName,
              participantId: sender,
              participantPhone: senderPhone,
              action: 'msg_deleted',
              flag: 'media_blocked',
              details: 'Envio de videos restrito pelas politicas do grupo.',
              automatedActionTaken: 'Video apagado',
            });
            continue;
          }

          if (m.message.audioMessage && pol.allowAudios === false) {
            try {
              await this.sock.sendMessage(groupId, { delete: m.key });
            } catch (e) {}
            storage.addGroupSecurityEvent({
              groupId,
              groupName,
              participantId: sender,
              participantPhone: senderPhone,
              action: 'msg_deleted',
              flag: 'media_blocked',
              details: 'Envio de audios restrito pelas politicas do grupo.',
              automatedActionTaken: 'Audio apagado',
            });
            continue;
          }

          if (m.message.stickerMessage) {
            if (pol.allowStickers === false) {
              try {
                await this.sock.sendMessage(groupId, { delete: m.key });
              } catch (e) {}
              storage.addGroupSecurityEvent({
                groupId,
                groupName,
                participantId: sender,
                participantPhone: senderPhone,
                action: 'msg_deleted',
                flag: 'media_blocked',
                details: 'Envio de figurinhas restrito pelas politicas do grupo.',
                automatedActionTaken: 'Figurinha apagada',
              });
              continue;
            }

            if (pol.blockStickerFlood) {
              const sKey = `${groupId}_${senderClean}`;
              const now = Date.now();
              const sData = WhatsAppService.recentSenderStickers.get(sKey) || { count: 0, windowStart: now };
              if (now - sData.windowStart > 10000) {
                sData.count = 1;
                sData.windowStart = now;
              } else {
                sData.count += 1;
              }
              WhatsAppService.recentSenderStickers.set(sKey, sData);

              if (sData.count > 4) {
                try {
                  await this.sock.sendMessage(groupId, { delete: m.key });
                } catch (e) {}
                storage.addGroupSecurityEvent({
                  groupId,
                  groupName,
                  participantId: sender,
                  participantPhone: senderPhone,
                  action: 'msg_deleted',
                  flag: 'anti_flood',
                  details: `Flood de figurinhas / stickers detectado (${sData.count} figurinhas em menos de 10s).`,
                  automatedActionTaken: 'Figurinha apagada por protecao contra travamento',
                });
                continue;
              }
            }
          }

          if (m.message.documentMessage && pol.allowDocuments === false) {
            try {
              await this.sock.sendMessage(groupId, { delete: m.key });
            } catch (e) {}
            storage.addGroupSecurityEvent({
              groupId,
              groupName,
              participantId: sender,
              participantPhone: senderPhone,
              action: 'msg_deleted',
              flag: 'media_blocked',
              details: 'Envio de documentos/arquivos restrito pelas politicas do grupo.',
              automatedActionTaken: 'Documento apagado',
            });
            continue;
          }
        }

        // ---------------------------------------------------------
        // 0.2 VERIFICACAO POR HASH DE MIDIAS (ZERO TOKEN AI SAVER - IMAGENS & FIGURINHAS)
        // ---------------------------------------------------------
        const mediaShaBuffer = m.message.stickerMessage?.fileSha256 || m.message.imageMessage?.fileSha256;
        const mediaHash = mediaShaBuffer ? Buffer.from(mediaShaBuffer).toString('hex') : null;

        if (mediaHash && !isAdmin) {
          const knownMedia = await mediaHashService.checkHash(mediaHash);
          if (knownMedia) {
            if (knownMedia.verdict === 'blocked') {
              console.log(`[MediaHash] Mídia bloqueada por hash no banco (${knownMedia.reason}) de +${senderPhone} no grupo "${groupName}". Zero tokens gastos.`);
              try {
                await this.sock.sendMessage(groupId, { delete: m.key });
              } catch (e) {}

              storage.addGroupSecurityEvent({
                groupId,
                groupName,
                participantId: sender,
                participantPhone: senderPhone,
                action: 'msg_deleted',
                flag: 'media_blocked',
                details: `Conteúdo neutralizado via Hash ID: ${knownMedia.reason} (Economia de 100% de tokens de IA).`,
                automatedActionTaken: 'Mídia apagada instantaneamente pelo banco de hashes',
              });

              AlertNotificationService.notifyViolationAction({
                groupName,
                senderPhone,
                violationType: `Mídia Proibida (${knownMedia.media_type})`,
                actionTaken: 'Mídia apagada instantaneamente',
                contentSnippet: knownMedia.reason || 'Figurinha/Imagem vedada pelas regras da comunidade',
                hash: mediaHash,
              }).catch(() => {});
              continue;
            } else if (knownMedia.verdict === 'allowed') {
              // Já conhecida como segura/permitida, não gasta tokens nem processamento extra
              continue;
            } else if (knownMedia.verdict === 'needs_review') {
              AlertNotificationService.notifyHumanReviewRequired({
                groupName,
                senderPhone,
                messageSnippet: `[Mídia ${knownMedia.media_type} marcada para revisão humana]`,
                reason: knownMedia.reason || 'Mídia com suspeita aguardando decisão dos administradores',
                confidence: 0.55,
                suggestedAction: 'Verificar no grupo se a figurinha/imagem é autorizada',
              }).catch(() => {});
            }
          }
        }

        // ---------------------------------------------------------
        // 0.3 INSPECAO VISUAL POR IA (VISION DEFENSE ANTI-GOLPES / PIX)
        // ---------------------------------------------------------
        if (m.message.imageMessage && !isAdmin && secConfig.visionDefense?.enabled) {
          try {
            const buffer = await downloadMediaMessage(m, 'buffer', {});
            const mime = m.message.imageMessage.mimetype || 'image/jpeg';
            const visionResult = await VisionInspectorService.inspectImageBuffer(buffer, mime);

            // Registra no banco de hashes para que qualquer envio futuro desta mesma imagem seja instantâneo e com custo zero
            if (mediaHash) {
              await mediaHashService.registerHash({
                hash: mediaHash,
                mediaType: 'image',
                verdict: visionResult.isMalicious ? 'blocked' : 'allowed',
                category: visionResult.detectedType || (visionResult.isMalicious ? 'prohibited' : 'safe'),
                reason: visionResult.reason,
                groupId,
                senderPhone,
              }).catch(() => {});
            }

            if (visionResult.isMalicious) {
              console.log(`[Vision Defense] Imagem maliciosa detectada de +${senderPhone} em "${groupName}": ${visionResult.reason}`);
              await this.sock.sendMessage(groupId, { delete: m.key });

              storage.addGroupSecurityEvent({
                groupId,
                groupName,
                participantId: sender,
                participantPhone: senderPhone,
                action: 'msg_deleted',
                details: `Imagem bloqueada por IA Vision: ${visionResult.reason}`,
                flag: 'bot_detected',
                automatedActionTaken: 'Mensagem apagada instantaneamente pelo motor de IA Vision',
              });

              AlertNotificationService.notifyViolationAction({
                groupName,
                senderPhone,
                violationType: 'Imagem Maliciosa / Golpe Detectado',
                actionTaken: 'Imagem apagada',
                contentSnippet: visionResult.reason,
                hash: mediaHash || undefined,
              }).catch(() => {});

              if (secConfig.visionDefense.action === 'delete_and_kick') {
                await this.sock.groupParticipantsUpdate(groupId, [sender], 'remove');
              } else if (secConfig.visionDefense.action === 'delete_and_warn') {
                const warnMsg = (secConfig.visionDefense.warningMessage || 'Aviso: Imagens contendo QR Codes Pix, links suspeitos ou promessas financeiras sao proibidas neste grupo.')
                  .replace(/\{usuario\}/g, `@${senderPhone}`);
                await this.sock.sendMessage(groupId, { text: warnMsg, mentions: [sender] });
              }
              continue;
            } else if (visionResult.confidence > 0.35 && visionResult.confidence < 0.75) {
              // Dúvida da IA: Notifica os administradores nos 3 canais (WhatsApp, Telegram e Discord)
              AlertNotificationService.notifyHumanReviewRequired({
                groupName,
                senderPhone,
                messageSnippet: `[Imagem com incerteza na IA: ${visionResult.reason}]`,
                reason: visionResult.reason,
                confidence: visionResult.confidence,
                suggestedAction: 'Avaliar no grupo se a imagem de divulgação é permitida',
              }).catch(() => {});
            }
          } catch (visionErr) {
            console.error('[Vision Defense] Erro ao inspecionar imagem:', visionErr);
          }
        }

        const rawText = m.message.conversation || m.message.extendedTextMessage?.text || m.message.imageMessage?.caption || m.message.videoMessage?.caption || '';
        const text = rawText.trim();
        if (!text) continue;

        // ---------------------------------------------------------
        // 1. COMANDOS MARCANDO O BOT COM MENÇÃO (@fulano / @bot) OU PREFIXO
        // ---------------------------------------------------------
        const cmdPrefix = secConfig.adminCommands?.prefix || '!';
        const hasPrefix = text.startsWith(cmdPrefix);
        const textWithoutPrefix = hasPrefix ? text.slice(cmdPrefix.length).trim() : text.trim();
        const parts = textWithoutPrefix.split(/\s+/);
        const cmd = parts[0]?.toLowerCase() || '';
        const args = parts.slice(1);

        const cleanTextNorm = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

        const contextInfo = m.message.extendedTextMessage?.contextInfo;
        const quotedParticipant = contextInfo?.participant;
        const mentionedJids: string[] = contextInfo?.mentionedJid || [];
        const isBotMentioned =
          Boolean(myJid && mentionedJids.includes(myJid)) ||
          Boolean(myLidJid && mentionedJids.includes(myLidJid)) ||
          Boolean(myPhone && text.includes(myPhone)) ||
          /@(bot|fulano|nexus|admin|ia)\b/i.test(text);

        // Participante alvo citado (diferente do bot)
        const targetMentioned = mentionedJids.filter((j) => j !== myJid && j !== myLidJid)[0];
        const targetParticipant = quotedParticipant || targetMentioned || (args[0] && args[0].replace(/\D/g, '') ? `${args[0].replace(/\D/g, '')}@s.whatsapp.net` : '');
        const targetPhone = targetParticipant ? targetParticipant.split('@')[0].replace(/\D/g, '') : '';

        // Se usuário comum marcou o bot tentando executar ordens administrativas
        if (isBotMentioned && !isAdmin) {
          const isTryingAdminAction = /\b(adicion(a|e|ar)|ban(e|ir|a)|expuls(a|ar|e)|fech(a|e|ar)|tranc(a|e|ar)|destranc(a|e|ar)|abr(a|e|ir)|silenci(a|ar))\b/i.test(cleanTextNorm);
          if (isTryingAdminAction) {
            await this.sock.sendMessage(groupId, {
              text: `⚠️ Olá @${senderPhone}! Você me marcou para uma ação de moderação, mas comandos como banir membros, fechar o grupo ou alterar cargos são exclusivos dos administradores oficiais.`,
              mentions: [sender],
            });
            continue;
          }
        }

        // =========================================================
        // REQUISITO: COMANDOS MARCANDO O BOT (@fulano quero que vc...)
        // =========================================================
        if (isBotMentioned && isAdmin) {
          // A) Adicionar participante aos outros grupos e dar admin a ele
          const isAddOtherGroupsAdmin =
            /\b(adicion(a|e|ar)|coloc(a|e|ar))\b/i.test(cleanTextNorm) &&
            /\b(outro|outros|demais)\s+grupo/i.test(cleanTextNorm) &&
            /\b(admin|administrador|adm)\b/i.test(cleanTextNorm);

          if (isAddOtherGroupsAdmin) {
            if (!targetParticipant) {
              await this.sock.sendMessage(groupId, {
                text: `⚠️ @${senderPhone}, marque o participante (@usuario) ou responda à mensagem dele para que eu possa adicioná-lo aos outros grupos e promover a administrador.`,
                mentions: [sender],
              });
              continue;
            }

            const allTargets = storage.getTargets();
            const otherAdminGroups = allTargets.filter((t) => t.id !== groupId && t.iAmAdmin);

            if (otherAdminGroups.length === 0) {
              await this.sock.sendMessage(groupId, {
                text: `ℹ️ @${senderPhone}, não foram localizados outros grupos cadastrados em que possuo permissão de administrador.`,
                mentions: [sender],
              });
              continue;
            }

            let addedCount = 0;
            let promotedCount = 0;
            const groupsProcessed: string[] = [];

            for (const og of otherAdminGroups) {
              try {
                await this.sock.groupParticipantsUpdate(og.id, [targetParticipant], 'add');
                addedCount++;
                groupsProcessed.push(og.name);
              } catch {}

              try {
                await this.sock.groupParticipantsUpdate(og.id, [targetParticipant], 'promote');
                promotedCount++;
              } catch {}
            }

            const confirmMsg =
              `✅ *AÇÃO CONCLUÍDA COM SUCESSO!*\n\n` +
              `Por solicitação do administrador @${senderPhone}:\n` +
              `👤 Participante: @${targetPhone}\n` +
              `➕ Adicionado em: *${addedCount} grupo(s)*\n` +
              `⭐ Promovido a Administrador em: *${promotedCount} grupo(s)*\n\n` +
              (groupsProcessed.length > 0 ? `Comunidades: ${groupsProcessed.join(', ')}` : '');

            await this.sock.sendMessage(groupId, {
              text: confirmMsg,
              mentions: [sender, targetParticipant],
            });

            storage.addGroupSecurityEvent({
              groupId,
              groupName,
              participantId: targetParticipant,
              participantPhone: targetPhone,
              action: 'promote',
              flag: 'admin_command',
              details: `Adicionado em outros grupos e promovido a admin pelo comando do admin +${senderPhone}.`,
              automatedActionTaken: `Adicionado em ${addedCount} e promovido em ${promotedCount} grupos`,
            });
            continue;
          }

          // B) Banir participante marcado
          const isBanMentionCmd =
            /\b(ban+([eira]|ar)?|expuls(a|ar|e)?|remov(a|er|e)?|dar\s+ban|de\s+ban)\b/i.test(cleanTextNorm);

          if (isBanMentionCmd && targetParticipant) {
            try {
              await this.sock.groupParticipantsUpdate(groupId, [targetParticipant], 'remove');
              await this.sock.sendMessage(groupId, {
                text: `🚨 @${senderPhone}, determinação cumprida! O participante @${targetPhone} foi banido e expulso da comunidade.`,
                mentions: [sender, targetParticipant],
              });

              storage.addGroupSecurityEvent({
                groupId,
                groupName,
                participantId: targetParticipant,
                participantPhone: targetPhone,
                action: 'remove',
                flag: 'admin_command',
                details: `Banido via comando com menção pelo administrador +${senderPhone}.`,
                automatedActionTaken: 'Expulso pelo Administrador',
              });
            } catch (err: any) {
              await this.sock.sendMessage(groupId, { text: `❌ Erro ao banir participante: ${err.message}` });
            }
            continue;
          }

          // C) Fechar o grupo hoje e só permitir admin escrever
          const isCloseGroupMentionCmd =
            /\b(fech(a|e|ar)|tranc(a|e|ar)|silenci(a|e|ar)|bloquei(a|e|ar))\s+(o\s+)?grupo/i.test(cleanTextNorm);

          if (isCloseGroupMentionCmd) {
            try {
              await this.setGroupAnnounce(groupId, true);
              target.isReadOnly = true;
              await this.sock.sendMessage(groupId, {
                text: `🔒 @${senderPhone}, grupo trancado com sucesso! Apenas administradores podem enviar mensagens.`,
                mentions: [sender],
              });

              storage.addGroupSecurityEvent({
                groupId,
                groupName,
                participantId: sender,
                participantPhone: senderPhone,
                action: 'group_closed',
                flag: 'admin_command',
                details: `Grupo fechado via comando com menção pelo administrador +${senderPhone}.`,
                automatedActionTaken: 'Grupo silenciado para membros',
              });
            } catch (err: any) {
              await this.sock.sendMessage(groupId, { text: `❌ Falha ao fechar grupo: ${err.message}` });
            }
            continue;
          }

          // D) Destrancar / Abrir o grupo
          const isOpenGroupMentionCmd =
            /\b(abr(a|e|ir)|destranc(a|e|ar)|liber(a|e|ar))\s+(o\s+)?grupo/i.test(cleanTextNorm);

          if (isOpenGroupMentionCmd) {
            try {
              await this.setGroupAnnounce(groupId, false);
              target.isReadOnly = false;
              await this.sock.sendMessage(groupId, {
                text: `🔓 @${senderPhone}, grupo reaberto com sucesso! O chat está liberado para todos os membros.`,
                mentions: [sender],
              });

              storage.addGroupSecurityEvent({
                groupId,
                groupName,
                participantId: sender,
                participantPhone: senderPhone,
                action: 'group_opened',
                flag: 'admin_command',
                details: `Grupo destrancado via comando com menção pelo administrador +${senderPhone}.`,
                automatedActionTaken: 'Grupo reaberto para membros',
              });
            } catch (err: any) {
              await this.sock.sendMessage(groupId, { text: `❌ Falha ao abrir grupo: ${err.message}` });
            }
            continue;
          }
        }

        const isLockIntent =
          cmd === 'fechar' || cmd === 'trancar' || cmd === 'bloquear' || cmd === 'lock' || cmd === 'silenciar' ||
          /\b(fech(a|ar|e)|tranc(a|ar|e)|silenci(a|ar|e)|trav(a|ar|e)|bloquei(a|ar|e))\s+(o\s+)?(grupo|comunidade|chat|mensagens|tudo)\b/i.test(cleanTextNorm) ||
          /\b(tranca\s+tudo|fecha\s+tudo|trancar\s+grupo|fechar\s+grupo)\b/i.test(cleanTextNorm);

        const isUnlockIntent =
          cmd === 'abrir' || cmd === 'destrancar' || cmd === 'desbloquear' || cmd === 'unlock' || cmd === 'liberar' ||
          /\b(abr(e|ir|a)|destranc(a|ar|e)|desbloquei(a|ar|e)|liber(a|ar|e)|destrav(a|ar|e))\s+(o\s+)?(grupo|comunidade|chat|mensagens|tudo)\b/i.test(cleanTextNorm) ||
          /\b(destranca\s+tudo|abre\s+tudo|destrancar\s+grupo|abrir\s+grupo)\b/i.test(cleanTextNorm);

        // Se for comando explícito com prefixo mas remetente NÃO for admin, informa educadamente
        if (hasPrefix && (cmd === 'fechar' || cmd === 'trancar' || cmd === 'abrir' || cmd === 'destrancar' || cmd === 'ban') && !isAdmin) {
          await this.sock.sendMessage(groupId, {
            text: `⚠️ Olá @${senderPhone}, comandos de administração e trancamento de grupo são restritos aos administradores oficiais da comunidade.`,
            mentions: [sender],
          });
          continue;
        }

        if (secConfig.adminCommands?.enabled && isAdmin && (hasPrefix || isLockIntent || isUnlockIntent)) {
          console.log(`[Admin Command] Ação detectada de +${senderPhone} no grupo "${groupName}": "${text}"`);

          if (isLockIntent) {
            try {
              await this.setGroupAnnounce(groupId, true);
              target.isReadOnly = true;
              const msg = (secConfig.nightMode?.closeMessage || '🔒 *Aviso da Administração:* O grupo {grupo} está temporariamente fechado para mensagens. O chat foi silenciado para moderação e descanso. Amanhã retornaremos com as atividades normais!')
                .replace(/\{grupo\}/g, groupName);
              await this.sock.sendMessage(groupId, { text: msg });
              storage.addGroupSecurityEvent({
                groupId,
                groupName,
                participantId: sender,
                participantPhone: senderPhone,
                action: 'group_closed',
                flag: 'admin_command',
                details: `Comando de trancamento de grupo executado pelo administrador +${senderPhone}.`,
                automatedActionTaken: 'Grupo silenciado para membros com aviso',
              });
            } catch (err: any) {
              await this.sock.sendMessage(groupId, { text: `[Erro] Falha ao fechar/trancar grupo: ${err.message}` });
            }
            continue;
          }

          if (isUnlockIntent) {
            try {
              await this.setGroupAnnounce(groupId, false);
              target.isReadOnly = false;
              const msg = (secConfig.nightMode?.openMessage || '🔓 *Aviso da Administração:* O grupo {grupo} está aberto! O envio de mensagens está liberado para todos os membros. Participem com cordialidade e respeitem as regras!')
                .replace(/\{grupo\}/g, groupName);
              await this.sock.sendMessage(groupId, { text: msg });
              storage.addGroupSecurityEvent({
                groupId,
                groupName,
                participantId: sender,
                participantPhone: senderPhone,
                action: 'group_opened',
                flag: 'admin_command',
                details: `Comando de abertura/destrancamento de grupo executado pelo administrador +${senderPhone}.`,
                automatedActionTaken: 'Grupo aberto para todos com saudacao',
              });
            } catch (err: any) {
              await this.sock.sendMessage(groupId, { text: `[Erro] Falha ao abrir/destrancar grupo: ${err.message}` });
            }
            continue;
          }

          if (cmd === 'link') {
            try {
              const code = await this.getGroupInviteCode(groupId);
              await this.sock.sendMessage(groupId, { text: `[Convite Oficial] Link de acesso ao grupo: https://chat.whatsapp.com/${code}` });
            } catch (err: any) {
              await this.sock.sendMessage(groupId, { text: `[Erro] Falha ao obter link de convite: ${err.message}` });
            }
            continue;
          }

          if (cmd === 'status') {
            const memberCount = target?.participantsCount || 'N/A';
            const adminCount = target?.admins?.length || 'N/A';
            const statusMsg = [
              `[Status da Defesa - ${groupName}]`,
              `- Membros: ${memberCount}`,
              `- Administradores: ${adminCount}`,
              `- Anti-Link: ${secConfig.antiLink.enabled ? 'Ativo' : 'Desativado'}`,
              `- Anti-Internacional: ${secConfig.antiInternational.enabled ? 'Ativo' : 'Desativado'}`,
              `- Anti-Trava/Crash: ${secConfig.antiCrash.enabled ? 'Ativo' : 'Desativado'}`,
              `- Lista Negra: ${secConfig.blacklist.enabled ? 'Ativo' : 'Desativado'}`,
              `- Sistema de Advertencias: 3 strikes (expulsao)`,
            ].join('\n');
            await this.sock.sendMessage(groupId, { text: statusMsg });
            continue;
          }

          if (cmd === 'regras') {
            const rulesMsg = target?.description
              ? `[Regras do Grupo]\n\n${target.description}`
              : `[Regras do Grupo]\n- Respeite todos os participantes.\n- Proibido o envio de links nao autorizados.\n- Proibido conteudo ofensivo ou golpes.`;
            await this.sock.sendMessage(groupId, { text: rulesMsg });
            continue;
          }

          if (cmd === 'ban') {
            if (!targetParticipant) {
              await this.sock.sendMessage(groupId, { text: `[Uso Incorreto] Marque um usuario ou responda a mensagem dele com ${cmdPrefix}ban.` });
              continue;
            }
            try {
              await this.removeParticipant(groupId, targetParticipant);
              await this.sock.sendMessage(groupId, { text: `[Defesa] Participante +${targetPhone} foi removido pelo administrador.` });
              storage.addGroupSecurityEvent({
                groupId,
                groupName,
                participantId: targetParticipant,
                participantPhone: targetPhone,
                action: 'remove',
                flag: 'admin_command',
                details: `Expulso via comando ${cmdPrefix}ban pelo administrador +${senderPhone}.`,
                automatedActionTaken: 'Expulso pelo Administrador',
              });
            } catch (err: any) {
              await this.sock.sendMessage(groupId, { text: `[Erro] Falha ao expulsar membro: ${err.message}` });
            }
            continue;
          }

          if (cmd === 'warn') {
            if (!targetParticipant) {
              await this.sock.sendMessage(groupId, { text: `[Uso Incorreto] Marque um usuario ou responda a mensagem dele com ${cmdPrefix}warn [motivo].` });
              continue;
            }
            const reason = args.slice(1).join(' ') || 'Infracao as regras do grupo';
            const warnResult = storage.addMemberWarning(groupId, targetPhone, reason);

            if (warnResult.maxReached) {
              try {
                await this.removeParticipant(groupId, targetParticipant);
                await this.sock.sendMessage(groupId, {
                  text: `[Defesa] Participante +${targetPhone} atingiu o limite de advertencias (${warnResult.warnCount}/3) e foi expulso do grupo.`,
                });
                storage.addGroupSecurityEvent({
                  groupId,
                  groupName,
                  participantId: targetParticipant,
                  participantPhone: targetPhone,
                  action: 'remove',
                  flag: 'admin_command',
                  details: `Limite de advertencias atingido (3/3). Motivo recente: ${reason}.`,
                  automatedActionTaken: 'Expulso por acumulo de advertencias',
                });
              } catch (err: any) {
                await this.sock.sendMessage(groupId, { text: `[Erro] Falha ao expulsar membro advertido: ${err.message}` });
              }
            } else {
              await this.sock.sendMessage(groupId, {
                text: `[Advertencia] Participante +${targetPhone} recebeu uma advertencia (${warnResult.warnCount}/3).\nMotivo: ${reason}`,
                mentions: [targetParticipant],
              });
              storage.addGroupSecurityEvent({
                groupId,
                groupName,
                participantId: targetParticipant,
                participantPhone: targetPhone,
                action: 'warn',
                flag: 'admin_command',
                details: `Advertencia aplicada (${warnResult.warnCount}/3): ${reason}`,
                automatedActionTaken: `Advertencia ${warnResult.warnCount}/3 registrada`,
              });
            }
            continue;
          }

          if (cmd === 'resetwarn') {
            if (!targetParticipant) {
              await this.sock.sendMessage(groupId, { text: `[Uso Incorreto] Marque um usuario com ${cmdPrefix}resetwarn.` });
              continue;
            }
            storage.resetMemberWarnings(groupId, targetPhone);
            await this.sock.sendMessage(groupId, { text: `[Defesa] Advertencias zeradas com sucesso para +${targetPhone}.` });
            continue;
          }
        }

        // Se a mensagem veio de um administrador, nao aplica os filtros restritivos a seguir
        if (isAdmin) continue;

        // ---------------------------------------------------------
        // 1.5 ANTI-SPAM / ANTI-FLOOD (CONTROLE DE FREQUENCIA E DUPLICIDADE)
        // ---------------------------------------------------------
        if (secConfig.antiSpam?.enabled) {
          const sp = secConfig.antiSpam;
          const msgKey = `${groupId}_${senderClean}`;
          const now = Date.now();
          const maxMsgs = sp.maxMessagesPerWindow || 5;
          const winMs = (sp.windowSeconds || 10) * 1000;
          const spamData = WhatsAppService.recentSenderMessages.get(msgKey) || {
            count: 0,
            windowStart: now,
            lastText: '',
            dupeCount: 0,
          };

          if (now - spamData.windowStart > winMs) {
            spamData.count = 1;
            spamData.windowStart = now;
          } else {
            spamData.count += 1;
          }

          if (sp.blockDuplicateMessages && text && text.length > 5 && text === spamData.lastText) {
            spamData.dupeCount += 1;
          } else {
            spamData.dupeCount = 1;
            spamData.lastText = text;
          }
          WhatsAppService.recentSenderMessages.set(msgKey, spamData);

          if (spamData.count > maxMsgs || (sp.blockDuplicateMessages && spamData.dupeCount >= 3)) {
            const isDupe = spamData.dupeCount >= 3;
            try {
              await this.sock.sendMessage(groupId, { delete: m.key });
            } catch (e) {}

            let actionTaken = 'Mensagem de spam apagada';
            if (sp.action === 'delete_and_kick') {
              try {
                await this.removeParticipant(groupId, sender);
                actionTaken = 'Spam apagado e remetente expulso por excesso de mensagens';
              } catch (e) {}
            } else if (sp.action === 'delete_and_warn') {
              const warn = storage.addMemberWarning(groupId, senderPhone, isDupe ? 'Spam de mensagens repetidas' : 'Flood de mensagens');
              actionTaken = `Spam apagado e advertencia ${warn.warnCount}/3 aplicada`;
            }

            storage.addGroupSecurityEvent({
              groupId,
              groupName,
              participantId: sender,
              participantPhone: senderPhone,
              action: actionTaken.includes('expulso') ? 'remove' : 'msg_deleted',
              flag: 'anti_flood',
              details: isDupe
                ? `Envio repetido da mesma mensagem (${spamData.dupeCount} vezes consecutivas).`
                : `Excesso de mensagens enviadas em curto intervalo (${spamData.count} mensagens em ${sp.windowSeconds}s).`,
              automatedActionTaken: actionTaken,
            });
            continue;
          }
        }

        // ---------------------------------------------------------
        // 2. ANTI-CRASH / ANTI-TRAVA
        // ---------------------------------------------------------
        if (secConfig.antiCrash.enabled) {
          const maxLen = secConfig.antiCrash.maxMessageLength || 3500;
          const mentionsCount = m.message.extendedTextMessage?.contextInfo?.mentionedJid?.length || 0;
          const isHugeText = text.length > maxLen;
          const isMentionFlood = mentionsCount > 40;
          const hasCrashPattern = /[\u200B-\u200D\uFEFF]{20,}/.test(text);

          if (isHugeText || isMentionFlood || hasCrashPattern) {
            console.log(`[Defesa Anti-Crash] Possivel trava detectada de +${senderPhone} no grupo "${groupName}"`);

            try {
              await this.sock.sendMessage(groupId, { delete: m.key });
            } catch (delErr: any) {
              console.warn('[Defesa Anti-Crash] Erro ao deletar trava:', delErr.message);
            }

            let actionTaken = 'Mensagem com padrao de travamento apagada';
            if (secConfig.antiCrash.action === 'delete_and_kick') {
              try {
                await this.removeParticipant(groupId, sender);
                actionTaken = 'Trava apagada e remetente expulso imediatamente';
              } catch (kErr) {
                // Silencioso
              }
            }

            storage.addGroupSecurityEvent({
              groupId,
              groupName,
              participantId: sender,
              participantPhone: senderPhone,
              action: secConfig.antiCrash.action === 'delete_and_kick' ? 'remove' : 'msg_deleted',
              flag: 'anti_crash',
              details: `Tentativa de envio de payload extenso/trava detectada (${text.length} caracteres, ${mentionsCount} mencoes).`,
              automatedActionTaken: actionTaken,
            });

            storage.addNotification(
              'verification',
              `Anti-Crash: ${groupName}`,
              `Tentativa de travamento bloqueada de +${senderPhone}. Acao: ${actionTaken}.`,
              { groupId, phone: senderPhone, action: 'anti_crash_triggered' }
            );
            continue;
          }
        }

        // ---------------------------------------------------------
        // 3. PALAVRAS PROIBIDAS / TERMOS DE GOLPE COM LIMITE DE PALAVRA EXATA
        // ---------------------------------------------------------
        if (secConfig.badWords.enabled && secConfig.badWords.words && secConfig.badWords.words.length > 0) {
          const lowerText = text.toLowerCase();
          const matchedWord = secConfig.badWords.words.find((w) => {
            const cleanW = w.trim().toLowerCase();
            if (!cleanW) return false;
            const escaped = cleanW.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regex = new RegExp(`(^|\\s|[^a-zA-Z0-9_])${escaped}($|\\s|[^a-zA-Z0-9_])`, 'i');
            return regex.test(lowerText);
          });

          if (matchedWord) {
            console.log(`[Defesa Palavras Proibidas] Termo "${matchedWord}" detectado de +${senderPhone} no grupo "${groupName}"`);

            try {
              await this.sock.sendMessage(groupId, { delete: m.key });
            } catch (delErr: any) {
              console.warn('[Defesa Palavras Proibidas] Erro ao deletar mensagem:', delErr.message);
            }

            let actionTaken = 'Mensagem com termo proibido apagada';
            if (secConfig.badWords.action === 'delete_and_warn') {
              const warn = storage.addMemberWarning(groupId, senderPhone, `Termo proibido: "${matchedWord}"`);
              if (warn.maxReached) {
                try {
                  await this.removeParticipant(groupId, sender);
                  actionTaken = 'Termo proibido apagado e membro expulso por atingir 3 advertencias';
                } catch (kErr) {
                  // Silencioso
                }
              } else {
                actionTaken = `Termo apagado e advertencia ${warn.warnCount}/3 aplicada`;
              }
            }

            storage.addGroupSecurityEvent({
              groupId,
              groupName,
              participantId: sender,
              participantPhone: senderPhone,
              action: actionTaken.includes('expulso') ? 'remove' : 'msg_deleted',
              flag: 'bad_words',
              details: `Uso de termo restrito: "${matchedWord}".`,
              automatedActionTaken: actionTaken,
            });
            continue;
          }
        }

        // ---------------------------------------------------------
        // 3.1 DETECCAO DE CONTEUDO ADULTO EM TEXTO / MENSAGEM (+18 / VAZADOS / NUDES)
        // ---------------------------------------------------------
        if (!isAdmin && (secConfig.visionDefense?.blockAdultContent !== false || secConfig.badWords?.enabled)) {
          if (LinkSecurityInspector.containsAdultContent(text)) {
            console.log(`[Defesa Conteúdo Adulto] Mensagem de +${senderPhone} bloqueada em "${groupName}" por conteúdo adulto/proibido`);
            try {
              await this.sock.sendMessage(groupId, { delete: m.key });
            } catch (e) {}

            let actionTaken = 'Mensagem com conteúdo adulto apagada';
            try {
              await this.removeParticipant(groupId, sender);
              actionTaken = 'Conteúdo adulto apagado e remetente expulso preventivamente';
            } catch (kErr) {}

            storage.addGroupSecurityEvent({
              groupId,
              groupName,
              participantId: sender,
              participantPhone: senderPhone,
              action: 'remove',
              flag: 'bad_words',
              details: `Tentativa de envio de conteúdo adulto ou solicitação +18: "${text.slice(0, 100)}"`,
              automatedActionTaken: actionTaken,
            });
            continue;
          }
        }

        // ---------------------------------------------------------
        // 4. ANTI-LINK INTELIGENTE (VERIFICACAO VS REMOCAO CEGA & AUDITORIA DE COMUNIDADES ADULTAS)
        // ---------------------------------------------------------
        if (secConfig.antiLink.enabled) {
          const urls = LinkSecurityInspector.extractUrls(text);
          if (urls.length > 0) {
            const isLinkGroup = LinkSecurityInspector.isLinkSharingGroup(groupName, target.description);
            const allowInLinkGroup = secConfig.antiLink.allowLinksInLinkGroups ?? true;
            const checkMaliciousOnly = secConfig.antiLink.checkMaliciousOnly ?? true;

            // Inspeciona os links para detectar ameacas reais (golpes, malware, phishing, IP loggers e conteudo adulto)
            const inspection = await LinkSecurityInspector.inspectMessageLinks(text, groupName, target.description);

            // Inspecao em tempo real de convites do WhatsApp para verificar se a comunidade de destino e de conteudo adulto
            for (const u of urls) {
              const inviteCode = LinkSecurityInspector.extractInviteCode(u);
              if (inviteCode && this.sock?.groupGetInviteInfo) {
                try {
                  const inviteMeta = await this.sock.groupGetInviteInfo(inviteCode);
                  if (inviteMeta) {
                    const targetSubj = (inviteMeta.subject || '').toLowerCase();
                    const targetDesc = (inviteMeta.desc || '').toLowerCase();
                    const combinedTarget = `${targetSubj} ${targetDesc}`;

                    if (LinkSecurityInspector.containsAdultContent(combinedTarget)) {
                      inspection.isMalicious = true;
                      inspection.threatCategory = 'adult_content';
                      inspection.reason = `Comunidade de destino "${inviteMeta.subject || 'Grupo'}" identificada como Conteúdo Adulto (+18 / Vazados / Pornografia)`;
                      break;
                    } else if (LinkSecurityInspector.containsScam(combinedTarget)) {
                      inspection.isMalicious = true;
                      inspection.threatCategory = 'fake_pix_scam';
                      inspection.reason = `Comunidade de destino "${inviteMeta.subject || 'Grupo'}" identificada como Golpe / Fraude`;
                      break;
                    }
                  }
                } catch (invErr: any) {
                  // Se o link contiver texto explícito de adulto
                  if (LinkSecurityInspector.containsAdultContent(text)) {
                    inspection.isMalicious = true;
                    inspection.threatCategory = 'adult_content';
                    inspection.reason = 'Divulgação de comunidade com menção a conteúdo adulto (+18)';
                    break;
                  }
                }
              }
            }

            let shouldDelete = false;
            let violationReason = '';

            if (inspection.isMalicious) {
              // Ameaca comprovada (conteudo adulto, golpe, phishing, virus, fake pix) -> sempre deletar
              shouldDelete = true;
              violationReason = `Link malicioso / proibido (${inspection.threatCategory}): ${inspection.reason}`;
            } else if (isLinkGroup && allowInLinkGroup) {
              // Grupo de divulgação/links: verifica o limite de publicações permitidas (Anti-Flood)
              const maxAllowedPubs = secConfig.antiSpam?.maxPublicationsPerMember ?? 3;
              const winHours = secConfig.antiSpam?.publicationWindowHours ?? 24;
              const pubCheck = storage.checkMemberPublicationLimit(groupId, senderPhone, maxAllowedPubs, winHours);

              if (pubCheck.isExceeded) {
                const isRapid = pubCheck.isRapidFlood;
                const violationMsg = isRapid
                  ? `Flood em rajada: envio de link muito rápido (menos de 25s após publicação anterior)`
                  : `Limite de publicações excedido: membro já enviou ${pubCheck.count}/${maxAllowedPubs} publicações permitidas a cada ${winHours}h`;

                console.log(`[Anti-Flood Publicações] ${violationMsg} de +${senderPhone} no grupo "${groupName}"`);

                try {
                  await this.sock.sendMessage(groupId, { delete: m.key });
                } catch (delErr: any) {
                  console.warn('[Anti-Flood Publicações] Erro ao deletar publicação excedente:', delErr.message);
                }

                // Envia aviso educativo no grupo mencionando o membro
                const warnMsg = (secConfig.antiSpam?.publicationExceededMessage || '⚠️ @{membro}, o limite de divulgação no grupo *{grupo}* é de no máximo *{max} publicações* a cada {horas}h.\nSua postagem excedente foi removida para evitar flood e garantir espaço para todos.')
                  .replace(/\{membro\}/g, senderPhone)
                  .replace(/\{grupo\}/g, groupName)
                  .replace(/\{max\}/g, String(maxAllowedPubs))
                  .replace(/\{horas\}/g, String(winHours));

                try {
                  await this.sock.sendMessage(groupId, { text: warnMsg, mentions: [sender] });
                } catch (e) {}

                const warn = storage.addMemberWarning(groupId, senderPhone, violationMsg);
                let actionTaken = `Publicação excedente apagada e advertência ${warn.warnCount}/3 aplicada`;

                if (warn.maxReached || secConfig.antiSpam?.publicationAction === 'delete_and_kick') {
                  try {
                    await this.removeParticipant(groupId, sender);
                    actionTaken = `Publicação apagada e membro expulso por reincidência de flood (${warn.warnCount}/3)`;
                  } catch (e) {}
                }

                storage.addGroupSecurityEvent({
                  groupId,
                  groupName,
                  participantId: sender,
                  participantPhone: senderPhone,
                  action: warn.maxReached ? 'remove' : 'msg_deleted',
                  flag: 'anti_flood',
                  details: violationMsg,
                  automatedActionTaken: actionTaken,
                });

                continue;
              } else {
                // Dentro do limite permitido! Registra a publicação
                storage.recordMemberPublication(groupId, senderPhone);
                shouldDelete = false;
                console.log(`[Anti-Flood Publicações] Publicação ${pubCheck.count + 1}/${maxAllowedPubs} no grupo "${groupName}" autorizada para +${senderPhone}.`);
              }
            } else if (!checkMaliciousOnly) {
              // Se a opcao de "apenas links maliciosos" estiver desativada, respeita os bloqueios estritos
              const hasWhatsAppLink = /chat\.whatsapp\.com\/[A-Za-z0-9_-]+/i.test(text);
              const hasTelegramLink = /(t\.me|telegram\.me)\/[A-Za-z0-9_]+/i.test(text);
              const hasGenericLink = /https?:\/\/[^\s]+/i.test(text);

              if (secConfig.antiLink.blockAllLinks && hasGenericLink) {
                shouldDelete = true;
                violationReason = 'Politica de bloqueio de links genericos';
              } else if (secConfig.antiLink.blockWhatsappLinks && hasWhatsAppLink) {
                shouldDelete = true;
                violationReason = 'Politica de bloqueio de convites do WhatsApp';
              } else if (secConfig.antiLink.blockTelegramLinks && hasTelegramLink) {
                shouldDelete = true;
                violationReason = 'Politica de bloqueio de links do Telegram';
              }
            }

            if (shouldDelete) {
              console.log(`[Defesa Anti-Link] ${violationReason} detectado de +${senderPhone} no grupo "${groupName}"`);

              try {
                await this.sock.sendMessage(groupId, { delete: m.key });
              } catch (delErr: any) {
                console.warn('[Defesa Anti-Link] Nao foi possivel apagar mensagem (falta permissao de admin):', delErr.message);
              }

              let actionTaken = 'Mensagem com link apagada';
              let eventAction: 'remove' | 'warn' | 'msg_deleted' = 'msg_deleted';

              if (secConfig.antiLink.action === 'delete_and_kick' || inspection.isMalicious) {
                try {
                  await this.removeParticipant(groupId, sender);
                  actionTaken = 'Link proibido/malicioso apagado e remetente expulso preventivamente';
                  eventAction = 'remove';
                } catch (kErr) {
                  // Silencioso
                }
              } else if (secConfig.antiLink.action === 'delete_and_warn') {
                const warn = storage.addMemberWarning(groupId, senderPhone, violationReason);
                if (warn.maxReached) {
                  try {
                    await this.removeParticipant(groupId, sender);
                    actionTaken = 'Link apagado e membro expulso por limite de advertencias (3/3)';
                    eventAction = 'remove';
                  } catch (kErr) {
                    // Silencioso
                  }
                } else {
                  actionTaken = `Link apagado e advertencia ${warn.warnCount}/3 aplicada`;
                  eventAction = 'warn';
                }
              }

              storage.addGroupSecurityEvent({
                groupId,
                groupName,
                participantId: sender,
                participantPhone: senderPhone,
                action: eventAction,
                flag: inspection.isMalicious ? (inspection.threatCategory === 'adult_content' ? 'bad_words' : 'malicious_link') : 'anti_link',
                details: `${violationReason}. Link: ${urls[0]}`,
                automatedActionTaken: actionTaken,
              });
              continue;
            }
          }
        }

        // ---------------------------------------------------------
        // 4.9 VERIFICAÇÃO E VALIDAÇÃO DE APRESENTAÇÃO OBRIGATÓRIA DE NOVO MEMBRO
        // ---------------------------------------------------------
        if (!isAdmin && secConfig.presentation?.enabled && senderPhone && senderPhone.length >= 8) {
          const pendingList = storage.getPendingPresentations();
          const pendingItem = pendingList.find(
            (p) =>
              p.groupId === groupId &&
              !p.presented &&
              !p.removed &&
              (p.phone === senderPhone || (senderPhone.length >= 8 && (p.phone.includes(senderPhone) || p.participantJid.includes(senderPhone))))
          );

          if (pendingItem) {
            // Verifica se a mensagem de texto realmente qualifica como apresentação formal
            if (this.isValidPresentationText(text)) {
              const presentedItem = storage.markMemberPresented(groupId, senderPhone);
              if (presentedItem) {
                console.log(`[Apresentação] Membro +${senderPhone} realizou apresentação válida no grupo "${groupName}".`);
                storage.addGroupSecurityEvent({
                  groupId,
                  groupName,
                  participantId: sender,
                  participantPhone: senderPhone,
                  action: 'presentation_done',
                  flag: 'presentation_completed',
                  details: `Membro realizou a apresentação obrigatória dentro do prazo de ${presentedItem.deadlineHours || 24}h. Texto validado com sucesso.`,
                  automatedActionTaken: secConfig.presentation.confirmOnPresentation ? 'Confirmação enviada' : 'Apresentação concluída',
                });

                if (secConfig.presentation.confirmOnPresentation && secConfig.presentation.confirmMessage) {
                  const confirmMsg = secConfig.presentation.confirmMessage
                    .replace(/@{?membro}?/g, `@${senderPhone}`)
                    .replace(/{nome}/g, `@${senderPhone}`)
                    .replace(/{telefone}/g, `+${senderPhone}`)
                    .replace(/{grupo}/g, groupName);

                  try {
                    await this.sock.sendMessage(groupId, { text: confirmMsg, mentions: [sender] });
                  } catch (cErr) {
                    // Silencioso
                  }
                }

                // Apresentação processada e confirmada: interrompe para não disparar chat IA
                continue;
              }
            } else {
              console.log(`[Apresentação] Mensagem de +${senderPhone} no grupo "${groupName}" não qualifica como apresentação formal. Mantendo pendente (${text.length} chars).`);
            }
          }
        }

        // ---------------------------------------------------------
        // 4.5 INSPEÇÃO MINUCIOSA DE REGRAS ESPECÍFICAS DE CADA GRUPO
        // ---------------------------------------------------------
        const groupRules = target?.description?.trim();
        if (groupRules && groupRules.length > 20 && !isAdmin) {
          try {
            const ruleCheck = await aiAnalyzer.checkCustomGroupRules({
              messageText: text,
              groupName,
              groupRules,
            });

            if (ruleCheck.violated) {
              console.log(`[Regras do Grupo] Publicação de +${senderPhone} viola regras em "${groupName}": ${ruleCheck.reason}`);
              try {
                await this.sock.sendMessage(groupId, { delete: m.key });
              } catch (e) {}

              storage.addGroupSecurityEvent({
                groupId,
                groupName,
                participantId: sender,
                participantPhone: senderPhone,
                action: 'msg_deleted',
                flag: 'bad_words',
                details: `Publicação não permitida pelas regras locais: ${ruleCheck.reason}`,
                automatedActionTaken: 'Mensagem apagada automaticamente pela IA de Regras',
              });

              AlertNotificationService.notifyViolationAction({
                groupName,
                senderPhone,
                violationType: 'Desacordo com Regras do Grupo',
                actionTaken: 'Mensagem apagada',
                contentSnippet: ruleCheck.reason,
              }).catch(() => {});
              continue;
            } else if (ruleCheck.requiresReview) {
              // Dúvida da IA: Notifica os administradores nos 3 canais (WhatsApp, Telegram e Discord)
              AlertNotificationService.notifyHumanReviewRequired({
                groupName,
                senderPhone,
                messageSnippet: text.slice(0, 160),
                reason: ruleCheck.reason,
                confidence: ruleCheck.confidence,
                suggestedAction: 'Avaliar no grupo se a publicação deve ser mantida ou removida',
              }).catch(() => {});
            }
          } catch (ruleErr) {
            console.warn('[Regras do Grupo] Erro ao checar regras do grupo:', ruleErr);
          }
        }

        // ---------------------------------------------------------
        // 5. ATENDIMENTO CONVERSACIONAL HUMANIZADO POR IA (COM DESVIO SEGURO E CHAMADA DE ADMS)
        // ---------------------------------------------------------
        const chatCfg = secConfig.humanizedChat;
        if (chatCfg?.enabled && !isFromMe) {
          const contextInfo = m.message.extendedTextMessage?.contextInfo;
          const mentionedJids: string[] = contextInfo?.mentionedJid || [];
          const quotedParticipant: string = contextInfo?.participant || '';

          const isBotMentioned =
            (myJid && mentionedJids.includes(myJid)) ||
            (myLidJid && mentionedJids.includes(myLidJid)) ||
            (myPhone && (text.includes(myPhone) || text.includes(`@${myPhone}`)));

          const isReplyingToBot =
            (myJid && quotedParticipant === myJid) ||
            (myLidJid && quotedParticipant === myLidJid) ||
            (myPhone && quotedParticipant.includes(myPhone));

          const textLower = text.toLowerCase();
          const rawCleanChat = textLower.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          const defaultSensitives = [
            'ritual de destruicao', 'destruir inimigo', 'magia de destruicao',
            'feitico de destruicao', 'fazer o mal', 'matar com magia', 'amarracao forte', 'amarracao destrutiva',
            'vinganca espiritual', 'separar casal', 'prejudicar alguem', 'fazer alguem se ferrar', 'pacto de destruicao'
          ];
          const customSensitives = (chatCfg.deflectionRules?.sensitiveKeywords || []).map((k: string) =>
            k.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
          );
          const allSensitives = [...new Set([...defaultSensitives, ...customSensitives])];
          const hasSensitiveKeyword = allSensitives.some((kw) => kw && rawCleanChat.includes(kw));

          // Detecta perguntas ou saudações comuns direcionadas ao chat para conversa natural
          const isQuestionOrGreeting =
            text.includes('?') ||
            /\b(algu[eé]m|como\s*(fa[cç]o|funciona|fazer)|onde\s*(posso|acho|encontro)|ajuda|socorro|bom\s*dia|boa\s*tarde|boa\s*noite|ol[aá]|opa|salve|qual|quem)\b/i.test(textLower);

          let shouldRespond = false;
          if (hasSensitiveKeyword) {
            shouldRespond = true;
          } else if (chatCfg.triggerMode === 'all_messages') {
            shouldRespond = true;
          } else if (chatCfg.triggerMode === 'mentions_or_replies') {
            shouldRespond = isBotMentioned || isReplyingToBot;
          } else {
            // Modo inteligente padrão: responde quando citado, respondido ou em perguntas/saudações abertas
            shouldRespond = isBotMentioned || isReplyingToBot || isQuestionOrGreeting;
          }

          if (shouldRespond) {
            const now = Date.now();
            const lastReply = this.lastAiChatReplyTime.get(groupId) || 0;
            // Limite de segurança de no máximo 1 resposta a cada 4 segundos por grupo
            if (now - lastReply > 4000) {
              this.lastAiChatReplyTime.set(groupId, now);
              this.processHumanizedChatReply(
                groupId,
                groupName,
                sender,
                senderPhone,
                text,
                target,
                chatCfg,
                hasSensitiveKeyword,
                m,
                isAdmin
              ).catch((chatErr) => {
                console.warn('[Humanized Chat] Falha ao processar resposta humanizada:', chatErr?.message);
              });
            }
          }
        }
      }
    } catch (err: any) {
      console.error('[WhatsApp] Erro no listener handleMessagesUpsert:', err);
    }
  }

  /**
   * Valida se a mensagem enviada pelo participante qualifica como uma apresentação real.
   * Evita que mensagens vazias, cumprimentos simples ("oi") ou reações concluam a apresentação,
   * mas aceita saudações com nome, idade, cidade, interesse ou formulários de apresentação.
   */
  private isValidPresentationText(rawText: string): boolean {
    if (!rawText) return false;
    const text = rawText.trim();
    if (text.length < 8) return false;

    const lower = text.toLowerCase();

    // Padrões diretos inequívocos de apresentação pessoal
    const strongPatterns = [
      /\b(me\s+chamo|meu\s+nome\s+[eé]|sou\s+(o|a)?\s+[a-zà-ú]+)/i,
      /\b(apresenta[cç][aã]o|apresentando|me\s+apresentar)\b/i,
      /\b(moro\s+em|sou\s+de)\s+[a-zà-ú]+/i,
      /\b\d{1,2}\s*anos\b/i,
      /\b(regras?\s+(lidas?|aceitas?|ciente)|estou\s+ciente)\b/i,
      /\b(vertente|sigo|pratico|estudo|estudante)\b/i,
    ];

    const strongMatches = strongPatterns.filter((pattern) => pattern.test(lower)).length;
    if (strongMatches >= 1 && text.length >= 12) return true;

    const keywords = [
      'nome', 'idade', 'anos', 'cidade', 'estado', 'moro', 'sou de',
      'vertente', 'estudo', 'estudante', 'pratico', 'prática', 'sigo', 'regras',
      'apresenta', 'apresentação', 'apresentacao', 'apresentando',
      'ola', 'olá', 'boa tarde', 'bom dia', 'boa noite', 'prazer',
      'me chamo', 'sou o', 'sou a', 'sou novo', 'sou nova', 'chegando',
      'ciente', 'aceito', 'concordo', 'lido'
    ];

    const matchedCount = keywords.filter((k) => lower.includes(k)).length;
    const lines = text.split('\n').filter((l) => l.trim().length > 0);

    // Válido se:
    // 1) Tem 2 ou mais termos-chave de apresentação
    // 2) Ou possui formulário de 2+ linhas e pelo menos 1 termo-chave
    // 3) Ou possui pelo menos 1 termo-chave com texto explicativo de pelo menos 18 caracteres
    if (matchedCount >= 2) return true;
    if (lines.length >= 2 && text.length >= 14 && matchedCount >= 1) return true;
    if (matchedCount >= 1 && text.length >= 18) return true;

    return false;
  }

  // --- Atendimento Conversacional Humanizado por IA (com Desvio Seguro e Chamada de Admins) ---
  private lastAiChatReplyTime = new Map<string, number>();

  public async processHumanizedChatReply(
    groupId: string,
    groupName: string,
    senderJid: string,
    senderPhone: string,
    incomingText: string,
    target: WhatsAppGroupTarget,
    chatCfg: HumanizedChatConfig,
    hasSensitiveKeyword: boolean,
    rawMsg?: any,
    isAdmin?: boolean
  ): Promise<void> {
    if (!this.sock) return;

    try {
      // 1. Simulação visual de digitação ("digitando...") disparada em background
      if (chatCfg.simulateTypingDelay) {
        this.sock.sendPresenceUpdate('composing', groupId).catch(() => {});
      }

      // 2. Geração rápida da resposta humanizada via IA com detecção de intenção
      const res = await aiAnalyzer.generateHumanizedReply({
        messageText: incomingText,
        senderName: senderPhone ? `+${senderPhone}` : 'Membro',
        senderPhone,
        groupName,
        chatConfig: chatCfg,
        isSensitiveDetected: hasSensitiveKeyword,
        isAdmin,
      });

      // 3. Execução de Ações Operacionais de Grupo solicitadas por Administradores
      if (isAdmin && groupId.endsWith('@g.us')) {
        if (res.actionIntent === 'lock_group') {
          await this.setGroupAnnounce(groupId, true).catch(() => {});
          target.isReadOnly = true;
          storage.addGroupSecurityEvent({
            groupId,
            groupName,
            participantId: senderJid,
            participantPhone: senderPhone,
            action: 'group_closed',
            flag: 'admin_command',
            details: `Grupo trancado via comando em linguagem natural do admin +${senderPhone}.`,
            automatedActionTaken: 'Grupo silenciado para membros',
          });
        } else if (res.actionIntent === 'unlock_group') {
          await this.setGroupAnnounce(groupId, false).catch(() => {});
          target.isReadOnly = false;
          storage.addGroupSecurityEvent({
            groupId,
            groupName,
            participantId: senderJid,
            participantPhone: senderPhone,
            action: 'group_opened',
            flag: 'admin_command',
            details: `Grupo destrancado via comando em linguagem natural do admin +${senderPhone}.`,
            automatedActionTaken: 'Grupo reaberto para mensagens de todos',
          });
        }
      }

      let finalReply = res.replyText;
      let mentions: string[] = [senderJid];

      // Se for grupo, garante citação/marcação do remetente
      if (groupId.endsWith('@g.us') && senderPhone && !finalReply.includes(senderPhone)) {
        finalReply = `@${senderPhone} ${finalReply}`;
      }

      // 3. Se for tema sensível, ritual de destruição ou sinalizado para chamar administradores:
      const shouldTagAdmins = hasSensitiveKeyword || (res as any).shouldTagAdmins || (chatCfg.deflectionRules?.tagAdminsOnDeflection && res.isSensitive);
      if (shouldTagAdmins && groupId.endsWith('@g.us')) {
        let groupAdmins: string[] = [];
        try {
          const meta = await this.sock.groupMetadata(groupId).catch(() => null);
          if (meta && meta.participants) {
            groupAdmins = meta.participants
              .filter((p: any) => p.admin === 'admin' || p.admin === 'superadmin')
              .map((p: any) => p.id || p.jid)
              .filter(Boolean);
          }
        } catch {}

        if (groupAdmins.length === 0) {
          groupAdmins = (target.admins || []).map((a) => a.id).filter(Boolean);
        }

        const customAdmins = (chatCfg.deflectionRules?.customAdminPhones || [])
          .filter(Boolean)
          .map((p) => (p.includes('@') ? p : `${p.replace(/\D/g, '')}@s.whatsapp.net`));

        const targetAdminJids = customAdmins.length > 0 ? customAdmins : groupAdmins;
        if (targetAdminJids.length > 0) {
          const pickedAdmins = targetAdminJids.slice(0, 3);
          for (const adm of pickedAdmins) {
            if (!mentions.includes(adm)) mentions.push(adm);
          }
          const adminMentionsStr = pickedAdmins.map((jid) => `@${jid.split('@')[0]}`).join(' ');
          finalReply += `\n\n📌 Chamando os administradores da moderação para conversar com você: ${adminMentionsStr}`;
        }
      }

      // 4. Envia mensagem citando a mensagem original (quoted) e mencionando os envolvidos
      await this.sock.sendMessage(
        groupId,
        {
          text: finalReply,
          mentions: mentions.length > 0 ? mentions : undefined,
        },
        rawMsg ? { quoted: rawMsg } : undefined
      );

      // Desativa o status de digitando
      if (chatCfg.simulateTypingDelay) {
        this.sock.sendPresenceUpdate('paused', groupId).catch(() => {});
      }

      // 5. Registra o evento de moderação nos logs
      storage.addGroupSecurityEvent({
        groupId,
        groupName,
        participantId: senderJid,
        participantPhone: senderPhone,
        action: 'humanized_chat_reply',
        flag: hasSensitiveKeyword ? 'sensitive_deflection' : 'ai_conversation',
        details: `Mensagem: "${incomingText.slice(0, 100)}" | Resposta: "${finalReply.slice(0, 100)}"`,
        automatedActionTaken: hasSensitiveKeyword
          ? 'Desvio seguro com acolhimento e chamada de admins'
          : 'Resposta conversacional humanizada',
      });

      console.log(`[Humanized Chat] Resposta enviada com sucesso no grupo "${groupName}" para +${senderPhone}`);
    } catch (err: any) {
      console.error('[Humanized Chat] Erro ao processar resposta humanizada:', err?.message || err);
    }
  }

  public async getProfilePictureUrl(phoneOrJid: string): Promise<string | null> {
    if (this.status !== 'connected' || !this.sock) return null;
    try {
      const clean = phoneOrJid.replace(/\D/g, '');
      const jid = phoneOrJid.includes('@') ? phoneOrJid : `${clean}@s.whatsapp.net`;
      const url = await this.sock.profilePictureUrl(jid, 'image');
      return url || null;
    } catch {
      return null;
    }
  }

  public async setGroupAnnounce(groupId: string, announce: boolean): Promise<boolean> {
    if (this.status !== 'connected' || !this.sock) {
      throw new Error('WhatsApp nao esta conectado.');
    }
    if (!groupId.endsWith('@g.us')) {
      return true;
    }
    await this.sock.groupSettingUpdate(groupId, announce ? 'announcement' : 'not_announcement');

    // Atualiza estado do target imediatamente em memoria e cache
    try {
      const targets = storage.getTargets();
      const target = targets.find((t) => t.id === groupId);
      if (target) {
        target.isReadOnly = announce;
        storage.saveTargets(targets);
      }
    } catch (e) {}

    return true;
  }

  public async updateGroupDescription(groupId: string, description: string): Promise<boolean> {
    if (this.status !== 'connected' || !this.sock) {
      throw new Error('WhatsApp nao esta conectado.');
    }
    if (!groupId.endsWith('@g.us')) {
      return true;
    }
    await this.sock.groupUpdateDescription(groupId, description);

    // Atualiza o target imediatamente
    try {
      const targets = storage.getTargets();
      const target = targets.find((t) => t.id === groupId);
      if (target) {
        target.description = description;
        storage.saveTargets(targets);
      }
    } catch (e) {}

    return true;
  }

  public async getGroupInviteCode(groupId: string): Promise<string> {
    if (this.status !== 'connected' || !this.sock) {
      throw new Error('WhatsApp nao esta conectado.');
    }
    if (!groupId.endsWith('@g.us')) {
      return 'SIMULATED_INVITE_' + Date.now();
    }
    return await this.sock.groupInviteCode(groupId);
  }

  public async getGroupMetadata(groupId: string): Promise<any> {
    if (this.status !== 'connected' || !this.sock) {
      throw new Error('WhatsApp nao esta conectado.');
    }
    if (!groupId.endsWith('@g.us')) {
      return null;
    }
    return await this.sock.groupMetadata(groupId);
  }

  public async removeParticipant(groupId: string, participantJid: string): Promise<boolean> {
    if (this.status !== 'connected' || !this.sock) {
      throw new Error('WhatsApp nao esta conectado.');
    }
    if (!groupId.endsWith('@g.us')) {
      return true;
    }
    await this.sock.groupParticipantsUpdate(groupId, [participantJid], 'remove');
    return true;
  }

  public async revokeInviteLink(groupId: string): Promise<string> {
    if (this.status !== 'connected' || !this.sock) {
      throw new Error('WhatsApp nao esta conectado.');
    }
    if (!groupId.endsWith('@g.us')) {
      return 'REVOKED_SIM_' + Date.now();
    }
    const newCode = await this.sock.groupRevokeInvite(groupId);
    
    // Atualiza o target em memoria e disco com o novo link
    try {
      const targets = storage.getTargets();
      const target = targets.find((t) => t.id === groupId);
      if (target) {
        target.manualLink = `https://chat.whatsapp.com/${newCode}`;
        storage.saveTargets(targets);
      }
    } catch (e) {}

    return newCode;
  }

  // --- Sistema de Horario de Funcionamento Noturno (Night Mode Programado) ---
  private nightModeInterval: NodeJS.Timeout | null = null;
  private lastNightModeActionDate: string = '';

  public startNightModeScheduler(): void {
    if (this.nightModeInterval) clearInterval(this.nightModeInterval);
    this.nightModeInterval = setInterval(() => {
      this.checkNightModeSchedule().catch((err) => {
        console.error('[NightMode] Erro ao checar agendamento noturno:', err);
      });
    }, 30000);
    console.log('[NightMode] Scheduler de horario de funcionamento inicializado.');
  }

  public stopNightModeScheduler(): void {
    if (this.nightModeInterval) {
      clearInterval(this.nightModeInterval);
      this.nightModeInterval = null;
    }
  }

  public async checkNightModeSchedule(): Promise<void> {
    if (this.status !== 'connected' || !this.sock) return;
    const secConfig = storage.getGroupSecurityConfig();
    if (!secConfig.enabled || !secConfig.nightMode?.enabled) return;

    const now = new Date();
    // Obtém hora e minuto no fuso horário do Brasil (America/Sao_Paulo) de forma determinística
    let currentHour = now.getHours();
    let currentMinute = now.getMinutes();
    try {
      const parts = new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        hour: 'numeric',
        minute: 'numeric',
        hour12: false,
      }).formatToParts(now);
      const h = parts.find((p) => p.type === 'hour')?.value;
      const m = parts.find((p) => p.type === 'minute')?.value;
      if (h !== undefined && m !== undefined) {
        currentHour = parseInt(h, 10);
        currentMinute = parseInt(m, 10);
      }
    } catch {}

    const closeHour = secConfig.nightMode.closeHour ?? 22;
    const closeMinute = secConfig.nightMode.closeMinute ?? 0;
    const openHour = secConfig.nightMode.openHour ?? 7;
    const openMinute = secConfig.nightMode.openMinute ?? 0;

    const nowTotalMinutes = currentHour * 60 + currentMinute;
    const closeTotalMinutes = closeHour * 60 + closeMinute;
    const openTotalMinutes = openHour * 60 + openMinute;

    let shouldBeClosed = false;
    if (closeTotalMinutes > openTotalMinutes) {
      // Exemplo padrão: fecha às 22:00 e abre às 07:00 da manhã seguinte
      shouldBeClosed = nowTotalMinutes >= closeTotalMinutes || nowTotalMinutes < openTotalMinutes;
    } else if (closeTotalMinutes < openTotalMinutes) {
      // Exemplo inverso: fecha às 12:00 e abre às 14:00
      shouldBeClosed = nowTotalMinutes >= closeTotalMinutes && nowTotalMinutes < openTotalMinutes;
    }

    const targets = storage.getTargets();
    const managedIds = Array.isArray(secConfig.nightMode.managedGroupIds) && secConfig.nightMode.managedGroupIds.length > 0
      ? secConfig.nightMode.managedGroupIds
      : (Array.isArray(secConfig.activeGroupIds) && secConfig.activeGroupIds.length > 0
          ? secConfig.activeGroupIds
          : targets.filter(t => t.iAmAdmin || t.isOwner).map(t => t.id));

    let targetsChanged = false;

    for (const groupId of managedIds) {
      if (!storage.isGroupBotActive(groupId)) continue;
      // Checa se este grupo desabilitou individualmente o modo noturno
      if (secConfig.perGroupConfig?.[groupId]?.nightModeEnabled === false) continue;

      const target = targets.find((t) => t.id === groupId);
      if (!target || (!target.iAmAdmin && !target.isOwner)) continue;

      const groupName = target.name || 'Grupo';

      if (shouldBeClosed && !target.isReadOnly) {
        try {
          console.log(`[NightMode] Janela noturna ativa. Fechando grupo "${groupName}" (${closeHour}:${String(closeMinute).padStart(2, '0')})...`);
          await this.setGroupAnnounce(groupId, true);
          target.isReadOnly = true;
          targetsChanged = true;

          if (secConfig.nightMode.sendAnnouncements !== false) {
            const msg = (secConfig.nightMode.closeMessage || 'Aviso aos membros: O grupo {grupo} está temporariamente fechado para mensagens. Desejamos uma excelente noite e descanso a todos! Amanhã retornaremos com nossas atividades normalmente.')
              .replace(/\{grupo\}/g, groupName);
            await this.sock.sendMessage(groupId, { text: msg }).catch(() => {});
          }

          storage.addGroupSecurityEvent({
            groupId,
            groupName,
            participantId: 'sistema_agendamento',
            participantPhone: 'sistema',
            action: 'group_closed',
            flag: 'normal',
            details: `Horário noturno em vigor (${closeHour}:${String(closeMinute).padStart(2, '0')} até ${openHour}:${String(openMinute).padStart(2, '0')}). Grupo silenciado automaticamente.`,
            automatedActionTaken: 'Grupo silenciado por horário programado',
          });
        } catch (err: any) {
          console.error(`[NightMode] Falha ao fechar grupo ${groupName}:`, err.message);
        }
      } else if (!shouldBeClosed && target.isReadOnly) {
        try {
          console.log(`[NightMode] Horário de funcionamento regular ativo. Abrindo grupo "${groupName}" (${openHour}:${String(openMinute).padStart(2, '0')})...`);
          await this.setGroupAnnounce(groupId, false);
          target.isReadOnly = false;
          targetsChanged = true;

          if (secConfig.nightMode.sendAnnouncements !== false) {
            const msg = (secConfig.nightMode.openMessage || 'Bom dia a todos! O grupo {grupo} está aberto. O envio de mensagens está liberado para conversas e interações. Respeitem as regras e tenham um excelente dia!')
              .replace(/\{grupo\}/g, groupName);
            await this.sock.sendMessage(groupId, { text: msg }).catch(() => {});
          }

          storage.addGroupSecurityEvent({
            groupId,
            groupName,
            participantId: 'sistema_agendamento',
            participantPhone: 'sistema',
            action: 'group_opened',
            flag: 'normal',
            details: `Horário matutino atingido (${openHour}:${String(openMinute).padStart(2, '0')}). Grupo aberto automaticamente.`,
            automatedActionTaken: 'Grupo reaberto por horário programado',
          });
        } catch (err: any) {
          console.error(`[NightMode] Falha ao abrir grupo ${groupName}:`, err.message);
        }
      }
    }

    if (targetsChanged) {
      storage.saveTargets(targets);
    }
  }

  // --- Sistema de Redefinicao Periodica Automatica de Links de Convite ---
  private autoRevokeInterval: NodeJS.Timeout | null = null;

  public startAutoRevokeInviteScheduler(): void {
    if (this.autoRevokeInterval) clearInterval(this.autoRevokeInterval);
    this.autoRevokeInterval = setInterval(() => {
      this.checkAutoRevokeSchedule().catch((err) => {
        console.error('[AutoRevoke] Erro ao checar agendamento de redefinicao de links:', err);
      });
    }, 10 * 60 * 1000); // Executa a cada 10 minutos
    console.log('[AutoRevoke] Scheduler de redefinicao automatica de links inicializado.');

    // Executa uma verificacao inicial apos 15 segundos
    setTimeout(() => {
      this.checkAutoRevokeSchedule().catch(() => {});
    }, 15000);
  }

  public stopAutoRevokeInviteScheduler(): void {
    if (this.autoRevokeInterval) {
      clearInterval(this.autoRevokeInterval);
      this.autoRevokeInterval = null;
    }
  }

  public async checkAutoRevokeSchedule(): Promise<void> {
    if (this.status !== 'connected' || !this.sock) return;
    const secConfig = storage.getGroupSecurityConfig();
    if (!secConfig.enabled || !secConfig.autoRevokeInvite?.enabled) return;

    const autoRevoke = secConfig.autoRevokeInvite;
    const intervalVal = Math.max(1, autoRevoke.intervalValue || 7);
    const intervalType = autoRevoke.intervalType || 'days';

    let intervalMs = intervalVal * 24 * 60 * 60 * 1000;
    if (intervalType === 'weeks') {
      intervalMs = intervalVal * 7 * 24 * 60 * 60 * 1000;
    } else if (intervalType === 'months') {
      intervalMs = intervalVal * 30 * 24 * 60 * 60 * 1000;
    }

    const now = Date.now();
    const lastRevokedAt = { ...(autoRevoke.lastRevokedAt || {}) };
    const targets = storage.getTargets();

    let targetGroupIds: string[] = [];
    if (autoRevoke.targetGroupMode === 'selected' && Array.isArray(autoRevoke.selectedGroupIds) && autoRevoke.selectedGroupIds.length > 0) {
      targetGroupIds = autoRevoke.selectedGroupIds;
    } else if (Array.isArray(secConfig.activeGroupIds) && secConfig.activeGroupIds.length > 0) {
      targetGroupIds = secConfig.activeGroupIds;
    } else {
      targetGroupIds = targets.filter(t => t.iAmAdmin || t.isOwner).map(t => t.id);
    }

    let configUpdated = false;

    for (const groupId of targetGroupIds) {
      if (!storage.isGroupBotActive(groupId)) continue;
      const target = targets.find(t => t.id === groupId);
      if (!target || (!target.iAmAdmin && !target.isOwner)) continue;

      const groupName = target.name || 'Grupo';
      const lastIso = lastRevokedAt[groupId];
      const lastTime = lastIso ? new Date(lastIso).getTime() : 0;

      // Inicializa na primeira execucao para evitar revogar todos de uma vez
      if (!lastIso) {
        lastRevokedAt[groupId] = new Date().toISOString();
        configUpdated = true;
        continue;
      }

      if (now - lastTime >= intervalMs) {
        try {
          console.log(`[AutoRevoke] Redefinindo link de convite do grupo "${groupName}" (intervalo: ${intervalVal} ${intervalType})...`);
          const newCode = await this.revokeInviteLink(groupId);
          lastRevokedAt[groupId] = new Date().toISOString();
          configUpdated = true;

          storage.addGroupSecurityEvent({
            groupId,
            groupName,
            participantId: 'sistema_agendamento',
            participantPhone: 'sistema',
            action: 'link_revoked',
            flag: 'normal',
            details: `Link de convite redefinido automaticamente pelo ciclo programado (${intervalVal} ${intervalType}).`,
            automatedActionTaken: `Novo link gerado com sucesso: https://chat.whatsapp.com/${newCode}`,
          });

          storage.addNotification(
            'verification',
            `Link Redefinido: ${groupName}`,
            `O link oficial do grupo "${groupName}" foi renovado automaticamente conforme a frequencia definida.`,
            { groupId, newCode, action: 'auto_link_revocation' }
          );
        } catch (err: any) {
          console.error(`[AutoRevoke] Erro ao redefinir link do grupo "${groupName}":`, err.message);
        }
      }
    }

    if (configUpdated) {
      secConfig.autoRevokeInvite.lastRevokedAt = lastRevokedAt;
      storage.saveGroupSecurityConfig(secConfig);
    }
  }

  // --- Sistema de Aprovacao e Moderacao de Pedidos de Entrada (Join Requests) ---
  private joinRequestsInterval: NodeJS.Timeout | null = null;
  private isProcessingJoinRequests: boolean = false;

  public startJoinRequestsScheduler(): void {
    if (this.joinRequestsInterval) clearInterval(this.joinRequestsInterval);
    this.joinRequestsInterval = setInterval(() => {
      this.processAllPendingJoinRequests().catch((err) => {
        console.warn('[Defesa de Grupos] Erro no ciclo de pedidos de entrada pendentes:', err?.message || err);
      });
    }, 15000);
    console.log('[Defesa de Grupos] Scheduler de pedidos de entrada (Join Requests) inicializado.');

    setTimeout(() => {
      this.processAllPendingJoinRequests().catch(() => {});
    }, 5000);
  }

  public stopJoinRequestsScheduler(): void {
    if (this.joinRequestsInterval) {
      clearInterval(this.joinRequestsInterval);
      this.joinRequestsInterval = null;
    }
  }

  // --- Sistema de Apresentação Obrigatória (Prazo 24h & Auto-Kick) ---
  public startPresentationScheduler(): void {
    if (this.presentationInterval) clearInterval(this.presentationInterval);
    this.presentationInterval = setInterval(() => {
      this.checkPendingPresentationsTimeout().catch((err) => {
        console.warn('[Apresentação] Erro no ciclo de verificação de prazo de apresentações:', err?.message || err);
      });
    }, 30000); // Roda a cada 30 segundos
    console.log('[Apresentação] Scheduler de prazo de apresentações obrigatórias (24h) inicializado.');

    setTimeout(() => {
      this.checkPendingPresentationsTimeout().catch(() => {});
    }, 8000);
  }

  public stopPresentationScheduler(): void {
    if (this.presentationInterval) {
      clearInterval(this.presentationInterval);
      this.presentationInterval = null;
    }
  }

  public async checkPendingPresentationsTimeout(): Promise<void> {
    if (this.status !== 'connected' || !this.sock || this.isProcessingPresentations) return;
    this.isProcessingPresentations = true;

    try {
      const secConfig = storage.getGroupSecurityConfig();
      if (!secConfig.enabled || !secConfig.presentation?.enabled) {
        return;
      }

      const targets = storage.getTargets();

      // 1. Envio de aviso preventivo no número privado (PV) 1 hora antes de vencer o prazo
      try {
        const needingPvWarning = storage.getPresentationsNeedingPvWarning();
        for (const item of needingPvWarning) {
          const target = targets.find((t) => t.id === item.groupId);
          if (!target || !storage.isGroupBotActive(item.groupId)) continue;

          const groupName = target.name || item.groupName || 'Comunidade';
          const defaultPvMsg = `⚠️ *AVISO DE APRESENTAÇÃO - ${groupName}*\n\nOlá @{membro}! Identificamos que você ingressou recentemente no grupo *{grupo}*, mas ainda não realizou sua apresentação obrigatória.\n\n⏳ *Falta menos de 1 hora para o encerramento do seu prazo!*\nCaso não faça sua breve apresentação no grupo dentro dos próximos minutos, nosso sistema efetuará sua remoção automática para preservar a ordem e segurança da comunidade.\n\n👉 Por favor, envie sua apresentação no grupo *{grupo}* para continuar participando!`;
          const pvTemplate = secConfig.presentation.pvWarningTemplate || defaultPvMsg;
          const pvMsg = pvTemplate
            .replace(/@{?membro}?/g, `@${item.phone}`)
            .replace(/{nome}/g, `@${item.phone}`)
            .replace(/{telefone}/g, `+${item.phone}`)
            .replace(/{grupo}/g, groupName);

          const pvJid = `${item.phone}@s.whatsapp.net`;
          try {
            await this.sock.sendMessage(pvJid, { text: pvMsg });
            storage.markPvWarningSent(item.id);
            console.log(`[Apresentação] Aviso de 1h restante enviado no PV para +${item.phone} (grupo: "${groupName}").`);

            storage.addGroupSecurityEvent({
              groupId: item.groupId,
              groupName,
              participantId: item.participantJid,
              participantPhone: item.phone,
              action: 'presentation_pv_warning',
              flag: 'normal',
              details: `Aviso privado (PV) enviado ao membro +${item.phone} notificando que resta menos de 1h para a apresentação.`,
              automatedActionTaken: 'Aviso 1h enviado no WhatsApp privado (PV)',
            });
          } catch (pvErr: any) {
            console.warn(`[Apresentação] Falha ao enviar aviso no PV para +${item.phone}:`, pvErr?.message || pvErr);
          }
          await new Promise((r) => setTimeout(r, 1200));
        }
      } catch (warnErr: any) {
        console.warn('[Apresentação] Erro ao enviar avisos preventivos no PV:', warnErr?.message || warnErr);
      }

      if (!secConfig.presentation?.autoKickOnTimeout) {
        return;
      }

      const expiredList = storage.getExpiredPendingPresentations();
      if (!Array.isArray(expiredList) || expiredList.length === 0) return;

      for (const item of expiredList) {
        const target = targets.find((t) => t.id === item.groupId);
        if (!target || !storage.isGroupBotActive(item.groupId)) {
          // Se o bot não for admin ou estiver inativo neste grupo, pula
          continue;
        }

        const groupName = target.name || item.groupName || 'Comunidade';
        const deadlineHours = item.deadlineHours || secConfig.presentation.deadlineHours || 24;

        // Verifica se este grupo específico desabilitou a expulsão automática por falta de apresentação
        const groupSpecific = secConfig.perGroupConfig?.[item.groupId];
        if (groupSpecific?.autoKickNoPresentation === false) {
          console.log(`[Apresentação] Prazo expirou para +${item.phone} em "${groupName}", mas expulsão está desativada para este grupo.`);
          storage.markMemberPresented(item.groupId, item.phone); // Marca como concluído para não reprocessar
          continue;
        }

        console.log(`[Apresentação] Prazo de ${deadlineHours}h expirou para +${item.phone} no grupo "${groupName}". Executando remoção automática...`);

        // 2. Mensagem de aviso de expiração antes da expulsão se configurado
        if (secConfig.presentation.notifyOnTimeout !== false && secConfig.presentation.timeoutKickMessage) {
          const kickMsg = secConfig.presentation.timeoutKickMessage
            .replace(/@{?membro}?/g, `@${item.phone}`)
            .replace(/{nome}/g, `@${item.phone}`)
            .replace(/{telefone}/g, `+${item.phone}`)
            .replace(/{grupo}/g, groupName)
            .replace(/{prazo}/g, String(deadlineHours));

          try {
            await this.sock.sendMessage(item.groupId, {
              text: kickMsg,
              mentions: [item.participantJid],
            });
            await new Promise((r) => setTimeout(r, 1200));
          } catch (e: any) {
            console.warn('[Apresentação] Falha ao enviar aviso de expiração:', e?.message || e);
          }
        }

        // 3. Executa a remoção do participante
        try {
          await this.sock.groupParticipantsUpdate(item.groupId, [item.participantJid], 'remove');
          console.log(`[Apresentação] Membro +${item.phone} removido com sucesso de "${groupName}".`);

          storage.markMemberRemoved(item.id);

          storage.addGroupSecurityEvent({
            groupId: item.groupId,
            groupName,
            participantId: item.participantJid,
            participantPhone: item.phone,
            action: 'presentation_kick',
            flag: 'presentation_timeout',
            details: `Membro não realizou apresentação obrigatória no prazo limite de ${deadlineHours}h e foi expulso automaticamente.`,
            automatedActionTaken: `Removido do grupo por falta de apresentação (${deadlineHours}h)`,
          });

          storage.addNotification(
            'verification',
            `Auto-Kick por Apresentação: ${groupName}`,
            `Membro +${item.phone} foi expulso do grupo "${groupName}" por não realizar a apresentação obrigatória em ${deadlineHours}h.`,
            { groupId: item.groupId, phone: item.phone, action: 'presentation_timeout_kick' }
          );
        } catch (kickErr: any) {
          console.error(`[Apresentação] Falha ao expulsar membro +${item.phone} de "${groupName}":`, kickErr?.message || kickErr);
          // Marca como removido se participante não existe ou não autorizado para evitar retentativa em loop
          const errMsg = String(kickErr?.message || '');
          if (errMsg.includes('not-authorized') || errMsg.includes('404') || errMsg.includes('400') || errMsg.includes('item-not-found')) {
            storage.markMemberRemoved(item.id);
          }
        }

        await new Promise((r) => setTimeout(r, 1000));
      }
    } catch (err: any) {
      console.warn('[Apresentação] Erro ao processar expirações de apresentação:', err?.message || err);
    } finally {
      this.isProcessingPresentations = false;
    }
  }

  /**
   * Executa uma varredura ativa de Lista Negra em todos os grupos onde o bot é admin,
   * removendo imediatamente qualquer usuário bloqueado.
   */
  public async enforceBlacklistNow(specificPatternOrPhone?: string): Promise<{ kicked: number; checked: number }> {
    if (this.status !== 'connected' || !this.sock) {
      return { kicked: 0, checked: 0 };
    }

    const secConfig = storage.getGroupSecurityConfig();
    const targets = storage.getTargets();
    const adminGroups = targets.filter((t) => (t.iAmAdmin || t.isOwner) && storage.isGroupBotActive(t.id));

    let totalChecked = 0;
    let totalKicked = 0;

    const blockedList = (secConfig.blacklist?.blockedNumbers || []).map((b) => b.replace(/\D/g, ''));
    const singlePattern = specificPatternOrPhone ? specificPatternOrPhone.replace(/\D/g, '') : null;

    for (const group of adminGroups) {
      try {
        let meta: any = null;
        try {
          meta = await this.sock.groupMetadata(group.id);
        } catch {
          continue;
        }

        const participants = meta?.participants || [];
        for (const p of participants) {
          totalChecked++;
          const pJid = p.id || '';
          const pPhone = pJid.split('@')[0].replace(/\D/g, '');
          if (!pPhone || p.admin) continue; // Não remove administradores

          let isMatch = false;
          let matchReason = '';

          if (singlePattern) {
            if (pPhone === singlePattern || pPhone.startsWith(singlePattern) || (singlePattern.length >= 8 && pPhone.endsWith(singlePattern))) {
              isMatch = true;
              matchReason = 'Entrada recém-adicionada à Lista Negra';
            }
          } else {
            const manualMatch = blockedList.some((b) => b && (pPhone === b || pPhone.startsWith(b) || (b.length >= 8 && pPhone.endsWith(b))));
            if (manualMatch) {
              isMatch = true;
              matchReason = 'Lista Negra Manual';
            } else if (secConfig.blacklist?.enableThreatIntelFeeds !== false) {
              const intel = BlacklistManager.checkPhone(pPhone);
              if (intel.isBlocked) {
                isMatch = true;
                matchReason = intel.reason || 'Base Global de Ameaças';
              }
            }
          }

          if (isMatch) {
            try {
              console.log(`[Blacklist Enforcement] Expulsando membro bloqueado +${pPhone} do grupo "${group.name}" (${matchReason})...`);
              await this.sock.groupParticipantsUpdate(group.id, [pJid], 'remove');
              totalKicked++;

              storage.addGroupSecurityEvent({
                groupId: group.id,
                groupName: group.name,
                participantId: pJid,
                participantPhone: pPhone,
                action: 'remove',
                flag: 'blacklist',
                details: `Membro detectado em varredura ativa de Lista Negra: ${matchReason}.`,
                automatedActionTaken: 'Expulso imediatamente do grupo pela Lista Negra',
              });

              await new Promise((r) => setTimeout(r, 1000));
            } catch (err: any) {
              console.warn(`[Blacklist Enforcement] Falha ao expulsar +${pPhone} de "${group.name}":`, err?.message || err);
            }
          }
        }
      } catch (grpErr: any) {
        console.warn(`[Blacklist Enforcement] Erro ao varrer grupo "${group.name}":`, grpErr?.message || grpErr);
      }
    }

    return { kicked: totalKicked, checked: totalChecked };
  }

  public async approveJoinRequest(groupId: string, participantJid: string): Promise<boolean> {
    if (this.status !== 'connected' || !this.sock) {
      throw new Error('WhatsApp nao esta conectado.');
    }
    await this.sock.groupRequestParticipantsUpdate(groupId, [participantJid], 'approve');
    const resolved = await this.resolveParticipantPhone(participantJid, participantJid, groupId);
    const phone = resolved.phone;
    const targets = storage.getTargets();
    const target = targets.find((t) => t.id === groupId);
    const groupName = target?.name || 'Grupo WhatsApp';

    storage.addGroupSecurityEvent({
      groupId,
      groupName,
      participantId: participantJid,
      participantPhone: phone,
      action: 'join',
      flag: 'normal',
      details: 'Solicitacao de entrada aprovada manualmente pelo administrador.',
      automatedActionTaken: 'Entrada aprovada (manual)',
    });
    return true;
  }

  public async rejectJoinRequest(groupId: string, participantJid: string): Promise<boolean> {
    if (this.status !== 'connected' || !this.sock) {
      throw new Error('WhatsApp nao esta conectado.');
    }
    await this.sock.groupRequestParticipantsUpdate(groupId, [participantJid], 'reject');
    const resolved = await this.resolveParticipantPhone(participantJid, participantJid, groupId);
    const phone = resolved.phone;
    const targets = storage.getTargets();
    const target = targets.find((t) => t.id === groupId);
    const groupName = target?.name || 'Grupo WhatsApp';

    storage.addGroupSecurityEvent({
      groupId,
      groupName,
      participantId: participantJid,
      participantPhone: phone,
      action: 'remove',
      flag: 'blacklist',
      details: 'Solicitacao de entrada recusada manualmente pelo administrador.',
      automatedActionTaken: 'Solicitacao recusada (manual)',
    });
    return true;
  }

  public async processSingleJoinRequest(
    groupId: string,
    participantJid: string,
    source: 'realtime_event' | 'scheduler' | 'manual',
    itemObj?: any
  ): Promise<{ action: 'approved' | 'rejected' | 'ignored'; reason?: string; phone: string }> {
    if (this.status !== 'connected' || !this.sock) {
      return { action: 'ignored', reason: 'WhatsApp desconectado', phone: '' };
    }

    const secConfig = storage.getGroupSecurityConfig();
    const targets = storage.getTargets();
    const target = targets.find((t) => t.id === groupId);
    const groupName = target?.name || 'Grupo WhatsApp';

    if (!target || !storage.isGroupBotActive(groupId)) {
      return { action: 'ignored', reason: 'Bot inativo para este grupo', phone: '' };
    }

    const resolved = await this.resolveParticipantPhone(participantJid, itemObj || participantJid, groupId);
    const phone = resolved.phone;
    if (!phone) {
      return { action: 'ignored', reason: 'Nao foi possivel extrair o telefone', phone: '' };
    }

    console.log(`[Defesa de Grupos] Analisando solicitacao de entrada: +${phone} no grupo "${groupName}" (Origem: ${source})`);

    // 1. Verificacao de Blacklist e Threat Intel
    const isManualBlocked = (secConfig.blacklist.blockedNumbers || []).some(
      (b) => phone === b || phone.startsWith(b) || (b && phone.includes(b))
    );
    const intelCheck = secConfig.blacklist.enableThreatIntelFeeds !== false
      ? BlacklistManager.checkPhone(phone)
      : { isBlocked: false };

    if (isManualBlocked || intelCheck.isBlocked) {
      const threatReason = intelCheck.reason || 'Numero em Lista Negra';
      console.warn(`[Defesa de Grupos] RECUSANDO entrada de +${phone} no grupo "${groupName}": ${threatReason}`);

      try {
        await this.sock.groupRequestParticipantsUpdate(groupId, [participantJid], 'reject');
      } catch (err: any) {
        console.error('[Defesa de Grupos] Erro ao rejeitar participante:', err?.message);
      }

      storage.addGroupSecurityEvent({
        groupId,
        groupName,
        participantId: participantJid,
        participantPhone: phone,
        action: 'remove',
        flag: 'blacklist',
        details: `Solicitacao de entrada recusada automaticamente: ${threatReason}`,
        automatedActionTaken: 'Solicitacao recusada automaticamente',
      });

      storage.addNotification(
        'error',
        'Solicitacao Recusada (Blacklist)',
        `O numero +${phone} tentou entrar no grupo "${groupName}" e foi bloqueado por constar na Lista Negra.`
      );

      return { action: 'rejected', reason: threatReason, phone };
    }

    // 2. Verificacao de DDI Internacional
    if (secConfig.antiInternational.enabled) {
      // REGRA DE PROTECAO DE PRIVACIDADE DO WHATSAPP (LID):
      // Se for um identificador privado LID do WhatsApp (@lid) e o numero real nao foi exposto (@s.whatsapp.net),
      // NUNCA rejeite por DDI internacional! Os dígitos de um LID (ex: 262392755830858) são identificadores
      // internos pseudo-aleatórios e NÃO representam código de país DDI!
      const isUnresolvedLid = resolved.isLid && !resolved.realJid.endsWith('@s.whatsapp.net');

      if (!isUnresolvedLid) {
        const allowedCodes = secConfig.antiInternational.allowedCountryCodes || ['55'];
        const isAllowed = allowedCodes.some((code) => phone.startsWith(code));
        const isWhitelisted = (secConfig.antiInternational.whitelistedNumbers || []).includes(phone);

        if (!isAllowed && !isWhitelisted) {
          console.warn(`[Defesa de Grupos] RECUSANDO entrada de +${phone} no grupo "${groupName}": DDI Internacional nao permitido (+${phone})`);

          try {
            await this.sock.groupRequestParticipantsUpdate(groupId, [participantJid], 'reject');
          } catch (err: any) {
            console.error('[Defesa de Grupos] Erro ao rejeitar DDI internacional:', err?.message);
          }

          storage.addGroupSecurityEvent({
            groupId,
            groupName,
            participantId: participantJid,
            participantPhone: phone,
            action: 'remove',
            flag: 'international',
            details: `Solicitacao de entrada recusada: DDI internacional nao autorizado (+${phone})`,
            automatedActionTaken: 'Solicitacao recusada automaticamente',
          });

          return { action: 'rejected', reason: 'DDI Internacional nao autorizado', phone };
        }
      } else {
        console.log(`[Defesa de Grupos] Participante com LID protegido do WhatsApp (${participantJid}). DDI preservado.`);
      }
    }

    // 3. Verificacao de Anti-Raid / Invasao em massa
    if (secConfig.botDefense.enabled && secConfig.botDefense.antiRaid) {
      const now = Date.now();
      const windowMs = (secConfig.botDefense.maxJoinsWindowSeconds || 20) * 1000;
      const threshold = secConfig.botDefense.maxJoinsThreshold || 4;

      const timestamps = (this.recentGroupJoins.get(groupId) || []).filter((t) => now - t <= windowMs);
      timestamps.push(now);
      this.recentGroupJoins.set(groupId, timestamps);

      if (timestamps.length >= threshold) {
        console.warn(`[Defesa de Grupos] RECUSANDO entrada de +${phone} no grupo "${groupName}": Suspeita de Raid/Ataque de Bots`);

        try {
          await this.sock.groupRequestParticipantsUpdate(groupId, [participantJid], 'reject');
        } catch (err: any) {
          console.error('[Defesa de Grupos] Erro ao rejeitar raid:', err?.message);
        }

        storage.addGroupSecurityEvent({
          groupId,
          groupName,
          participantId: participantJid,
          participantPhone: phone,
          action: 'warn',
          flag: 'bot_detected',
          details: `Solicitacao de entrada recusada: ataque em lote (raid) detectado`,
          automatedActionTaken: 'Solicitacao recusada automaticamente',
        });

        return { action: 'rejected', reason: 'Suspeita de ataque/raid', phone };
      }
    }

    // 4. Decisao de Aprovacao
    const joinAction = secConfig.joinRequests?.action || 'approve_if_clean';
    if (joinAction === 'reject_all') {
      try {
        await this.sock.groupRequestParticipantsUpdate(groupId, [participantJid], 'reject');
      } catch {}
      return { action: 'rejected', reason: 'Politica de rejeicao total ativa', phone };
    }

    console.log(`[Defesa de Grupos] APROVANDO entrada de +${phone} no grupo "${groupName}" (Aprovado por IA de Seguranca)`);

    try {
      await this.sock.groupRequestParticipantsUpdate(groupId, [participantJid], 'approve');
    } catch (err: any) {
      console.error('[Defesa de Grupos] Erro ao aprovar participante:', err?.message);
      return { action: 'ignored', reason: err?.message, phone };
    }

    storage.addGroupSecurityEvent({
      groupId,
      groupName,
      participantId: participantJid,
      participantPhone: phone,
      action: 'join',
      flag: 'normal',
      details: `Solicitacao de entrada analisada e aprovada com sucesso pelo bot`,
      automatedActionTaken: 'Entrada aprovada com sucesso',
    });

    // Nota: O envio da mensagem de boas-vindas / apresentacao e processado
    // de forma centralizada pelo evento 'group-participants.update' (action === 'add')
    // para evitar mensagens duplicadas.
    return { action: 'approved', phone };
  }

  public async processAllPendingJoinRequests(): Promise<{ totalChecked: number; approved: number; rejected: number }> {
    if (this.status !== 'connected' || !this.sock || this.isProcessingJoinRequests) {
      return { totalChecked: 0, approved: 0, rejected: 0 };
    }

    this.isProcessingJoinRequests = true;
    let totalChecked = 0;
    let approved = 0;
    let rejected = 0;

    try {
      const targets = storage.getTargets();
      const adminGroups = targets.filter((t) => (t.iAmAdmin || t.isOwner) && storage.isGroupBotActive(t.id));

      for (const group of adminGroups) {
        try {
          const pending = await this.sock.groupRequestParticipantsList(group.id);
          if (Array.isArray(pending) && pending.length > 0) {
            console.log(`[Defesa de Grupos] ${pending.length} pedido(s) de entrada pendente(s) no grupo "${group.name}".`);

            for (const item of pending) {
              totalChecked++;
              const participantJid = item.jid || item.id || (typeof item === 'string' ? item : '');
              if (!participantJid) continue;

              const res = await this.processSingleJoinRequest(group.id, participantJid, 'scheduler', item);
              if (res.action === 'approved') approved++;
              else if (res.action === 'rejected') rejected++;

              await new Promise((r) => setTimeout(r, 600));
            }
          }
        } catch (grpErr: any) {
          // Grupos sem modo de aprovacao lancam erro comum, apenas ignorado
        }
      }
    } catch (e: any) {
      console.warn('[Defesa de Grupos] Aviso ao processar pedidos de entrada:', e?.message || e);
    } finally {
      this.isProcessingJoinRequests = false;
    }

    return { totalChecked, approved, rejected };
  }

  public async getPendingJoinRequestsList(): Promise<any[]> {
    if (this.status !== 'connected' || !this.sock) {
      return [];
    }

    const targets = storage.getTargets();
    const adminGroups = targets.filter((t) => (t.iAmAdmin || t.isOwner) && storage.isGroupBotActive(t.id));
    const secConfig = storage.getGroupSecurityConfig();
    const results: any[] = [];

    for (const group of adminGroups) {
      try {
        const pending = await this.sock.groupRequestParticipantsList(group.id);
        if (Array.isArray(pending) && pending.length > 0) {
          for (const item of pending) {
            const participantJid = item.jid || item.id || (typeof item === 'string' ? item : '');
            if (!participantJid) continue;

            const resolved = await this.resolveParticipantPhone(participantJid, item, group.id);
            const phone = resolved.phone;

            const isManualBlocked = (secConfig.blacklist.blockedNumbers || []).some(
              (b) => phone === b || phone.startsWith(b) || (b && phone.includes(b))
            );
            const intelCheck = secConfig.blacklist.enableThreatIntelFeeds !== false
              ? BlacklistManager.checkPhone(phone)
              : { isBlocked: false };

            const isBlacklisted = isManualBlocked || intelCheck.isBlocked;
            const isUnresolvedLid = resolved.isLid && !resolved.realJid.endsWith('@s.whatsapp.net');
            const allowedCodes = secConfig.antiInternational.allowedCountryCodes || ['55'];
            const isInternational = !isUnresolvedLid && !allowedCodes.some((code) => phone.startsWith(code));

            results.push({
              groupId: group.id,
              groupName: group.name,
              participantJid,
              phone,
              requestMethod: item.request_method || 'invite_link',
              requestTime: item.request_time ? new Date(parseInt(item.request_time, 10) * 1000).toISOString() : new Date().toISOString(),
              isSafe: !isBlacklisted && !isInternational,
              threatReason: intelCheck.reason || (isManualBlocked ? 'Lista Negra Manual' : (isInternational ? 'DDI Estrangeiro' : null)),
              isBlacklisted,
              isInternational,
            });
          }
        }
      } catch (e) {
        // Ignora grupos sem modo de aprovacao
      }
    }

    return results;
  }
}

export const whatsapp = new WhatsAppService();
