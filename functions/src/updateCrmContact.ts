import { onCall, CallableRequest } from "firebase-functions/v2/https";
import { Client } from '@hubspot/api-client';
import { FilterOperatorEnum } from '@hubspot/api-client/lib/codegen/crm/objects';
import { HUBSPOT_CLIENT_ID, HUBSPOT_CLIENT_SECRET, assertTeamMember, getHubspotAccessToken } from "./hubspotShared";

interface UpdateCrmContactRequest {
  email: string;
  updates: Record<string, any>;
}

/**
 * Updates a HubSpot contact with new information
 * Called by the Copilot service for CRM updates
 */
export const updateCrmContact = onCall(
  {
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [HUBSPOT_CLIENT_ID, HUBSPOT_CLIENT_SECRET]
  },
  async (request: CallableRequest<UpdateCrmContactRequest>): Promise<{ success: boolean; message: string }> => {
    try {
      const { email, updates } = request.data;

      if (!email || !updates) {
        throw new Error("Email and updates are required");
      }

      const teamId = (request.data as any).teamId;
      if (!teamId || !request.auth) {
        throw new Error("Team authentication required");
      }
      await assertTeamMember(request.auth.uid, teamId);

      const accessToken = await getHubspotAccessToken(teamId);

      // Initialize HubSpot client
      const client = new Client({ accessToken });

      // First, find the contact by email
      const searchResponse = await client.crm.contacts.searchApi.doSearch({
        filterGroups: [{
          filters: [{
            propertyName: 'email',
            operator: FilterOperatorEnum.Eq,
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
      const properties = Object.fromEntries(
        Object.entries(updates)
          .filter(([, value]) => value !== undefined && value !== null)
          .map(([key, value]) => [key, String(value)])
      );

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

    } catch (error: any) {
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
  }
);
