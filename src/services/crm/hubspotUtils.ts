/**
 * Utility functions for HubSpot integration
 */

import { getFirestore, doc, getDoc, setDoc } from 'firebase/firestore';
import { getCurrentUserId } from '@/services/permissions';

/**
 * HubSpot role definitions
 */
export enum HubSpotRole {
  FULL_ACCESS = 'HUBSPOT_FULL_ACCESS',
  READ_ONLY = 'HUBSPOT_READ_ONLY',
  NO_ACCESS = 'NO_HUBSPOT_ACCESS'
}

/**
 * Execute a function with retry logic for rate limits
 */
export const executeWithRetry = async <T>(fn: () => Promise<T>, retries = 3, delay = 1000): Promise<T> => {
  try {
    return await fn();
  } catch (error) {
    if (retries === 0 || !(error instanceof Error) || !error.message.includes('429')) {
      throw error;
    }
    
    console.log(`Rate limited by HubSpot API. Retrying in ${delay}ms...`);
    await new Promise(resolve => setTimeout(resolve, delay));
    return executeWithRetry(fn, retries - 1, delay * 2);
  }
};

/**
 * Get the current user's HubSpot role
 */
export const getUserHubSpotRole = async (userId?: string): Promise<HubSpotRole> => {
  try {
    const uid = userId || getCurrentUserId();
    if (!uid) return HubSpotRole.NO_ACCESS;
    
    const db = getFirestore();
    const userDoc = await getDoc(doc(db, 'users', uid));
    
    if (!userDoc.exists()) return HubSpotRole.NO_ACCESS;
    
    return userDoc.data().hubspotRole || HubSpotRole.NO_ACCESS;
  } catch (error) {
    console.error('Error getting user HubSpot role:', error);
    return HubSpotRole.NO_ACCESS;
  }
};

/**
 * Set a user's HubSpot role (admin only)
 */
export const setUserHubSpotRole = async (userId: string, role: HubSpotRole): Promise<boolean> => {
  try {
    const db = getFirestore();
    await setDoc(doc(db, 'users', userId), { hubspotRole: role }, { merge: true });
    return true;
  } catch (error) {
    console.error('Error setting user HubSpot role:', error);
    return false;
  }
};

/**
 * Check if the current user has full access to HubSpot
 */
export const hasHubSpotFullAccess = async (): Promise<boolean> => {
  const role = await getUserHubSpotRole();
  return role === HubSpotRole.FULL_ACCESS;
};

/**
 * Check if the current user has at least read access to HubSpot
 */
export const hasHubSpotReadAccess = async (): Promise<boolean> => {
  const role = await getUserHubSpotRole();
  return role === HubSpotRole.FULL_ACCESS || role === HubSpotRole.READ_ONLY;
};
