"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateCrmContact = void 0;
const https_1 = require("firebase-functions/v2/https");
const api_client_1 = require("@hubspot/api-client");
const objects_1 = require("@hubspot/api-client/lib/codegen/crm/objects");
const hubspotShared_1 = require("./hubspotShared");
/**
 * Updates a HubSpot contact with new information
 * Called by the Copilot service for CRM updates
 */
exports.updateCrmContact = (0, https_1.onCall)({
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [hubspotShared_1.HUBSPOT_CLIENT_ID, hubspotShared_1.HUBSPOT_CLIENT_SECRET]
}, async (request) => {
    try {
        const { email, updates } = request.data;
        if (!email || !updates) {
            throw new Error("Email and updates are required");
        }
        const teamId = request.data.teamId;
        if (!teamId || !request.auth) {
            throw new Error("Team authentication required");
        }
        await (0, hubspotShared_1.assertTeamMember)(request.auth.uid, teamId);
        const accessToken = await (0, hubspotShared_1.getHubspotAccessToken)(teamId);
        // Initialize HubSpot client
        const client = new api_client_1.Client({ accessToken });
        // First, find the contact by email
        const searchResponse = await client.crm.contacts.searchApi.doSearch({
            filterGroups: [{
                    filters: [{
                            propertyName: 'email',
                            operator: objects_1.FilterOperatorEnum.Eq,
                            value: email
                        }]
                }],
            limit: 1
        });
        if (!searchResponse.results || searchResponse.results.length === 0) {
            throw new Error(`Contact with email ${email} not found in HubSpot`);
        }
        const contactId = searchResponse.results[0].id;
        // Prepare properties for update
        const properties = Object.fromEntries(Object.entries(updates)
            .filter(([, value]) => value !== undefined && value !== null)
            .map(([key, value]) => [key, String(value)]));
        if (Object.keys(properties).length === 0) {
            throw new Error("No valid properties to update");
        }
        // Update the contact
        await client.crm.contacts.basicApi.update(contactId, { properties });
        console.log(`✅ Updated HubSpot contact ${contactId} with properties:`, Object.keys(properties));
        return {
            success: true,
            message: `Successfully updated contact with ${Object.keys(properties).length} properties`
        };
    }
    catch (error) {
        console.error("❌ Error updating HubSpot contact:", error);
        if (error.message?.includes('not found')) {
            return {
                success: false,
                message: error.message
            };
        }
        return {
            success: false,
            message: `Failed to update CRM contact: ${error.message}`
        };
    }
});
//# sourceMappingURL=updateCrmContact.js.map