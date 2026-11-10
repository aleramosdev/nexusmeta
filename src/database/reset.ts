import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { ensureDatabaseExists, query } from './connection.js';
import { syncInitialDataToMySQL } from './migrate.js';
import fs from 'node:fs';
import path from 'node:path';

export async function resetDatabase(): Promise<void> {
    console.log('[DATABASE] Garantindo existencia do banco de dados MySQL e iniciando recriacao limpa...');
    await ensureDatabaseExists();

    const tablesToDrop = [
        'two_factor_challenges',
        'password_reset_otps',
        'user_sessions',
        'security_audit_logs',
        'chip_warming_schedules',
        'whatsapp_instances',
        'network_proxies',
        'system_notifications',
        'api_keys',
        'tenant_storage',
        'promotions_catalog',
        'whatsapp_groups_catalog',
        'lgpd_requests_log',
        'users',
    ];

    await query('SET FOREIGN_KEY_CHECKS = 0');
    for (const table of tablesToDrop) {
        try {
            await query(`DROP TABLE IF EXISTS \`${table}\``);
            console.log(`[DATABASE] Tabela '${table}' limpa.`);
        } catch (e: any) {
            console.warn(`[DATABASE] Aviso ao dropar ${table}:`, e?.message || e);
        }
    }
    await query('SET FOREIGN_KEY_CHECKS = 1');

    const schemaPath = path.resolve(process.cwd(), 'src/database/schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');

    const cleanSql = schemaSql
        .split('\n')
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n');

    const statements = cleanSql
        .split(';')
        .map((stmt) => stmt.trim())
        .filter((stmt) => stmt.length > 0);

    for (const stmt of statements) {
        await query(stmt);
    }
    console.log(`[DATABASE] ${statements.length} tabelas recriadas do zero com sucesso.`);

    const adminId = '00000000-0000-4000-8000-000000000001';
    const salt = await bcrypt.genSalt(12);
    const initialPassword = process.env.ADMIN_INITIAL_PASSWORD;
    const initialPhone = process.env.ADMIN_INITIAL_PHONE;
    const initialName = process.env.ADMIN_INITIAL_NAME;
    const initialEmail = process.env.ADMIN_INITIAL_EMAIL;
    const initialSecondaryEmail = process.env.ADMIN_INITIAL_SECONDARY_EMAIL || null;
    if (!initialPassword || !initialPhone || !initialName || !initialEmail) {
        throw new Error('ADMIN_INITIAL_PASSWORD, ADMIN_INITIAL_PHONE, ADMIN_INITIAL_NAME e ADMIN_INITIAL_EMAIL sao obrigatorios para resetar o banco.');
    }
    const passwordHash = await bcrypt.hash(initialPassword, salt);
    const username = 'admin';
    const email = initialEmail;
    const secondaryEmail = initialSecondaryEmail;
    const phone = initialPhone;
    const name = initialName;
    const role = 'superhiperadmin';

    await query(
        `INSERT INTO users (
            id, username, email, secondary_email, password_hash, phone, name, role, 
            is_active, must_change_password, two_factor_enabled, two_factor_channel
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE, FALSE, FALSE, 'whatsapp')`,
        [adminId, username, email, secondaryEmail, passwordHash, phone, name, role]
    );

    console.log('[DATABASE] Superhiperadmin oficial registrado com sucesso:');
    console.log(`           ID: ${adminId}`);
    console.log(`           Usuario: ${username}`);
    console.log(`           Email Principal: ${email}`);
    console.log(`           Telefone: ${phone}`);
    console.log(`           Role: ${role}`);

    await query(
        `INSERT INTO system_notifications (
            id, user_id, telegram_enabled, discord_enabled, 
            notify_disconnect, notify_raid_attack, notify_user_lock, notify_queue_finished
        ) VALUES ('default', ?, FALSE, FALSE, TRUE, TRUE, TRUE, TRUE)`,
        [adminId]
    );

    await syncInitialDataToMySQL(adminId);

    const auditId = uuidv4();
    await query(
        `INSERT INTO security_audit_logs (id, event_type, username, user_id, ip_address, details)
         VALUES (?, 'DATABASE_INITIALIZED', ?, ?, '127.0.0.1', ?)`,
        [auditId, email, adminId, JSON.stringify({ action: 'production_database_created', timestamp: new Date().toISOString() })]
    );

    console.log('[DATABASE] Banco de dados MySQL reconstruido e pronto para producao!');
}

if (process.argv.includes('--run')) {
    resetDatabase()
        .then(() => process.exit(0))
        .catch((err) => {
            console.error('[DATABASE] Falha fatal no reset do banco:', err);
            process.exit(1);
        });
}
