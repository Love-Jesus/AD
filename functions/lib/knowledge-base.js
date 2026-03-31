"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.runKnowledgeHealthCheck = void 0;
const https_1 = require("firebase-functions/v2/https");
const https_2 = require("firebase-functions/v1/https");
const params_1 = require("firebase-functions/params");
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const crypto = __importStar(require("crypto"));
if (!(0, app_1.getApps)().length) {
    (0, app_1.initializeApp)();
}
const db = (0, firestore_1.getFirestore)();
const API_SECRET = (0, params_1.defineSecret)("API_SECRET");
const AGENT_BASE_URL = (0, params_1.defineSecret)("AGENT_BASE_URL");
const REQUEST_TIMEOUT_MS = 60000;
const MAX_HEALTH_QUESTIONS = 25;
const DEFAULT_HEALTH_TOP_K = 5;
const MIN_HEALTH_TOP_K = 1;
const MAX_HEALTH_TOP_K = 10;
const getAgentBaseUrl = () => AGENT_BASE_URL.value() ||
    process.env.AGENT_BASE_URL ||
    "https://adealo-ai-agent-496668539325.us-central1.run.app";
function signRequest(path, body, secret) {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const message = `${timestamp}.POST.${path}.${body}`;
    const signature = crypto.createHmac("sha256", secret).update(message).digest("hex");
    return {
        "x-timestamp": timestamp,
        "x-hmac-signature": signature
    };
}
const assertTeamMember = async (uid, teamId) => {
    const memberDoc = await db.collection("teamMembers").doc(uid).get();
    if (!memberDoc.exists) {
        throw new https_2.HttpsError("permission-denied", "Not a team member");
    }
    const data = memberDoc.data();
    if (!data?.teamId || data.teamId !== teamId) {
        throw new https_2.HttpsError("permission-denied", "Not a team member");
    }
    if (data?.status && data.status !== "active") {
        throw new https_2.HttpsError("permission-denied", "Team membership inactive");
    }
};
async function postToAgent(path, payload) {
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
    }
    finally {
        clearTimeout(timeout);
    }
}
exports.runKnowledgeHealthCheck = (0, https_1.onCall)({ enforceAppCheck: true, secrets: [API_SECRET, AGENT_BASE_URL] }, async (request) => {
    if (!request.auth) {
        throw new https_2.HttpsError("unauthenticated", "Authentication required");
    }
    const teamId = request.data?.teamId;
    if (!teamId) {
        throw new https_2.HttpsError("invalid-argument", "teamId is required");
    }
    await assertTeamMember(request.auth.uid, teamId);
    const teamDoc = await db.collection("teams").doc(teamId).get();
    if (!teamDoc.exists) {
        throw new https_2.HttpsError("not-found", "Team not found");
    }
    const questionsRaw = teamDoc.data()?.knowledge_health_questions || [];
    const questions = Array.isArray(questionsRaw)
        ? questionsRaw
            .map((question) => String(question || "").trim())
            .filter(Boolean)
            .slice(0, MAX_HEALTH_QUESTIONS)
        : [];
    if (!Array.isArray(questions) || questions.length === 0) {
        throw new https_2.HttpsError("failed-precondition", "No knowledge health questions configured");
    }
    const requestedTopK = Number(request.data?.top_k ?? request.data?.topK ?? DEFAULT_HEALTH_TOP_K);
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
});
//# sourceMappingURL=knowledge-base.js.map