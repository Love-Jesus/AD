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

export const sendSlackMessage = onCall(
  {
    enforceAppCheck: true,
    cors: true,
    region: "us-central1"
  },
  async (request) => {
    console.log('==========================================');
    console.log('sendSlackMessage function called');

    try {
      if (!request.auth) {
        throw new Error("Authentication required");
      }

      const { teamId, connectionId, channel, text, blocks } = request.data as {
        teamId?: string;
        connectionId?: string;
        channel?: string;
        text?: string;
        blocks?: any[];
      };

      if (!teamId) {
        throw new Error("teamId is required");
      }

      await assertTeamMember(request.auth.uid, teamId);

      const accessToken = await getSlackToken(teamId, connectionId);

      console.log('Parsed parameters:', {
        hasToken: !!accessToken,
        channel: channel || 'MISSING',
        hasBlocks: !!blocks
      });

      if (!accessToken) {
        throw new Error('Slack access token not found');
      }

      if (!channel) {
        throw new Error('Channel is required');
      }

      console.log('Attempting to join channel:', channel);
      try {
        const joinResponse = await fetch("https://slack.com/api/conversations.join", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ channel })
        });

        const joinData: any = await joinResponse.json();
        console.log('Join channel response:', joinData);

        if (joinData.ok) {
          console.log('✅ Successfully joined channel');
        } else if (joinData.error === 'already_in_channel') {
          console.log('✅ Already in channel');
        } else {
          console.warn('⚠️ Could not join channel:', joinData.error);
        }
      } catch (joinError) {
        console.warn('⚠️ Error joining channel (continuing anyway):', joinError);
      }

      const payload = {
        channel,
        text: text || "Message from Adealo",
        blocks: blocks || undefined
      };

      console.log('Sending message to Slack...');

      const response = await fetch("https://slack.com/api/chat.postMessage", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });

      const data: any = await response.json();
      console.log('Slack API response:', JSON.stringify(data, null, 2));

      if (!data.ok) {
        console.error('❌ Slack API returned error:', data.error);
        throw new Error(`Slack API error: ${data.error}`);
      }

      console.log('✅ Message sent successfully!');
      console.log('==========================================');
      return { success: true, message: "Message sent successfully" };

    } catch (error: any) {
      console.error('❌ EXCEPTION IN sendSlackMessage:', error.message);
      console.error('==========================================');
      throw new Error(error.message || "Failed to send message");
    }
  }
);
