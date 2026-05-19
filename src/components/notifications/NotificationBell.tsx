import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, CheckCheck, MessageCircle, UserCheck } from 'lucide-react';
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

const getNotificationIcon = (notification: AppNotification) => {
  switch (notification.type) {
    case 'assignment':
      return UserCheck;
    case 'new_chat':
    case 'reopen':
    case 'mention':
    default:
      return MessageCircle;
  }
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
        <DropdownMenuContent
          side="right"
          align="start"
          className="w-[390px] overflow-hidden rounded-2xl border-border/70 bg-background/95 p-0 shadow-[0_24px_70px_-38px_rgba(2,6,23,0.7)] backdrop-blur-xl"
        >
          <div className="flex items-center justify-between px-4 py-3">
            <div>
              <div className="text-sm font-semibold tracking-[-0.01em] text-foreground">Notifications</div>
              <div className="text-xs text-muted-foreground">
                {unreadNotifications.length > 0 ? `${unreadNotifications.length} unread` : 'All caught up'}
              </div>
            </div>
            {unreadNotifications.length > 0 && (
              <button
                className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/30 px-2.5 py-1 text-xs font-medium text-foreground shadow-none hover:bg-muted"
                onClick={handleMarkAllRead}
                type="button"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all as read
              </button>
            )}
          </div>
          <DropdownMenuSeparator />
          <div className="max-h-96 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Bell className="h-4 w-4" />
                </div>
                <div className="text-sm font-medium text-foreground">No new notifications</div>
                <div className="mt-1 text-xs text-muted-foreground">Important inbox activity will appear here.</div>
              </div>
            ) : (
              notifications.map((notification) => {
                const title = getNotificationTitle(notification);
                const body = getNotificationBody(notification);
                const isUnread = !notification.readAt;
                const Icon = getNotificationIcon(notification);

                return (
                  <button
                    key={notification.id}
                    className={`group w-full border-b border-border/60 px-4 py-3 text-left transition hover:bg-muted/40 ${
                      isUnread ? 'bg-primary/[0.045]' : ''
                    }`}
                    onClick={() => handleNotificationClick(notification)}
                    type="button"
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                          isUnread ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="truncate text-sm font-semibold tracking-[-0.01em] text-foreground">
                            {title}
                          </div>
                          <div className="shrink-0 text-xs text-muted-foreground">
                            {formatTime(notification.createdAt)}
                          </div>
                        </div>
                        {body && (
                          <div className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
                            {body}
                          </div>
                        )}
                      </div>
                      {isUnread && <span className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
                    </div>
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
