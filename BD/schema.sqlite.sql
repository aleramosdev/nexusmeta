CREATE TABLE IF NOT EXISTS app_v2_schema_meta (
  version_key TEXT PRIMARY KEY,
  applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  price_monthly REAL NOT NULL DEFAULT 0.00,
  currency TEXT NOT NULL DEFAULT 'BRL',
  default_trial_days INTEGER NOT NULL DEFAULT 7,
  max_chips INTEGER NOT NULL DEFAULT 1,
  max_groups INTEGER NOT NULL DEFAULT 10,
  max_communities INTEGER NOT NULL DEFAULT 2,
  ai_monthly_limit INTEGER NOT NULL DEFAULT 500,
  allow_global_ai_key INTEGER NOT NULL DEFAULT 1,
  features_json TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  subscription_status TEXT NOT NULL DEFAULT 'TRIAL',
  trial_days INTEGER NOT NULL DEFAULT 7,
  trial_ends_at DATETIME NULL,
  current_period_end DATETIME NULL,
  auto_renew INTEGER NOT NULL DEFAULT 1,
  billing_due_day INTEGER NOT NULL DEFAULT 10,
  billing_notes TEXT NULL,
  payment_gateway TEXT NOT NULL DEFAULT 'mercadopago',
  gateway_subscription_id TEXT NULL,
  gemini_api_key TEXT NULL,
  ai_name TEXT NOT NULL DEFAULT 'Gege',
  ai_role_title TEXT NOT NULL DEFAULT 'seu moderador destemido',
  ai_temperature REAL NOT NULL DEFAULT 0.75,
  ai_auto_analyze_media INTEGER NOT NULL DEFAULT 1,
  ai_usage_month TEXT NOT NULL DEFAULT '',
  ai_usage_count INTEGER NOT NULL DEFAULT 0,
  ai_system_prompt TEXT,
  ai_knowledge_base TEXT,
  ai_personality TEXT NOT NULL DEFAULT 'culto_e_natural',
  ai_split_messages INTEGER NOT NULL DEFAULT 1,
  ai_typing_simulation INTEGER NOT NULL DEFAULT 1,
  global_settings_json TEXT,
  custom_brand_name TEXT NULL,
  custom_logo_url TEXT NULL,
  alert_whatsapp_phone TEXT NULL,
  alerts_enabled INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_tenants_status ON tenants (subscription_status);
CREATE INDEX IF NOT EXISTS idx_tenants_plan ON tenants (plan_id);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  secondary_email TEXT NULL,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NULL,
  phone2 TEXT NULL,
  cpf TEXT NULL,
  rg TEXT NULL,
  address_street TEXT NULL,
  address_number TEXT NULL,
  address_complement TEXT NULL,
  address_neighborhood TEXT NULL,
  address_city TEXT NULL,
  address_state TEXT NULL,
  address_zip TEXT NULL,
  notes TEXT NULL,
  role TEXT NOT NULL DEFAULT 'TENANT_OWNER',
  tenant_id TEXT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  two_factor_enabled INTEGER NOT NULL DEFAULT 0,
  two_factor_method TEXT NOT NULL DEFAULT 'email',
  two_factor_secret TEXT NULL,
  login_otp_hash TEXT NULL,
  login_otp_expires_at DATETIME NULL,
  token_version INTEGER NOT NULL DEFAULT 1,
  last_login_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_users_tenant ON users (tenant_id);
CREATE INDEX IF NOT EXISTS idx_users_role ON users (role);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  gateway TEXT NOT NULL,
  method TEXT NOT NULL,
  external_id TEXT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  amount REAL NOT NULL DEFAULT 0.00,
  currency TEXT NOT NULL DEFAULT 'BRL',
  qr_code TEXT NULL,
  qr_code_base64 TEXT NULL,
  checkout_url TEXT NULL,
  metadata_json TEXT NULL,
  paid_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_payments_tenant ON payments (tenant_id);
CREATE INDEX IF NOT EXISTS idx_payments_ext ON payments (external_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments (status);

CREATE TABLE IF NOT EXISTS whatsapp_instances (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  phone_number TEXT NULL,
  lid TEXT NULL,
  role TEXT NOT NULL DEFAULT 'WORKER',
  status TEXT NOT NULL DEFAULT 'disconnected',
  daily_limit INTEGER NOT NULL DEFAULT 500,
  daily_sent_count INTEGER NOT NULL DEFAULT 0,
  min_delay_ms INTEGER NOT NULL DEFAULT 1800,
  max_delay_ms INTEGER NOT NULL DEFAULT 4200,
  auto_sync_on_connect INTEGER NOT NULL DEFAULT 1,
  auto_failover INTEGER NOT NULL DEFAULT 1,
  warmup_enabled INTEGER NOT NULL DEFAULT 0,
  warmup_started_at DATETIME NULL,
  failover_priority INTEGER NOT NULL DEFAULT 1,
  notes TEXT NULL,
  last_connected_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_instances_tenant ON whatsapp_instances (tenant_id);

CREATE TABLE IF NOT EXISTS baileys_auth_state (
  instance_id TEXT NOT NULL,
  data_key TEXT NOT NULL,
  data_value TEXT NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (instance_id, data_key)
);

CREATE TABLE IF NOT EXISTS jid_mappings (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  lid TEXT NULL,
  phone_jid TEXT NULL,
  phone_number TEXT NULL,
  push_name TEXT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, lid)
);
CREATE INDEX IF NOT EXISTS idx_jid_phone ON jid_mappings (tenant_id, phone_number);

CREATE TABLE IF NOT EXISTS communities (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  wa_parent_jid TEXT NULL,
  name TEXT NOT NULL,
  description TEXT NULL,
  admin_group_jid TEXT NULL,
  admin_group_name TEXT NULL,
  welcome_veteran_template TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_communities_tenant ON communities (tenant_id);
CREATE INDEX IF NOT EXISTS idx_communities_wa_parent ON communities (tenant_id, wa_parent_jid);

CREATE TABLE IF NOT EXISTS whatsapp_groups (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  community_id TEXT NULL,
  wa_parent_jid TEXT NULL,
  is_community INTEGER NOT NULL DEFAULT 0,
  is_community_announce INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  description TEXT NULL,
  participants_count INTEGER NOT NULL DEFAULT 0,
  admins_count INTEGER NOT NULL DEFAULT 0,
  assigned_instance_id TEXT NULL,
  bot_is_admin INTEGER NOT NULL DEFAULT 0,
  bot_role TEXT NOT NULL DEFAULT 'MEMBER',
  is_locked INTEGER NOT NULL DEFAULT 0,
  participating_instances_json TEXT NULL,
  synced_at DATETIME NULL,
  admin_group_jid_override TEXT NULL,
  config_json TEXT NOT NULL,
  last_night_state TEXT NULL,
  last_night_action_at DATETIME NULL,
  invite_code TEXT NULL,
  invite_url TEXT NULL,
  invite_rotated_at DATETIME NULL,
  invite_next_rotate_at DATETIME NULL,
  invite_auto_rotate_hours INTEGER NOT NULL DEFAULT 0,
  invite_auto_revoke_leak INTEGER NOT NULL DEFAULT 0,
  invite_last_reason TEXT NULL,
  group_category TEXT NOT NULL DEFAULT 'admin_managed',
  custom_tags_json TEXT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, group_jid)
);
CREATE INDEX IF NOT EXISTS idx_groups_community ON whatsapp_groups (community_id);
CREATE INDEX IF NOT EXISTS idx_groups_wa_parent ON whatsapp_groups (tenant_id, wa_parent_jid);

CREATE TABLE IF NOT EXISTS community_members (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  community_id TEXT NULL,
  group_jid TEXT NOT NULL,
  member_jid TEXT NOT NULL,
  member_phone TEXT NULL,
  member_name TEXT NULL,
  presentation_status TEXT NOT NULL DEFAULT 'PENDING',
  joined_at DATETIME NOT NULL,
  deadline_at DATETIME NULL,
  pv_warning_sent_at DATETIME NULL,
  midway_reminder_sent_at DATETIME NULL,
  approved_at DATETIME NULL,
  approved_by TEXT NULL,
  presentation_text TEXT NULL,
  last_presentation_text TEXT NULL,
  hold_reason TEXT NULL,
  hold_until DATETIME NULL,
  forwarded_to_admins_at DATETIME NULL,
  review_note TEXT NULL,
  reviewed_by_user_id TEXT NULL,
  reviewed_at DATETIME NULL,
  warns_count INTEGER NOT NULL DEFAULT 0,
  last_warn_at DATETIME NULL,
  trust_score INTEGER NOT NULL DEFAULT 60,
  UNIQUE (tenant_id, group_jid, member_jid)
);
CREATE INDEX IF NOT EXISTS idx_members_status ON community_members (tenant_id, presentation_status, deadline_at);
CREATE INDEX IF NOT EXISTS idx_members_phone ON community_members (tenant_id, community_id, member_phone);

CREATE TABLE IF NOT EXISTS blacklist_entries (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'GLOBAL',
  target_scope_id TEXT NULL,
  entry_type TEXT NOT NULL DEFAULT 'PHONE',
  phone_or_ddi TEXT NOT NULL,
  ddd_code TEXT NULL,
  lid TEXT NULL,
  reason TEXT NULL,
  added_by TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_blacklist_tenant ON blacklist_entries (tenant_id, entry_type, phone_or_ddi);

CREATE TABLE IF NOT EXISTS ai_chat_memory (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  sender_jid TEXT NULL,
  sender_name TEXT NULL,
  role TEXT NOT NULL,
  message_text TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_memory_group ON ai_chat_memory (tenant_id, group_jid, created_at);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NULL,
  instance_id TEXT NULL,
  category TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  group_jid TEXT NULL,
  group_name TEXT NULL,
  actor_jid TEXT NULL,
  actor_name TEXT NULL,
  target_jid TEXT NULL,
  target_name TEXT NULL,
  title TEXT NOT NULL,
  action_taken TEXT NULL,
  details_json TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_logs_tenant_time ON audit_logs (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_logs_category ON audit_logs (category, severity);

CREATE TABLE IF NOT EXISTS webhooks (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  secret TEXT NULL,
  headers_json TEXT NULL,
  events_json TEXT NOT NULL,
  retry_count INTEGER NOT NULL DEFAULT 3,
  failure_count INTEGER NOT NULL DEFAULT 0,
  last_status_code INTEGER NULL,
  last_delivery_at DATETIME NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_webhooks_tenant ON webhooks (tenant_id);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  webhook_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  event_name TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status_code INTEGER NULL,
  response_body TEXT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  attempt INTEGER NOT NULL DEFAULT 1,
  success INTEGER NOT NULL DEFAULT 0,
  error_message TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_wh_deliv_tenant ON webhook_deliveries (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_wh_deliv_hook ON webhook_deliveries (webhook_id, created_at);

CREATE TABLE IF NOT EXISTS inbound_webhooks (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  endpoint_key TEXT NOT NULL UNIQUE,
  secret_hash TEXT NOT NULL,
  target_action TEXT NOT NULL DEFAULT 'trigger_workflow',
  target_workflow_id TEXT NULL,
  target_group_jid TEXT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  hit_count INTEGER NOT NULL DEFAULT 0,
  last_hit_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_in_wh_tenant ON inbound_webhooks (tenant_id);

CREATE TABLE IF NOT EXISTS tenant_api_credentials (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  label TEXT NOT NULL,
  encrypted_key TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  key_preview TEXT NOT NULL,
  metadata_json TEXT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  last_verified_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, provider, label)
);
CREATE INDEX IF NOT EXISTS idx_creds_tenant_provider ON tenant_api_credentials (tenant_id, provider, is_active);

CREATE TABLE IF NOT EXISTS automation_workflows (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NULL,
  trigger_type TEXT NOT NULL,
  nodes_json TEXT NOT NULL,
  edges_json TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 0,
  execution_count INTEGER NOT NULL DEFAULT 0,
  last_executed_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_wf_tenant_active ON automation_workflows (tenant_id, is_active, trigger_type);

CREATE TABLE IF NOT EXISTS automation_executions (
  id TEXT PRIMARY KEY,
  workflow_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  trigger_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running',
  trigger_payload_json TEXT NULL,
  node_logs_json TEXT NULL,
  error_message TEXT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  finished_at DATETIME NULL
);
CREATE INDEX IF NOT EXISTS idx_wf_exec_tenant ON automation_executions (tenant_id, started_at);
CREATE INDEX IF NOT EXISTS idx_wf_exec_wf ON automation_executions (workflow_id, started_at);

CREATE TABLE IF NOT EXISTS group_recent_messages (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  message_id TEXT NULL,
  sender_jid TEXT NULL,
  sender_name TEXT NOT NULL,
  message_type TEXT NOT NULL DEFAULT 'TEXT',
  message_text TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, group_jid, message_id)
);
CREATE INDEX IF NOT EXISTS idx_recent_msgs ON group_recent_messages (tenant_id, group_jid, sent_at);
CREATE INDEX IF NOT EXISTS idx_recent_msgs_created ON group_recent_messages (tenant_id, group_jid, created_at);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  last_used_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_apikeys_tenant ON api_keys (tenant_id);
CREATE INDEX IF NOT EXISTS idx_apikeys_prefix ON api_keys (key_prefix);

CREATE TABLE IF NOT EXISTS tenant_commands (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  command_key TEXT NOT NULL,
  trigger_name TEXT NOT NULL,
  aliases_json TEXT NULL,
  prefix TEXT NOT NULL DEFAULT '!',
  permission TEXT NOT NULL DEFAULT 'ADMINS',
  is_enabled INTEGER NOT NULL DEFAULT 1,
  delete_trigger_msg INTEGER NOT NULL DEFAULT 0,
  auto_delete_reply_sec INTEGER NOT NULL DEFAULT 0,
  cooldown_seconds INTEGER NOT NULL DEFAULT 3,
  requires_bot_admin INTEGER NOT NULL DEFAULT 0,
  trigger_mode TEXT NOT NULL DEFAULT 'PREFIX',
  description TEXT NOT NULL DEFAULT '',
  custom_reply TEXT NULL,
  category TEXT NOT NULL DEFAULT 'geral',
  module_key TEXT NOT NULL DEFAULT 'core',
  exec_count INTEGER NOT NULL DEFAULT 0,
  denied_count INTEGER NOT NULL DEFAULT 0,
  last_executed_at DATETIME NULL,
  is_system INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, command_key, trigger_name)
);
CREATE INDEX IF NOT EXISTS idx_cmds_tenant ON tenant_commands (tenant_id, is_enabled);

CREATE TABLE IF NOT EXISTS tenant_command_tombstones (
  tenant_id TEXT NOT NULL,
  command_key TEXT NOT NULL,
  deleted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, command_key)
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_reset_user ON password_reset_tokens (user_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_reset_hash ON password_reset_tokens (token_hash);

CREATE TABLE IF NOT EXISTS ai_knowledge_docs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  char_count INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_rag_tenant_group ON ai_knowledge_docs (tenant_id, is_active, group_jid);

CREATE TABLE IF NOT EXISTS scheduled_messages (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  instance_id TEXT NULL,
  group_jid TEXT NOT NULL,
  title TEXT NOT NULL,
  message_type TEXT NOT NULL DEFAULT 'TEXT',
  message_text TEXT NOT NULL,
  poll_options_json TEXT NULL,
  poll_selectable_count INTEGER NOT NULL DEFAULT 1,
  schedule_time TEXT NOT NULL DEFAULT '09:00',
  weekdays_json TEXT NOT NULL DEFAULT '[1,2,3,4,5]',
  timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  is_active INTEGER NOT NULL DEFAULT 1,
  last_sent_date TEXT NULL,
  last_sent_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_sched_tenant_active ON scheduled_messages (tenant_id, is_active, schedule_time);

CREATE TABLE IF NOT EXISTS member_engagement (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  member_jid TEXT NOT NULL,
  member_name TEXT NULL,
  message_count INTEGER NOT NULL DEFAULT 0,
  last_message_at DATETIME NOT NULL,
  first_seen_at DATETIME NOT NULL,
  UNIQUE (tenant_id, group_jid, member_jid)
);
CREATE INDEX IF NOT EXISTS idx_eng_group_count ON member_engagement (tenant_id, group_jid, message_count);
CREATE INDEX IF NOT EXISTS idx_eng_group_last ON member_engagement (tenant_id, group_jid, last_message_at);

CREATE TABLE IF NOT EXISTS group_mutes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  member_jid TEXT NOT NULL,
  reason TEXT NULL,
  muted_by TEXT NULL,
  expires_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, group_jid, member_jid)
);
CREATE INDEX IF NOT EXISTS idx_mute_expires ON group_mutes (expires_at);

CREATE TABLE IF NOT EXISTS group_auto_responses (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL DEFAULT '*',
  trigger_words_json TEXT NOT NULL,
  match_mode TEXT NOT NULL DEFAULT 'contains',
  reply_type TEXT NOT NULL DEFAULT 'TEXT',
  reply_payload TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  hit_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_ar_tenant_group ON group_auto_responses (tenant_id, group_jid, is_active);

CREATE TABLE IF NOT EXISTS group_sticker_commands (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL DEFAULT '*',
  sha256 TEXT NOT NULL,
  command_text TEXT NOT NULL,
  created_by TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, group_jid, sha256)
);

CREATE TABLE IF NOT EXISTS group_afk_users (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  member_jid TEXT NOT NULL,
  reason TEXT NULL,
  since_at DATETIME NOT NULL,
  UNIQUE (tenant_id, group_jid, member_jid)
);

CREATE TABLE IF NOT EXISTS group_notes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  created_by TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, group_jid, title)
);

CREATE TABLE IF NOT EXISTS group_user_levels (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  member_jid TEXT NOT NULL,
  member_name TEXT NULL,
  xp INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 1,
  total_messages INTEGER NOT NULL DEFAULT 0,
  daily_messages INTEGER NOT NULL DEFAULT 0,
  weekly_messages INTEGER NOT NULL DEFAULT 0,
  last_xp_at DATETIME NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, group_jid, member_jid)
);
CREATE INDEX IF NOT EXISTS idx_lvl_rank ON group_user_levels (tenant_id, group_jid, xp);

CREATE TABLE IF NOT EXISTS group_economy_users (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  member_jid TEXT NOT NULL,
  member_name TEXT NULL,
  wallet INTEGER NOT NULL DEFAULT 0,
  bank INTEGER NOT NULL DEFAULT 0,
  energy INTEGER NOT NULL DEFAULT 100,
  shield_until DATETIME NULL,
  xp_boost_multiplier REAL NOT NULL DEFAULT 1.00,
  xp_boost_until DATETIME NULL,
  job_role_index INTEGER NOT NULL DEFAULT 0,
  job_streak INTEGER NOT NULL DEFAULT 0,
  last_daily_at DATETIME NULL,
  last_work_at DATETIME NULL,
  last_mine_at DATETIME NULL,
  last_fish_at DATETIME NULL,
  last_rob_at DATETIME NULL,
  faucet_today INTEGER NOT NULL DEFAULT 0,
  faucet_date TEXT NULL,
  elo INTEGER NOT NULL DEFAULT 1000,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  achievements_json TEXT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, group_jid, member_jid)
);
CREATE INDEX IF NOT EXISTS idx_eco_rich ON group_economy_users (tenant_id, group_jid, wallet, bank);

CREATE TABLE IF NOT EXISTS group_economy_vault (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  vault_balance INTEGER NOT NULL DEFAULT 0,
  jackpot_balance INTEGER NOT NULL DEFAULT 0,
  lottery_pot INTEGER NOT NULL DEFAULT 0,
  lottery_tickets_json TEXT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, group_jid)
);

CREATE TABLE IF NOT EXISTS group_economy_ledger (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  member_jid TEXT NOT NULL,
  tx_type TEXT NOT NULL,
  amount INTEGER NOT NULL,
  description TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_ledger_member ON group_economy_ledger (tenant_id, group_jid, member_jid, created_at);

CREATE TABLE IF NOT EXISTS group_economy_loans (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  member_jid TEXT NOT NULL,
  principal INTEGER NOT NULL,
  total_due INTEGER NOT NULL,
  due_at DATETIME NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_loans_member ON group_economy_loans (tenant_id, group_jid, member_jid, status);

CREATE TABLE IF NOT EXISTS group_economy_investments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  member_jid TEXT NOT NULL,
  amount INTEGER NOT NULL,
  invested_at DATETIME NOT NULL,
  last_yield_at DATETIME NOT NULL,
  UNIQUE (tenant_id, group_jid, member_jid)
);

CREATE TABLE IF NOT EXISTS group_economy_inventory (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  member_jid TEXT NOT NULL,
  item_id TEXT NOT NULL,
  item_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'misc',
  quantity INTEGER NOT NULL DEFAULT 1,
  durability INTEGER NOT NULL DEFAULT 100,
  UNIQUE (tenant_id, group_jid, member_jid, item_id)
);

CREATE TABLE IF NOT EXISTS group_economy_market (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  seller_jid TEXT NOT NULL,
  item_id TEXT NOT NULL,
  item_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  price INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_market_group ON group_economy_market (tenant_id, group_jid, status);

CREATE TABLE IF NOT EXISTS group_farm_plots (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  member_jid TEXT NOT NULL,
  plot_index INTEGER NOT NULL DEFAULT 0,
  crop_id TEXT NOT NULL,
  planted_at DATETIME NOT NULL,
  ready_at DATETIME NOT NULL,
  UNIQUE (tenant_id, group_jid, member_jid, plot_index)
);

CREATE TABLE IF NOT EXISTS group_rpg_profiles (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  member_jid TEXT NOT NULL,
  hero_class TEXT NOT NULL DEFAULT 'Guerreiro',
  hp INTEGER NOT NULL DEFAULT 100,
  max_hp INTEGER NOT NULL DEFAULT 100,
  atk INTEGER NOT NULL DEFAULT 15,
  def_stat INTEGER NOT NULL DEFAULT 10,
  dungeon_floor INTEGER NOT NULL DEFAULT 1,
  pet_name TEXT NULL,
  pet_level INTEGER NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, group_jid, member_jid)
);

CREATE TABLE IF NOT EXISTS group_relationships (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  partner_a_jid TEXT NOT NULL,
  partner_b_jid TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  started_at DATETIME NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rel_group ON group_relationships (tenant_id, group_jid, status);

CREATE TABLE IF NOT EXISTS group_raffles (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  title TEXT NOT NULL,
  prize TEXT NOT NULL,
  created_by TEXT NOT NULL,
  participants_json TEXT NOT NULL,
  winner_jid TEXT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  ends_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_raffle_group ON group_raffles (tenant_id, group_jid, status);

CREATE TABLE IF NOT EXISTS group_game_sessions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  game_type TEXT NOT NULL,
  player_jid TEXT NULL,
  state_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_game_active ON group_game_sessions (tenant_id, group_jid, game_type, status);

CREATE TABLE IF NOT EXISTS group_rentals (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  expires_at DATETIME NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  last_payment_id TEXT NULL,
  notified_expiring INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, group_jid)
);

CREATE TABLE IF NOT EXISTS jwt_refresh_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  family_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  jti TEXT NOT NULL,
  user_agent TEXT NULL,
  ip_address TEXT NULL,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  replaced_by_id TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_refresh_user ON jwt_refresh_tokens (user_id, revoked_at);
CREATE INDEX IF NOT EXISTS idx_refresh_family ON jwt_refresh_tokens (family_id);
CREATE INDEX IF NOT EXISTS idx_refresh_exp ON jwt_refresh_tokens (expires_at);

CREATE TABLE IF NOT EXISTS jwt_revoked_tokens (
  jti TEXT PRIMARY KEY,
  user_id TEXT NULL,
  reason TEXT NULL,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_revoked_exp ON jwt_revoked_tokens (expires_at);

CREATE TABLE IF NOT EXISTS oauth_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_user_id TEXT NOT NULL,
  provider_email TEXT NULL,
  profile_json TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (provider, provider_user_id)
);
CREATE INDEX IF NOT EXISTS idx_oauth_user ON oauth_accounts (user_id);

CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  code_verifier TEXT NOT NULL,
  nonce TEXT NOT NULL,
  link_user_id TEXT NULL,
  redirect_after TEXT NULL,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_oauth_state_exp ON oauth_states (expires_at);

CREATE TABLE IF NOT EXISTS oauth_clients (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  client_id TEXT NOT NULL UNIQUE,
  client_secret_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  redirect_uris_json TEXT NOT NULL,
  scopes TEXT NOT NULL DEFAULT 'openid profile email groups:read messages:send',
  grant_types TEXT NOT NULL DEFAULT 'authorization_code client_credentials refresh_token',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_oauth_client_tenant ON oauth_clients (tenant_id, is_active);

CREATE TABLE IF NOT EXISTS oauth_authorization_codes (
  code_hash TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  scope TEXT NOT NULL,
  code_challenge TEXT NULL,
  code_challenge_method TEXT NULL,
  nonce TEXT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_oauth_code_exp ON oauth_authorization_codes (expires_at);

CREATE TABLE IF NOT EXISTS security_events (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NULL,
  user_id TEXT NULL,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium',
  ip_address TEXT NULL,
  user_agent TEXT NULL,
  details_json TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_sec_events_type_time ON security_events (event_type, created_at);
CREATE INDEX IF NOT EXISTS idx_sec_events_tenant ON security_events (tenant_id, created_at);

CREATE TABLE IF NOT EXISTS config_snapshots (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  target_name TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  reason TEXT NOT NULL,
  tone_label TEXT NULL,
  previous_comm_description TEXT NULL,
  items_json TEXT NOT NULL,
  applied_keys_json TEXT NULL,
  rolled_back_at DATETIME NULL,
  rolled_back_by TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_cfg_snap_tenant_target ON config_snapshots (tenant_id, target_type, target_id, created_at);

CREATE TABLE IF NOT EXISTS ai_usage_events (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  feature TEXT NOT NULL,
  provider TEXT NULL,
  route_id TEXT NULL,
  model_used TEXT NOT NULL,
  key_source TEXT NOT NULL DEFAULT 'tenant_byok',
  group_jid TEXT NULL,
  prompt_chars INTEGER NOT NULL DEFAULT 0,
  reply_chars INTEGER NOT NULL DEFAULT 0,
  estimated_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd REAL NOT NULL DEFAULT 0,
  saved_by_cache INTEGER NOT NULL DEFAULT 0,
  tokens_saved_estimate INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_ai_usage_tenant_time ON ai_usage_events (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ai_usage_feature ON ai_usage_events (tenant_id, feature);

CREATE TABLE IF NOT EXISTS tenant_ai_routes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  priority_order INTEGER NOT NULL DEFAULT 1,
  provider TEXT NOT NULL,
  credential_id TEXT NULL,
  model_id TEXT NOT NULL,
  tier TEXT NOT NULL DEFAULT 'free',
  modality_scope TEXT NOT NULL DEFAULT 'all',
  custom_base_url TEXT NULL,
  label TEXT NULL,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  cooldown_until DATETIME NULL,
  last_error TEXT NULL,
  last_latency_ms INTEGER NULL,
  total_requests INTEGER NOT NULL DEFAULT 0,
  total_failures INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_ai_routes_tenant_priority ON tenant_ai_routes (tenant_id, is_enabled, priority_order);

CREATE TABLE IF NOT EXISTS outbound_queue_jobs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  instance_id TEXT NOT NULL,
  target_jid TEXT NOT NULL,
  job_type TEXT NOT NULL DEFAULT 'TEXT',
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  last_error TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_out_queue_status ON outbound_queue_jobs (status, created_at);
CREATE INDEX IF NOT EXISTS idx_out_queue_inst ON outbound_queue_jobs (instance_id, status);

CREATE TABLE IF NOT EXISTS post_media_assets (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  media_type TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  original_size_bytes INTEGER NOT NULL,
  width INTEGER NULL,
  height INTEGER NULL,
  sha256 TEXT NOT NULL,
  binary_data BLOB NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pma_tenant_time ON post_media_assets (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_pma_tenant_hash ON post_media_assets (tenant_id, sha256);

CREATE TABLE IF NOT EXISTS post_lists (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NULL,
  category TEXT NOT NULL DEFAULT 'geral',
  status TEXT NOT NULL DEFAULT 'active',
  target_scope TEXT NOT NULL DEFAULT 'selected_groups',
  target_community_id TEXT NULL,
  target_group_jids_json TEXT NOT NULL,
  exclude_group_jids_json TEXT NULL,
  rotation_mode TEXT NOT NULL DEFAULT 'sequential',
  loop_enabled INTEGER NOT NULL DEFAULT 1,
  current_item_index INTEGER NOT NULL DEFAULT 0,
  items_per_run INTEGER NOT NULL DEFAULT 1,
  schedule_mode TEXT NOT NULL DEFAULT 'fixed_times',
  schedule_times_json TEXT NOT NULL,
  interval_minutes INTEGER NOT NULL DEFAULT 180,
  weekdays_json TEXT NOT NULL DEFAULT '[0,1,2,3,4,5,6]',
  timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  active_window_start TEXT NOT NULL DEFAULT '08:00',
  active_window_end TEXT NOT NULL DEFAULT '22:00',
  starts_at DATETIME NULL,
  ends_at DATETIME NULL,
  next_run_at DATETIME NULL,
  last_run_at DATETIME NULL,
  last_run_slot_key TEXT NULL,
  chip_strategy TEXT NOT NULL DEFAULT 'tenant_circulation',
  pinned_instance_id TEXT NULL,
  chip_rr_cursor INTEGER NOT NULL DEFAULT 0,
  inter_group_delay_min_sec INTEGER NOT NULL DEFAULT 8,
  inter_group_delay_max_sec INTEGER NOT NULL DEFAULT 24,
  simulate_typing INTEGER NOT NULL DEFAULT 1,
  cleanup_previous_post INTEGER NOT NULL DEFAULT 0,
  pin_message INTEGER NOT NULL DEFAULT 0,
  pin_duration_hours INTEGER NOT NULL DEFAULT 24,
  mention_mode TEXT NOT NULL DEFAULT 'none',
  auto_delete_after_minutes INTEGER NOT NULL DEFAULT 0,
  last_sent_message_keys_json TEXT NULL,
  default_ai_mode TEXT NOT NULL DEFAULT 'none',
  ai_tone TEXT NOT NULL DEFAULT 'vendas',
  ai_per_group_variation INTEGER NOT NULL DEFAULT 0,
  ai_custom_briefing TEXT NULL,
  total_runs INTEGER NOT NULL DEFAULT 0,
  total_messages_sent INTEGER NOT NULL DEFAULT 0,
  total_failures INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pl_tenant_status ON post_lists (tenant_id, status, schedule_mode);
CREATE INDEX IF NOT EXISTS idx_pl_sched_next ON post_lists (status, schedule_mode, next_run_at);

CREATE TABLE IF NOT EXISTS post_list_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  list_id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'TEXT',
  TEXT_body TEXT NULL,
  links_json TEXT NULL,
  media_asset_id TEXT NULL,
  media_url TEXT NULL,
  media_mime_type TEXT NULL,
  media_filename TEXT NULL,
  extra_media_json TEXT NULL,
  poll_options_json TEXT NULL,
  poll_selectable_count INTEGER NOT NULL DEFAULT 1,
  mention_mode_override TEXT NOT NULL DEFAULT 'inherit',
  auto_delete_after_minutes_override INTEGER NULL,
  spintax_enabled INTEGER NOT NULL DEFAULT 1,
  ai_mode TEXT NOT NULL DEFAULT 'inherit',
  ai_tone_override TEXT NULL,
  ai_preserve_links INTEGER NOT NULL DEFAULT 1,
  ai_briefing TEXT NULL,
  ai_analysis_json TEXT NULL,
  ai_score INTEGER NULL,
  ai_last_analyzed_at DATETIME NULL,
  send_count INTEGER NOT NULL DEFAULT 0,
  last_sent_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pli_list_order ON post_list_items (list_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_pli_tenant_list ON post_list_items (tenant_id, list_id, is_enabled);

CREATE TABLE IF NOT EXISTS post_dispatch_logs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  list_id TEXT NOT NULL,
  list_name TEXT NULL,
  item_id TEXT NOT NULL,
  item_title TEXT NULL,
  group_jid TEXT NOT NULL,
  group_name TEXT NULL,
  instance_id TEXT NULL,
  instance_name TEXT NULL,
  content_type TEXT NOT NULL,
  ai_mode_used TEXT NOT NULL DEFAULT 'none',
  ai_model_used TEXT NULL,
  rendered_text TEXT NULL,
  links_json TEXT NULL,
  media_source TEXT NULL,
  wa_message_id TEXT NULL,
  deleted_previous_msg INTEGER NOT NULL DEFAULT 0,
  pinned_msg INTEGER NOT NULL DEFAULT 0,
  pacing_delay_ms INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'sent',
  error_message TEXT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pdl_tenant_time ON post_dispatch_logs (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_pdl_list_time ON post_dispatch_logs (list_id, created_at);
CREATE INDEX IF NOT EXISTS idx_pdl_run ON post_dispatch_logs (run_id);

CREATE TABLE IF NOT EXISTS post_scheduled_cleanups (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  list_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  log_id TEXT NULL,
  group_jid TEXT NOT NULL,
  instance_id TEXT NULL,
  message_key_json TEXT NOT NULL,
  delete_at DATETIME NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  error_message TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_psc_due ON post_scheduled_cleanups (status, delete_at);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  route_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'in_progress',
  response_status INTEGER NULL,
  response_body_json TEXT NULL,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, route_key, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_idem_exp ON idempotency_keys (expires_at);

CREATE TABLE IF NOT EXISTS panel_inbox_messages (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  instance_id TEXT NULL,
  chat_jid TEXT NOT NULL,
  sender_jid TEXT NOT NULL,
  sender_name TEXT NULL,
  group_jid TEXT NULL,
  group_name TEXT NULL,
  direction TEXT NOT NULL DEFAULT 'IN',
  is_dm INTEGER NOT NULL DEFAULT 0,
  message_text TEXT NOT NULL,
  quoted_bot_text TEXT NULL,
  wa_message_id TEXT NULL,
  read_by_panel INTEGER NOT NULL DEFAULT 0,
  replied_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_inbox_tenant_time ON panel_inbox_messages (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_inbox_unread ON panel_inbox_messages (tenant_id, read_by_panel, direction);

CREATE TABLE IF NOT EXISTS group_rental_history (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  group_name TEXT NULL,
  payment_id TEXT NULL,
  provider TEXT NOT NULL DEFAULT 'mercadopago',
  amount REAL NOT NULL DEFAULT 0.00,
  days_added INTEGER NOT NULL DEFAULT 30,
  previous_expires_at DATETIME NULL,
  new_expires_at DATETIME NOT NULL,
  renewed_by TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_rental_hist_group ON group_rental_history (tenant_id, group_jid, created_at);

CREATE TABLE IF NOT EXISTS group_reports (
  id TEXT PRIMARY KEY,
  ticket_code TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  group_name TEXT NULL,
  reporter_jid TEXT NOT NULL,
  reporter_name TEXT NULL,
  reported_jid TEXT NULL,
  reported_name TEXT NULL,
  reason TEXT NOT NULL,
  message_excerpt TEXT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  resolved_by TEXT NULL,
  resolution_note TEXT NULL,
  resolved_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, ticket_code)
);
CREATE INDEX IF NOT EXISTS idx_reports_group_status ON group_reports (tenant_id, group_jid, status, created_at);

-- =====================================================================
-- SCHEMA v5 (FASES 12–17 + NEXUSMIND IA EVOLUTIVA)
-- =====================================================================

CREATE TABLE IF NOT EXISTS vip_plans (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NULL,
  price REAL NOT NULL DEFAULT 29.90,
  duration_days INTEGER NOT NULL DEFAULT 30,
  grace_days INTEGER NOT NULL DEFAULT 2,
  target_group_ids_json TEXT NOT NULL,
  auto_approve_join INTEGER NOT NULL DEFAULT 1,
  exempt_intro_captcha INTEGER NOT NULL DEFAULT 1,
  welcome_message TEXT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_vip_plans_tenant ON vip_plans (tenant_id, is_active);

CREATE TABLE IF NOT EXISTS vip_member_subscriptions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  vip_plan_id TEXT NOT NULL,
  member_phone TEXT NOT NULL,
  member_jid TEXT NULL,
  member_name TEXT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  amount_paid REAL NOT NULL DEFAULT 0.00,
  starts_at DATETIME NULL,
  expires_at DATETIME NULL,
  last_payment_id TEXT NULL,
  invite_url_issued TEXT NULL,
  reminder_72h_sent_at DATETIME NULL,
  reminder_24h_sent_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_vip_subs_tenant_status ON vip_member_subscriptions (tenant_id, status, expires_at);
CREATE INDEX IF NOT EXISTS idx_vip_subs_phone ON vip_member_subscriptions (tenant_id, member_phone);
CREATE INDEX IF NOT EXISTS idx_vip_subs_payment ON vip_member_subscriptions (last_payment_id);

CREATE TABLE IF NOT EXISTS tracked_links (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  short_code TEXT NOT NULL UNIQUE,
  target_url TEXT NOT NULL,
  post_list_id TEXT NULL,
  post_item_id TEXT NULL,
  group_jid TEXT NULL,
  group_name TEXT NULL,
  variant_key TEXT NOT NULL DEFAULT 'A',
  clicks_count INTEGER NOT NULL DEFAULT 0,
  unique_clicks_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_tracked_tenant ON tracked_links (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_tracked_group ON tracked_links (tenant_id, group_jid);

CREATE TABLE IF NOT EXISTS tracked_link_clicks (
  id TEXT PRIMARY KEY,
  tracked_link_id TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  user_agent_family TEXT NULL,
  clicked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_tlc_link ON tracked_link_clicks (tracked_link_id, clicked_at);
CREATE INDEX IF NOT EXISTS idx_tlc_link_ip ON tracked_link_clicks (tracked_link_id, ip_hash);

CREATE TABLE IF NOT EXISTS offer_cloner_rules (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  source_group_jids_json TEXT NOT NULL,
  target_group_jids_json TEXT NOT NULL,
  affiliate_tags_json TEXT NULL,
  rewrite_with_ai INTEGER NOT NULL DEFAULT 0,
  post_to_status INTEGER NOT NULL DEFAULT 0,
  trigger_keywords_json TEXT NULL,
  min_delay_sec INTEGER NOT NULL DEFAULT 15,
  cloned_count INTEGER NOT NULL DEFAULT 0,
  last_cloned_at DATETIME NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_cloner_tenant ON offer_cloner_rules (tenant_id, is_active);

CREATE TABLE IF NOT EXISTS crm_contacts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  contact_jid TEXT NOT NULL,
  phone TEXT NULL,
  name TEXT NULL,
  stage TEXT NOT NULL DEFAULT 'NEW',
  assigned_user_id TEXT NULL,
  tags_json TEXT NULL,
  notes TEXT NULL,
  ai_paused_until DATETIME NULL,
  lifetime_value REAL NOT NULL DEFAULT 0.00,
  interactions_count INTEGER NOT NULL DEFAULT 0,
  last_interaction_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, contact_jid)
);
CREATE INDEX IF NOT EXISTS idx_crm_stage ON crm_contacts (tenant_id, stage, last_interaction_at);

CREATE TABLE IF NOT EXISTS crm_quick_replies (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  shortcut TEXT NOT NULL,
  title TEXT NOT NULL,
  message_text TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'geral',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, shortcut)
);
CREATE INDEX IF NOT EXISTS idx_crm_qr_tenant ON crm_quick_replies (tenant_id);

CREATE TABLE IF NOT EXISTS omnichannel_channels (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  name TEXT NOT NULL,
  credentials_enc TEXT NOT NULL,
  webhook_secret TEXT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  metadata_json TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_omni_channels_tenant ON omnichannel_channels (tenant_id, platform);

CREATE TABLE IF NOT EXISTS omnichannel_bridges (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  wa_group_jid TEXT NOT NULL,
  wa_group_name TEXT NULL,
  remote_channel_id TEXT NOT NULL,
  remote_chat_id TEXT NOT NULL,
  direction TEXT NOT NULL DEFAULT 'bidirectional',
  bridge_media INTEGER NOT NULL DEFAULT 1,
  bridge_staff_alerts INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  forwarded_count INTEGER NOT NULL DEFAULT 0,
  last_forwarded_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_omni_bridges_wa ON omnichannel_bridges (tenant_id, wa_group_jid, is_active);
CREATE INDEX IF NOT EXISTS idx_omni_bridges_remote ON omnichannel_bridges (remote_channel_id, remote_chat_id);

CREATE TABLE IF NOT EXISTS ai_group_memories (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  memory_type TEXT NOT NULL DEFAULT 'fact',
  content_key TEXT NOT NULL,
  content_value TEXT NOT NULL,
  confidence REAL NOT NULL DEFAULT 0.7,
  hit_count INTEGER NOT NULL DEFAULT 1,
  source_member_name TEXT NULL,
  is_pinned INTEGER NOT NULL DEFAULT 0,
  last_seen_at DATETIME NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, group_jid, memory_type, content_key)
);
CREATE INDEX IF NOT EXISTS idx_group_mem_lookup ON ai_group_memories (tenant_id, group_jid, is_pinned, hit_count);

CREATE TABLE IF NOT EXISTS ai_person_profiles (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  scope_group_jid TEXT NOT NULL,
  person_jid TEXT NOT NULL,
  person_phone TEXT NULL,
  display_name TEXT NULL,
  is_admin_identity INTEGER NOT NULL DEFAULT 0,
  nicknames_json TEXT NULL,
  traits_json TEXT NULL,
  interests_json TEXT NULL,
  facts_json TEXT NULL,
  humor_affinity INTEGER NOT NULL DEFAULT 50,
  interactions_count INTEGER NOT NULL DEFAULT 0,
  last_interaction_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, scope_group_jid, person_jid)
);
CREATE INDEX IF NOT EXISTS idx_person_admin ON ai_person_profiles (tenant_id, is_admin_identity, person_phone);
CREATE INDEX IF NOT EXISTS idx_person_group ON ai_person_profiles (tenant_id, scope_group_jid, interactions_count);

CREATE TABLE IF NOT EXISTS ai_group_moments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  group_name TEXT NULL,
  moment_type TEXT NOT NULL DEFAULT 'quote',
  title TEXT NOT NULL,
  quote_text TEXT NOT NULL,
  author_jid TEXT NULL,
  author_name TEXT NULL,
  meme_top_text TEXT NULL,
  meme_bottom_text TEXT NULL,
  reactions_score INTEGER NOT NULL DEFAULT 1,
  shared_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_moments_group ON ai_group_moments (tenant_id, group_jid, created_at);

CREATE TABLE IF NOT EXISTS group_activity_hourly (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  bucket_date TEXT NOT NULL,
  weekday INTEGER NOT NULL DEFAULT 0,
  hour_of_day INTEGER NOT NULL DEFAULT 0,
  messages_count INTEGER NOT NULL DEFAULT 0,
  joins_count INTEGER NOT NULL DEFAULT 0,
  leaves_count INTEGER NOT NULL DEFAULT 0,
  moderation_actions_count INTEGER NOT NULL DEFAULT 0,
  commands_count INTEGER NOT NULL DEFAULT 0,
  ai_replies_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_gah_tenant_date ON group_activity_hourly (tenant_id, bucket_date);
CREATE INDEX IF NOT EXISTS idx_gah_group_heat ON group_activity_hourly (tenant_id, group_jid, weekday, hour_of_day);

-- =====================================================================
-- SCHEMA v6 (ESTUDOS INTERATIVOS, CADÊNCIA ANTI-REPETIÇÃO, ACERVO PDF & DIRECIONAMENTO EDUCADO)
-- =====================================================================

CREATE TABLE IF NOT EXISTS group_study_sessions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  community_id TEXT NULL,
  theme TEXT NOT NULL,
  title TEXT NOT NULL,
  content_text TEXT NOT NULL,
  questions_json TEXT NOT NULL,
  participants_json TEXT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  anchor_message_id TEXT NULL,
  bot_replies_count INTEGER NOT NULL DEFAULT 0,
  summary_text TEXT NULL,
  started_at DATETIME NOT NULL,
  expires_at DATETIME NULL,
  concluded_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_study_group_status ON group_study_sessions (tenant_id, group_jid, status, started_at);

CREATE TABLE IF NOT EXISTS group_auto_event_state (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  event_key TEXT NOT NULL,
  last_triggered_at DATETIME NULL,
  daily_date TEXT NULL,
  daily_count INTEGER NOT NULL DEFAULT 0,
  human_msgs_since_last INTEGER NOT NULL DEFAULT 0,
  recent_items_json TEXT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, group_jid, event_key)
);
CREATE INDEX IF NOT EXISTS idx_auto_event_group ON group_auto_event_state (tenant_id, group_jid);

CREATE TABLE IF NOT EXISTS pdf_library_sources (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  scope_type TEXT NOT NULL DEFAULT 'GLOBAL',
  scope_id TEXT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  source_kind TEXT NOT NULL DEFAULT 'direct_pdf',
  tags_json TEXT NULL,
  indexed_items_json TEXT NULL,
  last_indexed_at DATETIME NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pdf_src_tenant_scope ON pdf_library_sources (tenant_id, is_active, scope_type, scope_id);

CREATE TABLE IF NOT EXISTS topic_redirect_incidents (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  group_jid TEXT NOT NULL,
  member_jid TEXT NOT NULL,
  member_name TEXT NULL,
  detected_topic TEXT NULL,
  target_group_jid TEXT NULL,
  target_group_name TEXT NULL,
  warning_count INTEGER NOT NULL DEFAULT 1,
  strike_applied INTEGER NOT NULL DEFAULT 0,
  message_excerpt TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_topic_inc_member ON topic_redirect_incidents (tenant_id, group_jid, member_jid, created_at);
CREATE INDEX IF NOT EXISTS idx_topic_inc_group ON topic_redirect_incidents (tenant_id, group_jid, created_at);
