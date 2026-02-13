import { useEffect, useMemo, useState } from 'react';
import { collection, collectionGroup, getCountFromServer, getDocs } from 'firebase/firestore';

import { db } from '@/lib/firebase';
import { isCurrentUserSuperAdmin } from '@/services/superAdmin';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';

type GrowthMetrics = {
  signups: number;
  workspaces: number;
  trialsActive: number;
  paidActive: number;
  widgetsCreated: number;
  widgetsInstalled: number;
  firstConversations: number;
  stuckAtInstall: number;
};

type HealthMetrics = {
  opsEventsTotal: number;
  usageRowsTotal: number;
  generatedAt: string;
};

const toMillis = (value: any): number | null => {
  if (!value) return null;
  if (typeof value === 'number') return value;
  if (value?.toMillis) return value.toMillis();
  if (value?.toDate) return value.toDate().getTime();
  return null;
};

const safeCount = async (promise: Promise<any>): Promise<number> => {
  try {
    const snap = await promise;
    return snap.data().count;
  } catch {
    return 0;
  }
};

export default function OpsPage() {
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [growth, setGrowth] = useState<GrowthMetrics | null>(null);
  const [health, setHealth] = useState<HealthMetrics | null>(null);

  useEffect(() => {
    let alive = true;

    const load = async () => {
      try {
        const allowed = await isCurrentUserSuperAdmin();
        if (!alive) return;
        setAuthorized(allowed);

        if (!allowed) {
          setLoading(false);
          return;
        }

        const [usersCount, teamsCount, widgetsCount, opsEventsCount, usageRowsCount] = await Promise.all([
          safeCount(getCountFromServer(collection(db, 'users'))),
          safeCount(getCountFromServer(collection(db, 'teams'))),
          safeCount(getCountFromServer(collection(db, 'widgets'))),
          safeCount(getCountFromServer(collectionGroup(db, 'ops_events'))),
          safeCount(getCountFromServer(collection(db, 'teamUsageDaily'))),
        ]);

        const teamDocs = await getDocs(collection(db, 'teams'));
        const widgetDocs = await getDocs(collection(db, 'widgets'));

        const widgetsByTeam = new Map<string, number>();
        widgetDocs.docs.forEach((docSnap) => {
          const teamId = docSnap.data()?.teamId || docSnap.data()?.base?.teamId;
          if (typeof teamId === 'string' && teamId) {
            widgetsByTeam.set(teamId, (widgetsByTeam.get(teamId) || 0) + 1);
          }
        });

        let trialsActive = 0;
        let paidActive = 0;
        let widgetsInstalled = 0;
        let firstConversations = 0;
        let stuckAtInstall = 0;
        const seventyTwoHoursAgo = Date.now() - 72 * 60 * 60 * 1000;

        for (const docSnap of teamDocs.docs) {
          const team = docSnap.data() || {};
          const status = team.subscriptionStatus;

          if (status === 'trialing') trialsActive += 1;
          if (status === 'active') paidActive += 1;

          if (team.installStatus === 'installed') widgetsInstalled += 1;
          if (team.firstConversationHandledAt) firstConversations += 1;

          const createdAtMs = toMillis(team.createdAt);
          const hasWidget = (widgetsByTeam.get(docSnap.id) || 0) > 0;
          const installed = team.installStatus === 'installed';
          if (createdAtMs && createdAtMs < seventyTwoHoursAgo && hasWidget && !installed) {
            stuckAtInstall += 1;
          }

        }

        if (!alive) return;

        setGrowth({
          signups: usersCount,
          workspaces: teamsCount,
          trialsActive,
          paidActive,
          widgetsCreated: widgetsCount,
          widgetsInstalled,
          firstConversations,
          stuckAtInstall,
        });

        setHealth({
          opsEventsTotal: opsEventsCount,
          usageRowsTotal: usageRowsCount,
          generatedAt: new Date().toLocaleString(),
        });
      } catch (error) {
        console.error('Failed to load ops metrics:', error);
      } finally {
        if (alive) setLoading(false);
      }
    };

    void load();
    return () => {
      alive = false;
    };
  }, []);

  const activationRate = useMemo(() => {
    if (!growth || growth.workspaces === 0) return 0;
    return Math.round((growth.widgetsInstalled / growth.workspaces) * 100);
  }, [growth]);

  if (loading || authorized === null) {
    return <div className="p-6 text-sm text-muted-foreground">Loading ops console…</div>;
  }

  if (!authorized) {
    return (
      <div className="p-6">
        <Card>
          <CardHeader>
            <CardTitle>Access denied</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            `/__ops` is restricted to super admins.
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Owner Ops Console</h1>
        <Badge variant="outline">Hidden route: /__ops</Badge>
      </div>

      <Tabs defaultValue="growth" className="space-y-4">
        <TabsList>
          <TabsTrigger value="growth">Growth & Activation</TabsTrigger>
          <TabsTrigger value="health">Platform Health</TabsTrigger>
        </TabsList>

        <TabsContent value="growth" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-4">
            <MetricCard title="Signups" value={growth?.signups ?? 0} />
            <MetricCard title="Workspaces" value={growth?.workspaces ?? 0} />
            <MetricCard title="Trials active" value={growth?.trialsActive ?? 0} />
            <MetricCard title="Paid active" value={growth?.paidActive ?? 0} />
          </div>
          <div className="grid gap-4 md:grid-cols-4">
            <MetricCard title="Widgets created" value={growth?.widgetsCreated ?? 0} />
            <MetricCard title="Widgets installed" value={growth?.widgetsInstalled ?? 0} />
            <MetricCard title="First conversations" value={growth?.firstConversations ?? 0} />
            <MetricCard title="Activation rate" value={`${activationRate}%`} />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Stuck Workspaces</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              {growth?.stuckAtInstall ?? 0} workspaces are older than 72h, have a widget, but no install detected.
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="health" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <MetricCard title="Ops events (total)" value={health?.opsEventsTotal ?? 0} />
            <MetricCard title="Usage rows (total)" value={health?.usageRowsTotal ?? 0} />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Notes</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              This is the owner-only shell. Next step is wiring daily aggregates under `ops/metrics/daily` for reliable trend charts and alerting.
              <div className="mt-2 text-xs">Generated: {health?.generatedAt ?? '—'}</div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function MetricCard({ title, value }: { title: string; value: string | number }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm text-muted-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold">{value}</div>
      </CardContent>
    </Card>
  );
}
