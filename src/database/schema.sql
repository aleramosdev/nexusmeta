-- Tabela de Usuarios (Cadastro Fechado - Apenas Superadmin ou Insercao Manual)
CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(36) PRIMARY KEY,
    username VARCHAR(100) NOT NULL UNIQUE,
    email VARCHAR(150) NULL UNIQUE,
    secondary_email VARCHAR(150) NULL,
    password_hash VARCHAR(255) NOT NULL,
    phone VARCHAR(30) NOT NULL UNIQUE,
    secondary_phone VARCHAR(30) NULL,
    name VARCHAR(100) NOT NULL,
    role ENUM('superhiperadmin', 'superadmin', 'admin', 'user') DEFAULT 'user',
    is_active BOOLEAN DEFAULT TRUE,
    billing_status ENUM('active', 'paused', 'blocked') DEFAULT 'active',
    payment_due_day INT DEFAULT 10,
    plan_name VARCHAR(100) DEFAULT 'Plano Profissional',
    plan_value DECIMAL(10,2) DEFAULT 0.00,
    is_trial BOOLEAN DEFAULT FALSE,
    trial_ends_at DATETIME NULL,
    last_billing_notified_at TIMESTAMP NULL,
    must_change_password BOOLEAN DEFAULT FALSE,
    two_factor_enabled BOOLEAN DEFAULT FALSE,
    two_factor_channel ENUM('whatsapp', 'email', 'sms') DEFAULT 'whatsapp',
    failed_login_attempts INT DEFAULT 0,
    locked_until TIMESTAMP NULL,
    last_login_at TIMESTAMP NULL,
    last_login_ip VARCHAR(45) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_users_username (username),
    INDEX idx_users_email (email),
    INDEX idx_users_phone (phone)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabela de Desafios de Verificacao em Duas Etapas (2FA)
CREATE TABLE IF NOT EXISTS two_factor_challenges (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    code_hash VARCHAR(64) NOT NULL,
    temp_token VARCHAR(255) NOT NULL UNIQUE,
    channel ENUM('whatsapp', 'email', 'sms') NOT NULL DEFAULT 'whatsapp',
    expires_at TIMESTAMP NOT NULL,
    attempts_left INT DEFAULT 3,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_2fa_token (temp_token),
    INDEX idx_2fa_user (user_id),
    CONSTRAINT fk_2fa_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabela de Tokens e Codigos OTP para Redefinicao de Senha (WhatsApp / SMS / Email)
CREATE TABLE IF NOT EXISTS password_reset_otps (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    otp_hash VARCHAR(64) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    attempts_left INT DEFAULT 3,
    expires_at TIMESTAMP NOT NULL,
    used_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_otp_user (user_id),
    INDEX idx_otp_phone (phone),
    CONSTRAINT fk_otp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabela de Sessoes Ativas
CREATE TABLE IF NOT EXISTS user_sessions (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    token_hash VARCHAR(64) NOT NULL,
    ip_address VARCHAR(45) NOT NULL,
    user_agent VARCHAR(255) NULL,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_sessions_token (token_hash),
    INDEX idx_sessions_user (user_id),
    CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabela de Auditoria e Logs de Seguranca contra Intrusoes e Forca Bruta
CREATE TABLE IF NOT EXISTS security_audit_logs (
    id VARCHAR(36) PRIMARY KEY,
    event_type VARCHAR(50) NOT NULL,
    username VARCHAR(100) NULL,
    user_id VARCHAR(36) NULL,
    ip_address VARCHAR(45) NOT NULL,
    user_agent VARCHAR(255) NULL,
    details JSON NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_audit_event (event_type),
    INDEX idx_audit_created (created_at),
    INDEX idx_audit_ip (ip_address)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabela de Lista Negra Global Compartilhada (Inteligência Central de Ameaças entre Todos os Usuários)
CREATE TABLE IF NOT EXISTS global_blacklist (
    id VARCHAR(36) PRIMARY KEY,
    phone VARCHAR(30) NOT NULL UNIQUE,
    name VARCHAR(150) NULL,
    profile_picture_url TEXT NULL,
    country_code VARCHAR(10) NULL,
    country_name VARCHAR(100) NULL,
    state_region VARCHAR(100) NULL,
    carrier_or_origin VARCHAR(150) NULL,
    risk_score INT DEFAULT 100,
    threat_level ENUM('medium', 'high', 'critical') DEFAULT 'high',
    reason VARCHAR(255) NOT NULL,
    source ENUM('manual', 'community', 'threat_intel', 'auto_ban', 'bot_detection') DEFAULT 'manual',
    evidence_details TEXT NULL,
    reported_by_username VARCHAR(100) NULL,
    hits_count INT DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_gbl_phone (phone),
    INDEX idx_gbl_country (country_code),
    INDEX idx_gbl_threat (threat_level)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabela de Proxies Residenciais e Moveis (Anti-Ban de Rede)
CREATE TABLE IF NOT EXISTS network_proxies (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NULL,
    name VARCHAR(100) NOT NULL,
    protocol ENUM('http', 'https', 'socks5') NOT NULL DEFAULT 'socks5',
    host VARCHAR(255) NOT NULL,
    port INT NOT NULL,
    username VARCHAR(255) NULL,
    password VARCHAR(255) NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_tested_at TIMESTAMP NULL,
    last_status ENUM('online', 'offline', 'error') NULL,
    last_latency_ms INT NULL,
    last_ip_detected VARCHAR(64) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_proxy_active (is_active),
    INDEX idx_proxy_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabela de Multi-Instancias / Pool de Chips
CREATE TABLE IF NOT EXISTS whatsapp_instances (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NULL,
    name VARCHAR(100) NOT NULL,
    phone_number VARCHAR(50) NULL,
    status ENUM('connected', 'connecting', 'disconnected', 'qrcode') NOT NULL DEFAULT 'disconnected',
    qr_code TEXT NULL,
    proxy_id VARCHAR(36) NULL,
    daily_messages_sent INT NOT NULL DEFAULT 0,
    max_daily_messages INT NOT NULL DEFAULT 100,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_activity_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_inst_status (status),
    INDEX idx_inst_active (is_active),
    INDEX idx_inst_user (user_id),
    CONSTRAINT fk_inst_proxy FOREIGN KEY (proxy_id) REFERENCES network_proxies(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabela de Aquecimento de Chips (Chip Warming)
CREATE TABLE IF NOT EXISTS chip_warming_schedules (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NULL,
    name VARCHAR(100) NOT NULL,
    source_instance_id VARCHAR(36) NOT NULL,
    target_instance_id VARCHAR(36) NOT NULL,
    interval_minutes_min INT NOT NULL DEFAULT 15,
    interval_minutes_max INT NOT NULL DEFAULT 45,
    messages_pool JSON NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    last_sent_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_warming_active (is_active),
    INDEX idx_warming_user (user_id),
    CONSTRAINT fk_warm_src FOREIGN KEY (source_instance_id) REFERENCES whatsapp_instances(id) ON DELETE CASCADE,
    CONSTRAINT fk_warm_tgt FOREIGN KEY (target_instance_id) REFERENCES whatsapp_instances(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Logs de Troca de Mensagens de Aquecimento Orgânico P2P
CREATE TABLE IF NOT EXISTS chip_warming_logs (
    id VARCHAR(36) PRIMARY KEY,
    schedule_id VARCHAR(36) NULL,
    source_instance_id VARCHAR(36) NOT NULL,
    target_instance_id VARCHAR(36) NOT NULL,
    source_phone VARCHAR(50) NULL,
    target_phone VARCHAR(50) NULL,
    message TEXT NOT NULL,
    delay_seconds INT DEFAULT 0,
    status VARCHAR(50) NOT NULL DEFAULT 'sent',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_warming_logs_created (created_at),
    INDEX idx_warming_logs_schedule (schedule_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabela de Notificacoes e Alertas (Telegram & Discord)
CREATE TABLE IF NOT EXISTS system_notifications (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NULL,
    telegram_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    telegram_bot_token VARCHAR(255) NULL,
    telegram_chat_id VARCHAR(100) NULL,
    discord_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    discord_webhook_url TEXT NULL,
    notify_disconnect BOOLEAN NOT NULL DEFAULT TRUE,
    notify_raid_attack BOOLEAN NOT NULL DEFAULT TRUE,
    notify_user_lock BOOLEAN NOT NULL DEFAULT TRUE,
    notify_queue_finished BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_notif_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabela de Chaves de API para Webhooks e Integracao Externa
CREATE TABLE IF NOT EXISTS api_keys (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NULL,
    name VARCHAR(100) NOT NULL,
    key_hash VARCHAR(64) NOT NULL UNIQUE,
    key_prefix VARCHAR(16) NOT NULL,
    permissions JSON NOT NULL,
    rate_limit_per_minute INT NOT NULL DEFAULT 60,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_used_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_api_prefix (key_prefix),
    INDEX idx_api_active (is_active),
    INDEX idx_api_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabela de Persistencia Multi-Tenant de Configuracoes e Estado (Cloud SQL Sync)
CREATE TABLE IF NOT EXISTS tenant_storage (
    id VARCHAR(120) PRIMARY KEY,
    tenant_id VARCHAR(36) NOT NULL,
    storage_key VARCHAR(64) NOT NULL,
    payload LONGTEXT NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_tenant_key (tenant_id, storage_key),
    INDEX idx_ts_tenant (tenant_id),
    INDEX idx_ts_key (storage_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabela Relacional de Links e Campanhas Cadastradas (Promotions)
CREATE TABLE IF NOT EXISTS promotions_catalog (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
    title VARCHAR(200) NOT NULL,
    link TEXT NOT NULL,
    niche VARCHAR(100) NOT NULL DEFAULT 'Geral',
    description TEXT NULL,
    custom_template LONGTEXT NULL,
    variations JSON NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    posts_count INT NOT NULL DEFAULT 0,
    last_posted_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_promo_tenant (tenant_id),
    INDEX idx_promo_enabled (enabled)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabela Relacional de Grupos do WhatsApp (Targets)
CREATE TABLE IF NOT EXISTS whatsapp_groups_catalog (
    id VARCHAR(120) PRIMARY KEY,
    tenant_id VARCHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
    name VARCHAR(255) NOT NULL,
    description LONGTEXT NULL,
    is_read_only BOOLEAN NOT NULL DEFAULT FALSE,
    participants_count INT NOT NULL DEFAULT 0,
    owner_phone VARCHAR(50) NULL,
    i_am_admin BOOLEAN NOT NULL DEFAULT FALSE,
    is_owner BOOLEAN NOT NULL DEFAULT FALSE,
    source VARCHAR(30) NOT NULL DEFAULT 'whatsapp_sync',
    manual_link TEXT NULL,
    ai_can_post BOOLEAN NULL,
    ai_reason TEXT NULL,
    ai_matched_promotion_id VARCHAR(64) NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_wg_tenant (tenant_id),
    INDEX idx_wg_admin (i_am_admin)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabela de Solicitacoes de Titulares LGPD
CREATE TABLE IF NOT EXISTS lgpd_requests_log (
    protocol VARCHAR(64) PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL,
    phone VARCHAR(40) NULL,
    request_type VARCHAR(40) NOT NULL,
    message TEXT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'recebido',
    received_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_lgpd_email (email),
    INDEX idx_lgpd_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabela de Pagamentos e Faturas PIX (Mercado Pago Produção)
CREATE TABLE IF NOT EXISTS payments (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    external_payment_id VARCHAR(100) UNIQUE,
    amount DECIMAL(10, 2) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    payment_method VARCHAR(50) NOT NULL DEFAULT 'pix',
    qr_code TEXT,
    qr_code_base64 LONGTEXT,
    payer_email VARCHAR(150),
    payer_phone VARCHAR(50),
    plan_name VARCHAR(100),
    paid_at DATETIME NULL,
    abandoned_reminder_sent BOOLEAN DEFAULT FALSE,
    last_reminder_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_user_id (user_id),
    INDEX idx_external_payment_id (external_payment_id),
    INDEX idx_status (status),
    INDEX idx_abandoned (status, abandoned_reminder_sent, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Faturas associadas ao ciclo mensal. A competência evita PIX duplicado.
CREATE TABLE IF NOT EXISTS billing_invoices (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    competence CHAR(7) NOT NULL,
    amount DECIMAL(10, 2) NOT NULL,
    status ENUM('pending', 'approved', 'overdue', 'blocked', 'cancelled') NOT NULL DEFAULT 'pending',
    external_payment_id VARCHAR(100) NULL,
    due_at DATETIME NOT NULL,
    paid_at DATETIME NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_invoice_user_competence (user_id, competence),
    UNIQUE KEY uq_invoice_external_payment (external_payment_id),
    INDEX idx_invoice_status_due (status, due_at),
    CONSTRAINT fk_invoice_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabela de Dispositivos Confiáveis (Dispensa 2FA em dispositivos já autenticados)
CREATE TABLE IF NOT EXISTS trusted_devices (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    device_token VARCHAR(255) NOT NULL UNIQUE,
    device_name VARCHAR(150) NULL,
    ip_address VARCHAR(45) NULL,
    user_agent TEXT NULL,
    last_used_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_user_id (user_id),
    INDEX idx_device_token (device_token)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabela de Hashes de Mídias e Conteúdos (Imagens, Figurinhas, Emojis, Áudios e Textos)
-- Evita chamadas repetidas à IA externa, economizando 100% de tokens em conteúdos duplicados
CREATE TABLE IF NOT EXISTS media_hashes (
    id VARCHAR(36) PRIMARY KEY,
    hash VARCHAR(64) NOT NULL UNIQUE,
    media_type ENUM('sticker', 'image', 'audio', 'video', 'text', 'emoji') NOT NULL DEFAULT 'image',
    verdict ENUM('allowed', 'blocked', 'needs_review') NOT NULL DEFAULT 'allowed',
    category VARCHAR(50) NOT NULL DEFAULT 'safe',
    reason TEXT NULL,
    hit_count INT DEFAULT 1,
    first_seen_group_id VARCHAR(100) NULL,
    first_seen_sender_phone VARCHAR(50) NULL,
    last_hit_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_media_hash (hash),
    INDEX idx_media_verdict (verdict),
    INDEX idx_media_type (media_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
