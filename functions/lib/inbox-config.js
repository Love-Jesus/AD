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
exports.updateTeamInboxConfiguration = void 0;
const https_1 = require("firebase-functions/v2/https");
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-admin/firestore");
const ops_events_1 = require("./ops-events");
try {
    admin.initializeApp();
}
catch {
    // Already initialized
}
const db = (0, firestore_1.getFirestore)();
const normalizeText = (value) => String(value || "").trim();
const isSharedMailbox = (mailbox) => mailbox?.type === "shared";
const normalizeRoutingMode = (value) => {
    if (value === "default_owner" || value === "round_robin" || value === "manual")
        return value;
    return "manual";
};
const isActiveTeamMembership = (status) => {
    if (!status)
        return true;
    return status !== "removed" && status !== "invited";
};
const assertTeamAdmin = async (uid, teamId) => {
    const [memberSnap, teamSnap] = await Promise.all([
        db.collection("teamMembers").doc(uid).get(),
        db.collection("teams").doc(teamId).get()
    ]);
    const teamData = (teamSnap.data() || {});
    if (teamData.ownerId && teamData.ownerId === uid)
        return;
    if (!memberSnap.exists) {
        throw new https_1.HttpsError("permission-denied", "Admin access required");
    }
    const memberData = (memberSnap.data() || {});
    if (memberData.teamId !== teamId || !isActiveTeamMembership(memberData.status)) {
        throw new https_1.HttpsError("permission-denied", "Admin access required");
    }
    if (memberData.role === "admin" || memberData.teamOwnerId === uid)
        return;
    throw new https_1.HttpsError("permission-denied", "Admin access required");
};
const sanitizeActiveTeamInboxes = (teamId, inputInboxes, mailboxById) => {
    const seenIds = new Set();
    return inputInboxes.map((raw, index) => {
        const id = normalizeText(raw.id);
        const name = normalizeText(raw.name);
        const channelType = raw.channelType === "chat" ? "chat" : "email";
        const routingMode = normalizeRoutingMode(raw.routingMode);
        const defaultAssigneeUserId = normalizeText(raw.defaultAssigneeUserId);
        if (!id) {
            throw new https_1.HttpsError("invalid-argument", `Team inbox at position ${index + 1} is missing id.`);
        }
        if (!name) {
            throw new https_1.HttpsError("invalid-argument", `Team inbox ${id} is missing name.`);
        }
        if (seenIds.has(id)) {
            throw new https_1.HttpsError("invalid-argument", `Duplicate Team Inbox id detected: ${id}`);
        }
        seenIds.add(id);
        if (channelType !== "email") {
            return {
                id,
                name,
                channelType,
                routingMode,
                defaultAssigneeUserId: defaultAssigneeUserId || "",
                status: "active"
            };
        }
        const mailboxId = normalizeText(raw.mailboxId);
        if (!mailboxId) {
            throw new https_1.HttpsError("invalid-argument", `Team inbox ${name} must include mailboxId.`);
        }
        const mailbox = mailboxById.get(mailboxId);
        if (!mailbox) {
            throw new https_1.HttpsError("not-found", `Mailbox not found for Team inbox ${name}.`);
        }
        if (mailbox.teamId !== teamId) {
            throw new https_1.HttpsError("failed-precondition", `Mailbox ${mailboxId} does not belong to this workspace.`);
        }
        if (mailbox.type === "personal") {
            throw new https_1.HttpsError("failed-precondition", "Personal mailboxes cannot be used for Team Inbox routing. Choose a shared/team mailbox.");
        }
        return {
            id,
            name,
            channelType: "email",
            mailboxId,
            mailboxAddress: normalizeText(mailbox.mailboxAddress),
            mailboxDisplayName: normalizeText(mailbox.displayName || mailbox.mailboxAddress),
            routingMode,
            defaultAssigneeUserId: defaultAssigneeUserId || "",
            status: "active"
        };
    });
};
exports.updateTeamInboxConfiguration = (0, https_1.onCall)({ enforceAppCheck: true, cors: true, region: "us-central1" }, async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError("unauthenticated", "Authentication required");
    }
    const { teamId, teamInboxes, defaultMailboxId } = (request.data || {});
    const normalizedTeamId = normalizeText(teamId);
    if (!normalizedTeamId) {
        throw new https_1.HttpsError("invalid-argument", "teamId is required");
    }
    if (!Array.isArray(teamInboxes)) {
        throw new https_1.HttpsError("invalid-argument", "teamInboxes array is required");
    }
    await assertTeamAdmin(request.auth.uid, normalizedTeamId);
    const [teamSnap, mailboxSnap] = await Promise.all([
        db.collection("teams").doc(normalizedTeamId).get(),
        db.collection("mailboxes").where("teamId", "==", normalizedTeamId).get()
    ]);
    if (!teamSnap.exists) {
        throw new https_1.HttpsError("not-found", "Team not found");
    }
    const mailboxById = new Map();
    for (const docSnap of mailboxSnap.docs) {
        mailboxById.set(docSnap.id, docSnap.data());
    }
    const nextActiveInboxes = sanitizeActiveTeamInboxes(normalizedTeamId, teamInboxes, mailboxById);
    const currentTeamData = (teamSnap.data() || {});
    const existingInvalidInboxes = Array.isArray(currentTeamData.teamInboxes)
        ? currentTeamData.teamInboxes.filter((inbox) => inbox?.status === "invalid" && inbox?.id)
        : [];
    const nextActiveIds = new Set(nextActiveInboxes.map((inbox) => inbox.id));
    const preservedInvalidInboxes = existingInvalidInboxes.filter((inbox) => !nextActiveIds.has(String(inbox.id)));
    let nextDefaultMailboxId = undefined;
    if (defaultMailboxId !== undefined) {
        const normalizedDefault = normalizeText(defaultMailboxId);
        if (!normalizedDefault) {
            nextDefaultMailboxId = null;
        }
        else {
            const mailbox = mailboxById.get(normalizedDefault);
            if (!mailbox) {
                throw new https_1.HttpsError("not-found", "Default mailbox does not exist for this workspace");
            }
            if (!isSharedMailbox(mailbox)) {
                throw new https_1.HttpsError("failed-precondition", "Default mailbox must be a Team Inbox mailbox (shared). Personal mailboxes cannot be workspace default.");
            }
            nextDefaultMailboxId = normalizedDefault;
        }
    }
    const mergedInboxes = [...nextActiveInboxes, ...preservedInvalidInboxes];
    const currentDefaultMailboxId = normalizeText(currentTeamData.defaultMailboxId) || null;
    const currentDefaultMailbox = currentDefaultMailboxId ? mailboxById.get(currentDefaultMailboxId) : null;
    const currentDefaultIsUsable = Boolean(currentDefaultMailboxId && currentDefaultMailbox && isSharedMailbox(currentDefaultMailbox));
    const effectiveDefaultMailboxId = nextDefaultMailboxId !== undefined
        ? nextDefaultMailboxId
        : currentDefaultIsUsable
            ? currentDefaultMailboxId
            : null;
    const updatePayload = {
        teamInboxes: mergedInboxes,
        updatedAt: firestore_1.FieldValue.serverTimestamp()
    };
    if (nextDefaultMailboxId !== undefined || effectiveDefaultMailboxId !== currentDefaultMailboxId) {
        updatePayload.defaultMailboxId = effectiveDefaultMailboxId;
    }
    await db.collection("teams").doc(normalizedTeamId).set(updatePayload, { merge: true });
    await (0, ops_events_1.writeOpsEvent)({
        teamId: normalizedTeamId,
        type: "inbox.config_updated",
        severity: "info",
        source: "inbox-config",
        actorUserId: request.auth.uid,
        message: "Team inbox configuration updated",
        metadata: {
            activeTeamInboxCount: nextActiveInboxes.length,
            preservedInvalidInboxCount: preservedInvalidInboxes.length,
            defaultMailboxId: effectiveDefaultMailboxId
        }
    });
    return {
        success: true,
        teamInboxes: mergedInboxes,
        defaultMailboxId: effectiveDefaultMailboxId
    };
});
//# sourceMappingURL=inbox-config.js.map