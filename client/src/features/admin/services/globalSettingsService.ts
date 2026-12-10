import { configService } from '@/lib/config/configService';
import { useAdminStore } from '@stores/adminStore';
import { callAdminFunction } from './adminFunctionClient';

export interface GlobalSetting {
  id: string;
  key: string;
  value: Record<string, any>;
  description: string;
  updatedAt: string;
  updatedBy: string | null;
}

async function callFunction(body: Record<string, unknown>) {
  const sessionToken = useAdminStore.getState().sessionToken;
  if (!sessionToken) throw new Error('Admin session is missing or expired.');

  return callAdminFunction<{ settings?: unknown[]; setting?: unknown; success?: boolean }>('admin-legacy-config', { sessionToken, ...body });
}

function toAdminMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : 'Administrator request failed.';
  if (/sessionToken and mode are required|session.*(missing|expired)|administrator session/i.test(message)) {
    return 'Administrator session unavailable. Close and reopen PAXI through Telegram, then try again.';
  }
  return message;
}

function mapRow(row: unknown): GlobalSetting {
  if (!row || typeof row !== 'object' || !('id' in row) || typeof row.id !== 'string' ||
      !('key' in row) || typeof row.key !== 'string' || !('value' in row) ||
      !row.value || typeof row.value !== 'object' || Array.isArray(row.value)) {
    throw new Error('Administrator setting response is invalid.');
  }
  return {
    id: row.id,
    key: row.key,
    value: row.value as GlobalSetting['value'],
    description: 'description' in row && typeof row.description === 'string' ? row.description : '',
    updatedAt: 'updated_at' in row && typeof row.updated_at === 'string' ? row.updated_at : '',
    updatedBy: 'updated_by' in row && typeof row.updated_by === 'string' ? row.updated_by : null,
  };
}

/**
 * Service for managing global settings through the admin panel.
 * Handles bidirectional sync between the database and the in-memory config service.
 *
 * NOTE: previously called `global_config` directly from the browser
 * client. That table has zero RLS policies for any role (not even
 * authenticated), and the admin panel doesn't hold a real Supabase Auth
 * session in the first place - every read AND write here was silently
 * failing. Now routed through admin-legacy-config (service role),
 * same public API so callers (SettingsSection, SpinsSection, etc.)
 * didn't need to change.
 */
export class GlobalSettingsService {
  private static lastError = '';

  static getLastError(): string {
    return this.lastError;
  }

  private static captureError(context: string, error: unknown): void {
    this.lastError = toAdminMessage(error);
    console.error(context, error);
  }

  static async getSettings(): Promise<GlobalSetting[]> {
    try {
      this.lastError = '';
      const data = await callFunction({ mode: 'global_config_list' });
      if (!Array.isArray(data.settings)) throw new Error('Administrator settings response is incomplete.');
      const settings = data.settings.map(mapRow);
      for (const setting of settings) this.syncConfigService(setting.key, setting.value);
      return settings;
    } catch (err) {
      this.captureError('Failed to fetch global settings:', err);
      return [];
    }
  }

  static async getSetting(key: string): Promise<GlobalSetting | null> {
    try {
      this.lastError = '';
      const data = await callFunction({ mode: 'global_config_get', key });
      if (!('setting' in data)) throw new Error('Administrator setting response is incomplete.');
      return data.setting ? mapRow(data.setting) : null;
    } catch (err) {
      this.captureError(`Failed to fetch setting ${key}:`, err);
      return null;
    }
  }

  static async updateSetting(
    key: string,
    value: Record<string, any>,
    description?: string,
  ): Promise<GlobalSetting | null> {
    try {
      this.lastError = '';
      const data = await callFunction({ mode: 'global_config_upsert', key, value, description });
      const setting = mapRow(data.setting);
      this.syncConfigService(setting.key, setting.value);
      return setting;
    } catch (err) {
      this.captureError(`Failed to update setting ${key}:`, err);
      return null;
    }
  }

  private static syncConfigService(key: string, value: Record<string, any>): void {
    type Config = ReturnType<typeof configService.getConfig>;
    const mapping: Record<string, (val: Record<string, any>) => Partial<Config>> = {
      'wallet_paxi_address': (val) => ({ paxiDepositAddress: val.address || val.value }),
      'treasury_address': (val) => ({ treasuryAddress: val.address || val.value }),
      'spin_wheel_costs': (val) => ({
        spinWheelCostPoints: val.points ?? 100,
        spinWheelCostTokens: val.tokens ?? 1,
      }),
      'spin_wheel_enabled': (val) => ({ spinWheelEnabled: val.enabled !== false }),
      'spin_wheel_cost_points': (val) => ({ spinWheelCostPoints: val.cost ?? val.points ?? 100 }),
      'spin_wheel_cost_tokens': (val) => ({ spinWheelCostTokens: val.cost ?? val.tokens ?? 1 }),
      'mystery_box_costs': (val) => ({ mysteryBoxCostPoints: val.points ?? val.cost ?? 50 }),
      'mystery_box_cost_points': (val) => ({ mysteryBoxCostPoints: val.cost ?? val.points ?? 50 }),
      'mystery_box_enabled': (val) => ({ mysteryBoxEnabled: val.enabled !== false }),
      'lucky_draw_costs': (val) => ({ luckyDrawCostPoints: val.cost ?? val.points ?? 200 }),
      'lucky_draw_cost_points': (val) => ({ luckyDrawCostPoints: val.cost ?? val.points ?? 200 }),
      'lucky_draw_enabled': (val) => ({ luckyDrawEnabled: val.enabled !== false }),
      'jackpot_enabled': (val) => ({ jackpotEnabled: val.enabled !== false }),
      'jackpot_pool_percentage': (val) => ({ jackpotPoolPercentage: val.percentage ?? val.value ?? 5 }),
      'mining_base_rate': (val) => ({ miningBaseRate: val.rate ?? val.value ?? 10 }),
      'mining_enabled': (val) => ({ miningEnabled: val.enabled !== false }),
      'feature_referral_system': (val) => ({ featureReferralSystem: val.enabled === true }),
      'feature_vip_tiers': (val) => ({ featureVipTiers: val.enabled === true }),
      'feature_marketplace': (val) => ({ featureMarketplace: val.enabled === true }),
      'feature_achievements': (val) => ({ featureAchievements: val.enabled === true }),
      'feature_notifications': (val) => ({ featureNotifications: val.enabled === true }),
    };

    const mapper = mapping[key];
    if (mapper) {
      const updates = mapper(value);
      for (const [configKey, configValue] of Object.entries(updates)) {
        configService.set(configKey as keyof Config, configValue as any);
      }
    }
  }

  /**
   * Load all database settings into the config service at startup.
   * Uses a direct client read (global_config now has a real "readable
   * by authenticated users" policy for this) rather than the admin
   * edge function, since this runs for every regular mini-app user at
   * bootstrap. The historic BSC recipient row is explicitly excluded: it is
   * no longer a browser configuration source and cannot control verification.
   */
  static async syncAllToConfig(): Promise<void> {
    try {
      const { supabase } = await import('@lib/supabase/supabaseClient');
      const { data, error } = await supabase
        .from('global_config')
        .select('*')
        .neq('key', 'wallet_usdt_address');
      if (error) throw error;
      for (const row of data ?? []) {
        const value = row.value;
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          this.syncConfigService(row.key, value);
        }
      }
    } catch (err) {
      console.warn('Failed to sync global config at startup:', err);
    }
  }

  static async deleteSetting(key: string): Promise<boolean> {
    try {
      this.lastError = '';
      const data = await callFunction({ mode: 'global_config_delete', key });
      if (data.success !== true) throw new Error('Setting deletion was not confirmed.');
      return true;
    } catch (err) {
      this.captureError(`Failed to delete setting ${key}:`, err);
      return false;
    }
  }

  static async updateMultipleSettings(
    settings: Array<{ key: string; value: Record<string, any>; description?: string }>,
  ): Promise<GlobalSetting[]> {
    const results: GlobalSetting[] = [];
    for (const setting of settings) {
      const result = await this.updateSetting(setting.key, setting.value, setting.description);
      if (result) results.push(result);
    }
    return results;
  }
}
