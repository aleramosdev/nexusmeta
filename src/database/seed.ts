import bcrypt from 'bcryptjs';
import { query, testConnection } from './connection.js';

async function seed() {
    const connected = await testConnection();
    if (!connected) {
        console.error('[SEED] Nao foi possivel conectar ao banco de dados MySQL.');
        process.exit(1);
    }

    const args = process.argv.slice(2);
    const username = args[0] || 'admin';
    const password = args[1] || process.env.ADMIN_INITIAL_PASSWORD;
    const phone = args[2] || process.env.ADMIN_INITIAL_PHONE;
    const name = args[3] || process.env.ADMIN_INITIAL_NAME;
    const role = args[4] || process.env.ADMIN_INITIAL_ROLE || 'superhiperadmin';
    const email = args[5] || process.env.ADMIN_INITIAL_EMAIL;
    if (!password || !phone || !name || !email) {
        console.error('[SEED] Informe senha, telefone, nome e email do administrador por argumentos ou variaveis ADMIN_INITIAL_*.');
        process.exit(1);
    }
    const id = '00000000-0000-4000-8000-000000000001';

    try {
        const salt = await bcrypt.genSalt(12);
        const passwordHash = await bcrypt.hash(password, salt);

        await query(
            `INSERT INTO users (id, username, email, password_hash, phone, name, role, is_active, two_factor_enabled)
             VALUES (?, ?, ?, ?, ?, ?, ?, TRUE, FALSE)
             ON DUPLICATE KEY UPDATE
                username = VALUES(username),
                email = VALUES(email),
                password_hash = VALUES(password_hash),
                phone = VALUES(phone),
                name = VALUES(name),
                role = VALUES(role),
                is_active = TRUE`,
            [id, username, email, passwordHash, phone, name, role]
        );

        console.log(`[SEED] Usuario administrativo configurado com sucesso!`);
        console.log(`       ID: ${id}`);
        console.log(`       Usuario: ${username} (${email})`);
        console.log(`       Telefone WhatsApp: ${phone}`);
        console.log(`       Funcao: ${role}`);
        process.exit(0);
    } catch (err: any) {
        console.error('[SEED] Erro ao cadastrar usuario:', err?.message || err);
        process.exit(1);
    }
}

seed();
