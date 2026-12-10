export interface SecurityFlag {
  id: string;
  user_id: string;
  flag_type: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string | null;
  is_active: boolean;
  triggered_by: string | null;
  triggered_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
  metadata: Record<string, any> | null;
  created_at: string;
  updated_at: string;
}

export interface ManualReviewQueueItem {
  id: string;
  user_id: string;
  reason: string;
  status: 'pending' | 'in_review' | 'resolved';
  assigned_to: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}
