"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hubspotGetContactActivities = exports.hubspotGetPipelines = exports.hubspotCreateTask = exports.hubspotCreateDeal = exports.hubspotUpsertContact = exports.hubspotGetContactDeals = exports.hubspotLookupCompanyByDomain = exports.hubspotLookupCompany = exports.hubspotLookupContact = exports.hubspotCheckConnection = void 0;
const https_1 = require("firebase-functions/v2/https");
const api_client_1 = require("@hubspot/api-client");
const objects_1 = require("@hubspot/api-client/lib/codegen/crm/objects");
const hubspotShared_1 = require("./hubspotShared");
const buildClient = async (teamId) => {
    const accessToken = await (0, hubspotShared_1.getHubspotAccessToken)(teamId);
    return new api_client_1.Client({ accessToken });
};
exports.hubspotCheckConnection = (0, https_1.onCall)({
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [hubspotShared_1.HUBSPOT_CLIENT_ID, hubspotShared_1.HUBSPOT_CLIENT_SECRET]
}, async (request) => {
    if (!request.auth) {
        throw new Error("Authentication required");
    }
    const { teamId } = request.data;
    if (!teamId) {
        throw new Error("teamId is required");
    }
    await (0, hubspotShared_1.assertTeamMember)(request.auth.uid, teamId);
    try {
        const client = await buildClient(teamId);
        await client.crm.contacts.basicApi.getPage(1);
        return { connected: true };
    }
    catch (error) {
        return { connected: false, error: error?.message || "Connection failed" };
    }
});
exports.hubspotLookupContact = (0, https_1.onCall)({
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [hubspotShared_1.HUBSPOT_CLIENT_ID, hubspotShared_1.HUBSPOT_CLIENT_SECRET]
}, async (request) => {
    if (!request.auth) {
        throw new Error("Authentication required");
    }
    const { teamId, email } = request.data;
    if (!teamId || !email) {
        throw new Error("teamId and email are required");
    }
    await (0, hubspotShared_1.assertTeamMember)(request.auth.uid, teamId);
    const client = await buildClient(teamId);
    const searchResponse = await client.crm.contacts.searchApi.doSearch({
        filterGroups: [
            {
                filters: [
                    {
                        propertyName: "email",
                        operator: objects_1.FilterOperatorEnum.Eq,
                        value: email
                    }
                ]
            }
        ],
        properties: hubspotShared_1.HUBSPOT_DEFAULT_PROPERTIES.contacts,
        limit: 1
    });
    if (!searchResponse.results || searchResponse.results.length === 0) {
        return { contact: null };
    }
    const contact = searchResponse.results[0];
    return {
        contact: {
            id: contact.id,
            properties: contact.properties,
            createdAt: typeof contact.createdAt === "string" ? contact.createdAt : undefined,
            updatedAt: typeof contact.updatedAt === "string" ? contact.updatedAt : undefined
        }
    };
});
exports.hubspotLookupCompany = (0, https_1.onCall)({
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [hubspotShared_1.HUBSPOT_CLIENT_ID, hubspotShared_1.HUBSPOT_CLIENT_SECRET]
}, async (request) => {
    if (!request.auth) {
        throw new Error("Authentication required");
    }
    const { teamId, companyId } = request.data;
    if (!teamId || !companyId) {
        throw new Error("teamId and companyId are required");
    }
    await (0, hubspotShared_1.assertTeamMember)(request.auth.uid, teamId);
    const client = await buildClient(teamId);
    const response = await client.crm.companies.basicApi.getById(companyId, hubspotShared_1.HUBSPOT_DEFAULT_PROPERTIES.companies);
    return {
        company: {
            id: response.id,
            properties: response.properties
        }
    };
});
exports.hubspotLookupCompanyByDomain = (0, https_1.onCall)({
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [hubspotShared_1.HUBSPOT_CLIENT_ID, hubspotShared_1.HUBSPOT_CLIENT_SECRET]
}, async (request) => {
    if (!request.auth) {
        throw new Error("Authentication required");
    }
    const { teamId, domain } = request.data;
    if (!teamId || !domain) {
        throw new Error("teamId and domain are required");
    }
    await (0, hubspotShared_1.assertTeamMember)(request.auth.uid, teamId);
    const client = await buildClient(teamId);
    const searchRequest = {
        filterGroups: [
            {
                filters: [
                    {
                        propertyName: "domain",
                        operator: objects_1.FilterOperatorEnum.Eq,
                        value: domain
                    }
                ]
            }
        ],
        properties: hubspotShared_1.HUBSPOT_DEFAULT_PROPERTIES.companies,
        limit: 1
    };
    const response = await client.crm.companies.searchApi.doSearch(searchRequest);
    if (!response.results || response.results.length === 0) {
        return { company: null };
    }
    return {
        company: {
            id: response.results[0].id,
            properties: response.results[0].properties
        }
    };
});
exports.hubspotGetContactDeals = (0, https_1.onCall)({
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [hubspotShared_1.HUBSPOT_CLIENT_ID, hubspotShared_1.HUBSPOT_CLIENT_SECRET]
}, async (request) => {
    if (!request.auth) {
        throw new Error("Authentication required");
    }
    const { teamId, contactId } = request.data;
    if (!teamId || !contactId) {
        throw new Error("teamId and contactId are required");
    }
    await (0, hubspotShared_1.assertTeamMember)(request.auth.uid, teamId);
    const client = await buildClient(teamId);
    const searchRequest = {
        filterGroups: [
            {
                filters: [
                    {
                        propertyName: "associations.contact",
                        operator: objects_1.FilterOperatorEnum.Eq,
                        value: contactId
                    }
                ]
            }
        ],
        properties: hubspotShared_1.HUBSPOT_DEFAULT_PROPERTIES.deals,
        limit: 100
    };
    const response = await client.crm.deals.searchApi.doSearch(searchRequest);
    return {
        deals: response.results.map((deal) => ({
            id: deal.id,
            properties: deal.properties,
            associations: { contacts: [{ id: contactId }] }
        }))
    };
});
exports.hubspotUpsertContact = (0, https_1.onCall)({
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [hubspotShared_1.HUBSPOT_CLIENT_ID, hubspotShared_1.HUBSPOT_CLIENT_SECRET]
}, async (request) => {
    if (!request.auth) {
        throw new Error("Authentication required");
    }
    const { teamId, contact } = request.data;
    if (!teamId || !contact) {
        throw new Error("teamId and contact are required");
    }
    await (0, hubspotShared_1.assertTeamMember)(request.auth.uid, teamId);
    const client = await buildClient(teamId);
    const properties = contact.properties
        ? Object.fromEntries(Object.entries(contact.properties)
            .filter(([, value]) => value !== undefined && value !== null)
            .map(([key, value]) => [key, String(value)]))
        : {};
    if (contact.id) {
        const response = await client.crm.contacts.basicApi.update(contact.id, { properties });
        return {
            contact: {
                id: response.id,
                properties: response.properties,
                createdAt: typeof response.createdAt === "string" ? response.createdAt : undefined,
                updatedAt: typeof response.updatedAt === "string" ? response.updatedAt : undefined
            }
        };
    }
    const response = await client.crm.contacts.basicApi.create({ properties });
    return {
        contact: {
            id: response.id,
            properties: response.properties,
            createdAt: typeof response.createdAt === "string" ? response.createdAt : undefined,
            updatedAt: typeof response.updatedAt === "string" ? response.updatedAt : undefined
        }
    };
});
exports.hubspotCreateDeal = (0, https_1.onCall)({
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [hubspotShared_1.HUBSPOT_CLIENT_ID, hubspotShared_1.HUBSPOT_CLIENT_SECRET]
}, async (request) => {
    if (!request.auth) {
        throw new Error("Authentication required");
    }
    const { teamId, deal, contactId } = request.data;
    if (!teamId || !deal || !contactId) {
        throw new Error("teamId, deal, and contactId are required");
    }
    await (0, hubspotShared_1.assertTeamMember)(request.auth.uid, teamId);
    const client = await buildClient(teamId);
    const properties = deal.properties
        ? Object.fromEntries(Object.entries(deal.properties)
            .filter(([, value]) => value !== undefined && value !== null)
            .map(([key, value]) => [key, String(value)]))
        : {};
    const response = await client.crm.deals.basicApi.create({
        properties,
        associations: [
            {
                to: { id: contactId },
                types: [
                    {
                        associationCategory: objects_1.AssociationSpecAssociationCategoryEnum.HubspotDefined,
                        associationTypeId: 3
                    }
                ]
            }
        ]
    });
    return {
        deal: {
            id: response.id,
            properties: response.properties,
            associations: { contacts: [{ id: contactId }] }
        }
    };
});
exports.hubspotCreateTask = (0, https_1.onCall)({
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [hubspotShared_1.HUBSPOT_CLIENT_ID, hubspotShared_1.HUBSPOT_CLIENT_SECRET]
}, async (request) => {
    if (!request.auth) {
        throw new Error("Authentication required");
    }
    const { teamId, task, contactId } = request.data;
    if (!teamId || !task || !contactId) {
        throw new Error("teamId, task, and contactId are required");
    }
    await (0, hubspotShared_1.assertTeamMember)(request.auth.uid, teamId);
    const client = await buildClient(teamId);
    const properties = task.properties
        ? Object.fromEntries(Object.entries(task.properties)
            .filter(([, value]) => value !== undefined && value !== null)
            .map(([key, value]) => [key, String(value)]))
        : {};
    const response = await client.crm.objects.basicApi.create("tasks", {
        properties,
        associations: [
            {
                to: { id: contactId },
                types: [
                    {
                        associationCategory: objects_1.AssociationSpecAssociationCategoryEnum.HubspotDefined,
                        associationTypeId: 1
                    }
                ]
            }
        ]
    });
    return {
        task: {
            id: response.id,
            properties: response.properties,
            associations: { contacts: [{ id: contactId }] }
        }
    };
});
exports.hubspotGetPipelines = (0, https_1.onCall)({
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [hubspotShared_1.HUBSPOT_CLIENT_ID, hubspotShared_1.HUBSPOT_CLIENT_SECRET]
}, async (request) => {
    if (!request.auth) {
        throw new Error("Authentication required");
    }
    const { teamId } = request.data;
    if (!teamId) {
        throw new Error("teamId is required");
    }
    await (0, hubspotShared_1.assertTeamMember)(request.auth.uid, teamId);
    const client = await buildClient(teamId);
    const response = await client.crm.pipelines.pipelinesApi.getAll("deals");
    return {
        pipelines: response.results.map((pipeline) => ({
            id: pipeline.id,
            label: pipeline.label,
            displayOrder: pipeline.displayOrder,
            stages: pipeline.stages.map((stage) => ({
                id: stage.id,
                label: stage.label,
                displayOrder: stage.displayOrder,
                probability: typeof stage.metadata?.probability === "string"
                    ? parseFloat(stage.metadata.probability)
                    : (stage.metadata?.probability || 0)
            }))
        }))
    };
});
exports.hubspotGetContactActivities = (0, https_1.onCall)({
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [hubspotShared_1.HUBSPOT_CLIENT_ID, hubspotShared_1.HUBSPOT_CLIENT_SECRET]
}, async (request) => {
    if (!request.auth) {
        throw new Error("Authentication required");
    }
    const { teamId, contactId } = request.data;
    if (!teamId || !contactId) {
        throw new Error("teamId and contactId are required");
    }
    await (0, hubspotShared_1.assertTeamMember)(request.auth.uid, teamId);
    // Placeholder until engagement APIs are wired.
    return {
        activities: []
    };
});
//# sourceMappingURL=hubspotProxy.js.map