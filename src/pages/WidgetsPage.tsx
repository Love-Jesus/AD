import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { getWidgets, updateWidgetStatus, deleteWidget, updateWidgetRouting } from "@/services/widgets";
import { auth } from "@/lib/firebase";
import { serverTimestamp } from "firebase/firestore";
import { 
  Card, 
  CardContent, 
  CardDescription, 
  CardFooter,
  CardHeader, 
  CardTitle 
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Calendar, Code, PlusCircle, Trash2, MoreHorizontal, MessageSquare } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { WidgetSaveSuccessDialog } from "@/components/widget-editor/widget-save-success-dialog";
import { Widget, defaultWidget, WidgetRoutingConfig } from "@/components/widget-editor/widget-types";
import { WidgetEmbedDialog } from "@/components/widget-embed-dialog";
import { getCurrentUserTeam, updateTeam, type Team } from "@/services/teams";
import { getCurrentUserId } from "@/services/permissions";
import { isTeamAdmin } from "@/services/teamMembers";
import { createTrialSubscription } from "@/services/stripe";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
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

const fontStack = "\"Sora\", \"Space Grotesk\", \"IBM Plex Sans\", \"Helvetica Neue\", \"Segoe UI\", sans-serif";


export default function WidgetsPage() {
  const navigate = useNavigate();
  const [widgets, setWidgets] = useState<Widget[]>([]);
  const [activeTab, setActiveTab] = useState("widgets");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [embedCodeWidget, setEmbedCodeWidget] = useState<Widget | null>(null);
  const [embedCodeDialogOpen, setEmbedCodeDialogOpen] = useState(false);
  const [savedWidget, setSavedWidget] = useState<Widget | null>(null);
  const [saveSuccessDialogOpen, setSaveSuccessDialogOpen] = useState(false);
  const [, setSelectedWidget] = useState<Widget | null>(null);
  const [teamData, setTeamData] = useState<Team | null>(null);
  const [isBillingAdmin, setIsBillingAdmin] = useState(false);
  const [trialGateOpen, setTrialGateOpen] = useState(false);
  const [pendingActivationWidget, setPendingActivationWidget] = useState<Widget | null>(null);
  const isAgencyPlan =
    (teamData?.planType === "agency" || teamData?.subscriptionTier === "enterprise") &&
    (teamData?.subscriptionStatus === "active" || teamData?.subscriptionStatus === "trialing");
  
  // Load widgets from Firestore
  useEffect(() => {
    const loadWidgets = async () => {
      try {
        setIsLoading(true);
        setError(null);
        
        // Check if user is authenticated
        if (!auth.currentUser) {
          console.error("Authentication error: No user is logged in");
          setError("You must be logged in to view widgets. Please log in and try again.");
          setWidgets([]);
          return;
        }
        
        console.log("Loading widgets for user:", auth.currentUser.uid);
        const widgetsData = await getWidgets();
        console.log(`Successfully loaded ${widgetsData.length} widgets`);
        setWidgets(widgetsData);
      } catch (err: unknown) {
        console.error("Error loading widgets:", err);
        
        // Display more specific error messages
        if (err instanceof Error) {
          setError(err.message);
        } else {
          setError("Failed to load widgets. Please try again or create a new widget.");
        }
        
        setWidgets([]);
      } finally {
        setIsLoading(false);
      }
    };
    
    loadWidgets();
  }, []);

  useEffect(() => {
    const userId = getCurrentUserId();
    if (!userId) return;
    let isMounted = true;

    const loadTeam = async () => {
      try {
        const team = await getCurrentUserTeam(userId);
        if (!isMounted) return;
        setTeamData(team);
        if (team?.id) {
          const admin = await isTeamAdmin(userId, team.id);
          if (!isMounted) return;
          setIsBillingAdmin(admin);
        }
      } catch (error) {
        console.error("Failed to load team context:", error);
      }
    };

    void loadTeam();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!teamData) return;
    if (!isAgencyPlan) {
      navigate("/settings?section=channels-messenger", { replace: true });
    }
  }, [isAgencyPlan, navigate, teamData]);

  // Filter widgets based on search query
  const filteredWidgets = widgets;

  const widgetStats = useMemo(() => {
    return widgets.reduce(
      (acc, widget) => {
        acc.total += 1;
        if (widget.status === "active") acc.active += 1;
        if (widget.status === "draft") acc.draft += 1;
        acc.views += widget.stats?.views ?? 0;
        acc.interactions += widget.stats?.interactions ?? 0;
        acc.leads += widget.stats?.leads ?? 0;
        return acc;
      },
      { total: 0, active: 0, draft: 0, views: 0, interactions: 0, leads: 0 }
    );
  }, [widgets]);

  const widgetsByStatus = useMemo(() => {
    return {
      all: filteredWidgets,
      active: filteredWidgets.filter((widget) => widget.status === "active"),
      inactive: filteredWidgets.filter((widget) => widget.status === "inactive"),
      drafts: filteredWidgets.filter((widget) => widget.status === "draft")
    };
  }, [filteredWidgets]);

  const needsTrial = useMemo(() => {
    const status = teamData?.subscriptionStatus;
    return status !== "active" && status !== "trialing";
  }, [teamData]);

  const handleCreateWidget = () => {
    navigate("/create-widget");
  };

  const handleStartTrial = () => {
    const start = async () => {
      if (!teamData?.id) return;
      try {
        const result = await createTrialSubscription({
          planType: teamData?.planType === "autonomous" ? "autonomous" : "core",
          trialStartTrigger: "published",
          widgetId: pendingActivationWidget?.id
        });
        setTeamData(prev =>
          prev
            ? {
                ...prev,
                subscriptionStatus: result.status,
                subscriptionId: result.subscriptionId,
                trialEnd: result.trialEnd
              }
            : prev
        );
        setTrialGateOpen(false);

        if (pendingActivationWidget?.id) {
          await updateWidgetStatus(pendingActivationWidget.id, "active");
          const updatedWidget = { ...pendingActivationWidget, status: "active" as const };
          setWidgets(widgets.map(w => (w.id === pendingActivationWidget.id ? updatedWidget : w)));
          setSavedWidget(updatedWidget as Widget);
          setSaveSuccessDialogOpen(true);
        }
        setPendingActivationWidget(null);
      } catch (error) {
        console.error("Failed to start trial:", error);
        setError("Unable to start the trial. Please try again.");
      }
    };

    void start();
  };

  const buildRoutingUpdate = (widget: Widget, updates: Partial<WidgetRoutingConfig>): WidgetRoutingConfig => {
    const defaultRouting = defaultWidget.routing as WidgetRoutingConfig;
    const currentRouting = (widget.routing ?? defaultRouting) as WidgetRoutingConfig;

    const resolvedHandoffPolicy = {
      onRequest:
        updates.handoffPolicy?.onRequest ??
        currentRouting.handoffPolicy?.onRequest ??
        defaultRouting.handoffPolicy?.onRequest ??
        false,
      onLowConfidence:
        updates.handoffPolicy?.onLowConfidence ??
        currentRouting.handoffPolicy?.onLowConfidence ??
        defaultRouting.handoffPolicy?.onLowConfidence ??
        true,
      onNoAnswer:
        updates.handoffPolicy?.onNoAnswer ??
        currentRouting.handoffPolicy?.onNoAnswer ??
        defaultRouting.handoffPolicy?.onNoAnswer ??
        true,
      onSensitiveTopic:
        updates.handoffPolicy?.onSensitiveTopic ??
        currentRouting.handoffPolicy?.onSensitiveTopic ??
        defaultRouting.handoffPolicy?.onSensitiveTopic
    };

    const resolvedAvailability = {
      timezone:
        updates.availability?.timezone ??
        currentRouting.availability?.timezone ??
        defaultRouting.availability?.timezone ??
        "UTC",
      schedule:
        updates.availability?.schedule?.length
          ? updates.availability.schedule
          : currentRouting.availability?.schedule ?? defaultRouting.availability?.schedule ?? [],
      awayBehavior:
        updates.availability?.awayBehavior ??
        currentRouting.availability?.awayBehavior ??
        defaultRouting.availability?.awayBehavior ??
        "showContactForm"
    };

    const resolvedOfflineBehavior = {
      mode:
        updates.offlineBehavior?.mode ??
        currentRouting.offlineBehavior?.mode ??
        defaultRouting.offlineBehavior?.mode ??
        "contactForm",
      contactFormFields:
        updates.offlineBehavior?.contactFormFields ??
        currentRouting.offlineBehavior?.contactFormFields ??
        defaultRouting.offlineBehavior?.contactFormFields,
      autoReplyMessage:
        updates.offlineBehavior?.autoReplyMessage ??
        currentRouting.offlineBehavior?.autoReplyMessage ??
        defaultRouting.offlineBehavior?.autoReplyMessage
    };

    const resolvedDisclosure = {
      showAIBadge:
        updates.endUserDisclosure?.showAIBadge ??
        currentRouting.endUserDisclosure?.showAIBadge ??
        defaultRouting.endUserDisclosure?.showAIBadge ??
        true,
      aiIntroMessage:
        updates.endUserDisclosure?.aiIntroMessage ??
        currentRouting.endUserDisclosure?.aiIntroMessage ??
        defaultRouting.endUserDisclosure?.aiIntroMessage,
      expectationsText:
        updates.endUserDisclosure?.expectationsText ??
        currentRouting.endUserDisclosure?.expectationsText ??
        defaultRouting.endUserDisclosure?.expectationsText
    };

    const resolvedTestAudience =
      updates.rollout?.testModeAudience ??
      currentRouting.rollout?.testModeAudience ??
      defaultRouting.rollout?.testModeAudience;

    const resolvedLiveAudience =
      updates.rollout?.liveAudience ??
      currentRouting.rollout?.liveAudience ??
      defaultRouting.rollout?.liveAudience;

    return {
      ...defaultRouting,
      ...currentRouting,
      ...updates,
      handoffPolicy: resolvedHandoffPolicy,
      availability: resolvedAvailability,
      offlineBehavior: resolvedOfflineBehavior,
      endUserDisclosure: resolvedDisclosure,
      rollout: {
        ...(defaultRouting.rollout ?? {}),
        ...(currentRouting.rollout ?? {}),
        ...(updates.rollout ?? {}),
        testModeAudience: resolvedTestAudience
          ? {
              type: resolvedTestAudience.type,
              value: resolvedTestAudience.value
            }
          : undefined,
        liveAudience: resolvedLiveAudience
          ? {
              type: resolvedLiveAudience.type,
              segmentId: resolvedLiveAudience.segmentId
            }
          : undefined,
        allowedDomains:
          updates.rollout?.allowedDomains ??
          currentRouting.rollout?.allowedDomains ??
          defaultRouting.rollout?.allowedDomains
      }
    };
  };

  const handleQuickRouting = async (widget: Widget, mode: "human" | "ai_test" | "ai_live") => {
    if (!widget.id) return;
    if (mode === "ai_live" && needsTrial) {
      setPendingActivationWidget(widget);
      setTrialGateOpen(true);
      return;
    }

    const routing = widget.routing || defaultWidget.routing;
    if (mode !== "human" && !routing?.agentId) {
      setError("Select an agent before enabling AI.");
      return;
    }

    if (mode === "ai_live") {
      const missing = [];
      if (!routing?.agentId) missing.push("agent");
      if (!routing?.talkToHumanEnabled) missing.push("talk to human");
      if (!routing?.handoffPolicy?.onRequest) missing.push("handoff request");
      if (!routing?.handoffPolicy?.onLowConfidence && !routing?.handoffPolicy?.onNoAnswer) {
        missing.push("fallback rules");
      }
      if (routing?.endUserDisclosure?.showAIBadge === false) missing.push("AI badge");
      if (!routing?.lastAIPreviewAt) missing.push("preview");

      if (missing.length > 0) {
        setError(`Complete AI setup before going live: ${missing.join(", ")}.`);
        return;
      }
    }

    const updates: Partial<WidgetRoutingConfig> =
      mode === "human"
        ? {
            firstResponder: "human",
            aiState: "off",
            talkToHumanEnabled: false,
            handoffPolicy: {
              onRequest: false,
              onLowConfidence: false,
              onNoAnswer: false,
              onSensitiveTopic: false
            }
          }
        : {
            firstResponder: "ai_first",
            aiState: mode === "ai_test" ? "test" : "live",
            talkToHumanEnabled: true,
            handoffPolicy: {
              onRequest: true,
              onLowConfidence: true,
              onNoAnswer: true
            }
          };

    const nextRouting = buildRoutingUpdate(widget, updates);
    await updateWidgetRouting(widget.id, nextRouting);
    setWidgets((prev) =>
      prev.map((entry) =>
        entry.id === widget.id ? { ...entry, routing: nextRouting } : entry
      )
    );
  };

  // Create new widget
  // Edit existing widget
  const handleEditWidget = (widget: Widget) => {
    if (!widget.id) return;
    navigate(`/create-widget/${widget.id}`);
  };

  const handleCoverage = (widget: Widget) => {
    if (!widget.id) return;
    navigate(`/widget/${widget.id}/coverage`);
  };

  
  // Duplicate widget
  const handleDuplicateWidget = (widget: Widget) => {
    const duplicatedWidget = {
      ...widget,
      id: undefined,
      name: `${widget.name} (Copy)`,
      status: 'draft' as const,
      createdAt: undefined,
      updatedAt: undefined,
      stats: {
        views: 0,
        interactions: 0,
        leads: 0
      }
    };
    
    setSelectedWidget(duplicatedWidget);
  };

  // Widget status badge component
  const WidgetStatusBadge = ({ status }: { status: 'active' | 'inactive' | 'draft' }) => {
    switch (status) {
      case 'active':
        return <Badge className="border border-emerald-400/40 bg-emerald-400/10 text-emerald-100">Active</Badge>;
      case 'inactive':
        return <Badge variant="outline" className="border border-white/15 text-slate-300">Inactive</Badge>;
      case 'draft':
        return <Badge variant="outline" className="border-amber-400/40 text-amber-200">Draft</Badge>;
      default:
        return null;
    }
  };

  // Widget card component
  const WidgetCard = ({ widget }: { widget: Widget }) => {
    // All widgets are now MultiWidget type
    return (
      <Card className="group overflow-hidden border border-white/10 bg-white/5 shadow-[0_20px_40px_-32px_rgba(2,6,23,0.9)] backdrop-blur-xl transition-all hover:-translate-y-1 hover:border-white/20 hover:bg-white/10">
        <CardHeader className="pb-3">
          <div className="flex justify-between items-start gap-3">
            <div>
              <CardTitle className="text-lg text-white">{widget.name}</CardTitle>
              <CardDescription className="text-slate-400">{widget.type}</CardDescription>
            </div>
            <WidgetStatusBadge status={widget.status} />
          </div>
        </CardHeader>
        <CardContent className="pb-2">
          <div className="grid grid-cols-3 gap-2 text-sm mb-4">
            <div className="flex flex-col items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-3">
              <span className="text-xs uppercase tracking-[0.2em] text-slate-500">Views</span>
              <span className="text-xl font-semibold text-white">{widget.stats?.views || 0}</span>
            </div>
            <div className="flex flex-col items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-3">
              <span className="text-xs uppercase tracking-[0.2em] text-slate-500">Interactions</span>
              <span className="text-xl font-semibold text-white">{widget.stats?.interactions || 0}</span>
            </div>
            <div className="flex flex-col items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-3">
              <span className="text-xs uppercase tracking-[0.2em] text-slate-500">Leads</span>
              <span className="text-xl font-semibold text-white">{widget.stats?.leads || 0}</span>
            </div>
          </div>
          
          {/* Widget preview thumbnail */}
          <div className="relative h-32 overflow-hidden rounded-xl border border-white/10 bg-[radial-gradient(circle_at_top,_rgba(56,189,248,0.18),_transparent_60%)] flex items-center justify-center mb-2">
            <div className="absolute inset-0 bg-gradient-to-br from-slate-900/60 via-slate-900/30 to-slate-950/80" />
            <div className="absolute bottom-2 right-2 rounded-lg border border-white/10 bg-white/10 p-2 shadow-[0_10px_30px_-20px_rgba(56,189,248,0.7)] backdrop-blur">
              <MessageSquare className="h-5 w-5 text-cyan-200" />
            </div>
            <div className="relative z-10 text-center max-w-[80%] space-y-1">
              <div className="text-sm font-semibold text-white">{widget.content?.title || "Widget"}</div>
              <div className="text-xs text-slate-400">{widget.content?.description || "Widget preview"}</div>
            </div>
          </div>
          
          <div className="text-xs text-slate-500">
            Last updated: {widget.updatedAt ? widget.updatedAt.toLocaleDateString() : 'N/A'}
          </div>
        </CardContent>
        <CardFooter className="flex justify-between pt-2">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleEditWidget(widget)}
            >
              Edit
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleCoverage(widget)}
            >
              Coverage
            </Button>
          </div>
          
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                <MoreHorizontal className="h-4 w-4 mr-1" />
                Actions
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuLabel>Widget Actions</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => handleCoverage(widget)}>
                Routing & Coverage
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => handleQuickRouting(widget, "human")}>
                First responder: Human
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleQuickRouting(widget, "ai_test")}>
                AI Test
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleQuickRouting(widget, "ai_live")}>
                AI Live
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => handleDuplicateWidget(widget)}>
                Duplicate
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {widget.status !== 'active' && (
                <DropdownMenuItem onClick={() => handleStatusChange(widget.id!, 'active')}>
                  Activate
                </DropdownMenuItem>
              )}
              {widget.status !== 'inactive' && (
                <DropdownMenuItem onClick={() => handleStatusChange(widget.id!, 'inactive')}>
                  Deactivate
                </DropdownMenuItem>
              )}
              {widget.status !== 'draft' && (
                <DropdownMenuItem onClick={() => handleStatusChange(widget.id!, 'draft')}>
                  Save as Draft
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              {widget.status === 'active' && (
                <DropdownMenuItem onClick={() => {
                  setEmbedCodeWidget(widget as Widget);
                  setEmbedCodeDialogOpen(true);
                }}>
                  <Code className="h-4 w-4 mr-2" />
                  Get Embed Code
                </DropdownMenuItem>
              )}
              <DropdownMenuItem 
                className="text-rose-300"
                onClick={() => handleDeleteWidget(widget.id!)}
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </CardFooter>
      </Card>
    );
  };

  // Handle delete widget
  const handleDeleteWidget = async (widgetId: string) => {
    if (!confirm("Are you sure you want to delete this widget?")) {
      return;
    }
    
    try {
      await deleteWidget(widgetId);
      
      // Update local state
      setWidgets(widgets.filter(w => w.id !== widgetId));
      
      console.log("Widget deleted successfully");
    } catch (err: unknown) {
      console.error("Error deleting widget:", err);
      setError("Failed to delete widget. Please try again.");
    }
  };
  
  // Handle widget status change
  const handleStatusChange = async (widgetId: string, status: 'active' | 'inactive' | 'draft') => {
    try {
      if (status === 'active' && needsTrial) {
        const widget = widgets.find(w => w.id === widgetId) || null;
        setPendingActivationWidget(widget);
        setTrialGateOpen(true);
        if (teamData?.id && isBillingAdmin) {
          await updateTeam(teamData.id, { trialGateTriggeredAt: serverTimestamp() });
        }
        if (!isBillingAdmin) {
          setError("Ask a workspace admin to start the trial before going live.");
        }
        return;
      }

      await updateWidgetStatus(widgetId, status);
      
      // Find the widget
      const widget = widgets.find(w => w.id === widgetId);
      
      if (!widget) {
        throw new Error(`Widget with ID ${widgetId} not found`);
      }
      
      // Update local state
      const updatedWidget = { ...widget, status };
      const updatedWidgets = widgets.map(w => 
        w.id === widgetId ? updatedWidget : w
      );
      setWidgets(updatedWidgets);
      
      console.log(`Widget ${status === 'active' ? 'activated' : status === 'inactive' ? 'deactivated' : 'saved as draft'}`);
      
      // Show success dialog with embed code if widget is activated
      if (status === 'active') {
        setSavedWidget(updatedWidget as Widget);
        setSaveSuccessDialogOpen(true);
      }
    } catch (err: unknown) {
      console.error("Error updating widget status:", err);
      setError("Failed to update widget status. Please try again.");
    }
  };

  if (teamData && !isAgencyPlan) {
    return null;
  }

  return (
    <div
      className="settings-shell relative min-h-screen bg-background text-foreground"
      style={{ fontFamily: fontStack }}
    >
      <div className="pointer-events-none absolute inset-0 bg-transparent" />
      <div className="relative z-10 m-2 flex min-h-[calc(100vh-16px)] w-[calc(100%-16px)] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[0_20px_60px_-40px_rgba(2,6,23,0.9)]">
      {/* Widget Embed Code Dialog */}
      {embedCodeWidget && (
        <WidgetEmbedDialog
          widgetId={embedCodeWidget.id!}
          widgetName={embedCodeWidget.name}
          primaryColor={embedCodeWidget.design.primaryColor}
          secondaryColor={embedCodeWidget.design.secondaryColor}
          position={embedCodeWidget.design.position as 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'}
          title={embedCodeWidget.content.title}
          description={embedCodeWidget.content.description}
          ctaText={embedCodeWidget.content.ctaText}
          calendlyUrl={embedCodeWidget.integration.calendlyUrl}
          open={embedCodeDialogOpen}
          onOpenChange={setEmbedCodeDialogOpen}
        />
      )}
      
      {/* Widget Save Success Dialog */}
      {savedWidget && (
        <WidgetSaveSuccessDialog
          widget={savedWidget}
          open={saveSuccessDialogOpen}
          onOpenChange={(open) => {
            setSaveSuccessDialogOpen(open);
          }}
          onViewWidgets={() => {
            setSaveSuccessDialogOpen(false);
          }}
          onConfigureCoverage={() => {
            setSaveSuccessDialogOpen(false);
            if (savedWidget?.id) {
              navigate(`/widget/${savedWidget.id}/coverage`);
            }
          }}
          onSendEmail={(email) => {
            console.log(`Sending embed code to: ${email}`);
            // In a real implementation, this would call an API to send the email
          }}
        />
      )}

      <Dialog
        open={trialGateOpen}
        onOpenChange={(open) => {
          setTrialGateOpen(open);
          if (!open) {
            setPendingActivationWidget(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Start your trial to go live</DialogTitle>
            <DialogDescription>
              Activate your widget for a 14-day trial. Full access to widget + AI during trial.
            </DialogDescription>
          </DialogHeader>

          {pendingActivationWidget && (
            <div className="rounded-md border border-border/60 bg-muted/30 px-4 py-3 text-sm">
              You are activating <span className="font-medium">{pendingActivationWidget.name}</span>.
            </div>
          )}

          <div className="rounded-md border border-border/60 bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            You will choose a plan before your trial ends. No charge today.
          </div>

          {!isBillingAdmin && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Only workspace admins can start the trial. Ask an admin to continue.
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setTrialGateOpen(false);
                setPendingActivationWidget(null);
              }}
            >
              Not now
            </Button>
            <Button onClick={handleStartTrial} disabled={!isBillingAdmin}>
              Start trial
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Main content */}
      <main className="flex-1 w-full overflow-y-auto">
        {/* Page header */}
        <div className="border-b border-white/10 px-6 py-6 lg:px-10">
          <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Workspace</p>
                <h1 className="text-3xl font-semibold text-white">Widgets</h1>
                <p className="max-w-xl text-sm text-slate-400">
                  Create, preview, and launch widgets with live AI routing and conversion insights.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Button variant="outline" onClick={() => setActiveTab("drafts")}>
                  View drafts
                </Button>
                <Button onClick={handleCreateWidget} data-tour="create-widget" disabled={!isBillingAdmin}>
                  <PlusCircle className="h-4 w-4 mr-2" />
                  Create Widget
                </Button>
              </div>
            </div>
            {!isBillingAdmin && (
              <div className="rounded-xl border border-amber-400/20 bg-amber-400/10 px-4 py-3 text-xs text-amber-200">
                Only workspace admins can create widgets.
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xl">
                <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Total widgets</p>
                <p className="mt-3 text-2xl font-semibold text-white">{widgetStats.total}</p>
                <p className="mt-1 text-xs text-slate-500">Across all statuses</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xl">
                <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Active</p>
                <p className="mt-3 text-2xl font-semibold text-white">{widgetStats.active}</p>
                <p className="mt-1 text-xs text-slate-500">Live on your site</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xl">
                <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Leads</p>
                <p className="mt-3 text-2xl font-semibold text-white">{widgetStats.leads}</p>
                <p className="mt-1 text-xs text-slate-500">Captured in widgets</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xl">
                <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Interactions</p>
                <p className="mt-3 text-2xl font-semibold text-white">{widgetStats.interactions}</p>
                <p className="mt-1 text-xs text-slate-500">Total conversations</p>
              </div>
            </div>
          </div>
        </div>

        {/* Widgets grid */}
        <div className="px-6 py-6 lg:px-10" data-tour="widgets-list">
          <div className="mx-auto w-full max-w-[1200px]">
          {error && (
            <div className="mb-6 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
              {error}
            </div>
          )}
          
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="mb-6 rounded-full border border-white/10 bg-white/5 p-1 shadow-[0_16px_40px_-30px_rgba(2,6,23,0.8)] backdrop-blur">
              <TabsTrigger
                value="widgets"
                className="rounded-full px-4 py-2 text-xs font-semibold data-[state=active]:bg-[#151a24] data-[state=active]:text-white data-[state=active]:shadow-none data-[state=inactive]:text-slate-400 data-[state=inactive]:hover:bg-[#111623] data-[state=inactive]:hover:text-white"
              >
                All Widgets
              </TabsTrigger>
              <TabsTrigger
                value="active"
                className="rounded-full px-4 py-2 text-xs font-semibold data-[state=active]:bg-[#151a24] data-[state=active]:text-white data-[state=active]:shadow-none data-[state=inactive]:text-slate-400 data-[state=inactive]:hover:bg-[#111623] data-[state=inactive]:hover:text-white"
              >
                Active
              </TabsTrigger>
              <TabsTrigger
                value="inactive"
                className="rounded-full px-4 py-2 text-xs font-semibold data-[state=active]:bg-[#151a24] data-[state=active]:text-white data-[state=active]:shadow-none data-[state=inactive]:text-slate-400 data-[state=inactive]:hover:bg-[#111623] data-[state=inactive]:hover:text-white"
              >
                Inactive
              </TabsTrigger>
              <TabsTrigger
                value="drafts"
                className="rounded-full px-4 py-2 text-xs font-semibold data-[state=active]:bg-[#151a24] data-[state=active]:text-white data-[state=active]:shadow-none data-[state=inactive]:text-slate-400 data-[state=inactive]:hover:bg-[#111623] data-[state=inactive]:hover:text-white"
              >
                Drafts
              </TabsTrigger>
            </TabsList>
            
            <TabsContent value="widgets" className="mt-0">
              {isLoading ? (
                <div className="flex justify-center items-center py-12">
                  <div className="h-10 w-10 animate-spin rounded-full border-4 border-cyan-400/80 border-t-transparent"></div>
                </div>
              ) : widgetsByStatus.all.length === 0 ? (
                <Card className="w-full p-10 flex flex-col items-center justify-center border border-white/10 bg-white/5 backdrop-blur-xl">
                  <div className="rounded-full border border-white/10 bg-white/5 p-4 mb-4">
                    <Calendar className="h-8 w-8 text-slate-300" />
                  </div>
                  <h3 className="text-xl font-semibold text-white mb-2">No widgets found</h3>
                  <p className="text-slate-400 text-center max-w-md mb-4">
                    Create your first widget to start collecting leads from your website visitors.
                  </p>
                  <Button onClick={handleCreateWidget} disabled={!isBillingAdmin}>
                    <Plus className="h-4 w-4 mr-2" />
                    Create Widget
                  </Button>
                </Card>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {widgetsByStatus.all.map(widget => (
                    <WidgetCard key={widget.id} widget={widget} />
                  ))}
                  
                  {/* Add new widget card */}
                  <Card 
                    className={`flex flex-col items-center justify-center p-6 border-dashed border-white/15 bg-white/5 text-center transition-all ${
                      isBillingAdmin ? "cursor-pointer hover:-translate-y-1 hover:border-white/30 hover:bg-white/10" : "opacity-60 cursor-not-allowed"
                    }`}
                    onClick={() => isBillingAdmin && handleCreateWidget()}
                  >
                    <div className="rounded-full border border-white/10 bg-white/5 p-4 mb-4">
                      <Plus className="h-6 w-6 text-slate-300" />
                    </div>
                    <h3 className="font-medium text-white mb-1">Create New Widget</h3>
                    <p className="text-sm text-slate-400 text-center">
                      Add a new widget to your collection
                    </p>
                  </Card>
                </div>
              )}
            </TabsContent>
            
            <TabsContent value="active" className="mt-0">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {widgetsByStatus.active.map(widget => (
                    <WidgetCard key={widget.id} widget={widget} />
                  ))}
              </div>
            </TabsContent>
            
            <TabsContent value="inactive" className="mt-0">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {widgetsByStatus.inactive.map(widget => (
                    <WidgetCard key={widget.id} widget={widget} />
                  ))}
              </div>
            </TabsContent>
            
            <TabsContent value="drafts" className="mt-0">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {widgetsByStatus.drafts.map(widget => (
                    <WidgetCard key={widget.id} widget={widget} />
                  ))}
              </div>
            </TabsContent>
          </Tabs>
          </div>
        </div>
      </main>
      </div>
    </div>
  );
}
