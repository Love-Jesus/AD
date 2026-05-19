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
exports.canAiWriteReplyForSession = canAiWriteReplyForSession;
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
const lifecycle_transitions_1 = require("./lifecycle-transitions");
const lifecycle_contract_1 = require("./lifecycle-contract");
const plan_normalization_1 = require("./utils/plan-normalization");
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
const REALTIME_VOICE_ENABLED = String(process.env.WIDGET_REALTIME_ENABLED || "false").trim().toLowerCase() === "true";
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
const UI_ACTION_VALUES = [
    "free_text_reply",
    "offer_choices",
    "offer_times",
    "show_articles",
    "ask_email",
    "ask_phone",
    "ask_name",
    "ask_reason",
    "collect_description",
    "collect_order_id",
    "collect_account_identifier",
    "show_handoff_form",
    "confirm_handoff",
    "handoff_waiting",
    "confirm_resolution",
    "resolved_state",
];
const UI_ACTION_SET = new Set(UI_ACTION_VALUES);
const CHOICE_UI_ACTIONS = new Set([
    "offer_choices",
    "offer_times",
    "confirm_resolution",
]);
const HANDOFF_UI_ACTIONS = new Set([
    "show_handoff_form",
    "confirm_handoff",
    "handoff_waiting",
]);
function sanitizeSources(sources) {
    if (!Array.isArray(sources))
        return [];
    const seen = new Set();
    const cleaned = [];
    for (const s of sources) {
        const title = (s?.title || "").trim();
        const url = (s?.url || "").trim();
        const id = (s?.id || "").trim();
        if (!title)
            continue;
        const key = id || url || `${s?.type || "source"}:${title}`;
        if (seen.has(key))
            continue;
        seen.add(key);
        cleaned.push({ title, ...(url ? { url } : {}), type: s?.type, ...(id ? { id } : {}) });
        if (cleaned.length >= 3)
            break;
    }
    return cleaned;
}
function sanitizeReplyOptions(options) {
    if (!Array.isArray(options))
        return undefined;
    const cleaned = options
        .map((entry) => {
        if (typeof entry === "string") {
            const text = entry.trim();
            return text ? { label: text, value: text } : null;
        }
        if (!entry || typeof entry !== "object")
            return null;
        const option = entry;
        const label = String(option.label ?? option.text ?? option.value ?? "").trim();
        const value = String(option.value ?? label).trim();
        if (!label || !value)
            return null;
        return { label, value };
    })
        .filter((entry) => Boolean(entry))
        .slice(0, 4);
    return cleaned.length >= 2 ? cleaned : undefined;
}
function buildClarifyOptions(intentKey) {
    if (intentKey === "sales" || intentKey === "book_demo") {
        return [
            { label: "Pricing", value: "sales_pricing" },
            { label: "Book a demo", value: "book_demo" },
            { label: "Product fit", value: "sales_product_fit" }
        ];
    }
    return [
        { label: "Technical issue", value: "support_technical" },
        { label: "Billing question", value: "support_billing" },
        { label: "Product setup", value: "support_setup" }
    ];
}
function buildTopLevelHelpOptions() {
    return [
        { label: "Support", value: "support" },
        { label: "Sales", value: "sales" },
        { label: "Billing", value: "billing" },
        { label: "Other", value: "other" }
    ];
}
function inferTopLevelStarterLane(message) {
    const explicitLane = String(message.selected_lane || "").trim().toLowerCase();
    if (explicitLane === "support" || explicitLane === "sales" || explicitLane === "billing" || explicitLane === "other") {
        return explicitLane;
    }
    const optionValue = String(message.optionValue || "").trim().toLowerCase();
    if (optionValue === "support" || optionValue === "sales" || optionValue === "billing" || optionValue === "other") {
        return optionValue;
    }
    const intent = String(message.intent || "").trim().toLowerCase();
    if (intent === "support" || intent === "sales" || intent === "billing" || intent === "other") {
        return intent;
    }
    return null;
}
function buildStarterLaneResponse(lane) {
    if (lane === "support") {
        return {
            text: "Got it - what kind of support do you need?",
            ui_action: "offer_choices",
            intent: "support",
            options: [
                { label: "Using the product", value: "support_product_usage" },
                { label: "Billing or invoices", value: "support_billing_invoices" },
                { label: "Account or access", value: "support_account_access" },
                { label: "Something else", value: "support_other" }
            ]
        };
    }
    if (lane === "sales") {
        return {
            text: "Great - what are you looking for?",
            ui_action: "offer_choices",
            intent: "sales",
            options: [
                { label: "Book a demo", value: "sales_book_demo" },
                { label: "Pricing", value: "sales_pricing" },
                { label: "Features", value: "sales_features" },
                { label: "Something else", value: "sales_other" }
            ]
        };
    }
    if (lane === "billing") {
        return {
            text: "I can help route billing questions. What do you need help with?",
            ui_action: "offer_choices",
            intent: "billing",
            options: [
                { label: "Invoice", value: "billing_invoice" },
                { label: "Subscription", value: "billing_subscription" },
                { label: "Refund", value: "billing_refund" },
                { label: "Talk to human", value: "talk_to_human" }
            ]
        };
    }
    return {
        text: "Sure - tell me a bit more about what you need help with.",
        ui_action: "free_text_reply",
        intent: "general"
    };
}
function isStarterTopicSelectedEvent(message) {
    return String(message.event_type || "").trim().toLowerCase() === "starter_topic_selected";
}
function buildStarterLaneFallbackAiResponse(message) {
    const lane = inferTopLevelStarterLane(message) || "support";
    const forced = buildStarterLaneResponse(lane);
    return {
        text: forced.text,
        response: forced.text,
        agent_name: "Assistant",
        intent_detected: forced.intent,
        knowledge_sources: 0,
        search_strategy: "starter_lane_fallback",
        response_time_ms: 0,
        handoff_started: false,
        intent: forced.intent,
        action: forced.ui_action,
        ui_action: forced.ui_action,
        options: forced.options,
        trust_state: "needs_clarification",
    };
}
async function writeStarterLaneFollowupFallback(params) {
    const { widgetId, sessionId, messageId, message, reason } = params;
    const ownership = await canAiWriteReplyForSession({ widgetId, sessionId });
    if (!ownership.allowed) {
        v2_1.logger.info("Skipping starter lane fallback write after ownership recheck", {
            widgetId,
            sessionId,
            messageId,
            reason: ownership.reason,
            fallbackReason: reason
        });
        await getRtdb()
            .ref(`/widget_sessions/${widgetId}/${sessionId}/messages/${messageId}`)
            .update({
            aiProcessed: true,
            processedBy: "ai_skipped_owner_recheck",
            aiSkipReason: ownership.reason,
            processedAt: { ".sv": "timestamp" }
        });
        return;
    }
    const fallbackData = buildStarterLaneFallbackAiResponse(message);
    const finalWrite = await addMessageToSession(widgetId, sessionId, {
        isUser: false,
        sender: "ai_agent",
        text: fallbackData.text || fallbackData.response,
        agent_name: fallbackData.agent_name || "Assistant",
        intent_detected: fallbackData.intent_detected,
        response_time_ms: fallbackData.response_time_ms,
        knowledge_sources: 0,
        search_strategy: fallbackData.search_strategy,
        handoff_started: false,
        trust_state: fallbackData.trust_state,
        sources: [],
        intent: fallbackData.intent,
        ui_action: fallbackData.ui_action,
        action: fallbackData.action,
        options: fallbackData.options,
        event_type: "ai_response",
        selected_lane: message.selected_lane,
        selected_subtopic: message.selected_subtopic,
        request_id: message.request_id,
        for_message_id: messageId,
        phase_at_request: message.phase_at_request,
    });
    if (finalWrite.skipped) {
        v2_1.logger.info("Skipping starter lane fallback final write after ownership recheck", {
            widgetId,
            sessionId,
            messageId,
            reason: finalWrite.reason || "owner_changed_before_write",
            fallbackReason: reason
        });
        await getRtdb()
            .ref(`/widget_sessions/${widgetId}/${sessionId}/messages/${messageId}`)
            .update({
            aiProcessed: true,
            processedBy: "ai_skipped_owner_recheck",
            aiSkipReason: finalWrite.reason || "owner_changed_before_write",
            processedAt: { ".sv": "timestamp" }
        });
        return;
    }
    await getRtdb()
        .ref(`/widget_sessions/${widgetId}/${sessionId}/messages/${messageId}`)
        .update({
        aiProcessed: true,
        processedBy: "ai_starter_fallback",
        aiFallbackReason: reason,
        processedAt: { ".sv": "timestamp" }
    });
}
function textLooksLikeAiReintro(value) {
    const normalized = String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (!normalized)
        return false;
    return (normalized.includes("what do you need help with") ||
        normalized.includes("i'm ai agent") ||
        normalized.includes("i am ai agent") ||
        normalized.includes("i'm an ai assistant") ||
        normalized.includes("i am an ai assistant") ||
        normalized.includes("your ai assistant for this chat"));
}
function optionsLookTopLevel(options) {
    if (!Array.isArray(options) || options.length < 2)
        return false;
    const top = new Set(["support", "sales", "billing", "other"]);
    const normalizedValues = options
        .map((entry) => {
        if (!entry || typeof entry !== "object")
            return "";
        const option = entry;
        const value = String(option.value ?? option.label ?? option.text ?? "").trim().toLowerCase();
        return value;
    })
        .filter(Boolean);
    if (normalizedValues.length < 2)
        return false;
    return normalizedValues.every((value) => top.has(value));
}
function isShortOperationalThanks(text) {
    const normalized = String(text || "")
        .trim()
        .toLowerCase()
        .replace(/[.!?]+$/g, "");
    if (!normalized)
        return false;
    return /^(thanks|thank you|thx|ty|ok thanks|okay thanks|great thanks|cool thanks|perfect thanks|nice thanks)$/.test(normalized);
}
function hasRecentOperationalAction(sessionData) {
    const nextAction = sessionData?.nextAction;
    if (!nextAction || typeof nextAction !== "object")
        return false;
    const type = String(nextAction.type || "").trim();
    const status = String(nextAction.status || "").trim().toLowerCase();
    return Boolean(type) && (!status || status === "new" || status === "assigned" || status === "in_progress");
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
        await (0, lifecycle_transitions_1.applySessionTransition)({
            widgetId,
            sessionId,
            action: "request_human",
            actorType: "ai",
            actorId: "adealo-assistant",
            source: "adealo-assistant.applyAiBudgetDegrade",
            reason: "ai_budget_limit",
            idempotencyKey: `ai_budget_handoff:${widgetId}:${sessionId}:${messageId}`
        });
    }
    const ownershipCheck = await canAiWriteReplyForSession({ widgetId, sessionId });
    if (ownershipCheck.allowed) {
        await sessionRef.child("messages").push({
            timestamp: { ".sv": "timestamp" },
            isUser: false,
            sender: "ai_agent",
            text: action === "handoff"
                ? "AI is temporarily unavailable due to usage limits. Connecting you with a human agent now."
                : "AI is temporarily unavailable due to usage limits. Please try again later."
        });
    }
    else {
        v2_1.logger.info("Skipping budget-degrade AI notice because ownership changed", {
            widgetId,
            sessionId,
            reason: ownershipCheck.reason
        });
    }
    await getRtdb()
        .ref(`/widget_sessions/${widgetId}/${sessionId}/messages/${messageId}`)
        .update({
        aiProcessed: true,
        processedBy: "ai",
        processedAt: { ".sv": "timestamp" }
    });
}
function normalizeUiAction(rawAction, rawIntent) {
    const normalized = String(rawAction || "").trim().toLowerCase();
    if (UI_ACTION_SET.has(normalized))
        return normalized;
    if (normalized === "ask_single_choice" || normalized === "ask_clarify")
        return "offer_choices";
    if (normalized === "offer_times")
        return "offer_times";
    if (normalized === "request_handoff")
        return "show_handoff_form";
    if (normalized === "confirm_handoff")
        return "confirm_handoff";
    if (normalized === "handoff_waiting")
        return "handoff_waiting";
    if (normalized === "ask_email")
        return "ask_email";
    if (normalized === "ask_phone")
        return "ask_phone";
    if (normalized === "ask_name")
        return "ask_name";
    if (normalized === "ask_reason")
        return "ask_reason";
    if (normalized === "ask_description")
        return "collect_description";
    if (normalized === "show_articles")
        return "show_articles";
    if (normalized === "resolve" ||
        normalized === "resolved" ||
        normalized === "close" ||
        normalized === "close_conversation" ||
        normalized === "end_conversation") {
        return "confirm_resolution";
    }
    const intent = String(rawIntent || "").trim().toLowerCase();
    if (intent === "handoff")
        return "show_handoff_form";
    return "free_text_reply";
}
function defaultOptionsForUiAction(uiAction, intentKey) {
    if (uiAction === "confirm_resolution") {
        return [
            { label: "Yes, solved", value: "yes_solved" },
            { label: "No, still need help", value: "no_need_help" },
        ];
    }
    if (uiAction === "offer_choices") {
        return buildClarifyOptions(intentKey || "support");
    }
    return undefined;
}
function applyDeterministicUiContract(data) {
    const uiAction = normalizeUiAction(data.ui_action || data.action, data.intent);
    const intentKey = String(data.intent || "").trim().toLowerCase();
    const sanitizedResponse = typeof data.text === "string"
        ? data.text.trim()
        : typeof data.response === "string"
            ? data.response.trim()
            : "";
    const safeResponse = sanitizedResponse ||
        "I want to make sure I’m accurate. Can you share a bit more detail about your question?";
    const normalizedOptions = sanitizeReplyOptions(data.options);
    const options = CHOICE_UI_ACTIONS.has(uiAction)
        ? normalizedOptions || defaultOptionsForUiAction(uiAction, intentKey)
        : undefined;
    if (uiAction === "ask_email") {
        data.showEmailInput = true;
    }
    else if (uiAction === "ask_phone") {
        data.showPhoneInput = true;
    }
    else if (uiAction === "ask_name") {
        data.showNameInput = true;
    }
    else if (uiAction === "ask_reason") {
        data.showReasonInput = true;
    }
    else if (uiAction === "collect_description") {
        data.showDescriptionInput = true;
    }
    else if (uiAction === "show_handoff_form") {
        data.showEmailInput = data.showEmailInput !== false;
        data.showReasonInput = data.showReasonInput !== false;
        data.showDescriptionInput = data.showDescriptionInput !== false;
        data.emailRequired = data.showEmailInput === false ? false : data.emailRequired !== false;
        data.reasonRequired = data.reasonRequired !== false;
        data.descriptionRequired = data.descriptionRequired === true;
        if (!Array.isArray(data.reasonOptions) || data.reasonOptions.length === 0) {
            data.reasonOptions = ["Sales", "Support", "Billing", "Other"];
        }
        if (!data.privacyNote) {
            data.privacyNote = "We'll use this to follow up about your request.";
        }
    }
    if (Array.isArray(options)) {
        data.options = options.map((option) => ({
            label: String(option.label || "").trim(),
            value: String(option.value || "").trim(),
        })).filter((option) => option.label && option.value).slice(0, 4);
    }
    else {
        data.options = undefined;
    }
    data.ui_action = uiAction;
    // Keep action for backward compatibility with existing widget/platform readers.
    data.action = uiAction;
    data.text = safeResponse;
    data.response = safeResponse;
    return data;
}
function isStarterSelectionMessage(message) {
    const eventType = String(message.event_type || "").trim().toLowerCase();
    if (eventType === "starter_topic_selected") {
        return true;
    }
    const action = String(message.ui_action || message.action || "").trim().toLowerCase();
    if (action !== "offer_choices")
        return false;
    const optionValue = String(message.optionValue || "").trim().toLowerCase();
    if (!optionValue)
        return false;
    return (optionValue === "support" ||
        optionValue === "sales" ||
        optionValue === "billing" ||
        optionValue === "other" ||
        optionValue.startsWith("support_") ||
        optionValue.startsWith("sales_") ||
        optionValue.startsWith("billing_") ||
        optionValue === "general_question" ||
        optionValue === "leave_message");
}
function isExplicitHandoffRequest(message) {
    const eventType = String(message.event_type || "").trim().toLowerCase();
    if (eventType === "handoff_requested")
        return true;
    const uiAction = normalizeUiAction(message.ui_action || message.action, message.intent);
    if (uiAction === "show_handoff_form")
        return true;
    const optionToken = String(message.optionValue || "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
    const explicitOptionRequest = (optionToken === "talk_to_human" ||
        optionToken === "talk_with_human" ||
        optionToken === "connect_to_human" ||
        optionToken === "request_human" ||
        optionToken === "human_handoff" ||
        optionToken === "handoff" ||
        optionToken === "handover");
    if (explicitOptionRequest)
        return true;
    const normalizedText = String(message.text || "").trim().toLowerCase();
    if (!normalizedText)
        return false;
    return (normalizedText.includes("talk to human") ||
        normalizedText.includes("human agent") ||
        normalizedText.includes("team member") ||
        normalizedText.includes("human team member") ||
        normalizedText.includes("human teammate") ||
        normalizedText.includes("real person") ||
        normalizedText.includes("support person") ||
        normalizedText.includes("sales person") ||
        normalizedText.includes("billing person") ||
        normalizedText.includes("person from your team") ||
        normalizedText.includes("person from the team") ||
        normalizedText.includes("person from support") ||
        normalizedText.includes("person from sales") ||
        normalizedText.includes("person from billing") ||
        normalizedText.includes("someone from support") ||
        normalizedText.includes("someone from sales") ||
        normalizedText.includes("someone from billing") ||
        normalizedText.includes("someone from your team") ||
        normalizedText.includes("someone from the team") ||
        normalizedText.includes("help from your team") ||
        /\b(support|sales|billing)\b.*\b(follow up|contact me|get back to me|reach out)\b/.test(normalizedText) ||
        normalizedText.includes("connect me to") ||
        normalizedText.includes("speak to support"));
}
function hasHumanTeamIntentSignal(message) {
    const normalizedText = String(message.text || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");
    if (!normalizedText)
        return false;
    const actorSignal = /\b(human|person|someone|somebody|teammate|team member|agent|representative|rep|sales|support|billing|team)\b/.test(normalizedText);
    const actionSignal = /\b(talk|speak|chat|connect|contact|call|route|reach|follow up|follow-up|get back|respond|help)\b/.test(normalizedText);
    const departmentFollowup = /\b(sales|support|billing|account|team)\b/.test(normalizedText) &&
        /\b(follow up|follow-up|contact|call|reach out|get back|respond)\b/.test(normalizedText);
    return (actorSignal && actionSignal) || departmentFollowup;
}
function assistantSuggestsHumanCapture(data) {
    const text = String(data.text || data.response || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");
    if (!text)
        return false;
    const humanRouteSignal = /\b(connect|route|send|share|follow up|follow-up|reach out|get back|contact)\b/.test(text) &&
        /\b(human|team|teammate|agent|sales|support|billing)\b/.test(text);
    const asksForSafeContact = /\b(email|contact details|details|form|follow up)\b/.test(text) &&
        /\b(team|sales|support|billing|human|agent)\b/.test(text);
    return humanRouteSignal || asksForSafeContact;
}
function getHandoffCaptureSettings(teamData) {
    const capture = teamData?.handoff_settings?.capture || {};
    const fields = capture.fields || {};
    return {
        collectEmail: fields.email !== false,
        emailRequired: capture.emailRequired !== false && fields.email !== false,
    };
}
function forceHandoffCapture(message, data, sessionData, teamData) {
    const visitorEmail = String(sessionData?.visitor?.email || "").trim();
    const captureSettings = getHandoffCaptureSettings(teamData);
    const existingText = String(data.text || data.response || "").trim();
    const asksForEmailAgain = visitorEmail &&
        /\b(share|provide|enter|leave|send|what(?:'s| is))\b[\s\S]{0,80}\b(email|contact details|details)\b/i.test(existingText);
    data.response = asksForEmailAgain
        ? "I can connect you with a human agent. You can add a brief note before I route this to the team."
        : (existingText || (visitorEmail
            ? "I can connect you with a human agent. You can add a brief note before I route this to the team."
            : "I can connect you with a human agent. Please share your email and an optional note so the team can follow up."));
    data.text = data.response;
    data.intent = "handoff";
    data.ui_action = "show_handoff_form";
    data.action = "show_handoff_form";
    data.options = undefined;
    data.handoff_started = false;
    data.handoff_id = undefined;
    data.showNameInput = false;
    data.showEmailInput = captureSettings.collectEmail && !visitorEmail;
    data.showPhoneInput = false;
    const lane = String(message.intent || message.selected_lane || "").trim().toLowerCase();
    data.showReasonInput = !(lane === "sales" || lane === "support" || lane === "billing");
    data.showDescriptionInput = true;
    data.emailRequired = captureSettings.emailRequired;
    data.phoneRequired = false;
    data.reasonRequired = data.showReasonInput === true;
    data.descriptionRequired = false;
    data.privacyNote = "We'll use this to follow up about your request.";
}
function enforceExplicitHandoffCapture(message, data, sessionData, teamData) {
    const messageRequestsHuman = isExplicitHandoffRequest(message) || hasHumanTeamIntentSignal(message);
    const agentChoseHumanRoute = assistantSuggestsHumanCapture(data);
    if (!messageRequestsHuman && !agentChoseHumanRoute)
        return;
    const uiAction = normalizeUiAction(data.ui_action || data.action, data.intent);
    if (data.handoff_started ||
        uiAction === "confirm_handoff" ||
        uiAction === "handoff_waiting") {
        return;
    }
    forceHandoffCapture(message, data, sessionData, teamData);
}
function isPastedTechnicalIssue(message) {
    const text = String(message.text || "").trim().toLowerCase();
    if (!text)
        return false;
    const hasErrorSignal = /\b(error|exception|stack trace|traceback|failed|failure|bug|broken)\b/.test(text) ||
        /\b(http\s*)?(4\d\d|5\d\d)\b/.test(text) ||
        /\b[a-z0-9]+_[a-z0-9_]+(?:_[a-z0-9_]+)*\b/.test(text);
    const asksForHelp = /\b(help|support|fix|debug|investigate|look into)\b/.test(text);
    return hasErrorSignal && asksForHelp;
}
function isOperationalSupportIssue(message) {
    const text = String(message.text || "").trim().toLowerCase();
    if (!text)
        return false;
    return (isPastedTechnicalIssue(message) ||
        /\b(support|help)\b/.test(text) && /\b(issue|problem|login|log in|sign in|error|bug|broken|not working)\b/.test(text));
}
function enforceTechnicalIssueCapture(message, data) {
    if (!isOperationalSupportIssue(message))
        return;
    const uiAction = normalizeUiAction(data.ui_action || data.action, data.intent);
    if (data.handoff_started ||
        uiAction === "show_handoff_form" ||
        uiAction === "collect_description" ||
        uiAction === "confirm_handoff" ||
        uiAction === "handoff_waiting") {
        if (uiAction === "collect_description") {
            data.showEmailInput = data.showEmailInput !== false;
            data.showDescriptionInput = true;
            data.emailRequired = data.emailRequired !== false;
            data.descriptionRequired = data.descriptionRequired ?? false;
            data.trust_state = "escalate_required";
        }
        return;
    }
    data.response =
        "I can route this technical issue to support. Please share your email and any useful detail so the team can follow up.";
    data.text = data.response;
    data.intent = "support";
    data.ui_action = "collect_description";
    data.action = "collect_description";
    data.options = undefined;
    data.handoff_started = false;
    data.handoff_id = undefined;
    data.showNameInput = false;
    data.showEmailInput = true;
    data.showPhoneInput = false;
    data.showReasonInput = false;
    data.showDescriptionInput = true;
    data.emailRequired = true;
    data.phoneRequired = false;
    data.reasonRequired = false;
    data.descriptionRequired = false;
    data.trust_state = "escalate_required";
    data.privacyNote = "We'll use this to follow up about the technical issue.";
}
function isExplicitDemoCaptureRequest(message) {
    const text = String(message.text || "").trim().toLowerCase();
    if (!text)
        return false;
    return (text.includes("demo") ||
        text.includes("book a call") ||
        text.includes("book call") ||
        text.includes("sales call") ||
        text.includes("talk to sales") ||
        text.includes("schedule a call") ||
        text.includes("schedule call") ||
        text.includes("see it in action"));
}
function enforceStarterSelectionUiPolicy(message, data) {
    if (!isStarterSelectionMessage(message))
        return;
    const eventType = String(message.event_type || "").trim().toLowerCase();
    if (eventType === "starter_topic_selected") {
        const lane = inferTopLevelStarterLane(message) || "support";
        const forced = buildStarterLaneResponse(lane);
        const uiAction = normalizeUiAction(data.ui_action || data.action, data.intent);
        const normalizedOptions = sanitizeReplyOptions(data.options);
        const responseText = String(data.text || data.response || "");
        const shouldForceLaneFallback = uiAction === "show_handoff_form" ||
            uiAction === "confirm_handoff" ||
            uiAction === "handoff_waiting" ||
            uiAction === "ask_reason" ||
            uiAction === "collect_description" ||
            textLooksLikeAiReintro(responseText) ||
            optionsLookTopLevel(normalizedOptions) ||
            (uiAction === "offer_choices" && (!normalizedOptions || normalizedOptions.length < 2));
        if (shouldForceLaneFallback) {
            data.text = forced.text;
            data.response = forced.text;
            data.intent = forced.intent;
            data.ui_action = forced.ui_action;
            data.action = forced.ui_action;
            data.options = forced.options;
            data.showNameInput = undefined;
            data.showEmailInput = undefined;
            data.showPhoneInput = undefined;
            data.showReasonInput = undefined;
            data.showDescriptionInput = undefined;
            return;
        }
        // Keep runtime AI second turn when valid, but make sure lane context remains stable.
        data.intent = String(data.intent || forced.intent || "").toLowerCase() || forced.intent;
        data.ui_action = uiAction;
        data.action = uiAction;
        if (uiAction === "offer_choices") {
            data.options = normalizedOptions || forced.options;
        }
        return;
    }
    const uiAction = normalizeUiAction(data.ui_action || data.action, data.intent);
    if (uiAction !== "show_handoff_form" &&
        uiAction !== "ask_reason" &&
        uiAction !== "collect_description") {
        return;
    }
    const intentKey = String(message.intent || data.intent || "support").trim().toLowerCase();
    const safeIntent = intentKey === "sales" || intentKey === "billing" || intentKey === "support"
        ? intentKey
        : "support";
    data.text =
        "Got it. I can help with that. What would you like to do next?";
    data.response = data.text;
    data.intent = safeIntent;
    data.ui_action = "offer_choices";
    data.action = "offer_choices";
    data.options = buildClarifyOptions(safeIntent);
    data.showNameInput = undefined;
    data.showEmailInput = undefined;
    data.showPhoneInput = undefined;
    data.showReasonInput = undefined;
    data.showDescriptionInput = undefined;
}
function enforceLaneContinuationUiPolicy(message, data) {
    const eventType = String(message.event_type || "").trim().toLowerCase();
    if (eventType !== "starter_topic_selected" && eventType !== "triage_option_selected")
        return;
    const selectedLane = inferTopLevelStarterLane(message);
    if (!selectedLane)
        return;
    const uiAction = normalizeUiAction(data.ui_action || data.action, data.intent);
    const normalizedOptions = sanitizeReplyOptions(data.options);
    const responseText = String(data.text || data.response || "");
    const hasRestarted = textLooksLikeAiReintro(responseText) ||
        optionsLookTopLevel(normalizedOptions);
    if (!hasRestarted)
        return;
    const forced = buildStarterLaneResponse(selectedLane);
    data.intent = forced.intent;
    data.ui_action = forced.ui_action;
    data.action = forced.ui_action;
    data.text = forced.text;
    data.response = forced.text;
    data.options = forced.options;
    data.handoff_started = false;
    data.handoff_id = undefined;
    data.showNameInput = undefined;
    data.showEmailInput = undefined;
    data.showPhoneInput = undefined;
    data.showReasonInput = undefined;
    data.showDescriptionInput = undefined;
}
function enforcePostGreetingUiPolicy(message, data) {
    const eventType = String(message.event_type || "").trim().toLowerCase();
    if (eventType !== "post_greeting_user_message")
        return;
    const selectedLane = String(message.selected_lane || "").trim().toLowerCase();
    if (selectedLane)
        return;
    const text = String(message.text || "").trim().toLowerCase();
    const compact = text.replace(/[!?.]/g, "").trim();
    const greetingLike = compact.length <= 24 &&
        /^(hi|hello|hey|yo|ola|olá|bom dia|boa tarde|boa noite|good morning|good afternoon|good evening|test|help)$/.test(compact);
    if (!greetingLike) {
        return;
    }
    data.text = "Hi - happy to help. Tell me what you need help with, and I will guide you.";
    data.response = data.text;
    data.intent = "support";
    data.ui_action = "free_text_reply";
    data.action = "free_text_reply";
    data.options = undefined;
    data.showNameInput = undefined;
    data.showEmailInput = undefined;
    data.showPhoneInput = undefined;
    data.showReasonInput = undefined;
    data.showDescriptionInput = undefined;
}
function enforceExplicitHandoffGuard(message, data) {
    if (isExplicitHandoffRequest(message))
        return;
    if (isExplicitDemoCaptureRequest(message))
        return;
    const eventType = String(message.event_type || "").trim().toLowerCase();
    const phaseAtRequest = String(message.phase_at_request || "").trim().toLowerCase();
    const isStructuredSelection = eventType === "starter_topic_selected" ||
        eventType === "triage_option_selected" ||
        isStarterSelectionMessage(message);
    const selectedLane = String(message.selected_lane || "").trim().toLowerCase();
    const hasSelectedSubtopic = Boolean(String(message.selected_subtopic || "").trim());
    const earlyLaneTextTurn = Boolean(selectedLane) &&
        !hasSelectedSubtopic &&
        (phaseAtRequest === "lane_selected" || phaseAtRequest === "triage_top_level");
    if (!isStructuredSelection && !earlyLaneTextTurn)
        return;
    const uiAction = normalizeUiAction(data.ui_action || data.action, data.intent);
    const looksLikeHandoff = Boolean(data.handoff_started) || HANDOFF_UI_ACTIONS.has(uiAction);
    if (!looksLikeHandoff)
        return;
    const laneHint = String(selectedLane || message.intent || "support").trim().toLowerCase();
    const safeIntent = laneHint === "sales" ? "sales" : "support";
    data.handoff_started = false;
    data.handoff_id = undefined;
    data.intent = safeIntent;
    data.ui_action = "offer_choices";
    data.action = "offer_choices";
    data.text = "Got it - I can help with that. What would you like to do next?";
    data.response = data.text;
    data.options = buildClarifyOptions(safeIntent);
    data.showNameInput = undefined;
    data.showEmailInput = undefined;
    data.showPhoneInput = undefined;
    data.showReasonInput = undefined;
    data.showDescriptionInput = undefined;
}
function enforceNoCaptureFormsDuringActiveLane(message, data) {
    if (isExplicitHandoffRequest(message))
        return;
    if (isExplicitDemoCaptureRequest(message))
        return;
    const phaseAtRequest = String(message.phase_at_request || "").trim().toLowerCase();
    if (phaseAtRequest !== "active_ai")
        return;
    const selectedLane = String(message.selected_lane || "").trim().toLowerCase();
    if (!selectedLane)
        return;
    const uiAction = normalizeUiAction(data.ui_action || data.action, data.intent);
    const captureLikeActions = new Set([
        "ask_email",
        "ask_phone",
        "ask_name",
        "ask_reason",
        "collect_description",
        "show_handoff_form",
        "confirm_handoff",
        "handoff_waiting"
    ]);
    if (!captureLikeActions.has(uiAction))
        return;
    const fallbackText = String(data.text || data.response || "").trim() ||
        "I can help with that here. Tell me a bit more so I can guide you.";
    data.handoff_started = false;
    data.handoff_id = undefined;
    data.ui_action = "free_text_reply";
    data.action = "free_text_reply";
    data.text = fallbackText;
    data.response = fallbackText;
    if (!data.intent) {
        data.intent = selectedLane === "sales" ? "sales" : selectedLane === "billing" ? "billing" : "support";
    }
    data.options = undefined;
    data.showNameInput = undefined;
    data.showEmailInput = undefined;
    data.showPhoneInput = undefined;
    data.showReasonInput = undefined;
    data.showDescriptionInput = undefined;
    data.emailRequired = undefined;
    data.phoneRequired = undefined;
    data.reasonRequired = undefined;
    data.descriptionRequired = undefined;
    data.reasonOptions = undefined;
    data.privacyNote = undefined;
}
async function addMessageToSession(widgetId, sessionId, messageData) {
    const stripUndefinedDeep = (value) => {
        if (Array.isArray(value)) {
            return value.map((entry) => stripUndefinedDeep(entry)).filter((entry) => entry !== undefined);
        }
        if (value && typeof value === "object") {
            const cleaned = {};
            for (const [key, entry] of Object.entries(value)) {
                const normalized = stripUndefinedDeep(entry);
                if (normalized !== undefined) {
                    cleaned[key] = normalized;
                }
            }
            return cleaned;
        }
        return value === undefined ? undefined : value;
    };
    if (messageData?.sender === "ai_agent") {
        if (!messageData.ui_action) {
            messageData.ui_action = normalizeUiAction(messageData.action, messageData.intent);
        }
        if (!messageData.action) {
            messageData.action = messageData.ui_action;
        }
        const normalizedOptions = sanitizeReplyOptions(messageData.options);
        if (CHOICE_UI_ACTIONS.has(messageData.ui_action)) {
            messageData.options = normalizedOptions || defaultOptionsForUiAction(messageData.ui_action, String(messageData.intent || "").toLowerCase());
        }
        else {
            delete messageData.options;
        }
        const ownershipCheck = await canAiWriteReplyForSession({ widgetId, sessionId });
        if (!ownershipCheck.allowed) {
            v2_1.logger.info("Skipping AI message write because ownership changed", {
                widgetId,
                sessionId,
                reason: ownershipCheck.reason
            });
            return { skipped: true, reason: ownershipCheck.reason };
        }
    }
    const sessionRef = getRtdb().ref(`/widget_sessions/${widgetId}/${sessionId}`);
    const sanitizedMessageData = stripUndefinedDeep(messageData);
    await sessionRef.child("messages").push({
        timestamp: { ".sv": "timestamp" },
        ...sanitizedMessageData,
    });
    return { skipped: false };
}
async function canAiWriteReplyForSession(params) {
    const { widgetId, sessionId } = params;
    const sessionSnapshot = await getRtdb().ref(`/widget_sessions/${widgetId}/${sessionId}`).once("value");
    if (!sessionSnapshot.exists()) {
        return { allowed: false, reason: "session_not_found" };
    }
    const sessionData = sessionSnapshot.val() || {};
    const canonical = (0, lifecycle_contract_1.normalizeCanonicalSessionState)(sessionData);
    if (canonical.status === "resolved") {
        return { allowed: false, reason: "resolved" };
    }
    if (canonical.ownerType !== "ai") {
        return { allowed: false, reason: `owner_${canonical.ownerType}` };
    }
    if (canonical.aiPaused === true) {
        return { allowed: false, reason: "ai_paused" };
    }
    const handoffPending = canonical.status === "waiting_on_team" ||
        canonical.handoverState === "queued_for_human";
    if (handoffPending) {
        return { allowed: false, reason: "handoff_pending" };
    }
    return { allowed: true, reason: "ok" };
}
async function getWidgetContext(widgetId) {
    const normalizeFirstResponderMode = (value) => {
        const normalized = String(value || "").trim().toLowerCase();
        if (normalized === "ai" || normalized === "ai_first")
            return "ai_first";
        if (normalized === "hybrid")
            return "hybrid";
        return "human";
    };
    const deriveTeamIdFromWidgetId = (id) => {
        const prefix = "primary_widget_";
        if (typeof id !== "string" || !id.startsWith(prefix))
            return null;
        const derived = id.slice(prefix.length).trim();
        return derived.length > 0 ? derived : null;
    };
    const widgetDoc = await firestore.collection("widgets").doc(widgetId).get();
    if (!widgetDoc.exists) {
        const derivedTeamId = deriveTeamIdFromWidgetId(widgetId);
        return {
            teamId: derivedTeamId,
            firstResponder: "human",
            aiState: "off",
            routingAllowsAI: false,
            agentId: null
        };
    }
    const widgetData = widgetDoc.data() || {};
    const teamId = widgetData.teamId || widgetData.base?.teamId || deriveTeamIdFromWidgetId(widgetId);
    const routing = widgetData?.routing || {};
    const firstResponder = normalizeFirstResponderMode(routing.firstResponder || "human");
    const aiState = String(routing.aiState || "off").toLowerCase();
    const routingAllowsAI = (firstResponder === "ai_first" || firstResponder === "hybrid") &&
        aiState !== "off";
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
    if (!REALTIME_VOICE_ENABLED) {
        res.status(503).json({ error: "Realtime voice is disabled" });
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
    if (!REALTIME_VOICE_ENABLED) {
        res.status(503).json({ error: "Realtime voice is disabled" });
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
    if (!REALTIME_VOICE_ENABLED) {
        res.status(503).json({ error: "Realtime voice is disabled" });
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
        if (!sessionData.teamId) {
            const widgetContext = await getWidgetContext(widgetId);
            if (widgetContext.teamId) {
                updates.teamId = widgetContext.teamId;
            }
            else {
                v2_1.logger.warn("Widget session created without teamId and widget has no teamId", {
                    widgetId,
                    sessionId
                });
            }
        }
    }
    catch (error) {
        v2_1.logger.error("Failed to initialize widget session metadata", {
            widgetId,
            sessionId,
            error: error?.message || error
        });
    }
    if (Object.keys(updates).length) {
        await getRtdb().ref(`/widget_sessions/${widgetId}/${sessionId}`).update(updates).catch((error) => {
            v2_1.logger.warn("Failed to update session metadata", { widgetId, sessionId, error: error?.message || error });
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
    v2_1.logger.info("Visitor message metadata", {
        widgetId,
        sessionId,
        messageId,
        eventType: message.event_type || null,
        selectedLane: message.selected_lane || null,
        selectedSubtopic: message.selected_subtopic || null,
        optionValue: message.optionValue || null,
        requestId: message.request_id || null,
        phaseAtRequest: message.phase_at_request || null
    });
    const sourceMessageRef = getRtdb().ref(`/widget_sessions/${widgetId}/${sessionId}/messages/${messageId}`);
    const sourceMessageSnapshot = await sourceMessageRef.once("value");
    const latestSourceMessage = (sourceMessageSnapshot.val() || {});
    if (latestSourceMessage.aiProcessed === true || String(latestSourceMessage.processedBy || "").startsWith("ai")) {
        v2_1.logger.info("Skipping duplicate AI processing after live source-message recheck", {
            widgetId,
            sessionId,
            messageId,
            processedBy: latestSourceMessage.processedBy || null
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
    const canonicalSession = (0, lifecycle_contract_1.normalizeCanonicalSessionState)(sessionData);
    const sessionStatus = canonicalSession.status;
    const sessionOwnerType = canonicalSession.ownerType;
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
    const humanConnected = sessionOwnerType === "agent" || !!sessionData?.agentConnectedAt;
    if (humanConnected) {
        v2_1.logger.info("Skipping AI response because a human agent is connected", {
            widgetId,
            sessionId,
            status: sessionStatus
        });
        return;
    }
    const pendingHumanHandoff = sessionOwnerType === "queue" ||
        sessionStatus === "waiting_on_team" ||
        canonicalSession.handoverState === "queued_for_human" ||
        (canonicalSession.handoverState === "requested" && sessionOwnerType !== "ai");
    if (pendingHumanHandoff) {
        v2_1.logger.info("Skipping AI response because AI is disabled after handoff", {
            widgetId,
            sessionId,
            status: sessionStatus
        });
        return;
    }
    const opsAiMode = String(teamData?.opsControls?.aiMode || "normal").toLowerCase();
    if (opsAiMode === "disabled" || opsAiMode === "degraded" || opsAiMode === "handoff_only") {
        const sessionRef = getRtdb().ref(`/widget_sessions/${widgetId}/${sessionId}`);
        if (opsAiMode === "handoff_only") {
            await applyAiBudgetDegrade(widgetId, sessionId, messageId, "handoff");
            return;
        }
        const noticeFlag = opsAiMode === "disabled" ? "opsDisabledNoticeAt" : "opsDegradedNoticeAt";
        if (!sessionData?.[noticeFlag]) {
            await sessionRef.update({
                [noticeFlag]: { ".sv": "timestamp" }
            });
            const noticeWrite = await addMessageToSession(widgetId, sessionId, {
                isUser: false,
                sender: "ai_agent",
                text: opsAiMode === "disabled"
                    ? "AI is temporarily disabled for this workspace. A human agent will respond as soon as possible."
                    : "AI is currently in degraded mode. Please try again shortly, or request a human agent."
            });
            if (noticeWrite.skipped) {
                v2_1.logger.info("Skipped ops-mode AI notice due to ownership recheck", {
                    widgetId,
                    sessionId,
                    reason: noticeWrite.reason
                });
            }
        }
        await getRtdb()
            .ref(`/widget_sessions/${widgetId}/${sessionId}/messages/${messageId}`)
            .update({
            aiProcessed: true,
            processedBy: "ai",
            processedAt: { ".sv": "timestamp" }
        });
        return;
    }
    const planType = teamData?.planType;
    const billingStatus = teamData?.subscriptionStatus;
    const billingBlocked = billingStatus === "past_due" || billingStatus === "unpaid";
    const isTrialing = billingStatus === "trialing";
    const isActive = billingStatus === "active";
    // planType is intended paid plan, not entitlement source of truth
    const hasPaidAIPlan = (0, plan_normalization_1.hasAiIncludedPlan)(planType);
    const aiEntitled = (isTrialing || (hasPaidAIPlan && isActive)) && !billingBlocked;
    const isTestState = widgetContext.aiState === "test";
    const sessionAllowsTest = sessionData?.mode === "preview" ||
        sessionData?.aiTest === true ||
        sessionData?.testMode === true;
    const testAllowed = !isTestState || sessionAllowsTest;
    const hybridAllows = widgetContext.firstResponder !== "hybrid" ||
        sessionData?.allowAIAtCreation === true;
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
    if (hasRecentOperationalAction(sessionData) && isShortOperationalThanks(message.text)) {
        await addMessageToSession(widgetId, sessionId, {
            isUser: false,
            sender: "ai_agent",
            text: "You’re welcome — is there anything else I can help with?",
            intent: "general",
            action: "free_text_reply",
            ui_action: "free_text_reply",
            event_type: "ai_response",
            for_message_id: messageId,
            request_id: message.request_id,
            processedBy: "ai",
        });
        await getRtdb()
            .ref(`/widget_sessions/${widgetId}/${sessionId}/messages/${messageId}`)
            .update({
            aiProcessed: true,
            processedBy: "ai",
            processedAt: { ".sv": "timestamp" }
        });
        return;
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
        ui_action: message.ui_action,
        optionValue: message.optionValue,
        event_type: message.event_type,
        selected_lane: message.selected_lane,
        selected_subtopic: message.selected_subtopic,
        request_id: message.request_id,
        for_message_id: message.for_message_id,
        phase_at_request: message.phase_at_request,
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
        isTriggerMessage: message.isTriggerMessage === true,
        triggerType: message.triggerType,
    };
    const starterTopicSelected = isStarterTopicSelectedEvent(message);
    let data;
    try {
        const responseData = await makeHttpRequest(FASTAPI_URL, payload, apiSecret);
        if (!responseData || typeof responseData !== "object") {
            throw new Error("FastAPI returned invalid response payload");
        }
        if (starterTopicSelected &&
            typeof responseData.text !== "string" &&
            typeof responseData.response !== "string" &&
            typeof responseData.action !== "string" &&
            typeof responseData.ui_action !== "string" &&
            !Array.isArray(responseData.options)) {
            throw new Error("FastAPI returned invalid response contract for starter selection");
        }
        data = responseData;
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
        if (starterTopicSelected) {
            v2_1.logger.warn("FastAPI failed for starter topic selection, writing deterministic lane fallback", {
                widgetId,
                sessionId,
                messageId,
                error: err?.message || err
            });
            await writeStarterLaneFollowupFallback({
                widgetId,
                sessionId,
                messageId,
                message,
                reason: "fastapi_failure"
            });
            return;
        }
        throw err;
    }
    const sanitizedSources = sanitizeSources(data.sources);
    applyDeterministicUiContract(data);
    enforceStarterSelectionUiPolicy(message, data);
    enforcePostGreetingUiPolicy(message, data);
    enforceExplicitHandoffGuard(message, data);
    enforceNoCaptureFormsDuringActiveLane(message, data);
    enforceLaneContinuationUiPolicy(message, data);
    enforceExplicitHandoffCapture(message, data, sessionData, teamData);
    enforceTechnicalIssueCapture(message, data);
    const actionKey = (data.ui_action || data.action || "").toLowerCase();
    const intentKey = (data.intent || "").toLowerCase();
    const noSourceOkActions = new Set([
        "show_handoff_form",
        "confirm_handoff",
        "handoff_waiting",
        "offer_times",
        "offer_choices",
        "ask_email",
        "ask_name",
        "ask_phone",
        "ask_reason",
        "collect_description",
        "confirm_resolution",
        "resolved_state"
    ]);
    const noSourceOkIntents = new Set(["book_demo", "sales", "handoff"]);
    const allowNoSources = noSourceOkActions.has(actionKey) ||
        noSourceOkIntents.has(intentKey) ||
        data.showNameInput ||
        data.showEmailInput ||
        data.showPhoneInput ||
        data.showReasonInput ||
        data.showDescriptionInput;
    if (actionKey === "offer_choices" && (!data.options || data.options.length === 0)) {
        data.options = buildClarifyOptions(intentKey);
    }
    v2_1.logger.info("AI response received from Cloud Run", {
        widgetId,
        sessionId,
        messageId,
        handoffStarted: Boolean(data.handoff_started),
        intent: data.intent || null,
        action: data.action || null,
        uiAction: data.ui_action || null,
        responseLength: typeof data.response === "string" ? data.response.length : 0,
        sourceCount: sanitizedSources.length
    });
    const inboundIntentKey = String(message.intent || "").toLowerCase();
    const supportNoSourceFallback = !data.handoff_started &&
        sanitizedSources.length === 0 &&
        !allowNoSources &&
        (intentKey === "support" || inboundIntentKey === "support");
    if (supportNoSourceFallback) {
        data.response =
            "I want to make sure I’m accurate. Can you share a bit more detail about your question?";
        data.text = data.response;
        data.intent = "support";
        data.ui_action = "offer_choices";
        data.action = "offer_choices";
        data.options = buildClarifyOptions("support");
        data.showNameInput = undefined;
        data.showEmailInput = undefined;
        data.showPhoneInput = undefined;
        data.showReasonInput = undefined;
        data.showDescriptionInput = undefined;
    }
    const postLlmOwnership = await canAiWriteReplyForSession({ widgetId, sessionId });
    if (!postLlmOwnership.allowed) {
        v2_1.logger.info("Skipping AI write after post-LLM ownership recheck", {
            widgetId,
            sessionId,
            messageId,
            reason: postLlmOwnership.reason
        });
        await getRtdb()
            .ref(`/widget_sessions/${widgetId}/${sessionId}/messages/${messageId}`)
            .update({
            aiProcessed: true,
            processedBy: "ai_skipped_owner_recheck",
            aiSkipReason: postLlmOwnership.reason,
            processedAt: { ".sv": "timestamp" }
        });
        return;
    }
    // Mark the user message as processed to make this trigger idempotent
    await getRtdb()
        .ref(`/widget_sessions/${widgetId}/${sessionId}/messages/${messageId}`)
        .update({
        aiProcessed: true,
        processedBy: "ai",
        processedAt: { ".sv": "timestamp" }
    });
    const finalWrite = await addMessageToSession(widgetId, sessionId, {
        isUser: false,
        sender: "ai_agent",
        text: data.text || data.response,
        agent_name: data.agent_name || "Assistant",
        intent_detected: data.intent_detected,
        response_time_ms: data.response_time_ms,
        knowledge_sources: sanitizedSources.length || data.knowledge_sources || 0,
        search_strategy: data.search_strategy,
        handoff_started: data.handoff_started || false,
        handoff_id: data.handoff_id,
        trust_state: data.trust_state,
        sources: sanitizedSources,
        intent: data.intent,
        ui_action: data.ui_action,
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
        event_type: "ai_response",
        selected_lane: message.selected_lane,
        selected_subtopic: message.selected_subtopic,
        request_id: message.request_id,
        for_message_id: messageId,
        phase_at_request: message.phase_at_request,
    });
    if (finalWrite.skipped) {
        v2_1.logger.info("Skipping final AI message write after pre-write ownership recheck", {
            widgetId,
            sessionId,
            messageId,
            reason: finalWrite.reason || "owner_changed_before_write"
        });
        await getRtdb()
            .ref(`/widget_sessions/${widgetId}/${sessionId}/messages/${messageId}`)
            .update({
            processedBy: "ai_skipped_owner_recheck",
            aiSkipReason: finalWrite.reason || "owner_changed_before_write",
            processedAt: { ".sv": "timestamp" }
        });
        return;
    }
    if (teamId) {
        try {
            // Resolution billing is tracked separately from message generation.
            await (0, usage_1.incrementDailyUsage)(teamId, { aiRequests: 1 });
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