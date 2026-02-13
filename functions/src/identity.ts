import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import * as crypto from 'crypto';
import { createLogger } from './utils/logger';

const db = getFirestore();
const logger = createLogger('Identity');

export type IdentityInput = {
  teamId: string;
  visitorId?: string | null;
  email?: string | null;
  externalUserId?: string | null;
};

export type IdentityResolution = {
  identityId: string | null;
  emailNorm: string | null;
  emailHash: string | null;
  visitorId: string | null;
};

const normalizeEmail = (value?: string | null) => {
  const trimmed = (value || '').trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
};

const hashEmail = (emailNorm: string) =>
  crypto.createHash('sha256').update(emailNorm).digest('hex');

const identityDoc = (teamId: string, identityId: string) =>
  db.collection('teams').doc(teamId).collection('identities').doc(identityId);

const lookupDoc = (teamId: string, key: string) =>
  db.collection('teams').doc(teamId).collection('identity_lookup').doc(key);

export const resolveIdentity = (input: IdentityInput): IdentityResolution => {
  const emailNorm = normalizeEmail(input.email);
  const emailHash = emailNorm ? hashEmail(emailNorm) : null;
  const visitorId = input.visitorId || null;

  if (emailHash) {
    return {
      identityId: `email_${emailHash}`,
      emailNorm,
      emailHash,
      visitorId
    };
  }

  if (visitorId) {
    return {
      identityId: `visitor_${visitorId}`,
      emailNorm: null,
      emailHash: null,
      visitorId
    };
  }

  return {
    identityId: null,
    emailNorm: null,
    emailHash: null,
    visitorId: null
  };
};

export const upsertIdentity = async (
  input: IdentityInput
): Promise<IdentityResolution> => {
  const resolution = resolveIdentity(input);
  const { identityId, emailNorm, emailHash, visitorId } = resolution;

  if (!identityId) {
    return resolution;
  }

  const updates: Record<string, any> = {
    identityId,
    updatedAt: FieldValue.serverTimestamp(),
    lastSeenAt: FieldValue.serverTimestamp()
  };

  if (emailNorm) {
    updates.email = emailNorm;
    updates.emailHash = emailHash;
  }

  if (visitorId) {
    updates.visitorIds = FieldValue.arrayUnion(visitorId);
  }

  if (input.externalUserId) {
    updates.externalUserId = input.externalUserId;
  }

  const ref = identityDoc(input.teamId, identityId);

  try {
    await ref.set(
      {
        ...updates,
        createdAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
  } catch (error) {
    logger.error('Failed to upsert identity', { teamId: input.teamId, identityId, error });
  }

  try {
    if (emailHash) {
      await lookupDoc(input.teamId, `email:${emailHash}`).set(
        { identityId, updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );
    }
    if (visitorId) {
      await lookupDoc(input.teamId, `visitor:${visitorId}`).set(
        { identityId, updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );
    }
    if (input.externalUserId) {
      await lookupDoc(input.teamId, `external:${input.externalUserId}`).set(
        { identityId, updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );
    }
  } catch (error) {
    logger.error('Failed to update identity lookup docs', {
      teamId: input.teamId,
      identityId,
      error
    });
  }

  return resolution;
};
