/**
 * Session summary synchronization
 *
 * Keeps team-scoped Firestore session_summaries subcollections in sync with RTDB
 * so the inbox can paginate efficiently without scanning all RTDB sessions.
 */
import { onValueCreated, onValueUpdated } from 'firebase-functions/v2/database';
import { initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { createLogger } from './utils/logger';

// Initialize Firebase Admin SDK (if not already done)
try {
  initializeApp();
} catch (error) {
  // App already initialized
}

const db = getFirestore();
let databaseInstance: ReturnType<typeof getDatabase> | null = null;
const getRtdb = () => {
  if (!databaseInstance) {
    databaseInstance = getDatabase();
  }
  return databaseInstance;
};
const logger = createLogger('SessionSummaries');

const SUMMARY_COLLECTION = 'session_summaries';

const stripHtml = (value: string) => value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

const buildSortKey = (timestamp: number, suffix?: string) => {
  const padded = String(Math.max(0, timestamp)).padStart(13, '0');
  return suffix ? `${padded}_${suffix}` : padded;
};

const pickVisitor = (visitor: any) => {
  if (!visitor || typeof visitor !== 'object') return null;
  return {
    name: visitor.name || null,
    email: visitor.email || null,
    phone: visitor.phone || null,
    company: visitor.company || null,
    firstSeen: visitor.firstSeen || null,
    url: visitor.url || null,
    referrer: visitor.referrer || null
  };
};

const getSummaryDoc = (teamId: string, sessionId: string) =>
  db.collection('teams').doc(teamId).collection(SUMMARY_COLLECTION).doc(sessionId);

const isRenderableSender = (sender?: string) => sender === 'visitor' || sender === 'agent';

export const syncSessionSummaryOnMessageCreate = onValueCreated(
  'widget_sessions/{widgetId}/{sessionId}/messages/{messageId}',
  async (event) => {
    const { widgetId, sessionId, messageId } = event.params;
    const snapshot = 'after' in event.data ? event.data.after : event.data;
    const message = snapshot?.val ? snapshot.val() : null;

    if (!message) return null;

    try {
      const sessionRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`);
      const sessionSnapshot = await sessionRef.once('value');
      const sessionData = sessionSnapshot.val();
      if (!sessionData || !sessionData.teamId) {
        logger.warn('Missing session data for message summary sync', { widgetId, sessionId, messageId });
        return null;
      }

      const teamId = sessionData.teamId;
      const timestamp =
        typeof message.timestamp === 'number' && Number.isFinite(message.timestamp)
          ? message.timestamp
          : Date.now();
      const sender = typeof message.sender === 'string'
        ? message.sender
        : (message.isUser ? 'visitor' : 'bot');
      const isInternal = message.isInternal === true;
      const text = typeof message.text === 'string' ? message.text : '';
      const preview = text ? stripHtml(text).slice(0, 280) : '';

      const updatePayload: Record<string, any> = {
        sessionId,
        widgetId,
        teamId,
        visitorUid: sessionData.visitorUid || null,
        status: sessionData.status || 'active',
        assignmentPending: sessionData.assignmentPending === true,
        assignedUserId: sessionData.assignedUserId || null,
        assignedByAI: sessionData.assignedByAI === true,
        assignmentReason: sessionData.assignmentReason || null,
        assignedAt: sessionData.assignedAt || null,
        agentId: sessionData.agentId || null,
        agentName: sessionData.agentName || null,
        agentAvatarUrl: sessionData.agentAvatarUrl || null,
        agentConnectedAt: sessionData.agentConnectedAt || null,
        snoozeUntil: sessionData.snoozeUntil || null,
        endedAt: sessionData.endedAt || null,
        createdAt: sessionData.createdAt || timestamp,
        chatType: sessionData.chatType || null,
        visitor: pickVisitor(sessionData.visitor),
        lastActivityAt: timestamp,
        lastActivitySortKey: buildSortKey(timestamp, messageId),
        lastMessageId: messageId,
        updatedAt: FieldValue.serverTimestamp()
      };

      if (isRenderableSender(sender) && !isInternal && preview) {
        updatePayload.lastMessageText = preview;
        updatePayload.lastMessageAt = timestamp;
        updatePayload.lastMessageSender = sender;
        updatePayload.lastMessageSortKey = buildSortKey(timestamp, messageId);
      }

      await getSummaryDoc(teamId, sessionId).set(updatePayload, { merge: true });
    } catch (error) {
      logger.error('Failed to sync session summary on message create', { widgetId, sessionId, messageId, error });
    }

    return null;
  }
);

export const syncSessionSummaryOnSessionUpdate = onValueUpdated(
  'widget_sessions/{widgetId}/{sessionId}',
  async (event) => {
    const { widgetId, sessionId } = event.params;
    const before = event.data.before.val() || {};
    const after = event.data.after.val() || {};

    if (!after || !after.teamId) return null;

    const trackedFields = [
      'status',
      'assignedUserId',
      'assignmentPending',
      'assignedByAI',
      'assignmentReason',
      'assignedAt',
      'agentId',
      'agentName',
      'agentAvatarUrl',
      'agentConnectedAt',
      'snoozeUntil',
      'endedAt',
      'createdAt',
      'visitorUid',
      'visitor',
      'chatType',
      'lastMessageTimestamp'
    ];

    const hasRelevantChange = trackedFields.some((field) => {
      const beforeValue = before[field];
      const afterValue = after[field];
      return JSON.stringify(beforeValue) !== JSON.stringify(afterValue);
    });

    if (!hasRelevantChange) return null;

    const teamId = after.teamId;
    const updatePayload: Record<string, any> = {
      sessionId,
      widgetId,
      teamId,
      visitorUid: after.visitorUid || null,
      status: after.status || 'active',
      assignmentPending: after.assignmentPending === true,
      assignedUserId: after.assignedUserId || null,
      assignedByAI: after.assignedByAI === true,
      assignmentReason: after.assignmentReason || null,
      assignedAt: after.assignedAt || null,
      agentId: after.agentId || null,
      agentName: after.agentName || null,
      agentAvatarUrl: after.agentAvatarUrl || null,
      agentConnectedAt: after.agentConnectedAt || null,
      snoozeUntil: after.snoozeUntil || null,
      endedAt: after.endedAt || null,
      createdAt: after.createdAt || null,
      chatType: after.chatType || null,
      visitor: pickVisitor(after.visitor),
      updatedAt: FieldValue.serverTimestamp()
    };

    const lastMessageTimestamp =
      typeof after.lastMessageTimestamp === 'number' && Number.isFinite(after.lastMessageTimestamp)
        ? after.lastMessageTimestamp
        : null;

    if (lastMessageTimestamp && before.lastMessageTimestamp !== lastMessageTimestamp) {
      updatePayload.lastActivityAt = lastMessageTimestamp;
      updatePayload.lastActivitySortKey = buildSortKey(lastMessageTimestamp);
    }

    try {
      await getSummaryDoc(teamId, sessionId).set(updatePayload, { merge: true });
    } catch (error) {
      logger.error('Failed to sync session summary on session update', { widgetId, sessionId, error });
    }

    return null;
  }
);
