import { useState, useEffect, useMemo, useRef, useCallback, type ComponentType, type ElementType, type ReactNode } from "react";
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
  KeyRound,
  Workflow,
  Mail,
  Activity,
  Brain,
  MessagesSquare,
  Sparkles,
  ClipboardList
} from "lucide-react";
import { getCurrentUserId } from "@/services/permissions";
import { getCurrentUserTeam, Team } from "@/services/teams";
import { isTeamAdmin } from "@/services/teamMembers";
import { getAIEntitlement } from "@/services/entitlements";

import { TeamMembersList } from "@/components/team/team-members-list";
import { SubscriptionDetails } from "@/components/subscription/subscription-details";
import { ProfileSettings } from "@/components/settings/profile-settings";
import { NotificationSettings } from "@/components/settings/notification-settings";
import { AppearanceSettings } from "@/components/settings/appearance-settings";
import { IntegrationsSettings } from "@/components/settings/integrations-settings";
import { BillingSettings } from "@/components/settings/billing-settings";
import { KnowledgeBaseSettings } from "@/components/settings/knowledge-base-settings";
import { HelpCenterSettings } from "@/components/settings/help-center-settings";
import { RulesSettings } from "@/components/settings/rules-settings";
import { AuditLog } from "@/components/settings/audit-log";
import { EmailSettings } from "@/components/settings/email-settings";
import { PrivacySettings } from "@/components/settings/privacy-settings";
import { AIUsageLimits } from "@/components/settings/ai-usage-limits";
import { SystemHealth } from "@/components/settings/system-health";
import { SystemErrors } from "@/components/settings/system-errors";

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
  "knowledge-base": "ai-knowledge",
  "ai-limits": "ai-limits",
  rules: "workflows",
  privacy: "data-retention",
  security: "auth-sessions",
};

type SectionCardProps = {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
};

function SectionCard({ title, description, action, children }: SectionCardProps) {
  return (
    <section className="settings-glass rounded-2xl bg-card p-6 shadow-[0_24px_60px_-40px_rgba(2,6,23,0.85)] backdrop-blur-2xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-lg font-semibold text-foreground">{title}</h3>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {action}
      </div>
      <div className="mt-6">{children}</div>
    </section>
  );
}

function PreferencesSettings() {
  return (
    <div className="space-y-12">
      <AppearanceSettings />
      <NotificationSettings />
    </div>
  );
}

type SecuritySettingsProps = {
  teamId: string | null;
};

function AuthenticationSettings() {
  return (
    <div className="space-y-8">
      <SectionCard
        title="Password"
        description="Keep your workspace access secure with a strong password."
        action={
          <button className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-100 transition hover:border-cyan-200/40 hover:bg-white/10">
            Update password
          </button>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/5 text-slate-100">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-200">Password protection</p>
              <p className="text-xs text-slate-400">Last updated data will appear here.</p>
            </div>
          </div>
          <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs text-emerald-100">
            Active
          </span>
        </div>
      </SectionCard>

      <SectionCard
        title="Active sessions"
        description="Review where you are signed in and revoke access instantly."
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-xl">
            <div>
              <p className="text-sm font-medium text-slate-200">Current session</p>
              <p className="text-xs text-slate-400">Session history will populate as tracking is enabled.</p>
            </div>
            <span className="rounded-full border border-white/15 px-3 py-1 text-xs text-slate-200">This device</span>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Two-factor authentication"
        description="Add an extra layer of protection to your workspace."
      >
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/5 text-slate-100">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-200">Authenticator app</p>
              <p className="text-xs text-slate-400">Secure logins with time-based codes.</p>
            </div>
          </div>
          <span className="rounded-full border border-white/15 px-3 py-1 text-xs text-slate-200">Coming soon</span>
        </div>
      </SectionCard>
    </div>
  );
}

function DeveloperAccessSettings() {
  return (
    <div className="space-y-8">
      <SectionCard
        title="API keys"
        description="Create and manage tokens for secure API access."
      >
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/5 text-slate-100">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-200">Private access tokens</p>
              <p className="text-xs text-slate-400">Scoped access for integrations and automation.</p>
            </div>
          </div>
          <span className="rounded-full border border-white/15 px-3 py-1 text-xs text-slate-200">Coming soon</span>
        </div>
      </SectionCard>
    </div>
  );
}

function AuditLogSettings({ teamId }: SecuritySettingsProps) {
  return (
    <SectionCard
      title="Audit log"
      description="Track changes across rules, domains, and AI settings."
    >
      <AuditLog teamId={teamId} />
    </SectionCard>
  );
}

function SystemStatusSettings({ teamId }: SecuritySettingsProps) {
  return (
    <div className="space-y-8">
      <SectionCard
        title="System health"
        description="Live status for AI, knowledge, help center, email, and billing."
      >
        <SystemHealth teamId={teamId} />
      </SectionCard>

      <SectionCard
        title="System errors"
        description="Recent failures across AI, email, and automation."
      >
        <SystemErrors teamId={teamId} />
      </SectionCard>
    </div>
  );
}

function PlaceholderSettings({
  title,
  description,
  detail,
}: {
  title: string;
  description: string;
  detail: string;
}) {
  return (
    <SectionCard title={title} description={description}>
      <div className="rounded-xl border border-dashed border-white/15 bg-white/5 p-4 text-sm text-slate-300">
        {detail}
      </div>
    </SectionCard>
  );
}

type SettingsHomeProps = {
  onNavigate: (sectionId: string) => void;
  isAdmin: boolean;
  hasAIUsage: boolean;
};

function SettingsHome({ onNavigate, isAdmin, hasAIUsage }: SettingsHomeProps) {
  const quickActions = [
    {
      id: "team-members",
      label: "Invite teammates",
      description: "Add agents and assign roles."
    },
    {
      id: "channels-email",
      label: "Connect email",
      description: "Configure sender identity and deliverability."
    },
    {
      id: "help-center",
      label: "Publish Help Center",
      description: "Set up domains, languages, and visibility."
    },
    {
      id: "ai-limits",
      label: "Set AI limits",
      description: "Define caps and fallback behavior."
    },
    {
      id: "billing",
      label: "Review billing",
      description: "Plans, invoices, and payment methods."
    }
  ].filter((action) => {
    if (!isAdmin) return false;
    if (action.id === "ai-limits" && !hasAIUsage) return false;
    return true;
  });

  const categoryHighlights = [
    {
      id: "general",
      label: "Workspace",
      description: "Account settings, billing, and system status.",
      icon: Building
    },
    {
      id: "team-members",
      label: "Team",
      description: "Teammates, roles, and access.",
      icon: Users
    },
    {
      id: "channels-email",
      label: "Channels",
      description: "Email and chat setup.",
      icon: Mail
    },
    {
      id: "workflows",
      label: "Automation & AI",
      description: "Workflows and AI governance.",
      icon: Sparkles
    },
    {
      id: "help-center",
      label: "Knowledge",
      description: "Help Center and AI knowledge.",
      icon: BookOpen
    },
    {
      id: "integrations",
      label: "Integrations",
      description: "Connected apps and API access.",
      icon: Zap
    },
    {
      id: "auth-sessions",
      label: "Security & Compliance",
      description: "Authentication, audits, and retention.",
      icon: ShieldCheck
    },
    {
      id: "profile",
      label: "Personal",
      description: "Profile and personal preferences.",
      icon: User
    }
  ].filter((category) => isAdmin || category.id === "profile");

  return (
    <div className="space-y-8">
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

      {quickActions.length > 0 && (
        <SectionCard
          title="Quick actions"
          description="Start common setup tasks without hunting through menus."
        >
          <div className="grid gap-3 md:grid-cols-2">
            {quickActions.map((action) => (
              <button
                key={action.id}
                onClick={() => onNavigate(action.id)}
                className="settings-home-card group rounded-xl border border-border bg-card p-4 text-left transition hover:border-border/80 hover:bg-muted/40"
              >
                <p className="text-sm font-semibold text-foreground">{action.label}</p>
                <p className="mt-1 text-xs text-muted-foreground">{action.description}</p>
              </button>
            ))}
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

export default function SettingsPage() {
  const [activeSection, setActiveSection] = useState<string>("home");
  const [isAdmin, setIsAdmin] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [teamData, setTeamData] = useState<Team | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchPanelRef = useRef<HTMLDivElement | null>(null);
  const location = useLocation();
  const navigate = useNavigate();

  const showIntegrations = true;

  const updateSearchParams = useCallback((nextSection?: string) => {
    const params = new URLSearchParams(location.search);
    if (nextSection) {
      params.set("section", nextSection);
    }
    params.delete("onboarding");
    const nextSearch = params.toString();
    navigate(
      { pathname: location.pathname, search: nextSearch ? `?${nextSearch}` : "" },
      { replace: true }
    );
  }, [location.pathname, location.search, navigate]);

  const handleSectionChange = useCallback((nextSection: string, keepSearch = false) => {
    setActiveSection(nextSection);
    updateSearchParams(nextSection);
    if (!keepSearch) {
      setSearchQuery("");
    }
  }, [updateSearchParams]);

  const closeSearch = useCallback(() => {
    setIsSearchOpen(false);
    setSearchQuery("");
  }, []);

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

  const hasAIUsage = getAIEntitlement(teamData).canUseAI;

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
              hasAIUsage={hasAIUsage}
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
            description: "Plan overview, limits, and renewal timeline.",
            icon: LayoutGrid,
            component: SubscriptionDetails,
            keywords: ["plan", "limits", "seats", "workspace", "account", "organization"],
          },
          {
            id: "billing",
            title: "Billing & plans",
            description: "Plans, usage, invoices, and payment methods.",
            icon: CreditCard,
            component: () => <BillingHub hasAIUsage={Boolean(hasAIUsage)} />,
            keywords: ["billing", "plan", "usage", "invoices", "payment", "subscription"],
          },
          {
            id: "system-status",
            title: "System status",
            description: "Live health, errors, and AI service status.",
            icon: Activity,
            component: () => <SystemStatusSettings teamId={teamData?.id ?? null} />,
            keywords: ["status", "health", "errors", "uptime", "monitoring"],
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
            description: "Manage teammates, invitations, and access.",
            icon: Users,
            component: TeamMembersList,
            keywords: ["members", "teammates", "agents", "staff", "invitations", "roles"],
          },
          {
            id: "roles-permissions",
            title: "Roles & permissions",
            description: "Define permissions and role templates.",
            icon: ShieldCheck,
            component: () => (
              <PlaceholderSettings
                title="Roles & permissions"
                description="Define what each role can access."
                detail="Role templates and the permission matrix will live here as the team settings expand."
              />
            ),
            keywords: ["roles", "permissions", "access", "policy", "matrix"],
          },
        ],
      });

      categories.push({
        id: "channels",
        title: "Channels",
        icon: Mail,
        sections: [
          {
            id: "channels-email",
            title: "Email",
            description: "Sender identity, signatures, and deliverability.",
            icon: Mail,
            component: EmailSettings,
            keywords: ["email", "signature", "alias", "deliverability", "spf", "dkim", "dmarc"],
          },
          {
            id: "channels-messenger",
            title: "Messenger / Chat",
            description: "Configure in-app chat and widget behavior.",
            icon: MessagesSquare,
            component: () => (
              <PlaceholderSettings
                title="Messenger / Chat"
                description="Customize chat branding and availability."
                detail="Chat controls will surface here once the messenger experience is enabled."
              />
            ),
            keywords: ["messenger", "chat", "widget", "live chat"],
          },
        ],
      });

      const automationSections: SettingsSection[] = [
        {
          id: "workflows",
          title: "Workflows",
          description: "Automate routing, tagging, and alerts.",
          icon: Workflow,
          component: RulesSettings,
          keywords: ["automation", "rules", "workflows", "routing", "triggers"],
        },
        {
          id: "ai-features",
          title: "AI features",
          description: "Manage which AI capabilities are active.",
          icon: Sparkles,
          component: () => (
            <PlaceholderSettings
              title="AI features"
              description="Toggle AI assistants and copilots."
              detail="Feature-level AI controls will appear here as more AI tools are rolled out."
            />
          ),
          keywords: ["ai", "assistant", "copilot", "automation"],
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
        title: "Automation & AI",
        icon: Sparkles,
        sections: automationSections,
      });

      const knowledgeSections: SettingsSection[] = [
        {
          id: "help-center",
          title: "Help Center",
          description: "Public articles, domains, and localization.",
          icon: BookOpen,
          component: () => <HelpCenterSettings teamId={teamData?.id ?? null} />,
          keywords: ["help center", "knowledge base", "articles", "domains", "languages"],
        },
      ];

      if (hasAIUsage) {
        knowledgeSections.push({
          id: "ai-knowledge",
          title: "AI knowledge",
          description: "Upload documents and monitor AI knowledge health.",
          icon: Brain,
          component: KnowledgeBaseSettings,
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
              description: "Connect the tools your team already uses.",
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
            id: "auth-sessions",
            title: "Authentication & sessions",
            description: "Password policies and active session controls.",
            icon: ShieldCheck,
            component: AuthenticationSettings,
            keywords: ["password", "2fa", "sessions", "authentication", "login"],
          },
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
          {
            id: "developer-access",
            title: "Developer access",
            description: "API keys and programmatic access.",
            icon: KeyRound,
            component: DeveloperAccessSettings,
            keywords: ["api", "keys", "tokens", "developer", "integration"],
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
        description: "Appearance, notifications, and personal defaults.",
        icon: SlidersHorizontal,
        component: PreferencesSettings,
        keywords: ["theme", "notifications", "appearance", "preferences"],
      },
    ];

    categories.push({
      id: "personal",
      title: "Personal",
      icon: User,
      sections: personalSections,
    });

    return categories;
  }, [handleSectionChange, hasAIUsage, isAdmin, showIntegrations, teamData?.id]);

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

  useEffect(() => {
    const section = new URLSearchParams(location.search).get("section");
    if (!section) return;

    const normalizedSection = legacySectionMap[section] || section;
    if (allSections.some((item) => item.id === normalizedSection)) {
      setActiveSection(normalizedSection);
      if (normalizedSection !== section) {
        updateSearchParams(normalizedSection);
      }
    }
  }, [location.search, allSections]);

  useEffect(() => {
    if (!allSections.length) return;
    if (!allSections.some((section) => section.id === activeSection)) {
      const fallback = allSections[0].id;
      setActiveSection(fallback);
      updateSearchParams(fallback);
    }
  }, [activeSection, allSections]);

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

  const activeSettingSection = allSections.find((section) => section.id === activeSection);
  const ActiveComponent = activeSettingSection?.component;

  useEffect(() => {
    const currentCategory = settingsCategories.find((category) =>
      category.sections.some((section) => section.id === activeSection)
    );
    if (!currentCategory) return;
    setExpandedCategories((prev) => ({
      ...prev,
      [currentCategory.id]: true,
    }));
  }, [activeSection, settingsCategories]);

  const toggleCategory = useCallback((categoryId: string) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [categoryId]: !prev[categoryId],
    }));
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
        <aside className="w-60 max-w-[240px] shrink-0 rounded-2xl rounded-r-none border border-border border-r bg-[var(--sidebar-bg)]">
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
                    className={`absolute left-1/2 top-9 z-20 transition-all duration-200 ${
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
                        <div className="absolute left-0 right-0 top-11 z-20 rounded-2xl border border-border bg-card p-4 shadow-[0_20px_50px_-30px_rgba(2,6,23,0.8)] backdrop-blur-2xl">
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
                    if (category.id === "home") {
                      const section = category.sections[0];
                      const Icon = section.icon;
                      const isActive = activeSection === section.id;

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
                        </div>
                      );
                    }

                    return (
                      <div key={category.id} className="space-y-1">
                        <button
                          onClick={() => toggleCategory(category.id)}
                          data-expanded={expandedCategories[category.id] || normalizedQuery}
                          className="settings-accordion-button group flex w-full items-center justify-between rounded-lg border border-transparent bg-transparent px-3 py-1 text-left transition"
                        >
                          <span className="flex items-center gap-2">{category.title}</span>
                          <span
                            className={`text-muted-foreground transition ${expandedCategories[category.id] || normalizedQuery ? "rotate-90" : ""}`}
                          >
                            <ChevronRight className="h-4 w-4 block" />
                          </span>
                        </button>
                        {(expandedCategories[category.id] || normalizedQuery) && (
                          <div className="space-y-0.5">
                            {category.sections.map((section) => {
                              const Icon = section.icon;
                              const isActive = activeSection === section.id;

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
                        )}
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

        <main className="flex-1 overflow-y-auto rounded-2xl rounded-l-none border border-border border-l-0 bg-card">
          <div className="flex min-h-[64px] items-center justify-between border-b border-border px-6 lg:px-10">
            <div className="text-lg font-semibold text-foreground">
              {activeSettingSection?.title}
            </div>
            {activeSettingSection?.primaryAction && (
              <button
                onClick={activeSettingSection.primaryAction.onClick}
                className="flex items-center gap-2 rounded-full border border-primary/40 bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-none transition hover:border-primary/60 hover:bg-primary/90"
              >
                {activeSettingSection.primaryAction.icon && (
                  <activeSettingSection.primaryAction.icon className="h-4 w-4" />
                )}
                {activeSettingSection.primaryAction.label}
              </button>
            )}
          </div>
          <div className="px-6 py-6 lg:px-10">
            <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-12">
              {activeSettingSection && (
                <div className="space-y-12 motion-safe:animate-fade-in-up" style={{ animationDelay: "120ms" }}>
                  <div className="space-y-12">
                    {ActiveComponent && <ActiveComponent />}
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
