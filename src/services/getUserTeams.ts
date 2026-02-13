import { db } from '@/lib/firebase';
import { collection, getDocs, query, where, doc, getDoc } from 'firebase/firestore';
import { getCurrentUserId } from './permissions';
import { teamCache } from './teamCache';
import { logger } from '@/utils/logger';

const isActiveTeamMemberStatus = (status?: string) => {
  if (!status) return true;
  return status !== 'removed' && status !== 'invited';
};

/**
 * Get all teams that the current user is a member of
 * Uses global team cache to prevent duplicate calls
 */
export const getUserTeams = async (): Promise<string[]> => {
  return teamCache.getUserTeams();
};

/**
 * Internal function to fetch teams directly from Firebase
 * Used by the cache to avoid circular dependencies
 */
export const fetchUserTeamsDirectly = async (): Promise<string[]> => {
  const userId = getCurrentUserId();
  logger.debug('getUserTeams called with userId:', userId);

  if (!userId) {
    throw new Error('User not authenticated. Cannot retrieve team information.');
  }

  const allTeamIds: string[] = [];

  try {
    // First check if user is a direct member of any teams
    logger.debug('Checking teamMembers collection for user:', userId);
    const teamMemberDoc = await getDoc(doc(db, 'teamMembers', userId));
    if (teamMemberDoc.exists()) {
      const teamMemberData = teamMemberDoc.data();
      logger.debug('Team member data found:', teamMemberData);
      if (teamMemberData.teamId && isActiveTeamMemberStatus(teamMemberData.status)) {
        logger.debug(`User is a member of team: ${teamMemberData.teamId}`);
        allTeamIds.push(teamMemberData.teamId);
      }
    } else {
      logger.debug('No team member document found for user');
    }
  } catch (memberError) {
    logger.error('Error checking team membership:', memberError);
    if (memberError instanceof Error) {
      logger.error('Member error details:', memberError.message);
      // If it's a permission error, this might be the root cause
      if (memberError.message.includes('permission') || memberError.message.includes('denied')) {
        throw new Error(`Permission denied when checking team membership: ${memberError.message}`);
      }
    }
    // Continue with other checks even if this one fails
  }

  try {
    // Then check if user is an owner of any teams
    logger.debug('Checking teams collection for owner:', userId);
    const teamsQuery = query(collection(db, 'teams'), where('ownerId', '==', userId));
    const teamsSnapshot = await getDocs(teamsQuery);

    if (!teamsSnapshot.empty) {
      teamsSnapshot.docs.forEach(doc => {
        logger.debug(`User is an owner of team: ${doc.id}`);
        if (!allTeamIds.includes(doc.id)) {
          allTeamIds.push(doc.id);
        }
      });
    } else {
      logger.debug('User is not an owner of any teams');
    }
  } catch (ownerError) {
    logger.error('Error checking team ownership:', ownerError);
    if (ownerError instanceof Error) {
      logger.error('Owner error details:', ownerError.message);
      // If it's a permission error, this might be the root cause
      if (ownerError.message.includes('permission') || ownerError.message.includes('denied')) {
        throw new Error(`Permission denied when checking team ownership: ${ownerError.message}`);
      }
    }
    // Continue with other checks even if this one fails
  }

  // Note: We no longer use the members subcollection approach
  // All team membership is managed through the flat teamMembers collection

  logger.debug('Final team IDs found:', allTeamIds);

  // If no teams found, this is an error condition in production
  if (allTeamIds.length === 0) {
    throw new Error('User does not belong to any teams. Please contact support to resolve this issue.');
  }

  logger.info(`User belongs to teams: ${allTeamIds.join(', ')}`);
  return allTeamIds;
};

/**
 * Get the primary team ID for the current user
 * Throws an error if no teams are found
 */
export const getPrimaryTeamId = async (): Promise<string> => {
  const teams = await getUserTeams();
  if (teams.length === 0) {
    throw new Error('No teams found for user. Please contact support.');
  }
  return teams[0];
};
