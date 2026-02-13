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
exports.HUBSPOT_DEFAULT_PROPERTIES = exports.HUBSPOT_CLIENT_SECRET = exports.HUBSPOT_CLIENT_ID = void 0;
exports.assertTeamMember = assertTeamMember;
exports.getHubspotConnection = getHubspotConnection;
exports.getHubspotAccessToken = getHubspotAccessToken;
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-admin/firestore");
const node_fetch_1 = __importDefault(require("node-fetch"));
const params_1 = require("firebase-functions/params");
if (!admin.apps.length) {
    admin.initializeApp();
}
exports.HUBSPOT_CLIENT_ID = (0, params_1.defineSecret)("HUBSPOT_CLIENT_ID");
exports.HUBSPOT_CLIENT_SECRET = (0, params_1.defineSecret)("HUBSPOT_CLIENT_SECRET");
const db = (0, firestore_1.getFirestore)();
exports.HUBSPOT_DEFAULT_PROPERTIES = {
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
async function assertTeamMember(uid, teamId) {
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
async function getHubspotConnection(teamId) {
    const teamSnap = await db.collection("teams").doc(teamId).get();
    const teamData = teamSnap.data() || {};
    const connectionId = teamData.hubspot_connection_id;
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
async function getHubspotAccessToken(teamId) {
    const { ref, data } = await getHubspotConnection(teamId);
    const now = Date.now();
    const fiveMinutes = 5 * 60 * 1000;
    if (data.access_token && data.expires_at && now < data.expires_at - fiveMinutes) {
        return String(data.access_token);
    }
    if (!data.refresh_token) {
        throw new Error("No HubSpot refresh token found");
    }
    const response = await (0, node_fetch_1.default)("https://api.hubapi.com/oauth/v1/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
            grant_type: "refresh_token",
            client_id: exports.HUBSPOT_CLIENT_ID.value(),
            client_secret: exports.HUBSPOT_CLIENT_SECRET.value(),
            refresh_token: data.refresh_token
        })
    });
    if (!response.ok) {
        const error = await response.text();
        throw new Error(`Token refresh failed: ${error}`);
    }
    const tokens = (await response.json());
    const expiresAt = now + (tokens.expires_in * 1000);
    await ref.set({
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token || data.refresh_token,
        expires_at: expiresAt,
        status: "ok",
        lastOkAt: firestore_1.FieldValue.serverTimestamp(),
        lastTokenRefreshAt: firestore_1.FieldValue.serverTimestamp()
    }, { merge: true });
    return tokens.access_token;
}
//# sourceMappingURL=hubspotShared.js.map