// Design: compact graphite operations panel. Gold identifies budget protection,
// blue is used for administrator action, and campaign status is explicit.
import { useEffect, useMemo, useState } from 'react';
import { Button, Card, CardContent, Input } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import { guildVipCampaignAdminService, type CampaignPool, type EligibleGuildWar, type GuildVipCampaign, type GuildVipCampaignDraft } from '../../services/guildVipCampaignAdminService';

const emptyDraft: GuildVipCampaignDraft = { guildWarId: '', rewardPoolId: '', name: '', description: '', isActive: false };

export default function GuildVipCampaignsSection() {
  const canEdit = useAdminStore((s) => s.hasPermission('reward_pools', 'edit'));
  const [campaigns, setCampaigns] = useState<GuildVipCampaign[]>([]);
  const [wars, setWars] = useState<EligibleGuildWar[]>([]);
  const [pools, setPools] = useState<CampaignPool[]>([]);
  const [draft, setDraft] = useState<GuildVipCampaignDraft>(emptyDraft);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const campaignPools = useMemo(() => pools.filter((pool) => pool.category === 'guild_vip_campaign' && pool.is_active && Number(pool.total_allocated) > Number(pool.total_distributed)), [pools]);
  const load = async () => {
    setLoading(true); setError(null);
    try {
      const catalogue = await guildVipCampaignAdminService.getCatalogue();
      setCampaigns(catalogue.campaigns); setWars(catalogue.wars); setPools(catalogue.pools);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load Guild/VIP campaigns.'); }
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);

  const submit = async () => {
    if (!canEdit) return;
    if (!draft.guildWarId || !draft.rewardPoolId || !draft.name.trim()) { setError('Select a Guild War, a dedicated campaign pool, and a campaign name.'); return; }
    setSaving(true); setError(null);
    try { await guildVipCampaignAdminService.upsert({ ...draft, name: draft.name.trim(), description: draft.description.trim() }); setDraft(emptyDraft); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Campaign could not be saved.'); }
    setSaving(false);
  };
  const toggle = async (campaign: GuildVipCampaign) => {
    if (!canEdit) return;
    setBusyId(campaign.id); setError(null);
    try { await guildVipCampaignAdminService.setActive(campaign.id, campaign.status !== 'active'); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Campaign status could not be changed.'); }
    setBusyId(null);
  };

  return <fieldset disabled={!canEdit} className="min-w-0 space-y-6">
    {!canEdit && <p className="text-sm text-mist">Read-only: reward_pools.edit permission is required to save changes.</p>}
    <div>
      <h3 className="text-lg font-semibold text-paper">Guild / VIP Campaigns</h3>
      <p className="mt-1 max-w-3xl text-sm leading-relaxed text-mist">A campaign distributes a dedicated funded pool to active VIP members who recorded positive, immutable Guild War contribution. It settles only after the linked Guild War settles; the browser never decides eligibility or sends rewards.</p>
    </div>
    {error && <div role="alert" className="rounded-xl border border-danger/45 bg-danger/10 p-3 text-sm text-danger">{error}</div>}
    <Card variant="default" padding="md"><CardContent className="space-y-4">
      <div className="rounded-lg border border-gold/20 bg-ink/70 p-3 text-xs leading-relaxed text-mist"><strong className="text-gold">Before creating a campaign:</strong> open <span className="text-paper">Reward Pools</span>, create a separate pool with category <code className="rounded bg-surface px-1 py-0.5 text-gold">guild_vip_campaign</code>, fund it, then select it below. The entire remaining allocation is split proportionally by eligible contribution after the War settles.</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs text-mist"><span>Guild War</span><select value={draft.guildWarId} onChange={(event) => setDraft((current) => ({ ...current, guildWarId: event.target.value }))} className="h-10 w-full rounded-lg border border-paper/15 bg-ink px-3 text-sm text-paper focus:border-gold/60 focus:outline-none"><option value="">Choose scheduled or active War</option>{wars.map((war) => <option key={war.id} value={war.id}>{war.week_start} — {war.status}</option>)}</select></label>
        <label className="space-y-1 text-xs text-mist"><span>Dedicated funded pool</span><select value={draft.rewardPoolId} onChange={(event) => setDraft((current) => ({ ...current, rewardPoolId: event.target.value }))} className="h-10 w-full rounded-lg border border-paper/15 bg-ink px-3 text-sm text-paper focus:border-gold/60 focus:outline-none"><option value="">Choose campaign pool</option>{campaignPools.map((pool) => <option key={pool.id} value={pool.id}>{pool.name} · {(Number(pool.total_allocated) - Number(pool.total_distributed)).toLocaleString()} {pool.currency} remaining</option>)}</select></label>
      </div>
      <Input label="Campaign name" value={draft.name} maxLength={96} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} placeholder="VIP Guild Contributors — Week 12" />
      <label className="block space-y-1 text-xs text-mist"><span>Description (optional)</span><textarea value={draft.description} maxLength={500} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} className="w-full rounded-lg border border-paper/15 bg-ink px-3 py-2 text-sm text-paper placeholder:text-mist/70 focus:border-gold/60 focus:outline-none" rows={3} placeholder="Describe the eligible War and VIP contributor reward." /></label>
      <label className="flex items-center gap-2 text-sm text-paper"><input type="checkbox" checked={draft.isActive} onChange={(event) => setDraft((current) => ({ ...current, isActive: event.target.checked }))} className="accent-gold" /> Activate after review</label>
      <Button variant="primary" fullWidth isLoading={saving} onClick={submit}>Save Campaign</Button>
    </CardContent></Card>
    <div className="space-y-3">
      <h4 className="text-sm font-semibold text-paper">Configured campaigns</h4>
      {loading ? <p className="text-sm text-mist">Loading campaign controls…</p> : campaigns.map((campaign) => <Card key={campaign.id} variant="default" padding="md"><CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-medium text-paper">{campaign.name}</p><p className="mt-1 text-xs text-mist">{campaign.guild_war?.week_start ?? 'Guild War'} · {campaign.reward_pool?.name ?? 'Dedicated pool'} · <span className={campaign.status === 'active' ? 'text-success' : campaign.status === 'settled' ? 'text-gold' : 'text-mist'}>{campaign.status}</span></p></div>{['draft', 'active'].includes(campaign.status) && <Button variant={campaign.status === 'active' ? 'secondary' : 'primary'} size="sm" isLoading={busyId === campaign.id} onClick={() => toggle(campaign)}>{campaign.status === 'active' ? 'Pause' : 'Activate'}</Button>}</CardContent></Card>)}
      {!loading && campaigns.length === 0 && <p className="text-sm text-mist">No Guild/VIP campaigns are configured.</p>}
    </div>
  </fieldset>;
}
