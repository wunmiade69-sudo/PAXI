/**
 * Configuration Service
 * Centralized management of all environment variables and global settings.
 * This service ensures all configuration is externalized and can be updated
 * through the admin panel or environment variables.
 */

import { env } from "@config/env";

export interface AppConfig {
  // Supabase
  supabaseUrl: string;
  supabaseAnonKey: string;

  // API
  apiBaseUrl: string;

  // Telegram
  telegramBotUsername: string;

  // Ads
  monetagZoneId: string;

  // Wallet Addresses (BSC USDT recipient is intentionally server-managed and
  // returned only by the authenticated bsc-deposit-info endpoint.)
  paxiDepositAddress: string;
  treasuryAddress: string;

  // Game Configuration
  spinWheelEnabled: boolean;
  spinWheelCostPoints: number;
  spinWheelCostTokens: number;

  mysteryBoxEnabled: boolean;
  mysteryBoxCostPoints: number;

  luckyDrawEnabled: boolean;
  luckyDrawCostPoints: number;

  jackpotEnabled: boolean;
  jackpotPoolPercentage: number;

  // Mining Configuration
  miningEnabled: boolean;
  miningBaseRate: number;
  miningSessionDurationMinutes: number;
  miningCooldownMinutes: number;

  // App Environment
  appEnv: "development" | "staging" | "production";
  appVersion: string;
  maintenanceMode: boolean;

  // Feature Flags
  featureReferralSystem: boolean;
  featureVipTiers: boolean;
  featureMarketplace: boolean;
  featureAchievements: boolean;
  featureNotifications: boolean;
}

class ConfigService {
  private config: AppConfig | null = null;

  /**
   * Initialize configuration from environment variables
   */
  public initialize(): AppConfig {
    if (this.config) {
      return this.config;
    }

    this.config = {
      // Supabase
      supabaseUrl: env.VITE_SUPABASE_URL,
      supabaseAnonKey: env.VITE_SUPABASE_ANON_KEY,

      // API
      apiBaseUrl: env.VITE_API_BASE_URL,

      // Telegram
      // The public bot handle has a safe production fallback so an omitted
      // client build variable cannot leave referral links blank. A supplied
      // environment value still takes precedence and may include @.
      telegramBotUsername: this.getEnvVar(
        "VITE_TELEGRAM_BOT_USERNAME",
        "PaxiWeb3Bot"
      )
        .trim()
        .replace(/^@/, ""),

      monetagZoneId: this.getEnvVar("VITE_MONETAG_ZONE_ID", "11102556"),

      // Wallet Addresses
      paxiDepositAddress: this.getEnvVar("VITE_PAXI_DEPOSIT_ADDRESS"),
      treasuryAddress: this.getEnvVar("VITE_TREASURY_ADDRESS"),

      // Game Configuration
      spinWheelEnabled: this.getEnvVarBoolean("VITE_SPIN_WHEEL_ENABLED", true),
      spinWheelCostPoints: this.getEnvVarNumber(
        "VITE_SPIN_WHEEL_COST_POINTS",
        100
      ),
      spinWheelCostTokens: this.getEnvVarNumber(
        "VITE_SPIN_WHEEL_COST_TOKENS",
        1
      ),

      mysteryBoxEnabled: this.getEnvVarBoolean(
        "VITE_MYSTERY_BOX_ENABLED",
        true
      ),
      mysteryBoxCostPoints: this.getEnvVarNumber(
        "VITE_MYSTERY_BOX_COST_POINTS",
        50
      ),

      luckyDrawEnabled: this.getEnvVarBoolean("VITE_LUCKY_DRAW_ENABLED", true),
      luckyDrawCostPoints: this.getEnvVarNumber(
        "VITE_LUCKY_DRAW_COST_POINTS",
        200
      ),

      jackpotEnabled: this.getEnvVarBoolean("VITE_JACKPOT_ENABLED", true),
      jackpotPoolPercentage: this.getEnvVarNumber(
        "VITE_JACKPOT_POOL_PERCENTAGE",
        5
      ),

      // Mining Configuration
      miningEnabled: this.getEnvVarBoolean("VITE_MINING_ENABLED", true),
      miningBaseRate: this.getEnvVarNumber("VITE_MINING_BASE_RATE", 0.002),
      miningSessionDurationMinutes: this.getEnvVarNumber(
        "VITE_MINING_SESSION_DURATION_MINUTES",
        60
      ),
      miningCooldownMinutes: this.getEnvVarNumber(
        "VITE_MINING_COOLDOWN_MINUTES",
        5
      ),

      // App Environment
      appEnv: env.VITE_APP_ENV,
      appVersion: this.getEnvVar("VITE_APP_VERSION", "1.0.0"),
      maintenanceMode: this.getEnvVarBoolean("VITE_MAINTENANCE_MODE", false),

      // Security & Admin

      // Feature Flags
      featureReferralSystem: this.getEnvVarBoolean(
        "VITE_FEATURE_REFERRAL_SYSTEM",
        true
      ),
      featureVipTiers: this.getEnvVarBoolean("VITE_FEATURE_VIP_TIERS", true),
      featureMarketplace: this.getEnvVarBoolean(
        "VITE_FEATURE_MARKETPLACE",
        true
      ),
      featureAchievements: this.getEnvVarBoolean(
        "VITE_FEATURE_ACHIEVEMENTS",
        true
      ),
      featureNotifications: this.getEnvVarBoolean(
        "VITE_FEATURE_NOTIFICATIONS",
        true
      ),
    };

    return this.config;
  }

  /**
   * Get the current configuration
   */
  public getConfig(): AppConfig {
    if (!this.config) {
      return this.initialize();
    }
    return this.config;
  }

  /**
   * Get a specific configuration value
   */
  public get<K extends keyof AppConfig>(key: K): AppConfig[K] {
    const config = this.getConfig();
    return config[key];
  }

  /**
   * Update a configuration value (useful for admin panel updates)
   */
  public set<K extends keyof AppConfig>(key: K, value: AppConfig[K]): void {
    if (!this.config) {
      this.initialize();
    }
    if (this.config) {
      this.config[key] = value;
    }
  }

  /**
   * Helper to get environment variable as string
   */
  private getEnvVar(key: string, defaultValue = ""): string {
    return import.meta.env[key] || defaultValue;
  }

  /**
   * Helper to get environment variable as number
   */
  private getEnvVarNumber(key: string, defaultValue: number): number {
    const value = import.meta.env[key];
    if (value === undefined || value === "") return defaultValue;
    const parsed = Number(value);
    return isNaN(parsed) ? defaultValue : parsed;
  }

  /**
   * Helper to get environment variable as boolean
   */
  private getEnvVarBoolean(key: string, defaultValue: boolean): boolean {
    const value = import.meta.env[key];
    if (value === undefined || value === "") return defaultValue;
    return value === "true" || value === "1" || value === "yes";
  }
}

// Export singleton instance
export const configService = new ConfigService();

// Initialize on module load
configService.initialize();
