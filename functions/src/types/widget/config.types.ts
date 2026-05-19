/**
 * Widget Configuration Types
 * These types define the structure of the widget configuration.
 */

/**
 * Widget Configuration
 * The main configuration object for the widget.
 */
  export interface WidgetConfig {
    base: WidgetBaseConfig;
    design: WidgetDesignConfig;
    features: WidgetFeaturesConfig;
    content: WidgetContentConfig;
    stats: WidgetStats;
    chatConfig?: ChatConfig;
    integration?: WidgetIntegrationConfig;
    type?: string;
    agentId?: string;
    routing?: WidgetRoutingConfig;
    runtime?: WidgetRuntimeConfig;
    visibility?: WidgetVisibilityConfig;
    firebase?: FirebaseClientConfig;
    externalLinks?: any[];
    faqItems?: any[];
    teamMembers?: TeamMember[];
    displayAvatars?: string[]; // Array of avatar URLs for widget home screen display
  }

export interface WidgetVisibilityConfig {
  showAllPages: boolean;
  showContains?: string[];
  hideContains?: string[];
}

/**
 * Firebase Client Configuration
 * Subset of Firebase config needed by the client widget.
 */
export interface FirebaseClientConfig {
  apiKey?: string; // May not be needed if App Check is used
  authDomain?: string;
  databaseURL?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
}

/**
 * Widget Base Configuration
 * Basic information about the widget.
 */
export interface WidgetBaseConfig {
  widgetId: string;
  teamId: string;
  agentId?: string;
  name: string;
  status: 'active' | 'inactive';
  createdAt: string | Date;
  updatedAt: string | Date;
}

/**
 * Widget Design Configuration
 * Visual appearance of the widget.
 */
export interface WidgetDesignConfig {
  colors: {
    primary: string;
    secondary: string;
    text: string;
    background: string;
  };
  position: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
  theme: 'light' | 'dark' | 'auto';
  borderRadius?: number;
  fontFamily?: string;
  shadow?: string | { x: number; y: number; blur: number; spread: number; color: string; };
}

/**
 * Widget Features Configuration
 * Features enabled in the widget.
 */
  export interface WidgetFeaturesConfig {
    helpSearch?: boolean;
    scheduleDemo?: boolean;
    chat: ChatFeatureConfig;
    bookDemo: BookDemoFeatureConfig;
    callMe: CallMeFeatureConfig;
    enhancedFeatures?: { emojis?: { enabled?: boolean }; feedback?: { enabled?: boolean } };
    qualificationQuestions?: { question: string; options: { text: string; value: string }[] }[];
    faqHelper?: { enabled?: boolean; maxQuestions?: number; searchPlaceholder?: string; };
    demoButton?: { enabled?: boolean; title?: string; buttonText?: string; };
    floatingBubble?: { enabled: boolean; };
    voice?: { enabled?: boolean; voice?: string; model?: string; };
  }

export interface WidgetIntegrationConfig {
  calendlyUrl?: string;
  calendarSource?: 'calendly' | 'google' | 'microsoft' | 'custom';
}

/**
 * Chat Feature Configuration
 * Configuration for the chat feature.
 */
export interface ChatFeatureConfig {
  enabled: boolean;
  greeting?: string;
  teamName?: string;
  agentName?: string;
  agentAvatar?: string;
  // Added missing properties based on usage in widget-config.ts and widget.js
  quickReplies?: { text: string; value: string }[];
  supportOptions?: { text: string; value: string }[];
  demoOptions?: { text: string; value: string }[];
  callOptions?: { text: string; value: string }[];
  officeHours?: { start: string; end: string; timezone: string };
  calendlyUrl?: string; // Also add calendlyUrl here as it relates to chat/demo flow
  initialGreeting?: string;
  initialAgentName?: string;
  initialAgentQuestion?: string;
  initialAgentAvatar?: string;
  initialButtons?: { text: string; action: string; }[];
  
  // Multi-Chat Configuration
  maxConcurrentChatsDefault?: number; // Default concurrent chat limit for agents (e.g., 2-3)
  enableMultiChat?: boolean; // Enable/disable multi-chat functionality
  
  // Department Routing Configuration
  enableDepartmentRouting?: boolean; // Enable/disable department routing buttons
  departmentOptions?: { text: string; value: string; priority?: 'high' | 'normal' | 'low' }[]; // Options for department routing with priority
  
  // Overflow Configuration (Sales-focused approach)
  enableOverflow?: boolean; // Enable overflow instead of traditional queue
  overflowMessage?: string; // Custom message when triggering overflow
  enableOverflowCallback?: boolean; // Allow callback scheduling from overflow
  overflowFormFields?: ('name' | 'email' | 'phone' | 'company' | 'description')[]; // Fields to collect in overflow
  
  // Queue Configuration (Traditional approach - now optional)
  queueEnabled?: boolean; // Enable traditional queue (default: false for sales-first approach)
  queueTimeoutSeconds?: number;
  fallbackMessage?: string;
  enableCallbackOption?: boolean;
  
  // Assignment Strategy
  assignmentStrategy?: 'round-robin' | 'least-busy' | 'skill-based' | 'capacity-aware';
}

export type FirstResponderMode = 'human' | 'ai_first' | 'hybrid';
export type AIState = 'off' | 'test' | 'live';
export type AwayBehavior = 'hideWidget' | 'showContactForm' | 'allowAI';
export type OfflineMode = 'contactForm' | 'aiIfEnabled' | 'hideWidget';
export type TestAudienceType = 'teammates' | 'emailDomain' | 'queryParam' | 'ipAllowList';
export type LiveAudienceType = 'all' | 'segment';

export interface WidgetRoutingConfig {
  firstResponder: FirstResponderMode;
  aiState: AIState;
  agentId?: string | null;
  talkToHumanEnabled: boolean;
  handoffPolicy?: {
    onRequest: boolean;
    onLowConfidence: boolean;
    onNoAnswer: boolean;
    onSensitiveTopic?: boolean;
  };
  availability?: {
    timezone: string;
    schedule: Array<{ days: number[]; start: string; end: string }>;
    awayBehavior: AwayBehavior;
  };
  offlineBehavior?: {
    mode: OfflineMode;
    contactFormFields?: string[];
    autoReplyMessage?: string;
  };
  endUserDisclosure?: {
    showAIBadge: boolean;
    aiIntroMessage?: string;
    expectationsText?: string;
  };
  rollout?: {
    testModeAudience?: {
      type: TestAudienceType;
      value?: string;
    };
    liveAudience?: {
      type: LiveAudienceType;
      segmentId?: string;
    };
    allowedDomains?: string[];
  };
  lastAIPreviewAt?: string | Date | null;
}

export interface WidgetRuntimeConfig {
  ai?: {
    enabled: boolean;
    state: AIState;
    firstResponder: FirstResponderMode;
    agentId?: string | null;
    agentName?: string;
    agentAvatar?: string;
    disclosure?: WidgetRoutingConfig['endUserDisclosure'];
    handoffPolicy?: WidgetRoutingConfig['handoffPolicy'];
    talkToHumanEnabled?: boolean;
    availability?: WidgetRoutingConfig['availability'];
    offlineBehavior?: WidgetRoutingConfig['offlineBehavior'];
    rollout?: WidgetRoutingConfig['rollout'];
  };
}

/**
 * Book Demo Feature Configuration
 * Configuration for the book demo feature.
 */
export interface BookDemoFeatureConfig {
  enabled: boolean;
  calendlyUrl?: string;
  title?: string;
  description?: string;
}

/**
 * Call Me Feature Configuration
 * Configuration for the call me feature.
 */
export interface CallMeFeatureConfig {
  enabled: boolean;
  mode?: 'single' | 'team';
  responseType?: 'asap' | 'fixed-time';
  responseTime?: number;
  qualificationEnabled?: boolean;
  qualificationOptions?: QualificationOption[];
  team?: {
    members: TeamMember[];
    displayMode?: 'grid' | 'list';
  };
  messages?: {
    title?: string;
    description?: string;
    asapMessage?: string;
    fixedTimeMessage?: string;
    qualificationPrompt?: string;
  };
}

/**
 * Qualification Option
 * Option for qualifying a call request.
 */
export interface QualificationOption {
  id: string;
  label: string;
  description?: string;
  icon?: string;
}

/**
 * Team Member
 * Member of the team that can be contacted.
 */
export interface TeamMember {
  id: string;
  name: string;
  role?: 'sales' | 'support' | 'general' | string; // Enhanced role for department routing
  avatar?: string;
  photoURL?: string;
  department?: string;
  jobRole?: string;
  fcmToken?: string; // For push notifications
  isAvailable?: boolean; // Agent availability status
  displayName?: string; // Used in agent-notification.ts
  
  // Multi-Chat Support
  maxConcurrentChats?: number; // Individual agent's concurrent chat limit (overrides default)
  activeChatCount?: number; // Current number of active chats assigned to this agent
  currentChatSessionIds?: string[]; // Array of currently assigned chat session IDs
  
  // Legacy field for backward compatibility
  currentChatSessionId?: string | null; // Deprecated: use currentChatSessionIds instead
  
  // Agent Status Tracking
  lastActive?: number; // Timestamp of last activity
  status?: 'online' | 'offline' | 'busy' | 'away'; // Agent status
}

/**
 * Widget Content Configuration
 * Text content of the widget.
 */
export interface WidgetContentConfig {
  greeting: string;
  tagline: string;
  labels: {
    chat: string;
    bookDemo: string;
    callMe: string;
  };
}

/**
 * Widget Statistics
 * Usage statistics for the widget.
 */
export interface WidgetStats {
  views: number;
  interactions: number;
  leads: number;
  lastUpdated: string | Date;
}

/**
 * Chat Configuration
 * Configuration for the chat feature.
 */
export interface ChatConfig {
  offlineMessage?: string;
  inputPlaceholder?: string;
  aiWelcomeMessage?: string;
  aiModel?: 'claude' | 'custom';
  aiApiKey?: string;
  teamName?: string;
  responseTime?: string;
  startConversationLabel?: string;
  showAgentNames?: boolean;
  showAgentAvatars?: boolean;
  requiredVisitorFields?: string[];
  fileAttachmentsEnabled?: boolean;
  maxFileSize?: number;
  allowedFileTypes?: string[];
  enabled?: boolean; // Added missing 'enabled' property
  initialGreeting?: string;
  initialAgentName?: string;
  initialAgentQuestion?: string;
  initialAgentAvatar?: string;
  initialButtons?: { text: string; action: string; }[];
  handoff?: {
    buttonDelay?: number; // Number of AI replies before showing "Talk to human"
    promptMessage?: string; // Message shown when offering handoff
    queueMessage?: string; // Message shown when queued
    ratingTriggerEnabled?: boolean; // Show handoff prompt after low rating
    ratingThreshold?: number; // e.g., 3 for <=3 stars
    capture?: {
      enabled?: boolean;
      fields?: {
        name?: boolean;
        email?: boolean;
        phone?: boolean;
        reason?: boolean;
        description?: boolean;
      };
      emailRequired?: boolean;
      phoneRequired?: boolean;
      reasonRequired?: boolean;
      reasonOptions?: string[];
      privacyNote?: string;
    };
  };
}

/**
 * Agent Session
 * Enhanced session interface for multi-chat and overflow support.
 */
export interface AgentSession {
  id: string;
  widgetId: string;
  teamId: string;
  visitorUid: string;
  status: 'open' | 'waiting_on_customer' | 'waiting_on_team' | 'resolved';
  ownerType?: 'ai' | 'queue' | 'agent' | 'none';
  ownerId?: string | null;
  handoverState?: 'none' | 'requested' | 'queued_for_human' | 'human_engaged';
  modeAtCreation?: 'human' | 'hybrid' | 'ai_first';
  allowAIAtCreation?: boolean;
  humanFollowUpRequired?: boolean;
  routingSnapshot?: {
    firstResponder: 'human' | 'hybrid' | 'ai_first';
    aiState: string;
    routingAllowsAI: boolean;
    availabilityDecision?: 'human_available' | 'human_unavailable' | 'unknown';
    evaluatedAt: number;
  } | null;
  ownershipUpdatedAt?: number;
  statusUpdatedAt?: number;
  agentId?: string;
  agentName?: string;
  assignedAt?: number;
  createdAt: number;
  updatedAt: number;
  snoozeUntil?: number;
  
  // Department Routing
  chatType?: 'sales' | 'support' | 'general'; // Department/intent classification
  priority?: 'high' | 'normal' | 'low'; // Priority level for routing
  
  // Overflow Handling
  overflowTriggeredAt?: number; // Timestamp when overflow was triggered
  overflowData?: OverflowData; // Collected visitor information during overflow
  
  // Visitor Information
  visitorInfo?: {
    name?: string;
    email?: string;
    phone?: string;
    company?: string;
    description?: string;
    ipAddress?: string;
    userAgent?: string;
    referrer?: string;
  };
}

/**
 * Overflow Data
 * Information collected when a chat enters overflow state.
 */
export interface OverflowData {
  name?: string;
  email?: string;
  phone?: string;
  company?: string;
  description?: string;
  preferredContactMethod?: 'email' | 'phone' | 'chat';
  urgency?: 'low' | 'medium' | 'high';
  bestTimeToContact?: string;
  collectedAt: number; // Timestamp when data was collected
  followUpRequested?: boolean; // Whether visitor requested follow-up
}

/**
 * Agent Message
 * Enhanced message interface for multi-chat context.
 */
export interface AgentMessage {
  id: string;
  sessionId: string;
  text: string;
  isUser: boolean;
  timestamp: number;
  sender: string;
  visitorUid: string;
  status?: 'sent' | 'delivered' | 'read';
  isInternal?: boolean; // Internal agent notes not visible to visitor
  messageType?: 'text' | 'system' | 'overflow_form' | 'department_selection';
}
