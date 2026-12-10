export interface AdProvider {
  id: string;
  name: string;
  is_active: boolean;
  config: Record<string, any>;
  created_at: string;
  updated_at: string;
}

export interface AdConfig {
  id: string;
  ad_provider_id: string;
  ad_type: string;
  reward_amount: number;
  reward_currency: string;
  daily_limit: number;
  cooldown_seconds: number;
  is_active: boolean;
  metadata: Record<string, any> | null;
  created_at: string;
  updated_at: string;
}

export interface UserAdEvent {
  id: string;
  user_id: string;
  ad_config_id: string;
  event_type: 'watched' | 'rewarded';
  reward_granted: number | null;
  reward_currency: string | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}
