"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.emitReminderDueEvents = void 0;
const scheduler_1 = require("firebase-functions/v2/scheduler");
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const logger_1 = require("./utils/logger");
const conversation_events_1 = require("./conversation-events");
try {
    (0, app_1.initializeApp)();
}
catch (error) {
    // App already initialized
}
const db = (0, firestore_1.getFirestore)();
const logger = (0, logger_1.createLogger)('ConversationReminders');
const MAX_REMINDERS_PER_RUN = 200;
const toMillis = (value) => {
    if (typeof value === 'number' && Number.isFinite(value))
        return value;
    if (value && typeof value.toMillis === 'function')
        return value.toMillis();
    return null;
};
exports.emitReminderDueEvents = (0, scheduler_1.onSchedule)('every 5 minutes', async () => {
    const now = Date.now();
    try {
        const snapshot = await db
            .collectionGroup('conversations')
            .where('reminderAt', '<=', now)
            .orderBy('reminderAt', 'asc')
            .limit(MAX_REMINDERS_PER_RUN)
            .get();
        if (snapshot.empty)
            return;
        await Promise.all(snapshot.docs.map(async (docSnap) => {
            const data = docSnap.data() || {};
            const reminderAt = toMillis(data.reminderAt);
            if (!reminderAt)
                return;
            const status = String(data.lifecycleStatus || data.status || '').toLowerCase();
            if (['closed', 'resolved', 'ended'].includes(status))
                return;
            const teamId = data.teamId || docSnap.ref.parent.parent?.id;
            const conversationId = data.conversationId || docSnap.id;
            if (!teamId || !conversationId)
                return;
            const targetUserIds = [data.assignedUserId, data.agentId].filter((userId, index, arr) => userId && arr.indexOf(userId) === index);
            if (targetUserIds.length === 0)
                return;
            const eventId = `reminder.due:${conversationId}:${reminderAt}`;
            await (0, conversation_events_1.writeConversationEvent)({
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
        }));
    }
    catch (error) {
        logger.error('Failed to emit reminder due events', { error });
    }
});
//# sourceMappingURL=conversation-reminders.js.map