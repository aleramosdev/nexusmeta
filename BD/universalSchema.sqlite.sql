CREATE TABLE IF NOT EXISTS universal_media_hashes (
  id TEXT PRIMARY KEY,
  sha256_hash TEXT NOT NULL,
  file_sha256_b64 TEXT NULL,
  perceptual_hash TEXT NULL,
  dhash_u64 INTEGER NULL,
  dhash_prefix INTEGER NULL,
  text_normalized_hash TEXT NULL,
  media_type TEXT NOT NULL,
  verdict TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  risk_category TEXT NOT NULL DEFAULT 'unknown',
  confidence INTEGER NOT NULL DEFAULT 0,
  ai_summary TEXT NULL,
  sample_preview TEXT NULL,
  hit_count INTEGER NOT NULL DEFAULT 1,
  tokens_saved_estimate INTEGER NOT NULL DEFAULT 0,
  source_tenant_id TEXT NULL,
  reviewed_by TEXT NULL,
  reviewed_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (sha256_hash)
);
CREATE INDEX IF NOT EXISTS idx_univ_filesha ON universal_media_hashes (file_sha256_b64);
CREATE INDEX IF NOT EXISTS idx_univ_phash ON universal_media_hashes (perceptual_hash);
CREATE INDEX IF NOT EXISTS idx_umh_dhash_prefix ON universal_media_hashes (media_type, dhash_prefix);
CREATE INDEX IF NOT EXISTS idx_univ_texthash ON universal_media_hashes (text_normalized_hash);
CREATE INDEX IF NOT EXISTS idx_univ_verdict ON universal_media_hashes (verdict, media_type);

CREATE TABLE IF NOT EXISTS universal_list_entries (
  id TEXT PRIMARY KEY,
  list_type TEXT NOT NULL,
  match_type TEXT NOT NULL,
  pattern_value TEXT NOT NULL,
  reason TEXT NULL,
  severity TEXT NOT NULL DEFAULT 'medium',
  hit_count INTEGER NOT NULL DEFAULT 0,
  added_by_tenant_id TEXT NULL,
  added_by_user TEXT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  expires_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (list_type, match_type, pattern_value)
);
CREATE INDEX IF NOT EXISTS idx_univ_list_active ON universal_list_entries (is_active, list_type, match_type);

CREATE TABLE IF NOT EXISTS universal_review_queue (
  id TEXT PRIMARY KEY,
  ticket_code TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  instance_id TEXT NULL,
  group_jid TEXT NOT NULL,
  group_name TEXT NOT NULL,
  community_id TEXT NULL,
  sender_jid TEXT NOT NULL,
  sender_name TEXT NULL,
  sender_phone TEXT NULL,
  message_key_json TEXT NULL,
  media_type TEXT NOT NULL,
  sha256_hash TEXT NULL,
  perceptual_hash TEXT NULL,
  content_excerpt TEXT NULL,
  media_preview_b64 TEXT NULL,
  bot_reason TEXT NOT NULL,
  ai_confidence INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'PENDING',
  decided_by TEXT NULL,
  decided_via TEXT NULL,
  decision_notes TEXT NULL,
  decided_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (ticket_code)
);
CREATE INDEX IF NOT EXISTS idx_review_tenant_status ON universal_review_queue (tenant_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_review_hash ON universal_review_queue (sha256_hash);
