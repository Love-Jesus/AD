import { useState, useEffect } from "react";
import { Routes, Route, Link, useLocation } from "react-router-dom";
import { useDashboardAnalytics } from "@/hooks/useDashboardAnalytics";
import { useTeamContext } from "@/hooks/useTeamContext";
import { getAIEntitlement } from "@/services/entitlements";
import { db } from "@/lib/firebase";
import { collection, doc, getDoc, getDocs, limit, onSnapshot, query, where } from "firebase/firestore";
import { 
  Card, 
  CardContent, 
  CardDescription, 
  CardFooter,
  CardHeader, 
  CardTitle 
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { 
  ArrowUpRight, 
  ArrowDownRight, 
  Users, 
  Calendar, 
  MousePointerClick, 
  BarChart3,
  Filter,
  DollarSign,
  Bot,
  Target,
  MessageSquareWarning,
  Clock,
  Sparkles,
  Hourglass,
  CheckCircle,
  UsersRound,
  Smile,
  Activity,
  ArrowUpRightFromSquare,
  ListTodo,
  SunDim,
  TrendingUp,
  ArrowRight,
  Download,
  AlertTriangle,
  Lightbulb,
  Shield
} from "lucide-react";
import {
  BarChart as RechartsBarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
  Legend,
  PieChart,
  Pie,
  Cell
} from "recharts";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const fontStack = "\"Sora\", \"Space Grotesk\", \"IBM Plex Sans\", \"Helvetica Neue\", \"Segoe UI\", sans-serif";

// Enhanced Sparkline Component
function Sparkline({ data, dataKey, minHeight = 40, color = "var(--primary)" }: { 
  data: Array<Record<string, number>>; 
  dataKey: string; 
  minHeight?: number;
  color?: string;
}) {
  return (
    <ResponsiveContainer width="100%" height={minHeight}>
      <AreaChart data={data} margin={{ top: 0, right: 0, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id={`sparklineGradient-${color}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={color} stopOpacity={0.8} />
            <stop offset="95%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <RechartsTooltip
          contentStyle={{
            backgroundColor: 'var(--card)',
            borderColor: 'var(--border)',
            color: 'var(--foreground)',
            fontSize: '12px',
            padding: '8px 12px',
            borderRadius: '8px',
            border: '1px solid var(--border)',
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.4)'
          }}
          labelStyle={{ display: 'none' }}
          formatter={(value: number) => [`${value}`, '']}
        />
        <Area
          type="monotone"
          dataKey={dataKey}
          stroke={color}
          fill={`url(#sparklineGradient-${color})`}
          strokeWidth={2}
          dot={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

// Enhanced Metric Card Component with better spacing and visual hierarchy
function MetricCard({ 
  title, 
  value, 
  change, 
  icon: Icon,
  isLoading = false,
  target,
  thresholds,
  contextualInsight,
  sparklineData,
  size = "default"
}: { 
  title: string; 
  value: string | number; 
  change?: number; 
  icon: React.ElementType;
  isLoading?: boolean;
  target?: number;
  thresholds?: { good: number; warning: number; red: number };
  contextualInsight?: string;
  sparklineData?: Array<Record<string, number>>;
  size?: "default" | "large";
}) {
  const getPerformanceColor = () => {
    if (typeof value === 'number' && thresholds) {
      if (title.includes("Confusion") || title.includes("Fallback") || title.includes("Effort Score")) {
        if (value <= thresholds.good) return 'border-emerald-500/20';
        if (value <= thresholds.warning) return 'border-amber-500/20';
        return 'border-rose-500/20';
      } else {
        if (value >= thresholds.good) return 'border-emerald-500/20';
        if (value >= thresholds.warning) return 'border-amber-500/20';
        return 'border-rose-500/20';
      }
    }
    return 'border-border';
  };

  const cardHeight = size === "large" ? "min-h-[140px]" : "min-h-[120px]";

  return (
    <Card className={`group relative overflow-hidden bg-card backdrop-blur-xl border ${getPerformanceColor()} hover:bg-card/80 transition-all duration-500 hover:scale-[1.02] hover:shadow-2xl hover:shadow-black/20 ${cardHeight}`}>
      <CardContent className="p-6">
        {isLoading ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <Skeleton className="h-5 w-5 rounded-full bg-muted" />
              <Skeleton className="h-4 w-32 bg-muted" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-8 w-20 bg-muted" />
              <Skeleton className="h-4 w-16 bg-muted" />
            </div>
            {sparklineData && <Skeleton className="h-10 w-full bg-muted" />}
          </div>
        ) : (
          <div className="space-y-4">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="flex items-center gap-3 cursor-help">
                    <div className="p-2 rounded-lg bg-muted/50 group-hover:bg-muted transition-colors">
                      <Icon className="h-4 w-4 text-muted-foreground" />
                    </div>
                    <p className="text-sm font-medium text-muted-foreground group-hover:text-foreground transition-colors">
                      {title}
                    </p>
                  </div>
                </TooltipTrigger>
                <TooltipContent className="bg-card border-border text-foreground">
                  {target !== undefined && (
                    <p>Target: {target}{typeof value === 'number' && title.includes("%") ? '%' : ''}</p>
                  )}
                  {contextualInsight && <p className="mt-1">{contextualInsight}</p>}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
            
            <div className="space-y-2">
              <div className="flex items-baseline gap-3">
                <h3 className={`font-bold text-foreground group-hover:text-foreground transition-colors ${size === "large" ? "text-3xl" : "text-2xl"}`}>
                  {value}
                </h3>
                {change !== undefined && (
                  <div className={`flex items-center text-xs font-semibold rounded-full px-2.5 py-1 ${
                    change >= 0 
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' 
                      : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                  }`}>
                    {change >= 0 ? (
                      <ArrowUpRight className="h-3 w-3 mr-1" />
                    ) : (
                      <ArrowDownRight className="h-3 w-3 mr-1" />
                    )}
                    <span>{Math.abs(change)}%</span>
                  </div>
                )}
              </div>
              
              {sparklineData && (
                <div className="mt-3 -mx-2">
                  <Sparkline 
                    data={sparklineData} 
                    dataKey="value" 
                    minHeight={40}
                    color={change && change >= 0 ? "var(--accent-green)" : "var(--destructive)"}
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// Enhanced Conversion Funnel Component
function ConversionFunnel({ data, isLoading = false }: { 
  data: { interaction: number; lead: number; demoBooked: number };
  isLoading?: boolean;
}) {
  const stages = [
    { name: 'Interactions', value: data.interaction, color: 'var(--chart-1)', icon: MousePointerClick },
    { name: 'Leads', value: data.lead, color: 'var(--chart-2)', icon: Users },
    { name: 'Demo Booked', value: data.demoBooked, color: 'var(--chart-3)', icon: Calendar }
  ];

  const getConversionRate = (current: number, previous: number) => {
    return previous > 0 ? ((current / previous) * 100).toFixed(1) : '0.0';
  };

  return (
    <Card className="bg-card backdrop-blur-xl border border-border hover:bg-card/80 transition-all duration-500">
      <CardHeader className="pb-4">
        <CardTitle className="text-foreground flex items-center gap-2">
          <TrendingUp className="h-5 w-5" />
          Conversion Funnel
        </CardTitle>
        <CardDescription className="text-muted-foreground">
          Customer journey from widget interaction to closed deal
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {isLoading ? (
          <div className="space-y-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-16 w-full bg-muted" />
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {stages.map((stage, index) => {
              const Icon = stage.icon;
              const isLast = index === stages.length - 1;
              const conversionRate = index > 0 ? getConversionRate(stage.value, stages[index - 1].value) : null;
              
              return (
                <div key={stage.name} className="relative">
                  <div className="flex items-center justify-between p-4 rounded-xl bg-muted/50 border border-border hover:bg-muted transition-all duration-300">
                    <div className="flex items-center gap-4">
                      <div 
                        className="p-3 rounded-lg"
                        style={{ backgroundColor: `${stage.color}20`, border: `1px solid ${stage.color}40` }}
                      >
                        <Icon className="h-5 w-5" style={{ color: stage.color }} />
                      </div>
                      <div>
                        <h4 className="font-semibold text-foreground">{stage.name}</h4>
                        {conversionRate && (
                          <p className="text-sm text-muted-foreground">{conversionRate}% conversion</p>
                        )}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-bold text-foreground">{stage.value}</div>
                    </div>
                  </div>
                  
                  {!isLast && (
                    <div className="flex justify-center py-2">
                      <ArrowRight className="h-4 w-4 text-muted-foreground" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// Enhanced Chart Components with better styling
function EnhancedAreaChart({ 
  title, 
  description, 
  data, 
  height = 320,
  dataKeys = ['chats', 'leads']
}: { 
  title: string; 
  description?: string; 
  data: Array<Record<string, string | number>>; 
  height?: number;
  dataKeys?: string[];
}) {
  return (
    <Card className="bg-card backdrop-blur-xl border border-border hover:bg-card/80 transition-all duration-500">
      <CardHeader className="pb-4">
        <CardTitle className="text-foreground">{title}</CardTitle>
        {description && <CardDescription className="text-muted-foreground">{description}</CardDescription>}
      </CardHeader>
      <CardContent>
        <div style={{ height: `${height}px`, width: '100%' }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 20, right: 30, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="chatGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.05} />
                </linearGradient>
                <linearGradient id="leadGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--chart-2)" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="var(--chart-2)" stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis 
                dataKey="month" 
                stroke="var(--muted-foreground)" 
                fontSize={12} 
                tickLine={false}
                axisLine={false}
              />
              <YAxis 
                stroke="var(--muted-foreground)" 
                fontSize={12}
                tickLine={false}
                axisLine={false}
              />
              <RechartsTooltip 
                contentStyle={{ 
                  backgroundColor: 'var(--card)', 
                  borderColor: 'var(--border)',
                  color: 'var(--foreground)',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.4)'
                }} 
                cursor={{ stroke: 'var(--border)' }}
              />
              <Legend 
                verticalAlign="top" 
                align="right" 
                height={36}
                iconType="circle"
                wrapperStyle={{ color: 'var(--muted-foreground)' }}
              />
              <Area 
                name="Started Chats"
                type="monotone" 
                dataKey={dataKeys[0]} 
                stroke="var(--chart-1)" 
                fill="url(#chatGradient)" 
                strokeWidth={2}
                dot={{ r: 4, fill: "var(--chart-1)", strokeWidth: 2, stroke: "var(--background)" }}
              />
              <Area 
                name="Leads/Demos"
                type="monotone" 
                dataKey={dataKeys[1]} 
                stroke="var(--chart-2)" 
                fill="url(#leadGradient)" 
                strokeWidth={2}
                dot={{ r: 4, fill: "var(--chart-2)", strokeWidth: 2, stroke: "var(--background)" }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

// Enhanced Bar Chart Component
function EnhancedBarChart({ 
  title, 
  description, 
  data, 
  dataKey = 'value',
  height = 300,
  color = "var(--primary)"
}: { 
  title: string; 
  description?: string; 
  data: Array<Record<string, string | number>>; 
  dataKey?: string;
  height?: number;
  color?: string;
}) {
  return (
    <Card className="bg-card backdrop-blur-xl border border-border hover:bg-card/80 transition-all duration-500">
      <CardHeader className="pb-4">
        <CardTitle className="text-foreground">{title}</CardTitle>
        {description && <CardDescription className="text-muted-foreground">{description}</CardDescription>}
      </CardHeader>
      <CardContent>
        <div style={{ height: `${height}px`, width: '100%' }}>
          <ResponsiveContainer width="100%" height="100%">
            <RechartsBarChart data={data} margin={{ top: 20, right: 30, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis 
                dataKey="name" 
                stroke="var(--muted-foreground)" 
                fontSize={12}
                tickLine={false}
                axisLine={false}
              />
              <YAxis 
                stroke="var(--muted-foreground)" 
                fontSize={12}
                tickLine={false}
                axisLine={false}
              />
              <RechartsTooltip 
                contentStyle={{ 
                  backgroundColor: 'var(--card)', 
                  borderColor: 'var(--border)',
                  color: 'var(--foreground)',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.4)'
                }} 
                cursor={{ fill: 'rgba(255,255,255,0.05)' }}
              />
              <Bar 
                dataKey={dataKey} 
                fill={color}
                radius={[6, 6, 0, 0]}
                maxBarSize={60}
              />
            </RechartsBarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

const formatRelativeTime = (date?: Date | null) => {
  if (!date || Number.isNaN(date.getTime())) return '—';
  const diffMs = Date.now() - date.getTime();
  if (diffMs < 60 * 1000) return 'just now';
  const diffMinutes = Math.floor(diffMs / (60 * 1000));
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
};

const resolveLastUpdated = (metrics: any): Date | null => {
  if (!metrics) return null;
  const candidate = metrics.lastUpdated ?? metrics.timestamp;
  if (!candidate) return null;
  if (candidate instanceof Date) return candidate;
  if (typeof candidate === 'string' || typeof candidate === 'number') {
    const parsed = new Date(candidate);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (typeof candidate?.toDate === 'function') {
    return candidate.toDate();
  }
  return null;
};

type DashboardNavItem = {
  key: 'overview' | 'team-insights';
  label: string;
  path: string;
  icon: React.ElementType;
};

function DashboardSidebar({ items, activeKey }: { items: DashboardNavItem[]; activeKey: DashboardNavItem["key"] }) {
  return (
    <aside className="w-60 max-w-[240px] shrink-0 border-r border-border bg-transparent">
      <div className="flex h-full flex-col">
        <div className="border-b border-border px-4 py-4 min-h-[64px]">
          <div className="flex items-center gap-3">
            <p className="text-lg font-semibold text-foreground">Dashboard</p>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-3">
          <div className="space-y-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2 px-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Overview
              </div>
              <div className="space-y-1">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeKey === item.key;
                  return (
                    <Link
                      key={item.key}
                      to={item.path}
                      data-active={isActive}
                      className={`settings-nav-button group w-full rounded-2xl border border-transparent px-3 py-2 text-left transition ${
                        isActive
                          ? "bg-muted/50 text-foreground"
                          : "text-muted-foreground hover:bg-muted/30 hover:text-foreground"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`flex h-7 w-7 items-center justify-center rounded-lg border border-transparent ${
                            isActive
                              ? "bg-muted/60 text-foreground"
                              : "text-muted-foreground group-hover:text-foreground"
                          }`}
                        >
                          <Icon className="dashboard-nav-icon h-4 w-4" strokeWidth={2} aria-hidden="true" />
                        </span>
                        <span className="text-[13px] font-medium text-inherit">{item.label}</span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}

function EmptyStateCard({
  title,
  description,
  actionLabel
}: {
  title: string;
  description: string;
  actionLabel: string;
}) {
  return (
    <section className="settings-glass rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-2xl">
      <div className="space-y-2">
        <p className="text-sm font-semibold text-white">{title}</p>
        <p className="text-xs text-slate-400">{description}</p>
      </div>
      <div className="mt-4">
        <Button variant="secondary" size="sm">
          {actionLabel}
        </Button>
      </div>
    </section>
  );
}

function NeedsAttentionCard({
  items,
  isLoading
}: {
  items: Array<{ label: string; value: number; href: string }>;
  isLoading: boolean;
}) {
  const total = items.reduce((sum, item) => sum + item.value, 0);

  return (
    <section className="settings-glass rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-2xl">
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-white">Needs attention</h3>
        <p className="text-xs text-slate-400">
          {total === 0 ? 'All caught up' : 'Actionable items waiting'}
        </p>
      </div>
      <div className="mt-4 space-y-2">
        {isLoading && (
          <div className="space-y-2">
            <Skeleton className="h-4 w-40 bg-white/10" />
            <Skeleton className="h-4 w-32 bg-white/10" />
            <Skeleton className="h-4 w-28 bg-white/10" />
          </div>
        )}
        {!isLoading && total === 0 && (
          <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-3 text-xs text-slate-400">
            No urgent items right now.
          </div>
        )}
        {!isLoading &&
          total > 0 &&
          items.map(item => (
            <Link
              key={item.label}
              to={item.href}
              className="group flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-300 transition hover:border-white/20 hover:bg-white/10"
            >
              <span className="group-hover:text-white">{item.label}</span>
              <span className="font-semibold text-white">{item.value}</span>
            </Link>
          ))}
      </div>
      <div className="mt-4">
        <Link
          to="/inbox"
          className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-[11px] font-semibold text-slate-100 transition hover:border-white/30 hover:bg-white/10"
        >
          View inbox
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </section>
  );
}

function MinimalStatCard({
  label,
  value,
  change,
  isLoading
}: {
  label: string;
  value: string | number;
  change?: number;
  isLoading?: boolean;
}) {
  return (
    <section className="settings-glass rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-2xl">
      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-3 w-24 bg-white/10" />
          <Skeleton className="h-7 w-20 bg-white/10" />
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-500">
            {label}
          </p>
          <div className="flex items-baseline gap-3">
            <span className="text-2xl font-semibold text-white">{value}</span>
            {change !== undefined && (
              <span
                className={`text-xs font-semibold ${
                  change >= 0 ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {change >= 0 ? "+" : "-"}
                {Math.abs(change)}%
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function LiveStrip({
  items,
  isLoading
}: {
  items: Array<{ label: string; value: string | number }>;
  isLoading?: boolean;
}) {
  return (
    <section className="settings-glass rounded-2xl border border-white/10 bg-white/5 px-4 py-3 backdrop-blur-2xl">
      <div className="flex flex-wrap items-center gap-6">
        {items.map(item => (
          <div key={item.label} className="flex items-center gap-2 text-xs text-slate-400">
            <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-500">
              {item.label}
            </span>
            {isLoading ? (
              <Skeleton className="h-3 w-10 bg-white/10" />
            ) : (
              <span className="text-sm font-semibold text-white">{item.value}</span>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function InsightCard({
  title,
  description,
  actionLabel,
  actionHref
}: {
  title: string;
  description: string;
  actionLabel: string;
  actionHref: string;
}) {
  return (
    <section className="settings-glass rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-2xl">
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      <p className="mt-2 text-xs text-slate-400">{description}</p>
      <div className="mt-4">
        <Link
          to={actionHref}
          className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-[11px] font-semibold text-slate-100 transition hover:border-white/30 hover:bg-white/10"
        >
          {actionLabel}
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </section>
  );
}

type TeamRosterItem = {
  id: string;
  name: string;
  status: string;
  activeChatCount: number;
  maxChats: number;
};

function TeamRosterCard() {
  const { currentTeamId } = useTeamContext();
  const [members, setMembers] = useState<TeamRosterItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadMembers = async () => {
      if (!currentTeamId) return;
      setLoading(true);
      try {
        const membersQuery = query(
          collection(db, "teamMembers"),
          where("teamId", "==", currentTeamId),
          limit(6)
        );
        const snapshot = await getDocs(membersQuery);
        const items = await Promise.all(
          snapshot.docs.map(async (docSnap) => {
            const memberData = docSnap.data() || {};
            const userSnap = await getDoc(doc(db, "users", docSnap.id));
            const userData = userSnap.exists() ? userSnap.data() : {};
            return {
              id: docSnap.id,
              name: userData?.name || userData?.email?.split("@")[0] || "Agent",
              status: userData?.status || memberData?.status || "offline",
              activeChatCount: userData?.activeChatCount || memberData?.activeChatCount || 0,
              maxChats: userData?.maxConcurrentChats || memberData?.maxConcurrentChats || 3
            };
          })
        );
        setMembers(items);
      } catch (error) {
        console.error("Failed to load team roster", error);
      } finally {
        setLoading(false);
      }
    };

    loadMembers();
  }, [currentTeamId]);

  return (
    <section className="settings-glass rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-2xl">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-white">Team roster</h3>
        <span className="text-[11px] text-slate-500">Live status</span>
      </div>
      <div className="mt-4 space-y-3">
        {loading && (
          <div className="space-y-2">
            <Skeleton className="h-4 w-40 bg-white/10" />
            <Skeleton className="h-4 w-36 bg-white/10" />
            <Skeleton className="h-4 w-32 bg-white/10" />
          </div>
        )}
        {!loading && members.length === 0 && (
          <p className="text-xs text-slate-400">Invite teammates to see live coverage.</p>
        )}
        {!loading &&
          members.map((member) => (
            <div key={member.id} className="flex items-center justify-between text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-emerald-400/80" />
                <span className="text-white">{member.name}</span>
              </div>
              <span className="text-slate-400">
                {member.activeChatCount}/{member.maxChats} active
              </span>
            </div>
          ))}
      </div>
    </section>
  );
}

// Enhanced Activity Item Component
function ActivityItem({ 
  type, 
  company, 
  action, 
  timestamp 
}: { 
  type: string; 
  company: string; 
  action: string; 
  timestamp: Date 
}) {
  const getIcon = () => {
    switch (type) {
      case 'lead':
        return <Users className="h-4 w-4 text-emerald-400" />;
      case 'widget':
        return <MousePointerClick className="h-4 w-4 text-blue-400" />;
      case 'conversion':
        return <Calendar className="h-4 w-4 text-purple-400" />;
      default:
        return <Users className="h-4 w-4 text-muted-foreground" />;
    }
  };
  
  const formatTime = (date: Date) => {
    // Ensure we have a valid Date object
    const validDate = date instanceof Date ? date : new Date(date);
    return validDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };
  
  return (
    <div className="flex items-start space-x-4 p-3 rounded-lg hover:bg-muted/50 transition-colors">
      <div className="p-2 rounded-lg bg-muted">
        {getIcon()}
      </div>
      <div className="flex-1 space-y-1">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-foreground">{company}</p>
          <span className="text-xs text-muted-foreground">{formatTime(timestamp)}</span>
        </div>
        <p className="text-sm text-muted-foreground">{action}</p>
      </div>
    </div>
  );
}

// Enhanced Export Button with Tooltip
function EnhancedExportButton({ isLoading = false }: { isLoading?: boolean }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button 
            variant="dashboardOutline" 
            disabled={isLoading}
          >
            <Download className="h-4 w-4 mr-2" />
            Export
          </Button>
        </TooltipTrigger>
        <TooltipContent className="bg-card border-border text-foreground max-w-xs">
          <div className="space-y-2">
            <p className="font-semibold">Export for CRM sync</p>
            <p className="text-sm text-muted-foreground">
              CSV, Excel formats with field mapping for HubSpot, Salesforce, Pipedrive
            </p>
            <p className="text-xs text-muted-foreground">
              Full integrations coming soon
            </p>
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}


// Actionable Insights Component
function ActionableInsights({ dashboardData }: { dashboardData: DashboardData }) {
  const insights = [
    {
      type: 'success',
      icon: TrendingUp,
      title: 'Demo Conversion Improving',
      description: `Demo conversion up ${dashboardData.demoConversionRate.change}% - consider scaling successful tactics`,
      action: 'View Demo Analytics'
    },
    {
      type: 'warning',
      icon: AlertTriangle,
      title: 'Response Time Alert',
      description: 'Lead response time could be faster. Target: 30s, Current: 45s',
      action: 'Optimize Workflow'
    },
    {
      type: 'info',
      icon: Lightbulb,
      title: 'AI Opportunity',
      description: `AI handling ${dashboardData.aiResolutionRate.value}% of chats. Potential to increase automation`,
      action: 'Review AI Settings'
    }
  ];

  return (
    <Card className="bg-card backdrop-blur-xl border border-border">
      <CardHeader>
        <CardTitle className="text-foreground flex items-center gap-2">
          <Lightbulb className="h-5 w-5" />
          Actionable Insights
        </CardTitle>
        <CardDescription className="text-muted-foreground">
          AI-powered recommendations to improve performance
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {insights.map((insight, index) => {
          const Icon = insight.icon;
          const colorMap = {
            success: 'emerald',
            warning: 'amber',
            info: 'blue'
          };
          const color = colorMap[insight.type as keyof typeof colorMap];
          
          return (
            <div key={index} className="flex items-start gap-4 p-4 rounded-lg bg-muted/50 border border-border hover:bg-muted transition-all duration-300">
              <div className={`p-2 rounded-lg bg-${color}-500/10 border border-${color}-500/20`}>
                <Icon className={`h-4 w-4 text-${color}-400`} />
              </div>
              <div className="flex-1 space-y-2">
                <h4 className="font-semibold text-foreground">{insight.title}</h4>
                <p className="text-sm text-muted-foreground">{insight.description}</p>
                <Button 
                  variant="dashboardOutline" 
                  size="sm" 
                  className={`text-${color}-400`}
                >
                  {insight.action}
                </Button>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

// Enhanced Donut Chart Component
function EnhancedDonutChart({ 
  title, 
  description, 
  data, 
  height = 300 
}: { 
  title: string; 
  description?: string; 
  data: Array<{ name: string; value: number; color: string }>; 
  height?: number;
}) {
  const COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];
  
  return (
    <Card className="bg-card backdrop-blur-xl border border-border hover:bg-card/80 transition-all duration-500">
      <CardHeader className="pb-4">
        <CardTitle className="text-foreground">{title}</CardTitle>
        {description && <CardDescription className="text-muted-foreground">{description}</CardDescription>}
      </CardHeader>
      <CardContent>
        <div style={{ height: `${height}px`, width: '100%' }}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                cx="50%"
                cy="50%"
                innerRadius={60}
                outerRadius={100}
                paddingAngle={2}
                dataKey="value"
              >
                {data.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <RechartsTooltip 
                contentStyle={{ 
                  backgroundColor: 'var(--card)', 
                  borderColor: 'var(--border)',
                  color: 'var(--foreground)',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.4)'
                }} 
              />
              <Legend 
                verticalAlign="bottom" 
                height={36}
                wrapperStyle={{ color: 'var(--muted-foreground)' }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

// Team Activity Section Component
function TeamActivitySection({ dashboardData, isLoading = false }: { dashboardData: DashboardData; isLoading?: boolean }) {
  return (
    <Card className="bg-card backdrop-blur-xl border border-border">
      <CardHeader>
        <CardTitle className="text-foreground flex items-center gap-2">
          <Users className="h-5 w-5" />
          Team Snapshot
        </CardTitle>
        <CardDescription className="text-muted-foreground">
          Current operational efficiency
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-14 w-full bg-muted" />
            ))}
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between rounded-xl border border-border bg-muted/40 px-4 py-3">
              <div>
                <p className="text-sm text-muted-foreground">Active conversations</p>
                <p className="text-xl font-semibold text-foreground">{dashboardData.activeConversations.value}</p>
              </div>
              <div className="text-right text-sm text-muted-foreground">
                Target {dashboardData.activeConversations.target}
              </div>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border bg-muted/40 px-4 py-3">
              <div>
                <p className="text-sm text-muted-foreground">Average response time</p>
                <p className="text-xl font-semibold text-foreground">{dashboardData.averageResponseTime.value}s</p>
              </div>
              <div className="text-right text-sm text-muted-foreground">
                Median {dashboardData.leadResponseTime.value}s
              </div>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border bg-muted/40 px-4 py-3">
              <div>
                <p className="text-sm text-muted-foreground">Agent efficiency</p>
                <p className="text-xl font-semibold text-foreground">{dashboardData.agentEfficiencyScore.value}/day</p>
              </div>
              <div className="text-right text-sm text-muted-foreground">
                Coverage {dashboardData.peakHoursCoverage.value}%
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

// Professional Team Dashboard Component
function ProfessionalTeamDashboard({ timePeriod, setTimePeriod, isLoading, onBack }: DashboardViewProps & { onBack: () => void }) {
  type GoalType = {
    target: number;
    current: number;
    unit: string;
    reverse?: boolean;
  };

  const teamGoals = {
    monthly: {
      chatsHandled: { target: 500, current: 387, unit: 'chats' } as GoalType,
      avgResponseTime: { target: 45, current: 49, unit: 'seconds', reverse: true } as GoalType,
      customerSatisfaction: { target: 95, current: 96.5, unit: '%' } as GoalType,
      leadConversions: { target: 50, current: 42, unit: 'leads' } as GoalType
    }
  };

  const teamMembers = [
    {
      name: 'Sarah Chen',
      role: 'Senior Agent',
      status: 'online',
      performance: 'excellent',
      metrics: {
        chatsHandled: { current: 123, target: 120, unit: 'chats' },
        avgResponseTime: { current: 42, target: 45, unit: 's', reverse: true },
        satisfaction: { current: 98, target: 95, unit: '%' },
        conversionRate: { current: 24, target: 20, unit: '%' }
      }
    },
    {
      name: 'Mike Rodriguez',
      role: 'Agent',
      status: 'online',
      performance: 'good',
      metrics: {
        chatsHandled: { current: 95, target: 100, unit: 'chats' },
        avgResponseTime: { current: 52, target: 50, unit: 's', reverse: true },
        satisfaction: { current: 95, target: 90, unit: '%' },
        conversionRate: { current: 18, target: 20, unit: '%' }
      }
    },
    {
      name: 'Emma Thompson',
      role: 'Agent',
      status: 'away',
      performance: 'good',
      metrics: {
        chatsHandled: { current: 75, target: 80, unit: 'chats' },
        avgResponseTime: { current: 38, target: 40, unit: 's', reverse: true },
        satisfaction: { current: 97, target: 95, unit: '%' },
        conversionRate: { current: 22, target: 20, unit: '%' }
      }
    },
    {
      name: 'David Kim',
      role: 'Senior Agent',
      status: 'online',
      performance: 'excellent',
      metrics: {
        chatsHandled: { current: 105, target: 110, unit: 'chats' },
        avgResponseTime: { current: 41, target: 45, unit: 's', reverse: true },
        satisfaction: { current: 96, target: 92, unit: '%' },
        conversionRate: { current: 26, target: 20, unit: '%' }
      }
    }
  ];

  const getPerformanceColor = (performance: string) => {
    switch (performance) {
      case 'excellent': return 'text-emerald-400';
      case 'good': return 'text-blue-400';
      case 'needs-improvement': return 'text-amber-400';
      default: return 'text-white/60';
    }
  };

  const getProgressColor = (current: number, target: number, reverse = false) => {
    const percentage = reverse ? ((target - current) / target) * 100 + 100 : (current / target) * 100;
    if (percentage >= 100) return 'bg-emerald-500';
    if (percentage >= 80) return 'bg-blue-500';
    if (percentage >= 60) return 'bg-amber-500';
    return 'bg-rose-500';
  };

  const getProgressPercentage = (current: number, target: number, reverse = false) => {
    if (reverse) {
      return current <= target ? 100 : Math.max(0, 100 - ((current - target) / target) * 100);
    }
    return Math.min(100, (current / target) * 100);
  };

  return (
    <div className="min-h-screen bg-transparent">
      <div className="p-8 space-y-8">
        {/* Header */}
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-4">
            <Button 
              variant="dashboardOutline" 
              size="sm"
              onClick={onBack}
            >
              ← Back
            </Button>
            <div>
              <h1 className="text-3xl font-bold text-foreground mb-2">Team Dashboard</h1>
              <p className="text-muted-foreground">Gamified performance tracking and team goals</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <EnhancedExportButton isLoading={isLoading} />
            <TimePeriodFilter value={timePeriod} onChange={setTimePeriod} />
          </div>
        </div>

        {/* Team Goals Progress */}
        <Card className="bg-card backdrop-blur-xl border border-border">
          <CardHeader>
            <CardTitle className="text-foreground flex items-center gap-2">
              <Target className="h-5 w-5" />
              Team Goals - March 2025
            </CardTitle>
            <CardDescription className="text-muted-foreground">
              Collective team performance towards monthly targets
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {Object.entries(teamGoals.monthly).map(([key, goal]) => {
                const color = getProgressColor(goal.current, goal.target, goal.reverse);
                const percentage = getProgressPercentage(goal.current, goal.target, goal.reverse);
                
                const progressBarColor = color === 'bg-emerald-500' ? 'var(--accent-green)' : 
                                       color === 'bg-blue-500' ? 'var(--primary)' : 
                                       color === 'bg-amber-500' ? 'var(--chart-5)' : 'var(--destructive)';
                
                const textColor = color === 'bg-emerald-500' ? 'text-emerald-400' : 
                                color === 'bg-blue-500' ? 'text-blue-400' : 
                                color === 'bg-amber-500' ? 'text-amber-400' : 'text-rose-400';
                
                return (
                  <div key={key} className="space-y-3">
                    <div className="flex justify-between items-center">
                      <h4 className="font-semibold text-foreground capitalize">
                        {key.replace(/([A-Z])/g, ' $1').trim()}
                      </h4>
                      <span className={`text-sm font-semibold ${textColor}`}>
                        {percentage.toFixed(0)}%
                      </span>
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Current</span>
                        <span className="text-foreground">{goal.current} {goal.unit}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Target</span>
                        <span className="text-muted-foreground">{goal.target} {goal.unit}</span>
                      </div>
                      <div className="w-full bg-muted rounded-full h-2">
                        <div 
                          className="h-2 rounded-full transition-all duration-500"
                          style={{ 
                            width: `${Math.min(100, percentage)}%`,
                            backgroundColor: progressBarColor
                          }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>


        {/* Performance Summary Table */}
        <Card className="bg-card backdrop-blur-xl border border-border">
          <CardHeader>
            <CardTitle className="text-foreground flex items-center gap-2">
              <BarChart3 className="h-5 w-5" />
              Team Performance Summary
            </CardTitle>
            <CardDescription className="text-muted-foreground">
              Detailed performance metrics for all team members
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left py-3 px-4 text-sm font-semibold text-muted-foreground">Agent</th>
                    <th className="text-left py-3 px-4 text-sm font-semibold text-muted-foreground">Status</th>
                    <th className="text-left py-3 px-4 text-sm font-semibold text-muted-foreground">Chats</th>
                    <th className="text-left py-3 px-4 text-sm font-semibold text-muted-foreground">Avg Response</th>
                    <th className="text-left py-3 px-4 text-sm font-semibold text-muted-foreground">CSAT</th>
                    <th className="text-left py-3 px-4 text-sm font-semibold text-muted-foreground">Conversion</th>
                    <th className="text-left py-3 px-4 text-sm font-semibold text-muted-foreground">Performance</th>
                  </tr>
                </thead>
                <tbody>
                  {teamMembers.map((member, index) => (
                    <tr key={index} className="border-b border-border hover:bg-muted/50 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="relative">
                            <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center">
                              <Users className="h-4 w-4 text-muted-foreground" />
                            </div>
                            <div className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-background ${
                              member.status === 'online' ? 'bg-emerald-400' : 'bg-amber-400'
                            }`} />
                          </div>
                          <div>
                            <p className="font-medium text-foreground">{member.name}</p>
                            <p className="text-xs text-muted-foreground">{member.role}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${
                          member.status === 'online' 
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                        }`}>
                          {member.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-foreground font-medium">{member.metrics.chatsHandled.current}</td>
                      <td className="py-3 px-4 text-foreground font-medium">{member.metrics.avgResponseTime.current}s</td>
                      <td className="py-3 px-4 text-emerald-400 font-medium">{member.metrics.satisfaction.current}%</td>
                      <td className="py-3 px-4 text-blue-400 font-medium">{member.metrics.conversionRate.current}%</td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${getPerformanceColor(member.performance)}`}>
                          {member.performance}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

// Time Period Filter Component
function TimePeriodFilter({ 
  value, 
  onChange 
}: { 
  value: string; 
  onChange: (value: string) => void 
}) {
  return (
    <div className="flex items-center space-x-2">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold text-slate-100 shadow-[0_14px_30px_-24px_rgba(2,6,23,0.85)] backdrop-blur-2xl transition-all focus:border-white/30 focus:outline-none focus:ring-2 focus:ring-white/10"
      >
        <option value="7d">Last 7 Days</option>
        <option value="30d">Last 30 Days</option>
        <option value="90d">Last 90 Days</option>
        <option value="year">This Year</option>
        <option value="all">All Time</option>
      </select>
    </div>
  );
}

// Mock data with improved structure
const mockData = {
  totalLeads: 1234,
  leadGrowth: 12.5,
  totalInteractions: 3456,
  interactionGrowth: -2.3,
  totalWidgets: 8,
  activeWidgets: 5,
  conversionRate: 5.2,
  conversionGrowth: 0.8,
  
  // Updated lead generation data with chats and leads
  leadGenerationOverTime: [
    { month: 'Jan', chats: 180, leads: 45 },
    { month: 'Feb', chats: 220, leads: 58 },
    { month: 'Mar', chats: 280, leads: 72 },
    { month: 'Apr', chats: 240, leads: 65 },
    { month: 'May', chats: 260, leads: 68 },
    { month: 'Jun', chats: 300, leads: 82 },
    { month: 'Jul', chats: 350, leads: 95 },
    { month: 'Aug', chats: 420, leads: 115 },
    { month: 'Sep', chats: 380, leads: 105 },
    { month: 'Oct', chats: 450, leads: 125 },
    { month: 'Nov', chats: 520, leads: 145 },
    { month: 'Dec', chats: 580, leads: 165 },
  ],
  
  widgetPerformance: [
    { name: 'Sales Demo', interactions: 1245, leads: 42, conversion: 3.4 },
    { name: 'Product Tour', interactions: 876, leads: 23, conversion: 2.6 },
    { name: 'Newsletter', interactions: 1532, leads: 67, conversion: 4.4 },
    { name: 'Contact Form', interactions: 943, leads: 31, conversion: 3.3 },
  ],
  
  leadSources: [
    { source: 'Organic', percentage: 45 },
    { source: 'Referral', percentage: 25 },
    { source: 'Direct', percentage: 20 },
    { source: 'Social', percentage: 10 },
  ],
  
  recentActivity: [
    { 
      type: 'lead', 
      company: 'Acme Inc.', 
      action: 'New lead captured', 
      timestamp: new Date('2025-03-17T10:30:00'),
      priority: 'high'
    },
    { 
      type: 'widget', 
      company: 'TechCorp', 
      action: 'Widget interaction', 
      timestamp: new Date('2025-03-17T09:45:00'),
      priority: 'medium'
    },
    { 
      type: 'conversion', 
      company: 'Global Services', 
      action: 'Demo booked', 
      timestamp: new Date('2025-03-17T08:15:00'),
      priority: 'high'
    },
    { 
      type: 'lead', 
      company: 'Startup XYZ', 
      action: 'New lead captured', 
      timestamp: new Date('2025-03-16T16:20:00'),
      priority: 'low'
    },
    { 
      type: 'widget', 
      company: 'Enterprise Ltd', 
      action: 'Widget interaction', 
      timestamp: new Date('2025-03-16T14:10:00'),
      priority: 'medium'
    },
  ],

  // Executive & Strategic Overview metrics
  widgetEngagementRate: { 
    value: 18.5, 
    change: 2.1, 
    icon: MousePointerClick, 
    target: 20, 
    thresholds: { good: 20, warning: 15, red: 10 },
    contextualInsight: '% of website visitors who interact with widget.'
  },
  demoBookingRate: { 
    value: 12.5, 
    change: 2.8, 
    icon: Calendar, 
    target: 15, 
    thresholds: { good: 15, warning: 10, red: 5 },
    contextualInsight: '% of widget interactions that convert to scheduled demos.'
  },
  leadQualityScore: { 
    value: 70, 
    change: 3.5, 
    icon: Users, 
    target: 75, 
    thresholds: { good: 75, warning: 60, red: 45 },
    contextualInsight: '% of captured leads that book demos/calls.'
  },
  monthlyDemoGrowth: { 
    value: 24.3, 
    change: 5.2, 
    icon: TrendingUp, 
    target: 20, 
    thresholds: { good: 20, warning: 10, red: 0 },
    contextualInsight: 'Month-over-month growth in demos booked.'
  },
  conversionFunnel: { 
    value: { interaction: 100, lead: 15, demoBooked: 12 }, 
    icon: BarChart3, 
    contextualInsight: 'Interaction → Lead → Demo booked.'
  },

  // Team & Operational Metrics
  demoConversionRate: { 
    value: 65, 
    change: 4.2, 
    icon: Calendar, 
    target: 70, 
    thresholds: { good: 70, warning: 60, red: 50 },
    contextualInsight: '% of demo bookings that actually happen.'
  },
  leadResponseTime: { 
    value: 45, 
    change: -5.0, 
    icon: Clock, 
    target: 30, 
    thresholds: { good: 30, warning: 60, red: 90 },
    contextualInsight: 'How fast agents respond to captured leads.'
  },
  channelDistribution: { 
    value: { aiChat: 40, manualChat: 30, demoRequests: 20, callRequests: 10 }, 
    icon: BarChart3, 
    contextualInsight: 'Breakdown: AI chat, manual chat, demo requests, call requests.'
  },
  agentEfficiencyScore: { 
    value: 15, 
    change: 1.5, 
    icon: Sparkles, 
    target: 18, 
    thresholds: { good: 18, warning: 12, red: 8 },
    contextualInsight: 'Tickets resolved per agent per day.'
  },

  averageResponseTime: {
    value: 90,
    change: -10.0,
    icon: Hourglass,
    target: 120,
    thresholds: { good: 60, warning: 90, red: 120 },
    contextualInsight: 'Average time for agents to send first response (seconds).'
  },
  chatResolutionTime: {
    value: 15,
    change: -2.5,
    icon: CheckCircle,
    target: 10,
    thresholds: { good: 10, warning: 20, red: 30 },
    contextualInsight: 'Average time to fully resolve customer issues (minutes).'
  },
  activeConversations: {
    value: 25,
    change: 5.0,
    icon: UsersRound,
    target: 20,
    thresholds: { good: 20, warning: 30, red: 40 },
    contextualInsight: 'Current number of ongoing chats across all agents.'
  },
  customerSatisfaction: {
    value: 95,
    change: 1.2,
    icon: Smile,
    target: 90,
    thresholds: { good: 90, warning: 80, red: 70 },
    contextualInsight: '% of customers rating interactions positively.'
  },

  agentUtilizationRate: {
    value: 70,
    change: 3.0,
    icon: Activity,
    target: 75,
    thresholds: { good: 75, warning: 60, red: 50 },
    contextualInsight: '% of time agents are actively in conversations.'
  },
  escalationRate: {
    value: 10,
    change: -1.5,
    icon: ArrowUpRightFromSquare,
    target: 5,
    thresholds: { good: 5, warning: 15, red: 25 },
    contextualInsight: '% of AI chats handed off to humans.'
  },
  backlogQueueLength: {
    value: 5,
    change: 2.0,
    icon: ListTodo,
    target: 0,
    thresholds: { good: 0, warning: 5, red: 10 },
    contextualInsight: 'Number of customers waiting for agent response.'
  },
  peakHoursCoverage: {
    value: 90,
    change: 0.5,
    icon: SunDim,
    target: 95,
    thresholds: { good: 95, warning: 80, red: 70 },
    contextualInsight: '% agent availability during highest demand periods.'
  },

  // AI & Automation Metrics
  aiResolutionRate: { 
    value: 75, 
    change: 3.0, 
    icon: Bot, 
    target: 80, 
    thresholds: { good: 80, warning: 70, red: 60 },
    contextualInsight: '% of AI chats that end without human handoff.',
    sparklineData: [
      { value: 65 }, { value: 68 }, { value: 70 }, { value: 72 }, { value: 75 }, { value: 73 }, { value: 75 }
    ]
  },
  leadCaptureRate: { 
    value: 15, 
    change: 1.2, 
    icon: Target, 
    target: 20, 
    thresholds: { good: 20, warning: 10, red: 5 },
    contextualInsight: '% of widget interactions that become qualified leads.',
    sparklineData: [
      { value: 10 }, { value: 12 }, { value: 13 }, { value: 14 }, { value: 15 }, { value: 14 }, { value: 15 }
    ]
  },
  aiResponseAccuracy: { 
    value: 92, 
    change: 0.8, 
    icon: MessageSquareWarning, 
    target: 95, 
    thresholds: { good: 95, warning: 85, red: 75 },
    contextualInsight: '% of AI responses that don\'t get escalated within 2 minutes.',
    sparklineData: [
      { value: 88 }, { value: 90 }, { value: 91 }, { value: 92 }, { value: 93 }, { value: 91 }, { value: 92 }
    ]
  },
  automationROI: { 
    value: 12000, 
    change: 7.5, 
    icon: DollarSign, 
    target: 15000, 
    thresholds: { good: 15000, warning: 10000, red: 5000 },
    contextualInsight: 'Cost saved per month from AI handling vs human agents.',
    sparklineData: [
      { value: 8000 }, { value: 9000 }, { value: 10000 }, { value: 11000 }, { value: 12000 }, { value: 11500 }, { value: 12000 }
    ]
  },
  
  botIntentAnalytics: [
    { name: 'Pricing', value: 30 },
    { name: 'Support', value: 25 },
    { name: 'Demo Request', value: 20 },
    { name: 'Feature Inquiry', value: 15 },
    { name: 'Other', value: 10 },
  ],
};

const zeroMetric = (metric: any) => ({
  ...metric,
  value: 0,
  change: 0,
  sparklineData: []
});

const emptyDashboardData: DashboardData = {
  totalLeads: 0,
  leadGrowth: 0,
  totalInteractions: 0,
  interactionGrowth: 0,
  totalWidgets: 0,
  activeWidgets: 0,
  conversionRate: 0,
  conversionGrowth: 0,
  leadGenerationOverTime: [],
  widgetPerformance: [],
  leadSources: [],
  recentActivity: [],
  needsAttention: {
    unassigned: 0,
    waitingCustomer: 0,
    waitingInternal: 0,
    remindersDue: 0,
    breached: 0
  },

  widgetEngagementRate: zeroMetric(mockData.widgetEngagementRate),
  demoBookingRate: zeroMetric(mockData.demoBookingRate),
  leadQualityScore: zeroMetric(mockData.leadQualityScore),
  monthlyDemoGrowth: zeroMetric(mockData.monthlyDemoGrowth),
  conversionFunnel: {
    value: { interaction: 0, lead: 0, demoBooked: 0 },
    icon: BarChart3,
    contextualInsight: 'Interaction → Lead → Demo booked.'
  },

  demoConversionRate: zeroMetric(mockData.demoConversionRate),
  leadResponseTime: zeroMetric(mockData.leadResponseTime),
  channelDistribution: {
    value: { aiChat: 0, manualChat: 0, demoRequests: 0, callRequests: 0 },
    icon: BarChart3,
    contextualInsight: 'Breakdown: AI chat, manual chat, demo requests, call requests.'
  },
  agentEfficiencyScore: zeroMetric(mockData.agentEfficiencyScore),
  averageResponseTime: zeroMetric(mockData.averageResponseTime),
  chatResolutionTime: zeroMetric(mockData.chatResolutionTime),
  activeConversations: zeroMetric(mockData.activeConversations),
  customerSatisfaction: zeroMetric(mockData.customerSatisfaction),
  agentUtilizationRate: zeroMetric(mockData.agentUtilizationRate),
  escalationRate: zeroMetric(mockData.escalationRate),
  backlogQueueLength: zeroMetric(mockData.backlogQueueLength),
  peakHoursCoverage: zeroMetric(mockData.peakHoursCoverage),

  aiResolutionRate: zeroMetric(mockData.aiResolutionRate),
  leadCaptureRate: zeroMetric(mockData.leadCaptureRate),
  aiResponseAccuracy: zeroMetric(mockData.aiResponseAccuracy),
  automationROI: zeroMetric(mockData.automationROI),
  botIntentAnalytics: []
};

// Define the DashboardData interface
interface DashboardData {
  totalLeads: number;
  leadGrowth: number;
  totalInteractions: number;
  interactionGrowth: number;
  totalWidgets: number;
  activeWidgets: number;
  conversionRate: number;
  conversionGrowth: number;
  leadGenerationOverTime: Array<{ month: string; chats: number; leads: number }>;
  widgetPerformance: Array<{ name: string; interactions: number; leads: number; conversion: number }>;
  leadSources: Array<{ source: string; percentage: number }>;
  recentActivity: Array<{ type: string; company: string; action: string; timestamp: Date; priority: string }>;
  needsAttention: {
    unassigned: number;
    waitingCustomer: number;
    waitingInternal: number;
    remindersDue: number;
    breached: number;
  };
  
  widgetEngagementRate: { 
    value: number; 
    change: number; 
    icon: React.ElementType; 
    target: number; 
    thresholds: { good: number; warning: number; red: number }; 
    contextualInsight: string;
  };
  demoBookingRate: { 
    value: number; 
    change: number; 
    icon: React.ElementType; 
    target: number; 
    thresholds: { good: number; warning: number; red: number }; 
    contextualInsight: string;
  };
  leadQualityScore: { 
    value: number; 
    change: number; 
    icon: React.ElementType; 
    target: number; 
    thresholds: { good: number; warning: number; red: number }; 
    contextualInsight: string;
  };
  monthlyDemoGrowth: { 
    value: number; 
    change: number; 
    icon: React.ElementType; 
    target: number; 
    thresholds: { good: number; warning: number; red: number }; 
    contextualInsight: string;
  };
  conversionFunnel: { 
    value: { interaction: number; lead: number; demoBooked: number }; 
    icon: React.ElementType; 
    contextualInsight: string;
  };

  demoConversionRate: { 
    value: number; 
    change: number; 
    icon: React.ElementType; 
    target: number; 
    thresholds: { good: number; warning: number; red: number }; 
    contextualInsight: string;
  };
  leadResponseTime: { 
    value: number; 
    change: number; 
    icon: React.ElementType; 
    target: number; 
    thresholds: { good: number; warning: number; red: number }; 
    contextualInsight: string;
  };
  channelDistribution: { 
    value: { aiChat: number; manualChat: number; demoRequests: number; callRequests: number }; 
    icon: React.ElementType; 
    contextualInsight: string;
  };
  agentEfficiencyScore: { 
    value: number; 
    change: number; 
    icon: React.ElementType; 
    target: number; 
    thresholds: { good: number; warning: number; red: number }; 
    contextualInsight: string;
  };

  averageResponseTime: {
    value: number;
    change: number;
    icon: React.ElementType;
    target: number;
    thresholds: { good: number; warning: number; red: number };
    contextualInsight: string;
    sparklineData?: Array<Record<string, number>>;
  };
  chatResolutionTime: {
    value: number;
    change: number;
    icon: React.ElementType;
    target: number;
    thresholds: { good: number; warning: number; red: number };
    contextualInsight: string;
    sparklineData?: Array<Record<string, number>>;
  };
  activeConversations: {
    value: number;
    change: number;
    icon: React.ElementType;
    target: number;
    thresholds: { good: number; warning: number; red: number };
    contextualInsight: string;
    sparklineData?: Array<Record<string, number>>;
  };
  customerSatisfaction: {
    value: number;
    change: number;
    icon: React.ElementType;
    target: number;
    thresholds: { good: number; warning: number; red: number };
    contextualInsight: string;
    sparklineData?: Array<Record<string, number>>;
  };

  agentUtilizationRate: {
    value: number;
    change: number;
    icon: React.ElementType;
    target: number;
    thresholds: { good: number; warning: number; red: number };
    contextualInsight: string;
    sparklineData?: Array<Record<string, number>>;
  };
  escalationRate: {
    value: number;
    change: number;
    icon: React.ElementType;
    target: number;
    thresholds: { good: number; warning: number; red: number };
    contextualInsight: string;
    sparklineData?: Array<Record<string, number>>;
  };
  backlogQueueLength: {
    value: number;
    change: number;
    icon: React.ElementType;
    target: number;
    thresholds: { good: number; warning: number; red: number };
    contextualInsight: string;
    sparklineData?: Array<Record<string, number>>;
  };
  peakHoursCoverage: {
    value: number;
    change: number;
    icon: React.ElementType;
    target: number;
    thresholds: { good: number; warning: number; red: number };
    contextualInsight: string;
    sparklineData?: Array<Record<string, number>>;
  };

  aiResolutionRate: { 
    value: number; 
    change: number; 
    icon: React.ElementType; 
    target: number; 
    thresholds: { good: number; warning: number; red: number }; 
    contextualInsight: string;
    sparklineData: Array<Record<string, number>>;
  };
  leadCaptureRate: { 
    value: number; 
    change: number; 
    icon: React.ElementType; 
    target: number; 
    thresholds: { good: number; warning: number; red: number }; 
    contextualInsight: string;
    sparklineData: Array<Record<string, number>>;
  };
  aiResponseAccuracy: { 
    value: number; 
    change: number; 
    icon: React.ElementType; 
    target: number; 
    thresholds: { good: number; warning: number; red: number }; 
    contextualInsight: string;
    sparklineData: Array<Record<string, number>>;
  };
  automationROI: { 
    value: number; 
    change: number; 
    icon: React.ElementType; 
    target: number; 
    thresholds: { good: number; warning: number; red: number }; 
    contextualInsight: string;
    sparklineData: Array<Record<string, number>>;
  };
  botIntentAnalytics: Array<{ name: string; value: number }>;
}

interface DashboardViewProps {
  dashboardData: DashboardData;
  timePeriod: string;
  setTimePeriod: (value: string) => void;
  isLoading: boolean;
  lastUpdatedAt?: Date | null;
}

// Executive & Strategic Overview Dashboard View
function ExecutiveStrategicOverview({
  dashboardData,
  timePeriod,
  setTimePeriod,
  isLoading,
  lastUpdatedAt
}: DashboardViewProps) {
  const attentionItems = [
    { label: 'Unassigned', value: dashboardData.needsAttention.unassigned, href: '/inbox' },
    { label: 'Waiting on customer', value: dashboardData.needsAttention.waitingCustomer, href: '/inbox' },
    { label: 'Waiting on team', value: dashboardData.needsAttention.waitingInternal, href: '/inbox' },
    { label: 'Reminders due', value: dashboardData.needsAttention.remindersDue, href: '/inbox' },
  ];

  const liveItems = [
    { label: 'Open now', value: dashboardData.activeConversations.value },
    { label: 'CSAT', value: `${dashboardData.customerSatisfaction.value}%` },
    { label: 'Lead capture', value: `${Math.round(dashboardData.leadCaptureRate.value || 0)}%` },
    { label: 'SLA breached', value: dashboardData.needsAttention.breached }
  ];

  const insight =
    dashboardData.needsAttention.breached > 0
      ? {
          title: 'SLA risk detected',
          description: 'Breached conversations are piling up. Review high-priority threads now.',
          actionLabel: 'View breached',
          actionHref: '/inbox'
        }
      : {
          title: 'Coverage is steady',
          description: 'No SLA breaches detected. Keep response times under control.',
          actionLabel: 'Review inbox',
          actionHref: '/inbox'
        };

  const hasTrendData = dashboardData.leadGenerationOverTime.some(entry =>
    (Number(entry.chats) || 0) > 0 || (Number(entry.leads) || 0) > 0
  );

  return (
    <div className="space-y-6">
      <LiveStrip items={liveItems} isLoading={isLoading} />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <MinimalStatCard
          label="Open conversations"
          value={dashboardData.activeConversations.value}
          change={dashboardData.activeConversations.change}
          isLoading={isLoading}
        />
        <MinimalStatCard
          label="Median first response"
          value={`${dashboardData.leadResponseTime.value}s`}
          change={dashboardData.leadResponseTime.change}
          isLoading={isLoading}
        />
        <MinimalStatCard
          label="SLA breached"
          value={dashboardData.needsAttention.breached}
          change={0}
          isLoading={isLoading}
        />
        <MinimalStatCard
          label="Customer satisfaction"
          value={`${dashboardData.customerSatisfaction.value}%`}
          change={dashboardData.customerSatisfaction.change}
          isLoading={isLoading}
        />
        <MinimalStatCard
          label="Lead capture"
          value={`${Math.round(dashboardData.leadCaptureRate.value || 0)}%`}
          change={dashboardData.leadCaptureRate.change}
          isLoading={isLoading}
        />
        <MinimalStatCard
          label="AI resolution"
          value={`${dashboardData.aiResolutionRate.value}%`}
          change={dashboardData.aiResolutionRate.change}
          isLoading={isLoading}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8">
          {hasTrendData ? (
            <EnhancedAreaChart
              title="Conversations vs Leads"
              description="Volume trend over time"
              data={dashboardData.leadGenerationOverTime}
              dataKeys={['chats', 'leads']}
              height={260}
            />
          ) : (
            <EmptyStateCard
              title="No trend data yet"
              description="Start collecting conversations to unlock trend insights."
              actionLabel="Install widget"
            />
          )}
        </div>
        <div className="lg:col-span-4 space-y-4">
          <NeedsAttentionCard items={attentionItems} isLoading={isLoading} />
          <section className="settings-glass rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Revenue funnel</h3>
              <span className="text-[11px] text-slate-500">Visitor to meeting</span>
            </div>
            <div className="mt-4 space-y-2">
              {[
                { label: "Interactions", value: dashboardData.conversionFunnel.value.interaction },
                { label: "Leads", value: dashboardData.conversionFunnel.value.lead },
                { label: "Meetings", value: dashboardData.conversionFunnel.value.demoBooked }
              ].map(item => (
                <div key={item.label} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs">
                  <span className="text-slate-400">{item.label}</span>
                  <span className="font-semibold text-white">{item.value}</span>
                </div>
              ))}
            </div>
          </section>
          <InsightCard
            title={insight.title}
            description={insight.description}
            actionLabel={insight.actionLabel}
            actionHref={insight.actionHref}
          />
        </div>
      </div>
    </div>
  );
}

// Team & Operational Metrics Dashboard View
function TeamOperationalMetrics({ dashboardData, timePeriod, setTimePeriod, isLoading, lastUpdatedAt }: DashboardViewProps) {
  const channelData = [
    { name: 'AI Chat', value: dashboardData.channelDistribution.value.aiChat, color: 'var(--chart-1)' },
    { name: 'Manual Chat', value: dashboardData.channelDistribution.value.manualChat, color: 'var(--chart-2)' },
    { name: 'Demo Requests', value: dashboardData.channelDistribution.value.demoRequests, color: 'var(--chart-3)' },
    { name: 'Call Requests', value: dashboardData.channelDistribution.value.callRequests, color: 'var(--chart-4)' }
  ];

  const liveItems = [
    { label: 'Open now', value: dashboardData.activeConversations.value },
    { label: 'Unassigned', value: dashboardData.needsAttention.unassigned },
    { label: 'Waiting', value: dashboardData.needsAttention.waitingCustomer + dashboardData.needsAttention.waitingInternal },
    { label: 'Reminders due', value: dashboardData.needsAttention.remindersDue }
  ];

  return (
    <div className="space-y-6">
      <LiveStrip items={liveItems} isLoading={isLoading} />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <MinimalStatCard
          label="Active conversations"
          value={dashboardData.activeConversations.value}
          change={dashboardData.activeConversations.change}
          isLoading={isLoading}
        />
        <MinimalStatCard
          label="Median response"
          value={`${dashboardData.leadResponseTime.value}s`}
          change={dashboardData.leadResponseTime.change}
          isLoading={isLoading}
        />
        <MinimalStatCard
          label="Escalation rate"
          value={`${dashboardData.escalationRate.value}%`}
          change={dashboardData.escalationRate.change}
          isLoading={isLoading}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7">
          <TeamRosterCard />
        </div>
        <div className="lg:col-span-5">
          <EnhancedDonutChart
            title="Channel mix"
            description="Where conversations are coming from"
            data={channelData}
            height={260}
          />
        </div>
      </div>
    </div>
  );
}

// AI & Automation Metrics Dashboard View
function AIAutomationMetrics({ dashboardData, timePeriod, setTimePeriod, isLoading, lastUpdatedAt }: DashboardViewProps) {
  const hasIntentData = dashboardData.botIntentAnalytics.some(item => (item.value || 0) > 0);
  const liveItems = [
    { label: 'AI resolved', value: `${dashboardData.aiResolutionRate.value}%` },
    { label: 'Handoff rate', value: `${dashboardData.escalationRate.value}%` },
    { label: 'Lead capture', value: `${dashboardData.leadCaptureRate.value}%` },
    { label: 'Avg response', value: `${dashboardData.averageResponseTime.value}s` }
  ];

  const insight =
    dashboardData.aiResponseAccuracy.value < 85
      ? {
          title: 'Accuracy below target',
          description: 'AI responses are being escalated more often. Review knowledge coverage.',
          actionLabel: 'Review knowledge',
          actionHref: '/settings'
        }
      : {
          title: 'AI coverage healthy',
          description: 'Resolution quality is on track. Keep the Help Center up to date.',
          actionLabel: 'Open Help Center',
          actionHref: '/settings'
        };

  return (
    <div className="space-y-6">
      <LiveStrip items={liveItems} isLoading={isLoading} />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <MinimalStatCard
          label="AI resolution rate"
          value={`${dashboardData.aiResolutionRate.value}%`}
          change={dashboardData.aiResolutionRate.change}
          isLoading={isLoading}
        />
        <MinimalStatCard
          label="Handoff rate"
          value={`${dashboardData.escalationRate.value}%`}
          change={dashboardData.escalationRate.change}
          isLoading={isLoading}
        />
        <MinimalStatCard
          label="Response accuracy"
          value={`${dashboardData.aiResponseAccuracy.value}%`}
          change={dashboardData.aiResponseAccuracy.change}
          isLoading={isLoading}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8">
          {hasIntentData ? (
            <EnhancedBarChart
              title="Top AI intents"
              description="Most common customer intents handled by the agent"
              data={dashboardData.botIntentAnalytics}
              height={260}
              color="var(--primary)"
            />
          ) : (
            <EmptyStateCard
              title="No AI intent data yet"
              description="Once the agent handles conversations, top intents will appear here."
              actionLabel="Review AI setup"
            />
          )}
        </div>
        <div className="lg:col-span-4 space-y-4">
          <InsightCard
            title={insight.title}
            description={insight.description}
            actionLabel={insight.actionLabel}
            actionHref={insight.actionHref}
          />
        </div>
      </div>
    </div>
  );
}

function RevenueOverview({
  dashboardData,
  isLoading,
  aiAccess
}: {
  dashboardData: DashboardData;
  isLoading: boolean;
  aiAccess: boolean;
}) {
  const { currentTeamId } = useTeamContext();
  const [topRepName, setTopRepName] = useState<string>("Loading...");
  const [topRepLoading, setTopRepLoading] = useState(true);
  const [memberCount, setMemberCount] = useState<number>(0);

  const funnel = dashboardData.conversionFunnel.value;
  const visitors = dashboardData.totalInteractions;
  const engaged = funnel.interaction;
  const leads = funnel.lead;
  const meetings = funnel.demoBooked;
  const callRequests = dashboardData.channelDistribution.value.callRequests;

  const leadToMeetingRate = leads > 0 ? Math.round((meetings / leads) * 100) : 0;
  const engagedToLeadRate = engaged > 0 ? Math.round((leads / engaged) * 100) : 0;
  const leadCaptureRate = Math.round(dashboardData.leadCaptureRate.value || 0);

  const aiConversations = dashboardData.channelDistribution.value.aiChat;
  const aiMeetingRate = aiConversations > 0 ? Math.round((meetings / aiConversations) * 100) : 0;

  const meetingsPerRep = memberCount > 0 ? Math.round(meetings / memberCount) : meetings;

  useEffect(() => {
    const loadTopRep = async () => {
      if (!currentTeamId) {
        setTopRepName("No reps yet");
        setTopRepLoading(false);
        return;
      }
      setTopRepLoading(true);
      try {
        const membersQuery = query(
          collection(db, "teamMembers"),
          where("teamId", "==", currentTeamId)
        );
        const snapshot = await getDocs(membersQuery);
        setMemberCount(snapshot.size);

        let topRep = { name: "No reps yet", activeChatCount: -1 };
        await Promise.all(
          snapshot.docs.map(async (docSnap) => {
            const memberData = docSnap.data() || {};
            const userSnap = await getDoc(doc(db, "users", docSnap.id));
            const userData = userSnap.exists() ? userSnap.data() : {};
            const activeChatCount = userData?.activeChatCount || memberData?.activeChatCount || 0;
            const name =
              userData?.name ||
              userData?.email?.split("@")[0] ||
              memberData?.name ||
              "Agent";
            if (activeChatCount > topRep.activeChatCount) {
              topRep = { name, activeChatCount };
            }
          })
        );
        setTopRepName(topRep.name || "No reps yet");
      } catch (error) {
        console.error("Failed to load top rep", error);
        setTopRepName("No reps yet");
      } finally {
        setTopRepLoading(false);
      }
    };

    loadTopRep();
  }, [currentTeamId]);

  const topChannelEntries = Object.entries(dashboardData.channelDistribution.value);
  const totalChannels = topChannelEntries.reduce((sum, [, value]) => sum + value, 0);
  const topChannel = topChannelEntries.reduce(
    (best, [key, value]) => (value > best.value ? { key, value } : best),
    { key: "aiChat", value: 0 }
  );
  const topChannelLabelMap: Record<string, string> = {
    aiChat: "AI Chat",
    manualChat: "Manual Chat",
    demoRequests: "Demo Requests",
    callRequests: "Call Requests"
  };
  const topChannelShare = totalChannels > 0 ? Math.round((topChannel.value / totalChannels) * 100) : 0;

  const topPage = dashboardData.widgetPerformance.reduce(
    (best, item) => (item.conversion > best.conversion ? item : best),
    { name: "—", interactions: 0, leads: 0, conversion: 0 }
  );

  const hotLeads = dashboardData.needsAttention.unassigned;

  return (
    <div className="space-y-6">
      <LiveStrip
        items={[
          { label: "Meetings booked", value: meetings },
          { label: "Call requests", value: callRequests },
          { label: "Lead → Meeting", value: `${leadToMeetingRate}%` },
          { label: "Lead capture", value: `${leadCaptureRate}%` }
        ]}
        isLoading={isLoading}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <MinimalStatCard
          label="Meetings generated"
          value={meetings}
          change={dashboardData.demoBookingRate.change}
          isLoading={isLoading}
        />
        <MinimalStatCard
          label="Booking rate"
          value={`${leadToMeetingRate}%`}
          change={dashboardData.demoBookingRate.change}
          isLoading={isLoading}
        />
        <MinimalStatCard
          label="Engaged → Lead"
          value={`${engagedToLeadRate}%`}
          change={dashboardData.leadCaptureRate.change}
          isLoading={isLoading}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          <section className="settings-glass rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Conversation funnel</h3>
              <span className="text-[11px] text-slate-500">Visitor → Engaged → Lead → Meeting</span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                { label: "Visitors", value: visitors },
                { label: "Engaged", value: engaged },
                { label: "Leads", value: leads },
                { label: "Meetings", value: meetings }
              ].map((item) => (
                <div key={item.label} className="space-y-1 rounded-xl border border-white/10 bg-white/5 px-4 py-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">
                    {item.label}
                  </p>
                  <p className="text-lg font-semibold text-white">{item.value}</p>
                </div>
              ))}
            </div>
          </section>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {aiAccess ? (
              <>
                <MinimalStatCard
                  label="AI → Meeting"
                  value={`${aiMeetingRate}%`}
                  change={dashboardData.aiResolutionRate.change}
                  isLoading={isLoading}
                />
                <MinimalStatCard
                  label="Handoff rate"
                  value={`${dashboardData.escalationRate.value}%`}
                  change={dashboardData.escalationRate.change}
                  isLoading={isLoading}
                />
                <MinimalStatCard
                  label="AI conversations"
                  value={aiConversations}
                  isLoading={isLoading}
                />
              </>
            ) : (
              <>
                <MinimalStatCard
                  label="Response time impact"
                  value={`${dashboardData.leadResponseTime.value}s`}
                  change={dashboardData.leadResponseTime.change}
                  isLoading={isLoading}
                />
                <MinimalStatCard
                  label="Meetings per rep"
                  value={meetingsPerRep}
                  change={dashboardData.agentEfficiencyScore.change}
                  isLoading={isLoading}
                />
                <MinimalStatCard
                  label="Top performing rep"
                  value={topRepName}
                  isLoading={isLoading || topRepLoading}
                />
              </>
            )}
          </div>
        </div>
        <div className="lg:col-span-4 space-y-4">
          <InsightCard
            title="Revenue at risk"
            description={
              hotLeads > 0
                ? `${hotLeads} unassigned leads need follow-up.`
                : "All leads are assigned and progressing."
            }
            actionLabel="Review inbox"
            actionHref="/inbox"
          />
          <InsightCard
            title="Top converting channel"
            description={`${topChannelLabelMap[topChannel.key] || "Channel"} → ${topChannelShare}% of conversations`}
            actionLabel="Review channels"
            actionHref="/dashboard/revenue"
          />
          <InsightCard
            title="Fastest converting page"
            description={`${topPage.name} → ${Math.round(topPage.conversion)}% lead capture`}
            actionLabel="View performance"
            actionHref="/dashboard/revenue"
          />
        </div>
      </div>
    </div>
  );
}

export default function DashboardHomePage() {
  // Use real-time analytics hook
  const {
    metrics,
    loading: isLoading,
    error,
    timePeriod,
    setTimePeriod
  } = useDashboardAnalytics();

  const teamContext = useTeamContext();
  const location = useLocation();
  const [aiAccess, setAiAccess] = useState(false);
  const [billingIssue, setBillingIssue] = useState(false);

  useEffect(() => {
    if (!teamContext.isInitialized || !teamContext.currentTeamId) return;
    const teamRef = doc(db, "teams", teamContext.currentTeamId);
    const unsubscribe = onSnapshot(teamRef, (snap) => {
      const teamData = snap.data();
      const { canUseAI, billingBlocked } = getAIEntitlement(teamData);
      setBillingIssue(billingBlocked);
      setAiAccess(canUseAI);
    });
    return () => unsubscribe();
  }, [teamContext.isInitialized, teamContext.currentTeamId]);

  const lastUpdatedAt = resolveLastUpdated(metrics);
  const activeKey: DashboardNavItem["key"] = location.pathname.includes("team-insights") ||
    location.pathname.includes("team-operation") ||
    location.pathname.includes("team-dashboard")
    ? "team-insights"
    : "overview";

  const navItems: DashboardNavItem[] = [
    { key: "overview", label: "Overview", path: "/dashboard/revenue", icon: BarChart3 },
    { key: "team-insights", label: "Team Insights", path: "/dashboard/team-insights", icon: UsersRound }
  ];
  const activeNavItem = navItems.find((item) => item.key === activeKey);

  // Convert analytics metrics to dashboard data format
  const dashboardData: DashboardData = metrics ? {
    // Basic metrics
    totalLeads: metrics.totalLeads,
    leadGrowth: metrics.leadCaptureRate.change,
    totalInteractions: metrics.totalInteractions,
    interactionGrowth: metrics.widgetEngagementRate.change,
    totalWidgets: metrics.totalWidgets,
    activeWidgets: metrics.activeWidgets,
    conversionRate: metrics.demoBookingRate.value,
    conversionGrowth: metrics.demoBookingRate.change,
    
    // Chart data
    leadGenerationOverTime: metrics.leadGenerationOverTime,
    widgetPerformance: metrics.widgetPerformance,
    leadSources: metrics.leadSources,
    recentActivity: metrics.recentActivity,
    needsAttention: metrics.needsAttention,
    
    // Widget Performance metrics
    widgetEngagementRate: {
      value: metrics.widgetEngagementRate.value,
      change: metrics.widgetEngagementRate.change,
      icon: MousePointerClick,
      target: metrics.widgetEngagementRate.target || 20,
      thresholds: metrics.widgetEngagementRate.thresholds || { good: 20, warning: 15, red: 10 },
      contextualInsight: metrics.widgetEngagementRate.contextualInsight || ''
    },
    demoBookingRate: {
      value: metrics.demoBookingRate.value,
      change: metrics.demoBookingRate.change,
      icon: Calendar,
      target: metrics.demoBookingRate.target || 15,
      thresholds: metrics.demoBookingRate.thresholds || { good: 15, warning: 10, red: 5 },
      contextualInsight: metrics.demoBookingRate.contextualInsight || ''
    },
    leadQualityScore: {
      value: metrics.leadQualityScore.value,
      change: metrics.leadQualityScore.change,
      icon: Users,
      target: metrics.leadQualityScore.target || 75,
      thresholds: metrics.leadQualityScore.thresholds || { good: 75, warning: 60, red: 45 },
      contextualInsight: metrics.leadQualityScore.contextualInsight || ''
    },
    monthlyDemoGrowth: {
      value: metrics.monthlyDemoGrowth.value,
      change: metrics.monthlyDemoGrowth.change,
      icon: TrendingUp,
      target: metrics.monthlyDemoGrowth.target || 20,
      thresholds: metrics.monthlyDemoGrowth.thresholds || { good: 20, warning: 10, red: 0 },
      contextualInsight: metrics.monthlyDemoGrowth.contextualInsight || ''
    },
    conversionFunnel: {
      value: metrics.conversionFunnel,
      icon: BarChart3,
      contextualInsight: 'Interaction → Lead → Demo booked.'
    },

    // Team & Operations metrics
    demoConversionRate: {
      value: metrics.demoConversionRate.value,
      change: metrics.demoConversionRate.change,
      icon: Calendar,
      target: metrics.demoConversionRate.target || 70,
      thresholds: metrics.demoConversionRate.thresholds || { good: 70, warning: 60, red: 50 },
      contextualInsight: metrics.demoConversionRate.contextualInsight || ''
    },
    leadResponseTime: {
      value: metrics.leadResponseTime.value,
      change: metrics.leadResponseTime.change,
      icon: Clock,
      target: metrics.leadResponseTime.target || 30,
      thresholds: metrics.leadResponseTime.thresholds || { good: 30, warning: 60, red: 90 },
      contextualInsight: metrics.leadResponseTime.contextualInsight || ''
    },
    channelDistribution: {
      value: metrics.channelDistribution,
      icon: BarChart3,
      contextualInsight: 'Breakdown: AI chat, manual chat, demo requests, call requests.'
    },
    agentEfficiencyScore: {
      value: metrics.agentEfficiency.value,
      change: metrics.agentEfficiency.change,
      icon: Sparkles,
      target: metrics.agentEfficiency.target || 18,
      thresholds: metrics.agentEfficiency.thresholds || { good: 18, warning: 12, red: 8 },
      contextualInsight: metrics.agentEfficiency.contextualInsight || ''
    },

    // Additional operational metrics
    averageResponseTime: {
      value: metrics.averageResponseTime.value,
      change: metrics.averageResponseTime.change,
      icon: Hourglass,
      target: metrics.averageResponseTime.target || 120,
      thresholds: metrics.averageResponseTime.thresholds || { good: 60, warning: 90, red: 120 },
      contextualInsight: metrics.averageResponseTime.contextualInsight || '',
      sparklineData: metrics.averageResponseTime.sparklineData
    },
    chatResolutionTime: {
      value: 15, // Mock for now
      change: -2.5,
      icon: CheckCircle,
      target: 10,
      thresholds: { good: 10, warning: 20, red: 30 },
      contextualInsight: 'Average time to fully resolve customer issues (minutes).'
    },
    activeConversations: {
      value: metrics.activeConversations.value,
      change: metrics.activeConversations.change,
      icon: UsersRound,
      target: metrics.activeConversations.target || 20,
      thresholds: metrics.activeConversations.thresholds || { good: 20, warning: 30, red: 40 },
      contextualInsight: metrics.activeConversations.contextualInsight || '',
      sparklineData: metrics.activeConversations.sparklineData
    },
    customerSatisfaction: {
      value: metrics.customerSatisfaction.value,
      change: metrics.customerSatisfaction.change,
      icon: Smile,
      target: metrics.customerSatisfaction.target || 90,
      thresholds: metrics.customerSatisfaction.thresholds || { good: 90, warning: 80, red: 70 },
      contextualInsight: metrics.customerSatisfaction.contextualInsight || '',
      sparklineData: metrics.customerSatisfaction.sparklineData
    },

    agentUtilizationRate: {
      value: 70, // Mock for now
      change: 3.0,
      icon: Activity,
      target: 75,
      thresholds: { good: 75, warning: 60, red: 50 },
      contextualInsight: '% of time agents are actively in conversations.'
    },
    escalationRate: {
      value: metrics.escalationRate.value,
      change: metrics.escalationRate.change,
      icon: ArrowUpRightFromSquare,
      target: metrics.escalationRate.target || 5,
      thresholds: metrics.escalationRate.thresholds || { good: 5, warning: 15, red: 25 },
      contextualInsight: metrics.escalationRate.contextualInsight || '',
      sparklineData: metrics.escalationRate.sparklineData
    },
    backlogQueueLength: {
      value: 5, // Mock for now
      change: 2.0,
      icon: ListTodo,
      target: 0,
      thresholds: { good: 0, warning: 5, red: 10 },
      contextualInsight: 'Number of customers waiting for agent response.'
    },
    peakHoursCoverage: {
      value: metrics.peakHoursCoverage.value,
      change: metrics.peakHoursCoverage.change,
      icon: SunDim,
      target: metrics.peakHoursCoverage.target || 95,
      thresholds: metrics.peakHoursCoverage.thresholds || { good: 95, warning: 80, red: 70 },
      contextualInsight: metrics.peakHoursCoverage.contextualInsight || '',
      sparklineData: metrics.peakHoursCoverage.sparklineData
    },

    // AI & Automation metrics
    aiResolutionRate: {
      value: metrics.aiResolutionRate.value,
      change: metrics.aiResolutionRate.change,
      icon: Bot,
      target: metrics.aiResolutionRate.target || 80,
      thresholds: metrics.aiResolutionRate.thresholds || { good: 80, warning: 70, red: 60 },
      contextualInsight: metrics.aiResolutionRate.contextualInsight || '',
      sparklineData: metrics.aiResolutionRate.sparklineData || []
    },
    leadCaptureRate: {
      value: metrics.leadCaptureRate.value,
      change: metrics.leadCaptureRate.change,
      icon: Target,
      target: metrics.leadCaptureRate.target || 20,
      thresholds: metrics.leadCaptureRate.thresholds || { good: 20, warning: 10, red: 5 },
      contextualInsight: metrics.leadCaptureRate.contextualInsight || '',
      sparklineData: metrics.leadCaptureRate.sparklineData || []
    },
    aiResponseAccuracy: {
      value: metrics.aiResponseAccuracy.value,
      change: metrics.aiResponseAccuracy.change,
      icon: MessageSquareWarning,
      target: metrics.aiResponseAccuracy.target || 95,
      thresholds: metrics.aiResponseAccuracy.thresholds || { good: 95, warning: 85, red: 75 },
      contextualInsight: metrics.aiResponseAccuracy.contextualInsight || '',
      sparklineData: metrics.aiResponseAccuracy.sparklineData || []
    },
    automationROI: {
      value: metrics.automationROI.value,
      change: metrics.automationROI.change,
      icon: DollarSign,
      target: metrics.automationROI.target || 15000,
      thresholds: metrics.automationROI.thresholds || { good: 15000, warning: 10000, red: 5000 },
      contextualInsight: metrics.automationROI.contextualInsight || '',
      sparklineData: metrics.automationROI.sparklineData || []
    },
    botIntentAnalytics: metrics.botIntentAnalytics
  } : emptyDashboardData; // Fallback to empty data if no metrics

  // Show error state if there's an error
  useEffect(() => {
    if (error) {
      console.error('Dashboard analytics error:', error);
    }
  }, [error]);
  
  return (
    <div
      className="settings-shell relative flex h-screen overflow-hidden bg-background text-foreground"
      style={{ fontFamily: fontStack }}
      data-tour="dashboard"
    >
      <div className="pointer-events-none absolute inset-0 bg-transparent" />
      <div className="relative z-10 m-2 flex h-[calc(100vh-16px)] w-[calc(100%-16px)] overflow-hidden rounded-2xl bg-card shadow-[0_20px_60px_-40px_rgba(2,6,23,0.9)] motion-safe:animate-fade-in">
        <DashboardSidebar items={navItems} activeKey={activeKey} />
        <main className="flex-1 overflow-y-auto">
          <div className="flex min-h-[64px] items-center justify-between border-b border-border px-6 lg:px-10">
            <div className="text-lg font-semibold text-white">
              {activeNavItem?.label || "Dashboard"}
            </div>
            <div className="flex items-center gap-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] text-slate-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400/80" />
                Last updated {formatRelativeTime(lastUpdatedAt)}
              </div>
              <TimePeriodFilter value={timePeriod} onChange={setTimePeriod} />
            </div>
          </div>
          <div className="px-6 py-6 lg:px-10">
            <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-8">
              <Routes>
          {["strategic-overview", "revenue"].map((path) => (
            <Route
              key={path}
              path={path}
              element={<ExecutiveStrategicOverview
                dashboardData={dashboardData}
                timePeriod={timePeriod}
                setTimePeriod={setTimePeriod}
                isLoading={isLoading}
                lastUpdatedAt={lastUpdatedAt}
              />}
            />
          ))}
          <Route
            path="team-operation"
            element={<TeamOperationalMetrics
              dashboardData={dashboardData}
              timePeriod={timePeriod}
              setTimePeriod={setTimePeriod}
              isLoading={isLoading}
              lastUpdatedAt={lastUpdatedAt}
            />}
          />
          <Route
            path="team-insights"
            element={<TeamOperationalMetrics
              dashboardData={dashboardData}
              timePeriod={timePeriod}
              setTimePeriod={setTimePeriod}
              isLoading={isLoading}
              lastUpdatedAt={lastUpdatedAt}
            />}
          />
          <Route 
            path="team-dashboard"
            element={<ProfessionalTeamDashboard 
              dashboardData={dashboardData} 
              timePeriod={timePeriod} 
              setTimePeriod={setTimePeriod} 
              isLoading={isLoading}
              onBack={() => window.history.back()}
            />} 
          />
          <Route 
            path="ai-automation"
            element={aiAccess ? (
              <AIAutomationMetrics 
                dashboardData={dashboardData} 
                timePeriod={timePeriod} 
                setTimePeriod={setTimePeriod} 
                isLoading={isLoading}
                lastUpdatedAt={lastUpdatedAt}
              />
            ) : (
              <section className="settings-glass rounded-2xl border border-white/10 bg-white/5 p-6">
                <h2 className="text-lg font-semibold text-white">AI analytics locked</h2>
                <p className="mt-2 text-sm text-slate-400">
                  {billingIssue
                    ? "Payment failed. AI features are disabled until billing is updated."
                    : "Upgrade to Autonomous to unlock AI analytics and automation insights."}
                </p>
              </section>
            )} 
          />
          <Route 
            path="/" 
            element={<ExecutiveStrategicOverview 
              dashboardData={dashboardData} 
              timePeriod={timePeriod} 
              setTimePeriod={setTimePeriod} 
              isLoading={isLoading}
              lastUpdatedAt={lastUpdatedAt}
            />} 
          />
              </Routes>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
