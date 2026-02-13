import { doc, setDoc, getDoc, serverTimestamp, FieldValue } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { db } from '@/lib/firebase';
import { getUserTeams } from './getUserTeams';
import { getWidgets } from './widgets';
import { Widget } from '@/components/widget-editor/widget-types';
import { isWithinBusinessHours } from './businessHours';
import { logger } from '@/utils/logger';

/**
 * Register the current user's presence in all teams they belong to.
 * This function updates the teamPresences collection with the user's online status,
 * last seen timestamp, and widget-specific activity.
 * It respects the user's current online/offline preference.
 */
export const registerAgentPresenceInAllTeams = async (): Promise<boolean> => {
  try {
    const auth = getAuth();
    const user = auth.currentUser;

    if (!user) {
      logger.error('User not authenticated');
      return false;
    }

    const userTeams = await getUserTeams();

    if (userTeams.length === 0) {
      logger.warn('User does not belong to any teams.');
      return false;
    }

    logger.info(`User belongs to teams: ${userTeams.join(', ')}`);

    let successCount = 0;

    for (const teamId of userTeams) {
      try {
        const teamWidgets: Widget[] = await getWidgets();
        
        // Check current presence status first
        const presenceDocRef = doc(db, 'teamPresences', `${teamId}_${user.uid}`);
        const currentPresenceDoc = await getDoc(presenceDocRef);
        
        // Determine online status based on business hours and user preference
        let onlineStatus = true;
        let userStatus: 'online' | 'offline' | 'away' = 'online';
        let manualOverride = false;
        const withinBusinessHours = await isWithinBusinessHours(teamId);

        if (currentPresenceDoc.exists()) {
          const currentData = currentPresenceDoc.data();
          console.log(`🔍 registerAgentPresence: Existing presence data for team ${teamId}:`, currentData);

          // FIRST: Check if user has manually set status to 'away' - ALWAYS respect this
          if (currentData.status === 'away' || (currentData.available === false && currentData.online === false)) {
            onlineStatus = false;
            userStatus = 'away';
            manualOverride = true;
            console.log(`✅ User manually set to Away for team ${teamId}, respecting manual status (status: ${currentData.status}, available: ${currentData.available}, online: ${currentData.online})`);
          }
          // SECOND: Check if user has manually set status to 'online' - respect this too
          else if (currentData.status === 'online' || (currentData.available === true && currentData.online === true)) {
            onlineStatus = true;
            userStatus = 'online';
            manualOverride = true;
            console.log(`✅ User manually set to Online for team ${teamId}, respecting manual status (status: ${currentData.status}, available: ${currentData.available}, online: ${currentData.online})`);
          }
          // THIRD: Apply automatic business hours logic only if no manual status is set
          else if (withinBusinessHours) {
            onlineStatus = true;
            userStatus = 'online';
            console.log(`🤖 Within business hours for team ${teamId}, auto-setting to online`);
          } else {
            // Outside business hours, default to offline (no manual status set)
            onlineStatus = false;
            userStatus = 'offline';
            console.log(`🤖 Outside business hours for team ${teamId}, auto-setting to offline`);
          }
        } else {
          console.log(`❌ No existing presence document for team ${teamId}`);
          // New presence document - apply business hours logic
          if (withinBusinessHours) {
            onlineStatus = true;
            userStatus = 'online';
            console.log(`🤖 New presence document for team ${teamId}, within business hours, setting to online`);
          } else {
            onlineStatus = false;
            userStatus = 'offline';
            console.log(`🤖 New presence document for team ${teamId}, outside business hours, setting to offline`);
          }
        }

        // Set available status based on user status
        let availableStatus = onlineStatus; // Default to match online status
        if (userStatus === 'away') {
          availableStatus = false; // Away means not available
        } else if (userStatus === 'online') {
          availableStatus = true; // Online means available
        }

        const presenceData: {
          online: boolean;
          available: boolean;
          lastSeen: FieldValue;
          userId: string;
          teamId: string;
          widgets: { [key: string]: { active: boolean; lastActive: FieldValue } };
          updatedAt: FieldValue;
          status: 'online' | 'offline' | 'away';
        } = {
          online: onlineStatus,
          available: availableStatus, // Available based on user status
          lastSeen: serverTimestamp(),
          userId: user.uid,
          teamId: teamId,
          widgets: {},
          updatedAt: serverTimestamp(),
          status: userStatus // Use the determined user status
        };

        logger.debug(`Final presence data for team ${teamId}:`, {
          online: onlineStatus,
          available: availableStatus,
          status: userStatus,
          manualOverride
        });

        for (const widget of teamWidgets) {
          if (widget.id) {
            presenceData.widgets[widget.id] = {
              active: true,
              lastActive: serverTimestamp()
            };
          }
        }

        // Store presence in Firestore: teamPresences/{teamId}_{userId}
        await setDoc(presenceDocRef, presenceData, { merge: true });
        
        successCount++;
      } catch (error) {
        logger.error(`Error registering agent presence for team ${teamId}:`, error);
      }
    }

    if (successCount > 0) {
      logger.info(`Agent presence registered successfully for ${successCount} teams`);
      return true;
    } else {
      logger.error('Failed to register agent presence in any team');
      return false;
    }
  } catch (error) {
    logger.error('Error registering agent presence in all teams:', error);
    return false;
  }
};

/**
 * Set agent offline status for all teams
 */
export const setAgentOffline = async (): Promise<boolean> => {
  try {
    const auth = getAuth();
    const user = auth.currentUser;

    if (!user) {
      logger.error('User not authenticated');
      return false;
    }

    const userTeams = await getUserTeams();

    for (const teamId of userTeams) {
      try {
        const presenceDocRef = doc(db, 'teamPresences', `${teamId}_${user.uid}`);
        await setDoc(presenceDocRef, {
          online: false,
          available: false,
          status: 'offline',
          lastSeen: serverTimestamp(),
          updatedAt: serverTimestamp()
        }, { merge: true });
      } catch (error) {
        logger.error(`Error setting offline status for team ${teamId}:`, error);
      }
    }

    return true;
  } catch (error) {
    logger.error('Error setting agent offline:', error);
    return false;
  }
};
