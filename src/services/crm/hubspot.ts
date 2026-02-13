/**
 * HubSpot API Service using the official HubSpot API client
 * Enhanced with caching and retry logic
 */

import { 
  HubspotContact, 
  HubspotCompany, 
  HubspotDeal, 
  HubspotActivity,
  HubspotTask,
  HubspotPipeline,
  HubspotData
} from './hubspotTypes';
import { USE_MOCK_DATA } from '@/config/hubspotConfig';
import { mockHubspotApi } from './hubspotMock';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getPrimaryTeamId } from '@/services/getUserTeams';

// Initial state for HubSpot data
const initialHubspotData: HubspotData = {
  isConnected: false,
  isLoading: false
};

const callHubspotFunction = async <T>(name: string, payload: Record<string, unknown> = {}): Promise<T> => {
  const teamId = await getPrimaryTeamId();
  if (!teamId) {
    throw new Error('No team found');
  }
  const functions = getFunctions();
  const fn = httpsCallable(functions, name);
  const result = await fn({ teamId, ...payload });
  return result.data as T;
};

/**
 * Check if HubSpot is connected
 */
export const isHubSpotConnected = async (): Promise<boolean> => {
  if (USE_MOCK_DATA) return mockHubspotApi.isAuthenticated();
  try {
    const result = await callHubspotFunction<{ connected: boolean }>('hubspotCheckConnection');
    return !!result.connected;
  } catch (error) {
    console.error('HubSpot connection check failed:', error);
    return false;
  }
};

/**
 * Check if the user is authenticated with HubSpot
 */
export const isAuthenticated = async (): Promise<boolean> => {
  return isHubSpotConnected();
};

/**
 * Look up a contact by email
 */
export const lookupContact = async (email: string): Promise<HubspotContact | null> => {
  if (USE_MOCK_DATA) return mockHubspotApi.getContactByEmail(email);
  try {
    const result = await callHubspotFunction<{ contact: HubspotContact | null }>('hubspotLookupContact', { email });
    return result.contact || null;
  } catch (error) {
    console.error('Error getting contact by email:', error);
    return null;
  }
};

/**
 * Create a new contact
 */
export const createContact = async (contact: Partial<HubspotContact>): Promise<HubspotContact | null> => {
  if (USE_MOCK_DATA) return mockHubspotApi.createContact(contact);
  try {
    const result = await callHubspotFunction<{ contact: HubspotContact }>('hubspotUpsertContact', { contact });
    return result.contact || null;
  } catch (error) {
    console.error('Error creating contact:', error);
    return null;
  }
};

/**
 * Look up a company by ID
 */
export const lookupCompany = async (companyId: string): Promise<HubspotCompany | null> => {
  if (USE_MOCK_DATA) return mockHubspotApi.getCompanyByDomain(companyId);
  try {
    const result = await callHubspotFunction<{ company: HubspotCompany | null }>('hubspotLookupCompany', { companyId });
    return result.company || null;
  } catch (error) {
    console.error('Error getting company by ID:', error);
    return null;
  }
};

/**
 * Get a company by domain using the search API
 */
export const getCompanyByDomain = async (domain: string): Promise<HubspotCompany | null> => {
  if (USE_MOCK_DATA) return mockHubspotApi.getCompanyByDomain(domain);
  try {
    const result = await callHubspotFunction<{ company: HubspotCompany | null }>('hubspotLookupCompanyByDomain', { domain });
    return result.company || null;
  } catch (error) {
    console.error('Error getting company by domain:', error);
    return null;
  }
};

/**
 * Get deals associated with a contact
 */
export const getContactDeals = async (contactId: string): Promise<HubspotDeal[]> => {
  if (USE_MOCK_DATA) return mockHubspotApi.getDealsForContact(contactId);
  try {
    const result = await callHubspotFunction<{ deals: HubspotDeal[] }>('hubspotGetContactDeals', { contactId });
    return result.deals || [];
  } catch (error) {
    console.error('Error getting deals for contact:', error);
    return [];
  }
};

/**
 * Create a new deal with association to a contact
 */
export const createDeal = async (deal: Partial<HubspotDeal>, contactId: string): Promise<HubspotDeal | null> => {
  if (USE_MOCK_DATA) return mockHubspotApi.createDeal(deal, contactId);
  try {
    const result = await callHubspotFunction<{ deal: HubspotDeal }>('hubspotCreateDeal', { deal, contactId });
    return result.deal || null;
  } catch (error) {
    console.error('Error creating deal:', error);
    return null;
  }
};

/**
 * Get activities for a contact
 */
export const getContactActivities = async (contactId: string): Promise<HubspotActivity[]> => {
  if (USE_MOCK_DATA) return mockHubspotApi.getActivitiesForContact(contactId);
  try {
    const result = await callHubspotFunction<{ activities: HubspotActivity[] }>('hubspotGetContactActivities', { contactId });
    return result.activities || [];
  } catch (error) {
    console.error('Error getting activities for contact:', error);
    return [];
  }
};

/**
 * Create a task for a contact with association
 */
export const createTask = async (task: Partial<HubspotTask>, contactId: string): Promise<HubspotTask | null> => {
  if (USE_MOCK_DATA) return mockHubspotApi.createTask(task, contactId);
  try {
    const result = await callHubspotFunction<{ task: HubspotTask }>('hubspotCreateTask', { task, contactId });
    return result.task || null;
  } catch (error) {
    console.error('Error creating task:', error);
    return null;
  }
};

// Cache for frequently accessed data
let pipelineCache: HubspotPipeline[] | null = null;
let pipelineCacheExpiry: number = 0;
const CACHE_DURATION = 60 * 60 * 1000; // 1 hour

/**
 * Get pipelines with caching
 */
export const getPipelines = async (): Promise<HubspotPipeline[]> => {
  // Return cache if valid
  if (pipelineCache && pipelineCacheExpiry > Date.now()) {
    return pipelineCache;
  }
  
  if (USE_MOCK_DATA) return mockHubspotApi.getPipelines();
  
  try {
    const result = await callHubspotFunction<{ pipelines: HubspotPipeline[] }>('hubspotGetPipelines');
    pipelineCache = result.pipelines || [];
    pipelineCacheExpiry = Date.now() + CACHE_DURATION;
    return pipelineCache;
  } catch (error) {
    console.error('Error getting pipelines:', error);
    return [];
  }
};

// Cache for contact data
const contactCache: Record<string, { data: HubspotData, expiry: number }> = {};

/**
 * Get all HubSpot data for a contact with caching
 */
export const getHubspotData = async (email: string): Promise<HubspotData> => {
  // Return from cache if valid
  if (contactCache[email] && contactCache[email].expiry > Date.now()) {
    return contactCache[email].data;
  }
  
  try {
    // Check if authenticated
    const authenticated = await isAuthenticated();
    
    if (!authenticated) {
      return {
        ...initialHubspotData,
        isLoading: false
      };
    }
    
    // Get contact
    const contact = await lookupContact(email);
    
    if (!contact) {
      const result = {
        ...initialHubspotData,
        isConnected: true,
        isLoading: false
      };
      
      // Cache negative result for a shorter time (5 minutes)
      contactCache[email] = {
        data: result,
        expiry: Date.now() + (5 * 60 * 1000)
      };
      
      return result;
    }
    
    // Get company if available
    let company: HubspotCompany | undefined = undefined;
    if (contact.properties.company) {
      // In a real implementation, you would get the company by ID from the contact's associations
      // This is a simplified version for the demo
      const companyResult = await getCompanyByDomain(contact.properties.company.toLowerCase().replace(/\s+/g, '') + '.com');
      if (companyResult) {
        company = companyResult;
      }
    }
    
    // Get deals
    const deals = await getContactDeals(contact.id);
    
    // Get activities
    const activities = await getContactActivities(contact.id);
    
    const result = {
      contact,
      company,
      deals,
      activities,
      isConnected: true,
      isLoading: false
    };
    
    // Cache the result
    contactCache[email] = {
      data: result,
      expiry: Date.now() + CACHE_DURATION
    };
    
    return result;
  } catch (error) {
    console.error('Error getting HubSpot data:', error);
    
    return {
      ...initialHubspotData,
      isConnected: true,
      isLoading: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
};

/**
 * Clear the cache for a specific contact
 * Call this after creating/updating contact, deals, or activities
 */
export const clearContactCache = (email: string): void => {
  if (contactCache[email]) {
    delete contactCache[email];
  }
};

/**
 * Clear all caches
 */
export const clearAllCaches = (): void => {
  pipelineCache = null;
  Object.keys(contactCache).forEach(key => delete contactCache[key]);
};
