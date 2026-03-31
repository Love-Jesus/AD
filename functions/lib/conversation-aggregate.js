"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.syncConversationOnSessionUpdate = exports.syncConversationOnMessageCreate = void 0;
const database_1 = require("firebase-functions/v2/database");
const app_1 = require("firebase-admin/app");
const database_2 = require("firebase-admin/database");
const firestore_1 = require("firebase-admin/firestore");
const logger_1 = require("./utils/logger");
const identity_1 = require("./identity");
const conversation_events_1 = require("./conversation-events");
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
const logger = (0, logger_1.createLogger)('ConversationAggregate');
const stripHtml = (value) => value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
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
const resolveConversationId = (sessionData, sessionId) => {
    const raw = sessionData?.conversationId ||
        sessionData?.conversation_id ||
        sessionData?.conversationID;
    if (typeof raw === 'string' && raw.trim().length > 0)
        return raw.trim();
    return sessionId;
};
const getSender = (message) => {
    if (message && typeof message.sender === 'string')
        return message.sender;
    return message?.isUser ? 'visitor' : 'bot';
};
const isRenderableSender = (sender) => sender === 'visitor' || sender === 'agent' || sender === 'bot';
const toMillis = (value) => {
    if (typeof value === 'number' && Number.isFinite(value))
        return value;
    if (value && typeof value.toMillis === 'function')
        return value.toMillis();
    return null;
};
const extractAutomationContext = (sessionData) => {
    const automation = sessionData?.automation;
    if (!automation || typeof automation !== 'object')
        return null;
    const runId = typeof automation.runId === 'string' ? automation.runId : null;
    const ruleId = typeof automation.ruleId === 'string' ? automation.ruleId : null;
    const expiresAt = typeof automation.expiresAt === 'number' ? automation.expiresAt : null;
    if (!runId || !expiresAt)
        return null;
    if (expiresAt < Date.now() - 5000)
        return null;
    const fields = Array.isArray(automation.fields) ? automation.fields : [];
    return { runId, ruleId, fields };
};
const automationPayloadForField = (automation, field) => {
    if (!automation)
        return {};
    if (automation.fields.length === 0 || automation.fields.includes(field)) {
        return {
            automationRunId: automation.runId,
            automationRuleId: automation.ruleId
        };
    }
    return {};
};
const getConversationDoc = (teamId, conversationId) => db.collection('teams').doc(teamId).collection('conversations').doc(conversationId);
exports.syncConversationOnMessageCreate = (0, database_1.onValueCreated)('widget_sessions/{widgetId}/{sessionId}/messages/{messageId}', async (event) => {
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
            logger.warn('Missing session data for conversation sync', { widgetId, sessionId, messageId });
            return null;
        }
        const teamId = sessionData.teamId;
        const conversationId = resolveConversationId(sessionData, sessionId);
        const timestamp = typeof message.timestamp === 'number' && Number.isFinite(message.timestamp)
            ? message.timestamp
            : Date.now();
        const sender = getSender(message);
        const isInternal = message.isInternal === true;
        const text = typeof message.text === 'string' ? message.text : '';
        const preview = text ? stripHtml(text).slice(0, 280) : '';
        const identity = await (0, identity_1.upsertIdentity)({
            teamId,
            visitorId: sessionData.visitorUid || null,
            email: sessionData.visitor?.email || null,
            externalUserId: sessionData.visitor?.externalUserId || null
        });
        const conversationRef = getConversationDoc(teamId, conversationId);
        let isNewConversation = false;
        await db.runTransaction(async (tx) => {
            const snap = await tx.get(conversationRef);
            const current = snap.exists ? snap.data() || {} : {};
            if (!snap.exists) {
                isNewConversation = true;
            }
            const sourceMailboxId = current.sourceMailboxId ||
                sessionData.sourceMailboxId ||
                sessionData.mailboxId ||
                current.mailboxId ||
                null;
            const sourceMailboxAddress = current.sourceMailboxAddress ||
                sessionData.sourceMailboxAddress ||
                sessionData.mailboxAddress ||
                current.mailboxAddress ||
                null;
            const sourceMailboxType = current.sourceMailboxType ||
                sessionData.sourceMailboxType ||
                null;
            const sourceTeamInboxId = current.sourceTeamInboxId ||
                sessionData.sourceTeamInboxId ||
                sessionData.teamInboxId ||
                current.teamInboxId ||
                null;
            const routingModeAtIngest = current.routingModeAtIngest ||
                sessionData.routingModeAtIngest ||
                sessionData.routingMode ||
                current.routingMode ||
                "manual";
            const ownershipModeAtIngest = current.ownershipModeAtIngest ||
                sessionData.ownershipModeAtIngest ||
                (sourceMailboxType === "personal"
                    ? "personal_only"
                    : sourceTeamInboxId
                        ? "team_inbox"
                        : sourceMailboxId
                            ? "team_visible"
                            : null);
            const updates = {
                teamId,
                widgetId,
                conversationId,
                sessionId,
                lastSessionId: sessionId,
                status: sessionData.status || current.status || 'open',
                ownerType: sessionData.ownerType || current.ownerType || null,
                ownerId: sessionData.ownerId || current.ownerId || null,
                handoverState: sessionData.handoverState || current.handoverState || null,
                modeAtCreation: sessionData.modeAtCreation || current.modeAtCreation || null,
                allowAIAtCreation: sessionData.allowAIAtCreation === true ||
                    (sessionData.allowAIAtCreation === undefined && current.allowAIAtCreation === true),
                humanFollowUpRequired: sessionData.humanFollowUpRequired === true,
                routingSnapshot: sessionData.routingSnapshot || current.routingSnapshot || null,
                ownershipUpdatedAt: sessionData.ownershipUpdatedAt || current.ownershipUpdatedAt || null,
                statusUpdatedAt: sessionData.statusUpdatedAt || current.statusUpdatedAt || null,
                lifecycleStatus: sessionData.lifecycleStatus ||
                    current.lifecycleStatus ||
                    'open',
                reminderAt: sessionData.reminderAt !== undefined
                    ? sessionData.reminderAt
                    : (current.reminderAt ?? null),
                statusChangedBy: sessionData.statusChangedBy ?? current.statusChangedBy ?? null,
                statusChangedAt: sessionData.statusChangedAt ?? current.statusChangedAt ?? null,
                assignmentPending: sessionData.assignmentPending === true,
                assignedUserId: sessionData.assignedUserId || null,
                assignedByAI: sessionData.assignedByAI === true,
                assignedBy: sessionData.assignedBy || null,
                assignedByName: sessionData.assignedByName || null,
                assignmentReason: sessionData.assignmentReason || null,
                assignedAt: sessionData.assignedAt || null,
                agentId: sessionData.agentId || null,
                agentName: sessionData.agentName || null,
                agentAvatarUrl: sessionData.agentAvatarUrl || null,
                agentConnectedAt: sessionData.agentConnectedAt || null,
                snoozeUntil: sessionData.snoozeUntil || null,
                snoozedBy: sessionData.snoozedBy || null,
                endedAt: sessionData.endedAt || null,
                chatType: sessionData.chatType || null,
                channelType: sessionData.channelType ||
                    current.channelType ||
                    (sessionData.mailboxId || sessionData.teamInboxId ? 'email' : 'chat'),
                mailboxId: sessionData.mailboxId || current.mailboxId || null,
                mailboxAddress: sessionData.mailboxAddress || current.mailboxAddress || null,
                mailboxDisplayName: sessionData.mailboxDisplayName || current.mailboxDisplayName || null,
                teamInboxId: sessionData.teamInboxId || current.teamInboxId || null,
                routingMode: sessionData.routingMode || current.routingMode || null,
                assigneeUserId: sessionData.assigneeUserId || current.assigneeUserId || null,
                sourceMailboxId,
                sourceMailboxAddress,
                sourceMailboxType,
                sourceTeamInboxId,
                routingModeAtIngest,
                ownershipModeAtIngest,
                visitorUid: sessionData.visitorUid || null,
                visitor: pickVisitor(sessionData.visitor),
                channel: sessionData.channel || 'widget',
                tags: Array.isArray(sessionData.tags) ? sessionData.tags : (current.tags ?? []),
                lastActivityAt: timestamp,
                updatedAt: firestore_1.FieldValue.serverTimestamp()
            };
            if (identity.identityId) {
                updates.identityId = identity.identityId;
            }
            if (identity.emailHash) {
                updates.emailHash = identity.emailHash;
            }
            if (sessionData.visitor?.externalUserId) {
                updates.externalUserId = sessionData.visitor.externalUserId;
            }
            if (!current.canonicalConversationId) {
                updates.canonicalConversationId = conversationId;
            }
            if (current.mergedIntoConversationId) {
                updates.mergedIntoConversationId = current.mergedIntoConversationId;
            }
            if (!current.createdAt) {
                updates.createdAt = sessionData.createdAt || timestamp;
            }
            if (isRenderableSender(sender) && !isInternal) {
                updates.lastMessageAt = timestamp;
                updates.lastMessageId = messageId;
                updates.lastMessageSender = sender;
                if (preview) {
                    updates.lastMessagePreview = preview;
                }
            }
            if (sender === 'visitor') {
                updates.lastCustomerMessageAt = timestamp;
                if (!current.firstCustomerMessageAt) {
                    updates.firstCustomerMessageAt = timestamp;
                    updates.firstCustomerMessageId = messageId;
                }
            }
            else if (sender === 'agent' || sender === 'bot') {
                updates.lastAgentMessageAt = timestamp;
                if (!current.firstAgentReplyAt) {
                    const firstCustomerAt = toMillis(current.firstCustomerMessageAt) ??
                        toMillis(updates.firstCustomerMessageAt);
                    if (firstCustomerAt) {
                        updates.firstAgentReplyAt = timestamp;
                        updates.firstAgentReplyMessageId = messageId;
                        updates.firstResponseSeconds = Math.max(0, Math.round((timestamp - firstCustomerAt) / 1000));
                    }
                }
            }
            tx.set(conversationRef, updates, { merge: true });
        });
        if (isNewConversation) {
            await (0, conversation_events_1.writeConversationEvent)({
                teamId,
                conversationId,
                sessionId,
                widgetId,
                eventType: 'conversation.created',
                eventId: `conversation.created:${conversationId}`,
                payload: {
                    conversationId,
                    createdAt: timestamp,
                    firstMessageId: messageId,
                    sender
                }
            });
        }
        if (!isInternal) {
            await (0, conversation_events_1.writeConversationEvent)({
                teamId,
                conversationId,
                sessionId,
                widgetId,
                eventType: 'message.created',
                eventId: `message.created:${conversationId}:${messageId}`,
                payload: {
                    messageId,
                    sender,
                    timestamp
                }
            });
        }
    }
    catch (error) {
        logger.error('Failed to sync conversation on message create', {
            widgetId,
            sessionId,
            messageId,
            error
        });
    }
    return null;
});
exports.syncConversationOnSessionUpdate = (0, database_1.onValueUpdated)('widget_sessions/{widgetId}/{sessionId}', async (event) => {
    const { widgetId, sessionId } = event.params;
    const before = event.data.before.val() || {};
    const after = event.data.after.val() || {};
    if (!after || !after.teamId)
        return null;
    const trackedFields = [
        'status',
        'ownerType',
        'ownerId',
        'handoverState',
        'modeAtCreation',
        'allowAIAtCreation',
        'humanFollowUpRequired',
        'routingSnapshot',
        'ownershipUpdatedAt',
        'statusUpdatedAt',
        'lifecycleStatus',
        'reminderAt',
        'statusChangedBy',
        'statusChangedAt',
        'assignedUserId',
        'assignmentPending',
        'assignedByAI',
        'assignedBy',
        'assignedByName',
        'assignmentReason',
        'assignedAt',
        'agentId',
        'agentName',
        'agentAvatarUrl',
        'agentConnectedAt',
        'snoozeUntil',
        'snoozedBy',
        'endedAt',
        'createdAt',
        'visitorUid',
        'visitor',
        'chatType',
        'channelType',
        'mailboxId',
        'mailboxAddress',
        'mailboxDisplayName',
        'teamInboxId',
        'routingMode',
        'assigneeUserId',
        'sourceMailboxId',
        'sourceMailboxAddress',
        'sourceMailboxType',
        'sourceTeamInboxId',
        'routingModeAtIngest',
        'ownershipModeAtIngest',
        'channel',
        'tags'
    ];
    const hasRelevantChange = trackedFields.some((field) => {
        const beforeValue = before[field];
        const afterValue = after[field];
        return JSON.stringify(beforeValue) !== JSON.stringify(afterValue);
    });
    if (!hasRelevantChange)
        return null;
    const teamId = after.teamId;
    const conversationId = resolveConversationId(after, sessionId);
    const conversationRef = getConversationDoc(teamId, conversationId);
    let isNewConversation = false;
    const automationContext = extractAutomationContext(after);
    try {
        await db.runTransaction(async (tx) => {
            const snap = await tx.get(conversationRef);
            const current = snap.exists ? snap.data() || {} : {};
            if (!snap.exists) {
                isNewConversation = true;
            }
            const sourceMailboxId = current.sourceMailboxId ||
                after.sourceMailboxId ||
                after.mailboxId ||
                current.mailboxId ||
                null;
            const sourceMailboxAddress = current.sourceMailboxAddress ||
                after.sourceMailboxAddress ||
                after.mailboxAddress ||
                current.mailboxAddress ||
                null;
            const sourceMailboxType = current.sourceMailboxType ||
                after.sourceMailboxType ||
                null;
            const sourceTeamInboxId = current.sourceTeamInboxId ||
                after.sourceTeamInboxId ||
                after.teamInboxId ||
                current.teamInboxId ||
                null;
            const routingModeAtIngest = current.routingModeAtIngest ||
                after.routingModeAtIngest ||
                after.routingMode ||
                current.routingMode ||
                "manual";
            const ownershipModeAtIngest = current.ownershipModeAtIngest ||
                after.ownershipModeAtIngest ||
                (sourceMailboxType === "personal"
                    ? "personal_only"
                    : sourceTeamInboxId
                        ? "team_inbox"
                        : sourceMailboxId
                            ? "team_visible"
                            : null);
            const updates = {
                teamId,
                widgetId,
                conversationId,
                sessionId,
                lastSessionId: sessionId,
                status: after.status || current.status || 'open',
                ownerType: after.ownerType || current.ownerType || null,
                ownerId: after.ownerId || current.ownerId || null,
                handoverState: after.handoverState || current.handoverState || null,
                modeAtCreation: after.modeAtCreation || current.modeAtCreation || null,
                allowAIAtCreation: after.allowAIAtCreation === true ||
                    (after.allowAIAtCreation === undefined && current.allowAIAtCreation === true),
                humanFollowUpRequired: after.humanFollowUpRequired === true,
                routingSnapshot: after.routingSnapshot || current.routingSnapshot || null,
                ownershipUpdatedAt: after.ownershipUpdatedAt || current.ownershipUpdatedAt || null,
                statusUpdatedAt: after.statusUpdatedAt || current.statusUpdatedAt || null,
                lifecycleStatus: after.lifecycleStatus ||
                    current.lifecycleStatus ||
                    'open',
                reminderAt: after.reminderAt !== undefined
                    ? after.reminderAt
                    : (current.reminderAt ?? null),
                statusChangedBy: after.statusChangedBy ?? current.statusChangedBy ?? null,
                statusChangedAt: after.statusChangedAt ?? current.statusChangedAt ?? null,
                assignmentPending: after.assignmentPending === true,
                assignedUserId: after.assignedUserId || null,
                assignedByAI: after.assignedByAI === true,
                assignedBy: after.assignedBy || null,
                assignedByName: after.assignedByName || null,
                assignmentReason: after.assignmentReason || null,
                assignedAt: after.assignedAt || null,
                agentId: after.agentId || null,
                agentName: after.agentName || null,
                agentAvatarUrl: after.agentAvatarUrl || null,
                agentConnectedAt: after.agentConnectedAt || null,
                snoozeUntil: after.snoozeUntil || null,
                snoozedBy: after.snoozedBy || null,
                endedAt: after.endedAt || null,
                chatType: after.chatType || null,
                channelType: after.channelType ||
                    current.channelType ||
                    (after.mailboxId || after.teamInboxId ? 'email' : 'chat'),
                mailboxId: after.mailboxId || current.mailboxId || null,
                mailboxAddress: after.mailboxAddress || current.mailboxAddress || null,
                mailboxDisplayName: after.mailboxDisplayName || current.mailboxDisplayName || null,
                teamInboxId: after.teamInboxId || current.teamInboxId || null,
                routingMode: after.routingMode || current.routingMode || null,
                assigneeUserId: after.assigneeUserId || current.assigneeUserId || null,
                sourceMailboxId,
                sourceMailboxAddress,
                sourceMailboxType,
                sourceTeamInboxId,
                routingModeAtIngest,
                ownershipModeAtIngest,
                visitorUid: after.visitorUid || null,
                visitor: pickVisitor(after.visitor),
                channel: after.channel || current.channel || 'widget',
                tags: Array.isArray(after.tags) ? after.tags : (current.tags ?? []),
                updatedAt: firestore_1.FieldValue.serverTimestamp()
            };
            if (!current.canonicalConversationId) {
                updates.canonicalConversationId = conversationId;
            }
            if (current.mergedIntoConversationId) {
                updates.mergedIntoConversationId = current.mergedIntoConversationId;
            }
            if (!current.createdAt) {
                updates.createdAt = after.createdAt || firestore_1.FieldValue.serverTimestamp();
            }
            tx.set(conversationRef, updates, { merge: true });
        });
        if (isNewConversation) {
            await (0, conversation_events_1.writeConversationEvent)({
                teamId,
                conversationId,
                sessionId,
                widgetId,
                eventType: 'conversation.created',
                eventId: `conversation.created:${conversationId}`,
                payload: {
                    conversationId,
                    createdAt: after.createdAt || null
                }
            });
        }
        const lifecycleBefore = before.lifecycleStatus ?? null;
        const lifecycleAfter = after.lifecycleStatus ?? null;
        const hasLifecycleChange = lifecycleBefore !== lifecycleAfter &&
            (lifecycleBefore !== null || lifecycleAfter !== null);
        if (hasLifecycleChange) {
            const actorUserId = after.statusChangedBy || null;
            const statusChangedAt = typeof after.statusChangedAt === 'number' && Number.isFinite(after.statusChangedAt)
                ? after.statusChangedAt
                : null;
            const targetUserIds = [after.assignedUserId, after.agentId].filter((userId, index, arr) => userId && arr.indexOf(userId) === index);
            await (0, conversation_events_1.writeConversationEvent)({
                teamId,
                conversationId,
                sessionId,
                widgetId,
                actorUserId,
                eventType: 'status.changed',
                eventId: statusChangedAt ? `status.changed:${conversationId}:${statusChangedAt}` : undefined,
                targetUserIds,
                payload: {
                    from: lifecycleBefore,
                    to: lifecycleAfter,
                    changedAt: statusChangedAt,
                    changedBy: actorUserId,
                    ...automationPayloadForField(automationContext, 'lifecycleStatus')
                }
            });
        }
        else {
            const statusBefore = before.status || null;
            const statusAfter = after.status || null;
            if (statusBefore !== statusAfter) {
                await (0, conversation_events_1.writeConversationEvent)({
                    teamId,
                    conversationId,
                    sessionId,
                    widgetId,
                    eventType: 'status.changed',
                    payload: {
                        from: statusBefore,
                        to: statusAfter,
                        ...automationPayloadForField(automationContext, 'status')
                    }
                });
            }
        }
        const assignedBefore = before.assignedUserId || null;
        const assignedAfter = after.assignedUserId || null;
        if (assignedBefore !== assignedAfter) {
            const assignmentRequestId = typeof after.lastAssignmentRequestId === 'string' && after.lastAssignmentRequestId.trim()
                ? after.lastAssignmentRequestId.trim()
                : null;
            const assignedAt = typeof after.assignedAt === 'number' && Number.isFinite(after.assignedAt)
                ? after.assignedAt
                : null;
            const assignmentKey = assignmentRequestId || assignedAt || assignedAfter || 'unknown';
            const assignmentEventId = `assignment.changed:${conversationId}:${assignmentKey}`;
            const targetUserIds = [assignedAfter, assignedBefore].filter((userId, index, arr) => userId && arr.indexOf(userId) === index);
            await (0, conversation_events_1.writeConversationEvent)({
                teamId,
                conversationId,
                sessionId,
                widgetId,
                actorUserId: after.assignedBy || null,
                eventType: 'assignment.changed',
                eventId: assignmentEventId,
                targetUserIds,
                payload: {
                    conversationId,
                    fromUserId: assignedBefore,
                    toUserId: assignedAfter,
                    reason: after.assignmentReason || null,
                    ...automationPayloadForField(automationContext, 'assignedUserId')
                }
            });
        }
        const snoozeBefore = before.snoozeUntil ?? null;
        const snoozeAfter = after.snoozeUntil ?? null;
        if (snoozeBefore !== snoozeAfter) {
            const snoozeKey = snoozeAfter ? String(snoozeAfter) : 'cleared';
            const snoozeEventId = `snooze.changed:${conversationId}:${snoozeKey}`;
            const actorUserId = after.snoozedBy || after.assignedUserId || null;
            const targetUserIds = actorUserId ? [actorUserId] : [];
            await (0, conversation_events_1.writeConversationEvent)({
                teamId,
                conversationId,
                sessionId,
                widgetId,
                actorUserId,
                eventType: 'snooze.changed',
                eventId: snoozeEventId,
                targetUserIds,
                payload: {
                    conversationId,
                    snoozeUntil: snoozeAfter,
                    actorUserId,
                    ...automationPayloadForField(automationContext, 'snoozeUntil')
                }
            });
        }
        const beforeTags = Array.isArray(before.tags) ? before.tags : [];
        const afterTags = Array.isArray(after.tags) ? after.tags : [];
        const addedTags = afterTags.filter((tag) => !beforeTags.includes(tag));
        const removedTags = beforeTags.filter((tag) => !afterTags.includes(tag));
        const tagActorUserId = typeof after.tagsUpdatedBy === 'string' ? after.tagsUpdatedBy : null;
        if (addedTags.length > 0) {
            await (0, conversation_events_1.writeConversationEvent)({
                teamId,
                conversationId,
                sessionId,
                widgetId,
                actorUserId: tagActorUserId,
                eventType: 'tag.added',
                payload: {
                    conversationId,
                    tags: afterTags,
                    added: addedTags,
                    ...automationPayloadForField(automationContext, 'tags')
                }
            });
        }
        if (removedTags.length > 0) {
            await (0, conversation_events_1.writeConversationEvent)({
                teamId,
                conversationId,
                sessionId,
                widgetId,
                actorUserId: tagActorUserId,
                eventType: 'tag.removed',
                payload: {
                    conversationId,
                    tags: afterTags,
                    removed: removedTags,
                    ...automationPayloadForField(automationContext, 'tags')
                }
            });
        }
    }
    catch (error) {
        logger.error('Failed to sync conversation on session update', {
            widgetId,
            sessionId,
            error
        });
    }
    return null;
});
//# sourceMappingURL=conversation-aggregate.js.map