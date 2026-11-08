import { Request, Response, NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { query } from '../database/connection.js';

const LOCAL_AUDIT_FILE = path.resolve(process.cwd(), 'data/security_audit_logs.json');

export interface AuditLogEntry {
    id: string;
    event_type: string;
    username?: string | null;
    user_id?: string | null;
    ip_address: string;
    user_agent?: string | null;
    details?: any;
    created_at: string;
}

export function appendLocalAuditLog(entry: Omit<AuditLogEntry, 'id' | 'created_at'> & { id?: string; created_at?: string }): AuditLogEntry {
    const fullEntry: AuditLogEntry = {
        id: entry.id || uuidv4(),
        event_type: entry.event_type,
        username: entry.username ?? null,
        user_id: entry.user_id ?? null,
        ip_address: entry.ip_address || '127.0.0.1',
        user_agent: entry.user_agent ?? 'unknown',
        details: typeof entry.details === 'string' ? (() => { try { return JSON.parse(entry.details); } catch { return { raw: entry.details }; } })() : (entry.details ?? null),
        created_at: entry.created_at || new Date().toISOString(),
    };

    try {
        const dir = path.dirname(LOCAL_AUDIT_FILE);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        let logs: AuditLogEntry[] = [];
        if (fs.existsSync(LOCAL_AUDIT_FILE)) {
            try {
                logs = JSON.parse(fs.readFileSync(LOCAL_AUDIT_FILE, 'utf-8'));
            } catch {
                logs = [];
            }
        }
        logs.unshift(fullEntry);
        if (logs.length > 500) logs = logs.slice(0, 500);
        fs.writeFileSync(LOCAL_AUDIT_FILE, JSON.stringify(logs, null, 2), 'utf-8');
    } catch {
        // Silencioso em falha de disco
    }

    return fullEntry;
}

export function getLocalAuditLogs(limit = 100): AuditLogEntry[] {
    try {
        if (!fs.existsSync(LOCAL_AUDIT_FILE)) {
            return [];
        }
        const logs = JSON.parse(fs.readFileSync(LOCAL_AUDIT_FILE, 'utf-8'));
        return Array.isArray(logs) ? logs.slice(0, limit) : [];
    } catch {
        return [];
    }
}

// Middleware de Cabecalhos de Seguranca Avancada (Protecao contra Clickjacking, MIME sniffing, XSS, HSTS)
export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=(), payment=()');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https: blob:; connect-src 'self' ws: wss: https://graph.facebook.com https://graph.threads.net; frame-ancestors 'none'; base-uri 'self'; form-action 'self';"
    );
    next();
}

// Middleware para bloquear sumariamente tentativas de acesso a arquivos de configuracao, .env, git e banco de dados
export function blockSensitiveFiles(req: Request, res: Response, next: NextFunction): void {
    const rawPath = decodeURIComponent(req.path || '').toLowerCase();

    const FORBIDDEN_EXTENSIONS = ['.env', '.git', '.sql', '.key', '.pem', '.sqlite', '.log', '.bak', '.config', '.sh', '.bat', '.ps1'];
    const FORBIDDEN_PATHS = [
        '/data/',
        '/auth_info_baileys',
        '/dist/',
        '/src/',
        '/.env',
        '/.git',
        '/schema.sql',
        '/package.json',
        '/package-lock.json',
        '/tsconfig.json',
        '/node_modules',
        '/wp-admin',
        '/phpmyadmin',
        '/.htaccess',
        '/etc/passwd',
        '..',
    ];

    const hasForbiddenExtension = FORBIDDEN_EXTENSIONS.some((ext) => rawPath.endsWith(ext) || rawPath.includes(ext + '/'));
    const hasForbiddenPath = FORBIDDEN_PATHS.some((p) => rawPath.startsWith(p) || rawPath.includes(p));

    if (hasForbiddenExtension || hasForbiddenPath) {
        appendLocalAuditLog({
            event_type: 'FORBIDDEN_FILE_ACCESS_BLOCKED',
            ip_address: req.ip || req.socket.remoteAddress || 'unknown',
            user_agent: req.headers['user-agent'] || 'unknown',
            details: { path: req.path, method: req.method },
        });
        res.status(403).json({
            success: false,
            error: 'Acesso negado. O arquivo ou recurso solicitado e estritamente restrito por politicas de seguranca.',
        });
        return;
    }

    next();
}

// Padroes de alta confianca aplicados em TODAS as rotas (incluindo /api/auth, /api/users, /api/promotions)
// Evita falsos positivos em senhas com # ou & e textos com hashtags, mas bloqueia XSS, SQLi, Path Traversal e Prototype Pollution
const HIGH_CONFIDENCE_WAF_PATTERNS = [
    /(union\s+(all\s+)?select\b)/i, // Union-based SQL Injection
    /(\b(drop|truncate|alter)\s+table\b)/i, // Destructive SQL Injection
    /(\b(sleep|benchmark)\s*\(\s*\d+)/i, // Time-based Blind SQL Injection
    /(waitfor\s+delay\s+['"])/i, // MSSQL Time-based SQLi
    /(\bor\s+['"]?1['"]?\s*=\s*['"]?1)/i, // Classic SQLi Tautology (' OR '1'='1)
    /(exec(\s|\+)+(s|x)p\w+)/i, // Stored procedure execution
    /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, // Tags <script> XSS
    /<script\b/i, // Abertura de tag <script
    /javascript\s*:/i, // Scheme javascript:
    /\bon(error|load|mouseover|click|focus|blur)\s*=/i, // Event handlers inline XSS
    /<iframe\b/i, // Injeção de iframe
    /(\.\.\/|\.\.\\)/, // Path traversal
    /("__proto__"|"\$where"|"\$ne"|"\$gt")/i, // Prototype pollution & NoSQL Injection
];

export async function intrusionDetection(req: Request, res: Response, next: NextFunction): Promise<void> {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const userAgent = req.headers['user-agent'] || 'unknown';

    // Sanitiza prototype pollution diretamente no objeto
    if (req.body && typeof req.body === 'object') {
        if (Object.prototype.hasOwnProperty.call(req.body, '__proto__') || Object.prototype.hasOwnProperty.call(req.body, 'constructor')) {
            res.status(403).json({
                error: 'Requisicao bloqueada pelos escudos de seguranca do sistema (Prototype Pollution Detectado).'
            });
            return;
        }
    }

    const targetPayload = JSON.stringify({
        body: req.body,
        query: req.query,
        params: req.params
    });

    for (const pattern of HIGH_CONFIDENCE_WAF_PATTERNS) {
        pattern.lastIndex = 0;
        if (pattern.test(targetPayload)) {
            const auditId = uuidv4();
            const detailsObj = { path: req.path, method: req.method, pattern: pattern.toString() };

            appendLocalAuditLog({
                id: auditId,
                event_type: 'WAF_INTRUSION_BLOCKED',
                ip_address: ip,
                user_agent: userAgent,
                details: detailsObj,
            });

            try {
                await query(
                    `INSERT INTO security_audit_logs (id, event_type, ip_address, user_agent, details)
                     VALUES (?, ?, ?, ?, ?)`,
                    [
                        auditId,
                        'SUSPICIOUS_ACCESS',
                        ip,
                        userAgent,
                        JSON.stringify(detailsObj)
                    ]
                );
            } catch {
                // Fallback local ja gravado acima
            }

            res.status(403).json({
                error: 'Requisicao bloqueada pelos escudos de seguranca do sistema (WAF).'
            });
            return;
        }
    }

    next();
}

