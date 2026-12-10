import { supabase } from '@lib/supabase/supabaseClient';

export interface ConversionRate {
  ratePointsPerPaxi: number;
  minPointsPerConversion: number;
  isUnlocked: boolean;
}

export async function getConversionRate(): Promise<ConversionRate | null> {
  const { data, error } = await supabase
    .from('points_conversion_config')
    .select('rate_points_per_paxi::text, min_points_per_conversion::text, is_unlocked')
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;
  return {
    ratePointsPerPaxi: parseFloat(data.rate_points_per_paxi),
    minPointsPerConversion: parseFloat(data.min_points_per_conversion),
    isUnlocked: data.is_unlocked,
  };
}

export async function convertPointsToPaxi(pointsAmount: number): Promise<{ paxiCredited: number }> {
  const idempotencyKey =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `conv-${Date.now()}-${Math.random()}`;

  const { data, error } = await supabase.functions.invoke('convert-points', {
    body: { pointsAmount, idempotencyKey },
  });
  if (error) throw new Error(error.message ?? 'Conversion failed');
  if (data?.error) throw new Error(data.error);
  const credited = data?.result?.paxi_credited;
  const paxiCredited = typeof credited === 'number' || typeof credited === 'string' && credited.trim() !== ''
    ? Number(credited) : Number.NaN;
  if (!Number.isFinite(paxiCredited) || paxiCredited <= 0) {
    throw new Error('Conversion could not be confirmed. Check your wallet history before trying again.');
  }
  return { paxiCredited };
}
