import { onCall } from "firebase-functions/v2/https";
import fetch from "node-fetch";
import * as admin from "firebase-admin";
import { getFirestore } from "firebase-admin/firestore";

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = getFirestore();

const assertTeamMember = async (uid: string, teamId: string) => {
  const memberDoc = await db.collection("teamMembers").doc(uid).get();
  if (!memberDoc.exists) {
    throw new Error("Not a team member");
  }
  const data = memberDoc.data();
  if (!data?.teamId || data.teamId !== teamId) {
    throw new Error("Not a team member");
  }
  if (data?.status && data.status !== "active") {
    throw new Error("Not an active team member");
  }
};

const getSlackToken = async (teamId: string, connectionId?: string | null) => {
  let resolvedConnectionId = connectionId || null;

  if (!resolvedConnectionId) {
    const teamSnap = await db.collection("teams").doc(teamId).get();
    if (teamSnap.exists) {
      const teamData = teamSnap.data() || {};
      if (teamData.slack_connection_id) {
        resolvedConnectionId = String(teamData.slack_connection_id);
      }
    }
  }

  if (resolvedConnectionId) {
    const connSnap = await db.collection("connections").doc(resolvedConnectionId).get();
    if (connSnap.exists) {
      const conn = connSnap.data() || {};
      if (conn.provider === "slack" && conn.teamId === teamId && conn.access_token) {
        return String(conn.access_token);
      }
    }
  }

  const connQuery = await db
    .collection("connections")
    .where("provider", "==", "slack")
    .where("teamId", "==", teamId)
    .orderBy("createdAt", "desc")
    .limit(1)
    .get();
  if (!connQuery.empty) {
    const conn = connQuery.docs[0].data() || {};
    if (conn.access_token) {
      return String(conn.access_token);
    }
  }

  return null;
};

export const getSlackChannels = onCall(
  {
    enforceAppCheck: true,
    cors: true,
    region: "us-central1"
  },
  async (request) => {
    if (!request.auth) {
      throw new Error("Authentication required");
    }

    const { teamId, connectionId } = request.data as { teamId?: string; connectionId?: string };
    if (!teamId) {
      throw new Error("teamId is required");
    }

    await assertTeamMember(request.auth.uid, teamId);

    const accessToken = await getSlackToken(teamId, connectionId);
    if (!accessToken) {
      throw new Error("Slack connection not found");
    }

    try {
      const response = await fetch("https://slack.com/api/conversations.list", {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json"
        }
      });

      const data: any = await response.json();

      if (!data.ok) {
        throw new Error(data.error || "Failed to fetch channels");
      }

      const publicChannels = data.channels
        .filter((ch: any) => !ch.is_private && !ch.is_archived)
        .map((ch: any) => ({
          id: ch.id,
          name: ch.name
        }));

      return { channels: publicChannels };
    } catch (error: any) {
      console.error("Error fetching Slack channels:", error);
      throw new Error(error.message || "Failed to fetch channels");
    }
  }
);
