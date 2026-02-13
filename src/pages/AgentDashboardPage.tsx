import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom"; // Import useParams and useNavigate
import { useUnifiedConversations } from "@/hooks/useUnifiedConversations";
import { EmailPanel } from "@/components/email/EmailPanel";
import { InboxMenu } from "@/components/agent-dashboard/InboxMenu";
import { logger } from "@/utils/logger";
import {
  AgentSession,
  AgentMessage,
  getAgentSessionMessages,
  sendAgentMessage,
  markMessagesAsRead,
  listenToSessionMessages,
  listenToAgentTyping,
  endAgentSession,
  reopenChatSession,
  assignChatSession,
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
import { fetchConversationsPage, fetchConversationBySessionId, mapConversationToSession } from "@/services/conversations";
import {
  filterMentionsSessions,
  filterAIInboxSessions,
  filterAIRoutedSessions,
  filterAIAbandonedSessions,
  normalizeStatus,
  isSnoozed,
  loadMessagesForMentions
} from "@/utils/inboxFilters";
import { getPlanById, PlanId } from "@/types/subscription";
import "./AgentDashboardPage.css"; // Import the new CSS file

const fontStack = "\"Sora\", \"Space Grotesk\", \"IBM Plex Sans\", \"Helvetica Neue\", \"Segoe UI\", sans-serif";

const isActiveTeamMemberStatus = (status?: string) => {
  if (!status) return true;
  return status !== "removed" && status !== "invited";
};

type LifecycleStatus = 'open' | 'waiting_customer' | 'waiting_internal' | 'closed';

export default function AgentDashboardPage() {
  // Get URL parameters
  const { teamId: urlTeamId, sessionId: urlSessionId } = useParams<{ teamId: string; sessionId: string }>();
  const navigate = useNavigate();

  // State - Separate all sessions from filtered sessions
  const [allSessions, setAllSessions] = useState<AgentSession[]>([]);
  const [selectedSession, setSelectedSession] = useState<AgentSession | null>(null);
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [, setLoadingMessages] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeInboxSection, setActiveInboxSection] = useState<string>("unassigned");
  const [hasMoreSessions, setHasMoreSessions] = useState(true);
  const [isLoadingMoreSessions, setIsLoadingMoreSessions] = useState(false);
  const [sessionsCursor, setSessionsCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [isBillingAdmin, setIsBillingAdmin] = useState(false);

  // Handle section changes
  const handleSectionChange = (section: string) => {
    setActiveInboxSection(section);
  };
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
  const [gateIntent, setGateIntent] = useState<"agent_send" | "go_live" | null>(null);
  // State to track sort direction for the list
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  // Search state
  const [searchQuery, setSearchQuery] = useState("");

  // Time period filter state
  const [timePeriodFilter, setTimePeriodFilter] = useState<"all" | "recent" | "today" | "yesterday" | "month" | "older">("recent");

  // Bulk action handlers
  const handleBulkClose = useCallback(async (sessionIds: string[]) => {
    try {
      // For each session, determine if it should be closed or reopened based on current status
      for (const sessionId of sessionIds) {
        const session = allSessions.find(s => s.id === sessionId);
        if (session) {
          if (session.status === 'closed' || session.status === 'ended' || session.status === 'resolved') {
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
          await assignChatSession(session.widgetId, session.id, agentId, 'bulk_assign', 'bulk_assign');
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

  // Team handling with proper context
  const teamContext = useTeamContext();

  useEffect(() => {
    if (!teamContext.isInitialized || !teamContext.currentTeamId) return;
    const teamRef = doc(db, "teams", teamContext.currentTeamId);
    const unsubscribe = onSnapshot(teamRef, (snap) => {
      setTeamData(snap.exists() ? snap.data() : null);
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
  const hasAnyTeamSessions = useMemo(() => {
    if (!allSessions.length) return false;
    if (!teamId) return allSessions.length > 0;
    return allSessions.some(session => session.teamId === teamId);
  }, [allSessions, teamId]);
  const showRevenueOnboarding = useMemo(() => {
    if (loading) return false;
    return !hasAnyTeamSessions;
  }, [hasAnyTeamSessions, loading]);

  const setupActions = useMemo(() => ([
    {
      title: "Configure your Widget",
      description: "Control how conversations start — branding, availability, routing, and first responder (human or AI).",
      cta: "Configure Widget",
      icon: Paintbrush,
      onClick: () => navigate("/create-widget"),
    },
    {
      title: "Create your AI Agent",
      description: "Train your AI to qualify leads, book demos, and support customers — 24/7.",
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
    {
      title: "Automate with Rules",
      description: "Route, assign, and trigger actions automatically to respond in real time.",
      cta: "Create Rule",
      icon: Workflow,
      onClick: () => navigate("/settings?section=workflows"),
      span: "full",
    },
  ]), [navigate]);
  const primarySetupActions = useMemo(() => setupActions.slice(0, 4), [setupActions]);
  const showEmptyState = activeView !== "email"
    && !selectedSession
    && !unifiedConversations.selectedConversation;

  useEffect(() => {
    selectedSessionRef.current = selectedSession;
  }, [selectedSession, teamData, isBillingAdmin, teamId]);

  const { canUseAI: aiEntitled, billingBlocked } = getAIEntitlement(teamData);

  const aiSectionsEnabled = useMemo(() => {
    if (!aiConfigLoaded || !aiEntitled) return false;
    return Object.values(widgetAIConfig).some(Boolean);
  }, [aiConfigLoaded, widgetAIConfig, aiEntitled]);

  const showTrialGate = useMemo(() => {
    if (!teamData) return false;
    const status = teamData.subscriptionStatus;
    if (status === "active" || status === "trialing") return false;
    return Boolean(teamData.trialGateTriggeredAt) || gateIntent !== null;
  }, [teamData, gateIntent]);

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
    if (!aiConfigLoaded) return;
    if (!aiSectionsEnabled && ['ai-inbox', 'ai-routed', 'ai-abandoned'].includes(activeInboxSection)) {
      setActiveInboxSection('unassigned');
    }
  }, [aiConfigLoaded, aiSectionsEnabled, activeInboxSection]);

  // Derive filtered sessions from all sessions based on activeInboxSection
  const sessions = useMemo(() => {
    const userId = getCurrentUserId();
    const currentTeamId = teamContext.currentTeamId;
    
    if (!userId || !currentTeamId) {
      return [];
    }
    
    let filteredByInboxSection: AgentSession[] = [];
    const sessionsInTeam = allSessions.filter(session => session.teamId === currentTeamId);
    const aiManagedSessionIds = aiConfigLoaded
      ? new Set([
          ...filterAIInboxSessions(sessionsInTeam, widgetAIConfig),
          ...filterAIRoutedSessions(sessionsInTeam, widgetAIConfig),
          ...filterAIAbandonedSessions(sessionsInTeam, widgetAIConfig),
        ].map(session => session.id))
      : new Set<string>();
    const isClosed = (session: AgentSession) =>
      session.lifecycleStatus === 'closed' || normalizeStatus(session.status) === 'closed';
    const isSnoozedSession = (session: AgentSession) => isSnoozed(session);
    const isAssignmentPending = (session: AgentSession) =>
      session.assignmentPending === true || session.status === 'assigned_pending';
    const isAssignedToMe = (session: AgentSession) =>
      session.agentId === userId || session.assignedUserId === userId;
    const needsAgent = (session: AgentSession) =>
      session.status === 'agent_requested' ||
      session.status === 'in_queue' ||
      (isAssignmentPending(session) && !session.assignedUserId);
    const isActionable = (session: AgentSession) =>
      (needsAgent(session) ||
        isAssignedToMe(session) ||
        session.status === 'agent_connected' ||
        !!session.agentConnectedAt) &&
      !isClosed(session) &&
      !isSnoozedSession(session);

    // First filter by inbox section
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
            !aiManagedSessionIds.has(session.id)
        );
        break;
      case 'unassigned':
        filteredByInboxSection = sessionsInTeam.filter(
          session => needsAgent(session) && !isClosed(session) && !isSnoozedSession(session)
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
      case 'ai-inbox':
        filteredByInboxSection = aiConfigLoaded
          ? filterAIInboxSessions(sessionsInTeam, widgetAIConfig)
          : [];
        break;
      case 'ai-routed':
        filteredByInboxSection = aiConfigLoaded
          ? filterAIRoutedSessions(sessionsInTeam, widgetAIConfig)
          : [];
        break;
      case 'ai-abandoned':
        filteredByInboxSection = aiConfigLoaded
          ? filterAIAbandonedSessions(sessionsInTeam, widgetAIConfig)
          : [];
        break;
      default:
        filteredByInboxSection = sessionsInTeam.filter(isActionable);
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
  }, [allSessions, activeInboxSection, teamContext.currentTeamId, loadedMessages, sortDirection, timePeriodFilter, aiConfigLoaded, widgetAIConfig]);

  // Effect to manage session listeners and data fetching
  useEffect(() => {
    if (!selectedSession) {
      setMessages([]);
      return;
    }

    setLoadingMessages(true);

    const unsubscribeMessages = listenToSessionMessages(
      selectedSession.widgetId,
      selectedSession.id,
      (newMessages) => {
        if (selectedSessionRef.current?.id === selectedSession.id) {
          setMessages(newMessages);
        }
      }
    );

    const unsubscribeTyping = listenToAgentTyping(
      selectedSession.widgetId,
      selectedSession.id,
      (typing) => {
        if (selectedSessionRef.current?.id === selectedSession.id) {
          setVisitorTyping(typing);
        }
      }
    );

    markMessagesAsRead(selectedSession.widgetId, selectedSession.id)
      .catch(console.error)
      .finally(() => setLoadingMessages(false));

    return () => {
      unsubscribeMessages();
      unsubscribeTyping();
    };
  }, [selectedSession, teamData, isBillingAdmin, teamId]);

  // Effect to handle URL-based session selection
  useEffect(() => {
    if (urlTeamId && urlSessionId && teamContext.isInitialized && teamContext.currentTeamId) {
      if (urlTeamId !== teamContext.currentTeamId) {
        // If URL teamId doesn't match current team, switch team or redirect
        logger.warn(`URL teamId (${urlTeamId}) does not match current teamId (${teamContext.currentTeamId}). Attempting to switch team.`);
        teamContext.switchTeam(urlTeamId); // Attempt to switch team
        // After switching, this effect will re-run. If switch fails, the user won't see the session.
        return;
      }

      // Find the session in the currently loaded sessions
      const sessionInState = sessions.find(s => s.id === urlSessionId);
      if (sessionInState) {
        logger.debug("Selecting session from URL:", urlSessionId);
        handleSelectSession(sessionInState);
      } else {
        // If not found in current state, try to fetch it from conversations aggregate
        logger.debug("Session not found in current state, attempting to load conversation for:", urlSessionId);
        fetchConversationBySessionId(urlTeamId, urlSessionId).then(conversation => {
          if (conversation) {
            console.log("Found conversation from Firestore:", urlSessionId);
            setAllSessions(prev => {
              const exists = prev.find(s => s.id === urlSessionId);
              if (!exists) {
                return [...prev, conversation];
              }
              return prev;
            });
            handleSelectSession(conversation);
          } else {
            console.warn("Session from URL not found in conversations:", urlSessionId);
            // Optionally, navigate away or show an error
            // navigate(`/inbox/${urlTeamId}`);
          }
        }).catch(err => {
          console.error("Error fetching conversation for URL session ID:", err);
        });
      }
    }
  }, [urlTeamId, urlSessionId, sessions, teamContext.isInitialized, teamContext.currentTeamId, navigate]);


  // Load sessions and set up real-time listener
  useEffect(() => {
    if (!teamContext.isInitialized || !teamContext.currentTeamId) return;

    const firestore = getFirestore(); // Use getFirestore() without getApp()
    setAiConfigLoaded(false);

    // Initial load of sessions - pass userTeams to avoid duplicate calls
    loadSessions(true);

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
          const aiState = routing.aiState || "off";
          const aiEnabled =
            (firstResponder === "ai" || firstResponder === "hybrid") && aiState !== "off";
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
      const firstPageSessions = snapshot.docs.map(docSnap =>
        mapConversationToSession(docSnap.data(), docSnap.id)
      );
      const lastDoc = snapshot.docs.length > 0 ? snapshot.docs[snapshot.docs.length - 1] : null;

      setAllSessions(prevSessions => {
        const firstPageIds = new Set(firstPageSessions.map(session => session.id));
        const remaining = prevSessions.filter(session => !firstPageIds.has(session.id));

        if (prevSessions.length <= sessionPageSize) {
          setSessionsCursor(lastDoc);
        }

        return [...firstPageSessions, ...remaining];
      });

      const selectedId = selectedSessionRef.current?.id;
      if (selectedId) {
        const updatedSelected = firstPageSessions.find(session => session.id === selectedId);
        if (updatedSelected) {
          setSelectedSession(updatedSelected);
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
  }, [teamContext.isInitialized, teamContext.currentTeamId, sessionPageSize]);

  // Load teammates only after team context is initialized
  useEffect(() => {
    if (teamContext.isInitialized && teamContext.currentTeamId) {
      loadTeammates();
    }
  }, [teamContext.isInitialized, teamContext.currentTeamId]);

  const lastMentionsLoadRef = useRef(0);

  // Load messages for mentions so counts stay accurate
  useEffect(() => {
    if (allSessions.length === 0) return;

    const userId = getCurrentUserId();
    if (!userId) return;

    const now = Date.now();
    const forceRefresh = activeInboxSection === 'mentions';
    if (!forceRefresh && now - lastMentionsLoadRef.current < 60000) return;

    lastMentionsLoadRef.current = now;

    console.log('=== LOADING MESSAGES FOR MENTIONS ===');
    console.log('User ID:', userId);
    console.log('All sessions count:', allSessions.length);
    console.log('Sessions to check:', allSessions.map(s => ({ id: s.id, agentId: s.agentId, assigned: s.agentId === userId })));

    loadMessagesForMentions(allSessions, userId)
      .then(messages => {
        console.log('Loaded messages for mentions:', Object.keys(messages).length, 'sessions');
        console.log('Messages data:', messages);
        setLoadedMessages(messages);
      })
      .catch(error => {
        console.error('Error loading messages for mentions:', error);
      });
  }, [activeInboxSection, allSessions]);

  // Load messages for search when search query is active
  useEffect(() => {
    if (searchQuery && searchQuery.length > 2 && allSessions.length > 0) {
      console.log('=== LOADING MESSAGES FOR SEARCH ===');
      console.log('Search query:', searchQuery);
      console.log('Sessions count:', allSessions.length);

      // Load messages for all sessions to enable content search
      const loadMessagesForSearch = async () => {
        try {
          const messagesMap: Record<string, AgentMessage[]> = {};

          // Load messages for each session in parallel, but limit to avoid overwhelming
          const sessionPromises = allSessions.slice(0, 50).map(async (session) => {
            try {
              const messages = await getAgentSessionMessages(session.widgetId, session.id);
              if (messages.length > 0) {
                messagesMap[session.id] = messages;
              }
            } catch (error) {
              console.warn(`Failed to load messages for session ${session.id}:`, error);
            }
          });

          await Promise.allSettled(sessionPromises);

          console.log('Loaded messages for search:', Object.keys(messagesMap).length, 'sessions');
          setLoadedMessages(prev => ({ ...prev, ...messagesMap }));
        } catch (error) {
          console.error('Error loading messages for search:', error);
        }
      };

      loadMessagesForSearch();
    }
  }, [searchQuery, allSessions]);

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
                console.log('Document path checked:', `users/${ownerId}`);
              }
            } catch (userError: unknown) {
              // Handle permissions error gracefully - skip this user
              const error = userError as { code?: string };
              if (error?.code === 'permission-denied') {
                console.log(`No permission to access profile for owner ${ownerId}, skipping`);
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
                  console.log(`No permission to check presence for owner ${ownerId}, assuming offline`);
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
      console.log('Found team members documents:', teamMembersSnapshot.docs.length);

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
          console.log('Skipping already processed user:', userId);
          continue;
        }

        console.log('Processing team member:', userId, 'with role:', memberData.role);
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

            console.log('Found user profile for', userId, ':', displayName);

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
            console.log(`loadTeammates: ${displayName} member data:`, memberData, '-> status:', memberStatus);
          } else {
            console.log(`loadTeammates: No member document found for ${displayName}, assuming offline`);
            memberStatus = 'offline';
          }
        } catch (memberError: unknown) {
          // Handle permissions error gracefully - just assume offline
          const error = memberError as { code?: string };
          if (error?.code === 'permission-denied') {
            console.log(`No permission to check member status for user ${userId}, assuming offline`);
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

      console.log('Final teammates list:', teamList.map(t => ({ userId: t.userId, name: t.name })));
      setTeammates(teamList);
    } catch (error) {
      console.error('Error loading teammates:', error);
    }
  };

  useEffect(() => {
    if (selectedSession) {
      markMessagesAsRead(selectedSession.widgetId, selectedSession.id).catch(console.error);
      setUnreadCount(prev => ({
        ...prev,
        [selectedSession.id]: 0,
      }));
    }
  }, [selectedSession, messages]);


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

      logger.debug("Conversations loaded:", sessions.length, "sessions");

      setAllSessions(prevSessions => (reset ? sessions : [...prevSessions, ...sessions]));
      setSessionsCursor(lastDoc);
      setHasMoreSessions(hasMore);

      if (reset && sessions.length > 0 && !selectedSession) {
        setSelectedSession(sessions[0]);
      }

      const waitingForReplySessions = sessions.filter(
        s => s.status === "new" || (unreadCount[s.id] && unreadCount[s.id] > 0)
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

  const handleSelectSession = useCallback((session: AgentSession) => {
    if (selectedSession?.id !== session.id) {
      setSelectedSession(session);
    }
  }, [selectedSession?.id]);

  // Handle optimistic assignment updates
  const handleAssignmentSuccess = useCallback((agentId: string, _agentName: string) => {
    if (selectedSession) {
      setSelectedSession(prev => prev ? {
        ...prev,
        assignedUserId: agentId,
        assignmentPending: true,
        assignedByAI: false,
        assignmentReason: 'manual_assign',
        status: 'assigned_pending'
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
        return Promise.resolve();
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
        teamData?.planType === "team_support" &&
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
      console.error("Error sending message:", err);
      toast({
        title: "Error",
        description: "Failed to send message. Please try again.",
      });
      return Promise.reject(err);
    }
  }, [selectedSession]);

  const startTrial = useCallback(async () => {
    if (!teamId) return;
    try {
      await createTrialSubscription({
        planType:
          teamData?.planType === "assist_automate" ? "assist_automate" : "team_support",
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
      const statusHasChanged = session.lifecycleStatus !== lifecycleStatus;
      const statusChangedAt = statusHasChanged ? Date.now() : null;
      const updatePayload: Partial<AgentSession> = {
        lifecycleStatus,
        reminderAt: reminderAt ?? undefined
      };
      if (statusHasChanged) {
        updatePayload.statusChangedBy = userId || null;
        updatePayload.statusChangedAt = statusChangedAt ?? undefined;
      }

      const previousSession = session;

      setSelectedSession(prev =>
        prev && prev.id === session.id ? { ...prev, ...updatePayload } : prev
      );
      setAllSessions(prev =>
        prev.map(s => (s.id === session.id ? { ...s, ...updatePayload } : s))
      );

      try {
        await updateAgentSession(session.widgetId, session.id, updatePayload);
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
    try {
      // Optimistically update the selected session state immediately
      if (selectedSession?.id === session.id) {
        setSelectedSession(prev => prev ? { ...prev, status: 'resolved' } : null);
      }

      // Use the Cloud Function for proper agent capacity management and status updates
      await endAgentSession(session.widgetId, session.id);

      toast({
        title: "Conversation Resolved",
        description: "Conversation has been resolved",
      });
    } catch (error) {
      console.error("Error resolving session:", error);
      // Revert optimistic update on error
      if (selectedSession?.id === session.id) {
        setSelectedSession(prev => prev ? { ...prev, status: 'open' } : null);
      }
      toast({
        title: "Error",
        description: "Failed to resolve conversation",
      });
    }
  }, [selectedSession?.id]);

  const handleReopenSession = useCallback(async (session: AgentSession): Promise<void> => {
    try {
      console.log("Attempting to reopen session:", session.id, "from status:", session.status);

      // Optimistically update the selected session state immediately
      if (selectedSession?.id === session.id) {
        setSelectedSession(prev => prev ? { ...prev, status: 'open' } : null);
      }

      // Use the Cloud Function for proper session reopening
      await reopenChatSession(session.widgetId, session.id);
      console.log("Successfully reopened session via Cloud Function");

      toast({
        title: "Conversation Reopened",
        description: "Conversation has been reopened",
      });
    } catch (error) {
      console.error("Error reopening session:", error);

      // Revert optimistic update on error
      if (selectedSession?.id === session.id) {
        setSelectedSession(prev => prev ? { ...prev, status: 'resolved' } : null);
      }

      toast({
        title: "Error",
        description: "Failed to reopen conversation",
      });
    }
  }, [selectedSession?.id]);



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
        console.error('Email not found:', emailId);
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
      
      await unifiedConversations.emailIntegration.sendEmail(replyData);
    } catch (error) {
      console.error('Error replying to email:', error);
    }
  };

  const handleStarEmail = async (emailId: string, starred: boolean): Promise<void> => {
    try {
      // Find the email in the unified conversations
      const emailConversation = unifiedConversations.unifiedConversations.find(
        c => c.type === 'email' && c.id === emailId
      );
      
      if (!emailConversation) {
        console.error('Email not found:', emailId);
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
        console.error('Email not found:', emailId);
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
      return { all: 0, inbox: 0, mentions: 0, unassigned: 0, snoozed: 0, closed: 0 };
    }

    const sessionsInTeam = allSessions.filter(session => session.teamId === currentTeamId);
    const isClosed = (session: AgentSession) =>
      session.lifecycleStatus === 'closed' || normalizeStatus(session.status) === 'closed';
    const isSnoozedSession = (session: AgentSession) => isSnoozed(session);
    const isAssignmentPending = (session: AgentSession) =>
      session.assignmentPending === true || session.status === 'assigned_pending';
    const isAssignedToMe = (session: AgentSession) =>
      session.agentId === userId || session.assignedUserId === userId;
    const needsAgent = (session: AgentSession) =>
      session.status === 'agent_requested' ||
      session.status === 'in_queue' ||
      (isAssignmentPending(session) && !session.assignedUserId);

    const inboxSessions = sessionsInTeam.filter(
      session => isAssignedToMe(session) && !isClosed(session) && !isSnoozedSession(session)
    );
    const unassignedSessions = sessionsInTeam.filter(
      session => needsAgent(session) && !isClosed(session) && !isSnoozedSession(session)
    );
    const snoozedSessions = sessionsInTeam.filter(isSnoozedSession);
    const closedSessions = sessionsInTeam.filter(isClosed);
    const aiManagedSessionIds = aiConfigLoaded
      ? new Set([
          ...filterAIInboxSessions(sessionsInTeam, widgetAIConfig),
          ...filterAIRoutedSessions(sessionsInTeam, widgetAIConfig),
          ...filterAIAbandonedSessions(sessionsInTeam, widgetAIConfig),
        ].map(session => session.id))
      : new Set<string>();
    const allOpenSessions = sessionsInTeam.filter(
      session =>
        !isClosed(session) &&
        !isSnoozedSession(session) &&
        !aiManagedSessionIds.has(session.id)
    );

    const userEmail = auth.currentUser?.email || '';
    const userName = userEmail.split('@')[0] || 'user';
    const userDisplayName = auth.currentUser?.displayName || userName;
    const mentionsSessions = filterMentionsSessions(sessionsInTeam, loadedMessages, userId, userName, userDisplayName);

    return {
      all: allOpenSessions.length,
      inbox: inboxSessions.length,
      mentions: mentionsSessions.length,
      unassigned: unassignedSessions.length,
      snoozed: snoozedSessions.length,
      closed: closedSessions.length,
    };
  }, [allSessions, loadedMessages, teamContext.currentTeamId, aiConfigLoaded, widgetAIConfig]);

  return (
    <div
      className="relative flex h-screen overflow-hidden bg-background text-foreground"
      style={{ fontFamily: fontStack }}
    >
      <div className="pointer-events-none absolute inset-0 bg-transparent" />
      <div className="relative z-10 flex flex-1 overflow-hidden">
        <div className="agent-dashboard flex flex-1 flex-col overflow-hidden">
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
      <TrialCountdown trialEnd={trialEndTimestamp} planName={trialPlanName} />
      
      <div className="agent-dashboard-layout flex-1 overflow-hidden">
        {/* First vertical: Inbox Menu */}
          <InboxMenu
            activeSection={activeInboxSection}
            onSectionChange={handleSectionChange}
            showAIAgentSection={aiSectionsEnabled}
          unreadCounts={{
              all: inboxMenuCounts.all,
              inbox: inboxMenuCounts.inbox,
              mentions: inboxMenuCounts.mentions,
              unassigned: inboxMenuCounts.unassigned,
              snoozed: inboxMenuCounts.snoozed,
              closed: inboxMenuCounts.closed,
              messenger: unifiedConversations.unreadChatCount,
              email: unifiedConversations.unreadEmailCount,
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
          unifiedConversations={unifiedConversations.unifiedConversations}
          loading={loading}
          error={error}
          activeSection={activeInboxSection}
          selectedSession={selectedSession}
          selectedUnifiedConversation={unifiedConversations.selectedConversation}
          onSelectSession={handleSelectSession}
          onSelectUnifiedConversation={(conversation) => {
            console.log("Dashboard selecting conversation:", conversation);
            unifiedConversations.selectConversation(conversation);

            if (conversation) {
              // For chat conversations, we need to load the messages
              if (conversation.type === 'chat') {
                // Extract the session ID from the conversation
                const sessionId = conversation.id;

                // Find the corresponding session
                console.log("Looking for session:", sessionId);
                console.log("Available sessions:", sessions.map(s => ({ id: s.id, status: s.status })));
                let matchingSession = sessions.find(s => s.id === sessionId);

                // If not found in filtered sessions, try to find in all sessions
                if (!matchingSession) {
                  console.log("Session not found in filtered results, checking all sessions...");
                  // Fetch conversation aggregate from Firestore to find widgetId + team data
                  fetchConversationBySessionId(teamId || '', sessionId).then(sessionSummary => {
                    if (sessionSummary) {
                      console.log("Found conversation:", sessionSummary.id, "with status:", sessionSummary.status);
                      // Add this session to the current sessions list temporarily
                      setAllSessions(prev => {
                        const exists = prev.find(s => s.id === sessionId);
                        if (!exists) {
                          return [...prev, sessionSummary];
                        }
                        return prev;
                      });
                      // Set it as the matching session
                      matchingSession = sessionSummary;

                      // Continue with the session setup
                      setSelectedSession(sessionSummary);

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
                                   msg.senderId === 'system' ? 'bot' : 'agent',
                            visitorUid: sessionSummary.visitorUid,
                            status: 'sent' as const,
                            isInternal: false,
                            fileUrl: msg.attachments?.[0]?.url
                          }));
                          setMessages(convertedMessages);
                        } else {
                          setMessages([]);
                        }
                      } else {
                        setMessages([]);
                      }
                    }
                  }).catch(console.error);
                }

                if (matchingSession) {
                  console.log("Found matching session:", matchingSession.id);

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
                               msg.senderId === 'system' ? 'bot' : 'agent',
                        visitorUid: matchingSession!.visitorUid,
                        status: 'sent' as const,
                        isInternal: false,
                        fileUrl: msg.attachments?.[0]?.url
                      }));
                      setMessages(convertedMessages);
                    } else {
                      setMessages([]);
                    }
                  } else {
                    setMessages([]);
                  }

                  // Set up real-time listeners for new messages is handled by useEffect
                } else {
                  console.warn("No matching session found for conversation:", sessionId);
                  setMessages([]);
                  setSelectedSession(null);
                }
              } else if (conversation.type === 'email') {
                // For email conversations, clear the chat messages and session
                setMessages([]);
                setSelectedSession(null);

                // Make sure the email is properly selected in the useEmailIntegration hook
                // This is handled by the unifiedConversations.selectConversation call above
                console.log("Selected email in dashboard:", conversation.id);
              }
            } else {
              // If no conversation is selected, clear everything
              setMessages([]);
              setSelectedSession(null);
            }
          }}
          unreadCount={unreadCount}
          formatDate={formatDate}
          showUnified={false}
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
          hasMoreSessions={hasMoreSessions}
          isLoadingMoreSessions={isLoadingMoreSessions}
          onLoadMoreSessions={() => {
            if (!hasMoreSessions || isLoadingMoreSessions) return;
            loadSessions(false);
          }}
        />

        {/* Chat and customer info area with adjusted margins */}
        <div className="agent-dashboard-main flex-1 overflow-hidden">
          <div className="flex-1 flex overflow-hidden">
            {/* Content area - balanced spacing to match inbox menu */}
            <div className="flex-1 flex flex-col dashboard-card agent-panel chat-panel-shell overflow-hidden min-w-0">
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
                        agentId: userId,
                        agentName: user.displayName || user.email?.split('@')[0] || 'Agent',
                        agentConnectedAt: Date.now()
                      } : null);
                    }
                  }}
                  formatTime={formatTime}
                  formatDate={formatDate}
                  onReplyEmail={handleReplyEmail}
                  onStarEmail={handleStarEmail}
                  onDeleteEmail={handleDeleteEmail}
                  onMarkEmailAsRead={handleMarkEmailAsRead}
                />
              ) : (
                <div className="flex-1 flex items-center justify-center bg-transparent">
                  {showRevenueOnboarding ? (
                    <div className="w-full px-6 py-8">
                      <div className="text-center mb-8">
                        <h3 className="text-2xl font-semibold text-foreground mb-3">Launch your Revenue Workspace</h3>
                        <p className="text-muted-foreground max-w-2xl mx-auto">
                          Set up your live chat, AI agent, and automation to start capturing, qualifying,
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
