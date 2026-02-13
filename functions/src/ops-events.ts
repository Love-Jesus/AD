import { getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

if (!getApps().length) {
  initializeApp();
}

const db = getFirestore();

type OpsEventInput = {
  teamId: string;
  type: string;
  severity?: 'info' | 'warn' | 'error';
  source?: string;
  message?: string;
  actorUserId?: string | null;
  requestId?: string | null;
  traceId?: string | null;
  metadata?: Record<string, any>;
};

export async function writeOpsEvent(input: OpsEventInput): Promise<void> {
  if (!input.teamId) return;
  const payload: Record<string, any> = {
    teamId: input.teamId,
    type: input.type,
    severity: input.severity || 'error',
    source: input.source || 'unknown',
    message: input.message || '',
    actorUserId: input.actorUserId || null,
    requestId: input.requestId || null,
    traceId: input.traceId || null,
    metadata: input.metadata || {},
    createdAt: FieldValue.serverTimestamp(),
  };

  await db.collection('teams').doc(input.teamId).collection('ops_events').add(payload);
}
