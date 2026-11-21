import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import {
  DB_NAME,
  UNIVERSAL_DB_NAME,
  ensureDatabaseExists,
  exec,
  getDialect,
  query,
  universalExec,
  universalQuery,
} from './connection.js';
import { addDaysUtcSql, insertIgnorePrefix, upsertClauseSql } from './adapters/SqlDialectHelper.js';
import { env } from '../BE/config/env.js';
import {
  DEFAULT_AI_KNOWLEDGE_BASE,
  DEFAULT_AI_SYSTEM_PROMPT,
  DEFAULT_GLOBAL_SETTINGS,
} from '../BE/config/defaults.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function sanitizeIdentifier(id: string): string {
  return id.replace(/[^a-zA-Z0-9_]/g, '');
}

async function resetLegacySchemaIfNeeded(): Promise<void> {
  const dialect = getDialect();
  try {
    const tables: any[] =
      dialect === 'sqlite'
        ? await query(`SELECT name AS tbl FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`)
        : await query(`SELECT table_name AS tbl FROM information_schema.tables WHERE table_schema = ?`, [DB_NAME]);

    const hasMeta = tables.some((t) => (t.tbl || t.TABLE_NAME) === 'app_v2_schema_meta');
    if (hasMeta) {
      const rows: any[] = await query(`SELECT version_key FROM app_v2_schema_meta WHERE version_key = 'v2_clean_reset'`);
      if (rows.length > 0) return;
    }

    if (tables.length > 0) {
      console.log('[DATABASE] Limpando tabelas legadas para construcao do novo schema v2...');
      if (dialect === 'sqlite') {
        await exec('PRAGMA foreign_keys = OFF');
      } else {
        await exec('SET FOREIGN_KEY_CHECKS = 0');
      }
      for (const row of tables) {
        const name = sanitizeIdentifier(String(row.tbl || row.TABLE_NAME || ''));
        if (name) {
          await exec(dialect === 'sqlite' ? `DROP TABLE IF EXISTS "${name}"` : `DROP TABLE IF EXISTS \`${name}\``);
        }
      }
      if (dialect === 'sqlite') {
        await exec('PRAGMA foreign_keys = ON');
      } else {
        await exec('SET FOREIGN_KEY_CHECKS = 1');
      }
    }
  } catch (err: any) {
    console.warn('[DATABASE] Aviso ao verificar reset legado:', err?.message || err);
  }
}

async function seedDefaultPlans(): Promise<void> {
  const defaultPlans = [
    {
      id: 'plan-starter',
      name: 'Start Software',
      slug: 'starter',
      description: 'Licença SaaS econômica para 1 a 2 chips próprios. Você conecta seus próprios chips e sua chave API de IA.',
      priceMonthly: 19.9,
      defaultTrialDays: 5,
      maxChips: 2,
      maxGroups: 12,
      maxCommunities: 2,
      aiMonthlyLimit: 0,
      allowGlobalAiKey: false,
      features: [
        'Conecte até 2 Chips WhatsApp próprios (QR ou Código 8 dígitos)',
        'Use sua própria API Gemini / OpenAI / Groq (uso ilimitado direto)',
        'Até 12 Grupos e 2 Comunidades com Staff individual',
        'Moderação Anti-Link, Anti-Flood, Apresentação e Modo Noturno',
        'Acesso ao Banco Universal de Hash & Blacklist Global',
      ],
      sortOrder: 1,
    },
    {
      id: 'plan-pro',
      name: 'Pro Comunidades',
      slug: 'pro',
      description: 'Multi-Chip auto-sustentável + n8n Interno + Webhooks Completos. Chips e APIs por conta do cliente (BYOK).',
      priceMonthly: 39.9,
      defaultTrialDays: 7,
      maxChips: 6,
      maxGroups: 50,
      maxCommunities: 10,
      aiMonthlyLimit: 0,
      allowGlobalAiKey: false,
      features: [
        'Conecte até 6 Chips próprios com Auto-Promoção e Failover',
        'Use suas próprias APIs (Gemini, OpenAI, Groq) sem taxa extra',
        'Até 50 Grupos e 10 Comunidades com Regras & Histórico Automático',
        'Construtor n8n Interno + Webhooks Bidirecionais + Revisão Manual',
        'Banco Universal de Figurinhas/Mídias (0 tokens repetidos)',
      ],
      sortOrder: 2,
    },
    {
      id: 'plan-master',
      name: 'Master Redes',
      slug: 'master',
      description: 'Software completo para grandes redes e agências. Seus próprios chips, suas APIs e automação total.',
      priceMonthly: 69.9,
      defaultTrialDays: 7,
      maxChips: 25,
      maxGroups: 300,
      maxCommunities: 50,
      aiMonthlyLimit: 0,
      allowGlobalAiKey: false,
      features: [
        'Conecte até 25 Chips próprios em Multi-Instância OpenWA',
        'Até 300 Grupos e 50 Comunidades independentes',
        'Workflows n8n ilimitados + Webhooks com logs e Replay + Gateway REST',
        '100% BYOK: cliente gerencia suas próprias APIs e chips sem intermediários',
      ],
      sortOrder: 3,
    },
  ];

  const v3Rows: any[] = await query(
    `SELECT version_key FROM app_v2_schema_meta WHERE version_key = 'v3_byo_software_plans' LIMIT 1`
  ).catch(() => []);
  const shouldForcePlanRefresh = v3Rows.length === 0;

  const dialect = getDialect();
  const ignoreKw = insertIgnorePrefix(dialect);

  for (const p of defaultPlans) {
    if (shouldForcePlanRefresh) {
      const upsert = upsertClauseSql(dialect, ['id'], [
        { column: 'name' },
        { column: 'description' },
        { column: 'price_monthly' },
        { column: 'max_chips' },
        { column: 'max_groups' },
        { column: 'max_communities' },
        { column: 'ai_monthly_limit' },
        { column: 'allow_global_ai_key' },
        { column: 'features_json' },
      ]);
      await exec(
        `INSERT INTO plans (
          id, name, slug, description, price_monthly, currency, default_trial_days,
          max_chips, max_groups, max_communities, ai_monthly_limit, allow_global_ai_key,
          features_json, is_active, sort_order
        ) VALUES (?, ?, ?, ?, ?, 'BRL', ?, ?, ?, ?, ?, ?, ?, 1, ?)
        ${upsert}`,
        [
          p.id,
          p.name,
          p.slug,
          p.description,
          p.priceMonthly,
          p.defaultTrialDays,
          p.maxChips,
          p.maxGroups,
          p.maxCommunities,
          p.aiMonthlyLimit,
          p.allowGlobalAiKey,
          JSON.stringify(p.features),
          p.sortOrder,
        ]
      );
    } else {
      await exec(
        `${ignoreKw} plans (
          id, name, slug, description, price_monthly, currency, default_trial_days,
          max_chips, max_groups, max_communities, ai_monthly_limit, allow_global_ai_key,
          features_json, is_active, sort_order
        ) VALUES (?, ?, ?, ?, ?, 'BRL', ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        [
          p.id,
          p.name,
          p.slug,
          p.description,
          p.priceMonthly,
          p.defaultTrialDays,
          p.maxChips,
          p.maxGroups,
          p.maxCommunities,
          p.aiMonthlyLimit,
          p.allowGlobalAiKey,
          JSON.stringify(p.features),
          p.sortOrder,
        ]
      );
    }
  }

  if (shouldForcePlanRefresh) {
    await exec(`${ignoreKw} app_v2_schema_meta (version_key) VALUES ('v3_byo_software_plans')`);
  }
}

async function seedSuperAdmin(): Promise<void> {
  const dialect = getDialect();
  const adminUserId = '00000000-0000-4000-8000-000000000001';
  const adminTenantId = '00000000-0000-4000-8000-000000000002';

  const existingAdmin = await query<any>(
    `SELECT id FROM users WHERE id = ? OR role = 'SUPER_ADMIN' LIMIT 1`,
    [adminUserId]
  );

  const tenantUpsert = upsertClauseSql(dialect, ['id'], [
    { column: 'subscription_status', expr: `'ACTIVE'` },
    { column: 'plan_id', expr: `'plan-master'` },
  ]);
  const tenYearsIso = addDaysUtcSql(3650);

  await exec(
    `INSERT INTO tenants (
      id, owner_user_id, name, plan_id, subscription_status, trial_days,
      trial_ends_at, current_period_end, auto_renew, payment_gateway,
      ai_system_prompt, ai_knowledge_base, ai_personality,
      ai_split_messages, ai_typing_simulation, global_settings_json
    ) VALUES (?, ?, ?, 'plan-master', 'ACTIVE', 7, NULL, ?, 0, 'manual', ?, ?, 'culto_e_natural', 1, 1, ?)
    ${tenantUpsert}`,
    [
      adminTenantId,
      adminUserId,
      'Administração Master',
      tenYearsIso,
      DEFAULT_AI_SYSTEM_PROMPT,
      DEFAULT_AI_KNOWLEDGE_BASE,
      JSON.stringify(DEFAULT_GLOBAL_SETTINGS),
    ]
  );

  if (existingAdmin.length === 0) {
    const rawInitialPass = env.adminInitialPassword || crypto.randomBytes(12).toString('base64url');
    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(rawInitialPass, salt);

    await exec(
      `INSERT INTO users (
        id, username, email, secondary_email, password_hash, name, phone, role, tenant_id, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'SUPER_ADMIN', ?, 1)`,
      [
        adminUserId,
        env.adminInitialUsername,
        env.adminInitialEmail,
        env.adminInitialSecondaryEmail || null,
        passwordHash,
        env.adminInitialName,
        env.adminInitialPhone || null,
        adminTenantId,
      ]
    );

    if (!env.adminInitialPassword) {
      console.log(
        `[DATABASE] SUPER_ADMIN criado. Defina ADMIN_INITIAL_PASSWORD nas variaveis de ambiente ou use a senha temporaria gerada neste boot: ${rawInitialPass}`
      );
    }
  } else if (env.adminInitialPassword && process.env.FORCE_RESET_ADMIN_PASSWORD === 'true') {
    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(env.adminInitialPassword, salt);
    await exec(`UPDATE users SET password_hash = ? WHERE id = ?`, [passwordHash, existingAdmin[0].id]);
  }

  if (existingAdmin.length > 0 && process.env.FORCE_RESET_ADMIN_2FA === 'true') {
    await exec(
      `UPDATE users
       SET two_factor_enabled = 0, two_factor_method = 'email', login_otp_hash = NULL, login_otp_expires_at = NULL
       WHERE id = ?`,
      [existingAdmin[0].id]
    );
    console.log('[DATABASE] [SECURITY] 2FA do SUPER_ADMIN desativado via FORCE_RESET_ADMIN_2FA=true.');
  }

  const resetTarget = String(process.env.FORCE_RESET_2FA_USER || '')
    .trim()
    .toLowerCase();
  if (resetTarget) {
    await exec(
      `UPDATE users
       SET two_factor_enabled = 0, two_factor_method = 'email', login_otp_hash = NULL, login_otp_expires_at = NULL
       WHERE LOWER(username) = ? OR LOWER(email) = ?`,
      [resetTarget, resetTarget]
    );
    console.log(`[DATABASE] [SECURITY] 2FA desativado via FORCE_RESET_2FA_USER para "${resetTarget}".`);
  }

  console.log(
    `[DATABASE] Usuario Geral (SUPER_ADMIN) pronto: ${env.adminInitialUsername}`
  );
}

function toSqliteColumnDef(def: string): string {
  return def
    .replace(/\bENUM\s*\([^)]+\)/gi, 'TEXT')
    .replace(/\b(BIGINT\s+UNSIGNED|SMALLINT\s+UNSIGNED|BIGINT|INT)\b/gi, 'INTEGER')
    .replace(/\bDECIMAL\s*\([^)]+\)/gi, 'REAL')
    .replace(/\b(LONGTEXT|TEXT|VARCHAR\s*\([^)]+\))/gi, 'TEXT')
    .replace(/\bBOOLEAN\s+NOT\s+NULL\s+DEFAULT\s+TRUE\b/gi, 'INTEGER NOT NULL DEFAULT 1')
    .replace(/\bBOOLEAN\s+NOT\s+NULL\s+DEFAULT\s+FALSE\b/gi, 'INTEGER NOT NULL DEFAULT 0')
    .replace(/\bBOOLEAN\b/gi, 'INTEGER');
}

async function ensureColumn(tableName: string, columnName: string, columnDef: string): Promise<void> {
  const safeTable = sanitizeIdentifier(tableName);
  const safeCol = sanitizeIdentifier(columnName);
  const dialect = getDialect();

  if (dialect === 'sqlite') {
    const cols = await query<any>(`PRAGMA table_info("${safeTable}")`);
    if (!cols.some((c) => String(c.name) === safeCol)) {
      await exec(`ALTER TABLE "${safeTable}" ADD COLUMN "${safeCol}" ${toSqliteColumnDef(columnDef)}`).catch(() => {});
    }
    return;
  }

  const existing = await query<any>(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
    [safeTable, safeCol]
  );
  if (!existing.length) {
    await exec(`ALTER TABLE \`${safeTable}\` ADD COLUMN \`${safeCol}\` ${columnDef}`);
  }
}

async function ensureIndex(tableName: string, indexName: string, columnsSql: string): Promise<void> {
  const safeTable = sanitizeIdentifier(tableName);
  const safeIdx = sanitizeIdentifier(indexName);
  const dialect = getDialect();

  if (dialect === 'sqlite') {
    await exec(`CREATE INDEX IF NOT EXISTS "${safeIdx}" ON "${safeTable}" (${columnsSql})`).catch(() => {});
    return;
  }

  const existing = await query<any>(
    `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`,
    [safeTable, safeIdx]
  );
  if (!existing.length) {
    await exec(`CREATE INDEX \`${safeIdx}\` ON \`${safeTable}\` (${columnsSql})`).catch(() => {});
  }
}

async function applyIncrementalColumns(): Promise<void> {
  if (getDialect() === 'sqlite') {
    // schema.sqlite.sql já nasce completo e idempotente; evita ALTER incompatível em sqlite
    return;
  }
  await ensureColumn('tenants', 'billing_due_day', 'INT NOT NULL DEFAULT 10');
  await ensureColumn('tenants', 'billing_notes', 'TEXT NULL');
  await ensureColumn('tenants', 'ai_name', "VARCHAR(60) NOT NULL DEFAULT 'Gege'");
  await ensureColumn('tenants', 'ai_role_title', "VARCHAR(120) NOT NULL DEFAULT 'seu moderador destemido'");
  await ensureColumn('tenants', 'ai_temperature', 'DECIMAL(3, 2) NOT NULL DEFAULT 0.75');
  await ensureColumn('tenants', 'ai_auto_analyze_media', 'BOOLEAN NOT NULL DEFAULT TRUE');
  await ensureColumn('tenants', 'custom_brand_name', 'VARCHAR(120) NULL');
  await ensureColumn('tenants', 'custom_logo_url', 'LONGTEXT NULL');
  await ensureColumn('tenants', 'alert_whatsapp_phone', 'VARCHAR(40) NULL');
  await ensureColumn('tenants', 'alerts_enabled', 'BOOLEAN NOT NULL DEFAULT TRUE');

  await exec(`ALTER TABLE tenants MODIFY COLUMN gemini_api_key TEXT NULL`).catch(() => {});

  await ensureColumn('users', 'phone2', 'VARCHAR(40) NULL');
  await ensureColumn('users', 'two_factor_enabled', 'BOOLEAN NOT NULL DEFAULT FALSE');
  await ensureColumn('users', 'two_factor_method', "ENUM('email', 'totp') NOT NULL DEFAULT 'email'");
  await ensureColumn('users', 'two_factor_secret', 'VARCHAR(255) NULL');
  await ensureColumn('users', 'login_otp_hash', 'VARCHAR(255) NULL');
  await ensureColumn('users', 'login_otp_expires_at', 'DATETIME NULL');
  await ensureColumn('users', 'token_version', 'INT NOT NULL DEFAULT 1');
  await ensureColumn('users', 'last_login_at', 'DATETIME NULL');
  await ensureColumn('users', 'cpf', 'VARCHAR(20) NULL');
  await ensureColumn('users', 'rg', 'VARCHAR(30) NULL');
  await ensureColumn('users', 'address_street', 'VARCHAR(255) NULL');
  await ensureColumn('users', 'address_number', 'VARCHAR(30) NULL');
  await ensureColumn('users', 'address_complement', 'VARCHAR(120) NULL');
  await ensureColumn('users', 'address_neighborhood', 'VARCHAR(120) NULL');
  await ensureColumn('users', 'address_city', 'VARCHAR(120) NULL');
  await ensureColumn('users', 'address_state', 'VARCHAR(10) NULL');
  await ensureColumn('users', 'address_zip', 'VARCHAR(20) NULL');
  await ensureColumn('users', 'notes', 'TEXT NULL');

  await ensureColumn('communities', 'wa_parent_jid', 'VARCHAR(120) NULL');
  await ensureColumn('communities', 'welcome_veteran_template', 'TEXT NULL');

  await ensureColumn('whatsapp_groups', 'wa_parent_jid', 'VARCHAR(120) NULL');
  await ensureColumn('whatsapp_groups', 'is_community', 'BOOLEAN NOT NULL DEFAULT FALSE');
  await ensureColumn('whatsapp_groups', 'is_community_announce', 'BOOLEAN NOT NULL DEFAULT FALSE');
  await ensureColumn('whatsapp_groups', 'admins_count', 'INT NOT NULL DEFAULT 0');
  await ensureColumn('whatsapp_groups', 'bot_role', "ENUM('OWNER', 'ADMIN', 'MEMBER') NOT NULL DEFAULT 'MEMBER'");
  await ensureColumn('whatsapp_groups', 'is_locked', 'BOOLEAN NOT NULL DEFAULT FALSE');
  await ensureColumn('whatsapp_groups', 'participating_instances_json', 'LONGTEXT NULL');
  await ensureColumn('whatsapp_groups', 'synced_at', 'DATETIME NULL');

  await ensureColumn('webhooks', 'headers_json', 'LONGTEXT NULL');
  await ensureColumn('webhooks', 'retry_count', 'INT NOT NULL DEFAULT 3');
  await ensureColumn('webhooks', 'failure_count', 'INT NOT NULL DEFAULT 0');
  await ensureColumn('webhooks', 'last_status_code', 'INT NULL');
  await ensureColumn('webhooks', 'last_delivery_at', 'DATETIME NULL');

  await ensureColumn('tenant_commands', 'auto_delete_reply_sec', 'INT NOT NULL DEFAULT 0');
  await ensureColumn('tenant_commands', 'cooldown_seconds', 'INT NOT NULL DEFAULT 3');
  await ensureColumn('tenant_commands', 'requires_bot_admin', 'BOOLEAN NOT NULL DEFAULT FALSE');
  await ensureColumn('tenant_commands', 'trigger_mode', "ENUM('PREFIX', 'KEYWORD', 'REGEX') NOT NULL DEFAULT 'PREFIX'");
  await ensureColumn('tenant_commands', 'module_key', "VARCHAR(64) NOT NULL DEFAULT 'core'");
  await ensureColumn('tenant_commands', 'exec_count', 'INT NOT NULL DEFAULT 0');
  await ensureColumn('tenant_commands', 'denied_count', 'INT NOT NULL DEFAULT 0');
  await ensureColumn('tenant_commands', 'last_executed_at', 'DATETIME NULL');

  await exec(
    `CREATE TABLE IF NOT EXISTS tenant_command_tombstones (
      tenant_id VARCHAR(64) NOT NULL,
      command_key VARCHAR(64) NOT NULL,
      deleted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (tenant_id, command_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  ).catch(() => {});

  await ensureColumn('whatsapp_instances', 'daily_limit', 'INT NOT NULL DEFAULT 500');
  await ensureColumn('whatsapp_instances', 'daily_sent_count', 'INT NOT NULL DEFAULT 0');
  await ensureColumn('whatsapp_instances', 'min_delay_ms', 'INT NOT NULL DEFAULT 1800');
  await ensureColumn('whatsapp_instances', 'max_delay_ms', 'INT NOT NULL DEFAULT 4200');
  await ensureColumn('whatsapp_instances', 'auto_sync_on_connect', 'BOOLEAN NOT NULL DEFAULT TRUE');
  await ensureColumn('whatsapp_instances', 'auto_failover', 'BOOLEAN NOT NULL DEFAULT TRUE');
  await ensureColumn('whatsapp_instances', 'warmup_enabled', 'BOOLEAN NOT NULL DEFAULT FALSE');
  await ensureColumn('whatsapp_instances', 'warmup_started_at', 'DATETIME NULL');
  await ensureColumn('whatsapp_instances', 'failover_priority', 'INT NOT NULL DEFAULT 1');
  await ensureColumn('whatsapp_instances', 'notes', 'TEXT NULL');

  await ensureColumn('group_recent_messages', 'sender_jid', 'VARCHAR(120) NULL');
  await ensureColumn('group_recent_messages', 'created_at', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
  await exec(
    `UPDATE group_recent_messages SET created_at = sent_at WHERE created_at IS NULL AND sent_at IS NOT NULL`
  ).catch(() => {});
  await exec(
    `CREATE INDEX idx_recent_msgs_created ON group_recent_messages (tenant_id, group_jid, created_at)`
  ).catch(() => {});
  await exec(
    `CREATE UNIQUE INDEX uniq_recent_msg ON group_recent_messages (tenant_id, group_jid, message_id)`
  ).catch(() => {});

  // Índices compostos para performance e escalabilidade
  await ensureIndex('audit_logs', 'idx_audit_tenant_cat_time', 'tenant_id, category, created_at');
  await ensureIndex('community_members', 'idx_cm_tenant_warns', 'tenant_id, warns_count, last_warn_at');
  await ensureIndex('whatsapp_groups', 'idx_wg_tenant_comm', 'tenant_id, community_id');
  await ensureIndex('group_mutes', 'idx_mutes_active', 'tenant_id, group_jid, expires_at');

  // === Fase 6: Links 0-token, Apresentacoes (REJECTED / ON_HOLD / Forward Admins), DDD & DDI, Multi-IA & Tokens Economizados ===
  await ensureColumn('whatsapp_groups', 'invite_code', 'VARCHAR(64) NULL');
  await ensureColumn('whatsapp_groups', 'invite_url', 'VARCHAR(255) NULL');
  await ensureColumn('whatsapp_groups', 'invite_rotated_at', 'DATETIME NULL');
  await ensureColumn('whatsapp_groups', 'invite_next_rotate_at', 'DATETIME NULL');
  await ensureColumn('whatsapp_groups', 'invite_auto_rotate_hours', 'INT NOT NULL DEFAULT 0');
  await ensureColumn('whatsapp_groups', 'invite_auto_revoke_leak', 'BOOLEAN NOT NULL DEFAULT FALSE');
  await ensureColumn('whatsapp_groups', 'invite_last_reason', 'VARCHAR(255) NULL');

  await exec(
    `ALTER TABLE community_members MODIFY COLUMN presentation_status ENUM('PENDING', 'APPROVED', 'EXEMPT', 'REJECTED', 'ON_HOLD', 'EXPIRED_REMOVED', 'EXPIRED_WARNED') NOT NULL DEFAULT 'PENDING'`
  ).catch(() => {});
  await ensureColumn('community_members', 'last_presentation_text', 'TEXT NULL');
  await ensureColumn('community_members', 'hold_reason', 'VARCHAR(255) NULL');
  await ensureColumn('community_members', 'hold_until', 'DATETIME NULL');
  await ensureColumn('community_members', 'forwarded_to_admins_at', 'DATETIME NULL');
  await ensureColumn('community_members', 'review_note', 'TEXT NULL');
  await ensureColumn('community_members', 'reviewed_by_user_id', 'VARCHAR(64) NULL');
  await ensureColumn('community_members', 'reviewed_at', 'DATETIME NULL');

  await exec(
    `ALTER TABLE blacklist_entries MODIFY COLUMN entry_type ENUM('PHONE', 'DDI_BLOCK', 'DDD_BLOCK', 'WHITELIST_EXCEPTION') NOT NULL DEFAULT 'PHONE'`
  ).catch(() => {});
  await ensureColumn('blacklist_entries', 'ddd_code', 'VARCHAR(8) NULL');

  await ensureColumn('ai_usage_events', 'provider', 'VARCHAR(40) NULL');
  await ensureColumn('ai_usage_events', 'route_id', 'VARCHAR(64) NULL');
  await ensureColumn('ai_usage_events', 'saved_by_cache', 'BOOLEAN NOT NULL DEFAULT FALSE');
  await ensureColumn('ai_usage_events', 'tokens_saved_estimate', 'INT NOT NULL DEFAULT 0');
  await exec(`ALTER TABLE ai_usage_events MODIFY COLUMN model_used VARCHAR(160) NOT NULL`).catch(() => {});

  // === Central de Postagens Automáticas: Álbum Multi-Mídia, Spintax, Menções e Auto-Expiração TTL ===
  await ensureColumn('post_lists', 'pin_duration_hours', 'INT NOT NULL DEFAULT 24');
  await ensureColumn('post_lists', 'mention_mode', "ENUM('none', 'admins', 'all_silent') NOT NULL DEFAULT 'none'");
  await ensureColumn('post_lists', 'auto_delete_after_minutes', 'INT NOT NULL DEFAULT 0');
  await ensureColumn('post_list_items', 'extra_media_json', 'LONGTEXT NULL');
  await ensureColumn(
    'post_list_items',
    'mention_mode_override',
    "ENUM('inherit', 'none', 'admins', 'all_silent') NOT NULL DEFAULT 'inherit'"
  );
  await ensureColumn('post_list_items', 'auto_delete_after_minutes_override', 'INT NULL');
  await ensureColumn('post_list_items', 'spintax_enabled', 'BOOLEAN NOT NULL DEFAULT TRUE');

  // === Super-Upgrade v2: Classificação de Grupos, Trust Score & Denúncias (group_reports) ===
  await ensureColumn('whatsapp_groups', 'group_category', "VARCHAR(32) NOT NULL DEFAULT 'admin_managed'");
  await ensureColumn('whatsapp_groups', 'custom_tags_json', 'TEXT NULL');
  await ensureColumn('community_members', 'trust_score', 'INT NOT NULL DEFAULT 60');
  await ensureIndex('whatsapp_groups', 'idx_wg_tenant_category', 'tenant_id, group_category');
  await exec(
    `CREATE TABLE IF NOT EXISTS group_reports (
      id VARCHAR(64) PRIMARY KEY,
      ticket_code VARCHAR(32) NOT NULL,
      tenant_id VARCHAR(64) NOT NULL,
      group_jid VARCHAR(120) NOT NULL,
      group_name VARCHAR(255) NULL,
      reporter_jid VARCHAR(120) NOT NULL,
      reporter_name VARCHAR(180) NULL,
      reported_jid VARCHAR(120) NULL,
      reported_name VARCHAR(180) NULL,
      reason TEXT NOT NULL,
      message_excerpt TEXT NULL,
      status ENUM('OPEN', 'RESOLVED', 'DISMISSED') NOT NULL DEFAULT 'OPEN',
      resolved_by VARCHAR(180) NULL,
      resolution_note TEXT NULL,
      resolved_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_report_code (tenant_id, ticket_code),
      INDEX idx_reports_group_status (tenant_id, group_jid, status, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  ).catch(() => {});
}

async function ensureUniversalColumn(tableName: string, columnName: string, columnDef: string): Promise<void> {
  const existing = await universalQuery<any>(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
    [tableName, columnName]
  ).catch(() => []);
  if (!existing.length) {
    await universalExec(`ALTER TABLE \`${tableName}\` ADD COLUMN \`${columnName}\` ${columnDef}`).catch(() => {});
  }
}

async function ensureUniversalIndex(tableName: string, indexName: string, columnsSql: string): Promise<void> {
  const existing = await universalQuery<any>(
    `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`,
    [tableName, indexName]
  ).catch(() => []);
  if (!existing.length) {
    await universalExec(`CREATE INDEX \`${indexName}\` ON \`${tableName}\` (${columnsSql})`).catch(() => {});
  }
}

async function migrateNativeHistoryAndPhase6Cleanup(): Promise<void> {
  const existingMeta: any[] = await query(
    `SELECT version_key FROM app_v2_schema_meta WHERE version_key = 'v6_native_group_history_and_0token' LIMIT 1`
  ).catch(() => []);
  if (existingMeta.length > 0) return;

  // Desativa definitivamente autoSendHistoryOnJoin em grupos existentes (substituido pelo Historico Nativo em Grupo)
  const groups: any[] = await query(`SELECT id, config_json FROM whatsapp_groups`).catch(() => []);
  for (const row of groups) {
    try {
      const parsed = JSON.parse(row.config_json || '{}');
      if (parsed && typeof parsed === 'object' && parsed.autoSendHistoryOnJoin !== false) {
        parsed.autoSendHistoryOnJoin = false;
        await exec(`UPDATE whatsapp_groups SET config_json = ? WHERE id = ?`, [JSON.stringify(parsed), row.id]);
      }
    } catch {}
  }

  // Remove comando !historico aposentado
  await exec(`DELETE FROM tenant_commands WHERE command_key = 'historico'`).catch(() => {});
  await exec(`DELETE FROM tenant_command_tombstones WHERE command_key = 'historico'`).catch(() => {});

  await exec(
    `INSERT IGNORE INTO app_v2_schema_meta (version_key) VALUES ('v6_native_group_history_and_0token')`
  ).catch(() => {});
}

async function migrateAutoApproveJoinDefault(): Promise<void> {
  const existingMeta: any[] = await query(
    `SELECT version_key FROM app_v2_schema_meta WHERE version_key = 'v4_auto_approve_join_default' LIMIT 1`
  ).catch(() => []);
  if (existingMeta.length > 0) return;

  const groups: any[] = await query(`SELECT id, config_json FROM whatsapp_groups`).catch(() => []);
  for (const row of groups) {
    try {
      const parsed = JSON.parse(row.config_json || '{}');
      if (parsed && typeof parsed === 'object' && parsed.autoApproveJoinRequests !== true) {
        parsed.autoApproveJoinRequests = true;
        if (!parsed.historyMessagesCount || Number(parsed.historyMessagesCount) === 12) {
          parsed.historyMessagesCount = 25;
        }
        await exec(`UPDATE whatsapp_groups SET config_json = ? WHERE id = ?`, [JSON.stringify(parsed), row.id]);
      }
    } catch {}
  }

  await exec(`INSERT IGNORE INTO app_v2_schema_meta (version_key) VALUES ('v4_auto_approve_join_default')`).catch(() => {});
}

async function runUniversalMigrations(): Promise<void> {
  const dialect = getDialect();
  const fileName = dialect === 'sqlite' ? 'universalSchema.sqlite.sql' : 'universalSchema.sql';
  const srcSchema = path.resolve(process.cwd(), `BD/${fileName}`);
  const distSchema = path.join(__dirname, fileName);
  const schemaPath = fs.existsSync(srcSchema) ? srcSchema : distSchema;

  if (!fs.existsSync(schemaPath)) {
    throw new Error(`Arquivo ${fileName} nao encontrado.`);
  }

  const rawSql = fs.readFileSync(schemaPath, 'utf-8');
  const statements = rawSql
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  for (const stmt of statements) {
    await universalExec(stmt);
  }

  if (dialect === 'mysql') {
    await ensureUniversalColumn('universal_media_hashes', 'dhash_u64', 'BIGINT UNSIGNED NULL');
    await ensureUniversalColumn('universal_media_hashes', 'dhash_prefix', 'SMALLINT UNSIGNED NULL');
    await ensureUniversalIndex('universal_media_hashes', 'idx_umh_dhash_prefix', 'media_type, dhash_prefix');
    await universalExec(
      `ALTER TABLE universal_list_entries MODIFY COLUMN match_type ENUM('PHONE', 'DDI', 'DDD', 'DOMAIN', 'REGEX', 'KEYWORD') NOT NULL`
    ).catch(() => {});
  }

  console.log(`[DATABASE] Banco Universal (${dialect}) pronto: ${dialect === 'sqlite' ? env.sqliteUniversalDbPath : UNIVERSAL_DB_NAME}`);
}

export async function runMigrations(): Promise<void> {
  const dialect = getDialect();
  await ensureDatabaseExists();
  await resetLegacySchemaIfNeeded();

  const fileName = dialect === 'sqlite' ? 'schema.sqlite.sql' : 'schema.sql';
  const srcSchema = path.resolve(process.cwd(), `BD/${fileName}`);
  const distSchema = path.join(__dirname, fileName);
  const schemaPath = fs.existsSync(srcSchema) ? srcSchema : distSchema;

  if (!fs.existsSync(schemaPath)) {
    throw new Error(`Arquivo ${fileName} nao encontrado.`);
  }

  const rawSql = fs.readFileSync(schemaPath, 'utf-8');
  const statements = rawSql
    .split('\n')
    .filter((l) =>!l.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  for (const stmt of statements) {
    await exec(stmt);
  }

  await applyIncrementalColumns();
  await migrateAutoApproveJoinDefault();
  await migrateNativeHistoryAndPhase6Cleanup();

  await exec(
    `${insertIgnorePrefix(dialect)} app_v2_schema_meta (version_key) VALUES ('v2_clean_reset')`
  );

  await runUniversalMigrations();
  await seedDefaultPlans();
  await seedSuperAdmin();
  console.log(`[DATABASE] Migracoes v3 + Banco Universal (${dialect}) concluidas com sucesso.`);
}
