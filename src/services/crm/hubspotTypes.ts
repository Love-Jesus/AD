/**
 * Type definitions for HubSpot API integration
 */

// HubSpot Authentication Types
export interface HubspotAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scopes: string[];
}

export interface HubspotTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

// HubSpot Contact Types
export interface HubspotContact {
  id: string;
  properties: {
    email?: string;
    firstname?: string;
    lastname?: string;
    phone?: string;
    company?: string;
    jobtitle?: string;
    hs_lead_status?: string;
    lifecyclestage?: string;
    createdate?: string;
    lastmodifieddate?: string;
    [key: string]: string | undefined;
  };
  createdAt?: string;
  updatedAt?: string;
}

// HubSpot Company Types
export interface HubspotCompany {
  id: string;
  properties: {
    name?: string;
    domain?: string;
    industry?: string;
    website?: string;
    phone?: string;
    address?: string;
    city?: string;
    state?: string;
    zip?: string;
    country?: string;
    annualrevenue?: string;
    numberofemployees?: string;
    [key: string]: string | undefined;
  };
}

// HubSpot Deal Types
export interface HubspotDeal {
  id: string;
  properties: {
    dealname?: string;
    amount?: string;
    dealstage?: string;
    pipeline?: string;
    closedate?: string;
    createdate?: string;
    hs_lastmodifieddate?: string;
    hs_probability?: string;
    dealtype?: string;
    [key: string]: string | undefined;
  };
  associations?: {
    contacts?: Array<{ id: string }>;
    companies?: Array<{ id: string }>;
  };
}

// HubSpot Activity Types
export interface HubspotActivity {
  id: string;
  type: string;
  timestamp: string;
  title: string;
  description?: string;
  contactId?: string;
  companyId?: string;
  dealId?: string;
}

// HubSpot Task Types
export interface HubspotTask {
  id: string;
  properties: {
    hs_task_subject?: string;
    hs_task_status?: string;
    hs_task_priority?: string;
    hs_task_body?: string;
    hs_timestamp?: string;
    hs_task_type?: string;
    [key: string]: string | undefined;
  };
  associations?: {
    contacts?: Array<{ id: string }>;
    companies?: Array<{ id: string }>;
    deals?: Array<{ id: string }>;
  };
}

// HubSpot Pipeline Types
export interface HubspotPipelineStage {
  id: string;
  label: string;
  displayOrder: number;
  probability: number;
}

export interface HubspotPipeline {
  id: string;
  label: string;
  displayOrder: number;
  stages: HubspotPipelineStage[];
}

// HubSpot API Response Types
export interface HubspotPaginatedResponse<T> {
  results: T[];
  paging?: {
    next?: {
      after: string;
      link: string;
    };
  };
}

// Integrated Data Types
export interface HubspotData {
  contact?: HubspotContact;
  company?: HubspotCompany;
  deals?: HubspotDeal[];
  activities?: HubspotActivity[];
  isConnected: boolean;
  isLoading: boolean;
  error?: string;
}
