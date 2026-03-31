import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AIState,
  FirstResponderMode,
  Widget,
  WidgetRoutingConfig,
  defaultWidget
} from "@/components/widget-editor/widget-types";
import { FullWidgetPreview } from "@/components/widget-editor/full-widget-preview";
import { Spinner } from "@/components/ui/spinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { toast, Toaster } from "@/components/ui/use-toast";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import {
  Loader2,
  Monitor,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun
} from "lucide-react";
import { collection, getDocs, query, where, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getCurrentUserTeam, Team, updateTeam } from "@/services/teams";
import { getAIEntitlement } from "@/services/entitlements";
import { getCurrentUserId } from "@/services/permissions";
import { isTeamAdmin } from "@/services/teamMembers";
import { getAgents, updateAgent } from "@/services/agents";
import { AgentConfig } from "@/types/agent";
import { getWidgetById, updateWidgetRouting } from "@/services/widgets";

const mergeWidget = (incoming: Widget): Widget => {
  const defaultRouting = defaultWidget.routing as WidgetRoutingConfig;
  const incomingRouting: Partial<WidgetRoutingConfig> = incoming.routing ?? {};
  const normalizedFirstResponder =
    String(incomingRouting.firstResponder || "").toLowerCase() === "ai"
      ? "ai_first"
      : incomingRouting.firstResponder;
  return {
    ...defaultWidget,
    ...incoming,
    routing: {
      ...defaultRouting,
      ...incomingRouting,
      firstResponder: (normalizedFirstResponder || defaultRouting?.firstResponder) as FirstResponderMode,
      handoffPolicy: {
        ...(defaultRouting?.handoffPolicy || {}),
        ...(incomingRouting?.handoffPolicy || {})
      },
      availability: {
        ...(defaultRouting?.availability || {}),
        ...(incomingRouting?.availability || {}),
        schedule:
          incomingRouting?.availability?.schedule?.length
            ? incomingRouting.availability.schedule
            : defaultRouting?.availability?.schedule
      },
      offlineBehavior: {
        ...(defaultRouting?.offlineBehavior || {}),
        ...(incomingRouting?.offlineBehavior || {})
      },
      endUserDisclosure: {
        ...(defaultRouting?.endUserDisclosure || {}),
        ...(incomingRouting?.endUserDisclosure || {})
      },
      rollout: {
        ...(defaultRouting?.rollout || {}),
        ...(incomingRouting?.rollout || {}),
        testModeAudience: {
          ...(defaultRouting?.rollout?.testModeAudience || {}),
          ...(incomingRouting?.rollout?.testModeAudience || {})
        },
        liveAudience: {
          ...(defaultRouting?.rollout?.liveAudience || {}),
          ...(incomingRouting?.rollout?.liveAudience || {})
        },
        allowedDomains:
          incomingRouting?.rollout?.allowedDomains ??
          defaultRouting?.rollout?.allowedDomains
      }
    },
    design: {
      ...defaultWidget.design,
      ...(incoming.design || {})
    },
    content: {
      ...defaultWidget.content,
      ...(incoming.content || {})
    },
    behavior: {
      ...defaultWidget.behavior,
      ...(incoming.behavior || {})
    },
    integration: {
      ...defaultWidget.integration,
      ...(incoming.integration || {})
    },
    visibility: incoming.visibility || {
      showAllPages: true,
      showContains: [],
      hideContains: []
    },
    stats: incoming.stats || { views: 0, interactions: 0, leads: 0 },
    chatConfig: {
      ...(incoming.chatConfig || {})
    }
  };
};

export default function WidgetCoveragePage() {
  const navigate = useNavigate();
  const { widgetId } = useParams();
  const [widget, setWidget] = useState<Widget | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [agents, setAgents] = useState<AgentConfig[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(false);
  const [agentsError, setAgentsError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [teamId, setTeamId] = useState<string | null>(null);
  const [planType, setPlanType] = useState<"core" | "autonomous">("core");
  const [subscriptionStatus, setSubscriptionStatus] = useState<string | null>(null);
  const [teamData, setTeamData] = useState<Team | null>(null);
  const [knowledgeLoading, setKnowledgeLoading] = useState(false);
  const [knowledgeTotal, setKnowledgeTotal] = useState(0);
  const [knowledgeReady, setKnowledgeReady] = useState(0);
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");
  const [previewScenario, setPreviewScenario] = useState<"lead" | "support" | "handoff">("lead");
  const [previewTheme, setPreviewTheme] = useState<"light" | "dark">("light");

  const skipInitialSaveRef = useRef(true);
  const saveTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    const fetchWidget = async () => {
      if (!widgetId) {
        setError("Missing widget ID.");
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const existingWidget = await getWidgetById(widgetId);
        if (!existingWidget) {
          setError("Widget not found.");
          return;
        }
        skipInitialSaveRef.current = true;
        setWidget(mergeWidget(existingWidget));
      } catch (err) {
        console.error("Failed to load widget:", err);
        setError("We couldn't load this widget.");
      } finally {
        setLoading(false);
      }
    };

    void fetchWidget();
  }, [widgetId]);

  useEffect(() => {
    if (!widget) return;
    setPreviewTheme(widget.design.theme === "dark" ? "dark" : "light");
  }, [widget]);

  useEffect(() => {
    let isMounted = true;

    const loadTeamContext = async () => {
      try {
        const userId = getCurrentUserId();
        if (!userId) return;
        const team = await getCurrentUserTeam(userId);
        if (!isMounted) return;
        setTeamId(team?.id || null);
        setTeamData(team || null);
        if (team?.planType === "autonomous" || team?.planType === "core") {
          setPlanType(team.planType);
        }
        if (team?.id) {
          const admin = await isTeamAdmin(userId, team.id);
          if (!isMounted) return;
          setIsAdmin(admin);
        }
        setSubscriptionStatus(team?.subscriptionStatus || null);
      } catch (err) {
        console.error("Failed to load team context:", err);
      }
    };

    void loadTeamContext();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!teamId) return;
    let isMounted = true;

    const loadAgents = async () => {
      try {
        setAgentsLoading(true);
        setAgentsError(null);
        const loadedAgents = await getAgents(teamId);
        if (!isMounted) return;
        setAgents(loadedAgents);
      } catch (err) {
        console.error("Failed to load agents:", err);
        if (isMounted) {
          setAgentsError("Unable to load agents.");
        }
      } finally {
        if (isMounted) {
          setAgentsLoading(false);
        }
      }
    };

    void loadAgents();
    return () => {
      isMounted = false;
    };
  }, [teamId]);

  useEffect(() => {
    if (!teamId) return;
    let isMounted = true;

    const loadKnowledgeStats = async () => {
      try {
        setKnowledgeLoading(true);
        const uploadsRef = collection(db, "knowledgeBaseUploads");
        const uploadsQuery = query(uploadsRef, where("teamId", "==", teamId));
        const snapshot = await getDocs(uploadsQuery);
        let total = 0;
        let ready = 0;
        snapshot.forEach((docSnap) => {
          total += 1;
          const status = docSnap.data()?.status;
          if (status === "indexed") {
            ready += 1;
          }
        });
        if (!isMounted) return;
        setKnowledgeTotal(total);
        setKnowledgeReady(ready);
      } catch (error) {
        console.error("Failed to load knowledge stats:", error);
      } finally {
        if (isMounted) {
          setKnowledgeLoading(false);
        }
      }
    };

    void loadKnowledgeStats();
    return () => {
      isMounted = false;
    };
  }, [teamId]);

  useEffect(() => {
    if (!widget?.id) return;
    if (skipInitialSaveRef.current) {
      skipInitialSaveRef.current = false;
      return;
    }

    if (saveTimeoutRef.current) {
      window.clearTimeout(saveTimeoutRef.current);
    }

    saveTimeoutRef.current = window.setTimeout(async () => {
      try {
        setIsSaving(true);
        await updateWidgetRouting(widget.id!, widget.routing || defaultWidget.routing);
      } catch (err) {
        console.error("Failed to save routing:", err);
        toast({
          type: "error",
          title: "Save failed",
          description: "We couldn't save routing changes."
        });
      } finally {
        setIsSaving(false);
      }
    }, 600);

    return () => {
      if (saveTimeoutRef.current) {
        window.clearTimeout(saveTimeoutRef.current);
      }
    };
  }, [widget?.routing, widget?.id]);

  const updateRouting = (updater: (current: WidgetRoutingConfig) => WidgetRoutingConfig) => {
    setWidget((current) => {
      if (!current) return current;
      const nextRouting = updater(
        current.routing || (defaultWidget.routing as WidgetRoutingConfig)
      );
      return {
        ...current,
        routing: nextRouting,
        updatedAt: new Date()
      };
    });
  };

  if (loading && !widget) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <Spinner className="h-8 w-8 mx-auto mb-4" />
          <p className="text-muted-foreground">Loading coverage...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <div className="bg-destructive/10 text-destructive p-4 rounded-md mb-4">
            {error}
          </div>
          <Button onClick={() => navigate("/widget")}>Back to Widgets</Button>
        </div>
      </div>
    );
  }

  if (!widget) {
    return null;
  }

  const routing = widget.routing || defaultWidget.routing;
  const { canUseAI: aiEntitled, isTrialing } = getAIEntitlement({
    planType,
    subscriptionStatus
  });
  const isSubscriptionInactive =
    Boolean(subscriptionStatus) && !["active", "trialing"].includes(subscriptionStatus || "");
  const routingLocked = !isAdmin || isSubscriptionInactive;
  const selectedAgent = agents.find((agent) => agent.id === routing?.agentId) || null;
  const previewTimestamp =
    routing?.lastAIPreviewAt || selectedAgent?.lastPreviewAt || null;
  const previewRecent = previewTimestamp
    ? Date.now() - new Date(previewTimestamp).getTime() <= 1000 * 60 * 60 * 24 * 30
    : false;
  const hasKnowledgeReady = knowledgeReady > 0;
  const talkToHumanOk =
    Boolean(routing?.talkToHumanEnabled) && Boolean(routing?.handoffPolicy?.onRequest);
  const disclosureOk = routing?.endUserDisclosure?.showAIBadge !== false;
  const fallbackOk = Boolean(
    routing?.handoffPolicy?.onLowConfidence || routing?.handoffPolicy?.onNoAnswer
  );
  const aiGateMissing: string[] = [];
  if (!routing?.agentId) aiGateMissing.push("Select an agent");
  if (!hasKnowledgeReady) aiGateMissing.push("Add knowledge");
  if (!previewRecent) aiGateMissing.push("Run preview");
  if (!talkToHumanOk) aiGateMissing.push("Enable talk to human");
  if (!fallbackOk) aiGateMissing.push("Enable AI fallback");
  if (!disclosureOk) aiGateMissing.push("Show AI badge");
  const aiLiveReady = aiEntitled && aiGateMissing.length === 0;

  const firstResponderOptions: Array<{
    value: FirstResponderMode;
    label: string;
    description: string;
    locked?: boolean;
  }> = [
    {
      value: "human",
      label: "Team answers",
      description: "Your team handles every conversation."
    },
    {
      value: "ai_first",
      label: "AI answers first",
      description: "AI leads, with human handoff when needed.",
      locked: !aiEntitled
    },
    {
      value: "hybrid",
      label: "Team online, AI off-hours",
      description: "Team handles live hours, AI covers after hours.",
      locked: !aiEntitled
    }
  ];

  const aiStateOptions: Array<{
    value: AIState;
    label: string;
    description: string;
    disabled?: boolean;
  }> = [
    {
      value: "off",
      label: "Off",
      description: "AI never responds."
    },
    {
      value: "test",
      label: "Internal only",
      description: "Only your team sees AI."
    },
    {
      value: "live",
      label: "Visible to visitors",
      description: "AI responds for your visitors.",
      disabled: !aiLiveReady
    }
  ];

  const awayBehaviorOptions = [
    { value: "showContactForm", label: "Show contact form" },
    { value: "allowAI", label: "Allow AI if enabled" },
    { value: "hideWidget", label: "Hide widget" }
  ];

  const offlineBehaviorOptions = [
    { value: "contactForm", label: "Contact form" },
    { value: "aiIfEnabled", label: "AI if enabled" },
    { value: "hideWidget", label: "Hide widget" }
  ];

  const testAudienceOptions = [
    { value: "teammates", label: "Teammates only" },
    { value: "emailDomain", label: "Email domain" },
    { value: "queryParam", label: "Query param" },
    { value: "ipAllowList", label: "IP allow list" }
  ];

  const liveAudienceOptions = [
    { value: "all", label: "All visitors" },
    { value: "segment", label: "Segment" }
  ];

  const weekDays = [
    { label: "Mon", value: 1 },
    { label: "Tue", value: 2 },
    { label: "Wed", value: 3 },
    { label: "Thu", value: 4 },
    { label: "Fri", value: 5 },
    { label: "Sat", value: 6 },
    { label: "Sun", value: 0 }
  ];

  const previewDomain =
    widget.connectedDomain ||
    widget.connectedUrl?.replace(/^https?:\/\//, "") ||
    "preview.adealo.com";

  const handleFirstResponderChange = (value: FirstResponderMode) => {
    if (value !== "human" && !aiEntitled) {
      toast({
        type: "error",
        title: "AI access required",
        description: "Start a trial or upgrade to Autonomous to enable AI routing."
      });
      return;
    }

    updateRouting((current) => {
      const next: WidgetRoutingConfig = { ...current, firstResponder: value };

      if (value === "human") {
        next.aiState = "off";
        next.talkToHumanEnabled = false;
        next.handoffPolicy = {
          ...(current.handoffPolicy || defaultWidget.routing?.handoffPolicy || {
            onRequest: false,
            onLowConfidence: true,
            onNoAnswer: true
          }),
          onRequest: false
        };
      } else {
        next.talkToHumanEnabled = true;
        next.handoffPolicy = {
          ...(current.handoffPolicy || defaultWidget.routing?.handoffPolicy || {
            onRequest: true,
            onLowConfidence: true,
            onNoAnswer: true
          }),
          onRequest: true
        };
        if (current.aiState === "off") {
          next.aiState = "test";
        }
      }

      return next;
    });
  };

  const handleAiStateChange = (value: AIState) => {
    if (value === "live" && !aiLiveReady) {
      toast({
        type: "error",
        title: "Complete AI setup",
        description: "Finish the AI checklist before going live."
      });
      return;
    }
    updateRouting((current) => ({
      ...current,
      aiState: value
    }));
  };

  const handleMarkPreview = async () => {
    const now = new Date().toISOString();
    updateRouting((current) => ({
      ...current,
      lastAIPreviewAt: now
    }));

    if (routing?.agentId) {
      const agent = agents.find((entry) => entry.id === routing.agentId);
      if (agent?.id) {
        try {
          await updateAgent({
            ...agent,
            lastPreviewAt: now
          });
        } catch (error) {
          console.error("Failed to update agent preview timestamp:", error);
        }
      }
    }

    if (
      teamId &&
      teamData &&
      teamData.subscriptionStatus === "trialing" &&
      teamData.planType === "autonomous" &&
      !teamData.firstAIPreviewAt
    ) {
      try {
        await updateTeam(teamId, { firstAIPreviewAt: serverTimestamp() });
        setTeamData((current) =>
          current ? { ...current, firstAIPreviewAt: serverTimestamp() } : current
        );
        toast({
          title: "Your AI just proved value 🤖",
          description: "Activate Autonomous to keep AI coverage live."
        });
      } catch (error) {
        console.error("Failed to record AI preview milestone:", error);
      }
    }
  };

  return (
    <div className="h-full flex flex-col bg-background overflow-hidden">
      <div className="container mx-auto flex-1 min-h-0 py-4 flex flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-sm text-muted-foreground">Widget coverage</div>
            <h1 className="text-2xl font-semibold text-foreground">
              Who answers your customers — and when?
            </h1>
            <p className="text-sm text-muted-foreground">
              Choose whether your team, AI, or both handle incoming conversations.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={() => navigate("/widget")}>Back to Widgets</Button>
            <Badge variant={isSaving ? "secondary" : "outline"}>
              {isSaving ? "Saving..." : "All changes saved"}
            </Badge>
          </div>
        </div>

        {isTrialing && (
          <Card className="border border-primary/20 bg-primary/5">
            <CardContent className="py-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-foreground">Trial setup</div>
                <div className="text-xs text-muted-foreground">
                  Choose team, AI, or a mix — then verify your AI setup before going live.
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate("/create-agent")}
                  disabled={!aiEntitled}
                >
                  Create agent
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate("/settings?section=knowledge-base")}
                  disabled={!aiEntitled}
                >
                  Add knowledge
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleMarkPreview}
                  disabled={!aiEntitled || routingLocked}
                >
                  Run preview
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {isSubscriptionInactive && (
          <Card className="border border-amber-500/30 bg-amber-500/10">
            <CardContent className="py-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-foreground">Trial ended</div>
                <div className="text-xs text-muted-foreground">
                  Activate a plan to keep coverage live and unlock editing.
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => navigate("/checkout")}>
                  Activate plan
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="flex-1 min-h-0 h-full grid gap-6 lg:grid-cols-[620px_420px] justify-center">
          <div className="flex min-h-0 h-full flex-col gap-6 overflow-y-auto pr-2">
            {routingLocked && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                Only workspace admins can edit routing and AI coverage.
              </div>
            )}

            <Card>
              <CardHeader className="border-b">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 rounded-md bg-muted p-2">
                    <ShieldCheck className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div>
                    <CardTitle className="text-base">Who answers first?</CardTitle>
                    <p className="text-xs text-muted-foreground">
                      Set who handles new conversations and when.
                    </p>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-2">
                  <Label>Who answers first?</Label>
                  <div className="grid gap-3 md:grid-cols-3">
                    {firstResponderOptions.map((option) => {
                      const selected = routing?.firstResponder === option.value;
                      const locked = option.locked && option.value !== "human";
                      return (
                        <button
                          key={option.value}
                          type="button"
                          disabled={routingLocked || locked}
                          onClick={() => handleFirstResponderChange(option.value)}
                          className={`rounded-lg border p-3 text-left transition ${
                            selected
                              ? "border-primary/60 bg-primary/5"
                              : "hover:border-muted-foreground/40"
                          } ${locked ? "opacity-50 cursor-not-allowed" : ""}`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="text-sm font-medium">{option.label}</div>
                            {locked && (
                              <Badge variant="outline" className="text-[10px] uppercase">
                                Unlock AI
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground mt-1">
                            {option.description}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {!aiEntitled && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                      AI routing is available during trial or on Autonomous.
                    </div>
                  )}
                </div>

                {routing?.firstResponder !== "human" && (
                  <>
                    <div className="space-y-2">
                      <Label>Assigned agent</Label>
                      {agentsLoading ? (
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Loading agents...
                        </div>
                      ) : agents.length > 0 ? (
                        <Select
                          value={routing?.agentId || ""}
                          onValueChange={(value) =>
                            updateRouting((current) => ({
                              ...current,
                              agentId: value
                            }))
                          }
                          disabled={routingLocked}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select an agent" />
                          </SelectTrigger>
                          <SelectContent>
                            {agents.map((agentOption) => (
                              <SelectItem key={agentOption.id} value={agentOption.id || ""}>
                                {agentOption.name || agentOption.agent_name || "Agent"}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
                          {agentsError || "No agents found yet. Create one to assign it here."}
                          {isAdmin && (
                            <Button
                              variant="link"
                              size="sm"
                              className="px-0"
                              onClick={() => navigate("/create-agent")}
                            >
                              Create agent
                            </Button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      <Label>AI visibility</Label>
                      <Select
                        value={routing?.aiState || "off"}
                        onValueChange={(value) => handleAiStateChange(value as AIState)}
                        disabled={routingLocked || !routing?.agentId}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select AI state" />
                        </SelectTrigger>
                        <SelectContent>
                          {aiStateOptions.map((option) => (
                            <SelectItem
                              key={option.value}
                              value={option.value}
                              disabled={option.disabled}
                            >
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <div className="text-xs text-muted-foreground">
                        {aiStateOptions.find((option) => option.value === routing?.aiState)
                          ?.description || ""}
                      </div>
                    </div>

                    <div className="rounded-lg border bg-muted/40 p-3 space-y-2 text-xs">
                      <div className="font-medium text-foreground">AI setup checklist</div>
                      {aiLiveReady ? (
                        <div className="text-emerald-400">All requirements are complete.</div>
                      ) : (
                        <ul className="list-disc pl-5 text-muted-foreground space-y-1">
                          {aiGateMissing.map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-sm font-medium">Allow human handoff</div>
                          <div className="text-xs text-muted-foreground">
                            Let visitors request human handoff in the conversation flow.
                          </div>
                        </div>
                        <Switch
                          checked={routing?.talkToHumanEnabled ?? false}
                          onCheckedChange={(checked) =>
                            updateRouting((current) => ({
                              ...current,
                              talkToHumanEnabled: checked,
                              handoffPolicy: {
                                ...(current.handoffPolicy || {}),
                                onRequest: checked
                              }
                            }))
                          }
                          disabled={routingLocked}
                        />
                      </div>

                      <div className="grid gap-2 md:grid-cols-2">
                        {[
                          { key: "onLowConfidence", label: "Low confidence" },
                          { key: "onNoAnswer", label: "No answer" },
                          { key: "onSensitiveTopic", label: "Sensitive topic" }
                        ].map((item) => (
                          <div key={item.key} className="flex items-center gap-2">
                            <Checkbox
                              checked={Boolean((routing?.handoffPolicy as any)?.[item.key])}
                              onCheckedChange={(checked) =>
                                updateRouting((current) => ({
                                  ...current,
                                  handoffPolicy: {
                                    ...(current.handoffPolicy || {}),
                                    [item.key]: Boolean(checked)
                                  }
                                }))
                              }
                              disabled={routingLocked}
                            />
                            <span className="text-sm">{item.label}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-3">
                      <Label>AI disclosure</Label>
                      <div className="flex items-center justify-between rounded-lg border bg-muted/30 p-3">
                        <div>
                          <div className="text-sm font-medium">Show AI badge</div>
                          <div className="text-xs text-muted-foreground">
                            Visitors must know they are talking to AI.
                          </div>
                        </div>
                        <Switch
                          checked={routing?.endUserDisclosure?.showAIBadge !== false}
                          onCheckedChange={(checked) =>
                            updateRouting((current) => ({
                              ...current,
                              endUserDisclosure: {
                                ...(current.endUserDisclosure || {}),
                                showAIBadge: checked
                              }
                            }))
                          }
                          disabled={routingLocked}
                        />
                      </div>
                      <div className="grid gap-2 md:grid-cols-2">
                        <div className="space-y-2">
                          <Label className="text-xs text-muted-foreground">AI intro message</Label>
                          <Input
                            value={routing?.endUserDisclosure?.aiIntroMessage || ""}
                            onChange={(event) =>
                              updateRouting((current) => ({
                                ...current,
                                endUserDisclosure: {
                                  ...(current.endUserDisclosure || {}),
                                  aiIntroMessage: event.target.value
                                }
                              }))
                            }
                            disabled={routingLocked}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-xs text-muted-foreground">Expectations text</Label>
                          <Input
                            value={routing?.endUserDisclosure?.expectationsText || ""}
                            onChange={(event) =>
                              updateRouting((current) => ({
                                ...current,
                                endUserDisclosure: {
                                  ...(current.endUserDisclosure || {}),
                                  expectationsText: event.target.value
                                }
                              }))
                            }
                            disabled={routingLocked}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <Label>AI test audience</Label>
                      <div className="grid gap-2 md:grid-cols-2">
                        <Select
                          value={routing?.rollout?.testModeAudience?.type || "teammates"}
                          onValueChange={(value) =>
                            updateRouting((current) => ({
                              ...current,
                              rollout: {
                                ...(current.rollout || {}),
                                testModeAudience: {
                                  ...(current.rollout?.testModeAudience || {}),
                                  type: value as any
                                }
                              }
                            }))
                          }
                          disabled={routingLocked}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {testAudienceOptions.map((option) => (
                              <SelectItem key={option.value} value={option.value}>
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Input
                          value={routing?.rollout?.testModeAudience?.value || ""}
                          onChange={(event) =>
                            updateRouting((current) => ({
                              ...current,
                              rollout: {
                                ...(current.rollout || {}),
                                testModeAudience: {
                                  ...(current.rollout?.testModeAudience || { type: "teammates" }),
                                  value: event.target.value
                                }
                              }
                            }))
                          }
                          disabled={routingLocked}
                          placeholder="Optional value"
                        />
                      </div>
                    </div>

                    <div className="space-y-3">
                      <Label>AI live audience</Label>
                      <div className="grid gap-2 md:grid-cols-2">
                        <Select
                          value={routing?.rollout?.liveAudience?.type || "all"}
                          onValueChange={(value) =>
                            updateRouting((current) => ({
                              ...current,
                              rollout: {
                                ...(current.rollout || {}),
                                liveAudience: {
                                  ...(current.rollout?.liveAudience || {}),
                                  type: value as any
                                }
                              }
                            }))
                          }
                          disabled={routingLocked}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {liveAudienceOptions.map((option) => (
                              <SelectItem key={option.value} value={option.value}>
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Input
                          value={routing?.rollout?.liveAudience?.segmentId || ""}
                          onChange={(event) =>
                            updateRouting((current) => ({
                              ...current,
                              rollout: {
                                ...(current.rollout || {}),
                                liveAudience: {
                                  ...(current.rollout?.liveAudience || { type: "all" }),
                                  segmentId: event.target.value
                                }
                              }
                            }))
                          }
                          disabled={routingLocked}
                          placeholder="Segment ID (optional)"
                        />
                      </div>
                    </div>

                    <div className="space-y-3">
                      <Label>Allowed domains</Label>
                      <Input
                        value={(routing?.rollout?.allowedDomains || []).join(", ")}
                        onChange={(event) =>
                          updateRouting((current) => ({
                            ...current,
                            rollout: {
                              ...(current.rollout || {}),
                              allowedDomains: event.target.value
                                .split(",")
                                .map((entry) => entry.trim())
                                .filter(Boolean)
                            }
                          }))
                        }
                        disabled={routingLocked}
                        placeholder="example.com, staging.example.com"
                      />
                    </div>

                    <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-sm font-medium">AI preview</div>
                          <div className="text-xs text-muted-foreground">
                            Run a test conversation to validate AI behavior.
                          </div>
                          {previewTimestamp && (
                            <div className="text-xs text-muted-foreground mt-1">
                              Last preview: {new Date(previewTimestamp).toLocaleDateString()}
                            </div>
                          )}
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleMarkPreview}
                          disabled={routingLocked}
                        >
                          Mark preview done
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-medium">Knowledge base</div>
                          <div className="text-xs text-muted-foreground">
                            {knowledgeLoading
                              ? "Loading knowledge status..."
                              : `${knowledgeReady} of ${knowledgeTotal} sources indexed`}
                          </div>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => navigate("/settings?section=knowledge-base")}
                        >
                          Open knowledge base
                        </Button>
                      </div>
                    </div>
                  </>
                )}

                <div className="space-y-3">
                  <Label>Availability</Label>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-2">
                      <Label className="text-xs text-muted-foreground">Timezone</Label>
                      <Input
                        value={routing?.availability?.timezone || "UTC"}
                        onChange={(event) =>
                          updateRouting((current) => ({
                            ...current,
                            availability: {
                              ...(current.availability || {
                                timezone: "UTC",
                                schedule: [{ days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" }],
                                awayBehavior: "showContactForm"
                              }),
                              timezone: event.target.value
                            }
                          }))
                        }
                        disabled={routingLocked}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-xs text-muted-foreground">Away behavior</Label>
                      <Select
                        value={routing?.availability?.awayBehavior || "showContactForm"}
                        onValueChange={(value) =>
                          updateRouting((current) => ({
                            ...current,
                            availability: {
                              ...(current.availability || {
                                timezone: "UTC",
                                schedule: [{ days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" }],
                                awayBehavior: "showContactForm"
                              }),
                              awayBehavior: value as any
                            }
                          }))
                        }
                        disabled={routingLocked}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {awayBehaviorOptions.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs text-muted-foreground">Weekly schedule</Label>
                    <div className="flex flex-wrap gap-2">
                      {weekDays.map((day) => {
                        const schedule =
                          routing?.availability?.schedule?.[0] || {
                            days: [1, 2, 3, 4, 5],
                            start: "09:00",
                            end: "17:00"
                          };
                        const selected = schedule.days.includes(day.value);
                        return (
                          <button
                            key={day.value}
                            type="button"
                            onClick={() =>
                              updateRouting((current) => {
                                const currentSchedule =
                                  current.availability?.schedule?.[0] || {
                                    days: [1, 2, 3, 4, 5],
                                    start: "09:00",
                                    end: "17:00"
                                  };
                                const nextDays = new Set(currentSchedule.days);
                                if (nextDays.has(day.value)) {
                                  nextDays.delete(day.value);
                                } else {
                                  nextDays.add(day.value);
                                }
                                return {
                                  ...current,
                                  availability: {
                                    ...(current.availability || {
                                      timezone: "UTC",
                                      awayBehavior: "showContactForm",
                                      schedule: []
                                    }),
                                    schedule: [
                                      {
                                        ...currentSchedule,
                                        days: Array.from(nextDays)
                                      }
                                    ]
                                  }
                                };
                              })
                            }
                            disabled={routingLocked}
                            className={`rounded-full border px-3 py-1 text-xs ${
                              selected
                                ? "border-primary/60 bg-primary/10 text-primary"
                                : "border-muted/60 text-muted-foreground"
                            }`}
                          >
                            {day.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="grid gap-2 md:grid-cols-2">
                      <Input
                        type="time"
                        value={routing?.availability?.schedule?.[0]?.start || "09:00"}
                        onChange={(event) =>
                          updateRouting((current) => ({
                            ...current,
                            availability: {
                              ...(current.availability || {
                                timezone: "UTC",
                                schedule: [],
                                awayBehavior: "showContactForm"
                              }),
                              schedule: [
                                {
                                  ...(current.availability?.schedule?.[0] || {
                                    days: [1, 2, 3, 4, 5],
                                    start: "09:00",
                                    end: "17:00"
                                  }),
                                  start: event.target.value
                                }
                              ]
                            }
                          }))
                        }
                        disabled={routingLocked}
                      />
                      <Input
                        type="time"
                        value={routing?.availability?.schedule?.[0]?.end || "17:00"}
                        onChange={(event) =>
                          updateRouting((current) => ({
                            ...current,
                            availability: {
                              ...(current.availability || {
                                timezone: "UTC",
                                schedule: [],
                                awayBehavior: "showContactForm"
                              }),
                              schedule: [
                                {
                                  ...(current.availability?.schedule?.[0] || {
                                    days: [1, 2, 3, 4, 5],
                                    start: "09:00",
                                    end: "17:00"
                                  }),
                                  end: event.target.value
                                }
                              ]
                            }
                          }))
                        }
                        disabled={routingLocked}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <Label>Offline behavior</Label>
                  <Select
                    value={routing?.offlineBehavior?.mode || "contactForm"}
                    onValueChange={(value) =>
                      updateRouting((current) => ({
                        ...current,
                        offlineBehavior: {
                          ...(current.offlineBehavior || {
                            mode: "contactForm",
                            contactFormFields: ["name", "email", "message"],
                            autoReplyMessage: "We'll get back to you shortly."
                          }),
                          mode: value as any
                        }
                      }))
                    }
                    disabled={routingLocked}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {offlineBehaviorOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <div className="grid gap-2 md:grid-cols-2">
                    {["name", "email", "message", "phone"].map((field) => {
                      const selected =
                        routing?.offlineBehavior?.contactFormFields?.includes(field) ||
                        false;
                      return (
                        <div key={field} className="flex items-center gap-2">
                          <Checkbox
                            checked={selected}
                            onCheckedChange={(checked) =>
                              updateRouting((current) => {
                                const currentFields =
                                  current.offlineBehavior?.contactFormFields || [];
                                const next = new Set(currentFields);
                                if (checked) {
                                  next.add(field);
                                } else {
                                  next.delete(field);
                                }
                                return {
                                  ...current,
                                  offlineBehavior: {
                                    ...(current.offlineBehavior || {
                                      mode: "contactForm"
                                    }),
                                    contactFormFields: Array.from(next)
                                  }
                                };
                              })
                            }
                            disabled={routingLocked}
                          />
                          <span className="text-sm capitalize">{field}</span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs text-muted-foreground">Auto reply</Label>
                    <Textarea
                      value={routing?.offlineBehavior?.autoReplyMessage || ""}
                      onChange={(event) =>
                        updateRouting((current) => ({
                          ...current,
                          offlineBehavior: {
                            ...(current.offlineBehavior || { mode: "contactForm" }),
                            autoReplyMessage: event.target.value
                          }
                        }))
                      }
                      rows={2}
                      disabled={routingLocked}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="lg:sticky lg:top-8 self-start">
            <div className="flex flex-col w-full mt-1 gap-4">
              <div className="w-full rounded-2xl border border-muted/40 bg-background/60 px-4 py-3 shadow-[0_12px_32px_-24px_rgba(0,0,0,0.5)] backdrop-blur-xl">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm font-semibold">Preview controls</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant={previewDevice === "desktop" ? "secondary" : "ghost"}
                      size="sm"
                      onClick={() => setPreviewDevice("desktop")}
                      aria-label="Desktop preview"
                    >
                      <Monitor className="h-4 w-4" />
                    </Button>
                    <Button
                      variant={previewDevice === "mobile" ? "secondary" : "ghost"}
                      size="sm"
                      onClick={() => setPreviewDevice("mobile")}
                      aria-label="Mobile preview"
                    >
                      <Smartphone className="h-4 w-4" />
                    </Button>
                    <Button
                      variant={previewTheme === "light" ? "secondary" : "ghost"}
                      size="sm"
                      onClick={() => setPreviewTheme("light")}
                      aria-label="Light theme"
                    >
                      <Sun className="h-4 w-4" />
                    </Button>
                    <Button
                      variant={previewTheme === "dark" ? "secondary" : "ghost"}
                      size="sm"
                      onClick={() => setPreviewTheme("dark")}
                      aria-label="Dark theme"
                    >
                      <Moon className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                <div className="mt-3 rounded-md border border-dashed border-muted-foreground/30 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">Preview mode.</span>{" "}
                  This is a sandbox conversation. Go live when you are ready.
                </div>
                <div className="mt-3 space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">
                    Sample conversations
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant={previewScenario === "lead" ? "secondary" : "outline"}
                      onClick={() => setPreviewScenario("lead")}
                    >
                      Lead qualification
                    </Button>
                    <Button
                      size="sm"
                      variant={previewScenario === "support" ? "secondary" : "outline"}
                      onClick={() => setPreviewScenario("support")}
                    >
                      Support resolution
                    </Button>
                    <Button
                      size="sm"
                      variant={previewScenario === "handoff" ? "secondary" : "outline"}
                      onClick={() => setPreviewScenario("handoff")}
                    >
                      Handoff to human
                    </Button>
                  </div>
                </div>
              </div>
              <div className="flex-1 min-h-0 flex items-start justify-center">
                {previewDevice === "desktop" ? (
                  <div
                    className="flex flex-col overflow-hidden rounded-t-xl rounded-b-md border border-muted/60 bg-background/60 shadow-[0_30px_80px_-40px_rgba(0,0,0,0.6)] w-full max-w-[520px]"
                  >
                    <div className="flex items-center gap-2 border-b border-muted/60 bg-background/70 px-3 py-2">
                      <div className="flex gap-1">
                        <span className="h-2.5 w-2.5 rounded-full bg-muted" />
                        <span className="h-2.5 w-2.5 rounded-full bg-muted" />
                        <span className="h-2.5 w-2.5 rounded-full bg-muted" />
                      </div>
                      <div className="ml-2 flex-1 rounded-md bg-muted/40 px-2 py-1 text-xs text-muted-foreground truncate">
                        {previewDomain}
                      </div>
                    </div>
                    <FullWidgetPreview
                      widget={widget}
                      className="h-[min(900px,82vh)] w-full border-0 rounded-none shadow-none"
                      previewState="expanded"
                      theme={previewTheme}
                      previewScenario={previewScenario}
                    />
                  </div>
                ) : (
                  <div
                    className="flex flex-col overflow-hidden rounded-t-[28px] rounded-b-[18px] border border-muted/60 bg-background/60 shadow-[0_30px_80px_-40px_rgba(0,0,0,0.6)] w-[360px]"
                  >
                    <div className="flex items-center justify-center py-2">
                      <div className="h-1.5 w-16 rounded-full bg-muted/60" />
                    </div>
                    <FullWidgetPreview
                      widget={widget}
                      className="h-[min(900px,82vh)] w-full border-0 rounded-none shadow-none"
                      previewState="expanded"
                      theme={previewTheme}
                      previewScenario={previewScenario}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      <Toaster />
    </div>
  );
}
