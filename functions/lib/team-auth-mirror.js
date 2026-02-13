"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mirrorTeamMemberDeleted = exports.mirrorTeamMemberUpdated = exports.mirrorTeamMemberCreated = void 0;
const firestore_1 = require("firebase-functions/v2/firestore");
const database_1 = require("firebase-admin/database");
const v2_1 = require("firebase-functions/v2");
const isActiveTeamMemberStatus = (status) => {
    if (!status)
        return true;
    return status !== "removed" && status !== "invited";
};
function toMirrorPayload(m) {
    return {
        role: m.role || "member",
        isActive: isActiveTeamMemberStatus(m.status),
        mirroredAt: Date.now(),
    };
}
// CREATED: event.data is the created DocumentSnapshot
exports.mirrorTeamMemberCreated = (0, firestore_1.onDocumentCreated)("teamMembers/{memberId}", async (event) => {
    const snap = event.data; // ✅ snapshot
    const data = snap?.data();
    if (!data?.teamId || !data?.userId)
        return;
    const db = (0, database_1.getDatabase)();
    await db.ref(`team_auth/${data.teamId}/members/${data.userId}`).set(toMirrorPayload(data));
    v2_1.logger.info("Mirrored team member created", { teamId: data.teamId, userId: data.userId });
});
// UPDATED: event.data has before/after
exports.mirrorTeamMemberUpdated = (0, firestore_1.onDocumentUpdated)("teamMembers/{memberId}", async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!after?.teamId || !after?.userId)
        return;
    const db = (0, database_1.getDatabase)();
    // If team/user changed, remove old mirror entry
    if (before?.teamId && before?.userId) {
        const moved = before.teamId !== after.teamId || before.userId !== after.userId;
        if (moved) {
            await db.ref(`team_auth/${before.teamId}/members/${before.userId}`).remove();
            v2_1.logger.info("Removed from old team_auth", {
                oldTeamId: before.teamId,
                oldUserId: before.userId,
            });
        }
    }
    // Upsert new mirror entry
    await db.ref(`team_auth/${after.teamId}/members/${after.userId}`).set(toMirrorPayload(after));
    v2_1.logger.info("Mirrored team member updated", { teamId: after.teamId, userId: after.userId });
});
// DELETED: event.data is the deleted DocumentSnapshot
exports.mirrorTeamMemberDeleted = (0, firestore_1.onDocumentDeleted)("teamMembers/{memberId}", async (event) => {
    const snap = event.data; // ✅ snapshot
    const data = snap?.data();
    if (!data?.teamId || !data?.userId)
        return;
    const db = (0, database_1.getDatabase)();
    await db.ref(`team_auth/${data.teamId}/members/${data.userId}`).remove();
    v2_1.logger.info("Removed team member from mirror", { teamId: data.teamId, userId: data.userId });
});
//# sourceMappingURL=team-auth-mirror.js.map