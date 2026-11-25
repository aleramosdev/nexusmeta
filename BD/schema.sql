CREATE TABLE IF NOT EXISTS app_v2_schema_meta (
  version_key VARCHAR(64) PRIMARY KEY,
  applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS plans (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  slug VARCHAR(120) NOT NULL UNIQUE,
  description TEXT,
  price_monthly DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  currency VARCHAR(10) NOT NULL DEFAULT 'BRL',
  default_trial_days INT NOT NULL DEFAULT 7,
  max_chips INT NOT NULL DEFAULT 1,
  max_groups INT NOT NULL DEFAULT 10,
  max_communities INT NOT NULL DEFAULT 2,
  ai_monthly_limit INT NOT NULL DEFAULT 500,
  allow_global_ai_key BOOLEAN NOT NULL DEFAULT TRUE,
  features_json LONGTEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tenants (
  id VARCHAR(64) PRIMARY KEY,
  owner_user_id VARCHAR(64) NOT NULL,
  name VARCHAR(180) NOT NULL,
  plan_id VARCHAR(64) NOT NULL,
  subscription_status ENUM('TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CANCELLED') NOT NULL DEFAULT 'TRIAL',
  trial_days INT NOT NULL DEFAULT 7,
  trial_ends_at DATETIME NULL,
  current_period_end DATETIME NULL,
  auto_renew BOOLEAN NOT NULL DEFAULT TRUE,
  billing_due_day INT NOT NULL DEFAULT 10,
  billing_notes TEXT NULL,
  payment_gateway ENUM('mercadopago', 'paypal', 'manual') NOT NULL DEFAULT 'mercadopago',
  gateway_subscription_id VARCHAR(180) NULL,
  gemini_api_key TEXT NULL,
  ai_name VARCHAR(60) NOT NULL DEFAULT 'Gege',
  ai_role_title VARCHAR(120) NOT NULL DEFAULT 'seu moderador destemido',
  ai_temperature DECIMAL(3, 2) NOT NULL DEFAULT 0.75,
  ai_auto_analyze_media BOOLEAN NOT NULL DEFAULT TRUE,
  ai_usage_month VARCHAR(10) NOT NULL DEFAULT '',
  ai_usage_count INT NOT NULL DEFAULT 0,
  ai_system_prompt LONGTEXT,
  ai_knowledge_base LONGTEXT,
  ai_personality VARCHAR(120) NOT NULL DEFAULT 'culto_e_natural',
  ai_split_messages BOOLEAN NOT NULL DEFAULT TRUE,
  ai_typing_simulation BOOLEAN NOT NULL DEFAULT TRUE,
  global_settings_json LONGTEXT,
  custom_brand_name VARCHAR(120) NULL,
  custom_logo_url LONGTEXT NULL,
  alert_whatsapp_phone VARCHAR(40) NULL,
  alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_tenants_status (subscription_status),
  INDEX idx_tenants_plan (plan_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) PRIMARY KEY,
  username VARCHAR(120) NOT NULL UNIQUE,
  email VARCHAR(180) NOT NULL UNIQUE,
  secondary_email VARCHAR(180) NULL,
  password_hash VARCHAR(255) NOT NULL,
  name VARCHAR(180) NOT NULL,
  phone VARCHAR(40) NULL,
  phone2 VARCHAR(40) NULL,
  cpf VARCHAR(20) NULL,
  rg VARCHAR(30) NULL,
  address_street VARCHAR(255) NULL,
  address_number VARCHAR(30) NULL,
  address_complement VARCHAR(120) NULL,
  address_neighborhood VARCHAR(120) NULL,
  address_city VARCHAR(120) NULL,
  address_state VARCHAR(10) NULL,
  address_zip VARCHAR(20) NULL,
  notes TEXT NULL,
  role ENUM('SUPER_ADMIN', 'TENANT_OWNER', 'TENANT_MODERATOR') NOT NULL DEFAULT 'TENANT_OWNER',
  tenant_id VARCHAR(64) NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  two_factor_method ENUM('email', 'totp') NOT NULL DEFAULT 'email',
  two_factor_secret VARCHAR(255) NULL,
  login_otp_hash VARCHAR(255) NULL,
  login_otp_expires_at DATETIME NULL,
  token_version INT NOT NULL DEFAULT 1,
  last_login_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_tenant (tenant_id),
  INDEX idx_users_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payments (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  plan_id VARCHAR(64) NOT NULL,
  gateway ENUM('mercadopago', 'paypal', 'manual') NOT NULL,
  method ENUM('pix', 'credit_card', 'debit_card', 'subscription', 'manual') NOT NULL,
  external_id VARCHAR(180) NULL,
  status ENUM('pending', 'approved', 'rejected', 'cancelled', 'refunded') NOT NULL DEFAULT 'pending',
  amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  currency VARCHAR(10) NOT NULL DEFAULT 'BRL',
  qr_code LONGTEXT NULL,
  qr_code_base64 LONGTEXT NULL,
  checkout_url TEXT NULL,
  metadata_json LONGTEXT NULL,
  paid_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_payments_tenant (tenant_id),
  INDEX idx_payments_ext (external_id),
  INDEX idx_payments_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS whatsapp_instances (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  phone_number VARCHAR(40) NULL,
  lid VARCHAR(80) NULL,
  role ENUM('PRIMARY', 'WORKER') NOT NULL DEFAULT 'WORKER',
  status ENUM('disconnected', 'connecting', 'qr_ready', 'connected') NOT NULL DEFAULT 'disconnected',
  daily_limit INT NOT NULL DEFAULT 500,
  daily_sent_count INT NOT NULL DEFAULT 0,
  min_delay_ms INT NOT NULL DEFAULT 1800,
  max_delay_ms INT NOT NULL DEFAULT 4200,
  auto_sync_on_connect BOOLEAN NOT NULL DEFAULT TRUE,
  auto_failover BOOLEAN NOT NULL DEFAULT TRUE,
  warmup_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  warmup_started_at DATETIME NULL,
  failover_priority INT NOT NULL DEFAULT 1,
  notes TEXT NULL,
  last_connected_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_instances_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS baileys_auth_state (
  instance_id VARCHAR(64) NOT NULL,
  data_key VARCHAR(180) NOT NULL,
  data_value LONGTEXT NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (instance_id, data_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS jid_mappings (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  lid VARCHAR(120) NULL,
  phone_jid VARCHAR(120) NULL,
  phone_number VARCHAR(40) NULL,
  push_name VARCHAR(180) NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_tenant_lid (tenant_id, lid),
  INDEX idx_jid_phone (tenant_id, phone_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS communities (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  wa_parent_jid VARCHAR(120) NULL,
  name VARCHAR(180) NOT NULL,
  description TEXT NULL,
  admin_group_jid VARCHAR(120) NULL,
  admin_group_name VARCHAR(180) NULL,
  welcome_veteran_template LONGTEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_communities_tenant (tenant_id),
  INDEX idx_communities_wa_parent (tenant_id, wa_parent_jid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS whatsapp_groups (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  community_id VARCHAR(64) NULL,
  wa_parent_jid VARCHAR(120) NULL,
  is_community BOOLEAN NOT NULL DEFAULT FALSE,
  is_community_announce BOOLEAN NOT NULL DEFAULT FALSE,
  name VARCHAR(255) NOT NULL,
  description LONGTEXT NULL,
  participants_count INT NOT NULL DEFAULT 0,
  admins_count INT NOT NULL DEFAULT 0,
  assigned_instance_id VARCHAR(64) NULL,
  bot_is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  bot_role ENUM('OWNER', 'ADMIN', 'MEMBER') NOT NULL DEFAULT 'MEMBER',
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  participating_instances_json LONGTEXT NULL,
  synced_at DATETIME NULL,
  admin_group_jid_override VARCHAR(120) NULL,
  config_json LONGTEXT NOT NULL,
  last_night_state ENUM('open', 'closed') NULL,
  last_night_action_at DATETIME NULL,
  invite_code VARCHAR(64) NULL,
  invite_url VARCHAR(255) NULL,
  invite_rotated_at DATETIME NULL,
  invite_next_rotate_at DATETIME NULL,
  invite_auto_rotate_hours INT NOT NULL DEFAULT 0,
  invite_auto_revoke_leak BOOLEAN NOT NULL DEFAULT FALSE,
  invite_last_reason VARCHAR(255) NULL,
  group_category VARCHAR(32) NOT NULL DEFAULT 'admin_managed',
  custom_tags_json TEXT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_tenant_group (tenant_id, group_jid),
  INDEX idx_groups_community (community_id),
  INDEX idx_groups_wa_parent (tenant_id, wa_parent_jid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS community_members (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  community_id VARCHAR(64) NULL,
  group_jid VARCHAR(120) NOT NULL,
  member_jid VARCHAR(120) NOT NULL,
  member_phone VARCHAR(40) NULL,
  member_name VARCHAR(180) NULL,
  presentation_status ENUM('PENDING', 'APPROVED', 'EXEMPT', 'REJECTED', 'ON_HOLD', 'EXPIRED_REMOVED', 'EXPIRED_WARNED') NOT NULL DEFAULT 'PENDING',
  joined_at DATETIME NOT NULL,
  deadline_at DATETIME NULL,
  pv_warning_sent_at DATETIME NULL,
  midway_reminder_sent_at DATETIME NULL,
  approved_at DATETIME NULL,
  approved_by VARCHAR(120) NULL,
  presentation_text TEXT NULL,
  last_presentation_text TEXT NULL,
  hold_reason VARCHAR(255) NULL,
  hold_until DATETIME NULL,
  forwarded_to_admins_at DATETIME NULL,
  review_note TEXT NULL,
  reviewed_by_user_id VARCHAR(64) NULL,
  reviewed_at DATETIME NULL,
  warns_count INT NOT NULL DEFAULT 0,
  last_warn_at DATETIME NULL,
  trust_score INT NOT NULL DEFAULT 60,
  UNIQUE KEY uniq_member_group (tenant_id, group_jid, member_jid),
  INDEX idx_members_status (tenant_id, presentation_status, deadline_at),
  INDEX idx_members_phone (tenant_id, community_id, member_phone)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS blacklist_entries (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  scope ENUM('GLOBAL', 'COMMUNITY', 'GROUP') NOT NULL DEFAULT 'GLOBAL',
  target_scope_id VARCHAR(120) NULL,
  entry_type ENUM('PHONE', 'DDI_BLOCK', 'DDD_BLOCK', 'WHITELIST_EXCEPTION') NOT NULL DEFAULT 'PHONE',
  phone_or_ddi VARCHAR(60) NOT NULL,
  ddd_code VARCHAR(8) NULL,
  lid VARCHAR(120) NULL,
  reason TEXT NULL,
  added_by VARCHAR(120) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_blacklist_tenant (tenant_id, entry_type, phone_or_ddi)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_chat_memory (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  sender_jid VARCHAR(120) NULL,
  sender_name VARCHAR(180) NULL,
  role ENUM('user', 'model', 'system') NOT NULL,
  message_text LONGTEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_memory_group (tenant_id, group_jid, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NULL,
  instance_id VARCHAR(64) NULL,
  category VARCHAR(40) NOT NULL,
  severity ENUM('info', 'warn', 'action', 'error') NOT NULL DEFAULT 'info',
  group_jid VARCHAR(120) NULL,
  group_name VARCHAR(255) NULL,
  actor_jid VARCHAR(120) NULL,
  actor_name VARCHAR(180) NULL,
  target_jid VARCHAR(120) NULL,
  target_name VARCHAR(180) NULL,
  title VARCHAR(255) NOT NULL,
  action_taken VARCHAR(120) NULL,
  details_json LONGTEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_logs_tenant_time (tenant_id, created_at),
  INDEX idx_logs_category (category, severity)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS webhooks (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  url TEXT NOT NULL,
  secret VARCHAR(255) NULL,
  headers_json LONGTEXT NULL,
  events_json TEXT NOT NULL,
  retry_count INT NOT NULL DEFAULT 3,
  failure_count INT NOT NULL DEFAULT 0,
  last_status_code INT NULL,
  last_delivery_at DATETIME NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_webhooks_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id VARCHAR(64) PRIMARY KEY,
  webhook_id VARCHAR(64) NOT NULL,
  tenant_id VARCHAR(64) NOT NULL,
  event_name VARCHAR(80) NOT NULL,
  payload_json LONGTEXT NOT NULL,
  status_code INT NULL,
  response_body TEXT NULL,
  duration_ms INT NOT NULL DEFAULT 0,
  attempt INT NOT NULL DEFAULT 1,
  success BOOLEAN NOT NULL DEFAULT FALSE,
  error_message TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_wh_deliv_tenant (tenant_id, created_at),
  INDEX idx_wh_deliv_hook (webhook_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS inbound_webhooks (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  endpoint_key VARCHAR(64) NOT NULL UNIQUE,
  secret_hash VARCHAR(255) NOT NULL,
  target_action ENUM('trigger_workflow', 'send_message', 'broadcast_admins') NOT NULL DEFAULT 'trigger_workflow',
  target_workflow_id VARCHAR(64) NULL,
  target_group_jid VARCHAR(120) NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  hit_count INT NOT NULL DEFAULT 0,
  last_hit_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_in_wh_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tenant_api_credentials (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  provider VARCHAR(40) NOT NULL,
  label VARCHAR(120) NOT NULL,
  encrypted_key LONGTEXT NOT NULL,
  key_hash VARCHAR(128) NOT NULL,
  key_preview VARCHAR(64) NOT NULL,
  metadata_json LONGTEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_verified_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_tenant_provider_label (tenant_id, provider, label),
  INDEX idx_creds_tenant_provider (tenant_id, provider, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS automation_workflows (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  name VARCHAR(160) NOT NULL,
  description TEXT NULL,
  trigger_type VARCHAR(64) NOT NULL,
  nodes_json LONGTEXT NOT NULL,
  edges_json LONGTEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  execution_count INT NOT NULL DEFAULT 0,
  last_executed_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_wf_tenant_active (tenant_id, is_active, trigger_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS automation_executions (
  id VARCHAR(64) PRIMARY KEY,
  workflow_id VARCHAR(64) NOT NULL,
  tenant_id VARCHAR(64) NOT NULL,
  trigger_type VARCHAR(64) NOT NULL,
  status ENUM('running', 'success', 'error') NOT NULL DEFAULT 'running',
  trigger_payload_json LONGTEXT NULL,
  node_logs_json LONGTEXT NULL,
  error_message TEXT NULL,
  duration_ms INT NOT NULL DEFAULT 0,
  started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  finished_at DATETIME NULL,
  INDEX idx_wf_exec_tenant (tenant_id, started_at),
  INDEX idx_wf_exec_wf (workflow_id, started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_recent_messages (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  message_id VARCHAR(120) NULL,
  sender_jid VARCHAR(120) NULL,
  sender_name VARCHAR(180) NOT NULL,
  message_type VARCHAR(32) NOT NULL DEFAULT 'text',
  message_text TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_recent_msg (tenant_id, group_jid, message_id),
  INDEX idx_recent_msgs (tenant_id, group_jid, sent_at),
  INDEX idx_recent_msgs_created (tenant_id, group_jid, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS api_keys (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  key_hash VARCHAR(255) NOT NULL,
  key_prefix VARCHAR(32) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_used_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_apikeys_tenant (tenant_id),
  INDEX idx_apikeys_prefix (key_prefix)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tenant_commands (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  command_key VARCHAR(64) NOT NULL,
  trigger_name VARCHAR(64) NOT NULL,
  aliases_json TEXT NULL,
  prefix VARCHAR(8) NOT NULL DEFAULT '!',
  permission ENUM('ALL', 'ADMINS', 'OWNER') NOT NULL DEFAULT 'ADMINS',
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  delete_trigger_msg BOOLEAN NOT NULL DEFAULT FALSE,
  auto_delete_reply_sec INT NOT NULL DEFAULT 0,
  cooldown_seconds INT NOT NULL DEFAULT 3,
  requires_bot_admin BOOLEAN NOT NULL DEFAULT FALSE,
  trigger_mode ENUM('PREFIX', 'KEYWORD', 'REGEX') NOT NULL DEFAULT 'PREFIX',
  description VARCHAR(255) NOT NULL DEFAULT '',
  custom_reply LONGTEXT NULL,
  category VARCHAR(40) NOT NULL DEFAULT 'geral',
  module_key VARCHAR(64) NOT NULL DEFAULT 'core',
  exec_count INT NOT NULL DEFAULT 0,
  denied_count INT NOT NULL DEFAULT 0,
  last_executed_at DATETIME NULL,
  is_system BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_tenant_cmd_key (tenant_id, command_key, trigger_name),
  INDEX idx_cmds_tenant (tenant_id, is_enabled)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tenant_command_tombstones (
  tenant_id VARCHAR(64) NOT NULL,
  command_key VARCHAR(64) NOT NULL,
  deleted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, command_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  token_hash VARCHAR(128) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_reset_user (user_id, expires_at),
  INDEX idx_reset_hash (token_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_knowledge_docs (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NULL,
  title VARCHAR(180) NOT NULL,
  content LONGTEXT NOT NULL,
  char_count INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_rag_tenant_group (tenant_id, is_active, group_jid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS scheduled_messages (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  instance_id VARCHAR(64) NULL,
  group_jid VARCHAR(120) NOT NULL,
  title VARCHAR(160) NOT NULL,
  message_type ENUM('text', 'poll') NOT NULL DEFAULT 'text',
  message_text LONGTEXT NOT NULL,
  poll_options_json TEXT NULL,
  poll_selectable_count INT NOT NULL DEFAULT 1,
  schedule_time VARCHAR(10) NOT NULL DEFAULT '09:00',
  weekdays_json VARCHAR(64) NOT NULL DEFAULT '[1,2,3,4,5]',
  timezone VARCHAR(80) NOT NULL DEFAULT 'America/Sao_Paulo',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_sent_date VARCHAR(20) NULL,
  last_sent_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_sched_tenant_active (tenant_id, is_active, schedule_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS member_engagement (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  member_jid VARCHAR(120) NOT NULL,
  member_name VARCHAR(180) NULL,
  message_count INT NOT NULL DEFAULT 0,
  last_message_at DATETIME NOT NULL,
  first_seen_at DATETIME NOT NULL,
  UNIQUE KEY uniq_eng_member (tenant_id, group_jid, member_jid),
  INDEX idx_eng_group_count (tenant_id, group_jid, message_count),
  INDEX idx_eng_group_last (tenant_id, group_jid, last_message_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================================
-- MÓDULOS AVANÇADOS DE GRUPOS: Mutes, Auto-Respostas, Sticker-Cmd, AFK, Notas,
-- Leveling, Economia Gold, Cassino, Fazenda, RPG, Relacionamento, Aluguel
-- =====================================================================

CREATE TABLE IF NOT EXISTS group_mutes (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  member_jid VARCHAR(120) NOT NULL,
  reason VARCHAR(255) NULL,
  muted_by VARCHAR(120) NULL,
  expires_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_group_mute (tenant_id, group_jid, member_jid),
  INDEX idx_mute_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_auto_responses (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL DEFAULT '*',
  trigger_words_json LONGTEXT NOT NULL,
  match_mode ENUM('contains', 'exact', 'starts_with') NOT NULL DEFAULT 'contains',
  reply_type ENUM('text', 'audio', 'sticker', 'image', 'video') NOT NULL DEFAULT 'text',
  reply_payload LONGTEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  hit_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ar_tenant_group (tenant_id, group_jid, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_sticker_commands (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL DEFAULT '*',
  sha256 VARCHAR(128) NOT NULL,
  command_text VARCHAR(255) NOT NULL,
  created_by VARCHAR(120) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_sticker_cmd (tenant_id, group_jid, sha256)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_afk_users (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  member_jid VARCHAR(120) NOT NULL,
  reason VARCHAR(255) NULL,
  since_at DATETIME NOT NULL,
  UNIQUE KEY uniq_afk_member (tenant_id, group_jid, member_jid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_notes (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  title VARCHAR(120) NOT NULL,
  content LONGTEXT NOT NULL,
  created_by VARCHAR(120) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_group_note (tenant_id, group_jid, title)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_user_levels (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  member_jid VARCHAR(120) NOT NULL,
  member_name VARCHAR(180) NULL,
  xp BIGINT NOT NULL DEFAULT 0,
  level INT NOT NULL DEFAULT 1,
  total_messages INT NOT NULL DEFAULT 0,
  daily_messages INT NOT NULL DEFAULT 0,
  weekly_messages INT NOT NULL DEFAULT 0,
  last_xp_at DATETIME NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_lvl_member (tenant_id, group_jid, member_jid),
  INDEX idx_lvl_rank (tenant_id, group_jid, xp)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_economy_users (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  member_jid VARCHAR(120) NOT NULL,
  member_name VARCHAR(180) NULL,
  wallet BIGINT NOT NULL DEFAULT 0,
  bank BIGINT NOT NULL DEFAULT 0,
  energy INT NOT NULL DEFAULT 100,
  shield_until DATETIME NULL,
  xp_boost_multiplier DECIMAL(4, 2) NOT NULL DEFAULT 1.00,
  xp_boost_until DATETIME NULL,
  job_role_index INT NOT NULL DEFAULT 0,
  job_streak INT NOT NULL DEFAULT 0,
  last_daily_at DATETIME NULL,
  last_work_at DATETIME NULL,
  last_mine_at DATETIME NULL,
  last_fish_at DATETIME NULL,
  last_rob_at DATETIME NULL,
  faucet_today BIGINT NOT NULL DEFAULT 0,
  faucet_date VARCHAR(20) NULL,
  elo INT NOT NULL DEFAULT 1000,
  wins INT NOT NULL DEFAULT 0,
  losses INT NOT NULL DEFAULT 0,
  achievements_json LONGTEXT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_eco_member (tenant_id, group_jid, member_jid),
  INDEX idx_eco_rich (tenant_id, group_jid, wallet, bank)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_economy_vault (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  vault_balance BIGINT NOT NULL DEFAULT 0,
  jackpot_balance BIGINT NOT NULL DEFAULT 0,
  lottery_pot BIGINT NOT NULL DEFAULT 0,
  lottery_tickets_json LONGTEXT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_eco_vault (tenant_id, group_jid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_economy_ledger (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  member_jid VARCHAR(120) NOT NULL,
  tx_type VARCHAR(64) NOT NULL,
  amount BIGINT NOT NULL,
  description VARCHAR(255) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ledger_member (tenant_id, group_jid, member_jid, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_economy_loans (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  member_jid VARCHAR(120) NOT NULL,
  principal BIGINT NOT NULL,
  total_due BIGINT NOT NULL,
  due_at DATETIME NOT NULL,
  status ENUM('active', 'paid', 'defaulted') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_loans_member (tenant_id, group_jid, member_jid, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_economy_investments (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  member_jid VARCHAR(120) NOT NULL,
  amount BIGINT NOT NULL,
  invested_at DATETIME NOT NULL,
  last_yield_at DATETIME NOT NULL,
  UNIQUE KEY uniq_invest_member (tenant_id, group_jid, member_jid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_economy_inventory (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  member_jid VARCHAR(120) NOT NULL,
  item_id VARCHAR(80) NOT NULL,
  item_name VARCHAR(120) NOT NULL,
  category VARCHAR(40) NOT NULL DEFAULT 'misc',
  quantity INT NOT NULL DEFAULT 1,
  durability INT NOT NULL DEFAULT 100,
  UNIQUE KEY uniq_inv_item (tenant_id, group_jid, member_jid, item_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_economy_market (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  seller_jid VARCHAR(120) NOT NULL,
  item_id VARCHAR(80) NOT NULL,
  item_name VARCHAR(120) NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  price BIGINT NOT NULL,
  status ENUM('active', 'sold', 'cancelled') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_market_group (tenant_id, group_jid, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_farm_plots (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  member_jid VARCHAR(120) NOT NULL,
  plot_index INT NOT NULL DEFAULT 0,
  crop_id VARCHAR(64) NOT NULL,
  planted_at DATETIME NOT NULL,
  ready_at DATETIME NOT NULL,
  UNIQUE KEY uniq_farm_plot (tenant_id, group_jid, member_jid, plot_index)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_rpg_profiles (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  member_jid VARCHAR(120) NOT NULL,
  hero_class VARCHAR(64) NOT NULL DEFAULT 'Guerreiro',
  hp INT NOT NULL DEFAULT 100,
  max_hp INT NOT NULL DEFAULT 100,
  atk INT NOT NULL DEFAULT 15,
  def_stat INT NOT NULL DEFAULT 10,
  dungeon_floor INT NOT NULL DEFAULT 1,
  pet_name VARCHAR(80) NULL,
  pet_level INT NOT NULL DEFAULT 1,
  UNIQUE KEY uniq_rpg_member (tenant_id, group_jid, member_jid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_relationships (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  partner_a_jid VARCHAR(120) NOT NULL,
  partner_b_jid VARCHAR(120) NOT NULL,
  status ENUM('dating', 'married', 'pending') NOT NULL DEFAULT 'pending',
  started_at DATETIME NOT NULL,
  INDEX idx_rel_group (tenant_id, group_jid, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_raffles (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  title VARCHAR(180) NOT NULL,
  prize VARCHAR(255) NOT NULL,
  created_by VARCHAR(120) NOT NULL,
  participants_json LONGTEXT NOT NULL,
  winner_jid VARCHAR(120) NULL,
  status ENUM('open', 'drawn', 'cancelled') NOT NULL DEFAULT 'open',
  ends_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_raffle_group (tenant_id, group_jid, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_game_sessions (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  game_type VARCHAR(40) NOT NULL,
  player_jid VARCHAR(120) NULL,
  state_json LONGTEXT NOT NULL,
  status ENUM('active', 'finished') NOT NULL DEFAULT 'active',
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_game_active (tenant_id, group_jid, game_type, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_rentals (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  expires_at DATETIME NOT NULL,
  status ENUM('active', 'grace', 'expired') NOT NULL DEFAULT 'active',
  last_payment_id VARCHAR(120) NULL,
  notified_expiring BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_rental_group (tenant_id, group_jid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- === JWT Refresh Tokens, Revogação JTI & OAuth 2.0 / OIDC Completo ===
CREATE TABLE IF NOT EXISTS jwt_refresh_tokens (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  family_id VARCHAR(64) NOT NULL,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  jti VARCHAR(64) NOT NULL,
  user_agent VARCHAR(255) NULL,
  ip_address VARCHAR(64) NULL,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  replaced_by_id VARCHAR(64) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_refresh_user (user_id, revoked_at),
  INDEX idx_refresh_family (family_id),
  INDEX idx_refresh_exp (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS jwt_revoked_tokens (
  jti VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NULL,
  reason VARCHAR(120) NULL,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_revoked_exp (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS oauth_accounts (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  provider VARCHAR(40) NOT NULL,
  provider_user_id VARCHAR(180) NOT NULL,
  provider_email VARCHAR(180) NULL,
  profile_json LONGTEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_oauth_provider_sub (provider, provider_user_id),
  INDEX idx_oauth_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS oauth_states (
  state VARCHAR(128) PRIMARY KEY,
  provider VARCHAR(40) NOT NULL,
  code_verifier VARCHAR(255) NOT NULL,
  nonce VARCHAR(128) NOT NULL,
  link_user_id VARCHAR(64) NULL,
  redirect_after VARCHAR(512) NULL,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_oauth_state_exp (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS oauth_clients (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  client_id VARCHAR(128) NOT NULL UNIQUE,
  client_secret_hash VARCHAR(255) NOT NULL,
  name VARCHAR(120) NOT NULL,
  redirect_uris_json LONGTEXT NOT NULL,
  scopes VARCHAR(512) NOT NULL DEFAULT 'openid profile email groups:read messages:send',
  grant_types VARCHAR(255) NOT NULL DEFAULT 'authorization_code client_credentials refresh_token',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_oauth_client_tenant (tenant_id, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS oauth_authorization_codes (
  code_hash VARCHAR(128) PRIMARY KEY,
  client_id VARCHAR(128) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  redirect_uri VARCHAR(512) NOT NULL,
  scope VARCHAR(512) NOT NULL,
  code_challenge VARCHAR(255) NULL,
  code_challenge_method VARCHAR(20) NULL,
  nonce VARCHAR(128) NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_oauth_code_exp (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS security_events (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NULL,
  user_id VARCHAR(64) NULL,
  event_type VARCHAR(80) NOT NULL,
  severity ENUM('low', 'medium', 'high', 'critical') NOT NULL DEFAULT 'medium',
  ip_address VARCHAR(64) NULL,
  user_agent VARCHAR(255) NULL,
  details_json LONGTEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_sec_events_type_time (event_type, created_at),
  INDEX idx_sec_events_tenant (tenant_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS config_snapshots (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  target_type ENUM('group', 'community') NOT NULL,
  target_id VARCHAR(64) NOT NULL,
  target_name VARCHAR(200) NOT NULL,
  actor_name VARCHAR(120) NOT NULL,
  reason VARCHAR(200) NOT NULL,
  tone_label VARCHAR(100) NULL,
  previous_comm_description TEXT NULL,
  items_json LONGTEXT NOT NULL,
  applied_keys_json TEXT NULL,
  rolled_back_at DATETIME NULL,
  rolled_back_by VARCHAR(120) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_cfg_snap_tenant_target (tenant_id, target_type, target_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_usage_events (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  feature VARCHAR(40) NOT NULL,
  provider VARCHAR(40) NULL,
  route_id VARCHAR(64) NULL,
  model_used VARCHAR(160) NOT NULL,
  key_source VARCHAR(30) NOT NULL DEFAULT 'tenant_byok',
  group_jid VARCHAR(128) NULL,
  prompt_chars INT NOT NULL DEFAULT 0,
  reply_chars INT NOT NULL DEFAULT 0,
  estimated_tokens INT NOT NULL DEFAULT 0,
  estimated_cost_usd DECIMAL(10, 6) NOT NULL DEFAULT 0,
  saved_by_cache BOOLEAN NOT NULL DEFAULT FALSE,
  tokens_saved_estimate INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ai_usage_tenant_time (tenant_id, created_at),
  INDEX idx_ai_usage_feature (tenant_id, feature)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tenant_ai_routes (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  priority_order INT NOT NULL DEFAULT 1,
  provider VARCHAR(40) NOT NULL,
  credential_id VARCHAR(64) NULL,
  model_id VARCHAR(160) NOT NULL,
  tier ENUM('free', 'paid') NOT NULL DEFAULT 'free',
  modality_scope ENUM('all', 'text', 'vision', 'audio', 'json') NOT NULL DEFAULT 'all',
  custom_base_url VARCHAR(512) NULL,
  label VARCHAR(120) NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  cooldown_until DATETIME NULL,
  last_error VARCHAR(512) NULL,
  last_latency_ms INT NULL,
  total_requests INT NOT NULL DEFAULT 0,
  total_failures INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_ai_routes_tenant_priority (tenant_id, is_enabled, priority_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS outbound_queue_jobs (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  instance_id VARCHAR(64) NOT NULL,
  target_jid VARCHAR(128) NOT NULL,
  job_type VARCHAR(40) NOT NULL DEFAULT 'text',
  payload_json LONGTEXT NOT NULL,
  status ENUM('pending', 'processing', 'completed', 'failed') NOT NULL DEFAULT 'pending',
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 3,
  last_error TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_out_queue_status (status, created_at),
  INDEX idx_out_queue_inst (instance_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================================
-- CENTRAL DE POSTAGENS AUTOMÁTICAS & ESTÚDIO IA
-- =====================================================================

CREATE TABLE IF NOT EXISTS post_media_assets (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  media_type ENUM('image', 'video', 'audio', 'document', 'sticker') NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  size_bytes INT NOT NULL,
  original_size_bytes INT NOT NULL,
  width INT NULL,
  height INT NULL,
  sha256 VARCHAR(128) NOT NULL,
  binary_data LONGBLOB NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_pma_tenant_time (tenant_id, created_at),
  INDEX idx_pma_tenant_hash (tenant_id, sha256)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS post_lists (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  name VARCHAR(160) NOT NULL,
  description TEXT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'geral',
  status ENUM('draft', 'active', 'paused', 'completed', 'archived') NOT NULL DEFAULT 'active',
  target_scope ENUM('selected_groups', 'community', 'all_bot_groups') NOT NULL DEFAULT 'selected_groups',
  target_community_id VARCHAR(64) NULL,
  target_group_jids_json LONGTEXT NOT NULL,
  exclude_group_jids_json LONGTEXT NULL,
  rotation_mode ENUM('sequential', 'random_shuffle', 'single_pass') NOT NULL DEFAULT 'sequential',
  loop_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  current_item_index INT NOT NULL DEFAULT 0,
  items_per_run INT NOT NULL DEFAULT 1,
  schedule_mode ENUM('fixed_times', 'interval', 'manual_only') NOT NULL DEFAULT 'fixed_times',
  schedule_times_json TEXT NOT NULL,
  interval_minutes INT NOT NULL DEFAULT 180,
  weekdays_json VARCHAR(64) NOT NULL DEFAULT '[0,1,2,3,4,5,6]',
  timezone VARCHAR(80) NOT NULL DEFAULT 'America/Sao_Paulo',
  active_window_start VARCHAR(8) NOT NULL DEFAULT '08:00',
  active_window_end VARCHAR(8) NOT NULL DEFAULT '22:00',
  starts_at DATETIME NULL,
  ends_at DATETIME NULL,
  next_run_at DATETIME NULL,
  last_run_at DATETIME NULL,
  last_run_slot_key VARCHAR(80) NULL,
  chip_strategy ENUM('tenant_circulation', 'round_robin_list', 'pinned_instance') NOT NULL DEFAULT 'tenant_circulation',
  pinned_instance_id VARCHAR(64) NULL,
  chip_rr_cursor INT NOT NULL DEFAULT 0,
  inter_group_delay_min_sec INT NOT NULL DEFAULT 8,
  inter_group_delay_max_sec INT NOT NULL DEFAULT 24,
  simulate_typing BOOLEAN NOT NULL DEFAULT TRUE,
  cleanup_previous_post BOOLEAN NOT NULL DEFAULT FALSE,
  pin_message BOOLEAN NOT NULL DEFAULT FALSE,
  pin_duration_hours INT NOT NULL DEFAULT 24,
  mention_mode ENUM('none', 'admins', 'all_silent') NOT NULL DEFAULT 'none',
  auto_delete_after_minutes INT NOT NULL DEFAULT 0,
  last_sent_message_keys_json LONGTEXT NULL,
  default_ai_mode ENUM('none', 'audit_only', 'copilot_rewrite') NOT NULL DEFAULT 'none',
  ai_tone VARCHAR(40) NOT NULL DEFAULT 'vendas',
  ai_per_group_variation BOOLEAN NOT NULL DEFAULT FALSE,
  ai_custom_briefing TEXT NULL,
  total_runs INT NOT NULL DEFAULT 0,
  total_messages_sent INT NOT NULL DEFAULT 0,
  total_failures INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_pl_tenant_status (tenant_id, status, schedule_mode),
  INDEX idx_pl_sched_next (status, schedule_mode, next_run_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS post_list_items (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  list_id VARCHAR(64) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  title VARCHAR(180) NOT NULL,
  content_type ENUM('text', 'link', 'image', 'video', 'audio', 'document', 'sticker', 'poll') NOT NULL DEFAULT 'text',
  text_body LONGTEXT NULL,
  links_json LONGTEXT NULL,
  media_asset_id VARCHAR(64) NULL,
  media_url TEXT NULL,
  media_mime_type VARCHAR(120) NULL,
  media_filename VARCHAR(255) NULL,
  extra_media_json LONGTEXT NULL,
  poll_options_json TEXT NULL,
  poll_selectable_count INT NOT NULL DEFAULT 1,
  mention_mode_override ENUM('inherit', 'none', 'admins', 'all_silent') NOT NULL DEFAULT 'inherit',
  auto_delete_after_minutes_override INT NULL,
  spintax_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ai_mode ENUM('inherit', 'none', 'audit_only', 'copilot_rewrite') NOT NULL DEFAULT 'inherit',
  ai_tone_override VARCHAR(40) NULL,
  ai_preserve_links BOOLEAN NOT NULL DEFAULT TRUE,
  ai_briefing TEXT NULL,
  ai_analysis_json LONGTEXT NULL,
  ai_score INT NULL,
  ai_last_analyzed_at DATETIME NULL,
  send_count INT NOT NULL DEFAULT 0,
  last_sent_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_pli_list_order (list_id, sort_order),
  INDEX idx_pli_tenant_list (tenant_id, list_id, is_enabled)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS post_dispatch_logs (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  run_id VARCHAR(64) NOT NULL,
  list_id VARCHAR(64) NOT NULL,
  list_name VARCHAR(160) NULL,
  item_id VARCHAR(64) NOT NULL,
  item_title VARCHAR(180) NULL,
  group_jid VARCHAR(120) NOT NULL,
  group_name VARCHAR(255) NULL,
  instance_id VARCHAR(64) NULL,
  instance_name VARCHAR(120) NULL,
  content_type VARCHAR(30) NOT NULL,
  ai_mode_used VARCHAR(30) NOT NULL DEFAULT 'none',
  ai_model_used VARCHAR(120) NULL,
  rendered_text LONGTEXT NULL,
  links_json TEXT NULL,
  media_source VARCHAR(40) NULL,
  wa_message_id VARCHAR(160) NULL,
  deleted_previous_msg BOOLEAN NOT NULL DEFAULT FALSE,
  pinned_msg BOOLEAN NOT NULL DEFAULT FALSE,
  pacing_delay_ms INT NOT NULL DEFAULT 0,
  status ENUM('sent', 'failed', 'skipped', 'dry_run') NOT NULL DEFAULT 'sent',
  error_message TEXT NULL,
  duration_ms INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_pdl_tenant_time (tenant_id, created_at),
  INDEX idx_pdl_list_time (list_id, created_at),
  INDEX idx_pdl_run (run_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS post_scheduled_cleanups (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  list_id VARCHAR(64) NOT NULL,
  item_id VARCHAR(64) NOT NULL,
  log_id VARCHAR(64) NULL,
  group_jid VARCHAR(120) NOT NULL,
  instance_id VARCHAR(64) NULL,
  message_key_json TEXT NOT NULL,
  delete_at DATETIME NOT NULL,
  status ENUM('pending', 'deleted', 'failed') NOT NULL DEFAULT 'pending',
  error_message TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_psc_due (status, delete_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================================
-- PILARES DE ENGENHARIA, INBOX DO PAINEL & HISTÓRICO DE ALUGUEL DE GRUPOS
-- =====================================================================

CREATE TABLE IF NOT EXISTS idempotency_keys (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  idempotency_key VARCHAR(160) NOT NULL,
  route_key VARCHAR(180) NOT NULL,
  request_hash VARCHAR(128) NOT NULL,
  status ENUM('in_progress', 'completed', 'failed') NOT NULL DEFAULT 'in_progress',
  response_status INT NULL,
  response_body_json LONGTEXT NULL,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_idem_scope (tenant_id, route_key, idempotency_key),
  INDEX idx_idem_exp (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS panel_inbox_messages (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  instance_id VARCHAR(64) NULL,
  chat_jid VARCHAR(120) NOT NULL,
  sender_jid VARCHAR(120) NOT NULL,
  sender_name VARCHAR(180) NULL,
  group_jid VARCHAR(120) NULL,
  group_name VARCHAR(255) NULL,
  direction ENUM('IN', 'OUT') NOT NULL DEFAULT 'IN',
  is_dm BOOLEAN NOT NULL DEFAULT FALSE,
  message_text LONGTEXT NOT NULL,
  quoted_bot_text TEXT NULL,
  wa_message_id VARCHAR(160) NULL,
  read_by_panel BOOLEAN NOT NULL DEFAULT FALSE,
  replied_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_inbox_tenant_time (tenant_id, created_at),
  INDEX idx_inbox_unread (tenant_id, read_by_panel, direction)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_rental_history (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  group_name VARCHAR(255) NULL,
  payment_id VARCHAR(120) NULL,
  provider VARCHAR(40) NOT NULL DEFAULT 'mercadopago',
  amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  days_added INT NOT NULL DEFAULT 30,
  previous_expires_at DATETIME NULL,
  new_expires_at DATETIME NOT NULL,
  renewed_by VARCHAR(120) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_rental_hist_group (tenant_id, group_jid, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_reports (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================================
-- SCHEMA v5 (FASES 12–17 + NEXUSMIND IA EVOLUTIVA)
-- =====================================================================

-- Fase 12: Clube VIP Automático (Assinaturas de Membros por Grupo via PIX)
CREATE TABLE IF NOT EXISTS vip_plans (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  slug VARCHAR(120) NOT NULL,
  name VARCHAR(180) NOT NULL,
  description TEXT NULL,
  price DECIMAL(10, 2) NOT NULL DEFAULT 29.90,
  duration_days INT NOT NULL DEFAULT 30,
  grace_days INT NOT NULL DEFAULT 2,
  target_group_ids_json TEXT NOT NULL,
  auto_approve_join BOOLEAN NOT NULL DEFAULT TRUE,
  exempt_intro_captcha BOOLEAN NOT NULL DEFAULT TRUE,
  welcome_message TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_vip_plan_slug (slug),
  INDEX idx_vip_plans_tenant (tenant_id, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vip_member_subscriptions (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  vip_plan_id VARCHAR(64) NOT NULL,
  member_phone VARCHAR(40) NOT NULL,
  member_jid VARCHAR(120) NULL,
  member_name VARCHAR(180) NULL,
  status ENUM('PENDING', 'ACTIVE', 'EXPIRED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
  amount_paid DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  starts_at DATETIME NULL,
  expires_at DATETIME NULL,
  last_payment_id VARCHAR(120) NULL,
  invite_url_issued TEXT NULL,
  reminder_72h_sent_at DATETIME NULL,
  reminder_24h_sent_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_vip_subs_tenant_status (tenant_id, status, expires_at),
  INDEX idx_vip_subs_phone (tenant_id, member_phone),
  INDEX idx_vip_subs_payment (last_payment_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Fase 13: Rastreador de Cliques, Teste A/B & Cloner de Ofertas/Afiliados
CREATE TABLE IF NOT EXISTS tracked_links (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  short_code VARCHAR(32) NOT NULL,
  target_url TEXT NOT NULL,
  post_list_id VARCHAR(64) NULL,
  post_item_id VARCHAR(64) NULL,
  group_jid VARCHAR(120) NULL,
  group_name VARCHAR(255) NULL,
  variant_key VARCHAR(24) NOT NULL DEFAULT 'A',
  clicks_count INT NOT NULL DEFAULT 0,
  unique_clicks_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_tracked_short_code (short_code),
  INDEX idx_tracked_tenant (tenant_id, created_at),
  INDEX idx_tracked_group (tenant_id, group_jid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tracked_link_clicks (
  id VARCHAR(64) PRIMARY KEY,
  tracked_link_id VARCHAR(64) NOT NULL,
  ip_hash VARCHAR(128) NOT NULL,
  user_agent_family VARCHAR(64) NULL,
  clicked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_tlc_link (tracked_link_id, clicked_at),
  INDEX idx_tlc_link_ip (tracked_link_id, ip_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS offer_cloner_rules (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  name VARCHAR(180) NOT NULL,
  source_group_jids_json TEXT NOT NULL,
  target_group_jids_json TEXT NOT NULL,
  affiliate_tags_json TEXT NULL,
  rewrite_with_ai BOOLEAN NOT NULL DEFAULT FALSE,
  post_to_status BOOLEAN NOT NULL DEFAULT FALSE,
  trigger_keywords_json TEXT NULL,
  min_delay_sec INT NOT NULL DEFAULT 15,
  cloned_count INT NOT NULL DEFAULT 0,
  last_cloned_at DATETIME NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_cloner_tenant (tenant_id, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Fase 14: CRM 360° de Membros, Funil Kanban & Handoff IA↔Humano
CREATE TABLE IF NOT EXISTS crm_contacts (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  contact_jid VARCHAR(120) NOT NULL,
  phone VARCHAR(40) NULL,
  name VARCHAR(180) NULL,
  stage ENUM('NEW', 'IN_PROGRESS', 'NEGOTIATING', 'VIP_CONVERTED', 'ARCHIVED') NOT NULL DEFAULT 'NEW',
  assigned_user_id VARCHAR(64) NULL,
  tags_json TEXT NULL,
  notes LONGTEXT NULL,
  ai_paused_until DATETIME NULL,
  lifetime_value DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  interactions_count INT NOT NULL DEFAULT 0,
  last_interaction_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_crm_contact (tenant_id, contact_jid),
  INDEX idx_crm_stage (tenant_id, stage, last_interaction_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS crm_quick_replies (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  shortcut VARCHAR(60) NOT NULL,
  title VARCHAR(140) NOT NULL,
  message_text TEXT NOT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'geral',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_crm_shortcut (tenant_id, shortcut),
  INDEX idx_crm_qr_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Fase 15: Ponte Omnichannel (Telegram & Discord)
CREATE TABLE IF NOT EXISTS omnichannel_channels (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  platform ENUM('telegram', 'discord') NOT NULL,
  name VARCHAR(160) NOT NULL,
  credentials_enc LONGTEXT NOT NULL,
  webhook_secret VARCHAR(180) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  metadata_json TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_omni_channels_tenant (tenant_id, platform)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS omnichannel_bridges (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  name VARCHAR(160) NOT NULL,
  wa_group_jid VARCHAR(120) NOT NULL,
  wa_group_name VARCHAR(255) NULL,
  remote_channel_id VARCHAR(64) NOT NULL,
  remote_chat_id VARCHAR(180) NOT NULL,
  direction ENUM('wa_to_remote', 'remote_to_wa', 'bidirectional') NOT NULL DEFAULT 'bidirectional',
  bridge_media BOOLEAN NOT NULL DEFAULT TRUE,
  bridge_staff_alerts BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  forwarded_count INT NOT NULL DEFAULT 0,
  last_forwarded_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_omni_bridges_wa (tenant_id, wa_group_jid, is_active),
  INDEX idx_omni_bridges_remote (remote_channel_id, remote_chat_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Fase 16 + NexusMind: IA Própria Evolutiva (Memória Individual por Grupo, Perfis + Identidade Cross-Group de Admins, Momentos & Memes)
CREATE TABLE IF NOT EXISTS ai_group_memories (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  memory_type ENUM('fact', 'slang', 'topic', 'vibe', 'rule', 'inside_joke') NOT NULL DEFAULT 'fact',
  content_key VARCHAR(160) NOT NULL,
  content_value TEXT NOT NULL,
  confidence REAL NOT NULL DEFAULT 0.7,
  hit_count INT NOT NULL DEFAULT 1,
  source_member_name VARCHAR(160) NULL,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  last_seen_at DATETIME NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_group_mem_key (tenant_id, group_jid, memory_type, content_key),
  INDEX idx_group_mem_lookup (tenant_id, group_jid, is_pinned, hit_count)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_person_profiles (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  scope_group_jid VARCHAR(120) NOT NULL,
  person_jid VARCHAR(120) NOT NULL,
  person_phone VARCHAR(40) NULL,
  display_name VARCHAR(180) NULL,
  is_admin_identity BOOLEAN NOT NULL DEFAULT FALSE,
  nicknames_json TEXT NULL,
  traits_json TEXT NULL,
  interests_json TEXT NULL,
  facts_json TEXT NULL,
  humor_affinity INT NOT NULL DEFAULT 50,
  interactions_count INT NOT NULL DEFAULT 0,
  last_interaction_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_person_scope (tenant_id, scope_group_jid, person_jid),
  INDEX idx_person_admin (tenant_id, is_admin_identity, person_phone),
  INDEX idx_person_group (tenant_id, scope_group_jid, interactions_count)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_group_moments (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  group_name VARCHAR(255) NULL,
  moment_type ENUM('quote', 'meme', 'milestone', 'funny', 'highlight') NOT NULL DEFAULT 'quote',
  title VARCHAR(180) NOT NULL,
  quote_text TEXT NOT NULL,
  author_jid VARCHAR(120) NULL,
  author_name VARCHAR(180) NULL,
  meme_top_text VARCHAR(160) NULL,
  meme_bottom_text VARCHAR(160) NULL,
  reactions_score INT NOT NULL DEFAULT 1,
  shared_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_moments_group (tenant_id, group_jid, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Fase 17: Analytics Executivo & Heatmap 24x7
CREATE TABLE IF NOT EXISTS group_activity_hourly (
  id VARCHAR(120) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  bucket_date VARCHAR(16) NOT NULL,
  weekday INT NOT NULL DEFAULT 0,
  hour_of_day INT NOT NULL DEFAULT 0,
  messages_count INT NOT NULL DEFAULT 0,
  joins_count INT NOT NULL DEFAULT 0,
  leaves_count INT NOT NULL DEFAULT 0,
  moderation_actions_count INT NOT NULL DEFAULT 0,
  commands_count INT NOT NULL DEFAULT 0,
  ai_replies_count INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_gah_tenant_date (tenant_id, bucket_date),
  INDEX idx_gah_group_heat (tenant_id, group_jid, weekday, hour_of_day)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================================
-- SCHEMA v6 (ESTUDOS INTERATIVOS, CADÊNCIA ANTI-REPETIÇÃO, ACERVO PDF & DIRECIONAMENTO EDUCADO)
-- =====================================================================

CREATE TABLE IF NOT EXISTS group_study_sessions (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  community_id VARCHAR(64) NULL,
  theme VARCHAR(220) NOT NULL,
  title VARCHAR(220) NOT NULL,
  content_text LONGTEXT NOT NULL,
  questions_json TEXT NOT NULL,
  participants_json LONGTEXT NULL,
  status ENUM('ACTIVE', 'CONCLUDED') NOT NULL DEFAULT 'ACTIVE',
  anchor_message_id VARCHAR(160) NULL,
  bot_replies_count INT NOT NULL DEFAULT 0,
  summary_text LONGTEXT NULL,
  started_at DATETIME NOT NULL,
  expires_at DATETIME NULL,
  concluded_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_study_group_status (tenant_id, group_jid, status, started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_auto_event_state (
  id VARCHAR(180) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  event_key VARCHAR(64) NOT NULL,
  last_triggered_at DATETIME NULL,
  daily_date VARCHAR(16) NULL,
  daily_count INT NOT NULL DEFAULT 0,
  human_msgs_since_last INT NOT NULL DEFAULT 0,
  recent_items_json TEXT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_auto_event_scope (tenant_id, group_jid, event_key),
  INDEX idx_auto_event_group (tenant_id, group_jid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pdf_library_sources (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  scope_type ENUM('GLOBAL', 'COMMUNITY', 'GROUP') NOT NULL DEFAULT 'GLOBAL',
  scope_id VARCHAR(120) NULL,
  title VARCHAR(200) NOT NULL,
  url VARCHAR(1024) NOT NULL,
  source_kind ENUM('direct_pdf', 'directory_page') NOT NULL DEFAULT 'direct_pdf',
  tags_json TEXT NULL,
  indexed_items_json LONGTEXT NULL,
  last_indexed_at DATETIME NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_pdf_src_tenant_scope (tenant_id, is_active, scope_type, scope_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS topic_redirect_incidents (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  group_jid VARCHAR(120) NOT NULL,
  member_jid VARCHAR(120) NOT NULL,
  member_name VARCHAR(180) NULL,
  detected_topic VARCHAR(160) NULL,
  target_group_jid VARCHAR(120) NULL,
  target_group_name VARCHAR(255) NULL,
  warning_count INT NOT NULL DEFAULT 1,
  strike_applied BOOLEAN NOT NULL DEFAULT FALSE,
  message_excerpt TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_topic_inc_member (tenant_id, group_jid, member_jid, created_at),
  INDEX idx_topic_inc_group (tenant_id, group_jid, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
