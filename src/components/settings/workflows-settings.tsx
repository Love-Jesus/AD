import { useCallback, useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type Timestamp,
} from "firebase/firestore";
import {
  GripVertical,
  Hand,
  MessagesSquare,
  MessageSquare,
  PenLine,
  UserRoundCheck,
  Clock3,
  Sparkles,
  Plus,
  MoreVertical,
  Copy,
  Trash2,
  Bot,
  Filter,
  CheckCircle2,
  Workflow,
  WandSparkles,
  Link2,
  Circle,
  AlertCircle,
} from "lucide-react";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/useAuth";
import { getPrimaryTeamId } from "@/services/getUserTeams";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/use-toast";
import {
  ACTION_GROUPS,
  ACTION_LABELS,
  TEMPLATE_CATEGORIES,
  TRIGGER_OPTIONS,
  WORKFLOW_TEMPLATES,
  type WorkflowTemplate,
  type WorkflowTemplateCategory,
} from "@/components/settings/rules-settings-config";

type BuilderNodeKey = "trigger" | "message" | "fallback";

type Point = {
  x: number;
  y: number;
};

type WorkflowVisualConfig = {
  greeting: string;
  quickReplies: string[];
  allowFreeText: boolean;
  useAiFallback: boolean;
  nodes: Record<BuilderNodeKey, Point>;
};

const TRIGGER_META_BY_VALUE = new Map(TRIGGER_OPTIONS.map((option) => [option.value, option]));

const getTriggerTitle = (triggerType?: string | null) =>
  TRIGGER_META_BY_VALUE.get(String(triggerType || ""))?.label || "Workflow trigger";

const getTriggerDescription = (triggerType?: string | null) =>
  TRIGGER_META_BY_VALUE.get(String(triggerType || ""))?.description || "When this event occurs.";

const getTriggerIcon = (triggerType?: string | null) => {
  switch (triggerType) {
    case "visitor_lands_on_page":
      return Hand;
    case "visitor_idle_on_page":
    case "reminder.due":
      return Clock3;
    case "visitor_opens_messenger":
    case "conversation.created":
      return MessagesSquare;
    case "customer.message":
    case "message.created":
      return MessageSquare;
    case "assignment.changed":
      return UserRoundCheck;
    case "status.changed":
      return PenLine;
    default:
      return Sparkles;
  }
};

type RuleDoc = {
  id: string;
  name?: string;
  enabled?: boolean;
  priority?: number;
  triggerType?: string;
  conditions?: Array<{ type: string; value?: any }>;
  actions?: Array<{ type: string; value?: any }>;
  updatedAt?: Timestamp | { toDate?: () => Date } | null;
  workflowConfig?: Partial<WorkflowVisualConfig> | null;
};

type RuleAction = { type: string; value?: any };
type BuilderAction = RuleAction & { id: string };

const createLocalId = () => Math.random().toString(36).slice(2, 10);

const parseQuickReplies = (value: any): string[] => {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value.map((item) => String(item || "").trim()).filter(Boolean).slice(0, 8);
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 8);
  }
  if (typeof value === "object") {
    return parseQuickReplies(value.quickReplies ?? value.replies ?? value.options ?? value.value);
  }
  return [];
};

const getActionText = (action: RuleAction | undefined): string => {
  if (!action) return "";
  if (typeof action.value === "string") return action.value.trim();
  if (action.value && typeof action.value === "object") {
    return String(action.value.text || action.value.message || action.value.value || "").trim();
  }
  return "";
};

type DragState = {
  key: BuilderNodeKey;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
};

const DEFAULT_PRIORITY_STEP = 10;
const CANVAS_WIDTH = 1900;
const CANVAS_HEIGHT = 980;
const DEFAULT_SLA_TARGET_SECONDS = 5 * 60;
const DEFAULT_SLA_WARNING_SECONDS = 60;
const MAX_SLA_TARGET_SECONDS = 24 * 60 * 60;

const NODE_SIZES: Record<BuilderNodeKey, { w: number; h: number }> = {
  trigger: { w: 380, h: 280 },
  message: { w: 560, h: 720 },
  fallback: { w: 420, h: 320 },
};

const DEFAULT_CONFIG: WorkflowVisualConfig = {
  greeting: "Hello! How can I help you today?",
  quickReplies: ["I can't log in", "I found a bug"],
  allowFreeText: true,
  useAiFallback: true,
  nodes: {
    trigger: { x: 120, y: 160 },
    message: { x: 600, y: 110 },
    fallback: { x: 1280, y: 250 },
  },
};

type SlaPolicyDraft = {
  enabled: boolean;
  targetMinutes: number;
  warningMinutes: number;
};

const sanitizeSlaPolicyDraft = (draft?: Partial<SlaPolicyDraft> | null): SlaPolicyDraft => {
  const rawTarget = Number(draft?.targetMinutes);
  const targetMinutes = Number.isFinite(rawTarget)
    ? Math.min(24 * 60, Math.max(1, Math.round(rawTarget)))
    : Math.round(DEFAULT_SLA_TARGET_SECONDS / 60);

  const rawWarning = Number(draft?.warningMinutes);
  const warningMinutes = Number.isFinite(rawWarning)
    ? Math.min(targetMinutes, Math.max(0, Math.round(rawWarning)))
    : Math.round(DEFAULT_SLA_WARNING_SECONDS / 60);

  return {
    enabled: draft?.enabled !== false,
    targetMinutes,
    warningMinutes,
  };
};

const normalizeSlaPolicyDraftFromTeam = (raw: any): SlaPolicyDraft => {
  const rawTargetSeconds = Number(raw?.defaultTargetSeconds);
  const targetSeconds = Number.isFinite(rawTargetSeconds)
    ? Math.min(MAX_SLA_TARGET_SECONDS, Math.max(60, Math.round(rawTargetSeconds)))
    : DEFAULT_SLA_TARGET_SECONDS;

  const rawWarningSeconds = Number(raw?.warningThresholdSeconds);
  const warningSeconds = Number.isFinite(rawWarningSeconds)
    ? Math.min(targetSeconds, Math.max(0, Math.round(rawWarningSeconds)))
    : DEFAULT_SLA_WARNING_SECONDS;

  return sanitizeSlaPolicyDraft({
    enabled: raw?.enabled !== false,
    targetMinutes: Math.round(targetSeconds / 60),
    warningMinutes: Math.round(warningSeconds / 60),
  });
};

const sameSlaPolicy = (a: SlaPolicyDraft, b: SlaPolicyDraft) =>
  a.enabled === b.enabled &&
  a.targetMinutes === b.targetMinutes &&
  a.warningMinutes === b.warningMinutes;

const toUpdatedDate = (value: RuleDoc["updatedAt"]): Date | null => {
  if (!value) return null;
  if (typeof (value as any).toDate === "function") {
    try {
      return (value as any).toDate();
    } catch {
      return null;
    }
  }
  return null;
};

const formatUpdated = (value: RuleDoc["updatedAt"]): string => {
  const date = toUpdatedDate(value);
  if (!date) return "Updated just now";
  const diffMs = Date.now() - date.getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "Updated just now";
  if (minutes < 60) return `Updated ${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Updated ${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `Updated ${days}d ago`;
};

const createDefaultConfig = (triggerType: string): WorkflowVisualConfig => {
  const base: WorkflowVisualConfig = {
    ...DEFAULT_CONFIG,
    quickReplies: [...DEFAULT_CONFIG.quickReplies],
    nodes: {
      trigger: { ...DEFAULT_CONFIG.nodes.trigger },
      message: { ...DEFAULT_CONFIG.nodes.message },
      fallback: { ...DEFAULT_CONFIG.nodes.fallback },
    },
  };

  if (triggerType === "conversation.created" || triggerType === "visitor_lands_on_page") {
    return {
      ...base,
      quickReplies: ["Talk to support", "See pricing", "Book demo"],
    };
  }

  if (triggerType === "customer.message" || triggerType === "message.created" || triggerType === "visitor_opens_messenger") {
    return {
      ...base,
      quickReplies: ["Track order", "Billing", "Technical issue"],
    };
  }

  if (triggerType === "visitor_idle_on_page") {
    return {
      ...base,
      greeting: "Still browsing? I can help if you have any questions.",
      quickReplies: ["Pricing help", "Talk to sales", "Need support"],
    };
  }

  return base;
};

const normalizeConfig = (raw: RuleDoc["workflowConfig"], triggerType: string): WorkflowVisualConfig => {
  const defaults = createDefaultConfig(triggerType);
  return {
    greeting: typeof raw?.greeting === "string" ? raw.greeting : defaults.greeting,
    quickReplies: Array.isArray(raw?.quickReplies)
      ? raw.quickReplies.filter((item): item is string => typeof item === "string").slice(0, 8)
      : defaults.quickReplies,
    allowFreeText: typeof raw?.allowFreeText === "boolean" ? raw.allowFreeText : defaults.allowFreeText,
    useAiFallback: typeof raw?.useAiFallback === "boolean" ? raw.useAiFallback : defaults.useAiFallback,
    nodes: {
      trigger: {
        x: raw?.nodes?.trigger?.x ?? defaults.nodes.trigger.x,
        y: raw?.nodes?.trigger?.y ?? defaults.nodes.trigger.y,
      },
      message: {
        x: raw?.nodes?.message?.x ?? defaults.nodes.message.x,
        y: raw?.nodes?.message?.y ?? defaults.nodes.message.y,
      },
      fallback: {
        x: raw?.nodes?.fallback?.x ?? defaults.nodes.fallback.x,
        y: raw?.nodes?.fallback?.y ?? defaults.nodes.fallback.y,
      },
    },
  };
};

const deriveConfigFromActions = (rule: RuleDoc): WorkflowVisualConfig => {
  const config = normalizeConfig(rule.workflowConfig, rule.triggerType || "conversation.created");
  const actions = Array.isArray(rule.actions) ? rule.actions : [];
  const sendMessage = actions.find((action) => action.type === "send_message");
  const quickReplyAction = actions.find((action) => action.type === "show_quick_replies");

  const greeting = getActionText(sendMessage);
  const quickReplies = parseQuickReplies(quickReplyAction?.value);

  return {
    ...config,
    greeting: greeting || config.greeting,
    quickReplies: quickReplies.length > 0 ? quickReplies : config.quickReplies,
  };
};

const getDefaultActionValue = (type: string) => {
  switch (type) {
    case "send_message":
      return { text: "" };
    case "show_quick_replies":
      return "";
    case "show_article":
      return "";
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

const normalizeBuilderActions = (actions?: RuleAction[] | null): BuilderAction[] =>
  (actions || []).map((action) => ({
    id: createLocalId(),
    type: action.type,
    value: action.value,
  }));

const clampPosition = (key: BuilderNodeKey, point: Point): Point => {
  const size = NODE_SIZES[key];
  const min = 40;
  const maxX = CANVAS_WIDTH - size.w - min;
  const maxY = CANVAS_HEIGHT - size.h - min;
  return {
    x: Math.max(min, Math.min(maxX, point.x)),
    y: Math.max(min, Math.min(maxY, point.y)),
  };
};

type ConnectionLineProps = {
  from: Point;
  to: Point;
  dashed?: boolean;
};

function ConnectionLine({ from, to, dashed = false }: ConnectionLineProps) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.sqrt(dx * dx + dy * dy);
  const angle = Math.atan2(dy, dx);

  return (
    <div
      className={`pointer-events-none absolute origin-left ${dashed ? "border-t border-dashed border-violet-300/50" : "h-[2px] bg-violet-400/70"}`}
      style={{
        left: from.x,
        top: from.y,
        width: Math.max(0, length),
        transform: `rotate(${angle}rad)`,
      }}
    />
  );
}

export type WorkflowsSettingsMode = "full" | "rules-only" | "sla-only";

export function WorkflowsSettings({ mode = "full" }: { mode?: WorkflowsSettingsMode } = {}) {
  const { user } = useAuth();
  const [teamId, setTeamId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [rules, setRules] = useState<RuleDoc[]>([]);
  const [stateFilter, setStateFilter] = useState<"all" | "active" | "draft">("all");
  const [triggerFilter, setTriggerFilter] = useState<string>("all");
  const [dragOverRuleId, setDragOverRuleId] = useState<string | null>(null);

  const [newWorkflowOpen, setNewWorkflowOpen] = useState(false);
  const [templateCategory, setTemplateCategory] = useState<WorkflowTemplateCategory>("popular");

  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editTrigger, setEditTrigger] = useState<string>("conversation.created");
  const [editEnabled, setEditEnabled] = useState(false);
  const [savingRule, setSavingRule] = useState(false);

  const [builderRuleId, setBuilderRuleId] = useState<string | null>(null);
  const [builderRuleName, setBuilderRuleName] = useState("");
  const [builderConfig, setBuilderConfig] = useState<WorkflowVisualConfig>(DEFAULT_CONFIG);
  const [builderActions, setBuilderActions] = useState<BuilderAction[]>([]);
  const [builderSaving, setBuilderSaving] = useState(false);
  const [newReply, setNewReply] = useState("");
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [dragActionId, setDragActionId] = useState<string | null>(null);
  const [dragOverActionId, setDragOverActionId] = useState<string | null>(null);
  const [deleteWorkflowId, setDeleteWorkflowId] = useState<string | null>(null);
  const [savedSlaPolicy, setSavedSlaPolicy] = useState<SlaPolicyDraft>(() =>
    sanitizeSlaPolicyDraft()
  );
  const [slaPolicyDraft, setSlaPolicyDraft] = useState<SlaPolicyDraft>(() =>
    sanitizeSlaPolicyDraft()
  );
  const [savingSlaPolicy, setSavingSlaPolicy] = useState(false);
  const showSlaPolicyCard = mode !== "rules-only";
  const showWorkflowSections = mode !== "sla-only";

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    let unsubscribeRules = () => {};
    let unsubscribeTeam = () => {};

    const load = async () => {
      try {
        const resolvedTeamId = await getPrimaryTeamId();
        setTeamId(resolvedTeamId);

        const rulesQuery = query(
          collection(db, "teams", resolvedTeamId, "rules"),
          orderBy("priority", "asc")
        );

        unsubscribeRules = onSnapshot(rulesQuery, (snapshot) => {
          const next = snapshot.docs.map((docSnap) => {
            const data = docSnap.data() as Omit<RuleDoc, "id">;
            return {
              id: docSnap.id,
              ...data,
            };
          });
          setRules(next);
        });

        unsubscribeTeam = onSnapshot(doc(db, "teams", resolvedTeamId), (teamSnap) => {
          const teamData = teamSnap.exists() ? teamSnap.data() : {};
          const normalizedSla = normalizeSlaPolicyDraftFromTeam(teamData?.slaPolicy || null);
          setSavedSlaPolicy(normalizedSla);
          setSlaPolicyDraft(normalizedSla);
        });
      } catch (error) {
        console.error("Failed to load workflows:", error);
        toast({
          title: "Could not load workflows",
          description: "Please refresh and try again.",
          type: "error",
        });
      } finally {
        setLoading(false);
      }
    };

    void load();

    return () => {
      unsubscribeRules();
      unsubscribeTeam();
    };
  }, [user]);

  useEffect(() => {
    if (!selectedRuleId) {
      setEditName("");
      setEditTrigger("conversation.created");
      setEditEnabled(false);
      return;
    }
    const selected = rules.find((rule) => rule.id === selectedRuleId);
    if (!selected) return;
    setEditName(selected.name || "Untitled workflow");
    setEditTrigger(selected.triggerType || "conversation.created");
    setEditEnabled(Boolean(selected.enabled));
  }, [selectedRuleId, rules]);

  useEffect(() => {
    if (!builderRuleId) return;
    const rule = rules.find((item) => item.id === builderRuleId);
    if (!rule) {
      setBuilderRuleId(null);
      return;
    }

    setBuilderRuleName(rule.name || "Untitled workflow");
    setBuilderConfig(deriveConfigFromActions(rule));
    setBuilderActions(normalizeBuilderActions(rule.actions));
  }, [builderRuleId, rules]);

  useEffect(() => {
    if (!dragState) return;

    const onMouseMove = (event: MouseEvent) => {
      setBuilderConfig((previous) => {
        const dx = event.clientX - dragState.startX;
        const dy = event.clientY - dragState.startY;
        const nextPoint = clampPosition(dragState.key, {
          x: dragState.originX + dx,
          y: dragState.originY + dy,
        });

        return {
          ...previous,
          nodes: {
            ...previous.nodes,
            [dragState.key]: nextPoint,
          },
        };
      });
    };

    const onMouseUp = () => setDragState(null);

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);

    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [dragState]);

  const filteredRules = useMemo(() => {
    return rules.filter((rule) => {
      if (stateFilter === "active" && !rule.enabled) return false;
      if (stateFilter === "draft" && rule.enabled) return false;
      if (triggerFilter !== "all" && (rule.triggerType || "") !== triggerFilter) return false;
      return true;
    });
  }, [rules, stateFilter, triggerFilter]);

  const triggerGroupCount = rules.length;

  const templateOptions = useMemo(
    () => WORKFLOW_TEMPLATES.filter((item) => item.category === templateCategory),
    [templateCategory]
  );

  const selectedRule = rules.find((rule) => rule.id === selectedRuleId) || null;
  const builderRule = rules.find((rule) => rule.id === builderRuleId) || null;
  const builderVisibleActions = useMemo(
    () => builderActions.filter((action) => action.type !== "send_message" && action.type !== "show_quick_replies"),
    [builderActions]
  );
  const normalizedSlaDraft = useMemo(
    () => sanitizeSlaPolicyDraft(slaPolicyDraft),
    [slaPolicyDraft]
  );
  const slaPolicyDirty = useMemo(
    () => !sameSlaPolicy(normalizedSlaDraft, savedSlaPolicy),
    [normalizedSlaDraft, savedSlaPolicy]
  );

  const updateSlaTargetMinutes = (value: string) => {
    const parsed = Number.parseInt(value, 10);
    setSlaPolicyDraft((previous) =>
      sanitizeSlaPolicyDraft({
        ...previous,
        targetMinutes: Number.isFinite(parsed) ? parsed : previous.targetMinutes,
      })
    );
  };

  const updateSlaWarningMinutes = (value: string) => {
    const parsed = Number.parseInt(value, 10);
    setSlaPolicyDraft((previous) =>
      sanitizeSlaPolicyDraft({
        ...previous,
        warningMinutes: Number.isFinite(parsed) ? parsed : previous.warningMinutes,
      })
    );
  };

  const builderAnchors = useMemo(() => {
    const trigger = builderConfig.nodes.trigger;
    const message = builderConfig.nodes.message;
    const fallback = builderConfig.nodes.fallback;

    return {
      triggerToMessageFrom: {
        x: trigger.x + NODE_SIZES.trigger.w,
        y: trigger.y + NODE_SIZES.trigger.h / 2,
      },
      triggerToMessageTo: {
        x: message.x,
        y: message.y + 60,
      },
      messageToFallbackFrom: {
        x: message.x + NODE_SIZES.message.w,
        y: message.y + NODE_SIZES.message.h - 40,
      },
      messageToFallbackTo: {
        x: fallback.x,
        y: fallback.y + NODE_SIZES.fallback.h / 2,
      },
    };
  }, [builderConfig.nodes]);

  const createWorkflow = async (template?: WorkflowTemplate) => {
    if (!teamId) return;
    try {
      const maxPriority = rules.reduce((acc, rule) => Math.max(acc, rule.priority || 0), 0);
      const triggerType = template?.defaults.triggerType || "conversation.created";
      const workflowConfig = createDefaultConfig(triggerType);

      const sendMessage = template?.defaults.actions?.find((action) => action.type === "send_message");
      const quickReplies = template?.defaults.actions?.find((action) => action.type === "show_quick_replies");
      const nextWorkflowConfig: WorkflowVisualConfig = {
        ...workflowConfig,
        greeting: getActionText(sendMessage) || workflowConfig.greeting,
        quickReplies: parseQuickReplies(quickReplies?.value).length
          ? parseQuickReplies(quickReplies?.value)
          : workflowConfig.quickReplies,
      };

      const docRef = await addDoc(collection(db, "teams", teamId, "rules"), {
        name: template?.name || "Untitled workflow",
        enabled: template?.defaults.enabled ?? false,
        priority: maxPriority + DEFAULT_PRIORITY_STEP,
        triggerType,
        conditions: template?.defaults.conditions || [],
        actions: template?.defaults.actions || [],
        workflowConfig: nextWorkflowConfig,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setSelectedRuleId(docRef.id);
      setNewWorkflowOpen(false);

      toast({
        title: "Workflow created",
        description: template ? "Template loaded. You can tune it in the builder." : "You can now configure this workflow.",
      });
    } catch (error) {
      console.error("Failed to create workflow:", error);
      toast({
        title: "Could not create workflow",
        description: "Please try again.",
        type: "error",
      });
    }
  };

  const handleOpenBuilder = (rule: RuleDoc) => {
    setBuilderRuleId(rule.id);
    setBuilderRuleName(rule.name || "Untitled workflow");
    setBuilderConfig(deriveConfigFromActions(rule));
    setBuilderActions(normalizeBuilderActions(rule.actions));
    setNewReply("");
  };

  const handleDuplicate = async (rule: RuleDoc) => {
    if (!teamId) return;
    try {
      const maxPriority = rules.reduce((acc, item) => Math.max(acc, item.priority || 0), 0);
      await addDoc(collection(db, "teams", teamId, "rules"), {
        name: `${rule.name || "Untitled workflow"} (Copy)`,
        enabled: false,
        priority: maxPriority + DEFAULT_PRIORITY_STEP,
        triggerType: rule.triggerType || "conversation.created",
        conditions: rule.conditions || [],
        actions: rule.actions || [],
        workflowConfig: deriveConfigFromActions(rule),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      toast({ title: "Workflow duplicated" });
    } catch (error) {
      console.error("Failed to duplicate workflow:", error);
      toast({
        title: "Could not duplicate workflow",
        description: "Please try again.",
        type: "error",
      });
    }
  };

  const handleDelete = async (ruleId: string) => {
    if (!teamId) return;

    try {
      await deleteDoc(doc(db, "teams", teamId, "rules", ruleId));
      if (selectedRuleId === ruleId) {
        setSelectedRuleId(null);
      }
      if (builderRuleId === ruleId) {
        setBuilderRuleId(null);
      }
      toast({ title: "Workflow deleted" });
    } catch (error) {
      console.error("Failed to delete workflow:", error);
      toast({
        title: "Could not delete workflow",
        description: "Please try again.",
        type: "error",
      });
    }
  };

  const requestDelete = (ruleId: string) => {
    setDeleteWorkflowId(ruleId);
  };

  const handleToggleEnabled = async (rule: RuleDoc, nextEnabled: boolean) => {
    if (!teamId) return;
    try {
      await updateDoc(doc(db, "teams", teamId, "rules", rule.id), {
        enabled: nextEnabled,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      console.error("Failed to update workflow state:", error);
      toast({
        title: "Could not update workflow",
        description: "Please try again.",
        type: "error",
      });
    }
  };

  const handleReorder = async (sourceId: string, targetId: string) => {
    if (!teamId || sourceId === targetId) return;

    const sourceIndex = rules.findIndex((rule) => rule.id === sourceId);
    const targetIndex = rules.findIndex((rule) => rule.id === targetId);
    if (sourceIndex === -1 || targetIndex === -1) return;

    const next = [...rules];
    const [moved] = next.splice(sourceIndex, 1);
    next.splice(targetIndex, 0, moved);

    setRules(next);
    setDragOverRuleId(null);

    try {
      const batch = writeBatch(db);
      next.forEach((rule, index) => {
        batch.update(doc(db, "teams", teamId, "rules", rule.id), {
          priority: (index + 1) * DEFAULT_PRIORITY_STEP,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    } catch (error) {
      console.error("Failed to reorder workflows:", error);
      toast({
        title: "Could not reorder workflows",
        description: "Please try again.",
        type: "error",
      });
    }
  };

  const handleSaveSelected = async () => {
    if (!teamId || !selectedRuleId || !editName.trim()) return;

    setSavingRule(true);
    try {
      await updateDoc(doc(db, "teams", teamId, "rules", selectedRuleId), {
        name: editName.trim(),
        triggerType: editTrigger,
        enabled: editEnabled,
        updatedAt: serverTimestamp(),
      });
      toast({ title: "Workflow saved" });
    } catch (error) {
      console.error("Failed to save workflow:", error);
      toast({
        title: "Could not save workflow",
        description: "Please try again.",
        type: "error",
      });
    } finally {
      setSavingRule(false);
    }
  };

  const handleSaveBuilder = async () => {
    if (!teamId || !builderRuleId) return;

    const persistedActions: RuleAction[] = [];
    const greeting = builderConfig.greeting.trim();
    if (greeting) {
      persistedActions.push({ type: "send_message", value: { text: greeting } });
    }

    if (builderConfig.quickReplies.length > 0) {
      persistedActions.push({
        type: "show_quick_replies",
        value: builderConfig.quickReplies.join(","),
      });
    }

    builderActions
      .filter((action) => action.type !== "send_message" && action.type !== "show_quick_replies")
      .forEach((action) => {
        persistedActions.push({ type: action.type, value: action.value });
      });

    setBuilderSaving(true);
    try {
      await updateDoc(doc(db, "teams", teamId, "rules", builderRuleId), {
        name: builderRuleName.trim() || "Untitled workflow",
        actions: persistedActions,
        workflowConfig: builderConfig,
        updatedAt: serverTimestamp(),
      });
      toast({
        title: "Workflow flow saved",
        description: "Template and flow actions are now synced.",
      });
    } catch (error) {
      console.error("Failed to save visual workflow:", error);
      toast({
        title: "Could not save flow",
        description: "Please try again.",
        type: "error",
      });
    } finally {
      setBuilderSaving(false);
    }
  };

  const handleAddBuilderAction = (type: string) => {
    setBuilderActions((previous) => [
      ...previous,
      {
        id: createLocalId(),
        type,
        value: getDefaultActionValue(type),
      },
    ]);
  };

  const handleRemoveBuilderAction = (actionId: string) => {
    setBuilderActions((previous) => previous.filter((action) => action.id !== actionId));
  };

  const handleUpdateBuilderActionValue = (actionId: string, value: any) => {
    setBuilderActions((previous) =>
      previous.map((action) => (action.id === actionId ? { ...action, value } : action))
    );
  };

  const handleReorderBuilderActions = (sourceId: string, targetId: string) => {
    if (sourceId === targetId) return;
    setBuilderActions((previous) => {
      const sourceIndex = previous.findIndex((action) => action.id === sourceId);
      const targetIndex = previous.findIndex((action) => action.id === targetId);
      if (sourceIndex === -1 || targetIndex === -1) return previous;
      const next = [...previous];
      const [moved] = next.splice(sourceIndex, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
    setDragActionId(null);
    setDragOverActionId(null);
  };

  const handleAddQuickReply = () => {
    const next = newReply.trim();
    if (!next) return;

    setBuilderConfig((previous) => ({
      ...previous,
      quickReplies: [...previous.quickReplies, next].slice(0, 8),
    }));
    setNewReply("");
  };

  const saveSlaPolicy = useCallback(async (policy: SlaPolicyDraft) => {
    if (!teamId) return;
    const nextPolicy = sanitizeSlaPolicyDraft(policy);
    setSavingSlaPolicy(true);
    try {
      await updateDoc(doc(db, "teams", teamId), {
        slaPolicy: {
          enabled: nextPolicy.enabled,
          defaultTargetSeconds: nextPolicy.targetMinutes * 60,
          warningThresholdSeconds: nextPolicy.warningMinutes * 60,
        },
        updatedAt: serverTimestamp(),
      });
      setSavedSlaPolicy(nextPolicy);
      setSlaPolicyDraft(nextPolicy);
    } catch (error) {
      console.error("Failed to save SLA policy:", error);
      toast({
        title: "Could not save SLA policy",
        description: "Please try again.",
        type: "error",
      });
    } finally {
      setSavingSlaPolicy(false);
    }
  }, [teamId]);

  useEffect(() => {
    if (!teamId || loading || savingSlaPolicy || !showSlaPolicyCard || !slaPolicyDirty) return;

    const timeoutId = window.setTimeout(() => {
      void saveSlaPolicy(normalizedSlaDraft);
    }, 400);

    return () => window.clearTimeout(timeoutId);
  }, [teamId, loading, savingSlaPolicy, showSlaPolicyCard, slaPolicyDirty, normalizedSlaDraft, saveSlaPolicy]);

  const handleRemoveQuickReply = (reply: string) => {
    setBuilderConfig((previous) => ({
      ...previous,
      quickReplies: previous.quickReplies.filter((item) => item !== reply),
    }));
  };

  const beginNodeDrag = (event: React.MouseEvent, key: BuilderNodeKey) => {
    event.preventDefault();
    event.stopPropagation();
    const origin = builderConfig.nodes[key];
    setDragState({
      key,
      startX: event.clientX,
      startY: event.clientY,
      originX: origin.x,
      originY: origin.y,
    });
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-border bg-card px-4 py-8 text-sm text-muted-foreground">
        {mode === "sla-only" ? "Loading SLA policy..." : "Loading workflows..."}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {showWorkflowSections && (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-foreground">Workflows</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={stateFilter} onValueChange={(value: "all" | "active" | "draft") => setStateFilter(value)}>
            <SelectTrigger className="h-10 w-[170px] rounded-full border-border bg-card">
              <CheckCircle2 className="mr-2 h-4 w-4 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All states</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="draft">Draft</SelectItem>
            </SelectContent>
          </Select>

          <Select value={triggerFilter} onValueChange={setTriggerFilter}>
            <SelectTrigger className="h-10 w-[190px] rounded-full border-border bg-card">
              <Filter className="mr-2 h-4 w-4 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All triggers</SelectItem>
              {TRIGGER_OPTIONS.map((template) => (
                <SelectItem key={template.value} value={template.value}>
                  {template.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button className="h-10 rounded-full bg-primary text-primary-foreground shadow-none hover:bg-primary/90">
                <Plus className="mr-2 h-4 w-4" />
                New Workflow
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onClick={() => void createWorkflow()}>From scratch</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setNewWorkflowOpen(true)}>Choose from template</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      )}

      {showSlaPolicyCard && (
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.12em] text-muted-foreground">SLA & routing policy</p>
            <p className="mt-1 text-lg font-semibold text-foreground">Default first response target</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Set one workspace default so Inbox timers and breach states are consistent.
            </p>
          </div>
          <Badge variant={normalizedSlaDraft.enabled ? "secondary" : "outline"}>
            {normalizedSlaDraft.enabled ? "Tracking enabled" : "Tracking paused"}
          </Badge>
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-3">
          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="sla-enabled" className="text-sm font-medium text-foreground">Track first response SLA</Label>
              <Switch
                id="sla-enabled"
                checked={normalizedSlaDraft.enabled}
                onCheckedChange={(checked) =>
                  setSlaPolicyDraft((previous) =>
                    sanitizeSlaPolicyDraft({ ...previous, enabled: Boolean(checked) })
                  )
                }
              />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Turning this off hides SLA urgency indicators while preserving your rule values.
            </p>
          </div>

          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <Label htmlFor="sla-target-minutes" className="text-sm font-medium text-foreground">Target (minutes)</Label>
            <Input
              id="sla-target-minutes"
              type="number"
              min={1}
              max={1440}
              value={String(normalizedSlaDraft.targetMinutes)}
              onChange={(event) => updateSlaTargetMinutes(event.target.value)}
              className="mt-2"
            />
            <p className="mt-2 text-xs text-muted-foreground">Used when a conversation does not yet define a custom SLA.</p>
          </div>

          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <Label htmlFor="sla-warning-minutes" className="text-sm font-medium text-foreground">Warn before breach (minutes)</Label>
            <Input
              id="sla-warning-minutes"
              type="number"
              min={0}
              max={normalizedSlaDraft.targetMinutes}
              value={String(normalizedSlaDraft.warningMinutes)}
              onChange={(event) => updateSlaWarningMinutes(event.target.value)}
              className="mt-2"
            />
            <p className="mt-2 text-xs text-muted-foreground">Set `0` to disable the warning window.</p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            Default target: {normalizedSlaDraft.targetMinutes}m • Warning: {normalizedSlaDraft.warningMinutes}m
          </p>
          <p className="text-xs text-muted-foreground">
            {savingSlaPolicy ? "Saving..." : slaPolicyDirty ? "Saving changes..." : "All changes saved"}
          </p>
        </div>
      </div>
      )}

      {showWorkflowSections && (
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-zinc-500/70 via-zinc-700/80 to-zinc-900/85 text-white shadow-sm">
            <Hand className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <p className="text-2xl font-semibold text-foreground">
              Workflow priority ({triggerGroupCount})
            </p>
            <p className="text-sm text-muted-foreground">
              Drag workflows to reorder execution priority. Top workflows run first.
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
          <Bot className="h-4 w-4 text-primary" />
          <span>
            Basic AI deployment is enabled, AI Agent will take priority over customer-facing workflows that match.
          </span>
        </div>

        <div className="mt-4 space-y-3">
          {filteredRules.length === 0 && (
            <div className="rounded-xl border border-dashed border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
              No workflows yet. Create one from scratch or choose a template.
            </div>
          )}

          {filteredRules.map((rule) => {
            const TriggerIcon = getTriggerIcon(rule.triggerType || "");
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
                    void handleReorder(sourceId, rule.id);
                  }
                }}
                className={`rounded-2xl border px-4 py-3 transition ${
                  selectedRuleId === rule.id
                    ? "border-primary/50 bg-primary/5"
                    : "border-border bg-card hover:bg-muted/30"
                } ${dragOverRuleId === rule.id ? "ring-2 ring-primary/40" : ""}`}
              >
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData("text/plain", rule.id);
                    }}
                    onDragEnd={() => setDragOverRuleId(null)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground"
                    title="Drag to reorder"
                  >
                    <GripVertical className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedRuleId(rule.id)}
                    className="flex-1 text-left"
                  >
                    <p className="text-xl font-semibold text-foreground">{rule.name || "Untitled workflow"}</p>
                    <p className="flex items-center gap-2 text-sm text-muted-foreground">
                      <TriggerIcon className="h-4 w-4" />
                      {getTriggerTitle(rule.triggerType)}
                    </p>
                  </button>

                  <div className="flex items-center gap-3">
                    <Badge variant={rule.enabled ? "secondary" : "outline"}>
                      {rule.enabled ? "Active" : "Draft"}
                    </Badge>
                    <span className="text-sm text-muted-foreground">{formatUpdated(rule.updatedAt)}</span>
                    <Button
                      variant="outline"
                      className="h-8 rounded-full"
                      onClick={() => handleOpenBuilder(rule)}
                    >
                      <Workflow className="mr-2 h-4 w-4" />
                      Build
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button className="rounded-lg border border-border p-1.5 text-muted-foreground hover:text-foreground">
                          <MoreVertical className="h-4 w-4" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44">
                        <DropdownMenuItem onClick={() => void handleToggleEnabled(rule, !rule.enabled)}>
                          {rule.enabled ? "Set as draft" : "Set active"}
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => void handleDuplicate(rule)}>
                          <Copy className="mr-2 h-4 w-4" /> Duplicate
                        </DropdownMenuItem>
                        <DropdownMenuItem className="text-destructive" onClick={() => requestDelete(rule.id)}>
                          <Trash2 className="mr-2 h-4 w-4" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      )}

      {showWorkflowSections && selectedRule && (
        <div className="rounded-2xl border border-border bg-card p-5">
          <p className="text-sm font-semibold uppercase tracking-[0.12em] text-muted-foreground">Quick editor</p>
          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <div className="space-y-2">
              <Label>Workflow name</Label>
              <Input value={editName} onChange={(event) => setEditName(event.target.value)} />
            </div>

            <div className="space-y-2">
              <Label>Trigger</Label>
              <Select value={editTrigger} onValueChange={setEditTrigger}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TRIGGER_OPTIONS.map((template) => (
                    <SelectItem key={template.value} value={template.value}>
                      {template.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Status</Label>
              <Select value={editEnabled ? "active" : "draft"} onValueChange={(value) => setEditEnabled(value === "active")}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="draft">Draft</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">Use visual builder for message flow, quick replies, and fallback behavior.</p>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => handleOpenBuilder(selectedRule)}>
                <WandSparkles className="mr-2 h-4 w-4" />
                Open visual builder
              </Button>
              <Button
                onClick={() => void handleSaveSelected()}
                isLoading={savingRule}
                disabled={!editName.trim() || !editTrigger}
                className="bg-primary text-primary-foreground shadow-none hover:bg-primary/90"
              >
                Save workflow
              </Button>
            </div>
          </div>
        </div>
      )}

      {showWorkflowSections && (
      <Dialog open={newWorkflowOpen} onOpenChange={setNewWorkflowOpen}>
        <DialogContent className="max-w-[980px] border-border bg-card p-0">
          <DialogHeader className="border-b border-border px-6 py-4">
            <DialogTitle className="text-3xl">Choose a workflow type</DialogTitle>
          </DialogHeader>

          <div className="grid gap-0 md:grid-cols-[240px_minmax(0,1fr)]">
            <div className="border-r border-border p-4">
              <div className="space-y-1">
                {TEMPLATE_CATEGORIES.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => setTemplateCategory(category.id)}
                    className={`w-full rounded-xl px-3 py-2 text-left text-base transition ${
                      templateCategory === category.id
                        ? "bg-muted text-foreground"
                        : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                    }`}
                  >
                    {category.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4">
              <div className="mb-3 flex justify-end">
                <Button variant="outline" className="rounded-full">Browse templates</Button>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                {templateOptions.map((template) => {
                  return (
                    <button
                      key={template.id}
                      type="button"
                      onClick={() => void createWorkflow(template)}
                      className="rounded-2xl border border-border bg-muted/20 p-4 text-left transition hover:border-primary/40 hover:bg-muted/40"
                    >
                      <div className="flex items-start gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-zinc-500/70 via-zinc-700/80 to-zinc-900/85 text-white">
                          <span className="text-xl">{template.icon}</span>
                        </span>
                        <div>
                          <p className="text-xl font-semibold text-foreground">{template.name}</p>
                          <p className="mt-1 text-sm text-muted-foreground">{template.description}</p>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      )}

      {showWorkflowSections && (
      <Dialog open={Boolean(builderRuleId)} onOpenChange={(open) => !open && setBuilderRuleId(null)}>
        <DialogContent className="h-[86vh] max-w-[96vw] overflow-hidden border-border bg-card p-0">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <div className="space-y-0.5">
              <p className="text-sm text-muted-foreground">Workflows</p>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={builderRuleName}
                  onChange={(event) => setBuilderRuleName(event.target.value)}
                  className="h-8 w-[280px] border-none bg-transparent px-0 text-lg font-semibold text-foreground focus-visible:ring-0"
                />
                <Badge variant={builderRule?.enabled ? "secondary" : "outline"}>
                  {builderRule?.enabled ? "Active" : "Draft"}
                </Badge>
                <span className="text-sm text-muted-foreground">{builderRule ? formatUpdated(builderRule.updatedAt) : ""}</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {builderRule && (
                <Button variant="outline" className="h-9" onClick={() => requestDelete(builderRule.id)}>
                  <Trash2 className="mr-2 h-4 w-4" />
                  Delete
                </Button>
              )}
              <Button className="h-9 bg-primary text-primary-foreground" isLoading={builderSaving} onClick={() => void handleSaveBuilder()}>
                Save
              </Button>
            </div>
          </div>

          <div className="relative h-full overflow-auto bg-[#080d1f]">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(129,140,248,0.26)_1px,transparent_1.6px)] [background-size:18px_18px] opacity-55" />

            <div className="relative" style={{ width: CANVAS_WIDTH, height: CANVAS_HEIGHT }}>
              <ConnectionLine from={builderAnchors.triggerToMessageFrom} to={builderAnchors.triggerToMessageTo} />
              <ConnectionLine from={builderAnchors.messageToFallbackFrom} to={builderAnchors.messageToFallbackTo} dashed />
              {(() => {
                const TriggerIcon = getTriggerIcon(builderRule?.triggerType || "");
                return (
              <div
                className="absolute rounded-2xl border border-violet-300/20 bg-violet-500/10 p-5 shadow-[0_24px_60px_-38px_rgba(76,29,149,0.9)]"
                style={{ width: NODE_SIZES.trigger.w, left: builderConfig.nodes.trigger.x, top: builderConfig.nodes.trigger.y }}
              >
                <button
                  type="button"
                  onMouseDown={(event) => beginNodeDrag(event, "trigger")}
                  className="mb-3 inline-flex cursor-grab items-center gap-2 rounded-full border border-violet-300/30 bg-violet-400/20 px-3 py-1 text-xs text-violet-100"
                >
                  <Circle className="h-3 w-3" />
                  WHEN
                </button>
                <p className="flex items-center gap-3 text-3xl font-semibold text-white">
                  <TriggerIcon className="h-6 w-6 text-violet-100/90" />
                  {getTriggerTitle(builderRule?.triggerType)}
                </p>
                <p className="mt-2 text-base text-violet-100/80">
                  {getTriggerDescription(builderRule?.triggerType)}
                </p>

                <div className="mt-5 space-y-2">
                  <div className="rounded-lg border border-violet-300/20 bg-black/20 px-3 py-2 text-sm text-violet-100/90">Channel: Web</div>
                  <div className="rounded-lg border border-violet-300/20 bg-black/20 px-3 py-2 text-sm text-violet-100/90">Audience: Users + Leads</div>
                </div>
              </div>
                );
              })()}

              <div
                className="absolute rounded-2xl border border-violet-300/25 bg-violet-500/12 p-5 shadow-[0_24px_60px_-38px_rgba(76,29,149,0.95)]"
                style={{ width: NODE_SIZES.message.w, left: builderConfig.nodes.message.x, top: builderConfig.nodes.message.y }}
              >
                <button
                  type="button"
                  onMouseDown={(event) => beginNodeDrag(event, "message")}
                  className="mb-3 inline-flex cursor-grab items-center gap-2 rounded-full border border-violet-300/30 bg-violet-400/20 px-3 py-1 text-xs text-violet-100"
                >
                  <Circle className="h-3 w-3" />
                  Message flow
                </button>

                <Label className="text-xs uppercase tracking-[0.16em] text-violet-100/80">Reply message</Label>
                <Textarea
                  value={builderConfig.greeting}
                  onChange={(event) =>
                    setBuilderConfig((previous) => ({
                      ...previous,
                      greeting: event.target.value,
                    }))
                  }
                  rows={4}
                  className="mt-2 border-violet-300/20 bg-black/25 text-base text-white placeholder:text-violet-200/60"
                  placeholder="Hello! How can I help you today?"
                />

                <div className="mt-4">
                  <Label className="text-xs uppercase tracking-[0.16em] text-violet-100/80">Quick replies</Label>
                  <div className="mt-2 flex gap-2">
                    <Input
                      value={newReply}
                      onChange={(event) => setNewReply(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          handleAddQuickReply();
                        }
                      }}
                      placeholder="Add reply option"
                      className="border-violet-300/20 bg-black/25 text-white placeholder:text-violet-200/60"
                    />
                    <Button type="button" variant="outline" onClick={handleAddQuickReply} className="border-violet-300/30 text-violet-100">
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {builderConfig.quickReplies.map((reply) => (
                      <button
                        key={reply}
                        type="button"
                        onClick={() => handleRemoveQuickReply(reply)}
                        className="rounded-full border border-violet-300/30 bg-violet-500/25 px-3 py-1 text-sm text-violet-100 hover:bg-violet-500/40"
                        title="Click to remove"
                      >
                        {reply}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between rounded-lg border border-violet-300/20 bg-black/20 px-3 py-2">
                  <span className="text-sm text-violet-100/90">Let customer type freely</span>
                  <Switch
                    checked={builderConfig.allowFreeText}
                    onCheckedChange={(checked) =>
                      setBuilderConfig((previous) => ({
                        ...previous,
                        allowFreeText: Boolean(checked),
                      }))
                    }
                  />
                </div>

                <div className="mt-4 space-y-2 rounded-lg border border-violet-300/20 bg-black/20 p-3">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs uppercase tracking-[0.16em] text-violet-100/80">
                      Drag-and-drop steps
                    </Label>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button type="button" variant="outline" size="sm" className="border-violet-300/30 text-violet-100">
                          <Plus className="mr-1 h-3 w-3" />
                          Add step
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-64">
                        {ACTION_GROUPS.map((group) => (
                          <div key={group.label}>
                            <div className="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                              {group.label}
                            </div>
                            {group.items.map((item) => (
                              <DropdownMenuItem
                                key={item.type}
                                disabled={item.type === "send_message" || item.type === "show_quick_replies"}
                                onClick={() => handleAddBuilderAction(item.type)}
                              >
                                {item.label}
                              </DropdownMenuItem>
                            ))}
                          </div>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  {builderVisibleActions.length === 0 ? (
                    <p className="text-sm text-violet-100/70">No extra steps yet. Add tags, assignment, SLA, or alerts.</p>
                  ) : (
                    <div className="space-y-2">
                      {builderVisibleActions.map((action) => (
                        <div
                          key={action.id}
                          draggable
                          onDragStart={() => setDragActionId(action.id)}
                          onDragOver={(event) => {
                            event.preventDefault();
                            setDragOverActionId(action.id);
                          }}
                          onDrop={(event) => {
                            event.preventDefault();
                            if (dragActionId) {
                              handleReorderBuilderActions(dragActionId, action.id);
                            }
                          }}
                          onDragEnd={() => {
                            setDragActionId(null);
                            setDragOverActionId(null);
                          }}
                          className={`rounded-lg border p-3 ${
                            dragOverActionId === action.id
                              ? "border-violet-300/60 bg-violet-500/20"
                              : "border-violet-300/25 bg-black/30"
                          }`}
                        >
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-sm font-semibold text-violet-100">
                              <GripVertical className="h-4 w-4 opacity-80" />
                              {ACTION_LABELS[action.type] || action.type}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveBuilderAction(action.id)}
                              className="rounded-md p-1 text-violet-100/70 hover:bg-violet-500/20 hover:text-white"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>

                          {action.type === "assign_user" && (
                            <div className="grid gap-2 sm:grid-cols-2">
                              <Input
                                placeholder="User ID"
                                value={String(action.value?.userId || "")}
                                onChange={(event) =>
                                  handleUpdateBuilderActionValue(action.id, {
                                    ...action.value,
                                    userId: event.target.value,
                                  })
                                }
                                className="border-violet-300/20 bg-black/30 text-white placeholder:text-violet-200/60"
                              />
                              <Input
                                placeholder="Reason (optional)"
                                value={String(action.value?.reason || "")}
                                onChange={(event) =>
                                  handleUpdateBuilderActionValue(action.id, {
                                    ...action.value,
                                    reason: event.target.value,
                                  })
                                }
                                className="border-violet-300/20 bg-black/30 text-white placeholder:text-violet-200/60"
                              />
                            </div>
                          )}

                          {action.type === "add_tag" && (
                            <Input
                              placeholder="Tag name"
                              value={String(action.value || "")}
                              onChange={(event) => handleUpdateBuilderActionValue(action.id, event.target.value)}
                              className="border-violet-300/20 bg-black/30 text-white placeholder:text-violet-200/60"
                            />
                          )}

                          {action.type === "show_article" && (
                            <Input
                              placeholder="Article URL or slug"
                              value={String(action.value || "")}
                              onChange={(event) => handleUpdateBuilderActionValue(action.id, event.target.value)}
                              className="border-violet-300/20 bg-black/30 text-white placeholder:text-violet-200/60"
                            />
                          )}

                          {action.type === "set_lifecycle_status" && (
                            <Select
                              value={String(action.value || "open")}
                              onValueChange={(value) => handleUpdateBuilderActionValue(action.id, value)}
                            >
                              <SelectTrigger className="border-violet-300/20 bg-black/30 text-white">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="open">Open</SelectItem>
                                <SelectItem value="waiting_customer">Waiting customer</SelectItem>
                                <SelectItem value="waiting_internal">Waiting internal</SelectItem>
                                <SelectItem value="closed">Closed</SelectItem>
                              </SelectContent>
                            </Select>
                          )}

                          {action.type === "snooze" && (
                            <Input
                              type="number"
                              min={1}
                              placeholder="Snooze hours"
                              value={String(action.value?.hours || 24)}
                              onChange={(event) =>
                                handleUpdateBuilderActionValue(action.id, {
                                  ...action.value,
                                  hours: Number(event.target.value || 24),
                                })
                              }
                              className="border-violet-300/20 bg-black/30 text-white placeholder:text-violet-200/60"
                            />
                          )}

                          {action.type === "slack_alert" && (
                            <div className="grid gap-2">
                              <Input
                                placeholder="Alert message"
                                value={String(action.value?.text || "")}
                                onChange={(event) =>
                                  handleUpdateBuilderActionValue(action.id, {
                                    ...action.value,
                                    text: event.target.value,
                                  })
                                }
                                className="border-violet-300/20 bg-black/30 text-white placeholder:text-violet-200/60"
                              />
                              <Input
                                placeholder="Slack channel ID (optional)"
                                value={String(action.value?.channelId || "")}
                                onChange={(event) =>
                                  handleUpdateBuilderActionValue(action.id, {
                                    ...action.value,
                                    channelId: event.target.value,
                                  })
                                }
                                className="border-violet-300/20 bg-black/30 text-white placeholder:text-violet-200/60"
                              />
                            </div>
                          )}

                          {action.type === "add_note" && (
                            <Textarea
                              rows={3}
                              placeholder="Internal note"
                              value={String(action.value?.text || "")}
                              onChange={(event) =>
                                handleUpdateBuilderActionValue(action.id, {
                                  ...action.value,
                                  text: event.target.value,
                                })
                              }
                              className="border-violet-300/20 bg-black/30 text-white placeholder:text-violet-200/60"
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div
                className="absolute rounded-2xl border border-violet-300/20 bg-[#131a35]/90 p-5 shadow-[0_24px_60px_-38px_rgba(15,23,42,0.95)]"
                style={{ width: NODE_SIZES.fallback.w, left: builderConfig.nodes.fallback.x, top: builderConfig.nodes.fallback.y }}
              >
                <button
                  type="button"
                  onMouseDown={(event) => beginNodeDrag(event, "fallback")}
                  className="mb-3 inline-flex cursor-grab items-center gap-2 rounded-full border border-violet-300/30 bg-violet-400/20 px-3 py-1 text-xs text-violet-100"
                >
                  <Circle className="h-3 w-3" />
                  Next action
                </button>

                <div className="flex items-center gap-2 text-2xl font-semibold text-white">
                  <AlertCircle className="h-5 w-5 text-violet-200" />
                  Other workflows will respond
                </div>

                <p className="mt-2 text-base text-violet-100/80">
                  Continue this flow with AI assistant or add a human handoff action.
                </p>

                <div className="mt-4 space-y-3">
                  <button
                    type="button"
                    onClick={() =>
                      setBuilderConfig((previous) => ({
                        ...previous,
                        useAiFallback: !previous.useAiFallback,
                      }))
                    }
                    className={`flex w-full items-center justify-center rounded-xl border px-3 py-2 text-base transition ${
                      builderConfig.useAiFallback
                        ? "border-violet-300/50 bg-violet-400/30 text-violet-50"
                        : "border-violet-300/25 bg-black/25 text-violet-100/80"
                    }`}
                  >
                    <Bot className="mr-2 h-4 w-4" />
                    {builderConfig.useAiFallback ? "AI fallback enabled" : "Enable AI fallback"}
                  </button>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className="flex w-full items-center justify-center rounded-xl border border-violet-300/25 bg-black/20 px-3 py-2 text-base text-violet-100/90"
                      >
                        <Link2 className="mr-2 h-4 w-4" />
                        Add action
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56">
                      {ACTION_GROUPS.flatMap((group) =>
                        group.items
                          .filter((item) => item.type !== "send_message" && item.type !== "show_quick_replies")
                          .map((item) => (
                            <DropdownMenuItem key={`${group.label}-${item.type}`} onClick={() => handleAddBuilderAction(item.type)}>
                              {item.label}
                            </DropdownMenuItem>
                          ))
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      )}

      {showWorkflowSections && (
      <Dialog
        open={Boolean(deleteWorkflowId)}
        onOpenChange={(open) => {
          if (!open) setDeleteWorkflowId(null);
        }}
      >
        <DialogContent className="max-w-md border-border bg-card">
          <DialogHeader>
            <DialogTitle>Delete workflow?</DialogTitle>
            <DialogDescription>This action cannot be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteWorkflowId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={async () => {
                if (!deleteWorkflowId) return;
                const workflowId = deleteWorkflowId;
                setDeleteWorkflowId(null);
                await handleDelete(workflowId);
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      )}
    </div>
  );
}
