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
  presentation_status ENUM('PENDING', 'APPROVED', 'EXEMPT', 'EXPIRED_REMOVED', 'EXPIRED_WARNED') NOT NULL DEFAULT 'PENDING',
  joined_at DATETIME NOT NULL,
  deadline_at DATETIME NULL,
  pv_warning_sent_at DATETIME NULL,
  midway_reminder_sent_at DATETIME NULL,
  approved_at DATETIME NULL,
  approved_by VARCHAR(120) NULL,
  presentation_text TEXT NULL,
  warns_count INT NOT NULL DEFAULT 0,
  last_warn_at DATETIME NULL,
  UNIQUE KEY uniq_member_group (tenant_id, group_jid, member_jid),
  INDEX idx_members_status (tenant_id, presentation_status, deadline_at),
  INDEX idx_members_phone (tenant_id, community_id, member_phone)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS blacklist_entries (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  scope ENUM('GLOBAL', 'COMMUNITY', 'GROUP') NOT NULL DEFAULT 'GLOBAL',
  target_scope_id VARCHAR(120) NULL,
  entry_type ENUM('PHONE', 'DDI_BLOCK', 'WHITELIST_EXCEPTION') NOT NULL DEFAULT 'PHONE',
  phone_or_ddi VARCHAR(60) NOT NULL,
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
  is_system BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_tenant_cmd_key (tenant_id, command_key, trigger_name),
  INDEX idx_cmds_tenant (tenant_id, is_enabled)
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
