import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { toast, Toaster } from "@/components/ui/use-toast";
import {
  Card,
  CardContent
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Code,
  Globe,
  Loader2,
  Moon,
  Sun,
  Wand2
} from "lucide-react";
import { auth } from "@/lib/firebase";
import { getWidgetScriptUrl } from "@/lib/runtime-config";
import { getCurrentUserTeam, getTeamById } from "@/services/teams";
import { getCurrentUserId } from "@/services/permissions";
import { isTeamAdmin } from "@/services/teamMembers";
import { sendInstallEmail } from "@/services/install";
import { uploadFile } from "@/services/fileUpload";
import {
  createWidget,
  ensurePrimaryWidget,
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

type PreviewMode = "visitor" | "messages" | "conversation" | "help";
type RadiusPreset = "small" | "medium" | "rounded";

type TeamCalendarProvider = "none" | "google" | "microsoft";
type BookingSource = "calendly" | "google" | "microsoft" | "custom";
type BuilderStep = "connect" | "style" | "behavior" | "install";
type InstallStatus = "idle" | "checking" | "verified" | "not_detected";
type StyleTab = "content" | "styling";
type StyleAccordion =
  | "styling-brand-layout"
  | "styling-colors"
  | "";
const CREATE_WIDGET_GUARD_KEY = "adealo_widget_create_guard";
const CREATE_WIDGET_GUARD_TTL_MS = 15000;
const fontStack = "\"Sora\", \"Space Grotesk\", \"IBM Plex Sans\", \"Helvetica Neue\", \"Segoe UI\", sans-serif";
const DEFAULT_HOME_HEADING_PRIMARY = "Hey there";
const DEFAULT_HOME_HEADING_SECONDARY = "How can we help?";
const MIN_LAUNCHER_SIZE = 44;
const MAX_LAUNCHER_SIZE = 72;
const isDarkMedia = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-color-scheme: dark)").matches;

const normalizeLauncherSize = (value: number) => {
  if (!Number.isFinite(value)) return 56;
  return Math.min(MAX_LAUNCHER_SIZE, Math.max(MIN_LAUNCHER_SIZE, Math.round(value)));
};

const parseWelcomeHeadings = (content: Widget["content"]) => {
  const configuredPrimary = content.welcomeMessagePrimary?.trim();
  const configuredSecondary = content.welcomeMessageSecondary?.trim();

  if (configuredPrimary || configuredSecondary) {
    return {
      primary: configuredPrimary || DEFAULT_HOME_HEADING_PRIMARY,
      secondary: configuredSecondary || DEFAULT_HOME_HEADING_SECONDARY
    };
  }

  const fallbackRaw =
    content.welcomeMessage?.trim() ||
    `${DEFAULT_HOME_HEADING_PRIMARY}\n${DEFAULT_HOME_HEADING_SECONDARY}`;
  const lines = fallbackRaw
    .split(/\n+/)
    .map(line => line.trim())
    .filter(Boolean);

  return {
    primary: lines[0] || DEFAULT_HOME_HEADING_PRIMARY,
    secondary: lines[1] || DEFAULT_HOME_HEADING_SECONDARY
  };
};

const buildWelcomeMessage = (primary: string, secondary: string) => {
  const line1 = primary.trim();
  const line2 = secondary.trim();
  if (line1 && line2) return `${line1}\n${line2}`;
  if (line1) return line1;
  if (line2) return line2;
  return `${DEFAULT_HOME_HEADING_PRIMARY}\n${DEFAULT_HOME_HEADING_SECONDARY}`;
};

const resolveRadiusPreset = (radius: number): RadiusPreset => {
  if (radius <= 12) return "small";
  if (radius <= 18) return "medium";
  return "rounded";
};

const radiusByPreset: Record<RadiusPreset, number> = {
  small: 12,
  medium: 16,
  rounded: 22
};

const normalizeDomain = (value: string) =>
  (value || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .split("/")[0]
    .replace(/:\d+$/, "")
    .replace(/\.+$/, "");

const doesInstallDomainMatch = (installDomain: string, expectedDomain: string) => {
  const installed = normalizeDomain(installDomain);
  const expected = normalizeDomain(expectedDomain);
  if (!installed || !expected) return false;
  return installed === expected || installed.endsWith(`.${expected}`) || expected.endsWith(`.${installed}`);
};

type WidgetBuilderPageProps = {
  embedded?: boolean;
  widgetIdOverride?: string | null;
  hideGeneralStep?: boolean;
  hideHeaderActions?: boolean;
  onSaveStateChange?: (state: { isSaving: boolean; hasUnsavedChanges: boolean }) => void;
  onRegisterHeaderSave?: (handler: (() => void) | null) => void;
};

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
  const incomingHomeStyle = incoming.design?.homeStyle;
  const resolvedHomeStyle =
    incomingHomeStyle === "hero" || incomingHomeStyle === "clean"
      ? incomingHomeStyle
      : "clean";
  const incomingFooterNavScope = incoming.behavior?.footerNavScope;
  const resolvedFooterNavScope =
    incomingFooterNavScope === "home_help" ||
    incomingFooterNavScope === "none" ||
    incomingFooterNavScope === "all"
      ? incomingFooterNavScope
      : "home_help";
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
      ...(incoming.design || {}),
      homeStyle: resolvedHomeStyle
    },
    content: {
      ...defaultWidget.content,
      ...(incoming.content || {})
    },
    behavior: {
      ...defaultWidget.behavior,
      ...(incoming.behavior || {}),
      footerNavScope: resolvedFooterNavScope
    },
    features: {
      ...(defaultWidget.features || {}),
      ...(incoming.features || {})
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
      ...(defaultWidget.chatConfig || {}),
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

  if (/^https?:\/\/[^/\s]+:\*$/.test(trimmed)) {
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

export function WidgetBuilderPage({
  embedded = false,
  widgetIdOverride = null,
  hideGeneralStep = false,
  hideHeaderActions = false,
  onSaveStateChange,
  onRegisterHeaderSave
}: WidgetBuilderPageProps = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { widgetId: routeWidgetId } = useParams();
  const widgetId = widgetIdOverride ?? routeWidgetId;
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
  const [installVariant, setInstallVariant] = useState<InstallVariant>("script");
  const [scriptCopied, setScriptCopied] = useState(false);
  const [devEmail, setDevEmail] = useState(auth.currentUser?.email ?? "");
  const [emailSending, setEmailSending] = useState(false);
  const [sendToDevOpen, setSendToDevOpen] = useState(false);
  const [step, setStep] = useState<BuilderStep>(hideGeneralStep ? "style" : "connect");
  const [previewState] = useState<Widget["previewState"]>("expanded");
  const [previewMode, setPreviewMode] = useState<PreviewMode>("visitor");
  const [styleTab, setStyleTab] = useState<StyleTab>("content");
  const [styleAccordionOpen, setStyleAccordionOpen] =
    useState<StyleAccordion>("");
  const [prefersDarkPreview, setPrefersDarkPreview] = useState(isDarkMedia);
  const previewScenario: "lead" | "support" | "handoff" = "lead";
  const [installStatus, setInstallStatus] = useState<InstallStatus>("idle");
  const [gateTeamId, setGateTeamId] = useState<string | null>(null);
  const [connectedCalendarProvider, setConnectedCalendarProvider] =
    useState<TeamCalendarProvider>("none");
  const [connectedCalendarConnectionId, setConnectedCalendarConnectionId] = useState<
    string | null
  >(null);
  const [uploadedLogoUrlLight, setUploadedLogoUrlLight] = useState<string | null>(null);
  const [uploadedLogoUrlDark, setUploadedLogoUrlDark] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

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
            const userId = getCurrentUserId();
            if (userId) {
              const team = await getCurrentUserTeam(userId);
              const isAgencyPlan = team
                ? team.planType === "agency" || team.subscriptionTier === "enterprise"
                : false;
              if (team && !isAgencyPlan) {
                const { widget: primaryWidget } = await ensurePrimaryWidget({
                  teamId: team.id,
                  teamName: team.name
                });
                skipInitialSaveRef.current = true;
                setWidget(mergeWidget(primaryWidget));
                if (!embedded && primaryWidget.id) {
                  navigate(`/create-widget/${primaryWidget.id}`, { replace: true });
                }
                if (typeof window !== "undefined") {
                  sessionStorage.removeItem(CREATE_WIDGET_GUARD_KEY);
                }
                return;
              }
            }

            setError("Widget not found. Please return to the widget list.");
            return;
          }

          const userId = getCurrentUserId();
          if (!userId) {
            setError("You must be logged in to edit widgets.");
            return;
          }
          const team = await getCurrentUserTeam(userId);
          if (!team) {
            setError("No team found for this account.");
            return;
          }
          const isAgencyPlan = team.planType === "agency" || team.subscriptionTier === "enterprise";
          if (!isAgencyPlan) {
            const { widget: primaryWidget } = await ensurePrimaryWidget({
              teamId: team.id,
              teamName: team.name
            });
            const resolvedWidget = primaryWidget.id === widgetId ? existingWidget : primaryWidget;
            skipInitialSaveRef.current = true;
            setWidget(mergeWidget(resolvedWidget));
            if (!embedded && resolvedWidget.id && resolvedWidget.id !== widgetId) {
              navigate(`/create-widget/${resolvedWidget.id}`, { replace: true });
            }
            if (typeof window !== "undefined") {
              sessionStorage.removeItem(CREATE_WIDGET_GUARD_KEY);
            }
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
          if (!embedded && typeof window !== "undefined") {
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
          } else if (embedded && typeof window !== "undefined") {
            // Embedded settings view should never navigate to /create-widget routes.
            sessionStorage.removeItem(CREATE_WIDGET_GUARD_KEY);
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
            if (!embedded) {
              navigate("/settings?section=channels-messenger", { replace: true });
            }
            createWidgetInFlightRef.current = false;
            if (typeof window !== "undefined") {
              sessionStorage.removeItem(CREATE_WIDGET_GUARD_KEY);
            }
            return;
          }

          const isAgencyPlan = team.planType === "agency" || team.subscriptionTier === "enterprise";
          if (!isAgencyPlan) {
            const { widget: primaryWidget } = await ensurePrimaryWidget({
              teamId: team.id,
              teamName: team.name
            });
            if (typeof window !== "undefined") {
              sessionStorage.setItem(
                CREATE_WIDGET_GUARD_KEY,
                JSON.stringify({ id: primaryWidget.id, ts: Date.now() })
              );
            }
            skipInitialSaveRef.current = true;
            setWidget(mergeWidget(primaryWidget));
            createWidgetInFlightRef.current = false;
            if (!embedded && primaryWidget.id) {
              navigate(`/create-widget/${primaryWidget.id}`, { replace: true });
            }
            return;
          }

          const baseWidget: Widget = {
            ...defaultWidget,
            status: "active",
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
          if (!embedded) {
            navigate(`/create-widget/${createdId}`, { replace: true });
          }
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
  }, [embedded, navigate, widgetId, widget?.id]);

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

    if (!uploadedLogoUrlLight && widget.content?.hostPhotoLight) {
      setUploadedLogoUrlLight(widget.content.hostPhotoLight);
    }
    if (!uploadedLogoUrlDark && widget.content?.hostPhotoDark) {
      setUploadedLogoUrlDark(widget.content.hostPhotoDark);
    }

    if (
      !brandLogoUrl &&
      !uploadedLogoUrlLight &&
      !uploadedLogoUrlDark &&
      (widget.content?.hostPhoto || widget.content?.hostPhotoLight || widget.content?.hostPhotoDark)
    ) {
      setBrandLogoUrl(
        widget.content.hostPhotoLight ||
          widget.content.hostPhoto ||
          widget.content.hostPhotoDark ||
          ""
      );
    }
  }, [widget, websiteUrl, verifiedDomain, verificationStatus, brandLogoUrl, uploadedLogoUrlLight, uploadedLogoUrlDark]);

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
        setHasUnsavedChanges(false);
      } catch (error) {
        console.error("Failed to save widget:", error);
        const message =
          error instanceof Error && error.message
            ? error.message
            : "We couldn't save your widget changes.";
        toast({
          type: "error",
          title: "Save failed",
          description: message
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

  const handleManualSave = useCallback(async () => {
    if (!widget) return;
    try {
      setIsSaving(true);
      await persistWidget(widget);
      setHasUnsavedChanges(false);
    } catch (error) {
      console.error("Failed to save widget:", error);
      const message =
        error instanceof Error && error.message
          ? error.message
          : "We couldn't save your widget changes.";
      toast({
        type: "error",
        title: "Save failed",
        description: message
      });
    } finally {
      setIsSaving(false);
    }
  }, [widget]);

  useEffect(() => {
    onSaveStateChange?.({ isSaving, hasUnsavedChanges });
  }, [isSaving, hasUnsavedChanges, onSaveStateChange]);

  useEffect(() => {
    if (!onRegisterHeaderSave) return;
    onRegisterHeaderSave(() => {
      void handleManualSave();
    });
    return () => {
      onRegisterHeaderSave(null);
    };
  }, [handleManualSave, onRegisterHeaderSave]);

  const updateWidget = (updater: (current: Widget) => Widget) => {
    setWidget(current => {
      if (!current) return current;
      setHasUnsavedChanges(true);
      return updater(current);
    });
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

  const updateChatConfig = (updates: Partial<NonNullable<Widget["chatConfig"]>>) => {
    updateWidget(current => ({
      ...current,
      chatConfig: {
        ...(current.chatConfig || {}),
        ...updates
      },
      updatedAt: new Date()
    }));
  };

  const updateFeatures = (updates: Partial<NonNullable<Widget["features"]>>) => {
    updateWidget(current => ({
      ...current,
      features: {
        ...(current.features || {}),
        ...updates
      },
      updatedAt: new Date()
    }));
  };

  const updateIntegration = (updates: Partial<Widget["integration"]>) => {
    updateWidget(current => ({
      ...current,
      integration: {
        ...current.integration,
        ...updates
      },
      updatedAt: new Date()
    }));
  };

  const updateRouting = (updates: Partial<WidgetRoutingConfig>) => {
    updateWidget(current => ({
      ...current,
      routing: (() => {
        const baseRouting = (current.routing || defaultWidget.routing || {
          firstResponder: "human",
          aiState: "off",
          talkToHumanEnabled: false
        }) as WidgetRoutingConfig;
        const nextFirstResponder = updates.firstResponder ?? baseRouting.firstResponder;
        const enablesAi = nextFirstResponder !== "human";
        return {
          ...baseRouting,
          ...updates,
          firstResponder: nextFirstResponder,
          aiState: updates.aiState ?? baseRouting.aiState,
          talkToHumanEnabled: updates.talkToHumanEnabled ?? (enablesAi ? true : baseRouting.talkToHumanEnabled),
          handoffPolicy: {
            ...(baseRouting.handoffPolicy || {}),
            ...(updates.handoffPolicy || {}),
            onRequest: updates.handoffPolicy?.onRequest ?? (enablesAi ? true : baseRouting.handoffPolicy?.onRequest)
          },
          endUserDisclosure: {
            ...(baseRouting.endUserDisclosure || {}),
            ...(updates.endUserDisclosure || {}),
            showAIBadge:
              updates.endUserDisclosure?.showAIBadge ??
              (enablesAi ? true : baseRouting.endUserDisclosure?.showAIBadge)
          }
        };
      })(),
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
          size: current.design.launcher?.size || 56,
          shape: current.design.launcher?.shape || "rounded-square",
          useGradient: current.design.launcher?.useGradient || false,
          pulseAnimation: current.design.launcher?.pulseAnimation || false,
          iconColor: current.design.launcher?.iconColor || "#FFFFFF",
          ...updates
        }
      },
      updatedAt: new Date()
    }));
  };

  const routing = widget?.routing ?? defaultWidget.routing;
  const routingMode = (
    String(routing?.firstResponder || "human").toLowerCase() === "ai"
      ? "ai_first"
      : routing?.firstResponder || "human"
  ) as "human" | "ai_first" | "hybrid";
  const currentRadiusPreset = resolveRadiusPreset(
    Number(widget?.design?.borderRadius ?? defaultWidget.design.borderRadius)
  );
  const welcomeHeadings = parseWelcomeHeadings(widget?.content || defaultWidget.content);

  const bookingSource = (widget?.integration?.calendarSource || "calendly") as BookingSource;
  const hasConnectedCalendarProvider =
    connectedCalendarProvider !== "none" && Boolean(connectedCalendarConnectionId);
  const bookingSourceOptions: Array<{ value: BookingSource; label: string }> = [
    { value: "calendly", label: "Calendly link" },
    ...(hasConnectedCalendarProvider
      ? [
          {
            value: connectedCalendarProvider as Extract<BookingSource, "google" | "microsoft">,
            label:
              connectedCalendarProvider === "google"
                ? "Google Calendar (integration)"
                : "Microsoft Calendar (integration)"
          }
        ]
      : []),
    { value: "custom", label: "Custom link" }
  ];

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
  const selectedTheme = widget?.design.theme || "light";
  const previewTheme =
    selectedTheme === "auto" ? (prefersDarkPreview ? "dark" : "light") : selectedTheme === "dark" ? "dark" : "light";
  const canStyle = hideGeneralStep ? true : hasConfiguredAllowedOrigins;
  const canBehavior = hideGeneralStep ? true : canStyle;
  const canInstall = hideGeneralStep ? true : canBehavior;
  const previewFrameClass = "w-full max-w-[520px]";
  const previewBodyClass = "h-[min(900px,82vh)] w-full";
  const previewWidgetId = "NLrbZRloyfO6VXPHXxae";
  const previewWidget = widget ? { ...widget, id: previewWidgetId } : null;
  const installWidgetId = widget?.id ?? widgetId ?? "";
  const widgetScriptSrc = getWidgetScriptUrl();
  const installScript = installWidgetId
    ? `<script src="${widgetScriptSrc}" data-widget-id="${installWidgetId}" async></script>`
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
      setSendToDevOpen(false);
      toast({
        type: "success",
        title: "Email sent",
        description: "Install code sent to your developer."
      });
    } catch (error) {
      console.error("Failed to send install email:", error);
      const details = error instanceof Error ? error.message : "Check the recipient address and try again.";
      toast({
        type: "error",
        title: "Could not send install email",
        description: details
      });
    } finally {
      setEmailSending(false);
    }
  };

  const handleLogoUpload = async (event: ChangeEvent<HTMLInputElement>, mode: "light" | "dark") => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const { url } = await uploadFile(file, "uploads");

      if (mode === "light") {
        setUploadedLogoUrlLight(url);
        updateWidget(current => ({
          ...current,
          content: {
            ...current.content,
            hostPhotoLight: url,
            hostPhoto: current.content.hostPhoto || url
          },
          updatedAt: new Date()
        }));
      } else {
        setUploadedLogoUrlDark(url);
        updateWidget(current => ({
          ...current,
          content: {
            ...current.content,
            hostPhotoDark: url,
            hostPhoto:
              current.content.hostPhoto || current.content.hostPhotoLight || url
          },
          updatedAt: new Date()
        }));
      }

      toast({
        type: "success",
        title: "Logo uploaded",
        description: `Saved ${mode} mode logo.`
      });
    } catch (error) {
      console.error(`Failed to upload ${mode} logo:`, error);
      toast({
        type: "error",
        title: "Upload failed",
        description: "We couldn't upload that logo. Please try again."
      });
    } finally {
      event.target.value = "";
    }
  };

  const handleVerify = async () => {
    setVerificationError(null);
    setBrandLogoUrl("");
    setUploadedLogoUrlLight(null);
    setUploadedLogoUrlDark(null);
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
  };

  const handleRoutingModeChange = (value: "human" | "ai_first" | "hybrid") => {
    const nextAiState = value === "human" ? "off" : "live";
    const enablesAi = value !== "human";
    updateRouting({
      firstResponder: value,
      aiState: nextAiState,
      talkToHumanEnabled: enablesAi,
      handoffPolicy: {
        ...(routing?.handoffPolicy || {}),
        onRequest: enablesAi,
        onLowConfidence: enablesAi,
        onNoAnswer: enablesAi,
        onSensitiveTopic: enablesAi
      },
      endUserDisclosure: {
        ...(routing?.endUserDisclosure || {}),
        showAIBadge: enablesAi
      }
    });
  };

  const handleBookingSourceChange = (value: BookingSource) => {
    updateIntegration({ calendarSource: value });
  };

  const handleTestPing = async () => {
    if (installLocked) return;
    if (!gateTeamId) {
      toast({
        type: "error",
        title: "Workspace unavailable",
        description: "We could not load your workspace. Refresh and try again."
      });
      return;
    }
    setInstallStatus("checking");

    const expectedDomain = normalizeDomain(verifiedDomain || getDomainFromUrl(websiteUrl) || "");
    const pollUntil = Date.now() + 12000;
    let detectedDomain = "";

    try {
      while (Date.now() < pollUntil) {
        const team = await getTeamById(gateTeamId);
        const installState = (team?.installStatus || "").trim();
        const installDomain = normalizeDomain((team?.installDomain || "").toString());
        const domainMatches =
          !expectedDomain || doesInstallDomainMatch(installDomain, expectedDomain);

        if (installState === "installed" && domainMatches) {
          detectedDomain = installDomain;
          break;
        }

        await new Promise((resolve) => window.setTimeout(resolve, 1200));
      }
    } catch (error) {
      console.error("Failed to verify widget install detection:", error);
    }

    if (detectedDomain || !expectedDomain) {
      setInstallStatus("verified");
      toast({
        type: "success",
        title: "Install detected",
        description: detectedDomain
          ? `Widget detected on ${detectedDomain}.`
          : "Widget install detected."
      });
      return;
    }

    setInstallStatus("not_detected");
    toast({
      type: "warning",
      title: "No install detected yet",
      description: "Open your site with the widget snippet loaded, then try again."
    });
  };

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;

    let isMounted = true;
    const loadGateProfile = async () => {
      try {
        const team = await getCurrentUserTeam(user.uid);
        if (!isMounted) return;

        const calendarProvider = (team?.calendarProvider || "none") as TeamCalendarProvider;
        setConnectedCalendarProvider(calendarProvider);
        setConnectedCalendarConnectionId(team?.calendarConnectionId || null);
        setGateTeamId(team?.id || null);
        if (team?.installStatus === "installed") {
          setInstallStatus("verified");
        }
      } catch (error) {
        console.error("Failed to load gate profile:", error);
      }
    };

    void loadGateProfile();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => setPrefersDarkPreview(media.matches);
    handleChange();
    media.addEventListener?.("change", handleChange);
    return () => {
      media.removeEventListener?.("change", handleChange);
    };
  }, []);

  const handleStepChange = (nextStep: BuilderStep) => {
    if (hideGeneralStep && nextStep === "connect") {
      return;
    }
    setStep(nextStep);
  };

  useEffect(() => {
    if (step !== "style") return;
    setStyleTab("content");
    setStyleAccordionOpen("");
  }, [step]);

  const handleStyleTabChange = (value: string) => {
    const nextTab = value as StyleTab;
    setStyleTab(nextTab);
    setStyleAccordionOpen(nextTab === "content" ? "" : "styling-brand-layout");
  };

  const handleStyleAccordionToggle = (
    key: Exclude<StyleAccordion, "">,
    isOpen: boolean
  ) => {
    setStyleAccordionOpen(isOpen ? key : "");
  };

  useEffect(() => {
    const requestedStep = new URLSearchParams(location.search).get("step");
    const validSteps: BuilderStep[] = hideGeneralStep
      ? ["style", "behavior", "install"]
      : ["connect", "style", "behavior", "install"];
    if (!requestedStep || !validSteps.includes(requestedStep as BuilderStep)) {
      return;
    }
    if (requestedStep === "style" && !canStyle) return;
    if (requestedStep === "behavior" && !canBehavior) return;
    if (requestedStep === "install" && !canInstall) return;
    setStep(requestedStep as BuilderStep);
  }, [location.search, canStyle, canBehavior, canInstall, hideGeneralStep]);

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
          <Button onClick={() => navigate("/settings?section=channels-messenger")}>Back to Messenger</Button>
        </div>
      </div>
    );
  }

  if (!widget) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <Spinner className="h-8 w-8 mx-auto mb-4" />
          <p className="text-muted-foreground">Preparing messenger builder...</p>
        </div>
      </div>
    );
  }

  const styleLocked = !canStyle;
  const behaviorLocked = !canBehavior;
  const installLocked = !canInstall;
  const messengerTabs: Array<{
    id: BuilderStep;
    label: string;
    locked?: boolean;
  }> = [
    ...(hideGeneralStep ? [] : [{ id: "connect" as BuilderStep, label: "Website" }]),
    { id: "style", label: "Appearance", locked: styleLocked },
    { id: "behavior", label: "Behavior", locked: behaviorLocked },
    { id: "install", label: "Launch", locked: installLocked }
  ];
  const sectionCardClass =
    "builder-section-card rounded-none border-0 !shadow-none hover:!shadow-none hover:!translate-y-0";
  const accordionTriggerClass =
    "builder-accordion-trigger flex w-full items-center justify-between border-b px-3 py-3 text-sm font-medium tracking-[-0.01em] text-foreground/88 transition disabled:cursor-not-allowed disabled:opacity-60";
  const accordionSurfaceClass = "builder-surface rounded-lg p-4";
  const installTabTriggerClass =
    "rounded-none border-0 border-b-2 border-transparent px-2 py-2 text-xs font-medium !text-muted-foreground data-[state=active]:!bg-transparent data-[state=active]:!text-foreground data-[state=inactive]:!bg-transparent data-[state=inactive]:hover:!text-foreground";

  return (
    <div
      className={`settings-shell studio-slate minimal-controls relative overflow-hidden bg-background text-foreground ${
        embedded ? "" : "flex h-screen"
      }`}
      style={{ fontFamily: fontStack }}
    >
      <div className="pointer-events-none absolute inset-0 bg-transparent" />
      <div className={`relative z-10 flex w-full overflow-hidden bg-transparent ${embedded ? "h-auto" : "h-full"}`}>
        <main className={`flex-1 ${embedded ? "overflow-visible" : "overflow-y-auto"}`}>
          <div
            className={`builder-topbar sticky top-0 z-20 backdrop-blur-xl ${embedded ? "" : "border-b"}`}
            data-tour="tour-messenger-builder"
          >
            <div className={`mx-auto w-full ${embedded ? "max-w-none px-4 py-2 lg:px-5" : "max-w-[1320px] px-6 py-5 lg:px-10"}`}>
              {embedded ? (
                <div className="grid items-center gap-3 xl:grid-cols-[minmax(0,1fr)_500px]">
                  <div className="flex items-center gap-4 overflow-x-auto">
                    {messengerTabs.map(tab => {
                      const isActive = step === tab.id;
                      const isLocked = Boolean(tab.locked);
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => !isLocked && handleStepChange(tab.id)}
                          disabled={isLocked}
                          data-active={isActive ? "true" : "false"}
                          data-tour={tab.id === "install" ? "tour-messenger-install-tab" : undefined}
                          className={`builder-embedded-tab relative whitespace-nowrap rounded-md border border-transparent px-3 py-2 text-[1rem] font-medium tracking-[-0.01em] transition ${
                            isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                          } ${isLocked ? "cursor-not-allowed opacity-50" : ""}`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className={`flex items-center gap-2 ${hideHeaderActions ? "justify-center" : "justify-end"}`}>
                    <div className="builder-theme-switch" data-theme={selectedTheme}>
                      <span className="builder-theme-thumb" aria-hidden="true" />
                      <button
                        type="button"
                        onClick={() => updateDesign({ theme: "light" })}
                        disabled={styleLocked}
                        data-active={selectedTheme === "light" ? "true" : "false"}
                        className={`builder-theme-option ${styleLocked ? "cursor-not-allowed opacity-60" : ""}`}
                        aria-label="Light theme"
                      >
                        <Sun className="h-3.5 w-3.5" />
                        Light
                      </button>
                      <button
                        type="button"
                        onClick={() => updateDesign({ theme: "dark" })}
                        disabled={styleLocked}
                        data-active={selectedTheme === "dark" ? "true" : "false"}
                        className={`builder-theme-option ${styleLocked ? "cursor-not-allowed opacity-60" : ""}`}
                        aria-label="Dark theme"
                      >
                        <Moon className="h-3.5 w-3.5" />
                        Dark
                      </button>
                      <button
                        type="button"
                        onClick={() => updateDesign({ theme: "auto" })}
                        disabled={styleLocked}
                        data-active={selectedTheme === "auto" ? "true" : "false"}
                        className={`builder-theme-option ${styleLocked ? "cursor-not-allowed opacity-60" : ""}`}
                        aria-label="Automatic theme"
                      >
                        <Wand2 className="h-3.5 w-3.5" />
                        Auto
                      </button>
                    </div>
                    {!hideHeaderActions && (
                      <>
                        <div className="flex items-center gap-2 rounded-full border border-border/45 bg-muted/20 px-3 py-1 text-xs text-muted-foreground">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isSaving ? "bg-amber-500" : hasUnsavedChanges ? "bg-amber-500" : "bg-emerald-500"
                            }`}
                          />
                          <span>
                            {isSaving
                              ? "Saving changes..."
                              : hasUnsavedChanges
                                ? "Unsaved changes"
                                : "All changes saved"}
                          </span>
                        </div>
                        <Button
                          onClick={handleManualSave}
                          isLoading={isSaving}
                          className="bg-primary text-primary-foreground shadow-[0_10px_28px_rgba(79,125,255,0.38)] hover:bg-primary/95 hover:shadow-[0_14px_36px_rgba(79,125,255,0.5)]"
                        >
                          Save Changes
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    {messengerTabs.map(tab => {
                      const isActive = step === tab.id;
                      const isLocked = Boolean(tab.locked);
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => !isLocked && handleStepChange(tab.id)}
                          disabled={isLocked}
                          data-active={isActive ? "true" : "false"}
                          data-tour={tab.id === "install" ? "tour-messenger-install-tab" : undefined}
                          className={`builder-main-tab relative rounded-md px-3 py-2 text-[0.95rem] font-medium tracking-[-0.01em] transition ${isLocked ? "cursor-not-allowed opacity-50" : ""}`}
                        >
                          {tab.label}
                          <span
                            className={`absolute inset-x-1 -bottom-[5px] h-[2.5px] rounded-full transition ${
                              isActive ? "bg-primary" : "bg-transparent"
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2 rounded-full border border-border/45 bg-muted/20 px-3 py-1 text-xs text-muted-foreground">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isSaving ? "bg-amber-500" : hasUnsavedChanges ? "bg-amber-500" : "bg-emerald-500"
                        }`}
                      />
                      <span>
                        {isSaving
                          ? "Saving changes..."
                          : hasUnsavedChanges
                            ? "Unsaved changes"
                            : "All changes saved"}
                      </span>
                    </div>
                    <Button
                      onClick={handleManualSave}
                      isLoading={isSaving}
                      className="bg-primary text-primary-foreground shadow-[0_10px_28px_rgba(79,125,255,0.38)] hover:bg-primary/95 hover:shadow-[0_14px_36px_rgba(79,125,255,0.5)]"
                    >
                      Save Changes
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className={`py-6 ${embedded ? "px-4 lg:px-5" : "px-6 lg:px-10"}`}>
            <div className={`mx-auto w-full ${embedded ? "max-w-none" : "max-w-[1680px]"}`}>
              <div className={`builder-layout grid ${embedded ? "gap-6 xl:grid-cols-[minmax(0,1fr)_500px]" : "gap-11 lg:grid-cols-[630px_630px]"}`}>
                <div className={`builder-canvas space-y-8 ${embedded ? "xl:min-w-0" : "lg:max-w-[630px]"}`}>
                  <div className="space-y-5">
                    {step === "connect" && (
                <Card className={sectionCardClass}>
                  <CardContent className="space-y-5">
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
                        <p className="text-xs text-amber-700 dark:text-amber-300">
                          You must add and verify a website domain to continue.
                        </p>
                      )}
                    </div>

                    {verificationStatus === "verified" && (
                      <div className="builder-inline-note rounded-lg p-3 text-xs text-muted-foreground">
                        Domain verified: {verifiedDomain}
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              {step === "style" && (
                <Card className={sectionCardClass}>
                  <CardContent className="space-y-5">
                    {styleLocked && (
                      <div className="builder-dashed-note rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                        Add your website first so the preview, styling, and install snippet stay tied to the right domain.
                      </div>
                    )}
                    {!styleLocked && (
                      <div className="builder-surface rounded-lg p-3 space-y-3">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-14 overflow-hidden rounded-md border bg-background p-1">
                            {(uploadedLogoUrlLight || widget.content.hostPhotoLight || widget.content.hostPhoto || brandLogoUrl) ? (
                              <img
                                src={uploadedLogoUrlLight || widget.content.hostPhotoLight || widget.content.hostPhoto || brandLogoUrl}
                                alt={`${verifiedDomain} logo`}
                                className="h-full w-full object-contain object-left"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <Globe className="h-4 w-4 text-muted-foreground" />
                              </div>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Upload a light and dark logo variant for clean rendering.
                          </p>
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
                        </div>
                        <div className="grid gap-3 md:grid-cols-2">
                          <div className="space-y-2">
                            <Label htmlFor="brand-logo-upload-light">Upload logo (Light mode)</Label>
                            <input
                              id="brand-logo-upload-light"
                              type="file"
                              accept="image/*"
                              onChange={(event) => handleLogoUpload(event, "light")}
                              className="w-full rounded-md border border-border/60 bg-muted/25 px-3 py-2 text-sm text-muted-foreground file:mr-3 file:rounded-md file:border-0 file:bg-muted/60 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-foreground hover:file:bg-muted/80"
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="brand-logo-upload-dark">Upload logo (Dark mode)</Label>
                            <input
                              id="brand-logo-upload-dark"
                              type="file"
                              accept="image/*"
                              onChange={(event) => handleLogoUpload(event, "dark")}
                              className="w-full rounded-md border border-border/60 bg-muted/25 px-3 py-2 text-sm text-muted-foreground file:mr-3 file:rounded-md file:border-0 file:bg-muted/60 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-foreground hover:file:bg-muted/80"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="space-y-3">
                      <Tabs value={styleTab} onValueChange={handleStyleTabChange}>
                        <TabsList className="builder-style-tabs h-auto w-fit gap-1 rounded-none border-b border-border/60 bg-transparent p-0">
                          <TabsTrigger
                            value="content"
                            disabled={styleLocked}
                            className="rounded-none border-0 border-b-2 border-transparent px-4 py-2.5 data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=inactive]:text-muted-foreground data-[state=inactive]:hover:bg-transparent data-[state=inactive]:hover:text-foreground"
                          >
                            Home
                          </TabsTrigger>
                          <TabsTrigger
                            value="styling"
                            disabled={styleLocked}
                            className="rounded-none border-0 border-b-2 border-transparent px-4 py-2.5 data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=inactive]:text-muted-foreground data-[state=inactive]:hover:bg-transparent data-[state=inactive]:hover:text-foreground"
                          >
                            Appearance
                          </TabsTrigger>
                        </TabsList>

                        <TabsContent value="content" className="space-y-4 pt-3">
                          <div className={`${accordionSurfaceClass} space-y-4`}>
                            <div>
                              <p className="text-sm font-semibold text-foreground">Home screen</p>
                              <p className="mt-1 text-xs text-muted-foreground">Set the copy visitors see before they start a conversation.</p>
                            </div>
                            <div className="grid gap-4 md:grid-cols-2">
                                <div className="space-y-2">
                                  <Label>Welcome heading (line 1)</Label>
                                  <Input
                                    value={welcomeHeadings.primary}
                                    onChange={(event) => {
                                      setPreviewMode("visitor");
                                      updateContent({
                                        welcomeMessagePrimary: event.target.value,
                                        welcomeMessage: buildWelcomeMessage(
                                          event.target.value,
                                          welcomeHeadings.secondary
                                        )
                                      });
                                    }}
                                    disabled={styleLocked}
                                    placeholder={DEFAULT_HOME_HEADING_PRIMARY}
                                  />
                                </div>
                                <div className="space-y-2">
                                  <Label>Welcome heading (line 2)</Label>
                                  <Input
                                    value={welcomeHeadings.secondary}
                                    onChange={(event) => {
                                      setPreviewMode("visitor");
                                      updateContent({
                                        welcomeMessageSecondary: event.target.value,
                                        welcomeMessage: buildWelcomeMessage(
                                          welcomeHeadings.primary,
                                          event.target.value
                                        )
                                      });
                                    }}
                                    disabled={styleLocked}
                                    placeholder={DEFAULT_HOME_HEADING_SECONDARY}
                                  />
                                </div>
                                <div className="space-y-2">
                                  <Label>Team name</Label>
                                  <Input
                                    value={widget.chatConfig?.teamName || ""}
                                    onChange={(event) => {
                                      setPreviewMode("conversation");
                                      updateChatConfig({ teamName: event.target.value });
                                    }}
                                    disabled={styleLocked}
                                    placeholder="Support Team"
                                  />
                                </div>
                                <div className="space-y-2">
                                  <Label>Response status line</Label>
                                  <Input
                                    value={widget.chatConfig?.responseTime || ""}
                                    onChange={(event) => {
                                      setPreviewMode("conversation");
                                      updateChatConfig({ responseTime: event.target.value });
                                    }}
                                    disabled={styleLocked}
                                    placeholder="Usually responds in a few minutes"
                                  />
                                </div>
                                <div className="space-y-2 md:col-span-2">
                                  <Label>Input placeholder</Label>
                                  <Input
                                    value={widget.chatConfig?.inputPlaceholder || ""}
                                    onChange={(event) =>
                                      updateChatConfig({ inputPlaceholder: event.target.value })
                                    }
                                    disabled={styleLocked}
                                    placeholder="Type your message..."
                                  />
                                </div>
                                <div className="space-y-2 md:col-span-2 rounded-lg border border-border/70 bg-muted/20 p-3">
                                  <Label>Messages tab start button</Label>
                                  <Input
                                    value={widget.chatConfig?.startConversationLabel || ""}
                                    onChange={(event) => {
                                      setPreviewMode("messages");
                                      updateChatConfig({ startConversationLabel: event.target.value });
                                    }}
                                    disabled={styleLocked}
                                    placeholder="Start conversation"
                                  />
                                  <p className="mt-2 text-xs text-muted-foreground">
                                    Changes the button shown in the Messages tab when no conversation is open.
                                  </p>
                                </div>
                            </div>
                          </div>

                          <div className={`${accordionSurfaceClass} space-y-4`}>
                            <div>
                              <p className="text-sm font-semibold text-foreground">Actions</p>
                              <p className="mt-1 text-xs text-muted-foreground">Choose the optional tools shown on the widget home screen.</p>
                            </div>
                            <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
                              <div className="flex items-start justify-between gap-4">
                                <div>
                                  <p className="text-sm font-medium text-foreground">Help search</p>
                                  <p className="mt-1 text-xs text-muted-foreground">
                                    Let visitors search public and widget-only help articles.
                                  </p>
                                </div>
                                <Checkbox
                                  checked={widget.features?.helpSearch !== false}
                                  onCheckedChange={(checked) =>
                                    updateFeatures({ helpSearch: Boolean(checked) })
                                  }
                                  disabled={styleLocked}
                                  aria-label="Enable help search"
                                />
                              </div>
                            </div>

                            <div className="rounded-lg border border-border/70 bg-muted/20 p-3 space-y-4">
                              <div className="flex items-start justify-between gap-4">
                                <div>
                                  <p className="text-sm font-medium text-foreground">Custom CTA button</p>
                                  <p className="mt-1 text-xs text-muted-foreground">
                                    Add one optional button for booking, demos, or any external link.
                                  </p>
                                </div>
                                <Checkbox
                                  checked={widget.features?.scheduleDemo === true}
                                  onCheckedChange={(checked) =>
                                    updateFeatures({ scheduleDemo: Boolean(checked) })
                                  }
                                  disabled={styleLocked}
                                  aria-label="Show custom CTA button"
                                />
                              </div>
                              <div className="grid gap-4 md:grid-cols-2">
                                <div className="space-y-2 md:col-span-2">
                                  <Label>Text above button</Label>
                                  <Input
                                    value={widget.content.description || ""}
                                    onChange={(event) => {
                                      setPreviewMode("visitor");
                                      updateContent({ description: event.target.value });
                                    }}
                                    disabled={styleLocked || widget.features?.scheduleDemo !== true}
                                    placeholder="Book time with our team."
                                  />
                                </div>
                                <div className="space-y-2">
                                  <Label>Button label</Label>
                                  <Input
                                    value={widget.content.ctaText || ""}
                                    onChange={(event) => {
                                      setPreviewMode("visitor");
                                      updateContent({ ctaText: event.target.value });
                                    }}
                                    disabled={styleLocked || widget.features?.scheduleDemo !== true}
                                    placeholder="Book a demo"
                                  />
                                </div>
                                <div className="space-y-2">
                                  <Label>Booking source</Label>
                                  <Select
                                    value={bookingSource}
                                    onValueChange={(value) =>
                                      handleBookingSourceChange(value as BookingSource)
                                    }
                                    disabled={styleLocked || widget.features?.scheduleDemo !== true}
                                  >
                                    <SelectTrigger
                                      className="w-full"
                                      disabled={styleLocked || widget.features?.scheduleDemo !== true}
                                    >
                                      <SelectValue placeholder="Choose booking source" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {bookingSourceOptions.map((option) => (
                                        <SelectItem key={option.value} value={option.value}>
                                          {option.label}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                  {!hasConnectedCalendarProvider && (
                                    <p className="text-xs text-muted-foreground">
                                      Connect a Google or Microsoft calendar to use native booking.
                                    </p>
                                  )}
                                </div>
                                <div className="space-y-2 md:col-span-2">
                                  <Label>
                                    {bookingSource === "calendly"
                                      ? "Calendly URL"
                                      : bookingSource === "custom"
                                        ? "Custom URL"
                                      : "Booking URL"}
                                  </Label>
                                  <Input
                                    value={widget.integration?.calendlyUrl || ""}
                                    onChange={(event) =>
                                      updateIntegration({ calendlyUrl: event.target.value })
                                    }
                                    placeholder={
                                      bookingSource === "calendly"
                                        ? "https://calendly.com/your-team/30min"
                                        : bookingSource === "custom"
                                          ? "https://yourcompany.com/demo"
                                          : "https://your-booking-link"
                                    }
                                    disabled={styleLocked || widget.features?.scheduleDemo !== true}
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        </TabsContent>

                        <TabsContent value="styling" className="space-y-4 pt-3">
                          <Collapsible
                            open={styleAccordionOpen === "styling-brand-layout"}
                            onOpenChange={(isOpen) =>
                              handleStyleAccordionToggle("styling-brand-layout", isOpen)
                            }
                          >
                            <CollapsibleTrigger
                              className={accordionTriggerClass}
                              disabled={styleLocked}
                            >
                              <span>Brand and layout</span>
                              <ChevronDown
                                className={`h-4 w-4 text-muted-foreground transition-transform ${
                                  styleAccordionOpen === "styling-brand-layout" ? "rotate-180" : ""
                                }`}
                              />
                            </CollapsibleTrigger>
                            <CollapsibleContent className="pt-3 space-y-4">
                              <div className={`${accordionSurfaceClass} space-y-2`}>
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

                              <div className={`${accordionSurfaceClass} grid gap-4 md:grid-cols-4`}>
                                <div className="space-y-2">
                                  <Label>Theme</Label>
                                  <Select
                                    value={widget.design.theme}
                                    onValueChange={value => updateDesign({ theme: value as "light" | "dark" | "auto" })}
                                    disabled={styleLocked}
                                  >
                                    <SelectTrigger className="w-full" disabled={styleLocked}>
                                      <SelectValue placeholder="Choose theme" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="light">Light</SelectItem>
                                      <SelectItem value="dark">Dark</SelectItem>
                                      <SelectItem value="auto">Auto</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>

                                <div className="space-y-2">
                                  <Label>Border radius</Label>
                                  <Select
                                    value={currentRadiusPreset}
                                    onValueChange={value =>
                                      updateDesign({ borderRadius: radiusByPreset[value as RadiusPreset] })
                                    }
                                    disabled={styleLocked}
                                  >
                                    <SelectTrigger className="w-full" disabled={styleLocked}>
                                      <SelectValue placeholder="Choose radius" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="small">Small</SelectItem>
                                      <SelectItem value="medium">Medium</SelectItem>
                                      <SelectItem value="rounded">Rounded</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>

                                <div className="space-y-2">
                                <Label>Position</Label>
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
                                <Label>Home layout</Label>
                                  <Select
                                    value={widget.design.homeStyle || "hero"}
                                    onValueChange={value =>
                                      updateDesign({ homeStyle: value as "hero" | "clean" })
                                    }
                                    disabled={styleLocked}
                                  >
                                    <SelectTrigger className="w-full" disabled={styleLocked}>
                                      <SelectValue placeholder="Choose home style" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="hero">Hero (default)</SelectItem>
                                      <SelectItem value="clean">Clean</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>
                              </div>

                              <div className={`${accordionSurfaceClass} space-y-4 md:max-w-sm`}>
                                <Label>Launcher shape</Label>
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
                                    <SelectItem value="rounded-square">Soft square</SelectItem>
                                    <SelectItem value="circle">Circle</SelectItem>
                                  </SelectContent>
                                </Select>
                                <div className="space-y-2">
                                  <div className="flex items-center justify-between gap-3">
                                    <Label htmlFor="launcher-size">Launcher size</Label>
                                    <span className="text-xs text-muted-foreground">
                                      {normalizeLauncherSize(widget.design.launcher?.size || 56)}px
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-3">
                                    <Input
                                      id="launcher-size"
                                      type="range"
                                      min={MIN_LAUNCHER_SIZE}
                                      max={MAX_LAUNCHER_SIZE}
                                      step={2}
                                      value={normalizeLauncherSize(widget.design.launcher?.size || 56)}
                                      onChange={(event) =>
                                        updateLauncher({
                                          size: normalizeLauncherSize(Number(event.target.value))
                                        })
                                      }
                                      disabled={styleLocked}
                                      className="h-10"
                                    />
                                    <Input
                                      type="number"
                                      min={MIN_LAUNCHER_SIZE}
                                      max={MAX_LAUNCHER_SIZE}
                                      value={normalizeLauncherSize(widget.design.launcher?.size || 56)}
                                      onChange={(event) =>
                                        updateLauncher({
                                          size: normalizeLauncherSize(Number(event.target.value))
                                        })
                                      }
                                      disabled={styleLocked}
                                      className="w-20"
                                    />
                                  </div>
                                </div>
                                <div className="space-y-2">
                                  <Label>Icon color</Label>
                                  <div className="flex items-center gap-3">
                                    <Input
                                      type="color"
                                      value={widget.design.launcher?.iconColor || "#FFFFFF"}
                                      onChange={(event) =>
                                        updateLauncher({ iconColor: event.target.value })
                                      }
                                      className="h-10 w-14 p-1"
                                      disabled={styleLocked}
                                    />
                                    <Input
                                      value={widget.design.launcher?.iconColor || "#FFFFFF"}
                                      onChange={(event) =>
                                        updateLauncher({ iconColor: event.target.value })
                                      }
                                      disabled={styleLocked}
                                    />
                                  </div>
                                </div>
                              </div>
                            </CollapsibleContent>
                          </Collapsible>

                          <Collapsible
                            open={styleAccordionOpen === "styling-colors"}
                            onOpenChange={(isOpen) =>
                              handleStyleAccordionToggle("styling-colors", isOpen)
                            }
                          >
                            <CollapsibleTrigger
                              className={accordionTriggerClass}
                              disabled={styleLocked}
                            >
                              <span>Colors & fine tuning</span>
                              <ChevronDown
                                className={`h-4 w-4 text-muted-foreground transition-transform ${
                                  styleAccordionOpen === "styling-colors" ? "rotate-180" : ""
                                }`}
                              />
                            </CollapsibleTrigger>
                            <CollapsibleContent className="pt-3 space-y-4">
                              <div className={`${accordionSurfaceClass} space-y-4`}>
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
                        </TabsContent>
                      </Tabs>
                    </div>
                  </CardContent>
                </Card>
              )}

              {step === "behavior" && (
                <Card className={sectionCardClass}>
                  <CardContent className="space-y-5">
                    {behaviorLocked && (
                      <div className="builder-dashed-note rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                        Add your website first so routing, availability, and handoff behavior are configured for the right visitor experience.
                      </div>
                    )}

                    <div className="builder-surface rounded-lg p-4 space-y-4">
                      <div>
                        <p className="text-sm font-semibold text-foreground">Response mode</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Choose who answers first and what happens when visitors need help.
                        </p>
                      </div>
                      <div className="builder-response-mode-grid grid gap-2">
                        {[
                          { value: "human", label: "Human-Only", detail: "AI stays off. Every chat routes to the team." },
                          { value: "ai_first", label: "AI-first", detail: "AI answers first with human fallback." },
                          { value: "hybrid", label: "Hybrid", detail: "AI and team routing stay available together." }
                        ].map(option => {
                          const isSelected = routingMode === option.value;
                          return (
                            <button
                              key={option.value}
                              type="button"
                              disabled={behaviorLocked}
                              data-active={isSelected ? "true" : "false"}
                              onClick={() => handleRoutingModeChange(option.value as "human" | "ai_first" | "hybrid")}
                              className="builder-choice-card builder-response-mode-option rounded-lg border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              <span className="flex items-start justify-between gap-3">
                                <span>
                                  <span className="block text-sm font-semibold text-foreground">{option.label}</span>
                                  <span className="mt-1 block text-xs leading-5 text-muted-foreground">{option.detail}</span>
                                </span>
                                <span className="builder-response-mode-check" aria-hidden="true">
                                  <Check className="h-4 w-4" />
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      {routingMode !== "human" && (
                        <div className="builder-inline-note rounded-lg p-3 text-xs text-muted-foreground">
                          Human handoff, AI disclosure, and safe fallback behavior are included automatically when AI is the first responder.
                        </div>
                      )}
                    </div>

                    <div className="builder-surface rounded-lg p-4 space-y-4">
                      <div>
                        <p className="text-sm font-semibold text-foreground">Page visibility</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Decide where the messenger appears and keep it away from sensitive pages.
                        </p>
                      </div>
                      <div className="flex items-center justify-between gap-4 rounded-lg border border-border/70 bg-muted/20 px-3 py-3">
                        <div>
                          <p className="text-sm font-medium text-foreground">Show on all pages</p>
                          <p className="text-xs text-muted-foreground">When enabled, the messenger appears everywhere except hidden paths.</p>
                        </div>
                        <Checkbox
                          checked={visibility.showAllPages}
                          onCheckedChange={checked =>
                            updateVisibility({ showAllPages: checked })
                          }
                          disabled={behaviorLocked}
                        />
                      </div>
                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="space-y-2">
                          <Label>Only show when URL contains</Label>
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
                          <p className="text-xs text-muted-foreground">
                            Turn off Show on all pages to use these include paths.
                          </p>
                        </div>
                        <div className="space-y-2">
                          <Label>Hide when URL contains</Label>
                          <Input
                            value={visibility.hideContains?.join(", ") || ""}
                            onChange={event =>
                              updateVisibility({
                                hideContains: event.target.value
                                  .split(",")
                                  .map(value => value.trim())
                                  .filter(Boolean)
                              })
                            }
                            placeholder="/checkout, /login"
                            disabled={behaviorLocked}
                          />
                          <p className="text-xs text-muted-foreground">
                            Hidden paths always win, even when Show on all pages is enabled.
                          </p>
                        </div>
                      </div>
                      <div className="builder-inline-note rounded-lg p-3 text-xs text-muted-foreground">
                        <div>
                          Appears on: {visibility.showAllPages
                            ? "all pages"
                            : visibility.showContains?.length
                              ? visibility.showContains.join(", ")
                              : "no pages until an include path is added"}
                        </div>
                        <div>
                          Hidden on: {visibility.hideContains?.length ? visibility.hideContains.join(", ") : "no hidden paths"}
                        </div>
                      </div>
                    </div>

                  </CardContent>
                </Card>
              )}

              {step === "install" && (
                <>
                  <Card id="install-panel" className={sectionCardClass}>
                    <CardContent className="space-y-4">
                      {installLocked && (
                        <div className="builder-dashed-note rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                          Add your website first to unlock the install snippet.
                        </div>
                      )}
                      <p className="text-xs text-muted-foreground">Complete the install flow in order: add URL, install the code, and send a test ping.</p>
                      <div className="builder-surface rounded-lg p-4 space-y-2">
                        <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
                          Installation checklist
                        </p>
                        <div className="builder-install-step flex items-start gap-3 rounded-lg border px-3 py-3">
                          <Checkbox checked={hasConfiguredAllowedOrigins} disabled className="mt-0.5" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-foreground">1. Add and verify domain</p>
                            <p className="text-xs text-muted-foreground">
                              {hasConfiguredAllowedOrigins
                                ? `Verified for ${verifiedDomain || getDomainFromUrl(websiteUrl) || "your site"}`
                                : "Add your website URL to unlock the install code."}
                            </p>
                          </div>
                        </div>
                        <div className="builder-install-step flex items-start gap-3 rounded-lg border px-3 py-3">
                          <Checkbox checked={installStatus === "verified"} disabled className="mt-0.5" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-foreground">2. Send test ping</p>
                            <p className="text-xs text-muted-foreground">
                              {installStatus === "verified"
                                ? `Widget detected on ${verifiedDomain || "your domain"}`
                                : "Install the snippet and run a test ping to confirm detection."}
                            </p>
                          </div>
                        </div>
                        <div className="builder-install-step flex items-start gap-3 rounded-lg border px-3 py-3">
                          <Checkbox
                            checked={widget?.status === "active"}
                            disabled
                            className="mt-0.5"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-foreground">3. Messenger is active</p>
                            <p className="text-xs text-muted-foreground">
                              Your messenger is live from the start. Once installed, visitors can use it.
                            </p>
                          </div>
                        </div>
                      </div>
                      <div className="builder-surface rounded-lg p-4 space-y-3">
                        <div className="space-y-2">
                          <Label htmlFor="install-website-url">Website URL</Label>
                          <div className="flex flex-col gap-2 sm:flex-row">
                            <Input
                              id="install-website-url"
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
                              Verify domain
                            </Button>
                          </div>
                          {verificationError && (
                            <p className="text-xs text-destructive">{verificationError}</p>
                          )}
                          {!hasConfiguredAllowedOrigins && (
                            <p className="text-xs text-amber-700 dark:text-amber-300">
                              Verify a domain to unlock install code.
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="builder-surface rounded-lg p-4 space-y-3">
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
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={installLocked || !hasConfiguredAllowedOrigins || installStatus === "checking"}
                            onClick={handleTestPing}
                            data-tour="tour-messenger-test-ping"
                          >
                            Send test ping
                          </Button>
                        </div>
                      </div>
                      {hasConfiguredAllowedOrigins ? (
                      <Tabs
                        value={installVariant}
                        onValueChange={value => setInstallVariant(value as InstallVariant)}
                      >
                        <TabsList className="builder-install-tabs h-auto w-fit gap-1 rounded-none border-b border-border/60 bg-transparent p-0">
                          <TabsTrigger
                            value="script"
                            className={installTabTriggerClass}
                          >
                            Script
                          </TabsTrigger>
                          <TabsTrigger
                            value="react"
                            className={installTabTriggerClass}
                          >
                            React
                          </TabsTrigger>
                          <TabsTrigger
                            value="next"
                            className={installTabTriggerClass}
                          >
                            Next.js
                          </TabsTrigger>
                          <TabsTrigger
                            value="webflow"
                            className={installTabTriggerClass}
                          >
                            Webflow
                          </TabsTrigger>
                        </TabsList>
                        <div className="space-y-3 pt-3">
                          <div className="builder-code-block rounded-md p-3 text-xs font-mono break-all">
                            {installSnippets[installVariant]}
                          </div>
                        </div>
                  </Tabs>
                  ) : (
                    <div className="builder-dashed-note rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                      Domain verification required before code is shown.
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      onClick={handleCopyInstall}
                      disabled={installLocked || !hasConfiguredAllowedOrigins}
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
                      size="sm"
                      variant="ghost"
                      onClick={() => setSendToDevOpen(true)}
                      disabled={installLocked || !hasConfiguredAllowedOrigins}
                    >
                      Send to dev
                    </Button>
                  </div>
                  <div className="builder-surface rounded-lg p-4 space-y-3">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium">Messenger status</p>
                        <p className="text-xs text-muted-foreground">
                          Active by default. Edit it here, then copy the code into your site.
                        </p>
                      </div>
                      <Badge variant="secondary" className="text-xs">
                        Active
                      </Badge>
                    </div>
                    {!hasConfiguredAllowedOrigins && (
                      <div className="text-xs text-amber-700 dark:text-amber-300">
                        Add and verify a domain in Connect before installing the snippet.
                      </div>
                    )}
                    {installStatus !== "verified" && (
                      <div className="text-xs text-muted-foreground">
                        After installing the snippet, run Send test ping to confirm detection.
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </>
          )}
                  </div>
                </div>

                <div className={`builder-preview-column self-start ${embedded ? "md:-mt-5" : "lg:sticky lg:top-20"}`}>
                  <div ref={previewRef} className="flex flex-col w-full max-w-[520px] mx-auto gap-3">
                    {!embedded && (
                      <div className="w-full max-w-[520px] mx-auto flex items-center justify-center">
                        <div className="builder-theme-switch" data-theme={selectedTheme}>
                          <span className="builder-theme-thumb" aria-hidden="true" />
                          <button
                            type="button"
                            onClick={() => updateDesign({ theme: "light" })}
                            disabled={styleLocked}
                            data-active={selectedTheme === "light" ? "true" : "false"}
                            className={`builder-theme-option ${styleLocked ? "cursor-not-allowed opacity-60" : ""}`}
                            aria-label="Light theme"
                          >
                            <Sun className="h-3.5 w-3.5" />
                            Light
                          </button>
                          <button
                            type="button"
                            onClick={() => updateDesign({ theme: "dark" })}
                            disabled={styleLocked}
                            data-active={selectedTheme === "dark" ? "true" : "false"}
                            className={`builder-theme-option ${styleLocked ? "cursor-not-allowed opacity-60" : ""}`}
                            aria-label="Dark theme"
                          >
                            <Moon className="h-3.5 w-3.5" />
                            Dark
                          </button>
                          <button
                            type="button"
                            onClick={() => updateDesign({ theme: "auto" })}
                            disabled={styleLocked}
                            data-active={selectedTheme === "auto" ? "true" : "false"}
                            className={`builder-theme-option ${styleLocked ? "cursor-not-allowed opacity-60" : ""}`}
                            aria-label="Automatic theme"
                          >
                            <Wand2 className="h-3.5 w-3.5" />
                            Auto
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex-1 min-h-0 flex items-start justify-center">
                      <div
                        className={`builder-preview-frame overflow-hidden rounded-[20px] ${previewFrameClass}`}
                      >
                        <FullWidgetPreview
                          widget={previewWidget || widget}
                          className={`${previewBodyClass} border-0 rounded-none shadow-none`}
                          previewState={previewState}
                          theme={previewTheme}
                          previewScenario={previewScenario}
                          previewMode={previewMode}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
      <Dialog open={sendToDevOpen} onOpenChange={setSendToDevOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Send install code</DialogTitle>
            <DialogDescription>
              Send the widget snippet directly to your developer.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="send-to-dev-email">Developer email</Label>
            <Input
              id="send-to-dev-email"
              type="email"
              placeholder="dev@company.com"
              value={devEmail}
              onChange={event => setDevEmail(event.target.value)}
              disabled={emailSending}
            />
          </div>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => setSendToDevOpen(false)}
              disabled={emailSending}
            >
              Cancel
            </Button>
            <Button onClick={handleEmailInstall} isLoading={emailSending}>
              Send
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Toaster />
    </div>
  );
}
