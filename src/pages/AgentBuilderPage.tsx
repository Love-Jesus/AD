import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Bot, Building2, Clock, Eye, EyeOff, ImagePlus, Loader2, Save, ShieldAlert, Trash2 } from "lucide-react";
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
import { uploadFile } from "@/services/fileUpload";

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
  const [previewTemplate, setPreviewTemplate] = useState(false);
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
  const [avatarUploading, setAvatarUploading] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const renderedPrompt = useMemo(() => {
    if (!agent?.system_prompt_template) return "";
    return agent.system_prompt_template
      .replace(/\{\{agent_name\}\}/g, agent.agent_name || "[Agent Name]")
      .replace(/\{\{agent_personality\}\}/g, agent.agent_personality || "[Personality]")
      .replace(/\{\{company_name\}\}/g, agent.company_name || "[Company Name]")
      .replace(/\{\{company_description\}\}/g, agent.company_description || "[Description]")
      .replace(/\{\{business_hours_start\}\}/g, String(agent.business_hours_start ?? 9))
      .replace(/\{\{business_hours_end\}\}/g, String(agent.business_hours_end ?? 17))
      .replace(/\{\{booking_buffer_hours\}\}/g, String(agent.booking_buffer_hours ?? 24))
      .replace(/\{\{meeting_duration_minutes\}\}/g, String(agent.meeting_duration_minutes ?? 30));
  }, [agent]);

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
        ...normalizeAgentIdentity(agent),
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

  const handleAgentAvatarUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.currentTarget.value = "";
    if (!file || !teamId) return;

    if (!file.type.startsWith("image/")) {
      setError("Please upload a valid image file.");
      return;
    }

    setAvatarUploading(true);
    setError(null);
    try {
      const uploaded = await uploadFile(file, `agent-avatars/${teamId}`);
      updateAgentState((current) => ({
        ...current,
        avatarUrl: uploaded.url,
      }));
    } catch (uploadError) {
      console.error("Failed to upload agent avatar:", uploadError);
      setError("Could not upload logo. Try a smaller image.");
    } finally {
      setAvatarUploading(false);
    }
  };

  if (loading) {
    return (
      <div className={`flex items-center justify-center bg-background ${embedded ? "min-h-[320px]" : "h-screen"}`}>
        <Loader2 className="h-8 w-8 animate-spin" />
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

  const neutralCardClass = "border-border/60 bg-transparent shadow-none hover:translate-y-0 hover:shadow-none";

  return (
      <div className={`bg-background text-foreground ${embedded ? "" : "min-h-screen"}`}>
      <div className={`${embedded ? "max-w-none px-0 py-0" : "max-w-5xl mx-auto px-8 py-10"} ${embedded ? "space-y-5" : "space-y-8"}`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className={embedded ? "text-xl font-semibold" : "text-3xl font-bold"}>
              {agent.agent_name || agent.name || "Agent configuration"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {embedded
                ? "Configure identity, assignment, and behavior."
                : "Configure how this agent speaks, routes, and captures leads."}
            </p>
          </div>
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
            <Button onClick={handleSave} disabled={saving || avatarUploading || !isAdmin}>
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

        <Tabs defaultValue="basics">
          <TabsList className="h-auto w-fit gap-1 rounded-none border-b border-border/60 bg-transparent p-0">
            <TabsTrigger value="basics" className="rounded-none border-b-2 border-transparent px-3 py-2 text-sm data-[state=active]:border-foreground">
              Basics
            </TabsTrigger>
            <TabsTrigger value="advanced" className="rounded-none border-b-2 border-transparent px-3 py-2 text-sm data-[state=active]:border-foreground">
              Advanced
            </TabsTrigger>
          </TabsList>

          <TabsContent value="basics" className="mt-6">
            <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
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
                    <CardTitle className="flex items-center gap-2">
                      <Building2 className="h-5 w-5" />
                      Company Information
                    </CardTitle>
                    <CardDescription>Tell prospects about your company.</CardDescription>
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
                      <Label htmlFor="company-description">Company description</Label>
                      <Textarea
                        id="company-description"
                        value={agent.company_description || ""}
                        onChange={(e) =>
                          updateAgentState((current) => ({
                            ...current,
                            company_description: e.target.value
                          }))
                        }
                        rows={3}
                        placeholder="What does your company do?"
                      />
                    </div>
                  </CardContent>
                </Card>

                <Card className={neutralCardClass}>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Clock className="h-5 w-5" />
                      Business Hours & Scheduling
                    </CardTitle>
                    <CardDescription>Configure when meetings can be booked.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="agent-calendar-provider">Calendar provider</Label>
                      <Select
                        value={agent.calendar_provider || "workspace"}
                        onValueChange={(value) =>
                          updateAgentState((current) => ({
                            ...current,
                            calendar_provider: value as NonNullable<AgentConfig["calendar_provider"]>,
                          }))
                        }
                      >
                        <SelectTrigger id="agent-calendar-provider" className="w-[260px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="workspace">Workspace default</SelectItem>
                          <SelectItem value="google">Google Calendar</SelectItem>
                          <SelectItem value="microsoft">Outlook Calendar</SelectItem>
                          <SelectItem value="none">No calendar</SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        {workspaceCalendarConnectionId
                          ? `Workspace connection: ${workspaceCalendarProvider === "microsoft" ? "Outlook" : workspaceCalendarProvider === "google" ? "Google" : "None"}`
                          : "No workspace calendar connected yet. Connect Google or Outlook in Connected apps."}
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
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
                        <Label htmlFor="booking-buffer">Buffer hours</Label>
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
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="meeting-duration">Meeting duration</Label>
                      <Select
                        value={String(agent.meeting_duration_minutes ?? 30)}
                        onValueChange={(value) =>
                          updateAgentState((current) => ({
                            ...current,
                            meeting_duration_minutes: parseInt(value, 10)
                          }))
                        }
                      >
                        <SelectTrigger className="w-48">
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
                  </CardContent>
                </Card>
              </div>

              <div className="space-y-6 xl:sticky xl:top-20 xl:self-start">
                <Card className={neutralCardClass}>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Bot className="h-5 w-5" />
                      Branding
                    </CardTitle>
                    <CardDescription>Logo, naming, and tone used in agent-facing UI.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleAgentAvatarUpload}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-transparent p-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border border-border bg-card text-sm font-semibold text-foreground">
                          {agent.avatarUrl ? (
                            <img src={agent.avatarUrl} alt={`${agent.agent_name || agent.name || "Agent"} logo`} className="h-full w-full object-cover" />
                          ) : (
                            <span>{(agent.agent_name || agent.name || "A").trim().charAt(0).toUpperCase()}</span>
                          )}
                        </div>
                        <div>
                          <p className="text-sm font-medium text-foreground">Agent logo</p>
                          <p className="text-xs text-muted-foreground">Used in messenger and handoff cards.</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => avatarInputRef.current?.click()}
                          disabled={avatarUploading}
                        >
                          <ImagePlus className="mr-2 h-4 w-4" />
                          {avatarUploading ? "Uploading..." : "Upload"}
                        </Button>
                        {agent.avatarUrl && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              updateAgentState((current) => ({
                                ...current,
                                avatarUrl: "",
                              }))
                            }
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Remove
                          </Button>
                        )}
                      </div>
                    </div>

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
                      <Label htmlFor="agent-personality">Personality</Label>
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
                  </CardContent>
                </Card>

                <Card className={neutralCardClass}>
                  <CardHeader>
                    <CardTitle className="text-base">Preview</CardTitle>
                    <CardDescription>How this agent appears in workspace UI.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="rounded-xl border border-border/60 bg-muted/10 p-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border border-border bg-card text-xs font-semibold text-foreground">
                          {agent.avatarUrl ? (
                            <img src={agent.avatarUrl} alt={`${agent.agent_name || agent.name || "Agent"} preview`} className="h-full w-full object-cover" />
                          ) : (
                            <span>{(agent.agent_name || agent.name || "A").trim().charAt(0).toUpperCase()}</span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">{agent.agent_name || agent.name || "Assistant"}</p>
                          <p className="truncate text-xs text-muted-foreground">{agent.agent_personality || "No personality set yet"}</p>
                        </div>
                      </div>
                      <p className="mt-3 text-xs text-muted-foreground">
                        {agent.company_description || "Company description will appear in lead-capture and assistant context."}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="advanced" className="mt-6 space-y-6">
            {aiAccess && (
              <Card className={neutralCardClass}>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Bot className="h-5 w-5" />
                    AI System Prompt
                  </CardTitle>
                  <CardDescription>Customize how your AI agent behaves.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="space-y-1">
                      <Label>Custom system prompt</Label>
                      <p className="text-sm text-muted-foreground">
                        Enable custom prompts to override default AI behavior.
                      </p>
                    </div>
                    <Switch
                      checked={agent.system_prompt_enabled !== false}
                      onCheckedChange={(checked) =>
                        updateAgentState((current) => ({
                          ...current,
                          system_prompt_enabled: checked
                        }))
                      }
                    />
                  </div>

                  {agent.system_prompt_enabled !== false && (
                    <>
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="system-prompt">Prompt template</Label>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setPreviewTemplate((prev) => !prev)}
                          >
                            {previewTemplate ? (
                              <>
                                <EyeOff className="h-4 w-4 mr-2" />
                                Hide Preview
                              </>
                            ) : (
                              <>
                                <Eye className="h-4 w-4 mr-2" />
                                Show Preview
                              </>
                            )}
                          </Button>
                        </div>
                        <Textarea
                          id="system-prompt"
                          value={agent.system_prompt_template || ""}
                          onChange={(e) =>
                            updateAgentState((current) => ({
                              ...current,
                              system_prompt_template: e.target.value
                            }))
                          }
                          rows={8}
                          className="font-mono text-sm"
                          placeholder="Enter your custom system prompt. Use {{variable}} for dynamic content..."
                        />
                        <p className="text-xs text-muted-foreground">
                          Available variables: {"{{agent_name}}"}, {"{{agent_personality}}"}, {"{{company_name}}"}, {"{{company_description}}"}, {"{{business_hours_start}}"}, {"{{business_hours_end}}"}, {"{{booking_buffer_hours}}"}, {"{{meeting_duration_minutes}}"}
                        </p>
                      </div>

                      {previewTemplate && agent.system_prompt_template && (
                        <div className="space-y-2">
                          <Label>Rendered preview</Label>
                          <div className="p-3 bg-muted rounded-md">
                            <pre className="text-sm whitespace-pre-wrap">{renderedPrompt}</pre>
                          </div>
                        </div>
                      )}

                      <div className="flex items-center gap-2">
                        <Badge variant="outline">Version: {agent.system_prompt_version || 0}</Badge>
                        <p className="text-xs text-muted-foreground">
                          Version auto-increments when the prompt changes.
                        </p>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            )}

            {aiAccess && (
              <Card className={neutralCardClass}>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Bot className="h-5 w-5" />
                    Handoff & Lead Capture
                  </CardTitle>
                  <CardDescription>Control when to offer a human handoff.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="handoff-button-delay">Show \"Talk to human\" after</Label>
                      <Input
                        id="handoff-button-delay"
                        type="number"
                        min={1}
                        max={6}
                        value={agent.handoff_settings?.buttonDelay ?? 2}
                        onChange={(e) =>
                          updateAgentState((current) => ({
                            ...current,
                            handoff_settings: {
                              ...(current.handoff_settings || defaultAgentConfig.handoff_settings!),
                              buttonDelay: Math.max(1, parseInt(e.target.value || "2", 10))
                            }
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Offer handoff after low rating</Label>
                      <div className="flex items-center justify-between rounded-md border p-3">
                        <span className="text-sm text-muted-foreground">Trigger on rating ≤ threshold</span>
                        <Switch
                          checked={agent.handoff_settings?.ratingTriggerEnabled ?? true}
                          onCheckedChange={(checked) =>
                            updateAgentState((current) => ({
                              ...current,
                              handoff_settings: {
                                ...(current.handoff_settings || defaultAgentConfig.handoff_settings!),
                                ratingTriggerEnabled: checked
                              }
                            }))
                          }
                        />
                      </div>
                      <Select
                        value={String(agent.handoff_settings?.ratingThreshold ?? 3)}
                        onValueChange={(value) =>
                          updateAgentState((current) => ({
                            ...current,
                            handoff_settings: {
                              ...(current.handoff_settings || defaultAgentConfig.handoff_settings!),
                              ratingThreshold: parseInt(value, 10)
                            }
                          }))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {[1, 2, 3, 4, 5].map((score) => (
                            <SelectItem key={score} value={String(score)}>
                              {score} stars or less
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="flex items-center justify-between rounded-md border p-3">
                      <div>
                        <Label>Require email</Label>
                        <p className="text-xs text-muted-foreground">
                          GDPR‑friendly, minimum data collection
                        </p>
                      </div>
                      <Switch
                        checked={agent.handoff_settings?.capture?.emailRequired ?? true}
                        onCheckedChange={(checked) =>
                          updateAgentState((current) => ({
                            ...current,
                            handoff_settings: {
                              ...(current.handoff_settings || defaultAgentConfig.handoff_settings!),
                              capture: {
                                ...(current.handoff_settings?.capture ||
                                  defaultAgentConfig.handoff_settings!.capture),
                                emailRequired: checked
                              }
                            }
                          }))
                        }
                      />
                    </div>
                    <div className="flex items-center justify-between rounded-md border p-3">
                      <div>
                        <Label>Collect phone (optional)</Label>
                        <p className="text-xs text-muted-foreground">Optional field for faster follow‑up</p>
                      </div>
                      <Switch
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
                                  phone: checked
                                },
                                phoneRequired: checked
                                  ? current.handoff_settings?.capture?.phoneRequired ?? false
                                  : false
                              }
                            }
                          }))
                        }
                      />
                    </div>
                    <div className="flex items-center justify-between rounded-md border p-3">
                      <div>
                        <Label>Collect reason</Label>
                        <p className="text-xs text-muted-foreground">Sales / Support / Billing / Other</p>
                      </div>
                      <Switch
                        checked={agent.handoff_settings?.capture?.fields?.reason ?? true}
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
                                  reason: checked
                                }
                              }
                            }
                          }))
                        }
                      />
                    </div>
                    <div className="flex items-center justify-between rounded-md border p-3">
                      <div>
                        <Label>Collect description</Label>
                        <p className="text-xs text-muted-foreground">Short context for agents</p>
                      </div>
                      <Switch
                        checked={agent.handoff_settings?.capture?.fields?.description ?? true}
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
                                  description: checked
                                }
                              }
                            }
                          }))
                        }
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="handoff-privacy-note">Privacy note</Label>
                    <Textarea
                      id="handoff-privacy-note"
                      value={agent.handoff_settings?.capture?.privacyNote || DEFAULT_PRIVACY_NOTE}
                      onChange={(e) =>
                        updateAgentState((current) => ({
                          ...current,
                          handoff_settings: {
                            ...(current.handoff_settings || defaultAgentConfig.handoff_settings!),
                            capture: {
                              ...(current.handoff_settings?.capture ||
                                defaultAgentConfig.handoff_settings!.capture),
                              privacyNote: e.target.value
                            }
                          }
                        }))
                      }
                      rows={2}
                      placeholder={DEFAULT_PRIVACY_NOTE}
                    />
                  </div>
                </CardContent>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

export default function AgentBuilderPageRoute() {
  return <AgentBuilderPage />;
}
