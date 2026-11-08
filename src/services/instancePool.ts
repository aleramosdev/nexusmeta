import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { query } from '../database/connection.js';
import type { WhatsAppInstance, ChipWarmingSchedule } from '../types/index.js';

const LOCAL_INSTANCES_FILE = path.resolve(process.cwd(), 'data/instances.json');
const LOCAL_WARMING_FILE = path.resolve(process.cwd(), 'data/warming_schedules.json');

export class InstancePoolService {
    private static loadLocalInstances(): any[] {
        try {
            if (fs.existsSync(LOCAL_INSTANCES_FILE)) {
                return JSON.parse(fs.readFileSync(LOCAL_INSTANCES_FILE, 'utf-8')) || [];
            }
        } catch {}
        return [];
    }

    private static saveLocalInstances(rows: any[]): void {
        try {
            const dir = path.dirname(LOCAL_INSTANCES_FILE);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(LOCAL_INSTANCES_FILE, JSON.stringify(rows, null, 2), 'utf-8');
        } catch {}
    }

    private static loadLocalWarming(): any[] {
        try {
            if (fs.existsSync(LOCAL_WARMING_FILE)) {
                return JSON.parse(fs.readFileSync(LOCAL_WARMING_FILE, 'utf-8')) || [];
            }
        } catch {}
        return [];
    }

    private static saveLocalWarming(rows: any[]): void {
        try {
            const dir = path.dirname(LOCAL_WARMING_FILE);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(LOCAL_WARMING_FILE, JSON.stringify(rows, null, 2), 'utf-8');
        } catch {}
    }

    public static async listInstances(): Promise<WhatsAppInstance[]> {
        try {
            const rows: any[] = await query(`
                SELECT i.*, p.name as proxy_name 
                FROM whatsapp_instances i
                LEFT JOIN network_proxies p ON i.proxy_id = p.id
                ORDER BY i.created_at ASC
            `);
            return rows.map(r => this.mapInstance(r));
        } catch {
            return this.loadLocalInstances().map(r => this.mapInstance(r));
        }
    }

    public static async getInstanceById(id: string): Promise<WhatsAppInstance | null> {
        try {
            const rows: any[] = await query(`
                SELECT i.*, p.name as proxy_name 
                FROM whatsapp_instances i
                LEFT JOIN network_proxies p ON i.proxy_id = p.id
                WHERE i.id = ? LIMIT 1
            `, [id]);
            if (rows.length === 0) return null;
            return this.mapInstance(rows[0]);
        } catch {
            const found = this.loadLocalInstances().find(r => r.id === id);
            return found ? this.mapInstance(found) : null;
        }
    }

    public static async createInstance(data: {
        name: string;
        proxyId?: string;
        maxDailyMessages?: number;
    }): Promise<WhatsAppInstance> {
        const id = uuidv4();
        try {
            await query(
                `INSERT INTO whatsapp_instances (id, name, proxy_id, max_daily_messages, status, is_active)
                 VALUES (?, ?, ?, ?, 'disconnected', TRUE)`,
                [
                    id,
                    data.name.trim(),
                    data.proxyId || null,
                    data.maxDailyMessages || 100,
                ]
            );
            return (await this.getInstanceById(id))!;
        } catch {
            const rows = this.loadLocalInstances();
            const newRow = {
                id,
                name: data.name.trim(),
                phone_number: null,
                status: 'disconnected',
                qr_code: null,
                proxy_id: data.proxyId || null,
                proxy_name: null,
                daily_messages_sent: 0,
                max_daily_messages: data.maxDailyMessages || 100,
                is_active: true,
                last_activity_at: null,
                created_at: new Date().toISOString(),
            };
            rows.push(newRow);
            this.saveLocalInstances(rows);
            return this.mapInstance(newRow);
        }
    }

    public static async updateInstance(
        id: string,
        data: Partial<{
            name: string;
            phoneNumber: string;
            proxyId: string | null;
            maxDailyMessages: number;
            status: 'connected' | 'connecting' | 'disconnected' | 'qrcode';
            qrCode: string | null;
            isActive: boolean;
        }>
    ): Promise<WhatsAppInstance | null> {
        const existing = await this.getInstanceById(id);
        if (!existing) return null;

        try {
            const updates: string[] = [];
            const params: any[] = [];

            if (data.name !== undefined) {
                updates.push('name = ?');
                params.push(data.name.trim());
            }
            if (data.phoneNumber !== undefined) {
                updates.push('phone_number = ?');
                params.push(data.phoneNumber);
            }
            if (data.proxyId !== undefined) {
                updates.push('proxy_id = ?');
                params.push(data.proxyId);
            }
            if (data.maxDailyMessages !== undefined) {
                updates.push('max_daily_messages = ?');
                params.push(data.maxDailyMessages);
            }
            if (data.status !== undefined) {
                updates.push('status = ?');
                params.push(data.status);
            }
            if (data.qrCode !== undefined) {
                updates.push('qr_code = ?');
                params.push(data.qrCode);
            }
            if (data.isActive !== undefined) {
                updates.push('is_active = ?');
                params.push(data.isActive);
            }

            if (updates.length > 0) {
                params.push(id);
                await query(
                    `UPDATE whatsapp_instances SET ${updates.join(', ')} WHERE id = ?`,
                    params
                );
            }

            return this.getInstanceById(id);
        } catch {
            const rows = this.loadLocalInstances();
            const idx = rows.findIndex(r => r.id === id);
            if (idx === -1) return null;
            if (data.name !== undefined) rows[idx].name = data.name.trim();
            if (data.phoneNumber !== undefined) rows[idx].phone_number = data.phoneNumber;
            if (data.proxyId !== undefined) rows[idx].proxy_id = data.proxyId;
            if (data.maxDailyMessages !== undefined) rows[idx].max_daily_messages = data.maxDailyMessages;
            if (data.status !== undefined) rows[idx].status = data.status;
            if (data.qrCode !== undefined) rows[idx].qr_code = data.qrCode;
            if (data.isActive !== undefined) rows[idx].is_active = data.isActive;
            this.saveLocalInstances(rows);
            return this.mapInstance(rows[idx]);
        }
    }

    public static async deleteInstance(id: string): Promise<boolean> {
        try {
            const res: any = await query('DELETE FROM whatsapp_instances WHERE id = ?', [id]);
            return res?.affectedRows > 0;
        } catch {
            const rows = this.loadLocalInstances();
            const filtered = rows.filter(r => r.id !== id);
            this.saveLocalInstances(filtered);
            return filtered.length !== rows.length;
        }
    }

    public static async incrementDailyCount(id: string): Promise<void> {
        try {
            await query(
                `UPDATE whatsapp_instances 
                 SET daily_messages_sent = daily_messages_sent + 1, last_activity_at = NOW()
                 WHERE id = ?`,
                [id]
            );
        } catch {}
    }

    public static async getNextAvailableInstance(): Promise<WhatsAppInstance | null> {
        try {
            const rows: any[] = await query(`
                SELECT i.*, p.name as proxy_name 
                FROM whatsapp_instances i
                LEFT JOIN network_proxies p ON i.proxy_id = p.id
                WHERE i.is_active = TRUE 
                  AND i.status = 'connected'
                  AND i.daily_messages_sent < i.max_daily_messages
                ORDER BY i.last_activity_at ASC, i.daily_messages_sent ASC
                LIMIT 1
            `);
            if (rows.length === 0) return null;
            return this.mapInstance(rows[0]);
        } catch {
            return null;
        }
    }

    // --- Chip Warming Schedules ---
    public static async listWarmingSchedules(): Promise<ChipWarmingSchedule[]> {
        try {
            const rows: any[] = await query(`
                SELECT w.*, 
                       s.name as source_name, 
                       t.name as target_name
                FROM chip_warming_schedules w
                LEFT JOIN whatsapp_instances s ON w.source_instance_id = s.id
                LEFT JOIN whatsapp_instances t ON w.target_instance_id = t.id
                ORDER BY w.created_at DESC
            `);
            return rows.map(r => this.mapWarming(r));
        } catch {
            return this.loadLocalWarming().map(r => this.mapWarming(r));
        }
    }

    public static async createWarmingSchedule(data: {
        name: string;
        sourceInstanceId: string;
        targetInstanceId: string;
        intervalMinutesMin?: number;
        intervalMinutesMax?: number;
        messagesPool: string[];
    }): Promise<ChipWarmingSchedule> {
        const id = uuidv4();
        try {
            await query(
                `INSERT INTO chip_warming_schedules 
                 (id, name, source_instance_id, target_instance_id, interval_minutes_min, interval_minutes_max, messages_pool, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?, TRUE)`,
                [
                    id,
                    data.name.trim(),
                    data.sourceInstanceId,
                    data.targetInstanceId,
                    data.intervalMinutesMin || 15,
                    data.intervalMinutesMax || 45,
                    JSON.stringify(data.messagesPool || []),
                ]
            );
            const rows: any[] = await query('SELECT * FROM chip_warming_schedules WHERE id = ? LIMIT 1', [id]);
            return this.mapWarming(rows[0]);
        } catch {
            const rows = this.loadLocalWarming();
            const instances = this.loadLocalInstances();
            const src = instances.find(i => i.id === data.sourceInstanceId);
            const tgt = instances.find(i => i.id === data.targetInstanceId);
            const newRow = {
                id,
                name: data.name.trim(),
                source_instance_id: data.sourceInstanceId,
                source_name: src?.name || data.sourceInstanceId,
                target_instance_id: data.targetInstanceId,
                target_name: tgt?.name || data.targetInstanceId,
                interval_minutes_min: data.intervalMinutesMin || 15,
                interval_minutes_max: data.intervalMinutesMax || 45,
                messages_pool: data.messagesPool || [],
                is_active: true,
                last_sent_at: null,
                created_at: new Date().toISOString(),
            };
            rows.unshift(newRow);
            this.saveLocalWarming(rows);
            return this.mapWarming(newRow);
        }
    }

    public static async toggleWarmingSchedule(id: string, active: boolean): Promise<void> {
        try {
            await query('UPDATE chip_warming_schedules SET is_active = ? WHERE id = ?', [active, id]);
        } catch {
            const rows = this.loadLocalWarming();
            const idx = rows.findIndex(r => r.id === id);
            if (idx !== -1) {
                rows[idx].is_active = Boolean(active);
                this.saveLocalWarming(rows);
            }
        }
    }

    public static async deleteWarmingSchedule(id: string): Promise<boolean> {
        try {
            const res: any = await query('DELETE FROM chip_warming_schedules WHERE id = ?', [id]);
            return res?.affectedRows > 0;
        } catch {
            const rows = this.loadLocalWarming();
            const filtered = rows.filter(r => r.id !== id);
            this.saveLocalWarming(filtered);
            return filtered.length !== rows.length;
        }
    }


    private static mapInstance(row: any): WhatsAppInstance {
        return {
            id: row.id,
            name: row.name,
            phoneNumber: row.phone_number,
            status: row.status,
            qrCode: row.qr_code,
            proxyId: row.proxy_id,
            proxyName: row.proxy_name,
            dailyMessagesSent: Number(row.daily_messages_sent || 0),
            maxDailyMessages: Number(row.max_daily_messages || 100),
            isActive: Boolean(row.is_active),
            lastActivityAt: row.last_activity_at ? new Date(row.last_activity_at).toISOString() : null,
            createdAt: new Date(row.created_at).toISOString(),
        };
    }

    private static mapWarming(row: any): ChipWarmingSchedule {
        let pool: string[] = [];
        try {
            pool = typeof row.messages_pool === 'string' ? JSON.parse(row.messages_pool) : row.messages_pool;
        } catch {
            pool = [];
        }

        return {
            id: row.id,
            name: row.name,
            sourceInstanceId: row.source_instance_id,
            sourceInstanceName: row.source_name,
            targetInstanceId: row.target_instance_id,
            targetInstanceName: row.target_name,
            intervalMinutesMin: Number(row.interval_minutes_min),
            intervalMinutesMax: Number(row.interval_minutes_max),
            messagesPool: pool,
            isActive: Boolean(row.is_active),
            lastSentAt: row.last_sent_at ? new Date(row.last_sent_at).toISOString() : null,
            createdAt: new Date(row.created_at).toISOString(),
        };
    }
}
