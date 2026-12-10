import { useState, useEffect } from 'react';
import { Card, CardContent, Button, Input, Select, Badge } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import { GlobalSettingsService } from '../../services/globalSettingsService';
import {
  listBroadcasts,
  createBroadcast,
  sendBroadcast,
  type AdminBroadcast,
} from '../../services/broadcastAdminService';

const AUDIENCE_OPTIONS = [
  { value: 'all', label: 'All Users' },
  { value: 'vip_only', label: 'VIP Members Only' },
];

const STATUS_BADGE: Record<string, any> = { draft: 'default', scheduled: 'info', sent: 'success', failed: 'danger' };

export default function NotificationsSection() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  const canEdit = useAdminStore((s) => s.hasPermission('settings', 'edit'));
  const [broadcasts, setBroadcasts] = useState<AdminBroadcast[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [messageBody, setMessageBody] = useState('');
  const [audience, setAudience] = useState<'all' | 'vip_only'>('all');
  const [isCreating, setIsCreating] = useState(false);

  // Announcement Ticker Management state
  const [tickerText, setTickerText] = useState('');
  const [tickerActive, setTickerActive] = useState(false);
  const [tickerLoaded, setTickerLoaded] = useState(false);
  const [tickerLoadError, setTickerLoadError] = useState<string | null>(null);
  const [isSavingTicker, setIsSavingTicker] = useState(false);
  const [tickerMessage, setTickerMessage] = useState<string | null>(null);

  const load = async () => {
    if (!sessionToken) return;
    setIsLoading(true);
    try {
      setBroadcasts(await listBroadcasts(sessionToken));
    } catch (err: any) {
      setError(err.message || 'Failed to load broadcasts');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    void load();
    void loadTicker();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken]);

  const loadTicker = async () => {
    setTickerLoaded(false);
    setTickerLoadError(null);
    if (!sessionToken) return;
    try {
      const setting = await GlobalSettingsService.getSetting('announcement_ticker');
      const loadError = GlobalSettingsService.getLastError();
      if (loadError) throw new Error(loadError);
      const value = setting?.value as { text?: unknown; active?: unknown } | undefined;
      setTickerText(typeof value?.text === 'string' ? value.text : '');
      setTickerActive(value?.active === true);
      setTickerLoaded(true);
    } catch (err: unknown) {
      setTickerLoadError(err instanceof Error ? err.message : 'Failed to load announcement ticker.');
    }
  };

  const handleCreate = async () => {
    if (!canEdit) return;
    if (!sessionToken || !title.trim() || !messageBody.trim()) {
      setError('Title and message are required.');
      return;
    }
    setIsCreating(true);
    setError(null);
    try {
      await createBroadcast(sessionToken, { title: title.trim(), body: messageBody.trim(), audience });
      setTitle('');
      setMessageBody('');
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to create broadcast');
    }
    setIsCreating(false);
  };

  const handleSaveTicker = async () => {
    if (!sessionToken || !canEdit || !tickerLoaded) return;
    setIsSavingTicker(true);
    setTickerMessage(null);
    setError(null);
    try {
      const saved = await GlobalSettingsService.updateSetting(
        'announcement_ticker',
        { text: tickerText.trim(), active: tickerActive },
        'In-app announcement ticker displayed on the player dashboard',
      );
      if (!saved) throw new Error('Announcement ticker could not be saved.');
      setTickerMessage('Announcement ticker updated successfully.');
    } catch (err: any) {
      setError(err.message || 'Failed to update announcement ticker');
    }
    setIsSavingTicker(false);
  };

  const handleSend = async (broadcast: AdminBroadcast) => {
    if (!sessionToken || !canEdit) return;
    if (!confirm(`Send "${broadcast.title}" to ${broadcast.audience === 'vip_only' ? 'VIP members' : 'all users'} now? This can't be undone.`)) return;
    setBusyId(broadcast.id);
    setError(null);
    setMessage(null);
    try {
      const result = await sendBroadcast(sessionToken, broadcast.id);
      setMessage(result);
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to send broadcast');
    }
    setBusyId(null);
  };

  return (
    <fieldset disabled={!canEdit} className="min-w-0 space-y-6">
      {!canEdit && <p className="text-sm text-mist">Read-only: settings.edit permission is required to save changes.</p>}
      <div>
        <h3 className="text-lg font-semibold text-white">📢 Notifications</h3>
        <p className="text-sm text-mist">
          Create a broadcast, review it, then send — it lands as a real notification for every
          matching user immediately. VIP-only broadcasts go to anyone with a currently active VIP
          membership.
        </p>
      </div>

      {error && <div className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>}
      {message && <div className="rounded-lg border border-green-700 bg-green-950/40 p-3 text-sm text-green-300">✅ {message}</div>}
      {tickerMessage && <div className="rounded-lg border border-green-700 bg-green-950/40 p-3 text-sm text-green-300">✅ {tickerMessage}</div>}

      {tickerLoadError && <p role="alert" className="text-sm text-red-300">Ticker configuration unavailable: {tickerLoadError}</p>}
      <fieldset disabled={!tickerLoaded} className="min-w-0">
      <Card variant="default" padding="md">
        <CardContent className="space-y-3">
          <h4 className="font-medium text-paper">⚡ Announcement Ticker Management</h4>
          <p className="text-xs text-mist">
            Manage the scrolling broadcast banner displayed at the top of the player dashboard.
            Blank fields are not proof of a persisted announcement.
          </p>
          <Input label="Ticker Text" placeholder="Enter announcement banner text..." value={tickerText} onChange={(e) => setTickerText(e.target.value)} />
          <div className="flex items-center space-x-3 pt-1">
            <input
              type="checkbox"
              id="tickerActiveToggle"
              checked={tickerActive}
              onChange={(e) => setTickerActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-700 bg-slate-900 text-violet focus:ring-violet"
            />
            <label htmlFor="tickerActiveToggle" className="text-sm font-medium text-paper">
              Show Ticker on Dashboard
            </label>
          </div>
          <Button variant="primary" fullWidth isLoading={isSavingTicker} onClick={handleSaveTicker}>
            Save Announcement Ticker
          </Button>
        </CardContent>
      </Card>
      </fieldset>

      <Card variant="default" padding="md">
        <CardContent className="space-y-3">
          <h4 className="font-medium text-paper">➕ New Broadcast</h4>
          <Input label="Title" placeholder="Season 0 Ending Soon!" value={title} onChange={(e) => setTitle(e.target.value)} />
          <div>
            <label className="mb-1 block text-sm font-medium text-paper">Message</label>
            <textarea
              className="w-full rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm text-paper"
              rows={3}
              placeholder="Season 0 wraps up in 3 days — make sure you've claimed everything!"
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
            />
          </div>
          <Select label="Audience" options={AUDIENCE_OPTIONS} value={audience} onChange={(e) => setAudience(e.target.value as any)} />
          <Button variant="primary" fullWidth isLoading={isCreating} onClick={handleCreate}>
            Save as Draft
          </Button>
        </CardContent>
      </Card>

      {isLoading ? (
        <p className="text-sm text-mist">Loading…</p>
      ) : (
        <div className="space-y-2">
          {broadcasts.map((b) => (
            <Card key={b.id} variant="default" padding="md">
              <CardContent className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-paper">{b.title}</p>
                    <p className="text-xs text-mist">{b.body}</p>
                    <p className="mt-1 text-[11px] text-mist">
                      {b.audience === 'vip_only' ? '👑 VIP only' : '👥 All users'} ·{' '}
                      {new Date(b.createdAt).toLocaleString()}
                      {b.sentAt && ` · sent ${new Date(b.sentAt).toLocaleString()}`}
                    </p>
                  </div>
                  <Badge variant={STATUS_BADGE[b.status]} size="sm">{b.status}</Badge>
                </div>
                {b.status === 'draft' && (
                  <Button variant="primary" size="sm" isLoading={busyId === b.id} onClick={() => handleSend(b)}>
                    🚀 Send Now
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
          {broadcasts.length === 0 && <p className="text-sm text-mist">No broadcasts yet.</p>}
        </div>
      )}
    </fieldset>
  );
}
