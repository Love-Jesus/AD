import React, { useState, useEffect, useMemo, useRef } from "react";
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TipTapEditor } from "@/components/email/TipTapEditor";
import { SlashCommands } from "@/components/email/SlashCommands";
import { uploadFile, isAllowedFileType } from "@/services/fileUpload";
import {
  getCannedResponses,
  incrementUsageCount,
  initializeDefaultCannedResponses,
  createCannedResponse,
  updateCannedResponse,
  deleteCannedResponse,
  CannedResponse as CannedResponseType
} from "@/services/cannedResponses";
import DOMPurify from "dompurify";
import type { LucideIcon } from "lucide-react";
import {
  MessageSquare,
  User,
  Clock,
  MoreHorizontal,
  FileText,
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
  Zap,
  CalendarDays,
  Check,
  X,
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
import { normalizeConversationStatus, normalizeOwnerType } from "@/lib/conversationLifecycle";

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
type RoutingSourceInput = {
  sourceMailboxAddress?: string | null;
  mailboxAddress?: string | null;
  sourceMailboxType?: 'shared' | 'personal' | null;
  ownershipModeAtIngest?: 'team_inbox' | 'team_visible' | 'personal_only' | null;
  sourceTeamInboxId?: string | null;
  teamInboxId?: string | null;
};

type RoutingContext = {
  chip: string;
  reason: string;
  mailboxAddress: string;
};

const LIFECYCLE_STATUS_LABELS: Record<LifecycleStatus, string> = {
  open: 'Open',
  waiting_customer: 'Waiting on customer',
  waiting_internal: 'Team follow-up',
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

const toDateInputValue = (date: Date) => formatDateTimeLocal(date);

const readDraftDate = (value: string) => {
  const date = value ? new Date(value) : getDefaultReminder();
  return Number.isFinite(date.getTime()) ? date : getDefaultReminder();
};

const formatReminderSummary = (value: string) => {
  const date = readDraftDate(value);
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
};

const formatReminderMonth = (date: Date) =>
  new Intl.DateTimeFormat(undefined, {
    month: "long",
    year: "numeric"
  }).format(date);

function ReminderDateTimePicker({
  value,
  onChange,
  timezoneLabel,
  disabled
}: {
  value: string;
  onChange: (value: string) => void;
  timezoneLabel: string;
  disabled?: boolean;
}) {
  const selectedDate = readDraftDate(value);
  const [open, setOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const month = new Date(selectedDate);
    month.setDate(1);
    month.setHours(0, 0, 0, 0);
    return month;
  });

  useEffect(() => {
    const month = new Date(selectedDate);
    month.setDate(1);
    month.setHours(0, 0, 0, 0);
    setVisibleMonth(month);
  }, [selectedDate.getFullYear(), selectedDate.getMonth()]);

  const calendarDays = useMemo(() => {
    const first = new Date(visibleMonth);
    const start = new Date(first);
    start.setDate(first.getDate() - first.getDay());
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      return date;
    });
  }, [visibleMonth]);

  const setSelectedDay = (day: Date) => {
    const next = new Date(day);
    next.setHours(selectedDate.getHours(), selectedDate.getMinutes(), 0, 0);
    onChange(toDateInputValue(next));
  };

  const setTime = (timeValue: string) => {
    const [hours, minutes] = timeValue.split(":").map(Number);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return;
    const next = new Date(selectedDate);
    next.setHours(hours, minutes, 0, 0);
    onChange(toDateInputValue(next));
  };

  const moveMonth = (offset: number) => {
    setVisibleMonth(current => {
      const next = new Date(current);
      next.setMonth(current.getMonth() + offset);
      return next;
    });
  };

  const quickPick = (hoursFromNow: number) => {
    const next = new Date();
    next.setHours(next.getHours() + hoursFromNow, 0, 0, 0);
    onChange(toDateInputValue(next));
    const month = new Date(next);
    month.setDate(1);
    month.setHours(0, 0, 0, 0);
    setVisibleMonth(month);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="chat-reminder-date-trigger"
          disabled={disabled}
          aria-label="Choose reminder date and time"
        >
          <CalendarDays className="h-4 w-4" />
          <span>{formatReminderSummary(value)}</span>
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="chat-reminder-popover">
        <div className="chat-reminder-popover-header">
          <button type="button" onClick={() => moveMonth(-1)} aria-label="Previous month">‹</button>
          <span>{formatReminderMonth(visibleMonth)}</span>
          <button type="button" onClick={() => moveMonth(1)} aria-label="Next month">›</button>
        </div>
        <div className="chat-reminder-weekdays">
          {["S", "M", "T", "W", "T", "F", "S"].map((day, index) => (
            <span key={`${day}-${index}`}>{day}</span>
          ))}
        </div>
        <div className="chat-reminder-calendar-grid">
          {calendarDays.map(day => {
            const isCurrentMonth = day.getMonth() === visibleMonth.getMonth();
            const isSelected = day.toDateString() === selectedDate.toDateString();
            const isToday = day.toDateString() === new Date().toDateString();
            return (
              <button
                key={day.toISOString()}
                type="button"
                data-selected={isSelected ? "true" : "false"}
                data-muted={!isCurrentMonth ? "true" : "false"}
                data-today={isToday ? "true" : "false"}
                onClick={() => setSelectedDay(day)}
              >
                {day.getDate()}
              </button>
            );
          })}
        </div>
        <div className="chat-reminder-time-row">
          <label htmlFor="chat-reminder-time">Time</label>
          <input
            id="chat-reminder-time"
            type="time"
            value={`${String(selectedDate.getHours()).padStart(2, "0")}:${String(selectedDate.getMinutes()).padStart(2, "0")}`}
            onChange={(event) => setTime(event.target.value)}
          />
        </div>
        <div className="chat-reminder-quick-picks">
          <button type="button" onClick={() => quickPick(2)}>In 2h</button>
          <button type="button" onClick={() => quickPick(24)}>Tomorrow</button>
          <button type="button" onClick={() => quickPick(72)}>In 3 days</button>
        </div>
        <div className="chat-reminder-popover-footer">
          <span>Times use {timezoneLabel}</span>
          <Button size="sm" className="chat-primary-btn" onClick={() => setOpen(false)}>
            <Check className="h-3.5 w-3.5" />
            Done
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

const resolveRoutingContext = (
  source: RoutingSourceInput,
  teamInboxNameById: Record<string, string>
): RoutingContext | null => {
  const mailboxAddress = (
    source.sourceMailboxAddress ||
    source.mailboxAddress ||
  ""
  ).trim();
  const sourceTeamInboxId = source.sourceTeamInboxId || source.teamInboxId || null;
  const sourceTeamInboxName = sourceTeamInboxId ? teamInboxNameById[sourceTeamInboxId] : "";
  const hasRoutingMetadata = Boolean(
    mailboxAddress ||
      sourceTeamInboxId ||
      source.sourceMailboxType ||
      source.ownershipModeAtIngest
  );
  if (!hasRoutingMetadata) return null;

  const isPersonal =
    source.ownershipModeAtIngest === "personal_only" || source.sourceMailboxType === "personal";
  const isTeamInbox =
    source.ownershipModeAtIngest === "team_inbox" ||
    source.sourceMailboxType === "shared" ||
    Boolean(sourceTeamInboxId);
  const isTeamVisible = source.ownershipModeAtIngest === "team_visible";

  if (isPersonal) {
    return {
      chip: "Personal Inbox",
      reason: mailboxAddress
        ? `This conversation is Personal only because it came from ${mailboxAddress}.`
        : "This conversation is Personal only based on ingest routing.",
      mailboxAddress
    };
  }

  if (isTeamInbox) {
    const label = sourceTeamInboxName ? `Team Inbox · ${sourceTeamInboxName}` : "Team Inbox";
    return {
      chip: label,
      reason: mailboxAddress
        ? `This conversation is in ${label} because it came from ${mailboxAddress}.`
        : `This conversation is in ${label} based on ingest routing.`,
      mailboxAddress
    };
  }

  if (isTeamVisible) {
    return {
      chip: "Team visible",
      reason: mailboxAddress
        ? `This conversation is team-visible because it came from ${mailboxAddress}.`
        : "This conversation is team-visible based on ingest routing.",
      mailboxAddress
    };
  }

  if (mailboxAddress) {
    return {
      chip: "Mailbox source",
      reason: `This conversation is shown from mailbox source ${mailboxAddress}.`,
      mailboxAddress
    };
  }

  return null;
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
  teamInboxNameById?: Record<string, string>;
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
  teamInboxNameById = {},
}) => {
  // Determine if we're showing an email or chat
  const isEmail = selectedUnifiedConversation?.type === 'email';
  const emailData = isEmail && selectedUnifiedConversation ? selectedUnifiedConversation.originalData as EmailType : null;
  const inboxMailboxId =
    (emailData?.mailboxId || (selectedUnifiedConversation as { mailboxId?: string } | null)?.mailboxId || null);
  const { settings: emailSettings } = useEmailSettings(inboxMailboxId);
  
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
      let result: { filename: string; content: string };
      try {
        result = await exportConversation({
          teamId: selectedSession.teamId,
          widgetId: selectedSession.widgetId,
          sessionId: selectedSession.id
        });
      } catch (callableError) {
        logger.warn("Cloud export failed, falling back to local conversation export:", callableError);
        result = {
          filename: `conversation-${selectedSession.id}-${Date.now()}.json`,
          content: JSON.stringify({
            exportedAt: new Date().toISOString(),
            source: "client_fallback",
            teamId: selectedSession.teamId,
            widgetId: selectedSession.widgetId,
            sessionId: selectedSession.id,
            conversationId: selectedSession.conversationId || selectedSession.canonicalConversationId || selectedSession.id,
            session: selectedSession,
            messages
          }, null, 2)
        };
      }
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
      logger.error("Conversation export failed:", error);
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
    if (emailData?.id) {
      setNewMessage("");
      setIsInternalNote(false);
      setIsMessageEmpty(true);
    }
  }, [emailData?.id]);

  // State
  const [newMessage, setNewMessage] = useState("");
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [loadingMessages] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isMessageEmpty, setIsMessageEmpty] = useState(true);
  const [cannedResponses, setCannedResponses] = useState<CannedResponseType[]>([]);
  const [isCannedPickerOpen, setIsCannedPickerOpen] = useState(false);
  const [cannedPickerPosition, setCannedPickerPosition] = useState<{ top: number; left: number } | undefined>(undefined);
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

  const refreshCannedResponses = async () => {
    try {
      await initializeDefaultCannedResponses();
      const responses = await getCannedResponses();
      logger.debug("Loaded canned responses:", responses.length);
      setCannedResponses(responses);
    } catch (error) {
      logger.error("Failed to load canned responses:", error);
    }
  };

  // Load canned responses on component mount
  useEffect(() => {
    refreshCannedResponses();
  }, []);

  // Scroll to bottom when messages change
  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages]);

  const toLifecycleStatus = (session?: AgentSession | null): LifecycleStatus => {
    if (!session) return 'open';

    const canonicalStatus = normalizeConversationStatus(session.status);
    const ownerType = getCanonicalOwner(session);
    if (canonicalStatus === 'resolved') return 'closed';
    if (canonicalStatus === 'waiting_on_customer') return 'waiting_customer';
    if (canonicalStatus === 'waiting_on_team' && ownerType === 'agent' && session.assignmentReason !== 'agent_set_waiting_on_team') {
      return 'open';
    }
    if (canonicalStatus === 'waiting_on_team') return 'waiting_internal';
    return 'open';
  };

  const getCanonicalOwner = (session?: AgentSession | null) => {
    if (!session) return 'queue';
    return normalizeOwnerType({
      ownerType: session.ownerType,
      ownerId: session.ownerId,
      agentId: session.agentId,
      assignedUserId: session.assignedUserId,
      status: session.status,
      allowAIAtCreation: session.allowAIAtCreation,
      modeAtCreation: session.modeAtCreation
    });
  };

  const getAssignedLabel = (session?: AgentSession | null): string | null => {
    if (!session) return null;
    const ownerType = getCanonicalOwner(session);
    if (ownerType !== 'agent') return null;
    const name = String(session.agentName || session.assignedByName || '').trim();
    if (name && name !== 'Support Agent' && name !== 'Agent') return `Assigned to ${name}`;
    if (session.assignedUserId === currentUserId || session.agentId === currentUserId || session.ownerId === currentUserId) {
      return 'Assigned to you';
    }
    return 'Assigned to teammate';
  };

  const getMessageSenderLabel = (message: AgentMessage): string => {
    if (message.sender === "visitor") return selectedSession?.visitor.name || "Visitor";
    if (message.sender === "bot") return (selectedSession as any)?.aiAgentName || "Assistant";
    return selectedSession?.agentName || selectedSession?.assignedByName || "Team member";
  };

  // Helper function to check if session needs acceptance.
  const needsAcceptance = (session: AgentSession): boolean => {
    const canonicalStatus = normalizeConversationStatus(session.status);
    if (canonicalStatus === 'resolved') return false;

    const ownerType = getCanonicalOwner(session);
    if (ownerType === 'queue' && canonicalStatus === 'waiting_on_team') {
      return true;
    }
    if (session.assignmentPending === true && ownerType === 'agent' && session.assignedUserId === currentUserId) {
      return true;
    }
    return false;
  };

  // Get current user ID for needsAcceptance function
  const currentUserId = getCurrentUserId();
  const effectiveLifecycleStatus: LifecycleStatus = toLifecycleStatus(selectedSession);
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
    return normalizeConversationStatus(status) === 'resolved';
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

    if (isResolvedStatus(selectedSession.status)) {
      logger.debug('Returning early - session is resolved');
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
          await acceptAgentSession(
            selectedSession.widgetId,
            selectedSession.id,
            {
              conversationId:
                selectedSession.conversationId ||
                selectedSession.canonicalConversationId ||
                selectedSession.id
            }
          );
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
              'manual_assign',
              undefined,
              {
                conversationId:
                  selectedSession.conversationId ||
                  selectedSession.canonicalConversationId ||
                  selectedSession.id
              }
            );

            toast({
              title: "Chat Assigned",
              description: `Chat assigned to ${taggedTeammate.name}`,
            });
          }
        }
      }
      
      await onSendMessage(messageToSend, isInternalNote);

      // Clear the editor content completely
      setNewMessage("");
      
      if (isInternalNote) {
        setIsInternalNote(false);
      }
    } catch (err) {
      if ((err as { message?: string })?.message === 'trial_required') {
        return;
      }
      logger.error("Error sending message:", err);
      toast({
        title: "Error",
        description: "Could not send chat message. Please try again.",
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
      const routingContext = resolveRoutingContext(
        {
          sourceMailboxAddress: emailData.sourceMailboxAddress || emailData.mailboxAddress || emailData.to?.[0]?.email || null,
          mailboxAddress: emailData.mailboxAddress || emailData.to?.[0]?.email || null,
          sourceMailboxType: emailData.sourceMailboxType || null,
          ownershipModeAtIngest: emailData.ownershipModeAtIngest || null,
          sourceTeamInboxId: emailData.sourceTeamInboxId || null,
          teamInboxId: emailData.teamInboxId || null
        },
        teamInboxNameById
      );
      const senderLine = emailData.from?.name
        ? `${emailData.from.name} <${emailData.from.email}>`
        : emailData.from?.email || '';
      return (
        <div className="chat-header border-b" style={{ borderColor: 'var(--agent-inbox-divider)' }}>
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-3 min-w-0">
              {renderTypePill('email')}
              <div className="min-w-0">
                {routingContext && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-muted-foreground bg-muted/60 px-2 py-1 rounded-full">
                      {routingContext.chip}
                    </span>
                  </div>
                )}
                <h2 className="chat-title text-lg font-semibold truncate max-w-md mt-1">{emailData.subject || '(No subject)'}</h2>
                {senderLine && (
                  <div className="chat-subtitle text-xs text-muted-foreground truncate">
                    From: {senderLine}
                  </div>
                )}
                {routingContext && <div className="chat-routing-note">{routingContext.reason}</div>}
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
      const ownerType = getCanonicalOwner(selectedSession);
      const isSessionOwner =
        ownerType === 'agent' &&
        (selectedSession.ownerId === currentUserId ||
          selectedSession.agentId === currentUserId ||
          selectedSession.assignedUserId === currentUserId);
      const shouldShowResolve = !needsAcceptance(selectedSession) && isSessionOwner;
      const isResolved = isResolvedStatus(selectedSession.status);
      const isClosedStatus = isResolvedStatus(selectedSession.status);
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
      const routingContext = resolveRoutingContext(
        {
          sourceMailboxAddress: selectedSession.sourceMailboxAddress || selectedSession.mailboxAddress || null,
          mailboxAddress: selectedSession.mailboxAddress || null,
          sourceMailboxType: selectedSession.sourceMailboxType || null,
          ownershipModeAtIngest: selectedSession.ownershipModeAtIngest || null,
          sourceTeamInboxId: selectedSession.sourceTeamInboxId || null,
          teamInboxId: selectedSession.teamInboxId || null
        },
        teamInboxNameById
      );

      return (
        <div
          className={`chat-header border-b ${showReminderPicker ? 'chat-header-stack' : ''}`}
          style={{ borderColor: 'var(--agent-inbox-divider)' }}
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
              {getAssignedLabel(selectedSession) && (
                <div className="chat-routing-note">{getAssignedLabel(selectedSession)}</div>
              )}
              {routingContext && <div className="chat-routing-note">{routingContext.reason}</div>}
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
                <DropdownMenuItem disabled className="text-muted-foreground text-xs">
                  Session: {selectedSession.status}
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
                      await acceptAgentSession(
                        selectedSession.widgetId,
                        selectedSession.id,
                        {
                          conversationId:
                            selectedSession.conversationId ||
                            selectedSession.canonicalConversationId ||
                            selectedSession.id
                        }
                      );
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
                  <DropdownMenuContent align="end" className="resolve-menu-content">
                    <div className="flex flex-col gap-3">
                      <div>
                        <div className="text-sm font-semibold text-foreground">Close conversation</div>
                        <div className="mt-1 text-xs text-muted-foreground">Add an optional close note for your team.</div>
                      </div>
                      <Textarea
                        value={resolveNote}
                        onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) => setResolveNote(event.target.value)}
                        placeholder="Optional close note"
                        rows={3}
                        className="resolve-note-textarea"
                      />
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="rounded-full text-foreground hover:bg-muted"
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
                          className="rounded-full bg-[#171717] text-white shadow-none hover:bg-[#2a2926] dark:bg-white dark:text-[#171717] dark:hover:bg-slate-100"
                          disabled={isResolving}
                          onClick={async () => {
                            if (!selectedSession) return;
                            setIsResolving(true);
                            try {
                              const note = resolveNote.trim();
                              if (note) {
                                try {
                                  await onSendMessage(`Chat closed — ${note}`, true);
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
                          Close chat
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
              <div className="chat-reminder-copy">
                <div className="chat-reminder-title">
                  {lifecycleDraft === "waiting_customer" ? "Waiting on customer" : "Team follow-up"}
                </div>
                <div className="chat-reminder-description">
                  {lifecycleDraft === "waiting_customer"
                    ? "Mark this conversation as waiting for the customer. Add a reminder if the team should check back."
                    : "Mark this conversation for internal follow-up. Add a reminder for when it should return to the team."}
                </div>
              </div>
              <div className="chat-header-reminder-controls">
                <ReminderDateTimePicker
                  value={reminderDraft}
                  onChange={setReminderDraft}
                  timezoneLabel={timezoneLabel}
                  disabled={isUpdatingLifecycle}
                />
                <Button
                  variant="default"
                  size="sm"
                  className="chat-primary-btn"
                  onClick={() => handleReminderSave(true)}
                  disabled={isUpdatingLifecycle}
                >
                  Set reminder
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="chat-reminder-clear"
                  onClick={() => handleReminderSave(false)}
                  disabled={isUpdatingLifecycle}
                >
                  {selectedSession?.reminderAt ? "Remove reminder" : "Continue without reminder"}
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
                  <X className="h-3.5 w-3.5" />
                  Cancel
                </Button>
              </div>
              <div className="chat-reminder-timezone">Times use {timezoneLabel}</div>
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
      <div className="flex-1 min-h-0 overflow-y-auto p-6">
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
                <div className="max-w-[78%]">
                  {!isSameSender(message, index, visibleMessages) && (
                    <div className="text-xs font-medium mb-1 flex items-center gap-2 text-muted-foreground">
                      {getMessageSenderLabel(message)}
                      <span>{formatTime(message.timestamp)}</span>
                    </div>
                  )}
                  <div
                    className={`agent-chat-bubble p-3 rounded-lg shadow-sm transition-colors duration-200 ${
                      isUserMessage
                        ? "visitor-message-bubble"
                        : message.sender === "bot"
                        ? "bot-message-bubble"
                        : message.isInternal
                        ? "internal-message-bubble"
                        : "agent-message-bubble"
                    }`}
                  >
                    {message.isInternal && (
                      <div className="internal-message-label">
                        <FileText className="h-3 w-3" />
                        <span>{message.text.trim().toLowerCase().startsWith("chat closed") ? "Chat closed" : "Internal note"}</span>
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
    if (emailData && onReplyEmail) {
      if (isInternalNote) {
        toast({
          title: "Internal notes for email",
          description: "Email note sync is not enabled yet. Switch to Reply to send.",
        });
        return;
      }

      const activeReplyType = replyType || "reply";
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
      onReplyEmail(emailData.id, activeReplyType, finalContent, fromAlias);
      setNewMessage("");
      setReplyType("reply");
    }
  };

  const applyCannedResponse = async (response: { id: string; title: string; content: string }) => {
    try {
      await incrementUsageCount(response.id);
      setNewMessage(response.content);
      setIsMessageEmpty(false);
      setIsCannedPickerOpen(false);
      toast({
        title: "Response Applied",
        description: `"${response.title}" has been inserted`,
      });
    } catch (error) {
      logger.error("Failed to apply canned response", error);
      toast({
        title: "Could not apply response",
        description: "Please try again.",
      });
    }
  };

  const openCannedPicker = (event: { currentTarget: HTMLElement }) => {
    const triggerRect = event.currentTarget.getBoundingClientRect();
    const popupWidth = 360;
    const popupHeight = 420;
    const left = Math.max(12, Math.min(triggerRect.left, window.innerWidth - popupWidth - 12));
    const placeAbove = triggerRect.top > popupHeight + 16;
    const top = placeAbove
      ? triggerRect.top - popupHeight - 8
      : Math.min(window.innerHeight - popupHeight - 12, triggerRect.bottom + 8);

    setCannedPickerPosition({ top, left });
    setIsCannedPickerOpen(true);
  };

  const handleCreateCannedResponse = async (title: string, content: string) => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    try {
      await createCannedResponse(cleanTitle, content?.trim() || cleanTitle);
      await refreshCannedResponses();
      toast({
        title: "Canned response created",
        description: `"${cleanTitle}" is now available.`,
      });
    } catch (error) {
      logger.error("Failed to create canned response", error);
      toast({
        title: "Create failed",
        description: "Could not create canned response.",
      });
    }
  };

  const handleEditCannedResponse = async (response: CannedResponseType) => {
    const nextTitle = window.prompt("Edit canned response title", response.title);
    if (nextTitle === null) return;
    const nextContent = window.prompt("Edit canned response content", response.content);
    if (nextContent === null) return;
    try {
      await updateCannedResponse(response.id, {
        title: nextTitle.trim() || response.title,
        content: nextContent.trim() || response.content,
      });
      await refreshCannedResponses();
      toast({
        title: "Canned response updated",
      });
    } catch (error) {
      logger.error("Failed to edit canned response", error);
      toast({
        title: "Update failed",
        description: "Could not update canned response.",
      });
    }
  };

  const handleDeleteCannedResponse = async (response: CannedResponseType) => {
    const confirmed = window.confirm(`Delete canned response "${response.title}"?`);
    if (!confirmed) return;
    try {
      await deleteCannedResponse(response.id);
      await refreshCannedResponses();
      toast({
        title: "Canned response deleted",
      });
    } catch (error) {
      logger.error("Failed to delete canned response", error);
      toast({
        title: "Delete failed",
        description: "Could not delete canned response.",
      });
    }
  };
  const isConversationResolved = isResolvedStatus(selectedSession?.status);
  const composerMode: "reply" | "note" = isInternalNote ? "note" : "reply";
  const canSubmitChat = !isMessageEmpty && !isConversationResolved && !isUploading;
  const canSubmitEmail = !isMessageEmpty && !isUploading && !isInternalNote;
  const composerActionLabel = isInternalNote ? "Add note" : "Send";

  return (
    <div className="agent-chat-panel flex h-full min-h-0 w-full min-w-0 flex-col">
      {/* Header - Chat or Email */}
      {renderHeader()}
      
      {/* Content - Email or Chat Messages */}
      {isEmail ? (
        renderEmailContent()
      ) : (
        <div className="chat-messages flex-1 min-h-0 overflow-y-auto w-full">
          {renderChatMessages()}
        </div>
      )}
      
      {/* Message input - Show for chat (customer or team), not for email */}
      {!isEmail && selectedSession && (
        <div className="p-6">
          <div
            className={`composer-card relative rounded-lg border overflow-hidden ${isInternalNote ? 'is-internal' : ''} ${isConversationResolved ? 'is-resolved' : ''}`}
            style={{
              backgroundColor: isInternalNote ? 'rgba(246, 195, 86, 0.14)' : 'var(--card)',
              borderColor: isInternalNote ? 'rgba(246, 195, 86, 0.35)' : 'var(--border)'
            }}
          >
            <div className="flex flex-col relative">
              <div className="composer-head composer-head-corner">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="composer-mode-trigger"
                      disabled={isConversationResolved}
                    >
                      {composerMode === "reply" ? (
                        <MessageSquare className="h-4 w-4" />
                      ) : (
                        <FileText className="h-4 w-4" />
                      )}
                      <span>{composerMode === "reply" ? "Reply" : "Note"}</span>
                      <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="bg-muted border-border">
                    <DropdownMenuItem
                      onClick={() => setIsInternalNote(false)}
                      className="composer-mode-item"
                    >
                      <MessageSquare className="h-4 w-4" />
                      <span>Reply</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => setIsInternalNote(true)}
                      className="composer-mode-item"
                    >
                      <FileText className="h-4 w-4" />
                      <span>Note</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              {isConversationResolved && (
                <div className="composer-resolved-banner">
                  This conversation has been resolved.
                </div>
              )}
              <TipTapEditor
                content={newMessage}
                onChange={isConversationResolved ? () => undefined : setNewMessage}
                teammates={teammates}
                mode="chat"
                toolbarVariant="none"
                onSend={isConversationResolved ? undefined : handleSendMessage}
                isInternal={isInternalNote}
	                onFileUpload={handleFileUpload}
	                onContentEmpty={setIsMessageEmpty}
	                cannedResponses={cannedResponses}
	                onCannedResponseSelect={applyCannedResponse}
	                className="w-full chat-composer-editor"
	                style={{ minHeight: '96px', maxHeight: '160px' }}
	              />
              <div
                className="composer-footer flex justify-between items-center px-3 py-2"
                style={{
                  backgroundColor: isInternalNote ? 'rgba(246, 195, 86, 0.14)' : 'transparent'
                }}
              >
                <div className="flex items-center gap-2">
                  {cannedResponses.length > 0 && (
                    <span
                      role="button"
                      tabIndex={0}
                      className="composer-tool-icon"
                      aria-label="Canned responses"
                      onClick={(event) => openCannedPicker(event)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          openCannedPicker(event);
                        }
                      }}
                    >
                      <Zap className="h-4 w-4" />
                    </span>
                  )}
                </div>
                <div className="flex items-center">
                  <button
                    onClick={() => handleSendMessage()}
                    disabled={isMessageEmpty || isConversationResolved || isUploading}
                    className={`send-button flex-shrink-0 ${canSubmitChat ? 'is-ready' : ''}`}
                  >
                    <span className="send-label">{composerActionLabel}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {isEmail && emailData && (
        <div className="p-6 border-t" style={{ borderColor: 'var(--border)' }}>
          <div
            className={`composer-card relative rounded-lg border overflow-hidden ${isInternalNote ? 'is-internal' : ''}`}
            style={{
              backgroundColor: isInternalNote ? 'rgba(246, 195, 86, 0.14)' : 'var(--card)',
              borderColor: isInternalNote ? 'rgba(246, 195, 86, 0.35)' : 'var(--border)'
            }}
          >
            <div className="composer-head">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" className="composer-mode-trigger">
                    {composerMode === "reply" ? (
                      <MessageSquare className="h-4 w-4" />
                    ) : (
                      <FileText className="h-4 w-4" />
                    )}
                    <span>{composerMode === "reply" ? "Reply" : "Note"}</span>
                    <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="bg-muted border-border">
                  <DropdownMenuItem
                    onClick={() => setIsInternalNote(false)}
                    className="composer-mode-item"
                  >
                    <MessageSquare className="h-4 w-4" />
                    <span>Reply</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setIsInternalNote(true)}
                    className="composer-mode-item"
                  >
                    <FileText className="h-4 w-4" />
                    <span>Note</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
                <span>From:</span>
                {aliasOptions.length > 0 ? (
                  <Select value={selectedAlias || emailSettings.defaultAlias || aliasOptions[0]} onValueChange={setSelectedAlias}>
                    <SelectTrigger className="h-7 min-w-[180px] border-border bg-muted/40 text-xs text-foreground">
                      <SelectValue placeholder="Select from address" />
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
                  <span>
                    {displayFromName} &lt;
                    {emailData.sourceMailboxAddress || emailData.mailboxAddress || emailData.to?.[0]?.email || "Connected inbox"}
                    &gt;
                  </span>
                )}
              </div>
            </div>

            <div className="p-3">
              <TipTapEditor
                content={newMessage}
                onChange={setNewMessage}
                teammates={teammates}
                mode="email"
                toolbarVariant="none"
                onSend={(content) => handleEmailReplySubmit(content || newMessage)}
                onEscape={() => {
                  setNewMessage("");
                }}
                onContentEmpty={setIsMessageEmpty}
                className="w-full"
                style={{ minHeight: '120px', maxHeight: '220px' }}
              />
              <div className="composer-footer mt-2 flex items-center justify-between px-1 py-1">
                <div className="flex items-center gap-2">
                  {cannedResponses.length > 0 && (
                    <span
                      role="button"
                      tabIndex={0}
                      className="composer-tool-icon"
                      aria-label="Canned responses"
                      onClick={(event) => openCannedPicker(event)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          openCannedPicker(event);
                        }
                      }}
                    >
                      <Zap className="h-4 w-4" />
                    </span>
                  )}
                  {isInternalNote && (
                    <span className="text-xs text-muted-foreground">
                      Email note sync is not enabled yet.
                    </span>
                  )}
                </div>
                <button
                  onClick={() => handleEmailReplySubmit(newMessage)}
                  disabled={isMessageEmpty || isUploading || isInternalNote}
                  className={`send-button flex-shrink-0 ${canSubmitEmail ? 'is-ready' : ''}`}
                >
                  <span className="send-label">{composerActionLabel}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <SlashCommands
        isOpen={isCannedPickerOpen}
        onClose={() => setIsCannedPickerOpen(false)}
        onSelectResponse={(response) => {
          void applyCannedResponse(response);
        }}
        cannedResponses={cannedResponses}
        onCreateNew={(title, content) => {
          void handleCreateCannedResponse(title, content);
        }}
        onEditResponse={(response) => {
          void handleEditCannedResponse(response as CannedResponseType);
        }}
        onDeleteResponse={(response) => {
          void handleDeleteCannedResponse(response as CannedResponseType);
        }}
        position={cannedPickerPosition}
      />
    </div>
  );
});
