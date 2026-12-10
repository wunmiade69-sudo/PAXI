import type { Json } from '@/lib/supabase/database.types';

export interface NotificationType {
  id: string;
  name: string;
  description: string | null;
  default_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserNotification {
  id: string;
  user_id: string;
  notification_type_id: string | null;
  type_name?: string; // Denormalized from notification_types
  title: string;
  body: string;
  is_read: boolean;
  metadata: Json;
  created_at: string;
}

export interface AdminBroadcast {
  id: string;
  admin_user_id: string | null;
  audience: 'all' | 'vip_only' | 'event_specific';
  title: string;
  body: string;
  scheduled_at: string | null;
  sent_at: string | null;
  status: 'draft' | 'scheduled' | 'sent' | 'failed';
  metadata: Record<string, any> | null;
  created_at: string;
}
