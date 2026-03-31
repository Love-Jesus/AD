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
exports.resendWebhookHttp = exports.resendWebhookSecret = void 0;
const https_1 = require("firebase-functions/v2/https");
const params_1 = require("firebase-functions/params");
const admin = __importStar(require("firebase-admin"));
const resend_1 = require("resend");
const ops_events_1 = require("../ops-events");
const suppressions_1 = require("./suppressions");
try {
    admin.initializeApp();
}
catch (error) {
    // already initialized
}
const db = admin.firestore();
exports.resendWebhookSecret = (0, params_1.defineSecret)('RESEND_WEBHOOK_SECRET');
const SUPPRESSION_EVENT_TYPES = new Set(['email.bounced', 'email.complained', 'email.suppressed']);
const INCIDENT_EVENT_TYPES = new Set(['email.bounced', 'email.complained', 'email.failed', 'email.suppressed']);
const sanitizeDocId = (value) => value.replace(/[\/\\]/g, '_');
const normalizeOptional = (value) => {
    if (typeof value !== 'string')
        return null;
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
};
const getTag = (tags, key) => {
    if (!tags || typeof tags !== 'object')
        return null;
    const value = tags[key];
    return normalizeOptional(value);
};
async function resolveRecipientIdentity(email) {
    if (!email)
        return { userId: null, teamId: null };
    try {
        const userSnap = await db.collection('users').where('email', '==', email).limit(1).get();
        if (userSnap.empty)
            return { userId: null, teamId: null };
        const userId = userSnap.docs[0].id;
        const [memberDoc, userDoc] = await Promise.all([
            db.collection('teamMembers').doc(userId).get(),
            db.collection('users').doc(userId).get()
        ]);
        const memberData = memberDoc.data() || {};
        const userData = userDoc.data() || {};
        const teamId = (typeof memberData.teamId === 'string' && memberData.teamId) ||
            (typeof userData.teamId === 'string' && userData.teamId) ||
            null;
        return { userId, teamId };
    }
    catch (error) {
        console.error('Failed to resolve recipient identity', { email, error });
        return { userId: null, teamId: null };
    }
}
exports.resendWebhookHttp = (0, https_1.onRequest)({
    region: 'us-central1',
    secrets: [exports.resendWebhookSecret]
}, async (req, res) => {
    if (req.method === 'OPTIONS') {
        return res.status(204).send('');
    }
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method Not Allowed' });
    }
    const webhookSecret = exports.resendWebhookSecret.value();
    if (!webhookSecret) {
        console.error('Missing RESEND_WEBHOOK_SECRET');
        return res.status(500).json({ error: 'Webhook secret not configured' });
    }
    const svixId = normalizeOptional(req.get('svix-id'));
    const svixTimestamp = normalizeOptional(req.get('svix-timestamp'));
    const svixSignature = normalizeOptional(req.get('svix-signature'));
    if (!svixId || !svixTimestamp || !svixSignature) {
        return res.status(400).json({ error: 'Missing webhook signature headers' });
    }
    const rawPayload = (req.rawBody instanceof Buffer ? req.rawBody.toString('utf8') : '') ||
        JSON.stringify(req.body || {});
    let event;
    try {
        event = new resend_1.Resend().webhooks.verify({
            payload: rawPayload,
            headers: {
                id: svixId,
                timestamp: svixTimestamp,
                signature: svixSignature
            },
            webhookSecret
        });
    }
    catch (error) {
        console.error('Invalid Resend webhook signature', error);
        return res.status(401).json({ error: 'Invalid webhook signature' });
    }
    const dedupeDocId = sanitizeDocId(svixId);
    const existing = await db.collection('emailWebhookEvents').doc(dedupeDocId).get();
    if (existing.exists) {
        return res.status(200).json({ ok: true, deduped: true });
    }
    const eventAny = event;
    const eventType = normalizeOptional(eventAny?.type) || 'unknown';
    const eventData = (eventAny?.data || {});
    const tags = (eventData.tags || {});
    const recipientList = Array.isArray(eventData.to)
        ? eventData.to.map((value) => (0, suppressions_1.normalizeEmailAddress)(String(value || ''))).filter(Boolean)
        : [];
    const primaryRecipient = recipientList[0] || null;
    const emailId = normalizeOptional(eventData.email_id);
    const taggedTeamId = getTag(tags, 'team_id');
    const taggedUserId = getTag(tags, 'user_id');
    const resolvedIdentity = await resolveRecipientIdentity(primaryRecipient || '');
    const userId = taggedUserId || resolvedIdentity.userId;
    const teamId = taggedTeamId || resolvedIdentity.teamId;
    const storedPayload = {
        svixId,
        eventType,
        eventCreatedAt: normalizeOptional(eventAny?.created_at),
        emailId,
        subject: normalizeOptional(eventData.subject),
        recipientList,
        primaryRecipient,
        from: normalizeOptional(eventData.from),
        tags: tags || {},
        userId: userId || null,
        teamId: teamId || null,
        raw: eventAny,
        receivedAt: admin.firestore.FieldValue.serverTimestamp()
    };
    await db.collection('emailWebhookEvents').doc(dedupeDocId).set(storedPayload, { merge: false });
    if (teamId) {
        await db
            .collection('teams')
            .doc(teamId)
            .collection('emailWebhookEvents')
            .doc(dedupeDocId)
            .set(storedPayload, { merge: false });
    }
    if (primaryRecipient && SUPPRESSION_EVENT_TYPES.has(eventType)) {
        const reason = eventType === 'email.bounced'
            ? normalizeOptional(eventData.bounce?.message)
            : eventType === 'email.suppressed'
                ? normalizeOptional(eventData.suppressed?.message)
                : null;
        await (0, suppressions_1.markRecipientSuppressed)({
            email: primaryRecipient,
            eventType,
            reason: reason || undefined,
            emailId: emailId || undefined,
            svixId,
            userId,
            teamId,
            metadata: {
                subject: normalizeOptional(eventData.subject),
                from: normalizeOptional(eventData.from)
            }
        });
    }
    if (teamId && INCIDENT_EVENT_TYPES.has(eventType)) {
        await (0, ops_events_1.writeOpsEvent)({
            teamId,
            type: 'email.delivery_issue',
            severity: eventType === 'email.complained' ? 'error' : 'warn',
            source: 'resend-webhook',
            message: `${eventType} for ${primaryRecipient || 'unknown recipient'}`,
            metadata: {
                eventType,
                emailId,
                recipient: primaryRecipient,
                subject: normalizeOptional(eventData.subject)
            }
        });
    }
    return res.status(200).json({ ok: true });
});
//# sourceMappingURL=webhooks.js.map