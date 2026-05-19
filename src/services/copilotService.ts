// ===================================================================
// COMPLETE COPILOT SERVICE with ALL implementations
// ===================================================================

import { getFunctions, httpsCallable } from 'firebase/functions';
import { getDatabase, ref, update, get } from 'firebase/database';
import { getCurrentUserId } from './permissions';
import { logger } from '@/utils/logger';
import {
  assignChatSession,
  endAgentSession,
  getAgentSessionMessages,
  sendAgentMessage,
} from './agentHandover';

// Types matching backend exactly
export interface AgentMessage {
  id: string;
  sender: string;
  text: string;
  timestamp: number;
  isInternal?: boolean;
}

export interface AgentSession {
  id: string;
  widgetId: string;
  status: string;
  agentName?: string;
  createdAt: number;
  teamId: string;
  visitor?: {
    name?: string;
    email?: string;
  };
  tags?: string[];
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  snoozeUntil?: number;
  snoozedBy?: string | null;
  conversationId?: string;
  canonicalConversationId?: string;
}

export interface CopilotContext {
  currentSession: AgentSession | null;
  recentMessages: AgentMessage[];
  emailThread?: any[];
  internalNotes?: any[];
  customerProfile: {
    name?: string;
    email?: string;
    company?: string;
    tags?: string[];
  };
  crmData?: {
    hubspotContact?: any;
    deals?: any[];
    lastActivity?: string;
    hasContact?: boolean;
    contactCompany?: string;
    contactLifecycle?: string;
  };
  teamMembers: Array<{
    userId: string;
    name: string;
    online: boolean;
  }>;
  userId: string;
  teamId: string;
}

export interface CopilotResponse {
  response: string;
  suggestedActions: CopilotAction[];
  confidence: number;
  reasoning: string;
  sources?: CopilotSource[];
  kb_status?: string;
  kb_cache?: string;
}

export interface CopilotSource {
  title: string;
  url?: string;
  docType?: string;
  productArea?: string;
}

export interface CopilotAction {
  type: 'assign' | 'note' | 'tag' | 'close' | 'snooze' | 'priority' | 'crm_update';
  label: string;
  value: any;
  description: string;
  requiresConfirmation: boolean;
}

export interface CopilotCommand {
  command: string;
  parsedAction: CopilotAction | null;
  confidence: number;
}

// Main Copilot service class
export class CopilotService {
  private functions = getFunctions();
  private db = getDatabase();

  /**
   * Generate a contextual response for the current conversation
   */
  async generateResponse(
    userQuery: string,
    context: CopilotContext
  ): Promise<CopilotResponse> {
    try {
      if (!userQuery || userQuery.trim().length === 0) {
        throw new Error('Query cannot be empty');
      }
      
      if (!context.userId || !context.teamId) {
        throw new Error('Context must include userId and teamId');
      }

      const copilotFunction = httpsCallable<
        { userQuery: string; context: CopilotContext },
        CopilotResponse
      >(this.functions, 'generateCopilotResponse');

      const payload = {
        userQuery: userQuery.trim(),
        context: this.sanitizeContext(context)
      };

      logger.debug('Calling Copilot generateResponse', {
        queryLength: userQuery.length,
        hasSession: !!context.currentSession,
        messageCount: context.recentMessages.length
      });

      const result = await copilotFunction(payload);
      const response = result.data;
      
      if (!response.response || !Array.isArray(response.suggestedActions)) {
        throw new Error('Invalid response structure from backend');
      }

      return response;
    } catch (error: any) {
      logger.error('Error generating Copilot response:', error);
      
      if (error.code === 'functions/unavailable') {
        throw new Error('Copilot service is temporarily unavailable. Please try again.');
      } else if (error.code === 'functions/deadline-exceeded') {
        throw new Error('Request timed out. Please try again.');
      } else if (error.code === 'functions/unauthenticated') {
        throw new Error('You must be logged in to use Copilot.');
      }
      
      throw new Error('Failed to generate Copilot response');
    }
  }

  /**
   * Parse natural language commands and return executable actions
   */
  async parseCommand(
    command: string,
    context: CopilotContext
  ): Promise<CopilotCommand> {
    try {
      if (!command || command.trim().length === 0) {
        return {
          command,
          parsedAction: null,
          confidence: 0
        };
      }

      const parseFunction = httpsCallable<
        { command: string; context: Partial<CopilotContext> },
        CopilotCommand
      >(this.functions, 'parseCopilotCommand');

      const payload = {
        command: command.trim(),
        context: {
          teamMembers: context.teamMembers,
          userId: context.userId,
          teamId: context.teamId,
          currentSession: context.currentSession
        }
      };

      logger.debug('Calling Copilot parseCommand', {
        commandLength: command.length,
        hasSession: !!context.currentSession
      });

      const result = await parseFunction(payload);
      return result.data;
    } catch (error: any) {
      logger.error('Error parsing Copilot command:', error);
      return {
        command,
        parsedAction: null,
        confidence: 0
      };
    }
  }

  /**
   * Execute a parsed action
   */
  async executeAction(
    action: CopilotAction,
    context: CopilotContext
  ): Promise<{ success: boolean; message: string }> {
    try {
      logger.info(`Executing action: ${action.type}`, { action });

      switch (action.type) {
        case 'assign':
          return await this.executeAssignAction(action, context);
        case 'note':
          return await this.executeNoteAction(action, context);
        case 'tag':
          return await this.executeTagAction(action, context);
        case 'close':
          return await this.executeCloseAction(action, context);
        case 'snooze':
          return await this.executeSnoozeAction(action, context);
        case 'priority':
          return await this.executePriorityAction(action, context);
        case 'crm_update':
          return await this.executeCrmUpdateAction(action, context);
        default:
          logger.warn('Unknown action type attempted:', action.type);
          return {
            success: false,
            message: `Action type '${action.type}' not yet implemented`
          };
      }
    } catch (error: any) {
      logger.error('Error executing Copilot action:', error);
      return {
        success: false,
        message: `Failed to execute action: ${error.message}`
      };
    }
  }

  /**
   * Sanitize context data for API calls
   */
  private sanitizeContext(context: CopilotContext): CopilotContext {
    const sanitized = { ...context };

    if (sanitized.recentMessages && sanitized.recentMessages.length > 0) {
      sanitized.recentMessages = sanitized.recentMessages
        .slice(-10)
        .map(msg => ({
          id: msg.id,
          sender: msg.sender,
          text: msg.text,
          timestamp: msg.timestamp,
          isInternal: msg.isInternal
        }));
    }

    if (sanitized.crmData) {
      const { hubspotContact, ...safeCrmData } = sanitized.crmData;
      
      if (hubspotContact) {
        sanitized.crmData = {
          ...safeCrmData,
          hasContact: true,
          contactCompany: hubspotContact.properties?.company,
          contactLifecycle: hubspotContact.properties?.lifecyclestage,
          lastActivity: hubspotContact.properties?.notes_last_updated
        };
      }
    }

    if (!sanitized.userId) {
      sanitized.userId = getCurrentUserId() || '';
    }

    return sanitized;
  }

  // ===================================================================
  // ACTION IMPLEMENTATIONS
  // ===================================================================

  /**
   * ASSIGN: Assign conversation to a team member
   */
  private async executeAssignAction(
    action: CopilotAction,
    context: CopilotContext
  ): Promise<{ success: boolean; message: string }> {
    if (!context.currentSession) {
      return { success: false, message: 'No active session to assign' };
    }

    if (!action.value?.userId || !action.value?.name) {
      return { success: false, message: 'Missing assignee information' };
    }

    try {
      await assignChatSession(
        context.currentSession.widgetId,
        context.currentSession.id,
        action.value.userId,
        'manual_assign',
        'manual_assign',
        undefined,
        {
          conversationId:
            context.currentSession.conversationId ||
            context.currentSession.canonicalConversationId ||
            context.currentSession.id
        }
      );

      return {
        success: true,
        message: `Assigned to ${action.value.name}`
      };
    } catch (error: any) {
      logger.error('Failed to assign conversation:', error);
      return { 
        success: false, 
        message: `Failed to assign: ${error.message}` 
      };
    }
  }

  /**
   * NOTE: Add internal message to chat timeline (for colleague communication)
   */
  private async executeNoteAction(
    action: CopilotAction,
    context: CopilotContext
  ): Promise<{ success: boolean; message: string }> {
    if (!context.currentSession) {
      return { success: false, message: 'No active session for internal message' };
    }

    if (!action.value || typeof action.value !== 'string') {
      return { success: false, message: 'No message content provided' };
    }

    try {
      await sendAgentMessage(
        context.currentSession.widgetId,
        context.currentSession.id,
        action.value,
        true // isInternal
      );

      return {
        success: true,
        message: 'Internal message added'
      };
    } catch (error: any) {
      logger.error('Failed to add internal message:', error);
      return {
        success: false,
        message: `Failed to add internal message: ${error.message}`
      };
    }
  }

  /**
   * TAG: Add tags to conversation
   */
  private async executeTagAction(
    action: CopilotAction,
    context: CopilotContext
  ): Promise<{ success: boolean; message: string }> {
    if (!context.currentSession) {
      return { success: false, message: 'No active session to tag' };
    }

    if (!action.value) {
      return { success: false, message: 'No tag specified' };
    }

    try {
      // Parse tags from value (can be string or array)
      let tagsToAdd: string[] = [];
      if (typeof action.value === 'string') {
        tagsToAdd = action.value.split(',').map(t => t.trim()).filter(Boolean);
      } else if (Array.isArray(action.value)) {
        tagsToAdd = action.value;
      } else {
        return { success: false, message: 'Invalid tag format' };
      }

      // Get current tags
      const sessionRef = ref(
        this.db,
        `widgets/${context.currentSession.widgetId}/sessions/${context.currentSession.id}`
      );
      
      const snapshot = await get(sessionRef);
      const currentTags = snapshot.val()?.tags || [];

      // Merge tags (avoid duplicates)
      const updatedTags = [...new Set([...currentTags, ...tagsToAdd])];

      // Update session with new tags
      await update(sessionRef, {
        tags: updatedTags,
        updatedAt: Date.now()
      });

      return {
        success: true,
        message: `Added tag${tagsToAdd.length > 1 ? 's' : ''}: ${tagsToAdd.join(', ')}`
      };
    } catch (error: any) {
      logger.error('Failed to add tags:', error);
      return { 
        success: false, 
        message: `Failed to add tags: ${error.message}` 
      };
    }
  }

  /**
   * CLOSE: Close the conversation
   */
  private async executeCloseAction(
    action: CopilotAction,
    context: CopilotContext
  ): Promise<{ success: boolean; message: string }> {
    if (!context.currentSession) {
      return { success: false, message: 'No active session to close' };
    }

    try {
      // Optionally add a closing note if value is provided
      if (action.value && typeof action.value === 'string') {
        await sendAgentMessage(
          context.currentSession.widgetId,
          context.currentSession.id,
          `Session closed: ${action.value}`,
          true
        );
      }

      await endAgentSession(
        context.currentSession.widgetId,
        context.currentSession.id
      );

      return {
        success: true,
        message: 'Conversation closed'
      };
    } catch (error: any) {
      logger.error('Failed to close conversation:', error);
      return { 
        success: false, 
        message: `Failed to close: ${error.message}` 
      };
    }
  }

  /**
   * SNOOZE: Snooze conversation for specified duration
   */
  private async executeSnoozeAction(
    action: CopilotAction,
    context: CopilotContext
  ): Promise<{ success: boolean; message: string }> {
    if (!context.currentSession) {
      return { success: false, message: 'No active session to snooze' };
    }

    if (!action.value?.hours || typeof action.value.hours !== 'number') {
      return { success: false, message: 'Invalid snooze duration' };
    }

    try {
      const snoozeUntil = Date.now() + (action.value.hours * 60 * 60 * 1000);
      
      // Update session with snooze time
      const sessionRef = ref(
        this.db,
        `widgets/${context.currentSession.widgetId}/sessions/${context.currentSession.id}`
      );

      await update(sessionRef, {
        snoozeUntil,
        snoozedBy: context.userId || getCurrentUserId() || null,
        status: 'snoozed',
        updatedAt: Date.now()
      });

      // Add internal note about snooze
      await sendAgentMessage(
        context.currentSession.widgetId,
        context.currentSession.id,
        `Conversation snoozed for ${action.value.hours} hour${action.value.hours !== 1 ? 's' : ''}`,
        true
      );

      const hoursText = action.value.hours === 0.5 ? '30 minutes' : 
                        action.value.hours === 1 ? '1 hour' :
                        `${action.value.hours} hours`;

      return {
        success: true,
        message: `Snoozed for ${hoursText}`
      };
    } catch (error: any) {
      logger.error('Failed to snooze conversation:', error);
      return { 
        success: false, 
        message: `Failed to snooze: ${error.message}` 
      };
    }
  }

  /**
   * PRIORITY: Set conversation priority
   */
  private async executePriorityAction(
    action: CopilotAction,
    context: CopilotContext
  ): Promise<{ success: boolean; message: string }> {
    if (!context.currentSession) {
      return { success: false, message: 'No active session to prioritize' };
    }

    // Parse priority value
    let priority: 'low' | 'medium' | 'high' | 'urgent' = 'medium';
    
    if (typeof action.value === 'string') {
      const val = action.value.toLowerCase();
      if (['low', 'medium', 'high', 'urgent'].includes(val)) {
        priority = val as any;
      }
    } else if (action.value?.priority) {
      priority = action.value.priority;
    }

    try {
      // Update session with priority
      const sessionRef = ref(
        this.db,
        `widgets/${context.currentSession.widgetId}/sessions/${context.currentSession.id}`
      );

      await update(sessionRef, {
        priority,
        updatedAt: Date.now()
      });

      // Add internal note about priority change
      await sendAgentMessage(
        context.currentSession.widgetId,
        context.currentSession.id,
        `Priority set to: ${priority}`,
        true
      );

      const emoji = priority === 'urgent' ? '🔴' : 
                    priority === 'high' ? '🟠' : 
                    priority === 'medium' ? '🟡' : '🟢';

      return {
        success: true,
        message: `${emoji} Priority set to ${priority}`
      };
    } catch (error: any) {
      logger.error('Failed to set priority:', error);
      return { 
        success: false, 
        message: `Failed to set priority: ${error.message}` 
      };
    }
  }

  /**
   * CRM_UPDATE: Update CRM data for customer
   */
  private async executeCrmUpdateAction(
    action: CopilotAction,
    context: CopilotContext
  ): Promise<{ success: boolean; message: string }> {
    if (!context.customerProfile?.email) {
      return {
        success: false,
        message: 'No customer email to update CRM'
      };
    }

    if (!action.value) {
      return { success: false, message: 'No CRM update data provided' };
    }

    try {
      // Call backend function to update CRM
      const updateCrmFunction = httpsCallable<
        { email: string; updates: any; teamId: string },
        { success: boolean; message: string }
      >(this.functions, 'updateCrmContact');

      const result = await updateCrmFunction({
        email: context.customerProfile.email,
        updates: action.value,
        teamId: context.teamId
      });

      if (result.data.success && context.currentSession) {
        // Add internal note about CRM update
        const updateFields = Object.keys(action.value).join(', ');
        await sendAgentMessage(
          context.currentSession.widgetId,
          context.currentSession.id,
          `CRM updated: ${updateFields}`,
          true
        );
      }

      return result.data;
    } catch (error: any) {
      logger.error('Failed to update CRM:', error);

      // If CRM function doesn't exist, provide helpful message
      if (error.code === 'functions/not-found') {
        return {
          success: false,
          message: 'CRM integration not configured. Contact admin.'
        };
      }

      return {
        success: false,
        message: `Failed to update CRM: ${error.message}`
      };
    }
  }
}

// Export singleton instance
export const copilotService = new CopilotService();

// Helper functions for components
export const buildCopilotContext = async (
  session: AgentSession | null,
  teamMembers: Array<{userId: string, name: string, avatar: string, online: boolean}>
): Promise<CopilotContext> => {
  const userId = getCurrentUserId();
  if (!userId) {
    throw new Error('User not authenticated');
  }

  // Get recent messages
  let recentMessages: AgentMessage[] = [];
  if (session) {
    try {
      const messages = await getAgentSessionMessages(session.widgetId, session.id);
      
      recentMessages = messages.map((msg: any) => ({
        id: msg.id || `msg-${Date.now()}`,
        sender: msg.sender || msg.senderName || 'Unknown',
        text: msg.text || msg.message || '',
        timestamp: msg.timestamp || Date.now(),
        isInternal: msg.isInternal || false
      }));
    } catch (error) {
      logger.warn('Failed to load recent messages for Copilot context:', error);
    }
  }

  // Build customer profile
  const customerProfile = {
    name: session?.visitor?.name,
    email: session?.visitor?.email,
    tags: session?.tags || []
  };

  // Map team members to required format
  const mappedTeamMembers = teamMembers.map(member => ({
    userId: member.userId,
    name: member.name,
    online: member.online
  }));

  return {
    currentSession: session,
    recentMessages,
    customerProfile,
    teamMembers: mappedTeamMembers,
    userId,
    teamId: session?.teamId || ''
  };
};
