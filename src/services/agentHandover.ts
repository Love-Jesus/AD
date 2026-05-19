import {
  ref,
  get,
  set,
  update,
  push,
  onValue,
  off,
  serverTimestamp,
  DataSnapshot,
  query,
  orderByChild,
  equalTo
} from 'firebase/database';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { auth } from '@/lib/firebase';
import { getDatabase } from 'firebase/database';
import { getCurrentUserId } from './permissions';
import { getWidgets } from './widgets';
import { getUserTeams } from './getUserTeams';
import { logger } from '@/utils/logger';
import { normalizeConversationStatus } from '@/lib/conversationLifecycle';

// Types
interface WidgetInfo {
  id: string;
  teamId?: string;
  [key: string]: unknown;
}

const isPermissionDeniedError = (error: unknown): boolean => {
  const asAny = error as { code?: string; message?: string };
  if (
    typeof asAny?.code === 'string' &&
    (asAny.code.includes('permission-denied') || asAny.code.includes('permission_denied'))
  ) {
    return true;
  }
  const message = typeof asAny?.message === 'string' ? asAny.message.toLowerCase() : '';
  return (
    message.includes('permission denied') ||
    message.includes('permission_denied') ||
    message.includes('insufficient permissions')
  );
};

const hasValidSessionRef = (widgetId: string, sessionId: string): boolean => {
  return (
    typeof widgetId === 'string' &&
    widgetId.trim().length > 0 &&
    typeof sessionId === 'string' &&
    sessionId.trim().length > 0
  );
};

const normalizeSessionRefPart = (value: string | null | undefined): string =>
  typeof value === 'string' ? value.trim() : '';

const assignmentErrorIndicatesMissingSession = (error: unknown): boolean => {
  const asAny = error as { code?: string; message?: string };
  const code = String(asAny?.code || '').toLowerCase();
  const message = String(asAny?.message || '').toLowerCase();
  return (
    code.includes('failed-precondition') &&
    (message.includes('session does not exist') || message.includes('session not found'))
  );
};

const resolveWidgetIdForSession = async (
  sessionId: string,
  preferredWidgetId?: string
): Promise<string | null> => {
  const normalizedSessionId = normalizeSessionRefPart(sessionId);
  if (!normalizedSessionId) return null;

  const candidateWidgetIds: string[] = [];
  const seenWidgetIds = new Set<string>();
  const addCandidate = (widgetId: string | null | undefined) => {
    const normalized = normalizeSessionRefPart(widgetId);
    if (!normalized || seenWidgetIds.has(normalized)) return;
    seenWidgetIds.add(normalized);
    candidateWidgetIds.push(normalized);
  };

  addCandidate(preferredWidgetId);

  try {
    const widgets = await getWidgets();
    widgets.forEach((widget) => {
      addCandidate((widget as { id?: string })?.id);
    });
  } catch (error) {
    logger.warn('Failed to load widgets while resolving widgetId for assignment', error);
  }

  if (candidateWidgetIds.length === 0) return null;

  const rtdb = getDatabase();
  for (const candidateWidgetId of candidateWidgetIds) {
    try {
      const sessionSnapshot = await get(
        ref(rtdb, `widget_sessions/${candidateWidgetId}/${normalizedSessionId}`)
      );
      if (sessionSnapshot.exists()) {
        return candidateWidgetId;
      }
    } catch (error) {
      if (!isPermissionDeniedError(error)) {
        logger.debug('Failed probing widget/session path while resolving assignment target', {
          widgetId: candidateWidgetId,
          sessionId: normalizedSessionId,
          error
        });
      }
    }
  }

  return null;
};

export interface AgentSession {
  id: string;
  widgetId: string;
  teamId: string;
  status:
    | 'open'
    | 'waiting_on_customer'
    | 'waiting_on_team'
    | 'resolved'
    // temporary legacy-read compatibility:
    | 'new'
    | 'closed'
    | 'agent_requested'
    | 'pending'
    | 'agent_connected'
    | 'active'
    | 'assigned'
    | 'in_queue'
    | 'ended'
    | 'assigned_pending';
  ownerType?: 'ai' | 'queue' | 'agent' | 'none';
  ownerId?: string | null;
  handoverState?: 'none' | 'requested' | 'queued_for_human' | 'human_engaged';
  modeAtCreation?: 'human' | 'hybrid' | 'ai_first';
  allowAIAtCreation?: boolean;
  humanFollowUpRequired?: boolean;
  routingSnapshot?: {
    firstResponder: 'human' | 'hybrid' | 'ai_first';
    aiState: string;
    routingAllowsAI: boolean;
    availabilityDecision?: 'human_available' | 'human_unavailable' | 'unknown';
    evaluatedAt: number;
  } | null;
  ownershipUpdatedAt?: number;
  statusUpdatedAt?: number;
  lifecycleStatus?: 'open' | 'waiting_customer' | 'waiting_internal' | 'closed';
  snoozeUntil?: number; // Separate snooze mechanism
  snoozedBy?: string | null;
  reminderAt?: number;
  statusChangedBy?: string | null;
  statusChangedAt?: number;
  createdAt: number;
  lastMessageTimestamp?: number;
  lastActivityAt?: number;
  lastMessageText?: string;
  lastMessageId?: string;
  lastMessageSortKey?: string;
  agentRequestedAt?: number;
  agentConnectedAt?: number;
  endedAt?: number;
  endedBy?: string;
  fallbackTriggeredAt?: number;
  visitorUid: string;
  agentId?: string;
  agentName?: string;
  agentAvatarUrl?: string;
  agentDepartment?: string;
  agentTyping?: boolean;
  assignmentPending?: boolean; // Added for notification flow
  agentNotifiedAt?: number; // Added for notification flow
  assignedByAI?: boolean;
  assignedUserId?: string;
  assignedBy?: string;
  assignedByName?: string;
  assignmentReason?: string;
  assignedAt?: number;
  lastAssignmentRequestId?: string;
  lastNotifiedAssignmentRequestId?: string;
  chatType?: string;
  channelType?: 'email' | 'chat' | string;
  mailboxId?: string;
  mailboxAddress?: string;
  mailboxDisplayName?: string;
  teamInboxId?: string;
  routingMode?: 'manual' | 'default_owner' | 'round_robin';
  assigneeUserId?: string | null;
  sourceMailboxId?: string | null;
  sourceMailboxAddress?: string | null;
  sourceMailboxType?: 'shared' | 'personal' | null;
  sourceTeamInboxId?: string | null;
  routingModeAtIngest?: 'manual' | 'default_owner' | 'round_robin' | null;
  ownershipModeAtIngest?: 'team_inbox' | 'team_visible' | 'personal_only' | null;
  conversationId?: string;
  canonicalConversationId?: string;
  mergedIntoConversationId?: string;
  identityId?: string;
  externalUserId?: string;
  emailHash?: string;
  firstCustomerMessageAt?: number;
  firstCustomerMessageId?: string;
  firstAgentReplyAt?: number;
  firstAgentReplyMessageId?: string;
  firstResponseSeconds?: number;
  slaTargetSeconds?: number;
  slaStatus?: string;
  lastCustomerMessageAt?: number;
  lastAgentMessageAt?: number;
  lastMessageSender?: string;
  visitor: {
    firstSeen: number;
    url: string;
    referrer: string;
    userAgent: string;
    email?: string;
    name?: string;
    phone?: string;
    qualificationAnswers?: Record<string, string>;
  };
  automation?: {
    runId?: string;
    ruleId?: string | null;
    fields?: string[];
    createdAt?: number;
    expiresAt?: number;
  };
}

type SessionQueryStatus =
  | 'all'
  | 'open'
  | 'waiting_on_customer'
  | 'waiting_on_team'
  | 'resolved'
  // legacy query aliases (read-only compatibility):
  | 'active'
  | 'agent_requested'
  | 'agent_connected'
  | 'ended';

const normalizeQueryStatus = (status: SessionQueryStatus): 'all' | 'open' | 'waiting_on_customer' | 'waiting_on_team' | 'resolved' => {
  if (status === 'all') return 'all';
  if (status === 'active' || status === 'agent_connected') return 'open';
  if (status === 'agent_requested') return 'waiting_on_team';
  if (status === 'ended') return 'resolved';
  return status;
};

export interface AgentMessage {
  id: string;
  text: string;
  timestamp: number;
  isUser: boolean;
  sender: 'visitor' | 'agent' | 'bot';
  visitorUid: string;
  senderUserId?: string;
  fileUrl?: string;
  audioUrl?: string;
  audioDuration?: number;
  reactions?: Record<string, number>;
  status?: 'sent' | 'delivered' | 'read' | 'error';
  isInternal?: boolean;
  mentions?: string[];
  sources?: Array<{ title: string; url?: string; type?: string }>;
}

// ============================================================
// SESSION QUERIES
// ============================================================

/**
 * Get active sessions for a team
 * Now accepts userTeams as parameter to avoid duplicate getUserTeams calls
 */
export const getAgentSessions = async (
  status: SessionQueryStatus = 'all',
  providedUserTeams?: string[]
): Promise<AgentSession[]> => {
  try {
    const userId = getCurrentUserId();
    if (!userId) {
      logger.warn('User not authenticated');
      return [];
    }

    // Use provided userTeams or get from cache
    let userTeams: string[] = providedUserTeams || [];
    if (userTeams.length === 0) {
      // Fallback to cache if no teams provided (for backward compatibility)
      userTeams = await getUserTeams();
    }

    if (userTeams.length === 0) {
      logger.warn('User has no teams assigned');
      return [];
    }

    // Get all widgets for the current team with better error handling
    let widgets: WidgetInfo[] = [];
    try {
      const fetchedWidgets = await getWidgets();
      widgets = fetchedWidgets.map(widget => {
        const widgetData = widget as unknown;
        const widgetObj = widgetData as { id?: string; teamId?: string; base?: { teamId?: string } };

        return {
          id: typeof widgetObj.id === 'string' ? widgetObj.id : '',
          teamId: typeof widgetObj.teamId === 'string' ? widgetObj.teamId :
                 (widgetObj.base && typeof widgetObj.base.teamId === 'string' ? widgetObj.base.teamId : undefined)
        };
      }).filter(widget => widget.id);
    } catch (widgetsError) {
      logger.error('Error getting widgets:', widgetsError);
      widgets = [];
    }

    if (!widgets || widgets.length === 0) {
      logger.debug('No widgets found for user teams');
      return [];
    }

    // Guard against stale/cross-team widgets to avoid unnecessary RTDB permission-denied reads.
    widgets = widgets.filter((widget) => widget.teamId && userTeams.includes(widget.teamId));
    if (widgets.length === 0) {
      logger.debug('No widgets matched current user team memberships');
      return [];
    }

    const rtdb = getDatabase();
    const allSessions: AgentSession[] = [];

    const canonicalQueryStatus = normalizeQueryStatus(status);

    // Get sessions for each widget
    for (const widget of widgets) {
      try {
        const widgetId = widget.id;
        logger.debug(`Fetching sessions for widget: ${widgetId}`);

        if (!widget.teamId) {
          logger.warn('Skipping widget without teamId for session query', { widgetId });
          continue;
        }

        const widgetSessionsRef = ref(rtdb, `widget_sessions/${widgetId}`);
        const widgetSessionsQuery = query(
          widgetSessionsRef,
          orderByChild('teamId'),
          equalTo(widget.teamId)
        );
        const snapshot = await get(widgetSessionsQuery);

        if (!snapshot.exists()) {
          logger.debug(`No sessions found for widget: ${widgetId}`);
          continue;
        }

        const sessionData = snapshot.val();

        // Process each session in the widget
        for (const sessionId in sessionData) {
          const session = sessionData[sessionId];

          // Check if the session's team ID matches any of the user's teams
          const shouldIncludeSession = userTeams.includes(session.teamId);

          if (!shouldIncludeSession) {
            logger.debug(`Session team ID ${session.teamId} doesn't match any of user's teams: ${userTeams.join(', ')}`);
            continue;
          }

          // Filter by canonical status if specified.
          if (canonicalQueryStatus !== 'all' && normalizeConversationStatus(session.status) !== canonicalQueryStatus) {
            continue;
          }

          allSessions.push({
            id: sessionId,
            widgetId,
            ...session
          });
        }
      } catch (error) {
        if (isPermissionDeniedError(error)) {
          logger.warn(`Skipping widget ${widget.id} session query due to permission rules`);
        } else {
          logger.error(`Error fetching sessions for widget ${widget.id}:`, error);
        }
        // Continue with other widgets even if one fails
      }
    }

    // Sort by lastMessageTimestamp or createdAt (descending)
    return allSessions.sort((a, b) => {
      const timeA = a.lastMessageTimestamp || a.createdAt;
      const timeB = b.lastMessageTimestamp || b.createdAt;
      return timeB - timeA;
    });
  } catch (error) {
    logger.error('Error getting agent sessions:', error);
    return [];
  }
};

/**
 * Get sessions with agent requested status
 */
export const getAgentRequestedSessions = async (): Promise<AgentSession[]> => {
  return getAgentSessions('waiting_on_team');
};

// ============================================================
// MESSAGE OPERATIONS
// ============================================================

/**
 * Get messages for a session
 */
export const getAgentSessionMessages = async (
  widgetId: string,
  sessionId: string
): Promise<AgentMessage[]> => {
  if (!hasValidSessionRef(widgetId, sessionId)) {
    logger.warn('Skipping getAgentSessionMessages with invalid session reference', { widgetId, sessionId });
    return [];
  }

  try {
    const rtdb = getDatabase();
    const messagesRef = ref(rtdb, `widget_sessions/${widgetId}/${sessionId}/messages`);
    const snapshot = await get(messagesRef);

    if (!snapshot.exists()) {
      return [];
    }

    const messagesData = snapshot.val();
    const messages: AgentMessage[] = [];

    for (const messageId in messagesData) {
      messages.push({
        id: messageId,
        ...messagesData[messageId]
      });
    }

    // Sort by timestamp (ascending)
    return messages.sort((a, b) => a.timestamp - b.timestamp);
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      logger.warn('Permission denied loading session messages', { widgetId, sessionId });
      return [];
    }
    console.error('Error getting session messages:', error);
    throw error;
  }
};

/**
 * Listen to session messages
 */
export const listenToSessionMessages = (
  widgetId: string,
  sessionId: string,
  callback: (messages: AgentMessage[]) => void
): (() => void) => {
  if (!hasValidSessionRef(widgetId, sessionId)) {
    logger.warn('Skipping listenToSessionMessages with invalid session reference', { widgetId, sessionId });
    callback([]);
    return () => {};
  }

  const rtdb = getDatabase();
  const messagesRef = ref(rtdb, `widget_sessions/${widgetId}/${sessionId}/messages`);
  
  const handleMessages = (snapshot: DataSnapshot) => {
    if (!snapshot.exists()) {
      callback([]);
      return;
    }

    const messagesData = snapshot.val();
    const messages: AgentMessage[] = [];

    for (const messageId in messagesData) {
      messages.push({
        id: messageId,
        ...messagesData[messageId]
      });
    }

    // Sort by timestamp (ascending)
    callback(messages.sort((a, b) => a.timestamp - b.timestamp));
  };

  const handleReadError = (error: unknown) => {
    if (isPermissionDeniedError(error)) {
      logger.warn('Permission denied listening to session messages', { widgetId, sessionId });
      callback([]);
      return;
    }
    logger.error('Error listening to session messages', error);
  };

  onValue(messagesRef, handleMessages, handleReadError);

  // Return unsubscribe function
  return () => off(messagesRef, 'value', handleMessages);
};

/**
 * Send a message as an agent
 */
export const sendAgentMessage = async (
  widgetId: string,
  sessionId: string,
  text: string,
  isInternal: boolean = false
): Promise<string> => {
  if (!hasValidSessionRef(widgetId, sessionId)) {
    throw new Error('Invalid session reference for sendAgentMessage');
  }

  const debugId = `${widgetId}:${sessionId}:${getCurrentUserId()}`;

  try {
    logger.debug('Agent sending message', { debugId, isInternal, textLength: text.length });

    const user = auth.currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }

    const rtdb = getDatabase();
    const sessionRef = ref(rtdb, `widget_sessions/${widgetId}/${sessionId}`);
    const sessionSnapshot = await get(sessionRef);
    const sessionData = sessionSnapshot.val();
    const visitorUid = typeof sessionData?.visitorUid === 'string' ? sessionData.visitorUid : null;
    if (!visitorUid) {
      logger.warn('Missing visitorUid for session; sending message without visitorUid', { debugId });
    }

    const messagesRef = ref(rtdb, `widget_sessions/${widgetId}/${sessionId}/messages`);
    const newMessageRef = push(messagesRef);

    const clientTimestamp = Date.now();
    const mentionIds: string[] = [];
    if (typeof text === 'string') {
      const regex = /data-id="([^"]+)"/g;
      let match;
      while ((match = regex.exec(text)) !== null) {
        if (match[1]) mentionIds.push(match[1]);
      }
    }

    const messageData = {
      text,
      isUser: false,
      timestamp: serverTimestamp(),
      timestampClient: clientTimestamp,
      sender: 'agent',
      senderUserId: user.uid,
      agentId: user.uid,
      ...(visitorUid ? { visitorUid } : {}),
      status: 'sent',
      isInternal,
      ...(mentionIds.length > 0 ? { mentions: Array.from(new Set(mentionIds)) } : {})
    };

    await set(newMessageRef, messageData);
    logger.debug('Agent message sent successfully', { debugId, messageId: newMessageRef.key });

    // Update session with last message info
    await update(sessionRef, {
      lastMessageTimestamp: serverTimestamp()
    });

    return newMessageRef.key || '';
  } catch (error) {
    logger.error('Error sending agent message', { debugId, error: error instanceof Error ? error.message : String(error) });
    throw error;
  }
};

/**
 * Mark messages as read
 */
export const markMessagesAsRead = async (
  widgetId: string,
  sessionId: string
): Promise<void> => {
  if (!hasValidSessionRef(widgetId, sessionId)) {
    return;
  }

  try {
    const currentUser = auth.currentUser;
    if (!currentUser) return;

    const rtdb = getDatabase();
    const sessionRef = ref(rtdb, `widget_sessions/${widgetId}/${sessionId}`);
    const sessionSnapshot = await get(sessionRef);
    if (!sessionSnapshot.exists()) return;

    const sessionData = sessionSnapshot.val() || {};
    if (sessionData.visitorUid !== currentUser.uid) {
      // RTDB rules only allow the visitor to write message status.
      return;
    }

    const messagesRef = ref(rtdb, `widget_sessions/${widgetId}/${sessionId}/messages`);
    const snapshot = await get(messagesRef);

    if (!snapshot.exists()) {
      return;
    }

    const messagesData = snapshot.val();
    const updates: Record<string, string> = {};

    for (const messageId in messagesData) {
      const message = messagesData[messageId];
      if (message.isUser && message.status !== 'read') {
        updates[`${messageId}/status`] = 'read';
      }
    }

    if (Object.keys(updates).length > 0) {
      await update(messagesRef, updates);
    }
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      logger.warn('Permission denied marking messages as read', { widgetId, sessionId });
      return;
    }
    console.error('Error marking messages as read:', error);
    throw error;
  }
};

// ============================================================
// AGENT PRESENCE & TYPING
// ============================================================

/**
 * Update agent typing status
 */
export const updateAgentTyping = async (
  widgetId: string,
  sessionId: string,
  isTyping: boolean
): Promise<void> => {
  try {
    const rtdb = getDatabase();
    const sessionRef = ref(rtdb, `widget_sessions/${widgetId}/${sessionId}`);
    await update(sessionRef, {
      agentTyping: isTyping
    });
  } catch (error) {
    console.error('Error updating agent typing status:', error);
    throw error;
  }
};

/**
 * Listen to agent typing status
 */
export const listenToAgentTyping = (
  widgetId: string,
  sessionId: string,
  callback: (isTyping: boolean) => void
): (() => void) => {
  if (!hasValidSessionRef(widgetId, sessionId)) {
    callback(false);
    return () => {};
  }

  const rtdb = getDatabase();
  const typingRef = ref(rtdb, `widget_sessions/${widgetId}/${sessionId}/agentTyping`);
  
  const handleTyping = (snapshot: DataSnapshot) => {
    if (!snapshot.exists()) {
      callback(false);
      return;
    }

    callback(snapshot.val());
  };

  onValue(typingRef, handleTyping);

  // Return unsubscribe function
  return () => off(typingRef, 'value', handleTyping);
};

// ============================================================
// REAL-TIME LISTENERS
// ============================================================

/**
 * Listen to session status changes (legacy - use listenToSessionUpdates instead)
 */
export const listenToSessionStatus = (
  widgetId: string,
  sessionId: string,
  callback: (status: string) => void
): (() => void) => {
  if (!hasValidSessionRef(widgetId, sessionId)) {
    return () => {};
  }

  const rtdb = getDatabase();
  const statusRef = ref(rtdb, `widget_sessions/${widgetId}/${sessionId}/status`);

  const handleStatus = (snapshot: DataSnapshot) => {
    if (!snapshot.exists()) {
      return;
    }

    callback(snapshot.val());
  };

  const handleReadError = (error: unknown) => {
    if (isPermissionDeniedError(error)) {
      logger.warn('Permission denied listening to session status', { widgetId, sessionId });
      return;
    }
    logger.error('Error listening to session status', error);
  };

  onValue(statusRef, handleStatus, handleReadError);

  // Return unsubscribe function
  return () => off(statusRef, 'value', handleStatus);
};

/**
 * Listen to session updates that affect UI state
 * More efficient than listening to entire session object
 */
export const listenToSessionUpdates = (
  widgetId: string,
  sessionId: string,
  callback: (updates: Partial<AgentSession>) => void
): (() => void) => {
  if (!hasValidSessionRef(widgetId, sessionId)) {
    return () => {};
  }

  const rtdb = getDatabase();

  // Fields that affect UI state and need real-time updates
  const uiFields = [
    'status',
    'reminderAt',
    'statusChangedBy',
    'statusChangedAt',
    'agentId',
    'agentName',
    'agentAvatarUrl',
    'agentDepartment',
    'agentConnectedAt',
    'assignmentPending',
    'assignedByAI',
    'assignedUserId',
    'assignmentReason',
    'assignedAt'
  ];

  // Visitor fields that need real-time updates
  const visitorFields = ['name', 'email', 'phone', 'company'];

  const unsubscribes: (() => void)[] = [];

  // Listen to main session fields
  uiFields.forEach(field => {
    const fieldRef = ref(rtdb, `widget_sessions/${widgetId}/${sessionId}/${field}`);

    const handleFieldUpdate = (snapshot: DataSnapshot) => {
      const value = snapshot.val();
      // Only call callback if the field actually has a value (exists)
      if (snapshot.exists()) {
        callback({ [field]: value });
      }
    };

    onValue(fieldRef, handleFieldUpdate);
    unsubscribes.push(() => off(fieldRef, 'value', handleFieldUpdate));
  });

  // Listen to visitor data fields
  visitorFields.forEach(field => {
    const visitorFieldRef = ref(rtdb, `widget_sessions/${widgetId}/${sessionId}/visitor/${field}`);

    const handleVisitorFieldUpdate = (snapshot: DataSnapshot) => {
      const value = snapshot.val();
      // Update the visitor object with the specific field
      callback({
        visitor: {
          [field]: value
        }
      } as any);
    };

    onValue(visitorFieldRef, handleVisitorFieldUpdate);
    unsubscribes.push(() => off(visitorFieldRef, 'value', handleVisitorFieldUpdate));
  });

  // Return combined unsubscribe function
  return () => {
    unsubscribes.forEach(unsubscribe => unsubscribe());
  };
};

// ============================================================
// SESSION UPDATES (Client-side only)
// ============================================================

/**
 * Update agent session
 * Note: For assignment and ending sessions, use the Cloud Function wrappers below
 */
export const updateAgentSession = async (
  widgetId: string,
  sessionId: string,
  data: Partial<AgentSession>
): Promise<void> => {
  if (!hasValidSessionRef(widgetId, sessionId)) {
    throw new Error('Invalid session reference for updateAgentSession');
  }

  try {
    const forbiddenLifecycleKeys: Array<keyof AgentSession> = [
      'status',
      'ownerType',
      'ownerId',
      'handoverState',
      'humanFollowUpRequired'
    ];
    const sanitizedData = Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined)
    ) as Partial<AgentSession>;
    let strippedKeyCount = 0;
    forbiddenLifecycleKeys.forEach((key) => {
      if (key in sanitizedData) {
        delete sanitizedData[key];
        strippedKeyCount += 1;
      }
    });
    if (strippedKeyCount > 0) {
      logger.warn('Blocked direct lifecycle write in updateAgentSession; use transition request/callables instead.', {
        widgetId,
        sessionId,
        strippedKeyCount
      });
    }
    if (Object.keys(sanitizedData).length === 0) {
      return;
    }

    const rtdb = getDatabase();
    const sessionRef = ref(rtdb, `widget_sessions/${widgetId}/${sessionId}`);
    await update(sessionRef, sanitizedData);
  } catch (error) {
    console.error('Error updating agent session:', error);
    throw error;
  }
};

type AgentTransitionRequest = {
  action:
    | 'request_human'
    | 'queue_for_human'
    | 'assign_agent'
    | 'accept_agent'
    | 'set_waiting_on_customer'
    | 'set_waiting_on_team'
    | 'resolve'
    | 'reopen'
    | 'release_to_queue'
    | 'ai_resume'
    | 'set_human_follow_up_required';
  reason?: string;
  source?: string;
  idempotencyKey?: string;
  payload?: Record<string, unknown>;
};

const waitForTransitionOutcome = async (
  widgetId: string,
  sessionId: string,
  requestId: string
): Promise<void> => {
  const rtdb = getDatabase();
  const outcomeRef = ref(rtdb, `widget_sessions/${widgetId}/${sessionId}/transitionRequests/${requestId}`);
  const maxAttempts = 32;
  const pollDelayMs = 250;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const snap = await get(outcomeRef);
    const data = (snap.exists() ? snap.val() : null) as { requestStatus?: string; errorMessage?: string } | null;
    const requestStatus = String(data?.requestStatus || '').trim().toLowerCase();
    if (requestStatus === 'applied') return;
    if (requestStatus === 'rejected') {
      throw new Error(data?.errorMessage || 'Lifecycle transition request was rejected.');
    }
    await new Promise((resolve) => setTimeout(resolve, pollDelayMs));
  }

  throw new Error('Lifecycle transition request timed out before completion.');
};

export const submitAgentTransitionRequest = async (
  widgetId: string,
  sessionId: string,
  request: AgentTransitionRequest
): Promise<string> => {
  const userId = getCurrentUserId();
  if (!userId) {
    throw new Error('User not authenticated');
  }
  if (!widgetId || !sessionId) {
    throw new Error('widgetId and sessionId are required');
  }

  const rtdb = getDatabase();
  const transitionRef = push(ref(rtdb, `widget_sessions/${widgetId}/${sessionId}/transitionRequests`));
  const requestId = transitionRef.key;
  if (!requestId) {
    throw new Error('Failed to allocate transition request id');
  }

  const idempotencyKey =
    request.idempotencyKey ||
    `${request.action}:${widgetId}:${sessionId}:${userId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;

  await set(transitionRef, {
    action: request.action,
    actorType: 'agent',
    actorId: userId,
    source: request.source || 'dashboard.agentHandover',
    reason: request.reason || null,
    idempotencyKey,
    payload: request.payload || null,
    createdAt: Date.now(),
    requestStatus: 'pending',
    resultType: null,
    processedAt: null,
    processedBy: null,
    errorCode: null,
    errorMessage: null,
    appliedTransitionId: null
  });

  await waitForTransitionOutcome(widgetId, sessionId, requestId);
  return requestId;
};

/**
 * Assign a chat session to a specific agent (pending acceptance)
 * This calls a Cloud Function to keep assignment consistent + auditable
 */
export const assignChatSession = async (
  widgetId: string,
  sessionId: string,
  assigneeUserId: string,
  reason: string = 'manual_assign',
  mode: 'manual_assign' | 'self_assign_on_reply' | 'bulk_assign' = 'manual_assign',
  assignmentRequestId?: string,
  options?: { conversationId?: string }
): Promise<{ success: boolean; alreadyAssigned?: boolean }> => {
  try {
    const normalizedSessionId = normalizeSessionRefPart(sessionId);
    let normalizedWidgetId = normalizeSessionRefPart(widgetId);
    if (!normalizedWidgetId && normalizedSessionId) {
      normalizedWidgetId = (await resolveWidgetIdForSession(normalizedSessionId)) || '';
    }
    if (!hasValidSessionRef(normalizedWidgetId, normalizedSessionId)) {
      throw new Error('widgetId and sessionId are required');
    }

    logger.debug(`Assigning session ${normalizedSessionId} to ${assigneeUserId} via Cloud Function`);

    const requestId =
      assignmentRequestId ||
      (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `assign_${Date.now()}_${Math.random().toString(36).slice(2)}`);

    const functions = getFunctions();
    const assignChatSessionFunc = httpsCallable(functions, 'assignChatSession');

    const invokeAssign = (widgetIdForCall: string) =>
      assignChatSessionFunc({
        widgetId: widgetIdForCall,
        sessionId: normalizedSessionId,
        assigneeUserId,
        reason,
        mode,
        assignmentRequestId: requestId,
        conversationId: normalizeSessionRefPart(options?.conversationId) || null
      });

    try {
      const result = await invokeAssign(normalizedWidgetId);
      return result.data as { success: boolean; alreadyAssigned?: boolean };
    } catch (error) {
      if (assignmentErrorIndicatesMissingSession(error)) {
        const resolvedWidgetId = await resolveWidgetIdForSession(
          normalizedSessionId,
          normalizedWidgetId
        );
        if (resolvedWidgetId && resolvedWidgetId !== normalizedWidgetId) {
          logger.warn('Retrying assignChatSession with resolved widgetId', {
            sessionId: normalizedSessionId,
            attemptedWidgetId: normalizedWidgetId,
            resolvedWidgetId
          });
          const retryResult = await invokeAssign(resolvedWidgetId);
          return retryResult.data as { success: boolean; alreadyAssigned?: boolean };
        }
      }
      throw error;
    }
  } catch (error) {
    logger.error('Error assigning chat session:', {
      widgetId,
      sessionId,
      assigneeUserId,
      error
    });
    throw error;
  }
};

// ============================================================
// CLOUD FUNCTION WRAPPERS (NEW - CRITICAL)
// ============================================================

/**
 * Accept/assign agent to a chat session
 * IMPORTANT: This calls the Cloud Function which properly:
 * - Updates session status to 'agent_connected'
 * - Updates agent capacity/availability
 * - Adds system message
 * - Removes from queue/overflow collections
 */
export const acceptAgentSession = async (
  widgetId: string,
  sessionId: string,
  options?: { conversationId?: string }
): Promise<{ success: boolean }> => {
  try {
    const normalizedSessionId = normalizeSessionRefPart(sessionId);
    let normalizedWidgetId = normalizeSessionRefPart(widgetId);
    if (!normalizedWidgetId && normalizedSessionId) {
      normalizedWidgetId = await resolveWidgetIdForSession(normalizedSessionId) || '';
    }
    if (!hasValidSessionRef(normalizedWidgetId, normalizedSessionId)) {
      throw new Error('widgetId and sessionId are required');
    }

    logger.debug(`Accepting session ${normalizedSessionId} via Cloud Function`);

    const functions = getFunctions();
    const handleAgentAssignment = httpsCallable(functions, 'handleAgentAssignment');

    const invokeAccept = (targetWidgetId: string) =>
      handleAgentAssignment({
        widgetId: targetWidgetId,
        sessionId: normalizedSessionId,
        agentId: getCurrentUserId(),
        conversationId: normalizeSessionRefPart(options?.conversationId) || null
      });

    try {
      const result = await invokeAccept(normalizedWidgetId);
      logger.info(`Agent assignment successful for session ${normalizedSessionId}`);
      return result.data as { success: boolean };
    } catch (error) {
      if (assignmentErrorIndicatesMissingSession(error)) {
        const resolvedWidgetId = await resolveWidgetIdForSession(normalizedSessionId, normalizedWidgetId);
        if (resolvedWidgetId && resolvedWidgetId !== normalizedWidgetId) {
          logger.warn('Retrying handleAgentAssignment with resolved widgetId', {
            sessionId: normalizedSessionId,
            attemptedWidgetId: normalizedWidgetId,
            resolvedWidgetId
          });
          const retryResult = await invokeAccept(resolvedWidgetId);
          return retryResult.data as { success: boolean };
        }
      }
      throw error;
    }
  } catch (error) {
    logger.error('Error accepting agent session:', error instanceof Error ? error.message : String(error));
    throw error;
  }
};

/**
 * End a chat session
 * IMPORTANT: This calls the Cloud Function which properly:
 * - Updates session status to 'resolved'
 * - Decrements agent's active chat count
 * - Updates agent availability
 * - Adds system message
 */
export const endAgentSession = async (
  widgetId: string,
  sessionId: string
): Promise<{ success: boolean }> => {
  try {
    logger.debug(`Ending session ${sessionId} via Cloud Function`);

    const functions = getFunctions();
    const endChatSessionFunc = httpsCallable(functions, 'endChatSession');

    const result = await endChatSessionFunc({
      widgetId,
      sessionId
    });

    logger.info(`Session ended successfully for ${sessionId}`);
    return result.data as { success: boolean };
  } catch (error) {
    logger.error('Error ending agent session:', error);
    throw error;
  }
};

/**
 * Reopen a chat session
 * IMPORTANT: This calls the Cloud Function which properly:
 * - Updates session status back to 'open'
 * - Adds system message
 */
export const reopenChatSession = async (
  widgetId: string,
  sessionId: string
): Promise<{ success: boolean }> => {
  try {
    logger.debug(`Reopening session ${sessionId} via Cloud Function`);

    const functions = getFunctions();
    const reopenChatSessionFunc = httpsCallable(functions, 'reopenChatSession');

    const result = await reopenChatSessionFunc({
      widgetId,
      sessionId
    });

    logger.info(`Session reopened successfully for ${sessionId}`);
    return result.data as { success: boolean };
  } catch (error) {
    logger.error('Error reopening agent session:', error);
    throw error;
  }
};

// ============================================================
// LEGACY FUNCTIONS (DEPRECATED - DO NOT USE)
// ============================================================

/**
 * @deprecated Use acceptAgentSession() instead (calls Cloud Function)
 * This function is kept for backward compatibility but should not be used.
 * It bypasses proper agent capacity management and notification cleanup.
 */
export const assignAgentToSession = async (
  widgetId: string,
  sessionId: string,
  agentId: string,
  _agentName: string,
  _agentAvatarUrl: string
): Promise<void> => {
  logger.warn('assignAgentToSession is deprecated. Use acceptAgentSession() instead.');
  const functions = getFunctions();
  const handleAgentAssignment = httpsCallable(functions, 'handleAgentAssignment');

  await handleAgentAssignment({
    widgetId,
    sessionId,
    agentId
  });
};

/**
 * @deprecated Use endAgentSession() instead (calls Cloud Function)
 * This function is kept for backward compatibility but should not be used.
 * It bypasses proper agent capacity management.
 */
export const endChatSession = async (
  widgetId: string,
  sessionId: string
): Promise<void> => {
  logger.warn('endChatSession is deprecated. Use endAgentSession() instead.');

  await endAgentSession(widgetId, sessionId);
};
