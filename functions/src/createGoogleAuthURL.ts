import { onCall, onRequest } from "firebase-functions/v2/https";
import fetch from "node-fetch";
import { defineSecret } from "firebase-functions/params";
import * as admin from "firebase-admin";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import crypto from "crypto";

const GOOGLE_CLIENT_ID = defineSecret("GOOGLE_CLIENT_ID");
const GOOGLE_CLIENT_SECRET = defineSecret("GOOGLE_CLIENT_SECRET");

// Use environment variable or fallback
const FRONTEND_URL = process.env.FRONTEND_URL || "https://adealo.com";
const FRONTEND_REDIRECT_URL = `${FRONTEND_URL}/oauth-success.html`;

const STATE_TTL_MS = 10 * 60 * 1000;
const CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.freebusy"
];

// Initialize Firebase Admin SDK (if not already initialized)
try {
  admin.initializeApp();
} catch (error) {
  // App already initialized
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

export const getGoogleAuthUrl = onCall(
  {
    enforceAppCheck: true,
    cors: true,
    secrets: [GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET],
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
      provider: "google",
      uid: request.auth.uid,
      teamId,
      scopes: CALENDAR_SCOPES,
      createdAtMs: Date.now()
    });

    const host = request.rawRequest?.headers?.host;
    const redirectUri = host
      ? `https://${host}/createGoogleAuthURL`
      : process.env.GOOGLE_REDIRECT_URI;
    if (!redirectUri) {
      throw new Error("Missing redirect URI");
    }

    const authURL = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authURL.searchParams.set("client_id", GOOGLE_CLIENT_ID.value());
    authURL.searchParams.set("redirect_uri", redirectUri);
    authURL.searchParams.set("response_type", "code");
    authURL.searchParams.set("scope", CALENDAR_SCOPES.join(" "));
    authURL.searchParams.set("access_type", "offline");
    authURL.searchParams.set("prompt", "consent");
    authURL.searchParams.set("include_granted_scopes", "true");
    authURL.searchParams.set("state", stateId);

    return { auth_url: authURL.toString() };
  }
);

export const createGoogleAuthURL = onRequest(
  { 
    cors: true, 
    secrets: [GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET],
    region: "us-central1"
  },
  async (req, res) => {
    // Dynamically construct redirect URI based on the function URL
    const REDIRECT_URI = `https://${req.headers.host}/createGoogleAuthURL`;
    
    try {
      // STEP 1: No code yet → return Google consent URL
      if (!req.query.code) {
        const authURL = new URL("https://accounts.google.com/o/oauth2/v2/auth");
        authURL.searchParams.set("client_id", GOOGLE_CLIENT_ID.value());
        authURL.searchParams.set("redirect_uri", REDIRECT_URI);
        authURL.searchParams.set("response_type", "code");
        authURL.searchParams.set("scope", CALENDAR_SCOPES.join(" "));
        authURL.searchParams.set("access_type", "offline");
        authURL.searchParams.set("prompt", "consent");
        authURL.searchParams.set("include_granted_scopes", "true");

        return res.json({ auth_url: authURL.toString() });
      }

      // STEP 2: Got a ?code= → exchange for tokens
      const code = req.query.code as string;
      const state = req.query.state as string | undefined;

      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: GOOGLE_CLIENT_ID.value(),
          client_secret: GOOGLE_CLIENT_SECRET.value(),
          redirect_uri: REDIRECT_URI,
          grant_type: "authorization_code",
        }),
      });

      const tokens: any = await tokenResponse.json();

      if (!tokens.refresh_token) {
        console.error("No refresh_token received:", tokens);
        return res.redirect(`${FRONTEND_REDIRECT_URL}?error=no_refresh_token`);
      }

      // Log the scopes for debugging
      console.log("✅ Tokens received. Scopes:", tokens.scope);

      if (state) {
        const stateRef = db.collection("oauthStates").doc(state);
        const stateSnap = await stateRef.get();
        if (!stateSnap.exists) {
          return res.redirect(`${FRONTEND_REDIRECT_URL}?error=invalid_state&type=google`);
        }
        const stateData = stateSnap.data() as { uid: string; teamId: string; scopes: string[]; createdAtMs?: number };
        if (stateData?.createdAtMs && Date.now() - stateData.createdAtMs > STATE_TTL_MS) {
          await stateRef.delete();
          return res.redirect(`${FRONTEND_REDIRECT_URL}?error=state_expired&type=google`);
        }

        const expiresAt = Date.now() + (tokens.expires_in || 3600) * 1000;
        const connectionRef = db.collection("connections").doc();
        await connectionRef.set({
          provider: "google",
          ownerType: "user",
          ownerUid: stateData.uid,
          teamId: stateData.teamId,
          scopes: (tokens.scope ? String(tokens.scope).split(" ") : stateData.scopes) || stateData.scopes,
          access_token: tokens.access_token,
          refresh_token: tokens.refresh_token,
          expires_at: expiresAt,
          status: "ok",
          lastOkAt: FieldValue.serverTimestamp(),
          lastTokenRefreshAt: FieldValue.serverTimestamp(),
          createdAt: FieldValue.serverTimestamp(),
          createdByUid: stateData.uid
        });

        await stateRef.delete();
        return res.redirect(`${FRONTEND_REDIRECT_URL}?type=google&connection_id=${connectionRef.id}`);
      }

      return res.redirect(`${FRONTEND_REDIRECT_URL}?error=missing_state&type=google`);
    } catch (error: any) {
      console.error("OAuth Error:", error);
      return res.redirect(`${FRONTEND_REDIRECT_URL}?error=${encodeURIComponent(error.message)}`);
    }
  }
);
