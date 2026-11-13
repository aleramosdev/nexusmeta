import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

class EmailService {
  private getTransporter() {
    if (!env.smtpHost ||!env.smtpUser ||!env.smtpPass) {
      return null;
    }
    return nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpPort === 465,
      auth: {
        user: env.smtpUser,
        pass: env.smtpPass,
      },
    });
  }

  public async sendMail(to: string, subject: string, html: string): Promise<boolean> {
    try {
      const transporter = this.getTransporter();
      if (!transporter ||!to) return false;
      await transporter.sendMail({
        from: env.smtpFrom || env.smtpUser,
        to,
        subject,
        html,
      });
      return true;
    } catch (err: any) {
      console.warn('[EmailService] Erro ao enviar email:', err?.message || err);
      return false;
    }
  }
}

export const emailService = new EmailService();
