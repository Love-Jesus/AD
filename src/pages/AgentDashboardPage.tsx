import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom"; // Import useParams and useNavigate
import { useUnifiedConversations, type UnifiedConversation } from "@/hooks/useUnifiedConversations";
import { EmailPanel } from "@/components/email/EmailPanel";
import { InboxMenu } from "@/components/agent-dashboard/InboxMenu";
import { logger } from "@/utils/logger";
import {
  AgentSession,
  AgentMessage,
  getAgentSessions,
  getAgentSessionMessages,
  sendAgentMessage,
  listenToSessionMessages,
  listenToAgentTyping,
  endAgentSession,
  reopenChatSession,
  assignChatSession,
  submitAgentTransitionRequest,
} from "@/services/agentHandover";
import { EmailType, EmailData } from "@/services/microsoftMail";
import type { DocumentData, QueryDocumentSnapshot } from "firebase/firestore";
import { ConversationsList } from "@/components/agent-dashboard/ConversationsList";
import { BookOpen, Bot, Code, MessageSquare, Paintbrush, Workflow } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { AgentChatPanel } from "@/components/agent-dashboard/AgentChatPanel";
import { Toaster } from "@/components/ui/use-toast";
import { Button } from "@/components/ui/button";
import { setupPresenceCleanup } from "@/services/presenceService";
import { CustomerPanel } from "@/components/agent-dashboard/CustomerPanel";
import { updateAgentSession } from "@/services/agentHandover";
import { useTeamContext } from "@/hooks/useTeamContext";
// BETA: SearchBar import disabled for beta version
// import { SearchBar } from "@/components/search/SearchBar"; // Import SearchBar
import { doc, getFirestore, collection, getDocs, getDoc, query, where, onSnapshot, orderBy, limit, serverTimestamp } from "firebase/firestore"; // Import Firestore functions
import { db, auth } from "@/lib/firebase"; // Import db and auth from firebase config
import { TrialCountdown } from "@/components/trial/trial-countdown"; // Import trial countdown
import { getCurrentUserId } from "@/services/permissions";
import { isTeamAdmin } from "@/services/teamMembers";
import { updateTeam } from "@/services/teams";
import { getAIEntitlement } from "@/services/entitlements";
import { createTrialSubscription } from "@/services/stripe";
import { mapEmailSendError, toUserFacingEmailSendMessage } from "@/services/email-error-map";
import { fetchConversationsPage, fetchConversationBySessionId, mapConversationToSession } from "@/services/conversations";
import {
  filterMentionsSessions,
  filterAIInboxSessions,
  filterAIRoutedSessions,
  filterAIAbandonedSessions,
  isSnoozed,
  loadMessagesForMentions
} from "@/utils/inboxFilters";
import { getPlanById, PlanId } from "@/types/subscription";
import { normalizeConversationStatus, normalizeOwnerType } from "@/lib/conversationLifecycle";
import { ensureTeamAuthMirror } from "@/services/teamAuthMirror";
import { launchFlags } from "@/config/launch-flags";
import "./AgentDashboardPage.css"; // Import the new CSS file

const fontStack = "\"Sora\", \"Space Grotesk\", \"IBM Plex Sans\", \"Helvetica Neue\", \"Segoe UI\", sans-serif";

const isActiveTeamMemberStatus = (status?: string) => {
  if (!status) return true;
  return status !== "removed" && status !== "invited";
};

type LifecycleStatus = 'open' | 'waiting_customer' | 'waiting_internal' | 'closed';

const DEFAULT_INBOX_SECTION = "inbox";
const STATIC_INBOX_SECTIONS = new Set([
  "inbox",
  "all",
  "unassigned",
  "mentions",
  "snoozed",
  "closed"
]);
const AI_INBOX_SECTIONS = new Set(["ai-active", "ai-routed", "ai-resolved"]);

type InboxSectionValidationReason = "stale_team_inbox" | "ai_disabled" | "unknown_section";
type InboxSectionValidationResult = {
  section: string;
  reason?: InboxSectionValidationReason;
  staleTeamInboxId?: string;
};

const parseTeamInboxSectionId = (section: string): string | null => {
  if (!section.startsWith("team-inbox:")) return null;
  const inboxId = section.slice("team-inbox:".length).trim();
  return inboxId || null;
};

const resolveInboxSection = (
  requestedSection: string | null | undefined,
  options: {
    validTeamInboxIds: Set<string>;
    aiEnabled: boolean;
    defaultSection?: string;
  }
): InboxSectionValidationResult => {
  const defaultSection = options.defaultSection || DEFAULT_INBOX_SECTION;
  const raw = (requestedSection || "").trim();
  if (!raw) return { section: defaultSection };
  const normalized =
    raw === "email" || raw === "messenger"
      ? "all"
      : raw === "ai-inbox"
      ? "ai-active"
      : raw === "ai-abandoned"
      ? "ai-resolved"
      : raw;

  const teamInboxId = parseTeamInboxSectionId(normalized);
  if (teamInboxId) {
    if (options.validTeamInboxIds.has(teamInboxId)) {
      return { section: `team-inbox:${teamInboxId}` };
    }
    return { section: defaultSection, reason: "stale_team_inbox", staleTeamInboxId: teamInboxId };
  }

  if (AI_INBOX_SECTIONS.has(normalized)) {
    if (options.aiEnabled) return { section: normalized };
    return { section: defaultSection, reason: "ai_disabled" };
  }

  if (STATIC_INBOX_SECTIONS.has(normalized)) {
    return { section: normalized };
  }

  return { section: defaultSection, reason: "unknown_section" };
};

const getInboxSectionLabel = (section: string) => {
  if (section === "inbox") return "My inbox";
  if (section === "all") return "All messages";
  if (section === "unassigned") return "Unassigned";
  if (section === "mentions") return "Mentions";
  if (section === "snoozed") return "Snoozed";
  if (section === "closed") return "Resolved";
  if (section === "ai-active") return "Active AI Chats";
  if (section === "ai-routed") return "Routed by AI";
  if (section === "ai-resolved") return "Resolved by AI";
  return "My inbox";
};

const isEmailBackedSession = (session: AgentSession | null | undefined): boolean => {
  if (!session) return false;
  return Boolean(
    session.channelType === "email" ||
      session.sourceMailboxId ||
      session.sourceMailboxAddress ||
      session.sourceMailboxType ||
      session.sourceTeamInboxId ||
      session.mailboxId ||
      session.mailboxAddress ||
      session.mailboxDisplayName ||
      session.teamInboxId ||
      session.ownershipModeAtIngest === "team_inbox" ||
      session.ownershipModeAtIngest === "team_visible" ||
      session.ownershipModeAtIngest === "personal_only"
  );
};

const getSessionSortTime = (session: AgentSession): number =>
  session.lastMessageTimestamp || session.lastActivityAt || session.createdAt || 0;

type RawSessionMessage = {
  text?: string;
  timestamp?: number;
  isInternal?: boolean;
  isTriggerMessage?: boolean;
  triggerType?: string;
  isGreeting?: boolean;
  isProactive?: boolean;
};

type RawSessionWithMessages = Partial<AgentSession> & {
  messages?: Record<string, RawSessionMessage>;
};

const getLatestPreviewFromRawSession = (
  session: RawSessionWithMessages | null | undefined
): { text?: string; timestamp?: number } => {
  const messages = session?.messages;
  if (!messages || typeof messages !== "object") return {};

  let latest: RawSessionMessage | null = null;
  for (const message of Object.values(messages)) {
    if (!message || typeof message !== "object") continue;
    const text = (message.text || "").trim();
    if (!text) continue;
    if (message.isInternal) continue;
    if (message.isTriggerMessage || message.triggerType || message.isGreeting || message.isProactive) continue;

    if (!latest || (message.timestamp || 0) > (latest.timestamp || 0)) {
      latest = message;
    }
  }

  if (!latest) return {};
  return {
    text: (latest.text || "").trim() || undefined,
    timestamp: latest.timestamp
  };
};

const getLatestPreviewFromLoadedMessages = (
  messages: AgentMessage[]
): { text?: string; timestamp?: number } => {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index] as AgentMessage & {
      isTriggerMessage?: boolean;
      triggerType?: string;
      isGreeting?: boolean;
      isProactive?: boolean;
    };
    const text = (message.text || "").trim();
    if (!text) continue;
    if (message.isInternal) continue;
    if (message.isTriggerMessage || message.triggerType || message.isGreeting || message.isProactive) continue;
    return { text, timestamp: message.timestamp };
  }
  return {};
};

const getConversationDedupKey = (session: AgentSession): string | null => {
  const canonical = (session.canonicalConversationId || '').trim();
  if (canonical) return `canonical:${canonical}`;
  const conversation = (session.conversationId || '').trim();
  if (conversation) return `conversation:${conversation}`;
  return null;
};

const mergeSessionData = (existing: AgentSession, incoming: AgentSession): AgentSession => {
  const existingPreview = getLatestPreviewFromRawSession(existing as RawSessionWithMessages);
  const incomingPreview = getLatestPreviewFromRawSession(incoming as RawSessionWithMessages);
  const existingWidgetId = (existing.widgetId || '').trim();
  const incomingWidgetId = (incoming.widgetId || '').trim();
  const existingSortTime = getSessionSortTime(existing);
  const incomingSortTime = getSessionSortTime(incoming);
  const existingOwnershipUpdatedAt =
    existing.ownershipUpdatedAt || existing.assignedAt || existing.agentConnectedAt || 0;
  const incomingOwnershipUpdatedAt =
    incoming.ownershipUpdatedAt || incoming.assignedAt || incoming.agentConnectedAt || 0;
  const ownershipPrimary =
    incomingOwnershipUpdatedAt >= existingOwnershipUpdatedAt ? incoming : existing;
  const ownershipSecondary =
    ownershipPrimary === incoming ? existing : incoming;
  const existingStatusUpdatedAt =
    existing.statusUpdatedAt || existing.statusChangedAt || existing.lastActivityAt || existingSortTime || 0;
  const incomingStatusUpdatedAt =
    incoming.statusUpdatedAt || incoming.statusChangedAt || incoming.lastActivityAt || incomingSortTime || 0;
  const statusPrimary =
    incomingStatusUpdatedAt >= existingStatusUpdatedAt ? incoming : existing;
  const statusSecondary =
    statusPrimary === incoming ? existing : incoming;
  const widgetId =
    existingWidgetId && incomingWidgetId && existingWidgetId !== incomingWidgetId
      ? (incomingSortTime >= existingSortTime ? incomingWidgetId : existingWidgetId)
      : incomingWidgetId || existingWidgetId;

  const existingLastMessageAt = existing.lastMessageTimestamp || existingPreview.timestamp || 0;
  const incomingLastMessageAt = incoming.lastMessageTimestamp || incomingPreview.timestamp || 0;
  const existingLastActivityAt = existing.lastActivityAt || existingLastMessageAt || 0;
  const incomingLastActivityAt = incoming.lastActivityAt || incomingLastMessageAt || 0;
  const resolvedLastMessageText =
    incoming.lastMessageText ||
    incomingPreview.text ||
    existing.lastMessageText ||
    existingPreview.text;

  return {
    ...existing,
    ...incoming,
    widgetId,
    teamId: incoming.teamId || existing.teamId,
    status: statusPrimary.status || statusSecondary.status || incoming.status || existing.status,
    lifecycleStatus:
      statusPrimary.lifecycleStatus ||
      statusSecondary.lifecycleStatus ||
      incoming.lifecycleStatus ||
      existing.lifecycleStatus,
    statusUpdatedAt: Math.max(existingStatusUpdatedAt, incomingStatusUpdatedAt) || undefined,
    statusChangedAt:
      (statusPrimary.statusChangedAt || statusSecondary.statusChangedAt || incoming.statusChangedAt || existing.statusChangedAt),
    statusChangedBy:
      statusPrimary.statusChangedBy ||
      statusSecondary.statusChangedBy ||
      incoming.statusChangedBy ||
      existing.statusChangedBy,
    ownerType:
      ownershipPrimary.ownerType || ownershipSecondary.ownerType || incoming.ownerType || existing.ownerType,
    ownerId:
      ownershipPrimary.ownerId !== undefined
        ? ownershipPrimary.ownerId
        : ownershipSecondary.ownerId !== undefined
        ? ownershipSecondary.ownerId
        : incoming.ownerId !== undefined
        ? incoming.ownerId
        : existing.ownerId,
    handoverState:
      ownershipPrimary.handoverState ||
      ownershipSecondary.handoverState ||
      incoming.handoverState ||
      existing.handoverState,
    ownershipUpdatedAt: Math.max(existingOwnershipUpdatedAt, incomingOwnershipUpdatedAt) || undefined,
    assignmentPending:
      ownershipPrimary.assignmentPending !== undefined
        ? ownershipPrimary.assignmentPending
        : ownershipSecondary.assignmentPending !== undefined
        ? ownershipSecondary.assignmentPending
        : incoming.assignmentPending !== undefined
        ? incoming.assignmentPending
        : existing.assignmentPending,
    assignedUserId:
      ownershipPrimary.assignedUserId !== undefined
        ? ownershipPrimary.assignedUserId
        : ownershipSecondary.assignedUserId !== undefined
        ? ownershipSecondary.assignedUserId
        : incoming.assignedUserId !== undefined
        ? incoming.assignedUserId
        : existing.assignedUserId,
    assignedBy:
      ownershipPrimary.assignedBy ||
      ownershipSecondary.assignedBy ||
      incoming.assignedBy ||
      existing.assignedBy,
    assignedByName:
      ownershipPrimary.assignedByName ||
      ownershipSecondary.assignedByName ||
      incoming.assignedByName ||
      existing.assignedByName,
    assignmentReason:
      ownershipPrimary.assignmentReason ||
      ownershipSecondary.assignmentReason ||
      incoming.assignmentReason ||
      existing.assignmentReason,
    assignedAt:
      Math.max(existing.assignedAt || 0, incoming.assignedAt || 0) || undefined,
    agentId:
      ownershipPrimary.agentId !== undefined
        ? ownershipPrimary.agentId
        : ownershipSecondary.agentId !== undefined
        ? ownershipSecondary.agentId
        : incoming.agentId !== undefined
        ? incoming.agentId
        : existing.agentId,
    agentName:
      ownershipPrimary.agentName ||
      ownershipSecondary.agentName ||
      incoming.agentName ||
      existing.agentName,
    agentAvatarUrl:
      ownershipPrimary.agentAvatarUrl ||
      ownershipSecondary.agentAvatarUrl ||
      incoming.agentAvatarUrl ||
      existing.agentAvatarUrl,
    agentDepartment:
      ownershipPrimary.agentDepartment ||
      ownershipSecondary.agentDepartment ||
      incoming.agentDepartment ||
      existing.agentDepartment,
    agentConnectedAt:
      Math.max(existing.agentConnectedAt || 0, incoming.agentConnectedAt || 0) || undefined,
    conversationId: incoming.conversationId || existing.conversationId,
    canonicalConversationId: incoming.canonicalConversationId || existing.canonicalConversationId,
    mergedIntoConversationId: incoming.mergedIntoConversationId || existing.mergedIntoConversationId,
    lastMessageTimestamp: Math.max(existingLastMessageAt, incomingLastMessageAt) || undefined,
    lastActivityAt: Math.max(existingLastActivityAt, incomingLastActivityAt) || undefined,
    lastMessageText: resolvedLastMessageText,
    visitor: {
      ...(existing.visitor || {}),
      ...(incoming.visitor || {})
    }
  };
};

const pickPreferredSession = (a: AgentSession, b: AgentSession): AgentSession => {
  const timeA = getSessionSortTime(a);
  const timeB = getSessionSortTime(b);
  if (timeA !== timeB) {
    return timeA >= timeB ? a : b;
  }

  const score = (session: AgentSession) => {
    let total = 0;
    if ((session.lastMessageText || '').trim().length > 0) total += 4;
    if ((session.widgetId || '').trim().length > 0) total += 2;
    if ((session.lastMessageTimestamp || 0) > 0) total += 1;
    return total;
  };

  const scoreA = score(a);
  const scoreB = score(b);
  if (scoreA !== scoreB) {
    return scoreA > scoreB ? a : b;
  }

  return a;
};

const dedupeSessionsByConversation = (sessions: AgentSession[]): AgentSession[] => {
  const byId = new Map<string, AgentSession>();

  sessions.forEach((session) => {
    const existing = byId.get(session.id);
    if (!existing) {
      byId.set(session.id, session);
      return;
    }
    byId.set(session.id, mergeSessionData(existing, session));
  });

  const byConversationKey = new Map<string, string>();
  for (const [sessionId, session] of byId.entries()) {
    const dedupKey = getConversationDedupKey(session);
    if (!dedupKey) continue;

    const existingId = byConversationKey.get(dedupKey);
    if (!existingId || existingId === sessionId) {
      byConversationKey.set(dedupKey, sessionId);
      continue;
    }

    const existingSession = byId.get(existingId);
    if (!existingSession) {
      byConversationKey.set(dedupKey, sessionId);
      continue;
    }

    const preferred = pickPreferredSession(existingSession, session);
    const secondary = preferred.id === existingSession.id ? session : existingSession;
    byId.set(preferred.id, mergeSessionData(preferred, secondary));
    byId.delete(secondary.id);
    byConversationKey.set(dedupKey, preferred.id);
  }

  return Array.from(byId.values()).sort((a, b) => getSessionSortTime(b) - getSessionSortTime(a));
};

const mergeSessionRecords = (
  conversationSessions: AgentSession[],
  fallbackSessions: AgentSession[]
): AgentSession[] => {
  const mergedById = new Map<string, AgentSession>();

  fallbackSessions.forEach((session) => {
    mergedById.set(session.id, session);
  });

  conversationSessions.forEach((session) => {
    const existing = mergedById.get(session.id);
    if (!existing) {
      mergedById.set(session.id, session);
      return;
    }

    mergedById.set(session.id, mergeSessionData(existing, session));
  });

  return dedupeSessionsByConversation(Array.from(mergedById.values()));
};

export default function AgentDashboardPage() {
  // Get URL parameters
  const { teamId: urlTeamId, "*": inboxWildcardPath } = useParams<{ teamId: string; "*": string }>();
  const urlSessionId = useMemo(() => {
    const rawPath = (inboxWildcardPath || "").replace(/^\/+|\/+$/g, "");
    if (!rawPath) return "";
    const [segment, sessionId] = rawPath.split("/");
    if (segment === "conversation" && sessionId) {
      return sessionId;
    }
    return "";
  }, [inboxWildcardPath]);
  const navigate = useNavigate();
  const location = useLocation();

  // State - Separate all sessions from filtered sessions
  const [allSessions, setAllSessions] = useState<AgentSession[]>([]);
  const [selectedSession, setSelectedSession] = useState<AgentSession | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string>("");
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [, setLoadingMessages] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeInboxSection, setActiveInboxSection] = useState<string>(DEFAULT_INBOX_SECTION);
  const [hasMoreSessions, setHasMoreSessions] = useState(true);
  const [isLoadingMoreSessions, setIsLoadingMoreSessions] = useState(false);
  const [sessionsCursor, setSessionsCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [isBillingAdmin, setIsBillingAdmin] = useState(false);
  const [activeView] = useState<"chat" | "email" | "unified">("unified");
  const unifiedConversations = useUnifiedConversations();
  const [visitorTyping, setVisitorTyping] = useState(false);
  const [unreadCount, setUnreadCount] = useState<Record<string, number>>({});
  const [isCustomerPanelCollapsed, setIsCustomerPanelCollapsed] = useState(false);
  const [teammates, setTeammates] = useState<Array<{userId: string, name: string, avatar: string, online: boolean}>>([]);
  const [loadedMessages, setLoadedMessages] = useState<Record<string, AgentMessage[]>>({});
  const [widgetAIConfig, setWidgetAIConfig] = useState<Record<string, boolean>>({});
  const [aiConfigLoaded, setAiConfigLoaded] = useState(false);
  const [teamData, setTeamData] = useState<any | null>(null);
  const [teamDataLoaded, setTeamDataLoaded] = useState(false);
  const [gateIntent, setGateIntent] = useState<"agent_send" | "go_live" | null>(null);
  // State to track sort direction for the list
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  // Search state
  const [searchQuery, setSearchQuery] = useState("");

  // Time period filter state
  const [timePeriodFilter, setTimePeriodFilter] = useState<"all" | "recent" | "today" | "yesterday" | "month" | "older">("all");

  // Bulk action handlers
  const handleBulkClose = useCallback(async (sessionIds: string[]) => {
    try {
      // For each session, determine if it should be closed or reopened based on current status
      for (const sessionId of sessionIds) {
        const session = allSessions.find(s => s.id === sessionId);
        if (session) {
          if (normalizeConversationStatus(session.status) === 'resolved') {
            // Reopen the session
            await reopenChatSession(session.widgetId, session.id);
          } else {
            // Close the session
            await endAgentSession(session.widgetId, session.id);
          }
        }
      }
      toast({
        title: "Bulk Action Completed",
        description: `Processed ${sessionIds.length} conversations`,
      });
    } catch (error) {
      console.error("Bulk close error:", error);
      toast({
        title: "Error",
        description: "Failed to process bulk action",
      });
    }
  }, [allSessions]);

  const handleBulkAssign = useCallback(async (sessionIds: string[], agentId: string) => {
    try {
      for (const sessionId of sessionIds) {
        const session = allSessions.find(s => s.id === sessionId);
        if (session) {
          await assignChatSession(
            session.widgetId,
            session.id,
            agentId,
            'bulk_assign',
            'bulk_assign',
            undefined,
            { conversationId: session.conversationId || session.canonicalConversationId || session.id }
          );
        }
      }
      toast({
        title: "Bulk Assign Completed",
        description: `Assigned ${sessionIds.length} conversations`,
      });
    } catch (error) {
      console.error("Bulk assign error:", error);
      toast({
        title: "Error",
        description: "Failed to assign conversations",
      });
    }
  }, [allSessions]);

  // Toggle sort direction
  const toggleSortDirection = useCallback(() => {
    setSortDirection(prev => prev === "asc" ? "desc" : "asc");
  }, []);

  // Refs
  const selectedSessionRef = useRef<AgentSession | null>(null);
  const urlSessionLookupAttemptRef = useRef<string | null>(null);
  const loadSessionsRef = useRef<(reset?: boolean) => Promise<void>>(async () => {});
  const loadTeammatesRef = useRef<() => Promise<void>>(async () => {});

  // Team handling with proper context
  const teamContext = useTeamContext();
  const switchTeam = teamContext.switchTeam;

  useEffect(() => {
    if (!teamContext.isInitialized || !teamContext.currentTeamId) return;
    setTeamDataLoaded(false);
    const teamRef = doc(db, "teams", teamContext.currentTeamId);
    const unsubscribe = onSnapshot(teamRef, (snap) => {
      setTeamData(snap.exists() ? snap.data() : null);
      setTeamDataLoaded(true);
    });
    return () => unsubscribe();
  }, [teamContext.isInitialized, teamContext.currentTeamId]);

  useEffect(() => {
    if (!teamContext.isInitialized || !teamContext.currentTeamId) return;
    const userId = getCurrentUserId();
    if (!userId) return;
    isTeamAdmin(userId, teamContext.currentTeamId)
      .then(setIsBillingAdmin)
      .catch(() => setIsBillingAdmin(false));
  }, [teamContext.isInitialized, teamContext.currentTeamId]);
  const teamId = teamContext.currentTeamId;
  const sessionPageSize = 50;
  const mentionsPrefetchLimit = 25;
  const mentionsPrefetchIntervalMs = 60_000;
  const mentionsFocusedPrefetchIntervalMs = 15_000;
  const searchMessagePrefetchLimit = 20;
  const searchMessagePrefetchDebounceMs = 250;
  const hasAnyTeamSessions = useMemo(() => {
    if (!allSessions.length) return false;
    if (!teamId) return allSessions.length > 0;
    return allSessions.some(session => session.teamId === teamId);
  }, [allSessions, teamId]);
  const showRevenueOnboarding = useMemo(() => {
    if (loading) return false;
    return !hasAnyTeamSessions;
  }, [hasAnyTeamSessions, loading]);
  const teamInboxNameById = useMemo(() => {
    if (!Array.isArray(teamData?.teamInboxes)) return {};
    const entries = teamData.teamInboxes
      .filter((inbox: any) => inbox?.id && inbox?.status !== "invalid")
      .map((inbox: any) => [inbox.id, inbox.name || "Team Inbox"] as const);
    return Object.fromEntries(entries);
  }, [teamData?.teamInboxes]);

  const setupActions = useMemo(() => {
    const actions = [
      {
        title: "Configure your Widget",
        description: "Control how conversations start — branding, availability, routing, and first responder (human or AI).",
        cta: "Configure Widget",
        icon: Paintbrush,
        onClick: () => navigate("/create-widget"),
      },
      {
        title: "Create your AI Agent",
        description: "Train your AI to qualify leads, answer questions, and support customers 24/7.",
        cta: "Create AI Agent",
        icon: Bot,
        onClick: () => navigate("/create-agent"),
      },
      {
        title: "Publish your Help Center",
        description: "Create articles your customers can browse — and power your AI agent with structured knowledge.",
        cta: "Manage Help Center",
        icon: BookOpen,
        onClick: () => navigate("/settings?section=help-center"),
      },
    ];

    if (launchFlags.workflows && launchFlags.advancedAutomations) {
      actions.push({
        title: "Automate with Rules",
        description: "Route, assign, and trigger actions automatically to respond in real time.",
        cta: "Create Rule",
        icon: Workflow,
        onClick: () => navigate("/settings?section=workflows"),
      });
    }

    return actions;
  }, [navigate]);
  const primarySetupActions = useMemo(() => setupActions.slice(0, 4), [setupActions]);
  const showEmptyState = activeView !== "email"
    && !selectedSession
    && !unifiedConversations.selectedConversation;

  useEffect(() => {
    selectedSessionRef.current = selectedSession;
  }, [selectedSession, teamData, isBillingAdmin, teamId]);

  useEffect(() => {
    const nextActiveSessionId = urlSessionId || selectedSession?.id || "";
    setActiveSessionId((prev) => (prev === nextActiveSessionId ? prev : nextActiveSessionId));
  }, [urlSessionId, selectedSession?.id]);

  const { canUseAI: aiEntitled, billingBlocked } = getAIEntitlement(teamData);

  const aiSectionsEnabled = useMemo(() => {
    if (!aiEntitled) return false;
    if (!aiConfigLoaded) return true;
    return true;
  }, [aiConfigLoaded, aiEntitled]);
  const validTeamInboxIds = useMemo(
    () => new Set(Object.keys(teamInboxNameById)),
    [teamInboxNameById]
  );
  const sectionWarningKeyRef = useRef<string | null>(null);

  const requestedInboxSectionFromUrl = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get("section");
  }, [location.search]);

  const updateSectionSearchParam = useCallback(
    (nextSection: string, replace = true) => {
      const params = new URLSearchParams(location.search);
      if (params.get("section") === nextSection) return;
      params.set("section", nextSection);
      const nextSearch = params.toString();
      navigate(
        {
          pathname: location.pathname,
          search: nextSearch ? `?${nextSearch}` : ""
        },
        { replace }
      );
    },
    [location.pathname, location.search, navigate]
  );

  const notifySectionCorrection = useCallback(
    (resolved: InboxSectionValidationResult, requestedSection?: string | null) => {
      if (!resolved.reason) return;
      const warningKey = `${teamId || "none"}:${resolved.reason}:${requestedSection || ""}:${resolved.section}`;
      if (sectionWarningKeyRef.current === warningKey) return;
      sectionWarningKeyRef.current = warningKey;

      if (resolved.reason === "stale_team_inbox") {
        toast({
          title: "Team inbox unavailable",
          description: `That Team Inbox no longer exists or is disabled. Switched to ${getInboxSectionLabel(resolved.section)}.`
        });
        return;
      }

      if (resolved.reason === "ai_disabled") {
        toast({
          title: "Inbox view unavailable",
          description: `AI inbox views are disabled for this workspace. Switched to ${getInboxSectionLabel(resolved.section)}.`
        });
        return;
      }

      toast({
        title: "Inbox view unavailable",
        description: `That inbox view is not valid. Switched to ${getInboxSectionLabel(resolved.section)}.`
      });
    },
    [teamId]
  );

  const handleSectionChange = useCallback(
    (requestedSection: string) => {
      const resolved = resolveInboxSection(requestedSection, {
        validTeamInboxIds,
        aiEnabled: aiSectionsEnabled,
        defaultSection: DEFAULT_INBOX_SECTION
      });
      setActiveInboxSection(resolved.section);
      updateSectionSearchParam(resolved.section, false);
      notifySectionCorrection(resolved, requestedSection);
    },
    [aiSectionsEnabled, notifySectionCorrection, updateSectionSearchParam, validTeamInboxIds]
  );

  const showTrialGate = useMemo(() => {
    if (!teamData) return false;
    const status = teamData.subscriptionStatus;
    if (status === "active" || status === "trialing") return false;
    return Boolean(teamData.trialGateTriggeredAt) || gateIntent !== null;
  }, [teamData, gateIntent]);

  const derivedUnreadCount = useMemo(() => {
    const result: Record<string, number> = {};
    allSessions.forEach((session) => {
      const canonicalStatus = normalizeConversationStatus(session.status);
      const isClosedSession = canonicalStatus === 'resolved';
      if (isClosedSession) return;
      const sender = String(session.lastMessageSender || '').toLowerCase();
      const hasUnreadSignal =
        canonicalStatus === 'waiting_on_team' ||
        canonicalStatus === 'waiting_on_customer' ||
        sender === 'visitor' ||
        sender === 'user';
      if (hasUnreadSignal) {
        result[session.id] = 1;
      }
    });
    if (selectedSession?.id) {
      result[selectedSession.id] = 0;
    }
    return result;
  }, [allSessions, selectedSession?.id]);

  const effectiveUnreadCount = useMemo(
    () => ({ ...derivedUnreadCount, ...unreadCount }),
    [derivedUnreadCount, unreadCount]
  );
  const selectedSessionForListeners = useMemo(() => {
    if (!selectedSession?.id) return null;
    const fromAllSessions = allSessions.find((session) => session.id === selectedSession.id);
    if (!fromAllSessions) return selectedSession;
    return mergeSessionData(fromAllSessions, selectedSession);
  }, [allSessions, selectedSession]);
  const selectedSessionIdForListeners = selectedSessionForListeners?.id || "";
  const selectedSessionWidgetIdForListeners = selectedSessionForListeners?.widgetId || "";
  const selectedSessionChannelTypeForListeners = selectedSessionForListeners?.channelType || "";
  const selectedSessionTeamIdForListeners = selectedSessionForListeners?.teamId || "";
  const selectedSessionIsEmailBacked = isEmailBackedSession(selectedSessionForListeners);

  useEffect(() => {
    const status = teamData?.subscriptionStatus;
    if (status === "active" || status === "trialing") {
      setGateIntent(null);
    }
  }, [teamData?.subscriptionStatus]);

  const trialPlanName = useMemo(() => {
    if (!teamData?.planType) return undefined;
    const plan = getPlanById(teamData.planType as PlanId);
    return plan?.name;
  }, [teamData]);

  const trialEndTimestamp = teamData?.subscriptionStatus === "trialing" ? teamData.trialEnd : null;


  useEffect(() => {
    if (!teamContext.isInitialized || !teamContext.currentTeamId) return;

    void ensureTeamAuthMirror(teamContext.currentTeamId)
      .then((result) => {
        if (result?.ok) {
          logger.info("team_auth mirror ensured for dashboard access", {
            teamId: teamContext.currentTeamId,
            mirroredTeams: result.mirroredTeams
          });
        }
      })
      .catch(() => {
        // handled in service
      });

    const preferredSection = requestedInboxSectionFromUrl || activeInboxSection || DEFAULT_INBOX_SECTION;
    const waitingForTeamInboxData = parseTeamInboxSectionId(preferredSection) !== null && !teamDataLoaded;
    if (waitingForTeamInboxData) return;

    const resolved = resolveInboxSection(preferredSection, {
      validTeamInboxIds,
      aiEnabled: aiSectionsEnabled,
      defaultSection: DEFAULT_INBOX_SECTION
    });

    if (!resolved.reason) {
      sectionWarningKeyRef.current = null;
    }

    if (activeInboxSection !== resolved.section) {
      setActiveInboxSection(resolved.section);
    }

    if (requestedInboxSectionFromUrl && requestedInboxSectionFromUrl !== resolved.section) {
      updateSectionSearchParam(resolved.section, true);
    }

    notifySectionCorrection(resolved, preferredSection);
  }, [
    activeInboxSection,
    aiSectionsEnabled,
    notifySectionCorrection,
    requestedInboxSectionFromUrl,
    teamContext.currentTeamId,
    teamContext.isInitialized,
    teamDataLoaded,
    updateSectionSearchParam,
    validTeamInboxIds
  ]);

  // Derive filtered sessions from all sessions based on activeInboxSection
  const sessions = useMemo(() => {
    const userId = getCurrentUserId();
    const currentTeamId = teamContext.currentTeamId;
    const normalizeMailbox = (value?: string | null) => (value || "").trim().toLowerCase();
    
    if (!userId || !currentTeamId) {
      return [];
    }
    
    let filteredByInboxSection: AgentSession[] = [];
    const sessionsInTeam = allSessions.filter(session => session.teamId === currentTeamId);
    const aiExcludedFromHumanViewsIds = new Set([
      ...filterAIInboxSessions(sessionsInTeam, widgetAIConfig),
      ...filterAIAbandonedSessions(sessionsInTeam, widgetAIConfig),
    ].map(session => session.id));
    const isClosed = (session: AgentSession) =>
      normalizeConversationStatus(session.status) === 'resolved';
    const isSnoozedSession = (session: AgentSession) => isSnoozed(session);
    const isAssignmentPending = (session: AgentSession) =>
      session.assignmentPending === true &&
      normalizeOwnerType({
        ownerType: session.ownerType,
        ownerId: session.ownerId,
        agentId: session.agentId,
        assignedUserId: session.assignedUserId,
        status: session.status,
        allowAIAtCreation: session.allowAIAtCreation,
        modeAtCreation: session.modeAtCreation
      }) === 'agent';
    const isAssignedToMe = (session: AgentSession) =>
      normalizeOwnerType({
        ownerType: session.ownerType,
        ownerId: session.ownerId,
        agentId: session.agentId,
        assignedUserId: session.assignedUserId,
        status: session.status,
        allowAIAtCreation: session.allowAIAtCreation,
        modeAtCreation: session.modeAtCreation
      }) === 'agent' &&
      (session.ownerId === userId || session.agentId === userId || session.assignedUserId === userId);
    const needsAgent = (session: AgentSession) => {
      const canonicalStatus = normalizeConversationStatus(session.status);
      if (canonicalStatus === 'resolved') return false;
      return (
        normalizeOwnerType({
          ownerType: session.ownerType,
          ownerId: session.ownerId,
          agentId: session.agentId,
          assignedUserId: session.assignedUserId,
          status: session.status,
          allowAIAtCreation: session.allowAIAtCreation,
          modeAtCreation: session.modeAtCreation
        }) === 'queue' &&
        (canonicalStatus === 'open' || canonicalStatus === 'waiting_on_team')
      );
    };
    const isActionable = (session: AgentSession) =>
      (needsAgent(session) ||
        isAssignedToMe(session) ||
        normalizeOwnerType({
        ownerType: session.ownerType,
        ownerId: session.ownerId,
        agentId: session.agentId,
        assignedUserId: session.assignedUserId,
        status: session.status,
        allowAIAtCreation: session.allowAIAtCreation,
        modeAtCreation: session.modeAtCreation
        }) === 'agent' ||
        !!session.agentConnectedAt) &&
      !isClosed(session) &&
      !isSnoozedSession(session);
    const configuredTeamInboxes = Array.isArray(teamData?.teamInboxes)
      ? teamData.teamInboxes.filter((inbox: any) => inbox?.status !== "invalid")
      : [];

    // First filter by inbox section
    if (activeInboxSection.startsWith("team-inbox:")) {
      const selectedTeamInboxId = activeInboxSection.slice("team-inbox:".length);
      const selectedInbox = configuredTeamInboxes.find((inbox: any) => inbox?.id === selectedTeamInboxId);
      if (!selectedInbox) {
        filteredByInboxSection = [];
      } else {
        const targetMailboxId = (selectedInbox.mailboxId || "").trim();
        const targetMailboxAddress = normalizeMailbox(selectedInbox.mailboxAddress);
        filteredByInboxSection = sessionsInTeam.filter((session) => {
          if (isClosed(session) || isSnoozedSession(session) || aiExcludedFromHumanViewsIds.has(session.id)) {
            return false;
          }

          const matchesTeamInboxId = Boolean(session.teamInboxId) && session.teamInboxId === selectedTeamInboxId;
          const matchesSourceTeamInboxId =
            Boolean(session.sourceTeamInboxId) && session.sourceTeamInboxId === selectedTeamInboxId;
          const matchesSourceMailboxId =
            Boolean(targetMailboxId) &&
            session.sourceMailboxId === targetMailboxId;
          const matchesSourceMailboxAddress =
            Boolean(targetMailboxAddress) &&
            normalizeMailbox(session.sourceMailboxAddress) === targetMailboxAddress;

          const hasIngestRoutingSource = Boolean(
            session.sourceTeamInboxId ||
            session.sourceMailboxId ||
            normalizeMailbox(session.sourceMailboxAddress)
          );
          if (hasIngestRoutingSource) {
            return matchesSourceTeamInboxId || matchesSourceMailboxId || matchesSourceMailboxAddress;
          }

          const legacyMatchesMailboxId = Boolean(targetMailboxId) && session.mailboxId === targetMailboxId;
          const legacyMatchesMailboxAddress =
            Boolean(targetMailboxAddress) &&
            normalizeMailbox(session.mailboxAddress) === targetMailboxAddress;
          return matchesTeamInboxId || legacyMatchesMailboxId || legacyMatchesMailboxAddress;
        });
      }
    } else {
      switch (activeInboxSection) {
      case 'inbox':
        filteredByInboxSection = sessionsInTeam.filter(
          session => isAssignedToMe(session) && !isClosed(session) && !isSnoozedSession(session)
        );
        break;
      case 'all':
        filteredByInboxSection = sessionsInTeam.filter(
          session =>
            !isClosed(session) &&
            !isSnoozedSession(session) &&
            !aiExcludedFromHumanViewsIds.has(session.id)
        );
        break;
      case 'unassigned':
        filteredByInboxSection = sessionsInTeam.filter(
          session =>
            needsAgent(session) &&
            !isClosed(session) &&
            !isSnoozedSession(session) &&
            !aiExcludedFromHumanViewsIds.has(session.id)
        );
        break;
      case 'snoozed':
        filteredByInboxSection = sessionsInTeam.filter(isSnoozedSession);
        break;
      case 'closed':
        filteredByInboxSection = sessionsInTeam.filter(isClosed);
        break;
      case 'mentions': {
        const userEmail = auth.currentUser?.email || '';
        const userName = userEmail.split('@')[0] || 'user';
        const userDisplayName = auth.currentUser?.displayName || userName;
        filteredByInboxSection = filterMentionsSessions(sessionsInTeam, loadedMessages, userId, userName, userDisplayName);
        break;
      }
      case 'ai-active':
        filteredByInboxSection = filterAIInboxSessions(sessionsInTeam, widgetAIConfig);
        break;
      case 'ai-routed':
        filteredByInboxSection = filterAIRoutedSessions(sessionsInTeam, widgetAIConfig);
        break;
      case 'ai-resolved':
        filteredByInboxSection = filterAIAbandonedSessions(sessionsInTeam, widgetAIConfig);
        break;
      default:
        filteredByInboxSection = sessionsInTeam.filter(isActionable);
      }
    }

    let filtered = filteredByInboxSection;

    // Then filter by time period
    if (timePeriodFilter !== "all") {
      const now = new Date();
      filtered = filtered.filter(session => {
        const sessionTime = session.lastMessageTimestamp || session.createdAt;
        const sessionDate = new Date(sessionTime);

        switch (timePeriodFilter) {
          case "today":
            return sessionDate.toDateString() === now.toDateString();
          case "yesterday": {
            const yesterday = new Date(now);
            yesterday.setDate(yesterday.getDate() - 1);
            return sessionDate.toDateString() === yesterday.toDateString();
          }
          case "recent": {
            const weekAgo = new Date(now);
            weekAgo.setDate(weekAgo.getDate() - 7);
            return sessionDate >= weekAgo;
          }
          case "month": {
            const monthAgo = new Date(now);
            monthAgo.setMonth(monthAgo.getMonth() - 1);
            return sessionDate >= monthAgo;
          }
          case "older": {
            const monthAgo = new Date(now);
            monthAgo.setMonth(monthAgo.getMonth() - 1);
            return sessionDate < monthAgo;
          }
          default:
            return true;
        }
      });
    }

    // Finally sort the results
    filtered = filtered.sort((a, b) => {
      const timeA = a.lastMessageTimestamp || a.createdAt;
      const timeB = b.lastMessageTimestamp || b.createdAt;
      return sortDirection === "desc" ? timeB - timeA : timeA - timeB;
    });
    
    return filtered;
  }, [allSessions, activeInboxSection, teamContext.currentTeamId, teamData?.teamInboxes, loadedMessages, sortDirection, timePeriodFilter, aiConfigLoaded, aiSectionsEnabled, widgetAIConfig]);

  // Effect to manage session listeners and data fetching
  useEffect(() => {
    if (!selectedSessionIdForListeners) {
      setMessages([]);
      return;
    }

    if (selectedSessionChannelTypeForListeners === "email" || selectedSessionIsEmailBacked) {
      setMessages([]);
      setLoadingMessages(false);
      return;
    }

    if (selectedSessionTeamIdForListeners && teamId && selectedSessionTeamIdForListeners !== teamId) {
      logger.warn("Skipping RTDB listeners for cross-team selected session", {
        selectedSessionId: selectedSessionIdForListeners,
        selectedSessionTeamId: selectedSessionTeamIdForListeners,
        currentTeamId: teamId
      });
      setMessages([]);
      setLoadingMessages(false);
      return;
    }

    if (!selectedSessionWidgetIdForListeners) {
      logger.warn('Selected session is missing widgetId; skipping RTDB listeners', {
        sessionId: selectedSessionIdForListeners,
        teamId: selectedSessionTeamIdForListeners
      });
      setMessages([]);
      setLoadingMessages(false);
      return;
    }

    setLoadingMessages(true);

    const unsubscribeMessages = listenToSessionMessages(
      selectedSessionWidgetIdForListeners,
      selectedSessionIdForListeners,
      (newMessages) => {
        if (selectedSessionRef.current?.id === selectedSessionIdForListeners) {
          setMessages(newMessages);
        }
      }
    );

    const unsubscribeTyping = listenToAgentTyping(
      selectedSessionWidgetIdForListeners,
      selectedSessionIdForListeners,
      (typing) => {
        if (selectedSessionRef.current?.id === selectedSessionIdForListeners) {
          setVisitorTyping(typing);
        }
      }
    );

    setLoadingMessages(false);

    return () => {
      unsubscribeMessages();
      unsubscribeTyping();
    };
  }, [
    selectedSessionIdForListeners,
    selectedSessionWidgetIdForListeners,
    selectedSessionChannelTypeForListeners,
    selectedSessionTeamIdForListeners,
    selectedSessionIsEmailBacked,
    teamId
  ]);

  // Effect to handle URL-based session selection
  useEffect(() => {
    if (urlTeamId && urlSessionId && teamContext.isInitialized && teamContext.currentTeamId) {
      if (urlTeamId !== teamContext.currentTeamId) {
        // If URL teamId doesn't match current team, switch team or redirect
        logger.warn(`URL teamId (${urlTeamId}) does not match current teamId (${teamContext.currentTeamId}). Attempting to switch team.`);
        void switchTeam(urlTeamId); // Attempt to switch team
        // After switching, this effect will re-run. If switch fails, the user won't see the session.
        return;
      }

      // Resolve by all team sessions (not filtered list) to avoid flicker during filter churn.
      const sessionInState = allSessions.find(
        (session) => session.id === urlSessionId && session.teamId === urlTeamId
      );
      if (sessionInState) {
        setActiveSessionId((prev) => (prev === sessionInState.id ? prev : sessionInState.id));
        if (isEmailBackedSession(sessionInState)) {
          setSelectedSession(null);
          navigate(
            {
              pathname: `/inbox/${urlTeamId}`,
              search: location.search
            },
            { replace: true }
          );
          return;
        }
        urlSessionLookupAttemptRef.current = null;
        logger.debug("Selecting session from URL:", urlSessionId);
        if (unifiedConversations.selectedConversation) {
          unifiedConversations.selectConversation(null);
        }
        setSelectedSession(prev => (prev?.id === sessionInState.id ? prev : sessionInState));
      } else {
        const lookupKey = `${urlTeamId}:${urlSessionId}`;
        if (urlSessionLookupAttemptRef.current === lookupKey) {
          return;
        }
        urlSessionLookupAttemptRef.current = lookupKey;
        // If not found in current state, try to fetch it from conversations aggregate
        logger.debug("Session not found in current state, attempting to load conversation for:", urlSessionId);
        fetchConversationBySessionId(urlTeamId, urlSessionId).then(conversation => {
          if (conversation) {
            if (isEmailBackedSession(conversation)) {
              setSelectedSession(null);
              navigate(
                {
                  pathname: `/inbox/${urlTeamId}`,
                  search: location.search
                },
                { replace: true }
              );
              return;
            }
            urlSessionLookupAttemptRef.current = null;
            setActiveSessionId((prev) => (prev === conversation.id ? prev : conversation.id));
            if (unifiedConversations.selectedConversation) {
              unifiedConversations.selectConversation(null);
            }
            setAllSessions(prev => mergeSessionRecords(prev, [conversation]));
            setSelectedSession(prev => (prev?.id === conversation.id ? prev : conversation));
          } else {
            getAgentSessions("all", [urlTeamId])
              .then((fallbackSessions) => {
                const fallbackSession = fallbackSessions.find(
                  (session) => session.id === urlSessionId && session.teamId === urlTeamId
                );
                if (!fallbackSession) {
                  console.warn("Session from URL not found in conversations or RTDB fallback");
                  setActiveSessionId("");
                  setSelectedSession(null);
                  setMessages([]);
                  navigate(
                    {
                      pathname: `/inbox/${urlTeamId}`,
                      search: location.search || "?section=all"
                    },
                    { replace: true }
                  );
                  return;
                }
                setAllSessions((prev) => mergeSessionRecords(prev, [fallbackSession]));
                setActiveSessionId((prev) => (prev === fallbackSession.id ? prev : fallbackSession.id));
                setSelectedSession((prev) => (prev?.id === fallbackSession.id ? prev : fallbackSession));
              })
              .catch((fallbackError) => {
                logger.warn("Failed RTDB fallback lookup for URL session", {
                  sessionId: urlSessionId,
                  teamId: urlTeamId,
                  message: (fallbackError as { message?: string })?.message || String(fallbackError)
                });
              });
          }
        }).catch(err => {
          console.error("Error fetching conversation for URL session ID:", err);
        });
      }
    }
  }, [urlTeamId, urlSessionId, allSessions, teamContext.isInitialized, teamContext.currentTeamId, switchTeam, navigate, location.search, unifiedConversations]);


  // Load sessions and set up real-time listener
  useEffect(() => {
    if (!teamContext.isInitialized || !teamContext.currentTeamId) return;

    const firestore = getFirestore(); // Use getFirestore() without getApp()
    setAiConfigLoaded(false);

    // Initial load of sessions - pass userTeams to avoid duplicate calls
    void loadSessionsRef.current(true);

    // Fetch widgetIds for the current team from Firestore
    const setupWidgetListeners = async () => {
      try {
        // Query widgets collection to find widgetIds associated with the current teamId
        const widgetsRef = collection(firestore, 'widgets');
        const q = query(widgetsRef, where('base.teamId', '==', teamContext.currentTeamId));
        const [widgetsSnapshot, widgetsByTeamSnapshot] = await Promise.all([
          getDocs(q),
          getDocs(query(widgetsRef, where('teamId', '==', teamContext.currentTeamId)))
        ]);

        const widgetDocsMap = new Map<string, (typeof widgetsSnapshot.docs)[number]>();
        widgetsSnapshot.docs.forEach(docSnap => widgetDocsMap.set(docSnap.id, docSnap));
        widgetsByTeamSnapshot.docs.forEach(docSnap => widgetDocsMap.set(docSnap.id, docSnap));

        const widgetIds = Array.from(widgetDocsMap.keys());
        const aiConfigMap: Record<string, boolean> = {};
        const missingRouting: string[] = [];

        widgetDocsMap.forEach((widgetDoc) => {
          const widgetData = widgetDoc.data();
          const routing = widgetData?.routing;
          if (!routing) {
            missingRouting.push(widgetDoc.id);
            aiConfigMap[widgetDoc.id] = false;
            return;
          }
          const firstResponder = routing.firstResponder || "human";
          const normalizedFirstResponder =
            String(firstResponder).toLowerCase() === "ai" ? "ai_first" : String(firstResponder).toLowerCase();
          const aiState = routing.aiState || "off";
          const runtimeEnabled = widgetData?.runtime?.ai?.enabled;
          const aiEnabled = typeof runtimeEnabled === "boolean"
            ? runtimeEnabled
            : (normalizedFirstResponder === "ai_first" || normalizedFirstResponder === "hybrid") &&
              aiState !== "off";
          aiConfigMap[widgetDoc.id] = aiEnabled;
        });

        if (missingRouting.length > 0) {
          logger.warn('Widget routing missing; defaulting to human', { widgetIds: missingRouting });
        }

        setWidgetAIConfig(aiConfigMap);
        setAiConfigLoaded(true);
        logger.debug("Widget IDs for team:", teamContext.currentTeamId, widgetIds);
      } catch (error) {
        console.error("Error setting up widget listeners:", error);
        setError("Failed to set up real-time listeners");
      }
    };

    setupWidgetListeners();
    return () => {
      // no-op cleanup for summary-based list
    };
  }, [teamContext.isInitialized, teamContext.currentTeamId]);

  useEffect(() => {
    if (!teamContext.isInitialized || !teamContext.currentTeamId) return;

    let cancelled = false;
    let inFlight = false;
    const currentTeamId = teamContext.currentTeamId;

    const syncFallbackSessions = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const fallbackSessions = await getAgentSessions("all", [currentTeamId]);
        if (cancelled) return;

        const sessionsInCurrentTeam = fallbackSessions.filter(
          (session) => session.teamId === currentTeamId
        );
        if (sessionsInCurrentTeam.length === 0) return;

        setAllSessions((prev) => mergeSessionRecords(prev, sessionsInCurrentTeam));

        const selectedId = selectedSessionRef.current?.id;
        if (selectedId) {
          const selectedFallback = sessionsInCurrentTeam.find((session) => session.id === selectedId);
          if (selectedFallback) {
            setSelectedSession((prev) =>
              prev && prev.id === selectedFallback.id ? mergeSessionData(prev, selectedFallback) : prev
            );
          }
        }
      } catch (error) {
        logger.warn("Failed to refresh RTDB fallback sessions", {
          teamId: currentTeamId,
          message: (error as { message?: string })?.message || String(error)
        });
      } finally {
        inFlight = false;
      }
    };

    void syncFallbackSessions();
    const intervalId = window.setInterval(() => {
      void syncFallbackSessions();
    }, 20_000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [teamContext.isInitialized, teamContext.currentTeamId]);

  // Realtime first-page listener for conversations aggregate
  useEffect(() => {
    if (!teamContext.isInitialized || !teamContext.currentTeamId) return;

    const currentUid = auth.currentUser?.uid || getCurrentUserId() || "unknown";
    logger.debug("Setting up conversations listener", {
      teamId: teamContext.currentTeamId,
      urlTeamId,
      uid: currentUid
    });

    const conversationsRef = collection(db, 'teams', teamContext.currentTeamId, 'conversations');
    const conversationsQuery = query(
      conversationsRef,
      orderBy('lastMessageAt', 'desc'),
      limit(sessionPageSize)
    );

    const unsubscribe = onSnapshot(conversationsQuery, snapshot => {
      const currentTeamId = teamContext.currentTeamId;
      const firstPageSessions = snapshot.docs.map(docSnap =>
        mapConversationToSession(docSnap.data(), docSnap.id)
      );
      const lastDoc = snapshot.docs.length > 0 ? snapshot.docs[snapshot.docs.length - 1] : null;

      setAllSessions(prevSessions => {
        const prevById = new Map(prevSessions.map((session) => [session.id, session]));
        const mergedFirstPage = firstPageSessions.map((session) => {
          const existing = prevById.get(session.id);
          return existing ? mergeSessionData(existing, session) : session;
        });
        const firstPageIds = new Set(firstPageSessions.map(session => session.id));
        const remaining = prevSessions.filter(
          (session) => session.teamId === currentTeamId && !firstPageIds.has(session.id)
        );

        if (prevSessions.length <= sessionPageSize) {
          setSessionsCursor(lastDoc);
        }

        return mergeSessionRecords(mergedFirstPage, remaining);
      });

      const selectedId = selectedSessionRef.current?.id;
      if (selectedId) {
        const updatedSelected = firstPageSessions.find(session => session.id === selectedId);
        if (updatedSelected) {
          setSelectedSession((prev) =>
            prev && prev.id === updatedSelected.id ? mergeSessionData(prev, updatedSelected) : updatedSelected
          );
        }
      }
    }, error => {
      const code = (error as { code?: string }).code;
      logger.error("Conversations listener failed", {
        teamId: teamContext.currentTeamId,
        urlTeamId,
        uid: currentUid,
        code,
        message: error.message
      });
      if (code === "permission-denied") {
        setError("Permission denied loading chats. Check team membership and Firestore rules.");
      } else {
        setError(error.message || "Failed to load chats");
      }
    });

    return () => unsubscribe();
  }, [teamContext.isInitialized, teamContext.currentTeamId, sessionPageSize, urlTeamId]);

  // Load teammates only after team context is initialized
  useEffect(() => {
    if (teamContext.isInitialized && teamContext.currentTeamId) {
      void loadTeammatesRef.current();
    }
  }, [teamContext.isInitialized, teamContext.currentTeamId]);

  const lastMentionsLoadRef = useRef(0);

  // Load messages for mentions so counts stay accurate
  useEffect(() => {
    if (allSessions.length === 0) return;

    const userId = getCurrentUserId();
    if (!userId) return;
    const currentTeamId = teamContext.currentTeamId;
    if (!currentTeamId) return;

    const forceRefresh = activeInboxSection === 'mentions';
    const minInterval = forceRefresh
      ? mentionsFocusedPrefetchIntervalMs
      : mentionsPrefetchIntervalMs;
    const now = Date.now();
    if (now - lastMentionsLoadRef.current < minInterval) return;

    const candidateSessions = allSessions
      .filter(session => session.teamId === currentTeamId)
      .filter(session => !!session.widgetId)
      .filter(session => session.agentId !== userId && session.assignedUserId !== userId)
      .filter(session => normalizeConversationStatus(session.status) !== 'resolved')
      .filter(session => forceRefresh || loadedMessages[session.id] === undefined)
      .sort((a, b) =>
        (b.lastMessageTimestamp || b.lastActivityAt || b.createdAt || 0) -
        (a.lastMessageTimestamp || a.lastActivityAt || a.createdAt || 0)
      )
      .slice(0, mentionsPrefetchLimit);

    if (candidateSessions.length === 0) return;
    lastMentionsLoadRef.current = now;
    let cancelled = false;

    loadMessagesForMentions(candidateSessions, userId)
      .then(messages => {
        if (cancelled) return;
        setLoadedMessages(prev => ({ ...prev, ...messages }));
      })
      .catch(error => {
        logger.warn('Failed to load mention-candidate messages', {
          message: (error as { message?: string })?.message || String(error)
        });
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeInboxSection,
    allSessions,
    loadedMessages,
    mentionsFocusedPrefetchIntervalMs,
    mentionsPrefetchIntervalMs,
    mentionsPrefetchLimit,
    teamContext.currentTeamId
  ]);

  // Load messages for search when search query is active
  useEffect(() => {
    if (!searchQuery || searchQuery.trim().length < 3 || allSessions.length === 0) return;
    const currentTeamId = teamContext.currentTeamId;
    if (!currentTeamId) return;

    const sessionsToLoad = allSessions
      .filter(session => session.teamId === currentTeamId)
      .filter(session => !!session.widgetId)
      .filter(session => !isEmailBackedSession(session))
      .filter(session => loadedMessages[session.id] === undefined)
      .sort((a, b) =>
        (b.lastMessageTimestamp || b.lastActivityAt || b.createdAt || 0) -
        (a.lastMessageTimestamp || a.lastActivityAt || a.createdAt || 0)
      )
      .slice(0, searchMessagePrefetchLimit);

    if (sessionsToLoad.length === 0) return;
    let cancelled = false;

    const timerId = window.setTimeout(() => {
      const loadMessagesForSearch = async () => {
        try {
          const messagesMap: Record<string, AgentMessage[]> = {};

          await Promise.allSettled(
            sessionsToLoad.map(async (session) => {
              try {
                const messages = await getAgentSessionMessages(session.widgetId, session.id);
                messagesMap[session.id] = messages;
              } catch (error) {
                logger.warn('Failed to load messages for search prefetch', {
                  sessionId: session.id,
                  message: (error as { message?: string })?.message || String(error)
                });
                messagesMap[session.id] = [];
              }
            })
          );

          if (cancelled || Object.keys(messagesMap).length === 0) return;
          setLoadedMessages(prev => ({ ...prev, ...messagesMap }));
        } catch (error) {
          logger.warn('Search prefetch failed', {
            message: (error as { message?: string })?.message || String(error)
          });
        }
      };

      void loadMessagesForSearch();
    }, searchMessagePrefetchDebounceMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [allSessions, loadedMessages, searchMessagePrefetchDebounceMs, searchMessagePrefetchLimit, searchQuery, teamContext.currentTeamId]);

  useEffect(() => {
    const currentTeamId = teamContext.currentTeamId;
    if (!currentTeamId || sessions.length === 0) return;

    const sessionsMissingPreview = sessions
      .filter((session) => session.teamId === currentTeamId)
      .filter((session) => !!session.widgetId)
      .filter((session) => !isEmailBackedSession(session))
      .filter((session) => !(session.lastMessageText || "").trim())
      .filter((session) => loadedMessages[session.id] === undefined)
      .slice(0, 15);

    if (sessionsMissingPreview.length === 0) return;
    let cancelled = false;

    const loadMissingPreviews = async () => {
      const messagesMap: Record<string, AgentMessage[]> = {};

      await Promise.allSettled(
        sessionsMissingPreview.map(async (session) => {
          try {
            const messages = await getAgentSessionMessages(session.widgetId, session.id);
            messagesMap[session.id] = messages;
          } catch {
            messagesMap[session.id] = [];
          }
        })
      );

      if (cancelled) return;
      if (Object.keys(messagesMap).length > 0) {
        setLoadedMessages((prev) => ({ ...prev, ...messagesMap }));
      }

      setAllSessions((prev) =>
        prev.map((session) => {
          const sessionMessages = messagesMap[session.id];
          if (!sessionMessages || sessionMessages.length === 0) return session;
          const preview = getLatestPreviewFromLoadedMessages(sessionMessages);
          if (!preview.text) return session;

          const updates: Partial<AgentSession> = {
            lastMessageText: preview.text
          };
          if ((preview.timestamp || 0) > (session.lastMessageTimestamp || 0)) {
            updates.lastMessageTimestamp = preview.timestamp;
            updates.lastActivityAt = Math.max(session.lastActivityAt || 0, preview.timestamp || 0);
          }
          return { ...session, ...updates };
        })
      );
    };

    void loadMissingPreviews();
    return () => {
      cancelled = true;
    };
  }, [loadedMessages, sessions, teamContext.currentTeamId]);

  // Load teammates from Firestore
  const loadTeammates = async () => {
    try {
      if (!teamContext.currentTeamId) {
        console.warn('No team ID available for loading teammates');
        return;
      }

      logger.debug('Loading teammates for team:', teamContext.currentTeamId);

      const teamList: Array<{ userId: string, name: string, avatar: string, online: boolean }> = [];
      const processedUserIds = new Set<string>();

      // First, get the team owner from the teams collection
      try {
        const teamDocRef = doc(db, 'teams', teamContext.currentTeamId);
        const teamDoc = await getDoc(teamDocRef);

        if (teamDoc.exists()) {
          const teamData = teamDoc.data();
          const ownerId = teamData.ownerId;

          logger.debug('Found team owner:', ownerId);

          if (ownerId) {
            processedUserIds.add(ownerId);

            // Get owner's profile
            let displayName = 'Team Owner';
            let avatar = `https://ui-avatars.com/api/?name=${encodeURIComponent('Team Owner')}&background=dc2626&color=fff&size=40`;

            try {
              const userProfileRef = doc(db, 'users', ownerId);
              const userProfileDoc = await getDoc(userProfileRef);

              logger.debug('Owner profile debugging - ID:', ownerId, 'exists:', userProfileDoc.exists());

              if (userProfileDoc.exists()) {
                const userProfile = userProfileDoc.data();
                logger.debug('Owner profile fields available:', Object.keys(userProfile));

                // Try multiple fields to get the display name - prioritize actual names
                if (userProfile.displayName && userProfile.displayName.trim()) {
                  displayName = userProfile.displayName.trim();
                  logger.debug('Using displayName:', displayName);
                } else if (userProfile.name && userProfile.name.trim()) {
                  displayName = userProfile.name.trim();
                  logger.debug('Using name:', displayName);
                } else if (userProfile.firstName && userProfile.lastName) {
                  displayName = `${userProfile.firstName} ${userProfile.lastName}`.trim();
                  logger.debug('Using firstName + lastName:', displayName);
                } else if (userProfile.firstName && userProfile.firstName.trim()) {
                  displayName = userProfile.firstName.trim();
                  logger.debug('Using firstName only:', displayName);
                } else if (userProfile.email) {
                  // Extract name from email and make it more readable
                  const emailName = userProfile.email.split('@')[0];
                  displayName = emailName.replace(/[._-]/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase());
                  logger.debug('Using email-derived name:', displayName);
                }

                logger.debug('Final owner display name:', displayName);

                // Use photoURL if available, otherwise generate avatar from name
                if (userProfile.photoURL) {
                  avatar = userProfile.photoURL;
                } else if (displayName) {
                  // Generate a nice avatar with the user's initials (red background for owner)
                  const initials = displayName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
                  avatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(initials)}&background=dc2626&color=fff&size=40&font-size=0.6`;
                }
              } else {
                console.warn('No user profile document found for owner:', ownerId);
              }
            } catch (userError: unknown) {
              // Handle permissions error gracefully - skip this user
              const error = userError as { code?: string };
              if (error?.code === 'permission-denied') {
                return; // Skip adding this user to the team list
              } else {
                console.error(`Error fetching owner profile for ${ownerId}:`, userError);
              }
            }

            // Only add to team list if we have a valid display name
            if (displayName) {
              // Check owner's presence status - handle permissions gracefully
              let isOnline = false;

              try {
                const presenceDocRef = doc(db, 'teamPresences', `${teamId}_${ownerId}`);
                const presenceDoc = await getDoc(presenceDocRef);
                if (presenceDoc.exists()) {
                  const presenceData = presenceDoc.data();
                  // Use the unified status field, fallback to online field
                  isOnline = presenceData.status === 'online' || presenceData.online || false;
                }
              } catch (presenceError: unknown) {
                // Handle permissions error gracefully - just assume offline
                const error = presenceError as { code?: string };
                if (error?.code === 'permission-denied') {
                  isOnline = false;
                } else {
                  console.warn(`Error checking presence for owner ${ownerId}:`, presenceError);
                  isOnline = false;
                }
              }

              teamList.push({
                userId: ownerId,
                name: displayName,
                avatar: avatar,
                online: isOnline
              });
            }
          }
        }
      } catch (teamError) {
        console.warn('Error fetching team owner:', teamError);
      }

      // Then, get team members from teamMembers collection (flat structure)
      const teamMembersRef = collection(db, 'teamMembers');
      const teamMembersQuery = query(
        teamMembersRef,
        where('teamId', '==', teamContext.currentTeamId)
      );

      const teamMembersSnapshot = await getDocs(teamMembersQuery);

      for (const memberDoc of teamMembersSnapshot.docs) {
        const memberData = memberDoc.data() as {
          userId: string;
          teamId: string;
          role: 'admin' | 'member';
          status?: string;
        };
        if (!isActiveTeamMemberStatus(memberData.status)) {
          continue;
        }
        const userId = memberData.userId;

        // Skip if we already processed this user (e.g., team owner)
        if (processedUserIds.has(userId)) {
          continue;
        }
        processedUserIds.add(userId);

        // Get user profile for display name and avatar
        let displayName = 'Team Member';
        let avatar = `https://ui-avatars.com/api/?name=${encodeURIComponent('Team Member')}&background=6366f1&color=fff&size=40`;

        try {
          const userProfileRef = doc(db, 'users', userId);
          const userProfileDoc = await getDoc(userProfileRef);
          if (userProfileDoc.exists()) {
            const userProfile = userProfileDoc.data();
            displayName = userProfile.displayName || userProfile.email?.split('@')[0] || 'Team Member';

            // Use photoURL if available, otherwise generate avatar from name
            if (userProfile.photoURL) {
              avatar = userProfile.photoURL;
            } else {
              // Generate a nice avatar with the user's initials (blue background for members)
              const initials = displayName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
              const bgColor = memberData.role === 'admin' ? 'f59e0b' : '6366f1'; // Orange for admin, blue for member
              avatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(initials)}&background=${bgColor}&color=fff&size=40&font-size=0.6`;
            }
          } else {
            console.warn('No user profile found for:', userId);
          }
        } catch (userError) {
          console.warn(`Error fetching user profile for ${userId}:`, userError);
          // Even on error, generate a basic avatar
          avatar = `https://ui-avatars.com/api/?name=${encodeURIComponent('TM')}&background=6b7280&color=fff&size=40`;
        }

        // Check status from team member document (single source of truth)
        let memberStatus: 'online' | 'away' | 'offline' = 'offline';

        try {
          const memberDocRef = doc(db, 'teamMembers', userId);
          const memberDoc = await getDoc(memberDocRef);

          if (memberDoc.exists()) {
            const memberData = memberDoc.data();
            // Use status field from team member document
            if (memberData.status === 'away') {
              memberStatus = 'away';
            } else if (memberData.status === 'online') {
              memberStatus = 'online';
            } else {
              memberStatus = 'offline';
            }
          } else {
            memberStatus = 'offline';
          }
        } catch (memberError: unknown) {
          // Handle permissions error gracefully - just assume offline
          const error = memberError as { code?: string };
          if (error?.code === 'permission-denied') {
            memberStatus = 'offline';
          } else {
            console.warn(`Error checking member status for user ${userId}:`, memberError);
            memberStatus = 'offline';
          }
        }

        teamList.push({
          userId,
          name: displayName,
          avatar: avatar,
          online: memberStatus === 'online' // Keep backward compatibility
        });
      }
      setTeammates(teamList);
    } catch (error) {
      console.error('Error loading teammates:', error);
    }
  };
  loadTeammatesRef.current = loadTeammates;

  useEffect(() => {
    if (!selectedSession) return;
    setUnreadCount(prev => ({
      ...prev,
      [selectedSession.id]: 0,
    }));
  }, [selectedSession]);


  const loadSessions = async (reset = true) => {
    if (!teamContext.currentTeamId) return;

    try {
      if (reset) {
        setLoading(true);
        setSessionsCursor(null);
        setHasMoreSessions(true);
      } else {
        setIsLoadingMoreSessions(true);
      }

      setError(null);

      const { sessions, lastDoc, hasMore } = await fetchConversationsPage(
        teamContext.currentTeamId,
        sessionPageSize,
        reset ? null : sessionsCursor
      );

      let mergedSessions = sessions;
      if (reset) {
        try {
          const fallbackChatSessions = await getAgentSessions("all", [teamContext.currentTeamId]);
          const sessionsInCurrentTeam = fallbackChatSessions.filter(
            (session) => session.teamId === teamContext.currentTeamId
          );
          mergedSessions = mergeSessionRecords(sessions, sessionsInCurrentTeam);

          logger.info("Merged Firestore conversations with RTDB fallback sessions", {
            teamId: teamContext.currentTeamId,
            firestoreConversations: sessions.length,
            rtdbSessions: sessionsInCurrentTeam.length,
            mergedSessions: mergedSessions.length
          });
        } catch (fallbackError) {
          logger.warn("Failed loading RTDB fallback sessions", {
            teamId: teamContext.currentTeamId,
            message: (fallbackError as { message?: string })?.message || String(fallbackError)
          });
        }
      }

      logger.debug("Conversations loaded:", mergedSessions.length, "sessions");

      setAllSessions(prevSessions => (reset ? mergedSessions : mergeSessionRecords(prevSessions, sessions)));
      setSessionsCursor(lastDoc);
      setHasMoreSessions(hasMore);

      if (reset && mergedSessions.length > 0 && !selectedSessionRef.current) {
        setSelectedSession(mergedSessions[0]);
      }

      const waitingForReplySessions = mergedSessions.filter(
        s =>
          normalizeConversationStatus(s.status) === "waiting_on_team" ||
          Boolean(effectiveUnreadCount[s.id] && effectiveUnreadCount[s.id] > 0)
      );
      if (waitingForReplySessions.length > 0) {
        toast({
          title: "Waiting for Reply",
          description: `A visitor is awaiting your response`,
          duration: 5000,
        });
      }
    } catch (err) {
      console.error("Error fetching conversations:", err);
      setError(err instanceof Error ? err.message : "Failed to load conversations");
    } finally {
      if (reset) {
        setLoading(false);
      } else {
        setIsLoadingMoreSessions(false);
      }
    }
  };
  loadSessionsRef.current = loadSessions;

  const handleSelectSession = useCallback((session: AgentSession) => {
    setActiveSessionId((prev) => (prev === session.id ? prev : session.id));
    if (unifiedConversations.selectedConversation) {
      unifiedConversations.selectConversation(null);
    }
    if (selectedSession?.id !== session.id) {
      setSelectedSession(session);
    }
    if (teamId) {
      navigate(
        {
          pathname: `/inbox/${teamId}/conversation/${session.id}`,
          search: location.search
        },
        { replace: false }
      );
    }
  }, [location.search, navigate, selectedSession?.id, teamId, unifiedConversations]);

  const clearMessagesIfSwitchingSession = useCallback((nextSessionId: string) => {
    if (!nextSessionId) return;
    if (selectedSessionRef.current?.id === nextSessionId) return;
    setMessages([]);
  }, []);

  // Handle optimistic assignment updates
  const handleAssignmentSuccess = useCallback((agentId: string, _agentName: string) => {
    if (selectedSession) {
      setSelectedSession(prev => prev ? {
        ...prev,
        assignedUserId: agentId,
        assignmentPending: true,
        assignedByAI: false,
        assignmentReason: 'manual_assign',
        status: 'open',
        ownerType: 'agent',
        ownerId: agentId,
        handoverState: 'human_engaged'
      } : null);
    }
  }, [selectedSession]);

  const handleSendMessage = useCallback(async (message: string, isInternal: boolean) => {
    if (!selectedSession || !message.trim()) return;
    try {
      const subscriptionStatus = teamData?.subscriptionStatus;
      const needsTrial =
        subscriptionStatus !== "active" && subscriptionStatus !== "trialing";

      if (!isInternal && needsTrial) {
        if (isBillingAdmin && teamId) {
          await updateTeam(teamId, { trialGateTriggeredAt: serverTimestamp() });
        }
        setGateIntent("agent_send");
        toast({
          title: "Start trial to reply",
          description: "Start your trial to send live replies to customers.",
        });
        return Promise.reject(new Error("trial_required"));
      }

      await sendAgentMessage(
        selectedSession.widgetId,
        selectedSession.id,
        message,
        isInternal
      );

      if (
        !isInternal &&
        teamId &&
        teamData?.subscriptionStatus === "trialing" &&
        teamData?.planType === "core" &&
        !teamData?.firstConversationHandledAt
      ) {
        try {
          await updateTeam(teamId, { firstConversationHandledAt: serverTimestamp() });
          toast({
            title: "You handled your first conversation 🎉",
            description: "Keep your team online by activating your plan."
          });
        } catch (error) {
          console.error("Failed to record first conversation milestone:", error);
        }
      }
      return Promise.resolve();
    } catch (err) {
      logger.error("Error sending chat message:", err);
      toast({
        title: "Error",
        description: "Could not send chat message. Please try again.",
      });
      return Promise.reject(err);
    }
  }, [selectedSession, isBillingAdmin, teamData, teamId]);

  const startTrial = useCallback(async () => {
    if (!teamId) return;
    try {
      await createTrialSubscription({
        planType:
          teamData?.planType === "autonomous" ? "autonomous" : "core",
        trialStartTrigger: "published"
      });
      setGateIntent(null);
      toast({
        title: "Trial started",
        description: "You're live. Configure coverage when you're ready."
      });
    } catch (error) {
      console.error("Failed to start trial:", error);
      toast({
        title: "Trial start failed",
        description: "We couldn't start the trial. Please try again."
      });
    }
  }, [teamId, teamData?.planType]);

  const handleSnoozeSession = useCallback(async (session: AgentSession): Promise<void> => {
    const snoozeDuration = prompt("Enter snooze duration in hours:", "1");
    if (snoozeDuration) {
      const hours = parseInt(snoozeDuration);
      if (!isNaN(hours)) {
        const snoozeUntil = Date.now() + hours * 60 * 60 * 1000;
        try {
          await updateAgentSession(session.widgetId, session.id, {
            snoozeUntil,
            snoozedBy: auth.currentUser?.uid || null
          });
          toast({
            title: "Session Snoozed",
            description: `Session snoozed for ${hours} hours`,
          });
        } catch (error) {
          console.error("Error snoozing session:", error);
          toast({
            title: "Error",
            description: "Failed to snooze session",
          });
        }
      } else {
        toast({
          title: "Invalid Duration",
          description: "Please enter a valid number of hours",
        });
      }
    }
  }, []);

  const handleUpdateLifecycleStatus = useCallback(
    async (session: AgentSession, lifecycleStatus: LifecycleStatus, reminderAt: number | null) => {
      const userId = getCurrentUserId();
      const targetCanonicalStatus =
        lifecycleStatus === 'closed'
          ? 'resolved'
          : lifecycleStatus === 'waiting_customer'
          ? 'waiting_on_customer'
          : lifecycleStatus === 'waiting_internal'
          ? 'waiting_on_team'
          : 'open';
      const currentCanonicalStatus = normalizeConversationStatus(session.status);
      const currentAssignmentReason = (session as AgentSession & { assignmentReason?: string | null }).assignmentReason || null;
      const isExplicitTeamFollowUp =
        targetCanonicalStatus === 'waiting_on_team' &&
        currentAssignmentReason !== 'agent_set_waiting_on_team';
      const statusHasChanged = currentCanonicalStatus !== targetCanonicalStatus;
      const shouldSubmitTransition = statusHasChanged || isExplicitTeamFollowUp;
      const statusChangedAt = shouldSubmitTransition ? Date.now() : null;
      type LifecycleUpdatePayload = Omit<Partial<AgentSession>, 'reminderAt'> & {
        reminderAt?: number | null;
      };
      const updatePayload: LifecycleUpdatePayload = {
        status: targetCanonicalStatus
      };
      let metadataAssignmentReason: string | null | undefined;
      if (targetCanonicalStatus === 'waiting_on_team') {
        updatePayload.assignmentReason = 'agent_set_waiting_on_team';
        metadataAssignmentReason = 'agent_set_waiting_on_team';
      } else if (targetCanonicalStatus === 'open') {
        updatePayload.assignmentReason = undefined;
        metadataAssignmentReason = null;
      }
      updatePayload.reminderAt = reminderAt;
      if (shouldSubmitTransition) {
        updatePayload.statusChangedBy = userId || null;
        if (statusChangedAt !== null) {
          updatePayload.statusChangedAt = statusChangedAt;
        }
      }

      const previousSession = session;
      const applyLifecycleUpdate = (target: AgentSession): AgentSession => {
        const { reminderAt: nextReminderAt, ...sessionPatch } = updatePayload;
        const nextSession = { ...target, ...sessionPatch } as AgentSession;
        if (nextReminderAt === null) {
          const { reminderAt: _removedReminderAt, ...withoutReminder } = nextSession;
          return withoutReminder as AgentSession;
        }
        if (nextReminderAt !== undefined) {
          return { ...nextSession, reminderAt: nextReminderAt };
        }
        return nextSession;
      };

      setSelectedSession(prev =>
        prev && prev.id === session.id ? applyLifecycleUpdate(prev) : prev
      );
      setAllSessions(prev =>
        prev.map(s => (s.id === session.id ? applyLifecycleUpdate(s) : s))
      );

      try {
        if (shouldSubmitTransition) {
          if (targetCanonicalStatus === 'resolved') {
            await endAgentSession(session.widgetId, session.id);
          } else if (targetCanonicalStatus === 'open') {
            if (currentCanonicalStatus === 'resolved') {
              await reopenChatSession(session.widgetId, session.id);
            } else {
              await submitAgentTransitionRequest(session.widgetId, session.id, {
                action: 'accept_agent',
                payload: { agentId: userId || undefined },
                reason: 'agent_set_open'
              });
            }
          } else if (targetCanonicalStatus === 'waiting_on_customer') {
            await submitAgentTransitionRequest(session.widgetId, session.id, {
              action: 'set_waiting_on_customer',
              reason: 'agent_set_waiting_on_customer'
            });
          } else if (targetCanonicalStatus === 'waiting_on_team') {
            await submitAgentTransitionRequest(session.widgetId, session.id, {
              action: 'set_waiting_on_team',
              reason: 'agent_set_waiting_on_team'
            });
          }
        }

        if (!statusHasChanged || reminderAt !== (session.reminderAt ?? null) || isExplicitTeamFollowUp) {
          const metadataUpdate: Record<string, unknown> = {};
          if (reminderAt !== (session.reminderAt ?? null)) metadataUpdate.reminderAt = reminderAt;
          if (metadataAssignmentReason !== undefined) metadataUpdate.assignmentReason = metadataAssignmentReason;
          if (updatePayload.statusChangedBy !== undefined) metadataUpdate.statusChangedBy = updatePayload.statusChangedBy;
          if (updatePayload.statusChangedAt !== undefined) metadataUpdate.statusChangedAt = updatePayload.statusChangedAt;
          if (Object.keys(metadataUpdate).length > 0) {
            await updateAgentSession(session.widgetId, session.id, metadataUpdate as Partial<AgentSession>);
          }
        }
      } catch (error) {
        console.error("Error updating lifecycle status:", error);
        toast({
          title: "Update failed",
          description: "Could not update lifecycle status",
        });
        setSelectedSession(prev =>
          prev && prev.id === previousSession.id ? previousSession : prev
        );
        setAllSessions(prev =>
          prev.map(s => (s.id === previousSession.id ? previousSession : s))
        );
      }
    },
    []
  );

  const handleResolveSession = useCallback(async (session: AgentSession): Promise<void> => {
    const previousSelected = selectedSession;
    const previousAll = allSessions;
    try {
      // Optimistically update the selected session state immediately
      if (selectedSession?.id === session.id) {
        setSelectedSession(prev =>
          prev ? { ...prev, status: 'resolved', endedAt: Date.now() } : null
        );
      }
      setAllSessions(prev =>
        prev.map(item =>
          item.id === session.id
            ? { ...item, status: 'resolved', endedAt: Date.now() }
            : item
        )
      );

      // Use the Cloud Function for proper agent capacity management and status updates
      await endAgentSession(session.widgetId, session.id);

      toast({
        title: "Conversation Resolved",
        description: "Conversation has been resolved",
      });
    } catch (error) {
      console.error("Error resolving session:", error);
      // Revert optimistic update on error
      if (previousSelected?.id === session.id) {
        setSelectedSession(previousSelected);
      }
      setAllSessions(previousAll);
      toast({
        title: "Error",
        description: "Failed to resolve conversation",
      });
    }
  }, [selectedSession, allSessions]);

  const handleReopenSession = useCallback(async (session: AgentSession): Promise<void> => {
    const previousSelected = selectedSession;
    const previousAll = allSessions;
    try {

      // Optimistically update the selected session state immediately
      if (selectedSession?.id === session.id) {
        setSelectedSession(prev =>
          prev ? { ...prev, status: 'open', endedAt: undefined } : null
        );
      }
      setAllSessions(prev =>
        prev.map(item =>
          item.id === session.id
            ? { ...item, status: 'open', endedAt: undefined }
            : item
        )
      );

      // Use the Cloud Function for proper session reopening
      await reopenChatSession(session.widgetId, session.id);

      toast({
        title: "Conversation Reopened",
        description: "Conversation has been reopened",
      });
    } catch (error) {
      console.error("Error reopening session:", error);

      // Revert optimistic update on error
      if (previousSelected?.id === session.id) {
        setSelectedSession(previousSelected);
      }
      setAllSessions(previousAll);

      toast({
        title: "Error",
        description: "Failed to reopen conversation",
      });
    }
  }, [selectedSession, allSessions]);



  // Show error if team context failed to initialize
  useEffect(() => {
    if (teamContext.error) {
      console.error("Team context error:", teamContext.error);
      toast({
        title: "Team Access Error",
        description: teamContext.error,
      });
    }
  }, [teamContext.error]);

  useEffect(() => {
    // Set up presence cleanup handlers (kept for compatibility)
    setupPresenceCleanup();
  }, []);

  useEffect(() => {
    unifiedConversations.setActiveType(activeInboxSection === 'all' ? 'all' : 'chat');
  }, [activeInboxSection, unifiedConversations]);

  useEffect(() => {
    const isUnifiedSection = activeInboxSection === 'all';
    if (!isUnifiedSection && unifiedConversations.selectedConversation) {
      unifiedConversations.selectConversation(null);
    }
  }, [activeInboxSection, unifiedConversations]);

  useEffect(() => {
    if (selectedSession?.teamId && selectedSession.teamId !== teamId) {
      // Update team context when session has different team ID
      teamContext.switchTeam(selectedSession.teamId);
    }
  }, [selectedSession, teamId, teamContext]);


  // Helper functions for formatting time and date
  const formatTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    if (date.toDateString() === today.toDateString()) {
      return "Today";
    } else if (date.toDateString() === yesterday.toDateString()) {
      return "Yesterday";
    } else {
      return date.toLocaleDateString();
    }
  };

  // Email handling wrapper functions
  const handleReplyEmail = async (
    emailId: string,
    replyType: 'reply' | 'replyAll' | 'forward',
    content: string,
    fromAlias?: string
  ): Promise<void> => {
    try {
      // Find the email in the unified conversations
      const emailConversation = unifiedConversations.unifiedConversations.find(
        c => c.type === 'email' && c.id === emailId
      );
      
      if (!emailConversation) {
        console.error('Email not found');
        return;
      }
      
      const emailData = emailConversation.originalData as EmailType;
      
      // Create email data based on reply type
      const replyData: EmailData = {
        to: replyType === 'forward' ? [] : [emailData.from],
        cc: replyType === 'replyAll' ? emailData.cc || [] : [],
        subject: emailData.subject.startsWith(replyType === 'forward' ? 'Fwd: ' : 'Re: ') 
          ? emailData.subject 
          : `${replyType === 'forward' ? 'Fwd: ' : 'Re: '}${emailData.subject}`,
        body: content,
        threadId: emailData.threadId,
        inReplyTo: emailId,
        fromAlias
      };
      
      const sent = await unifiedConversations.emailIntegration.sendEmail(replyData);
      if (!sent) {
        throw new Error(
          unifiedConversations.emailIntegration.error ||
            toUserFacingEmailSendMessage(undefined)
        );
      }
    } catch (error) {
      const mapped = mapEmailSendError(error);
      logger.error("Error replying to email:", {
        error,
        reason: mapped.reason,
        action: mapped.action,
        emailId,
        replyType,
        fromAlias
      });
      toast({
        title: "Could not send reply",
        description: toUserFacingEmailSendMessage(mapped),
        type: "error"
      });
    }
  };

  const handleStarEmail = async (emailId: string, starred: boolean): Promise<void> => {
    try {
      // Find the email in the unified conversations
      const emailConversation = unifiedConversations.unifiedConversations.find(
        c => c.type === 'email' && c.id === emailId
      );
      
      if (!emailConversation) {
        console.error('Email not found');
        return;
      }
      
      const emailData = emailConversation.originalData as EmailType;
      
      await unifiedConversations.emailIntegration.starEmail(emailData, starred);
    } catch (error) {
      console.error('Error starring email:', error);
    }
  };

  const handleDeleteEmail = async (emailId: string): Promise<void> => {
    try {
      // Find the email in the unified conversations
      const emailConversation = unifiedConversations.unifiedConversations.find(
        c => c.type === 'email' && c.id === emailId
      );
      
      if (!emailConversation) {
        console.error('Email not found');
        return;
      }
      
      const emailData = emailConversation.originalData as EmailType;
      
      await unifiedConversations.emailIntegration.deleteEmail(emailData);
    } catch (error) {
      console.error('Error deleting email:', error);
    }
  };

  const handleMarkEmailAsRead = async (emailId: string): Promise<void> => {
    try {
      await unifiedConversations.emailIntegration.markEmailAsRead(emailId);
    } catch (error) {
      console.error('Error marking email as read:', error);
    }
  };

  const inboxMenuCounts = useMemo(() => {
    const userId = getCurrentUserId();
    const currentTeamId = teamContext.currentTeamId;
    if (!userId || !currentTeamId) {
      return {
        all: 0,
        inbox: 0,
        mentions: 0,
        unassigned: 0,
        snoozed: 0,
        closed: 0,
        aiActive: 0,
        aiRouted: 0,
        aiResolved: 0
      };
    }

    const sessionsInTeam = allSessions.filter(session => session.teamId === currentTeamId);
    const isClosed = (session: AgentSession) =>
      normalizeConversationStatus(session.status) === 'resolved';
    const isSnoozedSession = (session: AgentSession) => isSnoozed(session);
    const isAssignedToMe = (session: AgentSession) =>
      normalizeOwnerType({
        ownerType: session.ownerType,
        ownerId: session.ownerId,
        agentId: session.agentId,
        assignedUserId: session.assignedUserId,
        status: session.status,
        allowAIAtCreation: session.allowAIAtCreation,
        modeAtCreation: session.modeAtCreation
      }) === 'agent' &&
      (session.ownerId === userId || session.agentId === userId || session.assignedUserId === userId);
    const needsAgent = (session: AgentSession) => {
      const canonicalStatus = normalizeConversationStatus(session.status);
      if (canonicalStatus === 'resolved') return false;
      return (
        normalizeOwnerType({
          ownerType: session.ownerType,
          ownerId: session.ownerId,
          agentId: session.agentId,
          assignedUserId: session.assignedUserId,
          status: session.status,
          allowAIAtCreation: session.allowAIAtCreation,
          modeAtCreation: session.modeAtCreation
        }) === 'queue' &&
        (canonicalStatus === 'open' || canonicalStatus === 'waiting_on_team')
      );
    };
    const inboxSessions = sessionsInTeam.filter(
      session => isAssignedToMe(session) && !isClosed(session) && !isSnoozedSession(session)
    );
    const snoozedSessions = sessionsInTeam.filter(isSnoozedSession);
    const closedSessions = sessionsInTeam.filter(isClosed);

    const userEmail = auth.currentUser?.email || '';
    const userName = userEmail.split('@')[0] || 'user';
    const userDisplayName = auth.currentUser?.displayName || userName;
    const mentionsSessions = filterMentionsSessions(sessionsInTeam, loadedMessages, userId, userName, userDisplayName);
    const aiActiveSessions = filterAIInboxSessions(sessionsInTeam, widgetAIConfig);
    const aiRoutedSessions = filterAIRoutedSessions(sessionsInTeam, widgetAIConfig);
    const aiResolvedSessions = filterAIAbandonedSessions(sessionsInTeam, widgetAIConfig);
    const aiManagedSessionIds = new Set([
      ...aiActiveSessions,
      ...aiRoutedSessions,
      ...aiResolvedSessions
    ].map((session) => session.id));
    const unassignedSessions = sessionsInTeam.filter(
      session =>
        needsAgent(session) &&
        !isClosed(session) &&
        !isSnoozedSession(session) &&
        !aiManagedSessionIds.has(session.id)
    );
    const allOpenSessions = sessionsInTeam.filter(
      session =>
        !isClosed(session) &&
        !isSnoozedSession(session)
    );

    return {
      all: allOpenSessions.length,
      inbox: inboxSessions.length,
      mentions: mentionsSessions.length,
      unassigned: unassignedSessions.length,
      snoozed: snoozedSessions.length,
      closed: closedSessions.length,
      aiActive: aiActiveSessions.length,
      aiRouted: aiRoutedSessions.length,
      aiResolved: aiResolvedSessions.length
    };
  }, [allSessions, loadedMessages, teamContext.currentTeamId, aiConfigLoaded, widgetAIConfig]);

  const unifiedConversationsForList = useMemo(() => {
    const currentTeamId = teamContext.currentTeamId;
    if (!currentTeamId) return [];

    const sessionsInTeam = allSessions.filter(session => session.teamId === currentTeamId);
    const chatConversations: UnifiedConversation[] = sessionsInTeam
      .filter((session) => {
        if (isEmailBackedSession(session)) {
          return false;
        }
        const isResolved = normalizeConversationStatus(session.status) === 'resolved';
        const isSnoozedSession = isSnoozed(session);

        if (activeInboxSection === 'all') {
          return (
            !isResolved &&
            !isSnoozedSession
          );
        }

        return false;
      })
      .map((session) => {
        const canonicalStatus = normalizeConversationStatus(session.status);
        const canonicalOwner = normalizeOwnerType({
          ownerType: session.ownerType,
          ownerId: session.ownerId,
          agentId: session.agentId,
          assignedUserId: session.assignedUserId,
          status: session.status,
          allowAIAtCreation: session.allowAIAtCreation,
          modeAtCreation: session.modeAtCreation
        });
        const createdAt = session.createdAt || session.lastMessageTimestamp || Date.now();
        const unread = (effectiveUnreadCount[session.id] || 0) > 0;
        const isPending = canonicalStatus === 'waiting_on_team' || canonicalStatus === 'waiting_on_customer';
        const isSnoozedSession = isSnoozed(session);
        const isClosed = canonicalStatus === 'resolved';
        const hasAgentReplied =
          canonicalOwner === 'agent' ||
          Boolean(session.agentId) ||
          Boolean(session.lastAgentMessageAt);

        const status: UnifiedConversation['status'] = isClosed
          ? 'closed'
          : isSnoozedSession
          ? 'snoozed'
          : isPending
          ? 'pending'
          : 'open';

        return {
          id: session.id,
          type: 'chat',
          title: session.visitor?.name || session.visitor?.email || 'Chat',
          lastMessage: session.lastMessageText || session.visitor?.email || '',
          lastMessageDate: session.lastMessageTimestamp || session.createdAt || Date.now(),
          unread,
          participants: [
            {
              id: session.visitorUid,
              name: session.visitor?.name,
              email: session.visitor?.email
            }
          ],
          originalData: session,
          status,
          hasAgentReplied,
          isPending,
          isSnoozed: isSnoozedSession,
          isClosed,
          createdAt,
          isNew: unread
        };
      });

    const emailConversations = unifiedConversations.unifiedConversations.filter(
      (conversation) => conversation.type === 'email'
    );

    if (activeInboxSection === 'all') {
      return [...chatConversations, ...emailConversations].sort(
        (a, b) => b.lastMessageDate - a.lastMessageDate
      );
    }

    return [];
  }, [
    activeInboxSection,
    aiConfigLoaded,
    aiSectionsEnabled,
    allSessions,
    effectiveUnreadCount,
    teamContext.currentTeamId,
    unifiedConversations.unifiedConversations,
    widgetAIConfig
  ]);

  return (
    <div
      className="relative flex h-screen overflow-hidden text-foreground"
      style={{ fontFamily: fontStack, backgroundColor: 'var(--sidebar-bg)' }}
    >
      <div className="pointer-events-none absolute inset-0 bg-transparent" />
      <div className="relative z-10 flex flex-1 min-h-0 overflow-hidden">
        <div className="agent-dashboard flex flex-1 min-h-0 flex-col overflow-hidden">
      {showTrialGate && isBillingAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="w-full max-w-3xl rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4">
              <h2 className="text-2xl font-semibold">Start your trial to go live</h2>
              <p className="text-sm text-gray-600">
                Activate live replies for a 14-day trial. Full access to widget + AI during trial.
              </p>
            </div>

            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              You will choose a plan before your trial ends. No charge today.
            </div>

            <div className="mt-6 flex items-center justify-between">
              <div className="text-sm text-gray-600">
                Trial unlocks widget + AI features immediately.
              </div>
              <Button
                onClick={startTrial}
              >
                Start trial
              </Button>
            </div>
          </div>
        </div>
      )}

      {!isBillingAdmin && showTrialGate && (
        <div className="mx-4 mt-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Your workspace is ready to start a trial. Ask a workspace admin to continue.
        </div>
      )}

      {billingBlocked && (
        <div className="mx-4 mt-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          Payment failed. AI features are disabled until billing is updated.
        </div>
      )}

      {/* Trial Countdown Banner */}
      <TrialCountdown
        trialEnd={trialEndTimestamp}
        planName={trialPlanName}
        className="agent-trial-banner"
      />
      
      <div className="agent-dashboard-layout flex-1 min-h-0 overflow-hidden">
        {/* First vertical: Inbox Menu */}
          <InboxMenu
            activeSection={activeInboxSection}
            onSectionChange={handleSectionChange}
            showAIAgentSection={aiSectionsEnabled}
            teamId={teamId || undefined}
            onManageTeamInboxes={() => navigate("/settings?section=channels-team-inboxes")}
            onInviteTeammates={() => navigate("/settings?section=team-members")}
          unreadCounts={{
              all: inboxMenuCounts.all,
              inbox: inboxMenuCounts.inbox,
              mentions: inboxMenuCounts.mentions,
              unassigned: inboxMenuCounts.unassigned,
              snoozed: inboxMenuCounts.snoozed,
              closed: inboxMenuCounts.closed,
              aiActive: inboxMenuCounts.aiActive,
              aiRouted: inboxMenuCounts.aiRouted,
              aiResolved: inboxMenuCounts.aiResolved,
              whatsapp: 0,
              phone: 0,
              tickets: 0,
            leadsNew: 0,
            leadsInProgress: 0,
            leadsConverted: 0
          }}
        />
        
        {/* Second vertical: Session list */}
        <ConversationsList
          sessions={sessions}
          unifiedConversations={unifiedConversationsForList}
          loading={loading}
          error={error}
          activeSection={activeInboxSection}
          selectedSession={selectedSession}
          activeSessionId={activeSessionId}
          selectedUnifiedConversation={unifiedConversations.selectedConversation}
          onSelectSession={handleSelectSession}
          onSelectUnifiedConversation={(conversation) => {
            unifiedConversations.selectConversation(conversation);
            if (teamId) {
              if (conversation?.type === 'chat') {
                navigate(
                  {
                    pathname: `/inbox/${teamId}/conversation/${conversation.id}`,
                    search: location.search
                  },
                  { replace: false }
                );
              } else if (conversation?.type === 'email') {
                navigate(
                  {
                    pathname: `/inbox/${teamId}`,
                    search: location.search
                  },
                  { replace: false }
                );
              }
            }

            if (conversation) {
              // For chat conversations, we need to load the messages
              if (conversation.type === 'chat') {
                setActiveSessionId((prev) => (prev === conversation.id ? prev : conversation.id));
                // Extract the session ID from the conversation
                const sessionId = conversation.id;

                // Find the corresponding session
                let matchingSession = sessions.find(s => s.id === sessionId);
                if (!matchingSession) {
                  matchingSession = allSessions.find(
                    s => s.id === sessionId && (!teamId || s.teamId === teamId)
                  );
                }

                // If not found in filtered sessions, try to find in all sessions
                if (!matchingSession) {
                  // Fetch conversation aggregate from Firestore to find widgetId + team data
                  fetchConversationBySessionId(teamId || '', sessionId).then(sessionSummary => {
                    if (sessionSummary) {
                      // Add this session to the current sessions list temporarily
                      setAllSessions(prev => mergeSessionRecords(prev, [sessionSummary]));
                      // Set it as the matching session
                      matchingSession = sessionSummary;

                      // Continue with the session setup
                      setSelectedSession(sessionSummary);
                      clearMessagesIfSwitchingSession(sessionSummary.id);

                      // Convert messages if available
                      if (conversation.originalData &&
                          conversation.type === 'chat' &&
                          typeof conversation.originalData === 'object' &&
                          conversation.originalData !== null &&
                          'messages' in conversation.originalData) {

                        interface ChatConversationData {
                          messages?: Array<{
                            id: string;
                            content: string;
                            senderId: string;
                            timestamp: number;
                            attachments?: Array<{ url: string }>;
                          }>;
                        }

                        const chatConversation = conversation.originalData as ChatConversationData;
                        if (chatConversation.messages && Array.isArray(chatConversation.messages)) {
                          // Convert ChatMessage format to AgentMessage format
                          const convertedMessages: AgentMessage[] = chatConversation.messages.map((msg) => ({
                            id: msg.id,
                            text: msg.content,
                            isUser: msg.senderId === sessionSummary.visitorUid,
                            timestamp: msg.timestamp,
                            sender: msg.senderId === sessionSummary.visitorUid ? 'visitor' :
                                   ['system', 'ai', 'claude-ai', 'assistant', 'bot'].includes(String(msg.senderId || '').toLowerCase()) ? 'bot' : 'agent',
                            visitorUid: sessionSummary.visitorUid,
                            status: 'sent' as const,
                            isInternal: false,
                            fileUrl: msg.attachments?.[0]?.url
                          }));
                          setMessages(convertedMessages);
                        }
                      }
                      return;
                    }

                    getAgentSessions("all", teamId ? [teamId] : undefined)
                      .then((fallbackSessions) => {
                        const fallbackSession = fallbackSessions.find(
                          (session) => session.id === sessionId && (!teamId || session.teamId === teamId)
                        );
                        if (!fallbackSession) return;
                        setAllSessions(prev => mergeSessionRecords(prev, [fallbackSession]));
                        setSelectedSession(fallbackSession);
                        clearMessagesIfSwitchingSession(fallbackSession.id);
                      })
                      .catch((fallbackError) => {
                        logger.warn("Failed RTDB fallback lookup during chat selection", {
                          sessionId,
                          teamId,
                          message:
                            (fallbackError as { message?: string })?.message || String(fallbackError)
                        });
                      });
                  }).catch((error) => {
                    logger.warn('Failed to fetch conversation by session id', {
                      sessionId,
                      message: (error as { message?: string })?.message || String(error)
                    });
                  });
                  return;
                }

                if (matchingSession) {
                  clearMessagesIfSwitchingSession(matchingSession.id);

                  // Set the selected session
                  setSelectedSession(matchingSession);

                  // Convert ChatMessage[] to AgentMessage[] if available
                  if (conversation.originalData &&
                      conversation.type === 'chat' &&
                      typeof conversation.originalData === 'object' &&
                      conversation.originalData !== null &&
                      'messages' in conversation.originalData) {

                    interface ChatConversationData {
                      messages?: Array<{
                        id: string;
                        content: string;
                        senderId: string;
                        timestamp: number;
                        attachments?: Array<{ url: string }>;
                      }>;
                    }

                    const chatConversation = conversation.originalData as ChatConversationData;
                    if (chatConversation.messages && Array.isArray(chatConversation.messages)) {
                      // Convert ChatMessage format to AgentMessage format
                      const convertedMessages: AgentMessage[] = chatConversation.messages.map((msg) => ({
                        id: msg.id,
                        text: msg.content,
                        isUser: msg.senderId === matchingSession!.visitorUid,
                        timestamp: msg.timestamp,
                        sender: msg.senderId === matchingSession!.visitorUid ? 'visitor' :
                               ['system', 'ai', 'claude-ai', 'assistant', 'bot'].includes(String(msg.senderId || '').toLowerCase()) ? 'bot' : 'agent',
                        visitorUid: matchingSession!.visitorUid,
                        status: 'sent' as const,
                        isInternal: false,
                        fileUrl: msg.attachments?.[0]?.url
                      }));
                      setMessages(convertedMessages);
                    }
                  }

                  // Set up real-time listeners for new messages is handled by useEffect
                } else {
                  console.warn("No matching session found for selected conversation");
                  setMessages([]);
                  setSelectedSession(null);
                }
              } else if (conversation.type === 'email') {
                setActiveSessionId("");
                // For email conversations, clear the chat messages and session
                setMessages([]);
                setSelectedSession(null);

                // Make sure the email is properly selected in the useEmailIntegration hook
                // This is handled by the unifiedConversations.selectConversation call above
              }
            } else {
              setActiveSessionId("");
              // If no conversation is selected, clear everything
              setMessages([]);
              setSelectedSession(null);
            }
          }}
          unreadCount={effectiveUnreadCount}
          formatDate={formatDate}
          showUnified={
            activeInboxSection === 'all'
          }
          teamId={teamId || ''} // Pass teamId to ConversationsList, ensuring it's a string
          onSectionChange={handleSectionChange}
          sortDirection={sortDirection} // Pass sortDirection
          toggleSortDirection={toggleSortDirection} // Pass toggleSortDirection
          searchQuery={searchQuery} // Pass search query
          setSearchQuery={setSearchQuery} // Pass setSearchQuery
          loadedMessages={loadedMessages} // Pass loaded messages for search
          timePeriodFilter={timePeriodFilter} // Pass time period filter
          setTimePeriodFilter={setTimePeriodFilter} // Pass setTimePeriodFilter
          onBulkClose={handleBulkClose} // Pass bulk close handler
          onBulkAssign={handleBulkAssign} // Pass bulk assign handler
          teamInboxNameById={teamInboxNameById}
          hasMoreSessions={hasMoreSessions}
          isLoadingMoreSessions={isLoadingMoreSessions}
          onLoadMoreSessions={() => {
            if (!hasMoreSessions || isLoadingMoreSessions) return;
            loadSessions(false);
          }}
        />

        {/* Chat and customer info area with adjusted margins */}
        <div className="agent-dashboard-main flex-1 min-h-0 overflow-hidden">
          <div className="flex flex-1 min-h-0 overflow-hidden">
            {/* Content area - balanced spacing to match inbox menu */}
            <div className="flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden dashboard-card agent-panel chat-panel-shell">
              {activeView === "email" ? (
                <EmailPanel />
              ) : selectedSession || unifiedConversations.selectedConversation ? (
                <AgentChatPanel
                  selectedSession={selectedSession}
                  selectedUnifiedConversation={unifiedConversations.selectedConversation}
                  messages={messages}
                  visitorTyping={visitorTyping}
                  isCustomerPanelCollapsed={isCustomerPanelCollapsed}
                  setIsCustomerPanelCollapsed={setIsCustomerPanelCollapsed}
                  teammates={teammates}
                  onSendMessage={handleSendMessage}
                  onSnoozeSession={handleSnoozeSession}
                  onResolveSession={handleResolveSession}
                  onReopenSession={handleReopenSession}
                  onUpdateLifecycleStatus={handleUpdateLifecycleStatus}
                  workspaceTimezone={
                    teamData?.availability?.timezone ||
                    teamData?.routing?.availability?.timezone ||
                    Intl.DateTimeFormat().resolvedOptions().timeZone
                  }
                  onAcceptSession={async (_session: AgentSession) => {
                    // Optimistically update the selected session state immediately
                    const userId = getCurrentUserId();
                    const user = auth.currentUser;
                    if (userId && user) {
                      setSelectedSession(prev => prev ? {
                        ...prev,
                        status: 'open',
                        ownerType: 'agent',
                        ownerId: userId,
                        handoverState: 'human_engaged',
                        assignmentPending: false,
                        humanFollowUpRequired: false,
                        agentId: userId,
                        assignedUserId: userId,
                        agentName: user.displayName || user.email?.split('@')[0] || 'Agent',
                        agentConnectedAt: Date.now()
                      } : null);
                      setAllSessions(prev => prev.map(session => session.id === _session.id ? {
                        ...session,
                        status: 'open',
                        ownerType: 'agent',
                        ownerId: userId,
                        handoverState: 'human_engaged',
                        assignmentPending: false,
                        humanFollowUpRequired: false,
                        agentId: userId,
                        assignedUserId: userId,
                        agentName: user.displayName || user.email?.split('@')[0] || 'Agent',
                        agentConnectedAt: Date.now()
                      } : session));
                    }
                  }}
                  formatTime={formatTime}
                  formatDate={formatDate}
                  onReplyEmail={handleReplyEmail}
                  onStarEmail={handleStarEmail}
                  onDeleteEmail={handleDeleteEmail}
                  onMarkEmailAsRead={handleMarkEmailAsRead}
                  teamInboxNameById={teamInboxNameById}
                />
              ) : (
                <div className="flex-1 flex items-center justify-center bg-transparent">
                  {showRevenueOnboarding ? (
                    <div className="w-full px-6 py-8">
                      <div className="text-center mb-8">
                        <h3 className="text-2xl font-semibold text-foreground mb-3">Launch your Revenue Workspace</h3>
                        <p className="text-muted-foreground max-w-2xl mx-auto">
                          Set up your live chat, AI agent, and help center to start capturing, qualifying,
                          and converting conversations.
                        </p>
                      </div>
                      <div className="rounded-3xl border border-border bg-card/95 overflow-hidden">
                        <div className="grid grid-cols-1 md:grid-cols-2">
                          {primarySetupActions.map((action, index) => {
                            const Icon = action.icon;
                            const row = Math.floor(index / 2);
                            const col = index % 2;
                            return (
                              <div
                                key={action.title}
                                className={[
                                  "px-6 py-6 md:px-8 md:py-8",
                                  "border-border",
                                  row > 0 ? "border-t" : "",
                                  col > 0 ? "md:border-l" : "",
                                ].filter(Boolean).join(" ")}
                              >
                                <div className="flex items-start gap-4">
                                  <Icon className="h-6 w-6 text-muted-foreground mt-1" />
                                  <div className="flex-1">
                                    <h4 className="text-lg font-semibold text-foreground mb-2">{action.title}</h4>
                                    <p className="text-sm text-muted-foreground mb-4 leading-relaxed">{action.description}</p>
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="border-border bg-muted/30 text-foreground hover:bg-muted rounded-full px-4"
                                      onClick={action.onClick}
                                    >
                                      {action.cta}
                                    </Button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      <div className="mt-6 rounded-2xl border border-border bg-card/80 px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <span className="text-sm text-muted-foreground">Need help optimizing your revenue flows?</span>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-muted-foreground hover:text-foreground hover:bg-muted/40"
                          onClick={() => navigate("/settings?section=help-center")}
                        >
                          Explore setup guide →
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-center">
                      <MessageSquare className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                      <h3 className="text-lg font-medium mb-2 text-foreground">No conversation selected</h3>
                      <p className="text-muted-foreground max-w-md">
                        Select a conversation from the list to view messages
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
    {/* CustomerPanel with proper width handling and small top margin */}
    <div className={`agent-dashboard-right ${(isCustomerPanelCollapsed || showEmptyState) ? 'is-collapsed' : ''} transition-all duration-300 overflow-hidden`}>
              {selectedSession && !isCustomerPanelCollapsed && (
                <CustomerPanel
                  session={selectedSession}
                  onAssignmentSuccess={handleAssignmentSuccess}
                  aiEnabled={aiEntitled}
                  slaPolicy={teamData?.slaPolicy || null}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      <Toaster />
        </div>
      </div>
    </div>
  );
}
