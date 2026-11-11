import fs from 'node:fs';
import path from 'node:path';
import { query } from '../database/connection.js';
import type { SystemNotificationsConfig } from '../types/index.js';

const LOCAL_SYS_NOTIF_FILE = path.resolve(process.cwd(), 'data/system_notifications.json');

export class AlertNotificationService {
    private static getDefaultConfig(): SystemNotificationsConfig {
        return {
            id: 'default',
            telegramEnabled: false,
            telegramBotToken: null,
            telegramChatId: null,
            discordEnabled: false,
            discordWebhookUrl: null,
            notifyDisconnect: true,
            notifyRaidAttack: true,
            notifyUserLock: true,
            notifyQueueFinished: true,
        };
    }

    public static async getConfig(): Promise<SystemNotificationsConfig> {
        try {
            const rows: any[] = await query('SELECT * FROM system_notifications WHERE id = "default" LIMIT 1');
            if (rows.length === 0) {
                return this.getDefaultConfig();
            }
            const r = rows[0];
            return {
                id: r.id,
                telegramEnabled: Boolean(r.telegram_enabled),
                telegramBotToken: r.telegram_bot_token || null,
                telegramChatId: r.telegram_chat_id || null,
                discordEnabled: Boolean(r.discord_enabled),
                discordWebhookUrl: r.discord_webhook_url || null,
                notifyDisconnect: Boolean(r.notify_disconnect),
                notifyRaidAttack: Boolean(r.notify_raid_attack),
                notifyUserLock: Boolean(r.notify_user_lock),
                notifyQueueFinished: Boolean(r.notify_queue_finished),
            };
        } catch {
            try {
                if (fs.existsSync(LOCAL_SYS_NOTIF_FILE)) {
                    return { ...this.getDefaultConfig(), ...JSON.parse(fs.readFileSync(LOCAL_SYS_NOTIF_FILE, 'utf-8')) };
                }
            } catch {}
            return this.getDefaultConfig();
        }
    }

    public static async updateConfig(data: Partial<SystemNotificationsConfig>): Promise<SystemNotificationsConfig> {
        const current = await this.getConfig();
        const merged: SystemNotificationsConfig = {
            id: 'default',
            telegramEnabled: data.telegramEnabled !== undefined ? data.telegramEnabled : current.telegramEnabled,
            telegramBotToken: data.telegramBotToken !== undefined ? data.telegramBotToken?.trim() || null : current.telegramBotToken,
            telegramChatId: data.telegramChatId !== undefined ? data.telegramChatId?.trim() || null : current.telegramChatId,
            discordEnabled: data.discordEnabled !== undefined ? data.discordEnabled : current.discordEnabled,
            discordWebhookUrl: data.discordWebhookUrl !== undefined ? data.discordWebhookUrl?.trim() || null : current.discordWebhookUrl,
            notifyDisconnect: data.notifyDisconnect !== undefined ? data.notifyDisconnect : current.notifyDisconnect,
            notifyRaidAttack: data.notifyRaidAttack !== undefined ? data.notifyRaidAttack : current.notifyRaidAttack,
            notifyUserLock: data.notifyUserLock !== undefined ? data.notifyUserLock : current.notifyUserLock,
            notifyQueueFinished: data.notifyQueueFinished !== undefined ? data.notifyQueueFinished : current.notifyQueueFinished,
        };

        try {
            await query(
                `UPDATE system_notifications SET
                    telegram_enabled = ?,
                    telegram_bot_token = ?,
                    telegram_chat_id = ?,
                    discord_enabled = ?,
                    discord_webhook_url = ?,
                    notify_disconnect = ?,
                    notify_raid_attack = ?,
                    notify_user_lock = ?,
                    notify_queue_finished = ?
                 WHERE id = "default"`,
                [
                    merged.telegramEnabled,
                    merged.telegramBotToken,
                    merged.telegramChatId,
                    merged.discordEnabled,
                    merged.discordWebhookUrl,
                    merged.notifyDisconnect,
                    merged.notifyRaidAttack,
                    merged.notifyUserLock,
                    merged.notifyQueueFinished,
                ]
            );
            return this.getConfig();
        } catch {
            try {
                const dir = path.dirname(LOCAL_SYS_NOTIF_FILE);
                if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
                fs.writeFileSync(LOCAL_SYS_NOTIF_FILE, JSON.stringify(merged, null, 2), 'utf-8');
            } catch {}
            return merged;
        }
    }


    public static async sendTelegram(message: string): Promise<boolean> {
        const config = await this.getConfig();
        if (!config.telegramEnabled || !config.telegramBotToken || !config.telegramChatId) {
            return false;
        }

        try {
            const url = `https://api.telegram.org/bot${config.telegramBotToken}/sendMessage`;
            const res = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    chat_id: config.telegramChatId,
                    text: message,
                    parse_mode: 'HTML',
                }),
            });
            const data: any = await res.json();
            return Boolean(data?.ok);
        } catch (error) {
            console.error('[NOTIFICATIONS] Falha ao enviar alerta via Telegram:', error);
            return false;
        }
    }

    public static async sendDiscord(title: string, description: string, color = 0x10b981): Promise<boolean> {
        const config = await this.getConfig();
        if (!config.discordEnabled || !config.discordWebhookUrl) {
            return false;
        }

        try {
            const res = await fetch(config.discordWebhookUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    embeds: [
                        {
                            title,
                            description,
                            color,
                            footer: { text: 'BotWhatsApp Security & Defense System' },
                            timestamp: new Date().toISOString(),
                        },
                    ],
                }),
            });
            return res.ok;
        } catch (error) {
            console.error('[NOTIFICATIONS] Falha ao enviar alerta via Discord:', error);
            return false;
        }
    }

    private static lastDisconnectNotification = 0;

    public static async notifyDisconnect(reason: string): Promise<void> {
        const now = Date.now();
        // Cooldown de 15 minutos entre notificações de desconexão para não floodar canais
        if (now - this.lastDisconnectNotification < 15 * 60 * 1000) {
            return;
        }
        this.lastDisconnectNotification = now;

        const config = await this.getConfig();
        if (!config.notifyDisconnect) return;

        const time = new Date().toLocaleTimeString('pt-BR');
        const telegramMsg = `<b>[ALERTA DE DESCONEXAO] WhatsApp Offline</b>\n\nHorario: ${time}\nMotivo: ${reason}\n\n<i>Acesse o painel web para restabelecer a conexao ou gerar novo QR Code.</i>`;
        const discordTitle = '[ALERTA DE DESCONEXAO] WhatsApp Offline';
        const discordDesc = `O socket do WhatsApp perdeu a conexao as ${time}.\nMotivo: ${reason}\nAcesse o painel para reconectar.`;

        await Promise.allSettled([
            this.sendTelegram(telegramMsg),
            this.sendDiscord(discordTitle, discordDesc, 0xe11d48), // Vermelho Rose
        ]);
    }

    public static async notifyRaidAttack(groupName: string, joinsCount: number, actionTaken: string): Promise<void> {
        const config = await this.getConfig();
        if (!config.notifyRaidAttack) return;

        const time = new Date().toLocaleTimeString('pt-BR');
        const telegramMsg = `<b>[DEFESA ATIVA] Tentativa de Raid em Grupo</b>\n\nGrupo: <b>${groupName}</b>\nEntradas suspeitas: ${joinsCount} membros em curto intervalo\nAcao executada: ${actionTaken}\nHorario: ${time}`;
        const discordTitle = '[DEFESA ATIVA] Tentativa de Raid Bloqueada';
        const discordDesc = `Um ataque de bots em massa foi detectado e neutralizado no grupo **${groupName}**.\nEntradas simultaneas: ${joinsCount}\nAcao automatica: ${actionTaken}`;

        await Promise.allSettled([
            this.sendTelegram(telegramMsg),
            this.sendDiscord(discordTitle, discordDesc, 0xf59e0b), // Amber
        ]);
    }

    public static async notifyUserLock(username: string, ip: string): Promise<void> {
        const config = await this.getConfig();
        if (!config.notifyUserLock) return;

        const time = new Date().toLocaleTimeString('pt-BR');
        const telegramMsg = `<b>[SEGURANCA MYSQL] Conta Bloqueada por Forca Bruta</b>\n\nUsuario: <code>${username}</code>\nIP de Origem: <code>${ip}</code>\nHorario: ${time}\nBloqueio preventivo: 15 minutos`;
        const discordTitle = '[SEGURANCA] Conta Bloqueada por Tentativas Invalidas';
        const discordDesc = `O usuario **${username}** foi bloqueado apos 5 tentativas incorretas consecutivas.\nIP de origem: ${ip}\nHorario: ${time}`;

        await Promise.allSettled([
            this.sendTelegram(telegramMsg),
            this.sendDiscord(discordTitle, discordDesc, 0xef4444),
        ]);
    }

    public static async notifyQueueFinished(totalSent: number, totalFailed: number): Promise<void> {
        const config = await this.getConfig();
        if (!config.notifyQueueFinished) return;

        const time = new Date().toLocaleTimeString('pt-BR');
        const telegramMsg = `<b>[CAMPANHA CONCLUIDA] Fila de Disparos Finalizada</b>\n\nDisparos realizados com sucesso: <b>${totalSent}</b>\nFalhas registradas: ${totalFailed}\nHorario de conclusao: ${time}`;
        const discordTitle = '[CAMPANHA] Fila de Disparos Concluida';
        const discordDesc = `A fila programada de envios foi finalizada.\nMensagens entregues: ${totalSent}\nFalhas registradas: ${totalFailed}`;

        await Promise.allSettled([
            this.sendTelegram(telegramMsg),
            this.sendDiscord(discordTitle, discordDesc, 0x10b981), // Emerald
        ]);
    }

    public static async notifyHumanReviewRequired(data: {
        groupName: string;
        senderPhone: string;
        messageSnippet: string;
        reason: string;
        confidence: number;
        suggestedAction?: string;
    }): Promise<void> {
        const time = new Date().toLocaleTimeString('pt-BR');
        const telegramMsg =
            `<b>[MODERAÇÃO IA - REVISÃO HUMANA] Dúvida em Conteúdo</b>\n\n` +
            `Grupo: <b>${data.groupName}</b>\n` +
            `Remetente: <code>+${data.senderPhone}</code>\n` +
            `Motivo da Dúvida: ${data.reason} (Confiança: ${(data.confidence * 100).toFixed(0)}%)\n` +
            `Trecho: <i>${data.messageSnippet.slice(0, 200)}</i>\n` +
            `Ação Sugerida: <b>${data.suggestedAction || 'Avaliar no grupo'}</b>\n` +
            `Horário: ${time}`;

        const discordTitle = '[MODERAÇÃO IA] Revisão Humana Solicitada';
        const discordDesc =
            `A IA identificou um conteúdo com grau de incerteza e aguarda decisão dos administradores.\n\n` +
            `**Grupo:** ${data.groupName}\n` +
            `**Membro:** +${data.senderPhone}\n` +
            `**Dúvida:** ${data.reason} (Grau de certeza: ${(data.confidence * 100).toFixed(0)}%)\n` +
            `**Conteúdo:** \`\`\`${data.messageSnippet.slice(0, 200)}\`\`\`\n` +
            `**Sugestão:** ${data.suggestedAction || 'Verificar no grupo'}`;

        await Promise.allSettled([
            this.sendTelegram(telegramMsg),
            this.sendDiscord(discordTitle, discordDesc, 0xf59e0b), // Âmbar / Alerta
        ]);
    }

    public static async notifyViolationAction(data: {
        groupName: string;
        senderPhone: string;
        violationType: string;
        actionTaken: string;
        contentSnippet: string;
        hash?: string;
    }): Promise<void> {
        const time = new Date().toLocaleTimeString('pt-BR');
        const telegramMsg =
            `<b>[MODERAÇÃO EXECUTADA] Infração Detectada</b>\n\n` +
            `Grupo: <b>${data.groupName}</b>\n` +
            `Membro: <code>+${data.senderPhone}</code>\n` +
            `Tipo: <b>${data.violationType}</b>\n` +
            `Ação Aplicada: <b>${data.actionTaken}</b>\n` +
            (data.hash ? `Hash Registrado: <code>${data.hash.slice(0, 16)}...</code>\n` : '') +
            `Horário: ${time}`;

        const discordTitle = '[MODERAÇÃO EXECUTADA] Publicação Removida';
        const discordDesc =
            `Uma publicação foi neutralizada automaticamente pelas diretrizes da comunidade.\n\n` +
            `**Grupo:** ${data.groupName}\n` +
            `**Membro:** +${data.senderPhone}\n` +
            `**Infração:** ${data.violationType}\n` +
            `**Ação:** ${data.actionTaken}\n` +
            (data.hash ? `**Hash de Mídia:** \`${data.hash}\` (Salvo no banco de cache)\n` : '');

        await Promise.allSettled([
            this.sendTelegram(telegramMsg),
            this.sendDiscord(discordTitle, discordDesc, 0xef4444), // Vermelho
        ]);
    }

    public static async sendTest(channel: 'all' | 'telegram' | 'discord'): Promise<{ telegram: boolean; discord: boolean }> {
        const time = new Date().toLocaleTimeString('pt-BR');
        const results = { telegram: false, discord: false };

        if (channel === 'all' || channel === 'telegram') {
            results.telegram = await this.sendTelegram(
                `<b>[TESTE DE NOTIFICACAO] BotWhatsApp</b>\n\nIntegracao com o Telegram Bot configurada e operacional com sucesso.\nHorario: ${time}`
            );
        }

        if (channel === 'all' || channel === 'discord') {
            results.discord = await this.sendDiscord(
                '[TESTE DE NOTIFICACAO] BotWhatsApp',
                `Integracao com o Webhook do Discord realizada com sucesso as ${time}. Todos os alertas de seguranca estao operacionais.`,
                0x10b981
            );
        }

        return results;
    }
}
