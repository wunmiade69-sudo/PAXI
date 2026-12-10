export interface AdminRole {
  id: string;
  name: string;
  description: string;
  permissions: Record<string, Record<string, boolean>>;
  created_at: string;
  updated_at: string;
}

export interface AdminUser {
  id: string;
  user_id: string;
  role_id: string;
  is_active: boolean;
  admin_password_hash: string | null;
  last_login_at: string | null;
  password_reset_required: boolean;
  created_at: string;
  created_by: string | null;
  role_name?: string;
  permissions?: Record<string, Record<string, boolean>>;
}

export interface AdminSession {
  id: string;
  admin_user_id: string;
  session_token: string;
  expires_at: string;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface AdminAuthResponse {
  isAdmin: boolean;
  adminUserId?: string;
  role?: string;
  permissions?: Record<string, Record<string, boolean>>;
  sessionToken?: string;
  sessionId?: string;
  expiresAt?: string;
  telegramId?: string;
}
