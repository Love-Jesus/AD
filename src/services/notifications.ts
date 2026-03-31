import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
  type Unsubscribe
} from 'firebase/firestore';
import { db } from '@/lib/firebase';

export type NotificationType = 'new_chat' | 'assignment' | 'mention' | 'reopen' | string;
export type NotificationSeverity = 'info' | 'urgent' | string;

export interface AppNotification {
  id: string;
  type: NotificationType;
  severity?: NotificationSeverity;
  widgetId?: string;
  sessionId?: string;
  teamId?: string;
  title?: string;
  body?: string;
  actorUserId?: string;
  createdAt?: Date;
  readAt?: Date | null;
  dedupeKey?: string;
}

export interface NotificationSettings {
  pushEnabled: boolean;
  pushSound: boolean;
  emailTeamUpdates?: boolean;
  emailBillingUpdates?: boolean;
  emailLeadAlerts?: boolean;
}

const settingsDocRef = (userId: string) =>
  doc(db, 'users', userId, 'notificationSettings', 'preferences');

export const listenToNotificationSettings = (
  userId: string,
  callback: (settings: NotificationSettings) => void
): Unsubscribe => {
  return onSnapshot(settingsDocRef(userId), (snap) => {
    const data = snap.data() as DocumentData | undefined;
    callback({
      pushEnabled: data?.pushEnabled ?? false,
      pushSound: data?.pushSound ?? false,
      emailTeamUpdates: data?.emailTeamUpdates ?? true,
      emailBillingUpdates: data?.emailBillingUpdates ?? true,
      emailLeadAlerts: data?.emailLeadAlerts ?? true
    });
  });
};

export const saveNotificationSettings = async (
  userId: string,
  settings: NotificationSettings
): Promise<void> => {
  await setDoc(
    settingsDocRef(userId),
    {
      pushEnabled: settings.pushEnabled,
      pushSound: settings.pushSound,
      emailTeamUpdates: settings.emailTeamUpdates ?? true,
      emailBillingUpdates: settings.emailBillingUpdates ?? true,
      emailLeadAlerts: settings.emailLeadAlerts ?? true,
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );
};

export const listenToNotifications = (
  userId: string,
  callback: (notifications: AppNotification[]) => void
): Unsubscribe => {
  const notificationsQuery = query(
    collection(db, 'users', userId, 'notifications'),
    orderBy('createdAt', 'desc'),
    limit(50)
  );

  return onSnapshot(notificationsQuery, (snapshot) => {
    const items = snapshot.docs.map((docSnap) => {
      const data = docSnap.data() as DocumentData;
      const readAtValue =
        data.readAt?.toDate
          ? data.readAt.toDate()
          : data.read === true
            ? new Date()
            : null;

      return {
        id: docSnap.id,
        type: data.type,
        severity: data.severity,
        widgetId: data.widgetId,
        sessionId: data.sessionId,
        teamId: data.teamId,
        title: data.title,
        body: data.body,
        actorUserId: data.actorUserId,
        dedupeKey: data.dedupeKey,
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate() : undefined,
        readAt: readAtValue
      } as AppNotification;
    });
    callback(items);
  });
};

export const markNotificationRead = async (
  userId: string,
  notificationId: string
): Promise<void> => {
  const notificationRef = doc(db, 'users', userId, 'notifications', notificationId);
  await updateDoc(notificationRef, { readAt: serverTimestamp(), read: true });
};

export const markAllNotificationsRead = async (
  userId: string,
  notificationIds: string[]
): Promise<void> => {
  if (notificationIds.length === 0) return;
  const batch = writeBatch(db);
  notificationIds.forEach((id) => {
    const notificationRef = doc(db, 'users', userId, 'notifications', id);
    batch.update(notificationRef, { readAt: serverTimestamp(), read: true });
  });
  await batch.commit();
};

export const getNotificationSettings = async (
  userId: string
): Promise<NotificationSettings> => {
  const snap = await getDoc(settingsDocRef(userId));
  const data = snap.data() as DocumentData | undefined;
  return {
    pushEnabled: data?.pushEnabled ?? false,
    pushSound: data?.pushSound ?? false,
    emailTeamUpdates: data?.emailTeamUpdates ?? true,
    emailBillingUpdates: data?.emailBillingUpdates ?? true,
    emailLeadAlerts: data?.emailLeadAlerts ?? true
  };
};
