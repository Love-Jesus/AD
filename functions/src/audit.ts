import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { createLogger } from './utils/logger';

const db = getFirestore();
const logger = createLogger('Audit');

export type AuditEventInput = {
  teamId: string;
  type: string;
  actorUserId?: string | null;
  targetId?: string | null;
  diffSummary?: string | null;
};

export async function writeAuditEvent(input: AuditEventInput): Promise<void> {
  const { teamId, type, actorUserId, targetId, diffSummary } = input;
  if (!teamId || !type) return;

  try {
    await db
      .collection('teams')
      .doc(teamId)
      .collection('audit_events')
      .add({
        type,
        actorUserId: actorUserId || null,
        targetId: targetId || null,
        diffSummary: diffSummary || null,
        createdAt: FieldValue.serverTimestamp()
      });
  } catch (error) {
    logger.warn('Failed to write audit event', { teamId, type, error });
  }
}
