import { useEffect, useRef, useState, type JSX } from 'react';
// Telegram-native dark console: administrator access presents identity, permission,
// consequence, and safe action in that order; Telegram and server roles stay authoritative.
import { useNavigate } from 'react-router-dom';
import { useAdminStore } from '@stores/adminStore';
import { authenticateAsAdmin, AdminAuthError } from '../services/adminAuthService';
import { getTelegramInitDataRaw } from '@lib/telegram/telegramClient';

export function AdminAuthPage(): JSX.Element {
  const navigate = useNavigate();
  const { setAdminSession, setError } = useAdminStore();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setLocalError] = useState<string | null>(null);
  const autoVerificationStarted = useRef(false);
  const hasTelegramContext = !!getTelegramInitDataRaw();

  const handleAuthError = (err: unknown) => {
    const message = err instanceof AdminAuthError
      ? err.message
      : err instanceof Error
        ? err.message
        : 'Administrator verification could not be completed.';
    setLocalError(message);
    setError(message);
  };

  const verifyTrustedTelegramAdmin = async () => {
    setIsLoading(true);
    setLocalError(null);

    try {
      const initData = getTelegramInitDataRaw();
      if (!initData) {
        throw new Error('Open the PAXI Mini App in Telegram to verify administrator access.');
      }

      const response = await authenticateAsAdmin(initData);
      if (!response.isAdmin) {
        setLocalError('Your Telegram account is not authorized for the admin panel.');
        return;
      }

      setAdminSession(response);
      navigate('/admin/dashboard', { replace: true });
    } catch (err) {
      handleAuthError(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!hasTelegramContext || autoVerificationStarted.current) return;
    autoVerificationStarted.current = true;
    void verifyTrustedTelegramAdmin();
  // `verifyTrustedTelegramAdmin` reads current Telegram context/store actions; retry uses the same path.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasTelegramContext]);

  const handleTelegramLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    await verifyTrustedTelegramAdmin();
  };

  return (
    <div className="relative flex min-h-screen items-start justify-center overflow-hidden bg-[#060b12] px-4 py-8 text-slate-100 sm:pt-12 lg:items-center">
      <div className="pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" style={{ backgroundImage: 'radial-gradient(rgba(126, 148, 182, 0.18) 0.7px, transparent 0.7px)', backgroundSize: '15px 15px' }} />
      <div className="pointer-events-none absolute -left-28 top-12 h-64 w-64 rounded-full bg-blue-600/10 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[#2AABEE]/45" aria-hidden="true" />

      <main className="relative w-full max-w-md overflow-hidden rounded-2xl border border-[#49627b]/55 bg-[radial-gradient(circle_at_80%_0%,rgba(42,171,238,0.09),transparent_31%),linear-gradient(150deg,rgba(18,30,45,0.98),rgba(10,17,27,0.98))] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.035)] sm:p-6">
        <div className="absolute left-0 top-0 h-full w-1 bg-gradient-to-b from-[#2AABEE] via-[#2AABEE] to-[#274b66]" aria-hidden="true" />
        <header className="mb-5 flex items-start gap-3 border-b border-[#49627b]/40 pb-4">
          <div className="relative grid h-13 w-13 shrink-0 place-items-center rounded-full border border-[#2AABEE]/65 bg-[#080f18] shadow-[inset_0_0_18px_rgba(42,171,238,0.1),0_0_0_4px_rgba(42,171,238,0.045)]">
            <svg viewBox="0 0 48 48" className="h-9 w-9" aria-label="PAXI control mark" role="img">
              <path d="M14 37a17.4 17.4 0 0 1-3-9.9C11 18.2 18.2 11 27.1 11c4.4 0 8.3 1.7 11.1 4.8" fill="none" stroke="#2AABEE" strokeLinecap="round" strokeWidth="3" />
              <path d="M37.3 15.8a17 17 0 0 1 2.7 9.3c0 8.9-7.2 16.1-16.1 16.1-2 0-3.9-.4-5.6-1" fill="none" stroke="#F5C451" strokeLinecap="round" strokeWidth="3" />
              <path d="M19 35V17h5.2a5.2 5.2 0 0 1 0 10.4H19m5.2-5.2 5.5 12.8" fill="none" stroke="#EAF7FF" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" />
            </svg>
            <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-[#0d1520] bg-[#F5C451]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span aria-label="PAXI Control" className="font-display flex text-[12px] font-bold uppercase tracking-[0.2em] text-white"><span>P</span><span className="relative text-[#9bdafa]"><span className="relative z-10">A</span><span aria-hidden="true" className="absolute left-[0.15em] top-[0.52em] h-px w-[0.54em] -rotate-[12deg] bg-[#0d1520]" /></span><span className="text-[#F5C451]">X</span><span>I</span><span className="ml-2 text-[8px] font-semibold tracking-[0.2em] text-[#9bdafa]">CONTROL</span></span>
              <span className="rounded-full border border-[#F5C451]/25 bg-[#F5C451]/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-[#F5C451]">Permission gated</span>
            </div>
            <h1 className="font-display mt-1 text-2xl font-semibold tracking-[-0.025em] text-white">Control access</h1>
            <p className="mt-1 text-sm leading-5 text-slate-400">Treasury review, operational settings, and sensitive actions require an active Telegram administrator session.</p>
          </div>
        </header>

        <div className="mb-4 grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-[#49627b]/30 bg-[#49627b]/20">
          <div className="bg-[#080f18]/90 px-3 py-2.5"><p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-500">Identity</p><p className="mt-1 text-[11px] font-semibold text-[#9bdafa]">Telegram</p></div>
          <div className="bg-[#080f18]/90 px-3 py-2.5"><p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-500">Scope</p><p className="mt-1 text-[11px] font-semibold text-[#F5C451]">Treasury</p></div>
          <div className="bg-[#080f18]/90 px-3 py-2.5"><p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-500">State</p><p className="mt-1 text-[11px] font-semibold text-[#9bdafa]">Locked</p></div>
        </div>

        {hasTelegramContext ? (
          <form onSubmit={handleTelegramLogin} className="space-y-4">
            <div className="rounded-2xl border border-blue-400/20 bg-blue-400/[0.055] p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-blue-200">
                <span className="h-2 w-2 rounded-full bg-blue-400" /> Identity check
              </div>
              <p className="mt-2 text-sm leading-5 text-slate-300">PAXI will verify your signed Telegram identity, then the server will confirm your current administrator role.</p>
            </div>

            {error && (
              <div role="alert" className="rounded-2xl border border-red-400/35 bg-red-500/10 p-3 text-sm leading-5 text-red-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full rounded-2xl bg-[#1574e8] px-4 py-3.5 text-sm font-extrabold text-white shadow-[0_10px_24px_rgba(21,116,232,0.22)] transition hover:bg-[#2a83ec] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoading ? 'Checking administrator access…' : 'Verify administrator access'}
            </button>
          </form>
        ) : (
          <div className="overflow-hidden rounded-xl border border-blue-400/20 bg-[#080f18]/90 text-sm leading-6 text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.02)]">
            <div className="flex gap-3 border-b border-[#49627b]/30 px-3.5 py-3"><span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#2AABEE]" aria-hidden="true" /><div><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-blue-200">Identity requirement</p><p className="mt-1">Open the PAXI Mini App from Telegram with the administrator identity assigned to this console.</p></div></div>
            <div className="flex gap-3 border-b border-[#49627b]/30 px-3.5 py-3"><span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#F5C451]" aria-hidden="true" /><div><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#F5C451]">Treasury consequence</p><p className="mt-1">Reward pools, prize settlement, and campaign controls remain unavailable to browser-only and password sessions.</p></div></div>
            <div className="flex items-center gap-3 px-3.5 py-3"><span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md border border-[#2AABEE]/30 bg-[#2AABEE]/10 text-xs text-[#9bdafa]" aria-hidden="true">→</span><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-blue-200">Safe next action · Open PAXI in Telegram</p></div>
            {error && <p role="alert" className="mt-3 text-red-300">{error}</p>}
          </div>
        )}

        <div className="mt-5 border-t border-[#49627b]/40 pt-4">
          <button
            onClick={() => navigate('/')}
            className="w-full rounded-xl bg-[#2AABEE] px-4 py-2.5 text-center text-sm font-bold text-[#07111a] shadow-[0_10px_24px_rgba(42,171,238,0.16)] transition hover:bg-[#5bc4f4] active:scale-[0.98]"
          >
            Return to PAXI
          </button>
        </div>
      </main>
    </div>
  );
}
