import type { RewardSessionStart, RewardSessionStatus } from './adRewardService';

export interface RewardedAdView {
  phase: 'idle' | 'preparing' | 'playing' | 'verifying' | 'pending' | 'success' | 'error';
  rewardAmount: number | null;
  rewardCurrency: string | null;
  message: string | null;
}
export const initialRewardedAdView: RewardedAdView = {
  phase: 'idle', rewardAmount: null, rewardCurrency: null, message: null,
};
interface Dependencies {
  prepare?: () => Promise<void>;
  start: () => Promise<RewardSessionStart>;
  read: (trackingId: string) => Promise<RewardSessionStatus>;
  show: (trackingId: string, requestVar: string, canPresent: () => boolean) => Promise<unknown>;
  refreshWallet: () => Promise<unknown>;
  isCurrent: () => boolean;
  wait?: (milliseconds: number, signal: AbortSignal) => Promise<void>;
}

function wait(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new Error('Cancelled')); return; }
    const cancel = () => { clearTimeout(timer); reject(new Error('Cancelled')); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', cancel); resolve(); }, milliseconds);
    signal.addEventListener('abort', cancel, { once: true });
  });
}

/** Sequential bounded status reads. Only watch() can open an ad, exactly once per click. */
export function createRewardedAdFlow(deps: Dependencies, onChange: (view: RewardedAdView) => void) {
  let view = { ...initialRewardedAdView };
  let busy = false;
  let trackingId: string | null = null;
  let disposed = false;
  const controller = new AbortController();
  const current = () => !disposed && deps.isCurrent();
  const emit = (next: Partial<RewardedAdView>) => {
    if (!current()) return;
    view = { ...view, ...next };
    onChange(view);
  };

  async function readStatus(): Promise<boolean> {
    if (!trackingId || !current()) return true;
    const result = await deps.read(trackingId);
    if (!current()) return true;
    if (result.status === 'granted') {
      trackingId = null;
      emit({ phase: 'success', rewardAmount: result.rewardAmount, rewardCurrency: result.rewardCurrency, message: null });
      try { await deps.refreshWallet(); }
      catch { emit({ message: 'Reward confirmed. Your wallet display is still updating; do not watch another ad to refresh it.' }); }
      return true;
    }
    if (result.status === 'non_valued' || result.status === 'expired') {
      trackingId = null;
      emit({ phase: 'error', message: 'This view was not eligible for a reward. You can choose to try again later.' });
      return true;
    }
    return false;
  }

  async function verify() {
    emit({ phase: 'verifying' });
    // Verification never starts an ad. A pending result receives at most 36
    // sequential reads; errors stop immediately and require a manual check.
    for (let attempt = 0; attempt < 36 && current(); attempt += 1) {
      await (deps.wait ?? wait)(attempt < 6 ? 2_000 : 5_000, controller.signal);
      if (!current() || await readStatus()) return;
      if (attempt === 5) emit({ phase: 'verifying', message: 'The provider has not confirmed this view yet. No new ad will open automatically.' });
    }
    emit({ phase: 'pending', message: 'Automatic status checks have stopped. Check this view manually before requesting another ad.' });
  }

  return {
    async watch() {
      if (busy || trackingId || !current() || view.phase === 'success') return;
      busy = true; // Synchronous, including repeated clicks before React renders.
      emit({ phase: 'preparing', message: null, rewardAmount: null, rewardCurrency: null });
      try {
        // Fail a blocked/missing SDK before creating a server session. Loading
        // the script does not show an ad or prove an eligible view.
        if (deps.prepare) await deps.prepare();
        if (!current()) return;
        const session = await deps.start();
        if (!current()) return;
        trackingId = session.trackingId;
        emit({ phase: 'playing', rewardAmount: session.rewardAmount, rewardCurrency: session.rewardCurrency });
        await deps.show(session.trackingId, session.requestVar, current);
        if (!current()) return;
        // SDK completion, closure and callback payloads are not reward evidence.
        await verify();
      } catch (error) {
        emit({ phase: trackingId ? 'pending' : 'error', message: trackingId
          ? 'The ad did not load or its confirmation was delayed. No reward is confirmed yet. Check this session’s status; no new ad will open automatically.'
          : error instanceof Error && error.message.startsWith('Ads could not load.')
            ? error.message
            : 'An ad session could not be confirmed. Check your connection and daily eligibility, then try again later. No ad will open automatically.' });
      } finally { busy = false; }
    },
    async checkStatus() {
      if (busy || !trackingId || !current()) return;
      busy = true;
      emit({ phase: 'verifying', message: null });
      try {
        if (!await readStatus()) emit({ phase: 'pending', message: 'Still awaiting provider confirmation. No new ad was opened.' });
      } catch { emit({ phase: 'pending', message: 'Status is unavailable. Try a manual check later; do not start another ad to refresh it.' }); }
      finally { busy = false; }
    },
    reset() {
      if (!current() || busy || trackingId || view.phase !== 'success') return;
      emit({ ...initialRewardedAdView }); // Never launches a new view.
    },
    dispose() { disposed = true; controller.abort(); },
  };
}
