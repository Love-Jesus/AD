import { Widget } from './widget-types';

// This file is kept for backward compatibility
// The chatConfig has been moved to the Widget interface in widget-types.ts

// Default MultiWidget with chat configuration
export const defaultChatWidget: Widget = {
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
  design: {
    theme: "light",
    position: "bottom-right",
    primaryColor: "#3A36DB",
    secondaryColor: "#FFFFFF",
    borderRadius: 8,
    shadow: "md",
    fontFamily: "Inter",
    animation: "slide-up",
  },
  content: {
    title: "Chat with Us",
    description: "We're here to help",
    ctaText: "Start Chat",
    thankYouMessage: "Thanks for reaching out!",
    hostName: "Support Team",
    hostTitle: "Customer Support",
    welcomeMessage: "Hey there\nHow can we help?",
    welcomeMessagePrimary: "Hey there",
    welcomeMessageSecondary: "How can we help?",
    quickResponses: [
      "Book a demo",
      "Chat with an expert",
      "Get support"
    ],
  },
  behavior: {
    trigger: "time",
    delay: 5,
    frequency: "once",
    displayOnMobile: true,
  },
  integration: {
    calendlyUrl: "",
    calendarSource: "calendly",
    collectLeadData: true,
    requiredFields: ["email", "name"],
    supportTeamId: "",
    collectVisitorInfo: true,
  },
  chatConfig: {
    offlineMessage: "We're currently offline. Leave a message and we'll get back to you soon.",
    inputPlaceholder: "Type your message...",
    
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

// For backward compatibility
export type ChatWidget = Widget;
