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
exports.healthCheck = exports.onNewMessage = exports.onWidgetSessionCreated = exports.realtimeWebrtcProxyHttp = exports.getRealtimeControlAuthHttp = exports.getRealtimeClientSecretHttp = void 0;
exports.makeHttpRequest = makeHttpRequest;
exports.getRealtimeClientSecret = getRealtimeClientSecret;
exports.getRealtimeControlAuth = getRealtimeControlAuth;
const database_1 = require("firebase-functions/v2/database");
const https_1 = require("firebase-functions/v2/https");
const v2_1 = require("firebase-functions/v2");
const params_1 = require("firebase-functions/params");
const app_1 = require("firebase-admin/app");
const database_2 = require("firebase-admin/database");
const firestore_1 = require("firebase-admin/firestore");
const crypto = __importStar(require("crypto"));
const usage_1 = require("./services/usage");
const ops_events_1 = require("./ops-events");
const appCheck_1 = require("./services/widget/appCheck");
if (!(0, app_1.getApps)().length) {
    (0, app_1.initializeApp)();
}
let databaseInstance = null;
const getRtdb = () => {
    if (!databaseInstance) {
        databaseInstance = (0, database_2.getDatabase)();
    }
    return databaseInstance;
};
const firestore = (0, firestore_1.getFirestore)();
// ✅ Secret
const API_SECRET = (0, params_1.defineSecret)("API_SECRET");
// Env
const FASTAPI_URL = process.env.FASTAPI_URL ||
    "https://adealo-ai-agent-496668539325.us-central1.run.app/process-message";
const FASTAPI_REALTIME_BASE = process.env.FASTAPI_REALTIME_URL ||
    FASTAPI_URL.replace(/\/process-message(?:\/.*)?$/, "");
const REALTIME_CLIENT_SECRET_PATH = "/realtime/client-secret";
const REALTIME_CONTROL_PATH = "/realtime/control";
const REQUEST_TIMEOUT = parseInt(process.env.REQUEST_TIMEOUT || "60000", 10);
const WIDGET_SESSION_TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7;
const REALTIME_RATE_LIMIT_WINDOW_MS = 60 * 1000;
// 60 req/min normal + 20 burst
const REALTIME_RATE_LIMIT_MAX = 80;
function base64UrlEncode(value) {
    return Buffer.from(value, "utf8")
        .toString("base64")
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");
}
function base64UrlDecode(value) {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/");
    const padLength = (4 - (padded.length % 4)) % 4;
    return Buffer.from(padded + "=".repeat(padLength), "base64").toString("utf8");
}
function timingSafeEqualHex(a, b) {
    if (!a || !b)
        return false;
    const aBuf = Buffer.from(a, "hex");
    const bBuf = Buffer.from(b, "hex");
    if (aBuf.length !== bBuf.length)
        return false;
    return crypto.timingSafeEqual(aBuf, bBuf);
}
function stripPort(ip) {
    if (!ip)
        return "";
    // IPv6 in brackets: [::1]:1234
    if (ip.startsWith("[") && ip.includes("]")) {
        const end = ip.indexOf("]");
        return ip.slice(1, end);
    }
    // IPv4 with port: 1.2.3.4:1234
    const parts = ip.split(":");
    if (parts.length === 2 && /^\d+$/.test(parts[1])) {
        return parts[0];
    }
    return ip;
}
function isPrivateIpv4(ip) {
    const parts = ip.split(".");
    if (parts.length !== 4)
        return false;
    const [a, b] = parts.map((p) => parseInt(p, 10));
    if ([a, b].some((n) => Number.isNaN(n)))
        return false;
    if (a === 10)
        return true;
    if (a === 127)
        return true;
    if (a === 192 && b === 168)
        return true;
    if (a === 172 && b >= 16 && b <= 31)
        return true;
    if (a === 100 && b >= 64 && b <= 127)
        return true;
    return false;
}
function isPrivateIpv6(ip) {
    const normalized = ip.toLowerCase();
    if (normalized === "::1")
        return true;
    // fc00::/7
    if (normalized.startsWith("fc") || normalized.startsWith("fd"))
        return true;
    return false;
}
function normalizeIp(value) {
    if (!value)
        return "";
    const trimmed = String(value).trim();
    if (!trimmed)
        return "";
    const stripped = stripPort(trimmed);
    const ipv4 = stripped.startsWith("::ffff:") ? stripped.slice(7) : stripped;
    return ipv4;
}
function isPrivateIp(value) {
    if (!value)
        return false;
    const ip = normalizeIp(value);
    if (!ip)
        return false;
    if (ip.includes("."))
        return isPrivateIpv4(ip);
    if (ip.includes(":"))
        return isPrivateIpv6(ip);
    return false;
}
function buildFallbackIp(req) {
    const userAgent = (req.headers?.["user-agent"] || "").toString();
    const seed = userAgent || "unknown";
    const hash = crypto.createHash("sha256").update(seed).digest("hex").slice(0, 16);
    return `unknown:${hash}`;
}
function getRequestIp(req) {
    const realIp = normalizeIp(req.headers?.["x-real-ip"]);
    if (realIp && !isPrivateIp(realIp))
        return realIp;
    const forwarded = (req.headers?.["x-forwarded-for"] || "").toString();
    if (forwarded) {
        const first = forwarded
            .split(",")
            .map((part) => normalizeIp(part))
            .find((ip) => ip && !isPrivateIp(ip));
        if (first)
            return first;
    }
    const reqIp = normalizeIp(req.ip);
    if (reqIp)
        return reqIp;
    const remote = normalizeIp(req.socket?.remoteAddress);
    if (remote)
        return remote;
    return buildFallbackIp(req);
}
function buildWidgetSessionToken(widgetId, sessionId, expiresAtMs) {
    const apiSecret = getApiSecretValue();
    if (!apiSecret) {
        throw new Error("API_SECRET is not configured");
    }
    const payload = base64UrlEncode(JSON.stringify({
        w: widgetId,
        s: sessionId,
        e: Math.floor(expiresAtMs / 1000)
    }));
    const signature = crypto.createHmac("sha256", apiSecret).update(payload, "utf8").digest("hex");
    return `${payload}.${signature}`;
}
function verifyWidgetSessionToken(token, widgetId, sessionId) {
    const apiSecret = getApiSecretValue();
    if (!apiSecret) {
        return { valid: false, reason: "API_SECRET missing" };
    }
    const parts = token.split(".");
    if (parts.length !== 2) {
        return { valid: false, reason: "Invalid token format" };
    }
    const [payload, signature] = parts;
    const expected = crypto.createHmac("sha256", apiSecret).update(payload, "utf8").digest("hex");
    if (!timingSafeEqualHex(signature, expected)) {
        return { valid: false, reason: "Invalid token signature" };
    }
    try {
        const decoded = JSON.parse(base64UrlDecode(payload));
        if (!decoded?.w || !decoded?.s || !decoded?.e) {
            return { valid: false, reason: "Invalid token payload" };
        }
        if (decoded.w !== widgetId || decoded.s !== sessionId) {
            return { valid: false, reason: "Token mismatch" };
        }
        if (Math.floor(Date.now() / 1000) > decoded.e) {
            return { valid: false, reason: "Token expired" };
        }
        return { valid: true, exp: decoded.e };
    }
    catch (error) {
        return { valid: false, reason: "Invalid token payload" };
    }
}
function getWidgetTokenFromRequest(req) {
    const header = req.headers?.["x-widget-token"] || req.headers?.["X-Widget-Token"];
    if (typeof header === "string" && header.trim()) {
        return header.trim();
    }
    return null;
}
async function enforceRateLimit(params) {
    const { widgetId, ip, action } = params;
    const now = Date.now();
    const windowStart = Math.floor(now / REALTIME_RATE_LIMIT_WINDOW_MS) * REALTIME_RATE_LIMIT_WINDOW_MS;
    const docId = `${action}:${widgetId}:${ip}`;
    const ref = firestore.collection("rateLimits").doc(docId);
    try {
        await firestore.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            if (!snap.exists) {
                tx.set(ref, {
                    action,
                    widgetId,
                    ip,
                    windowStart,
                    count: 1,
                    updatedAt: firestore_1.FieldValue.serverTimestamp(),
                    expiresAt: new Date(windowStart + REALTIME_RATE_LIMIT_WINDOW_MS * 2)
                });
                return;
            }
            const data = snap.data() || {};
            if (data.windowStart !== windowStart) {
                tx.set(ref, {
                    action,
                    widgetId,
                    ip,
                    windowStart,
                    count: 1,
                    updatedAt: firestore_1.FieldValue.serverTimestamp(),
                    expiresAt: new Date(windowStart + REALTIME_RATE_LIMIT_WINDOW_MS * 2)
                });
                return;
            }
            const nextCount = (data.count || 0) + 1;
            if (nextCount > REALTIME_RATE_LIMIT_MAX) {
                throw new Error("rate_limit_exceeded");
            }
            tx.update(ref, {
                count: nextCount,
                updatedAt: firestore_1.FieldValue.serverTimestamp()
            });
        });
        return true;
    }
    catch (error) {
        if (error?.message === "rate_limit_exceeded") {
            return false;
        }
        v2_1.logger.warn("Rate limit error", { widgetId, ip, action, error: error?.message || error });
        return false;
    }
}
async function ensureSessionOwnershipRecord(widgetId, sessionId, sessionData) {
    if (!widgetId || !sessionId)
        return;
    const visitorUid = sessionData?.visitorUid;
    if (!visitorUid)
        return;
    const teamId = sessionData?.teamId || null;
    const docId = `${widgetId}_${sessionId}`;
    await firestore
        .collection("widgetSessionOwners")
        .doc(docId)
        .set({
        widgetId,
        sessionId,
        visitorUid,
        teamId,
        updatedAt: firestore_1.FieldValue.serverTimestamp()
    }, { merge: true })
        .catch((error) => {
        v2_1.logger.warn("Failed to update widgetSessionOwners", {
            widgetId,
            sessionId,
            error: error?.message || error
        });
    });
}
async function validateWidgetSessionRequest(req, widgetId, sessionId) {
    const token = getWidgetTokenFromRequest(req);
    if (!token) {
        return { ok: false, status: 401, error: "Widget token required" };
    }
    const tokenCheck = verifyWidgetSessionToken(token, widgetId, sessionId);
    if (!tokenCheck.valid) {
        return { ok: false, status: 401, error: tokenCheck.reason || "Invalid widget token" };
    }
    const sessionSnap = await getRtdb().ref(`/widget_sessions/${widgetId}/${sessionId}`).get();
    if (!sessionSnap.exists()) {
        return { ok: false, status: 404, error: "Session not found" };
    }
    const sessionData = sessionSnap.val() || {};
    if (!sessionData.sessionToken) {
        return { ok: false, status: 401, error: "Session token not ready" };
    }
    if (sessionData.sessionToken !== token) {
        return { ok: false, status: 401, error: "Invalid session token" };
    }
    if (sessionData.sessionTokenExpiresAt && Date.now() > sessionData.sessionTokenExpiresAt) {
        return { ok: false, status: 401, error: "Session token expired" };
    }
    const widgetDoc = await firestore.collection("widgets").doc(widgetId).get();
    if (!widgetDoc.exists) {
        return { ok: false, status: 404, error: "Widget not found" };
    }
    const widgetData = widgetDoc.data() || {};
    const widgetTeamId = widgetData.teamId || widgetData.base?.teamId || null;
    if (!widgetTeamId) {
        return { ok: false, status: 400, error: "Widget missing teamId" };
    }
    if (sessionData.teamId && sessionData.teamId !== widgetTeamId) {
        return { ok: false, status: 403, error: "Session/team mismatch" };
    }
    if (!sessionData.teamId) {
        await getRtdb().ref(`/widget_sessions/${widgetId}/${sessionId}`).update({ teamId: widgetTeamId }).catch(() => null);
    }
    await ensureSessionOwnershipRecord(widgetId, sessionId, sessionData);
    return { ok: true, status: 200, teamId: widgetTeamId, sessionData };
}
function sanitizeSources(sources) {
    if (!Array.isArray(sources))
        return [];
    const seen = new Set();
    const cleaned = [];
    for (const s of sources) {
        const title = (s?.title || "").trim();
        const url = (s?.url || "").trim();
        if (!title || !url)
            continue;
        if (seen.has(url))
            continue;
        seen.add(url);
        cleaned.push({ title, url, type: s?.type });
        if (cleaned.length >= 3)
            break;
    }
    return cleaned;
}
async function isAiBudgetExceeded(teamId, teamData) {
    if (!teamId)
        return false;
    const limits = teamData?.aiUsageLimits || {};
    if (limits.enabled !== true)
        return false;
    const dailyRequestLimit = Number(limits.dailyRequestLimit || 0);
    const dailyTokenLimit = Number(limits.dailyTokenLimit || 0);
    if (dailyRequestLimit <= 0 && dailyTokenLimit <= 0)
        return false;
    const now = new Date();
    const dateKey = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}${String(now.getUTCDate()).padStart(2, "0")}`;
    const usageSnap = await firestore.collection("teamUsageDaily").doc(`${teamId}_${dateKey}`).get();
    if (!usageSnap.exists)
        return false;
    const usage = usageSnap.data() || {};
    const aiRequests = Number(usage.aiRequests || 0);
    const aiTokens = Number(usage.aiTokens || 0);
    if (dailyRequestLimit > 0 && aiRequests >= dailyRequestLimit)
        return true;
    if (dailyTokenLimit > 0 && aiTokens >= dailyTokenLimit)
        return true;
    return false;
}
async function applyAiBudgetDegrade(widgetId, sessionId, messageId, action = "handoff") {
    const sessionRef = getRtdb().ref(`/widget_sessions/${widgetId}/${sessionId}`);
    if (action === "handoff") {
        await sessionRef.update({
            status: "agent_requested",
            agentRequestedAt: { ".sv": "timestamp" },
            escalatedFromAI: true,
            escalationReason: "AI usage limit reached"
        });
    }
    await sessionRef.child("messages").push({
        timestamp: { ".sv": "timestamp" },
        isUser: false,
        sender: "ai_agent",
        text: action === "handoff"
            ? "AI is temporarily unavailable due to usage limits. Connecting you with a human agent now."
            : "AI is temporarily unavailable due to usage limits. Please try again later."
    });
    await getRtdb()
        .ref(`/widget_sessions/${widgetId}/${sessionId}/messages/${messageId}`)
        .update({
        aiProcessed: true,
        processedBy: "ai",
        processedAt: { ".sv": "timestamp" }
    });
}
async function addMessageToSession(widgetId, sessionId, messageData) {
    const sessionRef = getRtdb().ref(`/widget_sessions/${widgetId}/${sessionId}`);
    await sessionRef.child("messages").push({
        timestamp: { ".sv": "timestamp" },
        ...messageData,
    });
}
async function getWidgetContext(widgetId) {
    const widgetDoc = await firestore.collection("widgets").doc(widgetId).get();
    if (!widgetDoc.exists) {
        return { teamId: null, firstResponder: "human", aiState: "off", routingAllowsAI: false, agentId: null };
    }
    const widgetData = widgetDoc.data() || {};
    const teamId = widgetData.teamId || widgetData.base?.teamId || null;
    const routing = widgetData?.routing || {};
    const firstResponder = routing.firstResponder || "human";
    const aiState = routing.aiState || "off";
    const routingAllowsAI = (firstResponder === "ai" || firstResponder === "hybrid") && aiState !== "off";
    const agentId = routing.agentId || widgetData.agentId || widgetData.base?.agentId || null;
    return { teamId, firstResponder, aiState, routingAllowsAI, agentId };
}
async function maybeRecordFirstConversation(teamRef, teamData, sessionMode) {
    if (teamData.firstConversationAt)
        return;
    if (sessionMode === "preview")
        return;
    await teamRef.update({
        firstConversationAt: firestore_1.FieldValue.serverTimestamp()
    });
}
async function makeSignedPost(url, payload, apiSecret) {
    const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error("REQUEST_TIMEOUT")), REQUEST_TIMEOUT));
    const headers = {
        "Content-Type": "application/json",
        "User-Agent": "Firebase-Function/2.0",
        Accept: "application/json",
    };
    if (apiSecret) {
        const timestamp = Math.floor(Date.now() / 1000);
        const path = new URL(url).pathname;
        const rawBody = JSON.stringify(payload);
        const messageToSign = `${timestamp}.POST.${path}.${rawBody}`;
        const signature = crypto.createHmac("sha256", apiSecret).update(messageToSign, "utf8").digest("hex");
        headers["x-timestamp"] = String(timestamp);
        headers["x-hmac-signature"] = signature;
    }
    const fetchPromise = fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
    });
    const response = await Promise.race([fetchPromise, timeoutPromise]);
    if (!response.ok) {
        const errorText = await response.text().catch(() => "Unknown error");
        throw new Error(`FastAPI returned ${response.status}: ${response.statusText}. Body: ${errorText}`);
    }
    return (await response.json());
}
async function makeHttpRequest(url, payload, apiSecret) {
    return makeSignedPost(url, payload, apiSecret);
}
async function getRealtimeClientSecret(params) {
    return getRealtimeClientSecretPayload(params);
}
function getRealtimeControlAuth(widgetId, sessionId) {
    return buildRealtimeAuthPayload(widgetId, sessionId);
}
function getApiSecretValue() {
    return (API_SECRET.value() || "").trim();
}
function buildRealtimeAuthPayload(widgetId, sessionId) {
    const apiSecret = getApiSecretValue();
    if (!apiSecret) {
        throw new Error("API_SECRET is not configured");
    }
    const timestamp = Math.floor(Date.now() / 1000);
    const messageToSign = `${timestamp}.WS.${REALTIME_CONTROL_PATH}.${widgetId}.${sessionId}`;
    const signature = crypto.createHmac("sha256", apiSecret).update(messageToSign, "utf8").digest("hex");
    return {
        type: "auth",
        widget_id: widgetId,
        session_id: sessionId,
        "x-timestamp": String(timestamp),
        "x-hmac-signature": signature,
    };
}
async function getRealtimeClientSecretPayload(params) {
    const apiSecret = getApiSecretValue();
    if (!apiSecret) {
        throw new Error("API_SECRET is not configured");
    }
    const url = `${FASTAPI_REALTIME_BASE}${REALTIME_CLIENT_SECRET_PATH}`;
    return makeSignedPost(url, params, apiSecret);
}
exports.getRealtimeClientSecretHttp = (0, https_1.onRequest)({ cors: true }, async (req, res) => {
    if (req.method === "OPTIONS") {
        res.status(204).send("");
        return;
    }
    if (req.method !== "POST") {
        res.status(405).json({ error: "Method not allowed" });
        return;
    }
    let body = {};
    try {
        body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    }
    catch (error) {
        res.status(400).json({ error: "Invalid JSON body" });
        return;
    }
    const widgetId = body.widgetId || body.widget_id;
    const sessionId = body.sessionId || body.session_id;
    if (!widgetId || !sessionId) {
        res.status(400).json({ error: "widgetId and sessionId are required" });
        return;
    }
    const validation = await validateWidgetSessionRequest(req, widgetId, sessionId);
    if (!validation.ok) {
        res.status(validation.status).json({ error: validation.error || "Unauthorized" });
        return;
    }
    if (!(await (0, appCheck_1.verifyWidgetHttpAppCheck)({
        req,
        res,
        isEmulator: Boolean(process.env.FUNCTIONS_EMULATOR),
        teamId: validation.teamId || null,
        widgetId,
        endpoint: "getRealtimeClientSecretHttp",
    }))) {
        return;
    }
    const rateOk = await enforceRateLimit({
        widgetId,
        ip: getRequestIp(req),
        action: "realtime_client_secret"
    });
    if (!rateOk) {
        res.status(429).json({ error: "Rate limit exceeded" });
        return;
    }
    const voiceConfig = body.voiceConfig || {};
    const payload = {
        widget_id: widgetId,
        session_id: sessionId,
        voice: voiceConfig.voice || body.voice,
        model: voiceConfig.model || body.model,
        prompt_id: voiceConfig.prompt_id || voiceConfig.promptId || body.prompt_id || body.promptId,
        prompt_version: voiceConfig.prompt_version || voiceConfig.promptVersion || body.prompt_version || body.promptVersion,
        prompt_vars: voiceConfig.prompt_vars || voiceConfig.promptVars || body.prompt_vars || body.promptVars,
    };
    try {
        const data = await getRealtimeClientSecretPayload(payload);
        v2_1.logger.info("getRealtimeClientSecretHttp response", {
            hasValue: Boolean(data?.value),
            valueLength: data?.value?.length || 0,
            rawKeys: data?.raw ? Object.keys(data.raw) : []
        });
        res.status(200).json({ ...data, realtime_base_url: FASTAPI_REALTIME_BASE });
    }
    catch (error) {
        v2_1.logger.error("getRealtimeClientSecretHttp error", { message: error?.message || error });
        res.status(500).json({ error: "Failed to create realtime client secret" });
    }
});
exports.getRealtimeControlAuthHttp = (0, https_1.onRequest)({ cors: true }, async (req, res) => {
    if (req.method === "OPTIONS") {
        res.status(204).send("");
        return;
    }
    if (req.method !== "POST") {
        res.status(405).json({ error: "Method not allowed" });
        return;
    }
    let body = {};
    try {
        body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    }
    catch (error) {
        res.status(400).json({ error: "Invalid JSON body" });
        return;
    }
    const widgetId = body.widgetId || body.widget_id;
    const sessionId = body.sessionId || body.session_id;
    if (!widgetId || !sessionId) {
        res.status(400).json({ error: "widgetId and sessionId are required" });
        return;
    }
    const validation = await validateWidgetSessionRequest(req, widgetId, sessionId);
    if (!validation.ok) {
        res.status(validation.status).json({ error: validation.error || "Unauthorized" });
        return;
    }
    if (!(await (0, appCheck_1.verifyWidgetHttpAppCheck)({
        req,
        res,
        isEmulator: Boolean(process.env.FUNCTIONS_EMULATOR),
        teamId: validation.teamId || null,
        widgetId,
        endpoint: "getRealtimeControlAuthHttp",
    }))) {
        return;
    }
    const rateOk = await enforceRateLimit({
        widgetId,
        ip: getRequestIp(req),
        action: "realtime_control_auth"
    });
    if (!rateOk) {
        res.status(429).json({ error: "Rate limit exceeded" });
        return;
    }
    try {
        const auth = buildRealtimeAuthPayload(widgetId, sessionId);
        res.status(200).json({
            auth,
            realtime_base_url: FASTAPI_REALTIME_BASE,
            control_url: `${FASTAPI_REALTIME_BASE}${REALTIME_CONTROL_PATH}`,
        });
    }
    catch (error) {
        v2_1.logger.error("getRealtimeControlAuthHttp error", { message: error?.message || error });
        res.status(500).json({ error: "Failed to build realtime control auth" });
    }
});
exports.realtimeWebrtcProxyHttp = (0, https_1.onRequest)({ cors: true }, async (req, res) => {
    if (req.method === "OPTIONS") {
        res.status(204).send("");
        return;
    }
    if (req.method !== "POST") {
        res.status(405).json({ error: "Method not allowed" });
        return;
    }
    const widgetId = String((req.query.widgetId || req.query.widget_id || ""));
    const sessionId = String((req.query.sessionId || req.query.session_id || ""));
    if (!widgetId || !sessionId) {
        res.status(400).json({ error: "widgetId and sessionId are required" });
        return;
    }
    const validation = await validateWidgetSessionRequest(req, widgetId, sessionId);
    if (!validation.ok) {
        res.status(validation.status).json({ error: validation.error || "Unauthorized" });
        return;
    }
    if (!(await (0, appCheck_1.verifyWidgetHttpAppCheck)({
        req,
        res,
        isEmulator: Boolean(process.env.FUNCTIONS_EMULATOR),
        teamId: validation.teamId || null,
        widgetId,
        endpoint: "realtimeWebrtcProxyHttp",
    }))) {
        return;
    }
    const rateOk = await enforceRateLimit({
        widgetId,
        ip: getRequestIp(req),
        action: "realtime_webrtc"
    });
    if (!rateOk) {
        res.status(429).json({ error: "Rate limit exceeded" });
        return;
    }
    const apiSecret = getApiSecretValue();
    if (!apiSecret) {
        res.status(500).json({ error: "API_SECRET is not configured" });
        return;
    }
    const voice = req.query.voice ? String(req.query.voice) : undefined;
    const model = req.query.model ? String(req.query.model) : undefined;
    const rawBodyBuffer = req.rawBody instanceof Buffer
        ? req.rawBody
        : Buffer.from(typeof req.body === "string" ? req.body : "", "utf8");
    const rawBody = rawBodyBuffer.toString("utf8");
    if (!rawBody) {
        res.status(400).json({ error: "Missing SDP body" });
        return;
    }
    const upstreamUrl = new URL(`${FASTAPI_REALTIME_BASE}/api/realtime/webrtc`);
    upstreamUrl.searchParams.set("widget_id", widgetId);
    upstreamUrl.searchParams.set("session_id", sessionId);
    if (voice)
        upstreamUrl.searchParams.set("voice", voice);
    if (model)
        upstreamUrl.searchParams.set("model", model);
    const timestamp = Math.floor(Date.now() / 1000);
    const messageToSign = `${timestamp}.POST./api/realtime/webrtc.${rawBody}`;
    const signature = crypto.createHmac("sha256", apiSecret).update(messageToSign, "utf8").digest("hex");
    try {
        const upstreamResponse = await fetch(upstreamUrl.toString(), {
            method: "POST",
            headers: {
                "Content-Type": "application/sdp",
                Accept: "application/sdp",
                "X-Internal-Caller": "firebase-functions",
                "x-timestamp": String(timestamp),
                "x-hmac-signature": signature
            },
            body: rawBody
        });
        const responseText = await upstreamResponse.text().catch(() => "");
        res.status(upstreamResponse.status);
        res.setHeader("Content-Type", upstreamResponse.headers.get("content-type") || "application/sdp");
        res.setHeader("X-Request-Id", upstreamResponse.headers.get("x-request-id") || "");
        res.send(responseText);
    }
    catch (error) {
        v2_1.logger.error("realtimeWebrtcProxyHttp error", { message: error?.message || error });
        res.status(502).json({ error: "Failed to proxy realtime SDP" });
    }
});
exports.onWidgetSessionCreated = (0, database_1.onValueCreated)("/widget_sessions/{widgetId}/{sessionId}", async (event) => {
    const { widgetId, sessionId } = event.params;
    if (!event.data)
        return;
    const sessionData = event.data.val ? event.data.val() : event.data._data || {};
    if (!sessionData)
        return;
    const updates = {};
    try {
        const expiresAt = Date.now() + WIDGET_SESSION_TOKEN_TTL_MS;
        if (!sessionData.sessionToken || !sessionData.sessionTokenExpiresAt) {
            updates.sessionToken = buildWidgetSessionToken(widgetId, sessionId, expiresAt);
            updates.sessionTokenIssuedAt = Date.now();
            updates.sessionTokenExpiresAt = expiresAt;
        }
    }
    catch (error) {
        v2_1.logger.error("Failed to build widget session token", { widgetId, sessionId, error: error?.message || error });
    }
    if (Object.keys(updates).length) {
        await getRtdb().ref(`/widget_sessions/${widgetId}/${sessionId}`).update(updates).catch((error) => {
            v2_1.logger.warn("Failed to update session token", { widgetId, sessionId, error: error?.message || error });
        });
    }
    await ensureSessionOwnershipRecord(widgetId, sessionId, { ...sessionData, ...updates });
});
exports.onNewMessage = (0, database_1.onValueCreated)("/widget_sessions/{widgetId}/{sessionId}/messages/{messageId}", async (event) => {
    // ✅ This will now be populated in prod because of setGlobalOptions(secrets)
    const apiSecret = (API_SECRET.value() || "").trim();
    v2_1.logger.info("API_SECRET check", { present: !!apiSecret, len: apiSecret.length });
    const { widgetId, sessionId, messageId } = event.params;
    if (!event.data)
        return;
    const message = (event.data._data ?? event.data);
    if (!message?.isUser)
        return;
    if (typeof message.text !== "string" || !message.text.trim())
        return;
    if (message.aiProcessed === true || message.processedBy === "ai") {
        v2_1.logger.info("Skipping AI processing for already-processed message", {
            widgetId,
            sessionId,
            messageId
        });
        return;
    }
    const sessionSnapshot = await getRtdb().ref(`/widget_sessions/${widgetId}/${sessionId}`).once("value");
    const sessionData = sessionSnapshot.val();
    await ensureSessionOwnershipRecord(widgetId, sessionId, sessionData);
    if (!sessionData?.sessionToken) {
        try {
            const expiresAt = Date.now() + WIDGET_SESSION_TOKEN_TTL_MS;
            const sessionToken = buildWidgetSessionToken(widgetId, sessionId, expiresAt);
            await getRtdb().ref(`/widget_sessions/${widgetId}/${sessionId}`).update({
                sessionToken,
                sessionTokenIssuedAt: Date.now(),
                sessionTokenExpiresAt: expiresAt
            });
            sessionData.sessionToken = sessionToken;
            sessionData.sessionTokenExpiresAt = expiresAt;
        }
        catch (error) {
            v2_1.logger.warn("Failed to backfill session token", { widgetId, sessionId, error: error?.message || error });
        }
    }
    const sessionStatus = sessionData?.status;
    const widgetContext = await getWidgetContext(widgetId);
    const teamId = sessionData?.teamId || widgetContext.teamId || null;
    const agentId = sessionData?.agentId || widgetContext.agentId || null;
    if (teamId && !sessionData?.teamId) {
        await getRtdb().ref(`/widget_sessions/${widgetId}/${sessionId}`).update({ teamId }).catch(() => null);
    }
    if (agentId && !sessionData?.agentId) {
        await getRtdb().ref(`/widget_sessions/${widgetId}/${sessionId}`).update({ agentId }).catch(() => null);
    }
    let teamData = null;
    if (teamId) {
        const teamRef = firestore.collection("teams").doc(teamId);
        const teamSnap = await teamRef.get();
        if (teamSnap.exists) {
            teamData = teamSnap.data();
            await maybeRecordFirstConversation(teamRef, teamData, sessionData?.mode);
        }
    }
    const humanConnected = sessionStatus === "agent_connected" ||
        sessionStatus === "agent_active" ||
        !!sessionData?.agentConnectedAt;
    if (humanConnected) {
        v2_1.logger.info("Skipping AI response because a human agent is connected", {
            widgetId,
            sessionId,
            status: sessionStatus
        });
        return;
    }
    if (sessionData?.aiDisabled === true || sessionData?.handoffRequestedAt) {
        v2_1.logger.info("Skipping AI response because AI is disabled after handoff", {
            widgetId,
            sessionId,
            status: sessionStatus
        });
        return;
    }
    const planType = teamData?.planType;
    const billingStatus = teamData?.subscriptionStatus;
    const billingBlocked = billingStatus === "past_due" || billingStatus === "unpaid";
    const isTrialing = billingStatus === "trialing";
    const isActive = billingStatus === "active";
    // planType is intended paid plan, not entitlement source of truth
    const hasPaidAIPlan = planType === "assist_automate" || planType === "ai_manual";
    const aiEntitled = (isTrialing || (hasPaidAIPlan && isActive)) && !billingBlocked;
    const isTestState = widgetContext.aiState === "test";
    const sessionAllowsTest = sessionData?.mode === "preview" ||
        sessionData?.aiTest === true ||
        sessionData?.testMode === true;
    const testAllowed = !isTestState || sessionAllowsTest;
    const hybridAllows = widgetContext.firstResponder !== "hybrid" || sessionData?.allowAI === true;
    if (!widgetContext.routingAllowsAI || !aiEntitled || !testAllowed || !hybridAllows) {
        v2_1.logger.info("Skipping AI response because AI is disabled", {
            widgetId,
            sessionId,
            teamId,
            routingAllowsAI: widgetContext.routingAllowsAI,
            aiEntitled,
            billingStatus,
            testAllowed,
            hybridAllows
        });
        return;
    }
    if (teamId && teamData) {
        const exceeded = await isAiBudgetExceeded(teamId, teamData).catch((err) => {
            v2_1.logger.warn("AI budget check failed", { teamId, error: err });
            return false;
        });
        if (exceeded) {
            v2_1.logger.info("AI budget exceeded, applying degrade flow", { teamId, widgetId, sessionId });
            const action = (teamData?.aiUsageLimits?.action || "handoff");
            await applyAiBudgetDegrade(widgetId, sessionId, messageId, action);
            return;
        }
    }
    const payload = {
        widget_id: widgetId,
        session_id: sessionId,
        message_id: messageId,
        message: message.text.trim(),
        user_id: message.visitorUid || message.userId || "unknown",
        conversation_id: `${widgetId}_${sessionId}`,
        agent_id: agentId || undefined,
        intent: message.intent,
        action: message.action,
        optionValue: message.optionValue,
        user_timezone: message.user_timezone,
        user_tz_offset_min: message.user_tz_offset_min,
        page_url: message.page_url,
        page_title: message.page_title,
        referrer: message.referrer,
        locale: message.locale,
        user_agent: message.user_agent,
        viewport_width: message.viewport_width,
        viewport_height: message.viewport_height,
        device_type: message.device_type,
        utm_source: message.utm_source,
        utm_medium: message.utm_medium,
        utm_campaign: message.utm_campaign,
        gclid: message.gclid,
        fbclid: message.fbclid,
    };
    let data;
    try {
        data = await makeHttpRequest(FASTAPI_URL, payload, apiSecret);
    }
    catch (err) {
        if (teamId) {
            await (0, ops_events_1.writeOpsEvent)({
                teamId,
                type: "ai.error",
                severity: "error",
                source: "adealo-assistant",
                message: err?.message || "AI request failed",
                requestId: messageId || sessionId,
                metadata: { widgetId, sessionId }
            });
        }
        throw err;
    }
    const sanitizedSources = sanitizeSources(data.sources);
    const actionKey = (data.action || "").toLowerCase();
    const intentKey = (data.intent || "").toLowerCase();
    const noSourceOkActions = new Set([
        "request_handoff",
        "confirm_handoff",
        "offer_times",
        "ask_email",
        "ask_name",
        "ask_phone",
        "ask_reason",
        "ask_description",
        "resolve"
    ]);
    const noSourceOkIntents = new Set(["book_demo", "sales", "handoff"]);
    const allowNoSources = noSourceOkActions.has(actionKey) ||
        noSourceOkIntents.has(intentKey) ||
        data.showNameInput ||
        data.showEmailInput ||
        data.showPhoneInput ||
        data.showReasonInput ||
        data.showDescriptionInput;
    if (!data.handoff_started && sanitizedSources.length === 0 && !allowNoSources) {
        data.response =
            "I want to make sure I’m accurate. Can you share a bit more detail about your question?";
        data.intent = data.intent || "support";
        data.action = "ask_clarify";
        data.options = undefined;
        data.showNameInput = undefined;
        data.showEmailInput = undefined;
        data.showPhoneInput = undefined;
        data.showReasonInput = undefined;
        data.showDescriptionInput = undefined;
    }
    // Mark the user message as processed to make this trigger idempotent
    await getRtdb()
        .ref(`/widget_sessions/${widgetId}/${sessionId}/messages/${messageId}`)
        .update({
        aiProcessed: true,
        processedBy: "ai",
        processedAt: { ".sv": "timestamp" }
    });
    await addMessageToSession(widgetId, sessionId, {
        isUser: false,
        sender: "ai_agent",
        text: data.response,
        agent_name: data.agent_name || "Assistant",
        intent_detected: data.intent_detected,
        response_time_ms: data.response_time_ms,
        knowledge_sources: sanitizedSources.length || data.knowledge_sources || 0,
        search_strategy: data.search_strategy,
        handoff_started: data.handoff_started || false,
        handoff_id: data.handoff_id,
        sources: sanitizedSources,
        intent: data.intent,
        action: data.action,
        options: data.options,
        showNameInput: data.showNameInput,
        showEmailInput: data.showEmailInput,
        showPhoneInput: data.showPhoneInput,
        showReasonInput: data.showReasonInput,
        showDescriptionInput: data.showDescriptionInput,
        emailRequired: data.emailRequired,
        phoneRequired: data.phoneRequired,
        reasonRequired: data.reasonRequired,
        descriptionRequired: data.descriptionRequired,
        reasonOptions: data.reasonOptions,
        privacyNote: data.privacyNote,
    });
    if (teamId) {
        try {
            await (0, usage_1.incrementTeamUsage)(teamId, { aiResolutions: 1 });
            await (0, usage_1.incrementDailyUsage)(teamId, { aiRequests: 1, aiResolutions: 1 });
        }
        catch (usageError) {
            v2_1.logger.warn("Failed to increment AI usage", {
                teamId,
                error: usageError?.message || usageError
            });
        }
    }
});
// (healthCheck can stay as you had it)
exports.healthCheck = (0, https_1.onRequest)(async (req, res) => {
    res.status(200).json({ ok: true });
});
//# sourceMappingURL=adealo-assistant.js.map