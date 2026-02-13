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
exports.getBillingContext = getBillingContext;
const admin = __importStar(require("firebase-admin"));
const isActiveMemberStatus = (status) => {
    if (!status)
        return true;
    return status !== 'removed' && status !== 'invited';
};
async function getBillingContext(userId) {
    const db = admin.firestore();
    const teamMemberDoc = await db.collection('teamMembers').doc(userId).get();
    const teamMemberData = teamMemberDoc.exists ? teamMemberDoc.data() || null : null;
    let teamId = teamMemberData?.teamId || null;
    if (!teamId) {
        const teamQuery = await db
            .collection('teams')
            .where('ownerId', '==', userId)
            .limit(1)
            .get();
        if (!teamQuery.empty) {
            teamId = teamQuery.docs[0].id;
        }
    }
    if (!teamId) {
        throw new Error('Workspace not found for billing.');
    }
    const teamDoc = await db.collection('teams').doc(teamId).get();
    if (!teamDoc.exists) {
        throw new Error('Workspace not found for billing.');
    }
    const teamData = teamDoc.data() || {};
    const isOwner = teamData.ownerId === userId || teamMemberData?.teamOwnerId === userId;
    const isAdmin = teamMemberData?.role === 'admin';
    const statusOk = !teamMemberData || isActiveMemberStatus(teamMemberData?.status);
    if (!statusOk) {
        throw new Error('Team membership is inactive.');
    }
    if (!isOwner && !isAdmin) {
        throw new Error('Only workspace admins can manage billing.');
    }
    return { teamId, teamData, teamMemberData };
}
//# sourceMappingURL=billing-auth.js.map