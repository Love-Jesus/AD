import React, { useState, useEffect, useRef } from "react";
import { EmailIframe } from "@/components/email/EmailIframe";
import "./AgentChatPanel.css"; // Import the custom CSS
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { logger } from "@/utils/logger";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TipTapEditor } from "@/components/email/TipTapEditor";
import { uploadFile, isAllowedFileType } from "@/services/fileUpload";
import { getCannedResponses, incrementUsageCount, initializeDefaultCannedResponses, CannedResponse as CannedResponseType } from "@/services/cannedResponses";
import DOMPurify from "dompurify";
import type { LucideIcon } from "lucide-react";
import {
  MessageSquare,
  User,
  Clock,
  MoreHorizontal,
  FileText,
  Send,
  Trash,
  ChevronDown,
  ChevronUp,
  Paperclip,
  Star,
  PanelLeft,
  Moon,
  Diamond,
  Heart,
  Flame,
  Droplet,
  Shield,
  Triangle,
  Hexagon,
  Square,
  RotateCcw,
} from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { AgentSession, AgentMessage, assignChatSession, acceptAgentSession } from "@/services/agentHandover";
import { auth, db } from "@/lib/firebase";
import { doc, getDoc } from "firebase/firestore";
import { getCurrentUserId } from "@/services/permissions";
import { UnifiedConversation } from "@/hooks/useUnifiedConversations";
import { EmailType } from "@/services/microsoftMail";
import { useEmailSettings } from "@/hooks/useEmailSettings";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { exportConversation } from "@/services/privacy";
import { formatDistanceToNow } from 'date-fns';
import { Copy } from "lucide-react";

// Performance optimization: cache formatted message content
const agentMessageCache = new Map(); // messageId -> { formattedContent, timestamp }
const AGENT_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

const CHAT_HEADER_AVATAR_PALETTE = [
  { bg: "#2F8B72", fg: "#F2FFFA", ring: "rgba(180, 255, 229, 0.28)" },
  { bg: "#2B3A87", fg: "#F2F5FF", ring: "rgba(176, 199, 255, 0.28)" },
  { bg: "#5A3BFF", fg: "#F3EEFF", ring: "rgba(214, 204, 255, 0.3)" },
  { bg: "#1F3C6B", fg: "#EEF5FF", ring: "rgba(171, 203, 255, 0.26)" },
  { bg: "#6C2F97", fg: "#F7EEFF", ring: "rgba(228, 202, 255, 0.28)" },
  { bg: "#1E5B5F", fg: "#E9FFFE", ring: "rgba(160, 255, 250, 0.22)" },
  { bg: "#7A3E2F", fg: "#FFF2EC", ring: "rgba(255, 208, 186, 0.28)" },
  { bg: "#38435C", fg: "#F2F5FF", ring: "rgba(196, 208, 255, 0.22)" },
];

const CHAT_HEADER_AVATAR_SYMBOLS: LucideIcon[] = [
  Star,
  Diamond,
  Heart,
  Flame,
  Droplet,
  Shield,
  Triangle,
  Hexagon,
  Square,
];

const hashSeed = (value: string) => {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
};

const getChatHeaderAvatarVariant = (seed: string) => {
  const hash = hashSeed(seed);
  const palette = CHAT_HEADER_AVATAR_PALETTE[hash % CHAT_HEADER_AVATAR_PALETTE.length];
  const Symbol = CHAT_HEADER_AVATAR_SYMBOLS[(hash >> 6) % CHAT_HEADER_AVATAR_SYMBOLS.length];
  return { palette, Symbol };
};

const normalizeMessageSources = (sources?: Array<{ title?: string; url?: string }>) => {
  if (!Array.isArray(sources)) return [];
  const seen = new Set<string>();
  const out: Array<{ title: string; url?: string }> = [];
  for (const source of sources) {
    if (!source) continue;
    const title = source.title || "Source";
    const url = source.url;
    const key = url || title;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ title, url });
    if (out.length >= 3) break;
  }
  return out;
};

const ChatHeaderAvatar = ({ seed, label }: { seed: string; label: string }) => {
  const { palette, Symbol } = getChatHeaderAvatarVariant(seed);
  return (
    <div
      className="chat-header-avatar"
      style={{ backgroundColor: palette.bg, color: palette.fg }}
      aria-hidden="true"
      title={label}
    >
      <Symbol className="chat-header-avatar-icon" />
    </div>
  );
};

type LifecycleStatus = 'open' | 'waiting_customer' | 'waiting_internal' | 'closed';

const LIFECYCLE_STATUS_LABELS: Record<LifecycleStatus, string> = {
  open: 'Open',
  waiting_customer: 'Waiting on customer',
  waiting_internal: 'Waiting internal',
  closed: 'Closed'
};

const formatDateTimeLocal = (date: Date) => {
  const pad = (value: number) => String(value).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate())
  ].join('-') + `T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const parseDateTimeLocal = (value: string): number | null => {
  if (!value) return null;
  const parsed = new Date(value);
  const time = parsed.getTime();
  return Number.isFinite(time) ? time : null;
};

const getDefaultReminder = () => {
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  return tomorrow;
};

/**
 * Get cached formatted content or format and cache it (agent version)
 * @param {string} messageId - Message ID for caching
 * @param {string} content - Raw message content
 * @returns {string} Formatted content
 */
function getAgentCachedFormattedContent(messageId: string, content: string): string {
  const cacheKey = messageId;
  const now = Date.now();

  // Check cache first
  const cached = agentMessageCache.get(cacheKey);
  if (cached && (now - cached.timestamp) < AGENT_CACHE_TTL) {
    return cached.formattedContent;
  }

  // For agent messages, we use DOMPurify for sanitization
  const formattedContent = DOMPurify.sanitize(content, {
    ALLOWED_TAGS: ['b', 'i', 'em', 'strong', 'a', 'p', 'ul', 'ol', 'li', 'br', 'img'],
    ALLOWED_ATTR: ['href', 'target', 'rel', 'src', 'alt', 'width', 'height']
  });

  // Cache result
  agentMessageCache.set(cacheKey, {
    formattedContent,
    timestamp: now
  });

  // Clean up old cache entries periodically (keep cache size manageable)
  if (agentMessageCache.size > 100) {
    const cutoff = now - AGENT_CACHE_TTL;
    for (const [key, value] of agentMessageCache.entries()) {
      if (value.timestamp < cutoff) {
        agentMessageCache.delete(key);
      }
    }
  }

  return formattedContent;
}

interface AgentChatPanelProps {
  selectedSession: AgentSession | null;
  selectedUnifiedConversation?: UnifiedConversation | null;
  messages: AgentMessage[];
  visitorTyping: boolean;
  isCustomerPanelCollapsed: boolean;
  setIsCustomerPanelCollapsed: (collapsed: boolean) => void;
  teammates: Array<{userId: string, name: string, avatar: string, online: boolean}>;
  onSendMessage: (message: string, isInternal: boolean) => Promise<void>;
  onSnoozeSession: (session: AgentSession) => Promise<void>;
  onResolveSession: (session: AgentSession) => Promise<void>;
  onReopenSession: (session: AgentSession) => Promise<void>;
  onAcceptSession?: (session: AgentSession) => Promise<void>;
  onUpdateLifecycleStatus?: (session: AgentSession, status: LifecycleStatus, reminderAt: number | null) => Promise<void>;
  workspaceTimezone?: string;
  formatTime: (timestamp: number) => string;
  formatDate: (timestamp: number) => string;
  // Email specific props
  onReplyEmail?: (
    emailId: string,
    replyType: 'reply' | 'replyAll' | 'forward',
    content: string,
    fromAlias?: string
  ) => Promise<void>;
  onStarEmail?: (emailId: string, starred: boolean) => Promise<void>;
  onDeleteEmail?: (emailId: string) => Promise<void>;
  onMarkEmailAsRead?: (emailId: string) => Promise<void>;
}

export const AgentChatPanel: React.FC<AgentChatPanelProps> = React.memo(({
  selectedSession,
  selectedUnifiedConversation,
  messages,
  visitorTyping,
  isCustomerPanelCollapsed,
  setIsCustomerPanelCollapsed,
  teammates,
  onSendMessage,
  onSnoozeSession,
  onResolveSession,
  onReopenSession,
  onAcceptSession,
  onUpdateLifecycleStatus,
  workspaceTimezone,
  formatTime,
  formatDate,
  onReplyEmail,
  onStarEmail,
  onDeleteEmail,
  onMarkEmailAsRead,
}) => {
  // Determine if we're showing an email or chat
  const isEmail = selectedUnifiedConversation?.type === 'email';
  const emailData = isEmail && selectedUnifiedConversation ? selectedUnifiedConversation.originalData as EmailType : null;
  const { settings: emailSettings } = useEmailSettings();
  
  // When a unified conversation is selected, mark it as read if needed
  useEffect(() => {
    if (selectedUnifiedConversation && selectedUnifiedConversation.type === 'email' && onMarkEmailAsRead) {
      const emailData = selectedUnifiedConversation.originalData as EmailType;
      if (emailData && emailData.unread) {
        onMarkEmailAsRead(emailData.id);
      }
    }
  }, [selectedUnifiedConversation, onMarkEmailAsRead]);

  // Debug log to help identify which chat is selected
  useEffect(() => {
    if (selectedUnifiedConversation) {
      logger.debug('Selected unified conversation:', selectedUnifiedConversation.id, selectedUnifiedConversation.type);
    }
    if (selectedSession) {
      logger.debug('AgentChatPanel - Selected session:', selectedSession.id, 'Status:', selectedSession.status, 'Is resolved?', isResolvedStatus(selectedSession.status));
    }
  }, [selectedUnifiedConversation, selectedSession]);

  // Make sure we're showing the correct content based on the selected conversation type
  useEffect(() => {
    if (selectedUnifiedConversation && selectedUnifiedConversation.type === 'email') {
      // For email conversations, make sure we're showing the email content
      logger.debug('Showing email content for:', selectedUnifiedConversation.id);
    } else if (selectedSession) {
      // For chat conversations, make sure we're showing the chat content
      logger.debug('Showing chat content for:', selectedSession.id);
    }
  }, [selectedUnifiedConversation, selectedSession]);

  useEffect(() => {
    setResolveNote("");
    setIsResolveMenuOpen(false);
  }, [selectedSession?.id]);

  useEffect(() => {
    setLifecycleDraft(null);
    setShowReminderPicker(false);
    setReminderDraft("");
    setIsUpdatingLifecycle(false);
  }, [selectedSession?.id]);
  
  // Email-specific state
  const [replyType, setReplyType] = useState<'reply' | 'replyAll' | 'forward' | null>(null);
  const [expandedEmails, setExpandedEmails] = useState<Record<string, boolean>>({});
  const [showQuotedText, setShowQuotedText] = useState(false);
  const [showCc, setShowCc] = useState(false);
  const [selectedAlias, setSelectedAlias] = useState("");
  const [exporting, setExporting] = useState(false);

  const aliasOptions = (emailSettings.allowedAliases || []).filter(Boolean);
  const displayFromName = emailSettings.fromName || "Support";

  useEffect(() => {
    const aliases = (emailSettings.allowedAliases || []).filter(Boolean);
    const defaultAlias = emailSettings.defaultAlias || aliases[0] || "";
    if ((!selectedAlias || (selectedAlias && !aliases.includes(selectedAlias))) && defaultAlias) {
      setSelectedAlias(defaultAlias);
    }
  }, [emailSettings.allowedAliases, emailSettings.defaultAlias, selectedAlias]);
  
  // Handle email reply
  const handleEmailReply = (type: 'reply' | 'replyAll' | 'forward') => {
    if (emailData && onReplyEmail) {
      setReplyType(type);
      if (type === 'replyAll') {
        setShowCc(true);
      }
    }
  };
  
  // Handle email star
  const handleEmailStar = () => {
    if (emailData && onStarEmail) {
      onStarEmail(emailData.id, !emailData.starred);
    }
  };
  
  // Handle email delete
  const handleEmailDelete = () => {
    if (emailData && onDeleteEmail) {
      if (window.confirm('Are you sure you want to delete this email?')) {
        onDeleteEmail(emailData.id);
      }
    }
  };

  const handleExportConversation = async () => {
    if (!selectedSession) return;
    setExporting(true);
    try {
      const result = await exportConversation({
        teamId: selectedSession.teamId,
        widgetId: selectedSession.widgetId,
        sessionId: selectedSession.id
      });
      const blob = new Blob([result.content], { type: "application/json" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = result.filename || `conversation-${selectedSession.id}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast({ title: "Export ready", description: "Conversation export downloaded." });
    } catch (error) {
      toast({ title: "Export failed", description: "Unable to export conversation." });
    } finally {
      setExporting(false);
    }
  };
  
  // Toggle email expansion
  const toggleEmailExpand = (id: string) => {
    setExpandedEmails(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };
  
  // Mark email as read when opened
  useEffect(() => {
    if (isEmail && emailData?.unread && onMarkEmailAsRead) {
      onMarkEmailAsRead(emailData.id);
    }
  }, [isEmail, emailData, onMarkEmailAsRead]);

  useEffect(() => {
    if (isEmail && emailData && !replyType) {
      setReplyType('reply');
    }
  }, [isEmail, emailData, replyType]);

  useEffect(() => {
    if (emailData) {
      setShowQuotedText(false);
      setShowCc(!!emailData.cc && emailData.cc.length > 0);
      setNewMessage("");
    }
  }, [emailData?.id]);

  // State
  const [newMessage, setNewMessage] = useState("");
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [loadingMessages] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isMessageEmpty, setIsMessageEmpty] = useState(true);
  const [cannedResponses, setCannedResponses] = useState<CannedResponseType[]>([]);
  // Optimistic update states for seamless UX
  const [isResolving, setIsResolving] = useState(false);
  const [isReopening, setIsReopening] = useState(false);
  const [isResolveMenuOpen, setIsResolveMenuOpen] = useState(false);
  const [resolveNote, setResolveNote] = useState("");
  const [lifecycleDraft, setLifecycleDraft] = useState<LifecycleStatus | null>(null);
  const [reminderDraft, setReminderDraft] = useState<string>("");
  const [showReminderPicker, setShowReminderPicker] = useState(false);
  const [isUpdatingLifecycle, setIsUpdatingLifecycle] = useState(false);
  const [automationRuleName, setAutomationRuleName] = useState<string | null>(null);
  const automationRuleNameCacheRef = useRef(new Map<string, string>());

  // Refs
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ruleId = selectedSession?.automation?.ruleId;
    const teamId = selectedSession?.teamId;
    if (!ruleId || !teamId) {
      setAutomationRuleName(null);
      return;
    }

    const cacheKey = `${teamId}:${ruleId}`;
    const cachedName = automationRuleNameCacheRef.current.get(cacheKey);
    if (cachedName) {
      setAutomationRuleName(cachedName);
      return;
    }

    let isActive = true;
    const fetchRuleName = async () => {
      try {
        const ruleRef = doc(db, "teams", teamId, "rules", ruleId);
        const ruleSnap = await getDoc(ruleRef);
        const name = ruleSnap.exists()
          ? String(ruleSnap.data()?.name || "Automation rule")
          : "Automation rule";
        if (isActive) {
          automationRuleNameCacheRef.current.set(cacheKey, name);
          setAutomationRuleName(name);
        }
      } catch (error) {
        logger.warn("Failed to load automation rule name", { ruleId, error });
        if (isActive) {
          setAutomationRuleName("Automation rule");
        }
      }
    };

    fetchRuleName();
    return () => {
      isActive = false;
    };
  }, [selectedSession?.automation?.ruleId, selectedSession?.teamId]);

  // Load canned responses on component mount
  useEffect(() => {
    const loadCannedResponses = async () => {
      try {
        // First, ensure default responses exist
        await initializeDefaultCannedResponses();

        // Then load all responses
        const responses = await getCannedResponses();
        logger.debug('Loaded canned responses:', responses.length);
        setCannedResponses(responses);
      } catch (error) {
        logger.error('Failed to load canned responses:', error);
      }
    };

    loadCannedResponses();
  }, []);

  // Scroll to bottom when messages change
  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages]);

  // Helper function to check if session needs acceptance (handles both old and new status formats)
  const needsAcceptance = (session: AgentSession): boolean => {
    // NEW: Handle assigned-pending sessions
    if (session.status === 'assigned_pending' && session.assignedUserId === currentUserId) {
      return true; // Assigned to current user - needs acceptance
    }

    // NEW: Handle AI-escalated queue sessions (any agent can join)
    if (session.status === 'in_queue' || session.status === 'agent_requested') {
      return true; // In queue - any agent can join
    }

    // Existing logic...
    // New status system: check for 'new' status without agent
    if (session.status === 'new' && !session.agentId) {
      return true;
    }
    // Legacy status system: check for active without agent
    if (session.status === 'active' && !session.agentId) {
      return true;
    }
    return false;
  };

  // Get current user ID for needsAcceptance function
  const currentUserId = getCurrentUserId();
  const effectiveLifecycleStatus: LifecycleStatus =
    (selectedSession?.lifecycleStatus as LifecycleStatus) || 'open';
  const timezoneLabel = workspaceTimezone || Intl.DateTimeFormat().resolvedOptions().timeZone;

  const commitLifecycleUpdate = async (
    nextStatus: LifecycleStatus,
    reminderAt: number | null
  ) => {
    if (!selectedSession || !onUpdateLifecycleStatus) return;
    setIsUpdatingLifecycle(true);
    try {
      await onUpdateLifecycleStatus(selectedSession, nextStatus, reminderAt);
    } catch (error) {
      toast({
        title: "Update failed",
        description: "Could not update lifecycle status. Try again.",
      });
    } finally {
      setIsUpdatingLifecycle(false);
    }
  };

  const openReminderPicker = (nextStatus: LifecycleStatus) => {
    if (!selectedSession) return;
    const existingReminder = selectedSession.reminderAt
      ? new Date(selectedSession.reminderAt)
      : getDefaultReminder();
    setLifecycleDraft(nextStatus);
    setReminderDraft(formatDateTimeLocal(existingReminder));
    setShowReminderPicker(true);
  };

  const handleLifecycleSelect = async (nextStatus: LifecycleStatus) => {
    if (!selectedSession) return;
    if (
      nextStatus === effectiveLifecycleStatus &&
      nextStatus !== 'waiting_customer' &&
      nextStatus !== 'waiting_internal'
    ) {
      return;
    }
    if (nextStatus === 'waiting_customer' || nextStatus === 'waiting_internal') {
      openReminderPicker(nextStatus);
      return;
    }
    setShowReminderPicker(false);
    setLifecycleDraft(null);
    await commitLifecycleUpdate(nextStatus, null);
  };

  const handleReminderSave = async (useReminder: boolean) => {
    if (!selectedSession || !lifecycleDraft) return;
    const reminderAt = useReminder ? parseDateTimeLocal(reminderDraft) : null;
    setShowReminderPicker(false);
    setLifecycleDraft(null);
    await commitLifecycleUpdate(lifecycleDraft, reminderAt);
  };

  const isResolvedStatus = (status?: string | null): boolean => {
    if (!status) return false;
    return status === 'resolved' || status === 'closed' || status === 'ended';
  };

  // Check if message contains assignment keywords
  const checkForAssignment = (message: string) => {
    const assignmentKeywords = ['assign', 'take over', 'handle', 'transfer'];
    const messageLower = message.toLowerCase();
    
    return assignmentKeywords.some(keyword => messageLower.includes(keyword.toLowerCase()));
  };

  // Extract tagged teammates from message
  const extractTaggedTeammates = (message: string) => {
    const taggedTeammates: string[] = [];
    const regex = /@([a-zA-Z0-9 ]+)/g;
    let match;
    
    while ((match = regex.exec(message)) !== null) {
      const taggedName = match[1].trim();
      const teammate = teammates.find(t => t.name === taggedName);
      if (teammate) {
        taggedTeammates.push(teammate.userId);
      }
    }
    
    return taggedTeammates;
  };

  // Send notification to tagged teammate
  const sendNotification = async (taggedUserId: string, sessionId: string, message: string, isAssignment: boolean = false) => {
    try {
      const userId = getCurrentUserId();
      if (!userId) return;
      
      const user = auth.currentUser;
      if (!user) return;
      
      // This function would need to be implemented in the parent component or as a service
      // For now, we'll just log it
      logger.debug(`Notification sent to ${taggedUserId}`, {
        sessionId,
        message: isAssignment ?
          `Chat assigned to you by ${user.displayName || 'Agent'}` :
          `${user.displayName || 'Agent'} tagged you in a chat: "${message.substring(0, 50)}${message.length > 50 ? '...' : ''}"`,
        tagger: userId,
        taggerName: user.displayName || 'Agent',
        timestamp: Date.now(),
        isAssignment,
        read: false
      });
    } catch (error) {
      logger.error('Error sending notification:', error);
    }
  };

  // Handle file upload
  const handleFileUpload = async (file: File): Promise<{ url: string, name: string }> => {
    if (!isAllowedFileType(file)) {
      toast({
        title: "Error",
        description: `File type not allowed: ${file.name}`,
      });
      throw new Error(`File type not allowed: ${file.name}`);
    }
    
    try {
            setIsUploading(true);
      const result = await uploadFile(file, 'chat-attachments');
      return result;
    } catch (error) {
      logger.error("Error uploading file:", error);
      toast({
        title: "Error",
        description: "Failed to upload file. Please try again.",
      });
      throw error;
    } finally {
      setIsUploading(false);
    }
  };

  const handleSendMessage = async (contentOverride?: string) => {
    logger.debug('handleSendMessage called - selectedSession:', selectedSession?.id, 'newMessage length:', newMessage.length, 'has contentOverride:', !!contentOverride);

    // Check if we have a selected session
    if (!selectedSession) {
      logger.debug('Returning early - no selectedSession');
      return;
    }

    // Use contentOverride if provided, otherwise use newMessage
    const messageToSend = contentOverride || newMessage;

    // For HTML content, check if it contains actual text content
    const isActuallyEmpty = contentOverride ?
      !contentOverride.replace(/<[^>]*>/g, '').trim() :
      !messageToSend || messageToSend.trim() === '';

    logger.debug('Content analysis - isActuallyEmpty:', isActuallyEmpty);

    if (isActuallyEmpty) {
      logger.debug('Returning early - message is actually empty');
      return;
    }
    try {
      if (selectedSession && needsAcceptance(selectedSession)) {
        try {
          logger.info('Auto-joining session before sending message', {
            widgetId: selectedSession.widgetId,
            sessionId: selectedSession.id,
            status: selectedSession.status
          });
          if (onAcceptSession) {
            await onAcceptSession(selectedSession);
          }
          await acceptAgentSession(selectedSession.widgetId, selectedSession.id);
        } catch (error) {
          logger.error('Failed to auto-join session before sending message:', error);
          toast({
            title: "Error",
            description: "Failed to join chat session. Please try again.",
          });
          return;
        }
      }

      const taggedTeammateIds = extractTaggedTeammates(newMessage);
      
      let isAssignment = false;
      if (taggedTeammateIds.length === 1 && isInternalNote) {
        const taggedTeammate = teammates.find(t => t.userId === taggedTeammateIds[0]);
        if (taggedTeammate && checkForAssignment(newMessage)) {
          isAssignment = window.confirm(`Do you want to assign this chat to ${taggedTeammate.name}?`);
          
          if (isAssignment) {
            await assignChatSession(
              selectedSession.widgetId,
              selectedSession.id,
              taggedTeammate.userId,
              'manual_assign',
              'manual_assign'
            );
            
            await sendNotification(taggedTeammate.userId, selectedSession.id, newMessage, true);
            
            toast({
              title: "Chat Assigned",
              description: `Chat assigned to ${taggedTeammate.name}`,
            });
          }
        }
      }
      
      await onSendMessage(messageToSend, isInternalNote);
      
      for (const taggedUserId of taggedTeammateIds) {
        if (!isAssignment || taggedUserId !== taggedTeammateIds[0]) {
          await sendNotification(taggedUserId, selectedSession.id, messageToSend);
        }
      }
      
      // Clear the editor content completely
      setNewMessage("");
      
      if (isInternalNote) {
        setIsInternalNote(false);
      }
    } catch (err) {
      logger.error("Error sending message:", err);
      toast({
        title: "Error",
        description: "Failed to send message. Please try again.",
      });
    }
  };



  type AgentMessageWithMeta = AgentMessage & {
    isTriggerMessage?: boolean;
    triggerType?: string;
    isGreeting?: boolean;
    isProactive?: boolean;
  };

  const isSameSender = (
    message: AgentMessage,
    index: number,
    messageList: AgentMessage[] = messages
  ) => {
    if (index === 0) return false;
    const prevMessage = messageList[index - 1];
    return (
      message.sender === prevMessage.sender &&
      message.visitorUid === prevMessage.visitorUid &&
      message.timestamp - prevMessage.timestamp < 5 * 60 * 1000
    );
  };

  const renderTypePill = (type: 'email' | 'chat') => (
    <span className={`text-xs font-semibold uppercase px-2 py-1 rounded-full ${
      type === 'email' ? 'bg-blue-600/20 text-blue-300' : 'bg-emerald-600/20 text-emerald-300'
    }`}>
      {type === 'email' ? 'Email' : 'Chat'}
    </span>
  );

  // Render function for email or chat header
  const renderHeader = () => {
    if (isEmail && emailData) {
      const mailboxAddress = emailData.to?.[0]?.email || 'Shared inbox';
      const senderLine = emailData.from?.name
        ? `${emailData.from.name} <${emailData.from.email}>`
        : emailData.from?.email || '';
      return (
        <div className="chat-header border-b" style={{ borderColor: 'var(--panel-divider)' }}>
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-3 min-w-0">
              {renderTypePill('email')}
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-muted-foreground bg-muted/60 px-2 py-1 rounded-full">
                    Support · {mailboxAddress}
                  </span>
                </div>
                <h2 className="chat-title text-lg font-semibold truncate max-w-md mt-1">{emailData.subject || '(No subject)'}</h2>
                {senderLine && (
                  <div className="chat-subtitle text-xs text-muted-foreground truncate">
                    From: {senderLine}
                  </div>
                )}
              </div>
            </div>
            <div className="chat-header-actions flex items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                onClick={handleEmailStar}
                className={`chat-icon-btn text-muted-foreground hover:text-yellow-400 hover:bg-muted ${emailData.starred ? 'text-yellow-400' : ''}`}
              >
                <Star className={`h-4 w-4 ${emailData.starred ? 'fill-yellow-400' : ''}`} />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={handleEmailDelete}
                className="chat-icon-btn text-muted-foreground hover:text-red-400 hover:bg-muted"
              >
                <Trash className="h-4 w-4" />
              </Button>
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setIsCustomerPanelCollapsed(!isCustomerPanelCollapsed)}
                      className="chat-icon-btn text-muted-foreground hover:text-foreground"
                    >
                      <PanelLeft className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>{isCustomerPanelCollapsed ? 'Show customer panel' : 'Hide customer panel'}</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
          </div>
        </div>
      );
    } else if (selectedSession) {
      const isSessionOwner = selectedSession.agentId === currentUserId || selectedSession.assignedUserId === currentUserId;
      const shouldShowResolve = !needsAcceptance(selectedSession) && isSessionOwner;
      const isResolved = isResolvedStatus(selectedSession.status);
      const isClosedStatus = ['closed', 'ended', 'resolved'].includes(selectedSession.status);
      const hasRecentActivity = (() => {
        const lastActive = selectedSession.lastActivityAt || selectedSession.lastMessageTimestamp || selectedSession.createdAt;
        return Date.now() - lastActive < 5 * 60 * 1000;
      })();
      const chatOnline = !isClosedStatus && hasRecentActivity;
      let pageHost = "Website";
      const pageUrl = selectedSession?.visitor?.url;
      if (pageUrl) {
        try {
          pageHost = new URL(pageUrl).hostname;
        } catch {
          pageHost = "Website";
        }
      }

      const getDisplayName = () => {
        const rawName = selectedSession?.visitor?.name?.trim();
        if (rawName) return rawName;
        const email = selectedSession?.visitor?.email?.trim();
        if (email && email.includes('@')) {
          const local = email.split('@')[0];
          const parts = local.split(/[._-]+/).filter(Boolean);
          if (parts.length > 0) {
            return parts
              .slice(0, 2)
              .map(part => part.charAt(0).toUpperCase() + part.slice(1))
              .join(' ');
          }
        }
        return "Visitor";
      };

      const displayName = getDisplayName();

      return (
        <div
          className={`chat-header border-b ${showReminderPicker ? 'chat-header-stack' : ''}`}
          style={{ borderColor: 'var(--panel-divider)' }}
        >
          <div className="chat-header-main flex justify-between items-center">
            <div className="flex items-center gap-3 min-w-0">
            <div className="chat-header-avatar-wrap">
              <ChatHeaderAvatar
                seed={selectedSession.id}
                label={displayName}
              />
              {chatOnline && <span className="chat-header-online-dot" />}
            </div>
            <div className="min-w-0">
              <h2 className="chat-title text-lg font-semibold truncate">
                {displayName}
              </h2>
            </div>
          </div>
          <div className="chat-header-actions flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="chat-status-pill"
                  disabled={isUpdatingLifecycle}
                >
                  <span className={`chat-status-dot ${effectiveLifecycleStatus}`} />
                  {LIFECYCLE_STATUS_LABELS[effectiveLifecycleStatus]}
                  <ChevronDown className="h-3 w-3 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="bg-muted border-border">
                <DropdownMenuLabel className="text-foreground">Status</DropdownMenuLabel>
                <DropdownMenuSeparator className="bg-muted" />
                {(['open', 'waiting_customer', 'waiting_internal', 'closed'] as LifecycleStatus[]).map((statusOption) => (
                  <DropdownMenuItem
                    key={statusOption}
                    onClick={() => handleLifecycleSelect(statusOption)}
                    className="text-foreground hover:bg-muted"
                  >
                    {LIFECYCLE_STATUS_LABELS[statusOption]}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="chat-icon-circle">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="bg-muted border-border">
                <DropdownMenuLabel className="text-foreground">Session Actions</DropdownMenuLabel>
                {/* Debug: Show current status */}
                <DropdownMenuItem disabled className="text-muted-foreground text-xs">
                  Session: {selectedSession.status} · Lifecycle: {selectedSession.lifecycleStatus || 'open'}
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-muted" />
                <DropdownMenuItem
                  onClick={() => {
                    navigator.clipboard.writeText(selectedSession.id);
                    toast({
                      title: "Session ID Copied",
                      description: "Session ID has been copied to clipboard",
                    });
                  }}
                  className="text-foreground hover:bg-muted"
                >
                  <Clock className="h-4 w-4 mr-2" />
                  Copy Session ID
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    const conversationUrl = `/inbox/${selectedSession.teamId}/conversation/${selectedSession.id}`;
                    navigator.clipboard.writeText(window.location.origin + conversationUrl);
                    toast({
                      title: "Conversation URL Copied",
                      description: "Conversation URL has been copied to clipboard",
                    });
                  }}
                  className="text-foreground hover:bg-muted"
                >
                  <Copy className="h-4 w-4 mr-2" />
                  Copy URL
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={handleExportConversation}
                  disabled={exporting}
                  className="text-foreground hover:bg-muted"
                >
                  <FileText className="h-4 w-4 mr-2" />
                  {exporting ? 'Exporting…' : 'Export conversation'}
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-muted" />
                <DropdownMenuItem
                  onClick={() => setIsCustomerPanelCollapsed(!isCustomerPanelCollapsed)}
                  className="text-foreground hover:bg-muted"
                >
                  <PanelLeft className="h-4 w-4 mr-2" />
                  {isCustomerPanelCollapsed ? 'Show customer panel' : 'Hide customer panel'}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onSnoozeSession(selectedSession)}
                    className="chat-icon-circle"
                  >
                    <Moon className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Snooze</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
            {selectedSession && needsAcceptance(selectedSession) && (
              <Button
                variant="default"
                size="sm"
                className="chat-primary-btn"
                onClick={async () => {
                  if (selectedSession) {
                    try {
                      logger.info('Joining session via acceptAgentSession', {
                        widgetId: selectedSession.widgetId,
                        sessionId: selectedSession.id,
                        status: selectedSession.status
                      });
                      // Optimistically update the session state immediately
                      if (onAcceptSession) {
                        await onAcceptSession(selectedSession);
                      }
                      await acceptAgentSession(selectedSession.widgetId, selectedSession.id);
                      toast({
                        title: "Chat Joined",
                        description: "You've been assigned to this chat",
                      });
                    } catch (error) {
                      logger.error("Error joining session:", error);
                      toast({
                        title: "Error",
                        description: "Failed to join chat session",
                      });
                    }
                  }
                }}
              >
                <MessageSquare className="h-4 w-4" />
                Join
              </Button>
            )}
            {shouldShowResolve && (
              isResolved ? (
                <Button
                  variant="default"
                  size="sm"
                  className="chat-primary-btn"
                  onClick={async () => {
                    setIsReopening(true);
                    try {
                      await onReopenSession(selectedSession);
                    } catch (error) {
                      toast({
                        title: "Error",
                        description: "Failed to reopen conversation",
                      });
                    } finally {
                      setIsReopening(false);
                    }
                  }}
                  disabled={isReopening}
                >
                  <RotateCcw className="h-4 w-4" />
                  {isReopening ? 'Reopening...' : 'Reopen'}
                </Button>
              ) : (
                <DropdownMenu open={isResolveMenuOpen} onOpenChange={setIsResolveMenuOpen}>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="default"
                      size="sm"
                      className="chat-primary-btn"
                      disabled={isResolving}
                    >
                      {isResolving ? 'Closing...' : 'Close'}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="bg-muted border-border p-3 w-72">
                    <div className="flex flex-col gap-2">
                      <div className="text-xs text-muted-foreground">Resolve & send CSAT</div>
                      <Textarea
                        value={resolveNote}
                        onChange={(event) => setResolveNote(event.target.value)}
                        placeholder="Optional internal note"
                        rows={3}
                        className="bg-muted border-border text-sm text-foreground"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-foreground hover:bg-muted"
                          onClick={() => {
                            setIsResolveMenuOpen(false);
                            setResolveNote("");
                          }}
                        >
                          Cancel
                        </Button>
                        <Button
                          variant="default"
                          size="sm"
                          className="bg-emerald-600 hover:bg-emerald-500 text-white"
                          disabled={isResolving}
                          onClick={async () => {
                            if (!selectedSession) return;
                            setIsResolving(true);
                            try {
                              const note = resolveNote.trim();
                              if (note) {
                                try {
                                  await onSendMessage(note, true);
                                } catch (error) {
                                  logger.error("Failed to send resolve note:", error);
                                }
                              }
                              await onResolveSession(selectedSession);
                            } finally {
                              setIsResolving(false);
                              setIsResolveMenuOpen(false);
                              setResolveNote("");
                            }
                          }}
                        >
                          Resolve & send CSAT
                        </Button>
                      </div>
                    </div>
                  </DropdownMenuContent>
                </DropdownMenu>
              )
            )}
          </div>
          </div>
          {showReminderPicker && (
            <div className="chat-header-reminder">
              <div className="text-xs text-muted-foreground">
                Reminder ({timezoneLabel})
              </div>
              <div className="chat-header-reminder-controls">
                <input
                  type="datetime-local"
                  value={reminderDraft}
                  onChange={(event) => setReminderDraft(event.target.value)}
                  className="chat-reminder-input"
                />
                <Button
                  variant="default"
                  size="sm"
                  className="chat-primary-btn"
                  onClick={() => handleReminderSave(true)}
                  disabled={isUpdatingLifecycle}
                >
                  Save
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="chat-reminder-clear"
                  onClick={() => handleReminderSave(false)}
                  disabled={isUpdatingLifecycle}
                >
                  No reminder
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="chat-reminder-cancel"
                  onClick={() => {
                    setShowReminderPicker(false);
                    setLifecycleDraft(null);
                  }}
                  disabled={isUpdatingLifecycle}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      );
    } else {
      return (
        <div className="px-6 py-4 border-b flex justify-between items-center" style={{ borderColor: 'var(--border)' }}>
          <div>
            <h2 className="text-lg font-semibold">No conversation selected</h2>
          </div>
        </div>
      );
    }
  };
  
  // Render function for email content
  const renderEmailContent = () => {
    if (!emailData) return null;
    
    const isExpanded = expandedEmails[emailData.id] !== false; // Default to expanded
    
    return (
      <div className="flex-1 overflow-y-scroll p-6">
        <div className="space-y-4">
          <div className="bg-muted/50 rounded-lg overflow-hidden">
            <div className="p-4 border-b border-border">
              <div className="flex justify-between mb-2">
                <div className="text-sm text-muted-foreground">
                  <span>{formatDistanceToNow(new Date(emailData.date), { addSuffix: true })}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => toggleEmailExpand(emailData.id)}
                    className="text-muted-foreground hover:text-foreground hover:bg-muted h-8 w-8"
                  >
                    {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </Button>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center text-white font-semibold">
                  {emailData.from.name ? emailData.from.name.charAt(0).toUpperCase() : emailData.from.email.charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="font-medium">{emailData.from.name || emailData.from.email}</div>
                  <div className="text-sm text-muted-foreground">{emailData.from.email}</div>
                </div>
              </div>
              <div className="mt-2 text-sm text-muted-foreground">
                To: {emailData.to.map(recipient => recipient.name || recipient.email).join(', ')}
                {emailData.cc && emailData.cc.length > 0 && (
                  <div>Cc: {emailData.cc.map(recipient => recipient.name || recipient.email).join(', ')}</div>
                )}
              </div>
            </div>
            
            {isExpanded && (
              <div className="p-4">
                {emailData.attachments && emailData.attachments.length > 0 && (
                  <div className="mb-4 p-3 bg-muted/50 rounded-md">
                    <div className="text-sm font-medium mb-2 flex items-center gap-1">
                      <Paperclip className="h-4 w-4" />
                      <span>Attachments ({emailData.attachments.length})</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {emailData.attachments.map(attachment => (
                        <div
                          key={attachment.id}
                          className="flex items-center gap-2 p-2 bg-muted rounded-md text-sm"
                        >
                          <Paperclip className="h-3 w-3 text-muted-foreground" />
                          <span className="truncate max-w-[150px]">{attachment.filename}</span>
                          <span className="text-xs text-muted-foreground">
                            {(attachment.size / 1024).toFixed(0)} KB
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <EmailIframe 
                  html={emailData.body}
                  className="w-full"
                  height={400}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const handleCopySource = async (url?: string) => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast({
        title: "Link copied",
        description: "Source URL copied to clipboard."
      });
    } catch (error) {
      console.error("Failed to copy source URL:", error);
      toast({
        title: "Copy failed",
        description: "Unable to copy the link. Please try again."
      });
    }
  };

  // Render function for chat messages
  const renderChatMessages = () => {
    if (loadingMessages) {
      return (
        <div className="flex justify-center items-center h-32">
          <div className="animate-spin h-6 w-6 border-2 border-border rounded-full border-t-transparent"></div>
        </div>
      );
    }

    const visibleMessages = messages.filter((message, index, allMessages) => {
      const meta = message as AgentMessageWithMeta;

      if (meta.isTriggerMessage || meta.triggerType) return false;
      if (meta.isGreeting || meta.isProactive) return false;

      if (meta.sender === 'bot') {
        const hasRealMessageBefore = allMessages.slice(0, index).some((prev) => {
          const prevMeta = prev as AgentMessageWithMeta;
          if (prevMeta.isTriggerMessage || prevMeta.triggerType || prevMeta.isGreeting || prevMeta.isProactive) {
            return false;
          }
          return prev.sender === 'visitor' || prev.sender === 'agent';
        });

        if (!hasRealMessageBefore) return false;
      }

      return true;
    });

    const automationMeta = selectedSession?.automation;
    const automationActive =
      automationMeta &&
      (typeof automationMeta.expiresAt !== "number" || automationMeta.expiresAt > Date.now());
    const automationFields = new Set(
      Array.isArray(automationMeta?.fields) ? automationMeta?.fields : []
    );
    const automationLabel = automationRuleName || "Automation rule";
    const automationLines: string[] = [];

    if (automationActive) {
      if (automationFields.has("assignedUserId") || automationFields.has("status")) {
        automationLines.push(`Assigned by rule: ${automationLabel}`);
      }
      if (automationFields.has("lifecycleStatus")) {
        automationLines.push(`Status set by rule: ${automationLabel}`);
      }
      if (automationFields.has("snoozeUntil")) {
        automationLines.push(`Snoozed by rule: ${automationLabel}`);
      }
      if (automationFields.has("tags")) {
        automationLines.push(`Tag added by rule: ${automationLabel}`);
      }
      if (automationFields.has("note")) {
        automationLines.push(`Note added by rule: ${automationLabel}`);
      }
      if (
        automationLines.length === 0 &&
        (automationMeta?.ruleId || automationMeta?.runId)
      ) {
        automationLines.push(`Updated by rule: ${automationLabel}`);
      }
    }

    const automationTimestamp =
      typeof automationMeta?.createdAt === "number" ? automationMeta.createdAt : null;
    const automationTimeLabel = automationTimestamp
      ? formatDistanceToNow(new Date(automationTimestamp), { addSuffix: true })
      : null;

    const renderAutomationLines = () => {
      if (automationLines.length === 0) return null;
      return (
        <div className="automation-events">
          {automationLines.map((line, index) => (
            <div key={`automation-${index}`} className="system-message automation-message">
              <span>{line}</span>
              {automationTimeLabel && (
                <span className="automation-time">· {automationTimeLabel}</span>
              )}
            </div>
          ))}
        </div>
      );
    };

    if (visibleMessages.length === 0) {
      return (
        <>
          {renderAutomationLines()}
          <div className="text-center text-muted-foreground">
            No messages yet
          </div>
        </>
      );
    }

    return (
      <>
        {renderAutomationLines()}
        {visibleMessages.map((message, index) => {
          const isUserMessage = message.isUser;
          const messageSources = normalizeMessageSources(message.sources);

          return (
            <div key={message.id}>
              {index === 0 || formatDate(message.timestamp) !== formatDate(visibleMessages[index - 1].timestamp) ? (
                <div className="flex justify-center my-4">
                  <div className="bg-muted/50 px-3 py-1 rounded-full text-xs text-muted-foreground">
                    {formatDate(message.timestamp)}
                  </div>
                </div>
              ) : null}
              <div
                className={`flex ${isUserMessage ? "justify-start" : "justify-end"} ${isSameSender(message, index, visibleMessages) ? "mt-1" : "mt-4"}`}
              >
                {isUserMessage && !isSameSender(message, index, visibleMessages) && (
                  <div className="w-8 h-8 rounded-full bg-muted/50 flex items-center justify-center mr-2 flex-shrink-0">
                    <User className="h-4 w-4 text-muted-foreground" />
                  </div>
                )}
                <div className="max-w-[78%]">
                  {!isSameSender(message, index, visibleMessages) && (
                    <div className="text-xs font-medium mb-1 flex items-center gap-2 text-muted-foreground">
                      {message.sender === "visitor"
                        ? selectedSession?.visitor.name || "Visitor"
                        : message.sender === "bot"
                        ? "System"
                        : selectedSession?.agentName || "Agent"}
                      <span>{formatTime(message.timestamp)}</span>
                    </div>
                  )}
                  <div
                    className={`agent-chat-bubble p-3 rounded-lg shadow-md transition-all duration-200 ${
                      isUserMessage
                        ? "bg-muted text-white"
                        : message.sender === "bot"
                        ? "bg-muted/50 text-foreground border border-border"
                        : message.isInternal
                        ? "bg-amber-800/30 text-white border border-amber-700"
                        : "bg-muted text-white"
                    }`}
                  >
                    {message.isInternal && (
                      <div className="text-xs text-amber-400 mb-1 flex items-center gap-1">
                        <FileText className="h-3 w-3" />
                        <span>Internal message</span>
                      </div>
                    )}
                    <div
                      className="whitespace-pre-wrap break-words prose prose-invert max-w-none"
                      dangerouslySetInnerHTML={{
                        __html: getAgentCachedFormattedContent(message.id, message.text)
                      }}
                    />
                    {message.fileUrl && (
                      <div className="mt-2">
                        <a
                          href={message.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm text-muted-foreground underline hover:text-foreground"
                        >
                          View Attachment
                        </a>
                      </div>
                    )}
                  </div>
                  {!isUserMessage && messageSources.length > 0 && (
                    <div className="agent-message-sources">
                      <div className="agent-message-sources-title">Based on:</div>
                      <div className="agent-message-sources-list">
                        {messageSources.map((source, idx) => (
                          <div key={`${message.id}-source-${idx}`} className="agent-message-source-row">
                            {source.url ? (
                              <a
                                href={source.url}
                                target="_blank"
                                rel="noreferrer"
                                className="agent-message-source-link"
                              >
                                {source.title}
                              </a>
                            ) : (
                              <span className="agent-message-source-link">{source.title}</span>
                            )}
                            {source.url && (
                              <button
                                type="button"
                                className="agent-message-source-copy"
                                onClick={() => handleCopySource(source.url)}
                                aria-label="Copy source link"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {isSameSender(message, index) && (
                    <div className="text-xs text-muted-foreground mt-1 text-right">
                      {formatTime(message.timestamp)}
                    </div>
                  )}
                </div>
                {!isUserMessage && message.sender !== "bot" && !isSameSender(message, index, visibleMessages) && (
                  <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center ml-2 flex-shrink-0">
                    <User className="h-4 w-4 text-white" />
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {visitorTyping && selectedSession && (
          <div className="flex justify-start mt-4">
            <div className="w-8 h-8 rounded-full bg-muted/50 flex items-center justify-center mr-2 flex-shrink-0">
              <User className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="max-w-[78%]">
              <div className="text-xs font-medium mb-1 flex items-center gap-2 text-muted-foreground">
                {selectedSession.visitor.name || "Visitor"}
              </div>
              <div className="bg-muted p-3 rounded-lg flex items-center gap-1">
                <div className="h-2 w-2 bg-muted-foreground rounded-full animate-bounce"></div>
                <div className="h-2 w-2 bg-muted-foreground rounded-full animate-bounce" style={{ animationDelay: "0.2s" }}></div>
                <div className="h-2 w-2 bg-muted-foreground rounded-full animate-bounce" style={{ animationDelay: "0.4s" }}></div>
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </>
    );
  };

  // Handle email reply submission
  const handleEmailReplySubmit = (content: string) => {
    if (emailData && onReplyEmail && replyType) {
      let finalContent = content;
      const signatureHtml = emailSettings.signatureHtml
        || (emailSettings.signatureText ? emailSettings.signatureText.replace(/\\n/g, "<br/>") : "")
        || `--<br/>${auth.currentUser?.displayName || auth.currentUser?.email || "Agent"}`;
      if (!finalContent.includes("<!--adealo-signature-->")) {
        finalContent += `<br/><br/><!--adealo-signature-->${signatureHtml}`;
      }
      if (emailData.body) {
        finalContent += `<br/><br/><blockquote>${DOMPurify.sanitize(emailData.body)}</blockquote>`;
      }
      const fromAlias = selectedAlias || emailSettings.defaultAlias || undefined;
      onReplyEmail(emailData.id, replyType, finalContent, fromAlias);
      setNewMessage("");
      setReplyType(null);
    }
  };

  return (
    <div className="agent-chat-panel flex flex-col h-full w-full min-w-0">
      {/* Header - Chat or Email */}
      {renderHeader()}
      
      {/* Content - Email or Chat Messages */}
      {isEmail ? (
        renderEmailContent()
      ) : (
        <div className="chat-messages flex-1 overflow-y-scroll w-full">
          {renderChatMessages()}
        </div>
      )}
      
      {/* Message input - Show for chat (customer or team), not for email */}
      {!isEmail && selectedSession && (
        <div className="p-6">
          <div
            className={`composer-card relative rounded-lg border overflow-hidden ${isInternalNote ? 'is-internal' : ''}`}
            style={{
              backgroundColor: isInternalNote ? 'rgba(246, 195, 86, 0.14)' : 'var(--card)',
              borderColor: isInternalNote ? 'rgba(246, 195, 86, 0.35)' : 'var(--border)'
            }}
          >
            <div className="composer-head">
              <div className="composer-reply">
                Reply <ChevronDown className="h-3.5 w-3.5" />
              </div>
            </div>
            <div className="flex flex-col">
              <TipTapEditor
                content={newMessage}
                onChange={setNewMessage}
                teammates={teammates}
                mode="chat"
                onSend={handleSendMessage}
                isInternal={isInternalNote}
                onFileUpload={handleFileUpload}
                onContentEmpty={setIsMessageEmpty}
                cannedResponses={cannedResponses}
                onCannedResponseSelect={async (response) => {
                  // Increment usage count
                  await incrementUsageCount(response.id);

                  // Insert the response content
                  setNewMessage(response.content);

                  toast({
                    title: "Response Applied",
                    description: `"${response.title}" has been inserted`,
                  });
                }}
                onMention={(userId, name) => {
                  // When a user is mentioned in the editor, we can trigger notifications
                  if (userId && name && selectedSession) {
                    sendNotification(userId, selectedSession.id, `@${name} was mentioned in a message`);
                  }
                }}
                className="w-full"
                style={{ minHeight: '96px', maxHeight: '160px' }}
              />
              <div
                className="composer-footer flex justify-between items-center px-3 py-2"
                style={{
                  backgroundColor: isInternalNote ? 'rgba(246, 195, 86, 0.14)' : 'transparent'
                }}
              >
                <div className="flex items-center">
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          className="flex-shrink-0 transition-colors duration-200 rounded-full p-2 iconButton"
                          style={{ backgroundColor: 'transparent', color: 'var(--muted-foreground)' }}
                          onClick={() => setIsInternalNote(!isInternalNote)}
                          disabled={isResolvedStatus(selectedSession?.status)}
                        >
                          {isInternalNote ? <MessageSquare className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>{isInternalNote ? 'Switch to visitor message' : 'Switch to internal note'}</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
                <div className="flex items-center">
                  <button
                    onClick={() => handleSendMessage()}
                    disabled={isMessageEmpty || isResolvedStatus(selectedSession?.status) || isUploading}
                    className={`send-button flex-shrink-0 iconButton ${!isMessageEmpty ? (isInternalNote ? 'internal-filled' : 'filled') : ''}`}
                    style={{ color: !isMessageEmpty ? 'var(--foreground)' : 'var(--muted-foreground)' }}
                  >
                    <Send className="h-4 w-4" />
                    <span className="send-label">Send</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {isEmail && emailData && (
        <div className="p-6 border-t" style={{ borderColor: 'var(--border)' }}>
          <div className="rounded-lg border border-border bg-muted/50 overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-border">
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={replyType === 'reply' ? 'default' : 'outline'}
                  onClick={() => handleEmailReply('reply')}
                >
                  Reply
                </Button>
                {((emailData.cc && emailData.cc.length > 0) || (emailData.to && emailData.to.length > 1)) && (
                  <Button
                    size="sm"
                    variant={replyType === 'replyAll' ? 'default' : 'outline'}
                    onClick={() => handleEmailReply('replyAll')}
                  >
                    Reply all
                  </Button>
                )}
                <Button
                  size="sm"
                  variant={replyType === 'forward' ? 'default' : 'outline'}
                  onClick={() => handleEmailReply('forward')}
                >
                  Forward
                </Button>
              </div>
              <div className="ml-auto text-xs text-muted-foreground">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span>From:</span>
                  {aliasOptions.length > 0 ? (
                    <Select value={selectedAlias || emailSettings.defaultAlias || aliasOptions[0]} onValueChange={setSelectedAlias}>
                      <SelectTrigger className="h-7 min-w-[180px] border-border bg-muted/40 text-xs text-foreground">
                        <SelectValue placeholder="Select alias" />
                      </SelectTrigger>
                      <SelectContent>
                        {aliasOptions.map((alias) => (
                          <SelectItem key={alias} value={alias}>
                            {displayFromName} &lt;{alias}&gt;
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <span>{displayFromName} &lt;{emailData.to?.[0]?.email || "Shared inbox"}&gt;</span>
                  )}
                </div>
              </div>
            </div>
            <div className="px-4 py-2 text-xs text-muted-foreground border-b border-border">
              {replyType === 'forward' ? (
                <span>To: (add recipients in reply)</span>
              ) : (
                <span>To: {emailData.from?.email || 'Recipient'}</span>
              )}
              {(showCc || (replyType === 'replyAll' && emailData.cc && emailData.cc.length > 0)) && (
                <span className="ml-3">Cc: {emailData.cc?.map(r => r.email).join(', ') || '—'}</span>
              )}
              {!showCc && (!emailData.cc || emailData.cc.length === 0) && replyType !== 'forward' && (
                <button
                  className="ml-3 text-blue-300 hover:text-blue-200"
                  onClick={() => setShowCc(true)}
                >
                  Add Cc
                </button>
              )}
            </div>
            <div className="p-3">
              <TipTapEditor
                content={newMessage}
                onChange={setNewMessage}
                teammates={teammates}
                mode="email"
                onSend={(content) => handleEmailReplySubmit(content || newMessage)}
                onEscape={() => {
                  setNewMessage("");
                  setShowQuotedText(false);
                }}
                className="w-full"
              />
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <button
                  className="hover:text-foreground"
                  onClick={() => setShowQuotedText(prev => !prev)}
                >
                  {showQuotedText ? 'Hide quoted text' : 'Show quoted text'}
                </button>
                <span className="text-muted-foreground">Signature applied</span>
                <span className="ml-auto">Cmd/Ctrl + Enter to send</span>
              </div>
              {showQuotedText && emailData.body && (
                <div className="mt-3 border border-border rounded-md p-3 text-xs text-muted-foreground bg-muted/60">
                  <div
                    className="prose prose-invert max-w-none"
                    dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(emailData.body) }}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {isResolvedStatus(selectedSession?.status) && (
        <div className="mt-2 text-center text-muted-foreground">
          This conversation has been resolved.
        </div>
      )}
    </div>
  );
});
