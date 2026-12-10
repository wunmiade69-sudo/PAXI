// PAXI Admin Lucky Draw: dark operational surfaces, gold authority cues, and
// PAXI Telegram-native dark console: blue marks the current safe route, gold
// marks value and settlement consequence; unsaved prize edits never masquerade
// as server-confirmed configuration or settlement authority.
import { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, Button, Input, Select, Badge } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import {
  getLuckyDrawSettlementPreview,
  listLuckyDrawEvents,
  listLuckyDrawPrizeOptions,
  listTicketBundles,
  saveLuckyDrawEvent,
  saveLuckyDrawPrizes,
  saveTicketBundles,
  settleLuckyDraw,
  type AdminLuckyDrawEvent,
  type AdminLuckyDrawPrize,
  type AdminRewardConfigOption,
  type AdminRewardPoolOption,
  type AdminTicketBundle,
  type LuckyDrawSettlementPreview,
} from '../../services/luckyDrawAdminService';

const CURRENCY_OPTIONS = [
  { value: 'points', label: 'Points' },
  { value: 'tokens', label: 'PAXI Tokens' },
  { value: 'usdt', label: 'USDT (real money)' },
];

const STATUS_OPTIONS = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'active', label: 'Active' },
  { value: 'cancelled', label: 'Cancelled' },
];

const STATUS_BADGE: Record<string, 'info' | 'success' | 'warning' | 'danger' | 'default'> = {
  upcoming: 'info',
  active: 'success',
  completed: 'default',
  cancelled: 'danger',
};

function blankEvent(): AdminLuckyDrawEvent {
  const now = new Date();
  const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  return {
    id: null,
    name: '',
    entryCostAmount: 0.1,
    entryCurrency: 'usdt',
    maxEntriesPerUser: 10,
    startsAt: now.toISOString().slice(0, 16),
    endsAt: in24h.toISOString().slice(0, 16),
    status: 'upcoming',
    prizes: [],
  };
}

function blankBundle(): AdminTicketBundle {
  return { id: null, quantity: 1, priceAmount: 0.1, priceCurrency: 'usdt', isActive: true, sortOrder: 0 };
}

function availablePool(pool: AdminRewardPoolOption): number {
  return pool.totalAllocated - pool.totalDistributed;
}

function isCurrentLiveDraw(event: AdminLuckyDrawEvent, now = Date.now()): boolean {
  const startsAt = new Date(event.startsAt).getTime();
  const endsAt = new Date(event.endsAt).getTime();
  return event.status === 'active' && Number.isFinite(startsAt) && Number.isFinite(endsAt) && startsAt <= now && endsAt > now;
}

function drawTimingLabel(event: AdminLuckyDrawEvent, now = Date.now()): string {
  const startsAt = new Date(event.startsAt).getTime();
  const endsAt = new Date(event.endsAt).getTime();
  if (isCurrentLiveDraw(event, now)) return 'current live draw';
  if (event.status === 'active' && Number.isFinite(endsAt) && endsAt <= now) return 'ended active record';
  if (event.status === 'active' && Number.isFinite(startsAt) && startsAt > now) return 'scheduled active record';
  return event.status;
}

function prizeConfigurationKey(prizes: AdminLuckyDrawPrize[]): string {
  return JSON.stringify(prizes
    .map((prize) => ({
      id: prize.id ?? null,
      rank: prize.rank,
      rewardConfigId: prize.rewardConfigId,
      rewardPoolId: prize.rewardPoolId ?? null,
      quantityAvailable: prize.quantityAvailable,
      isActive: prize.isActive,
    }))
    .sort((left, right) => left.rank - right.rank));
}

export default function LuckyDrawSection() {
  const sessionToken = useAdminStore((state) => state.sessionToken);
  const canEdit = useAdminStore((state) => state.hasPermission('lucky_draw', 'manage'));
  const [events, setEvents] = useState<AdminLuckyDrawEvent[]>([]);
  const [bundles, setBundles] = useState<AdminTicketBundle[]>([]);
  const [rewardConfigs, setRewardConfigs] = useState<AdminRewardConfigOption[]>([]);
  const [rewardPools, setRewardPools] = useState<AdminRewardPoolOption[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [prizeDrafts, setPrizeDrafts] = useState<Record<string, AdminLuckyDrawPrize[]>>({});
  const [preview, setPreview] = useState<LuckyDrawSettlementPreview | null>(null);
  const [settlementConfirmation, setSettlementConfirmation] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [draftEvent, setDraftEvent] = useState<AdminLuckyDrawEvent>(blankEvent());
  const [draftBundle, setDraftBundle] = useState<AdminTicketBundle>(blankBundle());

  const load = async () => {
    if (!sessionToken) return;
    setIsLoading(true);
    try {
      const [loadedEvents, loadedBundles, options] = await Promise.all([
        listLuckyDrawEvents(sessionToken),
        listTicketBundles(sessionToken),
        listLuckyDrawPrizeOptions(sessionToken),
      ]);
      setEvents(loadedEvents);
      setBundles(loadedBundles);
      setRewardConfigs(options.rewardConfigs);
      setRewardPools(options.rewardPools);
      setSelectedEventId((current) => {
        const existingSelection = current ? loadedEvents.find((event) => event.id === current) : null;
        if (existingSelection) return existingSelection.id ?? '';
        const currentLive = loadedEvents.find((event) => isCurrentLiveDraw(event));
        return currentLive?.id ?? loadedEvents[0]?.id ?? '';
      });
      setPrizeDrafts((current) => {
        const next = { ...current };
        for (const event of loadedEvents) {
          if (event.id && !next[event.id]) next[event.id] = event.prizes;
        }
        return next;
      });
    } catch (loadError: any) {
      setError(loadError.message || 'Failed to load Lucky Draw administration data');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // The session token is the authenticated admin boundary for all requests.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken]);

  const selectedEvent = useMemo(
    () => events.find((event) => event.id === selectedEventId) ?? null,
    [events, selectedEventId],
  );
  const selectedPrizes = selectedEvent?.id ? (prizeDrafts[selectedEvent.id] ?? selectedEvent.prizes) : [];
  const currentLiveEvent = useMemo(() => events.find((event) => isCurrentLiveDraw(event)) ?? null, [events]);
  const selectedIsCurrentLive = selectedEvent ? isCurrentLiveDraw(selectedEvent) : false;
  const selectedIsExpiredActive = selectedEvent?.status === 'active' && new Date(selectedEvent.endsAt).getTime() <= Date.now();
  const prizeDraftIsUnsaved = selectedEvent
    ? prizeConfigurationKey(selectedPrizes) !== prizeConfigurationKey(selectedEvent.prizes)
    : false;
  const matchingRewardConfigs = rewardConfigs.filter(
    (reward) => reward.type === 'currency' && reward.currencyType === selectedEvent?.entryCurrency,
  );
  const matchingPools = rewardPools.filter((pool) => pool.currency === selectedEvent?.entryCurrency && pool.isActive);

  const handleSaveEvent = async (event: AdminLuckyDrawEvent) => {
    if (!sessionToken || !canEdit) return;
    if (!event.name.trim()) {
      setError('Draw name is required.');
      return;
    }
    setSavingKey(event.id ?? 'draft_event');
    setError(null);
    setNotice(null);
    try {
      const saved = await saveLuckyDrawEvent(sessionToken, {
        ...event,
        startsAt: new Date(event.startsAt).toISOString(),
        endsAt: new Date(event.endsAt).toISOString(),
      });
      if (!event.id && saved.id) setSelectedEventId(saved.id);
      await load();
      if (!event.id) setDraftEvent(blankEvent());
      setNotice('Draw configuration saved. Completed status is reserved for protected winner settlement.');
    } catch (saveError: any) {
      setError(saveError.message || 'Failed to save draw event');
    } finally {
      setSavingKey(null);
    }
  };

  const handleSaveBundles = async (list: AdminTicketBundle[], resetDraft?: boolean) => {
    if (!sessionToken || !canEdit) return;
    setSavingKey('bundles');
    setError(null);
    setNotice(null);
    try {
      const saved = await saveTicketBundles(sessionToken, list);
      setBundles(saved);
      if (resetDraft) setDraftBundle(blankBundle());
      setNotice('Ticket bundle configuration saved. A bundle creates ticket credits; redemption creates draw entries.');
    } catch (saveError: any) {
      setError(saveError.message || 'Failed to save ticket bundles');
    } finally {
      setSavingKey(null);
    }
  };

  const updatePrize = (index: number, patch: Partial<AdminLuckyDrawPrize>) => {
    if (!canEdit) return;
    if (!selectedEvent?.id) return;
    setPrizeDrafts((current) => ({
      ...current,
      [selectedEvent.id!]: (current[selectedEvent.id!] ?? selectedEvent.prizes).map((prize, prizeIndex) =>
        prizeIndex === index ? { ...prize, ...patch } : prize,
      ),
    }));
  };

  const addPrize = () => {
    if (!canEdit) return;
    const defaultRewardConfig = matchingRewardConfigs[0];
    const defaultPool = matchingPools[0];
    if (!selectedEvent?.id || !defaultRewardConfig || !defaultPool) {
      setError('Create an active reward configuration and fund an active pool in the same draw currency before adding a prize tier.');
      return;
    }
    const nextRank = Math.max(0, ...selectedPrizes.map((prize) => prize.rank)) + 1;
    const prize: AdminLuckyDrawPrize = {
      id: null,
      rank: nextRank,
      rewardConfigId: defaultRewardConfig.id,
      rewardPoolId: defaultPool.id,
      quantityAvailable: 1,
      isActive: true,
    };
    setPrizeDrafts((current) => ({ ...current, [selectedEvent.id!]: [...selectedPrizes, prize] }));
  };

  const handleSavePrizes = async () => {
    if (!sessionToken || !canEdit || !selectedEvent?.id) return;
    if (selectedPrizes.length === 0) {
      setError('Add at least one active prize tier before saving.');
      return;
    }
    setSavingKey('prizes');
    setError(null);
    setNotice(null);
    try {
      const saved = await saveLuckyDrawPrizes(sessionToken, selectedEvent.id, selectedPrizes);
      setPrizeDrafts((current) => ({ ...current, [selectedEvent.id!]: saved }));
      await load();
      setNotice('Prize tiers saved. Funding remains in the selected Reward Pool until a completed, confirmed settlement.');
      const freshPreview = await getLuckyDrawSettlementPreview(sessionToken, selectedEvent.id);
      setPreview(freshPreview);
    } catch (saveError: any) {
      setError(saveError.message || 'Failed to save prize tiers');
    } finally {
      setSavingKey(null);
    }
  };

  const handlePreview = async () => {
    if (!sessionToken || !selectedEvent?.id) return;
    setSavingKey('preview');
    setError(null);
    setNotice(null);
    try {
      const freshPreview = await getLuckyDrawSettlementPreview(sessionToken, selectedEvent.id);
      setPreview(freshPreview);
      setSettlementConfirmation('');
    } catch (previewError: any) {
      setError(previewError.message || 'Failed to prepare settlement preview');
    } finally {
      setSavingKey(null);
    }
  };

  const handleSettlement = async () => {
    if (!sessionToken || !canEdit || !selectedEvent?.id || !preview?.ready || !preview.canSettle) return;
    if (settlementConfirmation !== preview.confirmationText) {
      setError(`Type ${preview.confirmationText} exactly before selecting winners.`);
      return;
    }
    setSavingKey('settlement');
    setError(null);
    setNotice(null);
    try {
      const result = await settleLuckyDraw(sessionToken, selectedEvent.id, settlementConfirmation);
      setNotice(`${result.winnerCount} winner record${result.winnerCount === 1 ? '' : 's'} created through the canonical reward and ledger path.`);
      setPreview(null);
      setSettlementConfirmation('');
      await load();
    } catch (settleError: any) {
      setError(settleError.message || 'Lucky Draw settlement did not complete');
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h3 className="text-lg font-semibold text-white">Lucky Draw</h3>
        <p className="text-sm text-mist">
          Configure ticket-credit bundles, draw entry prices, funded prize tiers, and a preflight-only settlement review. Ticket checkout adds credits; direct checkout or credit redemption creates canonical entries.
        </p>
      </div>

      {error && <div role="alert" className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-emerald-700/60 bg-emerald-950/30 p-3 text-sm text-emerald-200">{notice}</div>}

      {!canEdit && <p className="text-sm text-mist">Read-only: lucky_draw.manage permission is required to configure or settle draws. Preflight remains available.</p>}
      <fieldset disabled={!canEdit} className="min-w-0">
      <Card variant="default" padding="md">
        <CardContent className="space-y-3">
          <h4 className="font-medium text-paper">Ticket bundles</h4>
          <p className="text-xs text-mist">Use a 1-ticket USDT bundle at 0.10 only when you intend players to receive a redeemable ticket credit rather than an immediate draw entry.</p>
          {isLoading ? <p className="text-sm text-mist">Loading…</p> : (
            <div className="space-y-2">
              {bundles.map((bundle, index) => (
                <div key={bundle.id ?? index} className="grid grid-cols-1 gap-2 rounded-lg border border-slate-700/60 bg-slate-900/40 p-3 sm:grid-cols-12 sm:items-end">
                  <div className="sm:col-span-3"><Input label="Quantity" type="number" value={bundle.quantity.toString()} onChange={(event) => setBundles((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, quantity: parseInt(event.target.value, 10) || 0 } : item))} /></div>
                  <div className="sm:col-span-3"><Input label="Price" type="number" step="0.01" value={bundle.priceAmount.toString()} onChange={(event) => setBundles((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, priceAmount: parseFloat(event.target.value) || 0 } : item))} /></div>
                  <div className="sm:col-span-3"><Select label="Currency" options={CURRENCY_OPTIONS} value={bundle.priceCurrency} onChange={(event) => setBundles((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, priceCurrency: event.target.value as AdminTicketBundle['priceCurrency'] } : item))} /></div>
                  <label className="sm:col-span-2 flex items-center gap-2 text-xs text-mist"><input type="checkbox" checked={bundle.isActive} onChange={(event) => setBundles((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, isActive: event.target.checked } : item))} /> Active</label>
                  <div className="sm:col-span-1"><Button variant="secondary" size="sm" isLoading={savingKey === 'bundles'} onClick={() => handleSaveBundles([bundle])}>Save</Button></div>
                </div>
              ))}
            </div>
          )}
          <div className="grid grid-cols-1 gap-2 border-t border-slate-700/60 pt-3 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-3"><Input label="Quantity" type="number" value={draftBundle.quantity.toString()} onChange={(event) => setDraftBundle((current) => ({ ...current, quantity: parseInt(event.target.value, 10) || 0 }))} /></div>
            <div className="sm:col-span-3"><Input label="Price" type="number" step="0.01" value={draftBundle.priceAmount.toString()} onChange={(event) => setDraftBundle((current) => ({ ...current, priceAmount: parseFloat(event.target.value) || 0 }))} /></div>
            <div className="sm:col-span-3"><Select label="Currency" options={CURRENCY_OPTIONS} value={draftBundle.priceCurrency} onChange={(event) => setDraftBundle((current) => ({ ...current, priceCurrency: event.target.value as AdminTicketBundle['priceCurrency'] }))} /></div>
            <div className="sm:col-span-3"><Button variant="primary" size="sm" fullWidth isLoading={savingKey === 'bundles'} onClick={() => handleSaveBundles([...bundles, draftBundle], true)}>Add bundle</Button></div>
          </div>
        </CardContent>
      </Card>

      </fieldset>
      <div>
        <h4 className="mb-2 font-medium text-paper">Draw events</h4>
        <fieldset disabled={!canEdit} className="min-w-0">
        <Card variant="default" padding="md">
          <CardContent className="space-y-3">
            <p className="text-sm text-paper/80">New draw event</p>
            <Input label="Name" placeholder="Weekly Jackpot Draw" value={draftEvent.name} onChange={(event) => setDraftEvent((current) => ({ ...current, name: event.target.value }))} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Input label="Entry cost" type="number" step="0.01" value={draftEvent.entryCostAmount.toString()} onChange={(event) => setDraftEvent((current) => ({ ...current, entryCostAmount: parseFloat(event.target.value) || 0 }))} />
              <Select label="Currency" options={CURRENCY_OPTIONS} value={draftEvent.entryCurrency} onChange={(event) => setDraftEvent((current) => ({ ...current, entryCurrency: event.target.value as AdminLuckyDrawEvent['entryCurrency'] }))} />
              <Input label="Max entries per user" type="number" value={draftEvent.maxEntriesPerUser?.toString() ?? ''} onChange={(event) => setDraftEvent((current) => ({ ...current, maxEntriesPerUser: event.target.value === '' ? null : parseInt(event.target.value, 10) }))} />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input label="Starts" type="datetime-local" value={draftEvent.startsAt} onChange={(event) => setDraftEvent((current) => ({ ...current, startsAt: event.target.value }))} />
              <Input label="Ends" type="datetime-local" value={draftEvent.endsAt} onChange={(event) => setDraftEvent((current) => ({ ...current, endsAt: event.target.value }))} />
            </div>
            <Button variant="primary" fullWidth isLoading={savingKey === 'draft_event'} onClick={() => handleSaveEvent(draftEvent)}>Create draw</Button>
          </CardContent>
        </Card>
        </fieldset>

        {isLoading ? <p className="mt-3 text-sm text-mist">Loading events…</p> : events.length === 0 ? <p className="mt-3 text-sm text-mist">No draw events yet — create one above.</p> : (
          <div className="mt-3 space-y-2">
            {events.map((event) => (
              <Card key={event.id} variant="default" padding="sm">
                <CardContent className="flex flex-wrap items-center justify-between gap-2">
                  <button type="button" onClick={() => { setSelectedEventId(event.id ?? ''); setPreview(null); setSettlementConfirmation(''); }} className="min-w-0 text-left">
                    <p className="font-medium text-paper">{event.name}</p>
                    <p className="text-xs text-mist">{event.entryCostAmount} {event.entryCurrency} / entry · {new Date(event.startsAt).toLocaleString()} → {new Date(event.endsAt).toLocaleString()} · {drawTimingLabel(event)}</p>
                  </button>
                  <fieldset disabled={!canEdit} className="flex min-w-0 items-center gap-2">
                    {event.status !== 'completed' && <Select options={STATUS_OPTIONS} value={event.status} onChange={(changeEvent) => setEvents((current) => current.map((item) => item.id === event.id ? { ...item, status: changeEvent.target.value as AdminLuckyDrawEvent['status'] } : item))} />}
                    {event.status !== 'completed' && <Button variant="secondary" size="sm" isLoading={savingKey === event.id} onClick={() => handleSaveEvent(events.find((item) => item.id === event.id)!)}>Save</Button>}
                    <Badge variant={STATUS_BADGE[event.status] ?? 'default'} size="sm">{event.status}</Badge>
                  </fieldset>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Card variant="default" padding="md" className="border-gold/25 bg-[linear-gradient(120deg,rgba(240,188,70,.08),transparent_40%)]">
        <CardContent className="space-y-4">
          <div>
            <h4 className="font-medium text-paper">Weekly prize pool and winner control</h4>
            <p className="mt-1 text-xs leading-relaxed text-mist">First create and fund a pool in the existing Reward Pools section. Return here to bind each currency prize tier to that active pool. Saving a tier does not debit or distribute the pool. Winner selection remains unavailable until the draw has ended and the server confirms every pool is funded.</p>
          </div>

          {events.length > 0 && <Select label="Selected draw" options={events.filter((event) => event.id).map((event) => ({ value: event.id!, label: `${event.name} · ${drawTimingLabel(event)}` }))} value={selectedEventId || currentLiveEvent?.id || events[0]?.id || 'no_event'} onChange={(event) => { setSelectedEventId(event.target.value); setPreview(null); setSettlementConfirmation(''); }} />}

          {!selectedEvent ? <p className="text-sm text-mist">Create a draw before configuring prize tiers.</p> : (
            <>
              <div className="rounded-lg border border-slate-700/70 bg-ink/40 p-3 text-xs text-mist">
                <span className="font-semibold text-gold">Selected currency:</span> {selectedEvent.entryCurrency.toUpperCase()}. Currency prizes must use an active pool in this same currency; the server rechecks available allocation immediately before it selects winners.
              </div>

              {selectedIsExpiredActive && currentLiveEvent && currentLiveEvent.id !== selectedEvent.id && (
                <div role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-100">
                  This selection ended on {new Date(selectedEvent.endsAt).toLocaleString()} and does not own the current live entries. Switch to <strong>{currentLiveEvent.name}</strong> to configure the draw with the confirmed entries shown to players.
                </div>
              )}

              {selectedIsCurrentLive && (
                <div role="status" className="rounded-lg border border-sky-400/30 bg-sky-500/10 p-3 text-sm text-sky-100">
                  Current live draw. Its preflight reads the same canonical entry aggregate displayed in the player experience.
                </div>
              )}

              <fieldset disabled={!canEdit} className="min-w-0">
              {selectedPrizes.length === 0 ? <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">No prize tiers are configured. The app correctly shows a 0 prize pool until you save at least one funded tier.</p> : (
                <div className="space-y-3">
                  {selectedPrizes.map((prize, index) => (
                    <div key={prize.id ?? `draft-${index}`} className="grid grid-cols-1 gap-3 rounded-lg border border-slate-700/60 bg-slate-900/35 p-3 md:grid-cols-12 md:items-end">
                      <div className="md:col-span-1"><Input label="Rank" type="number" value={prize.rank.toString()} onChange={(event) => updatePrize(index, { rank: parseInt(event.target.value, 10) || 0 })} /></div>
                      <div className="md:col-span-4"><Select label="Currency reward" options={matchingRewardConfigs.map((reward) => ({ value: reward.id, label: `${reward.label} · ${reward.amount ?? 0} ${reward.currencyType?.toUpperCase() ?? ''}` }))} value={prize.rewardConfigId} onChange={(event) => updatePrize(index, { rewardConfigId: event.target.value })} /></div>
                      <div className="md:col-span-4"><Select label="Funded pool" options={matchingPools.map((pool) => ({ value: pool.id, label: `${pool.name} · ${availablePool(pool)} ${pool.currency.toUpperCase()} available` }))} value={prize.rewardPoolId ?? 'no_pool'} onChange={(event) => updatePrize(index, { rewardPoolId: event.target.value === 'no_pool' ? null : event.target.value })} /></div>
                      <div className="md:col-span-2"><Input label="Winner slots" type="number" value={prize.quantityAvailable.toString()} onChange={(event) => updatePrize(index, { quantityAvailable: parseInt(event.target.value, 10) || 0 })} /></div>
                      <label className="md:col-span-1 flex items-center gap-2 pb-2 text-xs text-mist"><input type="checkbox" checked={prize.isActive} onChange={(event) => updatePrize(index, { isActive: event.target.checked })} />Active</label>
                    </div>
                  ))}
                </div>
              )}

              </fieldset>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={addPrize} disabled={!canEdit || matchingRewardConfigs.length === 0 || matchingPools.length === 0}>Add prize tier</Button>
                <Button variant="primary" size="sm" isLoading={savingKey === 'prizes'} onClick={handleSavePrizes} disabled={!canEdit || selectedPrizes.length === 0}>Save funded tiers</Button>
                <Button variant="secondary" size="sm" isLoading={savingKey === 'preview'} onClick={handlePreview} disabled={prizeDraftIsUnsaved}>Run settlement preflight</Button>
              </div>

              {prizeDraftIsUnsaved && (
                <p className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-100">
                  Prize-tier changes are only local until you select <strong>Save funded tiers</strong>. Preflight is disabled so it cannot evaluate an older server configuration while the form shows a different pool.
                </p>
              )}

              {preview && (
                <div className={`rounded-lg border p-4 ${preview.ready ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-amber-500/35 bg-amber-500/10'}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-paper">Settlement preflight</p>
                    <Badge variant={preview.ready ? 'success' : 'warning'} size="sm">{preview.ready ? 'ready for confirmed settlement' : 'not ready'}</Badge>
                  </div>
                  <p className="mt-2 text-xs text-mist">{preview.totalEntries} confirmed entries · {preview.prizeCount} active prize tier{preview.prizeCount === 1 ? '' : 's'} · {preview.winnerSlots} winner slot{preview.winnerSlots === 1 ? '' : 's'}</p>
                  {preview.poolRequirements.map((requirement) => <p key={requirement.poolId} className="mt-1 text-xs text-mist">{requirement.name}: {requirement.required} required / {requirement.available} available {requirement.currency.toUpperCase()}</p>)}
                  {!preview.ready && <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-amber-100">{preview.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
                  {canEdit && preview.ready && preview.canSettle && (
                    <div className="mt-4 border-t border-emerald-400/20 pt-4">
                      <p className="text-xs leading-relaxed text-emerald-100">This action selects weighted winners, marks the ended draw completed, deducts each configured pool through the canonical ledger, and credits the selected winners once. It cannot be undone from this screen.</p>
                      <Input label={`Type ${preview.confirmationText} to authorize`} value={settlementConfirmation} onChange={(event) => setSettlementConfirmation(event.target.value)} />
                      <Button className="mt-3" variant="danger" size="sm" isLoading={savingKey === 'settlement'} disabled={settlementConfirmation !== preview.confirmationText} onClick={handleSettlement}>Select winners and credit payouts</Button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
