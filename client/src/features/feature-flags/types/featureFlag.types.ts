export interface FeatureFlag {
  id: string;
  name: string;
  is_enabled: boolean;
  description: string | null;
  last_updated_by: string | null;
  created_at: string;
  updated_at: string;
}
