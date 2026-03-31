import { onCall } from "firebase-functions/v2/https";
import { HttpsError } from "firebase-functions/v1/https";
import { setGlobalOptions } from "firebase-functions/v2";
import { defineSecret } from "firebase-functions/params";
import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import * as crypto from "crypto";

if (!getApps().length) {
  initializeApp();
}
const db = getFirestore();

const API_SECRET = defineSecret("API_SECRET");
const AGENT_BASE_URL = defineSecret("AGENT_BASE_URL");

const REQUEST_TIMEOUT_MS = 60000;
const MAX_HEALTH_QUESTIONS = 25;
const DEFAULT_HEALTH_TOP_K = 5;
const MIN_HEALTH_TOP_K = 1;
const MAX_HEALTH_TOP_K = 10;

const getAgentBaseUrl = () =>
  AGENT_BASE_URL.value() ||
  process.env.AGENT_BASE_URL ||
  "https://adealo-ai-agent-496668539325.us-central1.run.app";

function signRequest(path: string, body: string, secret: string) {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const message = `${timestamp}.POST.${path}.${body}`;
  const signature = crypto.createHmac("sha256", secret).update(message).digest("hex");
  return {
    "x-timestamp": timestamp,
    "x-hmac-signature": signature
  };
}

const assertTeamMember = async (uid: string, teamId: string) => {
  const memberDoc = await db.collection("teamMembers").doc(uid).get();
  if (!memberDoc.exists) {
    throw new HttpsError("permission-denied", "Not a team member");
  }
  const data = memberDoc.data();
  if (!data?.teamId || data.teamId !== teamId) {
    throw new HttpsError("permission-denied", "Not a team member");
  }
  if (data?.status && data.status !== "active") {
    throw new HttpsError("permission-denied", "Team membership inactive");
  }
};

async function postToAgent(path: string, payload: Record<string, unknown>) {
  const baseUrl = getAgentBaseUrl().replace(/\/$/, "");
  const url = `${baseUrl}${path}`;
  const body = JSON.stringify(payload);
  const secret = API_SECRET.value() || "";
  if (!secret) {
    throw new Error("API_SECRET is not configured");
  }

  const headers = {
    "content-type": "application/json",
    ...signRequest(path, body, secret)
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body,
      signal: controller.signal
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Agent error ${response.status}: ${errorText}`);
    }

    return response.json();
  } finally {
    clearTimeout(timeout);
  }
}

export const runKnowledgeHealthCheck = onCall(
  { enforceAppCheck: true, secrets: [API_SECRET, AGENT_BASE_URL] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const teamId = request.data?.teamId;
    if (!teamId) {
      throw new HttpsError("invalid-argument", "teamId is required");
    }

    await assertTeamMember(request.auth.uid, teamId);

    const teamDoc = await db.collection("teams").doc(teamId).get();
    if (!teamDoc.exists) {
      throw new HttpsError("not-found", "Team not found");
    }

    const questionsRaw = teamDoc.data()?.knowledge_health_questions || [];
    const questions = Array.isArray(questionsRaw)
      ? questionsRaw
          .map((question) => String(question || "").trim())
          .filter(Boolean)
          .slice(0, MAX_HEALTH_QUESTIONS)
      : [];
    if (!Array.isArray(questions) || questions.length === 0) {
      throw new HttpsError("failed-precondition", "No knowledge health questions configured");
    }

    const requestedTopK = Number(
      request.data?.top_k ?? request.data?.topK ?? DEFAULT_HEALTH_TOP_K
    );
    const topK = Number.isFinite(requestedTopK)
      ? Math.min(Math.max(Math.floor(requestedTopK), MIN_HEALTH_TOP_K), MAX_HEALTH_TOP_K)
      : DEFAULT_HEALTH_TOP_K;

    const result = await postToAgent("/kb/health", {
      team_id: teamId,
      questions,
      top_k: topK
    });

    await db.collection("teams").doc(teamId).update({
      knowledge_health_score: result.score ?? 0,
      knowledge_health_total: result.total ?? questions.length,
      knowledge_health_hit_count: result.hit_count ?? 0,
      knowledge_health_gaps: result.gaps ?? [],
      knowledge_health_last_run: new Date().toISOString()
    });

    return result;
  }
);
