import { supabase } from '@lib/supabase/supabaseClient';
import type { UserNotification, NotificationType } from '../types/notification.types';

export async function getNotificationTypes(): Promise<NotificationType[]> {
  const { data, error } = await supabase
    .from('notification_types')
    .select('*');

  if (error) {
    console.error('Error fetching notification types:', error);
    throw new Error('Failed to fetch notification types');
  }
  return data;
}

export async function getUserNotifications(userId: string): Promise<UserNotification[]> {
  const { data, error } = await supabase
    .from('user_notifications')
    .select('*, notification_types(name)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching user notifications:', error);
    throw new Error('Failed to fetch user notifications');
  }
  return data.map(notification => ({
    ...notification,
    type_name: notification.notification_types?.name || 'unknown',
  }));
}

export async function markNotificationAsRead(notificationId: string): Promise<void> {
  const { error } = await supabase
    .from('user_notifications')
    .update({ is_read: true })
    .eq('id', notificationId);

  if (error) {
    console.error('Error marking notification as read:', error);
    throw new Error('Failed to mark notification as read');
  }
}

export async function markAllNotificationsAsRead(userId: string): Promise<void> {
  const { error } = await supabase
    .from('user_notifications')
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('is_read', false);

  if (error) {
    console.error('Error marking all notifications as read:', error);
    throw new Error('Failed to mark all notifications as read');
  }
}

export async function getUserNotificationSettings(userId: string): Promise<any> {
  const { data, error } = await supabase
    .from('user_notification_settings')
    .select('settings')
    .eq('user_id', userId)
    .single();

  if (error) {
    console.error('Error fetching user notification settings:', error);
    // If settings don't exist, return default settings
    if (error.code === 'PGRST116') { // No rows found
      const defaultSettings = await getNotificationTypes();
      return Object.fromEntries(defaultSettings.map(type => [type.name, type.default_enabled]));
    }
    throw new Error('Failed to fetch user notification settings');
  }
  return data.settings;
}

export async function updateUserNotificationSettings(userId: string, settings: any): Promise<void> {
  const { error } = await supabase
    .from('user_notification_settings')
    .upsert({ user_id: userId, settings }, { onConflict: 'user_id' });

  if (error) {
    console.error('Error updating user notification settings:', error);
    throw new Error('Failed to update user notification settings');
  }
}
