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

export interface BillingCustomerContext extends BillingContext {
  db: admin.firestore.Firestore;
  teamRef: admin.firestore.DocumentReference;
  userRef: admin.firestore.DocumentReference;
  userData: FirebaseFirestore.DocumentData;
  customerId: string | null;
}

const normalizeCustomerId = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed || null;
};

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

export async function getBillingCustomerContext(userId: string): Promise<BillingCustomerContext> {
  const billing = await getBillingContext(userId);
  const db = admin.firestore();
  const teamRef = db.collection('teams').doc(billing.teamId);
  const userRef = db.collection('users').doc(userId);
  const userDoc = await userRef.get();

  if (!userDoc.exists) {
    throw new Error('User not found.');
  }

  const userData = userDoc.data() || {};
  const teamCustomerId = normalizeCustomerId(billing.teamData.stripeCustomerId);
  const userCustomerId = normalizeCustomerId(userData.stripeCustomerId);

  return {
    ...billing,
    db,
    teamRef,
    userRef,
    userData,
    customerId: teamCustomerId || userCustomerId
  };
}

export async function persistBillingCustomerId(
  context: Pick<BillingCustomerContext, 'teamRef' | 'userRef'>,
  customerId: string
): Promise<void> {
  await Promise.all([
    context.teamRef.set(
      {
        stripeCustomerId: customerId,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      },
      { merge: true }
    ),
    context.userRef.set(
      {
        stripeCustomerId: customerId,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      },
      { merge: true }
    )
  ]);
}
