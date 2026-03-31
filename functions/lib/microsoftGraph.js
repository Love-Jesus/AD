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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.deleteMicrosoftMessage = exports.markMicrosoftMessageRead = exports.sendMicrosoftMailboxMessage = exports.validateMicrosoftSenderAlias = exports.getMicrosoftConversationMessages = exports.getMicrosoftConversations = exports.testMicrosoftMailbox = exports.createMicrosoftAuthURL = exports.getMicrosoftAuthUrl = void 0;
const https_1 = require("firebase-functions/v2/https");
const params_1 = require("firebase-functions/params");
const v2_1 = require("firebase-functions/v2");
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-admin/firestore");
const node_fetch_1 = __importDefault(require("node-fetch"));
const crypto_1 = __importDefault(require("crypto"));
const ops_events_1 = require("./ops-events");
// Initialize Firebase Admin SDK (if not already initialized)
try {
    admin.initializeApp();
}
catch (error) {
    // App already initialized
}
const db = (0, firestore_1.getFirestore)();
const MICROSOFT_CLIENT_ID = (0, params_1.defineSecret)("MICROSOFT_CLIENT_ID");
const MICROSOFT_CLIENT_SECRET = (0, params_1.defineSecret)("MICROSOFT_CLIENT_SECRET");
const FRONTEND_URL = process.env.FRONTEND_URL || "https://adealo.com";
const FRONTEND_REDIRECT_URL = `${FRONTEND_URL}/oauth-success.html`;
const MS_AUTH_BASE = "https://login.microsoftonline.com/common/oauth2/v2.0";
const GRAPH_BASE = "https://graph.microsoft.com/v1.0";
const STATE_TTL_MS = 10 * 60 * 1000;
const REFRESH_SKEW_MS = 5 * 60 * 1000;
const BASE_MAIL_SCOPES = [
    "User.Read",
    "offline_access",
    "Mail.Read.Shared",
    "Mail.Send.Shared",
    "Mail.ReadWrite.Shared"
];
const CALENDAR_SCOPES = [
    "Calendars.ReadWrite"
];
const EMAIL_SETTINGS_DOC_ID = "default";
const SIGNATURE_MARKER = "<!--adealo-signature-->";
const getMailboxEmailSettingsDocId = (mailboxId) => {
    const normalized = (mailboxId || "").trim();
    if (!normalized)
        return EMAIL_SETTINGS_DOC_ID;
    return `mailbox_${normalized}`;
};
const buildAliasPermissionError = (evaluation) => {
    const reason = evaluation.reason === "send_as_not_granted"
        ? "SEND_AS_DENIED"
        : evaluation.reason === "alias_not_on_mailbox"
            ? "ALIAS_NOT_ALLOWED"
            : "SENDING_IDENTITY_INVALID";
    const action = evaluation.reason === "send_as_not_granted"
        ? "contact_admin"
        : evaluation.reason === "alias_not_on_mailbox"
            ? "add_alias_in_microsoft"
            : "check_mailbox_settings";
    return new https_1.HttpsError("failed-precondition", evaluation.message, {
        reason,
        action,
        alias: evaluation.alias,
        mailboxId: evaluation.mailboxId
    });
};
const mapGraphSendFailure = (error) => {
    const raw = error instanceof Error ? error.message : String(error || "");
    const lower = raw.toLowerCase();
    if (lower.includes("errorsendasdenied") || lower.includes("sendasdenied")) {
        return {
            reason: "SEND_AS_DENIED",
            action: "contact_admin",
            message: "Not allowed by Microsoft. Ask your Microsoft 365 admin to grant Send As permission."
        };
    }
    if (lower.includes("erroraccessdenied") || lower.includes("accessdenied")) {
        return {
            reason: "ACCESS_DENIED",
            action: "reconnect_or_contact_admin",
            message: "Mailbox access is denied by Microsoft. Reconnect Outlook or contact your admin."
        };
    }
    if (lower.includes("errorinvaliduser") || lower.includes("mailboxnotenabledforrestapi")) {
        return {
            reason: "MAILBOX_UNAVAILABLE",
            action: "verify_mailbox",
            message: "Microsoft mailbox is unavailable for sending. Verify mailbox access and try again."
        };
    }
    return {
        reason: "SEND_FAILED_UNKNOWN",
        action: "retry_or_contact_support",
        message: "Microsoft could not send this email right now. Try again or contact support if it persists."
    };
};
const getRedirectUri = (host) => {
    const configured = (process.env.MICROSOFT_REDIRECT_URI || "").trim();
    if (configured) {
        return configured;
    }
    const normalizedHost = (host || "").trim();
    if (process.env.FUNCTIONS_EMULATOR && normalizedHost) {
        const lower = normalizedHost.toLowerCase();
        const protocol = lower.includes("localhost") || lower.startsWith("127.0.0.1")
            ? "http"
            : "https";
        return `${protocol}://${normalizedHost}/createMicrosoftAuthURL`;
    }
    throw new Error("MICROSOFT_REDIRECT_URI is not configured");
};
const toHttpsError = (error) => {
    if (error instanceof https_1.HttpsError)
        return error;
    const message = error instanceof Error ? error.message : String(error);
    const lower = message.toLowerCase();
    if (lower.includes("authentication required")) {
        return new https_1.HttpsError("unauthenticated", message);
    }
    if (lower.includes("not a team member") || lower.includes("not an active team member")) {
        return new https_1.HttpsError("permission-denied", message);
    }
    if (lower.includes("required")) {
        return new https_1.HttpsError("invalid-argument", message);
    }
    if (lower.includes("not found")) {
        return new https_1.HttpsError("not-found", message);
    }
    if (lower.includes("no healthy connection available")) {
        return new https_1.HttpsError("failed-precondition", message);
    }
    return new https_1.HttpsError("internal", message);
};
const withHttpsErrors = (handler) => {
    return async (request) => {
        try {
            return await handler(request);
        }
        catch (error) {
            throw toHttpsError(error);
        }
    };
};
const normalizeMailboxAddress = (value) => (value || "").trim().toLowerCase();
const parseTeamInboxes = (teamData) => {
    const raw = teamData?.teamInboxes;
    if (!Array.isArray(raw))
        return [];
    return raw.filter((item) => Boolean(item?.id) && item?.status !== "invalid");
};
const normalizeMailboxAliases = (values) => Array.from(new Set(values.map((value) => normalizeAlias(value)).filter(Boolean))).sort();
const getMailboxAliasInventory = async (accessToken, connectionId, mailbox) => {
    const graphUserId = mailbox.graphUserId || mailbox.mailboxAddress;
    const data = await graphRequest(accessToken, connectionId, "GET", `/users/${encodeURIComponent(graphUserId)}?$select=id,displayName,mail,userPrincipalName,proxyAddresses`);
    const aliases = [];
    const pushAlias = (value) => {
        const normalized = normalizeAlias(value || "");
        if (normalized && normalized.includes("@"))
            aliases.push(normalized);
    };
    pushAlias(mailbox.mailboxAddress);
    pushAlias(data?.mail);
    pushAlias(data?.userPrincipalName);
    const proxyAddresses = Array.isArray(data?.proxyAddresses) ? data.proxyAddresses : [];
    for (const proxyEntry of proxyAddresses) {
        if (typeof proxyEntry !== "string")
            continue;
        const trimmed = proxyEntry.trim();
        if (!trimmed)
            continue;
        if (!/^smtp:/i.test(trimmed))
            continue;
        pushAlias(trimmed.slice(trimmed.indexOf(":") + 1));
    }
    const normalizedAliases = normalizeMailboxAliases(aliases);
    return {
        aliases: normalizedAliases,
        displayName: (data?.displayName || mailbox.displayName || mailbox.mailboxAddress || "Mailbox").trim(),
        mailboxAddress: normalizeAlias((data?.mail || data?.userPrincipalName || mailbox.mailboxAddress || "").trim()),
        evidence: {
            mail: typeof data?.mail === "string" ? data.mail : null,
            userPrincipalName: typeof data?.userPrincipalName === "string" ? data.userPrincipalName : null,
            proxyAddresses: proxyAddresses.filter((entry) => typeof entry === "string")
        }
    };
};
const evaluateAliasForMailbox = (alias, mailboxId, mailbox, inventory) => {
    const normalizedAlias = normalizeAlias(alias);
    const mailboxAddress = normalizeAlias(inventory.mailboxAddress || mailbox.mailboxAddress);
    const mailboxDisplayName = inventory.displayName || mailbox.displayName || mailbox.mailboxAddress || "Mailbox";
    const mailboxAliases = normalizeMailboxAliases([
        ...inventory.aliases,
        ...(mailbox.mailboxAliases || [])
    ]);
    const sendAsCapable = mailbox.requiredCapabilities?.sendAs === true;
    if (!normalizedAlias) {
        return {
            valid: false,
            reason: "missing_alias",
            message: "Choose a sending address before sending.",
            alias: normalizedAlias,
            mailboxId,
            mailboxAddress,
            mailboxDisplayName,
            mailboxAliases,
            sendAsCapable
        };
    }
    if (!mailboxAliases.includes(normalizedAlias)) {
        return {
            valid: false,
            reason: "alias_not_on_mailbox",
            message: "Not allowed by Microsoft admin settings for this mailbox. Add this address as a mailbox alias in Microsoft 365, then try again.",
            alias: normalizedAlias,
            mailboxId,
            mailboxAddress,
            mailboxDisplayName,
            mailboxAliases,
            sendAsCapable
        };
    }
    // Primary mailbox identity can still be used when Send As is not granted.
    if (normalizedAlias !== mailboxAddress && !sendAsCapable) {
        return {
            valid: false,
            reason: "send_as_not_granted",
            message: "Mailbox access is connected, but sending from this address is not permitted. Ask your Microsoft 365 admin to grant Send As.",
            alias: normalizedAlias,
            mailboxId,
            mailboxAddress,
            mailboxDisplayName,
            mailboxAliases,
            sendAsCapable
        };
    }
    return {
        valid: true,
        reason: "ok",
        message: "Ready to send from this address.",
        alias: normalizedAlias,
        mailboxId,
        mailboxAddress,
        mailboxDisplayName,
        mailboxAliases,
        sendAsCapable
    };
};
const resolveTeamInboxForMailbox = (teamInboxes, mailboxId, mailboxAddress) => {
    if (teamInboxes.length === 0)
        return null;
    const byMailboxId = teamInboxes.find((inbox) => inbox.mailboxId && inbox.mailboxId === mailboxId);
    if (byMailboxId)
        return byMailboxId;
    const normalizedAddress = normalizeMailboxAddress(mailboxAddress);
    if (!normalizedAddress)
        return null;
    return (teamInboxes.find((inbox) => normalizeMailboxAddress(inbox.mailboxAddress) === normalizedAddress) || null);
};
const hashToIndex = (seed, size) => {
    if (size <= 0)
        return -1;
    let hash = 0;
    for (let i = 0; i < seed.length; i += 1) {
        hash = (hash * 31 + seed.charCodeAt(i)) | 0;
    }
    return Math.abs(hash) % size;
};
const getRoundRobinAssignees = async (teamId) => {
    const membersSnap = await db
        .collection("teamMembers")
        .where("teamId", "==", teamId)
        .get();
    return membersSnap.docs
        .filter((docSnap) => {
        const status = (docSnap.data()?.status || "active");
        return status !== "removed" && status !== "invited";
    })
        .map((docSnap) => docSnap.id)
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b));
};
const normalizeOrigin = (value) => {
    if (!value)
        return null;
    try {
        return new URL(value).origin;
    }
    catch {
        return null;
    }
};
const buildFrontendRedirect = (params, openerOrigin) => {
    const url = new URL(FRONTEND_REDIRECT_URL);
    Object.entries(params).forEach(([key, value]) => {
        if (value) {
            url.searchParams.set(key, value);
        }
    });
    if (openerOrigin) {
        url.searchParams.set("origin", openerOrigin);
    }
    return url.toString();
};
const nowMs = () => Date.now();
const isActiveMembershipStatus = (status) => !status || status === "active";
const getTeamAccess = async (uid, teamId) => {
    const [teamSnap, memberDoc] = await Promise.all([
        db.collection("teams").doc(teamId).get(),
        db.collection("teamMembers").doc(uid).get()
    ]);
    const ownerId = String(teamSnap.data()?.ownerId || "").trim();
    const isOwner = ownerId === uid;
    const memberData = memberDoc.data();
    const isMember = Boolean(memberData?.teamId === teamId && isActiveMembershipStatus(memberData?.status));
    const isTeamAdmin = isOwner ||
        (isMember && (memberData?.role === "admin" || String(memberData?.teamOwnerId || "").trim() === uid));
    return { isOwner, isMember, isTeamAdmin };
};
const assertTeamMember = async (uid, teamId) => {
    const access = await getTeamAccess(uid, teamId);
    if (!access.isOwner && !access.isMember) {
        throw new https_1.HttpsError("permission-denied", "Not a team member");
    }
    return access;
};
const assertTeamAdmin = async (uid, teamId) => {
    const access = await getTeamAccess(uid, teamId);
    if (!access.isTeamAdmin) {
        throw new https_1.HttpsError("permission-denied", "Admin access required");
    }
    return access;
};
const loadEmailSettings = async (teamId, mailboxId) => {
    const settingsCollection = db
        .collection("teams")
        .doc(teamId)
        .collection("emailSettings");
    const defaultRef = settingsCollection.doc(EMAIL_SETTINGS_DOC_ID);
    const scopedDocId = getMailboxEmailSettingsDocId(mailboxId);
    if (scopedDocId === EMAIL_SETTINGS_DOC_ID) {
        const snap = await defaultRef.get();
        if (!snap.exists)
            return {};
        return (snap.data() || {});
    }
    const [defaultSnap, scopedSnap] = await Promise.all([
        defaultRef.get(),
        settingsCollection.doc(scopedDocId).get()
    ]);
    const base = defaultSnap.exists ? (defaultSnap.data() || {}) : {};
    const scoped = scopedSnap.exists ? (scopedSnap.data() || {}) : {};
    return {
        ...base,
        ...scoped,
        deliverabilityStatus: {
            ...(base.deliverabilityStatus || {}),
            ...(scoped.deliverabilityStatus || {})
        }
    };
};
const normalizeAlias = (value) => (value || "").trim().toLowerCase();
const ensureSignature = (body, contentType, settings, fallbackName) => {
    const normalizedBody = body || "";
    if (!settings.signatureHtml && !settings.signatureText) {
        const fallback = contentType === "Text" ? `--\n${fallbackName}` : `--<br/>${fallbackName}`;
        if (normalizedBody.includes(SIGNATURE_MARKER))
            return normalizedBody;
        const spacer = contentType === "Text" ? "\n\n" : "<br/><br/>";
        return `${normalizedBody}${spacer}${SIGNATURE_MARKER}${fallback}`;
    }
    const signature = contentType === "Text"
        ? settings.signatureText || (settings.signatureHtml || "").replace(/<[^>]*>/g, "").trim()
        : settings.signatureHtml || (settings.signatureText || "").replace(/\n/g, "<br/>");
    if (!signature)
        return normalizedBody;
    if (normalizedBody.includes(SIGNATURE_MARKER))
        return normalizedBody;
    const spacer = contentType === "Text" ? "\n\n" : "<br/><br/>";
    return `${normalizedBody}${spacer}${SIGNATURE_MARKER}${signature}`;
};
const markConnectionOk = async (connectionId) => {
    await db.collection("connections").doc(connectionId).set({
        status: "ok",
        lastOkAt: firestore_1.FieldValue.serverTimestamp(),
        lastErrorCode: firestore_1.FieldValue.delete()
    }, { merge: true });
};
const markConnectionError = async (connectionId, code, status) => {
    await db.collection("connections").doc(connectionId).set({
        status: status || "error",
        lastErrorCode: code
    }, { merge: true });
};
const refreshMicrosoftAccessToken = async (connectionId, refreshToken, scopes) => {
    const body = new URLSearchParams({
        client_id: MICROSOFT_CLIENT_ID.value(),
        client_secret: MICROSOFT_CLIENT_SECRET.value(),
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        scope: scopes.join(" ")
    });
    const response = await (0, node_fetch_1.default)(`${MS_AUTH_BASE}/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body
    });
    const data = await response.json();
    if (!response.ok) {
        const err = data?.error || "refresh_failed";
        if (err === "invalid_grant") {
            await markConnectionError(connectionId, err, "revoked");
        }
        else {
            await markConnectionError(connectionId, err, "error");
        }
        throw new Error(`Microsoft refresh failed: ${err}`);
    }
    const expiresAt = nowMs() + (data.expires_in || 3600) * 1000;
    await db.collection("connections").doc(connectionId).set({
        access_token: data.access_token,
        refresh_token: data.refresh_token || refreshToken,
        expires_at: expiresAt,
        status: "ok",
        lastOkAt: firestore_1.FieldValue.serverTimestamp(),
        lastTokenRefreshAt: firestore_1.FieldValue.serverTimestamp()
    }, { merge: true });
    return data.access_token;
};
const getValidAccessToken = async (connectionId) => {
    const snap = await db.collection("connections").doc(connectionId).get();
    if (!snap.exists) {
        throw new Error("Connection not found");
    }
    const data = snap.data();
    if (!data?.access_token || !data?.refresh_token) {
        await markConnectionError(connectionId, "missing_tokens", "error");
        throw new Error("Connection missing tokens");
    }
    const expiresAt = data.expires_at || 0;
    if (expiresAt - nowMs() > REFRESH_SKEW_MS) {
        return data.access_token;
    }
    return refreshMicrosoftAccessToken(connectionId, data.refresh_token, data.scopes || BASE_MAIL_SCOPES);
};
const graphRequest = async (accessToken, connectionId, method, path, body) => {
    const response = await (0, node_fetch_1.default)(`${GRAPH_BASE}${path}`, {
        method,
        headers: {
            "Authorization": `Bearer ${accessToken}`,
            "Content-Type": "application/json"
        },
        body: body ? JSON.stringify(body) : undefined
    });
    if (response.status === 204) {
        await markConnectionOk(connectionId);
        return null;
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) {
        const errorCode = data?.error?.code || `http_${response.status}`;
        await markConnectionError(connectionId, errorCode, response.status === 401 ? "expired" : "error");
        throw new Error(`Graph request failed: ${errorCode}`);
    }
    await markConnectionOk(connectionId);
    return data;
};
const resolveMailboxTarget = async (accessToken, connectionId, mailboxAddress) => {
    const data = await graphRequest(accessToken, connectionId, "GET", `/users/${encodeURIComponent(mailboxAddress)}?$select=id,displayName,mail,userPrincipalName`);
    if (!data?.id) {
        throw new Error("Unable to resolve mailbox user id");
    }
    return {
        graphUserId: data.id,
        displayName: data.displayName,
        mailboxAddress: (data.mail || data.userPrincipalName || mailboxAddress)
    };
};
const resolveHealthyConnection = async (connectionIds) => {
    for (const connectionId of connectionIds) {
        try {
            const accessToken = await getValidAccessToken(connectionId);
            return { connectionId, accessToken };
        }
        catch (error) {
            v2_1.logger.warn("Connection failed, trying next", { connectionId, error });
        }
    }
    throw new Error("No healthy connection available");
};
exports.getMicrosoftAuthUrl = (0, https_1.onCall)({
    enforceAppCheck: true,
    cors: true,
    region: "us-central1",
    secrets: [MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET]
}, withHttpsErrors(async (request) => {
    if (!request.auth) {
        throw new Error("Authentication required");
    }
    const { teamId, includeCalendar, mailboxType } = request.data;
    if (!teamId) {
        throw new Error("teamId is required");
    }
    if (mailboxType === "shared") {
        await assertTeamAdmin(request.auth.uid, teamId);
    }
    else {
        await assertTeamMember(request.auth.uid, teamId);
    }
    const scopes = includeCalendar
        ? [...BASE_MAIL_SCOPES, ...CALENDAR_SCOPES]
        : [...BASE_MAIL_SCOPES];
    const stateId = crypto_1.default.randomBytes(16).toString("hex");
    const openerOrigin = normalizeOrigin(request.rawRequest?.headers?.origin);
    await db.collection("oauthStates").doc(stateId).set({
        provider: "microsoft",
        uid: request.auth.uid,
        teamId,
        scopes,
        openerOrigin,
        createdAtMs: nowMs()
    });
    const host = request.rawRequest?.headers?.host;
    const redirectUri = getRedirectUri(host);
    const authUrl = new URL(`${MS_AUTH_BASE}/authorize`);
    authUrl.searchParams.set("client_id", MICROSOFT_CLIENT_ID.value());
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("response_mode", "query");
    authUrl.searchParams.set("scope", scopes.join(" "));
    authUrl.searchParams.set("prompt", "consent");
    authUrl.searchParams.set("state", stateId);
    return { auth_url: authUrl.toString() };
}));
exports.createMicrosoftAuthURL = (0, https_1.onRequest)({
    cors: true,
    region: "us-central1",
    secrets: [MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET]
}, async (req, res) => {
    try {
        const code = req.query.code;
        const state = req.query.state;
        if (!code || !state) {
            return res.redirect(buildFrontendRedirect({ error: "missing_code_or_state", type: "microsoft" }));
        }
        const stateRef = db.collection("oauthStates").doc(state);
        const stateSnap = await stateRef.get();
        if (!stateSnap.exists) {
            return res.redirect(buildFrontendRedirect({ error: "invalid_state", type: "microsoft" }));
        }
        const stateData = stateSnap.data();
        const openerOrigin = normalizeOrigin(stateData?.openerOrigin || null);
        if (!stateData?.uid || !stateData?.teamId) {
            await stateRef.delete();
            return res.redirect(buildFrontendRedirect({ error: "invalid_state_payload", type: "microsoft" }, openerOrigin));
        }
        if (stateData.createdAtMs && nowMs() - stateData.createdAtMs > STATE_TTL_MS) {
            await stateRef.delete();
            return res.redirect(buildFrontendRedirect({ error: "state_expired", type: "microsoft" }, openerOrigin));
        }
        const redirectUri = getRedirectUri(req.headers.host);
        const tokenResponse = await (0, node_fetch_1.default)(`${MS_AUTH_BASE}/token`, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                client_id: MICROSOFT_CLIENT_ID.value(),
                client_secret: MICROSOFT_CLIENT_SECRET.value(),
                grant_type: "authorization_code",
                code,
                redirect_uri: redirectUri
            })
        });
        const tokens = await tokenResponse.json();
        if (!tokenResponse.ok || !tokens.access_token || !tokens.refresh_token) {
            const err = tokens?.error || "token_exchange_failed";
            await stateRef.delete();
            return res.redirect(buildFrontendRedirect({ error: err, type: "microsoft" }, openerOrigin));
        }
        const expiresAt = nowMs() + (tokens.expires_in || 3600) * 1000;
        const connectionRef = db.collection("connections").doc();
        await connectionRef.set({
            provider: "microsoft",
            ownerType: "user",
            ownerUid: stateData.uid,
            teamId: stateData.teamId,
            scopes: (tokens.scope ? String(tokens.scope).split(" ") : stateData.scopes) || stateData.scopes,
            access_token: tokens.access_token,
            refresh_token: tokens.refresh_token,
            expires_at: expiresAt,
            status: "ok",
            lastOkAt: firestore_1.FieldValue.serverTimestamp(),
            lastTokenRefreshAt: firestore_1.FieldValue.serverTimestamp(),
            createdAt: firestore_1.FieldValue.serverTimestamp(),
            createdByUid: stateData.uid
        });
        await stateRef.delete();
        return res.redirect(buildFrontendRedirect({ type: "microsoft", connection_id: connectionRef.id }, openerOrigin));
    }
    catch (error) {
        v2_1.logger.error("Microsoft OAuth error", error);
        return res.redirect(buildFrontendRedirect({
            error: error?.message || "oauth_error",
            type: "microsoft"
        }));
    }
});
exports.testMicrosoftMailbox = (0, https_1.onCall)({
    enforceAppCheck: true,
    cors: true,
    region: "us-central1",
    secrets: [MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET]
}, withHttpsErrors(async (request) => {
    if (!request.auth) {
        throw new Error("Authentication required");
    }
    const { teamId, mailboxAddress, connectionId, mailboxId, testMode, setAsDefault, mailboxType } = request.data;
    if (!teamId || !mailboxAddress) {
        throw new Error("teamId and mailboxAddress are required");
    }
    const teamAccess = await assertTeamMember(request.auth.uid, teamId);
    if (mailboxType === "shared" && !teamAccess.isTeamAdmin) {
        throw new https_1.HttpsError("permission-denied", "Admin access required to connect Team Inbox mailboxes");
    }
    let accessToken;
    let activeConnectionId;
    if (connectionId) {
        accessToken = await getValidAccessToken(connectionId);
        activeConnectionId = connectionId;
    }
    else if (mailboxId) {
        const mailboxSnap = await db.collection("mailboxes").doc(mailboxId).get();
        if (!mailboxSnap.exists) {
            throw new Error("Mailbox not found");
        }
        const mailbox = mailboxSnap.data();
        if (mailbox.teamId !== teamId) {
            throw new https_1.HttpsError("permission-denied", "Mailbox does not belong to this workspace");
        }
        if (mailbox.type === "shared" && !teamAccess.isTeamAdmin) {
            throw new https_1.HttpsError("permission-denied", "Admin access required to manage Team Inbox mailboxes");
        }
        const connectionIds = mailbox.connectionIds || [];
        if (connectionIds.length === 0) {
            throw new Error("No connections available for mailbox");
        }
        const resolved = await resolveHealthyConnection(connectionIds);
        accessToken = resolved.accessToken;
        activeConnectionId = resolved.connectionId;
    }
    else {
        throw new Error("connectionId is required for initial mailbox test");
    }
    const resolved = await resolveMailboxTarget(accessToken, activeConnectionId, mailboxAddress);
    const graphUserId = resolved.graphUserId;
    const aliasInventory = await getMailboxAliasInventory(accessToken, activeConnectionId, {
        teamId,
        provider: "microsoft",
        type: "shared",
        mailboxAddress: resolved.mailboxAddress,
        displayName: resolved.displayName,
        graphUserId: resolved.graphUserId,
        requiredCapabilities: { read: true, sendAs: false }
    });
    // Read test
    await graphRequest(accessToken, activeConnectionId, "GET", `/users/${encodeURIComponent(graphUserId)}/mailFolders/Inbox/messages?$top=1`);
    // Draft test (default)
    const recipientEmail = request.auth.token?.email || mailboxAddress;
    await graphRequest(accessToken, activeConnectionId, "POST", `/users/${encodeURIComponent(graphUserId)}/messages`, {
        subject: "Adealo shared inbox test (draft)",
        body: {
            contentType: "Text",
            content: "Draft test created by Adealo to verify shared inbox access."
        },
        toRecipients: [{ emailAddress: { address: recipientEmail } }]
    });
    let sendAsOk = false;
    if (testMode === "send_self") {
        try {
            await graphRequest(accessToken, activeConnectionId, "POST", `/users/${encodeURIComponent(graphUserId)}/sendMail`, {
                message: {
                    subject: "Adealo shared inbox send-as test",
                    body: {
                        contentType: "Text",
                        content: "This is a send-as verification email from your shared inbox."
                    },
                    toRecipients: [{ emailAddress: { address: recipientEmail } }]
                },
                saveToSentItems: false
            });
            sendAsOk = true;
        }
        catch (error) {
            v2_1.logger.warn("Send-as test failed", error);
        }
    }
    const mailboxesRef = db.collection("mailboxes");
    const existingSnap = await mailboxesRef
        .where("teamId", "==", teamId)
        .where("mailboxAddress", "==", resolved.mailboxAddress)
        .limit(1)
        .get();
    let mailboxDocRef = mailboxesRef.doc();
    let existingMailbox = null;
    if (!existingSnap.empty) {
        mailboxDocRef = existingSnap.docs[0].ref;
        existingMailbox = existingSnap.docs[0].data();
    }
    const normalizedRequesterEmail = normalizeAlias(String(request.auth.token?.email || ""));
    const requesterOwnsMailboxIdentity = Boolean(normalizedRequesterEmail &&
        (aliasInventory.aliases.includes(normalizedRequesterEmail) ||
            normalizedRequesterEmail === normalizeAlias(resolved.mailboxAddress)));
    const inferredMailboxType = requesterOwnsMailboxIdentity ? "personal" : "shared";
    const requestedMailboxType = mailboxType === "shared" || mailboxType === "personal" ? mailboxType : null;
    const effectiveMailboxType = requestedMailboxType === "shared" || inferredMailboxType === "shared" ? "shared" : "personal";
    if (effectiveMailboxType === "shared" && !teamAccess.isTeamAdmin) {
        throw new https_1.HttpsError("permission-denied", "Admin access required to connect Team Inbox mailboxes");
    }
    if (existingMailbox?.type === "shared" && !teamAccess.isTeamAdmin) {
        throw new https_1.HttpsError("permission-denied", "Admin access required to manage Team Inbox mailboxes");
    }
    if (existingMailbox?.type === "personal") {
        const ownerUid = String(existingMailbox.ownerUid || existingMailbox.createdByUid || "").trim();
        if (ownerUid && ownerUid !== request.auth.uid && !teamAccess.isTeamAdmin) {
            throw new https_1.HttpsError("permission-denied", "Personal mailbox can only be managed by its owner");
        }
        if (!ownerUid && !teamAccess.isTeamAdmin && !requesterOwnsMailboxIdentity) {
            throw new https_1.HttpsError("permission-denied", "Personal mailbox can only be managed by its owner");
        }
    }
    const storedMailboxType = effectiveMailboxType;
    const status = testMode === "send_self" && !sendAsOk ? "needs_admin" : "connected";
    await mailboxDocRef.set({
        teamId,
        provider: "microsoft",
        type: storedMailboxType,
        mailboxAddress: resolved.mailboxAddress,
        displayName: resolved.displayName || resolved.mailboxAddress,
        graphUserId: resolved.graphUserId,
        mailboxAliases: aliasInventory.aliases,
        status,
        ownerUid: storedMailboxType === "personal" ? request.auth.uid : firestore_1.FieldValue.delete(),
        createdByUid: existingMailbox?.createdByUid || request.auth.uid,
        requiredCapabilities: {
            read: true,
            sendAs: sendAsOk
        },
        connectionIds: firestore_1.FieldValue.arrayUnion(activeConnectionId),
        lastSyncAt: firestore_1.FieldValue.serverTimestamp()
    }, { merge: true });
    const updatedMailboxSnap = await mailboxDocRef.get();
    const updatedMailbox = updatedMailboxSnap.data();
    return {
        mailboxId: mailboxDocRef.id,
        status,
        type: storedMailboxType,
        connectionCount: updatedMailbox?.connectionIds?.length || 1,
        graphUserId: resolved.graphUserId,
        mailboxAddress: resolved.mailboxAddress,
        mailboxAliases: aliasInventory.aliases,
        requiredCapabilities: updatedMailbox?.requiredCapabilities || { read: true, sendAs: sendAsOk }
    };
}));
exports.getMicrosoftConversations = (0, https_1.onCall)({ enforceAppCheck: true, cors: true, region: "us-central1", secrets: [MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET] }, withHttpsErrors(async (request) => {
    if (!request.auth) {
        throw new Error("Authentication required");
    }
    const { mailboxId, top } = request.data;
    if (!mailboxId) {
        throw new Error("mailboxId is required");
    }
    const mailboxSnap = await db.collection("mailboxes").doc(mailboxId).get();
    if (!mailboxSnap.exists) {
        throw new Error("Mailbox not found");
    }
    const mailbox = mailboxSnap.data();
    const teamAccess = await assertTeamMember(request.auth.uid, mailbox.teamId);
    const teamSnap = await db.collection("teams").doc(mailbox.teamId).get();
    const teamData = (teamSnap.data() || {});
    const teamInboxes = parseTeamInboxes(teamData);
    const matchedTeamInbox = resolveTeamInboxForMailbox(mailbox.type === "shared" ? teamInboxes : [], mailboxId, mailbox.mailboxAddress);
    const routingMode = matchedTeamInbox?.routingMode || "manual";
    const connectionIds = mailbox.connectionIds || [];
    if (connectionIds.length === 0) {
        throw new Error("No connections available for mailbox");
    }
    const { accessToken, connectionId } = await resolveHealthyConnection(connectionIds);
    const graphUserId = mailbox.graphUserId || mailbox.mailboxAddress;
    const limit = Math.min(Math.max(top || 50, 1), 100);
    const data = await graphRequest(accessToken, connectionId, "GET", `/users/${encodeURIComponent(graphUserId)}/mailFolders/Inbox/messages?$select=id,conversationId,subject,from,receivedDateTime,isRead,bodyPreview&$orderby=receivedDateTime desc&$top=${limit}`);
    const byConversation = {};
    for (const msg of data?.value || []) {
        const conversationId = msg.conversationId || msg.id;
        const received = new Date(msg.receivedDateTime || 0).getTime();
        if (!byConversation[conversationId]) {
            byConversation[conversationId] = {
                conversationId,
                subject: msg.subject || "(No subject)",
                from: msg.from?.emailAddress || null,
                lastMessageAt: received,
                lastMessageId: msg.id,
                unreadCount: msg.isRead ? 0 : 1,
                snippet: msg.bodyPreview || ""
            };
        }
        else {
            if (received > byConversation[conversationId].lastMessageAt) {
                byConversation[conversationId].lastMessageAt = received;
                byConversation[conversationId].lastMessageId = msg.id;
                byConversation[conversationId].subject = msg.subject || byConversation[conversationId].subject;
                byConversation[conversationId].from = msg.from?.emailAddress || byConversation[conversationId].from;
                byConversation[conversationId].snippet = msg.bodyPreview || byConversation[conversationId].snippet;
            }
            if (!msg.isRead) {
                byConversation[conversationId].unreadCount += 1;
            }
        }
    }
    const roundRobinAssignees = matchedTeamInbox && routingMode === "round_robin"
        ? await getRoundRobinAssignees(mailbox.teamId)
        : [];
    const conversations = Object.values(byConversation)
        .map((conversation) => {
        let assigneeUserId = null;
        if (matchedTeamInbox) {
            if (routingMode === "default_owner") {
                assigneeUserId = matchedTeamInbox.defaultAssigneeUserId || null;
            }
            else if (routingMode === "round_robin" && roundRobinAssignees.length > 0) {
                const idx = hashToIndex(`${matchedTeamInbox.id}:${conversation.conversationId || conversation.lastMessageId || ""}`, roundRobinAssignees.length);
                assigneeUserId = idx >= 0 ? roundRobinAssignees[idx] : null;
            }
        }
        return {
            ...conversation,
            mailboxId,
            mailboxAddress: mailbox.mailboxAddress,
            mailboxDisplayName: mailbox.displayName || mailbox.mailboxAddress,
            mailboxType: mailbox.type,
            teamInboxId: matchedTeamInbox?.id || null,
            routingMode: matchedTeamInbox?.routingMode || "manual",
            assigneeUserId,
            sourceMailboxId: mailboxId,
            sourceMailboxAddress: mailbox.mailboxAddress,
            sourceMailboxType: mailbox.type,
            sourceTeamInboxId: matchedTeamInbox?.id || null,
            routingModeAtIngest: matchedTeamInbox?.routingMode || "manual",
            ownershipModeAtIngest: mailbox.type === "personal"
                ? "personal_only"
                : matchedTeamInbox
                    ? "team_inbox"
                    : "team_visible"
        };
    })
        .sort((a, b) => b.lastMessageAt - a.lastMessageAt);
    const canPersistSyncState = mailbox.type !== "shared" || teamAccess.isTeamAdmin;
    if (canPersistSyncState) {
        await db.collection("mailboxes").doc(mailboxId).set({
            lastSyncAt: firestore_1.FieldValue.serverTimestamp()
        }, { merge: true });
    }
    return { conversations };
}));
exports.getMicrosoftConversationMessages = (0, https_1.onCall)({ enforceAppCheck: true, cors: true, region: "us-central1", secrets: [MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET] }, withHttpsErrors(async (request) => {
    if (!request.auth) {
        throw new Error("Authentication required");
    }
    const { mailboxId, conversationId, top } = request.data;
    if (!mailboxId || !conversationId) {
        throw new Error("mailboxId and conversationId are required");
    }
    const mailboxSnap = await db.collection("mailboxes").doc(mailboxId).get();
    if (!mailboxSnap.exists) {
        throw new Error("Mailbox not found");
    }
    const mailbox = mailboxSnap.data();
    await assertTeamMember(request.auth.uid, mailbox.teamId);
    const connectionIds = mailbox.connectionIds || [];
    if (connectionIds.length === 0) {
        throw new Error("No connections available for mailbox");
    }
    const { accessToken, connectionId } = await resolveHealthyConnection(connectionIds);
    const graphUserId = mailbox.graphUserId || mailbox.mailboxAddress;
    const limit = Math.min(Math.max(top || 50, 1), 100);
    const filter = encodeURIComponent(`conversationId eq '${conversationId}'`);
    const data = await graphRequest(accessToken, connectionId, "GET", `/users/${encodeURIComponent(graphUserId)}/messages?$filter=${filter}&$orderby=receivedDateTime asc&$top=${limit}&$select=id,conversationId,subject,from,toRecipients,ccRecipients,receivedDateTime,bodyPreview,body,isRead`);
    return { messages: data?.value || [] };
}));
exports.validateMicrosoftSenderAlias = (0, https_1.onCall)({ enforceAppCheck: true, cors: true, region: "us-central1", secrets: [MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET] }, withHttpsErrors(async (request) => {
    if (!request.auth) {
        throw new Error("Authentication required");
    }
    const { teamId, mailboxId, alias } = request.data;
    if (!teamId || !mailboxId || !alias) {
        throw new Error("teamId, mailboxId, and alias are required");
    }
    const teamAccess = await assertTeamMember(request.auth.uid, teamId);
    const mailboxSnap = await db.collection("mailboxes").doc(mailboxId).get();
    if (!mailboxSnap.exists) {
        throw new Error("Mailbox not found");
    }
    const mailbox = mailboxSnap.data();
    if (mailbox.teamId !== teamId) {
        throw new Error("Mailbox does not belong to this team");
    }
    const connectionIds = mailbox.connectionIds || [];
    if (connectionIds.length === 0) {
        throw new Error("No connections available for mailbox");
    }
    const { accessToken, connectionId } = await resolveHealthyConnection(connectionIds);
    const inventory = await getMailboxAliasInventory(accessToken, connectionId, mailbox);
    const evaluation = evaluateAliasForMailbox(alias, mailboxId, mailbox, inventory);
    const canPersistAliasState = mailbox.type !== "shared" || teamAccess.isTeamAdmin;
    if (canPersistAliasState) {
        await db.collection("mailboxes").doc(mailboxId).set({
            mailboxAliases: inventory.aliases,
            lastAliasValidationAt: firestore_1.FieldValue.serverTimestamp()
        }, { merge: true });
    }
    if (!evaluation.valid) {
        await (0, ops_events_1.writeOpsEvent)({
            teamId,
            type: "email.alias_validation_failed",
            severity: "warn",
            source: "microsoftGraph",
            actorUserId: request.auth.uid,
            message: evaluation.message,
            requestId: mailboxId,
            metadata: {
                mailboxId,
                alias: evaluation.alias,
                reason: evaluation.reason
            }
        });
    }
    return {
        ...evaluation,
        evidence: inventory.evidence
    };
}));
exports.sendMicrosoftMailboxMessage = (0, https_1.onCall)({ enforceAppCheck: true, cors: true, region: "us-central1", secrets: [MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET] }, withHttpsErrors(async (request) => {
    if (!request.auth) {
        throw new Error("Authentication required");
    }
    const { mailboxId, message, fromAlias, autoReply } = request.data;
    if (!mailboxId || !message) {
        throw new Error("mailboxId and message are required");
    }
    const mailboxSnap = await db.collection("mailboxes").doc(mailboxId).get();
    if (!mailboxSnap.exists) {
        throw new Error("Mailbox not found");
    }
    const mailbox = mailboxSnap.data();
    const teamAccess = await assertTeamMember(request.auth.uid, mailbox.teamId);
    const settings = await loadEmailSettings(mailbox.teamId, mailboxId);
    if (settings.oooEnabled && autoReply === true) {
        throw new Error("Out of office enabled. Automated replies are disabled.");
    }
    const allowedAliases = (settings.allowedAliases || [])
        .map((alias) => normalizeAlias(alias))
        .filter(Boolean);
    const defaultAlias = normalizeAlias(settings.defaultAlias) || allowedAliases[0] || normalizeAlias(mailbox.mailboxAddress);
    let selectedAlias = normalizeAlias(fromAlias) || defaultAlias;
    if (allowedAliases.length > 0 && !allowedAliases.includes(selectedAlias)) {
        selectedAlias = defaultAlias;
    }
    if (!selectedAlias) {
        selectedAlias = normalizeAlias(mailbox.mailboxAddress);
    }
    const connectionIds = mailbox.connectionIds || [];
    if (connectionIds.length === 0) {
        throw new Error("No connections available for mailbox");
    }
    const { accessToken, connectionId } = await resolveHealthyConnection(connectionIds);
    const inventory = await getMailboxAliasInventory(accessToken, connectionId, mailbox);
    const aliasEvaluation = evaluateAliasForMailbox(selectedAlias, mailboxId, mailbox, inventory);
    const canPersistAliasState = mailbox.type !== "shared" || teamAccess.isTeamAdmin;
    if (canPersistAliasState) {
        await db.collection("mailboxes").doc(mailboxId).set({
            mailboxAliases: inventory.aliases,
            lastAliasValidationAt: firestore_1.FieldValue.serverTimestamp()
        }, { merge: true });
    }
    if (!aliasEvaluation.valid) {
        // If a stale default alias is configured, fallback to mailbox primary identity.
        if (!fromAlias) {
            const fallbackAlias = normalizeAlias(mailbox.mailboxAddress);
            const fallbackEvaluation = evaluateAliasForMailbox(fallbackAlias, mailboxId, mailbox, inventory);
            if (fallbackEvaluation.valid) {
                selectedAlias = fallbackAlias;
            }
            else {
                await (0, ops_events_1.writeOpsEvent)({
                    teamId: mailbox.teamId,
                    type: "email.send_blocked_alias",
                    severity: "warn",
                    source: "microsoftGraph",
                    actorUserId: request.auth.uid,
                    message: fallbackEvaluation.message,
                    requestId: mailboxId,
                    metadata: {
                        mailboxId,
                        alias: fallbackEvaluation.alias,
                        reason: fallbackEvaluation.reason
                    }
                });
                throw buildAliasPermissionError(fallbackEvaluation);
            }
        }
        else {
            await (0, ops_events_1.writeOpsEvent)({
                teamId: mailbox.teamId,
                type: "email.send_blocked_alias",
                severity: "warn",
                source: "microsoftGraph",
                actorUserId: request.auth.uid,
                message: aliasEvaluation.message,
                requestId: mailboxId,
                metadata: {
                    mailboxId,
                    alias: aliasEvaluation.alias,
                    reason: aliasEvaluation.reason
                }
            });
            throw buildAliasPermissionError(aliasEvaluation);
        }
    }
    const fromName = (settings.fromName || mailbox.displayName || mailbox.mailboxAddress || "Support").trim();
    const contentType = message?.body?.contentType === "Text" ? "Text" : "HTML";
    const originalBody = message?.body?.content || "";
    const signedBody = ensureSignature(originalBody, contentType, settings, fromName);
    message.body = {
        contentType,
        content: signedBody
    };
    message.from = {
        emailAddress: {
            address: selectedAlias,
            name: fromName
        }
    };
    message.sender = message.sender || message.from;
    const graphUserId = mailbox.graphUserId || mailbox.mailboxAddress;
    try {
        await graphRequest(accessToken, connectionId, "POST", `/users/${encodeURIComponent(graphUserId)}/sendMail`, {
            message,
            saveToSentItems: true
        });
        return { success: true };
    }
    catch (error) {
        const mapped = mapGraphSendFailure(error);
        await (0, ops_events_1.writeOpsEvent)({
            teamId: mailbox.teamId,
            type: "email.send_failed",
            severity: "error",
            source: "microsoftGraph",
            message: mapped.message,
            requestId: mailboxId,
            metadata: {
                mailboxId,
                alias: selectedAlias,
                reason: mapped.reason,
                rawMessage: error?.message || String(error || "")
            }
        });
        throw new https_1.HttpsError("failed-precondition", mapped.message, {
            reason: mapped.reason,
            action: mapped.action,
            mailboxId,
            alias: selectedAlias
        });
    }
}));
exports.markMicrosoftMessageRead = (0, https_1.onCall)({ enforceAppCheck: true, cors: true, region: "us-central1", secrets: [MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET] }, withHttpsErrors(async (request) => {
    if (!request.auth) {
        throw new Error("Authentication required");
    }
    const { mailboxId, messageId } = request.data;
    if (!mailboxId || !messageId) {
        throw new Error("mailboxId and messageId are required");
    }
    const mailboxSnap = await db.collection("mailboxes").doc(mailboxId).get();
    if (!mailboxSnap.exists) {
        throw new Error("Mailbox not found");
    }
    const mailbox = mailboxSnap.data();
    await assertTeamMember(request.auth.uid, mailbox.teamId);
    const connectionIds = mailbox.connectionIds || [];
    if (connectionIds.length === 0) {
        throw new Error("No connections available for mailbox");
    }
    const { accessToken, connectionId } = await resolveHealthyConnection(connectionIds);
    const graphUserId = mailbox.graphUserId || mailbox.mailboxAddress;
    await graphRequest(accessToken, connectionId, "PATCH", `/users/${encodeURIComponent(graphUserId)}/messages/${encodeURIComponent(messageId)}`, { isRead: true });
    return { success: true };
}));
exports.deleteMicrosoftMessage = (0, https_1.onCall)({ enforceAppCheck: true, cors: true, region: "us-central1", secrets: [MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET] }, withHttpsErrors(async (request) => {
    if (!request.auth) {
        throw new Error("Authentication required");
    }
    const { mailboxId, messageId } = request.data;
    if (!mailboxId || !messageId) {
        throw new Error("mailboxId and messageId are required");
    }
    const mailboxSnap = await db.collection("mailboxes").doc(mailboxId).get();
    if (!mailboxSnap.exists) {
        throw new Error("Mailbox not found");
    }
    const mailbox = mailboxSnap.data();
    await assertTeamMember(request.auth.uid, mailbox.teamId);
    const connectionIds = mailbox.connectionIds || [];
    if (connectionIds.length === 0) {
        throw new Error("No connections available for mailbox");
    }
    const { accessToken, connectionId } = await resolveHealthyConnection(connectionIds);
    const graphUserId = mailbox.graphUserId || mailbox.mailboxAddress;
    await graphRequest(accessToken, connectionId, "DELETE", `/users/${encodeURIComponent(graphUserId)}/messages/${encodeURIComponent(messageId)}`);
    return { success: true };
}));
//# sourceMappingURL=microsoftGraph.js.map