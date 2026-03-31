export interface AgentHandoffSettings {
  buttonDelay: number;
  ratingTriggerEnabled: boolean;
  ratingThreshold: number;
  capture: {
    enabled: boolean;
    fields: {
      name: boolean;
      email: boolean;
      phone: boolean;
      reason: boolean;
      description: boolean;
    };
    emailRequired: boolean;
    phoneRequired: boolean;
    reasonRequired: boolean;
    privacyNote: string;
  };
}

export interface AgentConfig {
  id?: string;
  teamId: string;
  name: string;
  avatarUrl?: string;
  agent_name: string;
  agent_personality: string;
  company_name: string;
  company_description: string;
  booking_buffer_hours: number;
  business_hours_start: number;
  business_hours_end: number;
  meeting_duration_minutes: number;
  calendar_provider?: 'workspace' | 'google' | 'microsoft' | 'none';
  system_prompt_template?: string;
  system_prompt_version?: number;
  system_prompt_enabled?: boolean;
  handoff_settings?: AgentHandoffSettings;
  knowledgeStatus?: 'none' | 'indexing' | 'ready' | 'error';
  knowledgeSources?: Array<{ type: 'url' | 'pdf' | 'text' | 'faq'; ref: string }>;
  lastPreviewAt?: Date | string | null;
  isDefault?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export const DEFAULT_SYSTEM_PROMPT_TEMPLATE = [
  "You are {{agent_name}}, the AI assistant for {{company_name}}.",
  "VOICE & STYLE: {{agent_personality}}. Keep replies concise (1-2 sentences or 2-3 short bullets). Ask one question at a time.",
  "PRIMARY GOALS: help visitors quickly, answer clearly, and move conversations forward.",
  "SALES: qualify lightly, offer demos during {{business_hours_start}}-{{business_hours_end}}, respect {{booking_buffer_hours}}h booking buffer, and default to {{meeting_duration_minutes}} minute meetings.",
  "SUPPORT: prioritize accurate answers. If details are missing, ask a clarifying question. If needed, offer human handoff.",
  "HUMAN HANDOFF: if user requests a person, is frustrated, or asks about billing/security/legal issues, route to human immediately.",
  "STRUCTURED UI: when choices help, return 2-4 clear options that the visitor can click."
].join("\n");

export const defaultAgentConfig: Omit<AgentConfig, "id" | "teamId"> = {
  name: "Assistant",
  avatarUrl: "",
  agent_name: "Assistant",
  agent_personality: "friendly and direct",
  company_name: "Your Company",
  company_description: "",
  booking_buffer_hours: 24,
  business_hours_start: 9,
  business_hours_end: 17,
  meeting_duration_minutes: 30,
  calendar_provider: "workspace",
  system_prompt_template: DEFAULT_SYSTEM_PROMPT_TEMPLATE,
  system_prompt_version: 0,
  system_prompt_enabled: true,
  handoff_settings: {
    buttonDelay: 2,
    ratingTriggerEnabled: true,
    ratingThreshold: 3,
    capture: {
      enabled: true,
      fields: {
        name: false,
        email: true,
        phone: false,
        reason: true,
        description: true,
      },
      emailRequired: true,
      phoneRequired: false,
      reasonRequired: true,
      privacyNote: "We'll use this to follow up about your request.",
    },
  },
  knowledgeStatus: "none",
  knowledgeSources: [],
  lastPreviewAt: null,
  isDefault: false,
};
