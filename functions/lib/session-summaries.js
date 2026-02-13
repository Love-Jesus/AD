"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.syncSessionSummaryOnSessionUpdate = exports.syncSessionSummaryOnMessageCreate = void 0;
/**
 * Session summary synchronization
 *
 * Keeps team-scoped Firestore session_summaries subcollections in sync with RTDB
 * so the inbox can paginate efficiently without scanning all RTDB sessions.
 */
const database_1 = require("firebase-functions/v2/database");
const app_1 = require("firebase-admin/app");
const database_2 = require("firebase-admin/database");
const firestore_1 = require("firebase-admin/firestore");
const logger_1 = require("./utils/logger");
// Initialize Firebase Admin SDK (if not already done)
try {
    (0, app_1.initializeApp)();
}
catch (error) {
    // App already initialized
}
const db = (0, firestore_1.getFirestore)();
let databaseInstance = null;
const getRtdb = () => {
    if (!databaseInstance) {
        databaseInstance = (0, database_2.getDatabase)();
    }
    return databaseInstance;
};
const logger = (0, logger_1.createLogger)('SessionSummaries');
const SUMMARY_COLLECTION = 'session_summaries';
const stripHtml = (value) => value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const buildSortKey = (timestamp, suffix) => {
    const padded = String(Math.max(0, timestamp)).padStart(13, '0');
    return suffix ? `${padded}_${suffix}` : padded;
};
const pickVisitor = (visitor) => {
    if (!visitor || typeof visitor !== 'object')
        return null;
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
const getSummaryDoc = (teamId, sessionId) => db.collection('teams').doc(teamId).collection(SUMMARY_COLLECTION).doc(sessionId);
const isRenderableSender = (sender) => sender === 'visitor' || sender === 'agent';
exports.syncSessionSummaryOnMessageCreate = (0, database_1.onValueCreated)('widget_sessions/{widgetId}/{sessionId}/messages/{messageId}', async (event) => {
    const { widgetId, sessionId, messageId } = event.params;
    const snapshot = 'after' in event.data ? event.data.after : event.data;
    const message = snapshot?.val ? snapshot.val() : null;
    if (!message)
        return null;
    try {
        const sessionRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`);
        const sessionSnapshot = await sessionRef.once('value');
        const sessionData = sessionSnapshot.val();
        if (!sessionData || !sessionData.teamId) {
            logger.warn('Missing session data for message summary sync', { widgetId, sessionId, messageId });
            return null;
        }
        const teamId = sessionData.teamId;
        const timestamp = typeof message.timestamp === 'number' && Number.isFinite(message.timestamp)
            ? message.timestamp
            : Date.now();
        const sender = typeof message.sender === 'string'
            ? message.sender
            : (message.isUser ? 'visitor' : 'bot');
        const isInternal = message.isInternal === true;
        const text = typeof message.text === 'string' ? message.text : '';
        const preview = text ? stripHtml(text).slice(0, 280) : '';
        const updatePayload = {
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
            updatedAt: firestore_1.FieldValue.serverTimestamp()
        };
        if (isRenderableSender(sender) && !isInternal && preview) {
            updatePayload.lastMessageText = preview;
            updatePayload.lastMessageAt = timestamp;
            updatePayload.lastMessageSender = sender;
            updatePayload.lastMessageSortKey = buildSortKey(timestamp, messageId);
        }
        await getSummaryDoc(teamId, sessionId).set(updatePayload, { merge: true });
    }
    catch (error) {
        logger.error('Failed to sync session summary on message create', { widgetId, sessionId, messageId, error });
    }
    return null;
});
exports.syncSessionSummaryOnSessionUpdate = (0, database_1.onValueUpdated)('widget_sessions/{widgetId}/{sessionId}', async (event) => {
    const { widgetId, sessionId } = event.params;
    const before = event.data.before.val() || {};
    const after = event.data.after.val() || {};
    if (!after || !after.teamId)
        return null;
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
    if (!hasRelevantChange)
        return null;
    const teamId = after.teamId;
    const updatePayload = {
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
        updatedAt: firestore_1.FieldValue.serverTimestamp()
    };
    const lastMessageTimestamp = typeof after.lastMessageTimestamp === 'number' && Number.isFinite(after.lastMessageTimestamp)
        ? after.lastMessageTimestamp
        : null;
    if (lastMessageTimestamp && before.lastMessageTimestamp !== lastMessageTimestamp) {
        updatePayload.lastActivityAt = lastMessageTimestamp;
        updatePayload.lastActivitySortKey = buildSortKey(lastMessageTimestamp);
    }
    try {
        await getSummaryDoc(teamId, sessionId).set(updatePayload, { merge: true });
    }
    catch (error) {
        logger.error('Failed to sync session summary on session update', { widgetId, sessionId, error });
    }
    return null;
});
//# sourceMappingURL=session-summaries.js.map