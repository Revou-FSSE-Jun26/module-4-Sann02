'use client';

import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/context/AuthContext';
import { apiClient, apiRequest } from '@/lib/apiClient';
import type { NotificationItem } from '@/lib/types';

export const POLL_INTERVAL_MS = 30_000;

interface NotificationsState {
  notifications: NotificationItem[];
  unreadCount: number;
  markRead: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
}

/** Polls GET /api/notifications every 30 seconds while a user is logged in. */
export function useNotifications(): NotificationsState {
  const { token } = useAuth();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const result = await apiRequest<NotificationItem[]>('/api/notifications', { token, params: { page: 1, per_page: 20 } });
      setNotifications(result.data);
      setUnreadCount(result.meta?.unread_count ?? 0);
    } catch {
      // Polling failures are silent: the next tick retries.
    }
  }, [token]);

  useEffect(() => {
    if (!token) return undefined;
    void refresh();
    const id = setInterval(() => void refresh(), POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [token, refresh]);

  const markRead = useCallback(async (id: string) => {
    if (!token) return;
    await apiClient(`/api/notifications/${id}/read`, { method: 'PATCH', token });
    setNotifications((current) => current.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    setUnreadCount((count) => Math.max(0, count - 1));
  }, [token]);

  return { notifications, unreadCount, markRead, refresh };
}
