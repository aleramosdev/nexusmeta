import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

export interface EmailDeliveryResult {
  ok: boolean;
  provider?: string;
  error?: string;
}

interface SmtpCandidate {
  name: string;
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
}

class EmailService {
  private getSmtpCandidates(): SmtpCandidate[] {
    const list: SmtpCandidate[] = [];
    const seen = new Set<string>();

    for (const p of env.smtpProviders || []) {
      if (!p.host || !p.user || !p.pass) continue;
      const key = `${p.host}:${p.port}:${p.user}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(p);
    }

    if (list.length === 0 && env.smtpHost && env.smtpUser && env.smtpPass) {
      list.push({
        name: 'default_smtp',
        host: env.smtpHost,
        port: env.smtpPort || 587,
        user: env.smtpUser,
        pass: env.smtpPass,
        from: env.smtpFrom || env.smtpUser,
      });
    }

    return list;
  }

  public getDeliveryInfo(): { configured: boolean; providers: string[] } {
    const providers: string[] = [];
    if (env.resendApiKey) providers.push('resend_https');
    for (const smtp of this.getSmtpCandidates()) {
      providers.push(smtp.name);
    }
    return {
      configured: providers.length > 0,
      providers,
    };
  }

  public isConfigured(): boolean {
    return this.getDeliveryInfo().configured;
  }

  private async sendViaResend(to: string, subject: string, html: string): Promise<EmailDeliveryResult> {
    if (!env.resendApiKey) {
      return { ok: false, provider: 'resend_https', error: 'RESEND_API_KEY não configurada.' };
    }
    const from = env.resendFrom || 'NexusWA <onboarding@resend.dev>';
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from, to: [to], subject, html }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        return {
          ok: false,
          provider: 'resend_https',
          error: `Resend HTTP ${response.status}: ${errBody.slice(0, 180)}`,
        };
      }
      return { ok: true, provider: 'resend_https' };
    } catch (err: any) {
      return {
        ok: false,
        provider: 'resend_https',
        error: err?.message || String(err),
      };
    }
  }

  private async sendViaSmtp(candidate: SmtpCandidate, to: string, subject: string, html: string): Promise<EmailDeliveryResult> {
    try {
      const transporter = nodemailer.createTransport({
        host: candidate.host,
        port: candidate.port,
        secure: candidate.port === 465,
        auth: {
          user: candidate.user,
          pass: candidate.pass,
        },
        connectionTimeout: 6000,
        greetingTimeout: 5000,
        socketTimeout: 8000,
      });

      await transporter.sendMail({
        from: candidate.from || candidate.user,
        to,
        subject,
        html,
      });
      return { ok: true, provider: candidate.name };
    } catch (err: any) {
      const msg = err?.message || String(err);
      console.warn(`[EmailService] Falha no provedor ${candidate.name}:`, msg);
      return { ok: false, provider: candidate.name, error: msg };
    }
  }

  public async sendMailDetailed(to: string, subject: string, html: string): Promise<EmailDeliveryResult> {
    const cleanTo = String(to || '').trim();
    if (!cleanTo) {
      return { ok: false, error: 'E-mail de destino não informado.' };
    }

    const errors: string[] = [];

    if (env.resendApiKey) {
      const res = await this.sendViaResend(cleanTo, subject, html);
      if (res.ok) return res;
      if (res.error) errors.push(`resend_https: ${res.error}`);
    }

    const smtpList = this.getSmtpCandidates();
    for (const candidate of smtpList) {
      const res = await this.sendViaSmtp(candidate, cleanTo, subject, html);
      if (res.ok) return res;
      if (res.error) errors.push(`${candidate.name}: ${res.error}`);
    }

    if (errors.length === 0) {
      return { ok: false, error: 'Nenhum provedor de e-mail (HTTPS/SMTP) configurado no servidor.' };
    }

    return { ok: false, error: errors.join(' | ') };
  }

  public async sendMail(to: string, subject: string, html: string): Promise<boolean> {
    const result = await this.sendMailDetailed(to, subject, html);
    return result.ok;
  }
}

export const emailService = new EmailService();
