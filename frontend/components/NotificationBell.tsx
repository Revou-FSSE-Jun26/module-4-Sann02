'use client';

import { useState } from 'react';

import { useErrorHandler } from '@/hooks/useErrorHandler';
import { useNotifications } from '@/hooks/useNotifications';

function NotificationBell() {
  const { notifications, unreadCount, markRead } = useNotifications();
  const handleError = useErrorHandler();
  const [isOpen, setIsOpen] = useState(false);

  async function onMarkRead(id: string) {
    try {
      await markRead(id);
    } catch (error) {
      handleError(error);
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`Notifications, ${unreadCount} unread`}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        className="relative rounded-full p-2 text-slate-600 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        <span aria-hidden="true">🔔</span>
        {unreadCount > 0 && (
          <span data-testid="notification-count" className="absolute -right-1 -top-1 min-w-5 rounded-full bg-red-600 px-1 text-center text-xs font-semibold text-white">
            {unreadCount}
          </span>
        )}
      </button>
      {isOpen && (
        <div data-testid="notification-list" className="absolute right-0 z-40 mt-2 w-72 max-w-[85vw] rounded-lg bg-white p-2 shadow-lg ring-1 ring-slate-200">
          {notifications.length === 0 && <p className="p-3 text-sm text-slate-500">No notifications</p>}
          <ul className="max-h-80 overflow-y-auto">
            {notifications.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-2 rounded p-2 text-sm hover:bg-slate-50">
                <span className={item.is_read ? 'text-slate-500' : 'font-medium text-slate-800'}>{item.message}</span>
                {!item.is_read && (
                  <button type="button" onClick={() => onMarkRead(item.id)} className="shrink-0 text-xs text-blue-600 underline">
                    Mark read
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default NotificationBell;
