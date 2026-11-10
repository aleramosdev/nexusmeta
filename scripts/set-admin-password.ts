import dotenv from 'dotenv';
dotenv.config();
import bcrypt from 'bcryptjs';
import { query } from '../src/database/connection.js';

async function main() {
  const newPassword = 'Ale&Lili1001';
  console.log(`\n--- REDEFININDO SENHA DO SUPERADMIN PARA: ${newPassword} ---`);

  const salt = await bcrypt.genSalt(12);
  const passwordHash = await bcrypt.hash(newPassword, salt);

  const adminId = '00000000-0000-4000-8000-000000000001';
  const username = 'admin';
  const email = 'ale.ramos.oliveira@hotmail.com';
  const secondaryEmail = 'ale.ramos.oliveira@gmail.com';
  const phone = '5521991661881';
  const name = 'Alexandre Ramos';
  const role = 'superhiperadmin';

  // 1. Atualiza ou insere o Superhiperadmin Oficial
  await query(
    `INSERT INTO users (
        id, username, email, secondary_email, password_hash, phone, name, role, 
        is_active, billing_status, locked_until, failed_login_attempts, must_change_password, two_factor_enabled, two_factor_channel
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE, 'active', NULL, 0, FALSE, FALSE, 'whatsapp')
    ON DUPLICATE KEY UPDATE 
        username = VALUES(username),
        email = VALUES(email),
        secondary_email = VALUES(secondary_email),
        password_hash = VALUES(password_hash),
        phone = VALUES(phone),
        name = VALUES(name),
        role = VALUES(role),
        is_active = TRUE,
        billing_status = 'active',
        locked_until = NULL,
        failed_login_attempts = 0,
        must_change_password = FALSE`,
    [adminId, username, email, secondaryEmail, passwordHash, phone, name, role]
  );

  // 2. Se houver algum outro registro antigo com email secundário ou username Admin, atualiza também
  await query(
    `UPDATE users 
     SET password_hash = ?, is_active = TRUE, billing_status = 'active', locked_until = NULL, failed_login_attempts = 0, must_change_password = FALSE
     WHERE LOWER(username) IN ('admin', 'superadmin', 'alebypegasus') 
        OR LOWER(email) IN ('ale.ramos.oliveira@hotmail.com', 'ale.ramos.oliveira@gmail.com')
        OR LOWER(COALESCE(secondary_email, '')) IN ('ale.ramos.oliveira@hotmail.com', 'ale.ramos.oliveira@gmail.com')`,
    [passwordHash]
  );

  // 3. Verifica no banco
  const users: any[] = await query(`
    SELECT id, username, email, secondary_email, phone, role, is_active, billing_status, locked_until, failed_login_attempts, password_hash
    FROM users
    WHERE LOWER(username) = 'admin' OR LOWER(email) = 'ale.ramos.oliveira@hotmail.com'
  `);

  console.log(`Encontrados ${users.length} usuário(s) correspondente(s):`);
  for (const u of users) {
    const isMatch = await bcrypt.compare(newPassword, u.password_hash);
    console.log(`- ID: ${u.id}`);
    console.log(`  Username: ${u.username}`);
    console.log(`  E-mail: ${u.email}`);
    console.log(`  E-mail Secundário: ${u.secondary_email}`);
    console.log(`  Telefone: ${u.phone}`);
    console.log(`  Role: ${u.role}`);
    console.log(`  Ativo: ${u.is_active} | Billing: ${u.billing_status} | Bloqueado até: ${u.locked_until} | Tentativas Falhas: ${u.failed_login_attempts}`);
    console.log(`  Senha '${newPassword}' confere? ${isMatch ? 'SIM (100% VÁLIDA)' : 'NÃO'}`);
  }

  console.log('\n✅ Senha atualizada e validada com sucesso!\n');
  process.exit(0);
}

main().catch((err) => {
  console.error('Erro fatal ao redefinir senha:', err);
  process.exit(1);
});
