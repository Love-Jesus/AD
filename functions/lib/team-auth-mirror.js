"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ensureTeamAuthMirror = exports.mirrorTeamMemberDeleted = exports.mirrorTeamMemberUpdated = exports.mirrorTeamMemberCreated = void 0;
const firestore_1 = require("firebase-functions/v2/firestore");
const https_1 = require("firebase-functions/v2/https");
const firestore_2 = require("firebase-admin/firestore");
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
const upsertMirrorEntry = async (teamId, userId, role, status) => {
    const db = (0, database_1.getDatabase)();
    await db.ref(`team_auth/${teamId}/members/${userId}`).set({
        role: role || "member",
        isActive: isActiveTeamMemberStatus(status),
        mirroredAt: Date.now(),
    });
};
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
exports.ensureTeamAuthMirror = (0, https_1.onCall)({ enforceAppCheck: true, cors: true, region: "us-central1" }, async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError("unauthenticated", "Authentication required");
    }
    const uid = request.auth.uid;
    const requestedTeamId = typeof request.data?.teamId === "string" ? request.data.teamId.trim() : "";
    const fs = (0, firestore_2.getFirestore)();
    const memberQuerySnap = await fs
        .collection("teamMembers")
        .where("userId", "==", uid)
        .get();
    const memberDocs = [...memberQuerySnap.docs];
    if (memberDocs.length === 0) {
        const directDoc = await fs.collection("teamMembers").doc(uid).get();
        if (directDoc.exists) {
            memberDocs.push(directDoc);
        }
    }
    const mirroredTeams = [];
    for (const docSnap of memberDocs) {
        const data = docSnap.data();
        if (!data?.teamId || !data?.userId)
            continue;
        if (data.userId !== uid)
            continue;
        if (requestedTeamId && data.teamId !== requestedTeamId)
            continue;
        if (!isActiveTeamMemberStatus(data.status))
            continue;
        await upsertMirrorEntry(data.teamId, uid, data.role || "member", data.status);
        mirroredTeams.push(data.teamId);
    }
    if (mirroredTeams.length === 0 && requestedTeamId) {
        const ownerTeamSnap = await fs.collection("teams").doc(requestedTeamId).get();
        if (ownerTeamSnap.exists) {
            const ownerData = ownerTeamSnap.data();
            if (ownerData?.ownerId === uid) {
                await upsertMirrorEntry(requestedTeamId, uid, "admin", "active");
                mirroredTeams.push(requestedTeamId);
            }
        }
    }
    if (mirroredTeams.length === 0) {
        throw new https_1.HttpsError("permission-denied", "No active team membership found for team_auth mirror.");
    }
    v2_1.logger.info("Ensured team_auth mirror membership", {
        uid,
        requestedTeamId: requestedTeamId || null,
        mirroredTeams
    });
    return {
        ok: true,
        mirroredTeams
    };
});
//# sourceMappingURL=team-auth-mirror.js.map