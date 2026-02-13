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
exports.onLeadCreated = void 0;
/**
 * Lead Management Functions
 *
 * This module provides Firebase Functions for lead management.
 */
const firestore_1 = require("firebase-functions/v2/firestore");
const admin = __importStar(require("firebase-admin"));
const logger_1 = require("./utils/logger");
// Create a logger for this module
const logger = (0, logger_1.createLogger)('LeadManagement');
/**
 * Handle new lead creation
 *
 * This function is triggered when a new lead is created in Firestore.
 * It sends notifications to the sales team.
 */
exports.onLeadCreated = (0, firestore_1.onDocumentCreated)('leads/{leadId}', async (event) => {
    const snapshot = event.data.after;
    const leadId = event.params.leadId;
    // Check if document exists
    if (!snapshot || !snapshot.exists) {
        console.log('No data found for lead creation');
        return null;
    }
    // FIRST - Test if function is triggered at all
    console.log('🔥🔥🔥 FUNCTION TRIGGERED! onLeadCreated is working! 🔥🔥🔥');
    const data = snapshot.data();
    if (!data) {
        console.log('No data in document');
        return null;
    }
    logger.info(`New lead created: ${leadId}`, { data });
    console.log(`[LEAD CREATED] ID: ${leadId}, Type: ${data.type}, Email: ${data.email}`);
    const customerName = data.name || data.customerName || 'Unknown';
    const customerEmail = data.email || data.customerEmail || 'Unknown';
    const type = data.type || 'activity';
    console.log(`[LEAD PROCESSING] Name: ${customerName}, Email: ${customerEmail}, Type: ${type}`);
    const message = `New ${type === 'call_request' ? 'Call Request' : type === 'demo_booking' ? 'Demo Booking' : 'Sales Activity'}:\n*Name:* ${customerName}\n*Email:* ${customerEmail}`;
    // Send Slack notification
    try {
        const slackWebhookUrl = process.env.SLACK_WEBHOOK_URL;
        if (slackWebhookUrl) {
            await fetch(slackWebhookUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: message }),
            });
            logger.info('Sent Slack notification');
        }
        else {
            logger.warn('SLACK_WEBHOOK_URL not set');
        }
    }
    catch (error) {
        logger.error('Error sending Slack notification:', error);
    }
    // Send email notification using Firebase Trigger Email extension (same as invitations)
    try {
        console.log(`[EMAIL] Preparing email for lead type: ${type}`);
        if (type === 'early_access_signup') {
            console.log(`[EMAIL] Creating thank you email document for: ${customerEmail}`);
            // Create email document for Firebase Trigger Email extension (exact same structure as invitations)
            const emailDoc = {
                to: [customerEmail],
                from: 'hello@adealo.com',
                replyTo: 'hello@adealo.com',
                template: {
                    name: 'thank-you-email',
                    data: {
                        customerName: customerName,
                        // Add other dynamic data as needed
                    }
                },
                // Add metadata for tracking (same as invitations)
                metadata: {
                    leadId: leadId,
                    type: 'thank-you-email',
                    source: data.source || 'unknown'
                }
            };
            console.log(`[EMAIL] Email document:`, emailDoc);
            // Add to mail collection - Firebase Trigger Email extension will process this
            const db = admin.firestore();
            const mailDocRef = await db.collection('mail').add(emailDoc);
            console.log(`[EMAIL] Thank you email document created with ID: ${mailDocRef.id}`);
            console.log(`[EMAIL] Document created successfully for ${customerEmail}`);
            logger.info(`Sent "thank you" email to ${customerEmail} for early access signup.`);
        }
        else {
            console.log(`[EMAIL] Creating sales team notification for type: ${type}`);
            // Create email document for sales team notification
            const emailDoc = {
                to: ['founder@adealo.com'],
                from: 'founder@adealo.com',
                replyTo: 'founder@adealo.com',
                template: {
                    name: 'sales-notification',
                    data: {
                        customerName: customerName,
                        customerEmail: customerEmail,
                        type: type,
                        leadId: leadId
                    }
                },
                metadata: {
                    leadId: leadId,
                    type: 'sales-notification',
                    leadType: type
                }
            };
            const db = admin.firestore();
            await db.collection('mail').add(emailDoc);
            console.log(`[EMAIL] Sales team notification created successfully`);
            logger.info('Sent sales team notification email');
        }
    }
    catch (error) {
        console.error(`[EMAIL] Error creating email document:`, error);
        logger.error('Error sending email notification:', error);
    }
    return { success: true };
});
//# sourceMappingURL=leads.js.map