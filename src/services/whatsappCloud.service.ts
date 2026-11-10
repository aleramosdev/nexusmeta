import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface WhatsAppCloudSendResult {
    success: boolean;
    messageId?: string;
    error?: string;
    rawResponse?: any;
    complianceStatus?: 'within_24h_window' | 'template_required' | 'opted_out' | 'sent_template';
}

export interface MetaCloudComplianceState {
    phoneId?: string;
    wabaId?: string;
    accessToken?: string;
    appSecret?: string;
    webhookVerifyToken?: string;
    enforce24hWindow: boolean;
    respectOptOut: boolean;
    customerWindows: Record<string, string>; // phone -> last inbound ISO timestamp
    optedOutPhones: string[];
    recentWebhookEvents: Array<{
        id: string;
        type: 'status' | 'inbound_message' | 'opt_out';
        phone: string;
        summary: string;
        timestamp: string;
    }>;
}

const META_COMPLIANCE_FILE = path.resolve(process.cwd(), 'data/meta_wa_compliance.json');

export class WhatsAppCloudService {
    private loadState(): MetaCloudComplianceState {
        const legacyWebhookToken = 'botwhatsapp_meta_verify_token_2026';
        const defaults: MetaCloudComplianceState = {
            phoneId: (process.env.META_WA_PHONE_ID || '').trim(),
            wabaId: (process.env.META_WABA_ID || '').trim(),
            accessToken: (process.env.META_WA_TOKEN || process.env.META_WA_ACCESS_TOKEN || '').trim(),
            appSecret: (process.env.META_APP_SECRET || '').trim(),
            webhookVerifyToken: (process.env.META_WA_WEBHOOK_VERIFY_TOKEN || '').trim(),
            enforce24hWindow: false,
            respectOptOut: true,
            customerWindows: {},
            optedOutPhones: [],
            recentWebhookEvents: [],
        };
        try {
            if (fs.existsSync(META_COMPLIANCE_FILE)) {
                const saved = JSON.parse(fs.readFileSync(META_COMPLIANCE_FILE, 'utf-8'));
                return {
                    ...defaults,
                    ...saved,
                    phoneId: saved.phoneId || defaults.phoneId,
                    wabaId: saved.wabaId || defaults.wabaId,
                    accessToken: saved.accessToken || defaults.accessToken,
                    appSecret: saved.appSecret || defaults.appSecret,
                    webhookVerifyToken: saved.webhookVerifyToken && saved.webhookVerifyToken !== legacyWebhookToken
                        ? saved.webhookVerifyToken
                        : defaults.webhookVerifyToken,
                };
            }
        } catch {}
        return defaults;
    }

    private saveState(state: MetaCloudComplianceState): void {
        try {
            const dir = path.dirname(META_COMPLIANCE_FILE);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(META_COMPLIANCE_FILE, JSON.stringify(state, null, 2), 'utf-8');
        } catch {}
    }

    public getComplianceStatus() {
        const state = this.loadState();
        return {
            configured: Boolean(state.phoneId && state.accessToken),
            phoneId: state.phoneId || '',
            wabaId: state.wabaId || '',
            hasToken: Boolean(state.accessToken),
            hasAppSecret: Boolean(state.appSecret),
            webhookVerifyToken: state.webhookVerifyToken || '',
            enforce24hWindow: state.enforce24hWindow,
            respectOptOut: state.respectOptOut,
            active24hWindowsCount: Object.values(state.customerWindows || {}).filter(
                (ts) => Date.now() - new Date(ts).getTime() < 24 * 60 * 60 * 1000
            ).length,
            optedOutCount: (state.optedOutPhones || []).length,
            optedOutPhones: state.optedOutPhones || [],
            recentWebhookEvents: (state.recentWebhookEvents || []).slice(0, 30),
            apiVersion: this.apiVersion,
        };
    }

    public updateComplianceConfig(patch: Partial<MetaCloudComplianceState>) {
        const current = this.loadState();
        const updated: MetaCloudComplianceState = {
            ...current,
            ...(patch.phoneId !== undefined ? { phoneId: patch.phoneId.trim() } : {}),
            ...(patch.wabaId !== undefined ? { wabaId: patch.wabaId.trim() } : {}),
            ...(patch.accessToken !== undefined && patch.accessToken !== '••••••••' ? { accessToken: patch.accessToken.trim() } : {}),
            ...(patch.appSecret !== undefined && patch.appSecret !== '••••••••' ? { appSecret: patch.appSecret.trim() } : {}),
            ...(patch.webhookVerifyToken !== undefined ? { webhookVerifyToken: patch.webhookVerifyToken.trim() } : {}),
            ...(patch.enforce24hWindow !== undefined ? { enforce24hWindow: Boolean(patch.enforce24hWindow) } : {}),
            ...(patch.respectOptOut !== undefined ? { respectOptOut: Boolean(patch.respectOptOut) } : {}),
        };
        this.saveState(updated);
        return this.getComplianceStatus();
    }

    private get phoneId(): string {
        return this.loadState().phoneId || '';
    }

    private get token(): string {
        return this.loadState().accessToken || '';
    }

    private get apiVersion(): string {
        return 'v27.0';
    }

    public isConfigured(): boolean {
        return Boolean(this.phoneId && this.token);
    }

    public isWithin24hWindow(phone: string): boolean {
        const cleanPhone = phone.replace(/\D/g, '');
        const state = this.loadState();
        const lastInbound = state.customerWindows?.[cleanPhone];
        if (!lastInbound) return false;
        return Date.now() - new Date(lastInbound).getTime() < 24 * 60 * 60 * 1000;
    }

    public isOptedOut(phone: string): boolean {
        const cleanPhone = phone.replace(/\D/g, '');
        const state = this.loadState();
        return (state.optedOutPhones || []).includes(cleanPhone);
    }

    /**
     * Verifica a assinatura criptografica X-Hub-Signature-256 exigida pelas Diretrizes de Seguranca da Meta
     */
    public verifyWebhookSignature(rawBody: string | Buffer, signatureHeader?: string): boolean {
        const state = this.loadState();
        const appSecret = state.appSecret;
        if (!appSecret) {
            // Se META_APP_SECRET nao estiver configurado, permite em modo de desenvolvimento
            return true;
        }
        if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
            return false;
        }
        const expectedSig = 'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
        const sigBuf = Buffer.from(signatureHeader, 'utf8');
        const expectedBuf = Buffer.from(expectedSig, 'utf8');
        if (sigBuf.length !== expectedBuf.length) return false;
        return crypto.timingSafeEqual(sigBuf, expectedBuf);
    }

    /**
     * Envia mensagem de texto livre via Meta WhatsApp Cloud API oficial (respeitando Opt-Out e Janela de 24h)
     */
    public async sendMessage(toPhone: string, text: string): Promise<WhatsAppCloudSendResult> {
        if (!this.isConfigured()) {
            return {
                success: false,
                error: 'Meta WhatsApp Cloud API nao configurada (Phone Number ID ou Access Token ausentes).'
            };
        }

        const cleanPhone = toPhone.replace(/\D/g, '');
        const state = this.loadState();

        if (state.respectOptOut && this.isOptedOut(cleanPhone)) {
            return {
                success: false,
                complianceStatus: 'opted_out',
                error: `Envio bloqueado pela Diretriz de Opt-Out da Meta: o numero ${cleanPhone} solicitou descadastramento (SAIR/STOP).`,
            };
        }

        if (state.enforce24hWindow && !this.isWithin24hWindow(cleanPhone)) {
            return {
                success: false,
                complianceStatus: 'template_required',
                error: `Fora da Janela de Atendimento de 24h da Meta para ${cleanPhone}. Utilize um Template Oficial Aprovado (sendTemplateMessage) para iniciar a conversa.`,
            };
        }

        const url = `https://graph.facebook.com/${this.apiVersion}/${this.phoneId}/messages`;

        try {
            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${this.token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    messaging_product: 'whatsapp',
                    recipient_type: 'individual',
                    to: cleanPhone,
                    type: 'text',
                    text: {
                        preview_url: false,
                        body: text
                    }
                })
            });

            const data: any = await res.json().catch(() => ({}));

            if (!res.ok) {
                const metaError = data?.error;
                const errorMsg = metaError
                    ? `[Meta Error ${metaError.code || res.status}]: ${metaError.message} (Subcode: ${metaError.error_subcode || 'N/A'})`
                    : `Erro HTTP ${res.status} ao comunicar com a Meta Cloud API`;

                return {
                    success: false,
                    error: errorMsg,
                    rawResponse: data
                };
            }

            const messageId = data?.messages?.[0]?.id;
            return {
                success: true,
                messageId,
                complianceStatus: 'within_24h_window',
                rawResponse: data
            };
        } catch (err: any) {
            return {
                success: false,
                error: `Excecao de rede ao conectar a Meta Cloud API: ${err?.message || err}`
            };
        }
    }

    /**
     * Envia um Template Oficial Aprovado pela Meta (permitido fora da janela de 24h)
     */
    public async sendTemplateMessage(
        toPhone: string,
        templateName = 'hello_world',
        languageCode = 'pt_BR',
        components: any[] = []
    ): Promise<WhatsAppCloudSendResult> {
        if (!this.isConfigured()) {
            return {
                success: false,
                error: 'Meta WhatsApp Cloud API nao configurada (Phone Number ID ou Access Token ausentes).'
            };
        }

        const cleanPhone = toPhone.replace(/\D/g, '');
        if (this.isOptedOut(cleanPhone)) {
            return {
                success: false,
                complianceStatus: 'opted_out',
                error: `Envio bloqueado: o numero ${cleanPhone} optou por nao receber mensagens (Opt-Out).`,
            };
        }

        const url = `https://graph.facebook.com/${this.apiVersion}/${this.phoneId}/messages`;

        try {
            const payload: any = {
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: cleanPhone,
                type: 'template',
                template: {
                    name: templateName,
                    language: { code: languageCode },
                },
            };
            if (Array.isArray(components) && components.length > 0) {
                payload.template.components = components;
            }

            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${this.token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(payload),
            });

            const data: any = await res.json().catch(() => ({}));
            if (!res.ok) {
                const metaError = data?.error;
                return {
                    success: false,
                    error: metaError ? `[Meta Error ${metaError.code}]: ${metaError.message}` : `HTTP ${res.status}`,
                    rawResponse: data,
                };
            }

            return {
                success: true,
                messageId: data?.messages?.[0]?.id,
                complianceStatus: 'sent_template',
                rawResponse: data,
            };
        } catch (err: any) {
            return {
                success: false,
                error: err?.message || String(err),
            };
        }
    }

    /**
     * Envia Mensagem Interativa Oficial com Botoes de Resposta Rapida ( Padrao Meta ate 3 botoes )
     */
    public async sendInteractiveButtons(
        toPhone: string,
        bodyText: string,
        buttons: Array<{ id: string; title: string }>,
        footerText = 'Enviado via API Oficial Meta — Digite SAIR para cancelar'
    ): Promise<WhatsAppCloudSendResult> {
        if (!this.isConfigured()) {
            return {
                success: false,
                error: 'Meta WhatsApp Cloud API nao configurada.'
            };
        }

        const cleanPhone = toPhone.replace(/\D/g, '');
        const url = `https://graph.facebook.com/${this.apiVersion}/${this.phoneId}/messages`;

        const formattedButtons = buttons.slice(0, 3).map((b, i) => ({
            type: 'reply',
            reply: {
                id: b.id || `btn_${i + 1}`,
                title: b.title.substring(0, 20), // Limite oficial da Meta: 20 chars no titulo do botao
            },
        }));

        try {
            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${this.token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    messaging_product: 'whatsapp',
                    recipient_type: 'individual',
                    to: cleanPhone,
                    type: 'interactive',
                    interactive: {
                        type: 'button',
                        body: { text: bodyText },
                        footer: { text: footerText.substring(0, 60) },
                        action: { buttons: formattedButtons },
                    },
                }),
            });

            const data: any = await res.json().catch(() => ({}));
            if (!res.ok) {
                return {
                    success: false,
                    error: data?.error?.message || `HTTP ${res.status}`,
                    rawResponse: data,
                };
            }
            return {
                success: true,
                messageId: data?.messages?.[0]?.id,
                rawResponse: data,
            };
        } catch (err: any) {
            return { success: false, error: err?.message || String(err) };
        }
    }

    /**
     * Valida o desafio de webhook da Meta
     */
    public verifyWebhook(mode: string, token: string, challenge: string): string | null {
        const state = this.loadState();
        const verifyToken = state.webhookVerifyToken;
        if (mode === 'subscribe' && token === verifyToken) {
            return challenge;
        }
        return null;
    }

    /**
     * Processa atualizacoes de status, abre janela de 24h ao receber mensagem do cliente e processa Opt-Out automatico (SAIR/STOP)
     */
    public handleWebhookPayload(payload: any): void {
        try {
            const state = this.loadState();
            const entry = payload?.entry?.[0];
            const changes = entry?.changes?.[0];
            const value = changes?.value;

            if (value?.statuses) {
                for (const status of value.statuses) {
                    state.recentWebhookEvents.unshift({
                        id: status.id || `st_${Date.now()}`,
                        type: 'status',
                        phone: status.recipient_id || 'unknown',
                        summary: `Status de entrega: ${status.status}`,
                        timestamp: new Date().toISOString(),
                    });
                }
            }

            if (value?.messages) {
                for (const msg of value.messages) {
                    const sender = String(msg.from || '').replace(/\D/g, '');
                    const bodyText = String(msg?.text?.body || msg?.button?.text || msg?.interactive?.button_reply?.title || '').trim();

                    // Abre/renova janela de atendimento de 24h da Meta
                    if (sender) {
                        state.customerWindows[sender] = new Date().toISOString();
                    }

                    // Verifica comando de Opt-Out obrigatorio pelas diretrizes da Meta
                    const upper = bodyText.toUpperCase();
                    if (['SAIR', 'PARAR', 'STOP', 'CANCELAR', 'UNSUBSCRIBE'].includes(upper)) {
                        if (sender && !state.optedOutPhones.includes(sender)) {
                            state.optedOutPhones.push(sender);
                        }
                        state.recentWebhookEvents.unshift({
                            id: msg.id || `opt_${Date.now()}`,
                            type: 'opt_out',
                            phone: sender,
                            summary: `Cliente solicitou Opt-Out ("${bodyText}"). Descadastrado automaticamente.`,
                            timestamp: new Date().toISOString(),
                        });
                    } else if (['VOLTAR', 'START', 'ATIVAR'].includes(upper)) {
                        state.optedOutPhones = state.optedOutPhones.filter((p) => p !== sender);
                        state.recentWebhookEvents.unshift({
                            id: msg.id || `in_${Date.now()}`,
                            type: 'inbound_message',
                            phone: sender,
                            summary: `Cliente reativou recebimento ("${bodyText}"). Janela 24h aberta.`,
                            timestamp: new Date().toISOString(),
                        });
                    } else {
                        state.recentWebhookEvents.unshift({
                            id: msg.id || `in_${Date.now()}`,
                            type: 'inbound_message',
                            phone: sender,
                            summary: `Mensagem recebida (${msg.type}): "${bodyText.substring(0, 80)}" — Janela 24h renovada.`,
                            timestamp: new Date().toISOString(),
                        });
                    }
                }
            }

            state.recentWebhookEvents = state.recentWebhookEvents.slice(0, 50);
            this.saveState(state);
        } catch (e: any) {
            console.warn('[WhatsApp Cloud Webhook] Erro ao interpretar payload:', e?.message || e);
        }
    }
}

export const whatsappCloudService = new WhatsAppCloudService();
