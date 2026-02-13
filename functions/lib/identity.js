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
exports.upsertIdentity = exports.resolveIdentity = void 0;
const firestore_1 = require("firebase-admin/firestore");
const crypto = __importStar(require("crypto"));
const logger_1 = require("./utils/logger");
const db = (0, firestore_1.getFirestore)();
const logger = (0, logger_1.createLogger)('Identity');
const normalizeEmail = (value) => {
    const trimmed = (value || '').trim().toLowerCase();
    return trimmed.length > 0 ? trimmed : null;
};
const hashEmail = (emailNorm) => crypto.createHash('sha256').update(emailNorm).digest('hex');
const identityDoc = (teamId, identityId) => db.collection('teams').doc(teamId).collection('identities').doc(identityId);
const lookupDoc = (teamId, key) => db.collection('teams').doc(teamId).collection('identity_lookup').doc(key);
const resolveIdentity = (input) => {
    const emailNorm = normalizeEmail(input.email);
    const emailHash = emailNorm ? hashEmail(emailNorm) : null;
    const visitorId = input.visitorId || null;
    if (emailHash) {
        return {
            identityId: `email_${emailHash}`,
            emailNorm,
            emailHash,
            visitorId
        };
    }
    if (visitorId) {
        return {
            identityId: `visitor_${visitorId}`,
            emailNorm: null,
            emailHash: null,
            visitorId
        };
    }
    return {
        identityId: null,
        emailNorm: null,
        emailHash: null,
        visitorId: null
    };
};
exports.resolveIdentity = resolveIdentity;
const upsertIdentity = async (input) => {
    const resolution = (0, exports.resolveIdentity)(input);
    const { identityId, emailNorm, emailHash, visitorId } = resolution;
    if (!identityId) {
        return resolution;
    }
    const updates = {
        identityId,
        updatedAt: firestore_1.FieldValue.serverTimestamp(),
        lastSeenAt: firestore_1.FieldValue.serverTimestamp()
    };
    if (emailNorm) {
        updates.email = emailNorm;
        updates.emailHash = emailHash;
    }
    if (visitorId) {
        updates.visitorIds = firestore_1.FieldValue.arrayUnion(visitorId);
    }
    if (input.externalUserId) {
        updates.externalUserId = input.externalUserId;
    }
    const ref = identityDoc(input.teamId, identityId);
    try {
        await ref.set({
            ...updates,
            createdAt: firestore_1.FieldValue.serverTimestamp()
        }, { merge: true });
    }
    catch (error) {
        logger.error('Failed to upsert identity', { teamId: input.teamId, identityId, error });
    }
    try {
        if (emailHash) {
            await lookupDoc(input.teamId, `email:${emailHash}`).set({ identityId, updatedAt: firestore_1.FieldValue.serverTimestamp() }, { merge: true });
        }
        if (visitorId) {
            await lookupDoc(input.teamId, `visitor:${visitorId}`).set({ identityId, updatedAt: firestore_1.FieldValue.serverTimestamp() }, { merge: true });
        }
        if (input.externalUserId) {
            await lookupDoc(input.teamId, `external:${input.externalUserId}`).set({ identityId, updatedAt: firestore_1.FieldValue.serverTimestamp() }, { merge: true });
        }
    }
    catch (error) {
        logger.error('Failed to update identity lookup docs', {
            teamId: input.teamId,
            identityId,
            error
        });
    }
    return resolution;
};
exports.upsertIdentity = upsertIdentity;
//# sourceMappingURL=identity.js.map