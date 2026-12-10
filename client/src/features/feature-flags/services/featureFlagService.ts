import { useAdminStore } from '@stores/adminStore';
import { callAdminFunction } from '@features/admin/services/adminFunctionClient';
import type { FeatureFlag } from '../types/featureFlag.types';

// PAXI administrator contract: Emergency Controls use the same authenticated
// transport as other privileged panels. The browser contributes only the
// short-lived admin session token; authorization and feature-flag writes stay
// exclusively inside the Edge Function.
async function callFunction<T extends Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const sessionToken = useAdminStore.getState().sessionToken;
  if (!sessionToken) throw new Error('Administrator session expired. Reopen the dashboard in Telegram and try again.');
  return callAdminFunction<T>('admin-legacy-config', { sessionToken, ...body });
}

export async function getFeatureFlags(): Promise<FeatureFlag[]> {
  const data = await callFunction<{ flags?: FeatureFlag[] }>({ mode: 'feature_flags_list' });
  return data.flags ?? [];
}

export async function getFeatureFlag(name: string): Promise<FeatureFlag | null> {
  const flags = await getFeatureFlags();
  return flags.find((f: any) => f.name === name) ?? null;
}

export async function toggleFeatureFlag(flagId: string, isEnabled: boolean, _adminUserId: string): Promise<FeatureFlag> {
  const data = await callFunction<{ flag: FeatureFlag }>({ mode: 'feature_flags_toggle', flagId, isEnabled });
  return data.flag;
}
