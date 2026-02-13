import { doc, getDoc, setDoc, serverTimestamp, FieldValue, Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export interface BusinessHours {
  startHour: number; // 0-23
  endHour: number; // 0-23
  daysOfWeek: number[]; // 0=Sunday, 1=Monday, ..., 6=Saturday
  timezone: string; // e.g., 'Europe/Stockholm'
}

export interface TeamSettings {
  businessHours: BusinessHours;
  createdAt: FieldValue | Timestamp;
  updatedAt: FieldValue | Timestamp;
}

const DEFAULT_BUSINESS_HOURS: BusinessHours = {
  startHour: 8,
  endHour: 17,
  daysOfWeek: [1, 2, 3, 4, 5], // Monday to Friday
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
};

/**
 * Get business hours for a team
 */
export const getTeamBusinessHours = async (teamId: string): Promise<BusinessHours> => {
  try {
    const teamSettingsRef = doc(db, 'teamSettings', teamId);
    const teamSettingsDoc = await getDoc(teamSettingsRef);
    
    if (teamSettingsDoc.exists()) {
      const data = teamSettingsDoc.data() as TeamSettings;
      return data.businessHours || DEFAULT_BUSINESS_HOURS;
    }
    
    // If no settings exist, create default settings
    const defaultSettings: TeamSettings = {
      businessHours: DEFAULT_BUSINESS_HOURS,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    
    await setDoc(teamSettingsRef, defaultSettings);
    return DEFAULT_BUSINESS_HOURS;
  } catch (error) {
    console.error('Error getting team business hours:', error);
    return DEFAULT_BUSINESS_HOURS;
  }
};

/**
 * Update business hours for a team
 */
export const updateTeamBusinessHours = async (teamId: string, businessHours: BusinessHours): Promise<void> => {
  try {
    const teamSettingsRef = doc(db, 'teamSettings', teamId);
    const teamSettingsDoc = await getDoc(teamSettingsRef);
    
    if (teamSettingsDoc.exists()) {
      // Update existing settings
      await setDoc(teamSettingsRef, {
        businessHours,
        updatedAt: serverTimestamp()
      }, { merge: true });
    } else {
      // Create new settings
      const newSettings: TeamSettings = {
        businessHours,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      await setDoc(teamSettingsRef, newSettings);
    }
  } catch (error) {
    console.error('Error updating team business hours:', error);
    throw error;
  }
};

/**
 * Check if current time is within business hours for a team
 */
export const isWithinBusinessHours = async (teamId: string): Promise<boolean> => {
  try {
    const businessHours = await getTeamBusinessHours(teamId);
    return isCurrentTimeWithinBusinessHours(businessHours);
  } catch (error) {
    console.error('Error checking business hours:', error);
    return true; // Default to true if there's an error
  }
};

/**
 * Check if current time is within given business hours
 */
export const isCurrentTimeWithinBusinessHours = (businessHours: BusinessHours): boolean => {
  try {
    const now = new Date();
    
    // Convert to the team's timezone
    const timeInTimezone = new Date(now.toLocaleString("en-US", { timeZone: businessHours.timezone }));
    
    const currentHour = timeInTimezone.getHours();
    const currentDay = timeInTimezone.getDay(); // 0=Sunday, 1=Monday, ..., 6=Saturday
    
    // Check if current day is a business day
    if (!businessHours.daysOfWeek.includes(currentDay)) {
      return false;
    }
    
    // Check if current hour is within business hours
    return currentHour >= businessHours.startHour && currentHour < businessHours.endHour;
  } catch (error) {
    console.error('Error checking current time against business hours:', error);
    return true; // Default to true if there's an error
  }
};
