import { useState } from 'react';
import { Link } from 'react-router-dom';
import { hideGuide, readGuidePreference } from './guidePreference';

const steps = [
  { title: 'Find your next move', text: 'Your dashboard connects recorded activity to useful screens. Suggestions are shortcuts, not proof that a reward is payable.', path: '/dashboard', action: 'Explore dashboard' },
  { title: 'Understand timed mining', text: 'Mining here is a timed in-app rewards session, not blockchain mining. A browser countdown is an estimate; PAXI checks every start and claim on the server.', path: '/mining', action: 'Explore mining' },
  { title: 'Follow a task’s progress', text: 'Read the instructions, perform the action and use the required verification. Opening a link or uploading a screenshot does not complete a task. Evidence review, completion and reward claims are separate.', path: '/tasks', action: 'Explore tasks' },
  { title: 'Keep currencies separate', text: 'PTS are in-app points. PAXI and USDT balances are account records; they do not by themselves prove token ownership or an on-chain transfer. Check each feature’s terms and wallet transaction status.', path: '/wallet', action: 'Explore wallet' },
  { title: 'Recover a missed check-in', text: 'Before claiming today’s check-in, open Check-in. Recovery is only offered for an eligible missed previous day. Watch 3 ads one at a time, then tap Restore streak after PAXI confirms them. If you have already checked in after the gap, your new streak has started and the earlier day can no longer be restored. Recovery ads do not earn Points. You can use up to 4 recoveries each month.', path: '/checkin', action: 'Open check-in' },
];

function GuideSession({ ownerId, autoStart }: { ownerId: string; autoStart: boolean }) {
  const [preference] = useState(() => readGuidePreference(ownerId));
  const [open, setOpen] = useState(autoStart && !preference.hidden);
  const [persistent, setPersistent] = useState(preference.persistent);
  const [step, setStep] = useState(0);
  const close = () => { setPersistent(hideGuide(ownerId)); setOpen(false); };
  const current = steps[step]!;
  return (
    <section aria-label="Getting started with PAXI" className="mb-5 rounded-xl border border-violet/25 bg-surface p-4">
      {open ? <>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-paper">Getting started</h2>
          <button type="button" onClick={close} className="min-h-11 shrink-0 px-2 text-xs text-mist">Dismiss guide</button>
        </div>
        <p className="text-xs text-violet">Step {step + 1} of {steps.length}</p>
        <div aria-live="polite" aria-atomic="true" className="mt-3">
          <h3 className="text-sm font-semibold text-paper">{current.title}</h3>
          <p className="mt-2 text-xs leading-5 text-mist">{current.text}</p>
        </div>
        <Link to={current.path} className="mt-2 inline-flex min-h-11 items-center text-xs font-semibold text-gold">{current.action}</Link>
        <div className="mt-2 flex items-center justify-between gap-3">
          <button type="button" disabled={step === 0} onClick={() => setStep(value => Math.max(0, value - 1))} className="min-h-11 rounded-full border border-paper/15 px-4 text-xs text-paper disabled:opacity-40">Previous</button>
          <button type="button" onClick={() => step === steps.length - 1 ? close() : setStep(value => Math.min(steps.length - 1, value + 1))} className="min-h-11 rounded-full bg-gold px-5 text-xs font-semibold text-ink">{step === steps.length - 1 ? 'Finish guide' : 'Next'}</button>
        </div>
      </> : <div className="flex items-center justify-between gap-3">
        <div><h2 className="text-sm font-semibold text-paper">Getting started</h2><p className="mt-1 text-xs text-mist">A short guide to PAXI rewards, tasks and account features.</p></div>
        <button type="button" onClick={() => { setStep(0); setOpen(true); }} className="min-h-11 shrink-0 px-2 text-xs font-semibold text-gold">Replay tutorial</button>
      </div>}
      <p className="mt-2 text-xs leading-5 text-mist">{persistent ? 'Guide preferences stay with this account on this device. Replay any time from Profile.' : 'Storage is unavailable. Guide preferences last only in this app session.'}</p>
    </section>
  );
}

export function GettingStarted({ ownerId, autoStart = true }: { ownerId: string; autoStart?: boolean }) {
  // Reset steps/visibility synchronously when accounts switch, without a one-frame leak.
  return ownerId ? <GuideSession key={ownerId} ownerId={ownerId} autoStart={autoStart} /> : null;
}
