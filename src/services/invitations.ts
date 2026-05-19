import {
  collection,
  addDoc,
  query,
  where,
  getDocs,
  getDoc,
  doc,
  updateDoc,
  Timestamp,
  serverTimestamp,
  limit,
  deleteDoc
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Invitation } from '@/types/invitation';
import { generateToken } from '@/utils/token';
import { httpsCallable } from 'firebase/functions';
import { functions } from '@/lib/firebase';

// Collection references
const invitationsRef = collection(db, 'invitations');

/**
 * Create a new invitation
 */
export const createInvitation = async (
  email: string,
  teamId: string,
  role: 'admin' | 'member',
  createdBy: string,
  teamOwnerId: string,
  options?: { teamInboxIds?: string[] }
): Promise<string> => {
  // Check if an invitation already exists for this email and team
  const existingInvitation = await getInvitationByEmailAndTeam(email, teamId);
  
  if (existingInvitation) {
    // If it exists but is expired, delete it
    if (existingInvitation.status === 'expired') {
      await deleteDoc(doc(db, 'invitations', existingInvitation.id!));
    } else {
      // Otherwise, return the existing invitation ID
      return existingInvitation.id!;
    }
  }
  
  // Generate a unique token
  const token = generateToken();
  
  // Set expiration date (48 hours from now)
  const expiresAt = new Timestamp(
    Math.floor(Date.now() / 1000) + 48 * 60 * 60,
    0
  );
  
  // Create the invitation
  const invitation: Omit<Invitation, 'id'> = {
    email,
    teamId,
    teamOwnerId,  // ADD THIS FIELD - denormalized for security rules
    token,
    status: 'pending',
    role,
    ...(options?.teamInboxIds ? { teamInboxIds: options.teamInboxIds } : {}),
    createdBy,
    createdAt: serverTimestamp(),
    expiresAt,
    updatedAt: serverTimestamp()
  };
  
  const docRef = await addDoc(invitationsRef, invitation);
  
  // Send invitation email using Firebase Functions
  try {
    await sendInvitationEmail(docRef.id);
  } catch (error) {
    console.error('Error sending invitation email:', error);
    // Don't throw error - invitation is created, email sending is secondary
  }
  
  return docRef.id;
};

/**
 * Send invitation email using Firebase Functions
 */
const sendInvitationEmail = async (invitationId: string): Promise<void> => {
  try {
    // Call Firebase Function to send invitation email
    const sendEmailFunction = httpsCallable(functions, 'sendInvitationEmail');
    const result = await sendEmailFunction({ invitationId });

    console.log('Invitation email sent via Firebase Function:', result.data);

  } catch (error) {
    console.error('Error sending invitation email:', error);
    throw error;
  }
};

/**
 * Get invitation by ID
 */
export const getInvitationById = async (id: string): Promise<Invitation | null> => {
  const docRef = doc(db, 'invitations', id);
  const docSnap = await getDoc(docRef);
  
  if (docSnap.exists()) {
    return { id: docSnap.id, ...docSnap.data() } as Invitation;
  }
  
  return null;
};

/**
 * Get invitation by token
 */
export const getInvitationByToken = async (token: string): Promise<Invitation | null> => {
  const baseUrl = (import.meta.env.VITE_API_URL as string | undefined) ||
    'https://us-central1-adealo-ce238.cloudfunctions.net';

  const response = await fetch(
    `${baseUrl}/getInvitationByTokenHttp?token=${encodeURIComponent(token)}`
  );

  if (!response.ok) {
    if (response.status === 404) {
      return null;
    }
    throw new Error(`Failed to fetch invitation (${response.status})`);
  }

  const data = await response.json();
  return (data.invitation || null) as Invitation | null;
};

/**
 * Get invitation by email and team
 */
export const getInvitationByEmailAndTeam = async (
  email: string,
  teamId: string
): Promise<Invitation | null> => {
  const q = query(
    invitationsRef,
    where('email', '==', email),
    where('teamId', '==', teamId),
    where('status', '==', 'pending'),
    limit(1)
  );
  
  const querySnapshot = await getDocs(q);
  
  if (!querySnapshot.empty) {
    const doc = querySnapshot.docs[0];
    return { id: doc.id, ...doc.data() } as Invitation;
  }
  
  return null;
};

/**
 * Get pending invitation by email
 */
export const getPendingInvitationByEmail = async (email: string): Promise<Invitation | null> => {
  // Normalize email to avoid case-sensitivity issues
  const normalizedEmail = email.toLowerCase();

  // TODO: For future iterations, handle multiple pending invitations (e.g., prompt user to select team).
  const q = query(
    invitationsRef,
    where('email', '==', normalizedEmail),
    where('status', '==', 'pending'),
    limit(1) // Limit to 1 for MVP
  );

  const querySnapshot = await getDocs(q);

  if (!querySnapshot.empty) {
    const doc = querySnapshot.docs[0];
    return { id: doc.id, ...doc.data() } as Invitation;
  }

  return null;
};

/**
 * Get all invitations for a team
 */
export const getTeamInvitations = async (teamId: string): Promise<Invitation[]> => {
  const q = query(invitationsRef, where('teamId', '==', teamId));
  const querySnapshot = await getDocs(q);
  
  return querySnapshot.docs.map(doc => ({ 
    id: doc.id, 
    ...doc.data() 
  })) as Invitation[];
};

/**
 * Accept an invitation
 */
export const acceptInvitation = async (invitationId: string): Promise<void> => {
  const docRef = doc(db, 'invitations', invitationId);
  
  await updateDoc(docRef, {
    status: 'accepted',
    updatedAt: serverTimestamp()
  });
};

/**
 * Expire an invitation
 */
export const expireInvitation = async (invitationId: string): Promise<void> => {
  const docRef = doc(db, 'invitations', invitationId);
  
  await updateDoc(docRef, {
    status: 'expired',
    updatedAt: serverTimestamp()
  });
};

/**
 * Resend an invitation email
 */
export const resendInvitation = async (invitationId: string): Promise<void> => {
  const invitation = await getInvitationById(invitationId);
  
  if (!invitation) {
    throw new Error('Invitation not found');
  }
  
  if (invitation.status !== 'pending') {
    throw new Error('Can only resend pending invitations');
  }
  
  // Send the invitation email again
  await sendInvitationEmail(invitationId);
};

/**
 * Delete an invitation
 */
export const deleteInvitation = async (invitationId: string): Promise<void> => {
  const docRef = doc(db, 'invitations', invitationId);
  await deleteDoc(docRef);
};
