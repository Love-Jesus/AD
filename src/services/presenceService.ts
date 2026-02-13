import { collection, query, where, onSnapshot, doc, Unsubscribe, FieldValue, Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { getCurrentUserId } from './permissions';
import { setAgentOffline } from './registerAgentPresence';

export interface PresenceData {
  userId: string;
  teamId: string;
  online: boolean;        // Real-time online/offline status
  available: boolean;     // Agent availability (away/available)
  lastSeen: FieldValue | Timestamp;
  widgets: { [key: string]: { active: boolean; lastActive: FieldValue | Timestamp } };
  updatedAt: FieldValue | Timestamp;
  status: 'online' | 'offline' | 'away'; // Unified status for UI
}

export interface TeamMatePresence {
  userId: string;
  name: string;
  avatar: string;
  online: boolean;
}

/**
 * Listen to team member updates for a specific team
 * Uses team member documents as source of truth
 */
export const listenToTeamPresences = (
  teamId: string,
  callback: (presences: PresenceData[]) => void
): Unsubscribe => {
  const membersRef = collection(db, 'teamMembers');
  const teamMembersQuery = query(
    membersRef,
    where('teamId', '==', teamId)
  );

  return onSnapshot(teamMembersQuery, (snapshot) => {
    const presences: PresenceData[] = [];
    snapshot.forEach((doc) => {
      const data = doc.data();
      // Convert team member data to presence format
      const presence: PresenceData = {
        userId: data.userId,
        teamId: data.teamId,
        online: data.status === 'online',
        available: data.isAvailable,
        status: data.status || 'offline',
        lastSeen: data.lastStatusChange,
        updatedAt: data.lastStatusChange,
        widgets: {} // Not used in simplified system
      };
      presences.push(presence);
    });
    callback(presences);
  });
};

/**
 * Listen to a specific user's presence
 */
export const listenToUserPresence = (
  teamId: string,
  userId: string,
  callback: (presence: PresenceData | null) => void
): Unsubscribe => {
  const presenceDocRef = doc(db, 'teamPresences', `${teamId}_${userId}`);

  return onSnapshot(presenceDocRef, (doc) => {
    if (doc.exists()) {
      callback(doc.data() as PresenceData);
    } else {
      callback(null);
    }
  });
};

/**
 * Set up cleanup when the user goes offline
 */
export const setupPresenceCleanup = (): void => {
  const cleanup = async () => {
    try {
      await setAgentOffline();
    } catch (error) {
      console.error('Error setting agent offline:', error);
    }
  };

  // Set offline when the page is about to unload
  window.addEventListener('beforeunload', cleanup);

  // Set offline when the user goes offline
  window.addEventListener('offline', cleanup);
};

/**
 * Get current user's presence status
 */
export const getCurrentUserPresence = async (teamId: string): Promise<PresenceData | null> => {
  const userId = getCurrentUserId();
  if (!userId) return null;

  return new Promise((resolve) => {
    const unsubscribe = listenToUserPresence(teamId, userId, (presence) => {
      unsubscribe();
      resolve(presence);
    });
  });
};
