import type { Notification } from '@/src/types';

export async function listNotifications(_userId: string): Promise<Notification[]> {
  return [];
}

export async function markNotificationRead(_id: string): Promise<Notification> {
  throw new Error('Notification service is not connected yet.');
}

export async function markAllNotificationsRead(_userId: string): Promise<void> {
  return;
}
