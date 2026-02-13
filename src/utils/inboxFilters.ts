import { AgentSession, AgentMessage, getAgentSessionMessages } from '@/services/agentHandover';

/**
 * Utility functions for filtering conversations based on inbox sections
 */

export type InboxSection = 'inbox' | 'mentions' | 'unassigned' | 'snoozed' | 'closed' | 'ai-inbox' | 'ai-routed' | 'ai-abandoned';

type WidgetAIConfig = Record<string, boolean>;

const isAIEnabledForSession = (session: AgentSession, widgetAIConfig: WidgetAIConfig): boolean => {
  return widgetAIConfig[session.widgetId] === true;
};

const isEscalatedToHuman = (session: AgentSession): boolean => {
  return (
    session.status === 'agent_requested' ||
    session.status === 'in_queue' ||
    session.status === 'assigned_pending' ||
    session.assignmentPending === true
  );
};

const isRoutedToSpecificHuman = (session: AgentSession): boolean => {
  return session.status === 'assigned_pending';
};

/**
 * Normalize session status to simplified 3-status system
 * Maps legacy statuses to the new simplified system
 */
export const normalizeStatus = (status: string): 'new' | 'open' | 'closed' => {
  const normalizedStatus = status.toLowerCase();

  // Map legacy statuses to simplified system
  if (normalizedStatus === 'new') return 'new';
  if (['agent_requested', 'pending', 'agent_connected', 'active', 'open', 'assigned', 'in_queue', 'assigned_pending'].includes(normalizedStatus)) {
    return 'open';
  }
  if (['resolved', 'ended', 'closed'].includes(normalizedStatus)) return 'closed';

  // Default fallback for unknown statuses
  return 'new';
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
  return session.agentId === userId;
};

/**
 * Check if a conversation is assigned to a team but not to a specific user
 */
export const isTeamAssigned = (session: AgentSession, teamId: string): boolean => {
  return session.teamId === teamId && !session.agentId;
};

/**
 * Check if a conversation is unassigned
 */
export const isUnassigned = (session: AgentSession): boolean => {
  return !session.agentId;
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
    const status = normalizeStatus(session.status);
    
    // Only show new and open conversations
    if (!['new', 'open'].includes(status)) return false;
    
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
    const status = normalizeStatus(session.status);
    
    // Show both new and open conversations that are unassigned
    if (!['new', 'open'].includes(status)) return false;
    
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

    const status = normalizeStatus(session.status);
    return ['new', 'open'].includes(status);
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

    const status = normalizeStatus(session.status);
    return status !== 'closed';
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

    const status = normalizeStatus(session.status);
    return status === 'closed';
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
    const status = normalizeStatus(session.status);
    
    // Don't show closed conversations
    if (status === 'closed') return false;
    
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
  const sessionsToCheck = sessions.filter(session => !isAssignedToUser(session, userId));
  
  // Load messages for each session (in parallel for better performance)
  const messagePromises = sessionsToCheck.map(async (session) => {
    try {
      const sessionMessages = await getAgentSessionMessages(session.widgetId, session.id);
      return { sessionId: session.id, messages: sessionMessages };
    } catch (error) {
      console.error(`Error loading messages for session ${session.id}:`, error);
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
