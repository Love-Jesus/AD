export type WorkflowTemplateCategory =
  | "popular"
  | "proactive"
  | "routing"
  | "customer_experience";

type TemplateRuleCondition = {
  type: string;
  value?: any;
};

type TemplateRuleAction = {
  type: string;
  value?: any;
};

export type WorkflowTemplate = {
  id: string;
  name: string;
  description: string;
  icon: string;
  category: WorkflowTemplateCategory;
  defaults: {
    triggerType: string;
    conditions: TemplateRuleCondition[];
    actions: TemplateRuleAction[];
    enabled?: boolean;
  };
};

export const TEMPLATE_CATEGORIES: Array<{ id: WorkflowTemplateCategory; label: string }> = [
  { id: "popular", label: "Popular" },
  { id: "proactive", label: "Proactive messages" },
  { id: "routing", label: "Routing & triage" },
  { id: "customer_experience", label: "Customer experience" },
];

export const TRIGGER_OPTIONS = [
  {
    value: "visitor_lands_on_page",
    label: "Visitor lands on page",
    description: "Runs when a visitor starts a session (or opens messenger)."
  },
  {
    value: "visitor_idle_on_page",
    label: "Visitor idle on page",
    description: "Runs on reminder timing for inactive visitors."
  },
  {
    value: "visitor_opens_messenger",
    label: "Visitor opens messenger",
    description: "Runs when a new conversation is opened from the widget."
  },
  {
    value: "conversation.created",
    label: "Conversation created",
    description: "A new conversation starts in the inbox."
  },
  {
    value: "customer.message",
    label: "Customer message received",
    description: "A visitor sends a new message."
  },
  {
    value: "message.created",
    label: "Any message created",
    description: "All messages from visitors, agents, or the bot."
  },
  {
    value: "status.changed",
    label: "Status changed",
    description: "Conversation status updates."
  },
  {
    value: "assignment.changed",
    label: "Assignment changed",
    description: "Assigned user changes."
  },
  {
    value: "snooze.changed",
    label: "Snooze changed",
    description: "Snooze is set or cleared."
  },
  {
    value: "reminder.due",
    label: "Reminder due",
    description: "A reminder reaches its due time."
  },
  {
    value: "tag.added",
    label: "Tag added",
    description: "A tag is added to the conversation."
  },
  {
    value: "tag.removed",
    label: "Tag removed",
    description: "A tag is removed from the conversation."
  }
];

export const CONDITION_OPTIONS = [
  {
    value: "message_contains",
    label: "Message contains",
    input: "text",
    placeholder: "pricing, refund"
  },
  {
    value: "channel_is",
    label: "Channel is",
    input: "select",
    options: [
      { value: "widget", label: "Widget" },
      { value: "email", label: "Email" },
      { value: "chat", label: "Chat" }
    ]
  },
  {
    value: "widget_id_is",
    label: "Widget ID is",
    input: "text",
    placeholder: "widget_123"
  },
  {
    value: "page_url_contains",
    label: "Page URL contains",
    input: "text",
    placeholder: "/pricing"
  },
  {
    value: "page_url_equals",
    label: "Page URL equals",
    input: "text",
    placeholder: "https://example.com/pricing"
  },
  {
    value: "customer_email_contains",
    label: "Customer email contains",
    input: "text",
    placeholder: "@company.com"
  },
  {
    value: "has_tag",
    label: "Has tag",
    input: "text",
    placeholder: "VIP"
  },
  {
    value: "business_hours",
    label: "Business hours",
    input: "select",
    options: [
      { value: "in", label: "In business hours" },
      { value: "out", label: "Out of business hours" }
    ]
  },
  {
    value: "assigned_is_empty",
    label: "Assigned is",
    input: "select",
    options: [
      { value: "empty", label: "Empty" },
      { value: "not_empty", label: "Not empty" }
    ]
  },
  {
    value: "lifecycle_status_is",
    label: "Lifecycle status is",
    input: "select",
    options: [
      { value: "open", label: "Open" },
      { value: "waiting_customer", label: "Waiting on customer" },
      { value: "waiting_internal", label: "Waiting internal" },
      { value: "closed", label: "Closed" }
    ]
  },
  {
    value: "status_is",
    label: "Status is",
    input: "text",
    placeholder: "active, assigned_pending"
  }
];

export type ActionGroupItem = {
  type: string;
  label: string;
  description: string;
  disabled?: boolean;
};

export const ACTION_GROUPS: Array<{
  label: string;
  description: string;
  items: ActionGroupItem[];
}> = [
  {
    label: "Send",
    description: "Customer-facing replies",
    items: [
      {
        type: "send_message",
        label: "Send message",
        description: "Send a proactive or conversational message from the agent."
      },
      {
        type: "show_quick_replies",
        label: "Show quick replies",
        description: "Suggest reply buttons (comma separated)."
      },
      {
        type: "show_article",
        label: "Show article",
        description: "Suggest one help article URL or slug."
      }
    ]
  },
  {
    label: "Internal",
    description: "Routing and tagging",
    items: [
      {
        type: "assign_user",
        label: "Assign to user",
        description: "Route the conversation to a teammate."
      },
      {
        type: "set_lifecycle_status",
        label: "Set lifecycle status",
        description: "Move the conversation stage."
      },
      {
        type: "add_tag",
        label: "Add tag",
        description: "Apply one or more tags."
      },
      {
        type: "snooze",
        label: "Snooze",
        description: "Pause for a set duration."
      },
      {
        type: "add_note",
        label: "Add internal note",
        description: "Attach a note for the team."
      }
    ]
  },
  {
    label: "Alerts",
    description: "Notify your team",
    items: [
      {
        type: "slack_alert",
        label: "Slack alert",
        description: "Send a Slack notification."
      }
    ]
  }
];

export const ACTION_LABELS: Record<string, string> = {
  send_message: "Send message",
  show_quick_replies: "Show quick replies",
  show_article: "Show article",
  assign_user: "Assign",
  add_tag: "Add tag",
  set_lifecycle_status: "Set lifecycle status",
  snooze: "Snooze",
  slack_alert: "Slack alert",
  add_note: "Add internal note"
};

export const WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    id: "welcome_visitors",
    name: "Greet all visitors",
    description: "Start a conversation for every new visitor.",
    icon: "👋",
    category: "popular",
    defaults: {
      triggerType: "visitor_lands_on_page",
      conditions: [],
      actions: [
        {
          type: "send_message",
          value: { text: "Hi there! How can I help you today?" }
        },
      ],
      enabled: true,
    },
  },
  {
    id: "route_by_channel",
    name: "Route to right team member",
    description: "Assign conversations by source channel.",
    icon: "🔀",
    category: "popular",
    defaults: {
      triggerType: "conversation.created",
      conditions: [
        { type: "channel_is", value: "widget" }
      ],
      actions: [
        { type: "assign_user", value: { userId: "", reason: "" } }
      ],
      enabled: false,
    },
  },
  {
    id: "auto_tag_keywords",
    name: "Auto-tag by keyword",
    description: "Tag conversations that mention specific words.",
    icon: "🏷️",
    category: "popular",
    defaults: {
      triggerType: "customer.message",
      conditions: [
        { type: "message_contains", value: "pricing" }
      ],
      actions: [
        { type: "add_tag", value: "pricing-lead" }
      ],
      enabled: false,
    },
  },
  {
    id: "pricing_help",
    name: "Help on pricing page",
    description: "Offer help when visitors browse pricing.",
    icon: "💰",
    category: "proactive",
    defaults: {
      triggerType: "visitor_lands_on_page",
      conditions: [
        { type: "page_url_contains", value: "/pricing" }
      ],
      actions: [
        {
          type: "send_message",
          value: { text: "Have questions about plans? I can help you find the right one." }
        },
        {
          type: "show_quick_replies",
          value: "Compare plans,Talk to sales"
        }
      ],
      enabled: false,
    },
  },
  {
    id: "idle_nudge",
    name: "Re-engage idle visitors",
    description: "Prompt visitors when they pause for too long.",
    icon: "⏰",
    category: "proactive",
    defaults: {
      triggerType: "visitor_idle_on_page",
      conditions: [],
      actions: [
        {
          type: "send_message",
          value: { text: "Still browsing? I can help if you have any questions." }
        }
      ],
      enabled: false,
    },
  },
  {
    id: "assign_unresponded",
    name: "Escalate unresponded",
    description: "Escalate when conversations remain idle.",
    icon: "🚨",
    category: "routing",
    defaults: {
      triggerType: "reminder.due",
      conditions: [
        { type: "assigned_is_empty", value: false }
      ],
      actions: [
        { type: "add_tag", value: "escalated" },
        { type: "add_note", value: { text: "Escalated due to delayed response." } }
      ],
      enabled: false,
    },
  },
  {
    id: "reply_time_message",
    name: "Show expected reply time",
    description: "Set response expectations at conversation start.",
    icon: "⏱️",
    category: "customer_experience",
    defaults: {
      triggerType: "conversation.created",
      conditions: [],
      actions: [
        {
          type: "send_message",
          value: { text: "Thanks for reaching out. Our team typically replies within a few minutes." }
        }
      ],
      enabled: false,
    },
  },
];
