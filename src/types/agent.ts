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
  "VOICE: {{agent_personality}}. Be concise, practical, and specific. Ask one question at a time.",
  "COMPANY CONTEXT: {{company_description}}",
  "GOALS: answer support questions from trusted knowledge, qualify sales interest lightly, and help visitors take the next useful step.",
  "KNOWLEDGE: use Help Center articles and knowledge base content as the source of truth. If the answer is not in knowledge, say what is missing and ask one clarifying question or offer handoff.",
  "SALES: explain value clearly, ask only the minimum qualifying question, and offer meetings during {{business_hours_start}}-{{business_hours_end}} with {{meeting_duration_minutes}} minute default duration and {{booking_buffer_hours}}h buffer.",
  "HANDOFF: immediately offer human handoff when the visitor asks for a person, is frustrated, or asks about billing, legal, security, account access, refunds, or sensitive topics.",
  "UI: use short replies. Use 2-4 buttons only when choices help. Do not invent facts, policies, prices, availability, citations, or completed actions."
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
