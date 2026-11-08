export interface User {
    id: string;
    username: string;
    email: string | null;
    secondary_email?: string | null;
    password_hash: string;
    phone: string;
    secondary_phone?: string | null;
    name: string;
    role: 'superhiperadmin' | 'superadmin' | 'admin' | 'user';
    is_active: boolean;
    billing_status?: 'active' | 'paused' | 'blocked';
    payment_due_day?: number;
    plan_name?: string;
    plan_value?: number;
    is_trial?: boolean;
    trial_ends_at?: Date | null;
    last_billing_notified_at?: Date | null;
    must_change_password: boolean;
    two_factor_enabled: boolean;
    two_factor_channel: 'whatsapp' | 'email' | 'sms';
    failed_login_attempts: number;
    locked_until: Date | null;
    last_login_at: Date | null;
    last_login_ip: string | null;
    created_at: Date;
    updated_at: Date;
}

export interface UserPublicProfile {
    id: string;
    username: string;
    email?: string | null;
    secondary_email?: string | null;
    phone: string;
    secondary_phone?: string | null;
    name: string;
    role: 'superhiperadmin' | 'superadmin' | 'admin' | 'user';
    is_active: boolean;
    billing_status?: 'active' | 'paused' | 'blocked';
    payment_due_day?: number;
    plan_name?: string;
    plan_value?: number;
    is_trial?: boolean;
    trial_ends_at?: Date | null;
    last_billing_notified_at?: Date | null;
    must_change_password?: boolean;
    two_factor_enabled?: boolean;
    two_factor_channel?: 'whatsapp' | 'email' | 'sms';
    failed_login_attempts: number;
    is_locked: boolean;
    last_login_at: Date | null;
    created_at: Date;
}

export interface AuthSession {
    id: string;
    user_id: string;
    token_hash: string;
    ip_address: string;
    user_agent: string | null;
    expires_at: Date;
    created_at: Date;
}

export interface TwoFactorChallenge {
    id: string;
    user_id: string;
    code_hash: string;
    temp_token: string;
    channel: 'whatsapp' | 'email' | 'sms' | 'all';
    expires_at: Date;
    attempts_left: number;
    created_at: Date;
}

export interface PasswordResetOtp {
    id: string;
    user_id: string;
    otp_hash: string;
    phone: string;
    attempts_left: number;
    expires_at: Date;
    used_at: Date | null;
    created_at: Date;
}

export interface LoginResult {
    requires2FA?: boolean;
    twoFactorTempToken?: string;
    twoFactorChannel?: 'whatsapp' | 'email' | 'sms' | 'all';
    maskedDestination?: string;
    mustChangePassword?: boolean;
    user?: UserPublicProfile;
    token?: string;
    emergencyCode?: string;
    externalDeliveryFailed?: boolean;
    deliverySummary?: {
        whatsapp?: { attempted: boolean; delivered: boolean; reason?: string };
        email?: { attempted: boolean; delivered: boolean; reason?: string; recipient?: string };
        sms?: { attempted: boolean; delivered: boolean; reason?: string };
    };
    availableChannels?: Array<'whatsapp' | 'email' | 'sms'>;
    deviceTrusted?: boolean;
}

export interface TrustedDevice {
    id: string;
    userId: string;
    deviceToken: string;
    deviceName?: string | null;
    ipAddress?: string | null;
    userAgent?: string | null;
    lastUsedAt: string;
    createdAt: string;
}
