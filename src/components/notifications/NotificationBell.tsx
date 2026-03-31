import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { auth } from '@/lib/firebase';
import {
  listenToNotifications,
  listenToNotificationSettings,
  markAllNotificationsRead,
  markNotificationRead,
  type AppNotification,
  type NotificationSettings
} from '@/services/notifications';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';

type NotificationBellProps = {
  collapsed: boolean;
  hoverExpanded: boolean;
  onMenuOpenChange?: (open: boolean) => void;
};

const formatTime = (date?: Date) => {
  if (!date) return '';
  const now = Date.now();
  const diff = now - date.getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
};

const getNotificationTitle = (notification: AppNotification) => {
  if (notification.title) return notification.title;
  switch (notification.type) {
    case 'new_chat':
      return 'New chat request';
    case 'assignment':
      return 'Chat assigned to you';
    case 'mention':
      return 'You were mentioned';
    case 'reopen':
      return 'Chat reopened';
    default:
      return 'Notification';
  }
};

const getNotificationBody = (notification: AppNotification) => {
  if (notification.body) return notification.body;
  return notification.sessionId ? `Session ${notification.sessionId}` : '';
};

export const NotificationBell: React.FC<NotificationBellProps> = ({ collapsed, hoverExpanded, onMenuOpenChange }) => {
  const navigate = useNavigate();
  const userId = auth.currentUser?.uid;
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [settings, setSettings] = useState<NotificationSettings>({
    pushEnabled: false,
    pushSound: false
  });
  const notifiedIdsRef = useRef<Set<string>>(new Set());
  const lastSoundAtRef = useRef(0);

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.readAt),
    [notifications]
  );

  useEffect(() => {
    if (!userId) return;
    const unsubscribe = listenToNotificationSettings(userId, setSettings);
    return () => unsubscribe();
  }, [userId]);

  const maybeTriggerBrowserNotification = useCallback((notification: AppNotification, prefs: NotificationSettings) => {
    if (!prefs.pushEnabled) return;
    if (!('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const isFocused = document.visibilityState === 'visible' && document.hasFocus();
    const currentPath = window.location.pathname;
    const isViewingSession = notification.sessionId
      ? currentPath.includes(`/conversation/${notification.sessionId}`)
      : false;

    if (isFocused || isViewingSession) {
      return;
    }

    const title = getNotificationTitle(notification);
    const body = getNotificationBody(notification);

    try {
      const browserNotification = new Notification(title, {
        body,
        tag: notification.dedupeKey || notification.id
      });

      browserNotification.onclick = () => {
        window.focus();
        if (notification.teamId && notification.sessionId) {
          navigate(`/inbox/${notification.teamId}/conversation/${notification.sessionId}`);
        }
        browserNotification.close();
      };
    } catch (error) {
      console.warn('Failed to show browser notification', error);
    }

    if (prefs.pushSound) {
      const now = Date.now();
      if (now - lastSoundAtRef.current > 3000) {
        lastSoundAtRef.current = now;
        const audio = new Audio('/notification.mp3');
        audio.play().catch(() => undefined);
      }
    }
  }, [navigate]);

  useEffect(() => {
    if (!userId) return;
    const unsubscribe = listenToNotifications(userId, (items) => {
      setNotifications(items);
      const now = Date.now();
      const freshItems = items.filter(
        (item) =>
          !notifiedIdsRef.current.has(item.id) &&
          !item.readAt &&
          item.createdAt &&
          now - item.createdAt.getTime() < 60000
      );
      if (freshItems.length > 0) {
        freshItems.forEach((item) => {
          notifiedIdsRef.current.add(item.id);
          maybeTriggerBrowserNotification(item, settings);
        });
      }
    });
    return () => unsubscribe();
  }, [maybeTriggerBrowserNotification, settings, userId]);

  const handleNotificationClick = async (notification: AppNotification) => {
    if (!userId) return;
    if (!notification.readAt) {
      await markNotificationRead(userId, notification.id);
    }
    if (notification.teamId && notification.sessionId) {
      navigate(`/inbox/${notification.teamId}/conversation/${notification.sessionId}`);
    }
  };

  const handleMarkAllRead = async () => {
    if (!userId) return;
    const unreadIds = unreadNotifications.map((n) => n.id);
    await markAllNotificationsRead(userId, unreadIds);
  };

  return (
    <li className="intercom-sidebar-nav-item">
      <DropdownMenu onOpenChange={onMenuOpenChange}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="intercom-sidebar-nav-link notification-bell-trigger"
            title={collapsed && !hoverExpanded ? 'Notifications' : undefined}
          >
            <span className="intercom-sidebar-nav-icon">
              <Bell />
            </span>
            <span className="intercom-sidebar-nav-text">Notifications</span>
            {unreadNotifications.length > 0 && (
              <span className="intercom-sidebar-badge">
                {unreadNotifications.length}
              </span>
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="right" align="start" className="w-96">
          <div className="flex items-center justify-between px-3 py-2">
            <div className="text-sm font-semibold">Notifications</div>
            {unreadNotifications.length > 0 && (
              <button
                className="text-xs text-blue-500 hover:text-blue-400"
                onClick={handleMarkAllRead}
                type="button"
              >
                Mark all as read
              </button>
            )}
          </div>
          <DropdownMenuSeparator />
          <div className="max-h-96 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="px-4 py-6 text-sm text-muted-foreground">
                You’re all caught up.
              </div>
            ) : (
              notifications.map((notification) => {
                const title = getNotificationTitle(notification);
                const body = getNotificationBody(notification);
                const isUnread = !notification.readAt;

                return (
                  <button
                    key={notification.id}
                    className={`w-full text-left px-4 py-3 border-b border-border hover:bg-muted/40 ${
                      isUnread ? 'bg-muted/20' : ''
                    }`}
                    onClick={() => handleNotificationClick(notification)}
                    type="button"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-medium text-foreground">
                        {title}
                      </div>
                      <div className="text-xs text-muted-foreground whitespace-nowrap">
                        {formatTime(notification.createdAt)}
                      </div>
                    </div>
                    {body && (
                      <div className="text-xs text-muted-foreground mt-1 line-clamp-2">
                        {body}
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
};
