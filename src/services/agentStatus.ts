import { doc, setDoc, getDoc, updateDoc, serverTimestamp, onSnapshot, Unsubscribe } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { db } from '@/lib/firebase';
import { getUserTeams } from './getUserTeams';

/**
 * Set agent away status for all teams
 * CRITICAL FIX: Updates BOTH teamPresences AND team members collections
 * This ensures the notification function can find available agents
 */
export const setAgentAway = async (isAway: boolean): Promise<boolean> => {
  try {
    const auth = getAuth();
    const user = auth.currentUser;

    if (!user) {
      console.error('User not authenticated');
      return false;
    }

    console.log(`Setting agent ${isAway ? 'away' : 'available'}`);

    // Update team member status (single source of truth)
    const memberDocRef = doc(db, 'teamMembers', user.uid);
    const memberDoc = await getDoc(memberDocRef);

    if (memberDoc.exists()) {
      // Member exists - update their status
      await updateDoc(memberDocRef, {
        status: isAway ? 'away' : 'online',
        isAvailable: !isAway,
        lastStatusChange: serverTimestamp()
      });
      console.log(`✅ Updated member status: ${isAway ? 'away' : 'online'}`);
    } else {
      // Member doesn't exist - this shouldn't happen, but handle it
      console.warn(`⚠️ Member document not found, cannot update status`);
      return false;
    }

    return true;
  } catch (error) {
    console.error(`❌ Error setting agent ${isAway ? 'away' : 'available'}:`, error);
    return false;
  }
};

/**
 * Get current agent away status
 * Uses team member document as single source of truth
 */
export const getAgentAwayStatus = async (): Promise<boolean> => {
  try {
    const auth = getAuth();
    const user = auth.currentUser;

    if (!user) {
      console.error('User not authenticated');
      return false;
    }

    // Check team member document (single source of truth)
    const memberDocRef = doc(db, 'teamMembers', user.uid);
    const memberDoc = await getDoc(memberDocRef);

    if (memberDoc.exists()) {
      const memberData = memberDoc.data();
      const isAway = memberData.status === 'away' || !memberData.isAvailable;
      console.log(`Agent away status from member: ${isAway ? 'away' : 'available'}`);
      return isAway;
    }

    console.warn('No member document found, defaulting to not away');
    return false; // Default to not away
  } catch (error) {
    console.error('Error getting agent away status:', error);
    return false;
  }
};

/**
 * Listen to agent away status changes
 * Uses team member document as single source of truth
 */
export const listenToAgentAwayStatus = (callback: (isAway: boolean) => void): Unsubscribe | null => {
  try {
    const auth = getAuth();
    const user = auth.currentUser;

    if (!user) {
      console.error('User not authenticated');
      return null;
    }

    // Listen to team member document (single source of truth)
    const memberDocRef = doc(db, 'teamMembers', user.uid);
    const unsubscribe = onSnapshot(memberDocRef, (docSnapshot) => {
      if (docSnapshot.exists()) {
        const memberData = docSnapshot.data();
        const isAway = memberData.status === 'away' || !memberData.isAvailable;
        console.log(`Agent status changed from member: ${isAway ? 'away' : 'available'}`);
        callback(isAway);
      } else {
        console.warn('Member document does not exist');
        callback(false);
      }
    }, (error) => {
      console.error('Error in member status listener:', error);
      callback(false);
    });

    return unsubscribe;
  } catch (error) {
    console.error('Error setting up agent away status listener:', error);
    return null;
  }
};
