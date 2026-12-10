import { useEffect, useState, type JSX } from 'react';
import { useAuthStore } from '@stores/authStore';
import { getUserNotifications, markNotificationAsRead, markAllNotificationsAsRead } from '../services/notificationService';
import type { UserNotification } from '../types/notification.types';
import { SkeletonLoader, EmptyState, Button } from '@/shared/components/ui';
import { haptics } from '@/lib/telegram/telegramClient';

export default function NotificationList(): JSX.Element {
  const userId = useAuthStore((state) => state.bootstrap?.profile.id);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isMarking, setIsMarking] = useState(false);

  const fetchNotifications = async () => {
    if (!userId) { setNotifications([]); setIsLoading(false); return; }
    setIsLoading(true);
    setError(null);
    try {
      const fetchedNotifications = await getUserNotifications(userId);
      setNotifications(fetchedNotifications);
    } catch (err) {
      setError('Failed to load notifications.');
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchNotifications();
  }, [userId]);

  const handleMarkAsRead = async (notificationId: string) => {
    if (isMarking) return;
    setIsMarking(true);
    try {
      await markNotificationAsRead(notificationId);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, is_read: true } : n))
      );
    } catch (err) {
      setError('Failed to mark notification as read.');
      console.error(err);
    } finally {
      setIsMarking(false);
    }
  };

  const handleMarkAllAsRead = async () => {
    if (!userId || isMarking) return;
    setIsMarking(true);
    try {
      await markAllNotificationsAsRead(userId);
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch (err) {
      setError('Failed to mark all notifications as read.');
      console.error(err);
    } finally {
      setIsMarking(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonLoader count={3} variant="card" height="h-32" />
      </div>
    );
  }

  if (error) {
    return (
      <EmptyState
        title="Oops!"
        description={error}
        icon="⚠️"
        action={{
          label: 'Retry',
          onClick: () => {
            haptics.impact('light');
            void fetchNotifications();
          },
        }}
      />
    );
  }

  if (notifications.length === 0) {
    return (
      <EmptyState
        title="All caught up!"
        description="No notifications yet."
        icon="🔔"
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button
          onClick={() => {
            haptics.impact('medium');
            void handleMarkAllAsRead();
          }}
          variant="secondary"
          size="sm"
          disabled={isMarking || notifications.every((notification) => notification.is_read)}
        >
          Mark All as Read
        </Button>
      </div>
      {notifications.map((notification) => (
        <button
          key={notification.id}
          type="button"
          disabled={notification.is_read || isMarking}
          aria-label={notification.is_read ? `${notification.title}, read` : `Mark ${notification.title} as read`}
          className={`w-full rounded-2xl border p-4 text-left transition-colors ${
            notification.is_read 
              ? 'border-slate-700/50 bg-tg-secondary-bg/50' 
              : 'border-tg-link bg-tg-link/10'
          }`}
          onClick={() => {
            if (!notification.is_read) {
              haptics.selection();
              void handleMarkAsRead(notification.id);
            }
          }}
        >
          <span className="flex items-center justify-between gap-2">
            <span className="break-words font-semibold text-white">{notification.title}</span>
            {!notification.is_read && (
              <span className="h-2 w-2 rounded-full bg-tg-link" />
            )}
          </span>
          <span className="mt-1 block break-words text-sm text-tg-hint">{notification.body}</span>
          <span className="mt-3 flex items-center justify-between">
            <span className="text-xs text-slate-500">
              {new Date(notification.created_at).toLocaleDateString()} · {notification.type_name}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}
