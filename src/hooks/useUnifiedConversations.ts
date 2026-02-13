import { useState, useEffect, useCallback } from 'react';
import { useEmailIntegration } from './useEmailIntegration';
import { useChat, ChatConversation } from './useChat';
import { EmailType } from '@/services/microsoftMail';

// Extended interface for chat data with status
interface ExtendedChatData extends ChatConversation {
  status?: 'new' | 'open' | 'pending' | 'snoozed' | 'closed' | 'resolved' | 'active' | 'agent_connected' | 'agent_requested' | 'ended';
}

export type ConversationType = 'email' | 'chat';

export interface UnifiedConversation {
  id: string;
  type: ConversationType;
  title: string;
  lastMessage: string;
  lastMessageDate: number;
  unread: boolean;
  participants: { name?: string; email?: string; id?: string }[];
  originalData: unknown; // Original email or chat data
  // Status-related properties for filtering
  status?: 'new' | 'open' | 'pending' | 'snoozed' | 'closed';
  hasAgentReplied?: boolean;
  isPending?: boolean;
  isSnoozed?: boolean;
  isClosed?: boolean;
  // Additional properties for status determination
  createdAt?: number;
  isNew?: boolean;
}

// Type guards
const isEmailType = (data: unknown): data is EmailType => {
  return data !== null && typeof data === 'object' && 'threadId' in data && 'from' in data;
};

const isChatConversation = (data: unknown): data is ChatConversation => {
  return data !== null && typeof data === 'object' && 'messages' in data && 'participants' in data;
};

export const useUnifiedConversations = () => {
  const emailIntegration = useEmailIntegration();
  const chatIntegration = useChat();
  
  const [unifiedConversations, setUnifiedConversations] = useState<UnifiedConversation[]>([]);
  const [selectedConversation, setSelectedConversation] = useState<UnifiedConversation | null>(null);
  const [activeType, setActiveType] = useState<ConversationType | 'all'>('all');
  const [isLoading, setIsLoading] = useState(false);
  
  // Convert emails to unified format
  const convertEmailsToUnified = useCallback((emails: EmailType[]): UnifiedConversation[] => {
    return emails.map(email => {
      // Default status for emails
      const status: 'new' | 'open' | 'pending' | 'snoozed' | 'closed' = 'new';
      
      // Check if email is new (unread or received within the last 5 minutes)
      const isRecent = Date.now() - email.date < 5 * 60 * 1000; // 5 minutes
      const isNew = email.unread || isRecent;

      return {
        id: email.id,
        type: 'email',
        title: email.subject || '(No subject)',
        lastMessage: email.snippet || '',
        lastMessageDate: email.date,
        unread: email.unread,
        participants: [
          email.from,
          ...email.to,
          ...(email.cc || []),
          ...(email.bcc || [])
        ],
        originalData: email,
        status,
        hasAgentReplied: false,
        isPending: false,
        isSnoozed: false,
        isClosed: false,
        createdAt: email.date,
        isNew: isNew
      };
    });
  }, []);
  
  // Convert chats to unified format
  const convertChatsToUnified = useCallback((): UnifiedConversation[] => {
    if (!chatIntegration.conversations) return [];
    
    return chatIntegration.conversations.map(chat => {
      // Default status for chats
      let status: 'new' | 'open' | 'pending' | 'snoozed' | 'closed' = 'new';
      let hasAgentReplied = false;
      let isPending = false;
      let isSnoozed = false;
      let isClosed = false;
      
      // Try to determine status from chat data if available
      const chatData = chat as ExtendedChatData;
      
      // Check if there are any agent messages in the chat
      // Agent messages have senderId that is not the visitor's ID
      const hasAgentMessages = chat.messages.some(msg => {
        // Find the visitor participant (usually the first one)
        const visitorParticipant = chat.participants.find(p => p.id !== 'agent' && p.id !== 'system');
        return visitorParticipant && msg.senderId !== visitorParticipant.id;
      });
      
      if (chatData.status) {
        if (chatData.status === 'agent_connected' || chatData.status === 'active' || chatData.status === 'open') {
          status = 'open';
          hasAgentReplied = true;
        } else if (chatData.status === 'agent_requested') {
          status = 'pending';
          isPending = true;
        } else if (chatData.status === 'snoozed') {
          status = 'snoozed';
          isSnoozed = true;
        } else if (chatData.status === 'ended' || chatData.status === 'closed' || chatData.status === 'resolved') {
          status = 'closed';
          isClosed = true;
        }
      } else if (hasAgentMessages) {
        // If there are agent messages but no explicit status, consider it open
        status = 'open';
        hasAgentReplied = true;
      }
      
      // Determine createdAt timestamp
      const createdAt = chat.createdAt || chat.updatedAt || Date.now();
      
      // Check if chat is new (no agent messages and created within the last 5 minutes)
      const isRecent = Date.now() - createdAt < 5 * 60 * 1000; // 5 minutes
      const isNew = !hasAgentMessages && isRecent;

      return {
        id: chat.id,
        type: 'chat',
        title: chat.title || 'Chat',
        lastMessage: chat.lastMessage?.content || (chat.messages.length > 0 ? chat.messages[chat.messages.length - 1].content : ''),
        lastMessageDate: chat.lastMessage?.timestamp || (chat.messages.length > 0 ? chat.messages[chat.messages.length - 1].timestamp : chat.updatedAt),
        unread: chat.unread,
        participants: chat.participants.map(p => ({ name: p.name, id: p.id, email: p.email })),
        originalData: chat,
        status,
        hasAgentReplied,
        isPending,
        isSnoozed,
        isClosed,
        createdAt: createdAt,
        isNew: isNew
      };
    });
  }, [chatIntegration.conversations]);
  
  // Update unified conversations when emails or chats change
  useEffect(() => {
    setIsLoading(true);
    
    const emailConversations = convertEmailsToUnified(emailIntegration.emails);
    const chatConversations = convertChatsToUnified();
    
    const allConversations = [
      ...emailConversations,
      ...chatConversations
    ].sort((a, b) => b.lastMessageDate - a.lastMessageDate);
    
    setUnifiedConversations(allConversations);
    setIsLoading(false);
  }, [emailIntegration.emails, chatIntegration.conversations, convertEmailsToUnified, convertChatsToUnified]);
  
  // Select a conversation
  const selectConversation = useCallback((conversation: UnifiedConversation | null) => {
    setSelectedConversation(conversation);
    
    if (conversation) {
      // Update isNew status when a conversation is selected
      if (conversation.isNew) {
        // Create a new array with the updated conversation
        setUnifiedConversations(prevConversations => 
          prevConversations.map(c => 
            c.id === conversation.id 
              ? { ...c, isNew: false } 
              : c
          )
        );
      }
      
      if (conversation.type === 'email' && isEmailType(conversation.originalData)) {
        // For email conversations, select the email and clear any chat selection
        emailIntegration.selectEmail(conversation.originalData);
        chatIntegration.selectConversation(null);
        console.log('Selected email conversation:', conversation.id);
      } else if (conversation.type === 'chat' && isChatConversation(conversation.originalData)) {
        // For chat conversations, select the chat and clear any email selection
        emailIntegration.selectEmail(null);
        chatIntegration.selectConversation(conversation.originalData);
        console.log('Selected chat conversation:', conversation.id);
      }
    } else {
      // Clear both selections if no conversation is selected
      emailIntegration.selectEmail(null);
      chatIntegration.selectConversation(null);
      console.log('Cleared conversation selection');
    }
  }, [emailIntegration, chatIntegration]);
  
  // Filter conversations by type
  const filteredConversations = activeType === 'all' 
    ? unifiedConversations 
    : unifiedConversations.filter(conv => conv.type === activeType);
  
  // Calculate unread counts
  const unreadEmailCount = unifiedConversations.filter(
    conv => conv.type === 'email' && conv.unread
  ).length;
  
  const unreadChatCount = unifiedConversations.filter(
    conv => conv.type === 'chat' && conv.unread
  ).length;
  
  // Refresh all conversations
  const refreshConversations = useCallback(() => {
    emailIntegration.refreshEmails();
    chatIntegration.refreshConversations();
  }, [emailIntegration, chatIntegration]);
  
  return {
    unifiedConversations: filteredConversations,
    selectedConversation,
    activeType,
    isLoading,
    unreadEmailCount,
    unreadChatCount,
    selectConversation,
    setActiveType,
    refreshConversations,
    // Pass through the original integration objects for direct access
    emailIntegration,
    chatIntegration
  };
};
