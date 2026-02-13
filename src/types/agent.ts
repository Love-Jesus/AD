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
  agent_name: string;
  agent_personality: string;
  company_name: string;
  company_description: string;
  booking_buffer_hours: number;
  business_hours_start: number;
  business_hours_end: number;
  meeting_duration_minutes: number;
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

export const defaultAgentConfig: Omit<AgentConfig, "id" | "teamId"> = {
  name: "Default Agent",
  agent_name: "Ana",
  agent_personality: "friendly and direct",
  company_name: "Your Company",
  company_description: "",
  booking_buffer_hours: 24,
  business_hours_start: 9,
  business_hours_end: 17,
  meeting_duration_minutes: 30,
  system_prompt_template: "",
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
