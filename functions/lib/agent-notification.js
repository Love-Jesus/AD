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
const ASSIGN_CHAT_DEBUG_VERSION = 'assign-debug-v4-2026-04-13';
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
    const teamMemberDoc = await db.collection('teamMembers').doc(assignedUserId).get();
    if (!teamMemberDoc.exists) {
        logger.error(`Assigned team member ${assignedUserId} not found`);
        return { success: false, error: 'Assigned team member not found' };
    }
    const teamMemberData = teamMemberDoc.data() || {};
    if (teamMemberData.teamId !== teamId) {
        logger.error(`Assigned team member ${assignedUserId} does not belong to team ${teamId}`);
        return { success: false, error: 'Assigned team member not in team' };
    }
    const assignedUserData = (await db.collection('users').doc(assignedUserId).get()).data() || {};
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
 * This function is triggered when a session enters canonical waiting_on_team states:
 * - ownerType='queue': finds available agents and notifies all of them.
 * - ownerType='agent' with assignmentPending=true: notifies only the specific assignee.
 */
exports.notifyAgentsOnRequest = (0, database_1.onValueUpdated)('widget_sessions/{widgetId}/{sessionId}', async (event) => {
    const { widgetId, sessionId } = event.params;
    const afterSession = event.data.after.val() || {};
    const beforeSession = event.data.before.val() || {};
    const beforeStatus = String(beforeSession.status || '').toLowerCase();
    const afterStatus = String(afterSession.status || '').toLowerCase();
    const beforeOwner = String(beforeSession.ownerType || '').toLowerCase();
    const afterOwner = String(afterSession.ownerType || '').toLowerCase();
    const beforeAssignedUserId = String(beforeSession.assignedUserId || '').trim();
    const afterAssignedUserId = String(afterSession.assignedUserId || '').trim();
    // Canonical trigger conditions:
    // - waiting_on_team + ownerType=queue => broadcast human-request notifications.
    // - waiting_on_team + ownerType=agent + assignmentPending=true + assignedUserId => direct assignee notify.
    const isAgentRequested = !(beforeStatus === 'waiting_on_team' && beforeOwner === 'queue') &&
        afterStatus === 'waiting_on_team' &&
        afterOwner === 'queue';
    const isAssignedPending = afterStatus === 'waiting_on_team' &&
        afterOwner === 'agent' &&
        afterSession.assignmentPending === true &&
        afterAssignedUserId.length > 0 &&
        (beforeAssignedUserId !== afterAssignedUserId ||
            beforeOwner !== 'agent' ||
            beforeSession.assignmentPending !== true);
    if (isAgentRequested || isAssignedPending) {
        logger.info(`Agent requested for session ${sessionId} in widget ${widgetId}`);
        try {
            const sessionRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`);
            const sessionData = afterSession;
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
            // Get team members for routing/capacity authority.
            let availableAgents = [];
            if (!agentsSnapshot.empty) {
                const teamMembers = agentsSnapshot.docs.map(doc => ({
                    ...doc.data(),
                    id: doc.id
                }));
                // Filter agents by online status and availability
                const normalizedChatType = normalizeDepartment(chatType);
                const onlineAgents = teamMembers.filter((member) => {
                    if (member.status !== 'online' || member.isAvailable !== true) {
                        return false;
                    }
                    if (chatConfig.enableDepartmentRouting && normalizedChatType) {
                        const userDept = normalizeDepartment(member.department) ||
                            normalizeDepartment(member.jobRole) ||
                            normalizeDepartment(member.role);
                        return userDept === normalizedChatType;
                    }
                    return true;
                });
                if (enableMultiChat) {
                    // Filter by capacity
                    availableAgents = onlineAgents.filter(agent => {
                        const currentChats = agent.activeChatCount ?? 0;
                        const maxChats = agent.maxConcurrentChats ?? maxConcurrentChatsDefault;
                        return currentChats < maxChats;
                    });
                    logger.info(`Multi-chat enabled: ${onlineAgents.length} online agents, ${availableAgents.length} have capacity`);
                }
                else {
                    // Traditional single-chat: only agents with no active chats
                    availableAgents = onlineAgents.filter(agent => !agent.currentChatSessionId && (agent.activeChatCount || 0) === 0);
                    logger.info(`Single-chat mode: ${onlineAgents.length} online agents, ${availableAgents.length} available`);
                }
            }
            // For explicit assignment, notify the assignee even if no "available" agents are detected.
            if (isAssignedPending) {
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
            if (availableAgents.length === 0) {
                logger.warn(`No available agents found for team ${teamId}. Queueing session ${sessionId}.`);
                const waitMessageSentAt = sessionData?.handoff?.waitMessageSentAt || sessionData?.waitMessageSentAt;
                await (0, lifecycle_transitions_1.applySessionTransition)({
                    widgetId,
                    sessionId,
                    action: 'queue_for_human',
                    actorType: 'system',
                    actorId: 'agent-notification',
                    source: 'notifyAgentsOnRequest',
                    reason: 'no_available_agents',
                    idempotencyKey: `queue_for_human:${widgetId}:${sessionId}`
                });
                const updatePayload = {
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
            // Agent Request: Notify all available agents (existing logic)
            {
                logger.info(`Found ${availableAgents.length} available agents for team ${teamId}. Notifying them for session ${sessionId}.`);
                // Update session with assignment pending (status remains 'agent_requested' until assigned)
                await sessionRef.update({
                    assignmentPending: true,
                    agentNotifiedAt: { '.sv': 'timestamp' }
                });
                const usersRef = db.collection('users');
                const fcmTokenByAgent = new Map();
                const tokenSnapshots = await Promise.all(availableAgents.map((agent) => usersRef.doc(agent.id).get()));
                tokenSnapshots.forEach((snap, index) => {
                    const token = snap.exists ? snap.data()?.fcmToken : undefined;
                    if (token) {
                        fcmTokenByAgent.set(availableAgents[index].id, token);
                    }
                });
                // Notify agents (via FCM if tokens available)
                for (const agent of availableAgents) {
                    const agentFcmToken = fcmTokenByAgent.get(agent.id) || agent.fcmToken;
                    if (agentFcmToken) {
                        try {
                            const notificationTitle = chatType === 'sales' ? 'New Sales Inquiry' : 'New Support Request';
                            const notificationBody = chatType === 'sales'
                                ? 'A prospect is requesting sales assistance'
                                : 'A visitor is requesting agent support';
                            await messaging.send({
                                token: agentFcmToken,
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
 * Notify assigned agent if assignedUserId changes while canonical assignment is waiting_on_team + ownerType=agent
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
        const normalizedStatus = String(sessionData.status || '').toLowerCase();
        const normalizedOwnerType = String(sessionData.ownerType || '').toLowerCase();
        if (normalizedStatus !== 'waiting_on_team' ||
            normalizedOwnerType !== 'agent' ||
            sessionData.assignmentPending !== true) {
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
    const { widgetId, sessionId, assigneeUserId, reason, mode, assignmentRequestId, conversationId } = request.data || {};
    if (!widgetId || !sessionId || !assigneeUserId) {
        throw new https_2.HttpsError('invalid-argument', 'widgetId, sessionId, and assigneeUserId are required.');
    }
    if (!assignmentRequestId || typeof assignmentRequestId !== 'string' || !assignmentRequestId.trim()) {
        throw new https_2.HttpsError('invalid-argument', 'assignmentRequestId is required.');
    }
    const debugContext = {
        debugVersion: ASSIGN_CHAT_DEBUG_VERSION,
        requesterId,
        requestedWidgetId: String(widgetId || '').trim(),
        sessionId: String(sessionId || '').trim(),
        conversationId: String(conversationId || '').trim() || null,
        emulatorHost: process.env.FIREBASE_DATABASE_EMULATOR_HOST || null,
        rtdbUrl: getRtdb().app?.options?.databaseURL || null
    };
    try {
        const teamMembersRef = db.collection('teamMembers');
        const callerDoc = await teamMembersRef.doc(requesterId).get();
        if (!callerDoc.exists) {
            throw new https_2.HttpsError('permission-denied', 'Caller is not a team member.', debugContext);
        }
        const callerData = callerDoc.data();
        const callerTeamId = typeof callerData?.teamId === 'string' ? callerData.teamId : '';
        debugContext.callerTeamId = callerTeamId || null;
        if (!callerTeamId || !isActiveTeamMemberStatus(callerData?.status)) {
            throw new https_2.HttpsError('permission-denied', 'Caller is not active in this team.', debugContext);
        }
        const requestedSessionId = String(sessionId || '').trim();
        const requestedConversationId = String(conversationId || '').trim();
        const requestedConversationAliases = new Set();
        if (requestedConversationId)
            requestedConversationAliases.add(requestedConversationId);
        if (requestedSessionId)
            requestedConversationAliases.add(requestedSessionId);
        debugContext.requestedConversationAliases = Array.from(requestedConversationAliases);
        const rtdb = getRtdb();
        let resolvedWidgetId = String(widgetId).trim();
        let resolvedSessionId = requestedSessionId;
        let sessionRef = rtdb.ref(`widget_sessions/${resolvedWidgetId}/${resolvedSessionId}`);
        let sessionSnapshot = await sessionRef.once('value');
        debugContext.initialLookupPath = sessionRef.toString();
        debugContext.initialLookupExists = sessionSnapshot.exists();
        if (!sessionSnapshot.exists()) {
            const widgetIds = new Set();
            const sessionIds = new Set();
            const addWidgetCandidate = (value) => {
                const normalized = String(value || '').trim();
                if (normalized)
                    widgetIds.add(normalized);
            };
            const addSessionCandidate = (value) => {
                const normalized = String(value || '').trim();
                if (normalized)
                    sessionIds.add(normalized);
            };
            addWidgetCandidate(resolvedWidgetId);
            addSessionCandidate(requestedSessionId);
            const collectWidgetIds = async (fieldPath) => {
                const widgetsSnapshot = await db.collection('widgets').where(fieldPath, '==', callerTeamId).get();
                widgetsSnapshot.docs.forEach((docSnap) => widgetIds.add(docSnap.id));
            };
            await Promise.all([
                collectWidgetIds('teamId'),
                collectWidgetIds('base.teamId')
            ]);
            // Fallback: resolve widget candidates from conversation aggregate in case widgets metadata is stale.
            try {
                const conversationsRef = db.collection('teams').doc(callerTeamId).collection('conversations');
                const querySnapshots = await Promise.all([
                    conversationsRef.where('sessionId', '==', sessionId).limit(3).get(),
                    conversationsRef.where('lastSessionId', '==', sessionId).limit(3).get(),
                    ...Array.from(requestedConversationAliases).map((alias) => conversationsRef.where('conversationId', '==', alias).limit(3).get()),
                    ...Array.from(requestedConversationAliases).map((alias) => conversationsRef.where('canonicalConversationId', '==', alias).limit(3).get())
                ]);
                const allConversationDocs = querySnapshots.flatMap((snapshot) => snapshot.docs);
                allConversationDocs.forEach((docSnap) => {
                    const data = docSnap.data();
                    addWidgetCandidate(data.widgetId);
                    addWidgetCandidate(data.lastWidgetId);
                    addSessionCandidate(data.sessionId);
                    addSessionCandidate(data.lastSessionId);
                    const aliasFromDoc = String(data.conversationId || docSnap.id || '').trim();
                    if (aliasFromDoc)
                        requestedConversationAliases.add(aliasFromDoc);
                });
                const directConversationDocIds = Array.from(requestedConversationAliases);
                debugContext.directConversationDocIds = directConversationDocIds;
                const directConversationDocs = await Promise.all(directConversationDocIds.map((docId) => conversationsRef.doc(docId).get()));
                directConversationDocs.forEach((directConversationDoc) => {
                    if (!directConversationDoc.exists)
                        return;
                    const data = directConversationDoc.data();
                    addWidgetCandidate(data.widgetId);
                    addWidgetCandidate(data.lastWidgetId);
                    addSessionCandidate(data.sessionId);
                    addSessionCandidate(data.lastSessionId);
                });
                if (requestedConversationAliases.size > 0) {
                    debugContext.resolvedConversationAliases = Array.from(requestedConversationAliases);
                }
            }
            catch (conversationLookupError) {
                logger.warn('Conversation aggregate fallback lookup failed for assignChatSession', {
                    callerTeamId,
                    sessionId,
                    error: conversationLookupError
                });
            }
            debugContext.candidateWidgetIds = Array.from(widgetIds);
            debugContext.candidateSessionIds = Array.from(sessionIds);
            for (const candidateSessionId of sessionIds) {
                let matched = false;
                for (const candidateWidgetId of widgetIds) {
                    if (!candidateWidgetId)
                        continue;
                    const candidateRef = rtdb.ref(`widget_sessions/${candidateWidgetId}/${candidateSessionId}`);
                    const candidateSnapshot = await candidateRef.once('value');
                    if (!candidateSnapshot.exists())
                        continue;
                    resolvedWidgetId = candidateWidgetId;
                    resolvedSessionId = candidateSessionId;
                    sessionRef = candidateRef;
                    sessionSnapshot = candidateSnapshot;
                    logger.warn('Recovered assignChatSession with resolved widget/session', {
                        requesterId,
                        requestedSessionId,
                        requestedWidgetId: widgetId,
                        resolvedWidgetId,
                        resolvedSessionId
                    });
                    debugContext.resolvedLookupPath = candidateRef.toString();
                    debugContext.resolvedLookupExists = true;
                    matched = true;
                    break;
                }
                if (matched)
                    break;
            }
        }
        if (!sessionSnapshot.exists()) {
            debugContext.resolvedWidgetId = resolvedWidgetId;
            debugContext.resolvedSessionId = resolvedSessionId;
            throw new https_2.HttpsError('failed-precondition', 'Session not found in RTDB.', debugContext);
        }
        const sessionData = sessionSnapshot.val();
        const teamId = sessionData?.teamId;
        debugContext.resolvedWidgetId = resolvedWidgetId;
        debugContext.resolvedSessionId = resolvedSessionId;
        debugContext.sessionTeamId = teamId || null;
        if (!teamId) {
            throw new https_2.HttpsError('failed-precondition', 'Session has no teamId.', debugContext);
        }
        if (teamId !== callerTeamId) {
            throw new https_2.HttpsError('permission-denied', 'Caller is not in this team.', debugContext);
        }
        const canonicalSession = (0, lifecycle_contract_1.normalizeCanonicalSessionState)(sessionData);
        const normalizedStatus = canonicalSession.status;
        if (normalizedStatus === 'resolved') {
            throw new https_2.HttpsError('failed-precondition', 'Cannot assign a resolved session.', debugContext);
        }
        const assigneeDoc = await teamMembersRef.doc(assigneeUserId).get();
        if (!assigneeDoc.exists) {
            throw new https_2.HttpsError('permission-denied', 'Caller or assignee is not a team member.', debugContext);
        }
        const assigneeData = assigneeDoc.data();
        if (!callerData || !assigneeData || assigneeData.teamId !== teamId) {
            throw new https_2.HttpsError('permission-denied', 'Caller or assignee is not in this team.', debugContext);
        }
        if (!isActiveTeamMemberStatus(callerData.status) || !isActiveTeamMemberStatus(assigneeData.status)) {
            throw new https_2.HttpsError('permission-denied', 'Caller or assignee is not active in this team.', debugContext);
        }
        const callerRole = typeof callerData?.role === 'string' ? callerData.role : '';
        const callerIsOwner = callerData?.teamOwnerId === requesterId;
        const callerIsAdmin = callerIsOwner || ['admin', 'owner', 'lead'].includes(callerRole);
        const sessionAgentId = typeof sessionData.agentId === 'string' ? sessionData.agentId.trim() : '';
        const callerIsCurrentOwner = canonicalSession.ownerType === 'agent' &&
            ((canonicalSession.ownerId && canonicalSession.ownerId === requesterId) ||
                (sessionAgentId && sessionAgentId === requesterId));
        const sessionStatus = normalizedStatus;
        const sessionOwnerType = canonicalSession.ownerType;
        const alreadyAssignedToSame = (sessionData.assignedUserId === assigneeUserId &&
            (sessionStatus === 'waiting_on_team' || sessionData.assignmentPending === true)) ||
            (sessionData.ownerId === assigneeUserId && sessionOwnerType === 'agent');
        if (alreadyAssignedToSame) {
            return { success: true, alreadyAssigned: true };
        }
        if (sessionOwnerType === 'agent' && sessionAgentId && sessionAgentId !== assigneeUserId) {
            if (!callerIsAdmin && !callerIsCurrentOwner) {
                throw new https_2.HttpsError('permission-denied', 'Only admins or the current owner can reassign an active session.', debugContext);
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
                widgetId: resolvedWidgetId,
                sessionId: resolvedSessionId,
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
            throw new https_2.HttpsError('internal', 'Failed to create assignment history entry.', debugContext);
        }
        const allowDirectAIAssign = canonicalSession.ownerType === 'ai' &&
            canonicalSession.handoverState !== 'requested' &&
            canonicalSession.handoverState !== 'queued_for_human';
        const transition = await (0, lifecycle_transitions_1.applySessionTransition)({
            widgetId: resolvedWidgetId,
            sessionId: resolvedSessionId,
            action: 'assign_agent',
            actorType: 'agent',
            actorId: requesterId,
            source: 'assignChatSession',
            reason: assignmentReason,
            idempotencyKey: `assign_chat:${assignmentRequestId}`,
            payload: {
                assigneeUserId,
                allowDirectAIAssign
            }
        });
        if (transition.requestStatus === 'rejected') {
            throw new https_2.HttpsError('failed-precondition', transition.errorMessage || 'Could not assign this session.', {
                ...debugContext,
                transitionResult: transition
            });
        }
        const updates = {
            [`widget_sessions/${resolvedWidgetId}/${resolvedSessionId}/assignedUserId`]: assigneeUserId,
            [`widget_sessions/${resolvedWidgetId}/${resolvedSessionId}/assignedBy`]: requesterId,
            [`widget_sessions/${resolvedWidgetId}/${resolvedSessionId}/assignedByName`]: assignerUser?.displayName || assignerUser?.name || 'Agent',
            [`widget_sessions/${resolvedWidgetId}/${resolvedSessionId}/assignedByAI`]: false,
            [`widget_sessions/${resolvedWidgetId}/${resolvedSessionId}/assignmentReason`]: assignmentReason,
            [`widget_sessions/${resolvedWidgetId}/${resolvedSessionId}/assignmentPending`]: true,
            [`widget_sessions/${resolvedWidgetId}/${resolvedSessionId}/assignedAt`]: { '.sv': 'timestamp' },
            [`widget_sessions/${resolvedWidgetId}/${resolvedSessionId}/lastAssignmentRequestId`]: assignmentRequestId,
            [`widget_sessions/${resolvedWidgetId}/${resolvedSessionId}/assignments/${assignmentKey}`]: {
                agentId: assigneeUserId,
                agentName: assigneeUser?.displayName || assigneeUser?.name || 'Agent',
                assignedBy: requesterId,
                assignedByName: assignerUser?.displayName || assignerUser?.name || 'Agent',
                timestamp: { '.sv': 'timestamp' },
                mode: assignmentMode,
                reason: assignmentReason
            }
        };
        if (sessionData.ownerId && sessionData.ownerId !== assigneeUserId) {
            updates[`widget_sessions/${resolvedWidgetId}/${resolvedSessionId}/agentId`] = null;
            updates[`widget_sessions/${resolvedWidgetId}/${resolvedSessionId}/agentName`] = null;
            updates[`widget_sessions/${resolvedWidgetId}/${resolvedSessionId}/agentAvatarUrl`] = null;
            updates[`widget_sessions/${resolvedWidgetId}/${resolvedSessionId}/agentAvatar`] = null;
            updates[`widget_sessions/${resolvedWidgetId}/${resolvedSessionId}/agentDepartment`] = null;
            updates[`widget_sessions/${resolvedWidgetId}/${resolvedSessionId}/agentConnectedAt`] = null;
        }
        await rtdb.ref().update(updates);
        await requestRef.set({
            status: 'completed',
            completedAt: firestore_1.FieldValue.serverTimestamp(),
            widgetId: resolvedWidgetId,
            sessionId: resolvedSessionId,
            assigneeUserId,
            requestedBy: requesterId
        }, { merge: true });
        return {
            success: true,
            debugVersion: ASSIGN_CHAT_DEBUG_VERSION,
            resolvedWidgetId,
            resolvedSessionId
        };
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
        logger.error('Error assigning chat session:', {
            debugContext,
            error
        });
        if (error instanceof https_2.HttpsError) {
            throw new https_2.HttpsError(error.code, error.message, {
                ...debugContext,
                upstreamDetails: error.details || null
            });
        }
        throw new https_2.HttpsError('internal', 'Error assigning chat session.', debugContext);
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
    const { widgetId, sessionId, agentId, conversationId } = request.data;
    if (!widgetId || !sessionId) {
        throw new https_2.HttpsError('invalid-argument', 'The function must be called with widgetId and sessionId.');
    }
    try {
        // Get the agent's information
        if (agentId && agentId !== request.auth.uid) {
            throw new https_2.HttpsError('permission-denied', 'agentId must match the authenticated user.');
        }
        const resolvedAgentId = request.auth.uid;
        const requestedWidgetId = String(widgetId || '').trim();
        const requestedSessionId = String(sessionId || '').trim();
        const requestedConversationId = String(conversationId || '').trim();
        logger.info(`handleAgentAssignment: widgetId=${requestedWidgetId} sessionId=${requestedSessionId} agentId=${resolvedAgentId}`);
        logger.info(`handleAgentAssignment: RTDB URL=${getRtdb().app?.options?.databaseURL || 'unknown'}`);
        // Check if the agent belongs to the team using the flat teamMembers collection
        const teamMembersRef = db.collection('teamMembers');
        const teamMemberDoc = await teamMembersRef.doc(resolvedAgentId).get();
        if (!teamMemberDoc.exists) {
            throw new https_2.HttpsError('permission-denied', 'You are not a member of this team.');
        }
        const teamMemberData = teamMemberDoc.data();
        const callerTeamId = typeof teamMemberData?.teamId === 'string' ? teamMemberData.teamId : '';
        if (!teamMemberData || !callerTeamId || !isActiveTeamMemberStatus(teamMemberData.status)) {
            throw new https_2.HttpsError('permission-denied', 'You are not a member of this team.');
        }
        const rtdb = getRtdb();
        let resolvedWidgetId = requestedWidgetId;
        let resolvedSessionId = requestedSessionId;
        let sessionRef = rtdb.ref(`widget_sessions/${resolvedWidgetId}/${resolvedSessionId}`);
        const waitForSession = async (ref, tries = 6, delayMs = 80) => {
            for (let i = 0; i < tries; i++) {
                const snap = await ref.once('value');
                if (snap.exists())
                    return snap;
                await new Promise(resolve => setTimeout(resolve, delayMs));
            }
            return null;
        };
        let sessionSnapshot = await waitForSession(sessionRef);
        if (!sessionSnapshot || !sessionSnapshot.exists()) {
            const widgetIds = new Set();
            const sessionIds = new Set();
            const conversationAliases = new Set();
            const addWidgetCandidate = (value) => {
                const normalized = String(value || '').trim();
                if (normalized)
                    widgetIds.add(normalized);
            };
            const addSessionCandidate = (value) => {
                const normalized = String(value || '').trim();
                if (normalized)
                    sessionIds.add(normalized);
            };
            const addConversationAlias = (value) => {
                const normalized = String(value || '').trim();
                if (normalized)
                    conversationAliases.add(normalized);
            };
            addWidgetCandidate(requestedWidgetId);
            addSessionCandidate(requestedSessionId);
            addConversationAlias(requestedConversationId);
            addConversationAlias(requestedSessionId);
            const collectWidgetIds = async (fieldPath) => {
                const widgetsSnapshot = await db.collection('widgets').where(fieldPath, '==', callerTeamId).get();
                widgetsSnapshot.docs.forEach((docSnap) => widgetIds.add(docSnap.id));
            };
            await Promise.all([
                collectWidgetIds('teamId'),
                collectWidgetIds('base.teamId')
            ]);
            try {
                const conversationsRef = db.collection('teams').doc(callerTeamId).collection('conversations');
                const aliases = Array.from(conversationAliases);
                const querySnapshots = await Promise.all([
                    conversationsRef.where('sessionId', '==', requestedSessionId).limit(3).get(),
                    conversationsRef.where('lastSessionId', '==', requestedSessionId).limit(3).get(),
                    ...aliases.map((alias) => conversationsRef.where('conversationId', '==', alias).limit(3).get()),
                    ...aliases.map((alias) => conversationsRef.where('canonicalConversationId', '==', alias).limit(3).get())
                ]);
                const allConversationDocs = querySnapshots.flatMap((snapshot) => snapshot.docs);
                allConversationDocs.forEach((docSnap) => {
                    const data = docSnap.data();
                    addWidgetCandidate(data.widgetId);
                    addWidgetCandidate(data.lastWidgetId);
                    addSessionCandidate(data.sessionId);
                    addSessionCandidate(data.lastSessionId);
                    addConversationAlias(data.conversationId);
                    addConversationAlias(data.canonicalConversationId);
                    addConversationAlias(docSnap.id);
                });
                const directConversationDocs = await Promise.all(Array.from(conversationAliases).map((docId) => conversationsRef.doc(docId).get()));
                directConversationDocs.forEach((docSnap) => {
                    if (!docSnap.exists)
                        return;
                    const data = docSnap.data();
                    addWidgetCandidate(data.widgetId);
                    addWidgetCandidate(data.lastWidgetId);
                    addSessionCandidate(data.sessionId);
                    addSessionCandidate(data.lastSessionId);
                });
            }
            catch (lookupError) {
                logger.warn('Conversation aggregate fallback lookup failed for handleAgentAssignment', {
                    callerTeamId,
                    sessionId: requestedSessionId,
                    error: lookupError
                });
            }
            for (const candidateSessionId of sessionIds) {
                let matched = false;
                for (const candidateWidgetId of widgetIds) {
                    const candidateRef = rtdb.ref(`widget_sessions/${candidateWidgetId}/${candidateSessionId}`);
                    const candidateSnapshot = await candidateRef.once('value');
                    if (!candidateSnapshot.exists())
                        continue;
                    resolvedWidgetId = candidateWidgetId;
                    resolvedSessionId = candidateSessionId;
                    sessionRef = candidateRef;
                    sessionSnapshot = candidateSnapshot;
                    logger.warn('Recovered handleAgentAssignment with resolved widget/session', {
                        agentId: resolvedAgentId,
                        requestedWidgetId,
                        requestedSessionId,
                        requestedConversationId: requestedConversationId || null,
                        resolvedWidgetId,
                        resolvedSessionId
                    });
                    matched = true;
                    break;
                }
                if (matched)
                    break;
            }
        }
        if (!sessionSnapshot || !sessionSnapshot.exists()) {
            logger.warn('Session not found in RTDB after retries', {
                sessionId: requestedSessionId,
                widgetId: requestedWidgetId,
                ref: sessionRef.toString()
            });
            throw new https_2.HttpsError('failed-precondition', 'Session not found in RTDB yet.');
        }
        const sessionData = sessionSnapshot.val();
        logger.info(`handleAgentAssignment: sessionRef=${sessionRef.toString()} exists=${sessionSnapshot.exists()} status=${sessionData.status} teamId=${sessionData.teamId} agentId=${sessionData.agentId || 'none'}`);
        if (teamMemberData.teamId !== sessionData.teamId) {
            throw new https_2.HttpsError('permission-denied', 'You are not a member of this team.');
        }
        const canonicalSession = (0, lifecycle_contract_1.normalizeCanonicalSessionState)(sessionData);
        if (canonicalSession.status === 'resolved') {
            throw new https_2.HttpsError('failed-precondition', 'This chat session is already resolved.');
        }
        const finalAgentId = resolvedAgentId;
        const transition = await (0, lifecycle_transitions_1.applySessionTransition)({
            widgetId: resolvedWidgetId,
            sessionId: resolvedSessionId,
            action: 'accept_agent',
            actorType: 'agent',
            actorId: finalAgentId,
            source: 'handleAgentAssignment',
            reason: 'agent_accept',
            idempotencyKey: `accept_agent:${resolvedWidgetId}:${resolvedSessionId}:${finalAgentId}`,
            payload: { agentId: finalAgentId }
        });
        if (transition.requestStatus === 'rejected') {
            throw new https_2.HttpsError('failed-precondition', transition.errorMessage || 'This chat session is no longer available');
        }
        const agentData = teamMemberData;
        const agentUserSnap = await db.collection('users').doc(finalAgentId).get();
        const agentUserData = agentUserSnap.exists ? agentUserSnap.data() : null;
        const joinedAgentName = agentUserData?.displayName ||
            agentUserData?.name ||
            agentData?.displayName ||
            agentData?.name ||
            agentUserData?.email?.split('@')?.[0] ||
            'Agent';
        const agentAvatarUrl = agentUserData?.photoURL || agentData?.photoURL || agentData?.avatar || '';
        const agentDepartment = agentData?.department || agentData?.jobRole || '';
        await sessionRef.update({
            agentId: finalAgentId,
            agentName: joinedAgentName,
            agentAvatarUrl,
            agentAvatar: agentAvatarUrl,
            agentDepartment,
            agentConnectedAt: { '.sv': 'timestamp' },
            assignmentPending: false
        });
        // Add a system message to the chat
        const messagesRef = getRtdb().ref(`widget_sessions/${resolvedWidgetId}/${resolvedSessionId}/messages`);
        await messagesRef.push({
            text: `${joinedAgentName} has joined the chat.`,
            isUser: false,
            timestamp: { '.sv': 'timestamp' },
            sender: 'bot',
            visitorUid: sessionData.visitorUid
        });
        // Remove session from chat_queue and chat_overflow if it was there
        try {
            await db.collection('chat_queue').doc(resolvedSessionId).delete();
        }
        catch (error) {
            logger.warn(`Failed to remove session ${resolvedSessionId} from chat_queue: ${error.message}`);
        }
        try {
            await db.collection('chat_overflow').doc(resolvedSessionId).delete();
        }
        catch (error) {
            logger.warn(`Failed to remove session ${resolvedSessionId} from chat_overflow: ${error.message}`);
        }
        logger.info(`Agent ${finalAgentId} assigned to session ${resolvedSessionId}`);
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
        throw new https_2.HttpsError('unauthenticated', 'The function must be called while authenticated.');
    }
    const { widgetId, sessionId } = request.data;
    if (!widgetId || !sessionId) {
        throw new https_2.HttpsError('invalid-argument', 'The function must be called with widgetId and sessionId.');
    }
    try {
        // Get the session data
        const sessionRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`);
        const sessionSnapshot = await sessionRef.once('value');
        const sessionData = sessionSnapshot.val();
        if (!sessionData) {
            throw new https_2.HttpsError('not-found', 'Session not found.');
        }
        // Check if the user is the agent who was assigned to this session
        const isAgent = sessionData.agentId === request.auth.uid;
        if (!isAgent) {
            // Check if the user is a team member with permission to reopen
            const teamMembersRef = db.collection('teamMembers');
            const teamMemberDoc = await teamMembersRef.doc(request.auth.uid).get();
            if (!teamMemberDoc.exists) {
                throw new https_2.HttpsError('permission-denied', 'You are not authorized to reopen this session.');
            }
            const teamMemberData = teamMemberDoc.data();
            if (!teamMemberData || teamMemberData.teamId !== sessionData.teamId || !isActiveTeamMemberStatus(teamMemberData.status)) {
                throw new https_2.HttpsError('permission-denied', 'You are not authorized to reopen this session.');
            }
        }
        const reopenTransition = await (0, lifecycle_transitions_1.applySessionTransition)({
            widgetId,
            sessionId,
            action: 'reopen',
            actorType: 'agent',
            actorId: request.auth.uid,
            source: 'reopenChatSession',
            reason: 'manual_reopen',
            idempotencyKey: `reopen:${widgetId}:${sessionId}:${request.auth.uid}`
        });
        if (reopenTransition.requestStatus === 'rejected') {
            throw new https_2.HttpsError('failed-precondition', reopenTransition.errorMessage || 'Conversation cannot be reopened from its current state.');
        }
        await sessionRef.update({
            statusChangedBy: request.auth.uid,
            statusChangedAt: { '.sv': 'timestamp' }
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
        if (error instanceof https_2.HttpsError) {
            throw error;
        }
        throw new https_2.HttpsError('internal', 'Error reopening session.');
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
        throw new https_2.HttpsError('unauthenticated', 'The function must be called while authenticated.');
    }
    const { widgetId, sessionId } = request.data;
    if (!widgetId || !sessionId) {
        throw new https_2.HttpsError('invalid-argument', 'The function must be called with widgetId and sessionId.');
    }
    try {
        // Get the session data
        const sessionRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`);
        const sessionSnapshot = await sessionRef.once('value');
        const sessionData = sessionSnapshot.val();
        if (!sessionData) {
            throw new https_2.HttpsError('not-found', 'Session not found.');
        }
        // Check if the user is the visitor or an agent
        const isVisitor = sessionData.visitorUid === request.auth.uid;
        const isAgent = sessionData.agentId === request.auth.uid;
        if (!isVisitor && !isAgent) {
            // Check if the user is a team member using the flat teamMembers collection
            const teamMembersRef = db.collection('teamMembers');
            const teamMemberDoc = await teamMembersRef.doc(request.auth.uid).get();
            if (!teamMemberDoc.exists) {
                throw new https_2.HttpsError('permission-denied', 'You are not authorized to end this session.');
            }
            const teamMemberData = teamMemberDoc.data();
            if (!teamMemberData || teamMemberData.teamId !== sessionData.teamId || !isActiveTeamMemberStatus(teamMemberData.status)) {
                throw new https_2.HttpsError('permission-denied', 'You are not authorized to end this session.');
            }
        }
        const resolveTransition = await (0, lifecycle_transitions_1.applySessionTransition)({
            widgetId,
            sessionId,
            action: 'resolve',
            actorType: isVisitor ? 'visitor' : 'agent',
            actorId: request.auth.uid,
            source: 'endChatSession',
            reason: 'manual_resolve',
            idempotencyKey: `resolve:${widgetId}:${sessionId}:${request.auth.uid}`
        });
        if (resolveTransition.requestStatus === 'rejected') {
            throw new https_2.HttpsError('failed-precondition', resolveTransition.errorMessage || 'Conversation cannot be resolved from its current state.');
        }
        await sessionRef.update({
            statusChangedBy: request.auth.uid,
            statusChangedAt: { '.sv': 'timestamp' }
        });
        // Add a system message to the chat
        const messagesRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}/messages`);
        const actorName = typeof request.auth.token?.name === 'string' && request.auth.token.name.trim()
            ? request.auth.token.name.trim()
            : typeof request.auth.token?.email === 'string' && request.auth.token.email.includes('@')
                ? request.auth.token.email.split('@')[0]
                : isVisitor
                    ? 'Visitor'
                    : 'A teammate';
        const endMessage = isVisitor
            ? 'Visitor closed this chat.'
            : `${actorName} closed this chat.`;
        await messagesRef.push({
            text: endMessage,
            isUser: false,
            timestamp: { '.sv': 'timestamp' },
            sender: 'bot',
            messageType: 'chat_closed',
            visitorUid: sessionData.visitorUid
        });
        logger.info(`Session ${sessionId} ended by ${request.auth.uid}`);
        return { success: true };
    }
    catch (error) {
        logger.error(`Error ending session ${sessionId}:`, error);
        if (error instanceof https_2.HttpsError) {
            throw error;
        }
        throw new https_2.HttpsError('internal', 'Error ending session.');
    }
});
//# sourceMappingURL=agent-notification.js.map