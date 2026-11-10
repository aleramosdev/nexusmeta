import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { ensureDatabaseExists, query } from './connection.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function syncInitialDataToMySQL(adminId: string): Promise<void> {
    try {
        const dataDir = path.resolve(process.cwd(), 'data');
        const storageKeys = [
            { key: 'config', file: 'config.json' },
            { key: 'promotions', file: 'promotions.json' },
            { key: 'targets', file: 'targets.json' },
            { key: 'lists', file: 'lists.json' },
            { key: 'group_security_config', file: 'group_security_config.json' },
            { key: 'meta_social_state', file: 'meta_social_state.json' },
            { key: 'meta_wa_compliance', file: 'meta_wa_compliance.json' },
        ];

        for (const item of storageKeys) {
            const filePath = path.join(dataDir, item.file);
            if (fs.existsSync(filePath)) {
                const rawContent = fs.readFileSync(filePath, 'utf-8');
                await query(
                    `INSERT INTO tenant_storage (id, tenant_id, storage_key, payload)
                     VALUES (?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE payload = VALUES(payload)`,
                    [`${adminId}:${item.key}`, adminId, item.key, rawContent]
                );
            }
        }

        // Sincroniza promocoes reais na tabela relacional promotions_catalog
        const promosFile = path.join(dataDir, 'promotions.json');
        if (fs.existsSync(promosFile)) {
            const promos = JSON.parse(fs.readFileSync(promosFile, 'utf-8'));
            if (Array.isArray(promos)) {
                for (const p of promos) {
                    if (!p?.id || !p?.title) continue;
                    await query(
                        `INSERT INTO promotions_catalog (
                            id, tenant_id, title, link, niche, description, custom_template, variations, enabled, posts_count
                         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                         ON DUPLICATE KEY UPDATE
                            title = VALUES(title),
                            link = VALUES(link),
                            niche = VALUES(niche),
                            description = VALUES(description),
                            custom_template = VALUES(custom_template),
                            variations = VALUES(variations),
                            enabled = VALUES(enabled),
                            posts_count = VALUES(posts_count)`,
                        [
                            p.id,
                            adminId,
                            p.title,
                            p.link || '',
                            p.niche || 'Geral',
                            p.description || '',
                            p.customTemplate || '',
                            JSON.stringify(p.variations || []),
                            p.enabled !== false,
                            Number(p.stats?.postsCount || p.sentCount || 0),
                        ]
                    );
                }
            }
        }

        // Sincroniza grupos reais na tabela relacional whatsapp_groups_catalog
        const targetsFile = path.join(dataDir, 'targets.json');
        if (fs.existsSync(targetsFile)) {
            const targets = JSON.parse(fs.readFileSync(targetsFile, 'utf-8'));
            if (Array.isArray(targets)) {
                for (const t of targets) {
                    if (!t?.id || !t?.name) continue;
                    await query(
                        `INSERT INTO whatsapp_groups_catalog (
                            id, tenant_id, name, description, is_read_only, participants_count,
                            owner_phone, i_am_admin, is_owner, source, manual_link,
                            ai_can_post, ai_reason, ai_matched_promotion_id
                         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                         ON DUPLICATE KEY UPDATE
                            name = VALUES(name),
                            description = VALUES(description),
                            is_read_only = VALUES(is_read_only),
                            participants_count = VALUES(participants_count),
                            owner_phone = VALUES(owner_phone),
                            i_am_admin = VALUES(i_am_admin),
                            is_owner = VALUES(is_owner),
                            ai_can_post = VALUES(ai_can_post),
                            ai_reason = VALUES(ai_reason),
                            ai_matched_promotion_id = VALUES(ai_matched_promotion_id)`,
                        [
                            t.id,
                            adminId,
                            String(t.name).slice(0, 250),
                            t.description || '',
                            Boolean(t.isReadOnly),
                            Number(t.participantsCount || 0),
                            t.ownerPhone || null,
                            Boolean(t.iAmAdmin),
                            Boolean(t.isOwner),
                            t.source || 'whatsapp_sync',
                            t.manualLink || null,
                            t.aiClassification?.canPost ?? null,
                            t.aiClassification?.reason || null,
                            t.aiClassification?.matchedPromotionId || null,
                        ]
                    );
                }
            }
        }
    } catch (syncErr: any) {
        console.warn('[DATABASE] Aviso ao sincronizar catalogo inicial:', syncErr?.message || syncErr);
    }
}

export async function runMigrations(): Promise<void> {
    try {
        await ensureDatabaseExists();
        console.log('[DATABASE] Verificando e executando migracoes do MySQL...');
        let schemaSql = '';
        const distSchemaPath = path.join(__dirname, 'schema.sql');
        const srcSchemaPath = path.resolve(process.cwd(), 'src/database/schema.sql');

        if (fs.existsSync(srcSchemaPath)) {
            schemaSql = fs.readFileSync(srcSchemaPath, 'utf8');
        } else if (fs.existsSync(distSchemaPath)) {
            schemaSql = fs.readFileSync(distSchemaPath, 'utf8');
        } else {
            throw new Error('Arquivo schema.sql nao encontrado.');
        }

        // Remove comentarios SQL antes de dividir statements
        const cleanSql = schemaSql
            .split('\n')
            .filter((line) => !line.trim().startsWith('--'))
            .join('\n');

        const statements = cleanSql
            .split(';')
            .map((stmt) => stmt.trim())
            .filter((stmt) => stmt.length > 0);

        for (const statement of statements) {
            await query(statement);
        }

        console.log('[DATABASE] Estrutura de tabelas sincronizada com sucesso.');

        // Migração incremental de colunas para pagamentos abandonados
        try {
            const cols: any[] = await query("SHOW COLUMNS FROM payments LIKE 'abandoned_reminder_sent'");
            if (cols.length === 0) {
                await query("ALTER TABLE payments ADD COLUMN abandoned_reminder_sent BOOLEAN DEFAULT FALSE, ADD COLUMN last_reminder_at TIMESTAMP NULL");
            }
        } catch (migErr: any) {
            console.warn('[DATABASE] Aviso ao migrar colunas de pagamentos abandonados:', migErr?.message || migErr);
        }

        // Garante registro padrao de notificacoes
        const notifs: any[] = await query('SELECT id FROM system_notifications LIMIT 1');
        if (notifs.length === 0) {
            await query(`
                INSERT INTO system_notifications (
                    id, telegram_enabled, discord_enabled, 
                    notify_disconnect, notify_raid_attack, notify_user_lock, notify_queue_finished
                ) VALUES ('default', FALSE, FALSE, TRUE, TRUE, TRUE, TRUE)
            `);
        }

        // Sincroniza o Superhiperadmin Oficial Geral do Sistema
        const adminId = '00000000-0000-4000-8000-000000000001';
        const initialPassword = process.env.ADMIN_INITIAL_PASSWORD || process.env.ADMIN_PASSWORD || 'Ale&Lili1001';
        const initialPhone = process.env.ADMIN_INITIAL_PHONE || '5521991661881';
        const initialName = process.env.ADMIN_INITIAL_NAME || 'Alexandre Ramos';
        const initialEmail = process.env.ADMIN_INITIAL_EMAIL || 'ale.ramos.oliveira@hotmail.com';
        const initialSecondaryEmail = process.env.ADMIN_INITIAL_SECONDARY_EMAIL || 'ale.ramos.oliveira@gmail.com';
        const salt = await bcrypt.genSalt(12);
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
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE, FALSE, FALSE, 'whatsapp')
            ON DUPLICATE KEY UPDATE 
                username = VALUES(username),
                email = VALUES(email),
                secondary_email = VALUES(secondary_email),
                password_hash = VALUES(password_hash),
                phone = VALUES(phone),
                name = VALUES(name),
                role = VALUES(role),
                is_active = TRUE,
                must_change_password = FALSE,
                two_factor_enabled = FALSE,
                locked_until = NULL,
                failed_login_attempts = 0`,
            [adminId, username, email, secondaryEmail, passwordHash, phone, name, role]
        );

        await query(
            `UPDATE users 
             SET password_hash = ?, is_active = TRUE, locked_until = NULL, failed_login_attempts = 0, must_change_password = FALSE, two_factor_enabled = FALSE
             WHERE LOWER(username) IN ('admin', 'superadmin', 'alebypegasus') 
                OR LOWER(email) IN ('ale.ramos.oliveira@hotmail.com', 'ale.ramos.oliveira@gmail.com')
                OR LOWER(COALESCE(secondary_email, '')) IN ('ale.ramos.oliveira@hotmail.com', 'ale.ramos.oliveira@gmail.com')`,
            [passwordHash]
        );

        await syncInitialDataToMySQL(adminId);

        console.log(`[DATABASE] Superhiperadmin principal configurado: ${username} (${email}) - Role: ${role}`);
    } catch (error: any) {
        console.error('[DATABASE] Erro ao executar migracoes:', error?.message || error);
        throw error;
    }
}
