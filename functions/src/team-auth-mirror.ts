import {
  onDocumentCreated,
  onDocumentUpdated,
  onDocumentDeleted,
  DocumentSnapshot,
} from "firebase-functions/v2/firestore";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getFirestore } from "firebase-admin/firestore";
import { getDatabase } from "firebase-admin/database";
import { logger } from "firebase-functions/v2";

type TeamMember = {
  teamId: string;
  userId: string;
  role?: string;
  status?: string; // "active" | ...
};

const isActiveTeamMemberStatus = (status?: string) => {
  if (!status) return true;
  return status !== "removed" && status !== "invited";
};

function toMirrorPayload(m: TeamMember) {
  return {
    role: m.role || "member",
    isActive: isActiveTeamMemberStatus(m.status),
    mirroredAt: Date.now(),
  };
}

const upsertMirrorEntry = async (teamId: string, userId: string, role: string, status?: string) => {
  const db = getDatabase();
  await db.ref(`team_auth/${teamId}/members/${userId}`).set({
    role: role || "member",
    isActive: isActiveTeamMemberStatus(status),
    mirroredAt: Date.now(),
  });
};

// CREATED: event.data is the created DocumentSnapshot
export const mirrorTeamMemberCreated = onDocumentCreated(
  "teamMembers/{memberId}",
  async (event) => {
    const snap = event.data as any as DocumentSnapshot; // ✅ snapshot
    const data = snap?.data() as TeamMember | undefined;
    if (!data?.teamId || !data?.userId) return;

    const db = getDatabase();
    await db.ref(`team_auth/${data.teamId}/members/${data.userId}`).set(toMirrorPayload(data));

    logger.info("Mirrored team member created", { teamId: data.teamId, userId: data.userId });
  }
);

// UPDATED: event.data has before/after
export const mirrorTeamMemberUpdated = onDocumentUpdated(
  "teamMembers/{memberId}",
  async (event) => {
    const before = event.data?.before.data() as TeamMember | undefined;
    const after = event.data?.after.data() as TeamMember | undefined;
    if (!after?.teamId || !after?.userId) return;

    const db = getDatabase();

    // If team/user changed, remove old mirror entry
    if (before?.teamId && before?.userId) {
      const moved = before.teamId !== after.teamId || before.userId !== after.userId;
      if (moved) {
        await db.ref(`team_auth/${before.teamId}/members/${before.userId}`).remove();
        logger.info("Removed from old team_auth", {
          oldTeamId: before.teamId,
          oldUserId: before.userId,
        });
      }
    }

    // Upsert new mirror entry
    await db.ref(`team_auth/${after.teamId}/members/${after.userId}`).set(toMirrorPayload(after));
    logger.info("Mirrored team member updated", { teamId: after.teamId, userId: after.userId });
  }
);

// DELETED: event.data is the deleted DocumentSnapshot
export const mirrorTeamMemberDeleted = onDocumentDeleted(
  "teamMembers/{memberId}",
  async (event) => {
    const snap = event.data as any as DocumentSnapshot; // ✅ snapshot
    const data = snap?.data() as TeamMember | undefined;
    if (!data?.teamId || !data?.userId) return;

    const db = getDatabase();
    await db.ref(`team_auth/${data.teamId}/members/${data.userId}`).remove();

    logger.info("Removed team member from mirror", { teamId: data.teamId, userId: data.userId });
  }
);

export const ensureTeamAuthMirror = onCall(
  { enforceAppCheck: true, cors: true, region: "us-central1" },
  async (request) => {
    if (!request.auth?.uid) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const uid = request.auth.uid;
    const requestedTeamId = typeof request.data?.teamId === "string" ? request.data.teamId.trim() : "";
    const fs = getFirestore();

    const memberQuerySnap = await fs
      .collection("teamMembers")
      .where("userId", "==", uid)
      .get();

    const memberDocs: FirebaseFirestore.QueryDocumentSnapshot[] = [...memberQuerySnap.docs];
    if (memberDocs.length === 0) {
      const directDoc = await fs.collection("teamMembers").doc(uid).get();
      if (directDoc.exists) {
        memberDocs.push(directDoc as FirebaseFirestore.QueryDocumentSnapshot);
      }
    }

    const mirroredTeams: string[] = [];

    for (const docSnap of memberDocs) {
      const data = docSnap.data() as TeamMember | undefined;
      if (!data?.teamId || !data?.userId) continue;
      if (data.userId !== uid) continue;
      if (requestedTeamId && data.teamId !== requestedTeamId) continue;
      if (!isActiveTeamMemberStatus(data.status)) continue;

      await upsertMirrorEntry(data.teamId, uid, data.role || "member", data.status);
      mirroredTeams.push(data.teamId);
    }

    if (mirroredTeams.length === 0 && requestedTeamId) {
      const ownerTeamSnap = await fs.collection("teams").doc(requestedTeamId).get();
      if (ownerTeamSnap.exists) {
        const ownerData = ownerTeamSnap.data() as { ownerId?: string } | undefined;
        if (ownerData?.ownerId === uid) {
          await upsertMirrorEntry(requestedTeamId, uid, "admin", "active");
          mirroredTeams.push(requestedTeamId);
        }
      }
    }

    if (mirroredTeams.length === 0) {
      throw new HttpsError("permission-denied", "No active team membership found for team_auth mirror.");
    }

    logger.info("Ensured team_auth mirror membership", {
      uid,
      requestedTeamId: requestedTeamId || null,
      mirroredTeams
    });

    return {
      ok: true,
      mirroredTeams
    };
  }
);
