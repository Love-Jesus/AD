import { onCall, onRequest } from "firebase-functions/v2/https";
import fetch from "node-fetch";
import { defineSecret } from "firebase-functions/params";
import * as admin from "firebase-admin";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import crypto from "crypto";

const SLACK_CLIENT_ID = defineSecret("SLACK_CLIENT_ID");
const SLACK_CLIENT_SECRET = defineSecret("SLACK_CLIENT_SECRET");

const FRONTEND_URL = process.env.FRONTEND_URL || "https://adealo.com";
const FRONTEND_REDIRECT_URL = `${FRONTEND_URL}/oauth-success.html`;

const STATE_TTL_MS = 10 * 60 * 1000;
const SLACK_SCOPES = ["chat:write", "channels:read", "channels:join"];

if (admin.apps.length === 0) {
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

export const getSlackAuthUrl = onCall(
  {
    enforceAppCheck: true,
    cors: true,
    secrets: [SLACK_CLIENT_ID, SLACK_CLIENT_SECRET],
    region: "us-central1"
  },
  async (request) => {
    if (!request.auth) {
      throw new Error("Authentication required");
    }

    const { teamId } = request.data as { teamId?: string };
    if (!teamId) {
      throw new Error("teamId is required");
    }

    await assertTeamMember(request.auth.uid, teamId);

    const stateId = crypto.randomBytes(16).toString("hex");
    await db.collection("oauthStates").doc(stateId).set({
      provider: "slack",
      uid: request.auth.uid,
      teamId,
      scopes: SLACK_SCOPES,
      createdAtMs: Date.now()
    });

    const host = request.rawRequest?.headers?.host;
    const redirectUri = host ? `https://${host}/createSlackAuthURL` : process.env.SLACK_REDIRECT_URI;
    if (!redirectUri) {
      throw new Error("Missing redirect URI");
    }

    const authURL = new URL("https://slack.com/oauth/v2/authorize");
    authURL.searchParams.set("client_id", SLACK_CLIENT_ID.value());
    authURL.searchParams.set("redirect_uri", redirectUri);
    authURL.searchParams.set("scope", SLACK_SCOPES.join(","));
    authURL.searchParams.set("user_scope", "");
    authURL.searchParams.set("state", stateId);

    return { auth_url: authURL.toString() };
  }
);

export const createSlackAuthURL = onRequest(
  {
    cors: true,
    secrets: [SLACK_CLIENT_ID, SLACK_CLIENT_SECRET],
    region: "us-central1"
  },
  async (req, res) => {
    const REDIRECT_URI = `https://${req.headers.host}/createSlackAuthURL`;

    try {
      if (!req.query.code) {
        const state = req.query.state as string | undefined;
        if (!state) {
          return res.status(400).json({ error: "state is required" });
        }
        const authURL = new URL("https://slack.com/oauth/v2/authorize");
        authURL.searchParams.set("client_id", SLACK_CLIENT_ID.value());
        authURL.searchParams.set("redirect_uri", REDIRECT_URI);
        authURL.searchParams.set("scope", SLACK_SCOPES.join(","));
        authURL.searchParams.set("user_scope", "");
        authURL.searchParams.set("state", state);
        return res.json({ auth_url: authURL.toString() });
      }

      const code = req.query.code as string;
      const state = req.query.state as string | undefined;
      if (!state) {
        return res.redirect(`${FRONTEND_REDIRECT_URL}?error=missing_state&type=slack`);
      }

      const stateRef = db.collection("oauthStates").doc(state);
      const stateSnap = await stateRef.get();
      if (!stateSnap.exists) {
        return res.redirect(`${FRONTEND_REDIRECT_URL}?error=invalid_state&type=slack`);
      }
      const stateData = stateSnap.data() as {
        uid: string;
        teamId: string;
        scopes?: string[];
        createdAtMs?: number;
        provider?: string;
      };
      if (stateData?.provider !== "slack") {
        await stateRef.delete();
        return res.redirect(`${FRONTEND_REDIRECT_URL}?error=invalid_state&type=slack`);
      }
      if (stateData?.createdAtMs && Date.now() - stateData.createdAtMs > STATE_TTL_MS) {
        await stateRef.delete();
        return res.redirect(`${FRONTEND_REDIRECT_URL}?error=state_expired&type=slack`);
      }

      const tokenResponse = await fetch("https://slack.com/api/oauth.v2.access", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: SLACK_CLIENT_ID.value(),
          client_secret: SLACK_CLIENT_SECRET.value(),
          redirect_uri: REDIRECT_URI
        })
      });

      const data: any = await tokenResponse.json();

      if (!data.ok) {
        console.error("Slack OAuth error:", data.error);
        await stateRef.delete().catch(() => null);
        return res.redirect(`${FRONTEND_REDIRECT_URL}?error=${encodeURIComponent(data.error)}&type=slack`);
      }

      const payload = {
        access_token: data.access_token,
        team_id: data.team?.id || null,
        team_name: data.team?.name || null,
        bot_user_id: data.bot_user_id || null,
        channel_id: data.incoming_webhook?.channel_id || null,
        channel_name: data.incoming_webhook?.channel || null
      };

      const connectionRef = db.collection("connections").doc();
      await connectionRef.set({
        provider: "slack",
        ownerType: "team",
        ownerUid: stateData.uid,
        teamId: stateData.teamId,
        scopes: stateData.scopes || SLACK_SCOPES,
        access_token: payload.access_token,
        status: "ok",
        lastOkAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
        createdByUid: stateData.uid,
        metadata: {
          team_id: payload.team_id,
          team_name: payload.team_name,
          bot_user_id: payload.bot_user_id
        }
      });

      await db.collection("teams").doc(stateData.teamId).set(
        {
          slack_team_id: payload.team_id,
          slack_team_name: payload.team_name,
          slack_bot_user_id: payload.bot_user_id,
          slack_channel_id: payload.channel_id,
          slack_channel_name: payload.channel_name,
          slack_connected: true,
          slack_connected_at: new Date().toISOString(),
          slack_connection_id: connectionRef.id
        },
        { merge: true }
      );

      await stateRef.delete().catch(() => null);
      return res.redirect(`${FRONTEND_REDIRECT_URL}?type=slack&connection_id=${connectionRef.id}`);
    } catch (error: any) {
      console.error("Slack OAuth Error:", error);
      return res.redirect(`${FRONTEND_REDIRECT_URL}?error=${encodeURIComponent(error.message)}&type=slack`);
    }
  }
);
