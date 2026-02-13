import * as admin from 'firebase-admin';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';

const getPeriodKey = (date = new Date()): string => {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
};

const getDailyKey = (date = new Date()): string => {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}${month}${day}`;
};

const getPeriodBounds = (date = new Date()): { start: Date; end: Date } => {
  const year = date.getUTCFullYear();
  const monthIndex = date.getUTCMonth();
  const start = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, monthIndex + 1, 0, 23, 59, 59, 999));
  return { start, end };
};

export async function incrementTeamUsage(
  teamId: string,
  increments: { aiResolutions?: number; copilotTokens?: number }
): Promise<void> {
  const periodKey = getPeriodKey();
  const { start, end } = getPeriodBounds();

  const usageRef = admin.firestore().collection('teamUsage').doc(`${teamId}_${periodKey}`);
  const updatePayload: Record<string, any> = {
    teamId,
    periodKey,
    periodStart: Timestamp.fromDate(start),
    periodEnd: Timestamp.fromDate(end),
    updatedAt: FieldValue.serverTimestamp()
  };

  if (increments.aiResolutions) {
    updatePayload.aiResolutions = FieldValue.increment(increments.aiResolutions);
  }

  if (increments.copilotTokens) {
    updatePayload.copilotTokens = FieldValue.increment(increments.copilotTokens);
  }

  await usageRef.set(updatePayload, { merge: true });
}

export async function incrementDailyUsage(
  teamId: string,
  increments: { aiRequests?: number; aiTokens?: number; aiResolutions?: number; copilotTokens?: number }
): Promise<void> {
  const dateKey = getDailyKey();
  const usageRef = admin.firestore().collection('teamUsageDaily').doc(`${teamId}_${dateKey}`);
  const updatePayload: Record<string, any> = {
    teamId,
    dateKey,
    updatedAt: FieldValue.serverTimestamp()
  };

  if (increments.aiRequests) {
    updatePayload.aiRequests = FieldValue.increment(increments.aiRequests);
  }
  if (increments.aiTokens) {
    updatePayload.aiTokens = FieldValue.increment(increments.aiTokens);
  }
  if (increments.aiResolutions) {
    updatePayload.aiResolutions = FieldValue.increment(increments.aiResolutions);
  }
  if (increments.copilotTokens) {
    updatePayload.copilotTokens = FieldValue.increment(increments.copilotTokens);
  }

  await usageRef.set(updatePayload, { merge: true });
}
