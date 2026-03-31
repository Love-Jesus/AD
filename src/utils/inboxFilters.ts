import { AgentSession, AgentMessage, getAgentSessionMessages } from '@/services/agentHandover';
import {
  normalizeConversationStatus,
  normalizeOwnerType
} from '@/lib/conversationLifecycle';

/**
 * Utility functions for filtering conversations based on inbox sections
 */

export type InboxSection = 'inbox' | 'mentions' | 'unassigned' | 'snoozed' | 'closed' | 'ai-inbox' | 'ai-routed' | 'ai-abandoned';

type WidgetAIConfig = Record<string, boolean>;

const isEmailBackedSession = (session: AgentSession): boolean => {
  return Boolean(
    session.channelType === 'email' ||
      session.sourceMailboxId ||
      session.sourceMailboxAddress ||
      session.sourceMailboxType ||
      session.sourceTeamInboxId ||
      session.mailboxId ||
      session.mailboxAddress ||
      session.mailboxDisplayName ||
      session.teamInboxId ||
      session.ownershipModeAtIngest === 'team_inbox' ||
      session.ownershipModeAtIngest === 'team_visible' ||
      session.ownershipModeAtIngest === 'personal_only'
  );
};

const isAIEnabledForSession = (session: AgentSession, _widgetAIConfig: WidgetAIConfig): boolean => {
  const ownerType = normalizeOwnerType({
    ownerType: session.ownerType,
    ownerId: session.ownerId,
    agentId: session.agentId,
    assignedUserId: session.assignedUserId,
    status: session.status,
    allowAIAtCreation: session.allowAIAtCreation,
    modeAtCreation: session.modeAtCreation
  });
  if (ownerType === 'ai') return true;
  const modeAtCreation = String(session.modeAtCreation || '').trim().toLowerCase();
  return session.allowAIAtCreation === true && (modeAtCreation === 'ai_first' || modeAtCreation === 'hybrid');
};

const isEscalatedToHuman = (session: AgentSession): boolean => {
  const normalizedStatus = normalizeConversationStatus(session.status);
  const ownerType = normalizeOwnerType({
    ownerType: session.ownerType,
    ownerId: session.ownerId,
    agentId: session.agentId,
    assignedUserId: session.assignedUserId,
    status: session.status,
    allowAIAtCreation: session.allowAIAtCreation,
    modeAtCreation: session.modeAtCreation
  });
  return (
    normalizedStatus === 'waiting_on_team' ||
    ownerType === 'queue' ||
    session.handoverState === 'requested' ||
    session.handoverState === 'queued_for_human' ||
    session.assignmentPending === true
  );
};

const isRoutedToSpecificHuman = (session: AgentSession): boolean => {
  const ownerType = normalizeOwnerType({
    ownerType: session.ownerType,
    ownerId: session.ownerId,
    agentId: session.agentId,
    assignedUserId: session.assignedUserId,
    status: session.status,
    allowAIAtCreation: session.allowAIAtCreation,
    modeAtCreation: session.modeAtCreation
  });
  return ownerType === 'agent' && session.assignmentPending === true;
};

const isCanonicalOpenForWork = (session: AgentSession): boolean => {
  const status = normalizeConversationStatus(session.status);
  return status === 'open' || status === 'waiting_on_team' || status === 'waiting_on_customer';
};

/**
 * Check if a session is snoozed based on snoozeUntil timestamp
 */
export const isSnoozed = (session: AgentSession): boolean => {
  return !!(session.snoozeUntil && session.snoozeUntil > Date.now());
};

/**
 * Check if a conversation is assigned to a specific user
 */
export const isAssignedToUser = (session: AgentSession, userId: string): boolean => {
  const ownerType = normalizeOwnerType({
    ownerType: session.ownerType,
    ownerId: session.ownerId,
    agentId: session.agentId,
    assignedUserId: session.assignedUserId,
    status: session.status,
    allowAIAtCreation: session.allowAIAtCreation,
    modeAtCreation: session.modeAtCreation
  });
  if (ownerType === 'agent') {
    return session.ownerId === userId || session.agentId === userId || session.assignedUserId === userId;
  }
  return false;
};

/**
 * Check if a conversation is assigned to a team but not to a specific user
 */
export const isTeamAssigned = (session: AgentSession, teamId: string): boolean => {
  const ownerType = normalizeOwnerType({
    ownerType: session.ownerType,
    ownerId: session.ownerId,
    agentId: session.agentId,
    assignedUserId: session.assignedUserId,
    status: session.status,
    allowAIAtCreation: session.allowAIAtCreation,
    modeAtCreation: session.modeAtCreation
  });
  return session.teamId === teamId && ownerType === 'queue';
};

/**
 * Check if a conversation is unassigned
 */
export const isUnassigned = (session: AgentSession): boolean => {
  const ownerType = normalizeOwnerType({
    ownerType: session.ownerType,
    ownerId: session.ownerId,
    agentId: session.agentId,
    assignedUserId: session.assignedUserId,
    status: session.status,
    allowAIAtCreation: session.allowAIAtCreation,
    modeAtCreation: session.modeAtCreation
  });
  return ownerType === 'queue';
};

/**
 * Check if user is mentioned in conversation messages
 */
export const hasMentions = (messages: AgentMessage[], username: string, displayName?: string): boolean => {
  if (!messages || messages.length === 0) return false;
  
  return messages.some(msg => {
    if (!msg.text) return false;
    
    const text = msg.text.toLowerCase();
    const usernamePattern = `@${username.toLowerCase()}`;
    const displayNamePattern = displayName ? `@${displayName.toLowerCase()}` : '';
    
    return text.includes(usernamePattern) || (displayNamePattern && text.includes(displayNamePattern));
  });
};

/**
 * Filter sessions for Inbox section
 * Shows conversations assigned directly to the user (your to-do list)
 */
export const filterInboxSessions = (
  sessions: AgentSession[],
  userId: string
): AgentSession[] => {
  return sessions.filter(session => {
    if (!isCanonicalOpenForWork(session)) return false;

    // Only show conversations directly assigned to this user
    return isAssignedToUser(session, userId);
  });
};

/**
 * Filter sessions for Unassigned section
 * Shows new and open conversations not assigned to anyone
 */
export const filterUnassignedSessions = (
  sessions: AgentSession[],
  teamId: string
): AgentSession[] => {
  return sessions.filter(session => {
    if (!isCanonicalOpenForWork(session)) return false;

    // Must be unassigned and in the team
    return isUnassigned(session) && session.teamId === teamId;
  });
};

/**
 * Filter sessions for Unassigned section with AI-aware routing
 * - If AI enabled: only show escalations to humans
 * - If AI disabled: show new/open unassigned sessions
 */
export const filterUnassignedSessionsForHumans = (
  sessions: AgentSession[],
  teamId: string,
  widgetAIConfig: WidgetAIConfig
): AgentSession[] => {
  return sessions.filter(session => {
    if (session.teamId !== teamId) return false;
    if (!isUnassigned(session)) return false;

    const aiEnabled = isAIEnabledForSession(session, widgetAIConfig);
    if (aiEnabled) {
      return isEscalatedToHuman(session);
    }

    return isCanonicalOpenForWork(session);
  });
};

/**
 * Filter sessions for AI Inbox section
 * Shows AI-managed conversations that have not been escalated to humans
 */
export const filterAIInboxSessions = (
  sessions: AgentSession[],
  widgetAIConfig: WidgetAIConfig
): AgentSession[] => {
  return sessions.filter(session => {
    if (!isAIEnabledForSession(session, widgetAIConfig)) return false;
    if (session.agentId) return false;
    if (isEscalatedToHuman(session) || isRoutedToSpecificHuman(session)) return false;

    return normalizeConversationStatus(session.status) !== 'resolved';
  });
};

/**
 * Filter sessions for AI Routed section
 * Shows AI escalations that are awaiting human action
 */
export const filterAIRoutedSessions = (
  sessions: AgentSession[],
  widgetAIConfig: WidgetAIConfig
): AgentSession[] => {
  return sessions.filter(session => {
    if (!isAIEnabledForSession(session, widgetAIConfig)) return false;
    if (session.agentId) return false;
    return isEscalatedToHuman(session) || isRoutedToSpecificHuman(session);
  });
};

/**
 * Filter sessions for AI Abandoned section
 * Shows AI-handled sessions that ended without a human agent
 */
export const filterAIAbandonedSessions = (
  sessions: AgentSession[],
  widgetAIConfig: WidgetAIConfig
): AgentSession[] => {
  return sessions.filter(session => {
    if (!isAIEnabledForSession(session, widgetAIConfig)) return false;
    if (session.agentId) return false;

    return normalizeConversationStatus(session.status) === 'resolved';
  });
};

/**
 * Filter sessions for Mentions section
 * Shows conversations where user is mentioned but not assigned
 */
export const filterMentionsSessions = (
  sessions: AgentSession[],
  messages: Record<string, AgentMessage[]>,
  userId: string,
  username: string,
  displayName?: string
): AgentSession[] => {
  return sessions.filter(session => {
    if (normalizeConversationStatus(session.status) === 'resolved') return false;
    
    // Must not be assigned to this user
    if (isAssignedToUser(session, userId)) return false;
    
    // Check for mentions in messages
    const sessionMessages = messages[session.id] || [];
    return hasMentions(sessionMessages, username, displayName);
  });
};

/**
 * Filter sessions for All section
 * Shows all conversations in the team
 */
export const filterAllSessions = (
  sessions: AgentSession[],
  teamId: string
): AgentSession[] => {
  return sessions.filter(session => session.teamId === teamId);
};

/**
 * Load messages for sessions to check for mentions
 * This is an async function that loads messages for sessions that might have mentions
 */
export const loadMessagesForMentions = async (
  sessions: AgentSession[],
  userId: string
): Promise<Record<string, AgentMessage[]>> => {
  const messages: Record<string, AgentMessage[]> = {};
  
  // Only load messages for sessions that are not assigned to the current user
  const sessionsToCheck = sessions.filter(
    session => !isAssignedToUser(session, userId) && !!session.widgetId && !isEmailBackedSession(session)
  );
  
  // Load messages for each session (in parallel for better performance)
  const messagePromises = sessionsToCheck.map(async (session) => {
    try {
      const sessionMessages = await getAgentSessionMessages(session.widgetId, session.id);
      return { sessionId: session.id, messages: sessionMessages };
    } catch (error) {
      const message = (error as { message?: string })?.message || String(error);
      if (!message.toLowerCase().includes('permission denied')) {
        console.error(`Error loading messages for session ${session.id}:`, error);
      }
      return { sessionId: session.id, messages: [] };
    }
  });
  
  const results = await Promise.all(messagePromises);
  
  // Build the messages record
  results.forEach(({ sessionId, messages: sessionMessages }) => {
    messages[sessionId] = sessionMessages;
  });
  
  return messages;
};

/**
 * Calculate unread counts for each inbox section
 */
export const calculateUnreadCounts = (
  sessions: AgentSession[],
  messages: Record<string, AgentMessage[]>,
  unreadCount: Record<string, number>,
  userId: string,
  teamId: string,
  username: string,
  displayName?: string
) => {
  const inboxSessions = filterInboxSessions(sessions, userId);
  const unassignedSessions = filterUnassignedSessions(sessions, teamId);
  const mentionsSessions = filterMentionsSessions(sessions, messages, userId, username, displayName);
  
  return {
    inbox: inboxSessions.reduce((count, session) => count + (unreadCount[session.id] || 0), 0),
    mentions: mentionsSessions.reduce((count, session) => count + (unreadCount[session.id] || 0), 0),
    unassigned: unassignedSessions.reduce((count, session) => count + (unreadCount[session.id] || 0), 0),
  };
};
