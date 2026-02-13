import { getHubspotAccessToken } from "./hubspotShared";

/**
 * Refreshes HubSpot access token using refresh token
 * Call this before every API request to ensure fresh token
 */
export async function refreshHubSpotToken(teamId: string): Promise<string> {
  return await getHubspotAccessToken(teamId);
}

/**
 * Helper function to get a valid HubSpot access token
 * Automatically refreshes if needed
 */
export async function getValidHubSpotToken(teamId: string): Promise<string> {
  return await refreshHubSpotToken(teamId);
}
