import 'dotenv/config';
import { v4 as uuidv4 } from 'uuid';
import { closePool, exec, query } from './connection.js';
import { createDefaultGroupConfig } from '../BE/config/defaults.js';

async function main() {
  let tenants = await query<any>(`SELECT id, name FROM tenants LIMIT 1`);
  let tenantId: string;

  if (!tenants.length) {
    tenantId = 'demo-tenant-001';
    await exec(
      `INSERT INTO tenants (id, owner_user_id, name, plan_id, subscription_status)
       VALUES (?, 'admin', 'Workspace Demo', 'starter', 'ACTIVE')`,
      [tenantId]
    );
    console.log('[SEED] Tenant demo criado:', tenantId);
  } else {
    tenantId = tenants[0].id;
    console.log('[SEED] Usando tenant existente:', tenantId, tenants[0].name);
  }

  let groups = await query<any>(
    `SELECT id, group_jid, name, config_json FROM whatsapp_groups WHERE tenant_id = ? LIMIT 1`,
    [tenantId]
  );
  let groupJid: string;

  if (!groups.length) {
    groupJid = '120363000000000001@g.us';
    const cfg = createDefaultGroupConfig();
    cfg.x9.enabled = true;
    cfg.greeting.enabled = true;
    cfg.autoResponse.enabled = true;
    cfg.leveling.enabled = true;
    cfg.economy.enabled = true;
    cfg.fun.enabled = true;
    cfg.inactivity.enabled = true;
    cfg.groupRental.enabled = true;

    await exec(
      `INSERT INTO whatsapp_groups (id, tenant_id, group_jid, name, description, participants_count, admins_count, bot_is_admin, bot_role, config_json)
       VALUES (?, ?, ?, 'Grupo VIP Demo', 'Grupo populado automaticamente para testes do sistema.', 42, 3, TRUE, 'ADMIN', ?)`,
      [uuidv4(), tenantId, groupJid, JSON.stringify(cfg)]
    );
    console.log('[SEED] Grupo demo criado:', groupJid);
  } else {
    groupJid = groups[0].group_jid;
    console.log('[SEED] Usando grupo existente:', groupJid, groups[0].name);
  }

  // Garante nome padronizado no grupo demo padrão
  await exec(
    `UPDATE whatsapp_groups SET name = 'Grupo VIP Demo' WHERE group_jid = '120363000000000001@g.us'`
  ).catch(() => {});

  const demoMembers = [
    { jid: '5511999990001@s.whatsapp.net', name: 'Lotus Dev', xp: 450, level: 52, msgs: 1420, wallet: 18500, bank: 45000, role: 8, streak: 155, elo: 1480, wins: 22, losses: 4 },
    { jid: '5511999990002@s.whatsapp.net', name: 'Sora Mod', xp: 210, level: 38, msgs: 980, wallet: 9200, bank: 22000, role: 6, streak: 80, elo: 1350, wins: 15, losses: 5 },
    { jid: '5511999990003@s.whatsapp.net', name: 'Gege Mod', xp: 120, level: 21, msgs: 540, wallet: 4300, bank: 10000, role: 4, streak: 32, elo: 1180, wins: 9, losses: 6 },
    { jid: '5511999990004@s.whatsapp.net', name: 'Rafael Silva', xp: 80, level: 12, msgs: 260, wallet: 1950, bank: 3500, role: 2, streak: 10, elo: 1090, wins: 5, losses: 4 },
    { jid: '5511999990005@s.whatsapp.net', name: 'Lucas Mendes', xp: 35, level: 4, msgs: 85, wallet: 650, bank: 500, role: 0, streak: 2, elo: 980, wins: 1, losses: 3 },
  ];

  // 1. Leveling & Economia & RPG
  for (const m of demoMembers) {
    await exec(
      `INSERT INTO group_user_levels (id, tenant_id, group_jid, member_jid, member_name, xp, level, total_messages, daily_messages, weekly_messages, last_xp_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE member_name = VALUES(member_name), xp = VALUES(xp), level = VALUES(level), total_messages = VALUES(total_messages)`,
      [uuidv4(), tenantId, groupJid, m.jid, m.name, m.xp, m.level, m.msgs, Math.floor(m.msgs / 20), Math.floor(m.msgs / 5)]
    );

    await exec(
      `INSERT INTO group_economy_users (id, tenant_id, group_jid, member_jid, member_name, wallet, bank, energy, job_role_index, job_streak, elo, wins, losses)
       VALUES (?, ?, ?, ?, ?, ?, ?, 100, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE member_name = VALUES(member_name), wallet = VALUES(wallet), bank = VALUES(bank), elo = VALUES(elo)`,
      [uuidv4(), tenantId, groupJid, m.jid, m.name, m.wallet, m.bank, m.role, m.streak, m.elo, m.wins, m.losses]
    );

    await exec(
      `INSERT INTO group_rpg_profiles (id, tenant_id, group_jid, member_jid, hero_class, hp, max_hp, atk, def_stat, dungeon_floor, pet_name, pet_level)
       VALUES (?, ?, ?, ?, 'Cavaleiro', 140, 140, 32, 20, ?, 'Lobo Gélido', 4)
       ON DUPLICATE KEY UPDATE dungeon_floor = VALUES(dungeon_floor)`,
      [uuidv4(), tenantId, groupJid, m.jid, Math.max(1, Math.floor(m.level / 5))]
    );
  }

  // 2. Cofre do grupo
  await exec(
    `INSERT INTO group_economy_vault (id, tenant_id, group_jid, vault_balance, jackpot_balance, lottery_pot)
     VALUES (?, ?, ?, 12500, 8400, 1500)
     ON DUPLICATE KEY UPDATE vault_balance = VALUES(vault_balance), jackpot_balance = VALUES(jackpot_balance)`,
    [uuidv4(), tenantId, groupJid]
  );

  // 3. Ledger de exemplo
  await exec(
    `INSERT INTO group_economy_ledger (id, tenant_id, group_jid, member_jid, tx_type, amount, description)
     VALUES (?, ?, ?, ?, 'daily', 100, 'Recompensa diária demo'),
            (?, ?, ?, ?, 'casino_double', 500, 'Double Branco 5x')`,
    [uuidv4(), tenantId, groupJid, demoMembers[0].jid, uuidv4(), tenantId, groupJid, demoMembers[1].jid]
  );

  // 4. Fazenda (Colheita Feliz)
  await exec(
    `INSERT INTO group_farm_plots (id, tenant_id, group_jid, member_jid, plot_index, crop_id, planted_at, ready_at)
     VALUES (?, ?, ?, ?, 0, 'morango', DATE_SUB(NOW(), INTERVAL 25 MINUTE), DATE_SUB(NOW(), INTERVAL 5 MINUTE))
     ON DUPLICATE KEY UPDATE crop_id = VALUES(crop_id), ready_at = VALUES(ready_at)`,
    [uuidv4(), tenantId, groupJid, demoMembers[0].jid]
  );

  // 5. Auto-respostas customizadas
  await exec(`DELETE FROM group_auto_responses WHERE tenant_id = ? AND group_jid = ?`, [tenantId, groupJid]);
  await exec(
    `INSERT INTO group_auto_responses (id, tenant_id, group_jid, trigger_words_json, match_mode, reply_type, reply_payload, is_active, hit_count)
     VALUES (?, ?, ?, '["pix","chave pix"]', 'contains', 'text', '💳 Para renovar seu plano ou enviar apoio, digite *!menu* ou fale com a administração!', TRUE, 14),
            (?, ?, ?, '["horario","funciona"]', 'contains', 'text', '⏰ O bot funciona 24h por dia com monitoramento ativo!', TRUE, 7)`,
    [uuidv4(), tenantId, groupJid, uuidv4(), tenantId, groupJid]
  );

  // 6. Anotações do grupo
  await exec(
    `INSERT INTO group_notes (id, tenant_id, group_jid, title, content, created_by)
     VALUES (?, ?, ?, 'regras-extras', 'Proibido flood de figurinhas e links não autorizados.', ?),
            (?, ?, ?, 'eventos', 'Todo sábado às 20h tem torneio de Arena PvP valendo 2.000 Gold!', ?)
     ON DUPLICATE KEY UPDATE content = VALUES(content)`,
    [uuidv4(), tenantId, groupJid, demoMembers[0].jid, uuidv4(), tenantId, groupJid, demoMembers[0].jid]
  );

  // 7. Mute, AFK, Relacionamento, Sorteio, Aluguel
  await exec(
    `INSERT INTO group_mutes (id, tenant_id, group_jid, member_jid, reason, muted_by, expires_at)
     VALUES (?, ?, ?, ?, 'Teste de mute automático', ?, DATE_ADD(NOW(), INTERVAL 2 HOUR))
     ON DUPLICATE KEY UPDATE expires_at = VALUES(expires_at)`,
    [uuidv4(), tenantId, groupJid, demoMembers[4].jid, demoMembers[0].jid]
  );

  await exec(
    `INSERT INTO group_afk_users (id, tenant_id, group_jid, member_jid, reason, since_at)
     VALUES (?, ?, ?, ?, 'Estudando para prova', NOW())
     ON DUPLICATE KEY UPDATE reason = VALUES(reason)`,
    [uuidv4(), tenantId, groupJid, demoMembers[3].jid]
  );

  await exec(`DELETE FROM group_relationships WHERE tenant_id = ? AND group_jid = ?`, [tenantId, groupJid]);
  await exec(
    `INSERT INTO group_relationships (id, tenant_id, group_jid, partner_a_jid, partner_b_jid, status, started_at)
     VALUES (?, ?, ?, ?, ?, 'married', NOW())`,
    [uuidv4(), tenantId, groupJid, demoMembers[0].jid, demoMembers[1].jid]
  );

  await exec(`DELETE FROM group_raffles WHERE tenant_id = ? AND group_jid = ?`, [tenantId, groupJid]);
  await exec(
    `INSERT INTO group_raffles (id, tenant_id, group_jid, title, prize, created_by, participants_json, status)
     VALUES (?, ?, ?, 'Sorteio de Inauguração', '5.000 Gold + Cargo VIP', ?, ?, 'open')`,
    [uuidv4(), tenantId, groupJid, demoMembers[0].jid, JSON.stringify([demoMembers[1].jid, demoMembers[2].jid, demoMembers[3].jid])]
  );

  await exec(
    `INSERT INTO group_rentals (id, tenant_id, group_jid, expires_at, status)
     VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY), 'active')
     ON DUPLICATE KEY UPDATE expires_at = VALUES(expires_at), status = 'active'`,
    [uuidv4(), tenantId, groupJid]
  );

  console.log('[SEED] Banco populado com sucesso para testes!');
  await closePool();
}

main().catch(async (err) => {
  console.error('[SEED] Erro:', err);
  await closePool();
  process.exit(1);
});
