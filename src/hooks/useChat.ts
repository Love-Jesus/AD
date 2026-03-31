import { useState, useCallback, useEffect, useRef } from 'react';
import {
  AgentSession,
  AgentMessage,
  getAgentSessions,
  getAgentSessionMessages,
  sendAgentMessage,
  listenToSessionMessages,
  listenToSessionStatus
} from '@/services/agentHandover';

// Define chat types that map to our agent handover system
export interface ChatParticipant {
  id: string;
  name: string;
  email?: string;
  avatar?: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  content: string;
  timestamp: number;
  attachments?: Array<{
    id: string;
    name: string;
    url: string;
    type: string;
    size: number;
  }>;
}

export interface ChatConversation {
  id: string;
  widgetId?: string;
  title?: string;
  participants: ChatParticipant[];
  messages: ChatMessage[];
  lastMessage?: ChatMessage;
  unread: boolean;
  createdAt: number;
  updatedAt: number;
}

// Real implementation using agentHandover.ts
export const useChat = () => {
  // State
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [selectedConversation, setSelectedConversation] = useState<ChatConversation | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState<Record<string, AgentMessage[]>>({});
  const messageListenersRef = useRef<Record<string, () => void>>({});
  const statusListenersRef = useRef<Record<string, () => void>>({});
  
  // Helper function to convert AgentSession to ChatConversation
  const convertSessionToConversation = useCallback((session: AgentSession, sessionMessages: AgentMessage[] = []): ChatConversation => {
    const visitor = session?.visitor || {};
    const visitorName = (typeof visitor.name === 'string' && visitor.name.trim()) ? visitor.name.trim() : 'Visitor';
    const visitorEmail = typeof visitor.email === 'string' ? visitor.email : undefined;
    const visitorId = (typeof session.visitorUid === 'string' && session.visitorUid.trim()) ? session.visitorUid : 'visitor';

    // Extract the last message if available
    const lastMsg = sessionMessages.length > 0 ? sessionMessages[sessionMessages.length - 1] : null;
    
    // Count unread messages
    const unreadCount = sessionMessages.filter(m => m.isUser && m.status !== 'read').length;
    
    // Convert messages to ChatMessage format
    const chatMessages: ChatMessage[] = sessionMessages.map(msg => ({
      id: msg.id,
      senderId: msg.isUser ? visitorId : (msg.sender === 'bot' ? 'system' : session.agentId || 'agent'),
      content: msg.text,
      timestamp: msg.timestamp,
      attachments: msg.fileUrl ? [{
        id: `${msg.id}-attachment`,
        name: 'Attachment',
        url: msg.fileUrl,
        type: 'file',
        size: 0
      }] : undefined
    }));
    
    // Create participants array
    const participants: ChatParticipant[] = [
      // Visitor
      {
        id: visitorId,
        name: visitorName,
        email: visitorEmail
      }
    ];
    
    // Add agent if assigned
    if (session.agentId) {
      participants.push({
        id: session.agentId,
        name: session.agentName || 'Agent',
        // Use a more specific type for agentAvatarUrl
        avatar: (session as { agentAvatarUrl?: string }).agentAvatarUrl
      });
    }
    
    return {
      id: session.id,
      widgetId: session.widgetId,
      title: visitorName || `Visitor (${visitorEmail || 'Anonymous'})`,
      participants,
      messages: chatMessages,
      lastMessage: lastMsg ? {
        id: lastMsg.id,
        senderId: lastMsg.isUser ? visitorId : (lastMsg.sender === 'bot' ? 'system' : session.agentId || 'agent'),
        content: lastMsg.text,
        timestamp: lastMsg.timestamp
      } : undefined,
      unread: unreadCount > 0,
      createdAt: session.createdAt,
      updatedAt: session.lastMessageTimestamp || session.createdAt
    };
  }, []);
  
  // Load conversations
  const loadConversations = useCallback(async () => {
    try {
      setIsLoading(true);
      const sessions = await getAgentSessions('all');
      const validSessions = sessions.filter(session => !!session.widgetId && !!session.id);
      
      // Clean up existing listeners
      Object.values(messageListenersRef.current).forEach(unsubscribe => unsubscribe());
      Object.values(statusListenersRef.current).forEach(unsubscribe => unsubscribe());
      
      const newMessageListeners: Record<string, () => void> = {};
      const newStatusListeners: Record<string, () => void> = {};
      const newMessages: Record<string, AgentMessage[]> = {};
      
      // Set up listeners for each session
      for (const session of validSessions) {
        // Get initial messages
        const sessionMessages = await getAgentSessionMessages(session.widgetId, session.id);
        newMessages[session.id] = sessionMessages;
        
        // Set up message listener
        newMessageListeners[session.id] = listenToSessionMessages(
          session.widgetId,
          session.id,
          (updatedMessages) => {
            setMessages(prev => ({
              ...prev,
              [session.id]: updatedMessages
            }));
            
            // Update conversations with new message data
            setConversations(prev => 
              prev.map(conv => 
                conv.id === session.id ? convertSessionToConversation(session, updatedMessages) : conv
              )
            );
          }
        );
        
        // Set up status listener
        newStatusListeners[session.id] = listenToSessionStatus(
          session.widgetId,
          session.id,
          (status) => {
            // Update session status in conversations
            setConversations(prev => 
              prev.map(conv => 
                conv.id === session.id ? {
                  ...conv,
                  // Add status info to the conversation object
                  status: status
                } : conv
              )
            );
          }
        );
      }
      
      // Update state
      messageListenersRef.current = newMessageListeners;
      statusListenersRef.current = newStatusListeners;
      setMessages(newMessages);
      
      // Convert sessions to conversations
      const chatConversations = validSessions.map(session => 
        convertSessionToConversation(session, newMessages[session.id] || [])
      );
      
      setConversations(chatConversations);
    } catch (error) {
      console.error('Error loading conversations:', error);
    } finally {
      setIsLoading(false);
    }
  }, [convertSessionToConversation]);
  
  // Load conversations on mount
  useEffect(() => {
    loadConversations();
    
    // Clean up listeners on unmount
    return () => {
      Object.values(messageListenersRef.current).forEach(unsubscribe => unsubscribe());
      Object.values(statusListenersRef.current).forEach(unsubscribe => unsubscribe());
    };
  }, [loadConversations]);
  
  // Select conversation
  const selectConversation = useCallback((conversation: ChatConversation | null) => {
    if (!conversation) {
      setSelectedConversation(null);
      return;
    }
    
    setSelectedConversation(conversation);
    
    // Find the original session data
    const sessionId = conversation.id;
    const widgetId = conversation.widgetId;

    if (!widgetId) {
      console.warn('Cannot select conversation without widgetId', { sessionId });
      return;
    }
    
    // Load messages for this conversation if not already loaded
    if (!messages[sessionId] || messages[sessionId].length === 0) {
      getAgentSessionMessages(widgetId, sessionId)
        .then(sessionMessages => {
          setMessages(prev => ({
            ...prev,
            [sessionId]: sessionMessages
          }));
        })
        .catch(error => {
          console.error('Error loading messages for conversation:', error);
        });
    }
    
    // Update local unread state only (agent dashboard does not have write access to message read status in RTDB rules)
    if (conversation.unread) {
      setConversations(prev => 
        prev.map(c => 
          c.id === conversation.id ? { ...c, unread: false } : c
        )
      );
    }
  }, [messages]);
  
  // Start new chat (not implemented in this version)
  const startNewChat = useCallback(() => {
    setSelectedConversation(null);
    console.warn('Starting new chats is not supported in this implementation');
  }, []);
  
  // Send message
  const sendMessage = useCallback(async (content: string, attachments?: File[]): Promise<boolean> => {
    try {
      setIsLoading(true);
      
      if (!selectedConversation) {
        console.error('No conversation selected');
        return false;
      }
      
      const sessionId = selectedConversation.id;
      const widgetId = selectedConversation.widgetId;
      if (!widgetId) {
        console.error('No widgetId available for selected conversation');
        return false;
      }
      
      // Send message
      await sendAgentMessage(widgetId, sessionId, content);
      
      // Handle attachments if needed (not implemented in this version)
      if (attachments?.length) {
        console.warn('Attachments are not supported in this implementation');
      }
      
      return true;
    } catch (error) {
      console.error('Error sending message:', error);
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [selectedConversation]);
  
  // Refresh conversations
  const refreshConversations = useCallback(() => {
    loadConversations();
  }, [loadConversations]);

  return {
    conversations,
    selectedConversation,
    isLoading,
    messages, // Include the raw message data
    selectConversation,
    startNewChat,
    sendMessage,
    refreshConversations
  };
};
