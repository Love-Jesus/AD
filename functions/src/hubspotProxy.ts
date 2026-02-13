import { onCall } from "firebase-functions/v2/https";
import { Client } from "@hubspot/api-client";
import {
  FilterOperatorEnum,
  AssociationSpecAssociationCategoryEnum
} from "@hubspot/api-client/lib/codegen/crm/objects";
import {
  assertTeamMember,
  getHubspotAccessToken,
  HUBSPOT_CLIENT_ID,
  HUBSPOT_CLIENT_SECRET,
  HUBSPOT_DEFAULT_PROPERTIES
} from "./hubspotShared";

const buildClient = async (teamId: string) => {
  const accessToken = await getHubspotAccessToken(teamId);
  return new Client({ accessToken });
};

export const hubspotCheckConnection = onCall(
  {
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [HUBSPOT_CLIENT_ID, HUBSPOT_CLIENT_SECRET]
  },
  async (request) => {
    if (!request.auth) {
      throw new Error("Authentication required");
    }
    const { teamId } = request.data as { teamId?: string };
    if (!teamId) {
      throw new Error("teamId is required");
    }
    await assertTeamMember(request.auth.uid, teamId);

    try {
      const client = await buildClient(teamId);
      await client.crm.contacts.basicApi.getPage(1);
      return { connected: true };
    } catch (error: any) {
      return { connected: false, error: error?.message || "Connection failed" };
    }
  }
);

export const hubspotLookupContact = onCall(
  {
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [HUBSPOT_CLIENT_ID, HUBSPOT_CLIENT_SECRET]
  },
  async (request) => {
    if (!request.auth) {
      throw new Error("Authentication required");
    }
    const { teamId, email } = request.data as { teamId?: string; email?: string };
    if (!teamId || !email) {
      throw new Error("teamId and email are required");
    }
    await assertTeamMember(request.auth.uid, teamId);

    const client = await buildClient(teamId);
    const searchResponse = await client.crm.contacts.searchApi.doSearch({
      filterGroups: [
        {
          filters: [
            {
              propertyName: "email",
              operator: FilterOperatorEnum.Eq,
              value: email
            }
          ]
        }
      ],
      properties: HUBSPOT_DEFAULT_PROPERTIES.contacts,
      limit: 1
    });

    if (!searchResponse.results || searchResponse.results.length === 0) {
      return { contact: null };
    }

    const contact = searchResponse.results[0];
    return {
      contact: {
        id: contact.id,
        properties: contact.properties as Record<string, string>,
        createdAt: typeof contact.createdAt === "string" ? contact.createdAt : undefined,
        updatedAt: typeof contact.updatedAt === "string" ? contact.updatedAt : undefined
      }
    };
  }
);

export const hubspotLookupCompany = onCall(
  {
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [HUBSPOT_CLIENT_ID, HUBSPOT_CLIENT_SECRET]
  },
  async (request) => {
    if (!request.auth) {
      throw new Error("Authentication required");
    }
    const { teamId, companyId } = request.data as { teamId?: string; companyId?: string };
    if (!teamId || !companyId) {
      throw new Error("teamId and companyId are required");
    }
    await assertTeamMember(request.auth.uid, teamId);

    const client = await buildClient(teamId);
    const response = await client.crm.companies.basicApi.getById(companyId, HUBSPOT_DEFAULT_PROPERTIES.companies);
    return {
      company: {
        id: response.id,
        properties: response.properties as Record<string, string>
      }
    };
  }
);

export const hubspotLookupCompanyByDomain = onCall(
  {
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [HUBSPOT_CLIENT_ID, HUBSPOT_CLIENT_SECRET]
  },
  async (request) => {
    if (!request.auth) {
      throw new Error("Authentication required");
    }
    const { teamId, domain } = request.data as { teamId?: string; domain?: string };
    if (!teamId || !domain) {
      throw new Error("teamId and domain are required");
    }
    await assertTeamMember(request.auth.uid, teamId);

    const client = await buildClient(teamId);
    const searchRequest = {
      filterGroups: [
        {
          filters: [
            {
              propertyName: "domain",
              operator: FilterOperatorEnum.Eq,
              value: domain
            }
          ]
        }
      ],
      properties: HUBSPOT_DEFAULT_PROPERTIES.companies,
      limit: 1
    };
    const response = await client.crm.companies.searchApi.doSearch(searchRequest);
    if (!response.results || response.results.length === 0) {
      return { company: null };
    }
    return {
      company: {
        id: response.results[0].id,
        properties: response.results[0].properties as Record<string, string>
      }
    };
  }
);

export const hubspotGetContactDeals = onCall(
  {
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [HUBSPOT_CLIENT_ID, HUBSPOT_CLIENT_SECRET]
  },
  async (request) => {
    if (!request.auth) {
      throw new Error("Authentication required");
    }
    const { teamId, contactId } = request.data as { teamId?: string; contactId?: string };
    if (!teamId || !contactId) {
      throw new Error("teamId and contactId are required");
    }
    await assertTeamMember(request.auth.uid, teamId);

    const client = await buildClient(teamId);
    const searchRequest = {
      filterGroups: [
        {
          filters: [
            {
              propertyName: "associations.contact",
              operator: FilterOperatorEnum.Eq,
              value: contactId
            }
          ]
        }
      ],
      properties: HUBSPOT_DEFAULT_PROPERTIES.deals,
      limit: 100
    };
    const response = await client.crm.deals.searchApi.doSearch(searchRequest);
    return {
      deals: response.results.map((deal) => ({
        id: deal.id,
        properties: deal.properties as Record<string, string>,
        associations: { contacts: [{ id: contactId }] }
      }))
    };
  }
);

export const hubspotUpsertContact = onCall(
  {
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [HUBSPOT_CLIENT_ID, HUBSPOT_CLIENT_SECRET]
  },
  async (request) => {
    if (!request.auth) {
      throw new Error("Authentication required");
    }
    const { teamId, contact } = request.data as { teamId?: string; contact?: Record<string, any> };
    if (!teamId || !contact) {
      throw new Error("teamId and contact are required");
    }
    await assertTeamMember(request.auth.uid, teamId);

    const client = await buildClient(teamId);
    const properties = contact.properties
      ? Object.fromEntries(
          Object.entries(contact.properties)
            .filter(([, value]) => value !== undefined && value !== null)
            .map(([key, value]) => [key, String(value)])
        )
      : {};

    if (contact.id) {
      const response = await client.crm.contacts.basicApi.update(contact.id, { properties });
      return {
        contact: {
          id: response.id,
          properties: response.properties as Record<string, string>,
          createdAt: typeof response.createdAt === "string" ? response.createdAt : undefined,
          updatedAt: typeof response.updatedAt === "string" ? response.updatedAt : undefined
        }
      };
    }

    const response = await client.crm.contacts.basicApi.create({ properties });
    return {
      contact: {
        id: response.id,
        properties: response.properties as Record<string, string>,
        createdAt: typeof response.createdAt === "string" ? response.createdAt : undefined,
        updatedAt: typeof response.updatedAt === "string" ? response.updatedAt : undefined
      }
    };
  }
);

export const hubspotCreateDeal = onCall(
  {
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [HUBSPOT_CLIENT_ID, HUBSPOT_CLIENT_SECRET]
  },
  async (request) => {
    if (!request.auth) {
      throw new Error("Authentication required");
    }
    const { teamId, deal, contactId } = request.data as {
      teamId?: string;
      deal?: Record<string, any>;
      contactId?: string;
    };
    if (!teamId || !deal || !contactId) {
      throw new Error("teamId, deal, and contactId are required");
    }
    await assertTeamMember(request.auth.uid, teamId);

    const client = await buildClient(teamId);
    const properties = deal.properties
      ? Object.fromEntries(
          Object.entries(deal.properties)
            .filter(([, value]) => value !== undefined && value !== null)
            .map(([key, value]) => [key, String(value)])
        )
      : {};

    const response = await client.crm.deals.basicApi.create({
      properties,
      associations: [
        {
          to: { id: contactId },
          types: [
            {
              associationCategory: AssociationSpecAssociationCategoryEnum.HubspotDefined,
              associationTypeId: 3
            }
          ]
        }
      ]
    });

    return {
      deal: {
        id: response.id,
        properties: response.properties as Record<string, string>,
        associations: { contacts: [{ id: contactId }] }
      }
    };
  }
);

export const hubspotCreateTask = onCall(
  {
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [HUBSPOT_CLIENT_ID, HUBSPOT_CLIENT_SECRET]
  },
  async (request) => {
    if (!request.auth) {
      throw new Error("Authentication required");
    }
    const { teamId, task, contactId } = request.data as {
      teamId?: string;
      task?: Record<string, any>;
      contactId?: string;
    };
    if (!teamId || !task || !contactId) {
      throw new Error("teamId, task, and contactId are required");
    }
    await assertTeamMember(request.auth.uid, teamId);

    const client = await buildClient(teamId);
    const properties = task.properties
      ? Object.fromEntries(
          Object.entries(task.properties)
            .filter(([, value]) => value !== undefined && value !== null)
            .map(([key, value]) => [key, String(value)])
        )
      : {};

    const response = await client.crm.objects.basicApi.create("tasks", {
      properties,
      associations: [
        {
          to: { id: contactId },
          types: [
            {
              associationCategory: AssociationSpecAssociationCategoryEnum.HubspotDefined,
              associationTypeId: 1
            }
          ]
        }
      ]
    });

    return {
      task: {
        id: response.id,
        properties: response.properties as Record<string, string>,
        associations: { contacts: [{ id: contactId }] }
      }
    };
  }
);

export const hubspotGetPipelines = onCall(
  {
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [HUBSPOT_CLIENT_ID, HUBSPOT_CLIENT_SECRET]
  },
  async (request) => {
    if (!request.auth) {
      throw new Error("Authentication required");
    }
    const { teamId } = request.data as { teamId?: string };
    if (!teamId) {
      throw new Error("teamId is required");
    }
    await assertTeamMember(request.auth.uid, teamId);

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
          probability:
            typeof stage.metadata?.probability === "string"
              ? parseFloat(stage.metadata.probability)
              : (stage.metadata?.probability as number || 0)
        }))
      }))
    };
  }
);

export const hubspotGetContactActivities = onCall(
  {
    enforceAppCheck: true,
    region: "us-central1",
    secrets: [HUBSPOT_CLIENT_ID, HUBSPOT_CLIENT_SECRET]
  },
  async (request) => {
    if (!request.auth) {
      throw new Error("Authentication required");
    }
    const { teamId, contactId } = request.data as { teamId?: string; contactId?: string };
    if (!teamId || !contactId) {
      throw new Error("teamId and contactId are required");
    }
    await assertTeamMember(request.auth.uid, teamId);

    // Placeholder until engagement APIs are wired.
    return {
      activities: []
    };
  }
);
