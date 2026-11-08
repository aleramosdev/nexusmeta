import crypto from 'crypto';
import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { query } from '../database/connection.js';
import type { ApiKeyItem } from '../types/index.js';

const LOCAL_API_KEYS_FILE = path.resolve(process.cwd(), 'data/api_keys.json');

export class ApiKeyService {
    private static loadLocal(): any[] {
        try {
            if (fs.existsSync(LOCAL_API_KEYS_FILE)) {
                return JSON.parse(fs.readFileSync(LOCAL_API_KEYS_FILE, 'utf-8')) || [];
            }
        } catch {}
        return [];
    }

    private static saveLocal(rows: any[]): void {
        try {
            const dir = path.dirname(LOCAL_API_KEYS_FILE);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(LOCAL_API_KEYS_FILE, JSON.stringify(rows, null, 2), 'utf-8');
        } catch {}
    }

    public static async listKeys(): Promise<ApiKeyItem[]> {
        try {
            const rows: any[] = await query(`
                SELECT id, name, key_prefix, permissions, rate_limit_per_minute, is_active, last_used_at, created_at
                FROM api_keys
                ORDER BY created_at DESC
            `);
            return rows.map(r => this.mapRow(r));
        } catch {
            return this.loadLocal().map(r => this.mapRow(r));
        }
    }

    public static async createKey(name: string, permissions: string[] = ['send_message', 'queue_campaign', 'read_status'], rateLimitPerMinute = 60): Promise<ApiKeyItem & { secretKey: string }> {
        const id = uuidv4();
        const rawSecret = `ak_live_${crypto.randomBytes(24).toString('hex')}`;
        const keyHash = crypto.createHash('sha256').update(rawSecret).digest('hex');
        const keyPrefix = rawSecret.substring(0, 15) + '...';

        try {
            await query(
                `INSERT INTO api_keys (id, name, key_hash, key_prefix, permissions, rate_limit_per_minute, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, TRUE)`,
                [
                    id,
                    name.trim(),
                    keyHash,
                    keyPrefix,
                    JSON.stringify(permissions),
                    rateLimitPerMinute,
                ]
            );

            const rows: any[] = await query('SELECT * FROM api_keys WHERE id = ? LIMIT 1', [id]);
            const mapped = this.mapRow(rows[0]);
            return {
                ...mapped,
                secretKey: rawSecret,
            };
        } catch {
            const rows = this.loadLocal();
            const newRow = {
                id,
                name: name.trim(),
                key_hash: keyHash,
                key_prefix: keyPrefix,
                permissions,
                rate_limit_per_minute: rateLimitPerMinute,
                is_active: true,
                last_used_at: null,
                created_at: new Date().toISOString(),
            };
            rows.unshift(newRow);
            this.saveLocal(rows);
            return {
                ...this.mapRow(newRow),
                secretKey: rawSecret,
            };
        }
    }

    public static async validateKey(rawSecret: string): Promise<ApiKeyItem | null> {
        if (!rawSecret || typeof rawSecret !== 'string') return null;

        const keyHash = crypto.createHash('sha256').update(rawSecret.trim()).digest('hex');
        try {
            const rows: any[] = await query(
                `SELECT * FROM api_keys WHERE key_hash = ? AND is_active = TRUE LIMIT 1`,
                [keyHash]
            );

            if (rows.length === 0) return null;

            const key = this.mapRow(rows[0]);
            query('UPDATE api_keys SET last_used_at = NOW() WHERE id = ?', [key.id]).catch(() => {});
            return key;
        } catch {
            const rows = this.loadLocal();
            const idx = rows.findIndex(r => r.key_hash === keyHash && r.is_active);
            if (idx === -1) return null;
            rows[idx].last_used_at = new Date().toISOString();
            this.saveLocal(rows);
            return this.mapRow(rows[idx]);
        }
    }

    public static async toggleKey(id: string, active: boolean): Promise<void> {
        try {
            await query('UPDATE api_keys SET is_active = ? WHERE id = ?', [active, id]);
        } catch {
            const rows = this.loadLocal();
            const idx = rows.findIndex(r => r.id === id);
            if (idx !== -1) {
                rows[idx].is_active = Boolean(active);
                this.saveLocal(rows);
            }
        }
    }

    public static async deleteKey(id: string): Promise<boolean> {
        try {
            const res: any = await query('DELETE FROM api_keys WHERE id = ?', [id]);
            return res?.affectedRows > 0;
        } catch {
            const rows = this.loadLocal();
            const filtered = rows.filter(r => r.id !== id);
            this.saveLocal(filtered);
            return filtered.length !== rows.length;
        }
    }


    private static mapRow(r: any): ApiKeyItem {
        let perms: string[] = [];
        try {
            perms = typeof r.permissions === 'string' ? JSON.parse(r.permissions) : r.permissions;
        } catch {
            perms = ['send_message'];
        }

        return {
            id: r.id,
            name: r.name,
            keyPrefix: r.key_prefix,
            permissions: perms,
            rateLimitPerMinute: Number(r.rate_limit_per_minute || 60),
            isActive: Boolean(r.is_active),
            lastUsedAt: r.last_used_at ? new Date(r.last_used_at).toISOString() : null,
            createdAt: new Date(r.created_at).toISOString(),
        };
    }
}
