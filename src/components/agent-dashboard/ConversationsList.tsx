import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { AgentSession, AgentMessage } from "@/services/agentHandover";
import { UnifiedConversation } from "@/hooks/useUnifiedConversations";
import { Link, useNavigate } from "react-router-dom"; // Import Link and useNavigate
import { SearchBar, SearchBarRef } from "@/components/search/SearchBar"; // Import SearchBar
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { LucideIcon } from "lucide-react";
import {
  User,
  Check,
  Archive,
  ArrowUpDown,
  Clock,
  Calendar,
  CalendarDays,
  CalendarRange,
  X,
  Users as UsersIcon,
  CheckSquare,
  Star,
  Diamond,
  Heart,
  Flame,
  Droplet,
  Shield,
  Triangle,
  Hexagon,
  Square,
} from "lucide-react";
import { logger } from "@/utils/logger";
import { normalizeConversationStatus, normalizeOwnerType } from "@/lib/conversationLifecycle";
import './ConversationsList.css';
import '@/styles/scrollbar.css';

const AVATAR_PALETTE = [
  { bg: "#2F8B72", fg: "#F2FFFA", ring: "rgba(180, 255, 229, 0.28)" },
  { bg: "#2B3A87", fg: "#F2F5FF", ring: "rgba(176, 199, 255, 0.28)" },
  { bg: "#5A3BFF", fg: "#F3EEFF", ring: "rgba(214, 204, 255, 0.3)" },
  { bg: "#1F3C6B", fg: "#EEF5FF", ring: "rgba(171, 203, 255, 0.26)" },
  { bg: "#6C2F97", fg: "#F7EEFF", ring: "rgba(228, 202, 255, 0.28)" },
  { bg: "#1E5B5F", fg: "#E9FFFE", ring: "rgba(160, 255, 250, 0.22)" },
  { bg: "#7A3E2F", fg: "#FFF2EC", ring: "rgba(255, 208, 186, 0.28)" },
  { bg: "#38435C", fg: "#F2F5FF", ring: "rgba(196, 208, 255, 0.22)" },
];

const AVATAR_SYMBOLS: LucideIcon[] = [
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

const ONLINE_WINDOW_MS = 5 * 60 * 1000;
const DEFAULT_SLA_TARGET_SECONDS = 5 * 60;
const REMINDER_SOON_WINDOW_MS = 60 * 60 * 1000;

const isRecent = (timestamp?: number) => {
  if (!timestamp) return false;
  return Date.now() - timestamp < ONLINE_WINDOW_MS;
};

const stripHtmlForPreview = (value?: string | null) => {
  const text = String(value || "").trim();
  if (!text) return "";
  return text
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
};

type SlaMeta = {
  status: "met" | "pending" | "breached";
  targetSeconds: number;
  responseSeconds?: number;
  remainingSeconds?: number;
};

type ReminderMeta = {
  state: 'overdue' | 'soon';
  label: string;
};

type RoutingMeta = {
  label: string;
  detail: string;
  tone: "team" | "personal" | "neutral";
};

type RoutingMetaInput = {
  sourceMailboxAddress?: string | null;
  mailboxAddress?: string | null;
  sourceMailboxType?: "shared" | "personal" | null;
  ownershipModeAtIngest?: "team_inbox" | "team_visible" | "personal_only" | null;
  sourceTeamInboxId?: string | null;
  teamInboxId?: string | null;
};

const formatDuration = (seconds: number) => {
  const clamped = Math.max(0, Math.round(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  if (mins <= 0) return `${secs}s`;
  if (secs === 0) return `${mins}m`;
  return `${mins}m ${secs}s`;
};

const getSlaMeta = (session?: AgentSession | null): SlaMeta | null => {
  if (!session?.firstCustomerMessageAt) return null;
  const targetSeconds = session.slaTargetSeconds || DEFAULT_SLA_TARGET_SECONDS;
  const responseSeconds =
    typeof session.firstResponseSeconds === "number"
      ? session.firstResponseSeconds
      : session.firstAgentReplyAt
      ? Math.round((session.firstAgentReplyAt - session.firstCustomerMessageAt) / 1000)
      : null;

  if (responseSeconds !== null) {
    return {
      status: responseSeconds <= targetSeconds ? "met" : "breached",
      targetSeconds,
      responseSeconds
    };
  }

  const elapsedSeconds = Math.round((Date.now() - session.firstCustomerMessageAt) / 1000);
  const remainingSeconds = targetSeconds - elapsedSeconds;
  return {
    status: remainingSeconds >= 0 ? "pending" : "breached",
    targetSeconds,
    remainingSeconds
  };
};

const getReminderMeta = (reminderAt?: number): ReminderMeta | null => {
  if (!reminderAt) return null;
  const diffMs = reminderAt - Date.now();
  if (diffMs <= 0) {
    return { state: 'overdue', label: 'Reminder overdue' };
  }
  if (diffMs <= REMINDER_SOON_WINDOW_MS) {
    return {
      state: 'soon',
      label: `Reminder due in ${formatDuration(diffMs / 1000)}`
    };
  }
  return null;
};

const getRoutingMeta = (
  input: RoutingMetaInput,
  teamInboxNameById: Record<string, string>
): RoutingMeta | null => {
  const sourceMailboxAddress = (input.sourceMailboxAddress || input.mailboxAddress || "").trim();
  const sourceTeamInboxId = input.sourceTeamInboxId || input.teamInboxId || null;
  const sourceTeamInboxName = sourceTeamInboxId ? teamInboxNameById[sourceTeamInboxId] : "";
  const hasRoutingMetadata = Boolean(
    sourceMailboxAddress ||
      sourceTeamInboxId ||
      input.sourceMailboxType ||
      input.ownershipModeAtIngest
  );
  if (!hasRoutingMetadata) return null;

  const isPersonal =
    input.ownershipModeAtIngest === "personal_only" || input.sourceMailboxType === "personal";
  const isTeamInbox =
    input.ownershipModeAtIngest === "team_inbox" ||
    input.sourceMailboxType === "shared" ||
    Boolean(sourceTeamInboxId);
  const isTeamVisible = input.ownershipModeAtIngest === "team_visible";

  if (isPersonal) {
    return {
      label: "Personal Inbox",
      detail: sourceMailboxAddress ? `Personal only from ${sourceMailboxAddress}` : "Personal only mailbox source",
      tone: "personal"
    };
  }

  if (isTeamInbox) {
    const teamLabel = sourceTeamInboxName ? `Team Inbox · ${sourceTeamInboxName}` : "Team Inbox";
    return {
      label: teamLabel,
      detail: sourceMailboxAddress ? `Routed from ${sourceMailboxAddress}` : "Routed from Team Inbox mailbox source",
      tone: "team"
    };
  }

  if (isTeamVisible) {
    return {
      label: "Team visible",
      detail: sourceMailboxAddress ? `Team visible from ${sourceMailboxAddress}` : "Team-visible mailbox source",
      tone: "team"
    };
  }

  if (sourceMailboxAddress) {
    return {
      label: "Mailbox source",
      detail: `Routed from ${sourceMailboxAddress}`,
      tone: "neutral"
    };
  }

  return null;
};

const hashString = (value: string) => {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
};

const getDisplayNameFromIdentity = (name?: string, email?: string) => {
  const trimmedName = name?.trim();
  if (trimmedName) return trimmedName;
  const trimmedEmail = email?.trim();
  if (trimmedEmail && trimmedEmail.includes('@')) {
    const local = trimmedEmail.split('@')[0];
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

const getAvatarVariant = (seed: string) => {
  const hash = hashString(seed);
  const palette = AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
  const Symbol = AVATAR_SYMBOLS[(hash >> 6) % AVATAR_SYMBOLS.length];
  return { palette, Symbol };
};

const ConversationAvatar = ({ seed, label }: { seed: string; label: string }) => {
  const { palette, Symbol } = getAvatarVariant(seed);
  return (
    <div
      className="conversation-avatar"
      style={{ backgroundColor: palette.bg, color: palette.fg }}
      aria-hidden="true"
      title={label}
    >
      <Symbol className="conversation-avatar-icon" />
    </div>
  );
};

export type ConversationsListProps = {
  sessions: AgentSession[];
  unifiedConversations?: UnifiedConversation[];
  loading: boolean;
  error: string | null;
  activeSection: string;
  selectedSession: AgentSession | null;
  activeSessionId?: string;
  selectedUnifiedConversation?: UnifiedConversation | null;
  onSelectSession: (session: AgentSession) => void;
  onSelectUnifiedConversation?: (conversation: UnifiedConversation) => void;
  unreadCount: Record<string, number>;
  formatDate: (timestamp: number) => string;
  showUnified?: boolean;
  teamId: string; // Add teamId prop
  onSectionChange?: (section: string) => void;
  sortDirection: "asc" | "desc"; // New prop for sort direction
  toggleSortDirection: () => void; // New prop for toggling sort direction
  searchQuery: string; // Add search query prop
  setSearchQuery: (query: string) => void; // Add setSearchQuery prop
  loadedMessages?: Record<string, AgentMessage[]>; // Add loaded messages prop
  timePeriodFilter: "all" | "recent" | "today" | "yesterday" | "month" | "older"; // New prop for time period filter
  setTimePeriodFilter: (filter: "all" | "recent" | "today" | "yesterday" | "month" | "older") => void; // New prop for setting time period filter
  onBulkClose?: (sessionIds: string[]) => void; // New prop for bulk close action
  onBulkAssign?: (sessionIds: string[], agentId: string) => void; // New prop for bulk assign action
  teamInboxNameById?: Record<string, string>;
  hasMoreSessions?: boolean;
  isLoadingMoreSessions?: boolean;
  onLoadMoreSessions?: () => void;
};

export const ConversationsList = React.memo(({
  sessions,
  unifiedConversations = [],
  loading,
  error,
  activeSection,
  selectedSession,
  activeSessionId = "",
  selectedUnifiedConversation = null,
  onSelectSession,
  onSelectUnifiedConversation,
  unreadCount,
  formatDate,
  showUnified = false,
  teamId, // Destructure teamId prop
  onSectionChange,
  sortDirection, // Destructure new prop
  toggleSortDirection, // Destructure new prop
  searchQuery, // Destructure search props
  setSearchQuery, // Destructure search props
  loadedMessages = {}, // Destructure loaded messages
  timePeriodFilter, // Destructure time period filter prop
  setTimePeriodFilter, // Destructure setTimePeriodFilter prop
  onBulkClose, // Destructure bulk close prop
  onBulkAssign, // Destructure bulk assign prop
  teamInboxNameById = {},
  hasMoreSessions = false,
  isLoadingMoreSessions = false,
  onLoadMoreSessions,
}: ConversationsListProps) => {
  // State to track selected conversations (checkmarks)
  const [selectedConversations, setSelectedConversations] = useState<Record<string, boolean>>({});

  // Ref for search bar to focus on Cmd+K
  const searchBarRef = useRef<SearchBarRef>(null);


  
  // Toggle selection for a conversation
  const toggleSelection = (id: string, e: React.MouseEvent) => {
    e.preventDefault(); // Prevent Link navigation
    e.stopPropagation(); // Prevent triggering the conversation click
    setSelectedConversations(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  // Function to determine status from unified conversation with clear precedence
  const getStatusFromUnifiedConversation = (conversation: UnifiedConversation): 'New' | 'Open' | 'Pending' | 'Snoozed' | 'Resolved' | null => {
    // Defensive checks for missing properties
    const createdAt = conversation.createdAt || conversation.lastMessageDate || Date.now();
    const isRecent = Date.now() - createdAt < 5 * 60 * 1000; // 5 minutes

    // Clear precedence: Resolved > Snoozed > Pending > Open > New
    if (conversation.isClosed) return 'Resolved';
    if (conversation.isSnoozed) return 'Snoozed';
    if (conversation.isPending) return 'Pending';
    if (conversation.hasAgentReplied) return 'Open';
    if (conversation.isNew || isRecent) return 'New';
    return null;
  };
  // Unified Conversation List Item component
  const UnifiedConversationListItem = ({
    conversation,
    isSelected,
    onSelect,
    isLastItem,
    isAboveSelected,
    teamId // Pass teamId to UnifiedConversationListItem
  }: {
    conversation: UnifiedConversation;
    isSelected: boolean;
    onSelect: () => void;
    isLastItem: boolean;
    isAboveSelected: boolean;
    teamId: string; // Define teamId prop
  }) => {
    // Handle conversation selection with navigation prevention
    const handleClick = (e: React.MouseEvent) => {
      e.preventDefault(); // Prevent Link navigation
      onSelect(); // Call the selection handler
    };
    const title = conversation.title || "Untitled";
    const participant = conversation.participants[0];
    const isEmail = conversation.type === "email";
    const displayTitle = isEmail
      ? `${title}`
      : getDisplayNameFromIdentity(participant?.name, participant?.email);
    const companyName = (participant as any)?.company || (participant as any)?.organization || (participant?.email ? participant.email.split('@')[1]?.split('.')[0] : "");
    const isChecked = selectedConversations[conversation.id] || false;
    const conversationStatus = getStatusFromUnifiedConversation(conversation);
    const chatOnline = conversation.type === 'chat' && isRecent(conversation.lastMessageDate);
    const loadedPreviewMessage =
      conversation.type === 'chat'
        ? [...(loadedMessages[conversation.id] || [])]
            .reverse()
            .find((message) => Boolean(message.text && message.text.trim()))
        : undefined;
    const previewText =
      stripHtmlForPreview(conversation.lastMessage) ||
      stripHtmlForPreview(loadedPreviewMessage?.text) ||
      "No messages";
    const routingMeta =
      conversation.type === "email" && conversation.originalData && typeof conversation.originalData === "object"
        ? getRoutingMeta(conversation.originalData as RoutingMetaInput, teamInboxNameById)
        : null;
    
    // Debug log for status determination
    logger.debug('Unified conversation status:', {
      id: conversation.id,
      status: conversation.status,
      hasAgentReplied: conversation.hasAgentReplied,
      isPending: conversation.isPending,
      isSnoozed: conversation.isSnoozed,
      isClosed: conversation.isClosed,
      lastMessageDate: conversation.lastMessageDate,
      conversationStatus,
    });

    return (
      <Link
        to={`/inbox/${teamId}/conversation/${conversation.id}`} // Use Link for navigation
        className={`conversation-list-item ${isSelected ? "active" : ""} ${
          !isSelected && !isAboveSelected && !isLastItem ? "with-divider" : ""
        }`}
        onClick={handleClick} // Prevent navigation and handle selection
      >
        <div 
          className={`conversation-type-icon ${isChecked ? "is-checked" : ""}`}
          onClick={(e) => toggleSelection(conversation.id, e)}
        >
          <div className="conversation-avatar-wrapper">
            <ConversationAvatar seed={conversation.id} label={displayTitle} />
            {chatOnline && <span className="avatar-online-dot" />}
            {isChecked && (
              <span className="avatar-check">
                <Check size={12} />
              </span>
            )}
          </div>
        </div>
        <div className="options-icon">
          <div className="tooltip-container">
            <Archive size={16} color="var(--muted-foreground)" />
            <span className="tooltip">Resolve</span>
          </div>
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="var(--muted-foreground)" width="16" height="16">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM12.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM18.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" />
          </svg>
        </div>
        <div className="conversation-content">
          <div className="conversation-title-row">
            {unreadCount[conversation.id] > 0 && <span className="unread-dot" />}
            <span className="conversation-name">{displayTitle}</span>
            {companyName && <span className="conversation-company">{companyName}</span>}
          </div>
          <div className="conversation-snippet-row">
            <span className="conversation-snippet">
              {previewText}
            </span>
            <span className="conversation-time">
              {formatDate(conversation.lastMessageDate)}
            </span>
          </div>
          {routingMeta && (
            <div className="conversation-routing-row">
              <span className={`conversation-routing-pill ${routingMeta.tone}`}>{routingMeta.label}</span>
              <span className="conversation-routing-text">{routingMeta.detail}</span>
            </div>
          )}
          <div className="conversation-status-row">
            {/* Status badge - New unified system */}
            {conversationStatus === "New" && (
              <Badge variant="default" className="status-pill bg-teal-600/70">New</Badge>
            )}
            {conversationStatus === "Open" && (
              <Badge variant="default" className="status-pill bg-blue-600/70">Open</Badge>
            )}
            {conversationStatus === "Pending" && (
              <Badge variant="default" className="status-pill bg-amber-600/70">Pending</Badge>
            )}
            {conversationStatus === "Snoozed" && (
              <Badge variant="default" className="status-pill bg-slate-500/40">Snoozed</Badge>
            )}
            {conversationStatus === "Resolved" && (
              <Badge variant="outline" className="status-pill text-muted-foreground border-border/70">Resolved</Badge>
            )}
          </div>
        </div>
      </Link>
    );
  };

  const SessionListItem = ({
    session,
    isLastItem,
    isAboveSelected,
    teamId // Pass teamId to SessionListItem
  }: {
    session: AgentSession;
    isLastItem: boolean;
    isAboveSelected: boolean;
    teamId: string; // Define teamId prop
  }) => {
    const isSelected = (activeSessionId || selectedSession?.id) === session.id;

    // Handle conversation selection with navigation prevention
    const handleClick = (e: React.MouseEvent) => {
      e.preventDefault(); // Prevent Link navigation
      onSelectSession(session); // Call the selection handler
    };
    // Map session status to the new status system with clear precedence
    const getStatusFromSession = (): 'New' | 'Open' | 'Assigned' | 'Pending' | 'Snoozed' | 'Resolved' | 'Queued' | 'Waiting on customer' | 'Waiting internal' | 'Closed' | null => {
      const canonicalStatus = normalizeConversationStatus(session.status);
      const ownerType = normalizeOwnerType({
        ownerType: session.ownerType,
        ownerId: session.ownerId,
        agentId: session.agentId,
        assignedUserId: session.assignedUserId,
        status: session.status,
        allowAIAtCreation: session.allowAIAtCreation,
        modeAtCreation: session.modeAtCreation
      });
      const createdAt = session.createdAt || session.lastMessageTimestamp || Date.now();
      const isRecent = Date.now() - createdAt < 5 * 60 * 1000; // 5 minutes
      const isNewIndicator = (unreadCount[session.id] || 0) > 0;
      const assignmentPending = session.assignmentPending === true && ownerType === 'agent';
      const isSnoozedByTime = typeof session.snoozeUntil === 'number' && session.snoozeUntil > Date.now();

      // Clear precedence: Resolved > Snoozed > Queued > Pending > Open > New
      if (canonicalStatus === 'resolved') return 'Resolved';
      if (isSnoozedByTime) return 'Snoozed';
      if (canonicalStatus === 'waiting_on_customer') return 'Waiting on customer';
      if (canonicalStatus === 'waiting_on_team' && ownerType === 'queue') return 'Queued';
      if (canonicalStatus === 'waiting_on_team' && ownerType === 'agent') return 'Assigned';
      if (assignmentPending) return 'Pending';
      if (canonicalStatus === 'open' && ownerType === 'agent') return 'Open';
      if (canonicalStatus === 'open' && ownerType === 'ai') return 'Open';
      if (canonicalStatus === 'open' && ownerType === 'queue' && (isNewIndicator || isRecent)) return 'New';
      if (isNewIndicator || isRecent) return 'New';
      if (canonicalStatus === 'open') return 'Open';
      return null;
    };
    
    const conversationStatus = getStatusFromSession();
    const isClosedStatus =
      normalizeConversationStatus(session.status) === 'resolved';
    const chatOnline = !isClosedStatus && isRecent(session.lastActivityAt || session.lastMessageTimestamp || session.createdAt);
    const slaMeta = getSlaMeta(session);
    const reminderMeta = getReminderMeta(session.reminderAt);
    const routingMeta = getRoutingMeta(session, teamInboxNameById);
    
    // Debug log for status determination
    logger.debug('Session status:', {
      id: session.id,
      status: session.status,
      agentConnectedAt: session.agentConnectedAt,
      createdAt: session.createdAt,
      lastMessageTimestamp: session.lastMessageTimestamp,
      conversationStatus,
    });

    // Determine if this is an email
    const visitorName = getDisplayNameFromIdentity(session.visitor.name, session.visitor.email);
    const companyName = (session.visitor as any).company || "";
    const displayTitle = `${visitorName}`;
    const isChecked = selectedConversations[session.id] || false;
    const loadedPreviewMessage = [...(loadedMessages[session.id] || [])]
      .reverse()
      .find((message) => Boolean(message.text && message.text.trim()));
    const previewText =
      stripHtmlForPreview(session.lastMessageText) ||
      stripHtmlForPreview(loadedPreviewMessage?.text) ||
      session.visitor.email ||
      "No messages";

    return (
      <Link
        to={`/inbox/${teamId}/conversation/${session.id}`} // Use Link for navigation
        className={`conversation-list-item ${isSelected ? "active" : ""} ${
          !isSelected && !isAboveSelected && !isLastItem ? "with-divider" : ""
        }`}
        onClick={handleClick} // Prevent navigation and handle selection
      >
        <div 
          className={`conversation-type-icon ${isChecked ? "is-checked" : ""}`}
          onClick={(e) => toggleSelection(session.id, e)}
        >
          <div className="conversation-avatar-wrapper">
            <ConversationAvatar seed={session.id} label={displayTitle} />
            {chatOnline && <span className="avatar-online-dot" />}
            {isChecked && (
              <span className="avatar-check">
                <Check size={12} />
              </span>
            )}
          </div>
        </div>
        <div className="options-icon">
          <div className="tooltip-container">
            <Archive size={16} color="var(--muted-foreground)" />
            <span className="tooltip">Close</span>
          </div>
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="var(--muted-foreground)" width="16" height="16">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM12.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM18.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" />
          </svg>
        </div>
        <div className="conversation-content">
          <div className="conversation-title-row">
            {unreadCount[session.id] > 0 && <span className="unread-dot" />}
            <span className="conversation-name">{displayTitle}</span>
            {companyName && <span className="conversation-company">{companyName}</span>}
          </div>
          <div className="conversation-snippet-row">
            <span className="conversation-snippet">
              {previewText}
            </span>
            <span className="conversation-time">
              {formatDate(session.lastMessageTimestamp || session.createdAt)}
            </span>
          </div>
          {routingMeta && (
            <div className="conversation-routing-row">
              <span className={`conversation-routing-pill ${routingMeta.tone}`}>{routingMeta.label}</span>
              <span className="conversation-routing-text">{routingMeta.detail}</span>
            </div>
          )}
          <div className="conversation-status-row">
            {/* Status badge - New unified system */}
            {conversationStatus === "New" && (
              <Badge variant="default" className="status-pill bg-teal-600/70">New</Badge>
            )}
            {conversationStatus === "Open" && (
              <Badge variant="default" className="status-pill bg-blue-600/70">Open</Badge>
            )}
            {conversationStatus === "Assigned" && (
              <Badge variant="default" className="status-pill bg-indigo-600/70">Assigned</Badge>
            )}
            {conversationStatus === "Pending" && (
              <Badge variant="default" className="status-pill bg-amber-600/70">Pending</Badge>
            )}
            {conversationStatus === "Snoozed" && (
              <Badge variant="default" className="status-pill bg-slate-500/40">Snoozed</Badge>
            )}
            {conversationStatus === "Resolved" && (
              <Badge variant="outline" className="status-pill text-muted-foreground border-border/70">Resolved</Badge>
            )}
            {conversationStatus === "Closed" && (
              <Badge variant="outline" className="status-pill text-muted-foreground border-border/70">Closed</Badge>
            )}
            {conversationStatus === "Queued" && (
              <Badge variant="default" className="status-pill bg-orange-600/70">Queued</Badge>
            )}
            {conversationStatus === "Waiting on customer" && (
              <Badge variant="default" className="status-pill bg-cyan-600/70">Waiting on customer</Badge>
            )}
            {conversationStatus === "Waiting internal" && (
              <Badge variant="default" className="status-pill bg-sky-600/70">Waiting internal</Badge>
            )}
            {slaMeta && (
              <span
                className={`sla-dot ${slaMeta.status}`}
                title={
                  slaMeta.responseSeconds !== undefined
                    ? `SLA ${formatDuration(slaMeta.responseSeconds)} / ${formatDuration(slaMeta.targetSeconds)}`
                    : slaMeta.remainingSeconds !== undefined
                    ? slaMeta.remainingSeconds >= 0
                      ? `SLA ${formatDuration(slaMeta.remainingSeconds)} left / ${formatDuration(slaMeta.targetSeconds)}`
                      : `SLA ${formatDuration(Math.abs(slaMeta.remainingSeconds))} overdue / ${formatDuration(slaMeta.targetSeconds)}`
                    : "SLA —"
                }
              />
            )}
            {reminderMeta && (
              <span
                className={`reminder-indicator ${reminderMeta.state}`}
                title={reminderMeta.label}
              >
                <Clock size={10} />
              </span>
            )}
          </div>
        </div>
      </Link>
    );
  };

  // Search function to filter sessions by name, email, and message content
  const searchSessions = useCallback((sessions: AgentSession[], query: string, loadedMessages: Record<string, AgentMessage[]>): AgentSession[] => {
    if (!query.trim()) return sessions;

    const lowerQuery = query.toLowerCase();

    return sessions.filter(session => {
      // Search in visitor name
      const visitorName = session.visitor.name || '';
      if (visitorName.toLowerCase().includes(lowerQuery)) return true;

      // Search in visitor email
      const visitorEmail = session.visitor.email || '';
      if (visitorEmail.toLowerCase().includes(lowerQuery)) return true;

      // Search in last message preview (summary-based)
      const lastMessageText = session.lastMessageText || '';
      if (lastMessageText.toLowerCase().includes(lowerQuery)) return true;

      // Search in message content (if messages are loaded)
      const sessionMessages = loadedMessages[session.id];
      if (sessionMessages) {
        const hasMatchingMessage = sessionMessages.some(message =>
          message.text && message.text.toLowerCase().includes(lowerQuery)
        );
        if (hasMatchingMessage) return true;
      }

      return false;
    });
  }, []);

  // Search function to filter unified conversations
  const searchUnifiedConversations = useCallback((conversations: UnifiedConversation[], query: string): UnifiedConversation[] => {
    if (!query.trim()) return conversations;

    const lowerQuery = query.toLowerCase();

    return conversations.filter(conversation => {
      // Search in title
      if (conversation.title.toLowerCase().includes(lowerQuery)) return true;

      // Search in last message
      if (conversation.lastMessage.toLowerCase().includes(lowerQuery)) return true;

      // Search in participant names and emails
      return conversation.participants.some(participant =>
        (participant.name && participant.name.toLowerCase().includes(lowerQuery)) ||
        (participant.email && participant.email.toLowerCase().includes(lowerQuery))
      );
    });
  }, []);

  // Apply search filtering with memoization
  const filteredSessions = useMemo(() =>
    searchQuery ? searchSessions(sessions, searchQuery, loadedMessages) : sessions,
    [sessions, searchQuery, loadedMessages, searchSessions]
  );

  const filteredUnifiedConversations = useMemo(() =>
    searchQuery ? searchUnifiedConversations(unifiedConversations, searchQuery) : unifiedConversations,
    [unifiedConversations, searchQuery, searchUnifiedConversations]
  );

  // Cmd+K keyboard shortcut to focus search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        if (searchBarRef.current) {
          searchBarRef.current.focus();
          // Clear search on Cmd+K for fresh start
          setSearchQuery('');
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [setSearchQuery]);

  // Clear bulk selections when sessions change (navigation between inbox sections)
  useEffect(() => {
    setSelectedConversations({});
  }, [sessions]);

  // Clear bulk selections when time period filter changes
  useEffect(() => {
    setSelectedConversations({});
  }, [timePeriodFilter]);

  // Clear bulk selections when search query changes
  useEffect(() => {
    setSelectedConversations({});
  }, [searchQuery]);

  // Function to handle when a conversation is selected
  const handleSelectUnifiedConversation = (conversation: UnifiedConversation) => {
    logger.debug("Selecting unified conversation:", conversation.id, conversation.type);
    if (onSelectUnifiedConversation) {
      // Ensure we're passing the conversation to the parent component
      onSelectUnifiedConversation(conversation);
    }
  };

  // Get selected conversation IDs
  const selectedConversationIds = Object.keys(selectedConversations).filter(id => selectedConversations[id]);
  const hasSelectedConversations = selectedConversationIds.length > 0;

  // Clear all selections
  const clearSelections = () => {
    setSelectedConversations({});
  };

  // Get total visible conversations count
  const totalVisibleConversations = showUnified ? filteredUnifiedConversations.length : filteredSessions.length;

  // Check if all visible conversations are selected
  const allVisibleSelected = totalVisibleConversations > 0 && selectedConversationIds.length === totalVisibleConversations;

  // Handle select all / deselect all
  const handleSelectToggle = () => {
    if (allVisibleSelected) {
      // Deselect all
      setSelectedConversations({});
    } else {
      // Select all visible conversations
      const newSelections: Record<string, boolean> = {};

      if (showUnified) {
        filteredUnifiedConversations.forEach(conversation => {
          newSelections[conversation.id] = true;
        });
      } else {
        filteredSessions.forEach(session => {
          newSelections[session.id] = true;
        });
      }

      setSelectedConversations(newSelections);
    }
  };

  // Handle bulk close
  const handleBulkClose = () => {
    if (onBulkClose && selectedConversationIds.length > 0) {
      onBulkClose(selectedConversationIds);
      clearSelections();
    }
  };



  // Handle bulk assign
  const handleBulkAssign = () => {
    const agentId = prompt("Enter agent ID to assign to:", "");
    if (agentId && onBulkAssign) {
      onBulkAssign(selectedConversationIds, agentId);
      clearSelections();
    }
  };

  const statusLabel = activeSection === "snoozed"
    ? "Snoozed"
    : activeSection === "closed"
      ? "Resolved"
      : "Open";

  return (
    <div className="conversations-container agent-panel flex h-full min-h-0 flex-col">
      <div className="conversations-header">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="open-filter conversation-pill conversation-select conversation-filter-trigger">
              {timePeriodFilter === "all" && "All messages"}
              {timePeriodFilter === "recent" && "Recent"}
              {timePeriodFilter === "today" && "Today"}
              {timePeriodFilter === "yesterday" && "Yesterday"}
              {timePeriodFilter === "month" && "This Month"}
              {timePeriodFilter === "older" && "Older"}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="status-dropdown-content">
            <DropdownMenuLabel className="text-foreground px-3 py-2">Filter by Last Activity</DropdownMenuLabel>

            <DropdownMenuItem
              onClick={() => setTimePeriodFilter("all")}
              className={`status-dropdown-item ${timePeriodFilter === "all" ? "active" : ""}`}
            >
              <span className="status-icon"><Clock size={16} color="var(--muted-foreground)" /></span>
              All messages
              {timePeriodFilter === "all" && <Check size={16} color="var(--muted-foreground)" className="status-check" />}
            </DropdownMenuItem>

            <DropdownMenuItem
              onClick={() => setTimePeriodFilter("recent")}
              className={`status-dropdown-item ${timePeriodFilter === "recent" ? "active" : ""}`}
            >
              <span className="status-icon"><CalendarRange size={16} color="var(--muted-foreground)" /></span>
              Recent
              {timePeriodFilter === "recent" && <Check size={16} color="var(--muted-foreground)" className="status-check" />}
            </DropdownMenuItem>

            <DropdownMenuItem
              onClick={() => setTimePeriodFilter("today")}
              className={`status-dropdown-item ${timePeriodFilter === "today" ? "active" : ""}`}
            >
              <span className="status-icon"><Calendar size={16} color="var(--muted-foreground)" /></span>
              Today
              {timePeriodFilter === "today" && <Check size={16} color="var(--muted-foreground)" className="status-check" />}
            </DropdownMenuItem>

            <DropdownMenuItem
              onClick={() => setTimePeriodFilter("yesterday")}
              className={`status-dropdown-item ${timePeriodFilter === "yesterday" ? "active" : ""}`}
            >
              <span className="status-icon"><CalendarDays size={16} color="var(--muted-foreground)" /></span>
              Yesterday
              {timePeriodFilter === "yesterday" && <Check size={16} color="var(--muted-foreground)" className="status-check" />}
            </DropdownMenuItem>

            <DropdownMenuItem
              onClick={() => setTimePeriodFilter("month")}
              className={`status-dropdown-item ${timePeriodFilter === "month" ? "active" : ""}`}
            >
              <span className="status-icon"><Calendar size={16} color="var(--muted-foreground)" /></span>
              This Month
              {timePeriodFilter === "month" && <Check size={16} color="var(--muted-foreground)" className="status-check" />}
            </DropdownMenuItem>

            <DropdownMenuItem
              onClick={() => setTimePeriodFilter("older")}
              className={`status-dropdown-item ${timePeriodFilter === "older" ? "active" : ""}`}
            >
              <span className="status-icon"><Clock size={16} color="var(--muted-foreground)" /></span>
              Older
              {timePeriodFilter === "older" && <Check size={16} color="var(--muted-foreground)" className="status-check" />}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="conversations-pills">
          <div className="open-filter">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="conversation-pill conversation-select conversation-filter-trigger"
                  aria-label="Conversation status"
                >
                  {statusLabel}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="status-dropdown-content">
                <DropdownMenuLabel className="text-foreground px-3 py-2">Status</DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => onSectionChange?.("all")}
                  className={`status-dropdown-item ${activeSection !== "snoozed" && activeSection !== "closed" ? "active" : ""}`}
                >
                  <span className="status-icon"><User size={16} color="var(--muted-foreground)" /></span>
                  Open
                  {activeSection !== "snoozed" && activeSection !== "closed" && (
                    <Check size={16} color="var(--muted-foreground)" className="status-check" />
                  )}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => onSectionChange?.("snoozed")}
                  className={`status-dropdown-item ${activeSection === "snoozed" ? "active" : ""}`}
                >
                  <span className="status-icon"><Clock size={16} color="var(--muted-foreground)" /></span>
                  Snoozed
                  {activeSection === "snoozed" && <Check size={16} color="var(--muted-foreground)" className="status-check" />}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => onSectionChange?.("closed")}
                  className={`status-dropdown-item ${activeSection === "closed" ? "active" : ""}`}
                >
                  <span className="status-icon"><Archive size={16} color="var(--muted-foreground)" /></span>
                  Resolved
                  {activeSection === "closed" && <Check size={16} color="var(--muted-foreground)" className="status-check" />}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <button
            type="button"
            className={`conversation-pill icon ${sortDirection}`}
            onClick={toggleSortDirection}
            aria-label={`Sort ${sortDirection === "asc" ? "ascending" : "descending"}`}
          >
            <ArrowUpDown size={14} />
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="conversations-search p-3 border-b" style={{ borderColor: 'var(--border)' }}>
        <SearchBar
          ref={searchBarRef}
          placeholder="Search conversations..."
          onSearch={setSearchQuery}
          initialValue={searchQuery}
          className="w-full"
          hideClearButton
        />
      </div>

      {/* Bulk Actions Bar */}
      {hasSelectedConversations && (
        <div
          className="bulk-actions-bar mx-3 my-2 p-3 rounded-lg border"
          style={{
            background: 'var(--card)',
            border: '1px solid var(--border)',
            boxShadow: 'none'
          }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="tooltip-container select-all-tooltip">
                <div
                  onClick={handleSelectToggle}
                  className="cursor-pointer p-1 rounded hover:bg-primary/10 transition-colors"
                  style={{ color: 'var(--muted-foreground)' }}
                >
                  <CheckSquare size={14} />
                </div>
                <span className="tooltip">{allVisibleSelected ? "Deselect all" : "Select all"}</span>
              </div>
              <span className="text-sm font-medium text-foreground">
                {selectedConversationIds.length} selected
              </span>
            </div>
            <div className="flex items-center gap-1">
              <div className="tooltip-container">
                <div
                  onClick={handleBulkClose}
                  className="cursor-pointer p-1 rounded hover:bg-primary/10 transition-colors"
                  style={{ color: 'var(--muted-foreground)' }}
                >
                  <Archive size={14} />
                </div>
                <span className="tooltip">{activeSection === "closed" ? "Open" : "Resolve"}</span>
              </div>
              <div className="tooltip-container">
                <div
                  onClick={handleBulkAssign}
                  className="cursor-pointer p-1 rounded hover:bg-primary/10 transition-colors"
                  style={{ color: 'var(--muted-foreground)' }}
                >
                  <UsersIcon size={14} />
                </div>
                <span className="tooltip">Assign</span>
              </div>
              <div className="tooltip-container">
                <div
                  onClick={clearSelections}
                  className="cursor-pointer p-1 rounded hover:bg-primary/10 transition-colors"
                  style={{ color: 'var(--muted-foreground)' }}
                >
                  <X size={14} />
                </div>
                <span className="tooltip">Clear selection</span>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto">
        {loading ? (
          <div className="h-full">
            {[...Array(5)].map((_, index) => (
              <div
                key={index}
                className={`p-3 mx-3 rounded-lg skeleton-item ${
                  index < 4 ? "border-b border-border" : ""
                }`}
              >
                <div className="conversation-type-icon skeleton-icon">
                  <div className="icon-container skeleton-glass"></div>
                </div>
                <div className="flex flex-col mb-1">
                  <div className="flex items-center gap-2 mb-1">
                    <div className="text-xs text-muted-foreground conversation-date">
                      <div className="skeleton-glass w-20 h-3 rounded-md"></div>
                    </div>
                  </div>
                  <div className="font-medium truncate flex items-center gap-2">
                    <div className="skeleton-glass w-32 h-4 rounded-md"></div>
                  </div>
                </div>
                <div className="text-sm text-muted-foreground truncate mb-2">
                  <div className="skeleton-glass w-40 h-3 rounded-md"></div>
                </div>
                <div className="flex justify-between items-center">
                  <div className="flex gap-1">
                    <div className="skeleton-glass w-16 h-3 rounded-md"></div>
                  </div>
                  <div className="text-xs flex items-center gap-1">
                    <div className="skeleton-glass w-24 h-3 rounded-md"></div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="p-4 text-red-400">{error}</div>
        ) : showUnified ? (
          filteredUnifiedConversations.length === 0 ? (
            <div className="p-4 text-center text-muted-foreground">
              {searchQuery ? "No conversations match your search" : "No conversations found"}
            </div>
          ) : (
            filteredUnifiedConversations.map((conversation, index) => {
              const selectedChatId =
                activeSessionId ||
                selectedSession?.id ||
                (selectedUnifiedConversation?.type === "chat" ? selectedUnifiedConversation.id : "");
              const selectedIndex = filteredUnifiedConversations.findIndex((candidate) => {
                if (candidate.type === "chat") {
                  return candidate.id === selectedChatId;
                }
                return selectedUnifiedConversation?.id === candidate.id;
              });
              const isSelected =
                conversation.type === "chat"
                  ? conversation.id === selectedChatId
                  : selectedUnifiedConversation?.id === conversation.id;
              const isLastItem = index === filteredUnifiedConversations.length - 1;
              const isAboveSelected = index === selectedIndex - 1;
              return (
                <UnifiedConversationListItem
                  key={conversation.id}
                  conversation={conversation}
                  isSelected={isSelected}
                  onSelect={() => handleSelectUnifiedConversation(conversation)}
                  isLastItem={isLastItem}
                  isAboveSelected={isAboveSelected}
                  teamId={teamId} // Pass teamId to UnifiedConversationListItem
                />
              );
            })
          )
        ) : filteredSessions.length === 0 ? (
          <div className="p-4 text-center text-muted-foreground">
            {searchQuery ? "No conversations match your search" : "No sessions found"}
          </div>
        ) : (
          <>
            {filteredSessions.map((session, index) => {
              const selectedSessionId = activeSessionId || selectedSession?.id || "";
              const selectedIndex = selectedSessionId
                ? filteredSessions.findIndex(s => s.id === selectedSessionId)
                : -1;
              const isLastItem = index === filteredSessions.length - 1;
              const isAboveSelected = index === selectedIndex - 1;
              return (
                <SessionListItem
                  key={session.id}
                  session={session}
                  isLastItem={isLastItem}
                  isAboveSelected={isAboveSelected}
                  teamId={teamId} // Pass teamId to SessionListItem
                />
              );
            })}
            {onLoadMoreSessions && hasMoreSessions && !loading && !error && (
              <div className="p-3">
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={onLoadMoreSessions}
                  disabled={isLoadingMoreSessions}
                >
                  {isLoadingMoreSessions ? "Loading..." : "Load more"}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
});
