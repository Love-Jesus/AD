"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.writeAuditEvent = writeAuditEvent;
const firestore_1 = require("firebase-admin/firestore");
const logger_1 = require("./utils/logger");
const db = (0, firestore_1.getFirestore)();
const logger = (0, logger_1.createLogger)('Audit');
async function writeAuditEvent(input) {
    const { teamId, type, actorUserId, targetId, diffSummary } = input;
    if (!teamId || !type)
        return;
    try {
        await db
            .collection('teams')
            .doc(teamId)
            .collection('audit_events')
            .add({
            type,
            actorUserId: actorUserId || null,
            targetId: targetId || null,
            diffSummary: diffSummary || null,
            createdAt: firestore_1.FieldValue.serverTimestamp()
        });
    }
    catch (error) {
        logger.warn('Failed to write audit event', { teamId, type, error });
    }
}
//# sourceMappingURL=audit.js.map