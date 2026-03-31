"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.cleanupRetentionData = exports.deleteOwnAccount = exports.deleteUserData = exports.exportConversation = exports.updatePrivacySettings = void 0;
const https_1 = require("firebase-functions/v2/https");
const scheduler_1 = require("firebase-functions/v2/scheduler");
const https_2 = require("firebase-functions/v2/https");
const app_1 = require("firebase-admin/app");
const auth_1 = require("firebase-admin/auth");
const database_1 = require("firebase-admin/database");
const firestore_1 = require("firebase-admin/firestore");
const crypto = __importStar(require("crypto"));
const audit_1 = require("./audit");
const emails_1 = require("./emails");
const logger_1 = require("./utils/logger");
try {
    (0, app_1.initializeApp)();
}
catch (error) {
    // already initialized
}
const db = (0, firestore_1.getFirestore)();
let rtdbInstance = null;
const getRtdb = () => {
    if (!rtdbInstance) {
        rtdbInstance = (0, database_1.getDatabase)();
    }
    return rtdbInstance;
};
const logger = (0, logger_1.createLogger)('Privacy');
const PRIVACY_DOC_ID = 'default';
const DEFAULT_RETENTION_DAYS = 90;
const DEFAULT_AUDIT_DAYS = 365;
const RETENTION_OPTIONS = new Set([30, 90, 180]);
const AUDIT_OPTIONS = new Set([180, 365, 730]);
const DAY_MS = 24 * 60 * 60 * 1000;
const normalizeEmail = (value) => (value || '').trim().toLowerCase();
const hashEmail = (emailNorm) => crypto.createHash('sha256').update(emailNorm).digest('hex');
const assertTeamAdmin = async (uid, teamId) => {
    const memberDoc = await db.collection('teamMembers').doc(uid).get();
    if (!memberDoc.exists) {
        throw new https_2.HttpsError('permission-denied', 'Not a team member');
    }
    const data = memberDoc.data();
    if (!data?.teamId || data.teamId !== teamId) {
        throw new https_2.HttpsError('permission-denied', 'Not a team member');
    }
    if (data?.status && data.status !== 'active') {
        throw new https_2.HttpsError('permission-denied', 'Team membership inactive');
    }
    const isAdmin = data?.role === 'admin';
    const isOwner = data?.teamOwnerId === uid;
    if (isAdmin || isOwner)
        return;
    const teamDoc = await db.collection('teams').doc(teamId).get();
    if (teamDoc.exists && teamDoc.data()?.ownerId === uid)
        return;
    throw new https_2.HttpsError('permission-denied', 'Admin access required');
};
const assertTeamMember = async (uid, teamId) => {
    const memberDoc = await db.collection('teamMembers').doc(uid).get();
    if (!memberDoc.exists) {
        throw new https_2.HttpsError('permission-denied', 'Not a team member');
    }
    const data = memberDoc.data();
    if (!data?.teamId || data.teamId !== teamId) {
        throw new https_2.HttpsError('permission-denied', 'Not a team member');
    }
    if (data?.status && data.status !== 'active') {
        throw new https_2.HttpsError('permission-denied', 'Team membership inactive');
    }
};
const privacySettingsRef = (teamId) => db.collection('teams').doc(teamId).collection('privacySettings').doc(PRIVACY_DOC_ID);
const loadPrivacySettings = async (teamId) => {
    const snap = await privacySettingsRef(teamId).get();
    const data = snap.data() || {};
    const retentionDays = RETENTION_OPTIONS.has(data.retentionDays) ? data.retentionDays : DEFAULT_RETENTION_DAYS;
    const auditRetentionDays = AUDIT_OPTIONS.has(data.auditRetentionDays) ? data.auditRetentionDays : DEFAULT_AUDIT_DAYS;
    return { retentionDays, auditRetentionDays };
};
const deleteQueryBatch = async (query, limitCount = 250) => {
    const snapshot = await query.limit(limitCount).get();
    if (snapshot.empty)
        return 0;
    const batch = db.batch();
    snapshot.docs.forEach((docSnap) => batch.delete(docSnap.ref));
    await batch.commit();
    return snapshot.size;
};
const deleteCollectionOlderThan = async (collection, field, cutoff) => {
    let total = 0;
    while (true) {
        const query = collection.where(field, '<', cutoff);
        const deleted = await deleteQueryBatch(query);
        total += deleted;
        if (deleted === 0)
            break;
    }
    return total;
};
const deleteCollection = async (collection, limitCount = 250) => {
    let total = 0;
    while (true) {
        const snapshot = await collection.limit(limitCount).get();
        if (snapshot.empty)
            break;
        const batch = db.batch();
        snapshot.docs.forEach((docSnap) => batch.delete(docSnap.ref));
        await batch.commit();
        total += snapshot.size;
    }
    return total;
};
exports.updatePrivacySettings = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    if (!request.auth) {
        throw new https_2.HttpsError('unauthenticated', 'Authentication required');
    }
    const { teamId, settings } = request.data;
    if (!teamId) {
        throw new https_2.HttpsError('invalid-argument', 'teamId is required');
    }
    await assertTeamAdmin(request.auth.uid, teamId);
    const retentionDays = typeof settings?.retentionDays === 'number' && RETENTION_OPTIONS.has(settings.retentionDays)
        ? settings.retentionDays
        : DEFAULT_RETENTION_DAYS;
    const auditRetentionDays = typeof settings?.auditRetentionDays === 'number' && AUDIT_OPTIONS.has(settings.auditRetentionDays)
        ? settings.auditRetentionDays
        : DEFAULT_AUDIT_DAYS;
    await privacySettingsRef(teamId).set({
        retentionDays,
        auditRetentionDays,
        updatedAt: firestore_1.FieldValue.serverTimestamp(),
        updatedBy: request.auth.uid
    }, { merge: true });
    await (0, audit_1.writeAuditEvent)({
        teamId,
        type: 'privacy.retention_updated',
        actorUserId: request.auth.uid,
        diffSummary: `Retention ${retentionDays}d, audit ${auditRetentionDays}d`
    });
    return { success: true };
});
exports.exportConversation = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    if (!request.auth) {
        throw new https_2.HttpsError('unauthenticated', 'Authentication required');
    }
    const { teamId, widgetId, sessionId } = request.data;
    if (!teamId || !widgetId || !sessionId) {
        throw new https_2.HttpsError('invalid-argument', 'teamId, widgetId, sessionId are required');
    }
    await assertTeamMember(request.auth.uid, teamId);
    const sessionSnap = await getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`).get();
    if (!sessionSnap.exists()) {
        throw new https_2.HttpsError('not-found', 'Session not found');
    }
    const session = sessionSnap.val();
    if (session?.teamId && session.teamId !== teamId) {
        throw new https_2.HttpsError('permission-denied', 'Session does not belong to team');
    }
    const messagesSnap = await getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}/messages`).get();
    const messages = [];
    if (messagesSnap.exists()) {
        const data = messagesSnap.val();
        Object.keys(data).forEach((id) => {
            messages.push({ id, ...data[id] });
        });
        messages.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
    }
    const conversationId = session?.conversationId || sessionId;
    const eventsSnap = await db
        .collection('teams')
        .doc(teamId)
        .collection('conversation_events')
        .where('conversationId', '==', conversationId)
        .orderBy('createdAt', 'asc')
        .get();
    const events = eventsSnap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }));
    const payload = {
        exportedAt: new Date().toISOString(),
        teamId,
        widgetId,
        sessionId,
        conversationId,
        session,
        messages,
        events
    };
    await (0, audit_1.writeAuditEvent)({
        teamId,
        type: 'privacy.conversation_exported',
        actorUserId: request.auth.uid,
        targetId: conversationId,
        diffSummary: `Exported conversation ${conversationId}`
    });
    const filename = `conversation-${conversationId}-${Date.now()}.json`;
    return { filename, content: JSON.stringify(payload, null, 2) };
});
exports.deleteUserData = (0, https_1.onCall)({ enforceAppCheck: true, secrets: [emails_1.resendApiKey] }, async (request) => {
    if (!request.auth) {
        throw new https_2.HttpsError('unauthenticated', 'Authentication required');
    }
    const { teamId, email } = request.data;
    if (!teamId || !email) {
        throw new https_2.HttpsError('invalid-argument', 'teamId and email are required');
    }
    await assertTeamAdmin(request.auth.uid, teamId);
    const emailNorm = normalizeEmail(email);
    if (!emailNorm) {
        throw new https_2.HttpsError('invalid-argument', 'Invalid email');
    }
    const emailHash = hashEmail(emailNorm);
    const identityId = `email_${emailHash}`;
    const identityRef = db.collection('teams').doc(teamId).collection('identities').doc(identityId);
    const identitySnap = await identityRef.get();
    const identityData = identitySnap.exists ? (identitySnap.data() || {}) : {};
    const visitorIds = Array.isArray(identityData.visitorIds) ? identityData.visitorIds : [];
    const externalUserId = identityData.externalUserId;
    const lookupDeletes = [];
    lookupDeletes.push(db.collection('teams').doc(teamId).collection('identity_lookup').doc(`email:${emailHash}`).delete().catch(() => null));
    visitorIds.forEach((id) => {
        lookupDeletes.push(db.collection('teams').doc(teamId).collection('identity_lookup').doc(`visitor:${id}`).delete().catch(() => null));
    });
    if (externalUserId) {
        lookupDeletes.push(db.collection('teams').doc(teamId).collection('identity_lookup').doc(`external:${externalUserId}`).delete().catch(() => null));
    }
    await Promise.all(lookupDeletes);
    if (identitySnap.exists) {
        await identityRef.delete();
    }
    const conversationIds = new Set();
    const conversationRef = db.collection('teams').doc(teamId).collection('conversations');
    const byIdentity = await conversationRef.where('identityId', '==', identityId).get();
    byIdentity.forEach((docSnap) => conversationIds.add(docSnap.id));
    const byHash = await conversationRef.where('emailHash', '==', emailHash).get();
    byHash.forEach((docSnap) => conversationIds.add(docSnap.id));
    const byVisitorEmail = await conversationRef.where('visitor.email', '==', emailNorm).get();
    byVisitorEmail.forEach((docSnap) => conversationIds.add(docSnap.id));
    const conversationDeletes = Array.from(conversationIds).map((id) => conversationRef.doc(id).delete().catch(() => null));
    await Promise.all(conversationDeletes);
    const summaryRef = db.collection('teams').doc(teamId).collection('session_summaries');
    const summarySnap = await summaryRef.where('visitor.email', '==', emailNorm).get();
    const summaryDeletes = summarySnap.docs.map((docSnap) => summaryRef.doc(docSnap.id).delete().catch(() => null));
    await Promise.all(summaryDeletes);
    // Delete conversation events tied to deleted conversations
    for (const conversationId of conversationIds) {
        const eventsSnap = await db
            .collection('teams')
            .doc(teamId)
            .collection('conversation_events')
            .where('conversationId', '==', conversationId)
            .get();
        const batch = db.batch();
        eventsSnap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
        if (!eventsSnap.empty) {
            await batch.commit();
        }
    }
    // Delete RTDB sessions + messages
    const widgetsSnap = await db.collection('widgets').get();
    let deletedSessions = 0;
    const updates = {};
    // We cannot delete all widget sessions blindly; we need to scan
    for (const docSnap of widgetsSnap.docs) {
        const data = docSnap.data();
        const widgetTeamId = data.teamId || data.base?.teamId;
        if (widgetTeamId !== teamId)
            continue;
        const widgetId = docSnap.id;
        const sessionSnap = await getRtdb().ref(`widget_sessions/${widgetId}`).get();
        if (!sessionSnap.exists())
            continue;
        const sessions = sessionSnap.val() || {};
        Object.keys(sessions).forEach((sessionId) => {
            const session = sessions[sessionId];
            const matches = session?.identityId === identityId ||
                session?.emailHash === emailHash ||
                normalizeEmail(session?.visitor?.email) === emailNorm ||
                visitorIds.includes(session?.visitorUid);
            if (!matches)
                return;
            updates[`widget_sessions/${widgetId}/${sessionId}`] = null;
            deletedSessions += 1;
        });
    }
    if (Object.keys(updates).length > 0) {
        await getRtdb().ref().update(updates);
    }
    await (0, audit_1.writeAuditEvent)({
        teamId,
        type: 'privacy.user_deleted',
        actorUserId: request.auth.uid,
        diffSummary: `Deleted user data for ${emailNorm}`
    });
    // Best effort confirmation email to deleted user email.
    const apiKey = emails_1.resendApiKey.value();
    const emailContext = (0, emails_1.getEmailContext)();
    if (apiKey && emailNorm.includes('@')) {
        await (0, emails_1.sendTransactionalEmail)({
            apiKey,
            to: emailNorm,
            template: 'privacy-data-deleted',
            tags: [
                { name: 'team_id', value: teamId },
                { name: 'user_id', value: request.auth.uid }
            ],
            payload: {
                userName: emailNorm,
                privacyUrl: emailContext.privacyUrl
            }
        }).catch((error) => {
            logger.warn('Failed to send privacy-data-deleted email', { teamId, email: emailNorm, error });
        });
    }
    return {
        success: true,
        deletedConversations: conversationIds.size,
        deletedSessions
    };
});
exports.deleteOwnAccount = (0, https_1.onCall)({ enforceAppCheck: true, secrets: [emails_1.resendApiKey] }, async (request) => {
    if (!request.auth) {
        throw new https_2.HttpsError('unauthenticated', 'Authentication required');
    }
    const uid = request.auth.uid;
    const ownedTeamsSnap = await db.collection('teams').where('ownerId', '==', uid).limit(1).get();
    if (!ownedTeamsSnap.empty) {
        throw new https_2.HttpsError('failed-precondition', 'Transfer ownership or delete your workspace before deleting your account.');
    }
    const [memberSnap, userSnap] = await Promise.all([
        db.collection('teamMembers').doc(uid).get(),
        db.collection('users').doc(uid).get()
    ]);
    const memberData = memberSnap.data() || {};
    const teamId = typeof memberData.teamId === 'string' ? memberData.teamId : null;
    const userData = userSnap.data() || {};
    const accountEmail = normalizeEmail(String(userData.email || '')) ||
        normalizeEmail(String(request.auth.token?.email || ''));
    const userRef = userSnap.ref;
    await Promise.all([
        deleteCollection(userRef.collection('notifications')).catch(() => 0),
        deleteCollection(userRef.collection('notificationSettings')).catch(() => 0)
    ]);
    if (userSnap.exists) {
        await userRef.delete().catch(() => null);
    }
    if (memberSnap.exists) {
        await memberSnap.ref.delete().catch(() => null);
    }
    if (teamId) {
        await (0, audit_1.writeAuditEvent)({
            teamId,
            type: 'privacy.account_deleted',
            actorUserId: uid,
            diffSummary: `User ${uid} deleted own account`
        });
    }
    const apiKey = emails_1.resendApiKey.value();
    const emailContext = (0, emails_1.getEmailContext)();
    if (apiKey && accountEmail.includes('@')) {
        await (0, emails_1.sendTransactionalEmail)({
            apiKey,
            to: accountEmail,
            template: 'account-deleted',
            tags: [
                { name: 'team_id', value: teamId || '' },
                { name: 'user_id', value: uid }
            ].filter((tag) => Boolean(tag.value)),
            payload: {
                userName: userData.displayName || accountEmail,
                supportEmail: emailContext.supportEmail
            }
        }).catch((error) => {
            logger.warn('Failed to send account-deleted email', { uid, accountEmail, error });
        });
    }
    try {
        await (0, auth_1.getAuth)().deleteUser(uid);
    }
    catch (error) {
        if (error?.code !== 'auth/user-not-found') {
            throw new https_2.HttpsError('internal', 'Failed to delete authentication account');
        }
    }
    return { success: true };
});
exports.cleanupRetentionData = (0, scheduler_1.onSchedule)({ schedule: 'every 24 hours', region: 'us-central1', timeoutSeconds: 540 }, async () => {
    const teamsSnap = await db.collection('teams').get();
    for (const teamDoc of teamsSnap.docs) {
        const teamId = teamDoc.id;
        try {
            const { retentionDays, auditRetentionDays } = await loadPrivacySettings(teamId);
            const cutoffMs = Date.now() - retentionDays * DAY_MS;
            const auditCutoff = Date.now() - auditRetentionDays * DAY_MS;
            const conversationsRef = db.collection('teams').doc(teamId).collection('conversations');
            const summariesRef = db.collection('teams').doc(teamId).collection('session_summaries');
            const eventsRef = db.collection('teams').doc(teamId).collection('conversation_events');
            const auditsRef = db.collection('teams').doc(teamId).collection('audit_events');
            const deletedConversations = await deleteCollectionOlderThan(conversationsRef, 'lastActivityAt', cutoffMs);
            const deletedSummaries = await deleteCollectionOlderThan(summariesRef, 'lastActivityAt', cutoffMs);
            const deletedEvents = await deleteCollectionOlderThan(eventsRef, 'createdAt', firestore_1.Timestamp.fromMillis(cutoffMs));
            const deletedAudits = await deleteCollectionOlderThan(auditsRef, 'createdAt', firestore_1.Timestamp.fromMillis(auditCutoff));
            // RTDB cleanup
            let deletedSessions = 0;
            const widgetsSnap = await db.collection('widgets').get();
            const updates = {};
            for (const docSnap of widgetsSnap.docs) {
                const data = docSnap.data();
                const widgetTeamId = data.teamId || data.base?.teamId;
                if (widgetTeamId !== teamId)
                    continue;
                const widgetId = docSnap.id;
                const sessionSnap = await getRtdb().ref(`widget_sessions/${widgetId}`).get();
                if (!sessionSnap.exists())
                    continue;
                const sessions = sessionSnap.val() || {};
                Object.keys(sessions).forEach((sessionId) => {
                    const session = sessions[sessionId];
                    const lastActivity = session?.lastActivityAt ||
                        session?.lastMessageTimestamp ||
                        session?.createdAt ||
                        0;
                    if (lastActivity && lastActivity < cutoffMs) {
                        updates[`widget_sessions/${widgetId}/${sessionId}`] = null;
                        deletedSessions += 1;
                    }
                });
            }
            if (Object.keys(updates).length > 0) {
                await getRtdb().ref().update(updates);
            }
            if (deletedConversations || deletedSummaries || deletedEvents || deletedAudits || deletedSessions) {
                await (0, audit_1.writeAuditEvent)({
                    teamId,
                    type: 'privacy.retention_cleanup',
                    diffSummary: `sessions=${deletedSessions}, conversations=${deletedConversations}, summaries=${deletedSummaries}, events=${deletedEvents}, audits=${deletedAudits}`
                });
            }
        }
        catch (error) {
            logger.warn('Retention cleanup failed', { teamId, error });
        }
    }
});
//# sourceMappingURL=privacy.js.map