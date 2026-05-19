import { 
  collection, 
  doc, 
  setDoc, 
  getDoc,
  getDocs,
  query,
  where,
  serverTimestamp,
  writeBatch
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { createTeam } from './teams';
import { Timestamp, FieldValue } from 'firebase/firestore';

// User profile interface
export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  trialType: 'core' | 'autonomous';
  jobRole?: string; // Optional job role for invited users
  bio?: string; // Optional user bio
  photoURL?: string; // Optional profile picture URL
  department?: string; // Optional department label (Support, Sales, etc.)
  tourCompleted?: boolean;
  tourSkipped?: boolean;
  createdAt: Timestamp | FieldValue; // Firestore Timestamp
  updatedAt: Timestamp | FieldValue; // Firestore Timestamp
  role: 'user' | 'admin';
}

// Collection reference
const usersRef = collection(db, 'users');

/**
 * Create a complete user ecosystem (user profile, team)
 * NOTE: Caller must add the user as team member separately using addTeamMember()
 */
export const createUserEcosystem = async (userData: {
  uid: string;
  email: string;
  displayName: string;
  trialType: 'core' | 'autonomous';
  companyName: string;
  companySize: string;
}): Promise<{
  userId: string;
  teamId: string;
}> => {
  console.log('🚀 Starting createUserEcosystem for user:', userData.uid);
  console.log('📧 User email:', userData.email);
  console.log('🏢 Company:', userData.companyName);
  
  const batch = writeBatch(db);
  
  try {
    // 1. Create user profile
    console.log('📝 Step 1: Creating user profile...');
    const userProfile: UserProfile = {
      uid: userData.uid,
      email: userData.email,
      displayName: userData.displayName,
      trialType: userData.trialType,
      tourCompleted: false,
      tourSkipped: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      role: 'user'
    };
    
    const userDocRef = doc(usersRef, userData.uid);
    batch.set(userDocRef, userProfile);
    console.log('✅ User profile prepared for batch');
    
    // 2. Create team
    console.log('🏢 Step 2: Creating team...');
    try {
      const teamId = await createTeam(
        userData.companyName,
        userData.uid,
        'free',
        userData.trialType
      );
      console.log('✅ Team created successfully with ID:', teamId);
      
      // Commit all operations
      console.log('💾 Step 3: Committing batch operations...');
      await batch.commit();
      console.log('🎉 All operations committed successfully!');
      console.log('⚠️  IMPORTANT: Caller must now call addTeamMember() to add user to team with correct teamOwnerId');
      
      return {
        userId: userData.uid,
        teamId
      };
      
    } catch (teamError) {
      console.error('❌ Error in Step 2 (createTeam):', teamError);
      throw teamError;
    }
    
  } catch (error) {
    console.error('❌ Error in createUserEcosystem:', error);
    throw error;
  }
};

/**
 * Create user profile only (for cases where team already exists)
 */
export const createUserProfile = async (userData: {
  uid: string;
  email: string;
  displayName: string;
  trialType: 'core' | 'autonomous';
  jobRole?: string;
}): Promise<void> => {
  try {
    const userProfile: UserProfile = {
      uid: userData.uid,
      email: userData.email,
      displayName: userData.displayName,
      trialType: userData.trialType,
      tourCompleted: false,
      tourSkipped: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      role: 'user'
    };

    if (userData.jobRole) {
      userProfile.jobRole = userData.jobRole;
    }
    
    await setDoc(doc(usersRef, userData.uid), userProfile);
  } catch (error) {
    console.error('Error creating user profile:', error);
    throw error;
  }
};

/**
 * Get user profile by ID
 */
export const getUserProfile = async (userId: string): Promise<UserProfile | null> => {
  try {
    const userDocRef = doc(usersRef, userId);
    const userDoc = await getDoc(userDocRef);
    
    if (userDoc.exists()) {
      return userDoc.data() as UserProfile;
    }
    
    return null;
  } catch (error) {
    console.error('Error getting user profile:', error);
    return null;
  }
};

/**
 * Get multiple user profiles by IDs
 */
export const getUserProfiles = async (userIds: string[]): Promise<UserProfile[]> => {
  try {
    if (userIds.length === 0) return [];
    
    // Firestore 'in' queries are limited to 10 items, so we need to batch them
    const batches: string[][] = [];
    for (let i = 0; i < userIds.length; i += 10) {
      batches.push(userIds.slice(i, i + 10));
    }
    
    const allProfiles: UserProfile[] = [];
    
    for (const batch of batches) {
      const q = query(usersRef, where('uid', 'in', batch));
      const querySnapshot = await getDocs(q);
      
      querySnapshot.docs.forEach(doc => {
        allProfiles.push(doc.data() as UserProfile);
      });
    }
    
    return allProfiles;
  } catch (error) {
    console.error('Error getting user profiles:', error);
    return [];
  }
};

/**
 * Update user profile
 */
export const updateUserProfile = async (
  userId: string,
  data: Partial<Omit<UserProfile, 'uid' | 'createdAt' | 'updatedAt'>>
): Promise<void> => {
  try {
    const userDocRef = doc(usersRef, userId);
    await setDoc(userDocRef, {
      ...data,
      updatedAt: serverTimestamp()
    }, { merge: true });
  } catch (error) {
    console.error('Error updating user profile:', error);
    throw error;
  }
};
