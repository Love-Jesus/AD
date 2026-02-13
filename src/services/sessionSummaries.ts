import {
  collection,
  query,
  orderBy,
  limit,
  startAfter,
  getDocs,
  getDoc,
  doc,
  QueryDocumentSnapshot,
  DocumentData
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { AgentSession } from './agentHandover';
import { logger } from '@/utils/logger';

const SUMMARY_COLLECTION = 'session_summaries';

const getSummaryCollection = (teamId: string) =>
  collection(db, 'teams', teamId, SUMMARY_COLLECTION);

const normalizeVisitor = (visitor: any) => ({
  firstSeen: visitor?.firstSeen || Date.now(),
  url: visitor?.url || '',
  referrer: visitor?.referrer || '',
  userAgent: visitor?.userAgent || '',
  email: visitor?.email || '',
  name: visitor?.name || '',
  phone: visitor?.phone || '',
  company: visitor?.company || ''
});

export const mapSummaryToSession = (summary: any, docId: string): AgentSession => {
  const sessionId = summary?.sessionId || docId;
  const teamId = summary?.teamId || '';
  const createdAt = summary?.createdAt || summary?.lastActivityAt || Date.now();
  const lastActivityAt = summary?.lastActivityAt || summary?.lastMessageAt || createdAt;

  return {
    id: sessionId,
    widgetId: summary?.widgetId || '',
    teamId,
    status: summary?.status || 'active',
    createdAt,
    lastMessageTimestamp: lastActivityAt,
    lastActivityAt,
    lastMessageText: summary?.lastMessageText || undefined,
    lastMessageId: summary?.lastMessageId || undefined,
    lastMessageSortKey: summary?.lastMessageSortKey || undefined,
    agentRequestedAt: summary?.agentRequestedAt || undefined,
    agentConnectedAt: summary?.agentConnectedAt || undefined,
    endedAt: summary?.endedAt || undefined,
    endedBy: summary?.endedBy || undefined,
    fallbackTriggeredAt: summary?.fallbackTriggeredAt || undefined,
    visitorUid: summary?.visitorUid || '',
    agentId: summary?.agentId || undefined,
    agentName: summary?.agentName || undefined,
    agentAvatarUrl: summary?.agentAvatarUrl || undefined,
    agentDepartment: summary?.agentDepartment || undefined,
    agentTyping: summary?.agentTyping || undefined,
    assignmentPending: summary?.assignmentPending === true,
    agentNotifiedAt: summary?.agentNotifiedAt || undefined,
    assignedByAI: summary?.assignedByAI === true,
    assignedUserId: summary?.assignedUserId || undefined,
    assignmentReason: summary?.assignmentReason || undefined,
    assignedAt: summary?.assignedAt || undefined,
    lastAssignmentRequestId: summary?.lastAssignmentRequestId || undefined,
    lastNotifiedAssignmentRequestId: summary?.lastNotifiedAssignmentRequestId || undefined,
    chatType: summary?.chatType || undefined,
    snoozeUntil: summary?.snoozeUntil || undefined,
    visitor: normalizeVisitor(summary?.visitor)
  };
};

export type SessionSummariesPage = {
  sessions: AgentSession[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
};

export const fetchSessionSummariesPage = async (
  teamId: string,
  pageSize: number,
  lastDoc?: QueryDocumentSnapshot<DocumentData> | null
): Promise<SessionSummariesPage> => {
  try {
    let q = query(
      getSummaryCollection(teamId),
      orderBy('lastActivitySortKey', 'desc'),
      limit(pageSize)
    );

    if (lastDoc) {
      q = query(q, startAfter(lastDoc));
    }

    const snapshot = await getDocs(q);
    const sessions = snapshot.docs.map(docSnap => mapSummaryToSession(docSnap.data(), docSnap.id));
    const newLastDoc = snapshot.docs.length > 0 ? snapshot.docs[snapshot.docs.length - 1] : null;

    return {
      sessions,
      lastDoc: newLastDoc,
      hasMore: snapshot.docs.length === pageSize
    };
  } catch (error) {
    logger.error('Failed to fetch session summaries', error);
    return { sessions: [], lastDoc: null, hasMore: false };
  }
};

export const fetchSessionSummary = async (
  teamId: string,
  sessionId: string
): Promise<AgentSession | null> => {
  try {
    const summaryRef = doc(db, 'teams', teamId, SUMMARY_COLLECTION, sessionId);
    const summarySnap = await getDoc(summaryRef);
    if (!summarySnap.exists()) return null;
    return mapSummaryToSession(summarySnap.data(), summarySnap.id);
  } catch (error) {
    logger.error('Failed to fetch session summary', error);
    return null;
  }
};
