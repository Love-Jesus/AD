import { onValueCreated } from "firebase-functions/v2/database";
import { onRequest } from "firebase-functions/v2/https";
import { logger } from "firebase-functions/v2";
import { defineSecret } from "firebase-functions/params";

import { getApps, initializeApp } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import * as crypto from "crypto";
import { incrementTeamUsage, incrementDailyUsage } from "./services/usage";
import { writeOpsEvent } from "./ops-events";
import { verifyWidgetHttpAppCheck } from "./services/widget/appCheck";

if (!getApps().length) {
  initializeApp();
}
let databaseInstance: ReturnType<typeof getDatabase> | null = null;
const getRtdb = () => {
  if (!databaseInstance) {
    databaseInstance = getDatabase();
  }
  return databaseInstance;
};
const firestore = getFirestore();

// ✅ Secret
const API_SECRET = defineSecret("API_SECRET");

// Env
const FASTAPI_URL =
  process.env.FASTAPI_URL ||
  "https://adealo-ai-agent-496668539325.us-central1.run.app/process-message";
const FASTAPI_REALTIME_BASE =
  process.env.FASTAPI_REALTIME_URL ||
  FASTAPI_URL.replace(/\/process-message(?:\/.*)?$/, "");

const REALTIME_CLIENT_SECRET_PATH = "/realtime/client-secret";
const REALTIME_CONTROL_PATH = "/realtime/control";

const REQUEST_TIMEOUT = parseInt(process.env.REQUEST_TIMEOUT || "60000", 10);
const WIDGET_SESSION_TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7;
const REALTIME_RATE_LIMIT_WINDOW_MS = 60 * 1000;
// 60 req/min normal + 20 burst
const REALTIME_RATE_LIMIT_MAX = 80;

function base64UrlEncode(value: string): string {
  return Buffer.from(value, "utf8")
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(value: string): string {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const padLength = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + "=".repeat(padLength), "base64").toString("utf8");
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (!a || !b) return false;
  const aBuf = Buffer.from(a, "hex");
  const bBuf = Buffer.from(b, "hex");
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function stripPort(ip: string): string {
  if (!ip) return "";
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

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".");
  if (parts.length !== 4) return false;
  const [a, b] = parts.map((p) => parseInt(p, 10));
  if ([a, b].some((n) => Number.isNaN(n))) return false;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === "::1") return true;
  // fc00::/7
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true;
  return false;
}

function normalizeIp(value?: string | null): string {
  if (!value) return "";
  const trimmed = String(value).trim();
  if (!trimmed) return "";
  const stripped = stripPort(trimmed);
  const ipv4 = stripped.startsWith("::ffff:") ? stripped.slice(7) : stripped;
  return ipv4;
}

function isPrivateIp(value?: string | null): boolean {
  if (!value) return false;
  const ip = normalizeIp(value);
  if (!ip) return false;
  if (ip.includes(".")) return isPrivateIpv4(ip);
  if (ip.includes(":")) return isPrivateIpv6(ip);
  return false;
}

function buildFallbackIp(req: any): string {
  const userAgent = (req.headers?.["user-agent"] || "").toString();
  const seed = userAgent || "unknown";
  const hash = crypto.createHash("sha256").update(seed).digest("hex").slice(0, 16);
  return `unknown:${hash}`;
}

function getRequestIp(req: any): string {
  const realIp = normalizeIp(req.headers?.["x-real-ip"]);
  if (realIp && !isPrivateIp(realIp)) return realIp;

  const forwarded = (req.headers?.["x-forwarded-for"] || "").toString();
  if (forwarded) {
    const first = forwarded
      .split(",")
      .map((part: string) => normalizeIp(part))
      .find((ip: string) => ip && !isPrivateIp(ip));
    if (first) return first;
  }

  const reqIp = normalizeIp(req.ip);
  if (reqIp) return reqIp;

  const remote = normalizeIp(req.socket?.remoteAddress);
  if (remote) return remote;

  return buildFallbackIp(req);
}

function buildWidgetSessionToken(widgetId: string, sessionId: string, expiresAtMs: number): string {
  const apiSecret = getApiSecretValue();
  if (!apiSecret) {
    throw new Error("API_SECRET is not configured");
  }
  const payload = base64UrlEncode(
    JSON.stringify({
      w: widgetId,
      s: sessionId,
      e: Math.floor(expiresAtMs / 1000)
    })
  );
  const signature = crypto.createHmac("sha256", apiSecret).update(payload, "utf8").digest("hex");
  return `${payload}.${signature}`;
}

function verifyWidgetSessionToken(
  token: string,
  widgetId: string,
  sessionId: string
): { valid: boolean; reason?: string; exp?: number } {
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
    const decoded = JSON.parse(base64UrlDecode(payload)) as { w?: string; s?: string; e?: number };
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
  } catch (error) {
    return { valid: false, reason: "Invalid token payload" };
  }
}

function getWidgetTokenFromRequest(req: any): string | null {
  const header = req.headers?.["x-widget-token"] || req.headers?.["X-Widget-Token"];
  if (typeof header === "string" && header.trim()) {
    return header.trim();
  }
  return null;
}

async function enforceRateLimit(params: {
  widgetId: string;
  ip: string;
  action: string;
}): Promise<boolean> {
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
          updatedAt: FieldValue.serverTimestamp(),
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
          updatedAt: FieldValue.serverTimestamp(),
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
        updatedAt: FieldValue.serverTimestamp()
      });
    });
    return true;
  } catch (error: any) {
    if (error?.message === "rate_limit_exceeded") {
      return false;
    }
    logger.warn("Rate limit error", { widgetId, ip, action, error: error?.message || error });
    return false;
  }
}

async function ensureSessionOwnershipRecord(
  widgetId: string,
  sessionId: string,
  sessionData: any
): Promise<void> {
  if (!widgetId || !sessionId) return;
  const visitorUid = sessionData?.visitorUid;
  if (!visitorUid) return;
  const teamId = sessionData?.teamId || null;
  const docId = `${widgetId}_${sessionId}`;
  await firestore
    .collection("widgetSessionOwners")
    .doc(docId)
    .set(
      {
        widgetId,
        sessionId,
        visitorUid,
        teamId,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    )
    .catch((error) => {
      logger.warn("Failed to update widgetSessionOwners", {
        widgetId,
        sessionId,
        error: error?.message || error
      });
    });
}

async function validateWidgetSessionRequest(
  req: any,
  widgetId: string,
  sessionId: string
): Promise<{ ok: boolean; status: number; error?: string; teamId?: string; sessionData?: any }> {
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

interface ProcessMessageRequest {
  widget_id: string;
  session_id: string;
  message_id: string;
  message: string;
  user_id: string;
  conversation_id: string;
  agent_id?: string;
  intent?: string;
  action?: string;
  optionValue?: string;
  user_timezone?: string;
  user_tz_offset_min?: number;
  page_url?: string;
  page_title?: string;
  referrer?: string;
  locale?: string;
  user_agent?: string;
  viewport_width?: number;
  viewport_height?: number;
  device_type?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  gclid?: string;
  fbclid?: string;
}

interface AIResponse {
  response: string;
  agent_name: string;
  intent_detected: string | null;
  knowledge_sources: number;
  search_strategy: string;
  response_time_ms: number;
  handoff_started: boolean;
  handoff_id?: string;
  booked?: boolean;
  meeting_time_iso?: string;
  event_id?: string;
  lead_created?: boolean;
  lead_id?: string;
  rag_documents?: Array<Record<string, any>>;
  sources?: Array<{ title: string; url: string; type?: string }>;
  intent?: string;
  action?: string;
  options?: Array<{ label: string; value: string }>;
  showNameInput?: boolean;
  showEmailInput?: boolean;
  showPhoneInput?: boolean;
  showReasonInput?: boolean;
  showDescriptionInput?: boolean;
  emailRequired?: boolean;
  phoneRequired?: boolean;
  reasonRequired?: boolean;
  descriptionRequired?: boolean;
  reasonOptions?: string[];
  privacyNote?: string;
}

interface RealtimeClientSecretParams {
  widget_id: string;
  session_id: string;
  voice?: string;
  model?: string;
  prompt_id?: string;
  prompt_version?: string;
  prompt_vars?: Record<string, unknown>;
}

function sanitizeSources(
  sources: Array<{ title?: string; url?: string; type?: string }> | undefined
): Array<{ title: string; url: string; type?: string }> {
  if (!Array.isArray(sources)) return [];
  const seen = new Set<string>();
  const cleaned: Array<{ title: string; url: string; type?: string }> = [];
  for (const s of sources) {
    const title = (s?.title || "").trim();
    const url = (s?.url || "").trim();
    if (!title || !url) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    cleaned.push({ title, url, type: s?.type });
    if (cleaned.length >= 3) break;
  }
  return cleaned;
}

interface RealtimeClientSecretResponse {
  value: string;
  raw?: any;
  expires_in?: number;
  agent_name?: string;
  team_id?: string;
}

interface RealtimeControlAuthPayload {
  type: "auth";
  widget_id: string;
  session_id: string;
  "x-timestamp": string;
  "x-hmac-signature": string;
}

interface RealtimeClientSecretHttpRequest {
  widgetId?: string;
  widget_id?: string;
  sessionId?: string;
  session_id?: string;
  voice?: string;
  model?: string;
  prompt_id?: string;
  prompt_version?: string;
  prompt_vars?: Record<string, unknown>;
  promptId?: string;
  promptVersion?: string;
  promptVars?: Record<string, unknown>;
  voiceConfig?: {
    voice?: string;
    model?: string;
    prompt_id?: string;
    prompt_version?: string;
    prompt_vars?: Record<string, unknown>;
    promptId?: string;
    promptVersion?: string;
    promptVars?: Record<string, unknown>;
  };
}

async function isAiBudgetExceeded(teamId: string, teamData: any): Promise<boolean> {
  if (!teamId) return false;
  const limits = teamData?.aiUsageLimits || {};
  if (limits.enabled !== true) return false;

  const dailyRequestLimit = Number(limits.dailyRequestLimit || 0);
  const dailyTokenLimit = Number(limits.dailyTokenLimit || 0);

  if (dailyRequestLimit <= 0 && dailyTokenLimit <= 0) return false;

  const now = new Date();
  const dateKey = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}${String(
    now.getUTCDate()
  ).padStart(2, "0")}`;
  const usageSnap = await firestore.collection("teamUsageDaily").doc(`${teamId}_${dateKey}`).get();
  if (!usageSnap.exists) return false;

  const usage = usageSnap.data() || {};
  const aiRequests = Number(usage.aiRequests || 0);
  const aiTokens = Number(usage.aiTokens || 0);

  if (dailyRequestLimit > 0 && aiRequests >= dailyRequestLimit) return true;
  if (dailyTokenLimit > 0 && aiTokens >= dailyTokenLimit) return true;

  return false;
}

async function applyAiBudgetDegrade(
  widgetId: string,
  sessionId: string,
  messageId: string,
  action: "handoff" | "message" = "handoff"
) {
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
    text:
      action === "handoff"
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

interface RealtimeControlAuthHttpRequest {
  widgetId?: string;
  widget_id?: string;
  sessionId?: string;
  session_id?: string;
}

interface MessageData {
  isUser: boolean;
  text: string;
  timestamp: any;
  visitorUid?: string;
  userId?: string;
  aiProcessed?: boolean;
  processedBy?: string;
  processedAt?: any;
  intent?: string;
  action?: string;
  optionValue?: string;
  user_timezone?: string;
  user_tz_offset_min?: number;
  page_url?: string;
  page_title?: string;
  referrer?: string;
  locale?: string;
  user_agent?: string;
  viewport_width?: number;
  viewport_height?: number;
  device_type?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  gclid?: string;
  fbclid?: string;
}

async function addMessageToSession(widgetId: string, sessionId: string, messageData: any) {
  const sessionRef = getRtdb().ref(`/widget_sessions/${widgetId}/${sessionId}`);
  await sessionRef.child("messages").push({
    timestamp: { ".sv": "timestamp" },
    ...messageData,
  });
}

async function getWidgetContext(widgetId: string): Promise<{
  teamId: string | null;
  firstResponder: string;
  aiState: string;
  routingAllowsAI: boolean;
  agentId: string | null;
}> {
  const widgetDoc = await firestore.collection("widgets").doc(widgetId).get();
  if (!widgetDoc.exists) {
    return { teamId: null, firstResponder: "human", aiState: "off", routingAllowsAI: false, agentId: null };
  }

  const widgetData = widgetDoc.data() || {};
  const teamId = widgetData.teamId || widgetData.base?.teamId || null;
  const routing = widgetData?.routing || {};
  const firstResponder = routing.firstResponder || "human";
  const aiState = routing.aiState || "off";
  const routingAllowsAI =
    (firstResponder === "ai" || firstResponder === "hybrid") && aiState !== "off";
  const agentId = routing.agentId || widgetData.agentId || widgetData.base?.agentId || null;

  return { teamId, firstResponder, aiState, routingAllowsAI, agentId };
}

async function maybeRecordFirstConversation(
  teamRef: FirebaseFirestore.DocumentReference,
  teamData: any,
  sessionMode?: string
): Promise<void> {
  if (teamData.firstConversationAt) return;
  if (sessionMode === "preview") return;

  await teamRef.update({
    firstConversationAt: FieldValue.serverTimestamp()
  });
}

async function makeSignedPost<T>(url: string, payload: any, apiSecret: string): Promise<T> {
  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("REQUEST_TIMEOUT")), REQUEST_TIMEOUT)
  );

  const headers: Record<string, string> = {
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

  const response: Response = await Promise.race([fetchPromise, timeoutPromise]);

  if (!response.ok) {
    const errorText = await response.text().catch(() => "Unknown error");
    throw new Error(`FastAPI returned ${response.status}: ${response.statusText}. Body: ${errorText}`);
  }

  return (await response.json()) as T;
}

export async function makeHttpRequest(url: string, payload: ProcessMessageRequest, apiSecret: string): Promise<AIResponse> {
  return makeSignedPost<AIResponse>(url, payload, apiSecret);
}

export async function getRealtimeClientSecret(params: RealtimeClientSecretParams): Promise<RealtimeClientSecretResponse> {
  return getRealtimeClientSecretPayload(params);
}

export function getRealtimeControlAuth(widgetId: string, sessionId: string): RealtimeControlAuthPayload {
  return buildRealtimeAuthPayload(widgetId, sessionId);
}

function getApiSecretValue(): string {
  return (API_SECRET.value() || "").trim();
}

function buildRealtimeAuthPayload(widgetId: string, sessionId: string): RealtimeControlAuthPayload {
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

async function getRealtimeClientSecretPayload(params: RealtimeClientSecretParams): Promise<RealtimeClientSecretResponse> {
  const apiSecret = getApiSecretValue();
  if (!apiSecret) {
    throw new Error("API_SECRET is not configured");
  }

  const url = `${FASTAPI_REALTIME_BASE}${REALTIME_CLIENT_SECRET_PATH}`;
  return makeSignedPost<RealtimeClientSecretResponse>(url, params, apiSecret);
}

export const getRealtimeClientSecretHttp = onRequest({ cors: true }, async (req, res) => {
  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }

  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  let body: RealtimeClientSecretHttpRequest = {};
  try {
    body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
  } catch (error) {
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

  if (
    !(await verifyWidgetHttpAppCheck({
      req,
      res,
      isEmulator: Boolean(process.env.FUNCTIONS_EMULATOR),
      teamId: validation.teamId || null,
      widgetId,
      endpoint: "getRealtimeClientSecretHttp",
    }))
  ) {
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
  const payload: RealtimeClientSecretParams = {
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
    logger.info("getRealtimeClientSecretHttp response", {
      hasValue: Boolean(data?.value),
      valueLength: data?.value?.length || 0,
      rawKeys: data?.raw ? Object.keys(data.raw) : []
    });
    res.status(200).json({ ...data, realtime_base_url: FASTAPI_REALTIME_BASE });
  } catch (error: any) {
    logger.error("getRealtimeClientSecretHttp error", { message: error?.message || error });
    res.status(500).json({ error: "Failed to create realtime client secret" });
  }
});

export const getRealtimeControlAuthHttp = onRequest({ cors: true }, async (req, res) => {
  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }

  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  let body: RealtimeControlAuthHttpRequest = {};
  try {
    body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
  } catch (error) {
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

  if (
    !(await verifyWidgetHttpAppCheck({
      req,
      res,
      isEmulator: Boolean(process.env.FUNCTIONS_EMULATOR),
      teamId: validation.teamId || null,
      widgetId,
      endpoint: "getRealtimeControlAuthHttp",
    }))
  ) {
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
  } catch (error: any) {
    logger.error("getRealtimeControlAuthHttp error", { message: error?.message || error });
    res.status(500).json({ error: "Failed to build realtime control auth" });
  }
});

export const realtimeWebrtcProxyHttp = onRequest({ cors: true }, async (req, res) => {
  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }

  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const widgetId = String((req.query.widgetId || req.query.widget_id || "") as string);
  const sessionId = String((req.query.sessionId || req.query.session_id || "") as string);
  if (!widgetId || !sessionId) {
    res.status(400).json({ error: "widgetId and sessionId are required" });
    return;
  }

  const validation = await validateWidgetSessionRequest(req, widgetId, sessionId);
  if (!validation.ok) {
    res.status(validation.status).json({ error: validation.error || "Unauthorized" });
    return;
  }

  if (
    !(await verifyWidgetHttpAppCheck({
      req,
      res,
      isEmulator: Boolean(process.env.FUNCTIONS_EMULATOR),
      teamId: validation.teamId || null,
      widgetId,
      endpoint: "realtimeWebrtcProxyHttp",
    }))
  ) {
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

  const rawBodyBuffer =
    (req as any).rawBody instanceof Buffer
      ? (req as any).rawBody
      : Buffer.from(typeof req.body === "string" ? req.body : "", "utf8");
  const rawBody = rawBodyBuffer.toString("utf8");
  if (!rawBody) {
    res.status(400).json({ error: "Missing SDP body" });
    return;
  }

  const upstreamUrl = new URL(`${FASTAPI_REALTIME_BASE}/api/realtime/webrtc`);
  upstreamUrl.searchParams.set("widget_id", widgetId);
  upstreamUrl.searchParams.set("session_id", sessionId);
  if (voice) upstreamUrl.searchParams.set("voice", voice);
  if (model) upstreamUrl.searchParams.set("model", model);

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
  } catch (error: any) {
    logger.error("realtimeWebrtcProxyHttp error", { message: error?.message || error });
    res.status(502).json({ error: "Failed to proxy realtime SDP" });
  }
});

export const onWidgetSessionCreated = onValueCreated(
  "/widget_sessions/{widgetId}/{sessionId}",
  async (event) => {
    const { widgetId, sessionId } = event.params;
    if (!event.data) return;
    const sessionData = (event.data as any).val ? (event.data as any).val() : (event.data as any)._data || {};
    if (!sessionData) return;

    const updates: Record<string, any> = {};
    try {
      const expiresAt = Date.now() + WIDGET_SESSION_TOKEN_TTL_MS;
      if (!sessionData.sessionToken || !sessionData.sessionTokenExpiresAt) {
        updates.sessionToken = buildWidgetSessionToken(widgetId, sessionId, expiresAt);
        updates.sessionTokenIssuedAt = Date.now();
        updates.sessionTokenExpiresAt = expiresAt;
      }
    } catch (error: any) {
      logger.error("Failed to build widget session token", { widgetId, sessionId, error: error?.message || error });
    }

    if (Object.keys(updates).length) {
      await getRtdb().ref(`/widget_sessions/${widgetId}/${sessionId}`).update(updates).catch((error) => {
        logger.warn("Failed to update session token", { widgetId, sessionId, error: error?.message || error });
      });
    }

    await ensureSessionOwnershipRecord(widgetId, sessionId, { ...sessionData, ...updates });
  }
);

export const onNewMessage = onValueCreated(
  "/widget_sessions/{widgetId}/{sessionId}/messages/{messageId}",
  async (event) => {
    // ✅ This will now be populated in prod because of setGlobalOptions(secrets)
    const apiSecret = (API_SECRET.value() || "").trim();

    logger.info("API_SECRET check", { present: !!apiSecret, len: apiSecret.length });

    const { widgetId, sessionId, messageId } = event.params;

    if (!event.data) return;

    const message = ((event.data as any)._data ?? (event.data as any)) as MessageData;

    if (!message?.isUser) return;
    if (typeof message.text !== "string" || !message.text.trim()) return;
    if (message.aiProcessed === true || message.processedBy === "ai") {
      logger.info("Skipping AI processing for already-processed message", {
        widgetId,
        sessionId,
        messageId
      });
      return;
    }

    const sessionSnapshot = await getRtdb().ref(`/widget_sessions/${widgetId}/${sessionId}`).once("value");
    const sessionData = sessionSnapshot.val() as any;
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
      } catch (error: any) {
        logger.warn("Failed to backfill session token", { widgetId, sessionId, error: error?.message || error });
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

    let teamData: any = null;
    if (teamId) {
      const teamRef = firestore.collection("teams").doc(teamId);
      const teamSnap = await teamRef.get();
      if (teamSnap.exists) {
        teamData = teamSnap.data();
        await maybeRecordFirstConversation(teamRef, teamData, sessionData?.mode);
      }
    }

    const humanConnected =
      sessionStatus === "agent_connected" ||
      sessionStatus === "agent_active" ||
      !!sessionData?.agentConnectedAt;

    if (humanConnected) {
      logger.info("Skipping AI response because a human agent is connected", {
        widgetId,
        sessionId,
        status: sessionStatus
      });
      return;
    }

    if (sessionData?.aiDisabled === true || sessionData?.handoffRequestedAt) {
      logger.info("Skipping AI response because AI is disabled after handoff", {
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
    const sessionAllowsTest =
      sessionData?.mode === "preview" ||
      sessionData?.aiTest === true ||
      sessionData?.testMode === true;
    const testAllowed = !isTestState || sessionAllowsTest;
    const hybridAllows =
      widgetContext.firstResponder !== "hybrid" || sessionData?.allowAI === true;

    if (!widgetContext.routingAllowsAI || !aiEntitled || !testAllowed || !hybridAllows) {
      logger.info("Skipping AI response because AI is disabled", {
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
        logger.warn("AI budget check failed", { teamId, error: err });
        return false;
      });
      if (exceeded) {
        logger.info("AI budget exceeded, applying degrade flow", { teamId, widgetId, sessionId });
        const action = (teamData?.aiUsageLimits?.action || "handoff") as "handoff" | "message";
        await applyAiBudgetDegrade(widgetId, sessionId, messageId, action);
        return;
      }
    }

    const payload: ProcessMessageRequest = {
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

    let data: AIResponse;
    try {
      data = await makeHttpRequest(FASTAPI_URL, payload, apiSecret);
    } catch (err: any) {
      if (teamId) {
        await writeOpsEvent({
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
    const allowNoSources =
      noSourceOkActions.has(actionKey) ||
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
        await incrementTeamUsage(teamId, { aiResolutions: 1 });
        await incrementDailyUsage(teamId, { aiRequests: 1, aiResolutions: 1 });
      } catch (usageError: any) {
        logger.warn("Failed to increment AI usage", {
          teamId,
          error: usageError?.message || usageError
        });
      }
    }
  }
);

// (healthCheck can stay as you had it)
export const healthCheck = onRequest(async (req, res) => {
  res.status(200).json({ ok: true });
});
