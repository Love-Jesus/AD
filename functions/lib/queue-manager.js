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
        // Get agent user data for role info
        const agentUserRef = db.collection('users').doc(agentId);
        const agentUserDoc = await agentUserRef.get();
        if (!agentUserDoc.exists) {
            logger.error(`Agent user data ${agentId} not found while checking overflow chats.`);
            return;
        }
        const agentUserData = agentUserDoc.data();
        const agentRole = agentTeamData.role || 'general';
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
        // Get agent data
        const agentDoc = await db.collection('users').doc(agentId).get();
        if (!agentDoc.exists) {
            logger.error(`Agent ${agentId} not found while assigning queued chat.`);
            return;
        }
        const agentData = agentDoc.data();
        // Update the chat session in Realtime Database
        const sessionRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`);
        await sessionRef.update({
            status: 'assigned', // New status: assigned but not yet connected
            agentId: agentId,
            agentName: agentData?.displayName || agentData?.name || 'Support Agent',
            assignedAt: { '.sv': 'timestamp' },
            assignmentPending: false // Clear pending status
        });
        // Update the agent's status in Firestore with multi-chat support
        const agentTeamMemberRef = db.collection('teamMembers').doc(agentId);
        const agentTeamMemberDoc = await agentTeamMemberRef.get();
        const agentTeamData = agentTeamMemberDoc.data();
        const currentChatCount = (agentTeamData?.activeChatCount || 0) + 1;
        const maxChats = agentTeamData?.maxConcurrentChats || 3;
        await agentTeamMemberRef.update({
            activeChatCount: currentChatCount,
            currentChatSessionId: sessionId, // Keep for backward compatibility
            isAvailable: currentChatCount < maxChats // Still available if under capacity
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
exports.handleFallback = (0, scheduler_1.onSchedule)('every 5 minutes', async (event) => {
    logger.info('Running handleFallback scheduled function.');
    try {
        const now = new Date();
        // Get all queued chats
        const queuedChatsSnapshot = await db.collection('chat_queue')
            .where('status', '==', 'in_queue')
            .get();
        if (queuedChatsSnapshot.empty) {
            logger.info('No chats in queue to process for fallback.');
            return;
        }
        const batch = db.batch();
        let processedCount = 0;
        for (const doc of queuedChatsSnapshot.docs) {
            const queuedChatData = doc.data();
            const sessionId = queuedChatData.sessionId;
            const widgetId = queuedChatData.widgetId;
            const queuedAt = queuedChatData.queuedAt instanceof Date ? queuedChatData.queuedAt : queuedChatData.queuedAt.toDate();
            // Fetch widget config to get queueTimeoutSeconds and fallbackMessage
            const widgetConfigDoc = await db.collection('widgets').doc(widgetId).get();
            const widgetConfig = widgetConfigDoc.data();
            const queueTimeoutSeconds = widgetConfig?.features?.chat?.queueTimeoutSeconds || 300; // Default to 5 minutes
            const fallbackMessage = widgetConfig?.features?.chat?.fallbackMessage || "All agents are currently busy. Please leave a message or schedule a callback.";
            const enableCallbackOption = widgetConfig?.features?.chat?.enableCallbackOption ?? true; // Default to true
            const timeInQueueSeconds = (now.getTime() - queuedAt.getTime()) / 1000;
            if (timeInQueueSeconds >= queueTimeoutSeconds) {
                logger.info(`Session ${sessionId} exceeded queue timeout. Triggering fallback.`);
                // Update session status in Realtime Database
                const sessionRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`);
                await sessionRef.update({
                    status: 'fallback_triggered',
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
                    enableCallbackOption: enableCallbackOption // Pass this to client for UI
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
    }
    catch (error) {
        logger.error('Error in handleFallback scheduled function:', error);
    }
});
/**
 * Triggered when a chat session ends.
 * Updates the assigned agent's availability status.
 */
exports.onChatSessionEnd = (0, database_1.onValueUpdated)('widget_sessions/{widgetId}/{sessionId}/status', async (event) => {
    const { widgetId, sessionId } = event.params;
    const newValue = event.data.after.val();
    const previousValue = event.data.before.val();
    // Only proceed if status changed to 'ended'
    if (newValue === 'ended' && previousValue !== 'ended') {
        logger.info(`Chat session ${sessionId} in widget ${widgetId} has ended.`);
        try {
            const sessionRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`);
            const sessionSnapshot = await sessionRef.get();
            const sessionData = sessionSnapshot.val();
            if (sessionData && sessionData.agentId) {
                const teamId = sessionData.teamId;
                const agentId = sessionData.agentId;
                if (teamId && agentId) {
                    const agentTeamMemberRef = db.collection('teamMembers').doc(agentId);
                    const agentTeamMemberDoc = await agentTeamMemberRef.get();
                    if (agentTeamMemberDoc.exists) {
                        const agentTeamData = agentTeamMemberDoc.data();
                        const currentChatCount = Math.max((agentTeamData.activeChatCount || 1) - 1, 0);
                        const maxChats = agentTeamData.maxConcurrentChats || 3;
                        await agentTeamMemberRef.update({
                            activeChatCount: currentChatCount,
                            currentChatSessionId: currentChatCount === 0 ? null : agentTeamData.currentChatSessionId, // Clear if no active chats
                            isAvailable: currentChatCount < maxChats // Available if under capacity
                        });
                        logger.info(`Agent ${agentId} chat count decremented to ${currentChatCount} after session ${sessionId} ended.`);
                    }
                }
                else {
                    logger.warn(`Missing teamId or agentId for session ${sessionId} to update agent status.`);
                }
            }
            else {
                logger.info(`Session ${sessionId} ended without an assigned agent or session data.`);
            }
        }
        catch (error) {
            logger.error(`Error updating agent status after session ${sessionId} ended:`, error);
        }
    }
});
//# sourceMappingURL=queue-manager.js.map