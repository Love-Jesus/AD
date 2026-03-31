"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeEmailAddress = void 0;
exports.filterSuppressedRecipients = filterSuppressedRecipients;
exports.markRecipientSuppressed = markRecipientSuppressed;
const crypto_1 = __importDefault(require("crypto"));
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
if (!(0, app_1.getApps)().length) {
    (0, app_1.initializeApp)();
}
const db = (0, firestore_1.getFirestore)();
const SUPPRESSION_COLLECTION = 'emailSuppressions';
const normalizeEmailAddress = (value) => value.trim().toLowerCase();
exports.normalizeEmailAddress = normalizeEmailAddress;
const suppressionDocId = (email) => crypto_1.default.createHash('sha256').update((0, exports.normalizeEmailAddress)(email)).digest('hex');
async function filterSuppressedRecipients(recipients) {
    const normalized = recipients
        .map((value) => (0, exports.normalizeEmailAddress)(value || ''))
        .filter(Boolean);
    if (!normalized.length) {
        return { allowed: [], suppressed: [] };
    }
    const uniqueRecipients = Array.from(new Set(normalized));
    try {
        const snapshots = await Promise.all(uniqueRecipients.map((email) => db.collection(SUPPRESSION_COLLECTION).doc(suppressionDocId(email)).get()));
        const suppressed = new Set();
        snapshots.forEach((docSnap, index) => {
            if (!docSnap.exists)
                return;
            const data = docSnap.data() || {};
            if (data.status === 'suppressed') {
                suppressed.add(uniqueRecipients[index]);
            }
        });
        const allowed = [];
        uniqueRecipients.forEach((email) => {
            if (!suppressed.has(email)) {
                allowed.push(email);
            }
        });
        return { allowed, suppressed: Array.from(suppressed) };
    }
    catch (error) {
        console.warn('Suppression lookup failed, continuing with all recipients', error);
        return { allowed: uniqueRecipients, suppressed: [] };
    }
}
async function markRecipientSuppressed(input) {
    const email = (0, exports.normalizeEmailAddress)(input.email || '');
    if (!email)
        return;
    const ref = db.collection(SUPPRESSION_COLLECTION).doc(suppressionDocId(email));
    const existing = await ref.get();
    const existingData = existing.data() || {};
    await ref.set({
        email,
        status: 'suppressed',
        source: 'resend-webhook',
        teamId: input.teamId || existingData.teamId || null,
        userId: input.userId || existingData.userId || null,
        firstSuppressedAt: existingData.firstSuppressedAt || firestore_1.FieldValue.serverTimestamp(),
        lastSuppressedAt: firestore_1.FieldValue.serverTimestamp(),
        lastEventType: input.eventType,
        lastReason: input.reason || null,
        lastEmailId: input.emailId || null,
        lastSvixId: input.svixId || null,
        eventCount: firestore_1.FieldValue.increment(1),
        metadata: input.metadata || {},
        updatedAt: firestore_1.FieldValue.serverTimestamp()
    }, { merge: true });
}
//# sourceMappingURL=suppressions.js.map