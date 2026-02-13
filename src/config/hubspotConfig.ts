/**
 * HubSpot API Configuration
 */

import { HubspotAuthConfig } from "@/services/crm/hubspotTypes";

// Default HubSpot API endpoints
export const HUBSPOT_API_BASE_URL = "https://api.hubapi.com";
export const HUBSPOT_AUTH_URL = "https://app.hubspot.com/oauth/authorize";
export const HUBSPOT_TOKEN_URL = "https://api.hubapi.com/oauth/v1/token";
export const HUBSPOT_API_KEY = import.meta.env.VITE_HUBSPOT_API_KEY || "eu1-ace1-298d-462a-9109-b5cae552d027";

// HubSpot OAuth configuration
// These values should be stored in environment variables in production
export const hubspotAuthConfig: HubspotAuthConfig = {
  clientId: import.meta.env.VITE_HUBSPOT_CLIENT_ID || "",
  clientSecret: import.meta.env.VITE_HUBSPOT_CLIENT_SECRET || "",
  redirectUri: import.meta.env.VITE_HUBSPOT_REDIRECT_URI || "http://localhost:5173/auth/hubspot/callback",
  scopes: [
    "crm.objects.contacts.read",
    "crm.objects.contacts.write",
    "crm.objects.deals.read",
    "crm.objects.deals.write",
    "automation",
    "oauth"
  ]
};

// HubSpot API endpoints
export const HUBSPOT_ENDPOINTS = {
  // Contact endpoints
  contacts: {
    getByEmail: () => `/crm/v3/objects/contacts/search`,
    getById: (id: string) => `/crm/v3/objects/contacts/${id}`,
    create: `/crm/v3/objects/contacts`,
    update: (id: string) => `/crm/v3/objects/contacts/${id}`,
    batchRead: `/crm/v3/objects/contacts/batch/read`,
  },
  
  // Company endpoints
  companies: {
    getById: (id: string) => `/crm/v3/objects/companies/${id}`,
    getByDomain: `/crm/v3/objects/companies/search`,
    create: `/crm/v3/objects/companies`,
    update: (id: string) => `/crm/v3/objects/companies/${id}`,
  },
  
  // Deal endpoints
  deals: {
    getById: (id: string) => `/crm/v3/objects/deals/${id}`,
    getAll: `/crm/v3/objects/deals`,
    create: `/crm/v3/objects/deals`,
    update: (id: string) => `/crm/v3/objects/deals/${id}`,
    search: `/crm/v3/objects/deals/search`,
  },
  
  // Associations endpoints
  associations: {
    create: (fromObjectType: string, fromObjectId: string, toObjectType: string) => 
      `/crm/v3/objects/${fromObjectType}/${fromObjectId}/associations/${toObjectType}`,
    getAll: (fromObjectType: string, fromObjectId: string, toObjectType: string) => 
      `/crm/v3/objects/${fromObjectType}/${fromObjectId}/associations/${toObjectType}`,
  },
  
  // Pipeline endpoints
  pipelines: {
    getAll: (objectType: string) => `/crm/v3/pipelines/${objectType}`,
  },
  
  // Task endpoints
  tasks: {
    create: `/crm/v3/objects/tasks`,
    update: (id: string) => `/crm/v3/objects/tasks/${id}`,
    getById: (id: string) => `/crm/v3/objects/tasks/${id}`,
  },
};

// Default properties to fetch for each object type
export const DEFAULT_PROPERTIES = {
  contacts: [
    "email",
    "firstname",
    "lastname",
    "phone",
    "company",
    "jobtitle",
    "hs_lead_status",
    "lifecyclestage",
    "createdate",
    "lastmodifieddate"
  ],
  companies: [
    "name",
    "domain",
    "industry",
    "website",
    "phone",
    "address",
    "city",
    "state",
    "zip",
    "country",
    "annualrevenue",
    "numberofemployees"
  ],
  deals: [
    "dealname",
    "amount",
    "dealstage",
    "pipeline",
    "closedate",
    "createdate",
    "hs_lastmodifieddate",
    "hs_probability",
    "dealtype"
  ],
  tasks: [
    "hs_task_subject",
    "hs_task_status",
    "hs_task_priority",
    "hs_task_body",
    "hs_timestamp",
    "hs_task_type"
  ]
};

// Mock data configuration
export const USE_MOCK_DATA = import.meta.env.MODE !== "production";
