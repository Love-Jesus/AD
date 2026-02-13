import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
import { Bot, Building2, Clock, Eye, EyeOff, Loader2, Save, ShieldAlert } from "lucide-react";
import { getCurrentUserId } from "@/services/permissions";
import { getCurrentUserTeam } from "@/services/teams";
import { isTeamAdmin } from "@/services/teamMembers";
import { getAIEntitlement } from "@/services/entitlements";
import {
  createAgent,
  ensureDefaultAgent,
  getAgentById,
  updateAgent
} from "@/services/agents";
import { AgentConfig, defaultAgentConfig } from "@/types/agent";

const DEFAULT_PRIVACY_NOTE = "We'll use this to follow up about your request.";

export default function AgentBuilderPage() {
  const navigate = useNavigate();
  const { agentId } = useParams();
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

        const admin = await isTeamAdmin(userId, team.id);
        setIsAdmin(admin);
        setTeamId(team.id);

        const { canUseAI, billingBlocked, hasPaidAIPlan } = getAIEntitlement(team);
        setBillingIssue(Boolean(hasPaidAIPlan && billingBlocked));
        setAiAccess(canUseAI);

        if (!admin && !agentId) {
          setError("Only workspace admins can create agents.");
          return;
        }

        if (!canUseAI) {
          setError("Start a trial or upgrade to Assist + Automate to unlock AI agents.");
          return;
        }

        if (agentId) {
          const existing = await getAgentById(agentId);
          if (!existing) {
            setError("Agent not found.");
            return;
          }
          setAgent(existing);
          setOriginalPrompt(existing.system_prompt_template || "");
          setOriginalVersion(existing.system_prompt_version ?? 0);
        } else {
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
        }
      } catch (err) {
        console.error("Failed to load agent:", err);
        setError("Failed to load agent configuration.");
      } finally {
        setLoading(false);
      }
    };

    bootstrap();
  }, [agentId]);

  const updateAgentState = (updater: (current: AgentConfig) => AgentConfig) => {
    setAgent((current) => (current ? updater(current) : current));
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

      const payload: AgentConfig = {
        ...agent,
        teamId,
        system_prompt_version: newVersion
      };

      if (payload.id) {
        await updateAgent(payload);
        setOriginalPrompt(payload.system_prompt_template || "");
        setOriginalVersion(newVersion);
      } else {
        const newId = await createAgent(payload);
        setAgent({ ...payload, id: newId });
        setOriginalPrompt(payload.system_prompt_template || "");
        setOriginalVersion(newVersion);
        navigate(`/create-agent/${newId}`, { replace: true });
      }
    } catch (err) {
      console.error("Failed to save agent:", err);
      setError("Failed to save agent configuration.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (!agent) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="text-center space-y-3">
          <p className="text-red-400">{error || "Agent not found."}</p>
          <Button variant="outline" onClick={() => navigate("/agents")}>Back to Agents</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-5xl mx-auto px-8 py-10 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold">{agent.name || "Agent configuration"}</h1>
            <p className="text-sm text-muted-foreground">
              Configure how this agent speaks, routes, and captures leads.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {agent.isDefault && <Badge variant="secondary">Default agent</Badge>}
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

        <Tabs defaultValue="basics">
          <TabsList className="grid w-full max-w-md grid-cols-2">
            <TabsTrigger value="basics">Basics</TabsTrigger>
            <TabsTrigger value="advanced">Advanced</TabsTrigger>
          </TabsList>

          <TabsContent value="basics" className="mt-6 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Bot className="h-5 w-5" />
                  Agent Identity
                </CardTitle>
                <CardDescription>Define the agent's name and personality.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="agent-label">Agent label</Label>
                    <Input
                      id="agent-label"
                      value={agent.name || ""}
                      onChange={(e) =>
                        updateAgentState((current) => ({ ...current, name: e.target.value }))
                      }
                      placeholder="Sales Agent"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="agent-name">AI name</Label>
                    <Input
                      id="agent-name"
                      value={agent.agent_name || ""}
                      onChange={(e) =>
                        updateAgentState((current) => ({ ...current, agent_name: e.target.value }))
                      }
                      placeholder="Ana"
                    />
                  </div>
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

            <Card>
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

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="h-5 w-5" />
                  Business Hours & Scheduling
                </CardTitle>
                <CardDescription>Configure when meetings can be booked.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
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
          </TabsContent>

          <TabsContent value="advanced" className="mt-6 space-y-6">
            {aiAccess && (
              <Card>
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
              <Card>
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
