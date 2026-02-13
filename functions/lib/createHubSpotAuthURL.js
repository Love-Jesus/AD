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
exports.createHubSpotAuthURL = exports.getHubSpotAuthUrl = void 0;
const https_1 = require("firebase-functions/v2/https");
const node_fetch_1 = __importDefault(require("node-fetch"));
const params_1 = require("firebase-functions/params");
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-admin/firestore");
const crypto_1 = __importDefault(require("crypto"));
const HUBSPOT_CLIENT_ID = (0, params_1.defineSecret)("HUBSPOT_CLIENT_ID");
const HUBSPOT_CLIENT_SECRET = (0, params_1.defineSecret)("HUBSPOT_CLIENT_SECRET");
const FRONTEND_URL = process.env.FRONTEND_URL || "https://adealo.com";
const FRONTEND_REDIRECT_URL = `${FRONTEND_URL}/oauth-success.html`;
const STATE_TTL_MS = 10 * 60 * 1000;
const HUBSPOT_SCOPES = [
    "oauth",
    "crm.objects.deals.read",
    "crm.objects.deals.write",
    "crm.objects.contacts.read",
    "crm.objects.contacts.write",
    "crm.objects.companies.read",
    "crm.objects.companies.write",
    "crm.schemas.deals.read"
];
if (admin.apps.length === 0) {
    admin.initializeApp();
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
exports.getHubSpotAuthUrl = (0, https_1.onCall)({
    enforceAppCheck: true,
    cors: true,
    secrets: [HUBSPOT_CLIENT_ID, HUBSPOT_CLIENT_SECRET],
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
        provider: "hubspot",
        uid: request.auth.uid,
        teamId,
        scopes: HUBSPOT_SCOPES,
        createdAtMs: Date.now()
    });
    const host = request.rawRequest?.headers?.host;
    const redirectUri = host ? `https://${host}/createHubSpotAuthURL` : process.env.HUBSPOT_REDIRECT_URI;
    if (!redirectUri) {
        throw new Error("Missing redirect URI");
    }
    const authURL = new URL("https://app.hubspot.com/oauth/authorize");
    authURL.searchParams.set("client_id", HUBSPOT_CLIENT_ID.value());
    authURL.searchParams.set("redirect_uri", redirectUri);
    authURL.searchParams.set("scope", HUBSPOT_SCOPES.join(" "));
    authURL.searchParams.set("state", stateId);
    return { auth_url: authURL.toString() };
});
exports.createHubSpotAuthURL = (0, https_1.onRequest)({
    cors: true,
    secrets: [HUBSPOT_CLIENT_ID, HUBSPOT_CLIENT_SECRET],
    region: "us-central1"
}, async (req, res) => {
    const REDIRECT_URI = `https://${req.headers.host}/createHubSpotAuthURL`;
    try {
        if (!req.query.code) {
            const state = req.query.state;
            if (!state) {
                return res.status(400).json({ error: "state is required" });
            }
            const authURL = new URL("https://app.hubspot.com/oauth/authorize");
            authURL.searchParams.set("client_id", HUBSPOT_CLIENT_ID.value());
            authURL.searchParams.set("redirect_uri", REDIRECT_URI);
            authURL.searchParams.set("scope", HUBSPOT_SCOPES.join(" "));
            authURL.searchParams.set("state", state);
            return res.json({ auth_url: authURL.toString() });
        }
        const code = req.query.code;
        const state = req.query.state;
        if (!state) {
            return res.redirect(`${FRONTEND_REDIRECT_URL}?error=missing_state&type=hubspot`);
        }
        const stateRef = db.collection("oauthStates").doc(state);
        const stateSnap = await stateRef.get();
        if (!stateSnap.exists) {
            return res.redirect(`${FRONTEND_REDIRECT_URL}?error=invalid_state&type=hubspot`);
        }
        const stateData = stateSnap.data();
        if (stateData?.provider !== "hubspot") {
            await stateRef.delete();
            return res.redirect(`${FRONTEND_REDIRECT_URL}?error=invalid_state&type=hubspot`);
        }
        if (stateData?.createdAtMs && Date.now() - stateData.createdAtMs > STATE_TTL_MS) {
            await stateRef.delete();
            return res.redirect(`${FRONTEND_REDIRECT_URL}?error=state_expired&type=hubspot`);
        }
        const tokenResponse = await (0, node_fetch_1.default)("https://api.hubapi.com/oauth/v1/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                grant_type: "authorization_code",
                client_id: HUBSPOT_CLIENT_ID.value(),
                client_secret: HUBSPOT_CLIENT_SECRET.value(),
                redirect_uri: REDIRECT_URI,
                code
            })
        });
        const tokens = await tokenResponse.json();
        if (!tokens.access_token) {
            console.error("No access_token received:", tokens);
            await stateRef.delete().catch(() => null);
            return res.redirect(`${FRONTEND_REDIRECT_URL}?error=no_access_token&type=hubspot`);
        }
        const accountResponse = await (0, node_fetch_1.default)(`https://api.hubapi.com/oauth/v1/access-tokens/${tokens.access_token}`);
        const accountInfo = await accountResponse.json();
        const expiresAtTimestamp = Date.now() + (tokens.expires_in * 1000);
        const connectionRef = db.collection("connections").doc();
        await connectionRef.set({
            provider: "hubspot",
            ownerType: "team",
            ownerUid: stateData.uid,
            teamId: stateData.teamId,
            scopes: stateData.scopes || HUBSPOT_SCOPES,
            access_token: tokens.access_token,
            refresh_token: tokens.refresh_token,
            expires_at: expiresAtTimestamp,
            status: "ok",
            lastOkAt: firestore_1.FieldValue.serverTimestamp(),
            lastTokenRefreshAt: firestore_1.FieldValue.serverTimestamp(),
            createdAt: firestore_1.FieldValue.serverTimestamp(),
            createdByUid: stateData.uid,
            metadata: {
                hub_id: accountInfo.hub_id,
                hub_domain: accountInfo.hub_domain
            }
        });
        await db.collection("teams").doc(stateData.teamId).set({
            hubspot_hub_id: accountInfo.hub_id,
            hubspot_hub_domain: accountInfo.hub_domain,
            hubspot_connected: true,
            hubspot_connected_at: new Date().toISOString(),
            hubspot_connection_id: connectionRef.id
        }, { merge: true });
        await stateRef.delete().catch(() => null);
        return res.redirect(`${FRONTEND_REDIRECT_URL}?type=hubspot&connection_id=${connectionRef.id}`);
    }
    catch (error) {
        console.error("HubSpot OAuth Error:", error);
        return res.redirect(`${FRONTEND_REDIRECT_URL}?error=${encodeURIComponent(error.message)}&type=hubspot`);
    }
});
//# sourceMappingURL=createHubSpotAuthURL.js.map