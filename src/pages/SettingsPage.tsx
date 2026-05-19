import { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback, type ComponentType, type ElementType, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Users,
  Settings,
  CreditCard,
  Building,
  Zap,
  User,
  BookOpen,
  ShieldCheck,
  Search,
  ChevronRight,
  Command,
  SlidersHorizontal,
  LayoutGrid,
  Lock,
  Clock,
  Workflow,
  Mail,
  Activity,
  Brain,
  MessagesSquare,
  Sparkles,
  ClipboardList,
  Bot,
  Plus,
  Trash2,
  Inbox
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getCurrentUserId } from "@/services/permissions";
import { getCurrentUserTeam, Team, updateTeam } from "@/services/teams";
import { getTeamMembers, isTeamAdmin } from "@/services/teamMembers";
import { getAIEntitlement } from "@/services/entitlements";
import {
  ensurePrimaryWidget,
  getWidgets,
  deleteWidget,
  updateWidgetRouting,
  type Widget
} from "@/services/widgets";
import { getAgents } from "@/services/agents";
import type { AgentConfig } from "@/types/agent";
import { WidgetBuilderPage } from "@/pages/WidgetBuilderPage";
import { AgentBuilderPage } from "@/pages/AgentBuilderPage";

import { TeamMembersList } from "@/components/team/team-members-list";
import { ProfileSettings } from "@/components/settings/profile-settings";
import { NotificationSettings } from "@/components/settings/notification-settings";
import { IntegrationsSettings } from "@/components/settings/integrations-settings";
import { BillingSettings } from "@/components/settings/billing-settings";
import { KnowledgeBaseSettings } from "@/components/settings/knowledge-base-settings";
import { HelpCenterSettings } from "@/components/settings/help-center-settings";
import { WorkflowsSettings } from "@/components/settings/workflows-settings";
import { AuditLog } from "@/components/settings/audit-log";
import { EmailSettings } from "@/components/settings/email-settings";
import { PrivacySettings } from "@/components/settings/privacy-settings";
import { AIUsageLimits } from "@/components/settings/ai-usage-limits";
import { ActivationChecklist } from "@/components/settings/activation-checklist";
import { InboxSetupFlow } from "@/components/settings/inbox-setup-flow";
import { trackCanonicalEvent } from "@/services/lifecycle";
import { uploadFile } from "@/services/fileUpload";
import { listTeamMailboxes, updateTeamInboxConfiguration, type MailboxSummary } from "@/services/microsoftMail";
import { getConnectionStatus, getRoutingEligibilityStatus, getVisibilityStatus } from "@/config/inbox-status";
import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { toast } from "@/components/ui/use-toast";
import { launchFlags } from "@/config/launch-flags";

type PrimaryAction = {
  label: string;
  onClick?: () => void;
  icon?: ElementType;
};

type SettingsSection = {
  id: string;
  title: string;
  description: string;
  icon: ElementType;
  component: ComponentType;
  keywords?: string[];
  primaryAction?: PrimaryAction;
};

type SettingsCategory = {
  id: string;
  title: string;
  icon: ElementType;
  sections: SettingsSection[];
};

type SearchIndexItem = SettingsSection & {
  categoryId: string;
  categoryTitle: string;
};

const fontStack = "\"Sora\", \"Space Grotesk\", \"IBM Plex Sans\", \"Helvetica Neue\", \"Segoe UI\", sans-serif";

const legacySectionMap: Record<string, string> = {
  notifications: "preferences",
  appearance: "preferences",
  "billing-settings": "billing",
  "credit-usage": "billing",
  plan: "general",
  users: "team-members",
  "email-settings": "channels-email",
  "inbox-setup": "channels-inbox-setup",
  "email-onboarding": "channels-inbox-setup",
  "knowledge-base": "ai-knowledge",
  "ai-limits": "ai-limits",
  rules: "workflows",
  sla: "team-sla-policy",
  "sla-routing": "team-sla-policy",
  proactive: "workflows",
  "proactive-messages": "workflows",
  "message-proactively": "workflows",
  privacy: "data-retention",
  security: "audit-log",
  "auth-sessions": "audit-log",
  "developer-access": "integrations",
  "roles-permissions": "team-members",
  "system-status": "general",
  "ai-features": "workflows",
  widgets: "channels-messenger",
  messenger: "channels-messenger",
  "team-inboxes": "channels-team-inboxes",
  inboxes: "channels-inboxes",
  agents: "channels-agents",
};

const resolveSectionParam = (search: string): { raw: string | null; normalized: string | null } => {
  const raw = new URLSearchParams(search).get("section");
  if (!raw) return { raw: null, normalized: null };
  return { raw, normalized: legacySectionMap[raw] || raw };
};

type SectionCardProps = {
  title?: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
};

function SectionCard({ title, description, action, children }: SectionCardProps) {
  const hasHeader = Boolean(title || description || action);
  return (
    <section className="settings-glass rounded-2xl bg-card p-6 shadow-[0_24px_60px_-40px_rgba(2,6,23,0.85)] backdrop-blur-2xl">
      {hasHeader && (
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            {title && <h3 className="text-lg font-semibold text-foreground">{title}</h3>}
            {description && <p className="text-sm text-muted-foreground">{description}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={hasHeader ? "mt-6" : undefined}>{children}</div>
    </section>
  );
}

function PreferencesSettings() {
  return (
    <div className="space-y-8">
      <NotificationSettings />
    </div>
  );
}

type SecuritySettingsProps = {
  teamId: string | null;
};

type WorkspaceGeneralSettingsProps = {
  team: Team | null;
  onTeamUpdated: (patch: Partial<Team>) => void;
};

function WorkspaceGeneralSettings({ team, onTeamUpdated }: WorkspaceGeneralSettingsProps) {
  const [workspaceName, setWorkspaceName] = useState(team?.name || "");
  const [logoUrl, setLogoUrl] = useState(team?.logoUrl || "");
  const [isSavingName, setIsSavingName] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isRemovingLogo, setIsRemovingLogo] = useState(false);

  useEffect(() => {
    setWorkspaceName(team?.name || "");
    setLogoUrl(team?.logoUrl || "");
  }, [team?.id, team?.name, team?.logoUrl]);

  const handleSaveName = async () => {
    const nextName = workspaceName.trim();
    if (!team?.id || !nextName || nextName === team.name) return;
    setIsSavingName(true);
    try {
      await updateTeam(team.id, { name: nextName });
      onTeamUpdated({ name: nextName });
      toast({
        title: "Workspace updated",
        description: "Workspace name saved.",
      });
    } catch (error) {
      console.error("Failed to update workspace name:", error);
      toast({
        title: "Could not save workspace name",
        description: "Try again in a moment.",
        type: "error",
      });
    } finally {
      setIsSavingName(false);
    }
  };

  const handleLogoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.currentTarget.value = "";
    if (!file || !team?.id) return;
    if (!file.type.startsWith("image/")) {
      toast({
        title: "Invalid file",
        description: "Please upload an image file.",
        type: "warning",
      });
      return;
    }

    setIsUploadingLogo(true);
    try {
      const uploaded = await uploadFile(file, `workspace-logos/${team.id}`);
      await updateTeam(team.id, { logoUrl: uploaded.url });
      onTeamUpdated({ logoUrl: uploaded.url });
      setLogoUrl(uploaded.url);
      toast({
        title: "Logo updated",
        description: "Workspace logo saved.",
      });
    } catch (error) {
      console.error("Failed to upload workspace logo:", error);
      toast({
        title: "Could not upload logo",
        description: "Try again with a smaller image.",
        type: "error",
      });
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleRemoveLogo = async () => {
    if (!team?.id || !logoUrl) return;
    setIsRemovingLogo(true);
    try {
      await updateTeam(team.id, { logoUrl: "" });
      onTeamUpdated({ logoUrl: "" });
      setLogoUrl("");
      toast({
        title: "Logo removed",
        description: "Workspace logo cleared.",
      });
    } catch (error) {
      console.error("Failed to remove workspace logo:", error);
      toast({
        title: "Could not remove logo",
        description: "Try again in a moment.",
        type: "error",
      });
    } finally {
      setIsRemovingLogo(false);
    }
  };

  return (
    <SectionCard>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-3">
          <Label htmlFor="workspace-name">Workspace name</Label>
          <Input
            id="workspace-name"
            value={workspaceName}
            onChange={(event) => setWorkspaceName(event.target.value)}
            placeholder="Acme Support"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={handleSaveName}
              isLoading={isSavingName}
              disabled={!workspaceName.trim() || workspaceName.trim() === (team?.name || "").trim()}
              className="bg-primary text-primary-foreground shadow-none hover:bg-primary/90"
            >
              Save workspace name
            </Button>
            {team?.subscriptionStatus && (
              <span className="text-xs text-muted-foreground">
                Plan status: {team.subscriptionStatus}
              </span>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <Label>Workspace logo</Label>
          <div className="flex items-center gap-4 rounded-xl border border-border bg-muted/30 p-3">
            <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl border border-border bg-card">
              {logoUrl ? (
                <img src={logoUrl} alt="Workspace logo" className="h-full w-full object-cover" />
              ) : (
                <Building className="h-6 w-6 text-muted-foreground" />
              )}
            </div>
            <div className="space-y-2">
              <label className="inline-flex cursor-pointer items-center rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition hover:bg-muted">
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleLogoUpload}
                  disabled={isUploadingLogo}
                />
                {isUploadingLogo ? "Uploading..." : "Upload logo"}
              </label>
              {logoUrl && (
                <button
                  type="button"
                  onClick={handleRemoveLogo}
                  disabled={isRemovingLogo}
                  className="block text-xs text-muted-foreground transition hover:text-foreground disabled:opacity-60"
                >
                  {isRemovingLogo ? "Removing..." : "Remove logo"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </SectionCard>
  );
}

function AuditLogSettings({ teamId }: SecuritySettingsProps) {
  return (
    <SectionCard>
      <AuditLog teamId={teamId} />
    </SectionCard>
  );
}

type SettingsHomeProps = {
  onNavigate: (sectionId: string) => void;
  isAdmin: boolean;
  teamId: string | null;
  showInboxes: boolean;
  showAutomation: boolean;
  showIntegrations: boolean;
};

function SettingsHome({
  onNavigate,
  isAdmin,
  teamId,
  showInboxes,
  showAutomation,
  showIntegrations
}: SettingsHomeProps) {
  const categoryHighlights = [
    {
      id: "general",
      label: "Workspace",
      description: "Workspace profile and billing.",
      icon: Building
    },
    {
      id: "channels-messenger",
      label: "Messenger",
      description: "Website widget setup, style, routing, and install.",
      icon: MessagesSquare
    },
    {
      id: "channels-agents",
      label: "AI agent",
      description: "Company context, knowledge, booking, and handoff.",
      icon: Bot
    },
    {
      id: "team-members",
      label: "Team",
      description: "Teammates, roles, and access.",
      icon: Users
    },
    {
      id: "help-center",
      label: "Knowledge",
      description: "Help Center and AI knowledge.",
      icon: BookOpen
    },
    {
      id: "audit-log",
      label: "Security & Compliance",
      description: "Audit log and retention controls.",
      icon: ShieldCheck
    },
    {
      id: "profile",
      label: "Personal",
      description: "Profile and personal preferences.",
      icon: User
    },
    ...(showInboxes
      ? [
          {
            id: "channels-inbox-setup",
            label: "Inboxes",
            description: "Set up and manage Team and Personal inboxes.",
            icon: Inbox
          }
        ]
      : []),
    ...(showAutomation
      ? [
          {
            id: "workflows",
            label: "Automation",
            description: "Rules, routing, and proactive workflows.",
            icon: Sparkles
          }
        ]
      : []),
    ...(showIntegrations
      ? [
          {
            id: "integrations",
            label: "Integrations",
            description: "Connected apps and API access.",
            icon: Zap
          }
        ]
      : [])
  ].filter((category) => isAdmin || category.id === "profile");

  return (
    <div className="space-y-8">
      {isAdmin && (
        <ActivationChecklist teamId={teamId} onNavigate={onNavigate} />
      )}

      {!isAdmin && (
        <SectionCard
          title="Workspace access"
          description="You have limited access to workspace settings."
        >
          <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
            Contact a workspace admin to request access to billing, security, channels, and automation settings.
          </div>
        </SectionCard>
      )}

      {categoryHighlights.length > 0 && (
        <SectionCard
          title="Browse categories"
          description="Jump to a settings area based on what you need to configure."
        >
          <div className="grid gap-3 md:grid-cols-2">
            {categoryHighlights.map((category) => {
              const Icon = category.icon;
              return (
                <button
                  key={category.id}
                  onClick={() => onNavigate(category.id)}
                  className="settings-home-card group flex items-start gap-3 rounded-xl border border-border bg-card p-4 text-left transition hover:border-border/80 hover:bg-muted/40"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-muted/30 text-foreground">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-foreground">{category.label}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{category.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </SectionCard>
      )}
    </div>
  );
}

type BillingTab = "plan" | "usage" | "invoices" | "payments";

function BillingHub({ hasAIUsage }: { hasAIUsage: boolean }) {
  const [activeTab, setActiveTab] = useState<BillingTab>("plan");

  const tabs = [
    { id: "plan" as const, label: "Plan", targetId: "billing-plan" },
    { id: "usage" as const, label: "Usage", targetId: "billing-usage", disabled: !hasAIUsage },
    { id: "invoices" as const, label: "Invoices", targetId: "billing-invoices" },
    { id: "payments" as const, label: "Payment methods", targetId: "billing-payment-methods" },
  ];

  const handleTabClick = (tab: (typeof tabs)[number]) => {
    if (tab.disabled) return;
    setActiveTab(tab.id);
    const target = document.getElementById(tab.targetId);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div className="space-y-8">
      <div className="settings-tabs flex flex-wrap items-center gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => handleTabClick(tab)}
            disabled={tab.disabled}
            data-active={activeTab === tab.id}
            className={`settings-tab-button group flex items-center gap-2 rounded-full border border-transparent bg-transparent px-4 py-2 text-xs font-semibold transition ${
              activeTab === tab.id
                ? "text-foreground shadow-none"
                : "text-muted-foreground hover:text-foreground shadow-none"
            } ${tab.disabled ? "cursor-not-allowed opacity-60" : ""}`}
          >
            <span>{tab.label}</span>
            {tab.disabled && (
              <span className="rounded-full border border-amber-500/20 bg-amber-500/5 px-2 py-0.5 text-[10px] text-amber-200">
                Upgrade
              </span>
            )}
          </button>
        ))}
      </div>
      <BillingSettings showUsage={hasAIUsage} />
    </div>
  );
}

function InboxesChannelSettings({ team }: { team: Team | null }) {
  const navigate = useNavigate();
  const [mailboxes, setMailboxes] = useState<MailboxSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [defaultFromAddress, setDefaultFromAddress] = useState("");
  const [fromAddressByMailboxId, setFromAddressByMailboxId] = useState<Record<string, string>>({});

  const activeTeamInboxes = useMemo(() => {
    if (!Array.isArray(team?.teamInboxes)) return [];
    return team.teamInboxes.filter((inbox) => inbox?.id && inbox?.status !== "invalid");
  }, [team?.teamInboxes]);

  const teamInboxByMailboxId = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    for (const inbox of activeTeamInboxes) {
      const mailboxId = (inbox.mailboxId || "").trim();
      if (mailboxId) {
        map.set(mailboxId, { id: inbox.id, name: inbox.name || "Team Inbox" });
      }
    }
    return map;
  }, [activeTeamInboxes]);

  const teamInboxByMailboxAddress = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    for (const inbox of activeTeamInboxes) {
      const mailboxAddress = (inbox.mailboxAddress || "").trim().toLowerCase();
      if (mailboxAddress) {
        map.set(mailboxAddress, { id: inbox.id, name: inbox.name || "Team Inbox" });
      }
    }
    return map;
  }, [activeTeamInboxes]);

  const resolvedInboxes = useMemo(
    () =>
      mailboxes.map((mailbox) => {
        const byId = teamInboxByMailboxId.get(mailbox.id);
        const byAddress = teamInboxByMailboxAddress.get((mailbox.mailboxAddress || "").trim().toLowerCase());
        return {
          mailbox,
          mappedTeamInbox: byId || byAddress || null
        };
      }),
    [mailboxes, teamInboxByMailboxAddress, teamInboxByMailboxId]
  );

  useEffect(() => {
    if (!team?.id) {
      setMailboxes([]);
      return;
    }
    let mounted = true;
    const load = async () => {
      setLoading(true);
      try {
        const items = await listTeamMailboxes(team.id);
        if (!mounted) return;
        setMailboxes(items);
      } catch (error) {
        console.error("Failed to load inbox mailboxes:", error);
        if (mounted) setMailboxes([]);
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void load();
    return () => {
      mounted = false;
    };
  }, [team?.id]);

  useEffect(() => {
    if (!team?.id) {
      setDefaultFromAddress("");
      setFromAddressByMailboxId({});
      return;
    }
    let mounted = true;
    const loadEmailSettings = async () => {
      try {
        const settingsSnap = await getDocs(collection(db, "teams", team.id, "emailSettings"));
        if (!mounted) return;
        const scopedFromAddress: Record<string, string> = {};
        let nextDefaultFromAddress = "";
        settingsSnap.forEach((snapshot) => {
          const data = snapshot.data() as { defaultAlias?: string };
          const alias = (data.defaultAlias || "").trim();
          if (!alias) return;
          if (snapshot.id === "default") {
            nextDefaultFromAddress = alias;
            return;
          }
          if (!snapshot.id.startsWith("mailbox_")) return;
          const mailboxId = snapshot.id.slice("mailbox_".length).trim();
          if (!mailboxId) return;
          scopedFromAddress[mailboxId] = alias;
        });
        setDefaultFromAddress(nextDefaultFromAddress);
        setFromAddressByMailboxId(scopedFromAddress);
      } catch (error) {
        console.error("Failed to load inbox from-address settings:", error);
        if (!mounted) return;
        setDefaultFromAddress("");
        setFromAddressByMailboxId({});
      }
    };
    void loadEmailSettings();
    return () => {
      mounted = false;
    };
  }, [team?.id]);

  const teamMailboxCount = resolvedInboxes.filter((item) => item.mailbox.type !== "personal").length;
  const personalMailboxCount = resolvedInboxes.filter((item) => item.mailbox.type === "personal").length;

  return (
    <SectionCard
      title="Inboxes"
      description="Your inboxes are the primary objects. Team Inbox is the recommended shared support model."
      action={
        <Button size="sm" variant="outline" onClick={() => navigate("/settings?section=channels-inbox-setup")}>
          Open Inbox setup
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-4 py-3 text-xs text-slate-300">
          Use Inbox setup to create Team Inboxes for shared support. This page lists configured inboxes and opens per-inbox settings.
          <div className="mt-2 text-[11px] text-slate-400">
            Setup flow: confirm Team Inbox, connect Outlook, choose from address, then apply visibility.
          </div>
        </div>

        <div className="grid gap-2 md:grid-cols-3">
          <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-300">
            <span className="font-semibold text-slate-100">Connected inboxes:</span> {resolvedInboxes.length}
          </div>
          <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-300">
            <span className="font-semibold text-slate-100">Team Inbox eligible:</span> {teamMailboxCount}
          </div>
          <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-300">
            <span className="font-semibold text-slate-100">Personal only:</span> {personalMailboxCount}
          </div>
        </div>

        {loading && (
          <div className="rounded-xl border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">
            Loading inboxes...
          </div>
        )}

        {!loading && resolvedInboxes.length === 0 && (
          <div className="rounded-xl border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">
            No inboxes connected yet. Start with Inbox setup.
          </div>
        )}

        {!loading && resolvedInboxes.length > 0 && (
          <div className="space-y-2">
            {resolvedInboxes.map(({ mailbox, mappedTeamInbox }) => {
              const isPersonal = mailbox.type === "personal";
              const connectionStatus = getConnectionStatus(Boolean(mailbox.mailboxAddress), mailbox.status || null);
              const visibilityStatus = getVisibilityStatus(mailbox.type || "unknown");
              const routingStatus = getRoutingEligibilityStatus(mailbox.type || "unknown");
              const ownershipLabel = isPersonal
                ? "Personal Inbox"
                : mappedTeamInbox
                ? `Team Inbox · ${mappedTeamInbox.name}`
                : "Team Inbox";
              const fromAddress =
                (fromAddressByMailboxId[mailbox.id] || defaultFromAddress || mailbox.mailboxAddress || "").trim();

              const sendingHref = `/settings?section=channels-email&mailboxId=${encodeURIComponent(mailbox.id)}`;
              return (
                <div key={mailbox.id} className="rounded-xl border border-border bg-card px-4 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-foreground">
                          {(mailbox.displayName || mailbox.mailboxAddress || "Inbox").trim()}
                        </span>
                        <Badge variant="outline" className="border-white/15 text-[10px] text-slate-200">
                          {ownershipLabel}
                        </Badge>
                      </div>
                      <div className="text-xs text-muted-foreground truncate">
                        Connected mailbox: {mailbox.mailboxAddress || "No mailbox address"}
                      </div>
                      <div className="text-xs text-muted-foreground truncate">
                        From address: {fromAddress || "Not configured"}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Badge variant={connectionStatus.tone}>{connectionStatus.label}</Badge>
                        <Badge variant={visibilityStatus.tone}>{visibilityStatus.label}</Badge>
                        <Badge variant={routingStatus.tone}>{routingStatus.label}</Badge>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" onClick={() => navigate(sendingHref)}>
                        Email settings
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={isPersonal}
                        onClick={() => navigate("/settings?section=channels-team-inboxes")}
                      >
                        Team Inbox routing
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </SectionCard>
  );
}

function TeamInboxesChannelSettings({
  team,
  onTeamUpdated
}: {
  team: Team | null;
  onTeamUpdated: (patch: Partial<Team>) => void;
}) {
  type TeamInboxRoutingMode = 'manual' | 'default_owner' | 'round_robin';

  const navigate = useNavigate();
  const [newInboxName, setNewInboxName] = useState("");
  const [newMailboxId, setNewMailboxId] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [removingInboxId, setRemovingInboxId] = useState<string | null>(null);
  const [updatingInboxId, setUpdatingInboxId] = useState<string | null>(null);
  const [availableMailboxes, setAvailableMailboxes] = useState<MailboxSummary[]>([]);
  const [isLoadingMailboxes, setIsLoadingMailboxes] = useState(false);
  const [assigneeOptions, setAssigneeOptions] = useState<Array<{ userId: string; label: string }>>([]);

  const mailboxTypeLabel = (type?: MailboxSummary["type"]) => getVisibilityStatus(type || "unknown").label;

  const selectedNewMailbox = useMemo(
    () => availableMailboxes.find((mailbox) => mailbox.id === newMailboxId) || null,
    [availableMailboxes, newMailboxId]
  );
  const teamRoutingMailboxes = useMemo(
    () => availableMailboxes.filter((mailbox) => mailbox.type !== "personal"),
    [availableMailboxes]
  );
  const hasOnlyPersonalMailboxes = availableMailboxes.length > 0 && teamRoutingMailboxes.length === 0;

  const mailboxTypeById = useMemo(() => {
    return new Map(availableMailboxes.map((mailbox) => [mailbox.id, mailbox.type || "unknown"]));
  }, [availableMailboxes]);

  const teamInboxes = useMemo(() => {
    return Array.isArray(team?.teamInboxes)
      ? team.teamInboxes
          .filter((inbox) => inbox?.id && inbox?.name)
          .filter((inbox) => inbox.status !== "invalid")
          .map((inbox) => ({
            id: inbox.id,
            name: inbox.name,
            channelType: inbox.channelType || 'email',
            mailboxId: inbox.mailboxId || "",
            mailboxAddress: inbox.mailboxAddress || "",
            mailboxDisplayName: inbox.mailboxDisplayName || "",
            routingMode: (inbox.routingMode || 'manual') as TeamInboxRoutingMode,
            defaultAssigneeUserId: inbox.defaultAssigneeUserId || ""
          }))
      : [];
  }, [team?.teamInboxes]);
  const invalidTeamInboxes = useMemo(() => {
    return Array.isArray(team?.teamInboxes)
      ? team.teamInboxes.filter((inbox) => inbox?.id && inbox?.status === "invalid")
      : [];
  }, [team?.teamInboxes]);

  useEffect(() => {
    if (!team?.id) return;
    let isMounted = true;
    const loadMailboxes = async () => {
      setIsLoadingMailboxes(true);
      try {
        const mailboxes = await listTeamMailboxes(team.id);
        if (!isMounted) return;
        setAvailableMailboxes(mailboxes);
        const routableMailboxes = mailboxes.filter((mailbox) => mailbox.type !== "personal");
        const preferredMailboxId =
          routableMailboxes.find((mailbox) => mailbox.id === team.defaultMailboxId)?.id ||
          routableMailboxes[0]?.id ||
          "";
        const currentIsRoutable = routableMailboxes.some((mailbox) => mailbox.id === newMailboxId);
        if (!newMailboxId || !currentIsRoutable) {
          setNewMailboxId(preferredMailboxId);
        }
      } catch (error) {
        console.error("Failed to load mailboxes:", error);
      } finally {
        if (isMounted) {
          setIsLoadingMailboxes(false);
        }
      }
    };

    void loadMailboxes();
    return () => {
      isMounted = false;
    };
  }, [newMailboxId, team?.id, team?.defaultMailboxId]);

  useEffect(() => {
    if (!team?.id) return;
    let isMounted = true;
    const loadAssigneeOptions = async () => {
      try {
        const members = await getTeamMembers(team.id);
        const options = await Promise.all(
          members.map(async (member) => {
            const userSnap = await getDoc(doc(db, "users", member.userId));
            const userData = userSnap.exists() ? (userSnap.data() as { displayName?: string; email?: string }) : null;
            return {
              userId: member.userId,
              label: userData?.displayName || userData?.email || member.userId
            };
          })
        );
        if (!isMounted) return;
        setAssigneeOptions(
          options
            .filter((option) => option.userId)
            .sort((a, b) => a.label.localeCompare(b.label))
        );
      } catch (error) {
        console.error("Failed to load assignees for team inbox routing:", error);
      }
    };

    void loadAssigneeOptions();
    return () => {
      isMounted = false;
    };
  }, [team?.id]);

  const persistTeamInboxes = async (
    nextInboxes: Array<{
      id: string;
      name: string;
      channelType?: 'email' | 'chat';
      mailboxId?: string;
      mailboxAddress?: string;
      mailboxDisplayName?: string;
      routingMode?: TeamInboxRoutingMode;
      defaultAssigneeUserId?: string;
    }>
  ) => {
    if (!team?.id) return;
    setIsSaving(true);
    try {
      const response = await updateTeamInboxConfiguration({
        teamId: team.id,
        teamInboxes: nextInboxes
      });
      onTeamUpdated({
        teamInboxes: response.teamInboxes as Team["teamInboxes"],
        ...(response.defaultMailboxId ? { defaultMailboxId: response.defaultMailboxId } : {})
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddInbox = async () => {
    const name = newInboxName.trim();
    if (!name || !team?.id) return;
    if (availableMailboxes.length === 0) {
      toast({
        title: "Connect Outlook first",
        description: "Connect an Outlook mailbox first. Team Inbox mailboxes are best for support routing.",
        type: "warning",
      });
      return;
    }
    if (hasOnlyPersonalMailboxes) {
      toast({
        title: "Team Inbox mailbox required",
        description: "Team Inbox routing requires a Team Inbox mailbox. Personal Inbox mailboxes stay personal only.",
        type: "warning",
      });
      return;
    }
    if (!newMailboxId) {
      toast({
        title: "Mailbox required",
        description: "Choose which Outlook mailbox this team inbox should use.",
        type: "warning",
      });
      return;
    }

    const alreadyExists = teamInboxes.some(
      (inbox) => inbox.name.trim().toLowerCase() === name.toLowerCase()
    );
    if (alreadyExists) {
      toast({
        title: "Inbox already exists",
        description: "Use a unique team inbox name.",
        type: "warning",
      });
      return;
    }
    const mappedMailbox = availableMailboxes.find((mailbox) => mailbox.id === newMailboxId);
    if (!mappedMailbox) {
      toast({
        title: "Mailbox not found",
        description: "Select a valid mailbox for this team inbox.",
        type: "warning",
      });
      return;
    }
    if (mappedMailbox.type === "personal") {
      toast({
        title: "Team Inbox mailbox required",
        description: "Personal mailboxes cannot be used for Team Inbox routing.",
        type: "warning",
      });
      return;
    }
    const nextInboxes = [
      ...teamInboxes,
      {
        id: `inbox_${Date.now().toString(36)}`,
        name,
        channelType: 'email' as const,
        mailboxId: mappedMailbox.id,
        mailboxAddress: mappedMailbox.mailboxAddress,
        mailboxDisplayName: mappedMailbox.displayName || "",
        routingMode: 'manual' as TeamInboxRoutingMode,
        defaultAssigneeUserId: ""
      }
    ];
    try {
      await persistTeamInboxes(nextInboxes);
      setNewInboxName("");
      toast({
        title: "Team inbox added",
        description: `${name} is now available in Inbox.`,
      });
    } catch (error) {
      console.error("Failed to add team inbox:", error);
      toast({
        title: "Could not add team inbox",
        description: "Try again in a moment.",
        type: "error",
      });
    }
  };

  const handleRemoveInbox = async (inboxId: string) => {
    if (!team?.id) return;
    const target = teamInboxes.find((inbox) => inbox.id === inboxId);
    const nextInboxes = teamInboxes.filter((inbox) => inbox.id !== inboxId);
    setRemovingInboxId(inboxId);
    try {
      await persistTeamInboxes(nextInboxes);
      toast({
        title: "Team inbox removed",
        description: target?.name || "Inbox removed.",
      });
    } catch (error) {
      console.error("Failed to remove team inbox:", error);
      toast({
        title: "Could not remove team inbox",
        description: "Try again in a moment.",
        type: "error",
      });
    } finally {
      setRemovingInboxId(null);
    }
  };

  const handleMailboxChange = async (inboxId: string, mailboxId: string) => {
    if (!team?.id) return;
    const targetMailbox = availableMailboxes.find((mailbox) => mailbox.id === mailboxId);
    if (!targetMailbox) return;
    if (targetMailbox.type === "personal") {
      toast({
        title: "Team Inbox mailbox required",
        description: "Personal mailboxes cannot be used for Team Inbox routing.",
        type: "warning",
      });
      return;
    }

    const nextInboxes = teamInboxes.map((inbox) =>
      inbox.id === inboxId
        ? {
            ...inbox,
            mailboxId: targetMailbox.id,
            mailboxAddress: targetMailbox.mailboxAddress,
            mailboxDisplayName: targetMailbox.displayName || ""
          }
        : inbox
    );

    setUpdatingInboxId(inboxId);
    try {
      await persistTeamInboxes(nextInboxes);
      toast({
        title: "Mailbox updated",
        description: "Team inbox mailbox mapping saved.",
      });
    } catch (error) {
      console.error("Failed to update inbox mailbox:", error);
      toast({
        title: "Could not update mailbox",
        description: "Try again in a moment.",
        type: "error",
      });
    } finally {
      setUpdatingInboxId(null);
    }
  };

  const handleRoutingModeChange = async (inboxId: string, routingMode: TeamInboxRoutingMode) => {
    if (!team?.id) return;
    const nextInboxes = teamInboxes.map((inbox) =>
      inbox.id === inboxId
        ? {
            ...inbox,
            routingMode,
            defaultAssigneeUserId: routingMode === "default_owner" ? inbox.defaultAssigneeUserId || "" : ""
          }
        : inbox
    );

    setUpdatingInboxId(inboxId);
    try {
      await persistTeamInboxes(nextInboxes);
    } catch (error) {
      console.error("Failed to update team inbox routing mode:", error);
      toast({
        title: "Could not update routing mode",
        description: "Try again in a moment.",
        type: "error",
      });
    } finally {
      setUpdatingInboxId(null);
    }
  };

  const handleDefaultAssigneeChange = async (inboxId: string, defaultAssigneeUserId: string) => {
    if (!team?.id) return;
    const nextInboxes = teamInboxes.map((inbox) =>
      inbox.id === inboxId
        ? {
            ...inbox,
            defaultAssigneeUserId
          }
        : inbox
    );

    setUpdatingInboxId(inboxId);
    try {
      await persistTeamInboxes(nextInboxes);
    } catch (error) {
      console.error("Failed to update default owner for team inbox:", error);
      toast({
        title: "Could not update default owner",
        description: "Try again in a moment.",
        type: "error",
      });
    } finally {
      setUpdatingInboxId(null);
    }
  };

  return (
    <SectionCard
      title="Team Inboxes"
      description="Team Inbox controls for existing shared inboxes. Primary setup is in Inbox setup."
      action={
        <Button size="sm" variant="outline" onClick={() => navigate("/settings?section=channels-inbox-setup")}>
          Open Inbox setup
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-4 py-3 text-xs text-slate-300">
          Use Inbox setup for the fastest path. This page is for remapping and routing adjustments on existing Team Inboxes.
        </div>
        <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-xs text-muted-foreground">
          Connection and from address are configured in Inbox setup and Email settings. This page controls Team Inbox routing.
        </div>
        <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-xs text-muted-foreground">
          Team Inbox mailboxes are designed for shared ownership and team routing.
        </div>
        {availableMailboxes.length === 0 && !isLoadingMailboxes && (
          <div className="rounded-xl border border-dashed border-border px-4 py-4 text-sm text-muted-foreground">
            No Outlook mailboxes connected yet.
            <button
              type="button"
              onClick={() => navigate("/settings?section=channels-inbox-setup")}
              className="ml-2 font-semibold text-foreground underline underline-offset-2"
            >
              Open Inbox setup
            </button>
          </div>
        )}
        {hasOnlyPersonalMailboxes && (
          <div className="rounded-xl border border-dashed border-amber-400/40 px-4 py-4 text-sm text-amber-200">
            Only Personal Inbox mailboxes are connected. Use Inbox setup to connect a Team Inbox mailbox for shared routing.
            <button
              type="button"
              onClick={() => navigate("/settings?section=channels-inbox-setup")}
              className="ml-2 font-semibold text-amber-100 underline underline-offset-2"
            >
              Open Inbox setup
            </button>
          </div>
        )}
        {invalidTeamInboxes.length > 0 && (
          <div className="rounded-xl border border-dashed border-amber-400/40 px-4 py-4 text-sm text-amber-200">
            {invalidTeamInboxes.length} legacy Team Inbox {invalidTeamInboxes.length === 1 ? "mapping is" : "mappings are"} disabled because they
            point to personal or missing mailboxes. These entries are hidden from routing until remapped.
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Input
            placeholder="Add team inbox name"
            value={newInboxName}
            onChange={(event) => setNewInboxName(event.target.value)}
            className="max-w-xs"
          />
          <Select value={newMailboxId} onValueChange={setNewMailboxId} disabled={teamRoutingMailboxes.length === 0}>
            <SelectTrigger className="w-[260px]">
              <SelectValue placeholder={isLoadingMailboxes ? "Loading mailboxes..." : "Select team mailbox"} />
            </SelectTrigger>
            <SelectContent>
              {teamRoutingMailboxes.map((mailbox) => (
                <SelectItem key={mailbox.id} value={mailbox.id}>
                  {(mailbox.displayName || mailbox.mailboxAddress).trim()} ({mailboxTypeLabel(mailbox.type)})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            onClick={() => void handleAddInbox()}
            disabled={!newInboxName.trim() || isSaving || !newMailboxId}
          >
            <Plus className="mr-2 h-4 w-4" />
            Add inbox
          </Button>
        </div>
        {selectedNewMailbox?.type === "personal" && (
          <p className="text-xs text-amber-300">Personal mailbox cannot be mapped to Team Inbox routing.</p>
        )}

        {teamInboxes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">
            No Team Inboxes set up yet.
          </div>
        ) : (
          <div className="space-y-2">
            {teamInboxes.map((inbox) => (
              <div
                key={inbox.id}
                className="flex items-start justify-between rounded-xl border border-border bg-card px-4 py-3"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <Inbox className="h-4 w-4 text-muted-foreground" />
                    <span>{inbox.name}</span>
                    {(() => {
                      const mappedType = mailboxTypeById.get(inbox.mailboxId || "");
                      if (mappedType === "shared") {
                        const status = getVisibilityStatus("shared");
                        return (
                          <Badge variant="outline" className="border-emerald-400/40 text-[10px] text-emerald-200">
                            {status.label}
                          </Badge>
                        );
                      }
                      if (mappedType === "personal") {
                        const status = getVisibilityStatus("personal");
                        return (
                          <Badge variant="outline" className="border-amber-400/40 text-[10px] text-amber-200">
                            {status.label}
                          </Badge>
                        );
                      }
                      return null;
                    })()}
                  </div>
                  <div className="text-xs text-muted-foreground truncate">
                    {inbox.mailboxDisplayName || inbox.mailboxAddress || "No mailbox selected"}
                  </div>
                  {mailboxTypeById.get(inbox.mailboxId || "") === "personal" && (
                    <div className="text-[11px] text-amber-300">
                      {getRoutingEligibilityStatus("personal").description}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Select
                    value={inbox.mailboxId || undefined}
                    onValueChange={(value) => void handleMailboxChange(inbox.id, value)}
                    disabled={isSaving || updatingInboxId === inbox.id || availableMailboxes.length === 0}
                  >
                    <SelectTrigger className="w-[220px]">
                      <SelectValue placeholder="Select team mailbox" />
                    </SelectTrigger>
                    <SelectContent>
                      {teamRoutingMailboxes.map((mailbox) => (
                        <SelectItem key={mailbox.id} value={mailbox.id}>
                          {(mailbox.displayName || mailbox.mailboxAddress).trim()} ({mailboxTypeLabel(mailbox.type)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={inbox.routingMode || "manual"}
                    onValueChange={(value) => void handleRoutingModeChange(inbox.id, value as TeamInboxRoutingMode)}
                    disabled={isSaving || updatingInboxId === inbox.id}
                  >
                    <SelectTrigger className="w-[180px]">
                      <SelectValue placeholder="Routing mode" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="manual">Manual</SelectItem>
                      <SelectItem value="default_owner">Default owner</SelectItem>
                      <SelectItem value="round_robin">Round robin</SelectItem>
                    </SelectContent>
                  </Select>
                  {inbox.routingMode === "default_owner" && (
                    <Select
                      value={inbox.defaultAssigneeUserId || undefined}
                      onValueChange={(value) => void handleDefaultAssigneeChange(inbox.id, value)}
                      disabled={isSaving || updatingInboxId === inbox.id || assigneeOptions.length === 0}
                    >
                      <SelectTrigger className="w-[220px]">
                        <SelectValue placeholder="Select owner" />
                      </SelectTrigger>
                      <SelectContent>
                        {assigneeOptions.map((assignee) => (
                          <SelectItem key={assignee.userId} value={assignee.userId}>
                            {assignee.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-muted-foreground hover:text-foreground"
                    onClick={() => void handleRemoveInbox(inbox.id)}
                    disabled={isSaving || removingInboxId === inbox.id}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </SectionCard>
  );
}

function MessengerChannelSettings({
  isAdmin,
  team,
  onSaveStateChange,
  onRegisterHeaderSave
}: {
  isAdmin: boolean;
  team: Team | null;
  onSaveStateChange?: (state: { isSaving: boolean; hasUnsavedChanges: boolean }) => void;
  onRegisterHeaderSave?: (handler: (() => void) | null) => void;
}) {
  const navigate = useNavigate();
  const [messengers, setMessengers] = useState<Widget[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isProvisioningPrimary, setIsProvisioningPrimary] = useState(false);
  const [pendingDeleteMessenger, setPendingDeleteMessenger] = useState<Widget | null>(null);
  const [isDeletingMessenger, setIsDeletingMessenger] = useState(false);
  const isAgencyPlan =
    launchFlags.agencyExperience &&
    (team?.planType === "agency" || team?.subscriptionTier === "enterprise");
  const canManageMultipleMessengers =
    isAgencyPlan && (team?.subscriptionStatus === "active" || team?.subscriptionStatus === "trialing");

  const loadMessengers = useCallback(async () => {
    if (!canManageMultipleMessengers) {
      setIsLoading(false);
      setError(null);
      return;
    }
    try {
      setIsLoading(true);
      setError(null);
      const data = await getWidgets();
      setMessengers(data);
    } catch (err) {
      console.error("Failed to load messengers:", err);
      setError("Unable to load messengers.");
    } finally {
      setIsLoading(false);
    }
  }, [canManageMultipleMessengers]);

  useEffect(() => {
    if (!canManageMultipleMessengers) return;
    void loadMessengers();
  }, [canManageMultipleMessengers, loadMessengers]);

  useEffect(() => {
    if (canManageMultipleMessengers) {
      onSaveStateChange?.({ isSaving: false, hasUnsavedChanges: false });
      onRegisterHeaderSave?.(null);
    }
  }, [canManageMultipleMessengers, onRegisterHeaderSave, onSaveStateChange]);

  const sortedMessengers = useMemo(
    () =>
      [...messengers].sort(
        (a, b) => (b.updatedAt?.getTime?.() || 0) - (a.updatedAt?.getTime?.() || 0)
      ),
    [messengers]
  );
  const primaryMessenger = sortedMessengers[0];
  const additionalMessengers = sortedMessengers.slice(1);

  useEffect(() => {
    if (canManageMultipleMessengers || isLoading || error || primaryMessenger || !isAdmin || isProvisioningPrimary) return;

    const provisionPrimary = async () => {
      setIsProvisioningPrimary(true);
      try {
        await ensurePrimaryWidget({
          teamId: team?.id,
          teamName: team?.name
        });
        await loadMessengers();
      } catch (provisionError) {
        console.error("Failed to provision primary messenger:", provisionError);
        setError("Unable to create the primary messenger.");
      } finally {
        setIsProvisioningPrimary(false);
      }
    };

    void provisionPrimary();
  }, [canManageMultipleMessengers, isLoading, error, primaryMessenger, isAdmin, isProvisioningPrimary, team?.id, team?.name, loadMessengers]);

  if (!canManageMultipleMessengers) {
    return (
      <WidgetBuilderPage
        embedded
        hideGeneralStep
        hideHeaderActions
        widgetIdOverride={primaryMessenger?.id ?? null}
        onSaveStateChange={onSaveStateChange}
        onRegisterHeaderSave={onRegisterHeaderSave}
      />
    );
  }

  const handleDeleteMessenger = (widgetId?: string) => {
    if (!widgetId || !canManageMultipleMessengers || !isAdmin) return;
    const target = messengers.find((messenger) => messenger.id === widgetId) || null;
    setPendingDeleteMessenger(target);
  };

  const confirmDeleteMessenger = async () => {
    const widgetId = pendingDeleteMessenger?.id;
    if (!widgetId || !canManageMultipleMessengers || !isAdmin) return;
    setIsDeletingMessenger(true);
    try {
      await deleteWidget(widgetId);
      setPendingDeleteMessenger(null);
      await loadMessengers();
    } catch (err) {
      console.error("Failed to remove messenger:", err);
      setError("Failed to remove messenger.");
    } finally {
      setIsDeletingMessenger(false);
    }
  };

  return (
    <SectionCard
      title="Messenger"
      description={canManageMultipleMessengers ? "Agency workspaces can manage multiple messengers." : undefined}
      action={
        !primaryMessenger ? (
          <div className="flex items-center gap-2">
            <Button onClick={() => navigate("/create-widget")} disabled={!isAdmin || isProvisioningPrimary}>
              <Plus className="mr-2 h-4 w-4" />
              Create messenger
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="space-y-4">
        {isLoading || isProvisioningPrimary ? (
          <div className="rounded-xl border border-border bg-muted/20 px-4 py-6 text-sm text-muted-foreground">
            {isProvisioningPrimary ? "Setting up your messenger..." : "Loading messengers..."}
          </div>
        ) : error ? (
          <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        ) : messengers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">
            No messengers yet. Create your first messenger to get started.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl border border-border bg-card px-4 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">Primary messenger</p>
                  <p className="mt-1 text-sm font-semibold text-foreground">
                    {primaryMessenger?.name || "Untitled messenger"}
                  </p>
                  <p className="text-xs text-muted-foreground">Status: {primaryMessenger?.status}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate(`/create-widget/${primaryMessenger?.id}`)}
                    disabled={!primaryMessenger?.id}
                  >
                    Open
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => navigate(`/create-widget/${primaryMessenger?.id}?step=behavior`)}
                    disabled={!primaryMessenger?.id}
                  >
                    Routing
                  </Button>
                </div>
              </div>
            </div>

            {additionalMessengers.length > 0 && (
              <div className="rounded-xl border border-border/70 bg-muted/20 px-4 py-3">
                <p className="text-xs font-medium text-muted-foreground">
                  Additional messengers ({additionalMessengers.length}) for this agency workspace:
                </p>
                <div className="mt-3 space-y-2">
                  {additionalMessengers.map((messenger) => (
                    <div
                      key={messenger.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2"
                    >
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          {messenger.name || "Untitled messenger"}
                        </p>
                        <p className="text-xs text-muted-foreground">Status: {messenger.status}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => navigate(`/create-widget/${messenger.id}`)}
                          disabled={!messenger.id}
                        >
                          Open
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive"
                          onClick={() => void handleDeleteMessenger(messenger.id)}
                          disabled={!messenger.id || !isAdmin}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {isAdmin && (
              <div className="flex justify-end">
                <Button size="sm" variant="outline" onClick={() => navigate("/create-widget")}>
                  <Plus className="mr-2 h-4 w-4" />
                  Create additional messenger
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
      <Dialog
        open={Boolean(pendingDeleteMessenger)}
        onOpenChange={(open) => {
          if (!open && !isDeletingMessenger) setPendingDeleteMessenger(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Remove messenger</DialogTitle>
            <DialogDescription>
              This removes {pendingDeleteMessenger?.name || "this messenger"} from your workspace.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setPendingDeleteMessenger(null)}
              disabled={isDeletingMessenger}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => void confirmDeleteMessenger()}
              disabled={isDeletingMessenger}
            >
              {isDeletingMessenger ? "Removing..." : "Remove messenger"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}

function AgentChannelSettings({
  teamId,
  isAdmin,
  team,
}: {
  teamId: string | null;
  isAdmin: boolean;
  team: Team | null;
}) {
  const [agents, setAgents] = useState<AgentConfig[]>([]);
  const [messengers, setMessengers] = useState<Widget[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [createMode, setCreateMode] = useState(false);
  const isAgencyPlan =
    launchFlags.agencyExperience &&
    (team?.planType === "agency" || team?.subscriptionTier === "enterprise");
  const canManageMultipleAgents =
    isAgencyPlan && (team?.subscriptionStatus === "active" || team?.subscriptionStatus === "trialing");

  const loadAgentsData = useCallback(async () => {
    if (!teamId) {
      setAgents([]);
      setMessengers([]);
      setIsLoading(false);
      return;
    }

    if (!canManageMultipleAgents) {
      setAgents([]);
      setMessengers([]);
      setError(null);
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      setError(null);
      const [agentsData, messengerData] = await Promise.all([
        getAgents(teamId),
        getWidgets()
      ]);

      let nextMessengers = messengerData;

      // Simplify Autonomous setup: auto-assign the single default agent to the single messenger.
      if (!isAgencyPlan && isAdmin && agentsData.length > 0 && messengerData.length === 1) {
        const defaultAgentForWorkspace = agentsData.find((entry) => entry.isDefault && entry.id) || agentsData.find((entry) => entry.id);
        const primaryMessenger = messengerData[0];

        if (
          defaultAgentForWorkspace?.id &&
          primaryMessenger?.id &&
          primaryMessenger.routing?.agentId !== defaultAgentForWorkspace.id
        ) {
          const currentRouting = primaryMessenger.routing || {
            firstResponder: "human" as const,
            aiState: "off" as const,
            talkToHumanEnabled: false,
            agentId: null
          };
          await updateWidgetRouting(primaryMessenger.id, {
            ...currentRouting,
            firstResponder: currentRouting.firstResponder ?? "human",
            aiState: currentRouting.aiState ?? "off",
            talkToHumanEnabled: currentRouting.talkToHumanEnabled ?? false,
            agentId: defaultAgentForWorkspace.id,
          });
          nextMessengers = await getWidgets();
        }
      }

      setAgents(agentsData);
      setMessengers(nextMessengers);
    } catch (err) {
      console.error("Failed to load agents:", err);
      setError("Unable to load AI agents.");
    } finally {
      setIsLoading(false);
    }
  }, [canManageMultipleAgents, isAdmin, isAgencyPlan, teamId]);

  useEffect(() => {
    void loadAgentsData();
  }, [loadAgentsData]);

  useEffect(() => {
    if (createMode) return;
    if (!agents.length) {
      setSelectedAgentId(null);
      return;
    }
    const preferredAgent = agents.find((agent) => agent.isDefault) || agents[0];
    if (!selectedAgentId || !agents.some((agent) => agent.id === selectedAgentId)) {
      setSelectedAgentId(preferredAgent?.id || null);
    }
  }, [agents, selectedAgentId, createMode]);

  const assignedMessengerCount = useCallback((agentId?: string) => {
    if (!agentId) return 0;
    return messengers.filter((widget) => widget.routing?.agentId === agentId).length;
  }, [messengers]);

  const sortedAgents = useMemo(
    () =>
      [...agents].sort((a, b) => {
        if (a.isDefault && !b.isDefault) return -1;
        if (!a.isDefault && b.isDefault) return 1;
        return (b.updatedAt?.getTime?.() || 0) - (a.updatedAt?.getTime?.() || 0);
      }),
    [agents]
  );

  const defaultAgent = sortedAgents.find((agent) => agent.isDefault) || sortedAgents[0] || null;
  const visibleAgents = canManageMultipleAgents
    ? sortedAgents
    : defaultAgent
      ? [defaultAgent]
      : sortedAgents.slice(0, 1);
  const additionalAgents = canManageMultipleAgents
    ? sortedAgents.filter((agent) => agent.id !== defaultAgent?.id)
    : [];
  const hiddenAgentsCount = Math.max(0, sortedAgents.length - visibleAgents.length);
  const selectedAgent =
    (!createMode && selectedAgentId ? visibleAgents.find((agent) => agent.id === selectedAgentId) : null) || null;
  const totalAgents = sortedAgents.length;
  const defaultAgentAssignments = assignedMessengerCount(defaultAgent?.id);
  const hasAgents = sortedAgents.length > 0;
  const canCreateAgent = isAdmin && (canManageMultipleAgents || totalAgents === 0);

  useEffect(() => {
    if (canManageMultipleAgents) return;
    if (totalAgents > 0 && createMode) {
      setCreateMode(false);
    }
    if (defaultAgent?.id && selectedAgentId !== defaultAgent.id) {
      setSelectedAgentId(defaultAgent.id);
    }
  }, [canManageMultipleAgents, createMode, defaultAgent?.id, selectedAgentId, totalAgents]);

  if (!canManageMultipleAgents) {
    return (
      <AgentBuilderPage
        embedded
        agentIdOverride={defaultAgent?.id ?? null}
        onSaved={(savedId: string) => {
          setCreateMode(false);
          setSelectedAgentId(savedId);
          void loadAgentsData();
        }}
        onCancel={() => {
          setCreateMode(false);
        }}
      />
    );
  }

  return (
    <SectionCard
      title="Agents"
      description={canManageMultipleAgents ? "Agency workspaces can manage multiple AI agents." : undefined}
      action={
        canCreateAgent ? (
          <Button
            onClick={() => {
              setCreateMode(true);
              setSelectedAgentId(null);
            }}
            disabled={!isAdmin}
            data-tour="tour-agents-create"
          >
            <Plus className="mr-2 h-4 w-4" />
            Create agent
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-4">
        {isLoading && (
          <div className="rounded-xl border border-border bg-muted/20 px-4 py-6 text-sm text-muted-foreground">
            Loading AI agents...
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {!isLoading && !error && (
          <div className="space-y-4">
            {!hasAgents && !createMode && (
              <div className="rounded-xl border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">
                No AI agents yet. Create one to power AI responses in your messenger.
              </div>
            )}

            {defaultAgent && (
              <div className="rounded-xl border border-border/60 bg-transparent px-4 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border border-border bg-muted/30 text-xs font-semibold text-foreground">
                      {defaultAgent.avatarUrl ? (
                        <img
                          src={defaultAgent.avatarUrl}
                          alt={defaultAgent.name || "Default agent"}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span>{(defaultAgent.agent_name || defaultAgent.name || "A").trim().charAt(0).toUpperCase()}</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">Default agent</p>
                      <p className="truncate text-sm font-semibold text-foreground">
                        {defaultAgent.agent_name || defaultAgent.name || "Unnamed agent"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {defaultAgentAssignments === 0
                          ? "Not assigned to any messenger yet."
                          : `${defaultAgentAssignments} messenger${defaultAgentAssignments > 1 ? "s" : ""} assigned.`}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="border-border bg-muted/25 text-muted-foreground">
                      Always available
                    </Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setCreateMode(false);
                        setSelectedAgentId(defaultAgent.id || null);
                      }}
                      disabled={!defaultAgent.id}
                    >
                      Open
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {!canManageMultipleAgents && hiddenAgentsCount > 0 && (
              <div className="rounded-lg border border-border/70 bg-muted/15 px-3 py-2 text-xs text-muted-foreground">
                {hiddenAgentsCount} extra agent{hiddenAgentsCount > 1 ? "s are" : " is"} hidden on this plan.
                Upgrade to Agency to manage multiple agents.
              </div>
            )}

            {canManageMultipleAgents && additionalAgents.length > 0 && (
              <div className="rounded-xl border border-border/70 bg-muted/20 px-4 py-3">
                <p className="text-xs font-medium text-muted-foreground">
                  Additional agents ({additionalAgents.length})
                </p>
                <div className="mt-3 space-y-2">
                  {additionalAgents.map((agent) => {
                    const assigned = assignedMessengerCount(agent.id);
                    return (
                      <button
                        key={agent.id}
                        type="button"
                        onClick={() => {
                          setCreateMode(false);
                          setSelectedAgentId(agent.id || null);
                        }}
                        className={`w-full rounded-lg border px-3 py-3 text-left transition ${
                          selectedAgentId === agent.id && !createMode
                            ? "border-border bg-muted/10"
                            : "border-border/70 bg-transparent hover:bg-muted/15"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-border bg-muted/30 text-xs font-semibold text-foreground">
                              {agent.avatarUrl ? (
                                <img src={agent.avatarUrl} alt={agent.agent_name || agent.name || "Agent"} className="h-full w-full object-cover" />
                              ) : (
                                <span>{(agent.agent_name || agent.name || "A").trim().charAt(0).toUpperCase()}</span>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-foreground">
                                {agent.agent_name || agent.name || "Unnamed agent"}
                              </p>
                              <p className="truncate text-xs text-muted-foreground">
                                {agent.agent_personality || "No personality configured"}
                              </p>
                            </div>
                          </div>
                          {assigned === 0 ? (
                            <Badge variant="outline" className="border-amber-500/35 text-amber-700 dark:text-amber-300">
                              Unassigned
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="border-border bg-muted/25 text-muted-foreground">
                              {assigned} assigned
                            </Badge>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {(createMode || selectedAgent || !hasAgents) && (
              <div className="rounded-xl border border-border/60 bg-card p-4 minimal-controls">
                {isAdmin ? (
                  <AgentBuilderPage
                    embedded
                    agentIdOverride={createMode ? null : selectedAgentId}
                    onSaved={(savedId: string) => {
                      setCreateMode(false);
                      setSelectedAgentId(savedId);
                      void loadAgentsData();
                    }}
                    onCancel={() => {
                      setCreateMode(false);
                    }}
                  />
                ) : (
                  <div className="rounded-lg border border-border bg-muted/20 px-4 py-5 text-sm text-muted-foreground">
                    You need admin access to edit agent settings.
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </SectionCard>
  );
}

export default function SettingsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [pendingSectionId, setPendingSectionId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [teamData, setTeamData] = useState<Team | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [expandedCategoryId, setExpandedCategoryId] = useState<string | null>(null);
  const [messengerSaveStatus, setMessengerSaveStatus] = useState({
    isSaving: false,
    hasUnsavedChanges: false
  });
  const [messengerHeaderSaveHandler, setMessengerHeaderSaveHandler] = useState<(() => void) | null>(null);
  const handleRegisterMessengerHeaderSave = useCallback((handler: (() => void) | null) => {
    // Store callback as state value (not as a React state updater function).
    setMessengerHeaderSaveHandler(() => handler);
  }, []);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchPanelRef = useRef<HTMLDivElement | null>(null);

  const showSupportEmailChannel = launchFlags.supportEmailChannel;
  const showIntegrations = launchFlags.integrations;
  const showAutomation = launchFlags.workflows && launchFlags.advancedAutomations;

  const updateSearchParams = useCallback((nextSection?: string) => {
    const params = new URLSearchParams(
      typeof window === "undefined" ? "" : window.location.search
    );
    if (nextSection) {
      params.set("section", nextSection);
    }
    params.delete("onboarding");
    const nextSearch = params.toString();
    navigate(
      { pathname: location.pathname, search: nextSearch ? `?${nextSearch}` : "" },
      { replace: true }
    );
  }, [location.pathname, navigate]);

  const handleSectionChange = useCallback((nextSection: string, keepSearch = false) => {
    setPendingSectionId(nextSection);
    updateSearchParams(nextSection);
    if (!keepSearch) {
      setSearchQuery("");
    }
  }, [updateSearchParams]);

  const closeSearch = useCallback(() => {
    setIsSearchOpen(false);
    setSearchQuery("");
  }, []);

  const routeSection = useMemo(() => {
    const { normalized } = resolveSectionParam(location.search);
    return normalized;
  }, [location.search]);

  useEffect(() => {
    const checkAdminStatus = async () => {
      try {
        const userId = getCurrentUserId();
        if (!userId) {
          setError("You must be logged in to access settings");
          setIsLoading(false);
          return;
        }

        const team = await getCurrentUserTeam(userId);

        if (team) {
          const adminStatus = await isTeamAdmin(userId, team.id);
          setIsAdmin(adminStatus);
          setTeamData(team);
        }
      } catch (err) {
        console.error("Error checking admin status:", err);
        setError("Failed to load settings. Please try again.");
      } finally {
        setIsLoading(false);
      }
    };

    checkAdminStatus();
  }, []);

  useEffect(() => {
    if (!teamData?.id) return;
    const dedupeKey = `app.settings_opened:${teamData.id}:${new Date().toISOString().slice(0, 10)}`;
    void trackCanonicalEvent({
      eventName: "app.settings_opened",
      teamId: teamData.id,
      dedupeKey,
      properties: {
        section: pendingSectionId || routeSection || "home",
      },
    }).catch(() => {
      // Silent on purpose: tracking should never block settings.
    });
  }, [pendingSectionId, routeSection, teamData?.id]);

  const hasAIUsage = getAIEntitlement(teamData).canUseAI;
  const handleTeamUpdated = useCallback((patch: Partial<Team>) => {
    setTeamData((prev) => (prev ? ({ ...prev, ...patch } as Team) : prev));
  }, []);

  const settingsCategories = useMemo(() => {
    const categories: SettingsCategory[] = [];

    categories.push({
      id: "home",
      title: "Home",
      icon: Settings,
      sections: [
        {
          id: "home",
          title: "Home",
          description: "Core settings overview.",
          icon: LayoutGrid,
          component: () => (
            <SettingsHome
              onNavigate={handleSectionChange}
              isAdmin={isAdmin}
              teamId={teamData?.id ?? null}
              showInboxes={showSupportEmailChannel}
              showAutomation={showAutomation}
              showIntegrations={showIntegrations}
            />
          ),
          keywords: ["home", "overview", "start", "setup", "dashboard", "quick actions"],
        },
      ],
    });

    if (isAdmin) {
      categories.push({
        id: "workspace",
        title: "Workspace",
        icon: Building,
        sections: [
          {
            id: "general",
            title: "General",
            description: "Workspace name, logo, and profile details.",
            icon: LayoutGrid,
            component: () => (
              <WorkspaceGeneralSettings
                team={teamData}
                onTeamUpdated={handleTeamUpdated}
              />
            ),
            keywords: ["workspace", "name", "logo", "branding", "account", "organization"],
          },
          {
            id: "billing",
            title: "Billing & plans",
            description: "Plans, usage, invoices, and payment methods.",
            icon: CreditCard,
            component: () => <BillingHub hasAIUsage={Boolean(hasAIUsage)} />,
            keywords: ["billing", "plan", "usage", "invoices", "payment", "subscription"],
          },
        ],
      });

      categories.push({
        id: "team",
        title: "Team",
        icon: Users,
        sections: [
          {
            id: "team-members",
            title: "Team members",
            description: "Manage teammates, invitations, and admin access.",
            icon: Users,
            component: TeamMembersList,
            keywords: ["members", "teammates", "agents", "staff", "invitations", "roles"],
          },
          ...(showAutomation
            ? [
                {
                  id: "team-sla-policy",
                  title: "SLA policy",
                  description: "Set workspace default response targets and warnings.",
                  icon: Clock,
                  component: () => <WorkflowsSettings mode="sla-only" />,
                  keywords: ["sla", "response target", "warning", "breach", "routing policy"],
                } satisfies SettingsSection
              ]
            : []),
        ],
      });

      if (showSupportEmailChannel) {
        categories.push({
          id: "inboxes",
          title: "Inboxes",
          icon: Inbox,
          sections: [
            {
              id: "channels-inbox-setup",
              title: "Setup",
              description: "Primary guided flow: set up Team Inbox, connect Outlook, choose from address, and apply visibility.",
              icon: Mail,
              component: () => (
                <InboxSetupFlow
                  team={teamData}
                  onTeamUpdated={handleTeamUpdated}
                  onOpenSection={handleSectionChange}
                />
              ),
              keywords: ["inbox setup", "outlook", "team inbox", "from address", "routing"],
            },
            {
              id: "channels-inboxes",
              title: "Inboxes",
              description: "All configured inboxes with quick access to inbox-scoped email and routing.",
              icon: Inbox,
              component: () => (
                <InboxesChannelSettings
                  team={teamData}
                />
              ),
              keywords: ["inboxes", "team inbox", "personal inbox", "from address", "routing"],
            },
            {
              id: "channels-email",
              title: "Email",
              description: "Email settings for each inbox: from address, signature, out-of-office, and checks.",
              icon: Mail,
              component: EmailSettings,
              keywords: ["email", "from address", "signature", "alias", "deliverability", "spf", "dkim", "dmarc"],
            },
            {
              id: "channels-team-inboxes",
              title: "Team Inboxes",
              description: "Team Inbox routing and mailbox mapping for shared inboxes.",
              icon: Inbox,
              component: () => (
                <TeamInboxesChannelSettings
                  team={teamData}
                  onTeamUpdated={handleTeamUpdated}
                />
              ),
              keywords: ["team inbox", "inboxes", "customer success", "sales inbox", "support inbox"],
            },
          ],
        });
      }

      categories.push({
        id: "channels",
        title: "Channels",
        icon: Mail,
        sections: [
          {
            id: "channels-messenger",
            title: "Messenger",
            description: "Configure your website messenger and install it on your site.",
            icon: MessagesSquare,
            component: () => (
              <MessengerChannelSettings
                isAdmin={isAdmin}
                team={teamData}
                onSaveStateChange={setMessengerSaveStatus}
                onRegisterHeaderSave={handleRegisterMessengerHeaderSave}
              />
            ),
            keywords: ["messenger", "chat", "widget", "live chat"],
          },
          {
            id: "channels-agents",
            title: "Agents",
            description: "Configure the AI agent used for messenger routing.",
            icon: Bot,
            component: () => (
              <AgentChannelSettings
                teamId={teamData?.id ?? null}
                isAdmin={isAdmin}
                team={teamData}
              />
            ),
            keywords: ["agents", "ai agents", "assistant", "bot", "routing"],
          },
        ],
      });

      if (showAutomation) {
        const automationSections: SettingsSection[] = [
          {
            id: "workflows",
            title: "Workflows",
            description: "Templates and rules for proactive messaging, routing, and tagging.",
            icon: Workflow,
            component: () => <WorkflowsSettings mode="rules-only" />,
            keywords: ["automation", "rules", "workflows", "routing", "triggers", "proactive", "templates"],
          },
        ];

        if (hasAIUsage) {
          automationSections.push({
            id: "ai-limits",
            title: "AI limits & fallback",
            description: "Daily caps and safe handoff behavior for AI.",
            icon: Activity,
            component: () => <AIUsageLimits teamId={teamData?.id ?? null} />,
            keywords: ["ai", "limits", "budget", "usage", "tokens", "fallback"],
          });
        }

        categories.push({
          id: "automation",
          title: "Automation",
          icon: Sparkles,
          sections: automationSections,
        });
      }

      const knowledgeSections: SettingsSection[] = [
        {
          id: "help-center",
          title: "Help Center",
          description: "Public articles, domains, and localization.",
          icon: BookOpen,
          component: () => (
            <HelpCenterSettings
              teamId={teamData?.id ?? null}
              enableCustomDomains={launchFlags.helpCenterCustomDomains}
            />
          ),
          keywords: ["help center", "knowledge base", "articles", "domains", "languages"],
        },
      ];

      if (hasAIUsage) {
        knowledgeSections.push({
          id: "ai-knowledge",
          title: "AI knowledge",
          description: "Upload documents and monitor AI knowledge health.",
          icon: Brain,
          component: () => <KnowledgeBaseSettings teamId={teamData?.id ?? null} />,
          keywords: ["ai", "knowledge", "sources", "documents", "ingestion"],
        });
      }

      categories.push({
        id: "knowledge",
        title: "Knowledge",
        icon: BookOpen,
        sections: knowledgeSections,
      });

      if (showIntegrations) {
        categories.push({
          id: "integrations",
          title: "Integrations",
          icon: Zap,
          sections: [
            {
              id: "integrations",
              title: "Connected apps",
              description: "Advanced provider connections. Inbox setup remains the primary path in Channels.",
              icon: Zap,
              component: IntegrationsSettings,
              keywords: ["slack", "hubspot", "calendar", "crm", "apps"],
            },
          ],
        });
      }

      categories.push({
        id: "security",
        title: "Security & Compliance",
        icon: ShieldCheck,
        sections: [
          {
            id: "audit-log",
            title: "Audit log",
            description: "Track changes across domains, AI, and workflows.",
            icon: ClipboardList,
            component: () => <AuditLogSettings teamId={teamData?.id ?? null} />,
            keywords: ["audit", "logs", "changes", "history"],
          },
          {
            id: "data-retention",
            title: "Data retention & deletion",
            description: "Retention, deletion, and compliance controls.",
            icon: Lock,
            component: PrivacySettings,
            keywords: ["privacy", "retention", "gdpr", "delete", "compliance"],
          },
        ],
      });
    }

    const personalSections: SettingsSection[] = [
      {
        id: "profile",
        title: "Profile",
        description: "Your identity, role, and contact details.",
        icon: User,
        component: ProfileSettings,
        keywords: ["name", "avatar", "contact"],
      },
      {
        id: "preferences",
        title: "Preferences",
        description: "Notification and personal defaults.",
        icon: SlidersHorizontal,
        component: PreferencesSettings,
        keywords: ["notifications", "preferences"],
      },
    ];

    categories.push({
      id: "personal",
      title: "Personal",
      icon: User,
      sections: personalSections,
    });

    return categories;
  }, [
    handleRegisterMessengerHeaderSave,
    handleSectionChange,
    handleTeamUpdated,
    hasAIUsage,
    isAdmin,
    showAutomation,
    showIntegrations,
    showSupportEmailChannel,
    teamData
  ]);

  const allSections = useMemo(
    () => settingsCategories.flatMap((category) => category.sections),
    [settingsCategories]
  );

  const searchIndex = useMemo<SearchIndexItem[]>(
    () =>
      settingsCategories.flatMap((category) =>
        category.sections.map((section) => ({
          ...section,
          categoryId: category.id,
          categoryTitle: category.title,
        }))
      ),
    [settingsCategories]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesSearch = useCallback((item: SearchIndexItem) => {
    const haystack = [
      item.title,
      item.description,
      item.categoryTitle,
      ...(item.keywords || []),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  }, [normalizedQuery]);

  const filteredCategories = useMemo(() => {
    if (!normalizedQuery) return settingsCategories;

    return settingsCategories
      .map((category) => {
        const sections = category.sections.filter((section) =>
          matchesSearch({
            ...section,
            categoryId: category.id,
            categoryTitle: category.title,
          })
        );
        return { ...category, sections };
      })
      .filter((category) => category.sections.length > 0);
  }, [matchesSearch, settingsCategories, normalizedQuery]);

  const searchResults = useMemo(() => {
    if (!normalizedQuery) return [];
    return searchIndex.filter(matchesSearch).slice(0, 6);
  }, [matchesSearch, normalizedQuery, searchIndex]);

  useLayoutEffect(() => {
    if (isLoading || !allSections.length) return;
    const fallback = allSections[0].id;
    const routeSectionIsValid = routeSection ? allSections.some((item) => item.id === routeSection) : false;

    if (!routeSection || !routeSectionIsValid) {
      updateSearchParams(fallback);
      return;
    }
  }, [isLoading, routeSection, allSections, updateSearchParams]);

  useEffect(() => {
    if (!pendingSectionId) return;
    if (routeSection === pendingSectionId) {
      setPendingSectionId(null);
    }
  }, [pendingSectionId, routeSection]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTypingTarget =
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);

      const isCommand = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";
      const isSlash = event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey;

      if ((isCommand || isSlash) && !isTypingTarget) {
        event.preventDefault();
        setIsSearchOpen(true);
      }
    };

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(() => {
    if (!isSearchOpen) return;
    requestAnimationFrame(() => searchInputRef.current?.focus());
  }, [isSearchOpen]);

  useEffect(() => {
    if (!isSearchOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (searchPanelRef.current?.contains(target)) return;
      closeSearch();
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isSearchOpen, closeSearch]);

  const routeSectionIsValid =
    routeSection !== null && allSections.some((section) => section.id === routeSection);
  const pendingSectionIsValid =
    pendingSectionId !== null && allSections.some((section) => section.id === pendingSectionId);
  const displayedSectionId =
    pendingSectionIsValid
      ? pendingSectionId
      : routeSectionIsValid
        ? routeSection
        : (allSections[0]?.id || "home");
  const activeSettingSection = allSections.find((section) => section.id === displayedSectionId);
  const useWideSectionLayout =
    displayedSectionId === "channels-messenger" || displayedSectionId === "channels-agents";
  const showMessengerHeaderSave = displayedSectionId === "channels-messenger";

  useEffect(() => {
    if (displayedSectionId !== "channels-messenger") {
      setMessengerHeaderSaveHandler(null);
      setMessengerSaveStatus({ isSaving: false, hasUnsavedChanges: false });
    }
  }, [displayedSectionId]);
  const ActiveComponent = activeSettingSection?.component;

  useEffect(() => {
    const currentCategory = settingsCategories.find((category) =>
      category.sections.some((section) => section.id === displayedSectionId)
    );
    if (!currentCategory) return;
    setExpandedCategoryId(currentCategory.id);
  }, [displayedSectionId, settingsCategories]);

  const toggleCategory = useCallback((categoryId: string) => {
    setExpandedCategoryId((prev) => (prev === categoryId ? null : categoryId));
  }, []);

  if (isLoading) {
    return (
      <div className="relative flex h-screen items-center justify-center overflow-hidden bg-background text-foreground" style={{ fontFamily: fontStack }}>
        <div className="relative z-10 text-center">
          <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-border border-t-transparent" />
          <p className="text-sm text-muted-foreground">Loading settings...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="relative flex h-screen items-center justify-center overflow-hidden bg-background text-foreground" style={{ fontFamily: fontStack }}>
        <div className="relative z-10 rounded-2xl border border-destructive/30 bg-destructive/10 px-6 py-4 text-center">
          <p className="text-sm text-destructive">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="settings-shell relative flex h-screen overflow-hidden bg-background text-foreground"
      style={{ fontFamily: fontStack }}
    >
      <div className="pointer-events-none absolute inset-0 bg-transparent" />

      <div className="relative z-10 m-2 flex h-[calc(100vh-16px)] w-[calc(100%-16px)] gap-0 motion-safe:animate-fade-in">
        <aside className="relative z-30 w-60 max-w-[240px] shrink-0 overflow-visible rounded-2xl rounded-r-none border border-border border-r bg-[var(--settings-sidebar-bg)]">
          <div className="flex h-full flex-col">
            <div className="px-4 py-4 min-h-[64px]">
              <div className="flex items-center justify-between gap-3">
                <p className="text-lg font-semibold text-foreground">Settings</p>
                <div className="relative" ref={searchPanelRef}>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSearchOpen(true);
                    }}
                    aria-label="Search settings"
                    className="settings-search-trigger flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition hover:text-foreground"
                  >
                    <Search className="h-4 w-4" />
                  </button>

                  <div
                    className={`absolute left-1/2 top-9 z-50 transition-all duration-200 ${
                      isSearchOpen || normalizedQuery
                        ? "w-64 -translate-x-[10%] opacity-100"
                        : "w-0 -translate-x-1/2 opacity-0 pointer-events-none"
                    }`}
                  >
                    <div className="relative">
                      <input
                        ref={searchInputRef}
                        value={searchQuery}
                        onChange={(event) => setSearchQuery(event.target.value)}
                        onFocus={() => setIsSearchOpen(true)}
                        onKeyDown={(event) => {
                          if (event.key === "Escape") {
                            closeSearch();
                            return;
                          }
                          if (event.key === "Enter" && searchResults[0]) {
                            handleSectionChange(searchResults[0].id, true);
                          }
                        }}
                        placeholder="Search settings..."
                        className={`h-9 w-full rounded-full border border-border bg-card/90 pl-4 pr-12 text-xs text-foreground placeholder:text-muted-foreground shadow-[0_14px_30px_-24px_rgba(2,6,23,0.6)] backdrop-blur-2xl transition-all focus:border-border focus:outline-none focus:ring-2 focus:ring-ring/20 ${
                          isSearchOpen || normalizedQuery ? "border-border" : ""
                        }`}
                      />
                      <div className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 items-center gap-1 text-[10px] text-muted-foreground sm:flex">
                        <span className="flex items-center gap-1 rounded-md border border-border bg-muted/40 px-1.5 py-0.5">
                          <Command className="h-3 w-3" />
                          K
                        </span>
                        <span>/</span>
                      </div>

                      {(isSearchOpen || normalizedQuery) && (
                        <div className="absolute left-0 right-0 top-11 z-50 rounded-2xl border border-border bg-card p-4 shadow-[0_20px_50px_-30px_rgba(2,6,23,0.8)] backdrop-blur-2xl">
                          <div className="flex items-center justify-between">
                            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                              Quick jump
                            </p>
                            <button
                              onClick={() => setSearchQuery("")}
                              className="settings-search-clear text-[10px] font-semibold text-muted-foreground transition hover:text-foreground"
                            >
                              Clear
                            </button>
                          </div>
                          <div className="mt-3 grid gap-2">
                            {searchResults.length > 0 ? (
                              searchResults.map((result) => {
                                const Icon = result.icon;
                                return (
                                <button
                                  key={result.id}
                                  onClick={() => {
                                    handleSectionChange(result.id);
                                    closeSearch();
                                  }}
                                  className="settings-search-result group flex items-center justify-between rounded-xl border border-border bg-muted/40 px-3 py-2 text-left transition hover:bg-muted/60"
                                >
                                    <div className="flex items-center gap-2.5">
                                      <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-muted/40 text-foreground">
                                        <Icon className="h-3.5 w-3.5" />
                                      </span>
                                      <div>
                                        <p className="text-xs font-semibold text-foreground">{result.title}</p>
                                        <p className="text-[11px] text-muted-foreground">{result.categoryTitle}</p>
                                      </div>
                                    </div>
                                    <ChevronRight className="h-3.5 w-3.5 text-muted-foreground transition group-hover:text-foreground" />
                                  </button>
                                );
                              })
                            ) : (
                              <div className="rounded-xl border border-dashed border-border/60 p-3 text-xs text-muted-foreground">
                                No matching settings found.
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-3">
              <div className="space-y-4">

                <div className="space-y-6">
                  {filteredCategories.map((category) => {
                    const isCategoryExpanded = Boolean(normalizedQuery) || expandedCategoryId === category.id;
                    if (category.id === "home") {
                      const section = category.sections[0];
                      const isActive = displayedSectionId === section.id;

                      return (
                        <div key={category.id} className="space-y-2">
                          <button
                            onClick={() => handleSectionChange(section.id)}
                            data-active={isActive}
                            className={`settings-nav-button group w-full rounded-lg border border-transparent px-3 py-1 text-left transition ${
                              isActive
                                ? "bg-muted/50 text-foreground"
                                : "text-muted-foreground hover:bg-muted/30 hover:text-foreground"
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span className="text-inherit">{section.title}</span>
                            </div>
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div key={category.id} className="space-y-1">
                        <button
                          onClick={() => toggleCategory(category.id)}
                          data-expanded={isCategoryExpanded}
                          className="settings-accordion-button group flex w-full items-center justify-between rounded-lg border border-transparent bg-transparent px-3 py-1 text-left transition"
                        >
                          <span className="flex items-center gap-2">{category.title}</span>
                          <span
                            className={`text-muted-foreground transition duration-300 ease-out ${isCategoryExpanded ? "rotate-90" : ""}`}
                          >
                            <ChevronRight className="h-4 w-4 block" />
                          </span>
                        </button>
                        <div
                          className={`grid transition-all duration-300 ease-out ${
                            isCategoryExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                          }`}
                        >
                          <div className="overflow-hidden">
                            <div className="space-y-0.5 pt-1">
                              {category.sections.map((section) => {
                                const Icon = section.icon;
                                const isActive = displayedSectionId === section.id;

                                return (
                                  <button
                                    key={section.id}
                                    onClick={() => handleSectionChange(section.id)}
                                    data-active={isActive}
                                    className={`settings-nav-button group w-full rounded-lg border border-transparent px-3 py-1 text-left transition ${
                                      isActive
                                        ? "bg-muted/50 text-foreground"
                                        : "text-muted-foreground hover:bg-muted/30 hover:text-foreground"
                                    }`}
                                  >
                                    <div className="flex items-center gap-2">
                                      <span
                                        className={`flex h-4 w-4 items-center justify-center rounded-md border border-transparent ${
                                          isActive
                                            ? "bg-muted/60 text-foreground"
                                            : "text-muted-foreground group-hover:text-foreground"
                                        }`}
                                      >
                                        <Icon className="h-4 w-4 block" />
                                      </span>
                                      <span className="text-inherit">{section.title}</span>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {filteredCategories.length === 0 && (
                    <div className="settings-glass rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-slate-300 backdrop-blur-xl">
                      No settings match your search. Try a different keyword.
                    </div>
                  )}
                </div>
              </div>
            </div>

          </div>
        </aside>

        <main className="relative z-10 flex-1 overflow-y-auto rounded-2xl rounded-l-none border border-border border-l-0 bg-[var(--settings-main-bg)]">
          <div className="flex min-h-[64px] items-center justify-between border-b border-border px-6 lg:px-10">
            <div className="text-lg font-semibold text-foreground">
              {activeSettingSection?.title}
            </div>
            {showMessengerHeaderSave ? (
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-2 rounded-full border border-border/45 bg-muted/20 px-3 py-1 text-xs text-muted-foreground">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      messengerSaveStatus.isSaving
                        ? "bg-amber-500"
                        : messengerSaveStatus.hasUnsavedChanges
                          ? "bg-amber-500"
                          : "bg-emerald-500"
                    }`}
                  />
                  <span>
                    {messengerSaveStatus.isSaving
                      ? "Saving changes..."
                      : messengerSaveStatus.hasUnsavedChanges
                        ? "Unsaved changes"
                        : "All changes saved"}
                  </span>
                </div>
                <Button
                  onClick={() => messengerHeaderSaveHandler?.()}
                  isLoading={messengerSaveStatus.isSaving}
                  disabled={!messengerHeaderSaveHandler}
                  className="bg-primary text-primary-foreground shadow-none hover:bg-primary/90"
                >
                  Save Changes
                </Button>
              </div>
            ) : activeSettingSection?.primaryAction ? (
              <button
                onClick={activeSettingSection.primaryAction.onClick}
                className="flex items-center gap-2 rounded-full border border-primary/40 bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-none transition hover:border-primary/60 hover:bg-primary/90"
              >
                {activeSettingSection.primaryAction.icon && (
                  <activeSettingSection.primaryAction.icon className="h-4 w-4" />
                )}
                {activeSettingSection.primaryAction.label}
              </button>
            ) : null}
          </div>
          <div className="px-6 py-6 lg:px-10">
            <div className={`mx-auto flex w-full flex-col ${useWideSectionLayout ? "max-w-none gap-8" : "max-w-[1040px] gap-12"}`}>
              {activeSettingSection && (
                <div className={useWideSectionLayout ? "space-y-8" : "space-y-12"}>
                  <div className={useWideSectionLayout ? "space-y-8" : "space-y-12"}>
                    {ActiveComponent && <ActiveComponent key={`settings-section-${displayedSectionId}`} />}
                  </div>
                </div>
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
