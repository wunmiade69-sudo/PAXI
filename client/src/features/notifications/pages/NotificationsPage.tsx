import type { JSX } from 'react';
import NotificationList from '../components/NotificationList';

export function NotificationsPage(): JSX.Element {
  return (
    <main className="flex h-full flex-col gap-6 overflow-y-auto bg-ink p-6">
      <header>
        <h1 className="font-display text-2xl font-semibold text-paper">
          Your Notifications
        </h1>
        <p className="mt-1 text-sm text-mist">
          Stay up-to-date with the latest PAXI news and updates.
        </p>
      </header>
      <NotificationList />
    </main>
  );
}
