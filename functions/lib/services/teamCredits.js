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
exports.provisionTeamCredits = provisionTeamCredits;
exports.getUserTeamId = getUserTeamId;
const admin = __importStar(require("firebase-admin"));
const v2_1 = require("firebase-functions/v2");
/**
 * Provision credits for a team based on the subscription plan
 * @param teamId The team ID to provision credits for
 * @param planId The subscription plan ID
 * @param subscriptionId The subscription ID
 */
async function provisionTeamCredits(teamId, planId, subscriptionId) {
    try {
        // Define credit limits for each plan
        const creditLimits = {
            team_support: {
                prospecting: 500,
                leads: 50,
                widgets: 3
            },
            assist_automate: {
                prospecting: 2000,
                leads: 200,
                widgets: 10
            },
            business: {
                prospecting: 10000,
                leads: 1000,
                widgets: 100
            }
        };
        // Get the credit limits for this plan
        const limits = creditLimits[planId] || creditLimits.team_support;
        // Get the team credits document
        const teamCreditsRef = admin.firestore().collection('teamCredits').doc(teamId);
        const teamCreditsDoc = await teamCreditsRef.get();
        if (teamCreditsDoc.exists) {
            // Update existing team credits
            await teamCreditsRef.update({
                'prospectingCredits.total': limits.prospecting,
                'leadCredits.total': limits.leads,
                'widgetCredits.total': limits.widgets,
                'prospectingCredits.lastRefillDate': admin.firestore.FieldValue.serverTimestamp(),
                'leadCredits.lastRefillDate': admin.firestore.FieldValue.serverTimestamp(),
                subscriptionId,
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
        }
        else {
            // Create new team credits
            await teamCreditsRef.set({
                teamId,
                prospectingCredits: {
                    total: limits.prospecting,
                    used: 0,
                    lastRefillDate: admin.firestore.FieldValue.serverTimestamp()
                },
                leadCredits: {
                    total: limits.leads,
                    used: 0,
                    lastRefillDate: admin.firestore.FieldValue.serverTimestamp()
                },
                widgetCredits: {
                    total: limits.widgets,
                    used: 0
                },
                subscriptionId,
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
        }
        v2_1.logger.info(`Provisioned credits for team ${teamId} with plan ${planId}`);
    }
    catch (error) {
        v2_1.logger.error('Error provisioning team credits:', error);
        throw error;
    }
}
/**
 * Get the team ID for a user
 * @param userId The user ID
 * @returns The team ID or null if not found
 */
async function getUserTeamId(userId) {
    try {
        // Check if the user is a member of a team
        const teamMemberDoc = await admin.firestore().collection('teamMembers').doc(userId).get();
        if (teamMemberDoc.exists) {
            const teamMemberData = teamMemberDoc.data();
            return teamMemberData?.teamId || null;
        }
        // If no team membership found, check if the user has created a team
        const teamsQuery = await admin.firestore()
            .collection('teams')
            .where('ownerId', '==', userId)
            .limit(1)
            .get();
        if (!teamsQuery.empty) {
            return teamsQuery.docs[0].id;
        }
        // No team found, return null
        return null;
    }
    catch (error) {
        v2_1.logger.error('Error getting user team ID:', error);
        return null;
    }
}
//# sourceMappingURL=teamCredits.js.map