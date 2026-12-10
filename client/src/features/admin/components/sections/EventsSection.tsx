import { useEffect, useState } from 'react';
import { Card, CardContent, Button, Input, Select, Badge } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import { listEvents, createEvent, setEventActive, type AdminEvent, type EventEffectType } from '../../services/eventsAdminService';

const EFFECT_OPTIONS: { value: EventEffectType; label: string }[] = [
  { value: 'xp_rate', label: '⚡ XP Rate' },
  { value: 'mining_rate', label: '⛏️ Mining Rate' },
  { value: 'spin_luck', label: '🍀 Spin Luck' },
  { value: 'reward_rate', label: '🎁 General Reward Rate' },
];

function isRunning(e: AdminEvent): boolean {
  const now = Date.now();
  return e.isActive && new Date(e.startsAt).getTime() <= now && now <= new Date(e.endsAt).getTime();
}

function blankForm() {
  const now = new Date();
  const in2days = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
  return {
    name: '',
    description: '',
    effectType: 'xp_rate' as EventEffectType,
    multiplierValue: 2,
    startsAt: now.toISOString().slice(0, 16),
    endsAt: in2days.toISOString().slice(0, 16),
  };
}

export default function EventsSection() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  const canEdit = useAdminStore((s) => s.hasPermission('settings', 'edit'));
  const [events, setEvents] = useState<AdminEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [form, setForm] = useState(blankForm());
  const [isCreating, setIsCreating] = useState(false);

  const load = async () => {
    if (!sessionToken) return;
    setIsLoading(true);
    try {
      setEvents(await listEvents(sessionToken));
    } catch (err: any) {
      setError(err.message || 'Failed to load events');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken]);

  const handleCreate = async () => {
    if (!canEdit) return;
    if (!sessionToken || !form.name.trim()) {
      setError('Event name is required.');
      return;
    }
    setIsCreating(true);
    setError(null);
    try {
      await createEvent(sessionToken, {
        ...form,
        startsAt: new Date(form.startsAt).toISOString(),
        endsAt: new Date(form.endsAt).toISOString(),
      });
      setForm(blankForm());
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to create event');
    }
    setIsCreating(false);
  };

  const handleToggle = async (event: AdminEvent) => {
    if (!sessionToken || !canEdit) return;
    setBusyId(event.id);
    setError(null);
    try {
      await setEventActive(sessionToken, event.id, !event.isActive);
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to update event');
    }
    setBusyId(null);
  };

  return (
    <fieldset disabled={!canEdit} className="min-w-0 space-y-6">
      {!canEdit && <p className="text-sm text-mist">Read-only: settings.edit permission is required to save changes.</p>}
      <div>
        <h3 className="text-lg font-semibold text-white">🎉 Events</h3>
        <p className="text-sm text-mist">
          Time-boxed global boosts (e.g. "2x XP Weekend") — apply to every user automatically
          during the window, no purchase needed. Stacks multiplicatively with a user's own
          boosters. Covers XP/Mining/Spin-luck/General-reward rates; Referral and Ticket-rate
          events aren't wired yet (see note in the migration).
        </p>
      </div>

      {error && <div className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>}

      <Card variant="default" padding="md">
        <CardContent className="space-y-3">
          <h4 className="font-medium text-paper">➕ New Event</h4>
          <Input label="Name" placeholder="2x XP Weekend" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          <Input label="Description (optional)" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select label="Effect" options={EFFECT_OPTIONS} value={form.effectType} onChange={(e) => setForm((f) => ({ ...f, effectType: e.target.value as EventEffectType }))} />
            <Input label="Multiplier (e.g. 2 = 2x)" type="number" step="0.1" value={form.multiplierValue.toString()} onChange={(e) => setForm((f) => ({ ...f, multiplierValue: parseFloat(e.target.value) || 1 }))} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Starts" type="datetime-local" value={form.startsAt} onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))} />
            <Input label="Ends" type="datetime-local" value={form.endsAt} onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))} />
          </div>
          <Button variant="primary" fullWidth isLoading={isCreating} onClick={handleCreate}>
            🚀 Create Event
          </Button>
        </CardContent>
      </Card>

      {isLoading ? (
        <p className="text-sm text-mist">Loading…</p>
      ) : (
        <div className="space-y-2">
          {events.map((event) => (
            <Card key={event.id} variant="default" padding="md">
              <CardContent className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-paper">{event.name}</p>
                  <p className="text-xs text-mist">
                    {EFFECT_OPTIONS.find((o) => o.value === event.effectType)?.label} · {event.multiplierValue}x
                  </p>
                  <p className="text-[11px] text-mist">
                    {new Date(event.startsAt).toLocaleString()} → {new Date(event.endsAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {isRunning(event) && <Badge variant="success" size="sm">🔴 Live</Badge>}
                  <Button variant="secondary" size="sm" isLoading={busyId === event.id} onClick={() => handleToggle(event)}>
                    {event.isActive ? 'Disable' : 'Enable'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
          {events.length === 0 && <p className="text-sm text-mist">No events yet.</p>}
        </div>
      )}
    </fieldset>
  );
}
