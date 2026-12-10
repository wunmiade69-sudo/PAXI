import { supabase } from '@lib/supabase/supabaseClient';

export async function getMyAirdropPoints(): Promise<number> {
  const { data, error } = await supabase
    .from('airdrop_points_ledger')
    .select('points');

  if (error) throw new Error(error.message);
  return (data ?? []).reduce((sum, row: any) => sum + Number(row.points), 0);
}
