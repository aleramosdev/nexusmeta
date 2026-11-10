export interface TwilioSendResult {
    success: boolean;
    sid?: string;
    error?: string;
    rawResponse?: any;
}

export class TwilioService {
    private get accountSid(): string {
        return (process.env.TWILIO_ACCOUNT_SID || '').trim();
    }

    private get authToken(): string {
        return (process.env.TWILIO_AUTH_TOKEN || '').trim();
    }

    private get fromNumber(): string {
        return (process.env.TWILIO_PHONE_NUMBER || process.env.TWILIO_FROM || '').trim();
    }

    /**
     * Verifica se as credenciais oficiais do Twilio estao configuradas
     */
    public isConfigured(): boolean {
        return Boolean(this.accountSid && this.authToken && this.fromNumber);
    }

    public verifyWebhookSignature(url: string, params: Record<string, unknown>, signature?: string): boolean {
        if (!this.authToken || !signature) return false;
        const sortedParams = Object.keys(params)
            .sort()
            .map((key) => `${key}${String(params[key] ?? '')}`)
            .join('');
        const expected = crypto
            .createHmac('sha1', this.authToken)
            .update(url + sortedParams)
            .digest('base64');
        const received = Buffer.from(signature);
        const calculated = Buffer.from(expected);
        return received.length === calculated.length && crypto.timingSafeEqual(received, calculated);
    }

    /**
     * Envia SMS internacional via Twilio REST API oficial
     */
    public async sendSMS(toPhone: string, text: string): Promise<TwilioSendResult> {
        if (!this.isConfigured()) {
            return {
                success: false,
                error: 'Twilio SMS nao configurado (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN ou TWILIO_PHONE_NUMBER ausentes no .env).'
            };
        }

        const cleanDigits = toPhone.replace(/\D/g, '');
        const formattedTo = cleanDigits.startsWith('+') ? cleanDigits : `+${cleanDigits}`;
        const url = `https://api.twilio.com/2010-04-01/Accounts/${this.accountSid}/Messages.json`;
        const authHeader = 'Basic ' + Buffer.from(`${this.accountSid}:${this.authToken}`).toString('base64');

        try {
            const formBody = new URLSearchParams({
                To: formattedTo,
                From: this.fromNumber,
                Body: text
            });

            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'Authorization': authHeader,
                    'Content-Type': 'application/x-www-form-urlencoded'
                },
                body: formBody.toString()
            });

            const data: any = await res.json().catch(() => ({}));

            if (!res.ok) {
                const twilioError = data?.message || `Erro HTTP ${res.status}`;
                const errorCode = data?.code ? ` [Codigo Twilio ${data.code}]` : '';
                const errorMsg = `Falha Twilio SMS: ${twilioError}${errorCode}`;

                console.warn(`[Twilio SMS] Erro no envio para ${formattedTo}:`, errorMsg);
                return {
                    success: false,
                    error: errorMsg,
                    rawResponse: data
                };
            }

            const sid = data?.sid;
            console.log(`[Twilio SMS] SMS entregue a fila Twilio para ${formattedTo}. SID: ${sid} | Status: ${data?.status}`);

            return {
                success: true,
                sid,
                rawResponse: data
            };
        } catch (err: any) {
            const errorMsg = `Excecao de rede ao conectar a API do Twilio: ${err?.message || err}`;
            console.error('[Twilio SMS] Erro critico:', errorMsg);
            return {
                success: false,
                error: errorMsg
            };
        }
    }

    /**
     * Processa callback de status de entrega do Twilio
     */
    public handleStatusCallback(payload: any): void {
        const messageSid = payload?.MessageSid || payload?.SmsSid;
        const messageStatus = payload?.MessageStatus || payload?.SmsStatus;
        const to = payload?.To;
        console.log(`[Twilio Webhook] Callback SID: ${messageSid} | Status: ${messageStatus} | Destino: ${to}`);
    }
}

export const twilioService = new TwilioService();
import crypto from 'node:crypto';
