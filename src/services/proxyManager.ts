import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { query } from '../database/connection.js';
import { SocksProxyAgent } from 'socks-proxy-agent';
import { HttpsProxyAgent } from 'https-proxy-agent';
import type { NetworkProxy } from '../types/index.js';

const LOCAL_PROXIES_FILE = path.resolve(process.cwd(), 'data/proxies.json');

export class ProxyManagerService {
    private static loadLocal(): any[] {
        try {
            if (fs.existsSync(LOCAL_PROXIES_FILE)) {
                return JSON.parse(fs.readFileSync(LOCAL_PROXIES_FILE, 'utf-8')) || [];
            }
        } catch {}
        return [];
    }

    private static saveLocal(rows: any[]): void {
        try {
            const dir = path.dirname(LOCAL_PROXIES_FILE);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(LOCAL_PROXIES_FILE, JSON.stringify(rows, null, 2), 'utf-8');
        } catch {}
    }

    public static async listProxies(): Promise<NetworkProxy[]> {
        try {
            const rows: any[] = await query(
                'SELECT * FROM network_proxies ORDER BY created_at DESC'
            );
            return rows.map(r => this.mapRow(r));
        } catch {
            return this.loadLocal().map(r => this.mapRow(r));
        }
    }

    public static async getProxyById(id: string): Promise<NetworkProxy | null> {
        try {
            const rows: any[] = await query(
                'SELECT * FROM network_proxies WHERE id = ? LIMIT 1',
                [id]
            );
            if (rows.length === 0) return null;
            return this.mapRow(rows[0]);
        } catch {
            const found = this.loadLocal().find(r => r.id === id);
            return found ? this.mapRow(found) : null;
        }
    }

    public static async createProxy(data: {
        name: string;
        protocol: 'http' | 'https' | 'socks5';
        host: string;
        port: number;
        username?: string;
        password?: string;
        isActive?: boolean;
    }): Promise<NetworkProxy> {
        const id = uuidv4();
        try {
            await query(
                `INSERT INTO network_proxies (id, name, protocol, host, port, username, password, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    id,
                    data.name.trim(),
                    data.protocol,
                    data.host.trim(),
                    data.port,
                    data.username?.trim() || null,
                    data.password || null,
                    data.isActive !== false,
                ]
            );
            return (await this.getProxyById(id))!;
        } catch {
            const rows = this.loadLocal();
            const newRow = {
                id,
                name: data.name.trim(),
                protocol: data.protocol || 'http',
                host: data.host.trim(),
                port: Number(data.port || 8080),
                username: data.username?.trim() || null,
                password: data.password || null,
                is_active: data.isActive !== false,
                last_tested_at: null,
                last_status: null,
                last_latency_ms: null,
                last_ip_detected: null,
                created_at: new Date().toISOString(),
            };
            rows.unshift(newRow);
            this.saveLocal(rows);
            return this.mapRow(newRow);
        }
    }

    public static async updateProxy(
        id: string,
        data: Partial<{
            name: string;
            protocol: 'http' | 'https' | 'socks5';
            host: string;
            port: number;
            username?: string;
            password?: string;
            isActive?: boolean;
        }>
    ): Promise<NetworkProxy | null> {
        const existing = await this.getProxyById(id);
        if (!existing) return null;

        try {
            const updates: string[] = [];
            const params: any[] = [];

            if (data.name !== undefined) {
                updates.push('name = ?');
                params.push(data.name.trim());
            }
            if (data.protocol !== undefined) {
                updates.push('protocol = ?');
                params.push(data.protocol);
            }
            if (data.host !== undefined) {
                updates.push('host = ?');
                params.push(data.host.trim());
            }
            if (data.port !== undefined) {
                updates.push('port = ?');
                params.push(data.port);
            }
            if (data.username !== undefined) {
                updates.push('username = ?');
                params.push(data.username?.trim() || null);
            }
            if (data.password !== undefined) {
                updates.push('password = ?');
                params.push(data.password || null);
            }
            if (data.isActive !== undefined) {
                updates.push('is_active = ?');
                params.push(data.isActive);
            }

            if (updates.length > 0) {
                params.push(id);
                await query(
                    `UPDATE network_proxies SET ${updates.join(', ')} WHERE id = ?`,
                    params
                );
            }

            return this.getProxyById(id);
        } catch {
            const rows = this.loadLocal();
            const idx = rows.findIndex(r => r.id === id);
            if (idx === -1) return null;
            if (data.name !== undefined) rows[idx].name = data.name.trim();
            if (data.protocol !== undefined) rows[idx].protocol = data.protocol;
            if (data.host !== undefined) rows[idx].host = data.host.trim();
            if (data.port !== undefined) rows[idx].port = Number(data.port);
            if (data.username !== undefined) rows[idx].username = data.username?.trim() || null;
            if (data.password !== undefined) rows[idx].password = data.password || null;
            if (data.isActive !== undefined) rows[idx].is_active = Boolean(data.isActive);
            rows[idx].updated_at = new Date().toISOString();
            this.saveLocal(rows);
            return this.mapRow(rows[idx]);
        }
    }

    public static async deleteProxy(id: string): Promise<boolean> {
        try {
            const res: any = await query('DELETE FROM network_proxies WHERE id = ?', [id]);
            return res?.affectedRows > 0;
        } catch {
            const rows = this.loadLocal();
            const filtered = rows.filter(r => r.id !== id);
            this.saveLocal(filtered);
            return filtered.length !== rows.length;
        }
    }

    public static async testProxy(id: string): Promise<{
        success: boolean;
        status: 'online' | 'offline' | 'error';
        latencyMs: number;
        ipDetected?: string;
        message: string;
    }> {
        const proxy = await this.getProxyById(id);
        if (!proxy) {
            throw new Error('Proxy nao encontrado.');
        }

        const agent = this.buildAgent(proxy);
        const startTime = Date.now();

        try {
            // Teste de conectividade e deteccao de IP publico externo
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 8000);

            const response = await fetch('https://api.ipify.org?format=json', {
                // @ts-ignore
                agent,
                signal: controller.signal,
            });
            clearTimeout(timeout);

            const latencyMs = Date.now() - startTime;

            if (response.ok) {
                const data: any = await response.json();
                const ipDetected = data?.ip || 'Desconhecido';

                await query(
                    `UPDATE network_proxies 
                     SET last_tested_at = NOW(), last_status = 'online', last_latency_ms = ?, last_ip_detected = ?
                     WHERE id = ?`,
                    [latencyMs, ipDetected, id]
                ).catch(() => {
                    const rows = this.loadLocal();
                    const idx = rows.findIndex(r => r.id === id);
                    if (idx !== -1) {
                        rows[idx].last_tested_at = new Date().toISOString();
                        rows[idx].last_status = 'online';
                        rows[idx].last_latency_ms = latencyMs;
                        rows[idx].last_ip_detected = ipDetected;
                        this.saveLocal(rows);
                    }
                });

                return {
                    success: true,
                    status: 'online',
                    latencyMs,
                    ipDetected,
                    message: `Proxy online e operacional. IP de saida detectado: ${ipDetected} (${latencyMs}ms)`,
                };
            } else {
                throw new Error(`Servidor de teste retornou status HTTP ${response.status}`);
            }
        } catch (error: any) {
            const latencyMs = Date.now() - startTime;
            const errMsg = error?.name === 'AbortError' ? 'Tempo limite esgotado (timeout de 8s)' : (error?.message || 'Falha de conexao');

            await query(
                `UPDATE network_proxies 
                 SET last_tested_at = NOW(), last_status = 'offline', last_latency_ms = ?, last_ip_detected = NULL
                 WHERE id = ?`,
                [latencyMs, id]
            ).catch(() => {
                const rows = this.loadLocal();
                const idx = rows.findIndex(r => r.id === id);
                if (idx !== -1) {
                    rows[idx].last_tested_at = new Date().toISOString();
                    rows[idx].last_status = 'offline';
                    rows[idx].last_latency_ms = latencyMs;
                    rows[idx].last_ip_detected = null;
                    this.saveLocal(rows);
                }
            });

            return {
                success: false,
                status: 'offline',
                latencyMs,
                message: `Falha ao conectar via proxy: ${errMsg}`,
            };
        }
    }

    public static buildAgent(proxy: NetworkProxy): any {
        let auth = '';
        if (proxy.username && proxy.password) {
            auth = `${encodeURIComponent(proxy.username)}:${encodeURIComponent(proxy.password)}@`;
        }

        if (proxy.protocol === 'socks5') {
            const url = `socks5://${auth}${proxy.host}:${proxy.port}`;
            return new SocksProxyAgent(url);
        } else {
            const proto = proxy.protocol === 'https' ? 'https' : 'http';
            const url = `${proto}://${auth}${proxy.host}:${proxy.port}`;
            return new HttpsProxyAgent(url);
        }
    }

    public static async getActiveProxy(): Promise<NetworkProxy | null> {
        try {
            const rows: any[] = await query(
                'SELECT * FROM network_proxies WHERE is_active = TRUE ORDER BY last_tested_at DESC, created_at DESC LIMIT 1'
            );
            if (rows.length === 0) return null;
            return this.mapRow(rows[0]);
        } catch {
            const found = this.loadLocal().find(r => r.is_active);
            return found ? this.mapRow(found) : null;
        }
    }

    private static mapRow(row: any): NetworkProxy {
        return {
            id: row.id,
            name: row.name,
            protocol: row.protocol,
            host: row.host,
            port: Number(row.port),
            username: row.username,
            password: row.password ? '••••••••' : null,
            isActive: Boolean(row.is_active),
            lastTestedAt: row.last_tested_at ? new Date(row.last_tested_at).toISOString() : null,
            lastStatus: row.last_status,
            lastLatencyMs: row.last_latency_ms ? Number(row.last_latency_ms) : null,
            lastIpDetected: row.last_ip_detected,
            createdAt: new Date(row.created_at).toISOString(),
            updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
        };
    }
}
