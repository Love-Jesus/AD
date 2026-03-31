import { db } from '@/lib/firebase';
import { collection, getDocs, query, where, doc, getDoc } from 'firebase/firestore';
import { getCurrentUserId } from './permissions';
import { teamCache } from './teamCache';
import { logger } from '@/utils/logger';

const isActiveTeamMemberStatus = (status?: string) => {
  if (!status) return true;
  return status !== 'removed' && status !== 'invited';
};

const normalizeStoredTeamId = (value: string | null): string | null => {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return null;
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === 'string' && parsed.trim()) {
        return parsed.trim();
      }
    } catch {
      return trimmed;
    }
  }
  return trimmed;
};

const isPermissionDeniedError = (error: unknown): boolean => {
  if (!error) return false;
  const asAny = error as { code?: string; message?: string };
  if (typeof asAny.code === 'string' && asAny.code.includes('permission-denied')) {
    return true;
  }
  const message = typeof asAny.message === 'string' ? asAny.message.toLowerCase() : '';
  return message.includes('permission') || message.includes('insufficient permissions') || message.includes('denied');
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

  const allTeamIds = new Set<string>();

  try {
    // First check team membership via indexed query (works with flat teamMembers structure).
    logger.debug('Checking teamMembers collection for memberships:', userId);
    const memberQuery = query(collection(db, 'teamMembers'), where('userId', '==', userId));
    const memberSnapshot = await getDocs(memberQuery);

    if (!memberSnapshot.empty) {
      memberSnapshot.docs.forEach((memberDoc) => {
        const teamMemberData = memberDoc.data() as { teamId?: string; status?: string };
        if (teamMemberData.teamId && isActiveTeamMemberStatus(teamMemberData.status)) {
          allTeamIds.add(teamMemberData.teamId);
          logger.debug(`User is a member of team: ${teamMemberData.teamId}`);
        }
      });
    } else {
      // Backward-compatible fallback for legacy doc id == userId shape.
      const teamMemberDoc = await getDoc(doc(db, 'teamMembers', userId));
      if (teamMemberDoc.exists()) {
        const teamMemberData = teamMemberDoc.data() as { teamId?: string; status?: string };
        if (teamMemberData.teamId && isActiveTeamMemberStatus(teamMemberData.status)) {
          allTeamIds.add(teamMemberData.teamId);
          logger.debug(`User is a member of team: ${teamMemberData.teamId}`);
        }
      } else {
        logger.debug('No team member documents found for user');
      }
    }
  } catch (memberError) {
    if (isPermissionDeniedError(memberError)) {
      logger.warn('Permission denied while checking team membership; continuing with fallback paths');
    } else {
      logger.error('Error checking team membership:', memberError);
      if (memberError instanceof Error) {
        logger.error('Member error details:', memberError.message);
      }
    }
  }

  // Ownership lookup is a fallback only; many rulesets intentionally block ownerId queries.
  if (allTeamIds.size === 0) {
    try {
      logger.debug('Checking teams collection for owner fallback:', userId);
      const teamsQuery = query(collection(db, 'teams'), where('ownerId', '==', userId));
      const teamsSnapshot = await getDocs(teamsQuery);

      if (!teamsSnapshot.empty) {
        teamsSnapshot.docs.forEach(doc => {
          logger.debug(`User is an owner of team: ${doc.id}`);
          allTeamIds.add(doc.id);
        });
      } else {
        logger.debug('User is not an owner of any teams');
      }
    } catch (ownerError) {
      if (isPermissionDeniedError(ownerError)) {
        logger.warn('Permission denied while checking team ownership; using local fallback');
      } else {
        logger.error('Error checking team ownership:', ownerError);
        if (ownerError instanceof Error) {
          logger.error('Owner error details:', ownerError.message);
        }
      }
    }
  }

  // Note: We no longer use the members subcollection approach
  // All team membership is managed through the flat teamMembers collection

  if (allTeamIds.size === 0) {
    const storedTeamId =
      typeof window !== 'undefined'
        ? normalizeStoredTeamId(localStorage.getItem('currentTeamId'))
        : null;
    if (storedTeamId) {
      logger.warn('Using currentTeamId fallback after team lookup returned no teams', { storedTeamId });
      allTeamIds.add(storedTeamId);
    }
  }

  const resolvedTeamIds = Array.from(allTeamIds);
  logger.debug('Final team IDs found:', resolvedTeamIds);

  // If no teams found, this is an error condition in production
  if (resolvedTeamIds.length === 0) {
    throw new Error('User does not belong to any teams. Please contact support to resolve this issue.');
  }

  logger.info(`User belongs to teams: ${resolvedTeamIds.join(', ')}`);
  return resolvedTeamIds;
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
