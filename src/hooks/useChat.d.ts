export interface ChatConversation {
  id: string;
  title?: string;
  participants: ChatParticipant[];
  messages: ChatMessage[];
  lastMessage?: ChatMessage;
  unread: boolean;
  createdAt: number;
  updatedAt: number;
}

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

export function useChat(): {
  conversations: ChatConversation[];
  selectedConversation: ChatConversation | null;
  isLoading: boolean;
  selectConversation: (conversation: ChatConversation) => void;
  startNewChat: () => void;
  sendMessage: (content: string, attachments?: File[]) => Promise<boolean>;
};
