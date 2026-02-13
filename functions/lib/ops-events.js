"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.writeOpsEvent = writeOpsEvent;
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
if (!(0, app_1.getApps)().length) {
    (0, app_1.initializeApp)();
}
const db = (0, firestore_1.getFirestore)();
async function writeOpsEvent(input) {
    if (!input.teamId)
        return;
    const payload = {
        teamId: input.teamId,
        type: input.type,
        severity: input.severity || 'error',
        source: input.source || 'unknown',
        message: input.message || '',
        actorUserId: input.actorUserId || null,
        requestId: input.requestId || null,
        traceId: input.traceId || null,
        metadata: input.metadata || {},
        createdAt: firestore_1.FieldValue.serverTimestamp(),
    };
    await db.collection('teams').doc(input.teamId).collection('ops_events').add(payload);
}
//# sourceMappingURL=ops-events.js.map