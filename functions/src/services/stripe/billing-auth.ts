import * as admin from 'firebase-admin';

const isActiveMemberStatus = (status?: string) => {
  if (!status) return true;
  return status !== 'removed' && status !== 'invited';
};

export interface BillingContext {
  teamId: string;
  teamData: FirebaseFirestore.DocumentData;
  teamMemberData: FirebaseFirestore.DocumentData | null;
}

export async function getBillingContext(userId: string): Promise<BillingContext> {
  const db = admin.firestore();
  const teamMemberDoc = await db.collection('teamMembers').doc(userId).get();
  const teamMemberData = teamMemberDoc.exists ? teamMemberDoc.data() || null : null;
  let teamId: string | null = teamMemberData?.teamId || null;

  if (!teamId) {
    const teamQuery = await db
      .collection('teams')
      .where('ownerId', '==', userId)
      .limit(1)
      .get();
    if (!teamQuery.empty) {
      teamId = teamQuery.docs[0].id;
    }
  }

  if (!teamId) {
    throw new Error('Workspace not found for billing.');
  }

  const teamDoc = await db.collection('teams').doc(teamId).get();
  if (!teamDoc.exists) {
    throw new Error('Workspace not found for billing.');
  }

  const teamData = teamDoc.data() || {};
  const isOwner = teamData.ownerId === userId || teamMemberData?.teamOwnerId === userId;
  const isAdmin = teamMemberData?.role === 'admin';
  const statusOk = !teamMemberData || isActiveMemberStatus(teamMemberData?.status);

  if (!statusOk) {
    throw new Error('Team membership is inactive.');
  }

  if (!isOwner && !isAdmin) {
    throw new Error('Only workspace admins can manage billing.');
  }

  return { teamId, teamData, teamMemberData };
}
