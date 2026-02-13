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
exports.checkExpiredInvitations = exports.sendInvitationEmail = exports.getInvitationByTokenHttp = void 0;
const https_1 = require("firebase-functions/v2/https");
const scheduler_1 = require("firebase-functions/v2/scheduler");
const params_1 = require("firebase-functions/params");
const admin = __importStar(require("firebase-admin"));
const resend_1 = require("resend");
const cors = require("cors");
// Define secrets for Firebase Functions v2
const resendApiKey = (0, params_1.defineSecret)('RESEND_API_KEY');
// Initialize Firebase Admin if not already initialized
try {
    admin.initializeApp();
}
catch (error) {
    console.log('Firebase admin already initialized');
}
// Initialize Firestore
const db = admin.firestore();
const corsHandler = cors({ origin: true });
const assertTeamAdmin = async (uid, teamId) => {
    const memberDoc = await db.collection('teamMembers').doc(uid).get();
    if (!memberDoc.exists) {
        throw new Error('Not a team member');
    }
    const data = memberDoc.data();
    if (!data?.teamId || data.teamId !== teamId) {
        throw new Error('Not a team member');
    }
    if (data?.status && data.status !== 'active') {
        throw new Error('Team membership inactive');
    }
    const isAdmin = data?.role === 'admin' || data?.teamOwnerId === uid;
    if (isAdmin)
        return;
    const teamDoc = await db.collection('teams').doc(teamId).get();
    if (teamDoc.exists) {
        const teamData = teamDoc.data();
        if (teamData?.ownerId === uid)
            return;
    }
    throw new Error('Admin access required');
};
/**
 * Fetch invitation details by token (public)
 * Used for pre-signup validation without exposing Firestore rules.
 */
exports.getInvitationByTokenHttp = (0, https_1.onRequest)(async (req, res) => {
    return corsHandler(req, res, async () => {
        if (req.method === 'OPTIONS') {
            res.status(204).send('');
            return;
        }
        if (req.method !== 'GET') {
            res.status(405).json({ error: 'Method Not Allowed' });
            return;
        }
        const token = req.query.token;
        if (!token || !/^[a-zA-Z0-9_-]+$/.test(token)) {
            res.status(400).json({ error: 'Invalid token' });
            return;
        }
        const invitationQuery = await db.collection('invitations')
            .where('token', '==', token)
            .limit(1)
            .get();
        if (invitationQuery.empty) {
            res.status(404).json({ error: 'Invitation not found' });
            return;
        }
        const invitationDoc = invitationQuery.docs[0];
        const invitationData = invitationDoc.data();
        // Mark expired invitations on lookup
        const expiresAt = invitationData.expiresAt?.toDate?.();
        if (expiresAt && expiresAt.getTime() < Date.now() && invitationData.status === 'pending') {
            try {
                await db.collection('invitations').doc(invitationDoc.id).update({
                    status: 'expired',
                    updatedAt: admin.firestore.FieldValue.serverTimestamp()
                });
                invitationData.status = 'expired';
            }
            catch (error) {
                console.warn('Failed to mark invitation as expired:', error);
            }
        }
        let teamName = null;
        if (invitationData.teamId) {
            const teamDoc = await db.collection('teams').doc(invitationData.teamId).get();
            if (teamDoc.exists) {
                teamName = teamDoc.data()?.name || null;
            }
        }
        res.status(200).json({
            invitation: {
                id: invitationDoc.id,
                ...invitationData,
                teamName
            }
        });
    });
});
/**
 * Send invitation email when a new invitation is created
 * This is a callable function that can be invoked from the client
 */
exports.sendInvitationEmail = (0, https_1.onCall)({ enforceAppCheck: true,
    secrets: [resendApiKey],
    cors: true,
    invoker: 'public'
}, async (request) => {
    // Check if the user is authenticated
    if (!request.auth) {
        throw new Error('The function must be called while authenticated.');
    }
    // Initialize Resend with API key
    const apiKey = resendApiKey.value();
    if (!apiKey) {
        throw new Error('Resend API key not configured');
    }
    const resend = new resend_1.Resend(apiKey);
    try {
        const { invitationId } = request.data;
        if (!invitationId) {
            throw new Error('Invitation ID is required');
        }
        // Get invitation data
        const invitationDoc = await db.collection('invitations').doc(invitationId).get();
        if (!invitationDoc.exists) {
            throw new Error('Invitation not found');
        }
        const invitationData = invitationDoc.data();
        if (!invitationData?.teamId) {
            throw new Error('Invitation missing teamId');
        }
        await assertTeamAdmin(request.auth.uid, invitationData.teamId);
        // Get team information
        const teamDoc = await db.collection('teams').doc(invitationData.teamId).get();
        if (!teamDoc.exists) {
            throw new Error(`Team ${invitationData.teamId} not found`);
        }
        const teamData = teamDoc.data();
        // Get inviter information
        const inviterDoc = await db.collection('users').doc(invitationData.createdBy).get();
        if (!inviterDoc.exists) {
            throw new Error(`Inviter ${invitationData.createdBy} not found`);
        }
        const inviterData = inviterDoc.data();
        // Generate invitation URL
        const baseUrl = 'https://adealo-ce238.web.app'; // Replace with your actual domain
        const invitationUrl = `${baseUrl}/invitation/${invitationData.token}`;
        // Fetch email template from database
        const templateDoc = await db.collection('templates').where('name', '==', 'team-invitation').limit(1).get();
        if (templateDoc.empty) {
            throw new Error('Email template "team-invitation" not found');
        }
        const template = templateDoc.docs[0].data();
        const { html: templateHtml, subject: templateSubject } = template;
        // Replace placeholders in subject
        const subject = templateSubject
            .replace(/\{\{teamName\}\}/g, teamData.name);
        // Replace placeholders in HTML
        const html = templateHtml
            .replace(/\{\{inviterName\}\}/g, inviterData.displayName || 'A team admin')
            .replace(/\{\{teamName\}\}/g, teamData.name)
            .replace(/\{\{role\}\}/g, invitationData.role)
            .replace(/\{\{\{invitationUrl\}\}\}/g, invitationUrl)
            .replace(/\{\{expirationHours\}\}/g, '48');
        console.log(`Sending invitation email to ${invitationData.email}`);
        // Send email using Resend
        await resend.emails.send({
            from: 'noreply@adealo.com', // Replace with your verified sender
            to: invitationData.email,
            subject: subject,
            html: html,
        });
        console.log('Invitation email sent successfully');
        // Update invitation with email sent status
        await db.collection('invitations').doc(invitationId).update({
            emailSent: true,
            emailSentAt: admin.firestore.FieldValue.serverTimestamp()
        });
        return { success: true };
    }
    catch (error) {
        console.error('Error sending invitation email:', error);
        throw new Error('Error sending invitation email');
    }
});
/**
 * Check for expired invitations and mark them as expired
 * This is a callable function that can be invoked from the client
 */
exports.checkExpiredInvitations = (0, scheduler_1.onSchedule)({ schedule: 'every 24 hours', region: 'us-central1' }, async () => {
    try {
        // Use Date object for comparison
        const now = new Date();
        // Get all pending invitations that have expired
        const expiredInvitationsQuery = await db.collection('invitations')
            .where('status', '==', 'pending')
            .where('expiresAt', '<', now)
            .get();
        if (expiredInvitationsQuery.empty) {
            console.log('No expired invitations found');
            return;
        }
        // Update each expired invitation
        const updatePromises = expiredInvitationsQuery.docs.map(docSnapshot => {
            return db.collection('invitations').doc(docSnapshot.id).update({
                status: 'expired',
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
        });
        await Promise.all(updatePromises);
        console.log(`Marked ${expiredInvitationsQuery.size} invitations as expired`);
    }
    catch (error) {
        console.error('Error checking expired invitations:', error);
    }
});
//# sourceMappingURL=invitations.js.map