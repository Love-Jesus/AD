import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { 
  BarChart3, 
  TrendingUp, 
  RefreshCw,
  Zap,
  Bot,
  MessageSquare
} from "lucide-react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getPrimaryTeamId } from "@/services/getUserTeams";
import { useAuth } from "@/lib/useAuth";

interface UsageMetric {
  type: 'ai' | 'copilot';
  name: string;
  used: number;
  total?: number | null;
  icon: React.ElementType;
  color: string;
  unit?: string;
}

export function CreditUsageView() {
  const { user } = useAuth();
  const [usageData, setUsageData] = useState<{ aiResolutions: number; copilotTokens: number; periodStart?: Date | null; periodEnd?: Date | null }>({
    aiResolutions: 0,
    copilotTokens: 0,
    periodStart: null,
    periodEnd: null
  });

  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await new Promise(resolve => setTimeout(resolve, 1000));
    setIsRefreshing(false);
  };

  useEffect(() => {
    if (!user) return;
    let unsubscribeUsage = () => {};

    const loadUsage = async () => {
      try {
        const primaryTeam = await getPrimaryTeamId();
        if (!primaryTeam) return;

        const now = new Date();
        const periodKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
        const usageRef = doc(db, "teamUsage", `${primaryTeam}_${periodKey}`);
        unsubscribeUsage = onSnapshot(usageRef, (snap) => {
          const data = snap.data();
          setUsageData({
            aiResolutions: data?.aiResolutions || 0,
            copilotTokens: data?.copilotTokens || data?.copilotResolutions || 0,
            periodStart: data?.periodStart?.toDate ? data.periodStart.toDate() : null,
            periodEnd: data?.periodEnd?.toDate ? data.periodEnd.toDate() : null
          });
        });
      } catch (err) {
        console.error("Failed to load usage data:", err);
      }
    };

    loadUsage();

    return () => {
      unsubscribeUsage();
    };
  }, [user]);

  const getUsagePercentage = (used: number, total: number) => {
    if (total <= 0) return 0;
    return Math.round((used / total) * 100);
  };

  const getUsageStatus = (percentage: number) => {
    if (percentage >= 90) return { status: 'critical', color: 'text-red-600' };
    if (percentage >= 75) return { status: 'warning', color: 'text-yellow-600' };
    return { status: 'good', color: 'text-green-600' };
  };

  const includedResolutions = 1000;
  const aiUsed = usageData.aiResolutions || 0;
  const copilotTokens = usageData.copilotTokens || 0;
  const usageMetrics: UsageMetric[] = useMemo(() => ([
    {
      type: 'ai',
      name: 'AI Agent Resolutions',
      used: aiUsed,
      total: includedResolutions,
      icon: Bot,
      color: 'blue',
      unit: 'resolutions'
    },
    {
      type: 'copilot',
      name: 'Copilot Tokens',
      used: copilotTokens,
      total: null,
      icon: MessageSquare,
      color: 'purple',
      unit: 'tokens'
    }
  ]), [aiUsed, copilotTokens]);

  return (
    <div className="space-y-6">
      {/* Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">AI Resolutions Used</p>
                <p className="text-2xl font-bold">{aiUsed.toLocaleString()}</p>
              </div>
              <div className="p-2 bg-blue-100 rounded-lg dark:bg-blue-900">
                <TrendingUp className="h-6 w-6 text-blue-600 dark:text-blue-400" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Included This Month</p>
                <p className="text-2xl font-bold">{includedResolutions.toLocaleString()}</p>
                <p className="text-xs text-muted-foreground">AI resolutions included in Assist + Automate</p>
              </div>
              <div className="p-2 bg-green-100 rounded-lg dark:bg-green-900">
                <Zap className="h-6 w-6 text-green-600 dark:text-green-400" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Copilot Tokens Used</p>
                <p className="text-2xl font-bold">{copilotTokens.toLocaleString()}</p>
                {usageData.periodEnd && (
                  <p className="text-xs text-muted-foreground">
                    Resets {usageData.periodEnd.toLocaleDateString()}
                  </p>
                )}
              </div>
              <div className="p-2 bg-purple-100 rounded-lg dark:bg-purple-900">
                <BarChart3 className="h-6 w-6 text-purple-600 dark:text-purple-400" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Current Usage */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5" />
              Current Usage
            </CardTitle>
            <CardDescription>
              AI usage for the current billing period
            </CardDescription>
          </div>
          <Button 
            variant="outline" 
            size="sm" 
            onClick={handleRefresh}
            disabled={isRefreshing}
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </CardHeader>
        <CardContent className="space-y-6">
          {usageMetrics.map((usage) => {
            const Icon = usage.icon;
            const percentage = usage.total ? getUsagePercentage(usage.used, usage.total) : 0;
            const status = usage.total ? getUsageStatus(percentage) : null;
            
            return (
              <div key={usage.type} className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`p-2 rounded-lg bg-${usage.color}-100 dark:bg-${usage.color}-900`}>
                      <Icon className={`h-5 w-5 text-${usage.color}-600 dark:text-${usage.color}-400`} />
                    </div>
                    <div>
                      <h4 className="font-medium">{usage.name}</h4>
                      <p className="text-sm text-muted-foreground">
                        {usage.total
                          ? `${usage.used.toLocaleString()} of ${usage.total.toLocaleString()} used`
                          : `${usage.used.toLocaleString()} ${usage.unit || ''} used`}
                      </p>
                    </div>
                  </div>
                  {status && (
                    <div className="flex items-center gap-2">
                      <Badge variant={status.status === 'critical' ? 'destructive' : status.status === 'warning' ? 'secondary' : 'default'}>
                        {percentage}%
                      </Badge>
                    </div>
                  )}
                </div>
                {usage.total && <Progress value={percentage} className="h-2" />}
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Usage Tips */}
      <Card>
        <CardHeader>
          <CardTitle>Usage Tips</CardTitle>
          <CardDescription>
            Optimize your AI usage with these helpful tips
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 border rounded-lg">
              <h4 className="font-medium mb-2">AI Agent Resolutions</h4>
              <p className="text-sm text-muted-foreground">
                Route repeat questions to the AI agent to resolve more chats automatically.
              </p>
            </div>
            <div className="p-4 border rounded-lg">
              <h4 className="font-medium mb-2">Copilot Tokens</h4>
              <p className="text-sm text-muted-foreground">
                Use Copilot for summaries and drafts to speed up agent replies.
              </p>
            </div>
            <div className="p-4 border rounded-lg">
              <h4 className="font-medium mb-2">Included Usage</h4>
              <p className="text-sm text-muted-foreground">
                Assist + Automate includes 1,000 AI resolutions per month. Usage resets monthly.
              </p>
            </div>
            <div className="p-4 border rounded-lg">
              <h4 className="font-medium mb-2">Need More Usage?</h4>
              <p className="text-sm text-muted-foreground">
                Contact support to add more usage blocks when you’re ready to scale.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
