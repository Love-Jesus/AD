import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Widget,
  defaultWidget,
  WidgetRoutingConfig
} from "@/components/widget-editor/widget-types";
import { FullWidgetPreview } from "@/components/widget-editor/full-widget-preview";
import { Spinner } from "@/components/ui/spinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { toast, Toaster } from "@/components/ui/use-toast";
import {
  Card,
  CardAction,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from "@/components/ui/collapsible";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { serverTimestamp } from "firebase/firestore";
import {
  CheckCircle2,
  Code,
  Globe,
  LayoutGrid,
  Loader2,
  Mail,
  Monitor,
  Moon,
  Paintbrush,
  PlayCircle,
  ShieldCheck,
  Smartphone,
  Sun
} from "lucide-react";
import { auth } from "@/lib/firebase";
import { sendEmailVerification } from "firebase/auth";
import { getCurrentUserTeam, updateTeam } from "@/services/teams";
import { getCurrentUserId } from "@/services/permissions";
import { isTeamAdmin } from "@/services/teamMembers";
import { sendInstallEmail } from "@/services/install";
import { createTrialSubscription } from "@/services/stripe";
import {
  createWidget,
  getWidgetById,
  updateWidget as persistWidget
} from "@/services/widgets";

type BrandPreset = {
  name: string;
  primary: string;
  secondary: string;
  background: string;
  text: string;
  hover: string;
  font: string;
  palette: string[];
};

type BrandfetchData = {
  logoUrl: string;
  colors: Array<{ hex: string }>;
  fonts: Array<{ family: string }>;
};

type InstallVariant = "script" | "react" | "next" | "webflow";

type ProactiveMode = "off" | "after-5s" | "scroll";

type GreetingTone = "friendly" | "professional" | "minimal";

type EscalationRule = "human" | "demo";
type BuilderStep = "connect" | "style" | "behavior" | "install";
type InstallStatus = "idle" | "checking" | "verified" | "not_detected";
const CREATE_WIDGET_GUARD_KEY = "adealo_widget_create_guard";
const CREATE_WIDGET_GUARD_TTL_MS = 15000;
const fontStack = "\"Sora\", \"Space Grotesk\", \"IBM Plex Sans\", \"Helvetica Neue\", \"Segoe UI\", sans-serif";

const mergeWidget = (incoming: Widget): Widget => {
  const defaultRouting = defaultWidget.routing as WidgetRoutingConfig;
  const incomingRouting: Partial<WidgetRoutingConfig> = incoming.routing || {};
  const defaultHandoffPolicy = defaultRouting.handoffPolicy;
  const incomingHandoffPolicy = incomingRouting.handoffPolicy;
  const defaultAvailability = defaultRouting.availability;
  const incomingAvailability = incomingRouting.availability;
  const defaultOfflineBehavior = defaultRouting.offlineBehavior;
  const incomingOfflineBehavior = incomingRouting.offlineBehavior;
  const defaultDisclosure = defaultRouting.endUserDisclosure;
  const incomingDisclosure = incomingRouting.endUserDisclosure;
  const defaultRollout = defaultRouting.rollout;
  const incomingRollout = incomingRouting.rollout;
  const resolvedTestAudience = incomingRollout?.testModeAudience ?? defaultRollout?.testModeAudience;
  const resolvedLiveAudience = incomingRollout?.liveAudience ?? defaultRollout?.liveAudience;
  return {
    ...defaultWidget,
    ...incoming,
    routing: {
      ...defaultRouting,
      ...incomingRouting,
      handoffPolicy: {
        onRequest: incomingHandoffPolicy?.onRequest ?? defaultHandoffPolicy?.onRequest ?? false,
        onLowConfidence:
          incomingHandoffPolicy?.onLowConfidence ?? defaultHandoffPolicy?.onLowConfidence ?? true,
        onNoAnswer: incomingHandoffPolicy?.onNoAnswer ?? defaultHandoffPolicy?.onNoAnswer ?? true,
        onSensitiveTopic:
          incomingHandoffPolicy?.onSensitiveTopic ?? defaultHandoffPolicy?.onSensitiveTopic
      },
      availability: {
        timezone: incomingAvailability?.timezone ?? defaultAvailability?.timezone ?? "UTC",
        schedule:
          incomingAvailability?.schedule?.length
            ? incomingAvailability.schedule
            : defaultAvailability?.schedule ?? [],
        awayBehavior:
          incomingAvailability?.awayBehavior ?? defaultAvailability?.awayBehavior ?? "showContactForm"
      },
      offlineBehavior: {
        mode: incomingOfflineBehavior?.mode ?? defaultOfflineBehavior?.mode ?? "contactForm",
        contactFormFields:
          incomingOfflineBehavior?.contactFormFields ?? defaultOfflineBehavior?.contactFormFields,
        autoReplyMessage:
          incomingOfflineBehavior?.autoReplyMessage ?? defaultOfflineBehavior?.autoReplyMessage
      },
      endUserDisclosure: {
        showAIBadge: incomingDisclosure?.showAIBadge ?? defaultDisclosure?.showAIBadge ?? true,
        aiIntroMessage: incomingDisclosure?.aiIntroMessage ?? defaultDisclosure?.aiIntroMessage,
        expectationsText: incomingDisclosure?.expectationsText ?? defaultDisclosure?.expectationsText
      },
      rollout: {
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
        allowedDomains: incomingRollout?.allowedDomains ?? defaultRollout?.allowedDomains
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

const buildAllowedOriginsForUrl = (value: string) => {
  try {
    const url = new URL(value);
    const hostname = url.hostname.replace(/^www\./, "");
    if (!hostname) return [];
    const origins = new Set<string>();
    origins.add(url.origin);

    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return Array.from(origins);
    }

    origins.add(`https://${hostname}`);
    origins.add(`https://www.${hostname}`);
    origins.add(`http://${hostname}`);
    origins.add(`http://www.${hostname}`);
    return Array.from(origins);
  } catch {
    return [];
  }
};

const normalizeUrl = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
};

const getDomainFromUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

const isValidAllowedOrigin = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed === "*") return true;
  if (trimmed.startsWith("*.")) return trimmed.length > 2;

  if (/^https?:\/\/[^\/\s]+:\*$/.test(trimmed)) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

const formatCompanyName = (domain: string) => {
  const name = domain.split(".")[0] || domain;
  return name
    .split(/[-_]/g)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
};

const buildBrandPreset = (domain: string, data: BrandfetchData) => {
  const palette = (data.colors || [])
    .map(color => color.hex)
    .filter(Boolean);
  if (palette.length === 0) return null;
  const primary = palette[0];
  const secondary = palette[1] ?? palette[0];
  const hover = palette[2] ?? palette[0];
  return {
    name: formatCompanyName(domain),
    primary,
    secondary,
    background: "#FFFFFF",
    text: "#000000",
    hover,
    font: data.fonts?.[0]?.family || "Inter",
    palette
  };
};

export function WidgetBuilderPage() {
  const navigate = useNavigate();
  const { widgetId } = useParams();
  const [widget, setWidget] = useState<Widget | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [websiteUrl, setWebsiteUrl] = useState("");
  const [verificationStatus, setVerificationStatus] = useState<
    "idle" | "verifying" | "verified"
  >("idle");
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const [verifiedDomain, setVerifiedDomain] = useState("");
  const [brandLogoUrl, setBrandLogoUrl] = useState("");
  const [brandPreset, setBrandPreset] = useState<BrandPreset | null>(null);
  const [brandApplied, setBrandApplied] = useState(false);
  const [styleManuallyCompleted, setStyleManuallyCompleted] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [installVariant, setInstallVariant] = useState<InstallVariant>("script");
  const [scriptCopied, setScriptCopied] = useState(false);
  const [devEmail, setDevEmail] = useState(auth.currentUser?.email ?? "");
  const [emailSending, setEmailSending] = useState(false);
  const [greetingTone, setGreetingTone] = useState<GreetingTone>("friendly");
  const [step, setStep] = useState<BuilderStep>("connect");
  const [previewState] = useState<Widget["previewState"]>("expanded");
  const [behaviorAdvancedOpen, setBehaviorAdvancedOpen] = useState(false);
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");
  const [previewScenario, setPreviewScenario] = useState<"lead" | "support" | "handoff">("lead");
  const [previewInteractionRecorded, setPreviewInteractionRecorded] = useState(false);
  const [installStatus, setInstallStatus] = useState<InstallStatus>("idle");
  const [installLastSeenAt, setInstallLastSeenAt] = useState<Date | null>(null);
  const [gateOpen, setGateOpen] = useState(false);
  const [gateLoading, setGateLoading] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [gateCompanyName, setGateCompanyName] = useState("");
  const [gateCompanySize, setGateCompanySize] = useState("");
  const [gateTeamSize, setGateTeamSize] = useState("");
  const [gateTeamId, setGateTeamId] = useState<string | null>(null);
  const [gateEmailSending, setGateEmailSending] = useState(false);
  const [gatePlanType, setGatePlanType] = useState<"team_support" | "assist_automate">(
    "team_support"
  );
  const [uploadedLogoUrl, setUploadedLogoUrl] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const skipInitialSaveRef = useRef(true);
  const createWidgetInFlightRef = useRef(false);
  const saveTimeoutRef = useRef<number | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);

  // Fetch widget data if editing an existing widget
  useEffect(() => {
    const fetchWidget = async () => {
      if (widgetId && widget?.id === widgetId) {
        setLoading(false);
        return;
      }

      setLoading(true);

      try {
        if (widgetId) {
          const existingWidget = await getWidgetById(widgetId);
          if (!existingWidget) {
            setError("Widget not found. Please return to the widget list.");
            return;
          }
          skipInitialSaveRef.current = true;
          setWidget(mergeWidget(existingWidget));
          if (typeof window !== "undefined") {
            sessionStorage.removeItem(CREATE_WIDGET_GUARD_KEY);
          }
        } else {
          if (widget?.id) {
            setLoading(false);
            return;
          }
          if (createWidgetInFlightRef.current) {
            setLoading(false);
            return;
          }
          if (typeof window !== "undefined") {
            const guard = sessionStorage.getItem(CREATE_WIDGET_GUARD_KEY);
            if (guard) {
              try {
                const parsed = JSON.parse(guard) as { id?: string; inFlight?: boolean; ts?: number };
                const age = parsed.ts ? Date.now() - parsed.ts : CREATE_WIDGET_GUARD_TTL_MS + 1;
                if (age <= CREATE_WIDGET_GUARD_TTL_MS) {
                  if (parsed.id) {
                    navigate(`/create-widget/${parsed.id}`, { replace: true });
                    setLoading(false);
                    return;
                  }
                  if (parsed.inFlight) {
                    setLoading(false);
                    return;
                  }
                }
              } catch (error) {
                console.warn("Failed to parse create widget guard:", error);
              }
              sessionStorage.removeItem(CREATE_WIDGET_GUARD_KEY);
            }
          }
          createWidgetInFlightRef.current = true;
          if (typeof window !== "undefined") {
            sessionStorage.setItem(
              CREATE_WIDGET_GUARD_KEY,
              JSON.stringify({ inFlight: true, ts: Date.now() })
            );
          }

          const userId = getCurrentUserId();
          if (!userId) {
            setError("You must be logged in to create widgets.");
            createWidgetInFlightRef.current = false;
            if (typeof window !== "undefined") {
              sessionStorage.removeItem(CREATE_WIDGET_GUARD_KEY);
            }
            return;
          }
          const team = await getCurrentUserTeam(userId);
          if (!team) {
            setError("No team found for this account.");
            createWidgetInFlightRef.current = false;
            if (typeof window !== "undefined") {
              sessionStorage.removeItem(CREATE_WIDGET_GUARD_KEY);
            }
            return;
          }
          const admin = await isTeamAdmin(userId, team.id);
          if (!admin) {
            setError("Only workspace admins can create widgets.");
            navigate("/widget", { replace: true });
            createWidgetInFlightRef.current = false;
            if (typeof window !== "undefined") {
              sessionStorage.removeItem(CREATE_WIDGET_GUARD_KEY);
            }
            return;
          }

          const baseWidget: Widget = {
            ...defaultWidget,
            createdAt: new Date(),
            updatedAt: new Date()
          };
          const createdId = await createWidget(baseWidget);
          if (typeof window !== "undefined") {
            sessionStorage.setItem(
              CREATE_WIDGET_GUARD_KEY,
              JSON.stringify({ id: createdId, ts: Date.now() })
            );
          }
          const createdWidget = mergeWidget({ ...baseWidget, id: createdId });
          skipInitialSaveRef.current = true;
          setWidget(createdWidget);
          navigate(`/create-widget/${createdId}`, { replace: true });
        }
      } catch (err) {
        console.error("Error fetching widget:", err);
        setError("Failed to load widget data. Please try again.");
        createWidgetInFlightRef.current = false;
        if (typeof window !== "undefined") {
          sessionStorage.removeItem(CREATE_WIDGET_GUARD_KEY);
        }
      } finally {
        setLoading(false);
      }
    };

    fetchWidget();
  }, [widgetId, widget?.id, navigate]);

  useEffect(() => {
    if (!widget) return;
    const routing = widget.routing || defaultWidget.routing;
    const aiEnabled =
      routing?.firstResponder !== "human" && routing?.aiState && routing.aiState !== "off";

    if (aiEnabled) {
      if (widget.content.welcomeMessage?.toLowerCase().includes("professional")) {
        setGreetingTone("professional");
      } else if (widget.content.welcomeMessage?.toLowerCase().includes("minimal")) {
        setGreetingTone("minimal");
      } else {
        setGreetingTone("friendly");
      }
    }
  }, [widget]);

  useEffect(() => {
    if (!widget) return;

    const allowedOrigin =
      widget.security?.allowedOrigins?.find(origin => origin.startsWith("http")) ||
      widget.allowedOrigins?.find(origin => origin.startsWith("http")) ||
      "";
    const storedUrl = widget.connectedUrl || allowedOrigin || "";
    const storedDomain = widget.connectedDomain || getDomainFromUrl(storedUrl);
    const hasConnection = Boolean(storedUrl || storedDomain);

    if (hasConnection) {
      if (!websiteUrl) {
        setWebsiteUrl(storedUrl || (storedDomain ? `https://${storedDomain}` : ""));
      }
      if (!verifiedDomain && storedDomain) {
        setVerifiedDomain(storedDomain);
      }
      if (verificationStatus !== "verified") {
        setVerificationStatus("verified");
      }
    }

    if (!brandLogoUrl && !uploadedLogoUrl && widget.content?.hostPhoto) {
      setBrandLogoUrl(widget.content.hostPhoto);
    }
  }, [widget, websiteUrl, verifiedDomain, verificationStatus, brandLogoUrl, uploadedLogoUrl]);

  useEffect(() => {
    if (!widget || !widget.id) return;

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
        await persistWidget(widget);
      } catch (error) {
        console.error("Failed to save widget:", error);
        toast({
          type: "error",
          title: "Save failed",
          description: "We couldn't save your widget changes."
        });
      } finally {
        setIsSaving(false);
      }
    }, 800);

    return () => {
      if (saveTimeoutRef.current) {
        window.clearTimeout(saveTimeoutRef.current);
      }
    };
  }, [widget]);

  const handleManualSave = async () => {
    if (!widget) return;
    try {
      setIsSaving(true);
      await persistWidget(widget);
    } catch (error) {
      console.error("Failed to save widget:", error);
      toast({
        type: "error",
        title: "Save failed",
        description: "We couldn't save your widget changes."
      });
    } finally {
      setIsSaving(false);
    }
  };

  const updateWidget = (updater: (current: Widget) => Widget) => {
    setWidget(current => (current ? updater(current) : current));
  };

  const updateDesign = (updates: Partial<Widget["design"]>) => {
    updateWidget(current => ({
      ...current,
      design: {
        ...current.design,
        ...updates
      },
      updatedAt: new Date()
    }));
  };

  const updateContent = (updates: Partial<Widget["content"]>) => {
    updateWidget(current => ({
      ...current,
      content: {
        ...current.content,
        ...updates
      },
      updatedAt: new Date()
    }));
  };

  const updateBehavior = (updates: Partial<Widget["behavior"]>) => {
    updateWidget(current => ({
      ...current,
      behavior: {
        ...current.behavior,
        ...updates
      },
      updatedAt: new Date()
    }));
  };

  const updateVisibility = (updates: Partial<Widget["visibility"]>) => {
    updateWidget(current => ({
      ...current,
      visibility: {
        showAllPages: true,
        showContains: [],
        hideContains: [],
        ...current.visibility,
        ...updates
      },
      updatedAt: new Date()
    }));
  };

  const updateLauncher = (updates: Partial<NonNullable<Widget["design"]["launcher"]>>) => {
    updateWidget(current => ({
      ...current,
      design: {
        ...current.design,
        launcher: {
          size: current.design.launcher?.size || 64,
          shape: current.design.launcher?.shape || "rounded-square",
          useGradient: current.design.launcher?.useGradient || false,
          pulseAnimation: current.design.launcher?.pulseAnimation || false,
          ...updates
        }
      },
      updatedAt: new Date()
    }));
  };

  const routing = widget?.routing ?? defaultWidget.routing;
  const aiEnabled =
    routing?.firstResponder !== "human" &&
    routing?.aiState !== undefined &&
    routing.aiState !== "off";

  const proactiveMode: ProactiveMode = useMemo(() => {
    if (!widget) return "after-5s";
    if (widget.behavior.trigger === "scroll") return "scroll";
    if (widget.behavior.delay >= 5) return "after-5s";
    return "off";
  }, [widget]);

  const escalationRule: EscalationRule =
    widget?.behavior.escalationRule || widget?.integration.escalationRule || "human";

  const visibility = widget?.visibility || {
    showAllPages: true,
    showContains: [],
    hideContains: []
  };
  const configuredAllowedOrigins = useMemo(() => {
    const candidates = [
      ...(widget?.security?.allowedOrigins || []),
      ...(widget?.allowedOrigins || [])
    ];
    return Array.from(
      new Set(
        candidates
          .filter((origin): origin is string => typeof origin === "string")
          .map(origin => origin.trim())
          .filter(origin => isValidAllowedOrigin(origin))
      )
    );
  }, [widget]);
  const hasConfiguredAllowedOrigins = configuredAllowedOrigins.length > 0;

  const colorSuggestions = (brandPreset?.palette || []).slice(0, 4);
  const brandReady = verificationStatus === "verified" && Boolean(brandPreset && verifiedDomain);
  const fetchBrandData = async (domain: string, apiKey: string) => {
    try {
      const response = await fetch(`https://api.brandfetch.io/v2/brands/${domain}`, {
        headers: {
          Authorization: `Bearer ${apiKey}`
        }
      });
      if (!response.ok) {
        return null;
      }
      const data = await response.json();
      return {
        logoUrl: data.logos?.[0]?.formats?.[0]?.src || "",
        colors: (data.colors as Array<{ hex: string }>) || [],
        fonts: (data.fonts as Array<{ family: string }>) || []
      };
    } catch (err) {
      console.error("Failed to fetch brand data:", err);
      return null;
    }
  };
  const previewTheme = widget?.design.theme === "dark" ? "dark" : "light";
  const previewDomain = verifiedDomain || getDomainFromUrl(websiteUrl) || "preview.adealo.com";
  const showPreviewPath = visibility.showContains?.[0] || "/pricing";
  const hidePreviewPath = visibility.hideContains?.[0] || "/blog";
  const greetingToneOptions: Array<{
    value: GreetingTone;
    label: string;
    example: string;
  }> = [
    {
      value: "friendly",
      label: "Friendly",
      example: "Hey there! How can I help today?"
    },
    {
      value: "professional",
      label: "Professional",
      example: "Hello. How can I assist you today?"
    },
    {
      value: "minimal",
      label: "Minimal",
      example: "Hi. How can I help?"
    }
  ];
  const proactiveOptions: Array<{
    value: ProactiveMode;
    label: string;
    description: string;
  }> = [
    {
      value: "off",
      label: "Off",
      description: "Only open when clicked."
    },
    {
      value: "after-5s",
      label: "After 5s",
      description: "Greet after a short delay."
    },
    {
      value: "scroll",
      label: "On scroll",
      description: "Trigger on intent."
    }
  ];

  const isConnected = verificationStatus === "verified" && hasConfiguredAllowedOrigins;
  const canStyle = hasConfiguredAllowedOrigins;
  const canBehavior = canStyle;
  const canInstall = canBehavior;
  const targetingActive =
    !visibility.showAllPages ||
    (visibility.showContains?.length ?? 0) > 0 ||
    (visibility.hideContains?.length ?? 0) > 0;
  const styleComplete =
    styleManuallyCompleted ||
    brandApplied ||
    (widget?.design.primaryColor ?? defaultWidget.design.primaryColor) !==
      defaultWidget.design.primaryColor;
  const behaviorComplete =
    targetingActive || proactiveMode !== "off" || escalationRule !== "human";
  const installComplete = installStatus === "verified";
  const connectComplete = Boolean(
    hasConfiguredAllowedOrigins && (websiteUrl || verifiedDomain || widget?.connectedDomain)
  );
  const totalSteps = 4;
  const completedSteps = [
    connectComplete,
    styleComplete,
    behaviorComplete,
    installComplete
  ].filter(Boolean).length;
  const tasksRemaining = totalSteps - completedSteps;
  const progressPercent = Math.round((completedSteps / totalSteps) * 100);
  const testInstallUrl =
    websiteUrl || (verifiedDomain ? `https://${verifiedDomain}` : "");
  const previewFrameClass =
    previewDevice === "mobile" ? "w-[360px]" : "w-full max-w-[520px]";
  const previewBodyClass = "h-[min(900px,82vh)] w-full";
  const previewWidgetId = "NLrbZRloyfO6VXPHXxae";
  const previewWidget = widget ? { ...widget, id: previewWidgetId } : null;
  const installWidgetId = widget?.id ?? widgetId ?? "";
  const installScript = installWidgetId
    ? `<script src="https://adealo.com/dist/widget.js" data-widget-id="${installWidgetId}" async></script>`
    : "";

  const installSnippets: Record<InstallVariant, string> = {
    script: installScript,
    react: installScript,
    next: installScript,
    webflow: installScript
  };

  const handleCopyInstall = async () => {
    if (!installWidgetId || !installSnippets[installVariant]) {
      toast({
        type: "error",
        title: "Missing widget",
        description: "We couldn't find a widget to install."
      });
      return;
    }

    try {
      await navigator.clipboard.writeText(installSnippets[installVariant]);
      setScriptCopied(true);
      toast({
        type: "success",
        title: "Install code copied",
        description: "Paste it before the closing body tag."
      });
    } catch (error) {
      console.error("Failed to copy widget script:", error);
      toast({
        type: "error",
        title: "Copy failed",
        description: "Please copy the script manually."
      });
    }
  };

  const handleEmailInstall = async () => {
    const recipient = devEmail.trim();
    if (!recipient) {
      toast({
        type: "error",
        title: "Add a recipient",
        description: "Enter the developer email before sending."
      });
      return;
    }
    if (!installWidgetId) {
      toast({
        type: "error",
        title: "Missing widget",
        description: "We couldn't find a widget to install."
      });
      return;
    }

    setEmailSending(true);
    try {
      await sendInstallEmail({ widgetId: installWidgetId, toEmail: recipient });
      toast({
        type: "success",
        title: "Email sent",
        description: "We sent the install snippet to your developer."
      });
    } catch (error) {
      console.error("Failed to send install email:", error);
      toast({
        type: "error",
        title: "Send failed",
        description: "We couldn't send the email. Please try again."
      });
    } finally {
      setEmailSending(false);
    }
  };

  const handleLogoUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setUploadedLogoUrl(url);
    updateContent({
      hostPhoto: url
    });
  };

  const handleVerify = async () => {
    setVerificationError(null);
    setBrandLogoUrl("");
    setUploadedLogoUrl(null);
    setBrandPreset(null);

    const normalizedUrl = normalizeUrl(websiteUrl);
    if (!normalizedUrl) {
      setVerificationError("Please enter a website URL.");
      return;
    }

    const domain = getDomainFromUrl(normalizedUrl);
    if (!domain) {
      setVerificationError("Please enter a valid website URL.");
      return;
    }

    const apiKey = import.meta.env.VITE_BRANDFETCH_API_KEY;
    if (!apiKey) {
      setVerificationError("Brandfetch API key is not configured.");
      return;
    }

    setVerificationStatus("verifying");
    await new Promise(resolve => setTimeout(resolve, 700));

    const brandData = await fetchBrandData(domain, apiKey);
    if (brandData) {
      setBrandLogoUrl(brandData.logoUrl);
      const preset = buildBrandPreset(domain, brandData);
      if (preset) {
        setBrandPreset(preset);
      } else {
        setVerificationError("Brandfetch did not return brand colors.");
      }
    } else {
      setVerificationError("Unable to fetch brand data from Brandfetch.");
    }

    setVerifiedDomain(domain);
    setVerificationStatus("verified");
    setWebsiteUrl(normalizedUrl);
    setStep("style");
    updateWidget(current => {
      if (!current) return current;
      const currentName = current.name?.trim() ?? "";
      const autoBase = domain.split(".")[0] || domain;
      const shouldAutoName =
        !currentName || currentName.toLowerCase().startsWith("widget ");
      const nextAllowedOrigins = Array.from(
        new Set([
          ...(current.security?.allowedOrigins || current.allowedOrigins || []),
          ...buildAllowedOriginsForUrl(normalizedUrl)
        ])
      );
      return {
        ...current,
        name: shouldAutoName ? autoBase : current.name,
        connectedUrl: normalizedUrl,
        connectedDomain: domain,
        allowedOrigins: nextAllowedOrigins,
        security: {
          ...(current.security || {}),
          allowedOrigins: nextAllowedOrigins
        },
        updatedAt: new Date()
      };
    });
    setBrandApplied(false);
  };

  const handleApplyBrand = () => {
    if (!brandPreset || !verifiedDomain) return;

    const companyName = formatCompanyName(verifiedDomain);

    updateWidget(current => ({
      ...current,
      name: companyName || current.name,
      design: {
        ...current.design,
        primaryColor: brandPreset.primary,
        secondaryColor: brandPreset.secondary,
        backgroundColor: brandPreset.background,
        textColor: brandPreset.text,
        hoverColor: brandPreset.hover,
        fontFamily: brandPreset.font
      },
      content: {
        ...current.content,
        title: companyName ? `Chat with ${companyName}` : current.content.title,
        hostPhoto: uploadedLogoUrl || brandLogoUrl || current.content.hostPhoto
      },
      updatedAt: new Date()
    }));

    setBrandApplied(true);
    toast({
      type: "success",
      title: "Brand applied",
      description: "Colors and logo were added to your widget."
    });
  };

  const handleGreetingToneChange = (tone: GreetingTone) => {
    setGreetingTone(tone);
    const messageByTone: Record<GreetingTone, string> = {
      friendly: "Hey! I am here to help. What can I do for you?",
      professional: "Hello. How can I assist you today?",
      minimal: "Hi. How can I help?"
    };

    updateContent({
      welcomeMessage: messageByTone[tone],
      greeting: messageByTone[tone]
    });
  };

  const handleProactiveModeChange = (mode: ProactiveMode) => {
    if (mode === "after-5s") {
      updateBehavior({ trigger: "time", delay: 5 });
    } else if (mode === "scroll") {
      updateBehavior({ trigger: "scroll", delay: 0, scrollPercentage: 35 });
    } else {
      updateBehavior({ trigger: "time", delay: 0 });
    }
  };

  const handleEscalationChange = (value: EscalationRule) => {
    updateBehavior({ escalationRule: value });
    updateWidget(current => ({
      ...current,
      integration: {
        ...current.integration,
        escalationRule: value
      },
      updatedAt: new Date()
    }));
  };

  const formatLastSeen = (value: Date | null) => {
    if (!value) return "Not detected yet";
    const diffMs = Date.now() - value.getTime();
    const minutes = Math.floor(diffMs / 60000);
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  };

  const handleCheckInstall = () => {
    if (installLocked) return;
    setInstallStatus("checking");
    window.setTimeout(() => {
      if (installLastSeenAt) {
        setInstallStatus("verified");
        return;
      }
      setInstallStatus("not_detected");
    }, 900);
  };

  const handleTestPing = () => {
    if (installLocked) return;
    setInstallStatus("checking");
    window.setTimeout(() => {
      const now = new Date();
      setInstallLastSeenAt(now);
      setInstallStatus("verified");
      if (gateTeamId) {
        void updateTeam(gateTeamId, {
          installStatus: "installed",
          installDomain: verifiedDomain || undefined
        });
      }
      toast({
        type: "success",
        title: "Install detected",
        description: "We received a test ping from your site."
      });
    }, 900);
  };

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;

    let isMounted = true;
    const loadGateProfile = async () => {
      try {
        const team = await getCurrentUserTeam(user.uid);
        if (!isMounted) return;

        if (team?.companyName) {
          setGateCompanyName(team.companyName);
        } else if (user.displayName) {
          const firstName = user.displayName.split(" ")[0] || user.displayName;
          setGateCompanyName(`${firstName}'s Workspace`);
        } else if (user.email) {
          const prefix = user.email.split("@")[0];
          if (prefix) setGateCompanyName(`${prefix}'s Workspace`);
        }
        if (team?.companySize) {
          setGateCompanySize(team.companySize);
        }
        if (team?.teamSize) {
          setGateTeamSize(team.teamSize);
        }
        if (team?.planType === "assist_automate" || team?.planType === "team_support") {
          setGatePlanType(team.planType);
        }
        setGateTeamId(team?.id || null);
      } catch (error) {
        console.error("Failed to load gate profile:", error);
      }
    };

    void loadGateProfile();
    return () => {
      isMounted = false;
    };
  }, []);

  const isPasswordUser = Boolean(
    auth.currentUser?.providerData?.some(provider => provider.providerId === "password")
  );
  const needsVerification = isPasswordUser && !auth.currentUser?.emailVerified;

  const handleStepChange = (nextStep: BuilderStep) => {
    if (step === "style" && (nextStep === "behavior" || nextStep === "install")) {
      setStyleManuallyCompleted(true);
    }
    setStep(nextStep);
  };

  const handlePreviewScenarioChange = (scenario: "lead" | "support" | "handoff") => {
    setPreviewScenario(scenario);
    if (previewInteractionRecorded || !gateTeamId) return;
    setPreviewInteractionRecorded(true);
    void updateTeam(gateTeamId, {
      firstPreviewConversationAt: serverTimestamp()
    });
  };

  const handleGateSubmit = async () => {
    setGateError(null);

    const companyName = gateCompanyName.trim();
    if (!companyName) {
      setGateError("Please enter your company name.");
      return;
    }

    if (needsVerification) {
      setGateError("Please verify your email before installing the widget.");
      return;
    }

    if (!hasConfiguredAllowedOrigins) {
      setStep("connect");
      setGateError("Add and verify at least one allowed domain before going live.");
      return;
    }

    const user = auth.currentUser;
    if (!user) {
      setGateError("You must be signed in to continue.");
      return;
    }
    if (!gateTeamId) {
      setGateError("We couldn't find your workspace. Please refresh and try again.");
      return;
    }

    setGateLoading(true);
    try {
      await updateTeam(gateTeamId, {
        companyName,
        companySize: gateCompanySize || undefined,
        teamSize: gateTeamSize || undefined,
        trialGateTriggeredAt: serverTimestamp()
      });

      const trialStartTrigger = installStatus === "verified" ? "install_detected" : "published";
      await createTrialSubscription({
        planType: gatePlanType,
        trialStartTrigger,
        widgetId: widget?.id
      });

      setGateOpen(false);
      if (widget?.id) {
        navigate(`/widget/${widget.id}/coverage`);
      } else {
        navigate("/widget");
      }
      toast({
        title: "Trial started",
        description: "Set your routing and coverage next."
      });
    } catch (error) {
      console.error("Failed to update gate profile:", error);
      setGateError("Something went wrong. Please try again.");
    } finally {
      setGateLoading(false);
    }
  };

  const handleGateResendVerification = async () => {
    const user = auth.currentUser;
    if (!user) return;
    setGateEmailSending(true);
    try {
      await sendEmailVerification(user);
      toast({
        title: "Verification sent",
        description: "Check your inbox to verify your email."
      });
    } catch (error) {
      console.error("Failed to send verification:", error);
      toast({
        type: "error",
        title: "Unable to send verification",
        description: "Please try again in a moment."
      });
    } finally {
      setGateEmailSending(false);
    }
  };

  if (loading && !widget) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <Spinner className="h-8 w-8 mx-auto mb-4" />
          <p className="text-muted-foreground">
            {widgetId ? "Loading widget..." : "Preparing new widget..."}
          </p>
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

  const styleLocked = !canStyle;
  const behaviorLocked = !canBehavior;
  const installLocked = !canInstall;
  const coverageLocked = !widget.id;
  const builderTabs: Array<{
    id: BuilderStep;
    label: string;
    description: string;
    icon: typeof Globe;
    locked?: boolean;
  }> = [
    {
      id: "connect",
      label: "Connect",
      description: "Domain, brand, basics",
      icon: Globe
    },
    {
      id: "style",
      label: "Customization",
      description: "Theme, colors, layout",
      icon: Paintbrush,
      locked: styleLocked
    },
    {
      id: "behavior",
      label: "Behavior",
      description: "Targeting and routing",
      icon: ShieldCheck,
      locked: behaviorLocked
    },
    {
      id: "install",
      label: "Installation",
      description: "Embed and verify",
      icon: Code,
      locked: installLocked
    }
  ];

  return (
    <div
      className="settings-shell relative flex h-screen overflow-hidden bg-background text-foreground"
      style={{ fontFamily: fontStack }}
    >
      <div className="pointer-events-none absolute inset-0 bg-transparent" />
      <div className="relative z-10 m-2 flex h-[calc(100vh-16px)] w-[calc(100%-16px)] overflow-hidden rounded-2xl border border-border bg-card shadow-[0_20px_60px_-40px_rgba(2,6,23,0.9)]">
        <aside className="w-64 max-w-[260px] shrink-0 border-r border-border bg-transparent">
          <div className="flex h-full flex-col">
            <div className="border-b border-border px-4 py-4">
              <p className="text-lg font-semibold text-foreground">Widget Builder</p>
              <p className="text-xs text-muted-foreground">
                {widget.connectedDomain || "New widget"}
              </p>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-4">
              <div className="space-y-6">
                <div className="space-y-2">
                  <div className="px-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500/70">
                    Build
                  </div>
                  <div className="space-y-1">
                    {builderTabs.map(tab => {
                      const Icon = tab.icon;
                      const isActive = step === tab.id;
                      const isLocked = Boolean(tab.locked);
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => !isLocked && handleStepChange(tab.id)}
                          disabled={isLocked}
                          data-active={isActive}
                          className={`settings-nav-button group w-full rounded-2xl border border-transparent px-3 py-2 text-left transition ${
                            isActive
                              ? "bg-[#151a24] text-white"
                              : "text-slate-400 hover:bg-[#111623] hover:text-white"
                          } ${isLocked ? "cursor-not-allowed opacity-60" : ""}`}
                        >
                          <div className="flex items-start gap-3">
                            <span
                              className={`flex h-8 w-8 items-center justify-center rounded-lg border border-transparent ${
                                isActive
                                  ? "bg-[#1a2030] text-slate-200"
                                  : "text-slate-500 group-hover:text-slate-200"
                              }`}
                            >
                              <Icon className="h-4 w-4" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-200">
                                {tab.label}
                              </p>
                              <p className="text-xs text-slate-500">
                                {tab.description}
                              </p>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="px-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500/70">
                    Manage
                  </div>
                  <button
                    type="button"
                    disabled={coverageLocked}
                    onClick={() =>
                      !coverageLocked && navigate(`/widget/${widget.id}/coverage`)
                    }
                    className={`settings-nav-button group w-full rounded-2xl border border-transparent px-3 py-2 text-left transition ${
                      coverageLocked
                        ? "cursor-not-allowed opacity-60 text-slate-500"
                        : "text-slate-400 hover:bg-[#111623] hover:text-white"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-slate-500 group-hover:text-slate-200">
                        <LayoutGrid className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-200">
                          Coverage & routing
                        </p>
                        <p className="text-xs text-slate-500">
                          Hours, handoff, AI modes
                        </p>
                      </div>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </aside>

        <main className="flex-1 overflow-y-auto">
          <div className="px-6 py-6 lg:px-10">
            <div className="mx-auto w-full max-w-[1200px]">
              <div className="mb-4 flex justify-end">
                <Button onClick={handleManualSave} isLoading={isSaving}>
                  Save changes
                </Button>
              </div>
              <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
                <div className="space-y-6">
                  <div className="space-y-4">
                    {step === "connect" && (
                <Card>
                  <CardHeader className="border-b">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 rounded-md bg-muted p-2">
                        <Globe className="h-4 w-4 text-muted-foreground" />
                      </div>
                      <div>
                        <CardTitle className="text-base">Connect</CardTitle>
                        <p className="text-xs text-muted-foreground">
                          We will pull logo + colors.
                        </p>
                      </div>
                    </div>
                    <CardAction>
                      {hasConfiguredAllowedOrigins && (
                        <Badge variant="outline" className="text-xs">
                          Allowed
                        </Badge>
                      )}
                    </CardAction>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="widget-name">Widget name</Label>
                      <Input
                        id="widget-name"
                        value={widget.name ?? ""}
                        onChange={event =>
                          updateWidget(current => ({
                            ...current,
                            name: event.target.value,
                            updatedAt: new Date()
                          }))
                        }
                        placeholder="Untitled widget"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="website-url">Website URL</Label>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Input
                          id="website-url"
                          type="url"
                          placeholder="https://yourcompany.com"
                          value={websiteUrl}
                          onChange={event => setWebsiteUrl(event.target.value)}
                        />
                        <Button
                          onClick={handleVerify}
                          isLoading={verificationStatus === "verifying"}
                          disabled={verificationStatus === "verifying"}
                        >
                          Add domain
                        </Button>
                      </div>
                      {verificationError && (
                        <p className="text-xs text-destructive">{verificationError}</p>
                      )}
                      {!hasConfiguredAllowedOrigins && (
                        <p className="text-xs text-amber-700">
                          You must add and verify a website domain to continue.
                        </p>
                      )}
                      {hasConfiguredAllowedOrigins && (
                        <p className="text-xs text-muted-foreground">
                          Allowed origins: {configuredAllowedOrigins.slice(0, 2).join(", ")}
                          {configuredAllowedOrigins.length > 2
                            ? ` +${configuredAllowedOrigins.length - 2} more`
                            : ""}
                        </p>
                      )}
                    </div>

                    {verificationStatus === "verified" ? (
                      <div className="rounded-lg border bg-muted/40 p-3 space-y-3">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 overflow-hidden rounded-full border bg-background">
                            {brandLogoUrl ? (
                              <img
                                src={brandLogoUrl}
                                alt={`${verifiedDomain} logo`}
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <Globe className="h-4 w-4 text-muted-foreground" />
                              </div>
                            )}
                          </div>
                          <div className="flex-1">
                            <div className="flex items-center gap-2">
                              <Badge variant="secondary" className="text-xs">
                                {verifiedDomain}
                              </Badge>
                              <span className="text-xs text-muted-foreground">
                                Detected domain
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex items-center gap-1">
                            {colorSuggestions.map(color => (
                              <div
                                key={color}
                                className="h-6 w-6 rounded-full border border-muted"
                                style={{ backgroundColor: color }}
                                aria-hidden="true"
                              />
                            ))}
                          </div>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={handleApplyBrand}
                            disabled={!brandReady || brandApplied}
                          >
                            {brandApplied ? "Brand applied" : "Apply brand"}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
                        Add a URL to detect your logo and colors.
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              {step === "style" && (
                <Card>
                  <CardHeader className="border-b">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 rounded-md bg-muted p-2">
                        <Paintbrush className="h-4 w-4 text-muted-foreground" />
                      </div>
                      <div>
                        <CardTitle className="text-base">Style</CardTitle>
                      </div>
                    </div>
                    <CardAction>
                      <Button
                        size="sm"
                        disabled={styleLocked}
                        onClick={() => handleStepChange("behavior")}
                      >
                        Continue to Behavior
                      </Button>
                    </CardAction>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    {styleLocked && (
                      <div className="rounded-lg border border-dashed bg-muted/40 p-3 text-xs text-muted-foreground">
                        Connect your website to unlock styling.
                      </div>
                    )}
                    {!styleLocked && (
                      <div className="rounded-lg border bg-muted/40 p-3 space-y-3">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 overflow-hidden rounded-full border bg-background">
                            {uploadedLogoUrl || brandLogoUrl ? (
                              <img
                                src={uploadedLogoUrl || brandLogoUrl}
                                alt={`${verifiedDomain} logo`}
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <Globe className="h-4 w-4 text-muted-foreground" />
                              </div>
                            )}
                          </div>
                          <div className="flex-1">
                            <div className="flex items-center gap-2">
                              <Badge variant="secondary" className="text-xs">
                                {verifiedDomain || "yourdomain.com"}
                              </Badge>
                              <span className="text-xs text-muted-foreground">
                                Detected domain
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex items-center gap-1">
                            {colorSuggestions.map(color => (
                              <div
                                key={color}
                                className="h-6 w-6 rounded-full border border-muted"
                                style={{ backgroundColor: color }}
                                aria-hidden="true"
                              />
                            ))}
                          </div>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={handleApplyBrand}
                            disabled={!brandReady || brandApplied}
                          >
                            {brandApplied ? "Brand applied" : "Apply brand"}
                          </Button>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="brand-logo-upload">Upload a new logo</Label>
                          <input
                            id="brand-logo-upload"
                            type="file"
                            accept="image/*"
                            onChange={handleLogoUpload}
                            className="w-full rounded-md border border-muted/60 bg-background px-3 py-2 text-sm"
                          />
                        </div>
                      </div>
                    )}

                    <div className="space-y-2">
                      <Label>Primary color</Label>
                      <div className="flex items-center gap-3">
                        <Input
                          type="color"
                          value={widget.design.primaryColor}
                          onChange={event =>
                            updateDesign({ primaryColor: event.target.value })
                          }
                          className="h-10 w-14 p-1"
                          disabled={styleLocked}
                        />
                        <Input
                          value={widget.design.primaryColor}
                          onChange={event =>
                            updateDesign({ primaryColor: event.target.value })
                          }
                          disabled={styleLocked}
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {colorSuggestions.map(color => (
                          <button
                            key={color}
                            type="button"
                            className="h-7 w-7 rounded-full border border-muted shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
                            style={{ backgroundColor: color }}
                            onClick={() => updateDesign({ primaryColor: color })}
                            aria-label={`Use ${color} as primary color`}
                            disabled={styleLocked}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="grid gap-4">
                      <div className="space-y-2">
                        <Label>Widget position</Label>
                        <Select
                          value={widget.design.position}
                          onValueChange={value => updateDesign({ position: value })}
                          disabled={styleLocked}
                        >
                          <SelectTrigger className="w-full" disabled={styleLocked}>
                            <SelectValue placeholder="Choose position" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="bottom-right">Bottom right</SelectItem>
                            <SelectItem value="bottom-left">Bottom left</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-2">
                        <Label>Shape</Label>
                        <Select
                          value={widget.design.launcher?.shape || "rounded-square"}
                          onValueChange={value =>
                            updateLauncher({
                              shape: value as "circle" | "rounded-square"
                            })
                          }
                          disabled={styleLocked}
                        >
                          <SelectTrigger className="w-full" disabled={styleLocked}>
                            <SelectValue placeholder="Choose shape" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="circle">Rounded</SelectItem>
                            <SelectItem value="rounded-square">Soft square</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-2">
                        <Label>Theme</Label>
                        <Select
                          value={widget.design.theme}
                          onValueChange={value => updateDesign({ theme: value })}
                          disabled={styleLocked}
                        >
                          <SelectTrigger className="w-full" disabled={styleLocked}>
                            <SelectValue placeholder="Choose theme" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="auto">Auto</SelectItem>
                            <SelectItem value="light">Light</SelectItem>
                            <SelectItem value="dark">Dark</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
                      <CollapsibleTrigger
                        className="text-xs font-medium text-muted-foreground"
                        disabled={styleLocked}
                      >
                        Advanced options
                      </CollapsibleTrigger>
                      <CollapsibleContent className="pt-3">
                        <div className="rounded-lg bg-muted/30 p-3 space-y-4">
                          <div className="space-y-2">
                            <Label>Background color</Label>
                            <div className="flex items-center gap-3">
                              <Input
                                type="color"
                                value={widget.design.backgroundColor || "#F9FAFB"}
                                onChange={event =>
                                  updateDesign({ backgroundColor: event.target.value })
                                }
                                className="h-10 w-14 p-1"
                                disabled={styleLocked}
                              />
                              <Input
                                value={widget.design.backgroundColor || "#F9FAFB"}
                                onChange={event =>
                                  updateDesign({ backgroundColor: event.target.value })
                                }
                                disabled={styleLocked}
                              />
                            </div>
                          </div>

                          <div className="space-y-2">
                            <Label>Text color</Label>
                            <div className="flex items-center gap-3">
                              <Input
                                type="color"
                                value={widget.design.textColor || "#1F2A44"}
                                onChange={event =>
                                  updateDesign({ textColor: event.target.value })
                                }
                                className="h-10 w-14 p-1"
                                disabled={styleLocked}
                              />
                              <Input
                                value={widget.design.textColor || "#1F2A44"}
                                onChange={event =>
                                  updateDesign({ textColor: event.target.value })
                                }
                                disabled={styleLocked}
                              />
                            </div>
                          </div>

                          <div className="space-y-2">
                            <Label>Button hover color</Label>
                            <div className="flex items-center gap-3">
                              <Input
                                type="color"
                                value={widget.design.hoverColor || widget.design.secondaryColor}
                                onChange={event =>
                                  updateDesign({ hoverColor: event.target.value })
                                }
                                className="h-10 w-14 p-1"
                                disabled={styleLocked}
                              />
                              <Input
                                value={widget.design.hoverColor || widget.design.secondaryColor}
                                onChange={event =>
                                  updateDesign({ hoverColor: event.target.value })
                                }
                                disabled={styleLocked}
                              />
                            </div>
                          </div>
                        </div>
                      </CollapsibleContent>
                    </Collapsible>
                  </CardContent>
                </Card>
              )}

              {step === "behavior" && (
                <Card>
                  <CardHeader className="border-b">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 rounded-md bg-muted p-2">
                        <ShieldCheck className="h-4 w-4 text-muted-foreground" />
                      </div>
                      <div>
                        <CardTitle className="text-base">Behavior</CardTitle>
                      </div>
                    </div>
                    <CardAction>
                      <Button
                        size="sm"
                        disabled={behaviorLocked}
                        onClick={() => handleStepChange("install")}
                      >
                        Continue to Install
                      </Button>
                    </CardAction>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    {behaviorLocked && (
                      <div className="rounded-lg border border-dashed bg-muted/40 p-3 text-xs text-muted-foreground">
                        Connect your website to unlock behavior controls.
                      </div>
                    )}

                    <div className="space-y-2">
                      <Label>Proactive</Label>
                      <div className="grid gap-2 md:grid-cols-3">
                        {proactiveOptions.map(option => {
                          const selected = proactiveMode === option.value;
                          return (
                            <button
                              key={option.value}
                              type="button"
                              onClick={() => handleProactiveModeChange(option.value)}
                              disabled={behaviorLocked}
                              className={`rounded-lg border p-3 text-left transition ${
                                selected
                                  ? "border-primary/60 bg-primary/5"
                                  : "hover:border-muted-foreground/40"
                              } ${behaviorLocked ? "cursor-not-allowed opacity-60" : ""}`}
                            >
                              <div className="text-sm font-medium">{option.label}</div>
                              <div className="text-xs text-muted-foreground mt-1">
                                {option.description}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label>Escalation</Label>
                      <Select
                        value={escalationRule}
                        onValueChange={value =>
                          handleEscalationChange(value as EscalationRule)
                        }
                        disabled={behaviorLocked}
                      >
                        <SelectTrigger className="w-full" disabled={behaviorLocked}>
                          <SelectValue placeholder="Choose rule" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="human">Escalate to human on request</SelectItem>
                          <SelectItem value="demo">Book demo automatically</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <Separator />

                    <div className="space-y-3">
                      <Label>Targeting</Label>
                      <div className="flex items-center gap-2">
                        <Checkbox
                          checked={visibility.showAllPages}
                          onCheckedChange={checked =>
                            updateVisibility({ showAllPages: checked })
                          }
                          disabled={behaviorLocked}
                        />
                        <span className="text-sm">Show on all pages</span>
                      </div>
                      <div className="space-y-2">
                        <Label>Only specific pages (URL contains)</Label>
                        <Input
                          value={visibility.showContains?.join(", ") || ""}
                          onChange={event =>
                            updateVisibility({
                              showContains: event.target.value
                                .split(",")
                                .map(value => value.trim())
                                .filter(Boolean)
                            })
                          }
                          placeholder="/pricing, /docs"
                          disabled={visibility.showAllPages || behaviorLocked}
                        />
                      </div>
                    </div>

                    {targetingActive && !behaviorLocked && (
                      <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
                        {visibility.showAllPages ? (
                          <div>Matches: all pages</div>
                        ) : (
                          <div>Matches: https://{previewDomain}{showPreviewPath}</div>
                        )}
                        <div>Does not match: {hidePreviewPath}</div>
                      </div>
                    )}

                    <div className="space-y-2">
                      <Label>Exclude</Label>
                      <div className="grid gap-2">
                        {["/checkout", "/login"].map(path => {
                          const selected = visibility.hideContains?.includes(path) || false;
                          return (
                            <div key={path} className="flex items-center gap-2">
                              <Checkbox
                                checked={selected}
                                onCheckedChange={checked => {
                                  const next = new Set(visibility.hideContains || []);
                                  if (checked) {
                                    next.add(path);
                                  } else {
                                    next.delete(path);
                                  }
                                  updateVisibility({ hideContains: Array.from(next) });
                                }}
                                disabled={behaviorLocked}
                              />
                              <span className="text-sm">{path}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <Collapsible
                      open={behaviorAdvancedOpen}
                      onOpenChange={setBehaviorAdvancedOpen}
                    >
                      <CollapsibleTrigger
                        className="text-xs font-medium text-muted-foreground"
                        disabled={behaviorLocked}
                      >
                        Advanced options
                      </CollapsibleTrigger>
                      <CollapsibleContent className="pt-3">
                        <div className="rounded-lg bg-muted/30 p-3 space-y-4">
                          {aiEnabled ? (
                            <div className="space-y-2">
                              <Label>Greeting tone</Label>
                              <div className="grid gap-2 md:grid-cols-3">
                                {greetingToneOptions.map(option => {
                                  const selected = greetingTone === option.value;
                                  return (
                                    <button
                                      key={option.value}
                                      type="button"
                                      onClick={() => handleGreetingToneChange(option.value)}
                                      disabled={behaviorLocked}
                                      className={`rounded-lg border p-3 text-left transition ${
                                        selected
                                          ? "border-primary/60 bg-primary/5"
                                          : "hover:border-muted-foreground/40"
                                      } ${
                                        behaviorLocked ? "cursor-not-allowed opacity-60" : ""
                                      }`}
                                    >
                                      <div className="text-sm font-medium">{option.label}</div>
                                      <div className="text-xs text-muted-foreground mt-1">
                                        {option.example}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="space-y-2">
                                <Label>Greeting message</Label>
                                <Textarea
                                  value={widget.content.greeting}
                                  onChange={event =>
                                    updateContent({
                                      greeting: event.target.value,
                                      welcomeMessage: event.target.value
                                    })
                                  }
                                  rows={3}
                                  disabled={behaviorLocked}
                                />
                              </div>
                              <div className="space-y-2">
                                <Label>Quick replies</Label>
                                <div className="grid gap-2">
                                  {[
                                    { label: "Sales", value: "Sales" },
                                    { label: "Support", value: "Support" }
                                  ].map(option => {
                                    const selected =
                                      widget.content.quickResponses?.includes(option.value) ||
                                      false;
                                    return (
                                      <div key={option.value} className="flex items-center gap-2">
                                        <Checkbox
                                          checked={selected}
                                          onCheckedChange={checked => {
                                            const next = new Set(
                                              widget.content.quickResponses || []
                                            );
                                            if (checked) {
                                              next.add(option.value);
                                            } else {
                                              next.delete(option.value);
                                            }
                                            updateContent({ quickResponses: Array.from(next) });
                                          }}
                                          disabled={behaviorLocked}
                                        />
                                        <span className="text-sm">{option.label}</span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                      </CollapsibleContent>
                    </Collapsible>
                  </CardContent>
                </Card>
              )}

              {step === "install" && (
                <>
                  <Card id="install-panel">
                    <CardHeader className="border-b">
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5 rounded-md bg-muted p-2">
                          <Code className="h-4 w-4 text-muted-foreground" />
                        </div>
                        <div>
                          <CardTitle className="text-base">Install</CardTitle>
                          <p className="text-xs text-muted-foreground">
                            Copy the script and add it to your site.
                          </p>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {installLocked && (
                        <div className="rounded-lg border border-dashed bg-muted/40 p-3 text-xs text-muted-foreground">
                          Connect your website to unlock install.
                        </div>
                      )}
                      <div className="space-y-2">
                        <Label htmlFor="dev-email">Developer email</Label>
                        <Input
                          id="dev-email"
                          type="email"
                          placeholder="dev@company.com"
                          value={devEmail}
                          onChange={event => setDevEmail(event.target.value)}
                          disabled={installLocked}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          onClick={handleCopyInstall}
                          disabled={installLocked}
                        >
                          <Code className="h-4 w-4" />
                          Copy install code
                        </Button>
                        {scriptCopied && (
                          <Badge variant="secondary" className="text-xs">
                            Copied
                          </Badge>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={installLocked || emailSending}
                          onClick={handleEmailInstall}
                        >
                          <Mail className="h-4 w-4" />
                          {emailSending ? "Sending..." : "Email to dev"}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={installLocked || !testInstallUrl}
                          onClick={() =>
                            testInstallUrl &&
                            window.open(testInstallUrl, "_blank", "noopener,noreferrer")
                          }
                        >
                          <PlayCircle className="h-4 w-4" />
                          Test install
                        </Button>
                      </div>
                      <div className="rounded-lg border bg-muted/40 p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm font-medium">Install status</p>
                            <p className="text-xs text-muted-foreground">
                              {installStatus === "checking"
                                ? "Checking..."
                                : installStatus === "verified"
                                  ? `Detected on ${verifiedDomain || "your domain"}`
                                  : "Not detected yet"}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            {installStatus === "checking" ? (
                              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                            ) : installStatus === "verified" ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                            ) : (
                              <span className="text-xs text-muted-foreground">Pending</span>
                            )}
                          </div>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Last seen: {formatLastSeen(installLastSeenAt)}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={installLocked || installStatus === "checking"}
                            onClick={handleCheckInstall}
                          >
                            Check status
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={installLocked || installStatus === "checking"}
                            onClick={handleTestPing}
                          >
                            Send test ping
                          </Button>
                        </div>
                        <div className="text-xs text-muted-foreground space-y-1">
                          <div>• Script is placed before the closing body tag.</div>
                          <div>• Publish the site and wait 1-2 minutes.</div>
                          <div>• Ensure the allowed domain matches the connected site.</div>
                        </div>
                        <div className="text-xs text-muted-foreground space-y-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                scriptCopied ? "bg-emerald-500" : "bg-muted-foreground/50"
                              }`}
                            />
                            <span>Script copied</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                isConnected ? "bg-emerald-500" : "bg-muted-foreground/50"
                              }`}
                            />
                            <span>Domain allowed</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                installStatus === "verified"
                                  ? "bg-emerald-500"
                                  : "bg-muted-foreground/50"
                              }`}
                            />
                            <span>Install ping received</span>
                          </div>
                        </div>
                      </div>
                      <Tabs
                        value={installVariant}
                        onValueChange={value => setInstallVariant(value as InstallVariant)}
                      >
                        <TabsList className="grid w-full grid-cols-4">
                          <TabsTrigger value="script">Script</TabsTrigger>
                          <TabsTrigger value="react">React</TabsTrigger>
                          <TabsTrigger value="next">Next.js</TabsTrigger>
                          <TabsTrigger value="webflow">Webflow</TabsTrigger>
                        </TabsList>
                        <TabsContent value={installVariant} className="space-y-3">
                      <div className="rounded-md border bg-muted/40 p-3 text-xs font-mono break-all">
                        {installSnippets[installVariant]}
                      </div>
                    </TabsContent>
                  </Tabs>
                  {scriptCopied && (
                    <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      Start your unified trial when you’re ready to go live. You can choose Human, Hybrid, or AI-first routing during the trial.
                    </div>
                  )}
                  <div className="rounded-lg border bg-muted/40 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium">Ready to go live?</p>
                        <p className="text-xs text-muted-foreground">
                          Start a unified trial to activate the widget.
                        </p>
                      </div>
                      <Button
                        size="sm"
                        onClick={() => setGateOpen(true)}
                        disabled={installLocked || !hasConfiguredAllowedOrigins}
                      >
                        Go live
                      </Button>
                    </div>
                    {!hasConfiguredAllowedOrigins && (
                      <div className="text-xs text-amber-700">
                        Add and verify a domain in Connect before starting your trial.
                      </div>
                    )}
                    {installStatus !== "verified" && (
                      <div className="text-xs text-muted-foreground">
                        Install not detected yet. You can keep configuring while we wait for a ping.
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </>
          )}
                  </div>
                </div>

                <div className="lg:sticky lg:top-8 self-start">
                  <div ref={previewRef} className="flex flex-col w-full gap-4">
                    <div className="w-full rounded-2xl border border-white/10 bg-white/5 px-4 py-3 shadow-[0_20px_40px_-32px_rgba(2,6,23,0.9)] backdrop-blur-xl">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="text-sm font-semibold text-white">Preview</div>
                        <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 p-1">
                          <button
                            type="button"
                            onClick={() => updateDesign({ theme: "light" })}
                            disabled={styleLocked}
                            className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                              previewTheme === "light"
                                ? "bg-[#151a24] text-white"
                                : "text-slate-400 hover:text-white"
                            } ${styleLocked ? "cursor-not-allowed opacity-60" : ""}`}
                            aria-label="Light theme"
                          >
                            <Sun className="h-3.5 w-3.5" />
                            Light
                          </button>
                          <button
                            type="button"
                            onClick={() => updateDesign({ theme: "dark" })}
                            disabled={styleLocked}
                            className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                              previewTheme === "dark"
                                ? "bg-[#151a24] text-white"
                                : "text-slate-400 hover:text-white"
                            } ${styleLocked ? "cursor-not-allowed opacity-60" : ""}`}
                            aria-label="Dark theme"
                          >
                            <Moon className="h-3.5 w-3.5" />
                            Dark
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex-1 min-h-0 flex items-start justify-center">
                      {previewDevice === "desktop" ? (
                        <div
                          className={`flex flex-col overflow-hidden rounded-t-xl rounded-b-md border border-white/10 bg-[#0b0f1a]/70 shadow-[0_30px_80px_-40px_rgba(2,6,23,0.9)] ${previewFrameClass}`}
                        >
                          <div className="flex items-center gap-2 border-b border-white/10 bg-[#0b0f1a]/70 px-3 py-2">
                            <div className="flex gap-1">
                              <span className="h-2.5 w-2.5 rounded-full bg-white/10" />
                              <span className="h-2.5 w-2.5 rounded-full bg-white/10" />
                              <span className="h-2.5 w-2.5 rounded-full bg-white/10" />
                            </div>
                            <div className="ml-2 flex-1 rounded-md bg-white/5 px-2 py-1 text-xs text-slate-400 truncate">
                              {previewDomain}
                            </div>
                          </div>
                          <FullWidgetPreview
                            widget={previewWidget || widget}
                            className={`${previewBodyClass} border-0 rounded-none shadow-none`}
                            previewState={previewState}
                            theme={previewTheme}
                            previewScenario={previewScenario}
                          />
                        </div>
                      ) : (
                        <div
                          className={`flex flex-col overflow-hidden rounded-t-[28px] rounded-b-[18px] border border-white/10 bg-[#0b0f1a]/70 shadow-[0_30px_80px_-40px_rgba(2,6,23,0.9)] ${previewFrameClass}`}
                        >
                          <div className="flex items-center justify-center py-2">
                            <div className="h-1.5 w-16 rounded-full bg-white/10" />
                          </div>
                          <FullWidgetPreview
                            widget={previewWidget || widget}
                            className={`${previewBodyClass} border-0 rounded-none shadow-none`}
                            previewState={previewState}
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
          </div>
        </main>
      </div>
      <Dialog
        open={gateOpen}
        onOpenChange={open => {
          setGateOpen(open);
          if (!open) {
            setGateError(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Go live with a unified trial</DialogTitle>
            <DialogDescription>
              Confirm your workspace details before starting the trial. You can choose Human, Hybrid, or AI-first routing during the trial.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="gate-company-name">Company name</Label>
              <Input
                id="gate-company-name"
                placeholder="Personal or your company"
                value={gateCompanyName}
                onChange={event => setGateCompanyName(event.target.value)}
              />
            </div>

            <div className="grid gap-2">
              <Label>Company size (optional)</Label>
              <Select
                value={gateCompanySize}
                onValueChange={value => setGateCompanySize(value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select size" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1-5">1-5</SelectItem>
                  <SelectItem value="6-15">6-15</SelectItem>
                  <SelectItem value="16-49">16-49</SelectItem>
                  <SelectItem value="50-199">50-199</SelectItem>
                  <SelectItem value="200-999">200-999</SelectItem>
                  <SelectItem value="1000+">1000+</SelectItem>
                  <SelectItem value="prefer_not">Prefer not to say</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2">
              <Label>Team size (optional)</Label>
              <Select
                value={gateTeamSize}
                onValueChange={value => setGateTeamSize(value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select size" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">Just me</SelectItem>
                  <SelectItem value="2-5">2-5</SelectItem>
                  <SelectItem value="6-15">6-15</SelectItem>
                  <SelectItem value="16+">16+</SelectItem>
                  <SelectItem value="prefer_not">Prefer not to say</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {needsVerification && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Please verify your email before installing. We have sent a verification
                link to {auth.currentUser?.email}.
                <div className="mt-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleGateResendVerification}
                    disabled={gateEmailSending}
                  >
                    {gateEmailSending ? "Sending..." : "Resend verification"}
                  </Button>
                </div>
              </div>
            )}

            {gateError && (
              <div className="text-xs text-red-500">{gateError}</div>
            )}
          </div>

          <DialogFooter className="mt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setGateOpen(false)}
              disabled={gateLoading}
            >
              Not now
            </Button>
            <Button
              type="button"
              onClick={handleGateSubmit}
              disabled={gateLoading}
            >
              {gateLoading ? "Saving..." : "Continue"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Toaster />
    </div>
  );
}
