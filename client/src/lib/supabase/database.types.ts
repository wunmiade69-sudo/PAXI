export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  public: {
    Tables: {
      achievements: {
        Row: {
          category: string | null;
          code: string;
          created_at: string;
          description: string | null;
          id: string;
          is_active: boolean;
          name: string;
          requirement_type: string;
          requirement_value: number;
          reward_config_id: string | null;
          reward_pool_id: string | null;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          category?: string | null;
          code: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          name: string;
          requirement_type: string;
          requirement_value: number;
          reward_config_id?: string | null;
          reward_pool_id?: string | null;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          category?: string | null;
          code?: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          name?: string;
          requirement_type?: string;
          requirement_value?: number;
          reward_config_id?: string | null;
          reward_pool_id?: string | null;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "achievements_reward_config_id_fkey";
            columns: ["reward_config_id"];
            isOneToOne: false;
            referencedRelation: "reward_config";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "achievements_reward_pool_id_fkey";
            columns: ["reward_pool_id"];
            isOneToOne: false;
            referencedRelation: "reward_pools";
            referencedColumns: ["id"];
          },
        ];
      };
      ad_configs: {
        Row: {
          ad_provider_id: string;
          ad_type: string;
          cooldown_seconds: number;
          created_at: string;
          daily_limit: number;
          id: string;
          is_active: boolean;
          metadata: Json | null;
          reward_amount: number;
          reward_currency: string;
          updated_at: string;
        };
        Insert: {
          ad_provider_id: string;
          ad_type: string;
          cooldown_seconds?: number;
          created_at?: string;
          daily_limit?: number;
          id?: string;
          is_active?: boolean;
          metadata?: Json | null;
          reward_amount?: number;
          reward_currency?: string;
          updated_at?: string;
        };
        Update: {
          ad_provider_id?: string;
          ad_type?: string;
          cooldown_seconds?: number;
          created_at?: string;
          daily_limit?: number;
          id?: string;
          is_active?: boolean;
          metadata?: Json | null;
          reward_amount?: number;
          reward_currency?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ad_configs_ad_provider_id_fkey";
            columns: ["ad_provider_id"];
            isOneToOne: false;
            referencedRelation: "ad_providers";
            referencedColumns: ["id"];
          },
        ];
      };
      ad_providers: {
        Row: {
          config: Json;
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          updated_at: string;
        };
        Insert: {
          config?: Json;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          updated_at?: string;
        };
        Update: {
          config?: Json;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      admin_broadcasts: {
        Row: {
          admin_user_id: string | null;
          audience: string;
          body: string;
          created_at: string;
          id: string;
          metadata: Json | null;
          scheduled_at: string | null;
          sent_at: string | null;
          status: string;
          title: string;
        };
        Insert: {
          admin_user_id?: string | null;
          audience?: string;
          body: string;
          created_at?: string;
          id?: string;
          metadata?: Json | null;
          scheduled_at?: string | null;
          sent_at?: string | null;
          status?: string;
          title: string;
        };
        Update: {
          admin_user_id?: string | null;
          audience?: string;
          body?: string;
          created_at?: string;
          id?: string;
          metadata?: Json | null;
          scheduled_at?: string | null;
          sent_at?: string | null;
          status?: string;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "admin_broadcasts_admin_user_id_fkey";
            columns: ["admin_user_id"];
            isOneToOne: false;
            referencedRelation: "admin_users";
            referencedColumns: ["id"];
          },
        ];
      };
      admin_permissions: {
        Row: {
          action: string;
          created_at: string;
          id: string;
          is_allowed: boolean;
          role_id: string;
          section: string;
          updated_at: string;
        };
        Insert: {
          action: string;
          created_at?: string;
          id?: string;
          is_allowed?: boolean;
          role_id: string;
          section: string;
          updated_at?: string;
        };
        Update: {
          action?: string;
          created_at?: string;
          id?: string;
          is_allowed?: boolean;
          role_id?: string;
          section?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "admin_permissions_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "admin_roles";
            referencedColumns: ["id"];
          },
        ];
      };
      admin_roles: {
        Row: {
          created_at: string;
          description: string | null;
          id: string;
          name: string;
          permissions: Json;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          description?: string | null;
          id?: string;
          name: string;
          permissions?: Json;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          id?: string;
          name?: string;
          permissions?: Json;
          updated_at?: string;
        };
        Relationships: [];
      };
      admin_sessions: {
        Row: {
          admin_user_id: string;
          created_at: string;
          expires_at: string;
          id: string;
          ip_address: unknown;
          session_token: string;
          user_agent: string | null;
        };
        Insert: {
          admin_user_id: string;
          created_at?: string;
          expires_at: string;
          id?: string;
          ip_address?: unknown;
          session_token: string;
          user_agent?: string | null;
        };
        Update: {
          admin_user_id?: string;
          created_at?: string;
          expires_at?: string;
          id?: string;
          ip_address?: unknown;
          session_token?: string;
          user_agent?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "admin_sessions_admin_user_id_fkey";
            columns: ["admin_user_id"];
            isOneToOne: false;
            referencedRelation: "admin_users";
            referencedColumns: ["id"];
          },
        ];
      };
      admin_users: {
        Row: {
          admin_password_hash: string | null;
          created_at: string;
          created_by: string | null;
          email: string | null;
          id: string;
          is_active: boolean;
          last_login_at: string | null;
          password_reset_required: boolean;
          role_id: string;
          user_id: string;
        };
        Insert: {
          admin_password_hash?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          id?: string;
          is_active?: boolean;
          last_login_at?: string | null;
          password_reset_required?: boolean;
          role_id: string;
          user_id: string;
        };
        Update: {
          admin_password_hash?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          id?: string;
          is_active?: boolean;
          last_login_at?: string | null;
          password_reset_required?: boolean;
          role_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "admin_users_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "admin_users_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "admin_roles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "admin_users_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      airdrop_points_ledger: {
        Row: {
          created_at: string;
          id: string;
          points: number;
          season_id: string;
          source_id: string | null;
          source_type: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          points: number;
          season_id: string;
          source_id?: string | null;
          source_type: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          points?: number;
          season_id?: string;
          source_id?: string | null;
          source_type?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "airdrop_points_ledger_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "seasons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "airdrop_points_ledger_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      analytics_events: {
        Row: {
          created_at: string;
          event_name: string;
          id: string;
          platform: string | null;
          properties: Json;
          session_id: string | null;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          event_name: string;
          id?: string;
          platform?: string | null;
          properties?: Json;
          session_id?: string | null;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          event_name?: string;
          id?: string;
          platform?: string | null;
          properties?: Json;
          session_id?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "analytics_events_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_logs: {
        Row: {
          action: string;
          actor_id: string | null;
          actor_type: Database["public"]["Enums"]["audit_actor_type"];
          after_data: Json | null;
          before_data: Json | null;
          created_at: string;
          entity_id: string | null;
          entity_type: string;
          id: string;
          ip_address: unknown;
          user_agent: string | null;
        };
        Insert: {
          action: string;
          actor_id?: string | null;
          actor_type: Database["public"]["Enums"]["audit_actor_type"];
          after_data?: Json | null;
          before_data?: Json | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type: string;
          id?: string;
          ip_address?: unknown;
          user_agent?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          actor_type?: Database["public"]["Enums"]["audit_actor_type"];
          after_data?: Json | null;
          before_data?: Json | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type?: string;
          id?: string;
          ip_address?: unknown;
          user_agent?: string | null;
        };
        Relationships: [];
      };
      automatic_ad_cooldowns: {
        Row: {
          next_eligible_at: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          next_eligible_at: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          next_eligible_at?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "automatic_ad_cooldowns_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      boosters: {
        Row: {
          code: string;
          created_at: string;
          description: string | null;
          duration_minutes: number | null;
          effect_type: Database["public"]["Enums"]["booster_effect_type"];
          effect_value: number;
          id: string;
          image_url: string | null;
          is_active: boolean;
          is_featured: boolean;
          name: string;
          price_amount: number;
          price_currency: Database["public"]["Enums"]["currency_type"];
          promo_ends_at: string | null;
          promo_starts_at: string | null;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          description?: string | null;
          duration_minutes?: number | null;
          effect_type: Database["public"]["Enums"]["booster_effect_type"];
          effect_value?: number;
          id?: string;
          image_url?: string | null;
          is_active?: boolean;
          is_featured?: boolean;
          name: string;
          price_amount: number;
          price_currency?: Database["public"]["Enums"]["currency_type"];
          promo_ends_at?: string | null;
          promo_starts_at?: string | null;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          description?: string | null;
          duration_minutes?: number | null;
          effect_type?: Database["public"]["Enums"]["booster_effect_type"];
          effect_value?: number;
          id?: string;
          image_url?: string | null;
          is_active?: boolean;
          is_featured?: boolean;
          name?: string;
          price_amount?: number;
          price_currency?: Database["public"]["Enums"]["currency_type"];
          promo_ends_at?: string | null;
          promo_starts_at?: string | null;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      checkin_config: {
        Row: {
          created_at: string;
          day_number: number;
          id: string;
          is_active: boolean;
          reward_config_id: string;
          reward_pool_id: string | null;
          updated_at: string;
          xp_amount: number | null;
        };
        Insert: {
          created_at?: string;
          day_number: number;
          id?: string;
          is_active?: boolean;
          reward_config_id: string;
          reward_pool_id?: string | null;
          updated_at?: string;
          xp_amount?: number | null;
        };
        Update: {
          created_at?: string;
          day_number?: number;
          id?: string;
          is_active?: boolean;
          reward_config_id?: string;
          reward_pool_id?: string | null;
          updated_at?: string;
          xp_amount?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "checkin_config_reward_config_id_fkey";
            columns: ["reward_config_id"];
            isOneToOne: false;
            referencedRelation: "reward_config";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "checkin_config_reward_pool_id_fkey";
            columns: ["reward_pool_id"];
            isOneToOne: false;
            referencedRelation: "reward_pools";
            referencedColumns: ["id"];
          },
        ];
      };
      deposits: {
        Row: {
          amount: number;
          confirmations: number;
          confirmed_at: string | null;
          currency: Database["public"]["Enums"]["currency_type"];
          detected_at: string;
          from_address: string | null;
          id: string;
          network: string;
          status: Database["public"]["Enums"]["deposit_status"];
          to_address: string;
          tx_hash: string;
          user_id: string;
        };
        Insert: {
          amount: number;
          confirmations?: number;
          confirmed_at?: string | null;
          currency: Database["public"]["Enums"]["currency_type"];
          detected_at?: string;
          from_address?: string | null;
          id?: string;
          network?: string;
          status?: Database["public"]["Enums"]["deposit_status"];
          to_address: string;
          tx_hash: string;
          user_id: string;
        };
        Update: {
          amount?: number;
          confirmations?: number;
          confirmed_at?: string | null;
          currency?: Database["public"]["Enums"]["currency_type"];
          detected_at?: string;
          from_address?: string | null;
          id?: string;
          network?: string;
          status?: Database["public"]["Enums"]["deposit_status"];
          to_address?: string;
          tx_hash?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "deposits_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      economy_snapshots: {
        Row: {
          active_users: number;
          created_at: string;
          id: string;
          reward_pool_balances: Json;
          season_id: string;
          snapshot_date: string;
          total_ads_watched: number;
          total_paxi_tokens: number;
          total_points: number;
          total_referrals: number;
          total_spins: number;
          total_usdt_distributed: number;
          total_users: number;
          treasury_balances: Json;
        };
        Insert: {
          active_users?: number;
          created_at?: string;
          id?: string;
          reward_pool_balances?: Json;
          season_id: string;
          snapshot_date: string;
          total_ads_watched?: number;
          total_paxi_tokens?: number;
          total_points?: number;
          total_referrals?: number;
          total_spins?: number;
          total_usdt_distributed?: number;
          total_users?: number;
          treasury_balances?: Json;
        };
        Update: {
          active_users?: number;
          created_at?: string;
          id?: string;
          reward_pool_balances?: Json;
          season_id?: string;
          snapshot_date?: string;
          total_ads_watched?: number;
          total_paxi_tokens?: number;
          total_points?: number;
          total_referrals?: number;
          total_spins?: number;
          total_usdt_distributed?: number;
          total_users?: number;
          treasury_balances?: Json;
        };
        Relationships: [
          {
            foreignKeyName: "economy_snapshots_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "seasons";
            referencedColumns: ["id"];
          },
        ];
      };
      events: {
        Row: {
          created_at: string;
          created_by: string | null;
          description: string | null;
          effect_type: Database["public"]["Enums"]["booster_effect_type"];
          ends_at: string;
          id: string;
          is_active: boolean;
          multiplier_value: number;
          name: string;
          starts_at: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          effect_type: Database["public"]["Enums"]["booster_effect_type"];
          ends_at: string;
          id?: string;
          is_active?: boolean;
          multiplier_value?: number;
          name: string;
          starts_at: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          effect_type?: Database["public"]["Enums"]["booster_effect_type"];
          ends_at?: string;
          id?: string;
          is_active?: boolean;
          multiplier_value?: number;
          name?: string;
          starts_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "events_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "admin_users";
            referencedColumns: ["id"];
          },
        ];
      };
      feature_flags: {
        Row: {
          created_at: string;
          description: string | null;
          id: string;
          is_enabled: boolean;
          is_public: boolean;
          key: string;
          last_updated_by: string | null;
          metadata: Json;
          name: string;
          rollout_percentage: number;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_enabled?: boolean;
          is_public?: boolean;
          key: string;
          last_updated_by?: string | null;
          metadata?: Json;
          name: string;
          rollout_percentage?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_enabled?: boolean;
          is_public?: boolean;
          key?: string;
          last_updated_by?: string | null;
          metadata?: Json;
          name?: string;
          rollout_percentage?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "feature_flags_last_updated_by_fkey";
            columns: ["last_updated_by"];
            isOneToOne: false;
            referencedRelation: "admin_users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "feature_flags_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      global_config: {
        Row: {
          description: string | null;
          id: string;
          key: string;
          updated_at: string;
          updated_by: string | null;
          value: Json;
        };
        Insert: {
          description?: string | null;
          id?: string;
          key: string;
          updated_at?: string;
          updated_by?: string | null;
          value: Json;
        };
        Update: {
          description?: string | null;
          id?: string;
          key?: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: Json;
        };
        Relationships: [
          {
            foreignKeyName: "global_config_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      guild_contribution_events: {
        Row: {
          contribution_points: number;
          created_at: string;
          guild_id: string;
          guild_war_id: string;
          id: string;
          source_reference_id: string | null;
          source_type: string;
          user_id: string;
          wallet_transaction_id: string;
        };
        Insert: {
          contribution_points: number;
          created_at?: string;
          guild_id: string;
          guild_war_id: string;
          id?: string;
          source_reference_id?: string | null;
          source_type: string;
          user_id: string;
          wallet_transaction_id: string;
        };
        Update: {
          contribution_points?: number;
          created_at?: string;
          guild_id?: string;
          guild_war_id?: string;
          id?: string;
          source_reference_id?: string | null;
          source_type?: string;
          user_id?: string;
          wallet_transaction_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guild_contribution_events_guild_id_fkey";
            columns: ["guild_id"];
            isOneToOne: false;
            referencedRelation: "guilds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guild_contribution_events_guild_war_id_fkey";
            columns: ["guild_war_id"];
            isOneToOne: false;
            referencedRelation: "guild_wars";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guild_contribution_events_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guild_contribution_events_wallet_transaction_id_fkey";
            columns: ["wallet_transaction_id"];
            isOneToOne: true;
            referencedRelation: "wallet_transactions";
            referencedColumns: ["id"];
          },
        ];
      };
      guild_members: {
        Row: {
          contribution_points: number;
          guild_id: string;
          joined_at: string;
          role: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          contribution_points?: number;
          guild_id: string;
          joined_at?: string;
          role?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          contribution_points?: number;
          guild_id?: string;
          joined_at?: string;
          role?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guild_members_guild_id_fkey";
            columns: ["guild_id"];
            isOneToOne: false;
            referencedRelation: "guilds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guild_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      guild_messages: {
        Row: {
          body: string;
          created_at: string;
          guild_id: string;
          id: string;
          user_id: string;
        };
        Insert: {
          body: string;
          created_at?: string;
          guild_id: string;
          id?: string;
          user_id: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          guild_id?: string;
          id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guild_messages_guild_id_fkey";
            columns: ["guild_id"];
            isOneToOne: false;
            referencedRelation: "guilds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guild_messages_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      guild_war_payouts: {
        Row: {
          claimed: boolean;
          created_at: string;
          guild_id: string;
          guild_war_id: string;
          id: string;
          rank: number;
          reward_points: number;
          reward_tokens: number;
          user_id: string;
        };
        Insert: {
          claimed?: boolean;
          created_at?: string;
          guild_id: string;
          guild_war_id: string;
          id?: string;
          rank: number;
          reward_points?: number;
          reward_tokens?: number;
          user_id: string;
        };
        Update: {
          claimed?: boolean;
          created_at?: string;
          guild_id?: string;
          guild_war_id?: string;
          id?: string;
          rank?: number;
          reward_points?: number;
          reward_tokens?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guild_war_payouts_guild_id_fkey";
            columns: ["guild_id"];
            isOneToOne: false;
            referencedRelation: "guilds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guild_war_payouts_guild_war_id_fkey";
            columns: ["guild_war_id"];
            isOneToOne: false;
            referencedRelation: "guild_wars";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guild_war_payouts_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      guild_war_scores: {
        Row: {
          guild_id: string;
          guild_war_id: string;
          prize_tokens: number;
          rank: number | null;
          score_points: number;
          updated_at: string;
        };
        Insert: {
          guild_id: string;
          guild_war_id: string;
          prize_tokens?: number;
          rank?: number | null;
          score_points?: number;
          updated_at?: string;
        };
        Update: {
          guild_id?: string;
          guild_war_id?: string;
          prize_tokens?: number;
          rank?: number | null;
          score_points?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guild_war_scores_guild_id_fkey";
            columns: ["guild_id"];
            isOneToOne: false;
            referencedRelation: "guilds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guild_war_scores_guild_war_id_fkey";
            columns: ["guild_war_id"];
            isOneToOne: false;
            referencedRelation: "guild_wars";
            referencedColumns: ["id"];
          },
        ];
      };
      guild_wars: {
        Row: {
          created_at: string;
          id: string;
          prize_pool_tokens: number;
          season_id: string;
          settled_at: string | null;
          status: string;
          updated_at: string;
          week_end: string;
          week_start: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          prize_pool_tokens?: number;
          season_id: string;
          settled_at?: string | null;
          status?: string;
          updated_at?: string;
          week_end: string;
          week_start: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          prize_pool_tokens?: number;
          season_id?: string;
          settled_at?: string | null;
          status?: string;
          updated_at?: string;
          week_end?: string;
          week_start?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guild_wars_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "seasons";
            referencedColumns: ["id"];
          },
        ];
      };
      guilds: {
        Row: {
          created_at: string;
          description: string;
          id: string;
          leader_user_id: string;
          member_limit: number;
          name: string;
          season_id: string;
          status: string;
          tag: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          description?: string;
          id?: string;
          leader_user_id: string;
          member_limit?: number;
          name: string;
          season_id: string;
          status?: string;
          tag: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string;
          id?: string;
          leader_user_id?: string;
          member_limit?: number;
          name?: string;
          season_id?: string;
          status?: string;
          tag?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guilds_leader_user_id_fkey";
            columns: ["leader_user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guilds_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "seasons";
            referencedColumns: ["id"];
          },
        ];
      };
      idempotency_keys: {
        Row: {
          created_at: string;
          id: string;
          idempotency_key: string;
          result: Json | null;
          scope: string;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          id?: string;
          idempotency_key: string;
          result?: Json | null;
          scope: string;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          idempotency_key?: string;
          result?: Json | null;
          scope?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "idempotency_keys_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      inventory_transactions: {
        Row: {
          chain_seq: number;
          created_at: string;
          created_by: string | null;
          current_hash: string;
          description: string | null;
          direction: Database["public"]["Enums"]["ledger_direction"];
          id: string;
          item_id: string;
          previous_hash: string | null;
          quantity: number;
          reference_id: string | null;
          reference_type: string;
          user_id: string;
        };
        Insert: {
          chain_seq?: never;
          created_at?: string;
          created_by?: string | null;
          current_hash: string;
          description?: string | null;
          direction: Database["public"]["Enums"]["ledger_direction"];
          id?: string;
          item_id: string;
          previous_hash?: string | null;
          quantity: number;
          reference_id?: string | null;
          reference_type: string;
          user_id: string;
        };
        Update: {
          chain_seq?: never;
          created_at?: string;
          created_by?: string | null;
          current_hash?: string;
          description?: string | null;
          direction?: Database["public"]["Enums"]["ledger_direction"];
          id?: string;
          item_id?: string;
          previous_hash?: string | null;
          quantity?: number;
          reference_id?: string | null;
          reference_type?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_transactions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_transactions_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "item_supply_status";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "inventory_transactions_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_transactions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      items: {
        Row: {
          category: Database["public"]["Enums"]["item_category"];
          code: string;
          created_at: string;
          description: string | null;
          id: string;
          is_active: boolean;
          is_tradeable: boolean;
          max_supply: number | null;
          metadata: Json;
          name: string;
          rarity: string | null;
          season_id: string | null;
          updated_at: string;
        };
        Insert: {
          category: Database["public"]["Enums"]["item_category"];
          code: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          is_tradeable?: boolean;
          max_supply?: number | null;
          metadata?: Json;
          name: string;
          rarity?: string | null;
          season_id?: string | null;
          updated_at?: string;
        };
        Update: {
          category?: Database["public"]["Enums"]["item_category"];
          code?: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          is_tradeable?: boolean;
          max_supply?: number | null;
          metadata?: Json;
          name?: string;
          rarity?: string | null;
          season_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "items_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "seasons";
            referencedColumns: ["id"];
          },
        ];
      };
      jackpot_contributions: {
        Row: {
          amount: number;
          created_at: string;
          id: string;
          pool_id: string;
          source_reference_id: string | null;
          source_type: string;
          user_id: string | null;
        };
        Insert: {
          amount: number;
          created_at?: string;
          id?: string;
          pool_id: string;
          source_reference_id?: string | null;
          source_type: string;
          user_id?: string | null;
        };
        Update: {
          amount?: number;
          created_at?: string;
          id?: string;
          pool_id?: string;
          source_reference_id?: string | null;
          source_type?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "jackpot_contributions_pool_id_fkey";
            columns: ["pool_id"];
            isOneToOne: false;
            referencedRelation: "jackpot_pools";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jackpot_contributions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      jackpot_pools: {
        Row: {
          created_at: string;
          currency: Database["public"]["Enums"]["currency_type"];
          current_amount: number;
          id: string;
          name: string;
          season_id: string | null;
          seed_amount: number;
          status: Database["public"]["Enums"]["jackpot_pool_status"];
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          currency: Database["public"]["Enums"]["currency_type"];
          current_amount?: number;
          id?: string;
          name: string;
          season_id?: string | null;
          seed_amount?: number;
          status?: Database["public"]["Enums"]["jackpot_pool_status"];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          currency?: Database["public"]["Enums"]["currency_type"];
          current_amount?: number;
          id?: string;
          name?: string;
          season_id?: string | null;
          seed_amount?: number;
          status?: Database["public"]["Enums"]["jackpot_pool_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "jackpot_pools_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "seasons";
            referencedColumns: ["id"];
          },
        ];
      };
      jackpot_winners: {
        Row: {
          amount_won: number;
          draw_reference: string | null;
          id: string;
          pool_id: string;
          user_id: string;
          won_at: string;
        };
        Insert: {
          amount_won: number;
          draw_reference?: string | null;
          id?: string;
          pool_id: string;
          user_id: string;
          won_at?: string;
        };
        Update: {
          amount_won?: number;
          draw_reference?: string | null;
          id?: string;
          pool_id?: string;
          user_id?: string;
          won_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "jackpot_winners_pool_id_fkey";
            columns: ["pool_id"];
            isOneToOne: false;
            referencedRelation: "jackpot_pools";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jackpot_winners_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      levels_config: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          level_number: number;
          reward_config_id: string | null;
          reward_pool_id: string | null;
          title: string | null;
          updated_at: string;
          xp_required: number;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          level_number: number;
          reward_config_id?: string | null;
          reward_pool_id?: string | null;
          title?: string | null;
          updated_at?: string;
          xp_required: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          level_number?: number;
          reward_config_id?: string | null;
          reward_pool_id?: string | null;
          title?: string | null;
          updated_at?: string;
          xp_required?: number;
        };
        Relationships: [
          {
            foreignKeyName: "levels_config_reward_config_id_fkey";
            columns: ["reward_config_id"];
            isOneToOne: false;
            referencedRelation: "reward_config";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "levels_config_reward_pool_id_fkey";
            columns: ["reward_pool_id"];
            isOneToOne: false;
            referencedRelation: "reward_pools";
            referencedColumns: ["id"];
          },
        ];
      };
      lucky_draw_entries: {
        Row: {
          created_at: string;
          currency: Database["public"]["Enums"]["currency_type"];
          entry_count: number;
          event_id: string;
          id: string;
          total_paid: number;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          currency: Database["public"]["Enums"]["currency_type"];
          entry_count?: number;
          event_id: string;
          id?: string;
          total_paid?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          currency?: Database["public"]["Enums"]["currency_type"];
          entry_count?: number;
          event_id?: string;
          id?: string;
          total_paid?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lucky_draw_entries_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "lucky_draw_events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lucky_draw_entries_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      lucky_draw_events: {
        Row: {
          created_at: string;
          ends_at: string;
          entry_cost_amount: number;
          entry_currency: Database["public"]["Enums"]["currency_type"];
          id: string;
          max_entries_per_user: number | null;
          name: string;
          season_id: string | null;
          starts_at: string;
          status: Database["public"]["Enums"]["draw_event_status"];
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          ends_at: string;
          entry_cost_amount: number;
          entry_currency: Database["public"]["Enums"]["currency_type"];
          id?: string;
          max_entries_per_user?: number | null;
          name: string;
          season_id?: string | null;
          starts_at: string;
          status?: Database["public"]["Enums"]["draw_event_status"];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          ends_at?: string;
          entry_cost_amount?: number;
          entry_currency?: Database["public"]["Enums"]["currency_type"];
          id?: string;
          max_entries_per_user?: number | null;
          name?: string;
          season_id?: string | null;
          starts_at?: string;
          status?: Database["public"]["Enums"]["draw_event_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lucky_draw_events_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "seasons";
            referencedColumns: ["id"];
          },
        ];
      };
      lucky_draw_prizes: {
        Row: {
          event_id: string;
          id: string;
          is_active: boolean;
          quantity_available: number;
          rank: number;
          reward_config_id: string;
        };
        Insert: {
          event_id: string;
          id?: string;
          is_active?: boolean;
          quantity_available: number;
          rank: number;
          reward_config_id: string;
        };
        Update: {
          event_id?: string;
          id?: string;
          is_active?: boolean;
          quantity_available?: number;
          rank?: number;
          reward_config_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lucky_draw_prizes_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "lucky_draw_events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lucky_draw_prizes_reward_config_id_fkey";
            columns: ["reward_config_id"];
            isOneToOne: false;
            referencedRelation: "reward_config";
            referencedColumns: ["id"];
          },
        ];
      };
      lucky_draw_ticket_bundles: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          price_amount: number;
          price_currency: Database["public"]["Enums"]["currency_type"];
          quantity: number;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          price_amount: number;
          price_currency?: Database["public"]["Enums"]["currency_type"];
          quantity: number;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          price_amount?: number;
          price_currency?: Database["public"]["Enums"]["currency_type"];
          quantity?: number;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      lucky_draw_ticket_credits: {
        Row: {
          created_at: string;
          id: string;
          quantity: number;
          source_id: string | null;
          source_type: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          quantity: number;
          source_id?: string | null;
          source_type: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          quantity?: number;
          source_id?: string | null;
          source_type?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lucky_draw_ticket_credits_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      lucky_draw_winners: {
        Row: {
          drawn_at: string;
          entry_id: string | null;
          event_id: string;
          id: string;
          prize_id: string;
          user_id: string;
        };
        Insert: {
          drawn_at?: string;
          entry_id?: string | null;
          event_id: string;
          id?: string;
          prize_id: string;
          user_id: string;
        };
        Update: {
          drawn_at?: string;
          entry_id?: string | null;
          event_id?: string;
          id?: string;
          prize_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lucky_draw_winners_entry_id_fkey";
            columns: ["entry_id"];
            isOneToOne: false;
            referencedRelation: "lucky_draw_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lucky_draw_winners_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "lucky_draw_events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lucky_draw_winners_prize_id_fkey";
            columns: ["prize_id"];
            isOneToOne: false;
            referencedRelation: "lucky_draw_prizes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lucky_draw_winners_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      manual_review_queue: {
        Row: {
          assigned_to: string | null;
          created_at: string;
          id: string;
          notes: string | null;
          reason: string;
          status: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          assigned_to?: string | null;
          created_at?: string;
          id?: string;
          notes?: string | null;
          reason: string;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          assigned_to?: string | null;
          created_at?: string;
          id?: string;
          notes?: string | null;
          reason?: string;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "manual_review_queue_assigned_to_fkey";
            columns: ["assigned_to"];
            isOneToOne: false;
            referencedRelation: "admin_users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "manual_review_queue_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      marketplace_items: {
        Row: {
          available_from: string | null;
          available_until: string | null;
          created_at: string;
          id: string;
          is_active: boolean;
          item_id: string;
          price_amount: number;
          price_currency: Database["public"]["Enums"]["currency_type"];
          purchase_limit_per_user: number | null;
          season_id: string | null;
          stock_quantity: number | null;
          updated_at: string;
        };
        Insert: {
          available_from?: string | null;
          available_until?: string | null;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          item_id: string;
          price_amount: number;
          price_currency: Database["public"]["Enums"]["currency_type"];
          purchase_limit_per_user?: number | null;
          season_id?: string | null;
          stock_quantity?: number | null;
          updated_at?: string;
        };
        Update: {
          available_from?: string | null;
          available_until?: string | null;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          item_id?: string;
          price_amount?: number;
          price_currency?: Database["public"]["Enums"]["currency_type"];
          purchase_limit_per_user?: number | null;
          season_id?: string | null;
          stock_quantity?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "marketplace_items_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: true;
            referencedRelation: "item_supply_status";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "marketplace_items_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: true;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "marketplace_items_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "seasons";
            referencedColumns: ["id"];
          },
        ];
      };
      marketplace_purchases: {
        Row: {
          currency: Database["public"]["Enums"]["currency_type"];
          id: string;
          marketplace_item_id: string;
          purchased_at: string;
          quantity: number;
          total_price: number;
          unit_price: number;
          user_id: string;
        };
        Insert: {
          currency: Database["public"]["Enums"]["currency_type"];
          id?: string;
          marketplace_item_id: string;
          purchased_at?: string;
          quantity: number;
          total_price: number;
          unit_price: number;
          user_id: string;
        };
        Update: {
          currency?: Database["public"]["Enums"]["currency_type"];
          id?: string;
          marketplace_item_id?: string;
          purchased_at?: string;
          quantity?: number;
          total_price?: number;
          unit_price?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "marketplace_purchases_marketplace_item_id_fkey";
            columns: ["marketplace_item_id"];
            isOneToOne: false;
            referencedRelation: "marketplace_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "marketplace_purchases_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      mining_config: {
        Row: {
          base_rate_per_hour: number;
          cooldown_minutes: number;
          created_at: string;
          id: string;
          is_active: boolean;
          max_daily_sessions: number | null;
          reward_config_id: string | null;
          reward_currency: Database["public"]["Enums"]["currency_type"];
          reward_pool_id: string | null;
          session_duration_minutes: number;
          tier_code: string;
          updated_at: string;
          vip_tier_id: string | null;
          xp_amount: number | null;
        };
        Insert: {
          base_rate_per_hour: number;
          cooldown_minutes?: number;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          max_daily_sessions?: number | null;
          reward_config_id?: string | null;
          reward_currency: Database["public"]["Enums"]["currency_type"];
          reward_pool_id?: string | null;
          session_duration_minutes: number;
          tier_code: string;
          updated_at?: string;
          vip_tier_id?: string | null;
          xp_amount?: number | null;
        };
        Update: {
          base_rate_per_hour?: number;
          cooldown_minutes?: number;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          max_daily_sessions?: number | null;
          reward_config_id?: string | null;
          reward_currency?: Database["public"]["Enums"]["currency_type"];
          reward_pool_id?: string | null;
          session_duration_minutes?: number;
          tier_code?: string;
          updated_at?: string;
          vip_tier_id?: string | null;
          xp_amount?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "mining_config_reward_config_id_fkey";
            columns: ["reward_config_id"];
            isOneToOne: false;
            referencedRelation: "reward_config";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mining_config_reward_pool_id_fkey";
            columns: ["reward_pool_id"];
            isOneToOne: false;
            referencedRelation: "reward_pools";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mining_config_vip_tier_id_fkey";
            columns: ["vip_tier_id"];
            isOneToOne: false;
            referencedRelation: "vip_tiers";
            referencedColumns: ["id"];
          },
        ];
      };
      mining_sessions: {
        Row: {
          claimed_at: string | null;
          created_at: string;
          currency_snapshot: Database["public"]["Enums"]["currency_type"];
          ends_at: string;
          id: string;
          mining_config_id: string;
          rate_snapshot: number;
          started_at: string;
          status: Database["public"]["Enums"]["mining_session_status"];
          tier_code_snapshot: string;
          tokens_earned: number | null;
          user_id: string;
        };
        Insert: {
          claimed_at?: string | null;
          created_at?: string;
          currency_snapshot: Database["public"]["Enums"]["currency_type"];
          ends_at: string;
          id?: string;
          mining_config_id: string;
          rate_snapshot: number;
          started_at?: string;
          status?: Database["public"]["Enums"]["mining_session_status"];
          tier_code_snapshot: string;
          tokens_earned?: number | null;
          user_id: string;
        };
        Update: {
          claimed_at?: string | null;
          created_at?: string;
          currency_snapshot?: Database["public"]["Enums"]["currency_type"];
          ends_at?: string;
          id?: string;
          mining_config_id?: string;
          rate_snapshot?: number;
          started_at?: string;
          status?: Database["public"]["Enums"]["mining_session_status"];
          tier_code_snapshot?: string;
          tokens_earned?: number | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mining_sessions_mining_config_id_fkey";
            columns: ["mining_config_id"];
            isOneToOne: false;
            referencedRelation: "mining_config";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mining_sessions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      monetag_reward_sessions: {
        Row: {
          completed_at: string | null;
          created_at: string;
          expires_at: string;
          id: string;
          provider_event: Json | null;
          request_var: string;
          reward_amount: number;
          reward_currency: string;
          reward_event_id: string | null;
          status: string;
          tracking_id: string;
          updated_at: string;
          user_id: string;
          zone_id: string;
        };
        Insert: {
          completed_at?: string | null;
          created_at?: string;
          expires_at: string;
          id?: string;
          provider_event?: Json | null;
          request_var: string;
          reward_amount: number;
          reward_currency: string;
          reward_event_id?: string | null;
          status?: string;
          tracking_id: string;
          updated_at?: string;
          user_id: string;
          zone_id: string;
        };
        Update: {
          completed_at?: string | null;
          created_at?: string;
          expires_at?: string;
          id?: string;
          provider_event?: Json | null;
          request_var?: string;
          reward_amount?: number;
          reward_currency?: string;
          reward_event_id?: string | null;
          status?: string;
          tracking_id?: string;
          updated_at?: string;
          user_id?: string;
          zone_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "monetag_reward_sessions_reward_event_id_fkey";
            columns: ["reward_event_id"];
            isOneToOne: false;
            referencedRelation: "user_ad_events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "monetag_reward_sessions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      mystery_box_config: {
        Row: {
          box_item_id: string;
          created_at: string;
          description: string | null;
          id: string;
          is_active: boolean;
          key_item_id: string | null;
          name: string;
          ticket_drop_chance: number;
          ticket_drop_quantity: number;
          updated_at: string;
        };
        Insert: {
          box_item_id: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          key_item_id?: string | null;
          name: string;
          ticket_drop_chance?: number;
          ticket_drop_quantity?: number;
          updated_at?: string;
        };
        Update: {
          box_item_id?: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          key_item_id?: string | null;
          name?: string;
          ticket_drop_chance?: number;
          ticket_drop_quantity?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mystery_box_config_box_item_id_fkey";
            columns: ["box_item_id"];
            isOneToOne: true;
            referencedRelation: "item_supply_status";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "mystery_box_config_box_item_id_fkey";
            columns: ["box_item_id"];
            isOneToOne: true;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mystery_box_config_key_item_id_fkey";
            columns: ["key_item_id"];
            isOneToOne: false;
            referencedRelation: "item_supply_status";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "mystery_box_config_key_item_id_fkey";
            columns: ["key_item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
        ];
      };
      mystery_box_openings: {
        Row: {
          box_item_id: string;
          id: string;
          key_item_id: string | null;
          mystery_box_reward_id: string;
          opened_at: string;
          user_id: string;
        };
        Insert: {
          box_item_id: string;
          id?: string;
          key_item_id?: string | null;
          mystery_box_reward_id: string;
          opened_at?: string;
          user_id: string;
        };
        Update: {
          box_item_id?: string;
          id?: string;
          key_item_id?: string | null;
          mystery_box_reward_id?: string;
          opened_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mystery_box_openings_box_item_id_fkey";
            columns: ["box_item_id"];
            isOneToOne: false;
            referencedRelation: "item_supply_status";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "mystery_box_openings_box_item_id_fkey";
            columns: ["box_item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mystery_box_openings_key_item_id_fkey";
            columns: ["key_item_id"];
            isOneToOne: false;
            referencedRelation: "item_supply_status";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "mystery_box_openings_key_item_id_fkey";
            columns: ["key_item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mystery_box_openings_mystery_box_reward_id_fkey";
            columns: ["mystery_box_reward_id"];
            isOneToOne: false;
            referencedRelation: "mystery_box_rewards";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mystery_box_openings_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      mystery_box_rewards: {
        Row: {
          box_item_id: string;
          created_at: string;
          id: string;
          is_active: boolean;
          mystery_box_config_id: string;
          probability_weight: number;
          reward_config_id: string;
          updated_at: string;
        };
        Insert: {
          box_item_id: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          mystery_box_config_id: string;
          probability_weight: number;
          reward_config_id: string;
          updated_at?: string;
        };
        Update: {
          box_item_id?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          mystery_box_config_id?: string;
          probability_weight?: number;
          reward_config_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mystery_box_rewards_box_item_id_fkey";
            columns: ["box_item_id"];
            isOneToOne: false;
            referencedRelation: "item_supply_status";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "mystery_box_rewards_box_item_id_fkey";
            columns: ["box_item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mystery_box_rewards_mystery_box_config_id_fkey";
            columns: ["mystery_box_config_id"];
            isOneToOne: false;
            referencedRelation: "mystery_box_config";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mystery_box_rewards_reward_config_id_fkey";
            columns: ["reward_config_id"];
            isOneToOne: false;
            referencedRelation: "reward_config";
            referencedColumns: ["id"];
          },
        ];
      };
      notification_templates: {
        Row: {
          body_template: string;
          code: string;
          created_at: string;
          id: string;
          is_active: boolean;
          title_template: string;
          type: Database["public"]["Enums"]["notification_type"];
          updated_at: string;
        };
        Insert: {
          body_template: string;
          code: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          title_template: string;
          type: Database["public"]["Enums"]["notification_type"];
          updated_at?: string;
        };
        Update: {
          body_template?: string;
          code?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          title_template?: string;
          type?: Database["public"]["Enums"]["notification_type"];
          updated_at?: string;
        };
        Relationships: [];
      };
      notification_types: {
        Row: {
          created_at: string;
          default_enabled: boolean;
          description: string | null;
          id: string;
          name: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          default_enabled?: boolean;
          description?: string | null;
          id?: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          default_enabled?: boolean;
          description?: string | null;
          id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          body: string;
          created_at: string;
          id: string;
          is_read: boolean;
          metadata: Json;
          read_at: string | null;
          template_id: string | null;
          title: string;
          type: Database["public"]["Enums"]["notification_type"];
          user_id: string;
        };
        Insert: {
          body: string;
          created_at?: string;
          id?: string;
          is_read?: boolean;
          metadata?: Json;
          read_at?: string | null;
          template_id?: string | null;
          title: string;
          type: Database["public"]["Enums"]["notification_type"];
          user_id: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          id?: string;
          is_read?: boolean;
          metadata?: Json;
          read_at?: string | null;
          template_id?: string | null;
          title?: string;
          type?: Database["public"]["Enums"]["notification_type"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_template_id_fkey";
            columns: ["template_id"];
            isOneToOne: false;
            referencedRelation: "notification_templates";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      points_conversion_config: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          is_unlocked: boolean;
          min_points_per_conversion: number;
          rate_points_per_paxi: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          is_unlocked?: boolean;
          min_points_per_conversion?: number;
          rate_points_per_paxi: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          is_unlocked?: boolean;
          min_points_per_conversion?: number;
          rate_points_per_paxi?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      referee_onboarding_progress: {
        Row: {
          completed_at: string;
          id: string;
          referee_id: string;
          task_id: string;
        };
        Insert: {
          completed_at?: string;
          id?: string;
          referee_id: string;
          task_id: string;
        };
        Update: {
          completed_at?: string;
          id?: string;
          referee_id?: string;
          task_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "referee_onboarding_progress_referee_id_fkey";
            columns: ["referee_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "referee_onboarding_progress_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "referral_onboarding_tasks_config";
            referencedColumns: ["id"];
          },
        ];
      };
      referral_codes: {
        Row: {
          code: string;
          created_at: string;
          id: string;
          user_id: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          id?: string;
          user_id: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "referral_codes_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      referral_commission_config: {
        Row: {
          commission_percentage: number;
          created_at: string;
          event_type: string;
          id: string;
          is_active: boolean;
          updated_at: string;
        };
        Insert: {
          commission_percentage: number;
          created_at?: string;
          event_type: string;
          id?: string;
          is_active?: boolean;
          updated_at?: string;
        };
        Update: {
          commission_percentage?: number;
          created_at?: string;
          event_type?: string;
          id?: string;
          is_active?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      referral_milestone_claims: {
        Row: {
          claimed_at: string;
          id: string;
          milestone_count: number;
          referrer_id: string;
        };
        Insert: {
          claimed_at?: string;
          id?: string;
          milestone_count: number;
          referrer_id: string;
        };
        Update: {
          claimed_at?: string;
          id?: string;
          milestone_count?: number;
          referrer_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "referral_milestone_claims_referrer_id_fkey";
            columns: ["referrer_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      referral_milestone_config: {
        Row: {
          bonus_reward_config_id: string | null;
          created_at: string;
          id: string;
          is_active: boolean;
          milestone_count: number;
          reward_config_id: string | null;
          updated_at: string;
          vip_trial_days: number | null;
          vip_trial_tier_id: string | null;
        };
        Insert: {
          bonus_reward_config_id?: string | null;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          milestone_count: number;
          reward_config_id?: string | null;
          updated_at?: string;
          vip_trial_days?: number | null;
          vip_trial_tier_id?: string | null;
        };
        Update: {
          bonus_reward_config_id?: string | null;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          milestone_count?: number;
          reward_config_id?: string | null;
          updated_at?: string;
          vip_trial_days?: number | null;
          vip_trial_tier_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "referral_milestone_config_bonus_reward_config_id_fkey";
            columns: ["bonus_reward_config_id"];
            isOneToOne: false;
            referencedRelation: "reward_config";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "referral_milestone_config_reward_config_id_fkey";
            columns: ["reward_config_id"];
            isOneToOne: false;
            referencedRelation: "reward_config";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "referral_milestone_config_vip_trial_tier_id_fkey";
            columns: ["vip_trial_tier_id"];
            isOneToOne: false;
            referencedRelation: "vip_tiers";
            referencedColumns: ["id"];
          },
        ];
      };
      referral_onboarding_tasks_config: {
        Row: {
          created_at: string;
          description: string | null;
          id: string;
          is_active: boolean;
          task_code: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          task_code: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          task_code?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      referral_relationships: {
        Row: {
          created_at: string;
          id: string;
          is_validated: boolean;
          referee_id: string;
          referral_code_id: string | null;
          referrer_id: string;
          validated_at: string | null;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_validated?: boolean;
          referee_id: string;
          referral_code_id?: string | null;
          referrer_id: string;
          validated_at?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_validated?: boolean;
          referee_id?: string;
          referral_code_id?: string | null;
          referrer_id?: string;
          validated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "referral_relationships_referee_id_fkey";
            columns: ["referee_id"];
            isOneToOne: true;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "referral_relationships_referral_code_id_fkey";
            columns: ["referral_code_id"];
            isOneToOne: false;
            referencedRelation: "referral_codes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "referral_relationships_referrer_id_fkey";
            columns: ["referrer_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      referral_reward_logs: {
        Row: {
          amount: number | null;
          created_at: string;
          currency: Database["public"]["Enums"]["currency_type"] | null;
          id: string;
          referee_id: string | null;
          referrer_id: string;
          reward_config_id: string | null;
          source_reference_id: string | null;
          source_type: string;
        };
        Insert: {
          amount?: number | null;
          created_at?: string;
          currency?: Database["public"]["Enums"]["currency_type"] | null;
          id?: string;
          referee_id?: string | null;
          referrer_id: string;
          reward_config_id?: string | null;
          source_reference_id?: string | null;
          source_type: string;
        };
        Update: {
          amount?: number | null;
          created_at?: string;
          currency?: Database["public"]["Enums"]["currency_type"] | null;
          id?: string;
          referee_id?: string | null;
          referrer_id?: string;
          reward_config_id?: string | null;
          source_reference_id?: string | null;
          source_type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "referral_reward_logs_referee_id_fkey";
            columns: ["referee_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "referral_reward_logs_referrer_id_fkey";
            columns: ["referrer_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "referral_reward_logs_reward_config_id_fkey";
            columns: ["reward_config_id"];
            isOneToOne: false;
            referencedRelation: "reward_config";
            referencedColumns: ["id"];
          },
        ];
      };
      reward_claims: {
        Row: {
          chain_seq: number;
          created_at: string;
          current_hash: string;
          id: string;
          idempotency_key: string;
          previous_hash: string | null;
          reference_id: string | null;
          reference_type: string;
          reward_config_id: string;
          reward_pool_id: string | null;
          user_id: string;
        };
        Insert: {
          chain_seq?: never;
          created_at?: string;
          current_hash: string;
          id?: string;
          idempotency_key: string;
          previous_hash?: string | null;
          reference_id?: string | null;
          reference_type: string;
          reward_config_id: string;
          reward_pool_id?: string | null;
          user_id: string;
        };
        Update: {
          chain_seq?: never;
          created_at?: string;
          current_hash?: string;
          id?: string;
          idempotency_key?: string;
          previous_hash?: string | null;
          reference_id?: string | null;
          reference_type?: string;
          reward_config_id?: string;
          reward_pool_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reward_claims_reward_config_id_fkey";
            columns: ["reward_config_id"];
            isOneToOne: false;
            referencedRelation: "reward_config";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reward_claims_reward_pool_id_fkey";
            columns: ["reward_pool_id"];
            isOneToOne: false;
            referencedRelation: "reward_pools";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reward_claims_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      reward_config: {
        Row: {
          amount: number | null;
          code: string | null;
          created_at: string;
          currency_type: Database["public"]["Enums"]["currency_type"] | null;
          description: string | null;
          id: string;
          is_active: boolean;
          item_id: string | null;
          item_quantity: number | null;
          label: string;
          type: Database["public"]["Enums"]["reward_type"];
          updated_at: string;
          xp_amount: number | null;
        };
        Insert: {
          amount?: number | null;
          code?: string | null;
          created_at?: string;
          currency_type?: Database["public"]["Enums"]["currency_type"] | null;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          item_id?: string | null;
          item_quantity?: number | null;
          label: string;
          type: Database["public"]["Enums"]["reward_type"];
          updated_at?: string;
          xp_amount?: number | null;
        };
        Update: {
          amount?: number | null;
          code?: string | null;
          created_at?: string;
          currency_type?: Database["public"]["Enums"]["currency_type"] | null;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          item_id?: string | null;
          item_quantity?: number | null;
          label?: string;
          type?: Database["public"]["Enums"]["reward_type"];
          updated_at?: string;
          xp_amount?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "reward_config_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "item_supply_status";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "reward_config_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
        ];
      };
      reward_pool_transactions: {
        Row: {
          amount: number;
          chain_seq: number;
          created_at: string;
          created_by: string | null;
          current_hash: string;
          direction: Database["public"]["Enums"]["ledger_direction"];
          id: string;
          pool_id: string;
          previous_hash: string | null;
          reference_id: string | null;
          reference_type: string;
        };
        Insert: {
          amount: number;
          chain_seq?: never;
          created_at?: string;
          created_by?: string | null;
          current_hash: string;
          direction: Database["public"]["Enums"]["ledger_direction"];
          id?: string;
          pool_id: string;
          previous_hash?: string | null;
          reference_id?: string | null;
          reference_type: string;
        };
        Update: {
          amount?: number;
          chain_seq?: never;
          created_at?: string;
          created_by?: string | null;
          current_hash?: string;
          direction?: Database["public"]["Enums"]["ledger_direction"];
          id?: string;
          pool_id?: string;
          previous_hash?: string | null;
          reference_id?: string | null;
          reference_type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reward_pool_transactions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reward_pool_transactions_pool_id_fkey";
            columns: ["pool_id"];
            isOneToOne: false;
            referencedRelation: "reward_pools";
            referencedColumns: ["id"];
          },
        ];
      };
      reward_pools: {
        Row: {
          category: string;
          created_at: string;
          currency: Database["public"]["Enums"]["currency_type"];
          id: string;
          is_active: boolean;
          name: string;
          season_id: string | null;
          total_allocated: number;
          total_distributed: number;
          updated_at: string;
        };
        Insert: {
          category: string;
          created_at?: string;
          currency: Database["public"]["Enums"]["currency_type"];
          id?: string;
          is_active?: boolean;
          name: string;
          season_id?: string | null;
          total_allocated?: number;
          total_distributed?: number;
          updated_at?: string;
        };
        Update: {
          category?: string;
          created_at?: string;
          currency?: Database["public"]["Enums"]["currency_type"];
          id?: string;
          is_active?: boolean;
          name?: string;
          season_id?: string | null;
          total_allocated?: number;
          total_distributed?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reward_pools_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "seasons";
            referencedColumns: ["id"];
          },
        ];
      };
      risk_config: {
        Row: {
          description: string | null;
          id: string;
          is_active: boolean;
          key: string;
          updated_at: string;
          updated_by: string | null;
          value: Json;
        };
        Insert: {
          description?: string | null;
          id?: string;
          is_active?: boolean;
          key: string;
          updated_at?: string;
          updated_by?: string | null;
          value: Json;
        };
        Update: {
          description?: string | null;
          id?: string;
          is_active?: boolean;
          key?: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: Json;
        };
        Relationships: [
          {
            foreignKeyName: "risk_config_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      risk_level_thresholds: {
        Row: {
          id: string;
          is_active: boolean;
          max_score: number;
          min_score: number;
          risk_level: Database["public"]["Enums"]["risk_level"];
          updated_at: string;
        };
        Insert: {
          id?: string;
          is_active?: boolean;
          max_score: number;
          min_score: number;
          risk_level: Database["public"]["Enums"]["risk_level"];
          updated_at?: string;
        };
        Update: {
          id?: string;
          is_active?: boolean;
          max_score?: number;
          min_score?: number;
          risk_level?: Database["public"]["Enums"]["risk_level"];
          updated_at?: string;
        };
        Relationships: [];
      };
      seasons: {
        Row: {
          airdrop_finalized_at: string | null;
          created_at: string;
          ends_at: string | null;
          id: string;
          is_active: boolean;
          name: string;
          season_number: number;
          starts_at: string;
          status: Database["public"]["Enums"]["season_status"];
          updated_at: string;
        };
        Insert: {
          airdrop_finalized_at?: string | null;
          created_at?: string;
          ends_at?: string | null;
          id?: string;
          is_active?: boolean;
          name: string;
          season_number: number;
          starts_at: string;
          status?: Database["public"]["Enums"]["season_status"];
          updated_at?: string;
        };
        Update: {
          airdrop_finalized_at?: string | null;
          created_at?: string;
          ends_at?: string | null;
          id?: string;
          is_active?: boolean;
          name?: string;
          season_number?: number;
          starts_at?: string;
          status?: Database["public"]["Enums"]["season_status"];
          updated_at?: string;
        };
        Relationships: [];
      };
      secret_code_claims: {
        Row: {
          claimed_at: string;
          code_id: string;
          id: string;
          user_id: string;
        };
        Insert: {
          claimed_at?: string;
          code_id: string;
          id?: string;
          user_id: string;
        };
        Update: {
          claimed_at?: string;
          code_id?: string;
          id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "secret_code_claims_code_id_fkey";
            columns: ["code_id"];
            isOneToOne: false;
            referencedRelation: "secret_codes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "secret_code_claims_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      secret_codes: {
        Row: {
          claims_count: number;
          code: string;
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          id: string;
          is_active: boolean;
          max_claims: number | null;
          reward_config_id: string;
          updated_at: string;
        };
        Insert: {
          claims_count?: number;
          code: string;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          is_active?: boolean;
          max_claims?: number | null;
          reward_config_id: string;
          updated_at?: string;
        };
        Update: {
          claims_count?: number;
          code?: string;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          is_active?: boolean;
          max_claims?: number | null;
          reward_config_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "secret_codes_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "admin_users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "secret_codes_reward_config_id_fkey";
            columns: ["reward_config_id"];
            isOneToOne: false;
            referencedRelation: "reward_config";
            referencedColumns: ["id"];
          },
        ];
      };
      security_flags: {
        Row: {
          created_at: string;
          description: string | null;
          flag_type: string;
          id: string;
          is_active: boolean;
          metadata: Json | null;
          resolved_at: string | null;
          resolved_by: string | null;
          severity: string;
          triggered_at: string;
          triggered_by: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          description?: string | null;
          flag_type: string;
          id?: string;
          is_active?: boolean;
          metadata?: Json | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          severity?: string;
          triggered_at?: string;
          triggered_by?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          flag_type?: string;
          id?: string;
          is_active?: boolean;
          metadata?: Json | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          severity?: string;
          triggered_at?: string;
          triggered_by?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "security_flags_resolved_by_fkey";
            columns: ["resolved_by"];
            isOneToOne: false;
            referencedRelation: "admin_users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "security_flags_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      social_task_evidence: {
        Row: {
          byte_size: number;
          id: string;
          mime_type: string;
          review_note: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          sha256: string;
          status: string;
          storage_path: string;
          submitted_at: string;
          task_id: string;
          user_id: string;
        };
        Insert: {
          byte_size: number;
          id?: string;
          mime_type: string;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          sha256: string;
          status?: string;
          storage_path: string;
          submitted_at?: string;
          task_id: string;
          user_id: string;
        };
        Update: {
          byte_size?: number;
          id?: string;
          mime_type?: string;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          sha256?: string;
          status?: string;
          storage_path?: string;
          submitted_at?: string;
          task_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "social_task_evidence_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "social_task_evidence_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "social_task_evidence_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      spin_history: {
        Row: {
          created_at: string;
          id: string;
          spin_reward_id: string;
          ticket_item_id: string | null;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          spin_reward_id: string;
          ticket_item_id?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          spin_reward_id?: string;
          ticket_item_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "spin_history_spin_reward_id_fkey";
            columns: ["spin_reward_id"];
            isOneToOne: false;
            referencedRelation: "spin_rewards";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "spin_history_ticket_item_id_fkey";
            columns: ["ticket_item_id"];
            isOneToOne: false;
            referencedRelation: "item_supply_status";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "spin_history_ticket_item_id_fkey";
            columns: ["ticket_item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "spin_history_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      spin_rewards: {
        Row: {
          bonus_booster_duration_minutes: number | null;
          bonus_booster_id: string | null;
          color: string | null;
          created_at: string;
          icon: string | null;
          id: string;
          is_active: boolean;
          label: string;
          probability_weight: number;
          reward_config_id: string;
          reward_pool_id: string | null;
          season_id: string | null;
          sort_order: number;
          updated_at: string;
          wheel_type: Database["public"]["Enums"]["spin_wheel_type"];
        };
        Insert: {
          bonus_booster_duration_minutes?: number | null;
          bonus_booster_id?: string | null;
          color?: string | null;
          created_at?: string;
          icon?: string | null;
          id?: string;
          is_active?: boolean;
          label: string;
          probability_weight: number;
          reward_config_id: string;
          reward_pool_id?: string | null;
          season_id?: string | null;
          sort_order?: number;
          updated_at?: string;
          wheel_type?: Database["public"]["Enums"]["spin_wheel_type"];
        };
        Update: {
          bonus_booster_duration_minutes?: number | null;
          bonus_booster_id?: string | null;
          color?: string | null;
          created_at?: string;
          icon?: string | null;
          id?: string;
          is_active?: boolean;
          label?: string;
          probability_weight?: number;
          reward_config_id?: string;
          reward_pool_id?: string | null;
          season_id?: string | null;
          sort_order?: number;
          updated_at?: string;
          wheel_type?: Database["public"]["Enums"]["spin_wheel_type"];
        };
        Relationships: [
          {
            foreignKeyName: "fk_spin_rewards_wheel_type";
            columns: ["wheel_type"];
            isOneToOne: false;
            referencedRelation: "spin_wheel_config";
            referencedColumns: ["wheel_type"];
          },
          {
            foreignKeyName: "spin_rewards_bonus_booster_id_fkey";
            columns: ["bonus_booster_id"];
            isOneToOne: false;
            referencedRelation: "boosters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "spin_rewards_reward_config_id_fkey";
            columns: ["reward_config_id"];
            isOneToOne: false;
            referencedRelation: "reward_config";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "spin_rewards_reward_pool_id_fkey";
            columns: ["reward_pool_id"];
            isOneToOne: false;
            referencedRelation: "reward_pools";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "spin_rewards_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "seasons";
            referencedColumns: ["id"];
          },
        ];
      };
      spin_wheel_config: {
        Row: {
          cooldown_minutes: number;
          created_at: string;
          description: string | null;
          id: string;
          is_active: boolean;
          max_daily_spins: number | null;
          name: string;
          season_id: string | null;
          ticket_drop_chance: number;
          ticket_drop_quantity: number;
          ticket_item_id: string | null;
          updated_at: string;
          wheel_type: Database["public"]["Enums"]["spin_wheel_type"];
        };
        Insert: {
          cooldown_minutes?: number;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          max_daily_spins?: number | null;
          name: string;
          season_id?: string | null;
          ticket_drop_chance?: number;
          ticket_drop_quantity?: number;
          ticket_item_id?: string | null;
          updated_at?: string;
          wheel_type: Database["public"]["Enums"]["spin_wheel_type"];
        };
        Update: {
          cooldown_minutes?: number;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          max_daily_spins?: number | null;
          name?: string;
          season_id?: string | null;
          ticket_drop_chance?: number;
          ticket_drop_quantity?: number;
          ticket_item_id?: string | null;
          updated_at?: string;
          wheel_type?: Database["public"]["Enums"]["spin_wheel_type"];
        };
        Relationships: [
          {
            foreignKeyName: "spin_wheel_config_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "seasons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "spin_wheel_config_ticket_item_id_fkey";
            columns: ["ticket_item_id"];
            isOneToOne: false;
            referencedRelation: "item_supply_status";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "spin_wheel_config_ticket_item_id_fkey";
            columns: ["ticket_item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
        ];
      };
      spin_wheel_openings: {
        Row: {
          created_at: string;
          id: string;
          idempotency_key: string | null;
          reward_value: number;
          segment_index: number;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          idempotency_key?: string | null;
          reward_value: number;
          segment_index: number;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          idempotency_key?: string | null;
          reward_value?: number;
          segment_index?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "spin_wheel_openings_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      spin_wheel_segments: {
        Row: {
          color: string;
          created_at: string;
          id: string;
          is_active: boolean;
          label: string;
          probability_weight: number;
          reward_value: number;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          color?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          label: string;
          probability_weight?: number;
          reward_value: number;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          color?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          label?: string;
          probability_weight?: number;
          reward_value?: number;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      tasks: {
        Row: {
          code: string;
          created_at: string;
          description: string | null;
          frequency: Database["public"]["Enums"]["task_frequency"];
          id: string;
          is_active: boolean;
          requirement_type: string;
          requirement_value: number;
          reward_config_id: string;
          reward_pool_id: string | null;
          season_id: string | null;
          sort_order: number;
          title: string;
          updated_at: string;
          xp_amount: number | null;
        };
        Insert: {
          code: string;
          created_at?: string;
          description?: string | null;
          frequency: Database["public"]["Enums"]["task_frequency"];
          id?: string;
          is_active?: boolean;
          requirement_type: string;
          requirement_value: number;
          reward_config_id: string;
          reward_pool_id?: string | null;
          season_id?: string | null;
          sort_order?: number;
          title: string;
          updated_at?: string;
          xp_amount?: number | null;
        };
        Update: {
          code?: string;
          created_at?: string;
          description?: string | null;
          frequency?: Database["public"]["Enums"]["task_frequency"];
          id?: string;
          is_active?: boolean;
          requirement_type?: string;
          requirement_value?: number;
          reward_config_id?: string;
          reward_pool_id?: string | null;
          season_id?: string | null;
          sort_order?: number;
          title?: string;
          updated_at?: string;
          xp_amount?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "tasks_reward_config_id_fkey";
            columns: ["reward_config_id"];
            isOneToOne: false;
            referencedRelation: "reward_config";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_reward_pool_id_fkey";
            columns: ["reward_pool_id"];
            isOneToOne: false;
            referencedRelation: "reward_pools";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "seasons";
            referencedColumns: ["id"];
          },
        ];
      };
      treasury_accounts: {
        Row: {
          balance: number;
          created_at: string;
          currency: Database["public"]["Enums"]["currency_type"];
          description: string | null;
          id: string;
          is_active: boolean;
          name: string;
          updated_at: string;
        };
        Insert: {
          balance?: number;
          created_at?: string;
          currency: Database["public"]["Enums"]["currency_type"];
          description?: string | null;
          id?: string;
          is_active?: boolean;
          name: string;
          updated_at?: string;
        };
        Update: {
          balance?: number;
          created_at?: string;
          currency?: Database["public"]["Enums"]["currency_type"];
          description?: string | null;
          id?: string;
          is_active?: boolean;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      treasury_transactions: {
        Row: {
          account_id: string;
          amount: number;
          chain_seq: number;
          created_at: string;
          created_by: string | null;
          current_hash: string;
          direction: Database["public"]["Enums"]["ledger_direction"];
          id: string;
          previous_hash: string | null;
          reference_id: string | null;
          reference_type: string;
        };
        Insert: {
          account_id: string;
          amount: number;
          chain_seq?: never;
          created_at?: string;
          created_by?: string | null;
          current_hash: string;
          direction: Database["public"]["Enums"]["ledger_direction"];
          id?: string;
          previous_hash?: string | null;
          reference_id?: string | null;
          reference_type: string;
        };
        Update: {
          account_id?: string;
          amount?: number;
          chain_seq?: never;
          created_at?: string;
          created_by?: string | null;
          current_hash?: string;
          direction?: Database["public"]["Enums"]["ledger_direction"];
          id?: string;
          previous_hash?: string | null;
          reference_id?: string | null;
          reference_type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "treasury_transactions_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "treasury_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "treasury_transactions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      trust_score_history: {
        Row: {
          created_at: string;
          created_by: string | null;
          delta: number;
          id: string;
          new_score: number;
          previous_score: number;
          reason: string;
          reference_id: string | null;
          reference_type: string | null;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          delta: number;
          id?: string;
          new_score: number;
          previous_score: number;
          reason: string;
          reference_id?: string | null;
          reference_type?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          delta?: number;
          id?: string;
          new_score?: number;
          previous_score?: number;
          reason?: string;
          reference_id?: string | null;
          reference_type?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "trust_score_history_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "trust_score_history_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_achievements: {
        Row: {
          achievement_id: string;
          claimed_at: string | null;
          created_at: string;
          id: string;
          progress: number;
          unlocked_at: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          achievement_id: string;
          claimed_at?: string | null;
          created_at?: string;
          id?: string;
          progress?: number;
          unlocked_at?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          achievement_id?: string;
          claimed_at?: string | null;
          created_at?: string;
          id?: string;
          progress?: number;
          unlocked_at?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_achievements_achievement_id_fkey";
            columns: ["achievement_id"];
            isOneToOne: false;
            referencedRelation: "achievements";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_achievements_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_ad_events: {
        Row: {
          ad_config_id: string;
          created_at: string;
          event_type: string;
          id: string;
          ip_address: unknown;
          reward_currency: string | null;
          reward_granted: number | null;
          user_agent: string | null;
          user_id: string;
        };
        Insert: {
          ad_config_id: string;
          created_at?: string;
          event_type: string;
          id?: string;
          ip_address?: unknown;
          reward_currency?: string | null;
          reward_granted?: number | null;
          user_agent?: string | null;
          user_id: string;
        };
        Update: {
          ad_config_id?: string;
          created_at?: string;
          event_type?: string;
          id?: string;
          ip_address?: unknown;
          reward_currency?: string | null;
          reward_granted?: number | null;
          user_agent?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_ad_events_ad_config_id_fkey";
            columns: ["ad_config_id"];
            isOneToOne: false;
            referencedRelation: "ad_configs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_ad_events_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_ad_rewards: {
        Row: {
          claimed_at: string;
          id: string;
          user_id: string;
        };
        Insert: {
          claimed_at?: string;
          id?: string;
          user_id: string;
        };
        Update: {
          claimed_at?: string;
          id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_ad_rewards_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_boosters: {
        Row: {
          activated_at: string;
          booster_id: string;
          created_at: string;
          expires_at: string | null;
          id: string;
          is_active: boolean;
          payment_reference_id: string | null;
          payment_reference_type: string;
          user_id: string;
        };
        Insert: {
          activated_at?: string;
          booster_id: string;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          is_active?: boolean;
          payment_reference_id?: string | null;
          payment_reference_type?: string;
          user_id: string;
        };
        Update: {
          activated_at?: string;
          booster_id?: string;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          is_active?: boolean;
          payment_reference_id?: string | null;
          payment_reference_type?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_boosters_booster_id_fkey";
            columns: ["booster_id"];
            isOneToOne: false;
            referencedRelation: "boosters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_boosters_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_checkins: {
        Row: {
          checkin_date: string;
          claimed_at: string;
          id: string;
          reward_config_id: string | null;
          streak_count: number;
          user_id: string;
        };
        Insert: {
          checkin_date: string;
          claimed_at?: string;
          id?: string;
          reward_config_id?: string | null;
          streak_count: number;
          user_id: string;
        };
        Update: {
          checkin_date?: string;
          claimed_at?: string;
          id?: string;
          reward_config_id?: string | null;
          streak_count?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_checkins_reward_config_id_fkey";
            columns: ["reward_config_id"];
            isOneToOne: false;
            referencedRelation: "reward_config";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_checkins_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_daily_spins: {
        Row: {
          created_at: string;
          id: string;
          last_spin_at: string | null;
          spin_date: string;
          spins_used: number;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          last_spin_at?: string | null;
          spin_date: string;
          spins_used?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          last_spin_at?: string | null;
          spin_date?: string;
          spins_used?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_daily_spins_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_equipped_cosmetics: {
        Row: {
          equipped_at: string;
          id: string;
          item_id: string;
          slot: Database["public"]["Enums"]["cosmetic_slot"];
          user_id: string;
        };
        Insert: {
          equipped_at?: string;
          id?: string;
          item_id: string;
          slot: Database["public"]["Enums"]["cosmetic_slot"];
          user_id: string;
        };
        Update: {
          equipped_at?: string;
          id?: string;
          item_id?: string;
          slot?: Database["public"]["Enums"]["cosmetic_slot"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_equipped_cosmetics_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "item_supply_status";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "user_equipped_cosmetics_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_equipped_cosmetics_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_fraud_flags: {
        Row: {
          created_at: string;
          description: string | null;
          flag_type: string;
          id: string;
          is_resolved: boolean;
          resolution_notes: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          severity: Database["public"]["Enums"]["risk_level"];
          source_reference_id: string | null;
          source_type: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          description?: string | null;
          flag_type: string;
          id?: string;
          is_resolved?: boolean;
          resolution_notes?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          severity: Database["public"]["Enums"]["risk_level"];
          source_reference_id?: string | null;
          source_type: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          flag_type?: string;
          id?: string;
          is_resolved?: boolean;
          resolution_notes?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          severity?: Database["public"]["Enums"]["risk_level"];
          source_reference_id?: string | null;
          source_type?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_fraud_flags_resolved_by_fkey";
            columns: ["resolved_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_fraud_flags_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_inventory: {
        Row: {
          id: string;
          item_id: string;
          quantity: number;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          id?: string;
          item_id: string;
          quantity?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          id?: string;
          item_id?: string;
          quantity?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_inventory_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "item_supply_status";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "user_inventory_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_inventory_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_level_ups: {
        Row: {
          created_at: string;
          id: string;
          new_level: number;
          previous_level: number;
          user_id: string;
          xp_at_levelup: number;
        };
        Insert: {
          created_at?: string;
          id?: string;
          new_level: number;
          previous_level: number;
          user_id: string;
          xp_at_levelup: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          new_level?: number;
          previous_level?: number;
          user_id?: string;
          xp_at_levelup?: number;
        };
        Relationships: [
          {
            foreignKeyName: "user_level_ups_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_notification_settings: {
        Row: {
          created_at: string;
          id: string;
          settings: Json;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          settings?: Json;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          settings?: Json;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_notification_settings_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_notifications: {
        Row: {
          body: string;
          created_at: string;
          id: string;
          is_read: boolean;
          metadata: Json | null;
          notification_type_id: string | null;
          title: string;
          user_id: string;
        };
        Insert: {
          body: string;
          created_at?: string;
          id?: string;
          is_read?: boolean;
          metadata?: Json | null;
          notification_type_id?: string | null;
          title: string;
          user_id: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          id?: string;
          is_read?: boolean;
          metadata?: Json | null;
          notification_type_id?: string | null;
          title?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_notifications_notification_type_id_fkey";
            columns: ["notification_type_id"];
            isOneToOne: false;
            referencedRelation: "notification_types";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_notifications_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_sessions: {
        Row: {
          country: string | null;
          created_at: string;
          device: string | null;
          id: string;
          ip_hash: string | null;
          last_seen_at: string;
          login_at: string;
          logout_at: string | null;
          platform: string | null;
          status: Database["public"]["Enums"]["session_status"];
          telegram_version: string | null;
          user_id: string;
        };
        Insert: {
          country?: string | null;
          created_at?: string;
          device?: string | null;
          id?: string;
          ip_hash?: string | null;
          last_seen_at?: string;
          login_at?: string;
          logout_at?: string | null;
          platform?: string | null;
          status?: Database["public"]["Enums"]["session_status"];
          telegram_version?: string | null;
          user_id: string;
        };
        Update: {
          country?: string | null;
          created_at?: string;
          device?: string | null;
          id?: string;
          ip_hash?: string | null;
          last_seen_at?: string;
          login_at?: string;
          logout_at?: string | null;
          platform?: string | null;
          status?: Database["public"]["Enums"]["session_status"];
          telegram_version?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_sessions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_task_progress: {
        Row: {
          claimed_at: string | null;
          completed_at: string | null;
          created_at: string;
          id: string;
          period_end: string;
          period_start: string;
          progress: number;
          task_id: string;
          user_id: string;
        };
        Insert: {
          claimed_at?: string | null;
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          period_end: string;
          period_start: string;
          progress?: number;
          task_id: string;
          user_id: string;
        };
        Update: {
          claimed_at?: string | null;
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          period_end?: string;
          period_start?: string;
          progress?: number;
          task_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_task_progress_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_task_progress_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_trust_profiles: {
        Row: {
          created_at: string;
          id: string;
          last_risk_check_at: string | null;
          review_notes: string | null;
          review_status: Database["public"]["Enums"]["trust_review_status"];
          reviewed_at: string | null;
          reviewed_by: string | null;
          risk_level: Database["public"]["Enums"]["risk_level"];
          trust_score: number;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          last_risk_check_at?: string | null;
          review_notes?: string | null;
          review_status?: Database["public"]["Enums"]["trust_review_status"];
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          risk_level?: Database["public"]["Enums"]["risk_level"];
          trust_score?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          last_risk_check_at?: string | null;
          review_notes?: string | null;
          review_status?: Database["public"]["Enums"]["trust_review_status"];
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          risk_level?: Database["public"]["Enums"]["risk_level"];
          trust_score?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_trust_profiles_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_trust_profiles_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_xp: {
        Row: {
          current_level: number;
          current_xp: number;
          id: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          current_level?: number;
          current_xp?: number;
          id?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          current_level?: number;
          current_xp?: number;
          id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_xp_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_xp_transactions: {
        Row: {
          amount: number;
          balance_after: number;
          chain_seq: number;
          created_at: string;
          current_hash: string;
          direction: Database["public"]["Enums"]["ledger_direction"];
          id: string;
          previous_hash: string | null;
          reference_id: string | null;
          reference_type: string;
          user_id: string;
        };
        Insert: {
          amount: number;
          balance_after: number;
          chain_seq?: never;
          created_at?: string;
          current_hash: string;
          direction: Database["public"]["Enums"]["ledger_direction"];
          id?: string;
          previous_hash?: string | null;
          reference_id?: string | null;
          reference_type: string;
          user_id: string;
        };
        Update: {
          amount?: number;
          balance_after?: number;
          chain_seq?: never;
          created_at?: string;
          current_hash?: string;
          direction?: Database["public"]["Enums"]["ledger_direction"];
          id?: string;
          previous_hash?: string | null;
          reference_id?: string | null;
          reference_type?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_xp_transactions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_profile_photos: {
        Row: {
          storage_path: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          storage_path: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          storage_path?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_profile_photos_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      users: {
        Row: {
          auth_user_id: string | null;
          banned_at: string | null;
          banned_reason: string | null;
          created_at: string;
          first_name: string | null;
          id: string;
          is_banned: boolean;
          language_code: string | null;
          last_login_at: string | null;
          last_name: string | null;
          photo_url: string | null;
          referred_by_code: string | null;
          telegram_id: number;
          telegram_username: string | null;
          updated_at: string;
        };
        Insert: {
          auth_user_id?: string | null;
          banned_at?: string | null;
          banned_reason?: string | null;
          created_at?: string;
          first_name?: string | null;
          id?: string;
          is_banned?: boolean;
          language_code?: string | null;
          last_login_at?: string | null;
          last_name?: string | null;
          photo_url?: string | null;
          referred_by_code?: string | null;
          telegram_id: number;
          telegram_username?: string | null;
          updated_at?: string;
        };
        Update: {
          auth_user_id?: string | null;
          banned_at?: string | null;
          banned_reason?: string | null;
          created_at?: string;
          first_name?: string | null;
          id?: string;
          is_banned?: boolean;
          language_code?: string | null;
          last_login_at?: string | null;
          last_name?: string | null;
          photo_url?: string | null;
          referred_by_code?: string | null;
          telegram_id?: number;
          telegram_username?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      vip_memberships: {
        Row: {
          auto_renew: boolean;
          created_at: string;
          expires_at: string | null;
          id: string;
          is_active: boolean;
          payment_reference_id: string | null;
          payment_reference_type: string | null;
          started_at: string;
          user_id: string;
          vip_tier_id: string;
        };
        Insert: {
          auto_renew?: boolean;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          is_active?: boolean;
          payment_reference_id?: string | null;
          payment_reference_type?: string | null;
          started_at?: string;
          user_id: string;
          vip_tier_id: string;
        };
        Update: {
          auto_renew?: boolean;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          is_active?: boolean;
          payment_reference_id?: string | null;
          payment_reference_type?: string | null;
          started_at?: string;
          user_id?: string;
          vip_tier_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "vip_memberships_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "vip_memberships_vip_tier_id_fkey";
            columns: ["vip_tier_id"];
            isOneToOne: false;
            referencedRelation: "vip_tiers";
            referencedColumns: ["id"];
          },
        ];
      };
      vip_tiers: {
        Row: {
          code: string;
          created_at: string;
          duration_days: number | null;
          id: string;
          is_active: boolean;
          max_slots: number | null;
          mining_multiplier: number | null;
          name: string;
          perks: Json;
          price_usdt: number | null;
          sort_order: number;
          updated_at: string;
          xp_multiplier: number | null;
        };
        Insert: {
          code: string;
          created_at?: string;
          duration_days?: number | null;
          id?: string;
          is_active?: boolean;
          max_slots?: number | null;
          mining_multiplier?: number | null;
          name: string;
          perks?: Json;
          price_usdt?: number | null;
          sort_order?: number;
          updated_at?: string;
          xp_multiplier?: number | null;
        };
        Update: {
          code?: string;
          created_at?: string;
          duration_days?: number | null;
          id?: string;
          is_active?: boolean;
          max_slots?: number | null;
          mining_multiplier?: number | null;
          name?: string;
          perks?: Json;
          price_usdt?: number | null;
          sort_order?: number;
          updated_at?: string;
          xp_multiplier?: number | null;
        };
        Relationships: [];
      };
      wallet_transactions: {
        Row: {
          amount: number;
          balance_after: number;
          chain_seq: number;
          created_at: string;
          created_by: string | null;
          currency: Database["public"]["Enums"]["currency_type"];
          current_hash: string;
          description: string | null;
          direction: Database["public"]["Enums"]["ledger_direction"];
          id: string;
          previous_hash: string | null;
          reference_id: string | null;
          reference_type: string;
          user_id: string;
          wallet_id: string;
        };
        Insert: {
          amount: number;
          balance_after: number;
          chain_seq?: never;
          created_at?: string;
          created_by?: string | null;
          currency: Database["public"]["Enums"]["currency_type"];
          current_hash: string;
          description?: string | null;
          direction: Database["public"]["Enums"]["ledger_direction"];
          id?: string;
          previous_hash?: string | null;
          reference_id?: string | null;
          reference_type: string;
          user_id: string;
          wallet_id: string;
        };
        Update: {
          amount?: number;
          balance_after?: number;
          chain_seq?: never;
          created_at?: string;
          created_by?: string | null;
          currency?: Database["public"]["Enums"]["currency_type"];
          current_hash?: string;
          description?: string | null;
          direction?: Database["public"]["Enums"]["ledger_direction"];
          id?: string;
          previous_hash?: string | null;
          reference_id?: string | null;
          reference_type?: string;
          user_id?: string;
          wallet_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wallet_transactions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "wallet_transactions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey";
            columns: ["wallet_id"];
            isOneToOne: false;
            referencedRelation: "wallets";
            referencedColumns: ["id"];
          },
        ];
      };
      wallets: {
        Row: {
          balance_points: number;
          balance_tokens: number;
          balance_usdt: number;
          created_at: string;
          id: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          balance_points?: number;
          balance_tokens?: number;
          balance_usdt?: number;
          created_at?: string;
          id?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          balance_points?: number;
          balance_tokens?: number;
          balance_usdt?: number;
          created_at?: string;
          id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wallets_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      withdrawal_config: {
        Row: {
          cooldown_minutes: number;
          created_at: string;
          currency: Database["public"]["Enums"]["currency_type"];
          daily_limit: number | null;
          fee_flat: number;
          fee_percentage: number;
          id: string;
          is_active: boolean;
          max_amount: number | null;
          min_amount: number;
          request_limit: number | null;
          requires_admin_approval: boolean;
          updated_at: string;
        };
        Insert: {
          cooldown_minutes?: number;
          created_at?: string;
          currency: Database["public"]["Enums"]["currency_type"];
          daily_limit?: number | null;
          fee_flat?: number;
          fee_percentage?: number;
          id?: string;
          is_active?: boolean;
          max_amount?: number | null;
          min_amount: number;
          request_limit?: number | null;
          requires_admin_approval?: boolean;
          updated_at?: string;
        };
        Update: {
          cooldown_minutes?: number;
          created_at?: string;
          currency?: Database["public"]["Enums"]["currency_type"];
          daily_limit?: number | null;
          fee_flat?: number;
          fee_percentage?: number;
          id?: string;
          is_active?: boolean;
          max_amount?: number | null;
          min_amount?: number;
          request_limit?: number | null;
          requires_admin_approval?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      withdrawal_requests: {
        Row: {
          amount: number;
          completed_at: string | null;
          currency: Database["public"]["Enums"]["currency_type"];
          destination_address: string;
          fee_amount: number;
          id: string;
          net_amount: number;
          network: string;
          rejection_reason: string | null;
          requested_at: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: Database["public"]["Enums"]["withdrawal_status"];
          tx_hash: string | null;
          user_id: string;
        };
        Insert: {
          amount: number;
          completed_at?: string | null;
          currency: Database["public"]["Enums"]["currency_type"];
          destination_address: string;
          fee_amount?: number;
          id?: string;
          net_amount: number;
          network?: string;
          rejection_reason?: string | null;
          requested_at?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: Database["public"]["Enums"]["withdrawal_status"];
          tx_hash?: string | null;
          user_id: string;
        };
        Update: {
          amount?: number;
          completed_at?: string | null;
          currency?: Database["public"]["Enums"]["currency_type"];
          destination_address?: string;
          fee_amount?: number;
          id?: string;
          net_amount?: number;
          network?: string;
          rejection_reason?: string | null;
          requested_at?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: Database["public"]["Enums"]["withdrawal_status"];
          tx_hash?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "withdrawal_requests_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "withdrawal_requests_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      item_supply_status: {
        Row: {
          code: string | null;
          current_owner_count: number | null;
          item_id: string | null;
          max_supply: number | null;
          remaining: number | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      add_balance: {
        Args: { p_amount: number; p_currency?: string; p_user_id: string };
        Returns: undefined;
      };
      admin_review_withdrawal: {
        Args: {
          p_action: string;
          p_admin_user_id: string;
          p_rejection_reason?: string;
          p_tx_hash?: string;
          p_withdrawal_id: string;
        };
        Returns: {
          amount: number;
          completed_at: string | null;
          currency: Database["public"]["Enums"]["currency_type"];
          destination_address: string;
          fee_amount: number;
          id: string;
          net_amount: number;
          network: string;
          rejection_reason: string | null;
          requested_at: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: Database["public"]["Enums"]["withdrawal_status"];
          tx_hash: string | null;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "withdrawal_requests";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      admin_set_password: {
        Args: { p_admin_id: string; p_password: string };
        Returns: undefined;
      };
      apply_reward_rate_bonus: {
        Args: {
          p_idempotency_key: string;
          p_reference_id: string;
          p_reference_type: string;
          p_reward_config_id: string;
          p_user_id: string;
        };
        Returns: undefined;
      };
      arm_automatic_ad_cooldown: { Args: { p_user_id: string }; Returns: Json };
      award_airdrop_points: {
        Args: {
          p_points: number;
          p_source_id: string;
          p_source_type: string;
          p_user_id: string;
        };
        Returns: undefined;
      };
      create_guild_announcement: {
        Args: { p_body: string; p_guild_id: string; p_title: string };
        Returns: {
          author_user_id: string;
          body: string;
          created_at: string;
          guild_id: string;
          id: string;
          title: string;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "guild_announcements";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      delete_guild_message: {
        Args: { p_guild_id: string; p_message_id: string; p_reason?: string };
        Returns: boolean;
      };
      set_guild_member_role: {
        Args: { p_guild_id: string; p_role: string; p_target_user_id: string };
        Returns: {
          contribution_points: number;
          guild_id: string;
          joined_at: string;
          role: string;
          updated_at: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "guild_members";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      unmute_guild_member: {
        Args: { p_guild_id: string; p_target_user_id: string };
        Returns: boolean;
      };
      buy_marketplace_item: {
        Args: {
          p_idempotency_key: string;
          p_marketplace_item_id: string;
          p_quantity: number;
          p_user_id: string;
        };
        Returns: {
          currency: Database["public"]["Enums"]["currency_type"];
          id: string;
          marketplace_item_id: string;
          purchased_at: string;
          quantity: number;
          total_price: number;
          unit_price: number;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "marketplace_purchases";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      claim_achievement_reward: {
        Args: {
          p_achievement_id: string;
          p_idempotency_key: string;
          p_user_id: string;
        };
        Returns: {
          achievement_id: string;
          claimed_at: string | null;
          created_at: string;
          id: string;
          progress: number;
          unlocked_at: string | null;
          updated_at: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "user_achievements";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      claim_ad_event_reward: {
        Args: {
          p_ad_provider_name: string;
          p_ad_type: string;
          p_idempotency_key: string;
          p_ip_address: string;
          p_user_agent: string;
          p_user_id: string;
        };
        Returns: {
          ad_config_id: string;
          created_at: string;
          event_type: string;
          id: string;
          ip_address: unknown;
          reward_currency: string | null;
          reward_granted: number | null;
          user_agent: string | null;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "user_ad_events";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      claim_ad_reward: {
        Args: { p_idempotency_key: string; p_user_id: string };
        Returns: {
          claimed_at: string;
          id: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "user_ad_rewards";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      claim_automatic_ad_cooldown: {
        Args: { p_user_id: string };
        Returns: Json;
      };
      claim_idempotency_key: {
        Args: { p_idempotency_key: string; p_scope: string; p_user_id: string };
        Returns: string;
      };
      claim_mining_session: {
        Args: {
          p_idempotency_key: string;
          p_session_id: string;
          p_user_id: string;
        };
        Returns: {
          claimed_at: string | null;
          created_at: string;
          currency_snapshot: Database["public"]["Enums"]["currency_type"];
          ends_at: string;
          id: string;
          mining_config_id: string;
          rate_snapshot: number;
          started_at: string;
          status: Database["public"]["Enums"]["mining_session_status"];
          tier_code_snapshot: string;
          tokens_earned: number | null;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "mining_sessions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      claim_task_reward: {
        Args: {
          p_idempotency_key: string;
          p_task_id: string;
          p_user_id: string;
        };
        Returns: {
          claimed_at: string | null;
          completed_at: string | null;
          created_at: string;
          id: string;
          period_end: string;
          period_start: string;
          progress: number;
          task_id: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "user_task_progress";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      complete_monetag_reward_session: {
        Args: {
          p_event_type: string;
          p_provider_event: Json;
          p_reward_event_type: string;
          p_tracking_id: string;
          p_zone_id: string;
        };
        Returns: Json;
      };
      confirm_deposit_and_credit: {
        Args: {
          p_amount: number;
          p_confirmations: number;
          p_currency: Database["public"]["Enums"]["currency_type"];
          p_from_address: string;
          p_network: string;
          p_to_address: string;
          p_tx_hash: string;
          p_user_id: string;
        };
        Returns: {
          amount: number;
          confirmations: number;
          confirmed_at: string | null;
          currency: Database["public"]["Enums"]["currency_type"];
          detected_at: string;
          from_address: string | null;
          id: string;
          network: string;
          status: Database["public"]["Enums"]["deposit_status"];
          to_address: string;
          tx_hash: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "deposits";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      contribute_to_jackpot: {
        Args: {
          p_amount: number;
          p_idempotency_key: string;
          p_pool_id: string;
          p_source_reference_id: string;
          p_source_type: string;
          p_user_id: string;
        };
        Returns: {
          amount: number;
          created_at: string;
          id: string;
          pool_id: string;
          source_reference_id: string | null;
          source_type: string;
          user_id: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "jackpot_contributions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      convert_points_to_paxi: {
        Args: {
          p_idempotency_key: string;
          p_points_amount: number;
          p_user_id: string;
        };
        Returns: {
          paxi_credited: number;
          points_converted: number;
          rate_used: number;
        }[];
      };
      create_guild: {
        Args: {
          p_description?: string;
          p_name: string;
          p_season_id: string;
          p_tag: string;
        };
        Returns: {
          created_at: string;
          description: string;
          id: string;
          leader_user_id: string;
          member_limit: number;
          name: string;
          season_id: string;
          status: string;
          tag: string;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "guilds";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      create_notification: {
        Args: {
          p_body: string;
          p_metadata?: Json;
          p_title: string;
          p_type_name: string;
          p_user_id: string;
        };
        Returns: undefined;
      };
      create_referral_code: {
        Args: { p_user_id: string };
        Returns: {
          code: string;
          created_at: string;
          id: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "referral_codes";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      credit_xp: {
        Args: {
          p_amount: number;
          p_idempotency_key: string;
          p_reference_id: string;
          p_reference_type: string;
          p_user_id: string;
        };
        Returns: {
          amount: number;
          balance_after: number;
          chain_seq: number;
          created_at: string;
          current_hash: string;
          direction: Database["public"]["Enums"]["ledger_direction"];
          id: string;
          previous_hash: string | null;
          reference_id: string | null;
          reference_type: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "user_xp_transactions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      current_user_id: { Args: never; Returns: string };
      deduct_balance: {
        Args: { p_amount: number; p_currency?: string; p_user_id: string };
        Returns: undefined;
      };
      default_notification_settings: { Args: never; Returns: Json };
      ensure_current_guild_war: {
        Args: { p_season_id: string };
        Returns: {
          created_at: string;
          id: string;
          prize_pool_tokens: number;
          season_id: string;
          settled_at: string | null;
          status: string;
          updated_at: string;
          week_end: string;
          week_start: string;
        };
        SetofOptions: {
          from: "*";
          to: "guild_wars";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      enter_lucky_draw: {
        Args: {
          p_event_id: string;
          p_idempotency_key: string;
          p_quantity: number;
          p_user_id: string;
        };
        Returns: {
          created_at: string;
          currency: Database["public"]["Enums"]["currency_type"];
          entry_count: number;
          event_id: string;
          id: string;
          total_paid: number;
          updated_at: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "lucky_draw_entries";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      equip_cosmetic: {
        Args: { p_item_id: string; p_user_id: string };
        Returns: {
          equipped_at: string;
          id: string;
          item_id: string;
          slot: Database["public"]["Enums"]["cosmetic_slot"];
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "user_equipped_cosmetics";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      expire_vip_memberships: { Args: { p_now?: string }; Returns: Json };
      finalize_season_airdrop: {
        Args: { p_admin_user_id: string; p_season_id: string };
        Returns: {
          total_points_credited: number;
          users_credited: number;
        }[];
      };
      generate_code: {
        Args: { code_length?: number; prefix?: string };
        Returns: string;
      };
      get_active_booster_multiplier: {
        Args: {
          p_effect_type: Database["public"]["Enums"]["booster_effect_type"];
          p_user_id: string;
        };
        Returns: number;
      };
      get_active_season_id: { Args: never; Returns: string };
      get_guild_board: {
        Args: { p_limit?: number; p_season_id: string };
        Returns: {
          created_at: string;
          description: string;
          id: string;
          leader_user_id: string;
          member_count: number;
          name: string;
          season_id: string;
          tag: string;
          total_contribution: number;
        }[];
      };
      get_guild_announcements: {
        Args: { p_guild_id: string; p_limit?: number };
        Returns: {
          author_name: string;
          author_user_id: string;
          body: string;
          created_at: string;
          guild_id: string;
          id: string;
          title: string;
        }[];
      };
      get_guild_chat_messages: {
        Args: { p_guild_id: string; p_limit?: number };
        Returns: {
          body: string;
          created_at: string;
          display_name: string;
          guild_id: string;
          id: string;
          photo_url: string | null;
          role: string;
          user_id: string;
        }[];
      };
      get_guild_chat_unread_count: {
        Args: { p_guild_id: string };
        Returns: number;
      };
      get_guild_messages: {
        Args: { p_guild_id: string; p_limit?: number };
        Returns: {
          body: string;
          created_at: string;
          guild_id: string;
          id: string;
          user_id: string;
        }[];
      };
      get_guild_wars: {
        Args: { p_limit?: number; p_season_id: string };
        Returns: {
          guild_id: string;
          guild_name: string;
          guild_tag: string;
          id: string;
          prize_pool_tokens: number;
          prize_tokens: number;
          rank: number;
          score_points: number;
          season_id: string;
          status: string;
          week_end: string;
          week_start: string;
        }[];
      };
      get_idempotent_result: {
        Args: { p_idempotency_key: string; p_scope: string };
        Returns: Json;
      };
      get_leaderboard: {
        Args: {
          p_limit?: number;
          p_metric: Database["public"]["Enums"]["leaderboard_metric"];
        };
        Returns: {
          display_name: string;
          photo_url: string;
          rank: number;
          user_id: string;
          value: number;
        }[];
      };
      get_lucky_draw_event_summary: {
        Args: { p_event_id: string };
        Returns: {
          active_prize_count: number;
          configured_prize_total: number;
          total_entries: number;
        }[];
      };
      get_lucky_draw_ticket_balance: {
        Args: { p_user_id: string };
        Returns: number;
      };
      get_lucky_draw_top_entrants: {
        Args: { p_event_id: string; p_limit?: number };
        Returns: {
          entry_count: number;
          is_current_user: boolean;
          rank: number;
          user_name: string;
        }[];
      };
      get_my_equipped_cosmetics: {
        Args: never;
        Returns: {
          equipped_at: string;
          id: string;
          item_id: string;
          slot: Database["public"]["Enums"]["cosmetic_slot"];
          user_id: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "user_equipped_cosmetics";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      get_my_guild: {
        Args: { p_season_id: string };
        Returns: {
          created_at: string;
          description: string;
          id: string;
          leader_user_id: string;
          member_count: number;
          member_limit: number;
          my_contribution: number;
          my_role: string;
          name: string;
          season_id: string;
          tag: string;
        }[];
      };
      get_my_guild_war_contributors: {
        Args: { p_limit?: number; p_season_id: string };
        Returns: {
          contribution_points: number;
          contribution_rank: number;
          contribution_share: number;
          display_name: string;
          guild_contribution_points: number;
          guild_id: string;
          guild_name: string;
          guild_rank: number | null;
          guild_score_points: number;
          guild_tag: string;
          is_current_user: boolean;
          member_user_id: string;
          photo_url: string | null;
          role: string;
          username: string | null;
          war_id: string;
          war_status: string;
          week_end: string;
          week_start: string;
        }[];
      };
      get_my_leaderboard_rank: {
        Args: { p_metric: Database["public"]["Enums"]["leaderboard_metric"] };
        Returns: {
          rank: number;
          value: number;
        }[];
      };
      get_vip_tier_availability: {
        Args: never;
        Returns: {
          active_holders: number;
          code: string;
          max_slots: number;
          slots_remaining: number;
          vip_tier_id: string;
        }[];
      };
      get_my_vip_status: {
        Args: never;
        Returns: {
          expires_at: string | null;
          is_active: boolean;
          mining_multiplier: number | null;
          tier_code: string | null;
          tier_name: string | null;
          xp_multiplier: number | null;
        }[];
      };
      grant_reward: {
        Args: {
          p_idempotency_key: string;
          p_reference_id: string;
          p_reference_type: string;
          p_reward_config_id: string;
          p_reward_pool_id: string;
          p_user_id: string;
        };
        Returns: {
          chain_seq: number;
          created_at: string;
          current_hash: string;
          id: string;
          idempotency_key: string;
          previous_hash: string | null;
          reference_id: string | null;
          reference_type: string;
          reward_config_id: string;
          reward_pool_id: string | null;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "reward_claims";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      grant_vip_trial: {
        Args: {
          p_days: number;
          p_reference_id: string;
          p_reference_type: string;
          p_user_id: string;
          p_vip_tier_id: string;
        };
        Returns: {
          auto_renew: boolean;
          created_at: string;
          expires_at: string | null;
          id: string;
          is_active: boolean;
          payment_reference_id: string | null;
          payment_reference_type: string | null;
          started_at: string;
          user_id: string;
          vip_tier_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "vip_memberships";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      inventory_adjust_quantity: {
        Args: {
          p_direction: Database["public"]["Enums"]["ledger_direction"];
          p_idempotency_key: string;
          p_item_id: string;
          p_quantity: number;
          p_reference_id: string;
          p_reference_type: string;
          p_user_id: string;
        };
        Returns: {
          chain_seq: number;
          created_at: string;
          created_by: string | null;
          current_hash: string;
          description: string | null;
          direction: Database["public"]["Enums"]["ledger_direction"];
          id: string;
          item_id: string;
          previous_hash: string | null;
          quantity: number;
          reference_id: string | null;
          reference_type: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "inventory_transactions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      invoke_paxi_telegram_alerts: { Args: never; Returns: number };
      is_admin: { Args: never; Returns: boolean };
      join_guild: {
        Args: { p_guild_id: string };
        Returns: {
          contribution_points: number;
          guild_id: string;
          joined_at: string;
          role: string;
          updated_at: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "guild_members";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      kick_guild_member: {
        Args: {
          p_guild_id: string;
          p_reason?: string;
          p_target_user_id: string;
        };
        Returns: boolean;
      };
      leave_guild: { Args: { p_guild_id: string }; Returns: boolean };
      list_guild_members: {
        Args: { p_guild_id: string };
        Returns: {
          contribution_points: number;
          display_name: string;
          is_active: boolean;
          joined_at: string;
          muted_until: string | null;
          photo_url: string | null;
          role: string;
          user_id: string;
          username: string | null;
        }[];
      };
      mark_guild_chat_read: { Args: { p_guild_id: string }; Returns: boolean };
      mute_guild_member: {
        Args: {
          p_guild_id: string;
          p_minutes: number;
          p_reason?: string;
          p_target_user_id: string;
        };
        Returns: string;
      };
      open_mystery_box: {
        Args: {
          p_box_item_id: string;
          p_idempotency_key: string;
          p_user_id: string;
        };
        Returns: {
          amount: number;
          bonus_lucky_draw_tickets: number;
          currency_type: Database["public"]["Enums"]["currency_type"];
          item_id: string;
          item_quantity: number;
          mystery_box_opening_id: string;
          reward_config_id: string;
          reward_label: string;
          reward_type: Database["public"]["Enums"]["reward_type"];
          xp_amount: number;
        }[];
      };
      perform_checkin: {
        Args: { p_idempotency_key: string; p_user_id: string };
        Returns: {
          checkin_date: string;
          claimed_at: string;
          id: string;
          reward_config_id: string | null;
          streak_count: number;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "user_checkins";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      post_guild_message: {
        Args: { p_body: string; p_guild_id: string };
        Returns: {
          body: string;
          created_at: string;
          guild_id: string;
          id: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "guild_messages";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      post_guild_chat_message: {
        Args: { p_body: string; p_guild_id: string };
        Returns: {
          body: string;
          created_at: string;
          display_name: string;
          guild_id: string;
          id: string;
          photo_url: string | null;
          role: string;
          user_id: string;
        }[];
      };
      purchase_booster: {
        Args: {
          p_booster_id: string;
          p_idempotency_key: string;
          p_user_id: string;
        };
        Returns: {
          activated_at: string;
          booster_id: string;
          created_at: string;
          expires_at: string | null;
          id: string;
          is_active: boolean;
          payment_reference_id: string | null;
          payment_reference_type: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "user_boosters";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      purchase_ticket_bundle: {
        Args: {
          p_bundle_id: string;
          p_idempotency_key: string;
          p_user_id: string;
        };
        Returns: {
          created_at: string;
          id: string;
          quantity: number;
          source_id: string | null;
          source_type: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "lucky_draw_ticket_credits";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      purchase_vip_tier: {
        Args: {
          p_idempotency_key: string;
          p_user_id: string;
          p_vip_tier_id: string;
        };
        Returns: {
          auto_renew: boolean;
          created_at: string;
          expires_at: string | null;
          id: string;
          is_active: boolean;
          payment_reference_id: string | null;
          payment_reference_type: string | null;
          started_at: string;
          user_id: string;
          vip_tier_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "vip_memberships";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      record_guild_contribution: {
        Args: {
          p_contribution_points: number;
          p_source_reference_id?: string;
          p_source_type: string;
          p_user_id: string;
          p_wallet_transaction_id: string;
        };
        Returns: undefined;
      };
      redeem_secret_code: {
        Args: { p_code: string; p_idempotency_key: string; p_user_id: string };
        Returns: {
          chain_seq: number;
          created_at: string;
          current_hash: string;
          id: string;
          idempotency_key: string;
          previous_hash: string | null;
          reference_id: string | null;
          reference_type: string;
          reward_config_id: string;
          reward_pool_id: string | null;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "reward_claims";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      report_achievement_event: {
        Args: {
          p_mode?: string;
          p_requirement_type: string;
          p_user_id: string;
          p_value?: number;
        };
        Returns: undefined;
      };
      report_referee_onboarding_task_completion: {
        Args: { p_referee_id: string; p_task_code: string };
        Returns: undefined;
      };
      report_task_event: {
        Args: {
          p_increment?: number;
          p_requirement_type: string;
          p_user_id: string;
        };
        Returns: undefined;
      };
      request_withdrawal: {
        Args: {
          p_amount: number;
          p_currency: Database["public"]["Enums"]["currency_type"];
          p_destination_address: string;
          p_idempotency_key: string;
          p_network: string;
          p_user_id: string;
        };
        Returns: {
          amount: number;
          completed_at: string | null;
          currency: Database["public"]["Enums"]["currency_type"];
          destination_address: string;
          fee_amount: number;
          id: string;
          net_amount: number;
          network: string;
          rejection_reason: string | null;
          requested_at: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: Database["public"]["Enums"]["withdrawal_status"];
          tx_hash: string | null;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "withdrawal_requests";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      resolve_task_period: {
        Args: {
          p_frequency: Database["public"]["Enums"]["task_frequency"];
          p_task_created_at: string;
        };
        Returns: Record<string, unknown>;
      };
      reward_pool_deduct: {
        Args: {
          p_amount: number;
          p_created_by: string;
          p_idempotency_key: string;
          p_pool_id: string;
          p_reference_id: string;
          p_reference_type: string;
        };
        Returns: {
          amount: number;
          chain_seq: number;
          created_at: string;
          created_by: string | null;
          current_hash: string;
          direction: Database["public"]["Enums"]["ledger_direction"];
          id: string;
          pool_id: string;
          previous_hash: string | null;
          reference_id: string | null;
          reference_type: string;
        };
        SetofOptions: {
          from: "*";
          to: "reward_pool_transactions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      select_jackpot_winner: {
        Args: { p_idempotency_key: string; p_pool_id: string };
        Returns: {
          amount_won: number;
          draw_reference: string | null;
          id: string;
          pool_id: string;
          user_id: string;
          won_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "jackpot_winners";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      select_lucky_draw_winners: {
        Args: { p_event_id: string; p_idempotency_key: string };
        Returns: {
          drawn_at: string;
          entry_id: string | null;
          event_id: string;
          id: string;
          prize_id: string;
          user_id: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "lucky_draw_winners";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      settle_due_guild_wars: { Args: never; Returns: Json };
      settle_guild_war_prizes: {
        Args: { p_guild_war_id: string };
        Returns: Json;
      };
      show_limit: { Args: never; Returns: number };
      show_trgm: { Args: { "": string }; Returns: string[] };
      spin_wheel_spin: {
        Args: {
          p_idempotency_key: string;
          p_user_id: string;
          p_wheel_type: Database["public"]["Enums"]["spin_wheel_type"];
        };
        Returns: {
          amount: number;
          bonus_booster_name: string;
          bonus_lucky_draw_tickets: number;
          currency_type: Database["public"]["Enums"]["currency_type"];
          item_id: string;
          item_quantity: number;
          reward_config_id: string;
          reward_label: string;
          reward_type: Database["public"]["Enums"]["reward_type"];
          spin_history_id: string;
          winning_slot_color: string;
          winning_slot_icon: string;
          xp_amount: number;
        }[];
      };
      start_mining_session: {
        Args: { p_idempotency_key: string; p_user_id: string };
        Returns: {
          claimed_at: string | null;
          created_at: string;
          currency_snapshot: Database["public"]["Enums"]["currency_type"];
          ends_at: string;
          id: string;
          mining_config_id: string;
          rate_snapshot: number;
          started_at: string;
          status: Database["public"]["Enums"]["mining_session_status"];
          tier_code_snapshot: string;
          tokens_earned: number | null;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "mining_sessions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      start_monetag_reward_session: {
        Args: { p_user_id: string; p_zone_id: string };
        Returns: Json;
      };
      track_referral: {
        Args: { p_referee_id: string; p_referral_code: string };
        Returns: {
          created_at: string;
          id: string;
          is_validated: boolean;
          referee_id: string;
          referral_code_id: string | null;
          referrer_id: string;
          validated_at: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "referral_relationships";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      treasury_adjust_balance: {
        Args: {
          p_account_id: string;
          p_amount: number;
          p_created_by: string;
          p_direction: Database["public"]["Enums"]["ledger_direction"];
          p_idempotency_key: string;
          p_reference_id: string;
          p_reference_type: string;
        };
        Returns: {
          account_id: string;
          amount: number;
          chain_seq: number;
          created_at: string;
          created_by: string | null;
          current_hash: string;
          direction: Database["public"]["Enums"]["ledger_direction"];
          id: string;
          previous_hash: string | null;
          reference_id: string | null;
          reference_type: string;
        };
        SetofOptions: {
          from: "*";
          to: "treasury_transactions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      unequip_cosmetic: {
        Args: {
          p_slot: Database["public"]["Enums"]["cosmetic_slot"];
          p_user_id: string;
        };
        Returns: undefined;
      };
      validate_referral_and_grant_reward: {
        Args: { p_referee_id: string };
        Returns: {
          created_at: string;
          id: string;
          is_validated: boolean;
          referee_id: string;
          referral_code_id: string | null;
          referrer_id: string;
          validated_at: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "referral_relationships";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      verify_admin_email_password: {
        Args: { p_email: string; p_password: string };
        Returns: {
          admin_password_hash: string | null;
          created_at: string;
          created_by: string | null;
          email: string | null;
          id: string;
          is_active: boolean;
          last_login_at: string | null;
          password_reset_required: boolean;
          role_id: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "admin_users";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      verify_admin_password: {
        Args: { p_admin_id: string; p_password: string };
        Returns: boolean;
      };
      verify_ledger_chain: {
        Args: { p_table_name: string };
        Returns: {
          chain_seq: number;
          is_valid: boolean;
        }[];
      };
      wallet_adjust_balance: {
        Args: {
          p_amount: number;
          p_currency: Database["public"]["Enums"]["currency_type"];
          p_description: string;
          p_direction: Database["public"]["Enums"]["ledger_direction"];
          p_idempotency_key: string;
          p_reference_id: string;
          p_reference_type: string;
          p_user_id: string;
        };
        Returns: {
          amount: number;
          balance_after: number;
          chain_seq: number;
          created_at: string;
          created_by: string | null;
          currency: Database["public"]["Enums"]["currency_type"];
          current_hash: string;
          description: string | null;
          direction: Database["public"]["Enums"]["ledger_direction"];
          id: string;
          previous_hash: string | null;
          reference_id: string | null;
          reference_type: string;
          user_id: string;
          wallet_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "wallet_transactions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
    };
    Enums: {
      audit_actor_type: "user" | "admin" | "system";
      booster_effect_type:
        | "mining_rate"
        | "xp_rate"
        | "spin_luck"
        | "lucky_draw_ticket"
        | "reward_rate";
      cosmetic_slot:
        | "avatar_frame"
        | "badge_slot"
        | "profile_background"
        | "name_color"
        | "emote"
        | "title";
      currency_type: "points" | "tokens" | "usdt";
      deposit_status: "pending" | "confirmed" | "failed";
      draw_event_status: "upcoming" | "active" | "completed" | "cancelled";
      item_category:
        | "cosmetic"
        | "ticket"
        | "key"
        | "material"
        | "mystery_box"
        | "badge"
        | "other";
      jackpot_pool_status: "active" | "locked" | "distributed";
      leaderboard_metric:
        | "xp"
        | "paxi_balance"
        | "referrals"
        | "airdrop_points";
      ledger_direction: "credit" | "debit";
      mining_session_status: "active" | "claimed" | "expired" | "cancelled";
      notification_type:
        | "system"
        | "reward"
        | "admin"
        | "marketing"
        | "security";
      reward_type: "currency" | "item" | "xp";
      risk_level: "low" | "medium" | "high" | "critical";
      season_status: "upcoming" | "active" | "completed";
      session_status: "active" | "ended";
      spin_wheel_type: "normal" | "vip" | "seasonal";
      task_frequency: "daily" | "weekly" | "one_time" | "seasonal";
      trust_review_status:
        | "unreviewed"
        | "in_review"
        | "cleared"
        | "restricted"
        | "banned";
      withdrawal_status:
        | "pending"
        | "approved"
        | "processing"
        | "completed"
        | "rejected"
        | "cancelled";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      audit_actor_type: ["user", "admin", "system"],
      booster_effect_type: [
        "mining_rate",
        "xp_rate",
        "spin_luck",
        "lucky_draw_ticket",
        "reward_rate",
      ],
      cosmetic_slot: [
        "avatar_frame",
        "badge_slot",
        "profile_background",
        "name_color",
        "emote",
        "title",
      ],
      currency_type: ["points", "tokens", "usdt"],
      deposit_status: ["pending", "confirmed", "failed"],
      draw_event_status: ["upcoming", "active", "completed", "cancelled"],
      item_category: [
        "cosmetic",
        "ticket",
        "key",
        "material",
        "mystery_box",
        "badge",
        "other",
      ],
      jackpot_pool_status: ["active", "locked", "distributed"],
      leaderboard_metric: ["xp", "paxi_balance", "referrals", "airdrop_points"],
      ledger_direction: ["credit", "debit"],
      mining_session_status: ["active", "claimed", "expired", "cancelled"],
      notification_type: ["system", "reward", "admin", "marketing", "security"],
      reward_type: ["currency", "item", "xp"],
      risk_level: ["low", "medium", "high", "critical"],
      season_status: ["upcoming", "active", "completed"],
      session_status: ["active", "ended"],
      spin_wheel_type: ["normal", "vip", "seasonal"],
      task_frequency: ["daily", "weekly", "one_time", "seasonal"],
      trust_review_status: [
        "unreviewed",
        "in_review",
        "cleared",
        "restricted",
        "banned",
      ],
      withdrawal_status: [
        "pending",
        "approved",
        "processing",
        "completed",
        "rejected",
        "cancelled",
      ],
    },
  },
} as const;
