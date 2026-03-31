"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.onChatSessionEnd = exports.handleFallback = exports.onAgentStatusChange = void 0;
const firestore_1 = require("firebase-functions/v2/firestore");
const database_1 = require("firebase-functions/v2/database");
const scheduler_1 = require("firebase-functions/v2/scheduler");
const app_1 = require("firebase-admin/app");
const firestore_2 = require("firebase-admin/firestore");
const database_2 = require("firebase-admin/database");
const logger_1 = require("./utils/logger");
const lifecycle_transitions_1 = require("./lifecycle-transitions");
const lifecycle_contract_1 = require("./lifecycle-contract");
// Initialize Firebase Admin SDK (if not already done)
try {
    (0, app_1.initializeApp)();
}
catch (error) {
    // App already initialized
}
// Get Firestore and Realtime Database instances
const db = (0, firestore_2.getFirestore)();
let rtdbInstance = null;
const getRtdb = () => {
    if (!rtdbInstance) {
        rtdbInstance = (0, database_2.getDatabase)();
    }
    return rtdbInstance;
};
// Create a logger for this module
const logger = (0, logger_1.createLogger)('QueueManager');
const MAX_FALLBACK_CHATS_PER_RUN = 300;
const DEFAULT_QUEUE_TIMEOUT_SECONDS = 300;
const DEFAULT_FALLBACK_MESSAGE = 'All agents are currently busy. Please leave a message or schedule a callback.';
const toDate = (value) => {
    if (!value)
        return null;
    if (value instanceof Date)
        return value;
    if (typeof value === 'number' && Number.isFinite(value))
        return new Date(value);
    if (typeof value.toDate === 'function') {
        return value.toDate();
    }
    return null;
};
/**
 * Assigns the oldest overflow chat to an available agent for manual follow-up.
 * @param agentId The ID of the agent who just became available.
 * @param teamId The ID of the team the agent belongs to.
 */
async function assignOverflowChat(agentId, teamId) {
    logger.info(`Checking for overflow chats to assign to agent ${agentId} in team ${teamId}`);
    try {
        // Get agent team membership data
        const agentTeamMemberRef = db.collection('teamMembers').doc(agentId);
        const agentTeamMemberDoc = await agentTeamMemberRef.get();
        if (!agentTeamMemberDoc.exists) {
            logger.error(`Agent ${agentId} not found in teamMembers collection while checking overflow chats.`);
            return;
        }
        const agentTeamData = agentTeamMemberDoc.data();
        // Verify agent belongs to the correct team
        if (!agentTeamData || agentTeamData.teamId !== teamId) {
            logger.error(`Agent ${agentId} does not belong to team ${teamId}.`);
            return;
        }
        const agentRole = agentTeamData.role || agentTeamData.department || agentTeamData.jobRole || 'general';
        // Find the oldest overflow chat for this team, prioritizing by agent role
        let overflowChatSnapshot = await db.collection('chat_overflow')
            .where('teamId', '==', teamId)
            .where('status', '==', 'overflow_triggered')
            .where('chatType', '==', agentRole) // Try to match agent's role first
            .orderBy('overflowTriggeredAt', 'asc')
            .limit(1)
            .get();
        // If no role-specific overflow chats, get any overflow chat
        if (overflowChatSnapshot.empty) {
            overflowChatSnapshot = await db.collection('chat_overflow')
                .where('teamId', '==', teamId)
                .where('status', '==', 'overflow_triggered')
                .orderBy('overflowTriggeredAt', 'asc')
                .limit(1)
                .get();
        }
        if (overflowChatSnapshot.empty) {
            logger.info(`No overflow chats found for team ${teamId}. Checking regular queue.`);
            return false; // Return false to indicate no overflow chat was assigned
        }
        const overflowChatDoc = overflowChatSnapshot.docs[0];
        const overflowChatData = overflowChatDoc.data();
        const sessionId = overflowChatData.sessionId;
        // Update overflow status to indicate manual follow-up assigned
        await overflowChatDoc.ref.update({
            status: 'manual_followup_assigned',
            assignedAgentId: agentId,
            assignedAt: new Date()
        });
        logger.info(`Overflow chat ${sessionId} assigned to agent ${agentId} for manual follow-up.`);
        return true; // Return true to indicate overflow chat was assigned
    }
    catch (error) {
        logger.error(`Error assigning overflow chat for agent ${agentId} in team ${teamId}:`, error);
        return false;
    }
}
/**
 * Assigns the oldest queued chat to an available agent.
 * @param agentId The ID of the agent who just became available.
 * @param teamId The ID of the team the agent belongs to.
 */
async function assignQueuedChat(agentId, teamId) {
    logger.info(`Attempting to assign queued chat for agent ${agentId} in team ${teamId}`);
    try {
        // Find the oldest queued chat for this team
        const queuedChatSnapshot = await db.collection('chat_queue')
            .where('teamId', '==', teamId)
            .where('status', '==', 'in_queue')
            .orderBy('queuedAt', 'asc')
            .limit(1)
            .get();
        if (queuedChatSnapshot.empty) {
            logger.info(`No queued chats found for team ${teamId}. Agent ${agentId} remains available.`);
            return;
        }
        const queuedChatDoc = queuedChatSnapshot.docs[0];
        const queuedChatData = queuedChatDoc.data();
        const sessionId = queuedChatData.sessionId;
        const widgetId = queuedChatData.widgetId;
        // Get agent data from teamMembers (routing authority).
        const agentDoc = await db.collection('teamMembers').doc(agentId).get();
        if (!agentDoc.exists) {
            logger.error(`Agent ${agentId} not found while assigning queued chat.`);
            return;
        }
        const agentData = agentDoc.data();
        await (0, lifecycle_transitions_1.applySessionTransition)({
            widgetId,
            sessionId,
            action: 'assign_agent',
            actorType: 'system',
            actorId: 'queue-manager',
            source: 'queue_manager.assignQueuedChat',
            reason: 'queue_auto_assign',
            idempotencyKey: `queue_auto_assign:${widgetId}:${sessionId}:${agentId}`,
            payload: {
                assigneeUserId: agentId
            }
        });
        // Compatibility metadata for existing UI surfaces that still display agent card details.
        await getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`).update({
            agentId: agentId,
            agentName: agentData?.displayName || agentData?.name || 'Support Agent'
        });
        // Remove the chat from the queue collection
        await queuedChatDoc.ref.delete();
        // Add a system message to the chat
        const messagesRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}/messages`);
        await messagesRef.push({
            text: `${agentData?.displayName || agentData?.name || 'An agent'} has been assigned to your chat.`,
            isUser: false,
            timestamp: { '.sv': 'timestamp' },
            sender: 'bot',
            visitorUid: queuedChatData.visitorUid
        });
        logger.info(`Queued chat ${sessionId} assigned to agent ${agentId} in team ${teamId}.`);
    }
    catch (error) {
        logger.error(`Error assigning queued chat for agent ${agentId} in team ${teamId}:`, error);
    }
}
/**
 * Triggered when an agent's availability status changes.
 * If an agent becomes available, it attempts to assign them overflow chats first, then queued chats.
 */
exports.onAgentStatusChange = (0, firestore_1.onDocumentUpdated)('teamMembers/{agentId}', async (event) => {
    const { agentId } = event.params;
    const newValue = event.data?.after.data();
    const previousValue = event.data?.before.data();
    if (!newValue || !previousValue) {
        logger.warn(`Missing data for agent status change: ${agentId}`);
        return;
    }
    const teamId = newValue.teamId;
    if (!teamId) {
        logger.warn(`No teamId found for agent ${agentId}`);
        return;
    }
    // Check if agent gained capacity (became available or increased capacity)
    const previousChatCount = previousValue.activeChatCount || 0;
    const newChatCount = newValue.activeChatCount || 0;
    const maxChats = newValue.maxConcurrentChats || 3;
    const hasCapacity = newChatCount < maxChats;
    const gainedCapacity = (previousChatCount >= maxChats && hasCapacity) ||
        (previousValue.isAvailable === false && newValue.isAvailable === true);
    if (gainedCapacity && hasCapacity) {
        logger.info(`Agent ${agentId} in team ${teamId} gained capacity. Checking for overflow and queued chats.`);
        // First, try to assign overflow chats (higher priority for sales leads)
        const overflowAssigned = await assignOverflowChat(agentId, teamId);
        // If no overflow chat was assigned, try regular queue
        if (!overflowAssigned) {
            await assignQueuedChat(agentId, teamId);
        }
    }
});
/**
 * Triggered periodically to handle queued chats that have exceeded their timeout.
 * It updates the session status to 'fallback_triggered' and sends a fallback message.
 */
exports.handleFallback = (0, scheduler_1.onSchedule)('every 5 minutes', async (_event) => {
    logger.info('Running handleFallback scheduled function.');
    try {
        const now = new Date();
        let queuedChatsSnapshot;
        try {
            queuedChatsSnapshot = await db.collection('chat_queue')
                .where('status', '==', 'in_queue')
                .orderBy('queuedAt', 'asc')
                .limit(MAX_FALLBACK_CHATS_PER_RUN)
                .get();
        }
        catch (error) {
            logger.warn('Falling back to non-ordered queue scan (likely missing index)', {
                code: error?.code,
                message: error?.message
            });
            queuedChatsSnapshot = await db.collection('chat_queue')
                .where('status', '==', 'in_queue')
                .limit(MAX_FALLBACK_CHATS_PER_RUN)
                .get();
        }
        if (queuedChatsSnapshot.empty) {
            logger.info('No chats in queue to process for fallback.');
            return;
        }
        const widgetConfigCache = new Map();
        const resolveWidgetFallbackConfig = async (widgetId) => {
            const cached = widgetConfigCache.get(widgetId);
            if (cached)
                return cached;
            const widgetConfigDoc = await db.collection('widgets').doc(widgetId).get();
            const widgetConfig = widgetConfigDoc.data();
            const resolved = {
                queueTimeoutSeconds: widgetConfig?.features?.chat?.queueTimeoutSeconds || DEFAULT_QUEUE_TIMEOUT_SECONDS,
                fallbackMessage: widgetConfig?.features?.chat?.fallbackMessage || DEFAULT_FALLBACK_MESSAGE,
                enableCallbackOption: widgetConfig?.features?.chat?.enableCallbackOption ?? true
            };
            widgetConfigCache.set(widgetId, resolved);
            return resolved;
        };
        const batch = db.batch();
        let processedCount = 0;
        for (const doc of queuedChatsSnapshot.docs) {
            const queuedChatData = doc.data();
            const sessionId = queuedChatData.sessionId;
            const widgetId = queuedChatData.widgetId;
            if (!sessionId || !widgetId) {
                logger.warn('Skipping malformed queued chat record', { docId: doc.id });
                continue;
            }
            const queuedAt = toDate(queuedChatData.queuedAt);
            if (!queuedAt) {
                logger.warn('Skipping queued chat with invalid queuedAt', { sessionId, widgetId, queuedAt: queuedChatData.queuedAt });
                continue;
            }
            const { queueTimeoutSeconds, fallbackMessage, enableCallbackOption } = await resolveWidgetFallbackConfig(widgetId);
            const timeInQueueSeconds = (now.getTime() - queuedAt.getTime()) / 1000;
            if (timeInQueueSeconds >= queueTimeoutSeconds) {
                logger.info(`Session ${sessionId} exceeded queue timeout. Triggering fallback.`);
                await (0, lifecycle_transitions_1.applySessionTransition)({
                    widgetId,
                    sessionId,
                    action: 'queue_for_human',
                    actorType: 'system',
                    actorId: 'queue-manager',
                    source: 'queue_manager.handleFallback',
                    reason: 'queue_timeout_fallback',
                    idempotencyKey: `fallback_queue:${widgetId}:${sessionId}`
                });
                const sessionRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`);
                await sessionRef.update({
                    fallbackTriggeredAt: { '.sv': 'timestamp' }
                });
                // Add fallback system message to the chat
                const messagesRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}/messages`);
                await messagesRef.push({
                    text: fallbackMessage,
                    isUser: false,
                    timestamp: { '.sv': 'timestamp' },
                    sender: 'bot',
                    visitorUid: queuedChatData.visitorUid,
                    enableCallbackOption // Pass this to client for UI
                });
                // Remove from chat_queue collection
                batch.delete(doc.ref);
                processedCount++;
            }
        }
        if (processedCount > 0) {
            await batch.commit();
            logger.info(`Processed ${processedCount} chats for fallback.`);
        }
        else {
            logger.info('No chats required fallback processing.');
        }
        if (queuedChatsSnapshot.size >= MAX_FALLBACK_CHATS_PER_RUN) {
            logger.warn('Fallback processor reached per-run cap; backlog may remain', {
                cap: MAX_FALLBACK_CHATS_PER_RUN,
                scanned: queuedChatsSnapshot.size
            });
        }
    }
    catch (error) {
        logger.error('Error in handleFallback scheduled function:', error);
    }
});
/**
 * Triggered on session updates to observe ownership transitions.
 * Capacity side effects are handled centrally inside the lifecycle transition helper.
 */
exports.onChatSessionEnd = (0, database_1.onValueUpdated)('widget_sessions/{widgetId}/{sessionId}', async (event) => {
    const { widgetId, sessionId } = event.params;
    const beforeRaw = event.data.before.val() || {};
    const afterRaw = event.data.after.val() || {};
    const before = (0, lifecycle_contract_1.normalizeCanonicalSessionState)(beforeRaw);
    const after = (0, lifecycle_contract_1.normalizeCanonicalSessionState)(afterRaw);
    const ownerReleased = before.ownerType === 'agent' && after.ownerType !== 'agent';
    if (ownerReleased) {
        logger.info('Canonical owner moved away from agent. Capacity is handled by transition helper.', {
            widgetId,
            sessionId,
            previousOwnerId: before.ownerId,
            nextOwnerType: after.ownerType
        });
    }
});
//# sourceMappingURL=queue-manager.js.map