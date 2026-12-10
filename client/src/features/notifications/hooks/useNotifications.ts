import { useEffect, useState } from 'react';
import { supabase } from '@lib/supabase/supabaseClient';
import type { UserNotification } from '../types/notification.types';

export function useNotifications(userId: string | undefined) {
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) {
      setIsLoading(false);
      return;
    }

    const fetchNotifications = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const { data, error: fetchError } = await supabase
          .from('user_notifications')
          .select('*, notification_types(name)')
          .eq('user_id', userId)
          .order('created_at', { ascending: false });

        if (fetchError) throw fetchError;

        const mappedData = data.map(notification => ({
          ...notification,
          type_name: notification.notification_types?.name || 'unknown',
        }));

        setNotifications(mappedData);
        setUnreadCount(mappedData.filter(n => !n.is_read).length);
      } catch (err) {
        setError('Failed to load notifications');
        console.error(err);
      } finally {
        setIsLoading(false);
      }
    };

    void fetchNotifications();

    // Subscribe to real-time updates
    const subscription = supabase
      .channel(`notifications:${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'user_notifications',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            setNotifications((prev) => [payload.new as UserNotification, ...prev]);
            setUnreadCount((prev) => prev + 1);
          } else if (payload.eventType === 'UPDATE') {
            setNotifications((prev) =>
              prev.map((n) => (n.id === payload.new.id ? (payload.new as UserNotification) : n))
            );
            if (!payload.old.is_read && payload.new.is_read) {
              setUnreadCount((prev) => Math.max(0, prev - 1));
            }
          }
        }
      )
      .subscribe();

    return () => {
      void subscription.unsubscribe();
    };
  }, [userId]);

  return { notifications, unreadCount, isLoading, error };
}
