import nodemailer, { Transporter } from 'nodemailer';

export interface EmailSendResult {
    success: boolean;
    provider: 'brevo' | 'microsoft' | 'google' | 'custom' | 'ethereal' | 'none';
    messageId?: string;
    previewUrl?: string;
    error?: string;
}

export class EmailProvidersService {
    private microsoftTransporter: Transporter | null = null;
    private googleTransporter: Transporter | null = null;
    private genericTransporter: Transporter | null = null;

    constructor() {
        this.reloadTransporters();
    }

    public reloadTransporters(): void {
        this.initMicrosoftTransporter();
        this.initGoogleTransporter();
        this.initGenericTransporter();
    }

    private initMicrosoftTransporter(): void {
        const user = (process.env.MICROSOFT_SMTP_USER || '').trim();
        const pass = (process.env.MICROSOFT_SMTP_PASS || '').trim();
        const host = (process.env.MICROSOFT_SMTP_HOST || 'smtp-mail.outlook.com').trim();
        const port = parseInt(process.env.MICROSOFT_SMTP_PORT || '587', 10);

        if (user && pass) {
            this.microsoftTransporter = nodemailer.createTransport({
                host,
                port,
                secure: false,
                auth: { user, pass },
                tls: {
                    ciphers: 'SSLv3',
                    rejectUnauthorized: false
                },
                connectionTimeout: 2500,
                greetingTimeout: 2500,
                socketTimeout: 2500
            });
            console.log(`[E-mail Microsoft] SMTP configurado com sucesso para ${user} (${host}:${port})`);
        } else {
            this.microsoftTransporter = null;
        }
    }

    private initGoogleTransporter(): void {
        const user = (process.env.GOOGLE_SMTP_USER || '').trim();
        const pass = (process.env.GOOGLE_SMTP_PASS || '').trim();
        const host = (process.env.GOOGLE_SMTP_HOST || 'smtp.gmail.com').trim();
        const port = parseInt(process.env.GOOGLE_SMTP_PORT || '587', 10);

        if (user && pass) {
            this.googleTransporter = nodemailer.createTransport({
                host,
                port,
                secure: port === 465,
                auth: { user, pass },
                connectionTimeout: 2500,
                greetingTimeout: 2500,
                socketTimeout: 2500
            });
            console.log(`[E-mail Google] SMTP configurado com sucesso para ${user} (${host}:${port})`);
        } else {
            this.googleTransporter = null;
        }
    }

    private initGenericTransporter(): void {
        const host = (process.env.SMTP_HOST || '').trim();
        const user = (process.env.SMTP_USER || '').trim();
        const pass = (process.env.SMTP_PASS || '').trim();
        const port = parseInt(process.env.SMTP_PORT || '587', 10);
        const secure = process.env.SMTP_SECURE === 'true' || port === 465;
        const service = (process.env.SMTP_SERVICE || '').trim();

        if (service && user && pass) {
            this.genericTransporter = nodemailer.createTransport({
                service,
                auth: { user, pass },
                connectionTimeout: 2500,
                greetingTimeout: 2500,
                socketTimeout: 2500
            });
        } else if (host && user && pass) {
            this.genericTransporter = nodemailer.createTransport({
                host,
                port,
                secure,
                auth: { user, pass },
                connectionTimeout: 2500,
                greetingTimeout: 2500,
                socketTimeout: 2500
            });
        } else {
            this.genericTransporter = null;
        }
    }

    public isMicrosoftConfigured(): boolean {
        return Boolean(this.microsoftTransporter);
    }

    public isGoogleConfigured(): boolean {
        return Boolean(this.googleTransporter);
    }

    public isGenericConfigured(): boolean {
        return Boolean(this.genericTransporter);
    }

    /**
     * Envia e-mail via Microsoft SMTP (Hotmail / Outlook / Office365)
     */
    public async sendViaMicrosoft(to: string[], subject: string, text: string, html: string): Promise<EmailSendResult> {
        if (!this.microsoftTransporter) {
            return {
                success: false,
                provider: 'microsoft',
                error: 'Microsoft SMTP nao configurado (MICROSOFT_SMTP_USER ou MICROSOFT_SMTP_PASS ausentes).'
            };
        }

        const from = process.env.MICROSOFT_SMTP_FROM || process.env.MICROSOFT_SMTP_USER || '"Bot WhatsApp Seguranca" <noreply@outlook.com>';
        try {
            const sendPromise = this.microsoftTransporter.sendMail({ from, to, subject, text, html });
            const timeoutPromise = new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('Timeout de conexao SMTP Microsoft (porta 587 bloqueada pelo ISP)')), 3000)
            );
            const info = await Promise.race([sendPromise, timeoutPromise]);
            console.log(`[E-mail Microsoft] E-mail enviado para ${to.join(', ')}. MessageID: ${info.messageId}`);
            return {
                success: true,
                provider: 'microsoft',
                messageId: info.messageId
            };
        } catch (err: any) {
            const errorMsg = `Falha ao enviar via Microsoft SMTP: ${err?.message || err}`;
            console.warn('[E-mail Microsoft] Erro:', errorMsg);
            return {
                success: false,
                provider: 'microsoft',
                error: errorMsg
            };
        }
    }

    /**
     * Envia e-mail via Google SMTP (Gmail / Google Workspace)
     */
    public async sendViaGoogle(to: string[], subject: string, text: string, html: string): Promise<EmailSendResult> {
        if (!this.googleTransporter) {
            return {
                success: false,
                provider: 'google',
                error: 'Google SMTP nao configurado (GOOGLE_SMTP_USER ou GOOGLE_SMTP_PASS ausentes).'
            };
        }

        const from = process.env.GOOGLE_SMTP_FROM || process.env.GOOGLE_SMTP_USER || '"Bot WhatsApp Seguranca" <noreply@gmail.com>';
        try {
            const sendPromise = this.googleTransporter.sendMail({ from, to, subject, text, html });
            const timeoutPromise = new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('Timeout de conexao SMTP Google (porta 587/465 bloqueada pelo ISP)')), 3000)
            );
            const info = await Promise.race([sendPromise, timeoutPromise]);
            console.log(`[E-mail Google] E-mail enviado para ${to.join(', ')}. MessageID: ${info.messageId}`);
            return {
                success: true,
                provider: 'google',
                messageId: info.messageId
            };
        } catch (err: any) {
            const errorMsg = `Falha ao enviar via Google SMTP: ${err?.message || err}`;
            console.warn('[E-mail Google] Erro:', errorMsg);
            return {
                success: false,
                provider: 'google',
                error: errorMsg
            };
        }
    }

    public isBrevoConfigured(): boolean {
        return Boolean((process.env.BREVO_API_KEY || '').trim() && (process.env.BREVO_SENDER_EMAIL || '').trim());
    }

    /**
     * Envia e-mail via Brevo Transactional API (HTTPS, plano gratuito de 300 e-mails/dia).
     * Usado como canal principal porque nao depende das portas SMTP 25/465/587.
     */
    public async sendViaBrevo(to: string[], subject: string, text: string, html: string): Promise<EmailSendResult> {
        const apiKey = (process.env.BREVO_API_KEY || '').trim();
        const senderEmail = (process.env.BREVO_SENDER_EMAIL || '').trim();
        const senderName = (process.env.BREVO_SENDER_NAME || 'Bot WhatsApp Seguranca').trim();

        if (!apiKey || !senderEmail) {
            return { success: false, provider: 'brevo', error: 'Brevo nao configurado (BREVO_API_KEY ou BREVO_SENDER_EMAIL ausentes).' };
        }

        try {
            const res = await fetch('https://api.brevo.com/v3/smtp/email', {
                method: 'POST',
                headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify({
                    sender: { name: senderName, email: senderEmail },
                    to: to.map((email) => ({ email })),
                    subject,
                    textContent: text,
                    htmlContent: html
                }),
                signal: AbortSignal.timeout(8000)
            });
            const data: any = await res.json().catch(() => ({}));
            if (!res.ok) {
                const errorMsg = `Falha Brevo (HTTP ${res.status}): ${data?.message || data?.code || 'erro desconhecido'}`;
                console.warn('[E-mail Brevo] Erro:', errorMsg);
                return { success: false, provider: 'brevo', error: errorMsg };
            }
            console.log(`[E-mail Brevo] E-mail enviado para ${to.join(', ')}. MessageID: ${data?.messageId}`);
            return { success: true, provider: 'brevo', messageId: data?.messageId };
        } catch (err: any) {
            const errorMsg = `Excecao de rede ao conectar a Brevo: ${err?.message || err}`;
            console.warn('[E-mail Brevo] Erro:', errorMsg);
            return { success: false, provider: 'brevo', error: errorMsg };
        }
    }

    /**
     * Envia e-mail com selecao inteligente de provedor (Brevo HTTPS, Microsoft, Google ou Generico)
     */
    public async dispatchEmail(
        to: string[],
        subject: string,
        text: string,
        html: string,
        preferred?: 'microsoft' | 'google' | 'auto'
    ): Promise<EmailSendResult> {
        // 1. Brevo via HTTPS (porta 443): funciona mesmo quando o provedor de internet bloqueia SMTP
        if (this.isBrevoConfigured()) {
            const res = await this.sendViaBrevo(to, subject, text, html);
            if (res.success) return res;
        }

        // 2. SMTP Microsoft / Google / Generico em paralelo (tempo maximo ~3s em vez de somar timeouts)
        const attempts: Promise<EmailSendResult>[] = [];
        const destStr = to.join(' ').toLowerCase();
        const order: Array<'microsoft' | 'google'> =
            preferred === 'google' || (preferred !== 'microsoft' && destStr.includes('gmail'))
                ? ['google', 'microsoft']
                : ['microsoft', 'google'];

        for (const p of order) {
            if (p === 'microsoft' && this.isMicrosoftConfigured()) attempts.push(this.sendViaMicrosoft(to, subject, text, html));
            if (p === 'google' && this.isGoogleConfigured()) attempts.push(this.sendViaGoogle(to, subject, text, html));
        }

        if (this.isGenericConfigured() && this.genericTransporter) {
            const transporter = this.genericTransporter;
            const from = process.env.SMTP_FROM || '"Bot WhatsApp Seguranca" <noreply@botwhatsapp.local>';
            attempts.push(
                Promise.race([
                    transporter.sendMail({ from, to, subject, text, html }),
                    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Timeout SMTP generico')), 3000))
                ])
                    .then((info: any): EmailSendResult => ({ success: true, provider: 'custom', messageId: info.messageId }))
                    .catch((err: any): EmailSendResult => {
                        console.warn('[E-mail Generico] Erro no envio:', err?.message || err);
                        return { success: false, provider: 'custom', error: err?.message || String(err) };
                    })
            );
        }

        if (attempts.length > 0) {
            const results = await Promise.all(attempts);
            const ok = results.find((r) => r.success);
            if (ok) return ok;
            return {
                success: false,
                provider: 'none',
                error: results.map((r) => r.error).filter(Boolean).join(' | ')
            };
        }

        return {
            success: false,
            provider: 'none',
            error: 'Nenhum provedor de e-mail (Microsoft, Google ou Custom) configurado com sucesso no .env.'
        };
    }
}

export const emailProvidersService = new EmailProvidersService();
