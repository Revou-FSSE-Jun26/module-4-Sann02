'use client';

import { useState } from 'react';

import { BellIcon } from '@/components/shared/Icons';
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
        className="icon-btn relative"
      >
        <BellIcon width={22} height={22} />
        {unreadCount > 0 && (
          <span data-testid="notification-count" className="fig absolute right-0.5 top-0.5 min-w-5 rounded-pill bg-board px-1 text-center text-xs font-medium leading-5 text-board-type">
            {unreadCount}
          </span>
        )}
      </button>
      {isOpen && (
        <div data-testid="notification-list" className="stock absolute right-0 z-[100] mt-2 w-80 max-w-[85vw] p-2">
          {notifications.length === 0 && <p className="p-3 text-sm text-muted">No notifications</p>}
          <ul className="max-h-80 divide-y divide-rule overflow-y-auto">
            {notifications.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-3 px-2 py-3 text-sm">
                <span className={item.is_read ? 'text-muted' : 'font-medium text-print'}>{item.message}</span>
                {!item.is_read && (
                  <button type="button" onClick={() => onMarkRead(item.id)} className="link shrink-0 rounded-input px-1 py-1 text-xs text-ink-2">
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
