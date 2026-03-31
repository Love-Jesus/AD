import { onSchedule } from 'firebase-functions/v2/scheduler';
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { createLogger } from './utils/logger';
import { writeConversationEvent } from './conversation-events';
import { normalizeCanonicalSessionState } from './lifecycle-contract';

try {
  initializeApp();
} catch (error) {
  // App already initialized
}

const db = getFirestore();
const logger = createLogger('ConversationReminders');

const REMINDER_QUERY_BATCH_SIZE = 200;
const MAX_REMINDER_BATCHES_PER_RUN = 5;
const MAX_REMINDERS_PER_RUN = REMINDER_QUERY_BATCH_SIZE * MAX_REMINDER_BATCHES_PER_RUN;

const toMillis = (value: any): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof value.toMillis === 'function') return value.toMillis();
  return null;
};

export const emitReminderDueEvents = onSchedule('every 5 minutes', async () => {
  const now = Date.now();

  try {
    const reminderEventExists = async (teamId: string, eventId: string) => {
      const eventDoc = await db
        .collection('teams')
        .doc(teamId)
        .collection('conversation_events')
        .doc(eventId)
        .get();
      return eventDoc.exists;
    };

    let scanned = 0;
    let cleared = 0;
    let emitted = 0;
    let skipped = 0;
    let errors = 0;
    let lastDoc: FirebaseFirestore.QueryDocumentSnapshot<FirebaseFirestore.DocumentData> | null = null;

    for (let batchIndex = 0; batchIndex < MAX_REMINDER_BATCHES_PER_RUN; batchIndex++) {
      const pageLimit = Math.min(REMINDER_QUERY_BATCH_SIZE, MAX_REMINDERS_PER_RUN - scanned);
      if (pageLimit <= 0) break;

      let query = db
        .collectionGroup('conversations')
        .where('reminderAt', '<=', now)
        .orderBy('reminderAt', 'asc')
        .limit(pageLimit);

      if (lastDoc) {
        query = query.startAfter(lastDoc);
      }

      const snapshot = await query.get();
      if (snapshot.empty) break;

      const updates: Array<{
        ref: FirebaseFirestore.DocumentReference<FirebaseFirestore.DocumentData>;
        payload: Record<string, unknown>;
      }> = [];

      for (const docSnap of snapshot.docs) {
        scanned += 1;
        const data = docSnap.data() || {};
        const reminderAt = toMillis(data.reminderAt);
        if (!reminderAt) continue;

        const canonical = normalizeCanonicalSessionState(data);
        const teamId = data.teamId || docSnap.ref.parent.parent?.id;
        const conversationId = data.conversationId || docSnap.id;

        let clearReason: 'event_emitted' | 'event_already_exists' | 'skipped_closed' | 'skipped_no_targets' | 'skipped_missing_context';
        let eventId: string | null = null;

        if (canonical.status === 'resolved') {
          clearReason = 'skipped_closed';
          skipped += 1;
        } else if (!teamId || !conversationId) {
          clearReason = 'skipped_missing_context';
          skipped += 1;
        } else {
          const targetUserIds = [data.assignedUserId, data.agentId].filter(
            (userId, index, arr) => userId && arr.indexOf(userId) === index
          ) as string[];

          if (targetUserIds.length === 0) {
            clearReason = 'skipped_no_targets';
            skipped += 1;
          } else {
            eventId = `reminder.due:${conversationId}:${reminderAt}`;
            const writeResult = await writeConversationEvent({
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

            if (writeResult) {
              clearReason = 'event_emitted';
              emitted += 1;
            } else {
              const duplicateExists = await reminderEventExists(teamId, eventId);
              if (!duplicateExists) {
                errors += 1;
                logger.warn('Reminder event write failed without duplicate marker', {
                  teamId,
                  conversationId,
                  reminderAt
                });
                continue;
              }
              clearReason = 'event_already_exists';
            }
          }
        }

        updates.push({
          ref: docSnap.ref,
          payload: {
            reminderAt: null,
            reminderLastTriggeredAt: reminderAt,
            reminderLastTriggerReason: clearReason,
            reminderLastEventId: eventId,
            reminderProcessedAt: FieldValue.serverTimestamp()
          }
        });
        cleared += 1;
      }

      if (updates.length > 0) {
        for (let index = 0; index < updates.length; index += 450) {
          const batch = db.batch();
          const chunk = updates.slice(index, index + 450);
          chunk.forEach((update) => {
            batch.update(update.ref, update.payload);
          });
          await batch.commit();
        }
      }

      lastDoc = snapshot.docs[snapshot.docs.length - 1];
      if (snapshot.size < pageLimit) break;
    }

    if (scanned >= MAX_REMINDERS_PER_RUN) {
      logger.warn('Reminder scheduler hit processing cap; backlog may remain', {
        scanned,
        cap: MAX_REMINDERS_PER_RUN
      });
    }

    if (scanned > 0 || errors > 0) {
      logger.info('Reminder scheduler run summary', {
        scanned,
        emitted,
        cleared,
        skipped,
        errors
      });
    }
  } catch (error) {
    logger.error('Failed to emit reminder due events', { error });
  }
});
