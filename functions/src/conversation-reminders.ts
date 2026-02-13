import { onSchedule } from 'firebase-functions/v2/scheduler';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { createLogger } from './utils/logger';
import { writeConversationEvent } from './conversation-events';

try {
  initializeApp();
} catch (error) {
  // App already initialized
}

const db = getFirestore();
const logger = createLogger('ConversationReminders');

const MAX_REMINDERS_PER_RUN = 200;

const toMillis = (value: any): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof value.toMillis === 'function') return value.toMillis();
  return null;
};

export const emitReminderDueEvents = onSchedule('every 5 minutes', async () => {
  const now = Date.now();

  try {
    const snapshot = await db
      .collectionGroup('conversations')
      .where('reminderAt', '<=', now)
      .orderBy('reminderAt', 'asc')
      .limit(MAX_REMINDERS_PER_RUN)
      .get();

    if (snapshot.empty) return;

    await Promise.all(
      snapshot.docs.map(async (docSnap) => {
        const data = docSnap.data() || {};
        const reminderAt = toMillis(data.reminderAt);
        if (!reminderAt) return;

        const status = String(data.lifecycleStatus || data.status || '').toLowerCase();
        if (['closed', 'resolved', 'ended'].includes(status)) return;

        const teamId = data.teamId || docSnap.ref.parent.parent?.id;
        const conversationId = data.conversationId || docSnap.id;
        if (!teamId || !conversationId) return;

        const targetUserIds = [data.assignedUserId, data.agentId].filter(
          (userId, index, arr) => userId && arr.indexOf(userId) === index
        ) as string[];
        if (targetUserIds.length === 0) return;

        const eventId = `reminder.due:${conversationId}:${reminderAt}`;

        await writeConversationEvent({
          teamId,
          conversationId,
          sessionId: data.sessionId || data.lastSessionId || null,
          widgetId: data.widgetId || null,
          actorUserId: data.assignedUserId || data.agentId || null,
          eventType: 'reminder.due',
          eventId,
          targetUserIds,
          severity: 'warning',
          payload: {
            conversationId,
            reminderAt
          }
        });
      })
    );
  } catch (error) {
    logger.error('Failed to emit reminder due events', { error });
  }
});
