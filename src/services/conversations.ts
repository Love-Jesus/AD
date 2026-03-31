import {
  collection,
  query,
  orderBy,
  limit,
  startAfter,
  getDocs,
  getDoc,
  doc,
  where,
  QueryDocumentSnapshot,
  DocumentData,
  Timestamp
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { AgentSession } from './agentHandover';
import { logger } from '@/utils/logger';

const CONVERSATIONS_COLLECTION = 'conversations';

const getConversationsCollection = (teamId: string) =>
  collection(db, 'teams', teamId, CONVERSATIONS_COLLECTION);

const toMillis = (value: any): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Timestamp) return value.toMillis();
  if (value && typeof value.toMillis === 'function') return value.toMillis();
  return null;
};

const normalizeVisitor = (visitor: any) => ({
  firstSeen: toMillis(visitor?.firstSeen) || Date.now(),
  url: visitor?.url || '',
  referrer: visitor?.referrer || '',
  userAgent: visitor?.userAgent || '',
  email: visitor?.email || '',
  name: visitor?.name || '',
  phone: visitor?.phone || '',
  company: visitor?.company || ''
});

const DEFAULT_SLA_TARGET_SECONDS = 5 * 60;

export const mapConversationToSession = (conversation: any, docId: string): AgentSession => {
  const teamId = conversation?.teamId || '';
  const conversationId = conversation?.conversationId || docId;
  const sessionId = conversation?.sessionId || conversation?.lastSessionId || conversationId;
  const widgetId =
    conversation?.widgetId ||
    conversation?.lastWidgetId ||
    '';
  const createdAt =
    toMillis(conversation?.createdAt) ||
    toMillis(conversation?.lastMessageAt) ||
    toMillis(conversation?.lastActivityAt) ||
    Date.now();
  const lastMessageAt =
    toMillis(conversation?.lastMessageAt) ||
    toMillis(conversation?.lastActivityAt) ||
    createdAt;

  const firstCustomerMessageAt = toMillis(conversation?.firstCustomerMessageAt) || undefined;
  const firstAgentReplyAt = toMillis(conversation?.firstAgentReplyAt) || undefined;
  const derivedResponseSeconds =
    typeof conversation?.firstResponseSeconds === 'number'
      ? conversation.firstResponseSeconds
      : firstCustomerMessageAt && firstAgentReplyAt
      ? Math.round((firstAgentReplyAt - firstCustomerMessageAt) / 1000)
      : undefined;
  const targetSeconds = conversation?.slaTargetSeconds || DEFAULT_SLA_TARGET_SECONDS;
  const derivedSlaStatus =
    conversation?.slaStatus ||
    (firstCustomerMessageAt
      ? derivedResponseSeconds !== undefined
        ? derivedResponseSeconds <= targetSeconds
          ? 'met'
          : 'breached'
        : Date.now() - firstCustomerMessageAt <= targetSeconds * 1000
        ? 'pending'
        : 'breached'
      : undefined);
  const explicitChannelType =
    typeof conversation?.channelType === 'string' ? conversation.channelType.trim().toLowerCase() : '';
  const hasEmailRoutingMetadata = Boolean(
    conversation?.sourceMailboxId ||
      conversation?.sourceMailboxAddress ||
      conversation?.sourceMailboxType ||
      conversation?.sourceTeamInboxId ||
      conversation?.mailboxId ||
      conversation?.mailboxAddress ||
      conversation?.mailboxDisplayName ||
      conversation?.teamInboxId ||
      conversation?.ownershipModeAtIngest === 'team_inbox' ||
      conversation?.ownershipModeAtIngest === 'team_visible' ||
      conversation?.ownershipModeAtIngest === 'personal_only'
  );
  const inferredChannelType: 'email' | 'chat' =
    explicitChannelType === 'email'
      ? 'email'
      : hasEmailRoutingMetadata
      ? 'email'
      : 'chat';
  const sourceMailboxId = conversation?.sourceMailboxId || undefined;
  const sourceMailboxAddress = conversation?.sourceMailboxAddress || undefined;
  const sourceTeamInboxId = conversation?.sourceTeamInboxId || undefined;
  const routingModeAtIngest = conversation?.routingModeAtIngest || undefined;
  const mailboxId = sourceMailboxId || conversation?.mailboxId || undefined;
  const mailboxAddress = sourceMailboxAddress || conversation?.mailboxAddress || undefined;
  const teamInboxId = sourceTeamInboxId || conversation?.teamInboxId || undefined;
  const routingMode = routingModeAtIngest || conversation?.routingMode || undefined;

  return {
    id: sessionId,
    widgetId,
    teamId,
    status: conversation?.status || 'open',
    ownerType: conversation?.ownerType || undefined,
    ownerId: conversation?.ownerId || undefined,
    handoverState: conversation?.handoverState || undefined,
    modeAtCreation: conversation?.modeAtCreation || undefined,
    allowAIAtCreation: conversation?.allowAIAtCreation === true,
    humanFollowUpRequired: conversation?.humanFollowUpRequired === true,
    routingSnapshot: conversation?.routingSnapshot || undefined,
    ownershipUpdatedAt: toMillis(conversation?.ownershipUpdatedAt) || undefined,
    statusUpdatedAt: toMillis(conversation?.statusUpdatedAt) || undefined,
    lifecycleStatus: conversation?.lifecycleStatus || undefined,
    createdAt,
    lastMessageTimestamp: lastMessageAt,
    lastActivityAt: toMillis(conversation?.lastActivityAt) || lastMessageAt,
    lastMessageText: conversation?.lastMessagePreview || conversation?.lastMessageText || undefined,
    lastMessageId: conversation?.lastMessageId || undefined,
    lastMessageSortKey: conversation?.lastMessageSortKey || undefined,
    agentRequestedAt: toMillis(conversation?.agentRequestedAt) || undefined,
    agentConnectedAt: toMillis(conversation?.agentConnectedAt) || undefined,
    endedAt: toMillis(conversation?.endedAt) || undefined,
    endedBy: conversation?.endedBy || undefined,
    fallbackTriggeredAt: toMillis(conversation?.fallbackTriggeredAt) || undefined,
    visitorUid: conversation?.visitorUid || '',
    agentId: conversation?.agentId || undefined,
    agentName: conversation?.agentName || undefined,
    agentAvatarUrl: conversation?.agentAvatarUrl || undefined,
    agentDepartment: conversation?.agentDepartment || undefined,
    agentTyping: conversation?.agentTyping || undefined,
    assignmentPending: conversation?.assignmentPending === true,
    agentNotifiedAt: toMillis(conversation?.agentNotifiedAt) || undefined,
    assignedByAI: conversation?.assignedByAI === true,
    assignedUserId: conversation?.assignedUserId || undefined,
    assignedBy: conversation?.assignedBy || undefined,
    assignedByName: conversation?.assignedByName || undefined,
    assignmentReason: conversation?.assignmentReason || undefined,
    assignedAt: toMillis(conversation?.assignedAt) || undefined,
    lastAssignmentRequestId: conversation?.lastAssignmentRequestId || undefined,
    lastNotifiedAssignmentRequestId: conversation?.lastNotifiedAssignmentRequestId || undefined,
    chatType: conversation?.chatType || undefined,
    channelType: inferredChannelType,
    mailboxId,
    mailboxAddress,
    mailboxDisplayName: conversation?.mailboxDisplayName || undefined,
    teamInboxId,
    routingMode,
    assigneeUserId: conversation?.assigneeUserId || undefined,
    sourceMailboxId,
    sourceMailboxAddress,
    sourceMailboxType: conversation?.sourceMailboxType || undefined,
    sourceTeamInboxId,
    routingModeAtIngest,
    ownershipModeAtIngest: conversation?.ownershipModeAtIngest || undefined,
    snoozeUntil: toMillis(conversation?.snoozeUntil) || undefined,
    snoozedBy: conversation?.snoozedBy || undefined,
    reminderAt: toMillis(conversation?.reminderAt) || undefined,
    statusChangedBy: conversation?.statusChangedBy || undefined,
    statusChangedAt: toMillis(conversation?.statusChangedAt) || undefined,
    visitor: normalizeVisitor(conversation?.visitor),
    conversationId,
    canonicalConversationId: conversation?.canonicalConversationId || undefined,
    mergedIntoConversationId: conversation?.mergedIntoConversationId || undefined,
    identityId: conversation?.identityId || undefined,
    externalUserId: conversation?.externalUserId || undefined,
    emailHash: conversation?.emailHash || conversation?.identityEmailHash || undefined,
    firstCustomerMessageAt,
    firstCustomerMessageId: conversation?.firstCustomerMessageId || undefined,
    firstAgentReplyAt,
    firstAgentReplyMessageId: conversation?.firstAgentReplyMessageId || undefined,
    firstResponseSeconds: derivedResponseSeconds,
    slaTargetSeconds: targetSeconds,
    slaStatus: derivedSlaStatus,
    lastCustomerMessageAt: toMillis(conversation?.lastCustomerMessageAt) || undefined,
    lastAgentMessageAt: toMillis(conversation?.lastAgentMessageAt) || undefined,
    lastMessageSender: conversation?.lastMessageSender || undefined
  };
};

export type ConversationsPage = {
  sessions: AgentSession[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
};

export const fetchConversationsPage = async (
  teamId: string,
  pageSize: number,
  lastDoc?: QueryDocumentSnapshot<DocumentData> | null
): Promise<ConversationsPage> => {
  try {
    let q = query(
      getConversationsCollection(teamId),
      orderBy('lastMessageAt', 'desc'),
      limit(pageSize)
    );

    if (lastDoc) {
      q = query(q, startAfter(lastDoc));
    }

    const snapshot = await getDocs(q);
    const sessions = snapshot.docs.map(docSnap =>
      mapConversationToSession(docSnap.data(), docSnap.id)
    );
    const newLastDoc = snapshot.docs.length > 0 ? snapshot.docs[snapshot.docs.length - 1] : null;

    return {
      sessions,
      lastDoc: newLastDoc,
      hasMore: snapshot.docs.length === pageSize
    };
  } catch (error) {
    logger.error('Failed to fetch conversations', error);
    return { sessions: [], lastDoc: null, hasMore: false };
  }
};

export const fetchConversationBySessionId = async (
  teamId: string,
  sessionId: string
): Promise<AgentSession | null> => {
  try {
    const collectionRef = getConversationsCollection(teamId);
    const directQuery = query(collectionRef, where('sessionId', '==', sessionId), limit(1));
    const snapshot = await getDocs(directQuery);
    if (!snapshot.empty) {
      const docSnap = snapshot.docs[0];
      return mapConversationToSession(docSnap.data(), docSnap.id);
    }

    const fallbackQuery = query(collectionRef, where('lastSessionId', '==', sessionId), limit(1));
    const fallbackSnapshot = await getDocs(fallbackQuery);
    if (!fallbackSnapshot.empty) {
      const docSnap = fallbackSnapshot.docs[0];
      return mapConversationToSession(docSnap.data(), docSnap.id);
    }

    const docRef = doc(db, 'teams', teamId, CONVERSATIONS_COLLECTION, sessionId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return mapConversationToSession(docSnap.data(), docSnap.id);
    }

    return null;
  } catch (error) {
    logger.error('Failed to fetch conversation by session id', error);
    return null;
  }
};
