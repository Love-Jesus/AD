import crypto from 'crypto';
import { getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

if (!getApps().length) {
  initializeApp();
}

const db = getFirestore();
const SUPPRESSION_COLLECTION = 'emailSuppressions';

export const normalizeEmailAddress = (value: string): string => value.trim().toLowerCase();

const suppressionDocId = (email: string): string =>
  crypto.createHash('sha256').update(normalizeEmailAddress(email)).digest('hex');

export async function filterSuppressedRecipients(recipients: string[]): Promise<{
  allowed: string[];
  suppressed: string[];
}> {
  const normalized = recipients
    .map((value) => normalizeEmailAddress(value || ''))
    .filter(Boolean);

  if (!normalized.length) {
    return { allowed: [], suppressed: [] };
  }

  const uniqueRecipients = Array.from(new Set(normalized));

  try {
    const snapshots = await Promise.all(
      uniqueRecipients.map((email) =>
        db.collection(SUPPRESSION_COLLECTION).doc(suppressionDocId(email)).get()
      )
    );

    const suppressed = new Set<string>();
    snapshots.forEach((docSnap, index) => {
      if (!docSnap.exists) return;
      const data = docSnap.data() || {};
      if (data.status === 'suppressed') {
        suppressed.add(uniqueRecipients[index]);
      }
    });

    const allowed: string[] = [];
    uniqueRecipients.forEach((email) => {
      if (!suppressed.has(email)) {
        allowed.push(email);
      }
    });

    return { allowed, suppressed: Array.from(suppressed) };
  } catch (error) {
    console.warn('Suppression lookup failed, continuing with all recipients', error);
    return { allowed: uniqueRecipients, suppressed: [] };
  }
}

export async function markRecipientSuppressed(input: {
  email: string;
  eventType: string;
  reason?: string;
  emailId?: string;
  teamId?: string | null;
  userId?: string | null;
  svixId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const email = normalizeEmailAddress(input.email || '');
  if (!email) return;

  const ref = db.collection(SUPPRESSION_COLLECTION).doc(suppressionDocId(email));
  const existing = await ref.get();
  const existingData = existing.data() || {};

  await ref.set(
    {
      email,
      status: 'suppressed',
      source: 'resend-webhook',
      teamId: input.teamId || existingData.teamId || null,
      userId: input.userId || existingData.userId || null,
      firstSuppressedAt: existingData.firstSuppressedAt || FieldValue.serverTimestamp(),
      lastSuppressedAt: FieldValue.serverTimestamp(),
      lastEventType: input.eventType,
      lastReason: input.reason || null,
      lastEmailId: input.emailId || null,
      lastSvixId: input.svixId || null,
      eventCount: FieldValue.increment(1),
      metadata: input.metadata || {},
      updatedAt: FieldValue.serverTimestamp()
    },
    { merge: true }
  );
}
