import type { JSX } from 'react';
import { Link } from 'react-router-dom';
import { useAuthStore } from '@stores/authStore';
import { useAdminStore } from '@stores/adminStore';

/**
 * PAXI - Diagnostic status page.
 *
 * Confirms the full Sprint 1+2 pipeline end-to-end: SDK init -> Telegram
 * auth -> RLS-scoped reads of profile/wallet/xp/vip/inventory/season.
 * This is intentionally plain - it will be replaced by the real
 * dashboard feature in a later sprint, not extended further here.
 */
export function FoundationStatusPage(): JSX.Element {
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const isAdminMode = useAdminStore((s) => s.isAdminMode);

  if (!bootstrap) {
    // AuthGate guarantees bootstrap is set before this page ever renders,
    // but keep a safe fallback rather than assume that invariant here too.
    return (
      <main className="flex h-full flex-col items-center justify-center bg-ink px-6 text-center">
        <p className="text-sm text-mist">No session data available.</p>
      </main>
    );
  }

  const { profile, wallet, xp, vip, inventorySummary, activeSeason } = bootstrap;

  return (
    <main className="flex h-full flex-col gap-6 overflow-y-auto bg-ink p-6">
      <header>
        <h1 className="font-display text-2xl font-semibold text-paper">
          Welcome, {profile.firstName ?? profile.telegramUsername ?? 'PAXI user'}
        </h1>
        <p className="mt-1 text-sm text-mist">
          {activeSeason ? activeSeason.name : 'No active season'}
        </p>
      </header>

      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-2xl bg-surface p-4">
          <dt className="text-mist">Points</dt>
          <dd className="mt-1 font-display text-lg text-gold">{wallet.balancePoints}</dd>
        </div>
        <div className="rounded-2xl bg-surface p-4">
          <dt className="text-mist">PAXI Tokens</dt>
          <dd className="mt-1 font-display text-lg text-gold">{wallet.balanceTokens}</dd>
        </div>
        <div className="rounded-2xl bg-surface p-4">
          <dt className="text-mist">USDT</dt>
          <dd className="mt-1 font-display text-lg text-gold">{wallet.balanceUsdt}</dd>
        </div>
        <div className="rounded-2xl bg-surface p-4">
          <dt className="text-mist">Level</dt>
          <dd className="mt-1 font-display text-lg text-paper">
            {xp.currentLevel}{' '}
            <span className="text-xs font-normal text-mist">({xp.currentXp} XP)</span>
          </dd>
        </div>
      </dl>

      <section className="rounded-2xl bg-surface p-4 text-sm">
        <h2 className="font-semibold text-paper">VIP status</h2>
        <p className="mt-1 text-mist">
          {vip.isActive ? `${vip.tierName} · expires ${vip.expiresAt}` : 'No active VIP membership'}
        </p>
      </section>

      <section className="rounded-2xl bg-surface p-4 text-sm">
        <h2 className="font-semibold text-paper">Inventory</h2>
        {inventorySummary.length === 0 ? (
          <p className="mt-1 text-mist">Empty</p>
        ) : (
          <ul className="mt-1 space-y-1 text-mist">
            {inventorySummary.map((entry) => (
              <li key={entry.category}>
                {entry.category}: {entry.itemCount} item(s), {entry.totalQuantity} total
              </li>
            ))}
          </ul>
        )}
      </section>

      <nav className="grid grid-cols-2 gap-3">
        <Link
          to="/mining"
          className="rounded-2xl bg-gold px-4 py-3 text-center text-sm font-semibold text-ink transition-transform duration-150 hover:brightness-105 active:scale-95"
        >
          Mining
        </Link>
        <Link
          to="/checkin"
          className="rounded-2xl bg-surface px-4 py-3 text-center text-sm font-semibold text-paper transition-transform duration-150 hover:brightness-110 active:scale-95"
        >
          Check-in
        </Link>
        <Link
          to="/tasks"
          className="rounded-2xl bg-surface px-4 py-3 text-center text-sm font-semibold text-paper transition-transform duration-150 hover:brightness-110 active:scale-95"
        >
          Tasks
        </Link>
        <Link
          to="/achievements"
          className="rounded-2xl bg-surface px-4 py-3 text-center text-sm font-semibold text-paper transition-transform duration-150 hover:brightness-110 active:scale-95"
        >
          Achievements
        </Link>
        <Link
          to="/level"
          className="col-span-2 rounded-2xl bg-surface px-4 py-3 text-center text-sm font-semibold text-paper transition-transform duration-150 hover:brightness-110 active:scale-95"
        >
          Level Progress
        </Link>
        {isAdminMode && (
          <Link
            to="/admin/dashboard"
            className="col-span-2 rounded-2xl bg-red-600 px-4 py-3 text-center text-sm font-semibold text-white transition-transform duration-150 hover:brightness-110 active:scale-95"
          >
            🛡 Admin Panel
          </Link>
        )}
      </nav>
    </main>
  );
}
