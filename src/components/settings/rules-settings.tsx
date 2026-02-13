import { useEffect, useMemo, useRef, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  Timestamp
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { formatDistanceToNow } from "date-fns";
import {
  CheckCircle2,
  Copy,
  GripVertical,
  Loader2,
  MoreHorizontal,
  Plus,
  Sparkles,
  Trash2,
  TriangleAlert,
  Workflow
} from "lucide-react";
import { db, functions } from "@/lib/firebase";
import { useAuth } from "@/lib/useAuth";
import { getPrimaryTeamId } from "@/services/getUserTeams";
import { getCurrentUserId } from "@/services/permissions";
import { getTeamMembers } from "@/services/teamMembers";
import { getUserProfiles } from "@/services/users";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/use-toast";

const createLocalId = () => Math.random().toString(36).slice(2, 10);

const TRIGGER_OPTIONS = [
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

const CONDITION_OPTIONS = [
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

type ActionGroupItem = {
  type: string;
  label: string;
  description: string;
  disabled?: boolean;
};

const ACTION_GROUPS: Array<{
  label: string;
  description: string;
  items: ActionGroupItem[];
}> = [
  {
    label: "Send",
    description: "Customer-facing replies",
    items: [
      {
        type: "ai_reply",
        label: "Let Adealo AI answer",
        description: "AI handles the response and escalates if unsure.",
        disabled: true
      },
      {
        type: "send_message",
        label: "Send message",
        description: "Send a one-off message.",
        disabled: true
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

const ACTION_LABELS: Record<string, string> = {
  assign_user: "Assign",
  add_tag: "Add tag",
  set_lifecycle_status: "Set lifecycle status",
  snooze: "Snooze",
  slack_alert: "Slack alert",
  add_note: "Add internal note"
};

type RuleCondition = {
  type: string;
  value?: any;
};

type RuleAction = {
  type: string;
  value?: any;
};

type RuleDoc = {
  id: string;
  name?: string;
  enabled?: boolean;
  priority?: number;
  triggerType?: string;
  conditions?: RuleCondition[];
  actions?: RuleAction[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  createdBy?: string;
};

type RuleConditionDraft = RuleCondition & { id: string };

type RuleActionDraft = RuleAction & { id: string };

type RuleDraft = {
  id: string;
  name: string;
  enabled: boolean;
  priority: number;
  triggerType: string;
  conditions: RuleConditionDraft[];
  actions: RuleActionDraft[];
};

type RuleStats = {
  lastFiredAt?: Date | null;
  firedToday?: number;
};

type SimulationConditionResult = {
  index: number;
  type: string;
  passed: boolean;
  detail?: string;
};

type SimulationActionResult = {
  type: string;
  willRun: boolean;
};

type SimulationResponse = {
  matched: boolean;
  triggerMatched: boolean;
  conditions: SimulationConditionResult[];
  actions: SimulationActionResult[];
  dryRun: boolean;
};

type TeamMemberOption = {
  id: string;
  label: string;
  email?: string;
};

const DEFAULT_PRIORITY_STEP = 10;

const getTriggerMeta = (value: string) =>
  TRIGGER_OPTIONS.find((trigger) => trigger.value === value);

const getConditionMeta = (value: string) =>
  CONDITION_OPTIONS.find((condition) => condition.value === value);

const getDefaultConditionValue = (type: string) => {
  switch (type) {
    case "channel_is":
      return "widget";
    case "business_hours":
      return { mode: "in" };
    case "assigned_is_empty":
      return true;
    case "lifecycle_status_is":
      return "open";
    default:
      return "";
  }
};

const getDefaultActionValue = (type: string) => {
  switch (type) {
    case "assign_user":
      return { userId: "", reason: "" };
    case "add_tag":
      return "";
    case "set_lifecycle_status":
      return "open";
    case "snooze":
      return { hours: 24 };
    case "slack_alert":
      return { text: "", channelId: "", throttleMinutes: 2 };
    case "add_note":
      return { text: "" };
    default:
      return "";
  }
};

const conditionValueIsEmpty = (condition: RuleConditionDraft) => {
  if (condition.type === "assigned_is_empty") {
    return condition.value === undefined || condition.value === null;
  }
  if (condition.type === "business_hours") {
    return !condition.value || !condition.value.mode;
  }
  if (typeof condition.value === "string") {
    return condition.value.trim().length === 0;
  }
  return condition.value === undefined || condition.value === null;
};

const actionValueIsEmpty = (action: RuleActionDraft) => {
  switch (action.type) {
    case "assign_user":
      return !action.value || !action.value.userId;
    case "add_tag":
      return !action.value || String(action.value).trim().length === 0;
    case "set_lifecycle_status":
      return !action.value || String(action.value).trim().length === 0;
    case "snooze":
      return !action.value || (!action.value.hours && !action.value.minutes);
    case "slack_alert":
      return !action.value || String(action.value.text || "").trim().length === 0;
    case "add_note":
      return !action.value || String(action.value.text || "").trim().length === 0;
    default:
      return true;
  }
};

const mapRuleToDraft = (rule: RuleDoc): RuleDraft => ({
  id: rule.id,
  name: rule.name || "Untitled rule",
  enabled: rule.enabled ?? true,
  priority: rule.priority ?? DEFAULT_PRIORITY_STEP,
  triggerType: rule.triggerType || "",
  conditions: (rule.conditions || []).map((condition) => ({
    id: createLocalId(),
    type: condition.type,
    value: condition.value
  })),
  actions: (rule.actions || []).map((action) => ({
    id: createLocalId(),
    type: action.type,
    value: action.value
  }))
});

const buildRulePayload = (draft: RuleDraft) => ({
  name: draft.name.trim() || "Untitled rule",
  enabled: draft.enabled,
  priority: draft.priority,
  triggerType: draft.triggerType,
  conditions: draft.conditions.map((condition) => ({
    type: condition.type,
    value: condition.value
  })),
  actions: draft.actions.map((action) => ({
    type: action.type,
    value: action.value
  })),
  updatedAt: serverTimestamp(),
  updatedBy: getCurrentUserId()
});

export function RulesSettings() {
  const { user } = useAuth();
  const [teamId, setTeamId] = useState<string | null>(null);
  const [rules, setRules] = useState<RuleDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeRuleId, setActiveRuleId] = useState<string | null>(null);
  const [draftRule, setDraftRule] = useState<RuleDraft | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [ruleStats, setRuleStats] = useState<Record<string, RuleStats>>({});
  const [teamMembers, setTeamMembers] = useState<TeamMemberOption[]>([]);
  const [isActionDrawerOpen, setIsActionDrawerOpen] = useState(false);
  const [draggingRuleId, setDraggingRuleId] = useState<string | null>(null);
  const [dragOverRuleId, setDragOverRuleId] = useState<string | null>(null);
  const [simulationConversationId, setSimulationConversationId] = useState("");
  const [simulationMessage, setSimulationMessage] = useState("");
  const [simulationResults, setSimulationResults] = useState<SimulationResponse | null>(null);
  const [simulationLoading, setSimulationLoading] = useState(false);
  const [recentConversations, setRecentConversations] = useState<
    { id: string; label: string }[]
  >([]);

  const reorderGuard = useRef(false);
  const pendingRules = useRef<RuleDoc[] | null>(null);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    let unsubscribeRules = () => {};
    const load = async () => {
      try {
        const resolvedTeamId = await getPrimaryTeamId();
        setTeamId(resolvedTeamId);

        const rulesQuery = query(
          collection(db, "teams", resolvedTeamId, "rules"),
          orderBy("priority", "asc")
        );

        unsubscribeRules = onSnapshot(rulesQuery, (snapshot) => {
          const nextRules: RuleDoc[] = snapshot.docs.map((docSnap) => ({
            ...(docSnap.data() as RuleDoc),
            id: docSnap.id
          }));

          if (reorderGuard.current) {
            pendingRules.current = nextRules;
            return;
          }

          setRules(nextRules);
        });
      } catch (error) {
        console.error("Failed to load rules:", error);
      } finally {
        setLoading(false);
      }
    };

    load();

    return () => {
      unsubscribeRules();
    };
  }, [user]);

  useEffect(() => {
    if (!teamId) return;
    let cancelled = false;

    const loadMembers = async () => {
      try {
        const members = await getTeamMembers(teamId);
        const userIds = members
          .map((member) => member.userId)
          .filter((id): id is string => Boolean(id));

        const profiles = await getUserProfiles(userIds);
        const profileMap = new Map(
          profiles.map((profile) => [profile.uid, profile])
        );

        const options: TeamMemberOption[] = members
          .filter((member) => member.userId && profileMap.has(member.userId))
          .map((member) => {
            const profile = profileMap.get(member.userId!);
            return {
              id: member.userId!,
              label: profile?.displayName || profile?.email || "Teammate",
              email: profile?.email
            };
          })
          .sort((a, b) => a.label.localeCompare(b.label));

        if (!cancelled) {
          setTeamMembers(options);
        }
      } catch (error) {
        console.warn("Failed to load team members:", error);
      }
    };

    loadMembers();

    return () => {
      cancelled = true;
    };
  }, [teamId]);

  useEffect(() => {
    if (!teamId) return;
    let cancelled = false;

    const loadRecentConversations = async () => {
      try {
        const conversationsRef = collection(
          db,
          "teams",
          teamId,
          "conversations"
        );
        const conversationsQuery = query(
          conversationsRef,
          orderBy("lastActivityAt", "desc"),
          limit(8)
        );
        const snapshot = await getDocs(conversationsQuery);
        const options = snapshot.docs.map((docSnap) => {
          const data = docSnap.data() || {};
          const visitor = data.visitor || {};
          const labelParts = [
            visitor.name || visitor.email || "Visitor",
            docSnap.id.slice(0, 6)
          ];
          return {
            id: docSnap.id,
            label: labelParts.filter(Boolean).join(" · ")
          };
        });
        if (!cancelled) {
          setRecentConversations(options);
        }
      } catch (error) {
        console.warn("Failed to load recent conversations:", error);
      }
    };

    loadRecentConversations();

    return () => {
      cancelled = true;
    };
  }, [teamId]);

  useEffect(() => {
    if (!rules.length) {
      setActiveRuleId(null);
      setDraftRule(null);
      return;
    }

    if (!activeRuleId || !rules.some((rule) => rule.id === activeRuleId)) {
      const nextId = rules[0].id;
      setActiveRuleId(nextId);
      setDraftRule(mapRuleToDraft(rules[0]));
      setIsDirty(false);
      return;
    }

    const activeRule = rules.find((rule) => rule.id === activeRuleId);
    if (activeRule && !isDirty) {
      setDraftRule(mapRuleToDraft(activeRule));
    }
  }, [rules, activeRuleId, isDirty]);

  const validation = useMemo(() => {
    if (!draftRule) {
      return {
        isValid: false,
        errors: ["Select a rule to edit."],
        conditionErrors: new Map<string, string>(),
        actionErrors: new Map<string, string>()
      };
    }

    const errors: string[] = [];
    const conditionErrors = new Map<string, string>();
    const actionErrors = new Map<string, string>();

    if (!draftRule.triggerType) {
      errors.push("Select a trigger.");
    }

    if (draftRule.actions.length === 0) {
      errors.push("Add at least one action.");
    }

    draftRule.conditions.forEach((condition) => {
      if (!condition.type) {
        conditionErrors.set(condition.id, "Choose a condition type.");
        return;
      }
      if (conditionValueIsEmpty(condition)) {
        conditionErrors.set(condition.id, "Enter a value.");
      }
    });

    draftRule.actions.forEach((action) => {
      if (!action.type) {
        actionErrors.set(action.id, "Choose an action type.");
        return;
      }
      if (actionValueIsEmpty(action)) {
        actionErrors.set(action.id, "Complete the action fields.");
      }
    });

    return {
      isValid: errors.length === 0 && conditionErrors.size === 0 && actionErrors.size === 0,
      errors,
      conditionErrors,
      actionErrors
    };
  }, [draftRule]);

  useEffect(() => {
    if (!teamId || rules.length === 0) return;
    let cancelled = false;

    const loadStats = async () => {
      const statsEntries = await Promise.all(
        rules.map(async (rule) => {
          try {
            const runsRef = collection(db, "teams", teamId, "rule_runs");
            const lastRunQuery = query(
              runsRef,
              where("ruleId", "==", rule.id),
              orderBy("createdAt", "desc"),
              limit(1)
            );
            const lastSnap = await getDocs(lastRunQuery);
            const lastDoc = lastSnap.docs[0];
            const lastFiredAt = lastDoc?.data()?.createdAt?.toDate?.() || null;

            const startOfDay = new Date();
            startOfDay.setHours(0, 0, 0, 0);
            const countQuery = query(
              runsRef,
              where("ruleId", "==", rule.id),
              where("createdAt", ">=", Timestamp.fromDate(startOfDay))
            );
            const countSnap = await getDocs(countQuery);

            return [rule.id, { lastFiredAt, firedToday: countSnap.size }] as const;
          } catch (error) {
            console.warn("Rule stats query failed:", error);
            return [rule.id, { lastFiredAt: null, firedToday: undefined }] as const;
          }
        })
      );

      if (cancelled) return;

      const nextStats: Record<string, RuleStats> = {};
      statsEntries.forEach(([ruleId, stat]) => {
        nextStats[ruleId] = stat;
      });
      setRuleStats(nextStats);
    };

    loadStats();

    return () => {
      cancelled = true;
    };
  }, [teamId, rules]);

  const handleSelectRule = (ruleId: string) => {
    if (ruleId === activeRuleId) return;
    if (isDirty) {
      const confirmSwitch = window.confirm(
        "You have unsaved changes. Switch rules and lose them?"
      );
      if (!confirmSwitch) return;
    }
    setActiveRuleId(ruleId);
    const rule = rules.find((item) => item.id === ruleId);
    setDraftRule(rule ? mapRuleToDraft(rule) : null);
    setIsDirty(false);
  };

  const handleCreateRule = async () => {
    if (!teamId) return;
    try {
      const maxPriority = rules.reduce(
        (acc, rule) => Math.max(acc, rule.priority ?? 0),
        0
      );
      const docRef = await addDoc(collection(db, "teams", teamId, "rules"), {
        name: "New rule",
        enabled: true,
        priority: maxPriority + DEFAULT_PRIORITY_STEP,
        triggerType: "customer.message",
        conditions: [],
        actions: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: getCurrentUserId(),
        updatedBy: getCurrentUserId()
      });

      setActiveRuleId(docRef.id);
      toast({ title: "Rule created", description: "Configure the trigger and actions." });
    } catch (error) {
      console.error("Failed to create rule:", error);
      toast({
        title: "Could not create rule",
        description: "Check your connection and try again.",
        type: "error"
      });
    }
  };

  const handleDuplicateRule = async (rule: RuleDoc) => {
    if (!teamId) return;
    try {
      const maxPriority = rules.reduce(
        (acc, item) => Math.max(acc, item.priority ?? 0),
        0
      );
      const payload = {
        name: `${rule.name || "Untitled rule"} (Copy)`,
        enabled: false,
        priority: maxPriority + DEFAULT_PRIORITY_STEP,
        triggerType: rule.triggerType || "customer.message",
        conditions: rule.conditions || [],
        actions: rule.actions || [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: getCurrentUserId(),
        updatedBy: getCurrentUserId()
      };
      await addDoc(collection(db, "teams", teamId, "rules"), payload);
      toast({ title: "Rule duplicated", description: "The copy is disabled by default." });
    } catch (error) {
      console.error("Failed to duplicate rule:", error);
      toast({
        title: "Could not duplicate rule",
        description: "Please try again.",
        type: "error"
      });
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    if (!teamId) return;
    const confirmDelete = window.confirm("Delete this rule? This cannot be undone.");
    if (!confirmDelete) return;

    try {
      await deleteDoc(doc(db, "teams", teamId, "rules", ruleId));
      toast({ title: "Rule deleted" });
    } catch (error) {
      console.error("Failed to delete rule:", error);
      toast({
        title: "Could not delete rule",
        description: "Please try again.",
        type: "error"
      });
    }
  };

  const handleToggleRule = async (rule: RuleDoc, enabled: boolean) => {
    if (!teamId) return;
    try {
      await updateDoc(doc(db, "teams", teamId, "rules", rule.id), {
        enabled,
        updatedAt: serverTimestamp(),
        updatedBy: getCurrentUserId()
      });

      if (draftRule && draftRule.id === rule.id) {
        setDraftRule({ ...draftRule, enabled });
      }
    } catch (error) {
      console.error("Failed to toggle rule:", error);
      toast({
        title: "Could not update rule",
        description: "Please try again.",
        type: "error"
      });
    }
  };

  const handleSaveRule = async () => {
    if (!teamId || !draftRule) return;
    if (!validation.isValid) return;

    setIsSaving(true);
    try {
      const payload = buildRulePayload(draftRule);
      await updateDoc(doc(db, "teams", teamId, "rules", draftRule.id), payload);
      setIsDirty(false);
      toast({ title: "Rule saved" });
    } catch (error) {
      console.error("Failed to save rule:", error);
      toast({
        title: "Could not save rule",
        description: "Please try again.",
        type: "error"
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleReorder = async (sourceId: string, targetId: string) => {
    if (!teamId || sourceId === targetId) return;

    const sourceIndex = rules.findIndex((rule) => rule.id === sourceId);
    const targetIndex = rules.findIndex((rule) => rule.id === targetId);

    if (sourceIndex === -1 || targetIndex === -1) return;

    const nextRules = [...rules];
    const [moved] = nextRules.splice(sourceIndex, 1);
    nextRules.splice(targetIndex, 0, moved);

    setRules(nextRules);
    reorderGuard.current = true;

    try {
      const batch = writeBatch(db);
      nextRules.forEach((rule, index) => {
        const priority = (index + 1) * DEFAULT_PRIORITY_STEP;
        batch.update(doc(db, "teams", teamId, "rules", rule.id), {
          priority,
          updatedAt: serverTimestamp(),
          updatedBy: getCurrentUserId()
        });
      });
      await batch.commit();
    } catch (error) {
      console.error("Failed to reorder rules:", error);
      toast({
        title: "Could not reorder rules",
        description: "Please try again.",
        type: "error"
      });
    } finally {
      reorderGuard.current = false;
      if (pendingRules.current) {
        setRules(pendingRules.current);
        pendingRules.current = null;
      }
      setDraggingRuleId(null);
      setDragOverRuleId(null);
    }
  };

  const updateDraft = (updater: (draft: RuleDraft) => RuleDraft) => {
    setDraftRule((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      return next;
    });
    setIsDirty(true);
  };

  const handleAddCondition = () => {
    updateDraft((draft) => ({
      ...draft,
      conditions: [
        ...draft.conditions,
        {
          id: createLocalId(),
          type: "message_contains",
          value: ""
        }
      ]
    }));
  };

  const handleRemoveCondition = (id: string) => {
    updateDraft((draft) => ({
      ...draft,
      conditions: draft.conditions.filter((condition) => condition.id !== id)
    }));
  };

  const handleConditionChange = (id: string, updates: Partial<RuleConditionDraft>) => {
    updateDraft((draft) => ({
      ...draft,
      conditions: draft.conditions.map((condition) =>
        condition.id === id ? { ...condition, ...updates } : condition
      )
    }));
  };

  const handleAddAction = (type: string) => {
    updateDraft((draft) => ({
      ...draft,
      actions: [
        ...draft.actions,
        {
          id: createLocalId(),
          type,
          value: getDefaultActionValue(type)
        }
      ]
    }));
    setIsActionDrawerOpen(false);
  };

  const handleRemoveAction = (id: string) => {
    updateDraft((draft) => ({
      ...draft,
      actions: draft.actions.filter((action) => action.id !== id)
    }));
  };

  const handleActionChange = (id: string, updates: Partial<RuleActionDraft>) => {
    updateDraft((draft) => ({
      ...draft,
      actions: draft.actions.map((action) =>
        action.id === id ? { ...action, ...updates } : action
      )
    }));
  };

  const runSimulation = async () => {
    if (!teamId || !draftRule) return;
    if (!simulationConversationId.trim()) {
      toast({
        title: "Enter a conversation",
        description: "Choose a conversation to test this rule.",
        type: "warning"
      });
      return;
    }

    setSimulationLoading(true);
    try {
      const simulateRule = httpsCallable(functions, "rulesSimulate");
      const response = await simulateRule({
        teamId,
        ruleId: draftRule.id,
        conversationId: simulationConversationId.trim(),
        test: {
          eventType: draftRule.triggerType,
          message: simulationMessage.trim() || undefined
        }
      });
      setSimulationResults(response.data as SimulationResponse);
    } catch (error) {
      console.error("Simulation failed:", error);
      toast({
        title: "Simulation failed",
        description: "Try again in a moment.",
        type: "error"
      });
      setSimulationResults(null);
    } finally {
      setSimulationLoading(false);
    }
  };

  const simulationSummary = useMemo(() => {
    if (!simulationResults) return null;
    const actionCount = simulationResults.actions.filter((action) => action.willRun).length;
    if (simulationResults.matched) {
      return {
        tone: "success" as const,
        text: `Matches — would run ${actionCount} action${actionCount === 1 ? "" : "s"}`
      };
    }
    if (!simulationResults.triggerMatched) {
      return {
        tone: "error" as const,
        text: "Does not match — trigger mismatch"
      };
    }
    const failedIndex = simulationResults.conditions.findIndex((condition) => !condition.passed);
    if (failedIndex >= 0) {
      return {
        tone: "error" as const,
        text: `Does not match — failed condition #${failedIndex + 1}`
      };
    }
    return {
      tone: "error" as const,
      text: "Does not match"
    };
  }, [simulationResults]);

  const ruleSummary = (rule: RuleDoc) => {
    const trigger = getTriggerMeta(rule.triggerType || "")?.label || "Trigger";
    const actions = (rule.actions || [])
      .map((action) => ACTION_LABELS[action.type] || action.type)
      .filter(Boolean)
      .slice(0, 2);
    const actionSummary = actions.length ? actions.join(" · ") : "No actions";
    return { trigger, actionSummary };
  };

  const activeTriggerMeta = draftRule ? getTriggerMeta(draftRule.triggerType) : null;

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-white/10 bg-white/5 p-10 text-slate-300">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading rules...
      </div>
    );
  }

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-white">Automation rules</h2>
          <p className="text-sm text-slate-400">
            Build lightweight workflows that route, tag, and notify without writing code.
          </p>
        </div>
        <Button
          onClick={handleCreateRule}
          className="rounded-full border border-white/10 bg-white/10 text-xs font-semibold text-white hover:border-cyan-200/60 hover:bg-white/20"
        >
          <Plus className="mr-2 h-4 w-4" /> New rule
        </Button>
      </div>

      <div className="grid gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base text-white">Rules</CardTitle>
            <CardDescription className="text-slate-400">
              Drag to reorder priority. Higher rules run first.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {rules.length === 0 && (
              <div className="rounded-xl border border-dashed border-white/15 p-4 text-sm text-slate-400">
                No rules yet. Create your first automation.
              </div>
            )}

            {rules.map((rule) => {
              const isActive = rule.id === activeRuleId;
              const summary = ruleSummary(rule);
              const stats = ruleStats[rule.id];
              const lastFiredLabel = stats?.lastFiredAt
                ? formatDistanceToNow(stats.lastFiredAt, { addSuffix: true })
                : "—";
              const firedToday = stats?.firedToday ?? "—";

              return (
                <div
                  key={rule.id}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragOverRuleId(rule.id);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const sourceId = event.dataTransfer.getData("text/plain");
                    if (sourceId) {
                      handleReorder(sourceId, rule.id);
                    }
                  }}
                  className={`rounded-2xl border border-white/10 bg-white/5 p-3 transition ${
                    isActive ? "border-cyan-200/60 bg-white/10" : "hover:border-white/20"
                  } ${dragOverRuleId === rule.id ? "ring-2 ring-cyan-300/40" : ""}`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData("text/plain", rule.id);
                        setDraggingRuleId(rule.id);
                      }}
                      onDragEnd={() => {
                        setDraggingRuleId(null);
                        setDragOverRuleId(null);
                      }}
                      className="mt-1 flex h-7 w-7 cursor-grab items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:text-white"
                      title="Drag to reorder"
                    >
                      <GripVertical className="h-4 w-4" />
                    </div>

                    <button
                      onClick={() => handleSelectRule(rule.id)}
                      className="flex-1 text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-white">
                          {rule.name || "Untitled rule"}
                        </p>
                        {!rule.enabled && (
                          <Badge className="border border-white/10 bg-white/5 text-[10px] text-slate-300">
                            Disabled
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        {summary.trigger}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {summary.actionSummary}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2 text-[10px] text-slate-400">
                        <span>Last fired: {lastFiredLabel}</span>
                        <span>Fired today: {firedToday}</span>
                      </div>
                    </button>

                    <div className="flex flex-col items-end gap-2">
                      <Switch
                        checked={rule.enabled ?? false}
                        onCheckedChange={(value) => handleToggleRule(rule, value)}
                      />
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button className="rounded-full border border-white/10 p-1 text-slate-400 hover:text-white">
                            <MoreHorizontal className="h-4 w-4" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent className="bg-slate-900 text-slate-100">
                          <DropdownMenuItem onClick={() => handleDuplicateRule(rule)}>
                            <Copy className="mr-2 h-3.5 w-3.5" /> Duplicate
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => handleDeleteRule(rule.id)}
                            className="text-red-300"
                          >
                            <Trash2 className="mr-2 h-3.5 w-3.5" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <div className="space-y-6">
          {!draftRule ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base text-white">Select a rule</CardTitle>
                <CardDescription className="text-slate-400">
                  Choose a rule from the list to edit conditions and actions.
                </CardDescription>
              </CardHeader>
            </Card>
          ) : (
            <div className="space-y-6">
              <Card>
                <CardContent className="space-y-4 pt-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-white">
                        <Workflow className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Rule</p>
                        <p className="text-base font-semibold text-white">Configure automation</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400">Enabled</span>
                      <Switch
                        checked={draftRule.enabled}
                        onCheckedChange={(value) =>
                          updateDraft((draft) => ({ ...draft, enabled: value }))
                        }
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_160px]">
                    <div>
                      <Label className="text-xs text-slate-400">Rule name</Label>
                      <Input
                        value={draftRule.name}
                        onChange={(event) =>
                          updateDraft((draft) => ({
                            ...draft,
                            name: event.target.value
                          }))
                        }
                        className="mt-2"
                      />
                    </div>
                    <div>
                      <Label className="text-xs text-slate-400">Priority</Label>
                      <Input
                        value={draftRule.priority}
                        type="number"
                        onChange={(event) =>
                          updateDraft((draft) => ({
                            ...draft,
                            priority: Number(event.target.value || 0)
                          }))
                        }
                        className="mt-2"
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>

              <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
                <div className="grid gap-6 lg:grid-cols-3">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-sm text-white">Trigger</CardTitle>
                      <CardDescription className="text-slate-400">
                        Choose the event that fires this rule.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <Select
                        value={draftRule.triggerType}
                        onValueChange={(value) =>
                          updateDraft((draft) => ({
                            ...draft,
                            triggerType: value
                          }))
                        }
                      >
                        <SelectTrigger className="h-10">
                          <SelectValue placeholder="Select trigger" />
                        </SelectTrigger>
                        <SelectContent>
                          {TRIGGER_OPTIONS.map((trigger) => (
                            <SelectItem key={trigger.value} value={trigger.value}>
                              {trigger.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-slate-400">
                        {activeTriggerMeta?.description ||
                          "Triggers define when the rule evaluates."}
                      </div>
                      {validation.errors.includes("Select a trigger.") && (
                        <p className="text-xs text-rose-300">Trigger is required.</p>
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-sm text-white">Conditions</CardTitle>
                      <CardDescription className="text-slate-400">
                        All conditions must match (AND).
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {draftRule.conditions.length === 0 && (
                        <div className="rounded-xl border border-dashed border-white/15 p-3 text-xs text-slate-400">
                          No conditions. This rule will fire on every trigger.
                        </div>
                      )}

                      {draftRule.conditions.map((condition) => {
                        const meta = getConditionMeta(condition.type);
                        const error = validation.conditionErrors.get(condition.id);
                        return (
                          <div key={condition.id} className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
                            <div className="flex items-center justify-between gap-2">
                              <Select
                                value={condition.type}
                                onValueChange={(value) =>
                                  handleConditionChange(condition.id, {
                                    type: value,
                                    value: getDefaultConditionValue(value)
                                  })
                                }
                              >
                                <SelectTrigger className="h-8 text-xs">
                                  <SelectValue placeholder="Condition" />
                                </SelectTrigger>
                                <SelectContent>
                                  {CONDITION_OPTIONS.map((option) => (
                                    <SelectItem key={option.value} value={option.value}>
                                      {option.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <button
                                onClick={() => handleRemoveCondition(condition.id)}
                                className="text-xs text-slate-400 hover:text-white"
                              >
                                Remove
                              </button>
                            </div>

                            {meta?.input === "text" && (
                              <Input
                                value={condition.value || ""}
                                onChange={(event) =>
                                  handleConditionChange(condition.id, {
                                    value: event.target.value
                                  })
                                }
                                placeholder={meta.placeholder}
                                className="h-9"
                              />
                            )}

                            {meta?.input === "select" && meta.options && (
                              <Select
                                value={
                                  condition.type === "business_hours"
                                    ? condition.value?.mode || "in"
                                    : condition.type === "assigned_is_empty"
                                      ? condition.value === false
                                        ? "not_empty"
                                        : "empty"
                                      : condition.value || ""
                                }
                                onValueChange={(value) => {
                                  if (condition.type === "business_hours") {
                                    handleConditionChange(condition.id, {
                                      value: { mode: value }
                                    });
                                  } else if (condition.type === "assigned_is_empty") {
                                    handleConditionChange(condition.id, {
                                      value: value === "not_empty" ? false : true
                                    });
                                  } else {
                                    handleConditionChange(condition.id, { value });
                                  }
                                }}
                              >
                                <SelectTrigger className="h-9 text-xs">
                                  <SelectValue placeholder="Select" />
                                </SelectTrigger>
                                <SelectContent>
                                  {meta.options.map((option) => (
                                    <SelectItem key={option.value} value={option.value}>
                                      {option.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            )}

                            {error && <p className="text-xs text-rose-300">{error}</p>}
                          </div>
                        );
                      })}

                      <Button
                        variant="outline"
                        className="w-full rounded-full text-xs"
                        onClick={handleAddCondition}
                      >
                        <Plus className="mr-2 h-3.5 w-3.5" /> Add condition
                      </Button>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-sm text-white">Actions</CardTitle>
                      <CardDescription className="text-slate-400">
                        Actions run in order when conditions match.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {draftRule.actions.map((action) => {
                        const error = validation.actionErrors.get(action.id);
                        const label = ACTION_LABELS[action.type] || action.type;
                        return (
                          <div key={action.id} className="space-y-3 rounded-xl border border-white/10 bg-white/5 p-3">
                            <div className="flex items-center justify-between">
                              <p className="text-xs font-semibold text-white">{label}</p>
                              <button
                                onClick={() => handleRemoveAction(action.id)}
                                className="text-xs text-slate-400 hover:text-white"
                              >
                                Remove
                              </button>
                            </div>

                            {action.type === "assign_user" && (
                              <div className="space-y-2">
                                <Label className="text-xs text-slate-400">Assign to</Label>
                                <Select
                                  value={action.value?.userId || ""}
                                  onValueChange={(value) =>
                                    handleActionChange(action.id, {
                                      value: { ...action.value, userId: value }
                                    })
                                  }
                                >
                                  <SelectTrigger className="h-9 text-xs">
                                    <SelectValue placeholder="Select teammate" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {teamMembers.length === 0 && (
                                      <SelectItem value="" disabled>
                                        No teammates found
                                      </SelectItem>
                                    )}
                                    {teamMembers.map((member) => (
                                      <SelectItem key={member.id} value={member.id}>
                                        {member.label}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                                <Input
                                  value={action.value?.reason || ""}
                                  onChange={(event) =>
                                    handleActionChange(action.id, {
                                      value: { ...action.value, reason: event.target.value }
                                    })
                                  }
                                  placeholder="Reason (optional)"
                                  className="h-9"
                                />
                              </div>
                            )}

                            {action.type === "set_lifecycle_status" && (
                              <div className="space-y-2">
                                <Label className="text-xs text-slate-400">Lifecycle status</Label>
                                <Select
                                  value={action.value || ""}
                                  onValueChange={(value) =>
                                    handleActionChange(action.id, { value })
                                  }
                                >
                                  <SelectTrigger className="h-9 text-xs">
                                    <SelectValue placeholder="Select status" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="open">Open</SelectItem>
                                    <SelectItem value="waiting_customer">Waiting on customer</SelectItem>
                                    <SelectItem value="waiting_internal">Waiting internal</SelectItem>
                                    <SelectItem value="closed">Closed</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                            )}

                            {action.type === "add_tag" && (
                              <div className="space-y-2">
                                <Label className="text-xs text-slate-400">Tags</Label>
                                <Input
                                  value={action.value || ""}
                                  onChange={(event) =>
                                    handleActionChange(action.id, { value: event.target.value })
                                  }
                                  placeholder="VIP, Enterprise"
                                  className="h-9"
                                />
                              </div>
                            )}

                            {action.type === "snooze" && (
                              <div className="space-y-2">
                                <Label className="text-xs text-slate-400">Snooze duration</Label>
                                <Select
                                  value={String(action.value?.hours || "24")}
                                  onValueChange={(value) =>
                                    handleActionChange(action.id, { value: { hours: Number(value) } })
                                  }
                                >
                                  <SelectTrigger className="h-9 text-xs">
                                    <SelectValue placeholder="Select duration" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="1">1 hour</SelectItem>
                                    <SelectItem value="4">4 hours</SelectItem>
                                    <SelectItem value="12">12 hours</SelectItem>
                                    <SelectItem value="24">24 hours</SelectItem>
                                    <SelectItem value="72">3 days</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                            )}

                            {action.type === "slack_alert" && (
                              <div className="space-y-2">
                                <Label className="text-xs text-slate-400">Alert text</Label>
                                <Textarea
                                  value={action.value?.text || ""}
                                  onChange={(event) =>
                                    handleActionChange(action.id, {
                                      value: { ...action.value, text: event.target.value }
                                    })
                                  }
                                  placeholder="New pricing inquiry in the inbox"
                                  className="min-h-[72px]"
                                />
                                <div className="grid gap-2 lg:grid-cols-2">
                                  <Input
                                    value={action.value?.channelId || ""}
                                    onChange={(event) =>
                                      handleActionChange(action.id, {
                                        value: {
                                          ...action.value,
                                          channelId: event.target.value
                                        }
                                      })
                                    }
                                    placeholder="Slack channel ID (optional)"
                                    className="h-9"
                                  />
                                  <Input
                                    value={action.value?.throttleMinutes || 2}
                                    type="number"
                                    onChange={(event) =>
                                      handleActionChange(action.id, {
                                        value: {
                                          ...action.value,
                                          throttleMinutes: Number(event.target.value || 1)
                                        }
                                      })
                                    }
                                    placeholder="Throttle minutes"
                                    className="h-9"
                                  />
                                </div>
                              </div>
                            )}

                            {action.type === "add_note" && (
                              <div className="space-y-2">
                                <Label className="text-xs text-slate-400">Internal note</Label>
                                <Textarea
                                  value={action.value?.text || ""}
                                  onChange={(event) =>
                                    handleActionChange(action.id, {
                                      value: { ...action.value, text: event.target.value }
                                    })
                                  }
                                  placeholder="Add context for the team (e.g., VIP lead requested pricing)"
                                  className="min-h-[72px]"
                                />
                              </div>
                            )}

                            {error && <p className="text-xs text-rose-300">{error}</p>}
                          </div>
                        );
                      })}

                      {draftRule.actions.length === 0 && (
                        <div className="rounded-xl border border-dashed border-white/15 p-3 text-xs text-slate-400">
                          No actions yet. Add at least one action.
                        </div>
                      )}

                      <Dialog open={isActionDrawerOpen} onOpenChange={setIsActionDrawerOpen}>
                        <DialogTrigger asChild>
                          <Button
                            variant="outline"
                            className="w-full rounded-full text-xs"
                          >
                            <Plus className="mr-2 h-3.5 w-3.5" /> Add action
                          </Button>
                        </DialogTrigger>
                        <DialogContent className="max-w-lg border border-white/10 bg-[#0f1320]">
                          <DialogHeader>
                            <DialogTitle className="text-white">Add an action</DialogTitle>
                            <DialogDescription className="text-slate-400">
                              Choose what happens after the trigger and conditions match.
                            </DialogDescription>
                          </DialogHeader>
                          <div className="space-y-6">
                            {ACTION_GROUPS.map((group) => (
                              <div key={group.label} className="space-y-3">
                                <div>
                                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
                                    {group.label}
                                  </p>
                                  <p className="text-xs text-slate-400">{group.description}</p>
                                </div>
                                <div className="grid gap-2">
                                  {group.items.map((item) => (
                                    <button
                                      key={item.type}
                                      onClick={() => !item.disabled && handleAddAction(item.type)}
                                      disabled={item.disabled}
                                      className={`rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-left text-sm text-slate-100 transition hover:border-cyan-200/60 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60`}
                                    >
                                      <div className="flex items-center justify-between">
                                        <span className="font-semibold">{item.label}</span>
                                        {item.disabled && (
                                          <Badge className="border border-white/10 bg-white/5 text-[10px] text-slate-300">
                                            Soon
                                          </Badge>
                                        )}
                                      </div>
                                      <p className="mt-1 text-xs text-slate-400">
                                        {item.description}
                                      </p>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </DialogContent>
                      </Dialog>
                      {validation.errors.includes("Add at least one action.") && (
                        <p className="text-xs text-rose-300">At least one action is required.</p>
                      )}
                    </CardContent>
                  </Card>
                </div>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm text-white">Simulation</CardTitle>
                    <CardDescription className="text-slate-400">
                      Test the rule on a real conversation.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <Label className="text-xs text-slate-400">Conversation</Label>
                      <Select
                        value={simulationConversationId}
                        onValueChange={(value) => setSimulationConversationId(value)}
                      >
                        <SelectTrigger className="mt-2 h-9 text-xs">
                          <SelectValue placeholder="Pick a conversation" />
                        </SelectTrigger>
                        <SelectContent>
                          {recentConversations.length === 0 && (
                            <SelectItem value="" disabled>
                              No recent conversations
                            </SelectItem>
                          )}
                          {recentConversations.map((conversation) => (
                            <SelectItem key={conversation.id} value={conversation.id}>
                              {conversation.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        value={simulationConversationId}
                        onChange={(event) => setSimulationConversationId(event.target.value)}
                        placeholder="Or paste conversation ID"
                        className="mt-2 h-9"
                      />
                    </div>

                    <div>
                      <Label className="text-xs text-slate-400">Test message (optional)</Label>
                      <Textarea
                        value={simulationMessage}
                        onChange={(event) => setSimulationMessage(event.target.value)}
                        placeholder="Use this to test message-based conditions"
                        className="mt-2 min-h-[72px]"
                      />
                    </div>

                    <Button
                      onClick={runSimulation}
                      disabled={simulationLoading}
                      className="w-full rounded-full text-xs"
                    >
                      {simulationLoading ? (
                        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="mr-2 h-3.5 w-3.5" />
                      )}
                      Run simulation
                    </Button>

                    {simulationResults && (
                      <div className="space-y-3">
                        {simulationSummary && (
                          <Badge
                            className={`border text-[10px] ${
                              simulationSummary.tone === "success"
                                ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-200"
                                : "border-rose-400/40 bg-rose-400/10 text-rose-200"
                            }`}
                          >
                            {simulationSummary.text}
                          </Badge>
                        )}

                        {simulationResults.conditions.length > 0 && (
                          <div className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
                            {simulationResults.conditions.map((result) => {
                              const meta = getConditionMeta(result.type);
                              const label = meta?.label || result.type;
                              return (
                                <div key={`${result.type}-${result.index}`} className="flex items-start gap-2">
                                  <span
                                    className={`mt-0.5 h-2 w-2 rounded-full ${
                                      result.passed ? "bg-emerald-400" : "bg-rose-400"
                                    }`}
                                  />
                                  <div>
                                    <p className="text-xs font-medium text-slate-200">
                                      {label}
                                    </p>
                                    <p className="text-[11px] text-slate-400">
                                      {result.passed
                                        ? result.detail || "Matched"
                                        : result.detail || "Did not match"}
                                    </p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {simulationResults.actions.length > 0 && (
                          <div className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                              Actions
                            </p>
                            {simulationResults.actions.map((action, index) => (
                              <div key={`${action.type}-${index}`} className="flex items-start gap-2">
                                <span
                                  className={`mt-0.5 h-2 w-2 rounded-full ${
                                    action.willRun ? "bg-emerald-400" : "bg-slate-500"
                                  }`}
                                />
                                <div>
                                  <p className="text-xs font-medium text-slate-200">
                                    {ACTION_LABELS[action.type] || action.type}
                                  </p>
                                  <p className="text-[11px] text-slate-400">
                                    {action.willRun ? "Will run" : "Will not run"}
                                  </p>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-6">
                  <div className="flex items-center gap-3">
                    {validation.isValid ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                    ) : (
                      <TriangleAlert className="h-4 w-4 text-amber-300" />
                    )}
                    <div>
                      <p className="text-xs font-semibold text-slate-200">
                        {validation.isValid ? "Ready to save" : "Needs attention"}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {validation.isValid
                          ? "All required fields are set."
                          : "Fix validation issues before saving."}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {isDirty && (
                      <Badge className="border border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-200">
                        Unsaved changes
                      </Badge>
                    )}
                    <Button
                      onClick={handleSaveRule}
                      disabled={!validation.isValid || !isDirty || isSaving}
                      className="rounded-full text-xs"
                    >
                      {isSaving ? (
                        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                      ) : null}
                      Save rule
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
