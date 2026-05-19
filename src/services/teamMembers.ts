import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { logger } from '@/utils/logger';

// Define the TeamMember interface
export interface TeamMember {
  userId: string;
  teamId: string;
  teamOwnerId: string; // NEW: Denormalized team owner ID
  invitationId?: string;
  role: 'admin' | 'member';
  teamInboxIds?: string[];
  status: 'active' | 'invited' | 'removed' | 'online' | 'away' | 'offline' | 'busy' | string;
  createdAt: any; // Firestore Timestamp
  updatedAt: any; // Firestore Timestamp
}

// Collection reference
const teamMembersRef = collection(db, 'teamMembers');

const isActiveTeamMemberStatus = (status?: string) => {
  if (!status) return true;
  return status !== 'removed' && status !== 'invited';
};

/**
 * Add a user to a team
 * UPDATED: Now fetches and includes teamOwnerId
 */
export const addTeamMember = async (
  userId: string,
  teamId: string,
  role: 'admin' | 'member' = 'member',
  invitationId?: string,
  options?: { teamInboxIds?: string[] }
): Promise<void> => {
  logger.debug('addTeamMember called:', { userId, teamId, role, invitationId });

  // Fetch team data to get ownerId
  const teamDoc = await getDoc(doc(db, 'teams', teamId));
  if (!teamDoc.exists()) {
    throw new Error(`Team ${teamId} not found`);
  }

  const teamData = teamDoc.data();
  const teamOwnerId = teamData.ownerId;

  if (!teamOwnerId) {
    throw new Error(`Team ${teamId} has no owner`);
  }

  logger.debug('Team owner ID:', teamOwnerId);

  const docRef = doc(db, 'teamMembers', userId);
  const docSnap = await getDoc(docRef);

  if (docSnap.exists()) {
    logger.debug('Updating existing team membership for user:', userId);
    await updateDoc(docRef, {
      teamId,
      teamOwnerId, // NEW: Include owner ID
      ...(invitationId ? { invitationId } : {}),
      ...(options?.teamInboxIds ? { teamInboxIds: options.teamInboxIds } : {}),
      role,
      status: 'active',
      updatedAt: serverTimestamp()
    });
  } else {
    logger.debug('Creating new team membership for user:', userId);
    await setDoc(docRef, {
      userId,
      teamId,
      teamOwnerId, // NEW: Include owner ID
      ...(invitationId ? { invitationId } : {}),
      ...(options?.teamInboxIds ? { teamInboxIds: options.teamInboxIds } : {}),
      role,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  logger.info('Successfully added team member:', userId, 'to team:', teamId);
};

/**
 * Get a team member by user ID
 */
export const getTeamMemberByUserId = async (userId: string): Promise<TeamMember | null> => {
  logger.debug('getTeamMemberByUserId called with userId:', userId);

  const docRef = doc(db, 'teamMembers', userId);
  const docSnap = await getDoc(docRef);

  if (docSnap.exists()) {
    const data = docSnap.data() as TeamMember;
    logger.debug('Found team member data for user:', userId, data);
    return data;
  }

  logger.debug('No team member data found for user:', userId);
  return null;
};

/**
 * Get all members of a team
 */
export const getTeamMembers = async (teamId: string): Promise<TeamMember[]> => {
  logger.debug('getTeamMembers called with teamId:', teamId);

  const q = query(teamMembersRef, where('teamId', '==', teamId));
  const querySnapshot = await getDocs(q);

  logger.debug('Found team members documents:', querySnapshot.docs.length);

  const members = querySnapshot.docs
    .map(doc => {
      const data = doc.data() as TeamMember;
      logger.debug('Team member:', doc.id, data);
      return data;
    })
    .filter(member => isActiveTeamMemberStatus(member.status));

  return members;
};

/**
 * Get team admins
 */
export const getTeamAdmins = async (teamId: string): Promise<TeamMember[]> => {
  const q = query(
    teamMembersRef, 
    where('teamId', '==', teamId), 
    where('role', '==', 'admin')
  );
  const querySnapshot = await getDocs(q);
  
  return querySnapshot.docs
    .map(doc => doc.data() as TeamMember)
    .filter(member => isActiveTeamMemberStatus(member.status));
};

/**
 * Check if user is a team admin
 */
export const isTeamAdmin = async (userId: string, teamId: string): Promise<boolean> => {
  const teamMember = await getTeamMemberByUserId(userId);

  if (
    teamMember !== null &&
    teamMember.teamId === teamId &&
    (teamMember.role === 'admin' || teamMember.teamOwnerId === userId) &&
    isActiveTeamMemberStatus(teamMember.status)
  ) {
    return true;
  }

  const teamDoc = await getDoc(doc(db, 'teams', teamId));
  if (!teamDoc.exists()) {
    return false;
  }

  const teamData = teamDoc.data();
  return teamData?.ownerId === userId;
};

/**
 * Check if user is the team owner
 * NEW: Utility function
 */
export const isTeamOwner = async (userId: string, teamId: string): Promise<boolean> => {
  const teamMember = await getTeamMemberByUserId(userId);

  return (
    teamMember !== null &&
    teamMember.teamId === teamId &&
    teamMember.teamOwnerId === userId &&
    isActiveTeamMemberStatus(teamMember.status)
  );
};

/**
 * Update team member role
 */
export const updateTeamMemberRole = async (
  userId: string,
  role: 'admin' | 'member'
): Promise<void> => {
  const docRef = doc(db, 'teamMembers', userId);
  
  await updateDoc(docRef, {
    role,
    updatedAt: serverTimestamp()
  });
};

/**
 * Remove a user from a team
 */
export const removeTeamMember = async (userId: string): Promise<void> => {
  const docRef = doc(db, 'teamMembers', userId);
  
  await updateDoc(docRef, {
    status: 'removed',
    updatedAt: serverTimestamp()
  });
};

/**
 * Delete a team member (complete removal)
 */
export const deleteTeamMember = async (userId: string): Promise<void> => {
  const docRef = doc(db, 'teamMembers', userId);
  await deleteDoc(docRef);
};
