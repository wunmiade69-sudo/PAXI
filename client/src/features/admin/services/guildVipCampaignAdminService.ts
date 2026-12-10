// Telegram-native graphite admin console: campaign creation is a controlled
// reward-pool linkage. Client inputs never carry eligibility, payout, or wallet amounts.
import { useAdminStore } from '@stores/adminStore';
import { callAdminFunction } from './adminFunctionClient';

export interface GuildVipCampaign {
  id: string;
  guild_war_id: string;
  reward_pool_id: string;
  name: string;
  description: string | null;
  status: 'draft' | 'active' | 'settled' | 'cancelled';
  settled_at: string | null;
  created_at: string;
  guild_war?: { id: string; week_start: string; week_end: string; status: string; settled_at: string | null } | null;
  reward_pool?: { id: string; name: string; category: string; currency: string; total_allocated: number; total_distributed: number; is_active: boolean } | null;
}

export interface EligibleGuildWar { id: string; season_id: string; week_start: string; week_end: string; status: 'scheduled' | 'active'; settled_at: string | null; seasons?: { name: string } | null; }
export interface CampaignPool { id: string; name: string; category: string; currency: string; season_id: string | null; total_allocated: number; total_distributed: number; is_active: boolean; }
export interface GuildVipCampaignDraft { id?: string; guildWarId: string; rewardPoolId: string; name: string; description: string; isActive: boolean; }

function token(): string {
  const sessionToken = useAdminStore.getState().sessionToken;
  if (!sessionToken) throw new Error('Administrator session is missing or expired. Reopen PAXI through Telegram and try again.');
  return sessionToken;
}

export const guildVipCampaignAdminService = {
  async getCatalogue(): Promise<{ campaigns: GuildVipCampaign[]; wars: EligibleGuildWar[]; pools: CampaignPool[] }> {
    const data = await callAdminFunction<{ campaigns?: GuildVipCampaign[]; wars?: EligibleGuildWar[]; pools?: CampaignPool[] }>('admin-guild-vip-campaigns', { sessionToken: token(), mode: 'list' });
    return { campaigns: data.campaigns ?? [], wars: data.wars ?? [], pools: data.pools ?? [] };
  },
  async upsert(campaign: GuildVipCampaignDraft): Promise<GuildVipCampaign> {
    const data = await callAdminFunction<{ campaign: GuildVipCampaign }>('admin-guild-vip-campaigns', { sessionToken: token(), mode: 'upsert', campaign });
    return data.campaign;
  },
  async setActive(campaignId: string, isActive: boolean): Promise<GuildVipCampaign> {
    const data = await callAdminFunction<{ campaign: GuildVipCampaign }>('admin-guild-vip-campaigns', { sessionToken: token(), mode: 'set_active', campaignId, isActive });
    return data.campaign;
  },
};
