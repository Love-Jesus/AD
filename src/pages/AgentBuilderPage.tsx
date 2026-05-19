import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Bot, Loader2, Save, ShieldAlert } from "lucide-react";
import { getCurrentUserId } from "@/services/permissions";
import { getCurrentUserTeam, type Team } from "@/services/teams";
import { isTeamAdmin } from "@/services/teamMembers";
import { getAIEntitlement } from "@/services/entitlements";
import {
  createAgent,
  ensureDefaultAgent,
  getAgentById,
  updateAgent
} from "@/services/agents";
import { AgentConfig, defaultAgentConfig } from "@/types/agent";
import { getWidgets, updateWidgetRouting, type Widget } from "@/services/widgets";
import { defaultWidget, type WidgetRoutingConfig } from "@/components/widget-editor/widget-types";

const DEFAULT_PRIVACY_NOTE = "We'll use this to follow up about your request.";

type AgentBuilderPageProps = {
  embedded?: boolean;
  agentIdOverride?: string | null;
  onSaved?: (agentId: string) => void;
  onCancel?: () => void;
};

export function AgentBuilderPage({
  embedded = false,
  agentIdOverride = null,
  onSaved,
  onCancel
}: AgentBuilderPageProps = {}) {
  const navigate = useNavigate();
  const { agentId: routeAgentId } = useParams();
  const agentId = agentIdOverride ?? routeAgentId;
  const [agent, setAgent] = useState<AgentConfig | null>(null);
  const [teamId, setTeamId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [originalPrompt, setOriginalPrompt] = useState("");
  const [originalVersion, setOriginalVersion] = useState(0);
  const [isAdmin, setIsAdmin] = useState(false);
  const [aiAccess, setAiAccess] = useState(false);
  const [billingIssue, setBillingIssue] = useState(false);
  const [isAgencyPlan, setIsAgencyPlan] = useState(false);
  const [workspaceCalendarProvider, setWorkspaceCalendarProvider] = useState<Team["calendarProvider"] | "none">("none");
  const [workspaceCalendarConnectionId, setWorkspaceCalendarConnectionId] = useState<string | null>(null);
  const [availableMessengers, setAvailableMessengers] = useState<Widget[]>([]);
  const [assignedMessengerIds, setAssignedMessengerIds] = useState<string[]>([]);
  const [assignmentsLoading, setAssignmentsLoading] = useState(false);

  const loadMessengerAssignments = async (selectedAgentId?: string | null) => {
    try {
      setAssignmentsLoading(true);
      const widgets = await getWidgets();
      setAvailableMessengers(widgets);
      if (selectedAgentId) {
        const assigned = widgets
          .filter((widget) => widget.id && widget.routing?.agentId === selectedAgentId)
          .map((widget) => widget.id as string);
        setAssignedMessengerIds(assigned);
      } else {
        setAssignedMessengerIds([]);
      }
    } catch (assignmentError) {
      console.error("Failed to load messenger assignments:", assignmentError);
    } finally {
      setAssignmentsLoading(false);
    }
  };

  const syncMessengerAssignments = async (savedAgentId: string) => {
    const desiredAssignments = new Set(assignedMessengerIds);

    // Autonomous defaults to one agent + one messenger.
    // Keep it zero-config by auto-assigning the primary messenger.
    if (!isAgencyPlan) {
      const primaryMessenger = availableMessengers.find((widget) => Boolean(widget.id));
      desiredAssignments.clear();
      if (primaryMessenger?.id) {
        desiredAssignments.add(primaryMessenger.id);
      }
    }

    await Promise.all(
      availableMessengers
        .filter((widget) => Boolean(widget.id))
        .map(async (widget) => {
          const widgetKey = widget.id as string;
          const shouldAssign = desiredAssignments.has(widgetKey);
          const currentRouting = (widget.routing || defaultWidget.routing) as WidgetRoutingConfig;
          const isCurrentlyAssigned = currentRouting.agentId === savedAgentId;
          if (shouldAssign === isCurrentlyAssigned) return;

          if (shouldAssign) {
            await updateWidgetRouting(widgetKey, {
              ...currentRouting,
              agentId: savedAgentId
            });
            return;
          }

          const assignedAgentIsDrivingAI =
            currentRouting.agentId === savedAgentId &&
            String(currentRouting.firstResponder) === "ai_first";

          await updateWidgetRouting(widgetKey, {
            ...currentRouting,
            agentId: null,
            ...(assignedAgentIsDrivingAI
              ? {
                  firstResponder: "human",
                  aiState: "off"
                }
              : {})
          });
        })
    );
  };

  useEffect(() => {
    const bootstrap = async () => {
      try {
        setLoading(true);
        const userId = getCurrentUserId();
        if (!userId) {
          setError("You must be logged in to configure agents.");
          return;
        }

        const team = await getCurrentUserTeam(userId);
        if (!team) {
          setError("No team found for this account.");
          return;
        }

        const isAgencyWorkspace = team.planType === "agency" || team.subscriptionTier === "enterprise";
        const admin = await isTeamAdmin(userId, team.id);
        setIsAdmin(admin);
        setTeamId(team.id);
        setIsAgencyPlan(isAgencyWorkspace);
        setWorkspaceCalendarProvider((team.calendarProvider || "none") as Team["calendarProvider"] | "none");
        setWorkspaceCalendarConnectionId(team.calendarConnectionId || null);

        const { canUseAI, billingBlocked, hasPaidAIPlan } = getAIEntitlement(team);
        setBillingIssue(Boolean(hasPaidAIPlan && billingBlocked));
        setAiAccess(canUseAI);

        if (!admin && !agentId) {
          setError("Only workspace admins can create agents.");
          return;
        }

        if (!canUseAI) {
          setError("Start a trial or upgrade to Autonomous to unlock AI agents.");
          return;
        }

        if (agentId) {
          const existing = await getAgentById(agentId);
          if (!existing) {
            if (!isAgencyWorkspace) {
              const defaults = await ensureDefaultAgent(team.id);
              const defaultAgentId = defaults.defaultAgentId || defaults.agents[0]?.id || null;
              const defaultAgent =
                (defaultAgentId ? await getAgentById(defaultAgentId) : null) ||
                defaults.agents.find((entry) => entry.id === defaultAgentId) ||
                defaults.agents[0];
              if (defaultAgent?.id) {
                setAgent(defaultAgent);
                setOriginalPrompt(defaultAgent.system_prompt_template || "");
                setOriginalVersion(defaultAgent.system_prompt_version ?? 0);
                await loadMessengerAssignments(defaultAgent.id);
                if (!embedded) {
                  navigate(`/create-agent/${defaultAgent.id}`, { replace: true });
                }
                return;
              }
            }
            setError("Agent not found.");
            return;
          }

          if (!isAgencyWorkspace) {
            const defaults = await ensureDefaultAgent(team.id);
            const enforcedAgentId = defaults.defaultAgentId || defaults.agents[0]?.id || null;
            if (enforcedAgentId && existing.id !== enforcedAgentId) {
              const enforcedAgent =
                (await getAgentById(enforcedAgentId)) ||
                defaults.agents.find((entry) => entry.id === enforcedAgentId) ||
                defaults.agents[0];
              if (enforcedAgent) {
                setAgent(enforcedAgent);
                setOriginalPrompt(enforcedAgent.system_prompt_template || "");
                setOriginalVersion(enforcedAgent.system_prompt_version ?? 0);
                await loadMessengerAssignments(enforcedAgent.id);
                if (!embedded) {
                  navigate(`/create-agent/${enforcedAgentId}`, { replace: true });
                }
                return;
              }
            }
          }

          setAgent(existing);
          setOriginalPrompt(existing.system_prompt_template || "");
          setOriginalVersion(existing.system_prompt_version ?? 0);
          await loadMessengerAssignments(existing.id);
        } else {
          if (!isAgencyWorkspace) {
            const defaults = await ensureDefaultAgent(team.id);
            const defaultAgentId = defaults.defaultAgentId || defaults.agents[0]?.id || null;
            const defaultAgent =
              (defaultAgentId ? await getAgentById(defaultAgentId) : null) ||
              defaults.agents.find((entry) => entry.id === defaultAgentId) ||
              defaults.agents[0];

            if (!defaultAgent?.id) {
              setError("Unable to initialize the default agent.");
              return;
            }

            setAgent(defaultAgent);
            setOriginalPrompt(defaultAgent.system_prompt_template || "");
            setOriginalVersion(defaultAgent.system_prompt_version ?? 0);
            await loadMessengerAssignments(defaultAgent.id);
            if (!embedded) {
              navigate(`/create-agent/${defaultAgent.id}`, { replace: true });
            }
            return;
          }

          const defaults = admin
            ? await ensureDefaultAgent(team.id)
            : { agents: [], defaultAgentId: null };
          const baseAgent = defaults.agents.find((entry) => entry.isDefault) || defaults.agents[0];
          const seedAgent: AgentConfig = {
            ...defaultAgentConfig,
            ...baseAgent,
            id: undefined,
            teamId: team.id,
            name: baseAgent?.name ? `${baseAgent.name} copy` : "New Agent",
            isDefault: false
          };
          setAgent(seedAgent);
          setOriginalPrompt(seedAgent.system_prompt_template || "");
          setOriginalVersion(seedAgent.system_prompt_version ?? 0);
          await loadMessengerAssignments(null);
        }
      } catch (err) {
        console.error("Failed to load agent:", err);
        setError("Failed to load agent configuration.");
      } finally {
        setLoading(false);
      }
    };

    bootstrap();
  }, [agentId, embedded, navigate]);

  const updateAgentState = (updater: (current: AgentConfig) => AgentConfig) => {
    setAgent((current) => (current ? updater(current) : current));
  };

  const normalizeAgentIdentity = (value: AgentConfig): AgentConfig => {
    const canonicalName = (value.agent_name || value.name || "Assistant").trim() || "Assistant";
    return {
      ...value,
      name: canonicalName,
      agent_name: canonicalName
    };
  };

  const normalizeMvpAgentDefaults = (value: AgentConfig): AgentConfig => {
    const defaultHandoff = defaultAgentConfig.handoff_settings!;
    const currentHandoff = value.handoff_settings || defaultHandoff;
    const currentCapture = currentHandoff.capture || defaultHandoff.capture;
    const currentFields = currentCapture.fields || defaultHandoff.capture.fields;

    return {
      ...value,
      agent_personality:
        (value.agent_personality || "").trim() || defaultAgentConfig.agent_personality,
      company_name:
        (value.company_name || "").trim() || defaultAgentConfig.company_name,
      system_prompt_enabled: value.system_prompt_enabled !== false,
      system_prompt_template:
        value.system_prompt_template || defaultAgentConfig.system_prompt_template,
      handoff_settings: {
        ...defaultHandoff,
        ...currentHandoff,
        buttonDelay: 2,
        ratingTriggerEnabled: true,
        ratingThreshold: 3,
        capture: {
          ...defaultHandoff.capture,
          ...currentCapture,
          enabled: true,
          emailRequired: currentCapture.emailRequired !== false,
          reasonRequired: false,
          phoneRequired: false,
          privacyNote: currentCapture.privacyNote || DEFAULT_PRIVACY_NOTE,
          fields: {
            ...defaultHandoff.capture.fields,
            ...currentFields,
            email: currentFields.email !== false,
            reason: false,
            description: true
          }
        }
      }
    };
  };

  const handleSave = async () => {
    if (!agent || !teamId) return;
    if (!isAdmin) {
      setError("Only admins can save agent changes.");
      return;
    }
    if (!aiAccess) {
      setError("Start a trial to save AI agent changes.");
      return;
    }

    setSaving(true);
    try {
      const promptChanged = (agent.system_prompt_template || "") !== originalPrompt;
      const currentVersion = originalVersion ?? 0;
      const newVersion = promptChanged ? currentVersion + 1 : currentVersion;

      let payload: AgentConfig = {
        ...normalizeMvpAgentDefaults(normalizeAgentIdentity(agent)),
        teamId,
        system_prompt_version: newVersion
      };

      if (!isAgencyPlan && !payload.id) {
        const defaults = await ensureDefaultAgent(teamId);
        const enforcedAgentId = defaults.defaultAgentId || defaults.agents[0]?.id || null;
        if (!enforcedAgentId) {
          throw new Error("Unable to find a default agent for this workspace.");
        }
        payload = {
          ...payload,
          id: enforcedAgentId,
          isDefault: true
        };
      }

      let savedAgentId = payload.id || "";

      if (payload.id) {
        await updateAgent(payload);
        setOriginalPrompt(payload.system_prompt_template || "");
        setOriginalVersion(newVersion);
        savedAgentId = payload.id;
      } else {
        const newId = await createAgent(payload);
        setAgent({ ...payload, id: newId });
        setOriginalPrompt(payload.system_prompt_template || "");
        setOriginalVersion(newVersion);
        savedAgentId = newId;
        if (!embedded) {
          navigate(`/create-agent/${newId}`, { replace: true });
        }
      }

      await syncMessengerAssignments(savedAgentId);
      await loadMessengerAssignments(savedAgentId);
      onSaved?.(savedAgentId);
    } catch (err) {
      console.error("Failed to save agent:", err);
      setError("Failed to save agent configuration.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className={`flex items-center justify-center ${embedded ? "min-h-[180px] bg-transparent" : "h-screen bg-background"}`}>
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!agent) {
    return (
      <div className={`flex items-center justify-center bg-background ${embedded ? "min-h-[320px]" : "h-screen"}`}>
        <div className="text-center space-y-3">
          <p className="text-red-400">{error || "Agent not found."}</p>
          <Button
            variant="outline"
            onClick={() => {
              if (embedded) {
                onCancel?.();
                return;
              }
              navigate("/settings?section=channels-agents");
            }}
          >
            Back to Agents
          </Button>
        </div>
      </div>
    );
  }

  const neutralCardClass = "border-border/60 bg-card shadow-none hover:translate-y-0 hover:shadow-none";

  return (
    <div className={`${embedded ? "bg-transparent" : "bg-background"} text-foreground ${embedded ? "" : "min-h-screen"}`}>
      <div className={`${embedded ? "max-w-none px-0 py-0" : "mx-auto max-w-5xl px-8 py-10"} ${embedded ? "space-y-6" : "space-y-8"}`}>
        <div className={`flex flex-wrap items-center gap-4 ${embedded ? "justify-end" : "justify-between"}`}>
          {!embedded && (
            <div>
              <h1 className="text-3xl font-bold">
                {agent.agent_name || agent.name || "Agent configuration"}
              </h1>
              <p className="text-sm text-muted-foreground">
                Configure how this agent speaks, routes, and captures leads.
              </p>
            </div>
          )}
          <div className="flex items-center gap-2">
            {agent.isDefault && (
              <Badge variant="outline" className="border-border bg-muted/25 text-muted-foreground">
                Default agent
              </Badge>
            )}
            {isAgencyPlan && !assignmentsLoading && availableMessengers.length > 0 && assignedMessengerIds.length === 0 && (
              <Badge variant="outline" className="border-amber-500/40 text-amber-700 dark:text-amber-300">
                Unassigned
              </Badge>
            )}
            <Button onClick={handleSave} disabled={saving || !isAdmin}>
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Saving
                </>
              ) : (
                <>
                  <Save className="h-4 w-4 mr-2" />
                  Save
                </>
              )}
            </Button>
          </div>
        </div>

        {error && (
          <Card className="border-red-500/40 bg-red-500/10">
            <CardContent className="p-4 text-red-200">{error}</CardContent>
          </Card>
        )}

        {!aiAccess && (
          <Card className="border-amber-500/40 bg-amber-500/10">
            <CardHeader className="flex flex-row items-center gap-3">
              <ShieldAlert className="h-5 w-5 text-amber-400" />
              <div>
                <CardTitle className="text-base text-amber-100">AI features locked</CardTitle>
                <CardDescription className="text-amber-200/80">
                  Start your trial to unlock AI prompts and handoff controls.
                </CardDescription>
              </div>
            </CardHeader>
          </Card>
        )}

        {billingIssue && (
          <Card className="border-red-500/40 bg-red-500/10">
            <CardHeader className="flex flex-row items-center gap-3">
              <Bot className="h-5 w-5 text-red-400" />
              <div>
                <CardTitle className="text-base text-red-100">AI features disabled</CardTitle>
                <CardDescription className="text-red-200/80">
                  Payment failed. Update billing to re-enable AI tools.
                </CardDescription>
              </div>
            </CardHeader>
          </Card>
        )}

        <div className="grid gap-6">
          <div className="space-y-6">
            {isAgencyPlan && (
              <Card className={neutralCardClass}>
                <CardHeader>
                  <CardTitle>Assignment</CardTitle>
                  <CardDescription>
                    Choose which messengers this agent is responsible for.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {assignmentsLoading ? (
                    <div className="text-sm text-muted-foreground">Loading messengers...</div>
                  ) : availableMessengers.length === 0 ? (
                    <div className="text-sm text-muted-foreground">
                      No messengers found yet. Set up messenger first in Settings.
                    </div>
                  ) : (
                    availableMessengers.map((messenger) => {
                      if (!messenger.id) return null;
                      const checked = assignedMessengerIds.includes(messenger.id);
                      return (
                        <div
                          key={messenger.id}
                          className="flex items-center justify-between rounded-md border border-border p-3"
                        >
                          <div>
                            <p className="text-sm font-medium text-foreground">
                              {messenger.name || "Untitled messenger"}
                            </p>
                            <p className="text-xs text-muted-foreground">Status: {messenger.status}</p>
                          </div>
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(nextChecked) =>
                              setAssignedMessengerIds((current) =>
                                nextChecked
                                  ? Array.from(new Set([...current, messenger.id as string]))
                                  : current.filter((id) => id !== messenger.id)
                              )
                            }
                          />
                        </div>
                      );
                    })
                  )}
                  {!assignmentsLoading && availableMessengers.length > 0 && assignedMessengerIds.length === 0 && (
                    <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                      This agent is currently unassigned.
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            <Card className={neutralCardClass}>
              <CardHeader>
                <CardTitle>Agent profile</CardTitle>
                <CardDescription>Name, avatar, and tone shown in the messenger.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 md:grid-cols-[96px_minmax(0,1fr)]">
                  <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl border border-border bg-muted/30 text-xl font-semibold text-foreground">
                    {agent.avatarUrl ? (
                      <img src={agent.avatarUrl} alt={agent.agent_name || "Agent"} className="h-full w-full object-cover" />
                    ) : (
                      <span>{(agent.agent_name || agent.name || "A").trim().charAt(0).toUpperCase()}</span>
                    )}
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="agent-name">Agent name</Label>
                      <Input
                        id="agent-name"
                        value={agent.agent_name || ""}
                        onChange={(e) =>
                          updateAgentState((current) => {
                            const nextName = e.target.value;
                            return { ...current, name: nextName, agent_name: nextName };
                          })
                        }
                        placeholder="Assistant"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="agent-avatar-url">Avatar URL</Label>
                      <Input
                        id="agent-avatar-url"
                        value={agent.avatarUrl || ""}
                        onChange={(e) =>
                          updateAgentState((current) => ({
                            ...current,
                            avatarUrl: e.target.value
                          }))
                        }
                        placeholder="https://..."
                      />
                    </div>
                    <div className="space-y-2 md:col-span-2">
                      <Label htmlFor="agent-personality">Response style</Label>
                      <Input
                        id="agent-personality"
                        value={agent.agent_personality || ""}
                        onChange={(e) =>
                          updateAgentState((current) => ({
                            ...current,
                            agent_personality: e.target.value
                          }))
                        }
                        placeholder="Friendly, direct, concise"
                      />
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className={neutralCardClass}>
              <CardHeader>
                <CardTitle>Company context</CardTitle>
                <CardDescription>Short guidance the agent should always keep in mind.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="company-name">Company name</Label>
                  <Input
                    id="company-name"
                    value={agent.company_name || ""}
                    onChange={(e) =>
                      updateAgentState((current) => ({
                        ...current,
                        company_name: e.target.value
                      }))
                    }
                    placeholder="Adealo"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="company-description">What should the agent know?</Label>
                  <Textarea
                    id="company-description"
                    value={agent.company_description || ""}
                    onChange={(e) =>
                      updateAgentState((current) => ({
                        ...current,
                        company_description: e.target.value
                      }))
                    }
                    rows={7}
                    className="min-h-[180px]"
                    placeholder="Who you help, what you sell, common use cases, pricing notes, and anything the agent should not promise."
                  />
                </div>
              </CardContent>
            </Card>

            <Card className={neutralCardClass}>
              <CardHeader>
                <CardTitle>Knowledge source</CardTitle>
                <CardDescription>Control what the agent can use when answering visitors.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-lg border border-border/70 bg-muted/20 p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-sm font-medium text-foreground">Help Center and uploaded sources</p>
                      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                        Published articles and connected files are treated as the agent's source of truth.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="outline" className="rounded-full border-border bg-background px-2.5 py-1 text-xs font-medium">
                        {agent.knowledgeStatus === "ready"
                          ? "Ready"
                          : agent.knowledgeStatus === "indexing"
                            ? "Indexing"
                            : agent.knowledgeStatus === "error"
                              ? "Needs attention"
                              : "Add sources"}
                      </Badge>
                      <Badge variant="outline" className="rounded-full border-border bg-background px-2.5 py-1 text-xs font-medium">
                        {agent.knowledgeSources?.length || 0} source{(agent.knowledgeSources?.length || 0) === 1 ? "" : "s"}
                      </Badge>
                    </div>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigate("/settings?section=ai-knowledge")}
                >
                  Manage knowledge
                </Button>
              </CardContent>
            </Card>

            <Card className={neutralCardClass}>
              <CardHeader>
                <CardTitle>Demo booking</CardTitle>
                <CardDescription>Choose whether the agent collects requests or offers live calendar times.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-lg border border-border/70 bg-muted/20 p-4">
                  <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_260px] md:items-start">
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        {workspaceCalendarConnectionId ? "Calendar booking is available" : "Collect demo requests"}
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {workspaceCalendarConnectionId ? (
                          `Connected to ${workspaceCalendarProvider === "microsoft" ? "Outlook Calendar" : workspaceCalendarProvider === "google" ? "Google Calendar" : "your workspace calendar"}.`
                        ) : (
                          <>
                            No workspace calendar is connected. Demo requests will be captured for follow-up.{" "}
                            <button
                              type="button"
                              className="font-medium text-foreground underline underline-offset-4"
                              onClick={() => navigate("/settings?section=integrations")}
                            >
                              Connect a calendar
                            </button>
                          </>
                        )}
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="agent-calendar-provider">Booking mode</Label>
                      <Select
                        value={workspaceCalendarConnectionId ? (agent.calendar_provider || "workspace") : "none"}
                        onValueChange={(value) =>
                          updateAgentState((current) => ({
                            ...current,
                            calendar_provider: value as NonNullable<AgentConfig["calendar_provider"]>,
                          }))
                        }
                      >
                        <SelectTrigger id="agent-calendar-provider" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {workspaceCalendarConnectionId && (
                            <SelectItem value="workspace">Workspace calendar</SelectItem>
                          )}
                          {workspaceCalendarProvider === "google" && workspaceCalendarConnectionId && (
                            <SelectItem value="google">Google Calendar</SelectItem>
                          )}
                          {workspaceCalendarProvider === "microsoft" && workspaceCalendarConnectionId && (
                            <SelectItem value="microsoft">Outlook Calendar</SelectItem>
                          )}
                          <SelectItem value="none">Collect requests only</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                  <div className="space-y-2">
                    <Label htmlFor="business-hours-start">Start hour</Label>
                    <Select
                      value={String(agent.business_hours_start ?? 9)}
                      onValueChange={(value) =>
                        updateAgentState((current) => ({
                          ...current,
                          business_hours_start: parseInt(value, 10)
                        }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Array.from({ length: 12 }, (_, i) => i + 6).map((hour) => (
                          <SelectItem key={hour} value={String(hour)}>
                            {hour}:00
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="business-hours-end">End hour</Label>
                    <Select
                      value={String(agent.business_hours_end ?? 17)}
                      onValueChange={(value) =>
                        updateAgentState((current) => ({
                          ...current,
                          business_hours_end: parseInt(value, 10)
                        }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Array.from({ length: 12 }, (_, i) => i + 12).map((hour) => (
                          <SelectItem key={hour} value={String(hour)}>
                            {hour}:00
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="booking-buffer">Notice</Label>
                    <Select
                      value={String(agent.booking_buffer_hours ?? 24)}
                      onValueChange={(value) =>
                        updateAgentState((current) => ({
                          ...current,
                          booking_buffer_hours: parseInt(value, 10)
                        }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[1, 2, 4, 6, 12, 24, 48].map((hours) => (
                          <SelectItem key={hours} value={String(hours)}>
                            {hours} hour{hours !== 1 ? "s" : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="meeting-duration">Duration</Label>
                    <Select
                      value={String(agent.meeting_duration_minutes ?? 30)}
                      onValueChange={(value) =>
                        updateAgentState((current) => ({
                          ...current,
                          meeting_duration_minutes: parseInt(value, 10)
                        }))
                      }
                    >
                      <SelectTrigger id="meeting-duration">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[15, 30, 45, 60, 90, 120].map((minutes) => (
                          <SelectItem key={minutes} value={String(minutes)}>
                            {minutes} minutes
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </CardContent>
            </Card>

            {aiAccess && (
              <Card className={neutralCardClass}>
                <CardHeader>
                  <CardTitle>Human handoff</CardTitle>
                  <CardDescription>Choose the contact fields required before a teammate follows up.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="rounded-lg border border-border/70 bg-muted/20 p-4">
                    <p className="text-sm font-medium text-foreground">Handoff requests stay lightweight</p>
                    <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                      Visitors can ask for a person at any time. The agent only asks for the fields selected below.
                    </p>
                  </div>

                  <div className="flex items-start justify-between gap-4 rounded-lg border border-border/70 p-4">
                    <div>
                      <Label className="text-sm font-medium">Email</Label>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Recommended when your team follows up after the visitor leaves.
                      </p>
                    </div>
                    <Checkbox
                      checked={agent.handoff_settings?.capture?.fields?.email !== false}
                      onCheckedChange={(checked) =>
                        updateAgentState((current) => ({
                          ...current,
                          handoff_settings: {
                            ...(current.handoff_settings || defaultAgentConfig.handoff_settings!),
                            capture: {
                              ...(current.handoff_settings?.capture ||
                                defaultAgentConfig.handoff_settings!.capture),
                              emailRequired: Boolean(checked),
                              fields: {
                                ...(current.handoff_settings?.capture?.fields ||
                                  defaultAgentConfig.handoff_settings!.capture.fields),
                                email: Boolean(checked)
                              }
                            }
                          }
                        }))
                      }
                      aria-label="Collect email before handoff"
                    />
                  </div>

                  <div className="flex items-start justify-between gap-4 rounded-lg border border-border/70 p-4">
                    <div>
                      <Label className="text-sm font-medium">Phone number</Label>
                      <p className="mt-1 text-sm text-muted-foreground">Optional field for sales or callback workflows.</p>
                    </div>
                    <Checkbox
                      checked={agent.handoff_settings?.capture?.fields?.phone ?? false}
                      onCheckedChange={(checked) =>
                        updateAgentState((current) => ({
                          ...current,
                          handoff_settings: {
                            ...(current.handoff_settings || defaultAgentConfig.handoff_settings!),
                            capture: {
                              ...(current.handoff_settings?.capture ||
                                defaultAgentConfig.handoff_settings!.capture),
                              fields: {
                                ...(current.handoff_settings?.capture?.fields ||
                                  defaultAgentConfig.handoff_settings!.capture.fields),
                                phone: Boolean(checked)
                              },
                              phoneRequired: false
                            }
                          }
                        }))
                      }
                      aria-label="Collect phone number before handoff"
                    />
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

        </div>
      </div>
    </div>
  );
}

export default function AgentBuilderPageRoute() {
  return <AgentBuilderPage />;
}
