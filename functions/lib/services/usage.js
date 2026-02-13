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
exports.incrementTeamUsage = incrementTeamUsage;
exports.incrementDailyUsage = incrementDailyUsage;
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-admin/firestore");
const getPeriodKey = (date = new Date()) => {
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
};
const getDailyKey = (date = new Date()) => {
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    return `${year}${month}${day}`;
};
const getPeriodBounds = (date = new Date()) => {
    const year = date.getUTCFullYear();
    const monthIndex = date.getUTCMonth();
    const start = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(year, monthIndex + 1, 0, 23, 59, 59, 999));
    return { start, end };
};
async function incrementTeamUsage(teamId, increments) {
    const periodKey = getPeriodKey();
    const { start, end } = getPeriodBounds();
    const usageRef = admin.firestore().collection('teamUsage').doc(`${teamId}_${periodKey}`);
    const updatePayload = {
        teamId,
        periodKey,
        periodStart: firestore_1.Timestamp.fromDate(start),
        periodEnd: firestore_1.Timestamp.fromDate(end),
        updatedAt: firestore_1.FieldValue.serverTimestamp()
    };
    if (increments.aiResolutions) {
        updatePayload.aiResolutions = firestore_1.FieldValue.increment(increments.aiResolutions);
    }
    if (increments.copilotTokens) {
        updatePayload.copilotTokens = firestore_1.FieldValue.increment(increments.copilotTokens);
    }
    await usageRef.set(updatePayload, { merge: true });
}
async function incrementDailyUsage(teamId, increments) {
    const dateKey = getDailyKey();
    const usageRef = admin.firestore().collection('teamUsageDaily').doc(`${teamId}_${dateKey}`);
    const updatePayload = {
        teamId,
        dateKey,
        updatedAt: firestore_1.FieldValue.serverTimestamp()
    };
    if (increments.aiRequests) {
        updatePayload.aiRequests = firestore_1.FieldValue.increment(increments.aiRequests);
    }
    if (increments.aiTokens) {
        updatePayload.aiTokens = firestore_1.FieldValue.increment(increments.aiTokens);
    }
    if (increments.aiResolutions) {
        updatePayload.aiResolutions = firestore_1.FieldValue.increment(increments.aiResolutions);
    }
    if (increments.copilotTokens) {
        updatePayload.copilotTokens = firestore_1.FieldValue.increment(increments.copilotTokens);
    }
    await usageRef.set(updatePayload, { merge: true });
}
//# sourceMappingURL=usage.js.map