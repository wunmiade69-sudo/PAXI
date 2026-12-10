import { BrandFooter } from '@/shared/layouts/BrandFooter';

/** Presentation only: authentication owns readiness; never a fake progress %. */
export function PaxiLaunchScreen({ message }: { message: string }) {
  return (
    <main className="flex min-h-full flex-1 flex-col items-center justify-center bg-ink px-6 py-10 text-center" aria-busy="true">
      <div className="flex w-full max-w-sm flex-1 flex-col items-center justify-center">
        <div aria-hidden="true" className="flex h-20 w-20 items-center justify-center rounded-3xl border border-gold/35 bg-gold/5">
          <svg viewBox="0 0 48 48" fill="none" className="h-11 w-11 text-gold"><path d="M16 36V12h11a8 8 0 0 1 0 16H16m0-8h11" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </div>
        <h1 className="mt-6 font-display text-2xl font-semibold tracking-wide text-paper">PAXI</h1>
        <p className="mt-2 text-sm text-mist">Your daily journey, in one place.</p>
        <div className="mt-8 w-full rounded-2xl border border-paper/10 bg-surface px-4 py-4">
          <p className="text-sm font-medium text-paper" role="status" aria-live="polite">{message}</p>
          <p className="mt-2 text-xs leading-5 text-mist">Your account will open when it is ready.</p>
        </div>
      </div>
      <div className="mt-8 w-full max-w-sm"><BrandFooter /></div>
    </main>
  );
}
