// Widget data type
export type FirstResponderMode = "human" | "ai_first" | "hybrid";
export type WidgetThemeMode = "light" | "dark" | "auto";
export type AIState = "off" | "test" | "live";
export type AwayBehavior = "hideWidget" | "showContactForm" | "allowAI";
export type OfflineMode = "contactForm" | "aiIfEnabled" | "hideWidget";
export type TestAudienceType = "teammates" | "emailDomain" | "queryParam" | "ipAllowList";
export type LiveAudienceType = "all" | "segment";

export interface WidgetTeamMember {
  id: string;
  name: string;
  role?: string;
  avatar: string;
}

export interface WidgetRoutingConfig {
  firstResponder: FirstResponderMode;
  aiState: AIState;
  agentId?: string | null;
  talkToHumanEnabled: boolean;
  handoffPolicy?: {
    onRequest?: boolean;
    onLowConfidence?: boolean;
    onNoAnswer?: boolean;
    onSensitiveTopic?: boolean;
  };
  availability?: {
    timezone?: string;
    schedule?: Array<{ days: number[]; start: string; end: string }>;
    awayBehavior?: AwayBehavior;
  };
  offlineBehavior?: {
    mode?: OfflineMode;
    contactFormFields?: string[];
    autoReplyMessage?: string;
  };
  endUserDisclosure?: {
    showAIBadge?: boolean;
    aiIntroMessage?: string;
    expectationsText?: string;
  };
  rollout?: {
    testModeAudience?: {
      type?: TestAudienceType;
      value?: string;
    };
    liveAudience?: {
      type?: LiveAudienceType;
      segmentId?: string;
    };
    allowedDomains?: string[];
  };
  lastAIPreviewAt?: string | Date | null;
}

export interface Widget {
  id?: string;
  name: string;
  type: string;
  status: 'active' | 'inactive' | 'draft';
  createdAt?: Date;
  updatedAt?: Date;
  connectedUrl?: string;
  connectedDomain?: string;
  allowedOrigins?: string[];
  agentId?: string;
  routing?: WidgetRoutingConfig;
  security?: {
    allowedOrigins?: string[];
  };
  previewState?: 'initial' | 'expanded' | 'confirmation';
  stats?: {
    views: number;
    interactions: number;
    leads: number;
  };
  teamMembers?: WidgetTeamMember[];
  features?: {
    chat?: boolean;
    callMeNow?: boolean;
    scheduleDemo?: boolean;
    helpSearch?: boolean;
    recentConversations?: boolean;
    multiThread?: boolean;
    showAvailabilityStatus?: boolean;
    emojis?: boolean;
    floatingGreeting?: boolean;
    fileAttachments?: boolean;
  };
  triggers?: Array<{
    id: string;
    path: string;
    delay: number;
    message?: string;
    enabled: boolean;
  }>;
  qualification?: {
    enabled: boolean;
    questions: Array<{
      id: string;
      text: string;
      type: 'text' | 'select' | 'email' | 'phone';
      required: boolean;
      options?: string[];
    }>;
  };
  design: {
    theme: WidgetThemeMode;
    position: string;
    homeStyle?: "hero" | "clean";
    primaryColor: string;
    secondaryColor: string;
    backgroundColor?: string;
    textColor?: string;
    hoverColor?: string;
    borderRadius: number;
    shadow: string;
    fontFamily: string;
    animation: string;
    customCSS?: string;
    launcher?: {
      size: number;
      shape: 'circle' | 'rounded-square';
      useGradient: boolean;
      pulseAnimation: boolean;
      iconColor?: string;
    };
    media?: {
      type: 'image' | 'video';
      url: string;
    };
    // Greeting specific fields
    showGreetingAvatar?: boolean;
    greetingAnimation?: boolean;
    greetingShadow?: boolean;
  };
  content: {
    title: string;
    description: string;
    ctaText: string;
    thankYouMessage: string;
    greeting?: string;
    hostName?: string;
    hostTitle?: string;
    hostPhoto?: string;
    hostPhotoLight?: string;
    hostPhotoDark?: string;
    // Support chat specific fields
    welcomeMessage?: string;
    welcomeMessagePrimary?: string;
    welcomeMessageSecondary?: string;
    quickResponses?: string[];
    // Call specific fields
    callbackPhone?: string;
    teamAvailability?: string;
  };
  behavior: {
    trigger: 'time' | 'scroll' | 'exit';
    footerNavScope?: "home_help" | "none" | "all";
    delay: number;
    frequency: 'once' | 'always' | 'custom';
    displayOnMobile: boolean;
    scrollPercentage?: number;
    // Greeting specific fields
    greetingDelay?: number;
    greetingFrequency?: 'once' | 'always';
    greetingOnMobile?: boolean;
    escalationRule?: 'human' | 'demo';
    showAvailabilityStatus?: boolean;
  };
  integration: {
    calendlyUrl: string;
    calendarSource?: 'calendly' | 'google' | 'microsoft' | 'custom';
    collectLeadData: boolean;
    requiredFields: string[];
    // Support chat specific fields
    supportTeamId?: string;
    collectVisitorInfo?: boolean;
    escalationRule?: 'human' | 'demo';
  };
  visibility?: {
    showAllPages: boolean;
    showContains?: string[];
    hideContains?: string[];
  };
  // Chat configuration
  chatConfig?: {
    // General chat settings
    offlineMessage?: string;
    inputPlaceholder?: string;
    startConversationLabel?: string;
    
    // AI settings
    aiWelcomeMessage?: string;
    aiModel?: 'claude' | 'custom';
    aiApiKey?: string;
    
    // Team settings
    teamName?: string;
    responseTime?: string;
    showAgentNames?: boolean;
    showAgentAvatars?: boolean;
    
    // Advanced settings
    requiredVisitorFields?: string[];
    fileAttachmentsEnabled?: boolean;
    maxFileSize?: number;
    allowedFileTypes?: string[];
  };
}

// Widget type
export type WidgetType = 'MultiWidget';

// Default widget template
export const defaultWidget: Widget = {
  name: "New MultiWidget",
  type: "MultiWidget",
  status: "draft",
  teamMembers: [],
  routing: {
    firstResponder: "human",
    aiState: "off",
    agentId: null,
    talkToHumanEnabled: false,
    handoffPolicy: {
      onRequest: false,
      onLowConfidence: true,
      onNoAnswer: true,
      onSensitiveTopic: false
    },
    availability: {
      timezone: "UTC",
      schedule: [{ days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" }],
      awayBehavior: "showContactForm"
    },
    offlineBehavior: {
      mode: "contactForm",
      contactFormFields: ["name", "email", "message"],
      autoReplyMessage: "We'll get back to you shortly."
    },
    endUserDisclosure: {
      showAIBadge: true,
      aiIntroMessage: "You're chatting with an AI assistant.",
      expectationsText: "Ask about pricing, support, or setup."
    },
    rollout: {
      testModeAudience: { type: "teammates" },
      liveAudience: { type: "all" },
      allowedDomains: []
    },
    lastAIPreviewAt: null
  },
  features: {
    chat: true,
    callMeNow: false,
    scheduleDemo: false,
    helpSearch: true,
    recentConversations: false,
    multiThread: false,
    showAvailabilityStatus: true,
    emojis: true,
    floatingGreeting: true,
    fileAttachments: false
  },
  design: {
    theme: "light",
    position: "bottom-right",
    homeStyle: "hero",
    primaryColor: "#6e8efb", // Intercom-style blue
    secondaryColor: "#FFFFFF",
    backgroundColor: "#F9FAFB",
    textColor: "#1F2A44",
    hoverColor: "#5a72c6",
    borderRadius: 16,
    shadow: "md",
    fontFamily: "Inter",
    animation: "slide-up",
    launcher: {
      size: 56,
      shape: "rounded-square",
      useGradient: false,
      pulseAnimation: false,
      iconColor: "#FFFFFF"
    },
    media: undefined,
    showGreetingAvatar: true,
    greetingAnimation: true,
    greetingShadow: true
  },
  content: {
    title: "Chat with Our Team",
    description: "We're here to help you succeed",
    ctaText: "Get Started",
    thankYouMessage: "Thanks for reaching out! We'll be in touch soon.",
    hostName: "Support Team",
    hostTitle: "Customer Success",
    hostPhoto: "",
    hostPhotoLight: "",
    hostPhotoDark: "",
    welcomeMessage: "Hey there\nHow can we help?",
    welcomeMessagePrimary: "Hey there",
    welcomeMessageSecondary: "How can we help?",
    quickResponses: [
      "Support",
      "Sales",
      "Billing",
      "Other"
    ],
    callbackPhone: "",
    teamAvailability: "Monday - Friday, 9am - 5pm",
    greeting: "Hey there"
  },
  behavior: {
    trigger: "time",
    footerNavScope: "home_help",
    delay: 0,
    frequency: "once",
    displayOnMobile: true,
    greetingDelay: 5,
    greetingFrequency: "once",
    greetingOnMobile: true,
    showAvailabilityStatus: true
  },
  integration: {
    calendlyUrl: "",
    calendarSource: "calendly",
    collectLeadData: true,
    requiredFields: ["email", "name"],
    collectVisitorInfo: true,
  },
  visibility: {
    showAllPages: true,
    showContains: [],
    hideContains: ["/checkout", "/login"]
  },
  chatConfig: {
    offlineMessage: "We're currently offline. Leave a message and we'll get back to you soon.",
    inputPlaceholder: "Type your message...",
    startConversationLabel: "Start conversation",
    
    aiWelcomeMessage: "Hello! I'm an AI assistant. I can help answer your questions or connect you with our team.",
    aiModel: 'claude',
    
    teamName: "Support Team",
    responseTime: "Usually responds in a few minutes",
    showAgentNames: true,
    showAgentAvatars: true,
    
    requiredVisitorFields: ["email", "name"],
    fileAttachmentsEnabled: true,
    maxFileSize: 5, // MB
    allowedFileTypes: ["image/*", "application/pdf", ".doc", ".docx", ".xls", ".xlsx"]
  }
};
