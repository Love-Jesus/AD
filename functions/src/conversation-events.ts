import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { createLogger } from './utils/logger';

try {
  initializeApp();
} catch (error) {
  // App already initialized
}

const db = getFirestore();
const logger = createLogger('ConversationEvents');

export type ConversationEventSeverity = 'info' | 'warning' | 'critical';

export type ConversationEventType =
  | 'conversation.created'
  | 'tag.added'
  | 'tag.removed'
  | 'message.created'
  | 'status.changed'
  | 'assignment.changed'
  | 'snooze.changed'
  | 'reminder.due';

export type ConversationEventInput = {
  teamId: string;
  conversationId: string;
  sessionId?: string | null;
  widgetId?: string | null;
  actorUserId?: string | null;
  eventType: ConversationEventType;
  eventVersion?: number;
  payload: Record<string, any>;
  payloadSchema?: string;
  severity?: ConversationEventSeverity;
  targetUserIds?: string[];
  eventId?: string;
};

const EVENT_TTL_DAYS = 90;
const MAX_EVENT_PAYLOAD_BYTES = 8 * 1024;

const eventCollection = (teamId: string) =>
  db.collection('teams').doc(teamId).collection('conversation_events');

const buildExpiresAt = () =>
  Timestamp.fromMillis(Date.now() + EVENT_TTL_DAYS * 24 * 60 * 60 * 1000);

const normalizeTargetUserIds = (value?: string[] | null) => {
  if (!value || !Array.isArray(value)) return [];
  const unique = new Set<string>();
  value.forEach((entry) => {
    if (!entry || typeof entry !== 'string') return;
    const trimmed = entry.trim();
    if (trimmed) unique.add(trimmed);
  });
  return Array.from(unique);
};

export const writeConversationEvent = async (input: ConversationEventInput) => {
  const { teamId, conversationId, eventType } = input;
  if (!teamId || !conversationId || !eventType) return null;

  const payload = input.payload || {};
  const payloadBytes = Buffer.byteLength(JSON.stringify(payload), 'utf8');
  if (payloadBytes > MAX_EVENT_PAYLOAD_BYTES) {
    logger.warn('Conversation event payload too large, skipping', {
      teamId,
      conversationId,
      eventType,
      payloadBytes
    });
    return null;
  }

  const eventVersion = input.eventVersion ?? 1;
  const severity: ConversationEventSeverity = input.severity ?? 'info';
  const targetUserIds = normalizeTargetUserIds(input.targetUserIds);
  const eventId = input.eventId || eventCollection(teamId).doc().id;

  const ref = eventCollection(teamId).doc(eventId);
  const payloadSchema =
    input.payloadSchema || `${eventType}.v${eventVersion}`;

  const data = {
    eventType,
    eventVersion,
    payloadSchema,
    severity,
    teamId,
    conversationId,
    sessionId: input.sessionId || null,
    widgetId: input.widgetId || null,
    actorUserId: input.actorUserId || null,
    targetUserIds,
    payload,
    createdAt: FieldValue.serverTimestamp(),
    expiresAt: buildExpiresAt()
  };

  try {
    await ref.create(data);
  } catch (error: any) {
    const code = error?.code || error?.details;
    if (code === 6 || code === 'already-exists') {
      return null;
    }
    logger.error('Failed to write conversation event', { teamId, eventId, error });
    return null;
  }

  return eventId;
};

const writeUserNotification = async (
  userId: string,
  data: Record<string, any>,
  dedupeKey: string
) => {
  const ref = db
    .collection('users')
    .doc(userId)
    .collection('notifications')
    .doc(dedupeKey);

  try {
    await ref.create({
      ...data,
      dedupeKey,
      createdAt: FieldValue.serverTimestamp(),
      readAt: null
    });
  } catch (error: any) {
    const code = error?.code || error?.details;
    if (code === 6 || code === 'already-exists') {
      return;
    }
    logger.error('Failed to write event notification', { userId, dedupeKey, error });
  }
};

const buildNotificationForUser = (data: Record<string, any>, userId: string) => {
  const eventType = data.eventType as ConversationEventType | undefined;
  const payload = (data.payload || {}) as Record<string, any>;

  let type = 'conversation_event';
  let title = 'Notification';
  let body = '';

  if (eventType === 'assignment.changed') {
    type = 'assignment';
    const toUserId = payload.toUserId || null;
    const fromUserId = payload.fromUserId || null;
    if (userId && toUserId && userId === toUserId) {
      title = 'Chat assigned to you';
    } else if (userId && fromUserId && userId === fromUserId) {
      title = 'Chat unassigned';
    } else {
      title = 'Chat assignment updated';
    }
    body = payload.reason || '';
  } else if (eventType === 'snooze.changed') {
    type = 'snooze';
    title = payload.snoozeUntil ? 'Conversation snoozed' : 'Snooze cleared';
  } else if (eventType === 'reminder.due') {
    type = 'reminder';
    title = 'Reminder due';
  } else if (eventType === 'status.changed') {
    type = 'status';
    title = 'Status updated';
    if (payload.from || payload.to) {
      body = `${payload.from || 'unknown'} → ${payload.to || 'unknown'}`;
    }
  } else if (eventType === 'message.created') {
    type = 'message';
    title = 'New message';
  }

  return { type, title, body };
};

export const fanoutConversationEvent = onDocumentCreated(
  'teams/{teamId}/conversation_events/{eventId}',
  async (event) => {
    const snapshot = (event.data as any)?.after ?? (event.data as any);
    if (!snapshot) return null;

    const data = snapshot.data() || {};
    const targetUserIds = normalizeTargetUserIds(data.targetUserIds);
    if (targetUserIds.length === 0) return null;

    const { teamId, eventId } = event.params;

    await Promise.all(
      targetUserIds.map((userId) => {
        const notification = buildNotificationForUser(data, userId);
        return writeUserNotification(
          userId,
          {
            ...notification,
            eventType: data.eventType || null,
            eventVersion: data.eventVersion || 1,
            severity: data.severity || 'info',
            teamId,
            conversationId: data.conversationId || null,
            sessionId: data.sessionId || null,
            widgetId: data.widgetId || null,
            actorUserId: data.actorUserId || null,
            eventId
          },
          eventId
        );
      })
    );

    return null;
  }
);
