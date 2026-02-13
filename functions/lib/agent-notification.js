"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.endChatSession = exports.reopenChatSession = exports.handleAgentAssignment = exports.assignChatSession = exports.notifyMentionsOnMessageCreate = exports.notifyAssignedAgentOnAssignedUserChange = exports.notifyAgentsOnRequest = void 0;
/**
 * Agent Notification Functions
 *
 * This module provides Firebase Functions for notifying agents when a visitor requests support.
 */
const database_1 = require("firebase-functions/v2/database");
const https_1 = require("firebase-functions/v2/https");
const https_2 = require("firebase-functions/v1/https");
const app_1 = require("firebase-admin/app");
const database_2 = require("firebase-admin/database");
const firestore_1 = require("firebase-admin/firestore");
const messaging_1 = require("firebase-admin/messaging");
const logger_1 = require("./utils/logger");
// Initialize Firebase Admin SDK (if not already done)
try {
    (0, app_1.initializeApp)();
}
catch (error) {
    // App already initialized
}
// Get Firestore and Realtime Database instances
const db = (0, firestore_1.getFirestore)();
let databaseInstance = null;
const getRtdb = () => {
    if (!databaseInstance) {
        databaseInstance = (0, database_2.getDatabase)();
    }
    return databaseInstance;
};
const messaging = (0, messaging_1.getMessaging)();
// Create a logger for this module
const logger = (0, logger_1.createLogger)('AgentNotification');
const writeUserNotification = async (userId, payload, dedupeKey) => {
    const notificationsRef = db.collection('users').doc(userId).collection('notifications').doc(dedupeKey);
    try {
        await notificationsRef.create({
            ...payload,
            dedupeKey,
            createdAt: firestore_1.FieldValue.serverTimestamp(),
            readAt: null
        });
    }
    catch (error) {
        const code = error?.code || error?.details;
        if (code === 6 || code === 'already-exists') {
            return;
        }
        logger.error('Failed to write notification', { userId, dedupeKey, error });
    }
};
const stripHtml = (value) => value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const extractMentionUserIds = (value) => {
    const ids = new Set();
    const dataIdRegex = /data-id="([^"]+)"/g;
    let match;
    while ((match = dataIdRegex.exec(value)) !== null) {
        if (match[1])
            ids.add(match[1]);
    }
    const tokenRegex = /@\[(.+?)\]/g;
    while ((match = tokenRegex.exec(value)) !== null) {
        if (match[1])
            ids.add(match[1]);
    }
    return Array.from(ids);
};
const normalizeDepartment = (value) => {
    if (!value)
        return null;
    const val = value.trim().toLowerCase();
    if (val === 'sales' || val === 'sell' || val === 'sdr' || val === 'ae')
        return 'sales';
    if (val === 'support' || val === 'help' || val === 'cs' || val === 'customer support')
        return 'support';
    if (val === 'general' || val === 'all' || val === 'any')
        return 'general';
    if (val.includes('sale'))
        return 'sales';
    if (val.includes('support'))
        return 'support';
    return null;
};
const isActiveTeamMemberStatus = (status) => {
    if (!status)
        return true;
    return status !== 'removed' && status !== 'invited';
};
const notifyAssignedAgent = async ({ widgetId, sessionId, sessionData, teamId, chatType, sessionRef }) => {
    const assignedUserId = sessionData.assignedUserId;
    if (!assignedUserId) {
        logger.error(`Assignment requested but no assignedUserId found for session ${sessionId}`);
        return { success: false, error: 'No assigned user for assignment' };
    }
    if (sessionData.lastAssignmentRequestId) {
        const notifyRef = sessionRef.child('lastNotifiedAssignmentRequestId');
        const notifyResult = await notifyRef.transaction((current) => {
            if (current === sessionData.lastAssignmentRequestId) {
                return;
            }
            return sessionData.lastAssignmentRequestId;
        });
        if (!notifyResult.committed) {
            return { success: true, alreadyNotified: true, assignedUserId };
        }
    }
    await sessionRef.update({
        assignmentPending: true,
        agentNotifiedAt: { '.sv': 'timestamp' }
    });
    const usersRef = db.collection('users');
    const assignedUserDoc = await usersRef.doc(assignedUserId).get();
    if (!assignedUserDoc.exists) {
        logger.error(`Assigned user ${assignedUserId} not found`);
        return { success: false, error: 'Assigned user not found' };
    }
    const assignedUserData = assignedUserDoc.data();
    const assignedByAI = sessionData.assignedByAI === true;
    if (assignedUserData?.fcmToken) {
        try {
            const notificationTitle = assignedByAI ? 'Chat Assigned by AI' : 'Chat Assigned';
            const notificationBody = `You've been assigned a ${chatType || 'general'} chat. Click to review and join.`;
            await messaging.send({
                token: assignedUserData.fcmToken,
                notification: {
                    title: notificationTitle,
                    body: notificationBody
                },
                data: {
                    widgetId,
                    sessionId,
                    teamId,
                    chatType: chatType || 'general',
                    type: assignedByAI ? 'ai_assignment' : 'manual_assignment'
                }
            });
            logger.info(`Assignment notification sent to user ${assignedUserId}`);
        }
        catch (error) {
            logger.error(`Error sending assignment notification to user ${assignedUserId}:`, error);
        }
    }
    const assignmentRequestId = sessionData.lastAssignmentRequestId || 'assignment';
    const assignmentDedupeKey = `assignment_${widgetId}_${sessionId}_${assignmentRequestId}`;
    await writeUserNotification(assignedUserId, {
        type: 'assignment',
        widgetId,
        sessionId,
        teamId,
        title: assignedByAI ? 'Chat assigned by AI' : 'Chat assigned',
        body: `Assigned ${chatType || 'general'} chat${sessionData.assignmentReason ? ` · ${sessionData.assignmentReason}` : ''}`,
        actorUserId: sessionData.assignedBy || undefined
    }, assignmentDedupeKey);
    return { success: true, assigned: true, assignedUserId };
};
/**
 * Notify agents when a visitor requests support or is assigned to a specific agent
 *
 * This function is triggered when a session's status changes to 'agent_requested' or 'assigned_pending'.
 * For 'agent_requested': finds available agents and notifies all of them.
 * For 'assigned_pending': notifies only the specific assigned user.
 */
exports.notifyAgentsOnRequest = (0, database_1.onValueUpdated)('widget_sessions/{widgetId}/{sessionId}/status', async (event) => {
    const { widgetId, sessionId } = event.params;
    const newValue = event.data.after.val();
    const previousValue = event.data.before.val();
    // Only proceed if status changed to agent_requested or assigned_pending
    const isAgentRequested = previousValue !== 'agent_requested' && newValue === 'agent_requested';
    const isAssignedPending = previousValue !== 'assigned_pending' && newValue === 'assigned_pending';
    if (isAgentRequested || isAssignedPending) {
        logger.info(`Agent requested for session ${sessionId} in widget ${widgetId}`);
        try {
            // Get session data
            const sessionRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`);
            const sessionSnapshot = await sessionRef.once('value');
            const sessionData = sessionSnapshot.val();
            if (!sessionData) {
                logger.error(`Session data not found for ${sessionId}`);
                return null;
            }
            const teamId = sessionData.teamId;
            if (!teamId) {
                logger.error(`No teamId found for session ${sessionId}`);
                return null;
            }
            // Get widget configuration for enhanced routing decisions
            const widgetConfigRef = db.collection('widgets').doc(widgetId);
            const widgetConfigDoc = await widgetConfigRef.get();
            const widgetConfig = widgetConfigDoc.exists ? widgetConfigDoc.data() : null;
            let chatConfig = {
                ...(widgetConfig?.features?.chat || {}),
                ...(widgetConfig?.chatConfig || {})
            };
            try {
                const teamDoc = await db.collection('teams').doc(teamId).get();
                const teamData = teamDoc.exists ? teamDoc.data() : null;
                const teamHandoff = teamData?.handoff_settings;
                if (teamHandoff) {
                    chatConfig = {
                        ...chatConfig,
                        handoff: {
                            ...(teamHandoff || {}),
                            ...(chatConfig.handoff || {}),
                            capture: {
                                ...(teamHandoff?.capture || {}),
                                ...(chatConfig.handoff?.capture || {}),
                                fields: {
                                    ...(teamHandoff?.capture?.fields || {}),
                                    ...(chatConfig.handoff?.capture?.fields || {})
                                }
                            }
                        }
                    };
                }
            }
            catch (error) {
                logger.warn('Failed to load team handoff settings', error);
            }
            const enableMultiChat = chatConfig.enableMultiChat !== false; // Default to true
            const maxConcurrentChatsDefault = chatConfig.maxConcurrentChatsDefault || 3;
            const chatType = sessionData.chatType; // 'sales', 'support', 'general'
            // Handoff/queue configuration (new, optional)
            const handoffConfig = chatConfig?.handoff || {};
            const handoffCapture = handoffConfig?.capture || {};
            const handoffFields = handoffCapture?.fields || {};
            const captureEnabled = handoffCapture?.enabled !== false;
            const queueMessage = handoffConfig?.queueMessage ||
                chatConfig.queueMessage ||
                "Our team is helping other customers right now. Estimated wait: ~5 minutes. I can keep helping while we connect you. Want faster help? Leave your email + question and we'll follow up.";
            const privacyNote = handoffCapture?.privacyNote ||
                "We'll use this to follow up about your request.";
            const reasonOptions = handoffCapture?.reasonOptions || ["Sales", "Support", "Billing", "Other"];
            const showEmailInput = captureEnabled && handoffFields.email !== false; // default true
            const showPhoneInput = captureEnabled && handoffFields.phone === true; // default false
            const showDescriptionInput = captureEnabled && handoffFields.description !== false; // default true
            const showReasonInput = captureEnabled && handoffFields.reason !== false; // default true
            // Update session with agent request timestamp
            await sessionRef.update({
                agentRequestedAt: { '.sv': 'timestamp' }
            });
            const leadNoteSent = !!sessionData.handoffLeadNoteSentAt;
            const visitor = sessionData.visitor || {};
            const qualificationAnswers = sessionData.qualificationAnswers ||
                sessionData.visitor?.qualificationAnswers ||
                {};
            const leadReason = qualificationAnswers.reason || null;
            const leadDescription = qualificationAnswers.description || null;
            const leadEmail = visitor.email || null;
            const leadPhone = visitor.phone || null;
            const leadName = visitor.name || null;
            const leadChatType = sessionData.chatType || (leadReason ? normalizeDepartment(leadReason) : null);
            if (!leadNoteSent && (leadReason || leadDescription || leadEmail || leadPhone || leadName)) {
                const noteLines = ['Lead details'];
                const summaryText = leadDescription || leadReason || null;
                if (summaryText)
                    noteLines.push(`Summary: ${summaryText}`);
                if (leadChatType)
                    noteLines.push(`Department: ${leadChatType}`);
                if (leadReason)
                    noteLines.push(`Reason: ${leadReason}`);
                if (leadName)
                    noteLines.push(`Name: ${leadName}`);
                if (leadEmail)
                    noteLines.push(`Email: ${leadEmail}`);
                if (leadPhone)
                    noteLines.push(`Phone: ${leadPhone}`);
                if (leadDescription)
                    noteLines.push(`Notes: ${leadDescription}`);
                try {
                    await sessionRef.child('messages').push({
                        text: noteLines.join('\n'),
                        isUser: false,
                        sender: 'bot',
                        isInternal: true,
                        timestamp: { '.sv': 'timestamp' },
                        visitorUid: sessionData.visitorUid || 'unknown'
                    });
                    await sessionRef.update({
                        handoffLeadNoteSentAt: { '.sv': 'timestamp' }
                    });
                }
                catch (error) {
                    logger.warn('Failed to add internal lead note', error);
                }
            }
            // Enhanced agent finding with capacity awareness and department filtering
            const teamMembersRef = db.collection('teamMembers');
            // Build query for team members (online/away handled on member doc)
            const agentsQuery = teamMembersRef.where('teamId', '==', teamId);
            const agentsSnapshot = await agentsQuery.get();
            // Get team members and their user data for capacity + notifications
            let availableAgents = [];
            if (!agentsSnapshot.empty) {
                const teamMembers = agentsSnapshot.docs.map(doc => ({
                    ...doc.data(),
                    id: doc.id
                }));
                // Get user data for each team member to check capacity + FCM token
                const usersRef = db.collection('users');
                const userPromises = teamMembers.map(member => usersRef.doc(member.id).get());
                const userSnapshots = await Promise.all(userPromises);
                // Filter agents by online status and availability
                const normalizedChatType = normalizeDepartment(chatType);
                const onlineAgents = teamMembers.filter((member, index) => {
                    if (member.status !== 'online' || member.isAvailable !== true) {
                        return false;
                    }
                    if (chatConfig.enableDepartmentRouting && normalizedChatType) {
                        const userDoc = userSnapshots[index];
                        const userData = userDoc.exists ? userDoc.data() : undefined;
                        const userDept = normalizeDepartment(userData?.department) ||
                            normalizeDepartment(userData?.jobRole) ||
                            normalizeDepartment(member.department) ||
                            normalizeDepartment(member.jobRole) ||
                            normalizeDepartment(member.role);
                        return userDept === normalizedChatType;
                    }
                    return true;
                });
                if (enableMultiChat) {
                    // Filter by capacity
                    availableAgents = onlineAgents.map(agent => {
                        const userDoc = userSnapshots[teamMembers.findIndex(m => m.id === agent.id)];
                        const userData = userDoc?.exists ? userDoc.data() : undefined;
                        return {
                            ...agent,
                            ...(userData || {}), // Include user data like activeChatCount, maxConcurrentChats, fcmToken
                            status: agent.status,
                            isAvailable: agent.isAvailable
                        };
                    }).filter(agent => {
                        const currentChats = agent.activeChatCount ?? 0;
                        const maxChats = agent.maxConcurrentChats ?? maxConcurrentChatsDefault;
                        return currentChats < maxChats;
                    });
                    logger.info(`Multi-chat enabled: ${onlineAgents.length} online agents, ${availableAgents.length} have capacity`);
                }
                else {
                    // Traditional single-chat: only agents with no active chats
                    availableAgents = onlineAgents.map(agent => {
                        const userDoc = userSnapshots[teamMembers.findIndex(m => m.id === agent.id)];
                        const userData = userDoc?.exists ? userDoc.data() : undefined;
                        return {
                            ...agent,
                            ...(userData || {}),
                            status: agent.status,
                            isAvailable: agent.isAvailable
                        };
                    }).filter(agent => !agent.currentChatSessionId && (agent.activeChatCount || 0) === 0);
                    logger.info(`Single-chat mode: ${onlineAgents.length} online agents, ${availableAgents.length} available`);
                }
            }
            if (availableAgents.length === 0) {
                logger.warn(`No available agents found for team ${teamId}. Queueing session ${sessionId}.`);
                const waitMessageSentAt = sessionData?.handoff?.waitMessageSentAt || sessionData?.waitMessageSentAt;
                const updatePayload = {
                    status: 'in_queue',
                    queuedAt: { '.sv': 'timestamp' },
                    noAgentsAvailable: true,
                    assignmentPending: true,
                    'handoff/state': 'pending',
                    'handoff/enqueuedAt': { '.sv': 'timestamp' }
                };
                if (!waitMessageSentAt) {
                    updatePayload['handoff/waitMessageSentAt'] = { '.sv': 'timestamp' };
                }
                await sessionRef.update(updatePayload);
                // Add session to queue collection for tracking
                await db.collection('chat_queue').doc(sessionId).set({
                    widgetId,
                    sessionId,
                    teamId,
                    visitorUid: sessionData.visitorUid,
                    chatType: chatType || 'general',
                    queuedAt: new Date(),
                    status: 'in_queue',
                    priority: sessionData.priority || 0
                });
                // Send queue message once (idempotent)
                if (!waitMessageSentAt) {
                    const messagesRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}/messages`);
                    await messagesRef.push({
                        text: queueMessage,
                        isUser: false,
                        timestamp: { '.sv': 'timestamp' },
                        sender: 'bot',
                        messageType: 'queue_status',
                        visitorUid: sessionData.visitorUid,
                        showEmailInput,
                        showPhoneInput,
                        showDescriptionInput,
                        showReasonInput,
                        emailRequired: handoffCapture?.emailRequired !== false,
                        phoneRequired: handoffCapture?.phoneRequired === true,
                        reasonRequired: handoffCapture?.reasonRequired !== false,
                        descriptionRequired: false,
                        reasonOptions,
                        privacyNote
                    });
                }
                return { success: true, queued: true, chatType };
            }
            // Handle direct assignment vs agent request
            if (newValue === 'assigned_pending') {
                logger.info(`Assigned session ${sessionId} to user ${sessionData.assignedUserId || 'unknown'}. Notifying them.`);
                return await notifyAssignedAgent({
                    widgetId,
                    sessionId,
                    sessionData,
                    teamId,
                    chatType: chatType || null,
                    sessionRef
                });
            }
            else {
                // Agent Request: Notify all available agents (existing logic)
                logger.info(`Found ${availableAgents.length} available agents for team ${teamId}. Notifying them for session ${sessionId}.`);
                // Update session with assignment pending (status remains 'agent_requested' until assigned)
                await sessionRef.update({
                    assignmentPending: true,
                    agentNotifiedAt: { '.sv': 'timestamp' }
                });
                // Notify agents (via FCM if tokens available)
                for (const agent of availableAgents) {
                    if (agent.fcmToken) {
                        try {
                            const notificationTitle = chatType === 'sales' ? 'New Sales Inquiry' : 'New Support Request';
                            const notificationBody = chatType === 'sales'
                                ? 'A prospect is requesting sales assistance'
                                : 'A visitor is requesting agent support';
                            await messaging.send({
                                token: agent.fcmToken,
                                notification: {
                                    title: notificationTitle,
                                    body: notificationBody
                                },
                                data: {
                                    widgetId,
                                    sessionId,
                                    teamId,
                                    chatType: chatType || 'general',
                                    type: 'agent_request'
                                }
                            });
                            logger.info(`Notification sent to agent ${agent.id}`);
                        }
                        catch (error) {
                            logger.error(`Error sending notification to agent ${agent.id}:`, error);
                        }
                    }
                    const notificationTitle = chatType === 'sales' ? 'New sales chat' : 'New support chat';
                    const notificationBody = chatType === 'sales'
                        ? 'A prospect is requesting sales assistance'
                        : 'A visitor is requesting agent support';
                    const dedupeKey = `new_chat_${widgetId}_${sessionId}_${agent.id}`;
                    await writeUserNotification(agent.id, {
                        type: 'new_chat',
                        widgetId,
                        sessionId,
                        teamId,
                        title: notificationTitle,
                        body: notificationBody
                    }, dedupeKey);
                }
                // Add a system message to the chat (only if agents are being notified)
                const chatMessagesRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}/messages`);
                const systemMessage = chatType === 'sales'
                    ? "We've notified our sales team. A specialist will join the chat shortly."
                    : "We've notified our support team. An agent will join the chat shortly.";
                await chatMessagesRef.push({
                    text: systemMessage,
                    isUser: false,
                    timestamp: { '.sv': 'timestamp' },
                    sender: 'bot',
                    visitorUid: sessionData.visitorUid
                });
                return { success: true, agentsNotified: availableAgents.length };
            }
        }
        catch (error) {
            logger.error(`Error processing agent notification for session ${sessionId}:`, error);
            return { success: false, error: error.message || 'Unknown error' };
        }
    }
    return null;
});
/**
 * Notify assigned agent if assignedUserId changes while status is already assigned_pending
 * (covers reassignment without a status change).
 */
exports.notifyAssignedAgentOnAssignedUserChange = (0, database_1.onValueUpdated)('widget_sessions/{widgetId}/{sessionId}/assignedUserId', async (event) => {
    const { widgetId, sessionId } = event.params;
    const newValue = event.data.after.val();
    const previousValue = event.data.before.val();
    if (!newValue || newValue === previousValue) {
        return null;
    }
    try {
        const sessionRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`);
        const sessionSnapshot = await sessionRef.once('value');
        const sessionData = sessionSnapshot.val();
        if (!sessionData) {
            return null;
        }
        if (sessionData.status !== 'assigned_pending') {
            return null;
        }
        const teamId = sessionData.teamId;
        if (!teamId) {
            return null;
        }
        return await notifyAssignedAgent({
            widgetId,
            sessionId,
            sessionData,
            teamId,
            chatType: sessionData.chatType || null,
            sessionRef
        });
    }
    catch (error) {
        logger.error('Error notifying assigned agent on reassignment:', error);
        return null;
    }
});
/**
 * Notify mentioned agents when an agent message contains @mentions.
 */
exports.notifyMentionsOnMessageCreate = (0, database_1.onValueCreated)('widget_sessions/{widgetId}/{sessionId}/messages/{messageId}', async (event) => {
    const { widgetId, sessionId, messageId } = event.params;
    const snapshot = 'after' in event.data ? event.data.after : event.data;
    const message = snapshot?.val ? snapshot.val() : null;
    if (!message || message.sender !== 'agent') {
        return null;
    }
    const mentionIds = Array.isArray(message.mentions)
        ? message.mentions
        : (typeof message.text === 'string' ? extractMentionUserIds(message.text) : []);
    const uniqueMentionIds = Array.from(new Set(mentionIds)).filter((value) => typeof value === 'string' && value.length > 0);
    if (uniqueMentionIds.length === 0) {
        return null;
    }
    try {
        const sessionRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`);
        const sessionSnapshot = await sessionRef.once('value');
        const sessionData = sessionSnapshot.val();
        if (!sessionData || !sessionData.teamId) {
            return null;
        }
        const actorUserId = message.senderUserId || message.agentId || undefined;
        const snippet = typeof message.text === 'string'
            ? stripHtml(message.text).slice(0, 160)
            : 'You were mentioned in a chat';
        await Promise.all(uniqueMentionIds
            .filter((userId) => userId && userId !== actorUserId)
            .map((userId) => {
            const dedupeKey = `mention_${widgetId}_${sessionId}_${messageId}_${userId}`;
            return writeUserNotification(userId, {
                type: 'mention',
                widgetId,
                sessionId,
                teamId: sessionData.teamId,
                title: 'You were mentioned',
                body: snippet || 'You were mentioned in a chat',
                actorUserId
            }, dedupeKey);
        }));
    }
    catch (error) {
        logger.error('Error creating mention notifications:', error);
    }
    return null;
});
/**
 * Assign a chat session to a specific agent (pending acceptance)
 *
 * This should be the ONLY path for manual/bulk assignment from the dashboard.
 */
exports.assignChatSession = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    const requesterId = request.auth?.uid;
    if (!requesterId) {
        throw new https_2.HttpsError('unauthenticated', 'The function must be called while authenticated.');
    }
    const { widgetId, sessionId, assigneeUserId, reason, mode, assignmentRequestId } = request.data || {};
    if (!widgetId || !sessionId || !assigneeUserId) {
        throw new https_2.HttpsError('invalid-argument', 'widgetId, sessionId, and assigneeUserId are required.');
    }
    if (!assignmentRequestId || typeof assignmentRequestId !== 'string' || !assignmentRequestId.trim()) {
        throw new https_2.HttpsError('invalid-argument', 'assignmentRequestId is required.');
    }
    try {
        const sessionRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`);
        const sessionSnapshot = await sessionRef.once('value');
        if (!sessionSnapshot.exists()) {
            throw new https_2.HttpsError('failed-precondition', 'Session not found in RTDB.');
        }
        const sessionData = sessionSnapshot.val();
        const teamId = sessionData?.teamId;
        if (!teamId) {
            throw new https_2.HttpsError('failed-precondition', 'Session has no teamId.');
        }
        if (sessionData.status === 'closed' || sessionData.status === 'ended' || sessionData.status === 'resolved') {
            throw new https_2.HttpsError('failed-precondition', 'Cannot assign a resolved session.');
        }
        const teamMembersRef = db.collection('teamMembers');
        const [callerDoc, assigneeDoc] = await Promise.all([
            teamMembersRef.doc(requesterId).get(),
            teamMembersRef.doc(assigneeUserId).get()
        ]);
        if (!callerDoc.exists || !assigneeDoc.exists) {
            throw new https_2.HttpsError('permission-denied', 'Caller or assignee is not a team member.');
        }
        const callerData = callerDoc.data();
        const assigneeData = assigneeDoc.data();
        if (!callerData || !assigneeData || callerData.teamId !== teamId || assigneeData.teamId !== teamId) {
            throw new https_2.HttpsError('permission-denied', 'Caller or assignee is not in this team.');
        }
        const callerRole = typeof callerData?.role === 'string' ? callerData.role : '';
        const callerIsOwner = callerData?.teamOwnerId === requesterId;
        const callerIsAdmin = callerIsOwner || ['admin', 'owner', 'lead'].includes(callerRole);
        const callerIsCurrentOwner = sessionData.agentId && sessionData.agentId === requesterId;
        const sessionStatus = sessionData.status;
        const alreadyAssignedToSame = (sessionData.assignedUserId === assigneeUserId &&
            (sessionStatus === 'assigned_pending' || sessionData.assignmentPending === true)) ||
            (sessionData.agentId === assigneeUserId && sessionStatus === 'agent_connected');
        if (alreadyAssignedToSame) {
            return { success: true, alreadyAssigned: true };
        }
        if (sessionData.agentId && sessionData.agentId !== assigneeUserId) {
            if (!callerIsAdmin && !callerIsCurrentOwner) {
                throw new https_2.HttpsError('permission-denied', 'Only admins or the current owner can reassign an active session.');
            }
        }
        const assignmentReason = typeof reason === 'string' && reason.trim() ? reason.trim() : 'manual_assign';
        const assignmentMode = typeof mode === 'string' && mode.trim() ? mode.trim() : 'manual_assign';
        const requestRef = db.collection('assignmentRequests').doc(String(assignmentRequestId));
        const dedupeWindowMs = 30000;
        let dedupeBlocked = false;
        await db.runTransaction(async (tx) => {
            const reqSnap = await tx.get(requestRef);
            if (reqSnap.exists) {
                const reqData = reqSnap.data();
                const updatedAtMs = reqData?.updatedAt?.toMillis?.() || 0;
                const isFreshProcessing = reqData?.status === 'processing' && updatedAtMs && (Date.now() - updatedAtMs) < dedupeWindowMs;
                if (reqData?.status === 'completed' || isFreshProcessing) {
                    dedupeBlocked = true;
                    return;
                }
            }
            tx.set(requestRef, {
                status: 'processing',
                widgetId,
                sessionId,
                assigneeUserId,
                requestedBy: requesterId,
                updatedAt: firestore_1.FieldValue.serverTimestamp()
            }, { merge: true });
        });
        if (dedupeBlocked) {
            return { success: true, alreadyAssigned: true };
        }
        const usersRef = db.collection('users');
        const [assigneeUserDoc, assignerUserDoc] = await Promise.all([
            usersRef.doc(assigneeUserId).get(),
            usersRef.doc(requesterId).get()
        ]);
        const assigneeUser = assigneeUserDoc.exists ? assigneeUserDoc.data() : null;
        const assignerUser = assignerUserDoc.exists ? assignerUserDoc.data() : null;
        const assignmentKey = sessionRef.child('assignments').push().key;
        if (!assignmentKey) {
            throw new https_2.HttpsError('internal', 'Failed to create assignment history entry.');
        }
        const updates = {
            [`widget_sessions/${widgetId}/${sessionId}/status`]: 'assigned_pending',
            [`widget_sessions/${widgetId}/${sessionId}/assignedUserId`]: assigneeUserId,
            [`widget_sessions/${widgetId}/${sessionId}/assignedBy`]: requesterId,
            [`widget_sessions/${widgetId}/${sessionId}/assignedByName`]: assignerUser?.displayName || assignerUser?.name || 'Agent',
            [`widget_sessions/${widgetId}/${sessionId}/assignedByAI`]: false,
            [`widget_sessions/${widgetId}/${sessionId}/assignmentReason`]: assignmentReason,
            [`widget_sessions/${widgetId}/${sessionId}/assignmentPending`]: true,
            [`widget_sessions/${widgetId}/${sessionId}/assignedAt`]: { '.sv': 'timestamp' },
            [`widget_sessions/${widgetId}/${sessionId}/lastAssignmentRequestId`]: assignmentRequestId,
            [`widget_sessions/${widgetId}/${sessionId}/assignments/${assignmentKey}`]: {
                agentId: assigneeUserId,
                agentName: assigneeUser?.displayName || assigneeUser?.name || 'Agent',
                assignedBy: requesterId,
                assignedByName: assignerUser?.displayName || assignerUser?.name || 'Agent',
                timestamp: { '.sv': 'timestamp' },
                mode: assignmentMode,
                reason: assignmentReason
            }
        };
        if (sessionData.agentId && sessionData.agentId !== assigneeUserId) {
            updates[`widget_sessions/${widgetId}/${sessionId}/agentId`] = null;
            updates[`widget_sessions/${widgetId}/${sessionId}/agentName`] = null;
            updates[`widget_sessions/${widgetId}/${sessionId}/agentAvatarUrl`] = null;
            updates[`widget_sessions/${widgetId}/${sessionId}/agentAvatar`] = null;
            updates[`widget_sessions/${widgetId}/${sessionId}/agentDepartment`] = null;
            updates[`widget_sessions/${widgetId}/${sessionId}/agentConnectedAt`] = null;
        }
        await getRtdb().ref().update(updates);
        await requestRef.set({
            status: 'completed',
            completedAt: firestore_1.FieldValue.serverTimestamp(),
            widgetId,
            sessionId,
            assigneeUserId,
            requestedBy: requesterId
        }, { merge: true });
        return { success: true };
    }
    catch (error) {
        if (assignmentRequestId && typeof assignmentRequestId === 'string') {
            try {
                await db.collection('assignmentRequests').doc(String(assignmentRequestId)).set({
                    status: 'failed',
                    error: error?.message || 'Unknown error',
                    updatedAt: firestore_1.FieldValue.serverTimestamp()
                }, { merge: true });
            }
            catch (markError) {
                logger.warn('Failed to mark assignment request as failed', markError);
            }
        }
        logger.error('Error assigning chat session:', error);
        if (error instanceof https_2.HttpsError) {
            throw error;
        }
        throw new https_2.HttpsError('internal', 'Error assigning chat session.');
    }
});
/**
 * Handle agent assignment to a chat session
 *
 * This function is triggered when an agent accepts a chat request.
 * It updates the session with the agent's information.
 */
exports.handleAgentAssignment = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    // Check if the user is authenticated
    if (!request.auth) {
        throw new https_2.HttpsError('unauthenticated', 'The function must be called while authenticated.');
    }
    const { widgetId, sessionId, agentId } = request.data;
    if (!widgetId || !sessionId) {
        throw new https_2.HttpsError('invalid-argument', 'The function must be called with widgetId and sessionId.');
    }
    try {
        // Get the agent's information
        const usersRef = db.collection('users');
        const resolvedAgentId = agentId || request.auth.uid;
        logger.info(`handleAgentAssignment: widgetId=${widgetId} sessionId=${sessionId} agentId=${resolvedAgentId}`);
        logger.info(`handleAgentAssignment: RTDB URL=${getRtdb().app?.options?.databaseURL || 'unknown'}`);
        const agentDoc = await usersRef.doc(resolvedAgentId).get();
        if (!agentDoc.exists) {
            throw new https_2.HttpsError('not-found', 'Agent not found.');
        }
        const agentData = agentDoc.data();
        // Get the session data (wait briefly for RTDB propagation if needed)
        const sessionRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`);
        const waitForSession = async (tries = 6, delayMs = 80) => {
            for (let i = 0; i < tries; i++) {
                const snap = await sessionRef.once('value');
                if (snap.exists())
                    return snap;
                await new Promise(resolve => setTimeout(resolve, delayMs));
            }
            return null;
        };
        const sessionSnapshot = await waitForSession();
        if (!sessionSnapshot || !sessionSnapshot.exists()) {
            logger.warn('Session not found in RTDB after retries', {
                sessionId,
                widgetId,
                ref: sessionRef.toString()
            });
            throw new https_2.HttpsError('failed-precondition', 'Session not found in RTDB yet.');
        }
        const sessionData = sessionSnapshot.val();
        logger.info(`handleAgentAssignment: sessionRef=${sessionRef.toString()} exists=${sessionSnapshot.exists()} status=${sessionData.status} teamId=${sessionData.teamId} agentId=${sessionData.agentId || 'none'}`);
        // Check if the agent belongs to the team using the flat teamMembers collection
        const teamMembersRef = db.collection('teamMembers');
        const teamMemberDoc = await teamMembersRef.doc(resolvedAgentId).get();
        if (!teamMemberDoc.exists) {
            throw new https_2.HttpsError('permission-denied', 'You are not a member of this team.');
        }
        const teamMemberData = teamMemberDoc.data();
        if (!teamMemberData || teamMemberData.teamId !== sessionData.teamId) {
            throw new https_2.HttpsError('permission-denied', 'You are not a member of this team.');
        }
        // Capture agent ID before transaction (request.auth may not be available in callback scope)
        const finalAgentId = resolvedAgentId;
        // Atomic claim via Firestore lock to avoid RTDB transaction inconsistency
        const claimableStatuses = [
            'in_queue',
            'assigned_pending',
            'agent_requested',
            'active',
            'new',
            'open',
            'pending',
            'assigned'
        ];
        const lockId = `${widgetId}_${sessionId}`;
        const lockRef = db.collection('session_locks').doc(lockId);
        const lockExpiryMs = 30000;
        try {
            await db.runTransaction(async (tx) => {
                const lockSnap = await tx.get(lockRef);
                const lockData = lockSnap.data();
                const lockedAtMs = lockData?.lockedAt?.toMillis?.() || 0;
                const isExpired = !lockedAtMs || (Date.now() - lockedAtMs) > lockExpiryMs;
                const isSameAgent = lockData?.agentId === finalAgentId;
                if (lockSnap.exists && !isExpired && !isSameAgent) {
                    throw new https_2.HttpsError('failed-precondition', 'This chat was just picked up by another agent');
                }
                tx.set(lockRef, {
                    agentId: finalAgentId,
                    lockedAt: firestore_1.FieldValue.serverTimestamp()
                }, { merge: true });
            });
        }
        catch (error) {
            if (error instanceof https_2.HttpsError) {
                throw error;
            }
            logger.error('Lock transaction failed:', error);
            throw new https_2.HttpsError('internal', 'Failed to claim chat session');
        }
        // Re-read session after lock to ensure status is still claimable
        const postLockSnapshot = await sessionRef.once('value');
        const postLockData = postLockSnapshot.val();
        if (!postLockData || !claimableStatuses.includes(postLockData.status)) {
            await lockRef.delete().catch(err => logger.warn('Failed to release lock', err));
            throw new https_2.HttpsError('failed-precondition', 'This chat session is no longer available');
        }
        if (postLockData.agentId && postLockData.agentId !== finalAgentId) {
            await lockRef.delete().catch(err => logger.warn('Failed to release lock', err));
            throw new https_2.HttpsError('failed-precondition', 'This chat was just picked up by another agent');
        }
        // Claim in RTDB (lock ensures exclusivity)
        const agentAvatarUrl = agentData?.photoURL || agentData?.avatar || '';
        const agentDepartment = agentData?.department || agentData?.jobRole || '';
        await sessionRef.update({
            status: 'agent_connected',
            agentId: finalAgentId,
            agentName: agentData?.displayName || agentData?.name || 'Support Agent',
            agentAvatarUrl,
            agentAvatar: agentAvatarUrl,
            agentDepartment,
            agentConnectedAt: { '.sv': 'timestamp' },
            assignmentPending: false
        });
        // Update agent's status in Firestore with multi-chat support
        // Note: Agent status data is stored in the users collection, not teamMembers
        const currentChatCount = agentData.activeChatCount || 0;
        const maxChats = agentData.maxConcurrentChats || 3;
        await usersRef.doc(agentId || request.auth.uid).update({
            activeChatCount: currentChatCount + 1,
            currentChatSessionId: sessionId, // Keep for backward compatibility
            isAvailable: (currentChatCount + 1) < maxChats // Still available if under limit
        });
        // Add a system message to the chat
        const messagesRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}/messages`);
        await messagesRef.push({
            text: `${agentData?.displayName || agentData?.name || 'An agent'} has joined the chat.`,
            isUser: false,
            timestamp: { '.sv': 'timestamp' },
            sender: 'bot',
            visitorUid: sessionData.visitorUid
        });
        // Remove session from chat_queue and chat_overflow if it was there
        try {
            await db.collection('chat_queue').doc(sessionId).delete();
        }
        catch (error) {
            logger.warn(`Failed to remove session ${sessionId} from chat_queue: ${error.message}`);
        }
        try {
            await db.collection('chat_overflow').doc(sessionId).delete();
        }
        catch (error) {
            logger.warn(`Failed to remove session ${sessionId} from chat_overflow: ${error.message}`);
        }
        logger.info(`Agent ${agentId || request.auth.uid} assigned to session ${sessionId}`);
        return { success: true };
    }
    catch (error) {
        logger.error(`Error assigning agent to session ${sessionId}:`, error);
        if (error instanceof https_2.HttpsError) {
            throw error;
        }
        throw new https_2.HttpsError('internal', 'Error assigning agent to session.');
    }
});
/**
 * Reopen a chat session
 *
 * This function is triggered when an agent reopens a resolved chat session.
 * It updates the session status back to 'open'.
 */
exports.reopenChatSession = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    // Check if the user is authenticated
    if (!request.auth) {
        throw new Error('The function must be called while authenticated.');
    }
    const { widgetId, sessionId } = request.data;
    if (!widgetId || !sessionId) {
        throw new Error('The function must be called with widgetId and sessionId.');
    }
    try {
        // Get the session data
        const sessionRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`);
        const sessionSnapshot = await sessionRef.once('value');
        const sessionData = sessionSnapshot.val();
        if (!sessionData) {
            throw new Error('Session not found.');
        }
        // Check if the user is the agent who was assigned to this session
        const isAgent = sessionData.agentId === request.auth.uid;
        if (!isAgent) {
            // Check if the user is a team member with permission to reopen
            const teamMembersRef = db.collection('teamMembers');
            const teamMemberDoc = await teamMembersRef.doc(request.auth.uid).get();
            if (!teamMemberDoc.exists) {
                throw new Error('You are not authorized to reopen this session.');
            }
            const teamMemberData = teamMemberDoc.data();
            if (!teamMemberData || teamMemberData.teamId !== sessionData.teamId || !isActiveTeamMemberStatus(teamMemberData.status)) {
                throw new Error('You are not authorized to reopen this session.');
            }
        }
        // Update the session status back to 'open'
        await sessionRef.update({
            status: 'open'
        });
        // Add a system message to the chat
        const messagesRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}/messages`);
        await messagesRef.push({
            text: 'The agent has reopened this conversation.',
            isUser: false,
            timestamp: { '.sv': 'timestamp' },
            sender: 'bot',
            visitorUid: sessionData.visitorUid
        });
        logger.info(`Session ${sessionId} reopened by ${request.auth.uid}`);
        return { success: true };
    }
    catch (error) {
        logger.error(`Error reopening session ${sessionId}:`, error);
        throw new Error('Error reopening session.');
    }
});
/**
 * End a chat session
 *
 * This function is triggered when an agent or visitor ends a chat session.
 * It updates the session status to 'resolved'.
 */
exports.endChatSession = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    // Check if the user is authenticated
    if (!request.auth) {
        throw new Error('The function must be called while authenticated.');
    }
    const { widgetId, sessionId } = request.data;
    if (!widgetId || !sessionId) {
        throw new Error('The function must be called with widgetId and sessionId.');
    }
    try {
        // Get the session data
        const sessionRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`);
        const sessionSnapshot = await sessionRef.once('value');
        const sessionData = sessionSnapshot.val();
        if (!sessionData) {
            throw new Error('Session not found.');
        }
        // Check if the user is the visitor or an agent
        const isVisitor = sessionData.visitorUid === request.auth.uid;
        const isAgent = sessionData.agentId === request.auth.uid;
        if (!isVisitor && !isAgent) {
            // Check if the user is a team member using the flat teamMembers collection
            const teamMembersRef = db.collection('teamMembers');
            const teamMemberDoc = await teamMembersRef.doc(request.auth.uid).get();
            if (!teamMemberDoc.exists) {
                throw new Error('You are not authorized to end this session.');
            }
            const teamMemberData = teamMemberDoc.data();
            if (!teamMemberData || teamMemberData.teamId !== sessionData.teamId || !isActiveTeamMemberStatus(teamMemberData.status)) {
                throw new Error('You are not authorized to end this session.');
            }
        }
        // Update the session status
        await sessionRef.update({
            status: 'resolved',
            endedAt: { '.sv': 'timestamp' },
            endedBy: request.auth.uid
        });
        // If an agent was connected, update their status with multi-chat support
        if (sessionData.agentId) {
            const usersRef = db.collection('users');
            try {
                const agentDoc = await usersRef.doc(sessionData.agentId).get();
                if (agentDoc.exists) {
                    const agentData = agentDoc.data();
                    if (!agentData) {
                        throw new Error('Agent data not found.');
                    }
                    const currentChatCount = Math.max((agentData.activeChatCount || 1) - 1, 0);
                    const maxChats = agentData.maxConcurrentChats || 3;
                    await usersRef.doc(sessionData.agentId).update({
                        activeChatCount: currentChatCount,
                        currentChatSessionId: currentChatCount === 0 ? null : agentData.currentChatSessionId, // Clear if no active chats
                        isAvailable: currentChatCount < maxChats // Available if under limit
                    });
                    logger.info(`Agent ${sessionData.agentId} chat count decremented to ${currentChatCount}`);
                }
            }
            catch (error) {
                logger.warn(`Failed to update agent ${sessionData.agentId} status after session end: ${error.message}`);
            }
        }
        // Add a system message to the chat
        const messagesRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}/messages`);
        const endMessage = 'This chat has been resolved.';
        await messagesRef.push({
            text: endMessage,
            isUser: false,
            timestamp: { '.sv': 'timestamp' },
            sender: 'bot',
            visitorUid: sessionData.visitorUid
        });
        logger.info(`Session ${sessionId} ended by ${request.auth.uid}`);
        return { success: true };
    }
    catch (error) {
        logger.error(`Error ending session ${sessionId}:`, error);
        throw new Error('Error ending session.');
    }
});
//# sourceMappingURL=agent-notification.js.map