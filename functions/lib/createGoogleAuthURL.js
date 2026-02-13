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
exports.createGoogleAuthURL = exports.getGoogleAuthUrl = void 0;
const https_1 = require("firebase-functions/v2/https");
const node_fetch_1 = __importDefault(require("node-fetch"));
const params_1 = require("firebase-functions/params");
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-admin/firestore");
const crypto_1 = __importDefault(require("crypto"));
const GOOGLE_CLIENT_ID = (0, params_1.defineSecret)("GOOGLE_CLIENT_ID");
const GOOGLE_CLIENT_SECRET = (0, params_1.defineSecret)("GOOGLE_CLIENT_SECRET");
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
}
catch (error) {
    // App already initialized
}
const db = (0, firestore_1.getFirestore)();
const assertTeamMember = async (uid, teamId) => {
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
exports.getGoogleAuthUrl = (0, https_1.onCall)({
    enforceAppCheck: true,
    cors: true,
    secrets: [GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET],
    region: "us-central1"
}, async (request) => {
    if (!request.auth) {
        throw new Error("Authentication required");
    }
    const { teamId } = request.data;
    if (!teamId) {
        throw new Error("teamId is required");
    }
    await assertTeamMember(request.auth.uid, teamId);
    const stateId = crypto_1.default.randomBytes(16).toString("hex");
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
});
exports.createGoogleAuthURL = (0, https_1.onRequest)({
    cors: true,
    secrets: [GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET],
    region: "us-central1"
}, async (req, res) => {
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
        const code = req.query.code;
        const state = req.query.state;
        const tokenResponse = await (0, node_fetch_1.default)("https://oauth2.googleapis.com/token", {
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
        const tokens = await tokenResponse.json();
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
            const stateData = stateSnap.data();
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
                lastOkAt: firestore_1.FieldValue.serverTimestamp(),
                lastTokenRefreshAt: firestore_1.FieldValue.serverTimestamp(),
                createdAt: firestore_1.FieldValue.serverTimestamp(),
                createdByUid: stateData.uid
            });
            await stateRef.delete();
            return res.redirect(`${FRONTEND_REDIRECT_URL}?type=google&connection_id=${connectionRef.id}`);
        }
        return res.redirect(`${FRONTEND_REDIRECT_URL}?error=missing_state&type=google`);
    }
    catch (error) {
        console.error("OAuth Error:", error);
        return res.redirect(`${FRONTEND_REDIRECT_URL}?error=${encodeURIComponent(error.message)}`);
    }
});
//# sourceMappingURL=createGoogleAuthURL.js.map