"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.refreshHubSpotToken = refreshHubSpotToken;
exports.getValidHubSpotToken = getValidHubSpotToken;
const hubspotShared_1 = require("./hubspotShared");
/**
 * Refreshes HubSpot access token using refresh token
 * Call this before every API request to ensure fresh token
 */
async function refreshHubSpotToken(teamId) {
    return await (0, hubspotShared_1.getHubspotAccessToken)(teamId);
}
/**
 * Helper function to get a valid HubSpot access token
 * Automatically refreshes if needed
 */
async function getValidHubSpotToken(teamId) {
    return await refreshHubSpotToken(teamId);
}
//# sourceMappingURL=refreshHubSpotToken.js.map