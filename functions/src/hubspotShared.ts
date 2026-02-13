import * as admin from "firebase-admin";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import fetch from "node-fetch";
import { defineSecret } from "firebase-functions/params";

if (!admin.apps.length) {
  admin.initializeApp();
}

export const HUBSPOT_CLIENT_ID = defineSecret("HUBSPOT_CLIENT_ID");
export const HUBSPOT_CLIENT_SECRET = defineSecret("HUBSPOT_CLIENT_SECRET");

const db = getFirestore();

export const HUBSPOT_DEFAULT_PROPERTIES = {
  contacts: [
    "email",
    "firstname",
    "lastname",
    "phone",
    "company",
    "jobtitle",
    "hs_lead_status",
    "lifecyclestage",
    "createdate",
    "lastmodifieddate"
  ],
  companies: [
    "name",
    "domain",
    "industry",
    "website",
    "phone",
    "address",
    "city",
    "state",
    "zip",
    "country",
    "annualrevenue",
    "numberofemployees"
  ],
  deals: [
    "dealname",
    "amount",
    "dealstage",
    "pipeline",
    "closedate",
    "createdate",
    "hs_lastmodifieddate",
    "hs_probability",
    "dealtype"
  ],
  tasks: [
    "hs_task_subject",
    "hs_task_status",
    "hs_task_priority",
    "hs_task_body",
    "hs_timestamp",
    "hs_task_type"
  ]
};

export async function assertTeamMember(uid: string, teamId: string): Promise<void> {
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
}

export async function getHubspotConnection(teamId: string): Promise<{
  ref: FirebaseFirestore.DocumentReference;
  data: Record<string, any>;
}> {
  const teamSnap = await db.collection("teams").doc(teamId).get();
  const teamData = teamSnap.data() || {};
  const connectionId = teamData.hubspot_connection_id as string | undefined;

  if (connectionId) {
    const connRef = db.collection("connections").doc(connectionId);
    const connSnap = await connRef.get();
    if (connSnap.exists) {
      return { ref: connRef, data: connSnap.data() || {} };
    }
  }

  const connQuery = await db
    .collection("connections")
    .where("provider", "==", "hubspot")
    .where("teamId", "==", teamId)
    .orderBy("createdAt", "desc")
    .limit(1)
    .get();

  if (!connQuery.empty) {
    const doc = connQuery.docs[0];
    return { ref: doc.ref, data: doc.data() || {} };
  }

  throw new Error("HubSpot connection not found");
}

export async function getHubspotAccessToken(teamId: string): Promise<string> {
  const { ref, data } = await getHubspotConnection(teamId);
  const now = Date.now();
  const fiveMinutes = 5 * 60 * 1000;

  if (data.access_token && data.expires_at && now < data.expires_at - fiveMinutes) {
    return String(data.access_token);
  }

  if (!data.refresh_token) {
    throw new Error("No HubSpot refresh token found");
  }

  const response = await fetch("https://api.hubapi.com/oauth/v1/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: HUBSPOT_CLIENT_ID.value(),
      client_secret: HUBSPOT_CLIENT_SECRET.value(),
      refresh_token: data.refresh_token
    })
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Token refresh failed: ${error}`);
  }

  const tokens = (await response.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };

  const expiresAt = now + (tokens.expires_in * 1000);
  await ref.set(
    {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token || data.refresh_token,
      expires_at: expiresAt,
      status: "ok",
      lastOkAt: FieldValue.serverTimestamp(),
      lastTokenRefreshAt: FieldValue.serverTimestamp()
    },
    { merge: true }
  );

  return tokens.access_token;
}
