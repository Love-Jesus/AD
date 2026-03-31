"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fanoutConversationEvent = exports.writeConversationEvent = void 0;
const firestore_1 = require("firebase-functions/v2/firestore");
const app_1 = require("firebase-admin/app");
const firestore_2 = require("firebase-admin/firestore");
const logger_1 = require("./utils/logger");
try {
    (0, app_1.initializeApp)();
}
catch (error) {
    // App already initialized
}
const db = (0, firestore_2.getFirestore)();
const logger = (0, logger_1.createLogger)('ConversationEvents');
const EVENT_TTL_DAYS = 90;
const MAX_EVENT_PAYLOAD_BYTES = 8 * 1024;
const eventCollection = (teamId) => db.collection('teams').doc(teamId).collection('conversation_events');
const buildExpiresAt = () => firestore_2.Timestamp.fromMillis(Date.now() + EVENT_TTL_DAYS * 24 * 60 * 60 * 1000);
const normalizeTargetUserIds = (value) => {
    if (!value || !Array.isArray(value))
        return [];
    const unique = new Set();
    value.forEach((entry) => {
        if (!entry || typeof entry !== 'string')
            return;
        const trimmed = entry.trim();
        if (trimmed)
            unique.add(trimmed);
    });
    return Array.from(unique);
};
const writeConversationEvent = async (input) => {
    const { teamId, conversationId, eventType } = input;
    if (!teamId || !conversationId || !eventType)
        return null;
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
    const severity = input.severity ?? 'info';
    const targetUserIds = normalizeTargetUserIds(input.targetUserIds);
    const eventId = input.eventId || eventCollection(teamId).doc().id;
    const ref = eventCollection(teamId).doc(eventId);
    const payloadSchema = input.payloadSchema || `${eventType}.v${eventVersion}`;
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
        createdAt: firestore_2.FieldValue.serverTimestamp(),
        expiresAt: buildExpiresAt()
    };
    try {
        await ref.create(data);
    }
    catch (error) {
        const code = error?.code || error?.details;
        if (code === 6 || code === 'already-exists') {
            return null;
        }
        logger.error('Failed to write conversation event', { teamId, eventId, error });
        return null;
    }
    return eventId;
};
exports.writeConversationEvent = writeConversationEvent;
const writeUserNotification = async (userId, data, dedupeKey) => {
    const ref = db
        .collection('users')
        .doc(userId)
        .collection('notifications')
        .doc(dedupeKey);
    try {
        await ref.create({
            ...data,
            dedupeKey,
            createdAt: firestore_2.FieldValue.serverTimestamp(),
            readAt: null
        });
    }
    catch (error) {
        const code = error?.code || error?.details;
        if (code === 6 || code === 'already-exists') {
            return;
        }
        logger.error('Failed to write event notification', { userId, dedupeKey, error });
    }
};
const buildNotificationForUser = (data, userId) => {
    const eventType = data.eventType;
    const payload = (data.payload || {});
    let type = 'conversation_event';
    let title = 'Notification';
    let body = '';
    if (eventType === 'assignment.changed') {
        type = 'assignment';
        const toUserId = payload.toUserId || null;
        const fromUserId = payload.fromUserId || null;
        if (userId && toUserId && userId === toUserId) {
            title = 'Chat assigned to you';
        }
        else if (userId && fromUserId && userId === fromUserId) {
            title = 'Chat unassigned';
        }
        else {
            title = 'Chat assignment updated';
        }
        body = payload.reason || '';
    }
    else if (eventType === 'snooze.changed') {
        type = 'snooze';
        title = payload.snoozeUntil ? 'Conversation snoozed' : 'Snooze cleared';
    }
    else if (eventType === 'reminder.due') {
        type = 'reminder';
        title = 'Reminder due';
    }
    else if (eventType === 'status.changed') {
        type = 'status';
        title = 'Status updated';
        if (payload.from || payload.to) {
            body = `${payload.from || 'unknown'} → ${payload.to || 'unknown'}`;
        }
    }
    else if (eventType === 'message.created') {
        type = 'message';
        title = 'New message';
    }
    return { type, title, body };
};
exports.fanoutConversationEvent = (0, firestore_1.onDocumentCreated)('teams/{teamId}/conversation_events/{eventId}', async (event) => {
    const snapshot = event.data?.after ?? event.data;
    if (!snapshot)
        return null;
    const data = snapshot.data() || {};
    const targetUserIds = normalizeTargetUserIds(data.targetUserIds);
    if (targetUserIds.length === 0)
        return null;
    const { teamId, eventId } = event.params;
    await Promise.all(targetUserIds.map((userId) => {
        const notification = buildNotificationForUser(data, userId);
        return writeUserNotification(userId, {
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
        }, eventId);
    }));
    return null;
});
//# sourceMappingURL=conversation-events.js.map