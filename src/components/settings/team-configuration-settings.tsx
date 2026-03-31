import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, Bot, Building2, Clock, Save, Eye, EyeOff } from "lucide-react";
import { doc, setDoc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/useAuth";
import { getPrimaryTeamId } from "@/services/getUserTeams";
import { getAIEntitlement } from "@/services/entitlements";
import { DEFAULT_SYSTEM_PROMPT_TEMPLATE } from "@/types/agent";

interface TeamConfig {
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
  handoff_settings?: {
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
  };
}

export function TeamConfigurationSettings() {
  const { user } = useAuth();
  const [teamId, setTeamId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [aiAccess, setAiAccess] = useState(false);
  const [billingIssue, setBillingIssue] = useState(false);
  const [hasAiPlan, setHasAiPlan] = useState(false);
  const [config, setConfig] = useState<TeamConfig>({
    agent_name: "",
    agent_personality: "",
    company_name: "",
    company_description: "",
    booking_buffer_hours: 24,
    business_hours_start: 9,
    business_hours_end: 17,
    meeting_duration_minutes: 30,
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
          description: true
        },
        emailRequired: true,
        phoneRequired: false,
        reasonRequired: true,
        privacyNote: "We'll use this to follow up about your request."
      }
    }
  });

  const [previewTemplate, setPreviewTemplate] = useState(false);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    const loadConfig = async () => {
      try {
        const primaryTeam = await getPrimaryTeamId();
        setTeamId(primaryTeam);

        const snap = await getDoc(doc(db, "teams", primaryTeam));
        const data = snap.data();

        if (data) {
          const { canUseAI, billingBlocked, hasPaidAIPlan } = getAIEntitlement(data);
          setHasAiPlan(Boolean(hasPaidAIPlan));
          setBillingIssue(billingBlocked);
          setAiAccess(canUseAI);

          setConfig({
            agent_name: data.agent_name || "",
            agent_personality: data.agent_personality || "",
            company_name: data.company_name || "",
            company_description: data.company_description || "",
            booking_buffer_hours: data.booking_buffer_hours || 24,
            business_hours_start: data.business_hours_start || 9,
            business_hours_end: data.business_hours_end || 17,
            meeting_duration_minutes: data.meeting_duration_minutes || 30,
            system_prompt_template: data.system_prompt_template || DEFAULT_SYSTEM_PROMPT_TEMPLATE,
            system_prompt_version: data.system_prompt_version || 0,
            system_prompt_enabled: data.system_prompt_enabled !== false,
            handoff_settings: {
              buttonDelay: data.handoff_settings?.buttonDelay ?? 2,
              ratingTriggerEnabled: data.handoff_settings?.ratingTriggerEnabled !== false,
              ratingThreshold: data.handoff_settings?.ratingThreshold ?? 3,
              capture: {
                enabled: data.handoff_settings?.capture?.enabled !== false,
                fields: {
                  name: data.handoff_settings?.capture?.fields?.name === true,
                  email: data.handoff_settings?.capture?.fields?.email !== false,
                  phone: data.handoff_settings?.capture?.fields?.phone === true,
                  reason: data.handoff_settings?.capture?.fields?.reason !== false,
                  description: data.handoff_settings?.capture?.fields?.description !== false
                },
                emailRequired: data.handoff_settings?.capture?.emailRequired !== false,
                phoneRequired: data.handoff_settings?.capture?.phoneRequired === true,
                reasonRequired: data.handoff_settings?.capture?.reasonRequired !== false,
                privacyNote: data.handoff_settings?.capture?.privacyNote || "We'll use this to follow up about your request."
              }
            }
          });
        }
      } catch (err) {
        console.error("Failed to load team config:", err);
      } finally {
        setLoading(false);
      }
    };

    loadConfig();
  }, [user]);

  const handleSave = async () => {
    if (!teamId) return;

    setSaving(true);
    try {
      // Get fresh data to avoid race conditions
      const currentDoc = await getDoc(doc(db, "teams", teamId));
      const currentData = currentDoc.data();

      const promptChanged = currentData?.system_prompt_template !== config.system_prompt_template;
      // Use current server version to avoid race conditions
      const currentVersion = currentData?.system_prompt_version || 0;
      const newVersion = promptChanged ? currentVersion + 1 : currentVersion;

      const updateData = {
        agent_name: config.agent_name,
        agent_personality: config.agent_personality,
        company_name: config.company_name,
        company_description: config.company_description,
        booking_buffer_hours: config.booking_buffer_hours,
        business_hours_start: config.business_hours_start,
        business_hours_end: config.business_hours_end,
        meeting_duration_minutes: config.meeting_duration_minutes,
        system_prompt_template: config.system_prompt_template,
        system_prompt_enabled: config.system_prompt_enabled,
        system_prompt_version: newVersion,
        handoff_settings: config.handoff_settings
      };

      await setDoc(doc(db, "teams", teamId), updateData, { merge: true });

      // Update local state with new version
      setConfig(prev => ({ ...prev, system_prompt_version: newVersion }));

      console.log("Team configuration saved successfully");
      // Could add a toast notification here
    } catch (err) {
      console.error("Failed to save team config:", err);
      alert("Failed to save configuration. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const getRenderedPrompt = () => {
    if (!config.system_prompt_template) return "";
    return config.system_prompt_template
      .replace(/\{\{agent_name\}\}/g, config.agent_name || "[Agent Name]")
      .replace(/\{\{agent_personality\}\}/g, config.agent_personality || "[Personality]")
      .replace(/\{\{company_name\}\}/g, config.company_name || "[Company Name]")
      .replace(/\{\{company_description\}\}/g, config.company_description || "[Description]")
      .replace(/\{\{business_hours_start\}\}/g, config.business_hours_start?.toString() || "9")
      .replace(/\{\{business_hours_end\}\}/g, config.business_hours_end?.toString() || "17")
      .replace(/\{\{booking_buffer_hours\}\}/g, config.booking_buffer_hours?.toString() || "24")
      .replace(/\{\{meeting_duration_minutes\}\}/g, config.meeting_duration_minutes?.toString() || "30");
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Team Configuration</h3>
        <p className="text-sm text-muted-foreground">
          Configure your team's AI agent settings and business information
        </p>
      </div>

      {hasAiPlan && billingIssue && (
        <Card className="border-red-200 bg-red-50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-red-800">
              <Bot className="h-5 w-5" />
              AI Features Disabled
            </CardTitle>
            <CardDescription className="text-red-700">
              Payment failed. AI features are disabled until billing is updated.
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {aiAccess && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bot className="h-5 w-5" />
              Agent Identity
            </CardTitle>
            <CardDescription>
              Define your AI agent's personality and behavior
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="agent_name">Agent Name</Label>
                <Input
                  id="agent_name"
                  value={config.agent_name}
                  onChange={(e) => setConfig(prev => ({ ...prev, agent_name: e.target.value }))}
                  placeholder="e.g., Alex"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="agent_personality">Personality</Label>
                <Input
                  id="agent_personality"
                  value={config.agent_personality}
                  onChange={(e) => setConfig(prev => ({ ...prev, agent_personality: e.target.value }))}
                  placeholder="e.g., friendly, professional, concise"
                />
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Company Information */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5" />
            Company Information
          </CardTitle>
          <CardDescription>
            Tell prospects about your company
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="company_name">Company Name</Label>
            <Input
              id="company_name"
              value={config.company_name}
              onChange={(e) => setConfig(prev => ({ ...prev, company_name: e.target.value }))}
              placeholder="e.g., Acme Corporation"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="company_description">Company Description</Label>
            <Textarea
              id="company_description"
              value={config.company_description}
              onChange={(e) => setConfig(prev => ({ ...prev, company_description: e.target.value }))}
              placeholder="Brief description of what your company does..."
              rows={3}
            />
          </div>
        </CardContent>
      </Card>

      {/* Business Hours */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5" />
            Business Hours & Scheduling
          </CardTitle>
          <CardDescription>
            Configure when meetings can be booked
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label htmlFor="business_hours_start">Start Hour</Label>
              <Select
                value={config.business_hours_start.toString()}
                onValueChange={(value) => setConfig(prev => ({ ...prev, business_hours_start: parseInt(value) }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 12 }, (_, i) => i + 6).map(hour => (
                    <SelectItem key={hour} value={hour.toString()}>
                      {hour}:00
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="business_hours_end">End Hour</Label>
              <Select
                value={config.business_hours_end.toString()}
                onValueChange={(value) => setConfig(prev => ({ ...prev, business_hours_end: parseInt(value) }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 12 }, (_, i) => i + 12).map(hour => (
                    <SelectItem key={hour} value={hour.toString()}>
                      {hour}:00
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="booking_buffer_hours">Buffer Hours</Label>
              <Select
                value={config.booking_buffer_hours.toString()}
                onValueChange={(value) => setConfig(prev => ({ ...prev, booking_buffer_hours: parseInt(value) }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[1, 2, 4, 6, 12, 24, 48].map(hours => (
                    <SelectItem key={hours} value={hours.toString()}>
                      {hours} hour{hours !== 1 ? 's' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="meeting_duration_minutes">Meeting Duration</Label>
            <Select
              value={config.meeting_duration_minutes.toString()}
              onValueChange={(value) => setConfig(prev => ({ ...prev, meeting_duration_minutes: parseInt(value) }))}
            >
              <SelectTrigger className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[15, 30, 45, 60, 90, 120].map(minutes => (
                  <SelectItem key={minutes} value={minutes.toString()}>
                    {minutes} minutes
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* AI System Prompt */}
      {aiAccess && (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bot className="h-5 w-5" />
            AI System Prompt
          </CardTitle>
          <CardDescription>
            Customize how your AI agent behaves and responds
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <Label>Custom System Prompt</Label>
              <p className="text-sm text-muted-foreground">
                Enable custom prompts to override default AI behavior
              </p>
            </div>
            <Switch
              checked={config.system_prompt_enabled}
              onCheckedChange={(checked) => setConfig(prev => ({ ...prev, system_prompt_enabled: checked }))}
            />
          </div>

          {config.system_prompt_enabled && (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="system_prompt_template">Prompt Template</Label>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPreviewTemplate(!previewTemplate)}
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
                  id="system_prompt_template"
                  value={config.system_prompt_template}
                  onChange={(e) => setConfig(prev => ({ ...prev, system_prompt_template: e.target.value }))}
                  placeholder="Enter your custom system prompt. Use {{variable}} for dynamic content..."
                  rows={8}
                  className="font-mono text-sm"
                />
                <p className="text-xs text-muted-foreground">
                  Available variables: {"{{agent_name}}"}, {"{{agent_personality}}"}, {"{{company_name}}"}, {"{{company_description}}"}, {"{{business_hours_start}}"}, {"{{business_hours_end}}"}, {"{{booking_buffer_hours}}"}, {"{{meeting_duration_minutes}}"}
                </p>
              </div>

              {previewTemplate && config.system_prompt_template && (
                <div className="space-y-2">
                  <Label>Rendered Preview</Label>
                  <div className="p-3 bg-muted rounded-md">
                    <pre className="text-sm whitespace-pre-wrap">{getRenderedPrompt()}</pre>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2">
                <Badge variant="outline">
                  Version: {config.system_prompt_version || 0}
                </Badge>
                <p className="text-xs text-muted-foreground">
                  Version auto-increments when prompt changes
                </p>
              </div>
            </>
          )}
        </CardContent>
      </Card>
      )}

      {/* Handoff & Lead Capture */}
      {aiAccess && (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bot className="h-5 w-5" />
            Handoff & Lead Capture
          </CardTitle>
          <CardDescription>
            Control when to offer a human handoff and what details to collect
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="handoff_button_delay">Show "Talk to human" after (AI replies)</Label>
              <Input
                id="handoff_button_delay"
                type="number"
                min={1}
                max={6}
                value={config.handoff_settings?.buttonDelay ?? 2}
                onChange={(e) =>
                  setConfig(prev => ({
                    ...prev,
                    handoff_settings: {
                      ...prev.handoff_settings!,
                      buttonDelay: Math.max(1, parseInt(e.target.value || '2', 10))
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
                  checked={config.handoff_settings?.ratingTriggerEnabled ?? true}
                  onCheckedChange={(checked) =>
                    setConfig(prev => ({
                      ...prev,
                      handoff_settings: {
                        ...prev.handoff_settings!,
                        ratingTriggerEnabled: checked
                      }
                    }))
                  }
                />
              </div>
              <Select
                value={String(config.handoff_settings?.ratingThreshold ?? 3)}
                onValueChange={(value) =>
                  setConfig(prev => ({
                    ...prev,
                    handoff_settings: {
                      ...prev.handoff_settings!,
                      ratingThreshold: parseInt(value, 10)
                    }
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[1, 2, 3, 4, 5].map(score => (
                    <SelectItem key={score} value={String(score)}>
                      {score} stars or less
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <Label>Require email</Label>
                <p className="text-xs text-muted-foreground">GDPR‑friendly, minimum data collection</p>
              </div>
              <Switch
                checked={config.handoff_settings?.capture?.emailRequired ?? true}
                onCheckedChange={(checked) =>
                  setConfig(prev => ({
                    ...prev,
                    handoff_settings: {
                      ...prev.handoff_settings!,
                      capture: {
                        ...prev.handoff_settings!.capture,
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
                checked={config.handoff_settings?.capture?.fields?.phone ?? false}
                onCheckedChange={(checked) =>
                  setConfig(prev => ({
                    ...prev,
                    handoff_settings: {
                      ...prev.handoff_settings!,
                      capture: {
                        ...prev.handoff_settings!.capture,
                        fields: {
                          ...prev.handoff_settings!.capture.fields,
                          phone: checked
                        },
                        phoneRequired: checked ? prev.handoff_settings!.capture.phoneRequired : false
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
                checked={config.handoff_settings?.capture?.fields?.reason ?? true}
                onCheckedChange={(checked) =>
                  setConfig(prev => ({
                    ...prev,
                    handoff_settings: {
                      ...prev.handoff_settings!,
                      capture: {
                        ...prev.handoff_settings!.capture,
                        fields: {
                          ...prev.handoff_settings!.capture.fields,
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
                checked={config.handoff_settings?.capture?.fields?.description ?? true}
                onCheckedChange={(checked) =>
                  setConfig(prev => ({
                    ...prev,
                    handoff_settings: {
                      ...prev.handoff_settings!,
                      capture: {
                        ...prev.handoff_settings!.capture,
                        fields: {
                          ...prev.handoff_settings!.capture.fields,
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
            <Label htmlFor="handoff_privacy_note">Privacy note</Label>
            <Textarea
              id="handoff_privacy_note"
              value={config.handoff_settings?.capture?.privacyNote || ""}
              onChange={(e) =>
                setConfig(prev => ({
                  ...prev,
                  handoff_settings: {
                    ...prev.handoff_settings!,
                    capture: {
                      ...prev.handoff_settings!.capture,
                      privacyNote: e.target.value
                    }
                  }
                }))
              }
              rows={2}
              placeholder="We'll use this to follow up about your request."
            />
          </div>
        </CardContent>
      </Card>
      )}

      {/* Save Button */}
      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={saving}>
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Saving...
            </>
          ) : (
            <>
              <Save className="h-4 w-4 mr-2" />
              Save Configuration
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
